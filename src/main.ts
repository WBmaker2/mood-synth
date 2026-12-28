import './styles/main.css';
import { MoodAudioEngine } from './audio/mood-audio';
import type { ViewContext } from './app/context';
import { parseRoute } from './app/router';
import { AppStore } from './app/store';
import type { MoodRecipe } from './domain/types';
import { openBreathingModal } from './ui/breathing';
import { BRAND_MARK_SVG, announce, clear, el, iconSpan } from './ui/dom';
import { openHelpModal, openUpdatesModal } from './ui/help';
import { closeAllModals } from './ui/modal';
import { renderCalendarView } from './ui/calendar';
import { renderListView } from './ui/mood-list';
import { renderReceivedView } from './ui/received';
import { renderSettingsView } from './ui/settings';
import { renderShareView } from './ui/share-view';
import { renderStudioView } from './ui/studio';
import { renderTeacherView } from './ui/teacher-card';
import { sceneRgb } from './visual/palette';

const app = document.getElementById('app');
if (!app) throw new Error('앱 루트(#app)를 찾지 못했어요.');

// ───────────── 상태·엔진 ─────────────
const media = window.matchMedia('(prefers-reduced-motion: reduce)');
const store = new AppStore({ systemReducedMotion: media.matches });
const engine = new MoodAudioEngine(store.state.recipe, {
  volume: store.state.settings.volume,
  instrument: store.state.settings.instrument,
});

function applyAmbient(recipe: MoodRecipe): void {
  const info = sceneRgb(recipe);
  const rootStyle = document.documentElement.style;
  const setRgb = (name: string, rgb: [number, number, number]): void => {
    rootStyle.setProperty(name, `${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}`);
  };
  setRgb('--scene-top-rgb', info.topRgb);
  setRgb('--scene-bottom-rgb', info.bottomRgb);
  setRgb('--scene-accent-rgb', info.accentRgb);
}

applyAmbient(store.state.recipe);
document.documentElement.classList.toggle('reduce-motion', store.state.reducedMotion);

// ───────────── 앱 셸 ─────────────
clear(app);
app.classList.add('app-shell');

const navLinks: Array<{ view: string; node: HTMLAnchorElement }> = [];
const makeNavLink = (view: 'list' | 'settings', label: string, iconName: 'list' | 'settings'): HTMLAnchorElement => {
  const node = el(
    'a',
    { class: 'nav-btn', attrs: { href: `#${view}`, 'data-nav': view } },
    iconSpan(iconName, 17),
    el('span', { class: 'nav-label', text: label }),
  );
  navLinks.push({ view, node });
  return node;
};

const helpBtn = el('button', {
  class: 'nav-btn nav-help',
  attrs: { type: 'button', 'aria-label': '도움말', title: '도움말' },
  text: '?',
});

const header = el(
  'header',
  { class: 'app-header' },
  el(
    'div',
    { class: 'header-inner' },
    el(
      'a',
      { class: 'brand', attrs: { href: '#studio', 'aria-label': '무드 신스 — 스튜디오로' } },
      el('span', { class: 'brand-mark', html: BRAND_MARK_SVG }),
      el('span', { class: 'brand-name', text: '무드 신스' }),
      el('span', { class: 'brand-sub', text: '✦ 기분 합성기' }),
    ),
    el(
      'nav',
      { class: 'header-nav', attrs: { 'aria-label': '주요 메뉴' } },
      makeNavLink('list', '목록', 'list'),
      makeNavLink('settings', '설정', 'settings'),
      helpBtn,
    ),
  ),
);

const main = el('main', { class: 'view-root', attrs: { id: 'view', tabindex: '-1' } });

const updatesBtn = el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '업데이트 내역' });
const footer = el(
  'footer',
  { class: 'app-footer' },
  el('p', { class: 'footer-note', text: '재미와 표현을 위한 기분 놀이 · 의학적 진단이나 치료가 아니에요' }),
  el(
    'div',
    { class: 'footer-meta' },
    el('span', { text: '계정·서버 없이 이 기기에만 저장돼요' }),
    updatesBtn,
  ),
);

const skipLink = el('a', { class: 'skip-link', attrs: { href: '#view' }, text: '본문으로 건너뛰기' });
app.append(skipLink, header, main, footer);

// 클릭 시 주소 해시가 바뀌지 않도록 본문으로 바로 포커스를 옮긴다.
skipLink.addEventListener('click', (event) => {
  event.preventDefault();
  main.focus({ preventScroll: false });
});

// ───────────── 컨텍스트 ─────────────
const ctx: ViewContext = {
  store,
  engine,
  navigate(hash: string) {
    if (location.hash === hash) renderRoute();
    else location.hash = hash;
  },
  openHelp: () => openHelpModal(),
  openUpdates: () => openUpdatesModal(),
  openBreathing: () => openBreathingModal(ctx),
};

helpBtn.addEventListener('click', () => openHelpModal());
updatesBtn.addEventListener('click', () => openUpdatesModal());

// ───────────── 엔진·테마 동기화 ─────────────
store.subscribe((state, prev) => {
  if (state.recipe !== prev.recipe) {
    engine.setRecipe(state.recipe);
    applyAmbient(state.recipe);
  }
  if (state.settings.volume !== prev.settings.volume) engine.setVolume(state.settings.volume);
  if (state.settings.instrument !== prev.settings.instrument) engine.setInstrument(state.settings.instrument);
  if (state.reducedMotion !== prev.reducedMotion) {
    document.documentElement.classList.toggle('reduce-motion', state.reducedMotion);
  }
});

const onMediaChange = (event: MediaQueryListEvent): void => {
  store.setSystemReducedMotion(event.matches);
};
if (typeof media.addEventListener === 'function') media.addEventListener('change', onMediaChange);

// ───────────── 탭 숨김 처리 ─────────────
let suspendedForHidden = false;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (store.state.playing && store.state.settings.pauseWhenHidden) {
      suspendedForHidden = true;
      void engine.suspendForHidden();
    } else if (store.state.playing) {
      engine.setHidden(true);
    }
    return;
  }
  if (suspendedForHidden) {
    suspendedForHidden = false;
    if (store.state.playing) {
      void engine.resumeFromHidden().then((ok) => {
        if (ok) {
          engine.setHidden(false);
          return;
        }
        if (store.state.playing) {
          engine.stop();
          store.setPlaying(false);
          announce('소리가 멈췄어요. ‘기분 듣기’를 다시 눌러 주세요.');
        }
      });
    }
  } else if (store.state.playing) {
    engine.setHidden(false);
  }
});

// ───────────── 라우터 ─────────────
let currentCleanup: (() => void) | null = null;
let firstRender = true;

function renderRoute(): void {
  const route = parseRoute(location.hash);
  closeAllModals();
  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }
  if (store.state.playing) {
    engine.stop();
    store.setPlaying(false);
  }
  suspendedForHidden = false;

  for (const link of navLinks) {
    if (route.view === link.view) link.node.setAttribute('aria-current', 'page');
    else link.node.removeAttribute('aria-current');
  }

  switch (route.view) {
    case 'share':
      currentCleanup = renderShareView(main, ctx, { recipe: route.recipe, code: route.code });
      break;
    case 'list':
      currentCleanup = renderListView(main, ctx);
      break;
    case 'calendar':
      currentCleanup = renderCalendarView(main, ctx);
      break;
    case 'received':
      currentCleanup = renderReceivedView(main, ctx);
      break;
    case 'teacher':
      currentCleanup = renderTeacherView(main, ctx);
      break;
    case 'settings':
      currentCleanup = renderSettingsView(main, ctx);
      break;
    case 'studio':
    default:
      currentCleanup = renderStudioView(main, ctx, {
        invalidShare: 'invalidShare' in route && route.invalidShare,
      });
      break;
  }

  window.scrollTo(0, 0);
  if (!firstRender) {
    try {
      main.focus({ preventScroll: true });
    } catch {
      // ignore
    }
  }
  firstRender = false;
}

window.addEventListener('hashchange', renderRoute);
renderRoute();

// 디버그·테스트용 핸들(비밀 정보 없음). E2E에서 AudioContext 상태와 저장 상태를 확인한다.
declare global {
  interface Window {
    __moodSynth?: { store: AppStore; engine: MoodAudioEngine };
  }
}
window.__moodSynth = { store, engine };

// ───────────── 서비스 워커(PWA) ─────────────
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
      // 등록 실패(시크릿 모드·구형 브라우저 등)해도 앱은 그대로 동작한다.
    });
  });
}

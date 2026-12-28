import './styles/main.css';
import { MoodAudioEngine } from './audio/mood-audio';
import type { ViewContext } from './app/context';
import { parseRoute } from './app/router';
import { AppStore } from './app/store';
import type { Locale, MoodRecipe } from './domain/types';
import { loadLocale, t } from './i18n';
import { readSettings, migrateStorage, STORAGE_KEYS } from './storage/local';
import { openBreathingModal } from './ui/breathing';
import { BRAND_MARK_SVG, announce, clear, el, iconSpan, toast } from './ui/dom';
import { openHelpModal, openUpdatesModal } from './ui/help';
import { closeAllModals } from './ui/modal';
import { replayOnboarding } from './ui/onboarding';
import { renderCalendarView } from './ui/calendar';
import { renderListView } from './ui/mood-list';
import { renderReceivedView } from './ui/received';
import { renderSettingsView } from './ui/settings';
import { renderShareView } from './ui/share-view';
import { renderStudioView } from './ui/studio';
import { sceneRgb } from './visual/palette';

const app = document.getElementById('app');
if (!app) throw new Error('앱 루트(#app)를 찾지 못했어요.');

// ───────────── 저장소 마이그레이션·언어·상태·엔진 ─────────────
migrateStorage();
const bootSettings = readSettings();
await loadLocale(bootSettings.language);

const media = window.matchMedia('(prefers-reduced-motion: reduce)');
const store = new AppStore({ systemReducedMotion: media.matches });
let audioInterruptionShown = false;
const engine = new MoodAudioEngine(store.state.recipe, {
  volume: store.state.settings.volume,
  instrument: store.state.settings.instrument,
  onStateChange: (state) => {
    if (state === 'running' || document.hidden || !store.state.playing) return;
    // 사용자가 끄지 않았는데 컨텍스트가 멈춘 경우(인터럽션·기기 전환 등): 재생 상태를 정리한다.
    if (audioInterruptionShown) return;
    audioInterruptionShown = true;
    engine.stop();
    store.setPlaying(false);
    announce(t('common.audioInterrupted'));
    window.setTimeout(() => {
      audioInterruptionShown = false;
    }, 1500);
  },
});

// 디버그·테스트용 핸들(비밀 정보 없음). E2E에서 AudioContext 상태와 저장 상태를 확인한다.
declare global {
  interface Window {
    __moodSynth?: { store: AppStore; engine: MoodAudioEngine };
  }
}
window.__moodSynth = { store, engine };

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

// ───────────── 전역 오류·청크 로드 안내 ─────────────
let genericErrorShown = false;
const reportGenericError = (): void => {
  if (genericErrorShown) return;
  genericErrorShown = true;
  toast(t('common.error'));
  window.setTimeout(() => {
    genericErrorShown = false;
  }, 8000);
};
window.addEventListener('error', (event) => {
  if (event.message && event.message.includes('ResizeObserver')) return;
  if (event.target && event.target !== window) return; // 리소스 로드 오류는 아래 preloadError에서 처리
  reportGenericError();
});
window.addEventListener('unhandledrejection', () => reportGenericError());
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  toast(t('common.chunkError'), { actionLabel: t('common.reload'), onAction: () => location.reload() });
});

// ───────────── 앱 셸 ─────────────
clear(app);
app.classList.add('app-shell');

const navLinks: Array<{ view: string; node: HTMLAnchorElement }> = [];
const makeNavLink = (
  view: 'list' | 'settings',
  label: string,
  iconName: 'list' | 'settings',
): HTMLAnchorElement => {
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
  attrs: { type: 'button', 'aria-label': t('help.button'), title: t('help.button') },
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
      { class: 'brand', attrs: { href: '#studio' } },
      el('span', { class: 'brand-mark', html: BRAND_MARK_SVG }),
      el('span', { class: 'brand-name', text: t('shell.brandName') }),
      el('span', { class: 'brand-sub', text: t('shell.brandSub') }),
    ),
    el(
      'nav',
      { class: 'header-nav', attrs: { 'aria-label': t('shell.mainNav') } },
      makeNavLink('list', t('shell.navList'), 'list'),
      makeNavLink('settings', t('shell.navSettings'), 'settings'),
      helpBtn,
    ),
  ),
);

const main = el('main', { class: 'view-root', attrs: { id: 'view', tabindex: '-1' } });

const updatesBtn = el('button', { class: 'link-btn', attrs: { type: 'button' }, text: t('shell.updates') });
const footerNoteEl = el('span', { text: t('shell.footerNote') });
const aboutLinkEl = el('a', { class: 'link-btn', attrs: { href: '#about' }, text: t('about.open') });
const footer = el(
  'footer',
  { class: 'app-footer' },
  el('p', { class: 'footer-note', text: t('shell.disclaimer') }),
  el('div', { class: 'footer-meta' }, footerNoteEl, aboutLinkEl, updatesBtn),
);

const skipLink = el('a', { class: 'skip-link', attrs: { href: '#view' }, text: t('shell.skip') });
app.append(skipLink, header, main, footer);
skipLink.addEventListener('click', (event) => {
  event.preventDefault();
  main.focus({ preventScroll: false });
});

/** 언어가 바뀌었을 때 헤더·푸터·탭 제목도 새 언어로 맞춘다. */
function applyShellTexts(): void {
  document.title = store.state.playing ? `♪ ${t('shell.title')}` : t('shell.title');
  const brandName = header.querySelector<HTMLElement>('.brand-name');
  if (brandName) brandName.textContent = t('shell.brandName');
  const brandSub = header.querySelector<HTMLElement>('.brand-sub');
  if (brandSub) brandSub.textContent = t('shell.brandSub');
  const nav = header.querySelector('nav');
  nav?.setAttribute('aria-label', t('shell.mainNav'));
  for (const link of navLinks) {
    const label = link.node.querySelector('.nav-label');
    if (label) label.textContent = link.view === 'list' ? t('shell.navList') : t('shell.navSettings');
  }
  helpBtn.setAttribute('aria-label', t('help.button'));
  helpBtn.setAttribute('title', t('help.button'));
  const disclaimer = footer.querySelector<HTMLElement>('.footer-note');
  if (disclaimer) disclaimer.textContent = t('shell.disclaimer');
  footerNoteEl.textContent = t('shell.footerNote');
  aboutLinkEl.textContent = t('about.open');
  updatesBtn.textContent = t('shell.updates');
  skipLink.textContent = t('shell.skip');
}

applyShellTexts();

// ───────────── 컨텍스트 ─────────────
const ctx: ViewContext = {
  store,
  engine,
  navigate(hash: string) {
    if (location.hash === hash) void renderRoute();
    else location.hash = hash;
  },
  openHelp: () => openHelpModal(),
  openUpdates: () => openUpdatesModal(),
  openBreathing: () => openBreathingModal(ctx),
  openMix: () => {
    void import('./ui/mix').then((m) => m.openMixModal(ctx)).catch(() => toast(t('common.chunkError')));
  },
  replayOnboarding: () => {
    replayOnboarding();
    if (parseRoute(location.hash).view === 'studio') void renderRoute();
    else location.hash = '#studio';
  },
  setLanguage: async (locale: Locale) => {
    await loadLocale(locale);
    store.refreshAutoName();
    applyShellTexts();
    await renderRoute();
  },
};

helpBtn.addEventListener('click', () => openHelpModal(ctx));
updatesBtn.addEventListener('click', () => openUpdatesModal());

// ───────────── 엔진·테마·제목·다중 탭 동기화 ─────────────
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mood-synth') : null;
if (channel) {
  channel.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { type?: string } | null;
    if (data?.type === 'play-start' && store.state.playing) {
      engine.stop();
      store.setPlaying(false);
      toast(t('common.otherTabPlaying'));
    }
  });
}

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
  if (state.playing !== prev.playing) {
    document.title = state.playing ? `♪ ${t('shell.title')}` : t('shell.title');
    channel?.postMessage({ type: state.playing ? 'play-start' : 'play-stop' });
  }
});

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEYS.settings) {
    store.syncSettingsFromStorage();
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
          announce(t('common.audioInterrupted'));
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
let routeToken = 0;

function updateNav(view: string): void {
  for (const link of navLinks) {
    if (view === link.view) link.node.setAttribute('aria-current', 'page');
    else link.node.removeAttribute('aria-current');
  }
}

function finishRouteRender(focusMain: boolean): void {
  window.scrollTo(0, 0);
  if (focusMain && !firstRender) {
    try {
      main.focus({ preventScroll: true });
    } catch {
      // ignore
    }
  }
  firstRender = false;
}

function showLoading(): void {
  main.replaceChildren(
    el('p', { class: 'view-loading', attrs: { role: 'status' }, text: t('common.loading') }),
  );
}

async function renderRoute(): Promise<void> {
  const token = (routeToken += 1);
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
  updateNav(route.view);

  try {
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
      case 'settings':
        currentCleanup = renderSettingsView(main, ctx);
        break;
      case 'teacher': {
        showLoading();
        const mod = await import('./ui/teacher-card');
        if (token !== routeToken) return;
        currentCleanup = mod.renderTeacherView(main, ctx);
        break;
      }
      case 'classroom': {
        showLoading();
        const mod = await import('./ui/classroom');
        if (token !== routeToken) return;
        currentCleanup = mod.renderClassroomView(main, ctx);
        break;
      }
      case 'radio': {
        showLoading();
        const mod = await import('./ui/radio');
        if (token !== routeToken) return;
        currentCleanup = mod.renderRadioView(main, ctx);
        break;
      }
      case 'about': {
        showLoading();
        const mod = await import('./ui/about');
        if (token !== routeToken) return;
        currentCleanup = mod.renderAboutView(main, ctx);
        break;
      }
      case 'studio':
      default:
        currentCleanup = renderStudioView(main, ctx, {
          invalidShare: 'invalidShare' in route && route.invalidShare,
        });
        break;
    }
  } catch {
    if (token !== routeToken) return;
    showLoading();
    toast(t('common.chunkError'), { actionLabel: t('common.reload'), onAction: () => location.reload() });
  }
  finishRouteRender(true);
}

window.addEventListener('hashchange', () => {
  void renderRoute();
});
void renderRoute();

// ───────────── 서비스 워커(PWA)·새 버전 안내 ─────────────
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let firstClaim = !navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (firstClaim) {
      firstClaim = false;
      return;
    }
    toast(t('common.swUpdate'), {
      actionLabel: t('common.reload'),
      onAction: () => location.reload(),
      duration: 12000,
    });
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
      // 등록 실패(시크릿 모드·구형 브라우저 등)해도 앱은 그대로 동작한다.
    });
  });
}

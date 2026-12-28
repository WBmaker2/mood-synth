import type { ViewContext } from '../app/context';
import { moodLine, moodName } from '../domain/name';
import { makeId } from '../domain/recipe';
import { encodeRelay, relayMix, type RelayPayload } from '../domain/relay';
import type { MoodRecipe, ReceivedMood, SceneTheme } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisInlineSummary } from '../i18n/labels';
import { appendReceived, readReceived, writeReceived } from '../storage/local';
import { renderScene } from '../visual/mood-scene';
import { sceneDescription, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, el, iconSpan, toast } from './dom';
import { openReplyComposer } from './relay-compose';
import { SceneView } from './scene-controller';

function miniCard(
  recipe: MoodRecipe,
  label: string,
  locale: ReturnType<typeof getLocale>,
  theme: SceneTheme,
): HTMLElement {
  const canvas = el('canvas', {
    class: 'relay-small-canvas',
    attrs: { width: 300, height: 180, 'aria-hidden': 'true' },
  });
  const cctx = canvas.getContext('2d');
  if (cctx) renderScene(cctx, recipe, 8.4, 'low', theme);
  return el(
    'div',
    { class: 'relay-small panel' },
    canvas,
    el('p', { class: 'eyebrow eyebrow-muted', text: label }),
    el('h3', { class: 'relay-small-name', text: moodName(recipe, locale) }),
    el('p', { class: 'field-hint', text: moodLine(recipe, locale) }),
  );
}

/** 기분 릴레이 도착 화면: 두 기분(보낸 사람·답장)과 그 사이의 합성 기분을 보여 준다. */
export function renderRelayView(root: HTMLElement, ctx: ViewContext, payload?: RelayPayload): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();

  if (!payload) {
    const view = el(
      'section',
      { class: 'view relay-view' },
      el(
        'div',
        { class: 'view-head' },
        el(
          'button',
          {
            class: 'btn btn-ghost back-btn',
            attrs: { type: 'button' },
            on: { click: () => ctx.navigate('#studio') },
          },
          iconSpan('arrow-left', 18),
          el('span', { text: t('common.back') }),
        ),
        el('h1', { class: 'view-title', text: t('relay.title') }),
      ),
      el(
        'div',
        { class: 'empty-state panel' },
        el('div', { class: 'empty-icon', attrs: { 'aria-hidden': 'true' } }, iconSpan('heart', 30)),
        el('h2', { text: t('relay.emptyTitle') }),
        el('p', { text: t('relay.emptyBody') }),
        el(
          'button',
          {
            class: 'btn btn-primary btn-pulse',
            attrs: { type: 'button' },
            on: { click: () => ctx.navigate('#studio') },
          },
          el('span', { text: t('relay.emptyCta') }),
        ),
      ),
    );
    root.replaceChildren(view);
    return () => ac.abort();
  }

  const relay = payload;
  const mixed = relayMix(relay);
  const mixedName = moodName(mixed, locale);
  const theme = store.state.settings.sceneTheme;
  const code = encodeRelay(relay.mine, relay.reply);

  // 받은 기분 보관함에 합성 기분 기록
  try {
    const received: ReceivedMood = {
      id: makeId('recv'),
      code,
      receivedAt: Date.now(),
      recipe: { ...mixed },
      name: mixedName,
    };
    writeReceived(appendReceived(readReceived(), received));
  } catch {
    // ignore
  }

  const info = sceneRgb(mixed, locale);
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: { id: 'relay-scene', role: 'img', 'aria-label': sceneDescription(mixed, locale, theme) },
  });
  const badge = el('div', {
    class: 'scene-badge',
    attrs: { 'aria-hidden': 'true' },
    text: `${info.skyName} · ${weatherLabel(info.weather, locale)}`,
  });

  const listenIcon = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const listenLabel = el('span', { text: t('share.listen') });
  const listenBtn = el(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-pulse',
      attrs: { type: 'button', id: 'relay-listen-btn', 'aria-pressed': 'false' },
    },
    listenIcon,
    listenLabel,
  );
  const adoptBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'relay-adopt-btn' } },
    iconSpan('refresh', 17),
    el('span', { text: t('relay.adopt') }),
  );
  const replyBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'relay-reply-btn' } },
    iconSpan('heart', 17),
    el('span', { text: t('relay.replyAgain') }),
  );

  const mixedCard = el(
    'div',
    { class: 'mood-head relay-mixed-head panel' },
    el('p', { class: 'eyebrow', text: t('relay.betweenLabel') }),
    el('h2', { class: 'mood-name', attrs: { id: 'relay-name' }, text: mixedName }),
    el('p', { class: 'mood-line', text: moodLine(mixed, locale) }),
    el('p', { class: 'field-hint', text: axisInlineSummary(mixed) }),
    el('div', { class: 'share-actions' }, listenBtn, adoptBtn, replyBtn),
  );

  const view = el(
    'section',
    { class: 'view relay-view' },
    el(
      'div',
      { class: 'view-head' },
      el(
        'button',
        {
          class: 'btn btn-ghost back-btn',
          attrs: { type: 'button' },
          on: { click: () => ctx.navigate('#studio') },
        },
        iconSpan('arrow-left', 18),
        el('span', { text: t('common.back') }),
      ),
      el('h1', { class: 'view-title', text: t('relay.title') }),
      el(
        'nav',
        { class: 'head-links', attrs: { 'aria-label': t('shell.mainNav') } },
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#received' } },
          iconSpan('heart', 16),
          el('span', { text: t('received.title') }),
        ),
      ),
    ),
    el('p', { class: 'view-lead', text: t('relay.lead') }),
    el(
      'div',
      { class: 'relay-grid' },
      el('div', { class: 'scene-card relay-scene' }, canvas, badge),
      mixedCard,
    ),
    el(
      'div',
      { class: 'relay-originals' },
      miniCard(relay.mine, t('relay.mineLabel'), locale, theme),
      miniCard(relay.reply, t('relay.theirsLabel'), locale, theme),
    ),
  );
  root.replaceChildren(view);

  const sceneView = new SceneView(canvas, mixed, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
    getTheme: () => store.state.settings.sceneTheme,
  });

  let starting = false;
  const syncPlay = (): void => {
    const playing = store.state.playing;
    listenBtn.setAttribute('aria-pressed', String(playing));
    listenBtn.classList.toggle('btn-pulse', !playing);
    listenLabel.textContent = playing ? t('share.listenOff') : t('share.listen');
    listenIcon.replaceChildren(iconSpan(playing ? 'stop' : 'play', 20));
  };
  const toggleListen = async (): Promise<void> => {
    if (starting) return;
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
      return;
    }
    starting = true;
    try {
      engine.setRecipe(mixed);
      await engine.start();
      if (engine.isPlaying) {
        store.setPlaying(true);
        announce(t('relay.listenStarted'));
      } else {
        toast(t('share.listenFailed'));
      }
    } catch {
      engine.stop();
      store.setPlaying(false);
      toast(t('share.listenFailed'));
    } finally {
      starting = false;
    }
  };

  listenBtn.addEventListener('click', () => void toggleListen(), { signal });
  adoptBtn.addEventListener(
    'click',
    () => {
      store.loadMood({ recipe: mixed, name: '', nameLocked: false });
      ctx.navigate('#studio');
    },
    { signal },
  );
  replyBtn.addEventListener('click', () => openReplyComposer(ctx, { recipe: mixed, name: mixedName }), {
    signal,
  });
  window.addEventListener('mood-synth:media-play', () => void toggleListen(), { signal });

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.playing !== prev.playing) syncPlay();
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (s.reducedMotion !== prev.reducedMotion) sceneView.refresh();
    if (s.settings.sceneTheme !== prev.settings.sceneTheme) {
      sceneView.refresh();
      canvas.setAttribute('aria-label', sceneDescription(mixed, locale, s.settings.sceneTheme));
    }
  });
  syncPlay();

  return () => {
    ac.abort();
    unsubscribe();
    sceneView.destroy();
  };
}

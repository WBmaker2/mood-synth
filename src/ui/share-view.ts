import type { ViewContext } from '../app/context';
import { moodLine, moodName } from '../domain/name';
import { AXES, makeId } from '../domain/recipe';
import type { MoodRecipe, ReceivedMood, SavedMood } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisLabel } from '../i18n/labels';
import { appendReceived, readReceived, writeReceived } from '../storage/local';
import { sceneDescription, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, el, iconSpan, toast } from './dom';
import { openReplyComposer } from './relay-compose';
import { saveMoodWithLimit } from './save-flow';
import { SceneView } from './scene-controller';

export interface SharePayload {
  recipe: MoodRecipe;
  code: string;
}

/**
 * 공유 링크로 들어온 화면. 자동 재생하지 않고 ‘소리 듣기’를 눌러야 소리가 난다.
 * 메모·고정 이름은 링크에 없으므로 자동 생성 이름만 보여 준다.
 */
export function renderShareView(root: HTMLElement, ctx: ViewContext, share: SharePayload): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();
  const recipe = share.recipe;
  const autoName = moodName(recipe, locale);
  const audioSupported = engine.isSupported();

  // 받은 기분 보관함에 자동 기록(같은 공유 코드는 최신 한 개만)
  try {
    const received: ReceivedMood = {
      id: makeId('recv'),
      code: share.code,
      receivedAt: Date.now(),
      recipe: { ...recipe },
      name: autoName,
    };
    writeReceived(appendReceived(readReceived(), received));
  } catch {
    // 저장 실패해도 화면은 그대로 동작한다.
  }

  const info = sceneRgb(recipe, locale);
  const theme = store.state.settings.sceneTheme;
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: { role: 'img', 'aria-label': sceneDescription(recipe, locale, theme) },
  });
  const sceneBadge = el('div', {
    class: 'scene-badge',
    attrs: { 'aria-hidden': 'true' },
    text: `${info.skyName} · ${weatherLabel(info.weather, locale)}`,
  });

  const axisChips = el(
    'dl',
    { class: 'axis-chips axis-chips-on-panel', attrs: { 'aria-label': t('share.axesLabel') } },
    AXES.map((axis) =>
      el(
        'div',
        { class: 'axis-chip' },
        el('dt', { text: axisLabel(axis.key) }),
        el('dd', { text: String(recipe[axis.key]) }),
      ),
    ),
  );

  const listenLabel = el('span', { text: t('share.listen') });
  const listenIconHost = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const listenBtn = el(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-pulse',
      attrs: { type: 'button', id: 'share-listen-btn', 'aria-pressed': 'false' },
    },
    listenIconHost,
    listenLabel,
  );
  const saveBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'share-save-btn' } },
    iconSpan('save', 17),
    el('span', { text: t('share.save') }),
  );
  const adoptBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'share-adopt-btn' } },
    iconSpan('refresh', 17),
    el('span', { text: t('share.adopt') }),
  );
  const replyBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'share-reply-btn' } },
    iconSpan('heart', 17),
    el('span', { text: t('relay.replyButton') }),
  );

  const section = el(
    'section',
    { class: 'view share-view' },
    el(
      'div',
      { class: 'share-card panel' },
      el(
        'div',
        { class: 'share-topline' },
        el('p', { class: 'eyebrow eyebrow-muted', text: t('share.eyebrow') }),
        el('a', { class: 'link-btn', attrs: { href: '#studio' }, text: t('share.back') }),
      ),
      el(
        'h1',
        { class: 'share-title' },
        t('share.title'),
        ' ',
        el('span', { class: 'share-star', attrs: { 'aria-hidden': 'true' }, text: '✦' }),
      ),
      el(
        'div',
        { class: 'share-layout' },
        el('div', { class: 'scene-card share-scene' }, canvas, sceneBadge),
        el(
          'div',
          { class: 'share-info' },
          el('p', { class: 'eyebrow eyebrow-muted', text: t('share.moodLabel') }),
          el('h2', { class: 'mood-name share-mood-name', text: autoName }),
          el('p', { class: 'mood-line share-mood-line', text: moodLine(recipe, locale) }),
          axisChips,
          el('div', { class: 'share-actions' }, listenBtn, saveBtn, adoptBtn, replyBtn),
          el('p', { class: 'field-hint', text: t('share.hint') }),
        ),
      ),
    ),
  );
  root.replaceChildren(section);

  const sceneView = new SceneView(canvas, recipe, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
    getTheme: () => store.state.settings.sceneTheme,
  });

  let starting = false;

  const syncPlay = (): void => {
    const playing = store.state.playing;
    listenBtn.setAttribute('aria-pressed', String(playing));
    listenBtn.classList.toggle('is-playing', playing);
    listenBtn.classList.toggle('btn-pulse', !playing && audioSupported);
    listenLabel.textContent = playing ? t('share.listenOff') : t('share.listen');
    listenIconHost.replaceChildren(iconSpan(playing ? 'stop' : 'play', 20));
    listenBtn.disabled = !audioSupported;
    if (!audioSupported) listenBtn.classList.remove('btn-pulse');
  };

  const toggleListen = async (): Promise<void> => {
    if (!audioSupported || starting) return;
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
      announce(t('share.listenStopped'));
      return;
    }
    starting = true;
    try {
      engine.setRecipe(recipe);
      await engine.start();
      if (engine.isPlaying) {
        store.setPlaying(true);
        announce(t('share.listenStarted'));
      } else {
        throw new Error('start failed');
      }
    } catch {
      engine.stop();
      store.setPlaying(false);
      toast(t('share.listenFailed'));
    } finally {
      starting = false;
    }
  };

  const handleSave = async (): Promise<void> => {
    const mood: SavedMood = {
      id: makeId('mood'),
      createdAt: Date.now(),
      recipe: { ...recipe },
      name: autoName,
      note: '',
    };
    const result = await saveMoodWithLimit(mood);
    if (result === 'saved' || result === 'evicted') toast(t('share.saved'));
    else if (result === 'duplicate') toast(t('share.duplicate', { name: autoName }));
  };

  const handleAdopt = (): void => {
    ctx.store.loadMood({ recipe, name: autoName, note: '', nameLocked: false });
    ctx.navigate('#studio');
  };

  listenBtn.addEventListener('click', () => void toggleListen(), { signal });
  saveBtn.addEventListener('click', () => void handleSave(), { signal });
  adoptBtn.addEventListener('click', handleAdopt, { signal });
  replyBtn.addEventListener('click', () => openReplyComposer(ctx, { recipe, name: autoName }), { signal });
  window.addEventListener('mood-synth:media-play', () => void toggleListen(), { signal });

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.playing !== prev.playing) syncPlay();
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (s.reducedMotion !== prev.reducedMotion) sceneView.refresh();
    if (s.settings.sceneTheme !== prev.settings.sceneTheme) {
      sceneView.refresh();
      const nextTheme = s.settings.sceneTheme;
      canvas.setAttribute('aria-label', sceneDescription(recipe, locale, nextTheme));
    }
  });

  syncPlay();

  return () => {
    ac.abort();
    unsubscribe();
    sceneView.destroy();
  };
}

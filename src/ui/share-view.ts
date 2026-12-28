import type { ViewContext } from '../app/context';
import { moodLine, moodName } from '../domain/name';
import { AXES, makeId } from '../domain/recipe';
import type { MoodRecipe, ReceivedMood, SavedMood } from '../domain/types';
import { appendReceived, readReceived, writeReceived } from '../storage/local';
import { sceneDescription, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, el, iconSpan, toast } from './dom';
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
  const recipe = share.recipe;
  const autoName = moodName(recipe);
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

  const info = sceneRgb(recipe);
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: { role: 'img', 'aria-label': sceneDescription(recipe) },
  });
  const sceneBadge = el('div', { class: 'scene-badge', attrs: { 'aria-hidden': 'true' }, text: `${info.skyName} 하늘 · ${weatherLabel(info.weather)}` });

  const axisChips = el(
    'dl',
    { class: 'axis-chips axis-chips-on-panel', attrs: { 'aria-label': '축 값' } },
    AXES.map((axis) => el('div', { class: 'axis-chip' }, el('dt', { text: axis.label }), el('dd', { text: String(recipe[axis.key]) }))),
  );

  const listenLabel = el('span', { text: '소리 듣기' });
  const listenBtn = el('button', { class: 'btn btn-primary btn-lg btn-pulse', attrs: { type: 'button', id: 'share-listen-btn', 'aria-pressed': 'false' } }, el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } }), listenLabel);
  const saveBtn = el('button', { class: 'btn btn-secondary', attrs: { type: 'button', id: 'share-save-btn' } }, iconSpan('save', 17), el('span', { text: '내 기분으로 저장' }));
  const adoptBtn = el('button', { class: 'btn btn-soft', attrs: { type: 'button', id: 'share-adopt-btn' } }, iconSpan('refresh', 17), el('span', { text: '내 스튜디오에서 이어서 만들기' }));

  const section = el(
    'section',
    { class: 'view share-view' },
    el(
      'div',
      { class: 'share-card panel' },
      el(
        'div',
        { class: 'share-topline' },
        el('p', { class: 'eyebrow eyebrow-muted', text: '공유 링크로 도착' }),
        el('a', { class: 'link-btn', attrs: { href: '#studio' }, text: '내 스튜디오로 돌아가기' }),
      ),
      el('h1', { class: 'share-title' }, '친구가 만든 기분이 도착했어요 ', el('span', { class: 'share-star', attrs: { 'aria-hidden': 'true' }, text: '✦' })),
      el(
        'div',
        { class: 'share-layout' },
        el('div', { class: 'scene-card share-scene' }, canvas, sceneBadge),
        el(
          'div',
          { class: 'share-info' },
          el('p', { class: 'eyebrow eyebrow-muted', text: '기분 이름' }),
          el('h2', { class: 'mood-name share-mood-name', text: autoName }),
          el('p', { class: 'mood-line share-mood-line', text: moodLine(recipe) }),
          axisChips,
          el('div', { class: 'share-actions' }, listenBtn, saveBtn, adoptBtn),
          el('p', {
            class: 'field-hint',
            text: '소리는 ‘소리 듣기’를 눌러야 시작돼요. 공유 링크에는 슬라이더 값과 시드만 담겨요.',
          }),
        ),
      ),
    ),
  );
  root.replaceChildren(section);

  const sceneView = new SceneView(canvas, recipe, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
  });

  let starting = false;

  const syncPlay = (): void => {
    const playing = store.state.playing;
    listenBtn.setAttribute('aria-pressed', String(playing));
    listenBtn.classList.toggle('is-playing', playing);
    listenBtn.classList.toggle('btn-pulse', !playing && audioSupported);
    listenLabel.textContent = playing ? '소리 끄기' : '소리 듣기';
    listenBtn.querySelector('.listen-icon')!.replaceChildren(iconSpan(playing ? 'stop' : 'play', 20));
    listenBtn.disabled = !audioSupported;
    if (!audioSupported) listenBtn.classList.remove('btn-pulse');
  };

  const toggleListen = async (): Promise<void> => {
    if (!audioSupported || starting) return;
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
      announce('소리를 껐어요.');
      return;
    }
    starting = true;
    try {
      engine.setRecipe(recipe);
      await engine.start();
      if (engine.isPlaying) {
        store.setPlaying(true);
        announce('친구가 만든 기분의 소리를 켰어요.');
      } else {
        throw new Error('start failed');
      }
    } catch {
      engine.stop();
      store.setPlaying(false);
      toast('소리를 시작하지 못했어요. 다시 한 번 눌러 주세요.');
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
    if (result === 'saved' || result === 'evicted') {
      toast('내 저장 목록에 담았어요. ‘목록’에서 다시 열 수 있어요.');
    }
  };

  const handleAdopt = (): void => {
    ctx.store.loadMood({ recipe, name: autoName, note: '', nameLocked: false });
    ctx.navigate('#studio');
  };

  listenBtn.addEventListener('click', () => void toggleListen(), { signal });
  saveBtn.addEventListener('click', () => void handleSave(), { signal });
  adoptBtn.addEventListener('click', handleAdopt, { signal });

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.playing !== prev.playing) syncPlay();
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (s.reducedMotion !== prev.reducedMotion) sceneView.refresh();
  });

  syncPlay();

  return () => {
    ac.abort();
    unsubscribe();
    sceneView.destroy();
  };
}

import type { ViewContext } from '../app/context';
import { axisSummary, moodLine, moodName } from '../domain/name';
import { AXES, PRESETS, makeId, presetForRecipe } from '../domain/recipe';
import { buildShareUrl, encodeShare } from '../domain/share';
import type { AxisKey, PresetId, SavedMood } from '../domain/types';
import { cardFilename, downloadCard, renderCardCanvas } from '../export/card';
import { downloadBlob } from '../export/download';
import { MoodVideoRecorder, videoFilename, videoSupport } from '../export/video';
import { renderOfflineWav, wavFilename, wavSupported } from '../export/wav';
import { sceneDescription, sceneGradient, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, copyText, el, iconSpan, toast } from './dom';
import { openModal } from './modal';
import { saveMoodWithLimit } from './save-flow';
import { SceneView } from './scene-controller';
import { animateAxisValues, createSliders, type AxisValues } from './sliders';

export interface StudioOptions {
  invalidShare?: boolean;
}

/**
 * 스튜디오 화면: 장면 · 기분 이름 · 슬라이더 4개 · 프리셋 · 메모 · 듣기/저장/공유/내보내기.
 * 소리는 오직 ‘기분 듣기’ 버튼으로만 시작한다.
 */
export function renderStudioView(root: HTMLElement, ctx: ViewContext, opts: StudioOptions = {}): () => void {
  const { store, engine } = ctx;
  const initial = store.state;
  const ac = new AbortController();
  const { signal } = ac;
  const audioSupported = engine.isSupported();
  const canNativeShare = typeof (navigator as Navigator & { share?: unknown }).share === 'function';

  // ───────────── DOM ─────────────
  const bannerText = el('span', { text: '공유 링크가 올바르지 않아 기본 기분으로 시작해요.' });
  const banner = el(
    'div',
    { class: 'banner', attrs: { role: 'status' } },
    el('span', { class: 'banner-star', attrs: { 'aria-hidden': 'true' }, text: '✦' }),
    bannerText,
    el(
      'button',
      { class: 'banner-close', attrs: { type: 'button', 'aria-label': '안내 닫기' }, on: { click: () => { banner.hidden = true; } } },
      iconSpan('x', 16),
    ),
  );
  banner.hidden = !opts.invalidShare;

  // 장면
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: { id: 'mood-scene', role: 'img', 'aria-label': sceneDescription(initial.recipe) },
  });
  const sceneBadge = el('div', { class: 'scene-badge', attrs: { 'aria-hidden': 'true' } });
  const sceneCard = el('section', { class: 'scene-card', attrs: { 'aria-label': '기분 장면' } }, canvas, sceneBadge);

  // 기분 머리말
  const nameEl = el('h2', { class: 'mood-name', attrs: { id: 'mood-name' }, text: initial.name });
  const nameEditLabel = el('span', { text: '이름 고정' });
  const nameEditBtn = el(
    'button',
    { class: 'btn btn-ghost btn-small name-edit-btn', attrs: { type: 'button', id: 'name-edit-btn', 'aria-expanded': 'false', 'aria-controls': 'name-editor' } },
    iconSpan('lock', 16),
    nameEditLabel,
  );
  const nameInput = el('input', {
    class: 'text-input',
    attrs: { id: 'name-input', type: 'text', maxlength: 20, autocomplete: 'off', placeholder: '기분 이름 (최대 20자)' },
  });
  const nameCancelBtn = el('button', { class: 'btn btn-ghost btn-small', attrs: { type: 'button' }, text: '취소' });
  const nameEditor = el(
    'form',
    { class: 'name-editor', attrs: { id: 'name-editor', hidden: true } },
    el('label', { class: 'sr-only', attrs: { for: 'name-input' }, text: '기분 이름 직접 입력 (최대 20자)' }),
    nameInput,
    el(
      'div',
      { class: 'name-editor-actions' },
      el('button', { class: 'btn btn-primary btn-small', attrs: { type: 'submit' } }, iconSpan('check', 16), el('span', { text: '저장' })),
      nameCancelBtn,
    ),
  );
  const lockResetBtn = el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '자동 이름으로' });
  const lockChip = el(
    'div',
    { class: 'lock-chip', attrs: { hidden: true } },
    iconSpan('lock', 14),
    el('span', { text: '고정한 이름' }),
    el('span', { class: 'lock-chip-sep', attrs: { 'aria-hidden': 'true' }, text: '·' }),
    lockResetBtn,
  );
  const moodLineEl = el('p', { class: 'mood-line' });
  const chipValues = new Map<AxisKey, HTMLElement>();
  const axisChips = el(
    'dl',
    { class: 'axis-chips axis-chips-on-scene', attrs: { 'aria-label': '축 값' } },
    AXES.map((axis) => {
      const value = el('dd', { attrs: { 'data-axis-value': axis.key }, text: String(initial.recipe[axis.key]) });
      chipValues.set(axis.key, value);
      return el('div', { class: 'axis-chip' }, el('dt', { text: axis.label }), value);
    }),
  );
  const head = el(
    'section',
    { class: 'mood-head', attrs: { 'aria-labelledby': 'mood-name' } },
    el(
      'div',
      { class: 'mood-head-top' },
      el('div', { class: 'mood-head-bar' }, el('p', { class: 'eyebrow', text: '오늘의 기분' }), nameEditBtn),
      nameEl,
      nameEditor,
      lockChip,
      moodLineEl,
    ),
    axisChips,
  );

  // 조절 패널
  const sliders = createSliders(store);
  const presetButtons = new Map<PresetId, HTMLButtonElement>();
  const presetRow = el('div', { class: 'preset-row', attrs: { role: 'group', 'aria-label': '프리셋' } });
  for (const preset of PRESETS) {
    const swatch = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
    swatch.style.setProperty('background', sceneGradient({ ...preset.recipe, seed: 0 }));
    const btn = el('button', { class: 'preset-chip', attrs: { type: 'button', 'aria-pressed': 'false' }, dataset: { preset: preset.id } }, swatch, el('span', { text: preset.name }));
    presetButtons.set(preset.id, btn);
    presetRow.appendChild(btn);
  }
  const noteInput = el('input', {
    class: 'text-input',
    attrs: { id: 'mood-note', type: 'text', maxlength: 40, autocomplete: 'off', placeholder: '오늘 기분을 한 줄로 남겨 보세요', 'aria-describedby': 'note-hint' },
  });
  const noteCount = el('span', { class: 'note-count', attrs: { 'aria-hidden': 'true' }, text: '0 / 40' });
  const controls = el(
    'section',
    { class: 'controls panel', attrs: { 'aria-label': '기분 조절' } },
    sliders.root,
    el('div', { class: 'presets' }, el('h3', { class: 'section-label', text: '프리셋' }), presetRow),
    el(
      'div',
      { class: 'note-field' },
      el('div', { class: 'note-head' }, el('label', { attrs: { for: 'mood-note' }, text: '메모 (선택)' }), noteCount),
      noteInput,
      el('p', { class: 'field-hint', attrs: { id: 'note-hint' }, text: '메모는 이 기기에만 저장되고 공유 링크·카드에는 담기지 않아요.' }),
    ),
  );

  // 실행 패널
  const shareCodeEl = el('code', { class: 'share-code', attrs: { id: 'share-code' } });
  const shareCopyBtn = el('button', { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'share-copy-btn' } }, iconSpan('copy', 16), el('span', { text: '공유 코드 복사' }));
  const shareNativeBtn = el('button', { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'share-native-btn', hidden: !canNativeShare } }, iconSpan('share', 16), el('span', { text: '공유하기' }));
  const shareBox = el(
    'div',
    { class: 'share-box' },
    el('p', { class: 'share-box-label', text: '공유 코드' }),
    shareCodeEl,
    el('div', { class: 'share-row' }, shareCopyBtn, shareNativeBtn),
    el('p', { class: 'field-hint', text: '링크를 아는 사람은 누구나 이 기분을 볼 수 있어요. 메모와 내가 고정한 이름은 링크에 담기지 않아요.' }),
  );

  const listenIconHost = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const listenLabel = el('span', { text: '기분 듣기' });
  const listenBtn = el('button', { class: 'btn btn-primary btn-lg btn-pulse', attrs: { type: 'button', id: 'listen-btn', 'aria-pressed': 'false' } }, listenIconHost, listenLabel);
  const saveBtn = el('button', { class: 'btn btn-secondary btn-lg', attrs: { type: 'button', id: 'save-btn' } }, iconSpan('save', 18), el('span', { text: '기분 저장' }));
  const variationBtn = el('button', { class: 'btn btn-soft', attrs: { type: 'button', id: 'variation-btn' } }, iconSpan('shuffle', 17), el('span', { text: '새 변주' }));
  const cardBtn = el('button', { class: 'btn btn-soft', attrs: { type: 'button', id: 'card-btn' } }, iconSpan('image', 17), el('span', { text: '카드 PNG 저장' }));
  const videoBtn = el('button', { class: 'btn btn-soft', attrs: { type: 'button', id: 'video-btn', hidden: !videoSupport().supported } }, iconSpan('video', 17), el('span', { text: '15초 영상 저장' }));
  const wavBtn = el('button', { class: 'btn btn-soft', attrs: { type: 'button', id: 'wav-btn', hidden: !wavSupported() } }, iconSpan('wave', 17), el('span', { text: '30초 WAV 저장' }));
  const breathBtn = el('button', { class: 'btn btn-soft', attrs: { type: 'button', id: 'breath-btn' } }, iconSpan('breath', 17), el('span', { text: '호흡 가이드' }));
  const audioNote = el('p', {
    class: 'field-hint audio-note',
    attrs: { hidden: audioSupported },
    text: '이 브라우저에서는 소리를 낼 수 없어요. 색·날씨·이름·카드는 그대로 즐길 수 있어요.',
  });

  const actions = el(
    'section',
    { class: 'actions panel', attrs: { 'aria-label': '듣기와 저장' } },
    shareBox,
    el('div', { class: 'actions-primary' }, listenBtn, saveBtn),
    el('div', { class: 'action-grid' }, variationBtn, cardBtn, videoBtn, wavBtn, breathBtn),
    audioNote,
  );

  const grid = el('div', { class: 'studio-grid' }, sceneCard, head, controls, actions);
  const view = el('section', { class: 'view studio-view' }, banner, el('h1', { class: 'sr-only', text: '무드 신스 스튜디오' }), grid);
  root.replaceChildren(view);

  // ───────────── 장면 컨트롤러 ─────────────
  const sceneView = new SceneView(canvas, initial.recipe, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
    onSlowFrame: () => {
      if (store.state.settings.quality === 'high') {
        store.updateSettings({ quality: 'low' });
        toast('화면이 조금 느려서 화질을 낮췄어요. 설정에서 다시 바꿀 수 있어요.');
      }
    },
  });

  // ───────────── 상태 동기화 ─────────────
  let editorOpen = false;
  let wavBusy = false;
  let starting = false;
  let recordingAbort: AbortController | null = null;
  let nameDebounce: ReturnType<typeof setTimeout> | null = null;
  let cancelPresetAnim: (() => void) | null = null;

  const syncPlayButton = (): void => {
    const playing = store.state.playing;
    listenBtn.setAttribute('aria-pressed', String(playing));
    listenBtn.classList.toggle('is-playing', playing);
    listenBtn.classList.toggle('btn-pulse', !playing && audioSupported);
    listenLabel.textContent = playing ? '소리 끄기' : '기분 듣기';
    listenIconHost.replaceChildren(iconSpan(playing ? 'stop' : 'play', 20));
  };

  const syncLockState = (): void => {
    const locked = store.state.recording;
    const lockables: Array<HTMLButtonElement | HTMLInputElement> = [
      saveBtn,
      variationBtn,
      cardBtn,
      videoBtn,
      wavBtn,
      breathBtn,
      shareCopyBtn,
      shareNativeBtn,
      nameEditBtn,
      lockResetBtn,
      ...presetButtons.values(),
    ];
    for (const node of lockables) node.disabled = locked;
    listenBtn.disabled = locked || !audioSupported;
    wavBtn.disabled = locked || wavBusy;
    for (const input of Array.from(sliders.root.querySelectorAll<HTMLInputElement>('input[type="range"]'))) {
      input.disabled = locked;
    }
    controls.classList.toggle('is-locked', locked);
    actions.classList.toggle('is-locked', locked);
  };

  const syncVisuals = (): void => {
    const s = store.state;
    const r = s.recipe;
    const info = sceneRgb(r);

    nameEl.textContent = s.name;
    nameEl.classList.toggle('long-name', Array.from(s.name).length > 12);
    moodLineEl.textContent = moodLine(r);
    canvas.setAttribute('aria-label', sceneDescription(r));
    sceneBadge.textContent = `${info.skyName} 하늘 · ${weatherLabel(info.weather)}`;
    head.style.setProperty('--head-top', info.top);
    head.style.setProperty('--head-bottom', info.bottom);
    head.style.setProperty('--head-accent', info.accent);

    for (const axis of AXES) chipValues.get(axis.key)!.textContent = String(r[axis.key]);
    sliders.sync(r);
    shareCodeEl.textContent = encodeShare(r);

    const activePreset = presetForRecipe(r);
    for (const [id, btn] of presetButtons) btn.setAttribute('aria-pressed', String(id === activePreset));

    nameEditBtn.setAttribute('aria-expanded', String(editorOpen));
    nameEditLabel.textContent = editorOpen ? '닫기' : s.nameLocked ? '이름 수정' : '이름 고정';
    nameEditBtn.classList.toggle('is-locked-name', s.nameLocked);
    lockChip.hidden = !(s.nameLocked && !editorOpen);

    if (document.activeElement !== noteInput) noteInput.value = s.note;
    noteCount.textContent = `${Array.from(noteInput.value).length} / 40`;

    sceneView.setRecipe(r);
    syncPlayButton();
    syncLockState();
  };

  // ───────────── 동작 ─────────────
  const cancelPreset = (): void => {
    if (cancelPresetAnim) {
      cancelPresetAnim();
      cancelPresetAnim = null;
    }
  };

  const closeNameEditor = (): void => {
    editorOpen = false;
    nameEditor.hidden = true;
    syncVisuals();
  };

  const openNameEditor = (): void => {
    if (store.state.recording) return;
    cancelPreset();
    editorOpen = true;
    nameEditor.hidden = false;
    nameInput.value = store.state.name;
    syncVisuals();
    nameInput.focus();
    nameInput.select();
  };

  const toggleListen = async (): Promise<void> => {
    if (store.state.recording || !audioSupported) return;
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
      announce('소리를 껐어요.');
      return;
    }
    if (starting) return;
    starting = true;
    try {
      engine.setRecipe(store.state.recipe);
      await engine.start();
      if (engine.isPlaying) {
        store.setPlaying(true);
        announce('소리를 켰어요. 슬라이더를 움직이면 다음 마디부터 소리가 따라와요.');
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
    if (store.state.recording) return;
    const s = store.state;
    const mood: SavedMood = {
      id: makeId('mood'),
      createdAt: Date.now(),
      recipe: { ...s.recipe },
      name: s.name,
      note: s.note,
    };
    const result = await saveMoodWithLimit(mood);
    if (result === 'saved') toast('기분을 저장했어요. 목록에서 다시 열 수 있어요.');
    else if (result === 'evicted') toast('가장 오래된 기분을 지우고 저장했어요.');
  };

  const handleVariation = (): void => {
    if (store.state.recording) return;
    store.randomizeSeed();
    toast('새 변주를 만들었어요. 멜로디와 노이즈가 새로 뽑히고 이름은 그대로예요.');
  };

  const handleCard = async (): Promise<void> => {
    if (store.state.recording) return;
    try {
      const s = store.state;
      const now = new Date();
      const card = renderCardCanvas(s.recipe, {
        name: s.name,
        date: s.settings.showDateOnCard ? now : null,
        sceneTime: sceneView.currentTime(),
      });
      await downloadCard(card, cardFilename(now));
      toast('기분 카드 PNG를 저장했어요.');
    } catch (error) {
      toast(error instanceof Error ? error.message : '카드를 저장하지 못했어요.');
    }
  };

  const handleWav = async (): Promise<void> => {
    if (store.state.recording || wavBusy) return;
    wavBusy = true;
    syncLockState();
    const label = wavBtn.querySelector('span:last-child');
    const prevLabel = label?.textContent ?? '30초 WAV 저장';
    if (label) label.textContent = 'WAV 만드는 중…';
    try {
      const s = store.state;
      const blob = await renderOfflineWav(s.recipe, {
        instrument: s.settings.instrument,
        volume: s.settings.volume,
      });
      downloadBlob(blob, wavFilename(new Date()));
      toast('30초 WAV 파일을 저장했어요.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'WAV를 만들지 못했어요.');
    } finally {
      wavBusy = false;
      if (label) label.textContent = prevLabel;
      syncLockState();
    }
  };

  const handleCopyShare = async (): Promise<void> => {
    if (store.state.recording) return;
    const url = buildShareUrl(location.href, store.state.recipe);
    const ok = await copyText(url);
    if (ok) {
      toast('공유 링크를 복사했어요. 링크를 아는 사람은 누구나 이 기분을 볼 수 있어요.');
    } else {
      toast('복사하지 못했어요. 주소창의 링크를 길게 눌러 복사해 주세요.');
    }
  };

  const handleNativeShare = async (): Promise<void> => {
    if (store.state.recording) return;
    const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
    if (typeof nav.share !== 'function') return;
    try {
      await nav.share({
        title: '무드 신스 — 기분 합성기',
        text: `무드 신스에서 만든 기분을 함께 들어 봐요.`,
        url: buildShareUrl(location.href, store.state.recipe),
      });
    } catch {
      // 사용자가 공유를 취소한 경우
    }
  };

  const startRecording = (): void => {
    if (store.state.recording) return;
    const support = videoSupport();
    if (!support.supported) return;
    cancelPreset();
    const abort = new AbortController();
    recordingAbort = abort;

    const numberEl = el('div', { class: 'record-number', attrs: { 'aria-hidden': 'true' }, text: '3' });
    const labelEl = el('p', { class: 'record-label', attrs: { 'aria-live': 'polite' }, text: '잠시 후 녹화가 시작돼요' });
    const fill = el('div', { class: 'record-fill' });
    const bar = el('div', {
      class: 'record-bar',
      attrs: { role: 'progressbar', 'aria-label': '녹화 진행', 'aria-valuemin': 0, 'aria-valuemax': 15, 'aria-valuenow': 0 },
    }, fill);
    const cancelBtn = el('button', { class: 'btn btn-secondary', attrs: { type: 'button', id: 'record-cancel-btn' }, text: '취소', on: { click: () => abort.abort() } });
    const body = el(
      'div',
      { class: 'record-body' },
      numberEl,
      labelEl,
      bar,
      el('p', { class: 'field-hint', text: '지금 화면과 소리를 15초 동안 WebM 영상으로 저장해요. 녹화 중에는 슬라이더와 버튼이 잠겨요.' }),
    );
    const modal = openModal({
      title: '15초 기분 영상 저장',
      body,
      actions: [cancelBtn],
      dismissible: false,
      className: 'modal-record',
    });

    store.setRecording(true);
    sceneView.setForceFrames(store.state.reducedMotion);

    void (async () => {
      try {
        if (!store.state.playing && audioSupported) {
          engine.setRecipe(store.state.recipe);
          await engine.start();
          if (engine.isPlaying) store.setPlaying(true);
        }
        const recorder = new MoodVideoRecorder();
        const blob = await recorder.record({
          canvas,
          audioStream: audioSupported ? engine.getMediaStream() : null,
          fps: 30,
          durationSec: 15,
          countdownSec: 3,
          signal: abort.signal,
          onPhase: (phase, remaining) => {
            if (phase === 'countdown') {
              numberEl.textContent = String(remaining);
              labelEl.textContent = '잠시 후 녹화가 시작돼요';
              fill.style.setProperty('width', '0%');
              bar.setAttribute('aria-valuenow', '0');
            } else {
              const total = 15;
              const done = Math.min(total, Math.max(0, total - remaining));
              numberEl.textContent = String(Math.max(0, remaining));
              labelEl.textContent = `녹화 중 · ${Math.max(0, remaining)}초 남았어요`;
              fill.style.setProperty('width', `${(done / total) * 100}%`);
              bar.setAttribute('aria-valuenow', String(done));
            }
          },
        });
        if (blob) {
          downloadBlob(blob, videoFilename(new Date()));
          labelEl.textContent = '영상이 저장됐어요';
          toast('15초 기분 영상을 저장했어요.');
        } else {
          announce('영상 녹화를 취소했어요.');
        }
      } catch (error) {
        toast(error instanceof Error ? error.message : '영상을 저장하지 못했어요.');
      } finally {
        recordingAbort = null;
        store.setRecording(false);
        sceneView.setForceFrames(false);
        modal.close();
      }
    })();
  };

  const handleAxisInput = (): void => {
    cancelPreset();
  };

  // ───────────── 이벤트 ─────────────
  listenBtn.addEventListener('click', () => void toggleListen(), { signal });
  saveBtn.addEventListener('click', () => void handleSave(), { signal });
  variationBtn.addEventListener('click', handleVariation, { signal });
  cardBtn.addEventListener('click', () => void handleCard(), { signal });
  videoBtn.addEventListener('click', startRecording, { signal });
  wavBtn.addEventListener('click', () => void handleWav(), { signal });
  breathBtn.addEventListener('click', () => ctx.openBreathing(), { signal });
  shareCopyBtn.addEventListener('click', () => void handleCopyShare(), { signal });
  shareNativeBtn.addEventListener('click', () => void handleNativeShare(), { signal });

  nameEditBtn.addEventListener('click', () => {
    if (store.state.recording) return;
    if (editorOpen) {
      closeNameEditor();
      nameEditBtn.focus();
    } else {
      openNameEditor();
    }
  }, { signal });

  nameEditor.addEventListener('submit', (event) => {
    event.preventDefault();
    if (store.state.recording) return;
    const raw = nameInput.value;
    store.setNameCustom(raw);
    const locked = store.state.nameLocked;
    closeNameEditor();
    toast(locked ? `이름을 ‘${store.state.name}’(으)로 고정했어요. 슬라이더를 움직여도 이름이 유지돼요.` : '자동 이름으로 되돌렸어요.');
    nameEditBtn.focus();
  }, { signal });

  nameEditor.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeNameEditor();
      nameEditBtn.focus();
    }
  }, { signal });

  nameCancelBtn.addEventListener('click', () => {
    closeNameEditor();
    nameEditBtn.focus();
  }, { signal });

  lockResetBtn.addEventListener('click', () => {
    if (store.state.recording) return;
    store.resetName();
    closeNameEditor();
    toast('자동 이름으로 되돌렸어요.');
    nameEditBtn.focus();
  }, { signal });

  for (const preset of PRESETS) {
    const btn = presetButtons.get(preset.id)!;
    btn.addEventListener('click', () => {
      if (store.state.recording) return;
      cancelPreset();
      const s = store.state;
      const from: AxisValues = {
        energy: s.recipe.energy,
        temperature: s.recipe.temperature,
        brightness: s.recipe.brightness,
        weight: s.recipe.weight,
      };
      const to: AxisValues = {
        energy: preset.recipe.energy,
        temperature: preset.recipe.temperature,
        brightness: preset.recipe.brightness,
        weight: preset.recipe.weight,
      };
      if (s.reducedMotion) {
        store.applyPreset(preset.id);
        announce(`${preset.name} 프리셋을 적용했어요. 기분 이름: ${moodName({ ...from, ...to })}`);
        return;
      }
      cancelPresetAnim = animateAxisValues(from, to, 320, (values) => {
        store.setAxes(values);
      });
    }, { signal });
  }

  sliders.root.addEventListener('pointerdown', handleAxisInput, { signal });
  sliders.root.addEventListener('keydown', handleAxisInput, { signal });

  noteInput.addEventListener('input', () => {
    noteCount.textContent = `${Array.from(noteInput.value).length} / 40`;
    store.setNote(noteInput.value);
  }, { signal });
  noteInput.addEventListener('blur', () => {
    noteInput.value = store.state.note;
    noteCount.textContent = `${Array.from(noteInput.value).length} / 40`;
  }, { signal });

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.recipe !== prev.recipe) {
      if (nameDebounce !== null) clearTimeout(nameDebounce);
      nameDebounce = setTimeout(() => {
        nameDebounce = null;
        const cur = store.state;
        announce(`기분 이름: ${cur.name}. ${axisSummary(cur.recipe)}`);
      }, 300);
    }
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (s.reducedMotion !== prev.reducedMotion) sceneView.refresh();
    syncVisuals();
  });

  syncVisuals();

  return () => {
    ac.abort();
    unsubscribe();
    if (nameDebounce !== null) clearTimeout(nameDebounce);
    cancelPreset();
    if (recordingAbort) recordingAbort.abort();
    sceneView.destroy();
  };
}

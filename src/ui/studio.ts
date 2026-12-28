import { deriveAudioParams } from '../audio/mapping';
import type { ViewContext } from '../app/context';
import { axisSummary, moodLine, moodName } from '../domain/name';
import { AXES, PRESETS, makeId, presetForRecipe } from '../domain/recipe';
import { buildShareUrl, encodeShare } from '../domain/share';
import type { AxisKey, PresetId, SavedMood } from '../domain/types';
import { cardFilename, downloadCard, renderCardCanvas } from '../export/card';
import { downloadBlob } from '../export/download';
import { MoodVideoRecorder, videoFilename, videoSupport } from '../export/video';
import { loopSeconds, renderOfflineWav, wavFilename, wavSupported } from '../export/wav';
import { getLocale, t } from '../i18n';
import { axisLabel, presetLabel } from '../i18n/labels';
import { renderScene } from '../visual/mood-scene';
import { sceneDescription, sceneGradient, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, copyText, el, iconSpan, toast } from './dom';
import { openModal, type ModalHandle } from './modal';
import { createOnboardingCard, shouldShowOnboarding } from './onboarding';
import { saveMoodWithLimit } from './save-flow';
import { SceneView } from './scene-controller';
import { animateAxisValues, createSliders, type AxisValues } from './sliders';

export interface StudioOptions {
  invalidShare?: boolean;
}

type VideoFormat = 'screen' | 'portrait';
type VideoQuality = 'standard' | 'light';
type WavModeChoice = 'fixed' | 'loop';

interface RadioRow {
  row: HTMLLabelElement;
  input: HTMLInputElement;
}

function radioRow(
  name: string,
  value: string,
  checked: boolean,
  title: string,
  hint?: string,
  id?: string,
): RadioRow {
  const input = el('input', { attrs: { type: 'radio', name, value, ...(id ? { id } : {}) } });
  input.checked = checked;
  const row = el(
    'label',
    { class: 'radio-row' },
    input,
    el(
      'span',
      { class: 'radio-text' },
      el('span', { class: 'radio-title', text: title }),
      hint ? el('span', { class: 'radio-hint', text: hint }) : null,
    ),
  );
  return { row, input };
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
  const locale = getLocale();
  const nav = navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data?: ShareData) => boolean;
  };
  const canNativeShare = typeof nav.share === 'function';
  const canShareFiles = (() => {
    try {
      if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
      const probe = new File(['x'], 'probe.png', { type: 'image/png' });
      return nav.canShare({ files: [probe] });
    } catch {
      return false;
    }
  })();

  // ───────────── DOM ─────────────
  const onboardingHost = el('div', { class: 'onboarding-host' });
  if (shouldShowOnboarding()) onboardingHost.appendChild(createOnboardingCard());

  const banner = el(
    'div',
    { class: 'banner', attrs: { role: 'status' } },
    el('span', { class: 'banner-star', attrs: { 'aria-hidden': 'true' }, text: '✦' }),
    el('span', { text: t('studio.invalidShare') }),
    el(
      'button',
      {
        class: 'banner-close',
        attrs: { type: 'button', 'aria-label': t('studio.closeNotice') },
        on: {
          click: () => {
            banner.hidden = true;
          },
        },
      },
      iconSpan('x', 16),
    ),
  );
  banner.hidden = !opts.invalidShare;

  // 장면
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: { id: 'mood-scene', role: 'img', 'aria-label': sceneDescription(initial.recipe, locale) },
  });
  const sceneBadge = el('div', { class: 'scene-badge', attrs: { 'aria-hidden': 'true' } });
  const sceneCard = el(
    'section',
    { class: 'scene-card', attrs: { 'aria-label': t('studio.sceneLabel') } },
    canvas,
    sceneBadge,
  );

  // 기분 머리말
  const nameEl = el('h2', { class: 'mood-name', attrs: { id: 'mood-name' }, text: initial.name });
  const nameEditLabel = el('span', { text: t('studio.nameEdit') });
  const nameEditBtn = el(
    'button',
    {
      class: 'btn btn-ghost btn-small name-edit-btn',
      attrs: {
        type: 'button',
        id: 'name-edit-btn',
        'aria-expanded': 'false',
        'aria-controls': 'name-editor',
      },
    },
    iconSpan('lock', 16),
    nameEditLabel,
  );
  const nameInput = el('input', {
    class: 'text-input',
    attrs: {
      id: 'name-input',
      type: 'text',
      maxlength: 20,
      autocomplete: 'off',
      placeholder: t('studio.namePlaceholder'),
    },
  });
  const nameCancelBtn = el('button', {
    class: 'btn btn-ghost btn-small',
    attrs: { type: 'button' },
    text: t('studio.cancel'),
  });
  const nameEditor = el(
    'form',
    { class: 'name-editor', attrs: { id: 'name-editor', hidden: true } },
    el('label', { class: 'sr-only', attrs: { for: 'name-input' }, text: t('studio.nameInputLabel') }),
    nameInput,
    el(
      'div',
      { class: 'name-editor-actions' },
      el(
        'button',
        { class: 'btn btn-primary btn-small', attrs: { type: 'submit' } },
        iconSpan('check', 16),
        el('span', { text: t('studio.saveName') }),
      ),
      nameCancelBtn,
    ),
  );
  const lockResetBtn = el('button', {
    class: 'link-btn',
    attrs: { type: 'button' },
    text: t('studio.resetName'),
  });
  const lockChip = el(
    'div',
    { class: 'lock-chip', attrs: { hidden: true } },
    iconSpan('lock', 14),
    el('span', { text: t('studio.nameLockedChip') }),
    el('span', { class: 'lock-chip-sep', attrs: { 'aria-hidden': 'true' }, text: '·' }),
    lockResetBtn,
  );
  const moodLineEl = el('p', { class: 'mood-line' });
  const chipValues = new Map<AxisKey, HTMLElement>();
  const axisChips = el(
    'dl',
    { class: 'axis-chips axis-chips-on-scene', attrs: { 'aria-label': t('studio.axesLabel') } },
    AXES.map((axis) => {
      const value = el('dd', {
        attrs: { 'data-axis-value': axis.key },
        text: String(initial.recipe[axis.key]),
      });
      chipValues.set(axis.key, value);
      return el('div', { class: 'axis-chip' }, el('dt', { text: axisLabel(axis.key) }), value);
    }),
  );
  const head = el(
    'section',
    { class: 'mood-head', attrs: { 'aria-labelledby': 'mood-name' } },
    el(
      'div',
      { class: 'mood-head-top' },
      el(
        'div',
        { class: 'mood-head-bar' },
        el('p', { class: 'eyebrow', text: t('studio.today') }),
        nameEditBtn,
      ),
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
  const presetRow = el('div', {
    class: 'preset-row',
    attrs: { role: 'group', 'aria-label': t('studio.presets') },
  });
  for (const preset of PRESETS) {
    const swatch = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
    swatch.style.setProperty('background', sceneGradient({ ...preset.recipe, seed: 0 }));
    const btn = el(
      'button',
      {
        class: 'preset-chip',
        attrs: { type: 'button', 'aria-pressed': 'false' },
        dataset: { preset: preset.id },
      },
      swatch,
      el('span', { text: presetLabel(preset.id) }),
    );
    presetButtons.set(preset.id, btn);
    presetRow.appendChild(btn);
  }
  const noteInput = el('input', {
    class: 'text-input',
    attrs: {
      id: 'mood-note',
      type: 'text',
      maxlength: 40,
      autocomplete: 'off',
      placeholder: t('studio.notePlaceholder'),
      'aria-describedby': 'note-hint',
    },
  });
  const noteCount = el('span', { class: 'note-count', attrs: { 'aria-hidden': 'true' }, text: '0 / 40' });
  const controls = el(
    'section',
    { class: 'controls panel', attrs: { 'aria-label': t('studio.controlsLabel') } },
    sliders.root,
    el(
      'div',
      { class: 'presets' },
      el('h3', { class: 'section-label', text: t('studio.presets') }),
      presetRow,
    ),
    el(
      'div',
      { class: 'note-field' },
      el(
        'div',
        { class: 'note-head' },
        el('label', { attrs: { for: 'mood-note' }, text: t('studio.noteLabel') }),
        noteCount,
      ),
      noteInput,
      el('p', { class: 'field-hint', attrs: { id: 'note-hint' }, text: t('studio.noteHint') }),
    ),
  );

  // 실행 패널
  const shareCodeEl = el('code', { class: 'share-code', attrs: { id: 'share-code' } });
  const shareCopyBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'share-copy-btn' } },
    iconSpan('copy', 16),
    el('span', { text: t('studio.shareCopy') }),
  );
  const shareNativeBtn = el(
    'button',
    {
      class: 'btn btn-soft btn-small',
      attrs: { type: 'button', id: 'share-native-btn', hidden: !canNativeShare },
    },
    iconSpan('share', 16),
    el('span', { text: t('studio.shareNative') }),
  );
  const qrBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'qr-btn' } },
    iconSpan('grid', 16),
    el('span', { text: t('qr.button') }),
  );
  const mixBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'mix-btn' } },
    iconSpan('sparkle', 16),
    el('span', { text: t('mix.button') }),
  );
  const shareBox = el(
    'div',
    { class: 'share-box' },
    el('p', { class: 'share-box-label', text: t('studio.shareCodeLabel') }),
    shareCodeEl,
    el('div', { class: 'share-row' }, shareCopyBtn, shareNativeBtn, qrBtn, mixBtn),
    el('p', { class: 'field-hint', text: t('studio.shareHint') }),
  );

  const listenIconHost = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const listenLabel = el('span', { text: t('studio.listenOn') });
  const listenBtn = el(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-pulse',
      attrs: { type: 'button', id: 'listen-btn', 'aria-pressed': 'false' },
    },
    listenIconHost,
    listenLabel,
  );
  const saveBtn = el(
    'button',
    { class: 'btn btn-secondary btn-lg', attrs: { type: 'button', id: 'save-btn' } },
    iconSpan('save', 18),
    el('span', { text: t('studio.save') }),
  );
  const variationBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'variation-btn' } },
    iconSpan('shuffle', 17),
    el('span', { text: t('studio.variation') }),
  );
  const cardBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'card-btn' } },
    iconSpan('image', 17),
    el('span', { text: t('studio.cardPng') }),
  );
  const cardShareBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'card-share-btn', hidden: !canShareFiles } },
    iconSpan('share', 17),
    el('span', { text: t('studio.cardShare') }),
  );
  const videoBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'video-btn', hidden: !videoSupport().supported } },
    iconSpan('video', 17),
    el('span', { text: t('studio.video') }),
  );
  const wavBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'wav-btn', hidden: !wavSupported() } },
    iconSpan('wave', 17),
    el('span', { text: t('studio.wav') }),
  );
  const breathBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'breath-btn' } },
    iconSpan('breath', 17),
    el('span', { text: t('studio.breath') }),
  );
  const audioNote = el('p', {
    class: 'field-hint audio-note',
    attrs: { hidden: audioSupported },
    text: t('studio.audioUnsupported'),
  });

  const actions = el(
    'section',
    { class: 'actions panel', attrs: { 'aria-label': t('studio.actionsLabel') } },
    shareBox,
    el('div', { class: 'actions-primary' }, listenBtn, saveBtn),
    el('div', { class: 'action-grid' }, variationBtn, cardBtn, cardShareBtn, videoBtn, wavBtn, breathBtn),
    audioNote,
  );

  const grid = el('div', { class: 'studio-grid' }, sceneCard, head, controls, actions);
  const view = el(
    'section',
    { class: 'view studio-view' },
    onboardingHost,
    banner,
    el('h1', { class: 'sr-only', text: t('studio.titleSr') }),
    grid,
  );
  root.replaceChildren(view);

  // ───────────── 장면 컨트롤러 ─────────────
  const sceneView = new SceneView(canvas, initial.recipe, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
    onSlowFrame: () => {
      if (store.state.settings.quality === 'high') {
        store.updateSettings({ quality: 'low' });
        toast(t('studio.slowQuality'));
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
    listenLabel.textContent = playing ? t('studio.listenOff') : t('studio.listenOn');
    listenIconHost.replaceChildren(iconSpan(playing ? 'stop' : 'play', 20));
  };

  const syncLockState = (): void => {
    const locked = store.state.recording;
    const lockables: Array<HTMLButtonElement | HTMLInputElement> = [
      saveBtn,
      variationBtn,
      cardBtn,
      cardShareBtn,
      videoBtn,
      wavBtn,
      breathBtn,
      shareCopyBtn,
      shareNativeBtn,
      qrBtn,
      mixBtn,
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
    const info = sceneRgb(r, locale);

    nameEl.textContent = s.name;
    nameEl.classList.toggle('long-name', Array.from(s.name).length > 12);
    moodLineEl.textContent = moodLine(r, locale);
    canvas.setAttribute('aria-label', sceneDescription(r, locale));
    sceneBadge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
    head.style.setProperty('--head-top', info.top);
    head.style.setProperty('--head-bottom', info.bottom);
    head.style.setProperty('--head-accent', info.accent);

    for (const axis of AXES) chipValues.get(axis.key)!.textContent = String(r[axis.key]);
    sliders.sync(r);
    shareCodeEl.textContent = encodeShare(r);

    const activePreset = presetForRecipe(r);
    for (const [id, btn] of presetButtons) btn.setAttribute('aria-pressed', String(id === activePreset));

    nameEditBtn.setAttribute('aria-expanded', String(editorOpen));
    nameEditLabel.textContent = editorOpen
      ? t('studio.nameEditClose')
      : s.nameLocked
        ? t('studio.nameModify')
        : t('studio.nameEdit');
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
      announce(t('studio.listenStopped'));
      return;
    }
    if (starting) return;
    starting = true;
    try {
      engine.setRecipe(store.state.recipe);
      await engine.start();
      if (engine.isPlaying) {
        store.setPlaying(true);
        announce(t('studio.listenStarted'));
      } else {
        throw new Error('start failed');
      }
    } catch {
      engine.stop();
      store.setPlaying(false);
      toast(t('studio.listenFailed'));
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
    if (result === 'saved') toast(t('studio.saved'));
    else if (result === 'evicted') toast(t('studio.savedEvicted'));
    else if (result === 'duplicate') toast(t('studio.duplicateSave', { name: mood.name }));
  };

  const handleVariation = (): void => {
    if (store.state.recording) return;
    store.randomizeSeed();
    toast(t('studio.variationToast'));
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
        locale,
      });
      await downloadCard(card, cardFilename(now));
      toast(t('studio.cardSaved'));
    } catch (error) {
      toast(error instanceof Error ? error.message : t('studio.cardFailed'));
    }
  };

  const handleCardShare = async (): Promise<void> => {
    if (store.state.recording || typeof nav.share !== 'function') return;
    try {
      const s = store.state;
      const now = new Date();
      const card = renderCardCanvas(s.recipe, {
        name: s.name,
        date: s.settings.showDateOnCard ? now : null,
        sceneTime: sceneView.currentTime(),
        locale,
      });
      const blob = await new Promise<Blob | null>((resolve) => {
        try {
          card.toBlob(resolve, 'image/png');
        } catch {
          resolve(null);
        }
      });
      if (!blob) throw new Error('blob');
      const file = new File([blob], cardFilename(now), { type: 'image/png' });
      if (typeof nav.canShare === 'function' && !nav.canShare({ files: [file] })) {
        toast(t('studio.cardShareFailed'));
        return;
      }
      await nav.share({
        files: [file],
        title: t('studio.cardShareTitle'),
        text: t('studio.cardShareText', { name: s.name }),
      });
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return;
      toast(t('studio.cardShareFailed'));
    }
  };

  const openVideoDialog = (): void => {
    if (store.state.recording) return;
    if (!videoSupport().supported) return;
    let format: VideoFormat = 'screen';
    let quality: VideoQuality = 'standard';
    const screenRow = radioRow(
      'video-format',
      'screen',
      true,
      t('video.formatScreen'),
      t('video.formatScreenHint'),
      'video-format-screen',
    );
    const portraitRow = radioRow(
      'video-format',
      'portrait',
      false,
      t('video.formatPortrait'),
      t('video.formatPortraitHint'),
      'video-format-portrait',
    );
    const standardRow = radioRow(
      'video-quality',
      'standard',
      true,
      t('video.qualityStandard'),
      undefined,
      'video-quality-standard',
    );
    const lightRow = radioRow(
      'video-quality',
      'light',
      false,
      t('video.qualityLight'),
      undefined,
      'video-quality-light',
    );
    screenRow.input.addEventListener('change', () => {
      if (screenRow.input.checked) format = 'screen';
    });
    portraitRow.input.addEventListener('change', () => {
      if (portraitRow.input.checked) format = 'portrait';
    });
    standardRow.input.addEventListener('change', () => {
      if (standardRow.input.checked) quality = 'standard';
    });
    lightRow.input.addEventListener('change', () => {
      if (lightRow.input.checked) quality = 'light';
    });
    let modal: ModalHandle | null = null;
    const cancelBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button' },
      text: t('common.cancel'),
    });
    cancelBtn.addEventListener('click', () => modal?.close());
    const startBtn = el(
      'button',
      { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'video-start-btn' } },
      iconSpan('video', 17),
      el('span', { text: t('video.start') }),
    );
    startBtn.addEventListener('click', () => {
      modal?.close();
      startRecording(format, quality);
    });
    const body = el(
      'div',
      { class: 'video-options' },
      el(
        'div',
        { class: 'setting' },
        el('p', { class: 'setting-title', text: t('video.format') }),
        el(
          'div',
          { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('video.format') } },
          screenRow.row,
          portraitRow.row,
        ),
      ),
      el(
        'div',
        { class: 'setting' },
        el('p', { class: 'setting-title', text: t('video.quality') }),
        el(
          'div',
          { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('video.quality') } },
          standardRow.row,
          lightRow.row,
        ),
      ),
      el('p', { class: 'field-hint', text: t('studio.recordHint') }),
    );
    modal = openModal({
      title: t('video.optionsTitle'),
      body,
      actions: [cancelBtn, startBtn],
      className: 'modal-video',
      initialFocus: startBtn,
    });
  };

  const handleWav = async (mode: WavModeChoice): Promise<void> => {
    if (store.state.recording || wavBusy) return;
    wavBusy = true;
    syncLockState();
    const label = wavBtn.querySelector('span:last-child');
    const prevLabel = label?.textContent ?? t('studio.wav');
    if (label) label.textContent = t('wav.busy');
    try {
      const s = store.state;
      const blob = await renderOfflineWav(s.recipe, {
        instrument: s.settings.instrument,
        volume: s.settings.volume,
        mode,
        loopBars: 8,
      });
      downloadBlob(blob, wavFilename(new Date()));
      toast(mode === 'loop' ? t('studio.wavSavedLoop') : t('studio.wavSaved'));
    } catch (error) {
      toast(error instanceof Error ? error.message : t('studio.wavFailed'));
    } finally {
      wavBusy = false;
      if (label) label.textContent = prevLabel;
      syncLockState();
    }
  };

  const openWavDialog = (): void => {
    if (store.state.recording || wavBusy) return;
    const s = store.state;
    const loopSec = Math.round(loopSeconds(deriveAudioParams(s.recipe).bpm, 8) * 10) / 10;
    let mode: WavModeChoice = 'fixed';
    const fixedRow = radioRow(
      'wav-mode',
      'fixed',
      true,
      t('wav.fixed'),
      t('wav.fixedHint'),
      'wav-mode-fixed',
    );
    const loopRow = radioRow(
      'wav-mode',
      'loop',
      false,
      t('wav.loop', { seconds: loopSec }),
      t('wav.loopHint'),
      'wav-mode-loop',
    );
    fixedRow.input.addEventListener('change', () => {
      if (fixedRow.input.checked) mode = 'fixed';
    });
    loopRow.input.addEventListener('change', () => {
      if (loopRow.input.checked) mode = 'loop';
    });
    let modal: ModalHandle | null = null;
    const cancelBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button' },
      text: t('common.cancel'),
    });
    cancelBtn.addEventListener('click', () => modal?.close());
    const saveBtn = el(
      'button',
      { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'wav-save-btn' } },
      iconSpan('wave', 16),
      el('span', { text: t('wav.save') }),
    );
    saveBtn.addEventListener('click', () => {
      modal?.close();
      void handleWav(mode);
    });
    const body = el(
      'div',
      { class: 'wav-dialog' },
      el(
        'div',
        { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('wav.dialogTitle') } },
        fixedRow.row,
        loopRow.row,
      ),
    );
    modal = openModal({
      title: t('wav.dialogTitle'),
      body,
      actions: [cancelBtn, saveBtn],
      className: 'modal-wav',
      initialFocus: saveBtn,
    });
  };

  const handleCopyShare = async (): Promise<void> => {
    if (store.state.recording) return;
    const url = buildShareUrl(location.href, store.state.recipe);
    const ok = await copyText(url);
    toast(ok ? t('studio.shareCopied') : t('studio.copyFailed'));
  };

  const handleNativeShare = async (): Promise<void> => {
    if (store.state.recording || typeof nav.share !== 'function') return;
    try {
      await nav.share({
        title: 'Mood Synth',
        text: t('studio.nativeShareText'),
        url: buildShareUrl(location.href, store.state.recipe),
      });
    } catch {
      // 사용자가 공유를 취소한 경우
    }
  };

  const openQr = (): void => {
    if (store.state.recording) return;
    void import('./qr')
      .then((m) => m.openQrModal(buildShareUrl(location.href, store.state.recipe)))
      .catch(() => toast(t('studio.qrOpenFailed')));
  };

  const openMix = (): void => {
    if (store.state.recording) return;
    void import('./mix').then((m) => m.openMixModal(ctx)).catch(() => toast(t('common.chunkError')));
  };

  const startRecording = (format: VideoFormat, quality: VideoQuality): void => {
    if (store.state.recording) return;
    const support = videoSupport();
    if (!support.supported) return;
    cancelPreset();
    const abort = new AbortController();
    recordingAbort = abort;

    // 형식: 화면 그대로(스튜디오 캔버스) 또는 세로형 전용 캔버스(1080×1350)
    let portraitCanvas: HTMLCanvasElement | null = null;
    let portraitCtx: CanvasRenderingContext2D | null = null;
    let portraitRaf = 0;
    let portraitLast = 0;
    let portraitRecipe = { ...store.state.recipe };
    let portraitStart = performance.now();
    const stopPortrait = (): void => {
      if (portraitRaf) cancelAnimationFrame(portraitRaf);
      portraitRaf = 0;
    };
    if (format === 'portrait') {
      portraitCanvas = document.createElement('canvas');
      portraitCanvas.width = 1080;
      portraitCanvas.height = 1350;
      portraitCtx = portraitCanvas.getContext('2d');
      portraitRecipe = { ...store.state.recipe };
      portraitStart = performance.now();
      const drawPortrait = (now: number): void => {
        if (!portraitCtx) return;
        if (now - portraitLast >= 1000 / 30 - 1) {
          portraitLast = now;
          const reduced = store.state.reducedMotion;
          const sceneTime = reduced ? 8.4 : (now - portraitStart) / 1000 + 3;
          renderScene(portraitCtx, portraitRecipe, sceneTime, 'high');
        }
        portraitRaf = requestAnimationFrame(drawPortrait);
      };
      if (portraitCtx) renderScene(portraitCtx, portraitRecipe, 3, 'high');
      portraitRaf = requestAnimationFrame(drawPortrait);
    }
    const captureCanvas = portraitCanvas ?? canvas;
    const bitrate = quality === 'light' ? 1_800_000 : 4_000_000;
    const audioBitrate = quality === 'light' ? 96_000 : 128_000;

    const numberEl = el('div', { class: 'record-number', attrs: { 'aria-hidden': 'true' }, text: '3' });
    const labelEl = el('p', {
      class: 'record-label',
      attrs: { 'aria-live': 'polite' },
      text: t('video.startingSoon'),
    });
    const fill = el('div', { class: 'record-fill' });
    const bar = el(
      'div',
      {
        class: 'record-bar',
        attrs: {
          role: 'progressbar',
          'aria-label': t('studio.recordProgress'),
          'aria-valuemin': 0,
          'aria-valuemax': 15,
          'aria-valuenow': 0,
        },
      },
      fill,
    );
    const cancelBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button', id: 'record-cancel-btn' },
      text: t('common.cancel'),
      on: { click: () => abort.abort() },
    });
    const body = el(
      'div',
      { class: 'record-body' },
      numberEl,
      labelEl,
      bar,
      el('p', { class: 'field-hint', text: t('studio.recordHint') }),
    );
    const modal = openModal({
      title: t('video.optionsTitle'),
      body,
      actions: [cancelBtn],
      dismissible: false,
      className: 'modal-record',
    });

    store.setRecording(true);
    if (!portraitCanvas) sceneView.setForceFrames(store.state.reducedMotion);

    void (async () => {
      try {
        if (!store.state.playing && audioSupported) {
          engine.setRecipe(store.state.recipe);
          await engine.start();
          if (engine.isPlaying) store.setPlaying(true);
        }
        const recorder = new MoodVideoRecorder();
        const blob = await recorder.record({
          canvas: captureCanvas,
          audioStream: audioSupported ? engine.getMediaStream() : null,
          fps: 30,
          durationSec: 15,
          countdownSec: 3,
          signal: abort.signal,
          videoBitsPerSecond: bitrate,
          audioBitsPerSecond: audioBitrate,
          onPhase: (phase, remaining) => {
            if (phase === 'countdown') {
              numberEl.textContent = String(remaining);
              labelEl.textContent = t('video.startingSoon');
              fill.style.setProperty('width', '0%');
              bar.setAttribute('aria-valuenow', '0');
            } else {
              const total = 15;
              const done = Math.min(total, Math.max(0, total - remaining));
              numberEl.textContent = String(Math.max(0, remaining));
              labelEl.textContent = t('video.recording', { seconds: Math.max(0, remaining) });
              fill.style.setProperty('width', `${(done / total) * 100}%`);
              bar.setAttribute('aria-valuenow', String(done));
            }
          },
        });
        if (blob) {
          downloadBlob(blob, videoFilename(new Date()));
          labelEl.textContent = t('studio.recordDone');
          toast(t('video.saved'));
        } else {
          announce(t('video.cancelled'));
        }
      } catch (error) {
        toast(error instanceof Error ? error.message : t('video.failed'));
      } finally {
        stopPortrait();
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
  cardShareBtn.addEventListener('click', () => void handleCardShare(), { signal });
  videoBtn.addEventListener('click', openVideoDialog, { signal });
  wavBtn.addEventListener('click', openWavDialog, { signal });
  breathBtn.addEventListener('click', () => ctx.openBreathing(), { signal });
  shareCopyBtn.addEventListener('click', () => void handleCopyShare(), { signal });
  shareNativeBtn.addEventListener('click', () => void handleNativeShare(), { signal });
  qrBtn.addEventListener('click', openQr, { signal });
  mixBtn.addEventListener('click', openMix, { signal });

  nameEditBtn.addEventListener(
    'click',
    () => {
      if (store.state.recording) return;
      if (editorOpen) {
        closeNameEditor();
        nameEditBtn.focus();
      } else {
        openNameEditor();
      }
    },
    { signal },
  );

  nameEditor.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      if (store.state.recording) return;
      const raw = nameInput.value;
      store.setNameCustom(raw);
      const locked = store.state.nameLocked;
      closeNameEditor();
      toast(locked ? t('studio.nameLockedToast', { name: store.state.name }) : t('studio.nameResetToast'));
      nameEditBtn.focus();
    },
    { signal },
  );

  nameEditor.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeNameEditor();
        nameEditBtn.focus();
      }
    },
    { signal },
  );

  nameCancelBtn.addEventListener(
    'click',
    () => {
      closeNameEditor();
      nameEditBtn.focus();
    },
    { signal },
  );

  lockResetBtn.addEventListener(
    'click',
    () => {
      if (store.state.recording) return;
      store.resetName();
      closeNameEditor();
      toast(t('studio.nameResetToast'));
      nameEditBtn.focus();
    },
    { signal },
  );

  for (const preset of PRESETS) {
    const btn = presetButtons.get(preset.id)!;
    btn.addEventListener(
      'click',
      () => {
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
          announce(
            t('studio.presetApplied', {
              name: presetLabel(preset.id),
              mood: moodName({ ...from, ...to }, locale),
            }),
          );
          return;
        }
        cancelPresetAnim = animateAxisValues(from, to, 320, (values) => {
          store.setAxes(values);
        });
      },
      { signal },
    );
  }

  sliders.root.addEventListener('pointerdown', handleAxisInput, { signal });
  sliders.root.addEventListener('keydown', handleAxisInput, { signal });

  noteInput.addEventListener(
    'input',
    () => {
      noteCount.textContent = `${Array.from(noteInput.value).length} / 40`;
      store.setNote(noteInput.value);
    },
    { signal },
  );
  noteInput.addEventListener(
    'blur',
    () => {
      noteInput.value = store.state.note;
      noteCount.textContent = `${Array.from(noteInput.value).length} / 40`;
    },
    { signal },
  );

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.recipe !== prev.recipe) {
      if (nameDebounce !== null) clearTimeout(nameDebounce);
      nameDebounce = setTimeout(() => {
        nameDebounce = null;
        const cur = store.state;
        announce(t('studio.nameLive', { name: cur.name, axes: axisSummary(cur.recipe, locale) }));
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

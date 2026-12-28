import type { ViewContext } from '../app/context';
import { axisSummary, moodLine, moodName } from '../domain/name';
import { AXES, MAX_NOTE, PRESETS, makeId, presetForRecipe } from '../domain/recipe';
import { buildShareUrl, encodeShare } from '../domain/share';
import type { AxisKey, LayerMix, MoodRecipe, PresetId, SavedMood } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisLabel, presetLabel } from '../i18n/labels';
import { readUserPresets } from '../storage/local';
import { sceneDescription, sceneGradient, sceneRgb, weatherLabel } from '../visual/palette';
import { openDailyModal } from './daily';
import { announce, copyText, el, iconSpan, toast } from './dom';
import { openEmbedModal } from './embed';
import { isModalOpen } from './modal';
import { createOnboardingCard, shouldShowOnboarding } from './onboarding';
import { openPackModal, openPresetManagerModal } from './presets';
import { saveMoodWithLimit } from './save-flow';
import { SceneView } from './scene-controller';
import { animateAxisValues, createSliders, type AxisValues } from './sliders';
import type { StudioExportApi } from './studio-export';
import { SpectrumView } from './visualizer';

function videoSupportedHere(): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false;
  if (
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return false;
  }
  for (const mime of [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ]) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return true;
    } catch {
      // try next
    }
  }
  return false;
}

function wavSupportedHere(): boolean {
  if (typeof OfflineAudioContext !== 'undefined') return true;
  return (
    typeof (globalThis as unknown as { webkitOfflineAudioContext?: unknown }).webkitOfflineAudioContext ===
    'function'
  );
}

export interface StudioOptions {
  invalidShare?: boolean;
}

const LAYER_KEYS: readonly {
  key: keyof LayerMix;
  labelKey: 'layers.pad' | 'layers.melody' | 'layers.bell' | 'layers.drone' | 'layers.noise';
}[] = [
  { key: 'pad', labelKey: 'layers.pad' },
  { key: 'melody', labelKey: 'layers.melody' },
  { key: 'bell', labelKey: 'layers.bell' },
  { key: 'drone', labelKey: 'layers.drone' },
  { key: 'noise', labelKey: 'layers.noise' },
];

/**
 * 스튜디오 화면: 장면 · 기분 이름 · 슬라이더 4개 · 프리셋(기본·내 프리셋·팩·오늘의 무드) ·
 * 레이어/스펙트럼 · 메모 · 듣기/저장/공유/내보내기.
 * 소리는 오직 ‘기분 듣기’ 버튼(또는 Space)으로만 시작한다.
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
  PRESETS.forEach((preset, index) => {
    const swatch = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
    swatch.style.setProperty('background', sceneGradient({ ...preset.recipe, seed: 0 }));
    const btn = el(
      'button',
      {
        class: 'preset-chip',
        attrs: { type: 'button', 'aria-pressed': 'false', 'aria-keyshortcuts': String(index + 1) },
        dataset: { preset: preset.id },
      },
      swatch,
      el('span', { text: presetLabel(preset.id) }),
    );
    presetButtons.set(preset.id, btn);
    presetRow.appendChild(btn);
  });
  const userPresetHost = el('div', { class: 'preset-row user-preset-chips' });
  const userPresetButtons: Array<{ btn: HTMLButtonElement; recipe: MoodRecipe }> = [];
  const dailyBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'daily-btn' } },
    iconSpan('sparkle', 15),
    el('span', { text: t('daily.button') }),
  );
  const packBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'pack-btn' } },
    iconSpan('heart', 15),
    el('span', { text: t('packs.button') }),
  );
  const managePresetBtn = el(
    'button',
    { class: 'btn btn-ghost btn-small', attrs: { type: 'button', id: 'preset-manage-btn' } },
    iconSpan('save', 15),
    el('span', { text: t('presets.button') }),
  );

  // 레이어 + 스펙트럼
  const layerInputs = new Map<keyof LayerMix, HTMLInputElement>();
  let spectrumToggle: HTMLInputElement;
  const layerPanel = el(
    'details',
    { class: 'layer-panel' },
    el('summary', { class: 'layer-summary', text: t('layers.title') }),
    el(
      'div',
      { class: 'layer-toggles' },
      LAYER_KEYS.map((item) => {
        const input = el('input', {
          attrs: { type: 'checkbox', id: `layer-${item.key}`, 'data-layer': item.key },
        });
        input.checked = initial.settings.layers[item.key];
        input.addEventListener('change', () => {
          const prev = store.state.settings.layers;
          store.updateSettings({ layers: { ...prev, [item.key]: input.checked } });
        });
        layerInputs.set(item.key, input);
        return el(
          'label',
          { class: 'layer-chip', attrs: { for: `layer-${item.key}` } },
          input,
          el('span', { text: t(item.labelKey) }),
        );
      }),
    ),
    el(
      'label',
      { class: 'switch-row spectrum-row', attrs: { for: 'spectrum-toggle' } },
      (() => {
        const input = el('input', { attrs: { type: 'checkbox', id: 'spectrum-toggle' } });
        spectrumToggle = input;
        return input;
      })(),
      el(
        'span',
        { class: 'switch-text' },
        el('span', { class: 'switch-title', text: t('spectrum.toggle') }),
        el('span', { class: 'switch-hint', text: t('spectrum.hint') }),
      ),
    ),
    el('canvas', {
      class: 'spectrum-canvas',
      attrs: { id: 'spectrum-canvas', width: 300, height: 60, 'aria-hidden': 'true', hidden: true },
    }),
  );

  const noteInput = el('textarea', {
    class: 'text-input note-input',
    attrs: {
      id: 'mood-note',
      rows: 2,
      maxlength: MAX_NOTE,
      autocomplete: 'off',
      placeholder: t('studio.notePlaceholder'),
      'aria-describedby': 'note-hint',
    },
  });
  const noteCount = el('span', {
    class: 'note-count',
    attrs: { 'aria-hidden': 'true' },
    text: `0 / ${MAX_NOTE}`,
  });
  const controls = el(
    'section',
    { class: 'controls panel', attrs: { 'aria-label': t('studio.controlsLabel') } },
    sliders.root,
    el(
      'div',
      { class: 'presets' },
      el('h3', { class: 'section-label', text: t('studio.presets') }),
      presetRow,
      userPresetHost,
      el('div', { class: 'preset-tools' }, dailyBtn, packBtn, managePresetBtn),
    ),
    layerPanel,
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
  const embedBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'embed-btn' } },
    iconSpan('book', 16),
    el('span', { text: t('embed.button') }),
  );
  const shareBox = el(
    'div',
    { class: 'share-box' },
    el('p', { class: 'share-box-label', text: t('studio.shareCodeLabel') }),
    shareCodeEl,
    el('div', { class: 'share-row' }, shareCopyBtn, shareNativeBtn, qrBtn, mixBtn, embedBtn),
    el('p', { class: 'field-hint', text: t('studio.shareHint') }),
  );

  const listenIconHost = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const listenLabel = el('span', { text: t('studio.listenOn') });
  const listenBtn = el(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-pulse',
      attrs: { type: 'button', id: 'listen-btn', 'aria-pressed': 'false', 'aria-keyshortcuts': 'Space' },
    },
    listenIconHost,
    listenLabel,
  );
  const saveBtn = el(
    'button',
    {
      class: 'btn btn-secondary btn-lg',
      attrs: { type: 'button', id: 'save-btn', 'aria-keyshortcuts': 'S' },
    },
    iconSpan('save', 18),
    el('span', { text: t('studio.save') }),
  );
  const variationBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'variation-btn', 'aria-keyshortcuts': 'N' } },
    iconSpan('shuffle', 17),
    el('span', { text: t('studio.variation') }),
  );
  const cardBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'card-btn' } },
    iconSpan('image', 17),
    el('span', { text: t('studio.cardPng') }),
  );
  const videoBtn = el(
    'button',
    {
      class: 'btn btn-soft',
      attrs: { type: 'button', id: 'video-btn', hidden: !videoSupportedHere() },
    },
    iconSpan('video', 17),
    el('span', { text: t('studio.video') }),
  );
  const wavBtn = el(
    'button',
    {
      class: 'btn btn-soft',
      attrs: { type: 'button', id: 'wav-btn', hidden: !wavSupportedHere() },
    },
    iconSpan('wave', 17),
    el('span', { text: t('studio.wav') }),
  );
  const wallpaperBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'wallpaper-btn' } },
    iconSpan('image', 17),
    el('span', { text: t('wallpaper.button') }),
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
    el('div', { class: 'action-grid' }, variationBtn, cardBtn, videoBtn, wavBtn, wallpaperBtn, breathBtn),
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
    getTheme: () => store.state.settings.sceneTheme,
    onSlowFrame: () => {
      if (store.state.settings.quality === 'high') {
        store.updateSettings({ quality: 'low' });
        toast(t('studio.slowQuality'));
      }
    },
  });

  // ───────────── 스펙트럼·내보내기 ─────────────
  const spectrumCanvas = layerPanel.querySelector<HTMLCanvasElement>('#spectrum-canvas')!;
  const spectrumView = new SpectrumView(spectrumCanvas, {
    getAnalyser: () => engine.getAnalyser(),
    getPlaying: () => store.state.playing,
    getReducedMotion: () => store.state.reducedMotion,
  });
  let spectrumOn = false;
  const syncSpectrum = (): void => {
    spectrumCanvas.hidden = !spectrumOn;
    if (spectrumOn) spectrumView.setEnabled(true);
    else spectrumView.setEnabled(false);
  };
  spectrumToggle.addEventListener('change', () => {
    spectrumOn = spectrumToggle.checked;
    syncSpectrum();
  });

  let wavBusy = false;
  let exportApi: StudioExportApi | null = null;
  const ensureExportApi = (): Promise<StudioExportApi> => {
    if (exportApi) return Promise.resolve(exportApi);
    return import('./studio-export').then((m) => {
      exportApi = m.createStudioExport({
        ctx,
        canvas,
        sceneView,
        signal,
        onWavBusyChange: (busy) => {
          wavBusy = busy;
          const label = wavBtn.querySelector('span:last-child');
          if (label) label.textContent = busy ? t('wav.busy') : t('studio.wav');
          syncLockState();
        },
      });
      return exportApi;
    });
  };
  const openExport = (
    action: keyof Pick<
      StudioExportApi,
      'openCardDialog' | 'openVideoDialog' | 'openWavDialog' | 'openWallpaperDialog'
    >,
  ): void => {
    void ensureExportApi()
      .then((api) => api[action]())
      .catch(() => toast(t('common.chunkError')));
  };

  // ───────────── 상태 동기화 ─────────────
  let editorOpen = false;
  let starting = false;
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
      videoBtn,
      wavBtn,
      wallpaperBtn,
      breathBtn,
      shareCopyBtn,
      shareNativeBtn,
      qrBtn,
      mixBtn,
      embedBtn,
      nameEditBtn,
      lockResetBtn,
      dailyBtn,
      packBtn,
      managePresetBtn,
      ...presetButtons.values(),
      ...userPresetButtons.map((item) => item.btn),
      spectrumToggle,
      ...layerInputs.values(),
    ];
    for (const node of lockables) node.disabled = locked;
    listenBtn.disabled = locked || !audioSupported;
    wavBtn.disabled = locked || wavBusy;
    for (const input of Array.from(sliders.root.querySelectorAll<HTMLInputElement>('input'))) {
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
    canvas.setAttribute('aria-label', sceneDescription(r, locale, s.settings.sceneTheme));
    sceneBadge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
    head.style.setProperty('--head-top', info.top);
    head.style.setProperty('--head-bottom', info.bottom);
    head.style.setProperty('--head-accent', info.accent);

    for (const axis of AXES) chipValues.get(axis.key)!.textContent = String(r[axis.key]);
    sliders.sync(r);
    shareCodeEl.textContent = encodeShare(r);

    const activePreset = presetForRecipe(r);
    for (const [id, btn] of presetButtons) btn.setAttribute('aria-pressed', String(id === activePreset));
    for (const item of userPresetButtons) {
      const p = item.recipe;
      const active =
        p.energy === r.energy &&
        p.temperature === r.temperature &&
        p.brightness === r.brightness &&
        p.weight === r.weight;
      item.btn.setAttribute('aria-pressed', String(active));
    }

    nameEditBtn.setAttribute('aria-expanded', String(editorOpen));
    nameEditLabel.textContent = editorOpen
      ? t('studio.nameEditClose')
      : s.nameLocked
        ? t('studio.nameModify')
        : t('studio.nameEdit');
    nameEditBtn.classList.toggle('is-locked-name', s.nameLocked);
    lockChip.hidden = !(s.nameLocked && !editorOpen);

    if (document.activeElement !== noteInput) noteInput.value = s.note;
    noteCount.textContent = `${Array.from(noteInput.value).length} / ${MAX_NOTE}`;

    for (const [key, input] of layerInputs) input.checked = s.settings.layers[key];

    sceneView.setRecipe(r);
    syncPlayButton();
    syncLockState();
  };

  // ───────────── 사용자 프리셋 칩 ─────────────
  const renderUserPresetChips = (): void => {
    userPresetHost.replaceChildren();
    userPresetButtons.length = 0;
    for (const preset of readUserPresets()) {
      const swatch = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
      swatch.style.setProperty('background', sceneGradient({ ...preset.recipe, seed: 0 }));
      const btn = el(
        'button',
        {
          class: 'preset-chip user-preset-chip',
          attrs: { type: 'button', 'aria-pressed': 'false' },
          dataset: { userPreset: preset.id },
        },
        swatch,
        el('span', { text: preset.name }),
      );
      btn.addEventListener(
        'click',
        () => {
          if (store.state.recording) return;
          applyToRecipe(preset.recipe, preset.recipe.seed);
        },
        { signal },
      );
      userPresetButtons.push({ btn, recipe: preset.recipe });
      userPresetHost.appendChild(btn);
    }
    if (userPresetButtons.length > 0) {
      syncVisuals();
    }
  };

  // ───────────── 동작 ─────────────
  const cancelPreset = (): void => {
    if (cancelPresetAnim) {
      cancelPresetAnim();
      cancelPresetAnim = null;
    }
  };

  const currentAxes = (): AxisValues => {
    const r = store.state.recipe;
    return { energy: r.energy, temperature: r.temperature, brightness: r.brightness, weight: r.weight };
  };

  /** 축(과 선택적 시드)을 부드럽게 적용한다. 모션 줄이기면 즉시. */
  const applyToRecipe = (target: Omit<MoodRecipe, 'seed'> | MoodRecipe, seed?: number): void => {
    cancelPreset();
    const from = currentAxes();
    const to: AxisValues = {
      energy: target.energy,
      temperature: target.temperature,
      brightness: target.brightness,
      weight: target.weight,
    };
    if (seed !== undefined) store.setSeed(seed);
    if (store.state.reducedMotion) {
      store.setAxes(to);
      return;
    }
    cancelPresetAnim = animateAxisValues(from, to, 320, (values) => {
      store.setAxes(values);
    });
  };

  const applyNamedPreset = (presetId: PresetId): void => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const to: AxisValues = { ...preset.recipe };
    cancelPreset();
    const from = currentAxes();
    if (store.state.reducedMotion) {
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

  const openEmbed = (): void => {
    if (store.state.recording) return;
    openEmbedModal(buildShareUrl(location.href, store.state.recipe), store.state.name);
  };

  // ───────────── 이벤트 ─────────────
  listenBtn.addEventListener('click', () => void toggleListen(), { signal });
  saveBtn.addEventListener('click', () => void handleSave(), { signal });
  variationBtn.addEventListener('click', handleVariation, { signal });
  cardBtn.addEventListener('click', () => openExport('openCardDialog'), { signal });
  videoBtn.addEventListener('click', () => openExport('openVideoDialog'), { signal });
  wavBtn.addEventListener('click', () => openExport('openWavDialog'), { signal });
  wallpaperBtn.addEventListener('click', () => openExport('openWallpaperDialog'), { signal });
  breathBtn.addEventListener('click', () => ctx.openBreathing(), { signal });
  shareCopyBtn.addEventListener('click', () => void handleCopyShare(), { signal });
  shareNativeBtn.addEventListener('click', () => void handleNativeShare(), { signal });
  qrBtn.addEventListener('click', openQr, { signal });
  mixBtn.addEventListener('click', openMix, { signal });
  embedBtn.addEventListener('click', openEmbed, { signal });

  dailyBtn.addEventListener(
    'click',
    () => {
      if (store.state.recording) return;
      openDailyModal(ctx, { applyRecipe: (recipe) => applyToRecipe(recipe, recipe.seed) });
    },
    { signal },
  );
  packBtn.addEventListener(
    'click',
    () => {
      if (store.state.recording) return;
      openPackModal(ctx, {
        applyRecipe: (recipe) => applyToRecipe(recipe),
        onChanged: () => undefined,
      });
    },
    { signal },
  );
  managePresetBtn.addEventListener(
    'click',
    () => {
      if (store.state.recording) return;
      openPresetManagerModal(ctx, {
        applyRecipe: (recipe, _name) => applyToRecipe(recipe, recipe.seed),
        onChanged: () => renderUserPresetChips(),
      });
    },
    { signal },
  );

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
        applyNamedPreset(preset.id);
      },
      { signal },
    );
  }

  sliders.root.addEventListener('pointerdown', cancelPreset, { signal });
  sliders.root.addEventListener('keydown', cancelPreset, { signal });

  noteInput.addEventListener(
    'input',
    () => {
      noteCount.textContent = `${Array.from(noteInput.value).length} / ${MAX_NOTE}`;
      store.setNote(noteInput.value);
    },
    { signal },
  );
  noteInput.addEventListener(
    'blur',
    () => {
      noteInput.value = store.state.note;
      noteCount.textContent = `${Array.from(noteInput.value).length} / ${MAX_NOTE}`;
    },
    { signal },
  );

  // ───────────── 키보드 단축키 ─────────────
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isModalOpen() || store.state.recording) return;
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
      if (event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        void toggleListen();
      } else if (event.key >= '1' && event.key <= '4') {
        event.preventDefault();
        const preset = PRESETS[Number(event.key) - 1];
        if (preset) applyNamedPreset(preset.id);
      } else if (event.key === 's' || event.key === 'S') {
        event.preventDefault();
        void handleSave();
      } else if (event.key === 'n' || event.key === 'N') {
        event.preventDefault();
        handleVariation();
      }
    },
    { signal },
  );

  // 미디어 세션 재생 버튼(잠금화면·알림)
  window.addEventListener('mood-synth:media-play', () => void toggleListen(), { signal });

  renderUserPresetChips();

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
    if (s.reducedMotion !== prev.reducedMotion) {
      sceneView.refresh();
      spectrumView.update();
    }
    if (s.settings.sceneTheme !== prev.settings.sceneTheme) sceneView.refresh();
    if (s.playing !== prev.playing) spectrumView.update();
    syncVisuals();
  });

  syncVisuals();

  return () => {
    ac.abort();
    unsubscribe();
    if (nameDebounce !== null) clearTimeout(nameDebounce);
    cancelPreset();
    exportApi?.cleanup();
    spectrumView.destroy();
    store.flushPersist();
    sceneView.destroy();
  };
}

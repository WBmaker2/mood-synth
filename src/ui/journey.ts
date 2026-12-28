import type { ViewContext } from '../app/context';
import { moodLine, moodName } from '../domain/name';
import {
  JOURNEY_MAX_WAYPOINTS,
  JOURNEY_SEGMENT_OPTIONS,
  buildJourneyUrl,
  journeyDuration,
  journeyRecipeAt,
  type JourneyPayload,
} from '../domain/journey';
import { AXES } from '../domain/recipe';
import type { MoodRecipe, SavedMood } from '../domain/types';
import { dateStamp, downloadBlob } from '../export/download';
import { MoodVideoRecorder, videoFilename, videoSupport } from '../export/video';
import { renderJourneyWav, wavSupported } from '../export/wav';
import { formatClock } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { axisLabel } from '../i18n/labels';
import { readSaved } from '../storage/local';
import { sceneDescription, sceneGradient, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, copyText, el, iconSpan, toast } from './dom';
import { openModal, type ModalHandle } from './modal';
import { SceneView } from './scene-controller';

function cloneRecipe(recipe: MoodRecipe): MoodRecipe {
  return {
    energy: recipe.energy,
    temperature: recipe.temperature,
    brightness: recipe.brightness,
    weight: recipe.weight,
    seed: recipe.seed,
  };
}

/**
 * 기분 여정(무드 시퀀서): 2~5개의 기분을 구간(20/30/60초)마다 머물다 부드럽게 보간하며 재생한다.
 * 저장 기분·현재 기분으로 여정을 만들고, 코드(#j=…)로 공유하며 WAV·영상으로 내보낸다.
 */
export function renderJourneyView(root: HTMLElement, ctx: ViewContext, payload?: JourneyPayload): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();
  const audioSupported = engine.isSupported();

  const waypoints: MoodRecipe[] = payload ? payload.waypoints.map(cloneRecipe) : [];
  let segmentSec = payload?.segmentSec ?? 30;
  let loop = false;
  let running = false;
  let paused = false;
  let recording = false;
  let recordingAbort: AbortController | null = null;
  let elapsed = 0;
  let lastTick = performance.now();
  let timerId: number | null = null;
  let wavBusy = false;
  let currentRecipe: MoodRecipe = waypoints[0] ? cloneRecipe(waypoints[0]) : { ...store.state.recipe };

  // ── DOM ──
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: {
      id: 'journey-scene',
      role: 'img',
      'aria-label': sceneDescription(currentRecipe, locale, store.state.settings.sceneTheme),
    },
  });
  const badge = el('div', { class: 'scene-badge', attrs: { 'aria-hidden': 'true' } });
  const sceneCard = el(
    'section',
    { class: 'scene-card journey-scene', attrs: { 'aria-label': t('journey.title') } },
    canvas,
    badge,
  );
  const nameEl = el('h2', {
    class: 'mood-name journey-name',
    attrs: { id: 'journey-name' },
    text: moodName(currentRecipe, locale),
  });
  const lineEl = el('p', { class: 'mood-line journey-line', text: moodLine(currentRecipe, locale) });
  const chipValues = new Map<string, HTMLElement>();
  const chipsEl = el(
    'dl',
    { class: 'axis-chips axis-chips-on-scene', attrs: { 'aria-label': t('studio.axesLabel') } },
    AXES.map((axis) => {
      const dd = el('dd', { text: String(currentRecipe[axis.key]) });
      chipValues.set(axis.key, dd);
      return el('div', { class: 'axis-chip' }, el('dt', { text: axisLabel(axis.key) }), dd);
    }),
  );
  const clockEl = el('p', {
    class: 'radio-clock journey-clock',
    attrs: { id: 'journey-clock' },
    text: '00:00 / 00:00',
  });
  const stateEl = el('p', {
    class: 'eyebrow eyebrow-muted radio-state journey-state',
    attrs: { 'aria-live': 'polite' },
    text: t('journey.stateIdle'),
  });
  const headPanel = el(
    'section',
    { class: 'mood-head journey-head', attrs: { 'aria-labelledby': 'journey-name' } },
    el(
      'div',
      { class: 'mood-head-top' },
      el('p', { class: 'eyebrow', text: t('journey.currentLabel') }),
      nameEl,
      lineEl,
    ),
    chipsEl,
    el('div', { class: 'journey-clock-row' }, clockEl, stateEl),
  );

  const stopsHost = el('ol', { class: 'journey-stops', attrs: { 'aria-label': t('journey.stopsLabel') } });
  const savedHost = el('div', { class: 'journey-saved-list' });
  const addCurrentBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'journey-add-current' } },
    iconSpan('sparkle', 15),
    el('span', { text: t('journey.addCurrent') }),
  );
  const segButtons = new Map<number, HTMLButtonElement>();
  const segRow = el(
    'div',
    { class: 'segmented journey-segments', attrs: { role: 'group', 'aria-label': t('journey.segment') } },
    JOURNEY_SEGMENT_OPTIONS.map((sec) => {
      const btn = el('button', {
        class: 'seg-btn',
        attrs: {
          type: 'button',
          'aria-pressed': String(sec === segmentSec),
          'data-journey-seg': String(sec),
        },
        text: t('journey.secondsOption', { seconds: sec }),
      });
      btn.addEventListener('click', () => {
        if (running || recording) return;
        segmentSec = sec;
        for (const [value, b] of segButtons) b.setAttribute('aria-pressed', String(value === segmentSec));
        updateClock();
        syncButtons();
      });
      segButtons.set(sec, btn);
      return btn;
    }),
  );
  const loopInput = el('input', { attrs: { type: 'checkbox', id: 'journey-loop' } });
  loopInput.addEventListener('change', () => {
    loop = loopInput.checked;
    updateClock();
  });

  const toggleIcon = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const toggleLabel = el('span', { text: t('journey.start') });
  const toggleBtn = el(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-pulse',
      attrs: { type: 'button', id: 'journey-toggle', 'aria-pressed': 'false' },
    },
    toggleIcon,
    toggleLabel,
  );
  const stopBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'journey-stop', disabled: true } },
    iconSpan('stop', 17),
    el('span', { text: t('common.stop') }),
  );
  const adoptBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'journey-adopt' } },
    iconSpan('refresh', 17),
    el('span', { text: t('journey.adopt') }),
  );
  const copyBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'journey-copy-btn' } },
    iconSpan('copy', 15),
    el('span', { text: t('journey.copyCode') }),
  );
  const qrBtn = el(
    'button',
    { class: 'btn btn-soft btn-small', attrs: { type: 'button', id: 'journey-qr-btn' } },
    iconSpan('grid', 15),
    el('span', { text: t('qr.button') }),
  );
  const wavBtn = el(
    'button',
    {
      class: 'btn btn-soft btn-small',
      attrs: { type: 'button', id: 'journey-wav-btn', hidden: !wavSupported() },
    },
    iconSpan('wave', 15),
    el('span', { text: t('journey.saveWav') }),
  );
  const videoBtn = el(
    'button',
    {
      class: 'btn btn-soft btn-small',
      attrs: { type: 'button', id: 'journey-video-btn', hidden: !videoSupport().supported },
    },
    iconSpan('video', 15),
    el('span', { text: t('journey.saveVideo') }),
  );

  const builder = el(
    'section',
    { class: 'panel journey-builder', attrs: { 'aria-label': t('journey.builderLabel') } },
    el('p', { class: 'field-hint', text: t('journey.lead') }),
    el('h3', { class: 'section-label', text: t('journey.stopsLabel') }),
    stopsHost,
    el('div', { class: 'journey-add-row' }, addCurrentBtn),
    el('h3', { class: 'section-label', text: t('journey.savedTitle') }),
    savedHost,
    el(
      'div',
      { class: 'journey-options' },
      el('span', { class: 'setting-title', text: t('journey.segment') }),
      segRow,
    ),
    el(
      'label',
      { class: 'switch-row journey-loop-row', attrs: { for: 'journey-loop' } },
      loopInput,
      el(
        'span',
        { class: 'switch-text' },
        el('span', { class: 'switch-title', text: t('journey.loop') }),
        el('span', { class: 'switch-hint', text: t('journey.loopHint') }),
      ),
    ),
    el('div', { class: 'journey-action-row' }, toggleBtn, stopBtn, adoptBtn),
    el('div', { class: 'journey-share-row' }, copyBtn, qrBtn, wavBtn, videoBtn),
    el('p', { class: 'field-hint', text: t('journey.hint') }),
  );

  const grid = el('div', { class: 'journey-grid' }, sceneCard, headPanel, builder);
  const view = el(
    'section',
    { class: 'view journey-view' },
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
      el('h1', { class: 'view-title', text: t('journey.title') }),
      el(
        'nav',
        { class: 'head-links', attrs: { 'aria-label': t('shell.mainNav') } },
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#radio' } },
          iconSpan('radio', 16),
          el('span', { text: t('radio.title') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#map' } },
          iconSpan('sparkle', 16),
          el('span', { text: t('map.title') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#list' } },
          iconSpan('list', 16),
          el('span', { text: t('list.title') }),
        ),
      ),
    ),
    grid,
  );
  root.replaceChildren(view);

  const sceneView = new SceneView(canvas, currentRecipe, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
    getTheme: () => store.state.settings.sceneTheme,
  });

  // ── 공통 ──
  const totalSec = (): number => journeyDuration(waypoints.length, segmentSec);

  const applyRecipe = (recipe: MoodRecipe): void => {
    currentRecipe = recipe;
    nameEl.textContent = moodName(recipe, locale);
    lineEl.textContent = moodLine(recipe, locale);
    const theme = store.state.settings.sceneTheme;
    canvas.setAttribute('aria-label', sceneDescription(recipe, locale, theme));
    const info = sceneRgb(recipe, locale);
    badge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
    for (const axis of AXES) chipValues.get(axis.key)!.textContent = String(recipe[axis.key]);
    sceneView.setRecipe(recipe);
    if (running || recording) engine.setRecipe(recipe);
  };

  const updateClock = (): void => {
    const total = totalSec();
    if (total <= 0) {
      clockEl.textContent = '00:00 / 00:00';
      return;
    }
    const shown = loop ? elapsed % total : Math.min(elapsed, total);
    clockEl.textContent = `${formatClock(shown)} / ${formatClock(total)}`;
  };

  const syncButtons = (): void => {
    const canStart = waypoints.length >= 2 && !recording && audioSupported;
    toggleBtn.disabled = !canStart && !(audioSupported && waypoints.length >= 2 && running);
    toggleBtn.classList.toggle('btn-pulse', !running && waypoints.length >= 2 && !recording);
    toggleBtn.setAttribute('aria-pressed', String(running && !paused));
    toggleLabel.textContent = !running
      ? t('journey.start')
      : paused
        ? t('journey.resume')
        : t('journey.pause');
    toggleIcon.replaceChildren(iconSpan(!running ? 'play' : paused ? 'play' : 'pause', 20));
    stopBtn.disabled = !running || recording;
    adoptBtn.disabled = waypoints.length === 0 || recording;
    for (const btn of segButtons.values()) btn.disabled = running || recording;
    loopInput.disabled = running || recording;
    const shareDisabled = waypoints.length < 2 || recording;
    copyBtn.disabled = shareDisabled;
    qrBtn.disabled = shareDisabled;
    wavBtn.disabled = shareDisabled || wavBusy;
    videoBtn.disabled = shareDisabled;
    addCurrentBtn.disabled = waypoints.length >= JOURNEY_MAX_WAYPOINTS || running || recording;
    for (const node of Array.from(stopsHost.querySelectorAll<HTMLButtonElement>('.journey-remove'))) {
      node.disabled = running || recording;
    }
    for (const node of Array.from(savedHost.querySelectorAll<HTMLButtonElement>('.journey-add-saved'))) {
      node.disabled = waypoints.length >= JOURNEY_MAX_WAYPOINTS || running || recording;
    }
    stateEl.textContent = recording
      ? t('journey.stateRecording')
      : running
        ? paused
          ? t('journey.statePaused')
          : t('journey.statePlaying')
        : t('journey.stateIdle');
  };

  const renderStops = (): void => {
    stopsHost.replaceChildren();
    if (waypoints.length === 0) {
      stopsHost.appendChild(
        el('li', { class: 'journey-stop-empty field-hint', text: t('journey.emptyStops') }),
      );
    }
    waypoints.forEach((recipe, index) => {
      const swatch = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
      swatch.style.setProperty('background', sceneGradient(recipe));
      const removeBtn = el(
        'button',
        {
          class: 'btn btn-ghost btn-small journey-remove',
          attrs: {
            type: 'button',
            'aria-label': t('journey.removeStop', { name: moodName(recipe, locale) }),
          },
          dataset: { index: String(index) },
        },
        iconSpan('x', 14),
      );
      removeBtn.addEventListener('click', () => {
        if (running || recording) return;
        waypoints.splice(index, 1);
        afterWaypointsChanged();
      });
      stopsHost.appendChild(
        el(
          'li',
          { class: 'journey-stop' },
          el('span', {
            class: 'journey-stop-num',
            attrs: { 'aria-hidden': 'true' },
            text: String(index + 1),
          }),
          swatch,
          el(
            'span',
            { class: 'journey-stop-info' },
            el('strong', { text: moodName(recipe, locale) }),
            el('span', {
              class: 'field-hint',
              text: `${recipe.energy} · ${recipe.temperature} · ${recipe.brightness} · ${recipe.weight}`,
            }),
          ),
          removeBtn,
        ),
      );
    });
  };

  const savedMoods = (): SavedMood[] => readSaved().sort((a, b) => b.createdAt - a.createdAt);

  const renderSaved = (): void => {
    savedHost.replaceChildren();
    const list = savedMoods();
    if (list.length === 0) {
      savedHost.appendChild(el('p', { class: 'field-hint', text: t('journey.noSaved') }));
      return;
    }
    for (const mood of list.slice(0, 12)) {
      const btn = el(
        'button',
        {
          class: 'preset-chip journey-add-saved',
          attrs: { type: 'button' },
          dataset: { id: mood.id },
        },
        (() => {
          const sw = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
          sw.style.setProperty('background', sceneGradient(mood.recipe));
          return sw;
        })(),
        el('span', { text: mood.name }),
        el('span', { class: 'journey-add-plus', attrs: { 'aria-hidden': 'true' }, text: '+' }),
      );
      btn.addEventListener('click', () => {
        if (running || recording || waypoints.length >= JOURNEY_MAX_WAYPOINTS) return;
        waypoints.push(cloneRecipe(mood.recipe));
        afterWaypointsChanged();
      });
      savedHost.appendChild(btn);
    }
  };

  const afterWaypointsChanged = (): void => {
    if (waypoints.length > 0) applyRecipe(journeyRecipeAt(waypoints, 0, segmentSec, false) ?? waypoints[0]!);
    renderStops();
    updateClock();
    syncButtons();
  };

  // ── 재생 ──
  const stopTimer = (): void => {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };

  const tick = (): void => {
    if (!running || paused) return;
    const now = performance.now();
    elapsed += (now - lastTick) / 1000;
    lastTick = now;
    const total = totalSec();
    const useLoop = loop || recording;
    if (total > 0) {
      if (useLoop) {
        elapsed = elapsed % total;
      } else if (elapsed >= total) {
        elapsed = total;
        const finalRecipe = journeyRecipeAt(waypoints, total, segmentSec, false);
        if (finalRecipe) applyRecipe(finalRecipe);
        updateClock();
        finishJourney();
        return;
      }
    }
    const recipe = journeyRecipeAt(waypoints, elapsed, segmentSec, useLoop);
    if (recipe) applyRecipe(recipe);
    updateClock();
  };

  const stopJourney = (resetElapsed = true): void => {
    running = false;
    paused = false;
    stopTimer();
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
    }
    if (resetElapsed) elapsed = 0;
    const recipe = waypoints.length > 0 ? journeyRecipeAt(waypoints, 0, segmentSec, false) : null;
    if (recipe) applyRecipe(recipe);
    updateClock();
    syncButtons();
  };

  const finishJourney = (): void => {
    running = false;
    paused = false;
    stopTimer();
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
    }
    syncButtons();
    toast(t('journey.finished'));
    announce(t('journey.finished'));
  };

  const startFromZero = async (): Promise<void> => {
    if (waypoints.length < 2 || recording) return;
    if (!audioSupported) {
      toast(t('journey.noAudio'));
      return;
    }
    elapsed = 0;
    const first = journeyRecipeAt(waypoints, 0, segmentSec, loop) ?? waypoints[0]!;
    applyRecipe(first);
    engine.setRecipe(first);
    await engine.start();
    if (!engine.isPlaying) {
      toast(t('studio.listenFailed'));
      return;
    }
    store.setPlaying(true);
    running = true;
    paused = false;
    lastTick = performance.now();
    stopTimer();
    timerId = window.setInterval(tick, 250);
    updateClock();
    syncButtons();
    announce(t('journey.started'));
  };

  const pauseJourney = async (): Promise<void> => {
    if (!running || paused) return;
    paused = true;
    await engine.suspendForHidden();
    syncButtons();
    announce(t('journey.paused'));
  };

  const resumeJourney = async (): Promise<void> => {
    if (!running || !paused) return;
    const ok = await engine.resumeFromHidden();
    if (!ok) {
      stopJourney(true);
      toast(t('studio.listenFailed'));
      return;
    }
    paused = false;
    lastTick = performance.now();
    syncButtons();
    announce(t('journey.resumed'));
  };

  const togglePlay = async (): Promise<void> => {
    if (recording) return;
    if (!running) await startFromZero();
    else if (paused) await resumeJourney();
    else await pauseJourney();
  };

  // ── 공유·내보내기 ──
  const shareUrl = (): string => buildJourneyUrl(location.href, waypoints, segmentSec);

  const handleWav = async (): Promise<void> => {
    if (wavBusy || recording || waypoints.length < 2) return;
    if (running) stopJourney(true);
    wavBusy = true;
    syncButtons();
    const label = wavBtn.querySelector('span:last-child');
    const prev = label?.textContent ?? '';
    if (label) label.textContent = t('wav.busy');
    try {
      const s = store.state;
      const blob = await renderJourneyWav(waypoints, {
        instrument: s.settings.instrument,
        volume: s.settings.volume,
        secondsPer: segmentSec,
        layers: s.settings.layers,
      });
      downloadBlob(blob, `mood-synth-journey_${dateStamp(new Date())}.wav`);
      toast(t('journey.wavSaved'));
    } catch (error) {
      toast(error instanceof Error ? error.message : t('journey.wavFailed'));
    } finally {
      wavBusy = false;
      if (label) label.textContent = prev;
      syncButtons();
    }
  };

  const handleVideo = async (): Promise<void> => {
    if (recording || waypoints.length < 2 || !videoSupport().supported) return;
    if (running) stopJourney(true);
    recording = true;
    syncButtons();
    const abort = new AbortController();
    recordingAbort = abort;
    const total = totalSec();
    const recordSec = Math.min(60, total);
    const startedAt = performance.now();
    let started = false;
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
          'aria-valuemax': Math.round(recordSec),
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
    const modal: ModalHandle = openModal({
      title: t('journey.videoTitle'),
      body: el(
        'div',
        { class: 'record-body' },
        numberEl,
        labelEl,
        bar,
        el('p', { class: 'field-hint', text: t('journey.videoHint', { seconds: Math.round(recordSec) }) }),
      ),
      actions: [cancelBtn],
      dismissible: false,
      className: 'modal-record',
    });
    try {
      if (!audioSupported) throw new Error(t('journey.noAudio'));
      const first = journeyRecipeAt(waypoints, 0, segmentSec, true) ?? waypoints[0]!;
      applyRecipe(first);
      engine.setRecipe(first);
      await engine.start();
      if (!engine.isPlaying) throw new Error(t('studio.listenFailed'));
      store.setPlaying(true);
      const recorder = new MoodVideoRecorder();
      const blob = await recorder.record({
        canvas,
        audioStream: engine.getMediaStream(),
        fps: 30,
        durationSec: recordSec,
        countdownSec: 3,
        signal: abort.signal,
        onPhase: (phase, remaining) => {
          if (phase === 'countdown') {
            numberEl.textContent = String(remaining);
            labelEl.textContent = t('video.startingSoon');
            fill.style.setProperty('width', '0%');
            bar.setAttribute('aria-valuenow', '0');
          } else {
            if (!started) {
              started = true;
              elapsed = 0;
              paused = false;
              running = true;
              lastTick = performance.now();
              stopTimer();
              timerId = window.setInterval(tick, 250);
              sceneView.setForceFrames(true);
              syncButtons();
            }
            const done = Math.min(recordSec, Math.max(0, recordSec - remaining));
            numberEl.textContent = String(Math.max(0, remaining));
            labelEl.textContent = t('video.recording', { seconds: Math.max(0, remaining) });
            fill.style.setProperty('width', `${(done / recordSec) * 100}%`);
            bar.setAttribute('aria-valuenow', String(done));
          }
        },
      });
      if (blob) {
        downloadBlob(blob, videoFilename(new Date(), blob.type || 'video/webm'));
        toast(t('journey.videoSaved'));
      } else {
        announce(t('video.cancelled'));
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : t('video.failed'));
    } finally {
      sceneView.setForceFrames(false);
      stopTimer();
      running = false;
      paused = false;
      if (store.state.playing) {
        engine.stop();
        store.setPlaying(false);
      }
      elapsed = 0;
      recording = false;
      recordingAbort = null;
      modal.close();
      const first = waypoints[0];
      if (first) applyRecipe(first);
      updateClock();
      syncButtons();
      void startedAt;
    }
  };

  // ── 이벤트 ──
  toggleBtn.addEventListener('click', () => void togglePlay(), { signal });
  stopBtn.addEventListener(
    'click',
    () => {
      if (recording) return;
      stopJourney(true);
      announce(t('journey.stopped'));
    },
    { signal },
  );
  adoptBtn.addEventListener(
    'click',
    () => {
      if (recording) return;
      const recipe = journeyRecipeAt(waypoints, elapsed, segmentSec, loop) ?? waypoints[0];
      if (!recipe) return;
      store.loadMood({ recipe: cloneRecipe(recipe), note: '', nameLocked: false });
      toast(t('journey.adopted'));
      ctx.navigate('#studio');
    },
    { signal },
  );
  copyBtn.addEventListener(
    'click',
    () => {
      if (waypoints.length < 2) return;
      void copyText(shareUrl()).then((ok) => toast(ok ? t('journey.copied') : t('studio.copyFailed')));
    },
    { signal },
  );
  qrBtn.addEventListener(
    'click',
    () => {
      if (waypoints.length < 2) return;
      void import('./qr')
        .then((m) => m.openQrModal(shareUrl(), { title: t('journey.qrTitle') }))
        .catch(() => toast(t('studio.qrOpenFailed')));
    },
    { signal },
  );
  wavBtn.addEventListener('click', () => void handleWav(), { signal });
  videoBtn.addEventListener('click', () => void handleVideo(), { signal });
  addCurrentBtn.addEventListener(
    'click',
    () => {
      if (running || recording || waypoints.length >= JOURNEY_MAX_WAYPOINTS) return;
      waypoints.push({ ...store.state.recipe });
      afterWaypointsChanged();
    },
    { signal },
  );
  window.addEventListener(
    'mood-synth:media-play',
    () => {
      if (recording) return;
      if (!running) void startFromZero();
      else if (paused) void resumeJourney();
      else void pauseJourney();
    },
    { signal },
  );

  const unsubscribe = store.subscribe((s, prev) => {
    if (running && prev.playing && !s.playing) {
      stopJourney(true);
    }
    if (s.reducedMotion !== prev.reducedMotion) sceneView.refresh();
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (s.settings.sceneTheme !== prev.settings.sceneTheme) {
      sceneView.refresh();
      canvas.setAttribute('aria-label', sceneDescription(currentRecipe, locale, s.settings.sceneTheme));
    }
  });

  renderStops();
  renderSaved();
  if (waypoints.length > 0) applyRecipe(waypoints[0]!);
  else applyRecipe({ ...store.state.recipe });
  updateClock();
  syncButtons();

  return () => {
    ac.abort();
    unsubscribe();
    stopTimer();
    if (recordingAbort) recordingAbort.abort();
    sceneView.setForceFrames(false);
    sceneView.destroy();
    void totalSec;
    void startFromZero;
  };
}

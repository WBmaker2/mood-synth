import type { ViewContext } from '../app/context';
import { moodLine, moodName } from '../domain/name';
import { RADIO_DURATIONS, radioRecipeAt } from '../domain/radio';
import { AXES } from '../domain/recipe';
import type { MoodRecipe } from '../domain/types';
import { formatClock } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { axisInlineSummary, axisLabel } from '../i18n/labels';
import { sceneDescription, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, el, iconSpan, toast } from './dom';
import { SceneView } from './scene-controller';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const DURATION_LABELS: Record<number, string> = {
  300: 'radio.min5',
  600: 'radio.min10',
  1200: 'radio.min20',
  0: 'radio.forever',
};

/**
 * 기분 라디오: 지금 기분을 출발점으로 축 네 개가 아주 천천히 움직이는 긴 호흡의 음악·장면.
 * 라디오가 바꾸는 레시피는 작업 상태(store.recipe)를 덮어쓰지 않는다.
 */
export function renderRadioView(root: HTMLElement, ctx: ViewContext): () => void {
  const base: MoodRecipe = { ...ctx.store.state.recipe };
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();
  const audioSupported = ctx.engine.isSupported();

  let running = false;
  let paused = false;
  let elapsed = 0;
  let durationSec = 600;
  let lastTick = performance.now();
  let lastAppliedSec = -1;
  let timerId: number | null = null;
  let wakeLock: WakeLockSentinelLike | null = null;
  let current: MoodRecipe = radioRecipeAt(base, 0, base.seed);
  let sleepSec = 0;
  let sleepBaseline = 0;
  let fadeStarted = false;
  const sleepOptions: Array<{
    value: number;
    key: 'radio.sleepOff' | 'radio.sleep5' | 'radio.sleep10' | 'radio.sleep15' | 'radio.sleep30';
  }> = [
    { value: 0, key: 'radio.sleepOff' },
    { value: 300, key: 'radio.sleep5' },
    { value: 600, key: 'radio.sleep10' },
    { value: 900, key: 'radio.sleep15' },
    { value: 1800, key: 'radio.sleep30' },
  ];

  // ── DOM ──
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: { id: 'radio-scene', role: 'img', 'aria-label': sceneDescription(current, locale) },
  });
  const badge = el('div', { class: 'scene-badge', attrs: { 'aria-hidden': 'true' } });
  const sceneCard = el(
    'section',
    { class: 'scene-card radio-scene', attrs: { 'aria-label': t('radio.title') } },
    canvas,
    badge,
  );

  const nameEl = el('h2', {
    class: 'mood-name radio-name',
    attrs: { id: 'radio-name' },
    text: moodName(current, locale),
  });
  const lineEl = el('p', { class: 'mood-line radio-line', text: moodLine(current, locale) });
  const chipValues = new Map<string, HTMLElement>();
  const chipsEl = el(
    'dl',
    { class: 'axis-chips axis-chips-on-scene', attrs: { 'aria-label': t('studio.axesLabel') } },
    AXES.map((axis) => {
      const dd = el('dd', { text: String(current[axis.key]) });
      chipValues.set(axis.key, dd);
      return el('div', { class: 'axis-chip' }, el('dt', { text: axisLabel(axis.key) }), dd);
    }),
  );
  const clockEl = el('p', { class: 'radio-clock', text: formatClock(durationSec) });
  const stateEl = el('p', {
    class: 'eyebrow eyebrow-muted radio-state',
    attrs: { 'aria-live': 'polite' },
    text: t('radio.stateIdle'),
  });
  const headPanel = el(
    'section',
    { class: 'mood-head radio-head', attrs: { 'aria-labelledby': 'radio-name' } },
    el(
      'div',
      { class: 'mood-head-top' },
      el('p', { class: 'eyebrow', text: t('radio.currentLabel') }),
      nameEl,
      lineEl,
      el('p', {
        class: 'radio-base',
        text: `${t('radio.baseLabel')}: ${moodName(base, locale)} · ${axisInlineSummary(base)}`,
      }),
    ),
    chipsEl,
  );

  const durationButtons = new Map<number, HTMLButtonElement>();
  const durationRow = el(
    'div',
    { class: 'segmented radio-durations', attrs: { role: 'group', 'aria-label': t('radio.duration') } },
    RADIO_DURATIONS.map((value) => {
      const btn = el('button', {
        class: 'seg-btn',
        attrs: { type: 'button', 'aria-pressed': String(value === durationSec) },
        text: t(DURATION_LABELS[value] as 'radio.min5'),
      });
      btn.addEventListener('click', () => {
        if (running) return;
        durationSec = value;
        for (const [v, b] of durationButtons) b.setAttribute('aria-pressed', String(v === durationSec));
        updateClock();
      });
      durationButtons.set(value, btn);
      return btn;
    }),
  );

  const toggleIconHost = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const toggleLabel = el('span', { text: t('radio.start') });
  const toggleBtn = el(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-pulse',
      attrs: { type: 'button', id: 'radio-toggle', 'aria-pressed': 'false' },
    },
    toggleIconHost,
    toggleLabel,
  );
  const pauseLabel = el('span', { text: t('radio.pause') });
  const pauseBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'radio-pause', hidden: true } },
    iconSpan('pause', 17),
    pauseLabel,
  );
  const adoptBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'radio-adopt' } },
    iconSpan('refresh', 17),
    el('span', { text: t('radio.adopt') }),
  );

  const sleepSelect = el(
    'select',
    { class: 'text-input radio-sleep-select', attrs: { id: 'radio-sleep', 'aria-label': t('radio.sleep') } },
    sleepOptions.map((opt) => el('option', { attrs: { value: String(opt.value) }, text: t(opt.key) })),
  );
  sleepSelect.addEventListener('change', () => {
    sleepSec = Number(sleepSelect.value) || 0;
  });
  const keepInput = el('input', { attrs: { type: 'checkbox', id: 'radio-keep-playing' } });
  keepInput.checked = !ctx.store.state.settings.pauseWhenHidden;
  keepInput.addEventListener('change', () => {
    ctx.store.updateSettings({ pauseWhenHidden: !keepInput.checked });
  });
  const sleepInfoEl = el('span', { class: 'field-hint radio-sleep-info', attrs: { 'aria-live': 'off' } });

  const controls = el(
    'section',
    { class: 'panel radio-controls', attrs: { 'aria-label': t('radio.title') } },
    el('p', { class: 'field-hint', text: t('radio.lead') }),
    el(
      'div',
      { class: 'radio-duration-row' },
      el('span', { class: 'setting-title', text: t('radio.duration') }),
      durationRow,
    ),
    el(
      'div',
      { class: 'radio-duration-row radio-sleep-row' },
      el('label', { class: 'setting-title', attrs: { for: 'radio-sleep' }, text: t('radio.sleep') }),
      sleepSelect,
      sleepInfoEl,
    ),
    el(
      'label',
      { class: 'switch-row radio-keep-row', attrs: { for: 'radio-keep-playing' } },
      keepInput,
      el(
        'span',
        { class: 'switch-text' },
        el('span', { class: 'switch-title', text: t('radio.keepPlaying') }),
        el('span', { class: 'switch-hint', text: t('radio.keepPlayingHint') }),
      ),
    ),
    el('div', { class: 'radio-action-row' }, toggleBtn, pauseBtn, adoptBtn),
    el('div', { class: 'radio-clock-row' }, clockEl, stateEl),
    audioSupported ? null : el('p', { class: 'field-hint', text: t('radio.noAudio') }),
    el('p', { class: 'field-hint', text: t('radio.hint') }),
  );

  const grid = el('div', { class: 'radio-grid' }, sceneCard, headPanel, controls);
  const view = el(
    'section',
    { class: 'view radio-view' },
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
      el('h1', { class: 'view-title', text: t('radio.title') }),
      el(
        'nav',
        { class: 'head-links', attrs: { 'aria-label': t('shell.mainNav') } },
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#list' } },
          iconSpan('list', 16),
          el('span', { text: t('list.title') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#classroom' } },
          iconSpan('grid', 16),
          el('span', { text: t('classroom.title') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#journey' } },
          iconSpan('sparkle', 16),
          el('span', { text: t('journey.title') }),
        ),
      ),
    ),
    grid,
  );
  root.replaceChildren(view);

  const sceneView = new SceneView(canvas, current, {
    getReducedMotion: () => ctx.store.state.reducedMotion,
    getQuality: () => ctx.store.state.settings.quality,
    getTheme: () => ctx.store.state.settings.sceneTheme,
  });

  // ── 동작 ──
  const applyCurrent = (recipe: MoodRecipe): void => {
    current = recipe;
    nameEl.textContent = moodName(recipe, locale);
    lineEl.textContent = moodLine(recipe, locale);
    canvas.setAttribute('aria-label', sceneDescription(recipe, locale, ctx.store.state.settings.sceneTheme));
    const info = sceneRgb(recipe, locale);
    badge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
    for (const axis of AXES) chipValues.get(axis.key)!.textContent = String(recipe[axis.key]);
    sceneView.setRecipe(recipe);
    ctx.engine.setRecipe(recipe);
  };

  const updateClock = (): void => {
    if (durationSec > 0) {
      const remaining = Math.max(0, durationSec - elapsed);
      clockEl.textContent = `${t('radio.remaining', { time: formatClock(remaining) })} · ${formatClock(elapsed)}`;
    } else {
      clockEl.textContent = t('radio.elapsed', { time: formatClock(elapsed) });
    }
  };

  const updateButtons = (): void => {
    toggleBtn.setAttribute('aria-pressed', String(running));
    toggleBtn.classList.toggle('btn-pulse', !running);
    toggleLabel.textContent = running ? t('radio.stop') : t('radio.start');
    toggleIconHost.replaceChildren(iconSpan(running ? 'stop' : 'radio', 20));
    pauseBtn.hidden = !running;
    pauseLabel.textContent = paused ? t('radio.resumeBtn') : t('radio.pause');
    pauseBtn.disabled = !running;
    for (const btn of durationButtons.values()) btn.disabled = running;
    adoptBtn.disabled = elapsed <= 0 && !running;
  };

  const requestWake = async (): Promise<void> => {
    try {
      const wl = (
        navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } }
      ).wakeLock;
      if (wl && running && !paused && !wakeLock) wakeLock = await wl.request('screen');
    } catch {
      wakeLock = null;
    }
  };

  const releaseWake = (): void => {
    try {
      void wakeLock?.release();
    } catch {
      // ignore
    }
    wakeLock = null;
  };

  const stopTick = (): void => {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };

  const tick = (): void => {
    const now = performance.now();
    if (running && !paused) elapsed += (now - lastTick) / 1000;
    lastTick = now;
    if (!running || paused) return;
    const whole = Math.floor(elapsed);
    if (whole !== lastAppliedSec) {
      lastAppliedSec = whole;
      applyCurrent(radioRecipeAt(base, elapsed, base.seed));
    }
    updateClock();
    if (sleepSec > 0) {
      const sleepRemaining = sleepSec - (elapsed - sleepBaseline);
      if (sleepRemaining <= 20 && sleepRemaining > 0 && !fadeStarted && audioSupported) {
        fadeStarted = true;
        ctx.engine.fadeOut(Math.max(1, sleepRemaining));
      }
      if (sleepRemaining <= 0) {
        sleepConsumed = true;
        stopRadio(false);
        elapsed = 0;
        sleepBaseline = 0;
        sleepConsumed = false;
        fadeStarted = false;
        updateClock();
        toast(t('radio.sleepDone'));
        announce(t('radio.sleepDone'));
        return;
      }
    }
    if (durationSec > 0 && elapsed >= durationSec) {
      elapsed = durationSec;
      finishRadio();
    }
  };

  let sleepConsumed = false;

  const stopRadio = (finished: boolean): void => {
    running = false;
    paused = false;
    stopTick();
    releaseWake();
    if (ctx.store.state.playing) {
      ctx.engine.stop();
      ctx.store.setPlaying(false);
    }
    if (!sleepConsumed) fadeStarted = false;
    updateClock();
    updateButtons();
    if (finished) {
      stateEl.textContent = t('radio.stateIdle');
      toast(t('radio.finished'));
      announce(t('radio.finished'));
    } else {
      stateEl.textContent = t('radio.stateIdle');
    }
  };

  const finishRadio = (): void => stopRadio(true);

  const startRadio = async (): Promise<void> => {
    if (running) return;
    if (audioSupported) {
      ctx.engine.setRecipe(current);
      await ctx.engine.start();
      if (!ctx.engine.isPlaying) {
        toast(t('studio.listenFailed'));
        return;
      }
      ctx.store.setPlaying(true);
    }
    running = true;
    paused = false;
    sleepBaseline = elapsed;
    fadeStarted = false;
    lastTick = performance.now();
    lastAppliedSec = Math.floor(elapsed);
    stateEl.textContent = t('radio.statePlaying');
    updateButtons();
    updateClock();
    timerId = window.setInterval(tick, 250);
    void requestWake();
    announce(t('radio.started') + (audioSupported ? '' : ` ${t('radio.noAudio')}`));
  };

  const toggleRadio = (): void => {
    if (running) {
      stopRadio(false);
      announce(t('radio.stopped'));
    } else {
      void startRadio();
    }
  };

  const togglePause = async (): Promise<void> => {
    if (!running) return;
    if (!paused) {
      paused = true;
      releaseWake();
      if (audioSupported && ctx.store.state.playing) await ctx.engine.suspendForHidden();
      stateEl.textContent = t('radio.paused');
      updateButtons();
    } else {
      if (audioSupported) {
        const ok = await ctx.engine.resumeFromHidden();
        if (!ok) {
          stopRadio(false);
          toast(t('studio.listenFailed'));
          return;
        }
      }
      paused = false;
      lastTick = performance.now();
      stateEl.textContent = t('radio.statePlaying');
      updateButtons();
      void requestWake();
      announce(t('radio.resumed'));
    }
  };

  toggleBtn.addEventListener('click', toggleRadio, { signal });
  pauseBtn.addEventListener('click', () => void togglePause(), { signal });
  adoptBtn.addEventListener(
    'click',
    () => {
      ctx.store.loadMood({ recipe: current, note: '', nameLocked: false });
      toast(t('radio.adopted'));
      ctx.navigate('#studio');
    },
    { signal },
  );

  window.addEventListener(
    'mood-synth:media-play',
    () => {
      if (!running) void startRadio();
      else if (paused) void togglePause();
    },
    { signal },
  );

  const updateSleepInfo = (): void => {
    if (!running || sleepSec <= 0) {
      sleepInfoEl.textContent = '';
      return;
    }
    const remaining = Math.max(0, sleepSec - (elapsed - sleepBaseline));
    sleepInfoEl.textContent = t('radio.sleepRemaining', { time: formatClock(remaining) });
  };
  const sleepInfoTimer = window.setInterval(updateSleepInfo, 500);

  const unsubscribe = ctx.store.subscribe((s, prev) => {
    if (running && prev.playing && !s.playing) {
      // 다른 탭 재생·인터럽션 등으로 소리가 멈추면 라디오도 멈춘다.
      stopRadio(false);
    }
    if (s.settings.pauseWhenHidden !== prev.settings.pauseWhenHidden) {
      keepInput.checked = !s.settings.pauseWhenHidden;
    }
    if (s.reducedMotion !== prev.reducedMotion) sceneView.refresh();
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (s.settings.sceneTheme !== prev.settings.sceneTheme) {
      sceneView.refresh();
      canvas.setAttribute('aria-label', sceneDescription(current, locale, s.settings.sceneTheme));
    }
  });

  applyCurrent(current);
  updateClock();
  updateButtons();

  return () => {
    ac.abort();
    unsubscribe();
    stopTick();
    window.clearInterval(sleepInfoTimer);
    releaseWake();
    sceneView.destroy();
  };
}

import type { ViewContext } from '../app/context';
import { getTeacherContent } from '../content/teacher';
import { moodLine, moodName } from '../domain/name';
import { PRESETS, presetForRecipe } from '../domain/recipe';
import { isQuizCorrect, pickQuizAnswer } from '../domain/quiz';
import { buildShareUrl } from '../domain/share';
import type { AxisKey, MoodRecipe, PresetId } from '../domain/types';
import { formatClock } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { presetLabel } from '../i18n/labels';
import { sceneDescription, sceneGradient, sceneRgb, weatherLabel } from '../visual/palette';
import { createClassBoard } from './class-board';
import { createDictation } from './dictation';
import { announce, el, iconSpan, toast } from './dom';
import { openQrModal } from './qr';
import { SceneView } from './scene-controller';

type QuizPhase = 'idle' | 'guessing' | 'revealed';

interface WakeLockLike {
  release: () => Promise<void>;
}

/**
 * 수업 모드(프로젝터): 큰 장면·이름·축 값, 프리셋 넘기기, 소리 듣기, QR 나누기, 질문 카드, 글자 크게,
 * 그리고 친구 기분 맞히기 놀이(임시 레시피를 쓰고 끝나면 원래 기분으로 돌아간다).
 */
export function renderClassroomView(root: HTMLElement, ctx: ViewContext): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();
  const questions = getTeacherContent(locale).questions;
  const audioSupported = engine.isSupported();

  // ── 상태 ──
  let quizPhase: QuizPhase = 'idle';
  let quizAnswerId: PresetId | null = null;
  let lastAnswerId: PresetId | null = null;
  let quizRecipe: MoodRecipe | null = null;
  let quizSeed = (store.state.recipe.seed + 137) & 0xffff;
  let questionIndex = -1;
  let bigText = false;
  let dictationActive = false;
  const quizActive = (): boolean => quizPhase !== 'idle' && quizRecipe !== null;
  const busy = (): boolean => quizActive() || dictationActive;
  const theme = (): ViewContext['store']['state']['settings']['sceneTheme'] =>
    store.state.settings.sceneTheme;

  // ── DOM: 상단 ──
  const head = el(
    'div',
    { class: 'view-head no-print' },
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
    el('h1', { class: 'view-title', text: t('classroom.title') }),
    el(
      'nav',
      { class: 'head-links', attrs: { 'aria-label': t('shell.mainNav') } },
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#teacher' } },
        iconSpan('book', 16),
        el('span', { text: t('classroom.toTeacher') }),
      ),
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#radio' } },
        iconSpan('radio', 16),
        el('span', { text: t('radio.title') }),
      ),
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#list' } },
        iconSpan('list', 16),
        el('span', { text: t('list.title') }),
      ),
    ),
  );

  // ── DOM: 프로젝터 무대 ──
  const canvas = el('canvas', {
    class: 'scene-canvas',
    attrs: {
      id: 'classroom-scene',
      role: 'img',
      'aria-label': sceneDescription(store.state.recipe, locale, theme()),
    },
  });
  const sceneBadge = el('div', { class: 'scene-badge', attrs: { 'aria-hidden': 'true' } });
  const sceneCard = el('div', { class: 'scene-card classroom-scene' }, canvas, sceneBadge);

  const nameEl = el('h2', {
    class: 'mood-name classroom-name',
    attrs: { id: 'classroom-name' },
    text: store.state.name,
  });
  const lineEl = el('p', { class: 'mood-line classroom-line', text: moodLine(store.state.recipe, locale) });
  const chipValues = new Map<AxisKey, HTMLElement>();
  const chipsEl = el(
    'dl',
    {
      class: 'axis-chips axis-chips-on-panel classroom-chips',
      attrs: { 'aria-label': t('studio.axesLabel') },
    },
    (['energy', 'temperature', 'brightness', 'weight'] as AxisKey[]).map((key) => {
      const dd = el('dd', { attrs: { 'data-classroom-axis': key }, text: String(store.state.recipe[key]) });
      chipValues.set(key, dd);
      return el('div', { class: 'axis-chip' }, el('dt', { text: t(`axis.${key}` as 'axis.energy') }), dd);
    }),
  );

  const listenIconHost = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const listenLabel = el('span', { text: t('studio.listenOn') });
  const listenBtn = el(
    'button',
    {
      class: 'btn btn-primary btn-lg btn-pulse',
      attrs: { type: 'button', id: 'classroom-listen', 'aria-pressed': 'false' },
    },
    listenIconHost,
    listenLabel,
  );
  const presetButtons = new Map<PresetId, HTMLButtonElement>();
  const presetRow = el(
    'div',
    { class: 'preset-row classroom-presets', attrs: { role: 'group', 'aria-label': t('studio.presets') } },
    PRESETS.map((preset) => {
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
      btn.addEventListener('click', () => {
        if (quizActive() || store.state.recording) return;
        store.applyPreset(preset.id);
      });
      presetButtons.set(preset.id, btn);
      return btn;
    }),
  );
  const nextPresetBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'classroom-next-preset' } },
    iconSpan('refresh', 16),
    el('span', { text: t('classroom.presetNext') }),
  );
  const kioskBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'classroom-kiosk-btn' } },
    iconSpan('sparkle', 16),
    el('span', { text: t('classroom.kioskStart') }),
  );
  const qrBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'classroom-qr-btn' } },
    iconSpan('grid', 16),
    el('span', { text: t('classroom.qrShare') }),
  );
  const questionBtn = el(
    'button',
    {
      class: 'btn btn-soft',
      attrs: { type: 'button', id: 'classroom-question-btn', 'aria-expanded': 'false' },
    },
    iconSpan('help', 16),
    el('span', { text: t('classroom.question') }),
  );
  const bigBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'classroom-big-toggle', 'aria-pressed': 'false' } },
    iconSpan('sparkle', 16),
    el('span', { text: t('classroom.bigText') }),
  );
  const toStudioBtn = el(
    'button',
    { class: 'btn btn-secondary btn-small', attrs: { type: 'button', id: 'classroom-to-studio' } },
    iconSpan('arrow-left', 16),
    el('span', { text: t('classroom.toStudio') }),
  );
  const questionEl = el('p', { class: 'classroom-question', attrs: { 'aria-live': 'polite', hidden: true } });

  const stageInfo = el(
    'section',
    { class: 'classroom-info panel', attrs: { 'aria-labelledby': 'classroom-name' } },
    el('p', { class: 'eyebrow', text: t('classroom.projection') }),
    nameEl,
    lineEl,
    chipsEl,
    el('div', { class: 'classroom-actions' }, listenBtn, toStudioBtn),
    presetRow,
    el('div', { class: 'classroom-tools' }, nextPresetBtn, qrBtn, questionBtn, bigBtn, kioskBtn),
    questionEl,
  );
  const kioskExitBtn = el(
    'button',
    {
      class: 'btn btn-secondary kiosk-exit',
      attrs: { type: 'button', id: 'classroom-kiosk-exit', hidden: true },
    },
    iconSpan('x', 16),
    el('span', { text: t('classroom.kioskExit') }),
  );

  // ── DOM: 맞히기 놀이 ──
  const quizStartLabel = el('span', { text: t('classroom.quizStart') });
  const quizStartBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'quiz-start' } },
    iconSpan('play', 16),
    quizStartLabel,
  );
  const quizStatus = el('p', { class: 'quiz-status', attrs: { role: 'status', 'aria-live': 'polite' } });
  const quizPlayIcon = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
  const quizListenLabel = el('span', { text: t('classroom.quizListen') });
  const quizListenBtn = el(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button', id: 'quiz-listen', 'aria-pressed': 'false' } },
    quizPlayIcon,
    quizListenLabel,
  );
  const quizOptionButtons = new Map<PresetId, HTMLButtonElement>();
  const quizOptionsEl = el(
    'div',
    { class: 'quiz-options', attrs: { role: 'group', 'aria-label': t('classroom.quizTitle') } },
    PRESETS.map((preset) => {
      const btn = el(
        'button',
        {
          class: 'btn btn-secondary quiz-option',
          attrs: { type: 'button', 'aria-pressed': 'false' },
          dataset: { quizOption: preset.id },
        },
        el('span', { text: presetLabel(preset.id) }),
      );
      btn.addEventListener('click', () => handleGuess(preset.id));
      quizOptionButtons.set(preset.id, btn);
      return btn;
    }),
  );
  const quizRevealBtn = el('button', {
    class: 'btn btn-soft',
    attrs: { type: 'button', id: 'quiz-reveal' },
    text: t('classroom.quizReveal'),
  });
  const quizFinishBtn = el('button', {
    class: 'btn btn-ghost',
    attrs: { type: 'button', id: 'quiz-finish' },
    text: t('classroom.quizFinish'),
  });
  const quizControls = el(
    'div',
    { class: 'quiz-controls', attrs: { hidden: true } },
    quizListenBtn,
    quizRevealBtn,
    quizFinishBtn,
  );
  const quizPanel = el(
    'section',
    { class: 'classroom-quiz panel', attrs: { 'aria-labelledby': 'quiz-title' } },
    el(
      'div',
      { class: 'quiz-head' },
      el('h2', { class: 'settings-title', attrs: { id: 'quiz-title' }, text: t('classroom.quizTitle') }),
      quizStartBtn,
    ),
    el('p', { class: 'field-hint', text: t('classroom.quizLead') }),
    quizStatus,
    quizControls,
    quizOptionsEl,
    audioSupported ? null : el('p', { class: 'field-hint', text: t('classroom.quizNoAudio') }),
  );

  // ── 수업 타이머 ──
  let timerTotal = 300;
  let timerRemaining = 300;
  let timerRunning = false;
  let timerTickAt = performance.now();
  let timerInterval: number | null = null;
  const timerDisplay = el('p', {
    class: 'timer-display',
    attrs: { id: 'timer-display', role: 'timer', 'aria-live': 'off' },
    text: formatClock(timerRemaining),
  });
  const timerMinButtons = new Map<number, HTMLButtonElement>();
  const timerPresets = el(
    'div',
    { class: 'segmented timer-presets', attrs: { role: 'group', 'aria-label': t('classroom.timerMinutes') } },
    [5, 10, 15].map((min) => {
      const btn = el('button', {
        class: 'seg-btn',
        attrs: {
          type: 'button',
          'aria-pressed': String(min * 60 === timerTotal),
          'data-timer-min': String(min),
        },
        text: t('classroom.timerMin', { min }),
      });
      btn.addEventListener('click', () => {
        if (timerRunning) return;
        timerTotal = min * 60;
        timerRemaining = timerTotal;
        timerDisplay.textContent = formatClock(timerRemaining);
        for (const [m, b] of timerMinButtons) b.setAttribute('aria-pressed', String(m === min));
      });
      timerMinButtons.set(min, btn);
      return btn;
    }),
  );
  const timerToggleBtn = el(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button', id: 'timer-toggle' } },
    el('span', { text: t('classroom.timerStart') }),
  );
  const timerResetBtn = el(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button', id: 'timer-reset' } },
    el('span', { text: t('classroom.timerReset') }),
  );
  const timerPanel = el(
    'section',
    { class: 'classroom-timer panel no-print', attrs: { 'aria-labelledby': 'timer-title' } },
    el(
      'div',
      { class: 'timer-head' },
      el('h2', { class: 'settings-title', attrs: { id: 'timer-title' }, text: t('classroom.timerTitle') }),
      timerDisplay,
    ),
    timerPresets,
    el('div', { class: 'timer-actions' }, timerToggleBtn, timerResetBtn),
  );
  const syncTimerButtons = (): void => {
    const label = timerToggleBtn.querySelector('span');
    if (label) label.textContent = timerRunning ? t('classroom.timerPause') : t('classroom.timerStart');
    timerToggleBtn.classList.toggle('btn-pulse', !timerRunning && timerRemaining === timerTotal);
    for (const btn of timerMinButtons.values()) btn.disabled = timerRunning;
  };
  const stopTimerInterval = (): void => {
    if (timerInterval !== null) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
  };
  timerToggleBtn.addEventListener('click', () => {
    if (timerRunning) {
      timerRunning = false;
      stopTimerInterval();
      syncTimerButtons();
      announce(t('classroom.timerPaused'));
      return;
    }
    if (timerRemaining <= 0) timerRemaining = timerTotal;
    timerRunning = true;
    timerTickAt = performance.now();
    timerInterval = window.setInterval(() => {
      const now = performance.now();
      const delta = (now - timerTickAt) / 1000;
      timerTickAt = now;
      if (!timerRunning) return;
      timerRemaining = Math.max(0, timerRemaining - delta);
      timerDisplay.textContent = formatClock(Math.ceil(timerRemaining));
      if (timerRemaining <= 0) {
        timerRunning = false;
        stopTimerInterval();
        syncTimerButtons();
        toast(t('classroom.timerDone'));
        announce(t('classroom.timerDone'));
      }
    }, 250);
    syncTimerButtons();
    announce(t('classroom.timerStarted'));
  });
  timerResetBtn.addEventListener('click', () => {
    timerRunning = false;
    stopTimerInterval();
    timerRemaining = timerTotal;
    timerDisplay.textContent = formatClock(timerRemaining);
    syncTimerButtons();
  });
  syncTimerButtons();

  // ── 우리 반 기분 보드 + 무드 딕테이션 ──
  const board = createClassBoard(ctx);
  const dictation = createDictation(ctx, {
    onActiveChange: (active) => {
      dictationActive = active;
      quizStartBtn.disabled = active;
      syncPlayButton();
    },
    isBlocked: () => quizActive(),
  });

  // ── 발표(키오스크) 모드 ──
  let kioskOn = false;
  let wakeLock: WakeLockLike | null = null;
  const releaseWake = (): void => {
    try {
      void wakeLock?.release();
    } catch {
      // ignore
    }
    wakeLock = null;
  };
  const exitKiosk = (): void => {
    if (!kioskOn) return;
    kioskOn = false;
    document.body.classList.remove('classroom-kiosk');
    kioskExitBtn.hidden = true;
    releaseWake();
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  };
  const enterKiosk = (): void => {
    kioskOn = true;
    document.body.classList.add('classroom-kiosk');
    kioskExitBtn.hidden = false;
    try {
      void view.requestFullscreen?.().catch(() => undefined);
    } catch {
      // 전체 화면 미지원
    }
    try {
      const wl = (
        navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockLike> } }
      ).wakeLock;
      if (wl)
        void wl
          .request('screen')
          .then((sentinel) => (wakeLock = sentinel))
          .catch(() => undefined);
    } catch {
      // ignore
    }
    announce(t('classroom.kioskEntered'));
  };
  kioskBtn.addEventListener('click', enterKiosk);
  kioskExitBtn.addEventListener('click', exitKiosk);
  const onKioskKey = (event: KeyboardEvent): void => {
    if (kioskOn && event.key === 'Escape') exitKiosk();
  };
  window.addEventListener('keydown', onKioskKey, { signal });
  const onFullscreenChange = (): void => {
    if (kioskOn && !document.fullscreenElement) {
      // 브라우저 자체 Esc로 전체 화면이 해제되면 키오스크 스타일도 정리한다.
      kioskOn = false;
      document.body.classList.remove('classroom-kiosk');
      kioskExitBtn.hidden = true;
      releaseWake();
    }
  };
  document.addEventListener('fullscreenchange', onFullscreenChange, { signal });

  const stage = el('div', { class: 'classroom-stage' }, sceneCard, stageInfo);
  const view = el(
    'section',
    { class: 'view classroom-view' },
    head,
    el('p', { class: 'view-lead no-print', text: t('classroom.lead') }),
    stage,
    kioskExitBtn,
    timerPanel,
    quizPanel,
    board.element,
    dictation.element,
  );
  root.replaceChildren(view);

  const sceneView = new SceneView(canvas, store.state.recipe, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
    getTheme: () => store.state.settings.sceneTheme,
  });

  // ── 공통 동기화 ──
  const syncPlayButton = (): void => {
    const playing = store.state.playing;
    listenBtn.setAttribute('aria-pressed', String(playing));
    listenBtn.classList.toggle('btn-pulse', !playing && audioSupported);
    listenLabel.textContent = playing ? t('studio.listenOff') : t('studio.listenOn');
    listenIconHost.replaceChildren(iconSpan(playing ? 'stop' : 'play', 20));
    listenBtn.disabled = !audioSupported || busy();

    const quizOn = quizActive();
    quizListenBtn.setAttribute('aria-pressed', String(playing && quizOn));
    quizListenLabel.textContent = playing && quizOn ? t('classroom.quizStop') : t('classroom.quizListen');
    quizPlayIcon.replaceChildren(iconSpan(playing && quizOn ? 'stop' : 'play', 18));
    quizListenBtn.disabled = !audioSupported || !quizOn;
  };

  const syncProjector = (): void => {
    const s = store.state;
    const r = s.recipe;
    const info = sceneRgb(r, locale);
    if (!quizActive()) {
      nameEl.textContent = s.name;
      lineEl.textContent = moodLine(r, locale);
      for (const key of chipValues.keys()) chipValues.get(key)!.textContent = String(r[key]);
      canvas.setAttribute('aria-label', sceneDescription(r, locale, theme()));
      sceneBadge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
      sceneView.setRecipe(r);
    }
    const active = presetForRecipe(r);
    for (const [id, btn] of presetButtons) {
      btn.setAttribute('aria-pressed', String(id === active));
      btn.disabled = busy();
    }
    nextPresetBtn.disabled = busy();
    syncPlayButton();
  };

  // ── 프로젝터 동작 ──
  const toggleListen = async (): Promise<void> => {
    if (busy() || !audioSupported) return;
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
      announce(t('studio.listenStopped'));
      return;
    }
    engine.setRecipe(store.state.recipe);
    await engine.start();
    if (engine.isPlaying) {
      store.setPlaying(true);
      announce(t('studio.listenStarted'));
    } else {
      toast(t('studio.listenFailed'));
    }
  };

  nextPresetBtn.addEventListener(
    'click',
    () => {
      if (busy()) return;
      const current = presetForRecipe(store.state.recipe);
      const index = PRESETS.findIndex((p) => p.id === current);
      const next = PRESETS[(index + 1) % PRESETS.length]!;
      store.applyPreset(next.id);
    },
    { signal },
  );

  qrBtn.addEventListener(
    'click',
    () => {
      openQrModal(buildShareUrl(location.href, store.state.recipe), { title: t('classroom.qrShare') });
    },
    { signal },
  );

  questionBtn.addEventListener(
    'click',
    () => {
      questionIndex = (questionIndex + 1) % questions.length;
      questionEl.hidden = false;
      questionEl.textContent = `${questionIndex + 1}/${questions.length} · ${questions[questionIndex]}`;
      questionBtn.setAttribute('aria-expanded', 'true');
    },
    { signal },
  );

  bigBtn.addEventListener(
    'click',
    () => {
      bigText = !bigText;
      view.classList.toggle('classroom-big', bigText);
      bigBtn.setAttribute('aria-pressed', String(bigText));
      const label = bigBtn.querySelector('span:last-child');
      if (label) label.textContent = bigText ? t('classroom.bigTextOn') : t('classroom.bigText');
    },
    { signal },
  );

  toStudioBtn.addEventListener('click', () => ctx.navigate('#studio'), { signal });
  listenBtn.addEventListener('click', () => void toggleListen(), { signal });

  // ── 맞히기 놀이 ──
  const stopStageAudio = (): void => {
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
    }
  };

  const syncQuizUI = (): void => {
    const active = quizActive();
    quizControls.hidden = !active;
    quizStartBtn.hidden = false;
    quizStartBtn.disabled = dictationActive;
    quizStartLabel.textContent = active ? t('classroom.quizNew') : t('classroom.quizStart');
    quizStartBtn.classList.toggle('btn-pulse', !active);
    for (const btn of quizOptionButtons.values()) btn.disabled = !active || quizPhase === 'revealed';
    quizRevealBtn.disabled = quizPhase !== 'guessing';
    quizListenBtn.disabled = !audioSupported || quizPhase !== 'guessing';
    syncPlayButton();
  };

  const revealAnswer = (statusText: string, phase: QuizPhase): void => {
    quizPhase = phase;
    const answerPreset = PRESETS.find((p) => p.id === quizAnswerId);
    if (quizRecipe) {
      const info = sceneRgb(quizRecipe, locale);
      nameEl.textContent = moodName(quizRecipe, locale);
      lineEl.textContent = moodLine(quizRecipe, locale);
      for (const key of chipValues.keys()) chipValues.get(key)!.textContent = String(quizRecipe[key]);
      canvas.setAttribute('aria-label', sceneDescription(quizRecipe, locale, theme()));
      sceneBadge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
    }
    for (const [id, btn] of quizOptionButtons) btn.setAttribute('aria-pressed', String(id === quizAnswerId));
    quizStatus.textContent = statusText;
    if (answerPreset)
      announce(
        `${statusText} ${t('classroom.quizAnswer', { name: presetLabel(answerPreset.id), mood: quizRecipe ? moodName(quizRecipe, locale) : '' })}`,
      );
    syncQuizUI();
  };

  const startQuiz = async (): Promise<void> => {
    if (dictationActive) return;
    stopStageAudio();
    quizSeed = (quizSeed + 97 + Math.floor(Math.random() * 997)) & 0xffff;
    const answerId = pickQuizAnswer(lastAnswerId, Math.random);
    lastAnswerId = answerId;
    quizAnswerId = answerId;
    const preset = PRESETS.find((p) => p.id === answerId)!;
    quizRecipe = { ...preset.recipe, seed: quizSeed };
    quizPhase = 'guessing';
    questionEl.hidden = true;
    questionBtn.setAttribute('aria-expanded', 'false');

    const info = sceneRgb(quizRecipe, locale);
    nameEl.textContent = t('classroom.quizHidden');
    lineEl.textContent = t('classroom.quizLead');
    for (const key of chipValues.keys()) chipValues.get(key)!.textContent = '?';
    canvas.setAttribute('aria-label', `${t('classroom.quizHidden')} · ${t('classroom.quizTitle')}`);
    sceneBadge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
    sceneView.setRecipe(quizRecipe);
    for (const btn of quizOptionButtons.values()) btn.setAttribute('aria-pressed', 'false');
    quizStatus.textContent = t('classroom.quizHint');
    syncQuizUI();

    if (audioSupported) {
      engine.setRecipe(quizRecipe);
      await engine.start();
      if (engine.isPlaying) store.setPlaying(true);
      else toast(t('studio.listenFailed'));
    }
    syncPlayButton();
  };

  const handleGuess = (guess: PresetId): void => {
    if (!quizActive() || quizPhase !== 'guessing' || !quizAnswerId) return;
    if (isQuizCorrect(guess, quizAnswerId)) {
      for (const [id, btn] of quizOptionButtons) btn.setAttribute('aria-pressed', String(id === guess));
      stopStageAudio();
      const answerPreset = PRESETS.find((p) => p.id === quizAnswerId)!;
      const text = t('classroom.quizCorrect', {
        name: presetLabel(answerPreset.id),
        mood: quizRecipe ? moodName(quizRecipe, locale) : '',
      });
      quizPhase = 'revealed';
      revealAnswer(text, 'revealed');
    } else {
      quizStatus.textContent = t('classroom.quizWrong');
      announce(t('classroom.quizWrong'));
    }
  };

  const revealByButton = (): void => {
    if (!quizActive() || !quizAnswerId) return;
    stopStageAudio();
    const answerPreset = PRESETS.find((p) => p.id === quizAnswerId)!;
    const text = t('classroom.quizAnswer', {
      name: presetLabel(answerPreset.id),
      mood: quizRecipe ? moodName(quizRecipe, locale) : '',
    });
    revealAnswer(text, 'revealed');
  };

  const finishQuiz = (): void => {
    stopStageAudio();
    quizPhase = 'idle';
    quizRecipe = null;
    quizAnswerId = null;
    if (quizStatus.textContent) quizStatus.textContent = '';
    for (const btn of quizOptionButtons.values()) btn.setAttribute('aria-pressed', 'false');
    syncQuizUI();
    syncProjector();
  };

  const toggleQuizListen = async (): Promise<void> => {
    if (!quizActive() || !audioSupported || !quizRecipe) return;
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
      return;
    }
    engine.setRecipe(quizRecipe);
    await engine.start();
    if (engine.isPlaying) store.setPlaying(true);
    else toast(t('studio.listenFailed'));
  };

  quizStartBtn.addEventListener('click', () => void startQuiz(), { signal });
  quizRevealBtn.addEventListener('click', revealByButton, { signal });
  quizFinishBtn.addEventListener('click', finishQuiz, { signal });
  quizListenBtn.addEventListener('click', () => void toggleQuizListen(), { signal });

  window.addEventListener(
    'mood-synth:media-play',
    () => {
      if (dictationActive) return;
      if (quizActive()) void toggleQuizListen();
      else void toggleListen();
    },
    { signal },
  );

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.recipe !== prev.recipe && quizActive()) {
      // 놀이 중에는 무대 레시피를 바꾸지 않는다(끝나면 syncProjector가 복원).
      return;
    }
    if (s.playing !== prev.playing) syncPlayButton();
    if (s.reducedMotion !== prev.reducedMotion) {
      sceneView.refresh();
    }
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (s.settings.sceneTheme !== prev.settings.sceneTheme) {
      sceneView.refresh();
      if (!quizActive()) syncProjector();
      else if (quizRecipe)
        canvas.setAttribute('aria-label', sceneDescription(quizRecipe, locale, s.settings.sceneTheme));
    }
    if (!quizActive() && (s.recipe !== prev.recipe || s.name !== prev.name)) syncProjector();
  });

  syncProjector();
  syncQuizUI();

  return () => {
    ac.abort();
    unsubscribe();
    stopTimerInterval();
    timerRunning = false;
    board.destroy();
    dictation.destroy();
    exitKiosk();
    sceneView.destroy();
  };
}

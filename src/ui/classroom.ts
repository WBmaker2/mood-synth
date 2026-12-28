import type { ViewContext } from '../app/context';
import { TEACHER_QUESTIONS } from '../content/teacher';
import { moodLine, moodName } from '../domain/name';
import { PRESETS, presetForRecipe } from '../domain/recipe';
import { isQuizCorrect, pickQuizAnswer } from '../domain/quiz';
import { buildShareUrl } from '../domain/share';
import type { AxisKey, MoodRecipe, PresetId } from '../domain/types';
import { getLocale, t } from '../i18n';
import { presetLabel } from '../i18n/labels';
import { sceneDescription, sceneGradient, sceneRgb, weatherLabel } from '../visual/palette';
import { announce, el, iconSpan, toast } from './dom';
import { openQrModal } from './qr';
import { SceneView } from './scene-controller';

type QuizPhase = 'idle' | 'guessing' | 'revealed';

/**
 * 수업 모드(프로젝터): 큰 장면·이름·축 값, 프리셋 넘기기, 소리 듣기, QR 나누기, 질문 카드, 글자 크게,
 * 그리고 친구 기분 맞히기 놀이(임시 레시피를 쓰고 끝나면 원래 기분으로 돌아간다).
 */
export function renderClassroomView(root: HTMLElement, ctx: ViewContext): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();
  const audioSupported = engine.isSupported();

  // ── 상태 ──
  let quizPhase: QuizPhase = 'idle';
  let quizAnswerId: PresetId | null = null;
  let lastAnswerId: PresetId | null = null;
  let quizRecipe: MoodRecipe | null = null;
  let quizSeed = (store.state.recipe.seed + 137) & 0xffff;
  let questionIndex = -1;
  let bigText = false;
  const quizActive = (): boolean => quizPhase !== 'idle' && quizRecipe !== null;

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
    attrs: { id: 'classroom-scene', role: 'img', 'aria-label': sceneDescription(store.state.recipe, locale) },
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
    el('div', { class: 'classroom-tools' }, nextPresetBtn, qrBtn, questionBtn, bigBtn),
    questionEl,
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

  const stage = el('div', { class: 'classroom-stage' }, sceneCard, stageInfo);
  const view = el(
    'section',
    { class: 'view classroom-view' },
    head,
    el('p', { class: 'view-lead no-print', text: t('classroom.lead') }),
    stage,
    quizPanel,
  );
  root.replaceChildren(view);

  const sceneView = new SceneView(canvas, store.state.recipe, {
    getReducedMotion: () => store.state.reducedMotion,
    getQuality: () => store.state.settings.quality,
  });

  // ── 공통 동기화 ──
  const syncPlayButton = (): void => {
    const playing = store.state.playing;
    listenBtn.setAttribute('aria-pressed', String(playing));
    listenBtn.classList.toggle('btn-pulse', !playing && audioSupported);
    listenLabel.textContent = playing ? t('studio.listenOff') : t('studio.listenOn');
    listenIconHost.replaceChildren(iconSpan(playing ? 'stop' : 'play', 20));
    listenBtn.disabled = !audioSupported || quizActive();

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
      canvas.setAttribute('aria-label', sceneDescription(r, locale));
      sceneBadge.textContent = `${info.skyName} · ${weatherLabel(info.weather, locale)}`;
      sceneView.setRecipe(r);
    }
    const active = presetForRecipe(r);
    for (const [id, btn] of presetButtons) {
      btn.setAttribute('aria-pressed', String(id === active));
      btn.disabled = quizActive();
    }
    nextPresetBtn.disabled = quizActive();
    syncPlayButton();
  };

  // ── 프로젝터 동작 ──
  const toggleListen = async (): Promise<void> => {
    if (quizActive() || !audioSupported) return;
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
      if (quizActive()) return;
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
      questionIndex = (questionIndex + 1) % TEACHER_QUESTIONS.length;
      questionEl.hidden = false;
      questionEl.textContent = `${questionIndex + 1}/${TEACHER_QUESTIONS.length} · ${TEACHER_QUESTIONS[questionIndex]}`;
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
      canvas.setAttribute('aria-label', sceneDescription(quizRecipe, locale));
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

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.recipe !== prev.recipe && quizActive()) {
      // 놀이 중에는 무대 레시피를 바꾸지 않는다(끝나면 syncProjector가 복원).
      return;
    }
    if (s.playing !== prev.playing) syncPlayButton();
    if (s.reducedMotion !== prev.reducedMotion) sceneView.refresh();
    if (s.settings.quality !== prev.settings.quality) sceneView.refreshResolution();
    if (!quizActive() && (s.recipe !== prev.recipe || s.name !== prev.name)) syncProjector();
  });

  syncProjector();
  syncQuizUI();

  return () => {
    ac.abort();
    unsubscribe();
    sceneView.destroy();
  };
}

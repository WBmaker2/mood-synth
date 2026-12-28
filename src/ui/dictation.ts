import type { ViewContext } from '../app/context';
import { moodLine, moodName } from '../domain/name';
import { AXES, clampAxis } from '../domain/recipe';
import type { AxisKey, MoodRecipe } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisLabel } from '../i18n/labels';
import { renderScene } from '../visual/mood-scene';
import { announce, el, iconSpan, toast } from './dom';

export interface DictationResult {
  perAxis: Record<AxisKey, { guess: number; target: number; diff: number }>;
  averageGap: number;
}

/** 목표 레시피와 추측 레시피의 축별 차이와 평균 격차(점수·등급 없음). 순수 함수. */
export function dictationResult(target: MoodRecipe, guess: Record<AxisKey, number>): DictationResult {
  const perAxis = {} as DictationResult['perAxis'];
  let sum = 0;
  for (const axis of AXES) {
    const key = axis.key;
    const g = clampAxis(guess[key]);
    const tgt = clampAxis(target[key]);
    const diff = Math.abs(g - tgt);
    perAxis[key] = { guess: g, target: tgt, diff };
    sum += diff;
  }
  return { perAxis, averageGap: Math.round(sum / AXES.length) };
}

/** 무작위 목표 기분(각 축 15~85, 5 단위)을 만든다. */
export function randomDictationTarget(rng: () => number = Math.random): MoodRecipe {
  const pick = (): number => 15 + Math.round(rng() * 14) * 5;
  return {
    energy: pick(),
    temperature: pick(),
    brightness: pick(),
    weight: pick(),
    seed: Math.floor(rng() * 65536) & 0xffff,
  };
}

export interface DictationOptions {
  onActiveChange(active: boolean): void;
  isBlocked?: () => boolean;
}

/**
 * 무드 딕테이션: 들려주는 기분을 슬라이더로 재현하고 축별 차이를 확인한다.
 * 점수·등급 없이 "어느 축이 얼마나 달랐는지"만 보여 준다. store.recipe는 건드리지 않는다.
 */
export function createDictation(
  ctx: ViewContext,
  opts: DictationOptions,
): { element: HTMLElement; destroy(): void } {
  const { engine, store } = ctx;
  const locale = getLocale();
  const audioSupported = engine.isSupported();
  let target: MoodRecipe | null = null;
  let phase: 'idle' | 'listening' | 'revealed' = 'idle';
  let guess: Record<AxisKey, number> = { energy: 50, temperature: 50, brightness: 50, weight: 50 };

  const startBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'dictation-start' } },
    iconSpan('play', 16),
    el('span', { text: t('dictation.start') }),
  );
  const replayBtn = el(
    'button',
    { class: 'btn btn-soft', attrs: { type: 'button', id: 'dictation-replay', disabled: true } },
    iconSpan('radio', 16),
    el('span', { text: t('dictation.replay') }),
  );
  const checkBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'dictation-check', disabled: true } },
    iconSpan('check', 16),
    el('span', { text: t('dictation.check') }),
  );
  const finishBtn = el(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button', id: 'dictation-finish', hidden: true } },
    el('span', { text: t('classroom.quizFinish') }),
  );
  const statusEl = el('p', { class: 'dictation-status', attrs: { role: 'status', 'aria-live': 'polite' } });

  const sliderInputs = new Map<AxisKey, HTMLInputElement>();
  const sliderOuts = new Map<AxisKey, HTMLElement>();
  const slidersEl = el(
    'div',
    { class: 'dictation-sliders' },
    AXES.map((axis) => {
      const input = el('input', {
        class: 'slider',
        attrs: {
          type: 'range',
          id: `dict-${axis.key}`,
          min: 0,
          max: 100,
          step: 1,
          value: guess[axis.key],
          disabled: true,
          'aria-label': axisLabel(axis.key),
        },
      });
      input.style.setProperty('--val', `${guess[axis.key]}%`);
      input.addEventListener('input', () => {
        guess = { ...guess, [axis.key]: Number(input.value) };
        input.style.setProperty('--val', `${input.value}%`);
        const out = sliderOuts.get(axis.key);
        if (out) out.textContent = String(input.value);
      });
      const out = el('output', {
        class: 'slider-value',
        attrs: { for: `dict-${axis.key}`, 'aria-hidden': 'true' },
        text: String(guess[axis.key]),
      });
      sliderInputs.set(axis.key, input);
      sliderOuts.set(axis.key, out);
      return el(
        'div',
        { class: 'slider-row', dataset: { axis: axis.key } },
        el(
          'div',
          { class: 'slider-head' },
          el('label', {
            class: 'slider-label',
            attrs: { for: `dict-${axis.key}` },
            text: axisLabel(axis.key),
          }),
          out,
        ),
        input,
      );
    }),
  );

  const resultHost = el('div', {
    class: 'dictation-result',
    attrs: { id: 'dictation-result', hidden: true },
  });

  const setActive = (active: boolean): void => {
    opts.onActiveChange(active);
  };

  const stopAudio = (): void => {
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
    }
  };

  const syncButtons = (): void => {
    const idle = phase === 'idle';
    const listening = phase === 'listening';
    replayBtn.disabled = !listening || !audioSupported;
    checkBtn.disabled = !listening;
    finishBtn.hidden = idle;
    for (const input of sliderInputs.values()) input.disabled = idle;
    startBtn.classList.toggle('btn-pulse', idle);
    const startLabel = startBtn.querySelector('span:last-child');
    if (startLabel) startLabel.textContent = idle ? t('dictation.start') : t('dictation.next');
  };

  const playTarget = async (): Promise<void> => {
    if (!target || !audioSupported) {
      if (!audioSupported) toast(t('dictation.noAudio'));
      return;
    }
    engine.setRecipe(target);
    await engine.start();
    if (engine.isPlaying) store.setPlaying(true);
    else toast(t('studio.listenFailed'));
  };

  const startRound = (): void => {
    if (opts.isBlocked?.()) {
      toast(t('dictation.blocked'));
      return;
    }
    stopAudio();
    target = randomDictationTarget();
    phase = 'listening';
    guess = { energy: 50, temperature: 50, brightness: 50, weight: 50 };
    for (const axis of AXES) {
      const input = sliderInputs.get(axis.key)!;
      input.value = '50';
      input.style.setProperty('--val', '50%');
      sliderOuts.get(axis.key)!.textContent = '50';
    }
    resultHost.hidden = true;
    resultHost.replaceChildren();
    statusEl.textContent = t('dictation.started');
    setActive(true);
    syncButtons();
    announce(t('dictation.started'));
    void playTarget();
  };

  const reveal = (): void => {
    if (!target) return;
    stopAudio();
    phase = 'revealed';
    const result = dictationResult(target, guess);
    resultHost.replaceChildren();
    const canvas = el('canvas', {
      class: 'dictation-canvas',
      attrs: { width: 300, height: 170, 'aria-hidden': 'true' },
    });
    const cctx = canvas.getContext('2d');
    if (cctx) renderScene(cctx, target, 8.4, 'low', store.state.settings.sceneTheme);
    const rows = AXES.map((axis) => {
      const item = result.perAxis[axis.key];
      return el(
        'li',
        { class: 'dictation-row', dataset: { axis: axis.key } },
        el('span', { class: 'dictation-axis', text: axisLabel(axis.key) }),
        el('span', {
          class: 'dictation-values',
          text: t('dictation.axisCompare', { target: item.target, guess: item.guess }),
        }),
        el('span', { class: 'dictation-diff', text: t('dictation.diffValue', { diff: item.diff }) }),
      );
    });
    resultHost.append(
      el(
        'div',
        { class: 'dictation-reveal panel' },
        canvas,
        el(
          'div',
          { class: 'dictation-reveal-info' },
          el('p', { class: 'eyebrow eyebrow-muted', text: t('dictation.targetLabel') }),
          el('h3', { class: 'dictation-target-name', text: moodName(target, locale) }),
          el('p', { class: 'field-hint', text: moodLine(target, locale) }),
          el('ul', { class: 'dictation-list' }, rows),
          el('p', { class: 'dictation-gap', text: t('dictation.averageGap', { gap: result.averageGap }) }),
          el('p', { class: 'field-hint', text: t('dictation.noScore') }),
        ),
      ),
    );
    resultHost.hidden = false;
    statusEl.textContent = t('dictation.revealed', { name: moodName(target, locale) });
    announce(t('dictation.revealAnnounce', { gap: result.averageGap }));
    syncButtons();
  };

  const finish = (): void => {
    stopAudio();
    phase = 'idle';
    target = null;
    resultHost.hidden = true;
    statusEl.textContent = '';
    setActive(false);
    syncButtons();
    announce(t('dictation.finished'));
  };

  startBtn.addEventListener('click', startRound);
  replayBtn.addEventListener('click', () => {
    if (phase !== 'listening' || !target) return;
    void (async () => {
      if (store.state.playing) {
        engine.stop();
        store.setPlaying(false);
      }
      await playTarget();
    })();
  });
  checkBtn.addEventListener('click', reveal);
  finishBtn.addEventListener('click', finish);

  const element = el(
    'section',
    { class: 'classroom-dictation panel', attrs: { 'aria-labelledby': 'dictation-title' } },
    el(
      'div',
      { class: 'quiz-head' },
      el('h2', { class: 'settings-title', attrs: { id: 'dictation-title' }, text: t('dictation.title') }),
      startBtn,
    ),
    el('p', { class: 'field-hint', text: t('dictation.lead') }),
    statusEl,
    slidersEl,
    el('div', { class: 'dictation-actions' }, replayBtn, checkBtn, finishBtn),
    resultHost,
  );
  syncButtons();

  return {
    element,
    destroy(): void {
      stopAudio();
      if (phase !== 'idle') setActive(false);
    },
  };
}

import type { AppStore } from '../app/store';
import type { AxisKey, MoodRecipe } from '../domain/types';
import { axisHigh, axisLabel, axisLow, describeAxisText } from '../i18n/labels';
import { el } from './dom';

export type AxisValues = Record<AxisKey, number>;
export type AxisPatch = Partial<AxisValues>;

export const AXIS_KEYS: readonly AxisKey[] = ['energy', 'temperature', 'brightness', 'weight'];

export const SLIDER_IDS: Record<AxisKey, string> = {
  energy: 'axis-energy',
  temperature: 'axis-temperature',
  brightness: 'axis-brightness',
  weight: 'axis-weight',
};

export interface SlidersHandle {
  root: HTMLElement;
  sync(recipe: MoodRecipe): void;
}

/**
 * 네이티브 `<input type="range">` 슬라이더 4개.
 * 키보드(화살표·PageUp/Down·Home/End)와 스크린리더를 그대로 지원한다.
 */
export function createSliders(store: AppStore): SlidersHandle {
  const root = el('div', { class: 'sliders' });
  const entries: Array<{
    axis: AxisKey;
    input: HTMLInputElement;
    output: HTMLElement;
    row: HTMLElement;
  }> = [];

  for (const axisKey of AXIS_KEYS) {
    const id = SLIDER_IDS[axisKey];
    const initial = store.state.recipe[axisKey];
    const input = el('input', {
      class: 'slider',
      attrs: {
        type: 'range',
        id,
        min: 0,
        max: 100,
        step: 1,
        value: initial,
        'aria-valuetext': describeAxisText(axisKey, initial),
      },
      on: {
        input: () => {
          store.setAxis(axisKey, Number(input.value));
        },
      },
    });
    input.style.setProperty('--val', `${initial}%`);
    const output = el('output', {
      class: 'slider-value',
      attrs: { for: id, 'aria-hidden': 'true' },
      text: String(initial),
    });
    const row = el(
      'div',
      { class: 'slider-row', dataset: { axis: axisKey } },
      el(
        'div',
        { class: 'slider-head' },
        el('label', { class: 'slider-label', attrs: { for: id }, text: axisLabel(axisKey) }),
        output,
      ),
      el(
        'div',
        { class: 'slider-line' },
        el('span', {
          class: 'slider-end slider-end-low',
          attrs: { 'aria-hidden': 'true' },
          text: axisLow(axisKey),
        }),
        input,
        el('span', {
          class: 'slider-end slider-end-high',
          attrs: { 'aria-hidden': 'true' },
          text: axisHigh(axisKey),
        }),
      ),
    );
    root.appendChild(row);
    entries.push({ axis: axisKey, input, output, row });
  }

  const sync = (recipe: MoodRecipe): void => {
    for (const entry of entries) {
      const value = recipe[entry.axis];
      if (entry.input.value !== String(value)) entry.input.value = String(value);
      entry.input.setAttribute('aria-valuetext', describeAxisText(entry.axis, value));
      entry.input.style.setProperty('--val', `${value}%`);
      entry.row.style.setProperty('--val', `${value}%`);
      entry.output.textContent = String(value);
    }
  };

  return { root, sync };
}

/** 프리셋 선택 시 슬라이더 값을 부드럽게 이동시킨다. 반환된 함수를 부르면 취소. */
export function animateAxisValues(
  from: AxisValues,
  to: AxisValues,
  ms: number,
  onFrame: (values: AxisValues) => void,
): () => void {
  if (ms <= 0) {
    onFrame({ ...to });
    return () => undefined;
  }
  let raf = 0;
  let cancelled = false;
  const startAt = performance.now();
  const keys = AXIS_KEYS;

  const step = (now: number) => {
    if (cancelled) return;
    const p = Math.min(1, (now - startAt) / ms);
    const eased = 1 - Math.pow(1 - p, 3);
    const values = {} as AxisValues;
    for (const key of keys) {
      values[key] = Math.round(from[key] + (to[key] - from[key]) * eased);
    }
    onFrame(values);
    if (p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
  };
}

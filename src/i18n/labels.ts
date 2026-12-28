import type { BreathPatternId } from '../domain/breathing';
import { clampAxis } from '../domain/recipe';
import type { AxisKey, InstrumentId, PresetId } from '../domain/types';
import { t, type MessageKey } from './index';

const AXIS_LABEL_KEYS: Record<AxisKey, MessageKey> = {
  energy: 'axis.energy',
  temperature: 'axis.temperature',
  brightness: 'axis.brightness',
  weight: 'axis.weight',
};

export function axisLabel(key: AxisKey): string {
  return t(AXIS_LABEL_KEYS[key]);
}

export function axisLow(key: AxisKey): string {
  return t(`axis.${key}.low` as MessageKey);
}

export function axisHigh(key: AxisKey): string {
  return t(`axis.${key}.high` as MessageKey);
}

/** 슬라이더 aria-valuetext: "에너지 30, 차분함 쪽" (로케일별). */
export function describeAxisText(axis: AxisKey, value: number): string {
  const label = axisLabel(axis);
  const v = clampAxis(value);
  let side: string;
  if (v < 34) side = t('axis.sideLow', { end: axisLow(axis) });
  else if (v > 66) side = t('axis.sideHigh', { end: axisHigh(axis) });
  else side = t('axis.middle');
  return t('axis.valueText', { label, value: v, side });
}

export function presetLabel(id: PresetId): string {
  return t(`preset.${id}` as MessageKey);
}

export function instrumentLabel(id: InstrumentId): string {
  return t(`instrument.${id}` as MessageKey);
}

export function instrumentHint(id: InstrumentId): string {
  return t(`instrument.${id}.hint` as MessageKey);
}

export function breathPatternShort(id: BreathPatternId): string {
  if (id === 'box') return t('breath.pBoxShort');
  if (id === 'long-exhale') return t('breath.pLongShort');
  if (id === 'custom') return t('breath.pCustomShort');
  return t('breath.p46Short');
}

export function breathPatternLabel(id: BreathPatternId): string {
  if (id === 'box') return t('breath.pBox');
  if (id === 'long-exhale') return t('breath.pLong');
  if (id === 'custom') return t('breath.pCustom');
  return t('breath.p46');
}

/** "에너지 30 · 온도 20 · 밝기 35 · 무게 70" (로케일별) */
export function axisInlineSummary(values: Record<AxisKey, number>): string {
  return (['energy', 'temperature', 'brightness', 'weight'] as const)
    .map((key) => `${axisLabel(key)} ${values[key]}`)
    .join(' · ');
}

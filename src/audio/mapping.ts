import { clampAxis } from '../domain/recipe';
import type { KeyId, MoodRecipe } from '../domain/types';
import { droneMidi, keyForTemperature, noteFreq } from './scales';

export interface AudioParams {
  bpm: number;
  key: KeyId;
  cutoffHz: number;
  droneGain: number;
  noiseGain: number;
  reverbWet: number;
  noteDensity: number;
  melodyRegister: number;
  droneHz: number;
  noiseBandHz: number;
  highBellGain: number;
  padLfoHz: number;
  padTension: number;
  energy: number; // 0~1 정규화
  temperature: number;
  brightness: number;
  weight: number;
}

function round(value: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

/** 축 4개 → 오디오 파라미터(순수 함수). */
export function deriveAudioParams(recipe: MoodRecipe): AudioParams {
  const e = clampAxis(recipe.energy) / 100;
  const t = clampAxis(recipe.temperature) / 100;
  const b = clampAxis(recipe.brightness) / 100;
  const w = clampAxis(recipe.weight) / 100;
  const key = keyForTemperature(clampAxis(recipe.temperature));

  return {
    bpm: round(50 + 28 * e, 1),
    key,
    cutoffHz: Math.round(500 * Math.pow(12, b)), // 500 → 6000Hz
    droneGain: w <= 0.5 ? 0 : round(((w - 0.5) / 0.5) * 0.22, 4),
    noiseGain: round(0.02 + 0.1 * w + 0.03 * (1 - b), 4),
    reverbWet: round(0.15 + 0.25 * w, 4),
    noteDensity: round(0.25 + 0.5 * e, 3),
    melodyRegister: b < 0.5 ? 0 : 12,
    droneHz: noteFreq(droneMidi(key)),
    noiseBandHz: Math.round(420 * Math.pow(6, b)), // 420 → 2520Hz
    highBellGain: round(0.015 + 0.045 * b, 4),
    padLfoHz: round(0.08 + 0.27 * e, 3),
    padTension: t < 0.5 ? 10 : 14, // 단7도 / 9도
    energy: e,
    temperature: t,
    brightness: b,
    weight: w,
  };
}

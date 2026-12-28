import { clampAxis } from '../domain/recipe';
import type { KeyId, MoodRecipe, WeatherKind } from '../domain/types';
import { weatherOf } from '../domain/weather';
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
  // v1.1: 날씨 공기층(비·눈·바람 질감)
  weather: WeatherKind;
  airGain: number;
  airBandHz: number;
  airQ: number;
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
  const weather = weatherOf(recipe);

  let airGain: number;
  let airBandHz: number;
  let airQ: number;
  if (weather === 'rain') {
    const wNorm = Math.min(1, Math.max(0, (w - 0.5) / 0.5));
    airGain = round(0.015 + 0.05 * wNorm, 4);
    airBandHz = Math.round(2000 + 900 * b);
    airQ = 1.6;
  } else if (weather === 'snow') {
    const wNorm = Math.min(1, Math.max(0, (w - 0.5) / 0.5));
    airGain = round(0.012 + 0.033 * wNorm, 4);
    airBandHz = 620;
    airQ = 0.9;
  } else {
    airGain = round(0.012 + 0.03 * (1 - b) + 0.01 * e, 4);
    airBandHz = Math.round(520 + 450 * b);
    airQ = 0.6;
  }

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
    weather,
    airGain,
    airBandHz,
    airQ,
  };
}

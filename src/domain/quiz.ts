import { PRESETS } from './recipe';
import type { PresetId } from './types';

export interface QuizOption {
  id: PresetId;
  name: string;
}

export const QUIZ_OPTIONS: readonly QuizOption[] = PRESETS.map((preset) => ({
  id: preset.id,
  name: preset.name,
}));

/** 정답 프리셋을 고른다. 직전 정답이 있으면 되도록 다른 것을 골라 연속 반복을 피한다. */
export function pickQuizAnswer(previous: PresetId | null, rng: () => number): PresetId {
  const all = PRESETS.map((preset) => preset.id);
  const pool = previous ? all.filter((id) => id !== previous) : all;
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[index]!;
}

export function isQuizCorrect(guess: PresetId, answer: PresetId): boolean {
  return guess === answer;
}

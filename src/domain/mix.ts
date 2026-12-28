import { clampAxis, clampSeed, normalizeRecipe } from './recipe';
import { hashSeed } from './rng';
import type { MoodRecipe } from './types';

export type MixMode = 'average' | 'a' | 'b';

/**
 * 두 기분 레시피를 합친다.
 * - average: 축별 평균(반올림), 시드는 두 시드를 섞어 새로 만든다.
 * - a / b: 한쪽 레시피를 그대로 쓴다.
 */
export function mixRecipes(a: MoodRecipe, b: MoodRecipe, mode: MixMode): MoodRecipe {
  if (mode === 'a') return normalizeRecipe(a);
  if (mode === 'b') return normalizeRecipe(b);
  const avg = (x: number, y: number): number => Math.round((clampAxis(x) + clampAxis(y)) / 2);
  return {
    energy: avg(a.energy, b.energy),
    temperature: avg(a.temperature, b.temperature),
    brightness: avg(a.brightness, b.brightness),
    weight: avg(a.weight, b.weight),
    seed: hashSeed(clampSeed(a.seed), clampSeed(b.seed), 'mix') % 65536,
  };
}

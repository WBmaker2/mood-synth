import { clampAxis } from './recipe';
import type { MoodRecipe, SavedMood } from './types';

/** 4축 절대차 합(시드 제외). 작을수록 비슷한 기분이다. */
export function recipeDistance(a: MoodRecipe, b: MoodRecipe): number {
  return (
    Math.abs(clampAxis(a.energy) - clampAxis(b.energy)) +
    Math.abs(clampAxis(a.temperature) - clampAxis(b.temperature)) +
    Math.abs(clampAxis(a.brightness) - clampAxis(b.brightness)) +
    Math.abs(clampAxis(a.weight) - clampAxis(b.weight))
  );
}

/** 저장한 기분 중 대상 기분과 가장 가까운 하나(동률이면 더 최근). 점수·등급은 없다. */
export function closestSaved(recipe: MoodRecipe, saved: readonly SavedMood[]): SavedMood | null {
  let best: SavedMood | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const mood of saved) {
    const dist = recipeDistance(recipe, mood.recipe);
    if (dist < bestDist || (dist === bestDist && best && mood.createdAt > best.createdAt)) {
      best = mood;
      bestDist = dist;
    }
  }
  return best;
}

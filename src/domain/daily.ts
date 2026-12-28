import { roundShareValue } from './recipe';
import { hashSeed, mulberry32 } from './rng';
import type { MoodRecipe } from './types';

/** 로컬 날짜 키 YYYY-MM-DD. */
export function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 날짜 문자열로 결정되는 "오늘의 무드" 레시피. 같은 날에는 모든 기기가 같은 기분을 얻는다.
 * 축은 5 단위·15~85 범위로 완만하게 흩어지고, 시드도 날짜에서 나온다.
 */
export function dailyRecipe(dateKey: string): MoodRecipe {
  const rng = mulberry32(hashSeed(dateKey, 'daily-mood'));
  const axis = (): number => roundShareValue(15 + rng() * 70);
  return {
    energy: axis(),
    temperature: axis(),
    brightness: axis(),
    weight: axis(),
    seed: hashSeed(dateKey, 'daily-seed') & 0xffff,
  };
}

import { clampAxis } from './recipe';
import type { WeatherKind } from './types';

export interface WeatherInput {
  temperature: number;
  brightness: number;
  weight: number;
}

/**
 * 무게·온도·밝기 조건으로 날씨 종류를 정한다.
 * 무게 50 이상이면 강수: 온도 15 미만은 눈, 그 외는 비. 무게 50 미만이면 밝기 35 미만은 구름, 그 외는 맑음.
 */
export function weatherOf(recipe: WeatherInput): WeatherKind {
  const t = clampAxis(recipe.temperature, 0) / 100;
  const b = clampAxis(recipe.brightness, 0) / 100;
  const w = clampAxis(recipe.weight, 0) / 100;
  if (w >= 0.5) return t < 0.15 ? 'snow' : 'rain';
  return b < 0.35 ? 'cloudy' : 'clear';
}

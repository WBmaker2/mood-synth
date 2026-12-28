import { clampAxis, clampSeed } from './recipe';
import { hashSeed, mulberry32 } from './rng';
import type { MoodRecipe } from './types';

export interface RadioAxisMotion {
  period: number; // 초
  amplitude: number; // 0~100 스케일 진폭
  phase: number; // 라디안
}

export interface RadioMotion {
  energy: RadioAxisMotion;
  temperature: RadioAxisMotion;
  brightness: RadioAxisMotion;
  weight: RadioAxisMotion;
}

/** 시드로 결정되는 축별 느린 진동(주기 100~240초, 진폭 8~16). */
export function radioMotion(seed: number): RadioMotion {
  const rng = mulberry32(hashSeed(clampSeed(seed), 'radio-motion'));
  const axis = (minPeriod: number, maxPeriod: number): RadioAxisMotion => ({
    period: minPeriod + rng() * (maxPeriod - minPeriod),
    amplitude: 8 + rng() * 8,
    phase: rng() * Math.PI * 2,
  });
  return {
    energy: axis(100, 160),
    temperature: axis(150, 240),
    brightness: axis(120, 200),
    weight: axis(170, 240),
  };
}

function wobble(motion: RadioAxisMotion, t: number): number {
  const main = Math.sin((2 * Math.PI * t) / motion.period + motion.phase) * motion.amplitude;
  const sub =
    Math.sin((2 * Math.PI * t) / (motion.period * 0.47) + motion.phase * 1.7) * motion.amplitude * 0.35;
  return main + sub;
}

/**
 * 기분 라디오: 출발 레시피를 중심으로 축 네 개가 아주 천천히 움직이는 레시피(순수 함수).
 * 같은 (base, elapsedSec, seed)에는 항상 같은 결과를 돌려준다.
 */
export function radioRecipeAt(base: MoodRecipe, elapsedSec: number, seed = base.seed): MoodRecipe {
  const motion = radioMotion(seed);
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  return {
    energy: clampAxis(Math.round(clampAxis(base.energy) + wobble(motion.energy, t)), base.energy),
    temperature: clampAxis(
      Math.round(clampAxis(base.temperature) + wobble(motion.temperature, t)),
      base.temperature,
    ),
    brightness: clampAxis(
      Math.round(clampAxis(base.brightness) + wobble(motion.brightness, t)),
      base.brightness,
    ),
    weight: clampAxis(Math.round(clampAxis(base.weight) + wobble(motion.weight, t)), base.weight),
    seed: clampSeed(base.seed),
  };
}

/** 라디오 길이 선택지(초). 0 = 계속(타이머 없음). */
export const RADIO_DURATIONS: readonly number[] = [0, 300, 600, 1200];

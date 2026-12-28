import { moodName } from '../domain/name';
import { clampAxis } from '../domain/recipe';
import type { MoodRecipe, WeatherKind } from '../domain/types';

export type Rgb = [number, number, number];

export interface SceneColors {
  top: string;
  bottom: string;
  accent: string;
  fogAlpha: number;
}

export interface SceneRgb extends SceneColors {
  topRgb: Rgb;
  bottomRgb: Rgb;
  accentRgb: Rgb;
  skyName: string;
  weather: WeatherKind;
}

const COLD_DARK = { top: '#0a1230', bottom: '#12314a', accent: '#7fd3e6' };
const COLD_BRIGHT = { top: '#2a7f9e', bottom: '#9fd9e0', accent: '#f2fbff' };
const WARM_DARK = { top: '#231331', bottom: '#5a2a3a', accent: '#ffb37a' };
const WARM_BRIGHT = { top: '#ff9a6b', bottom: '#ffd9a0', accent: '#fff3c4' };

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(rgb: Rgb): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** `rgba(r, g, b, a)` 문자열. 캔버스·CSS 공용. */
export function rgba(rgb: Rgb, alpha: number): string {
  const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0));
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${Math.round(a * 1000) / 1000})`;
}

/** 밝기(0~255 가중) — 테스트·정렬에 사용. */
export function luminance(rgb: Rgb): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function axes(recipe: Pick<MoodRecipe, 'temperature' | 'brightness' | 'weight'>): {
  t: number;
  b: number;
  w: number;
} {
  return {
    t: clampAxis(recipe.temperature) / 100,
    b: clampAxis(recipe.brightness) / 100,
    w: clampAxis(recipe.weight) / 100,
  };
}

/** 무게·밝기·온도 조건으로 날씨 종류를 정한다. */
export function weatherOf(recipe: Pick<MoodRecipe, 'temperature' | 'brightness' | 'weight'>): WeatherKind {
  const { t, b, w } = axes(recipe);
  if (w >= 0.5) return t < 0.15 ? 'snow' : 'rain';
  return b < 0.35 ? 'cloudy' : 'clear';
}

/** 슬라이더 축 → 장면 색. 차가움(청록·남색) ↔ 따뜻함(주황·복숭아), 어두움 ↔ 환함. */
export function sceneColors(recipe: Pick<MoodRecipe, 'temperature' | 'brightness' | 'weight'> | MoodRecipe): SceneColors {
  const { t, b, w } = axes(recipe);
  const cold = {
    top: mixRgb(hexToRgb(COLD_DARK.top), hexToRgb(COLD_BRIGHT.top), b),
    bottom: mixRgb(hexToRgb(COLD_DARK.bottom), hexToRgb(COLD_BRIGHT.bottom), b),
    accent: mixRgb(hexToRgb(COLD_DARK.accent), hexToRgb(COLD_BRIGHT.accent), b),
  };
  const warm = {
    top: mixRgb(hexToRgb(WARM_DARK.top), hexToRgb(WARM_BRIGHT.top), b),
    bottom: mixRgb(hexToRgb(WARM_DARK.bottom), hexToRgb(WARM_BRIGHT.bottom), b),
    accent: mixRgb(hexToRgb(WARM_DARK.accent), hexToRgb(WARM_BRIGHT.accent), b),
  };
  return {
    top: rgbToHex(mixRgb(cold.top, warm.top, t)),
    bottom: rgbToHex(mixRgb(cold.bottom, warm.bottom, t)),
    accent: rgbToHex(mixRgb(cold.accent, warm.accent, t)),
    fogAlpha: round3(0.08 + 0.35 * w + 0.1 * (1 - b)),
  };
}

export function sceneRgb(recipe: MoodRecipe): SceneRgb {
  const colors = sceneColors(recipe);
  const { t, b } = axes(recipe);
  const skyName = t < 0.5 ? (b < 0.5 ? '남색' : '청록') : b < 0.5 ? '보랏빛' : '복숭아빛';
  const weather = weatherOf(recipe);
  return {
    ...colors,
    topRgb: hexToRgb(colors.top),
    bottomRgb: hexToRgb(colors.bottom),
    accentRgb: hexToRgb(colors.accent),
    skyName,
    weather,
  };
}

const WEATHER_LABEL: Record<WeatherKind, string> = {
  rain: '비',
  snow: '눈',
  cloudy: '구름',
  clear: '맑음',
};

export function weatherLabel(weather: WeatherKind): string {
  return WEATHER_LABEL[weather];
}

/** 스크린리더·카드용 장면 설명: "남색 하늘, 비, 축축한 새벽" */
export function sceneDescription(recipe: MoodRecipe): string {
  const info = sceneRgb(recipe);
  return `${info.skyName} 하늘, ${WEATHER_LABEL[info.weather]}, ${moodName(recipe)}`;
}

/** CSS 그라데이션 문자열(썸네일 공용). */
export function sceneGradient(recipe: MoodRecipe): string {
  const c = sceneColors(recipe);
  return `linear-gradient(158deg, ${c.top} 0%, ${c.bottom} 100%)`;
}

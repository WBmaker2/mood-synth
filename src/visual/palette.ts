import { moodName } from '../domain/name';
import { clampAxis } from '../domain/recipe';
import type { Locale, MoodRecipe, SceneTheme, WeatherKind } from '../domain/types';
import { weatherOf } from '../domain/weather';

export { weatherOf };

const THEME_LABELS: Record<Locale, Record<SceneTheme, string>> = {
  ko: { hill: '언덕', sea: '바다', forest: '숲', city: '도시 밤' },
  en: { hill: 'Hill', sea: 'Sea', forest: 'Forest', city: 'City night' },
  ja: { hill: '丘', sea: '海', forest: '森', city: '街の夜' },
};

export function themeLabel(theme: SceneTheme, locale: Locale = 'ko'): string {
  return (THEME_LABELS[locale] ?? THEME_LABELS.ko)[theme] ?? theme;
}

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

/** 슬라이더 축 → 장면 색. 차가움(청록·남색) ↔ 따뜻함(주황·복숭아), 어두움 ↔ 환함. */
export function sceneColors(
  recipe: Pick<MoodRecipe, 'temperature' | 'brightness' | 'weight'> | MoodRecipe,
): SceneColors {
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

const SKY_NAMES: Record<Locale, { navy: string; teal: string; violet: string; peach: string }> = {
  ko: { navy: '남색', teal: '청록', violet: '보랏빛', peach: '복숭아빛' },
  en: { navy: 'Navy', teal: 'Teal', violet: 'Violet', peach: 'Peach' },
  ja: { navy: '紺色', teal: '青緑', violet: '紫がかった', peach: '桃色' },
};

const WEATHER_LABELS: Record<Locale, Record<WeatherKind, string>> = {
  ko: { rain: '비', snow: '눈', cloudy: '구름', clear: '맑음' },
  en: { rain: 'Rain', snow: 'Snow', cloudy: 'Cloudy', clear: 'Clear' },
  ja: { rain: '雨', snow: '雪', cloudy: 'くもり', clear: '晴れ' },
};

export function sceneRgb(recipe: MoodRecipe, locale: Locale = 'ko'): SceneRgb {
  const colors = sceneColors(recipe);
  const { t, b } = axes(recipe);
  const names = SKY_NAMES[locale] ?? SKY_NAMES.ko;
  const skyName = t < 0.5 ? (b < 0.5 ? names.navy : names.teal) : b < 0.5 ? names.violet : names.peach;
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

export function weatherLabel(weather: WeatherKind, locale: Locale = 'ko'): string {
  return (WEATHER_LABELS[locale] ?? WEATHER_LABELS.ko)[weather];
}

/**
 * 스크린리더·카드용 장면 설명: "남색 하늘, 비, 축축한 새벽" (로케일별 문형).
 * 기본 언덕 테마는 기존 문형을 유지하고, 다른 장소 테마는 장소 이름을 앞에 붙인다.
 */
export function sceneDescription(
  recipe: MoodRecipe,
  locale: Locale = 'ko',
  theme: SceneTheme = 'hill',
): string {
  const info = sceneRgb(recipe, locale);
  const weather = weatherLabel(info.weather, locale);
  const name = moodName(recipe, locale);
  const base =
    locale === 'en'
      ? `${info.skyName} sky, ${weather.toLowerCase()}, ${name}`
      : locale === 'ja'
        ? `${info.skyName}の空、${weather}、${name}`
        : `${info.skyName} 하늘, ${weather}, ${name}`;
  if (theme === 'hill') return base;
  const place = themeLabel(theme, locale);
  if (locale === 'en') return `${place} · ${base}`;
  if (locale === 'ja') return `${place}の${base}`;
  return `${place} · ${base}`;
}

/** CSS 그라데이션 문자열(썸네일 공용). */
export function sceneGradient(recipe: MoodRecipe): string {
  const c = sceneColors(recipe);
  return `linear-gradient(158deg, ${c.top} 0%, ${c.bottom} 100%)`;
}

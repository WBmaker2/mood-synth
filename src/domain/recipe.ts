import { randomSeed } from './rng';
import type { AxisKey, MoodRecipe, Preset, PresetId, SavedMood } from './types';

export const MAX_SAVED = 30;
export const MAX_NAME = 20;
export const MAX_NOTE = 200;
export const MAX_USER_PRESETS = 8;

export interface AxisDef {
  key: AxisKey;
  label: string;
  low: string;
  high: string;
}

export const AXES: readonly AxisDef[] = [
  { key: 'energy', label: '에너지', low: '차분함', high: '활발함' },
  { key: 'temperature', label: '온도', low: '차가움', high: '따뜻함' },
  { key: 'brightness', label: '밝기', low: '어두움', high: '환함' },
  { key: 'weight', label: '무게', low: '가벼움', high: '묵직함' },
];

export const DEFAULT_RECIPE: MoodRecipe = {
  energy: 30,
  temperature: 30,
  brightness: 40,
  weight: 50,
  seed: 0,
};

export const PRESETS: readonly Preset[] = [
  {
    id: 'quiet-dawn',
    name: '고요한 새벽',
    recipe: { energy: 18, temperature: 22, brightness: 32, weight: 38 },
  },
  {
    id: 'sunny-afternoon',
    name: '햇살 오후',
    recipe: { energy: 62, temperature: 78, brightness: 82, weight: 30 },
  },
  {
    id: 'rainy-alley',
    name: '비 오는 골목',
    recipe: { energy: 30, temperature: 30, brightness: 28, weight: 72 },
  },
  {
    id: 'starry-night',
    name: '별 보는 밤',
    recipe: { energy: 22, temperature: 18, brightness: 14, weight: 40 },
  },
];

/** 0~100 정수로 클램프. 숫자가 아니거나 NaN이면 fallback. */
export function clampAxis(value: unknown, fallback = 50): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return Math.round(fallback);
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** 0~65535 정수로 클램프. 숫자가 아니면 fallback. */
export function clampSeed(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return Math.round(fallback);
  return Math.min(65535, Math.max(0, Math.round(value)));
}

export function normalizeRecipe(raw: unknown, fallback: MoodRecipe = DEFAULT_RECIPE): MoodRecipe {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    energy: clampAxis(src.energy, fallback.energy),
    temperature: clampAxis(src.temperature, fallback.temperature),
    brightness: clampAxis(src.brightness, fallback.brightness),
    weight: clampAxis(src.weight, fallback.weight),
    seed: clampSeed(src.seed, fallback.seed),
  };
}

/** 공유 코드용 5 단위 반올림(0~100). */
export function roundShareValue(value: number): number {
  const safe = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  return Math.min(100, Math.round(safe / 5) * 5);
}

/** 4구간: 0~24 / 25~49 / 50~74 / 75~100 */
export function axisBand(value: number): 0 | 1 | 2 | 3 {
  const v = clampAxis(value);
  if (v < 25) return 0;
  if (v < 50) return 1;
  if (v < 75) return 2;
  return 3;
}

export function axisSideText(axis: AxisKey, value: number): string {
  const def = AXES.find((a) => a.key === axis) ?? AXES[0]!;
  const v = clampAxis(value);
  if (v < 34) return `${def.low} 쪽`;
  if (v > 66) return `${def.high} 쪽`;
  return '중간';
}

export function describeAxis(axis: AxisKey, value: number): string {
  const def = AXES.find((a) => a.key === axis) ?? AXES[0]!;
  const v = clampAxis(value);
  return `${def.label} ${v}, ${axisSideText(axis, v)}`;
}

export function presetForRecipe(recipe: MoodRecipe): PresetId | null {
  for (const preset of PRESETS) {
    if (
      preset.recipe.energy === recipe.energy &&
      preset.recipe.temperature === recipe.temperature &&
      preset.recipe.brightness === recipe.brightness &&
      preset.recipe.weight === recipe.weight
    ) {
      return preset.id;
    }
  }
  return null;
}

export function defaultRecipe(): MoodRecipe {
  return { ...DEFAULT_RECIPE, seed: randomSeed() };
}

/** 저장 목록에 추가. 30개를 넘으면 가장 오래된 항목을 빼고 돌려준다. */
export function addSavedMood(
  list: readonly SavedMood[],
  mood: SavedMood,
): { list: SavedMood[]; evicted: SavedMood | null } {
  const next = [...list, mood];
  let evicted: SavedMood | null = null;
  if (next.length > MAX_SAVED) {
    let oldestIndex = 0;
    for (let i = 1; i < next.length; i += 1) {
      if (next[i]!.createdAt < next[oldestIndex]!.createdAt) oldestIndex = i;
    }
    evicted = next.splice(oldestIndex, 1)[0] ?? null;
  }
  return { list: next, evicted };
}

export function recipeEquals(a: MoodRecipe, b: MoodRecipe): boolean {
  return (
    a.energy === b.energy &&
    a.temperature === b.temperature &&
    a.brightness === b.brightness &&
    a.weight === b.weight &&
    a.seed === b.seed
  );
}

export function makeId(prefix = 'mood'): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

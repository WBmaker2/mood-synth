import { describe, expect, it } from 'vitest';
import {
  AXES,
  DEFAULT_RECIPE,
  MAX_SAVED,
  PRESETS,
  addSavedMood,
  axisBand,
  axisSideText,
  clampAxis,
  clampSeed,
  defaultRecipe,
  describeAxis,
  normalizeRecipe,
  presetForRecipe,
  roundShareValue,
} from '../../src/domain/recipe';
import type { MoodRecipe, SavedMood } from '../../src/domain/types';

function saved(id: string, createdAt: number): SavedMood {
  return {
    id,
    createdAt,
    recipe: { energy: 10, temperature: 20, brightness: 30, weight: 40, seed: 1 },
    name: '테스트',
    note: '',
  };
}

describe('레시피 규칙', () => {
  it('clampAxis는 음수·101·NaN·소수를 다룬다', () => {
    expect(clampAxis(-5)).toBe(0);
    expect(clampAxis(101)).toBe(100);
    expect(clampAxis(NaN)).toBe(50);
    expect(clampAxis(undefined)).toBe(50);
    expect(clampAxis(42.6)).toBe(43);
    expect(clampAxis(42.4, 10)).toBe(42);
    expect(clampAxis('50')).toBe(50);
  });

  it('clampSeed는 0~65535 정수로 제한한다', () => {
    expect(clampSeed(-1)).toBe(0);
    expect(clampSeed(70000)).toBe(65535);
    expect(clampSeed(123.6)).toBe(124);
    expect(clampSeed(NaN)).toBe(0);
    expect(clampSeed('x', 9)).toBe(9);
  });

  it('normalizeRecipe는 빠진 값과 범위 밖 값을 보정한다', () => {
    const recipe = normalizeRecipe({ energy: 150, temperature: -20, brightness: 60, seed: 99999 });
    expect(recipe.energy).toBe(100);
    expect(recipe.temperature).toBe(0);
    expect(recipe.brightness).toBe(60);
    expect(recipe.weight).toBe(DEFAULT_RECIPE.weight);
    expect(recipe.seed).toBe(65535);
    expect(normalizeRecipe(null)).toEqual(DEFAULT_RECIPE);
    expect(normalizeRecipe('nope')).toEqual(DEFAULT_RECIPE);
  });

  it('기본 레시피와 defaultRecipe는 유효한 범위다', () => {
    for (const axis of AXES) {
      expect(DEFAULT_RECIPE[axis.key]).toBeGreaterThanOrEqual(0);
      expect(DEFAULT_RECIPE[axis.key]).toBeLessThanOrEqual(100);
    }
    const recipe = defaultRecipe();
    expect(Number.isInteger(recipe.seed)).toBe(true);
    expect(recipe.seed).toBeGreaterThanOrEqual(0);
    expect(recipe.seed).toBeLessThanOrEqual(65535);
    expect({ ...recipe, seed: 0 }).toEqual(DEFAULT_RECIPE);
  });

  it('프리셋 4종은 서로 다르고 축이 모두 유효하다', () => {
    expect(PRESETS).toHaveLength(4);
    expect(PRESETS.map((p) => p.name)).toEqual(['고요한 새벽', '햇살 오후', '비 오는 골목', '별 보는 밤']);
    const seen = new Set<string>();
    for (const preset of PRESETS) {
      for (const axis of AXES) {
        const value = preset.recipe[axis.key];
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
      seen.add(JSON.stringify(preset.recipe));
      expect(presetForRecipe({ ...preset.recipe, seed: 123 })).toBe(preset.id);
    }
    expect(seen.size).toBe(4);
    expect(presetForRecipe({ energy: 1, temperature: 2, brightness: 3, weight: 4, seed: 0 })).toBeNull();
  });

  it('roundShareValue는 5 단위로 반올림한다', () => {
    expect(roundShareValue(63)).toBe(65);
    expect(roundShareValue(62)).toBe(60);
    expect(roundShareValue(0)).toBe(0);
    expect(roundShareValue(100)).toBe(100);
    expect(roundShareValue(102)).toBe(100);
    expect(roundShareValue(-3)).toBe(0);
    expect(roundShareValue(NaN)).toBe(0);
    expect(roundShareValue(2.5)).toBe(5);
  });

  it('axisBand는 4구간 경계를 따른다', () => {
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(axisBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('축 값 설명 문구를 만든다', () => {
    expect(axisSideText('energy', 10)).toBe('차분함 쪽');
    expect(axisSideText('energy', 50)).toBe('중간');
    expect(axisSideText('energy', 90)).toBe('활발함 쪽');
    expect(describeAxis('energy', 30)).toBe('에너지 30, 차분함 쪽');
    expect(describeAxis('temperature', 80)).toBe('온도 80, 따뜻함 쪽');
    expect(describeAxis('weight', 55)).toBe('무게 55, 중간');
  });

  it('addSavedMood는 30개 상한에서 가장 오래된 항목을 뺀다', () => {
    const list: SavedMood[] = Array.from({ length: MAX_SAVED }, (_, i) => saved(`m${i}`, 1000 + i));
    const fresh = saved('new', 9999);
    const { list: next, evicted } = addSavedMood(list, fresh);
    expect(next).toHaveLength(MAX_SAVED);
    expect(evicted?.id).toBe('m0');
    expect(next.some((m) => m.id === 'm0')).toBe(false);
    expect(next[next.length - 1]?.id).toBe('new');

    const below = addSavedMood([saved('a', 1), saved('b', 2)], fresh);
    expect(below.list).toHaveLength(3);
    expect(below.evicted).toBeNull();
  });
});

describe('MoodRecipe 타입 사용 확인', () => {
  it('샘플 레시피가 모든 축을 포함한다', () => {
    const recipe: MoodRecipe = { energy: 0, temperature: 0, brightness: 0, weight: 0, seed: 0 };
    expect(Object.keys(recipe)).toHaveLength(5);
  });
});

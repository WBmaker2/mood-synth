import { describe, expect, it } from 'vitest';
import {
  hexToRgb,
  luminance,
  mixRgb,
  rgbToHex,
  sceneColors,
  sceneDescription,
  sceneRgb,
  weatherOf,
} from '../../src/visual/palette';
import type { MoodRecipe } from '../../src/domain/types';

function recipe(patch: Partial<MoodRecipe> = {}): MoodRecipe {
  return { energy: 40, temperature: 40, brightness: 50, weight: 40, seed: 123, ...patch };
}

describe('장면 팔레트', () => {
  it('hex 변환이 왕복한다', () => {
    expect(hexToRgb('#ff8000')).toEqual([255, 128, 0]);
    expect(rgbToHex([255, 128, 0])).toBe('#ff8000');
    expect(rgbToHex([300, -5, 12.4])).toBe('#ff000c');
    expect(hexToRgb('nope')).toEqual([0, 0, 0]);
    expect(mixRgb([0, 0, 0], [100, 200, 50], 0.5)).toEqual([50, 100, 25]);
  });

  it('모든 축 조합에서 #rrggbb 색과 범위 내 fogAlpha를 돌려준다', () => {
    for (const temperature of [0, 25, 50, 75, 100]) {
      for (const brightness of [0, 25, 50, 75, 100]) {
        for (const weight of [0, 25, 50, 75, 100]) {
          const c = sceneColors(recipe({ temperature, brightness, weight }));
          expect(c.top).toMatch(/^#[0-9a-f]{6}$/);
          expect(c.bottom).toMatch(/^#[0-9a-f]{6}$/);
          expect(c.accent).toMatch(/^#[0-9a-f]{6}$/);
          expect(c.fogAlpha).toBeGreaterThanOrEqual(0.08);
          expect(c.fogAlpha).toBeLessThanOrEqual(0.53);
        }
      }
    }
  });

  it('같은 레시피는 같은 색을 만든다', () => {
    expect(sceneColors(recipe({ seed: 1 }))).toEqual(sceneColors(recipe({ seed: 9999 })));
    expect(sceneColors(recipe())).toEqual(sceneColors(recipe()));
  });

  it('온도가 오르면 하늘이 따뜻한 쪽(빨강 증가)으로 간다', () => {
    for (const brightness of [0, 50, 100]) {
      const cold = hexToRgb(sceneColors(recipe({ temperature: 0, brightness })).top);
      const warm = hexToRgb(sceneColors(recipe({ temperature: 100, brightness })).top);
      expect(warm[0]).toBeGreaterThan(cold[0]);
      expect(warm[0] - warm[2]).toBeGreaterThan(cold[0] - cold[2]);
    }
  });

  it('밝기가 오르면 하늘이 환해진다(휘도 증가)', () => {
    for (const temperature of [0, 50, 100]) {
      const dark = luminance(hexToRgb(sceneColors(recipe({ temperature, brightness: 0 })).top));
      const mid = luminance(hexToRgb(sceneColors(recipe({ temperature, brightness: 50 })).top));
      const bright = luminance(hexToRgb(sceneColors(recipe({ temperature, brightness: 100 })).top));
      expect(mid).toBeGreaterThan(dark);
      expect(bright).toBeGreaterThan(mid);
    }
  });

  it('날씨는 무게·온도·밝기 조건을 따른다', () => {
    expect(weatherOf(recipe({ weight: 70, temperature: 14 }))).toBe('snow');
    expect(weatherOf(recipe({ weight: 50, temperature: 15 }))).toBe('rain');
    expect(weatherOf(recipe({ weight: 70, temperature: 20 }))).toBe('rain');
    expect(weatherOf(recipe({ weight: 80, temperature: 80 }))).toBe('rain');
    expect(weatherOf(recipe({ weight: 49, brightness: 34 }))).toBe('cloudy');
    expect(weatherOf(recipe({ weight: 0, brightness: 35 }))).toBe('clear');
  });

  it('하늘 이름은 온도·밝기 구간으로 정해진다', () => {
    expect(sceneRgb(recipe({ temperature: 10, brightness: 10 })).skyName).toBe('남색');
    expect(sceneRgb(recipe({ temperature: 10, brightness: 90 })).skyName).toBe('청록');
    expect(sceneRgb(recipe({ temperature: 90, brightness: 10 })).skyName).toBe('보랏빛');
    expect(sceneRgb(recipe({ temperature: 90, brightness: 90 })).skyName).toBe('복숭아빛');
  });

  it('장면 설명에 하늘·날씨·기분 이름이 들어간다', () => {
    const desc = sceneDescription(recipe({ temperature: 20, weight: 70, brightness: 35, energy: 30 }));
    expect(desc).toBe('남색 하늘, 비, 축축한 새벽');
    expect(sceneDescription(recipe({ temperature: 80, weight: 30, brightness: 80, energy: 65 }))).toBe(
      '복숭아빛 하늘, 맑음, 나른한 오후',
    );
  });
});

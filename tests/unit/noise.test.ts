import { describe, expect, it } from 'vitest';
import { fillPinkNoise } from '../../src/audio/noise';

describe('핑크 노이즈 생성', () => {
  it('같은 시드는 같은 배열을 만든다', () => {
    const a = new Float32Array(4096);
    const b = new Float32Array(4096);
    fillPinkNoise(a, 123);
    fillPinkNoise(b, 123);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('다른 시드는 다른 배열을 만든다', () => {
    const a = new Float32Array(4096);
    const b = new Float32Array(4096);
    fillPinkNoise(a, 1);
    fillPinkNoise(b, 2);
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });

  it('모든 값이 유한하고 범위 안에 있으며 소리가 비어 있지 않다', () => {
    for (const seed of [0, 7, 65535]) {
      const out = new Float32Array(8192);
      fillPinkNoise(out, seed);
      let energy = 0;
      for (const value of out) {
        expect(Number.isFinite(value)).toBe(true);
        expect(Math.abs(value)).toBeLessThan(1.0001);
        energy += value * value;
      }
      expect(energy / out.length).toBeGreaterThan(0.001);
    }
  });

  it('길이 0·1도 안전하게 처리한다', () => {
    expect(() => fillPinkNoise(new Float32Array(0), 1)).not.toThrow();
    const one = new Float32Array(1);
    fillPinkNoise(one, 1);
    expect(Number.isFinite(one[0]!)).toBe(true);
    expect(one[0]).not.toBe(0);
  });
});

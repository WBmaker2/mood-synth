import { describe, expect, it } from 'vitest';
import { hashSeed, mulberry32, randomSeed } from '../../src/domain/rng';

describe('시드 RNG', () => {
  it('같은 시드는 같은 수열을 만든다', () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    const seqA = Array.from({ length: 32 }, () => a());
    const seqB = Array.from({ length: 32 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('다른 시드는 다른 수열을 만든다', () => {
    const a = Array.from({ length: 10 }, mulberry32(1));
    const b = Array.from({ length: 10 }, mulberry32(2));
    expect(a).not.toEqual(b);
  });

  it('값은 항상 [0, 1) 범위다', () => {
    for (const seed of [0, 1, 42, 65535, 0xffffffff]) {
      const rng = mulberry32(seed);
      for (let i = 0; i < 200; i += 1) {
        const value = rng();
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
    }
  });

  it('randomSeed는 0~65535 정수를 돌려준다', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 40; i += 1) {
      const seed = randomSeed();
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThanOrEqual(65535);
      seen.add(seed);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('hashSeed는 같은 입력에 같은 32비트 정수를 돌려준다', () => {
    expect(hashSeed(1, 'Aminor', 2, 'melody')).toBe(hashSeed(1, 'Aminor', 2, 'melody'));
    expect(Number.isInteger(hashSeed(1, 'Aminor', 2))).toBe(true);
    expect(hashSeed(1, 'Aminor', 2) >>> 0).toBe(hashSeed(1, 'Aminor', 2));
    expect(hashSeed(1, 'Aminor', 2)).not.toBe(hashSeed(2, 'Aminor', 2));
  });
});

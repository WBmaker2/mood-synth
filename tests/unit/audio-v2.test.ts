import { describe, expect, it } from 'vitest';
import { buildBreathWave } from '../../src/audio/breath-wave';
import { deriveAudioParams } from '../../src/audio/mapping';
import { chordAt, chordIndexForBar, chordVoicing, KEY_DEFS } from '../../src/audio/scales';
import { barDuration, generateBar, noteOffsetSec } from '../../src/audio/schedule';
import {
  BREATH_PATTERNS,
  BREATH_PATTERN_IDS,
  breathAt,
  breathGainSamples,
  getBreathPattern,
} from '../../src/domain/breathing';
import type { KeyId, MoodRecipe } from '../../src/domain/types';
import { weatherOf } from '../../src/domain/weather';
import { loopSeconds } from '../../src/export/wav';

const KEYS: KeyId[] = ['Aminor', 'Ddorian', 'Cmajor', 'Flydian'];

function recipe(patch: Partial<MoodRecipe> = {}): MoodRecipe {
  return { energy: 50, temperature: 50, brightness: 50, weight: 50, seed: 7, ...patch };
}

describe('8마디 프레이즈와 보이스 리딩', () => {
  it('0~3마디는 기본 진행(0,1,2,3), 4~7마디는 0~3의 순열이다', () => {
    for (let seed = 0; seed < 12; seed += 1) {
      expect([0, 1, 2, 3, 4, 5, 6, 7].map((bar) => chordIndexForBar(bar, seed)).slice(0, 4)).toEqual([
        0, 1, 2, 3,
      ]);
      const second = [4, 5, 6, 7].map((bar) => chordIndexForBar(bar, seed));
      expect([...second].sort()).toEqual([0, 1, 2, 3]);
      expect(second[3]).not.toBe(3);
      // 8마디 주기
      expect(chordIndexForBar(8, seed)).toBe(chordIndexForBar(0, seed));
      expect(chordIndexForBar(13, seed)).toBe(chordIndexForBar(5, seed));
    }
  });

  it('시드에 따라 변주가 달라지고 음수 마디도 안전하다', () => {
    const patterns = new Set<string>();
    for (let seed = 0; seed < 40; seed += 1) {
      patterns.add([4, 5, 6, 7].map((bar) => chordIndexForBar(bar, seed)).join(''));
    }
    expect(patterns.size).toBe(3);
    expect(chordIndexForBar(-1, 3)).toBeGreaterThanOrEqual(0);
    expect(chordIndexForBar(-1, 3)).toBeLessThanOrEqual(3);
  });

  it('chordAt은 프레이즈를 따르고 KEY_DEFS 코드 이름과 맞는다', () => {
    for (const key of KEYS) {
      for (const bar of [0, 3, 4, 7]) {
        const chord = chordAt(key, bar, 5);
        expect(KEY_DEFS[key].chords.map((c) => c.name)).toContain(chord.name);
        expect(chord.intervals).toHaveLength(3);
      }
    }
  });

  it('chordVoicing은 전위를 쓰되 근음 위치보다 이동이 크지 않고 음역이 안전하다', () => {
    for (const key of KEYS) {
      for (let seed = 0; seed < 6; seed += 1) {
        for (let bar = 0; bar < 16; bar += 1) {
          const voicing = chordVoicing(key, bar, seed);
          expect(voicing).toHaveLength(3);
          expect([...voicing].sort((a, b) => a - b)).toEqual(voicing);
          for (const midi of voicing) {
            expect(midi).toBeGreaterThanOrEqual(48);
            expect(midi).toBeLessThanOrEqual(90);
          }
          expect(chordVoicing(key, bar, seed)).toEqual(voicing);

          // 직전 코드 근음 위치 대비 이동 합이 근음 위치 비용 이하
          const cur = chordAt(key, bar, seed);
          const prev = chordAt(key, bar - 1, seed);
          const def = KEY_DEFS[key];
          const prevNotes = prev.intervals
            .map((i) => def.tonicMidi + prev.rootOffset + i)
            .sort((a, b) => a - b);
          const cost = (notes: number[]) => notes.reduce((sum, n, i) => sum + Math.abs(n - prevNotes[i]!), 0);
          // 전위 비용은 근음 위치 비용보다 작거나 같다(단, 음역 제한에 걸린 후보는 제외).
          const invCosts = [0, 1, 2].map((inv) => {
            const notes = cur.intervals.map((i) => def.tonicMidi + cur.rootOffset + i);
            for (let k = 0; k < inv; k += 1) notes[k] = notes[k]! + 12;
            notes.sort((a, b) => a - b);
            return notes[0]! < 48 || notes[2]! > 90 ? Number.POSITIVE_INFINITY : cost(notes);
          });
          const bestAllowed = Math.min(...invCosts);
          if (Number.isFinite(bestAllowed)) expect(cost(voicing)).toBeLessThanOrEqual(bestAllowed);
        }
      }
    }
  });
});

describe('멜로디 휴머나이즈', () => {
  it('noteOffsetSec은 ±8ms 안의 결정적 값이다', () => {
    const a = noteOffsetSec(42, 3, 4);
    expect(noteOffsetSec(42, 3, 4)).toBe(a);
    expect(Math.abs(a)).toBeLessThanOrEqual(0.008);
    const values = new Set<number>();
    for (let step = 0; step < 16; step += 1) values.add(noteOffsetSec(42, 3, step));
    expect(values.size).toBeGreaterThan(4);
  });

  it('generateBar는 프레이즈가 바뀌어도 결정적이다', () => {
    const a = generateBar(9, 'Cmajor', 6, 4);
    expect(generateBar(9, 'Cmajor', 6, 4)).toEqual(a);
    expect(a[0]!.step).toBe(0);
  });
});

describe('날씨 공기층 매핑', () => {
  it('비·눈·바람/구름에 따라 대역·Q·게인이 달라진다', () => {
    const rain = deriveAudioParams(recipe({ weight: 80, temperature: 40 }));
    expect(rain.weather).toBe('rain');
    expect(rain.airQ).toBe(1.6);
    expect(rain.airBandHz).toBeGreaterThanOrEqual(2000);
    expect(rain.airBandHz).toBeLessThanOrEqual(2900);
    expect(rain.airGain).toBeGreaterThanOrEqual(0.015);
    expect(rain.airGain).toBeLessThanOrEqual(0.065);

    const snow = deriveAudioParams(recipe({ weight: 80, temperature: 5 }));
    expect(snow.weather).toBe('snow');
    expect(snow.airQ).toBe(0.9);
    expect(snow.airBandHz).toBe(620);
    expect(snow.airGain).toBeGreaterThanOrEqual(0.012);
    expect(snow.airGain).toBeLessThanOrEqual(0.045);

    const clear = deriveAudioParams(recipe({ weight: 20, brightness: 80, temperature: 60 }));
    expect(clear.weather).toBe('clear');
    expect(clear.airQ).toBe(0.6);
    expect(clear.airBandHz).toBeGreaterThanOrEqual(520);
    expect(clear.airBandHz).toBeLessThanOrEqual(970);
    expect(clear.airGain).toBeGreaterThanOrEqual(0.012);
    expect(clear.airGain).toBeLessThanOrEqual(0.052);
  });

  it('모든 경계 조합에서 공기층 값이 유한하고 범위 안이다', () => {
    const edges = [0, 24, 25, 49, 50, 74, 75, 100];
    for (const temperature of edges) {
      for (const brightness of edges) {
        for (const weight of edges) {
          const p = deriveAudioParams(recipe({ temperature, brightness, weight }));
          expect(p.weather).toBe(weatherOf(recipe({ temperature, brightness, weight })));
          expect(p.airGain).toBeGreaterThanOrEqual(0.012);
          expect(p.airGain).toBeLessThanOrEqual(0.065);
          expect(p.airBandHz).toBeGreaterThanOrEqual(520);
          expect(p.airBandHz).toBeLessThanOrEqual(2900);
          expect([0.6, 0.9, 1.6]).toContain(p.airQ);
        }
      }
    }
  });
});

describe('WAV 루프 길이', () => {
  it('loopSeconds = 마디 길이 × 마디 수', () => {
    expect(loopSeconds(60, 8)).toBeCloseTo(32, 6);
    expect(loopSeconds(78, 8)).toBeCloseTo(barDuration(78) * 8, 6);
    expect(loopSeconds(120, 4)).toBeCloseTo(8, 6);
  });
});

describe('호흡 패턴', () => {
  it('패턴 3종의 주기는 단계 합과 같다', () => {
    expect(BREATH_PATTERN_IDS).toEqual(['4-6', 'box', 'long-exhale']);
    for (const id of BREATH_PATTERN_IDS) {
      const pattern = BREATH_PATTERNS[id];
      expect(pattern.phases.reduce((sum, phase) => sum + phase.seconds, 0)).toBe(pattern.cycleSeconds);
    }
    expect(getBreathPattern('nope').id).toBe('4-6');
    expect(getBreathPattern('box').cycleSeconds).toBe(16);
  });

  it('4-6 패턴: 들이쉬기·내쉬기 단계와 원 크기', () => {
    const pattern = getBreathPattern('4-6');
    const start = breathAt(pattern, 0);
    expect(start.phase.kind).toBe('inhale');
    expect(start.remaining).toBeCloseTo(4, 5);
    expect(start.scale).toBeCloseTo(0.58, 3);
    const mid = breathAt(pattern, 2);
    expect(mid.phase.kind).toBe('inhale');
    expect(mid.progress).toBeCloseTo(0.5, 5);
    expect(mid.scale).toBeGreaterThan(0.7);
    expect(mid.scale).toBeLessThan(0.9);
    const exhale = breathAt(pattern, 4);
    expect(exhale.phase.kind).toBe('exhale');
    expect(exhale.remaining).toBeCloseTo(6, 5);
    expect(exhale.scale).toBeCloseTo(1, 3);
    const nearEnd = breathAt(pattern, 9.5);
    expect(nearEnd.phase.kind).toBe('exhale');
    expect(nearEnd.scale).toBeLessThan(0.65);
    const wrap = breathAt(pattern, 10);
    expect(wrap.phase.kind).toBe('inhale');
    expect(wrap.scale).toBeCloseTo(0.58, 3);
  });

  it('박스·긴 날숨 패턴은 참기 단계를 포함한다', () => {
    const box = getBreathPattern('box');
    expect(breathAt(box, 5).phase.kind).toBe('holdIn');
    expect(breathAt(box, 5).scale).toBe(1);
    expect(breathAt(box, 13).phase.kind).toBe('holdOut');
    expect(breathAt(box, 13).scale).toBe(0.58);
    expect(breathAt(box, 9).phase.kind).toBe('exhale');
    const longExhale = getBreathPattern('long-exhale');
    expect(breathAt(longExhale, 5).phase.kind).toBe('holdIn');
    expect(breathAt(longExhale, 6).phase.kind).toBe('exhale');
    expect(breathAt(longExhale, 6).remaining).toBeCloseTo(8, 5);
  });

  it('모션 줄이기에서는 원 크기가 단계별로 고정된다', () => {
    const pattern = getBreathPattern('4-6');
    expect(breathAt(pattern, 1, true).scale).toBe(1);
    expect(breathAt(pattern, 2, true).scale).toBe(1);
    expect(breathAt(pattern, 5, true).scale).toBe(0.58);
  });

  it('게인 곡선은 0~1 범위이고 패턴마다 다르다', () => {
    for (const id of BREATH_PATTERN_IDS) {
      const samples = breathGainSamples(BREATH_PATTERNS[id], 128);
      expect(samples).toHaveLength(128);
      for (const value of samples) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
    const a = breathGainSamples(BREATH_PATTERNS['4-6'], 64);
    const b = breathGainSamples(BREATH_PATTERNS.box, 64);
    expect(Array.from(a)).not.toEqual(Array.from(b));
    // 들이쉬기 중간(4-6: 2초 부근)은 0.5 부근
    expect(a[Math.floor(64 * 0.2)]!).toBeCloseTo(0.5, 1);
  });

  it('패턴별 PeriodicWave 계수가 유한하다', () => {
    for (const id of BREATH_PATTERN_IDS) {
      let captured: { real: Float32Array; imag: Float32Array } | null = null;
      const fakeCtx = {
        createPeriodicWave(real: Float32Array, imag: Float32Array) {
          captured = { real, imag };
          return {} as PeriodicWave;
        },
      } as unknown as BaseAudioContext;
      buildBreathWave(fakeCtx, BREATH_PATTERNS[id]);
      expect(captured).not.toBeNull();
      for (const value of [...captured!.real, ...captured!.imag]) expect(Number.isFinite(value)).toBe(true);
    }
  });
});

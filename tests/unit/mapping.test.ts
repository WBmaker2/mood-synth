import { describe, expect, it } from 'vitest';
import { deriveAudioParams } from '../../src/audio/mapping';
import {
  KEY_DEFS,
  chordMidi,
  chromaticOctaveFrequencies,
  droneMidi,
  keyForTemperature,
  noteFreq,
  scaleFrequencies,
} from '../../src/audio/scales';
import {
  barDuration,
  barNoiseFactor,
  generateBar,
  notesPerBar,
  stepDuration,
} from '../../src/audio/schedule';
import type { MoodRecipe } from '../../src/domain/types';

function recipe(patch: Partial<MoodRecipe> = {}): MoodRecipe {
  return { energy: 50, temperature: 50, brightness: 50, weight: 50, seed: 7, ...patch };
}

describe('deriveAudioParams (축 → 오디오)', () => {
  it('온도 경계에서 조성이 바뀐다', () => {
    const cases: Array<[number, string]> = [
      [0, 'Aminor'],
      [24, 'Aminor'],
      [25, 'Ddorian'],
      [49, 'Ddorian'],
      [50, 'Cmajor'],
      [74, 'Cmajor'],
      [75, 'Flydian'],
      [100, 'Flydian'],
    ];
    for (const [temperature, key] of cases) {
      expect(deriveAudioParams(recipe({ temperature })).key).toBe(key);
      expect(keyForTemperature(temperature)).toBe(key);
    }
  });

  it('에너지: 템포·밀도·컷오프·LFO가 단조 증가한다', () => {
    const low = deriveAudioParams(recipe({ energy: 0, brightness: 0 }));
    const mid = deriveAudioParams(recipe({ energy: 50, brightness: 0 }));
    const high = deriveAudioParams(recipe({ energy: 100, brightness: 0 }));
    expect(low.bpm).toBe(50);
    expect(mid.bpm).toBe(64);
    expect(high.bpm).toBe(78);
    expect(low.noteDensity).toBe(0.25);
    expect(mid.noteDensity).toBe(0.5);
    expect(high.noteDensity).toBe(0.75);
    expect(low.padLfoHz).toBeLessThan(mid.padLfoHz);
    expect(mid.padLfoHz).toBeLessThan(high.padLfoHz);
    expect(low.padLfoHz).toBeCloseTo(0.08, 3);
    expect(high.padLfoHz).toBeCloseTo(0.35, 3);
  });

  it('밝기: 컷오프 500→6000Hz, 노이즈 대역 420→2520Hz, 하이 벨·레지스터 증가', () => {
    const dark = deriveAudioParams(recipe({ brightness: 0 }));
    const mid = deriveAudioParams(recipe({ brightness: 50 }));
    const bright = deriveAudioParams(recipe({ brightness: 100 }));
    expect(dark.cutoffHz).toBe(500);
    expect(mid.cutoffHz).toBeGreaterThan(500);
    expect(mid.cutoffHz).toBeLessThan(6000);
    expect(bright.cutoffHz).toBe(6000);
    expect(dark.noiseBandHz).toBe(420);
    expect(bright.noiseBandHz).toBe(2520);
    expect(dark.highBellGain).toBeCloseTo(0.015, 4);
    expect(bright.highBellGain).toBeCloseTo(0.06, 4);
    expect(dark.melodyRegister).toBe(0);
    expect(bright.melodyRegister).toBe(12);
    expect(dark.noiseGain).toBeGreaterThan(bright.noiseGain);
  });

  it('무게: 0.5 이상에서 드론이 켜지고 리버브·노이즈가 단조 증가한다', () => {
    const none = deriveAudioParams(recipe({ weight: 0, brightness: 40 }));
    const half = deriveAudioParams(recipe({ weight: 50, brightness: 40 }));
    const full = deriveAudioParams(recipe({ weight: 100, brightness: 40 }));
    expect(none.droneGain).toBe(0);
    expect(half.droneGain).toBe(0);
    expect(full.droneGain).toBeCloseTo(0.22, 4);
    expect(none.reverbWet).toBeCloseTo(0.15, 4);
    expect(half.reverbWet).toBeCloseTo(0.275, 4);
    expect(full.reverbWet).toBeCloseTo(0.4, 4);
    expect(none.noiseGain).toBeLessThan(half.noiseGain);
    expect(half.noiseGain).toBeLessThan(full.noiseGain);
    expect(half.noiseGain).toBeGreaterThanOrEqual(0.02);
    expect(full.noiseGain).toBeLessThanOrEqual(0.15);
  });

  it('모든 경계 조합에서 게인·주파수·드론이 안전 범위에 있다', () => {
    const edges = [0, 24, 25, 49, 50, 74, 75, 100];
    for (const energy of edges) {
      for (const temperature of edges) {
        for (const brightness of edges) {
          for (const weight of edges) {
            const p = deriveAudioParams(recipe({ energy, temperature, brightness, weight }));
            expect(p.bpm).toBeGreaterThanOrEqual(50);
            expect(p.bpm).toBeLessThanOrEqual(78);
            expect(p.cutoffHz).toBeGreaterThanOrEqual(500);
            expect(p.cutoffHz).toBeLessThanOrEqual(6000);
            expect(p.noteDensity).toBeGreaterThanOrEqual(0.25);
            expect(p.noteDensity).toBeLessThanOrEqual(0.75);
            expect(p.droneGain).toBeGreaterThanOrEqual(0);
            expect(p.droneGain).toBeLessThanOrEqual(0.22);
            expect(p.noiseGain).toBeGreaterThanOrEqual(0.02);
            expect(p.noiseGain).toBeLessThanOrEqual(0.15);
            expect(p.reverbWet).toBeGreaterThanOrEqual(0.15);
            expect(p.reverbWet).toBeLessThanOrEqual(0.4);
            expect(p.highBellGain).toBeGreaterThanOrEqual(0.015);
            expect(p.highBellGain).toBeLessThanOrEqual(0.06);
            expect(p.droneHz).toBeGreaterThanOrEqual(55);
            expect(p.droneHz).toBeLessThanOrEqual(110);
            expect([10, 14]).toContain(p.padTension);
          }
        }
      }
    }
  });

  it('온도에 따라 패드 텐션이 7도(10)와 9도(14)로 갈린다', () => {
    expect(deriveAudioParams(recipe({ temperature: 0 })).padTension).toBe(10);
    expect(deriveAudioParams(recipe({ temperature: 49 })).padTension).toBe(10);
    expect(deriveAudioParams(recipe({ temperature: 50 })).padTension).toBe(14);
    expect(deriveAudioParams(recipe({ temperature: 100 })).padTension).toBe(14);
  });
});

describe('음계·주파수 표', () => {
  it('C4~C5 반음 표는 261.63~523.25Hz다', () => {
    const table = chromaticOctaveFrequencies();
    expect(table).toHaveLength(13);
    expect(table[0]).toBe(261.63);
    expect(table[12]).toBe(523.25);
    for (let i = 1; i < table.length; i += 1) expect(table[i]!).toBeGreaterThan(table[i - 1]!);
  });

  it('noteFreq(69)=440Hz이고 옥타브가 2배씩이다', () => {
    expect(noteFreq(69)).toBe(440);
    expect(noteFreq(81)).toBeCloseTo(880, 6);
    expect(noteFreq(57)).toBeCloseTo(220, 6);
  });

  it('모든 조성의 음계·코드·드론이 유효하다', () => {
    for (const key of Object.keys(KEY_DEFS) as Array<keyof typeof KEY_DEFS>) {
      const def = KEY_DEFS[key];
      expect(def.scale).toHaveLength(7);
      expect(def.chords).toHaveLength(4);
      const freqs = scaleFrequencies(key);
      expect(freqs).toHaveLength(7);
      for (let i = 1; i < freqs.length; i += 1) expect(freqs[i]!).toBeGreaterThan(freqs[i - 1]!);
      for (let bar = 0; bar < 4; bar += 1) {
        const chord = chordMidi(key, bar);
        expect(chord).toHaveLength(3);
        expect(chord[1]!).toBeGreaterThan(chord[0]!);
        expect(chord[2]!).toBeGreaterThan(chord[1]!);
        for (const midi of chord) expect(midi).toBeGreaterThanOrEqual(48);
        expect(chord[2]!).toBeLessThanOrEqual(76);
      }
      const drone = noteFreq(droneMidi(key));
      expect(drone).toBeGreaterThanOrEqual(55);
      expect(drone).toBeLessThanOrEqual(110);
    }
    expect(KEY_DEFS.Aminor.chords.map((c) => c.name)).toEqual(['Am', 'F', 'C', 'G']);
    expect(KEY_DEFS.Ddorian.chords.map((c) => c.name)).toEqual(['Dm', 'G', 'F', 'C']);
    expect(KEY_DEFS.Cmajor.chords.map((c) => c.name)).toEqual(['C', 'Am', 'F', 'G']);
    expect(KEY_DEFS.Flydian.chords.map((c) => c.name)).toEqual(['F', 'G', 'Am', 'C']);
  });
});

describe('스케줄 계산(순수)', () => {
  it('템포별 스텝·마디 길이가 맞다', () => {
    expect(stepDuration(50)).toBeCloseTo(0.3, 6);
    expect(barDuration(50)).toBeCloseTo(4.8, 6);
    expect(stepDuration(78)).toBeCloseTo(60 / 78 / 4, 6);
    expect(barDuration(60)).toBeCloseTo(4, 6);
    expect(stepDuration(NaN)).toBeCloseTo(0.25, 6);
  });

  it('한 마디 노트 수는 에너지에 비례해 1~6개다', () => {
    const counts = [0, 20, 40, 60, 80, 100].map(notesPerBar);
    expect(counts[0]).toBe(1);
    expect(counts[5]).toBe(6);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(notesPerBar(-10)).toBe(1);
    expect(notesPerBar(999)).toBe(6);
    for (const c of counts) expect(Number.isInteger(c)).toBe(true);
  });

  it('generateBar는 같은 (시드, 조성, 마디)에 같은 멜로디를 만든다', () => {
    const a = generateBar(4242, 'Cmajor', 3, 5);
    const b = generateBar(4242, 'Cmajor', 3, 5);
    expect(a).toEqual(b);
    expect(a).toHaveLength(5);
    const steps = a.map((n) => n.step);
    expect(new Set(steps).size).toBe(5);
    expect([...steps].sort((x, y) => x - y)).toEqual(steps);
    for (const note of a) {
      expect(note.step).toBeGreaterThanOrEqual(0);
      expect(note.step).toBeLessThanOrEqual(15);
      expect(note.degree).toBeGreaterThanOrEqual(0);
      expect(note.degree).toBeLessThanOrEqual(13);
      expect(note.velocity).toBeGreaterThanOrEqual(0.72);
      expect(note.velocity).toBeLessThanOrEqual(1);
    }
  });

  it('시드·마디·조성이 다르면 멜로디가 달라진다', () => {
    const base = JSON.stringify(generateBar(1, 'Aminor', 0, 6));
    expect(JSON.stringify(generateBar(2, 'Aminor', 0, 6))).not.toBe(base);
    expect(JSON.stringify(generateBar(1, 'Aminor', 1, 6))).not.toBe(base);
    expect(JSON.stringify(generateBar(1, 'Cmajor', 0, 6))).not.toBe(base);
  });

  it('노트 수가 다르면 노트 수만큼만 만든다', () => {
    for (let count = 1; count <= 6; count += 1) {
      expect(generateBar(77, 'Flydian', 5, count)).toHaveLength(count);
    }
  });

  it('barNoiseFactor는 0.8~1.2에서 시드·마디에 따라 결정된다', () => {
    const a = barNoiseFactor(100, 2);
    expect(barNoiseFactor(100, 2)).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0.8);
    expect(a).toBeLessThanOrEqual(1.2);
    const values = new Set(Array.from({ length: 12 }, (_, bar) => barNoiseFactor(100, bar)));
    expect(values.size).toBeGreaterThan(1);
  });
});

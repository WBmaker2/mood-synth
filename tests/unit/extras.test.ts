import { describe, expect, it } from 'vitest';
import { buildBreathWave } from '../../src/audio/breath-wave';
import { getBreathPattern } from '../../src/domain/breathing';
import { generateBar } from '../../src/audio/schedule';
import { TEACHER_AXIS_ROWS, TEACHER_QUESTIONS } from '../../src/ui/teacher-card';
import { UPDATES, sortedUpdates } from '../../src/content/updates';

describe('호흡 파형', () => {
  it('PeriodicWave 계수를 만들고 정규화 없이 진폭을 보존한다', () => {
    let captured: {
      real: Float32Array;
      imag: Float32Array;
      opts?: { disableNormalization?: boolean };
    } | null = null;
    const fakeCtx = {
      createPeriodicWave(real: Float32Array, imag: Float32Array, opts?: { disableNormalization?: boolean }) {
        captured = { real, imag, opts };
        return {} as PeriodicWave;
      },
    } as unknown as BaseAudioContext;
    buildBreathWave(fakeCtx, getBreathPattern('4-6'));
    expect(captured).not.toBeNull();
    expect(captured!.opts?.disableNormalization).toBe(true);
    expect(captured!.real.length).toBe(25);
    for (const value of [...captured!.real, ...captured!.imag]) expect(Number.isFinite(value)).toBe(true);
    const energy = [...captured!.imag].reduce((sum, v) => sum + v * v, 0);
    expect(energy).toBeGreaterThan(0);
  });
});

describe('스케줄 첫 박 보장', () => {
  it('어떤 시드·조성·에너지에서도 첫 마디 step 0 노트가 있다', () => {
    for (let seed = 0; seed < 25; seed += 1) {
      for (const key of ['Aminor', 'Ddorian', 'Cmajor', 'Flydian'] as const) {
        for (const count of [1, 2, 4, 6]) {
          const notes = generateBar(seed, key, seed, count);
          expect(notes[0]!.step).toBe(0);
          expect(notes).toHaveLength(count);
        }
      }
    }
  });
});

describe('교사 활동 카드 내용', () => {
  it('4개 축과 5개 질문이 있다', () => {
    expect(TEACHER_AXIS_ROWS.map((row) => row.axis)).toEqual(['에너지', '온도', '밝기', '무게']);
    expect(TEACHER_QUESTIONS).toHaveLength(5);
    expect(TEACHER_QUESTIONS.join(' ')).not.toMatch(/치료|진단/);
    for (const row of TEACHER_AXIS_ROWS) {
      expect(row.sound.length).toBeGreaterThan(8);
      expect(row.visual.length).toBeGreaterThan(5);
    }
  });
});

describe('업데이트 내역', () => {
  it('처음 제작 날짜부터 날짜 오름차순으로 정렬한다', () => {
    const entries = sortedUpdates();
    expect(entries.length).toBeGreaterThan(0);
    expect(entries[0]!.date).toBe('2026-12-28');
    for (let i = 1; i < entries.length; i += 1) {
      expect(entries[i]!.date >= entries[i - 1]!.date).toBe(true);
    }
    for (const entry of UPDATES) expect(entry.items.length).toBeGreaterThan(0);
  });
});

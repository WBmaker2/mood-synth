import { describe, expect, it } from 'vitest';
import { axisSummary, moodLine, moodName, sanitizeMoodName, sanitizeNote } from '../../src/domain/name';

const ADJECTIVE_POOL = ['싸늘한', '축축한', '포근한', '나른한', '메마른', '묵직한', '은은한', '반짝이는'];
const NOUN_POOL = ['새벽', '골목', '오후', '호숫가', '유리창', '정원', '별밤', '물결'];
const BAND_CENTERS = [12, 37, 62, 87];

describe('기분 이름 생성', () => {
  it('설계 문서 예시와 같은 형용사를 고른다', () => {
    expect(moodName({ temperature: 20, weight: 70, brightness: 35, energy: 30 })).toBe('축축한 새벽');
    expect(moodName({ temperature: 80, weight: 30, brightness: 75, energy: 65 })).toBe('나른한 오후');
  });

  it('4구간 조합에서 형용사 8개와 명사 8개가 모두 등장한다', () => {
    const adjectives = new Set<string>();
    const nouns = new Set<string>();
    for (const temperature of BAND_CENTERS) {
      for (const weight of BAND_CENTERS) {
        for (const brightness of BAND_CENTERS) {
          for (const energy of BAND_CENTERS) {
            const [adjective, noun] = moodName({ temperature, weight, brightness, energy }).split(' ');
            expect(ADJECTIVE_POOL).toContain(adjective);
            expect(NOUN_POOL).toContain(noun);
            adjectives.add(adjective!);
            nouns.add(noun!);
          }
        }
      }
    }
    expect(adjectives.size).toBe(8);
    expect(nouns.size).toBe(8);
  });

  it('모든 조합에서 길이 20자 이하이고 형용사+명사 형태다', () => {
    for (const temperature of [0, 25, 50, 75, 100]) {
      for (const weight of [0, 25, 50, 75, 100]) {
        for (const brightness of [0, 25, 50, 75, 100]) {
          for (const energy of [0, 25, 50, 75, 100]) {
            const name = moodName({ temperature, weight, brightness, energy });
            expect(Array.from(name).length).toBeLessThanOrEqual(20);
            expect(name.split(' ')).toHaveLength(2);
            expect(name).toBe(moodName({ energy, temperature, brightness, weight }));
          }
        }
      }
    }
  });

  it('이름은 시드와 무관하고 범위 밖 값을 클램프한다', () => {
    const base = moodName({ energy: 30, temperature: 20, brightness: 35, weight: 70 });
    const withSeed = moodName({ energy: 30, temperature: 20, brightness: 35, weight: 70, seed: 9999 });
    expect(withSeed).toBe(base);
    expect(moodName({ energy: -50, temperature: -1, brightness: 999, weight: 150 })).toBe(
      moodName({ energy: 0, temperature: 0, brightness: 100, weight: 100 }),
    );
  });

  it('moodLine은 비어 있지 않고 문장으로 끝난다', () => {
    for (const energy of [10, 40, 65, 90]) {
      for (const weight of [20, 80]) {
        const line = moodLine({ energy, temperature: 20, brightness: 30, weight });
        expect(line.length).toBeGreaterThan(8);
        expect(line.endsWith('.')).toBe(true);
        expect(line).not.toMatch(/치료|불안|우울|진단/);
      }
    }
  });

  it('축 요약 문자열을 만든다', () => {
    expect(axisSummary({ energy: 30, temperature: 20, brightness: 35, weight: 70 })).toBe(
      '에너지 30 · 온도 20 · 밝기 35 · 무게 70',
    );
  });
});

describe('입력 정리', () => {
  it('sanitizeMoodName은 공백을 정리하고 20자로 자른다', () => {
    expect(sanitizeMoodName('  여러   공백  ')).toBe('여러 공백');
    expect(sanitizeMoodName('')).toBe('');
    expect(sanitizeMoodName(undefined)).toBe('');
    const long = '가'.repeat(30);
    expect(Array.from(sanitizeMoodName(long))).toHaveLength(20);
    expect(sanitizeMoodName('이름\n바꿈')).toBe('이름 바꿈');
  });

  it('sanitizeNote는 한 줄로 합치고 200자로 자른다', () => {
    expect(sanitizeNote('  오늘은   조금 지쳤어요 \n ')).toBe('오늘은 조금 지쳤어요');
    expect(Array.from(sanitizeNote('나'.repeat(250)))).toHaveLength(200);
    expect(sanitizeNote(123)).toBe('');
  });
});

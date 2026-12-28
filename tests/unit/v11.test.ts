import { describe, expect, it } from 'vitest';
import { moodLine, moodName } from '../../src/domain/name';
import { mixRecipes } from '../../src/domain/mix';
import { isQuizCorrect, pickQuizAnswer, QUIZ_OPTIONS } from '../../src/domain/quiz';
import { radioRecipeAt, radioMotion, RADIO_DURATIONS } from '../../src/domain/radio';
import { PRESETS, DEFAULT_RECIPE } from '../../src/domain/recipe';
import type { MoodRecipe, ReceivedMood, SavedMood } from '../../src/domain/types';
import { weatherOf } from '../../src/domain/weather';
import {
  BACKUP_FORMAT,
  backupFilename,
  createBackup,
  mergeReceived,
  mergeSaved,
  parseBackup,
} from '../../src/storage/backup';
import { DEFAULT_SETTINGS } from '../../src/storage/local';
import {
  CURRICULUM_LINKS,
  LESSON_PLAN,
  OBSERVATION_RUBRIC,
  WORKSHEET_PROMPTS,
} from '../../src/content/teacher';
import { en } from '../../src/i18n/messages/en';
import { ja } from '../../src/i18n/messages/ja';
import { ko } from '../../src/i18n/messages/ko';

const A: MoodRecipe = { energy: 20, temperature: 30, brightness: 40, weight: 80, seed: 100 };
const B: MoodRecipe = { energy: 80, temperature: 70, brightness: 90, weight: 20, seed: 200 };

function saved(id: string, createdAt: number, name = `기분 ${id}`): SavedMood {
  return { id, createdAt, recipe: { ...DEFAULT_RECIPE, seed: createdAt % 65536 }, name, note: '' };
}

function received(code: string, receivedAt: number): ReceivedMood {
  return { id: `r-${code}`, code, receivedAt, recipe: { ...DEFAULT_RECIPE, seed: 1 }, name: '받음' };
}

describe('두 기분 합치기', () => {
  it('평균은 축별 반올림 평균, 시드는 두 시드를 섞어 만든다', () => {
    const mixed = mixRecipes(A, B, 'average');
    expect(mixed.energy).toBe(50);
    expect(mixed.temperature).toBe(50);
    expect(mixed.brightness).toBe(65);
    expect(mixed.weight).toBe(50);
    expect(mixed.seed).toBeGreaterThanOrEqual(0);
    expect(mixed.seed).toBeLessThanOrEqual(65535);
    expect(mixRecipes(A, B, 'average')).toEqual(mixed);
    expect(mixed.seed).not.toBe(A.seed);
    expect(mixed.seed).not.toBe(B.seed);
  });

  it('한쪽 그대로 고르기와 클램프', () => {
    expect(mixRecipes(A, B, 'a')).toEqual(A);
    expect(mixRecipes(A, B, 'b')).toEqual(B);
    const wild = { energy: 999, temperature: -5, brightness: 50.4, weight: 50, seed: 70000 } as MoodRecipe;
    const avg = mixRecipes(wild, { energy: 0, temperature: 0, brightness: 0, weight: 0, seed: 1 }, 'average');
    expect(avg.energy).toBe(50);
    expect(avg.temperature).toBe(0);
    expect(avg.seed).toBeLessThanOrEqual(65535);
  });
});

describe('기분 라디오', () => {
  it('같은 입력은 같은 레시피, 시간이 지나면 달라진다', () => {
    const r0 = radioRecipeAt(DEFAULT_RECIPE, 0, 42);
    expect(radioRecipeAt(DEFAULT_RECIPE, 0, 42)).toEqual(r0);
    const r60 = radioRecipeAt(DEFAULT_RECIPE, 60, 42);
    expect(r60).not.toEqual(r0);
    expect(r60.seed).toBe(DEFAULT_RECIPE.seed);
    const r60b = radioRecipeAt(DEFAULT_RECIPE, 60, 42);
    expect(r60b).toEqual(r60);
    // 시드가 다르면 움직임도 다르다
    expect(radioRecipeAt(DEFAULT_RECIPE, 60, 43)).not.toEqual(r60);
  });

  it('모든 축이 항상 0~100 정수 범위 안이다', () => {
    for (const base of [
      { ...DEFAULT_RECIPE },
      { energy: 0, temperature: 0, brightness: 0, weight: 0, seed: 7 },
      { energy: 100, temperature: 100, brightness: 100, weight: 100, seed: 8 },
    ]) {
      for (let t = 0; t <= 1300; t += 17) {
        const r = radioRecipeAt(base, t, base.seed);
        for (const axis of ['energy', 'temperature', 'brightness', 'weight'] as const) {
          expect(Number.isInteger(r[axis])).toBe(true);
          expect(r[axis]).toBeGreaterThanOrEqual(0);
          expect(r[axis]).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('움직임 주기·진폭이 설계 범위 안이고 길이 선택지가 있다', () => {
    const m = radioMotion(9);
    for (const axis of [m.energy, m.temperature, m.brightness, m.weight]) {
      expect(axis.period).toBeGreaterThanOrEqual(100);
      expect(axis.period).toBeLessThanOrEqual(240);
      expect(axis.amplitude).toBeGreaterThanOrEqual(8);
      expect(axis.amplitude).toBeLessThanOrEqual(16);
    }
    expect(RADIO_DURATIONS).toEqual([0, 300, 600, 1200]);
  });
});

describe('맞히기 놀이', () => {
  it('선택지는 프리셋 4개이고 직전 정답은 되도록 반복하지 않는다', () => {
    expect(QUIZ_OPTIONS.map((o) => o.id)).toEqual(PRESETS.map((p) => p.id));
    const prev = PRESETS[0]!.id;
    for (let i = 0; i < 20; i += 1) {
      const answer = pickQuizAnswer(prev, () => (i % 10) / 10);
      expect(answer).not.toBe(prev);
      expect(PRESETS.map((p) => p.id)).toContain(answer);
    }
    expect(pickQuizAnswer(null, () => 0.99)).toBe(PRESETS[3]!.id);
    expect(isQuizCorrect('box' as never, 'box' as never)).toBe(true);
    expect(isQuizCorrect(PRESETS[0]!.id, PRESETS[1]!.id)).toBe(false);
  });
});

describe('백업 내보내기·가져오기', () => {
  it('백업 파일을 만들고 다시 읽으면 내용이 같다', () => {
    const backup = createBackup(
      {
        saved: [saved('a', 100), saved('b', 200)],
        received: [received('#m=1.30.30.30.70.1', 500)],
        settings: { ...DEFAULT_SETTINGS, language: 'en', volume: 35 },
      },
      12345,
    );
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.version).toBe(1);
    expect(backup.exportedAt).toBe(12345);
    const parsed = parseBackup(JSON.parse(JSON.stringify(backup)));
    expect(parsed).not.toBeNull();
    expect(parsed!.saved).toHaveLength(2);
    expect(parsed!.received).toHaveLength(1);
    expect(parsed!.settings.language).toBe('en');
    expect(parsed!.settings.volume).toBe(35);
    expect(parsed!.skipped).toBe(0);
  });

  it('손상된 파일·다른 형식·버전은 null을 돌려준다', () => {
    for (const bad of [
      null,
      'text',
      [],
      {},
      { format: 'other', version: 1, saved: [], received: [] },
      { format: BACKUP_FORMAT, version: 2, saved: [], received: [] },
      { format: BACKUP_FORMAT, version: 1, saved: 'x', received: [] },
      { format: BACKUP_FORMAT, version: 1, saved: [] },
    ]) {
      expect(parseBackup(bad)).toBeNull();
    }
  });

  it('일부 손상된 항목은 건너뛰고 개수를 센다', () => {
    const raw = {
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: 1,
      saved: [
        null,
        {
          id: 'ok',
          createdAt: 5,
          recipe: { energy: 40, temperature: 40, brightness: 40, weight: 40, seed: 1 },
          name: '좋은 기분',
          note: '',
        },
        'junk',
        { id: 'norecipe' },
      ],
      received: [
        {
          id: 'r',
          code: '#m=1.30.30.30.70.1',
          receivedAt: 10,
          recipe: { energy: 30, temperature: 30, brightness: 30, weight: 70, seed: 1 },
          name: '받음',
        },
        7,
      ],
      settings: { volume: 500 },
    };
    const parsed = parseBackup(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.saved).toHaveLength(1);
    expect(parsed!.received).toHaveLength(1);
    expect(parsed!.skipped).toBe(4);
    expect(parsed!.settings.volume).toBe(100);
    expect(parsed!.settings.soundOnByDefault).toBe(false);
  });

  it('병합: 같은 id는 유지하고 최신순 최대 30개', () => {
    const existing = Array.from({ length: 28 }, (_, i) => saved(`e${i}`, 1000 + i));
    const incoming = [saved('e27', 1027, '중복'), saved('n1', 5000), saved('n2', 6000), saved('n3', 7000)];
    const merged = mergeSaved(existing, incoming);
    expect(merged.list).toHaveLength(30);
    expect(merged.list[0]!.id).toBe('n3');
    expect(merged.added).toBe(3);
    expect(merged.list.some((m) => m.name === '중복')).toBe(false);
  });

  it('받은 기분 병합: 같은 코드는 최신 receivedAt 유지', () => {
    const existing = [received('#m=1.30.30.30.70.1', 100), received('#m=1.60.60.60.60.2', 200)];
    const incoming = [received('#m=1.30.30.30.70.1', 300), received('#m=1.75.75.75.25.3', 250)];
    const merged = mergeReceived(existing, incoming);
    expect(merged.list).toHaveLength(3);
    expect(merged.list[0]!.code).toBe('#m=1.30.30.30.70.1');
    expect(merged.list[0]!.receivedAt).toBe(300);
    expect(merged.added).toBe(1);
  });

  it('백업 파일 이름은 날짜 도장을 붙인다', () => {
    expect(backupFilename(new Date(2026, 11, 28))).toBe('mood-synth-backup_20261228.json');
  });
});

describe('다국어 기분 이름·장면', () => {
  it('영어·일본어 이름은 시드와 무관하게 결정되고 길이 제한을 지킨다', () => {
    const a = moodName({ energy: 30, temperature: 20, brightness: 35, weight: 70 }, 'en');
    expect(a).toBe('damp dawn');
    expect(moodName({ energy: 65, temperature: 80, brightness: 75, weight: 30 }, 'en')).toBe(
      'lazy afternoon',
    );
    expect(moodName({ energy: 30, temperature: 20, brightness: 35, weight: 70 }, 'ja')).toContain('夜明け');
    expect(
      moodName({ energy: 100, temperature: 100, brightness: 100, weight: 0 }, 'en').length,
    ).toBeLessThanOrEqual(20);
    expect(moodName({ energy: 0, temperature: 0, brightness: 0, weight: 0 }, 'en')).toBe('chilly night sky');
    for (const locale of ['ko', 'en', 'ja'] as const) {
      for (const temp of [0, 30, 60, 90]) {
        for (const weight of [0, 30, 60, 90]) {
          for (const bright of [0, 30, 60, 90]) {
            for (const energy of [0, 30, 60, 90]) {
              const r = { energy, temperature: temp, brightness: bright, weight };
              const name = moodName(r, locale);
              expect(name.split(' ').length).toBeGreaterThanOrEqual(2);
              expect(Array.from(name).length).toBeLessThanOrEqual(20);
              expect(name).toBe(moodName({ ...r, seed: 123 }, locale));
              expect(moodLine(r, locale).length).toBeGreaterThan(6);
            }
          }
        }
      }
    }
    expect(moodLine({ energy: 10, temperature: 20, brightness: 30, weight: 70 }, 'en')).toMatch(/Rain taps/);
    expect(moodLine({ energy: 90, temperature: 20, brightness: 30, weight: 40 }, 'ja')).toMatch(
      /花ひらきます/,
    );
  });

  it('날씨 판정은 오디오·시각이 같은 함수를 쓴다', () => {
    expect(weatherOf({ temperature: 10, brightness: 50, weight: 80 })).toBe('snow');
    expect(weatherOf({ temperature: 40, brightness: 50, weight: 80 })).toBe('rain');
    expect(weatherOf({ temperature: 40, brightness: 10, weight: 10 })).toBe('cloudy');
    expect(weatherOf({ temperature: 40, brightness: 80, weight: 10 })).toBe('clear');
  });
});

describe('다국어 사전 완성도', () => {
  it('영어·일본어 사전이 한국어 키를 모두 채웠다', () => {
    const keys = Object.keys(ko) as Array<keyof typeof ko>;
    const missingEn = keys.filter((k) => !en[k]);
    const missingJa = keys.filter((k) => !ja[k]);
    expect(missingEn).toEqual([]);
    expect(missingJa).toEqual([]);
    for (const key of keys) {
      expect(en[key]!.length).toBeGreaterThan(0);
      expect(ja[key]!.length).toBeGreaterThan(0);
    }
  });
});

describe('교사 자료(수업안·활동지·교육과정)', () => {
  it('수업안 5단계, 활동지 6문항, 루브릭 4항목, 교육과정 연계 12개', () => {
    expect(LESSON_PLAN).toHaveLength(5);
    expect(LESSON_PLAN.map((s) => s.time).join(' ')).toMatch(/도입/);
    expect(WORKSHEET_PROMPTS).toHaveLength(6);
    expect(OBSERVATION_RUBRIC).toHaveLength(4);
    for (const row of OBSERVATION_RUBRIC) {
      expect(row.looks.length).toBeGreaterThan(5);
      expect(row.growing.length).toBeGreaterThan(5);
      expect(row.starting.length).toBeGreaterThan(5);
    }
    expect(CURRICULUM_LINKS.length).toBeGreaterThanOrEqual(10);
    expect(CURRICULUM_LINKS.map((l) => l.subject)).toEqual(expect.arrayContaining(['음악', '미술', '도덕']));
    for (const link of CURRICULUM_LINKS) {
      expect(link.code).toMatch(/^\[\d[음미도]\d{2}-\d{2}\]$/);
      expect(link.text.length).toBeGreaterThan(7);
    }
  });
});

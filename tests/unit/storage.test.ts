import { describe, expect, it } from 'vitest';
import { moodName } from '../../src/domain/name';
import {
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  STORAGE_KEYS,
  appendBreathLog,
  appendReceived,
  clearAll,
  clearSaved,
  normalizeCurrent,
  normalizeSavedMood,
  normalizeSettings,
  readBreathLog,
  readCurrent,
  readReceived,
  readSaved,
  readSettings,
  isOnboarded,
  migrateStorage,
  setOnboarded,
  writeBreathLog,
  writeCurrent,
  writeReceived,
  writeSaved,
  writeSettings,
} from '../../src/storage/local';
import type { CurrentMood, MoodRecipe, ReceivedMood, SavedMood } from '../../src/domain/types';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const recipe: MoodRecipe = { energy: 30, temperature: 20, brightness: 35, weight: 70, seed: 0x1a2b };

function makeSaved(i: number): SavedMood {
  return {
    id: `id-${i}`,
    createdAt: 1000 + i,
    recipe: { ...recipe, seed: i },
    name: `기분 ${i}`,
    note: `메모 ${i}`,
  };
}

describe('저장소: saved', () => {
  it('쓰고 읽으면 그대로 돌아온다', () => {
    const s = new MemoryStorage();
    const list = [makeSaved(2), makeSaved(1)];
    writeSaved(list, s);
    expect(readSaved(s)).toEqual(list);
  });

  it('손상된 JSON은 빈 배열이 된다', () => {
    const s = new MemoryStorage();
    s.setItem(STORAGE_KEYS.saved, '{not json');
    expect(readSaved(s)).toEqual([]);
    s.setItem(STORAGE_KEYS.saved, '{"a":1}');
    expect(readSaved(s)).toEqual([]);
  });

  it('항목 일부가 손상되면 유효한 항목만 남기고 범위 밖 값은 클램프한다', () => {
    const s = new MemoryStorage();
    s.setItem(
      STORAGE_KEYS.saved,
      JSON.stringify([
        null,
        'junk',
        { id: 'no-recipe' },
        {
          id: 'ok',
          createdAt: 5,
          recipe: { energy: 999, temperature: -10, brightness: 50, weight: 'x', seed: 70000 },
          name: '',
          note: 'n'.repeat(80),
        },
      ]),
    );
    const list = readSaved(s);
    expect(list).toHaveLength(1);
    expect(list[0]!.id).toBe('ok');
    expect(list[0]!.recipe).toEqual({ energy: 100, temperature: 0, brightness: 50, weight: 50, seed: 65535 });
    expect(list[0]!.name).toBe(moodName(list[0]!.recipe));
    expect(Array.from(list[0]!.note)).toHaveLength(80);
  });

  it('30개를 넘겨 저장하면 30개로 자른다', () => {
    const s = new MemoryStorage();
    const many = Array.from({ length: 40 }, (_, i) => makeSaved(i));
    writeSaved(many, s);
    expect(readSaved(s)).toHaveLength(30);
    expect(s.getItem(STORAGE_KEYS.saved)).not.toBeNull();
  });

  it('clearSaved는 saved만 지운다', () => {
    const s = new MemoryStorage();
    writeSaved([makeSaved(1)], s);
    writeSettings(DEFAULT_SETTINGS, s);
    clearSaved(s);
    expect(readSaved(s)).toEqual([]);
    expect(s.getItem(STORAGE_KEYS.settings)).not.toBeNull();
  });

  it('normalizeSavedMood는 id·createdAt이 없으면 기본값을 채운다', () => {
    const mood = normalizeSavedMood({ recipe }, 777);
    expect(mood).not.toBeNull();
    expect(mood!.id).toBe('mood-777');
    expect(mood!.createdAt).toBe(777);
    expect(mood!.name).toBe(moodName(recipe));
  });
});

describe('저장소: settings', () => {
  it('기본 설정은 설계 문서와 v2.0 확장 값을 포함한다', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      volume: 60,
      pauseWhenHidden: true,
      reducedMotion: false,
      quality: 'high',
      showDateOnCard: true,
      soundOnByDefault: false,
      instrument: 'musicbox',
      language: 'ko',
      cardTemplate: 'classic',
      cardQr: true,
      sceneTheme: 'hill',
      layers: { pad: true, melody: true, bell: true, drone: true, noise: true },
    });
  });

  it('쓰고 읽으면 유지된다', () => {
    const s = new MemoryStorage();
    writeSettings(
      { ...DEFAULT_SETTINGS, volume: 25, reducedMotion: true, quality: 'low', instrument: 'epiano' },
      s,
    );
    const read = readSettings(s);
    expect(read.volume).toBe(25);
    expect(read.reducedMotion).toBe(true);
    expect(read.quality).toBe('low');
    expect(read.instrument).toBe('epiano');
  });

  it('손상된 값·범위 밖 값은 기본값과 클램프로 대체한다', () => {
    const s = new MemoryStorage();
    s.setItem(STORAGE_KEYS.settings, '{broken');
    expect(readSettings(s)).toEqual(DEFAULT_SETTINGS);

    s.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({
        volume: 999,
        pauseWhenHidden: 'yes',
        quality: 'ultra',
        instrument: 'guitar',
        soundOnByDefault: true,
      }),
    );
    const read = readSettings(s);
    expect(read.volume).toBe(100);
    expect(read.pauseWhenHidden).toBe(true);
    expect(read.quality).toBe('high');
    expect(read.instrument).toBe('musicbox');
    expect(read.soundOnByDefault).toBe(false);
  });

  it('normalizeSettings는 소리 자동 재생을 항상 끈다', () => {
    const s = normalizeSettings({ soundOnByDefault: true, volume: -10 });
    expect(s.soundOnByDefault).toBe(false);
    expect(s.volume).toBe(0);
  });
});

describe('저장소: current', () => {
  const current: CurrentMood = { ...recipe, name: '축축한 새벽', note: '한 줄 메모', nameLocked: false };

  it('자동 이름 상태로 저장하면 읽을 때 이름을 다시 계산한다', () => {
    const s = new MemoryStorage();
    writeCurrent({ ...current, name: '직접 바꾼 이름', nameLocked: false }, s);
    const loaded = readCurrent(moodName, s);
    expect(loaded).not.toBeNull();
    expect(loaded!.name).toBe(moodName(recipe));
    expect(loaded!.nameLocked).toBe(false);
    expect(loaded!.note).toBe('한 줄 메모');
    expect(loaded!.seed).toBe(0x1a2b);
  });

  it('이름을 고정하면 그 이름을 유지한다', () => {
    const s = new MemoryStorage();
    writeCurrent({ ...current, name: '내가 붙인 이름', nameLocked: true }, s);
    const loaded = readCurrent(moodName, s);
    expect(loaded!.name).toBe('내가 붙인 이름');
    expect(loaded!.nameLocked).toBe(true);
  });

  it('손상된 데이터는 null을 돌려준다', () => {
    const s = new MemoryStorage();
    s.setItem(STORAGE_KEYS.current, 'oops');
    expect(readCurrent(moodName, s)).toBeNull();
    expect(normalizeCurrent(null)).toBeNull();
    expect(normalizeCurrent([])).toBeNull();
  });

  it('nameLocked가 빠진 예전 데이터도 받아들인다', () => {
    const loaded = normalizeCurrent(
      { energy: 60, temperature: 40, brightness: 35, weight: 70, seed: 5, name: '예전 이름', note: '' },
      moodName,
    );
    expect(loaded!.nameLocked).toBe(false);
    expect(loaded!.name).toBe(moodName({ energy: 60, temperature: 40, brightness: 35, weight: 70, seed: 5 }));
  });
});

describe('저장소: received', () => {
  function received(i: number): ReceivedMood {
    return {
      id: `r${i}`,
      code: `#m=1.60.40.35.70.${i.toString(36)}`,
      receivedAt: 5000 + i,
      recipe,
      name: '축축한 새벽',
    };
  }

  it('같은 코드는 하나만 유지하고 최신이 앞에 온다', () => {
    let list: ReceivedMood[] = [];
    list = appendReceived(list, received(1));
    list = appendReceived(list, received(2));
    list = appendReceived(list, { ...received(1), receivedAt: 9000 });
    expect(list).toHaveLength(2);
    expect(list[0]!.code).toBe(received(1).code);
    expect(list[0]!.receivedAt).toBe(9000);
    expect(list[1]!.code).toBe(received(2).code);
  });

  it('최대 30개까지만 보관한다', () => {
    let list: ReceivedMood[] = [];
    for (let i = 0; i < 40; i += 1) list = appendReceived(list, received(i));
    expect(list).toHaveLength(30);
    expect(list[0]!.id).toBe('r39');
  });

  it('쓰고 읽기, 손상 데이터 대체', () => {
    const s = new MemoryStorage();
    writeReceived([received(3)], s);
    expect(readReceived(s)).toHaveLength(1);
    s.setItem(STORAGE_KEYS.received, '[[[');
    expect(readReceived(s)).toEqual([]);
  });
});

describe('저장소: 전체 삭제', () => {
  it('clearAll은 모든 키를 지운다', () => {
    const s = new MemoryStorage();
    writeSaved([makeSaved(1)], s);
    writeSettings(DEFAULT_SETTINGS, s);
    writeCurrent({ ...recipe, name: 'x', note: '', nameLocked: false }, s);
    writeReceived([], s);
    expect(s.length).toBe(4);
    clearAll(s);
    expect(s.length).toBe(0);
    expect(readSaved(s)).toEqual([]);
    expect(readSettings(s)).toEqual(DEFAULT_SETTINGS);
    expect(readCurrent(moodName, s)).toBeNull();
  });

  it('저장소에 접근할 수 없어도 기본값으로 동작한다', () => {
    expect(readSaved(null)).toEqual([]);
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(readCurrent(moodName, null)).toBeNull();
    expect(() => writeSaved([], null)).not.toThrow();
    expect(() => writeSettings(DEFAULT_SETTINGS, null)).not.toThrow();
  });
});

describe('저장소 v1.1: 스키마 마이그레이션·호흡 기록·온보딩', () => {
  it('v1 설정(언어 없음)을 읽으면 언어가 ko로 보정된다', () => {
    const s = new MemoryStorage();
    s.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ volume: 70, pauseWhenHidden: true, instrument: 'epiano' }),
    );
    expect(readSettings(s).language).toBe('ko');
    expect(readSettings(s).volume).toBe(70);
    expect(normalizeSettings({ language: 'fr' }).language).toBe('ko');
    expect(normalizeSettings({ language: 'ja' }).language).toBe('ja');
  });

  it('migrateStorage는 스키마 표시가 없으면 정규화해 다시 쓰고 2로 표시한다', () => {
    const s = new MemoryStorage();
    s.setItem(
      STORAGE_KEYS.saved,
      JSON.stringify([
        {
          id: 'a',
          createdAt: 10,
          recipe: { energy: 999, temperature: 20, brightness: 30, weight: 40, seed: 5 },
          name: '테스트',
          note: '메모',
        },
      ]),
    );
    s.setItem(STORAGE_KEYS.settings, JSON.stringify({ volume: 300 }));
    s.setItem(
      STORAGE_KEYS.current,
      JSON.stringify({
        energy: 50,
        temperature: 50,
        brightness: 50,
        weight: 50,
        seed: 9,
        name: '이름',
        note: '',
        nameLocked: false,
      }),
    );
    expect(migrateStorage(s)).toBe(true);
    expect(s.getItem(STORAGE_KEYS.schema)).toBe(String(SCHEMA_VERSION));
    expect(readSaved(s)[0]!.recipe.energy).toBe(100);
    expect(readSettings(s).volume).toBe(100);
    expect(readSettings(s).language).toBe('ko');
    expect(readCurrent(moodName, s)!.seed).toBe(9);
    expect(migrateStorage(s)).toBe(false);
  });

  it('호흡 기록: 최신순 최대 20개, 메모는 60자로 제한', () => {
    let list = readBreathLog(null);
    expect(list).toEqual([]);
    for (let i = 0; i < 25; i += 1) {
      list = appendBreathLog(list, {
        at: 1000 + i,
        pattern: i % 2 === 0 ? '4-6' : 'box',
        seconds: 30 + i,
        note: '가'.repeat(80),
      });
    }
    expect(list).toHaveLength(20);
    expect(list[0]!.at).toBe(1024);
    const s = new MemoryStorage();
    writeBreathLog(list, s);
    const loaded = readBreathLog(s);
    expect(loaded).toHaveLength(20);
    expect(Array.from(loaded[0]!.note)).toHaveLength(60);
    s.setItem(STORAGE_KEYS.breathLog, 'not json');
    expect(readBreathLog(s)).toEqual([]);
  });

  it('온보딩 플래그 읽기/쓰기', () => {
    const s = new MemoryStorage();
    expect(isOnboarded(s)).toBe(false);
    setOnboarded(true, s);
    expect(isOnboarded(s)).toBe(true);
    setOnboarded(false, s);
    expect(isOnboarded(s)).toBe(false);
  });
});

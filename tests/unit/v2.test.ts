import { describe, expect, it, vi } from 'vitest';
import { parseRoute } from '../../src/app/router';
import { AppStore } from '../../src/app/store';
import { deriveAudioParams } from '../../src/audio/mapping';
import { generateBar, generateCounterLine } from '../../src/audio/schedule';
import { getTeacherContent, TEACHER_CONTENT } from '../../src/content/teacher';
import {
  breathAt,
  breathPatternFromCustom,
  DEFAULT_BREATH_CUSTOM,
  getBreathPattern,
  normalizeBreathCustom,
} from '../../src/domain/breathing';
import { PRESET_PACKS, curatedName } from '../../src/domain/curated';
import { dailyRecipe, localDateKey } from '../../src/domain/daily';
import { decodeJourney, encodeJourney, journeyDuration, journeyRecipeAt } from '../../src/domain/journey';
import { buildRelayUrl, decodeRelay, encodeRelay, relayMix } from '../../src/domain/relay';
import { closestSaved, recipeDistance } from '../../src/domain/similar';
import type { MoodRecipe, SavedMood } from '../../src/domain/types';
import { embedSnippet } from '../../src/ui/embed';
import { parseBoardCodes, summarizeBoard } from '../../src/ui/class-board';
import { dictationResult, randomDictationTarget } from '../../src/ui/dictation';
import { wallpaperFilename, WALLPAPER_DIMENSIONS } from '../../src/export/wallpaper';
import { videoFilename } from '../../src/export/video';
import {
  DEFAULT_SETTINGS,
  normalizeLayers,
  normalizeSettings,
  readBreathCustom,
  readLastBackup,
  readUserPresets,
  writeBreathCustom,
  writeLastBackup,
  writeUserPresets,
} from '../../src/storage/local';
import { createBackup, mergePresets, parseBackup } from '../../src/storage/backup';

const base: MoodRecipe = { energy: 30, temperature: 40, brightness: 50, weight: 60, seed: 123 };
const other: MoodRecipe = { energy: 80, temperature: 70, brightness: 20, weight: 30, seed: 456 };

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

function savedMood(id: string, recipe: MoodRecipe, createdAt = 1): SavedMood {
  return { id, createdAt, recipe, name: `기분 ${id}`, note: '' };
}

describe('v2.0 오늘의 무드', () => {
  it('같은 날짜는 같은 레시피, 범위와 5 단위를 지킨다', () => {
    const a = dailyRecipe('2026-12-29');
    expect(dailyRecipe('2026-12-29')).toEqual(a);
    expect(dailyRecipe('2026-12-30')).not.toEqual(a);
    for (const key of ['energy', 'temperature', 'brightness', 'weight'] as const) {
      expect(a[key]).toBeGreaterThanOrEqual(15);
      expect(a[key]).toBeLessThanOrEqual(85);
      expect(a[key] % 5).toBe(0);
    }
    expect(a.seed).toBeGreaterThanOrEqual(0);
    expect(a.seed).toBeLessThanOrEqual(65535);
    expect(localDateKey(new Date(2026, 11, 9))).toBe('2026-12-09');
  });
});

describe('v2.0 기분 릴레이', () => {
  it('인코딩·디코딩 왕복과 평균 기분', () => {
    const code = encodeRelay(base, other);
    expect(code.startsWith('#r=1.')).toBe(true);
    const decoded = decodeRelay(code);
    expect(decoded?.mine).toEqual({ ...base, energy: 30, temperature: 40, brightness: 50, weight: 60 });
    expect(decoded?.reply.seed).toBe(456);
    const mixed = relayMix(decoded!);
    expect(mixed.energy).toBe(55);
    expect(mixed.temperature).toBe(55);
    expect(mixed.brightness).toBe(35);
    expect(mixed.weight).toBe(45);
    const url = buildRelayUrl('https://example.test/app/?x=1#studio', base, other);
    expect(new URL(url).hash.startsWith('#r=1.')).toBe(true);
  });

  it('잘못된 릴레이 코드는 null이고 라우터는 invalidShare로 보낸다', () => {
    for (const bad of [
      '',
      '#r=2.1.2.3.4.5.1.2.3.4.5',
      '#r=1.bad',
      '#m=1.30.40.50.60.1',
      '#r=1.30.40.50.60.1',
    ]) {
      expect(decodeRelay(bad)).toBeNull();
    }
    const ok = parseRoute('#r=1.30.40.50.60.3f.80.70.20.30.co');
    expect(ok.view).toBe('relay');
    if (ok.view === 'relay') expect(ok.payload?.mine.energy).toBe(30);
    expect(parseRoute('#r=1.bad')).toEqual({ view: 'studio', invalidShare: true });
  });
});

describe('v2.0 기분 여정', () => {
  it('2~5개 레시피와 구간 길이를 왕복 인코딩한다', () => {
    const code = encodeJourney([base, other, base], 30);
    expect(code.startsWith('#j=1.30.')).toBe(true);
    const decoded = decodeJourney(code);
    expect(decoded?.segmentSec).toBe(30);
    expect(decoded?.waypoints).toHaveLength(3);
    expect(decoded?.waypoints[1]?.energy).toBe(80);
    expect(decodeJourney(encodeJourney([base, other]))).not.toBeNull();
    expect(decodeJourney(encodeJourney([base]))).toBeNull();
    expect(decodeJourney(encodeJourney([base, other, base, other, base, base]))?.waypoints).toHaveLength(5);
    expect(decodeJourney('#j=1.30.bad')).toBeNull();
    expect(decodeJourney('#j=9.30.' + '1.2.3.4.5_6.7.8.9.a')).toBeNull();
    const route = parseRoute(code);
    expect(route.view).toBe('journey');
    if (route.view === 'journey') expect(route.payload?.waypoints).toHaveLength(3);
    expect(parseRoute('#j=1.30.bad')).toEqual({ view: 'studio', invalidShare: true });
    expect(parseRoute('#journey')).toEqual({ view: 'journey' });
  });

  it('구간의 70%는 머물고 마지막 30%에서 다음 기분으로 보간한다', () => {
    const wps = [base, other];
    const atStart = journeyRecipeAt(wps, 0, 30, false)!;
    expect(atStart).toEqual(base);
    const held = journeyRecipeAt(wps, 20, 30, false)!;
    expect(held).toEqual(base);
    const mid = journeyRecipeAt(wps, 25.5, 30, false)!;
    expect(mid.energy).toBeGreaterThan(30);
    expect(mid.energy).toBeLessThan(80);
    expect(mid.seed).toBe(base.seed);
    const end = journeyRecipeAt(wps, 60, 30, false)!;
    expect(end).toEqual(other);
    const looped = journeyRecipeAt(wps, 60, 30, true)!;
    expect(looped.seed).toBe(base.seed);
    expect(journeyDuration(3, 30)).toBe(90);
    expect(journeyRecipeAt([], 0, 30)).toBeNull();
  });
});

describe('v2.0 비슷한 기분·반 보드·딕테이션', () => {
  it('4축 거리와 가장 가까운 저장 기분', () => {
    expect(recipeDistance(base, { ...base, energy: 40 })).toBe(10);
    const list = [savedMood('far', other, 1), savedMood('near', { ...base, energy: 35 }, 2)];
    expect(closestSaved(base, list)?.id).toBe('near');
    expect(closestSaved(base, [])).toBeNull();
    // 동률이면 더 최근
    const tie = [savedMood('old', { ...base, energy: 40 }, 1), savedMood('new', { ...base, energy: 20 }, 2)];
    expect(closestSaved(base, tie)?.id).toBe('new');
  });

  it('우리 반 기분 보드 파싱·요약', () => {
    const input = '#m=1.30.40.50.60.3f\n#m=1.80.70.20.30.co invalid, #m=1.30.40.50.60.3f';
    const parsed = parseBoardCodes(input);
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.invalid).toBe(1);
    const summary = summarizeBoard(parsed.entries)!;
    expect(summary.count).toBe(2);
    expect(summary.average.energy).toBe(55);
    expect(summary.perAxis.temperature).toEqual({ average: 55, min: 40, max: 70 });
    expect(summarizeBoard([])).toBeNull();
  });

  it('무드 딕테이션 격차 계산과 목표 생성', () => {
    const result = dictationResult(base, { energy: 40, temperature: 40, brightness: 40, weight: 60 });
    expect(result.perAxis.energy.diff).toBe(10);
    expect(result.perAxis.brightness.diff).toBe(10);
    expect(result.averageGap).toBe(5);
    for (let i = 0; i < 20; i += 1) {
      const target = randomDictationTarget();
      for (const key of ['energy', 'temperature', 'brightness', 'weight'] as const) {
        expect(target[key]).toBeGreaterThanOrEqual(15);
        expect(target[key]).toBeLessThanOrEqual(85);
        expect(target[key] % 5).toBe(0);
      }
    }
  });
});

describe('v2.0 설정·저장소·백업 확장', () => {
  it('normalizeSettings는 새 필드를 보정한다', () => {
    const s = normalizeSettings({
      cardTemplate: 'diary',
      cardQr: false,
      sceneTheme: 'sea',
      layers: { pad: false, melody: 'x' },
    });
    expect(s.cardTemplate).toBe('diary');
    expect(s.cardQr).toBe(false);
    expect(s.sceneTheme).toBe('sea');
    expect(s.layers).toEqual({ pad: false, melody: true, bell: true, drone: true, noise: true });
    expect(normalizeSettings({ cardTemplate: 'weird', sceneTheme: 'moon' }).cardTemplate).toBe('classic');
    expect(normalizeSettings({ sceneTheme: 'moon' }).sceneTheme).toBe('hill');
    expect(normalizeLayers(null)).toEqual(DEFAULT_SETTINGS.layers);
  });

  it('사용자 프리셋은 최대 8개, 손상 항목은 버린다', () => {
    const s = new MemoryStorage();
    expect(readUserPresets(s)).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`,
      name: `프리셋 ${i}`,
      recipe: { ...base, seed: i },
    }));
    writeUserPresets(many, s);
    const loaded = readUserPresets(s);
    expect(loaded).toHaveLength(8);
    expect(loaded[0]?.id).toBe('p0');
    s.setItem(
      'mood-synth:v1:presets',
      JSON.stringify([null, { name: 'x' }, { id: 'ok', name: ' 좋은 ', recipe: base }]),
    );
    expect(readUserPresets(s)).toHaveLength(1);
    expect(readUserPresets(s)[0]?.name).toBe('좋은');
  });

  it('마지막 백업 시각과 사용자 호흡 패턴 저장', () => {
    const s = new MemoryStorage();
    expect(readLastBackup(s)).toBeNull();
    writeLastBackup(123456, s);
    expect(readLastBackup(s)).toBe(123456);
    expect(readBreathCustom(s)).toEqual(DEFAULT_BREATH_CUSTOM);
    writeBreathCustom({ inhale: 5, holdIn: 2, exhale: 8, holdOut: 1 }, s);
    expect(readBreathCustom(s)).toEqual({ inhale: 5, holdIn: 2, exhale: 8, holdOut: 1 });
  });

  it('백업에 프리셋을 포함하고 예전 백업(프리셋 없음)도 읽는다', () => {
    const presets = [{ id: 'p1', name: '내 기분', recipe: base }];
    const backup = createBackup({ saved: [], received: [], presets, settings: DEFAULT_SETTINGS }, 5000);
    expect(backup.version).toBe(1);
    expect(backup.presets).toHaveLength(1);
    const parsed = parseBackup(JSON.parse(JSON.stringify(backup)))!;
    expect(parsed.presets).toHaveLength(1);
    const legacy = parseBackup({
      format: 'mood-synth-backup',
      version: 1,
      saved: [],
      received: [],
      settings: DEFAULT_SETTINGS,
    })!;
    expect(legacy.presets).toEqual([]);
    const merged = mergePresets(presets, [
      { id: 'p1', name: '중복', recipe: other },
      { id: 'p2', name: '새것', recipe: other },
    ]);
    expect(merged.added).toBe(1);
    expect(merged.list).toHaveLength(2);
    expect(merged.list[0]?.name).toBe('내 기분');
  });

  it('AppStore.setAxisLive는 상태를 즉시 바꾸고 저장은 flush 때 확정한다', () => {
    vi.useFakeTimers();
    try {
      const storage = new MemoryStorage();
      const store = new AppStore({ storage });
      store.setAxisLive('energy', 77);
      expect(store.state.recipe.energy).toBe(77);
      expect(storage.getItem('mood-synth:v1:current')).toBeNull();
      store.flushPersist();
      const saved = JSON.parse(storage.getItem('mood-synth:v1:current') || '{}');
      expect(saved.energy).toBe(77);
      store.setAxisLive('energy', 66);
      vi.advanceTimersByTime(200);
      expect(JSON.parse(storage.getItem('mood-synth:v1:current') || '{}').energy).toBe(66);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('v2.0 호흡 커스텀 패턴', () => {
  it('값을 1~12초(참기는 0~12)로 정리하고 0초 단계는 뺀다', () => {
    expect(normalizeBreathCustom({ inhale: 99, holdIn: -3, exhale: 'x', holdOut: 2.4 })).toEqual({
      inhale: 12,
      holdIn: 0,
      exhale: 6,
      holdOut: 2,
    });
    const p = breathPatternFromCustom({ inhale: 5, holdIn: 0, exhale: 7, holdOut: 0 });
    expect(p.id).toBe('custom');
    expect(p.phases.map((phase) => phase.kind)).toEqual(['inhale', 'exhale']);
    expect(p.cycleSeconds).toBe(12);
    expect(breathAt(p, 6).phase.kind).toBe('exhale');
    expect(getBreathPattern('custom', { inhale: 3, holdIn: 1, exhale: 4, holdOut: 0 }).cycleSeconds).toBe(8);
    expect(getBreathPattern('custom').cycleSeconds).toBe(10);
  });
});

describe('v2.0 오디오·시각·내보내기 확장', () => {
  it('카운터 멜로디는 결정적이고 낮은 벨로시티·step 0/8만 쓴다', () => {
    let nonEmpty = 0;
    for (let seed = 0; seed < 20; seed += 1) {
      const line = generateCounterLine(seed, 'Cmajor', seed);
      expect(generateCounterLine(seed, 'Cmajor', seed)).toEqual(line);
      if (line.length > 0) nonEmpty += 1;
      for (const note of line) {
        expect([0, 8]).toContain(note.step);
        expect(note.velocity).toBeGreaterThanOrEqual(0.48);
        expect(note.velocity).toBeLessThanOrEqual(0.64);
        expect(note.degree).toBeGreaterThanOrEqual(0);
        expect(note.degree).toBeLessThanOrEqual(6);
      }
    }
    expect(nonEmpty).toBeGreaterThan(5);
  });

  it('모티프 변주: 4~7마디도 결정적이고 첫 박 step 0을 포함한다', () => {
    for (let seed = 0; seed < 10; seed += 1) {
      for (let bar = 4; bar < 8; bar += 1) {
        const notes = generateBar(seed, 'Aminor', bar, 4);
        expect(notes).toHaveLength(4);
        expect(notes[0]?.step).toBe(0);
        expect(generateBar(seed, 'Aminor', bar, 4)).toEqual(notes);
      }
    }
  });

  it('v2.0 파일 이름·임베드·월페이퍼 크기', () => {
    const date = new Date(2026, 11, 29, 12, 0);
    expect(videoFilename(date, 'video/mp4;codecs=avc1')).toBe('mood-synth_20261229.mp4');
    expect(videoFilename(date)).toBe('mood-synth_20261229.webm');
    expect(wallpaperFilename(date, 'desktop')).toBe('mood-synth-wallpaper_desktop_20261229.png');
    expect(WALLPAPER_DIMENSIONS.phone).toEqual({ width: 1170, height: 2532 });
    expect(WALLPAPER_DIMENSIONS.desktop).toEqual({ width: 1920, height: 1080 });
    const snippet = embedSnippet('https://example.test/#m=1.30.40.50.60.1', 'Mood "Synth"');
    expect(snippet).toContain('<iframe');
    expect(snippet).toContain('loading="lazy"');
    expect(snippet).toContain('Mood &quot;Synth&quot;');
  });

  it('큐레이션 팩: 계절·상황 8종과 3개 언어 이름', () => {
    const all = PRESET_PACKS.flatMap((pack) => pack.presets);
    expect(PRESET_PACKS.map((pack) => pack.id)).toEqual(['season', 'moment']);
    expect(all).toHaveLength(8);
    expect(new Set(all.map((p) => p.id)).size).toBe(8);
    for (const preset of all) {
      for (const locale of ['ko', 'en', 'ja'] as const)
        expect(curatedName(preset, locale).length).toBeGreaterThan(1);
    }
  });

  it('교사 자료는 3개 언어 모두 같은 구조를 가진다', () => {
    for (const locale of ['ko', 'en', 'ja'] as const) {
      const c = getTeacherContent(locale);
      expect(c.axisRows).toHaveLength(4);
      expect(c.questions).toHaveLength(5);
      expect(c.curriculumLinks).toHaveLength(12);
      expect(c.lessonPlan).toHaveLength(5);
      expect(c.rubric).toHaveLength(4);
      expect(c.worksheetPrompts).toHaveLength(6);
      expect(c.subjectSheets.map((s) => s.id)).toEqual(['science', 'korean', 'english']);
      expect(c.subjectSheets.every((s) => s.activities.length >= 3)).toBe(true);
      expect(c.diary.fields.mood.length).toBeGreaterThan(0);
    }
    expect(Object.keys(TEACHER_CONTENT)).toEqual(['ko', 'en', 'ja']);
  });

  it('라우터는 새 화면(#map, #journey, #relay)을 해석한다', () => {
    expect(parseRoute('#map')).toEqual({ view: 'map' });
    expect(parseRoute('#relay')).toEqual({ view: 'relay' });
    expect(parseRoute('')).toEqual({ view: 'studio' });
  });

  it('레이어 설정이 파라미터 계산과 무관하게 기본값을 유지한다', () => {
    expect(deriveAudioParams(base).bpm).toBeGreaterThan(50);
    expect(DEFAULT_SETTINGS.layers.noise).toBe(true);
  });
});

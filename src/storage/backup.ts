import { MAX_SAVED, MAX_USER_PRESETS } from '../domain/recipe';
import type { ReceivedMood, SavedMood, Settings, UserPreset } from '../domain/types';
import {
  DEFAULT_SETTINGS,
  normalizeReceived,
  normalizeSavedMood,
  normalizeSettings,
  normalizeUserPreset,
} from './local';

export const BACKUP_FORMAT = 'mood-synth-backup';
export const BACKUP_VERSION = 1;

export interface BackupData {
  saved: SavedMood[];
  received: ReceivedMood[];
  settings: Settings;
  presets?: UserPreset[];
}

export interface BackupFile extends BackupData {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  presets: UserPreset[];
}

export interface ParsedBackup extends BackupData {
  presets: UserPreset[];
  skipped: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 현재 데이터로 백업 객체를 만든다(내보내기용). */
export function createBackup(data: BackupData, now = Date.now()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    saved: data.saved
      .map((m) => normalizeSavedMood(m))
      .filter((m): m is SavedMood => m !== null)
      .slice(0, MAX_SAVED),
    received: data.received
      .map((m) => normalizeReceived(m))
      .filter((m): m is ReceivedMood => m !== null)
      .slice(0, MAX_SAVED),
    presets: (data.presets ?? [])
      .map((p, i) => normalizeUserPreset(p, i))
      .filter((p): p is UserPreset => p !== null)
      .slice(0, MAX_USER_PRESETS),
    settings: normalizeSettings(data.settings),
  };
}

/**
 * 백업 JSON을 검증해 데이터로 되돌린다. 형식·버전이 다르면 null.
 * 항목 일부가 손상되면 유효한 항목만 남기고 skipped에 개수를 센다.
 */
export function parseBackup(raw: unknown): ParsedBackup | null {
  if (!isRecord(raw)) return null;
  if (raw.format !== BACKUP_FORMAT) return null;
  if (raw.version !== BACKUP_VERSION) return null;
  if (!Array.isArray(raw.saved) || !Array.isArray(raw.received)) return null;

  let skipped = 0;
  const saved: SavedMood[] = [];
  for (const item of raw.saved) {
    const mood = normalizeSavedMood(item);
    if (!mood) {
      skipped += 1;
      continue;
    }
    if (saved.length < MAX_SAVED) saved.push(mood);
    else skipped += 1;
  }
  const received: ReceivedMood[] = [];
  for (const item of raw.received) {
    const mood = normalizeReceived(item);
    if (!mood) {
      skipped += 1;
      continue;
    }
    if (received.length < MAX_SAVED) received.push(mood);
    else skipped += 1;
  }
  const presets: UserPreset[] = [];
  if (Array.isArray(raw.presets)) {
    for (const item of raw.presets) {
      const preset = normalizeUserPreset(item, presets.length);
      if (!preset) {
        skipped += 1;
        continue;
      }
      if (presets.length < MAX_USER_PRESETS) presets.push(preset);
      else skipped += 1;
    }
  }
  return {
    saved,
    received,
    presets,
    settings: raw.settings === undefined ? { ...DEFAULT_SETTINGS } : normalizeSettings(raw.settings),
    skipped,
  };
}

/** 사용자 프리셋 병합: 같은 id는 기존 유지, 최대 8개. */
export function mergePresets(
  existing: readonly UserPreset[],
  incoming: readonly UserPreset[],
): { list: UserPreset[]; added: number } {
  const byId = new Map<string, UserPreset>();
  for (const preset of existing) byId.set(preset.id, preset);
  const existingIds = new Set(byId.keys());
  for (const preset of incoming) {
    if (!byId.has(preset.id)) byId.set(preset.id, preset);
  }
  const list = [...byId.values()].slice(0, MAX_USER_PRESETS);
  let added = 0;
  for (const preset of list) if (!existingIds.has(preset.id)) added += 1;
  return { list, added };
}

/** 저장 목록 병합: 같은 id는 기존 유지, 최신순, 최대 30개. */
export function mergeSaved(
  existing: readonly SavedMood[],
  incoming: readonly SavedMood[],
): { list: SavedMood[]; added: number } {
  const existingIds = new Set(existing.map((m) => m.id));
  const byId = new Map<string, SavedMood>();
  for (const mood of existing) byId.set(mood.id, mood);
  for (const mood of incoming) {
    if (!byId.has(mood.id)) byId.set(mood.id, mood);
  }
  const list = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_SAVED);
  const kept = new Set(list.map((m) => m.id));
  let added = 0;
  for (const id of kept) {
    if (!existingIds.has(id)) added += 1;
  }
  return { list, added };
}

/** 받은 기분 병합: 같은 코드는 최신 receivedAt 유지, 최신순, 최대 30개. */
export function mergeReceived(
  existing: readonly ReceivedMood[],
  incoming: readonly ReceivedMood[],
): { list: ReceivedMood[]; added: number } {
  const existingCodes = new Set(existing.map((m) => m.code));
  const byCode = new Map<string, ReceivedMood>();
  for (const mood of existing) byCode.set(mood.code, mood);
  for (const mood of incoming) {
    const prev = byCode.get(mood.code);
    if (!prev || mood.receivedAt > prev.receivedAt) byCode.set(mood.code, mood);
  }
  const list = [...byCode.values()].sort((a, b) => b.receivedAt - a.receivedAt).slice(0, MAX_SAVED);
  const keptCodes = new Set(list.map((m) => m.code));
  let added = 0;
  for (const code of keptCodes) {
    if (!existingCodes.has(code)) added += 1;
  }
  return { list, added };
}

/** 백업 파일 이름: mood-synth-backup_YYYYMMDD.json */
export function backupFilename(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `mood-synth-backup_${y}${m}${d}.json`;
}

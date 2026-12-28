import { moodName, sanitizeMoodName, sanitizeNote } from '../domain/name';
import { MAX_SAVED, clampAxis, normalizeRecipe } from '../domain/recipe';
import { decodeShare } from '../domain/share';
import type {
  CurrentMood,
  InstrumentId,
  MoodRecipe,
  Quality,
  ReceivedMood,
  SavedMood,
  Settings,
} from '../domain/types';

export const STORAGE_KEYS = {
  saved: 'mood-synth:v1:saved',
  settings: 'mood-synth:v1:settings',
  current: 'mood-synth:v1:current',
  received: 'mood-synth:v1:received',
} as const;

export const DEFAULT_SETTINGS: Settings = {
  volume: 60,
  pauseWhenHidden: true,
  reducedMotion: false,
  quality: 'high',
  showDateOnCard: true,
  soundOnByDefault: false,
  instrument: 'musicbox',
};

const INSTRUMENTS: readonly InstrumentId[] = ['pad', 'musicbox', 'epiano'];

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readJson(storage: Storage | null, key: string): unknown {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(storage: Storage | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간이 가득 차거나 접근이 막혀도 앱은 계속 동작한다.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeSettings(raw: unknown): Settings {
  const src = isRecord(raw) ? raw : {};
  const volume = typeof src.volume === 'number' && Number.isFinite(src.volume) ? clampAxis(src.volume, 60) : 60;
  const quality: Quality = src.quality === 'low' ? 'low' : 'high';
  const instrument: InstrumentId = INSTRUMENTS.includes(src.instrument as InstrumentId)
    ? (src.instrument as InstrumentId)
    : 'musicbox';
  return {
    volume,
    pauseWhenHidden: typeof src.pauseWhenHidden === 'boolean' ? src.pauseWhenHidden : true,
    reducedMotion: typeof src.reducedMotion === 'boolean' ? src.reducedMotion : false,
    quality,
    showDateOnCard: typeof src.showDateOnCard === 'boolean' ? src.showDateOnCard : true,
    soundOnByDefault: false,
    instrument,
  };
}

export function normalizeSavedMood(raw: unknown, fallbackDate = 0): SavedMood | null {
  if (!isRecord(raw) || !isRecord(raw.recipe)) return null;
  const recipe = normalizeRecipe(raw.recipe);
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0
      ? raw.createdAt
      : fallbackDate;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `mood-${createdAt}`;
  const name = sanitizeMoodName(raw.name) || moodName(recipe);
  const note = sanitizeNote(raw.note);
  return { id, createdAt, recipe, name, note };
}

export function normalizeCurrent(
  raw: unknown,
  autoName: (recipe: MoodRecipe) => string = moodName,
): CurrentMood | null {
  if (!isRecord(raw)) return null;
  const recipe = normalizeRecipe(raw);
  const nameLocked = raw.nameLocked === true;
  const custom = sanitizeMoodName(raw.name);
  const name = nameLocked && custom ? custom : autoName(recipe);
  return {
    ...recipe,
    name,
    note: sanitizeNote(raw.note),
    nameLocked: nameLocked && custom.length > 0,
  };
}

export function normalizeReceived(raw: unknown, fallbackDate = 0): ReceivedMood | null {
  if (!isRecord(raw) || !isRecord(raw.recipe)) return null;
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  const recipe = (code ? decodeShare(code) : null) ?? normalizeRecipe(raw.recipe);
  const receivedAt =
    typeof raw.receivedAt === 'number' && Number.isFinite(raw.receivedAt) && raw.receivedAt > 0
      ? raw.receivedAt
      : fallbackDate;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `received-${receivedAt}`;
  return {
    id,
    code,
    receivedAt,
    recipe,
    name: sanitizeMoodName(raw.name) || moodName(recipe),
  };
}

export function readSaved(storage?: Storage | null): SavedMood[] {
  const raw = readJson(resolveStorage(storage), STORAGE_KEYS.saved);
  if (!Array.isArray(raw)) return [];
  const out: SavedMood[] = [];
  for (const item of raw) {
    const mood = normalizeSavedMood(item);
    if (mood) out.push(mood);
    if (out.length >= MAX_SAVED) break;
  }
  return out;
}

export function writeSaved(list: readonly SavedMood[], storage?: Storage | null): void {
  const clean: SavedMood[] = [];
  for (const item of list) {
    const mood = normalizeSavedMood(item);
    if (mood) clean.push(mood);
    if (clean.length >= MAX_SAVED) break;
  }
  writeJson(resolveStorage(storage), STORAGE_KEYS.saved, clean);
}

export function readSettings(storage?: Storage | null): Settings {
  return normalizeSettings(readJson(resolveStorage(storage), STORAGE_KEYS.settings));
}

export function writeSettings(settings: Settings, storage?: Storage | null): void {
  writeJson(resolveStorage(storage), STORAGE_KEYS.settings, normalizeSettings(settings));
}

export function readCurrent(
  autoName: (recipe: MoodRecipe) => string = moodName,
  storage?: Storage | null,
): CurrentMood | null {
  return normalizeCurrent(readJson(resolveStorage(storage), STORAGE_KEYS.current), autoName);
}

export function writeCurrent(current: CurrentMood, storage?: Storage | null): void {
  const recipe = normalizeRecipe(current);
  const normalized: CurrentMood = {
    ...recipe,
    name: sanitizeMoodName(current.name) || moodName(recipe),
    note: sanitizeNote(current.note),
    nameLocked: current.nameLocked === true,
  };
  writeJson(resolveStorage(storage), STORAGE_KEYS.current, normalized);
}

export function readReceived(storage?: Storage | null): ReceivedMood[] {
  const raw = readJson(resolveStorage(storage), STORAGE_KEYS.received);
  if (!Array.isArray(raw)) return [];
  const out: ReceivedMood[] = [];
  for (const item of raw) {
    const mood = normalizeReceived(item);
    if (mood) out.push(mood);
    if (out.length >= MAX_SAVED) break;
  }
  return out;
}

export function writeReceived(list: readonly ReceivedMood[], storage?: Storage | null): void {
  const clean: ReceivedMood[] = [];
  for (const item of list) {
    const mood = normalizeReceived(item);
    if (mood) clean.push(mood);
    if (clean.length >= MAX_SAVED) break;
  }
  writeJson(resolveStorage(storage), STORAGE_KEYS.received, clean);
}

/** 받은 기분 보관함: 같은 코드는 최신 한 개만, 최신순, 최대 30개. */
export function appendReceived(list: readonly ReceivedMood[], item: ReceivedMood): ReceivedMood[] {
  const next = [item, ...list.filter((entry) => entry.code !== item.code)];
  return next.slice(0, MAX_SAVED);
}

export function clearSaved(storage?: Storage | null): void {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    s.removeItem(STORAGE_KEYS.saved);
  } catch {
    // ignore
  }
}

export function clearAll(storage?: Storage | null): void {
  const s = resolveStorage(storage);
  if (!s) return;
  for (const key of Object.values(STORAGE_KEYS)) {
    try {
      s.removeItem(key);
    } catch {
      // ignore
    }
  }
}

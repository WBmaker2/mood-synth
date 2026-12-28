import {
  getBreathPattern,
  isBreathPatternId,
  normalizeBreathCustom,
  type BreathCustom,
  type BreathPatternId,
} from '../domain/breathing';
import { moodName, sanitizeMoodName, sanitizeNote } from '../domain/name';
import { MAX_SAVED, MAX_USER_PRESETS, clampAxis, normalizeRecipe } from '../domain/recipe';
import { decodeShare } from '../domain/share';
import type {
  CardTemplate,
  CurrentMood,
  InstrumentId,
  LayerMix,
  Locale,
  MoodRecipe,
  Quality,
  ReceivedMood,
  SavedMood,
  SceneTheme,
  Settings,
  UserPreset,
} from '../domain/types';

export const STORAGE_KEYS = {
  saved: 'mood-synth:v1:saved',
  settings: 'mood-synth:v1:settings',
  current: 'mood-synth:v1:current',
  received: 'mood-synth:v1:received',
  breathLog: 'mood-synth:v1:breath-log',
  onboarded: 'mood-synth:v1:onboarded',
  schema: 'mood-synth:schema',
  userPresets: 'mood-synth:v1:presets',
  lastBackup: 'mood-synth:v1:last-backup',
  breathCustom: 'mood-synth:v1:breath-custom',
} as const;

export const SCHEMA_VERSION = 2;

export const DEFAULT_LAYERS: LayerMix = {
  pad: true,
  melody: true,
  bell: true,
  drone: true,
  noise: true,
};

export const DEFAULT_SETTINGS: Settings = {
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
  layers: { ...DEFAULT_LAYERS },
};

export interface BreathLogEntry {
  at: number;
  pattern: BreathPatternId;
  seconds: number;
  note: string;
}

const INSTRUMENTS: readonly InstrumentId[] = ['pad', 'musicbox', 'epiano'];
const LOCALES: readonly Locale[] = ['ko', 'en', 'ja'];
const CARD_TEMPLATES: readonly CardTemplate[] = ['classic', 'minimal', 'diary'];
const SCENE_THEMES: readonly SceneTheme[] = ['hill', 'sea', 'forest', 'city'];

export function normalizeLayers(raw: unknown): LayerMix {
  const src = isRecord(raw) ? raw : {};
  const flag = (key: keyof LayerMix): boolean =>
    typeof src[key] === 'boolean' ? (src[key] as boolean) : true;
  return {
    pad: flag('pad'),
    melody: flag('melody'),
    bell: flag('bell'),
    drone: flag('drone'),
    noise: flag('noise'),
  };
}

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

function clampText(input: unknown, max: number): string {
  if (typeof input !== 'string') return '';
  return Array.from(input.replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
}

export function normalizeSettings(raw: unknown): Settings {
  const src = isRecord(raw) ? raw : {};
  const volume =
    typeof src.volume === 'number' && Number.isFinite(src.volume) ? clampAxis(src.volume, 60) : 60;
  const quality: Quality = src.quality === 'low' ? 'low' : 'high';
  const instrument: InstrumentId = INSTRUMENTS.includes(src.instrument as InstrumentId)
    ? (src.instrument as InstrumentId)
    : 'musicbox';
  const language: Locale = LOCALES.includes(src.language as Locale) ? (src.language as Locale) : 'ko';
  const cardTemplate: CardTemplate = CARD_TEMPLATES.includes(src.cardTemplate as CardTemplate)
    ? (src.cardTemplate as CardTemplate)
    : 'classic';
  const sceneTheme: SceneTheme = SCENE_THEMES.includes(src.sceneTheme as SceneTheme)
    ? (src.sceneTheme as SceneTheme)
    : 'hill';
  return {
    volume,
    pauseWhenHidden: typeof src.pauseWhenHidden === 'boolean' ? src.pauseWhenHidden : true,
    reducedMotion: typeof src.reducedMotion === 'boolean' ? src.reducedMotion : false,
    quality,
    showDateOnCard: typeof src.showDateOnCard === 'boolean' ? src.showDateOnCard : true,
    soundOnByDefault: false,
    instrument,
    language,
    cardTemplate,
    cardQr: typeof src.cardQr === 'boolean' ? src.cardQr : true,
    sceneTheme,
    layers: normalizeLayers(src.layers),
  };
}

/** 사용자 프리셋 정리: id·이름·레시피 범위 보정. */
export function normalizeUserPreset(raw: unknown, index = 0): UserPreset | null {
  if (!isRecord(raw) || !isRecord(raw.recipe)) return null;
  const recipe = normalizeRecipe(raw.recipe);
  const name = sanitizeMoodName(raw.name);
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 80)
      : `preset-${index}-${recipe.seed}`;
  return { id, name: name || moodName(recipe), recipe };
}

export function readUserPresets(storage?: Storage | null): UserPreset[] {
  const raw = readJson(resolveStorage(storage), STORAGE_KEYS.userPresets);
  if (!Array.isArray(raw)) return [];
  const out: UserPreset[] = [];
  for (const item of raw) {
    const preset = normalizeUserPreset(item, out.length);
    if (preset) out.push(preset);
    if (out.length >= MAX_USER_PRESETS) break;
  }
  return out;
}

export function writeUserPresets(list: readonly UserPreset[], storage?: Storage | null): void {
  const clean: UserPreset[] = [];
  for (const item of list) {
    const preset = normalizeUserPreset(item, clean.length);
    if (preset) clean.push(preset);
    if (clean.length >= MAX_USER_PRESETS) break;
  }
  writeJson(resolveStorage(storage), STORAGE_KEYS.userPresets, clean);
}

export function readLastBackup(storage?: Storage | null): number | null {
  const raw = readJson(resolveStorage(storage), STORAGE_KEYS.lastBackup);
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null;
}

export function writeLastBackup(at: number, storage?: Storage | null): void {
  writeJson(resolveStorage(storage), STORAGE_KEYS.lastBackup, at);
}

export function readBreathCustom(storage?: Storage | null): BreathCustom {
  return normalizeBreathCustom(readJson(resolveStorage(storage), STORAGE_KEYS.breathCustom));
}

export function writeBreathCustom(custom: BreathCustom, storage?: Storage | null): void {
  writeJson(resolveStorage(storage), STORAGE_KEYS.breathCustom, normalizeBreathCustom(custom));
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
  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `received-${receivedAt}`;
  return {
    id,
    code,
    receivedAt,
    recipe,
    name: sanitizeMoodName(raw.name) || moodName(recipe),
  };
}

export function normalizeBreathLogEntry(raw: unknown, fallbackAt = 0): BreathLogEntry | null {
  if (!isRecord(raw)) return null;
  const pattern = isBreathPatternId(raw.pattern) ? raw.pattern : getBreathPattern(raw.pattern).id;
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? raw.at : fallbackAt;
  const seconds =
    typeof raw.seconds === 'number' && Number.isFinite(raw.seconds)
      ? Math.min(7200, Math.max(0, Math.round(raw.seconds)))
      : 0;
  const note = clampText(raw.note, 60);
  if (!note && seconds <= 0) return null;
  return { at, pattern, seconds, note };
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

export function readBreathLog(storage?: Storage | null): BreathLogEntry[] {
  const raw = readJson(resolveStorage(storage), STORAGE_KEYS.breathLog);
  if (!Array.isArray(raw)) return [];
  const out: BreathLogEntry[] = [];
  for (const item of raw) {
    const entry = normalizeBreathLogEntry(item);
    if (entry) out.push(entry);
    if (out.length >= 20) break;
  }
  return out;
}

export function writeBreathLog(list: readonly BreathLogEntry[], storage?: Storage | null): void {
  const clean: BreathLogEntry[] = [];
  for (const item of list) {
    const entry = normalizeBreathLogEntry(item);
    if (entry) clean.push(entry);
    if (clean.length >= 20) break;
  }
  writeJson(resolveStorage(storage), STORAGE_KEYS.breathLog, clean);
}

export function appendBreathLog(list: readonly BreathLogEntry[], entry: BreathLogEntry): BreathLogEntry[] {
  return [entry, ...list].slice(0, 20);
}

export function isOnboarded(storage?: Storage | null): boolean {
  const s = resolveStorage(storage);
  if (!s) return false;
  try {
    return s.getItem(STORAGE_KEYS.onboarded) === '1';
  } catch {
    return false;
  }
}

export function setOnboarded(value: boolean, storage?: Storage | null): void {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    if (value) s.setItem(STORAGE_KEYS.onboarded, '1');
    else s.removeItem(STORAGE_KEYS.onboarded);
  } catch {
    // ignore
  }
}

/**
 * 저장소 스키마 마이그레이션. v1(스키마 표시 없음) 데이터를 정규화해 다시 쓰고 2로 표시한다.
 * 반환값: 실제로 마이그레이션을 수행했는지 여부.
 */
export function migrateStorage(storage?: Storage | null): boolean {
  const s = resolveStorage(storage);
  if (!s) return false;
  let version = 0;
  try {
    version = Number(s.getItem(STORAGE_KEYS.schema) || '0') || 0;
  } catch {
    // 저장소 접근 불가 → 0으로 간주
  }
  if (version >= SCHEMA_VERSION) return false;
  try {
    const hasSaved = s.getItem(STORAGE_KEYS.saved) !== null;
    const hasReceived = s.getItem(STORAGE_KEYS.received) !== null;
    const hasSettings = s.getItem(STORAGE_KEYS.settings) !== null;
    if (hasSaved) writeSaved(readSaved(s), s);
    if (hasReceived) writeReceived(readReceived(s), s);
    if (hasSettings) writeSettings(readSettings(s), s);
    const current = readCurrent(moodName, s);
    if (current) writeCurrent(current, s);
    s.setItem(STORAGE_KEYS.schema, String(SCHEMA_VERSION));
  } catch {
    // 저장소 접근 불가 시 조용히 넘어간다.
  }
  return true;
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

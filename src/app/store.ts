import { moodName, sanitizeMoodName, sanitizeNote } from '../domain/name';
import { PRESETS, clampAxis, clampSeed, defaultRecipe, normalizeRecipe } from '../domain/recipe';
import { randomSeed } from '../domain/rng';
import { getLocale } from '../i18n';
import type { AxisKey, MoodRecipe, PresetId, Settings } from '../domain/types';
import { normalizeSettings, readCurrent, readSettings, writeCurrent, writeSettings } from '../storage/local';

export interface AppState {
  recipe: MoodRecipe;
  name: string;
  nameLocked: boolean;
  note: string;
  settings: Settings;
  playing: boolean;
  recording: boolean;
  /** 설정 또는 기기 접미사 설정을 합친 실제 모션 줄이기 상태 */
  reducedMotion: boolean;
  systemReducedMotion: boolean;
}

export interface StoreOptions {
  storage?: Storage | null;
  systemReducedMotion?: boolean;
}

export interface LoadMoodInput {
  recipe: MoodRecipe;
  name?: string;
  note?: string;
  nameLocked?: boolean;
}

type Listener = (state: AppState, prev: AppState) => void;

export function createInitialState(opts: StoreOptions = {}): AppState {
  const storage = opts.storage;
  const settings = readSettings(storage);
  const current = readCurrent((recipe) => moodName(recipe, getLocale()), storage);
  const systemReducedMotion = opts.systemReducedMotion ?? false;
  const recipe: MoodRecipe = current
    ? {
        energy: current.energy,
        temperature: current.temperature,
        brightness: current.brightness,
        weight: current.weight,
        seed: current.seed,
      }
    : defaultRecipe();
  return {
    recipe,
    name: current ? current.name : moodName(recipe, getLocale()),
    nameLocked: current ? current.nameLocked : false,
    note: current ? current.note : '',
    settings,
    playing: false,
    recording: false,
    reducedMotion: settings.reducedMotion || systemReducedMotion,
    systemReducedMotion,
  };
}

/**
 * 앱 상태 저장소. 모든 변경은 구독자에게 알리고 현재 작업 상태·설정을 localStorage에 즉시 저장한다.
 * (재생·녹화 상태는 저장하지 않는다.)
 */
export class AppStore {
  private readonly storage?: Storage | null;
  private listeners = new Set<Listener>();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  state: AppState;

  constructor(opts: StoreOptions = {}) {
    this.storage = opts.storage;
    this.state = createInitialState(opts);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private commit(patch: Partial<AppState>, persist: 'current' | 'settings' | 'none' = 'none'): void {
    const prev = this.state;
    const next = { ...prev, ...patch };
    this.state = next;
    if (persist === 'current') {
      writeCurrent(
        {
          ...next.recipe,
          name: next.name,
          note: next.note,
          nameLocked: next.nameLocked,
        },
        this.storage,
      );
    } else if (persist === 'settings') {
      writeSettings(next.settings, this.storage);
    }
    for (const listener of [...this.listeners]) listener(next, prev);
  }

  /** 여러 축을 한 번에 바꾼다(프리셋 애니메이션·슬라이더 공용). 자동 이름이면 이름도 다시 계산. */
  setAxes(patch: Partial<Record<AxisKey, number>>): void {
    const recipe = this.mergeAxes(patch);
    const name = this.state.nameLocked ? this.state.name : moodName(recipe, getLocale());
    this.commit({ recipe, name }, 'current');
  }

  private mergeAxes(patch: Partial<Record<AxisKey, number>>): MoodRecipe {
    const prev = this.state.recipe;
    return {
      ...prev,
      energy: patch.energy !== undefined ? clampAxis(patch.energy, prev.energy) : prev.energy,
      temperature:
        patch.temperature !== undefined ? clampAxis(patch.temperature, prev.temperature) : prev.temperature,
      brightness:
        patch.brightness !== undefined ? clampAxis(patch.brightness, prev.brightness) : prev.brightness,
      weight: patch.weight !== undefined ? clampAxis(patch.weight, prev.weight) : prev.weight,
    };
  }

  /**
   * 슬라이더 드래그용: 상태·화면·소리는 즉시 바뀌고 localStorage 저장만 150ms 뒤에 모아 쓴다.
   * change·pointerup·pagehide에서 flushPersist()를 부른다.
   */
  setAxesLive(patch: Partial<Record<AxisKey, number>>): void {
    const recipe = this.mergeAxes(patch);
    const name = this.state.nameLocked ? this.state.name : moodName(recipe, getLocale());
    this.commit({ recipe, name }, 'none');
    this.schedulePersist();
  }

  /** 디바운스된 현재 상태 저장을 즉시 기록한다. */
  flushPersist(): void {
    if (this.persistTimer === null) return;
    clearTimeout(this.persistTimer);
    this.persistTimer = null;
    this.persistCurrent();
  }

  private schedulePersist(): void {
    if (this.persistTimer !== null) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistCurrent();
    }, 150);
  }

  private persistCurrent(): void {
    const s = this.state;
    writeCurrent({ ...s.recipe, name: s.name, note: s.note, nameLocked: s.nameLocked }, this.storage);
  }

  setAxis(axis: AxisKey, value: number): void {
    this.setAxes({ [axis]: value });
  }

  setAxisLive(axis: AxisKey, value: number): void {
    this.setAxesLive({ [axis]: value });
  }

  applyPreset(id: PresetId): void {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) return;
    this.setAxes(preset.recipe);
  }

  setSeed(seed: number): void {
    const recipe = { ...this.state.recipe, seed: clampSeed(seed, this.state.recipe.seed) };
    this.commit(
      { recipe, name: this.state.nameLocked ? this.state.name : moodName(recipe, getLocale()) },
      'current',
    );
  }

  /** `새 변주`: 축 값은 그대로 두고 시드만 새로 뽑는다. 이름은 바뀌지 않는다. */
  randomizeSeed(): number {
    let next = randomSeed();
    for (let i = 0; i < 5 && next === this.state.recipe.seed; i += 1) next = randomSeed();
    if (next === this.state.recipe.seed) next = (next + 1) & 0xffff;
    this.setSeed(next);
    return next;
  }

  /** 이름 고정. 빈 문자열이면 자동 이름으로 되돌린다. */
  setNameCustom(raw: string): void {
    const clean = sanitizeMoodName(raw);
    if (!clean) {
      this.resetName();
      return;
    }
    this.commit({ name: clean, nameLocked: true }, 'current');
  }

  resetName(): void {
    this.commit({ name: moodName(this.state.recipe, getLocale()), nameLocked: false }, 'current');
  }

  setNote(raw: string): void {
    this.commit({ note: sanitizeNote(raw) }, 'current');
  }

  updateSettings(patch: Partial<Settings>): void {
    const merged = normalizeSettings({ ...this.state.settings, ...patch });
    this.commit(
      {
        settings: merged,
        reducedMotion: merged.reducedMotion || this.state.systemReducedMotion,
      },
      'settings',
    );
  }

  setSystemReducedMotion(value: boolean): void {
    if (value === this.state.systemReducedMotion) return;
    this.commit({
      systemReducedMotion: value,
      reducedMotion: this.state.settings.reducedMotion || value,
    });
  }

  setPlaying(value: boolean): void {
    if (value === this.state.playing) return;
    this.commit({ playing: value });
  }

  setRecording(value: boolean): void {
    if (value === this.state.recording) return;
    this.commit({ recording: value });
  }

  /** 저장한 기분·공유 기분을 작업 상태로 불러온다. */
  loadMood(input: LoadMoodInput): void {
    const recipe = normalizeRecipe(input.recipe, this.state.recipe);
    const locked = input.nameLocked === true;
    const custom = sanitizeMoodName(input.name);
    this.commit(
      {
        recipe,
        name: locked && custom ? custom : moodName(recipe, getLocale()),
        nameLocked: locked && custom.length > 0,
        note: sanitizeNote(input.note ?? ''),
      },
      'current',
    );
  }

  /** 언어가 바뀌었을 때 자동 이름만 새 언어로 다시 계산한다(고정한 이름은 유지). */
  refreshAutoName(): void {
    if (this.state.nameLocked) return;
    const name = moodName(this.state.recipe, getLocale());
    if (name !== this.state.name) this.commit({ name }, 'current');
  }

  /** 다른 탭에서 설정이 바뀌었을 때(storage 이벤트) 이 탭의 설정을 다시 읽는다. */
  syncSettingsFromStorage(): void {
    const settings = readSettings(this.storage);
    this.commit({
      settings,
      reducedMotion: settings.reducedMotion || this.state.systemReducedMotion,
    });
  }

  /** 전체 삭제 뒤 저장소에서 처음 상태를 다시 읽는다. */
  reloadFromStorage(): void {
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const opts: StoreOptions = {
      storage: this.storage,
      systemReducedMotion: this.state.systemReducedMotion,
    };
    const fresh = createInitialState(opts);
    this.commit(
      {
        recipe: fresh.recipe,
        name: fresh.name,
        nameLocked: fresh.nameLocked,
        note: fresh.note,
        settings: fresh.settings,
        playing: false,
        recording: false,
        reducedMotion: fresh.reducedMotion,
      },
      'none',
    );
  }
}

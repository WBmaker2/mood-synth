export type AxisKey = 'energy' | 'temperature' | 'brightness' | 'weight';

export interface MoodRecipe {
  energy: number; // 0~100 정수
  temperature: number; // 0~100 정수
  brightness: number; // 0~100 정수
  weight: number; // 0~100 정수
  seed: number; // 0~65535 정수
}

export type PresetId = 'quiet-dawn' | 'sunny-afternoon' | 'rainy-alley' | 'starry-night';

export interface Preset {
  id: PresetId;
  name: string;
  recipe: Omit<MoodRecipe, 'seed'>;
}

export interface SavedMood {
  id: string;
  createdAt: number;
  recipe: MoodRecipe;
  name: string;
  note: string;
}

export interface ReceivedMood {
  id: string;
  code: string;
  receivedAt: number;
  recipe: MoodRecipe;
  name: string;
}

export type Quality = 'high' | 'low';
export type InstrumentId = 'pad' | 'musicbox' | 'epiano';
export type Locale = 'ko' | 'en' | 'ja';

export interface Settings {
  volume: number; // 0~100, 기본 60
  pauseWhenHidden: boolean; // 기본 true
  reducedMotion: boolean;
  quality: Quality;
  showDateOnCard: boolean;
  soundOnByDefault: false; // 항상 false(자동 재생 금지)
  instrument: InstrumentId; // Phase 2 확장: 멜로디 악기 팔레트
  language: Locale; // v1.1: UI·이름 언어(기본 ko)
}

export interface CurrentMood extends MoodRecipe {
  name: string;
  note: string;
  nameLocked: boolean;
}

export type KeyId = 'Aminor' | 'Ddorian' | 'Cmajor' | 'Flydian';

export type ViewId =
  | 'studio'
  | 'list'
  | 'calendar'
  | 'received'
  | 'teacher'
  | 'classroom'
  | 'radio'
  | 'about'
  | 'settings'
  | 'share';

export type WeatherKind = 'rain' | 'snow' | 'cloudy' | 'clear';

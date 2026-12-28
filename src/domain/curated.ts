import type { Locale, MoodRecipe } from './types';

export type CuratedPackId = 'season' | 'moment';

export interface CuratedPreset {
  id: string;
  pack: CuratedPackId;
  recipe: Omit<MoodRecipe, 'seed'>;
  names: Record<Locale, string>;
}

export interface PresetPack {
  id: CuratedPackId;
  names: Record<Locale, string>;
  presets: CuratedPreset[];
}

/** 기본 4프리셋 외에 계절·상황별로 고른 큐레이션 기분(오프라인 번들). */
export const PRESET_PACKS: readonly PresetPack[] = [
  {
    id: 'season',
    names: { ko: '계절', en: 'Seasons', ja: '季節' },
    presets: [
      {
        id: 'spring-breeze',
        pack: 'season',
        recipe: { energy: 45, temperature: 65, brightness: 70, weight: 28 },
        names: { ko: '봄바람', en: 'Spring breeze', ja: '春の風' },
      },
      {
        id: 'summer-noon',
        pack: 'season',
        recipe: { energy: 72, temperature: 92, brightness: 88, weight: 36 },
        names: { ko: '한여름 정오', en: 'Midsummer noon', ja: '真夏の正午' },
      },
      {
        id: 'autumn-forest',
        pack: 'season',
        recipe: { energy: 38, temperature: 55, brightness: 55, weight: 52 },
        names: { ko: '가을 숲', en: 'Autumn forest', ja: '秋の森' },
      },
      {
        id: 'winter-snow',
        pack: 'season',
        recipe: { energy: 20, temperature: 8, brightness: 48, weight: 66 },
        names: { ko: '겨울 눈', en: 'Winter snow', ja: '冬の雪' },
      },
    ],
  },
  {
    id: 'moment',
    names: { ko: '상황', en: 'Moments', ja: 'シーン' },
    presets: [
      {
        id: 'exam-calm',
        pack: 'moment',
        recipe: { energy: 24, temperature: 40, brightness: 45, weight: 42 },
        names: { ko: '시험 기간 고요', en: 'Exam calm', ja: '試験前の静けさ' },
      },
      {
        id: 'reading-nook',
        pack: 'moment',
        recipe: { energy: 26, temperature: 58, brightness: 52, weight: 50 },
        names: { ko: '독서 시간', en: 'Reading nook', ja: '読書の時間' },
      },
      {
        id: 'workout-pulse',
        pack: 'moment',
        recipe: { energy: 88, temperature: 72, brightness: 76, weight: 32 },
        names: { ko: '운동 펄스', en: 'Workout pulse', ja: '運動のリズム' },
      },
      {
        id: 'travel-day',
        pack: 'moment',
        recipe: { energy: 66, temperature: 76, brightness: 80, weight: 24 },
        names: { ko: '여행의 설렘', en: 'Travel day', ja: '旅のときめき' },
      },
    ],
  },
];

export function curatedName(preset: CuratedPreset, locale: Locale): string {
  return preset.names[locale] ?? preset.names.ko;
}

export function packName(pack: PresetPack, locale: Locale): string {
  return pack.names[locale] ?? pack.names.ko;
}

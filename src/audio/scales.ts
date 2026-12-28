import type { KeyId } from '../domain/types';

export interface ChordDef {
  name: string;
  rootOffset: number; // 조성 근음 기준 반음
  intervals: number[]; // 코드 근음 기준 반음
  degrees: number[]; // 멜로디용 음계 도(0~6)
}

export interface KeyDef {
  id: KeyId;
  label: string;
  tonicMidi: number;
  scale: number[]; // 조성 근음 기준 반음 7개
  pentatonic: number[]; // 멜로디에 쓰는 음계 도(0~6)
  chords: ChordDef[]; // 4개 코드 순환
}

interface RawKey {
  id: KeyId;
  label: string;
  tonicMidi: number;
  scale: number[];
  pentatonic: number[];
  chords: Array<{ name: string; rootOffset: number; intervals: number[] }>;
}

const RAW_KEYS: RawKey[] = [
  {
    id: 'Aminor',
    label: 'A 단조',
    tonicMidi: 57, // A3
    scale: [0, 2, 3, 5, 7, 8, 10], // A B C D E F G
    pentatonic: [0, 2, 3, 4, 6], // A C D E G
    chords: [
      { name: 'Am', rootOffset: 0, intervals: [0, 3, 7] },
      { name: 'F', rootOffset: -4, intervals: [0, 4, 7] },
      { name: 'C', rootOffset: 3, intervals: [0, 4, 7] },
      { name: 'G', rootOffset: -2, intervals: [0, 4, 7] },
    ],
  },
  {
    id: 'Ddorian',
    label: 'D 도리안',
    tonicMidi: 62, // D4
    scale: [0, 2, 3, 5, 7, 9, 10], // D E F G A B C
    pentatonic: [0, 2, 3, 4, 6], // D F G A C
    chords: [
      { name: 'Dm', rootOffset: 0, intervals: [0, 3, 7] },
      { name: 'G', rootOffset: 5, intervals: [0, 4, 7] },
      { name: 'F', rootOffset: 3, intervals: [0, 4, 7] },
      { name: 'C', rootOffset: -2, intervals: [0, 4, 7] },
    ],
  },
  {
    id: 'Cmajor',
    label: 'C 장조',
    tonicMidi: 60, // C4
    scale: [0, 2, 4, 5, 7, 9, 11], // C D E F G A B
    pentatonic: [0, 1, 2, 4, 5], // C D E G A
    chords: [
      { name: 'C', rootOffset: 0, intervals: [0, 4, 7] },
      { name: 'Am', rootOffset: -3, intervals: [0, 3, 7] },
      { name: 'F', rootOffset: 5, intervals: [0, 4, 7] },
      { name: 'G', rootOffset: 7, intervals: [0, 4, 7] },
    ],
  },
  {
    id: 'Flydian',
    label: 'F 리디안',
    tonicMidi: 53, // F3
    scale: [0, 2, 4, 6, 7, 9, 11], // F G A B C D E
    pentatonic: [0, 1, 2, 4, 5], // F G A C D
    chords: [
      { name: 'F', rootOffset: 0, intervals: [0, 4, 7] },
      { name: 'G', rootOffset: 2, intervals: [0, 4, 7] },
      { name: 'Am', rootOffset: 4, intervals: [0, 3, 7] },
      { name: 'C', rootOffset: 7, intervals: [0, 4, 7] },
    ],
  },
];

function degreeForSemitone(scale: number[], offset: number): number {
  const pc = ((offset % 12) + 12) % 12;
  const idx = scale.findIndex((s) => s % 12 === pc);
  return idx >= 0 ? idx : 0;
}

function buildKey(raw: RawKey): KeyDef {
  return {
    id: raw.id,
    label: raw.label,
    tonicMidi: raw.tonicMidi,
    scale: raw.scale,
    pentatonic: raw.pentatonic,
    chords: raw.chords.map((chord) => ({
      ...chord,
      degrees: chord.intervals.map((interval) => degreeForSemitone(raw.scale, chord.rootOffset + interval)),
    })),
  };
}

export const KEY_DEFS: Record<KeyId, KeyDef> = Object.fromEntries(
  RAW_KEYS.map((raw) => [raw.id, buildKey(raw)]),
) as Record<KeyId, KeyDef>;

/** MIDI 번호 → 주파수(Hz), A4(69) = 440Hz. */
export function noteFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** 온도 구간 4개 → 조성. */
export function keyForTemperature(temperature: number): KeyId {
  const t = Number.isFinite(temperature) ? Math.min(100, Math.max(0, temperature)) : 0;
  if (t <= 24) return 'Aminor';
  if (t <= 49) return 'Ddorian';
  if (t <= 74) return 'Cmajor';
  return 'Flydian';
}

/** C4~C5 반음 13개 주파수(261.63~523.25Hz). */
export function chromaticOctaveFrequencies(): number[] {
  const freqs: number[] = [];
  for (let midi = 60; midi <= 72; midi += 1) {
    freqs.push(Math.round(noteFreq(midi) * 100) / 100);
  }
  return freqs;
}

/** 음계 도(0 이상 정수, 7 이상은 옥타브 상승) → MIDI 번호. */
export function degreeToMidi(key: KeyId, degree: number, baseShift = 0): number {
  const def = KEY_DEFS[key];
  const d = Math.max(0, Math.round(degree));
  const octave = Math.floor(d / 7);
  const idx = d % 7;
  return def.tonicMidi + baseShift + 12 * octave + def.scale[idx]!;
}

/** 조성의 7음 주파수(기본 옥타브 = 근음 기준, octaveShift로 12반음 단위 이동). */
export function scaleFrequencies(key: KeyId, octaveShift = 0): number[] {
  const def = KEY_DEFS[key];
  return def.scale.map((semi) => noteFreq(def.tonicMidi + 12 * octaveShift + semi));
}

/** 4코드 순환 중 bar번째 코드의 패드 MIDI 노트(3음). */
export function chordMidi(key: KeyId, bar: number, padOctaveShift = 0): number[] {
  const def = KEY_DEFS[key];
  const chord = def.chords[((bar % def.chords.length) + def.chords.length) % def.chords.length]!;
  const root = def.tonicMidi + chord.rootOffset + 12 * padOctaveShift;
  return chord.intervals.map((interval) => root + interval);
}

/** 저역 드론 MIDI — 항상 55~110Hz 범위. */
export function droneMidi(key: KeyId): number {
  const tonic = KEY_DEFS[key].tonicMidi;
  const low = tonic - 24;
  return low >= 33 ? low : tonic - 12;
}

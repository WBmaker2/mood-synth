import { hashSeed } from '../domain/rng';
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
  chords: ChordDef[]; // 4개 코드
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

/** 멜로디 음계 도 → 안전한 음역(55~86)의 MIDI 번호. */
export function melodyMidiFromDegree(key: KeyId, degree: number, melodyRegister: number): number {
  let midi = degreeToMidi(key, degree, 12 + melodyRegister);
  while (midi > 86) midi -= 12;
  while (midi < 55) midi += 12;
  return midi;
}

/** 조성의 7음 주파수(기본 옥타브 = 근음 기준, octaveShift로 12반음 단위 이동). */
export function scaleFrequencies(key: KeyId, octaveShift = 0): number[] {
  const def = KEY_DEFS[key];
  return def.scale.map((semi) => noteFreq(def.tonicMidi + 12 * octaveShift + semi));
}

/** 8마디 프레이즈의 코드 진행. 0~3마디는 기본(I–vi–IV–V 계열), 4~7마디는 시드로 고른 변주. */
const PHRASE_PATTERNS: readonly (readonly number[])[] = [
  [0, 2, 3, 1],
  [0, 1, 3, 2],
  [0, 3, 2, 1],
];

export function chordIndexForBar(bar: number, seed = 0): number {
  const b = ((Math.floor(bar) % 8) + 8) % 8;
  if (b < 4) return b;
  const pattern = PHRASE_PATTERNS[hashSeed(seed, 'phrase') % PHRASE_PATTERNS.length]!;
  return pattern[b - 4]!;
}

/** bar번째 마디의 코드(프레이즈 변주 포함). */
export function chordAt(key: KeyId, bar: number, seed = 0): ChordDef {
  const def = KEY_DEFS[key];
  return def.chords[chordIndexForBar(bar, seed)]!;
}

/** 코드의 근음 위치 MIDI 노트(기존 4마디 순환과 호환). */
export function chordMidi(key: KeyId, bar: number, padOctaveShift = 0): number[] {
  const def = KEY_DEFS[key];
  const chord = def.chords[((bar % def.chords.length) + def.chords.length) % def.chords.length]!;
  return chordMidiOf(def, chord, padOctaveShift);
}

function chordMidiOf(def: KeyDef, chord: ChordDef, padOctaveShift = 0): number[] {
  const root = def.tonicMidi + chord.rootOffset + 12 * padOctaveShift;
  return chord.intervals.map((interval) => root + interval);
}

function inversion(root: number, intervals: number[], inv: number): number[] {
  const notes = intervals.map((i) => root + i);
  for (let k = 0; k < inv; k += 1) notes[k] = notes[k]! + 12;
  return notes.sort((a, b) => a - b);
}

/**
 * 보이스 리딩을 고려한 코드 전위. 직전 마디 코드(근음 위치)와 음별 이동 합이 가장 작은
 * 전위(근음·1전위·2전위)를 고른다. 같은 (조성·마디·시드)에는 항상 같은 결과.
 */
export function chordVoicing(key: KeyId, bar: number, seed = 0, padOctaveShift = 0): number[] {
  const def = KEY_DEFS[key];
  const cur = chordAt(key, bar, seed);
  const prev = chordAt(key, bar - 1, seed);
  const prevNotes = chordMidiOf(def, prev, padOctaveShift).sort((a, b) => a - b);
  const root = def.tonicMidi + cur.rootOffset + 12 * padOctaveShift;

  let best = inversion(root, cur.intervals, 0);
  let bestCost = Number.POSITIVE_INFINITY;
  for (let inv = 0; inv < cur.intervals.length; inv += 1) {
    const candidate = inversion(root, cur.intervals, inv);
    if (candidate[0]! < 48 || candidate[candidate.length - 1]! > 90) continue;
    let cost = 0;
    for (let i = 0; i < candidate.length; i += 1) cost += Math.abs(candidate[i]! - prevNotes[i]!);
    if (cost < bestCost) {
      bestCost = cost;
      best = candidate;
    }
  }
  return best;
}

/** 저역 드론 MIDI — 항상 55~110Hz 범위. */
export function droneMidi(key: KeyId): number {
  const tonic = KEY_DEFS[key].tonicMidi;
  const low = tonic - 24;
  return low >= 33 ? low : tonic - 12;
}

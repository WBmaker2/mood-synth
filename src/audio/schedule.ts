import { clampAxis } from '../domain/recipe';
import { hashSeed, mulberry32 } from '../domain/rng';
import type { KeyId } from '../domain/types';
import { KEY_DEFS, chordAt } from './scales';

export interface BarNote {
  step: number; // 0~15 (16분음표)
  degree: number; // 음계 도(0~6 기본 옥타브, 7~13 한 옥타브 위)
  velocity: number; // 0.72~1
}

/** 16분음표 길이(초). */
export function stepDuration(bpm: number): number {
  const safe = Number.isFinite(bpm) && bpm > 0 ? Math.min(200, Math.max(30, bpm)) : 60;
  return 60 / safe / 4;
}

/** 4/4 한 마디 길이(초). */
export function barDuration(bpm: number): number {
  return stepDuration(bpm) * 16;
}

/** 에너지(0~100) → 한 마디 멜로디 노트 수 1~6. */
export function notesPerBar(energy: number): number {
  const e = clampAxis(energy) / 100;
  return Math.min(6, Math.max(1, Math.round(1 + 5 * e)));
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const STRONG_STEPS = [0, 4, 8, 12];
const MEDIUM_STEPS = [2, 6, 10, 14];
const WEAK_STEPS = [1, 3, 5, 7, 9, 11, 13, 15];

/**
 * 시드·조성·마디 번호로 결정되는 한 마디 멜로디.
 * 같은 입력이면 언제나 같은 노트가 나온다. 코드는 8마디 프레이즈(4~7마디 변주)를 따른다.
 */
export function generateBar(seed: number, key: KeyId, bar: number, noteCount: number): BarNote[] {
  const count = Math.min(16, Math.max(1, Math.round(noteCount)));
  const def = KEY_DEFS[key];
  const chord = chordAt(key, bar, seed);
  const rng = mulberry32(hashSeed(seed, key, bar, 'melody'));

  // 음정 후보: 코드 톤 + 펜타토닉 음계 도
  const pitchClasses = Array.from(new Set<number>([...chord.degrees, ...def.pentatonic]));

  // 모티프 변주: 8마디 프레이즈의 뒤 4마디 중 약 2/3는 앞 4마디의 리듬·윤곽을 재사용하고
  // 현재 코드의 음에 맞게 살짝 변형한다(같은 시드·마디면 항상 같다).
  const phrasePos = ((Math.floor(bar) % 8) + 8) % 8;
  if (bar >= 4 && phrasePos >= 4 && hashSeed(seed, 'motif', Math.floor(bar / 8)) % 3 !== 0) {
    const motif = generateBar(seed, key, bar - 4, count);
    const variantRng = mulberry32(hashSeed(seed, key, bar, 'motif-vary'));
    return motif.map((note, index) => {
      const baseDegree = note.degree % 7;
      let best = pitchClasses[0]!;
      let bestDist = 99;
      for (const pc of pitchClasses) {
        const dist = Math.abs(pc - baseDegree);
        if (dist < bestDist) {
          bestDist = dist;
          best = pc;
        }
      }
      // 가끔 이웃한 후보음으로 살짝 바꿔 반복을 깬다.
      let pc = best;
      if (variantRng() < 0.3) {
        const alt = pitchClasses[Math.floor(variantRng() * pitchClasses.length)]!;
        pc = alt;
      }
      const octave = note.degree >= 7 ? 1 : 0;
      const velocity = index === 0 ? 1 : Math.round((0.74 + variantRng() * 0.24) * 100) / 100;
      return { step: note.step, degree: pc + octave * 7, velocity };
    });
  }

  // 박자 위치: 강박 → 약박 → 엇박 순서로 뽑아 자연스러운 리듬을 만든다.
  // 첫 박(step 0)은 항상 포함해 소리를 켠 직후 첫 마디부터 멜로디가 또렷하게 들리게 한다.
  const orderedSteps = [
    0,
    ...shuffle(
      STRONG_STEPS.filter((step) => step !== 0),
      rng,
    ),
    ...shuffle(MEDIUM_STEPS, rng),
    ...shuffle(WEAK_STEPS, rng),
  ];
  const steps = orderedSteps.slice(0, count).sort((a, b) => a - b);

  const notes: BarNote[] = steps.map((step, index) => {
    const pc = pitchClasses[Math.floor(rng() * pitchClasses.length)]!;
    const octave = rng() < 0.3 ? 1 : 0;
    const rawVelocity = 0.72 + rng() * 0.28;
    const velocity = step === 0 || index === 0 ? 1 : Math.round(rawVelocity * 100) / 100;
    return { step, degree: pc + octave * 7, velocity };
  });

  return notes;
}

/**
 * 카운터 멜로디: 마디마다 0~2개의 긴 음을 코드 톤에서 고른다(낮은 음역·낮은 벨로시티).
 * 멜로디를 받쳐 주는 조용한 2성부이며 시드·조성·마디로 결정된다.
 */
export function generateCounterLine(seed: number, key: KeyId, bar: number): BarNote[] {
  const chord = chordAt(key, bar, seed);
  const rng = mulberry32(hashSeed(seed, key, bar, 'counter'));
  const density = rng();
  if (density < 0.22) return [];
  const steps = density < 0.68 ? [0] : [0, 8];
  return steps.map((step, index) => {
    const degree = chord.degrees[(index + Math.floor(rng() * chord.degrees.length)) % chord.degrees.length]!;
    return { step, degree, velocity: Math.round((0.48 + rng() * 0.16) * 100) / 100 };
  });
}

/** 마디별 노이즈 게인 배율(0.8~1.2). 시드·마디로 결정된다. */
export function barNoiseFactor(seed: number, bar: number): number {
  const rng = mulberry32(hashSeed(seed, bar, 'noise'));
  return 0.8 + rng() * 0.4;
}

/** 멜로디 휴머나이즈: 노트 시각에 더할 미세한 오프셋(±0.008초, 결정적). */
export function noteOffsetSec(seed: number, bar: number, step: number): number {
  const rng = mulberry32(hashSeed(seed, bar, step, 'humanize'));
  return Math.round((rng() * 2 - 1) * 0.008 * 10000) / 10000;
}

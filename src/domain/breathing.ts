export type BreathPatternId = '4-6' | 'box' | 'long-exhale' | 'custom';
export type BreathPhaseKind = 'inhale' | 'holdIn' | 'exhale' | 'holdOut';

export interface BreathPhase {
  kind: BreathPhaseKind;
  seconds: number;
}

export interface BreathPattern {
  id: BreathPatternId;
  phases: BreathPhase[];
  cycleSeconds: number;
}

export interface BreathCustom {
  inhale: number;
  holdIn: number;
  exhale: number;
  holdOut: number;
}

export const DEFAULT_BREATH_CUSTOM: BreathCustom = { inhale: 4, holdIn: 0, exhale: 6, holdOut: 0 };

export const BREATH_PATTERN_IDS: readonly Exclude<BreathPatternId, 'custom'>[] = [
  '4-6',
  'box',
  'long-exhale',
];

export const BREATH_PATTERNS: Record<Exclude<BreathPatternId, 'custom'>, BreathPattern> = {
  '4-6': {
    id: '4-6',
    phases: [
      { kind: 'inhale', seconds: 4 },
      { kind: 'exhale', seconds: 6 },
    ],
    cycleSeconds: 10,
  },
  box: {
    id: 'box',
    phases: [
      { kind: 'inhale', seconds: 4 },
      { kind: 'holdIn', seconds: 4 },
      { kind: 'exhale', seconds: 4 },
      { kind: 'holdOut', seconds: 4 },
    ],
    cycleSeconds: 16,
  },
  'long-exhale': {
    id: 'long-exhale',
    phases: [
      { kind: 'inhale', seconds: 4 },
      { kind: 'holdIn', seconds: 2 },
      { kind: 'exhale', seconds: 8 },
    ],
    cycleSeconds: 14,
  },
};

export function isBreathPatternId(value: unknown): value is BreathPatternId {
  return (
    typeof value === 'string' &&
    ((BREATH_PATTERN_IDS as readonly string[]).includes(value) || value === 'custom')
  );
}

/** 사용자 호흡 패턴 값을 1~12초(참기는 0~12초) 정수로 정리한다. */
export function normalizeBreathCustom(raw: unknown): BreathCustom {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const num = (value: unknown, min: number, fallback: number): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(12, Math.max(min, Math.round(value)));
  };
  const inhale = num(src.inhale, 1, DEFAULT_BREATH_CUSTOM.inhale);
  const holdIn = num(src.holdIn, 0, DEFAULT_BREATH_CUSTOM.holdIn);
  const exhale = num(src.exhale, 1, DEFAULT_BREATH_CUSTOM.exhale);
  const holdOut = num(src.holdOut, 0, DEFAULT_BREATH_CUSTOM.holdOut);
  return { inhale, holdIn, exhale, holdOut };
}

/** 사용자 패턴 값 → BreathPattern(0초 단계는 뺀다). */
export function breathPatternFromCustom(raw: unknown): BreathPattern {
  const custom = normalizeBreathCustom(raw);
  const phases: BreathPhase[] = [];
  if (custom.inhale > 0) phases.push({ kind: 'inhale', seconds: custom.inhale });
  if (custom.holdIn > 0) phases.push({ kind: 'holdIn', seconds: custom.holdIn });
  if (custom.exhale > 0) phases.push({ kind: 'exhale', seconds: custom.exhale });
  if (custom.holdOut > 0) phases.push({ kind: 'holdOut', seconds: custom.holdOut });
  const cycleSeconds = phases.reduce((sum, phase) => sum + phase.seconds, 0) || 10;
  return { id: 'custom', phases, cycleSeconds };
}

export function getBreathPattern(id: unknown, custom?: BreathCustom | null): BreathPattern {
  if (id === 'custom') return breathPatternFromCustom(custom ?? DEFAULT_BREATH_CUSTOM);
  return typeof id === 'string' && (BREATH_PATTERN_IDS as readonly string[]).includes(id)
    ? BREATH_PATTERNS[id as Exclude<BreathPatternId, 'custom'>]
    : BREATH_PATTERNS['4-6'];
}

export interface BreathState {
  phase: BreathPhase;
  phaseIndex: number;
  /** 이번 단계에 남은 초(올림 아님, 0.01초 이상) */
  remaining: number;
  /** 단계 진행률 0~1 */
  progress: number;
  /** 한 주기 진행률 0~1 */
  cycleProgress: number;
  /** 원 크기 배율 0.58~1 */
  scale: number;
}

function ease(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/** 경과 시간(초)에 따른 호흡 단계·남은 시간·원 크기를 계산한다(순수 함수). */
export function breathAt(pattern: BreathPattern, elapsedSec: number, reducedMotion = false): BreathState {
  const elapsed = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
  const inCycle = elapsed % pattern.cycleSeconds;
  let cursor = 0;
  let phaseIndex = 0;
  let phase = pattern.phases[0]!;
  for (let i = 0; i < pattern.phases.length; i += 1) {
    const candidate = pattern.phases[i]!;
    if (inCycle < cursor + candidate.seconds) {
      phase = candidate;
      phaseIndex = i;
      break;
    }
    cursor += candidate.seconds;
    phase = candidate;
    phaseIndex = i;
  }
  const within = Math.max(0, inCycle - cursor);
  const progress = Math.min(1, within / phase.seconds);
  let scale: number;
  if (reducedMotion) {
    scale = phase.kind === 'inhale' || phase.kind === 'holdIn' ? 1 : 0.58;
  } else if (phase.kind === 'inhale') {
    scale = 0.58 + 0.42 * ease(progress);
  } else if (phase.kind === 'holdIn') {
    scale = 1;
  } else if (phase.kind === 'exhale') {
    scale = 1 - 0.42 * ease(progress);
  } else {
    scale = 0.58;
  }
  return {
    phase,
    phaseIndex,
    remaining: Math.max(0.01, phase.seconds - within),
    progress,
    cycleProgress: inCycle / pattern.cycleSeconds,
    scale: Math.round(scale * 1000) / 1000,
  };
}

/** 한 주기 동안의 패드 게인 곡선(0~1, 제로 중심 아님). 들어쉬기 0→1, 참기 유지, 내쉬기 1→0. */
export function breathGainSamples(pattern: BreathPattern, samples = 256): Float32Array {
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i += 1) {
    const t = (i / samples) * pattern.cycleSeconds;
    let cursor = 0;
    for (const phase of pattern.phases) {
      if (t < cursor + phase.seconds) {
        const p = (t - cursor) / phase.seconds;
        if (phase.kind === 'inhale') out[i] = ease(p);
        else if (phase.kind === 'holdIn') out[i] = 1;
        else if (phase.kind === 'exhale') out[i] = 1 - ease(p);
        else out[i] = 0;
        break;
      }
      cursor += phase.seconds;
    }
  }
  return out;
}

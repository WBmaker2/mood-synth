import type { InstrumentId, KeyId } from '../domain/types';
import { chordVoicing, noteFreq } from './scales';

export interface SynthVoice {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  /** 이 시각(초) 이후 소스를 멈추면 된다. */
  stopAt: number;
}

type PannerContext = BaseAudioContext & { createStereoPanner?: () => StereoPannerNode };

function makePanner(
  ctx: BaseAudioContext,
  dest: AudioNode,
  pan: number | null | undefined,
): StereoPannerNode | null {
  if (pan === null || pan === undefined) return null;
  if (typeof (ctx as PannerContext).createStereoPanner !== 'function') return null;
  try {
    const panner = (ctx as PannerContext).createStereoPanner!();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(dest);
    return panner;
  } catch {
    return null;
  }
}

export interface PadOptions {
  key: KeyId;
  bar: number;
  seed: number;
  tension: number;
  when: number;
  seconds: number;
  stereo?: boolean;
}

/**
 * 패드 코드(3음 + 텐션 1음)를 만든다. 각 음은 sine + triangle 두 오실레이터,
 * 어택 0.8초·릴리스 1.5초, 스테레오 패닝(지원 시), 보이스 리딩 전위를 쓴다.
 * 소스는 시작만 하고 정지는 호출자가 voice.stopAt에 맞춰 한다.
 */
export function createPadVoices(ctx: BaseAudioContext, dest: AudioNode, opts: PadOptions): SynthVoice[] {
  const notes = chordVoicing(opts.key, opts.bar, opts.seed);
  const pans = [-0.34, 0.22, 0.4];
  const tones: Array<{ midi: number; gain: number; pan: number | null }> = notes.map((midi, i) => ({
    midi,
    gain: 0.05,
    pan: opts.stereo === false ? null : (pans[i] ?? 0),
  }));
  let tension = notes[0]! + opts.tension;
  if (tension > 84) tension -= 12;
  tones.push({ midi: tension, gain: 0.024, pan: opts.stereo === false ? null : -0.12 });

  const attack = 0.8;
  const release = 1.5;
  const endHold = opts.when + Math.max(attack + 0.05, opts.seconds - 0.05);
  const stopAt = endHold + release + 0.05;
  const voices: SynthVoice[] = [];

  for (const tone of tones) {
    const panner = makePanner(ctx, dest, tone.pan);
    const toneDest = panner ?? dest;
    const freq = noteFreq(tone.midi);
    const specs: Array<{ type: OscillatorType; gain: number; detune: number; panShift: number }> = [
      { type: 'sine', gain: tone.gain, detune: -3, panShift: 0 },
      { type: 'triangle', gain: tone.gain * 0.4, detune: 4, panShift: 0.12 },
    ];
    for (const spec of specs) {
      let out: AudioNode = toneDest;
      let extraPanner: StereoPannerNode | null = null;
      if (panner && spec.panShift !== 0) {
        // 두 번째 오실레이터는 살짝 반대쪽으로 벌려 폭을 넓힌다.
        extraPanner = makePanner(ctx, toneDest, spec.panShift);
        if (extraPanner) out = extraPanner;
      }
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.value = freq;
      osc.detune.value = spec.detune;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, opts.when);
      env.gain.linearRampToValueAtTime(spec.gain, opts.when + attack);
      env.gain.setValueAtTime(spec.gain, endHold);
      env.gain.linearRampToValueAtTime(0.0001, endHold + release);
      osc.connect(env);
      env.connect(out);
      osc.start(opts.when);
      const nodes: AudioNode[] = [env];
      if (panner) nodes.push(panner);
      if (extraPanner) nodes.push(extraPanner);
      voices.push({ sources: [osc], nodes, stopAt });
    }
  }
  return voices;
}

export interface BellOptions {
  key: KeyId;
  bar: number;
  seed: number;
  when: number;
  seconds: number;
  gain: number;
  stereo?: boolean;
}

/** 하이 벨: 코드 최고음 한 옥타브 위의 부드러운 사인 벨. */
export function createBellVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  opts: BellOptions,
): SynthVoice | null {
  if (opts.gain <= 0.016) return null;
  try {
    const voicing = chordVoicing(opts.key, opts.bar, opts.seed);
    let midi = voicing[voicing.length - 1]! + 12;
    while (midi > 88) midi -= 12;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = noteFreq(midi);
    const env = ctx.createGain();
    const attack = 1.4;
    const release = 1.4;
    const holdEnd = opts.when + Math.max(attack + 0.05, opts.seconds - 0.05);
    env.gain.setValueAtTime(0.0001, opts.when);
    env.gain.linearRampToValueAtTime(opts.gain, opts.when + attack);
    env.gain.setValueAtTime(opts.gain, holdEnd);
    env.gain.linearRampToValueAtTime(0.0001, holdEnd + release);
    const panner = opts.stereo === false ? null : makePanner(ctx, dest, 0.18);
    osc.connect(env);
    env.connect(panner ?? dest);
    osc.start(opts.when);
    const nodes: AudioNode[] = [env];
    if (panner) nodes.push(panner);
    return { sources: [osc], nodes, stopAt: holdEnd + release + 0.05 };
  } catch {
    return null;
  }
}

export interface MelodyOptions {
  instrument: InstrumentId;
  freq: number;
  velocity: number;
  when: number;
  pan?: number | null;
}

/**
 * 멜로디 노트 하나를 악기 팔레트에 맞춰 합성한다.
 * - musicbox(오르골): triangle + sine 2배음, 0.02초 어택·약 0.56초 감쇠
 * - epiano: 캐리어 sine + 모듈레이터 sine FM, 0.012초 어택·1.25초 감쇠
 * - pad: sine + triangle, 느린 어택·1.35초 릴리스
 */
export function createMelodyVoice(ctx: BaseAudioContext, dest: AudioNode, opts: MelodyOptions): SynthVoice[] {
  const voices: SynthVoice[] = [];
  const { when, velocity } = opts;
  const freq = Math.min(5200, Math.max(40, opts.freq));
  const panner = makePanner(ctx, dest, opts.pan);
  const out = panner ?? dest;
  const shared: AudioNode[] = panner ? [panner] : [];

  if (opts.instrument === 'musicbox') {
    const peak = 0.085 * velocity;
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.value = freq;
    const env1 = ctx.createGain();
    env1.gain.setValueAtTime(0.0001, when);
    env1.gain.linearRampToValueAtTime(peak, when + 0.02);
    env1.gain.exponentialRampToValueAtTime(0.0001, when + 0.58);
    osc1.connect(env1);
    env1.connect(out);
    osc1.start(when);
    voices.push({ sources: [osc1], nodes: [env1, ...shared], stopAt: when + 0.64 });

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = Math.min(freq * 2, 5200);
    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(0.0001, when);
    env2.gain.linearRampToValueAtTime(peak * 0.28, when + 0.015);
    env2.gain.exponentialRampToValueAtTime(0.0001, when + 0.4);
    osc2.connect(env2);
    env2.connect(out);
    osc2.start(when);
    voices.push({ sources: [osc2], nodes: [env2, ...shared], stopAt: when + 0.46 });
    return voices;
  }

  if (opts.instrument === 'epiano') {
    const peak = 0.095 * velocity;
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.value = freq;
    carrier.detune.value = 3;
    const modulator = ctx.createOscillator();
    modulator.type = 'sine';
    modulator.frequency.value = freq;
    const modDepth = ctx.createGain();
    modDepth.gain.setValueAtTime(Math.min(2400, freq * 2.1), when);
    modDepth.gain.exponentialRampToValueAtTime(Math.max(1, freq * 0.16), when + 0.4);
    modulator.connect(modDepth);
    modDepth.connect(carrier.frequency);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(peak, when + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, when + 1.25);
    carrier.connect(env);
    env.connect(out);
    carrier.start(when);
    modulator.start(when);
    voices.push({
      sources: [carrier, modulator],
      nodes: [env, modDepth, ...shared],
      stopAt: when + 1.3,
    });
    return voices;
  }

  // pad
  const peak = 0.07 * velocity;
  const osc1 = ctx.createOscillator();
  osc1.type = 'sine';
  osc1.frequency.value = freq;
  const env1 = ctx.createGain();
  env1.gain.setValueAtTime(0.0001, when);
  env1.gain.linearRampToValueAtTime(peak, when + 0.22);
  env1.gain.setValueAtTime(peak, when + 0.55);
  env1.gain.linearRampToValueAtTime(0.0001, when + 1.35);
  osc1.connect(env1);
  env1.connect(out);
  osc1.start(when);
  voices.push({ sources: [osc1], nodes: [env1, ...shared], stopAt: when + 1.4 });

  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.value = freq;
  osc2.detune.value = 5;
  const env2 = ctx.createGain();
  env2.gain.setValueAtTime(0.0001, when);
  env2.gain.linearRampToValueAtTime(peak * 0.35, when + 0.28);
  env2.gain.setValueAtTime(peak * 0.35, when + 0.55);
  env2.gain.linearRampToValueAtTime(0.0001, when + 1.35);
  osc2.connect(env2);
  env2.connect(out);
  osc2.start(when);
  voices.push({ sources: [osc2], nodes: [env2, ...shared], stopAt: when + 1.4 });
  return voices;
}

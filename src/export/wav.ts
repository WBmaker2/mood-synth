import { deriveAudioParams } from '../audio/mapping';
import { createPinkNoiseBuffer, createReverbImpulse } from '../audio/noise';
import { barDuration, barNoiseFactor, generateBar, notesPerBar, stepDuration } from '../audio/schedule';
import { chordMidi, degreeToMidi, droneMidi, noteFreq } from '../audio/scales';
import { clampAxis, normalizeRecipe } from '../domain/recipe';
import type { InstrumentId, KeyId, MoodRecipe } from '../domain/types';
import { dateStamp } from './download';

export function wavFilename(date: Date = new Date()): string {
  return `mood-synth_${dateStamp(date)}.wav`;
}

/** OfflineAudioContext 지원 여부. */
export function wavSupported(): boolean {
  if (typeof OfflineAudioContext !== 'undefined') return true;
  const w = globalThis as unknown as { webkitOfflineAudioContext?: unknown };
  return typeof w.webkitOfflineAudioContext === 'function';
}

/** Float32 채널 배열을 16비트 PCM RIFF/WAVE Blob으로 인코딩한다(순수 함수). */
export function encodeWavFromChannels(channels: Float32Array[], sampleRate: number): Blob {
  const numChannels = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = channels[ch]?.[i] ?? 0;
      const clamped = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
      view.setInt16(offset, Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff), true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function scheduleNote(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  instrument: InstrumentId,
  when: number,
  freq: number,
  velocity: number,
): void {
  const safeFreq = Math.min(5000, Math.max(40, freq));
  if (instrument === 'musicbox') {
    const peak = 0.085 * velocity;
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.value = safeFreq;
    const env1 = ctx.createGain();
    env1.gain.setValueAtTime(0.0001, when);
    env1.gain.linearRampToValueAtTime(peak, when + 0.02);
    env1.gain.exponentialRampToValueAtTime(0.0001, when + 0.58);
    osc1.connect(env1);
    env1.connect(dest);
    osc1.start(when);
    osc1.stop(when + 0.64);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = Math.min(safeFreq * 2, 5200);
    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(0.0001, when);
    env2.gain.linearRampToValueAtTime(peak * 0.28, when + 0.015);
    env2.gain.exponentialRampToValueAtTime(0.0001, when + 0.4);
    osc2.connect(env2);
    env2.connect(dest);
    osc2.start(when);
    osc2.stop(when + 0.46);
    return;
  }

  if (instrument === 'epiano') {
    const peak = 0.095 * velocity;
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.value = safeFreq;
    carrier.detune.value = 3;
    const modulator = ctx.createOscillator();
    modulator.type = 'sine';
    modulator.frequency.value = safeFreq;
    const modDepth = ctx.createGain();
    modDepth.gain.setValueAtTime(Math.min(2400, safeFreq * 2.1), when);
    modDepth.gain.exponentialRampToValueAtTime(Math.max(1, safeFreq * 0.16), when + 0.4);
    modulator.connect(modDepth);
    modDepth.connect(carrier.frequency);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(peak, when + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, when + 1.25);
    carrier.connect(env);
    env.connect(dest);
    carrier.start(when);
    modulator.start(when);
    carrier.stop(when + 1.3);
    modulator.stop(when + 1.3);
    return;
  }

  // pad
  const peak = 0.07 * velocity;
  const osc1 = ctx.createOscillator();
  osc1.type = 'sine';
  osc1.frequency.value = safeFreq;
  const env1 = ctx.createGain();
  env1.gain.setValueAtTime(0.0001, when);
  env1.gain.linearRampToValueAtTime(peak, when + 0.22);
  env1.gain.setValueAtTime(peak, when + 0.55);
  env1.gain.linearRampToValueAtTime(0.0001, when + 1.35);
  osc1.connect(env1);
  env1.connect(dest);
  osc1.start(when);
  osc1.stop(when + 1.4);

  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.value = safeFreq;
  osc2.detune.value = 5;
  const env2 = ctx.createGain();
  env2.gain.setValueAtTime(0.0001, when);
  env2.gain.linearRampToValueAtTime(peak * 0.35, when + 0.28);
  env2.gain.setValueAtTime(peak * 0.35, when + 0.55);
  env2.gain.linearRampToValueAtTime(0.0001, when + 1.35);
  osc2.connect(env2);
  env2.connect(dest);
  osc2.start(when);
  osc2.stop(when + 1.4);
}

function melodyMidi(key: KeyId, degree: number, register: number): number {
  let midi = degreeToMidi(key, degree, 12 + register);
  while (midi > 86) midi -= 12;
  while (midi < 55) midi += 12;
  return midi;
}

export interface OfflineWavOptions {
  instrument: InstrumentId;
  volume: number; // 0~100
  durationSec?: number;
}

/**
 * 현재 레시피를 30초 WAV 루프로 오프라인 렌더한다.
 * 앞 0.05초 페이드 인, 마지막 1.5초 페이드 아웃으로 이어 붙일 때 딸깍 소리를 줄인다.
 */
export async function renderOfflineWav(recipe: MoodRecipe, opts: OfflineWavOptions): Promise<Blob> {
  const Ctor = (globalThis.OfflineAudioContext ??
    (globalThis as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext) as
    | typeof OfflineAudioContext
    | undefined;
  if (!Ctor) throw new Error('이 브라우저에서는 WAV 내보내기를 지원하지 않아요.');

  const r = normalizeRecipe(recipe);
  const p = deriveAudioParams(r);
  const duration = Math.max(4, opts.durationSec ?? 30);
  const sampleRate = 44100;
  const ctx = new Ctor(2, Math.ceil(sampleRate * duration), sampleRate);

  const masterLevel = Math.max(0.0001, (clampAxis(opts.volume, 60) / 100) * 0.8);
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, 0);
  master.gain.linearRampToValueAtTime(masterLevel, 0.05);
  const fadeStart = Math.max(0.1, duration - 1.5);
  master.gain.setValueAtTime(masterLevel, fadeStart);
  master.gain.linearRampToValueAtTime(0.0001, duration);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 20;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.25;
  master.connect(compressor);
  compressor.connect(ctx.destination);

  const mix = ctx.createGain();
  mix.gain.value = 1;
  const dry = ctx.createGain();
  dry.gain.value = 0.85;
  mix.connect(dry);
  dry.connect(master);

  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, 2.5, 3, r.seed);
  const wet = ctx.createGain();
  wet.gain.value = p.reverbWet;
  mix.connect(convolver);
  convolver.connect(wet);
  wet.connect(master);

  // 패드 버스
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = p.cutoffHz;
  padFilter.Q.value = 0.5;
  const padGain = ctx.createGain();
  padGain.gain.value = 0.85;
  padFilter.connect(padGain);
  padGain.connect(mix);

  // 저역 드론
  const drone = ctx.createOscillator();
  drone.type = 'sine';
  drone.frequency.value = noteFreq(droneMidi(p.key));
  const droneGain = ctx.createGain();
  droneGain.gain.setValueAtTime(0.0001, 0);
  droneGain.gain.linearRampToValueAtTime(Math.max(0.0001, p.droneGain), 2);
  drone.connect(droneGain);
  droneGain.connect(mix);
  drone.start(0);
  drone.stop(duration);

  // 노이즈 레이어
  const noise = ctx.createBufferSource();
  noise.buffer = createPinkNoiseBuffer(ctx, 2, r.seed);
  noise.loop = true;
  const noiseFilter = ctx.createBiquadFilter();
  noiseFilter.type = 'bandpass';
  noiseFilter.frequency.value = p.noiseBandHz;
  noiseFilter.Q.value = 0.7;
  const noiseLowpass = ctx.createBiquadFilter();
  noiseLowpass.type = 'lowpass';
  noiseLowpass.frequency.value = 3600;
  noiseLowpass.Q.value = 0.3;
  const noiseGain = ctx.createGain();
  noiseGain.gain.value = p.noiseGain;
  noise.connect(noiseFilter);
  noiseFilter.connect(noiseLowpass);
  noiseLowpass.connect(noiseGain);
  noiseGain.connect(mix);
  noise.start(0);
  noise.stop(duration);

  // 마디 스케줄
  const stepDur = stepDuration(p.bpm);
  const barSec = barDuration(p.bpm);
  const barCount = Math.ceil(duration / barSec) + 1;
  for (let bar = 0; bar < barCount; bar += 1) {
    const barStart = 0.05 + bar * barSec;
    if (barStart >= duration) break;
    const holdEnd = Math.min(duration, barStart + Math.max(0.9, barSec - 0.05));

    // 패드 코드(3음 + 텐션)
    const chord = chordMidi(p.key, bar);
    const tones = [...chord.map((midi) => ({ midi, gain: 0.05 }))];
    let tension = chord[0]! + p.padTension;
    if (tension > 82) tension -= 12;
    tones.push({ midi: tension, gain: 0.024 });
    for (const tone of tones) {
      for (const spec of [
        { type: 'sine' as OscillatorType, gain: tone.gain, detune: -3 },
        { type: 'triangle' as OscillatorType, gain: tone.gain * 0.4, detune: 4 },
      ]) {
        const osc = ctx.createOscillator();
        osc.type = spec.type;
        osc.frequency.value = noteFreq(tone.midi);
        osc.detune.value = spec.detune;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, barStart);
        env.gain.linearRampToValueAtTime(spec.gain, barStart + 0.8);
        env.gain.setValueAtTime(spec.gain, holdEnd);
        env.gain.linearRampToValueAtTime(0.0001, holdEnd + 1.5);
        osc.connect(env);
        env.connect(padFilter);
        osc.start(barStart);
        osc.stop(Math.min(duration + 0.1, holdEnd + 1.55));
      }
    }

    // 하이 벨
    if (p.highBellGain > 0.016) {
      let midi = chord[chord.length - 1]! + 12;
      while (midi > 88) midi -= 12;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = noteFreq(midi);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, barStart);
      env.gain.linearRampToValueAtTime(p.highBellGain, barStart + 1.4);
      env.gain.setValueAtTime(p.highBellGain, holdEnd);
      env.gain.linearRampToValueAtTime(0.0001, holdEnd + 1.4);
      osc.connect(env);
      env.connect(mix);
      osc.start(barStart);
      osc.stop(Math.min(duration + 0.1, holdEnd + 1.45));
    }

    // 멜로디
    const notes = generateBar(r.seed, p.key, bar, notesPerBar(r.energy * 100));
    for (const note of notes) {
      const when = barStart + note.step * stepDur;
      if (when >= duration - 0.1) continue;
      const freq = noteFreq(melodyMidi(p.key, note.degree, p.melodyRegister));
      scheduleNote(ctx, mix, opts.instrument, when, freq, note.velocity);
    }

    // 노이즈 패턴
    noiseGain.gain.setValueAtTime(p.noiseGain * barNoiseFactor(r.seed, bar), barStart);
  }

  const rendered = await ctx.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;
  return encodeWavFromChannels([left, right], rendered.sampleRate || sampleRate);
}

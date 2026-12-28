import { deriveAudioParams } from '../audio/mapping';
import { createPinkNoiseBuffer, createReverbImpulse } from '../audio/noise';
import {
  barDuration,
  barNoiseFactor,
  generateBar,
  noteOffsetSec,
  notesPerBar,
  stepDuration,
} from '../audio/schedule';
import { droneMidi, melodyMidiFromDegree, noteFreq } from '../audio/scales';
import { createBellVoice, createMelodyVoice, createPadVoices } from '../audio/synth';
import { clampAxis, normalizeRecipe } from '../domain/recipe';
import type { InstrumentId, MoodRecipe } from '../domain/types';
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

export type WavMode = 'fixed' | 'loop';

/** 심리스 루프 길이(초) = 한 마디 × 마디 수. */
export function loopSeconds(bpm: number, bars = 8): number {
  return barDuration(bpm) * Math.max(1, Math.round(bars));
}

export interface OfflineWavOptions {
  instrument: InstrumentId;
  volume: number; // 0~100
  /** fixed: 30초(페이드 아웃), loop: 정수 마디 + 잔향 꼬리를 앞에 접어 넣은 심리스 루프 */
  mode?: WavMode;
  durationSec?: number;
  loopBars?: number;
}

const LOOP_TAIL_SEC = 4.5;

/**
 * 현재 레시피를 WAV로 오프라인 렌더한다. 라이브 엔진과 같은 `audio/synth.ts` 보이스를 쓴다.
 * - fixed: 30초, 앞 0.05초 페이드 인·뒤 1.5초 페이드 아웃.
 * - loop: `loopBars`마디(기본 8) 동안 렌더하고, 그 뒤 잔향 꼬리를 앞부분에 더해 이어 붙일 때 끊김이 없다.
 */
export async function renderOfflineWav(recipe: MoodRecipe, opts: OfflineWavOptions): Promise<Blob> {
  const Ctor = (globalThis.OfflineAudioContext ??
    (globalThis as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext) as typeof OfflineAudioContext | undefined;
  if (!Ctor) throw new Error('이 브라우저에서는 WAV 내보내기를 지원하지 않아요.');

  const r = normalizeRecipe(recipe);
  const p = deriveAudioParams(r);
  const mode: WavMode = opts.mode === 'loop' ? 'loop' : 'fixed';
  const bars = Math.max(1, Math.round(opts.loopBars ?? 8));
  const loopLenSec = mode === 'loop' ? loopSeconds(p.bpm, bars) : Math.max(4, opts.durationSec ?? 30);
  const tailSec = mode === 'loop' ? LOOP_TAIL_SEC : 0;
  const renderSec = loopLenSec + tailSec;
  const sampleRate = 44100;
  const ctx = new Ctor(2, Math.ceil(sampleRate * renderSec), sampleRate);

  const startAt = mode === 'loop' ? 0 : 0.05;
  const endAt = startAt + loopLenSec;
  const masterLevel = Math.max(0.0001, (clampAxis(opts.volume, 60) / 100) * 0.8);
  const master = ctx.createGain();
  if (mode === 'loop') {
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.linearRampToValueAtTime(masterLevel, 0.025);
  } else {
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.linearRampToValueAtTime(masterLevel, 0.05);
    master.gain.setValueAtTime(masterLevel, endAt - 1.5);
    master.gain.linearRampToValueAtTime(0.0001, endAt);
  }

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
  droneGain.gain.setValueAtTime(0.0001, startAt);
  droneGain.gain.linearRampToValueAtTime(Math.max(0.0001, p.droneGain), startAt + 2);
  drone.connect(droneGain);
  droneGain.connect(mix);
  drone.start(startAt);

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
  noise.start(startAt);

  // 날씨 공기층
  const air = ctx.createBufferSource();
  air.buffer = createPinkNoiseBuffer(ctx, 2, (r.seed ^ 0x5a5a) & 0xffff);
  air.loop = true;
  const airFilter = ctx.createBiquadFilter();
  airFilter.type = 'bandpass';
  airFilter.frequency.value = p.airBandHz;
  airFilter.Q.value = p.airQ;
  const airLowpass = ctx.createBiquadFilter();
  airLowpass.type = 'lowpass';
  airLowpass.frequency.value = 4200;
  airLowpass.Q.value = 0.4;
  const airGain = ctx.createGain();
  airGain.gain.value = p.airGain;
  air.connect(airFilter);
  airFilter.connect(airLowpass);
  airLowpass.connect(airGain);
  airGain.connect(mix);
  air.start(startAt);

  // 마디 스케줄(라이브 엔진과 같은 합성 함수·프레이즈·전위·휴머나이즈)
  const stepDur = stepDuration(p.bpm);
  const barSec = barDuration(p.bpm);
  const maxBars = mode === 'loop' ? bars : Math.ceil(loopLenSec / barSec) + 1;
  for (let bar = 0; bar < maxBars; bar += 1) {
    const barStart = startAt + bar * barSec;
    if (barStart >= endAt - 0.005) break;
    const holdSeconds = Math.min(barSec, Math.max(0.2, endAt - barStart));

    const padVoices = createPadVoices(ctx, padFilter, {
      key: p.key,
      bar,
      seed: r.seed,
      tension: p.padTension,
      when: barStart,
      seconds: holdSeconds,
      stereo: true,
    });
    void padVoices; // 오프라인 렌더는 버퍼 길이에서 잘리므로 별도 정지가 필요 없다.

    const bell = createBellVoice(ctx, mix, {
      key: p.key,
      bar,
      seed: r.seed,
      when: barStart,
      seconds: holdSeconds,
      gain: p.highBellGain,
      stereo: true,
    });
    void bell;

    const notes = generateBar(r.seed, p.key, bar, notesPerBar(p.energy * 100));
    for (const note of notes) {
      const when = Math.max(0, barStart + note.step * stepDur + noteOffsetSec(r.seed, bar, note.step));
      if (when >= endAt - 0.02) continue;
      const freq = noteFreq(melodyMidiFromDegree(p.key, note.degree, p.melodyRegister));
      const pan = ((note.degree + note.step) % 2 === 0 ? -1 : 1) * (0.1 + 0.08 * (note.step % 3));
      createMelodyVoice(ctx, mix, { instrument: opts.instrument, freq, velocity: note.velocity, when, pan });
    }

    const factor = barNoiseFactor(r.seed, bar);
    noiseGain.gain.setValueAtTime(p.noiseGain * factor, barStart);
    airGain.gain.setValueAtTime(p.airGain * factor, barStart);
  }

  const rendered = await ctx.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;

  if (mode === 'loop') {
    const loopFrames = Math.round(sampleRate * loopLenSec);
    const foldedLeft = new Float32Array(loopFrames);
    const foldedRight = new Float32Array(loopFrames);
    for (let i = 0; i < loopFrames; i += 1) {
      foldedLeft[i] = left[i] ?? 0;
      foldedRight[i] = right[i] ?? 0;
    }
    const tailFrames = Math.min(left.length - loopFrames, foldedLeft.length);
    for (let i = 0; i < tailFrames; i += 1) {
      foldedLeft[i] = foldedLeft[i]! + (left[loopFrames + i] ?? 0);
      foldedRight[i] = foldedRight[i]! + (right[loopFrames + i] ?? 0);
    }
    return encodeWavFromChannels([foldedLeft, foldedRight], rendered.sampleRate || sampleRate);
  }

  return encodeWavFromChannels([left, right], rendered.sampleRate || sampleRate);
}

import { deriveAudioParams } from '../audio/mapping';
import { createPinkNoiseBuffer, createReverbImpulse } from '../audio/noise';
import {
  barDuration,
  barNoiseFactor,
  generateBar,
  generateCounterLine,
  noteOffsetSec,
  notesPerBar,
  stepDuration,
} from '../audio/schedule';
import { droneMidi, melodyMidiFromDegree, noteFreq } from '../audio/scales';
import { createBellVoice, createMelodyVoice, createPadVoices } from '../audio/synth';
import { clampAxis, normalizeRecipe } from '../domain/recipe';
import type { InstrumentId, LayerMix, MoodRecipe } from '../domain/types';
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

const ALL_LAYERS: LayerMix = { pad: true, melody: true, bell: true, drone: true, noise: true };

export interface OfflineWavOptions {
  instrument: InstrumentId;
  volume: number; // 0~100
  /** fixed: 30초(페이드 아웃), loop: 정수 마디 + 잔향 꼬리를 앞에 접어 넣은 심리스 루프 */
  mode?: WavMode;
  durationSec?: number;
  loopBars?: number;
  layers?: Partial<LayerMix>;
  /** fixed 모드 페이드 길이(초) 커스터마이즈(여정 합성용) */
  fadeInSec?: number;
  fadeOutSec?: number;
}

export interface RenderedChannels {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

const LOOP_TAIL_SEC = 4.5;

/**
 * 레시피 하나를 오프라인 렌더해 좌우 채널로 돌려준다.
 * - fixed: durationSec, 페이드 인/아웃(기본 0.05/1.5초)
 * - loop: loopBars마디 + 잔향 꼬리를 앞에 접어 넣어 이어 붙일 때 끊김이 없다.
 */
export async function renderRecipeChannels(
  recipe: MoodRecipe,
  opts: OfflineWavOptions,
): Promise<RenderedChannels> {
  const Ctor = (globalThis.OfflineAudioContext ??
    (globalThis as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext) as typeof OfflineAudioContext | undefined;
  if (!Ctor) throw new Error('이 브라우저에서는 WAV 내보내기를 지원하지 않아요.');

  const r = normalizeRecipe(recipe);
  const p = deriveAudioParams(r);
  const layers: LayerMix = { ...ALL_LAYERS, ...(opts.layers ?? {}) };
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
    const fadeIn = Math.max(0.01, opts.fadeInSec ?? 0.05);
    const fadeOut = Math.max(0.02, opts.fadeOutSec ?? 1.5);
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.linearRampToValueAtTime(masterLevel, fadeIn);
    master.gain.setValueAtTime(masterLevel, Math.max(fadeIn, endAt - fadeOut));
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
  if (layers.drone) {
    const drone = ctx.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = noteFreq(droneMidi(p.key));
    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.0001, startAt);
    droneGain.gain.linearRampToValueAtTime(Math.max(0.0001, p.droneGain), startAt + 2);
    drone.connect(droneGain);
    droneGain.connect(mix);
    drone.start(startAt);
  }

  // 노이즈 레이어
  let noiseGain: GainNode | null = null;
  let airGain: GainNode | null = null;
  if (layers.noise) {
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
    noiseGain = ctx.createGain();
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
    airGain = ctx.createGain();
    airGain.gain.value = p.airGain;
    air.connect(airFilter);
    airFilter.connect(airLowpass);
    airLowpass.connect(airGain);
    airGain.connect(mix);
    air.start(startAt);
  }

  // 마디 스케줄(라이브 엔진과 같은 합성 함수·프레이즈·전위·휴머나이즈·카운터 멜로디)
  const stepDur = stepDuration(p.bpm);
  const barSec = barDuration(p.bpm);
  const maxBars = mode === 'loop' ? bars : Math.ceil(loopLenSec / barSec) + 1;
  for (let bar = 0; bar < maxBars; bar += 1) {
    const barStart = startAt + bar * barSec;
    if (barStart >= endAt - 0.005) break;
    const holdSeconds = Math.min(barSec, Math.max(0.2, endAt - barStart));

    if (layers.pad) {
      const padVoices = createPadVoices(ctx, padFilter, {
        key: p.key,
        bar,
        seed: r.seed,
        tension: p.padTension,
        when: barStart,
        seconds: holdSeconds,
        stereo: true,
      });
      void padVoices;
    }

    if (layers.bell) {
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
    }

    if (layers.melody) {
      const notes = generateBar(r.seed, p.key, bar, notesPerBar(p.energy * 100));
      for (const note of notes) {
        const when = Math.max(0, barStart + note.step * stepDur + noteOffsetSec(r.seed, bar, note.step));
        if (when >= endAt - 0.02) continue;
        const freq = noteFreq(melodyMidiFromDegree(p.key, note.degree, p.melodyRegister));
        const pan = ((note.degree + note.step) % 2 === 0 ? -1 : 1) * (0.1 + 0.08 * (note.step % 3));
        createMelodyVoice(ctx, mix, {
          instrument: opts.instrument,
          freq,
          velocity: note.velocity,
          when,
          pan,
        });
      }
      const counter = generateCounterLine(r.seed, p.key, bar);
      for (const note of counter) {
        const when = Math.max(0, barStart + note.step * stepDur + noteOffsetSec(r.seed, bar, note.step));
        if (when >= endAt - 0.02) continue;
        const register = Math.max(0, p.melodyRegister - 12);
        const freq = noteFreq(melodyMidiFromDegree(p.key, note.degree, register));
        const pan = ((note.step / 8) % 2 === 0 ? 1 : -1) * 0.28;
        createMelodyVoice(ctx, mix, {
          instrument: opts.instrument,
          freq,
          velocity: note.velocity * 0.62,
          when,
          pan,
        });
      }
    }

    const factor = barNoiseFactor(r.seed, bar);
    noiseGain?.gain.setValueAtTime(p.noiseGain * factor, barStart);
    airGain?.gain.setValueAtTime(p.airGain * factor, barStart);
  }

  const rendered = await ctx.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;
  const rate = rendered.sampleRate || sampleRate;

  if (mode === 'loop') {
    const loopFrames = Math.round(rate * loopLenSec);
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
    return { left: foldedLeft, right: foldedRight, sampleRate: rate };
  }

  return { left: left.slice(), right: right.slice(), sampleRate: rate };
}

/** 현재 레시피를 WAV Blob으로 오프라인 렌더한다. */
export async function renderOfflineWav(recipe: MoodRecipe, opts: OfflineWavOptions): Promise<Blob> {
  const channels = await renderRecipeChannels(recipe, opts);
  return encodeWavFromChannels([channels.left, channels.right], channels.sampleRate);
}

export interface JourneyWavOptions {
  instrument: InstrumentId;
  volume: number;
  secondsPer: number;
  layers?: Partial<LayerMix>;
  crossfadeSec?: number;
}

/**
 * 여러 기분을 순서대로 이어 붙인 여정 WAV.
 * 구간마다 레시피를 렌더하고, 경계에서 2.5초 등출력(equal-power) 크로스페이드로 자연스럽게 섞는다.
 */
export async function renderJourneyWav(
  waypoints: readonly MoodRecipe[],
  opts: JourneyWavOptions,
): Promise<Blob> {
  if (waypoints.length === 0) throw new Error('여정에 기분이 없어요.');
  const secondsPer = Math.max(4, opts.secondsPer);
  const crossfade = Math.min(secondsPer * 0.4, Math.max(0.5, opts.crossfadeSec ?? 2.5));
  const segments: RenderedChannels[] = [];
  for (const waypoint of waypoints) {
    segments.push(
      await renderRecipeChannels(waypoint, {
        instrument: opts.instrument,
        volume: opts.volume,
        mode: 'fixed',
        durationSec: secondsPer,
        layers: opts.layers,
        fadeInSec: 0.03,
        fadeOutSec: 0.03,
      }),
    );
  }
  const sampleRate = segments[0]!.sampleRate;
  const segFrames = segments[0]!.left.length;
  const overlapFrames = Math.min(Math.round(crossfade * sampleRate), Math.floor(segFrames / 2));
  const stepFrames = segFrames - overlapFrames;
  const totalFrames = stepFrames * (segments.length - 1) + segFrames;

  const outL = new Float32Array(totalFrames);
  const outR = new Float32Array(totalFrames);
  for (let s = 0; s < segments.length; s += 1) {
    const seg = segments[s]!;
    const offset = s * stepFrames;
    for (let i = 0; i < segFrames; i += 1) {
      let gain = 1;
      if (s > 0 && i < overlapFrames) {
        gain = Math.sin((i / overlapFrames) * (Math.PI / 2));
      }
      if (s < segments.length - 1 && i >= segFrames - overlapFrames) {
        const progress = (i - (segFrames - overlapFrames)) / overlapFrames;
        gain = Math.min(gain, Math.cos(progress * (Math.PI / 2)));
      }
      outL[offset + i] = outL[offset + i]! + (seg.left[i] ?? 0) * gain;
      outR[offset + i] = outR[offset + i]! + (seg.right[i] ?? 0) * gain;
    }
  }
  return encodeWavFromChannels([outL, outR], sampleRate);
}

import { clampAxis, normalizeRecipe } from '../domain/recipe';
import { getBreathPattern, type BreathPattern, type BreathPatternId } from '../domain/breathing';
import type { InstrumentId, KeyId, LayerMix, MoodRecipe } from '../domain/types';
import { buildBreathWave } from './breath-wave';
import { createTickClock } from './clock';
import { deriveAudioParams, type AudioParams } from './mapping';
import { createPinkNoiseBuffer, createReverbImpulse } from './noise';
import { droneMidi, melodyMidiFromDegree, noteFreq } from './scales';
import {
  barDuration,
  barNoiseFactor,
  generateBar,
  generateCounterLine,
  noteOffsetSec,
  notesPerBar,
  stepDuration,
  type BarNote,
} from './schedule';
import { createBellVoice, createMelodyVoice, createPadVoices, type SynthVoice } from './synth';

const LOOKAHEAD_SEC = 0.1;
const LOOKAHEAD_HIDDEN_SEC = 1.5;
const SCHEDULER_INTERVAL_MS = 25;
const FADE_IN_SEC = 0.8;
const FADE_OUT_SEC = 0.4;
const MASTER_CEILING = 0.8;
const SMOOTH_SEC = 0.15;

export interface MoodAudioDeps {
  contextFactory?: () => AudioContext;
  /** 사용자가 끄지 않았는데 컨텍스트가 running이 아니게 된 경우(인터럽션 등) 호출된다. */
  onStateChange?: (state: AudioContextState) => void;
}

interface Graph {
  master: GainNode;
  compressor: DynamicsCompressorNode;
  mix: GainNode;
  dry: GainNode;
  convolverA: ConvolverNode;
  convolverB: ConvolverNode;
  convGainA: GainNode;
  convGainB: GainNode;
  activeConv: 0 | 1;
  wet: GainNode;
  padFilter: BiquadFilterNode;
  padPost: GainNode;
  padOut: GainNode;
  padLfo: OscillatorNode;
  padLfoDepth: GainNode;
  melodyBus: GainNode;
  bellBus: GainNode;
  droneBus: GainNode;
  noiseBus: GainNode;
  droneOsc: OscillatorNode;
  droneGain: GainNode;
  noiseFilter: BiquadFilterNode;
  noiseLowpass: BiquadFilterNode;
  noiseGain: GainNode;
  noiseSource: AudioBufferSourceNode | null;
  noiseSourceGain: GainNode | null;
  airFilter: BiquadFilterNode;
  airLowpass: BiquadFilterNode;
  airGain: GainNode;
  airSource: AudioBufferSourceNode | null;
  airSourceGain: GainNode | null;
  breathOsc: OscillatorNode | null;
  breathDepth: GainNode | null;
  voices: Set<AudioScheduledSourceNode>;
}

const ALL_LAYERS: LayerMix = { pad: true, melody: true, bell: true, drone: true, noise: true };

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;
type NavigatorWithAudioSession = Navigator & { audioSession?: { type?: string } };

/**
 * 무드 신스 Web Audio 합성 엔진(v1.1).
 * - `AudioContext`는 첫 `start()`(사용자 클릭)에서만 만든다.
 * - 슬라이더 변경은 그래프를 새로 만들지 않고 `setTargetAtTime`으로 반영한다.
 * - 조성·템포·시드·악기 변경은 다음 마디 경계에서 반영한다.
 * - 컨텍스트가 실제로 running이 된 뒤에만 재생 상태가 된다.
 */
export class MoodAudioEngine {
  private readonly deps: MoodAudioDeps;
  private ctx: AudioContext | null = null;
  private graph: Graph | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;

  private recipe: MoodRecipe;
  private params: AudioParams;
  private volume = 60;
  private instrument: InstrumentId;

  private _playing = false;
  private hidden = false;
  private intentionalSuspend = false;
  private breathSync = false;
  private breathPattern: BreathPattern = getBreathPattern('4-6');
  private layers: LayerMix = { ...ALL_LAYERS };
  private analyser: AnalyserNode | null = null;

  private readonly clock = createTickClock();
  private teardownTimer: ReturnType<typeof setTimeout> | null = null;

  // 스케줄러 상태
  private currentKey: KeyId;
  private currentInstrument: InstrumentId;
  private runtimeSeed: number;
  private stepDur = 0.3;
  private nextBar = 0;
  private currentBar = 0;
  private step = 0;
  private nextStepTime = 0;
  private barNotes: BarNote[] = [];
  private counterNotes: BarNote[] = [];
  private pendingSeed: number | null = null;

  constructor(recipe: MoodRecipe, opts: { volume?: number; instrument?: InstrumentId } & MoodAudioDeps = {}) {
    this.deps = { contextFactory: opts.contextFactory, onStateChange: opts.onStateChange };
    this.recipe = normalizeRecipe(recipe);
    this.params = deriveAudioParams(this.recipe);
    this.volume = clampAxis(opts.volume ?? 60, 60);
    this.instrument = opts.instrument ?? 'musicbox';
    this.currentKey = this.params.key;
    this.currentInstrument = this.instrument;
    this.runtimeSeed = this.recipe.seed;
  }

  get isPlaying(): boolean {
    return this._playing;
  }

  get contextState(): AudioContextState | 'none' {
    return this.ctx ? this.ctx.state : 'none';
  }

  /** 이 환경에서 Web Audio를 쓸 수 있는지. */
  isSupported(): boolean {
    if (this.deps.contextFactory) return true;
    const w = globalThis as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
    return typeof w.AudioContext === 'function' || typeof w.webkitAudioContext === 'function';
  }

  private createContext(): AudioContext | null {
    if (this.deps.contextFactory) return this.deps.contextFactory();
    const w = globalThis as unknown as {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return null;
    try {
      return new Ctor({ latencyHint: 'interactive' });
    } catch {
      try {
        return new Ctor();
      } catch {
        return null;
      }
    }
  }

  private attachStateWatcher(ctx: AudioContext): void {
    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', this.handleStateChange);
    }
  }

  private readonly handleStateChange = (): void => {
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'running') {
      // 탭 복귀·인터럽션 해제 등으로 다시 돌아오면 그동안 바뀐 파라미터를 다시 반영한다.
      this.applyContinuous();
      return;
    }
    if (this._playing && !this.intentionalSuspend) {
      this.deps.onStateChange?.(ctx.state);
    }
  };

  private masterLevel(): number {
    return Math.max(0.0001, (this.volume / 100) * MASTER_CEILING);
  }

  /** iOS Safari 등에서 무음 스위치와 무관하게 재생되도록 오디오 세션 유형을 요청한다(지원 시). */
  private applyAudioSession(): void {
    try {
      const session = (navigator as NavigatorWithAudioSession).audioSession;
      if (session && 'type' in session) session.type = 'playback';
    } catch {
      // 미지원 브라우저
    }
  }

  /**
   * 사용자 클릭 안에서 호출. 첫 호출에서만 AudioContext를 만들고,
   * 실제로 running 상태가 확인된 뒤에만 재생 상태가 된다(실패 시 isPlaying=false 유지).
   */
  async start(): Promise<void> {
    if (this._playing) {
      if (this.ctx && this.ctx.state !== 'running') {
        try {
          await this.ctx.resume();
        } catch {
          // ignore
        }
      }
      return;
    }

    // 페이드 아웃 중에 다시 켜면 즉시 정리하고 새로 시작한다.
    if (this.teardownTimer !== null) {
      clearTimeout(this.teardownTimer);
      this.teardownTimer = null;
      this.teardownGraph();
    }

    if (this.ctx && this.ctx.state === 'closed') {
      this.ctx = null;
      this.recordDest = null;
    }
    if (!this.ctx) {
      const ctx = this.createContext();
      if (!ctx) return;
      this.ctx = ctx;
      this.attachStateWatcher(ctx);
    }
    const ctx = this.ctx;

    this.applyAudioSession();
    this.intentionalSuspend = false;

    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        // iOS 등에서 거부되면 아래 running 확인에서 실패로 처리된다.
      }
    }
    if (this._playing) return;
    if (ctx.state !== 'running') return;

    if (!this.graph) this.graph = this.buildGraph(ctx);
    const graph = this.graph;
    const now = ctx.currentTime;

    // 마스터 페이드 인(0.8초)
    const g = graph.master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(0.0001, now);
    g.linearRampToValueAtTime(this.masterLevel(), now + FADE_IN_SEC);

    // 초기 파라미터 적용
    graph.convolverA.buffer = createReverbImpulse(ctx, 2.5, 3, this.recipe.seed);
    graph.convGainA.gain.value = 1;
    graph.convGainB.gain.value = 0.0001;
    graph.activeConv = 0;
    graph.padFilter.frequency.setValueAtTime(this.params.cutoffHz, now);
    graph.padLfo.frequency.setValueAtTime(this.params.padLfoHz, now);
    graph.padLfoDepth.gain.setValueAtTime(Math.min(240, this.params.cutoffHz * 0.12), now);
    graph.droneOsc.frequency.setValueAtTime(this.params.droneHz, now);
    graph.droneGain.gain.setValueAtTime(this.params.droneGain, now);
    graph.noiseFilter.frequency.setValueAtTime(this.params.noiseBandHz, now);
    graph.noiseGain.gain.setValueAtTime(this.params.noiseGain, now);
    graph.airFilter.frequency.setValueAtTime(this.params.airBandHz, now);
    graph.airFilter.Q.setValueAtTime(this.params.airQ, now);
    graph.airGain.gain.setValueAtTime(this.params.airGain, now);
    graph.wet.gain.setValueAtTime(this.params.reverbWet, now);
    this.applyBreathSync();
    this.applyLayers(now);

    // 스케줄러 초기화
    this._playing = true;
    this.currentKey = this.params.key;
    this.currentInstrument = this.instrument;
    this.runtimeSeed = this.recipe.seed;
    this.pendingSeed = null;
    this.stepDur = stepDuration(this.params.bpm);
    this.nextBar = 0;
    this.currentBar = 0;
    this.step = 0;
    this.barNotes = [];
    this.counterNotes = [];
    this.nextStepTime = now + 0.06;

    this.clock.start(() => this.tick(), SCHEDULER_INTERVAL_MS);
    this.tick();

    // 스케줄 직후에도 확인: 중간에 멈췄다면 재생 상태를 되돌린다.
    if (ctx.state !== 'running') {
      this._playing = false;
      this.clock.stop();
      this.teardownGraph();
    }
  }

  /** 페이드 아웃(0.4초) 뒤 보이스를 정리하고 컨텍스트를 잠시 멈춘다. */
  stop(): void {
    if (!this._playing) return;
    this._playing = false;
    this.clock.stop();
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) {
      this.teardownGraph();
      return;
    }
    const now = ctx.currentTime;
    try {
      const gain = graph.master.gain;
      const holdable = gain as AudioParam & { cancelAndHoldAtTime?: (time: number) => void };
      if (typeof holdable.cancelAndHoldAtTime === 'function') {
        holdable.cancelAndHoldAtTime(now);
      } else {
        gain.cancelScheduledValues(now);
      }
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.linearRampToValueAtTime(0.0001, now + FADE_OUT_SEC);
    } catch {
      // 파라미터 자동화가 실패해도 정리는 계속한다.
    }
    if (this.teardownTimer !== null) clearTimeout(this.teardownTimer);
    this.teardownTimer = setTimeout(
      () => {
        this.teardownTimer = null;
        this.teardownGraph();
        if (this.ctx && this.ctx.state === 'running') {
          this.intentionalSuspend = true;
          void this.ctx
            .suspend()
            .catch(() => undefined)
            .finally(() => {
              this.intentionalSuspend = false;
            });
        }
      },
      FADE_OUT_SEC * 1000 + 40,
    );
  }

  /** 탭이 숨겨졌을 때 소리를 잠시 멈춘다(상태는 유지). */
  async suspendForHidden(): Promise<void> {
    if (this.ctx && this.ctx.state === 'running') {
      this.intentionalSuspend = true;
      try {
        await this.ctx.suspend();
      } catch {
        this.intentionalSuspend = false;
      }
    }
  }

  /** 탭으로 돌아왔을 때 다시 시작한다. 브라우저가 거부하면 false. */
  async resumeFromHidden(): Promise<boolean> {
    if (!this.ctx) return false;
    this.intentionalSuspend = false;
    try {
      if (this.ctx.state !== 'running') await this.ctx.resume();
      const ok = this.ctx.state === 'running';
      if (ok) this.applyContinuous();
      return ok;
    } catch {
      return false;
    }
  }

  /** 탭 숨김 상태 알림(숨김 상태에서 계속 재생할 때 lookahead를 늘린다). */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!hidden) {
      this.applyContinuous();
      this.tick();
    }
  }

  /** 슬라이더 변경. 그래프는 그대로 두고 파라미터만 부드럽게 바꾼다. */
  setRecipe(recipe: MoodRecipe): void {
    this.recipe = normalizeRecipe(recipe);
    this.params = deriveAudioParams(this.recipe);
    if (this.recipe.seed !== this.runtimeSeed) this.pendingSeed = this.recipe.seed;
    this.applyContinuous();
  }

  /** 볼륨(0~100). 기본 60, 마스터 게인 최대 0.8. */
  setVolume(volume0to100: number): void {
    this.volume = clampAxis(volume0to100, 60);
    const ctx = this.ctx;
    const graph = this.graph;
    if (ctx && graph && this._playing) {
      const now = ctx.currentTime;
      graph.master.gain.cancelScheduledValues(now);
      graph.master.gain.setTargetAtTime(this.masterLevel(), now, 0.06);
    }
  }

  /** 멜로디 악기(패드·오르골·일렉트릭 피아노). 다음 마디부터 반영. */
  setInstrument(id: InstrumentId): void {
    this.instrument = id;
  }

  /** 레이어(패드·멜로디·벨·드론·노이즈) 켬/끔. 0.15초 부드럽게 전환한다. */
  setLayers(layers: Partial<LayerMix>): void {
    this.layers = { ...this.layers, ...layers };
    const ctx = this.ctx;
    if (ctx) this.applyLayers(ctx.currentTime);
  }

  private layerGain(enabled: boolean): number {
    return enabled ? 1 : 0;
  }

  private applyLayers(now: number): void {
    const g = this.graph;
    if (!g) return;
    try {
      g.padOut.gain.setTargetAtTime(this.layerGain(this.layers.pad), now, 0.08);
      g.melodyBus.gain.setTargetAtTime(this.layerGain(this.layers.melody), now, 0.08);
      g.bellBus.gain.setTargetAtTime(this.layerGain(this.layers.bell), now, 0.08);
      g.droneBus.gain.setTargetAtTime(this.layerGain(this.layers.drone), now, 0.08);
      g.noiseBus.gain.setTargetAtTime(this.layerGain(this.layers.noise), now, 0.08);
    } catch {
      // ignore
    }
  }

  /** 스펙트럼 표시용 분석기(compressor 뒤). 재생 전에는 null. */
  getAnalyser(): AnalyserNode | null {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return null;
    if (!this.analyser) {
      try {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.82;
        graph.compressor.connect(analyser);
        this.analyser = analyser;
      } catch {
        this.analyser = null;
      }
    }
    return this.analyser;
  }

  /** 수면 타이머용: 마스터 볼륨을 seconds 동안 0까지 부드럽게 줄인다. */
  fadeOut(seconds: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph || !this._playing) return;
    try {
      const now = ctx.currentTime;
      const dur = Math.max(0.5, Math.min(600, seconds));
      const gain = graph.master.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.linearRampToValueAtTime(0.0001, now + dur);
    } catch {
      // ignore
    }
  }

  /** 호흡 가이드에 패드 게인을 맞춘다. 패턴을 바꾸면 파형·주기를 바로 갱신한다. */
  setBreathSync(enabled: boolean, pattern?: BreathPattern | BreathPatternId): void {
    this.breathSync = enabled;
    if (pattern) this.breathPattern = typeof pattern === 'string' ? getBreathPattern(pattern) : pattern;
    this.applyBreathSync();
  }

  setBreathPattern(pattern: BreathPattern | BreathPatternId): void {
    this.breathPattern = typeof pattern === 'string' ? getBreathPattern(pattern) : pattern;
    if (this.breathSync) this.applyBreathSync();
  }

  /** 녹화용 출력 노드(MediaStreamAudioDestinationNode). 필요할 때 만든다. */
  get outputNode(): AudioNode {
    const dest = this.ensureRecordDest();
    if (!dest) throw new Error('AudioContext가 아직 준비되지 않았어요.');
    return dest;
  }

  getOutputNode(): AudioNode {
    return this.outputNode;
  }

  getMediaStream(): MediaStream | null {
    return this.ensureRecordDest()?.stream ?? null;
  }

  private ensureRecordDest(): MediaStreamAudioDestinationNode | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    if (!this.recordDest && typeof ctx.createMediaStreamDestination === 'function') {
      try {
        this.recordDest = ctx.createMediaStreamDestination();
        if (this.graph && this.graph.compressor) this.graph.compressor.connect(this.recordDest);
      } catch {
        this.recordDest = null;
      }
    }
    return this.recordDest;
  }

  // ───────────────────────── 그래프 ─────────────────────────

  private buildGraph(ctx: AudioContext): Graph {
    const master = ctx.createGain();
    master.gain.value = 0.0001;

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

    // 이중 컨볼버: 시드가 바뀔 때 비활성 컨볼버에 새 임펄스를 넣고 게인을 교차 페이드한다.
    const convolverA = ctx.createConvolver();
    convolverA.buffer = createReverbImpulse(ctx, 2.5, 3, this.recipe.seed);
    const convolverB = ctx.createConvolver();
    const convGainA = ctx.createGain();
    convGainA.gain.value = 1;
    const convGainB = ctx.createGain();
    convGainB.gain.value = 0.0001;
    const wet = ctx.createGain();
    wet.gain.value = this.params.reverbWet;
    mix.connect(convolverA);
    convolverA.connect(convGainA);
    convGainA.connect(wet);
    mix.connect(convolverB);
    convolverB.connect(convGainB);
    convGainB.connect(wet);
    wet.connect(master);

    // 패드 버스: lowpass + LFO + 호흡용 post gain
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = this.params.cutoffHz;
    padFilter.Q.value = 0.5;
    const padPost = ctx.createGain();
    padPost.gain.value = 0.85;
    const padOut = ctx.createGain();
    padOut.gain.value = this.layerGain(this.layers.pad);
    padFilter.connect(padPost);
    padPost.connect(padOut);
    padOut.connect(mix);

    // 레이어 버스(각 레이어를 개별로 끄고 켠다)
    const melodyBus = ctx.createGain();
    const bellBus = ctx.createGain();
    const droneBus = ctx.createGain();
    const noiseBus = ctx.createGain();
    melodyBus.gain.value = this.layerGain(this.layers.melody);
    bellBus.gain.value = this.layerGain(this.layers.bell);
    droneBus.gain.value = this.layerGain(this.layers.drone);
    noiseBus.gain.value = this.layerGain(this.layers.noise);
    melodyBus.connect(mix);
    bellBus.connect(mix);
    droneBus.connect(mix);
    noiseBus.connect(mix);

    const padLfo = ctx.createOscillator();
    padLfo.type = 'sine';
    padLfo.frequency.value = this.params.padLfoHz;
    const padLfoDepth = ctx.createGain();
    padLfoDepth.gain.value = Math.min(240, this.params.cutoffHz * 0.12);
    padLfo.connect(padLfoDepth);
    padLfoDepth.connect(padFilter.frequency);
    padLfo.start();

    // 저역 드론
    const droneOsc = ctx.createOscillator();
    droneOsc.type = 'sine';
    droneOsc.frequency.value = noteFreq(droneMidi(this.params.key));
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0;
    droneOsc.connect(droneGain);
    droneGain.connect(droneBus);
    droneOsc.start();

    // 노이즈 레이어(2초 루프 핑크 노이즈, 이음매 교차 혼합)
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = this.params.noiseBandHz;
    noiseFilter.Q.value = 0.7;
    const noiseLowpass = ctx.createBiquadFilter();
    noiseLowpass.type = 'lowpass';
    noiseLowpass.frequency.value = 3600;
    noiseLowpass.Q.value = 0.3;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;
    noiseFilter.connect(noiseLowpass);
    noiseLowpass.connect(noiseGain);
    noiseGain.connect(noiseBus);

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = createPinkNoiseBuffer(ctx, 2, this.recipe.seed);
    noiseSource.loop = true;
    const noiseSourceGain = ctx.createGain();
    noiseSourceGain.gain.value = 1;
    noiseSource.connect(noiseSourceGain);
    noiseSourceGain.connect(noiseFilter);
    noiseSource.start();

    // 날씨 공기층(비·눈·바람 질감)
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = this.params.airBandHz;
    airFilter.Q.value = this.params.airQ;
    const airLowpass = ctx.createBiquadFilter();
    airLowpass.type = 'lowpass';
    airLowpass.frequency.value = 4200;
    airLowpass.Q.value = 0.4;
    const airGain = ctx.createGain();
    airGain.gain.value = 0;
    airFilter.connect(airLowpass);
    airLowpass.connect(airGain);
    airGain.connect(noiseBus);

    const airSource = ctx.createBufferSource();
    airSource.buffer = createPinkNoiseBuffer(ctx, 2, (this.recipe.seed ^ 0x5a5a) & 0xffff);
    airSource.loop = true;
    const airSourceGain = ctx.createGain();
    airSourceGain.gain.value = 1;
    airSource.connect(airSourceGain);
    airSourceGain.connect(airFilter);
    airSource.start();

    if (this.recordDest) {
      try {
        compressor.connect(this.recordDest);
      } catch {
        // ignore
      }
    }

    return {
      master,
      compressor,
      mix,
      dry,
      convolverA,
      convolverB,
      convGainA,
      convGainB,
      activeConv: 0,
      wet,
      padFilter,
      padPost,
      padOut,
      padLfo,
      padLfoDepth,
      melodyBus,
      bellBus,
      droneBus,
      noiseBus,
      droneOsc,
      droneGain,
      noiseFilter,
      noiseLowpass,
      noiseGain,
      noiseSource,
      noiseSourceGain,
      airFilter,
      airLowpass,
      airGain,
      airSource,
      airSourceGain,
      breathOsc: null,
      breathDepth: null,
      voices: new Set(),
    };
  }

  private teardownGraph(): void {
    const graph = this.graph;
    this.graph = null;
    this.analyser = null;
    if (!graph) return;

    for (const src of Array.from(graph.voices)) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // 이미 끝난 소스
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
    }
    graph.voices.clear();

    for (const node of [graph.padLfo, graph.droneOsc, graph.breathOsc]) {
      if (!node) continue;
      try {
        node.stop();
      } catch {
        // ignore
      }
    }
    for (const source of [graph.noiseSource, graph.airSource]) {
      if (!source) continue;
      try {
        source.stop();
      } catch {
        // ignore
      }
    }

    const nodes: AudioNode[] = [];
    const push = (node: AudioNode | null): void => {
      if (node) nodes.push(node);
    };
    push(graph.padLfo);
    push(graph.padLfoDepth);
    push(graph.droneOsc);
    push(graph.droneGain);
    push(graph.noiseSource);
    push(graph.noiseSourceGain);
    push(graph.noiseFilter);
    push(graph.noiseLowpass);
    push(graph.noiseGain);
    push(graph.airSource);
    push(graph.airSourceGain);
    push(graph.airFilter);
    push(graph.airLowpass);
    push(graph.airGain);
    push(graph.padFilter);
    push(graph.padPost);
    push(graph.padOut);
    push(graph.melodyBus);
    push(graph.bellBus);
    push(graph.droneBus);
    push(graph.noiseBus);
    push(graph.breathOsc);
    push(graph.breathDepth);
    push(graph.mix);
    push(graph.dry);
    push(graph.convolverA);
    push(graph.convolverB);
    push(graph.convGainA);
    push(graph.convGainB);
    push(graph.wet);
    push(graph.master);
    push(graph.compressor);
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
  }

  private track(graph: Graph, voice: SynthVoice): void {
    for (const src of voice.sources) {
      try {
        src.stop(voice.stopAt);
      } catch {
        // ignore
      }
      graph.voices.add(src);
      src.onended = () => {
        graph.voices.delete(src);
        try {
          src.disconnect();
        } catch {
          // ignore
        }
        for (const node of voice.nodes) {
          try {
            node.disconnect();
          } catch {
            // ignore
          }
        }
      };
    }
  }

  // ───────────────────────── 파라미터 반영 ─────────────────────────

  private applyContinuous(): void {
    const ctx = this.ctx;
    const g = this.graph;
    if (!ctx || !g) return;
    const now = ctx.currentTime;
    const p = this.params;
    try {
      g.padFilter.frequency.setTargetAtTime(p.cutoffHz, now, SMOOTH_SEC);
      g.padLfo.frequency.setTargetAtTime(p.padLfoHz, now, SMOOTH_SEC);
      g.padLfoDepth.gain.setTargetAtTime(Math.min(240, p.cutoffHz * 0.12), now, SMOOTH_SEC);
      g.wet.gain.setTargetAtTime(p.reverbWet, now, SMOOTH_SEC);
      g.noiseFilter.frequency.setTargetAtTime(p.noiseBandHz, now, SMOOTH_SEC);
      g.airFilter.frequency.setTargetAtTime(p.airBandHz, now, SMOOTH_SEC);
      g.airFilter.Q.setTargetAtTime(p.airQ, now, SMOOTH_SEC);
      if (this._playing) {
        g.droneGain.gain.setTargetAtTime(p.droneGain * this.layerGain(this.layers.drone), now, SMOOTH_SEC);
        g.noiseGain.gain.setTargetAtTime(p.noiseGain * this.layerGain(this.layers.noise), now, SMOOTH_SEC);
        g.airGain.gain.setTargetAtTime(p.airGain * this.layerGain(this.layers.noise), now, SMOOTH_SEC);
      }
    } catch {
      // ignore
    }
  }

  private applyBreathSync(): void {
    const ctx = this.ctx;
    const g = this.graph;
    if (!ctx || !g) return;
    const pattern = this.breathPattern;
    if (this.breathSync) {
      try {
        if (g.breathOsc) {
          g.breathOsc.setPeriodicWave(buildBreathWave(ctx, pattern));
          g.breathOsc.frequency.setTargetAtTime(1 / pattern.cycleSeconds, ctx.currentTime, 0.05);
        } else {
          const osc = ctx.createOscillator();
          osc.setPeriodicWave(buildBreathWave(ctx, pattern));
          osc.frequency.value = 1 / pattern.cycleSeconds;
          const depth = ctx.createGain();
          depth.gain.value = 0.2;
          osc.connect(depth);
          depth.connect(g.padPost.gain);
          g.padPost.gain.setTargetAtTime(0.82, ctx.currentTime, 0.2);
          osc.start();
          g.breathOsc = osc;
          g.breathDepth = depth;
        }
      } catch {
        g.breathOsc = null;
        g.breathDepth = null;
      }
    } else if (g.breathOsc) {
      try {
        g.breathOsc.stop();
      } catch {
        // ignore
      }
      try {
        g.breathOsc.disconnect();
        g.breathDepth?.disconnect();
      } catch {
        // ignore
      }
      g.breathOsc = null;
      g.breathDepth = null;
      try {
        g.padPost.gain.setTargetAtTime(0.85, ctx.currentTime, 0.2);
      } catch {
        // ignore
      }
    }
  }

  // ───────────────────────── 스케줄러(16분음표 + 0.1초 lookahead) ─────────────────────────

  private tick(): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!this._playing || !ctx || !graph) return;

    const now = ctx.currentTime;

    // 탭이 오래 숨어 있다 돌아온 경우 등 박자가 크게 밀리면 다음 마디부터 다시 맞춘다.
    if (this.nextStepTime < now - 0.25) {
      this.step = 0;
      this.barNotes = [];
      this.nextStepTime = now + 0.05;
    }

    const horizon = now + (this.hidden ? LOOKAHEAD_HIDDEN_SEC : LOOKAHEAD_SEC);
    let guard = 0;
    while (this.nextStepTime < horizon && guard < 96) {
      guard += 1;
      const when = Math.max(this.nextStepTime, now + 0.005);
      if (this.step === 0) this.beginBar(this.nextBar, when);
      for (const note of this.barNotes) {
        if (note.step === this.step) this.playMelodyNote(when, note, false);
      }
      if (this.layers.melody) {
        for (const note of this.counterNotes) {
          if (note.step === this.step) this.playMelodyNote(when, note, true);
        }
      }
      this.nextStepTime += this.stepDur;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.nextBar += 1;
    }
  }

  private beginBar(barIndex: number, when: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;

    // 조성·템포·악기는 다음 마디부터. 시드가 바뀌었으면 리버브·노이즈도 새로 만든다.
    this.currentKey = this.params.key;
    this.currentInstrument = this.instrument;
    this.currentBar = barIndex;
    this.stepDur = stepDuration(this.params.bpm);

    if (this.pendingSeed !== null) {
      const nextSeed = this.pendingSeed;
      this.pendingSeed = null;
      if (nextSeed !== this.runtimeSeed) {
        this.runtimeSeed = nextSeed;
        this.swapReverb(nextSeed, when);
        this.swapNoiseSource(nextSeed, when);
      }
    }

    const seconds = barDuration(this.params.bpm);
    this.barNotes = generateBar(
      this.runtimeSeed,
      this.currentKey,
      barIndex,
      notesPerBar(this.params.energy * 100),
    );
    this.counterNotes = this.layers.melody
      ? generateCounterLine(this.runtimeSeed, this.currentKey, barIndex)
      : [];

    if (this.layers.pad) this.schedulePad(when, seconds, barIndex);
    if (this.layers.bell) this.scheduleHighBell(when, seconds, barIndex);

    try {
      const factor = barNoiseFactor(this.runtimeSeed, barIndex);
      const noiseLayer = this.layerGain(this.layers.noise);
      graph.droneOsc.frequency.setTargetAtTime(noteFreq(droneMidi(this.currentKey)), when, 0.3);
      graph.noiseGain.gain.setTargetAtTime(this.params.noiseGain * factor * noiseLayer, when, 0.25);
      graph.airGain.gain.setTargetAtTime(this.params.airGain * factor * noiseLayer, when, 0.25);
      graph.wet.gain.setTargetAtTime(this.params.reverbWet, when, 0.2);
      graph.padFilter.frequency.setTargetAtTime(this.params.cutoffHz, when, 0.2);
      graph.padLfo.frequency.setTargetAtTime(this.params.padLfoHz, when, 0.2);
      graph.padLfoDepth.gain.setTargetAtTime(Math.min(240, this.params.cutoffHz * 0.12), when, 0.2);
      graph.airFilter.frequency.setTargetAtTime(this.params.airBandHz, when, 0.3);
      graph.airFilter.Q.setTargetAtTime(this.params.airQ, when, 0.3);
    } catch {
      // ignore
    }
  }

  /** 비활성 컨볼버에 새 시드의 임펄스를 넣고 게인을 0.5초 동안 교차 페이드한다. */
  private swapReverb(seed: number, when: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
    try {
      const nextActive: 0 | 1 = graph.activeConv === 0 ? 1 : 0;
      const nextConv = nextActive === 0 ? graph.convolverA : graph.convolverB;
      const nextGain = nextActive === 0 ? graph.convGainA : graph.convGainB;
      const prevGain = graph.activeConv === 0 ? graph.convGainA : graph.convGainB;
      nextConv.buffer = createReverbImpulse(ctx, 2.5, 3, seed);
      nextGain.gain.cancelScheduledValues(when);
      nextGain.gain.setValueAtTime(0.0001, when);
      nextGain.gain.linearRampToValueAtTime(1, when + 0.5);
      prevGain.gain.cancelScheduledValues(when);
      prevGain.gain.setValueAtTime(Math.max(0.0001, prevGain.gain.value), when);
      prevGain.gain.linearRampToValueAtTime(0.0001, when + 0.5);
      graph.activeConv = nextActive;
    } catch {
      // ignore
    }
  }

  private swapNoiseSource(seed: number, when: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
    try {
      const oldSource = graph.noiseSource;
      const oldGain = graph.noiseSourceGain;

      const src = ctx.createBufferSource();
      src.buffer = createPinkNoiseBuffer(ctx, 2, seed);
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(1, when + 0.25);
      src.connect(gain);
      gain.connect(graph.noiseFilter);
      src.start(when);
      graph.noiseSource = src;
      graph.noiseSourceGain = gain;

      if (oldSource && oldGain) {
        try {
          oldGain.gain.cancelScheduledValues(when);
          oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), when);
          oldGain.gain.linearRampToValueAtTime(0.0001, when + 0.25);
          oldSource.stop(when + 0.3);
        } catch {
          // ignore
        }
        oldSource.onended = () => {
          try {
            oldSource.disconnect();
            oldGain.disconnect();
          } catch {
            // ignore
          }
        };
      }
    } catch {
      // ignore
    }
  }

  // ───────────────────────── 보이스 합성(공용 synth 모듈 사용) ─────────────────────────

  private schedulePad(when: number, seconds: number, barIndex: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
    try {
      const voices = createPadVoices(ctx, graph.padFilter, {
        key: this.currentKey,
        bar: barIndex,
        seed: this.runtimeSeed,
        tension: this.params.padTension,
        when,
        seconds,
      });
      for (const voice of voices) this.track(graph, voice);
    } catch {
      // 보이스 하나가 실패해도 나머지는 계속
    }
  }

  private scheduleHighBell(when: number, seconds: number, barIndex: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
    try {
      const voice = createBellVoice(ctx, graph.bellBus, {
        key: this.currentKey,
        bar: barIndex,
        seed: this.runtimeSeed,
        when,
        seconds,
        gain: this.params.highBellGain,
      });
      if (voice) this.track(graph, voice);
    } catch {
      // ignore
    }
  }

  private playMelodyNote(when: number, note: BarNote, counter: boolean): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;

    const register = counter ? Math.max(0, this.params.melodyRegister - 12) : this.params.melodyRegister;
    const midi = melodyMidiFromDegree(this.currentKey, note.degree, register);
    const freq = noteFreq(midi);
    const humanized = when + noteOffsetSec(this.runtimeSeed, this.currentBar, note.step);
    const at = Math.max(humanized, ctx.currentTime + 0.003);
    const pan = counter
      ? ((note.step / 8) % 2 === 0 ? 1 : -1) * 0.28
      : ((note.degree + note.step) % 2 === 0 ? -1 : 1) * (0.1 + 0.08 * (note.step % 3));

    try {
      const voices = createMelodyVoice(ctx, graph.melodyBus, {
        instrument: this.currentInstrument,
        freq,
        velocity: counter ? note.velocity * 0.62 : note.velocity,
        when: at,
        pan,
      });
      for (const voice of voices) this.track(graph, voice);
    } catch {
      // ignore
    }
  }
}

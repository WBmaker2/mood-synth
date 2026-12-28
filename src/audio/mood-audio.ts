import { clampAxis, normalizeRecipe } from '../domain/recipe';
import type { InstrumentId, KeyId, MoodRecipe } from '../domain/types';
import { deriveAudioParams, type AudioParams } from './mapping';
import { createPinkNoiseBuffer, createReverbImpulse } from './noise';
import { chordMidi, degreeToMidi, droneMidi, noteFreq } from './scales';
import { barDuration, barNoiseFactor, generateBar, notesPerBar, stepDuration, type BarNote } from './schedule';

const LOOKAHEAD_SEC = 0.1;
const LOOKAHEAD_HIDDEN_SEC = 1.5;
const SCHEDULER_INTERVAL_MS = 25;
const FADE_IN_SEC = 0.8;
const FADE_OUT_SEC = 0.4;
const MASTER_CEILING = 0.8;
const SMOOTH_SEC = 0.15;
const MAX_MELODY_MIDI = 86;
const MAX_BELL_MIDI = 88;

export interface MoodAudioDeps {
  contextFactory?: () => AudioContext;
}

interface Graph {
  master: GainNode;
  compressor: DynamicsCompressorNode;
  mix: GainNode;
  dry: GainNode;
  convolver: ConvolverNode;
  wet: GainNode;
  padFilter: BiquadFilterNode;
  padPost: GainNode;
  padLfo: OscillatorNode;
  padLfoDepth: GainNode;
  droneOsc: OscillatorNode;
  droneGain: GainNode;
  noiseFilter: BiquadFilterNode;
  noiseLowpass: BiquadFilterNode;
  noiseGain: GainNode;
  noiseSource: AudioBufferSourceNode | null;
  noiseSourceGain: GainNode | null;
  breathOsc: OscillatorNode | null;
  breathDepth: GainNode | null;
  voices: Set<AudioScheduledSourceNode>;
}

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

/**
 * 무드 신스 Web Audio 합성 엔진.
 * - `AudioContext`는 첫 `start()`(사용자 클릭)에서만 만든다.
 * - 슬라이더 변경은 그래프를 새로 만들지 않고 `setTargetAtTime`으로 반영한다.
 * - 조성·템포·시드·악기 변경은 다음 마디 경계에서 반영한다.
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
  private breathSync = false;

  private timer: ReturnType<typeof setInterval> | null = null;
  private teardownTimer: ReturnType<typeof setTimeout> | null = null;

  // 스케줄러 상태
  private currentKey: KeyId;
  private currentInstrument: InstrumentId;
  private runtimeSeed: number;
  private stepDur = 0.3;
  private nextBar = 0;
  private step = 0;
  private nextStepTime = 0;
  private barNotes: BarNote[] = [];
  private pendingSeed: number | null = null;

  constructor(recipe: MoodRecipe, opts: { volume?: number; instrument?: InstrumentId } & MoodAudioDeps = {}) {
    this.deps = { contextFactory: opts.contextFactory };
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

  private masterLevel(): number {
    return Math.max(0.0001, (this.volume / 100) * MASTER_CEILING);
  }

  /** 사용자 클릭 안에서 호출. 첫 호출에서만 AudioContext를 만든다. */
  async start(): Promise<void> {
    if (this._playing) {
      if (this.ctx && this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          // 무시: 아래에서 상태를 다시 확인한다.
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

    if (!this.ctx) {
      const ctx = this.createContext();
      if (!ctx) return;
      this.ctx = ctx;
    }
    const ctx = this.ctx;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // iOS 등에서 거부되면 아래에서 suspended 상태로 시작될 수 있다.
      }
    }
    if (this._playing) return;

    if (!this.graph) this.graph = this.buildGraph(ctx);
    const graph = this.graph;
    const now = ctx.currentTime;

    // 마스터 페이드 인(0.8초)
    const g = graph.master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(0.0001, now);
    g.linearRampToValueAtTime(this.masterLevel(), now + FADE_IN_SEC);

    // 초기 파라미터 적용
    graph.convolver.buffer = createReverbImpulse(ctx, 2.5, 3, this.recipe.seed);
    graph.padFilter.frequency.setValueAtTime(this.params.cutoffHz, now);
    graph.padLfo.frequency.setValueAtTime(this.params.padLfoHz, now);
    graph.padLfoDepth.gain.setValueAtTime(Math.min(240, this.params.cutoffHz * 0.12), now);
    graph.droneOsc.frequency.setValueAtTime(this.params.droneHz, now);
    graph.droneGain.gain.setValueAtTime(this.params.droneGain, now);
    graph.noiseFilter.frequency.setValueAtTime(this.params.noiseBandHz, now);
    graph.noiseGain.gain.setValueAtTime(this.params.noiseGain, now);
    graph.wet.gain.setValueAtTime(this.params.reverbWet, now);
    this.applyBreathSync();

    // 스케줄러 초기화
    this._playing = true;
    this.currentKey = this.params.key;
    this.currentInstrument = this.instrument;
    this.runtimeSeed = this.recipe.seed;
    this.pendingSeed = null;
    this.stepDur = stepDuration(this.params.bpm);
    this.nextBar = 0;
    this.step = 0;
    this.barNotes = [];
    this.nextStepTime = now + 0.06;

    if (this.timer !== null) clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), SCHEDULER_INTERVAL_MS);
    this.tick();
  }

  /** 페이드 아웃(0.4초) 뒤 보이스를 정리하고 컨텍스트를 잠시 멈춘다. */
  stop(): void {
    if (!this._playing) return;
    this._playing = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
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
    this.teardownTimer = setTimeout(() => {
      this.teardownTimer = null;
      this.teardownGraph();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => undefined);
      }
    }, FADE_OUT_SEC * 1000 + 40);
  }

  /** 탭이 숨겨졌을 때 소리를 잠시 멈춘다(상태는 유지). */
  async suspendForHidden(): Promise<void> {
    if (this.ctx && this.ctx.state === 'running') {
      try {
        await this.ctx.suspend();
      } catch {
        // ignore
      }
    }
  }

  /** 탭으로 돌아왔을 때 다시 시작한다. 브라우저가 거부하면 false. */
  async resumeFromHidden(): Promise<boolean> {
    if (!this.ctx) return false;
    try {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return this.ctx.state === 'running';
    } catch {
      return false;
    }
  }

  /** 탭 숨김 상태 알림(숨김 상태에서 계속 재생할 때 lookahead를 늘린다). */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!hidden) this.tick();
  }

  /** 슬라이더 변경. 그래프는 그대로 두고 파라미터만 부드럽게 바꾼다. */
  setRecipe(recipe: MoodRecipe): void {
    const prevKey = this.params.key;
    this.recipe = normalizeRecipe(recipe);
    this.params = deriveAudioParams(this.recipe);
    if (this.recipe.seed !== this.runtimeSeed) this.pendingSeed = this.recipe.seed;
    if (prevKey !== this.params.key && this._playing && this.graph && this.ctx) {
      // 조성 전환은 다음 마디 경계에서 이뤄진다(applyContinuous는 즉시 반영 파라미터만 다룸).
    }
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

  /** 호흡 가이드(4초 들이쉬기+6초 내쉬기)에 패드 게인을 맞춘다. */
  setBreathSync(enabled: boolean): void {
    this.breathSync = enabled;
    this.applyBreathSync();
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

    const convolver = ctx.createConvolver();
    convolver.buffer = createReverbImpulse(ctx, 2.5, 3, this.recipe.seed);
    const wet = ctx.createGain();
    wet.gain.value = this.params.reverbWet;
    mix.connect(convolver);
    convolver.connect(wet);
    wet.connect(master);

    // 패드 버스: lowpass + LFO + 호흡용 post gain
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = this.params.cutoffHz;
    padFilter.Q.value = 0.5;
    const padPost = ctx.createGain();
    padPost.gain.value = 0.85;
    padFilter.connect(padPost);
    padPost.connect(mix);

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
    droneGain.connect(mix);
    droneOsc.start();

    // 노이즈 레이어(2초 루프 핑크 노이즈)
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
    noiseGain.connect(mix);

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = createPinkNoiseBuffer(ctx, 2, this.recipe.seed);
    noiseSource.loop = true;
    const noiseSourceGain = ctx.createGain();
    noiseSourceGain.gain.value = 1;
    noiseSource.connect(noiseSourceGain);
    noiseSourceGain.connect(noiseFilter);
    noiseSource.start();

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
      convolver,
      wet,
      padFilter,
      padPost,
      padLfo,
      padLfoDepth,
      droneOsc,
      droneGain,
      noiseFilter,
      noiseLowpass,
      noiseGain,
      noiseSource,
      noiseSourceGain,
      breathOsc: null,
      breathDepth: null,
      voices: new Set(),
    };
  }

  private teardownGraph(): void {
    const graph = this.graph;
    this.graph = null;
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
    if (graph.noiseSource) {
      try {
        graph.noiseSource.stop();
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
    push(graph.padFilter);
    push(graph.padPost);
    push(graph.breathOsc);
    push(graph.breathDepth);
    push(graph.mix);
    push(graph.dry);
    push(graph.convolver);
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

  private track(graph: Graph, sources: AudioScheduledSourceNode[], nodes: AudioNode[], stopAt: number): void {
    for (const src of sources) {
      try {
        src.stop(stopAt);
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
        for (const node of nodes) {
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
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const p = this.params;
    g.padFilter.frequency.setTargetAtTime(p.cutoffHz, now, SMOOTH_SEC);
    g.padLfo.frequency.setTargetAtTime(p.padLfoHz, now, SMOOTH_SEC);
    g.padLfoDepth.gain.setTargetAtTime(Math.min(240, p.cutoffHz * 0.12), now, SMOOTH_SEC);
    g.wet.gain.setTargetAtTime(p.reverbWet, now, SMOOTH_SEC);
    g.noiseFilter.frequency.setTargetAtTime(p.noiseBandHz, now, SMOOTH_SEC);
    if (this._playing) {
      g.droneGain.gain.setTargetAtTime(p.droneGain, now, SMOOTH_SEC);
      g.noiseGain.gain.setTargetAtTime(p.noiseGain, now, SMOOTH_SEC);
    }
  }

  private applyBreathSync(): void {
    const ctx = this.ctx;
    const g = this.graph;
    if (!ctx || !g) return;
    if (this.breathSync && !g.breathOsc) {
      try {
        const osc = ctx.createOscillator();
        osc.setPeriodicWave(buildBreathWave(ctx));
        osc.frequency.value = 0.1; // 10초 주기 = 4초 들이쉬기 + 6초 내쉬기
        const depth = ctx.createGain();
        depth.gain.value = 0.2;
        osc.connect(depth);
        depth.connect(g.padPost.gain);
        g.padPost.gain.setTargetAtTime(0.82, ctx.currentTime, 0.2);
        osc.start();
        g.breathOsc = osc;
        g.breathDepth = depth;
      } catch {
        g.breathOsc = null;
        g.breathDepth = null;
      }
    } else if (!this.breathSync && g.breathOsc) {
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
        if (note.step === this.step) this.playMelodyNote(when, note);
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
    this.stepDur = stepDuration(this.params.bpm);

    if (this.pendingSeed !== null) {
      const nextSeed = this.pendingSeed;
      this.pendingSeed = null;
      if (nextSeed !== this.runtimeSeed) {
        this.runtimeSeed = nextSeed;
        try {
          graph.convolver.buffer = createReverbImpulse(ctx, 2.5, 3, this.runtimeSeed);
        } catch {
          // ignore
        }
        this.swapNoiseSource(this.runtimeSeed, when);
      }
    }

    const seconds = barDuration(this.params.bpm);
    this.barNotes = generateBar(this.runtimeSeed, this.currentKey, barIndex, notesPerBar(this.params.energy * 100));

    this.schedulePad(when, seconds, barIndex);
    this.scheduleHighBell(when, seconds, barIndex);

    try {
      graph.droneOsc.frequency.setTargetAtTime(noteFreq(droneMidi(this.currentKey)), when, 0.3);
      const target = this.params.noiseGain * barNoiseFactor(this.runtimeSeed, barIndex);
      graph.noiseGain.gain.setTargetAtTime(target, when, 0.25);
      graph.wet.gain.setTargetAtTime(this.params.reverbWet, when, 0.2);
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

  // ───────────────────────── 보이스 합성 ─────────────────────────

  private schedulePad(when: number, seconds: number, barIndex: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;

    const chord = chordMidi(this.currentKey, barIndex);
    const tones: Array<{ midi: number; gain: number }> = chord.map((midi) => ({ midi, gain: 0.05 }));
    let tension = chord[0]! + this.params.padTension;
    if (tension > 82) tension -= 12;
    tones.push({ midi: tension, gain: 0.024 });

    const attack = 0.8;
    const release = 1.5;
    const endHold = when + Math.max(attack + 0.05, seconds - 0.05);

    for (const tone of tones) {
      const freq = noteFreq(tone.midi);
      const specs: Array<{ type: OscillatorType; gain: number; detune: number }> = [
        { type: 'sine', gain: tone.gain, detune: -3 },
        { type: 'triangle', gain: tone.gain * 0.4, detune: 4 },
      ];
      for (const spec of specs) {
        try {
          const osc = ctx.createOscillator();
          osc.type = spec.type;
          osc.frequency.value = freq;
          osc.detune.value = spec.detune;
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, when);
          env.gain.linearRampToValueAtTime(spec.gain, when + attack);
          env.gain.setValueAtTime(spec.gain, endHold);
          env.gain.linearRampToValueAtTime(0.0001, endHold + release);
          osc.connect(env);
          env.connect(graph.padFilter);
          osc.start(when);
          this.track(graph, [osc], [env], endHold + release + 0.05);
        } catch {
          // 보이스 하나가 실패해도 나머지는 계속
        }
      }
    }
  }

  private scheduleHighBell(when: number, seconds: number, barIndex: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
    const gain = this.params.highBellGain;
    if (gain <= 0.016) return;

    try {
      const chord = chordMidi(this.currentKey, barIndex);
      let midi = chord[chord.length - 1]! + 12;
      while (midi > MAX_BELL_MIDI) midi -= 12;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = noteFreq(midi);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(gain, when + 1.4);
      env.gain.setValueAtTime(gain, when + Math.max(1.5, seconds - 0.05));
      env.gain.linearRampToValueAtTime(0.0001, when + Math.max(1.5, seconds) + 1.4);
      osc.connect(env);
      env.connect(graph.mix);
      osc.start(when);
      this.track(graph, [osc], [env], when + Math.max(1.5, seconds) + 1.45);
    } catch {
      // ignore
    }
  }

  private playMelodyNote(when: number, note: BarNote): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;

    let midi = degreeToMidi(this.currentKey, note.degree, 12 + this.params.melodyRegister);
    while (midi > MAX_MELODY_MIDI) midi -= 12;
    while (midi < 55) midi += 12;
    const freq = noteFreq(midi);

    try {
      if (this.currentInstrument === 'musicbox') this.playMusicBox(when, freq, note.velocity);
      else if (this.currentInstrument === 'epiano') this.playEPiano(when, freq, note.velocity);
      else this.playPadMelody(when, freq, note.velocity);
    } catch {
      // ignore
    }
  }

  /** 오르골: triangle + sine 2배음, 0.02초 어택 · 0.5초 감쇠. */
  private playMusicBox(when: number, freq: number, velocity: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
    const peak = 0.085 * velocity;

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.value = freq;
    const env1 = ctx.createGain();
    env1.gain.setValueAtTime(0.0001, when);
    env1.gain.linearRampToValueAtTime(peak, when + 0.02);
    env1.gain.exponentialRampToValueAtTime(0.0001, when + 0.58);
    osc1.connect(env1);
    env1.connect(graph.mix);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = Math.min(freq * 2, 5200);
    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(0.0001, when);
    env2.gain.linearRampToValueAtTime(peak * 0.28, when + 0.015);
    env2.gain.exponentialRampToValueAtTime(0.0001, when + 0.4);
    osc2.connect(env2);
    env2.connect(graph.mix);

    osc1.start(when);
    osc2.start(when);
    this.track(graph, [osc1], [env1], when + 0.64);
    this.track(graph, [osc2], [env2], when + 0.46);
  }

  /** 일렉트릭 피아노: 캐리어 sine + 모듈레이터 sine의 FM, 0.01초 어택 · 1.2초 감쇠. */
  private playEPiano(when: number, freq: number, velocity: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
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
    env.connect(graph.mix);

    carrier.start(when);
    modulator.start(when);
    this.track(graph, [carrier, modulator], [env, modDepth], when + 1.3);
  }

  /** 패드 악기: 부드러운 sine + triangle, 느린 어택 · 1초 여운. */
  private playPadMelody(when: number, freq: number, velocity: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;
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
    env1.connect(graph.mix);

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
    env2.connect(graph.mix);

    osc1.start(when);
    osc2.start(when);
    this.track(graph, [osc1], [env1], when + 1.4);
    this.track(graph, [osc2], [env2], when + 1.4);
  }
}

/**
 * 10초 주기 호흡 파형(4초 들이쉬기 → 6초 내쉬기)을 PeriodicWave로 만든다.
 * 값은 -0.5~0.5(제로 중심)로, 게인 LFO 깊이만큼 패드 볼륨을 흔든다.
 */
export function buildBreathWave(ctx: BaseAudioContext): PeriodicWave {
  const N = 256;
  const harmonics = 24;
  const shape = new Float32Array(N);
  for (let i = 0; i < N; i += 1) {
    const p = i / N;
    let s: number;
    if (p < 0.4) {
      const x = p / 0.4;
      s = x * x * (3 - 2 * x);
    } else {
      const x = (p - 0.4) / 0.6;
      s = 1 - x * x * (3 - 2 * x);
    }
    shape[i] = s - 0.5;
  }
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let n = 1; n <= harmonics; n += 1) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < N; i += 1) {
      const theta = (2 * Math.PI * n * i) / N;
      re += shape[i]! * Math.cos(theta);
      im += shape[i]! * Math.sin(theta);
    }
    real[n] = (2 * re) / N;
    imag[n] = (2 * im) / N;
  }
  if (typeof ctx.createPeriodicWave === 'function') {
    return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
  }
  // 아주 오래된 브라우저용 대체: 정규화 기본값 사용
  return ctx.createPeriodicWave(real, imag);
}

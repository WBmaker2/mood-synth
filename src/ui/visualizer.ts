export interface SpectrumDeps {
  getAnalyser: () => AnalyserNode | null;
  getPlaying: () => boolean;
  getReducedMotion: () => boolean;
}

/** 스펙트럼 막대 미터. 켜져 있고 재생 중일 때만 30fps로 그린다(모션 줄이기에서는 정지 그림). */
export class SpectrumView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly deps: SpectrumDeps;
  private enabled = false;
  private raf: number | null = null;
  private lastFrame = 0;
  private data: Uint8Array<ArrayBuffer> | null = null;
  private readonly onVisibility = (): void => {
    if (document.hidden) this.stopLoop();
    else if (this.enabled) this.schedule();
  };

  constructor(canvas: HTMLCanvasElement, deps: SpectrumDeps) {
    this.canvas = canvas;
    this.deps = deps;
    this.ctx = canvas.getContext('2d');
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopLoop();
      this.clear();
      return;
    }
    this.draw();
    this.schedule();
  }

  update(): void {
    if (this.enabled) this.draw();
    this.schedule();
  }

  destroy(): void {
    this.stopLoop();
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private clear(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private schedule(): void {
    if (this.raf !== null || !this.enabled || document.hidden) return;
    if (!this.deps.getPlaying() || this.deps.getReducedMotion()) return;
    this.raf = requestAnimationFrame(this.loop);
  }

  private readonly loop = (now: number): void => {
    this.raf = null;
    if (!this.enabled || document.hidden) return;
    if (!this.deps.getPlaying() || this.deps.getReducedMotion()) return;
    if (now - this.lastFrame >= 1000 / 30 - 1.5) {
      this.lastFrame = now;
      this.draw();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private stopLoop(): void {
    if (this.raf !== null) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    const bars = 28;
    const playing = this.deps.getPlaying();
    const analyser = playing ? this.deps.getAnalyser() : null;
    let values: Uint8Array<ArrayBuffer> | null = null;
    if (analyser) {
      const bins = analyser.frequencyBinCount;
      if (!this.data || this.data.length !== bins) this.data = new Uint8Array(new ArrayBuffer(bins));
      analyser.getByteFrequencyData(this.data);
      values = this.data;
    }
    const gap = 2;
    const bw = (W - gap * (bars - 1)) / bars;
    for (let i = 0; i < bars; i += 1) {
      let level = 0.08;
      if (values) {
        const index = Math.min(values.length - 1, Math.floor(Math.pow(i / bars, 1.4) * values.length * 0.7));
        level = Math.max(0.05, (values[index] ?? 0) / 255);
      }
      const h = Math.max(2, level * (H - 4));
      const x = i * (bw + gap);
      const grad = ctx.createLinearGradient(0, H - h, 0, H);
      grad.addColorStop(0, '#ffd479');
      grad.addColorStop(1, 'rgba(255, 145, 120, 0.45)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, H - h, bw, h, Math.min(3, bw / 2));
      ctx.fill();
    }
  }
}

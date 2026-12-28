import type { MoodRecipe, Quality, SceneTheme } from '../domain/types';
import { renderScene } from '../visual/mood-scene';

export interface SceneViewOptions {
  getReducedMotion: () => boolean;
  getQuality: () => Quality;
  getTheme?: () => SceneTheme;
  onSlowFrame?: () => void;
}

const FROZEN_TIME = 8.4;
const FRAME_INTERVAL = 1000 / 30; // 30fps 상한
const SLOW_FRAME_MS = 28;
const SLOW_FRAME_SAMPLES = 60;

/**
 * 스튜디오·공유 화면의 Canvas 장면 컨트롤러.
 * - requestAnimationFrame을 30fps로 제한해 그린다.
 * - 탭이 숨겨지면 rAF를 멈춘다.
 * - 모션 줄이기면 정적 장면만 그리고, 레시피가 바뀔 때 한 번 다시 그린다.
 * - 60프레임 평균 렌더 시간이 28ms를 넘으면 onSlowFrame을 한 번 알린다.
 */
export class SceneView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly opts: SceneViewOptions;
  private recipe: MoodRecipe;

  private raf: number | null = null;
  private paused = false;
  private destroyed = false;
  private forceFrames = false;
  private lastFrame = 0;
  private readonly start = performance.now();
  private lastTime = FROZEN_TIME;
  private samples: number[] = [];
  private slowReported = false;
  private ro: ResizeObserver | null = null;
  private resizeRaf: number | null = null;

  private readonly onResizeBound = () => this.handleResize();
  private readonly onVisibilityBound = () => this.setPaused(document.hidden);

  constructor(canvas: HTMLCanvasElement, recipe: MoodRecipe, opts: SceneViewOptions) {
    this.canvas = canvas;
    this.opts = opts;
    this.recipe = recipe;
    this.ctx = canvas.getContext('2d', { alpha: false });

    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.handleResize());
      this.ro.observe(canvas);
    }
    window.addEventListener('resize', this.onResizeBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);

    this.paused = document.hidden;
    this.resize();
    this.renderOnce();
    this.startLoop();
  }

  setRecipe(recipe: MoodRecipe): void {
    this.recipe = recipe;
    if (this.opts.getReducedMotion() && !this.forceFrames) this.renderOnce();
  }

  /** 설정 변경(모션 줄이기 등) 뒤 한 번 다시 그리고 루프 상태를 맞춘다. */
  refresh(): void {
    if (this.destroyed) return;
    this.renderOnce();
    if (!this.paused && !this.opts.getReducedMotion()) this.startLoop();
  }

  /** 화질 변경 시 해상도(DPR)와 성능 측정을 다시 시작한다. */
  refreshResolution(): void {
    if (this.destroyed) return;
    this.samples = [];
    this.slowReported = false;
    this.resize();
    this.renderOnce();
  }

  setPaused(paused: boolean): void {
    if (this.destroyed) return;
    this.paused = paused;
    if (paused) this.stopLoop();
    else {
      this.renderOnce();
      this.startLoop();
    }
  }

  /** 녹화 중에는 모션 줄이기여도 프레임을 계속 그려 영상이 흐르게 한다(장면 자체는 정지). */
  setForceFrames(force: boolean): void {
    this.forceFrames = force;
    if (force) this.startLoop();
  }

  /** 카드 캡처용 현재 장면 시각. */
  currentTime(): number {
    return this.opts.getReducedMotion() ? FROZEN_TIME : this.lastTime;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopLoop();
    if (this.resizeRaf !== null) {
      cancelAnimationFrame(this.resizeRaf);
      this.resizeRaf = null;
    }
    this.ro?.disconnect();
    this.ro = null;
    window.removeEventListener('resize', this.onResizeBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
  }

  private startLoop(): void {
    if (this.destroyed || this.paused || this.raf !== null) return;
    this.raf = requestAnimationFrame(this.loop);
  }

  private stopLoop(): void {
    if (this.raf !== null) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  private readonly loop = (now: number): void => {
    this.raf = null;
    if (this.destroyed || this.paused) return;
    const reduced = this.opts.getReducedMotion();
    if (reduced && !this.forceFrames) return;
    if (now - this.lastFrame >= FRAME_INTERVAL - 1.5) {
      this.lastFrame = now;
      const time = reduced ? this.lastTime : (now - this.start) / 1000;
      this.render(time, !reduced);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private render(time: number, measure: boolean): void {
    const ctx = this.ctx;
    if (!ctx || this.canvas.width < 2 || this.canvas.height < 2) return;
    this.lastTime = time;
    const theme = this.opts.getTheme?.() ?? 'hill';
    if (!measure) {
      renderScene(ctx, this.recipe, time, this.opts.getQuality(), theme);
      return;
    }
    const t0 = performance.now();
    renderScene(ctx, this.recipe, time, this.opts.getQuality(), theme);
    const duration = performance.now() - t0;
    this.samples.push(duration);
    if (this.samples.length >= SLOW_FRAME_SAMPLES) {
      const avg = this.samples.reduce((sum, v) => sum + v, 0) / this.samples.length;
      this.samples = [];
      if (avg > SLOW_FRAME_MS && !this.slowReported) {
        this.slowReported = true;
        this.opts.onSlowFrame?.();
      }
    }
  }

  private renderOnce(): void {
    if (this.destroyed) return;
    const reduced = this.opts.getReducedMotion();
    if (reduced) {
      this.render(FROZEN_TIME, false);
    } else {
      this.render((performance.now() - this.start) / 1000, false);
    }
  }

  private resize(): void {
    if (this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.round(rect.width);
    const cssH = Math.round(rect.height);
    if (cssW < 2 || cssH < 2) return;
    const quality = this.opts.getQuality();
    const dpr = quality === 'low' ? 1 : Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    let w = Math.round(cssW * dpr);
    let h = Math.round(cssH * dpr);
    const maxW = 1600;
    if (w > maxW) {
      const k = maxW / w;
      w = maxW;
      h = Math.round(h * k);
    }
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.samples = [];
    }
  }

  private handleResize(): void {
    if (this.destroyed || this.resizeRaf !== null) return;
    // ResizeObserver 콜백 안에서 바로 캔버스 크기를 바꾸면 루프 경고가 나므로 다음 프레임에 처리한다.
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = null;
      if (this.destroyed) return;
      this.resize();
      this.renderOnce();
    });
  }
}

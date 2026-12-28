export interface TickClock {
  start(callback: () => void, intervalMs: number): void;
  stop(): void;
}

/**
 * 25ms 스케줄 틱을 Worker로 돌리는 클록. Worker를 만들 수 없거나 오류가 나면
 * 자동으로 setInterval로 대체한다. stop()은 Worker를 종료해 누수를 막는다.
 */
export function createTickClock(): TickClock {
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let callback: (() => void) | null = null;
  let interval = 25;

  const stopTimer = (): void => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const startFallback = (): void => {
    stopTimer();
    if (!callback) return;
    timer = setInterval(() => callback?.(), interval);
  };

  const stopWorker = (): void => {
    if (!worker) return;
    try {
      worker.postMessage({ type: 'stop' });
      worker.terminate();
    } catch {
      // ignore
    }
    worker = null;
  };

  return {
    start(cb: () => void, intervalMs: number): void {
      callback = cb;
      interval = intervalMs;
      stopTimer();
      stopWorker();
      if (typeof Worker === 'function') {
        try {
          // Vite가 정적 분석할 수 있도록 new Worker(new URL(...)) 형태를 그대로 쓴다.
          worker = new Worker(new URL('./tick-worker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = () => callback?.();
          worker.onerror = () => {
            // Worker 로드·실행 실패(구형 브라우저·정책 등) → 메인 타이머로 대체
            stopWorker();
            startFallback();
          };
          worker.postMessage({ type: 'start', intervalMs });
          return;
        } catch {
          worker = null;
        }
      }
      startFallback();
    },
    stop(): void {
      stopTimer();
      stopWorker();
    },
  };
}

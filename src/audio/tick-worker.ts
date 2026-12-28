/** 스케줄러 틱 전용 Worker. 메인 스레드 타이머 스로틀링의 영향을 덜 받는다. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<{ type?: string; intervalMs?: number }>) => void) | null;
  postMessage: (message: string) => void;
}

const scope = self as unknown as WorkerScope;
let timer: ReturnType<typeof setInterval> | null = null;

scope.onmessage = (event) => {
  const data = event.data ?? {};
  if (data.type === 'start') {
    if (timer !== null) clearInterval(timer);
    const interval = Math.min(1000, Math.max(10, Number(data.intervalMs) || 25));
    timer = setInterval(() => scope.postMessage('tick'), interval);
  } else if (data.type === 'stop') {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }
};

import { dateStamp } from './download';

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export interface VideoSupport {
  supported: boolean;
  mimeType: string | null;
}

/** MediaRecorder + canvas.captureStream + WebM 조합이 가능한지 확인한다. */
export function videoSupport(): VideoSupport {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return { supported: false, mimeType: null };
  }
  if (
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return { supported: false, mimeType: null };
  }
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return { supported: true, mimeType: mime };
    } catch {
      // 다음 후보 시도
    }
  }
  return { supported: false, mimeType: null };
}

export function videoFilename(date: Date = new Date(), mimeType = 'video/webm'): string {
  const ext = mimeType.toLowerCase().startsWith('video/mp4') ? 'mp4' : 'webm';
  return `mood-synth_${dateStamp(date)}.${ext}`;
}

export type RecordPhase = 'countdown' | 'recording';

export interface RecordOptions {
  canvas: HTMLCanvasElement;
  audioStream?: MediaStream | null;
  fps?: number;
  videoBitsPerSecond?: number;
  audioBitsPerSecond?: number;
  durationSec?: number;
  countdownSec?: number;
  onPhase?: (phase: RecordPhase, remaining: number) => void;
  signal?: AbortSignal;
}

function countdownWait(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * 3·2·1 카운트다운 뒤 15초 동안 Canvas 영상 + Web Audio 출력을 WebM으로 녹화한다.
 * 취소(AbortSignal)하거나 실패하면 null을 돌려주고, 비디오 트랙·타이머는 항상 정리한다.
 */
export class MoodVideoRecorder {
  async record(opts: RecordOptions): Promise<Blob | null> {
    const support = videoSupport();
    if (!support.supported || !support.mimeType) {
      throw new Error('이 브라우저에서는 영상 저장을 지원하지 않아요.');
    }
    const mimeType = support.mimeType;
    const {
      canvas,
      audioStream = null,
      fps = 30,
      durationSec = 15,
      videoBitsPerSecond = 4_000_000,
      audioBitsPerSecond = 128_000,
      countdownSec = 3,
      onPhase,
      signal,
    } = opts;

    for (let remaining = countdownSec; remaining >= 1; remaining -= 1) {
      if (signal?.aborted) return null;
      onPhase?.('countdown', remaining);
      const ok = await countdownWait(1000, signal);
      if (!ok) return null;
    }
    if (signal?.aborted) return null;

    let videoStream: MediaStream;
    try {
      videoStream = canvas.captureStream(fps);
    } catch {
      return null;
    }
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (audioStream) tracks.push(...audioStream.getAudioTracks());
    const combined = new MediaStream(tracks);

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combined, {
        mimeType,
        videoBitsPerSecond,
        audioBitsPerSecond,
      });
    } catch {
      for (const track of videoStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      return null;
    }

    const chunks: Blob[] = [];
    const containerType = mimeType.split(';')[0] ?? 'video/webm';
    void containerType;

    const blob = await new Promise<Blob | null>((resolve) => {
      let tick: ReturnType<typeof setInterval> | null = null;
      let endTimer: ReturnType<typeof setTimeout> | null = null;
      let settled = false;

      const stopVideoTracks = () => {
        for (const track of videoStream.getVideoTracks()) {
          try {
            track.stop();
          } catch {
            // ignore
          }
        }
      };
      const cleanup = () => {
        if (tick !== null) clearInterval(tick);
        if (endTimer !== null) clearTimeout(endTimer);
        tick = null;
        endTimer = null;
        signal?.removeEventListener('abort', onAbort);
        stopVideoTracks();
      };
      const finish = (result: Blob | null) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const onAbort = () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        finish(null);
      };

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => finish(null);
      recorder.onstop = () => {
        const result = chunks.length > 0 ? new Blob(chunks, { type: containerType }) : null;
        finish(result);
      };

      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        recorder.start(250);
      } catch {
        finish(null);
        return;
      }

      const startedAt = performance.now();
      const totalMs = durationSec * 1000;
      onPhase?.('recording', durationSec);
      tick = setInterval(() => {
        const remain = Math.max(0, durationSec - (performance.now() - startedAt) / 1000);
        onPhase?.('recording', Math.ceil(remain));
      }, 200);
      endTimer = setTimeout(() => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          finish(null);
        }
      }, totalMs);
    });

    return blob;
  }
}

/** 최근 오류 5개를 메모리에만 보관한다(어디에도 전송하지 않음). */
const recentErrors: string[] = [];
const MAX_ERRORS = 5;

export function recordError(message: string): void {
  if (!message) return;
  const line = `${new Date().toISOString()} ${message.replace(/\s+/g, ' ').slice(0, 240)}`;
  recentErrors.push(line);
  while (recentErrors.length > MAX_ERRORS) recentErrors.shift();
}

export function getRecentErrors(): string[] {
  return [...recentErrors];
}

export interface DiagnosticsInput {
  version: string;
  locale: string;
  view: string;
  savedCount: number;
  receivedCount: number;
  presetCount: number;
  settingsLanguage: string;
  serviceWorker: boolean;
  online: boolean;
  audioState: string;
  playing: boolean;
  reducedMotion: boolean;
}

/** 문제 신고용 진단 텍스트(개인정보·파일 내용 없음). */
export function buildDiagnostics(input: DiagnosticsInput): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
  const errors = getRecentErrors();
  return [
    `Mood Synth ${input.version}`,
    `view: ${input.view || '#'}`,
    `locale: ${input.locale} / settings language: ${input.settingsLanguage}`,
    `saved: ${input.savedCount}, received: ${input.receivedCount}, user presets: ${input.presetCount}`,
    `online: ${input.online}, service worker: ${input.serviceWorker ? 'controlled' : 'none'}`,
    `audio: ${input.audioState}${input.playing ? ' (playing)' : ''}, reduced motion: ${input.reducedMotion}`,
    `browser: ${ua}`,
    `recent errors: ${errors.length === 0 ? 'none' : ''}`,
    ...errors.map((line) => `- ${line}`),
    'No personal data or telemetry is collected or uploaded.',
  ].join('\n');
}

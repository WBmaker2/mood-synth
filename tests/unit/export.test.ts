import { describe, expect, it } from 'vitest';
import { cardFilename } from '../../src/export/card';
import { dateStamp, formatDateDots } from '../../src/export/download';
import { videoFilename, videoSupport } from '../../src/export/video';
import { encodeWavFromChannels, wavFilename, wavSupported } from '../../src/export/wav';

describe('내보내기 파일 이름', () => {
  const date = new Date(2026, 11, 28, 15, 30);

  it('YYYYMMDD 날짜 도장', () => {
    expect(dateStamp(date)).toBe('20261228');
    expect(dateStamp(new Date(2027, 0, 5))).toBe('20270105');
    expect(formatDateDots(date)).toBe('2026.12.28');
  });

  it('카드 PNG·영상·WAV 파일명 패턴', () => {
    expect(cardFilename(date)).toBe('mood-synth_20261228.png');
    expect(videoFilename(date)).toBe('mood-synth_20261228.webm');
    expect(wavFilename(date)).toBe('mood-synth_20261228.wav');
  });
});

describe('WAV 인코더(순수 함수)', () => {
  it('RIFF/WAVE 헤더와 16비트 PCM 데이터를 만든다', async () => {
    const blob = encodeWavFromChannels(
      [new Float32Array([0, 1, -1, 0.5]), new Float32Array([0, 0, 0, -0.5])],
      8000,
    );
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 4 * 2 * 2);
    const view = new DataView(await blob.arrayBuffer());
    const str = (offset: number, len: number) =>
      String.fromCharCode(...Array.from({ length: len }, (_, i) => view.getUint8(offset + i)));
    expect(str(0, 4)).toBe('RIFF');
    expect(str(8, 4)).toBe('WAVE');
    expect(str(12, 4)).toBe('fmt ');
    expect(str(36, 4)).toBe('data');
    expect(view.getUint32(4, true)).toBe(36 + 16);
    expect(view.getUint32(40, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(8000);
    expect(view.getUint16(34, true)).toBe(16);
    // 첫 프레임: L=0, R=0 / 두 번째: L=1.0 → 32767, R=0
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(0);
    expect(view.getInt16(48, true)).toBe(32767);
    expect(view.getInt16(50, true)).toBe(0);
    // 세 번째: L=-1.0 → -32768, R=0
    expect(view.getInt16(52, true)).toBe(-32768);
    // 네 번째: L=0.5, R=-0.5
    expect(view.getInt16(56, true)).toBe(Math.round(0.5 * 32767));
    expect(view.getInt16(58, true)).toBe(Math.round(-0.5 * 32768));
  });

  it('빈 입력과 이상한 값도 안전하게 처리한다', () => {
    const empty = encodeWavFromChannels([], 44100);
    expect(empty.size).toBe(44);
    const weird = encodeWavFromChannels([new Float32Array([NaN, 2, -2])], 8000);
    expect(weird.size).toBe(44 + 6);
  });

  it('Node 환경에서는 영상·WAV 기능을 미지원으로 보고한다', () => {
    expect(videoSupport()).toEqual({ supported: false, mimeType: null });
    expect(wavSupported()).toBe(false);
  });
});

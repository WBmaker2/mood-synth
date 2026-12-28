import { mulberry32 } from '../domain/rng';

/**
 * 핑크 노이즈(Paul Kellet 경제형 필터)를 시드 결정적으로 채운다.
 * 외부 샘플 없이 빗소리·바람 소리의 원료가 된다.
 */
export function fillPinkNoise(out: Float32Array, seed: number): void {
  const rng = mulberry32(seed >>> 0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < out.length; i += 1) {
    const white = rng() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    out[i] = Math.max(-1, Math.min(1, pink * 0.11));
  }
}

/** 2초 루프 핑크 노이즈 버퍼(기본). 끝 0.08초를 시작 구간과 교차 혼합해 루프 이음매를 부드럽게 한다. */
export function createPinkNoiseBuffer(ctx: BaseAudioContext, seconds = 2, seed = 1): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * Math.max(0.05, seconds)));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  fillPinkNoise(data, seed);
  const fade = Math.min(Math.floor(sampleRate * 0.08), Math.floor(length / 4));
  if (fade > 1) {
    for (let i = 0; i < fade; i += 1) {
      const w = i / fade;
      data[length - fade + i] = data[length - fade + i]! * (1 - w) + data[i]! * w;
    }
  }
  return buffer;
}

/**
 * 2.5초 지수 감쇠 노이즈 임펄스 응답(2채널). 외부 IR 파일 없이 리버브를 만든다.
 * 살짝 저역으로 다듬어 금속성 없는 부드러운 잔향을 만든다.
 */
export function createReverbImpulse(ctx: BaseAudioContext, seconds = 2.5, decay = 3, seed = 1): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * Math.max(0.1, seconds)));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const fadeIn = Math.min(length, Math.floor(sampleRate * 0.012));
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    const rng = mulberry32((seed ^ (ch === 0 ? 0x1a2b3c4d : 0x5e6f7a8b)) >>> 0);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const env = Math.pow(1 - t, decay) * (i < fadeIn ? i / fadeIn : 1);
      const white = rng() * 2 - 1;
      lp = lp * 0.62 + white * 0.38;
      data[i] = lp * env;
    }
  }
  return buffer;
}

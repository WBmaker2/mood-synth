import { breathGainSamples, type BreathPattern } from '../domain/breathing';

const HARMONICS = 24;
const SAMPLE_COUNT = 256;

/**
 * 호흡 패턴의 게인 곡선을 PeriodicWave 계수로 바꾼다.
 * 파형은 -0.5~0.5(제로 중심)로, 게인 LFO 깊이만큼 패드 볼륨을 흔든다.
 */
export function buildBreathWave(ctx: BaseAudioContext, pattern: BreathPattern): PeriodicWave {
  const N = SAMPLE_COUNT;
  const gain = breathGainSamples(pattern, N);
  const shape = new Float32Array(N);
  for (let i = 0; i < N; i += 1) shape[i] = gain[i]! - 0.5;

  const real = new Float32Array(HARMONICS + 1);
  const imag = new Float32Array(HARMONICS + 1);
  for (let n = 1; n <= HARMONICS; n += 1) {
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
  return ctx.createPeriodicWave(real, imag);
}

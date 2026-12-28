import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:4391/';
const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, '..', 'fixtures');
const SCENE_FILE = join(fixturesDir, 'scene-signatures.json');
const AUDIO_FILE = join(fixturesDir, 'audio-baseline.json');
const UPDATE = process.env.UPDATE_BASELINE === '1';
const PRESETS = ['quiet-dawn', 'sunny-afternoon', 'rainy-alley', 'starry-night'] as const;
const THEMES = ['hill', 'sea', 'forest', 'city'] as const;

async function sceneSignature(
  page: Page,
  preset: (typeof PRESETS)[number],
  theme: (typeof THEMES)[number],
): Promise<number[]> {
  await page.evaluate(
    ([p, t]) => {
      const w = window as unknown as {
        __moodSynth?: {
          store: { applyPreset(id: string): void; updateSettings(patch: Record<string, unknown>): void };
        };
      };
      w.__moodSynth?.store.updateSettings({ sceneTheme: t });
      w.__moodSynth?.store.applyPreset(p);
    },
    [preset, theme],
  );
  await page.waitForTimeout(120);
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#mood-scene')!;
    const ctx = canvas.getContext('2d')!;
    const { width, height } = canvas;
    const data = ctx.getImageData(0, 0, width, height).data;
    const N = 8;
    const out: number[] = [];
    for (let gy = 0; gy < N; gy += 1) {
      for (let gx = 0; gx < N; gx += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        const x0 = Math.floor((gx / N) * width);
        const x1 = Math.floor(((gx + 1) / N) * width);
        const y0 = Math.floor((gy / N) * height);
        const y1 = Math.floor(((gy + 1) / N) * height);
        const stepX = Math.max(1, Math.floor((x1 - x0) / 12));
        const stepY = Math.max(1, Math.floor((y1 - y0) / 12));
        for (let y = y0; y < y1; y += stepY) {
          for (let x = x0; x < x1; x += stepX) {
            const i = (y * width + x) * 4;
            r += data[i]!;
            g += data[i + 1]!;
            b += data[i + 2]!;
            count += 1;
          }
        }
        out.push(Math.round(r / count), Math.round(g / count), Math.round(b / count));
      }
    }
    return out;
  });
}

function wavFeatures(buffer: Buffer): { rms: number; zcr: number; seconds: number } {
  const sampleRate = buffer.readUInt32LE(24);
  const dataSize = buffer.readUInt32LE(40);
  const channels = buffer.readUInt16LE(22);
  const frames = dataSize / (2 * channels);
  let sumSq = 0;
  let zc = 0;
  let prev = 0;
  for (let i = 0; i < frames; i += 1) {
    const left = buffer.readInt16LE(44 + i * 2 * channels) / 32768;
    const right = channels > 1 ? buffer.readInt16LE(46 + i * 2 * channels) / 32768 : left;
    const mono = (left + right) / 2;
    sumSq += mono * mono;
    if (i > 0 && mono >= 0 !== prev >= 0) zc += 1;
    prev = mono;
  }
  return {
    rms: Math.sqrt(sumSq / frames),
    zcr: zc / frames,
    seconds: frames / sampleRate,
  };
}

test.describe('품질 회귀(v2.0)', () => {
  test('장면 시각 지문: 4 프리셋 × 4 장소 테마', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${BASE}?e2e=quality#studio`);
    await expect(page.locator('#mood-scene')).toBeVisible();
    await page.evaluate(() => {
      const w = window as unknown as { __moodSynth?: { store: { setSeed(seed: number): void } } };
      w.__moodSynth?.store.setSeed(1234);
    });
    const current: Record<string, number[]> = {};
    for (const preset of PRESETS) {
      for (const theme of THEMES) {
        current[`${preset}:${theme}`] = await sceneSignature(page, preset, theme);
        expect(current[`${preset}:${theme}`]).toHaveLength(8 * 8 * 3);
      }
    }
    if (UPDATE) {
      await mkdir(fixturesDir, { recursive: true });
      await writeFile(SCENE_FILE, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
      return;
    }
    const baseline = JSON.parse(await readFile(SCENE_FILE, 'utf8')) as Record<string, number[]>;
    for (const key of Object.keys(current)) {
      const expected = baseline[key];
      expect(expected, `${key} 기준값 누락`).toBeTruthy();
      const actual = current[key]!;
      let worst = 0;
      for (let i = 0; i < actual.length; i += 1) {
        worst = Math.max(worst, Math.abs(actual[i]! - expected[i]!));
      }
      expect(worst, `${key} 장면 지문 최대 차이 ${worst}`).toBeLessThanOrEqual(10);
    }
  });

  test('오디오 렌더 지문: 프리셋별 30초 WAV의 RMS·제로크로싱', async ({ page }) => {
    await page.goto(`${BASE}?e2e=quality#studio`);
    await page
      .locator('.onboarding-dismiss')
      .click({ timeout: 2000 })
      .catch(() => undefined);
    await page.evaluate(() => {
      const w = window as unknown as { __moodSynth?: { store: { setSeed(seed: number): void } } };
      w.__moodSynth?.store.setSeed(1234);
    });
    const current: Record<string, { rms: number; zcr: number; seconds: number }> = {};
    for (const preset of PRESETS) {
      await page.evaluate((p) => {
        const w = window as unknown as { __moodSynth?: { store: { applyPreset(id: string): void } } };
        w.__moodSynth?.store.applyPreset(p);
      }, preset);
      await page.waitForTimeout(50);
      await page.locator('#wav-btn').click();
      const modal = page.locator('.modal-wav');
      await expect(modal).toBeVisible();
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 45_000 }),
        modal.locator('#wav-save-btn').click(),
      ]);
      const buffer = await readFile((await download.path())!);
      const features = wavFeatures(buffer);
      expect(features.seconds).toBeGreaterThan(29.5);
      expect(features.seconds).toBeLessThan(30.5);
      expect(features.rms).toBeGreaterThan(0.002);
      current[preset] = {
        rms: Math.round(features.rms * 10000) / 10000,
        zcr: Math.round(features.zcr * 10000) / 10000,
        seconds: Math.round(features.seconds * 100) / 100,
      };
    }
    if (UPDATE) {
      await mkdir(fixturesDir, { recursive: true });
      await writeFile(AUDIO_FILE, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
      return;
    }
    const baseline = JSON.parse(await readFile(AUDIO_FILE, 'utf8')) as Record<
      string,
      { rms: number; zcr: number }
    >;
    for (const preset of PRESETS) {
      const base = baseline[preset]!;
      const now = current[preset]!;
      const rmsDiff = Math.abs(now.rms - base.rms) / base.rms;
      const zcrDiff = Math.abs(now.zcr - base.zcr) / base.zcr;
      expect(rmsDiff, `${preset} RMS 편차 ${rmsDiff.toFixed(3)}`).toBeLessThanOrEqual(0.15);
      expect(zcrDiff, `${preset} ZCR 편차 ${zcrDiff.toFixed(3)}`).toBeLessThanOrEqual(0.15);
    }
  });

  test('soak: 재생·정지 10회 반복 뒤 상태 정리와 오류 0', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const w = window as unknown as { AudioContext?: unknown; __audioCreated?: number };
      w.__audioCreated = 0;
      const Native = w.AudioContext as (new (...args: unknown[]) => AudioContext) | undefined;
      if (typeof Native === 'function') {
        w.AudioContext = new Proxy(Native, {
          construct(target, args, newTarget) {
            w.__audioCreated = (w.__audioCreated ?? 0) + 1;
            return Reflect.construct(target, args, newTarget);
          },
        });
      }
    });
    await page.goto(`${BASE}?e2e=quality-soak#studio`);
    await page
      .locator('.onboarding-dismiss')
      .click({ timeout: 2000 })
      .catch(() => undefined);
    const listen = page.locator('#listen-btn');
    for (let i = 0; i < 10; i += 1) {
      await listen.click();
      await expect(listen).toHaveAttribute('aria-pressed', 'true');
      await page.waitForTimeout(120);
      await listen.click();
      await expect(listen).toHaveAttribute('aria-pressed', 'false');
      await page.waitForTimeout(80);
    }
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const w = window as unknown as {
              __moodSynth?: { engine: { isPlaying: boolean; contextState: string } };
            };
            return {
              playing: Boolean(w.__moodSynth?.engine.isPlaying),
              ctx: w.__moodSynth?.engine.contextState ?? 'none',
            };
          }),
        { timeout: 5000 },
      )
      .toEqual({ playing: false, ctx: 'suspended' });
    const created = await page.evaluate(
      () => (window as unknown as { __audioCreated?: number }).__audioCreated ?? 0,
    );
    expect(created).toBe(1);
    expect(errors).toEqual([]);
  });

  test('키보드 전용: 단축키로 프리셋·도움말·모달 포커스 이동', async ({ page }) => {
    await page.goto(`${BASE}?e2e=quality-kbd#studio`);
    await page.locator('.onboarding-dismiss').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.onboarding')).toHaveCount(0);
    await page.keyboard.press('3');
    await expect(page.locator('#axis-weight')).toHaveValue('72');
    await page.keyboard.press('Shift+/');
    await expect(page.locator('.modal')).toBeVisible();
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('.modal')));
      expect(inside).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
    // 숫자 입력으로 슬라이더 조절
    await page.locator('#axis-energy-num').focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('72');
    await page.keyboard.press('Enter');
    await expect(page.locator('#axis-energy')).toHaveValue('72');
  });
});

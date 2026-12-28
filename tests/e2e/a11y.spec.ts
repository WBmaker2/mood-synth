import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:4391/';

async function scan(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious, `${label}: ${serious.map((v) => `${v.id}(${v.nodes.length})`).join(', ')}`).toEqual([]);
}

async function seed(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      const now = new Date();
      const first = new Date(now.getFullYear(), now.getMonth(), 1, 10).getTime();
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0, 10).getTime();
      localStorage.setItem(
        'mood-synth:v1:saved',
        JSON.stringify([
          {
            id: 'a11y-a',
            createdAt: first,
            recipe: { energy: 30, temperature: 30, brightness: 28, weight: 72, seed: 5 },
            name: '축축한 골목',
            note: '비 오는 날 메모',
          },
          {
            id: 'a11y-b',
            createdAt: last,
            recipe: { energy: 62, temperature: 78, brightness: 82, weight: 30, seed: 6 },
            name: '나른한 오후',
            note: '',
          },
        ]),
      );
      localStorage.setItem(
        'mood-synth:v1:received',
        JSON.stringify([
          {
            id: 'a11y-r',
            code: '#m=1.30.30.30.70.1a2b',
            receivedAt: last,
            recipe: { energy: 30, temperature: 30, brightness: 30, weight: 70, seed: 59699 },
            name: '축축한 새벽',
          },
        ]),
      );
      localStorage.setItem(
        'mood-synth:v1:breath-log',
        JSON.stringify([{ at: last, pattern: '4-6', seconds: 40, note: '차분해졌어요' }]),
      );
    } catch {
      // about:blank 등
    }
  });
}

test.describe('접근성(a11y) 자동 점검', () => {
  test('스튜디오와 모달(도움말·합치기·QR·영상·WAV·호흡·업데이트·확인)', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE}?e2e=a11y#studio`);
    await expect(page.locator('#mood-name')).toBeVisible();
    // 온보딩 카드가 함께 있는 첫 화면
    await expect(page.locator('.onboarding')).toBeVisible();
    await scan(page, 'studio+onboarding');
    await page.locator('.onboarding-dismiss').click();
    await expect(page.locator('.onboarding')).toHaveCount(0);
    await scan(page, 'studio');

    // 도움말
    await page.locator('.nav-help').click();
    await expect(page.locator('.modal')).toBeVisible();
    await scan(page, 'help modal');
    await page.keyboard.press('Escape');

    // 합치기
    await page.locator('#mix-btn').click();
    await page.locator('#mix-b').fill('#m=1.30.30.30.70.1a2b');
    await expect(page.locator('.modal-mix')).toBeVisible();
    await scan(page, 'mix modal');
    await page.keyboard.press('Escape');

    // QR
    await page.locator('#qr-btn').click();
    await expect(page.locator('.modal-qr')).toBeVisible();
    await scan(page, 'qr modal');
    await page.keyboard.press('Escape');

    // 영상 옵션
    await page.locator('#video-btn').click();
    await expect(page.locator('.modal-video')).toBeVisible();
    await scan(page, 'video modal');
    await page.keyboard.press('Escape');

    // WAV
    await page.locator('#wav-btn').click();
    await expect(page.locator('.modal-wav')).toBeVisible();
    await scan(page, 'wav modal');
    await page.keyboard.press('Escape');

    // 호흡
    await page.locator('#breath-btn').click();
    await expect(page.locator('.modal-breath')).toBeVisible();
    await scan(page, 'breathing modal');
    await page.keyboard.press('Escape');

    // 업데이트 내역
    await page.locator('.app-footer .link-btn', { hasText: '업데이트 내역' }).click();
    await expect(page.locator('.modal')).toBeVisible();
    await scan(page, 'updates modal');
    await page.keyboard.press('Escape');

    // 삭제 확인 모달
    await page.goto(`${BASE}?e2e=a11y#list`);
    await expect(page.locator('.mood-tile')).toHaveCount(2);
    await scan(page, 'list');
    await page.locator('.mood-tile [data-action="delete"]').first().click();
    await expect(page.locator('.modal-confirm')).toBeVisible();
    await scan(page, 'confirm modal');
    await page.keyboard.press('Escape');
  });

  test('주요 화면: 설정·달력·받은 기분·공유·소개·수업 모드·라디오·교사 자료', async ({ page }) => {
    await seed(page);
    const pages: Array<[string, string]> = [
      ['settings', '.settings-view'],
      ['calendar', '.cal-grid'],
      ['received', '.received-view'],
      ['about', '.about-view'],
      ['classroom', '.classroom-view'],
      ['radio', '.radio-view'],
      ['teacher', '.teacher-view'],
    ];
    for (const [hash, selector] of pages) {
      await page.goto(`${BASE}?e2e=a11y#${hash}`);
      await expect(page.locator(selector)).toBeVisible();
      await page.waitForTimeout(250);
      await scan(page, hash);
    }

    await page.goto(`${BASE}?e2e=a11y#m=1.30.30.30.70.1a2b`);
    await expect(page.locator('#share-listen-btn')).toBeVisible();
    await scan(page, 'share view');
  });

  test('v2.0 새 모달과 지도·여정·릴레이 화면', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE}?e2e=a11y-v2#studio`);
    await expect(page.locator('#mood-name')).toBeVisible();
    await page.locator('.onboarding-dismiss').click();
    await page.locator('.layer-summary').click();
    await page.locator('#spectrum-toggle').check();
    await scan(page, 'studio v2 panels');

    const modals: Array<[string, string, string]> = [
      ['#card-btn', '.modal-card', 'card modal'],
      ['#preset-manage-btn', '.modal-presets', 'preset manager'],
      ['#pack-btn', '.modal-packs', 'packs modal'],
      ['#daily-btn', '.modal-daily', 'daily modal'],
      ['#embed-btn', '.modal-embed', 'embed modal'],
      ['#wallpaper-btn', '.modal-wallpaper', 'wallpaper modal'],
    ];
    for (const [trigger, modalSel, label] of modals) {
      await page.locator(trigger).click();
      await expect(page.locator(modalSel)).toBeVisible();
      await scan(page, label);
      await page.keyboard.press('Escape');
      await expect(page.locator(modalSel)).toHaveCount(0);
    }

    await page.goto(`${BASE}?e2e=a11y-v2#settings`);
    await expect(page.locator('.settings-view')).toBeVisible();
    await scan(page, 'settings v2');

    await page.goto(`${BASE}?e2e=a11y-v2#map`);
    await expect(page.locator('.map-view')).toBeVisible();
    await scan(page, 'mood map');

    await page.goto(`${BASE}?e2e=a11y-v2#journey`);
    await expect(page.locator('.journey-view')).toBeVisible();
    await page.locator('.journey-add-saved').first().click();
    await page.locator('.journey-add-saved').nth(1).click();
    await scan(page, 'journey view');

    await page.goto(`${BASE}?e2e=a11y-v2#m=1.30.30.30.70.1a2b`);
    await page.locator('#share-reply-btn').click();
    await expect(page.locator('.modal-relay-compose')).toBeVisible();
    await scan(page, 'relay compose modal');
    await page.keyboard.press('Escape');

    await page.goto(`${BASE}?e2e=a11y-v2#r=1.30.30.30.70.3f.62.78.82.30.co`);
    await expect(page.locator('.relay-view')).toBeVisible();
    await scan(page, 'relay view');

    await page.goto(`${BASE}?e2e=a11y-v2#received`);
    await page.locator('[data-action="similar"]').first().click();
    await expect(page.locator('.modal-similar')).toBeVisible();
    await scan(page, 'similar modal');
  });
});

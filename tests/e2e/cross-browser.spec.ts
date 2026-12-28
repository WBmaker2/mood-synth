import { expect, test, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:4391/';

async function engineState(page: Page): Promise<{ playing: boolean; ctx: string }> {
  return page.evaluate(() => {
    const w = window as unknown as { __moodSynth?: { engine: { isPlaying: boolean; contextState: string } } };
    return {
      playing: Boolean(w.__moodSynth?.engine.isPlaying),
      ctx: w.__moodSynth?.engine.contextState ?? 'none',
    };
  });
}

/**
 * 소리 시작은 브라우저·오디오 장치에 따라 거부될 수 있다(특히 Linux 헤드리스 WebKit).
 * 시작되면 재생 상태여야 하고, 거부되면 앱이 재생 중으로 잘못 표시하지 않고 안내를 띄워야 한다.
 */
async function expectListenHandled(page: Page, buttonSelector: string): Promise<boolean> {
  await page.locator(buttonSelector).click();
  await page.waitForTimeout(600);
  const pressed = await page.locator(buttonSelector).getAttribute('aria-pressed');
  if (pressed === 'true') {
    await expect.poll(async () => (await engineState(page)).playing, { timeout: 8000 }).toBe(true);
    return true;
  }
  await expect(page.locator('.toast').last()).toContainText('소리를 시작하지 못했어요');
  expect((await engineState(page)).playing).toBe(false);
  return false;
}

test.describe('크로스 브라우저 스모크', () => {
  test('스튜디오 로드·프리셋 변경·소리 시작 처리', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${BASE}?e2e=xb#studio`);
    await expect(page.locator('#mood-name')).toBeVisible();
    await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'false');
    const initial = (await page.locator('#mood-name').textContent()) ?? '';

    await page.locator('[data-preset="sunny-afternoon"]').click();
    await expect(page.locator('#axis-weight')).toHaveValue('30');
    await expect(page.locator('#mood-name')).toHaveText('나른한 오후');
    await expect(page.locator('#mood-name')).not.toHaveText(initial);
    await expect(page.locator('#mood-scene')).toHaveAttribute('aria-label', /복숭아빛 하늘, 맑음/);

    const started = await expectListenHandled(page, '#listen-btn');
    if (started) {
      await expect(page.locator('#listen-btn')).toContainText('소리 끄기');
      await page.locator('#listen-btn').click();
      await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'false');
    }
    expect(errors).toEqual([]);
  });

  test('공유 링크 화면: 자동 재생 없음 → 클릭 후 재생 처리', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${BASE}?e2e=xb#m=1.30.30.30.70.1a2b`);
    await expect(page.locator('#share-listen-btn')).toBeVisible();
    await expect(page.locator('.share-mood-name')).toHaveText('축축한 새벽');
    expect((await engineState(page)).ctx).toBe('none');
    await expect(page.locator('#share-listen-btn')).toHaveAttribute('aria-pressed', 'false');
    const started = await expectListenHandled(page, '#share-listen-btn');
    if (started) await expect(page.locator('.share-mood-name')).toHaveText('축축한 새벽');
    expect(errors).toEqual([]);
  });

  test('설정 언어 전환·수업 모드·달력 지연 화면 열기', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${BASE}?e2e=xb#settings`);
    await expect(page.locator('#settings-language')).toBeVisible();
    await page.locator('#settings-language').selectOption('en');
    await expect(page.locator('.view-title')).toHaveText('Settings');
    await page.locator('#settings-language').selectOption('ko');
    await expect(page.locator('.view-title')).toHaveText('설정');

    await page.goto(`${BASE}?e2e=xb#classroom`);
    await expect(page.locator('.classroom-view')).toBeVisible();
    await expect(page.locator('#quiz-start')).toBeVisible();
    await page.goto(`${BASE}?e2e=xb#calendar`);
    await expect(page.locator('.cal-grid')).toBeVisible();
    await page.goto(`${BASE}?e2e=xb#about`);
    await expect(page.locator('.about-view')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('저장·목록 삭제 실행취소, 레이어·장소 테마, 지도·여정 지연 화면', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${BASE}?e2e=xb2#studio`);
    const dismiss = page.locator('.onboarding-dismiss');
    if (await dismiss.count()) await dismiss.click();
    await page.locator('#save-btn').click();
    await expect(page.locator('.toast').last()).toContainText('기분을 저장했어요');
    await page.goto(`${BASE}?e2e=xb2#list`);
    await expect(page.locator('.mood-tile')).toHaveCount(1);
    await page.locator('.mood-tile [data-action="delete"]').click();
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('.empty-state')).toBeVisible();
    await page.locator('.toast-action').last().click();
    await expect(page.locator('.mood-tile')).toHaveCount(1);

    await page.goto(`${BASE}?e2e=xb2#studio`);
    await page.locator('.layer-summary').click();
    await page.locator('#layer-drone').uncheck();
    const settings = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'),
    );
    expect(settings.layers.drone).toBe(false);

    await page.goto(`${BASE}?e2e=xb2#settings`);
    await page.locator('[data-theme="sea"]').click();
    await page.goto(`${BASE}?e2e=xb2#studio`);
    await expect(page.locator('#mood-scene')).toHaveAttribute('aria-label', /바다/);

    await page.goto(`${BASE}?e2e=xb2#map`);
    await expect(page.locator('.map-view')).toBeVisible();
    await expect(page.locator('.map-point')).toHaveCount(1);
    await page.goto(`${BASE}?e2e=xb2#journey`);
    await expect(page.locator('.journey-view')).toBeVisible();
    await expect(page.locator('.journey-add-saved')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});

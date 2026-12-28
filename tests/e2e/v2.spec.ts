import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:4391/';

async function open(page: Page, hash = '#studio', query = '?e2e=v2'): Promise<void> {
  await page.goto(`${BASE}${query}${hash}`);
  const dismiss = page.locator('.onboarding-dismiss');
  if (await dismiss.count()) {
    await dismiss.click().catch(() => undefined);
  }
}

async function engineState(page: Page): Promise<{ playing: boolean; ctx: string }> {
  return page.evaluate(() => {
    const w = window as unknown as {
      __moodSynth?: { engine: { isPlaying: boolean; contextState: string } };
    };
    return {
      playing: Boolean(w.__moodSynth?.engine.isPlaying),
      ctx: w.__moodSynth?.engine.contextState ?? 'none',
    };
  });
}

async function seedSaved(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      const now = Date.now();
      localStorage.setItem(
        'mood-synth:v1:saved',
        JSON.stringify([
          {
            id: 'v2-a',
            createdAt: now - 3000,
            recipe: { energy: 22, temperature: 18, brightness: 14, weight: 40, seed: 11 },
            name: '별 보는 밤',
            note: '조용한 밤',
          },
          {
            id: 'v2-b',
            createdAt: now - 2000,
            recipe: { energy: 30, temperature: 30, brightness: 35, weight: 70, seed: 5 },
            name: '축축한 골목',
            note: '',
          },
          {
            id: 'v2-c',
            createdAt: now - 1000,
            recipe: { energy: 62, temperature: 78, brightness: 82, weight: 30, seed: 22 },
            name: '나른한 오후',
            note: '',
          },
        ]),
      );
    } catch {
      // about:blank 등
    }
  });
}

test.describe('v2.0 스튜디오·개인화', () => {
  test('키보드 단축키·슬라이더 숫자 입력', async ({ page }) => {
    await open(page);
    await page
      .locator('.onboarding-dismiss')
      .click({ timeout: 2000 })
      .catch(() => undefined);
    // 1~4 프리셋
    await page.keyboard.press('1');
    await expect(page.locator('#axis-energy')).toHaveValue('18');
    await page.keyboard.press('2');
    await expect(page.locator('#axis-energy')).toHaveValue('62');
    // N 새 변주
    const before = await page.locator('#share-code').textContent();
    await page.keyboard.press('n');
    const after = await page.locator('#share-code').textContent();
    expect(after?.split('.').pop()).not.toBe(before?.split('.').pop());
    // S 저장
    await page.keyboard.press('s');
    await expect(page.locator('.toast').last()).toContainText('기분을 저장했어요');
    // ? 도움말
    await page.keyboard.press('Shift+/');
    await expect(page.locator('.modal')).toBeVisible();
    await expect(page.locator('.modal')).toContainText('빠른 단축키');
    await page.keyboard.press('Escape');
    // Space 재생/정지
    await page.locator('#mood-name').click();
    await page.keyboard.press('Space');
    await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await engineState(page)).playing).toBe(true);
    await page.keyboard.press('Space');
    await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'false');

    // 숫자 직접 입력
    const num = page.locator('#axis-energy-num');
    await num.fill('55');
    await num.press('Enter');
    await expect(page.locator('#axis-energy')).toHaveValue('55');
    await expect(page.locator('[data-axis-value="energy"]')).toHaveText('55');
    await expect(page.locator('#axis-energy')).toHaveAttribute('aria-valuetext', '에너지 55, 중간');
  });

  test('사용자 프리셋 저장·적용·삭제, 기분 팩, 오늘의 무드', async ({ page }) => {
    await open(page);
    // 현재 기분을 사용자 프리셋으로 저장
    await page.locator('[data-preset="rainy-alley"]').click();
    await expect(page.locator('#axis-energy')).toHaveValue('30');
    await page.locator('#preset-manage-btn').click();
    await expect(page.locator('.modal-presets')).toBeVisible();
    await page.locator('#preset-name-input').fill('비 오는 날');
    await page.locator('#preset-save-btn').click();
    await expect(page.locator('.toast').last()).toContainText('저장했어요');
    await expect(page.locator('.user-preset-row')).toHaveCount(1);
    await page.keyboard.press('Escape');

    await page.locator('[data-preset="sunny-afternoon"]').click();
    await expect(page.locator('#axis-energy')).toHaveValue('62');
    await page.locator('.user-preset-chip').first().click();
    await expect(page.locator('#axis-energy')).toHaveValue('30');
    await page.waitForTimeout(400);
    const savedPresets = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:presets') || '[]'),
    );
    expect(savedPresets).toHaveLength(1);
    expect(savedPresets[0].name).toBe('비 오는 날');

    // 삭제
    await page.locator('#preset-manage-btn').click();
    await page.locator('.user-preset-row .btn-ghost').click();
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('.user-preset-row')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 기분 팩
    await page.locator('#pack-btn').click();
    const packModal = page.locator('.modal-packs');
    await expect(packModal).toBeVisible();
    await expect(packModal.locator('[data-pack-preset]')).toHaveCount(8);
    await page.locator('[data-pack-preset="spring-breeze"]').click();
    await expect(packModal).toHaveCount(0);
    await expect(page.locator('.toast').last()).toContainText('봄바람');
    await expect(page.locator('#axis-energy')).toHaveValue('45');
    await expect(page.locator('#axis-temperature')).toHaveValue('65');

    // 오늘의 무드
    await page.locator('#daily-btn').click();
    const daily = page.locator('.modal-daily');
    await expect(daily).toBeVisible();
    const dailyName = (await page.locator('#daily-name').textContent()) ?? '';
    expect(dailyName.length).toBeGreaterThan(1);
    await page.locator('#daily-save-btn').click();
    await expect(page.locator('.toast').last()).toContainText('오늘의 기분');
    await page.locator('#daily-apply-btn').click();
    await expect(daily).toHaveCount(0);
    await page.waitForTimeout(400);
    await expect(page.locator('#mood-name')).not.toHaveText('봄바람');
  });

  test('레이어·스펙트럼·메모 200자·장소 테마', async ({ page }) => {
    await open(page);
    await page.locator('.layer-summary').click();
    await page.locator('#layer-drone').uncheck();
    let settings = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'),
    );
    expect(settings.layers.drone).toBe(false);
    await page.locator('#layer-drone').check();

    await expect(page.locator('#spectrum-canvas')).toBeHidden();
    await page.locator('#spectrum-toggle').check();
    await expect(page.locator('#spectrum-canvas')).toBeVisible();
    await page.locator('#listen-btn').click();
    await expect.poll(async () => (await engineState(page)).playing).toBe(true);
    await page.waitForTimeout(700);
    const nonEmpty = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('#spectrum-canvas')!;
      const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) count += 1;
      return count;
    });
    expect(nonEmpty).toBeGreaterThan(50);
    await page.locator('#listen-btn').click();
    await expect.poll(async () => (await engineState(page)).playing).toBe(false);

    // 메모 200자
    const note = page.locator('#mood-note');
    await expect(note).toHaveAttribute('maxlength', '200');
    await note.fill('가'.repeat(230));
    await expect(note).toHaveValue('가'.repeat(200));
    await expect(page.locator('.note-count')).toHaveText('200 / 200');

    // 장소 테마
    await page.locator('a[data-nav="settings"]').click();
    await page.locator('[data-theme="sea"]').click();
    await expect(page.locator('[data-theme="sea"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('a[data-nav="list"]').click();
    await page.locator('.back-btn').click();
    await expect(page.locator('#mood-scene')).toHaveAttribute('aria-label', /^바다 · /);
    await page.reload();
    await expect(page.locator('#mood-scene')).toHaveAttribute('aria-label', /^바다 · /);
    settings = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'));
    expect(settings.sceneTheme).toBe('sea');
  });
});

test.describe('v2.0 내보내기·공유', () => {
  test('카드 템플릿·QR·월페이퍼·임베드·WAV 2마디', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    await page.locator('#mood-note').fill('다이어리 카드에 들어갈 메모');
    await page.locator('#card-btn').click();
    const cardModal = page.locator('.modal-card');
    await expect(cardModal).toBeVisible();
    await page.locator('#card-template-diary').check();
    await page.locator('#card-qr-toggle').uncheck();
    await page.locator('#card-qr-toggle').check();
    const [cardDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#card-save-btn').click(),
    ]);
    expect(cardDownload.suggestedFilename()).toMatch(/^mood-synth_\d{8}\.png$/);
    const cardPath = await cardDownload.path();
    const card = await readFile(cardPath!);
    expect(card.readUInt32BE(16)).toBe(1080);
    expect(card.readUInt32BE(20)).toBe(1350);
    const settings = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'),
    );
    expect(settings.cardTemplate).toBe('diary');
    expect(settings.cardQr).toBe(true);

    // 월페이퍼
    await page.locator('#wallpaper-btn').click();
    const wp = page.locator('.modal-wallpaper');
    await expect(wp).toBeVisible();
    await page.locator('#wallpaper-size-desktop').check();
    const [wpDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#wallpaper-save-btn').click(),
    ]);
    expect(wpDownload.suggestedFilename()).toMatch(/^mood-synth-wallpaper_desktop_\d{8}\.png$/);
    const wpBuf = await readFile((await wpDownload.path())!);
    expect(wpBuf.readUInt32BE(16)).toBe(1920);
    expect(wpBuf.readUInt32BE(20)).toBe(1080);
    await expect(wp).toHaveCount(0);

    // 임베드 코드
    await page.locator('#embed-btn').click();
    const embed = page.locator('.modal-embed');
    await expect(embed).toBeVisible();
    const snippet = await page.locator('#embed-code').inputValue();
    expect(snippet).toContain('<iframe');
    expect(snippet).toContain('#m=1.');
    await page.locator('#embed-copy-btn').click();
    await expect(page.locator('.toast').last()).toContainText('임베드 코드를 복사했어요');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(snippet);
    await page.keyboard.press('Escape');

    // WAV 2마디 루프
    await page.locator('#wav-btn').click();
    const wavModal = page.locator('.modal-wav');
    await wavModal.locator('#wav-mode-loop').check();
    await wavModal.locator('[data-wav-bars="2"]').click();
    const [wavDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      wavModal.locator('#wav-save-btn').click(),
    ]);
    const wav = await readFile((await wavDownload.path())!);
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    const sampleRate = wav.readUInt32LE(24);
    const seconds = wav.readUInt32LE(40) / (sampleRate * 4);
    expect(seconds).toBeGreaterThan(4);
    expect(seconds).toBeLessThan(14);
  });

  test('기분 릴레이: 답장 링크 생성 → 도착 화면 → 스튜디오 · 비슷한 기분 찾기', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await seedSaved(page);
    await page.goto(`${BASE}?e2e=v2relay#m=1.30.30.30.70.1a2b`);
    await expect(page.locator('#share-reply-btn')).toBeVisible();
    await page.locator('#share-reply-btn').click();
    const compose = page.locator('.modal-relay-compose');
    await expect(compose).toBeVisible();
    const relayUrl = (await page.locator('#relay-code').textContent()) ?? '';
    expect(relayUrl).toContain('#r=1.');
    await page.keyboard.press('Escape');
    await page.goto(relayUrl);
    await expect(page.locator('.relay-view')).toBeVisible();
    await expect(page.locator('#relay-name')).not.toHaveText('');
    await page.waitForTimeout(200);
    const received = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:received') || '[]'),
    );
    expect(received.length).toBeGreaterThan(0);
    expect(received[0].code.startsWith('#r=1.')).toBe(true);
    await page.locator('#relay-adopt-btn').click();
    await expect(page.locator('#mood-scene')).toBeVisible();

    // 비슷한 내 기분
    await page.goto(`${BASE}?e2e=v2relay#received`);
    await expect(page.locator('.received-view')).toBeVisible();
    await page.locator('[data-action="similar"]').first().click();
    const similar = page.locator('.modal-similar');
    await expect(similar).toBeVisible();
    await expect(page.locator('.similar-name')).toContainText('골목');
    await page.locator('#similar-open-btn').click();
    await expect(page.locator('#mood-name')).toHaveText('축축한 골목');
  });
});

test.describe('v2.0 지도·여정·호흡', () => {
  test('기분 지도: 점 표시·축 변경·스튜디오 열기', async ({ page }) => {
    await seedSaved(page);
    await page.goto(`${BASE}?e2e=v2map#map`);
    await expect(page.locator('.map-view')).toBeVisible();
    await expect(page.locator('.map-point')).toHaveCount(3);
    await page.locator('.map-point').first().click();
    await expect(page.locator('.map-detail-name')).not.toHaveText('');
    await page.locator('#map-axis-x').selectOption('energy');
    await page.locator('#map-axis-y').selectOption('weight');
    await expect(page.locator('.map-point')).toHaveCount(3);
    await page.locator('#map-open-btn').click();
    await expect(page.locator('#mood-scene')).toBeVisible();
  });

  test('기분 여정: 추가·재생·일시정지·공유 코드·WAV', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await seedSaved(page);
    await page.goto(`${BASE}?e2e=v2journey#journey`);
    await expect(page.locator('.journey-view')).toBeVisible();
    await page.locator('.journey-add-saved').nth(0).click();
    await page.locator('.journey-add-saved').nth(1).click();
    await expect(page.locator('.journey-stop')).toHaveCount(2);
    await page.locator('[data-journey-seg="20"]').click();
    await page.locator('#journey-toggle').click();
    await expect(page.locator('#journey-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.journey-state')).toHaveText('여행 중');
    await expect.poll(async () => (await engineState(page)).playing).toBe(true);
    await page.waitForTimeout(1200);
    await expect(page.locator('#journey-clock')).not.toHaveText('00:00 / 00:00');
    // 일시정지·재개
    await page.locator('#journey-toggle').click();
    await expect(page.locator('.journey-state')).toHaveText('일시정지');
    await expect(page.locator('#journey-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#journey-toggle').click();
    await expect(page.locator('.journey-state')).toHaveText('여행 중');
    await page.locator('#journey-stop').click();
    await expect(page.locator('.journey-state')).toHaveText('대기 중');

    // 공유 코드
    await page.locator('#journey-copy-btn').click();
    await expect(page.locator('.toast').last()).toContainText('여정 코드를 복사했어요');
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toContain('#j=1.20.');
    await page.goto(url);
    await expect(page.locator('.journey-stop')).toHaveCount(2);

    // WAV 저장
    const [wavDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 60_000 }),
      page.locator('#journey-wav-btn').click(),
    ]);
    expect(wavDownload.suggestedFilename()).toMatch(/^mood-synth-journey_\d{8}\.wav$/);
    const wav = await readFile((await wavDownload.path())!);
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    const sr = wav.readUInt32LE(24);
    const seconds = wav.readUInt32LE(40) / (sr * 4);
    expect(seconds).toBeGreaterThan(30);
    expect(seconds).toBeLessThan(50);
    void testInfo;
  });

  test('호흡: 사용자 패턴·젠 모드·진동 설정', async ({ page }) => {
    await open(page);
    await page.locator('#breath-btn').click();
    const modal = page.locator('.modal-breath');
    await expect(modal).toBeVisible();
    await page.locator('#breath-custom-btn').click();
    await expect(page.locator('#breath-custom-editor')).toBeVisible();
    await page.locator('#breath-custom-inhale').fill('5');
    await page.locator('#breath-custom-inhale').dispatchEvent('change');
    await expect(modal.locator('.breath-pattern-desc')).toContainText('5');
    const custom = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:breath-custom') || '{}'),
    );
    expect(custom.inhale).toBe(5);
    await page.locator('#breath-zen-btn').click();
    await expect(modal.locator('.breath-body')).toHaveClass(/zen/);
    await page.locator('#breath-zen-btn').click();
    await expect(modal.locator('.breath-body')).not.toHaveClass(/zen/);
    await expect(modal.locator('.breath-safety')).toContainText('멈추');
  });
});

test.describe('v2.0 수업·플랫폼', () => {
  test('수업 모드: 기분 보드·딕테이션·타이머·발표 모드', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('mood-synth:v1:onboarded', '1');
    });
    await page.goto(`${BASE}?e2e=v2class#classroom`);
    await expect(page.locator('.classroom-view')).toBeVisible();

    // 우리 반 기분 보드
    const board = page.locator('.classroom-board');
    await board.scrollIntoViewIfNeeded();
    await page.locator('#class-board-input').fill('#m=1.30.40.50.60.3f\n#m=1.80.70.20.30.co');
    await page.locator('#class-board-build').click();
    await expect(board.locator('.board-card')).toHaveCount(2);
    await expect(board.locator('.board-stat-row')).toHaveCount(4);
    await expect(board.locator('.board-combined-name')).not.toHaveText('');
    await expect(board.locator('#class-board-save')).toBeEnabled();

    // 무드 딕테이션
    const dictation = page.locator('.classroom-dictation');
    await dictation.scrollIntoViewIfNeeded();
    await page.locator('#dictation-start').click();
    await expect(dictation.locator('.dictation-status')).toContainText('목표 기분');
    await expect(page.locator('#dict-energy')).toBeEnabled();
    await page.locator('#dict-energy').fill('30');
    await page.locator('#dictation-check').click();
    await expect(page.locator('#dictation-result')).toBeVisible();
    await expect(dictation.locator('.dictation-row')).toHaveCount(4);
    await expect(dictation.locator('.dictation-target-name')).not.toHaveText('');
    await expect.poll(async () => (await engineState(page)).playing).toBe(false);
    await page.locator('#dictation-finish').click();
    await expect(page.locator('#dictation-result')).toBeHidden();

    // 타이머
    const timer = page.locator('.classroom-timer');
    await timer.scrollIntoViewIfNeeded();
    await expect(page.locator('#timer-display')).toHaveText('05:00');
    await page.locator('#timer-toggle').click();
    await page.waitForTimeout(1150);
    await expect(page.locator('#timer-display')).toHaveText(/04:5[89]/);
    await page.locator('#timer-toggle').click();
    await page.locator('#timer-reset').click();
    await expect(page.locator('#timer-display')).toHaveText('05:00');

    // 발표 모드
    await page.locator('#classroom-kiosk-btn').click();
    await expect(page.locator('body')).toHaveClass(/classroom-kiosk/);
    await expect(page.locator('#classroom-kiosk-exit')).toBeVisible();
    await page.locator('#classroom-kiosk-exit').click();
    await expect(page.locator('body')).not.toHaveClass(/classroom-kiosk/);
  });

  test('설정: 장소·카드 템플릿·백업 알림·진단·버전, 라디오 수면·계속 재생, PWA 설치 버튼', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await seedSaved(page);
    await page.goto(`${BASE}?e2e=v2settings#settings`);
    await expect(page.locator('.settings-view')).toBeVisible();
    await expect(page.locator('#settings-version')).toContainText('2.0.0');
    await expect(page.locator('#settings-scene-theme')).toHaveCount(0);
    await page.locator('#settings-card-template').selectOption('minimal');
    await page.locator('#settings-card-qr').uncheck();
    await page.locator('[data-theme="forest"]').click();
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'),
    );
    expect(saved.cardTemplate).toBe('minimal');
    expect(saved.cardQr).toBe(false);
    expect(saved.sceneTheme).toBe('forest');

    // 백업 알림(저장 3개, 백업 기록 없음)
    await expect(page.locator('.backup-reminder')).toBeVisible();
    await expect(page.locator('#last-backup-info')).toContainText('아직');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#settings-backup-export').click(),
    ]);
    const backup = JSON.parse(await readFile((await download.path())!, 'utf8'));
    expect(backup.presets).toEqual([]);
    await expect(page.locator('#last-backup-info')).toContainText('마지막 백업');
    await expect(page.locator('.backup-reminder')).toBeHidden();

    // 진단 정보 복사
    await page.locator('#settings-diagnostics').click();
    await expect(page.locator('.toast').last()).toContainText('어디에도 전송되지 않아요');
    const diag = await page.evaluate(() => navigator.clipboard.readText());
    expect(diag).toContain('Mood Synth 2.0.0');
    expect(diag).toContain('No personal data or telemetry');
    expect(diag).not.toContain('비밀');

    // PWA 설치 버튼(설치 이벤트 주입)
    await expect(page.locator('#install-btn')).toBeHidden();
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt') as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: string }>;
      };
      event.prompt = async () => undefined;
      event.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(event);
    });
    await expect(page.locator('#install-btn')).toBeVisible();
    await page.locator('#install-btn').click();

    // 라디오: 수면 타이머·계속 재생(설정 pauseWhenHidden 반전)
    await page.goto(`${BASE}?e2e=v2settings#radio`);
    await expect(page.locator('.radio-view')).toBeVisible();
    await page.locator('#radio-sleep').selectOption('300');
    await expect(page.locator('#radio-sleep')).toHaveValue('300');
    const keep = page.locator('#radio-keep-playing');
    await expect(keep).not.toBeChecked();
    await keep.check();
    const radioSettings = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'),
    );
    expect(radioSettings.pauseWhenHidden).toBe(false);
    await keep.uncheck();
  });

  test('미디어 세션 메타데이터 연결', async ({ page }) => {
    await open(page);
    await page
      .locator('.onboarding-dismiss')
      .click({ timeout: 2000 })
      .catch(() => undefined);
    await page.locator('#listen-btn').click();
    await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(500);
    const hasSession = await page.evaluate(() => 'mediaSession' in navigator);
    if (hasSession) {
      const title = await page.evaluate(() => navigator.mediaSession.metadata?.title ?? '');
      const moodName = (await page.locator('#mood-name').textContent()) ?? '';
      expect(title).toBe(moodName);
    }
    await page.locator('#listen-btn').click();
  });
});

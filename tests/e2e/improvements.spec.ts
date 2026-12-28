import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:4391/';

async function countAudioContexts(page: Page): Promise<void> {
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
}

async function openApp(page: Page, hash = '#studio', query = '?e2e=v11'): Promise<void> {
  await page.goto(`${BASE}${query}${hash}`);
}

async function engineState(page: Page): Promise<{ playing: boolean; ctx: string; created: number }> {
  return page.evaluate(() => {
    const w = window as unknown as {
      __moodSynth?: { engine: { isPlaying: boolean; contextState: string } };
      __audioCreated?: number;
    };
    return {
      playing: Boolean(w.__moodSynth?.engine.isPlaying),
      ctx: w.__moodSynth?.engine.contextState ?? 'none',
      created: w.__audioCreated ?? 0,
    };
  });
}

test.describe('v1.1 개선 기능', () => {
  test('온보딩 카드: 첫 방문에 보이고, 닫으면 유지되며, 도움말에서 다시 볼 수 있다', async ({ page }) => {
    await openApp(page, '#studio', '?e2e=onb');
    await expect(page.locator('.onboarding')).toBeVisible();
    await expect(page.locator('.onboarding-step')).toHaveCount(3);
    await page.locator('.onboarding-dismiss').click();
    await expect(page.locator('.onboarding')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('mood-synth:v1:onboarded'))).toBe('1');

    await page.reload();
    await expect(page.locator('#mood-name')).toBeVisible();
    await expect(page.locator('.onboarding')).toHaveCount(0);

    await page.locator('.nav-help').click();
    await expect(page.locator('#help-replay-onboarding')).toBeVisible();
    await page.locator('#help-replay-onboarding').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('.onboarding')).toBeVisible();
    await page.locator('.onboarding-dismiss').click();
    await expect(page.locator('.onboarding')).toHaveCount(0);
  });

  test('중복 저장 감지·검색·정렬·삭제 실행 취소', async ({ page }) => {
    await openApp(page, '#studio', '?e2e=dup');
    await page.locator('.onboarding-dismiss').click();
    await page.locator('#save-btn').click();
    await expect(page.locator('.toast').last()).toContainText('기분을 저장했어요');
    await page.locator('#save-btn').click();
    await expect(page.locator('.toast').last()).toContainText('이미 똑같은 기분을 저장했어요');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:saved') || '[]'));
    expect(saved).toHaveLength(1);

    await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('mood-synth:v1:saved') || '[]');
      const now = Date.now();
      list.push({
        id: 'old-a',
        createdAt: now - 5000,
        recipe: { energy: 22, temperature: 18, brightness: 14, weight: 40, seed: 11 },
        name: '가나다 기분',
        note: '검색용 메모',
      });
      list.push({
        id: 'old-b',
        createdAt: now - 9000,
        recipe: { energy: 62, temperature: 78, brightness: 82, weight: 30, seed: 22 },
        name: '나른한 오후',
        note: '',
      });
      localStorage.setItem('mood-synth:v1:saved', JSON.stringify(list));
    });

    await page.goto(`${BASE}?e2e=dup#list`);
    await expect(page.locator('.mood-tile')).toHaveCount(3);
    await page.locator('#list-search').fill('가나다');
    await expect(page.locator('.mood-tile')).toHaveCount(1);
    await expect(page.locator('.mood-tile-name')).toHaveText('가나다 기분');
    await page.locator('#list-search').fill('검색용');
    await expect(page.locator('.mood-tile')).toHaveCount(1);
    await page.locator('#list-search').fill('없는 검색어');
    await expect(page.locator('.no-results')).toBeVisible();
    await page.locator('#list-search').fill('');
    await expect(page.locator('.mood-tile')).toHaveCount(3);

    await page.locator('#list-sort').selectOption('name');
    await expect(page.locator('.mood-tile-name').first()).toHaveText('가나다 기분');
    await page.locator('#list-sort').selectOption('old');
    await expect(page.locator('.mood-tile-name').first()).toHaveText('나른한 오후');
    await page.locator('#list-sort').selectOption('new');

    // 삭제 → 실행 취소
    await page.locator('.mood-tile [data-action="delete"]').first().click();
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('.mood-tile')).toHaveCount(2);
    await page.locator('.toast-action').last().click();
    await expect(page.locator('.mood-tile')).toHaveCount(3);

    // 전체 삭제 → 실행 취소
    await page.locator('[data-action="clear-all"]').click();
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('.empty-state')).toBeVisible();
    await page.locator('.toast-action').last().click();
    await expect(page.locator('.mood-tile')).toHaveCount(3);
  });

  test('백업 내보내기·가져오기와 손상 파일 처리', async ({ page }, testInfo) => {
    await openApp(page, '#settings', '?e2e=backup');
    await expect(page.locator('.settings-view')).toBeVisible();
    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem(
        'mood-synth:v1:saved',
        JSON.stringify([
          {
            id: 's1',
            createdAt: now,
            recipe: { energy: 22, temperature: 18, brightness: 14, weight: 40, seed: 11 },
            name: '축축한 새벽',
            note: '',
          },
          {
            id: 's2',
            createdAt: now - 1000,
            recipe: { energy: 62, temperature: 78, brightness: 82, weight: 30, seed: 22 },
            name: '나른한 오후',
            note: '메모',
          },
        ]),
      );
      localStorage.setItem(
        'mood-synth:v1:received',
        JSON.stringify([
          {
            id: 'r1',
            code: '#m=1.30.30.30.70.1',
            receivedAt: now,
            recipe: { energy: 30, temperature: 30, brightness: 30, weight: 70, seed: 1 },
            name: '축축한 새벽',
          },
        ]),
      );
    });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#settings-backup-export').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^mood-synth-backup_\d{8}\.json$/);
    const backupPath = await download.path();
    const backup = JSON.parse(await readFile(backupPath!, 'utf8'));
    expect(backup.format).toBe('mood-synth-backup');
    expect(backup.version).toBe(1);
    expect(backup.saved).toHaveLength(2);
    expect(backup.received).toHaveLength(1);
    expect(await backup.settings.language).toBe('ko');

    // 지운 뒤 가져오기
    await page.evaluate(() => {
      localStorage.removeItem('mood-synth:v1:saved');
      localStorage.removeItem('mood-synth:v1:received');
    });
    await page.locator('#settings-backup-file').setInputFiles(backupPath!);
    await expect(page.locator('.modal-confirm')).toBeVisible();
    await expect(page.locator('.modal-confirm .confirm-message')).toContainText('기분 2개, 받은 기분 1개');
    await page.locator('.modal-confirm .btn-primary').click();
    await expect(page.locator('.toast').last()).toContainText('백업을 가져왔어요');
    const restored = await page.evaluate(() => ({
      saved: JSON.parse(localStorage.getItem('mood-synth:v1:saved') || '[]').length,
      received: JSON.parse(localStorage.getItem('mood-synth:v1:received') || '[]').length,
    }));
    expect(restored).toEqual({ saved: 2, received: 1 });

    // 잘못된 파일은 아무 것도 바꾸지 않는다
    const invalidPath = testInfo.outputPath('not-a-backup.json');
    await writeFile(
      invalidPath,
      JSON.stringify({ format: 'other-app', version: 1, saved: [], received: [] }),
    );
    await page.locator('#settings-backup-file').setInputFiles(invalidPath);
    await expect(page.locator('.toast').last()).toContainText('무드 신스 백업 파일이 아니거나');
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:saved') || '[]').length),
    ).toBe(2);
  });

  test('두 기분 합치기: 미리보기·오류·스튜디오로 가져오기', async ({ page }) => {
    await openApp(page, '#studio', '?e2e=mix');
    await page.locator('#mix-btn').click();
    const modal = page.locator('.modal-mix');
    await expect(modal).toBeVisible();
    await page.locator('#mix-b').fill('#m=1.30.30.30.70.1a2b');
    await expect(page.locator('.mix-error')).toHaveText('');
    await expect(page.locator('.mix-preview-name')).toHaveText('축축한 새벽');
    await expect(page.locator('#mix-adopt')).toBeEnabled();

    await page.locator('#mix-b').fill('not-a-code');
    await expect(page.locator('.mix-error')).toContainText('두 공유 코드를 모두');
    await expect(page.locator('#mix-adopt')).toBeDisabled();

    await page.locator('#mix-b').fill('#m=1.30.30.30.70.1a2b');
    await page.locator('#mix-adopt').click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('#mood-name')).toHaveText('축축한 새벽');
    await expect(page.locator('#axis-energy')).toHaveValue('30');
    await expect(page.locator('#axis-brightness')).toHaveValue('35');
    await expect(page.locator('#axis-weight')).toHaveValue('60');
    await expect(page.locator('.toast').last()).toContainText('합친 기분을 스튜디오로 가져왔어요');
  });

  test('QR 코드 모달: 캔버스·링크·복사', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApp(page, '#studio', '?e2e=qr');
    await page.locator('#qr-btn').click();
    const modal = page.locator('.modal-qr');
    await expect(modal).toBeVisible();
    const qrInfo = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('.qr-canvas')!;
      const ctx = c.getContext('2d')!;
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i]! < 80) dark += 1;
      return { w: c.width, h: c.height, dark, url: document.querySelector('.qr-url')?.textContent ?? '' };
    });
    expect(qrInfo.w).toBe(264);
    expect(qrInfo.h).toBe(264);
    expect(qrInfo.dark).toBeGreaterThan(2000);
    expect(qrInfo.url).toContain('#m=1.');
    await page.locator('#qr-copy-btn').click();
    await expect(page.locator('.toast').last()).toContainText('공유 링크를 복사했어요');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(qrInfo.url);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
  });

  test('영상 옵션: 형식·용량을 고르고 취소하면 녹화하지 않는다', async ({ page }) => {
    await openApp(page, '#studio', '?e2e=video');
    await page.locator('#video-btn').click();
    const modal = page.locator('.modal-video');
    await expect(modal).toBeVisible();
    await expect(modal.locator('.radio-title')).toContainText([
      '지금 화면 그대로',
      '세로형 기분 카드 (1080×1350)',
      '정사각형 (1080×1080)',
      '15초',
      '30초',
      '60초',
      '표준 화질',
      '가벼움 (작은 파일)',
    ]);
    await page.locator('#video-format-portrait').check();
    await page.locator('#video-duration-30').check();
    await page.locator('#video-quality-light').check();
    await expect(page.locator('#video-format-portrait')).toBeChecked();
    await expect(page.locator('#video-duration-30')).toBeChecked();
    await expect(page.locator('#video-quality-light')).toBeChecked();
    await modal.locator('.modal-actions .btn-secondary').click();
    await expect(modal).toHaveCount(0);
    expect(await page.evaluate(() => Boolean((window as any).__moodSynth?.store.state.recording))).toBe(
      false,
    );
  });

  test('WAV 다이얼로그: 8마디 심리스 루프 다운로드', async ({ page }) => {
    await openApp(page, '#studio', '?e2e=wav');
    await page.locator('#wav-btn').click();
    const modal = page.locator('.modal-wav');
    await expect(modal).toBeVisible();
    await expect(modal.locator('.radio-title').first()).toContainText('30초 파일');
    await expect(modal.locator('.radio-title').nth(1)).toContainText('8마디 심리스 루프');
    await page.locator('#wav-mode-loop').check();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      page.locator('#wav-save-btn').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^mood-synth_\d{8}\.wav$/);
    const buffer = await readFile((await download.path())!);
    expect(buffer.subarray(0, 4).toString()).toBe('RIFF');
    const sampleRate = buffer.readUInt32LE(24);
    const dataSize = buffer.readUInt32LE(40);
    const seconds = dataSize / (sampleRate * 4);
    expect(sampleRate).toBe(44100);
    expect(seconds).toBeGreaterThan(15);
    expect(seconds).toBeLessThan(45);
    await expect(page.locator('.toast').last()).toContainText('심리스 루프 WAV를 저장했어요');
  });

  test('수업 모드: 프로젝터 도구·맞히기 놀이·QR', async ({ page }) => {
    await countAudioContexts(page);
    await openApp(page, '#classroom', '?e2e=classroom');
    await expect(page.locator('.classroom-view')).toBeVisible();
    const initialName = (await page.locator('#classroom-name').textContent()) ?? '';
    expect(initialName.length).toBeGreaterThan(2);

    await page.locator('#classroom-question-btn').click();
    await expect(page.locator('.classroom-question')).toBeVisible();
    await expect(page.locator('.classroom-question')).toContainText('1/5');
    await page.locator('#classroom-big-toggle').click();
    await expect(page.locator('.classroom-view')).toHaveClass(/classroom-big/);
    await page.locator('#classroom-big-toggle').click();
    await expect(page.locator('.classroom-view')).not.toHaveClass(/classroom-big/);

    await page.locator('#classroom-next-preset').click();
    await expect(page.locator('#classroom-name')).not.toHaveText(initialName);
    const projectorName = (await page.locator('#classroom-name').textContent()) ?? '';

    expect((await engineState(page)).created).toBe(0);
    await page.locator('#quiz-start').click();
    await expect(page.locator('#classroom-name')).toHaveText('???');
    await expect(page.locator('[data-classroom-axis]').first()).toHaveText('?');
    await expect(page.locator('.quiz-controls')).toBeVisible();
    await expect(page.locator('.quiz-option').first()).toBeEnabled();
    await expect.poll(async () => (await engineState(page)).ctx).toBe('running');
    await expect(page.locator('#quiz-reveal')).toBeEnabled();

    await page.locator('#quiz-reveal').click();
    await expect(page.locator('.quiz-status')).toContainText('정답은');
    await expect(page.locator('#classroom-name')).not.toHaveText('???');
    await expect(page.locator('.quiz-option[aria-pressed="true"]')).toHaveCount(1);
    await expect.poll(async () => (await engineState(page)).playing).toBe(false);

    await page.locator('#quiz-finish').click();
    await expect(page.locator('#classroom-name')).toHaveText(projectorName);
    await expect(page.locator('.quiz-controls')).toBeHidden();
    await expect(page.locator('#quiz-start')).toContainText('문제 내기');

    await page.locator('#classroom-qr-btn').click();
    await expect(page.locator('.modal-qr .qr-canvas')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('기분 라디오: 시작·일시정지·계속·정지', async ({ page }) => {
    await countAudioContexts(page);
    await openApp(page, '#radio', '?e2e=radio');
    await expect(page.locator('.radio-view')).toBeVisible();
    const baseName = (await page.locator('#radio-name').textContent()) ?? '';
    expect(baseName.length).toBeGreaterThan(2);
    await expect(page.locator('#radio-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect((await engineState(page)).created).toBe(0);

    await page.locator('#radio-toggle').click();
    await expect(page.locator('#radio-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await engineState(page)).ctx).toBe('running');
    await expect(page.locator('.radio-state')).toHaveText('방송 중');
    await expect(page.locator('.radio-clock')).toContainText('남은 시간');
    await page.waitForTimeout(1300);
    await expect(page.locator('.radio-clock')).toContainText('00:0');

    await page.locator('#radio-pause').click();
    await expect(page.locator('.radio-state')).toHaveText('일시정지');
    await expect.poll(async () => (await engineState(page)).ctx).toBe('suspended');
    await page.locator('#radio-pause').click();
    await expect(page.locator('.radio-state')).toHaveText('방송 중');
    await expect.poll(async () => (await engineState(page)).ctx).toBe('running');

    await page.locator('#radio-toggle').click();
    await expect(page.locator('#radio-toggle')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await engineState(page)).playing).toBe(false);
    await expect(page.locator('.radio-state')).toHaveText('대기 중');
  });

  test('호흡 가이드: 패턴 전환·기록 표시·후기 저장', async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem(
          'mood-synth:v1:breath-log',
          JSON.stringify([
            { at: Date.now() - 3_600_000, pattern: 'box', seconds: 48, note: '어깨가 풀렸어요' },
          ]),
        );
      } catch {
        // ignore
      }
    });
    await openApp(page, '#studio', '?e2e=breath');
    await page.locator('#breath-btn').click();
    const modal = page.locator('.modal-breath');
    await expect(modal).toBeVisible();
    await expect(modal.locator('.breath-patterns .seg-btn')).toHaveText([
      '4-6',
      '박스 4-4-4-4',
      '긴 날숨 4-2-8',
    ]);
    await expect(modal.locator('.breath-log-item')).toHaveCount(1);
    await expect(modal.locator('.breath-log-note')).toHaveText('어깨가 풀렸어요');
    await modal.locator('.breath-patterns .seg-btn').nth(1).click();
    await expect(modal.locator('.breath-pattern-desc')).toHaveText('박스 4-4-4-4');
    await expect(modal.locator('.breath-hint')).toContainText('4초 멈춘 뒤');
    await expect(modal.locator('.breath-patterns .seg-btn').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#breath-toggle').click();
    await page.waitForTimeout(250);
    await expect(page.locator('.breath-phase')).not.toHaveText('준비됐어요');

    // 시간을 40배 빠르게 흘려 20초 이상 호흡한 상황을 만든다(테스트 한정).
    await page.evaluate(() => {
      const real = performance.now.bind(performance);
      const base = real();
      performance.now = () => base + (real() - base) * 40;
    });
    await page.waitForTimeout(800);
    await page.locator('.modal-breath .modal-close').click();
    const reflect = page.locator('.modal-breath-reflect');
    await expect(reflect).toBeVisible();
    await expect(reflect.locator('.modal-title')).toHaveText('호흡을 마쳤어요');
    await page.locator('#breath-reflect-note').fill('조금 차분해졌어요');
    await page.locator('#breath-reflect-save').click();
    await expect(reflect).toHaveCount(0);
    const log = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:breath-log') || '[]'),
    );
    expect(log).toHaveLength(2);
    expect(log[0].note).toBe('조금 차분해졌어요');
    expect(log[0].seconds).toBeGreaterThanOrEqual(20);
  });

  test('언어 전환: English·日本語 UI·헤더·기분 이름, 고정 이름 유지', async ({ page }) => {
    await openApp(page, '#studio', '?e2e=lang');
    await expect(page.locator('#mood-name')).toHaveText('축축한 새벽');

    // 고정 이름은 언어를 바꿔도 유지된다.
    await page.locator('#name-edit-btn').click();
    await page.locator('#name-input').fill('My Own Mood');
    await page.locator('#name-editor button[type="submit"]').click();
    await expect(page.locator('#mood-name')).toHaveText('My Own Mood');

    await page.goto(`${BASE}?e2e=lang#settings`);
    await expect(page.locator('#settings-language')).toBeVisible();
    await page.locator('#settings-language').selectOption('en');
    await expect(page.locator('.view-title')).toHaveText('Settings');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.brand-name')).toHaveText('Mood Synth');
    await expect(page.locator('a[data-nav="list"]')).toContainText('List');
    await expect(page.locator('a[data-nav="settings"]')).toContainText('Settings');
    await expect(page.locator('.footer-note')).toHaveText(
      'A mood play for fun and expression · Not medical diagnosis or therapy',
    );

    await page.locator('.brand').click();
    await expect(page.locator('#mood-name')).toHaveText('My Own Mood');
    await expect(page.locator('#listen-btn')).toContainText('Listen to my mood');
    await expect(page.locator('[data-preset="sunny-afternoon"]')).toContainText('Sunny afternoon');

    // 고정을 풀면 자동 이름이 영어로 바뀐다.
    await page.locator('.lock-chip .link-btn').click();
    await expect(page.locator('#mood-name')).toHaveText('damp dawn');
    await expect(page.locator('#mood-scene')).toHaveAttribute('aria-label', 'Navy sky, rain, damp dawn');
    await expect(page.locator('#axis-energy')).toHaveAttribute('aria-valuetext', 'Energy 30, toward Calm');

    // 새로고침해도 영어 유지
    await page.reload();
    await expect(page.locator('#mood-name')).toHaveText('damp dawn');
    await expect(page.locator('#listen-btn')).toContainText('Listen to my mood');

    // 일본어
    await page.evaluate(() => {
      location.hash = '#settings';
    });
    await expect(page.locator('#settings-language')).toBeVisible();
    await page.locator('#settings-language').selectOption('ja');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await expect(page.locator('.view-title')).toHaveText('設定');
    await page.locator('.brand').click();
    await expect(page.locator('#mood-name')).toHaveText('しっとりした 夜明け');
    await expect(page.locator('#listen-btn')).toContainText('気分を聴く');
    await expect(page.locator('#mood-scene')).toHaveAttribute(
      'aria-label',
      '紺色の空、雨、しっとりした 夜明け',
    );
  });

  test('이용 안내 화면과 오프라인에서 지연 화면(수업 모드·라디오·교사 자료)', async ({ page, context }) => {
    await countAudioContexts(page);
    const external: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(BASE) && !url.startsWith('blob:') && !url.startsWith('data:')) external.push(url);
    });
    await openApp(page, '#about', '?e2e=offline2');
    await expect(page.locator('.about-view')).toBeVisible();
    await expect(page.locator('.view-title')).toHaveText('이용 안내·개인정보');
    await expect(page.locator('.about-card .settings-title')).toHaveText([
      '개인정보 처리 방침',
      '이용 약관',
      '오픈소스 고지',
    ]);

    // 서비스 워커 준비
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
          setTimeout(resolve, 4000);
        });
      }
    });
    await expect
      .poll(async () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
      .toBe(true);
    await page.reload();
    await expect(page.locator('.about-view')).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.about-view')).toBeVisible();
    await page.evaluate(() => {
      location.hash = '#classroom';
    });
    await expect(page.locator('.classroom-view')).toBeVisible();
    await page.evaluate(() => {
      location.hash = '#radio';
    });
    await expect(page.locator('.radio-view')).toBeVisible();
    await page.evaluate(() => {
      location.hash = '#teacher';
    });
    await expect(page.locator('.teacher-sheet')).toHaveCount(7);
    await expect(page.locator('.sheet-diary')).toBeVisible();
    await expect(page.locator('.sheet-subject')).toHaveCount(3);
    await page.evaluate(() => {
      location.hash = '#studio';
    });
    await expect(page.locator('#mood-name')).toBeVisible();
    await context.setOffline(false);
    expect(external).toEqual([]);
  });
});

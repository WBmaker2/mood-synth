import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:4391/';

/** AudioContext 생성 횟수를 세는 스크립트(자동 재생 금지 확인용). */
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

async function openApp(page: Page, hash = '#studio', query = '?e2e=1'): Promise<void> {
  await page.goto(`${BASE}${query}${hash}`);
}

async function savedItems(
  page: Page,
): Promise<
  Array<{ id: string; createdAt: number; name: string; note: string; recipe: Record<string, number> }>
> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:saved') || '[]'));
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

test.describe('무드 신스', () => {
  test('첫 로드: 소리 꺼짐, 슬라이더·프리셋으로 이름과 장면이 바뀐다', async ({ page }) => {
    await countAudioContexts(page);
    await openApp(page);
    const name = page.locator('#mood-name');
    await expect(name).toBeVisible();
    const initialName = (await name.textContent()) ?? '';
    expect(initialName.length).toBeGreaterThan(2);

    // 첫 로드에서는 소리가 꺼져 있고 AudioContext가 만들어지지 않는다.
    await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#listen-btn')).toContainText('기분 듣기');
    expect((await engineState(page)).created).toBe(0);
    expect((await engineState(page)).ctx).toBe('none');

    // 키보드로 슬라이더 조작 → 이름·축 값·공유 코드·장면 설명이 바로 바뀐다.
    const energy = page.locator('#axis-energy');
    await energy.focus();
    await page.keyboard.press('End');
    await expect(energy).toHaveValue('100');
    await expect(page.locator('[data-axis-value="energy"]')).toHaveText('100');
    await expect(energy).toHaveAttribute('aria-valuetext', '에너지 100, 활발함 쪽');
    await expect(name).not.toHaveText(initialName);
    await expect(page.locator('#mood-scene')).toHaveAttribute(
      'aria-label',
      new RegExp((await name.textContent()) ?? ''),
    );
    expect(await page.locator('#share-code').textContent()).toContain('.100.');

    // 프리셋: 슬라이더가 부드럽게 이동하고 이름·장면이 바뀐다.
    await page.locator('[data-preset="sunny-afternoon"]').click();
    await expect(energy).toHaveValue('62');
    await expect(page.locator('#axis-weight')).toHaveValue('30');
    await expect(name).toHaveText('나른한 오후');
    await expect(page.locator('#mood-scene')).toHaveAttribute(
      'aria-label',
      '복숭아빛 하늘, 맑음, 나른한 오후',
    );
    await expect(page.locator('[data-preset="sunny-afternoon"]')).toHaveAttribute('aria-pressed', 'true');

    // 이름 안내는 300ms 디바운스 뒤 aria-live로 알린다.
    await expect(page.locator('#sr-live')).toContainText('기분 이름: 나른한 오후', { timeout: 3000 });
    await expect(page.locator('#sr-live')).toContainText('에너지 62');
  });

  test('기분 듣기: 클릭 후에만 AudioContext 생성·재생, 다시 누르면 정지', async ({ page }) => {
    await countAudioContexts(page);
    await openApp(page);
    const listen = page.locator('#listen-btn');
    await expect(listen).toHaveAttribute('aria-pressed', 'false');
    expect((await engineState(page)).created).toBe(0);

    await listen.click();
    await expect(listen).toHaveAttribute('aria-pressed', 'true');
    await expect(listen).toContainText('소리 끄기');
    await expect.poll(async () => (await engineState(page)).ctx).toBe('running');
    const playing = await engineState(page);
    expect(playing.created).toBeGreaterThanOrEqual(1);
    expect(playing.playing).toBe(true);

    // 재생 중 슬라이더를 바꿔도 AudioContext를 새로 만들지 않는다.
    const before = playing.created;
    await page.locator('[data-preset="starry-night"]').click();
    await expect(page.locator('#axis-weight')).toHaveValue('40');
    await page.waitForTimeout(350);
    expect((await engineState(page)).created).toBe(before);
    expect((await engineState(page)).playing).toBe(true);
    expect((await engineState(page)).ctx).toBe('running');

    await listen.click();
    await expect(listen).toHaveAttribute('aria-pressed', 'false');
    await expect(listen).toContainText('기분 듣기');
    await expect.poll(async () => (await engineState(page)).playing).toBe(false);
    await expect.poll(async () => (await engineState(page)).ctx).toBe('suspended');
  });

  test('저장·새로고침 유지·목록에서 열기·삭제 2차 확인과 포커스 트랩', async ({ page }) => {
    await openApp(page);
    await page.locator('[data-preset="rainy-alley"]').click();
    await expect(page.locator('#axis-weight')).toHaveValue('72');

    // 이름 고정
    await page.locator('#name-edit-btn').click();
    await expect(page.locator('#name-editor')).toBeVisible();
    await page.locator('#name-input').fill('비 오는 골목의 나');
    await page.locator('#name-editor button[type="submit"]').click();
    await expect(page.locator('#mood-name')).toHaveText('비 오는 골목의 나');
    await expect(page.locator('.lock-chip')).toBeVisible();

    // 이름을 고정하면 축을 바꿔도 이름이 유지된다.
    await page.locator('#axis-weight').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#axis-weight')).toHaveValue('71');
    await expect(page.locator('#mood-name')).toHaveText('비 오는 골목의 나');
    await page.keyboard.press('ArrowRight');

    await page.locator('#mood-note').fill('오늘은 조금 지쳤어요');
    await page.locator('#save-btn').click();
    await expect(page.locator('.toast').last()).toContainText('기분을 저장했어요');
    expect(await savedItems(page)).toHaveLength(1);

    // 새로고침 후 작업 상태 복원
    await page.reload();
    await expect(page.locator('#mood-name')).toHaveText('비 오는 골목의 나');
    await expect(page.locator('#mood-note')).toHaveValue('오늘은 조금 지쳤어요');
    await expect(page.locator('#axis-weight')).toHaveValue('72');

    // 목록
    await page.locator('a[data-nav="list"]').click();
    await expect(page.locator('.view-title')).toContainText('저장한 기분');
    await expect(page.locator('.view-count')).toHaveText('(1 / 30)');
    await expect(page.locator('.mood-tile-name')).toHaveText('비 오는 골목의 나');
    await expect(page.locator('.mood-tile-note')).toHaveText('오늘은 조금 지쳤어요');

    // 삭제 2차 확인: 취소 버튼에 기본 포커스, Tab은 모달 안에서만, Esc로 닫힘
    const deleteBtn = page.locator('.mood-tile [data-action="delete"]');
    await deleteBtn.click();
    const dialog = page.locator('.modal-confirm');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#app')).toHaveAttribute('inert', '');
    const initialFocus = await page.evaluate(() => document.activeElement?.textContent?.trim());
    expect(initialFocus).toBe('취소');
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('.modal')));
      expect(inside).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
    expect(await savedItems(page)).toHaveLength(1);

    // 다시 열어 확인 후 삭제
    await deleteBtn.click();
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('.empty-state')).toBeVisible();
    expect(await savedItems(page)).toHaveLength(0);

    // 빈 목록에서 스튜디오로 돌아가기
    await page.locator('.empty-state .btn').click();
    await expect(page.locator('#mood-name')).toBeVisible();
  });

  test('기분 카드 PNG 다운로드: 파일명 패턴과 1080×1350 크기', async ({ page }) => {
    await openApp(page);
    await page.locator('#card-btn').click();
    const cardModal = page.locator('.modal-card');
    await expect(cardModal).toBeVisible();
    await expect(page.locator('#card-preview')).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#card-save-btn').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^mood-synth_\d{8}\.png$/);
    const path = await download.path();
    expect(path).toBeTruthy();
    const buffer = await readFile(path!);
    expect(buffer.length).toBeGreaterThan(10_000);
    // PNG IHDR: 너비(16~19), 높이(20~23) 빅엔디언
    expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(buffer.readUInt32BE(16)).toBe(1080);
    expect(buffer.readUInt32BE(20)).toBe(1350);
    await expect(page.locator('.toast').last()).toContainText('기분 카드 PNG를 저장했어요');
    await expect(cardModal).toHaveCount(0);

    // 카드 날짜 표시 설정을 끄면 날짜 없이도 저장된다.
    await page.locator('a[data-nav="settings"]').click();
    await page.locator('#settings-card-date').click();
    await page.locator('a[data-nav="list"]').click();
    await page.locator('.back-btn').click();
    await expect(page.locator('#mood-name')).toBeVisible();
    await page.locator('#card-btn').click();
    const [download2] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#card-save-btn').click(),
    ]);
    expect(download2.suggestedFilename()).toMatch(/^mood-synth_\d{8}\.png$/);
  });

  test('새 변주: 이름은 그대로, 시드만 바뀐다', async ({ page }) => {
    await openApp(page);
    const name = page.locator('#mood-name');
    const initialName = await name.textContent();
    const before = (await page.locator('#share-code').textContent()) ?? '';
    const seedBefore = before.split('.').pop();

    await page.locator('#variation-btn').click();
    const after = (await page.locator('#share-code').textContent()) ?? '';
    const seedAfter = after.split('.').pop();

    expect(await name.textContent()).toBe(initialName);
    expect(after.split('.').slice(0, 5)).toEqual(before.split('.').slice(0, 5));
    expect(seedAfter).not.toBe(seedBefore);
    const current = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:current') || '{}'),
    );
    expect(current.seed.toString(36)).toBe(seedAfter);
  });

  test('공유 링크: 복사 → 새 컨텍스트에서 같은 기분, 메모 미포함, 자동 재생 없음', async ({
    browser,
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApp(page);
    await page.locator('[data-preset="rainy-alley"]').click();
    await expect(page.locator('#axis-weight')).toHaveValue('72');
    await page.locator('#mood-note').fill('비밀 메모 공유되면 안 됨');
    await page.locator('#name-edit-btn').click();
    await page.locator('#name-input').fill('나만의 비밀 이름');
    await page.locator('#name-editor button[type="submit"]').click();
    await expect(page.locator('#mood-name')).toHaveText('나만의 비밀 이름');

    await page.locator('#share-copy-btn').click();
    await expect(page.locator('.toast').last()).toContainText('공유 링크를 복사했어요');
    const shareCode = (await page.locator('#share-code').textContent()) ?? '';
    expect(shareCode).toMatch(/^#m=1\.\d+\.\d+\.\d+\.\d+\.[0-9a-z]+$/);
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard.endsWith(shareCode)).toBe(true);
    expect(clipboard.startsWith(BASE)).toBe(true);
    expect(clipboard).not.toContain('비밀');

    // 친구 컨텍스트: 새 저장소, AudioContext 계수 시작
    const friend: BrowserContext = await browser.newContext();
    const friendPage = await friend.newPage();
    await countAudioContexts(friendPage);
    await friendPage.goto(clipboard);
    await expect(friendPage.locator('#share-listen-btn')).toBeVisible();
    await expect(friendPage.locator('.share-title')).toContainText('친구가 만든 기분이 도착했어요');
    // 레시피(5 단위 반올림)로 계산한 자동 이름 — 고정한 이름·메모는 오지 않는다.
    await expect(friendPage.locator('.share-mood-name')).toHaveText('축축한 새벽');
    await expect(friendPage.locator('.axis-chips-on-panel dd')).toHaveText(['30', '30', '30', '70']);
    const bodyText = (await friendPage.locator('body').textContent()) ?? '';
    expect(bodyText).not.toContain('비밀');
    expect(bodyText).not.toContain('나만의 비밀 이름');
    expect(bodyText).not.toContain('지쳤어요');
    // 자동 재생 없음
    expect((await engineState(friendPage)).created).toBe(0);
    expect((await engineState(friendPage)).ctx).toBe('none');
    await expect(friendPage.locator('#share-listen-btn')).toHaveAttribute('aria-pressed', 'false');

    // 받은 기분 보관함에 자동 기록
    const received = await friendPage.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:received') || '[]'),
    );
    expect(received).toHaveLength(1);
    expect(received[0].code).toBe(shareCode);

    // 클릭 후에야 소리 재생
    await friendPage.locator('#share-listen-btn').click();
    await expect(friendPage.locator('#share-listen-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await engineState(friendPage)).ctx).toBe('running');

    // 내 기분으로 저장 → 메모 없음
    await friendPage.locator('#share-save-btn').click();
    await expect(friendPage.locator('.toast').last()).toContainText('내 저장 목록에 담았어요');
    const friendSaved = await friendPage.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:saved') || '[]'),
    );
    expect(friendSaved).toHaveLength(1);
    expect(friendSaved[0].note).toBe('');
    expect(friendSaved[0].name).toBe('축축한 새벽');

    // 내 스튜디오에서 이어서 만들기 → 같은 축·이름, 소리는 꺼진 상태
    await friendPage.locator('#share-adopt-btn').click();
    await expect(friendPage.locator('#mood-name')).toHaveText('축축한 새벽');
    await expect(friendPage.locator('#axis-weight')).toHaveValue('70');
    await expect(friendPage.locator('#axis-temperature')).toHaveValue('30');
    await expect(friendPage.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'false');
    expect((await engineState(friendPage)).playing).toBe(false);

    // 받은 기분 보관함 화면
    await friendPage.goto(`${BASE}?e2e=1#received`);
    await expect(friendPage.locator('.received-view .mood-tile')).toHaveCount(1);
    await expect(friendPage.locator('.received-view .mood-tile-name')).toHaveText('축축한 새벽');
    await friend.close();
  });

  test('잘못된 공유 링크는 기본 기분으로 시작하고 안내 배너를 띄운다', async ({ page }) => {
    await openApp(page, '#m=9.bad', '?e2e=2');
    await expect(page.locator('.banner')).toBeVisible();
    await expect(page.locator('.banner')).toContainText('공유 링크가 올바르지 않아 기본 기분으로 시작해요');
    await expect(page.locator('#mood-name')).toBeVisible();
    await expect(page.locator('#axis-energy')).toHaveValue('30');
    await page.locator('.banner-close').click();
    await expect(page.locator('.banner')).toBeHidden();
  });

  test('저장 30개 상한: 31번째는 확인 후 가장 오래된 기분을 지우고 저장한다', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      const items = Array.from({ length: 30 }, (_, i) => ({
        id: `m${i}`,
        createdAt: 1_700_000_000_000 + i * 1000,
        recipe: { energy: 30, temperature: 30, brightness: 40, weight: 50, seed: i + 1 },
        name: `기분 ${i}`,
        note: '',
      }));
      localStorage.setItem('mood-synth:v1:saved', JSON.stringify(items));
    });
    await page.reload();
    await expect(page.locator('#mood-name')).toBeVisible();

    // 취소하면 아무것도 바뀌지 않는다.
    await page.locator('#save-btn').click();
    await expect(page.locator('.modal-confirm')).toBeVisible();
    await expect(page.locator('.modal-confirm .modal-title')).toHaveText('저장한 기분이 30개예요');
    await page.locator('.modal-confirm .btn-secondary').click();
    await expect(page.locator('.modal-confirm')).toHaveCount(0);
    let saved = await savedItems(page);
    expect(saved).toHaveLength(30);
    expect(saved.some((m) => m.id === 'm0')).toBe(true);

    // 확인하면 가장 오래된 m0가 빠지고 새 기분이 들어간다.
    await page.locator('#save-btn').click();
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('.toast').last()).toContainText('가장 오래된 기분을 지우고 저장했어요');
    saved = await savedItems(page);
    expect(saved).toHaveLength(30);
    expect(saved.some((m) => m.id === 'm0')).toBe(false);
    expect(saved.some((m) => m.id === 'm1')).toBe(true);
    expect(saved[29]!.createdAt).toBeGreaterThan(1_700_000_000_000 + 29 * 1000);
  });

  test('설정: 모션 줄이기·화질·전체 삭제·모든 데이터 삭제', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openApp(page);
    await page.evaluate(() => {
      localStorage.setItem(
        'mood-synth:v1:saved',
        JSON.stringify([
          {
            id: 'a',
            createdAt: Date.now() - 2000,
            recipe: { energy: 20, temperature: 20, brightness: 20, weight: 20, seed: 1 },
            name: '테스트 하나',
            note: '',
          },
          {
            id: 'b',
            createdAt: Date.now() - 1000,
            recipe: { energy: 60, temperature: 60, brightness: 60, weight: 60, seed: 2 },
            name: '테스트 둘',
            note: '',
          },
        ]),
      );
      localStorage.setItem(
        'mood-synth:v1:received',
        JSON.stringify([
          {
            id: 'r',
            code: '#m=1.60.60.60.60.2',
            receivedAt: Date.now(),
            recipe: { energy: 60, temperature: 60, brightness: 60, weight: 60, seed: 2 },
            name: '받은 기분',
          },
        ]),
      );
    });
    await page.goto(`${BASE}?e2e=1#settings`);
    await expect(page.locator('.settings-view')).toBeVisible();

    // 모션 줄이기
    await page.locator('#settings-reduced-motion').click();
    await expect(page.locator('html')).toHaveClass(/reduce-motion/);
    let settings = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'),
    );
    expect(settings.reducedMotion).toBe(true);

    // 화질
    await page.locator('.seg-btn', { hasText: '저화질' }).click();
    await expect(page.locator('.seg-btn', { hasText: '저화질' })).toHaveAttribute('aria-pressed', 'true');
    settings = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'));
    expect(settings.quality).toBe('low');

    // 악기 팔레트
    await page.locator('#instrument-epiano').click();
    settings = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'));
    expect(settings.instrument).toBe('epiano');

    // 볼륨
    await page.locator('#settings-volume').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    settings = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:settings') || '{}'));
    expect(settings.volume).toBe(2);
    expect(settings.soundOnByDefault).toBe(false);

    // 스튜디오: 모션 줄이기 → 정적 장면, 프리셋 즉시 이동
    await page.locator('a[data-nav="list"]').click();
    await page.locator('.back-btn').click();
    await expect(page.locator('#mood-name')).toBeVisible();
    await page.waitForTimeout(300);
    const staticResult = await page.evaluate(async () => {
      const c = document.getElementById('mood-scene') as HTMLCanvasElement;
      const a = c.toDataURL();
      await new Promise((resolve) => setTimeout(resolve, 400));
      const b = c.toDataURL();
      return a === b;
    });
    expect(staticResult).toBe(true);
    await page.locator('[data-preset="sunny-afternoon"]').click();
    await expect(page.locator('#axis-energy')).toHaveValue('62');
    await expect(page.locator('#mood-name')).toHaveText('나른한 오후');

    // 저장한 기분 전체 삭제(2차 확인)
    await page.locator('a[data-nav="settings"]').click();
    await expect(page.locator('#settings-clear-saved')).toContainText('(2개)');
    await page.locator('#settings-clear-saved').click();
    await expect(page.locator('.modal-confirm .modal-title')).toHaveText('저장한 기분을 모두 삭제할까요?');
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('#settings-clear-saved')).toContainText('(0개)');
    expect(await savedItems(page)).toHaveLength(0);
    // 받은 기분은 그대로
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('mood-synth:v1:received') || '[]')),
    ).toHaveLength(1);

    // 모든 데이터 삭제(2차 확인) → 기본 설정 복원
    await page.locator('#settings-clear-all').click();
    await page.locator('.modal-confirm .btn-danger').click();
    await expect(page.locator('.toast').last()).toContainText('모든 데이터를 지우고 처음 상태로 되돌렸어요');
    const keys = await page.evaluate(() => ({
      saved: localStorage.getItem('mood-synth:v1:saved'),
      received: localStorage.getItem('mood-synth:v1:received'),
      current: localStorage.getItem('mood-synth:v1:current'),
      settingsRaw: localStorage.getItem('mood-synth:v1:settings'),
      reduceClass: document.documentElement.classList.contains('reduce-motion'),
    }));
    expect(keys.saved).toBeNull();
    expect(keys.received).toBeNull();
    expect(keys.current).toBeNull();
    expect(keys.settingsRaw).toBeNull();
    expect(keys.reduceClass).toBe(false);
    await expect(page.locator('#settings-reduced-motion')).not.toBeChecked();
    await expect(page.locator('#settings-volume')).toHaveValue('60');
    await expect(page.locator('.seg-btn', { hasText: '고화질' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#instrument-musicbox')).toBeChecked();
    await expect(page.locator('html')).not.toHaveClass(/reduce-motion/);
  });

  test('오프라인 새로고침에서도 동작하고 외부 요청이 0건이다', async ({ page, context }) => {
    await countAudioContexts(page);
    const external: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(BASE) && !url.startsWith('blob:') && !url.startsWith('data:')) external.push(url);
    });
    await openApp(page, '#studio', '?e2e=offline');

    // 서비스 워커가 설치되어 페이지를 제어할 때까지 기다린다.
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

    // 온라인 새로고침으로 캐시 준비 완료
    await page.reload();
    await expect(page.locator('#mood-name')).toBeVisible();
    await page.locator('[data-preset="starry-night"]').click();
    await expect(page.locator('#axis-weight')).toHaveValue('40');

    // 오프라인으로 전환 후 새로고침
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#mood-name')).toBeVisible();
    await expect(page.locator('#mood-name')).not.toBeEmpty();
    await expect(page.locator('#axis-weight')).toHaveValue('40');
    await page.locator('#listen-btn').click();
    await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await engineState(page)).ctx).toBe('running');
    await page.locator('#listen-btn').click();
    await expect(page.locator('#listen-btn')).toHaveAttribute('aria-pressed', 'false');

    // 다른 화면도 오프라인에서 동작
    await page.locator('a[data-nav="list"]').click();
    await expect(page.locator('.list-view')).toBeVisible();
    await page.locator('a[data-nav="settings"]').click();
    await expect(page.locator('.settings-view')).toBeVisible();
    await context.setOffline(false);

    expect(external).toEqual([]);
  });

  test('키보드만으로 조작: 슬라이더·이름 고정·저장·공유 복사·스킵 링크', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApp(page);
    await expect(page.locator('#mood-name')).toBeVisible();

    // 스킵 링크: 첫 Tab → 본문 건너뛰기 → Enter로 본문 포커스
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#view')).toBeFocused();

    // 슬라이더 키보드 조작
    const energy = page.locator('#axis-energy');
    await energy.focus();
    await page.keyboard.press('Home');
    await expect(energy).toHaveValue('0');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('PageUp');
    await page.keyboard.press('ArrowLeft');
    const energyValue = Number(await energy.inputValue());
    expect(energyValue).toBeGreaterThan(0);
    await page.keyboard.press('End');
    await expect(energy).toHaveValue('100');
    await expect(energy).toHaveAttribute('aria-valuetext', '에너지 100, 활발함 쪽');

    // 이름 고정: Enter로 열고 입력 → 저장, Esc로 닫기
    const editBtn = page.locator('#name-edit-btn');
    await editBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#name-input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#name-editor')).toBeHidden();
    await expect(editBtn).toBeFocused();
    await page.keyboard.press('Enter');
    await page.locator('#name-input').fill('키보드 기분');
    await page.keyboard.press('Tab'); // 저장 버튼으로 이동
    await page.keyboard.press('Enter');
    await expect(page.locator('#mood-name')).toHaveText('키보드 기분');

    // 저장 버튼 Enter
    await page.locator('#save-btn').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.toast').last()).toContainText('기분을 저장했어요');
    expect(await savedItems(page)).toHaveLength(1);

    // 공유 복사 Enter
    await page.locator('#share-copy-btn').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.toast').last()).toContainText('공유 링크를 복사했어요');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('#m=1.');
  });

  test('320px 폭: 가로 넘침 없음·터치 영역 44px 이상·겹침 없음', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await openApp(page);
    await expect(page.locator('#mood-name')).toBeVisible();
    await page.waitForTimeout(400);

    const layout = await page.evaluate(() => {
      const doc = document.documentElement;
      const overflow = doc.scrollWidth - doc.clientWidth;
      const isVisible = (el: Element): boolean => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const style = getComputedStyle(el);
        return style.visibility !== 'hidden' && style.display !== 'none';
      };
      const controls = [
        ...document.querySelectorAll(
          'header button, header a, main button, main a, main input, footer button, footer a',
        ),
      ].filter((el) => {
        if (el.classList.contains('skip-link')) return false;
        if (!isVisible(el) || el.closest('.sr-only')) return false;
        const input = el as HTMLInputElement;
        return !['checkbox', 'radio', 'range'].includes(input.type ?? '');
      });
      const small = controls
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            id: (el as HTMLElement).id || el.className,
            w: Math.round(r.width),
            h: Math.round(r.height),
          };
        })
        .filter((item) => item.h < 43.5 || item.w < 43.5);
      const overlaps: string[] = [];
      for (let i = 0; i < controls.length; i += 1) {
        for (let j = i + 1; j < controls.length; j += 1) {
          const a = controls[i]!;
          const b = controls[j]!;
          if (a.contains(b) || b.contains(a)) continue;
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (ix > 1 && iy > 1) overlaps.push(`${a.id || a.className} × ${b.id || b.className}`);
        }
      }
      const order = ['.scene-card', '.mood-head', '.controls', '.actions'].map((sel) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return Math.round(r.top + window.scrollY);
      });
      return { overflow, small, overlaps, order };
    });

    expect(layout.overflow).toBeLessThanOrEqual(0);
    expect(layout.small).toEqual([]);
    expect(layout.overlaps).toEqual([]);
    // 모바일 순서: 장면 → 이름 → 슬라이더 → 버튼
    expect(layout.order).toEqual([...layout.order].sort((a, b) => a - b));
  });

  test('영상 미지원 브라우저에서는 15초 영상 버튼을 숨긴다', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
        value: undefined,
        configurable: true,
      });
    });
    await openApp(page, '#studio', '?e2e=1');
    await expect(page.locator('#mood-name')).toBeVisible();
    await expect(page.locator('#video-btn')).toBeHidden();
    await expect(page.locator('#card-btn')).toBeVisible();
    await expect(page.locator('#wav-btn')).toBeVisible();
  });

  test('기분 달력: 저장한 기분이 색 타일로 보이고 소리로 들을 수 있다', async ({ page }) => {
    await page.addInitScript(() => {
      try {
        const now = new Date();
        const first = new Date(now.getFullYear(), now.getMonth(), 1, 10).getTime();
        const last = new Date(now.getFullYear(), now.getMonth() + 1, 0, 10).getTime();
        localStorage.setItem(
          'mood-synth:v1:saved',
          JSON.stringify([
            {
              id: 'first',
              createdAt: first,
              recipe: { energy: 30, temperature: 30, brightness: 28, weight: 72, seed: 5 },
              name: '축축한 골목',
              note: '달력에 안 보이는 메모',
            },
            {
              id: 'last',
              createdAt: last,
              recipe: { energy: 62, temperature: 78, brightness: 82, weight: 30, seed: 6 },
              name: '나른한 오후',
              note: '',
            },
          ]),
        );
      } catch {
        // about:blank 등 저장소에 접근할 수 없는 문서는 건너뛴다.
      }
    });
    await openApp(page, '#calendar', '?e2e=1');
    await expect(page.locator('.cal-grid')).toBeVisible();
    const tiles = page.locator('.cal-day.has-mood');
    await expect(tiles).toHaveCount(2);
    // 메모는 달력에 표시하지 않는다.
    expect(await page.locator('.cal-panel').textContent()).not.toContain('달력에 안 보이는 메모');
    // 기본 선택은 이 달의 가장 최근 날짜(말일)의 기분
    await expect(page.locator('.cal-detail-name')).toHaveText('나른한 오후');
    await tiles.first().click();
    await expect(page.locator('.cal-detail-name')).toHaveText('축축한 골목');
    await page.locator('#cal-listen-btn').click();
    await expect(page.locator('#cal-listen-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#cal-listen-btn')).toContainText('소리 끄기');
    await page.locator('#cal-listen-btn').click();
    await expect(page.locator('#cal-listen-btn')).toHaveAttribute('aria-pressed', 'false');
    // 스튜디오에서 열기
    await page.locator('.cal-detail-actions .btn-secondary').click();
    await expect(page.locator('#mood-name')).toHaveText('축축한 골목');
    await expect(page.locator('#axis-weight')).toHaveValue('72');
  });
});

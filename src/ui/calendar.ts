import type { ViewContext } from '../app/context';
import { moodName } from '../domain/name';
import type { SavedMood } from '../domain/types';
import { readSaved } from '../storage/local';
import { sceneGradient, weatherLabel, weatherOf } from '../visual/palette';
import { announce, clear, dateKey, el, fmtDateFull, iconSpan, toast } from './dom';

interface DayEntry {
  key: string;
  moods: SavedMood[];
  latest: SavedMood;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * 기분 달력: 날짜별 저장 기분 1개를 색 타일로 보여 준다.
 * 색·이름·재생만 제공하고 점수나 평가는 없다.
 */
export function renderCalendarView(root: HTMLElement, ctx: ViewContext): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;

  const today = new Date();
  let year = today.getFullYear();
  let month = today.getMonth();
  let selectedKey: string | null = null;
  let dayMap = new Map<string, DayEntry>();
  let detailListenBtn: HTMLButtonElement | null = null;
  let detailListenLabel: HTMLElement | null = null;

  const monthLabel = el('h2', { class: 'cal-month', attrs: { 'aria-live': 'polite' } });
  const prevBtn = el('button', { class: 'cal-nav-btn', attrs: { type: 'button', 'aria-label': '이전 달' } }, '‹');
  const nextBtn = el('button', { class: 'cal-nav-btn', attrs: { type: 'button', 'aria-label': '다음 달' } }, '›');
  const todayBtn = el('button', { class: 'btn btn-soft btn-small', attrs: { type: 'button' }, text: '오늘' });
  const grid = el('div', { class: 'cal-grid', attrs: { role: 'group', 'aria-label': '날짜별 기분' } });
  const detailHost = el('div', { class: 'cal-detail-host' });
  const emptyHint = el('p', { class: 'field-hint cal-empty-hint', text: '이 달에 저장한 기분이 없어요. 스튜디오에서 기분을 저장하면 여기에 색 타일이 쌓여요.' });

  const view = el(
    'section',
    { class: 'view calendar-view' },
    el(
      'div',
      { class: 'view-head' },
      el('button', { class: 'btn btn-ghost back-btn', attrs: { type: 'button' }, on: { click: () => ctx.navigate('#studio') } }, iconSpan('arrow-left', 18), el('span', { text: '스튜디오' })),
      el('h1', { class: 'view-title', text: '기분 달력' }),
      el(
        'nav',
        { class: 'head-links', attrs: { 'aria-label': '다른 보기' } },
        el('a', { class: 'subnav-link', attrs: { href: '#list' } }, iconSpan('list', 16), el('span', { text: '저장한 기분' })),
        el('a', { class: 'subnav-link', attrs: { href: '#received' } }, iconSpan('heart', 16), el('span', { text: '받은 기분' })),
      ),
    ),
    el('p', { class: 'view-lead', text: '날짜마다 그날 저장한 기분을 색 타일로 보여 줘요. 점수나 평가는 없어요.' }),
    el(
      'section',
      { class: 'panel cal-panel', attrs: { 'aria-label': '월간 기분 달력' } },
      el('div', { class: 'cal-toolbar' }, prevBtn, monthLabel, nextBtn, todayBtn),
      el(
        'div',
        { class: 'cal-weekdays', attrs: { 'aria-hidden': 'true' } },
        WEEKDAYS.map((day, i) => el('span', { class: i === 0 ? 'is-sun' : i === 6 ? 'is-sat' : '', text: day })),
      ),
      grid,
    ),
    detailHost,
    emptyHint,
  );
  root.replaceChildren(view);

  const monthPrefix = (): string => `${year}-${pad2(month + 1)}-`;

  const loadDays = (): void => {
    dayMap = new Map();
    const sorted = readSaved().sort((a, b) => a.createdAt - b.createdAt);
    for (const mood of sorted) {
      const key = dateKey(mood.createdAt);
      const existing = dayMap.get(key);
      if (existing) {
        existing.moods.push(mood);
        existing.latest = mood;
      } else {
        dayMap.set(key, { key, moods: [mood], latest: mood });
      }
    }
  };

  const pickSelection = (): void => {
    const todayKey = dateKey(Date.now());
    if (todayKey.startsWith(monthPrefix()) && dayMap.has(todayKey)) {
      selectedKey = todayKey;
      return;
    }
    const keys = [...dayMap.keys()].filter((key) => key.startsWith(monthPrefix())).sort();
    selectedKey = keys.length > 0 ? keys[keys.length - 1]! : null;
  };

  const stopPreview = (): void => {
    if (store.state.playing) {
      engine.stop();
      store.setPlaying(false);
    }
  };

  const syncPreviewButton = (): void => {
    if (!detailListenBtn || !detailListenLabel) return;
    const playing = store.state.playing;
    detailListenBtn.setAttribute('aria-pressed', String(playing));
    detailListenBtn.classList.toggle('is-playing', playing);
    detailListenBtn.classList.toggle('btn-pulse', !playing);
    detailListenLabel.textContent = playing ? '소리 끄기' : '소리로 듣기';
    const iconHost = detailListenBtn.querySelector('.listen-icon');
    if (iconHost) iconHost.replaceChildren(iconSpan(playing ? 'stop' : 'play', 18));
  };

  const togglePreview = async (mood: SavedMood): Promise<void> => {
    if (store.state.playing) {
      stopPreview();
      return;
    }
    if (!engine.isSupported()) {
      toast('이 브라우저에서는 소리를 낼 수 없어요. 색과 이름은 그대로 볼 수 있어요.');
      return;
    }
    try {
      engine.setRecipe(mood.recipe);
      await engine.start();
      if (engine.isPlaying) {
        store.setPlaying(true);
        announce(`‘${mood.name}’ 소리를 들려드려요.`);
      } else {
        throw new Error('start failed');
      }
    } catch {
      engine.stop();
      store.setPlaying(false);
      toast('소리를 시작하지 못했어요. 다시 한 번 눌러 주세요.');
    }
  };

  const openMood = (mood: SavedMood): void => {
    stopPreview();
    const auto = moodName(mood.recipe);
    const locked = mood.name !== auto && mood.name.length > 0;
    store.loadMood({ recipe: mood.recipe, name: mood.name, note: mood.note, nameLocked: locked });
    ctx.navigate('#studio');
  };

  const renderDetail = (): void => {
    clear(detailHost);
    detailListenBtn = null;
    detailListenLabel = null;
    const entry = selectedKey ? dayMap.get(selectedKey) : undefined;
    if (!entry) return;
    const mood = entry.latest;
    const thumb = el('div', { class: 'cal-detail-thumb', attrs: { 'aria-hidden': 'true' } });
    thumb.style.setProperty('background', sceneGradient(mood.recipe));

    const iconHost = el('span', { class: 'listen-icon', attrs: { 'aria-hidden': 'true' } });
    detailListenLabel = el('span', { text: '소리로 듣기' });
    const listenBtn = el(
      'button',
      { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'cal-listen-btn', 'aria-pressed': 'false' } },
      iconHost,
      detailListenLabel,
    );
    const openBtn = el('button', { class: 'btn btn-secondary', attrs: { type: 'button' } }, iconSpan('refresh', 16), el('span', { text: '스튜디오에서 열기' }));
    const closeBtn = el('button', { class: 'btn btn-ghost', attrs: { type: 'button' } }, iconSpan('x', 16), el('span', { text: '닫기' }));
    detailListenBtn = listenBtn;

    listenBtn.addEventListener('click', () => void togglePreview(mood));
    openBtn.addEventListener('click', () => openMood(mood));
    closeBtn.addEventListener('click', () => {
      stopPreview();
      selectedKey = null;
      renderAll();
      announce('선택을 닫았어요.');
    });

    detailHost.appendChild(
      el(
        'section',
        { class: 'panel cal-detail', attrs: { 'aria-label': '선택한 날의 기분' } },
        thumb,
        el(
          'div',
          { class: 'cal-detail-info' },
          el('p', { class: 'eyebrow eyebrow-muted', text: `${fmtDateFull(mood.createdAt)} · ${weatherLabel(weatherOf(mood.recipe))}` }),
          el('h3', { class: 'cal-detail-name', text: mood.name }),
          el('p', {
            class: 'cal-detail-meta',
            text: `에너지 ${mood.recipe.energy} · 온도 ${mood.recipe.temperature} · 밝기 ${mood.recipe.brightness} · 무게 ${mood.recipe.weight}`,
          }),
          entry.moods.length > 1
            ? el('p', { class: 'field-hint', text: `이 날 저장한 기분 ${entry.moods.length}개 중 가장 최근 기분을 보여 줘요.` })
            : null,
        ),
        el('div', { class: 'cal-detail-actions' }, listenBtn, openBtn, closeBtn),
      ),
    );
    syncPreviewButton();
  };

  const renderGrid = (): void => {
    clear(grid);
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    const todayKey = dateKey(Date.now());

    for (let i = 0; i < totalCells; i += 1) {
      const dayNum = i - firstWeekday + 1;
      if (dayNum < 1 || dayNum > daysInMonth) {
        grid.appendChild(el('div', { class: 'cal-day is-empty', attrs: { 'aria-hidden': 'true' } }));
        continue;
      }
      const key = `${year}-${pad2(month + 1)}-${pad2(dayNum)}`;
      const entry = dayMap.get(key);
      const isToday = key === todayKey;
      if (entry) {
        const btn = el(
          'button',
          {
            class: `cal-day has-mood${isToday ? ' is-today' : ''}`,
            attrs: {
              type: 'button',
              'aria-pressed': String(selectedKey === key),
              'aria-label': `${month + 1}월 ${dayNum}일, ${entry.latest.name}${entry.moods.length > 1 ? ` 외 ${entry.moods.length - 1}개` : ''}`,
            },
            dataset: { date: key },
          },
          el('span', { class: 'cal-day-num', attrs: { 'aria-hidden': 'true' }, text: String(dayNum) }),
          el('span', { class: 'cal-mood-name', attrs: { 'aria-hidden': 'true' }, text: entry.latest.name }),
        );
        btn.style.setProperty('background', sceneGradient(entry.latest.recipe));
        grid.appendChild(btn);
      } else {
        grid.appendChild(
          el('div', { class: `cal-day${isToday ? ' is-today' : ''}` }, el('span', { class: 'cal-day-num', text: String(dayNum) })),
        );
      }
    }
  };

  const renderAll = (): void => {
    monthLabel.textContent = `${year}년 ${month + 1}월`;
    renderGrid();
    renderDetail();
    emptyHint.hidden = [...dayMap.keys()].some((key) => key.startsWith(monthPrefix()));
  };

  const shiftMonth = (delta: number): void => {
    stopPreview();
    const d = new Date(year, month + delta, 1);
    year = d.getFullYear();
    month = d.getMonth();
    pickSelection();
    renderAll();
  };

  prevBtn.addEventListener('click', () => shiftMonth(-1), { signal });
  nextBtn.addEventListener('click', () => shiftMonth(1), { signal });
  todayBtn.addEventListener('click', () => {
    stopPreview();
    const now = new Date();
    year = now.getFullYear();
    month = now.getMonth();
    pickSelection();
    renderAll();
  }, { signal });

  grid.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>('.cal-day.has-mood');
    if (!btn) return;
    const key = btn.dataset.date;
    if (!key || key === selectedKey) return;
    stopPreview();
    selectedKey = key;
    renderAll();
    grid.querySelector<HTMLElement>(`[data-date="${key}"]`)?.focus();
  }, { signal });

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.playing !== prev.playing) syncPreviewButton();
  });

  loadDays();
  pickSelection();
  renderAll();

  return () => {
    ac.abort();
    unsubscribe();
  };
}

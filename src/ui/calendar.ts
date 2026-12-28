import type { ViewContext } from '../app/context';
import { moodName } from '../domain/name';
import type { SavedMood } from '../domain/types';
import { formatFullDate, formatMonthDay, formatMonthLabel, weekdayShortNames } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { axisInlineSummary } from '../i18n/labels';
import { readSaved } from '../storage/local';
import { sceneGradient, weatherLabel, weatherOf } from '../visual/palette';
import { announce, clear, dateKey, el, iconSpan, toast } from './dom';

interface DayEntry {
  key: string;
  moods: SavedMood[];
  latest: SavedMood;
}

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
  const locale = getLocale();

  const today = new Date();
  let year = today.getFullYear();
  let month = today.getMonth();
  let selectedKey: string | null = null;
  let dayMap = new Map<string, DayEntry>();
  let detailListenBtn: HTMLButtonElement | null = null;
  let detailListenLabel: HTMLElement | null = null;

  const monthLabel = el('h2', { class: 'cal-month', attrs: { 'aria-live': 'polite' } });
  const prevBtn = el(
    'button',
    { class: 'cal-nav-btn', attrs: { type: 'button', 'aria-label': t('calendar.prevMonth') } },
    '‹',
  );
  const nextBtn = el(
    'button',
    { class: 'cal-nav-btn', attrs: { type: 'button', 'aria-label': t('calendar.nextMonth') } },
    '›',
  );
  const todayBtn = el('button', {
    class: 'btn btn-soft btn-small',
    attrs: { type: 'button' },
    text: t('calendar.today'),
  });
  const printBtn = el(
    'button',
    { class: 'btn btn-ghost btn-small', attrs: { type: 'button', id: 'calendar-print-btn' } },
    iconSpan('print', 16),
    el('span', { text: t('calendar.print') }),
  );
  printBtn.addEventListener('click', () => {
    document.body.classList.add('printing-calendar');
    const cleanup = (): void => {
      document.body.classList.remove('printing-calendar');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    try {
      window.print();
    } catch {
      // ignore
    }
    window.setTimeout(cleanup, 1500);
  });
  const grid = el('div', {
    class: 'cal-grid',
    attrs: { role: 'group', 'aria-label': t('calendar.groupLabel') },
  });
  const detailHost = el('div', { class: 'cal-detail-host' });
  const emptyHint = el('p', { class: 'field-hint cal-empty-hint', text: t('calendar.emptyHint') });

  const view = el(
    'section',
    { class: 'view calendar-view' },
    el(
      'div',
      { class: 'view-head' },
      el(
        'button',
        {
          class: 'btn btn-ghost back-btn',
          attrs: { type: 'button' },
          on: { click: () => ctx.navigate('#studio') },
        },
        iconSpan('arrow-left', 18),
        el('span', { text: t('common.back') }),
      ),
      el('h1', { class: 'view-title', text: t('calendar.title') }),
      el(
        'nav',
        { class: 'head-links', attrs: { 'aria-label': t('list.subnavLabel') } },
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#list' } },
          iconSpan('list', 16),
          el('span', { text: t('list.title') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#received' } },
          iconSpan('heart', 16),
          el('span', { text: t('list.subReceived') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#map' } },
          iconSpan('sparkle', 16),
          el('span', { text: t('map.title') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#journey' } },
          iconSpan('radio', 16),
          el('span', { text: t('journey.title') }),
        ),
      ),
    ),
    el('p', { class: 'view-lead', text: t('calendar.lead') }),
    el(
      'section',
      { class: 'panel cal-panel', attrs: { 'aria-label': t('calendar.panelLabel') } },
      el('div', { class: 'cal-toolbar' }, prevBtn, monthLabel, nextBtn, todayBtn, printBtn),
      el(
        'div',
        { class: 'cal-weekdays', attrs: { 'aria-hidden': 'true' } },
        weekdayShortNames(locale).map((day, i) =>
          el('span', { class: i === 0 ? 'is-sun' : i === 6 ? 'is-sat' : '', text: day }),
        ),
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
    detailListenLabel.textContent = playing ? t('studio.listenOff') : t('calendar.listen');
    const iconHost = detailListenBtn.querySelector('.listen-icon');
    if (iconHost) iconHost.replaceChildren(iconSpan(playing ? 'stop' : 'play', 18));
  };

  const togglePreview = async (mood: SavedMood): Promise<void> => {
    if (store.state.playing) {
      stopPreview();
      return;
    }
    if (!engine.isSupported()) {
      toast(t('studio.audioUnsupported'));
      return;
    }
    try {
      engine.setRecipe(mood.recipe);
      await engine.start();
      if (engine.isPlaying) {
        store.setPlaying(true);
        announce(t('calendar.listenStarted', { name: mood.name }));
      } else {
        throw new Error('start failed');
      }
    } catch {
      engine.stop();
      store.setPlaying(false);
      toast(t('calendar.listenFailed'));
    }
  };

  const openMood = (mood: SavedMood): void => {
    stopPreview();
    const auto = moodName(mood.recipe, locale);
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
    detailListenLabel = el('span', { text: t('calendar.listen') });
    const listenBtn = el(
      'button',
      {
        class: 'btn btn-primary btn-pulse',
        attrs: { type: 'button', id: 'cal-listen-btn', 'aria-pressed': 'false' },
      },
      iconHost,
      detailListenLabel,
    );
    const openBtn = el(
      'button',
      { class: 'btn btn-secondary', attrs: { type: 'button' } },
      iconSpan('refresh', 16),
      el('span', { text: t('calendar.openStudio') }),
    );
    const closeBtn = el(
      'button',
      { class: 'btn btn-ghost', attrs: { type: 'button' } },
      iconSpan('x', 16),
      el('span', { text: t('common.close') }),
    );
    detailListenBtn = listenBtn;

    listenBtn.addEventListener('click', () => void togglePreview(mood));
    openBtn.addEventListener('click', () => openMood(mood));
    closeBtn.addEventListener('click', () => {
      stopPreview();
      selectedKey = null;
      renderAll();
      announce(t('calendar.closedAnnounce'));
    });

    detailHost.appendChild(
      el(
        'section',
        { class: 'panel cal-detail', attrs: { 'aria-label': t('calendar.detailLabel') } },
        thumb,
        el(
          'div',
          { class: 'cal-detail-info' },
          el('p', {
            class: 'eyebrow eyebrow-muted',
            text: `${formatFullDate(locale, mood.createdAt)} · ${weatherLabel(weatherOf(mood.recipe), locale)}`,
          }),
          el('h3', { class: 'cal-detail-name', text: mood.name }),
          el('p', { class: 'cal-detail-meta', text: axisInlineSummary(mood.recipe) }),
          entry.moods.length > 1
            ? el('p', { class: 'field-hint', text: t('calendar.manyHint', { count: entry.moods.length }) })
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
        const dateLabel = formatMonthDay(locale, month, dayNum);
        const more = entry.moods.length > 1 ? t('calendar.more', { count: entry.moods.length - 1 }) : '';
        const btn = el(
          'button',
          {
            class: `cal-day has-mood${isToday ? ' is-today' : ''}`,
            attrs: { type: 'button', 'aria-pressed': String(selectedKey === key) },
            dataset: { date: key },
          },
          el('span', { class: 'cal-day-num', text: String(dayNum) }),
          el('span', { class: 'cal-mood-name', text: entry.latest.name }),
          el('span', { class: 'sr-only', text: `, ${dateLabel}, ${entry.latest.name}${more}` }),
        );
        btn.style.setProperty('background', sceneGradient(entry.latest.recipe));
        grid.appendChild(btn);
      } else {
        grid.appendChild(
          el(
            'div',
            { class: `cal-day${isToday ? ' is-today' : ''}` },
            el('span', { class: 'cal-day-num', text: String(dayNum) }),
          ),
        );
      }
    }
  };

  const renderAll = (): void => {
    monthLabel.textContent = formatMonthLabel(locale, year, month);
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
  todayBtn.addEventListener(
    'click',
    () => {
      stopPreview();
      const now = new Date();
      year = now.getFullYear();
      month = now.getMonth();
      pickSelection();
      renderAll();
    },
    { signal },
  );

  grid.addEventListener(
    'click',
    (event) => {
      const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>('.cal-day.has-mood');
      if (!btn) return;
      const key = btn.dataset.date;
      if (!key || key === selectedKey) return;
      stopPreview();
      selectedKey = key;
      renderAll();
      grid.querySelector<HTMLElement>(`[data-date="${key}"]`)?.focus();
    },
    { signal },
  );

  window.addEventListener(
    'mood-synth:media-play',
    () => {
      const entry = selectedKey ? dayMap.get(selectedKey) : undefined;
      if (entry) void togglePreview(entry.latest);
    },
    { signal },
  );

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

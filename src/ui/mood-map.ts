import type { ViewContext } from '../app/context';
import { moodName } from '../domain/name';
import type { AxisKey, SavedMood } from '../domain/types';
import { formatShortDate } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { axisHigh, axisInlineSummary, axisLabel, axisLow } from '../i18n/labels';
import { readSaved } from '../storage/local';
import { sceneGradient } from '../visual/palette';
import { el, iconSpan } from './dom';
import { moodThumb } from './thumb';

const AXIS_KEYS: readonly AxisKey[] = ['energy', 'temperature', 'brightness', 'weight'];

function axisValueLabel(axis: AxisKey, value: number): string {
  return `${axisLabel(axis)} ${value}, ${value < 34 ? axisLow(axis) : value > 66 ? axisHigh(axis) : t('axis.middle')}`;
}

/** 기분 지도: 저장한 기분을 2D 평면에 점으로 펼쳐 보고, 골라서 스튜디오로 연다. */
export function renderMoodMapView(root: HTMLElement, ctx: ViewContext): () => void {
  const ac = new AbortController();
  const locale = getLocale();
  const theme = ctx.store.state.settings.sceneTheme;
  const moods: SavedMood[] = readSaved().sort((a, b) => a.createdAt - b.createdAt);
  let xAxis: AxisKey = 'temperature';
  let yAxis: AxisKey = 'brightness';
  let selectedId: string | null = moods.length > 0 ? moods[moods.length - 1]!.id : null;

  const plot = el('div', {
    class: 'mood-map-plot panel',
    attrs: { role: 'group', 'aria-label': t('map.plotLabel') },
  });
  const detailHost = el('div', { class: 'map-detail' });
  const emptyHost = el('div', { class: 'map-empty' });
  const contentHost = el('div', { class: 'map-content' });

  const makeAxisSelect = (id: string, value: AxisKey, label: string): HTMLSelectElement => {
    const select = el(
      'select',
      { class: 'text-input', attrs: { id, 'aria-label': label } },
      AXIS_KEYS.map((key) => el('option', { attrs: { value: key }, text: axisLabel(key) })),
    );
    select.value = value;
    return select;
  };
  const xSelect = makeAxisSelect('map-axis-x', xAxis, t('map.xAxis'));
  const ySelect = makeAxisSelect('map-axis-y', yAxis, t('map.yAxis'));

  const renderDetail = (): void => {
    detailHost.replaceChildren();
    const mood = moods.find((m) => m.id === selectedId);
    if (!mood) return;
    const openBtn = el(
      'button',
      { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'map-open-btn' } },
      iconSpan('refresh', 16),
      el('span', { text: t('map.openStudio') }),
    );
    openBtn.addEventListener('click', () => {
      const auto = moodName(mood.recipe, locale);
      ctx.store.loadMood({
        recipe: mood.recipe,
        name: mood.name,
        note: mood.note,
        nameLocked: mood.name !== auto && mood.name.length > 0,
      });
      ctx.navigate('#studio');
    });
    detailHost.appendChild(
      el(
        'div',
        { class: 'map-detail-card panel' },
        moodThumb(mood.recipe, 'mood-thumb map-thumb', theme),
        el(
          'div',
          { class: 'map-detail-info' },
          el('p', { class: 'eyebrow eyebrow-muted', text: formatShortDate(locale, mood.createdAt) }),
          el('h3', { class: 'map-detail-name', text: mood.name }),
          mood.note ? el('p', { class: 'map-detail-note', text: mood.note }) : null,
          el('p', { class: 'field-hint', text: axisInlineSummary(mood.recipe) }),
          el('div', { class: 'map-detail-actions' }, openBtn),
        ),
      ),
    );
  };

  const renderPlot = (): void => {
    plot.replaceChildren();
    if (moods.length === 0) return;
    // 축 라벨(낮음↔높음)
    plot.append(
      el('span', { class: 'map-axis-title map-axis-title-x', text: axisLabel(xAxis) }),
      el('span', { class: 'map-axis-title map-axis-title-y', text: axisLabel(yAxis) }),
      el('span', { class: 'map-axis-end map-axis-x-low', text: axisLow(xAxis) }),
      el('span', { class: 'map-axis-end map-axis-x-high', text: axisHigh(xAxis) }),
      el('span', { class: 'map-axis-end map-axis-y-low', text: axisLow(yAxis) }),
      el('span', { class: 'map-axis-end map-axis-y-high', text: axisHigh(yAxis) }),
    );
    // 격자선
    for (const pos of [25, 50, 75]) {
      const vLine = el('span', { class: 'map-grid-line map-grid-v', attrs: { 'aria-hidden': 'true' } });
      vLine.style.left = `${pos}%`;
      const hLine = el('span', { class: 'map-grid-line map-grid-h', attrs: { 'aria-hidden': 'true' } });
      hLine.style.bottom = `${pos}%`;
      plot.append(vLine, hLine);
    }
    // 점(약간의 겹침을 피하려고 저장 순서대로 미세 오프셋을 준다)
    const seen = new Map<string, number>();
    for (const mood of moods) {
      const xv = mood.recipe[xAxis];
      const yv = mood.recipe[yAxis];
      const key = `${xv}:${yv}`;
      const count = seen.get(key) ?? 0;
      seen.set(key, count + 1);
      const offset = count * 5;
      const btn = el('button', {
        class: 'map-point',
        attrs: {
          type: 'button',
          'aria-pressed': String(mood.id === selectedId),
          'aria-label': `${mood.name}, ${axisValueLabel(xAxis, xv)}, ${axisValueLabel(yAxis, yv)}`,
          title: mood.name,
        },
        dataset: { id: mood.id },
      });
      btn.style.left = `calc(${xv}% + ${offset}px)`;
      btn.style.bottom = `calc(${yv}% - ${offset}px)`;
      btn.style.background = sceneGradient(mood.recipe);
      btn.addEventListener('click', () => {
        selectedId = mood.id;
        for (const node of Array.from(plot.querySelectorAll<HTMLButtonElement>('.map-point'))) {
          node.setAttribute('aria-pressed', String(node.dataset.id === selectedId));
        }
        renderDetail();
      });
      plot.appendChild(btn);
    }
  };

  const renderAll = (): void => {
    if (moods.length === 0) {
      contentHost.hidden = true;
      emptyHost.hidden = false;
      return;
    }
    contentHost.hidden = false;
    emptyHost.hidden = true;
    renderPlot();
    renderDetail();
  };

  emptyHost.append(
    el(
      'div',
      { class: 'empty-state panel' },
      el('div', { class: 'empty-icon', attrs: { 'aria-hidden': 'true' } }, iconSpan('sparkle', 30)),
      el('h2', { text: t('map.emptyTitle') }),
      el('p', { text: t('map.emptyBody') }),
      el(
        'button',
        {
          class: 'btn btn-primary btn-pulse',
          attrs: { type: 'button' },
          on: { click: () => ctx.navigate('#studio') },
        },
        el('span', { text: t('map.emptyCta') }),
      ),
    ),
  );

  xSelect.addEventListener('change', () => {
    xAxis = xSelect.value as AxisKey;
    renderAll();
    if (selectedId) renderDetail();
  });
  ySelect.addEventListener('change', () => {
    yAxis = ySelect.value as AxisKey;
    renderAll();
  });

  contentHost.append(
    el(
      'div',
      { class: 'map-toolbar panel' },
      el('label', { attrs: { for: 'map-axis-x' }, text: t('map.xAxis') }),
      xSelect,
      el('label', { attrs: { for: 'map-axis-y' }, text: t('map.yAxis') }),
      ySelect,
      el('p', { class: 'field-hint map-hint', text: t('map.hint') }),
    ),
    el('div', { class: 'map-layout' }, plot, detailHost),
  );

  const view = el(
    'section',
    { class: 'view map-view' },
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
      el('h1', { class: 'view-title', text: t('map.title') }),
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
          { class: 'subnav-link', attrs: { href: '#calendar' } },
          iconSpan('calendar', 16),
          el('span', { text: t('calendar.title') }),
        ),
        el(
          'a',
          { class: 'subnav-link', attrs: { href: '#journey' } },
          iconSpan('radio', 16),
          el('span', { text: t('journey.title') }),
        ),
      ),
    ),
    el('p', { class: 'view-lead', text: t('map.lead') }),
    emptyHost,
    contentHost,
  );
  root.replaceChildren(view);
  renderAll();

  return () => {
    ac.abort();
  };
}

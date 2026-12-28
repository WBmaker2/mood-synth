import type { ViewContext } from '../app/context';
import { moodName } from '../domain/name';
import type { SavedMood } from '../domain/types';
import { formatFullDate, formatShortDate } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { clearSaved, readSaved, writeSaved } from '../storage/local';
import { weatherLabel, weatherOf } from '../visual/palette';
import { clear, el, iconSpan, toast } from './dom';
import { confirmDialog } from './modal';
import { moodThumb } from './thumb';

type SortMode = 'new' | 'old' | 'name';

/** 저장한 기분 목록: 검색·정렬, 열기, 삭제(2차 확인·실행 취소), 전체 삭제, 다른 보기 링크. */
export function renderListView(root: HTMLElement, ctx: ViewContext): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();
  let query = '';
  let sortMode: SortMode = 'new';

  const titleCount = el('span', { class: 'view-count' });
  const content = el('div', { class: 'list-content' });

  const searchInput = el('input', {
    class: 'text-input list-search',
    attrs: {
      id: 'list-search',
      type: 'search',
      autocomplete: 'off',
      placeholder: t('list.search'),
      'aria-label': t('list.searchLabel'),
    },
  });
  const sortSelect = el(
    'select',
    { class: 'text-input list-sort', attrs: { id: 'list-sort', 'aria-label': t('list.sortLabel') } },
    el('option', { attrs: { value: 'new' }, text: t('list.sortNew') }),
    el('option', { attrs: { value: 'old' }, text: t('list.sortOld') }),
    el('option', { attrs: { value: 'name' }, text: t('list.sortName') }),
  );
  const mixBtn = el(
    'button',
    { class: 'subnav-link subnav-button', attrs: { type: 'button', id: 'list-mix-btn' } },
    iconSpan('sparkle', 16),
    el('span', { text: t('mix.button') }),
  );

  const section = el(
    'section',
    { class: 'view list-view' },
    el(
      'div',
      { class: 'view-head' },
      el(
        'button',
        { class: 'btn btn-ghost back-btn', attrs: { type: 'button' } },
        iconSpan('arrow-left', 18),
        el('span', { text: t('common.back') }),
      ),
      el('h1', { class: 'view-title' }, `${t('list.title')} `, titleCount),
    ),
    el(
      'nav',
      { class: 'subnav', attrs: { 'aria-label': t('list.subnavLabel') } },
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#calendar' } },
        iconSpan('calendar', 16),
        el('span', { text: t('list.subCalendar') }),
      ),
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#received' } },
        iconSpan('heart', 16),
        el('span', { text: t('list.subReceived') }),
      ),
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#radio' } },
        iconSpan('radio', 16),
        el('span', { text: t('list.subRadio') }),
      ),
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#classroom' } },
        iconSpan('grid', 16),
        el('span', { text: t('list.subClassroom') }),
      ),
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#teacher' } },
        iconSpan('book', 16),
        el('span', { text: t('list.subTeacher') }),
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
      mixBtn,
    ),
    el('div', { class: 'list-toolbar' }, searchInput, sortSelect),
    content,
  );
  root.replaceChildren(section);

  const visibleMoods = (all: SavedMood[]): SavedMood[] => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? all.filter((m) => m.name.toLowerCase().includes(q) || m.note.toLowerCase().includes(q))
      : all;
    const sorted = [...filtered];
    if (sortMode === 'old') sorted.sort((a, b) => a.createdAt - b.createdAt);
    else if (sortMode === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name, locale));
    else sorted.sort((a, b) => b.createdAt - a.createdAt);
    return sorted;
  };

  const renderTile = (mood: SavedMood): HTMLElement => {
    const iso = new Date(mood.createdAt).toISOString().slice(0, 10);
    return el(
      'article',
      { class: 'mood-tile panel', dataset: { id: mood.id } },
      el(
        'div',
        { class: 'mood-thumb-wrap' },
        moodThumb(mood.recipe, 'mood-thumb', ctx.store.state.settings.sceneTheme),
        el('span', {
          class: 'mood-chip',
          attrs: { 'aria-hidden': 'true' },
          text: weatherLabel(weatherOf(mood.recipe), locale),
        }),
      ),
      el(
        'div',
        { class: 'mood-tile-body' },
        el(
          'div',
          { class: 'mood-tile-head' },
          el('h2', { class: 'mood-tile-name', text: mood.name }),
          el('time', {
            class: 'mood-tile-date',
            attrs: { datetime: iso, title: formatFullDate(locale, mood.createdAt) },
            text: formatShortDate(locale, mood.createdAt),
          }),
        ),
        mood.note ? el('p', { class: 'mood-tile-note', text: mood.note }) : null,
        el(
          'div',
          { class: 'mood-tile-actions' },
          el(
            'button',
            {
              class: 'btn btn-secondary btn-small',
              attrs: { type: 'button', 'aria-label': t('list.openLabel', { name: mood.name }) },
              dataset: { action: 'open', id: mood.id },
            },
            iconSpan('play', 15),
            el('span', { text: t('list.open') }),
          ),
          el(
            'button',
            {
              class: 'btn btn-ghost btn-small',
              attrs: { type: 'button', 'aria-label': t('list.deleteLabel', { name: mood.name }) },
              dataset: { action: 'delete', id: mood.id },
            },
            iconSpan('trash', 15),
            el('span', { text: t('common.delete') }),
          ),
        ),
      ),
    );
  };

  const refresh = (): void => {
    const all = readSaved();
    const moods = visibleMoods(all);
    titleCount.textContent = t('list.count', { count: all.length });
    clear(content);

    if (all.length === 0) {
      content.appendChild(
        el(
          'div',
          { class: 'empty-state panel' },
          el('div', { class: 'empty-icon', attrs: { 'aria-hidden': 'true' } }, iconSpan('heart', 30)),
          el('h2', { text: t('list.emptyTitle') }),
          el('p', { text: t('list.emptyBody') }),
          el(
            'button',
            {
              class: 'btn btn-primary btn-pulse',
              attrs: { type: 'button' },
              on: { click: () => ctx.navigate('#studio') },
            },
            el('span', { text: t('list.emptyCta') }),
          ),
        ),
      );
      return;
    }

    if (moods.length === 0) {
      content.appendChild(
        el('div', { class: 'empty-state panel no-results' }, el('p', { text: t('list.noResults') })),
      );
      return;
    }

    const grid = el('div', { class: 'mood-grid' }, moods.map(renderTile));
    content.appendChild(grid);
    content.appendChild(
      el(
        'div',
        { class: 'list-footer' },
        el(
          'button',
          { class: 'btn btn-danger btn-small', attrs: { type: 'button' }, dataset: { action: 'clear-all' } },
          iconSpan('trash', 15),
          el('span', { text: t('list.clearAll', { count: all.length }) }),
        ),
      ),
    );
  };

  const openMood = (id: string): void => {
    const mood = readSaved().find((m) => m.id === id);
    if (!mood) {
      refresh();
      return;
    }
    const auto = moodName(mood.recipe, locale);
    const locked = mood.name !== auto && mood.name.length > 0;
    ctx.store.loadMood({ recipe: mood.recipe, name: mood.name, note: mood.note, nameLocked: locked });
    ctx.navigate('#studio');
  };

  const deleteMood = async (id: string): Promise<void> => {
    const snapshot = readSaved();
    const mood = snapshot.find((m) => m.id === id);
    if (!mood) return;
    const ok = await confirmDialog({
      title: t('list.deleteTitle'),
      message: t('list.deleteBody', { name: mood.name }),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      danger: true,
    });
    if (!ok) return;
    writeSaved(snapshot.filter((m) => m.id !== id));
    refresh();
    toast(t('save.undoDelete', { name: mood.name }), {
      actionLabel: t('common.undo'),
      onAction: () => {
        writeSaved(snapshot);
        refresh();
        toast(t('list.undoRestored'));
      },
    });
  };

  const clearAll = async (): Promise<void> => {
    const snapshot = readSaved();
    if (snapshot.length === 0) return;
    const ok = await confirmDialog({
      title: t('list.clearTitle'),
      message: t('list.clearBody', { count: snapshot.length }),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      danger: true,
    });
    if (!ok) return;
    clearSaved();
    refresh();
    toast(t('save.undoClear', { count: snapshot.length }), {
      actionLabel: t('common.undo'),
      onAction: () => {
        writeSaved(snapshot);
        refresh();
        toast(t('list.undoRestored'));
      },
    });
  };

  section.addEventListener(
    'click',
    (event) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('.back-btn, [data-action]');
      if (!target) return;
      if (target.classList.contains('back-btn')) {
        ctx.navigate('#studio');
        return;
      }
      const { action, id } = target.dataset;
      if (action === 'open' && id) openMood(id);
      else if (action === 'delete' && id) void deleteMood(id);
      else if (action === 'clear-all') void clearAll();
    },
    { signal },
  );

  mixBtn.addEventListener('click', () => ctx.openMix(), { signal });
  searchInput.addEventListener(
    'input',
    () => {
      query = searchInput.value;
      refresh();
    },
    { signal },
  );
  sortSelect.addEventListener(
    'change',
    () => {
      sortMode = sortSelect.value === 'old' ? 'old' : sortSelect.value === 'name' ? 'name' : 'new';
      refresh();
    },
    { signal },
  );

  refresh();

  return () => {
    ac.abort();
  };
}

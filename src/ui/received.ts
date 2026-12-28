import type { ViewContext } from '../app/context';
import { MAX_SAVED } from '../domain/recipe';
import type { ReceivedMood } from '../domain/types';
import { formatShortDate } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { readReceived, writeReceived } from '../storage/local';
import { weatherLabel, weatherOf } from '../visual/palette';
import { clear, el, iconSpan, toast } from './dom';
import { confirmDialog } from './modal';
import { openReplyComposer } from './relay-compose';
import { openSimilarModal } from './similar';
import { moodThumb } from './thumb';

function sortedReceived(): ReceivedMood[] {
  return readReceived().sort((a, b) => b.receivedAt - a.receivedAt);
}

/** 받은 기분 보관함: 친구 링크로 받은 기분을 이 기기에만 모아 비교한다(삭제 실행 취소 지원). */
export function renderReceivedView(root: HTMLElement, ctx: ViewContext): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const locale = getLocale();
  const titleCount = el('span', { class: 'view-count' });
  const content = el('div', { class: 'list-content' });

  const section = el(
    'section',
    { class: 'view received-view' },
    el(
      'div',
      { class: 'view-head' },
      el(
        'button',
        { class: 'btn btn-ghost back-btn', attrs: { type: 'button' } },
        iconSpan('arrow-left', 18),
        el('span', { text: t('common.back') }),
      ),
      el('h1', { class: 'view-title' }, `${t('received.title')} `, titleCount),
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
          el('span', { text: t('list.subCalendar') }),
        ),
      ),
    ),
    el('p', { class: 'view-lead', text: t('received.lead') }),
    content,
  );
  root.replaceChildren(section);

  const refresh = (): void => {
    const list = sortedReceived();
    titleCount.textContent = `(${list.length} / ${MAX_SAVED})`;
    clear(content);

    if (list.length === 0) {
      content.appendChild(
        el(
          'div',
          { class: 'empty-state panel' },
          el('div', { class: 'empty-icon', attrs: { 'aria-hidden': 'true' } }, iconSpan('heart', 30)),
          el('h2', { text: t('received.emptyTitle') }),
          el('p', { text: t('received.emptyBody') }),
          el(
            'button',
            {
              class: 'btn btn-primary btn-pulse',
              attrs: { type: 'button' },
              on: { click: () => ctx.navigate('#studio') },
            },
            el('span', { text: t('received.emptyCta') }),
          ),
        ),
      );
      return;
    }

    const grid = el(
      'div',
      { class: 'mood-grid' },
      list.map((mood) =>
        el(
          'article',
          { class: 'mood-tile panel' },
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
              el('span', { class: 'mood-tile-date', text: formatShortDate(locale, mood.receivedAt) }),
            ),
            el('p', { class: 'mood-tile-code', text: mood.code }),
            el(
              'div',
              { class: 'mood-tile-actions' },
              el(
                'button',
                {
                  class: 'btn btn-secondary btn-small',
                  attrs: { type: 'button' },
                  dataset: { action: 'open', id: mood.id },
                },
                iconSpan('refresh', 15),
                el('span', { text: t('received.openStudio') }),
              ),
              el(
                'button',
                {
                  class: 'btn btn-soft btn-small',
                  attrs: { type: 'button' },
                  dataset: { action: 'reply', id: mood.id },
                },
                iconSpan('heart', 15),
                el('span', { text: t('relay.replyButton') }),
              ),
              el(
                'button',
                {
                  class: 'btn btn-soft btn-small',
                  attrs: { type: 'button' },
                  dataset: { action: 'similar', id: mood.id },
                },
                iconSpan('sparkle', 15),
                el('span', { text: t('similar.button') }),
              ),
              el(
                'button',
                {
                  class: 'btn btn-ghost btn-small',
                  attrs: { type: 'button' },
                  dataset: { action: 'delete', id: mood.id },
                },
                iconSpan('trash', 15),
                el('span', { text: t('common.delete') }),
              ),
            ),
          ),
        ),
      ),
    );
    content.appendChild(grid);
    content.appendChild(
      el(
        'div',
        { class: 'list-footer' },
        el(
          'button',
          { class: 'btn btn-danger btn-small', attrs: { type: 'button' }, dataset: { action: 'clear-all' } },
          iconSpan('trash', 15),
          el('span', { text: t('received.clearAll', { count: list.length }) }),
        ),
      ),
    );
  };

  const openMood = (id: string): void => {
    const mood = readReceived().find((m) => m.id === id);
    if (!mood) {
      refresh();
      return;
    }
    ctx.store.loadMood({ recipe: mood.recipe, name: mood.name, note: '', nameLocked: false });
    ctx.navigate('#studio');
  };

  const deleteMood = async (id: string): Promise<void> => {
    const snapshot = readReceived();
    const mood = snapshot.find((m) => m.id === id);
    if (!mood) return;
    const ok = await confirmDialog({
      title: t('received.deleteTitle'),
      message: t('received.deleteBody', { name: mood.name }),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      danger: true,
    });
    if (!ok) return;
    writeReceived(snapshot.filter((m) => m.id !== id));
    refresh();
    toast(t('save.undoDelete', { name: mood.name }), {
      actionLabel: t('common.undo'),
      onAction: () => {
        writeReceived(snapshot);
        refresh();
        toast(t('list.undoRestored'));
      },
    });
  };

  const clearAll = async (): Promise<void> => {
    const snapshot = readReceived();
    if (snapshot.length === 0) return;
    const ok = await confirmDialog({
      title: t('received.clearTitle'),
      message: t('received.clearBody', { count: snapshot.length }),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      danger: true,
    });
    if (!ok) return;
    writeReceived([]);
    refresh();
    toast(t('save.undoClear', { count: snapshot.length }), {
      actionLabel: t('common.undo'),
      onAction: () => {
        writeReceived(snapshot);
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
      else if (action === 'reply' && id) {
        const mood = readReceived().find((m) => m.id === id);
        if (mood) openReplyComposer(ctx, { recipe: mood.recipe, name: mood.name });
      } else if (action === 'similar' && id) {
        const mood = readReceived().find((m) => m.id === id);
        if (mood) openSimilarModal(ctx, { recipe: mood.recipe, name: mood.name });
      } else if (action === 'delete' && id) void deleteMood(id);
      else if (action === 'clear-all') void clearAll();
    },
    { signal },
  );

  refresh();

  return () => {
    ac.abort();
  };
}

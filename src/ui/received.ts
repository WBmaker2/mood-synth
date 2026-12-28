import type { ViewContext } from '../app/context';
import { MAX_SAVED } from '../domain/recipe';
import type { ReceivedMood } from '../domain/types';
import { readReceived, writeReceived } from '../storage/local';
import { sceneGradient, weatherLabel, weatherOf } from '../visual/palette';
import { clear, el, fmtDateShort, iconSpan, toast } from './dom';
import { confirmDialog } from './modal';

function sortedReceived(): ReceivedMood[] {
  return readReceived().sort((a, b) => b.receivedAt - a.receivedAt);
}

/** 받은 기분 보관함: 친구 링크로 받은 기분을 이 기기에만 모아 비교한다. */
export function renderReceivedView(root: HTMLElement, ctx: ViewContext): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const titleCount = el('span', { class: 'view-count' });
  const content = el('div', { class: 'list-content' });

  const section = el(
    'section',
    { class: 'view received-view' },
    el(
      'div',
      { class: 'view-head' },
      el('button', { class: 'btn btn-ghost back-btn', attrs: { type: 'button' } }, iconSpan('arrow-left', 18), el('span', { text: '스튜디오' })),
      el('h1', { class: 'view-title' }, '받은 기분 ', titleCount),
      el(
        'nav',
        { class: 'head-links', attrs: { 'aria-label': '다른 보기' } },
        el('a', { class: 'subnav-link', attrs: { href: '#list' } }, iconSpan('list', 16), el('span', { text: '저장한 기분' })),
        el('a', { class: 'subnav-link', attrs: { href: '#calendar' } }, iconSpan('calendar', 16), el('span', { text: '기분 달력' })),
      ),
    ),
    el('p', { class: 'view-lead', text: '친구 링크로 받은 기분이 이 기기에만 모여요. 메모는 링크로 오지 않아요.' }),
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
          el('h2', { text: '아직 받은 기분이 없어요' }),
          el('p', { text: '친구가 보내 준 무드 신스 링크를 열면 그 기분이 여기에 차곡차곡 모여요.' }),
          el(
            'button',
            { class: 'btn btn-primary btn-pulse', attrs: { type: 'button' }, on: { click: () => ctx.navigate('#studio') } },
            el('span', { text: '내 기분 만들기' }),
          ),
        ),
      );
      return;
    }

    const grid = el('div', { class: 'mood-grid' });
    for (const mood of list) {
      const thumb = el('div', { class: 'mood-thumb', attrs: { 'aria-hidden': 'true' } });
      thumb.style.setProperty('background', sceneGradient(mood.recipe));
      grid.appendChild(
        el(
          'article',
          { class: 'mood-tile panel' },
          el(
            'div',
            { class: 'mood-thumb-wrap' },
            thumb,
            el('span', { class: 'mood-chip', attrs: { 'aria-hidden': 'true' }, text: weatherLabel(weatherOf(mood.recipe)) }),
          ),
          el(
            'div',
            { class: 'mood-tile-body' },
            el(
              'div',
              { class: 'mood-tile-head' },
              el('h2', { class: 'mood-tile-name', text: mood.name }),
              el('span', { class: 'mood-tile-date', text: fmtDateShort(mood.receivedAt) }),
            ),
            el('p', { class: 'mood-tile-code', text: mood.code }),
            el(
              'div',
              { class: 'mood-tile-actions' },
              el(
                'button',
                { class: 'btn btn-secondary btn-small', attrs: { type: 'button' }, dataset: { action: 'open', id: mood.id } },
                iconSpan('refresh', 15),
                el('span', { text: '스튜디오에서 열기' }),
              ),
              el(
                'button',
                { class: 'btn btn-ghost btn-small', attrs: { type: 'button' }, dataset: { action: 'delete', id: mood.id } },
                iconSpan('trash', 15),
                el('span', { text: '삭제' }),
              ),
            ),
          ),
        ),
      );
    }
    content.appendChild(grid);
    content.appendChild(
      el(
        'div',
        { class: 'list-footer' },
        el(
          'button',
          { class: 'btn btn-danger btn-small', attrs: { type: 'button' }, dataset: { action: 'clear-all' } },
          iconSpan('trash', 15),
          el('span', { text: `받은 기분 전체 삭제 (${list.length}개)` }),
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
    const mood = readReceived().find((m) => m.id === id);
    if (!mood) return;
    const ok = await confirmDialog({
      title: '받은 기분을 삭제할까요?',
      message: `‘${mood.name}’을(를) 받은 기분 보관함에서 지워요.`,
      confirmLabel: '삭제',
      danger: true,
    });
    if (!ok) return;
    writeReceived(readReceived().filter((m) => m.id !== id));
    refresh();
    toast('받은 기분을 지웠어요.');
  };

  const clearAll = async (): Promise<void> => {
    const count = readReceived().length;
    if (count === 0) return;
    const ok = await confirmDialog({
      title: '받은 기분을 모두 삭제할까요?',
      message: `받은 기분 ${count}개가 모두 지워져요. 되돌릴 수 없어요.`,
      confirmLabel: '전체 삭제',
      danger: true,
    });
    if (!ok) return;
    writeReceived([]);
    refresh();
    toast('받은 기분을 모두 지웠어요.');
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

  refresh();

  return () => {
    ac.abort();
  };
}

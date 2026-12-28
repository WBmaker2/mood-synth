import type { ViewContext } from '../app/context';
import { moodName } from '../domain/name';
import { MAX_SAVED } from '../domain/recipe';
import type { SavedMood } from '../domain/types';
import { clearSaved, readSaved, writeSaved } from '../storage/local';
import { sceneGradient, weatherLabel, weatherOf } from '../visual/palette';
import { clear, el, fmtDateFull, fmtDateShort, iconSpan, toast } from './dom';
import { confirmDialog } from './modal';

function sortedMoods(): SavedMood[] {
  return readSaved().sort((a, b) => b.createdAt - a.createdAt);
}

/** 저장한 기분 목록: 열기·삭제(2차 확인)·전체 삭제(2차 확인)·빈 상태. */
export function renderListView(root: HTMLElement, ctx: ViewContext): () => void {
  const ac = new AbortController();
  const { signal } = ac;

  const titleCount = el('span', { class: 'view-count' });
  const content = el('div', { class: 'list-content' });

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
        el('span', { text: '스튜디오' }),
      ),
      el('h1', { class: 'view-title' }, '저장한 기분 ', titleCount),
    ),
    el(
      'nav',
      { class: 'subnav', attrs: { 'aria-label': '다른 보기' } },
      el('a', { class: 'subnav-link', attrs: { href: '#calendar' } }, iconSpan('calendar', 16), el('span', { text: '기분 달력' })),
      el('a', { class: 'subnav-link', attrs: { href: '#received' } }, iconSpan('heart', 16), el('span', { text: '받은 기분' })),
      el('a', { class: 'subnav-link', attrs: { href: '#teacher' } }, iconSpan('book', 16), el('span', { text: '교사 활동 카드' })),
    ),
    content,
  );
  root.replaceChildren(section);

  const refresh = (): void => {
    const moods = sortedMoods();
    titleCount.textContent = `(${moods.length} / ${MAX_SAVED})`;
    clear(content);

    if (moods.length === 0) {
      content.appendChild(
        el(
          'div',
          { class: 'empty-state panel' },
          el('div', { class: 'empty-icon', attrs: { 'aria-hidden': 'true' } }, iconSpan('heart', 30)),
          el('h2', { text: '아직 저장한 기분이 없어요' }),
          el('p', { text: '스튜디오에서 슬라이더를 움직여 마음에 드는 기분을 만든 뒤 ‘기분 저장’을 눌러 보세요.' }),
          el(
            'button',
            { class: 'btn btn-primary btn-pulse', attrs: { type: 'button' }, on: { click: () => ctx.navigate('#studio') } },
            el('span', { text: '기분 만들러 가기' }),
          ),
        ),
      );
      return;
    }

    const grid = el('div', { class: 'mood-grid' });
    for (const mood of moods) {
      const thumb = el('div', { class: 'mood-thumb', attrs: { 'aria-hidden': 'true' } });
      thumb.style.setProperty('background', sceneGradient(mood.recipe));
      const iso = new Date(mood.createdAt).toISOString().slice(0, 10);
      grid.appendChild(
        el(
          'article',
          { class: 'mood-tile panel', dataset: { id: mood.id } },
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
              el('time', {
                class: 'mood-tile-date',
                attrs: { datetime: iso, title: fmtDateFull(mood.createdAt) },
                text: fmtDateShort(mood.createdAt),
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
                  attrs: { type: 'button', 'aria-label': `${mood.name} 열기` },
                  dataset: { action: 'open', id: mood.id },
                },
                iconSpan('play', 15),
                el('span', { text: '열기' }),
              ),
              el(
                'button',
                {
                  class: 'btn btn-ghost btn-small',
                  attrs: { type: 'button', 'aria-label': `${mood.name} 삭제` },
                  dataset: { action: 'delete', id: mood.id },
                },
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
          el('span', { text: `전체 삭제 (${moods.length}개)` }),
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
    const auto = moodName(mood.recipe);
    const locked = mood.name !== auto && mood.name.length > 0;
    ctx.store.loadMood({ recipe: mood.recipe, name: mood.name, note: mood.note, nameLocked: locked });
    ctx.navigate('#studio');
  };

  const deleteMood = async (id: string): Promise<void> => {
    const mood = readSaved().find((m) => m.id === id);
    if (!mood) return;
    const ok = await confirmDialog({
      title: '이 기분을 삭제할까요?',
      message: `‘${mood.name}’을(를) 저장 목록에서 지워요. 되돌릴 수 없어요.`,
      confirmLabel: '삭제',
      cancelLabel: '취소',
      danger: true,
    });
    if (!ok) return;
    writeSaved(readSaved().filter((m) => m.id !== id));
    refresh();
    toast('기분을 삭제했어요.');
  };

  const clearAll = async (): Promise<void> => {
    const count = readSaved().length;
    if (count === 0) return;
    const ok = await confirmDialog({
      title: '저장한 기분을 모두 삭제할까요?',
      message: `이 기기에 저장된 기분 ${count}개가 모두 지워져요. 되돌릴 수 없어요.`,
      confirmLabel: '전체 삭제',
      cancelLabel: '취소',
      danger: true,
    });
    if (!ok) return;
    clearSaved();
    refresh();
    toast('저장한 기분을 모두 지웠어요.');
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

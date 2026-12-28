import type { ViewContext } from '../app/context';
import { moodName } from '../domain/name';
import { closestSaved, recipeDistance } from '../domain/similar';
import type { MoodRecipe } from '../domain/types';
import { formatShortDate } from '../i18n/format';
import { getLocale, t } from '../i18n';
import { axisInlineSummary } from '../i18n/labels';
import { readSaved } from '../storage/local';
import { el, iconSpan, toast } from './dom';
import { openModal, type ModalHandle } from './modal';
import { moodThumb } from './thumb';

/** 받은 기분과 4축이 가장 가까운 저장 기분을 찾아 보여 준다. */
export function openSimilarModal(ctx: ViewContext, target: { recipe: MoodRecipe; name: string }): void {
  const saved = readSaved();
  const match = closestSaved(target.recipe, saved);
  if (!match) {
    toast(t('similar.none'));
    return;
  }
  const locale = getLocale();
  let modal: ModalHandle | null = null;
  const openBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'similar-open-btn' } },
    iconSpan('refresh', 16),
    el('span', { text: t('similar.open') }),
  );
  const closeBtn = el('button', {
    class: 'btn btn-secondary',
    attrs: { type: 'button' },
    text: t('common.close'),
  });
  closeBtn.addEventListener('click', () => modal?.close());
  openBtn.addEventListener('click', () => {
    const auto = moodName(match.recipe, locale);
    ctx.store.loadMood({
      recipe: match.recipe,
      name: match.name,
      note: match.note,
      nameLocked: match.name !== auto && match.name.length > 0,
    });
    modal?.close();
    ctx.navigate('#studio');
  });
  const diff = recipeDistance(target.recipe, match.recipe);
  const body = el(
    'div',
    { class: 'similar-body' },
    el('p', { class: 'field-hint', text: t('similar.intro', { name: target.name }) }),
    moodThumb(match.recipe, 'mood-thumb similar-thumb', ctx.store.state.settings.sceneTheme),
    el('h3', { class: 'similar-name', text: match.name }),
    el('p', {
      class: 'field-hint',
      text: `${formatShortDate(locale, match.createdAt)} · ${axisInlineSummary(match.recipe)}`,
    }),
    match.note ? el('p', { class: 'similar-note', text: match.note }) : null,
    el('p', { class: 'field-hint', text: t('similar.diff', { diff }) }),
  );
  modal = openModal({
    title: t('similar.title'),
    body,
    actions: [closeBtn, openBtn],
    className: 'modal-similar',
    initialFocus: openBtn,
  });
}

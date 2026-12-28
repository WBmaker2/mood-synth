import type { ViewContext } from '../app/context';
import { dailyRecipe, localDateKey } from '../domain/daily';
import { moodLine, moodName } from '../domain/name';
import { makeId } from '../domain/recipe';
import type { MoodRecipe, SavedMood } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisInlineSummary } from '../i18n/labels';
import { renderScene } from '../visual/mood-scene';
import { el, iconSpan, toast } from './dom';
import { openModal, type ModalHandle } from './modal';
import { saveMoodWithLimit } from './save-flow';

export interface DailyMoodOptions {
  applyRecipe(recipe: MoodRecipe): void;
}

/** 오늘의 무드 모달: 날짜로 결정되는 오늘의 기분을 미리 보고 적용하거나 바로 저장한다. */
export function openDailyModal(ctx: ViewContext, opts: DailyMoodOptions): void {
  const locale = getLocale();
  const theme = ctx.store.state.settings.sceneTheme;
  const key = localDateKey(new Date());
  const recipe = dailyRecipe(key);
  const name = moodName(recipe, locale);
  let modal: ModalHandle | null = null;

  const canvas = el('canvas', {
    class: 'daily-canvas',
    attrs: { width: 360, height: 200, role: 'img', 'aria-label': t('daily.previewAria', { name }) },
  });
  const cctx = canvas.getContext('2d');
  if (cctx) renderScene(cctx, recipe, 8.4, 'low', theme);

  const applyBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'daily-apply-btn' } },
    iconSpan('check', 16),
    el('span', { text: t('daily.apply') }),
  );
  const saveBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'daily-save-btn' } },
    iconSpan('save', 16),
    el('span', { text: t('daily.save') }),
  );
  const closeBtn = el('button', {
    class: 'btn btn-ghost',
    attrs: { type: 'button' },
    text: t('common.close'),
  });
  closeBtn.addEventListener('click', () => modal?.close());
  applyBtn.addEventListener('click', () => {
    opts.applyRecipe(recipe);
    modal?.close();
    toast(t('daily.applied', { name }));
  });
  saveBtn.addEventListener('click', () => {
    void (async () => {
      const mood: SavedMood = {
        id: makeId('mood'),
        createdAt: Date.now(),
        recipe: { ...recipe },
        name,
        note: '',
      };
      const result = await saveMoodWithLimit(mood);
      if (result === 'saved') toast(t('daily.saved', { name }));
      else if (result === 'evicted') toast(t('studio.savedEvicted'));
      else if (result === 'duplicate') toast(t('studio.duplicateSave', { name }));
    })();
  });

  const body = el(
    'div',
    { class: 'daily-body' },
    canvas,
    el('p', { class: 'eyebrow eyebrow-muted', text: t('daily.dateLabel', { date: key }) }),
    el('h3', { class: 'daily-name', attrs: { id: 'daily-name' }, text: name }),
    el('p', { class: 'mood-line', text: moodLine(recipe, locale) }),
    el('p', { class: 'field-hint', text: axisInlineSummary(recipe) }),
    el('p', { class: 'field-hint', text: t('daily.hint') }),
  );
  modal = openModal({
    title: t('daily.title'),
    body,
    actions: [closeBtn, saveBtn, applyBtn],
    className: 'modal-daily',
    initialFocus: applyBtn,
  });
}

import type { ViewContext } from '../app/context';
import { mixRecipes, type MixMode } from '../domain/mix';
import { moodName } from '../domain/name';
import { AXES } from '../domain/recipe';
import { decodeShare, encodeShare } from '../domain/share';
import type { MoodRecipe } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisInlineSummary, axisLabel } from '../i18n/labels';
import { renderScene } from '../visual/mood-scene';
import { el, iconSpan, toast } from './dom';
import { openModal, type ModalHandle } from './modal';

const PREVIEW_W = 360;
const PREVIEW_H = 220;

/** 두 기분 합치기 모달: 공유 코드 두 개를 평균(또는 한쪽)으로 합쳐 미리 보고 스튜디오로 가져온다. */
export function openMixModal(ctx: ViewContext): void {
  const { store } = ctx;
  const inputA = el('input', {
    class: 'text-input',
    attrs: {
      id: 'mix-a',
      type: 'text',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: t('mix.placeholder'),
    },
  });
  const inputB = el('input', {
    class: 'text-input',
    attrs: {
      id: 'mix-b',
      type: 'text',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: t('mix.placeholder'),
    },
  });
  inputA.value = encodeShare(store.state.recipe);
  inputB.value = '';

  let mode: MixMode = 'average';
  const modeButtons = new Map<MixMode, HTMLButtonElement>();
  const errorEl = el('p', { class: 'mix-error', attrs: { role: 'status', 'aria-live': 'polite' } });
  const previewName = el('h3', { class: 'mix-preview-name', text: '—' });
  const previewLine = el('p', { class: 'field-hint' });
  const chips = new Map<string, HTMLElement>();
  const chipsEl = el(
    'dl',
    { class: 'axis-chips axis-chips-on-panel' },
    AXES.map((axis) => {
      const dd = el('dd', { text: '–' });
      chips.set(axis.key, dd);
      return el('div', { class: 'axis-chip' }, el('dt', { text: axisLabel(axis.key) }), dd);
    }),
  );
  const previewCanvas = el('canvas', {
    class: 'mix-preview-canvas',
    attrs: { width: PREVIEW_W, height: PREVIEW_H, role: 'img', 'aria-label': t('mix.preview') },
  });
  const adoptBtn = el(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button', id: 'mix-adopt', disabled: true } },
    iconSpan('check', 16),
    el('span', { text: t('mix.adopt') }),
  );
  let current: MoodRecipe | null = null;
  let modal: ModalHandle | null = null;

  const renderPreview = (): void => {
    const a = decodeShare(inputA.value);
    const b = decodeShare(inputB.value);
    const previewCtx = previewCanvas.getContext('2d');
    if (!a || !b) {
      current = null;
      adoptBtn.disabled = true;
      errorEl.textContent = inputA.value.trim() || inputB.value.trim() ? t('mix.invalid') : '';
      previewName.textContent = '—';
      previewLine.textContent = '';
      for (const dd of chips.values()) dd.textContent = '–';
      previewCtx?.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
      return;
    }
    errorEl.textContent = '';
    const mixed = mixRecipes(a, b, mode);
    current = mixed;
    adoptBtn.disabled = false;
    previewName.textContent = moodName(mixed, getLocale());
    previewLine.textContent = axisInlineSummary(mixed);
    for (const axis of AXES) chips.get(axis.key)!.textContent = String(mixed[axis.key]);
    if (previewCtx) renderScene(previewCtx, mixed, 8.4, 'low', store.state.settings.sceneTheme);
  };

  const modeGroup = el(
    'div',
    { class: 'segmented', attrs: { role: 'group', 'aria-label': t('mix.mode') } },
    (['average', 'a', 'b'] as MixMode[]).map((m) => {
      const label = m === 'average' ? t('mix.modeAverage') : m === 'a' ? t('mix.modeA') : t('mix.modeB');
      const btn = el('button', {
        class: 'seg-btn',
        attrs: { type: 'button', 'aria-pressed': String(m === mode) },
        text: label,
      });
      btn.addEventListener('click', () => {
        mode = m;
        for (const [key, button] of modeButtons) button.setAttribute('aria-pressed', String(key === mode));
        renderPreview();
      });
      modeButtons.set(m, btn);
      return btn;
    }),
  );

  const closeBtn = el('button', {
    class: 'btn btn-secondary',
    attrs: { type: 'button' },
    text: t('common.close'),
  });
  closeBtn.addEventListener('click', () => modal?.close());
  adoptBtn.addEventListener('click', () => {
    if (!current) return;
    store.loadMood({ recipe: current, note: '', nameLocked: false });
    modal?.close();
    toast(t('mix.adopted'));
    ctx.navigate('#studio');
  });

  const body = el(
    'div',
    { class: 'mix-body' },
    el('p', { class: 'field-hint', text: t('mix.intro') }),
    el(
      'div',
      { class: 'mix-fields' },
      el(
        'div',
        { class: 'mix-field' },
        el('label', { attrs: { for: 'mix-a' }, text: t('mix.codeA') }),
        inputA,
      ),
      el(
        'div',
        { class: 'mix-field' },
        el('label', { attrs: { for: 'mix-b' }, text: t('mix.codeB') }),
        inputB,
      ),
    ),
    errorEl,
    el('div', { class: 'mix-mode' }, el('p', { class: 'setting-title', text: t('mix.mode') }), modeGroup),
    el(
      'div',
      { class: 'mix-preview' },
      previewCanvas,
      el(
        'div',
        { class: 'mix-preview-info' },
        el('p', { class: 'eyebrow eyebrow-muted', text: t('mix.preview') }),
        previewName,
        previewLine,
        chipsEl,
      ),
    ),
    el('p', { class: 'field-hint', text: t('mix.hint') }),
  );
  modal = openModal({
    title: t('mix.title'),
    body,
    actions: [closeBtn, adoptBtn],
    className: 'modal-wide modal-mix',
  });
  inputA.addEventListener('input', renderPreview);
  inputB.addEventListener('input', renderPreview);
  renderPreview();
  inputB.focus();
}

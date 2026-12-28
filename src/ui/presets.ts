import type { ViewContext } from '../app/context';
import { PRESET_PACKS, curatedName, packName } from '../domain/curated';
import { sanitizeMoodName } from '../domain/name';
import { MAX_USER_PRESETS, makeId } from '../domain/recipe';
import { readUserPresets, writeUserPresets } from '../storage/local';
import type { MoodRecipe, UserPreset } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisInlineSummary } from '../i18n/labels';
import { sceneGradient } from '../visual/palette';
import { el, iconSpan, toast } from './dom';
import { confirmDialog, openModal, type ModalHandle } from './modal';

export interface PresetApplyOptions {
  applyRecipe(recipe: Omit<MoodRecipe, 'seed'> & { seed?: number }, name?: string): void;
  onChanged(): void;
}

/** 내 프리셋 관리 모달: 현재 기분을 이름과 함께 저장(최대 8), 적용·삭제. */
export function openPresetManagerModal(ctx: ViewContext, opts: PresetApplyOptions): void {
  const { store } = ctx;
  let modal: ModalHandle | null = null;
  const listEl = el('div', { class: 'user-preset-list' });

  const rerenderList = (): void => {
    const list = readUserPresets();
    listEl.replaceChildren();
    if (list.length === 0) {
      listEl.appendChild(el('p', { class: 'field-hint', text: t('presets.empty') }));
      return;
    }
    for (const preset of list) {
      const applyBtn = el(
        'button',
        { class: 'btn btn-secondary btn-small', attrs: { type: 'button' } },
        iconSpan('check', 15),
        el('span', { text: t('presets.apply') }),
      );
      const deleteBtn = el(
        'button',
        { class: 'btn btn-ghost btn-small', attrs: { type: 'button' } },
        iconSpan('trash', 15),
        el('span', { text: t('common.delete') }),
      );
      applyBtn.addEventListener('click', () => {
        opts.applyRecipe(preset.recipe, preset.name);
        modal?.close();
        toast(t('presets.appliedUser', { name: preset.name }));
      });
      deleteBtn.addEventListener('click', () => {
        void (async () => {
          const ok = await confirmDialog({
            title: t('presets.deleteTitle'),
            message: t('presets.deleteBody', { name: preset.name }),
            confirmLabel: t('common.delete'),
            cancelLabel: t('common.cancel'),
            danger: true,
          });
          if (!ok) return;
          writeUserPresets(readUserPresets().filter((item) => item.id !== preset.id));
          opts.onChanged();
          rerenderList();
          toast(t('presets.deleted'));
        })();
      });
      const swatch = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
      swatch.style.setProperty('background', sceneGradient({ ...preset.recipe, seed: 0 }));
      listEl.appendChild(
        el(
          'div',
          { class: 'user-preset-row panel' },
          swatch,
          el(
            'div',
            { class: 'user-preset-info' },
            el('strong', { class: 'user-preset-name', text: preset.name }),
            el('span', { class: 'field-hint', text: axisInlineSummary(preset.recipe) }),
          ),
          el('div', { class: 'user-preset-actions' }, applyBtn, deleteBtn),
        ),
      );
    }
  };

  const nameInput = el('input', {
    class: 'text-input',
    attrs: {
      id: 'preset-name-input',
      type: 'text',
      maxlength: 20,
      autocomplete: 'off',
      placeholder: t('presets.namePlaceholder'),
    },
  });
  nameInput.value = store.state.name.slice(0, 20);
  const saveBtn = el(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button', id: 'preset-save-btn' } },
    iconSpan('save', 16),
    el('span', { text: t('presets.saveCurrent') }),
  );
  saveBtn.addEventListener('click', () => {
    const list = readUserPresets();
    if (list.length >= MAX_USER_PRESETS) {
      toast(t('presets.full', { max: MAX_USER_PRESETS }));
      return;
    }
    const name = sanitizeMoodName(nameInput.value) || store.state.name;
    const preset: UserPreset = {
      id: makeId('preset'),
      name,
      recipe: { ...store.state.recipe },
    };
    writeUserPresets([...list, preset]);
    opts.onChanged();
    rerenderList();
    toast(t('presets.saved', { name }));
  });

  const closeBtn = el('button', {
    class: 'btn btn-secondary',
    attrs: { type: 'button' },
    text: t('common.close'),
  });
  closeBtn.addEventListener('click', () => modal?.close());

  const body = el(
    'div',
    { class: 'preset-manager' },
    el(
      'section',
      { class: 'preset-save-block' },
      el('h3', { class: 'section-label', text: t('presets.saveTitle') }),
      el('p', { class: 'field-hint', text: t('presets.saveHint', { max: MAX_USER_PRESETS }) }),
      el(
        'div',
        { class: 'preset-save-row' },
        el('label', {
          class: 'sr-only',
          attrs: { for: 'preset-name-input' },
          text: t('presets.namePlaceholder'),
        }),
        nameInput,
        saveBtn,
      ),
    ),
    el(
      'section',
      { class: 'preset-list-block' },
      el('h3', { class: 'section-label', text: t('presets.myTitle') }),
      listEl,
    ),
  );
  rerenderList();
  modal = openModal({
    title: t('presets.managerTitle'),
    body,
    actions: [closeBtn],
    className: 'modal-wide modal-presets',
  });
}

/** 큐레이션 기분 팩 모달: 계절·상황 팩의 프리셋을 눌러 적용한다. */
export function openPackModal(ctx: ViewContext, opts: PresetApplyOptions): void {
  const locale = getLocale();
  let modal: ModalHandle | null = null;
  const sections = PRESET_PACKS.map((pack) =>
    el(
      'section',
      { class: 'pack-section' },
      el('h3', { class: 'section-label', text: packName(pack, locale) }),
      el(
        'div',
        { class: 'preset-row pack-row' },
        pack.presets.map((preset) => {
          const swatch = el('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } });
          swatch.style.setProperty('background', sceneGradient({ ...preset.recipe, seed: 0 }));
          const name = curatedName(preset, locale);
          const btn = el(
            'button',
            {
              class: 'preset-chip pack-chip',
              attrs: { type: 'button', 'data-pack-preset': preset.id },
            },
            swatch,
            el('span', { text: name }),
          );
          btn.addEventListener('click', () => {
            opts.applyRecipe(preset.recipe);
            modal?.close();
            toast(t('packs.applied', { name }));
          });
          return btn;
        }),
      ),
    ),
  );
  const closeBtn = el('button', {
    class: 'btn btn-secondary',
    attrs: { type: 'button' },
    text: t('common.close'),
  });
  closeBtn.addEventListener('click', () => modal?.close());
  const body = el(
    'div',
    { class: 'pack-body' },
    el('p', { class: 'field-hint', text: t('packs.intro') }),
    sections,
  );
  modal = openModal({
    title: t('packs.title'),
    body,
    actions: [closeBtn],
    className: 'modal-wide modal-packs',
  });
  void ctx;
}

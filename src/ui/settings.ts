import type { ViewContext } from '../app/context';
import type { CardTemplate, InstrumentId, Quality, SceneTheme, Settings } from '../domain/types';
import { getLocale, isLocale, LOCALE_OPTIONS, t, type MessageKey } from '../i18n';
import { instrumentHint, instrumentLabel } from '../i18n/labels';
import {
  backupFilename,
  createBackup,
  mergePresets,
  mergeReceived,
  mergeSaved,
  parseBackup,
} from '../storage/backup';
import {
  clearAll,
  clearSaved,
  readLastBackup,
  readReceived,
  readSaved,
  readSettings,
  readUserPresets,
  writeLastBackup,
  writeReceived,
  writeSaved,
  writeSettings,
  writeUserPresets,
} from '../storage/local';
import { downloadBlob } from '../export/download';
import { themeLabel } from '../visual/palette';
import { el, iconSpan, toast } from './dom';
import { confirmDialog } from './modal';

declare const __APP_VERSION__: string;

const INSTRUMENT_IDS: readonly InstrumentId[] = ['pad', 'musicbox', 'epiano'];
const THEME_IDS: readonly SceneTheme[] = ['hill', 'sea', 'forest', 'city'];
const TEMPLATE_IDS: readonly CardTemplate[] = ['classic', 'minimal', 'diary'];

/** 설정 화면: 소리·화면·데이터(백업/삭제)·도움말. 모든 변경은 즉시 저장되고 엔진에 반영된다. */
export function renderSettingsView(root: HTMLElement, ctx: ViewContext): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;

  // ── 소리 ──
  const volumeInput = el('input', {
    class: 'slider',
    attrs: {
      id: 'settings-volume',
      type: 'range',
      min: 0,
      max: 100,
      step: 1,
      'aria-describedby': 'settings-volume-value',
    },
  });
  const volumeOut = el('output', {
    class: 'slider-value',
    attrs: { id: 'settings-volume-value', for: 'settings-volume' },
    text: '60',
  });
  volumeInput.addEventListener(
    'input',
    () => {
      store.updateSettings({ volume: Number(volumeInput.value) });
    },
    { signal },
  );

  const pauseInput = el('input', { attrs: { id: 'settings-pause-hidden', type: 'checkbox' } });
  pauseInput.addEventListener(
    'change',
    () => {
      store.updateSettings({ pauseWhenHidden: pauseInput.checked });
    },
    { signal },
  );

  const instrumentInputs = new Map<InstrumentId, HTMLInputElement>();
  const instrumentRows = INSTRUMENT_IDS.map((id) => {
    const input = el('input', {
      attrs: { type: 'radio', name: 'settings-instrument', id: `instrument-${id}`, value: id },
    });
    input.addEventListener(
      'change',
      () => {
        if (input.checked) store.updateSettings({ instrument: id });
      },
      { signal },
    );
    instrumentInputs.set(id, input);
    return el(
      'label',
      { class: 'radio-row', attrs: { for: `instrument-${id}` } },
      input,
      el(
        'span',
        { class: 'radio-text' },
        el('span', { class: 'radio-title', text: instrumentLabel(id) }),
        el('span', { class: 'radio-hint', text: instrumentHint(id) }),
      ),
    );
  });

  // ── 화면 ──
  const reducedInput = el('input', {
    attrs: { id: 'settings-reduced-motion', type: 'checkbox', 'aria-describedby': 'settings-reduced-hint' },
  });
  reducedInput.addEventListener(
    'change',
    () => {
      store.updateSettings({ reducedMotion: reducedInput.checked });
    },
    { signal },
  );
  const reducedHint = el('p', { class: 'field-hint', attrs: { id: 'settings-reduced-hint' } });

  const qualityButtons = new Map<Quality, HTMLButtonElement>();
  for (const q of ['high', 'low'] as const) {
    const btn = el('button', {
      class: 'seg-btn',
      attrs: {
        type: 'button',
        'aria-pressed': 'false',
        'aria-label': t(q === 'high' ? 'quality.high' : 'quality.low'),
      },
      text: t(q === 'high' ? 'quality.high' : 'quality.low'),
    });
    btn.addEventListener('click', () => store.updateSettings({ quality: q }), { signal });
    qualityButtons.set(q, btn);
  }

  const dateInput = el('input', { attrs: { id: 'settings-card-date', type: 'checkbox' } });
  dateInput.addEventListener(
    'change',
    () => {
      store.updateSettings({ showDateOnCard: dateInput.checked });
    },
    { signal },
  );

  const lookLang = getLocale();
  const themeButtons = new Map<SceneTheme, HTMLButtonElement>();
  for (const theme of THEME_IDS) {
    const btn = el('button', {
      class: 'seg-btn',
      attrs: { type: 'button', 'aria-pressed': 'false', 'data-theme': theme },
      text: themeLabel(theme, lookLang),
    });
    btn.addEventListener('click', () => store.updateSettings({ sceneTheme: theme }), { signal });
    themeButtons.set(theme, btn);
  }
  const templateKeys: Record<CardTemplate, MessageKey> = {
    classic: 'card.templateClassic',
    minimal: 'card.templateMinimal',
    diary: 'card.templateDiary',
  };
  const templateSelect = el(
    'select',
    { class: 'text-input settings-select', attrs: { id: 'settings-card-template' } },
    TEMPLATE_IDS.map((id) => el('option', { attrs: { value: id }, text: t(templateKeys[id]) })),
  );
  templateSelect.addEventListener(
    'change',
    () => {
      const value = templateSelect.value as CardTemplate;
      store.updateSettings({ cardTemplate: TEMPLATE_IDS.includes(value) ? value : 'classic' });
    },
    { signal },
  );
  const cardQrInput = el('input', { attrs: { id: 'settings-card-qr', type: 'checkbox' } });
  cardQrInput.addEventListener(
    'change',
    () => {
      store.updateSettings({ cardQr: cardQrInput.checked });
    },
    { signal },
  );

  // ── 언어 ──
  const languageSelect = el(
    'select',
    { class: 'text-input settings-language', attrs: { id: 'settings-language' } },
    LOCALE_OPTIONS.map((opt) => el('option', { attrs: { value: opt.id }, text: opt.label })),
  );
  languageSelect.addEventListener(
    'change',
    () => {
      const next = isLocale(languageSelect.value) ? languageSelect.value : 'ko';
      store.updateSettings({ language: next });
      void ctx.setLanguage(next);
    },
    { signal },
  );

  // ── 데이터 ──
  const exportBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'settings-backup-export' } },
    iconSpan('download', 16),
    el('span', { text: t('backup.export') }),
  );
  const importBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'settings-backup-import' } },
    iconSpan('save', 16),
    el('span', { text: t('backup.import') }),
  );
  const fileInput = el('input', {
    attrs: {
      id: 'settings-backup-file',
      type: 'file',
      accept: '.json,application/json',
      hidden: true,
      'aria-hidden': 'true',
      tabindex: '-1',
    },
  });
  const clearSavedBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'settings-clear-saved' } },
    iconSpan('trash', 16),
    el('span', { text: t('settings.clearSaved', { count: 0 }) }),
  );
  const clearReceivedBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'settings-clear-received' } },
    iconSpan('trash', 16),
    el('span', { text: t('settings.clearReceived', { count: 0 }) }),
  );
  const clearAllBtn = el(
    'button',
    { class: 'btn btn-danger', attrs: { type: 'button', id: 'settings-clear-all' } },
    iconSpan('trash', 16),
    el('span', { text: t('settings.clearAll') }),
  );
  const backupInfoEl = el('p', { class: 'field-hint backup-info', attrs: { id: 'last-backup-info' } });
  const backupReminderEl = el('p', { class: 'field-hint backup-reminder', attrs: { hidden: true } });
  const diagBtn = el(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button', id: 'settings-diagnostics' } },
    iconSpan('copy', 16),
    el('span', { text: t('diagnostics.copy') }),
  );
  diagBtn.addEventListener(
    'click',
    () => {
      void window.__moodSynth?.copyDiagnostics?.();
    },
    { signal },
  );
  const versionEl = el('p', { class: 'field-hint settings-version', attrs: { id: 'settings-version' } });

  exportBtn.addEventListener(
    'click',
    () => {
      try {
        const now = Date.now();
        const backup = createBackup({
          saved: readSaved(),
          received: readReceived(),
          presets: readUserPresets(),
          settings: readSettings(),
        });
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        downloadBlob(blob, backupFilename(new Date()));
        writeLastBackup(now);
        syncControls();
        toast(t('backup.exported'));
      } catch {
        toast(t('backup.readError'));
      }
    },
    { signal },
  );

  importBtn.addEventListener('click', () => fileInput.click(), { signal });

  fileInput.addEventListener(
    'change',
    () => {
      void (async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file) return;
        let parsed: ReturnType<typeof parseBackup> = null;
        try {
          const text = await file.text();
          parsed = parseBackup(JSON.parse(text) as unknown);
        } catch {
          // 손상된 JSON → parsed는 null 유지
        }
        if (!parsed) {
          toast(t('backup.invalid'));
          return;
        }
        const skippedNote = parsed.skipped > 0 ? t('backup.confirmSkipped', { count: parsed.skipped }) : '';
        const ok = await confirmDialog({
          title: t('backup.confirmTitle'),
          message:
            t('backup.confirmBody', { saved: parsed.saved.length, received: parsed.received.length }) +
            skippedNote,
          confirmLabel: t('backup.import'),
          cancelLabel: t('common.cancel'),
        });
        if (!ok) return;
        const mergedSaved = mergeSaved(readSaved(), parsed.saved);
        const mergedReceived = mergeReceived(readReceived(), parsed.received);
        const mergedPresets = mergePresets(readUserPresets(), parsed.presets ?? []);
        writeSaved(mergedSaved.list);
        writeReceived(mergedReceived.list);
        writeUserPresets(mergedPresets.list);
        writeSettings(parsed.settings);
        store.reloadFromStorage();
        const newLocale = parsed.settings.language;
        if (newLocale !== getLocale()) {
          await ctx.setLanguage(newLocale);
        } else {
          syncControls();
        }
        toast(t('backup.imported', { saved: mergedSaved.added, received: mergedReceived.added }));
      })();
    },
    { signal },
  );

  clearSavedBtn.addEventListener(
    'click',
    () => {
      void (async () => {
        const snapshot = readSaved();
        if (snapshot.length === 0) {
          toast(t('settings.noSaved'));
          return;
        }
        const ok = await confirmDialog({
          title: t('settings.clearSavedTitle'),
          message: t('settings.clearSavedBody', { count: snapshot.length }),
          confirmLabel: t('common.delete'),
          cancelLabel: t('common.cancel'),
          danger: true,
        });
        if (!ok) return;
        clearSaved();
        syncControls();
        toast(t('save.undoClear', { count: snapshot.length }), {
          actionLabel: t('common.undo'),
          onAction: () => {
            writeSaved(snapshot);
            syncControls();
            toast(t('list.undoRestored'));
          },
        });
      })();
    },
    { signal },
  );

  clearReceivedBtn.addEventListener(
    'click',
    () => {
      void (async () => {
        const snapshot = readReceived();
        if (snapshot.length === 0) {
          toast(t('settings.noReceived'));
          return;
        }
        const ok = await confirmDialog({
          title: t('settings.clearReceivedTitle'),
          message: t('settings.clearReceivedBody', { count: snapshot.length }),
          confirmLabel: t('common.delete'),
          cancelLabel: t('common.cancel'),
          danger: true,
        });
        if (!ok) return;
        writeReceived([]);
        syncControls();
        toast(t('save.undoClear', { count: snapshot.length }), {
          actionLabel: t('common.undo'),
          onAction: () => {
            writeReceived(snapshot);
            syncControls();
            toast(t('list.undoRestored'));
          },
        });
      })();
    },
    { signal },
  );

  clearAllBtn.addEventListener(
    'click',
    () => {
      void (async () => {
        const ok = await confirmDialog({
          title: t('settings.clearAllTitle'),
          message: t('settings.clearAllBody'),
          confirmLabel: t('settings.clearAll'),
          cancelLabel: t('common.cancel'),
          danger: true,
        });
        if (!ok) return;
        if (store.state.playing) {
          engine.stop();
          store.setPlaying(false);
        }
        const prevLocale = getLocale();
        clearAll();
        store.reloadFromStorage();
        if (store.state.settings.language !== prevLocale) {
          await ctx.setLanguage(store.state.settings.language);
        } else {
          syncControls();
        }
        toast(t('settings.clearedAll'));
      })();
    },
    { signal },
  );

  const section = el(
    'section',
    { class: 'view settings-view' },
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
      el('h1', { class: 'view-title', text: t('settings.title') }),
    ),
    el(
      'div',
      { class: 'settings-grid' },
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-sound-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-sound-title' }, text: t('settings.sound') }),
        el(
          'div',
          { class: 'setting' },
          el(
            'div',
            { class: 'setting-label-row' },
            el('label', {
              class: 'setting-title',
              attrs: { for: 'settings-volume' },
              text: t('settings.volume'),
            }),
            volumeOut,
          ),
          volumeInput,
          el('p', { class: 'field-hint', text: t('settings.volumeHint') }),
        ),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-pause-hidden' } },
            pauseInput,
            el(
              'span',
              { class: 'switch-text' },
              el('span', { class: 'switch-title', text: t('settings.pauseHidden') }),
              el('span', { class: 'switch-hint', text: t('settings.pauseHiddenHint') }),
            ),
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el('p', { class: 'setting-title', text: t('settings.instrument') }),
          el('p', { class: 'field-hint', text: t('settings.instrumentHint') }),
          el(
            'div',
            { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('settings.instrument') } },
            instrumentRows,
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-sound-default' } },
            el('input', {
              attrs: { id: 'settings-sound-default', type: 'checkbox', checked: true, disabled: true },
            }),
            el(
              'span',
              { class: 'switch-text' },
              el('span', { class: 'switch-title', text: t('settings.soundDefault') }),
              el('span', { class: 'switch-hint', text: t('settings.soundDefaultHint') }),
            ),
          ),
        ),
      ),
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-screen-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-screen-title' }, text: t('settings.screen') }),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-reduced-motion' } },
            reducedInput,
            el(
              'span',
              { class: 'switch-text' },
              el('span', { class: 'switch-title', text: t('settings.reducedMotion') }),
              el('span', { class: 'switch-hint', text: t('settings.reducedMotionHint') }),
            ),
          ),
          reducedHint,
        ),
        el(
          'div',
          { class: 'setting' },
          el('p', { class: 'setting-title', text: t('settings.quality') }),
          el('p', { class: 'field-hint', text: t('settings.qualityHint') }),
          el(
            'div',
            { class: 'segmented', attrs: { role: 'group', 'aria-label': t('settings.quality') } },
            qualityButtons.get('high')!,
            qualityButtons.get('low')!,
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el('p', { class: 'setting-title', text: t('settings.sceneTheme') }),
          el('p', { class: 'field-hint', text: t('settings.sceneThemeHint') }),
          el(
            'div',
            {
              class: 'segmented segmented-4',
              attrs: { role: 'group', 'aria-label': t('settings.sceneTheme') },
            },
            THEME_IDS.map((theme) => themeButtons.get(theme)!),
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el('label', {
            class: 'setting-title',
            attrs: { for: 'settings-card-template' },
            text: t('settings.cardTemplate'),
          }),
          el('p', { class: 'field-hint', text: t('settings.cardTemplateHint') }),
          templateSelect,
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-card-qr' } },
            cardQrInput,
            el(
              'span',
              { class: 'switch-text' },
              el('span', { class: 'switch-title', text: t('card.qrToggle') }),
              el('span', { class: 'switch-hint', text: t('card.qrToggleHint') }),
            ),
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-card-date' } },
            dateInput,
            el(
              'span',
              { class: 'switch-text' },
              el('span', { class: 'switch-title', text: t('settings.showDate') }),
              el('span', { class: 'switch-hint', text: t('settings.showDateHint') }),
            ),
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el('label', {
            class: 'setting-title',
            attrs: { for: 'settings-language' },
            text: t('settings.language'),
          }),
          languageSelect,
          el('p', { class: 'field-hint' }, `${t('settings.languageHint')} ${t('settings.teacherNote')}`),
        ),
      ),
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-data-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-data-title' }, text: t('settings.data') }),
        el('p', { class: 'field-hint', text: t('settings.dataHint') }),
        el('p', { class: 'field-hint', text: t('settings.backupHint') }),
        backupInfoEl,
        backupReminderEl,
        el('div', { class: 'settings-buttons' }, exportBtn, importBtn),
        fileInput,
        el('div', { class: 'settings-buttons' }, clearSavedBtn, clearReceivedBtn, clearAllBtn),
      ),
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-help-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-help-title' }, text: t('settings.help') }),
        el(
          'div',
          { class: 'settings-buttons' },
          el(
            'button',
            { class: 'btn btn-soft', attrs: { type: 'button' }, on: { click: () => ctx.openHelp() } },
            iconSpan('help', 16),
            el('span', { text: t('settings.openHelp') }),
          ),
          el(
            'button',
            { class: 'btn btn-soft', attrs: { type: 'button' }, on: { click: () => ctx.openUpdates() } },
            iconSpan('book', 16),
            el('span', { text: t('settings.openUpdates') }),
          ),
          el(
            'a',
            { class: 'btn btn-soft', attrs: { href: '#teacher' } },
            iconSpan('book', 16),
            el('span', { text: t('settings.teacherCard') }),
          ),
          el(
            'a',
            { class: 'btn btn-soft', attrs: { href: '#classroom' } },
            iconSpan('grid', 16),
            el('span', { text: t('settings.classroom') }),
          ),
          el(
            'a',
            { class: 'btn btn-soft', attrs: { href: '#radio' } },
            iconSpan('radio', 16),
            el('span', { text: t('settings.radio') }),
          ),
          el(
            'a',
            { class: 'btn btn-soft', attrs: { href: '#calendar' } },
            iconSpan('calendar', 16),
            el('span', { text: t('settings.calendar') }),
          ),
          el(
            'a',
            { class: 'btn btn-soft', attrs: { href: '#map' } },
            iconSpan('sparkle', 16),
            el('span', { text: t('settings.map') }),
          ),
          el(
            'a',
            { class: 'btn btn-soft', attrs: { href: '#journey' } },
            iconSpan('sparkle', 16),
            el('span', { text: t('settings.journey') }),
          ),
          el(
            'a',
            { class: 'btn btn-soft', attrs: { href: '#about' } },
            iconSpan('lock', 16),
            el('span', { text: t('settings.about') }),
          ),
        ),
        el('div', { class: 'settings-buttons' }, diagBtn),
        versionEl,
        el('p', { class: 'field-hint disclaimer-note', text: t('settings.disclaimerNote') }),
      ),
    ),
  );
  root.replaceChildren(section);

  const syncControls = (): void => {
    const s: Settings = store.state.settings;
    if (document.activeElement !== volumeInput) volumeInput.value = String(s.volume);
    volumeInput.style.setProperty('--val', `${s.volume}%`);
    volumeOut.textContent = String(s.volume);
    volumeInput.setAttribute('aria-valuetext', t('settings.volumeAria', { value: s.volume }));

    pauseInput.checked = s.pauseWhenHidden;
    reducedInput.checked = s.reducedMotion;
    dateInput.checked = s.showDateOnCard;
    for (const [id, input] of instrumentInputs) input.checked = s.instrument === id;
    for (const [q, btn] of qualityButtons) btn.setAttribute('aria-pressed', String(s.quality === q));
    for (const [theme, btn] of themeButtons) btn.setAttribute('aria-pressed', String(s.sceneTheme === theme));
    templateSelect.value = s.cardTemplate;
    cardQrInput.checked = s.cardQr;
    languageSelect.value = s.language;

    reducedHint.textContent = store.state.systemReducedMotion ? t('settings.systemReduced') : '';

    const savedCount = readSaved().length;
    const receivedCount = readReceived().length;
    clearSavedBtn.querySelector('span:last-child')!.textContent = t('settings.clearSaved', {
      count: savedCount,
    });
    clearReceivedBtn.querySelector('span:last-child')!.textContent = t('settings.clearReceived', {
      count: receivedCount,
    });

    const lastBackup = readLastBackup();
    if (lastBackup) {
      const days = Math.max(0, Math.floor((Date.now() - lastBackup) / 86400000));
      backupInfoEl.textContent = t('backup.lastAt', { days });
      backupReminderEl.hidden = days < 14 || savedCount < 3;
      if (!backupReminderEl.hidden) backupReminderEl.textContent = t('backup.reminder');
    } else {
      backupInfoEl.textContent = t('backup.never');
      backupReminderEl.hidden = savedCount < 3;
      if (!backupReminderEl.hidden) backupReminderEl.textContent = t('backup.reminder');
    }
    versionEl.textContent = t('settings.version', { version: __APP_VERSION__ });
  };

  const unsubscribe = store.subscribe(() => syncControls());
  syncControls();

  return () => {
    ac.abort();
    unsubscribe();
  };
}

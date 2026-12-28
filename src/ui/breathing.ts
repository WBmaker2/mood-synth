import type { ViewContext } from '../app/context';
import {
  BREATH_PATTERN_IDS,
  breathAt,
  breathPatternFromCustom,
  getBreathPattern,
  type BreathCustom,
  type BreathPattern,
  type BreathPatternId,
  type BreathPhaseKind,
} from '../domain/breathing';
import { formatLogTime } from '../i18n/format';
import { getLocale, t, type MessageKey } from '../i18n';
import { breathPatternLabel, breathPatternShort } from '../i18n/labels';
import {
  appendBreathLog,
  readBreathCustom,
  readBreathLog,
  writeBreathCustom,
  writeBreathLog,
} from '../storage/local';
import { announce, el, iconSpan, toast } from './dom';
import { isClosingAllModals, openModal, type ModalHandle } from './modal';

const PHASE_KEYS: Record<BreathPhaseKind, MessageKey> = {
  inhale: 'breath.inhale',
  holdIn: 'breath.holdIn',
  exhale: 'breath.exhale',
  holdOut: 'breath.holdOut',
};

const HINT_KEYS: Record<Exclude<BreathPatternId, 'custom'>, MessageKey> = {
  '4-6': 'breath.hint46',
  box: 'breath.hintBox',
  'long-exhale': 'breath.hintLong',
};

function customDesc(c: BreathCustom): string {
  return t('breath.customDesc', {
    inhale: c.inhale,
    holdIn: c.holdIn,
    exhale: c.exhale,
    holdOut: c.holdOut,
  });
}

function sanitizeReflection(input: string): string {
  return Array.from(input.replace(/\s+/g, ' ').trim()).slice(0, 60).join('').trim();
}

/**
 * 호흡 가이드 모달(v1.1): 패턴 3종(4-6, 박스 4-4-4-4, 긴 날숨 4-2-8), 패턴에 맞춘 패드 LFO,
 * 20초 이상 호흡하고 닫으면 선택 후기 모달을 띄워 로컬에 기록한다.
 */
export function openBreathingModal(ctx: ViewContext): void {
  const { store, engine } = ctx;
  const locale = getLocale();
  let patternId: BreathPatternId = '4-6';
  let custom: BreathCustom = readBreathCustom();
  let patternObj: BreathPattern = getBreathPattern('4-6', custom);

  const phaseEl = el('p', { class: 'breath-phase', text: t('breath.idle') });
  const countEl = el('span', { class: 'breath-count', attrs: { 'aria-hidden': 'true' } });
  const circle = el(
    'div',
    { class: 'breath-circle' },
    el('div', { class: 'breath-circle-inner' }, phaseEl, countEl),
  );
  const stage = el('div', { class: 'breath-stage' }, circle);
  const srPhase = el('p', { class: 'sr-only', attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' } });
  const hintEl = el('p', { class: 'breath-hint', text: t('breath.hint46') });
  const patternDescEl = el('p', {
    class: 'field-hint breath-pattern-desc',
    text: breathPatternLabel('4-6'),
  });

  const patternButtons = new Map<Exclude<BreathPatternId, 'custom'>, HTMLButtonElement>();
  const patternGroup = el(
    'div',
    { class: 'segmented breath-patterns', attrs: { role: 'group', 'aria-label': t('breath.patternAria') } },
    BREATH_PATTERN_IDS.map((id) => {
      const btn = el('button', {
        class: 'seg-btn',
        attrs: {
          type: 'button',
          'aria-pressed': String(id === patternId),
          'aria-label': breathPatternLabel(id),
          title: breathPatternLabel(id),
        },
        text: breathPatternShort(id),
      });
      btn.addEventListener('click', () => selectPattern(id as Exclude<BreathPatternId, 'custom'>));
      patternButtons.set(id as Exclude<BreathPatternId, 'custom'>, btn);
      return btn;
    }),
  );
  const customBtn = el(
    'button',
    {
      class: 'btn btn-soft btn-small breath-custom-btn',
      attrs: { type: 'button', id: 'breath-custom-btn', 'aria-pressed': 'false' },
    },
    iconSpan('settings', 15),
    el('span', { text: t('breath.pCustomShort') }),
  );
  customBtn.addEventListener('click', () => selectPattern('custom'));

  const customInputs: Array<{ key: keyof BreathCustom; input: HTMLInputElement; min: number }> = (
    [
      { key: 'inhale', min: 1 },
      { key: 'holdIn', min: 0 },
      { key: 'exhale', min: 1 },
      { key: 'holdOut', min: 0 },
    ] as Array<{ key: keyof BreathCustom; min: number }>
  ).map(({ key, min }) => {
    const input = el('input', {
      class: 'breath-custom-input',
      attrs: {
        type: 'number',
        id: `breath-custom-${key}`,
        min,
        max: 12,
        step: 1,
        value: custom[key],
        'aria-label': t(`breath.custom_${key}` as MessageKey),
      },
    });
    input.addEventListener('change', () => {
      const next: BreathCustom = { ...custom, [key]: Number(input.value) };
      custom = {
        inhale: Math.min(12, Math.max(1, Math.round(Number(next.inhale) || 4))),
        holdIn: Math.min(12, Math.max(0, Math.round(Number(next.holdIn) || 0))),
        exhale: Math.min(12, Math.max(1, Math.round(Number(next.exhale) || 6))),
        holdOut: Math.min(12, Math.max(0, Math.round(Number(next.holdOut) || 0))),
      };
      writeBreathCustom(custom);
      for (const item of customInputs) item.input.value = String(custom[item.key]);
      if (patternId === 'custom') {
        patternObj = breathPatternFromCustom(custom);
        engine.setBreathPattern(patternObj);
        patternDescEl.textContent = customDesc(custom);
        hintEl.textContent = t('breath.hintCustom');
        lastPhaseKey = '';
        update();
      }
    });
    return { key, input, min };
  });
  const customEditor = el(
    'div',
    { class: 'breath-custom-editor', attrs: { id: 'breath-custom-editor', hidden: true } },
    customInputs.map((item) =>
      el(
        'label',
        { class: 'breath-custom-field', attrs: { for: `breath-custom-${item.key}` } },
        el('span', { text: t(`breath.custom_${item.key}` as MessageKey) }),
        item.input,
      ),
    ),
  );

  const vibrateSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const vibrateInput = el('input', { attrs: { type: 'checkbox', id: 'breath-vibrate' } });
  vibrateInput.checked = vibrateSupported;
  const vibrateHints = el('span', {
    class: 'switch-hint',
    text: vibrateSupported ? t('breath.vibrateHint') : t('breath.vibrateUnsupported'),
  });
  const vibrateRow = el(
    'label',
    { class: 'switch-row breath-vibrate-row', attrs: { for: 'breath-vibrate', hidden: !vibrateSupported } },
    vibrateInput,
    el(
      'span',
      { class: 'switch-text' },
      el('span', { class: 'switch-title', text: t('breath.vibrate') }),
      vibrateHints,
    ),
  );
  const zenBtn = el(
    'button',
    {
      class: 'btn btn-ghost btn-small breath-zen-btn',
      attrs: { type: 'button', id: 'breath-zen-btn', 'aria-pressed': 'false' },
    },
    iconSpan('sparkle', 15),
    el('span', { text: t('breath.zen') }),
  );

  const syncInput = el('input', { attrs: { type: 'checkbox', id: 'breath-sync' } });
  const syncEnabled = engine.isSupported();
  syncInput.disabled = !syncEnabled;
  const syncHint = el('p', { class: 'field-hint', attrs: { id: 'breath-sync-hint' } });
  const syncRow = el(
    'label',
    { class: 'switch-row breath-sync-row', attrs: { for: 'breath-sync' } },
    syncInput,
    el(
      'span',
      { class: 'switch-text' },
      el('span', { class: 'switch-title', text: t('breath.syncTitle') }),
      syncHint,
    ),
  );

  // 최근 기록
  const logHost = el('div', { class: 'breath-log' });
  const renderLog = (): void => {
    const entries = readBreathLog().slice(0, 3);
    logHost.replaceChildren();
    if (entries.length === 0) {
      logHost.appendChild(el('p', { class: 'field-hint', text: t('breath.logEmpty') }));
      return;
    }
    logHost.appendChild(el('p', { class: 'section-label', text: t('breath.logTitle') }));
    logHost.appendChild(
      el(
        'ul',
        { class: 'breath-log-list' },
        entries.map((entry) => {
          const head = `${formatLogTime(locale, entry.at)} · ${t('breath.logItem', {
            pattern: breathPatternShort(entry.pattern),
            seconds: entry.seconds,
          })}`;
          return el(
            'li',
            { class: 'breath-log-item' },
            el('span', { class: 'breath-log-meta', text: head }),
            entry.note ? el('span', { class: 'breath-log-note', text: entry.note }) : null,
          );
        }),
      ),
    );
  };

  const startLabel = el('span', { text: t('breath.start') });
  const startBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'breath-toggle' } },
    startLabel,
  );
  const closeBtn = el('button', {
    class: 'btn btn-secondary',
    attrs: { type: 'button' },
    text: t('common.close'),
  });

  const body = el(
    'div',
    { class: 'breath-body' },
    el('div', { class: 'breath-mode-row' }, zenBtn, customBtn),
    stage,
    srPhase,
    hintEl,
    el(
      'div',
      { class: 'breath-pattern-block' },
      el('p', { class: 'section-label', text: t('breath.pattern') }),
      patternGroup,
      customEditor,
      patternDescEl,
    ),
    syncRow,
    vibrateRow,
    el('p', { class: 'field-hint breath-safety', text: t('breath.disclaimer') }),
    logHost,
  );

  let running = false;
  let elapsed = 0;
  let lastTick = performance.now();
  let lastPhaseKey = '';
  let modal: ModalHandle | null = null;

  const pattern = (): BreathPattern => patternObj;

  const updateSyncHint = (): void => {
    if (!syncEnabled) {
      syncHint.textContent = t('breath.noAudio');
    } else if (syncInput.checked) {
      syncHint.textContent = store.state.playing ? t('breath.syncOnPlaying') : t('breath.syncOnIdle');
    } else {
      syncHint.textContent = t('breath.syncOff');
    }
  };

  const setCircleScale = (scale: number): void => {
    circle.style.setProperty('--scale', String(scale));
  };

  const update = (): void => {
    const p = pattern();
    const reduced = store.state.reducedMotion;
    if (!running) {
      phaseEl.textContent = elapsed > 0 ? t('breath.paused') : t('breath.idle');
      countEl.textContent =
        elapsed > 0 ? t('breath.pausedHint') : t('breath.cycle', { seconds: p.cycleSeconds });
      setCircleScale(0.72);
      if (lastPhaseKey !== '') {
        lastPhaseKey = '';
        srPhase.textContent = '';
      }
      return;
    }
    const state = breathAt(p, elapsed, reduced);
    const phaseKey = `${state.phaseIndex}:${state.phase.kind}`;
    const phaseText = t(PHASE_KEYS[state.phase.kind]);
    phaseEl.textContent = phaseText;
    countEl.textContent = t('breath.secondsLeft', { seconds: Math.max(1, Math.ceil(state.remaining)) });
    setCircleScale(state.scale);
    if (phaseKey !== lastPhaseKey) {
      lastPhaseKey = phaseKey;
      srPhase.textContent = t('breath.phaseAnnounce', {
        phase: phaseText,
        seconds: state.phase.seconds,
      });
      if (vibrateSupported && vibrateInput.checked) {
        try {
          const ms = state.phase.kind === 'inhale' ? 35 : state.phase.kind === 'exhale' ? 70 : 15;
          navigator.vibrate(ms);
        } catch {
          // ignore
        }
      }
    }
  };

  const timer = window.setInterval(() => {
    if (document.hidden) {
      lastTick = performance.now();
      return;
    }
    const now = performance.now();
    if (running) elapsed += (now - lastTick) / 1000;
    lastTick = now;
    update();
  }, 80);

  function selectPattern(id: BreathPatternId): void {
    patternId = id;
    for (const [key, btn] of patternButtons) btn.setAttribute('aria-pressed', String(key === id));
    customBtn.setAttribute('aria-pressed', String(id === 'custom'));
    customEditor.hidden = id !== 'custom';
    if (id === 'custom') {
      patternObj = breathPatternFromCustom(custom);
      hintEl.textContent = t('breath.hintCustom');
      patternDescEl.textContent = customDesc(custom);
    } else {
      patternObj = getBreathPattern(id, custom);
      hintEl.textContent = t(HINT_KEYS[id]);
      patternDescEl.textContent = breathPatternLabel(id);
    }
    engine.setBreathPattern(patternObj);
    updateSyncHint();
    lastPhaseKey = '';
    update();
  }

  zenBtn.addEventListener('click', () => {
    const on = !body.classList.contains('zen');
    body.classList.toggle('zen', on);
    zenBtn.setAttribute('aria-pressed', String(on));
  });

  startBtn.addEventListener('click', () => {
    running = !running;
    lastTick = performance.now();
    startLabel.textContent = running
      ? t('breath.pause')
      : elapsed > 0
        ? t('breath.resume')
        : t('breath.start');
    startBtn.classList.toggle('btn-pulse', !running && elapsed === 0);
    if (running) {
      startBtn.classList.remove('btn-pulse');
      announce(t('breath.startAnnounce'));
    }
    update();
  });

  syncInput.addEventListener('change', () => {
    engine.setBreathSync(syncInput.checked, patternObj);
    updateSyncHint();
    if (syncInput.checked && !store.state.playing) {
      announce(t('breath.syncOnIdle'));
    }
  });

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.playing !== prev.playing && syncInput.checked) updateSyncHint();
    if (s.reducedMotion !== prev.reducedMotion) update();
  });

  closeBtn.addEventListener('click', () => modal?.close());

  const openReflection = (seconds: number, usedPattern: BreathPatternId): void => {
    const noteInput = el('input', {
      class: 'text-input',
      attrs: {
        id: 'breath-reflect-note',
        type: 'text',
        maxlength: 60,
        autocomplete: 'off',
        placeholder: t('breath.reflectPlaceholder'),
      },
    });
    const bodyEl = el(
      'div',
      { class: 'breath-reflect' },
      el('p', { text: t('breath.reflectBody', { seconds }) }),
      el('label', {
        class: 'sr-only',
        attrs: { for: 'breath-reflect-note' },
        text: t('breath.reflectPlaceholder'),
      }),
      noteInput,
    );
    let reflectModal: ModalHandle | null = null;
    const skipBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button' },
      text: t('breath.reflectSkip'),
    });
    skipBtn.addEventListener('click', () => reflectModal?.close());
    const saveBtn = el(
      'button',
      { class: 'btn btn-primary', attrs: { type: 'button', id: 'breath-reflect-save' } },
      iconSpan('check', 16),
      el('span', { text: t('breath.reflectSave') }),
    );
    saveBtn.addEventListener('click', () => {
      const entry = {
        at: Date.now(),
        pattern: usedPattern,
        seconds: Math.max(1, Math.round(seconds)),
        note: sanitizeReflection(noteInput.value),
      };
      writeBreathLog(appendBreathLog(readBreathLog(), entry));
      reflectModal?.close();
      toast(t('breath.reflectSaved'));
    });
    reflectModal = openModal({
      title: t('breath.reflectTitle'),
      body: bodyEl,
      actions: [skipBtn, saveBtn],
      className: 'modal-breath-reflect',
      initialFocus: noteInput,
    });
  };

  updateSyncHint();
  update();
  renderLog();

  modal = openModal({
    title: t('breath.title'),
    body,
    actions: [closeBtn, startBtn],
    className: 'modal-breath',
    initialFocus: startBtn,
    onClose: () => {
      window.clearInterval(timer);
      unsubscribe();
      engine.setBreathSync(false);
      const seconds = Math.round(elapsed);
      if (!isClosingAllModals() && seconds >= 20) {
        window.setTimeout(() => openReflection(seconds, patternId), 80);
      }
    },
  });
}

import type { ViewContext } from '../app/context';
import {
  BREATH_PATTERNS,
  BREATH_PATTERN_IDS,
  breathAt,
  type BreathPatternId,
  type BreathPhaseKind,
} from '../domain/breathing';
import { formatLogTime } from '../i18n/format';
import { getLocale, t, type MessageKey } from '../i18n';
import { breathPatternLabel, breathPatternShort } from '../i18n/labels';
import { appendBreathLog, readBreathLog, writeBreathLog } from '../storage/local';
import { announce, el, iconSpan, toast } from './dom';
import { isClosingAllModals, openModal, type ModalHandle } from './modal';

const PHASE_KEYS: Record<BreathPhaseKind, MessageKey> = {
  inhale: 'breath.inhale',
  holdIn: 'breath.holdIn',
  exhale: 'breath.exhale',
  holdOut: 'breath.holdOut',
};

const HINT_KEYS: Record<BreathPatternId, MessageKey> = {
  '4-6': 'breath.hint46',
  box: 'breath.hintBox',
  'long-exhale': 'breath.hintLong',
};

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

  const phaseEl = el('p', { class: 'breath-phase', text: t('breath.idle') });
  const countEl = el('span', { class: 'breath-count', attrs: { 'aria-hidden': 'true' } });
  const circle = el(
    'div',
    { class: 'breath-circle' },
    el('div', { class: 'breath-circle-inner' }, phaseEl, countEl),
  );
  const stage = el('div', { class: 'breath-stage' }, circle);
  const srPhase = el('p', { class: 'sr-only', attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' } });
  const hintEl = el('p', { class: 'breath-hint', text: t(HINT_KEYS[patternId]) });
  const patternDescEl = el('p', {
    class: 'field-hint breath-pattern-desc',
    text: breathPatternLabel(patternId),
  });

  const patternButtons = new Map<BreathPatternId, HTMLButtonElement>();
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
      btn.addEventListener('click', () => selectPattern(id));
      patternButtons.set(id, btn);
      return btn;
    }),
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
    stage,
    srPhase,
    hintEl,
    el(
      'div',
      { class: 'breath-pattern-block' },
      el('p', { class: 'section-label', text: t('breath.pattern') }),
      patternGroup,
      patternDescEl,
    ),
    syncRow,
    el('p', { class: 'field-hint', text: t('breath.disclaimer') }),
    logHost,
  );

  let running = false;
  let elapsed = 0;
  let lastTick = performance.now();
  let lastPhaseKey = '';
  let modal: ModalHandle | null = null;

  const pattern = (): (typeof BREATH_PATTERNS)[BreathPatternId] => BREATH_PATTERNS[patternId];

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
    hintEl.textContent = t(HINT_KEYS[id]);
    patternDescEl.textContent = breathPatternLabel(id);
    engine.setBreathPattern(id);
    updateSyncHint();
    lastPhaseKey = '';
    update();
  }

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
    engine.setBreathSync(syncInput.checked, patternId);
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

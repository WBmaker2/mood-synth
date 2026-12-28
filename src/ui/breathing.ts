import type { ViewContext } from '../app/context';
import { announce, el } from './dom';
import { openModal, type ModalHandle } from './modal';

const INHALE = 4;
const EXHALE = 6;
const CYCLE = INHALE + EXHALE;

function ease(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * 호흡 가이드 모달: 4초 들이쉬기 + 6초 내쉬기 원형 애니메이션.
 * 재생 중인 패드 소리를 같은 10초 주기 LFO에 맞출 수 있다.
 */
export function openBreathingModal(ctx: ViewContext): void {
  const { store, engine } = ctx;

  const phaseEl = el('p', { class: 'breath-phase', text: '준비됐어요' });
  const countEl = el('span', { class: 'breath-count', attrs: { 'aria-hidden': 'true' }, text: '10초 호흡' });
  const circle = el('div', { class: 'breath-circle' }, el('div', { class: 'breath-circle-inner' }, phaseEl, countEl));
  const stage = el('div', { class: 'breath-stage' }, circle);
  const srPhase = el('p', { class: 'sr-only', attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' } });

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
      el('span', { class: 'switch-title', text: '재생 중인 소리를 호흡에 맞추기' }),
      syncHint,
    ),
  );

  const startLabel = el('span', { text: '호흡 시작' });
  const startBtn = el('button', { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'breath-toggle' } }, startLabel);
  const closeBtn = el('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, text: '닫기' });

  const body = el(
    'div',
    { class: 'breath-body' },
    stage,
    srPhase,
    el('p', {
      class: 'breath-hint',
      text: '원이 커질 때 4초 동안 들이쉬고, 작아질 때 6초 동안 내쉬어요. 숨을 참지 않아도 괜찮아요.',
    }),
    syncRow,
    el('p', {
      class: 'field-hint',
      text: '편안한 호흡을 돕는 놀이예요. 어지럽거나 불편하면 멈춰 주세요.',
    }),
  );

  let running = false;
  let elapsed = 0;
  let lastTick = performance.now();
  let lastPhase: 'idle' | 'inhale' | 'exhale' = 'idle';
  let modal: ModalHandle | null = null;

  const updateSyncHint = (): void => {
    if (!syncEnabled) {
      syncHint.textContent = '이 브라우저에서는 소리를 낼 수 없어요.';
    } else if (syncInput.checked) {
      syncHint.textContent = store.state.playing
        ? '패드 소리가 들이쉬고 내쉴 때 천천히 커지고 작아져요.'
        : '‘기분 듣기’를 켜면 패드 소리가 호흡 주기에 맞춰 커지고 작아져요.';
    } else {
      syncHint.textContent = '켜면 패드 소리의 볼륨이 10초 호흡 주기(4초+6초)에 맞춰 천천히 오르내려요.';
    }
  };

  const setCircleScale = (scale: number): void => {
    circle.style.setProperty('--scale', String(Math.round(scale * 1000) / 1000));
  };

  const update = (): void => {
    const reduced = store.state.reducedMotion;
    if (!running) {
      phaseEl.textContent = elapsed > 0 ? '잠시 멈췄어요' : '준비됐어요';
      countEl.textContent = elapsed > 0 ? '계속하기를 눌러 주세요' : '10초 호흡';
      setCircleScale(0.72);
      if (lastPhase !== 'idle') {
        lastPhase = 'idle';
        srPhase.textContent = '';
      }
      return;
    }
    const p = elapsed % CYCLE;
    let phase: 'inhale' | 'exhale';
    let remaining: number;
    let scale: number;
    if (p < INHALE) {
      phase = 'inhale';
      remaining = Math.max(1, Math.ceil(INHALE - p));
      scale = reduced ? 1 : 0.58 + 0.42 * ease(p / INHALE);
    } else {
      phase = 'exhale';
      remaining = Math.max(1, Math.ceil(CYCLE - p));
      scale = reduced ? 0.58 : 1 - 0.42 * ease((p - INHALE) / EXHALE);
    }
    phaseEl.textContent = phase === 'inhale' ? '들이쉬세요' : '내쉬세요';
    countEl.textContent = `${remaining}초`;
    setCircleScale(scale);
    if (phase !== lastPhase) {
      lastPhase = phase;
      srPhase.textContent = phase === 'inhale' ? '들이쉬세요. 4초 동안.' : '내쉬세요. 6초 동안.';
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

  startBtn.addEventListener('click', () => {
    running = !running;
    lastTick = performance.now();
    startLabel.textContent = running ? '일시정지' : elapsed > 0 ? '계속하기' : '호흡 시작';
    startBtn.classList.toggle('btn-pulse', !running && elapsed === 0);
    if (running) {
      startBtn.classList.remove('btn-pulse');
      announce('호흡을 시작해요. 원이 커질 때 들이쉬고 작아질 때 내쉬어요.');
    }
    update();
  });

  syncInput.addEventListener('change', () => {
    engine.setBreathSync(syncInput.checked);
    updateSyncHint();
    if (syncInput.checked && !store.state.playing) {
      announce('소리를 호흡에 맞추도록 준비했어요. 기분 듣기를 켜면 함께 움직여요.');
    }
  });

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.playing !== prev.playing && syncInput.checked) updateSyncHint();
    if (s.reducedMotion !== prev.reducedMotion) update();
  });

  closeBtn.addEventListener('click', () => modal?.close());

  updateSyncHint();
  update();

  modal = openModal({
    title: '호흡 가이드',
    body,
    actions: [closeBtn, startBtn],
    className: 'modal-breath',
    initialFocus: startBtn,
    onClose: () => {
      window.clearInterval(timer);
      unsubscribe();
      engine.setBreathSync(false);
    },
  });
}

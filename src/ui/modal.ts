import { append, el, iconSpan } from './dom';

export interface ModalOptions {
  title: string;
  body?: Node | string;
  actions?: Node[];
  dismissible?: boolean;
  onClose?: () => void;
  className?: string;
  initialFocus?: HTMLElement | null;
}

export interface ModalHandle {
  close(): void;
  root: HTMLElement;
  bodyEl: HTMLElement;
}

const openModals: ModalHandle[] = [];
let modalSeq = 0;

function overlayRoot(): HTMLElement {
  let node = document.getElementById('overlay-root');
  if (!node) {
    node = el('div', { attrs: { id: 'overlay-root' } });
    document.body.appendChild(node);
  }
  return node;
}

function appRoot(): HTMLElement | null {
  return document.getElementById('app');
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (node) =>
      !node.hasAttribute('hidden') &&
      node.getAttribute('aria-hidden') !== 'true' &&
      node.getClientRects().length > 0,
  );
}

function syncInert(): void {
  const app = appRoot();
  if (!app) return;
  const inert = openModals.length > 0;
  if (inert) app.setAttribute('inert', '');
  else app.removeAttribute('inert');
}

/** 접근 가능한 모달: 포커스 트랩, Esc 닫기, 배경 inert, 이전 포커스 복원. */
export function openModal(opts: ModalOptions): ModalHandle {
  const dismissible = opts.dismissible !== false;
  const titleId = `modal-title-${(modalSeq += 1)}`;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const closeBtn = el(
    'button',
    {
      class: 'modal-close',
      attrs: { type: 'button', 'aria-label': '닫기' },
      on: { click: () => handle.close() },
    },
    iconSpan('x', 20),
  );
  if (!dismissible) closeBtn.hidden = true;

  const title = el('h2', { class: 'modal-title', attrs: { id: titleId }, text: opts.title });
  const bodyEl = el('div', { class: 'modal-body' });
  if (opts.body instanceof Node) bodyEl.appendChild(opts.body);
  else if (typeof opts.body === 'string') bodyEl.appendChild(el('p', { text: opts.body }));

  const actionsEl = el('div', { class: 'modal-actions' });
  if (opts.actions && opts.actions.length > 0) append(actionsEl, opts.actions);

  const dialog = el(
    'div',
    {
      class: `modal ${opts.className ?? ''}`.trim(),
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: -1 },
    },
    el('div', { class: 'modal-head' }, title, closeBtn),
    bodyEl,
    actionsEl,
  );
  if (!opts.actions || opts.actions.length === 0) actionsEl.hidden = true;

  const backdrop = el('div', { class: 'modal-backdrop' }, dialog);
  const root = overlayRoot();

  let closed = false;
  const onKeyDown = (event: KeyboardEvent) => {
    if (openModals[openModals.length - 1] !== handle) return;
    if (event.key === 'Escape') {
      if (dismissible) {
        event.preventDefault();
        event.stopPropagation();
        handle.close();
      }
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusableIn(dialog);
    if (items.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  const handle: ModalHandle = {
    root: backdrop,
    bodyEl,
    close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeyDown, true);
      const index = openModals.indexOf(handle);
      if (index >= 0) openModals.splice(index, 1);
      backdrop.remove();
      syncInert();
      if (opener && document.contains(opener)) {
        try {
          opener.focus({ preventScroll: true });
        } catch {
          // ignore
        }
      }
      opts.onClose?.();
    },
  };

  document.addEventListener('keydown', onKeyDown, true);
  root.appendChild(backdrop);
  openModals.push(handle);
  syncInert();

  const initial =
    opts.initialFocus && dialog.contains(opts.initialFocus)
      ? opts.initialFocus
      : (focusableIn(dialog).find((node) => node !== closeBtn) ?? focusableIn(dialog)[0] ?? dialog);
  try {
    initial.focus({ preventScroll: true });
  } catch {
    dialog.focus();
  }

  return handle;
}

let closingAllModals = false;

/** closeAllModals()로 닫히는 중인지(라우트 전환 등). 사용자가 닫은 경우와 구분할 때 쓴다. */
export function isClosingAllModals(): boolean {
  return closingAllModals;
}

/** 열려 있는 모달이 하나라도 있는지(전역 단축키가 입력/모달을 가로채지 않도록). */
export function isModalOpen(): boolean {
  return openModals.length > 0;
}

/** 라우트 전환 등에서 열린 모달을 모두 닫는다(확인 대화상자는 false로 마무리). */
export function closeAllModals(): void {
  closingAllModals = true;
  try {
    for (const handle of [...openModals].reverse()) handle.close();
  } finally {
    closingAllModals = false;
  }
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

/** 2차 확인 대화상자. 취소/Esc/배경 닫기 → false, 확인 → true. */
export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let result = false;
    const cancelBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button' },
      text: opts.cancelLabel ?? '취소',
      on: {
        click: () => {
          result = false;
          handle.close();
        },
      },
    });
    const confirmBtn = el('button', {
      class: `btn ${opts.danger ? 'btn-danger' : 'btn-primary'}`,
      attrs: { type: 'button' },
      text: opts.confirmLabel,
      on: {
        click: () => {
          result = true;
          handle.close();
        },
      },
    });
    const body = el(
      'div',
      { class: 'confirm-body' },
      el('p', { class: 'confirm-message', text: opts.message }),
    );
    const handle: ModalHandle = openModal({
      title: opts.title,
      body,
      actions: [cancelBtn, confirmBtn],
      className: 'modal-confirm',
      initialFocus: opts.danger ? cancelBtn : confirmBtn,
      onClose: () => {
        resolve(result);
      },
    });
  });
}

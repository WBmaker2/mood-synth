import { icon, type IconName } from './icons';

export type Child = Node | string | number | null | undefined | false | Child[];

type EventMap = {
  [K in keyof HTMLElementEventMap]?: (ev: HTMLElementEventMap[K]) => void;
};

export interface Props {
  class?: string;
  text?: string;
  /** 신뢰된 정적 HTML 문자열 전용. 사용자 입력에는 절대 쓰지 않는다. */
  html?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  dataset?: Record<string, string>;
  on?: EventMap;
}

export function append(parent: Node, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(parent, child);
    else if (child instanceof Node) parent.appendChild(child);
    else parent.appendChild(document.createTextNode(String(child)));
  }
}

/** textContent 기반 DOM 생성 헬퍼. 사용자 입력은 항상 텍스트로만 들어간다. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props) {
    if (props.class) node.className = props.class;
    if (props.text !== undefined) node.textContent = props.text;
    if (props.html !== undefined) node.innerHTML = props.html;
    if (props.attrs) {
      for (const [key, value] of Object.entries(props.attrs)) {
        if (value === false || value === null || value === undefined) continue;
        if (value === true) node.setAttribute(key, '');
        else node.setAttribute(key, String(value));
      }
    }
    if (props.dataset) {
      for (const [key, value] of Object.entries(props.dataset)) node.dataset[key] = value;
    }
    if (props.on) {
      for (const [key, fn] of Object.entries(props.on)) {
        if (typeof fn === 'function') node.addEventListener(key, fn as EventListener);
      }
    }
  }
  append(node, children);
  return node;
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function mount(parent: Node, ...children: Child[]): void {
  clear(parent);
  append(parent, children);
}

export function setAttr(
  node: Element,
  name: string,
  value: string | number | boolean | null | undefined,
): void {
  if (value === false || value === null || value === undefined) node.removeAttribute(name);
  else if (value === true) node.setAttribute(name, '');
  else node.setAttribute(name, String(value));
}

export function iconSpan(name: IconName, size = 18): HTMLElement {
  const span = el('span', { class: 'btn-icon' });
  span.appendChild(icon(name, size));
  return span;
}

/** 신뢰된 정적 SVG 마크(브랜드 로고). */
export const BRAND_MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs><linearGradient id="bm-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2a6b"/><stop offset="0.6" stop-color="#7a4a8f"/><stop offset="1" stop-color="#f39a78"/></linearGradient><linearGradient id="bm-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c8"/><stop offset="1" stop-color="#ff8b74"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#bm-bg)"/><circle cx="30" cy="26" r="11.5" fill="url(#bm-sun)"/><path d="M49 9l2.2 6.3 6.3 2.2-6.3 2.2L49 26l-2.2-6.3L40.5 17.5l6.3-2.2z" fill="#fffaf0"/><path d="M8 44c7-6 13 6 20 0s13 6 20 0 13 6 20 0" fill="none" stroke="#a9e0fa" stroke-width="3.4" stroke-linecap="round"/><path d="M8 54c7-5 13 5 20 0s13 5 20 0 13 5 20 0" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".9"/></svg>';

function ensureRegion(id: string, tag: 'div'): HTMLElement {
  let node = document.getElementById(id);
  if (!node) {
    node = document.createElement(tag);
    node.id = id;
    document.body.appendChild(node);
  }
  return node;
}

/** 화면 낭독기 전용 polite 안내(같은 문장도 다시 읽히도록 잠시 비운 뒤 넣는다). */
export function announce(message: string): void {
  const region = ensureRegion('sr-live', 'div');
  region.className = 'sr-only';
  region.setAttribute('aria-live', 'polite');
  region.setAttribute('aria-atomic', 'true');
  region.textContent = '';
  window.setTimeout(() => {
    region.textContent = message;
  }, 40);
}

export interface ToastOptions {
  /** 실행 취소처럼 토스트 안에 둘 버튼 이름. 지정하면 6.5초 동안 유지된다. */
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
}

/** 화면 아래 토스트 + 스크린리더 안내. actionLabel이 있으면 버튼이 달린다. */
export function toast(message: string, opts: ToastOptions = {}): void {
  const region = ensureRegion('toast-region', 'div');
  region.className = 'toast-region';
  region.setAttribute('role', 'presentation');
  const hasAction = Boolean(opts.actionLabel && opts.onAction);
  const item = el('div', { class: hasAction ? 'toast has-action' : 'toast' });
  item.appendChild(el('span', { class: 'toast-text', text: message }));
  let timer = 0;
  const dismiss = (): void => {
    window.clearTimeout(timer);
    item.classList.add('toast-out');
    window.setTimeout(() => item.remove(), 260);
  };
  if (hasAction) {
    const action = el('button', {
      class: 'toast-action',
      attrs: { type: 'button' },
      text: opts.actionLabel ?? '',
    });
    action.addEventListener('click', () => {
      dismiss();
      opts.onAction?.();
    });
    item.appendChild(action);
  }
  region.appendChild(item);
  while (region.children.length > 3) region.firstElementChild?.remove();
  timer = window.setTimeout(dismiss, opts.duration ?? (hasAction ? 6500 : 3200));
  announce(opts.actionLabel ? `${message} ‘${opts.actionLabel}’ 버튼이 있어요.` : message);
}

/** 클립보드 복사: Clipboard API → execCommand 대체. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 권한 거부 등 → 대체 경로
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'clipboard-proxy';
    ta.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function fmtDateShort(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function fmtDateFull(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export function fmtDateDots(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/** 로컬 날짜 키 YYYY-MM-DD */
export function dateKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

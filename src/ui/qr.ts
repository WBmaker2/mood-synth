import qrcode from 'qrcode-generator';
import { t } from '../i18n';
import { copyText, el, iconSpan, toast } from './dom';
import { openModal } from './modal';

const QUIET_ZONE = 4;

/** 공유 링크를 QR 코드 캔버스로 그린다(흰 배경·검정 모듈·조용한 여백 4모듈). */
export function drawQrCanvas(text: string, size = 248): HTMLCanvasElement {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const total = count + QUIET_ZONE * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.className = 'qr-canvas';
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#0a0d1a';
  const cell = size / total;
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (!qr.isDark(row, col)) continue;
      const x = Math.floor((col + QUIET_ZONE) * cell);
      const y = Math.floor((row + QUIET_ZONE) * cell);
      const x2 = Math.floor((col + QUIET_ZONE + 1) * cell);
      const y2 = Math.floor((row + QUIET_ZONE + 1) * cell);
      ctx.fillRect(x, y, Math.max(1, x2 - x), Math.max(1, y2 - y));
    }
  }
  return canvas;
}

/** QR 모달: 링크 QR + 링크 복사 버튼. `drawQrCanvas`를 직접 테스트·재사용할 수 있다. */
export function openQrModal(url: string, opts: { title?: string } = {}): void {
  const qrWrap = el('div', { class: 'qr-wrap' });
  try {
    const canvas = drawQrCanvas(url, 264);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', t('qr.alt'));
    qrWrap.appendChild(canvas);
  } catch {
    qrWrap.appendChild(el('p', { class: 'field-hint', text: t('qr.failed') }));
  }
  const urlEl = el('code', { class: 'qr-url', text: url });
  const copyBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'qr-copy-btn' } },
    iconSpan('copy', 16),
    el('span', { text: t('qr.copyLink') }),
  );
  copyBtn.addEventListener('click', () => {
    void copyText(url).then((ok) => toast(ok ? t('qr.copied') : t('qr.failed')));
  });
  const body = el(
    'div',
    { class: 'qr-body' },
    qrWrap,
    el('p', { class: 'field-hint', text: t('qr.intro') }),
    urlEl,
    el('div', { class: 'qr-actions' }, copyBtn),
  );
  openModal({ title: opts.title ?? t('qr.title'), body, className: 'modal-qr' });
}

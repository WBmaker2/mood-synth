import qrcode from 'qrcode-generator';

export interface QrDrawOptions {
  dark?: string;
  light?: string;
  quiet?: number;
  /** QR 뒤 배경을 채울지(카드에서는 모서리 둥근 흰 판을 직접 그린 뒤 false로 쓴다) */
  fillBackground?: boolean;
}

/**
 * QR 코드를 지정한 캔버스 컨텍스트의 (x, y, size×size) 영역에 그린다.
 * qrcode-generator(MIT)로 오프라인 생성한다. 실패하면 false.
 */
export function drawQrToCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  opts: QrDrawOptions = {},
): boolean {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const quiet = opts.quiet ?? 4;
    const total = count + quiet * 2;
    if (opts.fillBackground !== false) {
      ctx.fillStyle = opts.light ?? '#ffffff';
      ctx.fillRect(x, y, size, size);
    }
    const cell = size / total;
    ctx.fillStyle = opts.dark ?? '#0a0d1a';
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (!qr.isDark(row, col)) continue;
        const x1 = x + Math.round((col + quiet) * cell);
        const y1 = y + Math.round((row + quiet) * cell);
        const x2 = x + Math.round((col + quiet + 1) * cell);
        const y2 = y + Math.round((row + quiet + 1) * cell);
        ctx.fillRect(x1, y1, Math.max(1, x2 - x1), Math.max(1, y2 - y1));
      }
    }
    return true;
  } catch {
    return false;
  }
}

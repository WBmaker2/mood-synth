import { moodLine } from '../domain/name';
import { AXES, clampAxis } from '../domain/recipe';
import type { AxisKey, CardTemplate, Locale, MoodRecipe, SceneTheme } from '../domain/types';
import { renderScene } from '../visual/mood-scene';
import { weatherLabel, weatherOf } from '../visual/palette';
import { dateStamp, downloadBlob, formatDateDots } from './download';
import { drawQrToCanvas } from './qr-draw';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

const SERIF = '"AppleMyungjo", "Nanum Myeongjo", "Noto Serif KR", ui-serif, Georgia, serif';
const SANS =
  '"Apple SD Gothic Neo", "Pretendard", "Malgun Gothic", "Noto Sans KR", system-ui, -apple-system, sans-serif';

export interface CardOptions {
  name: string;
  date?: Date | null;
  sceneTime?: number;
  locale?: Locale;
  template?: CardTemplate;
  note?: string;
  qrUrl?: string;
  theme?: SceneTheme;
}

const CARD_LABELS: Record<Locale, { today: string; disclaimer: string; brand: string }> = {
  ko: {
    today: '오늘의 기분',
    disclaimer: '재미와 표현을 위한 기분 놀이 · 의학적 진단이나 치료가 아니에요',
    brand: 'Mood Synth · 기분 합성기',
  },
  en: {
    today: "Today's mood",
    disclaimer: 'A mood play for fun and expression · Not medical diagnosis or therapy',
    brand: 'Mood Synth',
  },
  ja: {
    today: '今日の気分',
    disclaimer: '楽しさと表現のための気分あそび · 医学的な診断や治療ではありません',
    brand: 'Mood Synth · 気分シンセサイザー',
  },
};

const AXIS_LABELS: Record<Locale, Record<AxisKey, string>> = {
  ko: { energy: '에너지', temperature: '온도', brightness: '밝기', weight: '무게' },
  en: { energy: 'Energy', temperature: 'Warmth', brightness: 'Brightness', weight: 'Weight' },
  ja: { energy: 'エネルギー', temperature: '温度', brightness: '明るさ', weight: '重さ' },
};

export function cardFilename(date: Date = new Date()): string {
  return `mood-synth_${dateStamp(date)}.png`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: number,
  family: string,
): number {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const lines: string[] = [];
  let current = '';
  const chars = Array.from(clean);
  for (const ch of chars) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) return lines;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && lines.join('').length < clean.length) {
    const last = lines[maxLines - 1]!;
    const trimmed = Array.from(last);
    while (trimmed.length > 0 && ctx.measureText(`${trimmed.join('')}…`).width > maxWidth) trimmed.pop();
    lines[maxLines - 1] = `${trimmed.join('')}…`;
  }
  return lines;
}

/** 장면을 둥근 사각형 창 안에 그린다(카드 템플릿 공용). */
function drawSceneWindow(
  ctx: CanvasRenderingContext2D,
  recipe: MoodRecipe,
  sceneTime: number,
  theme: SceneTheme,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const temp = document.createElement('canvas');
  temp.width = Math.max(2, Math.round(w));
  temp.height = Math.max(2, Math.round(h));
  const tctx = temp.getContext('2d');
  if (!tctx) return;
  renderScene(tctx, recipe, sceneTime, 'high', theme);
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.drawImage(temp, x, y, w, h);
  ctx.restore();
}

function drawQrPlate(
  ctx: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  size: number,
  plate: string,
  dark: string,
  radius: number,
): void {
  ctx.save();
  ctx.fillStyle = plate;
  roundRectPath(ctx, x, y, size, size, radius);
  ctx.fill();
  ctx.restore();
  const inset = Math.round(size * 0.07);
  drawQrToCanvas(ctx, url, x + inset, y + inset, size - inset * 2, {
    dark,
    quiet: 2,
    fillBackground: false,
  });
}

function drawPills(
  ctx: CanvasRenderingContext2D,
  recipe: MoodRecipe,
  locale: Locale,
  x: number,
  y: number,
  totalW: number,
  opts: { h: number; dark?: boolean },
): void {
  const gap = 14;
  const w = (totalW - gap * 3) / 4;
  const labels = AXIS_LABELS[locale] ?? AXIS_LABELS.ko;
  AXES.forEach((axis, i) => {
    const px = x + i * (w + gap);
    ctx.fillStyle = opts.dark ? 'rgba(42, 33, 24, 0.07)' : 'rgba(255, 255, 255, 0.12)';
    roundRectPath(ctx, px, y, w, opts.h, 18);
    ctx.fill();
    ctx.strokeStyle = opts.dark ? 'rgba(42, 33, 24, 0.16)' : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const value = clampAxis(recipe[axis.key]);
    ctx.textAlign = 'left';
    ctx.font = `500 22px ${SANS}`;
    ctx.fillStyle = opts.dark ? 'rgba(42, 33, 24, 0.66)' : 'rgba(255, 255, 255, 0.74)';
    ctx.fillText(labels[axis.key], px + 18, y + opts.h * 0.64);
    ctx.textAlign = 'right';
    ctx.font = `700 27px ${SANS}`;
    ctx.fillStyle = opts.dark ? '#2a2118' : '#ffffff';
    ctx.fillText(String(value), px + w - 18, y + opts.h * 0.66);
  });
}

function drawClassic(
  ctx: CanvasRenderingContext2D,
  recipe: MoodRecipe,
  opts: CardOptions,
  locale: Locale,
  labels: (typeof CARD_LABELS)[Locale],
): void {
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const margin = 76;
  const contentW = W - margin * 2;
  const theme = opts.theme ?? 'hill';
  const qrUrl = opts.qrUrl;

  renderScene(ctx, recipe, opts.sceneTime ?? 9.5, 'high', theme);

  const topScrim = ctx.createLinearGradient(0, 0, 0, 190);
  topScrim.addColorStop(0, 'rgba(5, 8, 20, 0.5)');
  topScrim.addColorStop(1, 'rgba(5, 8, 20, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 190);

  const scrim = ctx.createLinearGradient(0, H * 0.42, 0, H);
  scrim.addColorStop(0, 'rgba(5, 8, 20, 0)');
  scrim.addColorStop(0.45, 'rgba(5, 8, 20, 0.62)');
  scrim.addColorStop(1, 'rgba(5, 8, 20, 0.95)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, H * 0.42, W, H * 0.58);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 38px ${SERIF}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Mood Synth', margin, 96);
  ctx.fillStyle = '#ffd479';
  ctx.fillText('✦', margin + ctx.measureText('Mood Synth').width + 14, 96);

  const pillLabel = weatherLabel(weatherOf(recipe), locale);
  ctx.font = `600 26px ${SANS}`;
  const pillW = ctx.measureText(pillLabel).width + 44;
  const pillX = W - margin - pillW;
  ctx.fillStyle = 'rgba(8, 10, 24, 0.42)';
  roundRectPath(ctx, pillX, 58, pillW, 52, 26);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.textAlign = 'center';
  ctx.fillText(pillLabel, pillX + pillW / 2, 92);

  ctx.textAlign = 'left';
  ctx.font = `600 28px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
  ctx.fillText(labels.today, margin, 884);

  const name = opts.name || '무드';
  const nameMaxW = qrUrl ? contentW - 196 : contentW;
  const nameSize = fitFont(ctx, name, nameMaxW, 116, 40, 600, SERIF);
  ctx.font = `600 ${nameSize}px ${SERIF}`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 4;
  ctx.fillText(name, margin, 1000);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const pillW2 = qrUrl ? contentW - 188 : contentW;
  drawPills(ctx, recipe, locale, margin, 1084, pillW2, { h: 68 });
  if (qrUrl) {
    drawQrPlate(ctx, qrUrl, W - margin - 166, 1050, 166, '#ffffff', '#0a0d1a', 22);
  }

  ctx.textAlign = 'left';
  ctx.font = `500 26px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
  if (opts.date) ctx.fillText(formatDateDots(opts.date), margin, 1236);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.fillText(labels.brand, W - margin, 1236);

  ctx.textAlign = 'left';
  let disclaimerSize = 24;
  ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  while (disclaimerSize > 15 && ctx.measureText(labels.disclaimer).width > contentW) {
    disclaimerSize -= 1;
    ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.fillText(labels.disclaimer, margin, 1308);
}

function drawMinimal(
  ctx: CanvasRenderingContext2D,
  recipe: MoodRecipe,
  opts: CardOptions,
  locale: Locale,
  labels: (typeof CARD_LABELS)[Locale],
): void {
  const W = CARD_WIDTH;
  const margin = 64;
  const contentW = W - margin * 2;
  const theme = opts.theme ?? 'hill';

  renderScene(ctx, recipe, opts.sceneTime ?? 9.5, 'high', theme);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 36px ${SERIF}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Mood Synth', margin + 12, 92);
  ctx.fillStyle = '#ffd479';
  ctx.fillText('✦', margin + 12 + ctx.measureText('Mood Synth').width + 12, 92);

  const panelX = margin;
  const panelY = 688;
  const panelW = contentW;
  const panelH = 600;
  ctx.fillStyle = 'rgba(8, 10, 24, 0.74)';
  roundRectPath(ctx, panelX, panelY, panelW, panelH, 40);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const pad = 44;
  const innerX = panelX + pad;
  const innerW = panelW - pad * 2;
  const qrSize = 168;
  const qrUrl = opts.qrUrl;
  const textW = qrUrl ? innerW - qrSize - 28 : innerW;

  ctx.textAlign = 'left';
  ctx.font = `600 26px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fillText(labels.today, innerX, panelY + 74);

  const name = opts.name || '무드';
  const nameSize = fitFont(ctx, name, textW, 104, 40, 600, SERIF);
  ctx.font = `600 ${nameSize}px ${SERIF}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name, innerX, panelY + 172);

  const line = moodLine(recipe, locale);
  const lineSize = fitFont(ctx, line, textW, 30, 20, 500, SANS);
  ctx.font = `500 ${lineSize}px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
  ctx.fillText(line, innerX, panelY + 232);

  drawPills(ctx, recipe, locale, innerX, panelY + 286, textW, { h: 70 });

  if (qrUrl) {
    drawQrPlate(ctx, qrUrl, panelX + panelW - pad - qrSize, panelY + 58, qrSize, '#ffffff', '#0a0d1a', 20);
  }

  ctx.textAlign = 'left';
  ctx.font = `500 25px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  if (opts.date) ctx.fillText(formatDateDots(opts.date), innerX, panelY + 438);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.fillText(labels.brand, panelX + panelW - pad, panelY + 438);

  ctx.textAlign = 'left';
  let disclaimerSize = 21;
  ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  while (disclaimerSize > 14 && ctx.measureText(labels.disclaimer).width > innerW) {
    disclaimerSize -= 1;
    ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.fillText(labels.disclaimer, innerX, panelY + panelH - 36);
}

function drawDiary(
  ctx: CanvasRenderingContext2D,
  recipe: MoodRecipe,
  opts: CardOptions,
  locale: Locale,
  labels: (typeof CARD_LABELS)[Locale],
): void {
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const margin = 72;
  const contentW = W - margin * 2;
  const theme = opts.theme ?? 'hill';
  const ink = '#2a2118';

  // 종이 배경
  ctx.fillStyle = '#f5efe1';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(42, 33, 24, 0.14)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 28, 28, W - 56, H - 56, 30);
  ctx.stroke();

  // 장면 창
  drawSceneWindow(ctx, recipe, opts.sceneTime ?? 9.5, theme, margin, margin, contentW, 540, 28);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 34px ${SERIF}`;
  ctx.fillStyle = ink;
  ctx.fillText('Mood Synth', margin + 4, 692);
  ctx.fillStyle = '#c98a2b';
  ctx.fillText('✦', margin + 4 + ctx.measureText('Mood Synth').width + 12, 692);
  ctx.textAlign = 'right';
  ctx.font = `500 25px ${SANS}`;
  ctx.fillStyle = 'rgba(42, 33, 24, 0.62)';
  const weather = weatherLabel(weatherOf(recipe), locale);
  const dateText = opts.date ? `${formatDateDots(opts.date)} · ` : '';
  ctx.fillText(`${dateText}${weather}`, W - margin, 692);

  ctx.textAlign = 'left';
  ctx.font = `600 24px ${SANS}`;
  ctx.fillStyle = 'rgba(42, 33, 24, 0.56)';
  ctx.fillText(labels.today, margin + 4, 742);

  const name = opts.name || '무드';
  const nameSize = fitFont(ctx, name, contentW - 180, 104, 40, 600, SERIF);
  ctx.font = `600 ${nameSize}px ${SERIF}`;
  ctx.fillStyle = ink;
  ctx.fillText(name, margin + 4, 836);

  // 메모(있으면 최대 3줄) 아니면 관찰 문장
  const note = (opts.note ?? '').trim();
  ctx.font = `500 31px ${SANS}`;
  ctx.fillStyle = 'rgba(42, 33, 24, 0.76)';
  const lines = note
    ? wrapLines(ctx, note, contentW - 180, 3)
    : wrapLines(ctx, moodLine(recipe, locale), contentW - 180, 2);
  lines.forEach((line, i) => ctx.fillText(line, margin + 4, 890 + i * 44));

  const qrUrl = opts.qrUrl;
  const pillsW = qrUrl ? contentW - 180 : contentW;
  drawPills(ctx, recipe, locale, margin, 1024, pillsW, { h: 64, dark: true });
  if (qrUrl) {
    drawQrPlate(ctx, qrUrl, W - margin - 146, 1008, 146, '#ffffff', '#2a2118', 18);
    ctx.strokeStyle = 'rgba(42, 33, 24, 0.16)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, W - margin - 146, 1008, 146, 146, 18);
    ctx.stroke();
  }

  ctx.textAlign = 'left';
  ctx.font = `500 25px ${SANS}`;
  ctx.fillStyle = 'rgba(42, 33, 24, 0.64)';
  ctx.fillText(labels.brand, margin + 4, 1248);

  let disclaimerSize = 22;
  ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  while (disclaimerSize > 14 && ctx.measureText(labels.disclaimer).width > contentW) {
    disclaimerSize -= 1;
    ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  }
  ctx.fillStyle = 'rgba(42, 33, 24, 0.54)';
  ctx.fillText(labels.disclaimer, margin + 4, 1300);
}

/**
 * 1080×1350 세로형 기분 카드 캔버스를 만든다.
 * 템플릿(classic/minimal/diary)에 따라 레이아웃이 달라지고, QR 주소가 있으면 오프라인 QR을 그린다.
 * 메모는 diary 템플릿에만 들어간다.
 */
export function renderCardCanvas(recipe: MoodRecipe, opts: CardOptions): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('카드 캔버스를 만들 수 없어요.');
  const locale: Locale = opts.locale ?? 'ko';
  const labels = CARD_LABELS[locale] ?? CARD_LABELS.ko;
  const template = opts.template ?? 'classic';
  if (template === 'minimal') drawMinimal(ctx, recipe, opts, locale, labels);
  else if (template === 'diary') drawDiary(ctx, recipe, opts, locale, labels);
  else drawClassic(ctx, recipe, opts, locale, labels);
  return canvas;
}

/** 카드 캔버스를 PNG Blob으로 만든다. */
export async function cardToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, 'image/png');
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new Error('카드 이미지를 만들지 못했어요.');
  return blob;
}

/** 카드를 PNG Blob으로 내려받는다. */
export async function downloadCard(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  downloadBlob(await cardToBlob(canvas), filename);
}

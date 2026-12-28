import { AXES, clampAxis } from '../domain/recipe';
import type { Locale, MoodRecipe } from '../domain/types';
import { renderScene } from '../visual/mood-scene';
import { weatherLabel, weatherOf } from '../visual/palette';
import { dateStamp, downloadBlob, formatDateDots } from './download';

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

/**
 * 1080×1350 세로형 기분 카드 캔버스를 만든다.
 * 현재 장면을 정지 프레임으로 캡처하고 이름·축 값·날짜·면책 문구를 얹는다. 메모는 넣지 않는다.
 */
export function renderCardCanvas(recipe: MoodRecipe, opts: CardOptions): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('카드 캔버스를 만들 수 없어요.');
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const margin = 76;
  const contentW = W - margin * 2;

  const locale: Locale = opts.locale ?? 'ko';
  const labels = CARD_LABELS[locale] ?? CARD_LABELS.ko;

  // 1) 장면 정지 프레임
  renderScene(ctx, recipe, opts.sceneTime ?? 9.5, 'high');

  // 2) 위쪽 로고 가독성 스크림
  const topScrim = ctx.createLinearGradient(0, 0, 0, 190);
  topScrim.addColorStop(0, 'rgba(5, 8, 20, 0.5)');
  topScrim.addColorStop(1, 'rgba(5, 8, 20, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 190);

  // 3) 하단 텍스트 스크림
  const scrim = ctx.createLinearGradient(0, H * 0.42, 0, H);
  scrim.addColorStop(0, 'rgba(5, 8, 20, 0)');
  scrim.addColorStop(0.45, 'rgba(5, 8, 20, 0.62)');
  scrim.addColorStop(1, 'rgba(5, 8, 20, 0.95)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, H * 0.42, W, H * 0.58);

  // 4) 상단 로고 + 날씨 알약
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

  // 5) 라벨
  ctx.textAlign = 'left';
  ctx.font = `600 28px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
  ctx.fillText(labels.today, margin, 884);

  // 6) 이름 (20자까지 자동 축소)
  const name = opts.name || '무드';
  const nameSize = fitFont(ctx, name, contentW, 116, 40, 600, SERIF);
  ctx.font = `600 ${nameSize}px ${SERIF}`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 4;
  ctx.fillText(name, margin, 1000);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // 7) 축 알약 4개
  const gap = 16;
  const pillW2 = (contentW - gap * 3) / 4;
  const pillY = 1084;
  const pillH = 68;
  AXES.forEach((axis, i) => {
    const x = margin + i * (pillW2 + gap);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    roundRectPath(ctx, x, pillY, pillW2, pillH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const value = clampAxis(recipe[axis.key]);
    ctx.textAlign = 'left';
    ctx.font = `500 24px ${SANS}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillText(axis.label, x + 22, pillY + 43);
    ctx.textAlign = 'right';
    ctx.font = `700 28px ${SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(value), x + pillW2 - 22, pillY + 44);
  });

  // 8) 날짜·로고 줄
  ctx.textAlign = 'left';
  ctx.font = `500 26px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
  if (opts.date) ctx.fillText(formatDateDots(opts.date), margin, 1222);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.fillText(labels.brand, W - margin, 1222);

  // 9) 면책 문구
  ctx.textAlign = 'left';
  let disclaimerSize = 24;
  ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  while (disclaimerSize > 15 && ctx.measureText(labels.disclaimer).width > contentW) {
    disclaimerSize -= 1;
    ctx.font = `500 ${disclaimerSize}px ${SANS}`;
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.fillText(labels.disclaimer, margin, 1300);

  return canvas;
}

/** 카드를 PNG Blob으로 내려받는다. */
export async function downloadCard(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, 'image/png');
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new Error('카드 이미지를 만들지 못했어요.');
  downloadBlob(blob, filename);
}

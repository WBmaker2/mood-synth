import type { CardTemplate, MoodRecipe, SceneTheme } from '../domain/types';
import { renderScene } from '../visual/mood-scene';
import { dateStamp, downloadBlob } from './download';

export type WallpaperSize = 'phone' | 'desktop';

export interface WallpaperOptions {
  size: WallpaperSize;
  theme?: SceneTheme;
  sceneTime?: number;
}

export interface WallpaperDimensions {
  width: number;
  height: number;
}

export const WALLPAPER_DIMENSIONS: Record<WallpaperSize, WallpaperDimensions> = {
  phone: { width: 1170, height: 2532 },
  desktop: { width: 1920, height: 1080 },
};

export function wallpaperFilename(date: Date = new Date(), size: WallpaperSize = 'phone'): string {
  return `mood-synth-wallpaper_${size}_${dateStamp(date)}.png`;
}

/** 장면을 지정한 크기의 배경 이미지 캔버스로 그린다. 모서리에 작은 브랜드 표시만 넣는다. */
export function renderWallpaperCanvas(recipe: MoodRecipe, opts: WallpaperOptions): HTMLCanvasElement {
  const dims = WALLPAPER_DIMENSIONS[opts.size] ?? WALLPAPER_DIMENSIONS.phone;
  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('배경 이미지 캔버스를 만들 수 없어요.');
  renderScene(ctx, recipe, opts.sceneTime ?? 9.5, 'high', opts.theme ?? 'hill');
  const scale = Math.min(dims.width, dims.height);
  ctx.font = `600 ${Math.round(scale * 0.022)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 12;
  const pad = Math.round(scale * 0.035);
  ctx.fillText('Mood Synth ✦', dims.width - pad, dims.height - pad);
  return canvas;
}

export async function downloadWallpaper(
  recipe: MoodRecipe,
  opts: WallpaperOptions,
  date: Date = new Date(),
): Promise<void> {
  const canvas = renderWallpaperCanvas(recipe, opts);
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, 'image/png');
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new Error('배경 이미지를 만들지 못했어요.');
  downloadBlob(blob, wallpaperFilename(date, opts.size));
}

/** 템플릿 이름(테스트·UI 공용). */
export const CARD_TEMPLATE_IDS: readonly CardTemplate[] = ['classic', 'minimal', 'diary'];

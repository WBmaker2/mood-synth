import type { MoodRecipe, SceneTheme } from '../domain/types';
import { renderScene } from '../visual/mood-scene';
import { sceneGradient } from '../visual/palette';
import { el } from './dom';

/**
 * 목록 타일용 장면 스냅샷 썸네일. 그라데이션 배경 위에 저해상도 Canvas 장면을 그린다.
 * (캔버스를 만들 수 없으면 그라데이션만 남는다.)
 */
export function moodThumb(
  recipe: MoodRecipe,
  className = 'mood-thumb',
  theme: SceneTheme = 'hill',
): HTMLElement {
  const wrap = el('div', { class: className, attrs: { 'aria-hidden': 'true' } });
  wrap.style.setProperty('background', sceneGradient(recipe));
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 170;
    canvas.className = 'mood-thumb-canvas';
    const ctx = canvas.getContext('2d');
    if (ctx) {
      renderScene(ctx, recipe, 6.5 + (recipe.seed % 7), 'low', theme);
      wrap.appendChild(canvas);
    }
  } catch {
    // 그라데이션 배경만 사용
  }
  return wrap;
}

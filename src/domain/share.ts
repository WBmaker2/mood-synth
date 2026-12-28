import { clampAxis, clampSeed, roundShareValue } from './recipe';
import type { MoodRecipe } from './types';

export const SHARE_VERSION = 1;

/**
 * 공유 코드: `#m=1.<energy>.<temperature>.<brightness>.<weight>.<seed36>`
 * 축은 5 단위로 반올림, 시드는 36진수. 메모·이름·시각은 넣지 않는다.
 */
export function encodeShare(recipe: MoodRecipe): string {
  const e = roundShareValue(clampAxis(recipe.energy));
  const t = roundShareValue(clampAxis(recipe.temperature));
  const b = roundShareValue(clampAxis(recipe.brightness));
  const w = roundShareValue(clampAxis(recipe.weight));
  const seed = clampSeed(recipe.seed);
  return `#m=${SHARE_VERSION}.${e}.${t}.${b}.${w}.${seed.toString(36)}`;
}

/** 해시(또는 `m=...`)를 검증해 레시피로 되돌린다. 형식이 어긋나면 null. */
export function decodeShare(hash: string): MoodRecipe | null {
  if (typeof hash !== 'string') return null;
  let body = hash.trim();
  if (body.startsWith('#')) body = body.slice(1);
  if (!body.startsWith('m=')) return null;
  const parts = body.slice(2).split('.');
  if (parts.length !== 6) return null;
  const [version, energy, temperature, brightness, weight, seedText] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  if (version !== String(SHARE_VERSION)) return null;

  const axes = [energy, temperature, brightness, weight];
  const values: number[] = [];
  for (const text of axes) {
    if (!/^\d{1,3}$/.test(text)) return null;
    const value = Number(text);
    if (!Number.isInteger(value) || value < 0 || value > 100) return null;
    values.push(value);
  }

  if (!/^[0-9a-z]{1,4}$/i.test(seedText)) return null;
  const seed = parseInt(seedText, 36);
  if (!Number.isFinite(seed) || seed < 0 || seed > 65535) return null;

  return {
    energy: values[0]!,
    temperature: values[1]!,
    brightness: values[2]!,
    weight: values[3]!,
    seed,
  };
}

/** 현재 페이지 주소(origin+pathname+search)에 공유 해시를 붙인 전체 링크. */
export function buildShareUrl(href: string, recipe: MoodRecipe): string {
  const url = new URL(href);
  url.hash = encodeShare(recipe);
  return url.toString();
}

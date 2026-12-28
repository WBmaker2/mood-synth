import { mixRecipes } from './mix';
import { clampAxis, clampSeed, roundShareValue } from './recipe';
import { decodeShare } from './share';
import type { MoodRecipe } from './types';

export const RELAY_VERSION = 1;

function recipeToken(recipe: MoodRecipe): string {
  const e = roundShareValue(clampAxis(recipe.energy));
  const t = roundShareValue(clampAxis(recipe.temperature));
  const b = roundShareValue(clampAxis(recipe.brightness));
  const w = roundShareValue(clampAxis(recipe.weight));
  const seed = clampSeed(recipe.seed);
  return `${e}.${t}.${b}.${w}.${seed.toString(36)}`;
}

function parseToken(token: string): MoodRecipe | null {
  const decoded = decodeShare(`#m=1.${token}`);
  if (decoded) return decoded;
  const parts = token.split('.');
  if (parts.length !== 5) return null;
  const [energy, temperature, brightness, weight, seedText] = parts as [
    string,
    string,
    string,
    string,
    string,
  ];
  const values: number[] = [];
  for (const text of [energy, temperature, brightness, weight]) {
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

export interface RelayPayload {
  mine: MoodRecipe;
  reply: MoodRecipe;
}

/** 기분 릴레이 코드: `#r=1.<내 레시피 5필드>.<친구 레시피 5필드>` */
export function encodeRelay(mine: MoodRecipe, reply: MoodRecipe): string {
  return `#r=${RELAY_VERSION}.${recipeToken(mine)}.${recipeToken(reply)}`;
}

export function decodeRelay(hash: string): RelayPayload | null {
  if (typeof hash !== 'string') return null;
  let body = hash.trim();
  if (body.startsWith('#')) body = body.slice(1);
  if (!body.startsWith('r=')) return null;
  const parts = body.slice(2).split('.');
  if (parts.length !== 11) return null;
  if (parts[0] !== String(RELAY_VERSION)) return null;
  const mine = parseToken(parts.slice(1, 6).join('.'));
  const reply = parseToken(parts.slice(6, 11).join('.'));
  if (!mine || !reply) return null;
  return { mine, reply };
}

/** 릴레이의 두 기분을 평균 낸 "우리 사이 기분". */
export function relayMix(payload: RelayPayload): MoodRecipe {
  return mixRecipes(payload.mine, payload.reply, 'average');
}

export function buildRelayUrl(href: string, mine: MoodRecipe, reply: MoodRecipe): string {
  const url = new URL(href);
  url.hash = encodeRelay(mine, reply);
  return url.toString();
}

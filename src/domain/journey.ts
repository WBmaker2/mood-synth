import { clampAxis, clampSeed, roundShareValue } from './recipe';
import { hashSeed } from './rng';
import type { MoodRecipe } from './types';

export const JOURNEY_VERSION = 1;
export const JOURNEY_MIN_WAYPOINTS = 2;
export const JOURNEY_MAX_WAYPOINTS = 5;
export const JOURNEY_SEGMENT_OPTIONS: readonly number[] = [20, 30, 60];

function token(recipe: MoodRecipe): string {
  return [
    roundShareValue(clampAxis(recipe.energy)),
    roundShareValue(clampAxis(recipe.temperature)),
    roundShareValue(clampAxis(recipe.brightness)),
    roundShareValue(clampAxis(recipe.weight)),
    clampSeed(recipe.seed).toString(36),
  ].join('.');
}

function parseRecipeToken(text: string): MoodRecipe | null {
  const parts = text.split('.');
  if (parts.length !== 5) return null;
  const [energy, temperature, brightness, weight, seedText] = parts as [
    string,
    string,
    string,
    string,
    string,
  ];
  const values: number[] = [];
  for (const raw of [energy, temperature, brightness, weight]) {
    if (!/^\d{1,3}$/.test(raw)) return null;
    const value = Number(raw);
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

export interface JourneyPayload {
  segmentSec: number;
  waypoints: MoodRecipe[];
}

/** 기분 여정 코드: `#j=1.<구간초>.<레시피>_<레시피>...` (2~5개) */
export function encodeJourney(waypoints: readonly MoodRecipe[], segmentSec = 30): string {
  const list = waypoints.slice(0, JOURNEY_MAX_WAYPOINTS).map(token).join('_');
  const seg = JOURNEY_SEGMENT_OPTIONS.includes(Math.round(segmentSec)) ? Math.round(segmentSec) : 30;
  return `#j=${JOURNEY_VERSION}.${seg}.${list}`;
}

export function decodeJourney(hash: string): JourneyPayload | null {
  if (typeof hash !== 'string') return null;
  let body = hash.trim();
  if (body.startsWith('#')) body = body.slice(1);
  if (!body.startsWith('j=')) return null;
  const parts = body.slice(2).split('.');
  if (parts.length < 4) return null;
  if (parts[0] !== String(JOURNEY_VERSION)) return null;
  const seg = Number(parts[1]);
  if (!Number.isInteger(seg) || seg < 4 || seg > 600) return null;
  const waypoints: MoodRecipe[] = [];
  for (const text of parts.slice(2).join('.').split('_')) {
    const recipe = parseRecipeToken(text);
    if (!recipe) return null;
    waypoints.push(recipe);
  }
  if (waypoints.length < JOURNEY_MIN_WAYPOINTS || waypoints.length > JOURNEY_MAX_WAYPOINTS) return null;
  return { segmentSec: seg, waypoints };
}

export function buildJourneyUrl(href: string, waypoints: readonly MoodRecipe[], segmentSec = 30): string {
  const url = new URL(href);
  url.hash = encodeJourney(waypoints, segmentSec);
  return url.toString();
}

function smoothstep(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function lerpAxis(a: number, b: number, k: number): number {
  return clampAxis(a + (b - a) * k);
}

/**
 * 여정 재생 시각(초)에 해당하는 기분 레시피.
 * 각 기분은 구간의 70%를 머문 뒤 마지막 30%에서 다음 기분으로 부드럽게 보간된다.
 * once=false(반복)이면 마지막 기분에서 첫 기분으로 이어진다.
 */
export function journeyRecipeAt(
  waypoints: readonly MoodRecipe[],
  elapsedSec: number,
  segmentSec: number,
  loop = false,
): MoodRecipe | null {
  if (waypoints.length === 0) return null;
  if (waypoints.length === 1) return { ...waypoints[0]! };
  const seg = Math.max(4, segmentSec);
  const total = seg * waypoints.length;
  let t = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  if (loop) {
    t = t % total;
  } else if (t >= total) {
    return { ...waypoints[waypoints.length - 1]! };
  }
  const idx = Math.min(waypoints.length - 1, Math.floor(t / seg));
  const within = (t - idx * seg) / seg;
  const current = waypoints[idx]!;
  let next: MoodRecipe | null = null;
  if (within > 0.7) {
    if (idx < waypoints.length - 1) next = waypoints[idx + 1]!;
    else if (loop) next = waypoints[0]!;
  }
  if (!next) return { ...current };
  const k = smoothstep((within - 0.7) / 0.3);
  return {
    energy: lerpAxis(current.energy, next.energy, k),
    temperature: lerpAxis(current.temperature, next.temperature, k),
    brightness: lerpAxis(current.brightness, next.brightness, k),
    weight: lerpAxis(current.weight, next.weight, k),
    seed: current.seed,
  };
}

export function journeyDuration(waypointCount: number, segmentSec: number): number {
  return Math.max(0, waypointCount) * Math.max(4, segmentSec);
}

/** 저장 기분(또는 레시피 목록)에서 여정의 기본 시드를 곁들인 새 시드(코드용)를 만든다. */
export function journeySeed(waypoints: readonly MoodRecipe[]): number {
  return hashSeed(waypoints.map((w) => w.seed).join('-'), 'journey') % 65536;
}

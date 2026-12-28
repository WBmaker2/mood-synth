import { decodeShare, encodeShare } from '../domain/share';
import type { MoodRecipe, ViewId } from '../domain/types';

export type Route =
  | { view: 'studio' | 'list' | 'calendar' | 'received' | 'teacher' | 'settings' }
  | { view: 'share'; recipe: MoodRecipe; code: string }
  | { view: 'studio'; invalidShare: true };

const NAMED_VIEWS: readonly Exclude<ViewId, 'share'>[] = [
  'studio',
  'list',
  'calendar',
  'received',
  'teacher',
  'settings',
];

export function routeHash(view: Exclude<ViewId, 'share'>): string {
  return `#${view}`;
}

/** 해시 라우터. 공유 해시가 잘못되면 기본 기분 + invalidShare 배너를 나타낸다. */
export function parseRoute(hash: string): Route {
  const raw = (hash ?? '').trim();
  const body = raw.startsWith('#') ? raw.slice(1) : raw;

  if (body === '') return { view: 'studio' };

  if (body.startsWith('m=')) {
    const recipe = decodeShare(raw);
    if (recipe) return { view: 'share', recipe, code: encodeShare(recipe) };
    return { view: 'studio', invalidShare: true };
  }

  if ((NAMED_VIEWS as readonly string[]).includes(body)) {
    return { view: body as Exclude<ViewId, 'share'> };
  }

  return { view: 'studio' };
}

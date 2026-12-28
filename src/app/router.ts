import { decodeJourney, type JourneyPayload } from '../domain/journey';
import { decodeRelay, type RelayPayload } from '../domain/relay';
import { decodeShare, encodeShare } from '../domain/share';
import type { MoodRecipe } from '../domain/types';

export type NamedView =
  | 'studio'
  | 'list'
  | 'calendar'
  | 'received'
  | 'teacher'
  | 'classroom'
  | 'radio'
  | 'about'
  | 'settings'
  | 'map'
  | 'journey'
  | 'relay';

export type Route =
  | { view: Exclude<NamedView, 'journey' | 'relay'> }
  | { view: 'journey'; payload?: JourneyPayload }
  | { view: 'relay'; payload?: RelayPayload }
  | { view: 'share'; recipe: MoodRecipe; code: string }
  | { view: 'studio'; invalidShare: true };

const NAMED_VIEWS: readonly NamedView[] = [
  'studio',
  'list',
  'calendar',
  'received',
  'teacher',
  'classroom',
  'radio',
  'about',
  'settings',
  'map',
  'journey',
  'relay',
];

export function routeHash(view: NamedView): string {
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

  if (body.startsWith('r=')) {
    const payload = decodeRelay(raw);
    if (payload) return { view: 'relay', payload };
    return { view: 'studio', invalidShare: true };
  }

  if (body.startsWith('j=')) {
    const payload = decodeJourney(raw);
    if (payload) return { view: 'journey', payload };
    return { view: 'studio', invalidShare: true };
  }

  if (body === 'journey') return { view: 'journey' };
  if (body === 'relay') return { view: 'relay' };

  if ((NAMED_VIEWS as readonly string[]).includes(body)) {
    return { view: body as Exclude<NamedView, 'journey' | 'relay'> };
  }

  return { view: 'studio' };
}

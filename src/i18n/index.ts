import type { Locale } from '../domain/types';
import { ko } from './messages/ko';

export type MessageKey = keyof typeof ko;
export type MessageTable = Record<MessageKey, string>;
type PartialTable = Partial<Record<MessageKey, string>>;

/** 언어 선택지(각 언어의 자기 이름). */
export const LOCALE_OPTIONS: ReadonlyArray<{ id: Locale; label: string }> = [
  { id: 'ko', label: '한국어' },
  { id: 'en', label: 'English' },
  { id: 'ja', label: '日本語' },
];

export function isLocale(value: unknown): value is Locale {
  return value === 'ko' || value === 'en' || value === 'ja';
}

let current: Locale = 'ko';
const tables: Partial<Record<Locale, PartialTable>> = { ko };

export function getLocale(): Locale {
  return current;
}

function applyLang(): void {
  if (typeof document !== 'undefined') document.documentElement.lang = current;
}

/** 언어를 불러오고 전환한다. en/ja 사전은 처음 쓸 때만 지연 로딩한다. */
export async function loadLocale(next: Locale): Promise<void> {
  if (next !== 'ko' && !tables[next]) {
    try {
      if (next === 'en') {
        const mod = await import('./messages/en');
        tables.en = mod.en;
      } else {
        const mod = await import('./messages/ja');
        tables.ja = mod.ja;
      }
    } catch {
      tables[next] = {};
    }
  }
  current = next;
  applyLang();
}

/** 번역 문자열. 없는 키는 한국어 → 키 이름 순으로 대체한다. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const table = tables[current] ?? ko;
  let text = table[key] ?? ko[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

/** 테스트용: 언어별 사전 원본. */
export function dictionaryFor(locale: Locale): PartialTable {
  return tables[locale] ?? ko;
}

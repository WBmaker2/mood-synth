import type { Locale } from '../domain/types';

const TAGS: Record<Locale, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' };

export function localeTag(locale: Locale): string {
  return TAGS[locale] ?? 'ko-KR';
}

/** "2026년 12월" / "December 2026" / "2026年12月" */
export function formatMonthLabel(locale: Locale, year: number, monthIndex: number): string {
  try {
    return new Intl.DateTimeFormat(localeTag(locale), {
      year: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(year, monthIndex, 1)));
  } catch {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  }
}

/** "12월 28일" / "December 28" / "12月28日" */
export function formatMonthDay(locale: Locale, monthIndex: number, day: number): string {
  try {
    return new Intl.DateTimeFormat(localeTag(locale), {
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2024, monthIndex, day)));
  } catch {
    return `${monthIndex + 1}/${day}`;
  }
}

/** "2026년 12월 28일" / "December 28, 2026" / "2026年12月28日" */
export function formatFullDate(locale: Locale, ts: number): string {
  try {
    return new Intl.DateTimeFormat(localeTag(locale), {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

/** 일요일부터 토요일까지 짧은 요일 이름. */
export function weekdayShortNames(locale: Locale): string[] {
  const out: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    try {
      out.push(
        new Intl.DateTimeFormat(localeTag(locale), { weekday: 'short', timeZone: 'UTC' }).format(
          new Date(Date.UTC(2024, 0, 7 + i)),
        ),
      );
    } catch {
      out.push(['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][i]!);
    }
  }
  return out;
}

/** 짧은 날짜: "12. 28." / "12/28" / "12/28" */
export function formatShortDate(locale: Locale, ts: number): string {
  try {
    return new Intl.DateTimeFormat(localeTag(locale), { month: 'numeric', day: 'numeric' }).format(
      new Date(ts),
    );
  } catch {
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
}

/** 날짜+시각: 호흡 기록 등에 사용 */
export function formatLogTime(locale: Locale, ts: number): string {
  try {
    return new Intl.DateTimeFormat(localeTag(locale), {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

/** 시간 표시: 05:00, 12:34 (분:초) */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

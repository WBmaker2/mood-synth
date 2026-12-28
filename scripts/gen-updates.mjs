#!/usr/bin/env node
/**
 * docs/UPDATELOG.md → src/content/updates.ts 생성기.
 * `--check`를 붙이면 파일이 최신인지 확인만 하고, 다르면 종료 코드 1을 돌려준다.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const logPath = join(root, 'docs', 'UPDATELOG.md');
const outPath = join(root, 'src', 'content', 'updates.ts');

const markdown = readFileSync(logPath, 'utf8');
const entries = [];
let current = null;
let lastItem = null;

for (const rawLine of markdown.split(/\r?\n/)) {
  const line = rawLine.replace(/\s+$/, '');
  const dateHeading = /^##\s+(\d{4}-\d{2}-\d{2})\s*$/.exec(line);
  if (dateHeading) {
    current = { date: dateHeading[1], items: [] };
    entries.push(current);
    lastItem = null;
    continue;
  }
  if (/^#\s/.test(line)) {
    current = null;
    lastItem = null;
    continue;
  }
  if (!current) continue;
  const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
  if (bullet) {
    const text = bullet[1].trim();
    current.items.push(text);
    lastItem = text;
  } else if (lastItem && /^\s{2,}\S/.test(line)) {
    // 이어지는 줄은 앞 항목에 붙인다.
    const idx = current.items.lastIndexOf(lastItem);
    current.items[idx] = `${current.items[idx]} ${line.trim()}`;
    lastItem = current.items[idx];
  } else if (line.trim() === '') {
    lastItem = null;
  }
}

const sorted = entries
  .filter((entry) => entry.items.length > 0)
  .sort((a, b) => a.date.localeCompare(b.date));

const data = sorted
  .map(
    (entry) =>
      `  {\n    date: ${JSON.stringify(entry.date)},\n    items: [\n${entry.items
        .map((item) => `      ${JSON.stringify(item)},`)
        .join('\n')}\n    ],\n  },`,
  )
  .join('\n');

const output = `export interface UpdateEntry {
  date: string;
  items: string[];
}

/** 이 파일은 scripts/gen-updates.mjs가 docs/UPDATELOG.md에서 자동 생성합니다. 직접 고치지 마세요. */
export const UPDATES: UpdateEntry[] = [
${data}
];

/** 날짜 오름차순 정렬본. */
export function sortedUpdates(): UpdateEntry[] {
  return [...UPDATES].sort((a, b) => a.date.localeCompare(b.date));
}
`;

const check = process.argv.includes('--check');
if (check) {
  let existing = '';
  try {
    existing = readFileSync(outPath, 'utf8');
  } catch {
    existing = '';
  }
  if (existing !== output) {
    console.error('src/content/updates.ts가 docs/UPDATELOG.md와 다릅니다. `npm run updates`를 실행하세요.');
    process.exit(1);
  }
  console.log(`updates:check OK (${sorted.length} dates, ${sorted.reduce((n, e) => n + e.items.length, 0)} items)`);
} else {
  writeFileSync(outPath, output, 'utf8');
  console.log(`updates generated: ${sorted.length} dates, ${sorted.reduce((n, e) => n + e.items.length, 0)} items`);
}

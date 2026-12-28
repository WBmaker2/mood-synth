#!/usr/bin/env node
/** 초기 전송 예산 검사: dist/index.html + 진입 JS/CSS의 gzip 합계가 90KB 이하인지 확인한다. */
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const indexPath = join(dist, 'index.html');
if (!existsSync(indexPath)) {
  console.error('dist/index.html이 없습니다. 먼저 `npm run build`를 실행하세요.');
  process.exit(1);
}
const html = readFileSync(indexPath, 'utf8');
const gz = (buffer) => gzipSync(buffer, { level: 9 }).length;

// index.html이 직접 참조하는 진입 스크립트·스타일시트(modulepreload 포함)만 센다.
const refs = new Set();
for (const match of html.matchAll(/(?:src|href)="\.\/([^"?#]+\.(?:js|css))"/g)) refs.add(match[1]);
// Vite가 진입 청크를 preload하는 link도 포함
for (const match of html.matchAll(/href="\.\/([^"?#]+\.js)"/g)) refs.add(match[1]);

const rows = [{ name: 'index.html', bytes: gz(Buffer.from(html)) }];
let total = rows[0].bytes;
for (const file of [...refs].sort()) {
  const full = join(dist, file);
  if (!existsSync(full)) continue;
  const bytes = gz(readFileSync(full));
  rows.push({ name: file, bytes });
  total += bytes;
}
const BUDGET = 90 * 1024;
for (const row of rows) {
  console.log(`${(row.bytes / 1024).toFixed(1).padStart(7)} KB  ${row.name}`);
}
console.log(`${(total / 1024).toFixed(1).padStart(7)} KB  total initial gzip (budget ${(BUDGET / 1024).toFixed(0)} KB)`);
if (total > BUDGET) {
  console.error(`초기 전송 예산 초과: ${(total / 1024).toFixed(1)} KB > ${(BUDGET / 1024).toFixed(0)} KB`);
  process.exit(1);
}

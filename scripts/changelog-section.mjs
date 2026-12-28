#!/usr/bin/env node
/** CHANGELOG.md에서 특정 버전 섹션을 표준 출력으로 꺼낸다(릴리스 노트용). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = process.argv[2];
if (!version) {
  console.error('사용법: node scripts/changelog-section.mjs X.Y.Z');
  process.exit(1);
}
const lines = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').split(/\r?\n/);
const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
if (start === -1) {
  console.error(`CHANGELOG.md에서 [${version}] 섹션을 찾지 못했습니다.`);
  process.exit(1);
}
let end = lines.length;
for (let i = start + 1; i < lines.length; i += 1) {
  if (lines[i].startsWith('## [')) {
    end = i;
    break;
  }
}
process.stdout.write(`${lines.slice(start, end).join('\n').trim()}\n`);

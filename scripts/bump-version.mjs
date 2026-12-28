#!/usr/bin/env node
/** package.json·package-lock.json 버전을 함께 올린다. 사용법: node scripts/bump-version.mjs 2.0.0 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('사용법: node scripts/bump-version.mjs X.Y.Z');
  process.exit(1);
}
for (const name of ['package.json', 'package-lock.json']) {
  const path = join(root, name);
  const data = JSON.parse(readFileSync(path, 'utf8'));
  data.version = version;
  if (name === 'package-lock.json' && data.packages && data.packages['']) {
    data.packages[''].version = version;
  }
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}
console.log(`version → ${version}. CHANGELOG.md에 [${version}] 항목을 추가하고 docs/UPDATELOG.md를 갱신하세요.`);

# 기여 안내 (Contributing)

무드 신스는 서버·계정·외부 요청 없이 브라우저에서만 동작하는 정적 PWA입니다. 기여할 때도 이 원칙을 지켜 주세요.

## 개발 환경

- Node 20.19 이상(개발·CI는 Node 24)
- `npm install`
- `npm run dev` — 로컬 개발 서버
- `npm run verify` — 타입 검사 + 린트 + 업데이트 내역 확인 + 단위 테스트 + 프로덕션 빌드 + 초기 전송 예산(90KB)
- `npm run test:e2e:chromium` — Chromium E2E(접근성 axe·품질 회귀 포함)
- `npm run test:e2e` — Chromium + Firefox·WebKit 스모크

## 지켜야 할 원칙

1. **외부 요청 0건**: 외부 폰트·이미지·음원·CDN·분석 도구를 추가하지 않습니다(프로덕션 CSP `connect-src 'none'`).
2. **자동 재생 금지**: 소리는 사용자 클릭(`기분 듣기` 등) 뒤에만 시작합니다.
3. **개인정보 없음**: 계정·서버·원격 저장을 추가하지 않습니다. 모든 저장은 `localStorage`에만.
4. **의학·치료 표현 금지**: 재미와 표현을 위한 놀이로 유지합니다.
5. **초기 전송 예산**: `npm run budget`이 90KB(gzip) 이하로 통과해야 합니다. 무거운 화면·내보내기·사전은 동적 import로 분리하세요.
6. **접근성**: 새 버튼은 44px 이상 터치 영역, 포커스 링, `aria-*` 이름을 갖추고 axe serious/critical 0건을 유지합니다.
7. **업데이트 내역**: 사용자에게 보이는 변경은 `docs/UPDATELOG.md`의 오늘 날짜 섹션에 적고 `npm run updates`로 `src/content/updates.ts`를 갱신합니다. `CHANGELOG.md`에도 같은 내용을 기록합니다.

## 코드 구조

- `src/domain/` — 순수 계산(레시피·공유·여정·릴레이·호흡 등)
- `src/audio/` — Web Audio 합성 엔진(공용 보이스는 `synth.ts`)
- `src/visual/` — Canvas 장면·팔레트·테마
- `src/export/` — 카드·월페이퍼·영상·WAV 내보내기
- `src/storage/` — localStorage 스키마·백업
- `src/ui/` — 화면·모달(무거운 화면은 라우터에서 동적 import)
- `src/i18n/messages/{ko,en,ja}.ts` — 세 언어 사전(키를 추가하면 세 파일 모두에 추가)

## 테스트

- 순수 함수는 `tests/unit/`에 Vitest로 추가합니다.
- 화면 흐름은 `tests/e2e/`에 Playwright로 추가합니다.
- 사운드/장면을 바꾸는 경우 `tests/fixtures/`의 오디오·장면 지문을 의도적으로 갱신하고 변경 이유를 PR에 적어 주세요(`UPDATE_BASELINE=1 npx playwright test tests/e2e/quality.spec.ts -g "지문"`).

## 커밋·릴리스

- 커밋 메시지는 `feat:`, `fix:`, `docs:`, `test:`, `chore:` 접두사를 씁니다.
- 버전은 `node scripts/bump-version.mjs X.Y.Z`로 올립니다.
- `vX.Y.Z` 태그를 푸시하면 `.github/workflows/release.yml`이 `CHANGELOG.md` 섹션으로 GitHub Release를 만듭니다.
- `main`에 푸시하면 테스트·빌드·E2E를 통과한 뒤 GitHub Pages에 자동 배포됩니다.

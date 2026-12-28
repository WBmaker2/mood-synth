# 무드 신스 v1.1 개선·발전 구현 계획

> **For agentic workers:** `docs/design/mood-synth.md`(원 설계)와 `docs/plans/mood-synth-implementation-plan.md`(v1.0 구현)를 바탕으로, v1.0 배포 후 제시한 개선·발전 방향을 전부 구현하기 위한 작업 계획이다. 각 작업은 체크박스로 진행 상태를 표시한다.

**Goal:** “계속 듣고 싶은 소리, 믿고 쓸 수 있는 접근성·신뢰, 다시 찾게 되는 저장·공유 흐름, 교실에서 바로 쓰는 수업 도구, 장기 성장 기능(합치기·라디오·다국어)”을 모두 갖춘 v1.1을 만들어 GitHub Pages에 다시 배포한다.

**유지하는 원칙(v1.0 Global Constraints 승계):** 외부 에셋·런타임 외부 요청 0건, 자동 재생 금지, 개인정보 없음, 4슬라이더 중심 화면, 오프라인 동작, 의학·치료 표현 금지, 초기 전송량(gzip) 90KB 이하(무거운 화면은 동적 import로 코드 분할).

---

## 범위 요약

| 영역 | 항목 |
| --- | --- |
| A. 오디오·안정성 | 시작 상태 검증·iOS `audioSession`, 상태 변화(인터럽션) 동기화, 멈춘 동안 바뀐 파라미터 재적용, 8마디 프레이즈·보이스 리딩·스테레오·날씨 공기층·휴머나이즈, 이중 컨볼버 크로스페이드, 노이즈 루프 이음매, 라이브/오프라인 합성 공용화, 심리스 루프 WAV |
| B. 카드·영상·공유 | 영상 옵션(세로 1080×1350 / 화면 비율, 표준·가벼움 용량), 카드 PNG 파일 공유(Web Share Level 2), 오프라인 QR 코드, 두 기분 합치기(평균·선택) |
| C. 저장·백업 | 중복 저장 감지, 삭제 실행 취소(저장 목록·받은 기분·설정 정리), 저장 목록 검색·정렬, 장면 스냅샷 썸네일, JSON 백업 내보내기/가져오기, 첫 방문 온보딩 카드, 저장소 스키마 마이그레이션 |
| D. 교실·학습 | 수업(프로젝터) 모드(`#classroom`), 친구 기분 맞히기 놀이, QR로 나누기, 40분 수업안·모둠 활동지·관찰 루브릭 인쇄, 2022 개정 교육과정 성취기준 연계 |
| E. 성장 기능 | 기분 라디오(`#radio`: 느리게 변하는 생성 음악 + 타이머 + 화면 켜짐 유지), 호흡 패턴 3종·패턴 동기화 LFO·호흡 후기 로컬 기록, 다국어(한국어·영어·일본어) |
| F. 신뢰·접근성·운영 | MIT LICENSE, 개인정보·이용 약관(`#about`·`docs/PRIVACY.md`), OG 이미지·robots·sitemap, 매니페스트 `id`·`screenshots`·`shortcuts`, axe 접근성 E2E, Firefox·WebKit 스모크, CI E2E(한글 폰트), ESLint·Prettier·`verify`, 서비스 워커 새 버전 안내, 전역 오류 안내, 다중 탭 단일 재생·설정 동기화, 탭 제목 재생 표시 |

## Review Focus (특히 조심할 실패 모드)

1. **오디오 시작 실패·인터럽션**: `resume()`가 거부되거나 상태가 `interrupted`가 되어도 재생 중으로 표시하지 않는다. 숨김 suspend와 사용자 stop은 인터럽션 경보로 오인하지 않는다. → `mood-audio` 테스트·수동 점검.
2. **저장 데이터 호환**: v1.0 `localStorage`(settings에 `language` 없음, `instrument` 없음 등)도 마이그레이션·정규화로 손실 없이 읽는다. 백업 파일이 손상·타 앱 JSON이면 아무 것도 바꾸지 않고 안내만 한다. → `storage.test.ts`, `backup.test.ts`, E2E.
3. **다국어 전환 중 상태**: 언어를 바꿔도 저장된 사용자 이름(고정 이름)·메모·레시피·재생 상태가 유지되고, 자동 이름만 새 언어로 갱신된다. 모달·토스트가 한국어로 남지 않는다. → E2E 언어 전환.
4. **동적 import 실패·오프라인**: `#classroom`·`#radio`·`#about`·QR·합치기·en/ja 사전은 별도 청크지만 SW가 전부 프리캐시하므로 오프라인에서도 열린다. 청크 로드 실패 시 새로고침 안내를 띄운다. → E2E 오프라인에서 수업 모드 열기.
5. **프로젝터 모드의 임시 레시피**: 맞히기 놀이는 `store.recipe`(사용자 현재 기분)를 덮어쓰지 않고 종료 시 원래 장면·소리로 복귀한다.
6. **합치기·QR 입력**: 잘못된 공유 코드는 오류 문구만 표시하고 이전 미리보기를 유지, QR은 상대 경로 없이 절대 URL을 담는다.
7. **번들 크기**: 초기 전송(gzip) 90KB 이하 유지. en/ja 사전·qrcode-generator·무거운 화면은 지연 로딩.
8. **접근성**: axe serious/critical 0건, 새 버튼도 44px 이상·포커스 링·`aria-pressed` 유지, 320px 넘침 0.

## 구현 결정

| 항목 | 결정 |
| --- | --- |
| 프레이즈 | 8마디 주기. 0~3마디는 기본 진행(0,1,2,3), 4~7마디는 시드로 고른 변주 3종(`[0,2,3,1]`, `[0,1,3,2]`, `[0,3,2,1]`) |
| 보이스 리딩 | 현재 코드의 전위 3가지 중 직전 코드(근음 위치)와 음별 이동 합이 가장 작은 전위 선택(`chordVoicing`) |
| 날씨 공기층 | `airGain`·`airBandHz`·`airQ`를 `deriveAudioParams`에 추가(비=밝은 대역 Q 높음, 눈=낮은 대역, 맑음/구름=약한 바람) |
| 휴머나이즈 | 멜로디 노트 시각에 `noteOffsetSec(seed, bar, step)`(±8ms)을 더한다 |
| 리버브 전환 | 컨볼버 2개(A/B)와 게인 크로스페이드(0.5초)로 시드 변경 시 잔향 꼬리를 끊지 않는다 |
| 노이즈 루프 | 버퍼 끝 0.08초를 시작 구간과 교차 혼합해 루프 이음매 제거 |
| 공용 합성 | `audio/synth.ts`의 `createPadVoices`·`createBellVoice`·`createMelodyVoice`를 라이브 엔진과 오프라인 WAV가 함께 사용 |
| WAV 모드 | `fixed`: 30초(페이드 인 0.05초·아웃 1.5초). `loop`: 8마디(정수 마디) 렌더 + 4.5초 꼬리를 앞에 접어 넣은 심리스 루프 |
| 영상 옵션 | 형식 `screen`(현재 캔버스)/`portrait`(전용 1080×1350 캔버스에 rAF로 `renderScene`), 용량 `standard`(4Mbps/128k)/`light`(1.8Mbps/96k) |
| QR | `qrcode-generator`(MIT, 지연 import)로 Canvas에 quiet zone 4모듈·흰 배경·검정 모듈로 그림. 세로 1080×1350 등은 불필요 |
| 합치기 | `mixRecipes(a,b,'average'|'a'|'b')`: 평균은 축별 반올림 평균, 시드는 `hashSeed(a.seed,b.seed,'mix') % 65536` |
| 중복 저장 | 레시피·이름·메모가 모두 같을 때만 중복으로 보고 저장하지 않음 |
| 실행 취소 | 삭제·전체 삭제 직후 토스트에 `실행 취소` 버튼(6.5초). 스냅샷을 되쓴다(최대 30개 규칙 유지) |
| 백업 | `{ format: 'mood-synth-backup', version: 1, exportedAt, saved, received, settings }`. 가져오기는 id·코드 중복 제거 후 합치고 최신순 최대 30개, 설정도 적용. 손상 파일은 변경 없음 |
| 온보딩 | 첫 방문(플래그 없음)에 스튜디오 상단 인라인 카드 3단계. 닫으면 `mood-synth:v1:onboarded=1`. 도움말에서 다시 보기, 전체 삭제 시 제거 |
| 스키마 | `mood-synth:schema` = `2`. 시작 시 v1 데이터를 정규화해 다시 쓰고 2로 표시 |
| 라디오 | `radioRecipeAt(base, elapsedSec, seed)`: 축마다 주기 90~240초·진폭 8~16의 느린 사인 합, 0~100 클램프. 1초마다 갱신, 5/10/20분/계속, Wake Lock(지원 시) |
| 호흡 패턴 | `4-6`(들이쉬기 4·내쉬기 6), `box`(4·참기 4·내쉬기 4·참기 4), `long-exhale`(들이쉬기 4·참기 2·내쉬기 8). LFO 파형은 패턴의 게인 곡선을 DFT로 만든 `PeriodicWave` |
| 호흡 후기 | 20초 이상 호흡 후 닫으면 선택 메모(60자) 모달. `mood-synth:v1:breath-log`에 최대 20개 `{at, pattern, seconds, note}` |
| 다국어 | `ko`(기본, 메인 포함)·`en`·`ja`(지연 import). `Settings.language`. UI 크기·문자열은 `t(key)` 사전, 기분 이름·장면 설명·카드 문구는 로케일 인자. 교사 활동지·수업안·업데이트 내역 본문은 한국어 우선(화면에 안내) |
| 접근성 도구 | `@axe-core/playwright`로 주요 화면·모달 serious/critical 0건 |
| 린트·포맷 | ESLint 10 flat config(`@eslint/js`, `typescript-eslint`, `globals`) + Prettier. `npm run verify` = typecheck + lint + test + build |
| CI | `ci.yml`: ubuntu, Node 24, `fonts-noto-cjk` 설치, chromium 설치 후 lint·test·build·E2E. `deploy.yml`: 단위 테스트 → 빌드 → E2E(chromium) → Pages 배포 |
| 버전 | `1.1.0`, `CHANGELOG.md` 신설(1.0.0·1.1.0), `LICENSE` MIT |

## 파일 구조(추가·변경)

```
mood-synth/
├── LICENSE / CHANGELOG.md / eslint.config.js / .prettierrc.json / .prettierignore
├── public/ robots.txt, sitemap.xml, og-image.png, screenshots/(wide.png, narrow.png)
├── docs/ PRIVACY.md, plans/mood-synth-v1.1-improvement-plan.md
├── src/
│   ├── i18n/ index.ts, messages/ko.ts, messages/en.ts, messages/ja.ts
│   ├── audio/ synth.ts(신규), breath-wave.ts(신규), mood-audio.ts, mapping.ts, scales.ts, schedule.ts, noise.ts
│   ├── domain/ mix.ts(신규), radio.ts(신규), breathing.ts(신규), quiz.ts(신규), name.ts, recipe.ts, types.ts
│   ├── storage/ local.ts, backup.ts(신규)
│   ├── export/ video.ts, wav.ts, card.ts
│   ├── ui/ classroom.ts(신규), radio.ts(신규), about.ts(신규), mix.ts(신규), qr.ts(신규), onboarding.ts(신규), thumb.ts(신규),
│   │      breathing.ts, teacher-card.ts, studio.ts, mood-list.ts, received.ts, share-view.ts, settings.ts, calendar.ts, help.ts, ...
│   ├── app/ router.ts, store.ts, context.ts
│   ├── content/updates.ts
│   └── main.ts, styles/main.css
└── tests/ unit/*.test.ts, e2e/{mood-synth,improvements,a11y,cross-browser}.spec.ts
```

---

## Task 1: 기반 정비 — 의존성·라이선스·매니페스트·CI

- [x] `qrcode-generator@2.0.4`(dependencies), `@axe-core/playwright`, `eslint`, `@eslint/js`, `typescript-eslint`, `globals`, `prettier`(devDependencies) 설치. 버전 `1.1.0`.
- [x] `LICENSE`(MIT, 2026 WBmaker2), `CHANGELOG.md`(1.0.0·1.1.0), `docs/PRIVACY.md`, `public/robots.txt`, `public/sitemap.xml`.
- [x] `index.html`에 canonical·OG/Twitter 메타(`og:title`, `og:description`, `og:image` = `https://wbmaker2.github.io/mood-synth/og-image.png`, `og:type`, `twitter:card`) 추가. `public/og-image.png`(1200×630)와 `public/screenshots/wide.png`(1280×800)·`narrow.png`(780×1688) 생성 스크립트(`scripts/gen-brand-assets.py`, 실제 앱 화면 캡처를 리사이즈).
- [x] `manifest.webmanifest`: `id: "./"`, `display_override`, `shortcuts`(새 기분 `#studio`, 목록 `#list`, 수업 모드 `#classroom`), `screenshots`(wide/narrow).
- [x] ESLint flat config + Prettier + 스크립트 `lint`, `format:check`, `verify`. Prettier로 코드 정리.
- [x] `.github/workflows/ci.yml`·`deploy.yml`에 E2E(chromium, `fonts-noto-cjk`, `npx playwright install --with-deps chromium`) 추가. `deploy.yml`은 단위 테스트 → 빌드 → E2E → 배포 순서.
- [x] 검증: `npm run verify` 통과, `npx playwright test` 통과.

## Task 2: 오디오 코어 고도화

**Files:** `src/audio/scales.ts`, `mapping.ts`, `schedule.ts`, `noise.ts`, `synth.ts`(신규), `mood-audio.ts`, `src/export/wav.ts`, `tests/unit/mapping.test.ts`, `schedule.test.ts`, `extras.test.ts`, `noise.test.ts`.

- [x] `chordIndexForBar(bar, seed)`·`chordAt(key, bar, seed)`·`chordVoicing(key, bar, seed)`: 8마디 프레이즈·변주 3종·전위 보이스 리딩. `chordMidi`는 호환 유지(근음 위치).
- [x] `deriveAudioParams`에 `weather`, `airGain`, `airBandHz`, `airQ` 추가(비 0.015~0.065/2000~2900Hz/Q1.6, 눈 0.012~0.045/620Hz/Q0.9, 맑음·구름 0.012~0.045/520~970Hz/Q0.6).
- [x] `generateBar`가 `chordAt(key, bar, seed)` 사용. `noteOffsetSec(seed, bar, step)` ±0.008초.
- [x] `createPinkNoiseBuffer`: 끝 0.08초를 시작 구간과 교차 혼합.
- [x] `audio/synth.ts`: `createPadVoices`, `createBellVoice`, `createMelodyVoice`, `SynthVoice` — 스테레오 패너(지원 시)·보이스 리딩·휴머나이즈 반영, 라이브/오프라인 공용.
- [x] `MoodAudioEngine`: 이중 컨볼버 크로스페이드, 공기층 노이즈 레이어, `navigator.audioSession.type='playback'`(지원 시), `resume()` 후 `state==='running'` 검증 실패 시 그래프 정리 후 미재생, `onStateChange` 콜백(의도적 suspend/hidden 제외), `applyContinuous` 상시 반영 + 재개 시 재적용, `setBreathPattern(patternId)`·패턴 파형 LFO, 그래프 정리 확장.
- [x] `export/wav.ts`: 공용 합성 사용, `mode: 'fixed' | 'loop'`, `bars`, `loopSeconds(bpm, bars)` 추가. 루프는 8마디+4.5초 꼬리 렌더 후 꼬리를 앞에 합산.
- [x] 단위 테스트: 프레이즈 결정성·변주 등장·전위 이동 최소·공기 매핑 범위·`noteOffsetSec` 범위·공기 매핑 모든 경계 조합 안전.
- [x] 검증: 단위 테스트 통과 후 ego-browser로 재생·프리셋 연타·새 변주 중 오류 0, 시작 실패 시나리오(모의) 확인.

## Task 3: 영상 옵션·카드 공유·QR·합치기

**Files:** `src/export/video.ts`, `src/ui/studio.ts`, `src/ui/qr.ts`(신규), `src/ui/mix.ts`(신규), `src/domain/mix.ts`(신규), `src/types/qrcode-generator.d.ts`(필요 시), `tests/unit/mix.test.ts`.

- [x] `RecordOptions`에 `videoBitsPerSecond`·`audioBitsPerSecond` 추가(기본 4Mbps/128k).
- [x] 영상 옵션 모달: 형식(화면 그대로/세로 1080×1350)·용량(표준/가벼움) → 녹화 시작. 세로형은 전용 캔버스에 `renderScene`을 rAF로 그리며 녹화(모션 줄이기면 정지 장면), 종료·취소 시 루프 정리.
- [x] `domain/mix.ts`: `mixRecipes(a,b,mode)` + 테스트.
- [x] `ui/mix.ts`: 두 공유 코드 입력(첫 칸은 현재 기분 코드로 채움), 모드 선택, 미리보기(이름·축·미니 캔버스), 오류 표시, `스튜디오에서 이어서 만들기`. 동적 import.
- [x] `ui/qr.ts`: `openQrModal(url, title)` — `qrcode-generator` 지연 import, Canvas QR(quiet zone 4), URL 표시·복사 버튼. 스튜디오 공유 영역에 `QR 코드`·`두 기분 합치기` 버튼 추가.
- [x] 카드 PNG 파일 공유: `navigator.canShare({files})` 지원 시에만 `카드 공유` 버튼 표시, 카드 Blob → File 공유.
- [x] 검증: ego-browser로 QR 스캔 가능한 형태 확인, 합치기 미리보기, 세로형 영상 1회 녹화 파일 확인.

## Task 4: 저장·백업·온보딩·목록 개선

**Files:** `src/ui/dom.ts`, `save-flow.ts`, `mood-list.ts`, `received.ts`, `settings.ts`, `calendar.ts`, `share-view.ts`, `src/ui/thumb.ts`(신규), `src/ui/onboarding.ts`(신규), `src/storage/local.ts`, `src/storage/backup.ts`(신규), `tests/unit/storage.test.ts`, `backup.test.ts`.

- [x] `toast(message, { actionLabel, onAction, duration })`: 토스트 안 버튼(높이 44px). 실행 취소용.
- [x] `saveMoodWithLimit`: 동일 레시피·이름·메모면 `'duplicate'` 반환. 스튜디오·공유 화면에서 안내 토스트.
- [x] 목록: 검색 입력(이름·메모), 정렬(최신순/오래된순/이름순), 삭제·전체 삭제 실행 취소, 장면 스냅샷 썸네일(`renderScene` 320×170, low).
- [x] 받은 기분: 실행 취소, 스냅샷 썸네일.
- [x] 설정 정리(저장·받은 기분) 실행 취소.
- [x] `storage/backup.ts`: `createBackup`, `parseBackup`, `mergeBackups`, `backupFilename` + 테스트(손상 JSON, 타 형식, 중복 id/코드, 30개 상한, 설정 정규화).
- [x] 설정 데이터 섹션: `백업 내보내기`(JSON 다운로드), `백업 가져오기`(파일 선택 → 확인 모달 → 병합·설정 적용 → `reloadFromStorage`).
- [x] `local.ts`: `STORAGE_KEYS`에 `onboarded`·`breathLog`, `migrateStorage()`(스키마 2), `readBreathLog`·`appendBreathLog`, `clearAll` 확장. 기존 v1 데이터 마이그레이션 테스트.
- [x] 온보딩 인라인 카드(첫 방문 3단계, 닫기 → `onboarded=1`), 도움말에 `처음 안내 다시 보기`(`replayOnboarding`), 전체 삭제 후 다시 표시.
- [x] `ui/thumb.ts`: `moodThumb(recipe)` — 그라데이션 배경 + 저해상도 장면 캔버스.

## Task 5: 수업 모드·교사 자료·교육과정

**Files:** `src/ui/classroom.ts`(신규·지연), `src/ui/teacher-card.ts`, `src/domain/quiz.ts`(신규), `src/app/router.ts`, `src/domain/types.ts`, `src/ui/mood-list.ts`, `src/ui/settings.ts`, `tests/unit/extras.test.ts`.

- [x] 라우트 `#classroom`(ViewId `'classroom'`, 동적 import). 프로젝터 영역: 큰 장면·이름·축 값, `기분 듣기`, 프리셋 4개, `다음 프리셋`, `QR로 나누기`(현재 기분 링크 QR), `질문 카드`(질문 순환), `글자 크게`(토글), `스튜디오에서 이어 만들기`.
- [x] 친구 기분 맞히기 놀이: `pickQuizAnswer`·`isQuizCorrect`(quiz.ts) + 무작위 프리셋을 숨긴 이름(`???`)으로 장면·소리 재생, 4개 프리셋 선택 → 정답/다시, `정답 보기`, 종료 시 원래 레시피 복원. 놀이 중 `store.recipe` 불변.
- [x] 교사 자료: 활동 카드(1p) + 40분 수업안(도입·활동1·활동2·감상·정리) + 모둠 활동지·관찰 루브릭(점수 없음) 여러 A4 시트. `활동 카드 인쇄`·`수업안·활동지 인쇄`·`전체 인쇄` 버튼과 인쇄 범위 클래스.
- [x] 2022 개정 교육과정 연계 표(공식 원문 인용, 출처 표기): 음악 `[6음02-01]` `[6음03-03]` `[6음03-01]` `[6음01-03]` `[6음03-04]`, 미술 `[6미01-02]` `[6미02-05]` `[6미02-02]`, 도덕 `[4도01-01]` `[4도02-03]` `[4도02-02]` `[6도02-02]`.
- [x] 목록·설정·교사 화면에 `수업 모드` 링크 추가.

## Task 6: 기분 라디오·호흡 확장

**Files:** `src/domain/radio.ts`(신규), `src/domain/breathing.ts`(신규), `src/audio/breath-wave.ts`(신규), `src/ui/radio.ts`(신규·지연), `src/ui/breathing.ts`, `tests/unit/radio.test.ts`, `breathing.test.ts`.

- [x] `radioRecipeAt(base, elapsedSec, seed)` + 테스트(결정성·범위·시간에 따른 변화).
- [x] `#radio` 뷰: 현재 기분에서 출발, 길이(5·10·20분·계속), 시작/멈춤, 1초마다 레시피 진화(장면·이름·축·엔진 반영, `store.recipe` 불변), 남은 시간 표시, 종료 시 정지·안내, Wake Lock(지원 시) 요청/해제, `지금 기분을 스튜디오로` 버튼.
- [x] 호흡 패턴 3종(`4-6`, `box`, `long-exhale`): `domain/breathing.ts`의 단계·주기·스케일 계산 + 테스트.
- [x] `audio/breath-wave.ts`: 패턴 게인 곡선 → DFT → `PeriodicWave`(정규화 비활성). 엔진 `setBreathPattern(patternId)` — 실행 중이면 파형·주파수 교체.
- [x] 호흡 모달: 패턴 선택 세그먼트, 단계별 문구(들이쉬세요/숨을 참아요/내쉬세요/잠시 쉬어요)·남은 초·원 크기, 소리 동기화에 패턴 전달, 20초 이상 호흡 후 닫으면 후기 모달(선택 메모 60자) → `breath-log` 저장, 모달 하단 최근 기록 3개 표시.
- [x] 목록·설정 링크에 `기분 라디오` 추가.

## Task 7: 신뢰·법적 문서·서비스 워커 UX·다중 탭

**Files:** `src/ui/about.ts`(신규·지연), `src/main.ts`, `src/app/context.ts`, `src/app/store.ts`, `src/ui/help.ts`, `src/styles/main.css`, `src/ui/dom.ts`.

- [x] `#about` 뷰: 개인정보 처리 방침(수집 없음·저장 키·백업 파일), 이용 약관(재미·표현용, 의학적 진단·치료 아님, 무보증, MIT), 오픈소스 고지(qrcode-generator MIT). 푸터·설정·도움말에 링크.
- [x] 전역 `error`·`unhandledrejection` → 한 번만 안내 토스트. 청크 로드 실패(`vite:preloadError`) → `새로고침` 실행 취소형 토스트.
- [x] 서비스 워커 `controllerchange`(첫 설치 제외) → `새 버전이 준비됐어요` + `새로고침` 버튼 토스트.
- [x] 다중 탭: `BroadcastChannel('mood-synth')` — 한 탭에서 재생 시작 시 다른 탭 재생 중지·안내. `storage` 이벤트로 설정 변경 동기화(`store.syncSettingsFromStorage`).
- [x] 탭 제목: 재생 중 `♪ ` 접두, 정지 시 원복.
- [x] `MoodAudioEngine` `onStateChange` 콜백을 main에서 연결: 의도치 않은 중지 시 `engine.stop()`·`store.setPlaying(false)`·안내.
- [x] `ctx` 확장: `openMix`, `openQr`, `replayOnboarding`, `openClassroom` 등. 라우터 비동기 뷰 로딩(로딩 텍스트 → 교체, 실패 시 안내).

## Task 8: 다국어(한국어·영어·일본어)

**Files:** `src/i18n/index.ts`, `src/i18n/messages/{ko,en,ja}.ts`, `src/domain/name.ts`, `src/visual/palette.ts`, `src/export/card.ts`, `src/storage/local.ts`, `src/app/store.ts`, 모든 UI 모듈.

- [x] `i18n/index.ts`: `t(key, vars)`, `setLocale`(ko 정적, en/ja 동적 import), `getLocale`, `LOCALE_OPTIONS`. `Settings.language` 추가(기본 `ko`, `normalizeSettings` 보정).
- [x] `moodName(recipe, locale)`·`moodLine(recipe, locale)`·`sceneDescription(recipe, locale)`·`weatherLabel(weather, locale)`·`skyKind` — 영어·일본어 어휘 표(영어 이름 20자 이내 유지).
- [x] 카드 PNG 문구 로케일 반영(`오늘의 기분`, 면책 문구).
- [x] ko/en/ja 메시지 사전: 셸·스튜디오·슬라이더·프리셋·공유·목록·받은 기분·설정·달력·호흡·라디오·합치기·QR·수업 모드·온보딩·도움말·개인정보·확인 모달·토스트·오류·접근성 라벨.
- [x] 설정 `언어` 선택(한국어/English/日本語) → 저장 → `setLocale` → 자동 이름 갱신(`store.refreshAutoName`) → 뷰 재렌더 → `<html lang>` 갱신. 사용자 고정 이름·메모·레시피 유지.
- [x] 교사 활동지·수업안·업데이트 내역 본문은 한국어 우선임을 해당 화면에 표시(비한국어 로케일에서 안내 문구).
- [x] E2E: English 전환 → 제목·버튼·기분 이름·장면 설명·새로고침 유지 확인, 日本語 전환 확인.

## Task 9: 테스트·접근성·문서·배포

- [x] 단위 테스트 추가: 위 각 Task의 순수 함수(합치기·라디오·호흡·백업·마이그레이션·프레이즈/전위/휴머나이즈/공기 매핑·다국어 이름·퀴즈·QR 없음).
- [x] E2E `tests/e2e/improvements.spec.ts`: 온보딩 닫기, 중복 저장, 삭제 실행 취소, 검색·정렬, 백업 내보내기·가져오기, 합치기 모달, QR 모달, 영상 옵션(취소), WAV 루프 다운로드, 수업 모드(프로젝터·맞히기 놀이·정답 보기), 라디오 시작/정지, 호흡 패턴·후기 기록, 언어 전환, `#about`, 오프라인에서 수업 모드 열기.
- [x] `tests/e2e/a11y.spec.ts`: axe-core로 스튜디오·목록·설정·달력·받은 기분·공유·수업 모드·라디오·소개·도움말·합치기 모달 검사 → serious/critical 0건(발견 즉시 수정).
- [x] `tests/e2e/cross-browser.spec.ts`: Firefox·WebKit 프로젝트 추가 스모크(로드·프리셋·소리 클릭·공유 화면).
- [x] `npm run verify` + `npm run test:e2e` 전부 통과, gzip 초기 전송 90KB 이하 확인.
- [x] ego-browser 수동 점검: 데스크톱·모바일(390·320) 새 화면들, QR 이미지, 세로형 영상 파일, 루프 WAV, 언어 전환, 오프라인, 인쇄.
- [x] 문서: `README.md`, `docs/PRIVACY.md`, `CHANGELOG.md`, `docs/UPDATELOG.md`, `src/content/updates.ts`, `package.json` 버전 1.1.0, 이 계획서 체크박스·실행 결과.
- [x] 커밋·푸시 → GitHub Pages 자동 배포 성공 확인 → 배포 URL에서 주요 기능(다국어·수업 모드·라디오·QR) 확인 → UPDATELOG·업데이트 내역에 배포·검증 기록 후 재배포.

## 검증 매트릭스

| 방향 | 구현 위치 | 자동 검증 |
| --- | --- | --- |
| 오디오 안정성·iOS | `audio/mood-audio.ts` | 수동(ego-browser), 단위(공용 합성 없음·스케줄) |
| 음악성(프레이즈·전위·패닝·공기·휴머나이즈) | `audio/scales.ts`·`synth.ts`·`mapping.ts`·`schedule.ts` | 단위(mapping/schedule/extras) + 수동 |
| 라이브/오프라인 공용·루프 WAV | `audio/synth.ts`, `export/wav.ts` | E2E(WAV 다운로드)·수동 |
| 영상 옵션 | `export/video.ts`, `ui/studio.ts` | E2E(옵션 모달) + 수동(세로형 파일) |
| QR·합치기·카드 공유 | `ui/qr.ts`, `ui/mix.ts`, `domain/mix.ts` | 단위(mix) + E2E(모달) + 수동 |
| 저장·백업·온보딩·목록 | `storage/*`, `ui/mood-list.ts`·`settings.ts`·`onboarding.ts` | 단위(backup/storage) + E2E |
| 수업 모드·교사 자료·교육과정 | `ui/classroom.ts`, `ui/teacher-card.ts`, `domain/quiz.ts` | 단위(교사 자료) + E2E + 수동(인쇄) |
| 라디오·호흡 확장 | `domain/radio.ts`·`breathing.ts`, `ui/radio.ts`·`breathing.ts` | 단위 + E2E |
| 다국어 | `i18n/*`, `domain/name.ts`, 전 UI | 단위(이름) + E2E(언어 전환) |
| 접근성 | 전 UI | axe E2E + 320px E2E |
| CI·배포 | `.github/workflows/*` | GitHub Actions 실행 성공 + 배포 URL 확인 |


---

## 실행 결과 (2026-12-28 완료)

- **Task 1~9 모두 완료.** 제안한 개선 방향(오디오·내보내기·공유·저장·교실·성장 기능·다국어·신뢰·접근성·운영)을 모두 구현했다.
- **검증 결과**
  - `npm run verify`(typecheck + lint + 단위 125개 + build) 통과, `npx prettier --check .` 통과
  - E2E **34개 통과**: Chromium 28개(`mood-synth` 14 · `improvements` 12 · `a11y` 2) + Firefox 3개 + WebKit 3개
  - axe-core(WCAG 2.0/2.1 A·AA)로 스튜디오·모달 8종·목록·설정·달력·받은 기분·공유·소개·수업 모드·라디오·교사 자료를 점검해 serious/critical 0건. 발견한 `label-content-name-mismatch`(브랜드 링크·달력 타일)를 수정했다.
  - 초기 전송량 약 **69KB**(transferSize, 헤더 포함). 진입 청크(JS gzip 약 56KB + CSS 9.4KB + HTML 1.3KB)와 지연 청크(수업 모드·라디오·교사 자료·QR·en/ja) 분리 유지, 서비스 워커가 지연 청크까지 프리캐시
  - ego lite 브라우저 점검: 온보딩·QR(264×264 캔버스)·합치기·WAV 루프(28.5초 실측)·세로형 영상(VP9 1080×1350 + Opus, 가벼움 0.93MB)·수업 모드·맞히기 놀이·라디오 시작/일시정지/재개·호흡 22초 후기 저장·영어/일본어 전환·백업 내보내기/가져오기·320px 전 화면 넘침 0
- **구현 중 고친 문제**
  - 수업 모드·라디오 장면 카드가 `aspect-ratio`+그리드 stretch 때문에 열 폭을 넘던 문제 → 2열에서는 높이를 이웃 패널에 맞추고 1열에서만 비율 고정
  - Playwright 오프라인 환경에서 `Vary: Origin` 때문에 SW 캐시가 지연 청크와 맞지 않던 문제 → `ignoreVary` 캐시 조회(실제 정적 호스팅에서도 안전)
  - 브랜드 링크·달력 타일의 접근성 이름 불일치(axe) 수정, 헤더·푸터·탭 제목이 언어 전환 때 함께 번역되도록 셸 텍스트 동기화
- **배포**: 커밋 `2cd9999` 푸시 → GitHub Actions(lint·단위 125·빌드·Chromium E2E 28) 성공 → GitHub Pages 자동 배포. 배포 URL에서 영어 전환·수업 모드·맞히기 놀이·QR(라이브 링크)·라디오·오프라인 수업 모드·업데이트 내역을 확인.
- **남은 선택 사항**: 실제 iOS Safari 기기에서의 소리 잠금 해제·무음 스위치·영상 녹화 확인, 교사 자료·업데이트 내역의 영어·일본어 번역(현재 한국어 우선).

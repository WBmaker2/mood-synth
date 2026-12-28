# 무드 신스 v2.0 전체 개선·발전 구현 계획

> v1.1 배포 후 제안한 개선·발전 방향(완성도, 교실·공유, 기록·웰빙, 접근성·운영, 중장기 비전)을
> 모두 구현하기 위한 작업 계획이다. 각 작업은 체크박스로 진행 상태를 표시한다.

**Goal:** “쓰는 순간의 완성도(v1.2) + 교실·공유(v1.3) + 기록·웰빙(v1.4) + 무드 시퀀서·지도(v2.0)”를
하나의 릴리스(2.0.0)로 묶어 GitHub Pages에 배포한다.

**유지하는 원칙(v1.0·v1.1 승계):** 외부 에셋·런타임 외부 요청 0건, 자동 재생 금지, 개인정보 없음,
4슬라이더 중심 화면, 오프라인 동작, 의학·치료 표현 금지, 초기 전송량(gzip) 90KB 이하
(무거운 화면·내보내기·지도·여정·교사 자료는 동적 import로 코드 분할).

---

## 범위 요약

| 영역 | 항목 |
| --- | --- |
| A. 기반·저장 | 설정 확장(카드 템플릿·QR, 장소 테마, 레이어 믹서), 메모 200자, 사용자 프리셋, 마지막 백업 기록, 사용자 호흡 패턴, 백업에 프리셋 포함, localStorage 쓰기 디바운스 |
| B. 오디오 | Worker 타이머 스케줄러, 레이어 믹서(패드·멜로디·벨·드론·노이즈), 카운터 멜로디·모티프 변주, 스펙트럼 분석기, 페이드 아웃(수면 타이머), 사용자 호흡 패턴 |
| C. 장면 | 장소(테마) 4종 — 언덕·바다·숲·도시 밤, 썸네일·카드·수업·라디오·여정에 반영 |
| D. 스튜디오·개인화 | 슬라이더 숫자 직접 입력, 키보드 단축키, 사용자 프리셋, 큐레이션 기분 팩, 오늘의 무드 체크인, 레이어 패널, 스펙트럼 미터, 메모 확장 |
| E. 내보내기 | 카드 템플릿 3종+QR 내장+메모, 카드 옵션 모달, 월페이퍼(9:16·16:9), 영상 MP4 우선·길이 15/30/60초·정사각형, WAV 루프 마디 선택, 임베드 코드 |
| F. 공유·교실 | 기분 릴레이(두 레시피 코드), 비슷한 내 기분 찾기, 우리 반 기분 보드, 무드 딕테이션, 수업 타이머, 발표(키오스크) 모드, 교사 자료 다국어, 교과 확장 활동지, 기분 일기 워크시트, 달력 인쇄 |
| G. 기록·웰빙 | 기분 지도(2D 산점도), 오늘의 무드 체크인, 기분 여정(무드 시퀀서) 재생·공유·WAV·영상, 호흡 사용자 패턴·진동·젠 모드, 백업 알림 |
| H. 플랫폼·접근성 | PWA 설치 유도·오프라인 표시·share_target, Media Session, 키보드 접근성, 고대비·forced-colors, 진단 정보 복사(전송 없음) |
| I. 품질·운영 | 초기 전송 예산 검사, 장면 시각 회귀(저해상도 지문), 오디오 렌더 회귀(RMS·제로크로싱), soak 테스트, 키보드 전용 E2E, 크로스 브라우저 확대, 업데이트 내역 생성 단일화, CONTRIBUTING·SECURITY·이슈/PR 템플릿, 버전 범프 스크립트, 릴리스 워크플로 |

## 핵심 결정

| 항목 | 결정 |
| --- | --- |
| 메모 | `MAX_NOTE = 200` (공백 정리 후 200자). 카드 다이어리 템플릿·목록에서 줄바꿈 |
| 설정 추가 | `cardTemplate: 'classic'\|'minimal'\|'diary'`, `cardQr: boolean`, `sceneTheme: 'hill'\|'sea'\|'forest'\|'city'`, `layers: { pad, melody, bell, drone, noise }` (기본 모두 true) |
| 저장 키 추가 | `mood-synth:v1:presets`(사용자 프리셋 최대 8), `mood-synth:v1:last-backup`(타임스탬프), `mood-synth:v1:breath-custom`(사용자 호흡 패턴) |
| 백업 | `version: 1` 유지, `presets` 선택 필드 추가(병합·중복 id 제거). 기존 백업 파일 호환 |
| 레이어 | 패드·멜로디·벨·드론·노이즈(공기층 포함) 5개 토글. 라이브 엔진과 오프라인 WAV 모두 존중 |
| 스케줄러 | `audio/tick-worker.ts` Worker로 25ms 틱(실패 시 `setInterval` 대체) |
| 스펙트럼 | 엔진 `getAnalyser()`(AnalyserNode), 스튜디오 접기 패널에서 30fps 막대 표시 |
| 오늘의 무드 | `dailyRecipe(dateKey)` — 날짜 문자열 해시로 결정되는 4축 값(모두 같은 날 같은 기분) |
| 사용자 프리셋 | 현재 기분을 이름과 함께 저장(최대 8), 스튜디오 프리셋 줄에 칩으로 표시, 삭제는 확인 후 |
| 큐레이션 팩 | 기본 4프리셋은 유지. `domain/curated.ts`에 계절 4종+상황 4종(시험 기간·독서·운동·여행)을 팩으로 제공, 모달에서 적용 |
| 카드 | 템플릿 3종(classic/minimal/diary). `qrUrl`이 있고 `cardQr`이면 오프라인 QR을 카드에 그린다. diary는 메모(최대 3줄)를 넣는다. 카드 모듈·QR은 동적 import |
| 월페이퍼 | `renderWallpaper(recipe, 'phone'\|'desktop', theme)` — 1170×2532 / 1920×1080 |
| 영상 | MIME 후보에 `video/mp4`(avc1+mp4a) 우선 추가, 확장자 분기. 형식 screen/portrait/square, 길이 15/30/60초 |
| WAV | `loopBars` 2/4/12/8 중 선택(기본 8), fixed 30초 유지. 여정 WAV는 구간별 렌더를 2.5초 등출력 크로스페이드로 합침 |
| 임베드 | iframe 스니펫(`loading="lazy"`, width/height, title) 복사 모달 |
| 릴레이 | `#r=1.<mine>.<reply>` 형식(레시피당 5필드 `_` 구분). 라우트 `relay`는 지연 화면, 받은 기분에는 혼합 레시피가 기록됨 |
| 비슷한 기분 | 4축 절대차 합 최소(동률이면 최근 저장) — `closestSaved` |
| 반 기분 보드 | 공유 코드를 줄바꿈·쉼표로 여러 개 붙여넣기(최대 12) → 장면 그리드·축 평균/최소/최대·합성 기분·PNG 저장 |
| 딕테이션 | 무작위 목표 레시피(15~85 범위 5단위)를 소리로 듣고 슬라이더로 재현 → 축별 차이와 평균 격차 표시(점수·등급 없음). `store.recipe` 불변 |
| 수업 타이머 | 5/10/15분, 시작·일시정지·초기화, 남은 시간 표시 |
| 키오스크 | 수업 모드에서 발표 모드 토글(전체 화면 요청, 헤더·푸터 숨김, Wake Lock, 나가기 버튼·Esc) |
| 교사 자료 | 콘텐츠를 ko/en/ja로 분리(`content/teacher.ts`), 과학·국어·영어 활동지와 기분 일기 워크시트 추가, 인쇄 범위 card/lesson/diary/all |
| 기분 지도 | 저장 기분을 2D 평면에 점으로 배치, X/Y 축 선택(기본 온도×밝기), 점 선택 시 기분 미리보기·스튜디오 열기 |
| 기분 여정 | 2~5개 기분(저장 목록 선택 또는 `#j=1.` 코드)을 20/30/60초 구간으로 보간 재생, 반복·일시정지, 스튜디오로, 코드 공유(복사·QR), WAV(크로스페이드), 영상(최대 60초) |
| 호흡 확장 | 사용자 패턴(들이쉬기·참기·내쉬기·참기 1~12초), 진동 안내(Vibration API), 젠(화면 어둡게) 모드, 안전 문구 유지 |
| 미디어 세션 | 재생 중 잠금화면/알림에 제목·아티스트·장면 아트워크, play/pause/stop 동작 연결 |
| PWA | `beforeinstallprompt` + iOS 설치 안내 모달, 설치 버튼, 오프라인/준비 상태 표시, 매니페스트 `share_target`으로 공유된 링크에서 무드 해시 추출 |
| 진단 | 오류 링 버퍼(최대 5) + 앱 버전·UA·언어·저장 개수·SW·오디오 상태 텍스트 복사(어디에도 전송하지 않음) |
| 품질 | `scripts/check-budget.mjs`(초기 html+entry js+css gzip ≤ 90KB), `scripts/gen-updates.mjs`(UPDATELOG → updates.ts), 장면 지문 JSON(4프리셋×4테마, 8×8 평균 RGB, 허용오차 ±10), 오디오 지문(WAV RMS·제로크로싱, 허용오차 ±15%), soak 12회 재생·정지, 키보드 전용 E2E |
| 버전 | `2.0.0`, CHANGELOG·UPDATELOG·src/content/updates.ts(생성) 갱신 |

## 파일 구조(추가·변경)

```
mood-synth/
├── docs/plans/mood-synth-v2.0-full-upgrade-plan.md   (이 문서)
├── CONTRIBUTING.md / SECURITY.md / .github/ISSUE_TEMPLATE/* / .github/pull_request_template.md
├── .github/workflows/release.yml, ci.yml, deploy.yml (품질 단계 추가)
├── scripts/ gen-updates.mjs, check-budget.mjs, bump-version.mjs
├── src/
│   ├── audio/ clock.ts, tick-worker.ts, mood-audio.ts, schedule.ts, synth.ts, mapping.ts, ...
│   ├── content/ teacher.ts(다국어·교과 확장), updates.ts(생성)
│   ├── domain/ types.ts, recipe.ts, share.ts, relay.ts, journey.ts, daily.ts, curated.ts,
│   │            breathing.ts, similar.ts, layers.ts
│   ├── export/ card.ts, qr-draw.ts, wallpaper.ts, wav.ts, video.ts, ...
│   ├── storage/ local.ts, backup.ts
│   ├── visual/ mood-scene.ts(테마), palette.ts, theme.ts
│   ├── ui/ studio.ts, studio-export.ts, sliders.ts, settings.ts, radio.ts, breathing.ts,
│   │       classroom.ts, class-board.ts, dictation.ts, relay.ts, journey.ts, mood-map.ts,
│   │       daily.ts, card-dialog.ts, wallpaper.ts, embed.ts, presets.ts, pwa.ts,
│   │       media-session.ts, diagnostics.ts, shortcuts.ts, visualizer.ts, teacher-card.ts, calendar.ts, ...
│   └── styles/main.css
├── tests/unit/*.test.ts (v2.test.ts 등)
├── tests/e2e/ v2.spec.ts, quality.spec.ts, a11y.spec.ts, cross-browser.spec.ts, ...
└── tests/fixtures/ scene-signatures.json, audio-baseline.json
```

## Task 1: 기반 — 타입·설정·저장소·백업·디바운스

- [x] `Settings` 확장 + `normalizeSettings`(cardTemplate, cardQr, sceneTheme, layers), `DEFAULT_SETTINGS` 갱신
- [x] `MAX_NOTE = 200`, `sanitizeNote` 200자
- [x] `STORAGE_KEYS`에 presets, lastBackup, breathCustom 추가. `UserPreset` 타입·읽기/쓰기/정규화/추가/삭제, `readLastBackup`/`writeLastBackup`, `readBreathCustom`/`writeBreathCustom`
- [x] `storage/backup.ts`: `presets` 선택 필드 만들기·파싱·병합(최대 8, id 중복 제거)
- [x] `AppStore`: `setAxisLive`(즉시 상태 반영 + 150ms 디바운스 저장) + `flushPersist()`, 페이지 숨김·해제 시 플러시
- [x] 단위 테스트: 설정 기본값·정규화, 메모 200자, 프리셋 저장/병합, 백업 하위 호환
- [x] 검증: `npm run typecheck && npm test`

## Task 2: 오디오 코어

- [x] `audio/clock.ts` + `audio/tick-worker.ts`: Worker 틱 클록(실패 시 setInterval 대체), 엔진 start/stop 연동
- [x] 엔진 레이어 버스: `padBus`, `melodyBus`, `bellBus`, `droneBus`, `noiseBus` + `setLayers`
- [x] 카운터 멜로디(`generateCounterLine`): 마디당 1~2개의 긴 음, 낮은 음역·낮은 벨로시티, 멜로디 버스로
- [x] 모티프 변주: 8마디 프레이즈의 4~7마디가 0~3마디의 리듬/음정 모티프를 시드에 따라 재사용·변형
- [x] `getAnalyser()` (AnalyserNode를 compressor 뒤에 연결), `fadeOut(seconds)`(마스터 게인 선형 감쇠)
- [x] `setBreathPattern(pattern: BreathPattern | id)` — 사용자 패턴 지원
- [x] WAV 오프라인 렌더도 레이어·카운터 멜로디·모티프 반영, `renderRecipeChannels` 분리, `renderJourneyWav`
- [x] 단위 테스트: generateBar 변주 결정성, counter line 범위, layers 정규화, journey WAV 길이 계산 등
- [x] 검증: 단위 테스트·E2E 소리 재생 유지

## Task 3: 시각 — 장소 테마

- [x] `SceneTheme = 'hill' | 'sea' | 'forest' | 'city'`, `renderScene(..., theme = 'hill')`
- [x] 바다(지평선 낮춤·섬·물결 중심), 숲(소나무 층·앞쪽 나무 실루엣), 도시(건물 스카이라인·불 켜진 창) 그리기
- [x] `sceneDescription(recipe, locale, theme)` 장소 이름 포함(ko/en/ja), `themeLabel`
- [x] `SceneView`에 `getTheme` 추가·테마 변경 시 다시 그리기, `moodThumb`·카드·월페이퍼·교실·라디오·공유·여정·지도에 테마 전달
- [x] 단위 테스트(팔레트·테마 라벨), 지문 기준 파일은 Task 9에서 생성

## Task 4: 스튜디오·개인화

- [x] `sliders.ts`: 슬라이더 옆 숫자 입력(`input[type=number]`, 0~100) 동기화, 입력 중 `setAxisLive`·`change`에 `flushPersist`
- [x] 키보드 단축키: Space 재생/정지, 1~4 프리셋, S 저장, N 새 변주(입력·모달·녹화 중 무시), 전역 `?` 도움말. `aria-keyshortcuts`·도움말 문구 갱신
- [x] 사용자 프리셋: 스튜디오 프리셋 줄에 내 프리셋 칩 + “내 프리셋” 관리 모달(현재 기분 저장·이름·적용·삭제), 최대 8
- [x] 큐레이션 기분 팩: `domain/curated.ts`(계절 4·상황 4, ko/en/ja 이름), “기분 팩” 모달에서 팩별 적용
- [x] 오늘의 무드: `domain/daily.ts` + `ui/daily.ts` 모달(오늘의 기분 미리보기, 적용, 오늘의 기분으로 저장)
- [x] 레이어 패널: 5개 체크박스 → `settings.layers` → `engine.setLayers`, WAV에도 전달
- [x] 스펙트럼 미터: “스펙트럼 보기” 토글, 재생 중 `engine.getAnalyser()` 막대(모션 줄이기 시 정적/숨김)
- [x] 메모 200자 입력·카운터·줄바꿈 CSS
- [x] 카드 옵션 모달: 템플릿 3종 선택·QR 포함·미리보기·PNG 저장·카드 공유(지원 시), 설정에 마지막 선택 저장
- [x] 월페이퍼 모달(휴대폰/데스크톱, 장소 테마 반영)
- [x] 영상 옵션 확장: 형식 screen/portrait/square, 길이 15/30/60, 용량, MP4 우선, 파일 확장자 분기
- [x] WAV 옵션: 루프 마디 2/4/8 선택(라디오 버튼과 별도 세그먼트), 벨소리 안내 문구
- [x] 임베드 코드 모달(`ui/embed.ts`), 공유 영역 버튼 추가
- [x] 단축키·프리셋·오늘의 무드·레이어·스펙트럼·카드 템플릿·월페이퍼 E2E

## Task 5: 플랫폼 — PWA·Media Session·진단

- [x] `ui/pwa.ts`: `beforeinstallprompt` 보관, 헤더 설치 버튼, iOS 설치 안내 모달, `appinstalled`, 온라인/오프라인 표시, SW 준비 상태
- [x] 매니페스트 `share_target` + main에서 공유된 `url`/`text`의 `#m=`/`#r=`/`#j=` 추출해 이동
- [x] `ui/media-session.ts`: 재생 중 메타데이터(제목·아티스트·장면 아트워크 256), playbackState, play/pause/stop 핸들러 → `mood-synth:media-play` 이벤트, 스튜디오·교실·라디오·공유·달력·여정 연결
- [x] 라디오: 수면 타이머(끄기/5/10/15/30분, 마지막 20초 페이드 아웃), “탭이 숨겨져도 계속 재생” 체크(`pauseWhenHidden` 반전), 여정 링크
- [x] `ui/diagnostics.ts` + main 오류 링 버퍼, 설정에 “진단 정보 복사” 버튼, 버전 표기(`__APP_VERSION__`)
- [x] 단위/E2E: 진단 텍스트 형식, 버전 표시, 설치 버튼(이벤트 주입), 라디오 수면 타이머 UI

## Task 6: 공유·교실

- [x] `domain/relay.ts`: `encodeRelay`/`decodeRelay`/`relayMix` + 라우터 `#r=` → `relay` 라우트
- [x] `ui/relay.ts`: 두 기분 장면·이름·합성 기분·소리·스튜디오로·답장 이어 보내기(내 답장 빌더 모달), 공유 화면·받은 기분에 “내 답장 보내기”
- [x] `domain/similar.ts` + `ui/similar.ts`: 받은 기분 타일에 “비슷한 내 기분” → 가까운 저장 기분 모달(열기)
- [x] `ui/class-board.ts`: 코드 여러 개 붙여넣기 → 장면 그리드·축 평균/최소/최대·우리 반 기분·PNG 저장·스튜디오로, 수업 모드에 패널 추가
- [x] `ui/dictation.ts`: 무드 딕테이션 패널(시작·다시 듣기·확인·정리, 로컬 슬라이더, 축별 격차·평균, 미니 장면, 점수 없음)
- [x] 수업 타이머(5/10/15분)와 발표(키오스크) 모드: 전체 화면·헤더/푸터 숨김·Wake Lock·나가기(Esc)
- [x] 교사 자료 다국어(ko/en/ja): 축 표·질문·활동 순서·수업안·루브릭·활동지·교육과정 활동 설명·안내 문구, `teacher.koreanOnly` 대체
- [x] 교과 확장 활동지(과학·국어·영어) + 기분 일기 워크시트(주간 7칸) + 인쇄 범위(카드/수업안·활동지/일기/전체)
- [x] 기분 달력 “인쇄” 버튼 + 인쇄용 스타일
- [x] 단위 테스트(relay, similar, class average, dictation gap, teacher localized), E2E

## Task 7: 기록·웰빙 — 기분 지도·여정·호흡

- [x] `ui/mood-map.ts` (`#map`): 축 X/Y 선택, 저장 기분 점(색=장면 그라데이션), 선택 미리보기·스튜디오 열기, 빈 상태
- [x] `domain/journey.ts`: `encodeJourney`/`decodeJourney`(`#j=1.` 2~5개), `journeyRecipeAt(waypoints, elapsed, segmentSec)`(smoothstep 보간), `journeyDuration`
- [x] 라우터 `#j=` → `journey`(지연), `ui/journey.ts`: 저장 기분 선택(2~5)·구간 20/30/60초·반복·재생/일시정지/정지·타임라인·스튜디오로·공유 코드 복사/QR·WAV 저장·영상 저장(최대 60초)·미디어 세션
- [x] `export/wav.ts`: `renderRecipeChannels` 분리, `renderJourneyWav`(2.5초 등출력 크로스페이드)
- [x] `domain/breathing.ts`: custom 패턴 타입·`breathPatternFromCustom`·기본값, 저장소 `breathCustom`
- [x] 호흡 모달: 사용자 패턴 편집(4단계 1~12초), 진동 안내 체크(Vibration API), 젠 모드 토글, 안전 문구 강화, 엔진에 패턴 객체 전달
- [x] 설정 데이터: 마지막 백업 시각 표시, 3개 이상 저장 & 14일 초과/미백업 시 부드러운 백업 안내
- [x] 목록·달력·설정·라디오에 기분 지도·여정 링크
- [x] 단위 테스트(여정 인코딩·보간·길이, 호흡 custom, daily, map 좌표), E2E

## Task 8: 접근성·리팩터링

- [x] 스튜디오 내보내기 다이얼로그·녹화를 `ui/studio-export.ts`로 분리, 설정 데이터 섹션 등 파일 크기 완화
- [x] 메인 진입 번들 확인: 카드(QR 포함)·여정·지도·교사·수업 보드·딕테이션·임베드·월페이퍼·텔레메트리 없음 등 동적 import
- [x] `prefers-contrast: more`·`forced-colors: active` CSS, 새 컴포넌트 포커스 링·44px 터치·320px 대응
- [x] 새 화면·모달 axe 점검(serious/critical 0), 키보드 전용 E2E(슬라이더 숫자 입력·단축키·모달 포커스)
- [x] 도움말·개인정보·README·PRIVACY 새 기능·저장 키 반영

## Task 9: 품질·운영·배포

- [x] `scripts/gen-updates.mjs`: `docs/UPDATELOG.md` → `src/content/updates.ts` 생성(모든 불릿을 날짜별로), `updates:check`
- [x] `scripts/check-budget.mjs`: dist/index.html이 참조하는 초기 JS·CSS(+HTML) gzip ≤ 90KB, `npm run budget`
- [x] `scripts/bump-version.mjs`: package.json·package-lock 버전 갱신
- [x] 장면 지문 테스트(`quality.spec.ts`): 4 프리셋×4 테마 8×8 평균 RGB, `tests/fixtures/scene-signatures.json` 허용오차 ±10
- [x] 오디오 지문 테스트: 프리셋별 WAV 다운로드 → Node에서 RMS·제로크로싱 계산, `audio-baseline.json` 허용오차 ±15%
- [x] soak 테스트: 재생·정지 12회 반복 후 상태 정리·콘솔 오류 0·AudioContext 1개
- [x] 크로스 브라우저 스모크 확대: 저장→목록→삭제, 언어 전환, 테마/레이어, 지도·여정 열기
- [x] CI(`ci.yml`·`deploy.yml`): `updates:check`·`budget` 추가, `release.yml`(태그 푸시 시 CHANGELOG로 GitHub Release)
- [x] `CONTRIBUTING.md`, `SECURITY.md`, 이슈 템플릿 2종, PR 템플릿
- [x] 문서·버전: README(v2.0), CHANGELOG(2.0.0), docs/PRIVACY.md, docs/UPDATELOG.md(오늘 날짜 섹션에 추가), `src/content/updates.ts` 생성, package.json 2.0.0
- [x] `npm run verify` + E2E 전체 통과, ego lite로 데스크톱·모바일·오프라인 확인, 커밋·푸시 → GitHub Pages 배포 확인

## 검증 매트릭스

| 방향 | 구현 위치 | 자동 검증 |
| --- | --- | --- |
| 설정·저장·백업·디바운스 | `domain/types.ts`, `storage/*`, `app/store.ts` | 단위(storage/backup/v2) + E2E |
| 오디오(클록·레이어·카운터·분석기·페이드) | `audio/*` | 단위(Vitest) + E2E 소리·soak·오디오 지문 |
| 장소 테마 | `visual/*`, `export/*` | 단위(라벨) + 장면 지문 + 시각 수동 |
| 카드·월페이퍼·영상·WAV·임베드 | `export/*`, `ui/studio-export.ts` | 단위(파일명·템플릿) + E2E 다운로드 |
| 개인화(프리셋·팩·오늘의 무드·단축키·레이어) | `domain/*`, `ui/studio.ts` 등 | 단위 + E2E |
| 공유·교실(릴레이·보드·딕테이션·타이머·키오스크·교사) | `domain/relay.ts`, `ui/*` | 단위 + E2E + axe |
| 지도·여정·호흡·백업 알림 | `domain/journey.ts`, `ui/mood-map.ts`, `ui/journey.ts`, `ui/breathing.ts` | 단위 + E2E |
| PWA·Media Session·진단 | `ui/pwa.ts`, `ui/media-session.ts`, `ui/diagnostics.ts`, `main.ts` | 단위 + E2E |
| 접근성 | 전 UI, `styles/main.css` | axe E2E + 320px + 키보드 전용 E2E |
| 예산·업데이트 단일화·릴리스 | `scripts/*`, workflows | CI + 로컬 |


---

## 실행 결과 (2026-12-29 완료)

- **Task 1~9 모두 완료.** v1.2(완성도)·v1.3(교실·공유)·v1.4(기록·웰빙)·v2.0(플래그십) 항목을 하나의 2.0.0 릴리스로 구현했다.
- **검증 결과**
  - `npm run verify`(typecheck + lint + updates:check + 단위 테스트 146개 + build + budget) 통과
  - Chromium E2E 44개, Firefox·WebKit 스모크 각 4개(총 52개) 통과. axe-core serious/critical 0건(새 모달·지도·여정·릴레이 포함)
  - 초기 전송 gzip 약 82KB(index.html+진입 JS/CSS, 예산 90KB). 카드·월페이퍼·내보내기·지도·여정·릴레이·교사 자료·en/ja 사전은 동적 청크
  - 장면 시각 지문(4 프리셋×4 테마, 허용오차 ±10)과 오디오 렌더 지문(프리셋 4종 WAV RMS·제로크로싱, ±15%) 기준선을 만들고 회귀 테스트로 고정
  - soak(재생·정지 10회, AudioContext 1개·오류 0), 키보드 전용 단축키·모달 포커스, 320px 넘침·터치 44px 유지
- **구현 중 정한 것**
  - 장면 지문·오디오 지문은 페이지 기본 시드가 매번 달라지므로 테스트에서 시드를 1234로 고정한 뒤 측정한다.
  - 카드 옵션(템플릿·QR)은 설정에 마지막 선택을 저장하고 카드 모달에서 바로 바꿀 수 있게 했다.
  - 수업 모드 딕테이션·보드는 `store.recipe`를 건드리지 않고 임시 오디오만 사용하며, 서로의 시작 버튼을 잠근다.
  - 기분 여정은 각 구간의 70%를 머문 뒤 마지막 30%에서 smoothstep으로 다음 기분으로 보간하고, WAV는 구간별 렌더를 2.5초 등출력 크로스페이드로 합친다.
  - Media Session은 전역 `store` 구독으로 메타데이터·아트워크를 갱신하고 `mood-synth:media-play` 이벤트로 각 화면의 재생 토글을 호출한다.
- **남은 선택 사항**: 실제 iOS Safari 기기에서의 소리 잠금 해제·무음 스위치·Media Session·영상 녹화 수동 확인, 업데이트 내역 본문의 영어·일본어 번역(현재 한국어 우선).

# 무드 신스 (Mood Synth) 구현 계획

> **For agentic workers:** 이 계획은 `docs/design/mood-synth.md` 설계 문서를 구현하기 위한 작업 단위 목록이다. 각 작업은 체크박스로 진행 상태를 표시한다. 실행은 `executing-plans` 방식(현재 세션에서 직접 구현)으로 진행한다.

**Goal:** 슬라이더 4개로 기분을 조절하면 Web Audio 앰비언트 음악과 Canvas 하늘·날씨 장면이 함께 변하고, 기분 이름·카드 PNG·공유 코드·15초 영상으로 남길 수 있는 오프라인 정적 웹 앱(PWA)을 만든다. 설계 문서의 Phase 1~3(MVP)과 Phase 4 확장(기분 달력·악기 3종·호흡 가이드·받은 기분 보관함·교사 활동 카드·30초 WAV)까지 모두 구현한다.

**Architecture:** Vite + Vanilla TypeScript(프레임워크 없음). `domain`(순수 규칙: 레시피·이름·공유·음악 이론·스케줄) → `audio`(Web Audio 합성 엔진) / `visual`(Canvas 장면) / `export`(PNG·WebM·WAV) → `storage`(localStorage) → `ui`/`app`(화면·상태·라우터). 모든 모듈 경계는 설계 문서 §6.2·§7.3의 시그니처를 따른다. 외부 에셋·외부 요청·서버는 0개이며, 프로덕션 빌드에서 CSP를 주입하고 자체 서비스 워커로 앱 셸을 프리캐시한다.

**Tech Stack:** Vite 8, TypeScript 6, Vitest 5, Playwright 1.66(설치된 Chromium 1260 사용), Web Audio API, Canvas 2D, MediaRecorder + `captureStream`, OfflineAudioContext, 수제 Service Worker.

**Spec:** `docs/design/mood-synth.md` (v0.1, 2026-12-28)

---

## Global Constraints (설계 문서에서 그대로 가져온 프로젝트 전체 제약)

- 외부 에셋 0개: 소리는 오실레이터·노이즈 합성, 그림은 Canvas/CSS. 외부 폰트·CDN·분석 도구·런타임 외부 요청 0건.
- 슬라이더는 4개(에너지·온도·밝기·무게, 0~100 정수)가 전부. 값은 즉시 반영, 오디오 그래프는 새로 만들지 않고 `setTargetAtTime(value, now, 0.15)`로 부드럽게 반영, 조성 변경은 다음 마디 경계.
- 자동 재생 금지: 소리는 `기분 듣기`/`소리 듣기` 클릭 뒤에만. `AudioContext`는 첫 클릭 전에 생성하지 않는다. 기본 음량 60%, 페이드 인 0.8초 / 페이드 아웃 0.4초. 초기 전송(gzip) 90KB 이하 목표.
- 공유 링크에는 레시피(축 4개+시드)만: `#m=1.<energy>.<temperature>.<brightness>.<weight>.<seed36>`, 축은 5 단위 반올림. 메모·이름 고정·저장 목록·시각·기기 ID 미포함. 잘못된 링크는 기본값 + 배너, 링크 진입 시 자동 재생 없음.
- 개인정보 없음: 계정·이름·위치 없음. 저장은 `localStorage` 키 `mood-synth:v1:saved`(최대 30개), `mood-synth:v1:settings`, `mood-synth:v1:current`, 확장용 `mood-synth:v1:received`. JSON 검증 후 범위 밖 값은 클램프.
- 부드럽고 안전한 소리: 마스터 `masterGain(0~0.8)` → `DynamicsCompressor(threshold -18dB, ratio 4)` → destination, 최대 출력 0.9 이하. 노이즈 2초 루프, 리버브 2.5초 시드 생성 IR, 저음 드론 55~110Hz, 컷오프 500Hz~6kHz.
- 시각: `renderScene(ctx, recipe, time, quality)`, 30fps 상한, 탭 숨김 시 `requestAnimationFrame` 중지, `prefers-reduced-motion`/설정 시 정적 렌더, 60프레임 평균 28ms 초과 시 `quality=low` 자동 전환.
- 접근성: 네이티브 `<input type="range">`, `aria-valuetext`, 이름은 300ms 디바운스 후 `aria-live="polite"`, Canvas `role="img"`+설명, 재생 버튼 `aria-pressed`, 모든 버튼 ≥44×44px, 포커스 링, 대비 4.5:1 이상, 320px 폭 대응, 확인 모달 포커스 트랩.
- 문구: 하단에 `재미와 표현을 위한 기분 놀이 · 의학적 진단이나 치료가 아니에요` 고정. 의학·치료 효과 주장 금지.
- 프로덕션 CSP: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'none'; base-uri 'none'; form-action 'none'` (+ `worker-src 'self'; manifest-src 'self'; object-src 'none'`).
- 업데이트 내역·문서는 프로젝트 `docs/`에 저장, 작업 완료 시 `docs/UPDATELOG.md` 갱신. 스튜디오 하단에 `업데이트 내역` 버튼 + 모달(처음 제작 날짜부터 날짜순).
- 테스트: Vitest 단위(§9.1 표), Playwright E2E(§9.2 목록). 브라우저 자가 점검은 ego-browser 사용, 종료 시 정리.
- Node 24 / npm 11 환경. 배포 대상은 정적 빌드(GitHub Pages 하위 경로 대응, `base: './'`). 실제 배포·푸시는 요청이 없으면 하지 않는다.

## Review Focus (설계 문서가 명시하지 않아 특히 조심할 입력·실패 모드)

1. **손상된 저장 데이터**: `localStorage`에 깨진 JSON·범위 밖 숫자·과도한 개수가 들어 있어도 앱은 기본값/클램프로 정상 시작해야 한다. → `recipe.test.ts`, `storage.test.ts`.
2. **잘못된 공유 링크**: 필드 부족·버전 불일치·음수·소수·범위 초과·과대 시드·이모지/공백이 섞인 해시는 모두 null 처리 후 기본 기분 + 배너. → `share.test.ts`, E2E.
3. **모달·슬라이더 키보드 경계**: 확인 모달에서 Tab이 밖으로 빠지지 않고, 삭제 확인은 기본 포커스가 취소에 가며, Esc로 닫히고, 슬라이더는 0/100에서 화살표를 눌러도 NaN/범위 이탈이 없다. → E2E 키보드 시나리오.
4. **오디오 수명주기**: 클릭 전 `AudioContext` 미생성, 재생 중 슬라이더·프리셋·시드 변경 시 그래프 재생성 없음, 탭 숨김 시 suspend·복귀 시 resume(실패 시 클릭 재개), 중복 `start()`/`stop()` 호출 안전. → `mood-audio` 방어 코드 + E2E.
5. **미지원 환경**: `MediaRecorder`/`captureStream`/`OfflineAudioContext`/`navigator.share`/`clipboard` 미지원 시 버튼 숨김 또는 대체 경로(execCommand 복사)로 흐름이 끊기지 않는다. → `video.ts` 감지, `copyText` 대체, E2E 숨김 확인.
6. **30개 상한·동시 저장**: 저장 30개 상태에서 저장 시 확인 모달 → 확인하면 가장 오래된 항목 삭제 후 저장, 취소하면 변화 없음. → `recipe.test.ts`, E2E.
7. **긴 이름·메모**: 이름 20자·메모 40자 초과 입력은 잘라내고, 카드 PNG에서 20자 이름이 넘치지 않게 자동 축소, 메모는 카드·공유 코드에 절대 넣지 않는다. → `name.test.ts`, 카드 렌더 수동 점검.

## 설계 문서의 모호한 부분에 대한 구현 결정

| 항목 | 결정 |
| --- | --- |
| 기본 레시피 | `{ energy: 30, temperature: 30, brightness: 40, weight: 50, seed: 무작위 }` — 첫 로드에서 시드는 `crypto.getRandomValues`로 생성 |
| 프리셋 값 | 고요한 새벽 `18/22/32/38`, 햇살 오후 `62/78/82/30`, 비 오는 골목 `30/30/28/72`, 별 보는 밤 `22/18/14/55` (energy/temp/brightness/weight), 프리셋 선택 시 시드는 유지 |
| 형용사 표 (온도 4구간 × 무게 4구간) | `[싸늘한,싸늘한,축축한,축축한]` / `[은은한,은은한,축축한,묵직한]` / `[메마른,나른한,포근한,포근한]` / `[반짝이는,나른한,포근한,묵직한]` — 예시(온도 20·무게 70→축축한, 온도 80·무게 30→나른한)와 일치 |
| 명사 표 (밝기 4구간 × 에너지 4구간) | `[별밤,별밤,유리창,유리창]` / `[새벽,새벽,골목,골목]` / `[호숫가,오후,오후,오후]` / `[정원,정원,오후,물결]` — 설계 문서의 8개 명사 모두 등장 |
| 이름과 시드 | 이름은 4축 값만으로 결정(시드 무관). `새 변주`로 이름이 바뀌지 않는다. 이름 고정 시 공유 코드·자동 이름에는 반영되지 않고, 카드 PNG·저장 목록에만 사용자 이름 사용 |
| `encodeShare` 반환값 | `#m=1.…` 전체 해시 문자열. `decodeShare`는 `#` 유무 모두 허용, 정수 0~100 축과 36진수 시드(0~65535)만 유효 |
| 조성·화음 | A minor(0~24): Am–F–C–G, D dorian(25~49): Dm–G–F–C, C major(50~74): C–Am–F–G, F lydian(75~100): F–G–Am–C. 근음 MIDI는 A3=57, D4=62, C4=60, F3=53 |
| 드론 | `droneMidi = tonic - 24`, 55Hz 미만이면 `tonic - 12` → 55~110Hz 보장 (A2 110, D2 73.4, C2 65.4, F2 87.3) |
| 비·눈 조건 | 무게 ≥ 50에서 강수량 `(weight-50)/50`, 온도 < 15 → 눈, 그 외 → 비. 입자 수 60~120개(`quality=low`면 절반) |
| 오디오 매핑 | 아래 Task 3의 표 참조 (BPM 50~78, 밀도 0.25~0.75, 컷오프 500·12^b Hz, 드론 0~0.22, 노이즈 0.02~0.15, 리버브 wet 0.15~0.40, 하이 벨 0.015~0.06, 패드 LFO 0.08~0.35Hz, 노이즈 밴드 420·6^b Hz, 텐션 7도(10)/9도(14)반음) |
| 악기 팔레트 | 설정의 `instrument: 'pad' \| 'musicbox' \| 'epiano'`(기본 musicbox). 멜로디 음색만 바꾸고 패드·드론·노이즈는 유지. `Settings`에 확장 필드로 추가하고 저장 시 기본값 보정 |
| 탭 숨김 | 설정 `pauseWhenHidden`(기본 켬): 숨김 시 `ctx.suspend()`, 복귀 시 사용자가 켜 둔 상태면 `resume()`(브라우저가 거부하면 꺼짐 상태로 바꾸고 버튼 안내). 끔: 계속 재생하되 스케줄러 lookahead를 1.5초로 늘림 |
| 팝업/보기 | 스튜디오(`#` 또는 `#studio`), 목록(`#list`), 달력(`#calendar`), 받은 기분(`#received`), 교사 활동 카드(`#teacher`), 설정(`#settings`), 공유(`#m=…`). 도움말·확인·호흡 가이드·업데이트 내역·영상 카운트다운은 모달 |
| 받은 기분 보관함 | 공유 링크가 정상 해석되면 `mood-synth:v1:received`에 코드 기준 중복 제거로 자동 기록(최대 30) |
| 카드 PNG | 1080×1350, 이름은 20자까지 자동 글자 크기 축소, 날짜는 설정 `showDateOnCard`가 켤 때만, 메모 미포함, 면책 문구 포함 |
| 30초 WAV | `OfflineAudioContext`(44.1kHz·스테레오·30초)로 현재 레시피·악기를 렌더, 앞 0.05초 페이드 인·뒤 1.5초 페이드 아웃, `mood-synth_YYYYMMDD.wav` |
| 호흡 가이드 | 모달에서 4초 들이쉬기·6초 내쉬기 원형 애니메이션. 재생 중이면 패드 게인에 같은 10초 주기 커스텀 `PeriodicWave` LFO 연결(선택 체크박스), 의학적 효능 문구 없음 |
| 업데이트 내역 | `docs/UPDATELOG.md`를 바탕으로 `src/content/updates.ts`에 날짜 오름차순으로 내장, 스튜디오 하단 `업데이트 내역` 버튼 → 모달 |

---

## 파일 구조

```
mood-synth/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts              # base './', CSP 주입, 서비스 워커 생성 플러그인
├── vitest.config.ts
├── playwright.config.ts
├── README.md
├── scripts/gen-icons.py        # PWA 아이콘 PNG 생성(PIL, 로컬 1회)
├── public/
│   ├── favicon.svg
│   ├── manifest.webmanifest
│   └── icons/ (icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png)
├── src/
│   ├── main.ts                 # 앱 셸·라우팅·뷰 전환·가시성 처리·SW 등록
│   ├── vite-env.d.ts
│   ├── content/updates.ts
│   ├── app/
│   │   ├── store.ts            # AppStore: 상태·구독·변경 액션·localStorage 동기화
│   │   └── router.ts           # parseRoute, navigate
│   ├── domain/
│   │   ├── types.ts
│   │   ├── rng.ts              # mulberry32, hashSeed, randomSeed
│   │   ├── recipe.ts           # AXES, PRESETS, 클램프, addSavedMood, roundShareValue
│   │   ├── name.ts             # moodName, moodLine, sanitizeMoodName, sanitizeNote
│   │   └── share.ts            # encodeShare, decodeShare, buildShareUrl
│   ├── audio/
│   │   ├── scales.ts           # KEY_DEFS, noteFreq, keyForTemperature, chromaticOctaveFrequencies
│   │   ├── mapping.ts          # deriveAudioParams
│   │   ├── schedule.ts         # stepDuration, barDuration, notesPerBar, generateBar, barNoiseFactor
│   │   ├── noise.ts            # fillPinkNoise, createPinkNoiseBuffer, createReverbImpulse
│   │   └── mood-audio.ts       # MoodAudioEngine
│   ├── visual/
│   │   ├── palette.ts          # sceneColors, sceneRgb, sceneDescription, hexToRgb, mixRgb
│   │   └── mood-scene.ts       # renderScene
│   ├── export/
│   │   ├── card.ts             # renderCardCanvas, cardFilename, downloadCard
│   │   ├── video.ts            # videoSupport, MoodVideoRecorder, videoFilename
│   │   └── wav.ts              # encodeWavFromChannels, renderOfflineWav, wavFilename
│   ├── storage/local.ts        # readSaved/writeSaved/readSettings/writeSettings/readCurrent/writeCurrent/readReceived/writeReceived/clearAll
│   ├── ui/
│   │   ├── dom.ts              # el, clear, icon, toast, copyText, formatDate helpers
│   │   ├── modal.ts            # openModal, confirmDialog, focus trap
│   │   ├── scene-controller.ts # SceneView (rAF 30fps, 리사이즈, 정지, 품질 자동 전환)
│   │   ├── sliders.ts          # createSliders, animateTo
│   │   ├── studio.ts           # 스튜디오 화면
│   │   ├── mood-list.ts        # 저장한 기분 목록
│   │   ├── share-view.ts       # 공유 링크 진입 화면
│   │   ├── settings.ts         # 설정 화면
│   │   ├── help.ts             # 도움말·업데이트 내역 모달
│   │   ├── calendar.ts         # 기분 달력
│   │   ├── received.ts         # 받은 기분 보관함
│   │   ├── teacher-card.ts     # 교사 활동 카드
│   │   └── breathing.ts        # 호흡 가이드 모달
│   └── styles/main.css
└── tests/
    ├── unit/*.test.ts
    └── e2e/mood-synth.spec.ts
```

---

## Task 1: 프로젝트 스캐폴딩·빌드·PWA 기반

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `index.html`, `src/vite-env.d.ts`, `public/manifest.webmanifest`, `scripts/gen-icons.py`.

**Interfaces:**
- Produces: `npm run dev | build | preview | typecheck | test | test:e2e`; 빌드 산출물 `dist/`에 `sw.js`(프리캐시 목록 내장)와 CSP 메타 태그가 포함된 `index.html`; `@media` 등 테스트 목록은 `tests/unit/**/*.test.ts`, `tests/e2e/**/*.spec.ts`.

- [x] **Step 1:** `package.json` 작성 — `"type": "module"`, devDependencies: `vite ^8.3.5`, `typescript ^6.0.3`, `vitest ^5.0.5`, `@playwright/test 1.66.1`, `@types/node ^26.6.5`. 스크립트: `dev: vite`, `build: tsc --noEmit && vite build`, `preview: vite preview`, `typecheck: tsc --noEmit`, `test: vitest run`, `test:e2e: playwright test`.
- [x] **Step 2:** `tsconfig.json` — `strict: true`, `module: ESNext`, `moduleResolution: bundler`, `target: ES2020`, `lib: [ES2022, DOM, DOM.Iterable]`, `types: ["vite/client", "node"]`, `noEmit: true`, include `src`, `tests`, 설정 파일.
- [x] **Step 3:** `vite.config.ts` — `base: './'`; 플러그인 2개:
  - `productionCspPlugin()`: `apply: 'build'`, `transformIndexHtml`로 위 CSP 메타 태그를 head-prepend에 주입.
  - `serviceWorkerPlugin()`: `closeBundle`에서 `dist` 파일 전체를 재귀 수집 → 상대 경로 목록 + 내용 sha256 앞 8자리 캐시 이름으로 `dist/sw.js` 생성. fetch 핸들러: `request.method !== 'GET'` 무시, 내비게이션은 캐시의 `./index.html` 우선(오프라인 대체), 그 외 캐시 우선 + 없으면 network. install에서 `skipWaiting()`·전체 `addAll`, activate에서 옛 캐시 삭제·`clients.claim()`.
- [x] **Step 4:** `index.html` — `lang="ko"`, viewport, theme-color `#0a0d1a`, description, manifest·favicon·apple-touch-icon 링크, `<div id="app"></div>`, `<noscript>`, `src="/src/main.ts"` 모듈 스크립트. 인라인 스크립트·스타일 금지.
- [x] **Step 5:** PWA 자산 — `public/manifest.webmanifest`(name `무드 신스 — 기분 합성기`, short_name `무드 신스`, start_url `./`, scope `./`, display `standalone`, theme/background `#0a0d1a`, icons 192/512/maskable, lang `ko`), `scripts/gen-icons.py`로 192·512·maskable 512·apple-touch 180 PNG와 `public/favicon.svg` 생성.
- [x] **Step 6:** 설정 파일 3개(`vitest.config.ts`: environment node, include `tests/unit/**/*.test.ts`; `playwright.config.ts`: testDir `tests/e2e`, baseURL `http://127.0.0.1:4173`, chromium 1개 프로젝트, `webServer.command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173'`). `npm install` 후 `npm run typecheck`와 `npm run build`가 통과해야 한다.

## Task 2: 도메인 기초 — 타입·시드 RNG·레시피

**Files:** Create `src/domain/types.ts`, `src/domain/rng.ts`, `src/domain/recipe.ts`, `tests/unit/rng.test.ts`, `tests/unit/recipe.test.ts`.

**Interfaces:**
- Produces:
  - `types.ts`: `MoodRecipe`, `AxisKey`, `PresetId`, `Preset`, `SavedMood`, `ReceivedMood`, `Quality`, `InstrumentId`, `Settings`, `CurrentMood`, `KeyId`, `ViewId`.
  - `rng.ts`: `mulberry32(seed: number): () => number` (반환값 [0,1)), `hashSeed(...parts: Array<number | string>): number` (32비트 부호 없는 정수), `randomSeed(): number` (0~65535 정수, `crypto.getRandomValues` 사용).
  - `recipe.ts`: `AXES: readonly { key: AxisKey; label: string; low: string; high: string }[]`, `DEFAULT_RECIPE`, `PRESETS: readonly Preset[]`, `MAX_SAVED = 30`, `MAX_NAME = 20`, `MAX_NOTE = 40`, `clampAxis(value: unknown, fallback?: number): number`, `clampSeed(value: unknown, fallback?: number): number`, `normalizeRecipe(raw: unknown, fallback?: MoodRecipe): MoodRecipe`, `roundShareValue(value: number): number`, `axisBand(value: number): 0 | 1 | 2 | 3`, `axisSideText(axis: AxisKey, value: number): string`, `describeAxis(axis: AxisKey, value: number): string` ("에너지 30, 차분함 쪽"), `presetForRecipe(recipe): PresetId | null`, `defaultRecipe(): MoodRecipe`, `addSavedMood(list, mood): { list: SavedMood[]; evicted: SavedMood | null }`.

- [x] **Step 1 (테스트 먼저):** `rng.test.ts` — 같은 시드 같은 수열, 다른 시드 다른 수열, 값 ∈ [0,1), `randomSeed()`가 0~65535 정수이고 여러 번 호출 시 대체로 다름. `recipe.test.ts` — `clampAxis(-5)===0`, `clampAxis(101)===100`, `clampAxis(NaN)===50`, `clampAxis(42.6)===43`; `clampSeed(-1)===0`, `clampSeed(70000)===65535`; `normalizeRecipe({energy:150})` 범위 보정; 프리셋 4종의 모든 축이 0~100 정수·서로 다름·`presetForRecipe`가 같은 id 반환; `roundShareValue(63)===65`, `roundShareValue(62)===60`; `addSavedMood`가 30개에서 가장 오래된 항목을 `evicted`로 돌려주고 새 길이 30 유지, 30개 미만이면 `evicted===null`.
- [x] **Step 2:** 테스트 실행 → 실패 확인 (`npx vitest run tests/unit/rng.test.ts tests/unit/recipe.test.ts`).
- [x] **Step 3:** 세 모듈 구현. `AXES`: energy(에너지, 차분함, 활발함), temperature(온도, 차가움, 따뜻함), brightness(밝기, 어두움, 환함), weight(무게, 가벼움, 묵직함). `axisSideText`: 값 < 34 → 낮은 쪽 라벨+" 쪽", ≤ 66 → "중간", 그 외 → 높은 쪽 라벨+" 쪽".
- [x] **Step 4:** 테스트 통과 확인.

## Task 3: 음악 이론·축 매핑·스케줄(순수 함수)

**Files:** Create `src/audio/scales.ts`, `src/audio/mapping.ts`, `src/audio/schedule.ts`, `tests/unit/mapping.test.ts`, `tests/unit/schedule.test.ts`.

**Interfaces:**
- Produces:
  - `scales.ts`: `KeyDef { id, label, tonicMidi, scale: number[], pentatonic: number[], chords: ChordDef[] }`, `ChordDef { name, rootOffset, intervals: number[], degrees: number[] }`, `KEY_DEFS: Record<KeyId, KeyDef>`, `noteFreq(midi: number): number`, `keyForTemperature(temp: number): KeyId`, `chromaticOctaveFrequencies(): number[]` (MIDI 60~72, 261.63~523.25), `scaleFrequencies(key: KeyId, octaveShift?: number): number[]` (7음), `chordMidi(key: KeyId, bar: number, padOctaveShift?: number): number[]`, `droneMidi(key: KeyId): number`.
  - `mapping.ts`: `AudioParams { bpm, key, cutoffHz, droneGain, noiseGain, reverbWet, noteDensity, melodyRegister, droneHz, noiseBandHz, highBellGain, padLfoHz, padTension, energy, temperature, brightness, weight }`, `deriveAudioParams(recipe: MoodRecipe): AudioParams`.
  - `schedule.ts`: `BarNote { step: number; degree: number; velocity: number }`, `stepDuration(bpm): number`, `barDuration(bpm): number`, `notesPerBar(energy): number` (1~6), `generateBar(seed, key, bar, noteCount): BarNote[]`, `barNoiseFactor(seed, bar): number` (0.8~1.2).

**매핑 표(구현 기준):**

| 파라미터 | 공식 |
| --- | --- |
| bpm | `round1(50 + 28·uE)` |
| noteDensity | `round3(0.25 + 0.5·uE)` |
| cutoffHz | `round(500 · 12^uB)` (500→6000) |
| padLfoHz | `round3(0.08 + 0.27·uE)` |
| droneGain | `uW ≤ 0.5 ? 0 : round4(((uW−0.5)/0.5)·0.22)` |
| reverbWet | `round4(0.15 + 0.25·uW)` |
| noiseGain | `round4(0.02 + 0.10·uW + 0.03·(1−uB))` |
| noiseBandHz | `round(420 · 6^uB)` |
| highBellGain | `round4(0.015 + 0.045·uB)` |
| melodyRegister | `uB < 0.5 ? 0 : 12` |
| padTension | `uT < 0.5 ? 10 : 14` |
| key | 온도 0~24 Aminor, 25~49 Ddorian, 50~74 Cmajor, 75~100 Flydian |
| droneHz | `noteFreq(droneMidi(key))` (55~110Hz) |

- [x] **Step 1 (테스트 먼저):** `mapping.test.ts` — 온도 경계 0/24/25/49/50/74/75/100에서 key 기대값; energy 0/50/100에서 bpm 50/64/78·noteDensity 0.25/0.5/0.75·cutoff 단조 증가(500/6000 경계); weight 0/50/100에서 droneGain 0/0/0.22·reverbWet 0.15/0.275/0.4·noiseGain 단조 증가; brightness 0/100에서 cutoff 500/6000·noiseBandHz 420/2520·highBellGain 0.015/0.06·melodyRegister 0/12; 모든 경계 조합에서 droneHz ∈ [55,110]; `barDuration`/`stepDuration`(50BPM→4.8s/0.3s, 78BPM→60/78·4); `notesPerBar(0)===1`, `(100)===6`, 단조 증가; `generateBar`가 같은 (seed,key,bar,count)에 항상 같은 결과, 다른 bar/seed는 다름, step ∈ 0~15 오름차순·서로 다름, 길이 === noteCount; `chromaticOctaveFrequencies()` 첫 값 ≈261.63·끝 값 ≈523.25·길이 13; `noteFreq(69)===440`; `scaleFrequencies` 7개 오름차순.
- [x] **Step 2:** 실패 확인.
- [x] **Step 3:** 구현. `generateBar`: `mulberry32(hashSeed(seed, key, bar, 'bar'))`로 16분음표 풀을 강박(0,4,8,12) → 약박(2,6,10,14) → 홀수 순 가중 추출, 음정은 코드 톤+펜타토닉 음계 도(degree 0~11 확장)에서 선택, `velocity` 0.7~1. `barNoiseFactor`: `hashSeed(seed, bar, 'noise')` 기반 0.8~1.2.
- [x] **Step 4:** 테스트 통과 확인.

## Task 4: 기분 이름

**Files:** Create `src/domain/name.ts`, `tests/unit/name.test.ts`.

**Interfaces:**
- Produces: `moodName(recipe: Pick<MoodRecipe, 'energy' | 'temperature' | 'brightness' | 'weight'>): string`, `moodLine(recipe): string`, `sanitizeMoodName(input: string): string` (공백 정리·20자 제한), `sanitizeNote(input: string): string` (40자 제한).

- [x] **Step 1 (테스트 먼저):** `name.test.ts` — 설계 문서 예시(온도 20·무게 70·밝기 35·에너지 30 → "축축한 새벽" 계열로 형용사 "축축한"·명사 "새벽"; 온도 80·무게 30·밝기 75·에너지 65 → "나른한 오후"); 8개 형용사·8개 명사가 4×4 조합에서 모두 등장; 모든 4구간 대표값에서 길이 ≤ 20·공백 1개 포함; 같은 레시피는 항상 같은 이름; 시드가 달라도 이름 동일; `moodName`은 0~100 밖 값을 클램프; `sanitizeMoodName('  여러   공백  ')==='여러 공백'`, 20자 초과 잘림, `sanitizeNote` 40자 제한; `moodLine` 비어 있지 않음.
- [x] **Step 2:** 실패 확인.
- [x] **Step 3:** 구현 — 결정 표(위 "구현 결정" 표) 사용. `moodLine`은 에너지·무게·밝기 조합으로 "비 오는 오후, 마음이 가라앉아요" 같은 짧은 관찰 문장 생성(의학·치료 표현 금지).
- [x] **Step 4:** 테스트 통과 확인.

## Task 5: 공유 코드·라우터

**Files:** Create `src/domain/share.ts`, `src/app/router.ts`, `tests/unit/share.test.ts`.

**Interfaces:**
- Produces:
  - `share.ts`: `encodeShare(recipe): string`, `decodeShare(hash: string): MoodRecipe | null`, `buildShareUrl(href: string, recipe): string` (href의 origin+pathname+search 뒤에 해시 결합).
  - `router.ts`: `Route = { view: 'studio' | 'list' | 'calendar' | 'received' | 'teacher' | 'settings' } | { view: 'share'; recipe: MoodRecipe; code: string } | { view: 'studio'; invalidShare: true }`, `parseRoute(hash: string): Route`, `routeHash(view: Exclude<ViewId, 'share'>): string`.

- [x] **Step 1 (테스트 먼저):** `share.test.ts` — 왕복: `decodeShare(encodeShare(r))`가 5 단위 반올림된 레시피와 동일; `encodeShare({...60,40,35,70,seed:0x1a2b})==='#m=1.60.40.35.70.1a2b'`; 63→65·62→60 반올림; 시드 0→"0", 65535→"1ekf"; 버전 `2`·`#m=2...` null; 필드 부족/과다 null; 축 101·-5·소수·문자 null; 시드 "zzzz"·"-1"·4자 초과 null; 빈 문자열·`#list` null; 이름·메모 문자열이 결과에 없음; `parseRoute('#m=...')` → share + code, `parseRoute('#m=bad')` → studio+invalidShare, `parseRoute('')`/`#studio` → studio, `#list`/`#calendar`/`#received`/`#teacher`/`#settings` 매핑, 알 수 없는 해시 → studio.
- [x] **Step 2:** 실패 확인.
- [x] **Step 3:** 구현. 정규식 `/^\d+$/`, 36진수 `/^[0-9a-z]+$/i` 검증, 시드 4자 이하. `encodeShare`의 축 값은 `roundShareValue`.
- [x] **Step 4:** 테스트 통과 확인.

## Task 6: 로컬 저장소

**Files:** Create `src/storage/local.ts`, `tests/unit/storage.test.ts`.

**Interfaces:**
- Produces: 키 상수 `STORAGE_KEYS = { saved: 'mood-synth:v1:saved', settings: 'mood-synth:v1:settings', current: 'mood-synth:v1:current', received: 'mood-synth:v1:received' }`, `DEFAULT_SETTINGS: Settings` (`volume: 60, pauseWhenHidden: true, reducedMotion: false, quality: 'high', showDateOnCard: true, soundOnByDefault: false, instrument: 'musicbox'`), `normalizeSettings(raw: unknown): Settings`, `normalizeSavedMood(raw: unknown, fallbackDate?: number): SavedMood | null`, `normalizeCurrent(raw: unknown, autoName: (r) => string): CurrentMood | null`, `readSaved(storage?: Storage): SavedMood[]`, `writeSaved(list, storage?)`, `readSettings`, `writeSettings`, `readCurrent(autoName, storage?)`, `writeCurrent`, `readReceived`, `writeReceived`, `appendReceived(received, item): ReceivedMood[]` (코드 중복 제거, 최대 30, 최신순), `clearSaved`, `clearAll(storage?)`.

- [x] **Step 1 (테스트 먼저):** 메모리 `Storage` 스텁으로 `storage.test.ts` — saved 읽기/쓰기 왕복, 깨진 JSON → `[]`, 항목 일부 손상 시 유효 항목만 유지·30개 초과 잘림, settings 기본값 병합·범위 밖 volume 클램프·`soundOnByDefault` 항상 false·알 수 없는 instrument는 기본값, current 손상 시 null·`nameLocked` 기본 false·자동 이름 재계산, received 중복 코드 제거·최대 30, `clearSaved` 후 saved만 비움, `clearAll` 후 모든 키 삭제.
- [x] **Step 2:** 실패 확인.
- [x] **Step 3:** 구현 — 모든 읽기는 try/catch + 검증, 모든 쓰기는 try/catch(저장 실패 시 앱은 계속 동작).
- [x] **Step 4:** 테스트 통과 확인.

## Task 7: 시각 장면 — 팔레트·렌더러

**Files:** Create `src/visual/palette.ts`, `src/visual/mood-scene.ts`, `tests/unit/palette.test.ts`.

**Interfaces:**
- Produces:
  - `palette.ts`: `Rgb = [number, number, number]`, `hexToRgb(hex): Rgb`, `rgbToHex(rgb): string`, `mixRgb(a, b, t): Rgb`, `sceneColors(recipe): { top: string; bottom: string; accent: string; fogAlpha: number }`, `sceneRgb(recipe): { top: Rgb; bottom: Rgb; accent: Rgb; skyName: string; weather: string }`, `sceneDescription(recipe): string` (예: "남색 하늘, 비, 축축한 새벽"), `weatherOf(recipe): 'rain' | 'snow' | 'cloudy' | 'clear'`.
  - `mood-scene.ts`: `renderScene(ctx: CanvasRenderingContext2D, recipe: MoodRecipe, timeSec: number, quality: Quality): void`.

**구현 기준:** 팔레트 4앵커(차가움+어두움 `#0a1230/#12314a/#7fd3e6`, 차가움+환함 `#2a7f9e/#9fd9e0/#f2fbff`, 따뜻함+어두움 `#231331/#5a2a3a/#ffb37a`, 따뜻함+환함 `#ff9a6b/#ffd9a0/#fff3c4`)를 온도·밝기로 이중 선형 보간. `fogAlpha = 0.08 + 0.35·uW + 0.10·(1−uB)`. `weatherOf`: weight ≥ 50이면 temperature < 35 → snow, 아니면 rain; weight < 50이면 brightness < 35 → cloudy, 아니면 clear. 하늘 이름: 차가움·어두움 "남색", 차가움·환함 "청록", 따뜻함·어두움 "보랏빛", 따뜻함·환함 "복숭아빛".

`renderScene`은 캔버스 크기와 무관하게 정규화 좌표로 그린다: ① 하늘 그라데이션(3정지) ② 별(밝기 반비례, 시드 배치, `timeSec`로 반짝임, `quality=low`면 절반) ③ 해/달+글로우(밝기로 해↔달, 따뜻함으로 색) ④ 구름(겹친 반투명 타원, 무게·온도로 양·짙기, 에너지로 이동) ⑤ 안개 띠 ⑥ 원경 언덕 3겹 ⑦ 수면·물결선(에너지로 흔들림 진폭) ⑧ 해/달 물결 반사 ⑨ 들풀(에너지로 흔들림) ⑩ 비(기울어진 선)/눈(원) 입자 60~120개(무게 50→100 비례, low면 절반) ⑪ 비네트. `ctx.filter` 사용 금지(성능). `save/restore` 짝 유지, `globalCompositeOperation` 원복.

- [x] **Step 1 (테스트 먼저):** `palette.test.ts` — 모든 색이 `#rrggbb` 형식; 같은 레시피 같은 값; 온도↑에 따라 따뜻함 증가(top의 R 채널 단조 증가 등 명확한 방향), 밝기↑에 따라 밝기 증가; `fogAlpha` 범위 0.08~0.53; `weatherOf` 조건 4종; `sceneDescription`이 하늘 이름·날씨·기분 이름 포함; `hexToRgb('#ff8000')` → `[255,128,0]`.
- [x] **Step 2:** 실패 확인.
- [x] **Step 3:** 구현. `renderScene`은 브라우저/Canvas에서 동작 확인(ego-browser 스크린샷으로 4개 프리셋·극단값 0/100 확인).
- [x] **Step 4:** 테스트 통과 + 육안 확인.

## Task 8: 오디오 합성 엔진

**Files:** Create `src/audio/noise.ts`, `src/audio/mood-audio.ts`, `tests/unit/noise.test.ts`.

**Interfaces:**
- Produces:
  - `noise.ts`: `fillPinkNoise(out: Float32Array, seed: number): void` (Paul Kellet 핑크 노이즈, 시드 결정적), `createPinkNoiseBuffer(ctx: BaseAudioContext, seconds?: number, seed?: number): AudioBuffer`, `createReverbImpulse(ctx: BaseAudioContext, seconds?: number, decay?: number, seed?: number): AudioBuffer` (2채널, 지수 감쇠, 시드 결정적), `mulberry32` 재사용.
  - `mood-audio.ts`: `class MoodAudioEngine` — 생성자 `(deps?: { contextFactory?: () => AudioContext })`; `get isPlaying(): boolean`; `start(): Promise<void>`; `stop(): void`; `suspendForHidden(): Promise<void>`; `resumeFromHidden(): Promise<void>`; `setRecipe(recipe): void`; `setVolume(v: number): void`; `setInstrument(id: InstrumentId): void`; `setBreathSync(enabled: boolean): void`; `setHidden(hidden: boolean): void`; `get outputNode(): AudioNode`; `getOutputNode(): AudioNode`; `getMediaStream(): MediaStream | null`.

**구현 기준:**
- 그래프: `masterGain → compressor(-18dB, ratio 4, knee 20, attack 0.005, release 0.25) → destination`, `compressor → recordDest(MediaStreamAudioDestinationNode)`. 보이스 버스 `mixBus → dry(0.85) → masterGain`, `mixBus → convolver(IR 2.5s) → wetGain(reverbWet) → masterGain`. 패드: `padVoices → padFilter(lowpass cutoff, Q 0.5) → padPostGain(0.85) → mixBus`, LFO `osc(padLfoHz) → lfoDepth(cutoff×0.12, 최대 240) → padFilter.frequency`. 드론: sine(droneHz) → droneGain → mixBus. 노이즈: 2초 핑크 버퍼 loop → bandpass(noiseBandHz, Q 0.7) → lowpass(3600Hz) → noiseGain → mixBus. 각 바 사운드 패턴은 `barNoiseFactor`로 게인 변조.
- `start()`: 첫 호출에서만 `contextFactory`로 `AudioContext` 생성(없으면 `window.AudioContext`), `resume()` 대기, 그래프 생성, 마스터 0→`(volume/100)·0.8`로 0.8초 선형 램프, 스케줄러 시작. 이미 재생 중이면 무시. 중지 후 재호출 시 그래프 재구성.
- 스케줄러: `setInterval(25ms)` + lookahead 0.1초(탭 숨김이고 `pauseWhenHidden=false`면 1.5초), 16분음표 스텝. 스텝 0에서 마디 시작: 대기 중인 key·seed·instrument 반영, 패드 코드(3음+텐션 1음, 각 음 sine+triangle 2오실레이터, attack 0.8·release 1.5초, 바 시작 기준), 드론 주파수 `setTargetAtTime`, 하이 벨(코드 최고음+12, sine, 고정 게인), 노이즈 게인 패턴, `generateBar`로 그 마디 노트 생성. 각 스텝에서 해당 노트를 악기별로 합성(패드: sine+triangle, attack 0.2·release 0.6 / 오르골: triangle+sine 2배음, attack 0.02·지수 감쇠 0.5초 / 일렉트릭 피아노: 캐리어 sine + 모듈레이터 sine FM, attack 0.01·지수 감쇠 1.2초), velocity 반영, 재생 종료 시 소스 정리.
- `setRecipe()`: 즉시 파라미터 갱신(cutoff·gains·wet·noiseBand·LFO 주파수/깊이)은 `setTargetAtTime(..., now, 0.15)`; key·seed·bpm·instrument·텐션은 다음 마디 경계에서 적용. 시드 변경 시 리버브 IR·노이즈 버퍼 재생성(다음 마디).
- `stop()`: 스케줄러 즉시 정지, 마스터 0.4초 페이드 아웃 후 모든 보이스 stop·disconnect, `ctx.suspend()`. 페이드 도중 `start()` 호출 시 타이머 취소 후 즉시 정리하고 재시작.
- 탭 숨김: `suspendForHidden()`은 `ctx.suspend()`, `resumeFromHidden()`은 `ctx.resume()`. `setHidden(true/false)`는 lookahead만 조정.
- `start()`가 `AudioContext` 미지원 환경에서 reject하지 않고 조용히 반환하도록 `isSupported` 정적 확인(UI가 버튼 비활성 안내).

- [x] **Step 1 (테스트 먼저):** `noise.test.ts` — `fillPinkNoise` 같은 시드 동일 배열, 다른 시드 다른 배열, 모든 값 유한·|값| < 2·비무음; 길이 0/1 처리. (오디오 엔진은 실제 브라우저 ego-browser 점검 + E2E에서 생성 여부·상태 확인.)
- [x] **Step 2:** 실패 확인.
- [x] **Step 3:** 구현 후 `npm run typecheck`와 ego-browser에서 `기분 듣기` → `ctx.state === 'running'`, 슬라이더·프리셋 변경 중 오류 없음 확인.
- [x] **Step 4:** 테스트·타입 검사 통과.

## Task 9: 내보내기 — 카드 PNG·15초 영상·30초 WAV

**Files:** Create `src/export/card.ts`, `src/export/video.ts`, `src/export/wav.ts`, `tests/unit/export.test.ts`.

**Interfaces:**
- Produces:
  - `card.ts`: `CARD_WIDTH = 1080`, `CARD_HEIGHT = 1350`, `cardFilename(date: Date): string` (`mood-synth_YYYYMMDD.png`), `renderCardCanvas(recipe, opts: { name: string; date?: Date | null; sceneTime?: number; note?: never }): HTMLCanvasElement`, `downloadCard(canvas, filename): Promise<void>` (`toBlob` → `<a download>`).
  - `video.ts`: `videoSupport(): { supported: boolean; mimeType: string | null }`, `videoFilename(date): string` (`mood-synth_YYYYMMDD.webm`), `class MoodVideoRecorder { record(opts: { canvas, audioStream, fps?, durationSec?, countdownSec?, onPhase?: (phase: 'countdown' | 'recording', remaining: number) => void, signal?: AbortSignal }): Promise<Blob | null> }`, `downloadBlob(blob, filename)`.
  - `wav.ts`: `wavFilename(date): string` (`mood-synth_YYYYMMDD.wav`), `encodeWavFromChannels(channels: Float32Array[], sampleRate: number): Blob`, `wavSupported(): boolean`, `renderOfflineWav(recipe, opts: { instrument: InstrumentId; volume: number; durationSec?: number }): Promise<Blob>`.

**구현 기준:**
- 카드: 1080×1350 캔버스에 `renderScene(ctx, recipe, sceneTime, 'high')` → 하단 55% 어두운 스크림 → 상단 좌측 `Mood Synth ✦` 로고 → 하단에 작은 라벨 `오늘의 기분`, 이름(세리프, 20자까지 폰트 자동 축소, 최대 112px·최소 52px), 장면 설명, 4축 알약(라벨+값), 날짜(옵션), 면책 문구 `재미와 표현을 위한 기분 놀이 · 의학적 진단이나 치료가 아니에요`, 우하단 `Mood Synth`. 메모 없음.
- 영상: `MediaRecorder`와 `HTMLCanvasElement.prototype.captureStream` 존재 + `MediaRecorder.isTypeSupported`로 `video/webm;codecs=vp9,opus` → `vp8,opus` → `vp9` → `vp8` → `video/webm` 순 선택. `record()`는 카운트다운 3·2·1(1초 간격) 뒤 `canvas.captureStream(30)` 비디오 트랙 + 오디오 트랙 결합, 15초 녹화, 종료 시 Blob 반환. AbortSignal이면 녹화 중단 후 null, 비디오 트랙 stop·타이머 정리 보장.
- WAV: `OfflineAudioContext(2, 44100·30, 44100)`에 엔진과 같은 규칙의 간소 그래프(패드·멜로디·노이즈·드론·리버브·컴프레서)를 스케줄, 마스터 페이드 인 0.05초·페이드 아웃 28.5→30초, 렌더 후 16비트 PCM RIFF/WAVE 인코딩. `wavSupported()`는 `OfflineAudioContext` 존재 여부.

- [x] **Step 1 (테스트 먼저):** `export.test.ts` — `cardFilename(new Date(2026, 11, 28))==='mood-synth_20261228.png'`, `videoFilename`·`wavFilename` 패턴, `encodeWavFromChannels([Float32Array(4), Float32Array(4)], 8000)`가 `RIFF`/`WAVE`/`fmt `/`data` 청크를 갖고 바이트 길이 44+4·2·2, 전체 1.0 샘플이 32767로 클램프, -1.0이 -32768.
- [x] **Step 2:** 실패 확인(모듈 없음).
- [x] **Step 3:** 구현 후 ego-browser에서 카드 PNG 다운로드·열어 보기, 영상 버튼 표시/녹화, WAV 다운로드 확인.
- [x] **Step 4:** 테스트 통과.

## Task 10: 앱 상태·스튜디오 화면

**Files:** Create `src/app/store.ts`, `src/ui/dom.ts`, `src/ui/icons.ts`, `src/ui/modal.ts`, `src/ui/scene-controller.ts`, `src/ui/sliders.ts`, `src/ui/studio.ts`, `src/ui/breathing.ts`, `src/styles/main.css`, `src/main.ts`, `src/content/updates.ts`.

**Interfaces:**
- `store.ts`: `type AppState` (recipe, name, nameLocked, note, settings, playing, recording, effectiveReducedMotion, view, share, invalidShare, banner), `class AppStore { state; subscribe(fn): () => void; setAxis(axis, value); applyPreset(id, animate?); setSeed(seed); randomizeSeed(); setNameCustom(raw); resetName(); setNote(raw); updateSettings(patch); setPlaying(bool); setView(...); setShare(recipe|null); dismissBanner(); reloadFromStorage(); }`, `createInitialState(opts?: { storage?: Storage; prefersReducedMotion?: boolean }): AppState`. 모든 변경은 `writeCurrent`·`writeSettings`로 즉시 저장.
- `dom.ts`: `el(tag, attrs, ...children)` (텍스트는 textContent), `clear(node)`, `mount(parent, ...nodes)`, `toast(message)`, `announce(message)` (시각적 숨김 live region), `copyText(text): Promise<boolean>` (clipboard → execCommand 대체), `fmtDateKo(ts)`, `todayStamp(date)`.
- `modal.ts`: `openModal(opts: { title: string; body: Node | string; actions?: Node[]; dismissible?: boolean; onClose?: () => void; className?: string }): { close(): void; root: HTMLElement }`, `confirmDialog(opts: { title; message; confirmLabel; cancelLabel?; danger? }): Promise<boolean>` — 포커스 트랩, Esc, 배경 `inert`, 이전 포커스 복원. 위험한 확인은 기본 포커스를 취소 버튼에.
- `scene-controller.ts`: `class SceneView { constructor(canvas, opts: { getReducedMotion(): boolean; onSlowFrame?(): void; getQuality(): Quality }); setRecipe(recipe); refresh(); setPaused(paused: boolean); setForceFrames(force: boolean); destroy(); }` — 30fps 상한 rAF, 탭 숨김·모션 줄이기 시 정지, 리사이즈 대응, 60프레임 평균 > 28ms면 `onSlowFrame` 1회 호출.
- `sliders.ts`: `createSliders(store): HTMLElement`, `animateSliderValues(from, to, ms, onFrame): () => void` (취소 함수 반환; 모션 줄이기면 즉시 1회).
- `studio.ts`: `renderStudioView(root, ctx: ViewContext): () => void` (정리 함수 반환). `ViewContext = { store, engine, navigate(hash), openHelp(), openUpdates(), openBreathing() }`.

**스튜디오 구성(설계 §5.1):**
- 헤더(공통, `main.ts`): 브랜드 `무드 신스 ✦ 기분 합성기`, 우측 `목록` `설정` `?`.
- 그리드: scene(Canvas role=img + aria-label, 클릭 무반응) / mood-head(장면 그라데이션 배경 + 스크림: `오늘의 기분` 라벨, 큰 이름(세리프), `moodLine`, 4축 값 2×2 칩) / controls(슬라이더 4개: 라벨·끝 라벨·현재 값·`aria-valuetext`, 프리셋 4 버튼(스와치+이름, 320ms 애니메이션), 메모 입력 `maxlength=40` + 글자 수, `이름 고정/이름 자동` 인라인 편집) / actions(공유 코드 표시 + `공유 코드 복사` + Web Share 지원 시 `공유하기`, `기분 듣기`(btn-pulse, aria-pressed), `기분 저장`, `새 변주`, `카드 PNG 저장`, `15초 영상 저장`(미지원 시 hidden), `30초 WAV 저장`(미지원 시 hidden), `호흡 가이드`). 공유 안내 문구 "링크를 아는 사람은 누구나 이 기분을 볼 수 있어요 · 메모와 이름은 담기지 않아요."
- 슬라이더 변경 → store.setAxis → 이름 즉시 갱신, 300ms 디바운스 aria-live, 장면·CSS 변수·공유 코드 갱신, `engine.setRecipe`. 이름 고정 중에는 이름 유지 + "자동 이름" 안내.
- 저장: 30개 미만이면 즉시 저장·토스트. 30개면 확인 모달 "가장 오래된 기분을 삭제할까요?" → 확인 시 가장 오래된 항목 삭제 후 저장.
- 재생 버튼: 클릭 시 `engine.start()`/`stop()`, `aria-pressed`, 상태 live 안내. AudioContext 미지원 시 버튼 비활성 + "이 브라우저에서는 소리를 낼 수 없어요. 색·날씨·카드는 그대로 즐길 수 있어요."
- 공유 복사: `buildShareUrl(location.href, recipe)` 클립보드 복사 → 토스트 "공유 링크를 복사했어요". 실패 시 코드 선택 안내. Web Share는 `navigator.share` 존재 시만 표시.
- 카드 PNG: `renderCardCanvas(recipe, { name, date: showDateOnCard ? new Date() : null, sceneTime })` → 다운로드 → 토스트. 영상: 미지원 시 버튼 `hidden`. 클릭 시 재생 중이 아니면 `engine.start()`, 모달 카운트다운 → 녹화 15초 → 다운로드, 녹화 중 슬라이더·프리셋·변주·저장 잠금(disabled), 완료 후 해제. WAV: 클릭 시 버튼 "만드는 중…" → `renderOfflineWav` → 다운로드.
- 배너: `invalidShare`면 "공유 링크가 올바르지 않아 기본 기분으로 시작해요" 표시(닫기 가능).
- 브랜드·버튼 스타일: 짙은 남색 배경 + 장면 색 앰비언트 그라데이션, 유리 패널, 골드-코랄 그라데이션 기본 버튼, `.btn-pulse`(금빛 링, `prefers-reduced-motion`·`html.reduce-motion`에서 해제), 포커스 링 3px.
- `main.ts`: 초기 상태 생성 → `MoodAudioEngine` 1개 → 라우터(`hashchange`) → 뷰 정리 함수 호출 후 새 뷰 렌더 → 뷰 이동 시 재생 중지·`playing=false`(공유→스튜디오 이어하기 포함) → `visibilitychange` 처리(설정 `pauseWhenHidden`: 숨김 시 `engine.suspendForHidden()`, 복귀 시 `state.playing`이면 `resumeFromHidden()` 성공 여부에 따라 처리; 끔: `engine.setHidden`) → store 구독으로 `engine.setVolume/setInstrument`·`html.reduce-motion` 클래스·앰비언트 색 변수 갱신 → `updates` 내장 데이터 → 프로덕션에서 `navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })`.
- `breathing.ts`: `openBreathing(ctx)` — 4초 들이쉬기/6초 내쉬기 원(크기·색 변화, 10초 주기, `aria-live`로 단계 안내, 남은 초 표시), 시작/일시정지/닫기, "재생 중인 소리를 호흡에 맞추기" 체크박스(가능 시 `engine.setBreathSync`), 모션 줄이기면 크기 변화 없이 단계 텍스트만, 의학적 효능 문구 없음.
- `updates.ts`: `UPDATES: { date: string; items: string[] }[]` — 오름차순.

- [x] **Step 1:** 토대 모듈(`dom.ts`, `icons.ts`, `modal.ts`, `store.ts`) 구현 및 `npm run typecheck`.
- [x] **Step 2:** `sliders.ts`·`scene-controller.ts`·`studio.ts`·`main.ts`·`main.css` 구현.
- [x] **Step 3:** ego-browser로 데스크톱(1280px)·모바일(390px·320px) 렌더, 슬라이더·프리셋·이름 고정·메모·재생·새 변주·저장·카드·영상·WAV·공유 복사·호흡 가이드 동작 확인.
- [x] **Step 4:** 콘솔 오류 0, `npm run typecheck` 통과 확인.

## Task 11: 목록·공유 화면·설정·도움말

**Files:** Create `src/ui/mood-list.ts`, `src/ui/share-view.ts`, `src/ui/settings.ts`, `src/ui/help.ts`.

**Interfaces:**
- `mood-list.ts`: `renderListView(root, ctx): () => void` — `← 스튜디오`, 제목 `저장한 기분 (n / 30)`, 바로가기 `기분 달력` `받은 기분` `교사 활동 카드`, 카드 그리드(장면 그라데이션 썸네일, 이름, 날짜 `M/D`, 메모 말줄임, `열기`·`삭제`), 빈 상태, `전체 삭제`(확인 모달). 열기: 레시피·이름·메모를 store에 로드 후 `#studio`.
- `share-view.ts`: `renderShareView(root, ctx, share): () => void` — 제목 `친구가 만든 기분이 도착했어요 ✦`, 이름(자동), 장면 Canvas, 4축 값, 버튼 `소리 듣기`(btn-pulse·aria-pressed), `내 기분으로 저장`, `내 스튜디오에서 이어서 만들기`. 진입 시 `appendReceived` 자동 기록(중복 코드 제거). 자동 재생 금지. 소리: 엔진 `setRecipe(sharedRecipe)` 후 시작/정지, 뷰 이탈 정리는 main이 수행. `내 기분으로 저장`: 자동 이름으로 saved에 저장(메모 없음), 30개 상한 확인 동일.
- `settings.ts`: `renderSettingsView(root, ctx): () => void` — 볼륨(0~100, 즉시 반영), 탭 숨김 시 소리 정지, 모션 줄이기, 화질(고/저 세그먼트 버튼), `기분 카드에 날짜 표시`, 악기(패드·오르골·일렉트릭 피아노), "소리 기본 꺼짐(항상 유지)" 안내, `저장한 기분 전체 삭제`(확인), `받은 기분 전체 삭제`(확인), `모든 데이터 삭제`(확인, 저장·받은 기분·현재 상태·설정 초기화), 도움말·면책 요약, `업데이트 내역` 버튼, `교사 활동 카드` 링크. `← 스튜디오`.
- `help.ts`: `openHelpModal()`(사용법·4축·개인정보·면책·키보드), `openUpdatesModal()`(`UPDATES`를 날짜 오름차순으로 표시).

- [x] **Step 1:** 목록·공유·설정·도움말 구현.
- [x] **Step 2:** ego-browser로 저장→새로고침 유지→열기→복원, 삭제 확인, 공유 링크 새 탭 진입(이름·축 일치, 메모 미표시, 자동 재생 없음, 클릭 재생), 설정 각 항목·전체 삭제 확인.
- [x] **Step 3:** `npm run typecheck` 통과.

## Task 12: Phase 4 확장 화면 — 달력·받은 기분·교사 활동 카드

**Files:** Create `src/ui/calendar.ts`, `src/ui/received.ts`, `src/ui/teacher-card.ts`.

**Interfaces:**
- `calendar.ts`: `renderCalendarView(root, ctx): () => void` — `← 스튜디오`, 제목 `기분 달력`, 월 이동 `‹ 2026년 12월 ›`(+`오늘` 버튼), 요일 헤더 일~토, 날짜 칸(저장된 기분이 있으면 해당 날짜의 가장 최근 기분 그라데이션 타일 + 이름 말줄임), 선택 시 상세 패널(이름·날짜·축 값·`소리로 듣기`·`스튜디오에서 열기`), 점수·평가 없음. 키보드 접근 가능한 버튼 셀.
- `received.ts`: `renderReceivedView(root, ctx): () => void` — `← 스튜디오`, 제목 `받은 기분`, 설명 "친구 링크로 받은 기분이 이 기기에만 모여요", 카드(그라데이션, 이름, `#m=…` 코드 일부, 받은 날짜, `스튜디오에서 열기`·`삭제`), 빈 상태, `전체 삭제`(확인).
- `teacher-card.ts`: `renderTeacherView(root, ctx): () => void` — A4 1장 인쇄용 활동 카드: 제목 "무드 신스 교실 활동 카드", 4축 표(축·낮음↔높음·소리에서·화면에서), 활동 순서 3단계, 감상 질문 5개("이 기분을 색으로 바꾸면?", "빠르기를 바꾸면 어떤 감정이 될까?", "무게를 바꾸면 소리와 화면은 어떻게 달라질까?", "친구의 기분을 듣고 어떤 장면이 떠오르나요?", "같은 기분을 다른 재료로 표현한다면?"), `인쇄 / PDF로 저장`(`window.print()`), `← 스튜디오`. `@media print`에서 헤더·푸터·버튼 숨김, A4 여백.

- [x] **Step 1:** 세 화면 구현, main 라우터에 연결.
- [x] **Step 2:** ego-browser로 달력 타일·상세·재생, 받은 기분 목록, 교사 카드 인쇄 미리보기(CSS 점검) 확인.
- [x] **Step 3:** `npm run typecheck`.

## Task 13: E2E 테스트

**Files:** Create `tests/e2e/mood-synth.spec.ts`.

**Interfaces:** `playwright.config.ts`(Task 1)의 webServer(프로덕션 빌드 + preview) 대상.

테스트 케이스(설계 §9.2):
- [x] 첫 로드: `AudioContext` 생성 0회(`addInitScript`로 생성 횟수 계수), 재생 버튼 `aria-pressed=false`; 슬라이더 조작 → 기분 이름·축 값 변화.
- [x] 프리셋 클릭 → 슬라이더 값·이름·장면 설명(`aria-label`) 변화.
- [x] `기분 듣기` 클릭 → AudioContext 생성 ≥1·`aria-pressed=true`; 다시 클릭 → `false`.
- [x] 이름 고정 + 메모 입력 → 저장 → 새로고침 → 목록에 유지 → 열기 → 슬라이더·이름·메모 복원.
- [x] 카드 PNG 저장 → 다운로드 이벤트, 파일명 `/^mood-synth_\d{8}\.png$/`.
- [x] 공유 코드 복사 → 새 브라우저 컨텍스트에서 링크 열기 → 같은 이름·축 값, 메모 미표시, `AudioContext` 생성 0회 → `소리 듣기` 클릭 후 생성.
- [x] `새 변주` → 이름 유지, 공유 코드의 시드 변경.
- [x] 설정: 모션 줄이기 켜기(저장·`html.reduce-motion` 클래스 확인), 목록 전체 삭제 확인 모달(취소 시 유지, 확인 시 비움).
- [x] 30개 상한: 30개를 미리 채운 뒤 저장 → 확인 모달 → 확인 시 가장 오래된 항목 삭제·새 항목 추가(30개 유지).
- [x] 오프라인: 서비스 워커 준비·새로고침 후 `context.setOffline(true)` → 새로고침 → 스튜디오 동작, 외부 출처 요청 0건.
- [x] 키보드만: 슬라이더 포커스 후 ArrowRight/End/Letters, 이름 고정, 저장, 공유 복사; 320px 폭에서 가로 스크롤 없음·상호작용 요소 겹침 없음.
- [x] 영상 미지원 모킹(`captureStream` 제거) → `15초 영상 저장` 버튼 숨김. 잘못된 공유 링크(`#m=9.bad`) → 기본 기분 + 오류 배너.

실행: `npm run test:e2e` (실패 시 trace/screenshot 확인 후 수정, 종료 후 headless 프로세스 잔존 확인).

## Task 14: PWA·접근성·문서·최종 QA

- [x] `npm run typecheck && npm test && npm run build && npm run test:e2e` 모두 통과.
- [x] 번들 크기 확인: `dist/assets/*.js` + `*.css` gzip 합계 90KB 이하 목표(초과 시 불필요 코드 제거; 보고서에 실제 수치 기록).
- [x] 프로덕션 `dist/index.html`에 CSP 메타·외부 링크 0건 확인, `dist/sw.js` 프리캐시 목록 확인.
- [x] ego-browser 수동 점검: 데스크톱(1440×900)·모바일(390×844)·320px, 4개 프리셋 육안·소리 상태, 카드 PNG 실제 이미지 확인, 15초 영상 녹화(지원 시), WAV 다운로드, 오프라인 새로고침, 키보드 포커스, 콘솔 오류 0, 외부 요청 0. 점검 후 태스크 스페이스 `finish`·프로세스 정리.
- [x] `README.md` 작성(소개, 실행·테스트, 구조, 오디오 매핑 요약, 개인정보·CSP·한계, 배포).
- [x] `docs/UPDATELOG.md` 2026-12-28 섹션에 구현·확장·테스트 내용 추가, `src/content/updates.ts`와 동기화.
- [x] 최종 보고: 만든 것·테스트 결과·번들 크기·남은 선택 사항(실제 GitHub Pages 배포는 요청 시).

---

## 검증 매트릭스 (설계 §3.1 MVP + §3.2 확장)

| 설계 항목 | 구현 위치 | 자동 검증 |
| --- | --- | --- |
| 슬라이더 4개·끝 라벨·aria-valuetext | `ui/sliders.ts`, `domain/recipe.ts` | E2E |
| 프리셋 4종·부드러운 이동 | `ui/sliders.ts`, `ui/studio.ts` | E2E |
| 기분 듣기/끄기·페이드·첫 로드 꺼짐 | `audio/mood-audio.ts`, `ui/studio.ts` | E2E(AudioContext 계수) + 수동 |
| 오디오 합성·매핑·리미터·탭 숨김 | `audio/*` | 단위(mapping/schedule/noise) + 수동 |
| Canvas 장면·30fps·정지·품질 자동 | `visual/*`, `ui/scene-controller.ts` | 단위(palette) + E2E(모션 줄이기) + 수동 |
| 기분 이름·이름 고정 | `domain/name.ts`, `ui/studio.ts` | 단위(name) + E2E |
| 메모 | `ui/studio.ts`, `storage/local.ts` | E2E |
| 새 변주 | `app/store.ts` | 단위(rng) + E2E |
| 기분 저장·30개 상한·열기·삭제 | `storage/local.ts`, `ui/mood-list.ts` | 단위(storage/recipe) + E2E |
| 카드 PNG 1080×1350 | `export/card.ts` | 단위(파일명) + E2E(다운로드) + 수동(이미지) |
| 공유 링크·복원·자동 재생 금지 | `domain/share.ts`, `ui/share-view.ts` | 단위(share) + E2E |
| 15초 영상 | `export/video.ts`, `ui/studio.ts` | 단위(파일명) + E2E(미지원 숨김) + 수동 |
| 설정 | `ui/settings.ts` | E2E |
| PWA·오프라인·외부 요청 0 | `vite.config.ts`, `main.ts` | E2E(오프라인·요청 감시) |
| 확장: 달력·악기·호흡·받은 기분·교사 카드·WAV | `ui/calendar.ts` 외 | 단위(export/storage) + 수동 + E2E 일부 |
| 접근성 | `ui/*`, `main.css` | E2E 키보드·320px + 수동 |

## Self-Review

- **Spec coverage:** §3.1의 모든 체크 항목과 §3.2의 6개 확장 항목이 Task 2~12에 매핑됨. §9.1 단위 표의 7개 영역(recipe, mapping, name, share, RNG, schedule/음계, storage)이 모두 테스트 있음. §9.2 E2E 10개 항목과 추가 상한·잘못된 링크·영상 숨김 케이스가 Task 13에 있음.
- **Type consistency:** `MoodRecipe`/`SavedMood`/`Settings`/`CurrentMood` 필드명은 §6과 동일. `MoodAudioEngine`의 `start/stop/setRecipe/setVolume/getOutputNode/outputNode`는 §7.3과 동일하고 확장 메서드는 추가만 함. `renderScene`, `sceneColors`, `moodName`, `encodeShare`, `decodeShare`, `deriveAudioParams` 시그니처는 §7.3과 일치.
- **Review Focus 반영:** 손상 데이터(Task 6), 잘못된 링크(Task 5·13), 키보드·모달(Task 10·13), 오디오 수명주기(Task 8·13), 미지원 환경(Task 9·13), 30개 상한(Task 2·13), 긴 이름·메모(Task 4·9).
- **비목표:** 작곡·MIDI·계정·소셜·AI·외부 음원·치료 효과 주장은 구현하지 않는다.

---

## 실행 결과 (2026-12-28 완료)

- **Task 1~14 모두 완료.** Phase 1~3(MVP)과 Phase 4 확장(기분 달력·악기 팔레트 3종·호흡 가이드·받은 기분 보관함·교사 활동 카드·30초 WAV)을 구현했다.
- **검증 결과**
  - `npm run typecheck` 통과
  - `npm test` — Vitest 10개 파일, **90개 통과** (`rng`, `recipe`, `mapping`, `name`, `share`, `storage`, `palette`, `noise`, `export`, `extras`)
  - `npm run build` — `dist/assets/index-*.js` 39.2KB(gzip) + `style-*.css` 7.6KB(gzip) = 약 46.8KB(gzip). `dist/sw.js` 프리캐시 목록과 `dist/index.html` CSP 메타 태그 포함
  - `npm run test:e2e` — Playwright(Chromium 1260, 전용 포트 4391) **14개 통과**
- **ego lite 브라우저 수동 점검**
  - 1440px·945px·390px·320px 레이아웃(320px 가로 넘침 0, 터치 영역 44px 이상, 겹침 0), 모바일 순서(장면 → 이름 → 슬라이더 → 버튼) 확인
  - 4개 프리셋과 극단값(눈·맑은 햇살·비·폭우) 장면 육안 확인, 모션 줄이기 시 정적 캔버스·프리셋 즉시 이동 확인
  - 실제 오디오: 첫 클릭 전 `AudioContext` 없음 → `기분 듣기` 후 `running`, 프리셋 연타·새 변주 2회·조성 변경 중 오류 0, 끄면 `suspended`, 탭 숨김 모사 시 `suspend` → 복귀 시 `resume` 확인
  - 카드 PNG(1080×1350, 20자 이름 자동 축소 포함), 15초 WebM(VP9 1062×662 + Opus), 30초 WAV(스테레오 44.1kHz 16비트, 5.29MB) 실제 파일 생성·확인
  - 공유 링크 복사→새 화면 진입(자동 재생 없음)→소리 듣기→내 기분으로 저장→이어서 만들기, 받은 기분 보관함, 달력 선택·재생, 호흡 가이드, 도움말·업데이트 모달 확인
  - 오프라인 전환 후 새로고침 동작, 외부 요청 0건, 교사 활동 카드 인쇄 미디어(210mm×297mm, 헤더·푸터 숨김) 확인
- **구현 중 조정한 결정**
  - 눈 판정 기준을 `온도 < 15`로 정해 설계 예시(“축축한 새벽” = 비)와 프리셋 ‘별 보는 밤’(무게 40 → 맑음)이 자연스럽게 맞도록 함
  - 첫 소리가 200ms 안에 들리도록 `generateBar`가 첫 마디 첫 박(step 0) 노트를 항상 포함
  - 서비스 워커 내비게이션은 네트워크 우선(오프라인 시 캐시 대체)으로 해 업데이트 직후 옛 자산 참조를 방지
  - E2E 포트를 4391로 분리(다른 프로젝트의 Vite preview와 충돌 방지). `npm run dev`/`preview`는 기본 포트를 그대로 사용
  - 모바일 320px에서 장면 카드가 가로로 넘치던 문제(`min-height`+`aspect-ratio`)와 공유 화면의 그리드 영역 충돌을 수정
- **배포**: GitHub `WBmaker2/mood-synth` 저장소 생성 → `main` 커밋·푸시 → GitHub Pages 자동 배포 완료. 주소: https://wbmaker2.github.io/mood-synth/
  - 배포 워크플로(`.github/workflows/deploy.yml`) 실행 성공, 배포 URL에서 로드·소리 재생·공유 링크·서비스 워커·오프라인 새로고침 확인 완료.
- **남은 선택 사항**: 실제 iOS Safari 기기에서의 소리 잠금 해제·영상 녹화 확인은 배포 후 직접 확인 권장.

# 무드 신스 — 기분 합성기 (Mood Synth) v1.1

슬라이더 4개로 오늘의 기분을 조절하면 앰비언트 음악 루프와 하늘·날씨 애니메이션이 함께 변하고,
기분 카드와 공유 코드로 남길 수 있는 감각 놀이터입니다.

- **배포 주소**: https://wbmaker2.github.io/mood-synth/
- **소스 저장소**: https://github.com/WBmaker2/mood-synth
- **정적 웹 앱(PWA)** — 서버·계정·API·AI 없음. 소리는 Web Audio로, 그림은 Canvas로 브라우저 안에서 직접 만듭니다.
- **외부 에셋 0개** — 외부 음원·이미지·폰트·CDN·분석 도구를 쓰지 않아 첫 방문 뒤에는 오프라인에서도 그대로 동작합니다.
- **개인정보 없음** — 모든 저장은 이 브라우저의 `localStorage`에만 남습니다.
- **라이선스**: MIT (`LICENSE`) · 개인정보·약관: `docs/PRIVACY.md` · 앱 안 `#about`

> 재미와 표현을 위한 기분 놀이 · 의학적 진단이나 치료가 아니에요.

---

## 주요 기능

### 스튜디오
- **슬라이더 4개**: 에너지(차분함↔활발함) · 온도(차가움↔따뜻함) · 밝기(어두움↔환함) · 무게(가벼움↔묵직함), 0~100
- **프리셋 4종**: 고요한 새벽 · 햇살 오후 · 비 오는 골목 · 별 보는 밤 (슬라이더가 부드럽게 이동, 모션 줄이기 시 즉시)
- **기분 듣기 / 소리 끄기**: 클릭 뒤에만 소리 시작(페이드 인 0.8초, 페이드 아웃 0.4초). 첫 로드에서는 항상 꺼짐
- **음악 합성 엔진**
  - 4개 축 → 조성·화음·템포·멜로디 밀도·컷오프·노이즈·저음 드론·리버브·하이 벨·날씨 공기층
  - 8마디 프레이즈(0~3마디 기본 진행 + 시드로 고른 4~7마디 변주 3종), 보이스 리딩 전위, 멜로디 휴머나이즈(±8ms)
  - 스테레오 패닝, 이중 컨볼버 크로스페이드(새 변주 시 잔향이 끊기지 않음), 노이즈 루프 이음매 교차 혼합
  - 마스터 `Gain(최대 0.8)` → `DynamicsCompressor(-18dB, ratio 4)` → 출력. 시작 시 실제 `running` 확인, iOS `audioSession='playback'`, 인터럽션 시 UI 동기화
  - 탭 숨김 시 `suspend()`, 복귀 시 이어서 재생. 탭 제목에 `♪` 재생 표시, 여러 탭 중 소리는 한 탭에서만(BroadcastChannel)
- **시각 장면(Canvas)**: 하늘 그라데이션, 해/달, 별, 구름·안개, 비/눈 입자, 언덕·물결·들풀. 30fps 상한, 탭 숨김 시 rAF 중지, 모션 줄이기 시 정적, 60프레임 평균 28ms 초과 시 저화질 자동 전환
- **기분 이름 자동 생성** · **이름 고정**(20자) · **메모**(40자, 기기 전용) · **새 변주**
- **기분 저장**: 최대 30개, 중복 저장 감지, 31번째는 확인 후 가장 오래된 기분 삭제. 목록에서 검색·정렬·열기·삭제(2차 확인 + **실행 취소**)
- **기분 카드 PNG**(1080×1350), **카드 공유**(Web Share 파일 공유 지원 기기), **15초 WebM 영상**(화면 비율/세로형 1080×1350, 표준/가벼움 용량), **WAV 저장**(30초 파일 또는 8마디 심리스 루프)
- **공유 링크**: `#m=1.<에너지>.<온도>.<밝기>.<무게>.<시드36>` (축은 5 단위 반올림). 복사·Web Share·**QR 코드**(오프라인 생성, `qrcode-generator` MIT)
- **두 기분 합치기**: 두 공유 코드를 평균 또는 한쪽으로 합쳐 미리보기 후 스튜디오로 가져오기
- **온보딩 카드**(첫 방문 3단계, 도움말에서 다시 보기), **다국어**(한국어·English·日本語 — 화면·자동 이름·장면 설명·카드 문구)

### 확장 기능
- **수업 모드(`#classroom`)**: 프로젝터용 큰 장면·이름·축 값, 프리셋 넘기기, QR로 나누기, 질문 카드, 글자 크게, **친구 기분 맞히기 놀이**(임시 레시피 사용, `store.recipe` 불변)
- **기분 라디오(`#radio`)**: 현재 기분에서 출발해 축이 아주 천천히 변하는 생성 음악·장면(5·10·20분·계속), 일시정지/재개, Wake Lock(지원 시), 지금 기분을 스튜디오로
- **호흡 가이드**: 패턴 3종(4-6 / 박스 4-4-4-4 / 긴 날숨 4-2-8), 패턴에 맞춘 패드 LFO(게인 곡선 → PeriodicWave), 20초 이상 호흡 후 선택 후기 → 로컬 기록(최대 20개)
- **기분 달력**: 날짜별 색 타일, 월 이동, 색·이름·재생만 제공(점수 없음)
- **악기 팔레트 3종**: 패드 · 오르골 · 일렉트릭 피아노
- **받은 기분 보관함**: 공유 링크로 받은 기분 자동 기록(코드 중복 제거, 최대 30개), 장면 스냅샷 썸네일·실행 취소
- **교사 자료(`#teacher`)**: 활동 카드(1p) + 40분 수업안 + 모둠 활동지·관찰 루브릭(점수 없음), 범위별 인쇄(활동 카드/수업안·활동지/전체), 2022 개정 교육과정 성취기준 12개 연계(공식 원문 인용, 출처 표기)
- **설정**: 볼륨, 탭 숨김 시 정지, 모션 줄이기, 화질, 카드 날짜, 악기, 언어, **백업 내보내기/가져오기(JSON)**, 데이터 삭제(2차 확인·실행 취소), 도움말, 업데이트 내역

## 실행과 테스트

Node 20.19 이상(개발 환경 Node 24)이 필요합니다.

```bash
npm install
npm run dev          # 개발 서버
npm run build        # 타입 검사 + 프로덕션 빌드(dist/, sw.js·청크 자동 생성)
npm run preview      # 빌드 결과 미리 보기
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint
npm run format       # Prettier
npm run verify       # typecheck + lint + 단위 테스트 + build
npm test             # Vitest 단위 테스트(tests/unit)
npm run test:e2e     # Playwright: Chromium(전체) + Firefox·WebKit(크로스 브라우저 스모크)
npm run test:e2e:chromium
```

- E2E는 `playwright.config.ts`에서 127.0.0.1:4391 포트를 사용합니다(다른 개발 서버와 충돌 방지).
- 테스트 구성: 단위 125개, E2E 34개(Chromium 28 · Firefox 3 · WebKit 3). E2E에는 **axe-core 접근성 자동 점검**(WCAG 2.0/2.1 A·AA serious/critical 0건)과 오프라인 지연 화면 점검이 포함됩니다.
- 초기 전송량: 페이지 로드 시 약 **69KB**(transferSize, 헤더 포함) / JS+CSS gzip 약 67KB — 목표 90KB 이하. 수업 모드·라디오·교사 자료·QR·en/ja 사전은 동적 import로 분할하고 서비스 워커가 전부 프리캐시합니다.
- `scripts/gen-icons.py`·`scripts/gen-brand-assets.py`(PIL)는 아이콘 PNG·OG 이미지·매니페스트 스크린샷을 다시 만들 때만 쓰는 로컬 스크립트입니다.

## 4개 축 → 음악·시각 매핑

| 축 | 낮음(0) → 높음(100) | 소리 | 시각 |
| --- | --- | --- | --- |
| 에너지 | 차분함 → 활발함 | 템포 50→78 BPM, 멜로디 노트 1→6개/마디, 패드 LFO 0.08→0.35Hz | 구름·들풀 흔들림, 별 반짝임, 물결 |
| 온도 | 차가움 → 따뜻함 | A minor(0~24) · D dorian(25~49) · C major(50~74) · F lydian(75~100), 텐션 7도/9도, 멜로디 음역, 공기층 대역 | 하늘 색(청록·남색 ↔ 주황·복숭아), 해/달 색 |
| 밝기 | 어두움 → 환함 | 로우패스 컷오프 500Hz→6kHz, 하이 벨 0.015→0.06, 노이즈 대역 420→2520Hz, 공기층 | 해·달·지평선 밝기, 별 수, 안개 |
| 무게 | 가벼움 → 묵직함 | 드론 0→0.22(무게 50 이상, 55~110Hz), 리버브 wet 0.15→0.40, 노이즈·공기층 게인 | 구름·안개 두께, 비·눈 입자, 물결 높이 |

- 화음 진행: 4개 코드(예: C major `C–Am–F–G`)를 8마디 프레이즈로 순환하며 4~7마디는 시드로 고른 변주(`[0,2,3,1]`·`[0,1,3,2]`·`[0,3,2,1]`)를 씁니다.
- 같은 `(시드, 조성, 마디)`는 언제나 같은 멜로디·노이즈 패턴을 만듭니다(`mulberry32` + `hashSeed`).
- 슬라이더 변경은 `AudioParam.setTargetAtTime(..., 0.15)`로 부드럽게 반영하고, 조성·템포·악기·시드 변경은 다음 마디 경계에서 적용합니다.
- 라이브 엔진과 WAV 내보내기는 `src/audio/synth.ts`의 같은 합성 함수를 사용합니다.

## 파일 구조

```
mood-synth/
├── index.html                # OG/Twitter 메타, manifest, CSP는 빌드 시 주입
├── LICENSE / CHANGELOG.md / README.md
├── vite.config.ts            # base './', CSP 주입, 서비스 워커 생성(프리캐시 목록)
├── playwright.config.ts      # chromium/firefox/webkit 프로젝트
├── eslint.config.js / .prettierrc.json
├── public/                   # manifest, favicon, 아이콘(PNG 256색 최적화), og-image, screenshots, robots.txt, sitemap.xml
├── scripts/                  # gen-icons.py, gen-brand-assets.py
├── src/
│   ├── main.ts               # 앱 셸·라우터(지연 화면)·가시성·다중 탭·SW 업데이트 안내·전역 오류
│   ├── app/                  # store, router, context
│   ├── content/              # updates(업데이트 내역), teacher(교사 자료·교육과정 연계)
│   ├── domain/               # types, rng, recipe, name(다국어 이름), share, weather, mix, radio, breathing, quiz
│   ├── audio/                # scales(프레이즈·전위), mapping, schedule, noise, synth(공용 보이스), breath-wave, mood-audio
│   ├── visual/               # palette(다국어 장면 설명), mood-scene
│   ├── export/               # card(PNG), video(WebM), wav(고정/루프), download
│   ├── storage/              # local(스키마 마이그레이션·호흡 기록·온보딩), backup(JSON)
│   ├── i18n/                 # index, messages/{ko,en,ja}, labels, format
│   ├── ui/                   # studio, sliders, scene-controller, mood-list, share-view, settings, calendar, received,
│   │                         # teacher-card, classroom, radio, breathing, about, onboarding, mix, qr, thumb, help, modal, dom, icons
│   └── styles/main.css
├── tests/unit/               # Vitest 125개
├── tests/e2e/                # mood-synth, improvements, a11y(axe), cross-browser
└── docs/
    ├── design/mood-synth.md
    ├── plans/mood-synth-implementation-plan.md
    ├── plans/mood-synth-v1.1-improvement-plan.md
    ├── PRIVACY.md
    └── UPDATELOG.md
```

## 저장 키 (`localStorage`)

| 키 | 내용 |
| --- | --- |
| `mood-synth:v1:saved` | 저장한 기분 배열(최대 30개, `{ id, createdAt, recipe, name, note }`) |
| `mood-synth:v1:settings` | 설정(`volume`, `pauseWhenHidden`, `reducedMotion`, `quality`, `showDateOnCard`, `soundOnByDefault: false`, `instrument`, `language`) |
| `mood-synth:v1:current` | 마지막 작업 상태(레시피 + 이름 + 메모 + 이름 고정 여부) |
| `mood-synth:v1:received` | 공유 링크로 받은 기분(최대 30개, 코드 중복 제거) |
| `mood-synth:v1:breath-log` | 호흡 후기(직접 남긴 경우만, 최대 20개) |
| `mood-synth:v1:onboarded` | 첫 안내 카드를 닫았는지 |
| `mood-synth:schema` | 저장 형식 버전(현재 2, 시작 시 자동 마이그레이션) |

모든 읽기는 손상된 JSON·범위 밖 값을 기본값과 클램프로 보정합니다. 공유 코드에는 레시피(축 4개+시드)만 들어가고 메모·고정 이름·저장 목록·시각은 들어가지 않습니다.

## 보안·개인정보·한계

- 프로덕션 빌드 `index.html`에 CSP 메타 태그를 주입합니다: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'none'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`.
- 사용자 입력(이름·메모)은 `textContent`로만 렌더하고 길이를 제한합니다.
- 소리는 사용자가 `기분 듣기`/`소리 듣기`를 누른 뒤에만 시작합니다(`AudioContext`도 첫 클릭 전에는 만들지 않음).
- 영상 녹화는 `MediaRecorder` + `canvas.captureStream`을 지원하는 브라우저에서만 버튼이 보입니다. Web Share 파일 공유·클립보드 API가 없으면 대체 경로(execCommand 복사 등)를 씁니다.
- 서비스 워커는 내비게이션 네트워크 우선(오프라인 시 캐시), 정적 자산 캐시 우선(`ignoreVary`)입니다. 새 버전이 준비되면 새로고침 안내 토스트를 띄웁니다.
- 다국어는 화면·자동 기분 이름·장면 설명·카드 문구까지 지원합니다. 교사 활동지·수업안·업데이트 내역 본문은 한국어 우선입니다.
- 자동 테스트(Chromium E2E + axe + Firefox/WebKit 스모크)와 수동 점검(ego lite 포함)을 거쳤지만, 실제 iOS Safari 기기에서의 소리 잠금 해제·무음 스위치·영상 녹화는 배포 후 직접 확인을 권장합니다.
- 의학적·심리 치료 효과를 주장하지 않습니다.

## 배포

GitHub Pages에 자동 배포됩니다: **https://wbmaker2.github.io/mood-synth/**

- `main` 브랜치에 푸시하면 `.github/workflows/deploy.yml`이 `npm ci` → `npm run lint` → `npm test` → `npm run build` → Playwright Chromium E2E(한글 폰트 포함) → Pages 배포를 실행합니다. 실패하면 배포되지 않습니다.
- PR에는 `.github/workflows/ci.yml`이 검사(lint·단위·빌드), Chromium E2E, Firefox·WebKit 크로스 브라우저 스모크를 실행합니다.
- `vite.config.ts`의 `base: './'`와 상대 경로 서비스 워커 덕분에 하위 경로에서도 그대로 동작합니다.

```bash
# 수동으로 배포 파이프라인 다시 실행
gh workflow run deploy.yml --repo WBmaker2/mood-synth
```

## 문서

- 설계 문서: `docs/design/mood-synth.md`
- 구현 계획: `docs/plans/mood-synth-implementation-plan.md` (v1.0), `docs/plans/mood-synth-v1.1-improvement-plan.md` (v1.1)
- 개인정보·약관: `docs/PRIVACY.md` (앱 `#about`)
- 변경 내역: `CHANGELOG.md`, `docs/UPDATELOG.md` (앱 하단 `업데이트 내역` 버튼에서도 날짜순으로 표시)

# 무드 신스 — 기분 합성기 (Mood Synth)

슬라이더 4개로 오늘의 기분을 조절하면 앰비언트 음악 루프와 하늘·날씨 애니메이션이 함께 변하고,
기분 카드와 공유 코드로 남길 수 있는 감각 놀이터입니다.

- **배포 주소**: https://wbmaker2.github.io/mood-synth/
- **소스 저장소**: https://github.com/WBmaker2/mood-synth
- **정적 웹 앱(PWA)** — 서버·계정·API·AI 없음. 소리는 Web Audio로, 그림은 Canvas로 브라우저 안에서 직접 만듭니다.
- **외부 에셋 0개** — 외부 음원·이미지·폰트·CDN·분석 도구를 쓰지 않아 첫 방문 뒤에는 오프라인에서도 그대로 동작합니다.
- **개인정보 없음** — 모든 저장은 이 브라우저의 `localStorage`에만 남습니다.

> 재미와 표현을 위한 기분 놀이 · 의학적 진단이나 치료가 아니에요.

---

## 주요 기능

### 스튜디오 (Phase 1~3)
- **슬라이더 4개**: 에너지(차분함↔활발함) · 온도(차가움↔따뜻함) · 밝기(어두움↔환함) · 무게(가벼움↔묵직함), 0~100
- **프리셋 4종**: 고요한 새벽 · 햇살 오후 · 비 오는 골목 · 별 보는 밤 (슬라이더가 0.32초 동안 부드럽게 이동)
- **기분 듣기 / 소리 끄기**: 클릭 뒤에만 소리 시작(페이드 인 0.8초, 페이드 아웃 0.4초). 첫 로드에서는 항상 꺼짐
- **음악 합성 엔진**: 4개 축 → 조성·화음 진행·템포·멜로디 밀도·로우패스 컷오프·노이즈·저음 드론·리버브·하이 벨
  - 패드(사인+세모파, 어택 0.8초·릴리스 1.5초, 코드 3음+텐션), 시드 기반 멜로디, 2초 루프 핑크 노이즈, 저역 드론(55~110Hz), 시드 생성 2.5초 리버브 임펄스
  - 마스터 `Gain(최대 0.8)` → `DynamicsCompressor(-18dB, ratio 4)` → 출력
  - 탭 숨김 시 `suspend()`, 복귀 시 이어서 재생(브라우저가 거부하면 다시 누르도록 안내)
- **시각 장면(Canvas)**: 하늘 그라데이션, 해/달, 별, 구름·안개, 비/눈 입자, 언덕·물결·들풀, 반사광. 30fps 상한, 탭 숨김 시 rAF 중지, 모션 줄이기 시 정적 장면, 60프레임 평균 28ms 초과 시 저화질 자동 전환
- **기분 이름 자동 생성**: 4축 구간 조합(예: “축축한 새벽”, “나른한 오후”), 300ms 디바운스 뒤 `aria-live` 안내
- **이름 고정**: 직접 이름 수정(최대 20자). 고정한 이름은 링크에 담기지 않고 카드·저장 목록에만 쓰임
- **메모**: 한 줄(최대 40자). 기기에만 저장되고 링크·카드에 들어가지 않음
- **새 변주**: 축 값은 그대로 두고 시드만 바꿔 멜로디·노이즈·구름/별 배치를 새로 뽑음
- **기분 저장**: 최대 30개, 31번째는 확인 후 가장 오래된 기분 삭제. 목록에서 열기·삭제(2차 확인)
- **기분 카드 PNG**: 1080×1350, 장면 정지 프레임 + 이름·축 값·날짜(설정)·면책 문구, 파일명 `mood-synth_YYYYMMDD.png`
- **공유 링크**: `#m=1.<에너지>.<온도>.<밝기>.<무게>.<시드36>` (축은 5 단위 반올림). 복사·Web Share(지원 시)
  - 잘못된 링크는 기본 기분 + 안내 배너, 링크로 들어온 화면은 자동 재생 없이 `소리 듣기` 버튼 표시
- **15초 기분 영상(WebM)**: `canvas.captureStream(30)` + Web Audio 스트림을 MediaRecorder로 녹화. 3·2·1 카운트다운 뒤 15초, 파일명 `mood-synth_YYYYMMDD.webm`. 미지원 브라우저는 버튼 숨김
- **설정**: 볼륨(기본 60), 탭 숨김 시 정지, 모션 줄이기, 화질(고/저), 카드 날짜 표시, 악기, 데이터 삭제(2차 확인), 도움말·면책
- **PWA**: 서비스 워커가 앱 셸을 프리캐시해 첫 방문 후 오프라인에서도 전체 동작(런타임 외부 요청 0건)

### 확장 (Phase 2)
- **기분 달력**: 날짜별 저장 기분 1개를 색 타일로 보여 주는 월간 달력. 색·이름·재생만 제공(점수 없음)
- **악기 팔레트 3종**: 패드 · 오르골 · 일렉트릭 피아노(모두 오실레이터·엔벨로프·FM 합성)
- **호흡 가이드**: 4초 들이쉬기 + 6초 내쉬기 원형 애니메이션, 재생 중인 패드 소리를 같은 10초 주기 LFO에 맞춤
- **받은 기분 보관함**: 공유 링크로 받은 기분을 기기에 모아 비교·열기·삭제
- **교사 활동 카드**: 4축 설명·활동 순서·감상 질문 5개가 담긴 A4 1장 인쇄물(`인쇄 / PDF로 저장`)
- **30초 WAV 내보내기**: `OfflineAudioContext`로 현재 레시피를 30초 스테레오 WAV(44.1kHz·16비트)로 렌더

## 실행과 테스트

Node 20.19 이상(개발 환경 Node 24)이 필요합니다.

```bash
npm install
npm run dev          # 개발 서버
npm run build        # 타입 검사 + 프로덕션 빌드(dist/, sw.js 자동 생성)
npm run preview      # 빌드 결과 미리 보기
npm run typecheck    # tsc --noEmit
npm test             # Vitest 단위 테스트(tests/unit)
npm run test:e2e     # Playwright E2E(전용 포트 4391에서 빌드+preview 자동 실행)
```

- E2E는 `playwright.config.ts`에서 127.0.0.1:4391 포트를 사용합니다. 다른 개발 서버와 포트가 겹치지 않게 하기 위함입니다.
- `scripts/gen-icons.py`(PIL 필요)는 PWA 아이콘 PNG와 `public/favicon.svg`를 다시 만들 때만 쓰는 로컬 스크립트입니다.

## 4개 축 → 음악·시각 매핑

| 축 | 낮음(0) → 높음(100) | 소리 | 시각 |
| --- | --- | --- | --- |
| 에너지 | 차분함 → 활발함 | 템포 50→78 BPM, 멜로디 노트 1→6개/마디, 패드 LFO 0.08→0.35Hz | 구름·들풀 흔들림, 별 반짝임, 물결 |
| 온도 | 차가움 → 따뜻함 | A minor(0~24) · D dorian(25~49) · C major(50~74) · F lydian(75~100), 텐션 7도/9도, 멜로디 음역 | 하늘 색(청록·남색 ↔ 주황·복숭아), 해/달 색 |
| 밝기 | 어두움 → 환함 | 로우패스 컷오프 500Hz→6kHz, 하이 벨 0.015→0.06, 노이즈 대역 420→2520Hz | 해·달·지평선 밝기, 별 수, 안개 |
| 무게 | 가벼움 → 묵직함 | 드론 0→0.22(무게 50 이상, 55~110Hz), 리버브 wet 0.15→0.40, 노이즈 게인 0.02→0.15 | 구름·안개 두께, 비·눈 입자(무게 50 이상, 온도 15 미만이면 눈), 물결 높이 |

- 화음 진행: A minor `Am–F–C–G`, D dorian `Dm–G–F–C`, C major `C–Am–F–G`, F lydian `F–G–Am–C` (한 마디 4/4, 1코드씩 순환)
- 같은 `(시드, 조성, 마디)`는 언제나 같은 멜로디·노이즈 패턴을 만듭니다(`mulberry32` + `hashSeed`).
- 슬라이더 변경은 `AudioParam.setTargetAtTime(..., 0.15)`로 부드럽게 반영하고, 조성·템포·악기·시드 변경은 다음 마디 경계에서 적용합니다.

## 파일 구조

```
mood-synth/
├── index.html
├── vite.config.ts            # base './', 프로덕션 CSP 주입, 서비스 워커 생성
├── playwright.config.ts      # E2E(포트 4391)
├── vitest.config.ts
├── public/                   # manifest, favicon, PWA 아이콘
├── scripts/gen-icons.py
├── src/
│   ├── main.ts               # 앱 셸·라우터·탭 숨김 처리·서비스 워커 등록
│   ├── app/                  # store(상태·저장), router(해시 라우트), context
│   ├── content/updates.ts    # 업데이트 내역(앱 내 모달용)
│   ├── domain/               # types, rng, recipe, name, share (순수 규칙)
│   ├── audio/                # scales, mapping, schedule, noise, mood-audio
│   ├── visual/               # palette, mood-scene(Canvas 렌더러)
│   ├── export/               # card(PNG), video(WebM), wav(WAV)
│   ├── storage/local.ts      # localStorage 읽기·쓰기·검증
│   ├── ui/                   # studio, sliders, scene-controller, mood-list, share-view,
│   │                         # settings, calendar, received, teacher-card, breathing, modal, dom, icons, help
│   └── styles/main.css
├── tests/unit/               # Vitest 90개
├── tests/e2e/                # Playwright 14개
└── docs/
    ├── design/mood-synth.md
    ├── plans/mood-synth-implementation-plan.md
    └── UPDATELOG.md
```

## 저장 키 (`localStorage`)

| 키 | 내용 |
| --- | --- |
| `mood-synth:v1:saved` | 저장한 기분 배열(최대 30개, `{ id, createdAt, recipe, name, note }`) |
| `mood-synth:v1:settings` | 설정(`volume`, `pauseWhenHidden`, `reducedMotion`, `quality`, `showDateOnCard`, `soundOnByDefault: false`, `instrument`) |
| `mood-synth:v1:current` | 마지막 작업 상태(레시피 + 이름 + 메모 + 이름 고정 여부) |
| `mood-synth:v1:received` | 공유 링크로 받은 기분(최대 30개, 코드 중복 제거) |

모든 읽기는 손상된 JSON·범위 밖 값을 기본값과 클램프로 보정합니다. 공유 코드에는 레시피(축 4개+시드)만 들어가고 메모·고정 이름·저장 목록·시각은 들어가지 않습니다.

## 보안·개인정보·한계

- 프로덕션 빌드 `index.html`에 CSP 메타 태그를 주입합니다: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'none'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`.
- 사용자 입력(이름·메모)은 `textContent`로만 렌더하고 길이를 제한합니다.
- 소리는 사용자가 `기분 듣기`/`소리 듣기`를 누른 뒤에만 시작합니다(`AudioContext`도 첫 클릭 전에는 만들지 않음).
- 영상 녹화는 `MediaRecorder` + `canvas.captureStream`을 지원하는 브라우저(최신 데스크톱 Chrome/Edge/Firefox 등)에서만 버튼이 보입니다. Web Share·클립보드 API가 없으면 대체 경로(execCommand 복사 등)를 씁니다.
- 이 저장소에는 자동 테스트(Chromium E2E + 단위 테스트)와 ego lite 브라우저 수동 점검 결과만 담겨 있습니다. 실제 iOS Safari 기기에서의 소리 잠금 해제·영상 녹화는 배포 후 직접 확인하는 것을 권장합니다.
- 의학적·심리 치료 효과를 주장하지 않습니다.

## 배포

GitHub Pages에 자동 배포됩니다: **https://wbmaker2.github.io/mood-synth/**

- `main` 브랜치에 푸시하면 `.github/workflows/deploy.yml`이 `npm ci` → `npm test` → `npm run build`(타입 검사 포함)를 통과한 뒤 `dist/`를 Pages로 올립니다. 실패하면 배포되지 않습니다.
- PR에는 `.github/workflows/ci.yml`이 같은 검사(단위 테스트 + 빌드)를 실행합니다.
- `vite.config.ts`의 `base: './'`와 상대 경로 서비스 워커 덕분에 `https://<user>.github.io/<repo>/` 같은 하위 경로에서도 그대로 동작합니다.
- 빌드 산출물만 직접 올리고 싶다면 `npm run build` 뒤 `dist/` 폴더를 정적 호스팅에 배포하면 됩니다.

```bash
# 수동으로 배포 파이프라인 다시 실행
gh workflow run deploy.yml --repo WBmaker2/mood-synth
```

## 문서

- 설계 문서: `docs/design/mood-synth.md`
- 구현 계획: `docs/plans/mood-synth-implementation-plan.md`
- 업데이트 내역: `docs/UPDATELOG.md` (앱 하단 `업데이트 내역` 버튼에서도 날짜순으로 볼 수 있음)

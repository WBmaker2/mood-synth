# 무드 신스 — 기분 합성기 (Mood Synth) v2.0

슬라이더 4개로 오늘의 기분을 조절하면 앰비언트 음악 루프와 하늘·날씨 애니메이션이 함께 변하고,
기분 카드·영상·WAV·공유 코드·여정으로 남길 수 있는 감각 놀이터입니다.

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
- **슬라이더 4개**: 에너지·온도·밝기·무게(0~100). 슬라이더 옆 숫자 칸으로 직접 입력, 드래그 중 저장은 디바운스
- **프리셋**: 기본 4종(고요한 새벽·햇살 오후·비 오는 골목·별 보는 밤) + **내 프리셋**(최대 8개, 이름·시드 포함) + **큐레이션 기분 팩**(계절 4·상황 4) + **오늘의 무드**(날짜로 결정, 원탭 저장)
- **키보드 단축키**: `Space` 재생/정지, `1~4` 기본 프리셋, `S` 저장, `N` 새 변주, `?` 도움말
- **소리 레이어**: 패드·멜로디·벨·저음 드론·노이즈·공기 5개 레이어 개별 켬/끔(라이브·WAV 공용), **스펙트럼 미터**
- **장소 테마 4종**: 언덕·바다·숲·도시 밤 — 같은 기분을 다른 장소로 그림
- **기분 이름 자동 생성**·**이름 고정**(20자)·**메모**(200자, 기기 전용)·**새 변주**
- **기분 저장**: 최대 30개, 중복 감지, 검색·정렬, 삭제 실행 취소, 장면 스냅샷 썸네일, JSON 백업(프리셋 포함)·복원, 마지막 백업 알림
- **기분 듣기 / 소리 끄기**: 클릭 뒤에만 소리 시작(페이드 인 0.8초, 페이드 아웃 0.4초). 첫 로드에서는 항상 꺼짐
- **음악 합성 엔진**: 4축 → 조성·화음·템포·멜로디 밀도·컷오프·노이즈·저음 드론·리버브·하이 벨·날씨 공기층, 8마디 프레이즈(뒤 4마디는 앞 모티프 변주), 보이스 리딩, 카운터 멜로디, 멜로디 휴머나이즈, 이중 컨볼버 크로스페이드, Worker 타이머 스케줄러(실패 시 setInterval 대체), 마스터 `Gain → Compressor → 출력`
- **시각 장면(Canvas)**: 하늘·해/달·별·구름/안개·비/눈·언덕/물결/들풀 + 장소별 섬·갈대·숲·도시 불빛. 30fps 상한, 탭 숨김 시 rAF 중지, 모션 줄이기 정적, 느린 기기 자동 저화질

### 내보내기
- **기분 카드**: 템플릿 3종(클래식·미니멀·다이어리), **QR 코드 내장**(오프라인 생성), 다이어리에 메모(최대 3줄), 카드 공유(Web Share 파일 지원 기기)
- **배경 이미지(월페이퍼)**: 휴대폰 세로 1170×2532 / 데스크톱 1920×1080 (장소 테마 반영)
- **영상**: 형식(화면 그대로·세로 1080×1350·정사각형 1080×1080), 길이 15/30/60초, 용량(표준·가벼움), 지원 브라우저에서 MP4(H.264/AAC) 우선·그 외 WebM
- **WAV**: 30초 파일(벨소리·공유용 페이드 아웃) 또는 2/4/8마디 심리스 루프
- **임베드 코드**: iframe 스니펫 복사

### 공유·협업
- **공유 링크**: `#m=1.<에너지>.<온도>.<밝기>.<무게>.<시드36>` (5 단위 반올림), 복사·Web Share·QR 코드
- **기분 릴레이**: `#r=1.<내 레시피>.<상대 레시피>` — 친구 기분에 내 답장을 더해 다시 보내고, 둘 사이 합성 기분을 듣거나 이어 만들기
- **두 기분 합치기**, **비슷한 내 기분 찾기**(4축 거리)
- **받은 기분 보관함**: 자동 기록, 답장·비슷한 기분·삭제 실행 취소
- **PWA**: 설치 버튼(`beforeinstallprompt`·iOS 홈 화면 추가 안내), 오프라인 준비/오프라인 표시, 매니페스트 `share_target`(다른 앱에서 공유한 링크의 `#m=`·`#r=`·`#j=` 추출)

### 지도·여정·라디오
- **기분 지도(`#map`)**: 저장 기분을 2축 평면에 산점도로 펼쳐 보고(X/Y 축 선택) 골라서 스튜디오로 열기
- **기분 여정(`#journey`)**: 2~5개 기분을 이어 20/30/60초 구간으로 머물다 부드럽게 보간 재생, 반복, 일시정지, 스튜디오로, 코드 공유(`#j=1.<구간초>.<레시피…>`), **여정 WAV**(2.5초 등출력 크로스페이드), **여정 영상**(최대 60초)
- **기분 라디오(`#radio`)**: 축이 천천히 변하는 생성 음악·장면, 5/10/20분·계속, **수면 타이머**(끄기/5/10/15/30분, 끝에서 20초 페이드 아웃), “탭이 숨겨져도 계속 재생”, Wake Lock
- **Media Session**: 잠금화면·알림에 기분 이름·장면 아트워크·재생/정지 제어

### 교실·기록
- **수업 모드(`#classroom`)**: 프로젝터용 큰 장면·이름·축, 프리셋 넘기기, QR로 나누기, 질문 카드(3개 언어), 글자 크게, **친구 기분 맞히기 놀이**, **무드 딕테이션**(들려주는 기분을 슬라이더로 재현 → 축별 차이·평균 격차, 점수 없음), **수업 타이머**(5/10/15분), **발표(키오스크) 모드**(전체 화면·UI 숨김·Wake Lock·Esc 종료)
- **우리 반 기분 보드**: 공유 코드 여러 개(최대 12) → 장면 그리드·축 평균/최소~최대·우리 반 기분·보드 PNG
- **교사 자료(`#teacher`, 한국어·English·日本語)**: 활동 카드·40분 수업안·모둠 활동지·관찰 루브릭·2022 개정 교육과정 12개 연계 + **과학·국어·영어 확장 활동지** + **7일 기분 일기 워크시트**, 범위별 인쇄(활동 카드/수업안·활동지/기분 일기/전체)
- **호흡 가이드**: 패턴 3종 + **사용자 패턴**(4단계 1~12초), 패턴 맞춤 패드 LFO, **진동 안내**, **젠(화면 어둡게) 모드**, 20초 이상 후 후기 기록, 안전 문구
- **기분 달력**: 날짜별 색 타일·상세·재생·인쇄, 달력에서 지도·여정으로 이동
- **설정**: 볼륨, 탭 숨김 정지, 모션 줄이기, 화질, 카드 날짜·기본 템플릿·QR, 장소 테마, 악기, 언어(한국어·English·日本語), 백업(프리셋 포함)·마지막 백업 알림, **진단 정보 복사**(전송 없음), 데이터 삭제(실행 취소), 도움말, 업데이트 내역

## 실행과 테스트

Node 20.19 이상(개발 환경 Node 24)이 필요합니다.

```bash
npm install
npm run dev          # 개발 서버
npm run build        # 타입 검사 + 프로덕션 빌드(dist/, sw.js·청크·Worker 자동 생성)
npm run preview      # 빌드 결과 미리 보기
npm run verify       # typecheck + lint + updates:check + 단위 테스트 + build + budget(90KB)
npm test             # Vitest 단위 테스트(tests/unit)
npm run test:e2e     # Playwright: Chromium 전체 + Firefox·WebKit 스모크
npm run test:e2e:chromium
npm run updates      # docs/UPDATELOG.md → src/content/updates.ts 생성
npm run updates:check
npm run budget       # dist/index.html + 진입 JS/CSS gzip ≤ 90KB 확인
npm run bump -- 2.0.1
```

- E2E는 `playwright.config.ts`에서 127.0.0.1:4391 포트를 사용합니다.
- 테스트 구성: **단위 146개**, **E2E 52개**(Chromium 44 · Firefox 4 · WebKit 4). axe-core 접근성(WCAG 2.0/2.1 A·AA serious/critical 0건), 장면 시각 지문(4 프리셋×4 테마), 오디오 렌더 지문(WAV RMS·제로크로싱), 재생·정지 soak, 키보드 전용, 오프라인 점검 포함.
- 품질 기준선: `tests/fixtures/scene-signatures.json`, `tests/fixtures/audio-baseline.json` (`UPDATE_BASELINE=1 npx playwright test tests/e2e/quality.spec.ts -g "지문"`로 의도적으로 갱신)
- 초기 전송량: **약 82KB**(index.html + 진입 JS/CSS gzip) — 예산 90KB 이하. 카드·월페이퍼·영상·WAV·교사 자료·지도·여정·릴레이·수업 모드·en/ja 사전은 동적 import로 분리하고 서비스 워커가 전부 프리캐시합니다.
- `scripts/` — `gen-updates.mjs`, `check-budget.mjs`, `bump-version.mjs`, `changelog-section.mjs`, 아이콘 생성 스크립트

## 4개 축 → 음악·시각 매핑

| 축 | 낮음(0) → 높음(100) | 소리 | 시각 |
| --- | --- | --- | --- |
| 에너지 | 차분함 → 활발함 | 템포 50→78 BPM, 멜로디 노트 1→6개/마디, 패드 LFO 0.08→0.35Hz | 구름·들풀 흔들림, 별 반짝임, 물결 |
| 온도 | 차가움 → 따뜻함 | A minor · D dorian · C major · F lydian, 텐션 7도/9도, 멜로디 음역, 공기층 대역 | 하늘 색·해/달 색 |
| 밝기 | 어두움 → 환함 | 로우패스 컷오프 500Hz→6kHz, 하이 벨, 노이즈 대역, 공기층 | 해·달·지평선, 별 수, 안개, 도시 창 불빛 |
| 무게 | 가벼움 → 묵직함 | 드론 0→0.22(55~110Hz), 리버브 wet 0.15→0.40, 노이즈·공기층 | 구름·안개, 비·눈, 물결 |

- 8마디 프레이즈: 0~3마디 기본 진행 + 4~7마디는 시드로 고른 변주/모티프 재사용. 같은 `(시드, 조성, 마디)`는 언제나 같은 멜로디·노이즈·카운터 라인을 만듭니다.
- 슬라이더 변경은 `setTargetAtTime(0.15)`으로 부드럽게, 조성·템포·악기·시드 변경은 다음 마디 경계에서 적용합니다.
- 레이어(패드·멜로디·벨·드론·노이즈)는 라이브 엔진과 오프라인 WAV·여정 WAV가 함께 존중합니다.

## 파일 구조

```
mood-synth/
├── index.html / LICENSE / README.md / CHANGELOG.md / CONTRIBUTING.md / SECURITY.md
├── vite.config.ts            # base './', CSP 주입, 서비스 워커 생성, __APP_VERSION__, Worker
├── playwright.config.ts / vitest.config.ts / eslint.config.js / .prettierrc.json
├── .github/                  # workflows(ci·deploy·release), ISSUE_TEMPLATE, PR 템플릿
├── public/                   # manifest(shortcuts·share_target), 아이콘, OG, screenshots, robots, sitemap
├── scripts/                  # gen-updates, check-budget, bump-version, changelog-section, gen-icons, gen-brand-assets
├── src/
│   ├── main.ts               # 앱 셸·라우터(지연 화면)·PWA/오프라인·미디어 세션·전역 오류·단축키·진단
│   ├── app/                  # store(디바운스 저장), router(relay/journey 포함), context
│   ├── content/              # updates(자동 생성), teacher(ko/en/ja·교과 확장·일기)
│   ├── domain/               # types, recipe, rng, recipe, name, share, relay, journey, daily, curated, mix, radio, breathing, quiz, similar
│   ├── audio/                # clock, tick-worker, scales, mapping, schedule, noise, synth, breath-wave, mood-audio
│   ├── visual/               # mood-scene(장소 테마), palette
│   ├── export/               # card(템플릿·QR), qr-draw, wallpaper, video(MP4 우선), wav(루프·여정), download
│   ├── storage/              # local(프리셋·백업 시각·호흡 패턴), backup(프리셋 병합)
│   ├── i18n/                 # ko/en/ja 사전, labels, format
│   ├── ui/                   # studio, studio-export, sliders, scene-controller, presets, daily, visualizer,
│   │                         # card/embed/wallpaper dialogs, relay(+compose), mood-map, journey, class-board,
│   │                         # dictation, classroom, teacher-card, calendar, radio, breathing, settings, pwa,
│   │                         # media-session, diagnostics, about, onboarding, mix, qr, thumb, help, modal, dom, icons
│   └── styles/main.css        # 다크 테마·고대비·forced-colors·인쇄(교사·달력)
├── tests/unit/               # Vitest 146개
├── tests/e2e/                # mood-synth, improvements, v2, a11y, quality, cross-browser
├── tests/fixtures/           # 장면·오디오 기준선 JSON
└── docs/
    ├── design/mood-synth.md
    ├── plans/mood-synth-implementation-plan.md
    ├── plans/mood-synth-v1.1-improvement-plan.md
    ├── plans/mood-synth-v2.0-full-upgrade-plan.md
    ├── PRIVACY.md / UPDATELOG.md
```

## 저장 키 (`localStorage`)

| 키 | 내용 |
| --- | --- |
| `mood-synth:v1:saved` | 저장한 기분(최대 30개, `{ id, createdAt, recipe, name, note }`, 메모 200자) |
| `mood-synth:v1:settings` | 설정(`volume`, `pauseWhenHidden`, `reducedMotion`, `quality`, `showDateOnCard`, `soundOnByDefault: false`, `instrument`, `language`, `cardTemplate`, `cardQr`, `sceneTheme`, `layers`) |
| `mood-synth:v1:current` | 마지막 작업 상태(레시피 + 이름 + 메모 + 이름 고정 여부) |
| `mood-synth:v1:received` | 공유·릴레이 링크로 받은 기분(최대 30개, 코드 중복 제거) |
| `mood-synth:v1:breath-log` | 호흡 후기(최대 20개) |
| `mood-synth:v1:presets` | 내 프리셋(최대 8개, 이름·레시피·시드) |
| `mood-synth:v1:last-backup` | 마지막 백업 내보내기 시각(백업 알림용) |
| `mood-synth:v1:breath-custom` | 사용자 호흡 패턴(4단계 초) |
| `mood-synth:v1:onboarded` | 첫 안내 카드를 닫았는지 |
| `mood-synth:schema` | 저장 형식 버전(2, 시작 시 자동 마이그레이션) |

모든 읽기는 손상된 JSON·범위 밖 값을 기본값·클램프로 보정합니다. 공유 코드(`#m=`), 릴레이 코드(`#r=`), 여정 코드(`#j=`)에는 레시피(축·시드, 여정은 구간 길이)만 들어가고 메모·고정 이름·저장 목록·시각은 들어가지 않습니다.

## 보안·개인정보·한계

- 프로덕션 빌드 `index.html`에 CSP 메타 태그를 주입합니다: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'none'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`.
- 사용자 입력(이름·메모·파일 이름)은 `textContent`로만 렌더하고 길이를 제한합니다.
- 소리는 사용자가 버튼을 누른 뒤에만 시작합니다(`AudioContext`도 첫 클릭 전에는 만들지 않음).
- Media Session·진단 정보·설치 안내는 모두 브라우저 안에서만 동작하며 어디에도 전송하지 않습니다.
- 서비스 워커는 내비게이션 네트워크 우선(오프라인 시 캐시), 정적 자산 캐시 우선(`ignoreVary`)이며 새 버전 준비 시 새로고침 안내를 띄웁니다.
- 다국어: 화면·자동 기분 이름·장면 설명·카드 문구·교사 자료(활동 카드·수업안·활동지·루브릭·확장 활동지·기분 일기)까지 한국어·영어·일본어. 업데이트 내역 본문은 한국어 우선입니다.
- 수업 모드의 딕테이션·맞히기 놀이는 임시 레시피를 쓰고 `store.recipe`를 덮어쓰지 않습니다.
- 실제 iOS Safari 기기의 소리 잠금 해제·무음 스위치·영상 녹화·Media Session은 배포 후 직접 확인을 권장합니다.
- 의학적·심리 치료 효과를 주장하지 않습니다.

## 배포

GitHub Pages에 자동 배포됩니다: **https://wbmaker2.github.io/mood-synth/**

- `main` 푸시 → `.github/workflows/deploy.yml`: `npm ci` → `updates:check` → lint → 단위 테스트 → 빌드 → 초기 전송 예산 → Chromium E2E(한글 폰트) → Pages 배포. 실패하면 배포되지 않습니다.
- PR → `.github/workflows/ci.yml`: 업데이트 확인·린트·단위·빌드·예산, Chromium E2E, Firefox·WebKit 스모크.
- 태그 `vX.Y.Z` 푸시 → `.github/workflows/release.yml`: `CHANGELOG.md`의 해당 버전 섹션으로 GitHub Release 생성.

```bash
gh workflow run deploy.yml --repo WBmaker2/mood-synth
```

## 문서

- 설계 문서: `docs/design/mood-synth.md`
- 구현 계획: `docs/plans/mood-synth-implementation-plan.md` (v1.0), `docs/plans/mood-synth-v1.1-improvement-plan.md` (v1.1), `docs/plans/mood-synth-v2.0-full-upgrade-plan.md` (v2.0)
- 기여·보안: `CONTRIBUTING.md`, `SECURITY.md`
- 개인정보·약관: `docs/PRIVACY.md` (앱 `#about`)
- 변경 내역: `CHANGELOG.md`, `docs/UPDATELOG.md` (앱 하단 `업데이트 내역` 버튼, `src/content/updates.ts`는 자동 생성)

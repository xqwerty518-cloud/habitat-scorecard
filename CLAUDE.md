# 서식지 적합도 스코어카드

멸종위기 야생생물의 서식지 적합도를 계산·시각화하는 정적 웹 앱. 빌드 과정 없음.
배포: GitHub `main`에 push하면 Vercel이 자동으로 프로덕션 배포 (https://habitat-scorecard.vercel.app).

사용자는 한국어로 소통한다. 답변·커밋 설명은 한국어로, 코드 식별자는 영어로.

## 답변 스타일 (토큰 절약)

- 짧게. 인사·맞장구·작업 예고("이제 ~하겠습니다")·끝맺음 요약 반복을 하지 않는다.
- 결과 위주: 바꾼 것, 테스트 결과, 남은 문제. 사용자가 묻지 않은 배경 설명은 생략.
- 코드는 바뀐 부분만 보여준다. 파일 전체를 다시 출력하지 않는다.
- 파일은 필요한 부분만 읽는다 (`grep`으로 위치를 찾고 해당 줄만). `species.js` 282종 목록처럼 큰 데이터는 통째로 읽지 않는다.
- 스크린샷은 바뀐 화면만 연다.

## 구조

- `index.html` — 마크업만. 스크립트는 아래 순서로 로드되며 **순서가 중요하다** (전역 변수/함수를 공유하는 일반 `<script>`, 모듈 아님).
  1. `js/data/species.js` — 환경 변수 키/라벨/기본값, `LAND_SPECIES`, `FRESH_SPECIES`, `MARINE_SPECIES`, `HABITATS`(서식지별 키·기본값·종), `TAXONOMY`(과·속), `FULL_SPECIES_LIST`(282종), `SEASON_CURVES` 이어서 `js/data/changes.js`(데이터 버전과 변경 기록)를 읽는다. 종 데이터를 고치면 여기 맨 위에 항목을 더한다.
  2. `js/data/prey.js` — 종별 먹이원 `PREY_BY_NAME`(국명이 키), 먹이 유형 `PREY_GUILDS`. 전체 목록에 종을 더하면 여기에도 넣는다
  3. `js/core.js` — 상태 변수, 점수 계산(`factorScore`, `scoreSpecies`, 생존 한계 `limitGate`), 신뢰도(`confidence`), 카드·비교·공존·전체 목록 렌더링, 전후 비교(`changeParts`: 점수 차이를 변수별 몫으로 나눔)
     (그 앞에 `js/data/twin-places.js` — 트윈에서 종마다 두는 자리 `TWIN_PLACES`. 근거 없는 자리는 `est:true`)
  4. `js/twin-scene.js` — 트윈 배경: 지형·물·집·선박·쓰레기·먹이 (`twinGroundHeight`, `buildTwinScenery`)
  5. `js/twin-creatures.js` — 생물 모양 (`buildCreature`, `TWIN_FISH`)
  6. `js/twin-life.js` — 행동: 이동·충돌 피하기·숨쉬기·종별 몸짓(`TWIN_ACTS`)·따라가는 카메라
  - `js/twin-atmos.js` — 하늘·구름·빛·물 표면·가짜 그림자, 가까이 볼 때 가리는 물체 비우기. 물 셰이더의 수심 식은 `twinGroundHeight()`와 같아야 한다
  - `js/twin-decor.js` — 풀·꽃·자갈·해초·빛줄기와 나무 모양. 장애물이 아닌 장식은 `buildTwinDecor()`에 넣고 화질 단계별 비율은 `TWIN_DECOR_SHARE`로 줄인다
  7. `js/twin.js` — 장면·동작 (`TWIN_MOTION`, `initTwin`, `updateTwin`)
  8. `js/site.js` — 사이트 틀: 상단 메뉴, 첫 화면 영상(`initHero`), 연구 사례(`SEOM_STUDY`, `CASE_STUDIES`), 자료 출처 목록 (`initSite`, `updateSeomLive`)
  - `js/sheet.js` — 조사표(CSV) 불러오기: 열 이름 맞추기, 범위·단위 검사, 빈 양식(`readSheet`, `importSheet`, `sheetTemplate`). 빈 값은 기본값으로 채우고 `site.filled`에 남겨 표·CSV·PDF에 밝힌다
  - `js/field.js` — 현장 조사 기록지: 재는 방법과 환산(`FIELD_ROWS`, `fieldValue`), A4 인쇄(`fieldSheetHtml`), 입력과 기록. 기록은 localStorage(`field-records`, `field-draft`)에만 두고 서버나 백엔드로 보내지 않는다. 기준점(`SCALE_ANCHORS`)을 바꾸면 환산표 `pts`도 맞춘다. 재지 않은 변수는 `app.js`의 `defaultKeys`로 결과·PDF·CSV·공유 링크에 밝힌다
  - `js/map.js` — 지도에서 지점 고르기(육상·습지만). 격자 `grid/land.*`는 상자를 열 때만 받고, 만드는 도구는 `tools/map_grid.py`. 도로·강·지명(`grid/lines.*`, `tools/map_lines.py`)은 길잡이로만 그리고 환경값 계산에는 쓰지 않는다. 고른 위치를 요청, 주소, 저장, 통계에 넣지 않는다. 멸종위기종 출현 위치는 그리지 않는다. 습도, 식생, 먹이와 담수 수심·유속은 믿을 자료가 없어 채우지 않는다. 지도로 채운 변수는 `app.js`의 `mapFilled`로 표시한다. 격자를 다시 만들면 화면의 격자 크기와 연도(`MAP_LAYERS`), 출처 문구도 맞춘다.
  - `species/*.html`, `sitemap.xml` — 종 소개 페이지. `node tools/species-pages.mjs`가 데이터와 `core.js` 함수로 만든다. **직접 고치지 말고**, 종 데이터·먹이·출처·신뢰도 규칙이나 `index.html`의 변수 이름을 바꾼 뒤에는 다시 만든다(`npm run check`가 낡았는지 확인)
  9. `js/app.js` — `render()` 디스패처, 테마, 공유 링크, PDF, 지점 저장(localStorage `sites`), 조건 맞추기(`fitSpecies`, `fitPair`, `undoFit`), 비교 CSV, **맨 아래 초기화 코드**
  10. `js/analytics.js` — Vercel Web Analytics 설정. 공유 링크 해시를 빼고 보낸다. `?notrack=1`로 연 브라우저(localStorage `va-disable`)와 자동화 브라우저는 보내지 않고, `?notrack=0`으로 되돌린다. 바로 뒤에 `/_vercel/insights/script.js`(Vercel이 배포에서만 제공, 로컬에서는 404가 정상)
- `css/style.css` — 모든 스타일. 색은 `:root` CSS 변수 토큰으로만.
- `img/` — 대표 이미지(디지털 트윈 화면을 찍은 것), 첫 화면 영상 `hero-*`(트윈 녹화, 영상마다 webm·mp4·첫 장면 webp. 생물 모양을 바꿔도 자동으로 바뀌지 않음), 종별 그림 `sp/<id>.webp`·`-big.webp`(소개 페이지)·`-og.jpg`(공유용)(3D 모델을 찍은 것. 모양을 바꾸거나 종을 추가하면 `node tools/portraits.mjs`로 다시 찍는다), 파비콘, 공유용 `og.jpg`. `404.html`, `robots.txt`, `sitemap.xml`은 루트.
- 외부 라이브러리: three.js r128, jsPDF 4.2.1 (cdnjs). three.js는 버전 올리지 말 것 (r128 API 기준으로 작성됨). jsPDF를 바꿀 때는 `index.html`의 주소와 SRI, `vercel.json`의 CSP 주소를 함께 바꾼다.

스크립트는 모두 `defer`(순서는 유지됨). `theme-init.js`만 화면이 깜빡이지 않게 바로 실행한다. `defer`를 빼면 three.js·jsPDF가 첫 화면을 막는다.

인라인 `<script>`·`onclick`은 CSP(`vercel.json`)가 막는다. 버튼은 `data-action` + `app.js`의 `ACTIONS`로 연결한다.

새 파일을 추가하면 `index.html`의 스크립트 순서에 넣고, 초기화 시점에 실행되는 코드는 `app.js` 맨 아래에만 둔다.

## 반드시 지킬 것

- **데이터를 지어내지 않는다.** 종의 서식 수치(`factors`)는 출처(국립생태원, 환경부, 논문, IUCN 등)를 찾아 근거가 있을 때만 추가한다. 근거를 못 찾으면 추가하지 말고 사용자에게 말한다. 종 추가는 `add-species` 스킬을 따른다.
- **이모지를 UI 아이콘으로 쓰지 않는다.** 아이콘은 `currentColor`를 쓰는 인라인 SVG (`btn-icon` 클래스). 이전에 "AI가 만든 티 난다"는 피드백으로 전부 제거했다.
- **라이트/다크 모드 둘 다** 확인한다. 색 하드코딩 금지, `--bg`, `--paper`, `--ink`, `--sage`, `--amber`, `--rust`, `--ocean`, `--line` 등 토큰 사용.
- **모바일(390px)에서 가로 스크롤이 생기면 안 된다.** 스모크 테스트가 검사한다.
- Three.js 반투명 재질에는 `depthWrite:false`. 빠뜨리면 해양 모드에서 수면이 생물을 가리는 버그가 재발한다.
- 3D 생물의 꼬리·목처럼 방향 있는 부품은 좌표점을 잇는 `loft()`/`web()`으로 만든다. 오일러 각을 손으로 맞추다가 꼬리가 거꾸로 붙는 버그가 있었다.
- 버튼끼리, 버튼과 캔버스 사이 여백을 사용자가 민감하게 본다. 간격은 flex `gap`/padding으로, `position:fixed`로 겹치게 띄우지 않는다.

## 스킬 (`.claude/skills/`)

| 작업 | 스킬 |
|---|---|
| 종 추가 / 기존 종 데이터 수정 | `add-species` / `update-species` |
| 화면·스타일 수정 | `ui-change` |
| 3D 생물 모양 | `edit-creature` |
| 새 기능 | `add-feature` |
| 검증 (커밋 전 항상) | `check-site` |
| 보안 점검 / 접근성·성능·SEO 점검 | `security-check` / `web-quality` |
| 배포·되돌리기 | `deploy` |

## 작업 흐름

1. 수정
2. `npm test` — 문법 검사 + 헤드리스 브라우저 스모크 테스트 (`check-site` 스킬 참고)
3. 바뀐 화면은 `tests/screenshots/`의 스크린샷을 직접 열어서 눈으로 확인
4. 커밋 → `main` push → 배포 확인 (`deploy` 스킬 참고)

로컬 미리보기: `npm run dev` → http://localhost:3000

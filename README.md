# 서식지 적합도 스코어카드

멸종위기 야생생물의 서식지 적합도를 계산하고 시각화하는 웹 앱입니다.
https://habitat-scorecard.vercel.app

- 육상·습지, 담수, 해양의 멸종위기 야생생물과 해양보호생물 적합도 계산기(과·속·종 분류), 지점 비교(조사표 CSV 불러오기, 공사 전후 비교, CSV 저장), 공존 분석(두 종에게 가장 좋은 조건 찾기), 온도 상승 표, 3D 디지털 트윈(Three.js), 멸종위기 야생생물 282종 전체 목록
- 빌드 과정 없는 정적 사이트 (HTML + CSS + 일반 JS)
- 데이터 출처: 국립생태원, 기후에너지환경부, 해양수산부, IUCN, 관련 논문

## 구조

```
index.html            마크업
css/style.css         스타일 (라이트/다크 토큰)
js/data/species.js    종 데이터, 282종 목록
js/data/changes.js    데이터 버전과 변경 기록 (종 데이터를 고치면 맨 위에 새 항목)
js/field.js           현장 조사 기록지 (인쇄, 입력, 환산, 이 기기에만 저장)
js/map.js             지도에서 지점 고르기 (격자 읽기, 지도 그리기, 환경값 채우기)
grid/                 지도 격자 (고도, 경사, 도로·물 거리, 논, 기온). tools/map_grid.py와 tools/map_lines.py로 만든다
js/core.js            점수 계산, 카드·비교·공존·목록
js/data/twin-places.js 디지털 트윈에서 종마다 두는 자리
js/twin-scene.js      디지털 트윈 배경 (지형·물·집·선박·먹이)
js/twin-creatures.js  생물 모양
js/twin-life.js       생물 행동·따라가는 카메라
js/twin-atmos.js      하늘·구름·빛·물 표면·가짜 그림자
js/twin-decor.js      풀·꽃·자갈·해초·빛줄기, 나무 모양
js/twin.js            디지털 트윈 장면·동작
species/              종 소개 페이지 (tools/species-pages.mjs가 만듦)
tools/                그림·소개 페이지 제작 도구
js/sheet.js           조사표(CSV) 불러오기
js/app.js             렌더링, 테마, 공유, PDF, 초기화
tests/check-syntax.mjs  JS 문법 검사
tests/score.mjs       점수 계산 시험
tests/places.mjs      상식 시험 (다섯 곳의 지도 자료로 순위 확인, 기록은 places.json)
tests/smoke.mjs       헤드리스 브라우저 스모크 테스트
tests/check-links.mjs 출처 링크 점검: 404, 403, 시간 초과, 권한 경고, 직접 확인으로 나눠 보여 줌 (npm run links)
CLAUDE.md             Claude Code용 프로젝트 규칙
.claude/skills/       Claude Code 스킬 (목록은 CLAUDE.md)
```

## 시작하기

```bash
git clone https://github.com/xqwerty518-cloud/habitat-scorecard
cd habitat-scorecard
npm install
npx playwright install chromium   # 테스트용, 처음 한 번만
npm run dev                        # http://localhost:3000
npm test                           # 문법 검사 + 점수 시험 + 스모크 테스트
npm run links                      # 출처 링크 점검 (오래 걸림, 인터넷 필요)
```

Claude Code로 작업하려면 이 폴더에서 `claude`를 실행하세요. `CLAUDE.md`와 스킬을 자동으로 읽습니다.
예: "황새 말고 다른 조류 하나 추가해줘" → `add-species` 스킬로 출처 조사부터 테스트까지 진행합니다.

## 배포

`main`에 push하면 Vercel이 자동으로 배포합니다.

## 지도 격자의 자료와 이용 조건

`grid/land.json`은 층 설명, `grid/land.bin`은 값(gzip)입니다. 모두 원본을 격자로 줄이거나 거리를 계산해 바꾼 값입니다.

- 도로·물까지의 거리(`road`, `water`): © OpenStreetMap contributors, Overture Maps Foundation. 이 두 층과 `grid/lines.*`(도로, 강, 호수, 지명)는 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)으로 공개합니다.
- 고도, 경사: Copernicus DEM GLO-90. 출처 문구는 화면의 지도 아래에 있습니다.
- 기온: CHELSA 2.1 (CC0). 논: EARice10 (CC BY 4.0). 땅 구분: ESA WorldCover 2021 (CC BY 4.0).

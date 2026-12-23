---
name: edit-creature
description: 디지털 트윈(Three.js)의 3D 생물 모양을 새로 만들거나 고칠 때 사용. 꼬리 방향, 수면에 가려짐, 색·비율 문제 포함.
---

# 3D 생물 모양

모든 생물은 `js/twin-creatures.js`의 `buildCreature(id)`에 있다. three.js **r128** API 기준 (버전 올리지 말 것).

## 도구 (buildCreature 안)

- `loft(조절점, paint, {rings, sides, bot, grain})`: 단면을 이은 매끈한 관. 조절점은 `[x, y, 세로반지름, 가로반지름, z]`. 몸통·목·다리·꼬리·부리는 모두 이것. 부품을 여러 개 붙이지 말고 조절점을 늘린다.
- `paint`: 색(hex) 또는 `q => hex`. `q.u` 0~1 길이 방향, `q.up` 등 1 ~ 배 -1, `q.side` 좌우. 무늬는 따로 붙이지 않고 여기서 칠한다. 무늬가 잘면 `rings`/`sides`를 늘린다.
- `web(윤곽점, 뿌리색, 끝색, 줄기)`: 지느러미·날개·막. 첫 점이 뿌리.
- `quad({...})`: 네발짐승 전체, `wader({...})`: 다리 긴 물새, `spreadWing()`: 편 날개, `eyes()`/`dot()`: 눈·코.
- 담수어는 `TWIN_FISH`에 체형 값만 넣는다 (`form`: normal/deep/loach/big/eel).
- `joint(name, x,y,z, [메쉬...], 부모관절)`: 부품을 (x,y,z)를 축으로 도는 관절에 묶는다. 이름은 `head`, `neck`, `tail`, `wingR`, `wingL`, `leg`(앞좌·앞우·뒤좌·뒤우 순서).
- `wave(코x, 길이, 크기, 파수)`: 물고기·뱀처럼 몸 전체가 물결치는 종.

방향은 모두 좌표점으로 정한다. 오일러 각으로 맞추다 꼬리가 거꾸로 붙은 적이 있다.

## 동작

- 종별 움직임은 `TWIN_MOTION`의 `type`(walk/wade/hop/crawl/perch/peck/slither/fly/swim/paddle/fish)과 속도로 정한다. 새 종을 추가하면 한 줄 넣는다 (없으면 육상 walk, 해양 swim 기본값).
- 관절 각도는 `poseCreature()`, 이동은 `wanderCreature()`, 숨쉬기와 쉴 때 몸짓은 `poseTwinLife()` (둘 다 `js/twin-life.js`). 종별 몸짓은 `TWIN_ACTS`에 넣는다. 활발함(`vigor`)은 적합도 점수에서 나온다.
- `prefers-reduced-motion`이면 카메라와 생물이 멈춘다. 새 애니메이션도 이 조건을 지킨다.

## 좌표 규칙

- +X가 머리 방향, Y가 위, 바닥은 y=0. 크기는 대략 길이 0.5~0.8 (기존 종과 비슷하게).
- 해양 종도 같은 좌표계. 수면 아래 위치는 `updateTwin()`이 처리하므로 모양만 만든다.

## 재질

- 생물은 불투명 재질이다 (부품끼리 비쳐 겹쳐 보이지 않게). 반투명 재질을 꼭 만들어야 하면 `transparent:true, depthWrite:false` 필수 (빠지면 해양 모드에서 수면이 생물을 가린다).
- 평면(무늬 등)은 `mesh.material.side = THREE.DoubleSide` (`bear` 참고).
- 색은 실제 종의 체색에 가깝게, 16진수 숫자(`0x7A5A3A`). 3D 장면 색은 CSS 토큰 대상이 아니다.

## 순서

1. 체형이 비슷한 기존 case를 복사: 포유류 `fox`/`marten`/`otter`, 유제류 `goral`, 새 `stork`/`crane`/`owl`, 거북 `pondturtle`/`turtle`, 해양 포유류 `seal`/`dolphin`/`porpoise`.
2. 비율·색·부품 수정. 지오메트리 분할 수는 기존 수준(6~10)으로 낮게 유지.
3. `check-site`. `land-twin.png`/`marine-twin.png`에서 모양과 방향 확인. 작아서 안 보이면 `npm run dev` 후 내장 브라우저에서 디지털 트윈 모드로 가서 확대해 보고, 클릭하면 종 이름이 뜨는지 확인.

## 배경 (`js/twin-scene.js`)

- 땅 높이는 `twinGroundHeight()` 하나로 계산한다. 언덕은 0 이상이고 연못 쪽으로 낮아지므로 고도를 올려도 물과 겹치지 않는다.
- 생물 자리는 `twinSlot()`(종마다 고정). 집·나무·먹이는 `twinScatter()`가 자리·물·서로를 피해 놓는다. 새 물건을 놓을 때도 이미 놓인 목록을 `twinFar()`로 피한다.
- 슬라이더에 따라 늘고 주는 물건은 `pool(서식지, 슬라이더 키, 물건들, 개수 함수, 배치 함수)`로 등록한다. 나타나고 사라지는 크기 변화가 자동으로 부드럽다.
- 높이·물·색 목표값은 `updateTwin()`이 정하고 `stepTwinEnv()`가 매 프레임 조금씩 옮긴다. 값을 바로 바꾸지 않는다.

## 성능

- 생물 부품은 `buildCreature` 끝에서 관절별로, 배경 물건은 `pool()`에서 `compactItem()`으로 자동으로 합쳐진다. 따로 움직이는 배경 부품만 `userData.keep = true`로 뺀다.
- 그리기 호출은 서식지당 500번 이하로 유지한다 (`twin.renderer.info.render.calls`).

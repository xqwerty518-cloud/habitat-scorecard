// ---- 디지털 트윈에서 종마다 두는 자리 ----
// at: shore 물가 / shallow 얕은 물가 / slope 바위 비탈 / forest 숲 / tree 나무 / open 풀밭·들판
//     bottom 바닥 / weed 수초 곁 / mid 중간 물층 / surface 수면 근처 / rock 바위 곁
// est:true는 이 사이트의 자료(src)에 자리를 뒷받침하는 내용이 없어 화면용으로 정한 "추정"이다.
// deg, r: 육상 장면 안의 방향(도)과 가운데에서의 거리. 겹치지 않게 나눈 값이며 실제 위치가 아니다.
// 점수 계산에는 쓰지 않는다.
const TWIN_PLACES = {
  // 물가 고리: 거리는 연못 크기에 따라 정해진다
  otter:       { at:'shore', deg:60 },
  pondturtle:  { at:'shore', deg:180 },
  goldfrog:    { at:'shore', deg:240 },
  narrowmouth: { at:'shore', deg:300 },
  spoonbill:   { at:'shallow', deg:120 },
  stork:       { at:'shallow', deg:0 },
  // 바위 비탈: deg, r은 비탈 꼭대기에서 잰다
  owl:         { at:'slope', deg:0, r:0, est:true },
  goral:       { at:'slope', deg:100, r:1.9 },
  muskdeer:    { at:'slope', deg:195, r:1.9 },
  falcon:      { at:'slope', deg:144, r:0.8 },
  bear:        { at:'forest', deg:186, r:7.4, est:true },
  marten:      { at:'forest', deg:209, r:6.9 },
  pitta:       { at:'forest', deg:250, r:7.0 },
  flycatcher:  { at:'forest', deg:270, r:6.6 },
  squirrel:    { at:'tree', deg:266, r:8.7 },
  woodpecker:  { at:'tree', deg:234, r:8.6 },
  cat:         { at:'open', deg:24, r:7.2 },
  crane:       { at:'open', deg:50, r:7.2 },
  racerunner:  { at:'open', deg:96, r:7.3 },
  fox:         { at:'open', deg:124, r:7.2, est:true },
  ratsnake:    { at:'open', deg:160, r:7.3 },

  macrocephala:{ at:'bottom' }, brevibarba:{ at:'bottom' }, naktongensis:{ at:'bottom' }, koreensis:{ at:'bottom', est:true },
  choii:{ at:'bottom' }, spottedloach:{ at:'bottom' }, pumila:{ at:'bottom' }, brevifasciata:{ at:'bottom' }, brevicorpus:{ at:'bottom', est:true },
  obesus:{ at:'bottom' }, cottus:{ at:'bottom' }, lamprey:{ at:'bottom' }, lamprotula:{ at:'bottom' }, obscura:{ at:'bottom' }, hangiongensis:{ at:'bottom' },
  somjinensis:{ at:'weed' }, pseudosericeus:{ at:'weed' }, semotilus:{ at:'weed' }, kawamebari:{ at:'weed' },
  nigra:{ at:'mid', est:true }, tenuicorpa:{ at:'mid', est:true }, mylodon:{ at:'mid', est:true }, lenok:{ at:'mid', est:true },
  phoxinus:{ at:'mid', est:true }, signifer:{ at:'mid', est:true }, majusculus:{ at:'mid', est:true },

  porpoise:{ at:'surface', est:true }, dolphin:{ at:'surface', est:true }, turtle:{ at:'mid', est:true },
  seal:{ at:'rock' }, clithon:{ at:'bottom' }, fiddlercrab:{ at:'bottom' },
};
// 물층마다 바닥(0)과 수면(1) 사이의 높이
const TWIN_LEVELS = { weed:0.25, mid:0.5, rock:0.6, surface:0.92 };

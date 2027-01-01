// 점수 시험: 생존 한계와 신뢰도가 정한 값대로 나오는지 브라우저 없이 확인한다. 실행: node tests/score.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { classify } from './check-links.mjs';

const read = f => fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
const ctx = vm.createContext({ localStorage: { getItem: () => null }, document: { getElementById: () => null, querySelectorAll: () => [] }, window: {} });
vm.runInContext(read('data/changes.js') + '\n' + read('data/species.js') + '\n' + read('core.js') + '\n;globalThis.api = { ALL_SPECIES, FRESH_SPECIES, HABITATS, scoreSpecies, recommend, idealOf, confidence, noBasis, lowReason, scoreRange, rangeText, CHANGELOG, DATA_VERSION, SOURCE_SCOPE, scopeOf, fewVars, isRef, refReason, rankSpecies, topLine };', ctx);
const { ALL_SPECIES, FRESH_SPECIES, HABITATS, scoreSpecies, recommend, idealOf, confidence, noBasis, lowReason, scoreRange, rangeText, CHANGELOG, DATA_VERSION, SOURCE_SCOPE, scopeOf, fewVars, isRef, refReason, rankSpecies, topLine } = ctx.api;

const fail = [];
// 종마다 카드에 넣을 그림이 있어야 한다. 없으면 node tools/portraits.mjs로 다시 찍는다
ALL_SPECIES.forEach(s => { if (!fs.existsSync(new URL(`../img/sp/${s.id}.webp`, import.meta.url))) fail.push(`그림 없음: ${s.name}`); });
const same = (what, got, want) => { if (String(got) !== String(want)) fail.push(`${what}: ${got} (기대 ${want})`); };
const by = name => ALL_SPECIES.find(s => s.name === name);
// 그 종의 최적값, 그 종에 없는 변수는 기본값
const best = (sp, change) => {
  const v = { ...HABITATS[sp.habitat].defaults };
  for (const k in sp.factors) v[k] = idealOf(sp.factors[k]);
  return { ...v, ...change };
};
const total = (sp, change) => scoreSpecies(sp, best(sp, change)).total;

// 생존 한계
[
  ['꾸구리', 'fdepth', [0, 5, 10], [0, 88, 100]],
  ['좀수수치', 'flow', [0, 20, 60, 100], [100, 100, 100, 72]], // 실측 유속 0~62cm/s
  ['열목어', 'fwtemp', [20, 25, 28, 30], [100, 86, 31, 0]],
  ['둑중개', 'fwtemp', [25, 28], [84, 0]],
  ['연준모치', 'fwtemp', [25, 29.2], [76, 0]], // 논문의 내성 상한 26.2℃까지는 한계 감점이 없다
  ['묵납자루', 'fwtemp', [28, 31], [100, 0]],
  ['미호종개', 'fwtemp', [2], [88]],
  ['수달', 'water', [0, 2, 5], [0, 50, 75]],
  ...['남생이', '저어새', '맹꽁이', '금개구리'].map(n => [n, 'water', [0], [0]]),
  ...['하늘다람쥐', '까막딱다구리'].map(n => [n, 'veg', [0], [0]]),
  ...['기수갈고둥', '흰발농게'].map(n => [n, 'depth', [10], [0]]),
].forEach(([name, key, values, want]) => same(`${name} ${key} ${values}`, values.map(v => total(by(name), { [key]: v })), want));
ALL_SPECIES.forEach(sp => same(`${sp.name} 최적 조건`, total(sp, {}), 100));
FRESH_SPECIES.forEach(sp => same(`${sp.name} 수심 0cm`, total(sp, { fdepth: 0 }), 0));

// 경사: 논문에 각도가 있는 5종에만 있고, 적정 범위 안에서는 1점
const slope = (name, v) => scoreSpecies(by(name), best(by(name), { slope: v })).perFactor.slope;
same('경사를 쓰는 종', ALL_SPECIES.filter(s => s.factors.slope).map(s => s.name), ['산양', '반달가슴곰', '삵', '여우', '사향노루']);
[['산양', 30, 60], ['반달가슴곰', 23, 42], ['삵', 15, 24], ['여우', 0, 15], ['사향노루', 40, 60]].forEach(([n, lo, hi]) => same(`${n} 경사 ${lo}~${hi}`, [slope(n, lo), slope(n, hi)], [1, 1]));
same('여우 경사 45도는 0점', slope('여우', 45), 0);
same('사향노루 평지는 0점', slope('사향노루', 0), 0);
// 논 비율: 황새와 두루미에만 있고, 논이 없으면 0점
const paddy = v => scoreSpecies(by('황새'), best(by('황새'), { paddy: v })).perFactor.paddy;
same('논 비율을 쓰는 종', ALL_SPECIES.filter(s => s.factors.paddy).map(s => s.name), ['두루미', '황새']);
const cranePaddy = v => scoreSpecies(by('두루미'), best(by('두루미'), { paddy: v })).perFactor.paddy;
same('두루미 논 비율', [cranePaddy(0), cranePaddy(17), cranePaddy(100)], [0, 1, 1]);
same('두루미 논 비율 근거', by('두루미').factors.paddy.basis, '경향');
same('황새 논 비율', [paddy(0), paddy(13), paddy(28.3), paddy(38)], [0, 1, 1, 1]);
same('지형 문구가 있는 종', ALL_SPECIES.filter(s => s.terrain).map(s => s.name), ['산양', '매', '사향노루', '구렁이']);
// 경사와 논 비율이 생기기 전에 저장한 지점은 기본값으로 계산한다
const { slope: _, paddy: __, ...oldSite } = HABITATS.land.defaults;
HABITATS.land.species.forEach(sp => same(`${sp.name} 예전 지점`, scoreSpecies(sp, oldSite).total, scoreSpecies(sp, HABITATS.land.defaults).total));

// 산양: 설악산 논문 조건(물에서 약 50m)에서 물을 멀리하라고 안내하지 않는다
same('산양 수원', scoreSpecies(by('산양'), best(by('산양'), { water: 8 })).perFactor.water, 1);

// 논문 값을 합친 담수어류: 기본 조건 점수와 한 변수만 바꾼 점수(수심 0·10, 유속 0·100, 하상 0·10)
Object.entries({묵납자루: 94, 열목어: 67, 감돌고기: 94, 돌상어: 56, 가는돌고기: 78, 미호종개: 74, 어름치: 94, 꺽저기: 73, 큰줄납자루: 94}).forEach(([n, want]) => same(`${n} 기본 점수`, scoreSpecies(by(n), HABITATS.fresh.defaults).total, want));
[
  ['묵납자루', [0, 87, 92, 69, 93, 93]],
  ['열목어', [0, 39, 79, 81, 81, 100]],
  ['감돌고기', [0, 56, 85, 78, 79, 95]],
  ['돌상어', [0, 88, 71, 100, 74, 95]],
  ['가는돌고기', [0, 56, 100, 71, 74, 95]],
  ['미호종개', [0, 90, 100, 76, 89, 73]],
  ['어름치', [0, 56, 90, 71, 74, 89]],
  ['꺽저기', [0, 43, 100, 76, 93, 90]],
  ['큰줄납자루', [0, 41, 93, 71, 79, 89]],
].forEach(([n, want]) => same(`${n} 한 변수씩`, [['fdepth', 0], ['fdepth', 10], ['flow', 0], ['flow', 100], ['bed', 0], ['bed', 10]].map(([k, v]) => total(by(n), { [k]: v })), want));
same('묵납자루 신뢰도 상한', [confidence(by('묵납자루')).level, !!confidence(by('묵납자루')).why], ['낮음', true]);
same('상한은 올리지 않는다', confidence({ ...by('구렁이'), confCap: { level: '높음', why: '' } }).level, '낮음');

// 추천 문구: 한계에 걸린 변수를 먼저 안내하고, 적힌 점수는 실제로 계산한 값
const advice = (name, change) => { const sp = by(name), v = best(sp, change), r = scoreSpecies(sp, v); return recommend(sp, v, r.perFactor, r.total, r.limitedBy); };
same('추천 수심', advice('꾸구리', { fdepth: 0 }), '수심이 생존 한계를 벗어났어요. 수심을 높이면 0점에서 100점까지 오를 수 있어요');
same('추천 수온', advice('꾸구리', { fwtemp: 30 }), '수온이 생존 한계에 가까워요. 수온을 낮추면 67점에서 100점까지 오를 수 있어요');
same('추천 두 변수', advice('열목어', { fdepth: 0, fwtemp: 30 }), '수심이 생존 한계를 벗어났어요. 수온이 생존 한계를 벗어났어요. 함께 바꾸면 0점에서 100점까지 오를 수 있어요');

// 점수 범위: 근거 없는 변수가 있는 종에만 있고, 어떤 조건에서도 최저점 ≤ 현재 점수 ≤ 최고점이며, 그 변수를 실제로 0점과 1점으로 만든 계산과 같다
ALL_SPECIES.forEach(sp => {
  const none = Object.keys(sp.factors).filter(k => sp.factors[k].basis === '없음'), has = none.length > 0 && !noBasis(sp), D = HABITATS[sp.habitat].defaults;
  const forced = (x, hit) => { const factors = { ...sp.factors }; none.forEach(k => { factors[k] = { weight: factors[k].weight, type: 'range', lo: hit ? -1e9 : 1e9, hi: hit ? 1e9 : 2e9, softness: 1 }; }); return scoreSpecies({ ...sp, factors }, x).total; };
  for (let i = 0; i <= 40; i++) {
    const x = {}; Object.keys(D).forEach((k, j) => { x[k] = i ? Math.round(D[k] * 2 * ((i * (j + 3) * 7) % 41) / 40) : D[k]; });
    const r = scoreSpecies(sp, x), range = scoreRange(sp, r);
    if (!!range !== has) { fail.push(`${sp.name} 점수 범위가 ${has ? '없음' : '있음'}`); break; }
    if (range && !(range.low <= r.total && r.total <= range.high && range.low === forced(x, false) && range.high === forced(x, true))) { fail.push(`${sp.name} 점수 범위: ${range.low}~${range.high}, 현재 ${r.total}`); break; }
  }
});
same('점수 범위 문구', [rangeText({ low: 40, high: 70 }), rangeText({ low: 0, high: 0 }), rangeText(null)], ['근거가 없거나 재지 않은 변수에 따라 40~70점', '근거가 없거나 재지 않은 변수가 달라도 0점', '']);
// 재지 않아 기본값을 쓴 변수는 근거가 있어도 0점과 1점으로 바꿔 본다. 그 종이 쓰지 않는 변수는 영향이 없다
{
  const sp = by('꾸구리'), x = HABITATS.fresh.defaults, r = scoreSpecies(sp, x), w = Object.values(sp.factors).reduce((s, d) => s + d.weight, 0), at = v => Math.round(Object.keys(sp.factors).reduce((s, k) => s + (k === 'flow' ? v : r.perFactor[k]) * sp.factors[k].weight, 0) / w * r.gate * 100);
  same('모름이 없으면 범위 없음', [scoreRange(sp, r), scoreRange(sp, r, ['plant'])], [null, null]);
  const g = scoreRange(sp, r, ['flow']); same('유속을 모를 때 범위', [g.low, g.high], [at(0), at(1)]);
  const all = scoreRange(sp, r, Object.keys(sp.factors)); same('모두 모를 때 범위', [all.low, all.high], [0, Math.round(r.gate * 100)]);
  same('근거 부족인 종은 범위 없음', scoreRange(by('큰줄납자루'), scoreSpecies(by('큰줄납자루'), x), ['flow']), null);
}
// 변수가 2개 이하인 종은 만점이어도 순위와 최고 적합종에 들지 않는다
same('변수가 적은 종', ALL_SPECIES.filter(fewVars).map(s => s.name), ['금개구리', '남방동사리', '흰발농게']);
ALL_SPECIES.filter(fewVars).forEach(sp => {
  const list = HABITATS[sp.habitat].species, g = rankSpecies(best(sp), list);
  if (!isRef(sp) || g.ranked.some(r => r.sp === sp) || !g.refs.some(r => r.sp === sp && r.total === 100) || topLine(g).includes(sp.name) || !refReason(sp).startsWith('변수가 적어 참고용')) fail.push(`${sp.name}: 순위에서 빠지지 않음`);
  same(`${sp.name}만 볼 때`, topLine(rankSpecies(best(sp), [sp])), '순위를 매긴 종이 없어요');
});
// 산란기 기준, 한 하천 기준 표시는 그 종이 계산에 쓰고 근거가 있는 변수에만 붙는다
Object.entries(SOURCE_SCOPE).forEach(([id, s]) => {
  const sp = FRESH_SPECIES.find(f => f.id === id);
  if (!sp) { fail.push(`자료 조건에 없는 종: ${id}`); return; }
  [...(s.spawn || []), ...(s.river ? s.river.keys : [])].forEach(k => { if (!sp.factors[k] || sp.factors[k].basis === '없음' || k === 'fdist') fail.push(`${sp.name} ${k}: 자료 조건을 붙일 수 없는 변수`); });
});
same('자료 조건', [scopeOf(by('돌상어'), 'flow'), scopeOf(by('열목어'), 'flow'), scopeOf(by('열목어'), 'fdepth')], [['산란기 기준', '한 하천 기준'], ['한 하천 기준'], []]);

// 변경 기록: 종 데이터를 바꾸면 js/data/changes.js 맨 위에 새 항목(새 버전)을 더하고 아래 두 값을 고친다
const dataHash = crypto.createHash('sha256').update(JSON.stringify(ALL_SPECIES.map(s => [s.name, s.factors, s.limits, s.confCap, s.lack]))).digest('hex').slice(0, 12);
same('데이터 버전과 종 데이터 지문(바뀌었으면 변경 기록을 더하세요)', [DATA_VERSION, dataHash], ['2027-01-02', '164565894fc1']);
same('변경 기록은 새것부터', CHANGELOG.map(e => e.v), CHANGELOG.map(e => e.v).sort().reverse());
const known = new Set(ALL_SPECIES.map(s => s.name)), seen = new Set();
CHANGELOG.forEach(e => e.rows.forEach(r => {
  [r.sp].flat().forEach(n => { if (!known.has(n)) fail.push(`변경 기록에 없는 종: ${n}`); });
  if (!r.why || (!r.k && !r.what)) fail.push(`변경 기록이 비어 있음: ${e.v} ${r.sp}`);
  // 종과 변수마다 가장 최근 기록의 '바뀐 뒤' 값이 지금 데이터와 같아야 한다
  if (!r.k || seen.has(r.sp + r.k)) return;
  seen.add(r.sp + r.k);
  const d = by(r.sp).factors[r.k];
  same(`변경 기록 ${r.sp} ${r.k}`, r.to, d.type === 'range' ? `${d.lo}~${d.hi}` : d.target);
}));

// 신뢰도
const levels = {};
ALL_SPECIES.forEach(sp => {
  const c = confidence(sp).level;
  levels[c] = (levels[c] || 0) + 1;
  Object.entries(sp.factors).forEach(([k, d]) => { if (!['수치', '경향', '없음'].includes(d.basis)) fail.push(`${sp.name} ${k}: basis가 없음`); });
  (sp.limits || []).forEach(l => { if (!['full', 'zero', '제안'].includes(l.basis)) fail.push(`${sp.name} ${l.key}: 한계의 basis가 없음`); });
});
same('신뢰도 높음/보통/낮음', [levels['높음'], levels['보통'], levels['낮음']], [21,27,5]);
// 근거 있는 변수가 0개인 종과 lack을 적은 종은 같아야 하고, 신뢰도 낮음인 종에는 까닭이 있어야 한다
same('근거 있는 변수가 0개인 종', ALL_SPECIES.filter(noBasis).map(s => s.name), ALL_SPECIES.filter(s => s.lack).map(s => s.name));
same('까닭이 있는 종', ALL_SPECIES.filter(s => lowReason(s)).map(s => s.name), ALL_SPECIES.filter(s => confidence(s).level === '낮음').map(s => s.name));
same('근거 부족인 종', ALL_SPECIES.filter(s => s.lack).map(s => [s.name, confidence(s).level]), [['큰줄납자루', '낮음']]);
// 안 열려서 뺀 출처가 다시 들어오지 않게 한다
['water.nier.go.kr/web/board', 'publish.csiro.au', 'KSL.2021.54.2.079', '10.5109/22054'].forEach(u => { if (read('data/species.js').includes(u)) fail.push(`뺀 출처가 남아 있음: ${u}`); });
// 링크 점검: 200이어도 권한 경고면 실패, 로봇 확인은 직접 확인
[[200, '<body>접근 권한이 없습니다</body>', '권한 경고'], [200, '<script>alert("접근 권한이 없습니다")</script>', '권한 경고'], [200, '자동등록방지를 위해 보안절차를 거치고 있습니다', '직접 확인'], [403, 'Just a moment...', '직접 확인'], [403, '', '403'], [404, '', '404'], [200, '<p>논문 초록</p>', 'ok']].forEach(([code, body, want]) => same(`링크 분류 ${code} ${body}`, classify(code, body), want));
same('금개구리는 근거 변수가 2개라 보통', confidence(by('금개구리')).level, '보통');

if (fail.length) { console.error('점수 시험 실패:\n- ' + fail.join('\n- ')); process.exit(1); }
console.log(`점수 시험 통과: ${ALL_SPECIES.length}종`);

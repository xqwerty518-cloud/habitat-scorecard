// 상식 시험: 누구나 아는 다섯 곳의 지도 자료를 계산기에 넣어 결과를 본다. 실행: node tests/places.mjs
// 도심 세 곳에서 금개구리가 최고 적합종이면 실패. 산양과 두루미는 점수와 순위를 적어 두기만 한다(통과시키려고 값을 바꾸지 않는다)
// --write: 기록(places.json)을 새로 쓴다. --root=폴더: 다른 판의 코드로 계산한다
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(arg('root') || path.join(here, '..'));
// 좌표는 널리 알려진 장소를 이 시험이 정한 것이다. 출현 지점이 아니다
const PLACES = [
  { name: '서울시청', lat: 37.5663, lon: 126.978, city: true },
  { name: '강남역', lat: 37.4979, lon: 127.0276, city: true },
  { name: '부산 서면', lat: 35.1577, lon: 129.059, city: true },
  { name: '설악산 백담', lat: 38.1652, lon: 128.3737, watch: '산양' },
  { name: '철원 평야', lat: 38.2, lon: 127.25, watch: '두루미' },
];

const html = fs.readFileSync(path.join(here, '../index.html'), 'utf8');
const slider = id => {
  const tag = (html.match(/<input[^>]*type="range"[^>]*>/g) || []).find(t => t.includes(`id="${id}"`));
  if (!tag) return null;
  const at = n => (tag.match(new RegExp(` ${n}="([^"]*)"`)) || [])[1];
  return { min: at('min'), max: at('max'), step: at('step') || '1', addEventListener() {} };
};
const ctx = vm.createContext({
  console, Response, DecompressionStream, Uint8Array, Int16Array, Path2D: class { moveTo() {} lineTo() {} },
  localStorage: { getItem: () => null }, window: {}, document: { getElementById: slider, querySelectorAll: () => [] },
  fetch: async url => new Response(fs.readFileSync(path.join(root, url))),
});
const load = f => fs.readFileSync(path.join(root, 'js', f), 'utf8');
vm.runInContext(['data/species.js', 'data/changes.js', 'core.js', 'sheet.js', 'field.js', 'map.js'].map(load).join('\n') + `
;globalThis.run = async places => {
  mapGrid = await loadMapGrid();
  currentHabitat = 'land'; ACTIVE_KEYS = HABITATS.land.keys;
  return places.map(p => {
    const v = mapValuesAt(p.lat, p.lon), inputs = { ...HABITATS.land.defaults }, filled = [];
    LAND_KEYS.forEach(k => { const got = fieldValue(k, v); if (got.empty) filled.push(k); else inputs[k] = got.value; });
    const { ranked, refs } = rankSpecies(inputs), row = r => ({ name: r.sp.name, total: r.total });
    return { land: v.land, inputs, filled, top: ranked.slice(0, 5).map(row), refs: refs.map(row), all: ranked.map(row) };
  });
};`, ctx);

const got = await ctx.run(PLACES), fail = [], record = {};
got.forEach((g, i) => {
  const p = PLACES[i];
  console.log(`\n${p.name}${g.land === 'city' ? ' (시가지)' : ''}  ${Object.entries(g.inputs).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log('  ' + g.top.map((r, n) => `${n + 1}위 ${r.name} ${r.total}점`).join(' · '));
  if (g.refs.length) console.log('  참고: ' + g.refs.map(r => `${r.name} ${r.total}점`).join(' · '));
  if (p.city && g.top[0].name === '금개구리') fail.push(`${p.name}: 금개구리가 최고 적합종`);
  if (p.city && g.land !== 'city') fail.push(`${p.name}: 시가지로 나오지 않음`);
  if (p.watch) {
    const n = g.all.findIndex(r => r.name === p.watch);
    record[p.name] = { 종: p.watch, 점수: g.all[n].total, 순위: n + 1, 순위를_매긴_종: g.all.length };
  }
});
const file = path.join(here, 'places.json');
if (process.argv.includes('--write')) fs.writeFileSync(file, JSON.stringify(record, null, 2) + '\n');
console.log('\n기록만 하는 곳');
const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
Object.entries(record).forEach(([place, r]) => console.log(`  ${place}: ${r.종} ${r.점수}점, ${r.순위를_매긴_종}종 중 ${r.순위}위${JSON.stringify(old[place]) === JSON.stringify(r) ? '' : ' (적어 둔 기록과 다름. 까닭을 확인하고 --write로 새로 적는다)'}`));
if (fail.length) { console.error('\n실패\n' + fail.join('\n')); process.exit(1); }
console.log('\n상식 시험 통과');

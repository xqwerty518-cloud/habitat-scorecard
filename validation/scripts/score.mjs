// 사이트의 js/core.js를 그대로 불러 점수를 낸다. 없는 변수는 종 사본에서 빼고 계산한다. 실행: node validation/scripts/score.mjs land|fresh|marine
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(new URL(`../../js/${f}`, import.meta.url), 'utf8');
const ctx = vm.createContext({ localStorage: { getItem: () => null }, document: { getElementById: () => null, querySelectorAll: () => [] }, window: {} });
vm.runInContext(read('data/species.js') + '\n' + read('core.js') + '\n;globalThis.api = { ALL_SPECIES, scoreSpecies, noBasis };', ctx);
const { ALL_SPECIES, scoreSpecies, noBasis } = ctx.api;
const raw = f => new URL(`../raw/${f}`, import.meta.url), kind = process.argv[2];
const pts = JSON.parse(fs.readFileSync(raw(`points_${kind}.json`), 'utf8')), out = {};
for (const [id, set] of Object.entries(pts)) {
  const sp = ALL_SPECIES.find(s => s.id === id), all = [...set.occ, ...set.bg];
  const have = Object.keys(sp.factors).filter(k => all.length && all.every(p => Number.isFinite(p[k])));
  const w = k => sp.factors[k].weight || 1, sum = a => a.reduce((s, k) => s + w(k), 0), keys = Object.keys(sp.factors);
  const cut = { ...sp, factors: Object.fromEntries(have.map(k => [k, sp.factors[k]])), limits: (sp.limits || []).filter(l => have.includes(l.key)) };
  const run = p => { const r = scoreSpecies(cut, p); return { t: r.total, f: r.perFactor }; };
  out[id] = { name: sp.name, noBasis: noBasis(sp), used: have, missing: keys.filter(k => !have.includes(k)), missShare: 1 - sum(have) / sum(keys), lostLimits: (sp.limits || []).filter(l => !have.includes(l.key)).map(l => l.key),
    occ: have.length ? set.occ.map(run) : [], bg: have.length ? set.bg.map(run) : [] };
}
fs.writeFileSync(raw(`scores_${kind}.json`), JSON.stringify(out));

// 사이트의 종 자료에서 검증에 쓰는 값만 raw/species.json으로 뽑는다
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../js/data/species.js', import.meta.url), 'utf8') + '\n;globalThis.all = ALL_SPECIES;', ctx);
const sp = ctx.all.map(s => ({ id: s.id, name: s.name, latin: s.latin, hab: s.habitat, cls: s.cls, factors: s.factors, limits: s.limits || null }));
fs.mkdirSync(new URL('../raw/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../raw/species.json', import.meta.url), JSON.stringify({ sp }));
console.log(sp.length);

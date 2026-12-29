// 출처 링크 점검: js/data의 모든 링크를 열어 보고 죽은 주소를 알려 준다. 인터넷이 필요해 npm test에는 넣지 않는다.
// 같은 사이트에는 1초에 한 번만 요청한다. 401·403·429는 자동 접속을 막는 사이트가 많아 '직접 확인'으로만 적는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js/data');
const only = process.argv[2]; // 예: npm run links -- mdpi.com
const urls = [...new Set(fs.readdirSync(DIR).filter(f => f.endsWith('.js'))
  .flatMap(f => fs.readFileSync(path.join(DIR, f), 'utf8').match(/https?:\/\/[^'"\s]+/g) || []))]
  .filter(u => !only || new URL(u).hostname.endsWith(only));

const byHost = Map.groupBy(urls, u => new URL(u).hostname);
const dead = [], unsure = [];
let ok = 0;
await Promise.all([...byHost.values()].map(async list => {
  for (const url of list) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (link checker)' }, signal: AbortSignal.timeout(30000) });
      await res.body?.cancel();
      if (res.ok) ok++;
      else if ([404, 410].includes(res.status)) dead.push(`${res.status} ${url}`);
      else unsure.push(`${res.status} ${url}`);
    } catch (e) { unsure.push(`${e.cause?.code || e.name} ${url}`); }
    await new Promise(r => setTimeout(r, 1000));
  }
}));

console.log(`링크 ${urls.length}개 중 열림 ${ok}개`);
if (unsure.length) console.log(`\n직접 확인 필요 ${unsure.length}개 (접속 차단이나 시간 초과일 수 있음)\n` + unsure.sort().join('\n'));
if (dead.length) console.error(`\n죽은 링크 ${dead.length}개\n` + dead.sort().join('\n'));
process.exit(dead.length ? 1 : 0);

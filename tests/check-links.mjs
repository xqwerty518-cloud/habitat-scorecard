// 출처 링크 점검: js/data의 모든 링크를 열어 보고 안 열리는 주소를 종류별로 보여 준다. 인터넷이 필요해 npm test에는 넣지 않는다.
// 상태 코드가 200이어도 "접근 권한이 없습니다" 같은 경고 화면이면 실패다. 로봇 확인에 막힌 링크는 지우지 말고 사람이 브라우저로 연다.
// 같은 사이트에는 1초에 한 번만 요청한다. 실행: npm run links, 사이트 하나만: npm run links -- mdpi.com
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BOT = /just a moment|prove that you are human|자동등록방지|are you a robot|not a robot|로봇이 아닙니다|verify(ing)? (that )?you are (a )?human|checking your browser|enable javascript and cookies|unusual traffic|request unsuccessful\. incapsula|security verification/i;
const DENIED = /(접근|열람|조회|사용|이용)\s*권한이\s*(없|필요)|권한이 없습니다|접근이 (거부|제한|차단)|잘못된 (접근|경로)|비정상적인 접근|존재하지 않는 (페이지|게시물|글|자료)|(페이지|게시물|자료)를 찾을 수 없|삭제된 (게시물|글|페이지)|you do not have permission|permission denied|access (is )?denied|page (was |could )?not (be )?found|doi not found/i;

// 응답 하나를 'ok' | '404' | '403' | '권한 경고' | '직접 확인' | '그 밖의 오류' 로 나눈다
export function classify(status, body = '') {
  const visible = body.replace(/<!--[\s\S]*?-->|<(script|style|noscript)\b[\s\S]*?<\/\1>|<[^>]+>/gi, ' ').replace(/&nbsp;|\s+/g, ' ').trim();
  // 본문이 거의 없으면 알림창만 띄우는 화면일 수 있어 스크립트까지 본다. 본문이 길면 논문 속 문장을 경고로 오해하지 않게 앞부분만 본다
  const text = visible.length < 600 ? body : visible.slice(0, 600);
  if (BOT.test(text) || (status !== 200 && BOT.test(body))) return '직접 확인';
  if ([404, 410].includes(status)) return '404';
  if ([401, 403].includes(status)) return '403';
  if (status === 429) return '직접 확인';
  if (status < 200 || status >= 300) return '그 밖의 오류';
  return DENIED.test(text) || /alert\(\s*['"][^'"]*(권한|접근|존재하지)/.test(body.slice(0, 20000)) && visible.length < 600 ? '권한 경고' : 'ok';
}

async function open(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (link checker)' }, signal: AbortSignal.timeout(30000) });
    const isText = /text|html|xml/.test(res.headers.get('content-type') || 'text');
    const body = isText ? await res.text() : (await res.body?.cancel(), '');
    return { kind: classify(res.status, body), note: res.status };
  } catch (e) {
    const code = e.cause?.code || e.cause?.message || e.name;
    return { kind: /Timeout|TIMEDOUT/i.test(code) ? '시간 초과' : '그 밖의 오류', note: code };
  }
}

async function main() {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js/data');
  const only = process.argv[2];
  const urls = [...new Set(fs.readdirSync(dir).filter(f => f.endsWith('.js'))
    .flatMap(f => fs.readFileSync(path.join(dir, f), 'utf8').match(/https?:\/\/[^'"\s]+/g) || []))]
    .filter(u => !only || new URL(u).hostname.endsWith(only));
  const found = {};
  // doi.org은 여러 출판사로 넘겨 주는 주소라 네 줄로 나눠 연다. 나머지는 사이트마다 한 줄
  const lanes = Map.groupBy(urls, (u, i) => new URL(u).hostname + (u.includes('//doi.org/') ? i % 4 : ''));
  let done = 0;
  await Promise.all([...lanes.values()].map(async list => {
    for (const url of list) {
      let r = await open(url);
      // 한 번 끊긴 것은 잠깐의 문제일 수 있어 한 번 더 연다. 503은 연속 요청을 막는 경우가 많아 더 쉬었다 연다
      if (['시간 초과', '그 밖의 오류'].includes(r.kind)) { await new Promise(f => setTimeout(f, r.note === 503 ? 12000 : 3000)); r = await open(url); }
      (found[r.kind] ||= []).push(`${r.note} ${url}`);
      console.error(`${++done}/${urls.length} ${r.kind} ${r.note} ${url}`);
      await new Promise(f => setTimeout(f, 1000));
    }
  }));
  console.log(`링크 ${urls.length}개 중 열림 ${found.ok?.length || 0}개`);
  const show = (kind, title) => { if (found[kind]) console.log(`\n${title} ${found[kind].length}개\n` + found[kind].sort().join('\n')); };
  show('404', '없는 페이지(404)');
  show('권한 경고', '열리지만 권한 경고나 없는 자료 안내가 뜸');
  show('403', '접근 거부(403)');
  show('시간 초과', '시간 초과');
  show('그 밖의 오류', '그 밖의 오류(접속 실패, 서버 오류)');
  show('직접 확인', '직접 확인: 로봇 확인에 막힘. 지우지 말고 브라우저로 열어 보기');
  // 직접 확인은 실패로 치지 않는다
  process.exit(['404', '권한 경고', '403', '시간 초과', '그 밖의 오류'].some(k => found[k]) ? 1 : 0);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

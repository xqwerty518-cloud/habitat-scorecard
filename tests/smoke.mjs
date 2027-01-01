// 스모크 테스트: 페이지를 헤드리스 브라우저로 열어 모든 모드/서식지를 한 번씩 돌려보고
// 자바스크립트 오류가 없는지, 카드/목록 개수가 맞는지 확인합니다.
// 실행: npm test   (처음 한 번은 npx playwright install chromium 필요)
// 스크린샷은 tests/screenshots/ 에 저장됩니다 (git에는 올라가지 않음).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'tests', 'screenshots');
// 네트워크가 막힌 환경용: 로컬에 받아둔 three.min.js / jspdf.umd.min.js 경로
const OFFLINE = process.env.OFFLINE_LIBS;

fs.mkdirSync(SHOTS, { recursive: true });

// 실제 배포와 같은 보안 헤더(CSP)를 붙여서 시험한다
const HEADERS = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers[0].headers.map(h => [h.key, h.value]));
// 언어 설정이 없는 서버에서는 한글 파일 이름이 'download'로 바뀌므로 UTF-8로 맞춘다
const browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const fail = [];
const check = (cond, msg) => { if (!cond) fail.push(msg); };

// 묶음마다 독립된 페이지를 쓴다. 상태가 섞이지 않아 동시에 돌릴 수 있다.
async function openPage(viewport = { width: 1300, height: 900 }) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await routeLocal(page);
  await page.goto('http://local/index.html');
  await page.waitForFunction(() => document.querySelectorAll('#cards > .card').length > 0);
  return page;
}
async function routeLocal(page) {
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('http://local/')) {
    const rel = decodeURIComponent(url.slice('http://local/'.length).split('#')[0].split('?')[0]) || 'index.html';
    const file = path.join(ROOT, rel);
      return fs.existsSync(file) ? route.fulfill({ path: file, ...(rel.endsWith('.html') && { headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } }) }) : route.fulfill({ status: 404 });
    }
    if (OFFLINE && url.includes('three.min.js')) return route.fulfill({ path: path.join(OFFLINE, 'three.min.js'), contentType: 'text/javascript' });
    if (OFFLINE && url.includes('jspdf')) return route.fulfill({ path: path.join(OFFLINE, 'jspdf.umd.min.js'), contentType: 'text/javascript' });
    if (OFFLINE) return route.abort();
    return route.continue();
  });
}
// 트윈 시간을 직접 진행시킨다. 소프트웨어 렌더링 속도와 상관없이 결과가 같고, 그리기는 마지막에 한 번만 한다.
const step = (page, seconds) => page.evaluate(sec => {
  const raf = window.requestAnimationFrame, r = twin.renderer, draw = r.render;
  stopTwin();
  window.requestAnimationFrame = () => 0;
  r.render = () => {};
  let now = performance.now();
  twin.last = now;
  for (let i = 0; i < sec * 20; i++) animateTwinFrame(now += 50);
  r.render = draw;
  animateTwinFrame(now += 1);
  window.requestAnimationFrame = raf;
}, seconds);
const setSliders = (page, v) => page.evaluate(v => {
  for (const k in v) { const e = document.getElementById(k); e.value = v[k]; e.dispatchEvent(new Event('input')); }
}, v);
// 캔버스만 찍는다. 그린 직후가 아니면 WebGL 버퍼가 비어 있으므로 다시 그리고 바로 읽는다.
async function shotTwin(page, name) {
  const url = await page.evaluate(() => { twin.renderer.render(twin.scene, twin.camera); return twin.renderer.domElement.toDataURL('image/png'); });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(url.split(',')[1], 'base64'));
}

const first = await openPage();
const landExpected = await first.evaluate(() => LAND_SPECIES.length);
const freshExpected = await first.evaluate(() => FRESH_SPECIES.length);
const marineExpected = await first.evaluate(() => MARINE_SPECIES.length);
const fullCount = await first.evaluate(() => FULL_SPECIES_LIST.length);

// '자세히 보기'를 펼쳐도 다른 카드는 길어지지 않는다
const grown = await first.evaluate(() => {
  const cards = [...document.querySelectorAll('#cards > .card')], size = () => cards.map(c => c.offsetHeight), before = size(), more = cards[0].querySelector('.card-more');
  more.open = true;
  const after = size();
  more.open = false;
  return [after[0] > before[0], after.slice(1).filter((h, i) => h > before[i + 1]).length].join();
});
check(grown === 'true,0', `'자세히 보기'를 펼치면 옆 카드도 길어짐: ${grown}`);
// 의견 링크 두 곳: 새 탭으로 열고 입력값이나 주소를 붙이지 않는다
const feedback = await first.$$eval('.feedback-note a, .site-footer a[target]', e => e.map(a => [a.href.split('/viewform')[1], a.target, a.rel].join('|')));
check(feedback.length === 2 && feedback.every(v => v === '|_blank|noopener noreferrer'), `의견 보내기 링크가 잘못됨: ${feedback.join(', ')}`);
check(await first.$$eval('#cards > .card', e => e.length) === landExpected, `육상 카드 수가 ${landExpected}개가 아님`);

// 계산 가능한 종의 이름이 전체 목록과 정확히 일치해야 "적합도 보기" 링크가 생김
const unmatched = await first.evaluate(() => {
  const names = new Set(FULL_SPECIES_LIST.map(r => r.n));
  // 해양수산부 해양보호생물은 환경부 멸종위기 목록에 없는 게 정상
  return ALL_SPECIES
    .filter(sp => !names.has(sp.name) && !sp.status.includes('해양수산부'))
    .map(sp => sp.name);
});
check(unmatched.length === 0, `전체 종 목록에 없는 이름: ${unmatched.join(', ')}`);
const ids = await first.evaluate(() => ALL_SPECIES.map(sp => sp.id));
check(new Set(ids).size === ids.length, '종 id가 중복됨');
// 먹이원: 계산 가능한 종과 전체 목록이 모두 자료와 짝이 맞아야 함
const noPrey = await first.evaluate(() => [...ALL_SPECIES, ...FULL_SPECIES_LIST].map(r => r.name || r.n).filter(n => !PREY_BY_NAME[n] || (PREY_BY_NAME[n].level && !PREY_GUILDS[PREY_BY_NAME[n].guild])));
check(noPrey.length === 0, `먹이원 자료가 없는 종: ${noPrey.join(', ')}`);

// 화면의 종 수 표기가 실제 데이터와 맞는지
const total = landExpected + freshExpected + marineExpected;
const pageText = await first.evaluate(() => document.body.textContent);
const listed = await first.evaluate(() => FULL_SPECIES_LIST.filter(r => ALL_SPECIES.some(s => s.name === r.n)).length);
for (const phrase of [`해양보호생물 ${total}종`, `육상·습지 ${landExpected}종, 담수 ${freshExpected}종, 해양 ${marineExpected}종`, `이 중 ${listed}종만`, `이 중 ${listed}종은 적합도 계산 가능`]) {
  check(pageText.includes(phrase), `화면의 종 수 표기가 데이터와 다름 (기대: "${phrase}")`);
}
// 모든 종에 과·속과 3D 모양이 있고, 공통 변수가 적은 두 종도 공존 분석이 되는지
const gaps = await first.evaluate(() => {
  const out = [], fallback = buildCreature('없는종').bodies[0].geometry.attributes.position.count;
  ALL_SPECIES.forEach(s => { if (!TAXONOMY[s.id]) out.push(s.name + ' 분류 없음'); const b = buildCreature(s.id).bodies; if (b.length === 1 && b[0].geometry.attributes.position.count === fallback) out.push(s.name + ' 3D 모양 없음'); });
  return out;
});
check(gaps.length === 0, gaps.join(', '));
await first.close();

async function testModes(habitat) {
  const page = await openPage();
  await page.click('#tab-' + habitat);
  for (const mode of ['calc', 'compare', 'coexist', 'twin', 'directory']) {
    await page.click('#mode-' + mode);
    await page.waitForTimeout(mode === 'twin' ? 700 : 250);
    await page.screenshot({ path: path.join(SHOTS, `${habitat}-${mode}.png`) });
  }
  const n = { land: landExpected, fresh: freshExpected, marine: marineExpected }[habitat];
  check(await page.$$eval('#cards > .card', e => e.length) === n, `${habitat} 카드 수가 ${n}개가 아님`);
  if (habitat === 'marine') {
    check(await page.$$eval('#view-directory tr', e => e.length) === fullCount + 1, `전체 종 목록 행 수가 ${fullCount}종이 아님`);

    // 이벤트 위임 버튼: 전체 종 목록 "적합도 보기", 디지털 트윈 분류 칩
    await page.click('#mode-directory');
    await page.selectOption('#dir-guild', '어류·양서류');
    check(await page.evaluate(() => { const n = document.querySelectorAll('#dir-tbody tr').length; return n > 0 && n === FULL_SPECIES_LIST.filter(r => PREY_BY_NAME[r.n].guild === '어류·양서류').length; }), '먹이 유형 필터 결과가 틀림');
    await page.click('#dir-tbody .dir-prey summary');
    await page.waitForTimeout(100);
    await page.$eval('#dir-search', e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.screenshot({ path: path.join(SHOTS, 'directory-prey.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.$eval('#dir-search', e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.screenshot({ path: path.join(SHOTS, 'mobile-directory-prey.png') });
    const phoneSize = page.viewportSize();
    for (const width of [360, phoneSize.width]) {
      await page.selectOption('#dir-guild', width === 360 ? 'all' : '어류·양서류');
      await page.setViewportSize({ width, height: phoneSize.height });
      check(await page.evaluate(() => { const w = document.querySelector('.directory-table-wrap'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && w.scrollWidth <= w.clientWidth + 1; }), '모바일 폭 종 목록에서 가로 스크롤이 생김');
    }
    await page.setViewportSize({ width: 1300, height: 900 });
    await page.selectOption('#dir-guild', 'all');
    // 계산 가능한 종만 보기, 패널 접기, 탭 자리 유지
    const dir = await page.evaluate(() => {
      const rows = () => document.querySelectorAll('#dir-tbody tr').length, hidden = () => getComputedStyle(document.querySelector('.panel')).display === 'none';
      const all = rows(); toggleModeledOnly();
      const only = rows(), links = document.querySelectorAll('#dir-tbody .dir-link').length; toggleModeledOnly();
      const wide = hidden(), top = () => document.querySelector('.mode-tabs').getBoundingClientRect().top;
      switchMode('calc'); document.querySelector('.mode-tabs').scrollIntoView({ block: 'center', behavior: 'instant' });
      const before = top(); switchMode('directory'); const shift = Math.abs(top() - before); switchMode('calc'); const back = hidden(); switchMode('directory');
      return { ok: only === links && only === MODELED_COUNT && rows() === all, wide, back, shift: Math.round(shift) };
    });
    check(dir.ok && dir.wide && !dir.back && dir.shift <= 2, `종 목록 보기 방식이 다름: ${JSON.stringify(dir)}`);
    await page.click('#dir-tbody .dir-link');
    await page.waitForTimeout(300);
    check(await page.$eval('#mode-calc', el => el.classList.contains('active')), '"적합도 보기" 클릭 후 계산기로 이동하지 않음');
    await page.click('#mode-twin');
    await page.waitForTimeout(500);
    await page.click('#twin-filters .twin-chip');
    check(!(await page.$eval('#twin-filters .twin-chip', el => el.classList.contains('active'))), '트윈 분류 칩 클릭이 동작하지 않음');
    await page.click('#twin-filters .twin-chip');
  }
  await page.close();
}

// 트윈 동작: 보이는 종이 움직이고, '동작 줄이기'에서는 멈춰야 함
const pose = page => page.evaluate(() => Object.entries(twin.creatures).filter(([, c]) => c.group.visible).map(([id, c]) => {
  const v = [c.group.position.x, c.group.position.z, c.group.rotation.y, c.root.scale.y];
  c.root.traverse(o => { if (!o.isMesh) v.push(o.rotation.x, o.rotation.y, o.rotation.z); });
  return { id, v, ok: v.every(Number.isFinite) };
}));
const changed = (a, b) => a.filter((p, i) => p.v.some((n, k) => Math.abs(n - b[i].v[k]) > 1e-4)).map(p => p.id);
const MAX = {
  land: { water: 10, elev: 10, veg: 10, dist: 10, food: 10 },
  fresh: { fdepth: 120, flow: 90, bed: 9, plant: 8, fdist: 10 },
  marine: { mdist: 10, mfood: 10, turb: 2 },
};
async function testTwin(habitat) {
  const page = await openPage();
  await page.click('#tab-' + habitat);
  await page.click('#mode-twin');
  await step(page, 1.5);
  const p1 = await pose(page);
  await step(page, 3);
  const p2 = await pose(page);
  check(p1.length > 0 && p2.every(p => p.ok), `트윈(${habitat}) 자세 값이 비정상`);
  check(changed(p1, p2).length === p1.length, `트윈(${habitat})에서 움직이지 않는 종이 있음: 움직인 종 ${changed(p1, p2)}`);
  await shotTwin(page, `${habitat}-twin-default.png`);

  await setSliders(page, MAX[habitat]);
  await step(page, 4);
  // 40초 동안 돌아다녀도 서로 겹치거나 집·나무·연못에 들어가지 않고, 충분히 움직여야 함
  const { walked, bad } = await page.evaluate(() => {
    const walked = {}, bad = new Set(), raf = window.requestAnimationFrame, rd = twin.renderer, draw = rd.render;
    stopTwin();
    window.requestAnimationFrame = () => 0;
    rd.render = () => {}; // 그리지 않고 움직임만 계산
    let now = performance.now();
    for (let i = 0; i < 40 * 20; i++) {
      animateTwinFrame(now += 50);
      if (i % 10) continue;
      const list = Object.values(twin.creatures).filter(c => c.group.visible);
      list.forEach((c, i) => {
        const p = c.group.position, rad = twinSize(c) * 0.6;
        if (!Number.isFinite(p.x + p.y + p.z)) bad.add(c.id + ' 위치 비정상');
        list.slice(i + 1).forEach(q => { if (twinLayer(q) === twinLayer(c) && Math.hypot(q.group.position.x - p.x, q.group.position.z - p.z) < rad + twinSize(q) * 0.6) bad.add(c.id + '-' + q.id); });
        if (c.motion.speed && twinHitsObstacles(c)) {
          if (twin.obstacles.some(o => Math.hypot(o.x - p.x, o.z - p.z) < o.r)) bad.add(c.id + ' 시설물과 겹침');
          if (twinEnv.habitat === 'land' && !twinWading(c) && Math.hypot(p.x, p.z) < twinEnv.pond) bad.add(c.id + ' 연못에 들어감');
        }
        const w = walked[c.id] || (walked[c.id] = { d: 0, sp: c.motion.speed, x: p.x, z: p.z });
        w.d += Math.hypot(p.x - w.x, p.z - w.z); w.x = p.x; w.z = p.z;
      });
    }
    rd.render = draw;
    animateTwinFrame(now += 1);
    window.requestAnimationFrame = raf;
    return { walked, bad: [...bad] };
  });
  check(bad.length === 0, `트윈(${habitat}) 돌아다니다 겹침: ${bad.join(', ')}`);
  const idle = Object.entries(walked).filter(([, w]) => w.sp && w.d < 0.4).map(([id, w]) => `${id} ${w.d.toFixed(2)}`);
  check(idle.length === 0, `트윈(${habitat}) 40초 동안 거의 안 움직인 종: ${idle.join(', ')}`);
  await shotTwin(page, `${habitat}-twin-max.png`);
  // 부품을 합치지 않으면 휴대폰에서 버벅인다
  const calls = await page.evaluate(() => { const lv = twin.level; setTwinQuality(0); twin.renderer.render(twin.scene, twin.camera); const n = twin.renderer.info.render.calls; setTwinQuality(lv); return n; });
  check(calls > 0 && calls <= 500, `트윈(${habitat}) 그리기 호출이 너무 많음: ${calls}`);
  if (habitat === 'land') {
    // 고도·물을 최대로 올려도 물이 땅을 뚫거나 생물·집·나무가 물에 잠기지 않아야 함
    const clash = await page.evaluate(() => {
      const bad = [];
      for (let a = 0; a < 6.28; a += 0.1) for (let r = 0; r < 11; r += 0.25) {
        const h = twinGroundHeight(Math.cos(a) * r, Math.sin(a) * r);
        if (r < twinEnv.pond * 0.8 && h > twinEnv.waterY) bad.push('연못 안 땅이 수면 위');
        if (r > twinEnv.pond && h < twinEnv.waterY) bad.push('연못 밖 땅이 수면 아래');
      }
      const solid = twin.scenery.pools.filter(p => p.habitat === 'land' && ['dist', 'veg', 'food'].includes(p.key)).flatMap(p => p.items);
      if (!solid.every(o => o.visible)) bad.push('최댓값인데 보이지 않는 시설물·나무·먹이');
      solid.forEach(o => { if (Math.hypot(o.position.x, o.position.z) < twinEnv.pond) bad.push('시설물이 물에 잠김'); });
      LAND_SPECIES.forEach(sp => { const s = twinLandPlace(sp.id, twinEnv.pond); solid.forEach(o => { if (!(sp.id === 'squirrel' && o === twin.scenery.perchTree) && Math.hypot(o.position.x - s.x, o.position.z - s.z) < 1.1) bad.push(sp.name + ' 자리와 시설물이 겹침'); }); });
      return [...new Set(bad)];
    });
    check(clash.length === 0, '트윈 겹침: ' + clash.join(', '));
    // 여우가 나무와 집 사이 틈에 끼어도 몇 초 안에 돌아 나와야 함 (전에는 40초 넘게 멈춰 있던 자리)
    const wedged = await page.evaluate(() => {
      const raf = window.requestAnimationFrame, rd = twin.renderer, draw = rd.render, c = twin.creatures.fox, st = c.state;
      stopTwin();
      window.requestAnimationFrame = () => 0;
      rd.render = () => {};
      let now = performance.now(), fail = 0;
      for (let n = 0; n < 10; n++) {
        Object.assign(st, { ox: -0.241, oz: -1.978, moving: false, timer: 0, act: null, stuck: 0, stride: 0 });
        let far = 0;
        for (let i = 0; i < 12 * 20; i++) { animateTwinFrame(now += 50); far = Math.max(far, Math.hypot(st.ox + 0.241, st.oz + 1.978)); }
        if (far < 0.4) fail++;
      }
      rd.render = draw;
      animateTwinFrame(now += 1);
      window.requestAnimationFrame = raf;
      return fail;
    });
    check(wedged === 0, `트윈 여우가 틈에서 못 나옴: 10번 중 ${wedged}번`);
  }

  // 목록에서 이름을 누르면 카메라가 따라가고, 카드를 닫으면 전체 보기로 돌아옴
  const id = { land: 'bear', fresh: 'lenok', marine: 'dolphin' }[habitat];
  await page.click(`.twin-legend-item[data-id="${id}"]`);
  await step(page, 1);
  await shotTwin(page, `${habitat}-twin-act.png`);
  await step(page, 3);
  await shotTwin(page, `${habitat}-twin-follow.png`);
  check(await page.evaluate(id => twin.follow === id && twin.camera.position.distanceTo(twin.creatures[id].group.position) < 7, id), `트윈(${habitat}) 카메라가 따라가지 않음`);
  await page.click('.twin-info-close');
  await step(page, 3);
  check(await page.evaluate(() => !twin.follow && twin.camera.position.length() > 10), `트윈(${habitat}) 전체 보기로 돌아오지 않음`);

  // 모든 종의 카드가 계산기 카드와 같은 점수·신뢰도·개선 문구를 보여주는지
  const cardDiff = await page.evaluate(() => {
    const text = id => document.getElementById(id).textContent, bad = [];
    render();
    activeSpecies().forEach(sp => {
      document.querySelector(`.twin-legend-item[data-id="${sp.id}"]`).click();
      const c = cardRefs[sp.id].el, conf = confidence(sp), rec = (c.querySelector('.recommend') || { textContent: '' }).textContent;
      const r = scoreSpecies(sp, readInputs());
      if (text('twin-info-reason') !== refReason(sp) || !!refReason(sp) !== isRef(sp) || (c.querySelector('.card-why') || { textContent: '' }).textContent !== refReason(sp)) bad.push(sp.name + ' 낮은 까닭');
      if (noBasis(sp)) {
        if (text('twin-info-num') || text('twin-info-verdict') !== '근거 부족' || text('twin-info-rec')) bad.push(sp.name + ' 근거 부족인데 점수가 보임');
        return;
      }
      if (text('twin-info-name') !== sp.name || Number(text('twin-info-num')) !== r.total) bad.push(sp.name + ' 점수');
      if (text('twin-info-conf') !== `신뢰도 ${conf.level}${sp.lack ? ' · 근거 부족' : ''} · 근거 ${conf.backed}/${conf.used}` || !c.querySelector('.card-conf').textContent.includes('신뢰도 ' + conf.level)) bad.push(sp.name + ' 신뢰도');
      if (text('twin-info-rec') !== (recommend(sp, readInputs(), r.perFactor, r.total, r.limitedBy) || '') || document.getElementById('twin-info-rec').hidden !== !text('twin-info-rec')) bad.push(sp.name + ' 개선 문구 ' + rec);
    });
    hideTwinInfo();
    return bad;
  });
  // 모든 종을 차례로 골라도 카메라가 따라가고 카드가 동물을 가리지 않는지
  const hidden = await page.evaluate(() => {
    const bad = [], raf = window.requestAnimationFrame, rd = twin.renderer, draw = rd.render;
    stopTwin();
    window.requestAnimationFrame = () => 0;
    rd.render = () => {};
    let now = performance.now();
    activeSpecies().forEach(sp => {
      const c = twin.creatures[sp.id];
      if (!c.group.visible) return;
      focusTwinSpecies(sp.id);
      for (let i = 0; i < 60; i++) animateTwinFrame(now += 50);
      twin.camera.updateMatrixWorld();
      const v = c.group.position.clone().project(twin.camera), r = document.getElementById('twin-canvas').getBoundingClientRect(), k = document.getElementById('twin-info').getBoundingClientRect();
      const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
      if (Math.abs(v.x) > 0.8 || Math.abs(v.y) > 0.8 || (x < k.right + 40 && x > k.left && y > k.top - 20)) bad.push(`${sp.name} ${v.x.toFixed(2)},${v.y.toFixed(2)}`);
    });
    rd.render = draw;
    window.requestAnimationFrame = raf;
    hideTwinInfo();
    animateTwinFrame(now);
    return bad;
  });
  check(hidden.length === 0, `트윈(${habitat}) 고른 동물이 화면 밖이거나 카드에 가림: ${hidden.join(', ')}`);
  check(cardDiff.length === 0, `트윈(${habitat}) 카드가 계산기와 다름: ${cardDiff.join(', ')}`);

  // 고른 동물과 카메라 사이의 나무·덤불·집·바위는 투명해지고, 전체 보기로 돌아오면 되돌아온다
  const blocked = await page.evaluate(() => {
    const bad = [], raf = window.requestAnimationFrame, rd = twin.renderer, draw = rd.render, ray = new THREE.Raycaster();
    stopTwin();
    window.requestAnimationFrame = () => 0;
    rd.render = () => {};
    let now = performance.now();
    activeSpecies().forEach(sp => {
      const c = twin.creatures[sp.id];
      if (!c.group.visible) return;
      focusTwinSpecies(sp.id);
      for (let i = 0; i < 80; i++) animateTwinFrame(now += 50);
      twin.scene.updateMatrixWorld(true);
      const from = twin.camera.position, to = c.group.position.clone();
      to.y += 0.25 * c.group.scale.x;
      ray.set(from, to.clone().sub(from).normalize());
      ray.far = from.distanceTo(to) - 0.3 * c.group.scale.x;
      const items = twin.scenery.pools.filter(p => p.habitat === currentHabitat && p.place).flatMap(p => p.items).filter(o => o.visible && !(c.perched && o === twin.scenery.perchTree) && !(c.id === 'seal' && o === twin.scenery.sealRock));
      const hit = ray.intersectObjects(items, true).find(h => !h.object.material.transparent || h.object.material.opacity > 0.4);
      if (hit) bad.push(sp.name);
    });
    hideTwinInfo();
    for (let i = 0; i < 60; i++) animateTwinFrame(now += 50);
    if (twin.fading) bad.push('물체가 되돌아오지 않음');
    rd.render = draw;
    window.requestAnimationFrame = raf;
    animateTwinFrame(now);
    return bad;
  });
  check(blocked.length === 0, `트윈(${habitat}) 물체가 고른 동물을 가림: ${blocked.join(', ')}`);
  // 그림자를 끄는 화질에서만 가짜 그림자가 보이고, 화면 테마를 바꾸면 하늘과 빛도 바뀐다
  const atmos = await page.evaluate(() => {
    const lv = twin.level, out = TWIN_QUALITY.map((q, i) => { setTwinQuality(i); updateTwinBlobs(); return twin.blobs.visible === !q.shadow && (q.shadow > 0 || twin.blobs.count > 0); });
    setTwinQuality(lv);
    return out.every(Boolean);
  });
  check(atmos, `트윈(${habitat}) 화질 단계와 가짜 그림자가 맞지 않음`);
  const skyTop = () => page.evaluate(() => twin.sky.material.uniforms.uTop.value.getHex());
  const day = await skyTop();
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await step(page, 3);
  check(day !== await skyTop(), `트윈(${habitat}) 어두운 화면에서 하늘이 바뀌지 않음`);
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await step(page, 6); // 쉬는 자세로 가는 보간이 끝날 때까지
  const s1 = await pose(page);
  await step(page, 1);
  check(changed(s1, await pose(page)).length === 0, `'동작 줄이기'인데 트윈(${habitat}) 생물이 움직임`);
  // 기기가 '동작 줄이기'여도 화면의 버튼으로 켤 수 있어야 함
  if (habitat === 'land') await page.screenshot({ path: path.join(SHOTS, 'twin-motion-off.png') });
  await page.click('#twin-motion button');
  await step(page, 3);
  const on = await pose(page);
  check(changed(s1, on).length === on.length, `트윈(${habitat}) '움직임 켜기'를 눌러도 움직이지 않음`);
  await page.click('#twin-motion button');
  await step(page, 6);
  const off = await pose(page), wave = () => page.evaluate(() => [twin.waterMesh.material.uniforms.uTime.value, twin.waterMesh.material.uniforms.uDrift.value, twin.clouds.rotation.y, twinDecorTime.value].join()), still = await wave();
  await step(page, 1);
  check(still === await wave(), `트윈(${habitat}) '움직임 멈추기'를 눌러도 물결·구름·풀이 움직임`);
  check(changed(off, await pose(page)).length === 0, `트윈(${habitat}) '움직임 멈추기'를 눌러도 움직임`);
  await page.close();
}

// 종 카드: 값이 바뀌면 바로 갱신, 개선할 것이 없으면 문구 숨김, 키보드로 열고 닫기, 자세히 보기
async function testTwinCard() {
  const page = await openPage();
  await page.click('#mode-twin');
  await step(page, 1);
  await page.focus('.twin-legend-item[data-id="otter"]');
  await page.keyboard.press('Enter');
  const card = () => page.evaluate(() => ['num', 'conf', 'rec'].map(k => document.getElementById('twin-info-' + k).textContent));
  check((await card()).join('|') === '52|신뢰도 보통 · 근거 3/7|수원을 높이면 52점에서 77점까지 오를 수 있어요', `수달 카드가 다름: ${await card()}`);
  await setSliders(page, { water: await page.evaluate(() => idealOf(ALL_SPECIES.find(s => s.id === 'otter').factors.water)) });
  check((await card())[0] === '77', `값을 바꿔도 카드가 갱신되지 않음: ${await card()}`);
  await page.evaluate(() => { const sp = ALL_SPECIES.find(s => s.id === 'otter'); Object.keys(sp.factors).forEach(k => { document.getElementById(k).value = idealOf(sp.factors[k]); }); render(); });
  check((await card())[0] === '100' && !(await page.isVisible('#twin-info-rec')), `더 올릴 조건이 없는데 개선 문구가 보임: ${await card()}`);
  await page.keyboard.press('Escape');
  check(!(await page.isVisible('#twin-info')) && await page.evaluate(() => document.activeElement.dataset.id === 'otter'), 'Esc로 카드가 닫히지 않거나 초점이 돌아오지 않음');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => cardRefs.otter.el.querySelector('.card-more').open, null, { timeout: 5000 }).catch(() => {});
  check(await page.evaluate(() => currentMode === 'calc' && cardRefs.otter.el.querySelector('.card-more').open), "'자세히 보기'가 계산기 카드를 펼치지 않음");
  // 휴대폰에서는 카드가 장면 아래에 있어야 함
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#mode-twin');
  await step(page, 1);
  await page.click('.twin-legend-item[data-id="otter"]');
  check(await page.evaluate(() => document.getElementById('twin-info').getBoundingClientRect().top >= document.querySelector('.twin-canvas-holder').getBoundingClientRect().bottom && document.documentElement.scrollWidth <= 390), '휴대폰에서 카드가 장면을 가리거나 가로로 넘침');
  await page.close();
}

// 배치: 수원·식생이 0, 5, 10일 때 모든 종이 자기 자리에 있고, 움직여도 벗어나거나 겹치지 않는지
async function testPlaces() {
  const page = await openPage();
  check(await page.evaluate(() => ALL_SPECIES.every(sp => TWIN_PLACES[sp.id]) && Object.keys(TWIN_PLACES).every(id => ALL_SPECIES.some(sp => sp.id === id))), 'TWIN_PLACES에 빠졌거나 남는 종이 있음');
  await page.click('#mode-twin');
  await step(page, 1);
  for (const water of [0, 5, 10]) for (const veg of [0, 5, 10]) {
    await setSliders(page, { water, veg });
    const bad = await page.evaluate(([water, veg]) => {
      const bad = new Set(), raf = window.requestAnimationFrame, rd = twin.renderer, draw = rd.render;
      stopTwin();
      window.requestAnimationFrame = () => 0;
      rd.render = () => {};
      const all = Object.values(twin.creatures);
      all.forEach(c => { c.group.visible = true; }); // 점수가 낮아 숨은 종도 함께 본다
      let now = performance.now();
      for (let i = 0; i < 20 * 16; i++) {
        animateTwinFrame(now += 50);
        if (i < 60 || i % 8) continue; // 물·나무가 자리 잡는 3초는 뺀다
        all.forEach((c, k) => {
          const p = c.group.position, at = TWIN_PLACES[c.id].at, d = Math.hypot(p.x, p.z), gap = p.y - twinGroundHeight(p.x, p.z);
          const home = Math.hypot(p.x - c.group.userData.baseX, p.z - c.group.userData.baseZ);
          if (at === 'shore' && d > Math.max(twinEnv.pond, 1.15) + 1.9) bad.add(c.id + ' 물가에서 멀어짐');
          if (at === 'shallow' && water >= 5 && d > twinEnv.pond) bad.add(c.id + ' 얕은 물 밖에 있음');
          if (at === 'slope' && Math.hypot(p.x - TWIN_CRAG.x, p.z - TWIN_CRAG.z) > 3.1) bad.add(c.id + ' 비탈에서 벗어남');
          if (home > 3.6) bad.add(c.id + ' 자리에서 멀어짐 ' + home.toFixed(1));
          if (c.id === 'squirrel' ? c.perched !== veg > 0 || (veg > 0 && gap < 0.4) : !c.motion.hover && Math.abs(gap) > 0.2) bad.add(c.id + ' 땅에 묻히거나 떠 있음 ' + gap.toFixed(2));
          all.slice(k + 1).forEach(q => { if (twinLayer(q) === twinLayer(c) && Math.hypot(q.group.position.x - p.x, q.group.position.z - p.z) < (twinSize(c) + twinSize(q)) * 0.6) bad.add(c.id + '-' + q.id + ' 겹침'); });
          twin.obstacles.forEach(o => { if ((o.tall || twinLayer(c) === 'ground') && !c.perched && Math.hypot(o.x - p.x, o.z - p.z) < o.r * (o.tall ? 0.6 : 1)) bad.add(c.id + ' 시설물과 겹침'); });
        });
      }
      rd.render = draw;
      window.requestAnimationFrame = raf;
      return [...bad];
    }, [water, veg]);
    check(bad.length === 0, `배치(수원 ${water}, 식생 ${veg}): ${bad.join(', ')}`);
  }
  await page.close();
}

// 보안: 인라인 코드가 없고, 모든 버튼 동작이 연결돼 있고, 끼워 넣은 스크립트가 실행되지 않으며, PDF가 파일로 저장되는지
async function testSecurity() {
  const page = await browser.newPage();
  const jsErrors = [];
  page.on('pageerror', e => jsErrors.push(e.message));
  await routeLocal(page);
  await page.goto('http://local/index.html');
  await page.waitForSelector('#cards > .card');
  check(await page.evaluate(() => [...document.querySelectorAll('*')].every(e => [...e.attributes].every(a => !/^on/i.test(a.name))) && [...document.scripts].every(s => s.src)), '인라인 스크립트나 onclick이 남아 있음 (CSP가 막음)');
  const dead = await page.evaluate(() => [...document.querySelectorAll('[data-action]')].map(e => e.dataset.action).filter(n => typeof ACTIONS[n] !== 'function'));
  check(dead.length === 0, `연결되지 않은 버튼: ${dead}`);
  await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.hacked = 1'; document.body.append(s); const d = document.createElement('div'); d.innerHTML = '<img src=x onerror="window.hacked = 1">'; document.body.append(d); });
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.hacked === undefined), 'CSP가 끼워 넣은 스크립트를 막지 못함');
  for (const h of ['land', 'fresh', 'marine']) {
    await page.click('#tab-' + h);
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-action="exportReport"]')]);
    const pdf = fs.readFileSync(await file.path());
    check(/^서식지적합도리포트_.+\.pdf$/.test(file.suggestedFilename()) && pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 5000, `${h}: PDF가 저장되지 않음 (${file.suggestedFilename()}, ${pdf.length}바이트)`);
    await file.saveAs(path.join(SHOTS, `report-${h}.pdf`));
  }
  await page.click('[data-action="saveSite"]');
  check(await page.isVisible('[data-action="confirmSiteModal"]'), '지점 저장 창이 열리지 않음');
  await page.click('[data-action="cancelSiteModal"]');
  await page.goto('http://local/404.html');
  check(jsErrors.length === 0, `보안 시험 중 오류: ${jsErrors}`);
  await page.close();
}

async function testTaxonomy() {
  const page = await openPage();
  // 과·속·종 분류: 모든 종에 분류가 있고, 고르면 카드가 줄어들며, 해제하면 돌아와야 함
  check(await page.evaluate(() => ALL_SPECIES.every(sp => TAXONOMY[sp.id])), 'TAXONOMY에 빠진 종이 있음');
  await page.click('#tab-fresh');
  await page.click('#mode-calc');
  const visibleCards = () => page.$$eval('#cards > .card', els => els.filter(e => e.style.display !== 'none').length);
  check(await visibleCards() === freshExpected, '담수 카드 수가 데이터와 다름');
  await page.selectOption('#tax-family', '미꾸리과');
  check(await visibleCards() === await page.evaluate(() => FRESH_SPECIES.filter(s => taxOf(s).family === '미꾸리과').length), '과 분류 결과가 틀림');
  await page.selectOption('#tax-genus', { index: 1 });
  check(await visibleCards() === 1, '속 분류 결과가 틀림');
  await page.click('#tax-reset');
  check(await visibleCards() === freshExpected, '분류 해제 후 카드가 돌아오지 않음');
  await page.click('#tax-group');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'fresh-grouped.png') });
  await page.click('#tax-group');
  await page.close();
}

async function testLinkAndSeason() {
  const page = await openPage();
  // 조작된 공유 링크: 슬라이더 키만 받고, 다른 요소 값은 바꾸지 않아야 함
  const evil = encodeURIComponent(JSON.stringify({ h:'land', m:'calc', v:{ temp:30, 'site-name-input':'<img src=x onerror=alert(1)>', hum:'abc' } }));
  await page.goto('about:blank'); // 해시만 바뀌면 새로 로드되지 않으므로 페이지를 비웠다가 연다
  await page.goto('http://local/index.html#s=' + evil);
  await page.waitForTimeout(500);
  check(await page.$eval('#temp', el => el.value) === '30', '공유 링크의 슬라이더 값이 복원되지 않음');
  check(await page.$eval('#site-name-input', el => el.value) === '', '공유 링크가 슬라이더가 아닌 요소 값을 바꿈');
  check(await page.$eval('#hum', el => el.value) === '65', '공유 링크의 숫자가 아닌 값이 반영됨');
  // 데이터 버전: 예전 링크(버전 없음 또는 다름)에만 안내하고, 지금 만든 링크와 종 소개 페이지 링크에는 안내하지 않는다
  const note = () => page.$eval('#version-note', e => !e.hidden && e.getBoundingClientRect().height > 0);
  const openLink = async state => { await page.goto('about:blank'); await page.goto('http://local/index.html#s=' + encodeURIComponent(JSON.stringify(state))); await page.waitForTimeout(300); };
  check(await note(), '버전이 없는 예전 링크에 안내가 없음');
  const now = await page.evaluate(() => { updateShareHash(); return { state: JSON.parse(decodeURIComponent(location.hash.slice(3))), v: DATA_VERSION, foot: document.querySelector('.footer-version').textContent }; });
  check(now.state.d === now.v && now.foot === '데이터 버전 ' + now.v, `공유 링크나 화면 아래에 데이터 버전이 없음: ${JSON.stringify(now)}`);
  await openLink(now.state); check(!await note(), '지금 버전의 링크에 안내가 보임');
  await openLink({ h: 'land', m: 'calc', sp: 'otter' }); check(!await note(), '종 소개 페이지 링크에 안내가 보임');
  await openLink({ ...now.state, d: '<img src=x>' }); check(await note(), '다른 버전의 링크에 안내가 없음');
  await page.focus('#version-note button'); await page.keyboard.press('Enter');
  check(await page.evaluate(() => document.getElementById('change-log').open && document.activeElement.closest('#change-log') && document.querySelectorAll('#change-log-body li').length === CHANGELOG.reduce((n, e) => n + e.rows.length, 0)), '변경 기록이 열리지 않음');
  await page.evaluate(() => resetAll()); check(!await note(), '기본값으로 되돌려도 안내가 남음');
  await openLink({ h: 'land', m: 'calc', v: { temp: 30 } });

  // 계절 재생: 슬라이더가 보간되며 움직이고, 멈추면 정수 값·step 1로 돌아와야 함
  await page.click('#tab-land');
  await page.click('#mode-calc');
  await page.waitForTimeout(200);
  await page.click('#season-btn');
  await page.waitForTimeout(250);
  const midTween = await page.$eval('#temp', el => ({ v: Number(el.value), live: el.closest('.field').classList.contains('season-live') }));
  check(midTween.live, '계절 재생 중 기온 칸 강조가 없음');
  await page.waitForFunction(() => document.getElementById('season-label').textContent.endsWith('월'), null, { timeout: 5000 }).catch(() => {});
  check((await page.$eval('#season-label', el => el.textContent)).endsWith('월'), '계절 재생 월 표시가 없음');
  await page.screenshot({ path: path.join(SHOTS, 'land-season.png') });
  await page.click('#season-btn');
  const stopped = await page.$eval('#temp', el => ({ v: el.value, step: el.step, live: el.closest('.field').classList.contains('season-live') }));
  check(Number.isInteger(Number(stopped.v)) && stopped.step === '1' && !stopped.live, '계절 재생을 멈춘 뒤 슬라이더가 원래 상태로 돌아오지 않음');
  await page.close();
}

async function testSite() {
  const page = await openPage();
  // 연구 사례: 버튼 4개, 한 번에 한 편, 프리셋은 적힌 값만 바꾸고 나머지는 기본값
  check(await page.$$eval('.case-tab', e => e.map(x => x.dataset.case).join()) === 'goral-seorak,crane-cheorwon,seom,porpoise-south', '연구 사례 버튼이 다름');
  check(await page.isVisible('#case-view') && !(await page.isVisible('#case-seom')), '육상에서 산양 사례가 먼저 열리지 않음');
  let presets = 0;
  for (const c of await page.evaluate(() => CASE_STUDIES)) {
    for (let i = 0; i < c.presets.length; i++, presets++) {
      await page.focus(`.case-tab[data-case="${c.id}"]`);
      await page.keyboard.press('Enter');
      check(await page.$$eval('#case-view .bars', e => e.length) === c.charts.length && await page.isVisible('#case-view .block-note'), `${c.id} 사례가 제대로 그려지지 않음`);
      await page.focus(`#case-view [data-preset="${i}"]`);
      await page.keyboard.press('Enter');
      const wrong = await page.evaluate(([h, set]) => currentHabitat !== h || currentMode !== 'calc' ? ['화면'] : HABITATS[h].keys.filter(k => Number(document.getElementById(k).value) !== (k in set ? set[k] : HABITATS[h].defaults[k])), [c.habitat, c.presets[i].set]);
      check(wrong.length === 0, `${c.id} 프리셋 ${i + 1} 값이 다름: ${wrong}`);
    }
  }
  check(presets === 5, `프리셋 수가 5개가 아님: ${presets}`);
  await page.click('.case-tab[data-case="seom"]');
  check(await page.isVisible('#case-seom') && !(await page.isVisible('#case-view')), '섬강 사례가 열리지 않음');
  // 섬강 조건 불러오기와 실시간 판정
  await page.click('text=섬강 평균 조건으로 계산하기');
  const v = await page.evaluate(() => [currentHabitat, currentMode, fdepth.value, flow.value]);
  check(v.join() === 'fresh,calc,50,15', `섬강 조건이 계산기에 들어가지 않음: ${v}`);
  const verdicts = () => page.$$eval('.seom-verdict', e => e.map(x => x.dataset.state).join());
  check(await verdicts() === 'seen,seen,seen', `섬강 판정이 틀림: ${await verdicts()}`);
  await setSliders(page, { fdepth: 50, flow: 5 });
  check(await verdicts() === 'best,best,best', `섬강 최적 판정이 틀림: ${await verdicts()}`);
  await setSliders(page, { fdepth: 150, flow: 100 });
  check(await verdicts() === 'out,seen,out', `섬강 범위 밖 판정이 틀림: ${await verdicts()}`);
  // 상단 메뉴와 서식지 카드
  await page.click('#site-nav a[data-go-mode=directory]');
  check(await page.isVisible('#view-directory'), '메뉴에서 종 목록이 열리지 않음');
  await page.click('.habitat-card[data-go-habitat=marine]');
  check(await page.evaluate(() => currentHabitat === 'marine' && currentMode === 'calc'), '서식지 카드로 이동하지 않음');
  check(await page.$$eval('main img', e => e.every(i => i.complete && i.naturalWidth > 0 || i.loading === 'lazy')), '이미지가 열리지 않음');
  const dead = await page.$$eval('a[href^="#"]', e => e.map(a => a.getAttribute('href')).filter(h => !document.querySelector(h)));
  check(dead.length === 0, `없는 곳을 가리키는 링크: ${dead}`);
  check(await page.$$eval('[data-count]', e => e.every(x => Number(x.textContent) > 0)), '종 수가 채워지지 않음');
  // 자료 출처: 모든 종이 링크와 함께 나와야 함
  const sources = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#source-list .source-group li')].filter(li => li.querySelector('a[href^="https://"]')).length, all: ALL_SPECIES.length }));
  check(sources.rows === sources.all, `자료 출처에 빠진 종이 있음: ${sources.rows}/${sources.all}`);
  // 근거 수준과 환경변수 기준점
  const scale = await page.evaluate(() => ({
    noLevel: ALL_SPECIES.filter(sp => [sp.src, sp.src.also, sp.src.also?.also, sp.src.also?.also?.also, sp.src.also?.also?.also?.also].some(s => s && !['수치', '방향', '약함'].includes(s.level))).map(sp => sp.name),
    missing: Object.values(HABITATS).flatMap(h => h.keys).filter(k => !SCALE_ANCHORS[k]),
    rows: document.querySelectorAll('#scale-list li').length,
    text: [anchorText('water', 4), anchorText('water', 5), anchorText('elev', 7), anchorText('veg', 3), anchorText('plant', 5), anchorText('bed', 5)].map(a => a.text).join('|'),
  }));
  check(scale.noLevel.length === 0, `근거 수준이 없는 종: ${scale.noLevel}`);
  check(scale.missing.length === 0 && scale.rows === 22, `환경변수 기준점이 빠짐: ${scale.missing} (${scale.rows}개)`);
  check(scale.text === '물까지 300m|물까지 300m ~ 150m 사이|해발 약 500m ~ 약 1,000m 사이|피복률 30%|수초 피도 50%|16~64mm', `기준점 설명이 다름: ${scale.text}`);
  // 온도 상승 표, 한 종에 맞추기, 지점 비교 CSV, 유료 논문 표시
  await page.click('#mode-calc');
  await page.evaluate(() => { document.getElementById('warm-box').open = true; });
  await page.waitForTimeout(100);
  for (const [h, n] of [['land', 0], ['fresh', 6], ['marine', 5]]) {
    await page.click('#tab-' + h);
    const w = await page.evaluate(() => ({ rows: warmRows(readInputs()).length, shown: document.querySelectorAll('.warm-table tbody tr').length, moved: warmRows(readInputs()).filter(r => r.next.some(v => v !== r.now)).length, note: !!document.querySelector('.warm-note')?.textContent, bad: warmRows(readInputs()).filter(r => r.next.some(v => !Number.isInteger(v))).length }));
    check(h === 'land' ? w.rows === 0 : w.rows >= n, `${h} 온도 상승 표의 종 수가 다름: ${w.rows}`);
    check(await page.locator('.outlook li').count() === (h === 'land' ? 5 : 0), `${h} 온난화 전망 수가 다름`);
    check(w.shown === w.moved && w.note && w.bad === 0, `${h} 온도 상승 표 오류`);
  }
  const fit = await page.evaluate(() => {
    const out = [];
    for (const h of Object.keys(HABITATS)) {
      switchHabitat(h);
      const before = JSON.stringify(readInputs());
      activeSpecies().forEach(sp => {
        if (noBasis(sp)) { fitSpecies(sp.id); if (JSON.stringify(readInputs()) !== before) out.push(`${sp.name} 근거 부족인데 맞춤`); return; }
        fitSpecies(sp.id);
        const t = scoreSpecies(sp, readInputs()).total;
        if (t < 90) out.push(`${sp.name} ${t}`);
        undoFit();
        if (JSON.stringify(readInputs()) !== before) out.push(`${sp.name} 되돌리기`);
      });
    }
    switchHabitat('land');
    savedSites.push({ id: 't1', name: '=1+1', habitat: 'land', inputs: readInputs() });
    const csv = compareCsv();
    savedSites.pop();
    return { out, csv: csv.split('\r\n').length, safe: csv.includes('"\'=1+1"'), paid: [...document.querySelectorAll('.src-level')].filter(e => e.textContent === '본문 유료').length };
  });
  check(fit.out.length === 0, `맞추기 점수가 낮거나 되돌리지 못함: ${fit.out}`);
  // 현장 기록지: 환산, 모름, 저장, CSV 왕복, 인쇄, 나쁜 값
  const field = await page.evaluate(async () => {
    const out = {}, hab = currentHabitat, mode = currentMode, sites = savedSites, keepIn = readInputs();
    const val = (k, v) => fieldValue(k, v).value;
    out.rows = Object.values(HABITATS).flatMap(h => h.keys).every(k => FIELD_ROWS[k] && ['출처 기준', '일부 자체 기준', '자체 기준'].includes(FIELD_ROWS[k].basis)) && Object.keys(FIELD_ROWS).length === Object.values(HABITATS).flatMap(h => h.keys).length;
    // 환산표가 사이트 기준점과 같은지: 기준점 글의 거리·고도·수심을 넣으면 그 눈금이 나와야 한다
    out.anchors = ['water', 'elev', 'depth'].every(k => SCALE_ANCHORS[k].anchors.every(a => { const m = a.label.match(/([\d,]+)(km|m)/); if (!m || a.label.includes('미만')) return true; return val(k, { [k]: String(Number(m[1].replace(',', '')) * (m[2] === 'km' ? 1000 : 1)) }) === a.v; }));
    out.dist = val('dist', { dist: '500' }) === 8 && val('dist', { dist: '501' }) === 4 && val('dist', { dist: '5,000' }) === 2 && val('dist', { dist: '20000' }) === 0 && val('dist', { dist: '5000', land: 'farm' }) === 7 && val('dist', { dist: '100', land: 'farm' }) === 8 && val('dist', { land: 'city' }) === 10 && !!fieldValue('dist', { land: 'farm' }).error;
    out.bad = ['-5', 'abc', '1e3', '=1'].every(x => fieldValue('water', { water: x }).error) && !!fieldValue('veg', { veg: '101' }).error && !!fieldValue('fdepth', { fdepth: '250' }).error && fieldValue('temp', {}).empty && val('slope', { slope: '75' }) === 60 && val('fdepth', { fdepth: '42' }) === 40 && val('wtemp', { wtemp: '-1.2' }) === -1;
    fieldRecords = []; localStorage.removeItem('field-records');
    fillFieldForm({ habitat: 'land', v: {} });
    const set = (id, v) => { document.getElementById(id).value = v; document.getElementById(id).dispatchEvent(new Event('input', { bubbles: true })); };
    set('fm-name', '=1+1<img src=x onerror=window.fx=1>'.slice(0, 30)); set('fs-water', '150'); set('fs-dist', '3000');
    out.draft = JSON.parse(localStorage.getItem('field-draft')).v.water === '150';
    saveFieldRecord();
    out.saved = JSON.parse(localStorage.getItem('field-records')).length === 1 && localStorage.getItem('field-draft') === null && !document.querySelector('#field-list img') && document.querySelectorAll('#field-list li').length === 1;
    applyFieldRecord(fieldRecords[0].id);
    const x = readInputs(), note = document.getElementById('default-note');
    out.apply = x.water === 6 && x.dist === 3 && x.temp === LAND_DEFAULTS.temp && !note.hidden && note.textContent.startsWith('재지 않은 7개') && !note.textContent.includes('수원');
    out.score = scoreCsv().includes('"온도, 습도, 식생, 먹이, 고도, 경사, 논 비율"');
    const seen = [], raw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t) { seen.push(t); return raw.apply(this, arguments); }; buildReportPdfBlob(); CanvasRenderingContext2D.prototype.fillText = raw;
    out.pdf = seen.some(t => t.includes('재지 않은 7개'));
    updateShareHash(); out.share = JSON.parse(decodeURIComponent(location.hash.slice(3))).f.length === 7; history.replaceState(null, '', location.pathname);
    saveSite(); out.site = pendingSite.filled.length === 7; cancelSiteModal();
    setInputs({ temp: 20 }); render(); out.moved = note.textContent.startsWith('재지 않은 6개');
    resetAll(); out.reset = note.hidden;
    const csv = fieldCsv('land'), back = readSheet(csv);
    out.csv = csv.startsWith('\uFEFF') && csv.includes('"\'=1+1') && csv.includes('"모름"') && back.sites.length === 1 && back.sites[0].inputs.water === 6 && back.sites[0].filled.length === 7;
    out.print = Object.keys(HABITATS).every(h => { const d = document.createElement('div'); d.innerHTML = fieldSheetHtml(h); return d.querySelectorAll('.fp-main tbody tr').length === HABITATS[h].keys.length && d.textContent.includes(FIELD_ALERT) && ['날짜', '조사자', '날씨', '메모'].every(w => d.textContent.includes(w)); });
    armedKey = ''; removeAllFieldRecords(); const first = fieldRecords.length; removeAllFieldRecords();
    out.remove = first === 1 && fieldRecords.length === 0 && localStorage.getItem('field-records') === '[]';
    localStorage.setItem('field-records', JSON.stringify([null, 5, { id: 'a', habitat: 'x' }, { id: 'b', habitat: 'fresh', v: { bed: '99', flow: 7 } }])); loadFieldRecords();
    out.broken = fieldRecords.length === 1 && !Object.keys(fieldRecords[0].v).length;
    fieldRecords = []; localStorage.removeItem('field-records'); savedSites = sites; switchHabitat(hab); setInputs(keepIn); switchMode(mode); render();
    return out;
  });
  check(Object.values(field).every(Boolean), `현장 기록지가 다름: ${JSON.stringify(field)}`);
  check(!await page.evaluate(() => window.fx), '현장 기록의 글자가 HTML로 실행됨');

  // 지도에서 지점 고르기: 열 때만 받기, 값, 직접 입력 표시, 물 위와 범위 밖, 위치가 밖으로 나가지 않기
  const sent = [], onSent = r => sent.push(r.url() + (r.postData() || ''));
  page.on('request', onSent);
  check(await page.evaluate(() => !mapGrid && !performance.getEntriesByType('resource').some(e => e.name.includes('/grid/'))), '지도를 열기 전에 격자를 받음');
  await page.evaluate(() => { document.getElementById('map-box').open = true; });
  await page.waitForFunction(() => mapGrid && !document.getElementById('map-body').hidden, null, { timeout: 20000 });
  await page.waitForFunction(() => mapLines, null, { timeout: 20000 });
  const map = await page.evaluate(() => {
    const out = {}, hab = currentHabitat, mode = currentMode, keepIn = readInputs(), near = (x, lo, hi) => x >= lo && x <= hi;
    const halla = mapValuesAt(33.3617, 126.5292), gimje = mapValuesAt(35.8, 126.8), seoul = mapValuesAt(37.5663, 126.978);
    out.halla = near(Number(halla.elev), 1600, 1950) && Number(halla.slope) > 10 && halla.paddy === '0' && near(Number(halla.temp), 5, 11);
    out.gimje = Number(gimje.elev) < 30 && Number(gimje.paddy) > 20 && gimje.land === 'farm';
    out.seoul = seoul.land === 'city' && near(Number(seoul.temp), 11, 14);
    out.dokdo = !!mapValuesAt(37.2405, 131.869) && Number(mapValuesAt(37.2405, 131.869).dist) > 50000;
    out.outside = [[37.97, 126.55], [34.4, 129.33], [36, 130.5], [0, 0], [NaN, NaN]].every(([a, b]) => mapValuesAt(a, b) === null);
    const zoom = mapView.zoom, labels = z => { mapView.zoom = z; return mapLabels().map(n => n[0]); };
    out.lines = ['lake', 'river', 'big', 'road'].every(k => mapLines[k].length > 20) && !labels(1).includes('양구군') && labels(3).includes('양구군') && labels(3).includes('서울') && !labels(3).includes('해안면') && labels(12).includes('해안면'); mapView.zoom = zoom;
    const find = (a, b) => { document.getElementById('map-lat').value = a; document.getElementById('map-lon').value = b; findMapPoint(); };
    find('36', '130.5'); out.sea = document.getElementById('map-result').textContent.includes('가까운 땅') && !document.querySelector('[data-action="applyMapPoint"]');
    const last = mapPicked; find('99', '127'); find('<b>', ''); find('', ''); out.bad = mapPicked === last;
    find('37.1234, 127.4321', ''); out.pair = mapPicked.lat === 37.1234 && mapPicked.lon === 127.4321;
    const items = [...document.querySelectorAll('#map-result li')], tag = li => li.querySelector('.src-level').textContent;
    out.tags = items.length === LAND_KEYS.length && items.filter(li => tag(li) === '직접 입력').length === 3 && document.getElementById('map-result').textContent.includes('현장 값과 다를 수 있어요') && items.filter(li => tag(li) === '지도 자료').every(li => /\d+(m|km) 격자.*\d{4}/.test(li.textContent));
    applyMapPoint();
    const x = readInputs(), note = document.getElementById('map-note'), src = () => [...document.querySelectorAll('.field-src')].map(e => e.textContent);
    out.apply = ['temp', 'water', 'dist', 'elev', 'slope', 'paddy'].every(k => x[k] === fieldValue(k, mapPicked.v).value) && ['hum', 'veg', 'prey'].every(k => x[k] === LAND_DEFAULTS[k]) && note.textContent.startsWith('지도 자료로 채운 6개') && src().filter(t => t === '지도 자료').length === 6 && src().filter(t => t === '기본값').length === 3;
    updateShareHash(); const hash = decodeURIComponent(location.hash);
    out.share = JSON.parse(hash.slice(3)).g.length === 6; out.priv = !/37\.12|127\.43/.test(hash + JSON.stringify(localStorage) + scoreCsv()); history.replaceState(null, '', location.pathname);
    saveSite(); out.site = pendingSite.mapped.length === 6 && !('lat' in pendingSite); cancelSiteModal();
    setInputs({ temp: x.temp + 3 }); render(); out.moved = note.textContent.startsWith('지도 자료로 채운 5개');
    resetAll(); out.reset = note.hidden && !src().length;
    // 시가지: 지도와 계산 결과 위에 경고가 뜨고 점수는 그대로다. 변수가 적은 종은 지도에서도 최고 적합종이 아니다. 재지 않은 습도와 먹이는 범위를 넓힌다
    const city = document.getElementById('city-note'), warn = '시가지라서 실제로 살기 어려울 수 있어요', box = document.getElementById('map-result'), card = id => cardRefs[id].el.querySelector('.card-range');
    out.noCity = !box.textContent.includes(warn) && city.hidden;
    find('35.1577, 129.0590', ''); out.cityMap = box.querySelector('.map-city').textContent === warn && box.querySelector('.map-top').textContent.startsWith('최고 적합종') && !box.querySelector('.map-top').textContent.includes('금개구리') && /변수가 적어 참고용: 금개구리 \d+점/.test(box.textContent);
    applyMapPoint();
    out.cityNote = !city.hidden && city.textContent === warn && city.getBoundingClientRect().bottom <= document.getElementById('cards').getBoundingClientRect().top && box.querySelector('.map-top').textContent === document.getElementById('summary-line').textContent && scoreCsv().includes(warn);
    const marten = ALL_SPECIES.find(s => s.id === 'otter'), mr = scoreSpecies(marten, readInputs()), g = scoreRange(marten, mr, ['hum', 'veg', 'food']), known = scoreRange(marten, mr);
    out.unknown = !!g && card('otter').textContent === rangeText(g) && (!known || g.high - g.low > known.high - known.low);
    const food = document.getElementById('food'), go = v => { food.value = v; food.dispatchEvent(new Event('input')); }; go(6); go(5);
    out.entered = !usedDefaults(readInputs()).includes('food') && usedDefaults(readInputs()).includes('hum') && !document.getElementById('default-note').textContent.includes('먹이') && src().filter(t => t === '직접 입력').length === 1;
    const dist = document.getElementById('dist'); dist.value = 9; dist.dispatchEvent(new Event('input')); out.cityOff = city.hidden;
    resetAll(); out.plain = city.hidden && card('otter').textContent === rangeText(scoreRange(marten, scoreSpecies(marten, readInputs())));
    document.getElementById('map-box').open = false; switchHabitat(hab); setInputs(keepIn); switchMode(mode); render();
    return out;
  });
  page.off('request', onSent);
  check(Object.values(map).every(Boolean), `지도에서 지점 고르기가 다름: ${JSON.stringify(map)}`);
  check(!sent.some(u => /37\.12|127\.43|130\.5/.test(u)), '고른 위치가 요청에 들어감');
  // 점수표 CSV: 모든 서식지에서 카드와 같은 값이고, 칸 수가 맞고, 수식으로 시작하는 글자는 막는다
  const table = await page.evaluate(() => {
    const out = {}, hab = currentHabitat, set = { ...taxFilter };
    for (const h of Object.keys(HABITATS)) {
      switchHabitat(h); setTaxFilter({}); render();
      const text = scoreCsv(), rows = parseSheetRows(text), head = rows[0], at = n => head.indexOf(n), x = readInputs();
      out[h] = text.startsWith('\uFEFF') && rows.length === activeSpecies().length + 1 && rows.every(r => r.length === head.length) && new Set(head).size === head.length && at('최저점') > 0
        && activeSpecies().every(sp => {
          const r = rows.find(c => c[at('종')] === sp.name), s = scoreSpecies(sp, x), g = scoreRange(sp, s), lack = noBasis(sp);
          return r[at('학명')] === sp.latin && r[at('점수')] === (lack ? '근거 부족' : String(s.total)) && r[at('최저점')] === (g ? String(g.low) : '') && r[at('최고점')] === (g ? String(g.high) : '') && r[at('신뢰도')] === confidence(sp).level
            && ACTIVE_KEYS.every(k => Number(r[head.findIndex(c => c.startsWith(`입력 ${LABELS[k]}(`))]) === x[k] && r[at(`${LABELS[k]} 근거`)] === (k in sp.factors ? sp.factors[k].basis : '쓰지 않음') && (lack || !(k in sp.factors) ? r[at(`${LABELS[k]} 점수(0~1)`)] === '' : Math.abs(r[at(`${LABELS[k]} 점수(0~1)`)] - s.perFactor[k]) < 0.001))
            && r[at('출처 링크')].startsWith(sp.src.url) && r[at('데이터 버전')] === DATA_VERSION && /^\d{4}-\d\d-\d\d$/.test(r[at('저장한 날짜')]);
        });
    }
    switchHabitat('land'); const sp = activeSpecies()[0], name = sp.name; sp.name = '=1+1'; out.formula = scoreCsv().includes('"\'=1+1"'); sp.name = name;
    out.cells = ['=1', '+1', '-1', '@a', ' =1', '\t=1'].every(v => csvCell(v).startsWith('"\'')) && csvCell(-5) === '"-5"' && csvCell('수달') === '"수달"';
    out.cite = document.getElementById('cite-text').textContent === citation() && /^김환 \(\d{4}\)/.test(citation()) && citation().includes(DATA_VERSION) && citation().includes(todayText());
    switchHabitat(hab); setTaxFilter(set); render(); return out;
  });
  check(Object.values(table).every(Boolean), `점수표 CSV나 인용 문구가 다름: ${JSON.stringify(table)}`);
  check(fit.csv === 22 && fit.safe, `CSV가 다름: ${fit.csv}줄`);
  check(fit.paid > 0, '유료 논문 표시가 없음');
  // 저장한 지점은 새로고침해도 남고, 망가진 저장값은 무시한다. 종 목록에는 이전 화면 문구가 남지 않는다
  await page.evaluate(() => { saveSite(); document.getElementById('site-name-input').value = '남는 지점'; return confirmSiteModal(); });
  await page.reload({ waitUntil: 'load' });
  check(await page.evaluate(() => savedSites.length === 1 && savedSites[0].name === '남는 지점'), '새로고침 뒤 지점이 사라짐');
  await page.evaluate(() => localStorage.setItem('sites', '[{"id":"a","name":"b","habitat":"land","inputs":{}},null]'));
  await page.reload({ waitUntil: 'load' });
  check(await page.evaluate(() => { const n = savedSites.length; localStorage.removeItem('sites'); switchMode('coexist'); switchMode('directory'); return n === 0 && document.getElementById('summary-line').textContent === ''; }), '망가진 지점이 들어오거나 종 목록에 이전 문구가 남음');
  // 이름 없는 선택 상자와 입력칸이 없어야 화면 낭독기로 쓸 수 있다
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('select,input')].filter(e => !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(e => e.id));
  check(unnamed.length === 0, `이름 없는 입력칸: ${unnamed}`);
  // 공존 분석: 함께 맞춘 조건은 한 종에만 맞춘 조건보다 나쁘지 않고, 되돌릴 수 있다
  const pair = await page.evaluate(() => {
    const bad = []; let slow = 0;
    for (const h of Object.keys(HABITATS)) {
      switchHabitat(h); switchMode('coexist'); render();
      const list = activeSpecies().filter(s => !noBasis(s)), score = (a, b, x) => pairScore(scoreSpecies(a, x).total, scoreSpecies(b, x).total);
      for (let i = 0; i < 4; i++) {
        const a = list[i], b = list[list.length - 1 - i], before = JSON.stringify(readInputs());
        document.getElementById('coexist-a').value = a.id; document.getElementById('coexist-b').value = b.id;
        fitSpecies(a.id); const one = score(a, b, readInputs()); undoFit();
        fitSpecies(b.id); const two = score(a, b, readInputs()); undoFit();
        const t = performance.now(); fitPair(); slow = Math.max(slow, performance.now() - t);
        if (score(a, b, readInputs()) < Math.max(one, two)) bad.push(a.name + '-' + b.name);
        undoFit();
        if (JSON.stringify(readInputs()) !== before) bad.push('되돌리기 ' + a.name);
      }
    }
    const bars = document.querySelectorAll('.pair-track').length;
    switchHabitat('land'); switchMode('calc');
    return { bad, slow: Math.round(slow), bars };
  });
  check(pair.bad.length === 0 && pair.bars >= 2, `공존 조건 찾기가 다름: ${pair.bad} 막대 ${pair.bars}`);
  check(pair.slow < 1500, `공존 조건 찾기가 느림: ${pair.slow}ms`);
  check(await page.evaluate(() => !Object.values(PREY_BY_NAME).some(p => /W\d{6,}/.test(p.note || ''))), '먹이 설명에 내부 번호가 보임');
  // 지점 비교: 이름을 비우면 번호, 가장 높은 지점 표시는 점수와 같고 적합 종 수도 맞는다
  const cmp = await page.evaluate(async () => {
    const keep = savedSites, base = readInputs(), hab = currentHabitat; savedSites = [];
    for (const water of [9, 1]) { pendingSite = { habitat: hab, inputs: { ...base, water } }; document.getElementById('site-name-input').value = ''; await confirmSiteModal(); }
    renderCompare();
    const rows = [...document.querySelectorAll('#compare-table-wrap tbody tr')].map(r => [...r.children].slice(1));
    const nums = rows.slice(1).map(r => r.map(c => parseInt(c.textContent, 10)));
    const out = { names: savedSites.map(s => s.name).join(), best: rows.slice(1).every((r, i) => r.every((c, j) => !!c.querySelector('.best-tag') === (nums[i][0] !== nums[i][1] && nums[i][j] === Math.max(...nums[i])))),
      marked: document.querySelectorAll('.best-tag').length > 0, sum: rows[0].every((c, j) => parseInt(c.textContent, 10) === nums.filter(n => n[j] >= 60).length) };
    setInputs({ water: 5 }); const [first] = savedSites; loadSite(first.id);
    out.load = readInputs().water === 9; undoFit(); out.undo = readInputs().water === 5;
    delete first.inputs.slope; first.inputs.bogus = 3; loadSite(first.id); out.old = readInputs().water === 9;
    setInputs(base); savedSites = keep; storeSites(); beforeFit = null; showUndoFit(); render(); return out;
  });
  check(cmp.names === '지점 1,지점 2' && cmp.best && cmp.marked && cmp.sum && cmp.load && cmp.undo && cmp.old, `지점 비교 표시가 다름: ${JSON.stringify(cmp)}`);
  // 조사표: 엑셀의 CP949 파일, 빈 값, 범위 밖·숫자 아님, 단위 다름, 같은 이름, 되돌리기
  const sheet = await page.evaluate(async () => {
    const keep = savedSites, base = readInputs(), hab = currentHabitat, mode = currentMode; savedSites = [];
    switchHabitat('land');
    const out = {}, file = (...parts) => new File(parts, 'a.csv');
    // '지점,수온,수심(cm),유속,메모' + 두 지점(CP949)
    const cp949 = new Uint8Array([0xC1,0xF6,0xC1,0xA1,0x2C,0xBC,0xF6,0xBF,0xC2,0x2C,0xBC,0xF6,0xBD,0xC9,0x28,0x63,0x6D,0x29,0x2C,0xC0,0xAF,0xBC,0xD3,0x2C,0xB8,0xDE,0xB8,0xF0]);
    await importSheet(file(cp949, '\r\n<b>A</b>,18,33,0,x\r\n<b>A</b>,18,,20,"a,b"\r\nB,18,999,20,\r\nC,aa,10,20,\r\n,,,,\r\n'));
    out.cp = currentHabitat === 'fresh' && currentMode === 'compare' && savedSites.length === 2 && savedSites[0].inputs.fdepth === 33 && savedSites[0].inputs.flow === 0;
    out.names = savedSites.map(s => s.name).join() === '<b>A</b>,<b>A</b> (2)' && !document.querySelector('#view-compare b');
    out.filled = savedSites[1].filled.join() === 'fdepth,bed,plant,fdist' && savedSites[1].inputs.fdepth === FRESH_DEFAULTS.fdepth && document.querySelector('.compare-filled').textContent.includes('수심') && compareCsv().includes('기본값으로 채움');
    out.bad = document.querySelectorAll('#sheet-result li').length === 2 && /4번째 줄.*0~200 사이/.test(document.getElementById('sheet-result').textContent);
    out.stored = JSON.parse(localStorage.getItem('sites')).length === 2;
    undoSheet(); out.undo = savedSites.length === 0 && document.getElementById('sheet-result').hidden;
    out.unit = !!readSheet('지점,수심(m),유속\nA,0.5,20').error && !!readSheet('종,학명\nA,B').error && !!readSheet('').error;
    await importSheet(file('PK\u0003\u0004')); out.xlsx = /CSV/.test(document.getElementById('sheet-result').textContent) && !savedSites.length;
    out.limit = readSheet('지점,수온\n' + 'A,10\n'.repeat(60)).over === 10;
    // 양식에 값을 적어 넣으면 세 서식지 모두 그대로 들어온다
    out.form = Object.keys(HABITATS).every(h => {
      switchHabitat(h); const d = HABITATS[h].defaults, r = readSheet(sheetTemplate() + ['A', ...ACTIVE_KEYS.map(k => d[k])].join(','));
      return r.habitat === h && r.sites.length === 1 && !r.sites[0].filled.length && !r.problems.length && !r.ignored.length && JSON.stringify(r.sites[0].inputs) === JSON.stringify(d);
    });
    savedSites = keep; storeSites(); switchHabitat(hab); setInputs(base); switchMode(mode); render(); return out;
  });
  check(Object.values(sheet).every(Boolean), `조사표 불러오기가 다름: ${JSON.stringify(sheet)}`);
  // 전후 비교: 변수별 몫의 합은 점수 차이와 같고, 안 바뀐 변수는 나오지 않는다. 바꾸면 부호가 뒤집힌다
  const change = await page.evaluate(() => {
    const keep = savedSites, hab = currentHabitat, mode = currentMode, out = { sum: true, keys: true }; savedSites = [];
    const t0 = performance.now();
    for (const h of Object.keys(HABITATS)) {
      const lo = {}, hi = {}; switchHabitat(h);
      ACTIVE_KEYS.forEach((k, i) => { const r = sheetRange(k); lo[k] = r.min + (r.max - r.min) * .2; hi[k] = i ? r.min + (r.max - r.min) * .7 : lo[k]; });
      activeSpecies().forEach(sp => { const p = changeParts(sp, lo, hi);
        if (Math.abs(p.reduce((t, x) => t + x.part, 0) - (rawTotal(sp, hi) - rawTotal(sp, lo))) > 1e-6 || Math.round(rawTotal(sp, hi)) !== scoreSpecies(sp, hi).total) out.sum = false;
        if (p.some(x => x.key === ACTIVE_KEYS[0])) out.keys = false; });
    }
    out.fast = performance.now() - t0 < 1500;
    switchHabitat('fresh'); switchMode('compare');
    const box = document.getElementById('change-box'), text = () => document.getElementById('change-body').textContent; render(); out.none = box.hidden;
    box.open = true; savedSites = [{ id: 'a', name: '<i>전</i>', habitat: 'fresh', inputs: { ...FRESH_DEFAULTS } }]; render(); out.one = !box.hidden && text().includes('하나 더');
    savedSites.push({ id: 'b', name: '후', habitat: 'fresh', inputs: { ...FRESH_DEFAULTS, flow: 5, plant: 8 }, filled: ['plant'] }); render();
    const read = () => [...document.querySelectorAll('.change-table tbody tr')].map(r => Number(r.children[2].firstChild.textContent) - Number(r.children[1].textContent));
    const first = read(); out.rows = first.length > 5 && first.every(d => d) && first.every((d, i) => !i || Math.abs(first[i - 1]) >= Math.abs(d));
    out.text = text().includes('유속 30cm/s → 5cm/s') && text().includes('수초: 한쪽을') && !document.querySelector('#change-box i');
    ACTIONS.swapChange(); out.swap = read().reduce((t, d) => t + d, 0) === -first.reduce((t, d) => t + d, 0);
    document.getElementById('change-a').value = document.getElementById('change-b').value; render(); out.same = text().includes('서로 다른');
    box.open = false; savedSites = keep; switchHabitat(hab); switchMode(mode); render(); return out;
  });
  check(Object.values(change).every(Boolean), `전후 비교가 다름: ${JSON.stringify(change)}`);
  // 카드 앞면에는 점수·신뢰도·막대·개선 팁만, 막대 이름은 13px로 겹치지 않게, 트윈 필터는 접힌 채 장면이 바로 보이게
  const face = await page.evaluate(() => {
    const out = {}, hab = currentHabitat, narrow = document.documentElement.clientWidth;
    switchMode('calc');
    for (const h of Object.keys(HABITATS)) {
      switchHabitat(h);
      const cards = [...document.querySelectorAll('#cards > .card')];
      out[h] = cards.every(c => c.querySelector('.portrait img').alt === c.querySelector('.tag-name').textContent + ' 그림' && c.querySelector('.portrait img').loading === 'lazy'
        && !!c.querySelector('.card-more .prey-info') && [...c.querySelectorAll('.prey-info, .terrain-line')].every(e => e.closest('.card-more')));
      out[h + 'Label'] = cards.filter(c => !noBasis(ALL_SPECIES.find(s => s.id === c.dataset.id))).every(c => { const r = [...c.querySelectorAll('.factor-label')].map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }), box = c.getBoundingClientRect();
        return getComputedStyle(c.querySelector('.factor-label')).fontSize === '13px' && r.every((x, i) => x.left >= box.left && x.right <= box.right && (!i || x.left > r[i - 1].right)); });
      switchMode('twin'); document.querySelector('.mode-tabs').scrollIntoView({ behavior: 'instant', block: 'start' });
      const s = document.querySelector('.twin-canvas-holder').getBoundingClientRect();
      out[h + 'Twin'] = !document.getElementById('tax-box').open && s.top < innerHeight / 2 && s.bottom <= innerHeight; switchMode('calc'); out[h + 'Open'] = document.getElementById('tax-box').open;
    }
    out.fits = document.documentElement.scrollWidth <= narrow; switchHabitat(hab); return out;
  });
  // 점수 범위는 근거 없는 변수가 있는 종의 카드에만, 지금 조건의 점수를 품은 채 보인다
  const ranges = await page.evaluate(() => {
    const out = {}, hab = currentHabitat;
    for (const h of Object.keys(HABITATS)) {
      switchHabitat(h);
      out[h] = activeSpecies().every(sp => {
        const line = cardRefs[sp.id].el.querySelector('.card-range'), none = Object.values(sp.factors).some(d => d.basis === '없음'), r = scoreSpecies(sp, readInputs());
        if (!none || noBasis(sp)) return !line || line.hidden;
        const n = line.textContent.match(/\d+/g).map(Number);
        return line.textContent === rangeText(scoreRange(sp, r)) && n[0] <= r.total && r.total <= n[n.length - 1] && line.getBoundingClientRect().height < 24;
      });
    }
    switchHabitat(hab); return out;
  });
  check(Object.values(ranges).every(Boolean), `점수 범위가 다름: ${JSON.stringify(ranges)}`);
  check(Object.values(face).every(Boolean), `카드 앞면이나 트윈 첫 화면이 다름: ${JSON.stringify(face)}`);
  // 최고 적합종은 신뢰도 보통 이상에서만 뽑고 계산기·패널·트윈·PDF가 같다. 낮음은 맨 아래 참고 묶음. 0점 막대는 숫자로 밝힌다
  const top = await page.evaluate(() => {
    const out = {}, hab = currentHabitat, base = readInputs(), line = id => document.getElementById(id).textContent;
    const texts = [], real = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { texts.push(String(t).trim()); return real.apply(this, arguments); };
    switchMode('calc');
    for (const h of Object.keys(HABITATS)) {
      switchHabitat(h); resetAll();
      const cards = () => [...document.querySelectorAll('#cards > .card, #cards > .ref-head')].filter(e => e.style.display !== 'none').sort((a, b) => a.style.order - b.style.order);
      const split = () => { const list = cards(), at = list.findIndex(e => e.classList.contains('ref-head')), low = e => isRef(ALL_SPECIES.find(s => s.id === e.dataset.id));
        return at < 0 ? !list.some(low) : !list.slice(0, at).some(low) && list.slice(at + 1).every(low); };
      const best = activeSpecies().filter(s => !isRef(s)).map(s => scoreSpecies(s, readInputs()).total).sort((a, b) => b - a)[0];
      out[h] = split() && line('summary-line') === line('panel-top') && line('summary-line').includes(`(${best}점`) && cards()[0].querySelector('.rank').textContent.startsWith('1위');
      toggleTaxGroup(); out[h + 'Tax'] = split(); toggleTrustSort(); out[h + 'Trust'] = split(); toggleTrustSort();
      if (window.jspdf) { texts.length = 0; buildReportPdfBlob(); out[h + 'Pdf'] = texts.includes(line('summary-line')); }
      switchMode('twin'); out[h + 'Twin'] = line('summary-line') === line('panel-top') && line('panel-top').includes(`(${best}점`); switchMode('calc');
    }
    switchHabitat('land'); resetAll(); out.cat = /^최고 적합종: 삵 \(88점/.test(line('summary-line'));
    const zero = (id, f) => { const t = document.querySelector(`.card[data-id="${id}"] .factor-fill[data-f="${f}"]`).parentElement, s = getComputedStyle(t), n = t.querySelector('.factor-zero');
      return !n.hidden && n.textContent === '0' && s.borderBottomStyle === 'solid' && s.borderBottomWidth === '2px'; };
    out.zero = zero('racerunner', 'elev') && zero('muskdeer', 'slope') && [...document.querySelectorAll('.card')].filter(c => !noBasis(ALL_SPECIES.find(s => s.id === c.dataset.id))).every(c => { const p = scoreSpecies(ALL_SPECIES.find(s => s.id === c.dataset.id), readInputs()).perFactor; return Object.keys(p).every(f => c.querySelector(`.factor-fill[data-f="${f}"]`).nextElementSibling.hidden === (Math.round(p[f] * 100) !== 0)); });
    setTaxFilter({ species: 'ratsnake' }); render(); out.none = line('summary-line') === '순위를 매긴 종이 없어요' && line('panel-top') === line('summary-line');
    setTaxFilter({}); const theme = document.documentElement.getAttribute('data-theme'), scheme = t => { document.documentElement.setAttribute('data-theme', t); return getComputedStyle(document.documentElement).colorScheme; };
    out.scheme = scheme('dark') === 'dark' && scheme('light') === 'light'; if (theme) document.documentElement.setAttribute('data-theme', theme); else document.documentElement.removeAttribute('data-theme');
    CanvasRenderingContext2D.prototype.fillText = real; switchHabitat(hab); setInputs(base); render(); return out;
  });
  check(Object.values(top).every(Boolean), `최고 적합종이나 0점 표시가 다름: ${JSON.stringify(top)}`);
  // 종 소개 페이지: 좁은 화면에서도 넘치지 않고, 계산기 링크는 그 종 카드로 간다
  const info = await page.context().browser().newPage(), infoErrors = [];
  info.on('pageerror', e => infoErrors.push(e.message));
  await routeLocal(info);
  await info.setViewportSize({ width: 360, height: 800 });
  const home = 'http://local/';
  for (const p of ['species/index.html', 'species/otter.html']) {
    await info.goto(home + p, { waitUntil: 'load' });
    check(await info.evaluate(() => document.documentElement.scrollWidth <= 360 && !!document.querySelector('h1').textContent && [...document.images].filter(i => i.loading !== 'lazy').every(i => i.naturalWidth)), `소개 페이지가 넘치거나 비어 있음: ${p}`);
  }
  await info.click('.sp-intro .btn-primary');
  await info.waitForFunction(() => typeof currentMode !== 'undefined' && document.querySelector('.card[data-id="otter"]'));
  check(await info.evaluate(() => currentHabitat === 'land' && currentMode === 'calc' && linkedSpecies === 'otter'), '소개 페이지에서 계산기로 가지 못함');
  await info.goto('about:blank');
  await info.goto(home + 'index.html#s=' + encodeURIComponent('{"h":"fresh","m":"twin","sp":"otter"}'), { waitUntil: 'load' });
  check(await info.evaluate(() => linkedSpecies === null && currentMode === 'twin' && (typeof THREE === 'undefined' || !!twinRafId)), '트윈 링크로 들어오면 3D가 시작되지 않거나 다른 서식지의 종을 받음');
  // 방문 집계: ?notrack=1이면 보내지 않고 ?notrack=0이면 다시 보낸다. 자동화 브라우저는 늘 뺀다
  const sends = async (q, robot) => { await info.goto(home + 'index.html' + q, { waitUntil: 'load' });
    return info.evaluate(robot => { if (!robot) Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
      const out = [...window.vaq].find(a => a[0] === 'beforeSend')[1]({ type: 'pageview', url: 'http://local/#s=x' }); return [out && out.url, location.search].join('|'); }, robot); };
  const track = [await sends(''), await sends('', true), await sends('?notrack=1'), await sends(''), await sends('?notrack=0'), await sends('')].join();
  check(track === 'http://local/|,|,|,|,http://local/|,http://local/|', `방문 집계 제외가 다름: ${track}`);
  check(infoErrors.length === 0, `소개 페이지 오류: ${infoErrors}`);
  await info.close();
  // 신뢰도 높은 순: 순서만 바뀌고 점수는 그대로, 묶어 보기와 동시에 켜지지 않는다
  const sorted = await page.evaluate(() => {
    const read = () => [...document.querySelectorAll('.card')].filter(c => c.style.display !== 'none').sort((a, b) => a.style.order - b.style.order)
      .map(c => { const sp = ALL_SPECIES.find(s => s.id === c.dataset.id); return { id: sp.id, level: isRef(sp) ? -1 : CONFIDENCE_ORDER.indexOf(confidence(sp).level), total: scoreSpecies(sp, readInputs()).total }; });
    const before = read(); toggleTrustSort(); const after = read();
    const ok = after.every((c, i) => !i || after[i - 1].level > c.level || (after[i - 1].level === c.level && after[i - 1].total >= c.total));
    toggleTaxGroup(); const single = taxGrouped && !trustSort; toggleTaxGroup();
    return { ok, single, same: before.length === after.length, back: JSON.stringify(read()) === JSON.stringify(before), moved: JSON.stringify(after) !== JSON.stringify(before) };
  });
  check(Object.values(sorted).every(Boolean), `신뢰도순 정렬이 다름: ${JSON.stringify(sorted)}`);
  // 고른 테마는 새로고침해도 유지
  await page.click('#theme-toggle-header');
  await page.reload();
  check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark'), '테마가 저장되지 않음');
  await page.evaluate(() => document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'site-dark.png'), fullPage: true });
  await page.click('#theme-toggle-header');
  await page.screenshot({ path: path.join(SHOTS, 'site-light.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#menu-btn');
  check(await page.isVisible('#site-nav'), '모바일 메뉴가 열리지 않음');
  await page.screenshot({ path: path.join(SHOTS, 'mobile-menu.png') });
  await page.click('#site-nav a[href="#method"]');
  check(!(await page.isVisible('#site-nav')), '모바일 메뉴가 닫히지 않음');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '모바일 폭에서 가로 스크롤이 생김');
  await page.close();
}

async function testDarkMobile() {
  const page = await openPage();
  // 다크 모드
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.click('#tab-land');
  await page.click('#mode-calc');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'dark-calc.png') });

  // 모바일 폭
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'mobile-calc.png'), fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, '모바일 폭에서 가로 스크롤이 생김');
  await page.click('#tab-fresh');
  await page.click('#mode-twin');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'mobile-twin.png'), fullPage: true });
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '모바일 폭 담수 트윈에서 가로 스크롤이 생김');
  await page.close();
}

// CPU를 많이 쓰는 묶음이 몰리지 않게 동시에 세 개씩만 돌린다
const jobs = [
  () => testTwin('land'), () => testTwin('fresh'), () => testTwin('marine'),
  () => testModes('land'), () => testModes('fresh'), () => testModes('marine'),
  testSecurity, testTaxonomy, testTwinCard, testPlaces, testLinkAndSeason, testSite, testDarkMobile,
];
// 첫 화면 영상: 재생되고, 끝나면 다음 서식지로 넘어가고, 멈춤 버튼과 '동작 줄이기'가 동작하는지
jobs.push(async () => {
  const page = await openPage();
  const pressed = () => page.evaluate(() => document.querySelector('.hero-tab[aria-pressed="true"]').dataset.heroGo);
  const on = 'document.querySelector(".hero-stage video.on")';
  await page.waitForFunction(() => document.querySelector('.hero-stage video.on').currentTime > 0.1, null, { timeout: 15000 });
  for (const next of ['fresh', 'marine', 'land']) {
    await page.evaluate(`(v => { v.currentTime = v.duration - 0.1; })(${on})`);
    await page.waitForFunction(h => document.querySelector('.hero-stage video.on').dataset.hero === h, next, { timeout: 15000 });
    check(await pressed() === next, '첫 화면 서식지 버튼이 영상과 다름');
    await page.waitForFunction(() => document.querySelector('.hero-stage video.on').currentTime > 0.1, null, { timeout: 15000 });
  }
  await page.click('#hero-play');
  check(await page.evaluate(`${on}.paused`), '첫 화면 영상이 멈추지 않음');
  await page.click('.hero-tab[data-hero-go="marine"]');
  check(await pressed() === 'marine' && await page.evaluate(`${on}.paused`), '멈춘 상태에서 서식지를 바꾸면 영상이 다시 재생됨');
  await page.close();
  const calm = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await routeLocal(calm);
  await calm.goto('http://local/index.html');
  await calm.waitForTimeout(500);
  check(await calm.evaluate(`${on}.paused`), "'동작 줄이기'인데 첫 화면 영상이 재생됨");
  await calm.close();
});

jobs.push(async () => { // 근거 있는 변수가 0개인 종은 카드, 트윈 목록, 지점 비교, 공존 분석, CSV, PDF, 공유 링크 어디에도 점수가 없다
  const page = await openPage({ width: 390, height: 844 });
  const open = async (m, extra) => {
    await page.goto('about:blank');
    await page.goto('http://local/index.html#s=' + encodeURIComponent(JSON.stringify({ h: 'fresh', m, sp: 'majusculus', ...extra })));
    await page.waitForSelector('#cards > .card', { state: 'attached' });
  };
  await open('calc');
  const card = await page.evaluate(() => { const c = cardRefs.majusculus.el; return { text: c.innerText, bars: c.querySelectorAll('.score-num,.score-bar,.breakdown,.recommend,.sens-list,[data-action=fitSpecies]').length, all: ALL_SPECIES.filter(noBasis).length }; });
  check(card.all > 0 && card.bars === 0 && card.text.includes('근거 부족') && !/\d+\s*점|오를 수|적합|보통/.test(card.text), `근거 부족 카드에 점수가 보임: ${JSON.stringify(card)}`);
  check(await page.evaluate(() => { const c = document.documentElement; return c.scrollWidth <= c.clientWidth; }), '근거 부족 카드에서 가로 스크롤이 생김');
  await page.locator('[data-id="majusculus"]').first().screenshot({ path: path.join(SHOTS, 'mobile-lack-card.png') });
  const rest = await page.evaluate(() => {
    const keep = savedSites, base = readInputs(), out = {};
    savedSites = [{ id: 1, name: '가', habitat: 'fresh', inputs: base }, { id: 2, name: '나', habitat: 'fresh', inputs: { ...base, flow: base.flow + 20 } }];
    setTaxFilter({}); switchMode('compare'); document.getElementById('change-box').open = true; render();
    const row = [...document.querySelectorAll('#compare-table-wrap tbody tr')].find(r => r.textContent.includes('큰줄납자루'));
    out.compare = [...row.children].slice(1).every(c => c.textContent === '근거 부족');
    out.change = !changeRows(savedSites[0], savedSites[1]).some(r => noBasis(r.sp)) && document.getElementById('change-body').textContent.includes('근거 부족으로 비교하지 않은 종: 큰줄납자루');
    out.csv = compareCsv().split('\r\n').find(l => l.includes('큰줄납자루')).endsWith('"근거 부족","근거 부족"');
    switchMode('coexist'); document.getElementById('coexist-a').value = 'majusculus'; render();
    const box = document.getElementById('coexist-result');
    out.coexist = box.querySelectorAll('.combined-num,.pair-track,.pair-btn').length === 0 && box.querySelectorAll('.score-num').length === 1 && box.querySelectorAll('.lack-label').length === 2;
    // PDF에 적는 글자를 모아 큰줄납자루 줄에 점수가 없는지 본다
    const P = CanvasRenderingContext2D.prototype, draw = P.fillText; const words = [];
    P.fillText = function (t, x, y) { words.push([t, y]); return draw.apply(this, arguments); };
    const near = name => { const at = words.find(w => w[0] === name || w[0].startsWith(name + ' ')); return words.filter(w => at && w[1] === at[1]).map(w => w[0]).join('|'); };
    try {
      buildReportPdfBlob(); out.pdfPair = words.some(w => w[0].includes('동시 서식 적합도: 근거 부족')) && !words.some(w => /큰줄납자루 \d+점/.test(w[0]));
      words.length = 0; switchMode('calc'); buildReportPdfBlob(); out.pdfRow = /근거 부족/.test(near('큰줄납자루')) && !/\d+점/.test(near('큰줄납자루'));
      words.length = 0; switchMode('compare'); buildReportPdfBlob(); out.pdfCompare = words.some(w => w[0].includes('큰줄납자루 (신뢰도 낮음): 근거 부족'));
    } finally { P.fillText = draw; }
    savedSites = keep; storeSites(); return out;
  });
  check(Object.values(rest).length === 7 && Object.values(rest).every(Boolean), `근거 부족인 종의 점수가 남아 있음: ${JSON.stringify(rest)}`);
  await open('twin');
  await page.waitForSelector('.twin-legend-item[data-id="majusculus"]', { timeout: 30000 });
  const legend = await page.evaluate(() => { setTaxFilter({}); render(); const e = document.getElementById('twin-legend'), kids = [...e.children], at = kids.findIndex(k => k.classList.contains('twin-legend-head')); return { split: at > 0 && kids.every((k, i) => i === at || isRef(ALL_SPECIES.find(s => s.id === k.dataset.id)) === (i > at)), lack: document.querySelector('.twin-legend-item[data-id="majusculus"] .twin-legend-score').textContent }; });
  check(legend.split && legend.lack === '근거 부족', `트윈 목록의 참고 묶음이 다름: ${JSON.stringify(legend)}`);
  await page.close();
});

jobs.push(async () => { // 신뢰도 표시와 필터, 예전 링크
  const page = await openPage({ width: 390, height: 844 });
  const clash = () => page.evaluate(() => [...document.querySelectorAll('#cards > .card')].filter(c => c.offsetParent).filter(c => {
    const box = s => c.querySelector(s).getBoundingClientRect(), k = box('.card-conf');
    return ['.card-name', '.card-score', '.breakdown'].filter(s => c.querySelector(s)).some(s => { const b = box(s); return b.bottom > k.top + 1 && b.top < k.bottom - 1 && b.right > k.left && b.left < k.right; }) || c.scrollWidth > c.clientWidth + 1;
  }).length);
  const shown = () => page.$$eval('#cards > .card', e => e.filter(c => c.offsetParent).length);
  for (const h of ['land', 'fresh', 'marine']) {
    if (h !== 'land') await page.click(`#tab-${h}`);
    check(await clash() === 0, `${h}: 휴대폰에서 신뢰도가 다른 글자와 겹침`);
    // '근거 부족'은 lack이 있는 종에만, 그리고 반드시 붙는다
    check(await page.$$eval('.card-conf', e => e.every(x => (ALL_SPECIES.find(s => s.id === x.closest('[data-id]').dataset.id).lack ? /^신뢰도 낮음 · 근거 부족 · 근거 있는 변수 \d\/\d$/ : /^신뢰도 (높음|보통|낮음) · 근거 있는 변수 \d\/\d$/).test(x.textContent))), `${h}: 신뢰도 문구가 다름`);
    check(/· 신뢰도 (높음|보통)\)$/.test(await page.textContent('#summary-line')), `${h}: 요약 줄에 신뢰도가 없음`);
    await page.click('#trust-filter');
    const want = await page.evaluate(() => activeSpecies().filter(s => confidence(s).level !== '낮음').length);
    check(await shown() === want, `${h}: 신뢰도 필터 결과가 ${want}종이 아님`);
    await page.click('#trust-filter');
  }
  // 경사가 없는 예전 육상 링크는 기본 경사로 열린다
  await page.goto('about:blank');
  await page.goto('http://local/index.html#s=' + encodeURIComponent(JSON.stringify({ h: 'land', m: 'calc', v: { temp: 5, elev: 7 } })));
  await page.waitForSelector('#cards > .card');
  check(await page.evaluate(() => readInputs().slope === 20 && readInputs().paddy === 20 && readInputs().elev === 7 && document.getElementById('v-slope').textContent === '20°'), '예전 육상 링크의 경사가 기본값이 아님');
  check(await page.locator('.terrain-line').count() === 4, '필요한 지형 문구가 4종이 아님');
  // 걸러진 종을 다른 곳에서 바로 열면 필터가 풀린다
  await page.click('#trust-filter');
  await page.evaluate(() => { setTaxFilter({ species: 'porpoise' in cardRefs ? 'porpoise' : activeSpecies().find(s => confidence(s).level === '낮음').id }); render(); });
  check(await shown() === 1 && await page.evaluate(() => !trustedOnly), '걸러진 종을 열 때 필터가 풀리지 않음');
  // 예전에 만든 공유 링크
  const link = { h: 'fresh', m: 'coexist', v: { fwtemp: 30, fdepth: 0, flow: 30, bed: 6, plant: 3, fdist: 3 } };
  await page.goto('about:blank');
  await page.goto('http://local/index.html#s=' + encodeURIComponent(JSON.stringify(link)));
  await page.waitForSelector('.coexist-card');
  check(await page.evaluate(() => currentHabitat === 'fresh' && readInputs().fdepth === 0), '예전 공유 링크가 열리지 않음');
  check(/신뢰도/.test(await page.textContent('.combined-verdict')) && await page.$$eval('.combined-limit', e => e.length) === 2, '공존 분석에 신뢰도나 한계 안내가 없음');
  await page.close();
});

await Promise.all([0, 1, 2].map(async () => {
  for (let job; (job = jobs.shift());) await job().catch(e => fail.push(`${e.message.split('\n')[0]}`));
}));

await browser.close();

errors.forEach(e => fail.push('JS 오류: ' + e));
if (fail.length) {
  console.error('실패:\n- ' + fail.join('\n- '));
  process.exit(1);
}
console.log(`통과: 육상 ${landExpected}종, 담수 ${freshExpected}종, 해양 ${marineExpected}종, 전체 목록 ${fullCount}종, 모든 모드 오류 없음`);
console.log(`스크린샷: ${SHOTS}`);

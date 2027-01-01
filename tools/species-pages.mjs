// 종 소개 페이지(species/*.html)와 sitemap.xml을 데이터에서 만든다. 손으로 고치지 않는다.
// 실행: node tools/species-pages.mjs   낡았는지만 확인: node tools/species-pages.mjs --check
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const index = read('index.html');
// 화면과 같은 함수로 글을 만들어, 카드와 소개 페이지의 내용이 어긋나지 않게 한다
const ctx = vm.createContext({ document: { getElementById: () => null, querySelectorAll: () => [] }, window: {} });
vm.runInContext(['js/data/species.js', 'js/data/prey.js', 'js/core.js', 'js/sheet.js'].map(read).join('\n')
  + '\n;globalThis.api = { ALL_SPECIES, HABITATS, SHEET_UNITS, SCALE_ANCHORS, escapeHtml, taxOf, confidence, anchorText, bedName, srcHtml, limitsHtml, preyLabel, preyInfoHtml, hasPreyFactor, noBasis, lowReason, fewVars, FEW_TEXT, scopeOf };', ctx);
const { ALL_SPECIES, HABITATS, SHEET_UNITS, SCALE_ANCHORS, escapeHtml: esc, taxOf, confidence, anchorText, bedName, srcHtml, limitsHtml, preyLabel, preyInfoHtml, noBasis, lowReason, fewVars, FEW_TEXT, scopeOf } = ctx.api;

const SITE = 'https://habitat-scorecard.vercel.app';
const BASIS = { '수치': '수치 있음', '경향': '경향만 있음', '없음': '근거 논문 없음' };
const fullName = Object.fromEntries([...index.matchAll(/<label class="field-label" for="(\w+)">([^<]+)<\/label>/g)].map(m => [m[1], m[2]]));
const hint = Object.fromEntries([...index.matchAll(/id="(\w+)" min=[^>]*>\s*<div class="field-hint">([^<]+)<\/div>/g)].map(m => [m[1], m[2]]));
const logo = index.match(/<svg class="logo-mark"[\s\S]*?<\/svg>/)[0];
const feedback = index.match(/https:\/\/docs\.google\.com\/forms\/[^"]+/)[0];
const calcLink = (sp, mode = 'calc') => '/#s=' + encodeURIComponent(JSON.stringify({ h: sp.habitat, m: mode, sp: sp.id }));
const portrait = (sp, big) => `<span class="portrait portrait-${sp.habitat}"><img src="/img/sp/${sp.id}${big ? '-big' : ''}.webp" width="${big ? 720 : 240}" height="${big ? 540 : 180}" alt="${big ? esc(sp.name) + '의 모습을 단순화한 3D 모델' : ''}"${big ? '' : ' loading="lazy"'} decoding="async"></span>`;

// 이 사이트가 100점으로 보는 값. 눈금 변수는 눈금이 뜻하는 것을 함께 적는다
function idealHtml(k, d) {
  const range = d.type === 'range', a = range ? d.lo : d.target, b = range ? d.hi : a, unit = SHEET_UNITS[k];
  if (k === 'bed') { const names = [...new Set([bedName(a), bedName(b)])]; return `${names.join(' ~ ')} <span class="sp-scale">눈금 ${a === b ? a : `${a}~${b}`}</span>`; }
  if (unit) return `${a === b ? a : `${a}~${b}`}${unit[0]}`;
  const anchored = SCALE_ANCHORS[k] && SCALE_ANCHORS[k].anchors, texts = anchored ? [...new Set([a, b].map(v => anchorText(k, v)).map(t => t.text))] : [];
  return `눈금 ${a === b ? a : `${a}~${b}`}${texts.length ? ` <span class="sp-scale">${esc(texts.join(' / '))}</span>` : hint[k] ? ` <span class="sp-scale">${esc(hint[k].split('. ').find(t => t.startsWith('0 =')) || hint[k])}</span>` : ''}`;
}
function factorRows(sp) {
  const total = Object.values(sp.factors).reduce((s, d) => s + (d.weight || 1), 0);
  return Object.entries(sp.factors).map(([k, d]) => ({ k, d, share: (d.weight || 1) / total * 100 })).sort((x, y) => y.share - x.share)
    .map(({ k, d, share }) => `<li><div><strong>${esc(fullName[k])}</strong><span class="sp-ideal">${idealHtml(k, d)}</span></div><div class="sp-meta"><span>점수의 ${Math.round(share)}%</span><span class="src-level">${BASIS[d.basis]}</span>${scopeOf(sp, k).map(t => `<span class="src-level">${t}</span>`).join('')}</div></li>`).join('\n        ');
}

const page = ({ title, description, url, image, body }) => `<!DOCTYPE html>
<!-- tools/species-pages.mjs가 만든 파일입니다. 직접 고치지 마세요. -->
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${url}">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="article">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="서식지 적합도 스코어카드">
<meta property="og:title" content="${esc(title.split(' | ')[0])}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}${image}">
<meta name="twitter:card" content="summary_large_image">
<script src="/js/theme-init.js"></script>
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#FFFFFF">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#1A1F18">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/style.css">
<script defer src="/js/analytics.js"></script>
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
<a class="skip-link" href="#main">본문으로 건너뛰기</a>
<header class="site-header">
  <div class="site-bar">
    <a class="brand" href="/">${logo}<span>서식지 적합도</span></a>
    <nav class="sp-nav" aria-label="주 메뉴"><a href="/species/">모든 종</a><a href="/#tool">계산기</a></nav>
  </div>
</header>
<main id="main" class="wrap sp-page">
${body}
</main>
<footer class="site-footer">
  <div class="wrap sp-foot">
    <p>점수에 쓰는 조건은 논문을 바탕으로 단순화한 시연용 참고값입니다. 실제 보전 의사결정에는 현장 검증과 전문가 자문이 필요합니다.</p>
    <nav aria-label="바닥글 메뉴"><a href="/#method">계산 방법</a><a href="/#sources">자료 출처</a><a href="${feedback}" target="_blank" rel="noopener noreferrer">의견 보내기</a></nav>
  </div>
</footer>
</body>
</html>
`;

function speciesPage(sp) {
  const tax = taxOf(sp), conf = confidence(sp), hab = HABITATS[sp.habitat].label, lack = noBasis(sp), low = lowReason(sp);
  // 같은 과를 먼저, 모자라면 같은 서식지에서 다음 차례의 종으로 채운다
  const mates = HABITATS[sp.habitat].species, at = mates.indexOf(sp);
  const next = [...mates.slice(at + 1), ...mates.slice(0, at)];
  const near = [...next.filter(s => taxOf(s).family === tax.family), ...next.filter(s => taxOf(s).family !== tax.family)].slice(0, 4);
  return page({
    title: `${sp.name} (${sp.latin}) 서식 조건과 근거 논문 | 서식지 적합도`,
    description: `${sp.name}의 서식 조건, 먹이, 근거 논문을 한눈에 볼 수 있어요. ${sp.status}. 근거 있는 변수 ${conf.backed}/${conf.used}개.`,
    url: `/species/${sp.id}.html`, image: `/img/sp/${sp.id}-og.jpg`,
    body: `  <section class="sp-top">
    ${portrait(sp, true)}
    <div class="sp-intro">
      <p class="eyebrow">${esc(hab)} · ${esc(sp.cls)}</p>
      <h1>${esc(sp.name)}</h1>
      <p class="sp-latin">${esc(sp.latin)}</p>
      <dl class="card-facts">
        <div><dt>등급</dt><dd>${esc(sp.status)}</dd></div>
        <div><dt>분류</dt><dd>${esc(tax.family)} · ${esc(tax.genus)}</dd></div>
        <div><dt>신뢰도</dt><dd>${conf.level}${lack ? ' (근거 부족)' : ''} · 근거 있는 변수 ${conf.backed}/${conf.used}${fewVars(sp) ? ` · ${FEW_TEXT}` : ''}</dd></div>
      </dl>
      <div class="hero-actions"><a class="btn-primary" href="${calcLink(sp)}">${lack ? '계산기에서 보기' : '계산기에서 점수 보기'}</a><a class="btn-secondary" href="${calcLink(sp, 'twin')}">3D로 보기</a></div>
      <p class="block-note">그림은 특징을 단순화한 3D 모델이에요.</p>
    </div>
  </section>
  <div class="sp-grid">
    <section class="block">
      <h2>점수에 쓰는 조건</h2>${lack ? `
      <p>근거 부족. ${esc(low)}.</p>` : `
      <p class="block-sub">이 값에 가까울수록 점수가 높아요. 논문 값을 사이트 눈금에 맞춘 것이라 논문의 숫자와 똑같지 않을 수 있고, '근거 논문 없음'은 사이트가 정한 값이에요.</p>
      <ul class="sp-factors">
        ${factorRows(sp)}
      </ul>`}
    </section>
    <div class="sp-side">
      <section class="block">
        <h2>${sp.name && preyLabel(sp.name).startsWith('먹이원') ? '먹이' : '양분을 얻는 방식'}</h2>
        ${preyLabel(sp.name).startsWith('먹이원') ? `<p>${esc(preyLabel(sp.name).replace('먹이원: ', ''))}</p>` : ''}
        <div class="src-text prey-info">${preyInfoHtml(sp.name)}</div>
      </section>${sp.terrain ? `
      <section class="block">
        <h2>필요한 지형</h2>
        <p>${esc(sp.terrain)}</p>
        <p class="block-sub">점수에는 넣지 않았어요.</p>
      </section>` : ''}${sp.limits ? `
      <section class="block">
        <h2>생존 한계</h2>
        <p class="block-sub">벗어나면 다른 조건이 좋아도 점수가 크게 내려가요.</p>
        <div class="src-text">${limitsHtml(sp)}</div>
      </section>` : ''}
    </div>
  </div>
  <section class="block sp-sources">
    <h2>근거 자료</h2>
    <div class="src-text">${srcHtml(sp.src)}</div>${conf.why && !low ? `
    <p class="block-note">${esc(conf.why)}. 그래서 근거가 많아도 신뢰도를 ${conf.level}으로 둡니다.</p>` : ''}${low && !lack ? `
    <p class="block-note">${esc(low)}.</p>` : ''}
  </section>
  <section>
    <h2 class="section-title">함께 볼 만한 종</h2>
    <div class="sp-list">${near.map(tile).join('')}</div>
    <p><a class="btn-secondary" href="/species/">모든 종 보기</a></p>
  </section>`,
  });
}
function tile(sp) {
  return `<a class="sp-tile" href="/species/${sp.id}.html">${portrait(sp)}<span><strong>${esc(sp.name)}</strong><em>${esc(sp.latin)}</em></span></a>`;
}
const indexPage = page({
  title: '멸종위기 야생생물과 해양보호생물 소개 | 서식지 적합도',
  description: `점수를 계산할 수 있는 ${ALL_SPECIES.length}종의 서식 조건, 먹이, 근거 논문을 종마다 한 화면에 모았습니다.`,
  url: '/species/', image: '/img/og.jpg',
  body: `  <h1>종 소개</h1>
  <p class="section-desc">점수를 계산할 수 있는 ${ALL_SPECIES.length}종이에요. 누르면 서식 조건, 먹이, 근거 논문을 볼 수 있어요.</p>
${Object.values(HABITATS).map(h => `  <section>
    <h2 class="section-title">${esc(h.label)} ${h.species.length}종</h2>
    <div class="sp-list">${h.species.map(tile).join('')}</div>
  </section>`).join('\n')}`,
});

const files = { 'species/index.html': indexPage };
ALL_SPECIES.forEach(sp => { files[`species/${sp.id}.html`] = speciesPage(sp); });
files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', '/species/', ...ALL_SPECIES.map(s => `/species/${s.id}.html`)].map(u => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}
</urlset>
`;
if (process.argv.includes('--check')) {
  const old = Object.keys(files).filter(f => !fs.existsSync(path.join(root, f)) || read(f) !== files[f]);
  const dir = path.join(root, 'species');
  const extra = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => !(`species/${f}` in files)) : [];
  const images = ALL_SPECIES.flatMap(s => ['-big.webp', '-og.jpg'].map(e => `img/sp/${s.id}${e}`)).filter(f => !fs.existsSync(path.join(root, f)));
  if (old.length || extra.length || images.length) {
    console.error(`종 소개 페이지가 낡음: ${[...old, ...extra, ...images].slice(0, 5).join(', ')}\nnode tools/species-pages.mjs로 다시 만드세요 (그림은 node tools/portraits.mjs)`);
    process.exit(1);
  }
  console.log(`종 소개 페이지 최신: ${ALL_SPECIES.length}종`);
} else {
  fs.mkdirSync(path.join(root, 'species'), { recursive: true });
  Object.entries(files).forEach(([f, text]) => fs.writeFileSync(path.join(root, f), text));
  console.log(`종 소개 페이지 ${ALL_SPECIES.length}종과 목록, sitemap.xml을 만들었습니다`);
}

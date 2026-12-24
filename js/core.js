// 상태, 점수 계산, 카드/비교/공존/전체 목록 렌더링
let currentHabitat = 'land';
let ACTIVE_KEYS = LAND_KEYS;
let currentMode = 'calc';
let savedSites = [];
let seasonTimer = null, seasonMonth = 0;

// ---- 전체 종 목록(282종) 검색/필터 ----
const MODELED_MAP = {};
ALL_SPECIES.forEach(sp=>{ MODELED_MAP[sp.name] = sp; });
// 전체 목록(멸종위기 야생생물)에 있는 종만 센다. 해양보호생물로만 지정된 종은 목록에 없다.
const MODELED_COUNT = FULL_SPECIES_LIST.filter(r=>MODELED_MAP[r.n]).length;

function initDirectory(){
  const classes = [...new Set(FULL_SPECIES_LIST.map(r=>r.c))];
  const sel = document.getElementById('dir-class');
  sel.innerHTML = '<option value="all">전체 분류군</option>' + classes.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  ['dir-search','dir-class','dir-grade'].forEach(id=>{
    document.getElementById(id).addEventListener('input', renderDirectory);
    document.getElementById(id).addEventListener('change', renderDirectory);
  });
  renderDirectory();
}

function renderDirectory(){
  const q = document.getElementById('dir-search').value.trim();
  const cls = document.getElementById('dir-class').value;
  const grade = document.getElementById('dir-grade').value;
  const rows = FULL_SPECIES_LIST.filter(r=>{
    if(q && !r.n.includes(q)) return false;
    if(cls!=='all' && r.c!==cls) return false;
    if(grade!=='all' && r.g!==grade) return false;
    return true;
  });
  document.getElementById('dir-summary').textContent = `${rows.length}종 표시 중 (전체 ${FULL_SPECIES_LIST.length}종 · 이 중 ${MODELED_COUNT}종은 적합도 계산 가능)`;
  document.getElementById('dir-tbody').innerHTML = rows.length ? rows.map(r=>{
    const modeled = MODELED_MAP[r.n];
    const link = modeled
      ? `<button class="dir-link" data-id="${escapeHtml(modeled.id)}">적합도 보기 →</button>`
      : `<span class="dir-none">–</span>`;
    return `<tr><td class="sp-cell">${escapeHtml(r.n)}</td><td>${escapeHtml(r.c)}</td><td><span class="grade-badge grade-${escapeHtml(r.g)}">${escapeHtml(r.g)}급</span></td><td>${link}</td></tr>`;
  }).join('') : `<tr><td colspan="4" style="text-align:center;color:var(--ink-soft);">검색 결과가 없습니다.</td></tr>`;
}

function jumpToSpecies(id){
  const sp = ALL_SPECIES.find(s=>s.id===id);
  if(!sp) return;
  if(sp.habitat !== currentHabitat) switchHabitat(sp.habitat);
  setTaxFilter({});
  switchMode('calc');
  toast(`${sp.name} 카드로 이동했습니다`);
  setTimeout(()=>{
    const ref = cardRefs[id];
    if(ref) ref.el.scrollIntoView({ behavior:'smooth', block:'center' });
  }, 200);
}

// ---- 과·속·종 분류 ----
// 계산기·지점 비교·디지털 트윈에 함께 적용된다. 빈 문자열이면 전체.
let taxFilter = { family:'', genus:'', species:'' };
let taxGrouped = false; // true면 계산기 카드를 과별로 묶는다
function taxOf(sp){
  const t = TAXONOMY[sp.id] || ['미분류','','미분류',''];
  return { family:t[0], familyLatin:t[1], genus:t[2], genusLatin:t[3] };
}
function matchesTax(sp){
  const t = taxOf(sp);
  return (!taxFilter.family || t.family===taxFilter.family)
    && (!taxFilter.genus || t.genus===taxFilter.genus)
    && (!taxFilter.species || sp.id===taxFilter.species);
}
function filteredSpecies(){ return activeSpecies().filter(matchesTax); }
function setTaxFilter(f){
  taxFilter = { family:f.family||'', genus:f.genus||'', species:f.species||'' };
  renderTaxBar();
}
// 상위 분류를 고르면 하위 목록이 그 안의 것만 남는다. 괄호 안은 종 수.
function renderTaxBar(){
  const all = activeSpecies();
  const byFamily = all.filter(sp=>!taxFilter.family || taxOf(sp).family===taxFilter.family);
  const byGenus = byFamily.filter(sp=>!taxFilter.genus || taxOf(sp).genus===taxFilter.genus);
  const fill = (id, allLabel, list, key, latinKey, value)=>{
    const groups = new Map();
    list.forEach(sp=>{ const t = taxOf(sp); const g = groups.get(t[key]) || { latin:t[latinKey], n:0 }; g.n++; groups.set(t[key], g); });
    const names = [...groups.keys()].sort((a,b)=>a.localeCompare(b,'ko'));
    const el = document.getElementById(id);
    el.innerHTML = `<option value="">${allLabel} (${names.length})</option>` + names.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)} ${escapeHtml(groups.get(n).latin)} (${groups.get(n).n}종)</option>`).join('');
    el.value = value;
  };
  fill('tax-family', '전체 과', all, 'family', 'familyLatin', taxFilter.family);
  fill('tax-genus', '전체 속', byFamily, 'genus', 'genusLatin', taxFilter.genus);
  const spSel = document.getElementById('tax-species');
  spSel.innerHTML = `<option value="">전체 종 (${byGenus.length})</option>` + [...byGenus].sort((a,b)=>a.name.localeCompare(b.name,'ko')).map(sp=>`<option value="${escapeHtml(sp.id)}">${escapeHtml(sp.name)}</option>`).join('');
  spSel.value = taxFilter.species;
  const active = !!(taxFilter.family || taxFilter.genus || taxFilter.species);
  document.getElementById('tax-reset').disabled = !active;
}
function onTaxChange(level, value){
  const f = Object.assign({}, taxFilter, { [level]:value });
  if(level==='family'){ f.genus = ''; f.species = ''; }
  if(level==='genus') f.species = '';
  setTaxFilter(f);
  render();
}

// ---- 디지털 트윈 분류군 필터 ----
let twinClassFilter = new Set();
function toggleTwinClass(c){
  if(twinClassFilter.has(c)) twinClassFilter.delete(c); else twinClassFilter.add(c);
  document.querySelectorAll('.twin-chip').forEach(btn=>{
    btn.classList.toggle('active', twinClassFilter.has(btn.dataset.cls));
  });
  if(currentMode==='twin') render();
}

function clamp01(x){ return Math.max(0, Math.min(1, x)); }
function escapeHtml(str){ return String(str).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function factorScore(value, def){
  if(def.type === 'range'){
    if(value >= def.lo && value <= def.hi) return 1;
    const below = value < def.lo;
    const d = below ? def.lo - value : value - def.hi;
    return clamp01(1 - d / (below && def.softLo ? def.softLo : def.softness));
  } else {
    const d = Math.abs(value - def.target);
    return clamp01(1 - d / def.tol);
  }
}

// 생존 한계(limits)를 얼마나 벗어났는지. 1이면 감점 없음, 0이면 살 수 없는 조건
function limitValue(l, inputs){ return clamp01((inputs[l.key] - l.zero) / (l.full - l.zero)); }
function limitGate(sp, inputs){
  let gate = 1, by = null;
  (sp.limits || []).forEach(l=>{
    const g = limitValue(l, inputs);
    if(g < gate){ gate = g; by = l; }
  });
  return { gate, by };
}

function scoreSpecies(sp, inputs){
  let sum = 0, wsum = 0;
  const perFactor = {};
  Object.keys(sp.factors).forEach(f=>{
    const def = sp.factors[f];
    const w = def.weight || 1;
    const s = factorScore(inputs[f], def);
    perFactor[f] = s;
    sum += s * w;
    wsum += w;
  });
  const { gate, by } = limitGate(sp, inputs);
  return { total: Math.round((sum/wsum)*gate*100), perFactor, gate, limitedBy: by };
}

function verdict(score){
  if(score >= 80) return {text:'매우 적합', color:'var(--sage-deep)'};
  if(score >= 60) return {text:'적합', color:'var(--sage)'};
  if(score >= 40) return {text:'보통', color:'var(--amber)'};
  return {text:'부적합', color:'var(--rust)'};
}
function barColor(score){
  if(score>=80) return 'var(--sage-deep)';
  if(score>=60) return 'var(--sage)';
  if(score>=40) return 'var(--amber)';
  return 'var(--rust)';
}
function barColorHex(score){
  if(score>=80) return 0x3E5A3E;
  if(score>=60) return 0x5F7A5A;
  if(score>=40) return 0xB4753A;
  return 0x9C4B3D;
}

// 받침이 있으면 '을', 없으면 '를'
function withObjectParticle(word){
  return word + ((word.charCodeAt(word.length-1) - 0xAC00) % 28 ? '을' : '를');
}
function withSubjectParticle(word){
  return word + ((word.charCodeAt(word.length-1) - 0xAC00) % 28 ? '이' : '가');
}
function idealOf(def){ return def.type === 'range' ? (def.lo+def.hi)/2 : def.target; }
function limitText(l, inputs){
  return `${withSubjectParticle(LABELS[l.key])} 생존 한계${limitValue(l, inputs) === 0 ? '를 벗어났어요' : '에 가까워요'}`;
}
// 생존 한계에 걸린 변수부터 안내한다. 하나만 바꿔도 점수가 오르지 않으면 걸린 변수를 모두 바꾼 점수를 보여준다
function recommendLimit(sp, inputs, limitedBy, total){
  const fix = list=>{
    const next = Object.assign({}, inputs);
    list.forEach(l=>{ next[l.key] = sp.factors[l.key] ? idealOf(sp.factors[l.key]) : l.full; });
    return scoreSpecies(sp, next).total;
  };
  const one = fix([limitedBy]);
  if(one - total >= 2){
    const dir = limitedBy.full > limitedBy.zero ? '높이면' : '낮추면';
    return `${limitText(limitedBy, inputs)}. ${withObjectParticle(LABELS[limitedBy.key])} ${dir} ${total}점에서 ${one}점까지 오를 수 있어요`;
  }
  const all = sp.limits.filter(l=>limitValue(l, inputs) < 1);
  const gain = fix(all);
  if(all.length < 2 || gain - total < 2) return `${limitText(limitedBy, inputs)}.`;
  return `${all.map(l=>limitText(l, inputs)).join('. ')}. 함께 바꾸면 ${total}점에서 ${gain}점까지 오를 수 있어요`;
}
function recommend(sp, inputs, perFactor, total, limitedBy){
  if(limitedBy) return recommendLimit(sp, inputs, limitedBy, total);
  const keys = Object.keys(sp.factors);
  let worst = keys[0];
  keys.forEach(k=>{ if(perFactor[k] < perFactor[worst]) worst = k; });
  if(perFactor[worst] > 0.92) return null;
  const def = sp.factors[worst];
  const idealValue = idealOf(def);
  const cur = inputs[worst];
  if(Math.abs(idealValue-cur) < 0.5) return null;
  const dir = idealValue > cur ? '높이면' : '낮추면';
  const inputs2 = Object.assign({}, inputs, {[worst]: idealValue});
  const newTotal = scoreSpecies(sp, inputs2).total;
  if(newTotal - total < 2) return null;
  return `${withObjectParticle(LABELS[worst])} ${dir} ${total}점에서 ${newTotal}점까지 오를 수 있어요`;
}

function sensitivity(sp, inputs){
  // 한계에만 있는 변수(예: 꾸구리의 수온)도 지금 점수를 움직이면 함께 보여준다
  const limitOnly = (sp.limits || []).map(l=>l.key).filter(k=>!(k in sp.factors));
  return [...Object.keys(sp.factors), ...limitOnly].map(k=>{
    const step = SENS_STEP[k] || 1;
    const up = scoreSpecies(sp, Object.assign({}, inputs, {[k]: inputs[k]+step})).total;
    const down = scoreSpecies(sp, Object.assign({}, inputs, {[k]: inputs[k]-step})).total;
    return { key:k, sens: Math.abs(up-down)/2 };
  }).filter(s=>s.sens > 0 || s.key in sp.factors).sort((a,b)=>b.sens-a.sens);
}

function readInputs(){
  const inputs = {};
  ACTIVE_KEYS.forEach(f=>{ inputs[f] = Number(document.getElementById(f).value); });
  return inputs;
}

// 슬라이더 값이 실제로 뜻하는 것. 기준점 사이면 가까운 쪽(같으면 낮은 쪽)에 "약"을 붙인다
function anchorText(key, v){
  const list = SCALE_ANCHORS[key].anchors;
  // 하상은 bedName()의 이름과 구간을 그대로 쓰고 입자 크기만 덧붙인다
  if(key === 'bed') return { text: list.find(a=>a.label.startsWith(bedName(v) + ',')).label.split(', ')[1], own:false };
  const near = list.reduce((a,b)=>Math.abs(b.v-v) < Math.abs(a.v-v) ? b : a);
  return { text: near.v === v ? near.label : '약 ' + near.label.replace('약 ', ''), own: !!near.own };
}
function updateAnchors(inputs){
  ACTIVE_KEYS.filter(k=>SCALE_ANCHORS[k].anchors).forEach(k=>{
    const a = anchorText(k, inputs[k]), input = document.getElementById(k);
    let el = document.getElementById('a-' + k);
    if(!el){
      input.insertAdjacentHTML('afterend', `<div class="field-now" id="a-${k}"></div>`);
      el = document.getElementById('a-' + k);
      input.setAttribute('aria-describedby', el.id);
    }
    el.innerHTML = `${escapeHtml(a.text)}${a.own ? ' <span class="src-level">자체 기준</span>' : ''}`;
  });
}

function updateLabels(inputs){
  updateAnchors(inputs);
  if(currentHabitat === 'fresh'){
    document.getElementById('v-fwtemp').textContent = Math.round(inputs.fwtemp) + '°C';
    document.getElementById('v-fdepth').textContent = inputs.fdepth + 'cm';
    document.getElementById('v-flow').textContent = inputs.flow + 'cm/s';
    document.getElementById('v-bed').textContent = bedName(inputs.bed);
    document.getElementById('v-plant').textContent = inputs.plant;
    document.getElementById('v-fdist').textContent = inputs.fdist;
  } else if(currentHabitat === 'land'){
    // 계절 재생 중에는 소수 값이 들어오므로 표시만 반올림
    document.getElementById('v-temp').textContent = Math.round(inputs.temp) + '°C';
    document.getElementById('v-hum').textContent = Math.round(inputs.hum) + '%';
    document.getElementById('v-water').textContent = inputs.water;
    document.getElementById('v-veg').textContent = inputs.veg;
    document.getElementById('v-food').textContent = inputs.food;
    document.getElementById('v-dist').textContent = inputs.dist;
    document.getElementById('v-elev').textContent = inputs.elev;
  } else {
    document.getElementById('v-wtemp').textContent = Math.round(inputs.wtemp) + '°C';
    document.getElementById('v-sal').textContent = inputs.sal + '‰';
    document.getElementById('v-depth').textContent = inputs.depth;
    document.getElementById('v-oxy').textContent = inputs.oxy + 'mg/L';
    document.getElementById('v-turb').textContent = inputs.turb;
    document.getElementById('v-mfood').textContent = inputs.mfood;
    document.getElementById('v-mdist').textContent = inputs.mdist;
  }
}

function bedName(v){ return v<1?'펄':v<3?'모래':v<5?'잔자갈':v<7?'자갈':v<9?'호박돌':'큰바위'; }
function interpret(inputs){
  if(currentHabitat === 'fresh'){
    const t = inputs.fwtemp<10?'찬':inputs.fwtemp<20?'서늘한':'따뜻한';
    const dp = inputs.fdepth<40?'얕은':inputs.fdepth<100?'중간 깊이의':'깊은';
    const f = inputs.flow<20?'소':inputs.flow<60?'여울':'급여울';
    const p = inputs.plant<3?'수초가 적은':inputs.plant<7?'수초가 있는':'수초가 우거진';
    const d = inputs.fdist<3?'자연 하천':inputs.fdist<7?'사람의 손길이 닿은 하천':'개발이 진행된 하천';
    return `${t} 물이 흐르는 ${dp} ${f}, 바닥은 ${bedName(inputs.bed)}이며 ${p} ${d}입니다.`;
  }
  if(currentHabitat === 'land'){
    const t = inputs.temp<0?'한랭':inputs.temp<15?'냉량':inputs.temp<25?'온화':'고온';
    const h = inputs.hum<40?'건조':inputs.hum<70?'적습':'다습';
    const v = inputs.veg<3?'개활지':inputs.veg<7?'혼효림':'울창한 숲';
    const e = inputs.elev<3?'저지대':inputs.elev<7?'구릉지':'고산지대';
    const d = inputs.dist<3?'인적 드문':inputs.dist<7?'인간 활동이 있는':'인간 활동이 활발한';
    return `${t}하고 ${h}한, ${d} ${e}의 ${v} 환경입니다.`;
  } else {
    const t = inputs.wtemp<8?'한랭한':inputs.wtemp<18?'냉온대':inputs.wtemp<24?'온대':'아열대성';
    const s = inputs.sal<15?'저염':inputs.sal<30?'기수':'외해성 고염';
    const dp = inputs.depth<3?'조간대':inputs.depth<7?'연안':'외해';
    const tb = inputs.turb<3?'맑은':inputs.turb<7?'약간 탁한':'탁한';
    const d = inputs.mdist<3?'선박 통행이 적은':inputs.mdist<7?'어업 활동이 있는':'선박·어업이 활발한';
    return `${t} ${s} 수역의 ${d} ${dp} ${tb} 환경입니다.`;
  }
}

const cardsEl = document.getElementById('cards');
const cardRefs = {};
let lastScores = {};

// 근거 한 줄 + 링크. also가 있으면 뒷받침하는 두 번째 근거를 이어 붙인다
function srcHtml(src){
  const one = s=>`${escapeHtml(s.text)} <a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">출처</a>${s.level ? ` <span class="src-level">${escapeHtml(s.level)}</span>` : ''}`;
  return one(src) + (src.also ? '<br>' + one(src.also) : '');
}
function buildCard(sp){
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.id = sp.id;

  const keys = Object.keys(sp.factors);
  const tax = taxOf(sp);
  const breakdown = keys.map(f =>
    `<div class="factor"><div class="factor-track"><div class="factor-fill" data-f="${f}" style="height:0%"></div></div><div class="factor-label">${LABELS[f]}</div></div>`
  ).join('');

  card.innerHTML = `
    <div class="card-top">
      <div class="card-name"><div class="tag-name">${escapeHtml(sp.name)}</div><div class="tag-latin">${escapeHtml(sp.latin)}</div></div>
      <div class="card-score"><span class="score-num">0</span><span class="score-max">점</span><div class="verdict">–</div></div>
    </div>
    <div class="score-bar"><div class="score-bar-fill" style="width:0%"></div></div>
    <div class="breakdown">${breakdown}</div>
    <div class="recommend"></div>
    <details class="card-more"><summary>자세히 보기</summary>
      <dl class="card-facts">
        <div><dt>순위</dt><dd class="rank"></dd></div>
        <div><dt>분류</dt><dd>${escapeHtml(tax.family)} · ${escapeHtml(tax.genus)}</dd></div>
        ${sp.status ? `<div><dt>등급</dt><dd>${escapeHtml(sp.status)}</dd></div>` : ''}
        ${sp.src ? `<div><dt>자료</dt><dd class="src-text">${srcHtml(sp.src)}</dd></div>` : ''}
        ${NO_SOURCE[sp.id] ? `<div><dt>참고</dt><dd>${NO_SOURCE[sp.id].map(k=>LABELS[k]).join(', ')} 값은 근거 자료 없음</dd></div>` : ''}
      </dl>
      <div class="sens-title">점수에 영향이 큰 변수</div>
      <div class="sens-list"></div>
    </details>
  `;
  cardsEl.appendChild(card);

  const factorFills = {};
  keys.forEach(f=>{ factorFills[f] = card.querySelector(`.factor-fill[data-f="${f}"]`); });

  cardRefs[sp.id] = {
    el: card,
    scoreNum: card.querySelector('.score-num'),
    scoreBarFill: card.querySelector('.score-bar-fill'),
    verdict: card.querySelector('.verdict'),
    rank: card.querySelector('.rank'),
    recommend: card.querySelector('.recommend'),
    sensList: card.querySelector('.sens-list'),
    factorFills,
  };
  lastScores[sp.id] = 0;
}

function initCards(list){
  cardsEl.innerHTML = '';
  Object.keys(cardRefs).forEach(k=>delete cardRefs[k]);
  lastScores = {};
  list.forEach(buildCard);
  // 과별로 묶어 볼 때 쓰는 제목. 점수순일 때는 숨긴다.
  [...new Set(list.map(sp=>taxOf(sp).family))].forEach(f=>{
    const h = document.createElement('h3');
    h.className = 'tax-head';
    h.dataset.family = f;
    cardsEl.appendChild(h);
  });
}

function animateNumber(el, from, to, duration){
  // 계절 재생처럼 매 프레임 render()가 불리면 애니메이션이 겹쳐 쌓이므로 이전 것을 취소한다
  if(el._numRaf){ cancelAnimationFrame(el._numRaf); el._numRaf = null; }
  if(from === to){ el.textContent = to; return; }
  const startTime = performance.now();
  function step(now){
    const p = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(from + (to - from) * eased);
    el._numRaf = p < 1 ? requestAnimationFrame(step) : null;
  }
  el._numRaf = requestAnimationFrame(step);
}

function activeSpecies(){ return HABITATS[currentHabitat].species; }

function renderCalc(inputs){
  const results = filteredSpecies().map(sp => ({ sp, ...scoreSpecies(sp, inputs) })).sort((a,b)=> b.total - a.total);
  const shown = new Set(results.map(r=>r.sp.id));
  Object.values(cardRefs).forEach(ref=>{ ref.el.style.display = shown.has(ref.el.dataset.id) ? '' : 'none'; });

  // 과별 묶음: 최고 점수가 높은 과부터, 과 안에서는 속끼리 모아 점수순
  const order = {};
  const families = [...new Set(results.map(r=>taxOf(r.sp).family))];
  let pos = 0;
  if(taxGrouped){
    families.forEach(f=>{
      const members = results.filter(r=>taxOf(r.sp).family===f);
      const genera = [...new Set(members.map(r=>taxOf(r.sp).genus))];
      order['f:'+f] = pos++;
      members.sort((a,b)=>genera.indexOf(taxOf(a.sp).genus) - genera.indexOf(taxOf(b.sp).genus) || b.total - a.total)
        .forEach(r=>{ order[r.sp.id] = pos++; });
    });
  } else results.forEach(r=>{ order[r.sp.id] = pos++; });
  cardsEl.querySelectorAll('.tax-head').forEach(h=>{
    const f = h.dataset.family;
    const members = results.filter(r=>taxOf(r.sp).family===f);
    h.style.display = taxGrouped && members.length ? '' : 'none';
    if(!members.length) return;
    h.style.order = order['f:'+f] || 0;
    h.textContent = `${f} ${taxOf(members[0].sp).familyLatin} · ${new Set(members.map(r=>taxOf(r.sp).genus)).size}속 ${members.length}종`;
  });

  const top = results[0];
  document.getElementById('summary-line').textContent = `최고 적합종: ${top.sp.name} (${top.total}점)`;

  const firstRects = {};
  Object.values(cardRefs).forEach(ref=>{ firstRects[ref.el.dataset.id] = ref.el.getBoundingClientRect(); });

  results.forEach((r, i)=>{
    const ref = cardRefs[r.sp.id];
    const v = verdict(r.total);
    const color = barColor(r.total);

    ref.el.style.order = order[r.sp.id];
    ref.el.style.borderColor = i===0 ? 'var(--sage)' : 'var(--line)';
    ref.rank.textContent = `${i+1}위 · ${r.sp.code}`;

    animateNumber(ref.scoreNum, lastScores[r.sp.id], r.total, 500);
    lastScores[r.sp.id] = r.total;

    ref.scoreBarFill.style.width = r.total + '%';
    ref.scoreBarFill.style.background = color;
    ref.verdict.textContent = v.text;
    ref.verdict.style.color = v.color;

    Object.keys(r.perFactor).forEach(f=>{
      const pct = Math.round(r.perFactor[f]*100);
      ref.factorFills[f].style.height = pct + '%';
      ref.factorFills[f].style.background = barColor(pct);
    });

    const rec = recommend(r.sp, inputs, r.perFactor, r.total, r.limitedBy);
    ref.recommend.textContent = rec || '지금 조건에서는 더 오를 여지가 크지 않아요';

    const sens = sensitivity(r.sp, inputs);
    ref.sensList.innerHTML = sens.map(s=>
      `<div class="sens-row"><span>${LABELS[s.key]}</span><div class="sens-bar"><div style="width:${Math.min(100, s.sens*8)}%"></div></div></div>`
    ).join('');
  });

  requestAnimationFrame(()=>{
    Object.values(cardRefs).forEach(ref=>{
      const id = ref.el.dataset.id;
      const last = firstRects[id];
      if(!last) return;
      const now = ref.el.getBoundingClientRect();
      const dx = last.left - now.left, dy = last.top - now.top;
      if(dx || dy){
        ref.el.style.transition = 'none';
        ref.el.style.transform = `translate(${dx}px, ${dy}px)`;
        requestAnimationFrame(()=>{
          ref.el.style.transition = 'transform .4s ease, border-color .2s ease, box-shadow .2s ease';
          ref.el.style.transform = '';
        });
      }
    });
  });
}

function renderCompare(){
  const sites = savedSites.filter(s=>s.habitat===currentHabitat);
  const species = filteredSpecies();
  const wrap = document.getElementById('compare-table-wrap');
  document.getElementById('summary-line').textContent = sites.length ? `${sites.length}개 지점 비교 중` : '';

  if(sites.length===0){
    wrap.innerHTML = `<p class="empty-note">저장된 지점이 없습니다. 왼쪽 패널에서 조건을 조정한 뒤 “이 조건을 지점으로 저장”을 눌러보세요. 여러 지점을 저장하면 종별 점수를 나란히 비교할 수 있습니다.</p>`;
    return;
  }
  let html = '<div class="compare-scroll"><table class="compare-table"><thead><tr><th>종</th>';
  sites.forEach(s=>{
    html += `<th>${escapeHtml(s.name)}<button class="site-x" data-id="${escapeHtml(s.id)}" title="삭제" aria-label="${escapeHtml(s.name)} 지점 삭제">×</button></th>`;
  });
  html += '</tr></thead><tbody>';
  species.forEach(sp=>{
    html += `<tr><td class="sp-cell">${escapeHtml(sp.name)}</td>`;
    sites.forEach(s=>{
      const sc = scoreSpecies(sp, s.inputs).total;
      const v = verdict(sc);
      html += `<td style="color:${v.color}">${sc}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table></div>';
  wrap.innerHTML = html;
}

function renderCoexist(inputs){
  const species = activeSpecies();
  const selA = document.getElementById('coexist-a');
  const selB = document.getElementById('coexist-b');
  if(selA.dataset.habitat !== currentHabitat){
    const opts = [...new Set(species.map(sp=>taxOf(sp).family))].map(f=>
      `<optgroup label="${escapeHtml(f)}">` + species.filter(sp=>taxOf(sp).family===f).map(sp=>`<option value="${escapeHtml(sp.id)}">${escapeHtml(sp.name)}</option>`).join('') + '</optgroup>').join('');
    selA.innerHTML = opts; selB.innerHTML = opts;
    selA.value = species[0].id;
    selB.value = species[1] ? species[1].id : species[0].id;
    selA.dataset.habitat = currentHabitat; selB.dataset.habitat = currentHabitat;
  }
  const spA = species.find(s=>s.id===selA.value) || species[0];
  const spB = species.find(s=>s.id===selB.value) || species[1] || species[0];

  const rA = scoreSpecies(spA, inputs);
  const rB = scoreSpecies(spB, inputs);
  const coexistScore = Math.round(Math.min(rA.total, rB.total)*0.6 + (rA.total+rB.total)/2*0.4);
  const v = verdict(coexistScore);

  const keys = Object.keys(spA.factors).filter(k=>k in spB.factors); // 두 종 모두 근거가 있는 변수만 비교
  const conflicts = keys.map(k=>({key:k, diff: Math.abs(rA.perFactor[k]-rB.perFactor[k])}))
    .sort((a,b)=>b.diff-a.diff).slice(0,3);

  document.getElementById('summary-line').textContent = `${spA.name} × ${spB.name} 동시 서식 가능성`;

  document.getElementById('coexist-result').innerHTML = `
    <div class="coexist-card">
      <div class="coexist-pair">
        <div class="coexist-sp"><span class="tag-name">${escapeHtml(spA.name)}</span><div class="score-num" style="color:${barColor(rA.total)}">${rA.total}</div></div>
        <div class="coexist-x">×</div>
        <div class="coexist-sp"><span class="tag-name">${escapeHtml(spB.name)}</span><div class="score-num" style="color:${barColor(rB.total)}">${rB.total}</div></div>
      </div>
      <div class="coexist-combined">
        <div class="combined-label">동시 서식 적합도</div>
        <div class="combined-num" style="color:${v.color}">${coexistScore}</div>
        <div class="combined-verdict">${v.text}</div>
      </div>
      <div class="conflict-title">조건 격차가 가장 큰 요소</div>
      ${conflicts.map(c=>`<div class="conflict-row"><span>${LABELS[c.key]}</span><span>${escapeHtml(spA.name)} ${Math.round(rA.perFactor[c.key]*100)}점 · ${escapeHtml(spB.name)} ${Math.round(rB.perFactor[c.key]*100)}점</span></div>`).join('')}
    </div>`;
}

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
  document.getElementById('dir-guild').innerHTML = '<option value="all">전체 먹이 유형</option>' + Object.keys(PREY_GUILDS).sort((a,b)=>a.localeCompare(b,'ko')).map(g=>`<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('') + '<option value="none">식물·해조류·버섯</option>';
  ['dir-search','dir-class','dir-grade','dir-guild'].forEach(id=>{
    document.getElementById(id).addEventListener('input', renderDirectory);
    document.getElementById(id).addEventListener('change', renderDirectory);
  });
  renderDirectory();
}

// 화면의 목록과 PDF가 같은 조건을 쓴다
let modeledOnly = false; // 적합도를 계산할 수 있는 종만 보기
function toggleModeledOnly(){
  modeledOnly = !modeledOnly;
  const btn = document.getElementById('dir-modeled');
  btn.classList.toggle('active', modeledOnly);
  btn.setAttribute('aria-pressed', String(modeledOnly));
  renderDirectory();
}
function directoryRows(){
  const q = document.getElementById('dir-search').value.trim();
  const cls = document.getElementById('dir-class').value;
  const grade = document.getElementById('dir-grade').value;
  const guild = document.getElementById('dir-guild').value;
  return FULL_SPECIES_LIST.filter(r=>{
    if(modeledOnly && !MODELED_MAP[r.n]) return false;
    if(q && !r.n.includes(q)) return false;
    if(cls!=='all' && r.c!==cls) return false;
    if(grade!=='all' && r.g!==grade) return false;
    if(guild!=='all' && (PREY_BY_NAME[r.n].guild || 'none')!==guild) return false;
    return true;
  });
}
function renderDirectory(){
  const rows = directoryRows();
  document.getElementById('dir-summary').textContent = `${rows.length}종 표시 중 (전체 ${FULL_SPECIES_LIST.length}종 · 이 중 ${MODELED_COUNT}종은 적합도 계산 가능)`;
  document.getElementById('dir-tbody').innerHTML = rows.length ? rows.map(r=>{
    const modeled = MODELED_MAP[r.n];
    const link = modeled
      ? `<button class="dir-link" data-id="${escapeHtml(modeled.id)}" aria-label="${escapeHtml(r.n)} 적합도 보기"><span class="dir-link-long">적합도 </span>보기 →</button>`
      : `<span class="dir-none">–</span>`;
    return `<tr><td class="sp-cell">${modeled ? `${portraitHtml(modeled, 'portrait-small')}<a class="dir-name" href="/species/${escapeHtml(modeled.id)}.html">${escapeHtml(r.n)}</a>` : escapeHtml(r.n)}${preyDetailsHtml(r.n)}</td><td>${escapeHtml(r.c)}</td><td><span class="grade-badge grade-${escapeHtml(r.g)}">${escapeHtml(r.g)}급</span></td><td>${link}</td></tr>`;
  }).join('') : `<tr><td colspan="4" style="text-align:center;color:var(--ink-soft);">검색 결과가 없습니다.</td></tr>`;
}

// openMore: 카드의 '자세히 보기'까지 펼친다
function jumpToSpecies(id, openMore){
  const sp = ALL_SPECIES.find(s=>s.id===id);
  if(!sp) return;
  if(sp.habitat !== currentHabitat) switchHabitat(sp.habitat);
  setTaxFilter({});
  switchMode('calc');
  toast(`${sp.name} 카드로 이동했습니다`);
  setTimeout(()=>{
    const ref = cardRefs[id];
    if(!ref) return;
    const more = openMore && ref.el.querySelector('.card-more');
    if(more){ more.open = true; more.querySelector('summary').focus({ preventScroll:true }); }
    ref.el.scrollIntoView({ behavior:'smooth', block:openMore ? 'start' : 'center' });
  }, 200);
}

// ---- 과·속·종 분류 ----
// 계산기·지점 비교·디지털 트윈에 함께 적용된다. 빈 문자열이면 전체.
let taxFilter = { family:'', genus:'', species:'' };
let trustSort = false; // true면 계산기 카드를 신뢰도 높은 순(같으면 점수순)으로 놓는다. 순위 숫자는 점수 기준 그대로이고, 참고로만 보는 종은 순위 없이 맨 아래
let taxGrouped = false; // true면 계산기 카드를 과별로 묶는다
function taxOf(sp){
  const t = TAXONOMY[sp.id] || ['미분류','','미분류',''];
  return { family:t[0], familyLatin:t[1], genus:t[2], genusLatin:t[3] };
}

// ---- 신뢰도 ----
// 점수에 쓴 값 중 자료로 뒷받침되는 비율(가중치 반영). 0.6과 0.3, 경향을 절반으로 세는 규칙은 이 사이트가 정한 값.
const BASIS_VALUE = { '수치':1, '경향':0.5, '없음':0 };
const CONFIDENCE_ORDER = ['낮음','보통','높음'];
function confidence(sp){
  const defs = Object.values(sp.factors);
  let w = 0, s = 0;
  defs.forEach(d=>{ const x = d.weight || 1; w += x; s += x * (BASIS_VALUE[d.basis] || 0); });
  const ratio = s / w;
  const backed = defs.filter(d=>BASIS_VALUE[d.basis]).length;
  let level = ratio >= 0.6 ? '높음' : ratio >= 0.3 ? '보통' : '낮음';
  if(backed <= 2 && level === '높음') level = '보통'; // 근거 변수가 2개 이하면 '높음'을 주지 않는다
  // 근거끼리 어긋나는 종은 정해 둔 단계(confCap)보다 높이지 않는다
  const cap = sp.confCap, capped = !!cap && CONFIDENCE_ORDER.indexOf(level) > CONFIDENCE_ORDER.indexOf(cap.level);
  if(capped) level = cap.level;
  if(sp.lack) level = '낮음'; // 값을 뒷받침할 자료가 없는 종은 순위와 최고 적합종에서 뺀다
  return { level, ratio, backed, used: defs.length, why: cap ? cap.why : '' };
}
function lowerConfidence(a, b){
  return CONFIDENCE_ORDER[Math.min(CONFIDENCE_ORDER.indexOf(confidence(a).level), CONFIDENCE_ORDER.indexOf(confidence(b).level))];
}
// 근거 있는 변수가 하나도 없는 종은 점수, 등급, 막대, 개선 문구를 어디에도 보여주지 않고 '근거 부족'만 적는다
function noBasis(sp){ return !confidence(sp).backed; }
const LACK_TEXT = '근거 부족';
function scoreText(sp, total){ return noBasis(sp) ? LACK_TEXT : `${total}점`; }
// 계산에 쓰는 변수가 2개 이하인 종은 몇 가지만 맞아도 점수가 높아진다. 점수는 그대로 두고 순위와 최고 적합종에서만 뺀다. 2개는 이 사이트가 정한 값
const FEW_MAX = 2, FEW_TEXT = '변수가 적어 참고용';
function fewVars(sp){ return Object.keys(sp.factors).length <= FEW_MAX; }
// 점수를 참고로만 보는 종. 카드, 트윈, 지도, PDF, CSV가 모두 이 판단을 쓴다
function isRef(sp){ return confidence(sp).level === '낮음' || fewVars(sp); }
function confText(sp){ return `신뢰도 ${confidence(sp).level}${fewVars(sp) ? ` · ${FEW_TEXT}` : ''}`; }
function confTagHtml(sp){ return `<span class="conf-tag">신뢰도 ${confidence(sp).level}</span>${fewVars(sp) ? `<span class="conf-tag">${FEW_TEXT}</span>` : ''}`; }
function refReason(sp){ return [lowReason(sp), fewVars(sp) && `${FEW_TEXT}. 계산에 쓰는 변수가 ${Object.keys(sp.factors).length}개뿐이라 순위에 넣지 않았어요`].filter(Boolean).join('. '); }
// 참고로만 보는 종은 점수가 높아도 좋은 곳처럼 보이지 않게 회색으로 칠한다
function toneOf(sp, score){ return isRef(sp) ? 'var(--ink-soft)' : barColor(score); }
// 신뢰도가 낮은 까닭 한 줄. 데이터에 적힌 근거 상태만 옮긴다
function lowReason(sp){
  const conf = confidence(sp);
  if(conf.level !== '낮음') return '';
  if(sp.lack) return `${sp.lack}. 그래서 점수를 보여주지 않아요`;
  if(conf.why) return `${conf.why}. 그래서 신뢰도를 낮췄어요`;
  const none = Object.keys(sp.factors).filter(k=>sp.factors[k].basis === '없음').map(k=>LABELS[k]);
  return `${withObjectParticle(none.join(', '))} 뒷받침하는 자료를 찾지 못해 신뢰도가 낮아요`;
}
let trustedOnly = false; // true면 신뢰도 보통 이상인 종만 보여준다 (공존 분석은 제외)
function passesTrust(sp){ return !trustedOnly || confidence(sp).level !== '낮음'; }
function setTrustedOnly(on){
  trustedOnly = on;
  const btn = document.getElementById('trust-filter');
  btn.classList.toggle('active', on);
  btn.setAttribute('aria-pressed', String(on));
}
function toggleTrust(){
  setTrustedOnly(!trustedOnly);
  setTaxFilter(filteredSpecies().length ? taxFilter : {}); // 고른 과·속·종이 모두 걸러지면 분류를 푼다
  render();
}
// 순위는 신뢰도 '보통' 이상이고 변수가 3개 이상인 종에만 매긴다. 나머지는 점수가 높아도 참고로만 보여준다. 계산기·트윈·지도·PDF·CSV가 모두 이 결과를 쓴다
function rankSpecies(inputs, list = filteredSpecies()){
  const all = list.map(sp=>({ sp, ...scoreSpecies(sp, inputs) })).sort((a,b)=>b.total-a.total);
  const refs = all.filter(r=>isRef(r.sp));
  return { ranked:all.filter(r=>!isRef(r.sp)), refs:[...refs.filter(r=>!noBasis(r.sp)), ...refs.filter(r=>noBasis(r.sp))] };
}
function topLine({ ranked }){
  const top = ranked[0];
  if(!top) return '순위를 매긴 종이 없어요';
  return top.total === 0 ? '순위를 매긴 종 중에는 이 조건에 맞는 종이 없어요' : `최고 적합종: ${top.sp.name} (${top.total}점 · 신뢰도 ${confidence(top.sp).level})`;
}
function matchesTax(sp){
  const t = taxOf(sp);
  return (!taxFilter.family || t.family===taxFilter.family)
    && (!taxFilter.genus || t.genus===taxFilter.genus)
    && (!taxFilter.species || sp.id===taxFilter.species)
    && passesTrust(sp);
}
function filteredSpecies(){ return activeSpecies().filter(matchesTax); }
function setTaxFilter(f){
  taxFilter = { family:f.family||'', genus:f.genus||'', species:f.species||'' };
  if(trustedOnly && !filteredSpecies().length) setTrustedOnly(false); // 다른 곳에서 신뢰도 낮은 종을 바로 열었을 때
  renderTaxBar();
}
// 상위 분류를 고르면 하위 목록이 그 안의 것만 남는다. 괄호 안은 종 수.
function renderTaxBar(){
  const all = activeSpecies().filter(passesTrust);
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
  // 트윈에서는 접혀 있으므로 지금 걸린 조건을 제목 옆에 적는다
  const picked = [taxFilter.species ? (activeSpecies().find(s=>s.id === taxFilter.species) || {}).name : taxFilter.genus || taxFilter.family, trustedOnly && '신뢰도 보통 이상'].filter(Boolean);
  document.getElementById('tax-picked').textContent = picked.length ? picked.join(', ') : '모든 종';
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
// 변수가 늘기 전에 저장한 지점에는 새 변수의 값이 없다. 그때는 기본값으로 계산한다
function inputOf(sp, inputs, key){ return Number.isFinite(inputs[key]) ? inputs[key] : HABITATS[sp.habitat].defaults[key]; }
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
    const s = factorScore(inputOf(sp, inputs, f), def);
    perFactor[f] = s;
    sum += s * w;
    wsum += w;
  });
  const { gate, by } = limitGate(sp, inputs);
  return { total: Math.round((sum/wsum)*gate*100), perFactor, gate, limitedBy: by };
}

// 점수 범위: 근거가 없는 변수와 재지 않아 기본값을 쓴 변수(unknown)의 점수만 0점과 1점으로 바꿔 본 최저점과 최고점. 점수는 변수 점수에 비례해 오르므로 양 끝만 보면 된다.
// 나머지 변수의 점수와 생존 한계 감점은 scoreSpecies()가 낸 값을 그대로 쓴다. 통계적 신뢰구간이 아니다
function scoreRange(sp, result, unknown = []){
  const keys = Object.keys(sp.factors), none = keys.filter(k=>!BASIS_VALUE[sp.factors[k].basis] || unknown.includes(k));
  if(!none.length || noBasis(sp)) return null;
  const at = v=>{
    let sum = 0, wsum = 0;
    keys.forEach(k=>{ const w = sp.factors[k].weight || 1; sum += (none.includes(k) ? v : result.perFactor[k]) * w; wsum += w; });
    return Math.round((sum/wsum)*result.gate*100);
  };
  return { low: at(0), high: at(1) };
}
function rangeText(range){
  if(!range) return '';
  return range.low === range.high ? `근거가 없거나 재지 않은 변수가 달라도 ${range.low}점` : `근거가 없거나 재지 않은 변수에 따라 ${range.low}~${range.high}점`;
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
  if(score>=60) return 0x536E4E;
  if(score>=40) return 0x8F5A26;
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

// 슬라이더 값이 실제로 뜻하는 것. 기준점 사이면 양쪽 기준점을 함께 보여준다
function anchorText(key, v){
  const list = SCALE_ANCHORS[key].anchors;
  // 하상은 bedName()의 이름과 구간을 그대로 쓰고 입자 크기만 덧붙인다
  if(key === 'bed') return { text: list.find(a=>a.label.startsWith(bedName(v) + ',')).label.split(', ')[1], own:false };
  const exact = list.find(a=>a.v === v);
  if(exact) return { text: exact.label, own: !!exact.own };
  // 피복률과 수초 피도는 1점이 10%라 사이 값도 그대로 환산된다
  if(key === 'veg' || key === 'plant') return { text: list[0].label.replace('0%', Math.round(v*10) + '%'), own: true };
  const lo = [...list].reverse().find(a=>a.v < v), hi = list.find(a=>a.v > v);
  const lead = lo.label.split(' ')[0] + ' ';
  return { text: `${lo.label} ~ ${hi.label.startsWith(lead) ? hi.label.slice(lead.length) : hi.label} 사이`, own: !!(lo.own || hi.own) };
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
  // 슬라이더에서 지나온 만큼을 색으로 채운다
  ACTIVE_KEYS.forEach(k=>{
    const el = document.getElementById(k), min = Number(el.min), max = Number(el.max);
    el.style.setProperty('--fill', `${(inputs[k] - min)/(max - min)*100}%`);
  });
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
    document.getElementById('v-slope').textContent = inputs.slope + '°';
    document.getElementById('v-paddy').textContent = inputs.paddy + '%';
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
    const s = inputs.slope<15?'완만한':inputs.slope<30?'비탈진':'가파른';
    const e = inputs.elev<3?'저지대':inputs.elev<7?'구릉지':'고산지대';
    const d = inputs.dist<3?'인적 드문':inputs.dist<7?'인간 활동이 있는':'인간 활동이 활발한';
    return `${t}하고 ${h}한, ${d} ${s} ${e}의 ${v} 환경입니다.`;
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

// 근거 한 줄 + 링크. also가 있으면 뒷받침하는 다음 근거를 이어 붙인다
// 출처 자체의 성격. 점수의 신뢰도와는 다른 표시라 이름을 달리한다
const SRC_LEVELS = { '수치':'수치 자료', '방향':'경향 자료', '약함':'서술 자료' };
const LIMIT_BASIS = { 'full':'감점 시작값만 논문', 'zero':'0점 값만 논문', '제안':'제안값' };
const LIMIT_UNIT = { fwtemp:'°C', fdepth:'cm' };
function limitsHtml(sp){
  return sp.limits.map(l=>{
    const u = LIMIT_UNIT[l.key] || '', low = l.full > l.zero, ref = l.key === 'fwtemp' && l.basis === 'full' ? SCALE_ANCHORS.fwtemp.refs[0] : null;
    return `${LABELS[l.key]} ${l.full}${u}${low ? '보다 낮으면' : '보다 높으면'} 감점, ${l.zero}${u}${l.zero === 0 ? '이면' : low ? ' 이하면' : ' 이상이면'} 0점${ref ? ` <a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer">출처</a>` : ''} <span class="src-level">${LIMIT_BASIS[l.basis]}</span>`;
  }).join('<br>');
}
function basisHtml(sp){
  return [['수치','수치 있음'],['경향','경향만 있음'],['없음','근거 자료 없음']].map(([b, label])=>{
    const names = Object.keys(sp.factors).filter(k=>sp.factors[k].basis === b).map(k=>LABELS[k]);
    return names.length ? `${names.join(', ')}: ${label}` : '';
  }).concat(scopeHtml(sp)).filter(Boolean).join('<br>');
}
// 산란기에만 쟀거나 한 하천에서만 잰 값이라는 표시 (데이터: SOURCE_SCOPE)
function scopeOf(sp, k){
  const s = SOURCE_SCOPE[sp.id] || {};
  return [s.spawn && s.spawn.includes(k) && '산란기 기준', s.river && s.river.keys.includes(k) && '한 하천 기준'].filter(Boolean);
}
function scopeHtml(sp){
  const s = SOURCE_SCOPE[sp.id] || {}, names = keys=>keys.map(k=>LABELS[k]).join(', ');
  return [s.spawn && `<span class="src-level">산란기 기준</span> ${names(s.spawn)}`, s.river && `<span class="src-level">한 하천 기준</span> ${names(s.river.keys)}${s.river.name ? ` (${escapeHtml(s.river.name)})` : ''}`].filter(Boolean);
}
// 링크를 누르기 전에 본문을 볼 수 있는지 알려 준다
function accessTag(url){
  const t = PAID_SOURCES.has(url) ? '본문 유료' : url.startsWith('https://openalex.org/') ? '서지 정보만' : '';
  return t && ` <span class="src-level">${t}</span>`;
}
function srcHtml(src){
  const one = s=>`${escapeHtml(s.text)} <a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">출처</a>${accessTag(s.url)}${s.level ? ` <span class="src-level">${escapeHtml(SRC_LEVELS[s.level])}</span>` : ''}`;
  return one(src) + (src.also ? '<br>' + srcHtml(src.also) : '');
}
// ---- 먹이원 (데이터: PREY_BY_NAME, PREY_GUILDS) ----
const PREY_LEVELS = ['일반 지식','국내 논문','해외 논문 · 국내 먹이와 다를 수 있음','간접 자료 · 근연종이거나 먹이 종류가 없는 논문','추정 · 먹이 논문을 찾지 못함'];
function hasPreyFactor(sp){ return 'food' in sp.factors || 'mfood' in sp.factors; }
function preyLabel(name){
  const p = PREY_BY_NAME[name];
  return p.level ? `먹이원: ${p.guild}${p.level === 4 ? ' (추정)' : ''}` : '양분을 얻는 방식';
}
function preyInfoHtml(name){
  const p = PREY_BY_NAME[name], sp = MODELED_MAP[name];
  return [
    `${escapeHtml(p.note)} <span class="src-level">${PREY_LEVELS[p.level]}</span>`,
    ...[p.ref, p.ref2].filter(Boolean).map(r=>`<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.title)}</a> (${r.year}, ${escapeHtml(r.region)})${accessTag(r.url)}`),
    p.level && `풍부도 지표: ${escapeHtml(PREY_GUILDS[p.guild].metric)} <span class="src-level">자체 기준</span>`,
    sp && !hasPreyFactor(sp) && '먹이원은 이 종의 점수에 반영되지 않습니다.',
  ].filter(Boolean).map(t=>`<div>${t}</div>`).join('');
}
function preyDetailsHtml(name){
  return `<details class="dir-prey"><summary>${escapeHtml(preyLabel(name))}</summary>${preyInfoHtml(name)}</details>`;
}

// 디지털 트윈의 3D 모델을 찍은 그림
function portraitHtml(sp, cls){
  return `<span class="portrait portrait-${sp.habitat}${cls ? ' ' + cls : ''}"><img src="img/sp/${escapeHtml(sp.id)}.webp" width="240" height="180" alt="${escapeHtml(sp.name)} 그림" loading="lazy" decoding="async"></span>`;
}

function buildCard(sp){
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.id = sp.id;

  const keys = Object.keys(sp.factors);
  const tax = taxOf(sp), conf = confidence(sp), lack = noBasis(sp), low = lowReason(sp), ref = refReason(sp);
  const breakdown = keys.map(f =>
    `<div class="factor${sp.factors[f].basis === '없음' ? ' no-basis' : ''}"><div class="factor-track"><div class="factor-fill" data-f="${f}" style="height:0%"></div><span class="factor-zero" hidden>0</span></div><div class="factor-label">${LABELS[f]}</div></div>`
  ).join('');

  card.innerHTML = `
    <div class="card-top">
      ${portraitHtml(sp)}
      <div class="card-name"><div class="tag-name">${escapeHtml(sp.name)}</div><div class="tag-latin">${escapeHtml(sp.latin)}</div></div>
      <div class="card-score">${lack ? `<div class="verdict">${LACK_TEXT}</div>` : '<span class="score-num">0</span><span class="score-max">점</span><div class="verdict">–</div>'}</div>
    </div>
    ${lack ? '' : '<div class="score-bar"><div class="score-bar-fill" style="width:0%"></div></div>'}
    ${lack ? '' : '<p class="card-range" hidden></p>'}
    <div class="card-conf"><strong>신뢰도 ${conf.level}</strong>${lack ? ` · <strong>${LACK_TEXT}</strong>` : ''} · 근거 있는 변수 ${conf.backed}/${conf.used}</div>
    ${ref ? `<p class="card-why">${escapeHtml(ref)}</p>` : ''}
    ${lack ? '' : `<div class="breakdown">${breakdown}</div>
    <div class="recommend"></div>`}
    <details class="card-more"><summary>자세히 보기</summary>
      <dl class="card-facts">
        <div><dt>순위</dt><dd class="rank"></dd></div>
        <div><dt>분류</dt><dd>${escapeHtml(tax.family)} · ${escapeHtml(tax.genus)}</dd></div>
        ${sp.status ? `<div><dt>등급</dt><dd>${escapeHtml(sp.status)}</dd></div>` : ''}
        <div><dt>먹이</dt><dd class="src-text prey-info"><strong>${escapeHtml(preyLabel(sp.name))}</strong>${preyInfoHtml(sp.name)}</dd></div>
        ${sp.terrain ? `<div><dt>지형</dt><dd class="terrain-line">필요한 지형: ${escapeHtml(sp.terrain)} (점수에는 넣지 않음)</dd></div>` : ''}
        ${sp.src ? `<div><dt>자료</dt><dd class="src-text">${srcHtml(sp.src)}</dd></div>` : ''}
        <div><dt>근거</dt><dd>${basisHtml(sp)}</dd></div>
        ${conf.why && !low ? `<div><dt>참고</dt><dd class="conf-why">${escapeHtml(conf.why)}. 그래서 근거가 많아도 ${conf.level}으로 둡니다.</dd></div>` : ''}
        ${sp.limits ? `<div><dt>한계</dt><dd class="src-text">${limitsHtml(sp)}</dd></div>` : ''}
      </dl>
      ${lack ? '' : `<div class="sens-title">점수에 영향이 큰 변수</div>
      <div class="sens-list"></div>
      <button type="button" class="ghost-btn fit-btn" data-action="fitSpecies" data-arg="${escapeHtml(sp.id)}">이 종에 맞는 조건으로 맞추기</button>`}
      <a class="ghost-btn fit-btn" href="/species/${escapeHtml(sp.id)}.html">소개 페이지 보기</a>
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
    range: card.querySelector('.card-range'),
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
  cardsEl.insertAdjacentHTML('beforeend', `<div class="ref-head"><h3>참고 <span class="ref-count"></span></h3><p>근거가 부족하거나 서로 어긋나는 종, 계산에 쓰는 변수가 ${FEW_MAX}개 이하인 종은 순위에 넣지 않았어요. 점수가 높아도 참고로만 봐 주세요.</p></div>`);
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
  const groups = rankSpecies(inputs), { ranked, refs } = groups, unknown = usedDefaults(inputs), results = [...ranked, ...refs];
  const shown = new Set(results.map(r=>r.sp.id));
  Object.values(cardRefs).forEach(ref=>{ ref.el.style.display = shown.has(ref.el.dataset.id) ? '' : 'none'; });

  // 과별 묶음: 최고 점수가 높은 과부터, 과 안에서는 속끼리 모아 점수순
  const order = {};
  const families = [...new Set(ranked.map(r=>taxOf(r.sp).family))];
  let pos = 0;
  if(taxGrouped){
    families.forEach(f=>{
      const members = ranked.filter(r=>taxOf(r.sp).family===f);
      const genera = [...new Set(members.map(r=>taxOf(r.sp).genus))];
      order['f:'+f] = pos++;
      members.sort((a,b)=>genera.indexOf(taxOf(a.sp).genus) - genera.indexOf(taxOf(b.sp).genus) || b.total - a.total)
        .forEach(r=>{ order[r.sp.id] = pos++; });
    });
  } else {
    const level = r=>CONFIDENCE_ORDER.indexOf(confidence(r.sp).level);
    (trustSort ? [...ranked].sort((a,b)=>level(b) - level(a) || b.total - a.total) : ranked).forEach(r=>{ order[r.sp.id] = pos++; });
  }
  // 참고로만 보는 종은 어떤 순서로 보든 맨 아래 '참고' 묶음에 둔다
  const refHead = cardsEl.querySelector('.ref-head');
  refHead.style.display = refs.length ? '' : 'none';
  refHead.style.order = pos++;
  refHead.querySelector('.ref-count').textContent = `${refs.length}종`;
  refs.forEach(r=>{ order[r.sp.id] = pos++; });
  cardsEl.querySelectorAll('.tax-head').forEach(h=>{
    const f = h.dataset.family;
    const members = ranked.filter(r=>taxOf(r.sp).family===f);
    h.style.display = taxGrouped && members.length ? '' : 'none';
    if(!members.length) return;
    h.style.order = order['f:'+f] || 0;
    h.textContent = `${f} ${taxOf(members[0].sp).familyLatin} · ${new Set(members.map(r=>taxOf(r.sp).genus)).size}속 ${members.length}종`;
  });

  document.getElementById('summary-line').textContent = topLine(groups);

  const firstRects = {};
  Object.values(cardRefs).forEach(ref=>{ firstRects[ref.el.dataset.id] = ref.el.getBoundingClientRect(); });

  results.forEach((r, i)=>{
    const ref = cardRefs[r.sp.id];
    const v = verdict(r.total);
    const color = toneOf(r.sp, r.total);

    ref.el.style.order = order[r.sp.id];
    ref.el.style.borderColor = r===ranked[0] ? 'var(--sage)' : 'var(--line)';
    ref.rank.textContent = `${i < ranked.length ? `${i+1}위` : '참고 (순위 없음)'} · ${r.sp.code}`;

    if(noBasis(r.sp)){ ref.verdict.style.color = color; return; }
    animateNumber(ref.scoreNum, lastScores[r.sp.id], r.total, 500);
    lastScores[r.sp.id] = r.total;

    ref.scoreBarFill.style.width = r.total + '%';
    ref.scoreBarFill.style.background = color;
    ref.range.textContent = rangeText(scoreRange(r.sp, r, unknown));
    ref.range.hidden = !ref.range.textContent;
    ref.verdict.textContent = v.text;
    ref.verdict.style.color = color;

    Object.keys(r.perFactor).forEach(f=>{
      const pct = Math.round(r.perFactor[f]*100);
      ref.factorFills[f].style.height = pct + '%';
      ref.factorFills[f].style.background = toneOf(r.sp, pct);
      // 0점은 빈칸이 아니라 '가장 안 맞음'이라 빨간 바닥선과 숫자로 밝힌다
      ref.factorFills[f].parentElement.classList.toggle('zero', pct === 0);
      ref.factorFills[f].nextElementSibling.hidden = pct !== 0;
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

// ---- 온도가 더 오르면 ----
// 지금 조건에서 온도 하나만 올려 다시 계산한다. 온도 근거 논문이 있는 종만 넣고, 언제 그렇게 되는지는 예측하지 않는다
const WARM_KEY = { land:'temp', fresh:'fwtemp', marine:'wtemp' };
const WARM_STEPS = [1.5, 2, 3];
function warmRows(inputs){
  const k = WARM_KEY[currentHabitat];
  return filteredSpecies()
    .filter(sp=>!noBasis(sp))
    .filter(sp=>(sp.factors[k] && sp.factors[k].basis !== '없음') || (sp.limits || []).some(l=>l.key === k))
    .map(sp=>({ sp, now:scoreSpecies(sp, inputs).total, next:WARM_STEPS.map(d=>scoreSpecies(sp, Object.assign({}, inputs, {[k]:inputs[k]+d})).total) }))
    .sort((a,b)=>(a.next[2]-a.now) - (b.next[2]-b.now) || b.now - a.now);
}
function outlookHtml(){
  const O = CLIMATE_OUTLOOK;
  return `<ul class="outlook">${O.rows.map(r=>`<li><strong>${escapeHtml(ALL_SPECIES.find(s=>s.id===r.id).name)}</strong><span>살기 알맞은 면적이 지금 국토의 ${escapeHtml(r.now)} → <b>${escapeHtml(r.next)}</b> 전망<small>${escapeHtml(r.note)}</small></span></li>`).join('')}</ul>
    <p class="warm-note warm-same">2021~2100년 전망이에요. 기후와 고도로만 계산한 값이라 도로나 산불 영향은 빠져 있고, 이 계산기의 점수에는 쓰지 않아요. <a href="${escapeHtml(O.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(O.t)}</a></p>`;
}
function renderWarm(inputs){
  const box = document.getElementById('warm-box'), body = document.getElementById('warm-body');
  if(!box.open) return;
  const rows = warmRows(inputs), k = WARM_KEY[currentHabitat];
  if(!rows.length){
    body.innerHTML = `<p class="warm-note">${currentHabitat === 'land' ? '육상 종은 온도 범위를 뒷받침하는 논문을 아직 찾지 못해 점수로 계산하지 않아요. 대신 국내 연구의 전망을 옮겨 적었어요.' : '지금 고른 종 가운데 온도 근거가 있는 종이 없어요.'}</p>${currentHabitat === 'land' ? outlookHtml() : ''}`;
    return;
  }
  const cell = (v, now)=>`<td>${v}<span class="warm-diff ${v < now ? 'down' : v > now ? 'up' : ''}">${v === now ? '그대로' : (v > now ? '+' : '−') + Math.abs(v-now)}</span></td>`;
  const moved = rows.filter(r=>r.next.some(v=>v !== r.now)), same = rows.filter(r=>!moved.includes(r));
  body.innerHTML = `<p class="warm-note">지금 수온 ${Math.round(inputs[k])}℃에서 수온만 올린 가정이에요. 온도 근거가 있는 ${rows.length}종만 보여주고, 실제 미래 예측은 아니에요.</p>${moved.length ? `
    <div class="compare-scroll" tabindex="0" role="region" aria-label="온도가 오를 때 점수"><table class="compare-table warm-table"><thead><tr><th scope="col">종</th><th scope="col">지금</th>${WARM_STEPS.map(d=>`<th scope="col">+${d}℃</th>`).join('')}</tr></thead>
    <tbody>${moved.map(r=>`<tr><th scope="row" class="sp-cell">${escapeHtml(r.sp.name)}</th><td>${r.now}</td>${r.next.map(v=>cell(v, r.now)).join('')}</tr>`).join('')}</tbody></table></div>` : ''}${same.length ? `<p class="warm-note warm-same">3℃ 올라도 그대로: ${same.map(r=>`${escapeHtml(r.sp.name)} ${r.now}점`).join(', ')}</p>` : ''}`;
}

// ---- 전후 비교: 두 지점의 점수 차이를 변수별 몫으로 나눈다. 점수 계산은 scoreSpecies() 그대로다 ----
function rawTotal(sp, inputs){
  const r = scoreSpecies(sp, inputs);
  let sum = 0, wsum = 0;
  Object.keys(sp.factors).forEach(f=>{ const w = sp.factors[f].weight || 1; sum += r.perFactor[f]*w; wsum += w; });
  return sum/wsum*r.gate*100;
}
// 바뀐 변수를 어떤 순서로 바꾸든 치우치지 않게, 모든 순서의 평균(섀플리 값)을 그 변수의 몫으로 본다. 몫을 더하면 전체 차이와 같다
function changeParts(sp, before, after){
  const used = new Set([...Object.keys(sp.factors), ...(sp.limits || []).map(l=>l.key)]);
  const keys = Object.keys(before).filter(k=>used.has(k) && before[k] !== after[k]), n = keys.length;
  const fact = [1]; for(let i=1; i<=n; i++) fact[i] = fact[i-1]*i;
  const val = Array.from({ length:1 << n }, (_, m)=>rawTotal(sp, Object.assign({}, before, Object.fromEntries(keys.filter((k, i)=>m >> i & 1).map(k=>[k, after[k]])))));
  return keys.map((key, i)=>{
    let part = 0;
    for(let m=0; m<val.length; m++){
      if(m >> i & 1) continue;
      let size = 0; for(let b=m; b; b &= b-1) size++;
      part += fact[size]*fact[n-size-1]/fact[n]*(val[m | 1 << i] - val[m]);
    }
    return { key, part };
  }).sort((a, b)=>Math.abs(b.part) - Math.abs(a.part));
}
function changeRows(a, b){
  return filteredSpecies().filter(sp=>!noBasis(sp)).map(sp=>{
    const before = scoreSpecies(sp, a.inputs), after = scoreSpecies(sp, b.inputs);
    return { sp, before:before.total, after:after.total, diff:after.total - before.total, limitedBy:after.limitedBy, parts:changeParts(sp, a.inputs, b.inputs) };
  }).sort((x, y)=>Math.abs(y.diff) - Math.abs(x.diff));
}
const signed = v=>v ? (v > 0 ? '+' : '−') + Math.abs(v) : '0';
// 몫이 1점보다 작은 변수는 줄이고, 근거 논문이 없는 변수는 밝힌다
function changeReason(r, inputs){
  const big = r.parts.filter(p=>Math.abs(p.part) >= 1);
  const text = (big.length ? big : r.parts.slice(0, 1)).map(p=>{
    const f = r.sp.factors[p.key], v = Math.round(p.part);
    return `${LABELS[p.key]}\u00A0${v ? signed(v) + '점' : '1점 미만'}${f && f.basis === '없음' ? '(근거 논문 없음)' : ''}`;
  }).join(', ');
  return text + (r.limitedBy ? `. ${limitText(r.limitedBy, inputs)}` : '');
}
function changedInputsText(a, b){
  const show = (k, v)=>k === 'bed' ? bedName(v) + `(${v})` : v + (SHEET_UNITS[k] ? SHEET_UNITS[k][0] : '');
  return ACTIVE_KEYS.filter(k=>a.inputs[k] !== b.inputs[k]).map(k=>`${LABELS[k]} ${show(k, a.inputs[k])} → ${show(k, b.inputs[k])}`).join(', ');
}
// 채운 값은 조사한 값이 아니라서, 그 변수 때문에 생긴 차이는 실제 변화가 아닐 수 있다
function changeFilledText(a, b){
  const keys = ACTIVE_KEYS.filter(k=>[a, b].some(s=>Array.isArray(s.filled) && s.filled.includes(k)) && a.inputs[k] !== b.inputs[k]);
  return keys.length ? `${keys.map(k=>LABELS[k]).join(', ')}: 한쪽을 사이트 기본값으로 채운 변수라 실제 변화가 아닐 수 있어요.` : '';
}
function lackNames(){ return filteredSpecies().filter(noBasis).map(sp=>sp.name).join(', '); }
function changePair(){
  const find = id=>savedSites.find(s=>s.habitat === currentHabitat && String(s.id) === document.getElementById(id).value);
  return [find('change-a'), find('change-b')];
}
function renderChange(sites){
  const box = document.getElementById('change-box'), body = document.getElementById('change-body');
  box.hidden = !sites.length;
  document.getElementById('change-pick').hidden = sites.length < 2;
  const opts = sites.map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
  ['change-a', 'change-b'].forEach((id, i)=>{
    const el = document.getElementById(id), old = el.value;
    if(el.dataset.opts === opts) return;
    el.dataset.opts = opts;
    el.innerHTML = opts;
    el.value = sites.some(s=>String(s.id) === old) ? old : sites[i] ? sites[i].id : '';
  });
  if(!box.open || !sites.length) return;
  if(sites.length < 2){ body.innerHTML = '<p class="warm-note">지점을 하나 더 저장하면 공사 전과 후처럼 두 조건을 비교할 수 있어요.</p>'; return; }
  const [a, b] = changePair();
  if(a === b){ body.innerHTML = '<p class="warm-note">전과 후에 서로 다른 지점을 골라 주세요.</p>'; return; }
  const inputs = changedInputsText(a, b), filled = changeFilledText(a, b);
  if(!inputs){ body.innerHTML = '<p class="warm-note">두 지점의 환경값이 같아서 바뀐 점수가 없어요.</p>'; return; }
  const rows = changeRows(a, b), moved = rows.filter(r=>r.diff), same = rows.filter(r=>!r.diff), up = moved.filter(r=>r.diff > 0).length;
  body.innerHTML = `<p class="change-sum"><strong>오른 종 ${up}</strong><strong>내린 종 ${moved.length - up}</strong><strong>그대로 ${same.length}</strong></p>
    <p class="warm-note">바뀐 조건: ${escapeHtml(inputs)}</p>${filled ? `<p class="warm-note">${escapeHtml(filled)}</p>` : ''}
    ${moved.length ? `<div class="compare-scroll" tabindex="0" role="region" aria-label="전후 점수 변화"><table class="compare-table warm-table change-table"><thead><tr><th scope="col">종과 바뀐 까닭</th><th scope="col">전</th><th scope="col">후</th></tr></thead>
    <tbody>${moved.map(r=>`<tr><th scope="row" class="sp-cell">${escapeHtml(r.sp.name)}${confTagHtml(r.sp)}<span class="change-why">${escapeHtml(changeReason(r, b.inputs))}</span></th><td>${r.before}</td><td>${r.after}<span class="warm-diff ${r.diff < 0 ? 'down' : 'up'}">${signed(r.diff)}</span></td></tr>`).join('')}</tbody></table></div>` : ''}
    ${same.length ? `<p class="warm-note warm-same">점수가 그대로인 종: ${same.map(r=>escapeHtml(r.sp.name)).join(', ')}</p>` : ''}
    ${lackNames() ? `<p class="warm-note warm-same">${LACK_TEXT}으로 비교하지 않은 종: ${escapeHtml(lackNames())}</p>` : ''}
    <p class="warm-note warm-same">두 조건의 적합도 점수 차이예요. 실제 개체 수가 변했다거나 공사 때문이라는 뜻은 아니에요. 변수별 점수는 반올림해서 합이 조금 다를 수 있어요.</p>`;
}

// 조사표에서 비어 있어 사이트 기본값으로 채운 변수 이름
function filledLabels(site){
  return Array.isArray(site.filled) ? HABITATS[site.habitat].keys.filter(k=>site.filled.includes(k)).map(k=>LABELS[k]) : [];
}
function renderCompare(){
  const sites = savedSites.filter(s=>s.habitat===currentHabitat);
  const species = filteredSpecies();
  const wrap = document.getElementById('compare-table-wrap');
  document.getElementById('summary-line').textContent = sites.length ? `${sites.length}개 지점 비교 중` : '';
  renderChange(sites);

  const sheetTools = '<button type="button" class="ghost-btn" data-action="pickSheet">조사표 불러오기</button><button type="button" class="ghost-btn" data-action="downloadSheetTemplate">빈 양식 받기</button>';
  if(sites.length===0){
    wrap.innerHTML = `<p class="empty-note">저장된 지점이 없습니다. 환경 변수를 조정하고 저장하면 여러 지점의 종별 점수를 나란히 비교할 수 있습니다.<button type="button" class="save-btn" data-action="saveSite">지금 조건을 지점으로 저장</button></p><div class="sheet-start"><p>조사한 지점이 여러 개면 조사표(CSV)로 한 번에 넣을 수 있어요. 파일은 이 브라우저 안에서만 읽어요.</p><div class="sheet-tools">${sheetTools}</div></div>`;
    return;
  }
  let html = '<div class="compare-tools"><p class="compare-hint">지점 이름을 누르면 그 조건을 불러와요</p><div class="sheet-tools">' + sheetTools + '<button type="button" class="ghost-btn" data-action="exportCompareCsv">표를 CSV로 저장</button></div></div><div class="compare-scroll"><table class="compare-table"><thead><tr><th>종</th>';
  sites.forEach(s=>{
    html += `<th><button type="button" class="site-load" data-action="loadSite" data-arg="${escapeHtml(s.id)}" title="이 지점 조건 불러오기" aria-label="${escapeHtml(s.name)} 조건 불러오기">${escapeHtml(s.name)}</button><button class="site-x" data-id="${escapeHtml(s.id)}" title="삭제" aria-label="${escapeHtml(s.name)} 지점 삭제">×</button></th>`;
  });
  html += '</tr></thead><tbody>';
  const totals = species.map(sp=>sites.map(s=>scoreSpecies(sp, s.inputs).total));
  html += '<tr class="compare-sum"><td class="sp-cell">적합 이상인 종</td>' + sites.map((s,i)=>`<td>${totals.filter((t,k)=>t[i] >= 60 && !noBasis(species[k])).length}종</td>`).join('') + '</tr>';
  if(sites.some(s=>filledLabels(s).length)) html += '<tr class="compare-sum compare-filled"><td class="sp-cell">기본값으로 채움</td>' + sites.map(s=>`<td>${filledLabels(s).join(', ') || '없음'}</td>`).join('') + '</tr>';
  species.forEach((sp, row)=>{
    const best = Math.max(...totals[row]), worst = Math.min(...totals[row]);
    html += `<tr><td class="sp-cell">${escapeHtml(sp.name)}${confTagHtml(sp)}</td>`;
    totals[row].forEach(sc=>{
      if(noBasis(sp)){ html += `<td class="lack-cell">${LACK_TEXT}</td>`; return; }
      const top = best > worst && sc === best; // 모두 같으면 표시하지 않는다
      html += `<td style="color:${toneOf(sp, sc)}">${sc}${top ? '<span class="best-tag">가장 높음</span>' : ''}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table></div>';
  wrap.innerHTML = html;
}

function pairScore(a, b){ return Math.round(Math.min(a, b)*0.6 + (a+b)/2*0.4); }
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
  const coexistScore = pairScore(rA.total, rB.total);
  const v = verdict(coexistScore), lack = [spA, spB].filter(noBasis);
  const who = (sp, r)=>`<div class="coexist-sp">${portraitHtml(sp)}<span class="tag-name">${escapeHtml(sp.name)}</span>${noBasis(sp) ? `<div class="lack-label">${LACK_TEXT}</div>` : `<div class="score-num" style="color:${toneOf(sp, r.total)}">${r.total}</div>`}${confTagHtml(sp)}</div>`;

  const keys = Object.keys(spA.factors).filter(k=>k in spB.factors); // 두 종 모두 근거가 있는 변수만 비교
  const conflicts = keys.map(k=>({key:k, diff: Math.abs(rA.perFactor[k]-rB.perFactor[k])}))
    .sort((a,b)=>b.diff-a.diff);

  document.getElementById('summary-line').textContent = `${spA.name} × ${spB.name} 동시 서식 가능성`;

  document.getElementById('coexist-result').innerHTML = `
    <div class="coexist-card">
      <div class="coexist-pair">
        ${who(spA, rA)}
        <div class="coexist-x">×</div>
        ${who(spB, rB)}
      </div>
      <div class="coexist-combined">
        <div class="combined-label">동시 서식 적합도</div>
        ${lack.length ? `<div class="lack-label">${LACK_TEXT}</div>
        <div class="combined-verdict">${escapeHtml([...new Set(lack.map(sp=>sp.name))].join(', '))}의 값을 뒷받침하는 자료가 없어 계산하지 않아요 · 신뢰도 ${lowerConfidence(spA, spB)}</div>` : `<div class="combined-num" style="color:${[spA, spB].some(isRef) ? 'var(--ink-soft)' : v.color}">${coexistScore}</div>
        <div class="combined-verdict">${v.text} · 신뢰도 ${lowerConfidence(spA, spB)}${[spA, spB].some(fewVars) ? ` · ${FEW_TEXT}` : ''}</div>`}
        ${lack.length ? '' : [[spA,rA],[spB,rB]].filter(([,r])=>r.limitedBy).map(([sp,r])=>`<div class="combined-limit">${escapeHtml(sp.name)}: ${limitText(r.limitedBy, inputs)}</div>`).join('')}
      </div>
      ${lack.length ? '' : `<button type="button" class="save-btn pair-btn" data-action="fitPair">두 종 모두에게 가장 좋은 조건 찾기</button>
      <div class="conflict-title">변수별로 얼마나 맞는지 (차이가 큰 순서)</div>
      ${conflicts.map(c=>`<div class="conflict-row"><span>${LABELS[c.key]}</span><div class="pair-bars">${[[spA,rA],[spB,rB]].map(([sp,r])=>{
        const p = Math.round(r.perFactor[c.key]*100);
        return `<div><span class="pair-name">${escapeHtml(sp.name)}</span><span class="pair-track"><span style="width:${p}%;background:${toneOf(sp, p)}"></span></span><span class="pair-val">${p}점</span></div>`;
      }).join('')}</div></div>`).join('')}`}
    </div>`;
}

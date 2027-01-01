// 렌더 디스패처, 테마, 공유, PDF, 지점 저장, 초기화
// 재지 않아 기본값으로 넣은 변수. 사용자가 그 슬라이더를 움직이면 더는 기본값이 아니므로 빠진다
let defaultKeys = [];
function usedDefaults(inputs){ return defaultKeys.filter(k=>ACTIVE_KEYS.includes(k) && inputs[k] === HABITATS[currentHabitat].defaults[k]); }
function defaultsText(inputs){
  const keys = usedDefaults(inputs);
  return keys.length ? `재지 않은 ${keys.length}개는 기본값을 썼어요: ${keys.map(k=>LABELS[k]).join(', ')}` : '';
}
// 사용자가 슬라이더를 직접 움직인 변수는 기본값과 같은 자리로 돌아와도 직접 넣은 값이다
function markEntered(k){
  defaultKeys = defaultKeys.filter(x=>x !== k);
  if(Object.hasOwn(mapFilled, k)){ mapFilled = { ...mapFilled }; delete mapFilled[k]; }
}
// 지도 자료로 채운 변수와 그때 넣은 값. 슬라이더를 움직이면 직접 입력한 값이 된다
let mapFilled = {};
function setSources(filled, mapped){ defaultKeys = filled || []; mapFilled = mapped || {}; }
function usedMap(inputs){ return ACTIVE_KEYS.filter(k=>Object.hasOwn(mapFilled, k) && inputs[k] === mapFilled[k]); }
function mapText(inputs){
  const keys = usedMap(inputs);
  return keys.length ? `지도 자료로 채운 ${keys.length}개는 현장 값과 다를 수 있어요: ${keys.map(k=>LABELS[k]).join(', ')}` : '';
}
// 지도에서 온 교란이 시가지 눈금이면 고른 칸이 시가지다(시가지만 10). 공유 링크와 저장한 지점에서도 같은 값으로 안다
const CITY_TEXT = '시가지라서 실제로 살기 어려울 수 있어요';
function cityText(inputs){ return currentHabitat === 'land' && inputs.dist === LAND_PRESSURE.city && usedMap(inputs).includes('dist') ? CITY_TEXT : ''; }
// 지도 자료를 쓰는 동안에는 슬라이더마다 어디서 온 값인지 적는다
function showSourceTags(inputs){
  const mapped = usedMap(inputs), unknown = usedDefaults(inputs);
  ACTIVE_KEYS.forEach(k=>{
    const field = document.getElementById(k).closest('.field');
    let tag = field.querySelector('.field-src');
    if(!mapped.length){ if(tag) tag.remove(); return; }
    if(!tag){ field.insertAdjacentHTML('beforeend', '<div class="field-src"><span class="src-level"></span></div>'); tag = field.querySelector('.field-src'); }
    const text = mapped.includes(k) ? '지도 자료' : unknown.includes(k) ? '기본값' : '직접 입력';
    if(tag.textContent !== text) tag.firstChild.textContent = text;
  });
}
function render(){
  const inputs = readInputs();
  updateLabels(inputs);
  document.getElementById('interpret-line').textContent = interpret(inputs);
  updateSeomLive();
  [['default-note', defaultsText(inputs)], ['map-note', mapText(inputs)], ['city-note', ['calc','coexist','twin'].includes(currentMode) ? cityText(inputs) : '']].forEach(([id, text])=>{
    const note = document.getElementById(id);
    if(note.textContent !== text) note.textContent = text;
    note.hidden = !text;
  });
  showSourceTags(inputs);
  // 좁은 화면에서는 결과가 슬라이더 아래로 멀리 있어, 움직이는 동안 최고 종을 여기에도 보여준다
  document.getElementById('panel-top').textContent = topLine(rankSpecies(inputs));
  if(currentMode==='calc'){ renderCalc(inputs); renderWarm(inputs); }
  else if(currentMode==='compare') renderCompare();
  else if(currentMode==='coexist') renderCoexist(inputs);
  else if(currentMode==='twin'){
    if(twin) updateTwin(inputs);
    document.getElementById('summary-line').textContent = topLine(rankSpecies(inputs));
  }
}



// 한 종의 적정값으로 슬라이더를 맞춘다. 그 종이 쓰지 않는 변수는 그대로 두고, 한 번은 되돌릴 수 있다
let beforeFit = null;
function setInputs(values){
  Object.keys(values).forEach(k=>{ document.getElementById(k).value = values[k]; });
}
function showUndoFit(){ document.getElementById('undo-fit').hidden = !(beforeFit && beforeFit.habitat === currentHabitat); }
function fitSpecies(id){
  const sp = activeSpecies().find(s=>s.id === id);
  if(!sp || noBasis(sp)) return;
  stopSeason();
  beforeFit = { habitat:currentHabitat, inputs:readInputs(), defaults:defaultKeys, mapped:mapFilled };
  const next = {};
  (sp.limits || []).forEach(l=>{ next[l.key] = l.full; });
  Object.keys(sp.factors).forEach(k=>{ next[k] = idealOf(sp.factors[k]); });
  setInputs(next);
  setSources();
  showUndoFit();
  render();
  toast(`${sp.name}에 맞는 조건으로 바꿨어요. 근거가 없는 변수는 자체 기준값이에요`);
}
// 공존 분석의 두 종에게 함께 가장 좋은 조건을 찾는다. 각 종의 적정값에서 출발해 변수를 하나씩 바꿔 보며 점수를 올린다.
function bestPairInputs(spA, spB, start){
  const spec = [...new Set([spA, spB].flatMap(sp=>[...Object.keys(sp.factors), ...(sp.limits || []).map(l=>l.key)]))].map(k=>{
    const el = document.getElementById(k);
    return { k, min:Number(el.min), max:Number(el.max) };
  });
  // 점수는 반올림이라 같은 값이 많다. 변수별 점수 합을 아주 작게 더해 더 맞는 쪽을 고른다
  const value = x=>{
    const a = scoreSpecies(spA, x), b = scoreSpecies(spB, x), sum = r=>Object.values(r.perFactor).reduce((s,v)=>s+v, 0);
    return pairScore(a.total, b.total) + (sum(a) + sum(b))/1000;
  };
  const from = sps=>{
    const x = { ...start };
    spec.forEach(({ k, min, max })=>{
      const v = sps.filter(sp=>sp.factors[k]).map(sp=>idealOf(sp.factors[k]));
      if(v.length) x[k] = Math.min(max, Math.max(min, Math.round(v.reduce((s,n)=>s+n, 0)/v.length)));
    });
    return x;
  };
  let best = null;
  [from([spA, spB]), from([spA]), from([spB])].forEach(x=>{
    let cur = value(x);
    for(let pass = 0, moved = true; moved && pass < 6; pass++){
      moved = false;
      spec.forEach(({ k, min, max })=>{
        for(let v = min; v <= max; v++){
          const t = value({ ...x, [k]:v });
          if(t > cur + 1e-9){ cur = t; x[k] = v; moved = true; }
        }
      });
    }
    if(!best || cur > best.value) best = { x, value:cur };
  });
  return best.x;
}
function fitPair(){
  const get = id=>activeSpecies().find(s=>s.id === document.getElementById(id).value);
  const a = get('coexist-a'), b = get('coexist-b');
  if(!a || !b || noBasis(a) || noBasis(b)) return;
  stopSeason();
  beforeFit = { habitat:currentHabitat, inputs:readInputs(), defaults:defaultKeys, mapped:mapFilled };
  setInputs(bestPairInputs(a, b, beforeFit.inputs));
  setSources();
  showUndoFit();
  render();
  toast(`${a.name}, ${b.name}의 조건을 함께 맞췄어요. 자체 기준값도 섞여 있어요`);
}
// 저장한 지점의 조건을 슬라이더로 불러온다. 예전에 저장해 빠진 변수는 지금 값을 그대로 둔다
function loadSite(id){
  const site = savedSites.find(s=>String(s.id) === id && s.habitat === currentHabitat);
  if(!site) return;
  stopSeason();
  beforeFit = { habitat:currentHabitat, inputs:readInputs(), defaults:defaultKeys, mapped:mapFilled };
  setInputs(Object.fromEntries(ACTIVE_KEYS.filter(k=>Number.isFinite(site.inputs[k])).map(k=>[k, site.inputs[k]])));
  const own = list=>Array.isArray(list) ? list.filter(k=>ACTIVE_KEYS.includes(k)) : [], loaded = readInputs();
  setSources(own(site.filled), Object.fromEntries(own(site.mapped).map(k=>[k, loaded[k]])));
  showUndoFit();
  render();
  // 슬라이더 간격보다 촘촘한 조사값은 가까운 눈금으로 맞춰진다
  const now = readInputs(), rounded = ACTIVE_KEYS.some(k=>Number.isFinite(site.inputs[k]) && now[k] !== site.inputs[k]);
  toast(`"${site.name}" 조건을 불러왔어요${rounded ? '. 일부 값은 슬라이더 눈금에 맞췄어요' : ''}`);
}
function undoFit(){
  if(beforeFit && beforeFit.habitat === currentHabitat){ setInputs(beforeFit.inputs); setSources(beforeFit.defaults, beforeFit.mapped); }
  beforeFit = null;
  showUndoFit();
  render();
}

function resetAll(){
  const defaults = HABITATS[currentHabitat].defaults;
  ACTIVE_KEYS.forEach(f=>{ document.getElementById(f).value = defaults[f]; });
  setSources();
  document.getElementById('version-note').hidden = true;
  render();
}

// ---- 토스트 알림 ----
function toast(msg, kind){
  const c = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = 'toast' + (kind === 'error' ? ' toast-error' : '');
  t.textContent = msg;
  c.appendChild(t);
  requestAnimationFrame(()=> t.classList.add('show'));
  setTimeout(()=>{
    t.classList.remove('show');
    setTimeout(()=> t.remove(), 300);
  }, 2800);
}

// ---- 테마 토글 ----
function effectiveTheme(){
  const explicit = document.documentElement.getAttribute('data-theme');
  if(explicit) return explicit;
  return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
}
const ICON_MOON = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M13 8.7A5.3 5.3 0 1 1 7.3 3a4.2 4.2 0 1 0 5.7 5.7z"/></svg>';
const ICON_SUN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.5 3.5l1.4 1.4M11.1 11.1l1.4 1.4M12.5 3.5l-1.4 1.4M4.9 11.1l-1.4 1.4"/></svg>';
function updateThemeIcon(){
  const icon = effectiveTheme() === 'dark' ? ICON_SUN : ICON_MOON;
  const a = document.getElementById('theme-toggle-header');
  if(a) a.innerHTML = icon;
}
function toggleTheme(){
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try{ localStorage.setItem('theme', next); }catch(e){ /* 저장이 막혀도 이번 화면에서는 동작한다 */ }
  updateThemeIcon();
}

// ---- 공유 링크 ----
function updateShareHash(){
  const state = { h: currentHabitat, m: currentMode, v: readInputs(), d: DATA_VERSION };
  const filled = usedDefaults(state.v), mapped = usedMap(state.v);
  if(filled.length) state.f = filled;
  if(mapped.length) state.g = mapped; // 변수 이름만 담고 고른 위치는 담지 않는다
  try{
    history.replaceState(null, '', '#s=' + encodeURIComponent(JSON.stringify(state)));
  }catch(e){}
}
let linkedSpecies = null;
function restoreFromHash(){
  if(!location.hash.startsWith('#s=')) return;
  try{
    const state = JSON.parse(decodeURIComponent(location.hash.slice(3)));
    if(Object.prototype.hasOwnProperty.call(HABITATS, state.h)){
      currentHabitat = state.h;
      ACTIVE_KEYS = HABITATS[state.h].keys;
    }
    if(state.m === 'calc' || state.m === 'compare' || state.m === 'coexist' || state.m === 'twin' || state.m === 'directory') currentMode = state.m;
    // URL은 누구나 조작할 수 있으므로 현재 서식지의 슬라이더 키와 숫자 값만 받는다
    // (범위 밖 값은 range input이 min/max로 자른다)
    if(ALL_SPECIES.some(s=>s.id === state.sp && s.habitat === currentHabitat)) linkedSpecies = state.sp; // 종 소개 페이지에서 온 링크
    if(state.v && typeof state.v === 'object'){
      ACTIVE_KEYS.forEach(k=>{
        const n = Number(state.v[k]);
        if(Number.isFinite(n)) document.getElementById(k).value = n;
      });
      const has = list=>ACTIVE_KEYS.filter(k=>Array.isArray(list) && list.includes(k)), got = readInputs();
      setSources(has(state.f), Object.fromEntries(has(state.g).map(k=>[k, got[k]])));
      // 버전이 없는 링크는 버전을 적기 전에 만든 링크다. 종 소개 페이지의 링크는 조건(v)이 없어 여기 오지 않는다
      document.getElementById('version-note').hidden = state.d === DATA_VERSION;
    }
  }catch(e){ /* 무시하고 기본값으로 진행 */ }
}
async function shareLink(){
  updateShareHash();
  if(await copyText(location.href)) toast('지금 조건의 링크를 복사했습니다');
  else toast('복사에 실패했어요. 주소창의 링크를 직접 복사해주세요.', 'error');
}
async function copyText(text){
  try{ await navigator.clipboard.writeText(text); return true; }
  catch(e){ return false; } // 클립보드를 막았거나 없는 브라우저
}

// ---- PDF 리포트 내보내기 ----
function todayText(){
  const d = new Date(), two = n=>String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())}`; // 기기의 날짜. toISOString은 한국 오전에 어제가 된다
}
function reportFilename(){
  const hab = HABITATS[currentHabitat].label.replace('·','');
  return `서식지적합도리포트_${hab}_${todayText()}.pdf`;
}

function buildReportPdfBlob(){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'pt', format:'a4' });
  const marginX = 48, scale = 2.5;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  let y = 56, g = null;

  // jsPDF 기본 글꼴에는 한글이 없어 글자가 깨진다. 쪽마다 캔버스에 화면 글꼴로 그린 뒤 그림으로 넣는다
  function startPage(){
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(pageW*scale); canvas.height = Math.round(pageH*scale);
    g = canvas.getContext('2d');
    g.scale(scale, scale);
    g.fillStyle = '#fff'; g.fillRect(0, 0, pageW, pageH);
    y = 56;
  }
  function endPage(){ doc.addImage(g.canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, pageH); }
  function ensureSpace(h){ if(y + h > pageH - 48){ endPage(); doc.addPage(); startPage(); } }
  // 띄어쓰기에서 줄을 바꾸고, 한 낱말이 한 줄보다 길면 글자 단위로 자른다
  function wrap(text, maxW){
    const lines = [];
    let line = '';
    text.split(/(?<= )/).forEach(word=>{
      if(line && g.measureText((line + word).trimEnd()).width > maxW){ lines.push(line); line = ''; }
      [...word].forEach(ch=>{
        if(line && g.measureText(line + ch).width > maxW && ch !== ' '){ lines.push(line); line = ''; }
        line += ch;
      });
    });
    return lines.concat(line);
  }
  function write(text, size, bold, color, gap){
    const style = ()=>{ g.font = `${bold ? 700 : 400} ${size}px 'Noto Sans KR', sans-serif`; g.fillStyle = color; };
    style();
    wrap(String(text), pageW - marginX*2).forEach(line=>{
      ensureSpace(size + gap);
      style();
      g.fillText(line.trimEnd(), marginX, y);
      y += size + gap;
    });
  }
  function heading(text, size){ write(text, size, true, '#2D372A', 8); }
  function body(text, size){ write(text, size || 10.5, false, '#555A4E', 5); }
  function ruleLine(){ ensureSpace(10); g.strokeStyle = '#C8C6B4'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(marginX, y); g.lineTo(pageW - marginX, y); g.stroke(); y += 16; }
  // 순위, 이름과 학명, 점수 막대, 점수, 평가와 신뢰도를 한 줄에
  function pdfRow(rank, r, text){
    ensureSpace(24);
    const put = (t, x, size, bold, color)=>{ g.font = `${bold ? 700 : 400} ${size}px 'Noto Sans KR', sans-serif`; g.fillStyle = color; g.fillText(t, x, y); };
    const barX = marginX + 230, barW = 118;
    put(String(rank), marginX, 9.5, false, '#555A4E');
    put(r.sp.name, marginX + 20, 10.5, true, '#2D372A');
    const nameW = g.measureText(r.sp.name).width;
    put(r.sp.latin, marginX + 20 + nameW + 6, 8.5, false, '#555A4E');
    if(noBasis(r.sp)){ put(`${LACK_TEXT} · 신뢰도 ${confidence(r.sp).level}`, barX, 9.5, false, '#555A4E'); y += 17; return; }
    const low = isRef(r.sp);
    g.fillStyle = '#E6EAE1'; g.fillRect(barX, y - 7, barW, 6);
    g.fillStyle = low ? '#555A4E' : '#3E5A3E'; g.fillRect(barX, y - 7, barW*r.total/100, 6);
    put(`${r.total}점`, barX + barW + 12, 10.5, true, '#2D372A');
    put(`${text} · 신뢰도 ${confidence(r.sp).level}`, barX + barW + 48, 9.5, false, '#555A4E');
    if(fewVars(r.sp)){ y += 13; put(`${FEW_TEXT} (계산에 쓰는 변수 ${Object.keys(r.sp.factors).length}개)`, marginX + 20, 8.5, false, '#555A4E'); }
    y += 17;
  }
  startPage();

  const inputs = readInputs();

  heading('서식지 적합도 리포트', 18);
  body(new Date().toLocaleString('ko-KR') + '   ·   ' + HABITATS[currentHabitat].label + ' 생태계   ·   데이터 버전 ' + DATA_VERSION, 9.5);
  y += 4;
  body(interpret(inputs), 11);
  ruleLine();

  heading('입력한 환경 변수', 12);
  // 화면에 보이는 값(단위 포함)을 세 칸으로 나눠 적는다
  const colW = (pageW - marginX*2)/3;
  ACTIVE_KEYS.forEach((k,i)=>{
    const x = marginX + (i%3)*colW, label = LABELS[k] + ' ';
    if(i%3 === 0 && i) y += 17;
    g.font = "400 10px 'Noto Sans KR', sans-serif"; g.fillStyle = '#555A4E'; g.fillText(label, x, y);
    const w = g.measureText(label).width;
    g.font = "700 10px 'Noto Sans KR', sans-serif"; g.fillStyle = '#2D372A'; g.fillText(document.querySelector(`label[for="${k}"]`).closest('.field').querySelector('.field-value').textContent, x + w, y);
  });
  y += 17;
  [defaultsText(inputs), mapText(inputs)].filter(Boolean).forEach(t=>body(t, 9.5));
  y += 6;
  ruleLine();

  if(currentMode === 'calc' || currentMode === 'twin'){
    heading('종별 적합도', 12);
    const groups = rankSpecies(inputs);
    if(cityText(inputs)) body(cityText(inputs), 10.5);
    body(topLine(groups), 10.5);
    y += 4;
    groups.ranked.forEach((r,i)=>pdfRow(i+1, r, verdict(r.total).text));
    if(groups.refs.length){
      y += 8;
      ensureSpace(60);
      heading(`참고: 순위에 넣지 않은 ${groups.refs.length}종`, 11);
      body(`근거가 부족하거나 서로 어긋나는 종, 계산에 쓰는 변수가 ${FEW_MAX}개 이하인 종입니다. 점수가 높아도 참고로만 봐 주세요.`, 9);
      y += 4;
      groups.refs.forEach(r=>pdfRow('–', r, verdict(r.total).text));
    }
    if(currentMode === 'twin'){ y += 4; body('(디지털 트윈 탭의 3D 시각화는 PDF에 포함되지 않습니다.)', 9); }
  } else if(currentMode === 'compare'){
    heading('지점 비교', 12);
    const sites = savedSites.filter(s=>s.habitat===currentHabitat);
    if(sites.length===0){
      body('저장된 지점이 없습니다.', 10.5);
    } else {
      const rows = filteredSpecies().map(sp=>({ sp, totals:sites.map(s=>scoreSpecies(sp, s.inputs).total) }));
      body(`적합 이상인 종: ${sites.map((s,i)=>`[${s.name}] ${rows.filter(r=>r.totals[i] >= 60 && !noBasis(r.sp)).length}종`).join('   ·   ')}`, 10);
      const filled = sites.filter(s=>filledLabels(s).length);
      if(filled.length) body(`재지 않아 기본값으로 채움: ${filled.map(s=>`[${s.name}] ${filledLabels(s).join(', ')}`).join('   ·   ')}`, 10);
      rows.forEach(({ sp, totals })=>{
        if(noBasis(sp)){ body(`${sp.name} (${confText(sp)}): ${LACK_TEXT}`, 10); return; }
        const best = Math.max(...totals), differ = best > Math.min(...totals);
        const line = sites.map((s,i)=>`[${s.name}] ${totals[i]}점${differ && totals[i] === best ? ' (가장 높음)' : ''}`).join('   ·   ');
        body(`${sp.name} (${confText(sp)}): ${line}`, 10);
      });
      // 화면에서 전후 비교를 펼쳐 두었을 때만 함께 적는다
      const [a, b] = changePair();
      if(document.getElementById('change-box').open && a && b && a !== b){
        const list = changeRows(a, b), filledText = changeFilledText(a, b);
        y += 6;
        heading(`전후 비교: [${a.name}]에서 [${b.name}]`, 12);
        body(`바뀐 조건: ${changedInputsText(a, b) || '없음'}`, 10);
        if(filledText) body(filledText, 10);
        list.filter(r=>r.diff).forEach(r=>body(`${r.sp.name}: ${r.before}점에서 ${r.after}점 (${signed(r.diff)}) · ${changeReason(r, b.inputs)}`, 10));
        const same = list.filter(r=>!r.diff);
        if(same.length) body(`점수가 그대로인 종: ${same.map(r=>r.sp.name).join(', ')}`, 10);
        if(lackNames()) body(`${LACK_TEXT}으로 비교하지 않은 종: ${lackNames()}`, 10);
        body('두 조건의 적합도 점수 차이이며, 실제 개체 수 변화나 공사의 영향을 뜻하지 않습니다.', 9);
      }
    }
  } else if(currentMode === 'directory'){
    heading('전체 종 목록 (필터링된 결과)', 12);
    const rows = directoryRows();
    rows.forEach(r=>{ body(`${r.n} — ${r.c}, ${r.g}급${MODELED_MAP[r.n] ? ' (적합도 계산 가능)' : ''}`, 9.5); });
  } else {
    heading('공존 분석', 12);
    const species = activeSpecies();
    const selA = document.getElementById('coexist-a').value;
    const selB = document.getElementById('coexist-b').value;
    const spA = species.find(s=>s.id===selA) || species[0];
    const spB = species.find(s=>s.id===selB) || species[1] || species[0];
    const rA = scoreSpecies(spA, inputs), rB = scoreSpecies(spB, inputs);
    const coexistScore = pairScore(rA.total, rB.total);
    body(`${spA.name} ${scoreText(spA, rA.total)} (${confText(spA)})   ×   ${spB.name} ${scoreText(spB, rB.total)} (${confText(spB)})`, 11);
    if(cityText(inputs)) body(cityText(inputs), 10.5);
    body([spA, spB].some(noBasis) ? `동시 서식 적합도: ${LACK_TEXT} (신뢰도 ${lowerConfidence(spA, spB)})` : `동시 서식 적합도: ${coexistScore}점 (${verdict(coexistScore).text}, 신뢰도 ${lowerConfidence(spA, spB)})`, 11);
  }

  y += 10;
  ruleLine();
  body('점수는 각 종의 일반적인 서식 조건 문헌값을 단순화한 시연용 모델의 참고값이며, 실제 보전 의사결정에는 현장 검증과 전문가 자문이 필요합니다.', 8.5);

  endPage();
  return doc.output('blob');
}

async function exportReport(){
  if(!window.jspdf){
    try{ window.print(); }catch(e){}
    toast('PDF 도구를 불러오지 못해 인쇄 대화상자로 대신합니다.', 'error');
    return;
  }

  let blob;
  try{
    blob = buildReportPdfBlob();
  }catch(e){
    console.warn('pdf build failed', e);
    toast('리포트 생성에 실패했어요.', 'error');
    return;
  }

  let downloadsNs = null;
  try{
    if(window.claude && typeof window.claude.use === 'function'){
      downloadsNs = await window.claude.use('downloads');
    }
  }catch(e){}

  if(downloadsNs){
    try{
      const res = await downloadsNs.save({ filename: reportFilename(), data: blob });
      toast(res.status === 'saved' ? 'PDF로 저장했습니다.' : 'PDF를 전달했습니다.');
      return;
    }catch(e){
      if(e && e.code === 'declined') return;
      console.warn('download failed', e);
    }
  }

  // 일반 브라우저: 파일로 바로 내려받는다
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = reportFilename();
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 60000); // 내려받기가 끝나기 전에 지우면 실패하는 브라우저가 있다
  toast('PDF 저장을 시작했습니다.');
}

// ---- CSV ----
// 엑셀에서 한글이 깨지지 않게 BOM을 붙이고, 지점 이름이 수식으로 실행되지 않게 막는다
function csvCell(v){
  const s = String(v);
  return '"' + (typeof v !== 'number' && /^\s*[=+\-@]|^[\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
}
function compareCsv(){
  const sites = savedSites.filter(s=>s.habitat === currentHabitat);
  const rows = [['종', '학명', '신뢰도', ...sites.map(s=>s.name)]];
  if(sites.some(s=>filledLabels(s).length)) rows.push(['기본값으로 채움', '', '', ...sites.map(s=>filledLabels(s).join(', '))]);
  filteredSpecies().forEach(sp=>rows.push([sp.name, sp.latin, confText(sp).replace('신뢰도 ', ''), ...sites.map(s=>noBasis(sp) ? LACK_TEXT : scoreSpecies(sp, s.inputs).total)]));
  return '\uFEFF' + rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
}
// 지금 조건의 점수표. 한 줄이 한 종이고, 입력값은 모든 줄에 같다. 카드에 점수를 숨기는 종은 여기서도 숨긴다
function scoreCsv(){
  const inputs = readInputs(), { ranked, refs } = rankSpecies(inputs), keys = ACTIVE_KEYS, unknown = usedDefaults(inputs), city = cityText(inputs), date = todayText();
  const unit = k=>(SHEET_UNITS[k] || ['0~10 눈금'])[0], round = (n, d)=>Number(n.toFixed(d)); // 계절 재생 중에는 소수가 길다
  const links = src=>src ? [src.url, ...links(src.also)] : [];
  const rows = [['순위', '종', '학명', '점수', '최저점', '최고점', '신뢰도', '생존 한계 반영(0~1)',
    ...keys.map(k=>`입력 ${LABELS[k]}(${unit(k)})`), ...keys.flatMap(k=>[`${LABELS[k]} 점수(0~1)`, `${LABELS[k]} 근거`]),
    '비고', '산란기나 한 하천 자료만 쓴 변수', '기본값으로 넣은 변수', '지도 자료로 넣은 변수', '출처 링크', '서식지', '데이터 버전', '저장한 날짜']];
  [...ranked, ...refs].forEach((r, i)=>{
    const sp = r.sp, lack = noBasis(sp), range = scoreRange(sp, r, unknown);
    const scope = Object.keys(sp.factors).filter(k=>scopeOf(sp, k).length).map(k=>`${LABELS[k]}: ${scopeOf(sp, k).join(', ')}`).join(' / ');
    const note = [refReason(sp), !lack && !range && '근거가 없거나 재지 않은 변수가 없어 점수 범위가 없어요', city].filter(Boolean).join('. ');
    rows.push([i < ranked.length ? i+1 : '참고', sp.name, sp.latin, lack ? LACK_TEXT : r.total, range ? range.low : '', range ? range.high : '', confidence(sp).level, lack ? '' : round(r.gate, 3),
      ...keys.map(k=>round(inputs[k], 2)), ...keys.flatMap(k=>k in sp.factors ? [lack ? '' : round(r.perFactor[k], 3), sp.factors[k].basis] : ['', '쓰지 않음']),
      note, scope, unknown.map(k=>LABELS[k]).join(', '), usedMap(inputs).map(k=>LABELS[k]).join(', '), links(sp.src).join(' | '), HABITATS[currentHabitat].label, DATA_VERSION, date]);
  });
  return '\uFEFF' + rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
}
function exportScoreCsv(){
  if(!filteredSpecies().length){ toast('저장할 종이 없어요. 종 골라 보기를 해제해 주세요.', 'error'); return; }
  saveCsv(scoreCsv(), reportFilename().replace('리포트', '점수표').replace('.pdf', '.csv'));
}
function exportCompareCsv(){
  saveCsv(compareCsv(), reportFilename().replace('리포트', '지점비교').replace('.pdf', '.csv'));
}
function saveCsv(text, filename){
  const url = URL.createObjectURL(new Blob([text], { type:'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 60000);
  toast('CSV 저장을 시작했습니다');
}

// ---- 지점 저장 모달 (native prompt() 대신 자체 UI 사용) ----
let pendingSite = null;
function saveSite(){
  const inputs = readInputs(), filled = usedDefaults(inputs), mapped = usedMap(inputs);
  pendingSite = Object.assign({ habitat: currentHabitat, inputs }, filled.length ? { filled } : {}, mapped.length ? { mapped } : {});
  const input = document.getElementById('site-name-input');
  input.value = '';
  document.getElementById('name-modal').style.display = 'flex';
  input.focus();
}
function cancelSiteModal(){
  document.getElementById('name-modal').style.display = 'none';
  pendingSite = null;
}
async function confirmSiteModal(){
  if(!pendingSite) return;
  const raw = document.getElementById('site-name-input').value.trim();
  // 이름을 비우면 이 서식지에서 아직 안 쓴 번호를 붙여 표에서 구분되게 한다
  const used = new Set(savedSites.filter(s=>s.habitat===pendingSite.habitat).map(s=>s.name));
  let n = 1;
  while(used.has(`지점 ${n}`)) n++;
  const name = (raw || `지점 ${n}`).slice(0,30);
  const site = Object.assign({ name }, pendingSite);
  document.getElementById('name-modal').style.display = 'none';
  pendingSite = null;

  if(backendDb && backendUserId){
    try{
      await sitesCol().add(Object.assign({}, site, { createdAt: Date.now() }));
      toast(`"${name}" 지점을 계정에 저장했습니다`);
      return;
    }catch(e){ console.warn('site save failed, falling back to session-only', e); }
  }
  savedSites.push(Object.assign({ id:'site-'+Date.now() }, site));
  toast(`"${name}" 지점을 저장했습니다`);
  storeSites();
  if(currentMode==='compare') render();
}
document.getElementById('site-name-input').addEventListener('keydown', e=>{
  if(e.key === 'Enter') confirmSiteModal();
  if(e.key === 'Escape') cancelSiteModal();
});
document.getElementById('name-modal').addEventListener('click', e=>{
  if(e.target.id === 'name-modal') cancelSiteModal();
});

// 조사표로 읽은 지점을 한꺼번에 저장한다. 되돌릴 때 쓸 id를 돌려준다
async function addSites(sites){
  if(backendDb && backendUserId){
    try{
      const at = Date.now();
      await Promise.all(sites.map((s,i)=>sitesCol().add(Object.assign({}, s, { createdAt:at + i }))));
      return [];
    }catch(e){ console.warn('sites save failed, falling back to session-only', e); }
  }
  const stamp = Date.now(), added = sites.map((s,i)=>Object.assign({ id:`site-${stamp}-${i}` }, s));
  savedSites.push(...added);
  storeSites();
  return added.map(s=>s.id);
}

function swapChange(){
  const a = document.getElementById('change-a'), b = document.getElementById('change-b');
  [a.value, b.value] = [b.value, a.value];
  render();
}

function removeSite(id){
  if(backendDb && backendUserId){
    sitesCol().doc(id).delete().catch(e=>console.warn('delete failed', e));
    toast('지점을 삭제했습니다');
    return;
  }
  savedSites = savedSites.filter(s=>s.id!==id);
  storeSites();
  toast('지점을 삭제했습니다');
  render();
}

// ---- 지점을 이 기기에 남겨 두기: 새로고침해도 유지된다 ----
function storeSites(){
  try{ localStorage.setItem('sites', JSON.stringify(savedSites)); }catch(e){ /* 저장이 막혀도 이번 화면에서는 동작한다 */ }
}
function loadSites(){
  try{
    const list = JSON.parse(localStorage.getItem('sites') || '[]');
    savedSites = (Array.isArray(list) ? list : []).filter(s=>s && typeof s.id === 'string' && typeof s.name === 'string' && Object.hasOwn(HABITATS, s.habitat)
      && s.inputs && HABITATS[s.habitat].keys.every(k=>Number.isFinite(s.inputs[k])));
  }catch(e){ savedSites = []; }
}

// ---- 백엔드(db 캡ability): 발행된 링크에서 열었을 때만 활성화됨 ----
let backendDb = null, backendUserId = null;
function sitesCol(){ return backendDb.collection('data/users/' + backendUserId); }
function setBackendStatus(text){
  const el = document.getElementById('backend-status');
  if(el) el.textContent = text;
}
async function initBackend(){
  try{
    const c = window.claude;
    if(!c || typeof c.use !== 'function') return;
    const [dbNs, userNs] = await Promise.all([c.use('db'), c.use('user')]);
    if(!dbNs || !userNs) return;
    const id = await userNs.id();
    if(!id) return;
    backendDb = dbNs; backendUserId = id;
    sitesCol().onSnapshot(
      snap=>{
        savedSites = snap.docs.filter(d=>d.exists).map(d=>Object.assign({id:d.id}, d.data()));
        if(currentMode==='compare') render();
      },
      err=>{ console.warn('site sync error', err); }
    );
    if(currentMode==='compare') setBackendStatus('계정에 자동 저장됩니다');
  } catch(e){ console.warn('backend unavailable', e); }
}

function showHabitatFields(){
  Object.keys(HABITATS).forEach(k=>{
    document.getElementById('tab-'+k).classList.toggle('active', k===currentHabitat);
    document.getElementById(k+'-fields').style.display = k===currentHabitat ? '' : 'none';
  });
}
// 분류 막대는 종 단위 결과가 나오는 화면에만, 묶어 보기는 계산기에만 쓴다
function showTaxBar(){
  // 종 목록은 환경 변수를 쓰지 않으므로 패널을 접고 표를 넓게 쓴다
  document.querySelector('.layout').classList.toggle('no-panel', currentMode==='directory');
  const box = document.getElementById('tax-box'), twinMode = currentMode === 'twin';
  box.style.display = ['calc','compare','twin'].includes(currentMode) ? '' : 'none';
  // 트윈은 3D 장면이 먼저 보이도록 접어서 연다. 다른 화면에서는 늘 펼친다
  box.classList.toggle('foldable', twinMode);
  box.open = !twinMode;
  ['tax-group','trust-sort'].forEach(id=>{ document.getElementById(id).style.display = currentMode==='calc' ? '' : 'none'; });
}
function toggleTaxGroup(){
  setCardOrder(!taxGrouped, false);
}
function toggleTrustSort(){
  setCardOrder(false, !trustSort);
}
// 묶어 보기와 신뢰도순은 카드 순서를 서로 다르게 정하므로 하나만 켠다
function setCardOrder(grouped, byTrust){
  taxGrouped = grouped;
  trustSort = byTrust;
  [['tax-group', grouped], ['trust-sort', byTrust]].forEach(([id, on])=>{
    const btn = document.getElementById(id);
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  render();
}
function switchHabitat(h){
  if(h === currentHabitat) return;
  document.getElementById('version-note').hidden = true; // 링크로 받은 조건을 떠났다
  stopSeason();
  hideTwinInfo();
  currentHabitat = h;
  ACTIVE_KEYS = HABITATS[h].keys;
  if(sheetResult){ sheetResult = null; showSheetResult(); }
  showHabitatFields();
  setTaxFilter({});
  initCards(activeSpecies());
  showUndoFit();
  render();
}

function switchMode(m){
  if(m === currentMode) return;
  if(m !== 'calc') stopSeason();
  if(currentMode === 'twin') stopTwin();
  hideTwinInfo();
  currentMode = m;
  if(sheetResult){ sheetResult = null; showSheetResult(); } // 불러오기 결과는 화면을 옮기면 접는다
  // 휴대폰에서는 패널이 탭 위에 있어, 패널이 사라지거나 나타나도 누른 탭이 제자리에 있게 한다
  const tabs = document.querySelector('.mode-tabs'), tabsTop = tabs.getBoundingClientRect().top;
  ['calc','compare','coexist','twin','directory'].forEach(k=>{
    document.getElementById('mode-'+k).classList.toggle('active', k===m);
    document.getElementById('view-'+k).style.display = k===m ? '' : 'none';
  });
  showTaxBar();
  document.getElementById('calc-actions').style.display = m==='calc' ? 'flex' : 'none';
  document.getElementById('results-title').textContent =
    m==='calc' ? '종별 적합도' : m==='compare' ? '지점 비교' : m==='coexist' ? '공존 분석' : m==='twin' ? '디지털 트윈' : '전체 종 목록';
  setBackendStatus(m==='compare' ? (backendDb ? '계정에 자동 저장됩니다' : '지점은 이 기기의 브라우저에만 저장돼요') : '');
  if(m === 'twin'){ startTwin(); }
  if(m === 'directory') document.getElementById('summary-line').textContent = ''; else render();
  const moved = tabs.getBoundingClientRect().top - tabsTop;
  if(Math.abs(moved) > 1) window.scrollBy({ top:moved, behavior:'instant' });
}

// 계절 재생: 달이 바뀔 때 슬라이더를 다음 값으로 부드럽게 옮긴다 (SEASON_TWEEN_MS 동안 보간)
const SEASON_STEP_MS = 700;
const SEASON_TWEEN_MS = 520;
let seasonTweenRaf = null;
function seasonEase(t){ return t<0.5 ? 2*t*t : 1 - Math.pow(-2*t+2, 2)/2; }
function setSeasonFieldsLive(keys, live){
  keys.forEach(k=>{
    const el = document.getElementById(k);
    el.step = live ? 'any' : '1';
    el.closest('.field').classList.toggle('season-live', live);
  });
}
function cancelSeasonTween(){
  if(seasonTweenRaf){ cancelAnimationFrame(seasonTweenRaf); seasonTweenRaf = null; }
}
function stepSeason(){
  const curve = SEASON_CURVES[currentHabitat];
  const keys = Object.keys(curve);
  const targets = {};
  keys.forEach(k=>{ targets[k] = curve[k][seasonMonth]; });
  document.getElementById('season-label').textContent = (seasonMonth+1) + '월';
  seasonMonth = (seasonMonth+1) % 12;

  cancelSeasonTween();
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce){
    keys.forEach(k=>{ document.getElementById(k).value = targets[k]; });
    render();
    return;
  }
  setSeasonFieldsLive(keys, true);
  const from = {};
  keys.forEach(k=>{ from[k] = Number(document.getElementById(k).value); });
  const start = performance.now();
  const frame = now=>{
    const t = Math.min(1, (now - start) / SEASON_TWEEN_MS);
    const e = seasonEase(t);
    keys.forEach(k=>{ document.getElementById(k).value = from[k] + (targets[k] - from[k]) * e; });
    render();
    if(t < 1){ seasonTweenRaf = requestAnimationFrame(frame); }
    else { seasonTweenRaf = null; keys.forEach(k=>{ document.getElementById(k).value = targets[k]; }); }
  };
  seasonTweenRaf = requestAnimationFrame(frame);
}
const ICON_CALENDAR = '<svg class="btn-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3.3" width="12" height="10.7" rx="1.2"/><path d="M2 6.3h12M5.3 2v2.6M10.7 2v2.6"/></svg>';
const ICON_PAUSE = '<svg class="btn-icon" viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="2.5" width="3" height="11" rx="0.8"/><rect x="9.5" y="2.5" width="3" height="11" rx="0.8"/></svg>';
function toggleSeason(){
  if(seasonTimer){ stopSeason(); return; }
  document.getElementById('season-btn').innerHTML = ICON_PAUSE + '재생 중지';
  seasonMonth = 0;
  stepSeason();
  seasonTimer = setInterval(stepSeason, SEASON_STEP_MS);
}
function stopSeason(){
  const wasPlaying = !!seasonTimer;
  if(seasonTimer){ clearInterval(seasonTimer); seasonTimer = null; }
  cancelSeasonTween();
  // 보간 중에 멈추면 소수 값이 남으므로 정수로 맞추고 step을 되돌린다
  Object.values(SEASON_CURVES).forEach(curve=>{
    const keys = Object.keys(curve);
    keys.forEach(k=>{ const el = document.getElementById(k); el.value = Math.round(Number(el.value)); });
    setSeasonFieldsLive(keys, false);
  });
  document.getElementById('season-btn').innerHTML = ICON_CALENDAR + '계절 재생';
  document.getElementById('season-label').textContent = '';
  if(wasPlaying) render();
}

['family','genus','species'].forEach(level=>{
  document.getElementById('tax-'+level).addEventListener('change', e=>onTaxChange(level, e.target.value));
});
Object.values(HABITATS).flatMap(h=>h.keys).forEach(f=>{
  document.getElementById(f).addEventListener('input', ()=>{ markEntered(f); render(); });
});
document.getElementById('sheet-file').addEventListener('change', e=>{
  importSheet(e.target.files[0]);
  e.target.value = ''; // 같은 파일을 고쳐서 다시 골라도 읽게 한다
});
document.getElementById('change-box').addEventListener('toggle', render);
document.getElementById('change-a').addEventListener('change', render);
document.getElementById('change-b').addEventListener('change', render);
document.getElementById('warm-box').addEventListener('toggle', ()=>renderWarm(readInputs()));
document.getElementById('coexist-a').addEventListener('change', render);
document.getElementById('coexist-b').addEventListener('change', render);

// 동적으로 그리는 버튼은 onclick 문자열 대신 data- 속성 + 이벤트 위임으로 처리
document.getElementById('dir-tbody').addEventListener('click', e=>{
  const btn = e.target.closest('.dir-link');
  if(btn) jumpToSpecies(btn.dataset.id);
});
document.getElementById('compare-table-wrap').addEventListener('click', e=>{
  const btn = e.target.closest('.site-x');
  if(btn) removeSite(btn.dataset.id);
});
document.getElementById('twin-legend').addEventListener('click', e=>{
  const btn = e.target.closest('.twin-legend-item');
  if(!btn) return;
  focusTwinSpecies(btn.dataset.id);
  document.querySelector('.twin-stage').scrollIntoView({ behavior:twinReducedMotion.matches ? 'auto' : 'smooth', block:'nearest' });
  document.getElementById('twin-info').focus({ preventScroll:true });
});
document.getElementById('twin-info-more').addEventListener('click', ()=>jumpToSpecies(document.getElementById('twin-info').dataset.id, true));
document.getElementById('twin-info').addEventListener('keydown', e=>{ if(e.key === 'Escape') hideTwinInfo(); });
document.getElementById('twin-filters').addEventListener('click', e=>{
  const btn = e.target.closest('.twin-chip');
  if(btn) toggleTwinClass(btn.dataset.cls);
});

// ---- 버튼 ----
// CSP가 인라인 onclick을 막으므로 data-action에 적힌 이름을 여기서 찾아 실행한다. 목록에 없는 이름은 무시한다.
const ACTIONS = {
  switchHabitat, switchMode, toggleTheme, resetAll, saveSite, toggleSeason, shareLink, exportReport, exportScoreCsv, copyCitation,
  switchFieldHabitat, printFieldSheet, applyFieldRecord, saveFieldRecord, clearFieldForm, editFieldRecord, removeFieldRecord, removeAllFieldRecords, exportFieldCsv, openMap, mapZoomIn, mapZoomOut, mapZoomReset, applyMapPoint,
  openChangelog,
  toggleModeledOnly, fitSpecies, fitPair, swapChange, loadSite, pickSheet, downloadSheetTemplate, undoSheet, undoFit, exportCompareCsv, toggleTaxGroup, toggleTrustSort, toggleTrust, toggleTwinMotion, hideTwinInfo, applySeomConditions, cancelSiteModal, confirmSiteModal,
  resetTax: ()=>onTaxChange('family', ''),
};
document.addEventListener('click', e=>{
  const btn = e.target.closest('[data-action]');
  if(!btn || !Object.prototype.hasOwnProperty.call(ACTIONS, btn.dataset.action)) return;
  if(btn.dataset.arg === undefined) ACTIONS[btn.dataset.action]();
  else ACTIONS[btn.dataset.action](btn.dataset.arg);
});

// ---- 초기화 ----
updateThemeIcon();
restoreFromHash();
showHabitatFields();
showTaxBar();
renderTaxBar();
['calc','compare','coexist','twin','directory'].forEach(k=>{
  document.getElementById('mode-'+k).classList.toggle('active', k===currentMode);
  document.getElementById('view-'+k).style.display = k===currentMode ? '' : 'none';
});
document.getElementById('calc-actions').style.display = currentMode==='calc' ? 'flex' : 'none';
document.getElementById('results-title').textContent =
  currentMode==='calc' ? '종별 적합도' : currentMode==='compare' ? '지점 비교' : currentMode==='coexist' ? '공존 분석' : currentMode==='twin' ? '디지털 트윈' : '전체 종 목록';

initCards(activeSpecies());
initDirectory();
initSite();
initField();
initMap();
render();
loadSites();
initBackend();
if(currentMode === 'twin') startTwin(); // 트윈 화면을 공유한 링크로 바로 들어왔을 때
if(linkedSpecies && currentMode === 'calc') jumpToSpecies(linkedSpecies);
else if(linkedSpecies && currentMode === 'twin'){
  focusTwinSpecies(linkedSpecies);
  document.querySelector('.twin-stage').scrollIntoView({ block:'center' });
}

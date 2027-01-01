// ---- 현장 조사 기록지: 종이(A4 한 장)와 폰 입력. 기록은 이 기기의 localStorage에만 두고 어디로도 보내지 않는다 ----
// 환산 눈금(pts: [잰 값, 눈금])은 SCALE_ANCHORS의 기준점을 잇는 직선이다. 기준점 사이를 직선으로 잇는 것은 자체 기준이다.
// basis: 출처 기준 = 재는 값이 자료 출처와 같음, 일부 자체 기준 = 단위나 구간만 출처를 따름, 자체 기준 = 이 사이트가 정함
const FIELD_ROWS = {
  temp:{ q:'연평균 기온', unit:'℃', basis:'출처 기준', how:'가까운 기상청 관측소의 연평균 기온(평년값)을 적어요. 그날 잰 기온은 메모에 적어요' },
  hum:{ q:'연평균 습도', unit:'%', basis:'출처 기준', how:'가까운 기상청 관측소의 연평균 상대 습도(평년값)를 적어요' },
  water:{ q:'물까지 거리', unit:'m', basis:'일부 자체 기준', how:'가장 가까운 하천이나 습지까지의 직선거리를 재요. 300m와 150m만 논문 구간이에요', pts:[[0,10],[50,8],[150,6],[300,4],[500,2],[1000,0]], scale:'0m 10 · 50m 8 · 150m 6 · 300m 4 · 500m 2 · 1km 이상 0' },
  veg:{ q:'식생 피복률', unit:'%', basis:'일부 자체 기준', how:'위에서 내려다볼 때 식물이 덮은 넓이의 비율이에요. 논문은 위성 영상으로 계산해요. 눈으로 어림하는 것과 10%를 1로 바꾸는 것은 자체 기준이에요', pts:[[0,0],[100,10]], max:100, scale:'10%가 1' },
  food:{ q:'먹이 풍부도', unit:'0~10', basis:'자체 기준', how:'보려는 종의 먹이가 거의 없으면 0, 매우 많으면 10이에요. 공통으로 쓰는 점수 기준은 찾지 못했어요' },
  dist:{ q:'도로까지 거리', unit:'m', basis:'일부 자체 기준', how:'가장 가까운 도로까지의 직선거리와 주변 땅을 적어요. 둘 중 더 큰 압력 하나만 써요. 5km 눈금은 자체 기준이에요', pts:[[500,4],[5000,2],[15000,0]], near:[500,8], scale:'시가지 10 · 도로 500m 안 8 · 농경지 7 · 500m 바로 밖 4 · 5km 2 · 15km 이상 0' },
  elev:{ q:'해발 고도', unit:'m', basis:'자체 기준', how:'지도나 고도계로 해발 고도를 재요. 구간을 뒷받침하는 논문은 아직 없어요', pts:[[0,0],[100,1],[500,5],[1000,8],[1500,10]], scale:'100m 1 · 500m 5 · 1,000m 8 · 1,500m 이상 10(가정)' },
  slope:{ q:'경사', unit:'°', basis:'일부 자체 기준', how:'경사계로 비탈의 기울기를 재요. 단위만 논문을 따르고, 60°가 넘으면 60으로 계산해요', cap:60 },
  paddy:{ q:'논 비율', unit:'%', basis:'출처 기준', how:'지도에서 반경 5km 안의 논 면적 비율을 구해요. 현장에서는 재기 어려워요' },
  fwtemp:{ q:'수온', unit:'℃', basis:'일부 자체 기준', how:'흐르는 물에 온도계를 담가 재요. 단위만 논문을 따르고, 재는 자리는 자체 기준이에요' },
  fdepth:{ q:'수심', unit:'cm', basis:'일부 자체 기준', how:'조사하는 자리의 수면에서 바닥까지 자로 재요. 단위만 논문을 따르고, 재는 자리는 자체 기준이에요' },
  flow:{ q:'유속', unit:'cm/s', basis:'일부 자체 기준', how:'조사하는 자리에서 유속계로 재요. 단위만 논문을 따르고, 재는 자리는 자체 기준이에요. 1m/s는 100cm/s예요' },
  bed:{ q:'하상', unit:'', basis:'출처 기준', how:'가장 많은 바닥 입자의 지름을 자로 재서 골라요', pick:'bed' },
  plant:{ q:'수초 피도', unit:'%', basis:'일부 자체 기준', how:'바닥에서 수초가 덮은 넓이의 비율이에요. 10%를 1로 바꾸는 것은 자체 기준이에요', pts:[[0,0],[100,10]], max:100, scale:'10%가 1' },
  fdist:{ q:'하천 교란', unit:'0~10', basis:'자체 기준', how:'자연 하천이면 0, 하천공사나 오염이 심하면 10이에요. 국내 지수(HRI)가 있지만 점수로 바꾸는 기준은 정하지 못했어요' },
  wtemp:{ q:'수온', unit:'℃', basis:'일부 자체 기준', how:'출처는 여러 해 평균(2000~2020년)이에요. 그날 잰 값이면 메모에 깊이와 함께 적어요' },
  sal:{ q:'염도', unit:'‰', basis:'일부 자체 기준', how:'염분계로 재요. 출처는 여러 해 평균(2000~2020년)이라 그날 잰 값과 다를 수 있어요' },
  depth:{ q:'수심', unit:'m', basis:'자체 기준', how:'수심계나 해도로 재요. 눈금을 뒷받침하는 논문은 없어요', pts:[[0,0],[20,3],[50,5],[100,7],[1000,10]], scale:'0m 0 · 20m 3 · 50m 5 · 100m 7 · 1,000m 이상 10' },
  oxy:{ q:'용존산소', unit:'mg/L', basis:'일부 자체 기준', how:'용존산소계로 재요. 단위만 논문을 따르고, 재는 자리는 자체 기준이에요' },
  turb:{ q:'탁도', unit:'0~10', basis:'자체 기준', how:'맑으면 0, 매우 탁하면 10이에요. 탁도계 값(NTU)을 바꾸는 기준은 없으니 메모에 적어요' },
  mfood:{ q:'먹이 풍부도', unit:'0~10', basis:'자체 기준', how:'보려는 종의 먹이가 거의 없으면 0, 매우 많으면 10이에요' },
  mdist:{ q:'선박·어업 교란', unit:'0~10', basis:'자체 기준', how:'선박과 어업이 없으면 0, 항로나 어장 옆이면 10이에요. 거리로 바꾸는 기준은 정하지 못했어요' },
};
const FIELD_LANDS = { none:'둘 다 아님', farm:'농경지', city:'시가지' }, LAND_PRESSURE = { none:0, farm:7, city:10 };
const FIELD_META = { date:10, name:30, who:30, weather:30, memo:500 }; // 글자 수 한도
const FIELD_ALERT = '멸종위기종의 정확한 위치를 공개하지 마세요';

let fieldHabitat = 'land', fieldRecords = [], fieldEditing = null;

function fieldNumber(raw){
  const s = String(raw).replace(/[,\s]/g, '');
  return /^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(s) ? Number(s) : NaN;
}
function alongPoints(pts, x){
  if(x <= pts[0][0]) return pts[0][1];
  for(let i=1; i<pts.length; i++){
    const [x0, y0] = pts[i-1], [x1, y1] = pts[i];
    if(x <= x1) return y0 + (y1 - y0)*(x - x0)/(x1 - x0);
  }
  return pts[pts.length-1][1];
}
// 계산기 슬라이더의 간격에 맞춘 값. 눈금은 1 단위, 수심과 유속은 5 단위다
function snapToSlider(k, v){
  const el = document.getElementById(k), min = Number(el.min), step = Number(el.step);
  return Number((min + Math.round((v - min)/step + 1e-9)*step).toFixed(3));
}
// 적은 값 하나를 계산기 값으로 바꾼다. 돌려주는 것: empty(모름), error(이유), value(계산기 값)
function fieldValue(k, v){
  const row = FIELD_ROWS[k], raw = String(v[k] ?? '').trim(), { min, max } = sheetRange(k);
  const city = k === 'dist' && v.land === 'city';
  if(!raw && !city) return k === 'dist' && v.land === 'farm' ? { error:'농경지라면 도로까지 거리도 적어 주세요' } : { empty:true };
  if(row.pick) return { value:Number(raw) };
  const n = raw ? fieldNumber(raw) : 0;
  if(!Number.isFinite(n)) return { error:'숫자로 적어 주세요' };
  if(row.pts){
    if(n < 0 || n > (row.max || Infinity)) return { error:row.max ? `0~${row.max} 사이로 적어 주세요` : '0보다 작을 수 없어요' };
    let y = row.near && n <= row.near[0] ? row.near[1] : alongPoints(row.pts, n);
    if(k === 'dist') y = city ? 10 : Math.max(y, LAND_PRESSURE[v.land] || 0);
    return { value:snapToSlider(k, y) };
  }
  const x = row.cap ? Math.min(n, row.cap) : n;
  if(x < min || x > max) return { error:`계산기는 ${min}~${max}만 계산할 수 있어요`, outside:n };
  return { value:snapToSlider(k, x), moved:snapToSlider(k, x) !== n, capped:x !== n };
}
function fieldUnit(k){ return /^0~10$/.test(FIELD_ROWS[k].unit) || FIELD_ROWS[k].pts || FIELD_ROWS[k].pick ? '' : FIELD_ROWS[k].unit; }
function defaultText(k){
  const d = Object.values(HABITATS).find(h=>h.keys.includes(k)).defaults[k];
  return k === 'bed' ? bedName(d) : fieldUnit(k) ? `${d}${fieldUnit(k)}` : `눈금 ${d}`;
}
function fieldOutHtml(k, v){
  const r = fieldValue(k, v), row = FIELD_ROWS[k];
  if(r.empty) return `모름. 기본값 ${escapeHtml(defaultText(k))} 사용`;
  if(r.error) return `<span class="field-bad">${escapeHtml(r.error)}</span>`;
  if(row.pick) return `눈금 ${r.value}`;
  if(row.pts) return `눈금 ${r.value} <span>(${escapeHtml(k === 'dist' ? distText(v) : anchorText(k, r.value).text)})</span>`;
  return `계산기 값 ${r.value}${escapeHtml(fieldUnit(k))}${r.capped ? ` <span>(${row.cap}${escapeHtml(row.unit)}가 넘으면 ${row.cap}으로 계산)</span>` : r.moved ? ' <span>(계산기 간격에 맞춤)</span>' : ''}`;
}
function distText(v){
  const n = fieldNumber(v.dist || '');
  return v.land === 'city' ? '시가지' : n <= 500 ? '도로 500m 안' : v.land === 'farm' ? '농경지' : '도로 거리로 환산';
}

// ---- 저장: 기록(field-records)과 적다 만 내용(field-draft) ----
function cleanFieldRecord(r){
  if(!r || typeof r !== 'object' || !Object.hasOwn(HABITATS, r.habitat)) return null;
  const out = { id:String(r.id || ''), habitat:r.habitat, v:{} };
  Object.keys(FIELD_META).forEach(k=>{ out[k] = typeof r[k] === 'string' ? r[k].slice(0, FIELD_META[k]) : ''; });
  const v = r.v && typeof r.v === 'object' ? r.v : {};
  Object.keys(FIELD_ROWS).forEach(k=>{ if(typeof v[k] === 'string' && v[k].trim()) out.v[k] = v[k].trim().slice(0, 20); });
  if(out.v.bed && !SCALE_ANCHORS.bed.anchors.some(a=>String(a.v) === out.v.bed)) delete out.v.bed;
  if(v.land === 'farm' || v.land === 'city') out.v.land = v.land;
  return out;
}
function readStored(key){ try{ return JSON.parse(localStorage.getItem(key)); }catch(e){ return null; } }
function writeStored(key, value){
  try{ if(value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch(e){ return false; }
}
function loadFieldRecords(){
  const list = readStored('field-records');
  if(Array.isArray(list)) fieldRecords = list.map(cleanFieldRecord).filter(r=>r && r.id);
}
function storeFieldRecords(){
  if(writeStored('field-records', fieldRecords)) return true;
  toast('이 브라우저가 저장을 막고 있어요. 창을 닫기 전에 CSV로 저장해 주세요', 'error');
  return false;
}

// ---- 화면 ----
function fieldForm(){
  const r = { id:fieldEditing || '', habitat:fieldHabitat, v:{} };
  Object.keys(FIELD_META).forEach(k=>{ r[k] = document.getElementById('fm-' + k).value.trim(); });
  HABITATS[fieldHabitat].keys.forEach(k=>{ r.v[k] = document.getElementById('fs-' + k).value; });
  if(fieldHabitat === 'land') r.v.land = document.getElementById('fs-land').value;
  return cleanFieldRecord(r);
}
function fieldHasContent(r){ return !!(r.name || r.who || r.weather || r.memo || Object.keys(r.v).length); }
function fillFieldForm(r){
  fieldHabitat = r.habitat;
  fieldEditing = r.id || null;
  renderFieldRows(r.v);
  Object.keys(FIELD_META).forEach(k=>{ document.getElementById('fm-' + k).value = r[k] || (k === 'date' ? todayText() : ''); });
  showFieldState();
}
function renderFieldRows(v){
  document.getElementById('field-rows').innerHTML = HABITATS[fieldHabitat].keys.map(k=>{
    const row = FIELD_ROWS[k], id = 'fs-' + k, minus = sheetRange(k).min < 0, val = escapeHtml(v[k] || ''), desc = `aria-describedby="fh-${k} fo-${k}"`;
    const control = row.pick
      ? `<select id="${id}" ${desc}><option value="">모름</option>${SCALE_ANCHORS[row.pick].anchors.map(a=>`<option value="${a.v}"${String(a.v) === v[k] ? ' selected' : ''}>${escapeHtml(a.label)}</option>`).join('')}</select>`
      : `<input type="text" id="${id}"${minus ? '' : ' inputmode="decimal"'} maxlength="20" autocomplete="off" placeholder="모름" value="${val}" ${desc}><span class="fs-unit">${escapeHtml(row.unit)}</span>`;
    const land = k === 'dist' ? `<label class="fs-land">주변 땅 <select id="fs-land">${Object.entries(FIELD_LANDS).map(([x, t])=>`<option value="${x}"${x === v.land ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : '';
    return `<div class="fs-row"><label class="fs-name" for="${id}">${escapeHtml(row.q)}</label> <span class="src-level">${row.basis}</span>
      <p class="fs-how" id="fh-${k}">${escapeHtml(row.how)}</p><div class="fs-control">${control}</div>${land}<p class="fs-out" id="fo-${k}">${fieldOutHtml(k, v)}</p></div>`;
  }).join('');
}
function showFieldState(){
  Object.keys(HABITATS).forEach(h=>{
    const b = document.getElementById('field-tab-' + h);
    b.classList.toggle('active', h === fieldHabitat);
    b.setAttribute('aria-pressed', String(h === fieldHabitat));
  });
  document.getElementById('field-save').textContent = fieldEditing ? '고친 내용 저장' : '기록 저장';
  renderFieldList();
}
function renderFieldList(){
  const list = fieldRecords.filter(r=>r.habitat === fieldHabitat), label = HABITATS[fieldHabitat].label;
  document.getElementById('field-list-title').textContent = `저장한 ${label} 기록 ${list.length}개`;
  document.getElementById('field-list-tools').hidden = !list.length;
  document.getElementById('field-list').innerHTML = list.map(r=>{
    const keys = HABITATS[r.habitat].keys, n = keys.filter(k=>!fieldValue(k, r.v).empty).length, name = r.name || '이름 없는 지점', id = escapeHtml(r.id);
    const btn = (act, text)=>`<button type="button" class="ghost-btn" data-action="${act}" data-arg="${id}" aria-label="${escapeHtml(name)} ${text}">${text}</button>`;
    return `<li><div><strong>${escapeHtml(name)}</strong><p>${escapeHtml(r.date || '날짜 없음')} · ${keys.length}개 가운데 ${n}개 적음${r.id === fieldEditing ? ' · 고치는 중' : ''}</p></div><div class="fs-actions">${btn('applyFieldRecord', '계산기에 넣기')}${btn('editFieldRecord', '고치기')}${btn('removeFieldRecord', '지우기')}</div></li>`;
  }).join('');
}
function onFieldInput(){
  const r = fieldForm();
  HABITATS[fieldHabitat].keys.forEach(k=>{
    const el = document.getElementById('fo-' + k), html = fieldOutHtml(k, r.v);
    if(el.innerHTML !== html) el.innerHTML = html;
    document.getElementById('fs-' + k).setAttribute('aria-invalid', String(!!fieldValue(k, r.v).error));
  });
  writeStored('field-draft', fieldHasContent(r) ? r : null); // 적다가 화면이 꺼져도 남게 한다
}
function switchFieldHabitat(h){
  if(h === fieldHabitat) return;
  const r = fieldForm();
  // 서식지를 바꾸면 변수가 달라진다. 적은 값은 지금 서식지의 것이라 버리기 전에 저장하게 한다
  if(Object.keys(r.v).length && !armed('field-tab-' + h, '적던 값은 지워져요. 한 번 더 누르면 바꿔요')) return;
  fillFieldForm({ ...r, id:'', habitat:h, v:{} });
  onFieldInput();
}
// 되돌릴 수 없는 일은 5초 안에 한 번 더 눌러야 한다
let armedKey = '', armedAt = 0;
function armed(key, msg){
  if(armedKey === key && Date.now() - armedAt < 5000){ armedKey = ''; return true; }
  armedKey = key; armedAt = Date.now();
  toast(msg, 'error');
  return false;
}
function saveFieldRecord(){
  const r = fieldForm();
  if(!fieldHasContent(r)){ toast('적은 내용이 없어요', 'error'); return; }
  loadFieldRecords(); // 다른 창에서 저장한 기록을 덮어쓰지 않는다
  const i = fieldRecords.findIndex(x=>x.id === fieldEditing);
  if(i >= 0) fieldRecords[i] = r;
  else { r.id = `field-${Date.now()}`; fieldRecords.unshift(r); }
  const ok = storeFieldRecords();
  writeStored('field-draft', null);
  fillFieldForm({ habitat:fieldHabitat, v:{}, who:r.who, weather:r.weather, date:r.date }); // 다음 지점을 바로 적게 조사자와 날씨는 남긴다
  if(ok) toast('이 기기에 저장했습니다');
  document.getElementById('field-list-title').focus();
}
function clearFieldForm(){
  if(fieldHasContent(fieldForm()) && !armed('clear', '한 번 더 누르면 적던 내용을 비워요')) return;
  fillFieldForm({ habitat:fieldHabitat, v:{} });
  writeStored('field-draft', null);
}
function editFieldRecord(id){
  const r = fieldRecords.find(x=>x.id === id);
  if(!r || (Object.keys(fieldForm().v).length && fieldEditing !== id && !armed('edit' + id, '적던 값이 지워져요. 한 번 더 누르면 불러와요'))) return;
  fillFieldForm(r);
  onFieldInput();
  document.getElementById('field-box').open = true;
  document.getElementById('field-box').scrollIntoView();
  document.getElementById('fm-name').focus({ preventScroll:true });
}
function removeFieldRecord(id){
  if(!armed('del' + id, '한 번 더 누르면 지워요. 되돌릴 수 없어요')) return;
  loadFieldRecords();
  fieldRecords = fieldRecords.filter(r=>r.id !== id);
  if(fieldEditing === id) fieldEditing = null;
  if(storeFieldRecords()) toast('기록을 지웠습니다');
  showFieldState();
  document.getElementById('field-list-title').focus();
}
function removeAllFieldRecords(){
  const label = HABITATS[fieldHabitat].label;
  if(!armed('all' + fieldHabitat, `한 번 더 누르면 ${label} 기록을 모두 지워요. 되돌릴 수 없어요`)) return;
  loadFieldRecords();
  fieldRecords = fieldRecords.filter(r=>r.habitat !== fieldHabitat);
  fieldEditing = null;
  if(storeFieldRecords()) toast(`${label} 기록을 모두 지웠습니다`);
  showFieldState();
  document.getElementById('field-list-title').focus();
}

// ---- 계산기에 넣기 ----
function applyFieldRecord(id){
  const r = id === undefined ? fieldForm() : fieldRecords.find(x=>x.id === id);
  if(!r) return;
  const bad = applyFieldValues(r.habitat, r.v);
  if(bad && id === undefined) document.getElementById('fs-' + bad).focus();
}
// 적은 값을 계산기에 넣는다. 넣을 수 없는 값이 있으면 그 변수를 돌려준다. fromMap이면 지도 자료라고 표시한다
function applyFieldValues(habitat, v, fromMap){
  const keys = HABITATS[habitat].keys, got = Object.fromEntries(keys.map(k=>[k, fieldValue(k, v)])), bad = keys.find(k=>got[k].error);
  if(bad){ toast(`${FIELD_ROWS[bad].q}: ${got[bad].error}`, 'error'); return bad; }
  const unknown = keys.filter(k=>got[k].empty);
  if(unknown.length === keys.length){ toast('적은 값이 없어요. 하나라도 적어 주세요', 'error'); return; }
  switchHabitat(habitat);
  stopSeason();
  resetAll();
  const values = Object.fromEntries(keys.filter(k=>!got[k].empty).map(k=>[k, got[k].value]));
  setInputs(values);
  setSources(unknown, fromMap ? values : {});
  switchMode('calc');
  render();
  document.getElementById('tool').scrollIntoView();
  toast(fromMap ? '지도 자료를 계산기에 넣었습니다' : '기록한 값을 계산기에 넣었습니다');
}

// ---- CSV. 계산기 값 열은 '조사표 불러오기'가 그대로 읽는 이름이다 ----
function fieldCsv(habitat){
  const keys = HABITATS[habitat].keys, raw = k=>`${FIELD_ROWS[k].q} 적은 값${FIELD_ROWS[k].unit ? `(${FIELD_ROWS[k].unit})` : ''}`;
  const rows = [['날짜', '지점', '조사자', '날씨', '메모', ...keys.flatMap(k=>k === 'dist' ? [raw(k), '주변 땅'] : [raw(k)]),
    ...keys.map(k=>`${sheetFieldName(k)}(${SHEET_UNITS[k] ? SHEET_UNITS[k][0] : '0~10'})`), '모름(기본값으로 계산)', '서식지', '데이터 버전']];
  fieldRecords.filter(r=>r.habitat === habitat).forEach(r=>{
    const got = keys.map(k=>fieldValue(k, r.v)), num = s=>Number.isFinite(fieldNumber(s)) ? fieldNumber(s) : s;
    const shown = k=>r.v[k] === undefined ? '모름' : k === 'bed' ? SCALE_ANCHORS.bed.anchors.find(a=>String(a.v) === r.v.bed).label : num(r.v[k]);
    rows.push([r.date, r.name, r.who, r.weather, r.memo, ...keys.flatMap(k=>k === 'dist' ? [shown(k), FIELD_LANDS[r.v.land || 'none']] : [shown(k)]),
      ...got.map(g=>g.empty ? '' : g.error ? g.outside ?? '' : g.value), keys.filter((k, i)=>got[i].empty).map(k=>LABELS[k]).join(', '), HABITATS[habitat].label, DATA_VERSION]);
  });
  return '\uFEFF' + rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
}
function exportFieldCsv(){ saveCsv(fieldCsv(fieldHabitat), `현장기록_${HABITATS[fieldHabitat].label.replace('·', '')}_${todayText()}.csv`); }

// ---- 종이 기록지 (A4 한 장) ----
function fieldSheetHtml(habitat){
  const box = text=>`<span class="fp-check">□ ${escapeHtml(text)}</span>`, line = '<span class="fp-line"></span>';
  return `<h1>현장 조사 기록지 · ${escapeHtml(HABITATS[habitat].label)}</h1>
    <table class="fp-head"><tbody><tr><th>날짜</th><td></td><th>지점</th><td></td></tr><tr><th>조사자</th><td></td><th>날씨</th><td></td></tr></tbody></table>
    <table class="fp-main"><thead><tr><th>항목</th><th>재는 방법</th><th>적는 칸</th></tr></thead><tbody>${HABITATS[habitat].keys.map(k=>{
      const row = FIELD_ROWS[k];
      const write = row.pick ? SCALE_ANCHORS[row.pick].anchors.map(a=>box(a.label)).join('') : `${line} ${escapeHtml(row.unit)}${k === 'dist' ? `<br>${box('농경지')}${box('시가지')}` : ''}`;
      return `<tr><th>${escapeHtml(row.q)}<small>${row.basis}</small></th><td>${escapeHtml(row.how)}${row.scale ? `<small>눈금: ${escapeHtml(row.scale)}</small>` : ''}</td><td>${write} ${box('모름')}</td></tr>`;
    }).join('')}</tbody></table>
    <div class="fp-memo"><strong>메모</strong></div>
    <p class="fp-alert">${FIELD_ALERT}</p>
    <p>재지 못한 값은 '모름'에 표시하세요. 계산할 때는 기본값을 씁니다. 눈금 사이 값은 직선으로 이어 계산합니다(자체 기준). habitat-scorecard.vercel.app · 데이터 버전 ${DATA_VERSION}</p>`;
}
function printFieldSheet(){
  document.getElementById('field-print').innerHTML = fieldSheetHtml(fieldHabitat);
  document.body.classList.add('print-field');
  window.addEventListener('afterprint', ()=>document.body.classList.remove('print-field'), { once:true });
  window.print();
}

function initField(){
  document.getElementById('field-alert').textContent = FIELD_ALERT;
  loadFieldRecords();
  const draft = cleanFieldRecord(readStored('field-draft'));
  if(draft && !fieldRecords.some(r=>r.id === draft.id)) draft.id = '';
  fillFieldForm(draft || { habitat:currentHabitat, v:{} });
  if(draft) document.getElementById('field-box').open = true;
  const form = document.getElementById('field-form');
  form.addEventListener('input', onFieldInput);
  form.addEventListener('submit', e=>e.preventDefault());
}

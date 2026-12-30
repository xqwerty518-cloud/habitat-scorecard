// ---- 조사표 불러오기: 여러 지점의 환경값을 CSV 한 장으로 넣는다. 파일은 브라우저 안에서만 읽는다 ----
const SHEET_MAX_ROWS = 50, SHEET_MAX_BYTES = 1024*1024;
// 단위가 있는 변수. 열 이름의 단위가 다르면(예: 수심(m)) 값을 잘못 읽지 않도록 받지 않는다
const SHEET_UNITS = {
  temp:['°C','℃','도'], hum:['%'], slope:['°','도'], paddy:['%'],
  fwtemp:['°C','℃','도'], fdepth:['cm'], flow:['cm/s'],
  wtemp:['°C','℃','도'], sal:['‰','psu'], oxy:['mg/L'],
};
let sheetResult = null; // 마지막 불러오기 결과

function sheetFieldName(key){ return document.querySelector(`label[for="${key}"]`).textContent.replace(/\s*\(.*\)/, ''); }
function sheetRange(key){ const el = document.getElementById(key); return { min:Number(el.min), max:Number(el.max) }; }
const sheetPlain = s=>String(s).normalize('NFC').replace(/\(.*?\)|\[.*?\]|\s/g, '');

// 엑셀의 'CSV(쉼표로 분리)'는 한글 윈도에서 CP949로 저장된다
function decodeSheet(buffer){
  const b = new Uint8Array(buffer);
  if(b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(buffer);
  try{ return new TextDecoder('utf-8', { fatal:true }).decode(buffer); }
  catch(e){ return new TextDecoder('euc-kr').decode(buffer); }
}
function parseSheetRows(text){
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0], sep = ['\t', ';', ','].reduce((a, c)=>first.split(c).length > first.split(a).length ? c : a, ',');
  const rows = []; let row = [], cell = '', quoted = false;
  for(let i=0; i<text.length; i++){
    const c = text[i];
    if(quoted){
      if(c !== '"') cell += c;
      else if(text[i+1] === '"'){ cell += '"'; i++; }
      else quoted = false;
    } else if(c === '"' && !cell.trim()){ quoted = true; cell = ''; }
    else if(c === sep){ row.push(cell.trim()); cell = ''; }
    else if(c === '\n' || c === '\r'){
      if(c === '\r' && text[i+1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if(cell || row.length){ row.push(cell.trim()); rows.push(row); }
  return rows;
}
// 열 이름을 환경 변수에 연결한다. 가장 많이 맞는 서식지를 고르고, 같으면 지금 서식지를 쓴다
function matchSheetColumns(header){
  const plain = header.map(sheetPlain);
  return [currentHabitat, ...Object.keys(HABITATS).filter(h=>h !== currentHabitat)].map(habitat=>{
    const cols = {};
    HABITATS[habitat].keys.forEach(k=>{
      // 해양의 수심대는 0~10 눈금이라 '수심'이라고만 적힌 열과 섞이지 않게 한다
      const names = [sheetFieldName(k).replace(/\s/g, ''), ...(k === 'depth' ? [] : [LABELS[k].replace(/\s/g, '')]), ...(k === 'temp' ? ['기온'] : [])];
      const i = plain.findIndex(p=>names.includes(p));
      if(i >= 0) cols[k] = i;
    });
    return { habitat, cols };
  }).reduce((a, b)=>Object.keys(b.cols).length > Object.keys(a.cols).length ? b : a);
}
// 조사표 글을 지점 목록으로 바꾼다. 범위를 벗어나거나 숫자가 아닌 값이 있는 줄은 넣지 않고 이유를 남긴다
function readSheet(text){
  const all = parseSheetRows(text).map((cells, i)=>({ cells, line:i+1 })).filter(r=>r.cells.some(c=>c) && !r.cells[0].startsWith('#'));
  if(all.length < 2) return { error:'조사표에 지점이 없어요. 첫 줄은 열 이름, 둘째 줄부터 지점을 적어 주세요.' };
  const header = all[0].cells, { habitat, cols } = matchSheetColumns(header), keys = Object.keys(cols);
  if(!keys.length) return { error:'환경 변수 열을 찾지 못했어요. 양식을 내려받아 열 이름을 맞춰 주세요.' };
  for(const k of keys){
    const unit = (header[cols[k]].match(/[(\[](.*?)[)\]]/) || [])[1], ok = SHEET_UNITS[k];
    if(ok && unit && /^(mm|cm|m|km|㎝|ft|[mk]m\/[sh]|cm\/s|°?[CF]|℃|℉|°|도|%|‰|psu|ppm|mg\/L)$/i.test(unit) && !ok.some(u=>u.toLowerCase() === unit.toLowerCase()))
      return { error:`'${header[cols[k]]}' 열은 단위가 달라요. ${ok[0]} 단위로 바꿔 주세요.` };
  }
  const used = new Set(Object.values(cols));
  let nameCol = header.findIndex(h=>/^(조사)?지점(명|이름)?$|^이름$|^site$|^name$/i.test(sheetPlain(h)));
  if(nameCol < 0 && !used.has(0)) nameCol = 0;
  const missing = HABITATS[habitat].keys.filter(k=>!(k in cols));
  const sites = [], problems = [];
  all.slice(1, SHEET_MAX_ROWS + 1).forEach(({ cells, line })=>{
    const inputs = {}, filled = [...missing], bad = [];
    keys.forEach(k=>{
      const raw = cells[cols[k]] || '';
      if(!raw){ filled.push(k); return; }
      const v = /^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(raw) ? Number(raw) : NaN, { min, max } = sheetRange(k);
      if(!Number.isFinite(v)) bad.push(`${sheetFieldName(k)} '${raw.slice(0, 20)}': 숫자로 적어 주세요`);
      else if(v < min || v > max) bad.push(`${sheetFieldName(k)} ${raw.slice(0, 20)}: ${min}~${max} 사이여야 해요`);
      else inputs[k] = v;
    });
    const name = (nameCol < 0 ? '' : cells[nameCol] || '').slice(0, 30);
    if(bad.length) problems.push({ line, name, text:bad.join(', ') });
    else if(!Object.keys(inputs).length) problems.push({ line, name, text:'환경값이 하나도 없어요' });
    else {
      filled.forEach(k=>{ inputs[k] = HABITATS[habitat].defaults[k]; });
      sites.push({ name, habitat, inputs, filled:HABITATS[habitat].keys.filter(k=>filled.includes(k)) });
    }
  });
  return { habitat, sites, problems, over:Math.max(0, all.length - 1 - SHEET_MAX_ROWS), ignored:header.filter((h, i)=>h && i !== nameCol && !used.has(i)) };
}
// 이름이 비면 번호를, 이미 있으면 뒤에 숫자를 붙여 표에서 구분되게 한다
function uniqueSiteName(name, used){
  let out = name, n = name ? 2 : 1;
  while(!out || used.has(out)) out = name ? `${name.slice(0, 25)} (${n++})` : `지점 ${n++}`;
  used.add(out);
  return out;
}
async function importSheet(file){
  if(!file) return;
  let r;
  try{
    const buffer = file.size > SHEET_MAX_BYTES ? null : await file.arrayBuffer(), head = buffer && new Uint8Array(buffer);
    if(!buffer) r = { error:'파일이 너무 커요. 1MB보다 작은 조사표만 읽을 수 있어요.' };
    else if((head[0] === 0x50 && head[1] === 0x4B) || (head[0] === 0xD0 && head[1] === 0xCF)) r = { error:"엑셀 파일은 바로 읽지 못해요. 엑셀에서 '다른 이름으로 저장'을 누르고 CSV를 골라 저장한 파일을 넣어 주세요." };
    else r = readSheet(decodeSheet(buffer));
  }catch(e){ console.warn('sheet read failed', e); r = { error:'파일을 읽지 못했어요. 다시 골라 주세요.' }; }
  if(!r.error && r.sites.length){
    const used = new Set(savedSites.filter(s=>s.habitat === r.habitat).map(s=>s.name));
    r.sites.forEach(s=>{ s.name = uniqueSiteName(s.name, used); });
    r.ids = await addSites(r.sites);
    switchHabitat(r.habitat);
  }
  switchMode('compare'); // 화면을 옮기면 이전 결과가 접히므로 옮긴 다음에 새 결과를 넣는다
  sheetResult = r;
  render();
  showSheetResult();
}
function showSheetResult(){
  const el = document.getElementById('sheet-result'), r = sheetResult;
  el.hidden = !r;
  if(!r){ el.innerHTML = ''; return; }
  if(r.error){ el.innerHTML = `<strong>불러오지 못했어요</strong><p>${escapeHtml(r.error)}</p>`; return; }
  const filled = r.sites.filter(s=>s.filled.length).length;
  el.innerHTML = `<strong>${r.sites.length ? `${HABITATS[r.habitat].label} 지점 ${r.sites.length}개를 불러왔어요` : '불러온 지점이 없어요'}</strong>`
    + (filled ? `<p>${filled}개 지점은 빈 값을 사이트 기본값으로 채웠어요. 어떤 값인지는 표의 '기본값으로 채움' 줄에 있어요.</p>` : '')
    + (r.problems.length ? `<p>넣지 않은 줄 ${r.problems.length}개</p><ul>${r.problems.map(p=>`<li>${p.line}번째 줄${p.name ? ` (${escapeHtml(p.name)})` : ''}: ${escapeHtml(p.text)}</li>`).join('')}</ul>` : '')
    + (r.over ? `<p>한 번에 ${SHEET_MAX_ROWS}개까지만 읽어서 ${r.over}개는 넣지 않았어요. 나눠서 넣어 주세요.</p>` : '')
    + (r.ignored.length ? `<p>쓰지 않은 열: ${escapeHtml(r.ignored.join(', ').slice(0, 200))}</p>` : '')
    + (r.ids && r.ids.length ? '<button type="button" class="ghost-btn" data-action="undoSheet">방금 불러온 지점 지우기</button>' : '');
}
function undoSheet(){
  if(!sheetResult || !sheetResult.ids) return;
  savedSites = savedSites.filter(s=>!sheetResult.ids.includes(s.id));
  sheetResult = null;
  storeSites();
  toast('방금 불러온 지점을 지웠습니다');
  showSheetResult();
  render();
}
function pickSheet(){ document.getElementById('sheet-file').click(); }
// 지금 서식지의 빈 양식. '#'으로 시작하는 줄은 설명이라 읽지 않는다
function sheetTemplate(){
  const head = ['지점'], note = ['# 설명 (이 줄은 그대로 두세요)'];
  ACTIVE_KEYS.forEach(k=>{
    const { min, max } = sheetRange(k), hint = document.getElementById(k).closest('.field').querySelector('.field-hint');
    head.push(`${sheetFieldName(k)}(${SHEET_UNITS[k] ? SHEET_UNITS[k][0] : `${min}~${max}`})`);
    note.push(`범위 ${min}~${max}${hint ? '. ' + hint.textContent.trim() : ''}`);
  });
  return '\uFEFF' + [head, note].map(r=>r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function downloadSheetTemplate(){ saveCsv(sheetTemplate(), `조사표_양식_${HABITATS[currentHabitat].label.replace('·', '')}.csv`); }

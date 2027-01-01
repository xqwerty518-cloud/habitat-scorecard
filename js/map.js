// ---- 지도에서 지점 고르기 (육상·습지). 격자 파일(grid/land.*)은 이 상자를 열 때만 받는다 ----
// 누른 위치는 이 화면 안에서만 쓴다. 주소, 공유 링크, 저장, 통계 어디에도 넣지 않는다
const MAP_LAYERS = {
  temp:{ data:'1km 격자, 1981~2010년 평균', text:x=>`${x.toFixed(1)}℃` },
  water:{ data:'250m 격자, 2026년 12월', text:x=>`약 ${Math.round(x).toLocaleString()}m`, more:'하천, 호수, 습지, 수로까지예요. 바다는 뺐어요' },
  dist:{ data:'250m 격자, 도로 2026년 12월 · 땅 2021년', more:'고속도로, 국도, 지방도 같은 큰 도로까지예요. 작은 길은 뺐어요. 칸의 절반 이상이면 농경지나 시가지로 봐요(자체 기준)' },
  elev:{ data:'500m 격자, 2011~2015년', text:x=>`약 ${Math.round(x).toLocaleString()}m`, more:'칸의 평균이에요. 나무와 건물 높이가 섞여 있어요' },
  slope:{ data:'500m 격자, 2011~2015년', text:x=>`약 ${Math.round(x)}°`, more:'칸의 평균이라 절벽처럼 좁은 비탈은 완만하게 나와요' },
  paddy:{ data:'500m 격자, 2023년', text:x=>`약 ${Math.round(x)}%` },
};
const MAP_LANDS = ['', 'none', 'farm', 'city'];
// 멀리서 볼 때의 도시 이름. 확대하면 grid/lines.json의 시군구, 읍면 이름을 쓴다
const MAP_CITIES = [['서울',37.57,126.98,1],['인천',37.46,126.71],['춘천',37.88,127.73],['강릉',37.75,128.88,1],['원주',37.34,127.92],['대전',36.35,127.38,1],['청주',36.64,127.49],['전주',35.82,127.15,1],['광주',35.16,126.85,1],['목포',34.81,126.39],['여수',34.76,127.66],['대구',35.87,128.6,1],['안동',36.57,128.73],['포항',36.02,129.34],['울산',35.54,129.31],['부산',35.18,129.08,1],['진주',35.18,128.11],['제주',33.5,126.53,1],['속초',38.21,128.59],['태백',37.16,128.99],['철원',38.15,127.31],['울릉도',37.5,130.87,1],['독도',37.24,131.87,1]];
const MAP_COS = Math.cos(36*Math.PI/180), MAP_BOX = { w:124.5, e:132, s:33, n:38.7 };
let mapGrid = null, mapLines = null, mapLoading = null, mapPicked = null, mapBase = null;
const mapView = { lat:35.85, lon:128.25, zoom:1, cursor:null };

async function loadMapFile(name){
  const get = async url=>{ const r = await fetch(url); if(!r.ok) throw new Error(`${url} ${r.status}`); return r; };
  const [meta, bin] = await Promise.all([get(`grid/${name}.json`).then(r=>r.json()), get(`grid/${name}.bin`)]);
  const raw = new Uint8Array(await new Response(bin.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if(raw.length !== meta.bytes) throw new Error('grid size');
  return [meta, raw];
}
// 길잡이 선(도로, 강, 호수)과 지명. 선은 0.5도 칸마다 묶어 화면에 보이는 묶음만 그린다
async function loadMapLines(){
  const [meta, raw] = await loadMapFile('lines'), lines = meta.groups.reduce((s, g)=>s + g.lines, 0), points = meta.groups.reduce((s, g)=>s + g.points, 0);
  const plane = (at, n, i)=>raw[at + i] | raw[at + n + i] << 8, xAt = lines*2, yAt = xAt + points*2, out = { names:meta.names };
  let line = 0, i = 0, px = 0, py = 0;
  meta.groups.forEach(g=>{
    const cells = new Map();
    for(const end = line + g.lines; line < end; line++){
      let cell;
      for(let n = plane(0, lines, line), j = 0; j < n; j++, i++){
        px = (px + plane(xAt, points, i)) & 65535; py = (py + plane(yAt, points, i)) & 65535;
        const x = px/meta.per*MAP_COS, y = py/meta.per; // 위도 1도를 1로 본 좌표
        if(!j){
          const key = `${Math.floor(x*2)},${Math.floor(y*2)}`;
          cell = cells.get(key);
          if(!cell) cells.set(key, cell = { path:new Path2D(), x0:x, x1:x, y0:y, y1:y });
          cell.path.moveTo(x, y);
        } else cell.path.lineTo(x, y);
        cell.x0 = Math.min(cell.x0, x); cell.x1 = Math.max(cell.x1, x); cell.y0 = Math.min(cell.y0, y); cell.y1 = Math.max(cell.y1, y);
      }
    }
    out[g.key] = [...cells.values()];
  });
  return out;
}
async function loadMapGrid(){
  const [meta, raw] = await loadMapFile('land');
  const grid = { west:meta.west, north:meta.north };
  let at = 0;
  // 칸마다 왼쪽 칸과의 차이를 아래 바이트, 위 바이트로 나눠 담았다
  meta.layers.forEach(({ key, per, rows, cols, unit })=>{
    const n = rows*cols, v = new Int16Array(n);
    for(let r=0, i=0; r<rows; r++) for(let c=0, sum=0; c<cols; c++, i++){ sum += raw[at+i] | raw[at+n+i] << 8; v[i] = sum; }
    at += n*2;
    grid[key] = { per, rows, cols, unit, v };
  });
  return grid;
}
function gridAt(key, lat, lon){
  const g = mapGrid[key], r = Math.floor((mapGrid.north - lat)*g.per), c = Math.floor((lon - mapGrid.west)*g.per);
  return r < 0 || c < 0 || r >= g.rows || c >= g.cols ? 0 : g.v[r*g.cols + c]*g.unit;
}
// 고른 곳의 값을 현장 기록과 같은 꼴로 돌려준다. 땅이 아니면 null
function mapValuesAt(lat, lon){
  const kind = gridAt('kind', lat, lon);
  if(!kind) return null;
  const at = k=>gridAt(k, lat, lon);
  return { temp:at('temp').toFixed(1), water:String(at('water')), dist:String(at('road')), land:MAP_LANDS[kind], elev:String(Math.max(0, at('elev'))), slope:String(at('slope')), paddy:String(at('paddy')) };
}

// ---- 그리기: 배경은 고도 격자로 직접 그린다 ----
function buildMapBase(){
  const g = mapGrid.elev, k = mapGrid.kind, canvas = document.createElement('canvas'), css = getComputedStyle(document.documentElement), dark = effectiveTheme() === 'dark';
  const rgb = name=>{ const h = css.getPropertyValue(name).trim().slice(1); return [0, 2, 4].map(i=>parseInt(h.slice(i, i+2), 16)); };
  const land = rgb('--tile-land'), high = rgb('--sage'), farm = rgb('--amber'), city = rgb('--ink-soft');
  canvas.width = g.cols; canvas.height = g.rows;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(g.cols, g.rows), px = img.data;
  for(let r=0, i=0; r<g.rows; r++) for(let c=0; c<g.cols; c++, i++){
    const j = (r*2)*k.cols + c*2, kind = Math.max(k.v[j], k.v[j+1], k.v[j+k.cols], k.v[j+k.cols+1]);
    if(!kind) continue;
    const e = g.v[i]*g.unit, left = c ? g.v[i-1]*g.unit : e, up = r ? g.v[i-g.cols]*g.unit : e;
    const shade = Math.max(-.3, Math.min(.3, ((e - left) + (e - up))/700)), t = Math.min(1, e/1300)*.8, tint = kind === 3 ? city : farm, mix = kind === 3 ? .55 : kind === 2 ? .22 : 0;
    for(let b=0; b<3; b++){
      const base = land[b] + (high[b] - land[b])*t;
      px[i*4+b] = (base + (tint[b] - base)*mix)*(1 + shade*(dark ? 1.1 : .9));
    }
    px[i*4+3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
function mapScale(el){ return Math.min(el.clientWidth/((MAP_BOX.e - MAP_BOX.w)*MAP_COS), el.clientHeight/(MAP_BOX.n - MAP_BOX.s))*mapView.zoom; } // 위도 1도의 픽셀 수
function mapToScreen(el, lat, lon){ const s = mapScale(el); return [el.clientWidth/2 + (lon - mapView.lon)*MAP_COS*s, el.clientHeight/2 - (lat - mapView.lat)*s]; }
function screenToMap(el, x, y){ const s = mapScale(el); return [mapView.lat - (y - el.clientHeight/2)/s, mapView.lon + (x - el.clientWidth/2)/(MAP_COS*s)]; }
function clampMapView(){
  const fit = (v, lo, hi)=>{ const half = (hi - lo)/2/mapView.zoom; return Math.max(lo + half, Math.min(hi - half, v)); };
  mapView.zoom = Math.max(1, Math.min(40, mapView.zoom));
  mapView.lat = fit(mapView.lat, MAP_BOX.s, MAP_BOX.n);
  mapView.lon = fit(mapView.lon, MAP_BOX.w, MAP_BOX.e);
}
function mapLabels(){
  const z = mapView.zoom;
  if(!mapLines || z < 3) return MAP_CITIES.filter(c=>c[3] || z >= 2);
  const metro = MAP_CITIES.filter(([name])=>!mapLines.names.some(n=>n[0].slice(0, -1) === name && n[3] === 0)); // 시군 이름에 없는 광역시와 섬
  return [...metro, ...mapLines.names.filter(n=>n[3] === 0 || (n[3] === 1 && z >= 8) || (n[3] === 2 && z >= 12))];
}
function drawMapLines(ctx, ratio, x, y, s, w, h, color){
  if(!mapLines) return;
  const z = mapView.zoom, grow = Math.min(2, .7 + z/12);
  const draw = (key, paint)=>mapLines[key].forEach(c=>{ if(x + c.x1*s > 0 && x + c.x0*s < w && y + c.y1*s > 0 && y + c.y0*s < h) paint(c.path); });
  const stroke = (key, name, width, alpha)=>{ ctx.strokeStyle = color(name); ctx.globalAlpha = alpha; ctx.lineWidth = width*grow/s; draw(key, p=>ctx.stroke(p)); };
  ctx.save();
  ctx.setTransform(ratio*s, 0, 0, ratio*s, ratio*x, ratio*y);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = color(z >= 2 ? '--map-river' : '--tile-water');
  draw('lake', p=>ctx.fill(p, 'evenodd'));
  if(z >= 2) stroke('river', '--map-river', 1.3, 1);
  if(z >= 5) stroke('road', '--ink-soft', .8, .55);
  if(z >= 2) stroke('big', '--rust', 1.1, .7);
  ctx.restore();
}
function drawMap(){
  const el = document.getElementById('map-canvas');
  if(!mapGrid || !el.clientWidth) return;
  clampMapView();
  const ratio = Math.min(2, window.devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight, ctx = el.getContext('2d'), css = getComputedStyle(document.documentElement), color = n=>css.getPropertyValue(n).trim();
  if(el.width !== Math.round(w*ratio) || el.height !== Math.round(h*ratio)){ el.width = Math.round(w*ratio); el.height = Math.round(h*ratio); }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = color('--tile-water'); ctx.fillRect(0, 0, w, h);
  mapBase = mapBase || buildMapBase();
  const s = mapScale(el), [x, y] = mapToScreen(el, MAP_BOX.n, MAP_BOX.w);
  ctx.imageSmoothingEnabled = mapView.zoom < 12;
  ctx.drawImage(mapBase, x, y, (MAP_BOX.e - MAP_BOX.w)*MAP_COS*s, (MAP_BOX.n - MAP_BOX.s)*s);
  drawMapLines(ctx, ratio, x, y, s, w, h, color);
  ctx.font = "500 12px 'Noto Sans KR', sans-serif"; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  const placed = [];
  mapLabels().forEach(([name, lat, lon])=>{
    const [cx, cy] = mapToScreen(el, lat, lon);
    if(cx < 0 || cy < 0 || cx > w || cy > h) return;
    const half = ctx.measureText(name).width/2, tx = Math.max(half + 4, Math.min(w - half - 4, cx));
    if(placed.some(p=>Math.abs(p[0] - tx) < p[2] + half + 6 && Math.abs(p[1] - cy) < 20)) return; // 겹치면 앞의 큰 지명만 남긴다
    placed.push([tx, cy, half]);
    ctx.fillStyle = color('--ink'); ctx.beginPath(); ctx.arc(cx, cy, 2, 0, 7); ctx.fill();
    ctx.strokeStyle = color('--paper'); ctx.lineWidth = 3; ctx.strokeText(name, tx, cy - 6); ctx.fillText(name, tx, cy - 6);
  });
  const ring = (p, r, cross)=>{
    const [cx, cy] = mapToScreen(el, p.lat, p.lon);
    [[color('--paper'), 5], [color('--rust'), 2.5]].forEach(([c, lw])=>{
      ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath();
      if(cross){ ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); } else ctx.arc(cx, cy, r, 0, 7);
      ctx.stroke();
    });
  };
  if(mapPicked) ring(mapPicked, 8);
  if(mapView.cursor) ring(mapView.cursor, 11, true);
  el.style.touchAction = mapView.zoom > 1 ? 'none' : 'pan-y'; // 다 보일 때는 손가락 하나로 화면을 내릴 수 있게 둔다
}
function zoomMap(factor, anchor){
  const el = document.getElementById('map-canvas'), p = anchor || mapView.cursor || mapPicked, before = p && mapToScreen(el, p.lat, p.lon), old = mapView.zoom;
  mapView.zoom = Math.max(1, Math.min(40, old*factor));
  const f = mapView.zoom/old;
  if(p && before[0] >= 0 && before[1] >= 0 && before[0] <= el.clientWidth && before[1] <= el.clientHeight){ // 고른 곳이 제자리에 있게 확대한다
    mapView.lat = p.lat + (mapView.lat - p.lat)/f; mapView.lon = p.lon + (mapView.lon - p.lon)/f;
  }
  drawMap();
}
function mapZoomIn(){ zoomMap(2); }
function mapZoomOut(){ zoomMap(.5); }
function mapZoomReset(){ mapView.zoom = 1; drawMap(); }

// ---- 고르기와 결과 ----
function pickOnMap(lat, lon){
  mapPicked = { lat, lon, v:mapValuesAt(lat, lon) };
  document.getElementById('map-lat').value = lat.toFixed(4);
  document.getElementById('map-lon').value = lon.toFixed(4);
  drawMap();
  renderMapResult();
}
function renderMapResult(){
  const el = document.getElementById('map-result'), p = mapPicked;
  if(!p) return;
  if(!p.v){ el.innerHTML = '<p>바다나 물 위, 또는 자료가 없는 곳이에요. 가까운 땅을 골라 주세요.</p>'; return; }
  el.innerHTML = `${p.v.land === 'city' ? `<p class="version-note map-city">${CITY_TEXT}</p>` : ''}${mapTopHtml(p.v)}<h3>고른 곳의 환경값</h3><p>격자 한 칸의 값이라 현장 값과 다를 수 있어요.</p><ul>${LAND_KEYS.map(k=>{
    const m = MAP_LAYERS[k], name = escapeHtml(FIELD_ROWS[k].q);
    if(!m) return `<li><strong>${name}</strong> <span class="src-level">직접 입력</span><p>믿을 만한 지도 자료가 없어요. 직접 넣기 전에는 기본값(${escapeHtml(defaultText(k))})을 써요</p></li>`;
    const got = k === 'dist' ? `약 ${Number(p.v.dist).toLocaleString()}m${p.v.land === 'none' ? '' : `, ${FIELD_LANDS[p.v.land]}`}` : m.text(Number(p.v[k]));
    return `<li><strong>${name}</strong> <span class="src-level">지도 자료</span><p class="map-value">${escapeHtml(got)}</p><p>${fieldOutHtml(k, p.v)}</p><p class="map-data">${escapeHtml(m.data)}${m.more ? `. ${escapeHtml(m.more)}` : ''}</p></li>`;
  }).join('')}</ul><button type="button" class="btn-primary" data-action="applyMapPoint">계산기에 넣기</button>`;
}
// 계산기에 넣으면 나올 결과를 같은 함수로 미리 보여준다. 지도에 없는 변수는 기본값이다
function mapTopHtml(v){
  const inputs = { ...HABITATS.land.defaults };
  LAND_KEYS.forEach(k=>{ const r = fieldValue(k, v); if(Number.isFinite(r.value)) inputs[k] = r.value; });
  const groups = rankSpecies(inputs, HABITATS.land.species), few = groups.refs.filter(r=>fewVars(r.sp));
  return `<p class="map-top"><strong>${escapeHtml(topLine(groups))}</strong></p>${few.length ? `<p>${FEW_TEXT}: ${few.map(r=>`${escapeHtml(r.sp.name)} ${r.total}점`).join(', ')}</p>` : ''}`;
}
function applyMapPoint(){
  if(mapPicked && mapPicked.v) applyFieldValues('land', mapPicked.v, true);
}
// 위도 칸에 '37.5663, 126.9780'처럼 함께 붙여 넣어도 읽는다
function findMapPoint(){
  const latEl = document.getElementById('map-lat'), lonEl = document.getElementById('map-lon'), pair = latEl.value.split(/[,\s]+/).filter(Boolean);
  if(pair.length === 2){ latEl.value = pair[0]; lonEl.value = pair[1]; }
  const num = s=>/^\d+(\.\d+)?$/.test(s.trim()) ? Number(s) : NaN, lat = num(latEl.value), lon = num(lonEl.value);
  if(!(lat >= MAP_BOX.s && lat <= MAP_BOX.n && lon >= MAP_BOX.w && lon <= MAP_BOX.e)){
    toast(`위도는 ${MAP_BOX.s}~${MAP_BOX.n}, 경도는 ${MAP_BOX.w}~${MAP_BOX.e} 사이의 숫자로 적어 주세요`, 'error');
    (lat >= MAP_BOX.s && lat <= MAP_BOX.n ? lonEl : latEl).focus();
    return;
  }
  if(!mapGrid){ toast('지도 자료를 아직 받는 중이에요', 'error'); return; }
  mapView.lat = lat; mapView.lon = lon; mapView.zoom = Math.max(mapView.zoom, 6); mapView.cursor = null;
  pickOnMap(lat, lon);
}

function openMap(){
  if(mapGrid){ drawMap(); return; }
  if(mapLoading) return;
  const status = document.getElementById('map-status');
  if(typeof DecompressionStream === 'undefined'){ status.textContent = '이 브라우저에서는 지도 자료를 열 수 없어요. 브라우저를 최신으로 바꾸거나 계산기에 값을 직접 넣어 주세요.'; return; }
  status.textContent = '지도 자료를 받고 있어요';
  document.getElementById('map-retry').hidden = true;
  mapLoading = loadMapGrid().then(g=>{
    mapGrid = g;
    status.textContent = '';
    document.getElementById('map-body').hidden = false;
    drawMap();
    loadMapLines().then(l=>{ mapLines = l; drawMap(); }).catch(e=>console.warn('map lines failed', e)); // 길잡이라 없어도 지점은 고를 수 있다
  }).catch(e=>{
    console.warn('map load failed', e);
    status.textContent = '지도 자료를 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
    document.getElementById('map-retry').hidden = false;
  }).finally(()=>{ mapLoading = null; });
}
function initMap(){
  const box = document.getElementById('map-box'), el = document.getElementById('map-canvas'), touches = new Map();
  let start = null, moved = false;
  box.addEventListener('toggle', ()=>{ if(box.open) openMap(); });
  document.getElementById('map-form').addEventListener('submit', e=>{ e.preventDefault(); findMapPoint(); });
  const pos = e=>{ const r = el.getBoundingClientRect(); return [e.clientX - r.left - el.clientLeft, e.clientY - r.top - el.clientTop]; };
  const middle = ()=>{ const p = [...touches.values()], n = p.length; return { x:p.reduce((s, a)=>s + a[0], 0)/n, y:p.reduce((s, a)=>s + a[1], 0)/n, d:n > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0 }; };
  el.addEventListener('pointerdown', e=>{
    if(e.button) return;
    touches.set(e.pointerId, pos(e));
    moved = touches.size > 1;
    start = middle();
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e=>{
    if(!touches.has(e.pointerId)) return;
    const two = touches.size > 1;
    touches.set(e.pointerId, pos(e));
    const now = middle();
    if(!moved && Math.hypot(now.x - start.x, now.y - start.y) < 6) return;
    moved = true;
    const [lat, lon] = screenToMap(el, start.x, start.y);
    if(two && start.d && now.d) mapView.zoom = Math.max(1, Math.min(40, mapView.zoom*now.d/start.d));
    const [lat2, lon2] = screenToMap(el, now.x, now.y); // 손가락 아래의 땅이 따라오게 한다
    mapView.lat += lat - lat2; mapView.lon += lon - lon2;
    start = now;
    drawMap();
  });
  const end = e=>{
    if(!touches.delete(e.pointerId)) return;
    if(touches.size){ start = middle(); return; }
    if(e.type === 'pointerup' && !moved){ mapView.cursor = null; pickOnMap(...screenToMap(el, ...pos(e))); }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('wheel', e=>{ // 화면을 내리던 휠이 지도에 걸리지 않게 Ctrl과 함께일 때만 확대한다
    if(!e.ctrlKey) return;
    e.preventDefault();
    const [lat, lon] = screenToMap(el, ...pos(e));
    zoomMap(Math.exp(-e.deltaY/200), { lat, lon });
  }, { passive:false });
  el.addEventListener('keydown', e=>{
    const step = { ArrowUp:[1, 0], ArrowDown:[-1, 0], ArrowLeft:[0, -1], ArrowRight:[0, 1] }[e.key], c = mapView.cursor || { ...(mapPicked || { lat:mapView.lat, lon:mapView.lon }) };
    if(step){
      const d = (e.shiftKey ? .8 : .16)/mapView.zoom;
      mapView.cursor = { lat:Math.max(MAP_BOX.s, Math.min(MAP_BOX.n, c.lat + step[0]*d)), lon:Math.max(MAP_BOX.w, Math.min(MAP_BOX.e, c.lon + step[1]*d/MAP_COS)) };
      const [x, y] = mapToScreen(el, mapView.cursor.lat, mapView.cursor.lon);
      if(x < 20 || y < 20 || x > el.clientWidth - 20 || y > el.clientHeight - 20){ mapView.lat = mapView.cursor.lat; mapView.lon = mapView.cursor.lon; }
      drawMap();
    } else if((e.key === 'Enter' || e.key === ' ') && mapView.cursor) pickOnMap(mapView.cursor.lat, mapView.cursor.lon);
    else if(e.key === '+' || e.key === '=') mapZoomIn();
    else if(e.key === '-') mapZoomOut();
    else return;
    e.preventDefault();
  });
  el.addEventListener('blur', ()=>{ if(mapView.cursor){ mapView.cursor = null; drawMap(); } });
  const repaint = ()=>{ mapBase = null; if(box.open) drawMap(); };
  new MutationObserver(repaint).observe(document.documentElement, { attributes:true, attributeFilter:['data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);
  new ResizeObserver(()=>{ if(box.open) drawMap(); }).observe(el);
}

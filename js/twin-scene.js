// ---- 디지털 트윈 배경: 지형·물·시설물·먹이 ----
// 배치 원칙: 생물 자리(twinSlot)를 먼저 정하고, 나무·집·덤불·바위는 그 자리와 물을 피해서 놓는다.
const TWIN_RADIUS = 11;        // 원형 지형의 반지름
const TWIN_POND_MAX = 3.8;     // 육상 연못의 최대 반지름
const TWIN_CRAG = { x:6.23, z:-4.53, r:3.3, h:1.5 }; // 육상 바위 비탈의 꼭대기, 반지름, 높이

// 슬라이더 값에서 나온 목표 환경(target)으로 현재 환경(env)이 매 프레임 조금씩 다가간다
const twinEnv = { habitat:'land', elev:0, pond:0, waterY:0, waterOpacity:0.8, fog:0.01, flow:0, bed:0, plant:0 };
const TWIN_ENV_NUM = ['elev','pond','waterY','waterOpacity','fog','flow','bed','plant'];

function twinSmooth(a, b, x){ const t = Math.max(0, Math.min(1, (x-a)/(b-a))); return t*t*(3-2*t); }

function twinGroundHeight(x, z){
  const d = Math.hypot(x, z);
  if(twinEnv.habitat === 'fresh'){
    // 가운데는 강바닥, 양쪽(|z|)은 수면보다 조금 높은 강둑
    const bank = twinSmooth(5.9, 7.7, Math.abs(z) + Math.sin(x*0.5)*0.25);
    return Math.sin(x*0.9)*Math.cos(z*0.8)*0.05 + bank*(twinEnv.waterY + 0.35);
  }
  if(twinEnv.habitat === 'marine') return Math.sin(x*0.45)*Math.cos(z*0.4)*0.12;
  // 언덕은 항상 0 이상으로 솟고 연못 쪽으로 갈수록 낮아진다. 그래서 고도를 올려도 물이 땅을 뚫지 않는다.
  const hill = (0.75 + Math.sin(x*0.45)*Math.cos(z*0.4)*0.55 + Math.sin(x*0.9 + z*0.3)*0.2) * twinEnv.elev;
  const r = twinEnv.pond;
  const shore = r > 0.05 ? twinSmooth(r*0.95, r + 2.4, d) : 1;
  const bowl = r > 0.05 ? -0.35*(1 - twinSmooth(r*0.5, r*1.02, d)) : 0;
  return hill*shore + bowl + TWIN_CRAG.h*(1 - twinSmooth(0.7, TWIN_CRAG.r, Math.hypot(x - TWIN_CRAG.x, z - TWIN_CRAG.z)));
}

// ---- 생물 자리 ----
function twinSlot(habitat, i, n){
  if(habitat === 'fresh'){
    const rows = n > 20 ? 5 : 4, cols = Math.ceil(n/rows), row = i%rows, col = Math.floor(i/rows);
    return { x:(col - (cols-1)/2)*3.3 + (row%2 ? 0.7 : -0.7), z:(row - (rows-1)/2)*(rows === 5 ? 2.2 : 2.7) };
  }
  const a = (i/n)*Math.PI*2;
  const r = n <= 8 ? 5 : (i%2 ? 7 : 4.9);
  return { x:Math.cos(a)*r, z:Math.sin(a)*r };
}
// 육상 종의 자리(TWIN_PLACES). 물가 종은 연못 크기에 맞춰 옮겨 다닌다. 자료에 없는 종은 풀밭 고리에 둔다.
function twinLandPlace(id, pond){
  const p = TWIN_PLACES[id], a = p ? p.deg*Math.PI/180 : 0;
  if(!p) return twinSlot('land', LAND_SPECIES.findIndex(sp=>sp.id === id), LAND_SPECIES.length);
  if(p.at === 'slope') return { x:TWIN_CRAG.x + Math.cos(a)*p.r, z:TWIN_CRAG.z + Math.sin(a)*p.r };
  let r = p.r;
  if(p.at === 'shore' || p.at === 'shallow') r = Math.max(pond + 0.95, 2.1); // 물이 없으면 마른 웅덩이 둘레
  if(p.at === 'shallow') r += (pond*0.8 - r)*twinSmooth(1.2, 2, pond);       // 물이 충분하면 얕은 물 안으로
  return { x:Math.cos(a)*r, z:Math.sin(a)*r };
}
function twinSlots(habitat){
  const list = HABITATS[habitat].species;
  return list.map((sp,i)=>habitat === 'land' ? twinLandPlace(sp.id, TWIN_POND_MAX) : twinSlot(habitat, i, list.length));
}
// 시드 고정 난수로 조건에 맞는 자리만 모은다. 자리가 모자라면 있는 만큼만 돌려준다.
function twinScatter(count, seed, ok, gap){
  const out = [];
  for(let k=0; k<6000 && out.length<count; k++){
    const a = twinSeeded(seed + k*2)*Math.PI*2, r = Math.sqrt(twinSeeded(seed + k*2 + 1))*(TWIN_RADIUS - 0.6);
    const p = { x:Math.cos(a)*r, z:Math.sin(a)*r };
    if(ok(p) && out.every(q=>Math.hypot(p.x-q.x, p.z-q.z) >= gap)) out.push(p);
  }
  return out;
}
function twinFar(p, list, d){ return list.every(q=>Math.hypot(p.x-q.x, p.z-q.z) >= d); }

// ---- 메쉬 합치기 (그리기 호출 줄이기) ----
// 색과 거칠기를 꼭짓점에 담아 모든 부품이 재질 하나를 함께 쓴다.
function twinSharedMat(opts){
  const m = new THREE.MeshStandardMaterial(Object.assign({ vertexColors:true, roughness:1 }, opts));
  m.onBeforeCompile = sh=>{
    sh.vertexShader = 'attribute float aRough;\nvarying float vRough;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = aRough;');
    sh.fragmentShader = 'varying float vRough;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vRough;');
  };
  return m;
}
const twinMats = {};
function twinMatOf(kind){ // skin: 얇은 막도 보이게 양면, solid: 앞면만
  return twinMats[kind] || (twinMats[kind] = twinSharedMat(kind === 'skin' ? { side:THREE.DoubleSide } : {}));
}
// 메쉬들을 parent 좌표의 메쉬 하나로 합친다. 원래 메쉬는 떼어 낸다.
function mergeMeshes(meshes, parent, material){
  const pos = [], nor = [], col = [], rough = [], idx = [], c = new THREE.Color(), M = new THREE.Matrix4();
  meshes.forEach(m=>{
    M.identity();
    for(let o=m; o !== parent; o=o.parent){ o.updateMatrix(); M.premultiply(o.matrix); }
    let g = m.material.flatShading && m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    if(m.material.flatShading) g.computeVertexNormals();
    g.applyMatrix4(M);
    const p = g.attributes.position, n = g.attributes.normal, vc = m.material.vertexColors && g.attributes.color, base = pos.length/3;
    for(let i=0;i<p.count;i++){
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      c.copy(m.material.color);
      col.push(c.r*(vc ? vc.getX(i) : 1), c.g*(vc ? vc.getY(i) : 1), c.b*(vc ? vc.getZ(i) : 1));
      rough.push(m.material.roughness);
    }
    if(g.index) for(let i=0;i<g.index.count;i++) idx.push(base + g.index.getX(i));
    else for(let i=0;i<p.count;i++) idx.push(base + i);
    g.dispose(); m.geometry.dispose(); m.material.dispose();
    m.parent.remove(m);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aRough', new THREE.Float32BufferAttribute(rough, 1));
  g.setIndex(idx);
  const out = new THREE.Mesh(g, material);
  out.castShadow = true;
  parent.add(out);
  return out;
}
// 물건 하나에서 따로 움직이지 않는 불투명 부품을 합친다. 따로 움직이면 userData.keep을 켠다.
function compactItem(o){
  const list = [];
  o.traverse(m=>{ if(m.isMesh && !m.material.transparent && !m.userData.keep) list.push(m); });
  if(o.isMesh || list.length < 2) return;
  mergeMeshes(list, o, twinMatOf('solid')).receiveShadow = true;
}

// ---- 모형 부품 ----
function sceneMesh(geo, color, x, y, z, opts){
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(Object.assign({ color, flatShading:true, roughness:0.85 }, opts||{})));
  m.position.set(x||0, y||0, z||0);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function extrude(points, depth){
  const s = new THREE.Shape();
  points.forEach(([x,y],i)=> i ? s.lineTo(x,y) : s.moveTo(x,y));
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled:false });
}

// 잎 뭉치: 표면을 울퉁불퉁하게 하고, 들어간 곳과 아래쪽을 어둡게 칠한다
function leafBlob(r, seed){
  const g = new THREE.SphereGeometry(r, 14, 11), p = g.attributes.position, col = [];
  for(let i=0;i<p.count;i++){
    const x = p.getX(i)/r, y = p.getY(i)/r, z = p.getZ(i)/r;
    const n = Math.sin(x*7 + seed)*Math.sin(y*8 + seed*1.3)*Math.sin(z*7 + seed*0.7) + Math.sin(x*13 + z*11 + seed)*0.35*(1-Math.abs(y));
    const k = 1 + n*0.16;
    p.setXYZ(i, x*r*k, y*r*k*0.9, z*r*k);
    const c = 0.82 + n*0.22 + y*0.16;
    col.push(c, c, c*0.95);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// 침엽수 한 층: 가지 끝이 들쭉날쭉 처진 치마 모양
function needleTier(r, h, seed){
  const N = 22, pos = [0,h*0.6,0], col = [1.05,1.05,1], idx = [];
  for(let i=0;i<N;i++){
    const a = i/N*Math.PI*2, k = (i%2 ? 0.72 : 1)*(0.9 + twinSeeded(seed + i)*0.2);
    pos.push(Math.cos(a)*r*0.5*k,h*0.12,Math.sin(a)*r*0.5*k, Math.cos(a)*r*k,-h*0.3 + (i%2 ? 0.05 : 0),Math.sin(a)*r*k);
    col.push(0.9,0.9,0.88, i%2 ? 0.68 : 0.98,i%2 ? 0.68 : 0.98,i%2 ? 0.66 : 0.92);
    const j = (i+1)%N;
    idx.push(0,1+j*2,1+i*2, 1+i*2,1+j*2,2+i*2, 1+j*2,2+j*2,2+i*2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// 하늘다람쥐가 앉는 큰 나무. 굵은 가지가 +X로 뻗고, 가지 윗면 높이가 TWIN_PERCH_Y다.
const TWIN_PERCH_Y = 0.92;
function buildPerchTree(){
  const g = new THREE.Group();
  g.add(sceneMesh(new THREE.CylinderGeometry(0.09,0.16,1.6,9), 0x6B5A3E, 0,0.78,0));
  const branch = sceneMesh(new THREE.CylinderGeometry(0.045,0.075,1.45,8), 0x6B5A3E, 0.7,TWIN_PERCH_Y-0.055,0);
  branch.rotation.z = -Math.PI/2;
  g.add(branch);
  return g;
}
// 바위 비탈의 겉면. 땅 위에 얇게 덮고 높이는 updateTwinTerrain에서 맞춘다.
function buildCrag(){
  const geo = new THREE.RingGeometry(0.001, 1, 34, 11), p = geo.attributes.position, col = [], c = new THREE.Color();
  geo.rotateX(-Math.PI/2);
  for(let i=0;i<p.count;i++){
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), R = (TWIN_CRAG.r - 0.75)*(1 + Math.sin(a*5)*0.08 + Math.sin(a*9 + 1)*0.06);
    p.setXYZ(i, TWIN_CRAG.x + x*R, 0, TWIN_CRAG.z + z*R);
    c.setHex(0x8C8A80).multiplyScalar(0.8 + twinSeeded(i*3 + 11)*0.36);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness:1, vertexColors:true, flatShading:true }));
  m.receiveShadow = true;
  return m;
}
function buildBoulder(k, size){
  const g = new THREE.Group(), m = sceneMesh(new THREE.DodecahedronGeometry(size,0), [0x8E8C82,0x77766E,0xA19C8C][k%3]);
  m.scale.set(1,0.75,0.85); m.position.y = size*0.2;
  g.add(m);
  return g;
}

function buildHouse(i){
  const g = new THREE.Group();
  const wall = [0xE9DFC8, 0xD9C7A5, 0xEDE8DC, 0xCFB693, 0xDDD5C3][i%5];
  const roof = [0x9A4B3A, 0x4E5B66, 0x7A5138, 0x56705A, 0x8A3F35][i%5];
  const w = 1.25, h = 0.62, d = 0.95;
  g.add(sceneMesh(new THREE.BoxGeometry(w, h, d), wall, 0, h/2, 0));
  const r = sceneMesh(extrude([[-d/2-0.12,0],[d/2+0.12,0],[0,0.46]], w+0.2), roof, -(w+0.2)/2, h, 0);
  r.rotation.y = Math.PI/2;
  g.add(r);
  g.add(sceneMesh(new THREE.BoxGeometry(0.2, 0.36, 0.03), 0x5E4329, 0, 0.18, d/2+0.01));
  [-0.38, 0.38].forEach(x=>{
    g.add(sceneMesh(new THREE.BoxGeometry(0.25, 0.21, 0.02), 0xF7F3E8, x, 0.36, d/2+0.005));
    g.add(sceneMesh(new THREE.BoxGeometry(0.19, 0.15, 0.03), 0x86AFC2, x, 0.36, d/2+0.01));
  });
  g.add(sceneMesh(new THREE.BoxGeometry(0.15, 0.42, 0.15), 0x8E6A55, 0.36, h+0.36, -0.14));
  // 굴뚝 연기
  g.userData.smoke = [0,1,2].map(k=>{
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.08, 7, 6), new THREE.MeshBasicMaterial({ color:0xE8E8E4, transparent:true, opacity:0, depthWrite:false }));
    s.userData.k = k/3;
    s.position.set(0.36, h+0.6, -0.14);
    g.add(s);
    return s;
  });
  return g;
}

// 선박: 뱃머리는 +X. type 0 어선, 1 화물선, 2 여객선, 3 소형 보트
function buildBoat(type){
  const g = new THREE.Group();
  const L = [1.7, 2.7, 2.1, 1.2][type], W = [0.6, 0.8, 0.75, 0.48][type], H = [0.34, 0.42, 0.38, 0.24][type];
  const hullColor = [0x3E6B7A, 0x8A3F35, 0xEDE8DC, 0xD98A3D][type];
  const outline = k=>[[-L/2*k,-W/2*k],[L*0.22*k,-W/2*k],[L/2*k,0],[L*0.22*k,W/2*k],[-L/2*k,W/2*k]];
  const hull = sceneMesh(extrude(outline(1), H), hullColor);
  hull.rotation.x = Math.PI/2; hull.position.y = H*0.65;
  const deck = sceneMesh(extrude(outline(0.9), 0.03), 0xC9B48E);
  deck.rotation.x = Math.PI/2; deck.position.y = H*0.65 + 0.025;
  g.add(hull, deck);
  const y = H*0.65 + 0.03;
  const box = (w,h,d,c,x,yy,z)=>g.add(sceneMesh(new THREE.BoxGeometry(w,h,d), c, x, y+yy+h/2, z||0));
  if(type === 0){
    box(0.42,0.34,0.36,0xF2EFE4,-0.3,0); box(0.46,0.04,0.42,0x9A4B3A,-0.3,0.34); box(0.02,0.12,0.26,0x4A6A7A,-0.08,0.16);
    g.add(sceneMesh(new THREE.CylinderGeometry(0.018,0.022,0.8,6), 0x5E4329, 0.22, y+0.4, 0));
    const boom = sceneMesh(new THREE.CylinderGeometry(0.012,0.012,0.6,5), 0x5E4329, 0.44, y+0.56, 0); boom.rotation.z = -0.9; g.add(boom);
  } else if(type === 1){
    box(0.36,0.56,0.56,0xF2EFE4,-1.02,0); box(0.03,0.1,0.44,0x3A4A55,-0.83,0.36);
    [[0,0xB4753A],[1,0x3E6B7A],[2,0x5F7A5A]].forEach(([k,c])=>{ box(0.42,0.2,0.24,c,-0.5+k*0.48,0,0.14); box(0.42,0.2,0.24,[0x9C4B3D,0xC9A24A,0x6B7A86][k],-0.5+k*0.48,0,-0.14); if(k<2) box(0.42,0.2,0.24,[0x5F7A5A,0xB4753A][k],-0.5+k*0.48,0.2,0); });
  } else if(type === 2){
    box(1.3,0.24,0.52,0xFFFFFF,-0.2,0); box(0.95,0.2,0.42,0xF2EFE4,-0.28,0.24); box(1.1,0.08,0.54,0x4E7F92,-0.2,0.1); box(0.16,0.2,0.16,0x9C4B3D,-0.5,0.44);
  } else {
    box(0.3,0.16,0.28,0xF2EFE4,-0.08,0); box(0.03,0.1,0.26,0x4A6A7A,0.09,0.08); box(0.1,0.18,0.12,0x2F3538,-0.56,-0.06);
  }
  // 뒤로 퍼지는 물살
  const wake = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color:0xFFFFFF, transparent:true, opacity:0.32, depthWrite:false, side:THREE.DoubleSide }));
  wake.geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -L/2,0.02,-W*0.3, -L/2-1.3,0.02,-W*1.15, -L/2-1.1,0.02,-W*0.75,
    -L/2,0.02, W*0.3, -L/2-1.1,0.02, W*0.75, -L/2-1.3,0.02, W*1.15 ], 3));
  g.add(wake);
  return g;
}

// 쓰레기: 0 페트병, 1 비닐봉지, 2 캔, 3 스티로폼 부표
function buildTrash(type){
  const g = new THREE.Group();
  if(type === 0){
    const o = { transparent:true, opacity:0.75, depthWrite:false, roughness:0.2 };
    const body = sceneMesh(new THREE.CylinderGeometry(0.085,0.085,0.3,9), 0xA9D3DE, 0,0,0, o);
    const neck = sceneMesh(new THREE.CylinderGeometry(0.03,0.085,0.1,9), 0xA9D3DE, 0,0.2,0, o);
    g.add(body, neck, sceneMesh(new THREE.CylinderGeometry(0.036,0.036,0.05,8), 0x2F6FA8, 0,0.27,0), sceneMesh(new THREE.CylinderGeometry(0.088,0.088,0.1,9), 0xC4483B, 0,0,0));
    g.rotation.z = Math.PI/2 - 0.12;
  } else if(type === 1){
    const geo = new THREE.SphereGeometry(0.2, 8, 6), pos = geo.attributes.position;
    for(let i=0;i<pos.count;i++){ const k = 0.82 + 0.3*Math.sin(pos.getX(i)*31 + pos.getZ(i)*23 + pos.getY(i)*17); pos.setXYZ(i, pos.getX(i)*k, pos.getY(i)*k*0.6, pos.getZ(i)*k); }
    geo.computeVertexNormals();
    g.add(sceneMesh(geo, 0xEDEDE6));
    [-0.05,0.05].forEach(z=>{ const e = sceneMesh(new THREE.ConeGeometry(0.035,0.15,5), 0xEDEDE6, 0.02,0.15,z); e.rotation.x = z*8; g.add(e); });
  } else if(type === 2){
    g.add(sceneMesh(new THREE.CylinderGeometry(0.075,0.075,0.2,10), 0xC4483B), sceneMesh(new THREE.CylinderGeometry(0.066,0.066,0.215,10), 0xC9CDD0));
    g.rotation.z = Math.PI/2 - 0.2;
  } else {
    g.add(sceneMesh(new THREE.CylinderGeometry(0.13,0.13,0.32,10), 0xF4F1E8), sceneMesh(new THREE.TorusGeometry(0.132,0.014,5,14), 0x3A6E9E));
    g.children[1].rotation.x = Math.PI/2;
    g.rotation.z = Math.PI/2;
  }
  const wrap = new THREE.Group(); // 떠다닐 때 도는 축과 누운 자세를 분리
  wrap.add(g);
  return wrap;
}

// 먹이: 0 열매 덤불, 1 버섯, 2 도토리
function buildFood(type){
  const g = new THREE.Group();
  if(type === 0){
    [[0,0.2,0,0.24],[0.17,0.15,0.07,0.17],[-0.15,0.15,-0.07,0.18]].forEach(([x,y,z,r])=>g.add(sceneMesh(leafBlob(r, x*50), 0x5B7F48, x,y,z, { flatShading:false, vertexColors:true })));
    for(let k=0;k<11;k++){ const a = k*2.4, h = 0.13+(k%4)*0.075, r = 0.29 - Math.abs(h-0.2)*0.45; g.add(sceneMesh(new THREE.SphereGeometry(0.032,6,5), 0xB8323A, Math.cos(a)*r, h, Math.sin(a)*r*0.85)); }
  } else if(type === 1){
    [[0,0,1],[0.14,0.06,0.7],[-0.08,0.13,0.6]].forEach(([x,z,s])=>{
      g.add(sceneMesh(new THREE.CylinderGeometry(0.03*s,0.042*s,0.16*s,7), 0xEFE6D2, x,0.08*s,z));
      g.add(sceneMesh(new THREE.SphereGeometry(0.1*s,9,5,0,Math.PI*2,0,Math.PI/2), 0xA8663A, x,0.14*s,z));
    });
  } else {
    [[0,0],[0.13,0.05],[-0.07,0.12],[0.05,-0.12]].forEach(([x,z],k)=>{
      const a = new THREE.Group();
      a.add(sceneMesh(new THREE.SphereGeometry(0.055,8,6), 0xB07A3C, 0,0,0), sceneMesh(new THREE.SphereGeometry(0.058,8,4,0,Math.PI*2,0,Math.PI/2), 0x6B4A2A, 0,0.012,0));
      a.position.set(x,0.055,z); a.rotation.set(k*0.7,0,0.9-k*0.4); g.add(a);
    });
  }
  return g;
}
function buildSmallFish(color, s){
  const g = new THREE.Group();
  const body = sceneMesh(new THREE.SphereGeometry(0.1*s,8,6), color); body.scale.set(1.7,0.7,0.45);
  const tail = sceneMesh(new THREE.ConeGeometry(0.065*s,0.11*s,4), color); tail.rotation.z = -Math.PI/2; tail.scale.z = 0.3; tail.position.x = -0.19*s;
  tail.userData.keep = true;
  g.add(body, tail);
  g.userData.tail = tail;
  return g;
}
function buildReed(height, color){
  const g = new THREE.Group();
  for(let k=0;k<5;k++){
    const h = height*(0.7 + (k%3)*0.16);
    const m = sceneMesh(new THREE.ConeGeometry(0.035,h,4), color, Math.cos(k*1.3)*0.09, h/2, Math.sin(k*1.3)*0.09);
    m.rotation.z = Math.cos(k*1.3)*-0.13; m.rotation.x = Math.sin(k*1.3)*0.13;
    g.add(m);
  }
  return g;
}

// ---- 장면 만들기 ----
function buildTwinScenery(scene){
  const env = { land:new THREE.Group(), fresh:new THREE.Group(), marine:new THREE.Group() };
  Object.values(env).forEach(g=>scene.add(g));
  const pools = [];
  // items를 슬라이더 값에 따라 몇 개 보일지 정하는 묶음. 나타나고 사라질 때 크기가 부드럽게 변한다.
  const pool = (habitat, key, items, count, place)=>{
    items.forEach(o=>{ compactItem(o); o.visible = false; o.userData.grow = 0; env[habitat].add(o); });
    pools.push({ habitat, key, items, count, place });
    return items;
  };
  const onGround = o=>{ o.position.y = twinGroundHeight(o.position.x, o.position.z); };
  const at = (o, p, ry)=>{ o.position.set(p.x, 0, p.z); o.rotation.y = ry||0; return o; };

  // 육상: 집 → 덤불 등 먹이 → 나무 순으로 자리를 잡는다
  const slots = twinSlots('land');
  const housePos = [0,2,4,6,8].map(k=>{ const a = k/10*Math.PI*2; return { x:Math.cos(a)*9.3, z:Math.sin(a)*9.3 }; });
  const houses = pool('land', 'dist', [0,3,1,4,2].map(k=>at(buildHouse(k), housePos[k], Math.atan2(-housePos[k].x, -housePos[k].z))), v=>Math.round(v/2), onGround);
  const landTrash = housePos.map((p,k)=>({ x:p.x*0.885 + (k%2?0.5:-0.5)*-p.z/9.3, z:p.z*0.885 + (k%2?0.5:-0.5)*p.x/9.3 }));
  pool('land', 'dist', [0,3,1,4,2].map(k=>at(buildTrash(k%3), landTrash[k], k)), v=>Math.floor(v/2), o=>{ onGround(o); o.position.y += 0.09; });
  const offCrag = p=>Math.hypot(p.x-TWIN_CRAG.x, p.z-TWIN_CRAG.z) > TWIN_CRAG.r - 0.3;
  const crag = buildCrag();
  env.land.add(crag);
  // 바위: 비탈 위와 구렁이 자리 옆(돌틈)
  const cragSlots = ['owl','goral','muskdeer'].map(id=>twinLandPlace(id, 0)), snake = twinLandPlace('ratsnake', 0);
  const boulderPos = [...Array.from({ length:10 }, (_,k)=>({ x:TWIN_CRAG.x + Math.cos(k*0.63 + 0.3)*(k%2 ? 2.4 : 1.4), z:TWIN_CRAG.z + Math.sin(k*0.63 + 0.3)*(k%2 ? 2.4 : 1.4) })).filter(p=>twinFar(p, cragSlots, 1.25)),
    { x:snake.x-1.15, z:snake.z+0.75 }, { x:snake.x-0.5, z:snake.z+1.3 }];
  pool('land', 'always', boulderPos.map((p,k)=>at(buildBoulder(k, 0.3 + twinSeeded(k*11)*0.1), p, k*1.3)), v=>v, onGround);
  const foodPos = twinScatter(14, 500, p=>offCrag(p) && twinFar(p, boulderPos, 0.8) && Math.hypot(p.x,p.z) > TWIN_POND_MAX+0.5 && twinFar(p, slots, 1.45) && twinFar(p, housePos, 1.5) && twinFar(p, landTrash, 0.6), 1.0);
  pool('land', 'food', foodPos.map((p,k)=>at(buildFood([0,1,0,2][k%4]), p, k)), v=>Math.round(v/10*foodPos.length), onGround);
  // 하늘다람쥐의 큰 나무는 식생이 조금만 있어도 먼저 나타난다. 나머지 나무는 숲 쪽(왼쪽 뒤)에 몰아 심는다.
  const perch = twinLandPlace('squirrel', 0), perchDir = Math.atan2(perch.z, perch.x) + Math.PI/2;
  const perchPos = { x:perch.x - Math.cos(perchDir)*0.8, z:perch.z - Math.sin(perchDir)*0.8 };
  const inForest = p=>{ const a = (Math.atan2(p.z, p.x)*180/Math.PI + 360)%360; return a > 172 && a < 288; };
  const treeOk = p=>offCrag(p) && twinFar(p, boulderPos, 0.8) && twinFar(p, [perchPos], 1.5) && Math.hypot(p.x,p.z) > TWIN_POND_MAX+0.6 && twinFar(p, slots, 1.35) && twinFar(p, housePos, 1.55) && twinFar(p, landTrash, 0.7) && twinFar(p, foodPos, 0.75);
  const forestPos = twinScatter(TWIN_TREE_POOL - 11, 40, p=>inForest(p) && treeOk(p), 0.85);
  const fieldPos = twinScatter(10, 7040, p=>!inForest(p) && treeOk(p), 1.3);
  const treePos = [perchPos, ...Array.from({ length:TWIN_TREE_POOL }, (_,k)=>[forestPos[k], k%2 ? fieldPos[k >> 1] : null]).flat().filter(Boolean)];
  const trees = pool('land', 'veg', treePos.map((p,k)=>{
    const big = k === 0, g = at(big ? buildPerchTree() : new THREE.Group(), p, big ? -perchDir : k), round = k%3 === 0;
    if(!big) g.add(sceneMesh(new THREE.CylinderGeometry(0.05,0.08,0.45,6), 0x6B5A3E, 0,0.2,0));
    const canopy = round
      ? (big ? [[0,1.75,0,0.46],[0.34,1.72,0.12,0.3],[-0.32,1.66,-0.1,0.34],[0.05,2.08,-0.04,0.33],[-0.1,1.7,0.32,0.3]] : [[0,0.72,0,0.31],[0.2,0.66,0.08,0.21],[-0.18,0.68,-0.1,0.22],[0.05,0.95,-0.04,0.23],[-0.04,0.7,0.2,0.2]]).map(([x,y,z,r],i)=>sceneMesh(leafBlob(r, k*9+i), 0x3E5A3E, x,y,z, { flatShading:false, vertexColors:true }))
      : [0,1,2,3,4].map(i=>sceneMesh(needleTier(0.42 - i*0.07, 0.42 - i*0.025, k*9+i), 0x3E5A3E, 0,0.45 + i*0.2,0, { flatShading:false, vertexColors:true, side:THREE.DoubleSide }));
    canopy.forEach(m=>{ m.material.color.set(0xffffff); g.add(m); });
    // 잎은 나무마다 색이 달라져야 해서 재질을 따로 쓴다
    const leaves = mergeMeshes(canopy, g, twinSharedMat({ color:0x3E5A3E, side:round ? THREE.FrontSide : THREE.DoubleSide }));
    leaves.receiveShadow = true; leaves.userData.keep = true;
    g.userData.canopy = [leaves]; g.userData.hueJitter = twinSeeded(k*7+3) - 0.5; g.userData.sway = k;
    return g;
  }), v=>Math.round(v/10*treePos.length), onGround);
  // 갈대는 물가 종 바로 앞을 비켜서 난다
  const ringAngles = Object.values(TWIN_PLACES).filter(p=>p.at === 'shore' || p.at === 'shallow').map(p=>p.deg*Math.PI/180);
  const reedAngle = a=>{ ringAngles.forEach(b=>{ const d = twinAngleDiff(a, b); if(Math.abs(d) < 0.3) a = b + (d < 0 ? -0.3 : 0.3) + d*0.5; }); return a; };
  const reeds = pool('land', 'water', Array.from({length:14}, (_,k)=>{ const g = buildReed(0.55, 0x6F8A4E); g.userData.a = reedAngle(k/14*Math.PI*2 + twinSeeded(k)*0.3); g.userData.sway = k; return g; }),
    v=>v >= 1 ? Math.round(3 + v*1.1) : 0, o=>{ const r = twinEnv.pond*0.97, a = o.userData.a; o.position.set(Math.cos(a)*r, 0, Math.sin(a)*r); onGround(o); });
  const pondFish = pool('land', 'pondFish', [0,1,2,3].map(k=>buildSmallFish(0xC8793A, 1.1)), v=>v, null);

  // 해양: 배는 바깥 원을 같은 속도로 돌아서 서로 만나지 않는다. 쓰레기는 수면, 물고기 떼는 가운데.
  const boats = pool('marine', 'mdist', [0,3,1,2].map(t=>buildBoat(t)), v=>Math.round(v/10*4), null);
  // 물범바위: 물범 자리 바깥쪽에서 수면 위로 조금 솟는다
  const mslots = twinSlots('marine'), sealAt = mslots[MARINE_SPECIES.findIndex(sp=>sp.id === 'seal')];
  const sealRockPos = { x:sealAt.x*1.42, z:sealAt.z*1.42 };
  const sealRock = at(new THREE.Group(), sealRockPos);
  [[0,0.36,0,1,0.5,0.85],[0.3,0.12,0.25,0.8,0.4,0.7],[-0.35,0.05,-0.2,0.75,0.4,0.7]].forEach(([x,y,z,a,b,c],k)=>{ const m = sceneMesh(new THREE.DodecahedronGeometry(1,1), [0x7E7C72,0x6E6D66,0x8A877A][k], x,y,z); m.scale.set(a,b*1.3,c); sealRock.add(m); });
  pool('marine', 'always', [sealRock], v=>v, onGround);
  const trashPos = twinScatter(12, 900, p=>Math.hypot(p.x,p.z) < 7.2 && twinFar(p, [sealRockPos], 1.7), 1.7);
  const trash = pool('marine', 'mdist', trashPos.map((p,k)=>{ const o = at(buildTrash(k%4), p, k); o.userData.home = p; return o; }), v=>Math.round(Math.max(0, v-1)/9*trashPos.length), null);
  const school = pool('marine', 'mfood', Array.from({length:24}, (_,k)=>buildSmallFish([0xC9D3D6,0x9FB6C4,0xD8C08A][k%3], 1.15)), v=>Math.round(v/10*24), null);
  const weedPos = twinScatter(16, 1300, p=>Math.hypot(p.x,p.z) > 2.9 && twinFar(p, mslots, 2.3) && twinFar(p, [sealRockPos], 1.4), 1.1);
  const kelp = pool('marine', 'always', weedPos.map((p,k)=>{ const g = at(buildReed(0.7, 0x4F6B3E), p); g.userData.sway = k; return g; }), v=>v, onGround);

  // 담수: 강둑에 집과 나무, 강바닥에 바위와 수초
  const fslots = twinSlots('fresh');
  const bankHouses = [{x:-3.6,z:9.1},{x:3.6,z:-9.1},{x:3.6,z:9.1},{x:-3.6,z:-9.1}];
  const fhouses = pool('fresh', 'fdist', bankHouses.map((p,k)=>at(buildHouse(k), p, p.z > 0 ? Math.PI : 0)), v=>Math.round(v/10*4), onGround);
  const ftrashPos = twinScatter(9, 2100, p=>Math.abs(p.z) < 4.9 && Math.abs(p.x) < 8, 2.2);
  const ftrash = pool('fresh', 'fdist', ftrashPos.map((p,k)=>{ const o = at(buildTrash(k%3), p, k); o.userData.home = p; return o; }), v=>Math.round(Math.max(0, v-2)/8*ftrashPos.length), null);
  const bankTrees = twinScatter(14, 2500, p=>Math.abs(p.z) > 8 && twinFar(p, bankHouses, 1.5), 1.1);
  pool('fresh', 'always', bankTrees.map((p,k)=>{
    const g = at(new THREE.Group(), p, k);
    g.add(sceneMesh(new THREE.CylinderGeometry(0.05,0.08,0.4,6), 0x6B5A3E, 0,0.2,0), ...[[0,0.68,0,0.3],[0.17,0.62,0.09,0.2],[-0.16,0.64,-0.08,0.21],[0.02,0.88,0,0.2]].map(([x,y,z,r],i)=>sceneMesh(leafBlob(r, k*7+i), [0x6F8F55,0x5B7F48][k%2], x,y,z, { flatShading:false, vertexColors:true })));
    return g;
  }), v=>v, onGround);
  // 수초 곁에 사는 종 옆의 수초가 먼저 나타난다
  const nearWeed = FRESH_SPECIES.map((sp,i)=>({ sp, s:fslots[i] })).filter(o=>(TWIN_PLACES[o.sp.id] || {}).at === 'weed').flatMap(({ s })=>[{ x:s.x+0.85, z:s.z+0.45 },{ x:s.x-0.75, z:s.z-0.5 }]).filter(p=>twinFar(p, fslots, 0.8));
  const plantPos = [...nearWeed, ...twinScatter(26 - nearWeed.length, 2900, p=>Math.abs(p.z) < 5.7 && twinFar(p, fslots, 1.2) && twinFar(p, nearWeed, 0.8), 0.8)];
  const weeds = pool('fresh', 'plant', plantPos.map((p,k)=>{ const g = at(buildReed(0.6, [0x4F7F45,0x6A9450][k%2]), p); g.userData.sway = k; return g; }), v=>Math.round(v/10*plantPos.length), onGround);
  const rockPos = twinScatter(60, 3300, p=>Math.abs(p.z) < 5.8 && twinFar(p, fslots, 1.15) && twinFar(p, plantPos, 0.35), 0.5);
  const rocks = pool('fresh', 'always', rockPos.map((p,k)=>{ const g = at(new THREE.Group(), p, k*1.7); const m = sceneMesh(new THREE.DodecahedronGeometry(0.34,0), [0x8E8C82,0x77766E,0xA19C8C][k%3]); m.scale.set(1,0.6,0.85); g.add(m); g.userData.jitter = 0.6 + twinSeeded(k*5)*0.6; return g; }), v=>v, onGround);
  const streaks = Array.from({length:26}, (_,k)=>{
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7,0.035), new THREE.MeshBasicMaterial({ color:0xFFFFFF, transparent:true, opacity:0, depthWrite:false }));
    m.rotation.x = -Math.PI/2;
    m.userData = { x:(twinSeeded(k*3)-0.5)*18, z:(twinSeeded(k*3+1)-0.5)*10.4, v:0.8 + twinSeeded(k*3+2)*0.5 };
    env.fresh.add(m);
    return m;
  });

  return { env, pools, crag, perchTree:trees[0], perchDir, sealRock, houses:[...houses, ...fhouses], trees, reeds, pondFish, boats, trash, ftrash, school, swaying:[...reeds, ...kelp, ...weeds], rocks, streaks };
}

// 슬라이더 값 → 묶음별 목표 개수
function setSceneryTargets(sc, inputs){
  sc.pools.forEach(p=>{
    if(p.habitat !== currentHabitat) return;
    const v = p.key === 'always' ? p.items.length
      : p.key === 'pondFish' ? (inputs.water >= 3 ? Math.round(inputs.food/10*4) : 0)
      : inputs[p.key];
    const n = p.count(v);
    p.items.forEach((o,i)=>{ o.userData.on = i < n; });
  });
}

// 매 프레임 배경 움직임. terrainMoved면 땅 위 물체의 높이를 다시 맞춘다.
function animateScenery(sc, t, dt, terrainMoved, snap){
  const hab = currentHabitat;
  Object.keys(sc.env).forEach(k=>{ sc.env[k].visible = k === hab; });
  const k = snap ? 1 : twinEase(5, dt);
  sc.pools.forEach(p=>{
    if(p.habitat !== hab) return;
    p.items.forEach(o=>{
      const ud = o.userData, goal = ud.on ? 1 : 0;
      ud.grow += (goal - ud.grow)*k;
      if(Math.abs(goal - ud.grow) < 0.004) ud.grow = goal;
      const wasHidden = !o.visible;
      o.visible = ud.grow > 0.01;
      if(!o.visible) return;
      o.scale.setScalar(ud.grow*(ud.size || 1));
      if(p.place && (terrainMoved || wasHidden)) p.place(o);
    });
  });
  sc.swaying.forEach(o=>{ if(o.visible) o.rotation.z = Math.sin(t*1.3 + o.userData.sway)*0.07 + (hab==='fresh' ? -twinEnv.flow*0.55 : 0); });

  if(hab === 'land'){
    sc.trees.forEach(o=>{ if(o.visible) o.rotation.z = Math.sin(t*0.9 + o.userData.sway)*0.018; });
    const r = twinEnv.pond*0.5;
    sc.pondFish.forEach((o,i)=>{
      if(r < 0.5) o.visible = false;
      if(!o.visible) return;
      const a = t*0.45 + i*Math.PI/2;
      o.position.set(Math.cos(a)*r, twinEnv.waterY + 0.02, Math.sin(a)*r);
      o.rotation.y = -a - Math.PI/2;
      o.userData.tail.rotation.y = Math.sin(t*9 + i)*0.5;
    });
  }
  if(hab !== 'marine') sc.houses.forEach((o,i)=>{
    if(!o.visible) return;
    o.userData.smoke.forEach(s=>{
      const q = (t*0.22 + s.userData.k + i*0.17) % 1;
      s.position.y = 1.2 + q*0.75; s.position.x = 0.36 + q*0.22;
      s.scale.setScalar(0.6 + q*1.5);
      s.material.opacity = Math.sin(q*Math.PI)*0.4;
    });
  });
  if(hab === 'marine'){
    sc.sealRock.scale.y = Math.max(0.01, sc.sealRock.userData.grow*(twinEnv.waterY + 0.35 - sc.sealRock.position.y)); // 수심이 바뀌어도 꼭대기가 수면 위로 나온다
    sc.boats.forEach((o,i)=>{
      const a = t*0.05 + i*Math.PI/2;
      o.position.set(Math.cos(a)*9.1, twinEnv.waterY + Math.sin(t*1.1 + i)*0.03, Math.sin(a)*9.1);
      o.rotation.set(Math.sin(t*0.9 + i)*0.04, -a - Math.PI/2, 0, 'YXZ');
    });
    sc.school.forEach((o,i)=>{
      const a = t*0.42 + (i%8)*0.16 + Math.floor(i/8)*Math.PI*2/3, r = 1.25 + (i%4)*0.24;
      o.position.set(Math.cos(a)*r, twinEnv.waterY*0.45 + ((i*7)%5)*0.13 + Math.sin(t*0.8 + i)*0.05, Math.sin(a)*r);
      o.rotation.y = -a - Math.PI/2;
      o.userData.tail.rotation.y = Math.sin(t*10 + i)*0.5;
    });
  }
  const floating = hab === 'marine' ? sc.trash : hab === 'fresh' ? sc.ftrash : [];
  floating.forEach((o,i)=>{
    const h = o.userData.home;
    o.position.set(h.x + Math.cos(t*0.25 + i)*0.28, twinEnv.waterY + 0.02 + Math.sin(t*1.3 + i*1.7)*0.025, h.z + Math.sin(t*0.21 + i)*0.28);
    o.rotation.set(Math.sin(t*1.1 + i)*0.12, i + t*0.08, Math.cos(t*0.9 + i)*0.1);
  });
  if(hab === 'fresh'){
    sc.rocks.forEach(o=>{ o.userData.size = (0.12 + twinEnv.bed*1.25)*o.userData.jitter; });
    sc.streaks.forEach(m=>{
      const ud = m.userData;
      ud.x += twinEnv.flow*4.2*ud.v*dt;
      if(ud.x > 9) ud.x -= 18;
      m.position.set(ud.x, twinEnv.waterY + 0.02, ud.z);
      m.scale.x = 0.4 + twinEnv.flow*1.8;
      m.material.opacity = Math.min(0.5, twinEnv.flow*1.1) * (1 - twinSmooth(6.5, 9, Math.abs(ud.x)));
    });
  }
}

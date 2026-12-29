// ---- 디지털 트윈의 풀·꽃·자갈·해초·빛줄기와 나무 모양 ----
// 화면 연출이다. 점수 계산에는 쓰지 않고, 생물이 피해 다니는 장애물도 아니다.
// 같은 모양은 InstancedMesh 하나로 그린다. 흔들림은 셰이더가 twin.clock으로 계산해서 "움직임 멈추기"를 누르면 멈춘다.
const twinDecorTime = { value:0 };
const TWIN_DECOR_SHARE = [1, 0.7, 0.4, 0.2]; // 화질 단계별로 그리는 비율

// 뿌리는 두고 위로 갈수록 크게 흔들리게 하는 재질. 흔들림의 엇갈림은 놓인 자리에서 구한다.
function twinSwayMat(mat, size, speed, high){
  mat.onBeforeCompile = sh=>{
    sh.uniforms.uSway = twinDecorTime;
    sh.vertexShader = 'uniform float uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 swAt = instanceMatrix[3].xz;
      #else
        vec2 swAt = modelMatrix[3].xz;
      #endif
      float swK = transformed.y/${high.toFixed(3)}, swT = uSway*${speed.toFixed(2)} + swAt.x*0.7 + swAt.y*0.5 - swK*2.2;
      transformed.x += sin(swT)*swK*swK*${size.toFixed(3)};
      transformed.z += cos(swT*0.8)*swK*swK*${(size*0.6).toFixed(3)};`);
  };
  mat.customProgramCacheKey = ()=>'sway' + [size, speed, high].join();
  return mat;
}

// 끝으로 갈수록 가늘어지는 잎들. 앞뒤를 모두 면으로 만들고 법선은 위로 두어 땅과 같은 밝기로 보인다.
// list: [방향, 높이, 폭, 휘는 거리, 뿌리x, 뿌리z], wavy: 가장자리 물결
function bladeGeometry(list, seg, low, high, wavy){
  const pos = [], nor = [], col = [], idx = [], a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  list.forEach(([dir, h, w, bend, x0, z0])=>{
    const base = pos.length/3, dx = Math.cos(dir), dz = Math.sin(dir);
    for(let i=0;i<=seg;i++){
      const t = i/seg, r = bend*t*t, half = w/2*(wavy ? Math.sin(Math.PI*(0.12 + t*0.84)) : 1 - t*t);
      [1,-1].forEach(s=>{
        const e = s*half + (wavy ? Math.sin(t*9 + dir)*w*0.22 : 0);
        pos.push(x0 + dx*r - dz*e, h*t*(1 - bend*0.25), z0 + dz*r + dx*e);
        nor.push(dx*0.25, 0.95, dz*0.25);
        c.copy(a).lerp(b, t); col.push(c.r, c.g, c.b);
      });
      if(i){ const k = base + i*2; idx.push(k-2,k-1,k, k,k-1,k+1, k-2,k,k-1, k,k+1,k-1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
const twinTuft = (n, h, w, bend, seed)=>Array.from({ length:n }, (_,i)=>{
  const r = twinSeeded(seed + i*3), q = twinSeeded(seed + i*3 + 1), a = i/n*Math.PI*2 + r;
  return [a, h*(0.65 + q*0.45), w, bend*(0.6 + r*0.8), Math.cos(a)*0.025, Math.sin(a)*0.025];
});
// 다섯 장 꽃잎과 노란 가운데. 줄기는 함께 놓는 풀이 대신한다.
function flowerGeometry(){
  const pos = [], nor = [], col = [], idx = [], H = 0.2;
  const tri = (pts, c)=>{ const k = pos.length/3; pts.forEach(p=>{ pos.push(...p); nor.push(0,1,0); col.push(...c); }); idx.push(k,k+1,k+2, k,k+2,k+1); };
  for(let i=0;i<5;i++){
    const a = i/5*Math.PI*2, at = (d, r, y)=>[Math.cos(a+d)*r, H+y, Math.sin(a+d)*r];
    tri([[0,H,0], at(-0.5,0.045,0.014), at(0,0.06,0.02)], [1,1,1]); tri([[0,H,0], at(0,0.06,0.02), at(0.5,0.045,0.014)], [0.92,0.92,0.95]);
    tri([[0,H+0.022,0], at(-0.63,0.02,0.018), at(0.63,0.02,0.018)], [1,0.8,0.25]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// ---- 나무 모양 ----
// 0 둥근 활엽수, 1 침엽수, 2 소나무(굽은 줄기, 납작한 잎 뭉치), 3 키 큰 활엽수, 4 가는 침엽수
function buildTreeParts(kind, seed){
  const soft = { flatShading:false, vertexColors:true };
  const trunk = (r0, r1, h, x, y, z, tilt, c)=>{ const m = sceneMesh(new THREE.CylinderGeometry(r0, r1, h, 6), c || 0x6B5A3E, x, y, z); m.rotation.z = tilt || 0; return m; };
  const blobs = (list, flat)=>list.map(([x,y,z,r],i)=>{ const m = sceneMesh(leafBlob(r, seed*9 + i), 0xffffff, x,y,z, soft); if(flat) m.scale.y = flat; return m; });
  const tiers = (n, r, dr, h, y, dy)=>Array.from({ length:n }, (_,i)=>sceneMesh(needleTier(r - i*dr, h - i*0.025, seed*9 + i), 0xffffff, 0,y + i*dy,0, Object.assign({ side:THREE.DoubleSide }, soft)));
  if(kind === 1) return { trunk:[trunk(0.05,0.08,0.45, 0,0.2,0)], leaves:tiers(5, 0.42, 0.07, 0.42, 0.45, 0.2) };
  if(kind === 4) return { trunk:[trunk(0.04,0.07,0.4, 0,0.18,0)], leaves:tiers(6, 0.3, 0.04, 0.44, 0.42, 0.23) };
  if(kind === 2) return { trunk:[trunk(0.05,0.08,0.62, 0.04,0.29,0,-0.16,0x8A5A3C), trunk(0.035,0.05,0.5, 0.02,0.78,0,0.28,0x9A6846), trunk(0.02,0.03,0.34, 0.2,0.68,0.02,-1.05,0x9A6846)],
    leaves:blobs([[-0.06,1.08,0,0.32],[0.32,0.84,0.04,0.23],[-0.28,0.92,-0.08,0.2],[0.08,1.24,-0.05,0.21]], 0.5) };
  if(kind === 3) return { trunk:[trunk(0.035,0.055,0.85, 0,0.4,0,0,0xB9B3A2)], leaves:blobs([[0,0.86,0,0.24],[0.04,1.12,0.03,0.23],[-0.03,1.36,-0.02,0.17],[0.13,0.98,-0.08,0.16],[-0.13,1.02,0.08,0.16]]) };
  return { trunk:[trunk(0.05,0.08,0.45, 0,0.2,0)], leaves:blobs([[0,0.72,0,0.31],[0.2,0.66,0.08,0.21],[-0.18,0.68,-0.1,0.22],[0.05,0.95,-0.04,0.23],[-0.04,0.7,0.2,0.2]]) };
}

// ---- 해초 ----
// 0·1 넓고 긴 갈색 잎(다시마처럼), 2 가지가 많은 붉은 해초
function buildSeaweed(k){
  const kind = k%3, h = kind === 2 ? 0.5 : 0.95 + twinSeeded(k*7 + 5)*0.55, n = kind === 2 ? 9 : 5;
  const blades = Array.from({ length:n }, (_,i)=>{ const a = i/n*Math.PI*2 + k, r = twinSeeded(k*31 + i); return [a, h*(0.6 + r*0.4), kind === 2 ? 0.05 : 0.13, kind === 2 ? 0.24 : 0.2 + r*0.16, Math.cos(a)*0.06, Math.sin(a)*0.06]; });
  const g = new THREE.Group();
  const m = new THREE.Mesh(bladeGeometry(blades, kind === 2 ? 4 : 9, [0x4A4426,0x3E4A2A,0x6E2F3A][kind], [0xA08A3E,0x86943E,0xC4606A][kind], kind !== 2), buildSeaweed.mat || (buildSeaweed.mat = twinSwayMat(new THREE.MeshLambertMaterial({ vertexColors:true }), 0.2, 0.9, 1.1)));
  m.castShadow = true; m.userData.keep = true;
  g.add(m);
  return g;
}

// ---- 풀·꽃·자갈 놓기 ----
// at: { x, z, need: 이 양(0~1)부터 보인다, size, turn, tint, ring: 연못가에서 떨어진 거리(있으면 연못을 따라 옮긴다) }
function twinCover(parent, geo, mat, list, o){
  const m = new THREE.InstancedMesh(geo, mat, list.length), c = new THREE.Color();
  list.forEach((p,i)=>m.setColorAt(i, c.setHex(p.tint)));
  m.frustumCulled = false; m.receiveShadow = !!o.leaf; m.count = 0; // 자갈·꽃·잘피는 작아서 그림자를 받지 않게 해 가볍게 한다
  m.userData = Object.assign({ list, share:1 }, o);
  parent.add(m);
  return m;
}
function buildTwinDecor(env, spots){
  const leafMat = ()=>twinSwayMat(new THREE.MeshLambertMaterial({ vertexColors:true }), 0.05, 1.6, 0.25);
  const stoneMat = new THREE.MeshLambertMaterial();
  const grassGeo = bladeGeometry(twinTuft(6, 0.21, 0.034, 0.1, 3), 2, 0xA2A294, 0xFFFFFF), flowerGeo = flowerGeometry(), stoneGeo = new THREE.IcosahedronGeometry(0.075, 0);
  const pick = (a, r)=>a[Math.floor(r*a.length)];
  const dress = (pos, seed, tints, small, big)=>pos.map((p,i)=>({ x:p.x, z:p.z, need:(i + 0.5)/pos.length, size:small + twinSeeded(seed + i*4)*(big - small), turn:twinSeeded(seed + i*4 + 1)*6.28, tint:pick(tints, twinSeeded(seed + i*4 + 2)) }));
  // 풀은 무더기로 난다: 무더기 자리를 먼저 뽑고 그 둘레에 포기를 놓는다
  const patches = (n, each, wide, seed, ok, gap)=>twinScatter(n, seed, ok, gap).flatMap((c,i)=>Array.from({ length:3 + Math.floor(twinSeeded(seed + i*7)*(each*2 - 4)) }, (_,j)=>{
    const a = twinSeeded(seed + i*97 + j*2 + 5)*6.28, d = Math.sqrt(twinSeeded(seed + i*97 + j*2 + 6))*wide;
    return { x:c.x + Math.cos(a)*d, z:c.z + Math.sin(a)*d };
  }).filter(p=>ok(p) && Math.hypot(p.x, p.z) < TWIN_RADIUS - 0.25));
  const greens = [0xFFFFFF,0xEAF2CC,0xD6EBC4,0xF6F0C0], petals = [0xFFFFFF,0xFFE070,0xF7A8C0,0xC9A8F0], stones = [0xA7A498,0x8F8D84,0xBDB6A4,0x9C9488];
  const covers = [];
  const plants = (hab, pos, seed, step)=>{
    const g = dress(pos, seed, greens, 0.7, 1.35);
    covers.push(twinCover(env[hab], grassGeo, leafMat(), g, { hab, key:'cover', leaf:true }));
    const f = g.filter((_,i)=>i%step === 2).map((p,i)=>Object.assign({}, p, { tint:pick(petals, twinSeeded(seed + 900 + i)), need:0.2 + p.need*0.8 }));
    covers.push(twinCover(env[hab], flowerGeo, leafMat(), f, { hab, key:'cover' }));
  };
  // 육상: 생물 자리·집·바위 비탈을 비운다. 연못에 잠기는 곳은 놓을 때 뺀다.
  const dry = p=>Math.hypot(p.x - TWIN_CRAG.x, p.z - TWIN_CRAG.z) > TWIN_CRAG.r - 0.5 && twinFar(p, spots.houses, 1.05);
  plants('land', patches(95, 9, 0.55, 11000, p=>dry(p) && twinFar(p, spots.land, 0.75), 0.75), 300, 6);
  const shore = Array.from({ length:70 }, (_,i)=>({ x:Math.cos(i*2.4), z:Math.sin(i*2.4) }));
  const beach = dress(shore, 700, stones, 0.5, 1.5).map((p,i)=>Object.assign(p, { need:0, ring:0.02 + twinSeeded(i*5 + 61)*0.4 }));
  const scree = dress(twinScatter(90, 23000, p=>twinFar(p, spots.houses, 1) && twinFar(p, spots.land, 0.6), 0.2), 800, stones, 0.4, 1.3).map(p=>Object.assign(p, { need:0 }));
  covers.push(twinCover(env.land, stoneGeo, stoneMat, [...beach, ...scree], { hab:'land', key:'stone', sink:0.02 }));
  // 담수: 강둑의 풀꽃, 물가와 강바닥의 잔자갈(하상 재료가 진흙이면 사라진다)
  plants('fresh', patches(52, 8, 0.5, 31000, p=>Math.abs(p.z) > 7.3 && twinFar(p, spots.fhouses, 1.05), 0.6), 1300, 5);
  covers.push(twinCover(env.fresh, stoneGeo, stoneMat, dress(twinScatter(190, 37000, p=>Math.abs(p.z) < 7 && twinFar(p, spots.fresh, 0.5), 0.16), 1700, stones, 0.5, 1.5), { hab:'fresh', key:'bed', sink:0.02 }));
  // 해양: 잘피밭과 잔돌
  const meadow = patches(30, 10, 0.7, 41000, p=>Math.hypot(p.x, p.z) > 2.2 && twinFar(p, spots.marine, 1.2) && twinFar(p, [spots.rock], 1.5), 1.3);
  covers.push(twinCover(env.marine, bladeGeometry(twinTuft(6, 0.36, 0.034, 0.12, 9), 3, 0x3C6238, 0x9CC46A), twinSwayMat(new THREE.MeshLambertMaterial({ vertexColors:true }), 0.13, 1.1, 0.4), dress(meadow, 2100, [0xFFFFFF,0xE6F2D0,0xD0E8D8], 0.7, 1.35), { hab:'marine', key:'sea' }));
  covers.push(twinCover(env.marine, stoneGeo, stoneMat, dress(twinScatter(110, 47000, p=>twinFar(p, spots.marine, 0.6) && twinFar(p, [spots.rock], 1.1), 0.2), 2500, [0xE8D9BC,0xC9B99C,0xD8C2B4,0xA9A598], 0.4, 1.4), { hab:'marine', key:'sea', sink:0.02 }));
  const rays = buildTwinRays();
  env.marine.add(rays);
  return { covers, rays };
}

// ---- 바닷속 빛줄기 ----
// 수면에서 비스듬히 내려오는 폭 넓은 띠. 셰이더에서 늘 카메라를 향해 돌린다. 탁하면 옅어진다.
const TWIN_RAY_N = 7;
function buildTwinRays(){
  const root = [], side = [], idx = [];
  for(let i=0;i<TWIN_RAY_N;i++){
    // 앞쪽 몇 개만 그려도 고르게 퍼지도록 황금각으로 돌린다
    const a = i*2.4 + 0.6, r = 1.5 + twinSeeded(i*3 + 401)*4.6, w = 0.34 + twinSeeded(i*3 + 402)*0.42, k = i*4;
    [[-1,0],[1,0],[-1,1],[1,1]].forEach(([s,t])=>{ root.push(Math.cos(a)*r, t, Math.sin(a)*r); side.push(s, w, i*1.7); });
    idx.push(k,k+1,k+2, k+2,k+1,k+3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(root, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 3));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms:{ uTime:twinDecorTime, uTop:{ value:3 }, uK:{ value:0 }, uColor:{ value:new THREE.Color(0xFFF6D8) } },
    vertexShader:`attribute vec3 aSide; uniform float uTop; varying float vS, vT, vP;
      void main(){
        vS = aSide.x; vT = position.y; vP = aSide.z;
        vec3 w = vec3(position.x + vT*1.8, uTop*(1.0 - vT*0.97), position.z + vT*1.0);
        vec3 axis = normalize(vec3(1.8, -uTop, 1.0));
        w += normalize(cross(axis, w - cameraPosition))*aSide.x*aSide.y*(0.55 + vT*0.6);
        gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0);
      }`,
    fragmentShader:`uniform float uTime, uK; uniform vec3 uColor; varying float vS, vT, vP;
      void main(){
        float edge = 1.0 - vS*vS, slow = 0.6 + 0.4*sin(uTime*0.35 + vP*2.0);
        float fine = 0.75 + 0.25*sin(vS*7.0 + vP*5.0 + uTime*0.4);
        gl_FragColor = vec4(uColor, edge*edge*slow*fine*pow(1.0 - vT, 0.9)*smoothstep(0.0, 0.3, vT)*1.5*uK);
      }`,
    transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.renderOrder = 3;
  return m;
}

// ---- 매 프레임 ----
const twinCoverM = typeof THREE === 'undefined' ? null : new THREE.Matrix4();
const twinCoverQ = typeof THREE === 'undefined' ? null : new THREE.Quaternion();
const twinCoverP = typeof THREE === 'undefined' ? null : new THREE.Vector3();
const twinCoverS = typeof THREE === 'undefined' ? null : new THREE.Vector3();
const twinCoverE = typeof THREE === 'undefined' ? null : new THREE.Euler();
function placeTwinCover(m){
  const { list, key, share, sink } = m.userData, e = twinEnv, land = e.habitat === 'land';
  const amount = key === 'cover' ? e.cover : key === 'bed' ? Math.min(1, e.bed*2.5) : 1;
  let n = 0;
  for(let i=0;i<list.length;i++){
    const p = list[i];
    if((i*7)%10 >= share*10) continue;                                // 화질을 낮춰도 고르게 솎는다
    let k = Math.min(1, (amount - p.need)*8 + (amount >= 1 ? 1 : 0)), x = p.x, z = p.z;
    if(p.ring !== undefined){ if(e.pond < 0.3) continue; const r = e.pond + p.ring; x *= r; z *= r; }
    else if(land && e.pond > 0.05) k *= twinSmooth(e.pond + 0.05, e.pond + 0.35, Math.hypot(x, z));
    if(k <= 0.02) continue;
    const s = p.size*k;
    twinCoverE.set(sink ? p.turn*3 : 0, p.turn, 0);
    m.setMatrixAt(n, twinCoverM.compose(twinCoverP.set(x, twinGroundHeight(x, z) + (sink || 0)*s, z), twinCoverQ.setFromEuler(twinCoverE), twinCoverS.set(s, sink ? s*0.7 : s, s)));
    m.instanceColor.setXYZ(n++, p.rgb.r, p.rgb.g, p.rgb.b);
  }
  m.count = n;
  m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
}
const twinGrassHex = typeof THREE === 'undefined' ? null : new THREE.Color();
function animateTwinDecor(moved){
  const d = twin.scenery.decor, e = twinEnv;
  twinDecorTime.value = twin.clock;
  d.covers.forEach(m=>{
    const ud = m.userData;
    if(ud.hab !== e.habitat) return;
    if(!ud.ready){ ud.list.forEach(p=>{ p.rgb = new THREE.Color(p.tint); }); ud.ready = true; ud.dirty = true; }
    if(moved || ud.dirty){ placeTwinCover(m); ud.dirty = false; }
    // 풀은 땅 색을 따라가되 조금 더 푸르다
    if(ud.leaf) m.material.color.copy(e.habitat === 'land' ? twin.groundMesh.material.color : twinGrassHex.setHex(0x7FA056)).lerp(twinGrassHex.setHex(0x9CC860), 0.45);
  });
  const u = d.rays.material.uniforms;
  u.uTop.value = e.waterY; u.uK.value = e.rays;
  d.rays.visible = e.rays > 0.01 && d.level < 3;
}
// 낮은 단계에서는 풀을 솎고 빛줄기 수를 줄이고, 가장 낮은 단계에서는 끈다
function setTwinDecorQuality(level){
  const d = twin.scenery.decor;
  d.level = level;
  d.covers.forEach(m=>{ m.userData.share = TWIN_DECOR_SHARE[level]; m.userData.dirty = true; });
  d.rays.geometry.setDrawRange(0, [TWIN_RAY_N, 5, 3, 0][level]*6);
}

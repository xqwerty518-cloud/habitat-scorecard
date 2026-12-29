// ---- 디지털 트윈 생물 모양 ----
// 몸은 단면을 이어 만든 한 장의 곡면(loft)이고, 무늬는 꼭짓점 색으로 표면에 칠한다.
// 좌표: +X 머리, +Y 위, 바닥 y=0. 물고기는 몸 중심이 y=0. 비율은 단순화한 것이라 도감용이 아니다.
function twinNoise(x, y, z){ const n = Math.sin(x*127.1 + y*311.7 + z*74.7)*43758.5453; return n - Math.floor(n); }
function mixHex(a, b, t){ return twinLerpHex(a, b, t); }

// 조절점 [x, y, 세로반지름, 가로반지름, z=0]을 부드럽게 잇는 관. paint({u,up,side,x,y,z}) → 색(hex)
// u: 0(시작)~1(끝), up: 1 등쪽 ~ -1 배쪽, side: 좌우 -1~1
function loftGeometry(pts, paint, o){
  o = o || {};
  const N = o.rings || 26, M = o.sides || 16, bot = o.bot === undefined ? 1 : o.bot, grain = o.grain === undefined ? 0.06 : o.grain;
  const at = u=>{
    const f = u*(pts.length-1), i = Math.min(pts.length-2, Math.floor(f)), t = f - i;
    const p = k=>pts[Math.max(0, Math.min(pts.length-1, k))];
    return [0,1,2,3,4].map(c=>{
      const a = p(i-1)[c]||0, b = p(i)[c]||0, d = p(i+1)[c]||0, e = p(i+2)[c]||0;
      return 0.5*(2*b + (d-a)*t + (2*a-5*b+4*d-e)*t*t + (3*b-a-3*d+e)*t*t*t);
    });
  };
  // 머리에서 꼬리 쪽으로 잇는 관은 축을 뒤집어야 up이 항상 등쪽이 된다
  const last = pts[pts.length-1], flip = pts[0][0] - last[0] > Math.abs(pts[0][1] - last[1]) ? -1 : 1;
  const pos = [], col = [], idx = [], c = new THREE.Color(), T = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3();
  const push = (x,y,z,info)=>{
    pos.push(x,y,z);
    c.set(paint(Object.assign(info, { x, y, z })));
    const k = 1 + (twinNoise(x,y,z)-0.5)*2*grain;
    col.push(Math.min(1,c.r*k), Math.min(1,c.g*k), Math.min(1,c.b*k));
  };
  for(let i=0;i<=N;i++){
    const u = i/N, p = at(u), a = at(Math.max(0,u-0.01)), b = at(Math.min(1,u+0.01));
    T.set(b[0]-a[0], b[1]-a[1], b[4]-a[4]).normalize();
    S.set(0,0,flip).addScaledVector(T, -T.z*flip);
    if(S.lengthSq() < 0.05) S.set(1,0,0).addScaledVector(T, -T.x);
    S.normalize(); U.crossVectors(S, T);
    for(let j=0;j<M;j++){
      const ang = j/M*Math.PI*2, up = Math.sin(ang), side = Math.cos(ang);
      const ry = Math.max(0.001, p[2])*(up < 0 ? bot : 1)*up, rz = Math.max(0.001, p[3])*side;
      push(p[0]+U.x*ry+S.x*rz, p[1]+U.y*ry+S.y*rz, p[4]+U.z*ry+S.z*rz, { u, up, side });
    }
  }
  const id = (i,j)=>i*M + (j%M);
  for(let i=0;i<N;i++) for(let j=0;j<M;j++) idx.push(id(i,j), id(i+1,j), id(i,j+1), id(i+1,j), id(i+1,j+1), id(i,j+1));
  [0,1].forEach(e=>{
    const p = at(e), n = pos.length/3;
    push(p[0], p[1], p[4], { u:e, up:0, side:0 });
    for(let j=0;j<M;j++) e ? idx.push(n, id(N,j+1), id(N,j)) : idx.push(n, id(0,j), id(0,j+1));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// 얇은 막(지느러미·날개·귀). 윤곽점 [x,y,z]를 매끈하게 잇고, 첫 점(뿌리)에서 멀수록 tip 색이 된다.
// rays: 지느러미 줄기나 깃처럼 결을 넣는 개수
function membraneGeometry(points, base, tip, rays, smooth){
  const n = points.length, step = smooth === false ? 1 : 5, out = [];
  const curve = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p[0],p[1],p[2])), true, 'catmullrom', 0.35);
  if(step === 1) points.forEach(p=>out.push(new THREE.Vector3(p[0],p[1],p[2])));
  else for(let i=0;i<n*step;i++) out.push(curve.getPoint(i/(n*step)));
  const root = out[0], mid = new THREE.Vector3();
  out.forEach(p=>mid.add(p)); mid.divideScalar(out.length);
  const far = Math.max(...out.map(p=>p.distanceTo(root))) || 1;
  const pos = [mid.x,mid.y,mid.z], col = [], idx = [], a = new THREE.Color(base), b = new THREE.Color(tip);
  const shade = (p,k)=>{ const c = a.clone().lerp(b, Math.min(1, p.distanceTo(root)/far)); col.push(c.r*k, c.g*k, c.b*k); };
  shade(mid, 1);
  out.forEach((p,i)=>{ pos.push(p.x,p.y,p.z); shade(p, rays && i%2 ? 0.78 : 1); });
  for(let i=0;i<out.length;i++) idx.push(0, 1+i, 1+(i+1)%out.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// 담수어 체형. h 몸높이, w 몸폭, bottom 바닥 가까이 산다, form: deep(납작하고 높은 몸) loach(긴 원통) big(큰 머리)
// tail: fork(갈라짐) round(둥긂)
const TWIN_FISH = {
  macrocephala: { len:0.64,h:0.13,w:0.13,back:0x5E4A30,color:0x9A7C52,mark:0x3E2F1E,bands:4,barbel:0.07,bottom:true },
  brevibarba:   { len:0.68,h:0.13,w:0.13,back:0x7A5C2E,color:0xB8924E,mark:0x4E3A20,bands:5,barbel:0.055,bottom:true },
  naktongensis: { len:0.56,h:0.10,w:0.10,back:0xB5A376,color:0xDCCEA6,mark:0x7A6A48,spots:7,barbel:0.08,bottom:true },
  nigra:        { len:0.68,h:0.15,w:0.11,back:0x3A3428,color:0x6A5E46,mark:0x17140F,stripe:true,belly:0xB5A884,fin:0xDDD2A6,finMark:0x2A2418 },
  tenuicorpa:   { len:0.66,h:0.11,w:0.09,back:0x5E4A2E,color:0x9A7E54,mark:0x2A2016,stripe:true },
  koreensis:    { len:0.64,h:0.12,w:0.11,back:0x6E6642,color:0xA39A70,mark:0x4A4228,spots:8,bottom:true },
  mylodon:      { len:0.92,h:0.19,w:0.14,back:0x7F8878,color:0xBFC4B8,mark:0x23231F,rows:4,spots:12,belly:0xF2F1E8,finMark:0x2E2E28 },
  somjinensis:  { len:0.50,h:0.21,w:0.085,back:0x55603A,color:0x98A070,mark:0x2F4A48,line:true,fin:0xD0B24A,form:'deep' },
  pseudosericeus:{ len:0.48,h:0.20,w:0.08,back:0x4E6A70,color:0x93B0AE,mark:0x2A6A88,line:true,fin:0xCE7D50,form:'deep' },
  semotilus:    { len:0.64,h:0.14,w:0.12,back:0x3E3A26,color:0x7A7048,mark:0x262218,rows:5,spots:16,fine:true },
  choii:        { len:0.64,h:0.09,w:0.08,back:0xB09A66,color:0xE0D0A2,mark:0x6A5230,spots:12,barbel:0.045,bottom:true,form:'loach' },
  spottedloach: { len:0.84,h:0.105,w:0.095,back:0x8E7230,color:0xC9AC58,mark:0x4A3A1E,rows:5,spots:18,fine:true,barbel:0.06,bottom:true,form:'loach' },
  pumila:       { len:0.56,h:0.09,w:0.08,back:0xAE9458,color:0xE2D09C,mark:0x634820,bands:6,half:true,barbel:0.045,bottom:true,form:'loach' },
  brevifasciata:{ len:0.44,h:0.072,w:0.065,back:0xAA8E4E,color:0xDFCB8C,mark:0x5E431C,bands:13,half:true,barbel:0.035,bottom:true,form:'loach' },
  brevicorpus:  { len:0.62,h:0.17,w:0.145,back:0x4E3C1A,color:0x9A7A36,mark:0x3E2F14,bands:3,wide:true,barbel:0.16,bottom:true,form:'big',tail:'fork',adipose:true },
  obesus:       { len:0.62,h:0.13,w:0.125,back:0x8E6420,color:0xC4943C,fin:0xE8C878,barbel:0.15,bottom:true,form:'big',adipose:true },
  lenok:        { len:1.02,h:0.21,w:0.15,back:0x4E4E36,color:0xA8A07A,mark:0x7A2E22,rows:4,spots:13,fin:0xA05E48,adipose:true },
  kawamebari:   { gill:0x1F5E70,len:0.62,h:0.23,w:0.125,back:0x4A3622,color:0x8E6A44,mark:0x3E2418,bands:7,eye:0.03,fin:0xA8643E,form:'deep',tail:'round',spiny:true },
  cottus:       { len:0.56,h:0.13,w:0.15,back:0x45432A,color:0x8A845A,mark:0x2E2B1A,bands:4,wide:true,eye:0.024,bottom:true,form:'big',tail:'round',spiny:true },
  phoxinus:     { len:0.46,h:0.105,w:0.09,back:0x4A4A2A,color:0x9A9460,mark:0x35331E,bands:11,line:true,belly:0xEFE9CE },
  signifer:     { len:0.50,h:0.215,w:0.09,back:0x3A3E34,color:0x6E7460,mark:0x1E3A40,line:true,belly:0xB0A878,fin:0xD8B23C,finMark:0x2A2A22,form:'deep' },
  // 큰줄납자루: 같은 속인 묵납자루의 형식을 따랐다. 색과 비율은 화면용 추정
  majusculus:   { len:0.58,h:0.225,w:0.095,back:0x4A5648,color:0x8E9A86,mark:0x2A5560,line:true,belly:0xD8D4C0,fin:0xC8C09A,finMark:0x3A3A30,form:'deep' },
  obscura:      { len:0.62,h:0.14,w:0.135,back:0x43331E,color:0x86693E,mark:0x261B10,bands:3,wide:true,belly:0xC9B48A,bottom:true,form:'big',tail:'round',spiny:true },
  hangiongensis:{ len:0.58,h:0.125,w:0.145,back:0x4C4634,color:0x968C6E,mark:0x2C281C,bands:5,rows:4,spots:14,fine:true,eye:0.024,bottom:true,form:'big',tail:'round',spiny:true },
  lamprey:      { len:0.95,h:0.085,w:0.078,back:0x3A4240,color:0x5E6862,form:'eel',bottom:true }
};
// 몸길이 방향 단면 비율 [위치(코 0.5 ~ 꼬리자루 -0.42), 높이 비율, 폭 비율]
const TWIN_FISH_FORM = {
  normal: [[0.5,0.10,0.12],[0.46,0.40,0.48],[0.38,0.68,0.80],[0.24,0.93,1],[0.08,1,1],[-0.12,0.84,0.80],[-0.28,0.52,0.46],[-0.38,0.36,0.26],[-0.43,0.36,0.14]],
  deep:   [[0.5,0.08,0.14],[0.45,0.34,0.55],[0.36,0.64,0.88],[0.2,0.96,1],[0.04,1,0.96],[-0.14,0.80,0.74],[-0.28,0.46,0.42],[-0.38,0.32,0.24],[-0.43,0.34,0.14]],
  loach:  [[0.5,0.16,0.18],[0.46,0.50,0.58],[0.38,0.80,0.88],[0.22,1,1],[0,1,0.96],[-0.18,0.94,0.80],[-0.32,0.78,0.52],[-0.40,0.70,0.30],[-0.43,0.70,0.18]],
  big:    [[0.5,0.18,0.40],[0.46,0.46,0.82],[0.38,0.72,1.04],[0.24,0.96,1.04],[0.08,1,0.80],[-0.12,0.80,0.54],[-0.28,0.56,0.32],[-0.38,0.42,0.18],[-0.43,0.42,0.12]],
  eel:    [[0.5,0.62,0.66],[0.46,0.88,0.90],[0.36,1,1],[0.2,1,1],[0,1,0.96],[-0.2,0.94,0.80],[-0.34,0.72,0.52],[-0.44,0.42,0.28],[-0.5,0.14,0.1]]
};

function buildCreature(id){
  const g = new THREE.Group();     // 위치·크기·진행 방향
  const root = new THREE.Group();  // 몸 전체의 기울기·들썩임
  g.add(root);
  const bodies = [];
  const joints = { legs:[] };      // 움직이는 부품의 회전축 (poseCreature에서 사용)
  const add = m=>{ root.add(m); bodies.push(m); return m; };
  const skin = (rough, two)=>new THREE.MeshStandardMaterial({ vertexColors:true, roughness:rough, side:two ? THREE.DoubleSide : THREE.FrontSide });
  let rough = 0.9, rest;            // rest: 바닥에 붙어 사는 종이 바닥에서 떨어진 높이
  const loft = (pts, paint, o)=>add(new THREE.Mesh(loftGeometry(pts, typeof paint === 'function' ? paint : ()=>paint, o), skin(rough)));
  const web = (pts, base, tip, rays, smooth)=>add(new THREE.Mesh(membraneGeometry(pts, base, tip === undefined ? base : tip, rays, smooth), skin(Math.min(0.8, rough), true)));
  // 매끈한 점(눈·코). 빛이 맺혀 살아 있는 느낌을 준다.
  const dot = (x,y,z,r,color,sx,sy,sz)=>{
    const m = new THREE.Mesh(new THREE.SphereGeometry(r,10,8), new THREE.MeshStandardMaterial({ color, roughness:0.12 }));
    m.position.set(x,y,z); if(sx) m.scale.set(sx,sy,sz);
    return add(m);
  };
  const eyes = (x,y,z,r,iris)=>[1,-1].flatMap(s=>iris === undefined ? [dot(x,y,s*z,r,0x14110E)]
    : [dot(x,y,s*z,r,iris), dot(x + r*0.15,y,s*(z + r*0.38),r*0.68,0x0E0C0A), dot(x + r*0.35,y + r*0.35,s*(z + r*0.85),r*0.18,0xFFFFFF)]);
  const both = fn=>[1,-1].map(fn);
  // 배치한 부품을 (x,y,z)를 축으로 도는 관절에 묶는다. 좌표는 모두 몸 기준.
  function joint(name, x,y,z, meshes, parent){
    const j = new THREE.Group();
    const off = parent ? parent.userData.pivot : new THREE.Vector3();
    j.userData.pivot = new THREE.Vector3(x,y,z);
    j.position.copy(j.userData.pivot).sub(off);
    (parent || root).add(j);
    meshes.forEach(m=>{ m.position.sub(j.userData.pivot); j.add(m); });
    if(name === 'leg') joints.legs.push(j); else joints[name] = j;
    return j;
  }
  // 물결치는 몸(물고기·뱀): 꼭짓점을 직접 옮긴다. head는 코의 x, len은 몸길이.
  function wave(head, len, amp, k, even){
    joints.wave = { head, len, amp, k, even };
  }

  // 네발짐승. torso/head/tail은 loft 조절점, legs: {f:앞다리x, b:뒷다리x, z, hip, r, color, hoof, foot}
  function quad(s){
    loft(s.torso, s.paint, { rings:s.fine ? 64 : 34, sides:s.fine ? 40 : 20, grain:s.grain || 0.1 });
    const head = [loft(s.head, s.headPaint || s.paint, { rings:s.sharp ? 60 : 26, sides:s.sharp ? 40 : 18, grain:s.grain || 0.1 })];
    const n = s.nose, e = s.eye, r = s.ear;
    head.push(dot(n[0],n[1],0,n[2],s.noseColor || 0x1A1614,0.8,0.75,1.15), ...eyes(e[0],e[1],e[2],e[3],s.iris));
    both(sd=>{
      const [x,y,z,h,wd,lean] = r, c = s.earColor;
      const cup = s.roundEar ? 1 : 0;
      head.push(loft([[x,y-h*0.15,wd*0.32,wd*0.5,sd*z],[x+lean*0.3,y+h*0.4,wd*0.28,wd*(0.56+cup*0.1),sd*(z+h*0.14)],[x+lean*0.8,y+h*0.85,wd*0.16,wd*(0.3+cup*0.22),sd*(z+h*0.24)],[x+lean,y+h,0.003,wd*(0.04+cup*0.2),sd*(z+h*0.26)]],
        q=>q.up < -0.2 && q.u > 0.2 && q.u < 0.9 ? (s.earIn || 0xB89A84) : s.earSpot && q.up > 0.55 && q.u > 0.36 && q.u < 0.62 ? s.earSpot : c, { rings:s.earSpot ? 16 : 10, sides:10 }));
    });
    if(s.extra) head.push(...s.extra());
    joint('head', s.pivot[0],s.pivot[1],0, head);
    if(s.tail) joint('tail', s.tail[0][0],s.tail[0][1],0, [loft(s.tail, s.tailPaint || s.paint, { rings:22, sides:12, grain:0.14 })]);
    const L = s.legs, H = L.hip, R = L.r, lc = typeof L.color === 'function' ? L.color : ()=>L.color;
    [[L.f,L.z,0],[L.f,-L.z,0],[L.b,L.z,1],[L.b,-L.z,1]].forEach(([x,z,rear])=>{
      const path = rear
        ? [[x+R*0.4,H*1.22,R*1.6,R*0.9,z*0.8],[x+R*0.7,H*0.92,R*2.3,R*1.35,z],[x+R*1.0,H*0.62,R*1.45,R*1.0,z],[x-R*1.0,H*0.32,R*0.8,R*0.72,z],[x-R*0.5,H*0.12,R*0.72,R*0.7,z],[x-R*0.4,0.012,R*0.8,R*0.8,z]]
        : [[x-R*0.3,H*1.22,R*1.5,R*0.9,z*0.8],[x,H*0.92,R*1.75,R*1.2,z],[x-R*0.4,H*0.58,R*1.05,R*0.95,z],[x+R*0.15,H*0.34,R*0.82,R*0.8,z],[x-R*0.1,H*0.12,R*0.68,R*0.7,z],[x,0.012,R*0.8,R*0.8,z]];
      const parts = [loft(path, lc, { rings:20, sides:12, grain:0.1 })];
      const fx = x - (rear ? R*0.4 : 0), F = L.foot || R*2.2;
      if(L.hoof) parts.push(...both(k=>loft([[fx-R*0.7,0.014,R*0.6,R*0.35,z+k*R*0.42],[fx+R*0.6,0.013,R*0.62,R*0.42,z+k*R*0.42],[fx+R*1.5,0.006,R*0.2,R*0.15,z+k*R*0.36]], 0x221C18, { rings:7, sides:8 })));
      else parts.push(loft([[fx-R*0.9,0.018,0.012,R*0.6,z],[fx,0.021,0.021,R*0.95,z],[fx+F*0.6,0.015,0.015,R*1.05,z],[fx+F,0.011,0.007,R*0.7,z]], lc, { rings:10, sides:10 }));
      joint('leg', x,H,z, parts);
    });
  }

  // 다리 긴 물새
  function wader(s){
    rough = 0.8;
    const wt = 0xF3F1EA;
    loft([[-0.27,0.49,0.012,0.02],[-0.2,0.5,0.052,0.06],[-0.08,0.505,0.095,0.092],[0.04,0.51,0.105,0.095],[0.12,0.53,0.075,0.065],[0.17,0.565,0.04,0.036]], q=>q.up < -0.5 ? 0xD9D6CC : wt, { rings:28, sides:18, grain:0.03 });
    // 접은 날개와 뒤로 늘어진 깃
    both(sd=>{
      loft([[0.1,0.54,0.03,0.012,sd*0.072],[0.02,0.535,0.075,0.022,sd*0.092],[-0.12,0.52,0.062,0.022,sd*0.082],[-0.24,0.495,0.03,0.014,sd*0.05],[-0.31,0.475,0.006,0.005,sd*0.028]],
        q=>s.wing && q.u > s.wingFrom - q.up*0.12 ? s.wing : (Math.floor(q.u*16)%2 ? 0xEBE8DF : wt), { rings:26, sides:12, grain:0.04 });
      if(s.plume) [0,1,2].forEach(k=>web([[-0.17,0.52,sd*0.05],[-0.27-k*0.02,0.5-k*0.02,sd*(0.055-k*0.008)],[-0.36+k*0.02,0.42-k*0.025,sd*(0.03+k*0.006)],[-0.25,0.44-k*0.02,sd*0.045]], s.plume, s.plume, true));
    });
    const N = s.neck;
    const neck = loft([[0.1,0.525,0.055,0.05],[0.17,0.575,0.04,0.036],[0.2,0.65,0.026,0.024],[0.2,0.725,0.021,0.02],[0.235,0.79,0.021,0.02],[0.28,0.815,0.024,0.023]], q=>q.u > N.from && q.u < N.to ? N.color : wt, { rings:26, sides:12, grain:0.03 });
    const head = [loft([[0.255,0.805,0.018,0.018],[0.285,0.822,0.032,0.027],[0.32,0.818,0.026,0.021],[0.345,0.81,0.012,0.011]], s.headPaint, { rings:14, sides:12, grain:0.03 }), ...eyes(0.312,0.826,0.02,0.006, s.iris)];
    head.push(loft(s.bill, s.billPaint, { rings:14, sides:10, grain:0.02 }));
    const nj = joint('neck', 0.09,0.52,0, [neck]);
    joint('head', 0.28,0.81,0, head, nj);
    both(sd=>{
      const z = sd*0.045, c = s.legs;
      const parts = [
        loft([[0.0,0.46,0.036,0.028,z],[0,0.39,0.02,0.018,z],[-0.005,0.33,0.0085,0.0085,z]], q=>q.u > 0.7 ? c : wt, { rings:9, sides:10, grain:0.03 }),
        loft([[-0.005,0.34,0.008,0.008,z],[-0.012,0.225,0.008,0.008,z],[-0.014,0.205,0.012,0.012,z],[-0.01,0.185,0.008,0.008,z],[0,0.012,0.007,0.007,z]], c, { rings:16, sides:8, grain:0.03 }),
        ...[[-0.35,1],[0,1.1],[0.35,1],[Math.PI,0.45]].map(([a,l])=>loft([[0,0.01,0.007,0.007,z],[Math.cos(a)*0.035*l,0.009,0.006,0.006,z+Math.sin(a)*0.035*l],[Math.cos(a)*0.075*l,0.004,0.002,0.002,z+Math.sin(a)*0.075*l]], c, { rings:5, sides:6 }))];
      joint('leg', 0,0.4,z, parts);
    });
  }
  const birdFeet = (x, y, z, c, h)=>both(sd=>{
    loft([[x,y+h,0.008,0.008,sd*z],[x-0.008,y+h*0.5,0.0055,0.0055,sd*z],[x,y+0.006,0.0055,0.0055,sd*z]], c, { rings:6, sides:6 });
    [-0.4,0,0.4,Math.PI].forEach(a=>loft([[x,y+0.006,0.005,0.005,sd*z],[x+Math.cos(a)*0.032,y+0.003,0.0025,0.0025,sd*z+Math.sin(a)*0.032]], c, { rings:3, sides:5 }));
  });
  // 펼친 날개: 뒤쪽 가장자리에 깃 끝이 갈라져 보인다. 관절은 어깨.
  function spreadWing(sd, sx, y, z0, span, chord, c1, c2, sweep){
    const pts = [[sx,y,sd*z0]], n = 7;
    pts.push([sx+chord*0.12,y+0.01,sd*(z0+span*0.35)], [sx-sweep*0.45,y+0.012,sd*(z0+span*0.75)], [sx-sweep,y+0.004,sd*(z0+span)]);
    for(let k=1;k<=n;k++){
      const t = 1 - k/n, z = z0 + span*t, back = sx - chord*(0.55 + 0.45*(1-t)) - sweep*t*0.75;
      pts.push([back + chord*0.09,y,sd*(z+span*0.055)], [back,y-0.004,sd*z]);
    }
    return joint(sd > 0 ? 'wingR' : 'wingL', sx-chord*0.3,y,sd*z0, [
      web(pts, c1, c2, true, false),
      loft([[sx-0.01,y,0.014,0.014,sd*z0*0.6],[sx+chord*0.05,y+0.006,0.012,0.014,sd*(z0+span*0.35)],[sx-sweep*0.5,y+0.008,0.005,0.007,sd*(z0+span*0.78)]], c1, { rings:10, sides:8 })]);
  }

  // 담수어
  function buildFish(f){
    rough = 0.38;
    const L = f.len, H = f.h/2, W = f.w/2, eel = f.form === 'eel';
    const form = TWIN_FISH_FORM[f.form || 'normal'];
    const belly = f.belly || mixHex(f.color, 0xF6F1E0, 0.72), fin = f.fin || mixHex(f.color, 0xEFE3BE, 0.45), rows = f.rows || 1;
    const paint = q=>{
      const x = q.x/L; // 0.5 코 ~ -0.43 꼬리자루
      let c = q.up > 0 ? mixHex(f.color, f.back, Math.pow(q.up, 0.8)) : mixHex(f.color, belly, Math.min(1, -q.up*1.9));
      const body = x < 0.27;
      if(f.bands && body){
        const s = (0.25 - x)/0.64*f.bands, d = Math.abs(s - Math.floor(s) - 0.5) + (twinNoise(Math.floor(q.up*3),Math.floor(s),1)-0.5)*0.08;
        if(d < (f.wide ? 0.3 : 0.2) && q.up > (f.half ? -0.35 : -0.6)) c = mixHex(c, f.mark, 0.8);
      }
      if(f.spots && body){
        const r0 = f.rows ? (q.up*0.5+0.5)*rows : 0.5 + (q.up-0.08)*1.6, row = Math.floor(r0);
        const s = (0.27 - x)/0.68*f.spots + (row%2)*0.5, dx = s - Math.floor(s) - 0.5, dy = r0 - row - 0.5;
        if(Math.hypot(dx, dy) < (f.fine ? 0.36 : 0.3) && q.up > -0.3 && (f.rows || row === 0)) c = mixHex(c, f.mark, 0.85);
      }
      if(f.stripe && Math.abs(q.up - 0.08) < 0.24) c = mixHex(c, f.mark, 0.85);
      if(f.line && x < 0 && Math.abs(q.up) < 0.16) c = mixHex(c, f.mark, 0.8);
      if(f.gill){ const d = Math.hypot((x - 0.292)/0.026, (q.up - 0.3)/0.22); if(d < 1) return d < 0.62 ? f.gill : 0xE8D9A8; } // 아가미덮개의 눈 모양 점
      if(!eel && Math.abs(x - 0.27) < 0.012 && Math.abs(q.up) < 0.75) c = mixHex(c, f.back, 0.75); // 아가미덮개
      if(x > 0.455 && Math.abs(q.up + 0.35) < 0.12) c = mixHex(c, 0x2A1E18, 0.6);               // 입
      return c;
    };
    const parts = [loft(form.map(p=>[p[0]*L, 0, p[1]*H, p[2]*W]), paint, { rings:64, sides:22, grain:0.07, bot:f.form === 'big' ? 0.8 : 1 })];
    const top = x=>{ for(let i=0;i<form.length-1;i++){ const a = form[i], b = form[i+1]; if(x <= a[0] && x >= b[0]){ const t = (a[0]-x)/(a[0]-b[0]); return (a[1]+(b[1]-a[1])*t)*H; } } return 0; };
    const fm = f.finMark || mixHex(fin, 0xFFFFFF, 0.25);
    const blade = (x0,x1,h,sd,lean,c2)=>web([[x0*L,sd*top(x0)*0.85,0],[(x0-0.02-lean*0.3)*L,sd*(top(x0)+h),0],[(x0*0.4+x1*0.6-lean*0.5)*L,sd*(top(x1)+h*0.7),0],[(x1-lean*0.4)*L,sd*(top(x1)+h*0.32),0],[x1*L,sd*top(x1)*0.85,0]], fin, c2 === undefined ? fm : c2, true);
    if(eel){
      parts.push(blade(-0.12,-0.3,0.028,1,0.05), web([[-0.34*L,0.02,0],[-0.44*L,0.045,0],[-0.545*L,0,0],[-0.44*L,-0.04,0],[-0.34*L,-0.02,0]], fin, 0x4A524E, true));
      both(sd=>{ dot(0.38*L,0.012,sd*W*0.96,0.009,0x15171A); for(let k=0;k<7;k++) parts.push(dot((0.345-k*0.022)*L,0.006,sd*W*0.97,0.0055,0x15181A)); });
      parts.push(dot(0.5*L,-0.004,0,H*0.5,0x3A2622,0.4,1,1));
      wave(L/2, L, 0.075, 7);
      return;
    }
    const F = 0.42*L, th = H*0.36, loach = f.form === 'loach', big = f.form === 'big';
    const round = (f.tail || (loach || big ? 'round' : 'fork')) === 'round';
    const ts = round ? H*0.95 : H*1.25, tl = L*(round ? 0.13 : 0.17);
    parts.push(web(round
      ? [[-F,0,0],[-F+0.005,th,0],[-F-tl*0.6,ts*0.85,0],[-F-tl,ts*0.45,0],[-F-tl*1.08,0,0],[-F-tl,-ts*0.45,0],[-F-tl*0.6,-ts*0.85,0],[-F+0.005,-th,0]]
      : [[-F,0,0],[-F+0.005,th,0],[-F-tl*0.55,ts*0.85,0],[-F-tl*1.1,ts*1.15,0],[-F-tl*0.8,ts*0.42,0],[-F-tl*0.58,0,0],[-F-tl*0.8,-ts*0.42,0],[-F-tl*1.1,-ts*1.15,0],[-F-tl*0.55,-ts*0.85,0],[-F+0.005,-th,0]], fin, fm, true));
    if(f.spiny) parts.push(blade(0.2,-0.04,H*0.5,1,0.02), blade(-0.05,-0.28,H*0.75,1,0.05));
    else parts.push(loach ? blade(-0.02,-0.14,H*1.0,1,0.05) : blade(f.form === 'deep' ? 0.08 : 0.13,f.form === 'deep' ? -0.2 : -0.04,H*(f.form === 'deep' ? 0.62 : 0.95),1,0.08));
    if(f.adipose) parts.push(blade(-0.2,big ? -0.36 : -0.27,H*0.35,1,0.05,fin));
    parts.push(blade(loach ? -0.22 : f.form === 'deep' ? 0 : -0.17, f.form === 'deep' ? -0.24 : -0.3, H*0.62, -1, 0.06));
    both(sd=>{
      parts.push(web([[0.0,-H*0.72,sd*W*0.45],[-0.05*L,-H*1.25,sd*W*0.95],[-0.11*L,-H*1.2,sd*W*0.85],[-0.06*L,-H*0.75,sd*W*0.4]], fin, fm, true));
      const s = f.bottom ? 1.25 : 1;
      joint(sd > 0 ? 'wingR' : 'wingL', 0.23*L,-H*0.35,sd*W*0.85, [web([[0.24*L,-H*0.3,sd*W*0.86],[0.2*L,-H*0.45,sd*(W+0.085*L*s)],[0.11*L,-H*0.62,sd*(W+0.1*L*s)],[0.09*L,-H*0.62,sd*(W+0.03*L)],[0.2*L,-H*0.52,sd*W*0.8]], fin, fm, true)]);
      const ex = big ? 0.37 : 0.385, r = f.eye || Math.max(0.013, L*0.022*(loach ? 0.7 : big ? 0.62 : 1));
      const ew = big ? 0.66 : 0.7;
      // 눈: 홍채 + 눈동자
      const ey = H*(big ? 0.42 : f.bottom ? 0.36 : 0.18);
      dot(ex*L, ey, sd*W*ew, r, f.back === 0x4E4E36 ? 0xC0563A : 0xD6BE78);
      dot(ex*L + r*0.1, ey + r*0.1, sd*(W*ew + r*0.5), r*0.66, 0x0E0C0A);
      if(f.barbel){
        const b = f.barbel, n = big ? 3 : 2;
        for(let k=0;k<n;k++) loft([[(0.465-k*0.02)*L,-H*(0.1+k*0.14),0.005,0.005,sd*W*(0.42+k*0.06)],[(0.47-k*0.03)*L+b*0.25,-H*(0.3+k*0.2),0.0035,0.0035,sd*(W*0.5+b*0.4)],[(0.45-k*0.05)*L-b*0.1,-H*(0.45+k*0.2),0.0015,0.0015,sd*(W*0.6+b*(0.85-k*0.2))]], fin, { rings:8, sides:5 });
      }
    });
    wave(L/2, L, 0.06, 5);
  }

  const patch = (x,y,z,w,h)=>twinNoise(Math.floor(x/w + (Math.floor(y/h)%2)*0.5), Math.floor(y/h), z);
  switch(id){
    case 'otter': {
      const p = q=>q.up < -0.45 ? 0x9A7F62 : 0x5A402A;
      quad({ paint:p, headPaint:q=>q.up < -0.15 && q.u > 0.25 ? 0xC4AE92 : 0x5A402A, grain:0.12,
        torso:[[-0.27,0.17,0.03,0.035],[-0.2,0.175,0.075,0.075],[-0.06,0.185,0.086,0.086],[0.08,0.18,0.08,0.078],[0.18,0.185,0.066,0.064],[0.25,0.2,0.04,0.042]],
        head:[[0.12,0.18,0.06,0.058],[0.21,0.21,0.056,0.056],[0.28,0.238,0.056,0.062],[0.335,0.232,0.04,0.052],[0.37,0.222,0.028,0.038],[0.39,0.218,0.01,0.014]],
        pivot:[0.17,0.19], nose:[0.388,0.23,0.013], eye:[0.335,0.258,0.036,0.0085], ear:[0.27,0.272,0.05,0.022,0.026,-0.004], roundEar:true, earColor:0x4E3724,
        tail:[[-0.2,0.175,0.055,0.058],[-0.33,0.14,0.038,0.044],[-0.47,0.085,0.022,0.028],[-0.6,0.06,0.006,0.008]],
        legs:{ f:0.14, b:-0.16, z:0.062, hip:0.12, r:0.026, color:0x4C3624, foot:0.06 },
        extra:()=>both(sd=>[0,1,2].map(k=>loft([[0.365,0.215-k*0.005,0.0016,0.0016,sd*0.026],[0.372,0.212-k*0.012,0.0008,0.0008,sd*(0.075-k*0.006)]], 0xD8CDBC, { rings:2, sides:4 }))).flat() });
      break;
    }
    case 'goral': {
      const p = q=>q.up > 0.93 ? 0x3A322A : q.up < -0.6 ? 0xA89C88 : 0x7C6E5C;
      quad({ paint:p, headPaint:q=>q.up < -0.35 && q.u > 0.12 && q.u < 0.55 ? 0xE6DECB : q.u > 0.85 ? 0x4A3F35 : 0x7C6E5C, grain:0.14,
        torso:[[-0.25,0.4,0.03,0.03],[-0.2,0.395,0.095,0.075],[-0.08,0.385,0.108,0.092],[0.06,0.385,0.112,0.092],[0.17,0.4,0.1,0.075],[0.24,0.43,0.055,0.045]],
        head:[[0.13,0.41,0.085,0.062],[0.21,0.485,0.062,0.046],[0.265,0.55,0.05,0.042],[0.315,0.558,0.044,0.038],[0.365,0.53,0.031,0.027],[0.4,0.51,0.012,0.013]],
        pivot:[0.16,0.43], nose:[0.4,0.518,0.012], eye:[0.322,0.572,0.034,0.0095], ear:[0.255,0.585,0.036,0.075,0.032,-0.035], earColor:0x6E6152,
        tail:[[-0.24,0.42,0.025,0.022],[-0.3,0.37,0.028,0.022],[-0.33,0.29,0.012,0.01],[-0.335,0.26,0.003,0.003]], tailPaint:()=>0x4A4037,
        legs:{ f:0.15, b:-0.18, z:0.055, hip:0.32, r:0.023, color:q=>q.u > 0.55 ? 0xB3A084 : 0x7C6E5C, hoof:true },
        extra:()=>both(sd=>loft([[0.275,0.59,0.012,0.012,sd*0.018],[0.262,0.635,0.01,0.01,sd*0.024],[0.232,0.672,0.006,0.006,sd*0.03],[0.198,0.69,0.0015,0.0015,sd*0.034]], q=>Math.floor(q.u*14)%2 ? 0x2A2522 : 0x3E3732, { rings:14, sides:8 })) });
      break;
    }
    case 'muskdeer': {
      const spot = q=>q.up > 0.15 && q.up < 0.85 && patch(q.x,q.y,3,0.045,0.04) > 0.8;
      // 턱에서 앞가슴으로 내려오는 흰 줄 두 개
      quad({ sharp:true, paint:q=>spot(q) ? 0x8E7354 : q.up < -0.6 ? 0x8E7A64 : 0x54402F, headPaint:q=>q.up < 0 && q.u < 0.66 && Math.abs(Math.abs(q.side) - 0.52) < 0.2 ? 0xF2E8D2 : q.up < -0.55 && q.u < 0.8 && q.u > 0.6 ? 0xE4D6BC : 0x5E4836, grain:0.14,
        torso:[[-0.24,0.39,0.03,0.03],[-0.19,0.395,0.092,0.07],[-0.08,0.385,0.095,0.078],[0.05,0.355,0.086,0.072],[0.14,0.35,0.074,0.058],[0.2,0.37,0.04,0.034]],
        head:[[0.11,0.36,0.062,0.046],[0.18,0.43,0.044,0.034],[0.225,0.495,0.037,0.033],[0.27,0.507,0.035,0.031],[0.315,0.487,0.025,0.022],[0.345,0.474,0.009,0.011]],
        pivot:[0.13,0.38], nose:[0.345,0.48,0.011], eye:[0.277,0.518,0.028,0.009], ear:[0.215,0.53,0.026,0.095,0.036,-0.02], earColor:0x5E4836,
        tail:null, legs:{ f:0.12, b:-0.16, z:0.045, hip:0.31, r:0.018, color:0x4A3828, hoof:true },
        extra:()=>both(sd=>loft([[0.313,0.472,0.005,0.004,sd*0.016],[0.311,0.44,0.004,0.0035,sd*0.017],[0.302,0.408,0.001,0.001,sd*0.017]], 0xF5F0E0, { rings:6, sides:6 })) });
      break;
    }
    case 'bear': {
      const c = 0x24201E;
      // 앞가슴의 흰 반달무늬: 앞에서 보면 양 끝이 어깨 쪽으로 올라간다
      const moon = q=>{ const z = Math.abs(q.z); return q.x > 0.17 && z < 0.14 && Math.abs(q.y - 0.25 - z*1.05) < 0.036*(1 - z*3.6); };
      quad({ fine:true, sharp:true, paint:q=>moon(q) ? 0xF6F0DE : c, headPaint:q=>q.u > 0.8 ? 0x8C6E50 : moon(q) ? 0xF6F0DE : c, grain:0.22, noseColor:0x100E0C,
        torso:[[-0.27,0.3,0.05,0.05],[-0.21,0.31,0.14,0.13],[-0.08,0.32,0.16,0.155],[0.06,0.33,0.16,0.15],[0.17,0.34,0.14,0.125],[0.25,0.35,0.08,0.075]],
        head:[[0.12,0.34,0.125,0.115],[0.22,0.37,0.1,0.095],[0.3,0.395,0.085,0.088],[0.36,0.39,0.062,0.062],[0.41,0.372,0.04,0.037],[0.445,0.366,0.016,0.018]],
        pivot:[0.18,0.35], nose:[0.443,0.38,0.016], eye:[0.373,0.415,0.044,0.009], ear:[0.29,0.45,0.062,0.052,0.056,-0.004], roundEar:true, earColor:c, earIn:0x3A332E,
        tail:[[-0.25,0.34,0.03,0.03],[-0.29,0.33,0.022,0.022],[-0.31,0.31,0.004,0.004]],
        legs:{ f:0.16, b:-0.17, z:0.092, hip:0.24, r:0.047, color:c, foot:0.085 } });
      break;
    }
    case 'cat': { // 이마의 흰 세로줄과 귀 뒤 흰 점
      const base = 0xB99058, sp = q=>q.up > -0.45 && patch(q.x,q.y+q.z*0.5,1,0.032,0.026) > 0.6;
      const fine = true;
      quad({ fine, sharp:true, earSpot:0xF4EEDF, paint:q=>q.up < -0.6 ? 0xEDE2CC : sp(q) ? 0x4E3820 : base, grain:0.1,
        headPaint:q=>q.up < -0.3 && q.u > 0.3 ? 0xF0E7D6 : (q.up > 0.5 && q.u > 0.3 && q.u < 0.76) ? [0x4E3820,0xF6F0E2,0x4E3820,base,base][Math.min(4, Math.floor((Math.abs(q.side) + 0.03)/0.19))] : q.u < 0.35 && sp(q) ? 0x4E3820 : base,
        torso:[[-0.22,0.255,0.03,0.03],[-0.17,0.255,0.075,0.062],[-0.06,0.25,0.078,0.066],[0.07,0.25,0.075,0.064],[0.15,0.258,0.064,0.054],[0.21,0.275,0.035,0.034]],
        head:[[0.11,0.265,0.054,0.046],[0.18,0.3,0.046,0.042],[0.235,0.332,0.05,0.054],[0.275,0.328,0.042,0.045],[0.303,0.315,0.027,0.029],[0.318,0.31,0.01,0.012]],
        pivot:[0.14,0.275], nose:[0.317,0.322,0.0085], noseColor:0x8A5048, iris:0xB8A03A, eye:[0.283,0.343,0.026,0.0105], ear:[0.228,0.365,0.034,0.048,0.036,-0.003], earColor:0x4A3826, earIn:0xD8BFA6,
        tail:[[-0.2,0.27,0.026,0.026],[-0.29,0.235,0.024,0.024],[-0.37,0.2,0.024,0.024],[-0.44,0.215,0.021,0.021],[-0.48,0.24,0.006,0.006]], tailPaint:q=>q.u > 0.85 || Math.floor(q.u*13)%2 ? 0x4E3820 : base,
        legs:{ f:0.12, b:-0.14, z:0.042, hip:0.2, r:0.02, color:q=>Math.floor(q.y*42)%3 === 0 && q.y > 0.05 ? 0x6A4C2A : base, foot:0.042 } });
      break;
    }
    case 'marten': {
      quad({ paint:q=>q.u > 0.72 ? mixHex(0xC79A3E, 0xE0B850, (q.u-0.72)*3) : q.u < 0.22 ? 0x4A3322 : mixHex(0x7A5630, 0xC79A3E, (q.u-0.22)*2), grain:0.13,
        headPaint:q=>q.up < -0.35 ? 0xF0DFA8 : q.u > 0.42 ? 0x2E2218 : 0xDDB44C,
        torso:[[-0.25,0.205,0.03,0.03],[-0.19,0.205,0.062,0.054],[-0.06,0.205,0.062,0.056],[0.07,0.2,0.06,0.054],[0.16,0.208,0.052,0.046],[0.22,0.225,0.03,0.03]],
        head:[[0.12,0.21,0.045,0.04],[0.2,0.25,0.037,0.034],[0.255,0.278,0.038,0.041],[0.3,0.27,0.028,0.029],[0.332,0.258,0.017,0.018],[0.346,0.254,0.006,0.007]],
        pivot:[0.15,0.22], nose:[0.346,0.263,0.0085], eye:[0.304,0.285,0.021,0.0075], ear:[0.245,0.3,0.03,0.034,0.034,-0.002], roundEar:true, earColor:0x2E2218,
        tail:[[-0.23,0.215,0.025,0.025],[-0.34,0.2,0.032,0.032],[-0.47,0.165,0.034,0.034],[-0.58,0.15,0.024,0.024],[-0.62,0.15,0.004,0.004]], tailPaint:()=>0x2A1E16,
        legs:{ f:0.14, b:-0.17, z:0.038, hip:0.165, r:0.019, color:q=>q.u < 0.25 ? 0x5E4226 : 0x2A1E16, foot:0.042 } });
      break;
    }
    case 'fox': {
      const c = 0xC2652C;
      quad({ paint:q=>q.up < -0.55 ? 0xEDE3D4 : q.up > 0.85 ? 0x9E4E24 : c, headPaint:q=>q.up < -0.25 && q.u > 0.2 ? 0xF4ECDF : (q.u > 0.68 && q.up < 0.1) ? 0xF4ECDF : c, grain:0.13,
        torso:[[-0.23,0.285,0.03,0.03],[-0.18,0.285,0.074,0.06],[-0.06,0.28,0.076,0.066],[0.07,0.28,0.078,0.066],[0.15,0.29,0.068,0.056],[0.21,0.31,0.036,0.034]],
        head:[[0.1,0.295,0.064,0.054],[0.175,0.34,0.052,0.046],[0.23,0.375,0.047,0.052],[0.275,0.368,0.036,0.038],[0.325,0.346,0.02,0.02],[0.362,0.336,0.008,0.009]],
        pivot:[0.13,0.305], nose:[0.363,0.342,0.0105], iris:0xB87A2A, eye:[0.283,0.385,0.029,0.0085], ear:[0.215,0.408,0.035,0.078,0.05,0.004], earColor:0x2E211A, earIn:0xE8D4BE,
        tail:[[-0.21,0.29,0.024,0.024],[-0.3,0.25,0.045,0.045],[-0.41,0.195,0.056,0.056],[-0.51,0.165,0.04,0.04],[-0.57,0.155,0.004,0.004]], tailPaint:q=>q.u > 0.64 ? 0xF6F0E4 : mixHex(c, 0x7E4424, q.u*0.5),
        legs:{ f:0.13, b:-0.15, z:0.042, hip:0.225, r:0.019, color:q=>q.u > 0.38 ? 0x2A211C : c, foot:0.042 } });
      break;
    }
    case 'squirrel': {
      const c = 0x9A948A;
      loft([[-0.13,0.075,0.02,0.02],[-0.09,0.085,0.052,0.052],[0,0.095,0.056,0.054],[0.07,0.11,0.044,0.042],[0.11,0.125,0.028,0.028]], q=>q.up < -0.35 ? 0xF2EEE4 : c, { rings:22, sides:16, grain:0.12 });
      const head = [loft([[0.07,0.115,0.036,0.034],[0.115,0.14,0.04,0.042],[0.15,0.136,0.03,0.032],[0.176,0.126,0.012,0.013]], q=>q.up < -0.35 ? 0xF2EEE4 : c, { rings:16, sides:14, grain:0.1 }), ...eyes(0.148,0.149,0.028,0.014), dot(0.177,0.13,0,0.006,0x6A4A42)];
      both(sd=>head.push(loft([[0.105,0.165,0.006,0.013,sd*0.026],[0.1,0.186,0.006,0.013,sd*0.032],[0.098,0.2,0.002,0.004,sd*0.034]], 0x8A8378, { rings:6, sides:8 })));
      joint('head', 0.08,0.12,0, head);
      joint('tail', -0.11,0.085,0, [loft([[-0.1,0.085,0.018,0.022],[-0.18,0.095,0.022,0.046],[-0.28,0.105,0.02,0.05],[-0.35,0.11,0.004,0.008]], 0x8E877B, { rings:16, sides:12, grain:0.16 })]);
      // 비막: 앞발목에서 뒷발목까지
      both(sd=>joint(sd > 0 ? 'wingR' : 'wingL', 0,0.1,sd*0.045, [web([[0.07,0.1,sd*0.035],[0.095,0.09,sd*0.13],[0,0.092,sd*0.145],[-0.1,0.088,sd*0.12],[-0.09,0.09,sd*0.035]], 0x8A8378, 0xC9C2B4)]));
      both(sd=>[[0.075,0.03],[-0.07,0.036]].forEach(([x,z])=>loft([[x,0.075,0.016,0.012,sd*z],[x+0.008,0.03,0.009,0.009,sd*z],[x+0.006,0.01,0.008,0.009,sd*z],[x+0.03,0.007,0.004,0.006,sd*z]], c, { rings:9, sides:8 })));
      break;
    }
    case 'crane':
      wader({ neck:{ from:0.24, to:0.9, color:0x24221F }, wing:0x24221F, wingFrom:0.62, plume:0x24221F, legs:0x3A3632, iris:0x4A3426,
        headPaint:q=>q.up > 0.45 && q.u > 0.2 ? 0xC22A28 : q.up < -0.2 ? 0x24221F : 0xF3F1EA,
        bill:[[0.335,0.814,0.011,0.009],[0.39,0.804,0.008,0.006],[0.45,0.79,0.002,0.002]], billPaint:0x8C8A66 });
      break;
    case 'stork':
      wader({ neck:{ from:2, to:2, color:0 }, wing:0x1E1D1C, wingFrom:0.5, plume:0x1E1D1C, legs:0xB8332C, iris:0xE8DDA0,
        headPaint:q=>q.u > 0.5 && q.up < 0 ? 0xC04038 : 0xF3F1EA,
        bill:[[0.33,0.812,0.018,0.013],[0.4,0.805,0.013,0.009],[0.49,0.802,0.002,0.002]], billPaint:0x1C1B1A });
      break;
    case 'spoonbill':
      wader({ neck:{ from:2, to:2, color:0 }, legs:0x24221F, iris:0x8A2A22,
        headPaint:q=>q.u > 0.55 ? 0x1E1C1A : 0xF3F1EA,
        bill:[[0.335,0.812,0.01,0.013],[0.39,0.795,0.006,0.012],[0.45,0.777,0.004,0.012],[0.49,0.765,0.004,0.028],[0.515,0.758,0.002,0.02]], billPaint:q=>Math.floor(q.u*16)%4 === 0 ? 0x3E3A34 : 0x1E1C1A });
      both(sd=>web([[0.265,0.835,sd*0.008],[0.22,0.83,sd*0.02],[0.17,0.79,sd*0.018],[0.225,0.805,sd*0.01]], 0xF3F1EA, 0xEBD89A, true)).forEach(m=>{ joints.head.add(m); m.position.sub(joints.head.userData.pivot); });
      break;
    case 'owl': {
      const S = 0.27; // 그루터기 높이
      loft([[0,0,0.19,0.2],[0,S*0.35,0.155,0.155],[0,S*0.9,0.15,0.15],[0,S,0.145,0.145]], q=>q.u > 0.97 ? 0xB89A6E : Math.floor((q.side*4 + q.up*3)*3)%2 ? 0x54432E : 0x6E5A3E, { rings:12, sides:26, grain:0.18 });
      const streak = q=>twinNoise(Math.floor(q.z*70), Math.floor(q.y*26), Math.sign(q.up)) > 0.6;
      loft([[-0.02,S+0.01,0.05,0.06],[-0.015,S+0.07,0.105,0.11],[0,S+0.18,0.13,0.135],[0.005,S+0.28,0.118,0.125],[0.005,S+0.35,0.08,0.09]], q=>streak(q) ? 0x3E2C1C : q.up < 0 ? 0xC49A62 : 0x8A6640, { rings:30, sides:26, grain:0.12 });
      both(sd=>loft([[-0.0,S+0.33,0.03,0.018,sd*0.105],[-0.015,S+0.22,0.09,0.026,sd*0.128],[-0.05,S+0.08,0.062,0.02,sd*0.1],[-0.09,S-0.04,0.01,0.006,sd*0.05]], q=>Math.floor(q.y*36)%2 ? 0x4A3522 : 0x7E5C38, { rings:22, sides:12, grain:0.16 }));
      web([[-0.07,S+0.06,0],[-0.1,S+0.02,0.05],[-0.14,S-0.12,0.035],[-0.14,S-0.12,-0.035],[-0.1,S+0.02,-0.05]], 0x7E5C38, 0x4A3522, true);
      both(sd=>[-0.022,0,0.022].forEach(k=>loft([[0.05,S+0.02,0.016,0.012,sd*0.045+k*0.5],[0.1,S+0.014,0.012,0.01,sd*0.045+k],[0.125,S-0.004,0.002,0.002,sd*0.045+k]], q=>q.u > 0.8 ? 0x1A1614 : 0xC4A272, { rings:7, sides:7 })));
      const Y = S+0.43;
      const head = [loft([[0,Y-0.1,0.085,0.09],[0,Y-0.03,0.108,0.122],[0,Y+0.05,0.1,0.118],[0,Y+0.1,0.05,0.07],[0,Y+0.115,0.01,0.01]], q=>q.up < -0.35 ? 0xC9A472 : streak(q) ? 0x3E2C1C : 0x8A6640, { rings:20, sides:24, grain:0.12 })];
      both(sd=>{
        head.push(loft([[0.07,Y+0.01,0.052,0.05,sd*0.048],[0.098,Y+0.01,0.04,0.038,sd*0.05],[0.102,Y+0.01,0.004,0.004,sd*0.05]], q=>q.u < 0.35 ? 0x5A4028 : 0xD8B684, { rings:8, sides:18 }));
        head.push(dot(0.095,Y+0.014,sd*0.048,0.022,0xE8861E), dot(0.111,Y+0.014,sd*0.05,0.013,0x0C0A08), dot(0.122,Y+0.021,sd*0.046,0.0035,0xFFFFFF));
        head.push(web([[0.02,Y+0.08,sd*0.05],[0.05,Y+0.1,sd*0.065],[0.01,Y+0.2,sd*0.105],[-0.03,Y+0.09,sd*0.09]], 0x5E452C, 0x2A1E14, true));
      });
      head.push(loft([[0.1,Y+0.0,0.012,0.012],[0.125,Y-0.012,0.01,0.009],[0.128,Y-0.042,0.002,0.002]], 0x2A2622, { rings:7, sides:8 }));
      joint('head', 0,Y-0.08,0, head);
      break;
    }
    case 'falcon': {
      const y = 0.16, sl = 0x46525E;
      loft([[-0.2,y,0.02,0.024],[-0.12,y,0.045,0.046],[0,y,0.066,0.064],[0.1,y+0.008,0.06,0.058],[0.16,y+0.018,0.04,0.04]], q=>q.up > 0.05 ? sl : q.u < 0.72 && Math.floor(q.x*62)%2 ? 0x5A544C : 0xEDE4D2, { rings:44, sides:18, grain:0.05 });
      const head = [loft([[0.12,y+0.012,0.042,0.042],[0.175,y+0.026,0.043,0.042],[0.215,y+0.022,0.028,0.028],[0.23,y+0.016,0.012,0.014]], q=>q.up > 0.02 || (Math.abs(q.u-0.62) < 0.1 && q.up > -0.72) ? 0x2E3740 : 0xF1EADC, { rings:20, sides:16, grain:0.04 }),
        ...eyes(0.202,y+0.034,0.03,0.009), loft([[0.222,y+0.02,0.013,0.011],[0.242,y+0.014,0.01,0.008],[0.249,y-0.004,0.002,0.002]], q=>q.u < 0.35 ? 0xE0B83A : 0x3A4048, { rings:7, sides:8 })];
      joint('head', 0.14,y+0.015,0, head);
      joint('tail', -0.16,y,0, [web([[-0.14,y,0],[-0.17,y,0.03],[-0.36,y-0.006,0.05],[-0.37,y-0.006,0],[-0.36,y-0.006,-0.05],[-0.17,y,-0.03]], sl, 0x363F48, true)]);
      both(sd=>spreadWing(sd, 0.1, y+0.025, 0.045, 0.44, 0.17, sl, 0x262D34, 0.15));
      both(sd=>loft([[-0.03,y-0.055,0.012,0.01,sd*0.025],[-0.1,y-0.06,0.007,0.007,sd*0.025],[-0.14,y-0.058,0.008,0.01,sd*0.025]], 0xDDB53C, { rings:6, sides:7 }));
      break;
    }
    case 'flycatcher': {
      const y = 0.12, dk = 0x2A2036;
      loft([[-0.13,y,0.014,0.016],[-0.08,y,0.034,0.034],[0,y,0.05,0.048],[0.06,y+0.008,0.042,0.04],[0.1,y+0.02,0.028,0.028]], q=>q.up < -0.2 && q.u < 0.72 ? 0xF4F1EA : q.u > 0.7 ? 0x1F1D30 : 0x4A2E42, { rings:26, sides:16, grain:0.05 });
      const head = [loft([[0.08,y+0.018,0.032,0.032],[0.115,y+0.035,0.036,0.035],[0.148,y+0.03,0.022,0.022],[0.16,y+0.026,0.01,0.012]], 0x1F1D30, { rings:14, sides:14, grain:0.05 }),
        loft([[0.155,y+0.027,0.009,0.012],[0.195,y+0.022,0.002,0.002]], 0x4C9CC4, { rings:5, sides:8 }),
        web([[0.1,y+0.06,0],[0.12,y+0.066,0.008],[0.045,y+0.095,0],[0.075,y+0.055,-0.008]], 0x1F1D30, 0x2E2C48)];
      both(sd=>head.push(dot(0.13,y+0.04,sd*0.029,0.0125,0x58B4D8,1,1,0.5), dot(0.132,y+0.041,sd*0.034,0.0085,0x0C0A0E)));
      joint('head', 0.09,y+0.02,0, head);
      joint('tail', -0.11,y,0, [-1,0,1].map(k=>web([[-0.1,y,k*0.006],[-0.14,y+0.004,k*0.018+0.008],[-0.36,y-0.006,k*0.03+0.009],[k ? -0.6 : -0.3,y-0.05*Math.abs(k),k*0.045],[-0.36,y-0.006,k*0.03-0.009],[-0.14,y+0.004,k*0.018-0.008]], dk, 0x18141F, false)));
      both(sd=>spreadWing(sd, 0.055, y+0.018, 0.034, 0.21, 0.11, 0x4A2E42, 0x241A26, 0.04));
      break;
    }
    case 'pitta': {
      const y = 0.17;
      loft([[-0.12,y,0.018,0.022],[-0.08,y-0.002,0.05,0.048],[0,y+0.005,0.07,0.064],[0.065,y+0.03,0.056,0.052],[0.1,y+0.06,0.036,0.036]], q=>q.up < -0.35 ? (q.u < 0.55 && Math.abs(q.side) < 0.65 ? 0xC8372E : 0xEBDDAE) : q.up < 0.05 ? 0xEBDDAE : q.u < 0.2 ? 0x3FA9D8 : 0x2F8A5E, { rings:30, sides:20, grain:0.06 });
      const head = [loft([[0.075,y+0.055,0.042,0.04],[0.115,y+0.092,0.046,0.044],[0.155,y+0.09,0.03,0.03],[0.176,y+0.082,0.013,0.015]], q=>q.up > 0.62 ? (Math.abs(q.side) < 0.18 ? 0x1C1A18 : 0x9E5C30) : q.up > 0.38 ? 0xEBDDAE : q.up > -0.22 ? 0x1C1A18 : 0xF1E6C2, { rings:20, sides:22, grain:0.04 }),
        ...eyes(0.142,y+0.1,0.034,0.009), loft([[0.17,y+0.084,0.011,0.01],[0.2,y+0.077,0.007,0.006],[0.22,y+0.068,0.0015,0.0015]], 0x2A2420, { rings:7, sides:8 })];
      joint('head', 0.08,y+0.06,0, head);
      joint('tail', -0.1,y,0, [web([[-0.09,y,0],[-0.11,y+0.004,0.025],[-0.18,y+0.004,0.022],[-0.19,y+0.004,0],[-0.18,y+0.004,-0.022],[-0.11,y+0.004,-0.025]], 0x1C2C3A, 0x2C6FA8, true)]);
      both(sd=>loft([[0.055,y+0.032,0.02,0.01,sd*0.05],[0,y+0.02,0.036,0.013,sd*0.062],[-0.07,y+0.006,0.024,0.01,sd*0.046],[-0.13,y,0.004,0.003,sd*0.022]], q=>q.u < 0.36 ? 0x2FA8DC : q.u > 0.72 ? 0x1E2226 : 0x2F8A5E, { rings:18, sides:10, grain:0.05 }));
      birdFeet(0.01, 0, 0.026, 0xC99A80, 0.12);
      break;
    }
    case 'woodpecker': {
      loft([[0.24,0,0.19,0.19],[0.235,0.12,0.14,0.14],[0.24,0.6,0.13,0.13],[0.25,1.12,0.115,0.115],[0.25,1.16,0.1,0.1]], q=>Math.floor(q.side*9 + Math.sin(q.y*9)*0.8)%2 ? 0x5E4E3A : 0x7E6C52, { rings:44, sides:30, grain:0.2 });
      loft([[0.13,0.98,0.045,0.036],[0.112,0.98,0.036,0.028]], 0x1E1610, { rings:2, sides:14 });
      loft([[0.03,0.42,0.02,0.024],[0.015,0.48,0.045,0.05],[0.0,0.58,0.062,0.064],[-0.01,0.68,0.052,0.052],[-0.01,0.73,0.034,0.034]], 0x1D1D20, { rings:22, sides:16, grain:0.1 });
      both(sd=>loft([[-0.03,0.69,0.03,0.012,sd*0.045],[-0.03,0.58,0.045,0.015,sd*0.06],[0.0,0.44,0.02,0.008,sd*0.034],[0.02,0.38,0.004,0.003,sd*0.014]], q=>Math.floor(q.y*50)%2 ? 0x17171A : 0x26262A, { rings:18, sides:10 }));
      web([[0.03,0.45,0],[0.025,0.42,0.03],[0.085,0.27,0.02],[0.095,0.26,0],[0.085,0.27,-0.02],[0.025,0.42,-0.03]], 0x1D1D20, 0x0F0F12, true);
      both(sd=>[-0.014,0.01].forEach(k=>loft([[0.05,0.52,0.007,0.007,sd*0.03],[0.105,0.535+k,0.005,0.005,sd*0.034+k],[0.118,0.525+k,0.002,0.002,sd*0.034+k]], 0x5A5650, { rings:5, sides:6 })));
      const head = [loft([[-0.055,0.765,0.012,0.012],[-0.03,0.775,0.036,0.034],[0.01,0.782,0.041,0.037],[0.04,0.774,0.026,0.024],[0.052,0.77,0.013,0.013]], q=>q.up > 0.52 ? 0xCB2B26 : 0x1D1D20, { rings:18, sides:16, grain:0.07 }),
        loft([[0.042,0.77,0.014,0.012],[0.09,0.768,0.008,0.007],[0.128,0.766,0.0015,0.0015]], 0xE4DCC2, { rings:7, sides:8 })];
      both(sd=>head.push(dot(0.022,0.788,sd*0.03,0.0095,0xF4ECC4), dot(0.025,0.788,sd*0.0365,0.0045,0x0C0A08)));
      joint('head', -0.015,0.71,0, head);
      break;
    }
    case 'ratsnake': {
      rough = 0.42;
      const band = q=>{ const s = q.u*22; return s - Math.floor(s) < 0.3; };
      loft([[0.5,0.036,0.01,0.014],[0.475,0.038,0.02,0.03],[0.435,0.038,0.023,0.032],[0.395,0.034,0.019,0.022],[0.25,0.036,0.032,0.033],[0,0.04,0.037,0.039],[-0.22,0.034,0.03,0.031],[-0.4,0.02,0.016,0.016],[-0.54,0.006,0.002,0.002]],
        q=>q.up < -0.5 ? 0xC9B878 : q.u > 0.16 && band(q) ? 0xB99C50 : q.x > 0.4 && Math.abs(q.up-0.1) < 0.14 ? 0x2A2214 : 0x57481F, { rings:120, sides:16, grain:0.12 });
      both(sd=>dot(0.462,0.048,sd*0.025,0.0065,0x14110E));
      wave(0.5, 1.04, 0.06, 9, true);
      break;
    }
    case 'racerunner': {
      rough = 0.6;
      const c = 0xA98C5C;
      const sp = q=>{ const s = q.x/0.036 + (Math.floor((q.side+1)*2.5)%2)*0.5, d = Math.hypot(s-Math.floor(s)-0.5, ((q.side+1)*2.5)%1-0.5); return q.up > 0 && d < 0.42 ? (d < 0.22 ? 0xE6D6AC : 0x3A2C1A) : 0; };
      loft([[-0.17,0.055,0.02,0.022],[-0.11,0.06,0.034,0.04],[0,0.064,0.04,0.05],[0.09,0.066,0.034,0.04],[0.14,0.07,0.026,0.028]], q=>sp(q) || (q.up < -0.3 ? 0xEBE0C4 : c), { rings:44, sides:24, grain:0.08, bot:0.8 });
      joint('head', 0.12,0.07,0, [loft([[0.11,0.07,0.026,0.028],[0.17,0.077,0.028,0.032],[0.215,0.07,0.019,0.021],[0.245,0.063,0.007,0.009]], q=>q.up < -0.25 ? 0xEBE0C4 : 0x9A7E50, { rings:16, sides:14, grain:0.1 }), ...eyes(0.19,0.083,0.022,0.007)]);
      joint('tail', -0.14,0.058,0, [loft([[-0.13,0.057,0.027,0.03],[-0.26,0.045,0.017,0.018],[-0.42,0.026,0.009,0.009],[-0.56,0.012,0.002,0.002]], q=>q.up > 0.3 && Math.floor(q.u*18)%3 === 0 ? 0x5A4428 : c, { rings:26, sides:10 })]);
      [[0.09,1],[0.09,-1],[-0.1,1],[-0.1,-1]].forEach(([x,sd])=>{
        const f = x > 0 ? 1 : -1, z = sd*0.035;
        joint('leg', x,0.06,z, [loft([[x,0.06,0.014,0.014,z],[x+f*0.03,0.062,0.012,0.012,sd*0.085],[x+f*0.018,0.026,0.008,0.008,sd*0.105],[x+f*0.022+0.01,0.008,0.007,0.007,sd*0.108]], c, { rings:12, sides:8 }),
          ...[-0.5,0,0.5].map(a=>loft([[x+f*0.022+0.01,0.008,0.004,0.004,sd*0.108],[x+f*0.022+0.045*Math.cos(a),0.004,0.0015,0.0015,sd*0.108+0.045*Math.sin(a)]], 0x8A6F48, { rings:2, sides:5 }))]);
      });
      break;
    }
    case 'goldfrog': {
      // 초록 등, 옆줄 금색 융기 두 줄, 노란 배
      rough = 0.45;
      const c = 0x5C8A34, belly = 0xE8CE62, leg = 0x6E8038, bar = 0x4A5226;
      const paint = q=>q.up < -0.2 ? belly : q.up > 0.1 && Math.abs(Math.abs(q.side) - 0.72) < 0.11 ? 0xC99A34 : twinNoise(Math.floor(q.x*42),Math.floor(q.z*42),3) > 0.86 ? 0x3E5E24 : c;
      const legPaint = q=>Math.floor(Math.hypot(q.x, q.z)*26)%3 === 0 ? bar : leg;
      loft([[-0.15,0.065,0.02,0.028],[-0.11,0.085,0.06,0.07],[-0.02,0.105,0.075,0.092],[0.07,0.108,0.066,0.086],[0.12,0.102,0.05,0.07]], paint, { rings:34, sides:32, grain:0.08, bot:0.75 });
      const head = [loft([[0.07,0.105,0.062,0.08],[0.13,0.102,0.047,0.066],[0.18,0.094,0.028,0.042],[0.212,0.087,0.008,0.014]], paint, { rings:18, sides:28, grain:0.08 })];
      both(sd=>{
        head.push(dot(0.135,0.143,sd*0.046,0.019,0xC79A3A), dot(0.143,0.146,sd*0.054,0.0125,0x0C0A08));
        head.push(dot(0.098,0.112,sd*0.079,0.014,0x8A6A34,1,1,0.3)); // 고막
      });
      joint('head', 0.08,0.1,0, head);
      both(sd=>{
        loft([[0.07,0.085,0.024,0.022,sd*0.075],[0.095,0.055,0.016,0.016,sd*0.118],[0.12,0.012,0.011,0.011,sd*0.11]], legPaint, { rings:12, sides:10 });
        loft([[-0.09,0.07,0.032,0.03,sd*0.06],[0.02,0.062,0.036,0.03,sd*0.13],[0.045,0.055,0.02,0.02,sd*0.15],[-0.06,0.04,0.022,0.02,sd*0.165],[-0.14,0.022,0.012,0.012,sd*0.16],[-0.08,0.01,0.01,0.012,sd*0.185]], legPaint, { rings:26, sides:12 });
        [-0.5,0,0.5].forEach(a=>loft([[0.12,0.009,0.006,0.006,sd*0.112],[0.12+Math.cos(a)*0.045,0.004,0.003,0.003,sd*0.112+Math.sin(a)*0.045]], leg, { rings:2, sides:6 }));
        web([[-0.09,0.008,sd*0.18],[-0.02,0.004,sd*0.165],[0.005,0.004,sd*0.19],[0.0,0.004,sd*0.22],[-0.03,0.004,sd*0.235]], leg, bar, true);
      });
      break;
    }
    case 'lamprotula': {
      // 두껍고 혹이 많은 껍데기. 앞쪽을 바닥에 묻고 뒤쪽 물구멍을 연다.
      rough = 0.75; rest = -0.03;
      const ring = q=>{ const d = Math.hypot(q.x*0.9 - 0.03, q.y - 0.21); return Math.floor(d*62)%3 === 0 ? 0x2A241A : twinNoise(Math.floor(q.x*40),Math.floor(q.y*40),5) > 0.7 ? 0x5A4C32 : 0x40372A; };
      both(sd=>{
        const parts = [loft([[0.185,0.1,0.02,0.008,sd*0.012],[0.15,0.112,0.075,0.036,sd*0.026],[0.06,0.12,0.112,0.06,sd*0.034],[-0.05,0.116,0.106,0.056,sd*0.033],[-0.15,0.104,0.07,0.034,sd*0.025],[-0.195,0.094,0.018,0.008,sd*0.012]], ring, { rings:40, sides:26, grain:0.14 })];
        for(let k=0;k<16;k++){
          const x = 0.1 - (k%4)*0.062 + (k > 7 ? 0.02 : 0), y = 0.175 - Math.floor(k/4)*0.034, nx = (x-0.01)/0.19, ny = (y-0.116)/0.115;
          parts.push(dot(x, y, sd*(0.034 + 0.057*Math.sqrt(Math.max(0, 1 - nx*nx - ny*ny))), 0.012 - (k%3)*0.002, k%2 ? 0x6A5A3C : 0x54472F, 1.2, 0.9, 0.7));
        }
        joint(sd > 0 ? 'valveR' : 'valveL', 0,0.215,0, parts);
      });
      loft([[0.09,0.222,0.008,0.012],[0.02,0.23,0.013,0.018],[-0.06,0.22,0.008,0.012]], 0x1E1912, { rings:10, sides:10 }); // 이음매
      [[-0.175,0.125],[-0.186,0.1]].forEach(([x,y],k)=>loft([[x+0.05,y,0.014,0.012],[x-0.012,y+0.006,0.013,0.011],[x-0.028,y+0.008,0.008,0.007]], k ? 0xC9B48E : 0xB79E78, { rings:8, sides:10 })); // 입·출수공
      break;
    }
    case 'clithon': {
      // 둥근 껍데기에 삼각 무늬, 납작한 발, 가는 더듬이 한 쌍
      rough = 0.35; rest = 0;
      const shell = q=>{
        const s = q.u*13 + Math.abs(((q.side*0.5 + 0.5)*9)%1 - 0.5)*1.6, n = twinNoise(Math.floor(q.u*13), Math.floor(q.side*5), Math.sign(q.up));
        return s%1 < 0.34 && n > 0.25 ? 0xC79A4E : q.u > 0.93 ? 0x8E8A7E : 0x2E2A1E;
      };
      loft([[0.085,0.075,0.03,0.05],[0.06,0.085,0.072,0.092],[0,0.1,0.094,0.112],[-0.06,0.112,0.078,0.09],[-0.1,0.13,0.045,0.05,0.02],[-0.122,0.142,0.016,0.018,0.03]], shell, { rings:64, sides:48, grain:0.06, bot:0.85 });
      loft([[-0.12,0.012,0.006,0.02],[-0.07,0.016,0.018,0.07],[0.04,0.018,0.02,0.08],[0.12,0.016,0.012,0.05],[0.135,0.012,0.004,0.02]], q=>q.up < 0 ? 0xB8AE8C : 0x5E5A44, { rings:20, sides:16, bot:0.7 });
      const head = [loft([[0.08,0.036,0.022,0.034],[0.125,0.032,0.02,0.03],[0.15,0.022,0.008,0.016]], 0x4E4A38, { rings:10, sides:14 })];
      both(sd=>head.push(loft([[0.125,0.042,0.005,0.005,sd*0.02],[0.165,0.052,0.0035,0.0035,sd*0.05],[0.205,0.05,0.001,0.001,sd*0.08]], 0x2A2820, { rings:8, sides:6 }), dot(0.12,0.048,sd*0.03,0.006,0x100E0A)));
      joint('head', 0.1,0.034,0, head);
      break;
    }
    case 'fiddlercrab': {
      // 옆으로 걷기 때문에 몸 앞쪽이 +Z, 나아가는 쪽(+X)이 옆구리다. 수컷의 큰 흰 집게를 붙였다.
      rough = 0.5; rest = 0;
      const white = 0xEFEBDF, back = q=>q.up < -0.1 ? 0xE6DFCB : twinNoise(Math.floor(q.x*38),Math.floor(q.z*38),4) > 0.55 ? 0x7E7C72 : 0xCFCABA;
      loft([[0.105,0.108,0.012,0.022,0.028],[0.09,0.108,0.036,0.05,0.015],[0.04,0.11,0.048,0.066],[-0.04,0.11,0.048,0.066],[-0.09,0.108,0.036,0.05,0.015],[-0.105,0.108,0.012,0.022,0.028]], back, { rings:36, sides:28, grain:0.06 });
      both(sd=>{
        loft([[sd*0.026,0.135,0.006,0.006,0.058],[sd*0.03,0.17,0.005,0.005,0.066],[sd*0.032,0.196,0.006,0.006,0.068]], 0xC9C2AA, { rings:6, sides:8 });
        dot(sd*0.032,0.203,0.068,0.0115,0x17150F,0.85,1.25,0.85);
        for(let k=0;k<4;k++){
          const z = 0.04 - k*0.03, dz = (1.4 - k)*0.045;
          joint('leg', sd*0.08,0.1,z, [loft([[sd*0.075,0.098,0.013,0.013,z],[sd*0.15,0.135,0.012,0.014,z+dz*0.7],[sd*0.165,0.128,0.009,0.01,z+dz*0.8],[sd*0.2,0.05,0.007,0.008,z+dz*1.2],[sd*0.212,0.002,0.002,0.002,z+dz*1.35]], q=>Math.floor(q.u*9)%3 === 0 ? 0xA8A290 : 0xD6D0BC, { rings:18, sides:8 })]);
        }
      });
      // 큰 집게: 팔 → 손바닥 → 위아래 손가락
      joint('claw', 0.075,0.095,0.06, [
        loft([[0.07,0.095,0.015,0.015,0.05],[0.105,0.088,0.017,0.017,0.085],[0.1,0.09,0.02,0.02,0.112]], 0xD8D2BE, { rings:10, sides:10 }),
        loft([[0.115,0.09,0.018,0.014,0.115],[0.08,0.095,0.046,0.024,0.125],[0.03,0.096,0.05,0.025,0.13],[-0.015,0.092,0.036,0.02,0.132]], white, { rings:18, sides:16, grain:0.03 }),
        loft([[0.0,0.115,0.017,0.013,0.132],[-0.06,0.135,0.014,0.01,0.134],[-0.115,0.118,0.008,0.007,0.134],[-0.135,0.1,0.002,0.002,0.133]], white, { rings:14, sides:10, grain:0.03 }),
        loft([[0.0,0.072,0.017,0.013,0.132],[-0.06,0.062,0.013,0.01,0.134],[-0.11,0.072,0.007,0.006,0.134],[-0.128,0.084,0.002,0.002,0.133]], white, { rings:14, sides:10, grain:0.03 })]);
      joint('smallClaw', -0.07,0.095,0.055, [loft([[-0.068,0.095,0.01,0.01,0.05],[-0.085,0.075,0.009,0.009,0.085],[-0.055,0.062,0.01,0.008,0.1],[-0.025,0.066,0.002,0.002,0.104]], 0xD8D2BE, { rings:12, sides:8 })]);
      break;
    }
    case 'narrowmouth': {
      rough = 0.5;
      const c = 0x7A6C3C;
      loft([[-0.13,0.07,0.03,0.035],[-0.09,0.085,0.085,0.1],[0,0.1,0.1,0.125],[0.08,0.095,0.075,0.095],[0.13,0.085,0.045,0.055]], q=>q.up < -0.25 ? 0xE4D9AE : twinNoise(Math.floor(q.x*55),Math.floor(q.z*55),2) > 0.72 ? 0x4A4022 : c, { rings:26, sides:24, grain:0.12, bot:0.75 });
      const head = [loft([[0.08,0.09,0.06,0.075],[0.13,0.09,0.042,0.052],[0.165,0.08,0.024,0.03],[0.18,0.074,0.008,0.012]], q=>q.up < -0.3 ? 0xE4D9AE : c, { rings:14, sides:16, grain:0.1 })];
      both(sd=>head.push(dot(0.14,0.122,sd*0.035,0.0135,0x5A4C28), dot(0.146,0.126,sd*0.0405,0.0095,0x0C0A08)));
      joint('head', 0.08,0.09,0, head);
      both(sd=>{
        loft([[0.07,0.075,0.026,0.024,sd*0.08],[0.095,0.05,0.018,0.018,sd*0.125],[0.115,0.012,0.012,0.012,sd*0.115]], c, { rings:10, sides:10 });
        loft([[-0.07,0.07,0.04,0.034,sd*0.09],[0.0,0.055,0.034,0.026,sd*0.15],[-0.07,0.028,0.022,0.018,sd*0.155],[-0.045,0.01,0.01,0.012,sd*0.165]], q=>twinNoise(Math.floor(q.x*50),Math.floor(q.z*50),2) > 0.72 ? 0x4A4022 : c, { rings:14, sides:12 });
        [[0.115,0.115],[-0.04,0.165]].forEach(([x,z])=>[-0.55,0,0.55].forEach(a=>loft([[x,0.009,0.007,0.007,sd*z],[x+Math.cos(a)*0.045,0.004,0.003,0.003,sd*z+Math.sin(a)*0.045]], 0x9A8A56, { rings:2, sides:6 })));
      });
      break;
    }
    case 'pondturtle': {
      rough = 0.55;
      const lines = q=>{ const a = ((q.x+0.2)/0.082)%1, side = Math.abs(q.side); return a < 0.1 || Math.abs(side-0.45) < 0.035 || Math.abs(side-0.88) < 0.03; };
      loft([[-0.19,0.07,0.012,0.03],[-0.16,0.075,0.055,0.09],[-0.06,0.078,0.092,0.132],[0.05,0.078,0.09,0.128],[0.14,0.075,0.055,0.092],[0.175,0.072,0.012,0.04]], q=>q.up < 0 ? 0xC2A860 : lines(q) ? 0x2E2618 : (Math.abs(q.side) < 0.06 || Math.abs(Math.abs(q.side)-0.66) < 0.04) ? 0x8E7848 : 0x5E4E30, { rings:58, sides:44, grain:0.09, bot:0.3 });
      const sk = q=>Math.floor(q.up*7 + q.x*20)%3 === 0 ? 0xC9B65A : 0x4E5638;
      joint('head', 0.13,0.078,0, [loft([[0.11,0.072,0.03,0.032],[0.185,0.09,0.026,0.027],[0.225,0.102,0.03,0.032],[0.262,0.097,0.019,0.021],[0.275,0.092,0.007,0.01]], sk, { rings:22, sides:18, grain:0.06 }), ...eyes(0.243,0.11,0.024,0.007)]);
      [[0.1,1],[0.1,-1],[-0.12,1],[-0.12,-1]].forEach(([x,sd])=>{
        const f = x > 0 ? 1 : -1;
        joint('leg', x,0.065,sd*0.09, [loft([[x,0.06,0.028,0.026,sd*0.085],[x+f*0.022,0.042,0.024,0.022,sd*0.135],[x+f*0.03+0.008,0.012,0.02,0.02,sd*0.15],[x+f*0.03+0.03,0.008,0.008,0.016,sd*0.155]], q=>twinNoise(Math.floor(q.x*70),Math.floor(q.y*70),1) > 0.6 ? 0x6E7448 : 0x4E5638, { rings:12, sides:12 })]);
      });
      loft([[-0.17,0.06,0.014,0.014],[-0.24,0.035,0.007,0.007],[-0.28,0.022,0.001,0.001]], 0x4E5638, { rings:8, sides:8 });
      break;
    }
    case 'turtle': {
      rough = 0.5;
      const lines = q=>{ const a = ((q.x+0.4)/0.095)%1, s = Math.abs(q.side); return a < 0.08 || Math.abs(s-0.42) < 0.03 || Math.abs(s-0.86) < 0.025; };
      loft([[-0.27,0.0,0.008,0.012],[-0.2,0.005,0.045,0.09],[-0.06,0.01,0.085,0.165],[0.08,0.01,0.085,0.17],[0.17,0.008,0.055,0.125],[0.21,0.005,0.02,0.07]], q=>q.up < 0 ? 0xE2CD92 : lines(q) ? 0x5A2E18 : 0x9A5630, { rings:60, sides:44, grain:0.12, bot:0.5 });
      const sk = q=>q.up < -0.2 ? 0xE8D29A : twinNoise(Math.floor(q.x*45),Math.floor(q.y*45),Math.floor(q.z*45)) > 0.55 ? 0x8A5230 : 0xC79658;
      joint('head', 0.17,0.01,0, [loft([[0.15,0.008,0.04,0.05],[0.22,0.018,0.042,0.046],[0.28,0.028,0.055,0.056],[0.33,0.018,0.036,0.038],[0.355,0.004,0.012,0.016]], sk, { rings:22, sides:18, grain:0.08 }), ...eyes(0.318,0.038,0.036,0.0095)]);
      both(sd=>joint('leg', 0.13,0.005,sd*0.13, [loft([[0.13,0.005,0.045,0.018,sd*0.11],[0.17,0.004,0.05,0.015,sd*0.2],[0.1,-0.004,0.042,0.01,sd*0.32],[-0.01,-0.014,0.022,0.006,sd*0.4],[-0.06,-0.018,0.004,0.003,sd*0.42]], q=>twinNoise(Math.floor(q.x*40),1,Math.floor(q.z*40)) > 0.5 ? 0x7E4A2C : 0xC79658, { rings:24, sides:14, grain:0.08 })]));
      both(sd=>joint('leg', -0.17,0.0,sd*0.09, [loft([[-0.16,0,0.032,0.014,sd*0.08],[-0.22,-0.004,0.036,0.01,sd*0.14],[-0.29,-0.01,0.012,0.004,sd*0.17]], 0xA06A3C, { rings:12, sides:12, grain:0.12 })]));
      break;
    }
    case 'dolphin': case 'porpoise': {
      rough = 0.28;
      const D = id === 'dolphin', c = D ? 0x5E6C78 : 0x4E545A;
      const paint = q=>D ? (q.up < -0.45 ? 0xE2E6E6 : q.up < 0.15 ? 0x8896A0 : c) : (q.up < -0.55 ? 0x767C82 : c);
      const fr = D ? [[0.37,-0.012,0.006,0.007],[0.34,-0.01,0.017,0.017],[0.305,-0.005,0.022,0.024],[0.285,0.006,0.04,0.038],[0.24,0.014,0.068,0.06]] : [[0.325,-0.002,0.012,0.012],[0.315,0.004,0.042,0.04],[0.285,0.008,0.062,0.056],[0.25,0.008,0.072,0.066]];
      loft([...fr, [0.15,0.01,0.09,0.082],[0.03,0.006,0.095,0.088],[-0.09,0.004,0.074,0.066],[-0.19,0.002,0.046,0.038],[-0.24,0,0.03,0.022]], paint, { rings:46, sides:24, grain:0.02 });
      both(sd=>{
        dot(D ? 0.255 : 0.272, 0.004, sd*(D ? 0.055 : 0.057), 0.008, 0x0E0E10);
        loft([[0.16,-0.045,0.034,0.012,sd*0.06],[0.12,-0.075,0.028,0.009,sd*0.12],[0.05,-0.1,0.006,0.003,sd*0.18]], c, { rings:12, sides:10, grain:0.02 });
      });
      if(D) loft([[0.0,0.075,0.075,0.014],[-0.035,0.125,0.045,0.009],[-0.08,0.165,0.016,0.004],[-0.1,0.175,0.002,0.001]], c, { rings:14, sides:12, grain:0.02 });
      else loft([[0.06,0.096,0.004,0.006],[-0.05,0.082,0.008,0.007],[-0.16,0.055,0.003,0.004]], 0x3E4348, { rings:12, sides:8 }); // 상괭이: 등지느러미 대신 낮은 융기
      const stem = loft([[-0.18,0.002,0.045,0.037],[-0.27,0,0.027,0.018],[-0.345,0,0.014,0.01]], paint, { rings:12, sides:20, grain:0.02 });
      const fluke = web([[-0.32,0,0],[-0.335,0,0.04],[-0.4,0,0.13],[-0.425,0,0.145],[-0.395,0,0.05],[-0.38,0,0],[-0.395,0,-0.05],[-0.425,0,-0.145],[-0.4,0,-0.13],[-0.335,0,-0.04]], c, mixHex(c, 0x222628, 0.4));
      joint('tail', -0.21,0,0, [stem, fluke]);
      break;
    }
    case 'seal': {
      rough = 0.4;
      // 크기가 제각각인 둥근 점
      const sp = q=>{
        const a = Math.atan2(q.up, q.side)/Math.PI*7, row = Math.floor(a), s = q.x/0.058 + (row&1)*0.5, i = Math.floor(s);
        const r = twinNoise(i, row, 3), dx = s - i - 0.5 + (twinNoise(i, row, 5) - 0.5)*0.3, dy = a - row - 0.5;
        return r > 0.25 && Math.hypot(dx, dy) < 0.2 + r*0.22;
      };
      const paint = q=>q.up < -0.55 ? 0xC9C6BC : sp(q) ? 0x3E3E3E : 0xAAA9A2;
      loft([[0.24,0.02,0.05,0.05],[0.17,0.006,0.082,0.086],[0.05,0,0.108,0.115],[-0.08,-0.002,0.09,0.095],[-0.2,-0.004,0.05,0.052],[-0.27,-0.004,0.022,0.03]], paint, { rings:84, sides:56, grain:0.06 });
      const head = [loft([[0.18,0.012,0.066,0.066],[0.25,0.03,0.055,0.056],[0.305,0.04,0.056,0.058],[0.345,0.03,0.04,0.044],[0.372,0.02,0.018,0.024]], paint, { rings:34, sides:40, grain:0.06 }), ...eyes(0.342,0.052,0.036,0.0135), dot(0.374,0.034,0,0.011,0x1A1816,0.7,0.8,1.2)];
      both(sd=>{ head.push(loft([[0.35,0.014,0.017,0.017,sd*0.015],[0.374,0.014,0.01,0.012,sd*0.013]], 0xBDBAB0, { rings:4, sides:10 })); [0,1,2].forEach(k=>head.push(loft([[0.367,0.015-k*0.006,0.0015,0.0015,sd*0.02],[0.375,0.01-k*0.013,0.0007,0.0007,sd*0.085]], 0xEDE8DA, { rings:2, sides:4 }))); });
      joint('head', 0.2,0.014,0, head);
      both(sd=>loft([[0.12,-0.05,0.04,0.014,sd*0.085],[0.07,-0.075,0.034,0.01,sd*0.14],[0.01,-0.09,0.01,0.004,sd*0.165]], 0x8A8A84, { rings:12, sides:12 }));
      joint('tail', -0.25,-0.004,0, both(sd=>web([[-0.24,0,sd*0.008],[-0.3,0.012,sd*0.045],[-0.4,0.02,sd*0.085],[-0.385,0,sd*0.05],[-0.41,-0.02,sd*0.055],[-0.3,-0.014,sd*0.01]], 0x84847E, 0x5A5A56, true)));
      break;
    }
    default:
      if(TWIN_FISH[id]) buildFish(TWIN_FISH[id]);
      else loft([[-0.22,0.18,0.02,0.02],[-0.1,0.2,0.12,0.12],[0.08,0.2,0.12,0.12],[0.22,0.2,0.02,0.02]], 0x5F7A5A);
  }

  // 같은 관절에 속한 부품을 하나로 합친다. 한 마리당 그리기 횟수가 관절 수만큼으로 줄어든다.
  const merged = [root, ...Object.values(joints).flat().filter(j=>j.isObject3D)].map(p=>{
    const own = p.children.filter(m=>m.isMesh);
    return own.length ? mergeMeshes(own, p, twinMatOf('skin')) : null;
  }).filter(Boolean);
  if(joints.wave){
    const attr = merged[0].geometry.attributes.position; // 물결치는 부품은 모두 root에 있다
    attr.usage = THREE.DynamicDrawUsage;
    joints.wave.attr = attr;
    joints.wave.base = Float32Array.from(attr.array);
  }

  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 24),
    new THREE.MeshBasicMaterial({ color:0x5F7A5A, transparent:true, opacity:0.5, side: THREE.DoubleSide, depthWrite:false })
  );
  halo.geometry.rotateX(-Math.PI/2);

  const fish = TWIN_FISH[id];
  return { bottom:rest !== undefined || !!(fish && fish.bottom), rest, level:0.25 + Math.random()*0.7, group:g, root, joints, bodies:merged, halo, phase: Math.random()*Math.PI*2 };
}

// 몸 전체를 물결치게 한다. 머리는 거의 그대로, 꼬리로 갈수록 크게(even이면 고르게) 흔든다.
function waveBody(w, phase, size){
  const a = w.attr.array, b = w.base;
  for(let i=0;i<b.length;i+=3){
    const d = (w.head - b[i])/w.len;
    const k = w.even ? 0.25 + Math.min(1, d*3)*0.75 : 0.06 + d*d;
    a[i+2] = b[i+2] + Math.sin(phase - d*w.k)*w.amp*k*size;
  }
  w.attr.needsUpdate = true;
}

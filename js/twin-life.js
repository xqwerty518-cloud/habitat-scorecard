// ---- 디지털 트윈 생물의 행동 ----
// 돌아다니기·장애물 피하기·쉬는 동안의 행동·따라가는 카메라.
// 모두 장면을 살아 보이게 하는 연출이며 실제 행동 관찰 자료가 아니다.

// 쉬는 동안 하는 행동. 없는 종은 TWIN_ACTS_BY_TYPE을 쓴다.
const TWIN_ACTS = {
  bear:['stand','shake'], otter:['stand','shake'], squirrel:['stand','hop'], marten:['stand','stretch'],
  cat:['stretch','hop'], fox:['hop','stretch','shake'], goral:['hop','shake'], muskdeer:['hop','shake'],
  crane:['dance'], stork:['dance'], spoonbill:['dance'], pitta:['hop'], narrowmouth:['croak'], goldfrog:['croak'],
  racerunner:['pushup'], pondturtle:[], dolphin:['leap'], porpoise:['surface'], turtle:[], seal:['roll'],
};
const TWIN_ACT_TIME = { stand:3.4, shake:0.9, stretch:2.2, hop:0.7, dance:3.2, croak:2.6, pushup:1.8, leap:1.7, surface:2.2, roll:2.6 };
// 돌아다니는 최대 거리(육상·담수·해양)와 장면 가장자리
const TWIN_ROAM = { land:2.6, fresh:2.2, marine:3.2 };

function twinIsFlyer(c){ return c.motion.type === 'fly'; }
// 같은 높이에서 서로 부딪힐 수 있는 종끼리만 피한다
function twinLayer(c){ if(c.perched) return 'tree'; return twinIsFlyer(c) ? 'air' : c.bottom ? 'bottom' : twinEnv.habitat === 'fresh' ? 'mid' : 'ground'; }
function twinSize(c){ return 0.36*c.group.scale.x; }

// 지금 보이는 집·나무·덤불·바위 목록. 슬라이더가 바뀔 때만 다시 만든다.
function refreshTwinObstacles(){
  const R = { veg:0.42, food:0.36, dist:0.3, plant:0.12, always:0.4 };
  const list = [];
  twin.scenery.pools.forEach(p=>{
    if(p.habitat !== currentHabitat || !p.place || p.key === 'water') return; // place가 없으면 떠다니는 물건
    p.items.forEach(o=>{
      if(!o.userData.on) return;
      const r = twin.scenery.houses.includes(o) ? 1 : twin.scenery.rocks.includes(o) ? 0.34*(0.12 + twin.target.num.bed*1.25)*o.userData.jitter : R[p.key];
      const tall = o === twin.scenery.perchTree || o === twin.scenery.sealRock; // 나는 종과 헤엄치는 종도 피할 만큼 높다
      list.push({ x:o.position.x, z:o.position.z, r:o === twin.scenery.sealRock ? 1.1 : tall ? 0.8 : r, tall });
    });
  });
  twin.obstacles = list;
}
function twinHitsObstacles(c){ const l = twinLayer(c); return l === 'ground' ? twinEnv.habitat === 'land' : l === 'bottom' && !c.state.over; }
function twinInBounds(x, z){
  if(twinEnv.habitat === 'fresh') return Math.abs(x) < 8.6 && Math.abs(z) < 5;
  return Math.hypot(x, z) < (twinEnv.habitat === 'marine' ? 7.4 : 9.6);
}
// (x0,z0)에서 (x1,z1)까지 곧장 가도 되는지
function twinPathClear(c, x0, z0, x1, z1){
  if(!twinInBounds(x1, z1)) return false;
  const dx = x1-x0, dz = z1-z0, L2 = dx*dx + dz*dz || 1, rad = twinSize(c);
  // 이미 가까이 붙어 있을 때는 더 다가가는 길만 막는다. 그래야 갇히지 않고 빠져나온다.
  const shallow = twinWading(c), blocks = twinHitsObstacles(c);
  const hits = (x, z, min)=>{ const d = near(x, z); return d < min && d < Math.hypot(x0-x, z0-z) - 0.02; };
  const near = (x, z)=>{ const t = Math.max(0, Math.min(1, ((x-x0)*dx + (z-z0)*dz)/L2)); return Math.hypot(x0+dx*t-x, z0+dz*t-z); };
  if(!twinInZone(c, x1, z1)) return false;
  if(!blocks && twin.obstacles.some(o=>o.tall && hits(o.x, o.z, o.r + rad))) return false;
  if(blocks){
    if(twinEnv.habitat === 'land' && !shallow && twin.target.num.pond > 0 && hits(0, 0, twin.target.num.pond + rad)) return false;
    if(twin.obstacles.some(o=>hits(o.x, o.z, o.r + rad*(c.bottom ? 0.4 : 1)))) return false;
  }
  // 바위를 넘어가는 중이면 내려앉을 자리만 비어 있으면 된다
  if(c.state.over && twin.obstacles.some(o=>Math.hypot(o.x-x1, o.z-z1) < o.r + rad*0.4)) return false;
  return Object.values(twin.creatures).every(q=>{
    if(q === c || !q.group.visible || twinLayer(q) !== twinLayer(c)) return true;
    const s = q.state, X = q.group.userData.baseX, Z = q.group.userData.baseZ, d = rad + twinSize(q) + 0.1;
    return !hits(X+s.ox, Z+s.oz, d) && Math.hypot(X+s.tx-x1, Z+s.tz-z1) >= d;
  });
}
// ---- 어울리는 자리 ----
function twinPlaceOf(c){ return TWIN_PLACES[c.id] || {}; }
// 얕은 물에 들어가 있는 종인지. 물이 적으면 물가 종처럼 군다.
function twinWading(c){ return twinPlaceOf(c).at === 'shallow' && twinEnv.pond >= 1.6; }
// 물가 종이 머무는 띠(가운데에서의 거리)
function twinShoreBand(c){ return twinWading(c) ? [twinEnv.pond*0.68, twinEnv.pond*0.88] : [twinEnv.pond + twinSize(c), Math.max(twinEnv.pond + 0.95, 2.1) + 0.6]; }
const TWIN_SHORE_ARC = 0.42; // 물가를 따라 오가는 각도(라디안)
function twinInZone(c, x, z){
  if(twinEnv.habitat !== 'land') return true; // 물속은 자리에서 벗어나는 거리(TWIN_ROAM)와 높이로 정한다
  const p = twinPlaceOf(c), d = Math.hypot(x, z);
  if(p.at === 'shore' || p.at === 'shallow'){
    const [lo, hi] = twinShoreBand(c);
    return d >= lo - 0.02 && d <= hi + 0.02 && Math.abs(twinAngleDiff(Math.atan2(z, x), p.deg*Math.PI/180)) <= TWIN_SHORE_ARC + 0.02;
  }
  if(p.at === 'slope') return Math.hypot(x - TWIN_CRAG.x, z - TWIN_CRAG.z) < 2.6;
  return Math.hypot(x - c.group.userData.baseX, z - c.group.userData.baseZ) < (c.state.detour ? 3.7 : 2.2);
}
// 큰 나무가 있으면 가지 위에 앉힌다. 나무가 없으면 그 자리의 땅에 둔다.
function perchTwinCreature(c){
  const tree = twin.scenery.perchTree, st = c.state, dir = twin.scenery.perchDir;
  c.perched = twinPlaceOf(c).at === 'tree' && c.id === 'squirrel' && tree.userData.on;
  if(!c.perched) return;
  const s = Math.max(-0.34, Math.min(0.34, st.ox*Math.cos(dir) + st.oz*Math.sin(dir)));
  st.ox = Math.cos(dir)*s; st.oz = Math.sin(dir)*s;
}

function pickTwinTarget(c){
  const st = c.state, X = c.group.userData.baseX, Z = c.group.userData.baseZ;
  const small = { crawl:0.45, slither:0.8, hop:0.8, glide:0.3, scuttle:0.45 }[c.motion.type] || 1;
  const range = twinIsFlyer(c) ? 2.4 : c.motion.type === 'crawl' && c.motion.speed < 0.1 ? 0.8 : TWIN_ROAM[twinEnv.habitat]*small;
  if(c.perched){
    const dir = twin.scenery.perchDir, now = st.ox*Math.cos(dir) + st.oz*Math.sin(dir), s = (now > 0 ? -1 : 1)*(0.18 + Math.random()*0.14); // 가지 위를 오간다
    st.tx = Math.cos(dir)*s; st.tz = Math.sin(dir)*s;
    return true;
  }
  const at = twinPlaceOf(c).at, ring = twinEnv.habitat === 'land' && (at === 'shore' || at === 'shallow') && twinShoreBand(c);
  for(let i=0;i<14;i++){
    if(ring){ // 물가를 따라 고른다
      const a = twinPlaceOf(c).deg*Math.PI/180 + (Math.random()*2 - 1)*TWIN_SHORE_ARC, r = ring[0] + Math.random()*(ring[1] - ring[0]);
      const tx = Math.cos(a)*r - X, tz = Math.sin(a)*r - Z;
      if(Math.hypot(tx - st.ox, tz - st.oz) > 0.3 && twinPathClear(c, X+st.ox, Z+st.oz, X+tx, Z+tz)){ st.tx = tx; st.tz = tz; return true; }
      continue;
    }
    // 멀리 갈 자리를 먼저 찾고, 안 되면 점점 가까운 곳
    const a = Math.random()*Math.PI*2, d = range*(0.35 + Math.random()*0.65)*(1 - i/18);
    const tx = (st.detour ? st.ox : 0) + Math.cos(a)*d, tz = (st.detour ? st.oz : 0) + Math.sin(a)*d;
    if(twinPathClear(c, X+st.ox, Z+st.oz, X+tx, Z+tz)){ st.tx = tx; st.tz = tz; return true; }
  }
  return false;
}
// 겹친 만큼 조금씩 밀어낸다 (방향을 트는 동안 경로를 벗어난 경우의 안전장치)
function separateTwinCreature(c, dt){
  const st = c.state, X = c.group.userData.baseX, Z = c.group.userData.baseZ, rad = twinSize(c)*0.85, k = Math.min(1, dt*6);
  const push = (x, z, min)=>{
    const dx = X+st.ox-x, dz = Z+st.oz-z, d = Math.hypot(dx, dz);
    if(d >= min) return;
    const s = (min-d)*k/(d || 1);
    st.ox += (d ? dx : 1)*s; st.oz += dz*s;
  };
  if(c.motion.speed && twinHitsObstacles(c)){
    if(twinEnv.habitat === 'land' && !twinWading(c)) push(0, 0, twinEnv.pond > 0.15 ? twinEnv.pond + rad : 0);
    if(twinWading(c)){ // 얕은 물 띠 안에 머문다
      const [lo, hi] = twinShoreBand(c), x = X+st.ox, z = Z+st.oz, d = Math.hypot(x, z) || 1, s = (Math.max(lo - 0.15, Math.min(hi, d)) - d)*k/d;
      st.ox += x*s; st.oz += z*s;
    }
    twin.obstacles.forEach(o=>push(o.x, o.z, o.r + rad*(c.bottom ? 0.4 : 1)));
  }
  if(c.motion.speed) Object.values(twin.creatures).forEach(q=>{
    if(q !== c && q.group.visible && twinLayer(q) === twinLayer(c)) push(q.group.userData.baseX+q.state.ox, q.group.userData.baseZ+q.state.oz, rad + twinSize(q)*0.85);
  });
}

function startTwinAct(c, type){ c.state.act = { type, t:0, dur:TWIN_ACT_TIME[type] }; }

// 목표점을 골라 가고, 도착하면 쉬면서 행동 하나를 한다. 가끔 뛴다.
function wanderCreature(c, dt){
  const st = c.state, m = c.motion;
  const energy = 0.5 + st.vigor*0.8;
  const nonstop = m.type==='fish' || m.type==='fly' || m.type==='swim' || m.type==='paddle';
  const acts = TWIN_ACTS[c.id] || [];
  st.timer -= dt;
  st.lookTimer = (st.lookTimer || 0) - dt;
  if(st.lookTimer <= 0){ st.look = (Math.random()-0.5)*2.4; st.lookTimer = (0.7 + Math.random()*2.2)/energy; }
  if(st.act){
    st.act.t += dt;
    if(st.act.t >= st.act.dur) st.act = null;
  }
  if(!m.speed) return;
  const X = c.group.userData.baseX, Z = c.group.userData.baseZ;
  const dx = st.tx - st.ox, dz = st.tz - st.oz;
  if(st.moving){
    // 가는 길에 다른 생물이 끼어들면 멈추고 다시 고른다
    st.check = (st.check || 0) - dt;
    if(st.check <= 0){ st.check = 0.3; if(!twinPathClear(c, X+st.ox, Z+st.oz, X+st.tx, Z+st.tz)) st.timer = 0; }
  }
  if(st.moving && (Math.hypot(dx,dz) < 0.14 || st.timer <= 0) && !(st.over && Math.hypot(dx,dz) >= 0.14 && st.timer > -8)){
    st.over = false;
    st.moving = false;
    st.timer = m.type==='fish' ? Math.random()*1.2 : nonstop ? 0 : (0.6 + Math.random()*1.8) * (1.8 - st.vigor);
    if(acts.length && !st.act && Math.random() < 0.3 + st.vigor*0.45){
      startTwinAct(c, acts[Math.floor(Math.random()*acts.length)]);
      if(!nonstop) st.timer = Math.max(st.timer, st.act.dur + 0.2);
    }
  } else if(!st.moving && st.timer <= 0){
    // 바위에 둘러싸여 길이 없는 바닥 물고기는 위로 넘어간다
    c.state.over = c.bottom && c.rest === undefined && (st.stuck || 0) >= 3;
    // 나무나 집 사이에 끼어 길이 없는 땅 위의 종은 잠깐 구역 밖으로 돌아 나온다
    st.detour = twinLayer(c) === 'ground' && twinEnv.habitat === 'land' && (st.stuck || 0) >= 3;
    if(pickTwinTarget(c)){
      st.stuck = 0;
      st.moving = true;
      st.timer = 14;
      st.run = Math.random() < 0.12 + st.vigor*0.25 ? 2.1 : 1;
    } else { st.over = false; st.stuck = (st.stuck || 0) + 1; st.timer = 0.4; }
  }
  st.pace = (st.pace || 1) + ((st.moving ? st.run || 1 : 1) - (st.pace || 1))*twinEase(3, dt);
  st.stride += ((st.moving || nonstop ? 1 : 0) - st.stride) * twinEase(6, dt);
  let turn = 0;
  if(st.moving){
    // 머리는 +X 방향이므로 y축 회전 θ의 진행 방향은 (cosθ, -sinθ)
    const diff = twinAngleDiff(Math.atan2(-dz, dx), st.yaw);
    turn = diff * twinEase(3.2, dt);
    st.yaw += turn;
    const v = m.speed * energy * st.pace * Math.max(nonstop ? 0.25 : 0.05, Math.cos(diff)) * st.stride;
    st.ox += Math.cos(st.yaw)*v*dt;
    st.oz -= Math.sin(st.yaw)*v*dt;
  }
  st.bank = (st.bank || 0) + ((dt ? turn/dt : 0) - (st.bank || 0))*twinEase(4, dt);
  separateTwinCreature(c, dt);
  st.gait += m.gait * energy * st.pace * dt;
}

// 숨쉬기와 쉬는 동안의 행동. poseCreature가 잡은 기본 자세 위에 더한다.
function poseTwinLife(c, t){
  const st = c.state, j = c.joints, root = c.root, type = c.motion.type;
  const water = type === 'fish' || type === 'swim' || type === 'paddle';
  // 숨: 작은 몸일수록, 뛰고 난 뒤일수록 빠르다. 들숨은 짧고 날숨은 길다.
  st.breath = (st.breath || c.phase) + (c.dt || 0)*(2.2 + c.breathRate + ((st.pace || 1)-1)*3);
  const b = Math.pow(0.5 + 0.5*Math.sin(st.breath), 1.5)*(water ? 0.012 : c.rest !== undefined ? 0 : 0.045);
  root.scale.y += b;
  root.scale.z = 1 + b*1.2;
  if(!water && j.head && (type === 'walk' || type === 'hop')) j.head.rotation.y += (st.gaze = (st.gaze || 0) + (st.look*0.45*(1-st.stride) - (st.gaze || 0))*twinEase(6, c.dt || 0));
  if(type === 'fly') root.rotation.x = -Math.max(-0.6, Math.min(0.6, (st.bank || 0)*0.45)); // 도는 쪽으로 몸을 기울인다

  st.lift = 0;
  if(!st.act) return;
  const p = st.act.t/st.act.dur, bell = Math.sin(p*Math.PI), hold = THREE.MathUtils.smoothstep(p,0,0.22)*(1 - THREE.MathUtils.smoothstep(p,0.78,1));
  // 엉덩이 관절을 축으로 몸을 들거나 숙인다. 뒷다리는 땅을 딛고 선다.
  const tilt = a=>{
    const h = j.legs[2] ? j.legs[2].userData.pivot : { x:-0.07, y:0.06 };
    root.position.x = h.x - (h.x*Math.cos(a) - h.y*Math.sin(a));
    root.position.y += h.y - (h.x*Math.sin(a) + h.y*Math.cos(a));
    root.rotation.z = a;
    [2,3].forEach(i=>{ if(j.legs[i]) j.legs[i].rotation.z = -a; });
  };
  switch(st.act.type){
    case 'stand':
      tilt(hold*1.05);
      [0,1].forEach(i=>{ if(j.legs[i]) j.legs[i].rotation.z = -hold*(0.75 + 0.12*Math.sin(t*4 + i)); });
      if(j.head){ j.head.rotation.z = -hold*0.8; j.head.rotation.y = Math.sin(t*1.7)*0.6*hold; }
      break;
    case 'stretch':
      tilt(-hold*0.24);
      [0,1].forEach(i=>{ if(j.legs[i]) j.legs[i].rotation.z = hold*0.75; });
      if(j.head) j.head.rotation.z = hold*0.4;
      if(j.tail) j.tail.rotation.z = -hold*0.7;
      break;
    case 'shake':
      root.rotation.x = Math.sin(t*36)*0.16*bell;
      if(j.head) j.head.rotation.x = Math.sin(t*36 + 1)*0.3*bell;
      break;
    case 'hop':
      root.position.y += bell*0.24;
      root.rotation.z = Math.cos(p*Math.PI)*0.35*bell;
      j.legs.forEach((l,i)=>{ l.rotation.z = (i < 2 ? 0.7 : -0.7)*bell; });
      break;
    case 'dance': {
      const k = Math.abs(Math.sin(p*Math.PI*3));
      root.position.y += k*0.2*hold;
      if(j.neck) j.neck.rotation.z = Math.sin(p*Math.PI*6)*0.4*hold;
      if(j.head) j.head.rotation.z = -Math.sin(p*Math.PI*6)*0.3*hold;
      j.legs.forEach((l,i)=>{ l.rotation.z = (i ? 1 : -1)*k*0.35*hold; });
      break;
    }
    case 'croak': {
      const k = Math.max(0, Math.sin(t*9))*hold;
      root.scale.y += k*0.16; root.scale.z += k*0.14;
      break;
    }
    case 'pushup': root.rotation.z = Math.abs(Math.sin(p*Math.PI*4))*0.28*hold; break;
    case 'roll': root.rotation.x = THREE.MathUtils.smoothstep(p,0.1,0.9)*Math.PI*2; break;
    case 'leap': case 'surface':
      st.lift = bell; // 높이는 animateTwinFrame이 수면 기준으로 정한다
      root.rotation.z = Math.cos(p*Math.PI)*(st.act.type === 'leap' ? 0.95 : 0.45);
      break;
  }
}

// ---- 물결 고리 ----
function spawnTwinRipple(x, z, size){
  if(!twin.ripples){
    twin.ripples = Array.from({ length:8 }, ()=>{
      const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 32), new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0, depthWrite:false }));
      m.rotation.x = -Math.PI/2; m.visible = false; m.userData = { t:9, size:1 };
      twin.scene.add(m);
      return m;
    });
  }
  const r = twin.ripples.reduce((a,b)=>b.userData.t > a.userData.t ? b : a);
  r.position.set(x, 0, z); r.userData.t = 0; r.userData.size = size;
}
function animateTwinRipples(dt){
  // 연못과 하천에서는 물고기가 가끔 수면을 건드린다
  twin.rippleTimer = (twin.rippleTimer === undefined ? 1 : twin.rippleTimer) - dt;
  if(twin.rippleTimer <= 0){
    twin.rippleTimer = 0.8 + Math.random()*1.8;
    const a = Math.random()*Math.PI*2, d = Math.sqrt(Math.random());
    if(twinEnv.habitat === 'land' && twinEnv.pond > 1) spawnTwinRipple(Math.cos(a)*d*(twinEnv.pond-0.6), Math.sin(a)*d*(twinEnv.pond-0.6), 0.45);
    if(twinEnv.habitat === 'fresh') spawnTwinRipple(Math.cos(a)*d*7, Math.sin(a)*d*4.4, 0.6);
  }
  (twin.ripples || []).forEach(r=>{
    const u = r.userData; u.t += dt;
    const p = u.t/1.5;
    r.visible = p < 1;
    if(!r.visible) return;
    r.position.y = twinEnv.waterY + 0.03;
    r.scale.setScalar(u.size*(0.15 + p*0.85));
    r.material.opacity = 0.5*(1-p);
  });
}

// ---- 누른 생물을 따라가는 카메라 ----
function followTwin(id){
  const c = id && twin.creatures[id];
  twin.follow = c && c.group.visible ? id : null;
  twin.settle = 0;
  if(twin.follow && !twinReducedMotion.matches){
    // 부르면 반응한다
    const acts = TWIN_ACTS[id] || [];
    if(acts.length && !c.state.act){ startTwinAct(c, acts[0]); if(c.motion.type !== 'swim'){ c.state.moving = false; c.state.timer = c.state.act.dur + 0.3; } }
  }
}
const twinCamPos = typeof THREE === 'undefined' ? null : new THREE.Vector3();
const twinCamLook = typeof THREE === 'undefined' ? null : new THREE.Vector3();
function updateTwinCamera(dt, snap){
  const c = twin.follow && twin.creatures[twin.follow];
  if(twin.follow && !(c && c.group.visible)) twin.follow = null;
  const narrow = twin.camera.aspect < 1.3 ? 1.1 : 1;
  if(twin.follow){
    const p = c.group.position, s = c.group.scale.x, a = twin.angle*1.6, d = 2.7*s*narrow;
    twinCamLook.set(p.x, p.y + 0.22*s, p.z);
    twinCamPos.set(p.x + Math.sin(a)*d, 0, p.z + Math.cos(a)*d);
    const floor = twinEnv.habitat === 'land' ? twinGroundHeight(twinCamPos.x, twinCamPos.z) + 0.5 : twinEnv.waterY + 0.7; // 땅속·물속으로 들어가지 않게
    twinCamPos.y = Math.max(p.y + 1.15*s, floor);
    // 언덕이나 바위 비탈이 카메라와 생물 사이를 가리면 카메라를 올린다
    if(twinEnv.habitat === 'land') [0.35,0.55,0.75].forEach(f=>{
      const h = twinGroundHeight(p.x + (twinCamPos.x-p.x)*f, p.z + (twinCamPos.z-p.z)*f) + 0.2;
      twinCamPos.y = Math.max(twinCamPos.y, twinCamLook.y + (h - twinCamLook.y)/f);
    });
  } else {
    twinCamPos.set(Math.sin(twin.angle)*12.4*narrow, 6.8*narrow, Math.cos(twin.angle)*12.4*narrow);
    twinCamLook.set(0, 0.7, 0);
  }
  if(!twin.look || snap){ twin.look = twinCamLook.clone(); twin.camera.position.copy(twinCamPos); }
  // 멀리서 다가갈 때는 부드럽게, 전체 보기에서는 궤도에 붙어 돈다
  const k = twinEase(2.6, dt);
  twin.camera.position.lerp(twinCamPos, k);
  twin.look.lerp(twinCamLook, k);
  twin.camera.lookAt(twin.look);
  const shift = twin.follow && twin.wide ? 0.13 : 0, w = twin.renderer.domElement.clientWidth, h = twin.renderer.domElement.clientHeight;
  twin.shift = snap ? shift : (twin.shift || 0) + (shift - (twin.shift || 0))*k;
  if(twin.shift > 0.001) twin.camera.setViewOffset(w, h, -twin.shift*w, 0, w, h);
  else if(twin.camera.view && twin.camera.view.enabled) twin.camera.clearViewOffset();
}

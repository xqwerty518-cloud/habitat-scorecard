// ---- 디지털 트윈 (three.js) ----
let twin = null; // { renderer, scene, camera, scenery, creatures, groundMesh, waterMesh, waterWall, target, angle, clock }
let twinRafId = null;
const TWIN_TREE_POOL = 34;

function twinLerpHex(hexA, hexB, t){
  const a = new THREE.Color(hexA), b = new THREE.Color(hexB);
  return a.lerp(b, Math.max(0, Math.min(1, t))).getHex();
}
// 결정론적 의사난수(위치가 매 프레임 흔들리지 않도록 고정 시드 사용)
function twinSeeded(i){
  const x = Math.sin(i*12.9898)*43758.5453;
  return x - Math.floor(x);
}

// ---- 종별 동작 ----
// type: walk(걷기) wade(물가를 걷다 부리로 먹이 찾기) hop(깡충깡충) crawl(기기) perch(앉아서 고개만 돌리기)
//       fly(날기) swim(꼬리로 헤엄) paddle(앞지느러미로 헤엄)
//       shell(제자리에서 껍데기만 여닫기) glide(미끄러지듯 기기) scuttle(옆으로 걷기)
// speed: 이동 속도, gait: 걸음·날갯짓·꼬리짓 빠르기, range: 자기 자리에서 벗어나는 최대 거리
// 속도와 활발함은 적합도 점수를 보여주는 연출이며 실제 행동 측정값이 아니다.
const TWIN_MOTION = {
  otter:      { type:'walk',   speed:0.34, gait:11,  range:0.65 },
  goral:      { type:'walk',   speed:0.26, gait:7,   range:0.6 },
  bear:       { type:'walk',   speed:0.20, gait:5,   range:0.55 },
  cat:        { type:'walk',   speed:0.30, gait:8.5, range:0.6 },
  marten:     { type:'walk',   speed:0.40, gait:12,  range:0.7 },
  fox:        { type:'walk',   speed:0.36, gait:10,  range:0.7 },
  crane:      { type:'wade',   speed:0.16, gait:4,   range:0.5 },
  stork:      { type:'wade',   speed:0.16, gait:4,   range:0.5 },
  spoonbill:  { type:'wade',   speed:0.18, gait:4.5, range:0.5, sweep:true },
  squirrel:   { type:'hop',    speed:0.36, gait:8,   range:0.6 },
  pondturtle: { type:'crawl',  speed:0.07, gait:4,   range:0.4 },
  owl:        { type:'perch',  speed:0,    gait:0,   range:0 },
  falcon:     { type:'fly',    speed:0.55, gait:13,  range:0.8, hover:1.75 },
  muskdeer:   { type:'walk',   speed:0.30, gait:9,   range:0.65 },
  ratsnake:   { type:'slither',speed:0.16, gait:5,   range:0.5 },
  racerunner: { type:'crawl',  speed:0.34, gait:15,  range:0.65 },
  woodpecker: { type:'peck',   speed:0,    gait:0,   range:0 },
  pitta:      { type:'hop',    speed:0.24, gait:9,   range:0.55 },
  flycatcher: { type:'fly',    speed:0.42, gait:18,  range:0.7, hover:1.65 }, // 나무 위로 난다
  narrowmouth:{ type:'hop',    speed:0.12, gait:5,   range:0.45 },
  goldfrog:   { type:'hop',    speed:0.18, gait:6,   range:0.5 },
  lamprotula: { type:'shell',  speed:0,    gait:0,   range:0 },
  clithon:    { type:'glide',  speed:0.035,gait:3,   range:0.3 },
  fiddlercrab:{ type:'scuttle',speed:0.26, gait:13,  range:0.5 },
  porpoise:   { type:'swim',   speed:0.55, gait:5.5, range:1.6 },
  dolphin:    { type:'swim',   speed:0.75, gait:6.5, range:1.8 },
  seal:       { type:'swim',   speed:0.45, gait:5,   range:1.4, lateral:true },
  turtle:     { type:'paddle', speed:0.26, gait:2.6, range:1.3 }
};
const TWIN_MOTION_LAND = { type:'walk', speed:0.25, gait:7, range:0.55 };
const TWIN_MOTION_MARINE = { type:'swim', speed:0.45, gait:5, range:1.3 };
const TWIN_MOTION_FRESH = { type:'fish', speed:0.34, gait:7, range:0.75 };
// 움직임을 멈출지. 화면의 버튼으로 고른 값이 있으면 그것을, 없으면 기기의 '동작 줄이기' 설정을 따른다.
const twinReducedMotion = {
  query: window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches:false },
  override: (()=>{ try { const v = localStorage.getItem('twin-motion'); return v === 'on' ? false : v === 'off' ? true : null; } catch(e){ return null; } })(),
  get matches(){ return this.override === null ? this.query.matches : this.override; },
  set(moving){
    this.override = !moving;
    try { localStorage.setItem('twin-motion', moving ? 'on' : 'off'); } catch(e){ /* 저장이 막혀도 이번 화면에서는 동작한다 */ }
  }
};
if(twinReducedMotion.query.addEventListener) twinReducedMotion.query.addEventListener('change', ()=>renderTwinMotionBar());

// 프레임 속도와 상관없이 같은 빠르기로 목표값에 다가가는 비율
function twinEase(rate, dt){ return 1 - Math.exp(-rate*dt); }
function twinAngleDiff(a, b){ return Math.atan2(Math.sin(a-b), Math.cos(a-b)); }

// 현재 상태를 관절 각도로 옮긴다. z축 회전 +는 머리를 들고 꼬리를 내리는 방향.
function poseCreature(c, t, dt){
  const st = c.state, j = c.joints, m = c.motion, root = c.root;
  const slump = 1 - st.vigor;               // 적합도가 낮을수록 웅크린다
  const amp = 0.55 + st.vigor*0.45;         // 동작 크기
  const w = st.stride, g = st.gait;
  const idle = Math.sin(t*1.6 + c.phase);
  let feed = (!st.moving && st.vigor > 0.15) ? 1 : 0;
  st.feed += (feed - st.feed) * twinEase(3, dt);
  feed = st.feed;

  root.position.set(0,0,0);
  root.rotation.set(0,0,0);
  if(j.head) j.head.rotation.x = 0;
  root.scale.y = 1 - slump*0.1 + idle*0.012;

  const swing = (size)=> j.legs.forEach((leg,i)=>{
    const phase = (i===0 || i===3) ? 0 : Math.PI;
    leg.rotation.z = Math.sin(g + phase) * size * amp * w;
  });

  switch(m.type){
    case 'walk':
      swing(0.6);
      root.position.y = Math.abs(Math.sin(g))*0.014*w;
      if(j.head){
        j.head.rotation.z = -slump*0.55 - feed*(0.35 + 0.12*Math.sin(t*5 + c.phase)) + Math.sin(g*2)*0.05*w;
        j.head.rotation.y = idle*0.2*(1-w);
      }
      if(j.tail){
        j.tail.rotation.y = Math.sin(t*2.4 + c.phase)*0.35*amp;
        j.tail.rotation.z = slump*0.6;
      }
      break;
    case 'wade': {
      swing(0.42);
      const peck = m.sweep ? 0 : Math.max(0, Math.sin(t*3 + c.phase))*0.18;
      if(j.neck){
        j.neck.rotation.z = -slump*0.45*(1-feed) - feed*(1.85 + peck) + Math.sin(g*2)*0.05*w;
        j.neck.rotation.y = m.sweep ? Math.sin(t*3.2 + c.phase)*0.55*feed : 0; // 저어새: 부리를 좌우로 저음
      }
      if(j.head) j.head.rotation.z = slump*0.25*(1-feed) + feed*0.75;
      break;
    }
    case 'hop': {
      const air = Math.max(0, Math.sin(g))*w;
      root.position.y = air*0.16*amp;
      root.rotation.z = Math.cos(g)*0.25*w*(air > 0 ? 1 : 0.2);
      if(j.wingR) j.wingR.rotation.x = 0.7 - air*0.75;
      if(j.wingL) j.wingL.rotation.x = -0.7 + air*0.75;
      if(j.tail) j.tail.rotation.z = slump*0.4 - (1-w)*0.5*st.vigor + Math.sin(t*4 + c.phase)*0.12;
      if(j.head) j.head.rotation.y = Math.sin(t*2.2 + c.phase)*0.45*(1-w);
      break;
    }
    case 'crawl':
      swing(0.5);
      root.rotation.x = Math.sin(g)*0.05*w;
      if(j.head){
        j.head.position.x = j.head.userData.pivot.x - slump*0.07; // 적합도가 낮으면 머리를 등딱지로 움츠림
        j.head.rotation.y = idle*0.35*(1-w);
      }
      if(j.tail) j.tail.rotation.y = Math.sin(g*0.5)*0.3*w;
      break;
    case 'shell': {
      const open = (0.03 + 0.05*st.vigor)*(0.7 + 0.3*Math.sin(t*0.5 + c.phase));
      root.scale.y = 1;
      if(j.valveR) j.valveR.rotation.x = -open;
      if(j.valveL) j.valveL.rotation.x = open;
      break;
    }
    case 'glide':
      root.scale.y = 1;
      if(j.head){
        j.head.rotation.y = idle*0.3;
        j.head.position.x = j.head.userData.pivot.x + Math.sin(g)*0.006*w - slump*0.03; // 적합도가 낮으면 머리를 움츠린다
      }
      break;
    case 'scuttle':
      root.scale.y = 1;
      root.position.y = Math.abs(Math.sin(g))*0.008*w;
      j.legs.forEach((leg,i)=>{ leg.rotation.z = Math.sin(g + (i%2)*Math.PI)*0.22*amp*w; });
      if(j.claw) j.claw.rotation.x = -feed*Math.pow(0.5 + 0.5*Math.sin(t*3 + c.phase), 2)*0.9*amp; // 쉬는 동안 큰 집게를 들어 흔든다
      break;
    case 'perch':
      if(j.head){
        j.head.rotation.y += (st.look - j.head.rotation.y) * twinEase(7, dt);
        j.head.position.y = j.head.userData.pivot.y - slump*0.05;
      }
      break;
    case 'fly': {
      // 몇 번 날갯짓한 뒤 잠깐 활공. 점수가 낮으면 활공이 길어진다.
      const flapT = THREE.MathUtils.smoothstep(Math.sin(t*0.9 + c.phase) + st.vigor*0.6, -0.3, 0.3);
      const flap = Math.sin(g)*0.75*amp*flapT + 0.12;
      root.rotation.z = Math.sin(g*0.5)*0.05;
      if(j.wingR) j.wingR.rotation.x = -flap;
      if(j.wingL) j.wingL.rotation.x = flap;
      if(j.tail) j.tail.rotation.y = Math.sin(t*3 + c.phase)*0.18;
      root.position.y = 0.15 - Math.sin(g)*0.02*flapT;
      break;
    }
    case 'swim': {
      const beat = Math.sin(g)*0.45*amp;
      if(j.tail) j.tail.rotation[m.lateral ? 'y' : 'z'] = beat;
      if(m.lateral) root.rotation.y = Math.sin(g + 1.2)*0.07*amp;
      else root.rotation.z = Math.sin(g + 1.2)*0.09*amp;
      root.position.y = Math.sin(g*0.35)*0.06*amp;
      if(j.head) j.head.rotation.y = m.lateral ? -root.rotation.y*1.5 : 0;
      break;
    }
    case 'fish': {
      const beat = amp*(0.4 + w*0.6);
      waveBody(j.wave, g, beat);
      root.rotation.y = Math.sin(g + 1.4)*0.05*amp;
      if(j.wingR) j.wingR.rotation.x = Math.sin(t*4 + c.phase)*0.3;
      if(j.wingL) j.wingL.rotation.x = -Math.sin(t*4 + c.phase)*0.3;
      break;
    }
    case 'slither':
      waveBody(j.wave, g, 0.45 + w*0.55);
      root.rotation.y = idle*0.03;
      break;
    case 'peck': {
      // 빠르게 몇 번 쪼고 쉰다. 적합도가 높을수록 자주 쫀다.
      const burst = THREE.MathUtils.smoothstep(Math.sin(t*1.1 + c.phase) + st.vigor*0.5, 0.2, 0.5);
      j.head.rotation.z = 0.28 - burst*Math.max(0, Math.sin(t*22))*0.3 - slump*0.2;
      j.head.rotation.y = (1-burst)*idle*0.35;
      break;
    }
    case 'paddle':
      j.legs.forEach((leg,i)=>{
        const side = i%2===0 ? 1 : -1;
        leg.rotation.x = side * Math.sin(g + (i<2 ? 0 : 1))*(i<2 ? 0.7 : 0.25)*amp;
      });
      root.position.y = Math.sin(g - 1)*0.03*amp;
      root.rotation.z = Math.cos(g - 1)*0.06*amp;
      if(j.head) j.head.rotation.z = -slump*0.3;
      break;
  }
}

// 보고 있는 서식지의 생물만 만든다. 전부 한꺼번에 만들면 트윈을 열 때 화면이 멈춘다.
function ensureCreatures(habitat){
  HABITATS[habitat].species.forEach(sp=>{
    if(twin.creatures[sp.id]) return;
    const c = buildCreature(sp.id);
    c.id = sp.id;
    c.breathRate = Math.random()*1.4;
    c.level = (TWIN_LEVELS[(TWIN_PLACES[sp.id] || {}).at] || 0.5) + (Math.random()-0.5)*0.12; // 물층. 바닥 종은 쓰지 않는다
    c.motion = TWIN_MOTION[sp.id] || { land:TWIN_MOTION_LAND, fresh:TWIN_MOTION_FRESH, marine:TWIN_MOTION_MARINE }[sp.habitat];
    c.group.rotation.order = 'YZX'; // 방향(y)을 먼저, 경사(z)를 나중에
    // ox,oz: 자기 자리에서 벗어난 거리 / vigor: 활발함 0~1 (적합도에서 계산)
    c.state = { ox:0, oz:0, tx:0, tz:0, yaw:c.phase, moving:false, timer:Math.random()*1.5, stride:0, gait:c.phase, feed:0, look:0, vigor:0.5, targetVigor:0.5, placed:false };
    c.group.visible = false;
    c.halo.visible = false;
    c.group.userData = { targetScale:1, baseX:0, baseZ:0 };
    c.bodies.forEach(m=>{ m.userData.speciesId = sp.id; m.castShadow = true; });
    twin.scene.add(c.group, c.halo);
    twin.creatures[sp.id] = c;
  });
}

function initTwin(){
  if(twin || typeof THREE === 'undefined') return;
  const canvas = document.getElementById('twin-canvas');
  const holder = document.getElementById('twin-canvas-holder') || canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // animateTwinFrame에서 갱신
  renderer.shadowMap.needsUpdate = true;
  if(THREE.PCFSoftShadowMap) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // 색을 화면에 적힌 hex 그대로 낸다. sRGB 출력+톤매핑을 켜면 hex가 선형값으로 해석되어 색이 바랜다.
  renderer.outputEncoding = THREE.LinearEncoding;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 5.5, 10);

  // 색과 세기는 applyTwinLight에서 정한다 (따뜻한 햇빛, 푸른 그늘)
  const ambient = new THREE.AmbientLight(), hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
  sun.position.set(6, 10, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.camera.left = -13; sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 13; sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0015;
  scene.add(ambient, hemi, sun);

  // 지형은 원판 격자. 반지름·각도 방향으로 나뉘어 있어 연못과 가장자리가 매끈하다.
  const groundGeo = new THREE.RingGeometry(0.001, TWIN_RADIUS, 120, 48);
  groundGeo.rotateX(-Math.PI/2);
  // 풀밭·모래의 얼룩을 꼭짓점 색으로 넣는다 (바탕색에 곱해진다)
  const gp = groundGeo.attributes.position, tint = [];
  for(let i=0;i<gp.count;i++){
    const x = gp.getX(i), z = gp.getZ(i);
    const k = 0.93 + (Math.sin(x*1.7 + Math.sin(z*1.3)*1.4) + Math.sin(z*2.3 + x*0.6))*0.035 + Math.sin(x*4.1 + Math.sin(z*3.3)*1.7)*Math.sin(z*4.7 + Math.sin(x*2.9)*1.5)*0.045;
    tint.push(k, k, k*0.97);
  }
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  const groundMat = new THREE.MeshStandardMaterial({ color:0x5F7A5A, roughness:0.95, vertexColors:true });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
  // 지형 단면(가장자리 흙). 윗변은 updateTwinTerrain에서 땅 높이에 맞춘다.
  const skirtGeo = new THREE.CylinderGeometry(TWIN_RADIUS, TWIN_RADIUS, 1, 120, 1, true);
  const skirt = new THREE.Mesh(skirtGeo, new THREE.MeshStandardMaterial({ color:0x8A7454, roughness:1, side:THREE.DoubleSide }));
  scene.add(skirt);

  const waterMesh = buildTwinWater();
  const waterWall = new THREE.Mesh(new THREE.CylinderGeometry(TWIN_RADIUS-0.02, TWIN_RADIUS-0.02, 1, 84, 1, true), new THREE.MeshBasicMaterial({ color:0x5C88A0, transparent:true, depthWrite:false }));
  const sky = buildTwinSky(), clouds = buildTwinClouds(), blobs = buildTwinBlobs();
  scene.add(waterMesh, waterWall, sky, clouds, blobs);

  const scenery = buildTwinScenery(scene);

  const creatures = {}; // ensureCreatures가 서식지를 처음 열 때 채운다

  twin = { renderer, scene, camera, ambient, hemi, sun, groundMesh, skirt, waterMesh, waterWall, sky, clouds, blobs, scenery, creatures, target:null, snap:true, angle:0, clock:0, last:0 };
  scene.fog = new THREE.FogExp2(0x8FB6D9, 0.01);
  applyTwinLight();
  setTwinQuality(initialTwinQuality(renderer));
  resizeTwin();
  document.getElementById('twin-loading').style.display = 'none';
  canvas.addEventListener('click', onTwinCanvasClick);
}

function resizeTwin(){
  if(!twin) return;
  const holder = document.getElementById('twin-canvas').parentElement;
  twin.settle = 0;
  const w = holder.clientWidth, h = holder.clientHeight;
  if(w===0||h===0) return;
  twin.renderer.setSize(w, h, false);
  twin.camera.aspect = w/h;
  twin.camera.updateProjectionMatrix();
  // 장면이 좁으면 카드를 아래로 내리고, 넓으면 고른 동물을 카드 오른쪽으로 비켜 보여준다
  twin.wide = w >= 760;
  holder.parentElement.classList.toggle('narrow', !twin.wide);
}

// ---- 개체 클릭 식별 ----
function onTwinCanvasClick(e){
  if(!twin) return;
  const canvas = e.target;
  const rect = canvas.getBoundingClientRect();
  if(rect.width===0 || rect.height===0) return;
  const mouse = new THREE.Vector2(
    ((e.clientX-rect.left)/rect.width)*2 - 1,
    -((e.clientY-rect.top)/rect.height)*2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(mouse, twin.camera);
  const meshes = [];
  Object.values(twin.creatures).forEach(c=>{
    if(c.group.visible) meshes.push(...c.bodies);
  });
  const hits = raycaster.intersectObjects(meshes, false);
  let id = hits.length ? hits[0].object.userData.speciesId : null;
  if(!id){
    // 손가락으로는 작은 생물을 정확히 누르기 어려워서 가까운 생물을 잡아 준다
    let best = 26;
    Object.values(twin.creatures).forEach(c=>{
      if(!c.group.visible) return;
      const v = c.group.position.clone().project(twin.camera);
      const d = Math.hypot((v.x-mouse.x)*rect.width/2, (v.y-mouse.y)*rect.height/2);
      if(v.z < 1 && d < best){ best = d; id = c.id; }
    });
  }
  if(id) focusTwinSpecies(id); else hideTwinInfo();
}

// 카드를 열고 카메라가 그 생물을 따라간다
function focusTwinSpecies(id){
  if(!twin || !twin.creatures[id]) return;
  showTwinInfo(id);
  followTwin(id);
}
function showTwinInfo(id){
  const sp = ALL_SPECIES.find(s=>s.id===id);
  if(!sp) return;
  // 점수·신뢰도·개선 문구는 계산기 카드와 같은 함수에서 가져온다
  const inputs = readInputs();
  const r = scoreSpecies(sp, inputs), v = verdict(r.total), conf = confidence(sp), lack = noBasis(sp);
  const rec = lack ? '' : recommend(sp, inputs, r.perFactor, r.total, r.limitedBy);
  document.getElementById('twin-info-badge').innerHTML = portraitHtml(sp, 'portrait-small');
  document.getElementById('twin-info-name').textContent = sp.name;
  document.getElementById('twin-info-latin').textContent = sp.latin;
  document.getElementById('twin-info-status').textContent = sp.status || '';
  document.getElementById('twin-info-num').textContent = lack ? '' : r.total;
  document.getElementById('twin-info-num').style.color = toneOf(sp, r.total);
  document.getElementById('twin-info-verdict').textContent = lack ? LACK_TEXT : v.text;
  document.getElementById('twin-info-conf').textContent = `신뢰도 ${conf.level}${lack ? ` · ${LACK_TEXT}` : ''} · 근거 ${conf.backed}/${conf.used}`;
  const whyEl = document.getElementById('twin-info-reason');
  whyEl.textContent = refReason(sp);
  whyEl.hidden = !whyEl.textContent;
  const recEl = document.getElementById('twin-info-rec');
  recEl.textContent = rec || '';
  recEl.hidden = !rec;
  document.getElementById('twin-info').dataset.id = id;
  document.getElementById('twin-info').style.display = 'flex';
}
function hideTwinInfo(){
  const el = document.getElementById('twin-info');
  if(el){
    // 카드 안에 있던 초점은 목록의 그 종으로 돌려보낸다
    const back = el.contains(document.activeElement) && document.querySelector(`.twin-legend-item[data-id="${el.dataset.id}"]`);
    el.style.display = 'none';
    el.dataset.id = '';
    if(back) back.focus({ preventScroll:true });
  }
  if(twin){ twin.follow = null; twin.settle = 0; }
}
window.addEventListener('resize', ()=>{ if(currentMode==='twin') resizeTwin(); });

// 땅·물의 모양을 현재 twinEnv에 맞춘다
function updateTwinTerrain(){
  const pos = twin.groundMesh.geometry.attributes.position;
  for(let i=0;i<pos.count;i++) pos.setY(i, twinGroundHeight(pos.getX(i), pos.getZ(i)));
  pos.needsUpdate = true;
  twin.groundMesh.geometry.computeVertexNormals();
  const sk = twin.skirt.geometry.attributes.position;
  for(let i=0;i<sk.count;i++) sk.setY(i, i < sk.count/2 ? twinGroundHeight(sk.getX(i), sk.getZ(i)) : -0.9);
  sk.needsUpdate = true;
  if(twinEnv.habitat === 'land'){
    const cg = twin.scenery.crag.geometry, cp = cg.attributes.position;
    for(let i=0;i<cp.count;i++) cp.setY(i, twinGroundHeight(cp.getX(i), cp.getZ(i)) + 0.04);
    cp.needsUpdate = true;
    cg.computeVertexNormals();
  }

  const e = twinEnv, land = e.habitat === 'land';
  twin.waterMesh.visible = land ? e.pond > 0.15 : true;
  twin.waterMesh.scale.setScalar(land ? Math.max(0.01, e.pond) : TWIN_RADIUS - 0.02);
  twin.waterWall.visible = !land;
  twin.waterWall.scale.y = Math.max(0.01, e.waterY + 0.3);
  twin.waterWall.position.y = (e.waterY - 0.3)/2;
}

// 현재 환경을 목표로 조금씩 옮긴다. 지형이 바뀌었으면 true.
function stepTwinEnv(dt){
  const T = twin.target, snap = twin.snap || twinReducedMotion.matches;
  const k = snap ? 1 : twinEase(4.5, dt);
  let moved = twin.snap;
  twinEnv.habitat = T.habitat;
  TWIN_ENV_NUM.forEach(n=>{
    const d = T.num[n] - twinEnv[n];
    if(d === 0) return;
    twinEnv[n] = Math.abs(d) < 0.002 ? T.num[n] : twinEnv[n] + d*k;
    moved = true;
  });
  const su = twin.sky.material.uniforms, wu = twin.waterMesh.material.uniforms;
  su.uTop.value.lerp(T.sky, k);
  su.uHorizon.value.lerp(T.fogColor, k); // 안개는 지평선과 같은 색
  twin.scene.fog.color.copy(su.uHorizon.value);
  twin.clouds.material.color.lerp(T.cloud, k);
  twin.skirt.material.color.lerp(T.skirt, k);
  twin.scene.fog.density = twinEnv.fog;
  twin.groundMesh.material.color.lerp(T.ground, k);
  wu.uDeep.value.lerp(T.water, k);
  wu.uShallow.value.lerp(T.shallow, k);
  wu.uFoam.value.lerp(T.foam, k);
  wu.uOpacity.value = twinEnv.waterOpacity;
  twin.waterWall.material.color.copy(wu.uDeep.value);
  twin.waterWall.material.opacity = twinEnv.waterOpacity*0.3; // 앞쪽 물벽이 장면 전체를 덮으므로 옅게
  twin.scenery.trees.forEach(g=>g.userData.canopy.forEach(m=>m.material.color.lerp(g.userData.color || T.ground, k)));
  if(moved) updateTwinTerrain();
  return moved;
}

function updateTwin(inputs){
  if(!twin) return;
  twin.settle = 0;
  ensureCreatures(currentHabitat);
  if(twin.target && twin.target.habitat !== currentHabitat) twin.snap = true; // 서식지를 바꾸면 바로 전환
  const col = hex=>new THREE.Color(hex);
  const T = { habitat:currentHabitat, num:{ elev:0, pond:0, waterY:0, waterOpacity:0.8, fog:0.006, flow:0, bed:0, plant:0, cover:0, rays:0 } };
  if(currentHabitat === 'land'){
    const t = (inputs.temp+10)/45;
    T.sky = col(twinDusk(twinLerp3(0x74ACE4, 0x4FA3E6, 0x69AEDC, t), 0x1E2A52, 0.86));
    T.fogColor = col(twinDusk(twinLerp3(0xDCEAF2, 0xF1EEDC, 0xFBDDB0, t), 0x6B5F7E, 0.8));
    T.num.fog = 0.002 + Math.pow(inputs.hum/100, 2)*0.018;
    T.num.elev = (inputs.elev/10)*1.75;
    T.num.pond = inputs.water > 0 ? 0.5 + (inputs.water/10)*(TWIN_POND_MAX-0.5) : 0;
    T.num.waterY = -0.06;
    T.num.cover = inputs.veg/10;
    let g = twinLerpHex(0xCDB56E, 0x488A42, inputs.veg/10);
    T.ground = col(twinLerpHex(g, 0x8B8672, (inputs.elev/10)*0.5));
    T.water = col(0x2585C4);
    T.shallow = col(0x7FDBD6);
    const base = twinLerpHex(0x7DAE4C, 0x2F6636, inputs.veg/10);
    twin.scenery.trees.forEach(o=>{ o.userData.color = col(twinLerpHex(base, o.userData.hueJitter > 0 ? 0xA8B86A : 0x24402A, Math.abs(o.userData.hueJitter)*0.7)); o.userData.size = (0.8 + (inputs.veg/10)*0.45)*o.userData.build; });
  } else if(currentHabitat === 'fresh'){
    T.sky = col(twinDusk(twinLerp3(0x6CACE2, 0x57ACE2, 0x72B8D2, inputs.fwtemp/30), 0x1E2C52, 0.86));
    T.fogColor = col(twinDusk(twinLerp3(0xDCECF0, 0xE9F0E0, 0xF6E3B8, inputs.fwtemp/30), 0x625F80, 0.8));
    T.num.waterY = 0.85 + (inputs.fdepth/200)*1.35;
    T.num.waterOpacity = 0.26 + (inputs.fdepth/200)*0.2;
    T.num.flow = inputs.flow/150; T.num.bed = inputs.bed/10; T.num.plant = inputs.plant/10; T.num.cover = 1;
    T.ground = col(inputs.bed < 2 ? twinLerpHex(0x6E5C44, 0xCDB98A, inputs.bed/2) : twinLerpHex(0xDEC68C, 0xB4AA8C, (inputs.bed-2)/8));
    T.water = col(twinLerpHex(0x10A0CC, 0x2FA88C, inputs.plant/10));
    T.shallow = col(twinLerpHex(0x9ADAD8, 0xA8D8B4, inputs.plant/10));
  } else {
    const t = (inputs.wtemp+2)/32;
    T.sky = col(twinDusk(twinLerpHex(0x3F8ED0, 0x3FAEE2, t), 0x1A2A50, 0.86));
    T.fogColor = col(twinDusk(twinLerpHex(0x8CCBF4, 0xBCB996, inputs.turb/10), 0x3F5478, 0.78));
    T.num.fog = 0.016 + Math.pow(inputs.turb/10, 1.6)*0.046; // 맑아도 먼 곳은 푸르게 흐려진다
    T.num.waterY = 2.3 + (inputs.depth/10)*1.3;
    T.num.waterOpacity = 0.14 + Math.pow(inputs.turb/10, 1.6)*0.4;
    T.num.rays = Math.pow(1 - inputs.turb/10, 1.5)*(twinIsDark() ? 0.16 : 0.34);
    T.ground = col(twinLerpHex(0xE6C68E, 0xC4A878, inputs.turb/10));
    T.water = col(twinLerpHex(0x1478CC, 0x6F8A72, inputs.turb/10));
    T.shallow = col(twinLerpHex(0x9ADCEB, 0xC6B68E, inputs.turb/10));
    T.skirt = col(0xC9AE78);
  }
  if(twinIsDark()){ T.water.lerp(col(0x24406A), 0.5); T.shallow.lerp(col(0x4A6A94), 0.5); }
  T.cloud = col(TWIN_LIGHT[twinIsDark() ? 'dusk' : 'day'].cloud);
  T.foam = col(twinDusk(0xFFFFFF, 0xA9B6D8, 0.8));
  T.skirt = T.skirt || col(0x8A7454);
  applyTwinLight();
  twin.target = T;
  setSceneryTargets(twin.scenery, inputs);
  refreshTwinObstacles();

  // 종 실루엣
  const results = activeSpecies().map(sp=>({ sp, ...scoreSpecies(sp, inputs) })).sort((a,b)=>b.total-a.total);
  const activeIds = new Set(results.map(r=>r.sp.id));

  const slotIndex = new Map(activeSpecies().map((sp,i)=>[sp.id, i])); // 자리는 점수 순위가 아니라 종마다 고정
  const filterWrap = document.getElementById('twin-filters');
  if(filterWrap.dataset.habitat !== currentHabitat){
    const classes = [...new Set(activeSpecies().map(sp=>sp.cls))];
    twinClassFilter = new Set(classes);
    filterWrap.innerHTML = classes.map(c=>`<button class="twin-chip active" data-cls="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('');
    filterWrap.dataset.habitat = currentHabitat;
  }

  Object.keys(twin.creatures).forEach(id=>{
    if(!activeIds.has(id)){ twin.creatures[id].group.visible = false; twin.creatures[id].halo.visible = false; twin.creatures[id].state.placed = false; }
  });
  const legendEl = document.getElementById('twin-legend');
  let legendHtml = '';
  const legendRow = { ranked:'', refs:'' }; // 계산기처럼 순위에 넣지 않는 종은 '참고'로 나눈다
  results.forEach(r=>{
    const c = twin.creatures[r.sp.id];
    if(!c) return;
    const lack = noBasis(r.sp), level = lack ? 50 : r.total; // 근거 부족인 종은 점수로 움직임이나 크기를 바꾸지 않는다
    const show = level >= 30 && twinClassFilter.has(r.sp.cls) && matchesTax(r.sp);
    c.group.visible = show;
    c.halo.visible = show;
    if(!show){ c.state.placed = false; return; }
    const slot = currentHabitat === 'land' ? twinLandPlace(r.sp.id, twinEnv.pond) : twinSlot(currentHabitat, slotIndex.get(r.sp.id), results.length);
    c.group.userData.baseX = slot.x; c.group.userData.baseZ = slot.z;
    c.state.targetVigor = Math.max(0, Math.min(1, (level-30)/60)); // 30점(표시 기준)~90점
    c.group.userData.targetScale = 0.95 + (level/100)*0.85;
    c.halo.material.color.setHex(isRef(r.sp) ? 0x7A7F74 : barColorHex(r.total));
    c.halo.material.opacity = 0.25 + (level/100)*0.35;
    c.halo.scale.setScalar(0.7 + (level/100)*0.6);
  });
  filteredSpecies().forEach(sp=>{
    const r = results.find(x=>x.sp.id===sp.id);
    const filteredOut = !twinClassFilter.has(sp.cls);
    const dim = filteredOut ? 'opacity:.35' : '';
    legendRow[isRef(sp) ? 'refs' : 'ranked'] += `<button type="button" class="twin-legend-item${fewVars(sp) ? ' few' : ''}" data-id="${escapeHtml(sp.id)}"${filteredOut ? ' disabled' : ''} style="${dim}"><span class="twin-dot" style="background:${toneOf(sp, r.total)}"></span><span class="twin-legend-name">${escapeHtml(sp.name)}</span><span class="twin-legend-score">${scoreText(sp, r.total)}${fewVars(sp) ? ` · ${FEW_TEXT}` : ''}${filteredOut ? ' · 숨김':''}</span></button>`;
  });
  legendHtml = legendRow.ranked + (legendRow.refs ? `<div class="twin-legend-head"><strong>참고</strong> 신뢰도가 낮거나 변수가 적어 순위에 넣지 않은 종</div>${legendRow.refs}` : '');
  legendEl.innerHTML = legendHtml;

  document.getElementById('twin-caption').textContent = interpret(inputs);
  // 열려 있는 카드도 새 값으로 바꾼다. 다른 서식지로 옮기면 닫는다.
  const openId = document.getElementById('twin-info').dataset.id;
  if(openId){ if(activeIds.has(openId)) showTwinInfo(openId); else hideTwinInfo(); }
}

const twinUp = typeof THREE === 'undefined' ? null : new THREE.Vector3(0,1,0);
const twinTmpN = typeof THREE === 'undefined' ? null : new THREE.Vector3();
function animateTwinFrame(now){
  if(!twin || currentMode !== 'twin'){ twinRafId = null; if(twin) twin.last = 0; return; }
  const dt = (now && twin.last) ? Math.min(0.12, Math.max(0, (now - twin.last)/1000)) : 0.016;
  twin.last = now || 0;
  if(twin.dark !== twinIsDark()) updateTwin(readInputs()); // 화면 테마가 바뀌면 하늘과 빛도 바꾼다
  // 멈춘 상태에서는 화면이 자리 잡은 뒤 다시 그리지 않는다
  twin.settle = twinReducedMotion.matches ? (twin.settle || 0) + dt : 0;
  if(twin.settle > 4){ twinRafId = requestAnimationFrame(animateTwinFrame); return; }
  const still = twinReducedMotion.matches; // 동작 줄이기: 카메라·생물을 멈추고 위치·크기 변화만 반영
  if(!still){
    twin.angle += 0.132*dt;
    twin.clock += dt;
  }
  const terrainMoved = stepTwinEnv(dt);
  animateScenery(twin.scenery, twin.clock, still ? 0 : dt, terrainMoved, twin.snap || still);
  const snapCamera = twin.snap;
  twin.snap = false;

  Object.values(twin.creatures).forEach(c=>{
    if(!c.group.visible) return;
    const ud = c.group.userData, st = c.state, pos = c.group.position, m = c.motion;
    const k = twinEase(4.4, dt);
    if(!st.placed) st.vigor = st.targetVigor;
    st.vigor += (st.targetVigor - st.vigor)*k;

    if(twinEnv.habitat === 'land'){ const b = twinLandPlace(c.id, twinEnv.pond); ud.baseX = b.x; ud.baseZ = b.z; } // 물가 종은 연못을 따라간다
    if(!still) wanderCreature(c, dt);
    else { st.moving = true; st.stride = 0; st.ox = st.oz = 0; st.act = null; }
    poseCreature(c, twin.clock, dt);
    c.dt = still ? 0 : dt;
    if(!still) poseTwinLife(c, twin.clock);
    else { c.root.scale.z = 1; st.lift = 0; }

    perchTwinCreature(c);
    const x = ud.baseX + st.ox, z = ud.baseZ + st.oz;
    const gy = twinGroundHeight(x, z);
    // 땅에 사는 종은 발이 땅에 붙고, 나는 종은 일정 높이, 물속 종은 바닥과 수면 사이에 머문다
    let y = gy, pitch = 0, roll = 0;
    if(twinEnv.habitat === 'land'){
      if(c.perched){
        const tree = twin.scenery.perchTree;
        y = tree.position.y + TWIN_PERCH_Y*tree.scale.x;
      } else if(m.hover) y = gy + m.hover;
      else if(m.speed){
        const dx = Math.cos(st.yaw)*0.25, dz = -Math.sin(st.yaw)*0.25;
        const front = twinGroundHeight(x+dx, z+dz), back = twinGroundHeight(x-dx, z-dz);
        pitch = Math.atan2(front - back, 0.5);
        y = Math.min(gy, (front + back)/2); // 볼록한 비탈에서도 앞뒤 발이 땅에 닿게
        roll = -0.7*Math.atan2(twinGroundHeight(x-dz, z+dx) - twinGroundHeight(x+dz, z-dx), 0.5); // 비탈에 옆으로 서도 발이 땅에 닿게
      }
    } else if(c.rest !== undefined){
      y = gy + c.rest*c.group.scale.y;
      pitch = Math.atan2(twinGroundHeight(x+Math.cos(st.yaw)*0.25, z-Math.sin(st.yaw)*0.25) - twinGroundHeight(x-Math.cos(st.yaw)*0.25, z+Math.sin(st.yaw)*0.25), 0.5);
    } else {
      const top = twinEnv.waterY - (twinEnv.habitat === 'marine' ? 0.75 : 0.32);
      const low = gy + (c.bottom ? 0.13 : 0.3) + (twinEnv.habitat === 'marine' ? 0.3 : 0);
      y = c.bottom ? low + (st.over ? 0.45 : 0) : low + (Math.max(low, top) - low)*c.level;
    }
    if(st.lift){
      // 돌고래는 수면 위로 뛰어오르고, 상괭이는 등만 내민다
      const wasIn = pos.y < twinEnv.waterY;
      y += (twinEnv.waterY + (st.act.type === 'leap' ? 1.15 : 0.02) - y)*st.lift;
      if(wasIn !== (y < twinEnv.waterY)) spawnTwinRipple(x, z, 1.1);
    }
    pos.set(x, st.lift ? pos.y + (y - pos.y)*twinEase(14, dt) : st.placed ? pos.y + (y - pos.y)*twinEase(9, dt) : y, z);
    st.placed = true;
    c.group.rotation.y = st.yaw;
    c.group.rotation.z += (pitch - c.group.rotation.z)*k;
    c.group.rotation.x += (roll - c.group.rotation.x)*k;
    c.group.scale.setScalar(c.group.scale.x + (ud.targetScale - c.group.scale.x)*k);
    // 적합도 원은 땅의 기울기를 따라 눕힌다
    const e = 0.3;
    twinTmpN.set(twinGroundHeight(x-e,z) - twinGroundHeight(x+e,z), 2*e, twinGroundHeight(x,z-e) - twinGroundHeight(x,z+e)).normalize();
    c.halo.quaternion.setFromUnitVectors(twinUp, twinTmpN);
    c.halo.position.set(x, gy, z).addScaledVector(twinTmpN, 0.05);
  });

  if(!still) twin.waterMesh.position.y = twinEnv.waterY + Math.sin(twin.clock*1.1)*0.012;
  else twin.waterMesh.position.y = twinEnv.waterY;

  updateTwinCamera(dt, snapCamera);
  fadeTwinBlockers(dt, snapCamera || still);
  animateTwinAtmos(dt, still);
  animateTwinDecor(terrainMoved);
  if(!still) animateTwinRipples(dt);

  // 그림자는 두 프레임에 한 번만 다시 그린다
  twin.frame = (twin.frame || 0) + 1;
  if(twin.frame % 2 || terrainMoved) twin.renderer.shadowMap.needsUpdate = true;
  twin.renderer.render(twin.scene, twin.camera);
  tuneTwinQuality(now);
  twinRafId = requestAnimationFrame(animateTwinFrame);
}

// ---- 화질 단계 ----
// 느린 기기에서는 단계를 올려 가볍게 그린다. 그림자가 가장 무겁고 그다음이 해상도다.
const TWIN_QUALITY = [
  { ratio:2,    shadow:2048, least:1.5 }, // least: 화소가 성긴 모니터에서도 이 배율로 그려 줄여 보여준다
  { ratio:1.75, shadow:1024 },
  { ratio:1.25, shadow:0 },
  { ratio:0.7,  shadow:0 },
];
function setTwinQuality(level){
  const q = TWIN_QUALITY[level], sun = twin.sun;
  twin.level = level;
  setTwinAtmosQuality(level);
  setTwinDecorQuality(level);
  twin.renderer.setPixelRatio(Math.max(q.least || 0, Math.min(window.devicePixelRatio || 1, q.ratio)));
  sun.castShadow = q.shadow > 0;
  if(q.shadow && sun.shadow.mapSize.x !== q.shadow){
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    if(sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  twin.renderer.shadowMap.needsUpdate = true;
}
// 그래픽 가속이 없으면 가장 가벼운 단계, 휴대폰·태블릿은 한 단계 낮춰 시작한다
function initialTwinQuality(renderer){
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  if(/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return 3;
  return window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 1 : 0;
}
// 약 1초마다 평균 프레임 시간을 보고 느리면 한 단계 낮춘다.
// 낮춰도 빨라지지 않으면(절전 모드의 30fps 제한 등) 되돌리고 멈춘다.
function tuneTwinQuality(now){
  const q = twin.tune || (twin.tune = { from:0, n:0, prev:0, done:false, skip:true });
  if(!now || q.done) return;
  if(!q.from || now - q.last > 1500){ q.from = q.last = now; q.n = 0; return; } // 탭 전환 등으로 끊긴 구간은 제외
  q.last = now; q.n++;
  if(now - q.from < 1000 || q.n < 4) return;
  const avg = (now - q.from)/q.n;
  q.from = 0;
  if(q.skip){ q.skip = false; return; }   // 처음 열 때와 단계를 바꾼 직후에는 준비 시간이 섞인다
  if(q.prev && avg > q.prev*0.9){ setTwinQuality(twin.level - 1); q.done = true; return; }
  q.prev = 0;
  if(avg > 24 && twin.level < TWIN_QUALITY.length - 1){ q.prev = avg; q.skip = true; setTwinQuality(twin.level + 1); }
}

// ---- 움직임 켜기/끄기 ----
function renderTwinMotionBar(){
  const off = twinReducedMotion.matches, bar = document.getElementById('twin-motion');
  bar.classList.toggle('off', off);
  document.getElementById('twin-motion-text').textContent = !off ? '' : twinReducedMotion.override === null ? '기기 설정(동작 줄이기) 때문에 멈춰 있어요.' : '움직임을 멈춘 상태예요.';
  document.getElementById('twin-motion-label').textContent = off ? '움직임 켜기' : '움직임 멈추기';
  document.getElementById('twin-motion-icon').setAttribute('d', off ? 'M4.5 2.8v10.4l8.5-5.2z' : 'M5 3v10M11 3v10');
}
function toggleTwinMotion(){
  twinReducedMotion.set(twinReducedMotion.matches);
  renderTwinMotionBar();
}

function startTwin(){
  if(typeof THREE === 'undefined'){
    document.getElementById('twin-loading').textContent = '3D 라이브러리를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.';
    return;
  }
  initTwin();
  resizeTwin();
  twin.snap = true;
  renderTwinMotionBar();
  updateTwin(readInputs());
  if(!twinRafId) animateTwinFrame();
}
function stopTwin(){
  if(twinRafId){ cancelAnimationFrame(twinRafId); twinRafId = null; }
  if(twin) twin.last = 0;
}

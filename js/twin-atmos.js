// ---- 디지털 트윈의 하늘·구름·빛·물 표면·가짜 그림자 ----
// 색과 모양은 화면 연출이다. 점수 계산에는 쓰지 않는다.
// 움직임은 모두 twin.clock을 따라가므로 "움직임 멈추기"를 누르면 함께 멈춘다.

const twinDarkMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : { matches:false };
function twinIsDark(){
  const t = document.documentElement.getAttribute('data-theme');
  return t ? t === 'dark' : twinDarkMedia.matches;
}
// 어두운 화면은 해 질 녘으로 그린다. 동물 색이 보일 만큼은 밝게 둔다.
const TWIN_LIGHT = {
  day:  { sun:0xFFE6BC, sunK:0.74, sky:0xA9CBF5, ground:0x8C8A68, hemiK:0.42, amb:0xB9CBF2, ambK:0.22, cloud:0xFFFFFF },
  dusk: { sun:0xFFC79A, sunK:0.5,  sky:0x7E96D6, ground:0x5A5668, hemiK:0.42, amb:0x8FA0D8, ambK:0.24, cloud:0x7F86AE },
};
// 세 가지 색 사이를 잇는다 (0: 첫 색, 0.5: 가운데, 1: 끝 색)
function twinLerp3(a, b, c, t){ return t < 0.5 ? twinLerpHex(a, b, t*2) : twinLerpHex(b, c, t*2 - 1); }
function twinDusk(hex, night, k){ return twinIsDark() ? twinLerpHex(hex, night, k) : hex; }

// ---- 하늘 ----
// 전체 보기는 위에서 내려다보므로 지평선 아래쪽 각도까지 그라데이션을 펼친다
function buildTwinSky(){
  const mat = new THREE.ShaderMaterial({
    uniforms:{ uTop:{ value:new THREE.Color(0x6FB1E0) }, uHorizon:{ value:new THREE.Color(0xF0EBD8) } },
    vertexShader:`varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix)*position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader:`uniform vec3 uTop, uHorizon; varying vec3 vDir;
      void main(){
        float k = smoothstep(-0.4, 0.16, normalize(vDir).y);
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453)/255.0; // 띠가 지는 것을 막는다
        gl_FragColor = vec4(mix(uHorizon, uTop, k) + grain, 1.0);
      }`,
    side:THREE.BackSide, depthWrite:false, fog:false });
  const m = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = 5; // 불투명한 물체 다음에 그려서 가려진 곳은 칠하지 않는다
  return m;
}

// 둥근 덩어리를 모은 구름. 전부 메쉬 하나로 합쳐 천천히 돈다.
function buildTwinClouds(){
  const pos = [], col = [], N = 12, sizes = [];
  for(let i=0;i<N;i++){
    const r1 = twinSeeded(i*5 + 71), r2 = twinSeeded(i*5 + 72), r3 = twinSeeded(i*5 + 73);
    // 낮은 구름은 전체 보기에서, 높은 구름은 가까이 볼 때 보인다. 개수를 줄여도 고르게 남도록 엇갈려 놓는다.
    const k = i*5 % N, a = (k + r1*0.5)/N*Math.PI*2, R = 25 + r2*6, y = i%3 === 2 ? 8 + r3*3 : 0.4 + r3*2.6, s = 1.1 + r2*0.8;
    const n = 4 + (i%3), tx = -Math.sin(a), tz = Math.cos(a);
    for(let b=0;b<n;b++){
      const u = b/(n-1)*2 - 1, br = s*(1 - Math.abs(u)*0.45)*(0.85 + twinSeeded(i*17 + b)*0.3);
      const g = new THREE.IcosahedronGeometry(br, 2), p = g.attributes.position;
      const cx = Math.cos(a)*R + tx*u*s*2.1, cz = Math.sin(a)*R + tz*u*s*2.1, cy = y + br*0.35;
      for(let v=0;v<p.count;v++){
        const py = Math.max(p.getY(v)*0.8, -br*0.3); // 바닥은 납작하게
        pos.push(cx + p.getX(v), cy + py, cz + p.getZ(v));
        const c = 0.84 + 0.16*twinSmooth(-0.3, 0.55, py/br);
        col.push(c, c + (1-c)*0.25, c + (1-c)*0.6); // 아래쪽은 푸른 그늘
      }
      g.dispose();
    }
    sizes.push(pos.length/3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors:true, fog:false }));
  m.frustumCulled = false;
  m.userData.half = sizes[N/2 - 1];
  return m;
}

// ---- 물 표면 ----
// 수심은 twinGroundHeight와 같은 식으로 셰이더에서 구한다. 식을 바꾸면 여기도 함께 바꾼다.
function buildTwinWater(){
  const mat = new THREE.ShaderMaterial({
    uniforms:{
      uShallow:{ value:new THREE.Color(0x8FD0D2) }, uDeep:{ value:new THREE.Color(0x3E86AC) }, uFoam:{ value:new THREE.Color(0xFFFFFF) },
      uFog:{ value:new THREE.Color(0xffffff) }, uFogK:{ value:0.01 }, uOpacity:{ value:0.8 },
      uTime:{ value:0 }, uDrift:{ value:0 }, uDetail:{ value:1 },
      uKind:{ value:0 }, uPond:{ value:1 }, uElev:{ value:0 }, uLevel:{ value:0 }, uRock:{ value:new THREE.Vector3() },
    },
    vertexShader:`varying vec3 vW; varying float vD;
      void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vW = w.xyz; vec4 v = viewMatrix*w; vD = -v.z; gl_Position = projectionMatrix*v; }`,
    fragmentShader:`uniform vec3 uShallow, uDeep, uFoam, uFog, uRock;
      uniform float uFogK, uOpacity, uTime, uDrift, uDetail, uKind, uPond, uElev, uLevel;
      varying vec3 vW; varying float vD;
      void main(){
        float x = vW.x, z = vW.z, d = length(vW.xz), depth, deep, foamW;
        if(uKind < 0.5){        // 연못
          float hill = (0.75 + sin(x*0.45)*cos(z*0.4)*0.55 + sin(x*0.9 + z*0.3)*0.2)*uElev;
          depth = uLevel - hill*smoothstep(uPond*0.95, uPond + 2.4, d) + 0.35*(1.0 - smoothstep(uPond*0.5, uPond*1.02, d));
          deep = smoothstep(0.02, 0.29, depth); foamW = 0.055;
        } else if(uKind < 1.5){ // 하천
          float bank = smoothstep(5.9, 7.7, abs(z) + sin(x*0.5)*0.25);
          depth = uLevel - sin(x*0.9)*cos(z*0.8)*0.05 - bank*(uLevel + 0.35);
          deep = smoothstep(0.1, uLevel*1.02, depth); foamW = 0.16;
        } else {                // 바다: 가장자리로 갈수록 깊은 색, 물범바위 둘레에 물거품
          depth = uRock.z > 0.5 ? (length(vW.xz - uRock.xy) - 0.42)*0.7 : 9.0;
          deep = smoothstep(1.0, 10.5, d); foamW = 0.16;
        }
        float wob = 0.75 + 0.25*sin(x*3.1 + uTime*0.9)*sin(z*2.7 - uTime*0.7);
        float foam = 1.0 - smoothstep(foamW*wob*0.7, foamW*wob, depth);
        // 물가에서 안쪽으로 밀려왔다 사라지는 얇은 띠
        float lap = fract(uTime*0.12);
        float ring = (1.0 - smoothstep(0.0, foamW*0.22, abs(depth - foamW*(1.2 + 1.5*(1.0 - lap)))))*lap*(1.0 - lap)*2.2;
        vec3 c = mix(uShallow, uDeep, deep);
        float a = uOpacity*mix(0.4, 1.0, deep);
        if(uDetail > 0.0){
          vec2 p = vec2(x - uDrift, z);
          // 짧은 초승달 모양 잔물결: 줄마다 다른 곳에서 나타났다 사라진다
          float row = p.y*2.0 + sin(p.x*4.6 + uTime*0.5)*0.17, id = floor(row), r1 = fract(sin(id*12.9898)*43758.5453);
          float u = p.x*0.85 + r1*7.0 + uTime*0.05, cell = floor(u), r2 = fract(sin(cell*78.233 + id*3.7)*43758.5453);
          float along = 1.0 - smoothstep(0.08, 0.3, abs(fract(u) - 0.5));
          float across = 1.0 - smoothstep(0.03, 0.09, abs(fract(row) - 0.5));
          float glint = along*across*step(0.6, r2)*(0.5 + 0.5*sin(uTime*0.9 + r2*40.0))*uDetail*(1.0 - smoothstep(14.0, 25.0, vD))*smoothstep(2.0, 8.0, vD);
          c = mix(c, uFoam, glint*0.7); a = mix(a, 0.75, glint*0.6);
          c += sin(p.x*1.3 + sin(p.y*1.1 + uTime*0.4) + uTime*0.35)*sin(p.y*1.5 - uTime*0.25)*0.022*uDetail; // 넓은 일렁임
        }
        float f = clamp(max(foam*0.85, ring), 0.0, 1.0);
        c = mix(c, uFoam, f); a = mix(a, 0.92, f);
        float fogF = 1.0 - exp(-uFogK*uFogK*vD*vD);
        gl_FragColor = vec4(mix(c, uFog, fogF), a);
      }`,
    transparent:true, depthWrite:false });
  const geo = new THREE.CircleGeometry(1, 96);
  geo.rotateX(-Math.PI/2);
  return new THREE.Mesh(geo, mat);
}

// ---- 가짜 그림자 ----
// 그림자를 끄는 화질 단계에서만 쓴다. 적합도 원과 달리 무채색이고 가장자리가 흐리며 몸보다 조금 작다.
const TWIN_BLOB_MAX = 40;
function buildTwinBlobs(){
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'), g = x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(0.45,'rgba(255,255,255,.7)'); g.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0,0,64,64);
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI/2);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color:0x1C2436, map:new THREE.CanvasTexture(cv), transparent:true, opacity:0.38, depthWrite:false }), TWIN_BLOB_MAX);
  m.frustumCulled = false; m.renderOrder = 1; m.count = 0;
  return m;
}
const twinBlobM = typeof THREE === 'undefined' ? null : new THREE.Matrix4();
const twinBlobS = typeof THREE === 'undefined' ? null : new THREE.Vector3();
const twinBlobQ = typeof THREE === 'undefined' ? null : new THREE.Quaternion();
const twinBlobP = typeof THREE === 'undefined' ? null : new THREE.Vector3();
const twinBlobY = typeof THREE === 'undefined' ? null : new THREE.Vector3(0,1,0);
function updateTwinBlobs(){
  const m = twin.blobs;
  m.visible = !twin.sun.castShadow;
  if(!m.visible) return;
  let n = 0;
  Object.values(twin.creatures).forEach(c=>{
    if(!c.group.visible || n >= TWIN_BLOB_MAX) return;
    const p = c.group.position, s = c.group.scale.x;
    // 높이 떠 있을수록 작아진다. 몸 방향으로 조금 길쭉하게 눕힌다.
    const up = Math.max(0, p.y - c.halo.position.y), k = s*Math.max(0.35, 1 - up*0.22);
    twinBlobQ.setFromAxisAngle(twinBlobY, c.group.rotation.y).premultiply(c.halo.quaternion);
    twinBlobP.set(p.x, c.halo.position.y + 0.012, p.z);
    m.setMatrixAt(n++, twinBlobM.compose(twinBlobP, twinBlobQ, twinBlobS.set(0.78*k, 1, 0.44*k)));
  });
  m.count = n;
  m.instanceMatrix.needsUpdate = true;
}

// ---- 가까이 볼 때 가리는 물체 비우기 ----
// 카메라와 고른 동물 사이에 있는 나무·덤불·집·바위를 옅게 만든다.
const TWIN_FADE = 0.05;
const twinFadeBox = typeof THREE === 'undefined' ? null : new THREE.Box3();
function twinHitSize(o){ // 크기 1일 때의 반지름과 높이
  const ud = o.userData;
  if(!ud.hit){
    const s = o.scale.x, sy = o.scale.y;
    twinFadeBox.setFromObject(o);
    const b = twinFadeBox;
    ud.hit = { r:Math.min(b.max.x - b.min.x, b.max.z - b.min.z)/2/s, lo:(b.min.y - o.position.y)/sy, hi:(b.max.y - o.position.y)/sy };
  }
  return ud.hit;
}
function twinBlocksView(o, cam, p, size){
  const h = twinHitSize(o), s = o.scale.x, dx = p.x - cam.x, dz = p.z - cam.z, L2 = dx*dx + dz*dz || 1;
  const t = ((o.position.x - cam.x)*dx + (o.position.z - cam.z)*dz)/L2;
  if(t < -0.15 || t > 0.97) return false;                              // 동물 뒤에 있으면 그대로 둔다
  const k = Math.max(0, Math.min(1, t)), y = cam.y + (p.y + size*0.6 - cam.y)*k, sy = o.scale.y;
  const gap = Math.hypot(cam.x + dx*k - o.position.x, cam.z + dz*k - o.position.z);
  return gap < h.r*s + size*(0.35 + 0.75*k) && y > o.position.y + h.lo*sy - size && y < o.position.y + h.hi*sy + size*0.5;
}
function fadeTwinBlockers(dt, snap){
  const c = twin.follow && twin.creatures[twin.follow], cam = twin.camera.position;
  if(!c && !twin.fading) return;
  const k = snap ? 1 : twinEase(7, dt);
  let busy = false;
  twin.scenery.pools.forEach(pool=>{
    if(!pool.place && pool.key !== 'mdist' && pool.key !== 'fdist') return;
    pool.items.forEach(o=>{
      const ud = o.userData, on = pool.habitat === twinEnv.habitat && o.visible;
      // 하늘다람쥐가 앉은 나무와 물범바위는 그 동물의 자리라서 남긴다
      const own = c && ((c.perched && o === twin.scenery.perchTree) || (c.id === 'seal' && o === twin.scenery.sealRock));
      const goal = c && on && !own && twinBlocksView(o, cam, c.group.position, 0.5*c.group.scale.x) ? TWIN_FADE : 1;
      if(ud.fade === undefined) ud.fade = 1;
      if(ud.fade === 1 && goal === 1) return;
      ud.fade += (goal - ud.fade)*k;
      if(goal === 1 && ud.fade > 0.985) ud.fade = 1;
      busy = busy || ud.fade !== 1;
      setTwinFade(o, ud.fade);
    });
  });
  twin.fading = busy;
}
function setTwinFade(o, v){
  o.traverse(m=>{
    if(!m.isMesh) return;
    const ud = m.userData;
    if(!ud.own){
      if(m.material.transparent) return;
      ud.own = m.material;
    }
    if(v === 1){ m.material = ud.own; ud.own = null; return; }
    if(!ud.clear || ud.clear.userData.of !== ud.own){
      const x = ud.own.clone();
      x.onBeforeCompile = ud.own.onBeforeCompile; // clone은 이 함수를 옮기지 않는다
      x.transparent = true; x.depthWrite = false; x.userData = { of:ud.own };
      ud.clear = x;
    }
    m.material = ud.clear;
    m.material.color.copy(ud.own.color); // 나뭇잎 색은 슬라이더를 따라 바뀐다
    m.material.opacity = v;
  });
}

// ---- 장면에 넣고 매 프레임 갱신 ----
function applyTwinLight(){
  const L = TWIN_LIGHT[twinIsDark() ? 'dusk' : 'day'];
  twin.dark = twinIsDark();
  twin.sun.color.setHex(L.sun); twin.sun.intensity = L.sunK;
  twin.hemi.color.setHex(L.sky); twin.hemi.groundColor.setHex(L.ground); twin.hemi.intensity = L.hemiK;
  twin.ambient.color.setHex(L.amb); twin.ambient.intensity = L.ambK;
}
function animateTwinAtmos(dt, still){
  const u = twin.waterMesh.material.uniforms, e = twinEnv;
  twin.sky.position.copy(twin.camera.position);
  twin.clouds.rotation.y = twin.clock*0.006;
  u.uTime.value = twin.clock;
  if(!still) u.uDrift.value = (u.uDrift.value + e.flow*3*dt) % 1000;
  u.uKind.value = { land:0, fresh:1, marine:2 }[e.habitat];
  u.uPond.value = e.pond; u.uElev.value = e.elev; u.uLevel.value = e.waterY;
  u.uFogK.value = e.fog; u.uFog.value.copy(twin.scene.fog.color);
  const rock = twin.scenery.sealRock;
  u.uRock.value.set(rock.position.x, rock.position.z, rock.userData.grow || 0);
  updateTwinBlobs();
}
// 낮은 화질 단계에서는 잔물결 무늬를 빼고 구름을 절반만 그린다
function setTwinAtmosQuality(level){
  twin.waterMesh.material.uniforms.uDetail.value = [1, 1, 0.8, 0][level];
  twin.clouds.geometry.setDrawRange(0, level >= 2 ? twin.clouds.userData.half : Infinity);
}

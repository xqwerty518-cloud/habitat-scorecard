// 사이트 틀: 상단 메뉴, 종 수 표기, 섬강 사례, 자료 출처. 초기화는 app.js 맨 아래에서 initSite()로 한다.

// 메뉴·버튼에서 계산기의 특정 화면이나 서식지로 바로 이동
function goToMode(mode){
  switchMode(mode);
  document.querySelector('.results').scrollIntoView();
}
function goToHabitat(h){
  switchHabitat(h);
  if(currentMode === 'directory') switchMode('calc');
  document.getElementById('tool').scrollIntoView();
}
function setMenuOpen(open){
  document.getElementById('site-nav').classList.toggle('open', open);
  document.getElementById('menu-btn').setAttribute('aria-expanded', String(open));
}

// ---- 섬강 사례 (데이터: SEOM_STUDY) ----
function fmtRange(r, digits){ return `${r[0].toFixed(digits)}~${r[1].toFixed(digits)}`; }
function renderSeom(){
  const S = SEOM_STUDY, max = S.abundance[0].pct;
  const rest = 100 - S.abundance.reduce((a,r)=>a+r.pct, 0);
  document.getElementById('seom-bars').innerHTML = S.abundance.map(r=>`
    <li><span class="bar-name">${escapeHtml(r.name)}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${r.pct/max*100}%"></span></span>
      <span class="bar-val">${r.pct.toFixed(2)}%</span></li>`).join('');
  document.getElementById('seom-rest').textContent = `나머지 ${S.speciesCount - S.abundance.length}종을 모두 합치면 ${rest.toFixed(2)}%입니다.`;
  const scale = 2.5; // 수심 축 끝(m)
  const seg = (r, cls)=>`<span class="${cls}" style="left:${r[0]/scale*100}%;width:${(r[1]-r[0])/scale*100}%"></span>`;
  document.getElementById('seom-hsi').innerHTML = S.hsi.map(f=>`
    <tr><th scope="row">${escapeHtml(f.name)}<span class="tag-latin">${escapeHtml(f.latin)}</span></th>
      <td class="depth-cell"><span class="depth-track" aria-hidden="true">${seg(f.depthSeen,'depth-seen')}${seg(f.depthBest,'depth-best')}<span class="depth-now"></span></span>
        <span class="depth-text">최적 ${fmtRange(f.depthBest,1)}m · 관찰 ${fmtRange(f.depthSeen,2)}m</span></td>
      <td>최적 ${fmtRange(f.flowBest,1)}m/s<span class="cell-sub">관찰 ${fmtRange(f.flowSeen,2)}m/s</span></td>
      <td class="seom-verdict" data-id="${f.id}"></td></tr>`).join('');
  document.getElementById('seom-rivers').innerHTML = S.zacco.map(r=>`
    <tr><th scope="row">${escapeHtml(r.site)}</th><td>${r.year}</td><td>${escapeHtml(r.depth)}</td><td>${escapeHtml(r.flow)}</td></tr>`).join('');
}
// 담수 계산기의 수심·유속이 세 어종의 구간에 드는지. 논문이 밝힌 두 구간만 쓰고 중간 점수는 만들지 않는다.
function updateSeomLive(){
  const depth = Number(document.getElementById('fdepth').value)/100, flow = Number(document.getElementById('flow').value)/100;
  const within = (v,r)=>v >= r[0] && v <= r[1];
  document.getElementById('seom-now').textContent = `수심 ${depth.toFixed(2)}m · 유속 ${flow.toFixed(2)}m/s`;
  SEOM_STUDY.hsi.forEach(f=>{
    const best = [within(depth, f.depthBest), within(flow, f.flowBest)], seen = [within(depth, f.depthSeen), within(flow, f.flowSeen)];
    const el = document.querySelector(`.seom-verdict[data-id="${f.id}"]`);
    const out = ['수심','유속'].filter((_,i)=>!seen[i]), off = ['수심','유속'].filter((_,i)=>!best[i]);
    el.dataset.state = out.length ? 'out' : off.length ? 'seen' : 'best';
    el.innerHTML = out.length ? `관찰 범위 밖<span class="cell-sub">${out.join('·')}이 벗어남</span>`
      : off.length ? `관찰 범위 안<span class="cell-sub">${off.join('·')}은 최적 구간 밖</span>` : '최적 구간<span class="cell-sub">수심·유속 모두</span>';
    el.parentElement.querySelector('.depth-now').style.left = Math.min(100, depth/2.5*100) + '%';
  });
}
function applySeomConditions(){
  if(currentHabitat !== 'fresh') switchHabitat('fresh');
  resetAll();
  document.getElementById('fdepth').value = SEOM_STUDY.mean.fdepth;
  document.getElementById('flow').value = SEOM_STUDY.mean.flow;
  switchMode('calc');
  render();
  document.getElementById('tool').scrollIntoView();
  toast('섬강 조사의 평균 수심·유속을 넣었습니다');
}

// ---- 자료 출처 ----
function renderSources(){
  const cited = ALL_SPECIES.filter(sp=>sp.src);
  const rest = ALL_SPECIES.length - cited.length;
  document.getElementById('source-summary').textContent = `계산기에 있는 ${ALL_SPECIES.length}종${rest ? ` 가운데 ${cited.length}종` : ' 모두'}에 참고한 논문이나 자료를 한 줄 요약과 링크로 달아 두었습니다. 자료 하나가 모든 변수의 수치를 뒷받침하지는 않습니다.${rest ? ` 나머지 ${rest}종은 아직 자료를 정리하지 못했습니다.` : ''}`;
  document.getElementById('source-list').innerHTML = Object.values(HABITATS).map(h=>{
    const list = h.species.filter(sp=>sp.src);
    if(!list.length) return '';
    return `<details class="source-group"><summary>${escapeHtml(h.label)} <span>${list.length}종</span></summary><ul>${list.map(sp=>
      `<li><strong>${escapeHtml(sp.name)}</strong><span>${srcHtml(sp.src)}</span></li>`).join('')}</ul></details>`;
  }).join('');
}

// ---- 환경변수 기준점 (데이터: SCALE_ANCHORS) ----
const SCALE_LEVELS = { paper:'논문 근거', partial:'일부만 근거 있음', none:'근거 없음(임시값)' };
function renderScales(){
  document.getElementById('scale-list').innerHTML = Object.values(HABITATS).map(h=>
    `<details class="source-group"><summary>${escapeHtml(h.label)} <span>변수 ${h.keys.length}개</span></summary><ul>${h.keys.map(k=>{
      const s = SCALE_ANCHORS[k];
      return `<li><strong>${escapeHtml(document.querySelector(`label[for="${k}"]`).textContent)}</strong><div><span class="src-level">${SCALE_LEVELS[s.level]}</span> <span>${escapeHtml(s.note)}</span>${s.refs.map(r=>
        `<br><a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.t)}</a>`).join('')}</div></li>`;
    }).join('')}</ul></details>`).join('');
  const ref = document.getElementById('method-ref');
  ref.href = METHOD_REF.url;
  ref.textContent = METHOD_REF.t;
}

// ---- 첫 화면 영상 ----
// 디지털 트윈을 미리 녹화한 영상 세 편을 차례로 보여 준다. 한 편이 끝나면 다음 서식지로 넘어간다.
// 화면 밖이거나 다른 탭을 보는 동안, '동작 줄이기'를 켠 기기에서는 재생하지 않는다.
function initHero(){
  const stage = document.getElementById('hero-stage'), playBtn = document.getElementById('hero-play');
  const videos = [...stage.querySelectorAll('video')], tabs = [...document.querySelectorAll('.hero-tab')];
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  let cur = 0, wanted = !(reduced && reduced.matches), seen = true, raf = null;
  const bar = i=>tabs[i].querySelector('.hero-bar span');
  const tick = ()=>{
    const v = videos[cur];
    bar(cur).style.transform = `scaleX(${v.duration ? v.currentTime/v.duration : 0})`;
    raf = v.paused ? null : requestAnimationFrame(tick);
  };
  const sync = ()=>{
    playBtn.setAttribute('aria-label', wanted ? '영상 멈추기' : '영상 재생');
    playBtn.querySelector('path').setAttribute('d', wanted ? 'M5 3v10M11 3v10' : 'M4.5 2.8v10.4l8.5-5.2z');
    const v = videos[cur];
    if(!wanted || !seen || document.hidden){ v.pause(); return; }
    const p = v.play();
    // 기기가 자동 재생을 막으면(절전 모드 등) 재생 버튼으로 바꿔 둔다
    if(p) p.catch(e=>{ if(e.name === 'NotAllowedError' && v === videos[cur]){ wanted = false; sync(); } });
  };
  const show = i=>{
    const old = videos[cur];
    if(i !== cur) setTimeout(()=>{ if(old !== videos[cur]) old.pause(); }, 800); // 겹쳐 넘어가는 동안은 계속 움직인다
    cur = i;
    videos.forEach((v,k)=>v.classList.toggle('on', k === i));
    tabs.forEach((t,k)=>{ t.setAttribute('aria-pressed', k === i); bar(k).style.transform = 'scaleX(0)'; });
    if(videos[i].currentTime) videos[i].currentTime = 0;
    sync();
  };
  videos.forEach((v,i)=>{
    v.addEventListener('play', ()=>{ if(!raf) raf = requestAnimationFrame(tick); });
    v.addEventListener('playing', ()=>{ if(i === cur) videos[(i+1)%videos.length].preload = 'auto'; });
    v.addEventListener('ended', ()=>{ if(i === cur) show((i+1)%videos.length); });
  });
  tabs.forEach((t,i)=>t.addEventListener('click', ()=>show(i)));
  playBtn.addEventListener('click', ()=>{ wanted = !wanted; sync(); });
  document.addEventListener('visibilitychange', sync);
  if(window.IntersectionObserver) new IntersectionObserver(es=>{ seen = es[es.length-1].isIntersecting; sync(); }).observe(stage);
  sync();
}

function initSite(){
  initHero();
  document.querySelectorAll('[data-count]').forEach(el=>{
    const k = el.dataset.count;
    el.textContent = k === 'all' ? ALL_SPECIES.length : k === 'list' ? FULL_SPECIES_LIST.length : k === 'modeled' ? MODELED_COUNT : HABITATS[k].species.length;
  });
  renderSeom();
  renderSources();
  renderScales();
  document.getElementById('menu-btn').addEventListener('click', e=>{
    setMenuOpen(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('keydown', e=>{ if(e.key === 'Escape') setMenuOpen(false); });
  document.addEventListener('click', e=>{
    const el = e.target.closest('[data-go-mode],[data-go-habitat]');
    if(el){
      e.preventDefault();
      setMenuOpen(false);
      if(el.dataset.goMode) goToMode(el.dataset.goMode); else goToHabitat(el.dataset.goHabitat);
    } else if(e.target.closest('#site-nav a') || !e.target.closest('.site-header')) setMenuOpen(false);
  });
}

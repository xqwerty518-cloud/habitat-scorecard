// 저장해 둔 화면 테마를 그리기 전에 적용한다 (깜박임 방지). CSP 때문에 인라인이 아니라 파일로 둔다.
try{
  const t = localStorage.getItem('theme');
  if(t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
}catch(e){ /* 저장소가 막혀 있으면 기기 설정을 따른다 */ }

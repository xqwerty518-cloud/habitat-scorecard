// Vercel Web Analytics 설정. CSP 때문에 인라인이 아니라 파일로 둔다. /_vercel/insights/script.js보다 먼저 불러온다(첫 페이지뷰가 나가기 전에 실행돼야 한다).
// 내 접속 빼기: 주소에 ?notrack=1을 붙여 한 번 열면 이 브라우저는 집계하지 않고, ?notrack=0으로 열면 다시 집계한다.
let noTrackNow = false; // 저장소가 막혀 있어도 ?notrack=1로 연 이번 화면은 뺀다
try{
  const url = new URL(location.href), flag = url.searchParams.get('notrack');
  if(flag === '1' || flag === '0'){
    noTrackNow = flag === '1';
    // 주소에서 지운다. 남겨 두면 '링크 공유'로 받은 사람까지 집계에서 빠진다
    url.searchParams.delete('notrack');
    history.replaceState(history.state, '', url);
    if(noTrackNow) localStorage.setItem('va-disable', '1');
    else localStorage.removeItem('va-disable');
  }
}catch(e){ /* 저장소가 막혀 있어도 사이트는 그대로 동작한다 */ }
function isTrackingOff(){
  if(noTrackNow || navigator.webdriver === true) return true;
  try{ return !!localStorage.getItem('va-disable'); }catch(e){ return false; }
}
// 공유 링크의 해시(#s=...)에는 사용자가 넣은 조건이 들어 있으므로 보내기 전에 지운다.
window.va = window.va || function(){ (window.vaq = window.vaq || []).push(arguments); };
window.va('beforeSend', event => isTrackingOff() ? null : { ...event, url: event.url.split('#')[0] });

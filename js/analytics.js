// Vercel Web Analytics 설정. CSP 때문에 인라인이 아니라 파일로 둔다. index.html에서 /_vercel/insights/script.js보다 먼저 불러온다.
// 공유 링크의 해시(#s=...)에는 사용자가 넣은 조건이 들어 있으므로 보내기 전에 지운다.
window.va = window.va || function(){ (window.vaq = window.vaq || []).push(arguments); };
window.va('beforeSend', event => ({ ...event, url: event.url.split('#')[0] }));

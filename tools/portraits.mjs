// 디지털 트윈의 3D 모델을 종마다 찍어 img/sp/에 저장한다: <id>.webp(카드), <id>-big.webp(소개 페이지), <id>-og.jpg(공유용). 실행: node tools/portraits.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const libs = process.env.OFFLINE_LIBS; // tests/smoke.mjs와 같은 뜻: cdnjs 대신 쓸 three.min.js 폴더
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]);
  fs.readFile(path.join(root, name === '/' ? 'index.html' : path.normalize(name)), (err, data) => {
    res.writeHead(err ? 404 : 200, { 'content-type': types[path.extname(name)] || (name === '/' ? 'text/html' : 'application/octet-stream') });
    res.end(data);
  });
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  if (libs) await page.route(/^https:/, r => {
    const file = path.join(libs, path.basename(new URL(r.request().url()).pathname));
    return fs.existsSync(file) ? r.fulfill({ path: file }) : r.abort();
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.THREE);
  const shots = await page.evaluate(() => {
    const W = 240, H = 180, big = document.createElement('canvas'), small = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas: big, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(W * 3, H * 3, false);
    renderer.outputEncoding = THREE.LinearEncoding;
    renderer.setClearColor(0, 0);
    small.width = W; small.height = H;
    const v = new THREE.Vector3();
    const bounds = (bodies, view) => {
      const box = new THREE.Box3();
      bodies.forEach(m => {
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (view) v.applyMatrix4(view);
          box.expandByPoint(v);
        }
      });
      return box;
    };
    return ALL_SPECIES.map(sp => {
      const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xFFF1D6, 0.72);
      sun.position.set(3, 6, 5);
      scene.add(new THREE.AmbientLight(0xFFFFFF, 0.42), new THREE.HemisphereLight(0xDCEBFF, 0x9C9068, 0.42), sun);
      const c = buildCreature(sp.id);
      c.group.rotation.set(0, sp.habitat === 'land' ? -0.55 : -0.38, 0);
      scene.add(c.group);
      c.group.updateMatrixWorld(true);
      const mid = bounds(c.bodies).getCenter(new THREE.Vector3());
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
      cam.position.set(mid.x, mid.y + Math.sin(0.24) * 10, mid.z + Math.cos(0.24) * 10);
      cam.lookAt(mid);
      cam.updateMatrixWorld(true);
      const b = bounds(c.bodies, cam.matrixWorldInverse), x = (b.min.x + b.max.x) / 2, y = (b.min.y + b.max.y) / 2;
      const half = Math.max(b.max.x - b.min.x, (b.max.y - b.min.y) * W / H) / 2 * 1.05;
      Object.assign(cam, { left: x - half, right: x + half, top: y + half * H / W, bottom: y - half * H / W });
      cam.updateProjectionMatrix();
      renderer.render(scene, cam);
      const ctx = small.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(big, 0, 0, W, H);
      // 공유용은 투명 배경이 안 되므로 카드 바탕색을 깐다
      const og = document.createElement('canvas'), o = og.getContext('2d');
      og.width = 1200; og.height = 630;
      o.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(sp.habitat === 'land' ? '--tile-land' : '--tile-water');
      o.fillRect(0, 0, 1200, 630);
      o.imageSmoothingQuality = 'high';
      o.drawImage(big, 220, 30, 760, 570);
      const data = (canvas, type, q) => canvas.toDataURL(type, q).split(',')[1];
      return [[`${sp.id}.webp`, data(small, 'image/webp', 0.85)], [`${sp.id}-big.webp`, data(big, 'image/webp', 0.85)], [`${sp.id}-og.jpg`, data(og, 'image/jpeg', 0.85)]];
    }).flat();
  });
  fs.mkdirSync(path.join(root, 'img/sp'), { recursive: true });
  let bytes = 0;
  shots.forEach(([name, data]) => { const buf = Buffer.from(data, 'base64'); bytes += buf.length; fs.writeFileSync(path.join(root, 'img/sp', name), buf); });
  console.log(`그림 ${shots.length}장, ${Math.round(bytes / 1024)}KB`);
} finally {
  await browser.close();
  server.close();
}

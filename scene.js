import * as THREE from 'three';

const W = 1080, H = 1920;
const q = new URLSearchParams(location.search);
const RES = parseFloat(q.get('res') || '0.67');

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const eio = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));
const eob = t => { t = clamp(t); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

const matCache = {};
const clay = (col, rough = 0.9) => matCache[col + rough] ||= new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: 0 });
const glowMat = (col, em, ei = 1.1) => new THREE.MeshStandardMaterial({ color: col, emissive: em, emissiveIntensity: ei, roughness: 0.4 });
const add = (parent, mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
const sph = (r, col, sx = 1, sy = 1, sz = 1, ws = 28, hs = 18) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), clay(col)); m.scale.set(sx, sy, sz); return m; };
const cap = (r, len, col) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 16), clay(col));
const cyl = (rt, rb, h, col, seg = 32) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), clay(col));
const box = (w, h, d, col) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), clay(col));
const cone = (r, h, col, seg = 24) => new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), clay(col));

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(RES);
renderer.setSize(W, H, false);
canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, W / H, 0.1, 200);
const hemi = new THREE.HemisphereLight('#ffffff', '#ffd9c4', 1.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -8; sun.shadow.camera.right = 8; sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -6;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0008; sun.shadow.radius = 4;
scene.add(sun, sun.target);

// ---------- Patented 3D Pastel Clay Character Rig ----------
function makeKid(o) {
  const skin = o.skin, root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.5; root.add(body);
  const legs = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(s * 0.17, 0.5, 0);
    add(p, cap(0.13, 0.2, o.pants), 0, -0.2, 0);
    add(p, sph(0.165, '#f6f1e7', 1, 0.7, 1.4), 0, -0.43, 0.07);
    root.add(p); legs.push(p);
  }
  add(body, cap(0.33, 0.24, o.shirt), 0, 0.38, 0);
  add(body, sph(0.31, o.pants, 1, 0.65, 0.9), 0, 0.02, 0);
  const arms = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(s * 0.41, 0.67, 0);
    add(p, cap(0.1, 0.2, o.shirt), 0, -0.17, 0);
    add(p, sph(0.118, skin), 0, -0.42, 0);
    body.add(p); arms.push(p);
  }
  const hp = new THREE.Group(); hp.position.set(0, 0.8, 0); body.add(hp);
  const head = new THREE.Group(); head.position.y = 0.36; hp.add(head);
  const R = 0.58;
  add(head, sph(R, skin, 1, 0.97, 0.98, 40, 28), 0, 0, 0);
  for (const s of [-1, 1]) add(head, sph(0.1, skin, 0.5, 1, 1), s * 0.57, -0.02, 0);
  add(head, sph(0.036, o.nose || '#f1b79a'), 0, -0.07, 0.575);
  const eyes = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * 0.2, 0.04, 0.53);
    const e = sph(0.078, '#2a1b17', 1, 1.2, 0.5); eg.add(e);
    const h = sph(0.026, '#ffffff'); h.position.set(0.024, 0.035, 0.03); eg.add(h);
    head.add(eg); eyes.push(eg);
    const br = cap(0.016, 0.1, o.hair); br.rotation.z = Math.PI / 2 + s * -0.15; br.position.set(s * 0.2, 0.19, 0.5); head.add(br);
    const ch = sph(0.1, '#ff9aa8', 1, 0.7, 0.3); ch.position.set(s * 0.34, -0.1, 0.45); ch.rotation.y = s * 0.7; head.add(ch);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.017, 8, 20, Math.PI), clay('#7a2b34'));
  smile.rotation.z = Math.PI; smile.position.set(0, -0.15, 0.545); head.add(smile);
  const mouth = sph(0.075, '#7a2b34', 1.2, 1, 0.45); mouth.position.set(0, -0.2, 0.53); head.add(mouth);
  const tongue = sph(0.05, '#ff8a9a', 1.2, 0.6, 0.4); tongue.position.set(0, -0.045, 0.02); mouth.add(tongue);
  const cap1 = new THREE.Mesh(new THREE.SphereGeometry(0.625, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), clay(o.hair));
  cap1.rotation.x = -0.5; cap1.castShadow = true; head.add(cap1);
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.19;
    add(head, sph(0.14, o.hair, 1, 1.15, 0.8), x, 0.4 - Math.abs(x) * 0.25, 0.43 + (0.2 - Math.abs(x) * 0.25) * 0.4);
  }
  if (o.girl) {
    for (const s of [-1, 1]) {
      add(head, sph(0.2, o.hair), s * 0.62, 0.02, -0.08);
      add(head, sph(0.14, o.hair, 1, 1.2, 1), s * 0.7, -0.22, -0.08);
      add(head, sph(0.075, o.accent || '#ff6f91'), s * 0.55, 0.22, 0);
    }
  } else {
    add(head, sph(0.13, o.hair, 1, 1.3, 1), 0.08, 0.64, 0.12);
    add(head, sph(0.1, o.hair, 1, 1.2, 1), -0.1, 0.62, 0.15);
  }
  body.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  root.traverse(m => { if (m.isMesh) { m.castShadow = true; } });
  return { root, body, hp, head, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], eyes, smile, mouth, seed: o.seed || 0 };
}

function pose(k, P, t) {
  const wa = P.walkAmt || 0, ph = P.walk || 0;
  k.root.position.set(P.x || 0, P.y || 0, P.z || 0);
  k.root.rotation.y = P.ry || 0;
  k.root.scale.setScalar(P.s === undefined ? 1 : P.s);
  k.legR.rotation.x = Math.sin(ph) * 0.8 * wa; k.legL.rotation.x = -Math.sin(ph) * 0.8 * wa;
  const sq = P.sq || 0;
  k.body.position.y = 0.5 + (P.bounce || 0) + Math.abs(Math.sin(ph)) * 0.07 * wa - sq * 0.25;
  k.body.scale.set(1 + sq * 0.35, 1 - sq * 0.3, 1 + sq * 0.35);
  k.body.rotation.x = P.bow || 0;
  k.body.rotation.z = P.lean || 0;
  const aR = P.aR || [0, 0.14], aL = P.aL || [0, 0.14];
  const sw = Math.sin(ph) * 0.9 * wa;
  k.armR.rotation.set(-aR[0] - sw, 0, aR[1]);
  k.armL.rotation.set(-aL[0] + sw, 0, -aL[1]);
  k.hp.rotation.set(P.hx || 0, P.hy || 0, P.hz || 0);
  const bl = ((t * 0.9 + k.seed) % 3.3) < 0.13 ? 0.1 : 1;
  for (const e of k.eyes) e.scale.y = bl;
  const m = clamp(P.mouth || 0);
  k.mouth.visible = m > 0.1; k.smile.visible = !k.mouth.visible;
  k.mouth.scale.set(1.0 + 0.4 * m, 0.25 + 1.35 * m, 0.45);
}

// ---------- World Pieces ----------
function tree(x, z, s = 1, col = '#8fd19e') {
  const g = new THREE.Group();
  add(g, cyl(0.16, 0.22, 1.1, '#a9805f', 14), 0, 0.55, 0);
  add(g, sph(0.85, col), 0, 1.7, 0); add(g, sph(0.6, '#a5dfb0'), 0.5, 1.4, 0.2); add(g, sph(0.55, '#7cc78d'), -0.5, 1.45, -0.1);
  g.position.set(x, 0, z); g.scale.setScalar(s); return g;
}
function pineTree(x, z, s = 1, col = '#6ab07c', snowTop = false) {
  const g = new THREE.Group();
  add(g, cyl(0.14, 0.2, 1.0, '#8b6347', 12), 0, 0.5, 0);
  add(g, cone(1.0, 1.6, col, 16), 0, 1.5, 0);
  add(g, cone(0.78, 1.3, col, 16), 0, 2.25, 0);
  add(g, cone(0.55, 1.0, snowTop ? '#ffffff' : col, 16), 0, 2.9, 0);
  g.position.set(x, 0, z); g.scale.setScalar(s); return g;
}
function cloud(x, y, z, s = 1) {
  const g = new THREE.Group();
  [[0, 0, 0, 1], [0.9, -0.1, 0, 0.75], [-0.9, -0.15, 0, 0.7], [0.4, 0.4, 0, 0.7], [-0.35, 0.35, 0, 0.65]].forEach(([a, b, c, r]) => {
    const m = add(g, sph(r, '#ffffff'), a, b, c);
    m.material = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    m.castShadow = false; m.receiveShadow = false;
  });
  g.position.set(x, y, z); g.scale.setScalar(s); g.userData.x0 = x; return g;
}
function hill(x, z, r, col) { const m = sph(r, col, 1.4, 0.55, 1, 32, 20); m.position.set(x, -r * 0.1, z); m.receiveShadow = true; return m; }
function house(x, z, w, h, d, wall, roof, door) {
  const g = new THREE.Group();
  add(g, box(w, h, d, wall), 0, h / 2, 0);
  const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.55, 4), clay(roof));
  r.rotation.y = Math.PI / 4; r.scale.set(w / Math.max(w, d) * 1.05, 1, d / Math.max(w, d) * 1.05); add(g, r, 0, h + h * 0.27, 0);
  add(g, box(w * 0.2, h * 0.38, 0.1, door), -w * 0.18, h * 0.19, d / 2 + 0.03);
  for (const sx of [0.22, -0.3]) {
    add(g, box(w * 0.22, h * 0.2, 0.08, '#fff7e8'), w * sx + (sx > 0 ? 0.05 : 0), h * 0.62, d / 2 + 0.03);
    add(g, box(w * 0.17, h * 0.15, 0.1, '#bfe6ff'), w * sx + (sx > 0 ? 0.05 : 0), h * 0.62, d / 2 + 0.05);
  }
  g.position.set(x, 0, z); return g;
}
function podium(x, col, top) { const g = new THREE.Group(); add(g, cyl(1.25, 1.35, 0.5, col, 48), 0, 0.25, 0); add(g, cyl(1.1, 1.1, 0.06, top, 48), 0, 0.5, 0); g.position.set(x, 0, 0); return g; }
function cobbleTex() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#cfc6e0'; g.fillRect(0, 0, 1024, 1024); const r = rng(5);
  const pal = ['#e6defa', '#d6e8f7', '#f5dcd6', '#dff0dc', '#efe3c9', '#d9d0ec'];
  for (let y = 0; y < 1024; y += 64) for (let x = -64 + (y / 64 % 2) * 64; x < 1024; x += 128) {
    g.fillStyle = pal[Math.floor(r() * pal.length)]; g.beginPath(); g.roundRect(x + 5, y + 5, 118, 54, 20); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const ground = (r, col, tex) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64), tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }) : clay(col)); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m; };

// ---------- 12 Patented 3D Pastel Sets ----------
const SX = { track: 0, stage: 100, town: 200, room: 300, park: 400, studio: 500, volcano: 600, forest: 700, ocean: 800, space: 900, snow: 1000, desert: 1100 };
const BG = { track: '#bfe4f6', stage: '#fdeacb', town: '#d6ecfb', room: '#f7e6dc', park: '#cbeed6', studio: '#efe8fb', volcano: '#472a30', forest: '#cbe8c8', ocean: '#a8dcff', space: '#0e142e', snow: '#d9eeff', desert: '#ffe5b8' };
const sets = {};
Object.keys(SX).forEach(k => { sets[k] = new THREE.Group(); sets[k].position.x = SX[k]; scene.add(sets[k]); });
const clouds = [];

// 1. track
{
  const g = sets.track; g.add(ground(60, '#bfe7a5'));
  const tr = box(7, 0.05, 80, '#f2a07b'); tr.position.set(0, 0.02, -20); tr.receiveShadow = true; g.add(tr);
  for (const x of [-3.5, -1.75, 1.75, 3.5]) { const l = box(0.12, 0.06, 80, '#fff6ee'); l.position.set(x, 0.05, -20); g.add(l); }
  const z = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.16, 16, 48), clay('#fffaf2')); z.rotation.x = -Math.PI / 2; z.scale.set(1, 1.5, 1); z.position.set(0, 0.09, 0); g.add(z);
  for (const s of [-1, 1]) { g.add(tree(s * 5.5, -3, 1.3)); g.add(tree(s * 7.5, 1, 1.1, '#9fd8a6')); }
  [[-5, 9, -14, 1.1], [4, 7, -18, 1.4]].forEach(a => { const c = cloud(...a); clouds.push(c); g.add(c); });
}
// 2. stage
{
  const g = sets.stage; g.add(ground(70, '#fbeed8'));
  const podCols = ['#9cc9f5', '#9fe0b5', '#ffe08a', '#ff9fa0'];
  [-4.5, -1.5, 1.5, 4.5].forEach((px, i) => g.add(podium(px, podCols[i], '#ffffff')));
  [['#ffb3c6', 14], ['#ffd6a5', 12], ['#fdffb6', 10]].forEach(([c, r]) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.65, 12, 64, Math.PI), clay(c)); t.position.set(0, 0, -14); t.castShadow = false; g.add(t); });
  for (const s of [-1, 1]) { g.add(tree(s * 5, -5, 1.4, '#9fd8a6')); g.add(tree(s * 8.5, -4, 1.2)); }
}
// 3. town
{
  const g = sets.town; g.add(ground(70, null, (() => { const t = cobbleTex(); t.repeat.set(14, 14); return t; })()));
  [[-7, 2.6, 3.4, 2.6, '#ffd6cc', '#ff9a8b', '#7aa7d8'], [-3.2, 3.0, 4.4, 2.6, '#cfe9ff', '#8ab4f8', '#ffb3a0'], [1.0, 2.8, 3.2, 2.6, '#ffe9a8', '#ffb86b', '#8fcf9a'], [5.2, 3.0, 3.8, 2.6, '#d6f2d0', '#7ccf9b', '#c9a7ff']].forEach(([x, w, h, d, a, b, c]) => g.add(house(x, -5.5, w, h, d, a, b, c)));
  g.add(tree(-5.8, -2.2, 1.1), tree(6.2, -2.6, 1.2));
  [[-6, 9, -14, 1.2], [4, 8, -16, 1.4]].forEach(a => { const c = cloud(...a); clouds.push(c); g.add(c); });
}
// 4. room
{
  const g = sets.room; g.add(ground(40, '#f3d8c7'));
  add(g, box(14, 8, 0.4, '#ffeede'), 0, 4, -4.5);
  add(g, box(2.8, 2.0, 0.2, '#bfe6ff'), -3.2, 4.2, -4.25);
  add(g, box(3.4, 0.18, 1.4, '#d9a77e'), 2.8, 1.2, -2.6);
  for (const dx of [-1.4, 1.4]) add(g, cyl(0.08, 0.08, 1.2, '#b98962', 12), 2.8 + dx, 0.6, -2.6);
  add(g, box(0.9, 0.6, 0.08, '#475569'), 2.8, 1.65, -2.6);
  add(g, sph(0.45, '#8fd19e'), -3.6, 0.9, -2.6); add(g, cyl(0.32, 0.25, 0.6, '#e0906b', 14), -3.6, 0.3, -2.6);
}
// 5. park
{
  const g = sets.park; g.add(ground(60, '#a8e09e'));
  const pond = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), clay('#9cd8f7')); pond.rotation.x = -Math.PI / 2; pond.position.set(2.8, 0.02, -4.5); g.add(pond);
  add(g, box(2.6, 0.14, 0.7, '#d49a6a'), -2.8, 0.65, -2.6);
  add(g, box(2.6, 0.6, 0.12, '#d49a6a'), -2.8, 1.05, -2.95);
  for (const [x, z, s] of [[-5, -4, 1.5], [5.5, -3.5, 1.4], [0, -7, 1.8]]) g.add(tree(x, z, s));
}
// 6. studio
{
  const g = sets.studio; g.add(ground(50, '#e6dcf9'));
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.2, 48), clay('#ffffff')); ped.position.set(0, 0.1, 0); g.add(ped);
  [[-3.2, 3.2, -3, '#ffd166'], [3.3, 2.8, -3.5, '#ff8fa3'], [-2.6, 1.4, -4, '#8ecbff'], [2.8, 4.2, -4, '#a5e8b0']].forEach(([x, y, z, c]) => add(g, sph(0.35, c), x, y, z));
}
// 7. volcano
{
  const g = sets.volcano; g.add(ground(70, '#785a58'));
  const volc = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 6.8, 6.2, 32), clay('#8d6e6c'));
  volc.position.set(0, 3.1, -10); g.add(volc);
  const crater = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 32), glowMat('#ff6b35', '#ff4500', 1.6));
  crater.position.set(0, 6.15, -10); g.add(crater);
  const lavaStream = box(0.9, 5.5, 0.4, '#ff6b35'); lavaStream.material = glowMat('#ff6b35', '#ff5722', 1.2);
  lavaStream.rotation.x = 0.55; lavaStream.position.set(0, 3.2, -7.2); g.add(lavaStream);
  for (const [x, z, r] of [[-4, -3, 0.6], [4.5, -4, 0.8], [-3.2, -5.5, 0.5]]) add(g, sph(r, '#6e5656', 1.2, 0.7, 1), x, r * 0.4, z);
}
// 8. forest
{
  const g = sets.forest; g.add(ground(70, '#88c98a'));
  for (const [x, z, s] of [[-5.5, -3.5, 1.4], [-3, -6, 1.7], [0, -8, 1.9], [3.2, -5.5, 1.6], [5.8, -3.5, 1.3], [-7, -7, 1.5], [7, -7, 1.5]]) {
    g.add(pineTree(x, z, s, '#5ea872'));
  }
  [[-4, 8, -14, 1.1], [5, 9, -15, 1.3]].forEach(a => { const c = cloud(...a); clouds.push(c); g.add(c); });
}
// 9. ocean
let oceanBoat = null;
{
  const g = sets.ocean; g.add(ground(80, '#6ec6f5'));
  // sandy island in foreground for characters to stand on
  const isl = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 0.35, 40), clay('#ffe4a8')); isl.position.set(0, 0.12, 0); g.add(isl);
  // small boat in background
  const boat = new THREE.Group();
  add(boat, box(2.2, 0.5, 1.0, '#d99058'), 0, 0.3, 0);
  add(boat, cyl(0.05, 0.05, 1.8, '#8b5a2b', 10), 0, 1.2, 0);
  add(boat, cone(0.7, 1.3, '#ffffff', 4), 0.2, 1.4, 0);
  boat.position.set(3.5, 0.0, -7); g.add(boat); oceanBoat = boat;
  [[-5, 9, -15, 1.2], [5, 8, -17, 1.4]].forEach(a => { const c = cloud(...a); clouds.push(c); g.add(c); });
}
// 10. space
let spacePlanet = null;
{
  const g = sets.space;
  const r = rng(42);
  for (let i = 0; i < 65; i++) {
    const st = new THREE.Mesh(new THREE.SphereGeometry(0.06 + r() * 0.06, 8, 8), glowMat('#ffffff', '#fff7cc', 1.4));
    st.position.set((r() - 0.5) * 28, 1 + r() * 14, -8 - r() * 18); g.add(st);
  }
  const planet = new THREE.Group();
  add(planet, sph(2.2, '#f5a673'), 0, 0, 0);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.28, 12, 48), clay('#ffe29a'));
  ring.rotation.x = 1.2; ring.rotation.y = 0.3; planet.add(ring);
  planet.position.set(3.5, 4.5, -13); g.add(planet); spacePlanet = planet;
  const moon = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.3, 40), clay('#cfd8e3')); moon.position.set(0, -0.1, 0); g.add(moon);
}
// 11. snow
{
  const g = sets.snow; g.add(ground(70, '#eef7ff'));
  g.add(hill(-6, -16, 7, '#ffffff'), hill(6, -18, 8, '#e3f1ff'));
  for (const [x, z, s] of [[-5, -4, 1.4], [5, -4, 1.5], [-2.5, -7, 1.3], [3, -8, 1.6]]) g.add(pineTree(x, z, s, '#76b59c', true));
}
// 12. desert
{
  const g = sets.desert; g.add(ground(70, '#f7d294'));
  g.add(hill(-7, -15, 7, '#f2c179'), hill(7, -17, 8, '#f5ca86'));
  for (const [x, z] of [[-4, -3.5], [4.5, -4.5]]) {
    const cact = new THREE.Group();
    add(cact, cap(0.22, 1.4, '#6ebc78'), 0, 0.9, 0);
    add(cact, cap(0.15, 0.6, '#6ebc78'), 0.35, 1.1, 0);
    cact.position.set(x, 0, z); g.add(cact);
  }
}

// ---------- 8 Dynamic Particle / Weather FX ----------
const pool = [];
const pcols = ['#ffd166', '#ff8fa3', '#8ecbff', '#a5e8b0', '#c9a7ff', '#ffffff'];
for (let i = 0; i < 80; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: pcols[i % 6] }));
  m.visible = false; scene.add(m); pool.push(m);
}
function runFX(fx, t0, t, cx, cz) {
  if (!fx || fx === 'none') return;
  const s = Math.max(0, t - t0);
  const r = rng(Math.floor(t0 * 100) + 7);
  for (let i = 0; i < pool.length; i++) {
    const m = pool[i]; m.visible = true;
    if (fx === 'sparkles') {
      const a = r() * Math.PI * 2, v = 0.8 + r() * 1.6;
      m.material.color.set(pcols[i % 6]);
      m.position.set(cx + Math.cos(a) * v * s * 1.2, 2.4 + Math.sin(a) * v * s, cz + 0.8);
      m.scale.setScalar(Math.max(0.01, 1 - s / 1.4));
      if (s > 1.4) m.visible = false;
    } else if (fx === 'confetti') {
      const px = cx + (r() - 0.5) * 4.2, vy = -0.8 - r() * 1.2;
      m.material.color.set(pcols[i % 6]);
      m.position.set(px + Math.sin(s * 3 + i) * 0.25, 4.6 + vy * s, cz + (r() - 0.5) * 2 + 1);
      m.scale.set(1.5, 0.7, 1); m.rotation.set(s * 6 + i, s * 4, i);
    } else if (fx === 'fire' || fx === 'lava') {
      const cycle = (s * (0.9 + r() * 0.8) + r() * 2) % 2.2;
      const spread = fx === 'lava' ? 2.5 : 6.0;
      m.material.color.set(['#ff4500', '#ff7b00', '#ffd000'][i % 3]);
      m.position.set(cx + (r() - 0.5) * spread + Math.sin(s * 5 + i) * 0.2, (fx === 'lava' ? 3.5 : 0.2) + cycle * 2.2, cz - 3 - r() * 5);
      m.scale.setScalar(Math.max(0.2, (1.8 - cycle * 0.7) * (fx === 'lava' ? 1.8 : 1.4)));
    } else if (fx === 'smoke') {
      const cycle = (s * 0.5 + r() * 3) % 3.0;
      m.material.color.set(['#8c8c8c', '#a8a8a8', '#6e6e6e'][i % 3]);
      m.position.set(cx + (r() - 0.5) * 5 + Math.sin(s * 2 + i) * 0.3, 0.5 + cycle * 1.8, cz - 3 - r() * 5);
      m.scale.setScalar(1.5 + cycle * 1.2);
    } else if (fx === 'rain' || fx === 'snow') {
      const spd = fx === 'rain' ? 4.5 : 1.3;
      const cycle = (s * spd + r() * 5) % 5.0;
      m.material.color.set(fx === 'rain' ? '#7cc4ff' : '#ffffff');
      m.position.set(cx + (r() - 0.5) * 7, 5.5 - cycle * 1.1, cz + (r() - 0.5) * 4);
      m.scale.set(fx === 'rain' ? 0.3 : 0.9, fx === 'rain' ? 2.2 : 0.9, 0.3);
    } else if (fx === 'bubbles') {
      const cycle = (s * 0.8 + r() * 4) % 4.0;
      m.material.color.set('#d4f1ff');
      m.position.set(cx + (r() - 0.5) * 6 + Math.sin(s * 3 + i) * 0.2, 0.2 + cycle * 1.3, cz + (r() - 0.5) * 4);
      m.scale.setScalar(0.8 + (i % 3) * 0.3);
    }
  }
}

// ---------- Actors ----------
const girl = makeKid({ skin: '#ffd9bd', hair: '#5a3a2e', shirt: '#ff9fb8', pants: '#8fb8e8', girl: true, accent: '#ffd166', seed: 0.3 });
const boy = makeKid({ skin: '#f3c9a6', hair: '#3a2a26', shirt: '#7fb9f2', pants: '#e9d8b4', seed: 1.4 });
scene.add(girl.root, boy.root);
const actorsMap = { girl, boy };

const TL = await (await fetch('timeline.json')).json();
const SB = await (await fetch('storyboard.json')).json();
const el = id => document.getElementById(id);
el('badge').firstChild.textContent = SB.badge || 'Video 3D Edukasi';

// Custom unlimited-location 3D backdrop + shadow catcher floor
const bgTexMap = {};
const texLoader = new THREE.TextureLoader();
await Promise.all((SB.scenes || []).map(async (sc) => {
  if (sc.bg_image) {
    try {
      const tex = await texLoader.loadAsync(sc.bg_image);
      tex.colorSpace = THREE.SRGBColorSpace;
      bgTexMap[sc.bg_image] = tex;
    } catch (_) {}
  }
}));

const bgBackdropGroup = new THREE.Group();
const bgPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(14.5, 25.8),
  new THREE.MeshBasicMaterial({ color: '#ffffff' })
);
bgPlane.position.set(0, 4.2, -9.5);
const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(20, 20),
  new THREE.ShadowMaterial({ opacity: 0.28 })
);
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = 0.01;
shadowFloor.receiveShadow = true;
bgBackdropGroup.add(bgPlane, shadowFloor);
bgBackdropGroup.visible = false;
scene.add(bgBackdropGroup);

const popShow = (e, t0, t1, t, dy = 40) => {
  if (t < t0 || t > t1) { e.style.opacity = 0; return false; }
  const p = eob((t - t0) / 0.38), o = clamp((t - t0) / 0.12) * clamp((t1 - t) / 0.15);
  e.style.opacity = o;
  e.style.transform = `translateY(${(1 - p) * dy}px) scale(${0.6 + 0.4 * p})`;
  return true;
};

function actionPose(action, lt, e, baseX, baseRy) {
  const w = Math.sin(lt * 14);
  const P = { x: baseX, y: 0, z: 0, ry: baseRy, mouth: e, bounce: 0.02 * Math.sin(lt * 3) };
  switch (action) {
    case 'walk': Object.assign(P, { walk: lt * 8, walkAmt: 1, x: lerp(baseX - 1.2, baseX, eio(clamp(lt / 1.4))) }); break;
    case 'jump': Object.assign(P, { y: Math.abs(Math.sin(lt * 5)) * 0.55, aR: [0, 2.7], aL: [0, 2.7] }); break;
    case 'wave': Object.assign(P, { aR: [0.1, 2.5 + 0.35 * w], aL: [0, 0.2], hz: 0.12 * Math.sin(lt * 6), bounce: 0.05 * e }); break;
    case 'point': Object.assign(P, { aR: [0.1, 1.6 + 0.08 * Math.sin(lt * 6)], aL: [0, 0.2], hy: 0.25 }); break;
    case 'think': Object.assign(P, { aR: [0, 0.95 + 0.1 * Math.sin(lt * 4)], aL: [0, 0.95], hy: 0.35 * Math.sin(lt * 2.2), hz: 0.12 }); break;
    case 'bow': Object.assign(P, { aR: [1.15, -0.72], aL: [1.15, -0.72], bow: 0.32 * Math.sin(clamp(lt / 1.4) * Math.PI), hx: 0.2 * Math.sin(clamp(lt / 1.4) * Math.PI) }); break;
    case 'cheer': Object.assign(P, { y: Math.abs(Math.sin(lt * 5.2)) * 0.4, aR: [0, 2.8], aL: [0, 2.8] }); break;
    case 'float': Object.assign(P, { y: 0.45 + 0.25 * Math.sin(lt * 2.5), hz: 0.15 * Math.sin(lt * 1.8), aR: [0.4, 1.2 + 0.2 * Math.sin(lt * 3)], aL: [0.4, 1.2 - 0.2 * Math.sin(lt * 3)] }); break;
    case 'talk': Object.assign(P, { aR: [0.7, 0.5 + 0.2 * Math.sin(lt * 8)], aL: [0.5, 0.4], bounce: 0.05 * e }); break;
    default: Object.assign(P, { aR: [0, 0.2], aL: [0, 0.2] });
  }
  return P;
}

function update(t) {
  Object.values(sets).forEach(s => s.visible = false);
  clouds.forEach(c => c.position.x = c.userData.x0 + t * 0.35);
  if (oceanBoat) { oceanBoat.position.y = Math.sin(t * 2.5) * 0.12; oceanBoat.rotation.z = Math.sin(t * 2) * 0.06; }
  if (spacePlanet) { spacePlanet.rotation.y = t * 0.25; }
  for (const m of pool) m.visible = false;
  pose(girl, { x: 999, y: -50, z: 0 }, t);
  pose(boy, { x: 999, y: -50, z: 0 }, t);

  el('card').style.opacity = 0; el('mean').style.opacity = 0;
  el('bubble').style.opacity = 0; el('title').style.opacity = 0;

  let activeIdx = TL.scenes.length - 1;
  for (let i = 0; i < TL.scenes.length; i++) {
    if (t >= TL.scenes[i].start && t < TL.scenes[i].end) { activeIdx = i; break; }
  }
  const tl = TL.scenes[activeIdx];
  const sc = SB.scenes[activeIdx];
  const setKey = SX[sc.set] !== undefined ? sc.set : 'studio';
  const customTex = sc.bg_image ? bgTexMap[sc.bg_image] : null;
  let x0 = SX[setKey];
  if (customTex) {
    bgBackdropGroup.visible = true;
    bgBackdropGroup.position.x = x0;
    bgPlane.material.map = customTex;
    bgPlane.material.needsUpdate = true;
  } else {
    bgBackdropGroup.visible = false;
    sets[setKey].visible = true;
  }
  const lt = Math.max(0, t - tl.start);
  const dur = Math.max(0.1, tl.end - tl.start);
  const p = clamp(lt / dur);

  let env = 0;
  if (t >= tl.speech_start && t <= tl.speech_start + tl.speech_dur) {
    env = tl.env[Math.floor((t - tl.speech_start) * TL.fps)] || 0;
  }

  const actors = sc.actors && sc.actors.length ? sc.actors : [{ who: 'girl', action: 'talk', x: 0, ry: 0 }];
  for (const a of actors) {
    const k = actorsMap[a.who] || girl;
    const isSpeaker = (a.who === (sc.speaker || actors[0].who));
    const P = actionPose(a.action || 'talk', lt, isSpeaker ? env : 0, x0 + (a.x || 0), a.ry || 0);
    if (setKey === 'stage') P.y += 0.5;
    if (setKey === 'ocean') P.y += 0.28;
    if (lt < 0.35) P.s = eob(lt / 0.35);
    pose(k, P, t);
  }

  const fx = sc.fx || (sc.confetti ? 'confetti' : (sc.sparkles ? 'sparkles' : 'none'));
  runFX(fx, tl.start, t, x0, 0);

  const focus = new THREE.Vector3(x0, 1.5, 0);
  const cam = sc.camera || 'medium';
  if (cam === 'wide') camera.position.set(x0, 1.9, lerp(12.2, 10.8, eio(p)));
  else if (cam === 'closeup') camera.position.set(x0, 1.55, lerp(6.8, 5.8, eio(p)));
  else if (cam === 'pan_left') camera.position.set(x0 + lerp(1.5, -1.2, eio(p)), 1.65, 8.8);
  else if (cam === 'pan_right') camera.position.set(x0 + lerp(-1.5, 1.2, eio(p)), 1.65, 8.8);
  else if (cam === 'zoom_in') camera.position.set(x0 + 0.3 * Math.sin(t), 1.6, lerp(9.4, 6.8, eio(p)));
  else camera.position.set(x0 + 0.25 * Math.sin(t * 0.8), 1.65, lerp(9.0, 8.0, eio(p)));

  const col = sc.accent_color || '#3f8cff';
  const ov = sc.overlay_type || 'none';
  if (ov === 'title' && sc.title_text) {
    el('title').innerHTML = sc.title_text.replace(/\n/g, '<br>');
    popShow(el('title'), tl.start + 0.08, tl.end - 0.08, t);
  } else if (ov === 'card') {
    el('card').style.setProperty('--c', col);
    el('mean').style.setProperty('--c', col);
    el('latin').textContent = sc.card_main || '';
    el('cyr').textContent = sc.card_sub || '';
    popShow(el('card'), tl.start + 0.08, tl.end - 0.08, t);
    if (sc.card_meaning) {
      el('mean').firstChild.textContent = sc.card_meaning;
      popShow(el('mean'), tl.start + 0.35, tl.end - 0.08, t, 30);
    }
  } else if (ov === 'bubble') {
    el('bubble').style.setProperty('--c', col);
    el('bub1').textContent = sc.card_main || '';
    el('bub2').textContent = sc.card_sub || '';
    popShow(el('bubble'), tl.start + 0.08, tl.end - 0.08, t);
  }
  el('badge').style.opacity = 1;

  let f = 0;
  for (let i = 1; i < TL.scenes.length; i++) {
    f = Math.max(f, 1 - clamp(Math.abs(t - TL.scenes[i].start) / 0.14));
  }
  el('flash').style.opacity = f;

  const bg = (sc.bg_color && sc.bg_color.startsWith('#')) ? sc.bg_color : (BG[setKey] || '#d6ecfb');
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 22, 65);
  camera.lookAt(focus);
  sun.position.set(focus.x + 4, 9, focus.z + 7);
  sun.target.position.copy(focus);
}

window.renderAt = t => { update(t); renderer.render(scene, camera); return true; };
window.TOTAL = TL.total; window.FPS = TL.fps;
await document.fonts.load('900 100px Nunito', 'Салом Раҳмат Salom');
await document.fonts.ready;
window.READY = true;
if (q.get('t')) window.renderAt(parseFloat(q.get('t')));

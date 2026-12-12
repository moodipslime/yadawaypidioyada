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
const clay = (col, rough = 0.78) => matCache[col + rough] ||= new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: 0.02 });
const glowMat = (col, em, ei = 1.2) => new THREE.MeshStandardMaterial({ color: col, emissive: em, emissiveIntensity: ei, roughness: 0.35 });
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
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 200);

const hemi = new THREE.HemisphereLight('#fffdf8', '#f5ccb0', 1.65);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3dc', 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -8; sun.shadow.camera.right = 8; sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -6;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0006; sun.shadow.radius = 4;
scene.add(sun, sun.target);
const rimLight = new THREE.DirectionalLight('#bfe3ff', 1.15);
scene.add(rimLight, rimLight.target);
const warmLamp = new THREE.PointLight('#ffbe73', 0, 10, 1.5);
scene.add(warmLamp);

// ---------- Flexible 3D Cartoon Character Builder (Any Age, Gender, Outfit, Role) ----------
function makeCharacter(o, idxSeed = 0) {
  const skin = o.skin || '#ffd9bd';
  const hairCol = o.hair || '#3a2a26';
  const shirtCol = o.shirt || '#7fb9f2';
  const pantsCol = o.pants || '#334155';
  const isGirl = o.gender === 'female';
  const age = o.age || 'kid'; // kid | teen | adult | elder
  const outfit = o.outfit || 'casual'; // casual | formal_suit | robe | sport

  const root = new THREE.Group();
  const bodyScale = age === 'adult' || age === 'elder' ? 1.15 : (age === 'teen' ? 1.06 : 0.96);
  const torsoH = age === 'adult' || age === 'elder' ? 0.36 : 0.25;
  const legLen = age === 'adult' || age === 'elder' ? 0.22 : 0.12;

  const body = new THREE.Group(); body.position.y = 0.5 + (legLen - 0.12) * 1.4; root.add(body);

  // Legs with hip, knee, and ankle/foot joints
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.17, 0.5 + (legLen - 0.12) * 1.4, 0);
    add(hip, cap(0.125, legLen, pantsCol), 0, -0.1, 0);
    const knee = new THREE.Group(); knee.position.set(0, -0.22 - (legLen - 0.12) * 0.5, 0);
    add(knee, cap(0.115, legLen, pantsCol), 0, -0.08, 0);
    const foot = new THREE.Group(); foot.position.set(0, -0.18, 0);
    add(foot, sph(0.165, o.shoe || (outfit === 'formal_suit' ? '#1e293b' : '#ffffff'), 1, 0.65, 1.45), 0, -0.03, 0.06);
    knee.add(foot);
    hip.add(knee); root.add(hip);
    legs.push({ hip, knee, foot });
  }

  // Torso + Outfit details (Formal Suit + Tie, Robe, or Casual Collar)
  add(body, cap(0.33, torsoH, shirtCol), 0, 0.38 + (torsoH - 0.25) * 0.4, 0);
  add(body, sph(0.31, pantsCol, 1, 0.65, 0.9), 0, 0.02, 0);
  if (outfit === 'formal_suit') {
    add(body, box(0.22, 0.42, 0.1, '#ffffff'), 0, 0.45, 0.27); // white dress shirt V
    add(body, box(0.08, 0.32, 0.12, o.tie || '#dc2626'), 0, 0.42, 0.29); // tie!
  } else if (outfit === 'robe') {
    add(body, cyl(0.34, 0.44, 0.72, shirtCol, 24), 0, 0.12, 0); // long robe/gamis
  }
  const neckY = 0.78 + (torsoH - 0.25) * 0.8;
  add(body, cyl(0.16, 0.18, 0.12, skin, 20), 0, neckY, 0);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 10, 24), clay('#ffffff', 0.6));
  collar.rotation.x = Math.PI / 2; add(body, collar, 0, neckY - 0.06, 0);

  // Arms with shoulder, elbow, and wrist/hand joints
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.41, neckY - 0.11, 0);
    add(sh, cap(0.095, 0.12, shirtCol), 0, -0.09, 0);
    const el = new THREE.Group(); el.position.set(0, -0.2, 0);
    add(el, cap(0.088, 0.1, shirtCol), 0, -0.08, 0);
    const hand = new THREE.Group(); hand.position.set(0, -0.21, 0);
    add(hand, sph(0.115, skin, 0.95, 1.05, 0.85), 0, 0, 0);
    add(hand, sph(0.055, skin, 0.9, 1.1, 0.9), s * -0.08, 0.02, 0.05);
    el.add(hand); sh.add(el); body.add(sh);
    arms.push({ sh, el, hand });
  }

  // Head
  const hp = new THREE.Group(); hp.position.set(0, neckY + 0.05, 0); body.add(hp);
  const head = new THREE.Group(); head.position.y = 0.38; hp.add(head);
  const R = 0.58;
  add(head, sph(R, skin, 1.02, 0.96, 0.98, 44, 32), 0, 0, 0);
  for (const s of [-1, 1]) {
    add(head, sph(0.105, skin, 0.5, 1, 1), s * 0.58, -0.02, 0);
    add(head, sph(0.05, '#f2a294', 0.4, 0.7, 0.7), s * 0.56, -0.02, 0.02);
  }
  add(head, sph(0.052, '#f0ad8d', 1.1, 0.85, 1.1), 0, -0.06, 0.585);

  const eyes = [], pupils = [], lids = [], brows = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * 0.21, 0.05, 0.49);
    const sclera = sph(0.115, '#ffffff', 0.95, 1.15, 0.55); sclera.material = clay('#ffffff', 0.2); eg.add(sclera);
    const pg = new THREE.Group(); pg.position.set(0, 0, 0.055);
    const iris = sph(0.072, o.eyeCol || '#4a2c1d', 0.95, 1.15, 0.4); iris.material = clay(o.eyeCol || '#4a2c1d', 0.2); pg.add(iris);
    const pup = sph(0.044, '#111111', 0.95, 1.15, 0.4); pup.position.z = 0.022; pg.add(pup);
    const glint = sph(0.022, '#ffffff'); glint.material = glowMat('#ffffff', '#ffffff', 1.4); glint.position.set(0.024, 0.032, 0.036); pg.add(glint);
    eg.add(pg); pupils.push(pg);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.122, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), clay(skin, 0.8));
    lid.scale.set(0.98, 1.16, 0.62); lid.rotation.x = -1.35; eg.add(lid); lids.push(lid);
    head.add(eg); eyes.push(eg);

    const br = cap(0.02, 0.12, hairCol);
    br.rotation.z = Math.PI / 2 + s * -0.12; br.position.set(s * 0.21, 0.23, 0.52);
    head.add(br); brows.push(br);
    const ch = sph(0.105, '#ff90a0', 1.1, 0.65, 0.25); ch.position.set(s * 0.35, -0.11, 0.46); ch.rotation.y = s * 0.68; head.add(ch);
  }

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.018, 10, 24, Math.PI), clay('#7a2b34'));
  smile.rotation.z = Math.PI; smile.position.set(0, -0.15, 0.55); head.add(smile);
  const mouth = sph(0.08, '#6e1d26', 1.2, 1, 0.45); mouth.position.set(0, -0.2, 0.535); head.add(mouth);
  const teeth = box(0.1, 0.035, 0.04, '#ffffff'); teeth.position.set(0, 0.04, 0.025); mouth.add(teeth);
  const tongue = sph(0.052, '#ff8598', 1.2, 0.55, 0.4); tongue.position.set(0, -0.045, 0.02); mouth.add(tongue);

  // Glasses (optional)
  const glasses = new THREE.Group();
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 8, 24), clay('#1e293b', 0.3));
    rim.position.set(s * 0.21, 0.05, 0.57); glasses.add(rim);
  }
  add(glasses, box(0.14, 0.02, 0.02, '#1e293b'), 0, 0.06, 0.57);
  glasses.visible = !!o.glasses; head.add(glasses);

  // Beard / Mustache (optional)
  const beard = new THREE.Group();
  add(beard, sph(0.24, hairCol, 1.3, 0.7, 0.7), 0, -0.34, 0.36);
  beard.visible = !!o.beard; head.add(beard);

  // Hair
  const hairGrp = new THREE.Group(); head.add(hairGrp);
  if (o.hair_style !== 'bald') {
    const cap1 = new THREE.Mesh(new THREE.SphereGeometry(0.625, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), clay(hairCol));
    cap1.rotation.x = -0.5; cap1.castShadow = true; hairGrp.add(cap1);
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.19;
      add(hairGrp, sph(0.14, hairCol, 1, 1.15, 0.8), x, 0.4 - Math.abs(x) * 0.25, 0.43 + (0.2 - Math.abs(x) * 0.25) * 0.4);
    }
    if (isGirl) {
      for (const s of [-1, 1]) {
        add(hairGrp, sph(0.2, hairCol), s * 0.62, 0.02, -0.08);
        add(hairGrp, sph(0.14, hairCol, 1, 1.2, 1), s * 0.7, -0.22, -0.08);
      }
    } else {
      add(hairGrp, sph(0.13, hairCol, 1, 1.3, 1), 0.08, 0.64, 0.12);
    }
  }

  // Hats
  const hats = {};
  const kopiah = new THREE.Group();
  add(kopiah, cyl(0.38, 0.44, 0.34, '#22262e', 32), 0, 0.58, -0.04);
  add(kopiah, cyl(0.39, 0.39, 0.05, '#d4af37', 32), 0, 0.45, -0.04);
  kopiah.rotation.x = -0.12; kopiah.visible = false; head.add(kopiah); hats.kopiah = kopiah;

  const hijab = new THREE.Group();
  const hShell = new THREE.Mesh(new THREE.SphereGeometry(0.64, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.54), clay(o.hijab_color || '#f9a8d4'));
  hShell.rotation.x = -0.35; hijab.add(hShell);
  const hSideL = sph(0.24, o.hijab_color || '#f9a8d4', 0.65, 1.3, 0.9); hSideL.position.set(-0.48, -0.15, -0.05); hijab.add(hSideL);
  const hSideR = sph(0.24, o.hijab_color || '#f9a8d4', 0.65, 1.3, 0.9); hSideR.position.set(0.48, -0.15, -0.05); hijab.add(hSideR);
  add(hijab, cyl(0.42, 0.56, 0.48, o.hijab_color || '#f9a8d4', 24), 0, -0.45, -0.08);
  hijab.visible = false; head.add(hijab); hats.hijab = hijab;

  const capHat = new THREE.Group();
  capHat.add(new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), clay('#ef4444')));
  add(capHat, box(0.6, 0.06, 0.5, '#ef4444'), 0, 0.05, 0.55);
  capHat.position.set(0, 0.25, 0); capHat.rotation.x = -0.15; capHat.visible = false; head.add(capHat); hats.cap = capHat;

  const astro = new THREE.Group();
  astro.add(new THREE.Mesh(new THREE.SphereGeometry(0.76, 32, 24), new THREE.MeshStandardMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.45, roughness: 0.1 })));
  const ringA = add(astro, new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 12, 32), clay('#94a3b8')), 0, -0.5, 0);
  ringA.rotation.x = Math.PI / 2; astro.visible = false; head.add(astro); hats.astronaut = astro;

  const crown = new THREE.Group();
  add(crown, cyl(0.28, 0.24, 0.22, '#fbbf24', 8), 0, 0.68, 0);
  crown.visible = false; head.add(crown); hats.crown = crown;

  body.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  root.traverse(m => { if (m.isMesh) { m.castShadow = true; } });
  return { root, body, hp, head, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], eyes, pupils, lids, brows, smile, mouth, hairGrp, hats, glasses, beard, baseScale: bodyScale, legOffset: (legLen - 0.12) * 1.4, seed: idxSeed * 1.1 };
}

function pose(k, P, t) {
  const wa = P.walkAmt || 0, ph = P.walk || 0;
  k.root.position.set(P.x || 0, P.y || 0, P.z || 0);
  k.root.rotation.set(P.rx || 0, P.ry || 0, P.rz || 0);
  k.root.scale.setScalar((P.s === undefined ? 1 : P.s) * k.baseScale);

  k.legR.hip.rotation.x = Math.sin(ph) * 0.85 * wa + (P.sit ? -1.1 : 0);
  k.legL.hip.rotation.x = -Math.sin(ph) * 0.85 * wa + (P.sit ? -1.1 : 0);
  k.legR.knee.rotation.x = Math.max(0, -Math.cos(ph)) * 0.7 * wa + (P.sit ? 1.1 : 0);
  k.legL.knee.rotation.x = Math.max(0, Math.cos(ph)) * 0.7 * wa + (P.sit ? 1.1 : 0);
  k.legR.foot.rotation.x = (P.footR || 0) - Math.sin(ph) * 0.25 * wa;
  k.legL.foot.rotation.x = (P.footL || 0) + Math.sin(ph) * 0.25 * wa;

  const sq = P.sq || 0;
  const breath = Math.sin(t * 2.8 + k.seed) * 0.018;
  k.body.position.y = 0.5 + k.legOffset + (P.bounce || 0) + Math.abs(Math.sin(ph)) * 0.08 * wa - sq * 0.22;
  k.body.scale.set(1 + sq * 0.3 + breath, 1 - sq * 0.25 - breath * 0.5, 1 + sq * 0.3 + breath);
  k.body.rotation.set(P.bow || 0, P.twist || 0, P.lean || 0);

  const aR = P.aR || [0, 0.14], aL = P.aL || [0, 0.14];
  const sw = Math.sin(ph) * 0.9 * wa;
  k.armR.sh.rotation.set(-aR[0] - sw, 0, aR[1]);
  k.armL.sh.rotation.set(-aL[0] + sw, 0, -aL[1]);
  k.armR.el.rotation.set(-(P.eR || 0.25), 0, 0);
  k.armL.el.rotation.set(-(P.eL || 0.25), 0, 0);
  k.armR.hand.rotation.set(P.wRx || 0, 0, P.wRz || 0);
  k.armL.hand.rotation.set(P.wLx || 0, 0, P.wLz || 0);
  k.hp.rotation.set(P.hx || 0, P.hy || 0, P.hz || 0);

  const expr = P.expr || 'happy';
  const blink = ((t * 0.9 + k.seed) % 3.1) < 0.13 ? 1.0 : 0.0;
  const lidClose = blink > 0.5 ? 0.1 : (expr === 'sleepy' || expr === 'sad' ? -0.35 : (expr === 'surprised' ? -1.55 : -1.25));
  for (const l of k.lids) l.rotation.x = lidClose;
  const lx = P.lookX !== undefined ? P.lookX : Math.sin(t * 1.3 + k.seed) * 0.018;
  const ly = P.lookY !== undefined ? P.lookY : (expr === 'sleepy' ? -0.015 : 0.0);
  for (const p of k.pupils) p.position.set(lx, ly, 0.055);
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1;
    k.brows[i].position.y = expr === 'surprised' || expr === 'excited' ? 0.27 : (expr === 'sleepy' ? 0.20 : 0.23);
    k.brows[i].rotation.z = Math.PI / 2 + s * (expr === 'sad' || expr === 'sleepy' ? 0.22 : (expr === 'angry' ? -0.26 : (expr === 'curious' && i === 1 ? -0.28 : -0.12)));
  }

  Object.values(k.hats).forEach(h => h.visible = false);
  k.hairGrp.visible = true;
  if (P.hat && k.hats[P.hat]) {
    k.hats[P.hat].visible = true;
    if (P.hat === 'hijab') k.hairGrp.visible = false;
  }

  const m = clamp(P.mouth || 0);
  k.mouth.visible = m > 0.08 || expr === 'surprised';
  k.smile.visible = !k.mouth.visible;
  if (expr === 'surprised' && m <= 0.08) k.mouth.scale.set(0.75, 1.1, 0.45);
  else k.mouth.scale.set(1.0 + 0.4 * m, 0.25 + 1.35 * m, 0.45);
}

// ---------- Rich 3D Foreground Props (All Domains) ----------
const propsGroup = new THREE.Group();
scene.add(propsGroup);
const propModels = {};

{ const g = new THREE.Group(); add(g, box(2.6, 0.45, 1.85, '#d9a77e'), 0, 0.22, 0); add(g, box(2.4, 0.3, 1.7, '#fffaf0'), 0, 0.56, 0); add(g, box(0.28, 1.1, 1.85, '#b98962'), -1.2, 0.55, 0); add(g, box(0.6, 0.2, 0.95, '#ffffff'), -0.8, 0.8, 0); add(g, box(1.5, 0.34, 1.74, '#93c5fd'), 0.4, 0.62, 0); add(g, box(0.75, 0.75, 0.75, '#c48f65'), -1.8, 0.37, -0.35); add(g, cyl(0.06, 0.12, 0.35, '#64748b', 14), -1.8, 0.92, -0.35); const shade = cone(0.28, 0.32, '#fef08a', 20); shade.material = glowMat('#fef08a', '#fbbf24', 1.2); add(g, shade, -1.8, 1.18, -0.35); g.visible = false; propsGroup.add(g); propModels.bed = g; }
{ const g = new THREE.Group(); add(g, cyl(1.3, 1.3, 0.12, '#e2b185', 36), 0, 0.95, 0); add(g, cyl(0.16, 0.28, 0.95, '#b98962', 18), 0, 0.47, 0); for (const [px, pz] of [[-0.55, 0.22], [0.55, 0.22]]) { add(g, cyl(0.3, 0.24, 0.05, '#ffffff', 24), px, 1.03, pz); add(g, sph(0.15, '#fef9c3', 1, 0.65, 1), px, 1.09, pz); add(g, sph(0.08, '#ea580c', 1.2, 0.8, 0.9), px + 0.08, 1.12, pz); add(g, cyl(0.09, 0.08, 0.24, '#60a5fa', 16), px * 0.5, 1.13, pz - 0.32); } add(g, cyl(0.26, 0.2, 0.18, '#fb923c', 20), 0, 1.09, -0.35); g.visible = false; propsGroup.add(g); propModels.dining_table = g; }
{ const g = new THREE.Group(); add(g, box(2.3, 0.12, 1.1, '#d9a77e'), 0, 0.95, 0); for (const dx of [-1.0, 1.0]) add(g, cyl(0.07, 0.07, 0.95, '#b98962', 12), dx, 0.47, 0); add(g, box(0.74, 0.09, 0.52, '#ffffff'), 0, 1.05, 0.1); add(g, box(0.78, 0.04, 0.54, '#3b82f6'), 0, 1.02, 0.1); g.visible = false; propsGroup.add(g); propModels.study_desk = g; }
{ const g = new THREE.Group(); add(g, box(1.8, 0.04, 2.4, '#10b981'), 0, 0.02, 0); add(g, box(1.5, 0.05, 2.0, '#fbbf24'), 0, 0.025, 0); add(g, box(1.3, 0.055, 1.7, '#059669'), 0, 0.03, 0); g.visible = false; propsGroup.add(g); propModels.prayer_mat = g; }
{ const g = new THREE.Group(); add(g, box(1.1, 1.15, 0.8, '#8b5a2b'), 0, 0.58, 0); add(g, box(1.25, 0.1, 0.9, '#a67040'), 0, 1.18, 0); add(g, cyl(0.03, 0.03, 0.35, '#1e293b', 10), 0, 1.38, 0.15); add(g, sph(0.06, '#334155'), 0, 1.56, 0.15); g.visible = false; propsGroup.add(g); propModels.podium_mic = g; } // Politics / Speech!
{ const g = new THREE.Group(); add(g, box(2.4, 0.14, 0.7, '#d49a6a'), 0, 0.55, 0); add(g, box(2.4, 0.5, 0.12, '#d49a6a'), 0, 0.9, -0.3); for (const bx of [-0.95, 0.95]) add(g, cyl(0.07, 0.07, 0.55, '#8b5a2b', 10), bx, 0.27, 0); g.visible = false; propsGroup.add(g); propModels.park_bench = g; } // Romance / Social!
{ const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const log = cyl(0.1, 0.1, 1.2, '#7c5338', 10); log.rotation.z = Math.PI / 2; log.rotation.y = i * Math.PI / 4; add(g, log, 0, 0.12, 0); } const fl = cone(0.35, 0.85, '#ff7b00', 12); fl.material = glowMat('#ff7b00', '#ff4500', 1.6); add(g, fl, 0, 0.52, 0); g.visible = false; propsGroup.add(g); propModels.campfire = g; }
{ const g = new THREE.Group(); add(g, cyl(0.45, 0.5, 1.5, '#f8fafc', 24), 0, 1.0, 0); add(g, cone(0.45, 0.7, '#ef4444', 24), 0, 2.1, 0); add(g, sph(0.22, '#60a5fa'), 0, 1.2, 0.4); g.visible = false; propsGroup.add(g); propModels.rocket = g; }
{ const g = new THREE.Group(); add(g, box(0.9, 0.8, 0.9, '#f472b6'), 0, 0.4, 0); add(g, box(0.94, 0.18, 0.94, '#fbbf24'), 0, 0.8, 0); add(g, box(0.18, 0.85, 0.94, '#fbbf24'), 0, 0.42, 0); g.visible = false; propsGroup.add(g); propModels.gift_box = g; }

// ---------- World Pieces & 12 Sets ----------
function tree(x, z, s = 1, col = '#8fd19e') { const g = new THREE.Group(); add(g, cyl(0.16, 0.22, 1.1, '#a9805f', 14), 0, 0.55, 0); add(g, sph(0.85, col), 0, 1.7, 0); add(g, sph(0.6, '#a5dfb0'), 0.5, 1.4, 0.2); add(g, sph(0.55, '#7cc78d'), -0.5, 1.45, -0.1); g.position.set(x, 0, z); g.scale.setScalar(s); return g; }
function pineTree(x, z, s = 1, col = '#6ab07c', snowTop = false) { const g = new THREE.Group(); add(g, cyl(0.14, 0.2, 1.0, '#8b6347', 12), 0, 0.5, 0); add(g, cone(1.0, 1.6, col, 16), 0, 1.5, 0); add(g, cone(0.78, 1.3, col, 16), 0, 2.25, 0); add(g, cone(0.55, 1.0, snowTop ? '#ffffff' : col, 16), 0, 2.9, 0); g.position.set(x, 0, z); g.scale.setScalar(s); return g; }
function hill(x, z, r, col) { const m = sph(r, col, 1.4, 0.55, 1, 32, 20); m.position.set(x, -r * 0.1, z); m.receiveShadow = true; return m; }
function house(x, z, w, h, d, wall, roof, door) { const g = new THREE.Group(); add(g, box(w, h, d, wall), 0, h / 2, 0); const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.55, 4), clay(roof)); r.rotation.y = Math.PI / 4; r.scale.set(w / Math.max(w, d) * 1.05, 1, d / Math.max(w, d) * 1.05); add(g, r, 0, h + h * 0.27, 0); add(g, box(w * 0.22, h * 0.4, 0.1, door), -w * 0.18, h * 0.2, d / 2 + 0.03); add(g, box(w * 0.28, h * 0.22, 0.1, '#bfe6ff'), w * 0.22, h * 0.6, d / 2 + 0.03); g.position.set(x, 0, z); return g; }
function podium(x, col, top) { const g = new THREE.Group(); add(g, cyl(1.25, 1.35, 0.5, col, 48), 0, 0.25, 0); add(g, cyl(1.1, 1.1, 0.06, top, 48), 0, 0.5, 0); g.position.set(x, 0, 0); return g; }
function cobbleTex() { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#cfc6e0'; g.fillRect(0, 0, 1024, 1024); const r = rng(5); const pal = ['#e6defa', '#d6e8f7', '#f5dcd6', '#dff0dc', '#efe3c9', '#d9d0ec']; for (let y = 0; y < 1024; y += 64) for (let x = -64 + (y / 64 % 2) * 64; x < 1024; x += 128) { g.fillStyle = pal[Math.floor(r() * pal.length)]; g.beginPath(); g.roundRect(x + 5, y + 5, 118, 54, 20); g.fill(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function woodTex() { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#e6c29f'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#c99e76'; g.lineWidth = 3; for (let y = 0; y < 512; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; }
const ground = (r, col, tex) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64), tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }) : clay(col)); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m; };

const SX = { track: 0, stage: 100, town: 200, room: 300, park: 400, studio: 500, volcano: 600, forest: 700, ocean: 800, space: 900, snow: 1000, desert: 1100 };
const BG = { track: '#bfe4f6', stage: '#fdeacb', town: '#d6ecfb', room: '#f5dfd0', park: '#cbeed6', studio: '#efe8fb', volcano: '#472a30', forest: '#cbe8c8', ocean: '#a8dcff', space: '#0e142e', snow: '#d9eeff', desert: '#ffe5b8' };
const sets = {};
Object.keys(SX).forEach(k => { sets[k] = new THREE.Group(); sets[k].position.x = SX[k]; scene.add(sets[k]); });

{ const g = sets.track; g.add(ground(60, '#bfe7a5')); const tr = box(7, 0.05, 80, '#f2a07b'); tr.position.set(0, 0.02, -20); g.add(tr); const z = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.16, 16, 48), clay('#fffaf2')); z.rotation.x = -Math.PI / 2; z.position.set(0, 0.09, 0); g.add(z); for (const s of [-1, 1]) g.add(tree(s * 5.5, -3, 1.3)); }
{ const g = sets.stage; g.add(ground(70, '#fbeed8')); ['#9cc9f5', '#9fe0b5', '#ffe08a', '#ff9fa0'].forEach((c, i) => g.add(podium([-4.5, -1.5, 1.5, 4.5][i], c, '#ffffff'))); for (const s of [-1, 1]) g.add(tree(s * 5, -5, 1.4)); }
{ const g = sets.town; g.add(ground(70, null, (() => { const t = cobbleTex(); t.repeat.set(14, 14); return t; })())); [[-7, 2.6, 3.4, 2.6, '#ffd6cc', '#ff9a8b', '#7aa7d8'], [-3.2, 3.0, 4.4, 2.6, '#cfe9ff', '#8ab4f8', '#ffb3a0'], [1.0, 2.8, 3.2, 2.6, '#ffe9a8', '#ffb86b', '#8fcf9a'], [5.2, 3.0, 3.8, 2.6, '#d6f2d0', '#7ccf9b', '#c9a7ff']].forEach(([x, w, h, d, a, b, c]) => g.add(house(x, -5.5, w, h, d, a, b, c))); g.add(tree(-5.8, -2.2, 1.1), tree(6.2, -2.6, 1.2)); }
{ const g = sets.room; g.add(ground(40, null, (() => { const t = woodTex(); t.repeat.set(8, 8); return t; })())); add(g, cyl(2.6, 2.6, 0.03, '#fca5a5', 40), 0, 0.015, 0); add(g, box(14, 9, 0.4, '#fff1e6'), 0, 4.5, -4.5); add(g, box(14, 0.35, 0.45, '#d9a77e'), 0, 0.18, -4.45); add(g, box(2.8, 2.2, 0.2, '#1e293b'), -3.0, 4.3, -4.25); add(g, sph(0.32, '#fef08a'), -2.4, 4.8, -4.15); add(g, box(1.8, 1.4, 0.12, '#d9a77e'), 2.8, 4.2, -4.25); add(g, box(1.5, 1.1, 0.14, '#bfdbfe'), 2.8, 4.2, -4.23); add(g, sph(0.45, '#8fd19e'), -4.0, 0.9, -2.8); add(g, cyl(0.32, 0.25, 0.6, '#e0906b', 14), -4.0, 0.3, -2.8); }
{ const g = sets.park; g.add(ground(60, '#a8e09e')); const pond = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), clay('#9cd8f7')); pond.rotation.x = -Math.PI / 2; pond.position.set(2.8, 0.02, -4.5); g.add(pond); for (const [x, z, s] of [[-5, -4, 1.5], [5.5, -3.5, 1.4]]) g.add(tree(x, z, s)); }
{ const g = sets.studio; g.add(ground(50, '#e6dcf9')); const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.2, 48), clay('#ffffff')); ped.position.set(0, 0.1, 0); g.add(ped); }
{ const g = sets.volcano; g.add(ground(70, '#785a58')); add(g, new THREE.Mesh(new THREE.CylinderGeometry(1.8, 6.8, 6.2, 32), clay('#8d6e6c')), 0, 3.1, -10); const cr = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 32), glowMat('#ff6b35', '#ff4500', 1.6)); cr.position.set(0, 6.15, -10); g.add(cr); }
{ const g = sets.forest; g.add(ground(70, '#88c98a')); for (const [x, z, s] of [[-5.5, -3.5, 1.4], [-3, -6, 1.7], [3.2, -5.5, 1.6], [5.8, -3.5, 1.3]]) g.add(pineTree(x, z, s, '#5ea872')); }
let oceanBoat = null;
{ const g = sets.ocean; g.add(ground(80, '#6ec6f5')); const isl = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 0.35, 40), clay('#ffe4a8')); isl.position.set(0, 0.12, 0); g.add(isl); const boat = new THREE.Group(); add(boat, box(2.2, 0.5, 1.0, '#d99058'), 0, 0.3, 0); add(boat, cone(0.7, 1.3, '#ffffff', 4), 0.2, 1.4, 0); boat.position.set(3.5, 0, -7); g.add(boat); oceanBoat = boat; }
let spacePlanet = null;
{ const g = sets.space; const r = rng(42); for (let i = 0; i < 65; i++) { const st = new THREE.Mesh(new THREE.SphereGeometry(0.06 + r() * 0.06, 8, 8), glowMat('#ffffff', '#fff7cc', 1.4)); st.position.set((r() - 0.5) * 28, 1 + r() * 14, -8 - r() * 18); g.add(st); } const planet = new THREE.Group(); add(planet, sph(2.2, '#f5a673'), 0, 0, 0); const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.28, 12, 48), clay('#ffe29a')); ring.rotation.x = 1.2; planet.add(ring); planet.position.set(3.5, 4.5, -13); g.add(planet); spacePlanet = planet; add(g, new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.3, 40), clay('#cfd8e3')), 0, -0.1, 0); }
{ const g = sets.snow; g.add(ground(70, '#eef7ff')); g.add(hill(-6, -16, 7, '#ffffff'), hill(6, -18, 8, '#e3f1ff')); for (const [x, z, s] of [[-5, -4, 1.4], [5, -4, 1.5]]) g.add(pineTree(x, z, s, '#76b59c', true)); }
{ const g = sets.desert; g.add(ground(70, '#f7d294')); g.add(hill(-7, -15, 7, '#f2c179'), hill(7, -17, 8, '#f5ca86')); }

// ---------- Dynamic Particle FX ----------
const pool = [];
const pcols = ['#ffd166', '#ff8fa3', '#8ecbff', '#a5e8b0', '#c9a7ff', '#ffffff'];
for (let i = 0; i < 80; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: pcols[i % 6] })); m.visible = false; scene.add(m); pool.push(m); }
function runFX(fx, t0, t, cx, cz) {
  if (!fx || fx === 'none') return;
  const s = Math.max(0, t - t0), r = rng(Math.floor(t0 * 100) + 7);
  for (let i = 0; i < pool.length; i++) {
    const m = pool[i]; m.visible = true;
    if (fx === 'sparkles') { const a = r() * Math.PI * 2, v = 0.8 + r() * 1.6; m.material.color.set(pcols[i % 6]); m.position.set(cx + Math.cos(a) * v * s * 1.2, 2.4 + Math.sin(a) * v * s, cz + 0.8); m.scale.setScalar(Math.max(0.01, 1 - s / 1.4)); if (s > 1.4) m.visible = false; }
    else if (fx === 'confetti') { const px = cx + (r() - 0.5) * 4.2, vy = -0.8 - r() * 1.2; m.material.color.set(pcols[i % 6]); m.position.set(px + Math.sin(s * 3 + i) * 0.25, 4.6 + vy * s, cz + (r() - 0.5) * 2 + 1); m.scale.set(1.5, 0.7, 1); m.rotation.set(s * 6 + i, s * 4, i); }
    else if (fx === 'hearts') { const cycle = (s * 0.7 + r() * 3) % 3.0; m.material.color.set(['#ff6b9d', '#ff9ebb', '#f43f5e'][i % 3]); m.position.set(cx + (r() - 0.5) * 4.5 + Math.sin(s * 3 + i) * 0.2, 0.5 + cycle * 1.5, cz + (r() - 0.5) * 2); m.scale.setScalar(1.2 - cycle * 0.25); }
    else if (fx === 'fire' || fx === 'lava') { const cycle = (s * (0.9 + r() * 0.8) + r() * 2) % 2.2; m.material.color.set(['#ff4500', '#ff7b00', '#ffd000'][i % 3]); m.position.set(cx + (r() - 0.5) * (fx === 'lava' ? 2.5 : 6), (fx === 'lava' ? 3.5 : 0.2) + cycle * 2.2, cz - 3 - r() * 5); m.scale.setScalar(Math.max(0.2, (1.8 - cycle * 0.7) * 1.5)); }
    else if (fx === 'smoke') { const cycle = (s * 0.5 + r() * 3) % 3.0; m.material.color.set(['#8c8c8c', '#a8a8a8', '#6e6e6e'][i % 3]); m.position.set(cx + (r() - 0.5) * 5 + Math.sin(s * 2 + i) * 0.3, 0.5 + cycle * 1.8, cz - 3 - r() * 5); m.scale.setScalar(1.5 + cycle * 1.2); }
    else if (fx === 'rain' || fx === 'snow') { const cycle = (s * (fx === 'rain' ? 4.5 : 1.3) + r() * 5) % 5.0; m.material.color.set(fx === 'rain' ? '#7cc4ff' : '#ffffff'); m.position.set(cx + (r() - 0.5) * 7, 5.5 - cycle * 1.1, cz + (r() - 0.5) * 4); m.scale.set(fx === 'rain' ? 0.3 : 0.9, fx === 'rain' ? 2.2 : 0.9, 0.3); }
    else if (fx === 'bubbles') { const cycle = (s * 0.8 + r() * 4) % 4.0; m.material.color.set('#d4f1ff'); m.position.set(cx + (r() - 0.5) * 6 + Math.sin(s * 3 + i) * 0.2, 0.2 + cycle * 1.3, cz + (r() - 0.5) * 4); m.scale.setScalar(0.8 + (i % 3) * 0.3); }
  }
}

// ---------- Dynamic Cast Builder from SB.characters ----------
const TL = await (await fetch('timeline.json')).json();
const SB = await (await fetch('storyboard.json')).json();
const el = id => document.getElementById(id);
el('badge').firstChild.textContent = SB.badge || 'Video 3D Edukasi';

const cast = {};
const charDefs = SB.characters || {
  girl: { gender: 'female', age: 'kid', skin: '#ffd9bd', hair: '#5a3a2e', shirt: '#ff9fb8', pants: '#8fb8e8' },
  boy: { gender: 'male', age: 'kid', skin: '#f3c9a6', hair: '#3a2a26', shirt: '#7fb9f2', pants: '#e9d8b4' }
};
let seedIdx = 0;
for (const [key, spec] of Object.entries(charDefs)) {
  const ch = makeCharacter(spec, seedIdx++);
  scene.add(ch.root);
  cast[key] = ch;
}
const getActor = (who) => cast[who] || Object.values(cast)[0];

// Custom unlimited-location 3D backdrop + shadow catcher
const bgTexMap = {};
const texLoader = new THREE.TextureLoader();
await Promise.all((SB.scenes || []).map(async (sc) => {
  if (sc.bg_image) {
    try { const tex = await texLoader.loadAsync(sc.bg_image); tex.colorSpace = THREE.SRGBColorSpace; bgTexMap[sc.bg_image] = tex; } catch (_) {}
  }
}));

const bgBackdropGroup = new THREE.Group();
const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 25.8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
bgPlane.position.set(0, 4.2, -9.5);
const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.28 }));
shadowFloor.rotation.x = -Math.PI / 2; shadowFloor.position.y = 0.01; shadowFloor.receiveShadow = true;
bgBackdropGroup.add(bgPlane, shadowFloor); bgBackdropGroup.visible = false;
scene.add(bgBackdropGroup);

const popShow = (e, t0, t1, t, dy = 40) => {
  if (t < t0 || t > t1) { e.style.opacity = 0; return false; }
  const p = eob((t - t0) / 0.38), o = clamp((t - t0) / 0.12) * clamp((t1 - t) / 0.15);
  e.style.opacity = o;
  e.style.transform = `translateY(${(1 - p) * dy}px) scale(${0.6 + 0.4 * p})`;
  return true;
};

function fitText(node, text, basePx, minPx, maxLines = 2) {
  node.style.fontSize = basePx + 'px';
  node.style.whiteSpace = text.includes(' ') ? 'normal' : 'nowrap';
  node.textContent = text;
  let sz = basePx;
  while (sz > minPx && (node.scrollWidth > 840 || node.offsetHeight > sz * 1.25 * maxLines)) {
    sz -= 4;
    node.style.fontSize = sz + 'px';
  }
}

function actionPose(action, lt, e, baseX, baseZ, baseRy, expr, hat, lookX) {
  const w = Math.sin(lt * 13);
  const P = { x: baseX, y: 0, z: baseZ, ry: baseRy, mouth: e, bounce: 0.025 * Math.sin(lt * 3), expr, hat, lookX };
  switch (action) {
    case 'walk_in': { const s = clamp(lt / 1.3); Object.assign(P, { walk: lt * 9, walkAmt: s < 1 ? 1 : 0, x: lerp(baseX - 2.4, baseX, eio(s)), twist: 0.12 * Math.sin(lt * 9) * (1 - s), eR: 0.6, eL: 0.6 }); break; }
    case 'walk': Object.assign(P, { walk: lt * 8, walkAmt: 1, x: lerp(baseX - 1.2, baseX, eio(clamp(lt / 1.4))), twist: 0.1 * Math.sin(lt * 8), eR: 0.5, eL: 0.5 }); break;
    case 'run': Object.assign(P, { walk: lt * 14, walkAmt: 1.1, bow: 0.18, eR: 1.2, eL: 1.2, twist: 0.15 * Math.sin(lt * 14) }); break;
    case 'jump': { const j = Math.abs(Math.sin(lt * 4.8)); Object.assign(P, { y: j * 0.65, sq: j < 0.12 ? (0.12 - j) * 2.2 : 0, aR: [0.2, 2.7], aL: [0.2, 2.7], eR: 0.4, eL: 0.4, hx: -0.15 * j }); break; }
    case 'wave': Object.assign(P, { aR: [0.15, 2.45 + 0.35 * w], eR: 0.6 + 0.25 * w, aL: [0, 0.2], hz: 0.14 * Math.sin(lt * 5), hy: 0.15 * Math.sin(lt * 2.5), bounce: 0.05 * e }); break;
    case 'point': Object.assign(P, { aR: [0.3, 1.55 + 0.1 * Math.sin(lt * 6)], eR: 0.15, aL: [0, 0.25], hy: 0.28, twist: -0.18 }); break;
    case 'think': Object.assign(P, { aR: [1.1, 0.3], eR: 1.45, aL: [0, 0.35], eL: 0.8, hy: 0.32 * Math.sin(lt * 2), hz: 0.16, expr: expr || 'curious' }); break;
    case 'pray': Object.assign(P, { aR: [1.15, -0.55], aL: [1.15, -0.55], eR: 1.15, eL: 1.15, hx: 0.18 + 0.08 * Math.sin(lt * 3.5), bow: 0.1 }); break;
    case 'eat': { const chew = Math.max(0, Math.sin(lt * 5.5)); Object.assign(P, { sit: true, y: -0.15, aR: [0.9 + 0.5 * chew, -0.2], eR: 1.1 + 0.6 * chew, aL: [0.6, 0.2], eL: 0.8, hx: 0.12 * Math.sin(lt * 6), mouth: chew * 0.7 }); break; }
    case 'sleep': Object.assign(P, { rx: -1.35, y: 0.72, z: -0.2, aR: [0.3, 0.2], eR: 0.7, aL: [0.3, 0.2], eL: 0.7, expr: 'sleepy', hz: 0.15 * Math.sin(lt * 1.5) }); break;
    case 'read': Object.assign(P, { aR: [0.85, -0.3], aL: [0.85, -0.3], eR: 1.1, eL: 1.1, hx: 0.28 + 0.06 * Math.sin(lt * 4), hy: 0.12 * Math.sin(lt * 2) }); break;
    case 'speech_podium': Object.assign(P, { aR: [0.9, 0.35 + 0.3 * Math.sin(lt * 6)], eR: 0.8, aL: [0.6, 0.2], eL: 0.9, twist: 0.12 * Math.sin(lt * 3.5), bounce: 0.05 * e }); break;
    case 'debate': Object.assign(P, { aR: [1.0, 0.6 + 0.4 * Math.sin(lt * 9)], eR: 0.5, aL: [0.8, 0.4], eL: 0.8, lean: 0.08 * Math.sin(lt * 7), bounce: 0.06 * e }); break;
    case 'argue': Object.assign(P, { aR: [1.2, 0.8 + 0.3 * Math.sin(lt * 12)], eR: 0.4, aL: [1.1, 0.7], eL: 0.5, expr: 'angry', bounce: 0.08 * e }); break;
    case 'heart_hands': Object.assign(P, { aR: [1.3, -0.6], aL: [1.3, -0.6], eR: 1.3, eL: 1.3, wRz: 0.3, wLz: -0.3, hz: 0.12 * Math.sin(lt * 3), expr: 'happy' }); break;
    case 'sad_sit': Object.assign(P, { sit: true, y: -0.18, bow: 0.25, hx: 0.35, aR: [0.4, 0.1], aL: [0.4, 0.1], expr: 'sad' }); break;
    case 'dance': { const g = Math.sin(lt * 8); Object.assign(P, { y: Math.abs(g) * 0.14, twist: 0.22 * g, lean: 0.1 * Math.cos(lt * 4), aR: [0.5 + 0.6 * g, 1.4], aL: [0.5 - 0.6 * g, 1.4], eR: 0.9, eL: 0.9, footR: 0.2 * g, footL: -0.2 * g, expr: 'excited' }); break; }
    case 'clap': { const c = Math.abs(Math.sin(lt * 12)); Object.assign(P, { aR: [0.9, -0.5 + 0.25 * c], aL: [0.9, -0.5 + 0.25 * c], eR: 1.1, eL: 1.1, bounce: 0.04 * c, expr: 'happy' }); break; }
    case 'laugh': { const sh = Math.sin(lt * 16); Object.assign(P, { hx: -0.28 + 0.1 * sh, bow: -0.12, aR: [0.8, 0.4], aL: [0.8, 0.4], eR: 1.3, eL: 1.3, bounce: 0.05 * Math.abs(sh), mouth: 0.9, expr: 'excited' }); break; }
    case 'shock': Object.assign(P, { z: -0.3, bow: -0.15, aR: [1.3, 0.6], aL: [1.3, 0.6], eR: 1.6, eL: 1.6, hx: -0.1, expr: 'surprised' }); break;
    case 'whisper': Object.assign(P, { lean: 0.16, aR: [1.1, -0.3], eR: 1.5, hy: -0.25, hx: 0.1, expr: 'curious' }); break;
    case 'salute': Object.assign(P, { aR: [1.2, 0.4], eR: 1.7, wRx: -0.3, aL: [0, 0.15], hx: -0.05 }); break;
    case 'hug': Object.assign(P, { aR: [1.15, 0.25 + 0.1 * Math.sin(lt * 4)], aL: [1.15, 0.25 + 0.1 * Math.sin(lt * 4)], eR: 0.6, eL: 0.6, bow: 0.12, expr: 'happy' }); break;
    case 'high_five': Object.assign(P, { aR: [0.2, 2.75], eR: 0.2, wRx: -0.2, y: Math.abs(Math.sin(lt * 4)) * 0.2, expr: 'excited' }); break;
    case 'bow': Object.assign(P, { aR: [1.15, -0.72], aL: [1.15, -0.72], eR: 0.8, eL: 0.8, bow: 0.35 * Math.sin(clamp(lt / 1.4) * Math.PI), hx: 0.22 * Math.sin(clamp(lt / 1.4) * Math.PI) }); break;
    case 'cheer': Object.assign(P, { y: Math.abs(Math.sin(lt * 5.2)) * 0.45, aR: [0.1, 2.8], aL: [0.1, 2.8], eR: 0.3, eL: 0.3, expr: 'excited' }); break;
    case 'float': Object.assign(P, { y: 0.45 + 0.25 * Math.sin(lt * 2.5), hz: 0.18 * Math.sin(lt * 1.8), aR: [0.4, 1.2 + 0.2 * Math.sin(lt * 3)], aL: [0.4, 1.2 - 0.2 * Math.sin(lt * 3)] }); break;
    case 'talk': Object.assign(P, { aR: [0.75, 0.45 + 0.25 * Math.sin(lt * 7)], eR: 0.7 + 0.3 * Math.sin(lt * 7), aL: [0.55, 0.35 - 0.15 * Math.sin(lt * 5)], eL: 0.6, wRx: 0.2 * Math.sin(lt * 7), twist: 0.1 * Math.sin(lt * 4), hy: 0.14 * Math.sin(lt * 3.5), bounce: 0.06 * e }); break;
    default: Object.assign(P, { aR: [0, 0.2], aL: [0, 0.2], hz: 0.06 * Math.sin(lt * 2) });
  }
  return P;
}

function blendPose(A, B, u) {
  const numKeys = ['x','y','z','rx','ry','rz','bow','twist','lean','hx','hy','hz','eR','eL','wRx','wRz','wLx','wLz','footR','footL','bounce','sq','walk','walkAmt','mouth'];
  const out = { ...B };
  for (const k of numKeys) out[k] = lerp(A[k] || 0, B[k] || 0, u);
  const aR1 = A.aR || [0, 0.14], aR2 = B.aR || [0, 0.14];
  const aL1 = A.aL || [0, 0.14], aL2 = B.aL || [0, 0.14];
  out.aR = [lerp(aR1[0], aR2[0], u), lerp(aR1[1], aR2[1], u)];
  out.aL = [lerp(aL1[0], aL2[0], u), lerp(aL1[1], aL2[1], u)];
  return out;
}

function update(t) {
  Object.values(sets).forEach(s => s.visible = false);
  Object.values(propModels).forEach(p => p.visible = false);
  if (oceanBoat) { oceanBoat.position.y = Math.sin(t * 2.5) * 0.12; oceanBoat.rotation.z = Math.sin(t * 2) * 0.06; }
  if (spacePlanet) { spacePlanet.rotation.y = t * 0.25; }
  for (const m of pool) m.visible = false;
  for (const ch of Object.values(cast)) pose(ch, { x: 999, y: -50, z: 0 }, t);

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
  const x0 = SX[setKey];

  if (customTex) {
    bgBackdropGroup.visible = true; bgBackdropGroup.position.x = x0;
    bgPlane.material.map = customTex; bgPlane.material.needsUpdate = true;
  } else {
    bgBackdropGroup.visible = false; sets[setKey].visible = true;
  }

  if (sc.prop && propModels[sc.prop]) {
    const pm = propModels[sc.prop]; pm.visible = true;
    const defZ = sc.prop === 'bed' ? -1.4 : (sc.prop === 'dining_table' ? 0.25 : 0.4);
    pm.position.set(x0 + (sc.prop_x || 0), setKey === 'stage' ? 0.5 : 0, sc.prop_z !== undefined ? sc.prop_z : defZ);
  }

  warmLamp.intensity = (setKey === 'room' || sc.prop === 'bed') ? 2.2 : 0;
  warmLamp.position.set(x0 - 1.8, 1.5, -0.2);

  const lt = Math.max(0, t - tl.start);
  const dur = Math.max(0.1, tl.end - tl.start);
  const p = clamp(lt / dur);

  let env = 0;
  if (t >= tl.speech_start && t <= tl.speech_start + tl.speech_dur) {
    env = tl.env[Math.floor((t - tl.speech_start) * TL.fps)] || 0;
  }

  const actors = sc.actors && sc.actors.length ? sc.actors : [{ who: Object.keys(cast)[0], action: 'talk', x: 0, ry: 0 }];
  for (const a of actors) {
    const k = getActor(a.who);
    const isSpeaker = (a.who === (sc.speaker || actors[0].who));
    const lookX = actors.length > 1 ? (a.x < 0 ? 0.015 : -0.015) : undefined;
    const ax = a.x_end !== undefined ? lerp(a.x || 0, a.x_end, eio(p)) : (a.x || 0);
    const az = a.z_end !== undefined ? lerp(a.z || 0, a.z_end, eio(p)) : (a.z || 0);
    const hat = a.hat || charDefs[a.who]?.hat || 'none';

    let P;
    if (Array.isArray(a.beats) && a.beats.length) {
      let bi = 0;
      for (let i = 0; i < a.beats.length; i++) if (p >= (a.beats[i].t || 0)) bi = i;
      const cur = a.beats[bi];
      const beatLt = Math.max(0, lt - (cur.t || 0) * dur);
      P = actionPose(cur.action || 'talk', beatLt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, cur.expression || a.expression || 'happy', hat, lookX);
      if (bi > 0 && beatLt < 0.28) {
        const prev = a.beats[bi - 1];
        const prevLt = Math.max(0, lt - (prev.t || 0) * dur);
        const Pprev = actionPose(prev.action || 'talk', prevLt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, prev.expression || a.expression || 'happy', hat, lookX);
        P = blendPose(Pprev, P, eio(beatLt / 0.28));
      }
    } else {
      P = actionPose(a.action || 'talk', lt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, a.expression || sc.expression || 'happy', hat, lookX);
    }

    if (setKey === 'stage') P.y += 0.5;
    if (setKey === 'ocean') P.y += 0.28;
    if (lt < 0.35 && (P.walkAmt || 0) === 0) P.s = eob(lt / 0.35);
    pose(k, P, t);
  }

  runFX(sc.fx || 'none', tl.start, t, x0, 0);

  // Flexible Camera (supports custom cam_from/cam_to OR presets)
  const focus = new THREE.Vector3(x0, 1.48, 0);
  if (Array.isArray(sc.cam_from) && Array.isArray(sc.cam_to)) {
    camera.position.set(x0 + lerp(sc.cam_from[0], sc.cam_to[0], eio(p)), lerp(sc.cam_from[1], sc.cam_to[1], eio(p)), lerp(sc.cam_from[2], sc.cam_to[2], eio(p)));
  } else {
    const cam = sc.camera || 'medium';
    if (cam === 'wide') camera.position.set(x0 + 0.6 * Math.sin(p * Math.PI), 2.1, lerp(12.4, 10.6, eio(p)));
    else if (cam === 'closeup') camera.position.set(x0 + 0.35 * Math.sin(p * Math.PI), 1.65, lerp(7.6, 6.6, eio(p)));
    else if (cam === 'pan_left') camera.position.set(x0 + lerp(2.0, -1.6, eio(p)), 1.7, 8.8);
    else if (cam === 'pan_right') camera.position.set(x0 + lerp(-2.0, 1.6, eio(p)), 1.7, 8.8);
    else if (cam === 'zoom_in') camera.position.set(x0 + 0.5 * Math.sin(t), 1.65, lerp(9.4, 6.5, eio(p)));
    else camera.position.set(x0 + 0.8 * Math.sin(t * 0.7), 1.7 + 0.1 * Math.cos(t), lerp(9.0, 7.9, eio(p)));
  }

  const col = sc.accent_color || '#3f8cff';
  const ov = sc.overlay_type || 'none';
  if (ov === 'title' && sc.title_text) {
    el('title').innerHTML = sc.title_text.replace(/\n/g, '<br>');
    popShow(el('title'), tl.start + 0.08, tl.end - 0.08, t);
  } else if (ov === 'card') {
    el('card').style.setProperty('--c', col); el('mean').style.setProperty('--c', col);
    fitText(el('latin'), sc.card_main || '', 84, 40, 2);
    fitText(el('cyr'), sc.card_sub || '', 46, 28, 2);
    popShow(el('card'), tl.start + 0.08, tl.end - 0.08, t);
    if (sc.card_meaning) { el('mean').firstChild.textContent = sc.card_meaning; popShow(el('mean'), tl.start + 0.35, tl.end - 0.08, t, 30); }
  } else if (ov === 'bubble') {
    el('bubble').style.setProperty('--c', col);
    fitText(el('bub1'), sc.card_main || '', 68, 36, 2);
    fitText(el('bub2'), sc.card_sub || '', 44, 26, 2);
    popShow(el('bubble'), tl.start + 0.08, tl.end - 0.08, t);
  }
  el('badge').style.opacity = 1;

  let f = 0;
  for (let i = 1; i < TL.scenes.length; i++) f = Math.max(f, 1 - clamp(Math.abs(t - TL.scenes[i].start) / 0.14));
  el('flash').style.opacity = f;

  const bg = (sc.bg_color && sc.bg_color.startsWith('#')) ? sc.bg_color : (BG[setKey] || '#d6ecfb');
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 22, 65);
  camera.lookAt(focus);
  sun.position.set(focus.x + 5, 10, focus.z + 7); sun.target.position.copy(focus);
  rimLight.position.set(focus.x - 5, 6, focus.z - 6); rimLight.target.position.copy(focus);
}

window.renderAt = t => { update(t); renderer.render(scene, camera); return true; };
window.TOTAL = TL.total; window.FPS = TL.fps;
await document.fonts.load('900 100px Nunito', 'Салом Раҳмат Salom');
await document.fonts.ready;
window.READY = true;
if (q.get('t')) window.renderAt(parseFloat(q.get('t')));

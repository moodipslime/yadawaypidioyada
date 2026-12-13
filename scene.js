import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { buildCharacter, poseCharacter } from './js/character.js';
import { createViz3DManager } from './js/viz3d.js';

const W = 1080, H = 1920;
const q = new URLSearchParams(location.search);
const RES = parseFloat(q.get('res') || '0.67');

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const eio = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));
const eob = t => { t = clamp(t); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---------- Procedural PBR Micro-Textures (Skin, Fabric, Hair, Bark, Stone, Grass) ----------
function makeNoiseTex(size, seed, fn, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  fn(g, size, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

const skinBumpTex = makeNoiseTex(256, 101, (g, s, r) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 4500; i++) {
    const v = 115 + Math.floor(r() * 26);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * s, r() * s, 2, 2);
  }
}, 3);

const fabricBumpTex = makeNoiseTex(256, 202, (g, s, r) => {
  g.fillStyle = '#787878'; g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 4) {
    g.fillStyle = y % 8 === 0 ? '#969696' : '#646464';
    g.fillRect(0, y, s, 2);
  }
  for (let x = 0; x < s; x += 4) {
    g.fillStyle = x % 8 === 0 ? 'rgba(170,170,170,0.45)' : 'rgba(85,85,85,0.45)';
    g.fillRect(x, 0, 2, s);
  }
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    g.fillRect(r() * s, r() * s, 3, 3);
  }
}, 5);

const hairStrandTex = makeNoiseTex(256, 303, (g, s, r) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 2) {
    const v = 90 + Math.floor(r() * 80);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, 0, 1.5, s);
  }
}, 4);

const stoneBumpTex = makeNoiseTex(256, 404, (g, s, r) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 3200; i++) {
    const v = 80 + Math.floor(r() * 96);
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.beginPath(); g.arc(r() * s, r() * s, 1 + r() * 4, 0, Math.PI * 2); g.fill();
  }
}, 4);

const barkTex = (() => {
  const t = makeNoiseTex(256, 505, (g, s, r) => {
    g.fillStyle = '#7d573d'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 240; i++) {
      g.fillStyle = r() > 0.45 ? 'rgba(58,36,22,0.42)' : 'rgba(154,114,82,0.35)';
      g.fillRect(r() * s, r() * s, 3 + r() * 5, 24 + r() * 64);
    }
  }, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const grassColorTex = (() => {
  const t = makeNoiseTex(512, 606, (g, s, r) => {
    g.fillStyle = '#6fb362'; g.fillRect(0, 0, s, s);
    const cols = ['#63a357', '#7bc26d', '#86cc78', '#59964e', '#93d684'];
    for (let i = 0; i < 18000; i++) {
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      const x = r() * s, y = r() * s;
      g.fillRect(x, y, 1.2, 3 + r() * 4);
    }
  }, 48);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const irisTexCache = {};
function getIrisTex(col) {
  if (irisTexCache[col]) return irisTexCache[col];
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const cx = 128, cy = 128;
  const grad = g.createRadialGradient(cx, cy, 18, cx, cy, 120);
  grad.addColorStop(0, '#09090b');
  grad.addColorStop(0.32, '#09090b');
  grad.addColorStop(0.36, col);
  grad.addColorStop(0.84, col);
  grad.addColorStop(1, '#09090b');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  const r = rng(707);
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    g.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.28)';
    g.lineWidth = 1 + r() * 1.5;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
    g.lineTo(cx + Math.cos(a) * 108, cy + Math.sin(a) * 108);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return irisTexCache[col] = t;
}

const matCache = {};
const clay = (col, rough = 0.68, bump = null, bumpScale = 0.01) => {
  const k = `${col}_${rough}_${bump ? bump.id : 0}_${bumpScale}`;
  return matCache[k] ||= new THREE.MeshPhysicalMaterial({
    color: col, roughness: rough, metalness: 0.02,
    sheen: 0.28, sheenRoughness: 0.68, clearcoat: 0.05,
    bumpMap: bump || null, bumpScale: bump ? bumpScale : 0
  });
};
const skinMat = col => matCache['skin_' + col] ||= new THREE.MeshPhysicalMaterial({
  color: col, roughness: 0.56, metalness: 0.0,
  bumpMap: skinBumpTex, bumpScale: 0.004,
  sheen: 0.45, sheenRoughness: 0.75, sheenColor: new THREE.Color('#ffab8a'),
  clearcoat: 0.04, clearcoatRoughness: 0.7
});
const fabricMat = (col, rough = 0.82) => matCache['fab_' + col + rough] ||= new THREE.MeshPhysicalMaterial({
  color: col, roughness: rough, metalness: 0.0,
  bumpMap: fabricBumpTex, bumpScale: 0.015,
  sheen: 0.55, sheenRoughness: 0.85, sheenColor: new THREE.Color('#ffffff').lerp(new THREE.Color(col), 0.65)
});
const hairMat = col => matCache['hair_' + col] ||= new THREE.MeshPhysicalMaterial({
  color: col, roughness: 0.40, metalness: 0.04,
  bumpMap: hairStrandTex, bumpScale: 0.018,
  sheen: 0.6, sheenRoughness: 0.42, clearcoat: 0.14, clearcoatRoughness: 0.4
});
const leatherMat = col => matCache['lth_' + col] ||= new THREE.MeshPhysicalMaterial({
  color: col, roughness: 0.35, metalness: 0.06,
  bumpMap: skinBumpTex, bumpScale: 0.006,
  clearcoat: 0.38, clearcoatRoughness: 0.25
});
const glowMat = (col, em, ei = 1.35) => new THREE.MeshStandardMaterial({ color: col, emissive: em, emissiveIntensity: ei, roughness: 0.28 });
const add = (parent, mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
const sph = (r, col, sx = 1, sy = 1, sz = 1, ws = 28, hs = 18, mat = null) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), mat || clay(col)); m.scale.set(sx, sy, sz); return m; };
const cap = (r, len, col, mat = null) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 10, 18), mat || clay(col));
const cyl = (rt, rb, h, col, seg = 32, mat = null) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat || clay(col));
const box = (w, h, d, col, mat = null) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || clay(col));
const cone = (r, h, col, seg = 24, mat = null) => new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat || clay(col));

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(RES);
renderer.setSize(W, H, false);
canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.40;

const camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 200);

// Post-processing: HDR RenderTarget + high-threshold bloom (only true emissives glow) + ACES OutputPass
const rt = new THREE.WebGLRenderTarget(Math.round(W * RES), Math.round(H * RES), { type: THREE.HalfFloatType, samples: 0 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(Math.round(W * RES), Math.round(H * RES)), 0.16, 0.40, 1.15);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Cinematic Color Grade + 3-Way Split Tone + Subtle Ink Edge + Film Grain (adopted from claude-animated-shorts grade.ts & STYLE_BIBLE)
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(Math.round(W * RES), Math.round(H * RES)) },
    uSeed: { value: 0.0 },
    uGolden: { value: 0.0 },
    uPanelDirect: { value: 0.0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uSeed;
    uniform float uGolden;
    uniform float uPanelDirect;
    varying vec2 vUv;
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      if (uPanelDirect < 0.5) {
        // Subtle crispness + micro ink-edge definition on 3D geometry
        vec2 px = 1.0 / uRes;
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
        vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
        vec3 w = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
        float edge = length(abs(n - s) + abs(e - w));
        float ink = smoothstep(0.28, 0.72, edge) * 0.18;
        c *= (1.0 - ink);
      }
      // S-curve contrast (deep darks, punchy highlights)
      c = clamp(c, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.24);
      // Zone-based saturation (rich Pixar / Zelva vibrance)
      const vec3 W = vec3(0.2126, 0.7152, 0.0722);
      float y = dot(c, W);
      float wS = 1.0 - smoothstep(0.0, 0.50, y);
      float wH = smoothstep(0.45, 1.0, y);
      float wM = 1.0 - wS - wH;
      float sat = mix(1.16, 1.05, uGolden) * wM + 0.98 * wS + 1.24 * wH;
      c = clamp(vec3(y) + sat * (c - vec3(y)), 0.0, 1.0);
      // 3-way split tone: cool blue/purple shadows + warm key highlights
      vec3 tintS = mix(vec3(-0.012, -0.004, 0.024), vec3(0.002, -0.008, 0.032), uGolden);
      vec3 tintH = mix(vec3(0.016, 0.008, -0.008), vec3(0.028, 0.010, -0.014), uGolden);
      c = clamp(c + wS * tintS + wH * tintH, 0.0, 1.0);
      // Gentle cinematic vignette
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p) * 0.70710678;
      float vig = mix(0.11, 0.16, uGolden);
      c *= 1.0 - vig * smoothstep(0.45, 1.0, r);
      // Deterministic film grain (strongest in mids, fades in blacks/whites)
      float gMask = clamp(1.0 - pow(2.0 * y - 1.0, 2.0), 0.0, 1.0);
      float grain = (hash12(floor(vUv * uRes * 0.65) + uSeed) - 0.5) * 0.026 * gMask;
      c = clamp(c + grain, 0.0, 1.0);
      gl_FragColor = vec4(c, tex.a);
    }
  `
};
const gradePass = new ShaderPass(CinematicGradeShader);
composer.addPass(gradePass);

// Dual-falloff AO contact shadow texture (tight core + soft wide penumbra)
const contactTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 6, 128, 128, 124);
  gr.addColorStop(0, 'rgba(10,16,32,0.55)');
  gr.addColorStop(0.38, 'rgba(15,23,42,0.28)');
  gr.addColorStop(1, 'rgba(15,23,42,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
})();

// Cinematic 4-point lighting tuned for rich shadow contrast
const hemi = new THREE.HemisphereLight('#dcecff', '#c49b76', 0.48);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffebd0', 1.85);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -6.5; sun.shadow.camera.right = 6.5; sun.shadow.camera.top = 7.5; sun.shadow.camera.bottom = -4.5;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 36;
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3.5;
scene.add(sun, sun.target);
const fillLight = new THREE.DirectionalLight('#a8ccff', 0.32);
scene.add(fillLight, fillLight.target);
const rimLight = new THREE.DirectionalLight('#ffe4c4', 1.05);
scene.add(rimLight, rimLight.target);
const warmLamp = new THREE.PointLight('#ffbe73', 0, 12, 1.4);
scene.add(warmLamp);

// ---------- Flexible 3D Cartoon Character Builder (Any Age, Gender, Outfit, Role) ----------
function makeCharacter(o, idxSeed = 0) {
  const skin = o.skin || '#ffd9bd';
  const hairCol = o.hair || '#3a2a26';
  const shirtCol = o.shirt || '#7fb9f2';
  const pantsCol = o.pants || '#334155';
  const shoeCol = o.shoe || (o.outfit === 'formal_suit' ? '#1e293b' : '#ffffff');
  const isGirl = o.gender === 'female';
  const age = o.age || 'kid'; // kid | teen | adult | elder
  const outfit = o.outfit || ['casual', 'hoodie', 'jacket', 'sport'][idxSeed % 4];
  const hairStyles = isGirl ? ['bob', 'ponytail', 'twin_buns', 'short_parted'] : ['short_parted', 'spiky', 'slick_back', 'short_parted'];
  const hairStyle = o.hair_style || hairStyles[idxSeed % hairStyles.length];

  const mSkin = skinMat(skin);
  const mShirt = fabricMat(shirtCol, 0.78);
  const mPants = fabricMat(pantsCol, 0.84);
  const mHair = hairMat(hairCol);
  mHair.side = THREE.DoubleSide;
  const mShoe = leatherMat(shoeCol);
  const mSole = clay('#e2e8f0', 0.7);
  const mBelt = leatherMat('#1e293b');
  const mGold = new THREE.MeshPhysicalMaterial({ color: '#f59e0b', metalness: 0.85, roughness: 0.22 });

  const root = new THREE.Group();
  const bodyScale = age === 'adult' || age === 'elder' ? 1.12 : (age === 'teen' ? 1.04 : 0.90);
  const torsoH = age === 'adult' || age === 'elder' ? 0.44 : (age === 'kid' ? 0.32 : 0.40);
  const legLen = age === 'adult' || age === 'elder' ? 0.32 : (age === 'kid' ? 0.20 : 0.28);

  const body = new THREE.Group(); body.position.y = 0.56 + (legLen - 0.12) * 1.45; root.add(body);

  // Slim sculpted human legs (thigh + knee + calf + anatomical sneakers)
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.115, 0.56 + (legLen - 0.12) * 1.45, 0);
    add(hip, sph(0.095, pantsCol, 0.95, 1, 0.92, 20, 14, mPants), 0, 0, 0);
    add(hip, cap(0.086, legLen, pantsCol, mPants), 0, -0.12, 0);
    const knee = new THREE.Group(); knee.position.set(0, -0.24 - (legLen - 0.12) * 0.55, 0);
    add(knee, sph(0.078, pantsCol, 1, 1, 0.95, 20, 14, mPants), 0, 0, 0);
    add(knee, cap(0.068, legLen, pantsCol, mPants), 0, -0.10, 0);
    const foot = new THREE.Group(); foot.position.set(0, -0.20, 0);
    add(foot, sph(0.115, shoeCol, 0.82, 0.52, 1.55, 24, 16, mShoe), 0, -0.02, 0.055);
    add(foot, sph(0.118, '#e2e8f0', 0.84, 0.18, 1.58, 20, 12, mSole), 0, -0.065, 0.055);
    knee.add(foot);
    hip.add(knee); root.add(hip);
    legs.push({ hip, knee, foot });
  }

  // Sculpted V-tapered human torso (flat chest/back, slim waist, rounded shoulder cap, pelvis) + Outfits
  const chestY = 0.36 + (torsoH - 0.25) * 0.45;
  const chestH = torsoH + 0.14;
  const chestMesh = cyl(isGirl ? 0.19 : 0.23, isGirl ? 0.145 : 0.165, chestH, shirtCol, 28, mShirt);
  chestMesh.scale.set(1.06, 1.0, 0.64);
  add(body, chestMesh, 0, chestY, 0);
  const shCap = sph(isGirl ? 0.202 : 0.244, shirtCol, 1.06, 0.40, 0.64, 28, 18, mShirt);
  add(body, shCap, 0, chestY + chestH * 0.48, 0);
  add(body, sph(0.205, pantsCol, 1.02, 0.68, 0.72, 28, 18, mPants), 0, 0.02, 0);
  if (outfit !== 'robe') {
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.022, 10, 28), mBelt);
    belt.rotation.x = Math.PI / 2; belt.scale.set(1.04, 0.72, 1); add(body, belt, 0, 0.14, 0);
    add(body, box(0.06, 0.05, 0.03, '#f59e0b', mGold), 0, 0.14, 0.145);
  }
  if (outfit === 'formal_suit') {
    add(body, box(0.14, 0.36, 0.06, '#ffffff', fabricMat('#ffffff', 0.65)), 0, 0.42, 0.13);
    add(body, box(0.055, 0.28, 0.07, o.tie || '#dc2626', fabricMat(o.tie || '#dc2626', 0.45)), 0, 0.40, 0.145);
  } else if (outfit === 'robe') {
    add(body, cyl(0.22, 0.30, 0.68, shirtCol, 28, mShirt), 0, 0.10, 0);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.02, 8, 28), clay('#fbbf24', 0.4));
    hem.rotation.x = Math.PI / 2; add(body, hem, 0, -0.23, 0);
  } else if (outfit === 'hoodie') {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 12, 24), mShirt);
    hood.rotation.x = Math.PI / 2 + 0.25; add(body, hood, 0, chestY + chestH * 0.50, -0.04);
    add(body, box(0.22, 0.11, 0.05, shirtCol, mShirt), 0, 0.24, 0.13);
    for (const sx of [-0.04, 0.04]) add(body, cyl(0.008, 0.008, 0.15, '#f8fafc', 8), sx, 0.50, 0.15);
  } else if (outfit === 'jacket') {
    add(body, box(0.13, 0.38, 0.06, '#f8fafc', fabricMat('#f8fafc', 0.7)), 0, 0.42, 0.135);
    add(body, box(0.02, 0.38, 0.07, '#cbd5e1'), 0, 0.42, 0.145);
  } else if (outfit === 'sport') {
    add(body, box(0.32, 0.07, 0.26, '#ffffff', fabricMat('#ffffff', 0.65)), 0, 0.42, 0);
  }
  const neckY = chestY + chestH * 0.50 + 0.07;
  add(body, cyl(0.072, 0.090, 0.16, skin, 20, mSkin), 0, neckY, 0);
  if (outfit !== 'hoodie') {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.022, 12, 26), fabricMat('#ffffff', 0.6));
    collar.rotation.x = Math.PI / 2; add(body, collar, 0, neckY - 0.05, 0);
  }

  // Slender Humanoid Arms + 5-Finger Hands
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * (isGirl ? 0.205 : 0.238), neckY - 0.11, 0);
    add(sh, sph(0.076, shirtCol, 1, 1, 0.9, 20, 14, mShirt), 0, 0, 0);
    add(sh, cap(0.058, 0.18, shirtCol, mShirt), 0, -0.11, 0);
    const el = new THREE.Group(); el.position.set(0, -0.25, 0);
    add(el, sph(0.054, skin, 1, 1, 0.95, 18, 12, mSkin), 0, 0, 0);
    add(el, cap(0.048, 0.16, skin, mSkin), 0, -0.10, 0);
    const hand = new THREE.Group(); hand.position.set(0, -0.23, 0);
    hand.scale.setScalar(0.68);
    // Palm flattened along X so palm faces inward (-s*X)
    add(hand, sph(0.088, skin, 0.54, 0.96, 1.04, 20, 14, mSkin), 0, -0.015, 0);

    const fingers = [];
    // Thumb (index 0) at +Z (front), angled outward slightly
    const thBase = new THREE.Group(); thBase.position.set(s * -0.015, -0.015, 0.072); thBase.rotation.x = 0.45;
    add(thBase, cap(0.018, 0.036, skin, mSkin), 0, -0.022, 0);
    const thTip = new THREE.Group(); thTip.position.set(0, -0.044, 0);
    add(thTip, cap(0.016, 0.03, skin, mSkin), 0, -0.018, 0);
    thBase.add(thTip); hand.add(thBase);
    fingers.push({ base: thBase, tip: thTip, isThumb: true, s });

    // Index, Middle, Ring, Pinky (indices 1..4) spaced along Z (+0.048 .. -0.048)
    const fSpecs = [
      { z:  0.048, len1: 0.042, len2: 0.032, r: 0.016 },
      { z:  0.016, len1: 0.048, len2: 0.036, r: 0.017 },
      { z: -0.016, len1: 0.044, len2: 0.033, r: 0.016 },
      { z: -0.048, len1: 0.035, len2: 0.026, r: 0.014 }
    ];
    for (const fs of fSpecs) {
      const fBase = new THREE.Group(); fBase.position.set(0, -0.072, fs.z);
      add(fBase, cap(fs.r, fs.len1, skin, mSkin), 0, -fs.len1 * 0.55, 0);
      const fTip = new THREE.Group(); fTip.position.set(0, -fs.len1 - 0.012, 0);
      add(fTip, cap(fs.r * 0.88, fs.len2, skin, mSkin), 0, -fs.len2 * 0.5, 0);
      fBase.add(fTip); hand.add(fBase);
      fingers.push({ base: fBase, tip: fTip, isThumb: false, s });
    }

    el.add(hand); sh.add(el); body.add(sh);
    arms.push({ sh, el, hand, fingers });
  }

  // The Sims / GTA VI Stylized Humanoid Head & Expressive Face (7-head human ratio)
  const hp = new THREE.Group(); hp.position.set(0, neckY + 0.02, 0);
  const hs = age === 'kid' ? 0.62 : 0.49;
  hp.scale.set(hs * 0.92, hs * 1.08, hs * 0.96);
  body.add(hp);
  const head = new THREE.Group(); head.position.y = 0.28; hp.add(head);
  const R = 0.55;
  add(head, sph(R, skin, 0.90, 1.08, 0.96, 48, 36, mSkin), 0, 0.02, 0);
  // Sculpted human jawline & chin (no round balloon cheeks)
  add(head, sph(0.32, skin, 0.92, 0.92, 0.92, 28, 20, mSkin), 0, -0.25, 0.09);
  for (const s of [-1, 1]) {
    add(head, sph(0.095, skin, 0.48, 0.95, 0.95, 18, 14, mSkin), s * 0.535, -0.02, 0);
    add(head, sph(0.045, '#f2a294', 0.4, 0.65, 0.65, 14, 10, mSkin), s * 0.52, -0.02, 0.02);
  }
  // Sculpted Pixar nose (soft bridge + rounded tip)
  add(head, sph(0.062, '#efb092', 1.15, 0.86, 1.1, 20, 14, mSkin), 0, -0.075, 0.545);
  add(head, cap(0.024, 0.07, skin, mSkin), 0, -0.02, 0.525);

  const eyeCol = o.eyeCol || '#4a2c1d';
  const irisMat = new THREE.MeshPhysicalMaterial({ map: getIrisTex(eyeCol), roughness: 0.30, clearcoat: 0.18, clearcoatRoughness: 0.12 });
  const scleraMat = new THREE.MeshPhysicalMaterial({ color: '#fffdfc', roughness: 0.22, clearcoat: 0.35, clearcoatRoughness: 0.15 });
  const lashMat = clay('#1e1b18', 0.5);

  const eyes = [], pupils = [], lids = [], brows = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * 0.165, 0.05, 0.455);
    eg.scale.setScalar(0.68);
    const sclera = sph(0.112, '#fffdfc', 0.96, 1.18, 0.55, 24, 18, scleraMat); eg.add(sclera);
    const pg = new THREE.Group(); pg.position.set(0, 0, 0.054);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.074, 24, 18), irisMat);
    iris.scale.set(0.95, 1.15, 0.38); pg.add(iris);
    const glint = sph(0.019, '#ffffff'); glint.material = glowMat('#ffffff', '#ffffff', 1.45); glint.position.set(0.023, 0.032, 0.036); pg.add(glint);
    eg.add(pg); pupils.push(pg);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.119, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), mSkin);
    lid.scale.set(0.98, 1.18, 0.62); lid.rotation.x = -1.35; eg.add(lid); lids.push(lid);
    // Upper eyelash arc
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.011, 8, 20, Math.PI * 0.85), lashMat);
    lash.rotation.z = Math.PI * 0.08; lash.position.set(0, 0.02, 0.025); eg.add(lash);
    head.add(eg); eyes.push(eg);

    const br = cap(0.018, 0.105, hairCol, mHair);
    br.rotation.z = Math.PI / 2 + s * -0.14; br.position.set(s * 0.165, 0.18, 0.485);
    head.add(br); brows.push(br);
  }

  // Soft natural Pixar smile & mouth
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.014, 10, 24, Math.PI), clay('#9f434a', 0.45));
  smile.rotation.z = Math.PI; smile.position.set(0, -0.165, 0.515); head.add(smile);
  const mouth = sph(0.075, '#6e1d26', 1.18, 0.95, 0.45); mouth.position.set(0, -0.21, 0.50); head.add(mouth);
  const teeth = box(0.095, 0.032, 0.04, '#ffffff', clay('#ffffff', 0.2)); teeth.position.set(0, 0.038, 0.025); mouth.add(teeth);
  const tongue = sph(0.048, '#ff8598', 1.2, 0.55, 0.4); tongue.position.set(0, -0.042, 0.02); mouth.add(tongue);

  // Glasses (optional)
  const glasses = new THREE.Group();
  const glassFrameMat = new THREE.MeshPhysicalMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.25 });
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.016, 8, 24), glassFrameMat);
    rim.position.set(s * 0.195, 0.05, 0.545); glasses.add(rim);
  }
  add(glasses, box(0.13, 0.018, 0.02, '#1e293b', glassFrameMat), 0, 0.06, 0.545);
  glasses.visible = !!o.glasses; head.add(glasses);

  // Beard / Mustache (optional)
  const beard = new THREE.Group();
  add(beard, sph(0.22, hairCol, 1.25, 0.65, 0.65, 20, 14, mHair), 0, -0.34, 0.34);
  beard.visible = !!o.beard; head.add(beard);

  // Clean Gap-Free Pixar Hairstyles (DoubleSide deep shell + sculpted seamless bangs/volume!)
  const hairGrp = new THREE.Group(); head.add(hairGrp);
  if (hairStyle !== 'bald') {
    const capMain = new THREE.Mesh(new THREE.SphereGeometry(0.575, 44, 28, 0, Math.PI * 2, 0, Math.PI * 0.50), mHair);
    capMain.scale.set(1.01, 1.04, 0.99);
    capMain.rotation.x = -0.45; capMain.castShadow = true; hairGrp.add(capMain);

    if (hairStyle === 'bob') {
      for (const s of [-1, 1]) {
        add(hairGrp, sph(0.24, hairCol, 0.65, 1.65, 1.05, 20, 14, mHair), s * 0.46, -0.08, -0.04);
      }
      add(hairGrp, sph(0.46, hairCol, 1.1, 0.42, 0.72, 24, 16, mHair), 0, 0.36, 0.25);
    } else if (hairStyle === 'ponytail') {
      add(hairGrp, sph(0.45, hairCol, 1.08, 0.4, 0.7, 24, 16, mHair), 0, 0.37, 0.24);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 20), clay('#f43f5e', 0.5));
      add(hairGrp, tie, 0, 0.14, -0.56);
      const tail = cone(0.18, 0.58, hairCol, 18, mHair);
      tail.rotation.x = 2.65; add(hairGrp, tail, 0, -0.06, -0.68);
    } else if (hairStyle === 'twin_buns') {
      add(hairGrp, sph(0.44, hairCol, 1.08, 0.38, 0.68, 24, 16, mHair), 0, 0.37, 0.24);
      for (const s of [-1, 1]) add(hairGrp, sph(0.20, hairCol, 1, 0.95, 0.95, 20, 14, mHair), s * 0.46, 0.42, -0.12);
    } else if (hairStyle === 'spiky') {
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.22;
        const sp = cone(0.15, 0.42, hairCol, 16, mHair);
        sp.rotation.z = -a * 0.9; sp.rotation.x = 0.25;
        add(hairGrp, sp, Math.sin(a) * 0.38, 0.56 - Math.abs(a) * 0.12, 0.18);
      }
    } else if (hairStyle === 'slick_back') {
      add(hairGrp, sph(0.46, hairCol, 1.02, 0.52, 0.95, 24, 16, mHair), 0, 0.40, 0.02);
    } else {
      // short_parted (smooth swept side-parted Pixar fringe)
      const sw = sph(0.38, hairCol, 1.25, 0.45, 0.72, 24, 16, mHair);
      sw.rotation.z = -0.22; add(hairGrp, sw, 0.06, 0.40, 0.24);
    }
  }

  // Hats
  const hats = {};
  const kopiah = new THREE.Group();
  add(kopiah, cyl(0.38, 0.44, 0.34, '#22262e', 32, fabricMat('#22262e', 0.85)), 0, 0.58, -0.04);
  add(kopiah, cyl(0.39, 0.39, 0.05, '#d4af37', 32, mGold), 0, 0.45, -0.04);
  kopiah.rotation.x = -0.12; kopiah.visible = false; head.add(kopiah); hats.kopiah = kopiah;

  const hijab = new THREE.Group();
  const hCol = o.hijab_color || '#f9a8d4';
  const mHijab = fabricMat(hCol, 0.76); mHijab.side = THREE.DoubleSide;
  const hShell = new THREE.Mesh(new THREE.SphereGeometry(0.61, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), mHijab);
  hShell.rotation.x = -0.35; hijab.add(hShell);
  const hSideL = sph(0.22, hCol, 0.65, 1.3, 0.9, 20, 14, mHijab); hSideL.position.set(-0.46, -0.15, -0.05); hijab.add(hSideL);
  const hSideR = sph(0.22, hCol, 0.65, 1.3, 0.9, 20, 14, mHijab); hSideR.position.set(0.46, -0.15, -0.05); hijab.add(hSideR);
  add(hijab, cyl(0.40, 0.54, 0.48, hCol, 24, mHijab), 0, -0.45, -0.08);
  hijab.visible = false; head.add(hijab); hats.hijab = hijab;

  const capHat = new THREE.Group();
  const mCap = fabricMat('#ef4444', 0.78);
  capHat.add(new THREE.Mesh(new THREE.SphereGeometry(0.59, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), mCap));
  add(capHat, box(0.58, 0.06, 0.48, '#ef4444', mCap), 0, 0.05, 0.52);
  capHat.position.set(0, 0.25, 0); capHat.rotation.x = -0.15; capHat.visible = false; head.add(capHat); hats.cap = capHat;

  const astro = new THREE.Group();
  astro.add(new THREE.Mesh(new THREE.SphereGeometry(0.74, 32, 24), new THREE.MeshPhysicalMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.42, roughness: 0.06, clearcoat: 1.0 })));
  const ringA = add(astro, new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.06, 12, 32), clay('#94a3b8', 0.3)), 0, -0.5, 0);
  ringA.rotation.x = Math.PI / 2; astro.visible = false; head.add(astro); hats.astronaut = astro;

  const crown = new THREE.Group();
  add(crown, cyl(0.28, 0.24, 0.22, '#fbbf24', 8, mGold), 0, 0.68, 0);
  crown.visible = false; head.add(crown); hats.crown = crown;

  body.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  root.traverse(m => { if (m.isMesh) { m.castShadow = true; } });
  const cShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }));
  cShadow.rotation.x = -Math.PI / 2; cShadow.position.y = 0.02; root.add(cShadow);
  return { root, body, hp, head, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], eyes, pupils, lids, brows, smile, mouth, hairGrp, hats, glasses, beard, baseScale: bodyScale, legOffset: (legLen - 0.12) * 1.4, seed: idxSeed * 1.1 };
}

function pose(k, P, t) {
  const wa = P.walkAmt || 0, ph = P.walk || 0;
  const sway = Math.sin(t * 1.45 + k.seed) * 0.016 * (1 - wa * 0.6);
  k.root.position.set((P.x || 0) + sway * 0.6, P.y || 0, P.z || 0);
  k.root.rotation.set(P.rx || 0, P.ry || 0, P.rz || 0);
  k.root.scale.setScalar((P.s === undefined ? 1 : P.s) * k.baseScale);

  k.legR.hip.rotation.x = Math.sin(ph) * 0.72 * wa + (P.sit ? -1.1 : 0);
  k.legL.hip.rotation.x = -Math.sin(ph) * 0.72 * wa + (P.sit ? -1.1 : 0);
  k.legR.knee.rotation.x = Math.max(0, -Math.cos(ph)) * 0.68 * wa + (P.sit ? 1.1 : 0);
  k.legL.knee.rotation.x = Math.max(0, Math.cos(ph)) * 0.68 * wa + (P.sit ? 1.1 : 0);
  k.legR.foot.rotation.x = (P.footR || 0) - Math.sin(ph) * 0.22 * wa;
  k.legL.foot.rotation.x = (P.footL || 0) + Math.sin(ph) * 0.22 * wa;

  const sq = P.sq || 0;
  const breath = Math.sin(t * 2.1 + k.seed) * 0.016;
  k.body.position.y = 0.5 + k.legOffset + (P.bounce || 0) + Math.abs(Math.sin(ph)) * 0.055 * wa - sq * 0.20 + breath * 0.35;
  k.body.scale.set(1 + sq * 0.25 + breath, 1 - sq * 0.22 - breath * 0.4, 1 + sq * 0.25 + breath);
  k.body.rotation.set((P.bow || 0) + breath * 0.45, (P.twist || 0) + sway * 0.8, (P.lean || 0) + sway * 0.9);

  const aR = P.aR || [0, 0.14], aL = P.aL || [0, 0.14];
  const sw = Math.sin(ph) * 0.72 * wa;
  const microArm = Math.sin(t * 1.7 + k.seed) * 0.035;
  k.armR.sh.rotation.set(-aR[0] - sw + microArm, 0, aR[1] + microArm * 0.5);
  k.armL.sh.rotation.set(-aL[0] + sw - microArm, 0, -aL[1] - microArm * 0.5);
  k.armR.el.rotation.set(-(P.eR || 0.28) - microArm * 0.6, 0, 0);
  k.armL.el.rotation.set(-(P.eL || 0.28) + microArm * 0.6, 0, 0);
  k.armR.hand.rotation.set(P.wRx || 0, P.wRy || 0, P.wRz || 0);
  k.armL.hand.rotation.set(P.wLx || 0, P.wLy || 0, P.wLz || 0);
  const fR = P.fR || [0.18, 0.22, 0.25, 0.28, 0.30];
  const fL = P.fL || [0.18, 0.22, 0.25, 0.28, 0.30];
  for (let i = 0; i < 5; i++) {
    const fr = k.armR.fingers[i], fl = k.armL.fingers[i];
    if (fr) {
      fr.base.rotation.z = -fr.s * (fR[i] || 0) * (fr.isThumb ? 0.85 : 1.08);
      fr.tip.rotation.z = -fr.s * (fR[i] || 0) * 0.95;
      if (P.spreadR && i > 0) fr.base.rotation.x = (i - 2.5) * P.spreadR;
      else if (!fr.isThumb) fr.base.rotation.x = 0;
    }
    if (fl) {
      fl.base.rotation.z = -fl.s * (fL[i] || 0) * (fl.isThumb ? 0.85 : 1.08);
      fl.tip.rotation.z = -fl.s * (fL[i] || 0) * 0.95;
      if (P.spreadL && i > 0) fl.base.rotation.x = (i - 2.5) * P.spreadL;
      else if (!fl.isThumb) fl.base.rotation.x = 0;
    }
  }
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
{ const g = new THREE.Group(); for (const wx of [-0.72, 0.72]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.11, 12, 24), clay('#1e293b', 0.85)); w.position.set(wx, 0.43, 0); g.add(w); add(g, cyl(0.22, 0.22, 0.14, '#cbd5e1', 16), wx, 0.43, 0).rotation.x = Math.PI / 2; } add(g, box(1.25, 0.32, 0.36, '#ef4444'), 0, 0.72, 0); add(g, box(0.55, 0.16, 0.32, '#1e293b'), -0.18, 0.92, 0); const hb = cyl(0.04, 0.04, 0.72, '#94a3b8', 10); hb.rotation.x = Math.PI / 2; add(g, hb, 0.56, 1.08, 0); const hl = sph(0.12, '#fef08a'); hl.material = glowMat('#fef08a', '#fbbf24', 1.8); add(g, hl, 0.82, 0.88, 0); g.visible = false; propsGroup.add(g); propModels.motorcycle = g; }
{ const g = new THREE.Group(); add(g, box(2.5, 0.62, 1.25, '#3b82f6'), 0, 0.55, 0); add(g, box(1.35, 0.52, 1.08, '#93c5fd'), -0.1, 1.08, 0); for (const [wx, wz] of [[-0.78, 0.62], [0.78, 0.62], [-0.78, -0.62], [0.78, -0.62]]) { const w = cyl(0.28, 0.28, 0.18, '#1e293b', 18); w.rotation.x = Math.PI / 2; add(g, w, wx, 0.28, wz); } for (const hz of [-0.4, 0.4]) { const hl = sph(0.11, '#fef08a'); hl.material = glowMat('#fef08a', '#fbbf24', 1.6); add(g, hl, 1.26, 0.56, hz); } g.visible = false; propsGroup.add(g); propModels.car = g; }
{ const g = new THREE.Group(); add(g, cone(2.1, 2.5, '#57534e', 24), 0, 1.25, 0); const cr = cyl(0.58, 0.75, 0.28, '#f97316', 18); cr.material = glowMat('#fb923c', '#ef4444', 1.9); add(g, cr, 0, 2.38, 0); g.visible = false; propsGroup.add(g); propModels.volcano = g; }
{ const g = new THREE.Group(); add(g, box(1.25, 2.3, 0.14, '#1e293b'), 0, 1.25, 0); const scr = box(1.08, 2.04, 0.04, '#38bdf8'); scr.material = glowMat('#e0f2fe', '#38bdf8', 0.85); add(g, scr, 0, 1.25, 0.08); g.visible = false; propsGroup.add(g); propModels.smartphone_giant = g; }
{ const g = new THREE.Group(); add(g, box(2.4, 4.2, 2.0, '#64748b'), 0, 2.1, 0); for (let wy = 0.8; wy <= 3.6; wy += 0.85) for (let wx = -0.65; wx <= 0.65; wx += 0.65) { const w = box(0.36, 0.45, 0.06, '#fef08a'); w.material = glowMat('#fef08a', '#fbbf24', 0.9); add(g, w, wx, wy, 1.01); } g.visible = false; propsGroup.add(g); propModels.building = g; }

// Interactive 3D Grand Piano with real-time animated white & black keys!
const pianoWhiteKeys = [], pianoBlackKeys = [];
{
  const g = new THREE.Group();
  const lacquer = new THREE.MeshPhysicalMaterial({ color: '#111827', roughness: 0.12, metalness: 0.1, clearcoat: 1.0, clearcoatRoughness: 0.06 });
  const ivory = new THREE.MeshPhysicalMaterial({ color: '#fefce8', roughness: 0.22, clearcoat: 0.6 });
  const ebony = new THREE.MeshPhysicalMaterial({ color: '#09090b', roughness: 0.25, clearcoat: 0.5 });
  const brass = new THREE.MeshPhysicalMaterial({ color: '#f59e0b', metalness: 0.85, roughness: 0.22 });
  // Piano body & grand tail
  add(g, box(2.5, 0.22, 1.35, '#111827', lacquer), 0, 0.82, 0.25);
  add(g, cyl(0.95, 0.95, 0.22, '#111827', 32, lacquer), -0.15, 0.82, 0.95);
  add(g, box(2.5, 0.22, 0.4, '#111827', lacquer), 0, 0.96, 0.12);
  // 3 sturdy legs + brass pedals
  for (const [lx, lz] of [[-1.08, -0.32], [1.08, -0.32], [0, 1.42]]) {
    add(g, cyl(0.065, 0.045, 0.78, '#111827', 12, lacquer), lx, 0.39, lz);
  }
  for (const px of [-0.12, 0, 0.12]) add(g, box(0.05, 0.03, 0.14, '#f59e0b', brass), px, 0.06, -0.05);
  // Music stand + sheet music
  const stand = box(1.1, 0.42, 0.04, '#111827', lacquer); stand.rotation.x = -0.25; add(g, stand, 0, 1.25, 0.18);
  const sheet = box(0.92, 0.34, 0.02, '#fffbeb'); sheet.rotation.x = -0.25; add(g, sheet, 0, 1.26, 0.15);
  // 18 White Keys + 13 Black Keys along X (-1.02 .. +1.02)
  const whiteW = 0.112, nWhite = 18;
  const startX = -((nWhite - 1) * whiteW) / 2;
  const blackPattern = [1, 1, 0, 1, 1, 1, 0];
  for (let i = 0; i < nWhite; i++) {
    const kx = startX + i * whiteW;
    const wk = add(g, box(whiteW - 0.012, 0.055, 0.42, '#fefce8', ivory), kx, 0.935, -0.28);
    pianoWhiteKeys.push({ m: wk, baseY: 0.935 });
    if (i < nWhite - 1 && blackPattern[i % 7]) {
      const bk = add(g, box(whiteW * 0.58, 0.065, 0.26, '#09090b', ebony), kx + whiteW * 0.5, 0.965, -0.20);
      pianoBlackKeys.push({ m: bk, baseY: 0.965 });
    }
  }
  // Piano Bench at z = -0.95
  add(g, box(1.25, 0.1, 0.48, '#111827', lacquer), 0, 0.52, -0.95);
  for (const bx of [-0.52, 0.52]) for (const bz of [-0.76, -1.14]) add(g, cyl(0.045, 0.035, 0.52, '#111827', 10, lacquer), bx, 0.26, bz);
  g.visible = false; propsGroup.add(g); propModels.piano = g;
}

// ---------- World Pieces & 12 Sets ----------
function tree(x, z, s = 1, col = '#6ab879') {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 0.03, roughness: 0.92 });
  add(g, cyl(0.15, 0.24, 1.2, '#7d573d', 16, trunkMat), 0, 0.6, 0);
  const leafA = clay(col, 0.78, stoneBumpTex, 0.025);
  const leafB = clay('#82cc8e', 0.76, stoneBumpTex, 0.025);
  const leafC = clay('#549e63', 0.80, stoneBumpTex, 0.025);
  add(g, sph(0.82, col, 1.05, 0.92, 1.0, 24, 18, leafA), 0, 1.75, 0);
  add(g, sph(0.62, '#82cc8e', 1, 0.95, 1, 20, 14, leafB), 0.52, 1.45, 0.22);
  add(g, sph(0.58, '#549e63', 1, 0.95, 1, 20, 14, leafC), -0.52, 1.5, -0.14);
  add(g, sph(0.48, '#82cc8e', 1.1, 0.9, 1, 18, 12, leafB), 0.1, 2.25, -0.12);
  g.position.set(x, 0, z); g.scale.setScalar(s); return g;
}
function pineTree(x, z, s = 1, col = '#4f9664', snowTop = false) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 0.03, roughness: 0.92 });
  const leafMat = clay(col, 0.82, stoneBumpTex, 0.02);
  add(g, cyl(0.14, 0.22, 1.0, '#7d573d', 14, trunkMat), 0, 0.5, 0);
  add(g, cone(1.05, 1.6, col, 20, leafMat), 0, 1.5, 0);
  add(g, cone(0.82, 1.3, col, 20, leafMat), 0, 2.25, 0);
  add(g, cone(0.58, 1.0, snowTop ? '#ffffff' : col, 20, snowTop ? clay('#f1f5f9', 0.65, stoneBumpTex, 0.015) : leafMat), 0, 2.9, 0);
  g.position.set(x, 0, z); g.scale.setScalar(s); return g;
}
function hill(x, z, r, col) { const m = sph(r, col, 1.4, 0.55, 1, 36, 24, clay(col, 0.88, stoneBumpTex, 0.03)); m.position.set(x, -r * 0.1, z); m.receiveShadow = true; return m; }
function house(x, z, w, h, d, wall, roof, door) {
  const g = new THREE.Group();
  const wMat = clay(wall, 0.82, stoneBumpTex, 0.018);
  const rMat = clay(roof, 0.68, stoneBumpTex, 0.02);
  add(g, box(w, h, d, wall, wMat), 0, h / 2, 0);
  add(g, box(w + 0.18, 0.16, d + 0.18, '#e2e8f0', clay('#e2e8f0', 0.85, stoneBumpTex, 0.015)), 0, 0.08, 0);
  const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.8, h * 0.56, 4), rMat);
  r.rotation.y = Math.PI / 4; r.scale.set(w / Math.max(w, d) * 1.06, 1, d / Math.max(w, d) * 1.06);
  add(g, r, 0, h + h * 0.27, 0);
  add(g, box(w * 0.24, h * 0.42, 0.08, '#f8fafc'), -w * 0.18, h * 0.21, d / 2 + 0.02);
  add(g, box(w * 0.2, h * 0.38, 0.1, door, clay(door, 0.55)), -w * 0.18, h * 0.2, d / 2 + 0.035);
  add(g, sph(0.04, '#fbbf24'), -w * 0.11, h * 0.2, d / 2 + 0.09);
  add(g, box(w * 0.32, h * 0.26, 0.08, '#f8fafc'), w * 0.22, h * 0.6, d / 2 + 0.02);
  const win = box(w * 0.26, h * 0.21, 0.1, '#fef08a'); win.material = glowMat('#fef08a', '#fde047', 0.45);
  add(g, win, w * 0.22, h * 0.6, d / 2 + 0.035);
  g.position.set(x, 0, z); return g;
}
function podium(x, col, top) { const g = new THREE.Group(); add(g, cyl(1.25, 1.35, 0.5, col, 48, clay(col, 0.55, stoneBumpTex, 0.01)), 0, 0.25, 0); add(g, cyl(1.1, 1.1, 0.06, top, 48), 0, 0.5, 0); g.position.set(x, 0, 0); return g; }
function cobbleTex() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'); g.fillStyle = '#9aa3b2'; g.fillRect(0, 0, 1024, 1024);
  const r = rng(5); const pal = ['#cbd5e1', '#d8dee9', '#e2d9d5', '#cbd9d3', '#dfd8cc', '#c7cedb'];
  for (let y = 0; y < 1024; y += 64) for (let x = -64 + (y / 64 % 2) * 64; x < 1024; x += 128) {
    g.fillStyle = 'rgba(15,23,42,0.22)'; g.beginPath(); g.roundRect(x + 7, y + 7, 118, 54, 18); g.fill();
    g.fillStyle = pal[Math.floor(r() * pal.length)]; g.beginPath(); g.roundRect(x + 4, y + 4, 118, 54, 18); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.roundRect(x + 8, y + 7, 110, 12, 8); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function woodTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); g.fillStyle = '#cfa37a'; g.fillRect(0, 0, 512, 512);
  const r = rng(19);
  for (let y = 0; y < 512; y += 64) {
    g.fillStyle = r() > 0.5 ? 'rgba(160,105,65,0.12)' : 'rgba(245,215,180,0.1)';
    g.fillRect(0, y, 512, 64);
    for (let k = 0; k < 18; k++) {
      g.strokeStyle = 'rgba(120,72,38,0.16)'; g.lineWidth = 1.5;
      const yy = y + 4 + r() * 56;
      g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(170, yy + (r() - 0.5) * 8, 340, yy + (r() - 0.5) * 8, 512, yy); g.stroke();
    }
    g.strokeStyle = '#8b5a34'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const ground = (r, col, tex, bump = stoneBumpTex) => {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r, 72),
    tex ? new THREE.MeshStandardMaterial({ map: tex, bumpMap: bump, bumpScale: 0.025, roughness: 0.86, metalness: 0.02 })
        : clay(col, 0.88, bump, 0.022)
  );
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m;
};

const SX = { track: 0, stage: 100, town: 200, room: 300, park: 400, studio: 500, volcano: 600, forest: 700, ocean: 800, space: 900, snow: 1000, desert: 1100 };
const BG = { track: '#bfe4f6', stage: '#fdeacb', town: '#d6ecfb', room: '#f5dfd0', park: '#cbeed6', studio: '#efe8fb', volcano: '#472a30', forest: '#cbe8c8', ocean: '#a8dcff', space: '#0e142e', snow: '#d9eeff', desert: '#ffe5b8' };
const sets = {};
Object.keys(SX).forEach(k => { sets[k] = new THREE.Group(); sets[k].position.x = SX[k]; scene.add(sets[k]); });

{ const g = sets.track; g.add(ground(60, '#74b868', grassColorTex)); const tr = box(7, 0.05, 80, '#e08963', clay('#e08963', 0.85, stoneBumpTex, 0.02)); tr.position.set(0, 0.02, -20); g.add(tr); const z = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.16, 16, 48), clay('#fffaf2')); z.rotation.x = -Math.PI / 2; z.position.set(0, 0.09, 0); g.add(z); for (const s of [-1, 1]) g.add(tree(s * 5.5, -3, 1.3)); }
{ const g = sets.stage; g.add(ground(70, '#fbeed8', null, stoneBumpTex)); ['#9cc9f5', '#9fe0b5', '#ffe08a', '#ff9fa0'].forEach((c, i) => g.add(podium([-4.5, -1.5, 1.5, 4.5][i], c, '#ffffff'))); for (const s of [-1, 1]) g.add(tree(s * 5, -5, 1.4)); }
{ const g = sets.town; g.add(ground(70, null, (() => { const t = cobbleTex(); t.repeat.set(14, 14); return t; })())); [[-7, 2.6, 3.4, 2.6, '#ffd6cc', '#ff9a8b', '#7aa7d8'], [-3.2, 3.0, 4.4, 2.6, '#cfe9ff', '#8ab4f8', '#ffb3a0'], [1.0, 2.8, 3.2, 2.6, '#ffe9a8', '#ffb86b', '#8fcf9a'], [5.2, 3.0, 3.8, 2.6, '#d6f2d0', '#7ccf9b', '#c9a7ff']].forEach(([x, w, h, d, a, b, c]) => g.add(house(x, -5.5, w, h, d, a, b, c))); g.add(tree(-5.8, -2.2, 1.1), tree(6.2, -2.6, 1.2)); }
{ const g = sets.room; g.add(ground(40, null, (() => { const t = woodTex(); t.repeat.set(8, 8); return t; })())); add(g, cyl(2.6, 2.6, 0.03, '#fca5a5', 40, fabricMat('#fca5a5', 0.9)), 0, 0.015, 0); add(g, box(14, 9, 0.4, '#fff1e6'), 0, 4.5, -4.5); add(g, box(14, 0.35, 0.45, '#d9a77e'), 0, 0.18, -4.45); add(g, box(2.8, 2.2, 0.2, '#1e293b'), -3.0, 4.3, -4.25); add(g, sph(0.32, '#fef08a'), -2.4, 4.8, -4.15); add(g, box(1.8, 1.4, 0.12, '#d9a77e'), 2.8, 4.2, -4.25); add(g, box(1.5, 1.1, 0.14, '#bfdbfe'), 2.8, 4.2, -4.23); add(g, sph(0.45, '#8fd19e'), -4.0, 0.9, -2.8); add(g, cyl(0.32, 0.25, 0.6, '#e0906b', 14), -4.0, 0.3, -2.8); }
{ const g = sets.park; g.add(ground(60, '#74b868', grassColorTex)); const pond = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.MeshPhysicalMaterial({ color: '#60b6e8', roughness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.05 })); pond.rotation.x = -Math.PI / 2; pond.position.set(4.2, 0.02, -6.5); g.add(pond); for (const [x, z, s] of [[-5, -4, 1.5], [5.5, -3.5, 1.4]]) g.add(tree(x, z, s)); }
{ const g = sets.studio; g.add(ground(50, '#e6dcf9', null, stoneBumpTex)); const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.2, 48), clay('#ffffff', 0.45)); ped.position.set(0, 0.1, 0); g.add(ped); }
{ const g = sets.volcano; g.add(ground(70, '#785a58', null, stoneBumpTex)); add(g, new THREE.Mesh(new THREE.CylinderGeometry(1.8, 6.8, 6.2, 32), clay('#8d6e6c', 0.88, stoneBumpTex, 0.04)), 0, 3.1, -10); const cr = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 32), glowMat('#ff6b35', '#ff4500', 1.6)); cr.position.set(0, 6.15, -10); g.add(cr); }
{ const g = sets.forest; g.add(ground(70, '#6aa862', grassColorTex)); for (const [x, z, s] of [[-5.5, -3.5, 1.4], [-3, -6, 1.7], [3.2, -5.5, 1.6], [5.8, -3.5, 1.3]]) g.add(pineTree(x, z, s, '#4f9664')); }
let oceanBoat = null;
{ const g = sets.ocean; g.add(ground(80, '#6ec6f5')); const isl = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 0.35, 40), clay('#ffe4a8')); isl.position.set(0, 0.12, 0); g.add(isl); const boat = new THREE.Group(); add(boat, box(2.2, 0.5, 1.0, '#d99058'), 0, 0.3, 0); add(boat, cone(0.7, 1.3, '#ffffff', 4), 0.2, 1.4, 0); boat.position.set(3.5, 0, -7); g.add(boat); oceanBoat = boat; }
let spacePlanet = null;
{ const g = sets.space; const r = rng(42); for (let i = 0; i < 65; i++) { const st = new THREE.Mesh(new THREE.SphereGeometry(0.06 + r() * 0.06, 8, 8), glowMat('#ffffff', '#fff7cc', 1.4)); st.position.set((r() - 0.5) * 28, 1 + r() * 14, -8 - r() * 18); g.add(st); } const planet = new THREE.Group(); add(planet, sph(2.2, '#f5a673'), 0, 0, 0); const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.28, 12, 48), clay('#ffe29a')); ring.rotation.x = 1.2; planet.add(ring); planet.position.set(3.5, 4.5, -13); g.add(planet); spacePlanet = planet; add(g, new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.3, 40), clay('#cfd8e3')), 0, -0.1, 0); }
{ const g = sets.snow; g.add(ground(70, '#eef7ff')); g.add(hill(-6, -16, 7, '#ffffff'), hill(6, -18, 8, '#e3f1ff')); for (const [x, z, s] of [[-5, -4, 1.4], [5, -4, 1.5]]) g.add(pineTree(x, z, s, '#76b59c', true)); }
{ const g = sets.desert; g.add(ground(70, '#f7d294')); g.add(hill(-7, -15, 7, '#f2c179'), hill(7, -17, 8, '#f5ca86')); }

// ---------- Floating 3D Pastel Clouds ----------
const cloudsGroup = new THREE.Group();
scene.add(cloudsGroup);
const cloudMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.92, sheen: 0.5, sheenColor: new THREE.Color('#fff7ed') });
const clouds = [];
{
  const r = rng(88);
  for (let i = 0; i < 7; i++) {
    const cg = new THREE.Group();
    const puffs = [[0, 0, 0, 1.05], [-0.9, -0.15, 0.1, 0.78], [0.95, -0.18, -0.1, 0.82], [0.2, 0.45, 0, 0.72]];
    for (const [px, py, pz, pr] of puffs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(pr, 16, 12), cloudMat);
      m.position.set(px, py, pz); m.scale.set(1.2, 0.82, 0.9);
      cg.add(m);
    }
    const bx = (i - 3) * 5.2 + (r() - 0.5) * 1.8;
    const by = 6.2 + r() * 3.2;
    const bz = -15 - r() * 10;
    cg.position.set(bx, by, bz);
    cg.scale.setScalar(0.85 + r() * 0.65);
    cloudsGroup.add(cg);
    clouds.push({ g: cg, bx, by, bz, spd: 0.18 + r() * 0.22 });
  }
}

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

// ---------- 4-Season Weather Particles (rainy, dry, spring, snow) ----------
const weatherPool = [];
for (let i = 0; i < 72; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
  m.visible = false; scene.add(m); weatherPool.push(m);
}
function runWeather(w, t, cx) {
  if (!w || w === 'none') return;
  const r = rng(909);
  for (let i = 0; i < weatherPool.length; i++) {
    const m = weatherPool[i]; m.visible = true;
    if (w === 'rainy' || w === 'hujan') {
      const cyc = (t * 4.8 + r() * 5) % 5.0;
      m.material.color.set('#93c5fd'); m.material.opacity = 0.72;
      m.position.set(cx + (r() - 0.5) * 8.5, 5.8 - cyc * 1.25, (r() - 0.5) * 5.5);
      m.scale.set(0.22, 3.2, 0.22); m.rotation.set(0, 0, 0.08);
    } else if (w === 'snow' || w === 'salju') {
      const cyc = (t * (0.9 + r() * 0.5) + r() * 5) % 5.0;
      m.material.color.set('#ffffff'); m.material.opacity = 0.9;
      m.position.set(cx + (r() - 0.5) * 8.5 + Math.sin(t * 2 + i) * 0.28, 5.6 - cyc * 1.15, (r() - 0.5) * 5.5);
      m.scale.setScalar(0.75 + (i % 3) * 0.25); m.rotation.set(0, 0, 0);
    } else if (w === 'spring' || w === 'semi') {
      const cyc = (t * (0.75 + r() * 0.45) + r() * 5) % 5.0;
      m.material.color.set(['#fbcfe8', '#f9a8d4', '#fde68a', '#fecdd3'][i % 4]); m.material.opacity = 0.92;
      m.position.set(cx + (r() - 0.5) * 9.0 + Math.sin(t * 2.2 + i) * 0.55, 5.4 - cyc * 1.05, (r() - 0.5) * 5.5);
      m.scale.set(1.25, 0.35, 0.85); m.rotation.set(t * 3 + i, t * 2, i);
    } else if (w === 'dry' || w === 'kemarau') {
      const cyc = (t * 0.45 + r() * 4) % 4.0;
      m.material.color.set(['#fde68a', '#fed7aa', '#fef3c7'][i % 3]); m.material.opacity = 0.45;
      m.position.set(cx + (r() - 0.5) * 8.5 + Math.sin(t * 1.4 + i) * 0.4, 0.35 + cyc * 1.1, (r() - 0.5) * 5.0);
      m.scale.setScalar(0.55 + (i % 3) * 0.15); m.rotation.set(0, 0, 0);
    } else {
      m.visible = false;
    }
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
const gltfLoader = new GLTFLoader();
let seedIdx = 0;

async function makeGLBCharacter(spec) {
  const gltf = await gltfLoader.loadAsync(spec.glb.startsWith('http') || spec.glb.startsWith('models/') ? spec.glb : `models/${spec.glb}`);
  const root = SkeletonUtils.clone(gltf.scene);
  const mixer = new THREE.AnimationMixer(root);
  const clips = {};
  for (const c of (gltf.animations || [])) clips[c.name.toLowerCase()] = c;
  // Play first clip at t=0 so skinned bones settle before measuring Box3
  const firstClip = Object.values(clips)[0];
  if (firstClip) { mixer.clipAction(firstClip).play(); mixer.setTime(0); }
  root.updateMatrixWorld(true);
  const box3 = new THREE.Box3().setFromObject(root);
  const minY = box3.min.y;
  const h = Math.max(0.1, box3.max.y - minY);

  // Per-zone color customization (shoes, pants, shirt, hair) on any GLB mesh!
  const cShoe = spec.shoe ? new THREE.Color(spec.shoe) : null;
  const cPants = spec.pants ? new THREE.Color(spec.pants) : null;
  const cShirt = spec.shirt ? new THREE.Color(spec.shirt) : null;
  const cHair = spec.hair ? new THREE.Color(spec.hair) : null;
  let matIdx = 0;
  const bld = (spec.build || 'normal').toLowerCase();
  const fatAmt = (bld === 'fat' || bld === 'gendut') ? 0.095 * h : (bld === 'chubby' ? 0.055 * h : (bld === 'slim' || bld === 'kurus' ? -0.038 * h : 0.0));
  const halfW = Math.max(0.1, (box3.max.x - box3.min.x) * 0.5);
  const dynUniforms = {
    uTime: { value: 0 },
    uWalk: { value: 0 },
    uWave: { value: 0 },
    uTalk: { value: 0 },
    uCheer: { value: 0 },
    uHalfW: { value: halfW }
  };
  root.traverse(m => {
    if (m.isMesh) {
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      if (m.material) {
        m.material = m.material.clone();
        const uMin = minY, uSpan = h;
        const mId = matIdx++;
        m.material.customProgramCacheKey = () => `glb_tint_${mId}_${bld}_${spec.shirt || ''}_${spec.pants || ''}_${spec.shoe || ''}_${spec.hair || ''}`;
        m.material.onBeforeCompile = shader => {
          shader.uniforms.uMinY = { value: uMin };
          shader.uniforms.uSpanY = { value: uSpan };
          shader.uniforms.uFat = { value: fatAmt };
          shader.uniforms.uTime = dynUniforms.uTime;
          shader.uniforms.uWalk = dynUniforms.uWalk;
          shader.uniforms.uWave = dynUniforms.uWave;
          shader.uniforms.uTalk = dynUniforms.uTalk;
          shader.uniforms.uCheer = dynUniforms.uCheer;
          shader.uniforms.uHalfW = dynUniforms.uHalfW;
          shader.uniforms.uShoe = { value: cShoe || new THREE.Color(1, 1, 1) };
          shader.uniforms.uPants = { value: cPants || new THREE.Color(1, 1, 1) };
          shader.uniforms.uShirt = { value: cShirt || new THREE.Color(1, 1, 1) };
          shader.uniforms.uHair = { value: cHair || new THREE.Color(1, 1, 1) };
          shader.uniforms.uHasShoe = { value: cShoe ? 0.58 : 0.0 };
          shader.uniforms.uHasPants = { value: cPants ? 0.58 : 0.0 };
          shader.uniforms.uHasShirt = { value: cShirt ? 0.58 : 0.0 };
          shader.uniforms.uHasHair = { value: cHair ? 0.52 : 0.0 };
          shader.vertexShader = 'varying float vNormH;\nuniform float uMinY, uSpanY, uFat;\n' +
            shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
              vNormH = clamp((position.y - uMinY) / uSpanY, 0.0, 1.0);
              if (abs(uFat) > 0.0001 && vNormH > 0.36 && vNormH < 0.70) {
                float b = sin(((vNormH - 0.36) / 0.34) * 3.14159265);
                vec2 xz = transformed.xz;
                float r2 = length(xz);
                if (r2 > 0.001) {
                  float zBoost = xz.y > 0.0 ? 1.35 : 0.75;
                  transformed.x += (xz.x / r2) * b * uFat * 0.75;
                  transformed.z += (xz.y / r2) * b * uFat * zBoost;
                }
              }
            `);
          shader.fragmentShader = 'varying float vNormH;\nuniform vec3 uShoe, uPants, uShirt, uHair;\nuniform float uHasShoe, uHasPants, uHasShirt, uHasHair;\n' +
            shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
              float isSkin = smoothstep(0.05, 0.16, diffuseColor.r - diffuseColor.b) * smoothstep(0.35, 0.55, diffuseColor.r);
              float nonSkin = 1.0 - isSkin * 0.92;
              float wShoe = (1.0 - smoothstep(0.08, 0.13, vNormH)) * uHasShoe;
              float wPants = smoothstep(0.09, 0.14, vNormH) * (1.0 - smoothstep(0.41, 0.46, vNormH)) * uHasPants * nonSkin;
              float wShirt = smoothstep(0.42, 0.47, vNormH) * (1.0 - smoothstep(0.64, 0.69, vNormH)) * uHasShirt * nonSkin;
              float wHair = smoothstep(0.84, 0.89, vNormH) * uHasHair * nonSkin;
              vec3 tgt = diffuseColor.rgb;
              tgt = mix(tgt, uShoe * (0.45 + 0.75 * dot(diffuseColor.rgb, vec3(0.33))), wShoe);
              tgt = mix(tgt, uPants * (0.45 + 0.75 * dot(diffuseColor.rgb, vec3(0.33))), wPants);
              tgt = mix(tgt, uShirt * (0.45 + 0.75 * dot(diffuseColor.rgb, vec3(0.33))), wShirt);
              tgt = mix(tgt, uHair * (0.45 + 0.75 * dot(diffuseColor.rgb, vec3(0.33))), wHair);
              diffuseColor.rgb = tgt;
            `);
        };
      }
    }
  });

  const normScale = 2.25 / h;
  const sy = (bld === 'tall' || bld === 'tinggi') ? 1.08 : 1.0;
  const wrap = new THREE.Group();
  root.scale.setScalar(normScale * sy);
  root.updateMatrixWorld(true);
  const bxAfter = new THREE.Box3().setFromObject(root);
  root.position.y = -bxAfter.min.y;
  wrap.add(root);
  const cShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }));
  cShadow.rotation.x = -Math.PI / 2; cShadow.position.y = 0.02; wrap.add(cShadow);
  return { isGLB: true, root: wrap, model: root, mixer, clips, normScale, activeClipName: null, dynUniforms };
}

for (const [key, spec] of Object.entries(charDefs)) {
  const ch = buildCharacter(spec, seedIdx++, contactTex);
  scene.add(ch.root);
  cast[key] = ch;
}
const getActor = (who) => cast[who] || Object.values(cast)[0];
const viz3d = createViz3DManager(scene);

function poseGLB(ch, action, lt, x, y, z, ry, env = 0) {
  ch.root.position.set(x, y, z);
  ch.root.rotation.set(0, ry, 0);
  const map = {
    walk: ['walking', 'walk', 'sambadance'], walk_in: ['walking', 'walk', 'sambadance'], run: ['running', 'run'],
    jump: ['jump', 'walkjump', 'sambadance'], dance: ['dance', 'sambadance'], wave: ['wave', 'thumbsup', 'agree'],
    talk: ['yes', 'agree', 'idle', 'sambadance'], speech_podium: ['yes', 'thumbsup', 'agree', 'idle'],
    cheer: ['thumbsup', 'dance', 'sambadance', 'jump'], shock: ['no', 'headshake', 'death'],
    sad_sit: ['sitting', 'sad_pose', 'idle'], idle: ['idle', 'standing', 'sambadance']
  };
  const candidates = map[action] || ['idle', 'walking', 'sambadance'];
  let clip = null;
  for (const name of candidates) { if (ch.clips[name]) { clip = ch.clips[name]; break; } }
  if (!clip) clip = (Object.entries(ch.clips).find(([k]) => k !== 'tpose') || [])[1] || Object.values(ch.clips)[0];
  if (clip) {
    if (ch.activeClipName !== clip.name) {
      ch.mixer.stopAllAction();
      ch.mixer.clipAction(clip).reset().play();
      ch.activeClipName = clip.name;
    }
    ch.mixer.setTime(lt % Math.max(0.1, clip.duration));
    ch.root.rotation.y = ry + Math.sin(lt * 1.4) * (env > 0.05 ? 0.10 : 0.03);
    ch.root.scale.set(1, 1, 1);
  } else {
    const isMove = action === 'walk' || action === 'walk_in' || action === 'run';
    const isJump = action === 'jump' || action === 'cheer' || action === 'dance';
    const spd = action === 'run' ? 8.5 : (isMove ? 6.2 : (isJump ? 5.6 : 2.8));
    const amp = action === 'jump' ? 0.26 : (isJump ? 0.14 : (isMove ? 0.09 : 0.035));
    const bounce = Math.abs(Math.sin(lt * spd));
    const sq = Math.cos(lt * spd * 2) * (isMove || isJump ? 0.07 : 0.025 + env * 0.04);
    ch.root.position.y = y + bounce * amp;
    ch.root.scale.set(1 - sq * 0.7, 1 + sq, 1 - sq * 0.7);
    ch.root.rotation.x = (isMove ? 0.08 : 0.0) + Math.sin(lt * 4.5) * (env > 0.05 ? 0.06 : 0.015);
    ch.root.rotation.z = Math.sin(lt * spd * 0.5) * (isMove || isJump ? 0.09 : 0.04);
    ch.root.rotation.y = ry + Math.sin(lt * 1.8) * (env > 0.05 ? 0.16 : 0.06);
  }
}

// Custom unlimited-location 3D backdrop + shadow catcher + Open-Source SVG 3D Prop
const bgTexMap = {};
const svgPropTexMap = {};
const glbPropMap = {};
const texLoader = new THREE.TextureLoader();
const glbPropGroup = new THREE.Group();
scene.add(glbPropGroup);
await Promise.all((SB.scenes || []).map(async (sc) => {
  if (sc.bg_image) {
    try { const tex = await texLoader.loadAsync(sc.bg_image); tex.colorSpace = THREE.SRGBColorSpace; bgTexMap[sc.bg_image] = tex; } catch (_) {}
  }
  if (sc.prop_svg) {
    try { const tex = await texLoader.loadAsync(sc.prop_svg); tex.colorSpace = THREE.SRGBColorSpace; svgPropTexMap[sc.prop_svg] = tex; } catch (_) {}
  }
  if (sc.prop_glb && !glbPropMap[sc.prop_glb]) {
    try {
      const gltf = await gltfLoader.loadAsync(sc.prop_glb);
      const m = gltf.scene;
      m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const bx = new THREE.Box3().setFromObject(m);
      const sz = bx.getSize(new THREE.Vector3());
      const scf = 1.75 / Math.max(0.1, sz.y, sz.x, sz.z);
      m.scale.setScalar(scf);
      const bx2 = new THREE.Box3().setFromObject(m);
      const c2 = bx2.getCenter(new THREE.Vector3());
      m.position.set(-c2.x, -bx2.min.y, -c2.z);
      const wrap = new THREE.Group();
      wrap.add(m);
      wrap.visible = false;
      glbPropGroup.add(wrap);
      glbPropMap[sc.prop_glb] = wrap;
    } catch (_) {}
  }
}));

const svgPropMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(1.85, 1.85),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, alphaTest: 0.05, side: THREE.DoubleSide })
);
svgPropMesh.visible = false;
scene.add(svgPropMesh);

const roadTex = (() => {
  const t = makeNoiseTex(512, 707, (g, s, r) => {
    g.fillStyle = '#334155'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6000; i++) {
      const v = 40 + Math.floor(r() * 30);
      g.fillStyle = `rgb(${v},${v + 6},${v + 14})`;
      g.fillRect(r() * s, r() * s, 2, 2);
    }
    g.fillStyle = '#f8fafc'; g.fillRect(18, 0, 14, s); g.fillRect(s - 32, 0, 14, s);
    g.fillStyle = '#fbbf24';
    for (let y = 0; y < s; y += 64) g.fillRect(s / 2 - 7, y, 14, 34);
  }, 4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const themedFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(24, 18),
  new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85, metalness: 0.05 })
);
themedFloor.rotation.x = -Math.PI / 2; themedFloor.position.set(0, 0.0, -0.5); themedFloor.receiveShadow = true;

const bgBackdropGroup = new THREE.Group();
const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 25.8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
bgPlane.position.set(0, 4.2, -9.5);
const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.38 }));
shadowFloor.rotation.x = -Math.PI / 2; shadowFloor.position.y = 0.015; shadowFloor.receiveShadow = true;
bgBackdropGroup.add(bgPlane, themedFloor, shadowFloor); bgBackdropGroup.visible = false;
scene.add(bgBackdropGroup);

// Dynamic 3D Custom Landmark / Environment Objects per scene!
const customObjectsGroup = new THREE.Group();
scene.add(customObjectsGroup);
let lastCustomSceneIdx = -1;

function buildCustomObjects(list, x0) {
  while (customObjectsGroup.children.length) customObjectsGroup.remove(customObjectsGroup.children[0]);
  if (!Array.isArray(list) || !list.length) return;
  for (const o of list) {
    const col = o.col || '#f8fafc';
    const mat = o.glow ? glowMat(col, col, 1.35) : clay(col, 0.72, stoneBumpTex, 0.02);
    let geo;
    const sh = o.shape || 'box';
    if (sh === 'sphere') geo = new THREE.SphereGeometry(o.r || 1, 28, 20);
    else if (sh === 'cylinder') geo = new THREE.CylinderGeometry(o.rt ?? (o.r || 1), o.rb ?? (o.r || 1), o.h || 2, 32);
    else if (sh === 'cone') geo = new THREE.ConeGeometry(o.r || 1, o.h || 2, 28);
    else if (sh === 'torus') geo = new THREE.TorusGeometry(o.r || 1, o.tube || 0.2, 14, 36);
    else geo = new THREE.BoxGeometry(o.w || 2, o.h || 2, o.d || 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x0 + (o.x || 0), o.y || 0, o.z || -5);
    m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    if (o.sx || o.sy || o.sz) m.scale.set(o.sx || 1, o.sy || 1, o.sz || 1);
    m.castShadow = !o.glow; m.receiveShadow = true;
    customObjectsGroup.add(m);
  }
}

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

const smooth5 = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };

function actionPose(action, lt, e, baseX, baseZ, baseRy, expr, hat, lookX) {
  const w = Math.sin(lt * 5.2);
  const P = { x: baseX, y: 0, z: baseZ, ry: baseRy, mouth: e, bounce: 0.015 * Math.sin(lt * 2.1), expr, hat, lookX };
  switch (action) {
    case 'walk_in': {
      const s = clamp(lt / 1.6);
      const u = smooth5(s);
      const walkStop = s < 0.88 ? 1 : 1 - smooth5((s - 0.88) / 0.12);
      const turnBack = s < 0.70 ? 0 : smooth5((s - 0.70) / 0.30);
      Object.assign(P, {
        walk: lt * 6.2, walkAmt: walkStop,
        x: lerp(baseX - 2.6, baseX, u),
        ry: lerp(Math.PI * 0.48, baseRy, turnBack),
        twist: 0.06 * Math.sin(lt * 6.2) * walkStop, eR: 0.45, eL: 0.45
      });
      break;
    }
    case 'walk': Object.assign(P, { walk: lt * 5.6, walkAmt: 1, x: lerp(baseX - 1.4, baseX, smooth5(clamp(lt / 1.8))), ry: lerp(Math.PI * 0.45, baseRy, smooth5(clamp((lt - 1.2) / 0.6))), twist: 0.06 * Math.sin(lt * 5.6), eR: 0.4, eL: 0.4 }); break;
    case 'run': Object.assign(P, { walk: lt * 8.5, walkAmt: 1.0, bow: 0.16, eR: 1.05, eL: 1.05, twist: 0.09 * Math.sin(lt * 8.5) }); break;
    case 'jump': { const j = Math.abs(Math.sin(lt * 3.8)); Object.assign(P, { y: j * 0.55, sq: j < 0.12 ? (0.12 - j) * 1.6 : 0, aR: [0.2, 2.55], aL: [0.2, 2.55], eR: 0.35, eL: 0.35, hx: -0.12 * j }); break; }
    case 'wave': Object.assign(P, { aR: [0.15, 2.4 + 0.25 * w], eR: 0.55 + 0.18 * w, wRy: 0.65, aL: [0, 0.18], fR: [0.06, 0.04, 0.04, 0.06, 0.08], spreadR: 0.09, hz: 0.09 * Math.sin(lt * 2.5), hy: 0.10 * Math.sin(lt * 1.8), bounce: 0.03 * e }); break;
    case 'raise_hand': Object.assign(P, { aR: [-0.28, 2.55], eR: 0.12, wRy: 0.35, aL: [0, 0.18], fR: [0.08, 0.02, 0.04, 0.06, 0.10], spreadR: 0.08, hx: -0.06, bounce: 0.02 * Math.sin(lt * 2.4) }); break;
    case 'thumbs_up': Object.assign(P, { aR: [1.15, 0.28], eR: 0.85, wRy: 0.28, aL: [0, 0.18], fR: [0.0, 0.95, 0.95, 0.95, 0.95], hy: 0.1, expr: expr || 'happy' }); break;
    case 'peace': Object.assign(P, { aR: [0.95, 0.42], eR: 0.9, wRy: 0.45, aL: [0, 0.18], fR: [0.85, 0.0, 0.0, 0.95, 0.95], spreadR: 0.14, hz: 0.08, expr: expr || 'excited' }); break;
    case 'fist': Object.assign(P, { aR: [1.1, 0.35], eR: 0.95, wRy: 0.2, aL: [0, 0.2], fR: [0.85, 0.95, 0.95, 0.95, 0.95], bounce: 0.03 * Math.sin(lt * 3.5) }); break;
    case 'ok_sign': Object.assign(P, { aR: [1.0, 0.35], eR: 0.85, wRy: 0.35, fR: [0.78, 0.78, 0.04, 0.04, 0.04], spreadR: 0.09, expr: expr || 'happy' }); break;
    case 'palm_up': Object.assign(P, { aR: [0.95, 0.3], eR: 0.55, wRy: 1.48, aL: [0.6, 0.2], eL: 0.5, wLy: -1.48, fR: [0.08, 0.1, 0.12, 0.14, 0.16], fL: [0.08, 0.1, 0.12, 0.14, 0.16] }); break;
    case 'point': Object.assign(P, { aR: [0.35, 1.48 + 0.05 * Math.sin(lt * 3.2)], eR: 0.15, wRy: 0.25, aL: [0, 0.22], hy: 0.22, twist: -0.14, fR: [0.85, 0.0, 0.95, 0.95, 0.95] }); break;
    case 'think': Object.assign(P, { aR: [1.1, 0.3], eR: 1.45, aL: [0, 0.35], eL: 0.8, hy: 0.22 * Math.sin(lt * 1.4), hz: 0.14, fR: [0.3, 0.15, 0.6, 0.7, 0.8], expr: expr || 'curious' }); break;
    case 'pray': Object.assign(P, { aR: [1.15, -0.55], aL: [1.15, -0.55], eR: 1.15, eL: 1.15, hx: 0.15 + 0.05 * Math.sin(lt * 2.2), bow: 0.08, fR: [0.05, 0.05, 0.05, 0.05, 0.05], fL: [0.05, 0.05, 0.05, 0.05, 0.05] }); break;
    case 'eat': { const chew = Math.max(0, Math.sin(lt * 4.0)); Object.assign(P, { sit: true, y: -0.15, aR: [0.9 + 0.38 * chew, -0.2], eR: 1.1 + 0.45 * chew, aL: [0.6, 0.2], eL: 0.8, hx: 0.08 * Math.sin(lt * 4.0), mouth: chew * 0.65 }); break; }
    case 'sleep': Object.assign(P, { rx: -1.35, y: 0.72, z: -0.2, aR: [0.3, 0.2], eR: 0.7, aL: [0.3, 0.2], eL: 0.7, expr: 'sleepy', hz: 0.1 * Math.sin(lt * 1.2) }); break;
    case 'read': Object.assign(P, { aR: [0.85, -0.3], aL: [0.85, -0.3], eR: 1.1, eL: 1.1, wRy: 1.1, wLy: -1.1, hx: 0.25 + 0.04 * Math.sin(lt * 2.2), hy: 0.08 * Math.sin(lt * 1.4) }); break;
    case 'play_piano': {
      const fR = [0,1,2,3,4].map(i => 0.22 + 0.58 * Math.max(0, Math.sin(lt * 4.8 + i * 1.25)));
      const fL = [0,1,2,3,4].map(i => 0.22 + 0.58 * Math.max(0, Math.sin(lt * 4.2 + i * 1.45 + 1.0)));
      Object.assign(P, {
        sit: true, y: 0.06, bow: 0.16, hx: 0.22 + 0.04 * Math.sin(lt * 2.0), hz: 0.05 * Math.sin(lt * 1.6),
        aR: [1.08, 0.14 + 0.14 * Math.sin(lt * 1.8)], aL: [1.08, 0.14 + 0.14 * Math.cos(lt * 1.6)],
        eR: 0.45, eL: 0.45, wRx: 0.18, wLx: 0.18, wRy: -1.48, wLy: 1.48,
        fR, fL, expr: expr || 'happy'
      });
      break;
    }
    case 'type_laptop': {
      const fR = [0,1,2,3,4].map(i => 0.22 + 0.55 * Math.max(0, Math.sin(lt * 6.5 + i * 1.7)));
      const fL = [0,1,2,3,4].map(i => 0.22 + 0.55 * Math.max(0, Math.sin(lt * 6.2 + i * 1.9 + 0.8)));
      Object.assign(P, { sit: true, y: 0.02, bow: 0.12, hx: 0.20, aR: [1.08, 0.1], aL: [1.08, 0.1], eR: 0.62, eL: 0.62, wRx: 0.15, wLx: 0.15, wRy: -1.48, wLy: 1.48, fR, fL });
      break;
    }
    case 'speech_podium': Object.assign(P, { aR: [0.88, 0.35 + 0.2 * Math.sin(lt * 3.6)], eR: 0.78, aL: [0.6, 0.2], eL: 0.85, twist: 0.08 * Math.sin(lt * 2.2), bounce: 0.03 * e }); break;
    case 'debate': Object.assign(P, { aR: [0.98, 0.55 + 0.25 * Math.sin(lt * 4.5)], eR: 0.55, aL: [0.75, 0.38], eL: 0.78, lean: 0.05 * Math.sin(lt * 3.2), bounce: 0.03 * e }); break;
    case 'argue': Object.assign(P, { aR: [1.15, 0.7 + 0.2 * Math.sin(lt * 5.2)], eR: 0.45, aL: [1.05, 0.6], eL: 0.55, fR: [0.85, 0.95, 0.95, 0.95, 0.95], expr: 'angry', bounce: 0.04 * e }); break;
    case 'heart_hands': Object.assign(P, { aR: [1.25, -0.55], aL: [1.25, -0.55], eR: 1.25, eL: 1.25, wRz: 0.28, wLz: -0.28, hz: 0.08 * Math.sin(lt * 2.0), expr: 'happy' }); break;
    case 'sad_sit': Object.assign(P, { sit: true, y: -0.18, bow: 0.22, hx: 0.30, aR: [0.4, 0.1], aL: [0.4, 0.1], expr: 'sad' }); break;
    case 'dance': { const g = Math.sin(lt * 4.8); Object.assign(P, { y: Math.abs(g) * 0.12, twist: 0.18 * g, lean: 0.08 * Math.cos(lt * 2.4), aR: [0.5 + 0.45 * g, 1.35], aL: [0.5 - 0.45 * g, 1.35], eR: 0.85, eL: 0.85, footR: 0.15 * g, footL: -0.15 * g, expr: 'excited' }); break; }
    case 'clap': { const c = Math.abs(Math.sin(lt * 6.2)); Object.assign(P, { aR: [0.9, -0.48 + 0.22 * c], aL: [0.9, -0.48 + 0.22 * c], eR: 1.05, eL: 1.05, bounce: 0.025 * c, expr: 'happy' }); break; }
    case 'laugh': { const sh = Math.sin(lt * 6.5); Object.assign(P, { hx: -0.22 + 0.06 * sh, bow: -0.10, aR: [0.75, 0.35], aL: [0.75, 0.35], eR: 1.2, eL: 1.2, bounce: 0.03 * Math.abs(sh), mouth: 0.85, expr: 'excited' }); break; }
    case 'shock': Object.assign(P, { z: -0.25, bow: -0.12, aR: [1.25, 0.55], aL: [1.25, 0.55], eR: 1.5, eL: 1.5, hx: -0.08, spreadR: 0.12, spreadL: 0.12, fR: [0.05,0.05,0.05,0.05,0.05], fL: [0.05,0.05,0.05,0.05,0.05], expr: 'surprised' }); break;
    case 'whisper': Object.assign(P, { lean: 0.14, aR: [1.05, -0.28], eR: 1.45, hy: -0.22, hx: 0.08, expr: 'curious' }); break;
    case 'salute': Object.assign(P, { aR: [1.18, 0.38], eR: 1.65, wRx: -0.25, aL: [0, 0.15], hx: -0.04, fR: [0.1,0.02,0.02,0.02,0.02] }); break;
    case 'hug': Object.assign(P, { aR: [1.1, 0.22 + 0.08 * Math.sin(lt * 2.5)], aL: [1.1, 0.22 + 0.08 * Math.sin(lt * 2.5)], eR: 0.58, eL: 0.58, bow: 0.10, expr: 'happy' }); break;
    case 'high_five': Object.assign(P, { aR: [0.2, 2.7], eR: 0.2, wRy: 0.5, y: Math.abs(Math.sin(lt * 3.0)) * 0.16, spreadR: 0.1, fR: [0.05,0.05,0.05,0.05,0.05], expr: 'excited' }); break;
    case 'bow': Object.assign(P, { aR: [1.1, -0.68], aL: [1.1, -0.68], eR: 0.75, eL: 0.75, bow: 0.32 * Math.sin(clamp(lt / 1.6) * Math.PI), hx: 0.2 * Math.sin(clamp(lt / 1.6) * Math.PI) }); break;
    case 'cheer': Object.assign(P, { y: Math.abs(Math.sin(lt * 3.8)) * 0.35, aR: [0.15, 2.7], aL: [0.15, 2.7], eR: 0.3, eL: 0.3, expr: 'excited' }); break;
    case 'float': Object.assign(P, { y: 0.42 + 0.20 * Math.sin(lt * 2.0), hz: 0.12 * Math.sin(lt * 1.5), aR: [0.4, 1.15 + 0.15 * Math.sin(lt * 2.2)], aL: [0.4, 1.15 - 0.15 * Math.sin(lt * 2.2)] }); break;
    case 'talk': Object.assign(P, { aR: [0.72, 0.42 + 0.16 * Math.sin(lt * 3.8)], eR: 0.68 + 0.18 * Math.sin(lt * 3.8), aL: [0.52, 0.32 - 0.10 * Math.sin(lt * 3.1)], eL: 0.58, wRx: 0.12 * Math.sin(lt * 3.8), twist: 0.06 * Math.sin(lt * 2.4), hy: 0.09 * Math.sin(lt * 2.1), bounce: 0.03 * e }); break;
    default: Object.assign(P, { aR: [0, 0.18], aL: [0, 0.18], hz: 0.04 * Math.sin(lt * 1.6) });
  }
  return P;
}

function blendPose(A, B, u) {
  const numKeys = ['x','y','z','rx','ry','rz','bow','twist','lean','hx','hy','hz','eR','eL','wRx','wRy','wRz','wLx','wLy','wLz','footR','footL','bounce','sq','walk','walkAmt','mouth','spreadR','spreadL'];
  const out = { ...B };
  for (const k of numKeys) out[k] = lerp(A[k] || 0, B[k] || 0, u);
  const aR1 = A.aR || [0, 0.14], aR2 = B.aR || [0, 0.14];
  const aL1 = A.aL || [0, 0.14], aL2 = B.aL || [0, 0.14];
  out.aR = [lerp(aR1[0], aR2[0], u), lerp(aR1[1], aR2[1], u)];
  out.aL = [lerp(aL1[0], aL2[0], u), lerp(aL1[1], aL2[1], u)];
  const fR1 = A.fR || [0.18,0.22,0.25,0.28,0.30], fR2 = B.fR || [0.18,0.22,0.25,0.28,0.30];
  const fL1 = A.fL || [0.18,0.22,0.25,0.28,0.30], fL2 = B.fL || [0.18,0.22,0.25,0.28,0.30];
  out.fR = fR1.map((v, i) => lerp(v, fR2[i] ?? v, u));
  out.fL = fL1.map((v, i) => lerp(v, fL2[i] ?? v, u));
  return out;
}

function update(t) {
  Object.values(sets).forEach(s => s.visible = false);
  Object.values(propModels).forEach(p => p.visible = false);
  Object.values(glbPropMap).forEach(p => p.visible = false);
  svgPropMesh.visible = false;
  if (oceanBoat) { oceanBoat.position.y = Math.sin(t * 2.5) * 0.12; oceanBoat.rotation.z = Math.sin(t * 2) * 0.06; }
  if (spacePlanet) { spacePlanet.rotation.y = t * 0.25; }
  for (const m of pool) m.visible = false;
  for (const m of weatherPool) m.visible = false;
  for (const ch of Object.values(cast)) {
    if (ch.isGLB) ch.root.position.set(999, -50, 0);
    else poseCharacter(ch, { x: 999, y: -50, z: 0 }, t);
  }

  el('card').style.opacity = 0; el('mean').style.opacity = 0;
  el('bubble').style.opacity = 0; el('title').style.opacity = 0;
  el('infographic').style.opacity = 0;
  el('socialOv').style.opacity = 0;
  el('keywordPop').style.opacity = 0;
  el('splitBanner').style.opacity = 0;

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
    bgPlane.position.set(0, 4.2, -9.5);
    themedFloor.visible = true;
    if (setKey === 'city') { themedFloor.material.map = roadTex; themedFloor.material.color.set('#ffffff'); }
    else if (setKey === 'park') { themedFloor.material.map = grassColorTex; themedFloor.material.color.set('#ffffff'); }
    else if (setKey === 'room') { themedFloor.material.map = null; themedFloor.material.color.set('#d4a373'); }
    else if (setKey === 'ocean') { themedFloor.material.map = null; themedFloor.material.color.set('#e9c46a'); }
    else if (setKey === 'space') { themedFloor.material.map = null; themedFloor.material.color.set('#1e293b'); }
    else { themedFloor.material.map = null; themedFloor.material.color.set('#475569'); }
    themedFloor.material.needsUpdate = true;
    shadowFloor.visible = true;
  } else {
    bgBackdropGroup.visible = false; sets[setKey].visible = true;
    shadowFloor.visible = true;
  }

  customObjectsGroup.visible = true;
  if (activeIdx !== lastCustomSceneIdx) {
    lastCustomSceneIdx = activeIdx;
    buildCustomObjects(sc.custom_objects, x0);
  }

  const hasPianoAction = (sc.actors || []).some(a => a.action === 'play_piano' || (a.beats || []).some(b => b.action === 'play_piano'));
  const activeProp = (sc.prop && propModels[sc.prop]) ? sc.prop : (hasPianoAction ? 'piano' : null);
  if (activeProp) {
    const pm = propModels[activeProp]; pm.visible = true;
    const defZ = activeProp === 'bed' ? -1.75 : (activeProp === 'dining_table' ? 0.55 : (activeProp === 'piano' ? 0.55 : (activeProp === 'park_bench' ? -0.65 : (activeProp === 'podium_mic' ? 0.7 : (activeProp === 'study_desk' ? 0.6 : 0.45)))));
    pm.position.set(x0 + (sc.prop_x || 0), setKey === 'stage' ? 0.5 : 0, sc.prop_z !== undefined ? sc.prop_z : defZ);
    if (activeProp === 'piano') {
      for (let i = 0; i < pianoWhiteKeys.length; i++) {
        const press = Math.max(0, Math.sin(t * 7.5 + i * 1.15)) > 0.72 ? 0.024 : 0;
        pianoWhiteKeys[i].m.position.y = pianoWhiteKeys[i].baseY - press;
      }
      for (let i = 0; i < pianoBlackKeys.length; i++) {
        const press = Math.max(0, Math.sin(t * 6.4 + i * 1.65 + 0.5)) > 0.78 ? 0.022 : 0;
        pianoBlackKeys[i].m.position.y = pianoBlackKeys[i].baseY - press;
      }
    }
  }
  if (sc.prop_glb && glbPropMap[sc.prop_glb]) {
    const gp = glbPropMap[sc.prop_glb];
    gp.visible = true;
    gp.position.set(x0 + (sc.prop_x !== undefined ? sc.prop_x : -1.25), setKey === 'stage' ? 0.5 : 0, sc.prop_z !== undefined ? sc.prop_z : -0.4);
    gp.rotation.y = Math.sin(t * 0.65) * 0.25;
  }
  if (sc.prop_svg && svgPropTexMap[sc.prop_svg]) {
    svgPropMesh.visible = true;
    svgPropMesh.material.map = svgPropTexMap[sc.prop_svg];
    svgPropMesh.material.needsUpdate = true;
    svgPropMesh.position.set(x0 + (sc.prop_x !== undefined ? sc.prop_x : 1.75), 2.15 + 0.12 * Math.sin(t * 2.4), sc.prop_z !== undefined ? sc.prop_z : -1.1);
    svgPropMesh.rotation.y = Math.sin(t * 1.1) * 0.16;
  }

  warmLamp.intensity = (setKey === 'room' || activeProp === 'bed') ? 2.2 : 0;
  warmLamp.position.set(x0 - 1.8, 1.5, -0.2);

  const lt = Math.max(0, t - tl.start);
  const dur = Math.max(0.1, tl.end - tl.start);
  const p = clamp(lt / dur);

  let env = 0;
  if (t >= tl.speech_start && t <= tl.speech_start + tl.speech_dur) {
    env = tl.env[Math.floor((t - tl.speech_start) * TL.fps)] || 0;
  }

  const rawActors = sc.actors && sc.actors.length ? sc.actors : [{ who: Object.keys(cast)[0], action: 'talk', x: 0, ry: 0 }];
  // Enforce collision-free horizontal spacing between actors
  const sortedActors = rawActors.map((a, i) => ({ ...a, _origIdx: i })).sort((a, b) => (a.x || 0) - (b.x || 0));
  const minGap = activeProp === 'dining_table' ? 2.05 : 1.75;
  for (let i = 1; i < sortedActors.length; i++) {
    const prevX = sortedActors[i - 1].x || 0;
    const curX = sortedActors[i].x || 0;
    if (curX - prevX < minGap) {
      sortedActors[i].x = prevX + minGap;
    }
  }
  // Re-center group around 0 if expanded
  if (sortedActors.length > 1) {
    const mid = ((sortedActors[0].x || 0) + (sortedActors[sortedActors.length - 1].x || 0)) / 2;
    for (const a of sortedActors) a.x = (a.x || 0) - mid;
  }

  let minActorX = 0, maxActorX = 0;
  for (const a of sortedActors) {
      const k = getActor(a.who);
      const isSpeaker = (a.who === (sc.speaker || rawActors[0].who));
      const lookX = sortedActors.length > 1 ? ((a.x || 0) < 0 ? 0.015 : -0.015) : undefined;
      const ax = a.x_end !== undefined ? lerp(a.x || 0, a.x_end, eio(p)) : (a.x || 0);
      // Smart Z offset so characters never intersect props!
      let baseZ = a.z || 0;
      if (activeProp === 'dining_table' && a.z === undefined) baseZ = -0.85;
      else if (activeProp === 'piano' && a.z === undefined) baseZ = -0.42;
      else if (activeProp === 'podium_mic' && a.z === undefined) baseZ = -0.25;
      else if (activeProp === 'study_desk' && a.z === undefined) baseZ = -0.35;
      else if (activeProp === 'bed' && a.z === undefined) baseZ = 0.25;
      else if (activeProp === 'park_bench' && a.z === undefined) baseZ = -0.55;
      const az = a.z_end !== undefined ? lerp(baseZ, a.z_end, eio(p)) : baseZ;
      const hat = a.hat || charDefs[a.who]?.hat || 'none';

      if (k.isGLB) {
        let curAct = a.action || 'talk';
        let beatLt = lt;
        if (Array.isArray(a.beats) && a.beats.length) {
          let bi = 0;
          for (let i = 0; i < a.beats.length; i++) if (p >= (a.beats[i].t || 0)) bi = i;
          curAct = a.beats[bi].action || curAct;
          beatLt = Math.max(0, lt - (a.beats[bi].t || 0) * dur);
        }
        const py = (!customTex && setKey === 'studio') ? 0.20 : (setKey === 'stage' ? 0.50 : (!customTex && setKey === 'ocean' ? 0.30 : (!customTex && setKey === 'space' ? 0.05 : 0)));
        poseGLB(k, curAct, beatLt, x0 + ax, py, az, a.ry || 0, isSpeaker ? env : 0);
        minActorX = Math.min(minActorX, ax);
        maxActorX = Math.max(maxActorX, ax);
        continue;
      }

      let P;
      if (Array.isArray(a.beats) && a.beats.length) {
        let bi = 0;
        for (let i = 0; i < a.beats.length; i++) if (p >= (a.beats[i].t || 0)) bi = i;
        const cur = a.beats[bi];
        const beatLt = Math.max(0, lt - (cur.t || 0) * dur);
        P = actionPose(cur.action || 'talk', beatLt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, cur.expression || a.expression || 'happy', hat, lookX);
        if (bi > 0 && beatLt < 0.62) {
          const prev = a.beats[bi - 1];
          const prevLt = Math.max(0, lt - (prev.t || 0) * dur);
          const Pprev = actionPose(prev.action || 'talk', prevLt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, prev.expression || a.expression || 'happy', hat, lookX);
          P = blendPose(Pprev, P, smooth5(beatLt / 0.62));
        }
      } else {
        P = actionPose(a.action || 'talk', lt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, a.expression || sc.expression || 'happy', hat, lookX);
      }

      if (sc.viz_3d) {
        if (sortedActors.length === 1 && (a.x || 0) === 0) P.x = x0 - 0.85;
        else if (sortedActors.length > 1) P.x = x0 - 1.15 + sortedActors.indexOf(a) * 0.72;
      }
      if (sc.prop === 'bed' && P.rx && P.rx < -1.0) { P.z = -1.65; P.y = 0.85; }
      if (sc.prop === 'park_bench' && P.sit) { P.y = 0.12; }
      if (setKey === 'stage') P.y += 0.5;
      if (setKey === 'ocean') P.y += 0.28;
      minActorX = Math.min(minActorX, ax);
      maxActorX = Math.max(maxActorX, ax);
      poseCharacter(k, P, t);
  }

  const fxName = sc.fx || 'none';
  runFX((fxName === 'sparkles' || fxName === 'confetti' || fxName === 'hearts') ? 'none' : fxName, tl.start, t, x0, 0);
  runWeather(sc.weather || 'none', t, x0);
  viz3d.update(sc, activeIdx, t, lt, x0);

  // Track active speaker for natural focus target
  let speakerX = 0;
  const spkActor = sortedActors.find(a => a.who === (sc.speaker || rawActors[0].who));
  if (spkActor) speakerX = (spkActor.x || 0) * 0.35;

  // Auto-framing camera with dynamic FOV perspective, zoom in/out, orbit, & angles!
  const spanHalf = Math.max(1.0, (maxActorX - minActorX) / 2 + 1.15);
  const cam = sc.camera || 'medium';
  let fov = 36, focusY = 1.48, focusZ = 0, roll = sc.roll || 0, freeCam = false;
  let camX = x0, camY = 1.7, camZ = 9.0;

  if (Array.isArray(sc.cam_from) && Array.isArray(sc.cam_to)) {
    // Ease-out gliding burst: crisp initial move decaying into a smooth cinematic hold (STYLE_BIBLE)
    const u = 1 - Math.pow(1 - clamp(p), 2.35);
    camX = x0 + lerp(sc.cam_from[0], sc.cam_to[0], u);
    camY = lerp(sc.cam_from[1], sc.cam_to[1], u);
    camZ = lerp(sc.cam_from[2], sc.cam_to[2], u);
    fov = lerp(sc.fov_from || 38, sc.fov_to || 34, u);
    if (camZ < 2.5) freeCam = true;
  } else {
    const u = eio(p);
    if (cam === 'wide' || cam === 'establishing_wide') {
      camX = x0 + 0.9 * Math.sin(p * Math.PI); camY = lerp(3.0, 1.85, u); camZ = lerp(13.6, 10.4, u); fov = lerp(44, 37, u); focusY = 1.55;
    } else if (cam === 'closeup') {
      camX = x0 + speakerX + 0.25 * Math.sin(p * Math.PI); camY = lerp(1.88, 1.76, u); camZ = lerp(7.8, 6.7, u); fov = lerp(33, 28, u); focusY = 1.72;
    } else if (cam === 'zoom_in' || cam === 'push_in') {
      camX = x0 + 0.35 * Math.sin(p * Math.PI); camY = lerp(1.85, 1.66, u); camZ = lerp(10.8, 6.8, u); fov = lerp(38, 30, u); focusY = 1.6;
    } else if (cam === 'zoom_out' || cam === 'pull_back') {
      camX = x0 - 0.35 * Math.sin(p * Math.PI); camY = lerp(1.62, 2.35, u); camZ = lerp(6.8, 12.0, u); fov = lerp(30, 42, u); focusY = 1.55;
    } else if (cam === 'orbit_left') {
      const ang = lerp(0.38, -0.38, u), rad = lerp(9.4, 8.2, u);
      camX = x0 + Math.sin(ang) * rad; camZ = Math.cos(ang) * rad; camY = lerp(1.9, 1.65, u); fov = lerp(37, 34, u);
    } else if (cam === 'orbit_right') {
      const ang = lerp(-0.38, 0.38, u), rad = lerp(9.4, 8.2, u);
      camX = x0 + Math.sin(ang) * rad; camZ = Math.cos(ang) * rad; camY = lerp(1.9, 1.65, u); fov = lerp(37, 34, u);
    } else if (cam === 'orbit_360') {
      freeCam = true;
      const ang = lerp(0, Math.PI * 2, u), rad = lerp(8.5, 7.6, u);
      camX = x0 + Math.sin(ang) * rad; camZ = Math.cos(ang) * rad; camY = 2.1 + 0.3 * Math.sin(u * Math.PI * 2); fov = 38;
    } else if (cam === 'top_down' || cam === 'piano_overhead') {
      freeCam = true;
      const isP = activeProp === 'piano';
      camX = x0 + (isP ? lerp(2.35, 1.95, u) : 0.16 * Math.sin(p * Math.PI));
      camY = isP ? lerp(3.15, 2.85, u) : lerp(6.2, 5.2, u);
      camZ = isP ? 0.25 : 0.65;
      focusY = isP ? 0.96 : 1.1; focusZ = isP ? 0.22 : 0; fov = isP ? 38 : 42;
    } else if (cam === 'over_the_shoulder') {
      freeCam = true;
      const isP = activeProp === 'piano';
      camX = x0 + (isP ? -1.65 : -1.75); camY = isP ? 2.35 : 2.25; camZ = isP ? -2.25 : -2.45;
      focusY = isP ? 1.05 : 1.65; focusZ = isP ? 0.25 : 0.4; fov = 38;
    } else if (cam === 'macro_hands') {
      freeCam = true;
      const isP = activeProp === 'piano';
      camX = x0 + (isP ? 1.85 : lerp(-1.35, 1.35, u));
      camY = isP ? 1.48 : 1.45;
      camZ = isP ? lerp(-0.35, 0.25, u) : 2.2;
      focusY = isP ? 0.98 : 1.15; focusZ = isP ? 0.22 : 0.2; fov = isP ? 34 : 32;
    } else if (cam === 'low_angle') {
      camX = x0 + lerp(-0.6, 0.6, u); camY = lerp(0.72, 1.05, u); camZ = lerp(8.8, 7.6, u); fov = lerp(40, 35, u); focusY = 1.72;
    } else if (cam === 'high_angle') {
      camX = x0 + lerp(0.8, -0.8, u); camY = lerp(4.0, 2.4, u); camZ = lerp(10.6, 8.8, u); fov = lerp(40, 35, u); focusY = 1.35;
    } else if (cam === 'dolly_zoom') {
      camX = x0; camY = 1.68; camZ = lerp(7.2, 11.4, u); fov = lerp(44, 28, u); focusY = 1.6;
    } else if (cam === 'pan_left') {
      camX = x0 + lerp(2.2, -1.8, u); camY = 1.75; camZ = 9.2; fov = 36;
    } else if (cam === 'pan_right') {
      camX = x0 + lerp(-2.2, 1.8, u); camY = 1.75; camZ = 9.2; fov = 36;
    } else if (cam === 'dutch_dramatic') {
      camX = x0 + 0.4 * Math.sin(t * 2); camY = 1.55; camZ = lerp(8.6, 7.4, u); fov = lerp(38, 32, u); roll = 0.065 * Math.sin(p * Math.PI);
    } else {
      camX = x0 + 0.65 * Math.sin(t * 0.65); camY = 1.72 + 0.08 * Math.cos(t * 0.9); camZ = lerp(9.5, 8.2, u); fov = lerp(37, 34, u);
    }
  }

  // Subtle handheld cinematic breathing (never robotic tripod)
  if (!freeCam) {
    camX += 0.045 * Math.sin(t * 1.7);
    camY += 0.03 * Math.cos(t * 2.1);
  }
  if (sc.shake && lt < 0.65) {
    const shAmt = Math.exp(-lt * 6.5) * 0.22;
    camX += Math.sin(lt * 52) * shAmt;
    camY += Math.cos(lt * 47) * shAmt * 0.75;
    roll += Math.sin(lt * 40) * shAmt * 0.14;
  }

  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const minSafeZ = spanHalf / (tanHalfFov * (9 / 16));
  camera.position.set(camX, camY, freeCam ? camZ : Math.max(camZ, minSafeZ));

  const focus = new THREE.Vector3(x0 + (freeCam ? 0 : speakerX), focusY, focusZ);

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
  if (sc.infographic && typeof sc.infographic === 'object') {
    const inf = sc.infographic;
    const infEl = el('infographic');
    infEl.style.setProperty('--c', col);
    const ip = eio(clamp(lt / Math.max(0.5, dur * 0.68)));
    const esc = s => String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const tag = inf.tag ? `<span class="info-tag">${esc(inf.tag)}</span>` : '';
    let body = '';
    if (inf.type === 'stat_counter') {
      const target = Number(inf.value || 0);
      const val = Number.isInteger(target) ? Math.round(target * ip) : (target * ip).toFixed(1);
      const pct = clamp((Number(inf.percent !== undefined ? inf.percent : target) / 100) * ip) * 100;
      body = `<div class="info-big">${val}${esc(inf.unit || '')}</div><div class="info-sub">${esc(inf.subtitle || '')}</div><div class="info-pbar"><div class="info-pfill" style="width:${pct.toFixed(1)}%"></div></div>`;
    } else if (inf.type === 'bar_chart' && Array.isArray(inf.items)) {
      const maxV = Math.max(1, ...inf.items.map(it => Number(it.value || 0)));
      body = `<div class="info-bars">${inf.items.slice(0, 4).map(it => {
        const v = Number(it.value || 0);
        const w = clamp((v / maxV) * ip) * 100;
        return `<div class="info-brow"><div class="info-blbl">${esc(it.label)}</div><div class="info-btrack"><div class="info-bfill" style="width:${w.toFixed(1)}%"></div></div><div class="info-bval">${Math.round(v * ip)}${esc(it.unit || '')}</div></div>`;
      }).join('')}</div>`;
    } else if (inf.type === 'comparison') {
      body = `<div class="info-comp"><div class="info-cbox"><h4>${esc(inf.left_title)}</h4><p>${esc(inf.left_text)}</p></div><div class="info-vs">VS</div><div class="info-cbox"><h4>${esc(inf.right_title)}</h4><p>${esc(inf.right_text)}</p></div></div>`;
    } else if (inf.type === 'step_list' && Array.isArray(inf.items)) {
      body = `<div class="info-steps">${inf.items.slice(0, 4).map((txt, idx) => {
        const show = clamp((ip * inf.items.length) - idx * 0.55);
        return `<div class="info-step" style="opacity:${show.toFixed(2)};transform:translateX(${((1 - show) * -36).toFixed(1)}px)"><div class="info-snum">${idx + 1}</div><div class="info-stxt">${esc(txt)}</div></div>`;
      }).join('')}</div>`;
    }
    if (body) {
      infEl.innerHTML = `<div class="info-card"><div class="info-head"><div class="info-title">${esc(inf.title || '')}</div>${tag}</div>${body}</div>`;
      popShow(infEl, tl.start + 0.08, tl.end - 0.08, t);
    }
  }
  if (sc.social_overlay && typeof sc.social_overlay === 'object') {
    const so = sc.social_overlay;
    const soEl = el('socialOv');
    const esc = s => String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (so.type === 'breaking_news') {
      soEl.innerHTML = `<div class="bn-box"><div class="bn-tag">BREAKING NEWS</div><div class="bn-txt">${esc(so.text)}</div></div>`;
    } else if (so.type === 'chat_wa') {
      soEl.innerHTML = `<div class="wa-box"><div class="wa-who">${esc(so.author || 'Pesan Masuk')}</div><div class="wa-txt">${esc(so.text)}</div></div>`;
    } else {
      soEl.innerHTML = `<div class="cmt-box"><div class="cmt-who">@${esc(so.author || 'netizen')}</div><div class="cmt-txt">${esc(so.text)}</div></div>`;
    }
    popShow(soEl, tl.start + 0.08, tl.end - 0.08, t);
  }
  if (sc.keyword_pop) {
    const kwEl = el('keywordPop');
    const esc = s => String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    kwEl.innerHTML = `<div class="kw-txt">${esc(sc.keyword_pop)}</div>`;
    popShow(kwEl, tl.start + 0.15, Math.min(tl.end - 0.1, tl.start + 1.05), t);
  }
  if (sc.split_screen && typeof sc.split_screen === 'object') {
    const sp = sc.split_screen;
    el('spTop').textContent = sp.top_label || 'SEBELUM';
    el('spTop').style.background = sp.top_color || '#ef4444';
    el('spBot').textContent = sp.bottom_label || 'SESUDAH';
    el('spBot').style.background = sp.bottom_color || '#10b981';
    el('splitBanner').style.opacity = clamp(lt / 0.15) * clamp((tl.end - t) / 0.15);
  }
  el('badge').style.opacity = 1;
  const pf = el('progfill');
  if (pf) pf.style.width = (clamp(t / Math.max(0.1, TL.total)) * 100).toFixed(2) + '%';

  // Dynamic TikTok-style word-by-word subtitle
  const subEl = el('subtitle'), subTxt = el('subtxt');
  const spText = (sc.speech || '').trim();
  const spEnd = tl.speech_start + tl.speech_dur;
  if (spText && t >= tl.speech_start - 0.05 && t <= spEnd + 0.18) {
    const words = spText.split(/\s+/);
    const prog = clamp((t - tl.speech_start) / Math.max(0.1, tl.speech_dur));
    const curW = Math.min(words.length - 1, Math.floor(prog * words.length));
    const pageSize = 6;
    const page = Math.floor(curW / pageSize);
    const slice = words.slice(page * pageSize, (page + 1) * pageSize);
    const localIdx = curW - page * pageSize;
    subTxt.innerHTML = slice.map((w, idx) => {
      const cls = idx === localIdx ? 'w act' : (idx < localIdx ? 'w done' : 'w');
      return `<span class="${cls}">${w.replace(/</g, '&lt;')}</span>`;
    }).join('');
    subEl.style.opacity = clamp((t - (tl.speech_start - 0.05)) / 0.12) * clamp(((spEnd + 0.18) - t) / 0.12);
    subEl.style.transform = 'translateY(0px) scale(1)';
  } else {
    subEl.style.opacity = 0;
  }

  el('flash').style.opacity = 0;
  el('dip').style.opacity = 0;

  // Time-of-day mood lighting + sky + animated clouds
  const tod = sc.time_of_day || 'day';
  let bg = (sc.bg_color && sc.bg_color.startsWith('#')) ? sc.bg_color : (BG[setKey] || '#d6ecfb');
  let sunY = 11, sunX = 5.5, sunZ = 6.5;
  if (tod === 'golden_hour') {
    if (!sc.bg_color) bg = '#ffd6a5';
    sun.color.set('#ffb86c'); sun.intensity = 2.05; sunY = 6.5; sunX = 8.5;
    hemi.color.set('#ffe4c4'); hemi.groundColor.set('#8f5d46'); hemi.intensity = 0.50;
    rimLight.color.set('#ff9e5e'); rimLight.intensity = 1.45;
    cloudMat.color.set('#ffe4c4');
  } else if (tod === 'night') {
    if (!sc.bg_color && setKey !== 'room') bg = '#0f172a';
    sun.color.set('#93c5fd'); sun.intensity = 0.85; sunY = 10; sunX = -4.5;
    hemi.color.set('#334155'); hemi.groundColor.set('#1e293b'); hemi.intensity = 0.42;
    rimLight.color.set('#60a5fa'); rimLight.intensity = 1.25;
    warmLamp.intensity = Math.max(warmLamp.intensity, 2.5);
    warmLamp.position.set(x0 - 1.5, 2.2, 1.5);
    cloudMat.color.set('#334155');
  } else if (tod === 'morning') {
    if (!sc.bg_color) bg = '#cfeaff';
    sun.color.set('#fff1d6'); sun.intensity = 1.68; sunY = 8.5; sunX = -6.0;
    hemi.color.set('#e6f4ff'); hemi.groundColor.set('#cfa888'); hemi.intensity = 0.54;
    rimLight.color.set('#ffe8cc'); rimLight.intensity = 1.1;
    cloudMat.color.set('#ffffff');
  } else if (tod === 'dramatic') {
    if (!sc.bg_color) bg = '#475569';
    sun.color.set('#ffdcb8'); sun.intensity = 1.95; sunY = 9.0; sunX = 6.5;
    hemi.color.set('#94a3b8'); hemi.groundColor.set('#475569'); hemi.intensity = 0.34;
    rimLight.color.set('#ffedd5'); rimLight.intensity = 1.35;
    cloudMat.color.set('#94a3b8');
  } else {
    sun.color.set('#ffebd0'); sun.intensity = 1.85;
    hemi.color.set('#dcecff'); hemi.groundColor.set('#c49b76'); hemi.intensity = 0.48;
    rimLight.color.set('#ffe4c4'); rimLight.intensity = 1.05;
    cloudMat.color.set('#ffffff');
  }

  // Seasonal weather overrides (rainy, dry, spring, snow)
  const wth = sc.weather || 'none';
  if (wth === 'rainy' || wth === 'hujan') {
    if (!sc.bg_color && tod !== 'night') bg = '#7c8fa6';
    sun.intensity *= 0.62; sun.color.set('#cbd5e1');
    hemi.intensity = 0.55; hemi.color.set('#94a3b8');
    cloudMat.color.set(tod === 'night' ? '#1e293b' : '#475569');
    if (sc.lightning || tod === 'night' || tod === 'dramatic') {
      const bolt = ((t * 1.3) % 2.9) < 0.09 ? 1.0 : 0.0;
      if (bolt > 0) { sun.intensity = 4.2; sun.color.set('#e0f2fe'); hemi.intensity = 1.4; bg = '#94a3b8'; }
    }
  } else if (wth === 'dry' || wth === 'kemarau') {
    if (!sc.bg_color && tod === 'day') bg = '#fde68a';
    sun.intensity = Math.max(sun.intensity, 2.15); sun.color.set('#fff0b8');
    hemi.groundColor.set('#d99b66');
    cloudMat.color.set('#fffbeb');
  } else if (wth === 'spring' || wth === 'semi') {
    if (!sc.bg_color && tod === 'day') bg = '#bae6fd';
    sun.color.set('#fff5e4');
    rimLight.color.set('#fbcfe8');
    cloudMat.color.set('#fff1f2');
  } else if (wth === 'snow' || wth === 'salju') {
    if (!sc.bg_color && tod !== 'night') bg = '#dbeafe';
    sun.color.set('#f0f9ff'); sun.intensity *= 0.92;
    hemi.color.set('#e0f2fe'); hemi.groundColor.set('#cbd5e1');
    cloudMat.color.set('#f1f5f9');
  }

  cloudsGroup.visible = !customTex && setKey !== 'room' && setKey !== 'space';
  if (cloudsGroup.visible) {
    cloudsGroup.position.x = x0;
    for (const c of clouds) c.g.position.x = c.bx + Math.sin(t * c.spd) * 1.4;
  }

  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 28, 78);
  camera.lookAt(focus);
  if (roll !== 0) camera.rotation.z += roll;
  sun.position.set(focus.x + sunX, sunY, focus.z + sunZ); sun.target.position.copy(focus);
  fillLight.position.set(focus.x - 6, 5, focus.z + 5); fillLight.target.position.copy(focus);
  rimLight.position.set(focus.x - 4.5, 6.5, focus.z - 6); rimLight.target.position.copy(focus);

  gradePass.uniforms.uSeed.value = Math.floor(t * 30) * 0.137;
  gradePass.uniforms.uGolden.value = (tod === 'golden_hour' || tod === 'dramatic') ? 1.0 : 0.0;
  gradePass.uniforms.uPanelDirect.value = 0.0;
}

window.renderAt = t => { update(t); composer.render(); return true; };
window.TOTAL = TL.total; window.FPS = TL.fps;
await document.fonts.load('900 100px Nunito', 'Салом Раҳмат Salom');
await document.fonts.ready;
window.READY = true;
if (q.get('t')) window.renderAt(parseFloat(q.get('t')));

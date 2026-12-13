import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import {
  rng,
  makeCanvasTex,
  clay,
  fabricMat,
  metalMat,
  glowMat,
  stoneBumpTex,
  grassColorTex,
} from './js/textures.js';
import { buildCharacter, poseCharacter, computeSpeechVisemes } from './js/character.js';
import { createWorldSets, SX, BG } from './js/world.js';
import { createViz3DManager } from './js/viz3d.js';

const W = 1080, H = 1920;
const q = new URLSearchParams(location.search);
const RES = parseFloat(q.get('res') || '0.67');

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const eio = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));
const eob = t => {
  t = clamp(t);
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const smooth5 = t => {
  t = clamp(t);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

const add = (parent, mesh, x = 0, y = 0, z = 0) => {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};
const sph = (r, col, sx = 1, sy = 1, sz = 1, ws = 28, hs = 18, mat = null) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), mat || clay(col));
  m.scale.set(sx, sy, sz);
  return m;
};
const cyl = (rt, rb, h, col, seg = 32, mat = null) =>
  new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat || clay(col));
const box = (w, h, d, col, mat = null) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || clay(col));
const cone = (r, h, col, seg = 24, mat = null) =>
  new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat || clay(col));

// ---------- High-End WebGLRenderer & Post-Processing Pipeline ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(RES);
renderer.setSize(W, H, false);
canvas.style.width = W + 'px';
canvas.style.height = H + 'px';
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.38;

const camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 200);

const rt = new THREE.WebGLRenderTarget(Math.round(W * RES), Math.round(H * RES), {
  type: THREE.HalfFloatType,
  samples: 0,
});
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.round(W * RES), Math.round(H * RES)),
  0.16,
  0.38,
  1.45
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Clean Feature-Film Color Grading + Subtle Clarity + Split Toning (no dirty dark ink lines!)
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(Math.round(W * RES), Math.round(H * RES)) },
    uSeed: { value: 0.0 },
    uGolden: { value: 0.0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uSeed;
    uniform float uGolden;
    varying vec2 vUv;
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      // Gentle micro-clarity unsharp mask (crisp details without black edge artifacts)
      vec2 px = 1.0 / uRes;
      vec3 blur = 0.25 * (
        texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb +
        texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb +
        texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb
      );
      c = clamp(c + (c - blur) * 0.14, 0.0, 1.0);

      // Smooth filmic S-curve contrast
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);

      // Balanced natural vibrance
      const vec3 W = vec3(0.2126, 0.7152, 0.0722);
      float y = dot(c, W);
      float wS = 1.0 - smoothstep(0.0, 0.48, y);
      float wH = smoothstep(0.48, 1.0, y);
      float wM = clamp(1.0 - wS - wH, 0.0, 1.0);
      float sat = mix(1.12, 1.05, uGolden) * wM + 0.98 * wS + 1.15 * wH;
      c = clamp(vec3(y) + sat * (c - vec3(y)), 0.0, 1.0);

      // Subtle split-tone harmony: cool shadows + warm key highlights
      vec3 tintS = mix(vec3(-0.008, -0.002, 0.018), vec3(0.002, -0.006, 0.024), uGolden);
      vec3 tintH = mix(vec3(0.012, 0.006, -0.006), vec3(0.022, 0.009, -0.012), uGolden);
      c = clamp(c + wS * tintS + wH * tintH, 0.0, 1.0);

      // Soft optical vignette
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p) * 0.70710678;
      c *= 1.0 - mix(0.10, 0.14, uGolden) * smoothstep(0.48, 1.0, r);

      // Fine organic grain
      float ym = 2.0 * y - 1.0;
      float gMask = clamp(1.0 - ym * ym, 0.0, 1.0);
      float grain = (hash12(floor(vUv * uRes * 0.65) + uSeed) - 0.5) * 0.016 * gMask;
      gl_FragColor = vec4(clamp(c + grain, 0.0, 1.0), tex.a);
    }
  `,
};
const gradePass = new ShaderPass(CinematicGradeShader);
composer.addPass(gradePass);

// Soft dual-falloff AO contact shadow
const contactTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 6, 128, 128, 124);
  gr.addColorStop(0, 'rgba(10,16,32,0.50)');
  gr.addColorStop(0.40, 'rgba(15,23,42,0.24)');
  gr.addColorStop(1, 'rgba(15,23,42,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
})();

// ---------- Cinematic 4-Point Studio & Environmental Lighting ----------
const hemi = new THREE.HemisphereLight('#e0efff', '#c49b76', 0.55);
scene.add(hemi);

const sun = new THREE.DirectionalLight('#ffeed6', 1.85);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -6.0;
sun.shadow.camera.right = 6.0;
sun.shadow.camera.top = 7.0;
sun.shadow.camera.bottom = -4.0;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 34;
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.022;
sun.shadow.radius = 4.0;
scene.add(sun, sun.target);

const fillLight = new THREE.DirectionalLight('#b4d4ff', 0.42);
scene.add(fillLight, fillLight.target);

const rimLight = new THREE.DirectionalLight('#ffe4c4', 1.15);
scene.add(rimLight, rimLight.target);

const warmLamp = new THREE.PointLight('#ffbe73', 0, 12, 1.4);
scene.add(warmLamp);

// ---------- Detailed 3D Foreground Props ----------
const propsGroup = new THREE.Group();
scene.add(propsGroup);
const propModels = {};

{ const g = new THREE.Group(); add(g, box(2.6, 0.45, 1.85, '#d9a77e'), 0, 0.22, 0); add(g, box(2.4, 0.3, 1.7, '#fffaf0'), 0, 0.56, 0); add(g, box(0.28, 1.1, 1.85, '#b98962'), -1.2, 0.55, 0); add(g, box(0.6, 0.2, 0.95, '#ffffff'), -0.8, 0.8, 0); add(g, box(1.5, 0.34, 1.74, '#93c5fd', fabricMat('#93c5fd', 0.8)), 0.4, 0.62, 0); add(g, box(0.75, 0.75, 0.75, '#c48f65'), -1.8, 0.37, -0.35); add(g, cyl(0.06, 0.12, 0.35, '#64748b', 14), -1.8, 0.92, -0.35); const shade = cone(0.28, 0.32, '#fef08a', 20); shade.material = glowMat('#fef08a', '#fbbf24', 1.2); add(g, shade, -1.8, 1.18, -0.35); g.visible = false; propsGroup.add(g); propModels.bed = g; }
{ const g = new THREE.Group(); add(g, cyl(1.3, 1.3, 0.12, '#e2b185', 36), 0, 0.95, 0); add(g, cyl(0.16, 0.28, 0.95, '#b98962', 18), 0, 0.47, 0); for (const [px, pz] of [[-0.55, 0.22], [0.55, 0.22]]) { add(g, cyl(0.3, 0.24, 0.05, '#ffffff', 24), px, 1.03, pz); add(g, sph(0.15, '#fef9c3', 1, 0.65, 1), px, 1.09, pz); add(g, sph(0.08, '#ea580c', 1.2, 0.8, 0.9), px + 0.08, 1.12, pz); add(g, cyl(0.09, 0.08, 0.24, '#60a5fa', 16), px * 0.5, 1.13, pz - 0.32); } add(g, cyl(0.26, 0.2, 0.18, '#fb923c', 20), 0, 1.09, -0.35); g.visible = false; propsGroup.add(g); propModels.dining_table = g; }
{ const g = new THREE.Group(); add(g, box(2.3, 0.12, 1.1, '#d9a77e'), 0, 0.95, 0); for (const dx of [-1.0, 1.0]) add(g, cyl(0.07, 0.07, 0.95, '#b98962', 12), dx, 0.47, 0); add(g, box(0.74, 0.09, 0.52, '#ffffff'), 0, 1.05, 0.1); add(g, box(0.78, 0.04, 0.54, '#3b82f6'), 0, 1.02, 0.1); g.visible = false; propsGroup.add(g); propModels.study_desk = g; }
{ const g = new THREE.Group(); add(g, box(1.8, 0.04, 2.4, '#10b981', fabricMat('#10b981', 0.85)), 0, 0.02, 0); add(g, box(1.5, 0.05, 2.0, '#fbbf24'), 0, 0.025, 0); add(g, box(1.3, 0.055, 1.7, '#059669', fabricMat('#059669', 0.85)), 0, 0.03, 0); g.visible = false; propsGroup.add(g); propModels.prayer_mat = g; }
{ const g = new THREE.Group(); add(g, box(1.1, 1.15, 0.8, '#8b5a2b'), 0, 0.58, 0); add(g, box(1.25, 0.1, 0.9, '#a67040'), 0, 1.18, 0); add(g, cyl(0.03, 0.03, 0.35, '#1e293b', 10, metalMat('#1e293b', 0.3, 0.8)), 0, 1.38, 0.15); add(g, sph(0.06, '#334155', 1, 1, 1, 16, 12, metalMat('#475569', 0.3, 0.9)), 0, 1.56, 0.15); g.visible = false; propsGroup.add(g); propModels.podium_mic = g; }
{ const g = new THREE.Group(); add(g, box(2.4, 0.14, 0.7, '#d49a6a'), 0, 0.55, 0); add(g, box(2.4, 0.5, 0.12, '#d49a6a'), 0, 0.9, -0.3); for (const bx of [-0.95, 0.95]) add(g, cyl(0.07, 0.07, 0.55, '#334155', 10, metalMat('#334155', 0.4, 0.8)), bx, 0.27, 0); g.visible = false; propsGroup.add(g); propModels.park_bench = g; }
{ const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const log = cyl(0.1, 0.1, 1.2, '#7c5338', 10); log.rotation.z = Math.PI / 2; log.rotation.y = i * Math.PI / 4; add(g, log, 0, 0.12, 0); } const fl = cone(0.35, 0.85, '#ff7b00', 12); fl.material = glowMat('#ff7b00', '#ff4500', 1.6); add(g, fl, 0, 0.52, 0); g.visible = false; propsGroup.add(g); propModels.campfire = g; }
{ const g = new THREE.Group(); add(g, cyl(0.45, 0.5, 1.5, '#f8fafc', 24, metalMat('#f8fafc', 0.25, 0.7)), 0, 1.0, 0); add(g, cone(0.45, 0.7, '#ef4444', 24), 0, 2.1, 0); add(g, sph(0.22, '#60a5fa'), 0, 1.2, 0.4); g.visible = false; propsGroup.add(g); propModels.rocket = g; }
{ const g = new THREE.Group(); add(g, box(0.9, 0.8, 0.9, '#f472b6'), 0, 0.4, 0); add(g, box(0.94, 0.18, 0.94, '#fbbf24'), 0, 0.8, 0); add(g, box(0.18, 0.85, 0.94, '#fbbf24'), 0, 0.42, 0); g.visible = false; propsGroup.add(g); propModels.gift_box = g; }
{ const g = new THREE.Group(); for (const wx of [-0.72, 0.72]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.11, 12, 24), clay('#1e293b', 0.85)); w.position.set(wx, 0.43, 0); g.add(w); add(g, cyl(0.22, 0.22, 0.14, '#cbd5e1', 16, metalMat('#cbd5e1', 0.25, 0.9)), wx, 0.43, 0).rotation.x = Math.PI / 2; } add(g, box(1.25, 0.32, 0.36, '#ef4444'), 0, 0.72, 0); add(g, box(0.55, 0.16, 0.32, '#1e293b'), -0.18, 0.92, 0); const hb = cyl(0.04, 0.04, 0.72, '#94a3b8', 10); hb.rotation.x = Math.PI / 2; add(g, hb, 0.56, 1.08, 0); const hl = sph(0.12, '#fef08a'); hl.material = glowMat('#fef08a', '#fbbf24', 1.8); add(g, hl, 0.82, 0.88, 0); g.visible = false; propsGroup.add(g); propModels.motorcycle = g; }
{ const g = new THREE.Group(); add(g, box(2.5, 0.62, 1.25, '#3b82f6', clay('#3b82f6', 0.3)), 0, 0.55, 0); add(g, box(1.35, 0.52, 1.08, '#93c5fd'), -0.1, 1.08, 0); for (const [wx, wz] of [[-0.78, 0.62], [0.78, 0.62], [-0.78, -0.62], [0.78, -0.62]]) { const w = cyl(0.28, 0.28, 0.18, '#1e293b', 18); w.rotation.x = Math.PI / 2; add(g, w, wx, 0.28, wz); } for (const hz of [-0.4, 0.4]) { const hl = sph(0.11, '#fef08a'); hl.material = glowMat('#fef08a', '#fbbf24', 1.6); add(g, hl, 1.26, 0.56, hz); } g.visible = false; propsGroup.add(g); propModels.car = g; }
{ const g = new THREE.Group(); add(g, cone(2.1, 2.5, '#57534e', 24, clay('#57534e', 0.9, stoneBumpTex, 0.04)), 0, 1.25, 0); const cr = cyl(0.58, 0.75, 0.28, '#f97316', 18); cr.material = glowMat('#fb923c', '#ef4444', 1.9); add(g, cr, 0, 2.38, 0); g.visible = false; propsGroup.add(g); propModels.volcano = g; }
{ const g = new THREE.Group(); add(g, box(1.25, 2.3, 0.14, '#1e293b', metalMat('#1e293b', 0.25, 0.8)), 0, 1.25, 0); const scr = box(1.08, 2.04, 0.04, '#38bdf8'); scr.material = glowMat('#e0f2fe', '#38bdf8', 0.85); add(g, scr, 0, 1.25, 0.08); g.visible = false; propsGroup.add(g); propModels.smartphone_giant = g; }
{ const g = new THREE.Group(); add(g, box(2.4, 4.2, 2.0, '#64748b'), 0, 2.1, 0); for (let wy = 0.8; wy <= 3.6; wy += 0.85) for (let wx = -0.65; wx <= 0.65; wx += 0.65) { const w = box(0.36, 0.45, 0.06, '#fef08a'); w.material = glowMat('#fef08a', '#fbbf24', 0.9); add(g, w, wx, wy, 1.01); } g.visible = false; propsGroup.add(g); propModels.building = g; }

const pianoWhiteKeys = [], pianoBlackKeys = [];
{
  const g = new THREE.Group();
  const lacquer = new THREE.MeshPhysicalMaterial({ color: '#111827', roughness: 0.12, metalness: 0.1, clearcoat: 1.0, clearcoatRoughness: 0.06 });
  const ivory = new THREE.MeshPhysicalMaterial({ color: '#fefce8', roughness: 0.22, clearcoat: 0.6 });
  const ebony = new THREE.MeshPhysicalMaterial({ color: '#09090b', roughness: 0.25, clearcoat: 0.5 });
  const brass = metalMat('#f59e0b', 0.22, 0.85);
  add(g, box(2.5, 0.22, 1.35, '#111827', lacquer), 0, 0.82, 0.25);
  add(g, cyl(0.95, 0.95, 0.22, '#111827', 32, lacquer), -0.15, 0.82, 0.95);
  add(g, box(2.5, 0.22, 0.4, '#111827', lacquer), 0, 0.96, 0.12);
  for (const [lx, lz] of [[-1.08, -0.32], [1.08, -0.32], [0, 1.42]]) add(g, cyl(0.065, 0.045, 0.78, '#111827', 12, lacquer), lx, 0.39, lz);
  for (const px of [-0.12, 0, 0.12]) add(g, box(0.05, 0.03, 0.14, '#f59e0b', brass), px, 0.06, -0.05);
  const stand = box(1.1, 0.42, 0.04, '#111827', lacquer); stand.rotation.x = -0.25; add(g, stand, 0, 1.25, 0.18);
  const sheet = box(0.92, 0.34, 0.02, '#fffbeb'); sheet.rotation.x = -0.25; add(g, sheet, 0, 1.26, 0.15);
  const whiteW = 0.112, nWhite = 18, startX = -((nWhite - 1) * whiteW) / 2;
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
  add(g, box(1.25, 0.1, 0.48, '#111827', lacquer), 0, 0.52, -0.95);
  for (const bx of [-0.52, 0.52]) for (const bz of [-0.76, -1.14]) add(g, cyl(0.045, 0.035, 0.52, '#111827', 10, lacquer), bx, 0.26, bz);
  g.visible = false; propsGroup.add(g); propModels.piano = g;
}

// ---------- 15 Rich Layered 3D Environments ----------
const { sets, updateWorld } = createWorldSets(scene);

// ---------- Floating 3D Clouds & Atmospheric Particles ----------
const cloudsGroup = new THREE.Group();
scene.add(cloudsGroup);
const cloudMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.9, sheen: 0.5, sheenColor: new THREE.Color('#fff7ed') });
const clouds = [];
{
  const r = rng(88);
  for (let i = 0; i < 7; i++) {
    const cg = new THREE.Group();
    for (const [px, py, pz, pr] of [[0, 0, 0, 1.05], [-0.9, -0.15, 0.1, 0.78], [0.95, -0.18, -0.1, 0.82], [0.2, 0.45, 0, 0.72]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(pr, 16, 12), cloudMat);
      m.position.set(px, py, pz);
      m.scale.set(1.2, 0.82, 0.9);
      cg.add(m);
    }
    const bx = (i - 3) * 4.5 + (r() - 0.5) * 1.4;
    const by = 6.0 + r() * 2.8;
    const bz = -14 - r() * 8;
    cg.position.set(bx, by, bz);
    cg.scale.setScalar(0.85 + r() * 0.55);
    cloudsGroup.add(cg);
    clouds.push({ g: cg, bx, spd: 0.18 + r() * 0.22 });
  }
}

const pool = [];
const pcols = ['#ffd166', '#ff8fa3', '#8ecbff', '#a5e8b0', '#c9a7ff', '#ffffff'];
for (let i = 0; i < 80; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: pcols[i % 6] }));
  m.visible = false;
  scene.add(m);
  pool.push(m);
}
function runFX(fx, t0, t, cx, cz) {
  if (!fx || fx === 'none') return;
  const s = Math.max(0, t - t0), r = rng(Math.floor(t0 * 100) + 7);
  for (let i = 0; i < pool.length; i++) {
    const m = pool[i];
    m.visible = true;
    if (fx === 'fire' || fx === 'lava') {
      const cyc = (s * (0.9 + r() * 0.8) + r() * 2) % 2.2;
      m.material.color.set(['#ff4500', '#ff7b00', '#ffd000'][i % 3]);
      m.position.set(cx + (r() - 0.5) * (fx === 'lava' ? 2.5 : 5.5), (fx === 'lava' ? 3.2 : 0.2) + cyc * 2.1, cz - 3 - r() * 5);
      m.scale.setScalar(Math.max(0.2, (1.7 - cyc * 0.65) * 1.3));
    } else if (fx === 'smoke') {
      const cyc = (s * 0.5 + r() * 3) % 3.0;
      m.material.color.set(['#8c8c8c', '#a8a8a8', '#6e6e6e'][i % 3]);
      m.position.set(cx + (r() - 0.5) * 4.5 + Math.sin(s * 2 + i) * 0.3, 0.5 + cyc * 1.8, cz - 3 - r() * 5);
      m.scale.setScalar(1.4 + cyc * 1.1);
    } else if (fx === 'rain' || fx === 'snow') {
      const cyc = (s * (fx === 'rain' ? 4.5 : 1.3) + r() * 5) % 5.0;
      m.material.color.set(fx === 'rain' ? '#7cc4ff' : '#ffffff');
      m.position.set(cx + (r() - 0.5) * 7, 5.5 - cyc * 1.1, cz + (r() - 0.5) * 4);
      m.scale.set(fx === 'rain' ? 0.25 : 0.85, fx === 'rain' ? 2.4 : 0.85, 0.25);
    } else if (fx === 'bubbles') {
      const cyc = (s * 0.8 + r() * 4) % 4.0;
      m.material.color.set('#d4f1ff');
      m.position.set(cx + (r() - 0.5) * 5.5 + Math.sin(s * 3 + i) * 0.2, 0.2 + cyc * 1.3, cz + (r() - 0.5) * 4);
      m.scale.setScalar(0.75 + (i % 3) * 0.28);
    } else {
      m.visible = false;
    }
  }
}

const weatherPool = [];
for (let i = 0; i < 72; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.82 }));
  m.visible = false;
  scene.add(m);
  weatherPool.push(m);
}
function runWeather(w, t, cx) {
  if (!w || w === 'none') return;
  const r = rng(909);
  for (let i = 0; i < weatherPool.length; i++) {
    const m = weatherPool[i];
    m.visible = true;
    if (w === 'rainy' || w === 'hujan') {
      const cyc = (t * 4.8 + r() * 5) % 5.0;
      m.material.color.set('#93c5fd'); m.material.opacity = 0.70;
      m.position.set(cx + (r() - 0.5) * 8.5, 5.8 - cyc * 1.25, (r() - 0.5) * 5.5);
      m.scale.set(0.20, 3.2, 0.20); m.rotation.set(0, 0, 0.08);
    } else if (w === 'snow' || w === 'salju') {
      const cyc = (t * (0.9 + r() * 0.5) + r() * 5) % 5.0;
      m.material.color.set('#ffffff'); m.material.opacity = 0.88;
      m.position.set(cx + (r() - 0.5) * 8.5 + Math.sin(t * 2 + i) * 0.28, 5.6 - cyc * 1.15, (r() - 0.5) * 5.5);
      m.scale.setScalar(0.75 + (i % 3) * 0.25); m.rotation.set(0, 0, 0);
    } else if (w === 'spring' || w === 'semi') {
      const cyc = (t * (0.75 + r() * 0.45) + r() * 5) % 5.0;
      m.material.color.set(['#fbcfe8', '#f9a8d4', '#fde68a', '#fecdd3'][i % 4]); m.material.opacity = 0.90;
      m.position.set(cx + (r() - 0.5) * 9.0 + Math.sin(t * 2.2 + i) * 0.55, 5.4 - cyc * 1.05, (r() - 0.5) * 5.5);
      m.scale.set(1.2, 0.35, 0.85); m.rotation.set(t * 3 + i, t * 2, i);
    } else if (w === 'dry' || w === 'kemarau') {
      const cyc = (t * 0.45 + r() * 4) % 4.0;
      m.material.color.set(['#fde68a', '#fed7aa', '#fef3c7'][i % 3]); m.material.opacity = 0.40;
      m.position.set(cx + (r() - 0.5) * 8.5 + Math.sin(t * 1.4 + i) * 0.4, 0.35 + cyc * 1.1, (r() - 0.5) * 5.0);
      m.scale.setScalar(0.50 + (i % 3) * 0.15); m.rotation.set(0, 0, 0);
    } else {
      m.visible = false;
    }
  }
}

// ---------- Dynamic Storyboard, Cast & 3D Scientific Visualizer ----------
const TL = await (await fetch('timeline.json')).json();
const SB = await (await fetch('storyboard.json')).json();
const el = id => document.getElementById(id);
el('badge').firstChild.textContent = SB.badge || 'Video 3D Edukasi';

const cast = {};
const charDefs = SB.characters || {
  girl: { gender: 'female', age: 'teen', role: 'school', skin: '#f7ceb2', hair: '#3b241c', shirt: '#ffffff', pants: '#1e3a8a' },
  boy: { gender: 'male', age: 'teen', role: 'casual', skin: '#edb996', hair: '#261a15', shirt: '#2563eb', pants: '#1e293b' },
};
let seedIdx = 0;
for (const [key, spec] of Object.entries(charDefs)) {
  const ch = buildCharacter(spec, seedIdx++, contactTex);
  scene.add(ch.root);
  cast[key] = ch;
}
const getActor = who => cast[who] || Object.values(cast)[0];
const viz3d = createViz3DManager(scene);

// ---------- Backdrop, Props & Custom 3D Landmarks ----------
const gltfLoader = new GLTFLoader();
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
      m.scale.setScalar(1.75 / Math.max(0.1, sz.y, sz.x, sz.z));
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
  new THREE.PlaneGeometry(1.75, 1.75),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, alphaTest: 0.05, side: THREE.DoubleSide })
);
svgPropMesh.visible = false;
scene.add(svgPropMesh);

const roadTex = makeCanvasTex(512, 707, (g, s, r) => {
  g.fillStyle = '#334155'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 5000; i++) {
    const v = 40 + Math.floor(r() * 30);
    g.fillStyle = `rgb(${v},${v + 6},${v + 14})`;
    g.fillRect(r() * s, r() * s, 2, 2);
  }
  g.fillStyle = '#f8fafc'; g.fillRect(18, 0, 14, s); g.fillRect(s - 32, 0, 14, s);
  g.fillStyle = '#fbbf24';
  for (let y = 0; y < s; y += 64) g.fillRect(s / 2 - 7, y, 14, 34);
}, 4, true);

const themedFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(24, 18),
  new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.84, metalness: 0.04 })
);
themedFloor.rotation.x = -Math.PI / 2;
themedFloor.position.set(0, 0.0, -0.5);
themedFloor.receiveShadow = true;

const bgBackdropGroup = new THREE.Group();
const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 25.8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
bgPlane.position.set(0, 4.2, -9.5);
const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.36 }));
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = 0.015;
shadowFloor.receiveShadow = true;
bgBackdropGroup.add(bgPlane, themedFloor, shadowFloor);
bgBackdropGroup.visible = false;
scene.add(bgBackdropGroup);

const customObjectsGroup = new THREE.Group();
scene.add(customObjectsGroup);
let lastCustomSceneIdx = -1;

function buildCustomObjects(list, x0) {
  while (customObjectsGroup.children.length) {
    const ch = customObjectsGroup.children.pop();
    if (ch.geometry) ch.geometry.dispose();
  }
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
    m.castShadow = !o.glow;
    m.receiveShadow = true;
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

// ---------- Rich Articulated Action State Machine ----------
function actionPose(action, lt, e, baseX, baseZ, baseRy, expr, hat, lookX, vizTarget = null) {
  const w = Math.sin(lt * 5.0);
  const P = { x: baseX, y: 0, z: baseZ, ry: baseRy, mouth: e, bounce: 0.006 * Math.sin(lt * 2.1), expr, hat, lookX };
  switch (action) {
    case 'walk_in': {
      const s = clamp(lt / 1.55);
      const u = smooth5(s);
      const walkStop = s < 0.86 ? 1 : 1 - smooth5((s - 0.86) / 0.14);
      const turnBack = s < 0.68 ? 0 : smooth5((s - 0.68) / 0.32);
      Object.assign(P, {
        walk: lt * 6.0, walkAmt: walkStop,
        x: lerp(baseX - 2.3, baseX, u),
        ry: lerp(Math.PI * 0.46, baseRy, turnBack),
        twist: 0.06 * Math.sin(lt * 6.0) * walkStop, eR: 0.42, eL: 0.42,
      });
      break;
    }
    case 'walk': Object.assign(P, { walk: lt * 5.6, walkAmt: 1, x: lerp(baseX - 1.3, baseX, smooth5(clamp(lt / 1.8))), ry: lerp(Math.PI * 0.44, baseRy, smooth5(clamp((lt - 1.2) / 0.6))), twist: 0.06 * Math.sin(lt * 5.6), eR: 0.38, eL: 0.38 }); break;
    case 'run': Object.assign(P, { walk: lt * 8.4, walkAmt: 1.0, bow: 0.15, eR: 1.02, eL: 1.02, twist: 0.09 * Math.sin(lt * 8.4) }); break;
    case 'jump': { const j = Math.abs(Math.sin(lt * 3.8)); Object.assign(P, { y: j * 0.50, sq: j < 0.12 ? (0.12 - j) * 1.4 : 0, aR: [0.2, 2.45], aL: [0.2, 2.45], eR: 0.35, eL: 0.35, hx: -0.10 * j }); break; }
    case 'wave': Object.assign(P, { aR: [0.15, 2.35 + 0.22 * w], eR: 0.55 + 0.18 * w, wRy: 0.6, aL: [0, 0.14], fR: [0.06, 0.04, 0.04, 0.06, 0.08], spreadR: 0.09, hz: 0.08 * Math.sin(lt * 2.5), hy: 0.09 * Math.sin(lt * 1.8), bounce: 0.008 * Math.sin(lt * 2.4) }); break;
    case 'raise_hand': Object.assign(P, { aR: [-0.24, 2.48], eR: 0.12, wRy: 0.35, aL: [0, 0.14], fR: [0.08, 0.02, 0.04, 0.06, 0.10], spreadR: 0.08, hx: -0.05 }); break;
    case 'thumbs_up': Object.assign(P, { aR: [1.12, 0.25], eR: 0.85, wRy: 0.28, aL: [0, 0.14], fR: [0.0, 0.95, 0.95, 0.95, 0.95], hy: 0.08, expr: expr || 'happy' }); break;
    case 'peace': Object.assign(P, { aR: [0.95, 0.40], eR: 0.9, wRy: 0.45, aL: [0, 0.14], fR: [0.85, 0.0, 0.0, 0.95, 0.95], spreadR: 0.14, hz: 0.07, expr: expr || 'excited' }); break;
    case 'fist': Object.assign(P, { aR: [1.08, 0.32], eR: 0.95, wRy: 0.2, aL: [0, 0.16], fR: [0.85, 0.95, 0.95, 0.95, 0.95], bounce: 0.012 * Math.sin(lt * 3.2) }); break;
    case 'ok_sign': Object.assign(P, { aR: [1.0, 0.32], eR: 0.85, wRy: 0.35, fR: [0.78, 0.78, 0.04, 0.04, 0.04], spreadR: 0.09, expr: expr || 'happy' }); break;
    case 'palm_up': Object.assign(P, { aR: [0.92, 0.28], eR: 0.55, wRy: 1.45, aL: [0.58, 0.18], eL: 0.5, wLy: -1.45, fR: [0.08, 0.1, 0.12, 0.14, 0.16], fL: [0.08, 0.1, 0.12, 0.14, 0.16] }); break;
    case 'point':
      Object.assign(P, {
        aR: [0.42, 1.28 + 0.05 * Math.sin(lt * 3.2)], eR: 0.16, wRy: 0.25, aL: [0, 0.16],
        hy: vizTarget ? 0.24 : 0.18, twist: -0.12, fR: [0.85, 0.0, 0.95, 0.95, 0.95],
        ikTargetR: vizTarget || null,
      });
      break;
    case 'think': Object.assign(P, { aR: [1.08, 0.26], eR: 1.42, aL: [0, 0.28], eL: 0.75, hy: 0.18 * Math.sin(lt * 1.4), hz: 0.11, fR: [0.3, 0.15, 0.6, 0.7, 0.8], expr: expr || 'curious' }); break;
    case 'pray': Object.assign(P, { aR: [1.12, -0.52], aL: [1.12, -0.52], eR: 1.12, eL: 1.12, hx: 0.14 + 0.04 * Math.sin(lt * 2.2), bow: 0.07, fR: [0.05, 0.05, 0.05, 0.05, 0.05], fL: [0.05, 0.05, 0.05, 0.05, 0.05] }); break;
    case 'eat': { const chew = Math.max(0, Math.sin(lt * 4.0)); Object.assign(P, { sit: true, aR: [0.9 + 0.35 * chew, -0.18], eR: 1.1 + 0.42 * chew, aL: [0.58, 0.18], eL: 0.78, hx: 0.07 * Math.sin(lt * 4.0), mouth: chew * 0.65 }); break; }
    case 'sleep': Object.assign(P, { rx: -1.35, y: 0.72, z: -0.2, aR: [0.28, 0.18], eR: 0.68, aL: [0.28, 0.18], eL: 0.68, expr: 'sleepy', hz: 0.08 * Math.sin(lt * 1.2) }); break;
    case 'read': Object.assign(P, { aR: [0.85, -0.28], aL: [0.85, -0.28], eR: 1.08, eL: 1.08, wRy: 1.1, wLy: -1.1, hx: 0.22 + 0.04 * Math.sin(lt * 2.2), hy: 0.07 * Math.sin(lt * 1.4) }); break;
    case 'play_piano': {
      const fR = [0,1,2,3,4].map(i => 0.22 + 0.56 * Math.max(0, Math.sin(lt * 4.8 + i * 1.25)));
      const fL = [0,1,2,3,4].map(i => 0.22 + 0.56 * Math.max(0, Math.sin(lt * 4.2 + i * 1.45 + 1.0)));
      Object.assign(P, { sit: true, y: 0.06, bow: 0.14, hx: 0.20 + 0.04 * Math.sin(lt * 2.0), aR: [1.05, 0.14 + 0.12 * Math.sin(lt * 1.8)], aL: [1.05, 0.14 + 0.12 * Math.cos(lt * 1.6)], eR: 0.45, eL: 0.45, wRx: 0.18, wLx: 0.18, wRy: -1.45, wLy: 1.45, fR, fL, expr: expr || 'happy' });
      break;
    }
    case 'type_laptop': {
      const fR = [0,1,2,3,4].map(i => 0.22 + 0.52 * Math.max(0, Math.sin(lt * 6.5 + i * 1.7)));
      const fL = [0,1,2,3,4].map(i => 0.22 + 0.52 * Math.max(0, Math.sin(lt * 6.2 + i * 1.9 + 0.8)));
      Object.assign(P, { sit: true, y: 0.02, bow: 0.11, hx: 0.18, aR: [1.05, 0.1], aL: [1.05, 0.1], eR: 0.62, eL: 0.62, wRx: 0.15, wLx: 0.15, wRy: -1.45, wLy: 1.45, fR, fL });
      break;
    }
    case 'speech_podium': Object.assign(P, { aR: [0.85, 0.32 + 0.18 * Math.sin(lt * 3.6)], eR: 0.75, aL: [0.58, 0.18], eL: 0.82, twist: 0.07 * Math.sin(lt * 2.2), bounce: 0.008 * Math.sin(lt * 2.4) }); break;
    case 'debate': Object.assign(P, { aR: [0.95, 0.50 + 0.22 * Math.sin(lt * 4.5)], eR: 0.55, aL: [0.72, 0.35], eL: 0.75, lean: 0.05 * Math.sin(lt * 3.2), bounce: 0.008 * Math.sin(lt * 2.6) }); break;
    case 'argue': Object.assign(P, { aR: [1.12, 0.65 + 0.18 * Math.sin(lt * 5.2)], eR: 0.45, aL: [1.02, 0.55], eL: 0.55, fR: [0.85, 0.95, 0.95, 0.95, 0.95], expr: 'angry', bounce: 0.010 * Math.sin(lt * 3.0) }); break;
    case 'heart_hands': Object.assign(P, { aR: [1.22, -0.52], aL: [1.22, -0.52], eR: 1.22, eL: 1.22, wRz: 0.28, wLz: -0.28, hz: 0.07 * Math.sin(lt * 2.0), expr: 'happy' }); break;
    case 'sad_sit': Object.assign(P, { sit: true, bow: 0.20, hx: 0.26, aR: [0.38, 0.1], aL: [0.38, 0.1], expr: 'sad' }); break;
    case 'dance': { const g = Math.sin(lt * 4.8); Object.assign(P, { y: Math.abs(g) * 0.11, twist: 0.16 * g, lean: 0.07 * Math.cos(lt * 2.4), aR: [0.5 + 0.42 * g, 1.3], aL: [0.5 - 0.42 * g, 1.3], eR: 0.85, eL: 0.85, footR: 0.14 * g, footL: -0.14 * g, expr: 'excited' }); break; }
    case 'clap': { const c = Math.abs(Math.sin(lt * 6.2)); Object.assign(P, { aR: [0.88, -0.45 + 0.20 * c], aL: [0.88, -0.45 + 0.20 * c], eR: 1.05, eL: 1.05, bounce: 0.016 * c, expr: 'happy' }); break; }
    case 'laugh': { const sh = Math.sin(lt * 6.5); Object.assign(P, { hx: -0.18 + 0.05 * sh, bow: -0.08, aR: [0.72, 0.32], aL: [0.72, 0.32], eR: 1.15, eL: 1.15, bounce: 0.018 * Math.abs(sh), mouth: 0.78, expr: 'excited' }); break; }
    case 'shock': Object.assign(P, { z: baseZ - 0.2, bow: -0.10, aR: [1.2, 0.5], aL: [1.2, 0.5], eR: 1.45, eL: 1.45, hx: -0.07, spreadR: 0.11, spreadL: 0.11, fR: [0.05,0.05,0.05,0.05,0.05], fL: [0.05,0.05,0.05,0.05,0.05], expr: 'surprised' }); break;
    case 'whisper': Object.assign(P, { lean: 0.12, aR: [1.02, -0.25], eR: 1.4, hy: -0.20, hx: 0.07, expr: 'curious' }); break;
    case 'salute': Object.assign(P, { aR: [1.15, 0.36], eR: 1.6, wRx: -0.25, aL: [0, 0.12], hx: -0.04, fR: [0.1,0.02,0.02,0.02,0.02] }); break;
    case 'hug': Object.assign(P, { aR: [1.08, 0.22 + 0.08 * Math.sin(lt * 2.5)], aL: [1.08, 0.22 + 0.08 * Math.sin(lt * 2.5)], eR: 0.58, eL: 0.58, bow: 0.08, expr: 'happy' }); break;
    case 'high_five': Object.assign(P, { aR: [0.2, 2.55], eR: 0.2, wRy: 0.5, y: Math.abs(Math.sin(lt * 3.0)) * 0.14, spreadR: 0.1, fR: [0.05,0.05,0.05,0.05,0.05], expr: 'excited' }); break;
    case 'bow': Object.assign(P, { aR: [1.05, -0.62], aL: [1.05, -0.62], eR: 0.75, eL: 0.75, bow: 0.28 * Math.sin(clamp(lt / 1.6) * Math.PI), hx: 0.18 * Math.sin(clamp(lt / 1.6) * Math.PI) }); break;
    case 'cheer': Object.assign(P, { y: Math.abs(Math.sin(lt * 3.8)) * 0.30, aR: [0.15, 2.55], aL: [0.15, 2.55], eR: 0.3, eL: 0.3, expr: 'excited' }); break;
    case 'float': Object.assign(P, { y: 0.40 + 0.18 * Math.sin(lt * 2.0), hz: 0.10 * Math.sin(lt * 1.5), aR: [0.38, 1.1 + 0.14 * Math.sin(lt * 2.2)], aL: [0.38, 1.1 - 0.14 * Math.sin(lt * 2.2)] }); break;
    case 'talk': Object.assign(P, { aR: [0.68, 0.36 + 0.15 * Math.sin(lt * 3.6)], eR: 0.65 + 0.16 * Math.sin(lt * 3.6), aL: [0.48, 0.26 - 0.09 * Math.sin(lt * 3.0)], eL: 0.55, wRx: 0.10 * Math.sin(lt * 3.6), twist: 0.05 * Math.sin(lt * 2.3), hy: 0.07 * Math.sin(lt * 2.0), bounce: 0.008 * Math.sin(lt * 2.2) }); break;
    default: Object.assign(P, { aR: [0, 0.12], aL: [0, 0.12], hz: 0.035 * Math.sin(lt * 1.6) });
  }
  return P;
}

function blendPose(A, B, u) {
  const numKeys = ['x','y','z','rx','ry','rz','bow','twist','lean','hx','hy','hz','eR','eL','wRx','wRy','wRz','wLx','wLy','wLz','footR','footL','bounce','sq','walk','walkAmt','mouth','spreadR','spreadL'];
  const out = { ...B };
  for (const k of numKeys) out[k] = lerp(A[k] || 0, B[k] || 0, u);
  const aR1 = A.aR || [0, 0.12], aR2 = B.aR || [0, 0.12];
  const aL1 = A.aL || [0, 0.12], aL2 = B.aL || [0, 0.12];
  out.aR = [lerp(aR1[0], aR2[0], u), lerp(aR1[1], aR2[1], u)];
  out.aL = [lerp(aL1[0], aL2[0], u), lerp(aL1[1], aL2[1], u)];
  const fR1 = A.fR || [0.18,0.22,0.25,0.28,0.30], fR2 = B.fR || [0.18,0.22,0.25,0.28,0.30];
  const fL1 = A.fL || [0.18,0.22,0.25,0.28,0.30], fL2 = B.fL || [0.18,0.22,0.25,0.28,0.30];
  out.fR = fR1.map((v, i) => lerp(v, fR2[i] ?? v, u));
  out.fL = fL1.map((v, i) => lerp(v, fL2[i] ?? v, u));
  return out;
}

const _prevCamPos = new THREE.Vector3();
const _prevFocus = new THREE.Vector3();
let _prevSceneIdx = -1;

// ---------- Main Frame Update Loop ----------
function update(t) {
  Object.values(sets).forEach(s => { s.visible = false; });
  Object.values(propModels).forEach(p => { p.visible = false; });
  Object.values(glbPropMap).forEach(p => { p.visible = false; });
  svgPropMesh.visible = false;
  for (const m of pool) m.visible = false;
  for (const m of weatherPool) m.visible = false;
  for (const ch of Object.values(cast)) {
    poseCharacter(ch, { x: 999, y: -50, z: 0 }, t);
  }

  el('card').style.opacity = 0; el('mean').style.opacity = 0;
  el('bubble').style.opacity = 0; el('title').style.opacity = 0;
  el('infographic').style.opacity = 0;
  el('socialOv').style.opacity = 0;
  el('keywordPop').style.opacity = 0;
  el('splitBanner').style.opacity = 0;

  let activeIdx = SB.scenes.length - 1;
  for (let i = 0; i < TL.scenes.length; i++) {
    if (t < TL.scenes[i].end) { activeIdx = i; break; }
  }
  const sc = SB.scenes[activeIdx];
  const tl = TL.scenes[activeIdx];
  const setKey = sets[sc.set] ? sc.set : 'park';
  const x0 = SX[setKey];

  const customTex = sc.bg_image && bgTexMap[sc.bg_image];
  if (customTex) {
    bgPlane.material.map = customTex;
    bgPlane.material.needsUpdate = true;
    bgBackdropGroup.position.x = x0;
    bgBackdropGroup.visible = true;
    themedFloor.visible = true;
    if (setKey === 'city' || setKey === 'town') { themedFloor.material.map = roadTex; themedFloor.material.color.set('#ffffff'); }
    else if (setKey === 'park' || setKey === 'forest') { themedFloor.material.map = grassColorTex; themedFloor.material.color.set('#ffffff'); }
    else if (setKey === 'room' || setKey === 'classroom') { themedFloor.material.map = null; themedFloor.material.color.set('#d4a373'); }
    else if (setKey === 'ocean') { themedFloor.material.map = null; themedFloor.material.color.set('#e9c46a'); }
    else if (setKey === 'space' || setKey === 'studio') { themedFloor.material.map = null; themedFloor.material.color.set('#1e293b'); }
    else { themedFloor.material.map = null; themedFloor.material.color.set('#cbd5e1'); }
    themedFloor.material.needsUpdate = true;
    shadowFloor.visible = true;
  } else {
    bgBackdropGroup.visible = false;
    sets[setKey].visible = true;
    updateWorld(t, setKey);
  }

  customObjectsGroup.visible = true;
  if (activeIdx !== lastCustomSceneIdx) {
    lastCustomSceneIdx = activeIdx;
    buildCustomObjects(sc.custom_objects, x0);
  }

  const hasPianoAction = (sc.actors || []).some(a => a.action === 'play_piano' || (a.beats || []).some(b => b.action === 'play_piano'));
  const activeProp = (sc.prop && propModels[sc.prop]) ? sc.prop : (hasPianoAction ? 'piano' : null);
  if (activeProp) {
    const pm = propModels[activeProp];
    pm.visible = true;
    const defZ = activeProp === 'bed' ? -1.75 : (activeProp === 'dining_table' ? 0.55 : (activeProp === 'piano' ? 0.55 : (activeProp === 'park_bench' ? -0.65 : (activeProp === 'podium_mic' ? 0.7 : (activeProp === 'study_desk' ? 0.6 : 0.45)))));
    pm.position.set(x0 + (sc.prop_x || 0), setKey === 'stage' ? 0.5 : 0, sc.prop_z !== undefined ? sc.prop_z : defZ);
    if (activeProp === 'piano') {
      for (let i = 0; i < pianoWhiteKeys.length; i++) {
        pianoWhiteKeys[i].m.position.y = pianoWhiteKeys[i].baseY - (Math.max(0, Math.sin(t * 7.5 + i * 1.15)) > 0.72 ? 0.024 : 0);
      }
      for (let i = 0; i < pianoBlackKeys.length; i++) {
        pianoBlackKeys[i].m.position.y = pianoBlackKeys[i].baseY - (Math.max(0, Math.sin(t * 6.4 + i * 1.65 + 0.5)) > 0.78 ? 0.022 : 0);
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
    svgPropMesh.position.set(x0 + (sc.prop_x !== undefined ? sc.prop_x : 1.55), 2.15 + 0.10 * Math.sin(t * 2.4), sc.prop_z !== undefined ? sc.prop_z : -1.1);
    svgPropMesh.rotation.y = Math.sin(t * 1.1) * 0.14;
  }

  warmLamp.intensity = (setKey === 'room' || activeProp === 'bed') ? 2.0 : 0;
  warmLamp.position.set(x0 - 1.8, 1.5, -0.2);

  const lt = Math.max(0, t - tl.start);
  const dur = Math.max(0.1, tl.end - tl.start);
  const p = clamp(lt / dur);

  let env = 0;
  let speechProg = 0;
  if (t >= tl.speech_start && t <= tl.speech_start + tl.speech_dur) {
    speechProg = clamp((t - tl.speech_start) / Math.max(0.1, tl.speech_dur));
    if (Array.isArray(tl.env) && tl.env.length) {
      const fi = Math.floor((t - tl.speech_start) * TL.fps);
      const w = [0.15, 0.20, 0.30, 0.20, 0.15];
      for (let k = -2; k <= 2; k++) {
        env += (tl.env[clamp(fi + k, 0, tl.env.length - 1)] || 0) * w[k + 2];
      }
    }
  }
  const activeVisemes = computeSpeechVisemes(sc.speech || '', speechProg, env);

  const hasViz3D = !!(sc.viz_3d && sc.viz_3d !== 'none');
  const vizWorldCenter = hasViz3D ? new THREE.Vector3(x0 + 0.52, 1.35, -0.75) : null;

  const rawActors = sc.actors && sc.actors.length ? sc.actors : [{ who: Object.keys(cast)[0], action: 'talk', x: 0, ry: 0 }];
  const sortedActors = rawActors.map((a, i) => ({ ...a, _origIdx: i })).sort((a, b) => (a.x || 0) - (b.x || 0));

  if (hasViz3D) {
    // Rule-of-Thirds: place actors cleanly on left third facing slightly toward the 3D simulation!
    if (sortedActors.length === 1) {
      sortedActors[0].x = -1.06;
      if (!sortedActors[0].ry) sortedActors[0].ry = 0.28;
    } else {
      for (let i = 0; i < sortedActors.length; i++) {
        sortedActors[i].x = -1.48 + i * 0.66;
        sortedActors[i].ry = 0.22;
      }
    }
  } else {
    const minGap = activeProp === 'dining_table' ? 1.95 : 1.55;
    for (let i = 1; i < sortedActors.length; i++) {
      const prevX = sortedActors[i - 1].x || 0;
      const curX = sortedActors[i].x || 0;
      if (curX - prevX < minGap) sortedActors[i].x = prevX + minGap;
    }
    if (sortedActors.length > 1) {
      const mid = ((sortedActors[0].x || 0) + (sortedActors[sortedActors.length - 1].x || 0)) / 2;
      for (const a of sortedActors) a.x = (a.x || 0) - mid;
    }
  }

  let minActorX = 0, maxActorX = hasViz3D ? 1.25 : 0;
  for (const a of sortedActors) {
    const k = getActor(a.who);
    const isSpeaker = a.who === (sc.speaker || rawActors[0].who);
    const lookX = hasViz3D ? 0.018 : (sortedActors.length > 1 ? ((a.x || 0) < 0 ? 0.015 : -0.015) : undefined);
    const ax = (!hasViz3D && a.x_end !== undefined) ? lerp(a.x || 0, a.x_end, eio(p)) : (a.x || 0);

    let baseZ = a.z || 0;
    if (activeProp === 'dining_table' && a.z === undefined) baseZ = -0.85;
    else if (activeProp === 'piano' && a.z === undefined) baseZ = -0.42;
    else if (activeProp === 'podium_mic' && a.z === undefined) baseZ = -0.25;
    else if (activeProp === 'study_desk' && a.z === undefined) baseZ = -0.35;
    else if (activeProp === 'bed' && a.z === undefined) baseZ = 0.25;
    else if (activeProp === 'park_bench' && a.z === undefined) baseZ = -0.55;
    const az = a.z_end !== undefined ? lerp(baseZ, a.z_end, eio(p)) : baseZ;
    const hat = a.hat || charDefs[a.who]?.hat || 'none';

    let P;
    if (Array.isArray(a.beats) && a.beats.length) {
      let bi = 0;
      for (let i = 0; i < a.beats.length; i++) if (p >= (a.beats[i].t || 0)) bi = i;
      const cur = a.beats[bi];
      const beatLt = Math.max(0, lt - (cur.t || 0) * dur);
      P = actionPose(cur.action || 'talk', beatLt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, cur.expression || a.expression || 'happy', hat, lookX, vizWorldCenter);
      if (bi > 0 && beatLt < 0.58) {
        const prev = a.beats[bi - 1];
        const prevLt = Math.max(0, lt - (prev.t || 0) * dur);
        const Pprev = actionPose(prev.action || 'talk', prevLt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, prev.expression || a.expression || 'happy', hat, lookX, vizWorldCenter);
        P = blendPose(Pprev, P, smooth5(beatLt / 0.58));
      }
    } else {
      P = actionPose(a.action || 'talk', lt, isSpeaker ? env : 0, x0 + ax, az, a.ry || 0, a.expression || sc.expression || 'happy', hat, lookX, vizWorldCenter);
    }

    if (isSpeaker) P.visemes = activeVisemes;
    if (sc.prop === 'bed' && P.rx && P.rx < -1.0) { P.z = -1.65; P.y = 0.85; }
    if (sc.prop === 'park_bench' && P.sit) { P.y = 0.12; }
    if (setKey === 'stage' || setKey === 'history') P.y += 0.50;
    if (setKey === 'ocean' && !customTex) P.y += 0.28;

    minActorX = Math.min(minActorX, ax);
    maxActorX = Math.max(maxActorX, ax);
    poseCharacter(k, P, t);
  }

  const fxName = sc.fx || 'none';
  runFX((fxName === 'sparkles' || fxName === 'confetti' || fxName === 'hearts') ? 'none' : fxName, tl.start, t, x0, 0);
  runWeather(sc.weather || 'none', t, x0);
  viz3d.update(sc, activeIdx, t, lt, x0);

  // ---------- Cinematic Camera Direction & Storytelling Shots ----------
  let speakerX = 0;
  const spkActor = sortedActors.find(a => a.who === (sc.speaker || rawActors[0].who));
  if (spkActor) speakerX = hasViz3D ? -0.10 : (spkActor.x || 0) * 0.35;

  const spanHalf = Math.max(1.05, (maxActorX - minActorX) / 2 + (hasViz3D ? 0.95 : 1.10));
  const cam = sc.camera || 'medium';
  let fov = 36, focusY = hasViz3D ? 1.42 : 1.38, focusZ = 0, roll = sc.roll || 0, freeCam = false;
  let camX = x0, camY = 1.65, camZ = 8.8;

  if (Array.isArray(sc.cam_from) && Array.isArray(sc.cam_to) && !hasViz3D) {
    const u = 1 - Math.pow(1 - clamp(p), 2.35);
    camX = x0 + lerp(sc.cam_from[0], sc.cam_to[0], u);
    camY = lerp(sc.cam_from[1], sc.cam_to[1], u);
    camZ = lerp(sc.cam_from[2], sc.cam_to[2], u);
    fov = lerp(sc.fov_from || 38, sc.fov_to || 34, u);
    if (camZ < 2.5) freeCam = true;
  } else {
    const u = eio(p);
    if (cam === 'detail_macro' || cam === 'cutaway_closeup') {
      freeCam = true;
      const vx = hasViz3D ? 0.45 : speakerX;
      camX = x0 + vx + 0.25 * Math.sin(p * Math.PI);
      camY = lerp(1.85, 1.55, u);
      camZ = lerp(6.8, 5.4, u);
      fov = lerp(34, 29, u);
      focusY = 1.45;
      speakerX = vx;
    } else if (cam === 'wide' || cam === 'establishing_wide') {
      camX = x0 + 0.75 * Math.sin(p * Math.PI); camY = lerp(2.8, 1.85, u); camZ = lerp(12.8, 9.8, u); fov = lerp(42, 36, u); focusY = 1.48;
    } else if (cam === 'closeup' && !hasViz3D) {
      camX = x0 + speakerX + 0.2 * Math.sin(p * Math.PI); camY = lerp(1.75, 1.65, u); camZ = lerp(7.2, 6.2, u); fov = lerp(32, 27, u); focusY = 1.52;
    } else if (cam === 'zoom_in' || cam === 'push_in') {
      camX = x0 + 0.3 * Math.sin(p * Math.PI); camY = lerp(1.80, 1.58, u); camZ = lerp(10.2, 7.2, u); fov = lerp(38, 31, u); focusY = 1.45;
    } else if (cam === 'zoom_out' || cam === 'pull_back') {
      camX = x0 - 0.3 * Math.sin(p * Math.PI); camY = lerp(1.58, 2.25, u); camZ = lerp(7.2, 11.4, u); fov = lerp(31, 40, u); focusY = 1.45;
    } else if (cam === 'orbit_left') {
      const ang = lerp(0.32, -0.32, u), rad = lerp(9.2, 8.2, u);
      camX = x0 + Math.sin(ang) * rad; camZ = Math.cos(ang) * rad; camY = lerp(1.85, 1.60, u); fov = lerp(37, 34, u);
    } else if (cam === 'orbit_right') {
      const ang = lerp(-0.32, 0.32, u), rad = lerp(9.2, 8.2, u);
      camX = x0 + Math.sin(ang) * rad; camZ = Math.cos(ang) * rad; camY = lerp(1.85, 1.60, u); fov = lerp(37, 34, u);
    } else if (cam === 'orbit_360') {
      freeCam = true;
      const ang = lerp(0, Math.PI * 2, u), rad = lerp(8.5, 7.6, u);
      camX = x0 + Math.sin(ang) * rad; camZ = Math.cos(ang) * rad; camY = 2.0 + 0.25 * Math.sin(u * Math.PI * 2); fov = 38;
    } else if (cam === 'top_down' || cam === 'piano_overhead') {
      freeCam = true;
      const isP = activeProp === 'piano';
      camX = x0 + (isP ? lerp(2.35, 1.95, u) : 0.16 * Math.sin(p * Math.PI));
      camY = isP ? lerp(3.15, 2.85, u) : lerp(6.0, 5.0, u);
      camZ = isP ? 0.25 : 0.65;
      focusY = isP ? 0.96 : 1.1; focusZ = isP ? 0.22 : 0; fov = isP ? 38 : 42;
    } else if (cam === 'over_the_shoulder') {
      freeCam = true;
      const isP = activeProp === 'piano';
      camX = x0 + (isP ? -1.65 : -1.65); camY = isP ? 2.35 : 2.15; camZ = isP ? -2.25 : 5.5;
      focusY = isP ? 1.05 : 1.48; focusZ = isP ? 0.25 : -0.3; fov = 37;
    } else if (cam === 'macro_hands') {
      freeCam = true;
      const isP = activeProp === 'piano';
      camX = x0 + (isP ? 1.85 : lerp(-1.2, 1.2, u)); camY = 1.45; camZ = isP ? lerp(-0.35, 0.25, u) : 2.4;
      focusY = isP ? 0.98 : 1.15; focusZ = 0.22; fov = 33;
    } else if (cam === 'low_angle') {
      camX = x0 + lerp(-0.5, 0.5, u); camY = lerp(0.78, 1.08, u); camZ = lerp(8.8, 7.8, u); fov = lerp(39, 35, u); focusY = 1.55;
    } else if (cam === 'high_angle' || cam === 'crane_down') {
      camX = x0 + lerp(0.6, -0.4, u); camY = lerp(3.6, 1.95, u); camZ = lerp(10.2, 8.6, u); fov = lerp(39, 35, u); focusY = 1.38;
    } else if (cam === 'dolly_zoom') {
      camX = x0; camY = 1.62; camZ = lerp(7.4, 11.0, u); fov = lerp(42, 29, u); focusY = 1.48;
    } else if (cam === 'pan_left') {
      camX = x0 + lerp(1.8, -1.5, u); camY = 1.68; camZ = 9.0; fov = 36;
    } else if (cam === 'pan_right') {
      camX = x0 + lerp(-1.8, 1.5, u); camY = 1.68; camZ = 9.0; fov = 36;
    } else if (cam === 'dutch_dramatic') {
      camX = x0 + 0.35 * Math.sin(t * 2); camY = 1.55; camZ = lerp(8.6, 7.6, u); fov = lerp(38, 33, u); roll = 0.055 * Math.sin(p * Math.PI);
    } else {
      camX = x0 + 0.45 * Math.sin(t * 0.65); camY = 1.65 + 0.06 * Math.cos(t * 0.9); camZ = lerp(9.2, 8.2, u); fov = lerp(37, 34, u);
    }
  }

  if (!freeCam) {
    camX += 0.038 * Math.sin(t * 1.65);
    camY += 0.024 * Math.cos(t * 2.05);
  }
  if (sc.shake && lt < 0.65) {
    const shAmt = Math.exp(-lt * 6.5) * 0.20;
    camX += Math.sin(lt * 52) * shAmt;
    camY += Math.cos(lt * 47) * shAmt * 0.75;
    roll += Math.sin(lt * 40) * shAmt * 0.12;
  }

  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const minSafeZ = spanHalf / (tanHalfFov * (9 / 16));
  const finalCamZ = freeCam ? camZ : Math.max(camZ, minSafeZ);
  camera.position.set(camX, camY, finalCamZ);

  const focus = new THREE.Vector3(x0 + (freeCam && cam !== 'detail_macro' && cam !== 'cutaway_closeup' ? 0 : speakerX), focusY, focusZ);

  // Smooth intra-set camera continuity
  if (activeIdx === _prevSceneIdx && _prevCamPos.lengthSq() > 0) {
    camera.position.lerp(_prevCamPos, 0.0); // exact frame determinism for parallel render workers
  }
  _prevSceneIdx = activeIdx;
  _prevCamPos.copy(camera.position);
  _prevFocus.copy(focus);

  // ---------- Overlays, Supporting HUD & Subtitles ----------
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
    if (so.type === 'breaking_news') soEl.innerHTML = `<div class="bn-box"><div class="bn-tag">BREAKING NEWS</div><div class="bn-txt">${esc(so.text)}</div></div>`;
    else if (so.type === 'chat_wa') soEl.innerHTML = `<div class="wa-box"><div class="wa-who">${esc(so.author || 'Pesan Masuk')}</div><div class="wa-txt">${esc(so.text)}</div></div>`;
    else soEl.innerHTML = `<div class="cmt-box"><div class="cmt-who">@${esc(so.author || 'netizen')}</div><div class="cmt-txt">${esc(so.text)}</div></div>`;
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

  // ---------- Time-of-Day & Atmospheric Color Temperature ----------
  const tod = sc.time_of_day || 'day';
  const isIndoor = setKey === 'room' || setKey === 'lab' || setKey === 'science_lab' || setKey === 'classroom' || setKey === 'school' || setKey === 'hospital' || setKey === 'clinic';
  const isDarkTech = setKey === 'studio' || setKey === 'tech_hub' || setKey === 'space';

  let bg = (sc.bg_color && sc.bg_color.startsWith('#')) ? sc.bg_color : (BG[setKey] || '#cfe8fc');
  let sunY = 11, sunX = 5.2, sunZ = 6.5;

  if (tod === 'golden_hour' && !isDarkTech) {
    if (!sc.bg_color && !isIndoor) bg = '#fed7aa';
    sun.color.set('#ffb86c'); sun.intensity = 2.0; sunY = 6.8; sunX = 8.0;
    hemi.color.set('#ffe4c4'); hemi.groundColor.set('#8f5d46'); hemi.intensity = 0.54;
    rimLight.color.set('#ff9e5e'); rimLight.intensity = 1.40;
    cloudMat.color.set('#ffe4c4');
  } else if (tod === 'night' || isDarkTech) {
    if (!sc.bg_color && !isIndoor && !isDarkTech) bg = '#0f172a';
    sun.color.set(isDarkTech ? '#e0f2fe' : '#93c5fd'); sun.intensity = isDarkTech ? 1.55 : 0.95; sunY = 10; sunX = -4.5;
    hemi.color.set('#475569'); hemi.groundColor.set('#1e293b'); hemi.intensity = 0.52;
    rimLight.color.set('#38bdf8'); rimLight.intensity = 1.35;
    cloudMat.color.set('#334155');
  } else if (tod === 'morning') {
    if (!sc.bg_color && !isIndoor) bg = '#cfeaff';
    sun.color.set('#fff1d6'); sun.intensity = 1.72; sunY = 8.5; sunX = -5.8;
    hemi.color.set('#e6f4ff'); hemi.groundColor.set('#cfa888'); hemi.intensity = 0.56;
    rimLight.color.set('#ffe8cc'); rimLight.intensity = 1.15;
    cloudMat.color.set('#ffffff');
  } else if (tod === 'dramatic') {
    if (!sc.bg_color && !isIndoor) bg = '#475569';
    sun.color.set('#ffdcb8'); sun.intensity = 1.95; sunY = 9.0; sunX = 6.2;
    hemi.color.set('#94a3b8'); hemi.groundColor.set('#475569'); hemi.intensity = 0.42;
    rimLight.color.set('#ffedd5'); rimLight.intensity = 1.35;
    cloudMat.color.set('#94a3b8');
  } else {
    sun.color.set('#ffeed6'); sun.intensity = 1.85;
    hemi.color.set('#e0efff'); hemi.groundColor.set('#c49b76'); hemi.intensity = 0.55;
    rimLight.color.set('#ffe4c4'); rimLight.intensity = 1.12;
    cloudMat.color.set('#ffffff');
  }

  const wth = sc.weather || 'none';
  if (wth === 'rainy' || wth === 'hujan') {
    if (!sc.bg_color && tod !== 'night' && !isIndoor) bg = '#7c8fa6';
    sun.intensity *= 0.65; sun.color.set('#cbd5e1');
    hemi.intensity = 0.58; hemi.color.set('#94a3b8');
    cloudMat.color.set(tod === 'night' ? '#1e293b' : '#475569');
    if (sc.lightning || tod === 'night' || tod === 'dramatic') {
      if (((t * 1.3) % 2.9) < 0.09) { sun.intensity = 4.0; sun.color.set('#e0f2fe'); hemi.intensity = 1.35; bg = '#94a3b8'; }
    }
  } else if (wth === 'dry' || wth === 'kemarau') {
    if (!sc.bg_color && tod === 'day' && !isIndoor) bg = '#fde68a';
    sun.intensity = Math.max(sun.intensity, 2.1); sun.color.set('#fff0b8');
  } else if (wth === 'spring' || wth === 'semi') {
    if (!sc.bg_color && tod === 'day' && !isIndoor) bg = '#bae6fd';
    rimLight.color.set('#fbcfe8');
  } else if (wth === 'snow' || wth === 'salju') {
    if (!sc.bg_color && tod !== 'night' && !isIndoor) bg = '#dbeafe';
    sun.color.set('#f0f9ff');
  }

  cloudsGroup.visible = !customTex && !isIndoor && !isDarkTech;
  if (cloudsGroup.visible) {
    cloudsGroup.position.x = x0;
    for (const c of clouds) c.g.position.x = c.bx + Math.sin(t * c.spd) * 1.35;
  }

  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 22, 62);
  camera.lookAt(focus);
  if (roll !== 0) camera.rotation.z += roll;

  sun.position.set(focus.x + sunX, sunY, focus.z + sunZ);
  sun.target.position.copy(focus);
  fillLight.position.set(focus.x - 5.5, 4.8, focus.z + 5.5);
  fillLight.target.position.copy(focus);
  rimLight.position.set(focus.x - 4.2, 6.2, focus.z - 5.8);
  rimLight.target.position.copy(focus);

  gradePass.uniforms.uSeed.value = Math.floor(t * 30) * 0.137;
  gradePass.uniforms.uGolden.value = (tod === 'golden_hour' || tod === 'dramatic') ? 1.0 : 0.0;
}

window.renderAt = t => {
  update(t);
  composer.render();
  return true;
};
window.TOTAL = TL.total;
window.FPS = TL.fps;
await document.fonts.load('900 100px Nunito', 'Салом Раҳмат Salom');
await document.fonts.ready;
window.READY = true;
if (q.get('t')) window.renderAt(parseFloat(q.get('t')));

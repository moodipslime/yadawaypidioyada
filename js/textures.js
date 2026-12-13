import * as THREE from 'three';

export const rng = seed => () => {
  seed |= 0;
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function makeCanvasTex(size, seed, fn, repeat = 1, srgb = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  fn(g, size, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Micro-pore skin bump + subtle warmth texture
export const skinBumpTex = makeCanvasTex(256, 101, (g, s, r) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 6000; i++) {
    const v = 116 + Math.floor(r() * 24);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * s, r() * s, 1.5, 1.5);
  }
}, 3);

// Woven cotton / twill fabric bump
export const fabricBumpTex = makeCanvasTex(256, 202, (g, s, r) => {
  g.fillStyle = '#787878';
  g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 3) {
    g.fillStyle = y % 6 === 0 ? '#989898' : '#606060';
    g.fillRect(0, y, s, 1.5);
  }
  for (let x = 0; x < s; x += 3) {
    g.fillStyle = x % 6 === 0 ? 'rgba(180,180,180,0.45)' : 'rgba(75,75,75,0.45)';
    g.fillRect(x, 0, 1.5, s);
  }
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    g.fillRect(r() * s, r() * s, 2, 2);
  }
}, 6);

// Hair strand anisotropic-like bump
export const hairStrandTex = makeCanvasTex(256, 303, (g, s, r) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 2) {
    const v = 82 + Math.floor(r() * 92);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, 0, 1.5, s);
  }
}, 5);

// Wood grain color + bump
export const woodColorTex = makeCanvasTex(256, 411, (g, s, r) => {
  g.fillStyle = '#9c6b43';
  g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 2) {
    const d = Math.sin(y * 0.14 + r() * 0.5) * 18;
    g.fillStyle = `rgb(${146 + d},${98 + d * 0.7},${60 + d * 0.5})`;
    g.fillRect(0, y, s, 2);
  }
  for (let i = 0; i < 60; i++) {
    g.fillStyle = 'rgba(58,34,16,0.18)';
    g.fillRect(0, r() * s, s, 1 + r() * 2);
  }
}, 2, true);

// Stone / concrete / rock bump
export const stoneBumpTex = makeCanvasTex(256, 404, (g, s, r) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 3600; i++) {
    const v = 76 + Math.floor(r() * 104);
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.beginPath();
    g.arc(r() * s, r() * s, 1 + r() * 4, 0, Math.PI * 2);
    g.fill();
  }
}, 4);

// Detailed bark color
export const barkTex = makeCanvasTex(256, 505, (g, s, r) => {
  g.fillStyle = '#6f4c35';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 280; i++) {
    g.fillStyle = r() > 0.45 ? 'rgba(46,28,16,0.45)' : 'rgba(154,114,82,0.32)';
    g.fillRect(r() * s, r() * s, 2 + r() * 5, 22 + r() * 68);
  }
}, 2, true);

// Lush grass texture
export const grassColorTex = makeCanvasTex(512, 606, (g, s, r) => {
  g.fillStyle = '#63a657';
  g.fillRect(0, 0, s, s);
  const cols = ['#56964b', '#72b865', '#7ec770', '#4f8a45', '#8cd17d'];
  for (let i = 0; i < 20000; i++) {
    g.fillStyle = cols[Math.floor(r() * cols.length)];
    g.fillRect(r() * s, r() * s, 1.3, 3 + r() * 4.5);
  }
}, 48, true);

// Detailed radial iris texture with limbal ring + crypts
const irisTexCache = {};
export function getIrisTex(col) {
  if (irisTexCache[col]) return irisTexCache[col];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const cx = 128, cy = 128;
  const base = new THREE.Color(col);
  const lighter = base.clone().lerp(new THREE.Color('#ffffff'), 0.28).getStyle();
  const darker = base.clone().lerp(new THREE.Color('#000000'), 0.42).getStyle();

  const grad = g.createRadialGradient(cx, cy, 16, cx, cy, 124);
  grad.addColorStop(0.0, '#070709');
  grad.addColorStop(0.32, '#070709');
  grad.addColorStop(0.35, lighter);
  grad.addColorStop(0.62, col);
  grad.addColorStop(0.86, darker);
  grad.addColorStop(0.95, '#09090b');
  grad.addColorStop(1.0, '#09090b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  const r = rng(707);
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    g.strokeStyle = r() > 0.48 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.32)';
    g.lineWidth = 0.9 + r() * 1.6;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
    g.lineTo(cx + Math.cos(a) * (104 + r() * 12), cy + Math.sin(a) * (104 + r() * 12));
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (irisTexCache[col] = t);
}

// Material factory cache
const matCache = {};
export const clay = (col, rough = 0.66, bump = null, bumpScale = 0.01) => {
  const k = `clay_${col}_${rough}_${bump ? bump.id : 0}_${bumpScale}`;
  return (matCache[k] ||= new THREE.MeshPhysicalMaterial({
    color: col,
    roughness: rough,
    metalness: 0.02,
    sheen: 0.25,
    sheenRoughness: 0.68,
    clearcoat: 0.04,
    bumpMap: bump || null,
    bumpScale: bump ? bumpScale : 0,
  }));
};

export const skinMat = (col) => (matCache['skin_' + col] ||= new THREE.MeshPhysicalMaterial({
  color: col,
  roughness: 0.52,
  metalness: 0.0,
  bumpMap: skinBumpTex,
  bumpScale: 0.0045,
  sheen: 0.52,
  sheenRoughness: 0.72,
  sheenColor: new THREE.Color('#ff9d7a'),
  clearcoat: 0.06,
  clearcoatRoughness: 0.62,
}));

export const fabricMat = (col, rough = 0.80) => (matCache['fab_' + col + '_' + rough] ||= new THREE.MeshPhysicalMaterial({
  color: col,
  roughness: rough,
  metalness: 0.0,
  bumpMap: fabricBumpTex,
  bumpScale: 0.016,
  sheen: 0.58,
  sheenRoughness: 0.84,
  sheenColor: new THREE.Color('#ffffff').lerp(new THREE.Color(col), 0.62),
}));

export const hairMat = (col) => (matCache['hair_' + col] ||= new THREE.MeshPhysicalMaterial({
  color: col,
  roughness: 0.36,
  metalness: 0.05,
  bumpMap: hairStrandTex,
  bumpScale: 0.02,
  sheen: 0.68,
  sheenRoughness: 0.38,
  clearcoat: 0.18,
  clearcoatRoughness: 0.36,
  side: THREE.DoubleSide,
}));

export const leatherMat = (col) => (matCache['lth_' + col] ||= new THREE.MeshPhysicalMaterial({
  color: col,
  roughness: 0.32,
  metalness: 0.06,
  bumpMap: skinBumpTex,
  bumpScale: 0.006,
  clearcoat: 0.42,
  clearcoatRoughness: 0.24,
}));

export const metalMat = (col = '#cbd5e1', rough = 0.22, metal = 0.90) => (matCache['met_' + col + '_' + rough] ||= new THREE.MeshStandardMaterial({
  color: col,
  roughness: rough,
  metalness: metal,
}));

export const glowMat = (col, em, ei = 1.35) => new THREE.MeshStandardMaterial({
  color: col,
  emissive: em,
  emissiveIntensity: ei,
  roughness: 0.26,
});

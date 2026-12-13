import * as THREE from 'three';
import {
  rng,
  makeCanvasTex,
  clay,
  fabricMat,
  metalMat,
  glowMat,
  stoneBumpTex,
  barkTex,
  grassColorTex,
  woodColorTex,
} from './textures.js';

const add = (parent, mesh, x = 0, y = 0, z = 0) => {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};
const box = (w, h, d, col, mat = null) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || clay(col));
const cyl = (rt, rb, h, col, seg = 28, mat = null) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat || clay(col));
const sph = (r, col, sx = 1, sy = 1, sz = 1, ws = 24, hs = 16, mat = null) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), mat || clay(col));
  m.scale.set(sx, sy, sz);
  return m;
};
const cone = (r, h, col, seg = 24, mat = null) => new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat || clay(col));

// Procedural Cobblestone, Wood Floor, Lab Tile & Asphalt Textures
const cobbleTex = makeCanvasTex(512, 5, (g, s, r) => {
  g.fillStyle = '#8b95a5';
  g.fillRect(0, 0, s, s);
  const pal = ['#cbd5e1', '#d8dee9', '#e2d9d5', '#cbd9d3', '#dfd8cc', '#c7cedb'];
  for (let y = 0; y < s; y += 32) {
    for (let x = -32 + ((y / 32) % 2) * 32; x < s; x += 64) {
      g.fillStyle = 'rgba(15,23,42,0.22)';
      g.beginPath(); g.roundRect(x + 4, y + 4, 58, 26, 8); g.fill();
      g.fillStyle = pal[Math.floor(r() * pal.length)];
      g.beginPath(); g.roundRect(x + 2, y + 2, 58, 26, 8); g.fill();
    }
  }
}, 14, true);

const tileTex = makeCanvasTex(256, 33, (g, s) => {
  g.fillStyle = '#e2e8f0';
  g.fillRect(0, 0, s, s);
  g.strokeStyle = '#cbd5e1';
  g.lineWidth = 3;
  for (let i = 0; i <= s; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke();
  }
}, 16, true);

// Volumetric God-Ray Sunbeam Shader Material (soft atmospheric light shaft)
const godRayTex = (() => {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,248,220,0.26)');
  gr.addColorStop(0.55, 'rgba(255,244,205,0.10)');
  gr.addColorStop(1, 'rgba(255,244,205,0.0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(c);
})();

function makeGodRay(w = 2.4, h = 7.5, col = '#fff3c4', opacity = 0.55) {
  const mat = new THREE.MeshBasicMaterial({
    map: godRayTex,
    color: col,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.rotation.z = -0.32;
  return m;
}

function makeTree(x, z, s = 1, col = '#5bb36d') {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 0.03, roughness: 0.9 });
  add(g, cyl(0.13, 0.22, 1.35, '#7d573d', 16, trunkMat), 0, 0.67, 0);
  // Branches
  const br1 = cyl(0.05, 0.08, 0.65, '#7d573d', 10, trunkMat);
  br1.rotation.z = -0.55;
  add(g, br1, 0.22, 1.25, 0);
  const leafA = clay(col, 0.76, stoneBumpTex, 0.02);
  const leafB = clay('#78c985', 0.74, stoneBumpTex, 0.02);
  const leafC = clay('#469457', 0.80, stoneBumpTex, 0.02);
  add(g, sph(0.84, col, 1.08, 0.90, 1.02, 24, 18, leafA), 0, 1.95, 0);
  add(g, sph(0.62, col, 1, 0.92, 1, 20, 14, leafB), 0.55, 1.65, 0.18);
  add(g, sph(0.58, col, 1, 0.92, 1, 20, 14, leafC), -0.52, 1.70, -0.14);
  add(g, sph(0.50, col, 1.1, 0.88, 1, 18, 12, leafB), 0.08, 2.48, -0.10);
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  return g;
}

function makePine(x, z, s = 1, col = '#3f8756', snowTop = false) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 0.03, roughness: 0.9 });
  const leafMat = clay(col, 0.80, stoneBumpTex, 0.02);
  const snowMat = clay('#f8fafc', 0.6, stoneBumpTex, 0.015);
  add(g, cyl(0.13, 0.21, 1.05, '#6e4932', 14, trunkMat), 0, 0.52, 0);
  add(g, cone(1.02, 1.55, col, 20, leafMat), 0, 1.5, 0);
  add(g, cone(0.80, 1.30, col, 20, leafMat), 0, 2.25, 0);
  add(g, cone(0.56, 1.02, col, 20, snowTop ? snowMat : leafMat), 0, 2.9, 0);
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  return g;
}

function makeRock(x, z, s = 1, col = '#94a3b8') {
  const geo = new THREE.DodecahedronGeometry(0.35 * s, 1);
  const pos = geo.attributes.position;
  const r = rng(Math.floor((x + 50) * 31 + (z + 50) * 17));
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * (0.85 + r() * 0.35),
      pos.getY(i) * (0.55 + r() * 0.25),
      pos.getZ(i) * (0.85 + r() * 0.35)
    );
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, clay(col, 0.88, stoneBumpTex, 0.035));
  m.position.set(x, 0.12 * s, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function makeHill(x, z, r, sy, col) {
  const m = sph(r, col, 1.45, sy, 0.95, 36, 24, clay(col, 0.88, stoneBumpTex, 0.025));
  m.position.set(x, -r * sy * 0.22, z);
  m.receiveShadow = true;
  return m;
}

function makeBuilding(x, z, w, h, d, wallCol, roofCol, doorCol) {
  const g = new THREE.Group();
  const wMat = clay(wallCol, 0.80, stoneBumpTex, 0.018);
  const rMat = clay(roofCol, 0.66, stoneBumpTex, 0.02);
  add(g, box(w, h, d, wallCol, wMat), 0, h / 2, 0);
  add(g, box(w + 0.16, 0.16, d + 0.16, '#cbd5e1'), 0, 0.08, 0);
  // Cornice & pitched roof
  add(g, box(w + 0.14, 0.12, d + 0.14, '#f8fafc'), 0, h + 0.04, 0);
  const rf = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.36, 4), rMat);
  rf.rotation.y = Math.PI / 4;
  rf.scale.set((w / Math.max(w, d)) * 1.05, 1, (d / Math.max(w, d)) * 1.05);
  add(g, rf, 0, h + h * 0.18 + 0.08, 0);

  // Door + awning
  add(g, box(0.62, 1.15, 0.08, '#f8fafc'), 0, 0.58, d / 2 + 0.02);
  add(g, box(0.52, 1.06, 0.10, doorCol), 0, 0.54, d / 2 + 0.03);
  add(g, box(0.82, 0.12, 0.36, roofCol, rMat), 0, 1.24, d / 2 + 0.14);

  // Multi-floor glowing windows
  const cols = Math.max(2, Math.floor(w / 0.95));
  const rows = Math.max(1, Math.floor((h - 1.5) / 1.05));
  const winMat = glowMat('#fef3c7', '#fde68a', 0.48);
  for (let ry = 0; ry < rows; ry++) {
    for (let cx = 0; cx < cols; cx++) {
      const wx = (cx - (cols - 1) / 2) * 0.82;
      const wy = 1.85 + ry * 0.98;
      add(g, box(0.48, 0.58, 0.07, '#f8fafc'), wx, wy, d / 2 + 0.02);
      add(g, box(0.38, 0.48, 0.09, '#fef3c7', winMat), wx, wy, d / 2 + 0.03);
    }
  }
  g.position.set(x, 0, z);
  return g;
}

// Instanced 3D Grass Tuft Patch (fast single draw-call swaying foliage!)
function makeInstancedGrass(count, spanX, spanZ, zCenter, seed = 11) {
  const bladeGeo = new THREE.ConeGeometry(0.035, 0.26, 4);
  bladeGeo.translate(0, 0.13, 0);
  const bladeMat = clay('#5cb85c', 0.75);
  const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, count);
  inst.receiveShadow = true;
  const r = rng(seed);
  const dummy = new THREE.Object3D();
  const baseData = [];
  for (let i = 0; i < count; i++) {
    const x = (r() - 0.5) * spanX;
    const z = zCenter + (r() - 0.5) * spanZ;
    // Keep foreground actor stage center (-1.6..1.6, -0.8..1.2) trimmed shorter
    const inStage = Math.abs(x) < 1.7 && z > -1.0 && z < 1.2;
    const sc = (inStage ? 0.45 : 0.85) + r() * 0.55;
    const ry = r() * Math.PI * 2;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(1, sc, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    baseData.push({ x, z, sc, ry, ph: r() * 6.28 });
  }
  return { inst, baseData, dummy };
}

function ground(r, col, tex = null, bump = stoneBumpTex, rough = 0.86) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r, 72),
    tex
      ? new THREE.MeshStandardMaterial({ map: tex, bumpMap: bump, bumpScale: 0.022, roughness: rough, metalness: 0.03 })
      : clay(col, rough, bump, 0.02)
  );
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

export const SX = {
  track: 0,
  stage: 100,
  town: 200,
  city: 200,
  room: 300,
  park: 400,
  studio: 500,
  tech_hub: 500,
  volcano: 600,
  forest: 700,
  ocean: 800,
  space: 900,
  snow: 1000,
  desert: 1100,
  lab: 1200,
  science_lab: 1200,
  classroom: 1300,
  school: 1300,
  hospital: 1400,
  clinic: 1400,
  history: 100,
};

export const BG = {
  track: '#bae6fd',
  stage: '#fde8c8',
  town: '#cfe8fc',
  city: '#cfe8fc',
  room: '#f5e1d3',
  park: '#c7ebd4',
  studio: '#1e293b',
  tech_hub: '#1e293b',
  volcano: '#3b2025',
  forest: '#c4e6c3',
  ocean: '#9cd8ff',
  space: '#090e24',
  snow: '#d8eeff',
  desert: '#fde2b4',
  lab: '#dbeafe',
  science_lab: '#dbeafe',
  classroom: '#fef3c7',
  school: '#fef3c7',
  hospital: '#e0f2fe',
  clinic: '#e0f2fe',
  history: '#fde8c8',
};

export function createWorldSets(scene) {
  const sets = {};
  const uniqueKeys = ['track', 'stage', 'town', 'room', 'park', 'studio', 'volcano', 'forest', 'ocean', 'space', 'snow', 'desert', 'lab', 'classroom', 'hospital'];
  for (const k of uniqueKeys) {
    const g = new THREE.Group();
    g.position.x = SX[k];
    scene.add(g);
    sets[k] = g;
  }
  // Aliases
  sets.city = sets.town;
  sets.tech_hub = sets.studio;
  sets.science_lab = sets.lab;
  sets.school = sets.classroom;
  sets.clinic = sets.hospital;
  sets.history = sets.stage;

  const grassPatches = [];
  let oceanWater = null;
  let oceanBoat = null;
  let spacePlanet = null;
  let spaceAsteroids = null;
  let townCar = null;
  let ecgDot = null;

  // 1. TRACK (Athletic Stadium & Park Track)
  {
    const g = sets.track;
    g.add(ground(65, '#68b35e', grassColorTex));
    const tr = box(5.2, 0.04, 70, '#d97757', clay('#d97757', 0.85, stoneBumpTex, 0.02));
    tr.position.set(0, 0.02, -16);
    g.add(tr);
    for (const lx of [-1.7, 0, 1.7]) add(g, box(0.08, 0.045, 70, '#f8fafc'), lx, 0.023, -16);
    g.add(makeHill(-4.5, -18, 6.5, 0.55, '#86efac'), makeHill(4.8, -20, 7.5, 0.6, '#6ee7b7'));
    for (const [x, z, s] of [[-3.1, -4.5, 1.15], [3.2, -5.2, 1.2], [-2.8, -10.5, 1.35], [3.0, -11.5, 1.3]]) {
      g.add(makeTree(x, z, s));
    }
  }

  // 2. STAGE / HISTORY (Monumental Classical Colonnade & Auditorium)
  {
    const g = sets.stage;
    g.add(ground(70, null, tileTex, stoneBumpTex, 0.62));
    // Raised stage deck
    add(g, cyl(3.8, 4.0, 0.5, '#e2d5c3', 48, clay('#e2d5c3', 0.55, stoneBumpTex, 0.015)), 0, 0.25, -0.4);
    add(g, cyl(3.65, 3.65, 0.05, '#c29b61', 48, metalMat('#d4af37', 0.35, 0.75)), 0, 0.50, -0.4);
    // Classical architectural columns & architrave visible inside 9:16!
    for (const cx of [-2.4, -0.8, 0.8, 2.4]) {
      add(g, cyl(0.20, 0.23, 3.8, '#f8fafc', 20, clay('#f8fafc', 0.6, stoneBumpTex, 0.015)), cx, 2.4, -4.6);
      add(g, box(0.56, 0.18, 0.56, '#e2e8f0'), cx, 0.58, -4.6);
      add(g, box(0.58, 0.20, 0.58, '#e2e8f0'), cx, 4.35, -4.6);
    }
    add(g, box(6.2, 0.42, 0.72, '#f1f5f9'), 0, 4.65, -4.6);
    const pediment = new THREE.Mesh(new THREE.ConeGeometry(3.5, 1.1, 4), clay('#e2e8f0', 0.65));
    pediment.rotation.y = Math.PI / 4;
    pediment.scale.set(1.28, 1, 0.22);
    add(g, pediment, 0, 5.4, -4.6);
    const ray = makeGodRay(2.8, 8.0, '#fde68a', 0.42);
    ray.position.set(-0.6, 3.8, -2.5);
    g.add(ray);
  }

  // 3. TOWN / CITY (Rich 9:16 Urban Streetscape, Buildings, Streetlights & Moving Car)
  {
    const g = sets.town;
    g.add(ground(75, null, cobbleTex, stoneBumpTex, 0.82));
    // Asphalt avenue running horizontally at z = -3.8
    add(g, box(32, 0.04, 2.4, '#334155', clay('#334155', 0.88, stoneBumpTex, 0.025)), 0, 0.02, -3.8);
    for (let dx = -10; dx <= 10; dx += 1.6) add(g, box(0.75, 0.05, 0.12, '#fbbf24'), dx, 0.025, -3.8);
    // Sidewalk curb
    add(g, box(32, 0.10, 1.4, '#cbd5e1'), 0, 0.05, -2.0);
    // Colorful multi-story buildings framed RIGHT inside 9:16!
    g.add(
      makeBuilding(-2.35, -6.4, 2.2, 4.2, 2.2, '#fed7aa', '#ea580c', '#1e3a8a'),
      makeBuilding(0.0, -6.8, 2.3, 5.1, 2.2, '#dbeafe', '#2563eb', '#be123c'),
      makeBuilding(2.35, -6.3, 2.2, 4.5, 2.2, '#fef08a', '#d97706', '#065f46'),
      makeBuilding(-4.8, -7.2, 2.4, 4.8, 2.2, '#e2e8f0', '#475569', '#334155'),
      makeBuilding(4.8, -7.2, 2.4, 4.6, 2.2, '#dcfce7', '#16a34a', '#1e293b')
    );
    // Distant skyscraper skyline silhouette
    for (const [sx, sh, sz] of [[-3.2, 8.5, -14], [-1.0, 10.2, -15], [1.4, 9.4, -14.5], [3.5, 8.0, -13.5]]) {
      add(g, box(1.9, sh, 1.8, '#94a3b8', clay('#94a3b8', 0.7)), sx, sh / 2, sz);
    }
    // Streetlights & sidewalk trees
    for (const lx of [-2.1, 2.1]) {
      add(g, cyl(0.045, 0.065, 2.9, '#1e293b', 12, metalMat('#1e293b', 0.35, 0.8)), lx, 1.45, -2.5);
      const bulb = sph(0.14, '#fef08a');
      bulb.material = glowMat('#fef08a', '#fbbf24', 1.6);
      add(g, bulb, lx, 2.95, -2.5);
    }
    g.add(makeTree(-3.4, -2.3, 0.95), makeTree(3.4, -2.3, 0.95));
    // Animated background car
    townCar = new THREE.Group();
    add(townCar, box(1.35, 0.36, 0.68, '#ef4444', clay('#ef4444', 0.35)), 0, 0.30, 0);
    add(townCar, box(0.76, 0.30, 0.60, '#e0f2fe', clay('#bae6fd', 0.2)), -0.05, 0.60, 0);
    for (const [wx, wz] of [[-0.42, 0.34], [0.42, 0.34], [-0.42, -0.34], [0.42, -0.34]]) {
      const wh = cyl(0.15, 0.15, 0.10, '#0f172a', 14);
      wh.rotation.x = Math.PI / 2;
      add(townCar, wh, wx, 0.15, wz);
    }
    townCar.position.set(0, 0.04, -3.8);
    g.add(townCar);
  }

  // 4. ROOM (Warm Cozy Interior with Bookshelf, Window God-Rays, Rug & Plants)
  {
    const g = sets.room;
    g.add(ground(35, null, woodColorTex, stoneBumpTex, 0.68));
    // Woven rug
    add(g, cyl(2.2, 2.2, 0.025, '#fda4af', 40, fabricMat('#e11d48', 0.88)), 0, 0.013, 0.1);
    add(g, cyl(1.85, 1.85, 0.028, '#fff1f2', 40, fabricMat('#ffe4e6', 0.88)), 0, 0.015, 0.1);
    // Back & side walls
    add(g, box(12, 8, 0.3, '#FAF0E6'), 0, 4.0, -3.8);
    add(g, box(12, 0.28, 0.36, '#c69369'), 0, 0.14, -3.76);
    // Bright sunlit window at x = -1.65 (inside 9:16 frame!)
    add(g, box(1.65, 2.1, 0.14, '#f8fafc'), -1.55, 2.65, -3.65);
    add(g, box(1.45, 1.9, 0.16, '#bae6fd', glowMat('#e0f2fe', '#7dd3fc', 0.75)), -1.55, 2.65, -3.63);
    add(g, box(1.45, 0.06, 0.18, '#f8fafc'), -1.55, 2.65, -3.61);
    add(g, box(0.06, 1.9, 0.18, '#f8fafc'), -1.55, 2.65, -3.61);
    // Bookshelf with colorful 3D books at x = +1.65 (inside 9:16 frame!)
    const shelf = new THREE.Group();
    add(shelf, box(1.45, 2.65, 0.45, '#a47148'), 0, 1.32, 0);
    const bCols = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];
    for (let sy = 0.55; sy <= 2.15; sy += 0.52) {
      add(shelf, box(1.36, 0.06, 0.46, '#7f4f24'), 0, sy, 0.02);
      for (let bi = 0; bi < 6; bi++) {
        add(shelf, box(0.14, 0.34 + (bi % 3) * 0.04, 0.30, bCols[(bi + Math.floor(sy * 3)) % 5]), -0.46 + bi * 0.18, sy + 0.21, 0.05);
      }
    }
    shelf.position.set(1.65, 0, -3.45);
    g.add(shelf);
    // Potted plant + sunbeam
    add(g, cyl(0.24, 0.18, 0.45, '#d97706', 16), -2.35, 0.22, -2.7);
    add(g, sph(0.38, '#22c55e', 1.1, 1.25, 1.1), -2.35, 0.72, -2.7);
    const ray = makeGodRay(1.9, 6.2, '#fef08a', 0.45);
    ray.position.set(-0.95, 2.5, -2.2);
    g.add(ray);
  }

  // 5. PARK (Lush Botanical Park with Layered Hills, Trees IN-FRAME, Path, Pond, Swaying Grass & God-Rays!)
  {
    const g = sets.park;
    g.add(ground(70, '#65b05b', grassColorTex));
    // Winding stone path right through midground
    for (let i = 0; i < 8; i++) {
      const st = cyl(0.42, 0.45, 0.04, '#cbd5e1', 16, clay('#cbd5e1', 0.8, stoneBumpTex, 0.02));
      st.scale.set(1.25, 1, 0.85);
      add(g, st, Math.sin(i * 0.7) * 0.85 - 0.3, 0.02, -1.5 - i * 0.85);
    }
    // Shimmering pond visible at right midground (x = 1.9, z = -5.2)
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(1.85, 40),
      new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.08, metalness: 0.1, clearcoat: 1.0 })
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(1.95, 0.022, -5.4);
    g.add(pond);
    for (let a = 0; a < 9; a++) {
      const ang = (a / 9) * Math.PI * 2;
      g.add(makeRock(1.95 + Math.cos(ang) * 1.85, -5.4 + Math.sin(ang) * 1.85, 0.65));
    }
    // Trees & bushes framed INSIDE 9:16 viewport!
    g.add(
      makeTree(-2.25, -4.6, 1.15, '#4ade80'),
      makeTree(2.35, -7.2, 1.28, '#22c55e'),
      makeTree(-0.85, -8.8, 1.35, '#16a34a'),
      makePine(-3.3, -7.5, 1.2, '#15803d'),
      makeHill(-2.8, -14.5, 5.8, 0.52, '#86efac'),
      makeHill(2.6, -16.0, 6.8, 0.56, '#4ade80')
    );
    // Wooden park fence in midground
    for (let fx = -3.6; fx <= 3.6; fx += 0.9) {
      add(g, box(0.10, 0.72, 0.10, '#a47148'), fx, 0.36, -6.4);
    }
    add(g, box(7.4, 0.08, 0.06, '#b07d52'), 0, 0.56, -6.4);
    add(g, box(7.4, 0.08, 0.06, '#b07d52'), 0, 0.30, -6.4);

    const gp = makeInstancedGrass(220, 8.5, 9.0, -3.5, 101);
    g.add(gp.inst);
    grassPatches.push(gp);

    const ray = makeGodRay(2.6, 7.8, '#fef9c3', 0.38);
    ray.position.set(-1.1, 3.6, -3.2);
    g.add(ray);
  }

  // 6. STUDIO / TECH_HUB (Sleek Sci-Fi / Broadcast Studio with Glowing Rings & Tech Pillars)
  {
    const g = sets.studio;
    const baseFloor = ground(55, '#0f172a', null, stoneBumpTex, 0.35);
    baseFloor.position.y = -0.14;
    g.add(baseFloor);
    // Pedestal top flush at y=0 so feet & 3D viz never sink!
    add(g, cyl(2.8, 3.0, 0.14, '#1e293b', 48, metalMat('#1e293b', 0.28, 0.75)), 0, -0.07, -0.3);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.82, 0.032, 10, 64), glowMat('#38bdf8', '#0284c7', 1.5));
    ring1.rotation.x = Math.PI / 2;
    ring1.position.set(0, 0.01, -0.3);
    g.add(ring1);
    for (const px of [-2.1, -0.7, 0.7, 2.1]) {
      add(g, box(1.05, 4.6, 0.18, '#1e293b', metalMat('#1e293b', 0.32, 0.7)), px, 2.3, -4.8);
      add(g, box(0.05, 4.2, 0.21, '#38bdf8', glowMat('#38bdf8', '#0284c7', 1.2)), px - 0.48, 2.3, -4.8);
      add(g, box(0.05, 4.2, 0.21, '#38bdf8', glowMat('#38bdf8', '#0284c7', 1.2)), px + 0.48, 2.3, -4.8);
    }
  }

  // 7. LAB / SCIENCE_LAB (3D Research Laboratory with Balanced Architectural Contrast!)
  {
    const g = sets.lab;
    g.add(ground(45, '#cbd5e1', tileTex, stoneBumpTex, 0.55));
    add(g, box(12, 8, 0.3, '#94a3b8', clay('#94a3b8', 0.78)), 0, 4.0, -4.2);
    add(g, box(12, 0.25, 0.35, '#475569'), 0, 0.12, -4.16);
    // Back laboratory bench & glass reagent shelves
    add(g, box(4.8, 0.95, 0.85, '#cbd5e1'), 0, 0.48, -3.55);
    add(g, box(4.95, 0.08, 0.95, '#1e293b', clay('#1e293b', 0.3)), 0, 0.98, -3.55);
    const rCols = ['#22d3ee', '#a855f7', '#4ade80', '#fb923c', '#f43f5e'];
    for (let sy of [1.85, 2.55]) {
      add(g, box(2.4, 0.06, 0.35, '#475569'), -1.15, sy, -3.95);
      for (let i = 0; i < 5; i++) {
        add(g, cyl(0.08, 0.09, 0.26, rCols[i], 14, glowMat(rCols[i], rCols[i], 0.85)), -1.95 + i * 0.40, sy + 0.16, -3.92);
      }
    }
    add(g, box(2.1, 1.35, 0.10, '#0f172a'), 1.35, 2.45, -4.02);
    add(g, box(1.94, 1.20, 0.12, '#0284c7', glowMat('#0284c7', '#0369a1', 0.65)), 1.35, 2.45, -4.0);
    add(g, box(0.26, 0.06, 0.28, '#334155'), -0.55, 1.05, -3.45);
    add(g, cyl(0.04, 0.05, 0.36, '#f8fafc', 12), -0.55, 1.24, -3.50);
  }

  // 8. CLASSROOM / SCHOOL (Chalkboard, Desks, Globe & Sunlit Window)
  {
    const g = sets.classroom;
    g.add(ground(45, null, woodColorTex, stoneBumpTex, 0.65));
    add(g, box(12, 8, 0.3, '#e7d5b8', clay('#e7d5b8', 0.8)), 0, 4.0, -4.1);
    add(g, box(12, 0.25, 0.35, '#92400e'), 0, 0.12, -4.06);
    add(g, box(3.6, 1.85, 0.10, '#92400e'), 0, 2.35, -3.92);
    add(g, box(3.38, 1.64, 0.12, '#14532d', clay('#166534', 0.82)), 0, 2.35, -3.90);
    add(g, box(1.1, 0.95, 0.65, '#b45309'), 2.15, 0.48, -3.45);
    add(g, sph(0.22, '#38bdf8'), 2.15, 1.22, -3.45);
    const ray = makeGodRay(2.2, 6.8, '#fef08a', 0.35);
    ray.position.set(-1.3, 2.9, -2.5);
    g.add(ray);
  }

  // 9. HOSPITAL / CLINIC (Balanced Soft Teal-Slate Clinical Interior — Zero Overexposure!)
  {
    const g = sets.hospital;
    g.add(ground(45, '#cbd5e1', tileTex, stoneBumpTex, 0.55));
    add(g, box(12, 8, 0.3, '#94a3b8', clay('#94a3b8', 0.80)), 0, 4.0, -4.1);
    add(g, box(12, 1.15, 0.33, '#0d9488', clay('#0f766e', 0.72)), 0, 0.58, -4.08);
    // Medical cross emblem
    add(g, cyl(0.42, 0.42, 0.08, '#f8fafc', 28), 0, 3.05, -3.92).rotation.x = Math.PI / 2;
    add(g, box(0.46, 0.15, 0.10, '#ef4444'), 0, 3.05, -3.89);
    add(g, box(0.15, 0.46, 0.10, '#ef4444'), 0, 3.05, -3.89);
    // Vitals ECG monitor
    add(g, cyl(0.05, 0.08, 1.35, '#475569', 12), -1.65, 0.68, -3.1);
    add(g, box(0.75, 0.55, 0.12, '#1e293b'), -1.65, 1.48, -3.1);
    add(g, box(0.65, 0.44, 0.14, '#064e3b'), -1.65, 1.48, -3.08);
    ecgDot = sph(0.045, '#4ade80');
    ecgDot.material = glowMat('#4ade80', '#22c55e', 2.0);
    add(g, ecgDot, -1.65, 1.48, -3.0);
    // Privacy screen
    add(g, box(1.5, 1.9, 0.08, '#38bdf8', fabricMat('#0284c7', 0.82)), 1.75, 1.05, -3.3);
  }

  // 10. VOLCANO (Dramatic Basalt Peaks & Glowing Lava River)
  {
    const g = sets.volcano;
    g.add(ground(75, '#443335', null, stoneBumpTex, 0.92));
    add(g, new THREE.Mesh(new THREE.CylinderGeometry(1.2, 4.8, 5.2, 32), clay('#574143', 0.9, stoneBumpTex, 0.04)), -0.6, 2.6, -10.5);
    const cr = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.3, 28), glowMat('#ff5500', '#ff2200', 2.1));
    cr.position.set(-0.6, 5.22, -10.5);
    g.add(cr);
    // Glowing lava river winding across midground
    const lava = box(1.3, 0.04, 10, '#ff4500', glowMat('#ff6a00', '#ff3300', 1.8));
    lava.rotation.y = 0.25;
    lava.position.set(1.6, 0.02, -6.5);
    g.add(lava);
    g.add(makeRock(-2.1, -3.8, 1.6, '#3f3f46'), makeRock(2.4, -4.2, 1.4, '#3f3f46'));
  }

  // 11. FOREST (Deep Pine Canopy, Rocks, Swaying Grass & Forest God-Rays)
  {
    const g = sets.forest;
    g.add(ground(70, '#4d8b49', grassColorTex));
    for (const [x, z, s] of [[-2.3, -4.2, 1.25], [2.4, -4.6, 1.3], [-1.1, -6.8, 1.5], [1.3, -7.6, 1.45], [-3.2, -8.5, 1.6], [3.1, -9.0, 1.55]]) {
      g.add(makePine(x, z, s, '#2f6f44'));
    }
    g.add(makeRock(-1.9, -2.8, 1.1), makeRock(2.1, -3.2, 0.9));
    const gp = makeInstancedGrass(220, 8.5, 9.0, -3.5, 202);
    g.add(gp.inst);
    grassPatches.push(gp);
    const ray = makeGodRay(2.2, 8.2, '#fef08a', 0.44);
    ray.position.set(0.4, 3.8, -3.5);
    g.add(ray);
  }

  // 12. OCEAN (Animated 3D Water Waves, Sandy Beach, Palm & Sailboat)
  {
    const g = sets.ocean;
    // Foreground sandy beach
    const beach = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.2, 0.34, 48), clay('#fde68a', 0.85, stoneBumpTex, 0.02));
    beach.position.set(0, 0.11, 1.2);
    beach.receiveShadow = true;
    g.add(beach);
    // Animated 3D ocean plane
    const wGeo = new THREE.PlaneGeometry(60, 45, 48, 32);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshPhysicalMaterial({ color: '#0284c7', roughness: 0.12, metalness: 0.08, clearcoat: 1.0 });
    oceanWater = new THREE.Mesh(wGeo, wMat);
    oceanWater.position.set(0, 0.05, -18);
    g.add(oceanWater);

    oceanBoat = new THREE.Group();
    add(oceanBoat, box(1.7, 0.42, 0.8, '#c2410c'), 0, 0.25, 0);
    add(oceanBoat, cone(0.58, 1.25, '#ffffff', 4), 0.1, 1.15, 0);
    oceanBoat.position.set(1.6, 0.08, -6.5);
    g.add(oceanBoat);
  }

  // 13. SPACE (Observation Deck, Starfield, Ringed Planet & Orbiting Asteroids)
  {
    const g = sets.space;
    const r = rng(42);
    for (let i = 0; i < 90; i++) {
      const st = new THREE.Mesh(new THREE.SphereGeometry(0.04 + r() * 0.05, 8, 8), glowMat('#ffffff', '#e0f2fe', 1.5));
      st.position.set((r() - 0.5) * 18, 0.5 + r() * 12, -7 - r() * 16);
      g.add(st);
    }
    spacePlanet = new THREE.Group();
    add(spacePlanet, sph(1.65, '#f97316', 1, 1, 1, 32, 24, clay('#ea580c', 0.65, stoneBumpTex, 0.02)), 0, 0, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.20, 10, 56), clay('#fde68a', 0.5));
    ring.rotation.x = 1.18;
    spacePlanet.add(ring);
    spacePlanet.position.set(1.55, 3.6, -10.5);
    g.add(spacePlanet);

    spaceAsteroids = new THREE.Group();
    spaceAsteroids.position.copy(spacePlanet.position);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const ast = makeRock(Math.cos(a) * 3.3, Math.sin(a) * 3.3, 0.45, '#94a3b8');
      ast.position.y = (r() - 0.5) * 0.4;
      spaceAsteroids.add(ast);
    }
    g.add(spaceAsteroids);

    add(g, cyl(3.0, 3.2, 0.25, '#1e293b', 48, metalMat('#334155', 0.3, 0.8)), 0, -0.12, 0);
    const deckRing = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.03, 10, 56), glowMat('#38bdf8', '#0284c7', 1.6));
    deckRing.rotation.x = Math.PI / 2;
    g.add(deckRing);
  }

  // 14. SNOW (Alpine Winter Valley)
  {
    const g = sets.snow;
    g.add(ground(70, '#f1f5f9', null, stoneBumpTex, 0.7));
    g.add(makeHill(-2.6, -13, 5.5, 0.65, '#ffffff'), makeHill(2.8, -15, 6.5, 0.7, '#e2e8f0'));
    for (const [x, z, s] of [[-2.2, -4.4, 1.2], [2.3, -4.8, 1.25], [-0.9, -7.8, 1.4]]) {
      g.add(makePine(x, z, s, '#47856e', true));
    }
  }

  // 15. DESERT (Golden Dunes, Sandstone Mesas & Cacti)
  {
    const g = sets.desert;
    g.add(ground(70, '#f5cc84', null, stoneBumpTex, 0.88));
    g.add(makeHill(-2.8, -13, 5.8, 0.48, '#eab308'), makeHill(2.9, -15, 6.8, 0.52, '#f59e0b'));
    // Sculpted Cacti inside 9:16 frame
    for (const [cx, cz, cs] of [[-2.1, -4.2, 1.0], [2.2, -5.0, 1.15]]) {
      const cac = new THREE.Group();
      const cMat = clay('#15803d', 0.78);
      add(cac, cyl(0.14, 0.16, 1.6, '#15803d', 14, cMat), 0, 0.8, 0);
      add(cac, cyl(0.10, 0.11, 0.55, '#15803d', 12, cMat), 0.24, 0.95, 0);
      add(cac, cyl(0.10, 0.11, 0.45, '#15803d', 12, cMat), -0.24, 0.75, 0);
      cac.position.set(cx, 0, cz);
      cac.scale.setScalar(cs);
      g.add(cac);
    }
  }

  function updateWorld(t, activeSetKey) {
    // Animate instanced grass wind sway only when park/forest is visible
    if (activeSetKey === 'park' || activeSetKey === 'forest') {
      const gp = activeSetKey === 'park' ? grassPatches[0] : grassPatches[1];
      if (gp) {
        const { inst, baseData, dummy } = gp;
        for (let i = 0; i < baseData.length; i++) {
          const d = baseData[i];
          dummy.position.set(d.x, 0, d.z);
          dummy.rotation.set(Math.sin(t * 2.4 + d.x * 0.8 + d.ph) * 0.16, d.ry, Math.cos(t * 2.1 + d.z * 0.8) * 0.12);
          dummy.scale.set(1, d.sc, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      }
    }
    if (activeSetKey === 'town' || activeSetKey === 'city') {
      if (townCar) townCar.position.x = ((t * 2.2) % 12) - 6.0;
    }
    if (activeSetKey === 'hospital' || activeSetKey === 'clinic') {
      if (ecgDot) {
        const u = (t * 0.9) % 1.0;
        const spike = Math.abs(u - 0.45) < 0.05 ? Math.sin(((u - 0.40) / 0.10) * Math.PI * 2) * 0.14 : 0;
        ecgDot.position.set(-1.92 + u * 0.54, 1.48 + spike, -3.0);
      }
    }
    if (activeSetKey === 'ocean') {
      if (oceanBoat) {
        oceanBoat.position.y = 0.08 + Math.sin(t * 2.2) * 0.08;
        oceanBoat.rotation.z = Math.sin(t * 1.8) * 0.06;
      }
      if (oceanWater) {
        const wp = oceanWater.geometry.attributes.position;
        for (let i = 0; i < wp.count; i++) {
          const wx = wp.getX(i), wz = wp.getZ(i);
          wp.setY(i, Math.sin(wx * 0.6 + t * 2.4) * 0.09 + Math.cos(wz * 0.7 + t * 1.9) * 0.07);
        }
        wp.needsUpdate = true;
        oceanWater.geometry.computeVertexNormals();
      }
    }
    if (activeSetKey === 'space') {
      if (spacePlanet) spacePlanet.rotation.y = t * 0.25;
      if (spaceAsteroids) spaceAsteroids.rotation.y = -t * 0.42;
    }
  }

  return { sets, updateWorld };
}

import * as THREE from 'three';
import { clay, glowMat, metalMat, stoneBumpTex, rng } from './textures.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

// Crisp 3D Callout Badge Sprite (kept compact so it never clips 9:16 edges!)
function makeLabelSprite(text, accent = '#38bdf8', scale = 1.0) {
  const str = String(text || '').trim().slice(0, 28);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(15, 23, 42, 0.88)';
  g.beginPath();
  g.roundRect(12, 14, 488, 84, 22);
  g.fill();
  g.strokeStyle = accent;
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = '#f8fafc';
  g.font = 'bold 34px Nunito, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(str, 256, 57);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(1.42 * scale, 0.31 * scale, 1);
  return sp;
}

// 3D Callout with glowing anchor dot + leader line + compact badge
function makeCallout3D(fromVec, toVec, text, accent = '#38bdf8') {
  const g = new THREE.Group();
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), glowMat('#ffffff', accent, 1.8));
  dot.position.copy(fromVec);
  g.add(dot);

  const lineGeo = new THREE.BufferGeometry().setFromPoints([fromVec, toVec]);
  const lineMat = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.85 });
  g.add(new THREE.Line(lineGeo, lineMat));

  const badge = makeLabelSprite(text, accent, 0.78);
  badge.position.copy(toVec);
  g.add(badge);
  return g;
}

// Dynamic 3D Vector Arrow (for forces, velocity, heat/fluid flow)
function makeArrow3D(col = '#fde047', len = 0.7) {
  const g = new THREE.Group();
  const mat = glowMat(col, col, 1.1);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 12), mat);
  shaft.position.y = len * 0.5;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 14), mat);
  head.position.y = len + 0.08;
  g.add(shaft, head);
  return { group: g, shaft, head };
}

// Auto-resolve topic keywords if viz_3d is an alias or inferred
export function resolveViz3DType(sc, sbTitle = '') {
  if (sc.viz_3d && sc.viz_3d !== 'none') return sc.viz_3d;
  return null;
}

export function createViz3DManager(scene) {
  const group = new THREE.Group();
  scene.add(group);
  let activeKey = '';
  let updater = null;

  function clear() {
    while (group.children.length) {
      const ch = group.children.pop();
      ch.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (m.map && o.isSprite) m.map.dispose();
            m.dispose();
          }
        }
      });
    }
    updater = null;
  }

  // 1. GEOLOGY: High-Detail Cutaway Volcano & Eruption Simulation
  function buildVolcano(params = {}) {
    const g = new THREE.Group();
    const H = 2.25, rTop = 0.36, rBot = 1.88;
    const phiStart = Math.PI * 0.28; // leaves front-left 100° wedge open facing camera!
    const phiLen = Math.PI * 1.48;

    // Sculpted volcanic terrain cone with realistic ridges & crater depression
    const coneGeo = new THREE.CylinderGeometry(rTop, rBot, H, 48, 24, false, phiStart, phiLen);
    coneGeo.translate(0, H * 0.5, 0);
    const cp = coneGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const rad = Math.hypot(x, z);
      if (rad > 0.02) {
        const ang = Math.atan2(z, x);
        const hNorm = clamp(y / H, 0, 1);
        // Natural concave volcano slope + radial erosion gullies
        const concave = 1.0 - Math.sin(hNorm * Math.PI) * 0.12;
        const ridge = 1.0 + (Math.sin(ang * 7) * 0.045 + Math.cos(ang * 13 + y * 3) * 0.025) * (1 - hNorm * 0.5);
        cp.setXYZ(i, x * concave * ridge, y, z * concave * ridge);
      }
    }
    coneGeo.computeVertexNormals();
    const rockMat = clay('#57504d', 0.9, stoneBumpTex, 0.045);
    rockMat.side = THREE.DoubleSide;
    const coneMesh = new THREE.Mesh(coneGeo, rockMat);
    coneMesh.castShadow = true;
    coneMesh.receiveShadow = true;
    g.add(coneMesh);

    // Two exact geometric cross-section cutaway walls with layered geological strata texture!
    const strataTex = (() => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      const bands = ['#3f3a37', '#6b5b53', '#8c786c', '#524945', '#78685f', '#443c38'];
      for (let b = 0; b < bands.length; b++) {
        ctx.fillStyle = bands[b];
        ctx.fillRect(0, (b / bands.length) * 256, 256, 256 / bands.length + 2);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const wallMat = new THREE.MeshStandardMaterial({ map: strataTex, bumpMap: stoneBumpTex, bumpScale: 0.03, roughness: 0.88, side: THREE.DoubleSide });

    for (const ang of [phiStart, phiStart + phiLen]) {
      // Exact right-trapezoid cross-section from center axis (r=0) out to slope r(y)
      // Note: CylinderGeometry uses x = r * sin(theta), z = r * cos(theta)
      const sx = Math.sin(ang), sz = Math.cos(ang);
      const wGeo = new THREE.BufferGeometry();
      const verts = [];
      const uvs = [];
      const steps = 16;
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps, t1 = (s + 1) / steps;
        const y0 = t0 * H, y1 = t1 * H;
        const r0 = lerp(rBot, rTop, t0) * (1.0 - Math.sin(t0 * Math.PI) * 0.12);
        const r1 = lerp(rBot, rTop, t1) * (1.0 - Math.sin(t1 * Math.PI) * 0.12);
        verts.push(
          0, y0, 0,  sx * r0, y0, sz * r0,  sx * r1, y1, sz * r1,
          0, y0, 0,  sx * r1, y1, sz * r1,  0, y1, 0
        );
        uvs.push(0, t0, 1, t0, 1, t1, 0, t0, 1, t1, 0, t1);
      }
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      wGeo.computeVertexNormals();
      g.add(new THREE.Mesh(wGeo, wallMat));
    }

    // Glowing Magma Chamber, Central Conduit, Side Sill & Outer Lava Stream
    const magmaMat = glowMat('#ff4500', '#ff6b00', 2.2);
    const chamber = new THREE.Mesh(new THREE.SphereGeometry(0.54, 28, 20), magmaMat);
    chamber.scale.set(1.22, 0.58, 1.05);
    chamber.position.set(0, 0.24, 0);
    g.add(chamber);

    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.21, H + 0.04, 20), magmaMat);
    conduit.position.set(0, H * 0.5, 0);
    g.add(conduit);

    // Side magma dike/branch inside cutaway
    const dike = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.065, 0.72, 12), magmaMat);
    dike.rotation.z = -0.78;
    dike.position.set(0.32, 1.15, 0.12);
    g.add(dike);

    // Lava stream pouring down outer right slope
    const lavaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.28, H - 0.04, 0.15),
      new THREE.Vector3(0.68, H * 0.65, 0.28),
      new THREE.Vector3(1.12, H * 0.32, 0.42),
      new THREE.Vector3(1.58, 0.05, 0.55),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(lavaCurve, 20, 0.065, 10, false), magmaMat));

    // Rising gas pressure bubbles inside conduit + ballistic lava bombs + volumetric ash cloud
    const gasBubbles = [];
    const gasMat = glowMat('#fef08a', '#facc15', 2.4);
    for (let i = 0; i < 8; i++) {
      const gb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), gasMat);
      g.add(gb);
      gasBubbles.push({ m: gb, ph: i / 8 });
    }
    const embers = [];
    for (let i = 0; i < 22; i++) {
      const em = new THREE.Mesh(new THREE.SphereGeometry(0.042 + (i % 3) * 0.015, 8, 8), magmaMat);
      g.add(em);
      embers.push({ m: em, phase: i * 0.37, spd: 1.35 + (i % 4) * 0.28, ang: i * 1.9 });
    }
    const smokeMat = clay('#64748b', 0.95);
    smokeMat.transparent = true;
    smokeMat.opacity = 0.62;
    const smokes = [];
    for (let i = 0; i < 12; i++) {
      const sm = new THREE.Mesh(new THREE.SphereGeometry(0.18 + (i % 3) * 0.07, 14, 12), smokeMat);
      g.add(sm);
      smokes.push({ m: sm, phase: i * 0.55 });
    }

    // 3D Scientific Callouts (kept tucked inward so never clipped!)
    g.add(
      makeCallout3D(new THREE.Vector3(0, 0.32, 0.35), new THREE.Vector3(-0.65, 0.55, 0.85), 'Dapur Magma', '#fb923c'),
      makeCallout3D(new THREE.Vector3(0, 1.35, 0.14), new THREE.Vector3(-0.68, 1.55, 0.65), 'Pipa Kepundan', '#facc15'),
      makeCallout3D(new THREE.Vector3(0, 2.32, 0), new THREE.Vector3(0, 3.15, 0), params.label || 'Erupsi & Abu Vulkanik', '#ef4444')
    );

    group.add(g);
    updater = (t) => {
      const pulse = 1 + Math.sin(t * 5.0) * 0.07;
      chamber.scale.set(1.22 * pulse, 0.58 * pulse, 1.05 * pulse);
      for (const gb of gasBubbles) {
        const u = (t * 0.85 + gb.ph) % 1.0;
        gb.m.position.set(Math.sin(u * 12) * 0.03, 0.35 + u * (H - 0.35), 0.11);
        gb.m.scale.setScalar(0.7 + u * 0.6);
      }
      for (const e of embers) {
        const cyc = (t * e.spd + e.phase) % 1.35;
        const r = cyc * 0.75;
        e.m.position.set(Math.cos(e.ang) * r, H + cyc * 1.85 - cyc * cyc * 1.3, Math.sin(e.ang) * r);
        e.m.scale.setScalar(Math.max(0.1, 1 - cyc * 0.65));
      }
      for (const s of smokes) {
        const cyc = (t * 0.7 + s.phase) % 1.9;
        s.m.position.set(Math.sin(t + s.phase) * 0.28, H + 0.1 + cyc * 0.95, Math.cos(t + s.phase) * 0.22);
        s.m.scale.setScalar(0.55 + cyc * 0.6);
      }
    };
  }

  // 2. GEOLOGY: Tectonic Plates, Subduction & Earthquake Seismic Waves
  function buildTectonic(params = {}) {
    const g = new THREE.Group();
    const mantle = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.65, 1.4), glowMat('#ea580c', '#dc2626', 1.4));
    mantle.position.y = 0.45;
    g.add(mantle);

    const plateL = new THREE.Group();
    const slabL = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.38, 1.38), clay('#64748b', 0.85, stoneBumpTex, 0.03));
    const grassL = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 1.38), clay('#0284c7', 0.35)); // oceanic crust
    grassL.position.y = 0.22;
    plateL.add(slabL, grassL);
    plateL.position.set(-0.68, 0.95, 0);
    plateL.rotation.z = -0.14;
    g.add(plateL);

    const plateR = new THREE.Group();
    const slabR = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.46, 1.38), clay('#78716c', 0.85, stoneBumpTex, 0.03));
    const topR = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.10, 1.38), clay('#4ade80', 0.75));
    topR.position.y = 0.27;
    // Mini buildings shaking on continental plate
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.52, 0.22), clay('#e2e8f0', 0.5));
    b1.position.set(0.15, 0.58, 0.1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.38, 0.22), clay('#cbd5e1', 0.5));
    b2.position.set(0.45, 0.51, -0.15);
    plateR.add(slabR, topR, b1, b2);
    plateR.position.set(0.62, 1.08, 0);
    g.add(plateR);

    // Pulsing seismic shockwave rings at hypocenter
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const rg = new THREE.Mesh(
        new THREE.TorusGeometry(0.35, 0.018, 10, 36),
        glowMat('#fde047', '#f59e0b', 1.8)
      );
      rg.position.set(-0.05, 0.92, 0.72);
      g.add(rg);
      rings.push({ m: rg, ph: i / 3 });
    }

    g.add(
      makeCallout3D(new THREE.Vector3(-0.05, 0.92, 0.72), new THREE.Vector3(-0.55, 1.85, 0.72), 'Hiposenter Gempa', '#fde047'),
      makeCallout3D(new THREE.Vector3(0, 0.45, 0.72), new THREE.Vector3(0.45, 2.35, 0), params.label || 'Tumbukan Lempeng Tektonik', '#fb923c')
    );
    group.add(g);

    updater = (t) => {
      const slip = Math.sin(t * 2.4) * 0.05;
      const tremor = Math.sin(t * 26) * 0.016;
      plateL.position.x = -0.68 + slip;
      plateR.position.x = 0.62 - slip * 0.6 + tremor;
      plateR.position.y = 1.08 + Math.abs(tremor);
      for (const r of rings) {
        const u = (t * 0.95 + r.ph) % 1.0;
        r.m.scale.setScalar(0.3 + u * 2.2);
      }
    };
  }

  // 3. ENVIRONMENT / HYDROLOGY: 3D Water Cycle Simulation
  function buildWaterCycle(params = {}) {
    const g = new THREE.Group();
    // Base basin: ocean on left, mountain on right
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 1.5), clay('#78716c', 0.85));
    base.position.y = 0.25;
    g.add(base);
    const sea = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 1.44), new THREE.MeshPhysicalMaterial({ color: '#0284c7', transparent: true, opacity: 0.78, roughness: 0.1 }));
    sea.position.set(-0.6, 0.42, 0);
    g.add(sea);
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(0.82, 1.35, 24), clay('#4ade80', 0.8, stoneBumpTex, 0.03));
    mtn.position.set(0.68, 1.05, 0);
    g.add(mtn);

    // Rain cloud above mountain
    const cloud = new THREE.Group();
    const cm = clay('#cbd5e1', 0.85);
    for (const [cx, cy, cr] of [[0, 0, 0.34], [-0.28, -0.05, 0.26], [0.28, -0.05, 0.26]]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(cr, 16, 12), cm);
      p.position.set(cx, cy, 0);
      cloud.add(p);
    }
    cloud.position.set(0.45, 2.35, 0);
    g.add(cloud);

    // Vapor rising particles (left) & rain drops falling (right)
    const vapors = [], drops = [];
    const vMat = glowMat('#bae6fd', '#38bdf8', 1.1);
    const dMat = glowMat('#38bdf8', '#0284c7', 1.4);
    for (let i = 0; i < 12; i++) {
      const vp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), vMat);
      g.add(vp);
      vapors.push({ m: vp, ph: i / 12, x: -0.9 + (i % 4) * 0.2 });
      const dp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 6), dMat);
      g.add(dp);
      drops.push({ m: dp, ph: i / 12, x: 0.2 + (i % 4) * 0.18 });
    }

    g.add(
      makeCallout3D(new THREE.Vector3(-0.6, 1.2, 0.4), new THREE.Vector3(-0.65, 1.85, 0.5), 'Evaporasi', '#38bdf8'),
      makeCallout3D(new THREE.Vector3(0.45, 2.35, 0.3), new THREE.Vector3(0.1, 2.95, 0), params.label || 'Siklus Air & Presipitasi', '#60a5fa')
    );
    group.add(g);

    updater = (t) => {
      cloud.position.x = 0.35 + Math.sin(t * 0.8) * 0.15;
      for (const v of vapors) {
        const u = (t * 0.65 + v.ph) % 1.0;
        v.m.position.set(v.x + u * 0.55, 0.55 + u * 1.7, Math.sin(u * 6 + v.ph * 6) * 0.15);
      }
      for (const d of drops) {
        const u = (t * 1.4 + d.ph) % 1.0;
        d.m.position.set(d.x, 2.15 - u * 1.2, (d.ph - 0.5) * 0.4);
      }
    };
  }

  // 4. CHEMISTRY: 3D Atom, Nucleus & Electron Shells
  function buildAtom(params = {}) {
    const g = new THREE.Group();
    const pMat = glowMat('#ef4444', '#dc2626', 1.15);
    const nMat = clay('#38bdf8', 0.32, stoneBumpTex, 0.015);
    const eMat = glowMat('#fde047', '#facc15', 2.1);

    const nuc = new THREE.Group();
    nuc.position.y = 1.55;
    for (let i = 0; i < 14; i++) {
      const a = i * 2.39996;
      const y = ((i / 13) * 2 - 1) * 0.16;
      const r = Math.sqrt(Math.max(0, 1 - (y / 0.18) ** 2)) * 0.16;
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.082, 18, 14), i % 2 === 0 ? pMat : nMat);
      sp.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      nuc.add(sp);
    }
    g.add(nuc);

    const orbits = [];
    for (let i = 0; i < 3; i++) {
      const og = new THREE.Group();
      og.position.y = 1.55;
      og.rotation.set(i * 0.98 + 0.3, i * 1.05, 0.35);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.015, 10, 56), glowMat('#38bdf8', '#0284c7', 0.9));
      ring.rotation.x = Math.PI / 2;
      og.add(ring);
      const el = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), eMat);
      og.add(el);
      g.add(og);
      orbits.push({ og, el, spd: 2.6 + i * 0.65, phase: i * 2.1 });
    }

    g.add(
      makeCallout3D(new THREE.Vector3(0, 1.55, 0.18), new THREE.Vector3(-0.55, 0.82, 0.5), 'Proton & Neutron', '#ef4444'),
      makeCallout3D(new THREE.Vector3(0, 2.45, 0), new THREE.Vector3(0, 2.85, 0), params.label || 'Struktur Atom & Elektron', '#fde047')
    );
    group.add(g);

    updater = (t) => {
      nuc.rotation.y = t * 0.85;
      nuc.rotation.x = t * 0.55;
      for (const o of orbits) {
        const a = t * o.spd + o.phase;
        o.el.position.set(Math.cos(a) * 0.92, 0, Math.sin(a) * 0.92);
      }
    };
  }

  // 5. CHEMISTRY: 3D Molecular Bonding & Covalent Structure
  function buildMolecule(params = {}) {
    const g = new THREE.Group();
    const mol = new THREE.Group();
    mol.position.y = 1.55;

    // Central Oxygen/Carbon atom + covalent bonds + Hydrogen atoms + shared electron clouds
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.32, 28, 22), clay('#ef4444', 0.25));
    mol.add(center);

    const hMat = clay('#f8fafc', 0.25);
    const bondMat = metalMat('#cbd5e1', 0.25, 0.8);
    const cloudMat = new THREE.MeshPhysicalMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.7, transparent: true, opacity: 0.28 });

    const ligands = [
      { dir: new THREE.Vector3(-0.78, -0.52, 0.15).normalize(), len: 0.78 },
      { dir: new THREE.Vector3(0.78, -0.52, -0.15).normalize(), len: 0.78 },
      { dir: new THREE.Vector3(0, 0.85, 0.25).normalize(), len: 0.78 },
    ];
    const clouds = [];
    for (const lg of ligands) {
      const atom = new THREE.Mesh(new THREE.SphereGeometry(0.20, 24, 18), hMat);
      atom.position.copy(lg.dir).multiplyScalar(lg.len);
      mol.add(atom);

      const bond = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, lg.len, 14), bondMat);
      bond.position.copy(lg.dir).multiplyScalar(lg.len * 0.5);
      bond.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lg.dir);
      mol.add(bond);

      const cl = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), cloudMat);
      cl.position.copy(lg.dir).multiplyScalar(lg.len * 0.5);
      mol.add(cl);
      clouds.push(cl);
    }

    g.add(mol);
    g.add(makeCallout3D(new THREE.Vector3(0, 2.3, 0), new THREE.Vector3(0, 2.85, 0), params.label || 'Ikatan Kimia & Molekul 3D', '#38bdf8'));
    group.add(g);

    updater = (t) => {
      mol.rotation.y = t * 0.75;
      mol.rotation.z = Math.sin(t * 1.4) * 0.08;
      const p = 1 + Math.sin(t * 4.5) * 0.14;
      for (const c of clouds) c.scale.setScalar(p);
    };
  }

  // 6. CHEMISTRY: Laboratory Reaction, Heating, Color Transition & Bubbles
  function buildChemistryReaction(params = {}) {
    const g = new THREE.Group();
    const steel = metalMat('#94a3b8', 0.28, 0.88);
    // Lab burner stand
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.03, 10, 28), steel);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.58;
    g.add(ring);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.58, 10), steel);
      leg.position.set(Math.cos(a) * 0.58, 0.29, Math.sin(a) * 0.58);
      g.add(leg);
    }
    // Bunsen burner + animated flame
    const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.30, 16), steel);
    burner.position.y = 0.15;
    g.add(burner);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 16), glowMat('#38bdf8', '#f59e0b', 2.2));
    flame.position.y = 0.42;
    g.add(flame);

    // Refractive Erlenmeyer glass flask
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.30, roughness: 0.06, clearcoat: 1.0, side: THREE.DoubleSide });
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.78, 1.15, 32, 1, true), glassMat);
    flask.position.y = 1.18;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.42, 28, 1, true), glassMat);
    neck.position.y = 1.96;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.025, 10, 28), glassMat);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 2.17;
    g.add(flask, neck, lip);

    const liquidMat = new THREE.MeshPhysicalMaterial({
      color: '#06b6d4',
      emissive: '#0891b2',
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.82,
      roughness: 0.12,
    });
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.74, 0.68, 28), liquidMat);
    liquid.position.y = 0.96;
    g.add(liquid);

    const bubbles = [];
    const bMat = glowMat('#e0f2fe', '#38bdf8', 1.2);
    for (let i = 0; i < 22; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.036 + (i % 3) * 0.012, 10, 8), bMat);
      g.add(b);
      bubbles.push({ m: b, ang: i * 1.9, r: 0.08 + (i % 5) * 0.08, phase: i * 0.32 });
    }

    g.add(makeCallout3D(new THREE.Vector3(0, 2.2, 0), new THREE.Vector3(0, 2.78, 0), params.label || 'Reaksi Kimia & Perubahan Zat', '#22d3ee'));
    group.add(g);

    updater = (t) => {
      const hue = 0.52 + ((Math.sin(t * 1.3) + 1) * 0.5) * 0.28; // cyan -> violet -> emerald reaction shift!
      liquidMat.color.setHSL(hue, 0.85, 0.52);
      liquidMat.emissive.setHSL(hue, 0.85, 0.25);
      flame.scale.set(1 + Math.sin(t * 18) * 0.12, 1 + Math.cos(t * 22) * 0.16, 1);
      for (const b of bubbles) {
        const cyc = (t * 1.25 + b.phase) % 1.45;
        b.m.position.set(Math.cos(b.ang + t) * b.r, 0.68 + cyc * 1.25, Math.sin(b.ang + t) * b.r);
        b.m.scale.setScalar(0.5 + cyc * 0.55);
      }
    };
  }

  // 7. BIOLOGY / ANATOMY: 4-Chamber Cutaway Heart & Blood Circulation
  function buildBiologyHeart(params = {}) {
    const g = new THREE.Group();
    const muscleMat = clay('#be123c', 0.40);
    muscleMat.side = THREE.DoubleSide;
    const innerChamberMat = clay('#4c0519', 0.65);
    const septumMat = clay('#f43f5e', 0.45);
    const arteryMat = clay('#e11d48', 0.36);
    const veinMat = clay('#2563eb', 0.38);

    const core = new THREE.Group();
    core.position.y = 1.55;

    // Posterior & lateral myocardium shell (cut open on front +Z to expose 4 chambers!)
    const leftSide = new THREE.Mesh(new THREE.SphereGeometry(0.54, 28, 22, Math.PI * 0.82, Math.PI * 1.42), muscleMat);
    leftSide.scale.set(0.88, 1.26, 0.82);
    leftSide.position.set(0.15, -0.06, 0);
    leftSide.rotation.z = 0.18;
    core.add(leftSide);

    const rightSide = new THREE.Mesh(new THREE.SphereGeometry(0.46, 28, 22, Math.PI * 0.78, Math.PI * 1.42), muscleMat);
    rightSide.scale.set(0.85, 1.15, 0.80);
    rightSide.position.set(-0.20, 0.02, 0.02);
    core.add(rightSide);

    // Recessed dark inner chambers + pink muscular interventricular septum & atrioventricular wall
    for (const [cx, cy, sx, sy] of [[-0.20, 0.20, 0.20, 0.22], [-0.18, -0.18, 0.20, 0.32], [0.16, 0.20, 0.21, 0.22], [0.16, -0.18, 0.22, 0.36]]) {
      const cav = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), innerChamberMat);
      cav.scale.set(sx, sy, 0.14);
      cav.position.set(cx, cy, 0.08);
      core.add(cav);
    }
    const septum = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.72, 8, 14), septumMat);
    septum.rotation.z = 0.12;
    septum.position.set(-0.02, -0.02, 0.14);
    const avWall = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.62, 8, 12), septumMat);
    avWall.rotation.z = Math.PI / 2 + 0.12;
    avWall.position.set(-0.02, 0.05, 0.15);
    core.add(septum, avWall);

    // Aorta Arch + Superior Vena Cava + Pulmonary Trunk
    const aorta = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.092, 14, 26, Math.PI * 1.15), arteryMat);
    aorta.position.set(0.06, 0.52, 0);
    core.add(aorta);

    const vena = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.72, 18), veinMat);
    vena.position.set(-0.26, 0.48, -0.04);
    core.add(vena);

    // Flowing oxygenated (red) & deoxygenated (blue) blood cell particles
    const cells = [];
    const rbcMat = glowMat('#fb7185', '#e11d48', 1.45);
    const bbcMat = glowMat('#60a5fa', '#2563eb', 1.45);
    for (let i = 0; i < 16; i++) {
      const isOx = i % 2 === 0;
      const cell = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), isOx ? rbcMat : bbcMat);
      cell.scale.set(1, 0.55, 1);
      core.add(cell);
      cells.push({ m: cell, isOx, ph: i / 16 });
    }

    g.add(core);
    g.add(
      makeCallout3D(new THREE.Vector3(0.06, 2.28, 0.1), new THREE.Vector3(0.35, 2.75, 0), params.label || 'Jantung & Sirkulasi Darah', '#fb7185'),
      makeCallout3D(new THREE.Vector3(-0.26, 1.95, 0.1), new THREE.Vector3(-0.62, 2.35, 0.3), 'Vena Kava', '#60a5fa')
    );
    group.add(g);

    updater = (t) => {
      // Realistic lub-dub double cardiac contraction
      const ph = (t * 1.35) % 1.0;
      const lub = Math.exp(-((ph - 0.15) ** 2) / 0.004) * 0.11;
      const dub = Math.exp(-((ph - 0.34) ** 2) / 0.003) * 0.07;
      core.scale.setScalar(1 + lub + dub);
      core.rotation.y = Math.sin(t * 0.55) * 0.25;
      for (const c of cells) {
        const u = (t * 0.85 + c.ph) % 1.0;
        if (c.isOx) {
          c.m.position.set(0.18 + Math.sin(u * Math.PI) * 0.15, -0.35 + u * 1.15, 0.22);
        } else {
          c.m.position.set(-0.24 + Math.sin(u * Math.PI) * 0.08, 0.72 - u * 1.05, 0.22);
        }
      }
    };
  }

  // 8. BIOLOGY / ANATOMY: Respiratory Lungs, Trachea & Gas Exchange
  function buildBiologyLungs(params = {}) {
    const g = new THREE.Group();
    const resp = new THREE.Group();
    resp.position.y = 1.55;

    // Ringed Trachea + Bronchi
    const trachMat = clay('#fda4af', 0.45);
    const trach = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.72, 18), trachMat);
    trach.position.y = 0.56;
    resp.add(trach);
    for (let i = 0; i < 6; i++) {
      const rg = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.014, 8, 20), clay('#ffe4e6', 0.4));
      rg.rotation.x = Math.PI / 2;
      rg.position.y = 0.30 + i * 0.10;
      resp.add(rg);
    }

    // Left whole lung + Right translucent cutaway lung revealing alveoli!
    const lungMatSolid = clay('#fb7185', 0.48);
    const lungMatTrans = new THREE.MeshPhysicalMaterial({ color: '#fb7185', transparent: true, opacity: 0.38, roughness: 0.25 });
    const lungL = new THREE.Mesh(new THREE.SphereGeometry(0.46, 26, 20), lungMatSolid);
    lungL.scale.set(0.76, 1.32, 0.72);
    lungL.position.set(-0.40, -0.05, 0);
    const lungR = new THREE.Mesh(new THREE.SphereGeometry(0.46, 26, 20), lungMatTrans);
    lungR.scale.set(0.76, 1.32, 0.72);
    lungR.position.set(0.40, -0.05, 0);
    resp.add(lungL, lungR);

    // Bronchial branches & glowing alveoli clusters inside right cutaway lung
    const alvMat = glowMat('#38bdf8', '#0284c7', 1.5);
    for (const [ax, ay] of [[0.28, 0.15], [0.45, 0.05], [0.35, -0.20], [0.50, -0.25]]) {
      const alv = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), alvMat);
      alv.position.set(ax, ay, 0.02);
      resp.add(alv);
    }

    // O2 / CO2 gas particles flowing through trachea
    const particles = [];
    const o2Mat = glowMat('#38bdf8', '#0284c7', 1.8);
    for (let i = 0; i < 14; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), o2Mat);
      resp.add(p);
      particles.push({ m: p, ph: i / 14, side: i % 2 === 0 ? -1 : 1 });
    }

    g.add(resp);
    g.add(
      makeCallout3D(new THREE.Vector3(0.42, 1.55, 0.25), new THREE.Vector3(0.35, 2.68, 0), params.label || 'Paru-Paru & Pertukaran O₂', '#38bdf8')
    );
    group.add(g);

    updater = (t) => {
      const breath = (Math.sin(t * 2.1) + 1) * 0.5; // 0..1 inhale/exhale
      const sx = 0.74 + breath * 0.11;
      const sy = 1.28 + breath * 0.10;
      lungL.scale.set(sx, sy, 0.72 + breath * 0.08);
      lungR.scale.set(sx, sy, 0.72 + breath * 0.08);
      for (const p of particles) {
        const u = (t * 0.7 + p.ph) % 1.0;
        const y = 0.92 - u * 1.1;
        const x = y < 0.22 ? p.side * (0.22 - y) * 0.75 : 0;
        p.m.position.set(x, y, 0.09);
      }
    };
  }

  // 9. BIOLOGY: 3D Cutaway Eukaryotic Cell & Organelles
  function buildBiologyCell(params = {}) {
    const g = new THREE.Group();
    const cell = new THREE.Group();
    cell.position.y = 1.50;

    // Cutaway outer plasma membrane (hemisphere bowl tilted toward camera)
    const memMat = new THREE.MeshPhysicalMaterial({ color: '#38bdf8', transparent: true, opacity: 0.42, roughness: 0.15, side: THREE.DoubleSide });
    const mem = new THREE.Mesh(new THREE.SphereGeometry(0.88, 32, 24, 0, Math.PI * 2, Math.PI * 0.32, Math.PI * 0.68), memMat);
    mem.rotation.x = 0.45;
    cell.add(mem);

    // Cytoplasm cross-section disc
    const cyto = new THREE.Mesh(new THREE.CircleGeometry(0.83, 32), clay('#bae6fd', 0.4));
    cyto.rotation.x = -Math.PI / 2 + 0.45;
    cyto.position.set(0, 0.25, 0.12);
    cell.add(cyto);

    // Cutaway Nucleus + Nucleolus
    const nuc = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 18), clay('#7c3aed', 0.42));
    nuc.position.set(0, 0.26, 0.12);
    const nucleolus = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), glowMat('#f472b6', '#db2777', 1.2));
    nucleolus.position.set(0.04, 0.34, 0.24);
    cell.add(nuc, nucleolus);

    // Mitochondria & Golgi organelles
    for (const [mx, mz, mr] of [[-0.46, 0.22, 0.4], [0.46, 0.18, -0.5], [0.15, 0.48, 1.1]]) {
      const mito = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.16, 8, 14), clay('#f97316', 0.4));
      mito.rotation.set(Math.PI / 2 + 0.45, 0, mr);
      mito.position.set(mx, 0.30, mz);
      cell.add(mito);
    }

    g.add(cell);
    g.add(
      makeCallout3D(new THREE.Vector3(0, 1.80, 0.24), new THREE.Vector3(0, 2.65, 0), params.label || 'Struktur Sel & Nukleus 3D', '#a855f7')
    );
    group.add(g);

    updater = (t) => {
      cell.rotation.y = Math.sin(t * 0.6) * 0.32;
      cell.position.y = 1.50 + Math.sin(t * 1.8) * 0.05;
    };
  }

  // 10. BIOLOGY: DNA Double Helix
  function buildBiologyDNA(params = {}) {
    const g = new THREE.Group();
    const helix = new THREE.Group();
    helix.position.y = 0.42;
    const mA = glowMat('#38bdf8', '#0284c7', 0.9);
    const mB = glowMat('#f43f5e', '#e11d48', 0.9);
    const mC = clay('#fde047', 0.32);
    const mG = clay('#4ade80', 0.32);

    const pts1 = [], pts2 = [];
    for (let i = 0; i < 18; i++) {
      const y = i * 0.145;
      const a = i * 0.46;
      const x1 = Math.cos(a) * 0.46, z1 = Math.sin(a) * 0.46;
      pts1.push(new THREE.Vector3(x1, y, z1));
      pts2.push(new THREE.Vector3(-x1, y, -z1));

      const half1 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.46, 10), i % 2 === 0 ? mC : mG);
      half1.position.set(x1 * 0.5, y, z1 * 0.5);
      half1.rotation.z = Math.PI / 2;
      half1.rotation.y = -a;
      const half2 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.46, 10), i % 2 === 0 ? mG : mC);
      half2.position.set(-x1 * 0.5, y, -z1 * 0.5);
      half2.rotation.z = Math.PI / 2;
      half2.rotation.y = -a;
      helix.add(half1, half2);
    }
    helix.add(
      new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts1), 48, 0.045, 10, false), mA),
      new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 48, 0.045, 10, false), mB)
    );
    g.add(helix);
    g.add(makeCallout3D(new THREE.Vector3(0, 2.85, 0), new THREE.Vector3(0, 3.18, 0), params.label || 'Heliks Ganda DNA', '#38bdf8'));
    group.add(g);

    updater = (t) => { helix.rotation.y = t * 1.15; };
  }

  // 11. NEUROSCIENCE / AI: 3D Brain & Firing Synaptic Neural Pathways
  function buildBiologyBrain(params = {}) {
    const g = new THREE.Group();
    const brain = new THREE.Group();
    brain.position.y = 1.58;
    const cortexMat = new THREE.MeshPhysicalMaterial({ color: '#f472b6', transparent: true, opacity: 0.46, roughness: 0.32, bumpMap: stoneBumpTex, bumpScale: 0.03 });
    for (const s of [-1, 1]) {
      const hemi = new THREE.Mesh(new THREE.SphereGeometry(0.54, 28, 22), cortexMat);
      hemi.scale.set(0.68, 0.86, 1.15);
      hemi.position.set(s * 0.24, 0, 0);
      brain.add(hemi);
    }
    // Firing neural nodes & synapses inside translucent cortex
    const nodes = [];
    const r = rng(77);
    const synMat = glowMat('#38bdf8', '#0284c7', 2.0);
    for (let i = 0; i < 18; i++) {
      const nd = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), synMat);
      nd.position.set((r() - 0.5) * 0.72, (r() - 0.5) * 0.62, (r() - 0.5) * 0.85);
      brain.add(nd);
      nodes.push(nd);
    }
    for (let i = 0; i < nodes.length - 1; i++) {
      const lGeo = new THREE.BufferGeometry().setFromPoints([nodes[i].position, nodes[(i + 3) % nodes.length].position]);
      brain.add(new THREE.Line(lGeo, new THREE.LineBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.55 })));
    }
    g.add(brain);
    g.add(makeCallout3D(new THREE.Vector3(0, 2.05, 0), new THREE.Vector3(0, 2.75, 0), params.label || 'Otak & Jaringan Saraf', '#f472b6'));
    group.add(g);

    updater = (t) => {
      brain.rotation.y = t * 0.55;
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].scale.setScalar(0.7 + Math.max(0, Math.sin(t * 5.5 + i * 1.1)) * 0.9);
      }
    };
  }

  // 12. ENGINEERING: Cutaway Piston Engine & Mechanical Motion
  function buildTechEngine(params = {}) {
    const g = new THREE.Group();
    const steel = metalMat('#cbd5e1', 0.22, 0.92);
    const darkMetal = metalMat('#334155', 0.35, 0.85);
    const glassCyl = new THREE.MeshPhysicalMaterial({ color: '#94a3b8', transparent: true, opacity: 0.28, roughness: 0.08, side: THREE.DoubleSide });

    // Transparent 2-cylinder cutaway engine block
    const pistons = [];
    for (let i = 0; i < 2; i++) {
      const cx = (i - 0.5) * 0.76;
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.15, 24, 1, true), glassCyl);
      sleeve.position.set(cx, 1.62, 0);
      g.add(sleeve);

      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), glowMat('#fb923c', '#ff4500', 0));
      spark.position.set(cx, 2.08, 0);
      g.add(spark);

      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.30, 24), steel);
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.07), darkMetal);
      const crankPin = new THREE.Group();
      crankPin.position.set(cx, 0.85, 0);
      const crankWeb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.10), darkMetal);
      crankWeb.position.y = 0.12;
      crankPin.add(crankWeb);
      g.add(piston, rod, crankPin);
      pistons.push({ cx, piston, rod, crankPin, spark, phase: i * Math.PI });
    }
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.8, 18), steel);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.y = 0.85;
    g.add(shaft);

    g.add(makeCallout3D(new THREE.Vector3(0.38, 2.2, 0), new THREE.Vector3(0.1, 2.85, 0), params.label || 'Mekanisme Mesin & Piston', '#fb923c'));
    group.add(g);

    updater = (t) => {
      const r = 0.24, L = 0.68;
      for (const p of pistons) {
        const a = t * 5.2 + p.phase;
        p.crankPin.rotation.z = -a;
        const pinX = p.cx + Math.sin(a) * r;
        const pinY = 0.85 + Math.cos(a) * r;
        const dy = Math.sqrt(Math.max(0.05, L * L - (pinX - p.cx) ** 2));
        const pisY = pinY + dy;
        p.piston.position.set(p.cx, pisY, 0);
        p.rod.position.set((p.cx + pinX) * 0.5, (pisY + pinY) * 0.5, 0);
        p.rod.rotation.z = Math.atan2(pinX - p.cx, pisY - pinY);
        // Combustion flash at Top Dead Center (cos(a) near 1)
        const flash = Math.pow(Math.max(0, Math.cos(a)), 12);
        p.spark.material.emissiveIntensity = flash * 3.2;
        p.spark.visible = flash > 0.08;
      }
    };
  }

  // 13. TECHNOLOGY: Exploded-View Processor, PCB Motherboard & Circuit Flow
  function buildTechCPU(params = {}) {
    const g = new THREE.Group();
    const stack = new THREE.Group();
    stack.position.y = 1.45;
    stack.rotation.set(0.42, -0.38, 0);

    // Layer 0: Motherboard PCB + glowing copper traces
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.75), clay('#064e3b', 0.45));
    stack.add(pcb);
    const pulses = [];
    const traceMat = glowMat('#38bdf8', '#0284c7', 1.8);
    for (let i = -3; i <= 3; i++) {
      const tr = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.015, 0.025), clay('#10b981', 0.35));
      tr.position.set(0, 0.048, i * 0.22);
      stack.add(tr);
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), traceMat);
      stack.add(pulse);
      pulses.push({ m: pulse, z: i * 0.22, ph: (i + 3) * 0.17 });
    }

    // Layer 1: CPU Socket Frame + Gold Pin Array
    const socket = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.95), metalMat('#334155', 0.4, 0.7));
    // Layer 2: Glowing Silicon Wafer Die
    const die = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.055, 0.64), glowMat('#a855f7', '#7e22ce', 1.6));
    // Layer 3: Nickel-Plated Copper IHS Heatspreader
    const ihs = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 0.84), metalMat('#e2e8f0', 0.22, 0.88));
    stack.add(socket, die, ihs);

    // Exploded-view corner alignment guide lines
    const guideMat = new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.6 });
    for (const sx of [-0.4, 0.4]) {
      for (const sz of [-0.4, 0.4]) {
        const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx, 0.05, sz), new THREE.Vector3(sx, 1.05, sz)]);
        stack.add(new THREE.Line(lg, guideMat));
      }
    }

    g.add(stack);
    g.add(makeCallout3D(new THREE.Vector3(0, 2.35, 0), new THREE.Vector3(0, 2.88, 0), params.label || 'Exploded View Prosesor & Sirkuit', '#38bdf8'));
    group.add(g);

    updater = (t) => {
      // Always clearly separated in 3D Exploded View (oscillates smoothly between 0.55 and 1.0)
      const explode = 0.55 + ((Math.sin(t * 1.8) + 1) * 0.5) * 0.45;
      socket.position.y = 0.12 + explode * 0.22;
      die.position.y = 0.24 + explode * 0.52;
      ihs.position.y = 0.36 + explode * 0.84;
      stack.rotation.y = -0.38 + Math.sin(t * 0.65) * 0.28;
      for (const p of pulses) {
        const u = ((t * 1.4 + p.ph) % 1.0) * 1.6 - 0.8;
        p.m.position.set(u, 0.06, p.z);
      }
    };
  }

  // 14. ENGINEERING: Meshing Gears
  function buildTechGears(params = {}) {
    const g = new THREE.Group();
    const mSteel = metalMat('#94a3b8', 0.25, 0.88);
    const mGold = metalMat('#f59e0b', 0.22, 0.90);
    const mGlow = glowMat('#38bdf8', '#0284c7', 1.2);

    function makeGear(r, teeth, mat) {
      const gg = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.16, 32), mat);
      rim.rotation.x = Math.PI / 2;
      gg.add(rim);
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.16), mat);
        tooth.position.set(Math.cos(a) * (r + 0.055), Math.sin(a) * (r + 0.055), 0);
        tooth.rotation.z = a + Math.PI / 2;
        gg.add(tooth);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 0.22, 16), mGlow);
      hub.rotation.x = Math.PI / 2;
      gg.add(hub);
      return gg;
    }

    const g1 = makeGear(0.58, 12, mSteel);
    g1.position.set(-0.42, 1.48, 0);
    const g2 = makeGear(0.39, 8, mGold);
    g2.position.set(0.56, 1.76, 0);
    g.add(g1, g2);
    g.add(makeCallout3D(new THREE.Vector3(0, 2.25, 0), new THREE.Vector3(0, 2.75, 0), params.label || 'Transmisi Mekanik 3D', '#f59e0b'));
    group.add(g);

    updater = (t) => {
      g1.rotation.z = t * 1.5;
      g2.rotation.z = -t * 2.25 + 0.25;
    };
  }

  // 15. PHYSICS: Electromagnetic Wave / Magnetism / Force Vectors
  function buildPhysicsWave(params = {}) {
    const g = new THREE.Group();
    const nodesE = [], nodesB = [];
    const mE = glowMat('#38bdf8', '#0284c7', 1.5);
    const mB = glowMat('#f43f5e', '#e11d48', 1.5);
    for (let i = 0; i < 26; i++) {
      const x = (i - 12.5) * 0.105;
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), mE);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), mB);
      e.position.set(x, 1.55, 0);
      b.position.set(x, 1.55, 0);
      g.add(e, b);
      nodesE.push(e);
      nodesB.push(b);
    }
    const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.8, 10), clay('#94a3b8', 0.5));
    axis.rotation.z = Math.PI / 2;
    axis.position.y = 1.55;
    g.add(axis);
    g.add(makeCallout3D(new THREE.Vector3(0, 2.15, 0), new THREE.Vector3(0, 2.72, 0), params.label || 'Gelombang & Medan Elektromagnetik', '#38bdf8'));
    group.add(g);

    updater = (t) => {
      for (let i = 0; i < nodesE.length; i++) {
        const w = Math.sin(t * 4.5 - i * 0.42) * 0.46;
        nodesE[i].position.y = 1.55 + w;
        nodesB[i].position.z = w;
      }
    };
  }

  // 16. PHYSICS: Force, Gravity & Kinetic/Potential Energy Vectors
  function buildPhysicsForce(params = {}) {
    const g = new THREE.Group();
    const pivot = new THREE.Vector3(0, 2.45, 0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.2), metalMat('#64748b', 0.3, 0.8));
    frame.position.copy(pivot);
    g.add(frame);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.35, 10), metalMat('#cbd5e1', 0.2, 0.9));
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.20, 24, 18), metalMat('#f59e0b', 0.2, 0.9));
    const armGrp = new THREE.Group();
    armGrp.position.copy(pivot);
    rod.position.y = -0.675;
    bob.position.y = -1.35;
    armGrp.add(rod, bob);
    g.add(armGrp);

    const vecG = makeArrow3D('#ef4444', 0.55); // Gravity vector (always straight down)
    const vecV = makeArrow3D('#38bdf8', 0.55); // Velocity vector (tangent)
    vecG.group.rotation.z = Math.PI;
    g.add(vecG.group, vecV.group);

    g.add(makeCallout3D(new THREE.Vector3(0, 2.45, 0), new THREE.Vector3(0, 2.88, 0), params.label || 'Gaya Gravitasi & Energi Gerak', '#fde047'));
    group.add(g);

    updater = (t) => {
      const theta = Math.sin(t * 2.4) * 0.65;
      const omega = Math.cos(t * 2.4) * 0.65;
      armGrp.rotation.z = theta;
      const bx = Math.sin(theta) * 1.35;
      const by = 2.45 - Math.cos(theta) * 1.35;
      vecG.group.position.set(bx, by, 0.12);
      vecV.group.position.set(bx, by, 0.12);
      vecV.group.rotation.z = theta - (omega >= 0 ? Math.PI / 2 : -Math.PI / 2);
      vecV.group.scale.setScalar(0.25 + Math.abs(omega) * 1.3);
    };
  }

  // 17. MATHEMATICS: 3D Function Surface Plot z = f(x, y, t)
  function buildMath3DGraph(params = {}) {
    const g = new THREE.Group();
    const stage = new THREE.Group();
    stage.position.y = 1.38;
    stage.rotation.x = 0.25;

    // X, Y, Z coordinate axes
    const axX = makeArrow3D('#ef4444', 1.8); axX.group.rotation.z = -Math.PI / 2; axX.group.position.x = -0.9;
    const axY = makeArrow3D('#4ade80', 1.5); axY.group.position.y = -0.6;
    const axZ = makeArrow3D('#38bdf8', 1.8); axZ.group.rotation.x = Math.PI / 2; axZ.group.position.z = -0.9;
    stage.add(axX.group, axY.group, axZ.group);

    const sGeo = new THREE.PlaneGeometry(1.65, 1.65, 28, 28);
    sGeo.rotateX(-Math.PI / 2);
    const sMat = new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.25, metalness: 0.15, side: THREE.DoubleSide, wireframe: false });
    const wMat = new THREE.MeshBasicMaterial({ color: '#fde047', wireframe: true, transparent: true, opacity: 0.45 });
    const surf = new THREE.Mesh(sGeo, sMat);
    const wire = new THREE.Mesh(sGeo, wMat);
    stage.add(surf, wire);
    g.add(stage);

    g.add(makeCallout3D(new THREE.Vector3(0, 2.25, 0), new THREE.Vector3(0, 2.75, 0), params.label || 'Grafik Fungsi 3D f(x, y)', '#4ade80'));
    group.add(g);

    updater = (t) => {
      stage.rotation.y = t * 0.45;
      const pos = sGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const r = Math.hypot(x, z);
        pos.setY(i, Math.cos(r * 3.8 - t * 2.8) * 0.36 * Math.exp(-r * 0.55));
      }
      pos.needsUpdate = true;
      sGeo.computeVertexNormals();
    };
  }

  // 18. ASTRONOMY: 3D Solar System
  function buildSolarSystem(params = {}) {
    const g = new THREE.Group();
    const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 28, 22), glowMat('#fde047', '#f59e0b', 2.5));
    sunMesh.position.y = 1.55;
    g.add(sunMesh);

    const planets = [
      { r: 0.64, sz: 0.075, col: '#94a3b8', spd: 2.3 },
      { r: 0.94, sz: 0.115, col: '#38bdf8', spd: 1.5, moon: true },
      { r: 1.24, sz: 0.095, col: '#ef4444', spd: 1.1 },
      { r: 1.56, sz: 0.165, col: '#fbbf24', spd: 0.68, ring: true },
    ];
    const pMeshes = planets.map((p, i) => {
      const track = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.009, 8, 56), clay('#475569', 0.5));
      track.rotation.x = Math.PI / 2;
      track.position.y = 1.55;
      g.add(track);

      const pGrp = new THREE.Group();
      pGrp.add(new THREE.Mesh(new THREE.SphereGeometry(p.sz, 20, 16), clay(p.col, 0.42)));
      if (p.ring) {
        const rg = new THREE.Mesh(new THREE.TorusGeometry(p.sz * 1.8, 0.025, 8, 32), clay('#fde68a', 0.5));
        rg.rotation.x = 1.2;
        pGrp.add(rg);
      }
      let moon = null;
      if (p.moon) {
        moon = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), clay('#e2e8f0', 0.6));
        pGrp.add(moon);
      }
      g.add(pGrp);
      return { grp: pGrp, moon, ...p, phase: i * 1.6 };
    });

    g.add(makeCallout3D(new THREE.Vector3(0, 2.0, 0), new THREE.Vector3(0, 2.75, 0), params.label || 'Tata Surya & Orbit Planet', '#fde047'));
    group.add(g);

    updater = (t) => {
      for (const p of pMeshes) {
        const a = t * p.spd + p.phase;
        p.grp.position.set(Math.cos(a) * p.r, 1.55, Math.sin(a) * p.r);
        if (p.moon) p.moon.position.set(Math.cos(t * 5) * 0.22, 0.04, Math.sin(t * 5) * 0.22);
      }
    };
  }

  // 19. 3D INFOGRAPHICS: Holographic 3D Bar/Cylinder Chart + Measurement Grid
  function buildChart3D(params = {}) {
    const g = new THREE.Group();
    const items = Array.isArray(params.items) && params.items.length
      ? params.items.slice(0, 4)
      : [{ label: 'A', value: 82, unit: '%' }, { label: 'B', value: 54, unit: '%' }, { label: 'C', value: 96, unit: '%' }];
    const maxV = Math.max(1, ...items.map(it => Number(it.value || 1)));
    const cols = ['#38bdf8', '#fbbf24', '#34d399', '#f472b6'];

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, 0.12, 36), metalMat('#1e293b', 0.3, 0.8));
    base.position.y = 0.06;
    g.add(base);

    const bars = items.map((it, idx) => {
      const targetH = 0.38 + (Number(it.value || 0) / maxV) * 1.65;
      const col = cols[idx % cols.length];
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 1, 24), clay(col, 0.28));
      const x = (idx - (items.length - 1) / 2) * 0.62;
      bar.position.set(x, 0.12, 0);
      g.add(bar);

      const lbl = makeLabelSprite(`${it.label}: ${it.value}${it.unit || ''}`, col, 0.68);
      lbl.position.set(x, 0.32 + targetH, 0);
      g.add(lbl);
      return { bar, lbl, targetH };
    });

    if (params.label) {
      const headLbl = makeLabelSprite(params.label, '#38bdf8', 0.85);
      headLbl.position.set(0, 2.55, 0);
      g.add(headLbl);
    }
    group.add(g);

    updater = (t, lt = 0) => {
      const ease = 1 - Math.pow(1 - clamp(lt / 0.85), 3);
      for (const b of bars) {
        const h = Math.max(0.05, b.targetH * ease);
        b.bar.scale.y = h;
        b.bar.position.y = 0.12 + h * 0.5;
        b.lbl.position.y = 0.30 + h;
      }
    };
  }

  // 20. 3D INFOGRAPHICS: 3D Process / Step Timeline Nodes
  function buildTimeline3D(params = {}) {
    const g = new THREE.Group();
    const items = Array.isArray(params.items) && params.items.length
      ? params.items.slice(0, 4)
      : ['Tahap 1', 'Tahap 2', 'Tahap 3'];
    const pts = items.map((_, i) => new THREE.Vector3((i - (items.length - 1) / 2) * 0.72, 0.75 + i * 0.45, Math.sin(i) * 0.15));
    if (pts.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(pts);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.032, 10, false), glowMat('#38bdf8', '#0284c7', 1.2)));
    }
    const nodes = pts.map((pt, idx) => {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 16), glowMat('#fde047', '#f59e0b', 1.5));
      sp.position.copy(pt);
      g.add(sp);
      const lb = makeLabelSprite(`${idx + 1}. ${items[idx]}`, '#fde047', 0.72);
      lb.position.set(pt.x, pt.y + 0.30, pt.z);
      g.add(lb);
      return sp;
    });
    group.add(g);
    updater = (t, lt = 0) => {
      nodes.forEach((n, idx) => {
        const pulse = 1 + Math.max(0, Math.sin(t * 4 - idx)) * 0.18;
        n.scale.setScalar(clamp((lt - idx * 0.25) * 3, 0.01, 1) * pulse);
      });
    };
  }

  return {
    update(sc, activeIdx, t, lt, x0) {
      const vz = resolveViz3DType(sc);
      if (!vz) {
        if (activeKey) {
          clear();
          activeKey = '';
        }
        group.visible = false;
        return;
      }
      const key = `${activeIdx}_${vz}`;
      if (key !== activeKey) {
        clear();
        activeKey = key;
        const p = sc.viz_3d_params || {};
        if (vz === 'volcano_cutaway') buildVolcano(p);
        else if (vz === 'tectonic_earthquake') buildTectonic(p);
        else if (vz === 'water_cycle') buildWaterCycle(p);
        else if (vz === 'chemistry_atom') buildAtom(p);
        else if (vz === 'chemistry_molecule') buildMolecule(p);
        else if (vz === 'chemistry_reaction') buildChemistryReaction(p);
        else if (vz === 'biology_heart') buildBiologyHeart(p);
        else if (vz === 'biology_lungs') buildBiologyLungs(p);
        else if (vz === 'biology_cell') buildBiologyCell(p);
        else if (vz === 'biology_dna') buildBiologyDNA(p);
        else if (vz === 'biology_brain') buildBiologyBrain(p);
        else if (vz === 'tech_engine') buildTechEngine(p);
        else if (vz === 'tech_cpu' || vz === 'tech_circuit') buildTechCPU(p);
        else if (vz === 'tech_gears') buildTechGears(p);
        else if (vz === 'physics_wave' || vz === 'physics_magnetism') buildPhysicsWave(p);
        else if (vz === 'physics_gravity_force') buildPhysicsForce(p);
        else if (vz === 'math_3d_graph') buildMath3DGraph(p);
        else if (vz === 'astronomy_solar') buildSolarSystem(p);
        else if (vz === 'timeline_3d') buildTimeline3D(p);
        else buildChart3D(p);
      }
      group.visible = true;
      // Smooth scale-in reveal + clean 9:16 Rule-of-Thirds right-center placement (never clipped!)
      const reveal = 1 - Math.pow(1 - clamp(lt / 0.32), 3);
      group.scale.setScalar(0.74 * reveal);
      const vx = sc.viz_x !== undefined ? clamp(sc.viz_x, -0.5, 0.58) : 0.52;
      group.position.set(x0 + vx, 0, sc.viz_z !== undefined ? sc.viz_z : -0.75);
      if (updater) updater(t, lt);
    },
  };
}

import * as THREE from 'three';
import { clay, glowMat, metalMat, stoneBumpTex } from './textures.js';

function makeLabelSprite(text, bg = 'rgba(15,23,42,0.85)', fg = '#f8fafc') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(8, 16, 496, 96, 24);
  g.fill();
  g.strokeStyle = 'rgba(56,189,248,0.8)';
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = fg;
  g.font = 'bold 40px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(text || '').slice(0, 26), 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(1.6, 0.4, 1);
  return sp;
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
          if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
          else o.material.dispose();
        }
      });
    }
    updater = null;
  }

  function buildVolcano(params = {}) {
    const g = new THREE.Group();
    const rockMat = clay('#57534e', 0.9, stoneBumpTex, 0.04);
    const innerRockMat = clay('#44403c', 0.92, stoneBumpTex, 0.03);
    const strataMat = clay('#a8a29e', 0.85, stoneBumpTex, 0.03);
    const magmaMat = glowMat('#ff4500', '#ff6a00', 2.2);

    // Outer mountain body (3/4 cutaway arc)
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 1.95, 2.25, 36, 1, false, Math.PI * 0.25, Math.PI * 1.5),
      rockMat
    );
    cone.position.y = 1.125;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);

    // Cutaway cross-section face backing (clean flat rock slice facing camera)
    const slice = new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.22, 4), innerRockMat);
    slice.position.set(0, 1.11, -0.02);
    slice.rotation.y = Math.PI / 4;
    slice.scale.set(1.38, 1.0, 0.08);
    g.add(slice);

    // Internal strata bands fitted inside cone radius
    for (let i = 0; i < 3; i++) {
      const y = 0.42 + i * 0.48;
      const w = 1.45 - i * 0.36;
      const layer = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.26), strataMat);
      layer.position.set(0, y, 0.02);
      g.add(layer);
    }

    // Magma chamber + rising conduit
    const chamber = new THREE.Mesh(new THREE.SphereGeometry(0.58, 24, 18), magmaMat);
    chamber.scale.set(1.25, 0.62, 0.72);
    chamber.position.set(0, 0.26, 0.08);
    g.add(chamber);

    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.05, 20), magmaMat);
    conduit.position.set(0, 1.18, 0.08);
    g.add(conduit);

    // Erupting lava embers & smoke puffs
    const embers = [];
    for (let i = 0; i < 20; i++) {
      const em = new THREE.Mesh(new THREE.SphereGeometry(0.045 + (i % 3) * 0.018, 8, 8), magmaMat);
      g.add(em);
      embers.push({ m: em, phase: i * 0.41, spd: 1.4 + (i % 4) * 0.32, ang: i * 1.7 });
    }
    const smokeMat = clay('#64748b', 0.95);
    smokeMat.transparent = true;
    smokeMat.opacity = 0.58;
    const smokes = [];
    for (let i = 0; i < 10; i++) {
      const sm = new THREE.Mesh(new THREE.SphereGeometry(0.18 + (i % 3) * 0.06, 12, 10), smokeMat);
      g.add(sm);
      smokes.push({ m: sm, phase: i * 0.62 });
    }

    const lbl = makeLabelSprite(params.label || 'Dapur Magma & Erupsi');
    lbl.position.set(0, 3.15, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      const pulse = 1 + Math.sin(t * 5.2) * 0.08;
      chamber.scale.set(1.25 * pulse, 0.62 * pulse, 0.72 * pulse);
      for (const e of embers) {
        const cyc = (t * e.spd + e.phase) % 1.3;
        const r = cyc * 0.72;
        e.m.position.set(Math.cos(e.ang) * r, 2.25 + cyc * 1.9 - cyc * cyc * 1.25, Math.sin(e.ang) * r);
        e.m.scale.setScalar(Math.max(0.1, 1 - cyc * 0.65));
      }
      for (const s of smokes) {
        const cyc = (t * 0.72 + s.phase) % 1.8;
        s.m.position.set(Math.sin(t + s.phase) * 0.28, 2.35 + cyc * 0.95, Math.cos(t + s.phase) * 0.22);
        s.m.scale.setScalar(0.55 + cyc * 0.55);
      }
    };
  }

  function buildAtom(params = {}) {
    const g = new THREE.Group();
    const pMat = glowMat('#ef4444', '#dc2626', 1.1);
    const nMat = clay('#38bdf8', 0.35);
    const eMat = glowMat('#fde047', '#facc15', 2.0);

    // Nucleus cluster
    const nuc = new THREE.Group();
    nuc.position.y = 1.65;
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399;
      const y = ((i / 11) * 2 - 1) * 0.16;
      const r = Math.sqrt(Math.max(0, 1 - y * y * 10)) * 0.16;
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), i % 2 === 0 ? pMat : nMat);
      sp.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      nuc.add(sp);
    }
    g.add(nuc);

    // Orbital rings + electrons
    const orbits = [];
    for (let i = 0; i < 3; i++) {
      const og = new THREE.Group();
      og.position.y = 1.65;
      og.rotation.set(i * 0.95, i * 1.1, 0.35);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.016, 10, 48),
        glowMat('#38bdf8', '#0284c7', 0.85)
      );
      ring.rotation.x = Math.PI / 2;
      og.add(ring);
      const el = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 12), eMat);
      og.add(el);
      g.add(og);
      orbits.push({ og, el, spd: 2.8 + i * 0.7, phase: i * 2.1 });
    }

    const lbl = makeLabelSprite(params.label || 'Struktur Atom 3D');
    lbl.position.set(0, 2.95, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      nuc.rotation.y = t * 0.8;
      nuc.rotation.x = t * 0.5;
      for (const o of orbits) {
        const a = t * o.spd + o.phase;
        o.el.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
        o.og.rotation.z += 0.002;
      }
    };
  }

  function buildChemistryReaction(params = {}) {
    const g = new THREE.Group();
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.32,
      roughness: 0.08,
      clearcoat: 1.0,
    });
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 1.5, 32, 1, true), glassMat);
    flask.position.y = 0.85;
    g.add(flask);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.45, 0.45, 28, 1, true), glassMat);
    neck.position.y = 1.82;
    g.add(neck);

    const liquidMat = new THREE.MeshPhysicalMaterial({
      color: params.color || '#22d3ee',
      emissive: params.emissive || '#0891b2',
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.78,
      roughness: 0.15,
    });
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.81, 0.9, 28), liquidMat);
    liquid.position.y = 0.55;
    g.add(liquid);

    const bubbles = [];
    for (let i = 0; i < 20; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.04 + (i % 3) * 0.015, 10, 8), glowMat('#e0f2fe', '#38bdf8', 0.9));
      g.add(b);
      bubbles.push({ m: b, ang: i * 1.9, r: 0.1 + (i % 5) * 0.09, phase: i * 0.35 });
    }

    const lbl = makeLabelSprite(params.label || 'Reaksi Kimia & Molekul');
    lbl.position.set(0, 2.55, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      const hueShift = (Math.sin(t * 1.4) + 1) * 0.5;
      liquidMat.color.setHSL(0.52 + hueShift * 0.22, 0.85, 0.52);
      for (const b of bubbles) {
        const cyc = (t * 1.2 + b.phase) % 1.4;
        b.m.position.set(Math.cos(b.ang + t) * b.r, 0.25 + cyc * 1.15, Math.sin(b.ang + t) * b.r);
        b.m.scale.setScalar(0.5 + cyc * 0.6);
      }
    };
  }

  function buildBiologyHeart(params = {}) {
    const g = new THREE.Group();
    const heartMat = clay('#e11d48', 0.42);
    const veinMat = clay('#2563eb', 0.45);
    const arteryMat = clay('#dc2626', 0.42);

    const core = new THREE.Group();
    core.position.y = 1.55;
    const leftV = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 18), heartMat);
    leftV.scale.set(0.88, 1.25, 0.85);
    leftV.position.set(0.16, -0.05, 0);
    leftV.rotation.z = 0.22;
    core.add(leftV);

    const rightV = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 18), heartMat);
    rightV.scale.set(0.85, 1.15, 0.82);
    rightV.position.set(-0.22, 0.02, 0.05);
    core.add(rightV);

    const aorta = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 14, 24, Math.PI * 1.1), arteryMat);
    aorta.position.set(0.05, 0.52, 0);
    core.add(aorta);

    const vena = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.65, 16), veinMat);
    vena.position.set(-0.28, 0.52, -0.08);
    core.add(vena);

    g.add(core);
    const lbl = makeLabelSprite(params.label || 'Anatomi Jantung & Sirkulasi');
    lbl.position.set(0, 2.75, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      const beat = Math.pow(Math.max(0, Math.sin(t * 4.5)), 6) * 0.14;
      core.scale.setScalar(1 + beat);
      core.rotation.y = Math.sin(t * 0.7) * 0.35;
    };
  }

  function buildBiologyDNA(params = {}) {
    const g = new THREE.Group();
    const helix = new THREE.Group();
    helix.position.y = 0.45;
    const mA = glowMat('#38bdf8', '#0284c7', 0.8);
    const mB = glowMat('#f43f5e', '#e11d48', 0.8);
    const mRung = clay('#fde047', 0.35);

    for (let i = 0; i < 16; i++) {
      const y = i * 0.16;
      const a = i * 0.48;
      const x1 = Math.cos(a) * 0.48, z1 = Math.sin(a) * 0.48;
      const x2 = -x1, z2 = -z1;

      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), mA);
      s1.position.set(x1, y, z1);
      helix.add(s1);

      const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), mB);
      s2.position.set(x2, y, z2);
      helix.add(s2);

      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.96, 10), mRung);
      rung.position.set(0, y, 0);
      rung.rotation.z = Math.PI / 2;
      rung.rotation.y = -a;
      helix.add(rung);
    }
    g.add(helix);
    const lbl = makeLabelSprite(params.label || 'Struktur Heliks Ganda DNA');
    lbl.position.set(0, 3.25, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      helix.rotation.y = t * 1.1;
    };
  }

  function buildTechGears(params = {}) {
    const g = new THREE.Group();
    const mSteel = metalMat('#94a3b8', 0.25, 0.88);
    const mGold = metalMat('#f59e0b', 0.22, 0.90);
    const mGlow = glowMat('#38bdf8', '#0284c7', 1.1);

    function makeGear(r, teeth, mat) {
      const gg = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.16, 28), mat);
      rim.rotation.x = Math.PI / 2;
      gg.add(rim);
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.16), mat);
        tooth.position.set(Math.cos(a) * (r + 0.06), Math.sin(a) * (r + 0.06), 0);
        tooth.rotation.z = a + Math.PI / 2;
        gg.add(tooth);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 0.24, 16), mGlow);
      hub.rotation.x = Math.PI / 2;
      gg.add(hub);
      return gg;
    }

    const g1 = makeGear(0.62, 12, mSteel);
    g1.position.set(-0.48, 1.55, 0);
    g.add(g1);

    const g2 = makeGear(0.42, 8, mGold);
    g2.position.set(0.62, 1.85, 0);
    g.add(g2);

    const lbl = makeLabelSprite(params.label || 'Mekanisme Roda Gigi & Mesin');
    lbl.position.set(0, 2.85, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      g1.rotation.z = t * 1.4;
      g2.rotation.z = -t * 2.1 + 0.25;
    };
  }

  function buildPhysicsWave(params = {}) {
    const g = new THREE.Group();
    const nodes = [];
    const nMat = glowMat('#38bdf8', '#0284c7', 1.4);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), nMat);
      m.position.set((i - 11.5) * 0.14, 1.45, 0);
      g.add(m);
      nodes.push(m);
    }
    const lbl = makeLabelSprite(params.label || 'Gelombang & Energi Fisika');
    lbl.position.set(0, 2.55, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].position.y = 1.45 + Math.sin(t * 4.2 - i * 0.45) * 0.48;
      }
    };
  }

  function buildSolarSystem(params = {}) {
    const g = new THREE.Group();
    const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 22), glowMat('#fde047', '#f59e0b', 2.4));
    sunMesh.position.y = 1.65;
    g.add(sunMesh);

    const planets = [
      { r: 0.72, sz: 0.08, col: '#94a3b8', spd: 2.2 },
      { r: 1.05, sz: 0.12, col: '#38bdf8', spd: 1.45 },
      { r: 1.38, sz: 0.10, col: '#ef4444', spd: 1.05 },
      { r: 1.72, sz: 0.18, col: '#fbbf24', spd: 0.65 },
    ];
    const pMeshes = planets.map((p, i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.01, 8, 48), clay('#475569', 0.6));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.65;
      g.add(ring);
      const pm = new THREE.Mesh(new THREE.SphereGeometry(p.sz, 18, 14), clay(p.col, 0.45));
      g.add(pm);
      return { m: pm, ...p, phase: i * 1.6 };
    });

    const lbl = makeLabelSprite(params.label || 'Sistem Tata Surya 3D');
    lbl.position.set(0, 2.85, 0);
    g.add(lbl);
    group.add(g);

    updater = (t) => {
      sunMesh.rotation.y = t * 0.4;
      for (const p of pMeshes) {
        const a = t * p.spd + p.phase;
        p.m.position.set(Math.cos(a) * p.r, 1.65, Math.sin(a) * p.r);
        p.m.rotation.y = t * 1.5;
      }
    };
  }

  function buildChart3D(params = {}) {
    const g = new THREE.Group();
    const items = Array.isArray(params.items) && params.items.length
      ? params.items.slice(0, 4)
      : [{ label: 'A', value: 80 }, { label: 'B', value: 55 }, { label: 'C', value: 95 }];
    const maxV = Math.max(1, ...items.map(it => Number(it.value || 1)));
    const cols = ['#38bdf8', '#fbbf24', '#34d399', '#f472b6'];

    const base = new THREE.Mesh(new THREE.BoxGeometry(items.length * 0.72 + 0.4, 0.12, 0.8), metalMat('#1e293b', 0.4, 0.6));
    base.position.y = 0.06;
    g.add(base);

    const bars = items.map((it, idx) => {
      const targetH = 0.4 + (Number(it.value || 0) / maxV) * 1.85;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 1, 0.42),
        clay(cols[idx % cols.length], 0.32)
      );
      const x = (idx - (items.length - 1) / 2) * 0.68;
      bar.position.set(x, 0.12, 0);
      g.add(bar);
      const lbl = makeLabelSprite(`${it.label}: ${it.value}${it.unit || ''}`);
      lbl.scale.set(1.15, 0.28, 1);
      lbl.position.set(x, 0.35 + targetH, 0);
      g.add(lbl);
      return { bar, targetH };
    });

    group.add(g);
    updater = (t, lt = 0) => {
      const k = Math.min(1, lt / 0.85);
      const ease = 1 - Math.pow(1 - k, 3);
      for (const b of bars) {
        const h = Math.max(0.05, b.targetH * ease);
        b.bar.scale.y = h;
        b.bar.position.y = 0.12 + h * 0.5;
      }
    };
  }

  return {
    update(sc, activeIdx, t, lt, x0) {
      const vz = sc.viz_3d;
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
        else if (vz === 'chemistry_atom') buildAtom(p);
        else if (vz === 'chemistry_reaction') buildChemistryReaction(p);
        else if (vz === 'biology_heart') buildBiologyHeart(p);
        else if (vz === 'biology_dna') buildBiologyDNA(p);
        else if (vz === 'tech_gears' || vz === 'tech_circuit') buildTechGears(p);
        else if (vz === 'physics_wave') buildPhysicsWave(p);
        else if (vz === 'astronomy_solar') buildSolarSystem(p);
        else if (vz === 'chart_3d') buildChart3D(p);
      }
      group.visible = true;
      group.scale.setScalar(0.75);
      group.position.set(x0 + (sc.viz_x !== undefined ? Math.min(0.65, sc.viz_x) : 0.62), 0, sc.viz_z !== undefined ? sc.viz_z : -0.85);
      if (updater) updater(t, lt);
    },
  };
}

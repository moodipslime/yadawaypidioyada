import * as THREE from 'three';
import {
  clay,
  skinMat,
  fabricMat,
  hairMat,
  leatherMat,
  metalMat,
  glowMat,
  getIrisTex,
} from './textures.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function addMesh(parent, mesh, x = 0, y = 0, z = 0) {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Sculpted organic limb via LatheGeometry (radius profile from top=0 to bottom=-len)
function makeTaperedLimb(len, rTop, rMid, rBot, mat, seg = 20) {
  const pts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(rTop * 0.92, -len * 0.04),
    new THREE.Vector2(rTop, -len * 0.14),
    new THREE.Vector2(rMid, -len * 0.48),
    new THREE.Vector2(rBot * 1.06, -len * 0.82),
    new THREE.Vector2(rBot, -len * 0.95),
    new THREE.Vector2(0.001, -len),
  ];
  const geo = new THREE.LatheGeometry(pts, seg);
  return new THREE.Mesh(geo, mat);
}

// Sculpted anatomical shoe (outsole, midsole, upper, toe cap, tongue, laces)
function makeSculptedShoe(shoeCol, formal = false) {
  const g = new THREE.Group();
  const mUpper = leatherMat(shoeCol);
  const mSole = clay(formal ? '#1e293b' : '#f1f5f9', 0.65);
  const mTrim = clay(formal ? '#0f172a' : '#cbd5e1', 0.55);

  // Outsole + midsole
  const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.115, 8, 16), mSole);
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1.06, 1.0, 0.36);
  addMesh(g, sole, 0, -0.022, 0.042);

  // Sculpted upper vamp + heel counter
  const vamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.051, 0.095, 10, 18), mUpper);
  vamp.rotation.x = Math.PI / 2;
  vamp.scale.set(0.98, 1.0, 0.72);
  addMesh(g, vamp, 0, 0.004, 0.042);

  // Ankle collar / tongue
  const tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.049, 0.055, 16), mUpper);
  tongue.rotation.x = -0.18;
  addMesh(g, tongue, 0, 0.032, 0.008);

  if (!formal) {
    // Sneaker toe cap & laces
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), mSole);
    cap.rotation.x = Math.PI * 0.48;
    cap.scale.set(0.96, 0.68, 0.85);
    addMesh(g, cap, 0, 0.0, 0.098);
    for (let i = 0; i < 3; i++) {
      const lace = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.046, 8), mTrim);
      lace.rotation.z = Math.PI / 2;
      addMesh(g, lace, 0, 0.036 - i * 0.006, 0.048 + i * 0.02);
    }
  }
  return g;
}

// Sculpted hair lock via TubeGeometry
function makeHairLock(points, rStart, rEnd, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 14, rStart, 10, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 11) / 14;
    const sc = 1 - t * (1 - rEnd / rStart);
    const pt = curve.getPointAt(clamp(t));
    pos.setXYZ(
      i,
      pt.x + (pos.getX(i) - pt.x) * sc,
      pt.y + (pos.getY(i) - pt.y) * sc,
      pt.z + (pos.getZ(i) - pt.z) * sc
    );
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

export function buildCharacter(o = {}, idxSeed = 0, contactTex = null) {
  const skin = o.skin || ['#f9d2b8', '#f0bf9c', '#e2a982', '#c98b63'][idxSeed % 4];
  const hairCol = o.hair || (o.age === 'elder' ? '#cbd5e1' : ['#2a1d17', '#1a1a22', '#4f3324', '#6b4228'][idxSeed % 4]);
  const shirtCol = o.shirt || ['#2563eb', '#e11d48', '#0d9488', '#7c3aed', '#ea580c'][idxSeed % 5];
  const pantsCol = o.pants || ['#1e293b', '#334155', '#1e3a5f', '#3f3f46'][idxSeed % 4];
  const isGirl = o.gender === 'female';
  const age = o.age || 'teen'; // kid | teen | adult | elder
  const role = (o.role || o.outfit || 'casual').toLowerCase();
  const bld = (o.build || 'normal').toLowerCase();
  const isFormal = role === 'formal' || role === 'formal_suit' || role === 'teacher';
  const shoeCol = o.shoe || (isFormal ? '#1e293b' : '#f8fafc');

  const hairPool = isGirl
    ? ['bob', 'ponytail', 'wavy', 'twin_buns', 'bun']
    : ['short_parted', 'spiky', 'slick_back', 'wavy'];
  const hairStyle = o.hair_style || hairPool[idxSeed % hairPool.length];

  const mSkin = skinMat(skin);
  const mLip = skinMat(new THREE.Color(skin).lerp(new THREE.Color('#c85a62'), 0.42).getStyle());
  const mShirt = fabricMat(
    role === 'doctor' || role === 'scientist' ? '#f8fafc' : shirtCol,
    0.78
  );
  const mInnerShirt = fabricMat(shirtCol, 0.76);
  const mPants = fabricMat(pantsCol, 0.84);
  const mHair = hairMat(hairCol);
  const mBelt = leatherMat('#1e293b');
  const mGold = metalMat('#f59e0b', 0.22, 0.92);
  const mChrome = metalMat('#e2e8f0', 0.18, 0.95);

  const root = new THREE.Group();

  // Age & Build proportions
  const ageScale = age === 'kid' ? 0.82 : (age === 'teen' ? 0.98 : (age === 'elder' ? 1.04 : 1.08));
  const widthMul = (bld === 'fat' || bld === 'gendut') ? 1.24 : (bld === 'chubby' ? 1.13 : (bld === 'slim' || bld === 'kurus' ? 0.88 : (bld === 'athletic' ? 1.08 : 1.0)));
  const legLen = age === 'kid' ? 0.56 : (age === 'teen' ? 0.74 : 0.82);
  const torsoH = age === 'kid' ? 0.44 : (age === 'teen' ? 0.54 : 0.60);
  const hipY = legLen + 0.055; // exact ankle+sole height keeps feet at y=0!

  // Pelvis / Hip Root (drives entire upper body + legs)
  const pelvis = new THREE.Group();
  pelvis.position.y = hipY;
  root.add(pelvis);

  // Sculpted Pelvis & Trousers top
  const hipR = (isGirl ? 0.145 : 0.138) * widthMul;
  const pelvisMesh = new THREE.Mesh(
    new THREE.SphereGeometry(hipR, 24, 18),
    mPants
  );
  pelvisMesh.scale.set(1.12, 0.78, 0.82);
  addMesh(pelvis, pelvisMesh, 0, 0.02, 0);

  // Sculpted Torso (Spine -> Chest -> Shoulders)
  const spine = new THREE.Group();
  spine.position.y = 0.04;
  pelvis.add(spine);

  const waistR = (isGirl ? 0.115 : 0.128) * widthMul;
  const chestR = (isGirl ? 0.145 : 0.168) * widthMul;
  const torsoPts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(hipR * 0.92, 0.02),
    new THREE.Vector2(waistR, torsoH * 0.28),
    new THREE.Vector2(chestR * 0.96, torsoH * 0.68),
    new THREE.Vector2(chestR, torsoH * 0.85),
    new THREE.Vector2(chestR * 0.68, torsoH * 0.97),
    new THREE.Vector2(0.068, torsoH),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 28);
  const torsoMesh = new THREE.Mesh(torsoGeo, mShirt);
  torsoMesh.scale.set(1.08, 1.0, 0.68);
  addMesh(spine, torsoMesh, 0, 0, 0);

  // Tailored Collar, Placket, Buttons & Role Details
  const collarMat = fabricMat('#ffffff', 0.68);
  for (const s of [-1, 1]) {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.12, 0.022), isFormal || role === 'doctor' || role === 'scientist' ? mShirt : collarMat);
    lapel.rotation.set(0.18, s * 0.16, s * -0.28);
    addMesh(spine, lapel, s * 0.045, torsoH - 0.06, chestR * 0.56);
  }
  // Buttons down front
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 12), mChrome);
    btn.rotation.x = Math.PI / 2;
    addMesh(spine, btn, 0, torsoH * (0.72 - i * 0.16), chestR * 0.67);
  }

  // Belt & Buckle (except robe/labcoat)
  if (role !== 'robe') {
    const belt = new THREE.Mesh(new THREE.TorusGeometry(waistR * 1.03, 0.016, 10, 28), mBelt);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.08, 0.72, 1);
    addMesh(spine, belt, 0, torsoH * 0.16, 0);
    addMesh(spine, new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.036, 0.022), mGold), 0, torsoH * 0.16, waistR * 0.74);
  }

  // Role-specific outfits
  const coatHem = new THREE.Group();
  spine.add(coatHem);
  if (role === 'doctor' || role === 'scientist') {
    // Inner colored shirt V + white lab coat skirt + stethoscope/badge
    const vShirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.03), mInnerShirt);
    addMesh(spine, vShirt, 0, torsoH * 0.70, chestR * 0.61);
    const coat = new THREE.Mesh(new THREE.CylinderGeometry(hipR * 1.06, hipR * 1.28, 0.36, 24, 1, true, Math.PI * 0.15, Math.PI * 1.7), mShirt);
    coat.rotation.y = Math.PI;
    coat.scale.set(1.08, 1, 0.74);
    addMesh(coatHem, coat, 0, -0.06, 0);
    if (role === 'doctor') {
      const steth = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.011, 10, 24, Math.PI * 1.35), mBelt);
      steth.rotation.set(Math.PI * 0.42, 0, -Math.PI * 0.18);
      addMesh(spine, steth, 0, torsoH - 0.04, 0.03);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 16), mChrome);
      disc.rotation.x = Math.PI / 2;
      addMesh(spine, disc, 0.05, torsoH * 0.62, chestR * 0.68);
    }
  } else if (isFormal || role === 'school' || role === 'student') {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.018), fabricMat(o.tie || '#dc2626', 0.48));
    addMesh(spine, tie, 0, torsoH * 0.66, chestR * 0.66);
    if (isGirl && (role === 'school' || role === 'student')) {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(hipR * 1.02, hipR * 1.42, 0.30, 28), mPants);
      skirt.scale.set(1.08, 1, 0.78);
      addMesh(coatHem, skirt, 0, -0.05, 0);
    }
  } else if (role === 'engineer' || role === 'worker') {
    const vestMat = fabricMat('#f97316', 0.72);
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(chestR * 1.04, waistR * 1.08, torsoH * 0.72, 24), vestMat);
    vest.scale.set(1.08, 1, 0.71);
    addMesh(spine, vest, 0, torsoH * 0.48, 0);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(chestR * 1.06, chestR * 1.06, 0.045, 24), glowMat('#fde047', '#facc15', 0.45));
    stripe.scale.set(1.08, 1, 0.72);
    addMesh(spine, stripe, 0, torsoH * 0.34, 0);
  } else if (role === 'hoodie') {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 12, 24), mShirt);
    hood.rotation.x = Math.PI / 2 + 0.28;
    addMesh(spine, hood, 0, torsoH - 0.02, -0.04);
  }

  // Sculpted Neck & Clavicle Bridge
  const neckY = torsoH;
  addMesh(spine, new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.072, 0.14, 20), mSkin), 0, neckY + 0.05, 0);

  // Sculpted Legs (Thigh -> Knee -> Calf -> Sculpted Shoe)
  const legs = [];
  const thighLen = legLen * 0.48;
  const shinLen = legLen * 0.46;
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * (isGirl ? 0.092 : 0.098) * widthMul, 0, 0);
    const thigh = makeTaperedLimb(thighLen, 0.076 * widthMul, 0.068 * widthMul, 0.054, mPants, 20);
    addMesh(hip, thigh, 0, 0, 0);

    const knee = new THREE.Group();
    knee.position.set(0, -thighLen + 0.015, 0);
    addMesh(knee, new THREE.Mesh(new THREE.SphereGeometry(0.050, 16, 12), mPants), 0, 0, 0);
    const shin = makeTaperedLimb(shinLen, 0.053, 0.057, 0.039, mPants, 20);
    addMesh(knee, shin, 0, 0, 0);

    const foot = new THREE.Group();
    foot.position.set(0, -shinLen, 0);
    foot.add(makeSculptedShoe(shoeCol, isFormal));
    knee.add(foot);
    hip.add(knee);
    pelvis.add(hip);
    legs.push({ hip, knee, foot });
  }

  // Sculpted Arms + 5-Finger Articulated Hands
  const arms = [];
  const upperArmLen = torsoH * 0.46;
  const foreArmLen = torsoH * 0.44;
  const shX = s => s * (chestR * 1.12 + 0.015);
  for (const s of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(shX(s), torsoH - 0.06, 0);
    addMesh(sh, new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 14), mShirt), 0, 0, 0);
    const uArm = makeTaperedLimb(upperArmLen, 0.053, 0.047, 0.041, role === 'sport' ? mSkin : mShirt, 18);
    addMesh(sh, uArm, 0, 0, 0);

    const el = new THREE.Group();
    el.position.set(0, -upperArmLen + 0.01, 0);
    const sleeveCuff = role === 'sport' ? mSkin : (role === 'doctor' || role === 'scientist' || isFormal ? mShirt : mSkin);
    addMesh(el, new THREE.Mesh(new THREE.SphereGeometry(0.039, 16, 12), sleeveCuff), 0, 0, 0);
    const fArm = makeTaperedLimb(foreArmLen, 0.041, 0.037, 0.029, sleeveCuff, 18);
    addMesh(el, fArm, 0, 0, 0);

    const hand = new THREE.Group();
    hand.position.set(0, -foreArmLen, 0);
    hand.scale.setScalar(0.66);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.072, 18, 14), mSkin);
    palm.scale.set(0.52, 0.96, 1.02);
    addMesh(hand, palm, 0, -0.02, 0);

    const fingers = [];
    const thBase = new THREE.Group();
    thBase.position.set(s * -0.012, -0.015, 0.066);
    thBase.rotation.x = 0.45;
    addMesh(thBase, makeTaperedLimb(0.048, 0.016, 0.014, 0.012, mSkin, 10), 0, 0, 0);
    const thTip = new THREE.Group();
    thTip.position.set(0, -0.046, 0);
    addMesh(thTip, makeTaperedLimb(0.036, 0.013, 0.012, 0.009, mSkin, 10), 0, 0, 0);
    thBase.add(thTip);
    hand.add(thBase);
    fingers.push({ base: thBase, tip: thTip, isThumb: true, s });

    const fSpecs = [
      { z: 0.044, l1: 0.052, l2: 0.038, r: 0.014 },
      { z: 0.015, l1: 0.058, l2: 0.042, r: 0.015 },
      { z: -0.015, l1: 0.054, l2: 0.039, r: 0.014 },
      { z: -0.044, l1: 0.042, l2: 0.031, r: 0.012 },
    ];
    for (const fs of fSpecs) {
      const fBase = new THREE.Group();
      fBase.position.set(0, -0.068, fs.z);
      addMesh(fBase, makeTaperedLimb(fs.l1, fs.r, fs.r * 0.9, fs.r * 0.82, mSkin, 10), 0, 0, 0);
      const fTip = new THREE.Group();
      fTip.position.set(0, -fs.l1, 0);
      addMesh(fTip, makeTaperedLimb(fs.l2, fs.r * 0.82, fs.r * 0.72, fs.r * 0.58, mSkin, 10), 0, 0, 0);
      fBase.add(fTip);
      hand.add(fBase);
      fingers.push({ base: fBase, tip: fTip, isThumb: false, s });
    }
    el.add(hand);
    sh.add(el);
    spine.add(sh);
    arms.push({ sh, el, hand, fingers });
  }

  // Stylized-Realism Head & Expressive Face
  const hp = new THREE.Group();
  hp.position.set(0, neckY + 0.09, 0);
  const headScale = age === 'kid' ? 0.44 : (age === 'teen' ? 0.37 : 0.35);
  hp.scale.setScalar(headScale);
  spine.add(hp);

  const head = new THREE.Group();
  head.position.y = 0.32;
  hp.add(head);

  // Cranium + sculpted cheekbones + defined jawline + chin
  const cran = new THREE.Mesh(new THREE.SphereGeometry(0.48, 42, 32), mSkin);
  cran.scale.set(0.92, 1.06, 0.96);
  addMesh(head, cran, 0, 0.06, -0.01);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 24), mSkin);
  jaw.scale.set(isGirl ? 0.88 : 0.96, 0.84, 0.90);
  addMesh(head, jaw, 0, -0.22, 0.07);

  // Sculpted Chin
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 16), mSkin);
  chin.scale.set(1.05, 0.78, 0.92);
  addMesh(head, chin, 0, -0.39, 0.25);

  // Sculpted Ears (outer helix + inner concha)
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.092, 18, 14), mSkin);
    ear.scale.set(0.36, 1.08, 0.76);
    addMesh(head, ear, s * 0.44, -0.02, -0.02);
    const concha = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), mLip);
    concha.scale.set(0.3, 0.9, 0.6);
    addMesh(head, concha, s * 0.455, -0.02, 0.0);
  }

  // Sculpted Nose (bridge + tip + subtle nostrils)
  const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.11, 8, 12), mSkin);
  noseBridge.rotation.x = -0.28;
  addMesh(head, noseBridge, 0, -0.02, 0.445);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 18, 14), mSkin);
  noseTip.scale.set(1.05, 0.82, 1.02);
  addMesh(head, noseTip, 0, -0.095, 0.475);

  // Detailed Eyes (Sclera, Radial Iris, Pupil, Cornea Specular, Eyelids, Lashes, Brows)
  const eyeCol = o.eyeCol || ['#3b2314', '#1e3a5f', '#2f4f3e', '#4a2c1d'][idxSeed % 4];
  const irisMat = new THREE.MeshPhysicalMaterial({ map: getIrisTex(eyeCol), roughness: 0.22, clearcoat: 0.35 });
  const scleraMat = new THREE.MeshPhysicalMaterial({ color: '#fbfaf8', roughness: 0.18, clearcoat: 0.45 });
  const lashMat = clay('#171412', 0.45);

  const eyes = [], pupils = [], lids = [], brows = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(s * 0.155, 0.045, 0.385);
    eg.scale.setScalar(0.66);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.112, 24, 18), scleraMat);
    sclera.scale.set(1.02, 1.06, 0.58);
    eg.add(sclera);

    const pg = new THREE.Group();
    pg.position.set(0, 0, 0.052);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.072, 24, 18), irisMat);
    iris.scale.set(0.96, 1.04, 0.38);
    pg.add(iris);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), glowMat('#ffffff', '#ffffff', 1.6));
    glint.position.set(0.022, 0.028, 0.032);
    pg.add(glint);
    eg.add(pg);
    pupils.push(pg);

    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.119, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54), mSkin);
    lid.scale.set(1.04, 1.08, 0.64);
    lid.rotation.x = -1.35;
    eg.add(lid);
    lids.push(lid);

    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.012, 8, 20, Math.PI * 0.88), lashMat);
    lash.rotation.z = Math.PI * 0.06;
    lash.position.set(0, 0.02, 0.025);
    eg.add(lash);

    head.add(eg);
    eyes.push(eg);

    const br = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.105, 8, 12), mHair);
    br.rotation.z = Math.PI / 2 + s * -0.12;
    br.position.set(s * 0.155, 0.165, 0.42);
    head.add(br);
    brows.push(br);
  }

  // Sculpted Lips & Articulated Jaw/Mouth
  const upperLip = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 10, 22, Math.PI * 0.85), mLip);
  upperLip.rotation.z = Math.PI * 0.075;
  upperLip.scale.set(1.15, 0.65, 0.8);
  addMesh(head, upperLip, 0, -0.22, 0.405);

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.014, 10, 24, Math.PI), mLip);
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.215, 0.415);
  head.add(smile);

  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 14), clay('#5a141c', 0.45));
  mouth.scale.set(1.16, 0.92, 0.45);
  mouth.position.set(0, -0.235, 0.40);
  head.add(mouth);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.028, 0.036), clay('#ffffff', 0.18));
  teeth.position.set(0, 0.036, 0.022);
  mouth.add(teeth);
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), clay('#f47284', 0.38));
  tongue.scale.set(1.15, 0.55, 0.4);
  tongue.position.set(0, -0.04, 0.018);
  mouth.add(tongue);

  // Glasses & Beard
  const glasses = new THREE.Group();
  const frameMat = metalMat('#1e293b', 0.25, 0.8);
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.014, 8, 24), frameMat);
    rim.position.set(s * 0.165, 0.045, 0.465);
    glasses.add(rim);
  }
  addMesh(glasses, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.018), frameMat), 0, 0.055, 0.465);
  glasses.visible = !!o.glasses || age === 'elder';
  head.add(glasses);

  const beard = new THREE.Group();
  const beardMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 16), mHair);
  beardMesh.scale.set(1.12, 0.65, 0.72);
  addMesh(beard, beardMesh, 0, -0.32, 0.22);
  beard.visible = !!o.beard;
  head.add(beard);

  // Sculpted Multi-Layered Hair (TubeGeometry locks + volume)
  const hairGrp = new THREE.Group();
  head.add(hairGrp);
  const hairTail = new THREE.Group();
  hairGrp.add(hairTail);

  if (hairStyle !== 'bald') {
    const capMain = new THREE.Mesh(new THREE.SphereGeometry(0.495, 40, 26, 0, Math.PI * 2, 0, Math.PI * 0.54), mHair);
    capMain.scale.set(0.95, 1.07, 0.99);
    capMain.rotation.x = -0.42;
    capMain.position.set(0, 0.06, -0.01);
    capMain.castShadow = true;
    hairGrp.add(capMain);

    if (hairStyle === 'bob' || hairStyle === 'wavy') {
      for (const s of [-1, 1]) {
        hairGrp.add(makeHairLock([[s * 0.36, 0.30, 0.12], [s * 0.45, 0.05, 0.06], [s * 0.42, -0.25, -0.04]], 0.11, 0.05, mHair));
        hairGrp.add(makeHairLock([[s * 0.28, 0.38, 0.25], [s * 0.40, 0.12, 0.22], [s * 0.38, -0.18, 0.10]], 0.08, 0.03, mHair));
      }
      hairGrp.add(makeHairLock([[-0.22, 0.44, 0.22], [0.0, 0.42, 0.36], [0.24, 0.36, 0.28]], 0.085, 0.04, mHair));
    } else if (hairStyle === 'ponytail' || hairStyle === 'bun') {
      hairGrp.add(makeHairLock([[-0.22, 0.44, 0.22], [0.0, 0.42, 0.36], [0.24, 0.36, 0.28]], 0.08, 0.04, mHair));
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 8, 20), clay('#f43f5e', 0.45));
      addMesh(hairGrp, tie, 0, 0.18, -0.49);
      if (hairStyle === 'ponytail') {
        hairTail.position.set(0, 0.18, -0.50);
        hairTail.add(makeHairLock([[0, 0, 0], [0, -0.18, -0.18], [0, -0.48, -0.12]], 0.11, 0.035, mHair));
      } else {
        addMesh(hairTail, new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), mHair), 0, 0.24, -0.54);
      }
    } else if (hairStyle === 'twin_buns') {
      for (const s of [-1, 1]) {
        addMesh(hairTail, new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), mHair), s * 0.40, 0.38, -0.12);
      }
    } else if (hairStyle === 'spiky') {
      for (let i = -2; i <= 2; i++) {
        hairGrp.add(makeHairLock([[i * 0.10, 0.44, 0.12], [i * 0.14, 0.62 - Math.abs(i) * 0.04, 0.24], [i * 0.16, 0.68 - Math.abs(i) * 0.05, 0.34]], 0.07, 0.015, mHair));
      }
    } else if (hairStyle === 'slick_back') {
      for (let i = -2; i <= 2; i++) {
        hairGrp.add(makeHairLock([[i * 0.09, 0.42, 0.28], [i * 0.11, 0.52, 0.02], [i * 0.10, 0.34, -0.32]], 0.075, 0.04, mHair));
      }
    } else {
      // short_parted sculpted fringe
      hairGrp.add(makeHairLock([[-0.18, 0.46, 0.24], [0.05, 0.44, 0.36], [0.28, 0.35, 0.26]], 0.085, 0.035, mHair));
      hairGrp.add(makeHairLock([[-0.26, 0.40, 0.22], [-0.36, 0.24, 0.22]], 0.065, 0.025, mHair));
    }
  }

  // Hats / Headwear
  const hats = {};
  const kopiah = new THREE.Group();
  addMesh(kopiah, new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.40, 0.30, 32), fabricMat('#1e293b', 0.85)), 0, 0.52, -0.04);
  addMesh(kopiah, new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 32), mGold), 0, 0.40, -0.04);
  kopiah.rotation.x = -0.10;
  kopiah.visible = false;
  head.add(kopiah);
  hats.kopiah = kopiah;

  const hijab = new THREE.Group();
  const hCol = o.hijab_color || '#f9a8d4';
  const mHijab = fabricMat(hCol, 0.76);
  mHijab.side = THREE.DoubleSide;
  const hShell = new THREE.Mesh(new THREE.SphereGeometry(0.525, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), mHijab);
  hShell.rotation.x = -0.35;
  hShell.position.set(0, 0.04, -0.01);
  hijab.add(hShell);
  for (const s of [-1, 1]) {
    const sideDrape = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 14), mHijab);
    sideDrape.scale.set(0.65, 1.35, 0.9);
    addMesh(hijab, sideDrape, s * 0.40, -0.12, -0.04);
  }
  addMesh(hijab, new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.48, 0.42, 24), mHijab), 0, -0.38, -0.06);
  hijab.visible = false;
  head.add(hijab);
  hats.hijab = hijab;

  const capHat = new THREE.Group();
  const mCap = fabricMat(role === 'engineer' || role === 'worker' ? '#eab308' : '#ef4444', 0.55);
  capHat.add(new THREE.Mesh(new THREE.SphereGeometry(0.51, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), mCap));
  addMesh(capHat, new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.05, 0.42), mCap), 0, 0.04, 0.44);
  capHat.position.set(0, 0.22, 0);
  capHat.rotation.x = -0.12;
  capHat.visible = false;
  head.add(capHat);
  hats.cap = capHat;

  const astro = new THREE.Group();
  astro.add(new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 32, 24),
    new THREE.MeshPhysicalMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.40, roughness: 0.05, clearcoat: 1.0 })
  ));
  astro.visible = false;
  head.add(astro);
  hats.astronaut = astro;

  const crown = new THREE.Group();
  addMesh(crown, new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.20, 0.18, 8), mGold), 0, 0.60, 0);
  crown.visible = false;
  head.add(crown);
  hats.crown = crown;

  if (contactTex) {
    const cShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 1.35),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false })
    );
    cShadow.rotation.x = -Math.PI / 2;
    cShadow.position.y = 0.02;
    root.add(cShadow);
  }

  return {
    root,
    pelvis,
    body: spine,
    coatHem,
    hp,
    head,
    hairTail,
    armL: arms[0],
    armR: arms[1],
    legL: legs[0],
    legR: legs[1],
    eyes,
    pupils,
    lids,
    brows,
    smile,
    mouth,
    hairGrp,
    hats,
    glasses,
    beard,
    baseScale: ageScale,
    hipY,
    elderStoop: age === 'elder' ? 0.10 : 0.0,
    seed: idxSeed * 1.17,
  };
}

export function poseCharacter(k, P, t) {
  const wa = P.walkAmt || 0;
  const ph = P.walk || 0;
  const sway = Math.sin(t * 1.45 + k.seed) * 0.014 * (1 - wa * 0.6);

  k.root.position.set((P.x || 0) + sway * 0.5, P.y || 0, P.z || 0);
  k.root.rotation.set(P.rx || 0, P.ry || 0, P.rz || 0);
  k.root.scale.setScalar((P.s === undefined ? 1 : P.s) * k.baseScale);

  // Articulated legs + grounded foot pitch (prevents foot sliding & floor clipping)
  k.legR.hip.rotation.x = Math.sin(ph) * 0.68 * wa + (P.sit ? -1.12 : 0);
  k.legL.hip.rotation.x = -Math.sin(ph) * 0.68 * wa + (P.sit ? -1.12 : 0);
  k.legR.knee.rotation.x = Math.max(0, -Math.cos(ph)) * 0.72 * wa + (P.sit ? 1.12 : 0);
  k.legL.knee.rotation.x = Math.max(0, Math.cos(ph)) * 0.72 * wa + (P.sit ? 1.12 : 0);
  k.legR.foot.rotation.x = (P.footR || 0) - Math.sin(ph) * 0.28 * wa;
  k.legL.foot.rotation.x = (P.footL || 0) + Math.sin(ph) * 0.28 * wa;

  // Pelvis vertical bounce + hip counter-sway + squash & stretch
  const sq = P.sq || 0;
  const breath = Math.sin(t * 2.1 + k.seed) * 0.015;
  const walkBounce = Math.abs(Math.sin(ph)) * 0.048 * wa;
  k.pelvis.position.y = k.hipY + (P.bounce || 0) + walkBounce - sq * 0.16 - (P.sit ? 0.26 : 0);
  k.pelvis.rotation.y = Math.sin(ph) * 0.08 * wa;
  k.pelvis.rotation.z = Math.cos(ph) * 0.035 * wa;

  k.body.scale.set(1 + sq * 0.18 + breath, 1 - sq * 0.16 - breath * 0.35, 1 + sq * 0.18 + breath);
  k.body.rotation.set(
    (P.bow || 0) + k.elderStoop + breath * 0.4,
    (P.twist || 0) - Math.sin(ph) * 0.12 * wa + sway * 0.7,
    (P.lean || 0) + sway * 0.8
  );

  // Secondary motion on coat hem & hair tail
  if (k.coatHem) k.coatHem.rotation.x = Math.abs(Math.sin(ph)) * 0.09 * wa + Math.sin(t * 2.4 + k.seed) * 0.025;
  if (k.hairTail) {
    k.hairTail.rotation.x = 0.08 * wa + Math.sin(t * 3.1 + k.seed) * (0.04 + 0.09 * wa);
    k.hairTail.rotation.z = Math.cos(t * 2.5 + k.seed) * 0.06;
  }

  // Arms + 5 fingers
  const aR = P.aR || [0, 0.12];
  const aL = P.aL || [0, 0.12];
  const sw = Math.sin(ph) * 0.65 * wa;
  const microArm = Math.sin(t * 1.7 + k.seed) * 0.032;
  k.armR.sh.rotation.set(-aR[0] - sw + microArm, 0, aR[1] + microArm * 0.45);
  k.armL.sh.rotation.set(-aL[0] + sw - microArm, 0, -aL[1] - microArm * 0.45);
  k.armR.el.rotation.set(-(P.eR || 0.26) - microArm * 0.55, 0, 0);
  k.armL.el.rotation.set(-(P.eL || 0.26) + microArm * 0.55, 0, 0);
  k.armR.hand.rotation.set(P.wRx || 0, P.wRy || 0, P.wRz || 0);
  k.armL.hand.rotation.set(P.wLx || 0, P.wLy || 0, P.wLz || 0);

  const fR = P.fR || [0.18, 0.22, 0.25, 0.28, 0.30];
  const fL = P.fL || [0.18, 0.22, 0.25, 0.28, 0.30];
  for (let i = 0; i < 5; i++) {
    const fr = k.armR.fingers[i];
    const fl = k.armL.fingers[i];
    if (fr) {
      fr.base.rotation.z = -fr.s * (fR[i] || 0) * (fr.isThumb ? 0.85 : 1.05);
      fr.tip.rotation.z = -fr.s * (fR[i] || 0) * 0.92;
      if (P.spreadR && i > 0) fr.base.rotation.x = (i - 2.5) * P.spreadR;
      else if (!fr.isThumb) fr.base.rotation.x = 0;
    }
    if (fl) {
      fl.base.rotation.z = -fl.s * (fL[i] || 0) * (fl.isThumb ? 0.85 : 1.05);
      fl.tip.rotation.z = -fl.s * (fL[i] || 0) * 0.92;
      if (P.spreadL && i > 0) fl.base.rotation.x = (i - 2.5) * P.spreadL;
      else if (!fl.isThumb) fl.base.rotation.x = 0;
    }
  }

  // Head & Expressive Face
  k.hp.rotation.set((P.hx || 0) - k.elderStoop * 0.6, P.hy || 0, P.hz || 0);

  const expr = P.expr || 'happy';
  const blink = ((t * 0.9 + k.seed) % 3.2) < 0.13 ? 1.0 : 0.0;
  const lidClose = blink > 0.5
    ? 0.08
    : (expr === 'sleepy' || expr === 'sad' ? -0.38 : (expr === 'surprised' ? -1.55 : -1.28));
  for (const l of k.lids) l.rotation.x = lidClose;

  const lx = P.lookX !== undefined ? P.lookX : Math.sin(t * 1.25 + k.seed) * 0.016;
  const ly = P.lookY !== undefined ? P.lookY : (expr === 'sleepy' ? -0.014 : 0.0);
  for (const p of k.pupils) p.position.set(lx, ly, 0.052);

  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1;
    k.brows[i].position.y = expr === 'surprised' || expr === 'excited' ? 0.195 : (expr === 'sleepy' ? 0.14 : 0.165);
    k.brows[i].rotation.z = Math.PI / 2 + s * (
      expr === 'sad' || expr === 'sleepy' ? 0.22
        : (expr === 'angry' ? -0.26 : (expr === 'curious' && i === 1 ? -0.28 : -0.10))
    );
  }

  Object.values(k.hats).forEach(h => { h.visible = false; });
  k.hairGrp.visible = true;
  if (P.hat && k.hats[P.hat]) {
    k.hats[P.hat].visible = true;
    if (P.hat === 'hijab') k.hairGrp.visible = false;
  }

  const m = clamp(P.mouth || 0);
  k.mouth.visible = m > 0.08 || expr === 'surprised';
  k.smile.visible = !k.mouth.visible;
  if (expr === 'surprised' && m <= 0.08) k.mouth.scale.set(0.75, 1.08, 0.45);
  else k.mouth.scale.set(1.0 + 0.36 * m, 0.26 + 1.32 * m, 0.45);
}

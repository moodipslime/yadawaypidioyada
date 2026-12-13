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
  skinBumpTex,
} from './textures.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const gauss = (dx, dy, sx, sy) => Math.exp(-0.5 * ((dx * dx) / (sx * sx) + (dy * dy) / (sy * sy)));

function addMesh(parent, mesh, x = 0, y = 0, z = 0) {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// ---------- 1. Seamless Continuous Skinned Limb Builder ----------
// Builds a single continuous SkinnedMesh along -Y from y=0 to y=-(len1+len2)
// bound to 3 bones: b0 (root, y=0) -> b1 (mid joint, y=-len1) -> b2 (end joint, y=-len2).
function createSkinnedLimb(len1, len2, profileFn, mat, radialSeg = 22, heightSeg = 28) {
  const totalLen = len1 + len2;
  const geo = new THREE.CylinderGeometry(1, 1, totalLen, radialSeg, heightSeg, false);
  // Shift cylinder so top is at y=0 and bottom is at y=-totalLen
  geo.translate(0, -totalLen * 0.5, 0);

  const pos = geo.attributes.position;
  const skinIndices = [];
  const skinWeights = [];

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = clamp(-y / totalLen, 0, 1); // 0 at root, 1 at tip
    const { rx, rz, zOff } = profileFn(t);

    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 1e-5) {
      const nx = x / r;
      const nz = z / r;
      // Smooth spherical cap rounding at very top (t < 0.06) and bottom (t > 0.96)
      let capScale = 1.0;
      if (t < 0.06) capScale = Math.sin((t / 0.06) * Math.PI * 0.5) * 0.75 + 0.25;
      else if (t > 0.96) capScale = Math.cos(((t - 0.96) / 0.04) * Math.PI * 0.5) * 0.7 + 0.3;
      pos.setXYZ(i, nx * rx * capScale, y, nz * rz * capScale + (zOff || 0));
    } else {
      pos.setZ(i, zOff || 0);
    }

    // Smooth Hermite weight painting across mid joint (y = -len1) and end joint (y = -totalLen)
    const dist = -y;
    const blendZone = Math.min(len1, len2) * 0.28;
    const w1 = smoothstep(len1 - blendZone, len1 + blendZone, dist);
    const w2 = smoothstep(totalLen - blendZone * 0.6, totalLen + blendZone * 0.2, dist);
    const bw0 = clamp(1 - w1, 0, 1);
    const bw1 = clamp(w1 * (1 - w2), 0, 1);
    const bw2 = clamp(w1 * w2, 0, 1);
    const sum = bw0 + bw1 + bw2 || 1;

    skinIndices.push(0, 1, 2, 0);
    skinWeights.push(bw0 / sum, bw1 / sum, bw2 / sum, 0);
  }

  geo.computeVertexNormals();
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const b0 = new THREE.Bone();
  const b1 = new THREE.Bone();
  const b2 = new THREE.Bone();
  b0.position.set(0, 0, 0);
  b1.position.set(0, -len1, 0);
  b2.position.set(0, -len2, 0);
  b0.add(b1);
  b1.add(b2);

  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.add(b0);
  const skeleton = new THREE.Skeleton([b0, b1, b2]);
  mesh.bind(skeleton);

  return { mesh, skeleton, b0, b1, b2 };
}

// Build a skinned sleeve overlay bound to the arm's existing skeleton (zero seams, real cuff!)
function createSkinnedSleeve(skeleton, len1, len2, coverageT, rScale, mat) {
  const totalLen = (len1 + len2) * coverageT;
  const radialSeg = 22, heightSeg = 18;
  const geo = new THREE.CylinderGeometry(1, 1, totalLen, radialSeg, heightSeg, true);
  geo.translate(0, -totalLen * 0.5, 0);

  const pos = geo.attributes.position;
  const skinIndices = [];
  const skinWeights = [];
  const fullArmLen = len1 + len2;

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const localT = clamp(-y / totalLen, 0, 1);
    const armT = clamp(-y / fullArmLen, 0, 1);
    const baseR = lerp(0.056, 0.036, armT) * rScale;
    // Slight folded cuff flare at sleeve hem
    const cuff = localT > 0.88 ? 1.0 + Math.sin(((localT - 0.88) / 0.12) * Math.PI) * 0.08 : 1.0;
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z) || 1;
    let topTuck = localT < 0.08 ? lerp(0.88, 1.0, localT / 0.08) : 1.0;
    pos.setXYZ(i, (x / r) * baseR * cuff * topTuck, y, (z / r) * baseR * 0.94 * cuff * topTuck);

    const dist = -y;
    const blendZone = Math.min(len1, len2) * 0.28;
    const w1 = smoothstep(len1 - blendZone, len1 + blendZone, dist);
    skinIndices.push(0, 1, 2, 0);
    skinWeights.push(1 - w1, w1, 0, 0);
  }
  geo.computeVertexNormals();
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const m = new THREE.SkinnedMesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false;
  m.bind(skeleton, new THREE.Matrix4());
  return m;
}

// ---------- 2. Sculpted Stylized-Realism Head with Morph Targets ----------
// Morph target indices:
// 0: viseme_aa (jaw open), 1: viseme_oh (round O), 2: viseme_ee (wide E),
// 3: viseme_mm (pressed M), 4: smile, 5: sad, 6: surprised, 7: angry
function createSculptedHeadMesh(skinHex, isGirl, age) {
  const geo = new THREE.SphereGeometry(0.46, 64, 48);
  const pos = geo.attributes.position;
  const count = pos.count;

  const baseSkin = new THREE.Color(skinHex);
  const blushCol = baseSkin.clone().lerp(new THREE.Color('#e87a84'), isGirl ? 0.24 : 0.14);
  const lipCol = baseSkin.clone().lerp(new THREE.Color(isGirl ? '#c6535e' : '#b26461'), isGirl ? 0.52 : 0.32);
  const shadowTint = baseSkin.clone().lerp(new THREE.Color('#b87a5e'), 0.16);
  const colors = new Float32Array(count * 3);

  const basePos = new Float32Array(count * 3);
  const mAA = new Float32Array(count * 3);
  const mOH = new Float32Array(count * 3);
  const mEE = new Float32Array(count * 3);
  const mMM = new Float32Array(count * 3);
  const mSmile = new Float32Array(count * 3);
  const mSad = new Float32Array(count * 3);
  const mSurp = new Float32Array(count * 3);
  const mAngry = new Float32Array(count * 3);

  const jawWidth = isGirl ? 0.84 : (age === 'kid' ? 0.92 : 0.91);
  const cheekFull = age === 'kid' ? 0.042 : (isGirl ? 0.030 : 0.022);

  for (let i = 0; i < count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.46;
    const ny = y / 0.46;
    const nz = z / 0.46;

    // 1. Cranium & Jaw Silhouette (Stylized Pixar/DreamWorks human proportions)
    x *= 0.89;
    y *= 1.07;
    z *= 0.95;

    // Taper lower face into appealing jawline & chin
    if (ny < 0.05) {
      const tLow = clamp((0.05 - ny) / 1.05, 0, 1);
      const taper = lerp(1.0, jawWidth * 0.62, Math.pow(tLow, 1.35));
      x *= taper;
      // Bring chin slightly forward when nz > 0, flatten neck base at bottom back
      if (nz > -0.1) z += Math.pow(tLow, 1.5) * 0.05 * clamp(nz + 0.2, 0, 1);
      else z *= lerp(1.0, 0.80, tLow);
    }
    // Slight temple indent
    const temple = gauss(Math.abs(nx) - 0.85, ny - 0.16, 0.25, 0.22) * clamp(nz + 0.3, 0, 1);
    x *= 1.0 - temple * 0.045;

    let col = baseSkin.clone();

    // Front facial sculpting (nz > 0)
    if (nz > 0.05) {
      const frontMask = smoothstep(0.05, 0.35, nz);

      // Orbital eye sockets (recessed cavities at x = ±0.145, y = +0.055)
      const eyeL = gauss(x + 0.145, y - 0.055, 0.082, 0.062);
      const eyeR = gauss(x - 0.145, y - 0.055, 0.082, 0.062);
      const socket = (eyeL + eyeR) * frontMask;
      z -= socket * 0.058;
      col.lerp(shadowTint, socket * 0.45);

      // Brow ridge volume above sockets
      const brow = (gauss(x + 0.145, y - 0.145, 0.10, 0.032) + gauss(x - 0.145, y - 0.145, 0.10, 0.032)) * frontMask;
      z += brow * (isGirl ? 0.014 : 0.024);

      // Zygomatic cheekbones & warm cheek blush
      const cheek = (gauss(x + 0.21, y + 0.05, 0.11, 0.085) + gauss(x - 0.21, y + 0.05, 0.11, 0.085)) * frontMask;
      z += cheek * cheekFull;
      x += Math.sign(x) * cheek * (cheekFull * 0.45);
      col.lerp(blushCol, cheek * 0.75);

      // Seamless Sculpted 3D Nose (bridge + tip + nostrils)
      const noseBridge = gauss(x, y - 0.01, 0.032, 0.085) * frontMask;
      const noseTip = gauss(x, y + 0.068, 0.040, 0.036) * frontMask;
      const nostrils = (gauss(x + 0.040, y + 0.082, 0.022, 0.018) + gauss(x - 0.040, y + 0.082, 0.022, 0.018)) * frontMask;
      z += noseBridge * 0.042 + noseTip * 0.082 + nostrils * 0.026;
      y += noseTip * 0.008; // cute slight upturn
      col.lerp(blushCol, noseTip * 0.38);

      // Sculpted Upper & Lower Lips + Lip Parting Seam (centered at y = -0.205)
      const mouthXMask = Math.exp(-Math.pow(Math.abs(x) / 0.105, 2.4));
      const cupidDip = 1.0 - 0.22 * Math.exp(-Math.pow(Math.abs(x) / 0.022, 2));
      const uLip = Math.exp(-Math.pow((y + 0.186) / 0.019, 2)) * mouthXMask * cupidDip * frontMask;
      const lLip = Math.exp(-Math.pow((y + 0.224) / 0.022, 2)) * Math.exp(-Math.pow(Math.abs(x) / 0.095, 2.2)) * frontMask;
      const lipSeam = Math.exp(-Math.pow((y + 0.204) / 0.009, 2)) * mouthXMask * frontMask;

      // Chin prominence + mentolabial fold
      const chinCrease = gauss(x, y + 0.275, 0.08, 0.022) * frontMask;
      const chinBall = gauss(x, y + 0.36, 0.095, 0.055) * frontMask;
      z += uLip * 0.026 + lLip * 0.025 - lipSeam * 0.032 + chinBall * 0.028 - chinCrease * 0.012;

      const lipTintWeight = clamp((uLip * 1.15 + lLip * 1.15) * (1 - lipSeam * 0.35), 0, 1);
      col.lerp(lipCol, lipTintWeight);
      if (age === 'elder') {
        const naso = (gauss(Math.abs(x) - 0.11, y + 0.14, 0.016, 0.065)) * frontMask;
        z -= naso * 0.008;
      }
    }

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;

    basePos[i * 3] = x;
    basePos[i * 3 + 1] = y;
    basePos[i * 3 + 2] = z;

    // Default all morph targets to base position
    mAA[i * 3] = mOH[i * 3] = mEE[i * 3] = mMM[i * 3] = mSmile[i * 3] = mSad[i * 3] = mSurp[i * 3] = mAngry[i * 3] = x;
    mAA[i * 3 + 1] = mOH[i * 3 + 1] = mEE[i * 3 + 1] = mMM[i * 3 + 1] = mSmile[i * 3 + 1] = mSad[i * 3 + 1] = mSurp[i * 3 + 1] = mAngry[i * 3 + 1] = y;
    mAA[i * 3 + 2] = mOH[i * 3 + 2] = mEE[i * 3 + 2] = mMM[i * 3 + 2] = mSmile[i * 3 + 2] = mSad[i * 3 + 2] = mSurp[i * 3 + 2] = mAngry[i * 3 + 2] = z;

    if (z > 0.05) {
      const fMask = smoothstep(0.05, 0.28, z);
      const mHoriz = Math.exp(-Math.pow(Math.abs(x) / 0.115, 2.2));
      // Lower lip & jaw influence (strictly below lip seam y = -0.204)
      const lowMask = (1.0 - smoothstep(-0.212, -0.198, y)) * fMask;
      const upLipMask = smoothstep(-0.208, -0.195, y) * (1.0 - smoothstep(-0.165, -0.145, y)) * mHoriz * fMask;
      const jawDropMask = lowMask * Math.exp(-Math.pow(x / 0.22, 2));
      const lowLipOpen = lowMask * mHoriz * Math.exp(-Math.pow((y + 0.24) / 0.09, 2));

      // 0: viseme_aa (open mouth + jaw drop, clean lip parting revealing inner teeth)
      mAA[i * 3 + 1] = y - (lowLipOpen * 0.068 + jawDropMask * 0.032) + upLipMask * 0.016;
      mAA[i * 3 + 2] = z - jawDropMask * 0.014;

      // 1: viseme_oh (rounded O pucker)
      const puckerMask = Math.exp(-Math.pow((y + 0.205) / 0.055, 2)) * mHoriz * fMask;
      mOH[i * 3] = x * (1.0 - puckerMask * 0.34);
      mOH[i * 3 + 1] = y - (lowLipOpen * 0.045 + jawDropMask * 0.018) + upLipMask * 0.014;
      mOH[i * 3 + 2] = z + puckerMask * 0.028;

      // 2: viseme_ee (wide E/I stretch)
      mEE[i * 3] = x * (1.0 + puckerMask * 0.22);
      mEE[i * 3 + 1] = y - lowLipOpen * 0.026 + upLipMask * 0.010 + puckerMask * 0.012;

      // 3: viseme_mm (pressed M/B/P)
      mMM[i * 3 + 1] = y + (lowLipOpen * 0.010 - upLipMask * 0.008);
      mMM[i * 3 + 2] = z - puckerMask * 0.010;

      // 4: smile (mouth corners lift + cheeks rise naturally)
      const cornerMask = (gauss(x + 0.095, y + 0.204, 0.045, 0.038) + gauss(x - 0.095, y + 0.204, 0.045, 0.038)) * fMask;
      const cheekLift = (gauss(x + 0.19, y + 0.06, 0.09, 0.07) + gauss(x - 0.19, y + 0.06, 0.09, 0.07)) * fMask;
      mSmile[i * 3] = x + Math.sign(x) * cornerMask * 0.020;
      mSmile[i * 3 + 1] = y + cornerMask * 0.036 + cheekLift * 0.016;
      mSmile[i * 3 + 2] = z + cheekLift * 0.012;

      // 5: sad (mouth corners droop)
      mSad[i * 3 + 1] = y - cornerMask * 0.030;

      // 6: surprised (soft oval mouth + lifted brow ridge)
      const browArea = (gauss(x + 0.145, y - 0.15, 0.10, 0.045) + gauss(x - 0.145, y - 0.15, 0.10, 0.045)) * fMask;
      mSurp[i * 3] = x * (1.0 - puckerMask * 0.18);
      mSurp[i * 3 + 1] = y - (lowLipOpen * 0.052 + jawDropMask * 0.022) + upLipMask * 0.014 + browArea * 0.022;

      // 7: angry (furrowed brow + tense upper lip)
      const innerBrow = (gauss(x + 0.08, y - 0.14, 0.07, 0.04) + gauss(x - 0.08, y - 0.14, 0.07, 0.04)) * fMask;
      mAngry[i * 3 + 1] = y - innerBrow * 0.025 - cornerMask * 0.016;
      mAngry[i * 3 + 2] = z + innerBrow * 0.012;
    }
  }

  for (let i = 0; i < count; i++) {
    pos.setXYZ(i, basePos[i * 3], basePos[i * 3 + 1], basePos[i * 3 + 2]);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.morphAttributes.position = [
    new THREE.BufferAttribute(mAA, 3),
    new THREE.BufferAttribute(mOH, 3),
    new THREE.BufferAttribute(mEE, 3),
    new THREE.BufferAttribute(mMM, 3),
    new THREE.BufferAttribute(mSmile, 3),
    new THREE.BufferAttribute(mSad, 3),
    new THREE.BufferAttribute(mSurp, 3),
    new THREE.BufferAttribute(mAngry, 3),
  ];
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.50,
    metalness: 0.0,
    bumpMap: skinBumpTex,
    bumpScale: 0.003,
    sheen: 0.48,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color('#ff9d7a'),
    clearcoat: 0.05,
    clearcoatRoughness: 0.6,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.updateMorphTargets();
  return mesh;
}

// ---------- 3. Sculpted Volumetric Hair System (Zero Sausages, Zero Gaps) ----------
function buildSculptedHair(hairStyle, hairCol, isGirl) {
  const mHair = hairMat(hairCol);
  const hairGrp = new THREE.Group();
  const hairTail = new THREE.Group();
  hairGrp.add(hairTail);

  if (hairStyle === 'bald') return { hairGrp, hairTail };

  // Base sculpted cranial hair volume conformed over the skull & hairline
  const capGeo = new THREE.SphereGeometry(0.472, 48, 36);
  const pos = capGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = x / 0.472, ny = y / 0.472, nz = z / 0.472;

    x *= 0.92;
    y *= 1.08;
    z *= 0.98;

    // Carve out the front face opening cleanly ABOVE eyebrows (ny < 0.52) & around ears
    const hairlineY = 0.52 - 0.06 * Math.cos(nx * 2.0);
    if (nz > -0.06 && ny < hairlineY) {
      const tuck = smoothstep(hairlineY, hairlineY - 0.26, ny) * smoothstep(-0.10, 0.20, nz);
      z -= tuck * 0.46;
      x *= 1.0 - tuck * 0.30;
      y += tuck * 0.24;
    }
    // Cut clean nape at bottom back
    if (ny < -0.35) {
      const nape = smoothstep(-0.35, -0.85, ny);
      if (hairStyle === 'bob' || hairStyle === 'wavy') {
        // Long/bob flare outward softly around neck
        x *= 1.0 + nape * 0.16;
        z -= nape * 0.04;
      } else {
        // Short clean tapered nape
        x *= 1.0 - nape * 0.35;
        z += nape * 0.18;
        y += nape * 0.22;
      }
    }
    // Style-specific sculpted crown & side volume!
    if (ny > 0.15) {
      const topMask = smoothstep(0.15, 0.75, ny);
      if (hairStyle === 'spiky' || hairStyle === 'quiff') {
        const wave = Math.sin(nx * 9.0) * 0.022 + 0.045;
        y += topMask * (0.055 + wave * smoothstep(-0.1, 0.6, nz));
        z += topMask * smoothstep(0.0, 0.7, nz) * 0.045;
      } else if (hairStyle === 'slick_back') {
        y += topMask * 0.042;
        z -= topMask * 0.025;
        y += Math.sin(nx * 14.0) * 0.006 * topMask; // subtle combed ridges
      } else if (hairStyle === 'wavy' || hairStyle === 'bob') {
        x *= 1.0 + Math.sin(ny * 7.0) * 0.04;
        y += topMask * 0.032;
      } else {
        // short_parted / ponytail / bun: asymmetric side-part volume
        const partShift = smoothstep(-0.35, 0.45, nx) * 0.038;
        y += topMask * (0.028 + partShift);
      }
    }
    pos.setXYZ(i, x, y, z);
  }
  capGeo.computeVertexNormals();
  const capMesh = new THREE.Mesh(capGeo, mHair);
  capMesh.castShadow = true;
  hairGrp.add(capMesh);

  // Soft sculpted swept bangs / fringe ribbon high on forehead (above brows y=0.16!)
  const addFringeSweep = (dir = 1, drop = 0.0) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.23 * dir, 0.35, 0.31),
      new THREE.Vector3(-0.03 * dir, 0.37 - drop * 0.3, 0.385),
      new THREE.Vector3(0.18 * dir, 0.33 - drop * 0.5, 0.365),
      new THREE.Vector3(0.32 * dir, 0.25 - drop * 0.5, 0.26),
    ]);
    const g = new THREE.TubeGeometry(curve, 20, 0.068, 12, false);
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const u = Math.floor(i / 13) / 20;
      const pt = curve.getPointAt(clamp(u));
      const taper = Math.sin(clamp(u * 0.92 + 0.06) * Math.PI);
      // Flatten tube radially toward skull so it sits like a flat swept hair lock
      gp.setXYZ(
        i,
        pt.x + (gp.getX(i) - pt.x) * (0.55 + 0.65 * taper),
        pt.y + (gp.getY(i) - pt.y) * (0.38 + 0.45 * taper),
        pt.z + (gp.getZ(i) - pt.z) * (0.32 + 0.35 * taper)
      );
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mHair);
    m.castShadow = true;
    hairGrp.add(m);
  };

  if (hairStyle === 'bob' || hairStyle === 'wavy') {
    addFringeSweep(1, 0.03);
    for (const s of [-1, 1]) {
      const sideCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.35, 0.24, 0.14),
        new THREE.Vector3(s * 0.43, 0.0, 0.08),
        new THREE.Vector3(s * 0.40, -0.26, 0.04),
        new THREE.Vector3(s * (hairStyle === 'wavy' ? 0.43 : 0.34), hairStyle === 'wavy' ? -0.46 : -0.36, 0.06),
      ]);
      const sg = new THREE.TubeGeometry(sideCurve, 18, 0.095, 12, false);
      const sp = sg.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const u = Math.floor(i / 13) / 18;
        const pt = sideCurve.getPointAt(clamp(u));
        const tap = 1.0 - u * 0.48;
        sp.setXYZ(i, pt.x + (sp.getX(i) - pt.x) * 0.48 * tap, pt.y + (sp.getY(i) - pt.y) * tap, pt.z + (sp.getZ(i) - pt.z) * 1.15 * tap);
      }
      sg.computeVertexNormals();
      addMesh(hairTail, new THREE.Mesh(sg, mHair));
    }
  } else if (hairStyle === 'ponytail' || hairStyle === 'bun') {
    addFringeSweep(1, 0.02);
    const scrunch = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.022, 10, 22), fabricMat('#e11d48', 0.55));
    addMesh(hairGrp, scrunch, 0, 0.16, -0.44);
    if (hairStyle === 'ponytail') {
      hairTail.position.set(0, 0.16, -0.45);
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.02, 0),
        new THREE.Vector3(0, 0.05, -0.16),
        new THREE.Vector3(0, -0.18, -0.24),
        new THREE.Vector3(0, -0.46, -0.17),
      ]);
      const tg = new THREE.TubeGeometry(tailCurve, 18, 0.105, 14, false);
      const tp = tg.attributes.position;
      for (let i = 0; i < tp.count; i++) {
        const u = Math.floor(i / 15) / 18;
        const pt = tailCurve.getPointAt(clamp(u));
        const sc = Math.sin(clamp(u * 0.88 + 0.1) * Math.PI) * 0.85 + 0.2;
        tp.setXYZ(i, pt.x + (tp.getX(i) - pt.x) * sc, pt.y + (tp.getY(i) - pt.y) * sc, pt.z + (tp.getZ(i) - pt.z) * sc);
      }
      tg.computeVertexNormals();
      addMesh(hairTail, new THREE.Mesh(tg, mHair));
    } else {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.155, 24, 18), mHair);
      bun.scale.set(1.05, 0.95, 0.92);
      addMesh(hairTail, bun, 0, 0.18, -0.52);
    }
  } else if (hairStyle === 'twin_buns') {
    addFringeSweep(1, 0.03);
    for (const s of [-1, 1]) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.145, 22, 16), mHair);
      addMesh(hairTail, bun, s * 0.36, 0.34, -0.10);
    }
  } else if (hairStyle !== 'slick_back') {
    addFringeSweep(1, hairStyle === 'spiky' ? -0.02 : 0.01);
  }

  return { hairGrp, hairTail };
}

// ---------- 4. Sculpted Shoe & Tailored Open-Front Garment ----------
function makeSculptedShoe(shoeCol, formal = false) {
  const g = new THREE.Group();
  const mUpper = leatherMat(shoeCol);
  const mSole = clay(formal ? '#0f172a' : '#f8fafc', 0.58);
  const mAccent = clay(formal ? '#1e293b' : '#cbd5e1', 0.5);

  const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.115, 8, 18), mSole);
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1.04, 1.0, 0.34);
  addMesh(g, sole, 0, -0.022, 0.042);

  const vamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.095, 10, 18), mUpper);
  vamp.rotation.x = Math.PI / 2;
  vamp.scale.set(0.98, 1.0, 0.72);
  addMesh(g, vamp, 0, 0.004, 0.040);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.047, 0.052, 16), mUpper);
  collar.rotation.x = -0.16;
  addMesh(g, collar, 0, 0.030, 0.006);

  if (!formal) {
    for (let i = 0; i < 3; i++) {
      const lace = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.042, 8), mAccent);
      lace.rotation.z = Math.PI / 2;
      addMesh(g, lace, 0, 0.033 - i * 0.006, 0.046 + i * 0.02);
    }
  }
  return g;
}

// Open-front tailored coat/blazer/vest (leaves front angle [-openRad..+openRad] open cleanly!)
function makeOpenFrontCoat(profilePts, openRad, scaleZ, mat) {
  // In Three.js LatheGeometry, phi=0 is +X, phi=PI/2 is +Z (wait: x = r*sin(phi), z = r*cos(phi)! So phi=0 is +Z!)
  // Wait! Let's check Three.js LatheGeometry formula:
  // vertex.x = radius * Math.sin(phi), vertex.y = y, vertex.z = radius * Math.cos(phi)!
  // YES! phi = 0 is +Z (the front of the chest)!
  // So starting at phiStart = openRad and sweeping phiLength = Math.PI * 2 - openRad * 2 leaves the front (+Z) cleanly open!!
  const geo = new THREE.LatheGeometry(profilePts, 32, openRad, Math.PI * 2 - openRad * 2);
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(1.09, 1.0, scaleZ);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ---------- 5. Analytical 2-Bone IK Solver ----------
function solveArmPitchYawToTarget(shoulderWorldPos, targetWorldPos, charRy, sideSign) {
  const dx = targetWorldPos.x - shoulderWorldPos.x;
  const dy = targetWorldPos.y - shoulderWorldPos.y;
  const dz = targetWorldPos.z - shoulderWorldPos.z;
  // Rotate delta into character local space (-charRy)
  const cosY = Math.cos(-charRy), sinY = Math.sin(-charRy);
  const lx = dx * cosY + dz * sinY;
  const lz = -dx * sinY + dz * cosY;
  const dist = Math.max(0.05, Math.hypot(lx, dy, lz));
  const pitch = Math.atan2(lz, -dy); // forward raise
  const splay = clamp(Math.atan2(sideSign * lx, Math.hypot(dy, lz)), -0.35, 1.45);
  const reachRatio = clamp(dist / 0.52, 0.25, 0.98);
  const elbowBend = Math.acos(reachRatio) * 1.35;
  return { pitch, splay, elbowBend };
}

// ---------- 6. Viseme Extractor from Speech Text ----------
export function computeSpeechVisemes(speechText, speechProg, env) {
  const amp = clamp(env * 1.25, 0, 1);
  if (!speechText || amp < 0.04) return { aa: 0, oh: 0, ee: 0, mm: 0 };
  const clean = speechText.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean.length) return { aa: amp * 0.75, oh: amp * 0.25, ee: 0, mm: 0 };
  const idx = clamp(Math.floor(speechProg * clean.length), 0, clean.length - 1);
  const ch = clean[idx];
  if ('mbp'.includes(ch)) return { aa: 0.05 * amp, oh: 0, ee: 0, mm: 0.85 * amp };
  if ('ouqw'.includes(ch)) return { aa: 0.22 * amp, oh: 0.92 * amp, ee: 0, mm: 0 };
  if ('eiy'.includes(ch)) return { aa: 0.28 * amp, oh: 0, ee: 0.88 * amp, mm: 0 };
  if ('fvszc'.includes(ch)) return { aa: 0.18 * amp, oh: 0.15 * amp, ee: 0.45 * amp, mm: 0.25 * amp };
  return { aa: 0.92 * amp, oh: 0.16 * amp, ee: 0.12 * amp, mm: 0 };
}

// ---------- 7. Complete Character Builder ----------
export function buildCharacter(o = {}, idxSeed = 0, contactTex = null) {
  const skin = o.skin || ['#f7ceb2', '#edb996', '#dfa37c', '#c6865e'][idxSeed % 4];
  const hairCol = o.hair || (o.age === 'elder' ? '#cbd5e1' : ['#261a15', '#17181f', '#4a2f21', '#633c24'][idxSeed % 4]);
  const shirtCol = o.shirt || ['#2563eb', '#e11d48', '#0d9488', '#7c3aed', '#ea580c'][idxSeed % 5];
  const pantsCol = o.pants || ['#1e293b', '#334155', '#1e3a5f', '#27272a'][idxSeed % 4];
  const isGirl = o.gender === 'female';
  const age = o.age || 'teen'; // kid | teen | adult | elder
  const role = (o.role || o.outfit || 'casual').toLowerCase();
  const bld = (o.build || 'normal').toLowerCase();

  const isLabCoat = role === 'doctor' || role === 'scientist';
  const isFormal = role === 'formal' || role === 'formal_suit' || role === 'teacher';
  const isSchool = role === 'school' || role === 'student';
  const isEngineer = role === 'engineer' || role === 'worker';
  const shoeCol = o.shoe || (isFormal || isSchool ? '#1e293b' : '#f8fafc');

  const hairPool = isGirl
    ? ['bob', 'ponytail', 'wavy', 'bun', 'twin_buns']
    : ['short_parted', 'spiky', 'slick_back', 'short_parted'];
  const hairStyle = o.hair_style || hairPool[idxSeed % hairPool.length];

  const mSkin = skinMat(skin);
  const mBaseShirt = fabricMat(isSchool ? '#f8fafc' : shirtCol, 0.78);
  const mCoat = fabricMat('#f8fafc', 0.72);
  const mCoatDouble = mCoat.clone();
  mCoatDouble.side = THREE.DoubleSide;
  const mBlazer = fabricMat(shirtCol, 0.76);
  mBlazer.side = THREE.DoubleSide;
  const mPants = fabricMat(pantsCol, 0.84);
  const mBelt = leatherMat('#1e293b');
  const mGold = metalMat('#f59e0b', 0.24, 0.90);
  const mChrome = metalMat('#e2e8f0', 0.18, 0.94);

  const root = new THREE.Group();

  // Harmonious Stylized-Realism Proportions (7-head adult, 6.2-head teen, 5-head kid)
  const ageScale = age === 'kid' ? 0.80 : (age === 'teen' ? 0.96 : (age === 'elder' ? 1.03 : 1.07));
  const widthMul = (bld === 'fat' || bld === 'gendut') ? 1.22 : (bld === 'chubby' ? 1.12 : (bld === 'slim' || bld === 'kurus' ? 0.90 : (bld === 'athletic' ? 1.07 : 1.0)));
  const legLen = age === 'kid' ? 0.56 : (age === 'teen' ? 0.74 : 0.82);
  const torsoH = age === 'kid' ? 0.45 : (age === 'teen' ? 0.55 : 0.61);
  const hipY = legLen + 0.050;

  const pelvis = new THREE.Group();
  pelvis.position.y = hipY;
  root.add(pelvis);

  // Seamless Pelvis Trousers Block
  const hipR = (isGirl ? 0.146 : 0.140) * widthMul;
  const pelvisGeo = new THREE.SphereGeometry(hipR, 28, 20);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, mPants);
  pelvisMesh.scale.set(1.10, 0.82, 0.78);
  addMesh(pelvis, pelvisMesh, 0, 0.01, 0);

  // Spine & Sculpted Broad-Shoulder Torso
  const spine = new THREE.Group();
  spine.position.y = 0.03;
  pelvis.add(spine);

  const waistR = (isGirl ? 0.114 : 0.128) * widthMul;
  const chestR = (isGirl ? 0.146 : 0.168) * widthMul;
  const shoulderOutR = (isGirl ? 0.176 : 0.206) * widthMul;

  const torsoPts = [
    new THREE.Vector2(0.001, -0.02),
    new THREE.Vector2(hipR * 0.96, 0.02),
    new THREE.Vector2(waistR, torsoH * 0.28),
    new THREE.Vector2(chestR * 0.95, torsoH * 0.62),
    new THREE.Vector2(shoulderOutR, torsoH * 0.84),
    new THREE.Vector2(shoulderOutR * 0.78, torsoH * 0.94),
    new THREE.Vector2(0.066, torsoH * 1.01),
  ];
  const innerShirtMat = isFormal ? fabricMat('#f8fafc', 0.72) : mBaseShirt;
  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 32), innerShirtMat);
  torsoMesh.scale.set(1.08, 1.0, 0.66);
  addMesh(spine, torsoMesh, 0, 0, 0);

  // Clean Tailored Collar & Role Outfits (Zero Clipping!)
  const collarRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.072, 0.018, 10, 26, Math.PI * 1.65),
    fabricMat('#ffffff', 0.68)
  );
  collarRing.rotation.set(Math.PI / 2 + 0.12, 0, Math.PI * 0.675);
  addMesh(spine, collarRing, 0, torsoH * 0.98, -0.005);

  const coatHem = new THREE.Group();
  spine.add(coatHem);

  // Belt ONLY when shirt is tucked in (no coat covering it)
  if (!isLabCoat && role !== 'robe' && role !== 'hoodie') {
    const belt = new THREE.Mesh(new THREE.TorusGeometry(waistR * 1.02, 0.015, 10, 28), mBelt);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.09, 0.68, 1);
    addMesh(spine, belt, 0, torsoH * 0.14, 0);
    addMesh(spine, new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.032, 0.018), mGold), 0, torsoH * 0.14, waistR * 0.70);
  }

  if (isLabCoat) {
    // Open-front tailored 3D Lab Coat (reveals inner shirt naturally through front opening!)
    const coatPts = [
      new THREE.Vector2(hipR * 1.25, -0.24),
      new THREE.Vector2(hipR * 1.14, 0.02),
      new THREE.Vector2(waistR * 1.14, torsoH * 0.28),
      new THREE.Vector2(chestR * 1.11, torsoH * 0.63),
      new THREE.Vector2(shoulderOutR * 1.08, torsoH * 0.84),
      new THREE.Vector2(shoulderOutR * 0.88, torsoH * 0.94),
      new THREE.Vector2(0.082, torsoH * 1.01),
    ];
    coatHem.add(makeOpenFrontCoat(coatPts, 0.34, 0.72, mCoatDouble));
    // Folded coat lapels along opening edge
    for (const s of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.014), mCoat);
      lapel.rotation.set(-0.08, s * 0.22, s * -0.14);
      addMesh(spine, lapel, s * 0.058, torsoH * 0.76, chestR * 0.73);
    }
    // Breast pocket + teal/blue ID badge
    addMesh(spine, new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.012), fabricMat('#cbd5e1', 0.7)), -0.085, torsoH * 0.68, chestR * 0.73);
    addMesh(spine, new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.014), clay('#0284c7', 0.3)), -0.085, torsoH * 0.73, chestR * 0.74);

    if (role === 'doctor') {
      // Clean stethoscope draped outside collar
      const stCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.078, torsoH * 0.64, chestR * 0.75),
        new THREE.Vector3(-0.092, torsoH * 0.93, 0.045),
        new THREE.Vector3(0, torsoH * 1.02, -0.074),
        new THREE.Vector3(0.092, torsoH * 0.93, 0.045),
        new THREE.Vector3(0.080, torsoH * 0.66, chestR * 0.75),
      ]);
      addMesh(spine, new THREE.Mesh(new THREE.TubeGeometry(stCurve, 24, 0.0085, 8, false), mBelt));
      const chestPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.010, 16), mChrome);
      chestPiece.rotation.x = Math.PI / 2;
      addMesh(spine, chestPiece, 0.080, torsoH * 0.64, chestR * 0.76);
    }
  } else if (isFormal) {
    // Open-front tailored Blazer + Silk Tie
    const blazerPts = [
      new THREE.Vector2(hipR * 1.14, -0.06),
      new THREE.Vector2(waistR * 1.12, torsoH * 0.28),
      new THREE.Vector2(chestR * 1.10, torsoH * 0.63),
      new THREE.Vector2(shoulderOutR * 1.07, torsoH * 0.84),
      new THREE.Vector2(shoulderOutR * 0.87, torsoH * 0.94),
      new THREE.Vector2(0.080, torsoH * 1.01),
    ];
    coatHem.add(makeOpenFrontCoat(blazerPts, 0.30, 0.71, mBlazer));
    const tie = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.24, 4), fabricMat(o.tie || '#dc2626', 0.45));
    tie.rotation.z = Math.PI;
    tie.scale.set(1, 1, 0.35);
    addMesh(spine, tie, 0, torsoH * 0.70, chestR * 0.67);
  } else if (isSchool) {
    const tieCol = o.tie || (age === 'kid' ? '#dc2626' : '#1d4ed8');
    const tie = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.21, 4), fabricMat(tieCol, 0.5));
    tie.rotation.z = Math.PI;
    tie.scale.set(1, 1, 0.35);
    addMesh(spine, tie, 0, torsoH * 0.72, chestR * 0.67);
    if (isGirl) {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(waistR * 1.06, hipR * 1.42, 0.28, 28), mPants);
      skirt.scale.set(1.08, 1, 0.76);
      addMesh(coatHem, skirt, 0, -0.04, 0);
    }
  } else if (isEngineer) {
    const vestMat = fabricMat('#f97316', 0.68);
    vestMat.side = THREE.DoubleSide;
    const vestPts = [
      new THREE.Vector2(waistR * 1.14, torsoH * 0.18),
      new THREE.Vector2(chestR * 1.11, torsoH * 0.63),
      new THREE.Vector2(shoulderOutR * 1.04, torsoH * 0.84),
      new THREE.Vector2(shoulderOutR * 0.86, torsoH * 0.94),
      new THREE.Vector2(0.082, torsoH * 1.00),
    ];
    spine.add(makeOpenFrontCoat(vestPts, 0.28, 0.71, vestMat));
    const refBand = makeOpenFrontCoat([
      new THREE.Vector2(waistR * 1.16, torsoH * 0.32),
      new THREE.Vector2(waistR * 1.17, torsoH * 0.40),
    ], 0.28, 0.72, glowMat('#fde047', '#facc15', 0.4));
    spine.add(refBand);
  } else if (role === 'hoodie') {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.036, 12, 24), mBaseShirt);
    hood.rotation.x = Math.PI / 2 + 0.25;
    addMesh(spine, hood, 0, torsoH * 0.96, -0.03);
  }

  // Sculpted Neck
  addMesh(spine, new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.066, 0.13, 22), mSkin), 0, torsoH + 0.045, 0);

  // ---------- Seamless Skinned Legs (Zero Dark Knee Circles!) ----------
  const legs = [];
  const thighLen = legLen * 0.49;
  const shinLen = legLen * 0.47;
  for (const s of [-1, 1]) {
    const legSkin = createSkinnedLimb(
      thighLen,
      shinLen,
      (t) => {
        // Organic thigh -> knee -> calf -> ankle taper
        let r;
        if (t < 0.48) r = lerp(0.074 * widthMul, 0.053, t / 0.48);
        else if (t < 0.68) r = lerp(0.053, 0.057, (t - 0.48) / 0.20); // subtle gastrocnemius calf curve
        else r = lerp(0.057, 0.040, (t - 0.68) / 0.32);
        const calfBack = t > 0.50 && t < 0.80 ? -Math.sin(((t - 0.50) / 0.30) * Math.PI) * 0.008 : 0;
        return { rx: r, rz: r * 1.04, zOff: calfBack };
      },
      mPants
    );
    legSkin.mesh.position.set(s * (isGirl ? 0.088 : 0.094) * widthMul, 0, 0);
    pelvis.add(legSkin.mesh);

    const foot = new THREE.Group();
    foot.position.set(0, 0, 0);
    foot.add(makeSculptedShoe(shoeCol, isFormal || isSchool));
    legSkin.b2.add(foot);

    legs.push({ hip: legSkin.b0, knee: legSkin.b1, foot });
  }

  // ---------- Seamless Skinned Arms + Tailored Sleeves + 5-Finger Hands ----------
  const arms = [];
  const upperArmLen = torsoH * 0.47;
  const foreArmLen = torsoH * 0.45;
  const sleeveCoverage = (isLabCoat || isFormal || isEngineer || role === 'hoodie') ? 0.92 : (role === 'sport' ? 0.22 : 0.38);
  const sleeveMat = isLabCoat ? mCoat : (isFormal ? mBlazer : mBaseShirt);

  for (const s of [-1, 1]) {
    const armSkin = createSkinnedLimb(
      upperArmLen,
      foreArmLen,
      (t) => {
        const r = t < 0.5 ? lerp(0.050, 0.039, t * 2) : lerp(0.040, 0.028, (t - 0.5) * 2);
        return { rx: r, rz: r * 0.96, zOff: 0 };
      },
      mSkin
    );
    // Tucked smoothly inside the sculpted deltoid cap of the torso!
    armSkin.mesh.position.set(s * (shoulderOutR * 0.94), torsoH * 0.85, 0);
    spine.add(armSkin.mesh);

    const sleeve = createSkinnedSleeve(armSkin.skeleton, upperArmLen, foreArmLen, sleeveCoverage, 1.11, sleeveMat);
    sleeve.position.copy(armSkin.mesh.position);
    spine.add(sleeve);

    // 5-Finger Articulated Hand attached to wrist bone b2
    const hand = new THREE.Group();
    hand.scale.setScalar(0.64);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), mSkin);
    palm.scale.set(0.50, 0.95, 1.0);
    addMesh(hand, palm, 0, -0.022, 0);

    const fingers = [];
    const makeFingerSeg = (len, rTop, rBot) => {
      const fg = new THREE.CapsuleGeometry((rTop + rBot) * 0.5, Math.max(0.005, len - rTop - rBot), 6, 10);
      fg.translate(0, -len * 0.5, 0);
      return new THREE.Mesh(fg, mSkin);
    };

    const thBase = new THREE.Group();
    thBase.position.set(s * -0.010, -0.014, 0.060);
    thBase.rotation.x = 0.45;
    addMesh(thBase, makeFingerSeg(0.045, 0.015, 0.013));
    const thTip = new THREE.Group();
    thTip.position.set(0, -0.042, 0);
    addMesh(thTip, makeFingerSeg(0.034, 0.013, 0.010));
    thBase.add(thTip);
    hand.add(thBase);
    fingers.push({ base: thBase, tip: thTip, isThumb: true, s });

    const fSpecs = [
      { z: 0.040, l1: 0.048, l2: 0.035, r: 0.013 },
      { z: 0.014, l1: 0.054, l2: 0.038, r: 0.014 },
      { z: -0.014, l1: 0.050, l2: 0.036, r: 0.013 },
      { z: -0.040, l1: 0.039, l2: 0.028, r: 0.0115 },
    ];
    for (const fs of fSpecs) {
      const fBase = new THREE.Group();
      fBase.position.set(0, -0.064, fs.z);
      addMesh(fBase, makeFingerSeg(fs.l1, fs.r, fs.r * 0.85));
      const fTip = new THREE.Group();
      fTip.position.set(0, -fs.l1, 0);
      addMesh(fTip, makeFingerSeg(fs.l2, fs.r * 0.84, fs.r * 0.65));
      fBase.add(fTip);
      hand.add(fBase);
      fingers.push({ base: fBase, tip: fTip, isThumb: false, s });
    }

    armSkin.b2.add(hand);
    arms.push({ sh: armSkin.b0, el: armSkin.b1, hand, fingers, mesh: armSkin.mesh, s });
  }

  // ---------- Stylized-Realism Head + Morph Targets + Recessed Eyes ----------
  const hp = new THREE.Group();
  hp.position.set(0, torsoH + 0.085, 0);
  const headScale = age === 'kid' ? 0.43 : (age === 'teen' ? 0.365 : 0.345);
  hp.scale.setScalar(headScale);
  spine.add(hp);

  const head = new THREE.Group();
  head.position.y = 0.34;
  hp.add(head);

  const headMesh = createSculptedHeadMesh(skin, isGirl, age);
  head.add(headMesh);

  // Inner Oral Cavity + Upper/Lower Teeth + Tongue (recessed INSIDE head behind lips!)
  const oralCavity = new THREE.Group();
  oralCavity.position.set(0, -0.206, 0.335);
  const innerMouthBox = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), clay('#3b0a12', 0.85));
  innerMouthBox.scale.set(1.15, 0.85, 0.72);
  oralCavity.add(innerMouthBox);
  const teethMat = new THREE.MeshPhysicalMaterial({ color: '#fbfaf8', roughness: 0.18, clearcoat: 0.5 });
  const upperTeeth = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.026, 16, 1, false, -Math.PI * 0.38, Math.PI * 0.76), teethMat);
  upperTeeth.position.set(0, 0.022, 0.012);
  oralCavity.add(upperTeeth);
  const lowerJawOral = new THREE.Group();
  const lowerTeeth = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.024, 16, 1, false, -Math.PI * 0.36, Math.PI * 0.72), teethMat);
  lowerTeeth.position.set(0, -0.022, 0.010);
  lowerJawOral.add(lowerTeeth);
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), clay('#e26d7d', 0.42));
  tongue.scale.set(1.08, 0.45, 1.15);
  tongue.position.set(0, -0.020, 0.005);
  lowerJawOral.add(tongue);
  oralCavity.add(lowerJawOral);
  head.add(oralCavity);

  // Sculpted Ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.088, 18, 14), mSkin);
    ear.scale.set(0.34, 1.05, 0.72);
    ear.rotation.set(-0.08, s * -0.18, s * -0.08);
    addMesh(head, ear, s * 0.415, -0.015, -0.02);
  }

  // Recessed Expressive Eyes inside Orbital Sockets
  const eyeCol = o.eyeCol || ['#3b2314', '#1e3a5f', '#2d5a43', '#5c341e'][idxSeed % 4];
  const irisMat = new THREE.MeshPhysicalMaterial({ map: getIrisTex(eyeCol), roughness: 0.16, clearcoat: 0.65 });
  const scleraMat = new THREE.MeshPhysicalMaterial({ color: '#fcfbfa', roughness: 0.16, clearcoat: 0.55 });
  const lashMat = clay('#181311', 0.42);

  const eyes = [], pupils = [], lids = [], lowerLids = [], brows = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    // Nestled right inside the sculpted orbital socket!
    eg.position.set(s * 0.146, 0.055, 0.352);
    eg.scale.setScalar(0.62);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.114, 24, 18), scleraMat);
    sclera.scale.set(1.06, 1.0, 0.64);
    eg.add(sclera);

    const pg = new THREE.Group();
    pg.position.set(0, 0, 0.054);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.068, 24, 18), irisMat);
    iris.scale.set(0.98, 1.02, 0.36);
    pg.add(iris);

    // Primary & secondary specular catchlights (gives true Pixar life!)
    const glint1 = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), glowMat('#ffffff', '#ffffff', 1.7));
    glint1.position.set(0.022, 0.024, 0.028);
    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), glowMat('#ffffff', '#ffffff', 1.2));
    glint2.position.set(-0.018, -0.020, 0.027);
    pg.add(glint1, glint2);
    eg.add(pg);
    pupils.push(pg);

    // Upper & lower eyelids
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.121, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), mSkin);
    lid.scale.set(1.08, 1.04, 0.68);
    lid.rotation.x = -1.32;
    eg.add(lid);
    lids.push(lid);

    const lowLid = new THREE.Mesh(new THREE.SphereGeometry(0.120, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.34), mSkin);
    lowLid.scale.set(1.07, 1.0, 0.67);
    lowLid.rotation.x = 1.92;
    eg.add(lowLid);
    lowerLids.push(lowLid);

    // Sculpted upper eyelash line
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.116, isGirl ? 0.013 : 0.009, 8, 22, Math.PI * 0.86), lashMat);
    lash.rotation.z = Math.PI * 0.07;
    lash.position.set(0, 0.015, 0.032);
    eg.add(lash);

    head.add(eg);
    eyes.push(eg);

    // Tapered sculpted eyebrow
    const brCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * -0.052, -0.004, 0.005),
      new THREE.Vector3(0, 0.010, 0.012),
      new THREE.Vector3(s * 0.056, -0.006, -0.004),
    ]);
    const brGeo = new THREE.TubeGeometry(brCurve, 10, isGirl ? 0.011 : 0.015, 8, false);
    const br = new THREE.Mesh(brGeo, hairMat(hairCol));
    br.position.set(s * 0.148, 0.156, 0.392);
    head.add(br);
    brows.push(br);
  }

  // Sleek Proportional Modern Eyewear (thin frames + subtle glass lens + ear temples)
  const glasses = new THREE.Group();
  const frameMat = metalMat('#1e293b', 0.24, 0.85);
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.14,
    roughness: 0.05,
    clearcoat: 1.0,
  });
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.0075, 10, 28), frameMat);
    rim.scale.set(1.12, 0.92, 1.0);
    rim.position.set(s * 0.152, 0.055, 0.432);
    glasses.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.088, 24), lensMat);
    lens.scale.set(1.12, 0.92, 1.0);
    lens.position.set(s * 0.152, 0.055, 0.433);
    glasses.add(lens);
    const templeArm = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.38, 8), frameMat);
    templeArm.rotation.x = Math.PI / 2;
    addMesh(glasses, templeArm, s * 0.255, 0.062, 0.24);
  }
  const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.0065, 8, 14, Math.PI * 0.7), frameMat);
  bridge.rotation.z = Math.PI * 0.15;
  bridge.position.set(0, 0.058, 0.432);
  glasses.add(bridge);
  glasses.visible = !!o.glasses || age === 'elder';
  head.add(glasses);

  // Jaw-Conforming Groomed Beard & Mustache (never a brown donut!)
  const beard = new THREE.Group();
  {
    const mBeard = hairMat(hairCol);
    const bGeo = new THREE.SphereGeometry(0.466, 36, 24, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.34);
    const bp = bGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      let x = bp.getX(i) * 0.89, y = bp.getY(i) * 1.07, z = bp.getZ(i) * 0.95;
      const ny = y / 0.48;
      const tLow = clamp((0.05 - ny) / 1.05, 0, 1);
      x *= lerp(1.0, (isGirl ? 0.84 : 0.91) * 0.62, Math.pow(tLow, 1.35));
      if (z < 0.04) { z = 0.04; y += 0.08; } // trim behind jaw
      // Cut clean opening around lips so mouth is clear
      const lipClear = gauss(x, y + 0.205, 0.105, 0.048);
      z -= lipClear * 0.065;
      bp.setXYZ(i, x * 1.015, y * 1.01, z + 0.012);
    }
    bGeo.computeVertexNormals();
    beard.add(new THREE.Mesh(bGeo, mBeard));
    // Groomed mustache above upper lip
    const stacheCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.095, -0.172, 0.405),
      new THREE.Vector3(0, -0.158, 0.432),
      new THREE.Vector3(0.095, -0.172, 0.405),
    ]);
    beard.add(new THREE.Mesh(new THREE.TubeGeometry(stacheCurve, 14, 0.016, 8, false), mBeard));
  }
  beard.visible = !!o.beard && !isGirl && age !== 'kid';
  head.add(beard);

  // Sculpted Hair
  const { hairGrp, hairTail } = buildSculptedHair(hairStyle, hairCol, isGirl);
  head.add(hairGrp);

  // Headwear (Kopiah, Hijab, Cap, Hardhat, Astronaut, Crown)
  const hats = {};
  const kopiah = new THREE.Group();
  addMesh(kopiah, new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.26, 32), fabricMat('#1e293b', 0.85)), 0, 0.44, -0.02);
  addMesh(kopiah, new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.032, 32), mGold), 0, 0.34, -0.02);
  kopiah.rotation.x = -0.08;
  kopiah.visible = false;
  head.add(kopiah);
  hats.kopiah = kopiah;

  const hijab = new THREE.Group();
  const hCol = o.hijab_color || '#f472b6';
  const mHijab = fabricMat(hCol, 0.76);
  mHijab.side = THREE.DoubleSide;
  const hShell = new THREE.Mesh(new THREE.SphereGeometry(0.495, 36, 26, 0, Math.PI * 2, 0, Math.PI * 0.50), mHijab);
  hShell.scale.set(0.94, 1.08, 1.0);
  hShell.rotation.x = -0.68;
  hijab.add(hShell);
  for (const s of [-1, 1]) {
    const drape = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), mHijab);
    drape.scale.set(0.62, 1.38, 0.92);
    addMesh(hijab, drape, s * 0.37, -0.14, -0.03);
  }
  addMesh(hijab, new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 0.40, 26), mHijab), 0, -0.36, -0.05);
  hijab.visible = false;
  head.add(hijab);
  hats.hijab = hijab;

  const capHat = new THREE.Group();
  const mCap = isEngineer ? clay('#eab308', 0.32) : fabricMat('#ef4444', 0.65);
  capHat.add(new THREE.Mesh(new THREE.SphereGeometry(0.48, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), mCap));
  addMesh(capHat, new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.38), mCap), 0, 0.03, 0.40);
  capHat.position.set(0, 0.19, 0);
  capHat.rotation.x = -0.10;
  capHat.visible = false;
  head.add(capHat);
  hats.cap = capHat;
  hats.hardhat = capHat;

  const astro = new THREE.Group();
  astro.add(new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 32, 24),
    new THREE.MeshPhysicalMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.38, roughness: 0.05, clearcoat: 1.0 })
  ));
  astro.visible = false;
  head.add(astro);
  hats.astronaut = astro;

  const crown = new THREE.Group();
  addMesh(crown, new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.17, 8), mGold), 0, 0.52, 0);
  crown.visible = false;
  head.add(crown);
  hats.crown = crown;

  if (contactTex) {
    const cShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 1.35),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false })
    );
    cShadow.rotation.x = -Math.PI / 2;
    cShadow.position.y = 0.018;
    root.add(cShadow);
  }

  return {
    root,
    pelvis,
    body: spine,
    coatHem,
    hp,
    head,
    headMesh,
    lowerJawOral,
    hairTail,
    armL: arms[0],
    armR: arms[1],
    legL: legs[0],
    legR: legs[1],
    eyes,
    pupils,
    lids,
    lowerLids,
    brows,
    hairGrp,
    hats,
    glasses,
    beard,
    defaultHat: isEngineer && !o.hat ? 'hardhat' : (o.hat || 'none'),
    baseScale: ageScale,
    hipY,
    elderStoop: age === 'elder' ? 0.09 : 0.0,
    seed: idxSeed * 1.17,
    smoothExpr: { smile: 0.55, sad: 0, surp: 0, angry: 0 },
  };
}

// ---------- 8. Procedural Animation, IK, Secondary Physics & Facial Blend-Shape Pose ----------
const _shWorld = new THREE.Vector3();

export function poseCharacter(k, P, t) {
  const wa = P.walkAmt || 0;
  const ph = P.walk || 0;
  const sway = Math.sin(t * 1.45 + k.seed) * 0.013 * (1 - wa * 0.6);

  // Ground clamp: character root never sinks below y=0 unless intentionally hidden offscreen (y <= -10)
  const rawY = P.y || 0;
  const safeY = rawY <= -10 ? rawY : Math.max(0, rawY);

  k.root.position.set((P.x || 0) + sway * 0.45, safeY, P.z || 0);
  k.root.rotation.set(P.rx || 0, P.ry || 0, P.rz || 0);
  k.root.scale.setScalar((P.s === undefined ? 1 : P.s) * k.baseScale);

  // Articulated Skinned Legs + Anti-Slip Foot Pitch
  const strideR = Math.sin(ph) * 0.65 * wa;
  const strideL = -Math.sin(ph) * 0.65 * wa;
  const kneeBendR = Math.max(0, -Math.cos(ph)) * 0.76 * wa;
  const kneeBendL = Math.max(0, Math.cos(ph)) * 0.76 * wa;

  k.legR.hip.rotation.x = strideR + (P.sit ? -1.18 : 0);
  k.legL.hip.rotation.x = strideL + (P.sit ? -1.18 : 0);
  k.legR.knee.rotation.x = kneeBendR + (P.sit ? 1.22 : 0);
  k.legL.knee.rotation.x = kneeBendL + (P.sit ? 1.22 : 0);
  k.legR.foot.rotation.x = (P.footR || 0) - strideR * 0.42 - kneeBendR * 0.25;
  k.legL.foot.rotation.x = (P.footL || 0) - strideL * 0.42 - kneeBendL * 0.25;

  // Pelvis Mechanics: natural double-frequency walk bounce + hip weight shift + squash/stretch
  const sq = P.sq || 0;
  const breath = Math.sin(t * 2.05 + k.seed) * 0.012;
  const walkBounce = (Math.abs(Math.sin(ph)) - 0.35) * 0.045 * wa;
  k.pelvis.position.y = k.hipY + (P.bounce || 0) + walkBounce - sq * 0.14 - (P.sit ? 0.28 : 0);
  k.pelvis.rotation.y = Math.sin(ph) * 0.085 * wa;
  k.pelvis.rotation.z = Math.cos(ph) * 0.038 * wa;

  // Overlapping Spine Motion
  k.body.scale.set(1 + sq * 0.15 + breath, 1 - sq * 0.14 - breath * 0.3, 1 + sq * 0.15 + breath);
  k.body.rotation.set(
    (P.bow || 0) + k.elderStoop + breath * 0.35,
    (P.twist || 0) - Math.sin(ph - 0.25) * 0.11 * wa + sway * 0.65,
    (P.lean || 0) + sway * 0.75
  );

  // Secondary Cloth & Hair Spring Follow-Through
  if (k.coatHem) {
    k.coatHem.rotation.x = Math.abs(Math.sin(ph - 0.35)) * 0.08 * wa + Math.sin(t * 2.3 + k.seed) * 0.018;
  }
  if (k.hairTail) {
    k.hairTail.rotation.x = 0.09 * wa + Math.sin(t * 3.0 - 0.4 + k.seed) * (0.035 + 0.09 * wa);
    k.hairTail.rotation.z = Math.cos(t * 2.4 + k.seed) * 0.045;
  }

  // Skinned Arms + Optional 2-Bone IK Target (e.g., pointing/interacting with 3D phenomenon!)
  let aR = P.aR || [0, 0.10];
  let aL = P.aL || [0, 0.10];
  let eR = P.eR !== undefined ? P.eR : 0.24;
  let eL = P.eL !== undefined ? P.eL : 0.24;

  if (P.ikTargetR && safeY > -5) {
    k.root.updateMatrixWorld(true);
    k.armR.mesh.getWorldPosition(_shWorld);
    const ik = solveArmPitchYawToTarget(_shWorld, P.ikTargetR, P.ry || 0, 1);
    aR = [ik.pitch, ik.splay];
    eR = ik.elbowBend * 0.45;
  }

  const sw = Math.sin(ph) * 0.62 * wa;
  const microArm = Math.sin(t * 1.65 + k.seed) * 0.028;
  k.armR.sh.rotation.set(-aR[0] - sw + microArm, 0, aR[1] + microArm * 0.4);
  k.armL.sh.rotation.set(-aL[0] + sw - microArm, 0, -aL[1] - microArm * 0.4);
  k.armR.el.rotation.set(-eR - microArm * 0.45, 0, 0);
  k.armL.el.rotation.set(-eL + microArm * 0.45, 0, 0);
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
      fr.base.rotation.x = P.spreadR && i > 0 ? (i - 2.5) * P.spreadR : (fr.isThumb ? 0.45 : 0);
    }
    if (fl) {
      fl.base.rotation.z = -fl.s * (fL[i] || 0) * (fl.isThumb ? 0.85 : 1.05);
      fl.tip.rotation.z = -fl.s * (fL[i] || 0) * 0.92;
      fl.base.rotation.x = P.spreadL && i > 0 ? (i - 2.5) * P.spreadL : (fl.isThumb ? 0.45 : 0);
    }
  }

  // Head Overlapping Motion & Eye Contact
  const headMicroNod = Math.sin(t * 2.6 + k.seed) * 0.018 * (1 + clamp(P.mouth || 0) * 1.4);
  k.hp.rotation.set(
    (P.hx || 0) - k.elderStoop * 0.55 + headMicroNod,
    (P.hy || 0) + Math.sin(t * 1.1 + k.seed) * 0.022,
    (P.hz || 0) + Math.cos(t * 1.35 + k.seed) * 0.015
  );

  // Smooth Asymmetric Blink + Eye Tracking + Squint
  const expr = P.expr || 'happy';
  const blinkPhase = (t * 0.85 + k.seed) % 3.4;
  const blink = blinkPhase < 0.14 ? Math.sin((blinkPhase / 0.14) * Math.PI) : 0.0;
  const baseOpen = (expr === 'sleepy' || expr === 'sad') ? -0.58 : (expr === 'surprised' ? -1.52 : -1.28);
  const lidRot = lerp(baseOpen, 0.12, blink);
  for (const l of k.lids) l.rotation.x = lidRot;

  const isSmiling = expr === 'happy' || expr === 'excited';
  for (const ll of k.lowerLids) ll.rotation.x = isSmiling ? 1.76 : 1.94;

  // Natural micro-saccades + gaze target
  const saccadeX = Math.floor(t * 1.8 + k.seed) % 3 === 0 ? 0.006 : -0.004;
  const lx = (P.lookX !== undefined ? P.lookX : Math.sin(t * 1.2 + k.seed) * 0.014) + saccadeX;
  const ly = P.lookY !== undefined ? P.lookY : (expr === 'sleepy' ? -0.014 : 0.002);
  for (const p of k.pupils) p.position.set(clamp(lx, -0.036, 0.036), clamp(ly, -0.028, 0.028), 0.054);

  // Expressive Eyebrows
  const talkBrowBoost = clamp(P.mouth || 0) * 0.012;
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1;
    const by = (expr === 'surprised' || expr === 'excited' ? 0.178 : (expr === 'angry' ? 0.140 : (expr === 'sleepy' ? 0.146 : 0.156))) + talkBrowBoost;
    k.brows[i].position.y = by;
    k.brows[i].rotation.z = s * (
      expr === 'sad' || expr === 'sleepy' ? 0.20
        : (expr === 'angry' ? -0.24 : (expr === 'curious' && i === 1 ? 0.22 : 0.04))
    );
  }

  // Facial Morph Targets (Visemes + Emotional Blend Shapes)
  const inf = k.headMesh.morphTargetInfluences;
  if (inf) {
    const vis = P.visemes || { aa: clamp(P.mouth || 0) * 0.85, oh: clamp(P.mouth || 0) * 0.15, ee: 0, mm: 0 };
    inf[0] = clamp(vis.aa + (expr === 'surprised' && (P.mouth || 0) < 0.08 ? 0.35 : 0), 0, 1);
    inf[1] = clamp(vis.oh + (expr === 'surprised' && (P.mouth || 0) < 0.08 ? 0.55 : 0), 0, 1);
    inf[2] = clamp(vis.ee, 0, 1);
    inf[3] = clamp(vis.mm, 0, 1);

    const talkDamp = 1.0 - clamp((vis.aa + vis.oh) * 0.55, 0, 0.65);
    const tgtSmile = (expr === 'happy' ? 0.68 : (expr === 'excited' ? 0.92 : (expr === 'curious' ? 0.22 : 0))) * talkDamp;
    const tgtSad = (expr === 'sad' || expr === 'sleepy') ? 0.72 : 0;
    const tgtSurp = expr === 'surprised' ? 0.75 : 0;
    const tgtAngry = expr === 'angry' ? 0.80 : 0;

    // Smooth expression transition
    k.smoothExpr.smile = lerp(k.smoothExpr.smile, tgtSmile, 0.28);
    k.smoothExpr.sad = lerp(k.smoothExpr.sad, tgtSad, 0.28);
    k.smoothExpr.surp = lerp(k.smoothExpr.surp, tgtSurp, 0.28);
    k.smoothExpr.angry = lerp(k.smoothExpr.angry, tgtAngry, 0.28);

    inf[4] = k.smoothExpr.smile;
    inf[5] = k.smoothExpr.sad;
    inf[6] = k.smoothExpr.surp;
    inf[7] = k.smoothExpr.angry;

    // Move inner lower teeth & tongue in sync with jaw open!
    k.lowerJawOral.position.y = -(inf[0] * 0.045 + inf[1] * 0.025 + inf[6] * 0.022);
  }

  // Headwear visibility
  Object.values(k.hats).forEach(h => { h.visible = false; });
  k.hairGrp.visible = true;
  const activeHat = (P.hat && P.hat !== 'none') ? P.hat : k.defaultHat;
  if (activeHat && k.hats[activeHat]) {
    k.hats[activeHat].visible = true;
    if (activeHat === 'hijab') k.hairGrp.visible = false;
  }
}

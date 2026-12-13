const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

function hexToRgb(hex) {
  const h = (hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => clamp(Math.round(v + amt * 255), 0, 255);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function drawCapsule(ctx, x1, y1, x2, y2, r, fill, stroke = null, lw = 2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI / 2, -Math.PI / 2);
  ctx.arc(len, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.restore();
}

export function computeSpeechVisemes2D(speechText, speechProg, env) {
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

export function buildCharacter2D(o = {}, idxSeed = 0) {
  const isGirl = o.gender === 'female';
  const age = o.age || 'teen';
  const role = (o.role || o.outfit || 'casual').toLowerCase();
  const hairPool = isGirl
    ? ['bob', 'ponytail', 'wavy', 'bun', 'twin_buns']
    : ['short_parted', 'spiky', 'slick_back', 'short_parted'];
  return {
    gender: isGirl ? 'female' : 'male',
    isGirl,
    age,
    role,
    build: (o.build || 'normal').toLowerCase(),
    skin: o.skin || ['#f7ceb2', '#edb996', '#dfa37c', '#c6865e'][idxSeed % 4],
    hair: o.hair || (age === 'elder' ? '#cbd5e1' : ['#261a15', '#17181f', '#4a2f21', '#633c24'][idxSeed % 4]),
    shirt: o.shirt || ['#2563eb', '#e11d48', '#0d9488', '#7c3aed', '#ea580c'][idxSeed % 5],
    pants: o.pants || ['#1e293b', '#334155', '#1e3a5f', '#27272a'][idxSeed % 4],
    shoe: o.shoe || ((role === 'formal' || role === 'formal_suit' || role === 'teacher' || role === 'school' || role === 'student') ? '#1e293b' : '#f8fafc'),
    tie: o.tie || (age === 'kid' ? '#dc2626' : '#1d4ed8'),
    hairStyle: o.hair_style || hairPool[idxSeed % hairPool.length],
    eyeCol: o.eyeCol || ['#3b2314', '#1e3a5f', '#2d5a43', '#5c341e'][idxSeed % 4],
    glasses: !!o.glasses || age === 'elder',
    beard: !!o.beard && !isGirl && age !== 'kid',
    defaultHat: (role === 'engineer' || role === 'worker') && !o.hat ? 'hardhat' : (o.hat || 'none'),
    hijabColor: o.hijab_color || '#f472b6',
    seed: idxSeed * 1.17,
  };
}

// Draw full articulated 2D vector character grounded at (cx, groundY)
export function drawCharacter2D(ctx, ch, P, t, cx, groundY, pxPerUnit = 260) {
  const ageScale = ch.age === 'baby' ? 0.58 : (ch.age === 'kid' ? 0.78 : (ch.age === 'teen' ? 0.96 : (ch.age === 'elder' ? 1.02 : 1.06)));
  const sc = pxPerUnit * ageScale * (P.s === undefined ? 1 : P.s);
  const wMul = ch.build === 'fat' || ch.build === 'gendut' ? 1.20 : (ch.build === 'chubby' ? 1.10 : (ch.build === 'slim' || ch.build === 'kurus' ? 0.90 : 1.0));

  const wa = P.walkAmt || 0;
  const ph = P.walk || 0;
  const facing = (P.ry || 0) >= 0 ? 1 : -1;
  const breath = Math.sin(t * 2.0 + ch.seed) * 0.010;
  const walkBounce = (Math.abs(Math.sin(ph)) - 0.35) * 0.035 * wa;
  const sitDrop = P.sit ? 0.24 : 0;
  const jumpY = Math.max(0, P.y || 0);

  const isLabCoat = ch.role === 'doctor' || ch.role === 'scientist';
  const isFormal = ch.role === 'formal' || ch.role === 'formal_suit' || ch.role === 'teacher';
  const isSchool = ch.role === 'school' || ch.role === 'student';
  const isEngineer = ch.role === 'engineer' || ch.role === 'worker';

  const skinDark = shadeHex(ch.skin, -0.09);
  const hairDark = shadeHex(ch.hair, -0.10);
  const shirtCol = isSchool ? '#f8fafc' : (isLabCoat ? '#f8fafc' : ch.shirt);
  const shirtDark = shadeHex(shirtCol, -0.10);
  const innerCol = isFormal ? '#f8fafc' : ch.shirt;
  const pantsDark = shadeHex(ch.pants, -0.10);
  const coatCol = '#f8fafc';
  const coatDark = '#e2e8f0';

  ctx.save();
  ctx.translate(cx, groundY - jumpY * sc);

  // Soft ground contact shadow
  ctx.save();
  const shScale = clamp(1 - jumpY * 0.45, 0.45, 1.0);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 0.34 * sc * shScale * wMul, 0.065 * sc * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.scale(sc, sc);

  // Chibi / Caricature proportions (Big Head, Small Cute Body; feet touch y = 0!)
  const legLen = ch.age === 'kid' ? 0.30 : (ch.age === 'teen' ? 0.35 : 0.38);
  const torsoH = ch.age === 'kid' ? 0.28 : (ch.age === 'teen' ? 0.33 : 0.36);
  const hipY = -legLen - 0.04 + walkBounce + sitDrop - (P.bounce || 0);

  const thighL = legLen * 0.50;
  const shinL = legLen * 0.48;
  const upperArmL = torsoH * 0.50;
  const foreArmL = torsoH * 0.48;
  const shoulderW = (ch.isGirl ? 0.145 : 0.165) * wMul;
  const waistW = (ch.isGirl ? 0.115 : 0.125) * wMul;
  const hipW = (ch.isGirl ? 0.140 : 0.135) * wMul;

  const drawLeg = (side, hipAng, kneeAng, isBack) => {
    const hx = side * 0.088 * wMul;
    const hy = hipY;
    const kx = hx + Math.sin(hipAng) * thighL;
    const ky = hy + Math.cos(hipAng) * thighL;
    const fx = kx + Math.sin(hipAng - kneeAng) * shinL;
    const fy = ky + Math.cos(hipAng - kneeAng) * shinL;

    const pCol = isBack ? pantsDark : ch.pants;
    drawCapsule(ctx, hx, hy, kx, ky, 0.064 * wMul, pCol);
    drawCapsule(ctx, kx, ky, fx, fy, 0.054, pCol);

    // Sculpted 2D Sneaker / Dress Shoe
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(-(hipAng - kneeAng) * 0.35);
    ctx.fillStyle = ch.shoe;
    ctx.beginPath();
    ctx.roundRect(-0.055, -0.025, 0.155 * facing, 0.065, 0.028);
    ctx.fill();
    ctx.fillStyle = isFormal || isSchool ? '#0f172a' : '#e2e8f0';
    ctx.beginPath();
    ctx.roundRect(-0.055, 0.025, 0.155 * facing, 0.024, 0.012);
    ctx.fill();
    ctx.restore();
  };

  const drawArm = (side, aPair, elbowBend, isBack) => {
    const sx = side * shoulderW;
    const sy = hipY - torsoH * 0.86;
    const pitch = aPair[0] || 0;
    const splay = aPair[1] || 0.14;
    // Map 3D action angles cleanly into expressive 2D arm angles
    const uAng = side * (splay * 0.72 + 0.10) + Math.sin(pitch) * 0.32 * facing;
    const ex = sx + Math.sin(uAng) * upperArmL;
    const ey = sy + Math.cos(uAng) * upperArmL;
    const fAng = uAng + side * (elbowBend * 0.58) - pitch * 0.42 * facing;
    const wx = ex + Math.sin(fAng) * foreArmL;
    const wy = ey + Math.cos(fAng) * foreArmL;

    const skinC = isBack ? skinDark : ch.skin;
    const slvC = isBack ? shirtDark : (isLabCoat ? coatCol : (isFormal ? ch.shirt : shirtCol));
    const fullSleeve = isLabCoat || isFormal || isEngineer || ch.role === 'hoodie';

    // Upper arm (always sleeved)
    drawCapsule(ctx, sx, sy, ex, ey, 0.050, ch.role === 'sport' ? skinC : slvC);
    // Forearm (sleeved or bare skin)
    drawCapsule(ctx, ex, ey, wx, wy, 0.041, fullSleeve ? slvC : skinC);
    if (fullSleeve) {
      drawCapsule(ctx, ex, ey, lerp(ex, wx, 0.15), lerp(ey, wy, 0.15), 0.044, slvC);
    }

    // Expressive 2D Hand + Thumb + Pointing Finger
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(-fAng);
    ctx.fillStyle = skinC;
    ctx.beginPath();
    ctx.arc(0, 0.026, 0.042, 0, Math.PI * 2);
    ctx.fill();
    // Thumb
    ctx.beginPath();
    ctx.ellipse(-side * 0.032, 0.022, 0.014, 0.028, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
    // Pointing / waving fingers
    if (side === 1 && (P.ikTargetR || (P.fR && P.fR[1] === 0 && P.fR[2] > 0.5))) {
      drawCapsule(ctx, 0, 0.035, 0, 0.095, 0.012, skinC);
    }
    ctx.restore();
  };

  // Leg angles from walk cycle
  const strideR = Math.sin(ph) * 0.55 * wa;
  const strideL = -Math.sin(ph) * 0.55 * wa;
  const kneeR = Math.max(0, -Math.cos(ph)) * 0.52 * wa + (P.sit ? 1.15 : 0);
  const kneeL = Math.max(0, Math.cos(ph)) * 0.52 * wa + (P.sit ? 1.15 : 0);
  const hipAngR = strideR + (P.sit ? -1.15 : 0);
  const hipAngL = strideL + (P.sit ? -1.15 : 0);

  // 1. Back Arm & Legs
  drawArm(-1, P.aL || [0, 0.12], P.eL || 0.24, true);
  drawLeg(-1, hipAngL, kneeL, true);
  drawLeg(1, hipAngR, kneeR, false);

  // 2. Sculpted Torso + Role Outfits (with breathing + lean)
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate((P.lean || 0) + (ch.age === 'elder' ? 0.05 : 0));
  ctx.scale(1 + breath, 1 - breath * 0.4);

  // Pelvis trousers block
  ctx.fillStyle = ch.pants;
  ctx.beginPath();
  ctx.ellipse(0, 0.01, hipW, 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main tailored torso silhouette
  ctx.fillStyle = isLabCoat || isFormal ? innerCol : shirtCol;
  ctx.beginPath();
  ctx.moveTo(-hipW * 0.92, 0);
  ctx.quadraticCurveTo(-waistW, -torsoH * 0.35, -shoulderW, -torsoH * 0.88);
  ctx.quadraticCurveTo(0, -torsoH * 1.04, shoulderW, -torsoH * 0.88);
  ctx.quadraticCurveTo(waistW, -torsoH * 0.35, hipW * 0.92, 0);
  ctx.closePath();
  ctx.fill();

  // Subtle cel-shading highlight on torso
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.ellipse(-shoulderW * 0.32, -torsoH * 0.55, shoulderW * 0.35, torsoH * 0.34, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Belt
  if (!isLabCoat && ch.role !== 'robe' && ch.role !== 'hoodie') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-waistW * 0.96, -0.055, waistW * 1.92, 0.042);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.roundRect(-0.028, -0.058, 0.056, 0.048, 0.008);
    ctx.fill();
  }

  // White collar
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-0.075, -torsoH * 0.95);
  ctx.lineTo(0, -torsoH * 0.83);
  ctx.lineTo(0.075, -torsoH * 0.95);
  ctx.closePath();
  ctx.fill();

  // Role-specific outfit details
  if (isLabCoat) {
    // Open-front white lab coat panels
    for (const s of [-1, 1]) {
      ctx.fillStyle = coatCol;
      ctx.strokeStyle = coatDark;
      ctx.lineWidth = 0.008;
      ctx.beginPath();
      ctx.moveTo(s * 0.05, -torsoH * 0.94);
      ctx.lineTo(s * shoulderW * 1.04, -torsoH * 0.88);
      ctx.lineTo(s * hipW * 1.24, 0.22);
      ctx.lineTo(s * 0.055, 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // ID Badge + Pocket
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-0.115, -torsoH * 0.64, 0.058, 0.068);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-0.11, -torsoH * 0.66, 0.048, 0.026);
    if (ch.role === 'doctor') {
      // Stethoscope
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.016;
      ctx.beginPath();
      ctx.moveTo(-0.08, -torsoH * 0.60);
      ctx.quadraticCurveTo(-0.09, -torsoH * 0.94, 0, -torsoH * 0.96);
      ctx.quadraticCurveTo(0.09, -torsoH * 0.94, 0.08, -torsoH * 0.62);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(0.08, -torsoH * 0.60, 0.024, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (isFormal || isSchool) {
    if (isFormal) {
      for (const s of [-1, 1]) {
        ctx.fillStyle = ch.shirt;
        ctx.beginPath();
        ctx.moveTo(s * 0.048, -torsoH * 0.94);
        ctx.lineTo(s * shoulderW * 1.03, -torsoH * 0.88);
        ctx.lineTo(s * hipW * 1.08, 0.06);
        ctx.lineTo(s * 0.048, 0.06);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Tie
    ctx.fillStyle = ch.tie;
    ctx.beginPath();
    ctx.moveTo(-0.022, -torsoH * 0.87);
    ctx.lineTo(0.022, -torsoH * 0.87);
    ctx.lineTo(0.028, -torsoH * 0.48);
    ctx.lineTo(0, -torsoH * 0.41);
    ctx.lineTo(-0.028, -torsoH * 0.48);
    ctx.closePath();
    ctx.fill();
    if (isSchool && ch.isGirl) {
      // Pleated school skirt
      ctx.fillStyle = ch.pants;
      ctx.beginPath();
      ctx.moveTo(-waistW * 0.96, -0.02);
      ctx.lineTo(waistW * 0.96, -0.02);
      ctx.lineTo(hipW * 1.38, 0.25);
      ctx.lineTo(-hipW * 1.38, 0.25);
      ctx.closePath();
      ctx.fill();
    }
  } else if (isEngineer) {
    // High-vis orange safety vest with reflective yellow stripes
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(s * 0.045, -torsoH * 0.92);
      ctx.lineTo(s * shoulderW * 0.95, -torsoH * 0.88);
      ctx.lineTo(s * hipW * 1.05, -0.02);
      ctx.lineTo(s * 0.045, -0.02);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(s < 0 ? -waistW * 0.95 : 0.05, -torsoH * 0.42, waistW * 0.85, 0.048);
    }
  }

  // Neck (short & cute for Chibi caricature)
  drawCapsule(ctx, 0, -torsoH * 0.94, 0, -torsoH - 0.06, 0.052, skinDark);

  // 3. Expressive 2D Big-Head Caricature / Chibi Head & Face
  const headR = ch.age === 'kid' ? 0.38 : (ch.age === 'teen' ? 0.36 : 0.35);
  const headY = -torsoH - 0.04 - headR * 0.86;
  ctx.save();
  ctx.translate(0, headY);
  ctx.rotate((P.hz || 0) + Math.sin(t * 1.5 + ch.seed) * 0.02);

  // Back hair layer (ponytail / wavy / bob / masha pigtails)
  const activeHat = (P.hat && P.hat !== 'none') ? P.hat : ch.defaultHat;
  if (activeHat === 'hijab') {
    ctx.fillStyle = shadeHex(ch.hijabColor, -0.08);
    ctx.beginPath();
    ctx.ellipse(0, 0.08, headR * 1.24, headR * 1.48, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (ch.hairStyle === 'bob' || ch.hairStyle === 'wavy') {
    ctx.fillStyle = hairDark;
    ctx.beginPath();
    ctx.ellipse(0, 0.06, headR * 1.20, headR * 1.34, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (ch.hairStyle === 'masha') {
    // Cute twin side-pigtails (Masha style)
    ctx.fillStyle = hairDark;
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(s * headR * 0.98, -headR * 0.15);
      ctx.rotate(s * (-0.35 + Math.sin(t * 3 + ch.seed) * 0.06));
      ctx.beginPath();
      ctx.ellipse(0, headR * 0.42, headR * 0.28, headR * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(0, 0, 0.038, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hairDark;
      ctx.restore();
    }
  } else if (ch.hairStyle === 'ponytail') {
    const tailSway = Math.sin(t * 2.8 + ch.seed) * 0.08;
    ctx.save();
    ctx.translate(-facing * headR * 0.85, -headR * 0.25);
    ctx.rotate(tailSway + facing * 0.35);
    ctx.fillStyle = hairDark;
    ctx.beginPath();
    ctx.ellipse(0, headR * 0.55, headR * 0.36, headR * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(0, 0, 0.036, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (ch.hairStyle === 'bun') {
    ctx.fillStyle = hairDark;
    ctx.beginPath();
    ctx.arc(-facing * headR * 0.55, -headR * 0.82, headR * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else if (ch.hairStyle === 'twin_buns') {
    ctx.fillStyle = hairDark;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * headR * 0.82, -headR * 0.75, headR * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ears
  ctx.fillStyle = skinDark;
  ctx.strokeStyle = 'rgba(30, 27, 24, 0.35)';
  ctx.lineWidth = 0.008;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * headR * 0.96, 0.03, headR * 0.17, headR * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Main Head Silhouette (chubby cartoon cheeks + soft outline)
  ctx.fillStyle = ch.skin;
  ctx.beginPath();
  ctx.ellipse(0, 0.01, headR * 0.98, headR * 1.04, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 27, 24, 0.40)';
  ctx.lineWidth = 0.010;
  ctx.stroke();

  // Warm Cheek Blush
  const cheekGaze = clamp((P.hy || 0) * 0.35, -0.04, 0.04);
  ctx.fillStyle = ch.isGirl || ch.age === 'kid' ? 'rgba(244, 114, 182, 0.30)' : 'rgba(248, 113, 113, 0.18)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cheekGaze + s * headR * 0.54, headR * 0.24, headR * 0.21, headR * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Groomed Beard
  if (ch.beard) {
    ctx.fillStyle = ch.hair;
    ctx.beginPath();
    ctx.arc(cheekGaze, headR * 0.16, headR * 0.86, 0.15, Math.PI - 0.15);
    ctx.quadraticCurveTo(cheekGaze, headR * 0.62, cheekGaze - headR * 0.84, headR * 0.28);
    ctx.fill();
  }

  // Expressive Big Cartoon Eyes (blink + iris + dual catchlights + eyebrows)
  const expr = P.expr || 'happy';
  const blinkPh = (t * 0.85 + ch.seed) % 3.4;
  const blink = blinkPh < 0.13 ? Math.sin((blinkPh / 0.13) * Math.PI) : 0;
  const eyeOpen = clamp((expr === 'sleepy' ? 0.45 : (expr === 'surprised' ? 1.15 : 1.0)) * (1 - blink), 0.08, 1.15);
  const lx = clamp((P.lookX || 0) * 0.5, -0.02, 0.02);
  const ly = clamp((P.lookY || 0) * 0.5, -0.015, 0.015);

  for (const s of [-1, 1]) {
    const ex = cheekGaze + s * headR * 0.35;
    const ey = -headR * 0.02;
    const er = headR * 0.23;

    // Sclera
    ctx.fillStyle = '#fcfbfa';
    ctx.beginPath();
    ctx.ellipse(ex, ey, er, er * 1.12 * eyeOpen, 0, 0, Math.PI * 2);
    ctx.fill();

    if (eyeOpen > 0.22) {
      // Iris & Pupil
      ctx.fillStyle = ch.eyeCol;
      ctx.beginPath();
      ctx.arc(ex + lx, ey + ly, er * 0.66, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex + lx, ey + ly, er * 0.38, 0, Math.PI * 2);
      ctx.fill();
      // Glossy Catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + lx + er * 0.24, ey + ly - er * 0.24, er * 0.21, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + lx - er * 0.18, ey + ly + er * 0.20, er * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }

    // Upper Eyelid / Lash line
    ctx.strokeStyle = '#1e1b18';
    ctx.lineWidth = ch.isGirl || ch.age === 'kid' ? 0.016 : 0.012;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.04, Math.PI + 0.18, -0.18);
    ctx.stroke();

    // Expressive Eyebrow
    const browY = ey - er * (expr === 'surprised' || expr === 'excited' ? 1.85 : (expr === 'angry' ? 1.35 : 1.55));
    const browTilt = expr === 'angry' ? s * 0.22 : (expr === 'sad' || expr === 'sleepy' ? -s * 0.18 : (expr === 'curious' && s === 1 ? -0.18 : 0));
    ctx.save();
    ctx.translate(ex, browY);
    ctx.rotate(browTilt);
    ctx.strokeStyle = ch.hair;
    ctx.lineWidth = ch.isGirl ? 0.016 : 0.022;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-er * 0.85, 0);
    ctx.quadraticCurveTo(0, -0.012, er * 0.85, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Cute Stylized Nose
  ctx.fillStyle = shadeHex(ch.skin, -0.12);
  ctx.beginPath();
  ctx.ellipse(cheekGaze + facing * 0.008, headR * 0.18, 0.022, 0.014, 0, 0, Math.PI * 2);
  ctx.fill();

  // Viseme-Synced Mouth!
  const vis = P.visemes || { aa: clamp(P.mouth || 0) * 0.85, oh: clamp(P.mouth || 0) * 0.15, ee: 0, mm: 0 };
  const openAmt = clamp(vis.aa + vis.oh * 0.8 + vis.ee * 0.45 + (expr === 'surprised' && (P.mouth || 0) < 0.08 ? 0.55 : 0), 0, 1);
  const mx = cheekGaze;
  const my = headR * 0.45;
  if (openAmt > 0.08) {
    const mw = headR * (0.28 + vis.ee * 0.14 - vis.oh * 0.10);
    const mh = headR * (0.10 + openAmt * 0.20);
    ctx.fillStyle = '#58121d';
    ctx.beginPath();
    ctx.ellipse(mx, my, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();
    // Upper teeth
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(mx, my - mh * 0.55, mw * 0.72, mh * 0.28, 0, 0, Math.PI);
    ctx.fill();
    // Tongue
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.ellipse(mx, my + mh * 0.45, mw * 0.58, mh * 0.34, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = ch.isGirl ? '#be123c' : '#7f1d1d';
    ctx.lineWidth = 0.016;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const curve = expr === 'sad' ? -0.028 : (expr === 'happy' || expr === 'excited' ? 0.036 : 0.016);
    ctx.moveTo(mx - headR * 0.22, my);
    ctx.quadraticCurveTo(mx, my + curve, mx + headR * 0.22, my);
    ctx.stroke();
  }

  // Glasses
  if (ch.glasses) {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.013;
    for (const s of [-1, 1]) {
      const gx = cheekGaze + s * headR * 0.34;
      const gy = -headR * 0.02;
      ctx.fillStyle = 'rgba(224, 242, 254, 0.20)';
      ctx.beginPath();
      ctx.arc(gx, gy, headR * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cheekGaze - headR * 0.10, -headR * 0.02);
    ctx.lineTo(cheekGaze + headR * 0.10, -headR * 0.02);
    ctx.stroke();
  }

  // Front Hair / Hijab / Hat Layer
  if (activeHat === 'hijab') {
    ctx.fillStyle = ch.hijabColor;
    ctx.beginPath();
    ctx.arc(0, -headR * 0.08, headR * 1.15, Math.PI * 1.05, -Math.PI * 0.05);
    ctx.quadraticCurveTo(headR * 1.18, headR * 0.65, 0, headR * 1.18);
    ctx.quadraticCurveTo(-headR * 1.18, headR * 0.65, -headR * 1.15, -headR * 0.08);
    ctx.closePath();
    // Cut out inner face opening
    ctx.moveTo(headR * 0.78, 0.04);
    ctx.ellipse(0, 0.04, headR * 0.78, headR * 0.86, 0, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    // Face cutout inner frame
    ctx.strokeStyle = shadeHex(ch.hijabColor, -0.16);
    ctx.lineWidth = 0.014;
    ctx.beginPath();
    ctx.ellipse(0, 0.04, headR * 0.78, headR * 0.86, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (ch.hairStyle === 'upin_ipin') {
    // Cute single curly hair strand on top of round head (Upin-Ipin style)
    ctx.strokeStyle = ch.hair;
    ctx.lineWidth = 0.020;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -headR * 0.98);
    ctx.bezierCurveTo(-0.08, -headR * 1.38, 0.12, -headR * 1.38, 0.03, -headR * 1.12);
    ctx.stroke();
  } else if (ch.hairStyle !== 'bald') {
    ctx.fillStyle = ch.hair;
    ctx.beginPath();
    ctx.arc(0, -headR * 0.18, headR * 1.05, Math.PI * 1.04, -Math.PI * 0.04);
    if (ch.hairStyle === 'spiky' || ch.hairStyle === 'conan') {
      // Conan-style anime spiky bangs + side tufts
      ctx.lineTo(headR * 0.72, -headR * 0.62);
      ctx.lineTo(headR * 0.35, -headR * 0.42);
      ctx.lineTo(headR * 0.25, -headR * 0.85);
      ctx.lineTo(0, -headR * 0.42);
      ctx.lineTo(-headR * 0.28, -headR * 0.88);
      ctx.lineTo(-headR * 0.42, -headR * 0.48);
      ctx.lineTo(-headR * 0.78, -headR * 0.66);
    } else if (ch.hairStyle === 'masha') {
      // Cute parted bangs (Masha style)
      ctx.quadraticCurveTo(headR * 0.42, -headR * 0.42, 0, -headR * 0.52);
      ctx.quadraticCurveTo(-headR * 0.42, -headR * 0.42, -headR * 1.05, -headR * 0.18);
    } else {
      // Soft swept bang curve across forehead (Nobita / classic anime)
      ctx.quadraticCurveTo(headR * 0.28, -headR * 0.44, -headR * 0.14, -headR * 0.52);
      ctx.quadraticCurveTo(-headR * 0.65, -headR * 0.60, -headR * 1.05, -headR * 0.18);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Additional Hats (Kopiah, Hardhat, Cap, Crown, Astronaut)
  if (activeHat === 'kopiah') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-headR * 0.82, -headR * 1.32, headR * 1.64, headR * 0.65, 0.04);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-headR * 0.82, -headR * 0.78, headR * 1.64, 0.025);
  } else if (activeHat === 'hardhat' || activeHat === 'cap') {
    ctx.fillStyle = activeHat === 'hardhat' ? '#eab308' : '#ef4444';
    ctx.beginPath();
    ctx.arc(0, -headR * 0.52, headR * 1.04, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-headR * 1.10, -headR * 0.56, headR * 2.28 * (facing > 0 ? 1 : -1) * 0.55 + headR * 1.05, 0.036);
  } else if (activeHat === 'crown') {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(-0.12, -headR * 0.95);
    ctx.lineTo(-0.14, -headR * 1.45);
    ctx.lineTo(-0.05, -headR * 1.15);
    ctx.lineTo(0, -headR * 1.52);
    ctx.lineTo(0.05, -headR * 1.15);
    ctx.lineTo(0.14, -headR * 1.45);
    ctx.lineTo(0.12, -headR * 0.95);
    ctx.closePath();
    ctx.fill();
  } else if (activeHat === 'astronaut') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.arc(0, 0, headR * 1.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore(); // head
  ctx.restore(); // torso

  // 4. Front Arm (drawn over torso for natural depth!)
  drawArm(1, P.aR || [0, 0.12], P.eR || 0.24, false);

  ctx.restore();
}

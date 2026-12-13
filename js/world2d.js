// js/world2d.js — Pure 2D Vector Environments, Weather & FX Engine (1080x1920)
// Layered parallax backgrounds (sky, far, mid, ground, foreground) in Kurzgesagt/Vox style.

function seeded(seed) {
  let s = (seed | 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function skyPalette(setKey, tod) {
  const night = tod === 'night' || setKey === 'space';
  const sunset = tod === 'sunset';
  const morning = tod === 'morning';
  if (setKey === 'space') {
    return { top: '#050816', mid: '#0e1538', bot: '#1b1145', sun: '#a78bfa', isNight: true };
  }
  if (setKey === 'volcano') {
    return { top: '#1c1018', mid: '#451a1d', bot: '#7c2d12', sun: '#fb923c', isNight: night };
  }
  if (night) {
    return { top: '#070b1e', mid: '#131d42', bot: '#1e2f61', sun: '#fef08a', isNight: true };
  }
  if (sunset) {
    return { top: '#311b4e', mid: '#be4b63', bot: '#f97316', sun: '#fde047', isNight: false };
  }
  if (morning) {
    return { top: '#38bdf8', mid: '#bae6fd', bot: '#fef3c7', sun: '#fde047', isNight: false };
  }
  return { top: '#0ea5e9', mid: '#7dd3fc', bot: '#e0f2fe', sun: '#fef08a', isNight: false };
}

function drawSkyAndAtmosphere(ctx, setKey, tod, t, W, H, groundY) {
  const pal = skyPalette(setKey, tod);
  const grad = ctx.createLinearGradient(0, 0, 0, groundY);
  grad.addColorStop(0, pal.top);
  grad.addColorStop(0.55, pal.mid);
  grad.addColorStop(1, pal.bot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, groundY + 40);

  if (pal.isNight) {
    const rng = seeded(42);
    for (let i = 0; i < 65; i++) {
      const sx = rng() * W;
      const sy = rng() * (groundY * 0.78);
      const r = 1.2 + rng() * 2.5;
      const tw = 0.45 + 0.55 * Math.sin(t * 2.4 + i * 1.7);
      ctx.fillStyle = `rgba(255,255,255,${tw.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (setKey !== 'space') {
      // Crescent moon
      ctx.save();
      ctx.fillStyle = '#fef9c3';
      ctx.shadowColor = 'rgba(254, 240, 138, 0.55)';
      ctx.shadowBlur = 40;
      ctx.beginPath();
      ctx.arc(W * 0.8, H * 0.16, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // Sun + soft glow
    const sunX = W * 0.78;
    const sunY = tod === 'sunset' ? groundY * 0.52 : H * 0.17;
    const glow = ctx.createRadialGradient(sunX, sunY, 15, sunX, sunY, 220);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    glow.addColorStop(0.3, 'rgba(253, 224, 71, 0.35)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 220, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
    ctx.fill();

    // Volumetric sunbeams
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 3; i++) {
      const bx = sunX - 180 + i * 120;
      const bGrad = ctx.createLinearGradient(sunX, sunY, bx - 220, groundY);
      bGrad.addColorStop(0, 'rgba(255,255,255,0.12)');
      bGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(sunX - 10, sunY);
      ctx.lineTo(sunX + 20, sunY);
      ctx.lineTo(bx - 60, groundY);
      ctx.lineTo(bx - 240, groundY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Drifting clouds for outdoor scenes
  if (!['space', 'lab', 'science_lab', 'hospital', 'clinic', 'classroom', 'school', 'room', 'studio', 'tech_hub'].includes(setKey)) {
    const cloudCol = setKey === 'volcano' ? 'rgba(68, 64, 60, 0.55)' : pal.isNight ? 'rgba(148, 163, 184, 0.16)' : 'rgba(255, 255, 255, 0.82)';
    ctx.fillStyle = cloudCol;
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 290 + t * (16 + i * 4)) % (W + 320)) - 160;
      const cy = 170 + (i % 3) * 95;
      const sc = 0.8 + (i % 3) * 0.25;
      ctx.beginPath();
      ctx.arc(cx, cy, 34 * sc, 0, Math.PI * 2);
      ctx.arc(cx + 32 * sc, cy - 12 * sc, 42 * sc, 0, Math.PI * 2);
      ctx.arc(cx + 70 * sc, cy - 4 * sc, 32 * sc, 0, Math.PI * 2);
      ctx.arc(cx + 35 * sc, cy + 12 * sc, 30 * sc, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTree2D(ctx, x, y, scale, t, variant = 0, isSnow = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const sway = Math.sin(t * 1.4 + x * 0.01) * 0.03;

  // Trunk
  ctx.fillStyle = '#78350f';
  drawRoundedRect(ctx, -12, -110, 24, 114, 8);
  ctx.fill();

  ctx.rotate(sway);
  if (variant === 1) {
    // Pine tree
    const cols = isSnow ? ['#1e3a5f', '#2563eb', '#e2e8f0'] : ['#14532d', '#15803d', '#22c55e'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = cols[Math.min(i, cols.length - 1)];
      ctx.beginPath();
      ctx.moveTo(0, -250 + i * 42);
      ctx.lineTo(-70 + i * 10, -145 + i * 42);
      ctx.lineTo(70 - i * 10, -145 + i * 42);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Stylized rounded canopy
    ctx.fillStyle = isSnow ? '#cbd5e1' : '#15803d';
    ctx.beginPath();
    ctx.arc(0, -165, 62, 0, Math.PI * 2);
    ctx.arc(-42, -135, 44, 0, Math.PI * 2);
    ctx.arc(42, -135, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isSnow ? '#f8fafc' : '#22c55e';
    ctx.beginPath();
    ctx.arc(-10, -178, 46, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWallClock2D(ctx, cx, cy, r, t) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#78350f';
  ctx.beginPath(); ctx.arc(0, 0, r + 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fefce8';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // Hour ticks
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r - 12), Math.sin(a) * (r - 12));
    ctx.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
    ctx.stroke();
  }
  // Hour hand
  const hAng = -Math.PI / 2 + t * 0.08;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(hAng) * (r * 0.52), Math.sin(hAng) * (r * 0.52)); ctx.stroke();
  // Minute hand
  const mAng = -Math.PI / 2 + t * 0.6;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(mAng) * (r * 0.76), Math.sin(mAng) * (r * 0.76)); ctx.stroke();
  // Sweeping second hand
  const sAng = -Math.PI / 2 + t * Math.PI * 2;
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(sAng) * (r * 0.84), Math.sin(sAng) * (r * 0.84)); ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPottedPlant2D(ctx, x, groundY, scale = 1) {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.scale(scale, scale);
  // Leaves
  ctx.fillStyle = '#15803d';
  for (const ang of [-0.55, -0.2, 0.2, 0.55]) {
    ctx.save();
    ctx.translate(0, -68);
    ctx.rotate(ang);
    ctx.beginPath(); ctx.ellipse(0, -42, 16, 46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#22c55e';
  ctx.beginPath(); ctx.ellipse(0, -112, 16, 42, 0, 0, Math.PI * 2); ctx.fill();
  // Terracotta pot
  ctx.fillStyle = '#c2410c';
  ctx.beginPath();
  ctx.moveTo(-36, -72); ctx.lineTo(36, -72); ctx.lineTo(26, 0); ctx.lineTo(-26, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ea580c';
  drawRoundedRect(ctx, -40, -84, 80, 18, 6); ctx.fill();
  ctx.restore();
}

function drawIndoorRoomBase(ctx, W, H, groundY, wallTop, wallBot, floorTop, floorBot, accentCol, trimCol = 'rgba(0,0,0,0.08)') {
  const ceilY = 235;
  // Ceiling
  ctx.fillStyle = shadeHexSimple(wallTop, -0.14);
  ctx.fillRect(0, 0, W, ceilY);
  // Crown molding
  ctx.fillStyle = accentCol;
  ctx.fillRect(0, ceilY - 16, W, 16);

  // Main wall
  const wg = ctx.createLinearGradient(0, ceilY, 0, groundY);
  wg.addColorStop(0, wallTop);
  wg.addColorStop(1, wallBot);
  ctx.fillStyle = wg;
  ctx.fillRect(0, ceilY, W, groundY - ceilY);

  // Wainscoting lower wall panel (makes room feel cozy & grounded like The Sims)
  const wainY = groundY - 230;
  ctx.fillStyle = trimCol;
  ctx.fillRect(0, wainY, W, 230);
  ctx.fillStyle = accentCol;
  ctx.fillRect(0, wainY - 12, W, 12);
  ctx.fillRect(0, groundY - 22, W, 22);

  // Hanging ceiling pendant lamp
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(W / 2, ceilY); ctx.lineTo(W / 2, ceilY + 95); ctx.stroke();
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 48, ceilY + 135);
  ctx.lineTo(W / 2 - 22, ceilY + 92);
  ctx.lineTo(W / 2 + 22, ceilY + 92);
  ctx.lineTo(W / 2 + 48, ceilY + 135);
  ctx.closePath(); ctx.fill();
  // Warm light cone
  const lg = ctx.createRadialGradient(W / 2, ceilY + 135, 10, W / 2, ceilY + 340, 320);
  lg.addColorStop(0, 'rgba(254, 240, 138, 0.25)');
  lg.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.arc(W / 2, ceilY + 260, 320, 0, Math.PI * 2); ctx.fill();

  // Perspective floor
  const fg = ctx.createLinearGradient(0, groundY, 0, H);
  fg.addColorStop(0, floorTop);
  fg.addColorStop(1, floorBot);
  ctx.fillStyle = fg;
  ctx.fillRect(0, groundY, W, H - groundY);

  // Perspective floor planks/tiles
  ctx.strokeStyle = 'rgba(0,0,0,0.09)';
  ctx.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 120, groundY);
    ctx.lineTo(W / 2 + i * 260, H);
    ctx.stroke();
  }
}

function shadeHexSimple(hex, amt) {
  const h = (hex || '#ffffff').replace('#', '');
  const n = parseInt(h.padEnd(6, '0'), 16);
  const clampC = (v) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  return `rgb(${clampC((n >> 16) & 255)},${clampC((n >> 8) & 255)},${clampC(n & 255)})`;
}

export function drawWorld2D(ctx, setKey, tod, wth, t, xOffset, W, H, customImg = null, camPitch = 0) {
  const key = String(setKey || 'park').toLowerCase();
  const groundY = Math.round(H * 0.73 + camPitch); // ~1402 +/- perspective pitch

  if (customImg && customImg.complete && customImg.naturalWidth > 0) {
    ctx.drawImage(customImg, 0, 0, W, H);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(0, 0, W, H);
    return groundY;
  }

  // Indoor environments (The Sims cozy cutaway style)
  if (key === 'lab' || key === 'science_lab') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#0f172a', '#1e293b', '#334155', '#1e293b', '#0ea5e9', 'rgba(14, 165, 233, 0.08)');
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 90) {
      ctx.beginPath(); ctx.moveTo(x, 235); ctx.lineTo(x, groundY); ctx.stroke();
    }
    for (let y = 235; y < groundY; y += 90) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    // Lab monitor
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, 70, 470, 300, 180, 16); ctx.fill();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 4;
    ctx.beginPath();
    for (let px = 0; px <= 260; px += 8) {
      const py = 560 + Math.sin(px * 0.05 - t * 4) * 30 * Math.sin(px * 0.015);
      if (px === 0) ctx.moveTo(90 + px, py); else ctx.lineTo(90 + px, py);
    }
    ctx.stroke();
    // Periodic table poster on left-mid wall
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, 70, 700, 260, 170, 10); ctx.fill();
    ctx.strokeStyle = '#475569'; ctx.lineWidth = 4; ctx.stroke();
    const ptCols = ['#38bdf8', '#22c55e', '#facc15', '#f43f5e', '#a855f7'];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 8; c++) {
        ctx.fillStyle = ptCols[(r + c) % ptCols.length];
        ctx.fillRect(88 + c * 28, 720 + r * 34, 22, 26);
      }
    }
    // Lab workbench + microscope on left
    ctx.fillStyle = '#475569';
    drawRoundedRect(ctx, 60, groundY - 220, 320, 220, 10); ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(50, groundY - 235, 340, 24);
    // Microscope
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(120, groundY - 255, 65, 20);
    ctx.fillRect(142, groundY - 335, 18, 85);
    ctx.save();
    ctx.translate(160, groundY - 325);
    ctx.rotate(0.35);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-10, -45, 20, 75);
    ctx.restore();
    // Lab cabinet + shelves with bubbling flasks on right
    ctx.fillStyle = '#334155';
    drawRoundedRect(ctx, W - 340, groundY - 360, 270, 360, 12); ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(W - 420, 560, 330, 14);
    const flaskCols = ['#22c55e', '#f43f5e', '#a855f7', '#eab308'];
    for (let i = 0; i < 4; i++) {
      const fx = W - 380 + i * 76;
      ctx.fillStyle = 'rgba(226,232,240,0.22)';
      ctx.beginPath();
      ctx.moveTo(fx - 8, 500); ctx.lineTo(fx + 8, 500);
      ctx.lineTo(fx + 22, 558); ctx.lineTo(fx - 22, 558);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = flaskCols[i];
      ctx.beginPath();
      ctx.moveTo(fx - 14, 532); ctx.lineTo(fx + 14, 532);
      ctx.lineTo(fx + 20, 556); ctx.lineTo(fx - 20, 556);
      ctx.closePath(); ctx.fill();
    }
    drawWallClock2D(ctx, W / 2, 520, 48, t);
    return groundY;
  }

  if (key === 'hospital' || key === 'clinic') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#e0f2fe', '#f0f9ff', '#cbd5e1', '#94a3b8', '#0284c7', 'rgba(2, 132, 199, 0.10)');
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, W / 2 - 80, 460, 160, 160, 28); ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(W / 2 - 16, 490, 32, 100);
    ctx.fillRect(W / 2 - 50, 524, 100, 32);
    // ECG monitor
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, 70, 500, 250, 150, 16); ctx.fill();
    ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 4;
    ctx.beginPath();
    for (let px = 0; px < 210; px += 4) {
      const phase = ((px + t * 90) % 110) / 110;
      let dy = 0;
      if (phase > 0.4 && phase < 0.46) dy = -44;
      else if (phase >= 0.46 && phase < 0.52) dy = 24;
      else if (phase >= 0.52 && phase < 0.58) dy = -12;
      const py = 575 + dy;
      if (px === 0) ctx.moveTo(90 + px, py); else ctx.lineTo(90 + px, py);
    }
    ctx.stroke();
    // Medicine cabinet on left
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, 70, groundY - 420, 220, 420, 12); ctx.fill();
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(92, groundY - 380, 40, 65);
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(148, groundY - 370, 35, 55);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(198, groundY - 385, 42, 70);
    // Patient exam bed on right
    ctx.fillStyle = '#64748b';
    ctx.fillRect(W - 360, groundY - 120, 290, 25);
    ctx.fillRect(W - 340, groundY - 100, 20, 100);
    ctx.fillRect(W - 100, groundY - 100, 20, 100);
    ctx.fillStyle = '#bae6fd';
    drawRoundedRect(ctx, W - 365, groundY - 165, 300, 50, 14); ctx.fill();
    drawWallClock2D(ctx, W - 180, 520, 46, t);
    drawPottedPlant2D(ctx, W - 410, groundY, 0.95);
    return groundY;
  }

  if (key === 'classroom' || key === 'school') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#fef3c7', '#fde68a', '#d97706', '#92400e', '#78350f', 'rgba(120, 53, 15, 0.14)');
    // Window with outdoor trees
    ctx.fillStyle = '#bae6fd';
    drawRoundedRect(ctx, 60, 480, 200, 260, 12); ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.arc(160, 740, 80, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 10; ctx.stroke();
    // Chalkboard
    ctx.fillStyle = '#14532d';
    drawRoundedRect(ctx, 300, 490, 680, 300, 12); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 14; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.80)';
    ctx.font = 'bold 34px Nunito, sans-serif';
    ctx.fillText('E = mc²   •   H₂O   •   ∑ F = m·a', 350, 570);
    // Bulletin board / Wall map below window
    ctx.fillStyle = '#b45309';
    drawRoundedRect(ctx, 60, 800, 200, 160, 10); ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(80, 822, 65, 55);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(160, 832, 75, 65);
    // Tall bookshelf with globe on right
    ctx.fillStyle = '#78350f';
    drawRoundedRect(ctx, W - 260, groundY - 400, 200, 400, 10); ctx.fill();
    ctx.fillStyle = '#451a03';
    ctx.fillRect(W - 242, groundY - 365, 164, 95);
    ctx.fillRect(W - 242, groundY - 245, 164, 95);
    const cbCols = ['#ef4444', '#38bdf8', '#22c55e', '#facc15'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = cbCols[i];
      ctx.fillRect(W - 230 + i * 28, groundY - 350, 20, 76);
    }
    // Globe on top of bookshelf
    ctx.fillStyle = '#0284c7';
    ctx.beginPath(); ctx.arc(W - 160, groundY - 445, 36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.arc(W - 170, groundY - 452, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(W - 165, groundY - 410, 10, 14);
    drawWallClock2D(ctx, 640, 415, 44, t);
    drawPottedPlant2D(ctx, 130, groundY, 1.0);
    return groundY;
  }

  if (key === 'room') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#fef3c7', '#fde68a', '#b45309', '#78350f', '#9a3412', 'rgba(154, 52, 18, 0.15)');

    // Window with curtains & outdoor sky/moon/trees
    const isNight = tod === 'night';
    ctx.fillStyle = isNight ? '#0f172a' : '#7dd3fc';
    drawRoundedRect(ctx, 80, 500, 260, 290, 14); ctx.fill();
    if (isNight) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(250, 575, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(140, 560, 3, 0, Math.PI * 2); ctx.arc(185, 610, 2.5, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.arc(200, 790, 95, Math.PI, 0); ctx.fill();
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.stroke();
    // Window crossbars
    ctx.beginPath(); ctx.moveTo(210, 500); ctx.lineTo(210, 790); ctx.moveTo(80, 645); ctx.lineTo(340, 645); ctx.stroke();
    // Cozy curtains
    ctx.fillStyle = '#e11d48';
    drawRoundedRect(ctx, 68, 492, 52, 310, 12); ctx.fill();
    drawRoundedRect(ctx, 300, 492, 52, 310, 12); ctx.fill();

    // Ticking Wall Clock (centered above bed/scene)
    drawWallClock2D(ctx, 515, 575, 52, t);

    // Tall Wooden Wardrobe (Lemari Pakaian) on the right
    const wx = 755;
    const wy = groundY - 580;
    ctx.fillStyle = '#78350f';
    drawRoundedRect(ctx, wx, wy, 250, 580, 14); ctx.fill();
    ctx.fillStyle = '#92400e';
    drawRoundedRect(ctx, wx + 16, wy + 24, 102, 410, 8); ctx.fill();
    drawRoundedRect(ctx, wx + 132, wy + 24, 102, 410, 8); ctx.fill();
    // Wardrobe bottom drawers
    drawRoundedRect(ctx, wx + 16, wy + 452, 218, 106, 8); ctx.fill();
    // Brass handles
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc(wx + 104, wy + 230, 7, 0, Math.PI * 2); ctx.arc(wx + 146, wy + 230, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(wx + 95, wy + 498, 60, 10);

    // Bookshelf / Nightstand under window on left
    ctx.fillStyle = '#92400e';
    drawRoundedRect(ctx, 75, groundY - 290, 230, 290, 10); ctx.fill();
    ctx.fillStyle = '#451a03';
    ctx.fillRect(92, groundY - 255, 196, 85);
    ctx.fillRect(92, groundY - 145, 196, 85);
    // Colorful books on shelf
    const bCols = ['#ef4444', '#38bdf8', '#22c55e', '#facc15', '#a855f7'];
    for (let b = 0; b < 5; b++) {
      ctx.fillStyle = bCols[b];
      ctx.fillRect(104 + b * 24, groundY - 242, 18, 70);
    }
    // Small nightstand table lamp on top of bookshelf
    ctx.fillStyle = '#fde047';
    ctx.beginPath(); ctx.moveTo(145, groundY - 350); ctx.lineTo(205, groundY - 350); ctx.lineTo(190, groundY - 395); ctx.lineTo(160, groundY - 395); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(171, groundY - 350, 8, 60);

    // Potted plant next to wardrobe
    drawPottedPlant2D(ctx, 695, groundY, 0.95);

    // Cozy Patterned Rug
    ctx.fillStyle = '#e11d48';
    ctx.beginPath(); ctx.ellipse(W / 2, groundY + 135, 360, 78, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fda4af';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(W / 2, groundY + 135, 320, 62, 0, 0, Math.PI * 2); ctx.stroke();
    return groundY;
  }

  if (key === 'studio' || key === 'tech_hub') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#020617', '#0f172a', '#1e293b', '#090d16', '#6366f1');
    // Neon hex/grid accent
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.25)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const rx = 120 + i * 170;
      const ry = 460 + (i % 2) * 70;
      ctx.beginPath();
      for (let a = 0; a < 6; a++) {
        const ang = (a / 6) * Math.PI * 2;
        const px = rx + Math.cos(ang) * 52;
        const py = ry + Math.sin(ang) * 52;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    return groundY;
  }

  // Outdoor environments
  drawSkyAndAtmosphere(ctx, key, tod, t, W, H, groundY);

  if (key === 'space') {
    // Distant ringed planet
    ctx.save();
    ctx.translate(W * 0.24, H * 0.28);
    const pg = ctx.createRadialGradient(-30, -30, 15, 0, 0, 110);
    pg.addColorStop(0, '#c084fc');
    pg.addColorStop(1, '#4c1d95');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(0, 0, 105, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.65)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(0, 0, 175, 34, -0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Alien moon surface ground
    const gg = ctx.createLinearGradient(0, groundY - 40, 0, H);
    gg.addColorStop(0, '#334155');
    gg.addColorStop(1, '#0f172a');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.quadraticCurveTo(W * 0.5, groundY - 55, W, groundY + 10);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    return groundY;
  }

  if (key === 'volcano') {
    // Distant volcanic ridge
    ctx.fillStyle = '#29171c';
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(W * 0.25, groundY - 320);
    ctx.lineTo(W * 0.45, groundY - 120);
    ctx.lineTo(W * 0.72, groundY - 420);
    ctx.lineTo(W * 0.85, groundY - 420);
    ctx.lineTo(W, groundY - 110);
    ctx.lineTo(W, groundY + 40);
    ctx.lineTo(0, groundY + 40);
    ctx.closePath();
    ctx.fill();

    // Glowing crater & lava stream
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(W * 0.75, groundY - 420);
    ctx.quadraticCurveTo(W * 0.71, groundY - 220, W * 0.64, groundY);
    ctx.lineTo(W * 0.68, groundY);
    ctx.quadraticCurveTo(W * 0.74, groundY - 220, W * 0.79, groundY - 420);
    ctx.closePath();
    ctx.fill();

    // Rocky volcanic ground
    const vg = ctx.createLinearGradient(0, groundY, 0, H);
    vg.addColorStop(0, '#44403c');
    vg.addColorStop(1, '#1c1917');
    ctx.fillStyle = vg;
    ctx.fillRect(0, groundY, W, H - groundY);
    return groundY;
  }

  if (key === 'underwater' || key === 'deep_sea' || key === 'seabed') {
    // Deep sea gradient
    const ug = ctx.createLinearGradient(0, 0, 0, H);
    ug.addColorStop(0, '#0284c7');
    ug.addColorStop(0.45, '#0369a1');
    ug.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = ug;
    ctx.fillRect(0, 0, W, H);

    // Underwater sunbeams
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      const rx = 160 + i * 240;
      const rg = ctx.createLinearGradient(rx, 0, rx - 120, groundY);
      rg.addColorStop(0, 'rgba(186, 230, 253, 0.25)');
      rg.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(rx - 30, 0); ctx.lineTo(rx + 60, 0);
      ctx.lineTo(rx - 40, groundY); ctx.lineTo(rx - 180, groundY);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // Seabed sand
    const sg = ctx.createLinearGradient(0, groundY - 25, 0, H);
    sg.addColorStop(0, '#fde68a');
    sg.addColorStop(1, '#b45309');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.quadraticCurveTo(W * 0.35, groundY - 35, W * 0.7, groundY + 10);
    ctx.quadraticCurveTo(W * 0.88, groundY + 30, W, groundY - 15);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();

    // Swaying seaweed clusters
    const weedX = [85, 130, 220, W - 210, W - 140, W - 85];
    for (let i = 0; i < weedX.length; i++) {
      ctx.strokeStyle = i % 2 === 0 ? '#15803d' : '#16a34a';
      ctx.lineWidth = 18; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(weedX[i], groundY + 10);
      const sw = Math.sin(t * 2.2 + i) * 28;
      ctx.quadraticCurveTo(weedX[i] + sw, groundY - 110, weedX[i] - sw * 0.6, groundY - 210 - (i % 2) * 50);
      ctx.stroke();
    }

    // Colorful coral reefs
    const corals = [
      { x: 170, col: '#f43f5e', r: 46 },
      { x: 300, col: '#fb923c', r: 34 },
      { x: W - 270, col: '#a855f7', r: 44 },
      { x: W - 160, col: '#f472b6', r: 38 },
    ];
    for (const c of corals) {
      ctx.fillStyle = c.col;
      ctx.beginPath();
      ctx.arc(c.x, groundY - c.r * 0.4, c.r, Math.PI, 0);
      ctx.arc(c.x - c.r * 0.6, groundY - c.r * 0.2, c.r * 0.6, Math.PI, 0);
      ctx.arc(c.x + c.r * 0.6, groundY - c.r * 0.25, c.r * 0.65, Math.PI, 0);
      ctx.fill();
    }

    // Swimming colorful fish
    const fishCols = ['#facc15', '#fb923c', '#f43f5e', '#38bdf8'];
    for (let i = 0; i < 6; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const fx = ((t * (75 + i * 18) * dir + i * 210) % (W + 160) + (W + 160)) % (W + 160) - 80;
      const fy = 440 + (i % 3) * 180 + Math.sin(t * 3 + i) * 18;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(dir, 1);
      ctx.fillStyle = fishCols[i % fishCols.length];
      ctx.beginPath(); ctx.ellipse(0, 0, 28, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-40, -14); ctx.lineTo(-40, 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(14, -4, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Glowing jellyfish
    const jx = W * 0.78;
    const jy = 560 + Math.sin(t * 1.8) * 28;
    ctx.fillStyle = 'rgba(244, 114, 182, 0.75)';
    ctx.beginPath(); ctx.arc(jx, jy, 42, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.65)';
    ctx.lineWidth = 4;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(jx + k * 14, jy);
      ctx.quadraticCurveTo(jx + k * 14 + Math.sin(t * 4 + k) * 12, jy + 45, jx + k * 12, jy + 85);
      ctx.stroke();
    }

    // Rising bubbles
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.7)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 18; i++) {
      const bx = 90 + ((i * 67) % (W - 180)) + Math.sin(t * 2 + i) * 12;
      const by = groundY - ((t * (90 + (i % 4) * 25) + i * 85) % (groundY - 120));
      ctx.beginPath(); ctx.arc(bx, by, 5 + (i % 4) * 3, 0, Math.PI * 2); ctx.stroke();
    }
    return groundY;
  }

  if (key === 'ocean') {
    const og = ctx.createLinearGradient(0, groundY - 240, 0, groundY + 80);
    og.addColorStop(0, '#0284c7');
    og.addColorStop(1, '#0369a1');
    ctx.fillStyle = og;
    ctx.fillRect(0, groundY - 220, W, 240);

    // Distant tropical island
    ctx.fillStyle = '#15803d';
    ctx.beginPath(); ctx.arc(W * 0.80, groundY - 220, 110, Math.PI, 0); ctx.fill();

    // Animated sailboat on the horizon
    const bx = ((W * 0.22 + t * 22) % (W + 160)) - 80;
    const by = groundY - 175 + Math.sin(t * 2.2) * 4;
    ctx.fillStyle = '#78350f';
    ctx.beginPath(); ctx.moveTo(bx - 36, by); ctx.lineTo(bx + 36, by); ctx.lineTo(bx + 24, by + 18); ctx.lineTo(bx - 24, by + 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.moveTo(bx - 2, by - 58); ctx.lineTo(bx + 32, by - 4); ctx.lineTo(bx - 2, by - 4); ctx.closePath(); ctx.fill();

    // Animated wave crests
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
    ctx.lineWidth = 4;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      const wy = groundY - 155 + r * 52;
      for (let x = 0; x <= W; x += 24) {
        const y = wy + Math.sin(x * 0.02 + t * 2.5 + r) * 8;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Sandy beach foreground
    const sg = ctx.createLinearGradient(0, groundY, 0, H);
    sg.addColorStop(0, '#fde68a');
    sg.addColorStop(1, '#d97706');
    ctx.fillStyle = sg;
    ctx.fillRect(0, groundY, W, H - groundY);

    // Swaying palm tree on left
    ctx.save();
    ctx.translate(105, groundY + 25);
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 22; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(25, -180, 55, -330); ctx.stroke();
    ctx.translate(55, -330);
    ctx.fillStyle = '#16a34a';
    for (const a of [-2.4, -1.7, -0.8, 0.2, 0.9]) {
      ctx.save(); ctx.rotate(a + Math.sin(t * 1.8) * 0.05);
      ctx.beginPath(); ctx.ellipse(52, 0, 58, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Beach umbrella on right
    ctx.fillStyle = '#475569';
    ctx.fillRect(W - 185, groundY - 210, 10, 225);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(W - 180, groundY - 205, 95, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(W - 180, groundY - 205, 50, Math.PI, 0); ctx.fill();
    return groundY;
  }

  if (key === 'desert') {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, groundY - 90);
    ctx.quadraticCurveTo(W * 0.35, groundY - 210, W * 0.7, groundY - 80);
    ctx.quadraticCurveTo(W * 0.88, groundY - 140, W, groundY - 60);
    ctx.lineTo(W, groundY + 20);
    ctx.lineTo(0, groundY + 20);
    ctx.closePath();
    ctx.fill();

    // Distant pyramids
    ctx.fillStyle = '#d97706';
    ctx.beginPath(); ctx.moveTo(W * 0.55, groundY - 60); ctx.lineTo(W * 0.72, groundY - 240); ctx.lineTo(W * 0.88, groundY - 60); ctx.closePath(); ctx.fill();

    const dg = ctx.createLinearGradient(0, groundY, 0, H);
    dg.addColorStop(0, '#fbbf24');
    dg.addColorStop(1, '#b45309');
    ctx.fillStyle = dg;
    ctx.fillRect(0, groundY, W, H - groundY);

    // Saguaro cacti
    for (const cx of [130, W - 135]) {
      ctx.fillStyle = '#15803d';
      drawRoundedRect(ctx, cx - 14, groundY - 170, 28, 175, 12); ctx.fill();
      drawRoundedRect(ctx, cx - 48, groundY - 120, 38, 22, 10); ctx.fill();
      drawRoundedRect(ctx, cx - 48, groundY - 155, 22, 55, 10); ctx.fill();
      drawRoundedRect(ctx, cx + 10, groundY - 100, 38, 22, 10); ctx.fill();
      drawRoundedRect(ctx, cx + 26, groundY - 140, 22, 60, 10); ctx.fill();
    }
    return groundY;
  }

  if (key === 'town' || key === 'city') {
    // Far skyline silhouette
    ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
    for (let i = 0; i < 10; i++) {
      ctx.fillRect(i * 115 - 10, groundY - 360 - (i % 3) * 110, 95, 360 + (i % 3) * 110);
    }
    // Midground buildings with shop awnings
    const bCols = ['#334155', '#475569', '#1e293b', '#3b4f6b'];
    const rng = seeded(99);
    for (let i = 0; i < 9; i++) {
      const bw = 110 + (i % 3) * 35;
      const bh = 240 + rng() * 320;
      const bx = i * 125 - 20 + (xOffset || 0) * 0.15;
      ctx.fillStyle = bCols[i % bCols.length];
      ctx.fillRect(bx, groundY - bh, bw, bh);
      // Lit windows
      ctx.fillStyle = tod === 'night' || tod === 'sunset' ? '#fde047' : 'rgba(224, 242, 254, 0.55)';
      for (let wy = groundY - bh + 24; wy < groundY - 65; wy += 38) {
        for (let wx = bx + 16; wx < bx + bw - 22; wx += 28) {
          ctx.fillRect(wx, wy, 14, 20);
        }
      }
      // Colorful shop awning on ground floor
      if (i % 2 === 0) {
        ctx.fillStyle = i % 4 === 0 ? '#e11d48' : '#0284c7';
        drawRoundedRect(ctx, bx + 8, groundY - 58, bw - 16, 22, 6); ctx.fill();
      }
    }
    // Streetlights along sidewalk
    for (const lx of [140, 540, 940]) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(lx - 4, groundY - 220, 8, 220);
      ctx.fillRect(lx - 4, groundY - 220, 42, 8);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(lx + 34, groundY - 206, 12, 0, Math.PI * 2); ctx.fill();
      const lg = ctx.createRadialGradient(lx + 34, groundY - 206, 5, lx + 34, groundY - 120, 120);
      lg.addColorStop(0, 'rgba(254, 240, 138, 0.35)');
      lg.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(lx + 34, groundY - 120, 120, 0, Math.PI * 2); ctx.fill();
    }
    // Roadside trees
    drawTree2D(ctx, 75, groundY - 8, 0.55, t, 0, false);
    drawTree2D(ctx, W - 75, groundY - 8, 0.58, t, 0, false);

    // Asphalt road + sidewalk + crosswalk
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, groundY - 14, W, 34);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, groundY + 20, W, H - groundY);
    // Zebra crosswalk on left
    ctx.fillStyle = 'rgba(248, 250, 252, 0.55)';
    for (let z = 0; z < 4; z++) {
      ctx.fillRect(80, groundY + 45 + z * 45, 110, 22);
    }
    ctx.fillStyle = '#facc15';
    for (let x = 220; x < W; x += 140) {
      ctx.fillRect(x, groundY + 130, 80, 12);
    }
    // Passing background car
    const carX = ((t * 180) % (W + 260)) - 130;
    ctx.fillStyle = '#38bdf8';
    drawRoundedRect(ctx, carX, groundY + 38, 120, 42, 12); ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(carX + 26, groundY + 82, 16, 0, Math.PI * 2); ctx.arc(carX + 94, groundY + 82, 16, 0, Math.PI * 2); ctx.fill();
    return groundY;
  }

  if (key === 'track') {
    // Stadium bleachers + scoreboard
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, groundY - 190, W, 130);
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, W / 2 - 140, groundY - 290, 280, 90, 10); ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 28px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STADION 2D • LIVE', W / 2, groundY - 235);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, groundY - 60, W, 70);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, groundY, W, H - groundY);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    for (let l = 1; l <= 4; l++) {
      const ly = groundY + l * 90;
      ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(W, ly); ctx.stroke();
    }
    return groundY;
  }

  if (key === 'stage' || key === 'history') {
    // Classical pillars & velvet curtains
    drawIndoorRoomBase(ctx, W, H, groundY, '#451a03', '#78350f', '#92400e', '#451a03', '#fbbf24', 'rgba(251, 191, 36, 0.12)');
    ctx.fillStyle = '#e7e5e4';
    for (const px of [150, W - 200]) {
      ctx.fillRect(px, 320, 50, groundY - 320);
      ctx.fillStyle = '#d6d3d1';
      ctx.fillRect(px - 10, 305, 70, 25);
      ctx.fillRect(px - 10, groundY - 25, 70, 25);
      ctx.fillStyle = '#e7e5e4';
    }
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 235, 110, groundY - 235);
    ctx.fillRect(W - 110, 235, 110, groundY - 235);
    return groundY;
  }

  // Default: park / forest / snow
  const isSnow = key === 'snow';
  const isForest = key === 'forest';

  // Far mountains / hills
  ctx.fillStyle = isSnow ? '#94a3b8' : isForest ? '#1e3a2f' : '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(W * 0.22, groundY - 260);
  ctx.lineTo(W * 0.48, groundY - 120);
  ctx.lineTo(W * 0.78, groundY - 310);
  ctx.lineTo(W, groundY - 140);
  ctx.lineTo(W, groundY);
  ctx.closePath();
  ctx.fill();

  // Mid rolling hill
  ctx.fillStyle = isSnow ? '#e2e8f0' : isForest ? '#166534' : '#4ade80';
  ctx.beginPath();
  ctx.moveTo(0, groundY - 50);
  ctx.quadraticCurveTo(W * 0.3, groundY - 150, W * 0.65, groundY - 65);
  ctx.quadraticCurveTo(W * 0.85, groundY - 30, W, groundY - 95);
  ctx.lineTo(W, groundY + 20);
  ctx.lineTo(0, groundY + 20);
  ctx.closePath();
  ctx.fill();

  // Trees
  const treeCount = isForest ? 7 : 4;
  for (let i = 0; i < treeCount; i++) {
    const tx = 110 + i * (W / treeCount) + (xOffset || 0) * 0.2;
    const ty = groundY - 25 + (i % 2) * 14;
    drawTree2D(ctx, tx, ty, 0.85 + (i % 3) * 0.16, t, isForest || isSnow ? 1 : i % 2, isSnow);
  }

  // Foreground grass/snow ground
  const fg = ctx.createLinearGradient(0, groundY, 0, H);
  if (isSnow) {
    fg.addColorStop(0, '#f8fafc');
    fg.addColorStop(1, '#cbd5e1');
  } else {
    fg.addColorStop(0, '#22c55e');
    fg.addColorStop(1, '#15803d');
  }
  ctx.fillStyle = fg;
  ctx.fillRect(0, groundY, W, H - groundY);

  // Park pathway
  if (!isForest && !isSnow) {
    ctx.fillStyle = '#e7e5e4';
    ctx.beginPath();
    ctx.moveTo(W * 0.35, groundY);
    ctx.lineTo(W * 0.65, groundY);
    ctx.lineTo(W * 0.85, H);
    ctx.lineTo(W * 0.15, H);
    ctx.closePath();
    ctx.fill();
  }

  return groundY;
}

export function drawSceneAnim2D(ctx, animKey, u, t, W, H, groundY) {
  const key = String(animKey || '').toLowerCase();
  if (!key || key === 'none') return;
  const cx = W * 0.5;

  if (key.includes('building') || key.includes('construct')) {
    const p = Math.min(1, Math.max(0.05, u));
    const maxFloors = 6;
    const floorH = 115;
    const bW = 340;
    const bx = cx - bW / 2 - 40;

    // Concrete foundation slab
    ctx.fillStyle = '#64748b';
    drawRoundedRect(ctx, bx - 25, groundY - 28, bW + 50, 36, 8); ctx.fill();

    // Tower Crane on the right
    const craneX = bx + bW + 115;
    const craneH = Math.max(380, p * maxFloors * floorH + 170);
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 10;
    ctx.strokeRect(craneX - 18, groundY - craneH, 36, craneH);
    // Crane jib arm
    ctx.fillStyle = '#facc15';
    ctx.fillRect(craneX - 280, groundY - craneH - 12, 340, 20);
    // Counterweight
    ctx.fillStyle = '#475569';
    ctx.fillRect(craneX + 20, groundY - craneH - 22, 48, 36);
    // Hanging cable + steel beam
    const hookX = craneX - 160 + Math.sin(t * 2) * 35;
    const hookY = groundY - p * maxFloors * floorH - 70;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(hookX, groundY - craneH + 8); ctx.lineTo(hookX, hookY); ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.fillRect(hookX - 45, hookY, 90, 14);

    // Floors rising progressively with u
    const curFloors = p * maxFloors;
    const fullFloors = Math.floor(curFloors);
    const frac = curFloors - fullFloors;

    for (let f = 0; f < Math.min(maxFloors, fullFloors + 1); f++) {
      const fy = groundY - 28 - (f + 1) * floorH;
      const isFinished = f < fullFloors || p > 0.92;
      if (isFinished) {
        // Finished glass & concrete floor
        ctx.fillStyle = f % 2 === 0 ? '#1e293b' : '#334155';
        ctx.fillRect(bx, fy, bW, floorH);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.strokeRect(bx, fy, bW, floorH);
        // Lit windows
        for (let w = 0; w < 4; w++) {
          ctx.fillStyle = p > 0.85 ? '#fef08a' : '#7dd3fc';
          drawRoundedRect(ctx, bx + 26 + w * 76, fy + 22, 52, 68, 6); ctx.fill();
        }
      } else {
        // Steel girder frame under construction
        const hGrow = floorH * Math.max(0.2, frac);
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 8;
        ctx.strokeRect(bx + 6, groundY - 28 - f * floorH - hGrow, bW - 12, hGrow);
        ctx.beginPath();
        ctx.moveTo(bx + 6, groundY - 28 - f * floorH);
        ctx.lineTo(bx + bW - 6, groundY - 28 - f * floorH - hGrow);
        ctx.stroke();
      }
    }
    // Rooftop spire when >= 85%, resting flush on top completed floor
    if (p >= 0.85 && fullFloors > 0) {
      const topY = groundY - 28 - fullFloors * floorH;
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(bx + bW * 0.25, topY - 36, bW * 0.5, 36);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(bx + bW * 0.5 - 5, topY - 110, 10, 74);
    }
    return;
  }

  if (key.includes('plant') || key.includes('tree') || key.includes('grow')) {
    const p = Math.min(1, Math.max(0.05, u));
    // Rich soil cross-section mound
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 45, 290, 95, 0, 0, Math.PI * 2);
    ctx.fill();

    // Growing underground roots
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    for (let r = -2; r <= 2; r++) {
      const rLen = 40 + p * 95;
      ctx.beginPath();
      ctx.moveTo(cx, groundY + 15);
      ctx.quadraticCurveTo(cx + r * 32, groundY + 15 + rLen * 0.5, cx + r * 55 * p, groundY + 15 + rLen);
      ctx.stroke();
    }

    // Seed at base
    if (p < 0.35) {
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath(); ctx.ellipse(cx, groundY + 10, 22, 30, 0.2, 0, Math.PI * 2); ctx.fill();
    }

    // Growing stem / trunk
    const stemH = p * 560;
    const stemW = 14 + p * 44;
    ctx.fillStyle = p > 0.45 ? '#78350f' : '#16a34a';
    drawRoundedRect(ctx, cx - stemW / 2, groundY + 10 - stemH, stemW, stemH + 10, stemW * 0.35);
    ctx.fill();

    // Sprout leaves (early) or lush canopy (late)
    const topY = groundY + 10 - stemH;
    if (p < 0.45) {
      const ls = Math.min(1, p * 3);
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.ellipse(cx - 38 * ls, topY, 42 * ls, 20 * ls, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 38 * ls, topY, 42 * ls, 20 * ls, 0.4, 0, Math.PI * 2); ctx.fill();
    } else {
      const cScale = (p - 0.35) / 0.65;
      ctx.fillStyle = '#15803d';
      ctx.beginPath(); ctx.arc(cx, topY - 40 * cScale, 155 * cScale, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx - 105 * cScale, topY + 25 * cScale, 110 * cScale, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 105 * cScale, topY + 25 * cScale, 110 * cScale, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.arc(cx - 25 * cScale, topY - 70 * cScale, 115 * cScale, 0, Math.PI * 2); ctx.fill();

      // Blooming red fruits/flowers when mature
      if (p > 0.72) {
        const fScale = Math.min(1, (p - 0.72) * 3.6);
        const fruits = [[-70, -30], [65, -45], [0, -105], [-95, 35], [85, 30]];
        for (const [fx, fy] of fruits) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath(); ctx.arc(cx + fx * cScale, topY + fy * cScale, 18 * fScale, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    return;
  }
}

export function drawWeather2D(ctx, wth, t, W, H) {
  const w = String(wth || 'clear').toLowerCase();
  if (w === 'clear' || w === 'none') return;

  const rng = seeded(777);
  if (w === 'rain' || w === 'storm') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 90; i++) {
      const rx = (rng() * W + t * 240) % W;
      const ry = (rng() * H + t * 1350) % H;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 36);
      ctx.stroke();
    }
    if (w === 'storm' && Math.sin(t * 7.3) > 0.94) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, 0, W, H);
    }
  } else if (w === 'snow') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 70; i++) {
      const sx = (rng() * W + Math.sin(t * 1.5 + i) * 35) % W;
      const sy = (rng() * H + t * (120 + rng() * 90)) % H;
      const r = 3 + rng() * 4;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (w === 'leaves' || w === 'autumn') {
    const cols = ['#f97316', '#eab308', '#ef4444'];
    for (let i = 0; i < 24; i++) {
      const lx = (rng() * W + t * 90 + Math.sin(t * 2 + i) * 40) % W;
      const ly = (rng() * H + t * 160) % H;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(t * 2 + i);
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (w === 'dust' || w === 'embers' || w === 'volcano') {
    for (let i = 0; i < 45; i++) {
      const ex = (rng() * W + Math.sin(t * 2 + i) * 30) % W;
      const ey = H - ((rng() * H + t * (140 + rng() * 110)) % H);
      ctx.fillStyle = w === 'dust' ? 'rgba(253, 224, 71, 0.38)' : 'rgba(251, 146, 60, 0.78)';
      ctx.beginPath();
      ctx.arc(ex, ey, 2.5 + rng() * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawFX2D(ctx, fx, t0, t, W, H) {
  if (!fx || fx === 'none') return;
  const lt = Math.max(0, t - t0);
  const f = String(fx).toLowerCase();
  const rng = seeded(321);

  if (f === 'confetti') {
    const cols = ['#f43f5e', '#38bdf8', '#facc15', '#4ade80', '#a855f7'];
    for (let i = 0; i < 48; i++) {
      const cx = (rng() * W + Math.sin(lt * 3 + i) * 35) % W;
      const cy = ((rng() * 500) + lt * (260 + rng() * 140)) % H;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(lt * 5 + i);
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(-8, -5, 16, 10);
      ctx.restore();
    }
  } else if (f === 'sparkles' || f === 'magic') {
    for (let i = 0; i < 28; i++) {
      const sx = W * 0.15 + rng() * W * 0.7;
      const sy = H * 0.25 + rng() * H * 0.5;
      const pulse = Math.max(0, Math.sin(lt * 4 + i * 0.8));
      const r = 14 * pulse;
      if (r < 1) continue;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.88)';
      ctx.beginPath();
      ctx.moveTo(0, -r); ctx.lineTo(r * 0.25, -r * 0.25);
      ctx.lineTo(r, 0); ctx.lineTo(r * 0.25, r * 0.25);
      ctx.lineTo(0, r); ctx.lineTo(-r * 0.25, r * 0.25);
      ctx.lineTo(-r, 0); ctx.lineTo(-r * 0.25, -r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else if (f === 'hearts') {
    for (let i = 0; i < 16; i++) {
      const hx = W * 0.2 + rng() * W * 0.6 + Math.sin(lt * 2 + i) * 20;
      const hy = H * 0.75 - ((lt * 180 + i * 70) % (H * 0.55));
      ctx.save();
      ctx.translate(hx, hy);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.82)';
      ctx.beginPath();
      ctx.arc(-8, -4, 9, 0, Math.PI * 2);
      ctx.arc(8, -4, 9, 0, Math.PI * 2);
      ctx.moveTo(-16, 0);
      ctx.lineTo(0, 18);
      ctx.lineTo(16, 0);
      ctx.fill();
      ctx.restore();
    }
  } else if (f === 'shockwave') {
    const prog = (lt * 0.9) % 1;
    ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - prog).toFixed(2)})`;
    ctx.lineWidth = 8 * (1 - prog);
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.55, 60 + prog * 480, 0, Math.PI * 2);
    ctx.stroke();
  }
}

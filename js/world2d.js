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

function drawIndoorRoomBase(ctx, W, H, groundY, wallTop, wallBot, floorTop, floorBot, accentCol) {
  const wg = ctx.createLinearGradient(0, 0, 0, groundY);
  wg.addColorStop(0, wallTop);
  wg.addColorStop(1, wallBot);
  ctx.fillStyle = wg;
  ctx.fillRect(0, 0, W, groundY);

  // Subtle wall baseboard
  ctx.fillStyle = accentCol;
  ctx.fillRect(0, groundY - 22, W, 22);

  // Perspective floor
  const fg = ctx.createLinearGradient(0, groundY, 0, H);
  fg.addColorStop(0, floorTop);
  fg.addColorStop(1, floorBot);
  ctx.fillStyle = fg;
  ctx.fillRect(0, groundY, W, H - groundY);

  // Perspective floor planks/tiles
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 120, groundY);
    ctx.lineTo(W / 2 + i * 260, H);
    ctx.stroke();
  }
}

export function drawWorld2D(ctx, setKey, tod, wth, t, xOffset, W, H, customImg = null) {
  const key = String(setKey || 'park').toLowerCase();
  const groundY = Math.round(H * 0.73); // ~1402

  if (customImg && customImg.complete && customImg.naturalWidth > 0) {
    ctx.drawImage(customImg, 0, 0, W, H);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(0, 0, W, H);
    return groundY;
  }

  // Indoor environments
  if (key === 'lab' || key === 'science_lab') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#0f172a', '#1e293b', '#334155', '#1e293b', '#0ea5e9');
    // Lab tiled grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 90) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, groundY); ctx.stroke();
    }
    for (let y = 0; y < groundY; y += 90) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    // Glowing lab monitor & shelves
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, 90, 420, 320, 200, 16);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Animated waveform on monitor
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let px = 0; px <= 280; px += 8) {
      const py = 520 + Math.sin(px * 0.05 - t * 4) * 32 * Math.sin(px * 0.015);
      if (px === 0) ctx.moveTo(110 + px, py);
      else ctx.lineTo(110 + px, py);
    }
    ctx.stroke();

    // Shelves with flasks on right
    ctx.fillStyle = '#475569';
    ctx.fillRect(W - 420, 520, 330, 14);
    const flaskCols = ['#22c55e', '#f43f5e', '#a855f7', '#eab308'];
    for (let i = 0; i < 4; i++) {
      const fx = W - 380 + i * 76;
      ctx.fillStyle = 'rgba(226,232,240,0.22)';
      ctx.beginPath();
      ctx.moveTo(fx - 8, 460); ctx.lineTo(fx + 8, 460);
      ctx.lineTo(fx + 22, 518); ctx.lineTo(fx - 22, 518);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = flaskCols[i];
      ctx.beginPath();
      ctx.moveTo(fx - 14, 492); ctx.lineTo(fx + 14, 492);
      ctx.lineTo(fx + 20, 516); ctx.lineTo(fx - 20, 516);
      ctx.closePath(); ctx.fill();
    }
    return groundY;
  }

  if (key === 'hospital' || key === 'clinic') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#e0f2fe', '#f0f9ff', '#cbd5e1', '#94a3b8', '#0284c7');
    // Medical cross banner
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, W / 2 - 90, 380, 180, 180, 28);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(W / 2 - 18, 415, 36, 110);
    ctx.fillRect(W / 2 - 55, 452, 110, 36);
    // ECG monitor
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, 80, 440, 260, 160, 16);
    ctx.fill();
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let px = 0; px < 220; px += 4) {
      const phase = ((px + t * 90) % 110) / 110;
      let dy = 0;
      if (phase > 0.4 && phase < 0.46) dy = -48;
      else if (phase >= 0.46 && phase < 0.52) dy = 26;
      else if (phase >= 0.52 && phase < 0.58) dy = -14;
      const py = 520 + dy;
      if (px === 0) ctx.moveTo(100 + px, py);
      else ctx.lineTo(100 + px, py);
    }
    ctx.stroke();
    return groundY;
  }

  if (key === 'classroom' || key === 'school') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#fef3c7', '#fde68a', '#d97706', '#92400e', '#78350f');
    // Window on left
    ctx.fillStyle = '#bae6fd';
    drawRoundedRect(ctx, 70, 380, 210, 280, 12);
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 10;
    ctx.stroke();
    // Chalkboard
    ctx.fillStyle = '#14532d';
    drawRoundedRect(ctx, 320, 400, 660, 320, 12);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = 'bold 34px Nunito, sans-serif';
    ctx.fillText('E = mc²   •   H₂O   •   ∑ F = m·a', 370, 480);
    return groundY;
  }

  if (key === 'room') {
    drawIndoorRoomBase(ctx, W, H, groundY, '#fefce8', '#fed7aa', '#b45309', '#78350f', '#9a3412');
    // Window
    ctx.fillStyle = tod === 'night' ? '#1e293b' : '#7dd3fc';
    drawRoundedRect(ctx, 110, 380, 260, 290, 14);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.stroke();
    // Framed poster
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, W - 350, 410, 220, 260, 12);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(W - 240, 520, 56, 0, Math.PI * 2);
    ctx.fill();
    // Cozy rug
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.ellipse(W / 2, groundY + 130, 360, 75, 0, 0, Math.PI * 2);
    ctx.fill();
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

  if (key === 'ocean') {
    // Ocean horizon
    const og = ctx.createLinearGradient(0, groundY - 240, 0, groundY + 80);
    og.addColorStop(0, '#0284c7');
    og.addColorStop(1, '#0369a1');
    ctx.fillStyle = og;
    ctx.fillRect(0, groundY - 220, W, 240);

    // Animated wave crests
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
    ctx.lineWidth = 4;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      const wy = groundY - 160 + r * 55;
      for (let x = 0; x <= W; x += 24) {
        const y = wy + Math.sin(x * 0.02 + t * 2.5 + r) * 8;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Sandy beach foreground
    const sg = ctx.createLinearGradient(0, groundY, 0, H);
    sg.addColorStop(0, '#fde68a');
    sg.addColorStop(1, '#d97706');
    ctx.fillStyle = sg;
    ctx.fillRect(0, groundY, W, H - groundY);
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

    const dg = ctx.createLinearGradient(0, groundY, 0, H);
    dg.addColorStop(0, '#fbbf24');
    dg.addColorStop(1, '#b45309');
    ctx.fillStyle = dg;
    ctx.fillRect(0, groundY, W, H - groundY);
    return groundY;
  }

  if (key === 'town' || key === 'city') {
    // City skyline silhouettes
    const bCols = ['#334155', '#475569', '#1e293b', '#3b4f6b'];
    const rng = seeded(99);
    for (let i = 0; i < 9; i++) {
      const bw = 110 + (i % 3) * 35;
      const bh = 240 + rng() * 340;
      const bx = i * 125 - 20 + (xOffset || 0) * 0.15;
      ctx.fillStyle = bCols[i % bCols.length];
      ctx.fillRect(bx, groundY - bh, bw, bh);
      // Lit windows
      ctx.fillStyle = tod === 'night' ? '#fde047' : 'rgba(224, 242, 254, 0.45)';
      for (let wy = groundY - bh + 24; wy < groundY - 40; wy += 38) {
        for (let wx = bx + 16; wx < bx + bw - 22; wx += 28) {
          ctx.fillRect(wx, wy, 14, 20);
        }
      }
    }
    // Asphalt road + sidewalk
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, groundY - 14, W, 34);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, groundY + 20, W, H - groundY);
    ctx.fillStyle = '#facc15';
    for (let x = 20; x < W; x += 140) {
      ctx.fillRect(x, groundY + 130, 80, 12);
    }
    return groundY;
  }

  if (key === 'track') {
    // Distant hills + stadium
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, groundY - 80, W, 100);
    // Red running track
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
    // Classical arch & curtains
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 0, 120, groundY);
    ctx.fillRect(W - 120, 0, 120, groundY);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(0, groundY, W, H - groundY);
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

// js/viz2d.js — Pure 2D Vector Scientific, Cutaway, Exploded & Motion-Graphics Visualizations
// Supports all 20 viz_3d / viz_2d modes with crisp labels, callouts, and smooth animation.

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCallout(ctx, x1, y1, x2, y2, label, color = '#38bdf8') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x1, y1, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '800 18px Nunito, sans-serif';
  const tw = ctx.measureText(label).width + 22;
  const bx = x2 >= x1 ? x2 : x2 - tw;
  const by = y2 - 16;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  rr(ctx, bx, by, tw, 30, 8);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 11, by + 16);
  ctx.restore();
}

function drawBackdropPanel(ctx, cx, cy, w, h, title, t = 0) {
  ctx.save();
  // Cardless Jarvis Hologram HUD: subtle radial glow + rotating dashed rings + corner brackets (NO solid card!)
  const rg = ctx.createRadialGradient(cx, cy, 20, cx, cy, w * 0.45);
  rg.addColorStop(0, 'rgba(14, 165, 233, 0.14)');
  rg.addColorStop(0.65, 'rgba(56, 189, 248, 0.05)');
  rg.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2); ctx.fill();

  // Outer rotating dashed hologram ring
  ctx.save();
  ctx.translate(cx, cy + 12);
  ctx.rotate(t * 0.35);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
  ctx.lineWidth = 2;
  ctx.setLineDash([18, 12]);
  ctx.beginPath(); ctx.arc(0, 0, 195, 0, Math.PI * 2); ctx.stroke();
  ctx.rotate(-t * 0.65);
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.24)';
  ctx.setLineDash([8, 14]);
  ctx.beginPath(); ctx.arc(0, 0, 152, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  // Corner reticle brackets [   ]
  const x0 = cx - w / 2, x1 = cx + w / 2;
  const y0 = cy - h / 2, y1 = cy + h / 2;
  const br = 26;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + br); ctx.lineTo(x0, y0); ctx.lineTo(x0 + br, y0);
  ctx.moveTo(x1 - br, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + br);
  ctx.moveTo(x0, y1 - br); ctx.lineTo(x0, y1); ctx.lineTo(x0 + br, y1);
  ctx.moveTo(x1 - br, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - br);
  ctx.stroke();

  if (title) {
    const label = String(title).toUpperCase();
    ctx.font = '900 20px Nunito, sans-serif';
    const tw = ctx.measureText(label).width + 36;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    rr(ctx, cx - tw / 2, y0 + 8, tw, 34, 999);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, y0 + 25);
  }
  ctx.restore();
}

function drawStageIcon2D(ctx, iconName, cx, cy, r, col, t) {
  const k = String(iconName || 'circle').toLowerCase();
  ctx.save();
  ctx.translate(cx, cy);
  if (k === 'baby') {
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0, -4, r * 0.48, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#38bdf8'; rr(ctx, -r * 0.38, r * 0.3, r * 0.76, r * 0.5, 10); ctx.fill();
    ctx.fillStyle = '#f43f5e'; ctx.beginPath(); ctx.arc(0, r * 0.1, 6, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'kid' || k === 'teen' || k === 'adult' || k === 'elder') {
    const h = k === 'kid' ? 0.75 : (k === 'elder' ? 0.92 : 1.0);
    ctx.fillStyle = k === 'elder' ? '#cbd5e1' : '#fcd34d';
    ctx.beginPath(); ctx.arc(0, -r * 0.32 * h, r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col;
    rr(ctx, -r * 0.32, 0, r * 0.64, r * 0.68 * h, 10); ctx.fill();
  } else if (k === 'seed') {
    ctx.fillStyle = '#a16207';
    ctx.beginPath(); ctx.ellipse(0, 8, r * 0.28, r * 0.42, 0.3, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'sprout') {
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, r * 0.55); ctx.lineTo(0, -r * 0.15); ctx.stroke();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath(); ctx.ellipse(-16, -r * 0.2, 18, 10, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(16, -r * 0.2, 18, 10, 0.4, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'tree') {
    ctx.fillStyle = '#78350f'; ctx.fillRect(-8, 0, 16, r * 0.6);
    ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.52, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'foundation' || k === 'frame' || k === 'building') {
    const floors = k === 'foundation' ? 1 : (k === 'frame' ? 2 : 3);
    ctx.fillStyle = k === 'foundation' ? '#64748b' : col;
    rr(ctx, -r * 0.52, r * 0.55 - floors * r * 0.36, r * 1.04, floors * r * 0.36, 6); ctx.fill();
    if (k === 'building') {
      ctx.fillStyle = '#fef08a';
      for (let fy = 0; fy < 2; fy++) {
        ctx.fillRect(-r * 0.32, -r * 0.35 + fy * 22, 14, 14);
        ctx.fillRect(r * 0.12, -r * 0.35 + fy * 22, 14, 14);
      }
    }
  } else if (k === 'heart') {
    ctx.fillStyle = '#e11d48';
    ctx.beginPath(); ctx.arc(-12, -8, 16, 0, Math.PI * 2); ctx.arc(12, -8, 16, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-27, -2); ctx.lineTo(27, -2); ctx.lineTo(0, 28); ctx.closePath(); ctx.fill();
  } else if (k === 'cell' || k === 'egg') {
    ctx.fillStyle = 'rgba(56,189,248,0.35)'; ctx.strokeStyle = col; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#a855f7'; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'gear') {
    ctx.rotate(t * 1.6); ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 6; i++) { ctx.rotate(Math.PI / 3); ctx.fillRect(-5, -r * 0.56, 10, 14); }
  } else if (k === 'coin') {
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#854d0e'; ctx.font = '900 26px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, 2);
  } else {
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function drawViz2D(ctx, sc, t, lt, cx, cy, scale = 1, vizImg = null) {
  const mode = String((sc && (sc.viz_2d || sc.viz_3d)) || '').toLowerCase();
  if (!mode || mode === 'none') return;
  const params = (sc && (sc.viz_2d_params || sc.viz_3d_params)) || {};

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const W = 740;
  const H = 470;
  const titles = {
    volcano_cutaway: 'Struktur Cutaway Gunung Berapi',
    tectonic_earthquake: 'Pergerakan Lempeng Tektonik',
    water_cycle: 'Siklus Hidrologi',
    chemistry_atom: 'Model Atom & Orbit Elektron',
    chemistry_molecule: 'Struktur Molekul & Ikatan',
    chemistry_reaction: 'Simulasi Reaksi Kimia',
    biology_heart: 'Anatomi & Detak Jantung',
    biology_lungs: 'Sistem Pernapasan',
    biology_cell: 'Struktur Sel Eukariotik',
    biology_dna: 'Heliks Ganda DNA',
    biology_brain: 'Jaringan Saraf Otak',
    tech_engine: 'Mekanisme Mesin Piston',
    tech_cpu: 'Arsitektur Prosesor & Aliran Data',
    tech_gears: 'Transmisi Roda Gigi',
    physics_wave: 'Gelombang & Interferensi',
    physics_gravity_force: 'Vektor Gravitasi & Orbit',
    math_3d_graph: 'Grafik Fungsi Dinamis',
    math_graph: 'Grafik Fungsi Dinamis',
    astronomy_solar: 'Sistem Tata Surya',
    chart_3d: params.title || 'Grafik Data Animasi',
    chart_2d: params.title || 'Grafik Data Animasi',
    timeline_3d: params.title || 'Linimasa Proses',
    timeline_2d: params.title || 'Linimasa Proses',
    universal_diagram: params.title || params.label || 'Visualisasi Proses & Tahapan',
    process_flow: params.title || params.label || 'Alur Proses',
    lifecycle: params.title || params.label || 'Siklus Kehidupan',
    cutaway_layers: params.title || params.label || 'Struktur Lapisan',
  };
  drawBackdropPanel(ctx, 0, 0, W, H, titles[mode] || 'Visualisasi 2D', t);

  // Content area centered at (0, 18)
  ctx.translate(0, 18);

  if (mode === 'volcano_cutaway') {
    // Rock strata layers
    ctx.fillStyle = '#44403c';
    ctx.beginPath();
    ctx.moveTo(-250, 165); ctx.lineTo(-42, -130); ctx.lineTo(42, -130); ctx.lineTo(250, 165);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#57534e';
    ctx.beginPath();
    ctx.moveTo(-190, 165); ctx.lineTo(-32, -130); ctx.lineTo(32, -130); ctx.lineTo(190, 165);
    ctx.closePath(); ctx.fill();

    // Magma chamber + pulsing conduit
    const pulse = 1 + 0.08 * Math.sin(t * 4);
    const mg = ctx.createRadialGradient(0, 125, 10, 0, 125, 95);
    mg.addColorStop(0, '#fef08a');
    mg.addColorStop(0.5, '#f97316');
    mg.addColorStop(1, '#dc2626');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.ellipse(0, 125, 88 * pulse, 42 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Central magma pipe
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(-16, -130, 32, 240);

    // Rising magma bubbles + eruption particles
    for (let i = 0; i < 10; i++) {
      const p = ((lt * 0.7 + i * 0.13) % 1);
      const ey = -130 - p * 85;
      const ex = Math.sin(i * 2.1) * p * 75;
      ctx.fillStyle = p < 0.5 ? '#fde047' : '#fb923c';
      ctx.beginPath();
      ctx.arc(ex, ey, 7 * (1 - p * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    drawCallout(ctx, 40, 120, 165, 95, 'Dapur Magma', '#fb923c');
    drawCallout(ctx, 14, -30, 165, -45, 'Saluran Magma', '#facc15');
    drawCallout(ctx, -20, -135, -185, -135, 'Kawah & Erupsi', '#f87171');
  } else if (mode === 'tectonic_earthquake') {
    const shake = Math.sin(t * 28) * 3;
    ctx.save();
    ctx.translate(shake, 0);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-260, 20, 250, 90);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-10 + Math.sin(t * 2) * 8, 5, 270, 95);
    // Fault line + seismic waves
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-10, -20); ctx.lineTo(8, 120);
    ctx.stroke();
    for (let r = 0; r < 3; r++) {
      const rp = ((lt * 0.8 + r * 0.33) % 1);
      ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - rp).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 45, 25 + rp * 140, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    drawCallout(ctx, -120, 50, -240, -60, 'Lempeng A', '#38bdf8');
    drawCallout(ctx, 110, 40, 175, -60, 'Gelombang Seismik', '#facc15');
  } else if (mode === 'water_cycle') {
    // Ocean + Mountain
    ctx.fillStyle = '#0284c7';
    rr(ctx, -280, 90, 280, 65, 10); ctx.fill();
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.moveTo(-10, 155); ctx.lineTo(140, -20); ctx.lineTo(280, 155); ctx.closePath(); ctx.fill();
    // Cloud
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(100, -100, 32, 0, Math.PI * 2);
    ctx.arc(140, -110, 38, 0, Math.PI * 2);
    ctx.arc(178, -98, 28, 0, Math.PI * 2);
    ctx.fill();
    // Evaporation arrows
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const ay = 65 - ((lt * 60 + i * 35) % 110);
      ctx.beginPath();
      ctx.moveTo(-190 + i * 50, ay + 25);
      ctx.lineTo(-190 + i * 50, ay);
      ctx.stroke();
    }
    // Rain drops
    ctx.fillStyle = '#7dd3fc';
    for (let i = 0; i < 6; i++) {
      const ry = -60 + ((lt * 110 + i * 25) % 90);
      ctx.beginPath();
      ctx.arc(95 + i * 18, ry, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    drawCallout(ctx, -150, 20, -270, -85, 'Penguapan', '#38bdf8');
    drawCallout(ctx, 130, -115, 200, -145, 'Kondensasi', '#e2e8f0');
    drawCallout(ctx, 130, -25, 200, 35, 'Presipitasi', '#7dd3fc');
  } else if (mode === 'chemistry_atom') {
    // Nucleus
    const cols = ['#ef4444', '#38bdf8'];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = i === 0 ? 0 : 16;
      ctx.fillStyle = cols[i % 2];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    // 3 Electron orbits
    for (let o = 0; o < 3; o++) {
      ctx.save();
      ctx.rotate((o * Math.PI) / 3);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 170, 60, 0, 0, Math.PI * 2);
      ctx.stroke();

      const ea = t * (2.6 + o * 0.6) + o * 2;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(Math.cos(ea) * 170, Math.sin(ea) * 60, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawCallout(ctx, 12, 0, 165, -95, 'Inti Atom (Proton/Neutron)', '#f87171');
    drawCallout(ctx, -120, 45, -260, 105, 'Elektron', '#fde047');
  } else if (mode === 'chemistry_molecule') {
    const bob = Math.sin(t * 2) * 8;
    // H2O style bonded molecule
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, bob); ctx.lineTo(-115, 65 + bob);
    ctx.moveTo(0, bob); ctx.lineTo(115, 65 + bob);
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(0, bob, 52, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath(); ctx.arc(-115, 65 + bob, 34, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(115, 65 + bob, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '900 28px Nunito, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('O', 0, bob);
    ctx.fillStyle = '#0f172a';
    ctx.fillText('H', -115, 65 + bob);
    ctx.fillText('H', 115, 65 + bob);
    drawCallout(ctx, -55, 32 + bob, -260, -80, 'Ikatan Kovalen', '#38bdf8');
  } else if (mode === 'chemistry_reaction') {
    // Beaker with bubbling color-shifting liquid
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 5;
    rr(ctx, -110, -90, 220, 220, 16);
    ctx.stroke();
    const mix = 0.5 + 0.5 * Math.sin(t * 1.6);
    ctx.fillStyle = mix > 0.5 ? '#22d3ee' : '#a855f7';
    rr(ctx, -104, -10, 208, 134, 10);
    ctx.fill();
    for (let i = 0; i < 12; i++) {
      const by = 115 - ((lt * 95 + i * 22) % 120);
      const bx = -75 + ((i * 37) % 150);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.arc(bx, by, 5 + (i % 3) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    drawCallout(ctx, 40, 45, 165, 25, 'Reaksi & Gelembung Gas', '#22d3ee');
  } else if (mode === 'biology_heart') {
    const beat = 1 + 0.12 * Math.pow(Math.max(0, Math.sin(t * 4.2)), 4);
    ctx.save();
    ctx.scale(beat, beat);
    ctx.fillStyle = '#e11d48';
    ctx.beginPath(); ctx.arc(-42, -26, 54, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(42, -26, 54, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-94, -10);
    ctx.lineTo(94, -10);
    ctx.lineTo(0, 126);
    ctx.closePath();
    ctx.fill();
    // Aorta arch
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.arc(0, -68, 42, Math.PI, 0);
    ctx.stroke();
    ctx.restore();
    drawCallout(ctx, 35, -75, 165, -105, 'Aorta', '#fb7185');
    drawCallout(ctx, -50, 25, -260, 55, 'Ventrikel', '#f43f5e');
  } else if (mode === 'biology_lungs') {
    const br = 1 + 0.08 * Math.sin(t * 2.2);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 14;
    ctx.beginPath(); ctx.moveTo(0, -120); ctx.lineTo(0, -35); ctx.stroke();
    ctx.save();
    ctx.scale(br, br);
    ctx.fillStyle = '#fb7185';
    ctx.beginPath(); ctx.ellipse(-75, 25, 58, 95, 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(75, 25, 58, 95, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    drawCallout(ctx, 0, -85, 155, -105, 'Trakea', '#e2e8f0');
    drawCallout(ctx, -85, 20, -270, 30, 'Paru-Paru (Alveolus)', '#fb7185');
  } else if (mode === 'biology_cell') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 185, 125, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // Nucleus
    ctx.fillStyle = '#8b5cf6';
    ctx.beginPath(); ctx.arc(-20, -5, 48, 0, Math.PI * 2); ctx.fill();
    // Mitochondria
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.ellipse(95, 35, 32, 16, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-105, 45, 28, 14, -0.3, 0, Math.PI * 2); ctx.fill();
    drawCallout(ctx, -20, -15, 150, -95, 'Nukleus', '#a78bfa');
    drawCallout(ctx, 95, 35, 165, 85, 'Mitokondria', '#fb923c');
  } else if (mode === 'biology_dna') {
    for (let i = -8; i <= 8; i++) {
      const x = i * 28;
      const y1 = Math.sin(i * 0.55 + t * 2.5) * 70;
      const y2 = -y1;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y2); ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(x, y1, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.arc(x, y2, 9, 0, Math.PI * 2); ctx.fill();
    }
    drawCallout(ctx, 84, -45, 165, -110, 'Pasangan Basa', '#38bdf8');
  } else if (mode === 'biology_brain') {
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.ellipse(-20, -10, 130, 95, 0, 0, Math.PI * 2);
    ctx.fill();
    // Neural firing pulses
    for (let i = 0; i < 6; i++) {
      const nx = -90 + i * 34;
      const ny = -35 + (i % 2) * 55;
      const glow = 0.4 + 0.6 * Math.abs(Math.sin(t * 4 + i));
      ctx.fillStyle = `rgba(250, 204, 21, ${glow.toFixed(2)})`;
      ctx.beginPath(); ctx.arc(nx, ny, 9, 0, Math.PI * 2); ctx.fill();
    }
    drawCallout(ctx, 20, -25, 155, -90, 'Sinapsis & Sinyal Saraf', '#facc15');
  } else if (mode === 'tech_engine' || mode === 'tech_gears') {
    // Rotating interlocking gears
    const drawGear = (gx, gy, r, teeth, rot, col) => {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < teeth; i++) {
        ctx.save();
        ctx.rotate((i / teeth) * Math.PI * 2);
        ctx.fillRect(-8, -r - 12, 16, 16);
        ctx.restore();
      }
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    drawGear(-65, 10, 70, 10, t * 1.8, '#38bdf8');
    drawGear(72, -15, 52, 8, -t * 2.25, '#f59e0b');
    drawCallout(ctx, -65, -60, -250, -110, 'Roda Gigi Penggerak', '#38bdf8');
    drawCallout(ctx, 72, -65, 165, -105, 'Transmisi Torsi', '#fbbf24');
  } else if (mode === 'tech_cpu') {
    // CPU chip + glowing data buses
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 4;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(i * 32, -130); ctx.lineTo(i * 32, 130); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-160, i * 28); ctx.lineTo(160, i * 28); ctx.stroke();
    }
    ctx.fillStyle = '#1e293b';
    rr(ctx, -95, -95, 190, 190, 18); ctx.fill();
    ctx.strokeStyle = '#818cf8';
    ctx.lineWidth = 5;
    ctx.stroke();
    // Moving data pulse
    const dp = ((lt * 1.4) % 1) * 190 - 95;
    ctx.fillStyle = '#fde047';
    ctx.beginPath(); ctx.arc(dp, 0, 8, 0, Math.PI * 2); ctx.fill();
    drawCallout(ctx, 0, -40, 165, -105, 'Core Prosesor', '#818cf8');
    drawCallout(ctx, -135, 28, -280, 65, 'Bus Data', '#22d3ee');
  } else if (mode === 'physics_wave' || mode === 'math_3d_graph' || mode === 'math_graph') {
    // Axes
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-280, 0); ctx.lineTo(280, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -130); ctx.lineTo(0, 130); ctx.stroke();
    // Animated wave/curve
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let x = -260; x <= 260; x += 6) {
      const y = Math.sin(x * 0.03 - t * 3.5) * 75;
      if (x === -260) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    drawCallout(ctx, 90, -68, 175, -115, 'Amplitudo & Fase', '#38bdf8');
  } else if (mode === 'physics_gravity_force' || mode === 'astronomy_solar') {
    // Sun/Central Mass
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill();
    const planets = [
      { r: 85, sz: 12, col: '#94a3b8', sp: 1.8 },
      { r: 140, sz: 18, col: '#38bdf8', sp: 1.1 },
      { r: 205, sz: 16, col: '#ef4444', sp: 0.7 },
    ];
    for (const p of planets) {
      ctx.strokeStyle = 'rgba(148,163,184,0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
      const ang = t * p.sp + p.r;
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * p.r, Math.sin(ang) * p.r * 0.55, p.sz, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'timeline_3d' || mode === 'timeline_2d') {
    const steps = Array.isArray(params.steps) && params.steps.length ? params.steps.slice(0, 4) : ['Tahap 1', 'Tahap 2', 'Tahap 3'];
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-240, 0); ctx.lineTo(240, 0); ctx.stroke();
    steps.forEach((st, idx) => {
      const sx = -200 + (idx * 400) / Math.max(1, steps.length - 1);
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.arc(sx, 0, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 20px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(st).slice(0, 14), sx, 48);
    });
  } else if (mode === 'universal_diagram' || mode === 'process_flow' || mode === 'lifecycle' || mode === 'cutaway_layers') {
    if (vizImg && vizImg.complete && vizImg.naturalWidth > 0) {
      const mw = 460;
      const mh = Math.min(280, (vizImg.naturalHeight / vizImg.naturalWidth) * mw);
      ctx.drawImage(vizImg, -mw / 2, -mh / 2 - 15, mw, mh);
    } else if (Array.isArray(params.stages) && params.stages.length) {
      const stages = params.stages.slice(0, 5);
      const n = stages.length;
      const span = Math.min(540, (n - 1) * 145);
      const startX = -span / 2;
      const cols = ['#38bdf8', '#4ade80', '#facc15', '#f43f5e', '#a855f7'];
      // Animated connecting line
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(startX, -15); ctx.lineTo(-startX, -15); ctx.stroke();
      const prog = Math.min(1, lt * 0.75);
      ctx.strokeStyle = '#38bdf8';
      ctx.beginPath(); ctx.moveTo(startX, -15); ctx.lineTo(startX + span * prog, -15); ctx.stroke();

      stages.forEach((st, idx) => {
        const sx = n === 1 ? 0 : startX + (idx * span) / (n - 1);
        const col = st.color || cols[idx % cols.length];
        const pop = Math.min(1, Math.max(0, (lt * 2.2) - idx * 0.25));
        ctx.save();
        ctx.translate(sx, -15);
        ctx.scale(0.5 + 0.5 * pop, 0.5 + 0.5 * pop);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
        ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
        drawStageIcon2D(ctx, st.icon || 'circle', 0, 0, 52, col, t);
        ctx.restore();
        ctx.font = '800 18px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
        const lblTxt = String(st.label || `Tahap ${idx + 1}`).slice(0, 16);
        ctx.strokeText(lblTxt, sx, 58);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(lblTxt, sx, 58);
        if (st.sublabel) {
          ctx.font = '700 14px Nunito, sans-serif';
          const subTxt = String(st.sublabel).slice(0, 18);
          ctx.strokeText(subTxt, sx, 82);
          ctx.fillStyle = '#bae6fd';
          ctx.fillText(subTxt, sx, 82);
        }
      });
    } else if (Array.isArray(params.layers) && params.layers.length) {
      const layers = params.layers.slice(0, 5);
      const cols = ['#38bdf8', '#22c55e', '#facc15', '#fb923c', '#f43f5e'];
      layers.forEach((ly, i) => {
        const lw = 380 - i * 48;
        const lh = 42;
        const lyPos = -110 + i * 52;
        const col = ly.color || cols[i % cols.length];
        ctx.fillStyle = col;
        rr(ctx, -lw / 2, lyPos, lw, lh, 10); ctx.fill();
        drawCallout(ctx, lw / 2 - 12, lyPos + lh / 2, 220, lyPos + lh / 2, String(ly.label || `Lapisan ${i + 1}`), col);
      });
    }
  } else {
    // chart_3d / chart_2d default animated bar chart
    const bars = Array.isArray(params.bars) && params.bars.length ? params.bars.slice(0, 5) : [
      { label: 'A', value: 45 },
      { label: 'B', value: 78 },
      { label: 'C', value: 92 },
    ];
    const maxV = Math.max(1, ...bars.map(b => Number(b.value) || 50));
    const cols = ['#38bdf8', '#4ade80', '#facc15', '#f43f5e', '#a855f7'];
    const grow = Math.min(1, lt * 1.4);
    bars.forEach((b, i) => {
      const bx = -((bars.length - 1) * 110) / 2 + i * 110;
      const bh = ((Number(b.value) || 50) / maxV) * 200 * grow;
      ctx.fillStyle = cols[i % cols.length];
      rr(ctx, bx - 32, 110 - bh, 64, bh, 10);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 20px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(b.label || ''), bx, 138);
    });
  }

  ctx.restore();
}

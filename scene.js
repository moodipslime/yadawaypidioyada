// scene.js — Pure 2D Vector Animation & Motion Graphics Director (1080x1920)
import { buildCharacter2D, drawCharacter2D, computeSpeechVisemes2D } from './js/character2d.js';
import { drawWorld2D, drawWeather2D, drawFX2D } from './js/world2d.js';
import { drawViz2D } from './js/viz2d.js';

const W = 1080;
const H = 1920;
const FPS = 30;
window.FPS = FPS;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);

function drawProp2D(ctx, propKey, t, W, groundY) {
  const p = String(propKey || 'none').toLowerCase();
  if (!p || p === 'none') return;

  ctx.save();
  const cx = W * 0.5;
  const gy = groundY;

  if (p === 'podium_mic') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 85, gy - 190, 170, 190);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(cx - 105, gy - 208, 210, 26);
    // Mic
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(cx + 35, gy - 208); ctx.lineTo(cx + 15, gy - 260); ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.beginPath(); ctx.arc(cx + 12, gy - 266, 12, 0, Math.PI * 2); ctx.fill();
  } else if (p === 'study_desk' || p === 'dining_table') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 190, gy - 135, 22, 135);
    ctx.fillRect(cx + 168, gy - 135, 22, 135);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(cx - 210, gy - 155, 420, 24);
    if (p === 'study_desk') {
      // Laptop / Book
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 60, gy - 165, 120, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(cx - 52, gy - 235, 104, 70);
    } else {
      // Plates & food
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.ellipse(cx - 75, gy - 158, 42, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 75, gy - 158, 42, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.arc(cx, gy - 168, 22, Math.PI, 0); ctx.fill();
    }
  } else if (p === 'park_bench') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(cx - 190, gy - 90, 18, 90);
    ctx.fillRect(cx + 172, gy - 90, 18, 90);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(cx - 210, gy - 160, 420, 55);
    ctx.fillRect(cx - 220, gy - 95, 440, 22);
  } else if (p === 'prayer_mat') {
    ctx.fillStyle = '#065f46';
    ctx.beginPath();
    ctx.moveTo(cx - 150, gy - 10);
    ctx.lineTo(cx + 150, gy - 10);
    ctx.lineTo(cx + 210, gy + 120);
    ctx.lineTo(cx - 210, gy + 120);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.stroke();
  } else if (p === 'bed') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 220, gy - 150, 24, 150);
    ctx.fillRect(cx + 196, gy - 100, 24, 100);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(cx - 196, gy - 110, 392, 65);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(cx - 60, gy - 112, 256, 67);
  } else if (p === 'piano') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 200, gy - 195, 400, 195);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(cx - 180, gy - 125, 360, 22);
    ctx.fillStyle = '#020617';
    for (let k = -165; k < 165; k += 24) {
      ctx.fillRect(cx + k, gy - 125, 12, 13);
    }
  } else if (p === 'campfire') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 55, gy - 16, 110, 16);
    const fl = 1 + 0.12 * Math.sin(t * 12);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(cx - 38, gy - 12);
    ctx.quadraticCurveTo(cx, gy - 120 * fl, cx + 38, gy - 12);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(cx - 18, gy - 12);
    ctx.quadraticCurveTo(cx, gy - 75 * fl, cx + 18, gy - 12);
    ctx.fill();
  } else if (p === 'rocket') {
    const bob = Math.sin(t * 4) * 6;
    ctx.translate(cx + 260, gy - 180 + bob);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.ellipse(0, 0, 42, 115, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.moveTo(-28, -70); ctx.lineTo(0, -130); ctx.lineTo(28, -70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.arc(0, -20, 18, 0, Math.PI * 2); ctx.fill();
  } else if (p === 'smartphone_giant') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(cx + 150, gy - 360, 180, 320, 24);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(cx + 162, gy - 344, 156, 288, 16);
    ctx.fill();
  }
  ctx.restore();
}

function computePose2D(chDef, sc, chState, t, lt, dur, visemes, env) {
  const act = String((chState && chState.action) || sc.action || 'talk').toLowerCase();
  const emo = String((chState && chState.emotion) || sc.emotion || 'happy').toLowerCase();
  const isSpeaking = !!(sc.speech && (
    !chState || !chState.speaker || chState.speaker === true || chState.id === sc.speaker_id
  ));
  const gestureBeat = Math.sin(t * 4.5 + (chDef.seed || 0));

  const P = {
    x: (chState && chState.x !== undefined) ? chState.x : 0,
    y: 0,
    s: (chState && chState.scale !== undefined) ? chState.scale : 1,
    ry: (chState && chState.facing !== undefined) ? chState.facing : 1,
    lean: 0,
    walk: 0,
    walkAmt: 0,
    sit: act === 'sit',
    aL: [0, 0.14],
    aR: [0, 0.14],
    eL: 0.24,
    eR: 0.24,
    eye: emo,
    mouth: emo,
    visemes: isSpeaking ? visemes : { aa: 0, oh: 0, ee: 0, mm: 0 },
    blink: ((t + chDef.seed) % 3.6) < 0.12 ? 1 : 0,
    headNod: isSpeaking ? Math.sin(t * 5.5) * 0.04 * clamp(env * 1.3, 0, 1) : Math.sin(t * 1.4) * 0.02,
    headTurn: (chState && chState.headTurn) || 0,
  };

  if (act === 'walk' || act === 'run') {
    const spd = act === 'run' ? 9.5 : 5.4;
    P.walk = t * spd;
    P.walkAmt = 1;
    P.aL = [Math.sin(P.walk) * 0.65, 0.18];
    P.aR = [-Math.sin(P.walk) * 0.65, 0.18];
    P.eL = 0.55;
    P.eR = 0.55;
  } else if (act === 'wave') {
    P.aR = [-2.4 + Math.sin(t * 8) * 0.35, 0.65];
    P.eR = 0.9;
    P.aL = [0.1, 0.18];
  } else if (act === 'celebrate') {
    P.aL = [-2.5 + Math.sin(t * 6) * 0.2, 0.5];
    P.aR = [-2.5 - Math.sin(t * 6) * 0.2, 0.5];
    P.eL = 0.45;
    P.eR = 0.45;
  } else if (act === 'think') {
    P.aR = [-1.4, 0.2];
    P.eR = 1.6;
    P.lean = 0.04;
    P.eye = 'think';
  } else if (act === 'point' || act === 'explain') {
    P.aR = [-1.3 + gestureBeat * 0.18, 0.45];
    P.eR = 0.35;
    P.aL = [isSpeaking ? -0.45 + gestureBeat * 0.2 : 0.1, 0.22];
    P.eL = 0.75;
    P.ikTargetR = true;
  } else if (act === 'jump') {
    P.y = Math.abs(Math.sin(lt * 4.5)) * 0.22;
    P.aL = [-1.6, 0.4];
    P.aR = [-1.6, 0.4];
  } else if (act === 'pray') {
    P.aL = [-1.1, 0.05];
    P.aR = [-1.1, 0.05];
    P.eL = 1.35;
    P.eR = 1.35;
  } else {
    // talk / idle expressive gestures without vertical body jitter
    if (isSpeaking) {
      const talkAmp = clamp(env * 1.4, 0.15, 1);
      P.aR = [-0.65 + Math.sin(t * 4.2) * 0.32 * talkAmp, 0.32];
      P.eR = 0.85 + Math.cos(t * 3.6) * 0.22 * talkAmp;
      P.aL = [-0.35 - Math.sin(t * 3.4) * 0.22 * talkAmp, 0.22];
      P.eL = 0.72;
    } else {
      P.aL = [Math.sin(t * 1.6) * 0.08, 0.14];
      P.aR = [-Math.sin(t * 1.6) * 0.08, 0.14];
    }
  }

  return P;
}

function setText(id, txt) {
  const el = document.getElementById(id);
  if (el) el.textContent = txt || '';
}

function showEl(id, visible, opacity = 1) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.display = visible ? 'block' : 'none';
  if (visible) el.style.opacity = String(opacity);
}

async function init() {
  const canvas = document.getElementById('c');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Best-effort font load for crisp rendering
  try {
    await document.fonts.load('900 100px Nunito', 'A');
  } catch (_) {}

  let sb = { scenes: [], chars: [] };
  let tl = { total: 10, scenes: [], env: [] };
  try {
    const r1 = await fetch('storyboard.json');
    if (r1.ok) sb = await r1.json();
  } catch (_) {}
  try {
    const r2 = await fetch('timeline.json');
    if (r2.ok) tl = await r2.json();
  } catch (_) {}

  const scenes = (sb.scenes && sb.scenes.length) ? sb.scenes : [{
    t0: 0, t1: 5, set: 'park', tod: 'day', weather: 'clear',
    badge: '2D STUDIO', title: 'Animasi 2D', subtitle: 'Selamat datang di 2D Studio Engine!',
  }];

  // Normalize timing from timeline.json if present
  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const tSc = tl.scenes && tl.scenes[i];
    if (sc.t0 === undefined || sc.t1 === undefined) {
      const d = (tSc && tSc.dur) || sc.dur || 3.0;
      sc.t0 = cursor;
      sc.t1 = cursor + d;
      cursor = sc.t1;
    } else {
      cursor = Math.max(cursor, sc.t1);
    }
  }
  const TOTAL = tl.total || cursor || 5;
  window.TOTAL = TOTAL;

  // Build reusable character definitions
  const globalChars = (sb.chars && sb.chars.length)
    ? sb.chars.map((c, i) => buildCharacter2D(c, i))
    : [buildCharacter2D({ gender: 'male', age: 'teen', role: 'casual' }, 0)];

  const charMap = new Map();
  globalChars.forEach((c, i) => {
    const raw = (sb.chars && sb.chars[i]) || {};
    charMap.set(raw.id || `char_${i}`, c);
  });

  // Preload optional custom bg images
  const bgCache = new Map();
  for (const sc of scenes) {
    if (sc.bg_image && !bgCache.has(sc.bg_image)) {
      const img = new Image();
      img.src = sc.bg_image;
      bgCache.set(sc.bg_image, img);
    }
  }

  function renderAt(t) {
    const ct = clamp(t, 0, TOTAL);
    let sc = scenes[scenes.length - 1];
    let scIdx = scenes.length - 1;
    for (let i = 0; i < scenes.length; i++) {
      if (ct >= scenes[i].t0 && ct <= scenes[i].t1) {
        sc = scenes[i];
        scIdx = i;
        break;
      }
    }
    const lt = Math.max(0, ct - sc.t0);
    const dur = Math.max(0.1, sc.t1 - sc.t0);
    const u = clamp(lt / dur, 0, 1);

    // Envelope for lip-sync from timeline.json or synthetic fallback
    let env = 0;
    if (Array.isArray(tl.env) && tl.env.length) {
      const ei = clamp(Math.floor(ct * FPS), 0, tl.env.length - 1);
      env = tl.env[ei] || 0;
    } else if (sc.speech || sc.subtitle) {
      env = 0.55 + 0.35 * Math.sin(ct * 14);
    }
    const speechText = sc.speech || sc.subtitle || '';
    const visemes = computeSpeechVisemes2D(speechText, u, env);

    // 2D Camera Motion (zoom + pan)
    const camMode = String(sc.cam || 'establishing').toLowerCase();
    let zoom = 1.0;
    let panX = 0;
    let panY = 0;
    if (camMode === 'dolly_in' || camMode === 'closeup') {
      zoom = lerp(1.0, 1.14, easeOut(u));
      panY = lerp(0, -40, easeOut(u));
    } else if (camMode === 'zoom_out') {
      zoom = lerp(1.16, 1.0, easeOut(u));
    } else if (camMode === 'orbit' || camMode === 'follow') {
      panX = Math.sin(u * Math.PI) * 35;
      zoom = 1.04;
    } else if (camMode === 'low_angle') {
      zoom = 1.06;
      panY = 30;
    } else {
      zoom = lerp(1.0, 1.04, u);
    }

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2 + panX, H / 2 + panY);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);

    const customBg = sc.bg_image ? bgCache.get(sc.bg_image) : null;
    const groundY = drawWorld2D(ctx, sc.set, sc.tod, sc.weather, ct, panX, W, H, customBg);

    drawProp2D(ctx, sc.prop, ct, W, groundY);

    // Render 2D Scientific / Motion Graphics Viz if requested
    const hasViz = (sc.viz_2d && sc.viz_2d !== 'none') || (sc.viz_3d && sc.viz_3d !== 'none');
    const scChars = (Array.isArray(sc.chars) && sc.chars.length)
      ? sc.chars
      : globalChars.map((_, idx) => ({ id: (sb.chars && sb.chars[idx] && sb.chars[idx].id) || `char_${idx}`, x: idx === 0 ? 0 : (idx === 1 ? -1.4 : 1.4) }));

    if (hasViz) {
      const vizY = scChars.length ? 650 : 780;
      const vizScale = scChars.length ? 0.96 : 1.08;
      drawViz2D(ctx, sc, ct, lt, W * 0.5, vizY, vizScale);
    }

    // Draw Characters grounded cleanly on groundY
    const count = scChars.length;
    scChars.forEach((chState, idx) => {
      let def = charMap.get(chState.id);
      if (!def) {
        def = buildCharacter2D(chState, idx);
        charMap.set(chState.id || `dyn_${scIdx}_${idx}`, def);
      }
      const defaultX = count === 1 ? 0 : (idx - (count - 1) / 2) * 1.45;
      const worldX = chState.x !== undefined ? chState.x : defaultX;
      const cx = W * 0.5 + worldX * 220;
      const pose = computePose2D(def, sc, chState, ct, lt, dur, visemes, env);
      const pxPerUnit = hasViz ? 235 : 275;
      drawCharacter2D(ctx, def, pose, ct, cx, groundY + 25, pxPerUnit);
    });

    drawWeather2D(ctx, sc.weather, ct, W, H);
    drawFX2D(ctx, sc.fx, sc.t0, ct, W, H);
    ctx.restore();

    // Update HTML HUD overlays
    const pf = document.getElementById('progfill');
    if (pf) pf.style.width = `${clamp(ct / TOTAL, 0, 1) * 100}%`;

    showEl('badge', !!sc.badge);
    if (sc.badge) {
      setText('badge', sc.badge);
      const bEl = document.getElementById('badge');
      if (bEl) {
        bEl.style.color = '#f8fafc';
        bEl.style.background = 'rgba(15, 23, 42, 0.78)';
        bEl.style.border = '1.5px solid rgba(56, 189, 248, 0.5)';
        bEl.style.padding = '8px 20px';
        bEl.style.borderRadius = '999px';
      }
    }

    showEl('title', !!sc.title, easeOut(Math.min(1, lt * 3)));
    if (sc.title) setText('title', sc.title);

    const hasCard = !!(sc.card && (sc.card.latin || sc.card.mean || sc.card.cyr));
    showEl('card', hasCard, easeOut(Math.min(1, lt * 3)));
    if (hasCard) {
      setText('latin', sc.card.latin || '');
      setText('cyr', sc.card.cyr || '');
      setText('mean', sc.card.mean || '');
    }

    const hasSub = !!(sc.subtitle || sc.speech);
    showEl('subtitle', hasSub);
    if (hasSub) setText('subtxt', sc.subtitle || sc.speech);

    showEl('bubble', !!(sc.bubble && (sc.bubble.top || sc.bubble.bot)));
    if (sc.bubble) {
      setText('bub1', sc.bubble.top || '');
      setText('bub2', sc.bubble.bot || '');
    }

    showEl('splitBanner', !!(sc.split && (sc.split.top || sc.split.bot)));
    if (sc.split) {
      setText('spTop', sc.split.top || '');
      setText('spBot', sc.split.bot || '');
    }

    // Hide unused overlays cleanly
    showEl('socialOv', false);
    showEl('keywordPop', !!sc.keyword);
    if (sc.keyword) setText('keywordPop', sc.keyword);
    showEl('infographic', false);
    showEl('flash', false);
    showEl('dip', false);
  }

  window.renderAt = renderAt;
  window.READY = true;
  renderAt(0);
}

init();

// scene.js — Pure 2D Vector Animation & Motion Graphics Director (1080x1920)
// Fully compatible with generate_storyboard.py schema (characters dict, actors+beats, custom_objects, bg_image, prop_svg, viz_3d/viz_2d)
import { buildCharacter2D, drawCharacter2D, computeSpeechVisemes2D } from './js/character2d.js';
import { drawWorld2D, drawSceneAnim2D, drawWeather2D, drawFX2D } from './js/world2d.js';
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
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 60, gy - 165, 120, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(cx - 52, gy - 235, 104, 70);
    } else {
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
  } else if (p === 'motorcycle') {
    const mx = cx + 220;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(mx - 75, gy - 36, 36, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + 75, gy - 36, 36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath(); ctx.arc(mx - 75, gy - 36, 18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + 75, gy - 36, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(mx - 70, gy - 60); ctx.lineTo(mx + 50, gy - 85); ctx.lineTo(mx + 80, gy - 55); ctx.lineTo(mx - 40, gy - 35);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(mx - 45, gy - 82, 55, 16);
  } else if (p === 'car') {
    const mx = cx + 210;
    ctx.fillStyle = '#2563eb';
    ctx.beginPath(); ctx.roundRect(mx - 150, gy - 110, 300, 72, 22); ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.roundRect(mx - 95, gy - 165, 185, 65, 18); ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(mx - 88, gy - 38, 36, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + 88, gy - 38, 36, 0, Math.PI * 2); ctx.fill();
  } else if (p === 'gift_box') {
    const bx = cx + 220;
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(bx - 55, gy - 100, 110, 100);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx - 12, gy - 100, 24, 100);
    ctx.fillRect(bx - 55, gy - 62, 110, 22);
  } else if (p === 'smartphone_giant') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.roundRect(cx + 150, gy - 360, 180, 320, 24); ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.roundRect(cx + 162, gy - 344, 156, 288, 16); ctx.fill();
  }
  ctx.restore();
}

function drawCustomObjects2D(ctx, objs, t, W, groundY) {
  if (!Array.isArray(objs) || !objs.length) return;
  for (const o of objs.slice(0, 10)) {
    if (!o || typeof o !== 'object') continue;
    const type = String(o.type || o.shape || 'box').toLowerCase();
    const ox = W * 0.5 + (Number(o.x) || 0) * 180;
    const oy = groundY - (Number(o.y) || 0.5) * 150;
    const w = (Number(o.w || o.sx || 1) || 1) * 70;
    const h = (Number(o.h || o.sy || 1) || 1) * 70;
    const col = o.color || '#38bdf8';

    ctx.save();
    ctx.translate(ox, oy);
    if (o.glow) {
      ctx.shadowColor = col;
      ctx.shadowBlur = 24;
    }
    ctx.fillStyle = col;
    if (type === 'sphere' || type === 'circle') {
      ctx.beginPath(); ctx.arc(0, 0, w * 0.5, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'cone' || type === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.6); ctx.lineTo(-w * 0.5, h * 0.5); ctx.lineTo(w * 0.5, h * 0.5);
      ctx.closePath(); ctx.fill();
    } else if (type === 'torus' || type === 'ring') {
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(8, w * 0.18);
      ctx.beginPath(); ctx.arc(0, 0, w * 0.45, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 10); ctx.fill();
    }
    ctx.restore();
  }
}

function resolveBeat(actor, u, fallbackAction, fallbackExpr) {
  if (Array.isArray(actor.beats) && actor.beats.length) {
    let active = actor.beats[0];
    for (const b of actor.beats) {
      if ((Number(b.t) || 0) <= u + 0.001) active = b;
    }
    return {
      action: active.action || fallbackAction || 'talk',
      expression: active.expression || active.emotion || fallbackExpr || 'happy',
    };
  }
  return {
    action: actor.action || fallbackAction || 'talk',
    expression: actor.expression || actor.emotion || fallbackExpr || 'happy',
  };
}

function computePose2D(chDef, sc, chState, t, lt, dur, u, visemes, env) {
  const resolved = resolveBeat(chState || {}, u, sc.action, sc.emotion);
  const act = String(resolved.action).toLowerCase();
  const emo = String(resolved.expression).toLowerCase();
  const actorId = (chState && (chState.who || chState.id)) || '';
  const isSpeaking = !!(sc.speech && (
    !sc.speaker || sc.speaker === actorId || (chState && chState.speaker === true)
  ));
  const gestureBeat = Math.sin(t * 4.5 + (chDef.seed || 0));

  const P = {
    x: (chState && chState.x !== undefined) ? chState.x : 0,
    y: 0,
    s: (chState && chState.scale !== undefined) ? chState.scale : 1,
    ry: (chState && chState.ry !== undefined) ? chState.ry : ((chState && chState.facing !== undefined) ? chState.facing : 1),
    lean: 0,
    walk: 0,
    walkAmt: 0,
    sit: act === 'sit' || act === 'eat' || act === 'read' || act === 'type_laptop',
    aL: [0, 0.14],
    aR: [0, 0.14],
    eL: 0.24,
    eR: 0.24,
    expr: emo,
    visemes: isSpeaking ? visemes : { aa: 0, oh: 0, ee: 0, mm: 0 },
    hy: isSpeaking ? Math.sin(t * 2.2) * 0.04 : 0,
    lookX: 0,
    lookY: 0,
  };

  if (act === 'walk' || act === 'walk_in' || act === 'run') {
    const spd = act === 'run' ? 9.5 : 5.4;
    P.walk = t * spd;
    P.walkAmt = 1;
    P.aL = [Math.sin(P.walk) * 0.65, 0.18];
    P.aR = [-Math.sin(P.walk) * 0.65, 0.18];
    P.eL = 0.55;
    P.eR = 0.55;
  } else if (act === 'wave' || act === 'raise_hand') {
    P.aR = [-2.4 + Math.sin(t * 8) * 0.3, 0.65];
    P.eR = 0.85;
    P.aL = [0.1, 0.18];
  } else if (act === 'celebrate' || act === 'cheer' || act === 'clap') {
    P.aL = [-2.4 + Math.sin(t * 6) * 0.2, 0.5];
    P.aR = [-2.4 - Math.sin(t * 6) * 0.2, 0.5];
    P.eL = 0.45;
    P.eR = 0.45;
  } else if (act === 'think') {
    P.aR = [-1.4, 0.2];
    P.eR = 1.6;
    P.lean = 0.04;
    P.expr = 'think';
  } else if (act === 'shock') {
    P.aL = [-1.6, 0.5];
    P.aR = [-1.6, 0.5];
    P.eL = 1.1;
    P.eR = 1.1;
    P.expr = 'surprised';
  } else if (act === 'point' || act === 'explain' || act === 'thumbs_up' || act === 'palm_up') {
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
  } else if (act === 'play_piano' || act === 'type_laptop') {
    P.aL = [-0.85, 0.12];
    P.aR = [-0.85, 0.12];
    P.eL = 1.1 + Math.sin(t * 10) * 0.15;
    P.eR = 1.1 - Math.sin(t * 10) * 0.15;
  } else {
    if (isSpeaking) {
      const talkAmp = clamp(env * 1.4, 0.18, 1);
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

  try {
    await document.fonts.load('900 100px Nunito', 'A');
  } catch (_) {}

  let sb = { scenes: [], characters: {} };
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
    t0: 0, t1: 5, set: 'park', time_of_day: 'day', weather: 'clear',
    badge: '2D STUDIO', title_text: 'Animasi 2D', speech: 'Selamat datang di 2D Studio Engine!',
  }];

  // Normalize timing from timeline.json (start/end from build_audio.py)
  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const tSc = tl.scenes && tl.scenes[i];
    if (tSc && tSc.start !== undefined && tSc.end !== undefined) {
      sc.t0 = Number(tSc.start);
      sc.t1 = Number(tSc.end);
      sc._tl = tSc;
      cursor = Math.max(cursor, sc.t1);
    } else if (sc.t0 === undefined || sc.t1 === undefined) {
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

  // Build character map from BOTH sb.characters (dict) and sb.chars (array)
  const charMap = new Map();
  const charList = [];
  if (sb.characters && typeof sb.characters === 'object' && !Array.isArray(sb.characters)) {
    let idx = 0;
    for (const [cid, cdef] of Object.entries(sb.characters)) {
      const built = buildCharacter2D(cdef || {}, idx++);
      charMap.set(cid, built);
      charList.push({ id: cid, def: built });
    }
  } else if (Array.isArray(sb.chars) && sb.chars.length) {
    sb.chars.forEach((c, idx) => {
      const cid = c.id || `char_${idx}`;
      const built = buildCharacter2D(c, idx);
      charMap.set(cid, built);
      charList.push({ id: cid, def: built });
    });
  }
  if (!charList.length) {
    const def = buildCharacter2D({ gender: 'male', age: 'teen', role: 'casual' }, 0);
    charMap.set('tokoh1', def);
    charList.push({ id: 'tokoh1', def });
  }

  // Preload custom bg images & SVG props
  const imgCache = new Map();
  for (const sc of scenes) {
    for (const key of [sc.bg_image, sc.prop_svg]) {
      if (key && !imgCache.has(key)) {
        const img = new Image();
        img.src = key;
        imgCache.set(key, img);
      }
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

    let env = 0;
    let speechProg = u;
    const tSc = sc._tl;
    if (tSc && Array.isArray(tSc.env) && tSc.env.length) {
      const spStart = Number(tSc.speech_start || sc.t0);
      const spDur = Math.max(0.1, Number(tSc.speech_dur || dur));
      if (ct >= spStart && ct <= spStart + spDur) {
        const ei = clamp(Math.floor((ct - spStart) * FPS), 0, tSc.env.length - 1);
        env = tSc.env[ei] || 0;
        speechProg = clamp((ct - spStart) / spDur, 0, 1);
      }
    } else if (Array.isArray(tl.env) && tl.env.length) {
      const ei = clamp(Math.floor(ct * FPS), 0, tl.env.length - 1);
      env = tl.env[ei] || 0;
    } else if (sc.speech || sc.subtitle) {
      env = 0.55 + 0.35 * Math.sin(ct * 14);
    }
    const speechText = sc.speech || sc.subtitle || '';
    const visemes = computeSpeechVisemes2D(speechText, speechProg, env);

    // Full Videography & Cinematography Camera Engine
    const camMode = String(sc.camera || sc.cam || 'establishing').toLowerCase();
    const scActorsPreview = Array.isArray(sc.actors)
      ? sc.actors
      : (Array.isArray(sc.chars) ? sc.chars : [{ who: charList[0].id, x: 0 }]);
    const spkActor = scActorsPreview.find(a => (a.who || a.id) === sc.speaker) || scActorsPreview[0] || { x: 0 };
    const targetX = (spkActor.x || 0) * -170;
    const smoothU = u * u * (3 - 2 * u);

    let zoom = 1.0;
    let panX = 0;
    let panY = 0;
    let rot = 0;
    let camPitch = 0;
    let parallaxX = 0;

    if (camMode === 'extreme_closeup') {
      zoom = lerp(1.48, 1.65, easeOut(u));
      panX = lerp(targetX * 0.8, targetX, easeOut(u));
      panY = lerp(-150, -185, easeOut(u));
      parallaxX = panX * 0.4;
    } else if (camMode === 'closeup' || camMode === 'medium_closeup' || camMode === 'cutaway_closeup' || camMode === 'detail_macro') {
      const zEnd = camMode === 'medium_closeup' ? 1.28 : 1.44;
      zoom = lerp(1.12, zEnd, easeOut(u));
      panX = lerp(0, targetX, easeOut(u));
      panY = lerp(-20, -130, easeOut(u));
      parallaxX = panX * 0.5;
    } else if (camMode === 'over_the_shoulder') {
      zoom = 1.32;
      panX = targetX * 0.6 + 85;
      panY = -95;
      parallaxX = -65;
    } else if (camMode === 'dolly_zoom') {
      // Hitchcock Vertigo effect: zoom increases while parallax shifts strongly
      zoom = lerp(1.02, 1.42, smoothU);
      parallaxX = lerp(-90, 90, smoothU);
      camPitch = lerp(-25, 35, smoothU);
    } else if (camMode.includes('dolly_in') || camMode.includes('push_in')) {
      zoom = lerp(1.04, 1.34, easeOut(u));
      panX = lerp(0, targetX * 0.8, easeOut(u));
      panY = lerp(0, -90, easeOut(u));
      parallaxX = panX * 0.6;
    } else if (camMode.includes('dolly_out') || camMode.includes('pull_back') || camMode.includes('zoom_out')) {
      zoom = lerp(1.32, 1.0, easeOut(u));
      panY = lerp(-80, 0, easeOut(u));
    } else if (camMode === 'whip_pan') {
      const whip = u < 0.28 ? easeOut(u / 0.28) : 1;
      zoom = 1.18;
      panX = lerp(-140, targetX * 0.5, whip);
      parallaxX = panX * 1.5;
    } else if (camMode.includes('truck_') || camMode.includes('pan_')) {
      const dir = camMode.includes('right') ? -1 : 1;
      zoom = 1.16;
      panX = lerp(-85 * dir, 85 * dir, smoothU);
      parallaxX = panX * 1.4;
    } else if (camMode.includes('tilt_up') || camMode.includes('crane_up')) {
      zoom = 1.18;
      camPitch = lerp(-75, 85, smoothU);
      panY = lerp(65, -45, smoothU);
    } else if (camMode.includes('tilt_down') || camMode.includes('crane_down')) {
      zoom = 1.18;
      camPitch = lerp(85, -75, smoothU);
      panY = lerp(-45, 65, smoothU);
    } else if (camMode.includes('dutch')) {
      zoom = camMode.includes('dramatic') ? lerp(1.18, 1.28, easeOut(u)) : 1.16;
      rot = camMode.includes('dramatic') ? (-0.065 + Math.sin(u * Math.PI) * 0.03) : -0.032;
      panX = lerp(0, targetX * 0.4, easeOut(u));
      camPitch = 22;
    } else if (camMode === 'worms_eye' || camMode.includes('low')) {
      zoom = camMode === 'worms_eye' ? 1.28 : lerp(1.14, 1.22, easeOut(u));
      camPitch = camMode === 'worms_eye' ? 130 : 85;
      panY = -35;
    } else if (camMode === 'birds_eye' || camMode.includes('high')) {
      zoom = camMode === 'birds_eye' ? 1.24 : lerp(1.12, 1.18, easeOut(u));
      camPitch = camMode === 'birds_eye' ? -130 : -85;
      panY = 45;
    } else if (camMode.includes('orbit') || camMode.includes('follow')) {
      const dir = camMode.includes('right') ? -1 : 1;
      zoom = 1.15;
      panX = Math.sin(u * Math.PI) * 95 * dir;
      parallaxX = panX * 1.4;
    } else if (camMode === 'handheld') {
      zoom = 1.12;
      panX = Math.sin(ct * 3.1) * 14 + Math.cos(ct * 5.7) * 6;
      panY = Math.cos(ct * 2.7) * 10;
      rot = Math.sin(ct * 2.2) * 0.012;
    } else if (camMode === 'rack_focus') {
      zoom = lerp(1.10, 1.24, smoothU);
      panY = lerp(25, -60, smoothU);
    } else if (camMode === 'extreme_wide' || camMode === 'establishing_wide' || camMode === 'wide') {
      zoom = lerp(1.0, 1.06, u);
      parallaxX = lerp(-35, 35, u);
    } else {
      zoom = lerp(1.02, 1.08, u);
      parallaxX = lerp(-25, 25, u);
    }

    if (sc.shake) {
      panX += Math.sin(ct * 42) * 12;
      panY += Math.cos(ct * 37) * 10;
    }

    const maxPanX = Math.max(0, (W * (zoom - 1)) * 0.46);
    const maxPanY = Math.max(0, (H * (zoom - 1)) * 0.46);
    panX = clamp(panX, -maxPanX, maxPanX);
    panY = clamp(panY, -maxPanY, maxPanY);

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2 + panX, H / 2 + panY);
    if (rot !== 0) ctx.rotate(rot);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);

    const tod = sc.time_of_day || sc.tod || 'day';
    const customBg = sc.bg_image ? imgCache.get(sc.bg_image) : null;
    let groundY = Math.round(H * 0.73 + camPitch);
    if (customBg && customBg.complete && customBg.naturalWidth > 0) {
      const scCov = Math.max(W / customBg.naturalWidth, H / customBg.naturalHeight);
      const dw = customBg.naturalWidth * scCov;
      const dh = customBg.naturalHeight * scCov;
      ctx.drawImage(customBg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      const fg = ctx.createLinearGradient(0, groundY - 40, 0, H);
      fg.addColorStop(0, 'rgba(15, 23, 42, 0)');
      fg.addColorStop(0.25, 'rgba(15, 23, 42, 0.35)');
      fg.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, groundY - 40, W, H - groundY + 40);
    } else {
      groundY = drawWorld2D(ctx, sc.set, tod, sc.weather, ct, parallaxX, W, H, null, camPitch);
    }

    // Full-screen procedural timelapse / background animation (building, plant, etc.)
    drawSceneAnim2D(ctx, sc.scene_anim, u, ct, W, H, groundY);

    // Topic-specific custom 2D objects & props
    drawCustomObjects2D(ctx, sc.custom_objects, ct, W, groundY);
    drawProp2D(ctx, sc.prop, ct, W, groundY);

    const propImg = sc.prop_svg ? imgCache.get(sc.prop_svg) : null;
    if (propImg && propImg.complete && propImg.naturalWidth > 0) {
      const pw = 240;
      const ph = (propImg.naturalHeight / propImg.naturalWidth) * pw;
      ctx.drawImage(propImg, W * 0.72 - pw / 2, groundY - ph + 15, pw, ph);
    }

    const hasViz = (sc.viz_2d && sc.viz_2d !== 'none') || (sc.viz_3d && sc.viz_3d !== 'none');
    const scActors = Array.isArray(sc.actors)
      ? sc.actors
      : (Array.isArray(sc.chars)
        ? sc.chars
        : [{ who: charList[0].id, x: 0 }]);

    if (hasViz) {
      const vizY = scActors.length ? 650 : 780;
      const vizScale = scActors.length ? 0.96 : 1.08;
      const vizImg = sc.viz_svg ? imgCache.get(sc.viz_svg) : null;
      drawViz2D(ctx, sc, ct, lt, W * 0.5, vizY, vizScale, vizImg);
    }

    const count = scActors.length;
    scActors.forEach((chState, idx) => {
      const cid = chState.who || chState.id || `char_${idx}`;
      let def = charMap.get(cid);
      if (!def) {
        def = buildCharacter2D(chState, idx);
        charMap.set(cid, def);
      }
      const defaultX = count === 1 ? 0 : (idx - (count - 1) / 2) * 1.45;
      const worldX = chState.x !== undefined ? chState.x : defaultX;
      const cx = W * 0.5 + worldX * 220;
      const pose = computePose2D(def, sc, chState, ct, lt, dur, u, visemes, env);
      const pxPerUnit = hasViz ? 235 : 275;
      drawCharacter2D(ctx, def, pose, ct, cx, groundY + 25, pxPerUnit);
    });

    drawWeather2D(ctx, sc.weather, ct, W, H);
    drawFX2D(ctx, sc.fx, sc.t0, ct, W, H);
    ctx.restore();

    // Update HTML HUD overlays
    const pf = document.getElementById('progfill');
    if (pf) pf.style.width = `${clamp(ct / TOTAL, 0, 1) * 100}%`;

    showEl('badge', false);

    const titleTxt = sc.title_text || sc.title || '';
    const showTitle = !!titleTxt && (!sc.overlay_type || sc.overlay_type === 'title');
    showEl('title', showTitle, easeOut(Math.min(1, lt * 3)));
    if (showTitle) setText('title', titleTxt);

    const cardMain = (sc.card && sc.card.latin) || sc.card_main || '';
    const cardSub = (sc.card && sc.card.cyr) || sc.card_sub || '';
    const cardMean = (sc.card && sc.card.mean) || sc.card_meaning || '';
    const hasCard = !!(cardMain || cardMean || cardSub);
    showEl('card', hasCard, easeOut(Math.min(1, lt * 3)));
    if (hasCard) {
      setText('latin', cardMain);
      setText('cyr', cardSub);
      setText('mean', cardMean);
    }

    const fullSub = String(sc.subtitle || sc.speech || '').trim();
    const hasSub = !!fullSub;
    showEl('subtitle', hasSub);
    if (hasSub) {
      const words = fullSub.split(/\s+/).filter(Boolean);
      let chunkTxt = fullSub;
      if (words.length > 6) {
        const chunks = [];
        let cur = [];
        for (const w of words) {
          cur.push(w);
          const hitPunct = /[,.;:!?]$/.test(w) && cur.length >= 3;
          if (cur.length >= 5 || hitPunct) {
            chunks.push(cur.join(' '));
            cur = [];
          }
        }
        if (cur.length) chunks.push(cur.join(' '));
        const totalChars = chunks.reduce((s, c) => s + c.length, 0) || 1;
        const targetChar = clamp(speechProg, 0, 0.999) * totalChars;
        let acc = 0;
        chunkTxt = chunks[chunks.length - 1];
        for (const c of chunks) {
          acc += c.length;
          if (targetChar <= acc) {
            chunkTxt = c;
            break;
          }
        }
      }
      setText('subtxt', chunkTxt);
    }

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

    showEl('socialOv', false);
    const kwTxt = sc.keyword_pop || sc.keyword || '';
    showEl('keywordPop', !!kwTxt);
    if (kwTxt) setText('keywordPop', kwTxt);
    showEl('infographic', false);
    showEl('flash', false);
    showEl('dip', false);
  }

  window.renderAt = renderAt;
  window.READY = true;
  renderAt(0);
}

init();

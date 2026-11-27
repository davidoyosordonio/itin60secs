/* IT in 60 Seconds: shared kit for every simulator's ?video=1 mode.
 *
 * A video is a list of CUES (one narration line each) and a SCENES map that draws a frame for any
 * time t. Frames are pure functions of t, so the pipeline (pipeline/make-video.mjs) can render them
 * one by one. Usage from a simulator page that has <canvas id="stage" width="1080" height="1920">:
 *
 *   VideoKit.start({ cues, scenes, cover: 1.2, noCaptions: ['hook'], theme: 'v2' });
 *
 * Themes: 'classic' (default, videos #1-#5, #70-#104) | 'v2' (Dark premium, owner's pick 2026-11-27):
 * near-black background with drifting warm glow and film grain, Bahnschrift headings, glass cards,
 * sentence subtitles in a dark box, push transitions between layouts, slow camera drift.
 *
 * URL options: d=…   cue durations (from TTS) | sp=… speech length per cue (caption timing)
 *              captions=0 | manual=1 | t=12.5 (render one still frame)
 *
 * Optional (v2 videos):
 *   cfg.sfx  = { transitions: 'swish', events: [{ cue: 'hook', at: 0.05 | p: 0.5 | word: '2G', kind: 'ding', gain: 1 }] }
 *              sound effects; the pipeline synthesizes them (pipeline/sfx.mjs) and mixes them under the voice.
 *   cfg.lead = seconds of silence before the first line (default 0.1), e.g. to let a notification sound play first.
 *   SIM.setWordTimes([[...], ...]) — the pipeline passes each caption word's start time, measured from the
 *              voice with faster-whisper, so subtitles (and VK.wordTime) follow the voice exactly.
 *   VK.lucide(name, x, y, size, color): Lucide icons (load ../shared/lucide-icons.js before this file).
 */
(() => {
  'use strict';
  const W = 1080, H = 1920;
  const CLASSIC = {
    text: '#eef3ff', dim: '#8d9bbd', faint: 'rgba(141,155,189,0.35)', cyan: '#38d9ff', green: '#39ff88',
    yellow: '#ffd23f', orange: '#ff9f2e', red: '#ff3b5c', panel: 'rgba(16,26,48,0.94)',
    line: 'rgba(120,160,255,0.28)', dark: '#06101c',
  };
  // v2 palette. The classic keys are mapped too, so shared helpers (pill, text…) work in both themes.
  const V2 = {
    bg: '#0F1013', ink: '#F4F2EE', sub: '#9A9EA8', card: '#181A20', track: '#2A2D35', accent: '#FFC24A',
    accent2: '#7FA7FF', good: '#5BD58A', bad: '#FF6B6B', border: 'rgba(255,255,255,0.08)', shadow: 'rgba(0,0,0,0.6)',
    subBox: 'rgba(8,9,12,0.80)',
    text: '#F4F2EE', dim: '#9A9EA8', faint: 'rgba(154,158,168,0.35)', cyan: '#7FA7FF', green: '#5BD58A',
    yellow: '#FFC24A', orange: '#FFC24A', red: '#FF6B6B', panel: '#181A20', line: 'rgba(255,255,255,0.08)', dark: '#0F1013',
  };
  const COL = { ...CLASSIC };
  let SANS = '"Segoe UI", Inter, Roboto, Arial, sans-serif';
  let MONO = 'Consolas, "Cascadia Mono", "Courier New", monospace';
  const HEAD = 'Bahnschrift, "Segoe UI", sans-serif';
  const BODY = '"Segoe UI Variable Display", "Segoe UI", sans-serif';
  let theme = 'classic';

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const seg = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
  const easeOut = x => 1 - (1 - x) ** 3;
  const easeIn = x => x * x * x;
  const easeInOut = x => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  const easeBack = x => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2;
  const spring = x => (x <= 0 ? 0 : x >= 1 ? 1 : easeBack(x));

  let ctx = null;
  let cues = [], durations = [], starts = [], total = 0;

  // ---------- drawing helpers ----------
  function font(size, weight = 800, fam = SANS) { ctx.font = `${weight} ${size}px ${fam}`; }
  function text(str, x, y, o = {}) {
    const fam = o.fam ?? (o.mono ? MONO : SANS), weight = o.weight ?? 800;
    let size = o.size ?? 48;
    font(size, weight, fam);
    if (o.maxW) {
      const w = ctx.measureText(str).width;
      if (w > o.maxW) { size = Math.floor(size * o.maxW / w); font(size, weight, fam); }
    }
    ctx.textAlign = o.align ?? 'center';
    ctx.textBaseline = 'middle';
    if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = o.blur ?? 28; }
    if (o.stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = o.strokeW ?? 10; ctx.strokeStyle = o.stroke; ctx.strokeText(str, x, y); }
    ctx.fillStyle = o.color ?? COL.text;
    ctx.fillText(str, x, y);
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  }
  function rrect(x, y, w, h, r, fill, stroke, lw = 3) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  function alpha(a, fn) { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; fn(); ctx.restore(); }
  function pop(k, x, y, fn) { if (k <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); fn(); ctx.restore(); }
  function shakeAt(lt, start, mag = 16, dur = 0.35) {
    const k = (lt - start) / dur;
    if (k < 0 || k > 1) return;
    const m = mag * (1 - k);
    ctx.translate(Math.sin(lt * 90) * m, Math.cos(lt * 70) * m);
  }
  function pill(str, x, y, color, bg, size = 34) {
    const fam = theme === 'v2' ? HEAD : SANS;
    font(size, 800, fam);
    const w = ctx.measureText(str).width + size * 2;
    rrect(x - w / 2, y - size, w, size * 2, size, bg, color, 3);
    text(str, x, y + 2, { size, color, fam });
  }

  // ---------- v2 helpers (exported) ----------
  // Glass card with a soft drop shadow and hairline border.
  function card(x, y, w, h, r = 44) {
    ctx.save(); ctx.shadowColor = V2.shadow; ctx.shadowBlur = 70; ctx.shadowOffsetY = 24;
    rrect(x, y, w, h, r, V2.card); ctx.restore();
    rrect(x, y, w, h, r, null, V2.border, 2);
  }
  // Words slide up one after another with a small overshoot. lt = local time, t0 = when to start.
  function wordsIn(line, x, y, size, lt, t0, o = {}) {
    font(size, o.weight ?? 700, o.fam ?? HEAD);
    const ws = line.split(' '), sp = ctx.measureText(' ').width;
    let widths = ws.map(w => ctx.measureText(w).width);
    let totalW = widths.reduce((a, b) => a + b, 0) + sp * (ws.length - 1);
    if (o.maxW && totalW > o.maxW) {
      size = Math.floor(size * o.maxW / totalW); font(size, o.weight ?? 700, o.fam ?? HEAD);
      widths = ws.map(w => ctx.measureText(w).width); totalW = o.maxW;
    }
    const gap = ctx.measureText(' ').width;
    let cx = o.align === 'center' ? x - totalW / 2 : x;
    ws.forEach((w, i) => {
      const k = seg(lt, t0 + i * (o.stagger ?? 0.07), t0 + i * (o.stagger ?? 0.07) + 0.5);
      if (k > 0) {
        ctx.save(); ctx.globalAlpha *= Math.min(1, k * 2.5);
        ctx.translate(cx, y + (1 - spring(k)) * 60);
        ctx.fillStyle = (o.colors && o.colors[i]) || o.color || V2.ink;
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(w, 0, 0); ctx.restore();
      }
      cx += widths[i] + gap;
    });
  }

  // Left-aligned heading with an optional grey line under it (v2 layout: heading y 300, content from y ~410).
  function headline(line, sub, lt, t0 = 0.12, o = {}) {
    const y = o.y ?? 300;
    wordsIn(line, 90, y, o.size ?? 76, lt, t0, { maxW: 900, color: o.color });
    if (sub) alpha(seg(lt, t0 + 0.3, t0 + 0.6), () => text(sub, 92, y + 60, { size: 40, weight: 500, fam: BODY, color: V2.sub, align: 'left', maxW: 900 }));
  }
  // A block that springs up into place (k: 0..1 progress), and an icon inside a tinted circle.
  function rise(k, fn, dy = 160) {
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha *= Math.min(1, k * 2); ctx.translate(0, (1 - spring(k)) * dy); fn(); ctx.restore();
  }
  function disc(kind, x, y, r, col) {
    rrect(x - r, y - r, 2 * r, 2 * r, r, col + '26', col, 3);
    icon(kind, x, y, r * 1.1, col);
  }
  // Lucide icon (24x24 line drawing) centered at (x, y), size px across. o.sw = stroke width in icon units (2).
  const LPATHS = new Map();
  function lucide(name, x, y, size, color, o = {}) {
    let p = LPATHS.get(name);
    if (!p) {
      const L = window.LUCIDE && window.LUCIDE[name];
      if (!L) throw new Error(`Lucide icon "${name}" missing: load ../shared/lucide-icons.js, or add the name to pipeline/build-icons.mjs and run it`);
      const join = ds => { const all = new Path2D(); for (const d of ds) all.addPath(new Path2D(d)); return all; };
      p = { s: join(L.s), f: L.f ? join(L.f) : null };
      LPATHS.set(name, p);
    }
    ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 24, size / 24);
    ctx.lineWidth = o.sw ?? 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = color; ctx.fillStyle = color;
    if (p.f) ctx.fill(p.f);
    ctx.stroke(p.s); ctx.restore();
  }
  // Lucide icon in a tinted circle (like disc).
  function ldisc(name, x, y, r, col) {
    rrect(x - r, y - r, 2 * r, 2 * r, r, col + '26', col, 3);
    lucide(name, x, y, r * 1.05, col);
  }
  // Split text into lines that fit maxW at the given font (for chat bubbles, notes).
  function wrap(str, maxW, size, weight = 500, fam = BODY) {
    font(size, weight, fam);
    const lines = [];
    let cur = '';
    for (const w of str.split(' ')) {
      const next = cur ? cur + ' ' + w : w;
      if (cur && ctx.measureText(next).width > maxW) { lines.push(cur); cur = w; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  // Line icons, centered at (x, y), about s pixels across.
  function icon(kind, x, y, s, color) {
    const c = ctx;
    c.save(); c.translate(x, y); c.strokeStyle = color; c.fillStyle = color; c.lineWidth = Math.max(2, s * 0.1); c.lineCap = 'round'; c.lineJoin = 'round';
    const L = (...pts) => { c.beginPath(); c.moveTo(pts[0] * s, pts[1] * s); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i] * s, pts[i + 1] * s); c.stroke(); };
    const O = (cx, cy, r, fill) => { c.beginPath(); c.arc(cx * s, cy * s, r * s, 0, Math.PI * 2); fill ? c.fill() : c.stroke(); };
    const R = (rx, ry, w, h, r, fill) => { c.beginPath(); c.roundRect(rx * s, ry * s, w * s, h * s, r * s); fill ? c.fill() : c.stroke(); };
    switch (kind) {
      case 'power': c.beginPath(); c.arc(0, 0, s * 0.42, -Math.PI * 0.32, Math.PI * 1.32); c.stroke(); L(0, -0.55, 0, -0.08); break;
      case 'check': L(-0.32, 0, -0.08, 0.24, 0.36, -0.24); break;
      case 'cross': L(-0.28, -0.28, 0.28, 0.28); L(0.28, -0.28, -0.28, 0.28); break;
      case 'lock': R(-0.36, -0.05, 0.72, 0.55, 0.1, true); c.beginPath(); c.arc(0, -0.05 * s, 0.24 * s, Math.PI, 0); c.stroke(); break;
      case 'unlock': R(-0.36, -0.05, 0.72, 0.55, 0.1, true); c.beginPath(); c.arc(-0.24 * s, -0.25 * s, 0.24 * s, Math.PI, 0); c.stroke(); L(-0.48, -0.25, -0.48, -0.12); break;
      case 'key': O(-0.26, 0, 0.18); L(-0.08, 0, 0.46, 0); L(0.3, 0, 0.3, 0.16); L(0.42, 0, 0.42, 0.13); break;
      case 'mail': R(-0.45, -0.3, 0.9, 0.6, 0.06); L(-0.42, -0.26, 0, 0.06, 0.42, -0.26); break;
      case 'bank': L(-0.48, -0.16, 0, -0.44, 0.48, -0.16, -0.48, -0.16); [-0.3, -0.1, 0.1, 0.3].forEach(cx => L(cx, -0.06, cx, 0.3)); L(-0.48, 0.42, 0.48, 0.42); break;
      case 'cart': L(-0.48, -0.34, -0.32, -0.34, -0.2, 0.14, 0.36, 0.14, 0.46, -0.2, -0.26, -0.2); O(-0.12, 0.34, 0.07, true); O(0.28, 0.34, 0.07, true); break;
      case 'chat': R(-0.5, -0.42, 1, 0.7, 0.2); L(-0.2, 0.28, -0.35, 0.5, 0, 0.28); break;
      case 'shield': c.beginPath(); c.moveTo(0, -0.48 * s); c.lineTo(0.4 * s, -0.32 * s); c.bezierCurveTo(0.4 * s, 0.15 * s, 0.2 * s, 0.38 * s, 0, 0.48 * s);
        c.bezierCurveTo(-0.2 * s, 0.38 * s, -0.4 * s, 0.15 * s, -0.4 * s, -0.32 * s); c.closePath(); c.stroke(); break;
      case 'warn': L(0, -0.44, 0.48, 0.4, -0.48, 0.4, 0, -0.44); L(0, -0.12, 0, 0.14); O(0, 0.27, 0.05, true); break;
      case 'user': O(0, -0.2, 0.18); c.beginPath(); c.arc(0, 0.46 * s, 0.36 * s, Math.PI, 0); c.stroke(); break;
      case 'mic': R(-0.14, -0.46, 0.28, 0.56, 0.14); c.beginPath(); c.arc(0, -0.02 * s, 0.3 * s, 0, Math.PI); c.stroke(); L(0, 0.28, 0, 0.46); break;
      case 'phone': R(-0.27, -0.46, 0.54, 0.92, 0.1); L(-0.08, 0.34, 0.08, 0.34); break;
      case 'play': c.beginPath(); c.moveTo(-0.28 * s, -0.38 * s); c.lineTo(0.4 * s, 0); c.lineTo(-0.28 * s, 0.38 * s); c.closePath(); c.fill(); break;
      case 'game': R(-0.52, -0.28, 1.04, 0.56, 0.28); L(-0.3, 0, -0.1, 0); L(-0.2, -0.1, -0.2, 0.1); O(0.22, 0, 0.06, true); break;
      case 'update': c.beginPath(); c.arc(0, 0, s * 0.36, -Math.PI * 0.1, Math.PI * 1.35); c.stroke(); L(0.38, -0.38, 0.37, -0.06, 0.06, -0.1); break;
      case 'headphones': c.beginPath(); c.arc(0, 0.05 * s, 0.4 * s, Math.PI, 0); c.stroke(); R(-0.5, 0.02, 0.2, 0.38, 0.08, true); R(0.3, 0.02, 0.2, 0.38, 0.08, true); break;
      case 'bus': R(-0.42, -0.44, 0.84, 0.76, 0.12); L(-0.42, -0.02, 0.42, -0.02); O(-0.22, 0.44, 0.08, true); O(0.22, 0.44, 0.08, true); break;
      case 'robot': R(-0.4, -0.26, 0.8, 0.62, 0.14); L(0, -0.26, 0, -0.44); O(0, -0.46, 0.05, true); O(-0.16, 0.04, 0.07, true); O(0.16, 0.04, 0.07, true); break;
      case 'wifi': [0.46, 0.31, 0.16].forEach(r => { c.beginPath(); c.arc(0, 0.3 * s, r * s, -Math.PI * 0.78, -Math.PI * 0.22); c.stroke(); }); O(0, 0.3, 0.05, true); break;
      case 'globe': O(0, 0, 0.44); c.beginPath(); c.ellipse(0, 0, 0.2 * s, 0.44 * s, 0, 0, Math.PI * 2); c.stroke(); L(-0.44, 0, 0.44, 0); break;
      case 'laptop': R(-0.36, -0.36, 0.72, 0.5, 0.06); L(-0.5, 0.28, 0.5, 0.28); break;
      case 'clock': O(0, 0, 0.44); L(0, -0.26, 0, 0, 0.18, 0.12); break;
      case 'share': O(-0.3, 0, 0.1, true); O(0.3, -0.28, 0.1, true); O(0.3, 0.28, 0.1, true); L(-0.3, 0, 0.3, -0.28); L(-0.3, 0, 0.3, 0.28); break;
      case 'pin': c.beginPath(); c.arc(0, -0.12 * s, 0.3 * s, Math.PI * 0.85, Math.PI * 2.15); c.lineTo(0, 0.5 * s); c.closePath(); c.stroke(); O(0, -0.12, 0.1, true); break;
      case 'video': R(-0.48, -0.3, 0.68, 0.6, 0.1); L(0.24, -0.08, 0.48, -0.24, 0.48, 0.24, 0.24, 0.08); break;
      case 'music': O(-0.18, 0.28, 0.16, true); L(-0.04, 0.28, -0.04, -0.45, 0.32, -0.3); break;
      case 'tower': L(-0.28, 0.5, 0, -0.3, 0.28, 0.5); L(-0.16, 0.16, 0.16, 0.16); O(0, -0.36, 0.07, true);
        c.beginPath(); c.arc(0, -0.36 * s, 0.22 * s, -Math.PI * 0.85, -Math.PI * 0.15); c.stroke();
        c.beginPath(); c.arc(0, -0.36 * s, 0.38 * s, -Math.PI * 0.85, -Math.PI * 0.15); c.stroke(); break;
      case 'battery': R(-0.44, -0.24, 0.8, 0.48, 0.08); R(0.38, -0.1, 0.08, 0.2, 0.03, true); break;
      case 'creditcard': R(-0.48, -0.32, 0.96, 0.64, 0.08); L(-0.48, -0.12, 0.48, -0.12); L(-0.32, 0.14, -0.06, 0.14); break;
      case 'thermo': R(-0.09, -0.48, 0.18, 0.66, 0.09); O(0, 0.3, 0.18); L(0, 0.24, 0, -0.1); break;
      default: O(0, 0, 0.3);
    }
    c.restore();
  }

  // ---------- backgrounds and brand ----------
  function drawBackground(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#060a14'); g.addColorStop(1, '#0d1730');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const rg = ctx.createRadialGradient(540, 760, 50, 540, 760, 900);
    rg.addColorStop(0, 'rgba(56,217,255,0.10)'); rg.addColorStop(1, 'rgba(56,217,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(90,140,255,0.07)'; ctx.lineWidth = 2;
    const off = (t * 24) % 90;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 90) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = -90 + off; y <= H; y += 90) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  }
  let GRAIN = null;
  function makeGrain() {
    GRAIN = [0, 1, 2, 3].map(seed => {
      const c = document.createElement('canvas'); c.width = 540; c.height = 960;
      const g = c.getContext('2d'), img = g.createImageData(540, 960);
      let s = 1234 + seed * 999;
      for (let i = 0; i < img.data.length; i += 4) {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = (s >>> 24) & 0xff;
      }
      g.putImageData(img, 0, 0); return c;
    });
  }
  function drawBackgroundV2(t) {
    ctx.fillStyle = V2.bg; ctx.fillRect(0, 0, W, H);
    [[300 + 80 * Math.sin(t * 0.5), 700 + 60 * Math.cos(t * 0.4), 720, 'rgba(255,170,60,0.13)'],
     [820 + 70 * Math.cos(t * 0.45), 1300 + 80 * Math.sin(t * 0.35), 660, 'rgba(110,140,255,0.07)']].forEach(([x, y, r, c]) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });
    ctx.save(); ctx.globalAlpha = 0.06; ctx.drawImage(GRAIN[Math.floor(t * 30) % 4], 0, 0, W, H); ctx.restore();
  }
  function drawBrand() {
    ctx.save();
    ctx.letterSpacing = '6px';
    text('IT IN 60 SECONDS', 540, 250, { size: 32, color: 'rgba(56,217,255,0.85)' });
    ctx.restore();
  }
  function drawBrandV2(t) {
    const k = easeOut(seg(t, 0, 0.5));
    ctx.save(); ctx.globalAlpha = k; ctx.translate(-30 * (1 - k), 0);
    ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.strokeStyle = V2.accent;
    ctx.beginPath(); ctx.arc(110, 150, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, easeOut(seg(t, 0.1, 1.2)))); ctx.stroke();
    font(24, 700, HEAD); ctx.fillStyle = V2.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('60', 110, 152);
    font(34, 600, HEAD); ctx.textAlign = 'left'; ctx.fillText('IT in 60 Seconds', 160, 152);
    ctx.restore();
  }

  // Shared end card: "60 SECONDS" ring logo + FOLLOW FOR MORE
  function sceneOutro({ p, lt }) {
    if (theme === 'v2') return sceneOutroV2({ p, lt });
    pop(easeBack(seg(lt, 0, 0.4)), 540, 640, () => {
      ctx.lineWidth = 24; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(56,217,255,0.18)';
      ctx.beginPath(); ctx.arc(0, 0, 180, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = COL.cyan;
      ctx.beginPath();
      ctx.arc(0, 0, 180, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, easeOut(seg(p, 0, 0.8))));
      ctx.stroke();
      text('60', 0, -12, { size: 190, weight: 900 });
      text('SECONDS', 0, 100, { size: 40, color: COL.cyan });
    });
    alpha(seg(lt, 0.15, 0.45), () => text('IT IN 60 SECONDS', 540, 920, { size: 76, weight: 900 }));
    const pulse = 1 + 0.04 * Math.sin(lt * 6);
    pop(easeBack(seg(lt, 0.3, 0.7)) * pulse, 540, 1090, () => {
      rrect(-330, -70, 660, 140, 70, COL.yellow);
      text('FOLLOW FOR MORE', 0, 4, { size: 60, weight: 900, color: COL.dark });
    });
  }
  function sceneOutroV2({ p, lt }) {
    pop(spring(seg(lt, 0, 0.45)), 540, 700, () => {
      ctx.lineWidth = 22; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,194,74,0.16)';
      ctx.beginPath(); ctx.arc(0, 0, 170, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = V2.accent;
      ctx.beginPath(); ctx.arc(0, 0, 170, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, easeOut(seg(p, 0, 0.8)))); ctx.stroke();
      text('60', 0, -10, { size: 170, weight: 700, fam: HEAD, color: V2.ink });
      text('seconds', 0, 92, { size: 40, weight: 600, fam: HEAD, color: V2.sub });
    });
    wordsIn('IT in 60 Seconds', 540, 990, 80, lt, 0.2, { align: 'center' });
    const k = spring(seg(lt, 0.45, 0.85)), pulse = 1 + 0.03 * Math.sin(lt * 5);
    pop(k * pulse, 540, 1130, () => {
      rrect(-290, -64, 580, 128, 64, V2.accent);
      text('Follow for more', 0, 4, { size: 58, weight: 700, fam: HEAD, color: V2.bg });
    });
  }

  // Number → words, so the TTS reads "four thousand nine hundred fifty" exactly.
  const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
    'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function numWords(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
    if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numWords(n % 100) : '');
    if (n < 1e6) return numWords(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + numWords(n % 1000) : '');
    return String(n);
  }

  // ---------- captions (word timing from text length; speech length per cue from TTS if given) ----------
  let CAP = [], SPEECH = [], WT = [];
  const WT_CACHE = new Map();
  function buildCaptions() {
    WT_CACHE.clear();
    CAP = cues.map((c, i) => {
      const ws = c.cap.split(/\s+/), cd = durations[i];
      const speak = SPEECH[i] > 0 ? SPEECH[i] : Math.max(0.5, cd - Math.min(0.35, cd * 0.15));
      const weights = ws.map(w => w.replace(/[^\w]/g, '').length + 2 + (/[,:;]$/.test(w) ? 3 : 0) + (/[.?!]$/.test(w) ? 5 : 0));
      const sum = weights.reduce((a, b) => a + b, 0);
      let acc = 0;
      // Measured word times (from the voice) when the pipeline gave them; otherwise an estimate from word length.
      const times = WT[i] && WT[i].length === ws.length ? WT[i].slice()
        : weights.map(wt => { const s = (acc / sum) * speak; acc += wt; return s; });
      // classic: 1-3 word chunks; v2: phrases that end at punctuation, at most ~34 characters
      const chunks = [];
      let cur = [];
      ws.forEach((w, j) => {
        cur.push(j);
        const chars = cur.map(k => ws[k]).join(' ').length;
        const brk = theme === 'v2'
          ? (/[.?!,:;]$/.test(w) || chars >= 34)
          : (cur.length >= 3 || chars >= 16 || /[.?!,:]$/.test(w));
        if (brk) { chunks.push(cur); cur = []; }
      });
      if (cur.length) chunks.push(cur);
      const maxJoin = theme === 'v2' ? 40 : 24;
      for (let k = chunks.length - 1; k > 0; k--) {
        const prev = chunks[k - 1], last = ws[prev[prev.length - 1]];
        const joined = [...prev, ...chunks[k]].map(j => ws[j]).join(' ');
        // v2: a tiny lead-in like "So," would flash alone for a split second; keep it with the next phrase
        const tinyPrev = theme === 'v2' && prev.map(j => ws[j]).join(' ').length <= 6;
        const joinable = ((chunks[k].length === 1 || theme === 'v2') && !/[.?!,:]$/.test(last)) || tinyPrev;
        if (joinable && joined.length <= maxJoin) chunks.splice(k - 1, 2, [...prev, ...chunks[k]]);
      }
      return { words: ws, times, chunks, speak };
    });
  }
  function drawCaption(i, lt) {
    const { words: ws, times, chunks } = CAP[i];
    let wi = 0;
    for (let j = 0; j < times.length; j++) if (times[j] <= lt) wi = j;
    const chunk = chunks.find(ch => ch.includes(wi));
    const size = 74;
    font(size, 900);
    const space = ctx.measureText(' ').width;
    const widths = chunk.map(j => ctx.measureText(ws[j]).width);
    const tw = widths.reduce((a, b) => a + b, 0) + space * (chunk.length - 1);
    ctx.save();
    ctx.translate(540, 1420);
    const sc = Math.min(1, 940 / tw);
    ctx.scale(sc, sc);
    let x = -tw / 2;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    chunk.forEach((j, n) => {
      ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(ws[j], x, 0);
      ctx.fillStyle = j === wi ? COL.yellow : '#ffffff'; ctx.fillText(ws[j], x, 0);
      x += widths[n] + space;
    });
    ctx.restore();
  }
  // v2: whole phrase in a dark rounded box, no word-by-word color (that pattern reads as mass-produced).
  function drawSubtitleV2(i, lt) {
    const { words: ws, times, chunks, speak } = CAP[i];
    let wi = 0;
    for (let j = 0; j < times.length; j++) if (times[j] <= lt) wi = j;
    const ci = chunks.findIndex(ch => ch.includes(wi)), chunk = chunks[ci];
    const startT = times[chunk[0]], next = chunks[ci + 1], endT = next ? times[next[0]] : speak + 0.3;
    const k = seg(lt, startT - 0.02, startT + 0.18) * (ci === chunks.length - 1 ? 1 - seg(lt, endT, endT + 0.25) : 1);
    if (k <= 0) return;
    const str = chunk.map(j => ws[j]).join(' ');
    font(52, 600, BODY);
    const w = Math.min(980, ctx.measureText(str).width + 70);
    ctx.save(); ctx.globalAlpha = k; ctx.translate(0, (1 - easeOut(k)) * 18);
    rrect(540 - w / 2, 1376, w, 96, 30, V2.subBox);
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(str, 540, 1425, 920);
    ctx.restore();
  }

  // ---------- timeline ----------
  function cueIndex(id) { return cues.findIndex(c => c.id === id); }
  const cueStart = id => starts[cueIndex(id)];
  const cueDur = id => durations[cueIndex(id)];
  // When a caption word is spoken, in seconds from the start of its cue: the first word at or after word
  // number `from` that starts with `word` (case and punctuation ignored). Lets a scene move on the exact word.
  const normWord = w => w.toLowerCase().replace(/[^a-z0-9]/g, '');
  function wordTime(id, word, from = 0) {
    const key = `${id}|${word}|${from}`;
    if (WT_CACHE.has(key)) return WT_CACHE.get(key);
    const i = cueIndex(id);
    if (i < 0) throw new Error(`wordTime: no cue "${id}"`);
    const want = normWord(word), { words: ws, times } = CAP[i];
    const j = ws.findIndex((w, k) => k >= from && normWord(w).startsWith(want));
    if (j < 0) throw new Error(`wordTime: "${word}" not in the caption of cue "${id}"`);
    WT_CACHE.set(key, times[j]);
    return times[j];
  }
  // cfg.sfx -> [{ t, kind, gain }] in seconds from the start of the video (read by the pipeline).
  function resolveSfx(sfx, scenes) {
    if (!sfx) return [];
    const out = [];
    if (sfx.transitions) {
      cues.forEach((c, i) => {
        if (i > 0 && scenes[c.id].layout !== scenes[cues[i - 1].id].layout) out.push({ t: starts[i], kind: sfx.transitions, gain: sfx.transitionGain ?? 1 });
      });
    }
    for (const e of sfx.events || []) {
      const i = cueIndex(e.cue);
      if (i < 0) throw new Error(`sfx: no cue "${e.cue}"`);
      const lt = e.word != null ? wordTime(e.cue, e.word, e.from ?? 0) : e.p != null ? e.p * durations[i] : (e.at ?? 0);
      out.push({ t: starts[i] + lt + (e.shift ?? 0), kind: e.kind, gain: e.gain ?? 1 });
    }
    return out.map(e => ({ ...e, t: +Math.max(0, e.t).toFixed(3) })).sort((a, b) => a.t - b.t);
  }

  function start(cfg) {
    const params = new URLSearchParams(location.search);
    cues = cfg.cues;
    theme = cfg.theme === 'v2' ? 'v2' : 'classic';
    Object.assign(COL, theme === 'v2' ? V2 : CLASSIC);
    if (theme === 'v2') { SANS = HEAD; MONO = HEAD; makeGrain(); }
    const scenes = cfg.scenes, noCaptions = new Set(cfg.noCaptions || []);
    document.body.classList.add('video');
    const cv = document.getElementById('stage');
    ctx = cv.getContext('2d');
    const d = (params.get('d') || '').split(',').map(Number);
    durations = cues.map((c, i) => (d[i] > 0 ? d[i] : c.d));
    starts = []; total = 0;
    for (const x of durations) { starts.push(total); total += x; }
    SPEECH = (params.get('sp') || '').split(',').map(Number);
    const captionsOn = params.get('captions') !== '0';
    buildCaptions();
    const PUSH = 0.45;
    // Runs of consecutive cues that share a layout: the camera keeps pushing in across the whole run
    // (resetting per cue would make the picture jump at every cue change).
    const runStart = [], runEnd = [];
    cues.forEach((c, i) => {
      const same = i > 0 && scenes[c.id].layout === scenes[cues[i - 1].id].layout;
      runStart[i] = same ? runStart[i - 1] : starts[i];
    });
    for (let i = cues.length - 1; i >= 0; i--) {
      const same = i < cues.length - 1 && scenes[cues[i].id].layout === scenes[cues[i + 1].id].layout;
      runEnd[i] = same ? runEnd[i + 1] : starts[i] + durations[i];
    }

    // v2 camera: slow push-in over each layout run; dx shifts the whole scene for push transitions.
    function drawScene(idx, lt, dx) {
      const id = cues[idx].id, cd = durations[idx], p = clamp(lt / cd, 0, 1);
      ctx.save();
      ctx.translate(dx, 0);
      const s = 1 + 0.03 * clamp((starts[idx] + lt - runStart[idx]) / (runEnd[idx] - runStart[idx]), 0, 1);
      ctx.translate(540, 900); ctx.scale(s, s); ctx.translate(-540, -900);
      scenes[id].draw({ p, lt, cd, t: starts[idx] + lt, i: idx });
      ctx.restore();
    }

    function renderAt(t) {
      t = clamp(t, 0, total - 1e-6);
      let i = 0;
      while (i < starts.length - 1 && starts[i + 1] <= t) i++;
      const id = cues[i].id, lt = t - starts[i], cd = durations[i];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      if (theme === 'v2') {
        drawBackgroundV2(t);
        const changed = i > 0 && scenes[id].layout !== scenes[cues[i - 1].id].layout;
        if (changed && lt < PUSH) {
          const k = easeInOut(lt / PUSH);
          drawScene(i - 1, durations[i - 1], -k * W);
          drawScene(i, lt, (1 - k) * W);
        } else {
          drawScene(i, lt, 0);
        }
        if (id !== 'outro') drawBrandV2(t);
        if (captionsOn && !noCaptions.has(id)) drawSubtitleV2(i, lt);
        return;
      }
      drawBackground(t);
      ctx.save();
      if (i > 0 && scenes[id].layout !== scenes[cues[i - 1].id].layout) {
        const e = easeOut(seg(lt, 0, 0.22)), sc = 1.05 - 0.05 * e;
        ctx.globalAlpha = e;
        ctx.translate(540, 900); ctx.scale(sc, sc); ctx.translate(-540, -900);
      }
      scenes[id].draw({ p: clamp(lt / cd, 0, 1), lt, cd, t, i });
      ctx.restore();
      if (id !== 'outro') drawBrand();
      if (captionsOn && !noCaptions.has(id)) drawCaption(i, lt);
    }

    window.SIM = {
      W, H, fps: 30, total, durations, starts, cover: cfg.cover ?? 1, theme, lead: cfg.lead,
      cues: cues.map(({ id, say, cap }) => ({ id, say, cap })),
      seek: renderAt, ready: false,
      // resolved on read, so 'word' events use the measured word times once the pipeline has set them
      get sfx() { return resolveSfx(cfg.sfx, scenes); },
      setWordTimes(arr) { WT = arr || []; buildCaptions(); },
    };
    // cfg.waitFor: optional promise (e.g. images decoding) that must finish before the pipeline renders
    Promise.all([document.fonts.ready, cfg.waitFor]).then(() => { window.SIM.ready = true; });
    const tParam = params.get('t');
    if (params.get('manual') === '1' || tParam !== null) { renderAt(Number(tParam) || 0); return; }
    let t0 = performance.now();
    cv.addEventListener('click', () => { t0 = performance.now(); });
    const loop = now => {
      let tt = (now - t0) / 1000;
      if (tt > total + 1.5) { t0 = now; tt = 0; }
      renderAt(Math.min(tt, total - 0.001));
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  window.VideoKit = {
    W, H, COL, HEAD, BODY, clamp, seg, easeOut, easeIn, easeInOut, easeBack, spring,
    get ctx() { return ctx; },
    get SANS() { return SANS; },
    get MONO() { return MONO; },
    get T() { return V2; },
    font, text, rrect, alpha, pop, shakeAt, pill, card, wordsIn, headline, icon, rise, disc, lucide, ldisc, wrap,
    sceneOutro, words: numWords, cueStart, cueDur, wordTime, start,
  };
})();

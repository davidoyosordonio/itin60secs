/* IT in 60 Seconds: shared drawing parts for the scam-safety videos (v2 look). Load after video-kit.js.
 *
 * Everything draws in "phone space": a phone is 580 x 1060, its screen is x 16..564, y 16..1044.
 *   ScamKit.phone(x, y, scale, screenFn, { net, time, dark, hand })  phone (+ illustrated hand) with your screen
 *   ScamKit.chatHeader(name, sub, { icon, dark, avatar })            app header at the top of the screen
 *   ScamKit.bubble(x, y, lines, { side, dark, link, border, strike, fill, color, maxW })  -> { w, h }
 *   ScamKit.typing(x, y, t, dark)  ScamKit.replyBox(text, dark)  ScamKit.stamp(str, x, y, col, k, rot, size)
 *   ScamKit.toggle(x, y, on)  ScamKit.wrapBubble(text, maxW)
 * All made-up names, masked numbers, no real logos.
 */
(() => {
  'use strict';
  const VK = window.VideoKit;
  const ctx = () => VK.ctx;
  const PW = 580, PH = 1060;
  const INK = '#14161A', GREY = '#6B7280', BLUE = '#1F6FEB';
  const SKIN = { base: '#C68E63', shade: '#A0683F', light: '#DBA67C', nail: '#EAC6A8' };
  const { spring, easeOut } = VK;

  function stamp(str, x, y, col, k, rot = -0.12, size = 56) {
    VK.pop(spring(k), x, y, () => {
      const c = ctx(); c.save(); c.rotate(rot); VK.font(size, 700, VK.HEAD);
      const w = c.measureText(str).width + 64;
      VK.rrect(-w / 2, -size * 0.95, w, size * 1.9, 18, 'rgba(15,16,19,0.82)', col, 6);
      VK.text(str, 0, 4, { size, weight: 700, color: col, fam: VK.HEAD }); c.restore();
    });
  }
  function toggle(x, y, on) {
    VK.rrect(x - 60, y - 32, 120, 64, 32, on > 0.5 ? VK.T.good : '#4A4E58');
    VK.rrect(x - 52 + 56 * on, y - 26, 52, 52, 26, '#FFFFFF');
  }

  // ---------- hand (right hand, palm behind the phone, thumb + fingertips in front) ----------
  function handBack() {
    const c = ctx();
    c.save();
    const g = c.createLinearGradient(0, 900, 0, 1460); g.addColorStop(0, SKIN.base); g.addColorStop(1, SKIN.shade);
    c.fillStyle = g; c.beginPath(); c.moveTo(-40, 1010);
    c.bezierCurveTo(-60, 860, 640, 840, 640, 1000);
    c.bezierCurveTo(650, 1100, 600, 1180, 560, 1260); c.lineTo(540, 1480); c.lineTo(150, 1480); c.lineTo(130, 1250);
    c.bezierCurveTo(40, 1180, -30, 1110, -40, 1010); c.fill();
    const g2 = c.createLinearGradient(560, 0, 680, 0); g2.addColorStop(0, '#8A5634'); g2.addColorStop(1, SKIN.shade);
    c.fillStyle = g2; c.beginPath(); c.roundRect(556, 552, 116, 470, 50); c.fill();
    c.fillStyle = '#2F3B57'; c.beginPath(); c.moveTo(118, 1330); c.quadraticCurveTo(345, 1300, 572, 1330); c.lineTo(590, 1480); c.lineTo(100, 1480); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(100, 1330, 490, 10);
    c.restore();
  }
  function finger(x0, y, len, th, rot) {
    const c = ctx();
    c.save(); c.translate(x0, y); c.rotate(rot);
    const g = c.createLinearGradient(0, -th / 2, 0, th / 2); g.addColorStop(0, SKIN.light); g.addColorStop(0.55, SKIN.base); g.addColorStop(1, SKIN.shade);
    c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
    c.fillStyle = g; c.beginPath(); c.roundRect(-len, -th / 2, len + th * 0.45, th, th / 2); c.fill();
    c.shadowBlur = 0; c.shadowOffsetY = 0;
    const g2 = c.createLinearGradient(-len * 0.2, 0, th * 0.45, 0); g2.addColorStop(0, 'rgba(110,62,32,0)'); g2.addColorStop(1, 'rgba(110,62,32,0.45)');
    c.fillStyle = g2; c.beginPath(); c.roundRect(-len, -th / 2, len + th * 0.45, th, th / 2); c.fill();
    c.fillStyle = SKIN.nail; c.globalAlpha *= 0.85; c.beginPath(); c.roundRect(-len + 9, -th / 2 + 14, th * 0.4, th - 28, th * 0.18); c.fill();
    c.restore();
  }
  function handFront() {
    const c = ctx();
    [[640, 610, 92, 90, 0.05], [646, 708, 98, 94, 0.02], [644, 806, 96, 92, -0.01], [632, 900, 84, 86, -0.05]].forEach(a => finger(...a));
    c.save(); c.translate(36, 1066); c.rotate(0.2);
    const g = c.createLinearGradient(-50, 0, 50, 0); g.addColorStop(0, SKIN.shade); g.addColorStop(0.45, SKIN.base); g.addColorStop(1, SKIN.light);
    c.shadowColor = 'rgba(0,0,0,0.4)'; c.shadowBlur = 24; c.shadowOffsetX = 8;
    c.fillStyle = g; c.beginPath(); c.roundRect(-50, -300, 100, 360, [50, 50, 30, 30]); c.fill();
    c.shadowBlur = 0; c.shadowOffsetX = 0;
    c.fillStyle = SKIN.nail; c.globalAlpha *= 0.85; c.beginPath(); c.roundRect(-30, -284, 60, 76, [28, 28, 16, 16]); c.fill();
    c.restore();
  }

  // ---------- phone ----------
  function statusBar(o) {
    const col = o.dark ? '#F4F2EE' : INK;
    VK.text(o.time ?? '7:12', 66, 58, { size: 26, weight: 700, fam: VK.BODY, color: col, align: 'left' });
    [0, 1, 2, 3].forEach(k => VK.rrect(420 + k * 13, 58 - k * 5, 9, 12 + k * 5, 2, k < 3 ? col : '#8B9099'));
    VK.text(o.net ?? '4G', 476, 58, { size: 24, weight: 700, fam: VK.BODY, color: col, align: 'left' });
    VK.rrect(512, 47, 38, 22, 6, null, col, 2.5); VK.rrect(516, 51, 26, 14, 3, col);
  }
  function phone(x, y, s, screenFn, o = {}) {
    const c = ctx();
    c.save(); c.translate(x, y); c.scale(s, s);
    if (o.hand) handBack();
    c.save(); c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 60; c.shadowOffsetY = 26;
    VK.rrect(0, 0, PW, PH, 70, '#0B0C10'); c.restore();
    VK.rrect(0, 0, PW, PH, 70, null, 'rgba(255,255,255,0.16)', 3);
    c.save(); c.beginPath(); c.roundRect(16, 16, PW - 32, PH - 32, 56); c.clip();
    c.fillStyle = o.dark ? '#121318' : '#F4F3F0'; c.fillRect(16, 16, PW - 32, PH - 32);
    statusBar(o);
    screenFn(c);
    c.restore();
    VK.rrect(PW / 2 - 9, 30, 18, 18, 9, '#05060A');
    if (o.hand) handFront();
    c.restore();
  }
  function chatHeader(name, sub, o = {}) {
    const ink = o.dark ? '#F4F2EE' : INK, grey = o.dark ? '#9A9EA8' : GREY;
    VK.lucide('chevron-left', 52, 142, 40, o.dark ? '#7FA7FF' : BLUE);
    VK.rrect(84, 106, 72, 72, 36, o.avatar ?? (o.dark ? '#2A2D35' : '#DCE6F8'));
    if (o.initials) VK.text(o.initials, 120, 144, { size: 32, weight: 700, fam: VK.HEAD, color: o.initialsColor ?? '#FFFFFF' });
    else VK.lucide(o.icon ?? 'user', 120, 142, 38, o.iconColor ?? (o.dark ? '#9A9EA8' : '#2B5FB8'));
    VK.text(name, 176, 128, { size: 34, weight: 700, fam: VK.BODY, color: ink, align: 'left', maxW: 330 });
    VK.text(sub, 176, 164, { size: 24, weight: 500, fam: VK.BODY, color: grey, align: 'left', maxW: 330 });
    if (o.call !== false) VK.lucide('phone', 520, 142, 36, o.dark ? '#7FA7FF' : BLUE);
    VK.rrect(16, 212, PW - 32, 2, 1, o.dark ? 'rgba(255,255,255,0.08)' : '#DADCE1');
  }
  const wrapBubble = (str, maxW = 340) => VK.wrap(str, maxW, 30, 500, VK.BODY);
  function bubble(x, y, lines, o = {}) {
    const c = ctx(), lh = 40, pad = 22;
    if (typeof lines === 'string') lines = wrapBubble(lines, o.maxW ?? 340);
    VK.font(30, 500, VK.BODY);
    const w = Math.max(...lines.map(l => c.measureText(l).width)) + pad * 2, h = lines.length * lh + pad * 2 - 6;
    const right = o.side === 'right', bx = right ? x - w : x;
    const fill = o.fill ?? (right ? (o.dark ? '#3B6FE0' : BLUE) : (o.dark ? '#2A2D35' : '#E5E7EB'));
    const color = o.color ?? (right ? '#FFFFFF' : (o.dark ? '#F4F2EE' : INK));
    c.save(); c.beginPath(); c.roundRect(bx, y, w, h, right ? [28, 28, 8, 28] : [28, 28, 28, 8]); c.fillStyle = fill; c.fill();
    if (o.border) { c.lineWidth = 4; c.strokeStyle = o.border; c.stroke(); }
    c.restore();
    lines.forEach((l, i) => {
      const isLink = o.link && i === lines.length - 1;
      const col = isLink ? (o.dark || right ? '#9CC2FF' : BLUE) : color;
      VK.text(l, bx + pad, y + pad + 17 + i * lh, { size: 30, weight: isLink ? 600 : 500, fam: VK.BODY, color: col, align: 'left' });
      if (isLink) {
        VK.font(30, 600, VK.BODY); const lw = c.measureText(l).width;
        VK.rrect(bx + pad, y + pad + 34 + i * lh, lw, 3, 1, col);
        if (o.strike > 0) VK.rrect(bx + pad - 6, y + pad + 15 + i * lh, (lw + 12) * easeOut(o.strike), 6, 3, VK.T.bad);
      }
    });
    return { x: bx, w, h };
  }
  function typing(x, y, t, dark) {
    const c = ctx();
    c.save(); c.beginPath(); c.roundRect(x, y, 120, 64, [28, 28, 28, 8]); c.fillStyle = dark ? '#2A2D35' : '#E5E7EB'; c.fill(); c.restore();
    [0, 1, 2].forEach(k => VK.alpha(0.35 + 0.65 * Math.max(0, Math.sin(t * 6 - k * 0.9)), () => VK.rrect(x + 26 + k * 26, y + 24, 16, 16, 8, dark ? '#F4F2EE' : '#6B7280')));
  }
  function replyBox(text, dark) {
    VK.rrect(40, PH - 150, PW - 80, 76, 38, dark ? '#1D2027' : '#FFFFFF', dark ? 'rgba(255,255,255,0.1)' : '#D5D8DE', 2);
    VK.text(text ?? 'Message', 80, PH - 112, { size: 26, weight: 500, fam: VK.BODY, color: '#9AA0A8', align: 'left' });
  }

  window.ScamKit = { PW, PH, INK, GREY, BLUE, stamp, toggle, phone, handBack, handFront, statusBar, chatHeader, bubble, wrapBubble, typing, replyBox };
})();

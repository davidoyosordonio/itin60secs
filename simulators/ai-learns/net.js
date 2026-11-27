/* Tiny neural network: 2 inputs -> H hidden (tanh) -> 1 output (sigmoid), trained by plain
 * full-batch gradient descent on binary cross-entropy. Works in the browser (window.TinyNet)
 * and in Node (require) so training results can be checked outside the page. */
(function (root) {
  'use strict';

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  }

  // Datasets in [-1, 1]². label 1 = blue, 0 = orange.
  function makeData(kind, seed, n) {
    const r = mulberry32(seed), pts = [];
    n = n || 140;
    if (kind === 'circle') {
      for (let i = 0; i < n; i++) {
        const inside = i < n * 0.43;
        const rad = inside ? 0.45 * Math.sqrt(r()) : 0.65 + 0.3 * r();
        const a = 2 * Math.PI * r();
        pts.push({ x: rad * Math.cos(a), y: rad * Math.sin(a), label: inside ? 1 : 0 });
      }
    } else if (kind === 'xor') {
      for (let i = 0; i < n; i++) {
        let x = r() * 2 - 1, y = r() * 2 - 1;
        if (Math.abs(x) < 0.08) x += x < 0 ? -0.08 : 0.08;
        if (Math.abs(y) < 0.08) y += y < 0 ? -0.08 : 0.08;
        pts.push({ x, y, label: x * y > 0 ? 1 : 0 });
      }
    } else { // 'blobs': two clusters
      for (let i = 0; i < n; i++) {
        const blue = i % 2 === 0;
        pts.push({ x: (blue ? -0.4 : 0.4) + gauss(r) * 0.22, y: (blue ? 0.35 : -0.35) + gauss(r) * 0.22, label: blue ? 1 : 0 });
      }
    }
    return pts;
  }

  // Parameter layout (H hidden): W1 [H*2] | b1 [H] | w2 [H] | b2 [1]  -> 4H + 1 numbers (33 for H = 8)
  const size = H => 4 * H + 1;
  function initNet(seed, H, scale) {
    const r = mulberry32(seed), p = new Float64Array(size(H));
    for (let i = 0; i < p.length; i++) p[i] = gauss(r) * (scale || 1);
    return p;
  }
  function predict(p, x, y, H) {
    const b1 = 2 * H, w2 = 3 * H, b2 = 4 * H;
    let z = p[b2];
    for (let j = 0; j < H; j++) z += p[w2 + j] * Math.tanh(p[2 * j] * x + p[2 * j + 1] * y + p[b1 + j]);
    return 1 / (1 + Math.exp(-z));
  }
  function evaluate(p, data, H) {
    let loss = 0, correct = 0;
    for (const d of data) {
      const o = Math.min(1 - 1e-9, Math.max(1e-9, predict(p, d.x, d.y, H)));
      loss -= d.label ? Math.log(o) : Math.log(1 - o);
      if ((o > 0.5) === (d.label === 1)) correct++;
    }
    return { loss: loss / data.length, acc: correct / data.length };
  }
  // One round = one full-batch gradient-descent step over every example.
  function step(p, data, lr, H) {
    const g = new Float64Array(p.length), h = new Float64Array(H), n = data.length;
    const b1 = 2 * H, w2 = 3 * H, b2 = 4 * H;
    for (const d of data) {
      let z = p[b2];
      for (let j = 0; j < H; j++) { h[j] = Math.tanh(p[2 * j] * d.x + p[2 * j + 1] * d.y + p[b1 + j]); z += p[w2 + j] * h[j]; }
      const dz = (1 / (1 + Math.exp(-z)) - d.label) / n;
      g[b2] += dz;
      for (let j = 0; j < H; j++) {
        g[w2 + j] += dz * h[j];
        const dh = dz * p[w2 + j] * (1 - h[j] * h[j]);
        g[2 * j] += dh * d.x; g[2 * j + 1] += dh * d.y; g[b1 + j] += dh;
      }
    }
    for (let i = 0; i < p.length; i++) p[i] -= lr * g[i];
  }
  // Train and keep a snapshot of every round (rounds+1 snapshots, round 0 = untrained).
  function train(p0, data, rounds, lr, H) {
    const P = p0.length, snaps = new Float64Array((rounds + 1) * P), loss = new Float64Array(rounds + 1), acc = new Float64Array(rounds + 1);
    const p = Float64Array.from(p0);
    for (let k = 0; k <= rounds; k++) {
      snaps.set(p, k * P);
      const e = evaluate(p, data, H);
      loss[k] = e.loss; acc[k] = e.acc;
      if (k < rounds) step(p, data, lr, H);
    }
    return { P, snaps, loss, acc, at: k => snaps.subarray(k * P, (k + 1) * P) };
  }

  const api = { mulberry32, makeData, size, initNet, predict, evaluate, step, train };
  root.TinyNet = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);

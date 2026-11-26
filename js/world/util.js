// chain/js/world/util.js: small shared helpers (seeded PRNG, easing, springs). No three.js imports.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const seg = (a, b, x) => clamp((x - a) / (b - a));          // linear 0..1 over [a, b]
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);          // power2.out in GSAP terms
export const power3Out = (t) => 1 - Math.pow(1 - t, 4);
export const power1InOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const power2InOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const expoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const backOut = (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
// exponential approach (tau seconds)
export const damp = (cur, target, tau, dt) => (tau <= 0 ? target : target + (cur - target) * Math.exp(-dt / tau));
// one semi-implicit Euler step of a damped spring; st = [x, v] in a Float32Array at offset o
export function spring(st, o, target, k, c, dt) {
  const n = dt > 0.017 ? Math.ceil(dt / 0.017) : 1, h = dt / n;
  let x = st[o], v = st[o + 1];
  for (let i = 0; i < n; i++) { v += (-k * (x - target) - c * v) * h; x += v * h; }
  st[o] = x; st[o + 1] = v;
}
export const TAU = Math.PI * 2, DEG = Math.PI / 180;

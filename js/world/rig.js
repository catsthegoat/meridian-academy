// chain/js/world/rig.js  (pure math, no imports)
// Verbatim from build-plan section 3. The page stub inlines a copy, so DOM planes and 3D never drift apart.
export const D = 10;          // distance from the camera to a text plane at its station (world units)
export const SLOPE = 0.14;    // the camera drops 0.14 per unit right, so content drifts up-left (spec §1.1.2)
export const PARALLAX = 0.006;// pointer camera shift at full deflection, as a fraction of Wd (x) and Hd (y)
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// travel speed in screen widths (at depth D) per unit of p: 6.5 for the hero exit, 10.5 from p 0.2 on.
// Calibrated on the reference: the "100%" track of the hero exit and the list, CTA and statement tracks.
// Total journey = 9.9 screen widths. Tunable; keep it smooth (no kinks).
// integration: S7 -> S8 is fast then slow in the reference (the charm card and the CTA rush in between p 0.87
// and 0.92, then the CTA eases in: 54 % at p 0.923, 31 % at 0.965, 8 % at 1.0; f0504..f0571). Same total travel.
export const rate = (p) => 6.5 + 4.0 * sstep(0.10, 0.20, p) + 7 * sstep(0.866, 0.885, p) * (1 - sstep(0.91, 0.93, p)) - 4.8 * sstep(0.91, 0.93, p);
// focus of expansion in screen widths right of centre: 2.3 during the hero exit, 3.0 after (spec §3.2)
export const foe = (p) => 2.3 + 0.7 * sstep(0.08, 0.14, p);
// vertical field of view (degrees) for an aspect ratio: 35 on landscape, 50 on portrait phones
export const fovFor = (a) => (a >= 1.2 ? 35 : a <= 0.75 ? 50 : 50 - (15 * (a - 0.75)) / 0.45);

export function makeRig(w, h) {
  const aspect = w / h, fov = fovFor(aspect), tan = Math.tan((fov * Math.PI) / 360);
  const Hd = 2 * D * tan, Wd = Hd * aspect, fpx = h / 2 / tan;   // visible size at depth D; focal length in CSS px
  const N = 2000, X = new Float64Array(N + 1), Z = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) {
    const pm = (i - 0.5) / N, dx = (Wd * rate(pm)) / N;
    X[i] = X[i - 1] + dx; Z[i] = Z[i - 1] - (dx * (D / Wd)) / foe(pm);
  }
  // camera position at progress p (linear extrapolation outside 0..1)
  function cam(p, o = { x: 0, y: 0, z: 0 }) {
    let x, z;
    if (p <= 0) { x = p * Wd * rate(0); z = (-x * (D / Wd)) / foe(0); }
    else if (p >= 1) { const e = (p - 1) * Wd * rate(1); x = X[N] + e; z = Z[N] - (e * (D / Wd)) / foe(1); }
    else { const f = p * N, i = Math.min(N - 1, Math.floor(f)), t = f - i; x = X[i] + (X[i + 1] - X[i]) * t; z = Z[i] + (Z[i + 1] - Z[i]) * t; }
    o.x = x; o.y = -SLOPE * x; o.z = z; return o;
  }
  // unit direction of travel at p
  function dir(p) { const vx = 1, vy = -SLOPE, vz = -(D / Wd) / foe(p), l = Math.hypot(vx, vy, vz); return { x: vx / l, y: vy / l, z: vz / l }; }
  // a point seen at screen (x01, y01) (fractions of a viewport of aspect aRef) at depth k*D from the
  // camera at station ps -> world point. aRef defaults to the live aspect.
  function place(ps, x01, y01, k = 1, aRef = aspect, o = { x: 0, y: 0, z: 0 }) {
    const c = cam(ps);
    o.x = c.x + (x01 - 0.5) * aRef * Hd * k;
    o.y = c.y + (0.5 - y01) * Hd * k;
    o.z = c.z - k * D; return o;
  }
  // world size of something that looks w01 wide (fraction of a viewport of aspect aRef) at depth k*D
  const size = (w01, k = 1, aRef = aspect) => w01 * aRef * Hd * k;
  // project world point pt from camera position c -> CSS px, scale relative to depth D
  function project(pt, c, o = { x: 0, y: 0, s: 1, depth: 0, visible: false }) {
    const dz = c.z - pt.z; o.depth = dz;
    if (dz < 0.05) { o.visible = false; return o; }
    o.x = w / 2 + ((pt.x - c.x) / dz) * fpx;
    o.y = h / 2 - ((pt.y - c.y) / dz) * fpx;
    o.s = D / dz; o.visible = true; return o;
  }
  return { w, h, aspect, fov, Hd, Wd, fpx, cam, dir, place, size, project };
}

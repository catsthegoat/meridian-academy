// chain/js/world-stub.js  (page lane)
// A stand-in World with the same API as chain/js/world/world.js (build-plan 9.2 / 9.3). main.js uses it when the
// real world module is missing or when ?stub is set. It projects the DOM planes with a verbatim copy of the rig
// (build-plan section 3) and draws light 2D outlines (the hero coin, the badge) on the canvas so plane alignment can
// be checked. Fix r2: no cards and no caption anchors any more (the user: no photos in the journey).
// Extra export for the page: makeRig (main.js projects planes with it until the world is ready).

export const WORLD_API = 1;

// ---------------------------------------------------------------- verbatim copy of build-plan section 3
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
// ---------------------------------------------------------------- end of the verbatim copy

// Captioned cards (build-plan 6.3, desktop rows): id, station p, x %, y %, w vw, k, aspect (w / h)
const CAPTIONED = [];   // fix r2: no cards
// Other placed objects of the desktop table, drawn as faint outlines only (id, p, x, y, w, k, aspect)
const OUTLINES = [
  ['BADGE', 1.0, 69.8, 46.5, 28.4, 1.05, 0.73],
];
// phone rows (js/world/layout.js PHONE_EXPLICIT / PHONE_NUDGE)
const PHONE = { BADGE: [1.0, 66, 27, 40, 1.05, 0.73] };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createWorld(opts = {}) {
  const { canvas, tier = 'high', onLoadProgress } = opts;
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  const listeners = {};
  const emit = (n, a) => (listeners[n] || []).forEach((cb) => { try { cb(a); } catch (e) { console.warn(e); } });
  let w = 1, h = 1, dpr = 1, rig = makeRig(1, 1), phone = false, aRef = 16 / 9;
  let quality = 0, colorway = 0, lastMs = 0, frames = 0;
  const camPos = { x: 0, y: 0, z: 0 };
  let ex = 0, ey = 0, pCur = 0, cursor = 'default', hover = null;
  const tmp = { x: 0, y: 0, z: 0 }, pr = { x: 0, y: 0, s: 1, depth: 0, visible: false };
  let down = null;

  const ready = new Promise((res) => {
    const t0 = performance.now();
    const step = () => {
      const f = clamp((performance.now() - t0) / 300, 0, 1);
      try { onLoadProgress && onLoadProgress(f); } catch (e) {}
      if (f < 1) setTimeout(step, 50); else res();
    };
    step();
  });

  function rows(id) {
    // returns [p, x, y, w, k, aspect] for a card id, phone-aware
    const r = CAPTIONED.find((c) => c[0] === id) || OUTLINES.find((c) => c[0] === id);
    if (!r) return null;
    if (!phone) return r.slice(1);
    if (PHONE[id]) return PHONE[id];
    const [, p, x, y, wv, k, a] = r;
    return [p, 50 + (x - 50) * 0.6, y, id[0] === 'L' && id.length === 3 ? Math.min(85, wv * 2.4) : Math.min(60, wv * 2.0), k, a];
  }
  function cardCorners(id) {
    const r = rows(id); if (!r) return null;
    const [p, x, y, wv, k, a] = r;
    const c = rig.place(p, x / 100, y / 100, k, aRef, { x: 0, y: 0, z: 0 });
    const ww = rig.size(wv / 100, k, aRef), hh = ww / a;
    return { c, ww, hh, k, p };
  }
  function projPoint(x, y, z, o) { tmp.x = x; tmp.y = y; tmp.z = z; return rig.project(tmp, camPos, o); }

  const world = {
    ready,
    resize(W, H, DPR = 1) {
      w = Math.max(1, W); h = Math.max(1, H); dpr = Math.min(DPR || 1, tier === 'low' ? 2 : 1.5);
      rig = makeRig(w, h); phone = w / h < 1; aRef = phone ? 390 / 844 : 16 / 9;
      if (canvas) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    },
    frame(input) {
      const t0 = performance.now();
      const { p = 0, pointer = {}, dt = 0.016, visible = true } = input || {};
      pCur = p;
      // pointer parallax: ex, ey eased with tau 0.25 s, 0 on touch or when the pointer is outside
      const live = pointer && pointer.inside && pointer.type !== 'touch';
      const tx = live ? clamp((pointer.x / w) * 2 - 1, -1, 1) : 0, ty = live ? clamp((pointer.y / h) * 2 - 1, -1, 1) : 0;
      const a = 1 - Math.exp(-Math.max(0, dt) / 0.25);
      ex += (tx - ex) * a; ey += (ty - ey) * a;
      if (Math.abs(ex) < 1e-4) ex = 0; if (Math.abs(ey) < 1e-4) ey = 0;
      rig.cam(p, camPos);
      camPos.x += ex * PARALLAX * rig.Wd; camPos.y += -ey * PARALLAX * rig.Hd;
      // hover / cursor: the ring area at the hero
      hover = null; cursor = 'default';
      if (live && p < 0.12) {
        const ring = projPoint(...placeXYZ(0, 0.5, phone ? 0.57 : 0.405, 1), pr);
        const rad = (rig.size((phone ? 74 : 40) / 100 / 2, 1, aRef) / Math.max(0.05, ring.depth)) * rig.fpx;
        if (ring.visible && Math.hypot(pointer.x - ring.x, pointer.y - ring.y) < rad) { hover = { kind: 'ring', id: 'ring' }; cursor = down ? 'grabbing' : 'grab'; }
      }
      if (!hover && live) {
        for (const c of CAPTIONED) {
          const q = cardRect(c[0]);
          if (q && pointer.x >= q.x0 && pointer.x <= q.x1 && pointer.y >= q.y0 && pointer.y <= q.y1) { hover = { kind: 'card', id: c[0] }; cursor = 'pointer'; break; }
        }
      }
      if (visible && ctx) draw(p);
      frames++; lastMs = performance.now() - t0;
      return { hover, cursor };
    },
    projectPlane({ p, k = 1 }) {
      const anchor = rig.place(p, 0.5, 0.5, k, rig.aspect, { x: 0, y: 0, z: 0 });
      const r = rig.project(anchor, camPos, { x: 0, y: 0, s: 1, depth: 0, visible: false });
      return { x: r.x, y: r.y, s: k * r.s, depth: r.depth, visible: r.visible };
    },
    anchors() {
      const m = new Map();
      for (const c of CAPTIONED) {
        const q = cardCorners(c[0]);
        const r = projPoint(q.c.x - q.ww / 2, q.c.y - q.hh / 2, q.c.z, { x: 0, y: 0, s: 1, depth: 0, visible: false });
        m.set(c[0], { x: r.x, y: r.y, s: r.s, visible: r.visible });
      }
      return m;
    },
    pointerDown(ev) {
      down = { x: ev.x, y: ev.y, id: ev.id, kind: hover ? hover.kind : null, card: hover && hover.kind === 'card' ? hover.id : null };
      return !!(hover && hover.kind === 'ring');
    },
    pointerMove() {},
    pointerUp(ev, cancelled) {
      if (down && !cancelled && down.card && Math.hypot(ev.x - down.x, ev.y - down.y) < 8) emit('cardclick', down.card);
      down = null;
    },
    setColorway(i) { colorway = clamp(i | 0, 0, 2); emit('colorway', colorway); },
    setQuality(level) { quality = clamp(level | 0, 0, 3); },
    on(name, cb) { (listeners[name] = listeners[name] || []).push(cb); return () => { listeners[name] = (listeners[name] || []).filter((f) => f !== cb); }; },
    stats() { return { tier, quality, dpr, drawCalls: 0, triangles: 0, visibleLinks: 0, textures: 0, envUpdates: 0, frameMs: +lastMs.toFixed(3), impl: 'stub', colorway, frames }; },
    dispose() { if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height); },
  };

  function placeXYZ(ps, x01, y01, k) { const o = rig.place(ps, x01, y01, k, aRef, { x: 0, y: 0, z: 0 }); return [o.x, o.y, o.z]; }
  function cardRect(id) {
    const q = cardCorners(id); if (!q) return null;
    const a = projPoint(q.c.x - q.ww / 2, q.c.y + q.hh / 2, q.c.z, { x: 0, y: 0, s: 1, depth: 0, visible: false });
    const b = projPoint(q.c.x + q.ww / 2, q.c.y - q.hh / 2, q.c.z, { x: 0, y: 0, s: 1, depth: 0, visible: false });
    if (!a.visible || !b.visible) return null;
    return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
  }

  function draw(p) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // brand pass: the page is navy everywhere: lavender outlines, violet fills
    const ink = 'rgba(196,181,253,';
    ctx.lineWidth = 1;
    // hero ring + emblem
    const [rx, ry, rz] = placeXYZ(0, 0.5, phone ? 0.57 : 0.405, 1);
    const ring = projPoint(rx, ry, rz, { x: 0, y: 0, s: 1, depth: 0, visible: false });
    if (ring.visible) {
      const px = (ww) => (ww / ring.depth) * rig.fpx;
      const outer = px(rig.size((phone ? 74 : 40) / 100 / 2, 1, aRef)), band = px(rig.size((phone ? 17.4 : 9.4) / 100, 1, aRef));
      ctx.strokeStyle = ink + '0.55)'; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(ring.x, ring.y, outer, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(ring.x, ring.y, Math.max(1, outer - band), 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const [ex_, ey_, ez_] = placeXYZ(0, 0.5, phone ? 0.57 : 0.405, 0.97);
      const em = projPoint(ex_, ey_, ez_, { x: 0, y: 0, s: 1, depth: 0, visible: false });
      if (em.visible) {
        // hero pass: the logo coin (half the ring across), no spiky star
        const span = px(rig.size((phone ? 37 : 20) / 100, 0.97, aRef)) * (ring.depth / em.depth);
        ctx.fillStyle = ink + '0.10)'; ctx.strokeStyle = ink + '0.6)';
        ctx.beginPath(); ctx.arc(em.x, em.y, span * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(em.x, em.y, span * 0.42, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // cards
    const all = OUTLINES.concat(CAPTIONED);
    for (const c of all) {
      const q = cardRect(c[0]);
      if (!q || q.x1 < 0 || q.x0 > w || q.y1 < 0 || q.y0 > h) continue;
      const cap = CAPTIONED.some((x) => x[0] === c[0]);
      ctx.strokeStyle = ink + (cap ? '0.75)' : '0.35)');
      ctx.fillStyle = cap ? 'rgba(124,58,237,0.22)' : ink + '0.05)';
      ctx.fillRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0);
      ctx.strokeRect(q.x0 + 0.5, q.y0 + 0.5, q.x1 - q.x0 - 1, q.y1 - q.y0 - 1);
      ctx.fillStyle = ink + '0.7)'; ctx.font = '600 11px Inter, -apple-system, sans-serif';
      ctx.fillText(c[0], q.x0 + 6, q.y0 + 15);
    }
  }

  return world;
}

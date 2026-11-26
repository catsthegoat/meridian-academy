// chain/js/world/chain.js: the chain, exactly the creator's recipe (plan §6.4):
//  1 link = TorusGeometry(0.5, 0.12) stretched y 1.6 · one InstancedMesh (one draw call) · one CatmullRomCurve3
//  (centripetal) through every section · link i at arc length s_i = s_end(p) + i·pitch (the open-chain, arc-length
//  form of t = (i/N + offset) % 1) placed with the curve point and pointed along its tangent · every second link
//  turned 90° about the tangent · scroll moves s_end (the "pull") · metalness 1 / roughness 0.2 + env map.
// Per frame the visible links are compacted into mesh.count (frustum test, cap 160 high / 90 low).
import { InstancedMesh, CatmullRomCurve3, Vector3, BufferGeometry, Float32BufferAttribute, ShaderMaterial, AdditiveBlending, Color } from 'three';
import { CHAIN_KEYS, phoneKey, linkMult } from './layout.js';
import { clamp, sstep, seg, easeOutCubic, lerp, TAU } from './util.js';

// fix2 (critic #3): heavy stadium links (straight sides, wire 26 % of the width, length 1.75 x the width), the
// creator's torus with its two halves pulled apart. Units: outer width 1. LINK_TORUS_LEN = outer length; PITCH = the
// centre spacing of interlocked links (inner length minus one wire = L - 2 d), so neighbours touch.
const LW = 1, LD = 0.26, LL = 1.75;
export const LINK_TORUS_LEN = LL, PITCH = LL - 2 * LD, PULL = 0.35;

// Gaussian-smooth a uniformly sampled path (spacing DS) with sigma sigW world units, then resample it at uniform arc
// length; the link-size multiplier, the arc-length labels and C.L follow the new arc length.
function roundCorners(P, MS, NS, sigW, C, L) {
  const sg = sigW / DS, R = Math.ceil(3 * sg), w = new Float32Array(R + 1);
  for (let k = 0; k <= R; k++) w[k] = Math.exp(-0.5 * (k / sg) * (k / sg));
  const Q = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) {
    let x = 0, y = 0, z = 0, ws = 0;
    for (let k = -R; k <= R; k++) {
      const j = i + k; if (j < 0 || j >= NS) continue;   // ends: only the samples that exist (the ends stay put)
      const ww = w[k < 0 ? -k : k]; x += P[j * 3] * ww; y += P[j * 3 + 1] * ww; z += P[j * 3 + 2] * ww; ws += ww;
    }
    Q[i * 3] = x / ws; Q[i * 3 + 1] = y / ws; Q[i * 3 + 2] = z / ws;
  }
  const cum = new Float64Array(NS);
  for (let i = 1; i < NS; i++) cum[i] = cum[i - 1] + Math.hypot(Q[i * 3] - Q[i * 3 - 3], Q[i * 3 + 1] - Q[i * 3 - 2], Q[i * 3 + 2] - Q[i * 3 - 1]);
  const L2 = cum[NS - 1], N2 = Math.floor(L2 / DS) + 2;
  const P2 = new Float32Array(N2 * 3), MS2 = new Float32Array(N2), U2 = new Float64Array(N2);
  let j = 0;
  for (let i = 0; i < N2; i++) {
    const s = Math.min(L2, i * DS);
    while (j < NS - 2 && cum[j + 1] < s) j++;
    const a = Math.min(1, (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]));
    for (let c = 0; c < 3; c++) P2[i * 3 + c] = Q[j * 3 + c] + (Q[j * 3 + 3 + c] - Q[j * 3 + c]) * a;
    MS2[i] = MS[j] + (MS[j + 1] - MS[j]) * a;
    if (i) U2[i] = U2[i - 1] + DS * 2 / (MS2[i] + MS2[i - 1]);
  }
  // labels were arc lengths on the old path: old sample index -> new arc length
  const remap = (s) => { const fi = Math.min(NS - 1.001, Math.max(0, s / DS)), k = fi | 0, a = fi - k; return cum[k] + (cum[k + 1] - cum[k]) * a; };
  for (const k in C.labels) C.labels[k] = remap(C.labels[k]);
  C.L = L2;
  return { NS: N2, P: P2, MS: MS2, U: U2, L: L2 };
}

export function stadiumLinkGeometry(radial = 12, arcSeg = 14, wireK = 1) {
  const a = LW / 2 - LD / 2, h = LL / 2 - LD / 2 - a, rw = (LD / 2) * wireK;   // centre-line semicircle radius, straight half-length, wire radius
  // centre line in the XY plane (Y = long axis): right straight (up), top arc, left straight (down), bottom arc
  const cl = [];   // [x, y, nx, ny] (in-plane outward normal)
  for (let i = 0; i <= arcSeg; i++) { const t = Math.PI * i / arcSeg, c = Math.cos(t), sn = Math.sin(t); cl.push([a * c, h + a * sn, c, sn]); }
  for (let i = 0; i <= arcSeg; i++) { const t = Math.PI + Math.PI * i / arcSeg, c = Math.cos(t), sn = Math.sin(t); cl.push([a * c, -h + a * sn, c, sn]); }
  cl.push(cl[0]);
  const pos = [], nor = [], idx = [], n = cl.length;
  for (let i = 0; i < n; i++) {
    const [x, y, nx, ny] = cl[i];
    for (let j = 0; j <= radial; j++) {
      const v = (j / radial) * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
      const ox = nx * cv, oy = ny * cv, oz = sv;
      pos.push(x + rw * ox, y + rw * oy, rw * oz); nor.push(ox, oy, oz);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const A = i * (radial + 1) + j, B = A + radial + 1;
    idx.push(A, B, A + 1, B, B + 1, A + 1);
  }
  const g = new BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}
const DS = 0.02;
// a vertical-ish hanging link in the screen plane: Y along (tx, ty, 0), face +Z (even) or turned 90 deg (odd)
export function linkMatrix(m, o, odd, tx, ty, ls, px, py, pz) {
  if (odd) { m[o] = 0; m[o + 1] = 0; m[o + 2] = ls; m[o + 8] = -ty * ls; m[o + 9] = tx * ls; m[o + 10] = 0; }
  else { m[o] = ty * ls; m[o + 1] = -tx * ls; m[o + 2] = 0; m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = ls; }
  m[o + 3] = 0; m[o + 4] = tx * ls; m[o + 5] = ty * ls; m[o + 6] = 0; m[o + 7] = 0; m[o + 11] = 0;
  m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1;
}

export function createChain({ tier, mat }) {
  const hi = tier === 'high';
  const geo = stadiumLinkGeometry(hi ? 12 : 8, hi ? 12 : 7);
  const CAP = hi ? 160 : 90, EXTRA = 24;
  const mesh = new InstancedMesh(geo, mat, CAP + EXTRA);
  mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(35048); mesh.name = 'chain';
  // fix3 (critic #5): the labs' glowing ice-cyan chain. A soft additive halo: the same links again (sharing the chain's
  // instance matrices, so no extra upload), as a fat low-poly wire (2.4 x) whose brightness falls off toward its
  // silhouette (n.v), so it reads as a 10-20 px glow round every link. Drawn only while the cyan light is on.
  const glowMat = new ShaderMaterial({
    name: 'ChainGlow', transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    uniforms: { uColor: { value: new Color('#3FE0FF') }, uOpacity: { value: 0 } },
    vertexShader: `varying float vF;
      void main() {
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 mv = modelViewMatrix * p;
        vF = abs(dot(normalize(normalMatrix * n), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vF;
      void main() { float a = uOpacity * vF * vF * vF; gl_FragColor = vec4(uColor, a); }`,
  });
  const glow = new InstancedMesh(stadiumLinkGeometry(8, 7, 2.4), glowMat, CAP + EXTRA);
  glow.instanceMatrix = mesh.instanceMatrix; glow.frustumCulled = false; glow.count = 0; glow.name = 'chainGlow'; glow.renderOrder = 2; glow.visible = false;
  const arr = mesh.instanceMatrix.array;
  const extra = { count: 0, m: new Float32Array(EXTRA * 16) };
  const C = {
    L: 0, NS: 0, P: null, T: null, N: null, linkLen: 0.59, scale: 0.59 / LINK_TORUS_LEN, pitch: 0, nLinks: 0,
    labels: {}, sway: null, bow: 0, bowV: 0, visible: 0, slideScale: 1, curve: null, keysWorld: [],
  };

  function build(rig, phone, LY) {
    // 1. keys -> world points
    const pts = [], qs = [], labels = {}, o = { x: 0, y: 0, z: 0 };
    const push = (q, x, y, k, label) => {
      const q0 = q;
      if (phone) [q, x, y, k] = phoneKey(q, x, y, k, LY && LY.hero);
      rig.place(q, x / 100, y / 100, k, rig.aspect, o);
      if (label) labels[label] = pts.length;
      pts.push(new Vector3(o.x, o.y, o.z)); qs.push(q0);
    };
    for (const r of CHAIN_KEYS) {
      if (r[0] === 'TL') { const [, q0, q1, n, x, y, k] = r; for (let i = 0; i < n; i++) push(q0 + ((q1 - q0) * i) / (n - 1), x, y, k); }
      else push(r[0], r[1], r[2], r[3], r[4]);
    }
    C.keysWorld = pts;
    const curve = new CatmullRomCurve3(pts, false, 'centripetal', 0.5); C.curve = curve;
    // 2. dense sampling in curve parameter, cumulative length
    const SUB = 160, M = (pts.length - 1) * SUB, dense = new Float32Array((M + 1) * 3), cum = new Float64Array(M + 1), v = new Vector3(), qd = new Float32Array(M + 1);
    for (let i = 0; i <= M; i++) { const sg = Math.min(pts.length - 2, Math.floor(i / SUB)), fr = i / SUB - sg; qd[i] = qs[sg] + (qs[sg + 1] - qs[sg]) * fr; curve.getPoint(i / M, v); dense[i * 3] = v.x; dense[i * 3 + 1] = v.y; dense[i * 3 + 2] = v.z; if (i) cum[i] = cum[i - 1] + Math.hypot(v.x - dense[i * 3 - 3], v.y - dense[i * 3 - 2], v.z - dense[i * 3 - 1]); }
    let L = cum[M]; C.L = L;
    C.labels = {}; for (const k in labels) C.labels[k] = cum[labels[k] * SUB];
    // 3. resample at uniform arc length
    let NS = Math.floor(L / DS) + 2, P = new Float32Array(NS * 3);
    let MS = new Float32Array(NS), U = new Float64Array(NS);
    let j = 0;
    for (let i = 0; i < NS; i++) {
      const s = Math.min(L, i * DS);
      while (j < M - 1 && cum[j + 1] < s) j++;
      const a = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
      for (let c = 0; c < 3; c++) P[i * 3 + c] = dense[j * 3 + c] + (dense[j * 3 + 3 + c] - dense[j * 3 + c]) * a;
      // fix2 (critic #3): link size multiplier along the path, a smooth function of the station q of the path point
      MS[i] = linkMult(qd[j] + (qd[j + 1] - qd[j]) * a, phone);
      if (i) U[i] = U[i - 1] + DS * 2 / (MS[i] + MS[i - 1]);
    }
    // round the sharp V bends (where the path climbs off screen and comes back): a Gaussian over ~1 link, then
    // resample at uniform arc length again, so links never pile into a knot at a corner
    ({ NS, P, MS, U, L } = roundCorners(P, MS, NS, phone ? 0.7 : 0.95, C, L));
    C.MS = MS; C.U = U;
    const T = new Float32Array(NS * 3), N = new Float32Array(NS * 3);
    for (let i = 0; i < NS; i++) {
      const a = Math.max(0, i - 1), b = Math.min(NS - 1, i + 1);
      let tx = P[b * 3] - P[a * 3], ty = P[b * 3 + 1] - P[a * 3 + 1], tz = P[b * 3 + 2] - P[a * 3 + 2]; const l = Math.hypot(tx, ty, tz) || 1;
      T[i * 3] = tx / l; T[i * 3 + 1] = ty / l; T[i * 3 + 2] = tz / l;
    }
    // 4. roll: face the camera (+Z) where that is well defined, parallel transport elsewhere, plus a gentle twist
    let nx = 0, ny = 0, nz = 1;
    for (let i = 0; i < NS; i++) {
      const tx = T[i * 3], ty = T[i * 3 + 1], tz = T[i * 3 + 2];
      // transport the previous normal onto the plane normal to T
      let d = nx * tx + ny * ty + nz * tz; let px = nx - d * tx, py = ny - d * ty, pz = nz - d * tz; let l = Math.hypot(px, py, pz);
      if (l < 1e-6) { px = -ty; py = tx; pz = 0; l = Math.hypot(px, py, pz) || 1; }
      px /= l; py /= l; pz /= l;
      // camera-facing normal
      let cx = -tz * tx, cy = -tz * ty, cz = 1 - tz * tz; const cl = Math.hypot(cx, cy, cz);
      const w = sstep(0.2, 0.5, cl);
      if (cl > 1e-6) { cx /= cl; cy /= cl; cz /= cl; if (cx * px + cy * py + cz * pz < 0) { cx = -cx; cy = -cy; cz = -cz; } }
      let rx = px + (cx - px) * w, ry = py + (cy - py) * w, rz = pz + (cz - pz) * w; l = Math.hypot(rx, ry, rz) || 1;
      nx = rx / l; ny = ry / l; nz = rz / l;
      // twist (organic, +-14 deg) about T
      const s = i * DS, ang = 0.25 * Math.sin(s * 0.33), ca = Math.cos(ang), sa = Math.sin(ang);
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      N[i * 3] = nx * ca + bx * sa; N[i * 3 + 1] = ny * ca + by * sa; N[i * 3 + 2] = nz * ca + bz * sa;
    }
    C.NS = NS; C.P = P; C.T = T; C.N = N;
    // LINK_LEN: plan 0.59 / 0.45; tuned up 12 % so the hero links match the reference's 5.5 to 6 vw
    C.linkLen = phone ? 0.5 : 0.66; C.scale = C.linkLen / LINK_TORUS_LEN; C.pitch = PITCH * C.scale;
    C.slideScale = C.linkLen / 0.59;
    C.nLinks = Math.ceil(U[NS - 1] / C.pitch) + 2;
    C.sway = new Float32Array(C.nLinks * 2);
  }

  // intro: fix r2 (the coin's own short intro, no keycap sphere): the hero strands slide in with the text and the
  // rising coin. Strand B (across the wordmark) from 1.0 to 1.6 s, as MERIDIAN rises; strand A (behind the coin) from
  // both ends, the right one from 1.05 s and the top-left one from 1.35 s, meeting behind the coin at 2.2 s; the far run
  // from 1.05 s; everything slides in along the path and eases out by 2.8 s. Strand A passes 1.6 units BEHIND the coin
  // (k 0.76 vs 0.6), so no link ever touches it (the keep-out ball in frame() stays as a guard).
  function revealed(s, t) {
    if (t >= 4.2) return true;
    const Lb = C.labels;
    if (s > Lb.BJ + 0.01) return t >= 1.05;
    if (t < 1.0) return false;
    if (s < Lb.A1) {
      const f1 = lerp(Lb.A0, Lb.Amid, easeOutCubic(seg(1.35, 2.2, t))), f2 = lerp(Lb.A1, Lb.Amid, seg(1.05, 2.2, t));
      return (t >= 1.35 && s <= f1) || (t >= 1.05 && s >= f2);
    }
    if (s < Lb.B0) return true;
    return s <= lerp(Lb.B0, Lb.BJ, easeOutCubic(seg(1.0, 1.6, t)));
  }
  const introSlide = (t) => (t >= 4.2 ? 0 : -3.5 * C.slideScale * (1 - easeOutCubic(clamp((t - 1.0) / 1.8))));

  // f = { p, pv, introT, time, dt, freeze, camArc, frustumPlanes (Float32Array 24), cam {x,y,z}, fpx, w, h,
  //       pointer {x, y, active}, vw, travel {x,y,z} }
  function frame(f) {
    const { P, T, N, NS, pitch, scale } = C;
    if (!P) { mesh.count = 0; return; }
    const sEnd = PULL * f.camArc + introSlide(f.introT);
    const pl = f.frustumPlanes, half = NS - 2, U = C.U, MS = C.MS, Utot = U[NS - 1];
    // the pull in link units: links sit at u_i = uEnd + i * pitch, where u = integral of ds / mult(s) (so a link
    // keeps touching its neighbours while it grows or shrinks through a section)
    const uEnd = sEnd <= 0 ? sEnd / MS[0] : sEnd >= C.L ? Utot + (sEnd - C.L) / MS[NS - 1] : uAt(sEnd);
    // speed bowing (spring toward a target from |pv|)
    const bowT = Math.sign(f.pv) * sstep(0.15, 0.45, Math.abs(f.pv)) * 0.3 * C.linkLen;
    if (f.freeze) { C.bow = bowT; C.bowV = 0; } else { C.bowV += (-(C.bow - bowT) * (1 / (0.35 * 0.35)) - C.bowV * (2 / 0.35)) * f.dt; C.bow += C.bowV * f.dt; }
    const sway = C.sway, tm = f.time;
    let cnt = 0, ju = 0;
    for (let i = 0; i < C.nLinks; i++) {
      const u = uEnd + i * pitch;
      if (u < 0) continue;
      if (u >= Utot) break;
      while (ju < NS - 2 && U[ju + 1] < u) ju++;
      const fu = (u - U[ju]) / Math.max(1e-9, U[ju + 1] - U[ju]), s = (ju + fu) * DS;
      if (s >= C.L - DS) continue;
      const fi = s / DS, j = Math.min(half, fi | 0), a = fi - j, j3 = j * 3;
      const ms = MS[j] + (MS[j + 1] - MS[j]) * a, lsc = scale * ms, rad = C.linkLen * 1.6 * ms;
      let px = P[j3] + (P[j3 + 3] - P[j3]) * a, py = P[j3 + 1] + (P[j3 + 4] - P[j3 + 1]) * a, pz = P[j3 + 2] + (P[j3 + 5] - P[j3 + 2]) * a;
      // frustum (expanded by one link)
      let out = false;
      for (let k = 0; k < 24; k += 4) if (pl[k] * px + pl[k + 1] * py + pl[k + 2] * pz + pl[k + 3] < -rad) { out = true; break; }
      if (out) { if (!f.freeze) { sway[i * 2] *= 0.9; sway[i * 2 + 1] = 0; } continue; }
      if (f.introT < 4.2 && !revealed(s, f.introT)) continue;
      // hero pass: keep-out ball (the logo coin while it comes forward in the intro): a link that would touch it waits
      if (f.avoid) { const ax = px - f.avoid.x, ay = py - f.avoid.y, az = pz - f.avoid.z, rr = f.avoid.r + 0.5 * C.linkLen * ms + 0.02; if (ax * ax + ay * ay + az * az < rr * rr) continue; }
      let tx = T[j3] + (T[j3 + 3] - T[j3]) * a, ty = T[j3 + 1] + (T[j3 + 4] - T[j3 + 1]) * a, tz = T[j3 + 2] + (T[j3 + 5] - T[j3 + 2]) * a;
      let l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
      let nx = N[j3] + (N[j3 + 3] - N[j3]) * a, ny = N[j3 + 1] + (N[j3 + 4] - N[j3 + 1]) * a, nz = N[j3 + 2] + (N[j3 + 5] - N[j3 + 2]) * a;
      const d = nx * tx + ny * ty + nz * tz; nx -= d * tx; ny -= d * ty; nz -= d * tz; l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      // screen-space normal of the chain (in the world, parallel to the screen)
      let wx = -ty, wy = tx; l = Math.hypot(wx, wy) || 1; wx /= l; wy /= l;
      const dz = f.cam.z - pz;
      let off = 0;
      if (dz > 0.05) {
        const sx = f.w / 2 + ((px - f.cam.x) / dz) * f.fpx, sy = f.h / 2 - ((py - f.cam.y) / dz) * f.fpx;
        // hero pass: no pointer sway any more (after the hero nothing reacts to the mouse); the spring only settles
        const tgt = 0;
        if (f.freeze) { sway[i * 2] = tgt; sway[i * 2 + 1] = 0; }
        else { let x = sway[i * 2], vv = sway[i * 2 + 1]; vv += (-(x - tgt) * 140 - vv * 11) * f.dt; x += vv * f.dt; sway[i * 2] = x; sway[i * 2 + 1] = vv; }
        off = sway[i * 2];
        // tiny time sway (+-6 px at 2 s period, zero at time 0)
        off += (6 * dz / f.fpx) * (Math.sin(TAU * tm / 2 + s * 0.9) - Math.sin(s * 0.9));
        // bow backwards along the travel across the screen
        if (C.bow !== 0) { const xf = clamp(sx / f.w); const b = -C.bow * ms * Math.sin(Math.PI * xf); px += f.travel.x * b; py += f.travel.y * b; pz += f.travel.z * b; }
      }
      px += wx * off; py += wy * off;
      // basis: Y = T (long axis), Z = N (face), X = T x N; odd links turned 90 deg about T
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      const o = cnt * 16;
      if (i & 1) {
        arr[o] = -nx * lsc; arr[o + 1] = -ny * lsc; arr[o + 2] = -nz * lsc;
        arr[o + 8] = bx * lsc; arr[o + 9] = by * lsc; arr[o + 10] = bz * lsc;
      } else {
        arr[o] = bx * lsc; arr[o + 1] = by * lsc; arr[o + 2] = bz * lsc;
        arr[o + 8] = nx * lsc; arr[o + 9] = ny * lsc; arr[o + 10] = nz * lsc;
      }
      arr[o + 3] = 0; arr[o + 4] = tx * lsc; arr[o + 5] = ty * lsc; arr[o + 6] = tz * lsc; arr[o + 7] = 0;
      arr[o + 11] = 0; arr[o + 12] = px; arr[o + 13] = py; arr[o + 14] = pz; arr[o + 15] = 1;
      if (++cnt >= CAP) break;
    }
    C.visible = cnt;
    for (let e = 0; e < extra.count; e++) { arr.set(extra.m.subarray(e * 16, e * 16 + 16), cnt * 16); cnt++; }
    mesh.count = cnt; glow.count = C.visible;   // the halo for the main chain's links (not the hanging extras)
    mesh.instanceMatrix.needsUpdate = true;
  }

  function uAt(s) { const fi = s / DS, j = Math.min(C.NS - 2, fi | 0), a = fi - j; return C.U[j] + (C.U[j + 1] - C.U[j]) * a; }
  // point + tangent at arc length s (for props that hang under the chain)
  function sample(s, outP, outT) {
    const fi = clamp(s, 0, C.L - DS) / DS, j = Math.min(C.NS - 2, fi | 0), a = fi - j, j3 = j * 3;
    outP.set(C.P[j3] + (C.P[j3 + 3] - C.P[j3]) * a, C.P[j3 + 1] + (C.P[j3 + 4] - C.P[j3 + 1]) * a, C.P[j3 + 2] + (C.P[j3 + 5] - C.P[j3 + 2]) * a);
    if (outT) outT.set(C.T[j3], C.T[j3 + 1], C.T[j3 + 2]);
    return outP;
  }
  // glow strength 0..1 (world.js: from the cyan light)
  function setGlow(v) { glowMat.uniforms.uOpacity.value = 0.55 * v; glow.visible = v > 0.01; }
  return { mesh, glow, build, frame, extra, sample, setGlow, C, EXTRA };
}

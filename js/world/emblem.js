// chain/js/world/emblem.js: the 3D Meridian logo coin (hero pass, the user's choice; it replaces the spiky star).
// The nav logo made solid: a thick glossy coin whose front face is the white Meridian disc with the dark navy rising
// arrow (the exact nav path M3 16.5l5.5-5.5 4 4L21 6.5 + M15.5 6.5H21V12, stroke 2.6, round caps and joins) raised in
// low relief, a bevelled lavender-chrome rim with fine reeding on its edge and a soft violet glow, and on the back
// "Meridian Academy" (a crisp canvas print). Units of the coin radius R = 1; the face looks down +Z.
// Cheap: one revolved rim mesh, two face discs, one merged arrow mesh, one glow quad; no transmission.
// Every part stays inside a ball of radius BALL_R (any spin or tilt): the world uses it for its clearance checks.
import {
  Vector3, CylinderGeometry, SphereGeometry, RingGeometry, PlaneGeometry, Mesh, Group, Matrix4, BufferGeometry,
  Float32BufferAttribute, CanvasTexture, SRGBColorSpace, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  Color, AdditiveBlending,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// logo grid (svg 28 box, disc r14 at 14,14, arrow drawn in a +2,+2 group) -> coin face, y up, R = 1
const LOGO = (x, y) => [(x + 2 - 14) / 14, (14 - (y + 2)) / 14];
export const STROKE = [[3, 16.5], [8.5, 11], [12.5, 15], [21, 6.5]].map((p) => LOGO(p[0], p[1]));
export const HEAD = [[15.5, 6.5], [21, 6.5], [21, 12]].map((p) => LOGO(p[0], p[1]));
export const BALL_R = 1.01;           // clearance ball (units of R): the rim's outer edge is the farthest point
export const SPAN_PER_R = 2;          // on-screen span (the coin's diameter) per R
// profile: domed white face inside a raised rim; total thickness 0.25 R (a thick coin)
export const FACE_R = 0.85, FACE_Z = 0.08, DOME = 0.022;
const ARROW_K = 0.94;                 // the arrow is the logo's arrow, scaled 0.94 so it stays inside the raised rim
const RT = (1.3 / 14) * ARROW_K;      // tube radius: half the logo's 2.6 stroke
const faceZ = (r) => FACE_Z + DOME * Math.max(0, 1 - (r / FACE_R) ** 2);
// palette (Meridian): white disc, navy arrow, lavender-silver rim, violet glow
export const COIN_COLORS = { face: '#f6f5ff', arrow: '#141b3a', rim: '#d9d3ff', glow: '#8b5cf6', violet: '#7c3aed', navy: '#0f172a', lavender: '#a78bfa' };

// ---------- geometry ----------
let cache = {};
export function coinGeometries(tier) {
  if (cache[tier]) return cache[tier];
  const hi = tier === 'high';
  cache[tier] = { rim: rimGeometry(hi ? 360 : 128, hi ? 90 : 0), front: faceGeometry(hi ? 96 : 64, 1), back: faceGeometry(hi ? 96 : 64, -1), arrow: arrowGeometry(hi) };
  return cache[tier];
}

// the rim: the cross-section from the front face's edge, up the inner wall, over the rim top and the outer bevel,
// down the edge band and back the same way on the rear, revolved about Z. The edge band carries fine reeding
// (radius x (1 + a f(theta)), normals bent analytically).
function rimGeometry(nT, reeds) {
  const half = [[0.850, 0.080], [0.852, 0.092], [0.857, 0.104], [0.864, 0.114], [0.874, 0.121], [0.886, 0.125], [0.900, 0.1265], [0.915, 0.1265], [0.930, 0.125]];
  for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; half.push([0.93 + 0.07 * Math.sin(a), 0.066 + 0.059 * Math.cos(a)]); }
  half.push([1, 0.044], [1, 0.022], [1, 0]);
  const prof = half.concat(half.slice(0, -1).reverse().map(([r, z]) => [r, -z]));
  const nP = prof.length, A = reeds ? 0.0055 : 0;
  // in-plane outward normals: the section is traversed clockwise in (r, z), so n = (-t_z, t_r)
  const nr = [], nz = [], w = [];
  for (let i = 0; i < nP; i++) {
    const a = prof[Math.max(0, i - 1)], b = prof[Math.min(nP - 1, i + 1)], tr = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tr, tz) || 1;
    nr.push(-tz / l); nz.push(tr / l);
    const [r, z] = prof[i]; w.push(r > 0.9999 ? Math.max(0, Math.min(1, (0.064 - Math.abs(z)) / 0.02)) : 0);
  }
  const pos = [], nor = [], idx = [];
  for (let j = 0; j <= nT; j++) {
    const th = (j / nT) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    const f = 0.5 + 0.5 * Math.cos(reeds * th), fp = -0.5 * reeds * Math.sin(reeds * th);
    for (let i = 0; i < nP; i++) {
      const [r, z] = prof[i], m = 1 + A * w[i] * f, re = r * m;
      pos.push(re * c, re * s, z);
      // normal: n_r r-hat + n_z z-hat - n_r (r'(theta) / r) theta-hat
      const k = (A * w[i] * fp) / m;
      let x = nr[i] * c + nr[i] * k * s, y = nr[i] * s - nr[i] * k * c, zz = nz[i];
      const l = Math.hypot(x, y, zz) || 1; nor.push(x / l, y / l, zz / l);
    }
  }
  for (let j = 0; j < nT; j++) for (let i = 0; i < nP - 1; i++) {
    const a = j * nP + i, b = (j + 1) * nP + i;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}

// a face disc (domed), s = 1 front (+Z), -1 back; uv = the square texture over the disc, readable after a turn about Y
function faceGeometry(seg, s) {
  const g = new RingGeometry(1e-4, FACE_R, seg, 10);
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), r = Math.hypot(x, y);
    pos.setZ(i, faceZ(r));
    const d = (2 * DOME * r) / (FACE_R * FACE_R), l = Math.hypot(d, 1);   // -dz/dr
    nor.setXYZ(i, (x / (r || 1)) * d / l, (y / (r || 1)) * d / l, 1 / l);
  }
  if (s < 0) g.rotateY(Math.PI);
  g.computeBoundingSphere();
  return g;
}

// the arrow: round tubes (stroke 2.6, round caps and joins) on the front face in low relief, following the dome
function arrowGeometry(hi) {
  const parts = [], m = new Matrix4(), A = new Vector3(), X = new Vector3(), Y = new Vector3(), Z = new Vector3();
  const zAt = (x, y) => faceZ(Math.hypot(x, y)) - RT * 0.3;
  const P = (q) => [q[0] * ARROW_K, q[1] * ARROW_K];
  const joint = (x, y) => { const g = new SphereGeometry(RT, hi ? 20 : 12, hi ? 12 : 8); g.translate(x, y, zAt(x, y)); parts.push(g); };
  const cyl = (a, b) => {
    const len = a.distanceTo(b), g = new CylinderGeometry(RT, RT, len, hi ? 20 : 12, 1, true);
    Y.subVectors(b, a).normalize(); X.set(1, 0, 0); if (Math.abs(Y.x) > 0.9) X.set(0, 0, 1); Z.crossVectors(X, Y).normalize(); X.crossVectors(Y, Z).normalize();
    m.makeBasis(X, Y, Z); m.setPosition(A.addVectors(a, b).multiplyScalar(0.5)); g.applyMatrix4(m); parts.push(g);
  };
  const stroke = (a, b) => {
    a = P(a); b = P(b);
    const n = 5, p = [];
    for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; p.push(new Vector3(x, y, zAt(x, y))); }
    for (let i = 0; i < n; i++) cyl(p[i], p[i + 1]);
    for (let i = 1; i < n; i++) joint(p[i].x, p[i].y);
  };
  for (let i = 0; i < STROKE.length - 1; i++) stroke(STROKE[i], STROKE[i + 1]);
  stroke(HEAD[0], HEAD[1]); stroke(HEAD[1], HEAD[2]);
  for (const q of STROKE.concat(HEAD)) { const [x, y] = P(q); joint(x, y); }
  const g = mergeGeometries(parts.map((x) => { x.deleteAttribute('uv'); return x; }));
  g.computeBoundingSphere();
  return g;
}

// ---------- textures ----------
function drawArrow(c, cx, cy, size, color, width) {
  // the logo arrow in a size x size box centred on (cx, cy) (24-unit grid like the svg's inner group)
  const k = size / 24, ox = cx - 12 * k, oy = cy - 12 * k;
  c.save(); c.strokeStyle = color; c.lineWidth = width * k; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(ox + 3 * k, oy + 16.5 * k); c.lineTo(ox + 8.5 * k, oy + 11 * k); c.lineTo(ox + 12.5 * k, oy + 15 * k); c.lineTo(ox + 21 * k, oy + 6.5 * k); c.stroke();
  c.beginPath(); c.moveTo(ox + 15.5 * k, oy + 6.5 * k); c.lineTo(ox + 21 * k, oy + 6.5 * k); c.lineTo(ox + 21 * k, oy + 12 * k); c.stroke();
  c.restore();
}
function backTexture(hi) {
  const N = hi ? 1024 : 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d'), u = N / 1024;
  c.fillStyle = COIN_COLORS.face; c.fillRect(0, 0, N, N);
  // a faint lavender ring just inside the rim
  c.strokeStyle = 'rgba(124, 58, 237, .22)'; c.lineWidth = 6 * u; c.beginPath(); c.arc(N / 2, N / 2, N * 0.455, 0, Math.PI * 2); c.stroke();
  // fix3 (critic #9): a bold two-line print that fills about 70 % of the face: MERIDIAN / ACADEMY, a small arrow above
  drawArrow(c, N / 2, 0.255 * N, 0.15 * N, COIN_COLORS.violet, 3);
  const fam = '"Inter", "SF Pro Display", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  let fs = 230 * u; c.font = `900 ${fs}px ${fam}`; while (c.measureText('MERIDIAN').width > 0.8 * N) { fs -= 4 * u; c.font = `900 ${fs}px ${fam}`; }
  c.fillStyle = COIN_COLORS.navy; c.fillText('MERIDIAN', N / 2, 0.555 * N);
  let fa = fs; c.font = `800 ${fa}px ${fam}`; while (c.measureText('ACADEMY').width > 0.66 * N) { fa -= 4 * u; c.font = `800 ${fa}px ${fam}`; }
  c.fillStyle = COIN_COLORS.violet; c.fillText('ACADEMY', N / 2, 0.555 * N + fa * 1.08);
  const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function glowTexture() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d'), g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  // plane half-size = 1.9 R: the coin edge sits at 0.53 of the radius
  // fix3 (critic #1): a soft halo just round the rim (it used to reach 1.9 R and filled the ring's hole with violet)
  g.addColorStop(0.0, 'rgba(255,255,255,0)'); g.addColorStop(0.44, 'rgba(255,255,255,0)');
  g.addColorStop(0.51, 'rgba(255,255,255,0.75)'); g.addColorStop(0.56, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.64, 'rgba(255,255,255,0.12)'); g.addColorStop(0.74, 'rgba(255,255,255,0.02)'); g.addColorStop(0.8, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, N, N);
  return new CanvasTexture(cv);
}

// ---------- materials ----------
export function coinMaterials(tier) {
  const hi = tier === 'high';
  const P = (o) => (hi ? new MeshPhysicalMaterial(o) : new MeshStandardMaterial(strip(o)));
  // transparent only so the intro can fade the coin in (opacity 1 at rest)
  // a little self-light keeps the face white at any angle; on the back it goes through the print (emissiveMap), so the
  // navy and violet type stays crisp
  // fix3 (critic #2): a glossy pearl-white face (it read flat matte grey): smoother base, mirror clearcoat, less self-light,
  // so the studio strips slide across it as it sways
  // fix r2: pearl-white, not grey: the navy studio lights a white diffuse face only dimly, so a lavender-white
  // self-light carries the base and the mirror clearcoat adds the sweeping highlights on top
  const face = P({ color: new Color('#fbfaff'), roughness: 0.14, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.015, emissive: new Color('#ece7ff'), emissiveIntensity: 0.34, envMapIntensity: 1.2, transparent: true });
  const bt = backTexture(hi);
  const back = P({ color: new Color('#ffffff'), map: bt, emissiveMap: bt, roughness: 0.26, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, emissive: new Color('#ffffff'), emissiveIntensity: 0.3, envMapIntensity: 0.9, transparent: true });
  const arrow = P({ color: new Color(COIN_COLORS.arrow), roughness: 0.18, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2, transparent: true });
  const rim = P({ color: new Color(COIN_COLORS.rim), roughness: 0.15, metalness: 1, clearcoat: 0.6, clearcoatRoughness: 0.06, emissive: new Color(COIN_COLORS.violet), emissiveIntensity: 0.16, envMapIntensity: 1.5, transparent: true });
  const glow = new MeshBasicMaterial({ map: glowTexture(), color: new Color(COIN_COLORS.glow), transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const all = [face, back, arrow, rim];
  return { face, back, arrow, rim, glow, all };
}
function strip(o) { const r = { ...o }; delete r.clearcoat; delete r.clearcoatRoughness; return r; }

// returns { group (the coin, R = 1: scale it), glow (a camera-facing quad, NOT in the group: place it yourself),
//           setOpacity(o), mats, parts }
export function buildCoin({ tier, mats = coinMaterials(tier) }) {
  const G = coinGeometries(tier), group = new Group();
  const rim = new Mesh(G.rim, mats.rim), front = new Mesh(G.front, mats.face), back = new Mesh(G.back, mats.back), arrow = new Mesh(G.arrow, mats.arrow);
  rim.name = 'coinRim'; front.name = 'coinFace'; back.name = 'coinBack'; arrow.name = 'coinArrow';
  group.add(rim, front, back, arrow);
  const glow = new Mesh(new PlaneGeometry(3.8, 3.8), mats.glow); glow.name = 'coinGlow';
  glow.renderOrder = -1;
  let glowBase = mats.glow.opacity;
  return {
    group, glow, mats, parts: { rim, front, back, arrow },
    setOpacity(o) { for (const m of mats.all) m.opacity = o; mats.glow.opacity = glowBase * o; },
    setGlow(v) { glowBase = v; },
  };
}

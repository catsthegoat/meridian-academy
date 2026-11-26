// chain/js/world/badge.js: the hanging student ID badge of the final CTA (plan §6.7).
// SD-card outline (chamfered top-right corner, notch on the right edge, rounded slot at the top), glossy navy body,
// a lavender side tab, a canvas front in Meridian's colours (a violet gradient panel with the white Meridian logo: the
// white disc, arrow knocked out; "Meridian" in white; "Academy Student" in lavender), hanging from a short chain + ring;
// damped pendulum.
import {
  Shape, Path, ExtrudeGeometry, BufferGeometry, BufferAttribute, Mesh, Group, BoxGeometry, TorusGeometry, CanvasTexture,
  SRGBColorSpace, MeshPhysicalMaterial, MeshStandardMaterial, Color, Vector3, InstancedMesh,
} from 'three';
import { drawDisc } from './icons.js';
import { LINK_TORUS_LEN, PITCH, linkMatrix, stadiumLinkGeometry } from './chain.js';
import { DEG, TAU, clamp, sstep } from './util.js';

const BW = 1, BH = 1.37;
function badgeGeometry() {
  const w = BW / 2, h = BH / 2, r = 0.06, ch = 0.16, s = new Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, -0.06); s.lineTo(w - 0.03, -0.035); s.lineTo(w - 0.03, 0.035); s.lineTo(w, 0.06);
  s.lineTo(w, h - ch); s.lineTo(w - ch, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
  // slot 0.21 x 0.045, 0.07 below the top edge (rounded ends)
  const sw = 0.105, sh = 0.0225, sy = h - 0.07 - sh, slot = new Path();
  slot.moveTo(-sw + sh, sy - sh); slot.absarc(sw - sh, sy, sh, -Math.PI / 2, Math.PI / 2, false); slot.lineTo(-sw + sh, sy + sh); slot.absarc(-sw + sh, sy, sh, Math.PI / 2, Math.PI * 1.5, false);
  s.holes.push(slot);
  const ex = new ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 10 });
  ex.translate(0, 0, -0.03);
  const pos = ex.attributes.position, nor = ex.attributes.normal, n = pos.count;
  let zMax = -1e9; for (let i = 0; i < n; i++) zMax = Math.max(zMax, pos.getZ(i));
  const front = [], rest = [];
  for (let t = 0; t < n; t += 3) { let f = true; for (let k = 0; k < 3; k++) if (pos.getZ(t + k) < zMax - 1e-5 || nor.getZ(t + k) < 0.99) f = false; (f ? front : rest).push(t); }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
  for (const list of [front, rest]) for (const t of list) for (let k = 0; k < 3; k++) {
    const i = t + k; P.set([pos.getX(i), pos.getY(i), pos.getZ(i)], o * 3); N.set([nor.getX(i), nor.getY(i), nor.getZ(i)], o * 3);
    U[o * 2] = (pos.getX(i) + w) / BW; U[o * 2 + 1] = (pos.getY(i) + h) / BH; o++;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3)); g.setAttribute('uv', new BufferAttribute(U, 2));
  g.addGroup(0, front.length * 3, 0); g.addGroup(front.length * 3, rest.length * 3, 1); g.computeBoundingSphere(); ex.dispose();
  g.userData.slotY = sy; g.userData.zFront = zMax;
  return g;
}
function frontCanvases() {
  const W = 1024, H = Math.round(W * BH / BW), cv = document.createElement('canvas'), em = document.createElement('canvas');
  cv.width = em.width = W; cv.height = em.height = H;
  const c = cv.getContext('2d'), e = em.getContext('2d');
  c.fillStyle = '#0E1428'; c.fillRect(0, 0, W, H); e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  // a big violet panel (Meridian's violet, lighter top-left) from just under the slot to about 62 % of the height
  const inset = 0.1 * W, py0 = 0.15 * H, py1 = 0.62 * H, pw = W - 2 * inset;
  const pg = c.createLinearGradient(inset, py0, inset + pw, py1); pg.addColorStop(0, '#8B5CF6'); pg.addColorStop(0.55, '#7C3AED'); pg.addColorStop(1, '#4C1D95');
  c.fillStyle = pg; c.fillRect(inset, py0, pw, py1 - py0);
  // the white Meridian logo: the white disc, arrow knocked out (the violet shows through)
  const R = (0.62 * pw) / 2, cx = W / 2, cy = (py0 + py1) / 2;
  const al = document.createElement('canvas'); al.width = al.height = 1024; const a = al.getContext('2d'); drawDisc(a, 512, 512, 500, true);
  c.drawImage(al, cx - R, cy - R, 2 * R, 2 * R);
  // self-light: the panel glows a little (violet), the logo more (it reads white in every light)
  e.fillStyle = '#2A1366'; e.fillRect(inset, py0, pw, py1 - py0);
  const ae = document.createElement('canvas'); ae.width = ae.height = 1024; const b = ae.getContext('2d'); drawDisc(b, 512, 512, 500, true);
  b.globalCompositeOperation = 'source-in'; b.fillStyle = '#8a8a8a'; b.fillRect(0, 0, 1024, 1024);
  e.drawImage(ae, cx - R, cy - R, 2 * R, 2 * R);
  // rules and type
  const rule = (y) => { c.fillStyle = 'rgba(167,139,250,.35)'; c.fillRect(inset, y, pw, 3); };
  rule(0.65 * H); rule(0.84 * H); rule(0.935 * H);
  const font = (wt, px) => `${wt} ${px}px -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Helvetica Neue", Arial, sans-serif`;
  for (const ctx of [c, e]) { ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; }
  let fs = 0.14 * W * 1.45; c.font = font(700, fs); while (c.measureText('Meridian').width > pw * 0.96) { fs -= 4; c.font = font(700, fs); }
  // fix3 (critic #13): the brand word in lavender with a soft glow (it read as plain light grey)
  c.save(); c.shadowColor = 'rgba(167, 139, 250, .85)'; c.shadowBlur = 0.035 * W; c.fillStyle = '#C4B5FD'; c.fillText('Meridian', W / 2, 0.79 * H); c.restore();
  c.fillStyle = '#D6CCFF'; c.fillText('Meridian', W / 2, 0.79 * H);
  e.font = c.font; e.save(); e.shadowColor = '#4C3A8A'; e.shadowBlur = 0.035 * W; e.fillStyle = '#6A58B8'; e.fillText('Meridian', W / 2, 0.79 * H); e.restore();
  c.font = font(600, 0.046 * W * 1.1); c.fillStyle = '#A78BFA'; c.fillText('Academy Student', W / 2, 0.895 * H);
  e.font = c.font; e.fillStyle = '#2E2350'; e.fillText('Academy Student', W / 2, 0.895 * H);
  const t1 = new CanvasTexture(cv), t2 = new CanvasTexture(em); t1.colorSpace = t2.colorSpace = SRGBColorSpace; t1.anisotropy = t2.anisotropy = 4;
  return { map: t1, emissive: t2 };
}

export function createBadge({ tier, mats }) {
  const hi = tier === 'high';
  const geo = badgeGeometry(), tex = frontCanvases();
  const frontMat = hi
    ? new MeshPhysicalMaterial({ map: tex.map, emissiveMap: tex.emissive, emissive: new Color('#ffffff'), emissiveIntensity: 1, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.12, envMapIntensity: 0.5 })
    : new MeshStandardMaterial({ map: tex.map, emissiveMap: tex.emissive, emissive: new Color('#ffffff'), emissiveIntensity: 1, roughness: 0.45, envMapIntensity: 0.5 });
  const body = new Mesh(geo, [frontMat, mats.badgeBody]); body.name = 'badge';
  const tab = new Mesh(new BoxGeometry(0.03, 0.07 * BH, 0.034), mats.badgeTab); tab.position.set(-BW / 2 - 0.01, BH / 2 - 0.31 * BH, -0.005);
  const ring = new Mesh(new TorusGeometry(0.5, 0.1, 10, 28), mats.charm);
  const swingG = new Group(), card = new Group(); card.add(body, tab); swingG.add(card, ring);
  const root = new Group(); root.add(swingG); root.name = 'badgeRoot';
  // the hanger: its own black-chrome links (world coordinates, added to the scene by world.js)
  const HANG_CAP = 72;   // hero pass: the hanger always runs past the top edge (28 ran out on portrait screens)
  // fix3 (critic #13): chunky hanger links (thicker wire, bigger), not a thin necklace
  const hang = new InstancedMesh(stadiumLinkGeometry(10, 10, 1.3), mats.hanger || mats.charm, HANG_CAP);
  hang.frustumCulled = false; hang.count = 0; hang.name = 'badgeHanger'; hang.instanceMatrix.setUsage(35048);
  const S = { th: 0, thV: 0, yaw: 0, seen: false, lastPv: 0, w: 1, c: new Vector3(), pivot: new Vector3(), Lh: 1, ls: 0.1 };

  function layout(L, rig, linkLen) {
    const b = L.badge; S.rig = rig;
    rig.place(b.ps, b.x / 100, b.y / 100, b.k, L.aRef, S.c);
    S.w = rig.size(b.w / 100, b.k, L.aRef);
    rig.place(b.ps, b.x / 100, -0.2, b.k, L.aRef, S.pivot);
    S.pivot.x = S.c.x + 0.012 * S.w;
    S.slotTop = S.c.y + (geo.userData.slotY) * S.w;
    S.Lh = S.pivot.y - S.slotTop;
    S.ls = (linkLen / LINK_TORUS_LEN) * 0.6;
    root.position.copy(S.pivot);
    card.scale.setScalar(S.w); card.position.set(S.c.x - S.pivot.x, -S.Lh - geo.userData.slotY * S.w, S.c.z - S.pivot.z);
    ring.scale.setScalar(S.ls * 1.7); ring.position.set(card.position.x, -S.Lh + S.ls * 0.25, 0.0); ring.rotation.set(0, Math.PI / 2, 0);
  }
  function kick(v) { S.thV += v; }
  // f = { p, pv, time, dt, freeze, ex, ey, hover }
  function update(f, chainExtra) {
    const vis = f.p > 0.86;
    root.visible = vis; hang.visible = vis; if (!vis) { S.seen = false; return; }
    const w2 = (TAU / 2.2) ** 2, dpv = f.pv - S.lastPv; S.lastPv = f.pv;
    if (f.freeze) { S.th = 0; S.thV = 0; }
    else {
      if (!S.seen && f.p > 0.93) { S.seen = true; kick(4 * DEG * 2.8); }
      S.thV += (-w2 * S.th - 1.0 * S.thV) * f.dt - dpv * 0.6;   // fix3: damping tau 2 s (+-4 deg settles to +-1 in about 2.5 s)
      S.th = clamp(S.th + S.thV * f.dt, -0.35, 0.35);
    }
    const yawT = f.ex * 10 * DEG + S.th * 1.5 + 6 * DEG;
    S.yaw = f.freeze ? yawT : S.yaw + (yawT - S.yaw) * (1 - Math.exp(-f.dt / 0.25));
    swingG.rotation.set(0, 0, S.th);
    card.rotation.set(-f.ey * 4 * DEG, S.yaw, 0);
    root.updateMatrixWorld(true);
    // hanger links from the ring up past the pivot and on until two links past the top edge of the screen at the
    // badge's depth, at every scroll position (hero pass: no free top end ever shows)
    const ls = S.ls, pitch = PITCH * ls, m = hang.instanceMatrix.array;
    const cam = S.rig.cam(f.p, S.camT || (S.camT = { x: 0, y: 0, z: 0 })), depth = Math.max(0.1, cam.z - S.pivot.z);
    const yTop = cam.y + 0.5 * S.rig.Hd * depth / 10, above = Math.max(0, yTop + 2 * pitch - S.pivot.y);
    const n = Math.min(HANG_CAP, Math.ceil((S.Lh + above / Math.max(0.5, Math.cos(S.th))) / pitch) + 1);   // tilted by the swing: longer
    const dx = -Math.sin(S.th), dy = Math.cos(S.th);     // up along the hanger
    for (let i = 0; i < n; i++) {
      const d = S.Lh - pitch * (i + 0.9), px = S.pivot.x + card.position.x * Math.cos(S.th) - dx * d, py = S.pivot.y - dy * d, pz = S.pivot.z;
      linkMatrix(m, i * 16, i & 1, dx, dy, ls, px, py, pz);
    }
    hang.count = n; hang.instanceMatrix.needsUpdate = true;
  }
  return { root, body, hang, layout, update, kick, S };
}
export { sstep };

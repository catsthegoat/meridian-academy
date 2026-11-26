// chain/js/world/props.js: the one prop left in the gallery (plan §6.7), CHARM1: a hanging chain + jump ring + a
// small Meridian logo coin (the hero's coin, emblem.js; no spiky star anywhere any more), a pendulum.
// Hero pass (calm): the keycap bull, the keycap blocks, the lone keycap and the maroon glow are gone. The charm's
// chain never shows a free top end: its links are laid from the coin upward until they pass the top edge of the
// screen at the charm's depth, at every scroll position and aspect (the top links come and go off-screen).
import { Group, Vector3, TorusGeometry, Mesh } from 'three';
import { buildCoin, SPAN_PER_R } from './emblem.js';
import { LINK_TORUS_LEN, PITCH, linkMatrix } from './chain.js';
import { DEG, TAU, clamp, sstep } from './util.js';
import { D } from './rig.js';

const ROPE = 4.0;   // the pendulum's (virtual) rope length in world units: the pivot sits far above the screen
export function createProps({ tier, mats }) {
  const root = new Group(); root.name = 'props';
  const charm = buildCoin({ tier });   // its own (opaque) coin materials; no glow quad
  const ring = new Mesh(new TorusGeometry(0.5, 0.11, 10, 28), mats.charm);
  const charmG = new Group(); charmG.add(charm.group, ring); root.add(charmG);
  const S = { charm: {}, swing: 0, swingV: 0, lastPv: 0, rig: null, linkScale: 0.1, cam: { x: 0, y: 0, z: 0 } };
  const place = (o, row, L, rig) => { o.c = rig.place(row.ps, row.x / 100, row.y / 100, row.k, L.aRef, new Vector3()); o.w = rig.size(row.w / 100, row.k, L.aRef); o.row = row; };

  function layout(L, rig, linkLen) {
    S.rig = rig;
    place(S.charm, L.props.CHARM1, L, rig);
    S.charm.R = S.charm.w / SPAN_PER_R;
    S.linkScale = (linkLen / LINK_TORUS_LEN) * 0.8;
  }

  // writes the charm's hanging links into chainExtra; f = { p, pv, time, dt, freeze }
  function update(f, chainExtra) {
    const vis = f.p > 0.4 && f.p < 0.6;
    root.visible = vis; if (!vis) return 0;
    const t = f.time;
    // --- pendulum: +-4 deg idle (2.4 s), kicked by fast scrolling ---
    const w0 = TAU / 2.4, dpv = f.pv - S.lastPv; S.lastPv = f.pv;
    if (f.freeze) { S.swing = 0; S.swingV = 0; }
    else { S.swingV += (-w0 * w0 * S.swing - 1.2 * S.swingV) * f.dt - dpv * 1.2; S.swing += S.swingV * f.dt; S.swing = clamp(S.swing, -0.3, 0.3); }
    const th = 4 * DEG * Math.sin(w0 * t) * (f.freeze ? 0 : 1) + S.swing * 0.5;
    const dx = Math.sin(th), dy = -Math.cos(th);   // down the rope
    // the coin hangs from the top of its rim, the jump ring above it, the links above the ring
    const R = S.charm.R, ls = S.linkScale, pitch = PITCH * ls, c = S.charm.c, HANG = 1.04;
    const pivotX = c.x, pivotY = c.y + R * HANG + ls * 0.3 + ROPE, z = c.z;
    const coinX = pivotX + dx * ROPE, coinY = pivotY + dy * ROPE;     // = the coin's hang point (top spike tip)
    // top of the screen at the charm's depth (camera from the rig; the pointer has no parallax after the hero)
    const cam = S.rig.cam(f.p, S.cam), depth = Math.max(0.1, cam.z - z), yTop = cam.y + 0.5 * S.rig.Hd * depth / D;
    // links from the jump ring upward along the rope until two pitches past the top edge
    const ringX = coinX - dx * (ls * 0.3), ringY = coinY - dy * (ls * 0.3);
    const need = (yTop + 2 * pitch - ringY) / Math.max(0.2, -dy);
    const n = clamp(Math.ceil(need / pitch), 3, chainExtra.m.length / 16);
    const m = chainExtra.m;
    for (let i = 0; i < n; i++) {
      const d = pitch * (i + 0.75), px = ringX - dx * d, py = ringY - dy * d;
      linkMatrix(m, i * 16, i & 1, -dx, -dy, ls, px, py, z);
    }
    chainExtra.count = n;
    ring.position.set(ringX, ringY, z); ring.rotation.set(0, Math.PI / 2, th); ring.scale.setScalar(ls * 1.25);
    const cd = R * HANG;
    charm.group.position.set(coinX + dx * cd, coinY + dy * cd, z);
    charm.group.rotation.set(0.12 * Math.sin(TAU * t / 5.3), 0.5 * Math.sin(TAU * t / 6.1), th);
    charm.group.scale.setScalar(R);
    return n;
  }
  return { root, layout, update, S, charm, ring };
}
export { sstep };

// chain/js/world/interact.js: pointer handling for the world (plan §6.9). The page forwards pointer events; the world
// owns no DOM listeners.
// Hero pass ("the start stays interactive, nothing else"): the one thing you can grab is the 3D Meridian logo coin in
// the hero. A drag spins it about its vertical axis like a coin (dragging one coin radius turns it one radian), so it
// can flip over to show "Meridian Academy" on the back; let go and it keeps the fling, coasts with friction (tau 1 s)
// and settles on a face with a small damped wobble (world.js).
// No keycaps at all any more (fix r2: just the logo coin), no card hover or click, no badge kick: after the hero
// nothing reacts to the pointer.
// Touch: a sideways drag that starts on the coin spins it; vertical swipes belong to the browser (the page sets
// touch-action: pan-y and reports pointercancel), so the page always scrolls.
import { TAU } from './util.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// fix3 (critic #9): a real coin flick. The fling keeps its speed (up to VMAX) and world.js lets it coast with friction
// (tau 1 s), then settle on the next face with a small wobble
const VMAX = 40;         // rad/s: the fastest fling (about 6.4 turns per second)

export function createInteract(W) {
  const HV = { kind: '', id: '' };   // reused hover object (no per-frame allocation)
  const I = { down: null, drag: false, overEmblem: false, used: false };
  // the coin is live once it has come out of the ring, and only in the hero
  const heroActive = () => W.p() < 0.1 && W.introT() >= 1.6;   // fix r2: the coin has landed by 1.6 s (its own intro)
  function coinHit(x, y, touch) {
    const e = W.emblemScreen(); if (!e || e.r <= 0) return false;
    return Math.hypot(x - e.x, y - e.y) < e.r * (touch ? 1.15 : 1.0);
  }
  function startDrag(d, x) {
    I.drag = true; d.lx = x; d.t = now(); d.v = 0;
    const S = W.emblemSpin(); S.drag = true; S.spinV = 0; S.mode = 0;
    if (!I.used) { I.used = true; W.emit('emblem', 'grab'); }
  }
  return {
    I,
    // called each frame from world.frame with the current pointer (for the cursor)
    hover(ptr) {
      I.overEmblem = !!(ptr.inside && ptr.type !== 'touch' && heroActive() && coinHit(ptr.x, ptr.y, false));
    },
    out(o) {
      o.hover = null; o.cursor = 'default';
      if (I.drag) { HV.kind = 'emblem'; HV.id = 'coin'; o.hover = HV; o.cursor = 'grabbing'; return o; }
      if (I.overEmblem) { HV.kind = 'emblem'; HV.id = 'coin'; o.hover = HV; o.cursor = 'grab'; }
      return o;
    },
    pointerDown(ev) {
      const { x, y } = ev, touch = ev.type === 'touch';
      I.down = null; I.drag = false;
      if (!heroActive() || !coinHit(x, y, touch)) return false;
      I.down = { x0: x, y0: y, lx: x, t: now(), v: 0, id: ev.id, touch };
      if (!touch) startDrag(I.down, x);   // a mouse grab takes hold at once
      return true;
    },
    pointerMove(ev) {
      const d = I.down; if (!d || (d.id !== undefined && ev.id !== undefined && ev.id !== d.id)) return;
      if (!I.drag) {
        // touch: decide between a sideways spin and a vertical scroll (the browser keeps vertical pans)
        const dx = ev.x - d.x0, dy = ev.y - d.y0;
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) > 1.2 * Math.abs(dy)) startDrag(d, ev.x); else { I.down = null; return; }
      }
      const e = W.emblemScreen(), S = W.emblemSpin(), t = now(), dt = Math.max(1, t - d.t) / 1000;
      // rolling feel: dragging one coin radius turns it one radian
      const da = (ev.x - d.lx) / Math.max(40, e ? e.r : 120);
      S.spin += da;
      d.v = d.v * 0.35 + (da / dt) * 0.65;
      d.lx = ev.x; d.t = t;
    },
    pointerUp(ev, cancelled) {
      const d = I.down; I.down = null;
      if (!d || !I.drag) { I.drag = false; return; }
      I.drag = false;
      const S = W.emblemSpin(); S.drag = false;
      // fling: the last drag velocity (0 if the pointer rested before letting go), capped
      const v = now() - d.t > 120 ? 0 : Math.max(-VMAX, Math.min(VMAX, d.v));
      S.spinV = v; S.mode = 1;   // coast (world.js), then settle on a face
      void TAU;
      void cancelled;
    },
  };
}

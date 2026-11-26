/* chain/js/main.js  (page lane)
   Boot, mode and tier choice, Lenis + GSAP wiring, the one frame loop, and the test hooks.

   TEST HOOKS (build-plan 10)
   URL parameters
     ?nosmooth        Lenis off; p = scrollY / J with no lag; the blur velocity pv comes from the per-frame change (zero at rest)
     ?noload          no loader; the intro jumps to its end state (t = 4.2) as soon as the world is ready
     ?freeze          time-based idle motion frozen at time 0 (world.frame gets freeze: true): pixel-stable screenshots
     ?tier=high|low   force a quality tier (default: low on coarse-pointer screens under 820 px or deviceMemory <= 4)
     ?stub            use js/world-stub.js even when js/world/world.js exists
     ?static          force static mode
     ?ref             overlay of the nearest reference flat frame (spec/ref-frames.json + spec/flat/) at 40 %; 'r' toggles
     ?fps             perf overlay (fps, frame ms, DPR, tier, quality, draw calls, visible links)
     ?seed=N          world seed (default 7)
     ?aa=0|fxaa|msaa  perf tests: no antialiasing, FXAA or the canvas MSAA (default: world.js picks per tier)
     ?dpr=X           perf tests: canvas pixel ratio cap X (default: 1.5 laptops / 2 phones, see world.js)
   window.__chain
     ready                        Promise: page interactive (world ready or static mode active, first journey frame applied)
     mode                         'journey' | 'static'
     stations                     { S0: 0, S1: 0.146, S2: 0.246, S3: 0.391, S4: 0.486, S5: 0.611, S6: 0.730, S7: 0.868, S8: 1 }
     seekLoader(t) -> Promise     pause the loader + intro clock at t s (0..4.2); resolves after 2 frames
     playIntro()                  resume the intro from its current time
     scrollToProgress(p, { smooth = false }) -> Promise   y = p * J; immediate unless smooth; resolves after 2 frames
     scrollTo(y) -> Promise       immediate; resolves after 2 frames
     freeze(on)                   same as ?freeze
     setPointer(x, y) -> Promise  synthetic pointer in stage CSS px (hover tests); resolves after 2 frames
     state() -> { p, pv, scrollY, J, introT, introDone, mode, tier, quality, worldImpl, theme, pill, active, counter,
                  dpr, fps, planes: { id: { x, y, s, visible } }, anchors: { id: {...} }, world: world.stats() }
     drive({ p, pv, time, dt, introT }) -> Promise   video capture: render exactly ONE frame with these inputs (scroll
                                  set to p, pv in p/s, idle clock 'time' s, step dt s, intro clock introT; then the loop
                                  idles until the next drive() call), so recorded frames are deterministic and the
                                  motion blur / springs see the real per-step motion. drive(null) ends it.
   Frame order (one gsap.ticker callback): lenis.raf -> p, pv -> intro clock -> master.progress(p) + thresholds ->
   world.frame -> projectPlane per plane -> anchors -> cursor, HUD, perf. (fix r2: no speed echo, no card captions.) */

const Q = new URLSearchParams(location.search);
const has = (k) => Q.has(k);
const V = new URL(import.meta.url).search;            // our own ?v=, passed on to every module we import
const HTML = document.documentElement;
window.__chainBooted = true;

const F = {
  nosmooth: has('nosmooth'), noload: has('noload'), freeze: has('freeze'), stub: has('stub'), static: has('static'),
  ref: has('ref'), fps: has('fps'), seed: has('seed') ? parseInt(Q.get('seed'), 10) || 7 : 7, tier: Q.get('tier'),
  aa: Q.get('aa') !== '0', aaMode: Q.get('aa') === 'fxaa' || Q.get('aa') === 'msaa' ? Q.get('aa') : undefined, dpr: parseFloat(Q.get('dpr')) || 0,
};
const STATIONS = { S0: 0, S1: 0.146, S2: 0.246, S3: 0.391, S4: 0.486, S5: 0.611, S6: 0.730, S7: 0.868, S8: 1 };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- runtime state
const S = {
  mode: 'journey', tier: 'high', quality: 0, worldImpl: null, p: 0, pv: 0, y: 0, J: 1, jTop: 0, stageW: 0, stageH: 0, dwell: 0,
  dpr: 1, fps: 0, frameMs: 16.7, frozen: F.freeze, introT: 0, phone: false, jsWorldMs: 0, jsPageMs: 0,
};
const pointer = { x: innerWidth / 2, y: innerHeight / 2, inside: false, type: 'mouse' };
let world = null, worldReady = false, lenis = null, journey = null, intro = null, ui = null, Rig = null, localRig = null;
let ticking = false, failed = false, drive = null;
const waiters = [];
function frames(n = 2) {
  return new Promise((r) => {
    if (ticking) { waiters.push({ n, r }); return; }
    let k = n; const f = () => (--k <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f);
  });
}
let readyDone = false, resolveReady;
const ready = new Promise((r) => { resolveReady = () => { if (!readyDone) { readyDone = true; r(); } }; });
let layoutResolve; const layoutReady = new Promise((r) => (layoutResolve = r));

// ---------------------------------------------------------------- scrolling
const journeyEl = document.getElementById('journey');
const stage = document.getElementById('stage');
function scrollY() { return lenis ? lenis.animatedScroll : window.scrollY; }
function scrollToY(y, { smooth = false, duration } = {}) {
  y = Math.max(0, Math.round(y));
  if (lenis) {
    if (smooth && !F.nosmooth) {
      const dist = Math.abs(y - lenis.animatedScroll);
      lenis.scrollTo(y, { duration: duration || clamp(dist / 2400, 0.8, 1.6), easing: easeInOutCubic, force: true });
    } else lenis.scrollTo(y, { immediate: true, force: true });
  } else {
    const smoothOk = smooth && !F.nosmooth && S.mode === 'journey' && !REDUCED;
    try { window.scrollTo({ top: y, behavior: smoothOk ? 'smooth' : 'instant' }); } catch (e) { window.scrollTo(0, y); }
  }
}
function staticYForP(p) {
  const ids = [[0.1, 'top'], [0.17, 'facts'], [0.33, 'course'], [0.93, 'labs'], [2, 'pricing']];
  const id = ids.find(([lim]) => p < lim)[1];
  const el = document.getElementById(id);
  return el ? el.getBoundingClientRect().top + window.scrollY : 0;
}
function scrollToP(p, { smooth = false } = {}) {
  p = clamp(p, 0, 1);
  if (S.mode !== 'journey') { scrollToY(staticYForP(p), { smooth }); return; }
  scrollToY(S.jTop + p * S.J, { smooth, duration: 1.0 + 1.6 * Math.abs(p - S.p) });
}

const app = {
  scrollY, scrollToY, scrollToP, pointer,
  p: () => S.p,
  world: () => world || { setColorway() {}, pointerDown() { return false; }, pointerMove() {}, pointerUp() {}, on() {} },
};

// ---------------------------------------------------------------- window.__chain
function state() {
  const planes = {}, anchors = {};
  if (journey) {
    for (const pl of journey.planes) planes[pl.id] = { x: +pl.x.toFixed(2), y: +pl.y.toFixed(2), s: +pl.s.toFixed(5), visible: pl.vis };
    for (const c of journey.captions) anchors[c.id] = { x: +c.x.toFixed(2), y: +c.y.toFixed(2), s: +c.s.toFixed(5), visible: c.vis };
  }
  const st = journey ? journey.st : {};
  let ws = null; try { ws = world && world.stats ? world.stats() : null; } catch (e) {}
  return {
    p: +S.p.toFixed(5), pv: +S.pv.toFixed(5), scrollY: S.mode === 'journey' ? +S.y.toFixed(2) : window.scrollY, J: S.J,
    introT: +S.introT.toFixed(3), introDone: !!(intro && intro.done), mode: S.mode, tier: S.tier, quality: S.quality,
    worldImpl: S.worldImpl, theme: ['light', 'dark', 'cyan'][st.theme] || null, pill: ['black', 'red', 'navy'][st.pill] || null,
    active: ['course', 'labs', 'pricing'][st.active] || null,
    counter: document.querySelector('.hud .counter .ct') ? document.querySelector('.hud .counter .ct').textContent : null,
    dpr: S.dpr, fps: +S.fps.toFixed(1), perf: { frameMs: +S.frameMs.toFixed(2), jsWorldMs: +S.jsWorldMs.toFixed(3), jsPageMs: +S.jsPageMs.toFixed(3) },
    planes, anchors, world: ws,
  };
}
window.__chain = {
  ready,
  get mode() { return S.mode; },
  stations: STATIONS,
  async seekLoader(t) { await ready; if (intro) intro.seek(t); return frames(2); },
  playIntro() { if (intro) intro.play(); },
  async scrollToProgress(p, { smooth = false } = {}) {
    await layoutReady;
    scrollToP(p, { smooth });
    if (smooth && lenis) { const t0 = performance.now(); while (lenis.isScrolling && performance.now() - t0 < 6000) await frames(1); }
    return frames(2);
  },
  async scrollTo(y) { await layoutReady; scrollToY(y); return frames(2); },
  freeze(on) { S.frozen = !!on; },
  async drive(d) {
    await layoutReady;
    if (!d) { drive = null; return frames(1); }
    if (S.mode === 'journey') { if (lenis) lenis.scrollTo(S.jTop + d.p * S.J, { immediate: true, force: true }); else window.scrollTo(0, S.jTop + d.p * S.J); }
    if (d.introT != null && intro) intro.seek(d.introT);
    drive = { p: clamp(+d.p || 0, 0, 1), pv: +d.pv || 0, time: +d.time || 0, dt: d.dt || 1 / 30, pending: true };
    return frames(2);
  },
  async setPointer(x, y) {
    pointer.x = x; pointer.y = y; pointer.inside = true; pointer.type = 'mouse';
    try { world && world.pointerMove({ x, y, type: 'mouse', id: 1, button: -1 }); } catch (e) {}
    return frames(2);
  },
  state,
  debug: { world: () => world, lenis: () => lenis, journey: () => journey, intro: () => intro, fail: (m) => fail(new Error(m || 'debug.fail()')) },
};

// ---------------------------------------------------------------- static mode
async function bootStatic(reason) {
  S.mode = 'static';
  const [st, af] = await Promise.all([import('./static.js' + V), import('./after.js' + V)]);
  if (!HTML.classList.contains('static')) st.enterStatic({ reason }); else st.initStatic();
  af.initAfter({ gsap: window.gsap, reduced: true, reveal: false });
  layoutResolve();
  await frames(1);
  resolveReady();
}
async function fail(err) {
  if (failed) return; failed = true;
  console.warn('[chain] switching to static mode:', err && err.message ? err.message : err);
  const st = await import('./static.js' + V);
  st.enterStatic({
    reason: 'failure',
    cleanup() {
      try { window.gsap && window.gsap.ticker.remove(tick); } catch (e) {}
      ticking = false; waiters.splice(0).forEach((w) => w.r());
      try { lenis && lenis.destroy(); } catch (e) {} lenis = null;
      try { world && world.dispose(); } catch (e) {} world = null;
      try { intro && intro.kill(); } catch (e) {}
      try { journey && journey.master.kill(); } catch (e) {}
      try { window.gsap && window.gsap.set('#stage *, .nav, .hud, .hud *', { clearProps: 'all' }); } catch (e) {}
    },
  });
  S.mode = 'static';
  const af = await import('./after.js' + V);
  af.initAfter({ gsap: window.gsap, reduced: true, reveal: false });
  layoutResolve();
  resolveReady();
}

// ---------------------------------------------------------------- tier
function chooseTier() {
  if (F.tier === 'high' || F.tier === 'low') return F.tier;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  if ((coarse && small) || (navigator.deviceMemory && navigator.deviceMemory <= 4)) return 'low';
  return 'high';
}

// ---------------------------------------------------------------- layout
function measure(force) {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!force && w === S.stageW && Math.abs(h - S.stageH) < 120) return false;
  const pKeep = S.p;
  S.stageW = w; S.stageH = h; S.dpr = window.devicePixelRatio || 1;
  S.phone = w / h < 1 || w <= 700;
  S.J = Math.round((S.tier === 'low' || w / h < 1 ? 7 : 9) * h);
  // fix (QA #3): no dwell. The old 35 vh after p = 1 changed nothing on screen (the CTA stayed pinned and the after
  // content was still below the fold), so the page felt stuck for about three wheel notches; now the stage releases
  // right at p = 1 and the after content follows the next scroll
  S.dwell = 0;
  journeyEl.style.height = h + S.J + S.dwell + 'px';
  S.jTop = journeyEl.offsetTop;
  localRig = Rig.makeRig(w, h);
  journey.resize(w, h);
  journey.fitWordmark(w, h, S.phone);
  if (world) { try { world.resize(w, h, S.dpr); } catch (e) { console.warn(e); } }
  if (lenis) lenis.resize();
  try { window.ScrollTrigger && window.ScrollTrigger.refresh(); } catch (e) {}
  if (force !== 'boot' && pKeep > 0 && pKeep < 1) scrollToY(S.jTop + pKeep * S.J);
  return true;
}

// ---------------------------------------------------------------- the frame loop
const t0 = performance.now();
let lastNow = performance.now(), pPrev = 0, lastCursor = '', frameErrors = 0, readyAt = 0, doneAt = 0, emaMs = 16.7, slowSince = 0;
// perf pass: at rest past the hero (nothing there reacts to the pointer; the only motion is the chain's +-6 px idle
// sway, under a third of a pixel per frame) the 3D draws every 2nd frame: half the GPU while someone reads
let lastInput = 0, idleOdd = false;
for (const ev of ['wheel', 'pointermove', 'pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true });
const camTmp = { x: 0, y: 0, z: 0 };
const frameIn = { p: 0, pv: 0, introT: 0, time: 0, dt: 0, pointer, freeze: false, visible: true };
function localProject(pl) {
  localRig.cam(S.p, camTmp);
  const a = localRig.place(pl.p, 0.5, 0.5, pl.k);
  const r = localRig.project(a, camTmp);
  return { x: r.x, y: r.y, s: pl.k * r.s, depth: r.depth, visible: r.visible };
}
// perf pass: one reused argument and result object per plane (no per-frame allocation)
const worldProject = (pl) => { const a = pl._pa || (pl._pa = { p: 0, k: 1 }); a.p = pl.p; a.k = pl.k; return world.projectPlane(a, pl._pr || (pl._pr = { x: 0, y: 0, s: 1, depth: 0, visible: false })); };
function tick() {
  if (drive && !drive.pending) { for (let i = waiters.length - 1; i >= 0; i--) if (--waiters[i].n <= 0) { waiters[i].r(); waiters.splice(i, 1); } return; }
  const now = performance.now();
  let dtMs = clamp(now - lastNow, 0, 100); lastNow = now;
  if (drive) dtMs = drive.dt * 1000;
  const dt = Math.min(0.05, dtMs / 1000);
  if (lenis && !drive) lenis.raf(now);
  const y = scrollY(); S.y = y;
  const p = drive ? drive.p : clamp((y - S.jTop) / S.J, 0, 1);
  if (drive) S.pv = drive.pv;
  else {
    if (dt > 0) { const raw = (p - pPrev) / dt; S.pv += (raw - S.pv) * (1 - Math.exp(-dt / 0.08)); }
    if (Math.abs(S.pv) < 1e-5 && p === pPrev) S.pv = 0;
  }
  pPrev = p; S.p = p;

  if (intro) { if (p > 0.002 && !drive) intro.finishFast(); intro.update(drive ? 0 : dt); S.introT = intro.introT(); }

  const away = y > S.jTop + S.J + S.dwell + 0.3 * S.stageH;
  journey.progress(p);
  journey.applyThresholds(p, away);

  const visible = !document.hidden && y < S.jTop + S.J + S.dwell + S.stageH;
  let out = null;
  const tw0 = performance.now();
  if (world) {
    try {
      const fi = frameIn;   // perf pass: one reused input object (no per-frame allocation)
      const still = !drive && !S.frozen && S.pv === 0 && p >= 0.1 && !!intro && intro.done && now - lastInput > 1200;
      idleOdd = still ? !idleOdd : false;
      fi.p = p; fi.pv = S.pv; fi.introT = S.introT; fi.time = S.frozen ? 0 : drive ? drive.time : (now - t0) / 1000; fi.dt = dt; fi.freeze = S.frozen; fi.visible = visible && !idleOdd;
      out = world.frame(fi);
    } catch (e) {
      if (worldReady && ++frameErrors > 20) { fail(e); return; }
      if (frameErrors < 3) console.warn('[chain] world.frame', e);
    }
  }
  if (visible || !journey.st.away) {
    let proj = localProject, anchors = null;
    if (worldReady) { proj = worldProject; try { anchors = world.anchors(); } catch (e) {} }
    try { journey.placePlanes(proj, dtMs); journey.placeCaptions(anchors, dtMs); } catch (e) { if (worldReady && ++frameErrors > 20) { fail(e); return; } }
  }
  const tw1 = performance.now();
  const cur = (out && out.cursor) || 'default';
  if (cur !== lastCursor) { lastCursor = cur; stage.style.cursor = cur === 'default' ? '' : cur; }
  if (!drive) perf(dtMs, now, visible);   // drive() steps are not real frames: no fps / step-down measurement
  if (refOv) refOv.update();
  for (let i = waiters.length - 1; i >= 0; i--) if (--waiters[i].n <= 0) { waiters[i].r(); waiters.splice(i, 1); }
  if (drive) drive.pending = false;
  const tEnd = performance.now();
  S.jsWorldMs += (tw1 - tw0 - S.jsWorldMs) * 0.05;          // world.frame (CPU side)
  S.jsPageMs += (tEnd - now - (tw1 - tw0) - S.jsPageMs) * 0.05;  // everything else in the tick
}

// automatic step-down (build-plan 11): frame-time EMA over 60 frames > 20 ms for 2 s -> world.setQuality(level + 1)
function perf(dtMs, now, visible) {
  if (dtMs <= 0) return;
  emaMs += (Math.min(dtMs, 33.4) - emaMs) / 60;   // one-off stalls (GC, tab switch, a screenshot) count as one dropped frame
  S.frameMs = emaMs; S.fps = 1000 / emaMs;
  if (intro && intro.done && !doneAt) doneAt = now;
  if (!worldReady || !visible || !doneAt || now - doneAt < 3000 || now - readyAt < 3000) { slowSince = 0; return; }
  const maxQ = 2;   // perf pass: 1 = studio light / shadow refresh rate (invisible), 2 = canvas pixel ratio one step down
  if (emaMs > 20 && S.quality < maxQ) {
    if (!slowSince) slowSince = now;
    else if (now - slowSince > 2000) {
      S.quality++; slowSince = now;
      try { world.setQuality(S.quality); } catch (e) {}
      console.info('[chain] quality step-down ->', S.quality, '(frame EMA ' + emaMs.toFixed(1) + ' ms)');
    }
  } else slowSince = 0;
}

// ---------------------------------------------------------------- ?ref and ?fps overlays
let refOv = null;
async function setupRef() {
  let data;
  try { data = await (await fetch('spec/ref-frames.json')).json(); } catch (e) { console.warn('[chain] ?ref: no spec/ref-frames.json'); return; }
  const fr = data.frames;
  const box = document.createElement('div'); box.className = 'ref-ov';
  const img = document.createElement('img'); img.alt = ''; box.appendChild(img); document.body.appendChild(box);
  let cur = 0;
  addEventListener('keydown', (e) => { if (e.key === 'r' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) box.classList.toggle('hide'); });
  refOv = {
    update() {
      let n;
      if (intro && !intro.done && S.p < 0.002 && intro.state !== 'loading') n = Math.min(573, Math.round(S.introT * 30) + 1);
      else {
        let best = 1e9;
        for (let i = 194; i < fr.length; i++) { const d = Math.abs(fr[i].p - S.p); if (d < best - 1e-9) { best = d; n = fr[i].f; } }
      }
      if (n && n !== cur) { cur = n; img.src = 'spec/flat/f' + String(n).padStart(4, '0') + '.png'; }
    },
  };
}
function setupFps() {
  const el = document.createElement('div'); el.className = 'fps-ov'; document.body.appendChild(el);
  setInterval(() => {
    let w = {}; try { w = world ? world.stats() : {}; } catch (e) {}
    el.textContent = `${S.fps.toFixed(0)} fps  ${S.frameMs.toFixed(1)} ms\nDPR ${w.dpr != null ? w.dpr : S.dpr}  ${S.tier} q${S.quality}  ${S.worldImpl}\ncalls ${w.drawCalls ?? '-'}  tris ${w.triangles ?? '-'}  links ${w.visibleLinks ?? '-'}\np ${S.p.toFixed(4)}  t ${S.introT.toFixed(2)}`;
  }, 250);
}

// ---------------------------------------------------------------- journey boot
async function bootJourney() {
  const gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);
  try { history.scrollRestoration = 'manual'; } catch (e) {}
  if (!location.hash) window.scrollTo(0, 0);
  S.tier = chooseTier();

  const [Jm, Im, Um, Am, RigM] = await Promise.all([
    import('./journey.js' + V), import('./intro.js' + V), import('./ui.js' + V), import('./after.js' + V), import('./world-stub.js' + V),
  ]);
  Rig = RigM;

  // the world module: the real one when it exists (automatic pickup), the stub otherwise or with ?stub
  let W;
  if (F.stub) { W = RigM; S.worldImpl = 'stub'; }
  else {
    try { W = await import('./world/world.js' + V); S.worldImpl = 'real'; }
    catch (e) {
      let exists = false;
      try { exists = (await fetch('js/world/world.js', { method: 'HEAD', cache: 'no-store' })).ok; } catch (err) {}
      if (exists) throw new Error('world module failed to load: ' + (e && e.message));
      console.warn('[chain] js/world/world.js not found, using the stub');
      W = RigM; S.worldImpl = 'stub';
    }
  }

  journey = Jm.createJourney({ gsap, stage, flags: F });
  intro = Im.createIntro({ gsap, noload: F.noload });
  ui = Um.createUI({ app });

  if (!F.nosmooth && typeof window.Lenis === 'function') {
    lenis = new window.Lenis({ lerp: 0.075, smoothWheel: true, wheelMultiplier: 1, syncTouch: false, gestureOrientation: 'both' });
    if (window.ScrollTrigger) lenis.on('scroll', window.ScrollTrigger.update);
  }

  measure('boot');
  layoutResolve();

  // load progress: world (85 %) + fonts (15 %)
  let wf = 0, ff = 0;
  const prog = () => intro.setProgress(0.85 * wf + 0.15 * ff);
  const fontsP = Promise.race([Promise.all([document.fonts.load('600 100px Montserrat'), document.fonts.load('200 100px Montserrat'), document.fonts.ready]), sleep(4000)]);
  fontsP.then(() => { ff = 1; prog(); journey.fitWordmark(S.stageW, S.stageH, S.phone); });

  const canvas = document.getElementById('gl');
  // fix (QA #2): world.js rebuilds its studio light when a lost WebGL context comes back; if it does not come back
  // within 6 s of the page being visible (a GPU reset Chrome gives up on, WebGL blocked), switch to the static page
  {
    let lost = false, timer = 0;
    const arm = () => {
      clearTimeout(timer);
      if (lost && !document.hidden) timer = setTimeout(() => { if (lost && !document.hidden) fail(new Error('the WebGL context was lost and did not come back')); }, 6000);
    };
    canvas.addEventListener('webglcontextlost', () => { lost = true; arm(); });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; clearTimeout(timer); });
    document.addEventListener('visibilitychange', arm);
  }
  world = W.createWorld({ canvas, tier: S.tier, assetBase: './assets/', seed: F.seed, antialias: F.aa, aaMode: F.aaMode, maxDpr: F.dpr, onLoadProgress: (f) => { wf = clamp(+f || 0, 0, 1); prog(); } });
  try { world.resize(S.stageW, S.stageH, S.dpr); } catch (e) { console.warn(e); }
  ui.bindWorld(world);

  Am.initAfter({ gsap, reduced: false, reveal: true, onActive: (i) => journey.setAfterActive(i) });
  if (F.fps) setupFps();
  if (F.ref) setupRef();

  // resize: rebuild on real resizes only (height-only changes under 120 px are the phone toolbars)
  let rq = 0;
  addEventListener('resize', () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; if (measure(false)) { S.quality = 0; try { world.setQuality(0); } catch (e) {} } }); });
  addEventListener('pageshow', (e) => { if (e.persisted) measure(true); });

  gsap.ticker.lagSmoothing(0);
  gsap.ticker.add(tick);
  ticking = true;

  const loaderStart = performance.now();
  const timeout = sleep(12000).then(() => { throw new Error('the world was not ready after 12 s'); });
  await Promise.race([world.ready, timeout]);
  worldReady = true; readyAt = performance.now();
  wf = 1; prog();
  if (!F.noload) {
    await fontsP;
    const wait = 600 - (performance.now() - loaderStart);
    if (wait > 0) await sleep(wait);
  }
  if (F.noload || S.p > 0.002) intro.skip(); else intro.start();
  await frames(2);
  if (location.hash) ui.initialHash();
  resolveReady();
}

// ---------------------------------------------------------------- go
(async function boot() {
  const journeyMode = HTML.classList.contains('js-journey') && !F.static;
  if (!journeyMode || !window.gsap) {
    if (journeyMode && !window.gsap) console.warn('[chain] GSAP did not load, using the static page');
    await bootStatic(F.static ? 'param' : REDUCED ? 'reduced-motion' : 'no-webgl');
    return;
  }
  try { await bootJourney(); } catch (e) { fail(e); }
})();

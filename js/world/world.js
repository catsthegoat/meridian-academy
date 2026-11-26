// chain/js/world/world.js: the 3D world of the Meridian chain site (build-plan §6, API §9.2).
// One camera flies right, slightly down and forward through one world (rig.js); the page projects its DOM planes
// with the same camera (projectPlane). frame() is the only place that renders; the world owns no rAF and no DOM
// listeners. Deterministic for equal (seed, p, introT, freeze = true, pointer).
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, DirectionalLight, HemisphereLight, Color, Vector3, Frustum, Matrix4,
  SRGBColorSpace, ACESFilmicToneMapping, Quaternion, Euler,
} from 'three';
import { makeRig, D, PARALLAX, SLOPE, rate, foe } from './rig.js';
import { layoutFor, isPhone } from './layout.js';
import { createEnv, themeAt } from './env.js';
import { createMaterials, applyTheme } from './materials.js';
import { buildCoin, SPAN_PER_R, BALL_R } from './emblem.js';
import { createChain } from './chain.js';
import { createProps } from './props.js';
import { createBadge } from './badge.js';
import { createPost } from './post.js';
import { createInteract } from './interact.js';
import { mulberry32, clamp, lerp, sstep, seg, easeOutCubic, power3Out, DEG, TAU } from './util.js';

export const WORLD_API = 1;

export function createWorld(opts = {}) {
  try { return make(opts); }
  catch (e) {
    const ready = Promise.reject(e); ready.catch(() => {});
    const noop = () => {};
    return { ready, resize: noop, frame: () => ({ hover: null, cursor: 'default' }), projectPlane: () => ({ x: 0, y: 0, s: 1, depth: D, visible: false }), anchors: () => new Map(), pointerDown: () => false, pointerMove: noop, pointerUp: noop, setColorway: noop, setQuality: noop, on: noop, stats: () => ({}), dispose: noop };
  }
}

function make({ canvas, tier = 'high', assetBase = './assets/', seed = 7, onLoadProgress = () => {}, antialias = true, maxDpr = 0, aaMode }) {
  if (!canvas) throw new Error('createWorld: canvas required');
  const hi = tier === 'high';
  // antialiasing (perf pass): the canvas's own 4x MSAA was the single biggest GPU cost left on the laptop (Apple A18
  // Pro, ANGLE Metal: +20 to +30 % GPU busy at the hero); FXAA on a full-resolution target looks the same at DPR 1.5
  if (aaMode !== 'msaa' && aaMode !== 'fxaa') aaMode = hi ? 'fxaa' : 'msaa';
  const rng = mulberry32(seed);
  const listeners = { keycap: [], cardclick: [], colorway: [] };
  const emit = (n, v) => { for (const cb of listeners[n] || []) { try { cb(v); } catch (e) { console.warn(e); } } };

  // ---------- renderer, scene, camera ----------
  // perf pass: no composer. Phones draw straight to the canvas with the context's own MSAA; laptops into one
  // full-resolution RGBA8 target and FXAA from it into the canvas (post.js)
  const renderer = new WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: antialias && aaMode === 'msaa', powerPreference: 'high-performance', stencil: false });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.info.autoReset = false;
  // fix r2 (coin only): no shadow map any more. It only served the keycap ring (keys shading each other and the chain);
  // the chain alone reads the same without it, and the hero saves the shadow pass
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 16 / 9, 0.05, 400);
  scene.add(camera);
  const mats = createMaterials(tier);
  const env = createEnv(renderer, tier);

  // lights (directional lights depend only on direction, so they "travel" with the viewer for free)
  const KEYDIR = new Vector3(-0.55, 0.62, 0.56).normalize(), RIMDIR = new Vector3(0.6, 0.25, -0.76).normalize();
  const key = new DirectionalLight(0xffffff, 1.6), rim = new DirectionalLight(0xffffff, 0.6), hemi = new HemisphereLight(0xffffff, 0x808080, 0.35);
  scene.add(key, key.target, rim, rim.target, hemi);
  key.position.copy(KEYDIR).multiplyScalar(20); rim.position.copy(RIMDIR).multiplyScalar(20);

  // ---------- objects ----------
  // fix r2 (the user: "just the logo of the circle with the arrow", "remove the keys"): the hero centre is ONLY the 3D
  // Meridian logo coin (emblem.js); no keycap ring, sphere or fly-in, and no keycaps anywhere else (no key geometry,
  // no icon atlas, no card pictures). The coin's violet glow is a camera-facing quad behind it (the camera never rotates).
  // heroAnc: the hero's anchor at the text depth (where the ring's centre used to be): during the exit the coin glides
  // off with it (plus a little lag), at the hero plane's speed
  const heroBase = new Vector3(), heroLag = new Vector3(), heroAnc = new Vector3();
  const coin = buildCoin({ tier });
  const emblem = coin.group; emblem.name = 'emblem'; scene.add(emblem, coin.glow);
  const chain = createChain({ tier, mat: mats.chrome }); scene.add(chain.mesh, chain.glow);
  const props = createProps({ tier, mats }); scene.add(props.root);
  const badge = createBadge({ tier, mats }); scene.add(badge.root, badge.hang);
  void assetBase; void rng;
  const post = hi || aaMode === 'fxaa' ? createPost(renderer, scene, camera, { blur: false /* the half-res smear left grainy dark dots on the chain */, fxaa: antialias && aaMode === 'fxaa' }) : null;

  // ---------- a lost and restored WebGL context (fix, QA #2) ----------
  // iOS Safari after the tab sat in the background, memory pressure, GPU resets. three re-uploads geometry and textures
  // by itself (its own listeners run first: they were added when the renderer was made), but the PMREM studio
  // environment is a RENDERED texture: it comes back empty and every chrome surface reads black until the theme changes.
  // So: while lost, skip the env and the render (no GL work on a dead context); on restore, rebuild the env at once.
  // (The only DOM listeners the world adds: they belong to its own canvas's GL context, like three's.)
  let ctxLost = false;
  const onCtxLost = () => { ctxLost = true; };
  const onCtxRestored = () => {
    ctxLost = false;
    try {
      env.update(themeAt(st.p, st.theme), true);
      scene.environment = env.texture;
      if (post && rig) { post.setSize(W, H, dpr); post.prewarm(); }
    } catch (e) { console.warn('[world] context restore', e); }
  };
  canvas.addEventListener('webglcontextlost', onCtxLost);
  canvas.addEventListener('webglcontextrestored', onCtxRestored);

  // ---------- state ----------
  let rig = null, L = null, phone = false, W = 1, H = 1, dprIn = 1, dpr = 1, quality = 0, lastW = 0, lastH = 0;
  let camArcT = null;
  // canvas pixel ratio (perf pass): high tier 1.5 on Retina laptops (with FXAA it reads close to 2), the
  // governor's step 2 takes it to 1.25; low tier (phones) 2, governor 1.5. Never above the screen's own ratio.
  const dprFor = (d) => Math.min(d, maxDpr > 0 ? maxDpr : hi ? (quality >= 2 ? 1.25 : 1.5) : quality >= 2 ? 1.5 : 2);
  const st = {
    p: 0, pv: 0, introT: 4.2, time: 0, ex: 0, ey: 0, cam: new Vector3(), camBase: { x: 0, y: 0, z: 0 },
    theme: { white: 1, studio: 0, cyan: 0, envI: 1, bloom: 0 }, frameMs: 0, ready: false,
    emblemPos: new Vector3(), lastFrame: null,
  };
  const frustum = new Frustum(), projScreen = new Matrix4(), planes = new Float32Array(24);
  const anchorMap = new Map();   // fix r2: no captioned cards any more (the user: no photos); kept for the API
  const out = { hover: null, cursor: 'default' };
  const tmpV = new Vector3(), tmpP = { x: 0, y: 0, s: 1, depth: 0, visible: false }, tmpO = { x: 0, y: 0, z: 0 }, dcam = new Vector3();
  const travel = { x: 1, y: 0, z: 0 }, blurDir = { x: 1, y: 0 };

  function camArc(p) {
    if (!camArcT) return 0;
    const n = camArcT.length - 1;
    if (p <= 0) return p * (camArcT[1] - camArcT[0]) * n;
    if (p >= 1) return camArcT[n] + (p - 1) * (camArcT[n] - camArcT[n - 1]) * n;
    const f = p * n, i = Math.min(n - 1, f | 0), t = f - i; return camArcT[i] + (camArcT[i + 1] - camArcT[i]) * t;
  }

  function resize(w, h, devicePixelRatio = 1) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); dprIn = devicePixelRatio || 1;
    dpr = dprFor(dprIn);
    renderer.setPixelRatio(dpr);
    // ignore height-only changes under 120 px (iOS toolbar)
    if (rig && w === lastW && Math.abs(h - lastH) < 120) { if (post) post.setSize(W, H, dpr); return; }
    lastW = w; lastH = h; W = w; H = h;
    renderer.setSize(w, h, false);
    if (post) post.setSize(w, h, dpr);
    rig = makeRig(w, h); L = layoutFor(w, h); phone = isPhone(w, h);
    camera.fov = rig.fov; camera.aspect = rig.aspect; camera.updateProjectionMatrix();
    // camera arc length table
    const n = 2000; camArcT = new Float64Array(n + 1); const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
    rig.cam(0, a); for (let i = 1; i <= n; i++) { rig.cam(i / n, b); camArcT[i] = camArcT[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); a.x = b.x; a.y = b.y; a.z = b.z; }
    { const h = L.hero, aRef = h.aRef || L.aRef; rig.place(0, h.emblem.x / 100, h.emblem.y / 100, 1, aRef, heroBase); }
    chain.build(rig, phone, L);
    props.layout(L, rig, chain.C.linkLen);
    badge.layout(L, rig, chain.C.linkLen);
  }

  // ---------- coin choreography, a pure function of the intro clock + time ----------
  // fix r2: the coin has its own short intro (the keycap sphere and ring are gone). 0.3 to 0.6 s it fades in a little
  // below its spot, small, its violet glow coming up with it; 0.3 to 1.6 s it rises into place (ease-out) while it grows to
  // its size, spinning 1.5 turns about its vertical axis that slow to a stop face front at 1.9 s (it shows the
  // "MERIDIAN ACADEMY" back on the way); the glow swells as it lands and settles. From 1.6 s it eases into its idle: turned
  // about 17 deg with a +-10 deg sway, a small roll and a gentle float, so it always reads as a 3D object (thickness,
  // the reeded violet rim) and highlights sweep across the glossy pearl face. The hero text and MERIDIAN come in at
  // the same time (intro.js, 0.75 to 1.6 s). It sits at depth k x D (in front of the text), fixed in the world, so the
  // chain strands that cross the hero (BEHIND it, chain.js / layout.js) keep their clearance at every moment.
  // Grab spin (ES, driven by interact.js): it follows the hand while held; let go, it coasts with exponential friction
  // (tau FRICT_TAU) and, once it has slowed below SETTLE_V, settles on the next face it reaches (front or back) with a
  // small damped wobble (an underdamped spring, zeta 0.5). After 4 s at rest on its back it turns face front again.
  // mode: 0 rest, 1 coast, 2 settle
  const ES = { spin: 0, spinV: 0, tgt: 0, drag: false, mode: 0, backT: 0, lx: 0, ly: 0, scr: { x: 0, y: 0, r: 0 }, R: 1, W: 5.5, Z: 0.5, ball: { x: 0, y: 0, z: 0, r: 0 } };
  const FRICT_TAU = 1.0, SETTLE_V = 3.2;
  const COIN_IN = { t0: 0.3, rise: 1.6, spinEnd: 1.9, turns: 1.5, idle0: 1.6, idle1: 2.6 };
  const eQ = new Quaternion(), eEu = new Euler();
  function updateEmblem(t, time, p, dt, freeze) {
    const h = L.hero.emblem, aRef = L.hero.aRef || L.aRef;
    const op = seg(COIN_IN.t0, COIN_IN.t0 + 0.3, t);
    // glow: comes up with the coin, swells as it lands (about 1.4 to 2.2 s), then rests
    coin.setGlow(0.5 + 0.35 * Math.sin(Math.PI * seg(1.2, 2.4, t)));
    coin.setOpacity(op);
    emblem.visible = coin.glow.visible = op > 0.001;
    const u = seg(COIN_IN.t0, COIN_IN.rise, t), rise = 1 - power3Out(u);
    const us = seg(COIN_IN.t0, COIN_IN.spinEnd, t);
    let yaw = -TAU * COIN_IN.turns * Math.pow(1 - us, 3);   // the intro spin, slowing to a stop face front
    const idleA = sstep(COIN_IN.idle0, COIN_IN.idle1, t);
    // grab spin: held -> interact.js sets spin; free -> coast with friction, then settle on the next face with a wobble
    if (!ES.drag && freeze) { if (ES.mode) { ES.spin = ES.tgt = Math.round(ES.spin / Math.PI) * Math.PI; ES.spinV = 0; ES.mode = 2; } }
    else if (!ES.drag && ES.mode) {
      const n = Math.max(1, Math.ceil(dt / 0.008)), hh = dt / n, w = ES.W;
      for (let i = 0; i < n; i++) {
        if (ES.mode === 1) {
          ES.spinV *= Math.exp(-hh / FRICT_TAU); ES.spin += ES.spinV * hh;
          // slow enough: the face (a half turn) nearest to where friction would stop it
          if (Math.abs(ES.spinV) < SETTLE_V) { ES.tgt = Math.round((ES.spin + ES.spinV * FRICT_TAU) / Math.PI) * Math.PI; ES.mode = 2; }
        } else {
          const acc = -w * w * (ES.spin - ES.tgt) - 2 * ES.Z * w * ES.spinV; ES.spinV += acc * hh; ES.spin += ES.spinV * hh;
        }
      }
      if (ES.mode === 2 && Math.abs(ES.spin - ES.tgt) < 2e-4 && Math.abs(ES.spinV) < 2e-3) {
        // at rest on a face: keep the angle in -pi .. pi (front 0, back pi)
        const k = Math.round(ES.tgt / TAU); ES.spin = ES.tgt = ES.tgt - k * TAU; ES.spinV = 0; ES.mode = 0; ES.backT = 0;
      }
    } else if (!ES.drag && Math.abs(ES.spin) > 1) {
      ES.backT += dt;   // resting on its back: after 4 s, a slow half turn back to the front
      if (ES.backT > 4) { ES.tgt = ES.spin + Math.PI * (ES.spin > 0 ? 1 : -1); ES.mode = 2; ES.backT = 0; }
    }
    // lean toward the pointer (its face turns to look at it), eased; the pointer is 0 outside the hero
    if (freeze) { ES.lx = st.ex; ES.ly = st.ey; } else { const k = 1 - Math.exp(-dt / 0.3); ES.lx += (st.ex - ES.lx) * k; ES.ly += (st.ey - ES.ly) * k; }
    yaw += idleA * (17 * DEG + 10 * DEG * Math.sin(TAU * time / 5.2)) + ES.lx * 16 * DEG + ES.spin;
    const roll = idleA * 3 * DEG * Math.sin(TAU * time / 4.7 + 0.8) + 6 * DEG * rise;
    const pitch = ES.ly * 10 * DEG + idleA * 5 * DEG * Math.sin(TAU * time / 6.3 + 0.4) - 14 * DEG * rise;
    // position: its spot at depth k x D seen from cam(0), lower (and a little nearer the text) while it rises, plus the
    // idle float (+-0.55 % of the height over 4.8 s)
    const float = idleA * 0.0055 * Math.sin(TAU * time / 4.8 + 1.3);
    rig.place(0, h.x / 100, h.y / 100 + h.rise / 100 * rise + float, h.k, aRef, tmpO);
    emblem.position.set(tmpO.x, tmpO.y, tmpO.z);
    // the exit: the coin glides off with the hero anchor (the text depth, plus a little lag) in screen space; its depth
    // stays the same, so every clearance holds
    heroAnc.copy(heroBase).add(heroLag);
    const glue = sstep(0.004, 0.04, p);
    if (glue > 0) {
      const c = st.cam, k = (c.z - emblem.position.z) / Math.max(0.1, c.z - heroAnc.z);
      emblem.position.x += (c.x + (heroAnc.x - c.x) * k - emblem.position.x) * glue;
      emblem.position.y += (c.y + (heroAnc.y - c.y) * k - emblem.position.y) * glue;
    }
    // size: d = the coin's diameter in % of the width, at its own depth (70 % of it at the start of the rise)
    const R = rig.size((h.d / 100) * (1 - 0.3 * rise), h.k, aRef) / SPAN_PER_R;
    emblem.scale.setScalar(R); ES.R = R;
    eEu.set(pitch, yaw, roll, 'YXZ'); eQ.setFromEuler(eEu);
    emblem.quaternion.copy(eQ);
    // the glow: behind the coin, facing the camera
    coin.glow.position.copy(emblem.position); coin.glow.position.z -= 0.3 * R; coin.glow.scale.setScalar(R);
    // clearance ball (for the chain) and on-screen disc (for the grab test and the cursor)
    ES.ball.x = emblem.position.x; ES.ball.y = emblem.position.y; ES.ball.z = emblem.position.z; ES.ball.r = BALL_R * R;
    const c = rig.project(emblem.position, st.cam, tmpP);
    ES.scr.x = c.x; ES.scr.y = c.y; ES.scr.r = c.visible ? R * rig.fpx / Math.max(0.05, c.depth) : 0;
  }

  // ---------- frame ----------
  const frustumM = new Matrix4();
  // brand pass (look lane): Meridian light. Key: lavender-white (hero), white (course), ice-cyan (labs, finale); rim: violet,
  // lavender, cyan; the hemisphere fill is lavender over a deep-indigo ground
  const lightKey = [new Color('#F2EFFF'), new Color('#ffffff'), new Color('#E6FBFF')], keyI = [1.6, 1.3, 1.5];
  const lightRim = [new Color('#8B5CF6'), new Color('#A78BFA'), new Color('#22D3EE')], rimI = [0.9, 0.5, 1.0];   // fix2: silver, not red-rimmed, in the studio (critic #11)   // integration: studio rim 1.4 -> 0.4 (silver, not pink, at S2 and in the sweep)
  const hemiSky = [new Color('#C4B5FD'), new Color('#E9E5FF'), new Color('#A5F3FC')], hemiGround = [new Color('#1E1B4B'), new Color('#1E1B4B'), new Color('#2E1065')], hemiI = [0.35, 0.25, 0.3];
  const cTmp2 = new Color();
  const mix3c = (arr, th, o) => o.copy(arr[0]).multiplyScalar(th.white).add(cTmp2.copy(arr[1]).multiplyScalar(th.studio)).add(cTmp2.copy(arr[2]).multiplyScalar(th.cyan));
  const mix3n = (arr, th) => arr[0] * th.white + arr[1] * th.studio + arr[2] * th.cyan;
  const fChain = { p: 0, pv: 0, introT: 0, time: 0, dt: 0, freeze: false, camArc: 0, frustumPlanes: planes, cam: null, fpx: 1, w: 1, h: 1, pointer: { x: 0, y: 0, active: false }, vw: 1, travel };
  const fProps = { p: 0, pv: 0, time: 0, dt: 0, freeze: false, ex: 0, ey: 0 };
  let interact = null;

  function frame(input = {}) {
    const t0 = performance.now();
    if (!rig) return out;
    const p = Number.isFinite(input.p) ? input.p : 0, pv = input.pv || 0, freeze = !!input.freeze;
    const dt = clamp(Number.isFinite(input.dt) ? input.dt : 0.016, 0, 0.05);
    const introT = Number.isFinite(input.introT) ? input.introT : 4.2, time = freeze ? 0 : (input.time || 0);
    const ptr = input.pointer || { x: W / 2, y: H / 2, inside: false, type: 'mouse' };
    st.p = p; st.pv = pv; st.introT = introT; st.time = time;
    // eased pointer (-1..1), 0 on touch
    const useP = ptr.inside && ptr.type !== 'touch';
    // hero pass: the pointer only counts in the hero (camera parallax, ring and emblem lean); it fades out by p 0.1,
    // so after the hero nothing moves with the mouse
    const heroF = 1 - sstep(0.02, 0.1, p);
    const tx = useP ? heroF * clamp((ptr.x / W) * 2 - 1, -1, 1) : 0, ty = useP ? heroF * clamp((ptr.y / H) * 2 - 1, -1, 1) : 0;
    if (freeze) { st.ex = tx; st.ey = ty; } else { const k = 1 - Math.exp(-dt / 0.25); st.ex += (tx - st.ex) * k; st.ey += (ty - st.ey) * k; }
    // camera: rig.cam(p) + pointer parallax, never rotated
    rig.cam(p, st.camBase);
    st.cam.set(st.camBase.x + st.ex * PARALLAX * rig.Wd, st.camBase.y - st.ey * PARALLAX * rig.Hd, st.camBase.z);
    camera.position.copy(st.cam); camera.updateMatrixWorld();
    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projScreen);
    for (let i = 0; i < 6; i++) { const pl = frustum.planes[i]; planes[i * 4] = pl.normal.x; planes[i * 4 + 1] = pl.normal.y; planes[i * 4 + 2] = pl.normal.z; planes[i * 4 + 3] = pl.constant; }
    { const vz = -(D / rig.Wd) / foe(p), l = Math.hypot(1, SLOPE, vz); travel.x = 1 / l; travel.y = -SLOPE / l; travel.z = vz / l; }

    // theme: lights, env, materials, card tint
    const th = themeAt(p, st.theme);
    applyTheme(mats, th, tier);
    if (!ctxLost) env.update(th);
    if (env.texture && scene.environment !== env.texture) scene.environment = env.texture;
    mix3c(lightKey, th, key.color); key.intensity = mix3n(keyI, th);
    mix3c(lightRim, th, rim.color); rim.intensity = mix3n(rimI, th);
    mix3c(hemiSky, th, hemi.color); mix3c(hemiGround, th, hemi.groundColor); hemi.intensity = mix3n(hemiI, th);
    chain.setGlow(sstep(0.3, 0.8, th.cyan));   // fix3 (critic #5): the cyan halo, only while the labs' light is on

    // hero: the logo coin (fix r2: nothing else; no keycaps)
    const heroVis = p < 0.24;
    if (heroVis) {
      // fix3 (critic #12): during the exit the coin lags the hero plane a little (right and down), so it is still half in
      // view at the left edge at 7.0 s (f0211), like the reference's centre object
      { const lg = sstep(0, 0.11, p); heroLag.set(0.06 * rig.Wd * lg, -0.05 * rig.Hd * lg, 0); }
      updateEmblem(introT, time, p, dt, freeze);
      // it rides off the left edge by p 0.12; then it is hidden (glued to the hero anchor's screen position it would
      // otherwise end up in front of the lens once the camera reaches its depth, about p 0.2)
      if (p > 0.135) emblem.visible = coin.glow.visible = false;
    } else emblem.visible = coin.glow.visible = false;

    // props + badge (+ their hanging links), then the chain
    chain.extra.count = 0;
    fProps.p = p; fProps.pv = pv; fProps.time = time; fProps.dt = dt; fProps.freeze = freeze; fProps.ex = st.ex; fProps.ey = st.ey;
    props.update(fProps, chain.extra);
    badge.update(fProps, chain.extra);
    fChain.p = p; fChain.pv = pv; fChain.introT = introT; fChain.time = time; fChain.dt = dt; fChain.freeze = freeze; fChain.camArc = camArc(p);
    fChain.cam = st.cam; fChain.fpx = rig.fpx; fChain.w = W; fChain.h = H; fChain.vw = W / 100;
    fChain.pointer.x = ptr.x; fChain.pointer.y = ptr.y; fChain.pointer.active = useP;
    // hero pass: while the intro runs, no link may touch the coin's ball as it comes forward (at rest the paths keep clear)
    fChain.avoid = heroVis && emblem.visible && introT < 4.2 ? ES.ball : null;
    chain.frame(fChain);

    if (interact) interact.hover(ptr);

    // render
    if (input.visible !== false && !ctxLost) {
      renderer.info.reset();
      let blurred = false;
      if (post) {
        // fix2 (critic #4): depth-aware motion blur from the camera's move per 60 Hz frame (pv in p/s); gain 0.8 of the
        // on-screen velocity (1.0 above 0.2 p/s, the fast flicks of the reference), capped 72 px at 1600 wide.
        // perf pass: only during fast moves, at half resolution (post.js); otherwise straight to the canvas.
        rig.cam(p + pv / 60, tmpO); dcam.set(tmpO.x - st.camBase.x, tmpO.y - st.camBase.y, tmpO.z - st.camBase.z);
        const gain = 0.8 + 0.4 * sstep(0.12, 0.25, Math.abs(pv));
        const dl = Math.hypot(dcam.x, dcam.y) || 1;
        blurDir.x = -dcam.x / dl; blurDir.y = -dcam.y / dl;
        // fix3 (critic #7): from the labs on, the blur is capped short (16 px at 1600), so the chain's links stay legible in
        // the flicks (they smeared into a rope); the hero exit and the course sweep keep the long smear
        const cap = 72 - 56 * sstep(0.38, 0.44, p);
        if (post.set(dcam, rig.fpx, W, blurDir, camera.near, camera.far, gain, cap, D)) { post.render(); blurred = true; }
      }
      if (!blurred) { if (post) post.renderPlain(); else renderer.render(scene, camera); }
      st.blurred = blurred;
    }
    out.hover = null; out.cursor = 'default';
    if (interact) interact.out(out);
    st.frameMs = performance.now() - t0;
    return out;
  }

  // ---------- page API ----------
  // perf pass: an optional out object (the page passes one per plane), so the per-frame path allocates nothing
  function projectPlane({ p = 0, k = 1 } = {}, out = null) {
    const r = out || { x: 0, y: 0, s: 1, depth: 0, visible: false };
    if (!rig) { r.x = 0; r.y = 0; r.s = 1; r.depth = D; r.visible = false; return r; }
    rig.place(p, 0.5, 0.5, k, rig.aspect, tmpO);
    rig.project(tmpO, st.cam, r);
    r.s *= k; return r;
  }
  const Wapi = {
    camera, w: () => W, h: () => H, p: () => st.p, introT: () => st.introT,
    ringScreen: () => (st.p < 0.24 && emblem.visible ? ES.scr : null), emblemScreen: () => (st.p < 0.24 && emblem.visible ? ES.scr : null),
    emblemSpin: () => ES, emit,
  };
  interact = createInteract(Wapi);

  // the adaptive governor (main.js steps it up when frames run long). Perf pass: it never rebuilds the world (the old
  // version re-ran the whole layout at every step: a visible hitch, then a softer picture and no motion blur) and goes
  // from the invisible to the barely visible: 1 = the studio light (env) refreshes at a lower rate and the shadow map
  // every 2nd frame, 2 = canvas pixel ratio one step down (1.5 -> 1.25 laptops, 2 -> 1.5 phones). The motion blur
  // stays: it renders at half resolution, so a blurred frame is cheaper than a sharp one.
  function setQuality(level) {
    quality = clamp(level | 0, 0, 3);
    if (post) post.quality(quality);
    env.setRate(quality >= 1 ? 2 : 1);
    if (!rig) return;
    const d = dprFor(dprIn);
    if (d !== dpr) { dpr = d; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); if (post) post.setSize(W, H, dpr); }
  }

  // ---------- ready ----------
  const ready = (async () => {
    onLoadProgress(0.05);
    onLoadProgress(0.3);
    const cw = canvas.clientWidth || (typeof innerWidth !== 'undefined' ? innerWidth : 1600), ch = canvas.clientHeight || (typeof innerHeight !== 'undefined' ? innerHeight : 900);
    if (!rig) resize(cw, ch, typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1);
    env.update(themeAt(0, st.theme), true); scene.environment = env.texture;
    onLoadProgress(0.5);
    // compile every material with everything visible
    const vis = []; scene.traverse((o) => { vis.push([o, o.visible]); o.visible = true; });
    props.root.visible = true; badge.root.visible = true;
    // every frame renders to the canvas (perf pass; the blur target uses the canvas variants too, see post.js), so
    // compiling for the canvas covers every program: nothing compiles mid-scroll
    renderer.setRenderTarget(null);
    try {
      if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 8000))]);
      else renderer.compile(scene, camera);
    } catch (e) { renderer.compile(scene, camera); }
    for (const [o, v] of vis) o.visible = v;
    onLoadProgress(0.85);
    if (post) { frame({ p: 0, introT: 4.2, time: 0, dt: 0.016, freeze: true, visible: false }); post.prewarm(); }
    frame({ p: 0, introT: 0, time: 0, dt: 0.016, freeze: true });
    st.ready = true;
    onLoadProgress(1);
  })();

  return {
    ready, resize, frame, projectPlane,
    anchors: () => anchorMap,
    pointerDown: (ev) => (st.ready ? interact.pointerDown(ev) : false),
    pointerMove: (ev) => { if (st.ready) interact.pointerMove(ev); },
    pointerUp: (ev, cancelled) => { if (st.ready) interact.pointerUp(ev || {}, !!cancelled); },
    setColorway() {},   // hero pass: black and white only, no colourways (kept for the API)
    setQuality,
    on(name, cb) { (listeners[name] ||= []).push(cb); return () => { listeners[name] = listeners[name].filter((x) => x !== cb); }; },
    stats() {
      return {
        tier, quality, dpr, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, visibleLinks: chain.C.visible,
        textures: 0, textureSlots: 0, envUpdates: env.updates, frameMs: +st.frameMs.toFixed(3),
        geometries: renderer.info.memory.geometries, gpuTextures: renderer.info.memory.textures, phone, blur: !!st.blurred,
      };
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onCtxLost); canvas.removeEventListener('webglcontextrestored', onCtxRestored);
      env.dispose(); if (post) post.dispose();
      for (const m of [...coin.mats.all, coin.mats.glow]) { if (m.map) m.map.dispose(); m.dispose(); }
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const m of mats.all) m.dispose();
      renderer.dispose();
    },
    // debug hooks for the world test page (not part of the page contract)
    _debug: { scene, camera, renderer, rig: () => rig, chain, props, badge, env, st, mats, L: () => L, emblem, coin, ES, interact: () => interact, heroBase, heroAnc },
  };
}

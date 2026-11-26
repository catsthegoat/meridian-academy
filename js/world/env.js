// chain/js/world/env.js: the studio environment (plan §6.2). A tiny emissive scene rendered by a CubeCamera
// into a 256 HalfFloat cube, then PMREM-filtered into ONE reused target. Re-generated only when the theme
// weights change (> 0.04; high tier at most every 3rd frame, low tier in 5 steps per transition).
import {
  Scene, Mesh, BoxGeometry, PlaneGeometry, MeshBasicMaterial, BackSide, DoubleSide, Color,
  WebGLCubeRenderTarget, CubeCamera, HalfFloatType, PMREMGenerator, LinearFilter,
} from 'three';
import { sstep, clamp } from './util.js';

// theme weights as a function of p (plan §5.2): { white, studio, cyan, envI }
export function themeAt(p, out) {
  const ws = sstep(0.15, 0.19, p);            // white -> studio
  const sc = sstep(0.36, 0.45, p);            // studio -> cyan
  out.white = 1 - ws;
  out.cyan = sc * ws;
  out.studio = ws - out.cyan;
  // dimmer between 0.30 and 0.36
  out.envI = 1 - 0.3 * sstep(0.29, 0.31, p) * (1 - sstep(0.34, 0.38, p));
  // no bloom (the bloom pass is skipped, which saves 5 full-screen passes per frame; the user asked for smooth)
  out.bloom = 0;
  return out;
}

const LOOK = {
  // brand pass (Meridian's colours): a navy studio in every section; the section change is carried by the light, so
  // every chrome and glossy object takes it for free (creator's note 8). The names stay for the API:
  // white = the hero (a lavender-white top strip, a violet strip left, a cyan strip right: chrome reads bright silver
  // with violet and cyan edges), studio = the course (bright lavender-white strips: the brightest silver), cyan = the
  // labs and the finale (ice-cyan strips over a violet floor bounce).
  //            box        top strip       left strip      right strip    back (behind camera)  floor bounce   front (behind objects)
  // fix3: + pearl, a narrow bright strip behind the camera, right of centre: the swaying coin face (and the glossy
  // keycap tops) slide across it, so a crisp highlight sweeps over them (critic #2)
  // fix3 (critic #5): the labs look (cyan) is now clearly cyan: the top and left strips are ice-cyan / cyan, the back
  // and front panels cyan-tinted, a violet floor bounce; the chrome reads cyan, not lavender-silver
  white: { box: '#0A1024', top: ['#F2EFFF', 5.5], left: ['#8B5CF6', 3.2], right: ['#22D3EE', 1.8], back: ['#EDE9FE', 0.7], floor: ['#3B2A8A', 0.35], front: ['#C4B5FD', 0.3], pearl: ['#F5F3FF', 4.0] },
  studio: { box: '#0B1226', top: ['#FFFFFF', 5], left: ['#E9E5FF', 3], right: ['#8B5CF6', 1.2], back: ['#EDE9FE', 2.0], floor: ['#6D28D9', 0.25], front: ['#D4D0F0', 0.7], pearl: ['#FFFFFF', 1.5] },
  cyan: { box: '#04101C', top: ['#7FEAFF', 5.5], left: ['#22D3EE', 4.2], right: ['#8B5CF6', 1.4], back: ['#67E8F9', 0.9], floor: ['#5B21B6', 0.7], front: ['#22D3EE', 0.6], pearl: ['#A5F3FC', 1.5] },
};
const _a = new Color(), _b = new Color(), _c = new Color();
function mix3(key, w, out) {
  const A = LOOK.white[key], B = LOOK.studio[key], C = LOOK.cyan[key];
  if (typeof A === 'string') { out.set(A).multiplyScalar(w.white).add(_b.set(B).multiplyScalar(w.studio)).add(_c.set(C).multiplyScalar(w.cyan)); return out; }
  out.set(A[0]).multiplyScalar(A[1] * w.white).add(_b.set(B[0]).multiplyScalar(B[1] * w.studio)).add(_c.set(C[0]).multiplyScalar(C[1] * w.cyan));
  return out;
}

export function createEnv(renderer, tier) {
  const scene = new Scene();
  const basic = (side = DoubleSide) => new MeshBasicMaterial({ color: 0xffffff, side, toneMapped: false, fog: false });
  const box = new Mesh(new BoxGeometry(40, 40, 40), basic(BackSide)); scene.add(box);
  const panels = {};
  const add = (key, geo, pos, rot) => { const m = new Mesh(geo, basic()); m.position.set(...pos); m.rotation.set(...rot); scene.add(m); panels[key] = m; };
  // camera looks down -Z: +Z is behind the viewer (what camera-facing chrome mirrors), -Z is behind the objects
  add('top', new PlaneGeometry(30, 3.2), [0, 15, -2], [Math.PI / 2, 0, 0]);        // long strip overhead
  add('left', new PlaneGeometry(3, 18), [-15, 3, 2], [0, Math.PI / 2, 0.15]);
  add('right', new PlaneGeometry(3, 18), [15, 2, -3], [0, -Math.PI / 2, -0.1]);
  add('back', new PlaneGeometry(22, 9), [-3, 4, 15], [0, Math.PI, 0]);
  add('floor', new PlaneGeometry(34, 34), [0, -15, 0], [-Math.PI / 2, 0, 0]);
  add('front', new PlaneGeometry(14, 5), [6, 6, -15], [0, 0, 0]);
  add('pearl', new PlaneGeometry(1.3, 13), [9.5, 2, 15], [0, Math.PI, 0]);
  // a few thin accent strips so curved chrome shows crisp lines (always white-ish, scaled with the top strip)
  add('accent', new PlaneGeometry(0.6, 22), [-6, 2, 15], [0, Math.PI, 0.5]);

  const cubeRT = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter });
  const cubeCam = new CubeCamera(0.1, 100, cubeRT);
  scene.add(cubeCam);
  const pmrem = new PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  let target = null, updates = 0;
  const last = { white: -1, studio: -1, cyan: -1 }, q = { white: 1, studio: 0, cyan: 0 };
  // perf pass: one regeneration costs ~2-3 ms of GPU and ~1.7 ms of CPU (cube faces + PMREM passes); the high tier
  // now steps 4 % of a transition at a time (was 1 %), at most every 3rd frame (6th at governor step 1), and settles
  // on the exact value once the scroll rests (the > 1e-4 rule below). 25 small steps per transition read as smooth.
  let frameN = 0, lastFrame = -9, minGap = 3;

  function render(w) {
    box.material.color.copy(mix3('box', w, _a));
    for (const k of ['top', 'left', 'right', 'back', 'floor', 'front', 'pearl']) panels[k].material.color.copy(mix3(k, w, _a));
    panels.accent.material.color.setRGB(0.93, 0.91, 1).multiplyScalar(0.8 * w.white + 1.6 * w.studio).add(_b.setRGB(0.55, 0.95, 1).multiplyScalar(1.1 * w.cyan));   // brand: a lavender-white accent line (ice-cyan in the labs)
    cubeCam.update(renderer, scene);
    target = pmrem.fromCubemap(cubeRT.texture, target);
    last.white = w.white; last.studio = w.studio; last.cyan = w.cyan; updates++;
  }
  return {
    get texture() { return target ? target.texture : null; },
    get updates() { return updates; },
    // the governor's step 1 (perf pass): regenerate at most every 3rd (rate 1) or 6th (rate 2) frame on the high tier
    setRate(r) { minGap = r >= 2 ? 6 : 3; },
    // force: regenerate now (used before ready)
    update(w, force = false) {
      frameN++;
      let src = w;
      if (tier === 'low') {
        // 5 fixed steps per transition: quantise the two transition parameters
        const ws = Math.round((w.studio + w.cyan) * 4) / 4, sc = ws > 0 ? Math.round((w.cyan / Math.max(1e-6, w.studio + w.cyan)) * 4) / 4 : 0;
        q.white = 1 - ws; q.cyan = ws * sc; q.studio = ws - q.cyan; src = q;
      }
      const d = Math.max(Math.abs(src.white - last.white), Math.abs(src.studio - last.studio), Math.abs(src.cyan - last.cyan));
      if (force || (tier === 'low' ? d > 1e-4 : d > 0.04 && frameN - lastFrame >= minGap) || (tier !== 'low' && d > 1e-4 && frameN - lastFrame > 20)) {
        render(src); lastFrame = frameN; return true;
      }
      return false;
    },
    dispose() { cubeRT.dispose(); if (target) target.dispose(); pmrem.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); },
  };
}
export { clamp };

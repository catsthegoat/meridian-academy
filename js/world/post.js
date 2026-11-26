// chain/js/world/post.js: the high tier's motion blur, rebuilt for speed (perf pass).
// The world normally renders STRAIGHT to the canvas (the context's own MSAA; tone mapping and sRGB in the material
// shaders): no composer, no half-float MSAA target, no output pass. Measured on the user's laptop GPU (Apple A18 Pro,
// 1440 x 852 CSS px at DPR 1.5): the old composer chain (4x MSAA half-float target + depth texture + depth-aware blur
// at full resolution + OutputPass) took 18 to 24 ms of GPU per frame at rest and 32 to 37 ms while moving; the scene
// itself draws in 1 to 4 ms.
// Motion blur now runs ONLY while the camera moves fast (on-screen speed at the text depth above 5 CSS px per 60 Hz
// frame, off below 3.5: slow scrolls and the ease-out stay sharp), at HALF resolution:
//   A. the scene renders into a half-resolution RGBA8 target with a depth texture. The target is flagged
//      isXRRenderTarget with an sRGB texture colour space but RGBA8 storage, so three uses the SAME shader variants as
//      for the canvas (ACES + sRGB in the shader): nothing new compiles mid-scroll and 8 bits are enough;
//   B. one half-resolution pass smears it along each pixel's own camera velocity (from its depth; the camera never
//      rotates), 4 to 8 taps, plus 2 neighbour depth reads on each side so near objects smear past their silhouettes;
//   C. a bilinear upsample into the canvas.
// All alpha-safe (premultiplied averages), so the canvas stays transparent over the DOM.
import {
  WebGLRenderTarget, Vector2, Vector3, DepthTexture, UnsignedIntType, UnsignedByteType, SRGBColorSpace, ShaderMaterial,
  LinearFilter, NoBlending,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLUR_FS = `#include <packing>
  uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec3 uDc; uniform float uFpx; uniform vec2 uRes;
  uniform float uNear; uniform float uFar; uniform float uGain; uniform float uCap; uniform vec2 uDir; varying vec2 vUv;
  // blur vector in target pixels for the pixel at uv (screen y up); uFpx and uCap are in target pixels
  vec2 velAt(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    if (d >= 0.99999) return vec2(0.0);
    float dr = -perspectiveDepthToViewZ(d, uNear, uFar);
    vec2 q = (uv - 0.5) * uRes;
    float dn = max(0.05, dr + uDc.z);
    vec2 v = ((q * dr - uFpx * uDc.xy) / dn - q) * uGain;
    float l = length(v);
    return l > uCap ? v * (uCap / l) : v;
  }
  void main() {
    vec2 v = velAt(vUv);
    float lv = length(v);
    // two neighbours each way along the travel whose blur reaches this pixel (near objects smear past their edges)
    for (int i = 1; i <= 2; i++) {
      float s = float(i) * 0.25 * uCap;
      vec2 o = uDir * s / uRes;
      vec2 va = velAt(vUv + o), vb = velAt(vUv - o);
      float la = length(va), lb = length(vb);
      if (la * 0.5 >= s && la > lv) { v = va; lv = la; }
      if (lb * 0.5 >= s && lb > lv) { v = vb; lv = lb; }
    }
    if (lv < 0.75) { gl_FragColor = texture2D(tColor, vUv); return; }
    vec2 st = v / uRes;
    float n = clamp(floor(lv / 3.0) + 4.0, 4.0, 8.0);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 8; i++) { if (float(i) >= n) break; float t = float(i) / (n - 1.0) - 0.5; acc += texture2D(tColor, vUv + st * t); }
    gl_FragColor = acc / n;   // premultiplied RGBA average: alpha-correct
  }`;
const COPY_FS = 'uniform sampler2D tColor; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); }';

export const BLUR_SCALE = 0.5;   // blur targets at half the canvas resolution
const ON_PX = 5, OFF_PX = 3.5;   // on-screen speed (CSS px per 60 Hz frame, at the text depth D) to start / stop blurring

export function createPost(renderer, scene, camera, { blur = true, fxaa = false } = {}) {
  const mkRT = (depth, depthTex = depth) => {
    const t = new WebGLRenderTarget(2, 2, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: depth, stencilBuffer: false });
    t.texture.colorSpace = SRGBColorSpace; t.texture.internalFormat = 'RGBA8'; t.texture.generateMipmaps = false;
    if (depth) t.isXRRenderTarget = true;   // canvas shader variants (see top)
    if (depthTex) t.depthTexture = new DepthTexture(2, 2, UnsignedIntType);
    return t;
  };
  const rtScene = mkRT(true), rtBlur = mkRT(false);
  // FXAA path (no MSAA on the canvas): the scene into a full-resolution RGBA8 target, then FXAA (premultiplied-alpha
  // aware, three's FXAAShader) into the canvas
  const rtFull = fxaa ? mkRT(true, false) : null;
  const fxMat = fxaa ? new ShaderMaterial({ name: 'FXAA', vertexShader: FXAAShader.vertexShader, fragmentShader: FXAAShader.fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, uniforms: { tDiffuse: { value: rtFull.texture }, resolution: { value: new Vector2(1, 1) } } }) : null;
  const fsFx = fxaa ? new FullScreenQuad(fxMat) : null;
  const blurMat = new ShaderMaterial({
    name: 'MotionBlurHalf', vertexShader: VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
    uniforms: {
      tColor: { value: rtScene.texture }, tDepth: { value: rtScene.depthTexture }, uDc: { value: new Vector3() }, uFpx: { value: 1000 },
      uRes: { value: new Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 400 }, uGain: { value: 0.8 }, uCap: { value: 28 }, uDir: { value: new Vector2(1, 0) },
    },
  });
  const copyMat = new ShaderMaterial({ name: 'MotionBlurUp', vertexShader: VS, fragmentShader: COPY_FS, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, uniforms: { tColor: { value: rtBlur.texture } } });
  const fsBlur = new FullScreenQuad(blurMat), fsCopy = new FullScreenQuad(copyMat);
  const st = { on: false, allowed: blur, w: 2, h: 2 };
  const U = blurMat.uniforms;
  return {
    get active() { return st.on; },
    setSize(w, h, dpr) {
      const tw = Math.max(2, Math.round(w * dpr * BLUR_SCALE)), th = Math.max(2, Math.round(h * dpr * BLUR_SCALE));
      st.w = tw; st.h = th; rtScene.setSize(tw, th); rtBlur.setSize(tw, th); U.uRes.value.set(tw, th);
      if (rtFull) { const fw = Math.max(2, Math.round(w * dpr)), fh = Math.max(2, Math.round(h * dpr)); rtFull.setSize(fw, fh); fxMat.uniforms.resolution.value.set(1 / fw, 1 / fh); }
    },
    // dc = the camera's move per 60 Hz frame (world units), fpxCss = focal length in CSS px, w = CSS width,
    // dir = the travel direction on screen (unit, y up), D = the text depth. Returns true when this frame blurs.
    set(dc, fpxCss, w, dir, near, far, gain, capCss, D) {
      const speed = gain * fpxCss * Math.hypot(dc.x, dc.y) / D;   // CSS px per frame at depth D
      st.on = st.allowed && (st.on ? speed > OFF_PX : speed > ON_PX);
      if (st.on) {
        const k = st.w / w;   // target px per CSS px
        U.uDc.value.set(dc.x, dc.y, dc.z); U.uFpx.value = fpxCss * k; U.uNear.value = near; U.uFar.value = far;
        U.uGain.value = gain; U.uCap.value = capCss * (w / 1600) * k; U.uDir.value.set(dir.x, dir.y);
      }
      return st.on;
    },
    fxaa: !!fxaa,
    // a still or slow frame: straight to the canvas (MSAA context), or through FXAA
    renderPlain() {
      if (!rtFull) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(rtFull); renderer.render(scene, camera);
      renderer.setRenderTarget(null); fsFx.render(renderer);
    },
    render() {
      renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
      renderer.setRenderTarget(rtBlur); fsBlur.render(renderer);
      renderer.setRenderTarget(null); fsCopy.render(renderer);
    },
    // the blur is never switched off by the governor (a blurred frame costs less than a sharp one); kept for the API
    quality() {},
    // allocate the targets and compile the passes once at load (the next frame overwrites the canvas)
    prewarm() { if (st.allowed) this.render(); this.renderPlain(); },
    dispose() { rtScene.dispose(); rtBlur.dispose(); blurMat.dispose(); copyMat.dispose(); fsBlur.dispose(); fsCopy.dispose(); if (rtFull) { rtFull.dispose(); fxMat.dispose(); fsFx.dispose(); } },
  };
}

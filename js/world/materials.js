// chain/js/world/materials.js: every material of the world (plan §6.2), built per tier, themed per frame.
import { MeshStandardMaterial, MeshPhysicalMaterial, Color } from 'three';

// brand pass (Meridian's colours, content/raw/brand/TOKENS.md): chrome is a bright lavender-tinted silver that mirrors
// the navy studio (env.js: lavender / violet / cyan strips), glossy parts are navy, lavender-white and violet.
const CHROME = new Color('#ECEAF7'), CHROME_CYAN = new Color('#A8EEFF'),   // fix3 (critic #5): a clearly cyan chrome in the labs
  CYAN = new Color('#22D3EE'), WHITE = new Color('#ffffff');
const GLOW_V = new Color('#8B5CF6'), GLOW_C = new Color('#22D3EE');

export function createMaterials(tier) {
  const hi = tier === 'high';
  const P = (o) => (hi ? new MeshPhysicalMaterial(o) : new MeshStandardMaterial(stripPhysical(o)));
  const m = {};
  // chain + hanging chains + charm (the creator's recipe: metalness 1, roughness 0.2, env map)
  m.chrome = new MeshStandardMaterial({ color: CHROME.clone(), metalness: 1, roughness: 0.2, envMapIntensity: 1, emissive: GLOW_V.clone(), emissiveIntensity: 0 });
  m.charm = new MeshStandardMaterial({ color: CHROME.clone(), metalness: 1, roughness: 0.16, envMapIntensity: 1.1, emissive: GLOW_V.clone(), emissiveIntensity: 0 });
  // fix r2: no keycaps, no card slabs, no spiky emblem any more (the hero is the logo coin, emblem.js, with its own
  // materials): only the chain, the charm / hanger chrome and the badge
  m.badgeBody = P({ color: new Color('#0E1428'), roughness: 0.25, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new Color('#ffffff'), emissiveIntensity: 0.0 });
  // fix3 (critic #13): a crisp cyan rim along every edge of the black body (a fresnel term: the sides and bevels, seen
  // edge-on, light up; the flat back stays black)
  m.badgeBody.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fr = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0); totalEmissiveRadiance += vec3(0.13, 0.83, 0.93) * (pow(fr, 3.0) * 1.6); }`);
  };
  m.badgeBody.customProgramCacheKey = () => 'badgeRim';
  m.badgeTab = P({ color: new Color('#A78BFA'), roughness: 0.35, clearcoat: 1, emissive: new Color('#A78BFA'), emissiveIntensity: 0.3 });   // a lavender tab
  // the badge hanger: lavender chrome (it picks up the env), not the chain material
  m.hanger = new MeshStandardMaterial({ color: new Color('#E2DFF4'), metalness: 1, roughness: 0.2, envMapIntensity: 1.4 });
  m.all = Object.values(m).filter((x) => x && x.isMaterial);
  for (const x of m.all) x.userData.baseEnvI = x.envMapIntensity;
  return m;
}
function stripPhysical(o) { const r = { ...o }; delete r.clearcoat; delete r.clearcoatRoughness; return r; }

// per-frame theme: th = { white, studio, cyan, envI }
const _c = new Color();
export function applyTheme(m, th, tier) {
  const e = th.envI;
  for (const x of m.all) x.envMapIntensity = x.userData.baseEnvI * e;
  // chain chrome (brand pass): bright lavender-silver on navy in every section, brightest in the course studio; in the
  // labs and the finale it turns ice-cyan with a faint cyan self-glow (the reference's glowing chain), in the hero a
  // faint violet one. No bloom pass: the glow is the emissive alone.
  m.chrome.roughness = 0.18 * th.white + 0.2 * (th.studio + th.cyan);
  m.chrome.envMapIntensity = e * (1.3 * th.white + 2.0 * th.studio + 1.6 * th.cyan);
  m.chrome.color.copy(CHROME).lerp(CHROME_CYAN, th.cyan);
  m.chrome.emissive.copy(GLOW_V).lerp(GLOW_C, th.cyan);
  m.chrome.emissiveIntensity = 0.035 * th.white + 0.16 * th.cyan;
  m.charm.color.copy(m.chrome.color);
  m.charm.emissive.copy(m.chrome.emissive);
  m.charm.emissiveIntensity = m.chrome.emissiveIntensity;
  m.badgeBody.emissiveIntensity = 0;
}
export { CYAN, WHITE, CHROME };

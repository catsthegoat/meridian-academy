// chain/js/world/layout.js: station-relative placement tables (build-plan §6.3) and the chain keys (§6.4).
// Every object: centre seen at screen (x %, y %) when the camera sits at station ps, at depth k·D, w vw wide there.
export const STATIONS = { S0: 0, S1: 0.146, S2: 0.246, S3: 0.391, S4: 0.486, S5: 0.611, S6: 0.730, S7: 0.868, S8: 1 };

// fix r2 (the user: "i dont like the photo you added"): no card pictures in the journey any more; the info blocks that
// replace them are DOM planes (index.template.html .ib, journey.js). Kept for the API: no captioned cards.
export const CAPTIONED = [];

// ---- desktop (aRef 16/9) ----
export const DESKTOP = {
  aRef: 16 / 9,
  hero: {
    // fix r2 (the user: "make the middle not too big just the logo of the circle with the arrow", "remove the keys"):
    // the centrepiece is ONLY the 3D logo coin (emblem.js), d = 12 % of the width (192 px at 1600: the ring was 34.8 vw),
    // seen at (x, y) at depth k x D (in front of the text), rising from `rise` % of the height lower in its intro.
    // ring = no object any more: the virtual circle the hero chain strands are drawn round (CHAIN_KEYS, phoneKey) and the
    // hero anchor the coin glides off with during the exit.
    ring: { ps: 0, x: 51, y: 43.5, w: 34.8, k: 1 },
    emblem: { ps: 0, x: 51, y: 43.5, d: 12, k: 0.6, rise: 14 },
  },
  cards: [],
  // hero pass (calm): one prop left, the hanging Meridian logo coin of S4 (the keycap bull, the keycap blocks, the lone
  // keycap and the maroon glow are gone). Its chain runs up past the top edge at every scroll position (props.js).
  // w = the coin's diameter.
  props: {
    CHARM1: { ps: 0.486, x: 12, y: 52, w: 8.5, k: 0.6, topX: 11 },
  },
  badge: { ps: 1.0, x: 69.8, y: 46.5, w: 28.4, k: 1.05 },
};

// ---- phone (aRef 390/844) ----
export const PHONE = {
  aRef: 390 / 844,
  hero: phoneHero(390, 844),
  cards: [],
  props: {
    CHARM1: { ps: 0.486, x: 22, y: 40, w: 17, k: 0.6, topX: 21 },
  },
  badge: { ps: 1.0, x: 66, y: 27, w: 40, k: 1.05 },   // integration: badge above the CTA text, so its hanger crosses no copy
};

// hero pass: the phone hero is laid out for the LIVE viewport (390 x 844, 375 x 667, 430 x 932 ...). The copy is
// stacked in units u in css/chain.css (phone hero block; fix r2: the type is about 15 % smaller): it ends at
// t0 + 79.5 u (t0 = 56 px + 4.5 u; short phones, w/h >= 0.5: t0 + 76.5) and the stats start at 92 cqh - 33 u
// (the wordmark's cap top is about 92 cqh - 11.3 cqw); short phones have no stats row. The coin (fix r2: the logo coin
// alone, 26 to 36 % of the width) floats in the band between, so the 3D never sits on the buttons or the stats; the
// virtual ring (the circle the hero chain strands are drawn round) fills the band as the old ring did.
// Keep these numbers in step with the CSS. Values are % of the live width (x, w, spans) and height (y).
// fix3 (critic #3): wider portrait screens (tablets, w > 700) use the capped unit u = min(1 cqw, .4621 cqh) of the CSS
// (a phone's proportions, so no "short" variant)
export function phoneHero(w, h) {
  const cw = w / 100, tab = w > 700, u = tab ? Math.min(cw, 0.004621 * h) : cw, t0 = 56 + 4.5 * u, short = !tab && w / h >= 0.5;
  const top = t0 + (short ? 79 : 82) * u, bot = short ? 0.92 * h - 12 * cw : 0.92 * h - 11.3 * cw - 23.7 * u, band = Math.max(0, bot - top);
  const d = tab ? Math.min(0.66 * w, Math.max(0.3 * w, band - 8)) : Math.min(0.66 * w, Math.max(0.42 * w, band)), cy = (top + bot) / 2;
  const coin = Math.min(0.3 * w, Math.max(0.24 * w, 0.55 * band));   // fix r2: the logo alone, 30 % of the width at most
  const ringW = (d / w) * 100, ringY = (cy / h) * 100;
  return {
    aRef: w / h, bandTop: (top / h) * 100, bandBot: (bot / h) * 100,
    ring: { ps: 0, x: 50, y: ringY, w: ringW, k: 1 },
    emblem: { ps: 0, x: 50, y: ringY, d: (coin / w) * 100, k: 0.6, rise: 9 },
  };
}

export const isPhone = (w, h) => w / h <= 0.8 || w <= 700;
// fix3 (critic #3): the desktop hero is sized from min(width / 1600, height / 900): narrower than 16:9 (1204 x 753,
// 1024 x 768 ...) it scales with the width like the copy (cqw), so the ring never reaches the buttons or the headline
const deskCache = new Map();
export const layoutFor = (w, h) => {
  if (!isPhone(w, h)) {
    const a = Math.min(w / h, 16 / 9);
    if (a >= 16 / 9 - 1e-6) return DESKTOP;
    const key = a.toFixed(4);
    if (!deskCache.has(key)) {
      // the narrower, the more room right of the copy (the stats column stays at 78 vw) and below the ring: it slides
      // right and down a little (1024 x 768: centre (54.5 %, 47 %)), so its bottom keys still reach the wordmark
      const t = Math.min(1, (16 / 9 - a) / (16 / 9 - 4 / 3)), dx = 3.5 * t, dy = 3.5 * t, H0 = DESKTOP.hero;
      const L = Object.create(DESKTOP);
      L.hero = { ...H0, aRef: a, ring: { ...H0.ring, x: H0.ring.x + dx, y: H0.ring.y + dy }, emblem: { ...H0.emblem, x: H0.emblem.x + dx, y: H0.emblem.y + dy } };
      deskCache.set(key, L);
    }
    return deskCache.get(key);
  }
  const L = Object.create(PHONE); L.hero = phoneHero(w, h); return L;
};

// ---- the chain path keys (plan §6.4). Each key: [q, x %, y %, k, label?]: the world point
// cam(q) + offset(x, y, k), i.e. rig.place(q, x/100, y/100, k) with the LIVE aspect.
// A run of keys sharing (x, y, k) with increasing q is a travel-parallel (TL) stretch: it stays put on screen
// while the camera rides along it. 'TL' rows expand to such runs: ['TL', q0, q1, steps, x, y, k].
export const CHAIN_KEYS = [
  // hero free end (top-left hook), right of the nav logo (it used to cover "Academy")
  [0, 23, 5, 1.0, 'A0'], [0, 26, 9, 0.97], [0, 29.5, 6, 0.95],
  // strand A (fix r2: "chains crossing the hero behind / around it, never through it"): it used to pass straight
  // behind the coin's centre, which read as the coin threaded on the chain. Now it arcs AROUND the coin's upper right,
  // its centre line at least 2 coin radii from the coin's centre (200 px at 1600 x 900; the coin is 192 px across),
  // behind the coin's depth (k 0.76 to 0.8 vs 0.6), so no link ever overlaps the coin or its glow at any moment
  // (intro rise, idle float and sway, pointer lean, grab spin, exit); then down past the paragraph's left side to the
  // right edge
  [0, 36, 13, 0.88], [0, 45, 19.5, 0.8], [0, 55, 22.5, 0.76, 'Amid'], [0, 63.5, 30, 0.76], [0, 67.5, 42, 0.8], [0, 72, 55, 0.86], [0, 84, 64, 0.92], [0, 102, 69, 0.96, 'A1'],
  // off-screen loop: down past the bottom-right corner, NEAR the camera (near things leave the view fast and
  // drop below it as they approach), then back under the screen to the bottom-left corner
  [0, 110, 92, 0.62], [0, 85, 128, 0.4], [0, 25, 138, 0.45], [0, -12, 126, 0.7], [0, -9, 112, 0.92],
  // strand B: bottom-left corner, peak, then in front of the wordmark to the right edge. Hero pass: it passes under
  // the (smaller) ring and nearer the camera where it overlaps the ring's lower keys, so it never cuts through them
  [0, 3, 97, 0.95, 'B0'], [0, 12, 74, 0.95], [0, 24, 62, 0.92], [0, 36, 70, 0.8], [0, 52, 76, 0.78], [0, 72, 74, 0.82], [0, 100, 64, 1.0, 'BJ'],
  // B2 run: travel-parallel through J, stays put on screen through the white section
  ['TL', 0.025, 0.15, 6, 100, 64, 1.0],
  // B2 -> B3: the same screen line, coming nearer. Integration: a gentle 30 deg approach over q 0.15 -> 0.24 instead of
  // the plan's S-bend (0.175 / 0.195 keys), which folded toward the camera and bunched the links into a knot at p 0.19-0.22
  // hero pass: lifted on desktop too, so at S2 the silver run passes above the course rows (it crossed part 01's
  // title and arrow); the course card that used to sit there is gone
  [0.18, 88, 55, 0.8], [0.21, 70, 45, 0.6],
  // B3 near silver run (TL through (50, 37, 0.45); integration: k 0.38 -> 0.45, links were 25 % larger than f0287)
  ['TL', 0.24, 0.265, 3, 50, 37, 0.45],
  // fix2 (critic #4): the sweep, fitted to the reference centre lines f0296..f0338 (scratchpad fit5): the studio run
  // tips down into one straight diagonal (0, 40) -> (100, 80) at p 0.281, sinks under the camera, close and huge,
  // along the bottom (p 0.31), then rises away to the right into a near hump (p 0.35 .. 0.37) and the S3 wave
  [0.278, 62.1, 59.8, 0.199], [0.29, 104.8, 91.7, 0.211], [0.302, 97.8, 94.8, 0.272], [0.314, 89.3, 83.8, 0.445],
  [0.33, 93.1, 59.0, 0.723], [0.348, 65.8, 51.7, 0.864], [0.366, 45.5, 44.5, 0.696],
  [0.378, 40, 42, 0.7], [0.391, 30, 38, 0.82],   // world x keeps rising here, so no end-on curl at S3
  // B4 wave behind L01
  [0.391, 44, 51, 0.92], [0.391, 79, 68, 0.92], [0.391, 100, 58, 0.9], [0.391, 115, 50, 0.9],
  // up out of the top, then the S4 cyan run comes down from above the top edge
  // integration: the wave holds across the middle until about p 0.44 and rises out of the top near x 30 % by 0.468 (f0352..f0360)
  [0.425, 80, 45, 0.85], [0.455, 55, -25, 0.7], [0.486, 24, -14, 0.46],
  [0.486, 28, 7, 0.46], [0.486, 31, 12, 0.48],   // integration: entry links at the S4 size (k 0.35 made one huge ring at the top) [0.486, 60, 18, 0.5], [0.486, 100, 29, 0.52], [0.486, 118, 33, 0.6],
  // top sweep
  [0.55, 0, 4, 0.4], [0.55, 50, 12, 0.42], [0.55, 100, 28, 0.55],   // integration: lower, like f0390..f0394
  // S5 diagonal (behind L03)
  // hero pass: the right half runs lower, under the L03 caption instead of through it
  [0.611, 29, 50, 0.9],   // fix: the (0, 30) and (15, 40) keys doubled the path straight back into the depth (an end-on knot at p 0.55-0.57)
  [0.611, 45, 58, 0.85], [0.611, 62, 73, 0.9], [0.611, 86, 92, 0.95], [0.611, 110, 100, 1.0],
  // S6 middle, rising right
  [0.73, 0, 64, 0.7], [0.73, 50, 55, 0.75], [0.73, 100, 47, 0.8], [0.73, 115, 45, 0.85],
  // S7 wave, upper third
  [0.868, 0, 15, 0.62], [0.868, 20, 22, 0.7], [0.868, 45, 34, 0.85], [0.868, 62, 37, 0.95], [0.868, 100, 30, 1.15], [0.868, 118, -12, 1.0],
  // up and away past the top-right corner (later stations sit lower, so keep it right of the screen), then the top sweep
  [0.9, 120, -40, 0.7], [0.93, -12, 1, 0.75], [0.93, 50, 3, 0.8], [0.93, 100, 6, 0.85],
  // end, out of view at S8
  [1.0, 20, -15, 0.7], [1.0, 100, -25, 0.9], [1.0, 140, -30, 1.0],
];
// phones: the hero strands wrap the phone ring the way they wrap the desktop ring (hero pass: mapped relative to the
// live phone ring, so they keep their clearance and stay inside the band between the copy and the stats)
// fix2 (critic #17): on phones strand B runs below the stats row, in front of the wordmark, and only rises right of
// the stats to meet the white run (PHONE_B: y as a fraction from the stats' top (0) to the wordmark baseline (1))
// fix3 (critic #14): a diagonal across the wordmark (bottom left to its cap tops at the right edge), so MERIDIAN stays
// readable (it ran along the middle of the word); it stays below the stats' captions (fraction 0.47)
const PHONE_B = { '3,97': 1.02, '12,74': 0.97, '24,62': 0.93, '36,70': 0.88, '52,76': 0.82, '72,74': 0.75, '100,64': 0.62 };
// fix r2: on phones strand A has its own keys, relative to the logo coin (units of the coin's radius from its centre):
// it enters from the left edge just under the buttons and arcs over the coin's upper right, 1.65 radii or more from
// its centre (the glow ends at 1.12), then runs down to the right edge, like the desktop arc. [x, y, k] per desktop key.
const PHONE_A = {
  '23,5': [-4.1, -1.79, 0.9], '26,9': [-3.6, -1.8, 0.88], '29.5,6': [-2.93, -1.82, 0.86], '36,13': [-2.13, -1.84, 0.84],
  '45,19.5': [-1.2, -1.8, 0.8], '55,22.5': [-0.13, -1.7, 0.76], '63.5,30': [0.93, -1.38, 0.76], '67.5,42': [1.73, -0.7, 0.8],
  '72,55': [2.4, 0.26, 0.86], '84,64': [3.0, 1.13, 0.92], '102,69': [3.87, 1.85, 0.96],
};
export function phoneKey(q, x, y, k, H) {
  if (q === 0 && H && H.emblem) {
    const a = PHONE_A[x + ',' + y];
    if (a) {
      const Rw = H.emblem.d / 2, Rh = Rw * H.aRef;   // the coin's radius in % of the width and of the height
      return [q, H.emblem.x + a[0] * Rw, Math.max(H.bandTop + 1.5, H.emblem.y + a[1] * Rh), a[2]];
    }
  }
  if (q === 0 && H) {
    const sx = (H.ring.w / 2) / 17.4, sy = (H.ring.w / 2) * H.aRef / 30.93;   // desktop ring radius: 17.4 % W, 30.93 % H
    const Y0 = 43.5, X0 = 51;   // fix3: the desktop ring centre (strand A's keys are relative to it)
    const b = PHONE_B[x + ',' + y];
    if (b != null) return [q, 50 + (x - 50) * Math.min(1.05, sx), H.bandBot + b * (92 - H.bandBot), k];
    return [q, 50 + (x - X0) * sx, Math.max(H.bandTop + 3, H.ring.y + (y - Y0) * sy), k];   // hero pass: the hook stays under the buttons
  }
  // brand pass: the course card is gone, so on phones the B3 silver run rises into its empty band above the rows
  // (y 26 %; it used to pass at 37 %, over the first row)
  if (q >= 0.18 && q <= 0.29) return [q, x, y === 55 ? 52 : y === 45 ? 38 : y === 37 ? 26 : y, k];   // (keys = the desktop y, hero pass)
  // fix r2 (info blocks): on phones the white run of S1 passes higher (y 52 %, it ran along 64 %) so it stays clear of
  // info block 1 under it (css .ib1, 64 to 90 % of the height), and the S5 diagonal passes 16 % lower so info block 2
  // fits above it at the top of the screen (css .ib2 on phones)
  if (q >= 0.025 && q <= 0.15 && y === 64) return [q, x, 52, k];
  if (q === 0.611) return [q, x, Math.min(118, y + 16), k];
  // fix r2 (critic #14): on phones the labs chain no longer climbs out of the top and comes back down beside the charm's
  // chain (on a narrow screen that read as three strands hanging from the top): it stays just under the nav, one chain
  if (q === 0.455 && y === -25) return [q, x, 14, k];
  if (q === 0.486 && y === -14) return [q, x, 11, k];
  return [q, x, y, k];
}

// fix2 (critic #3): the visible link size per section, as a multiplier of the base link length, a smooth function of
// the station q of the path point (reference: hero about 4.5 vw, white run about 5 vw, studio about 12 vw, sweeps
// 15 to 19 vw, cyan S4 to S6 about 5.5 to 6 vw)
export const LINK_MULT = [
  [0, 1], [0.012, 1], [0.07, 0.74], [0.16, 0.74], [0.215, 0.95], [0.24, 1.05], [0.265, 1.05], [0.285, 0.75], [0.33, 0.8],
  [0.365, 1.0], [0.391, 1.0], [0.43, 0.8], [0.47, 0.64], [0.5, 0.64], [0.55, 1.35], [0.585, 0.8], [0.64, 0.8], [0.7, 0.68],
  [0.76, 0.68], [0.84, 0.75], [1, 0.75],
];
export function linkMult(q) {
  const K = LINK_MULT;
  if (q <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) {
    if (q <= K[i][0]) { const t = (q - K[i - 1][0]) / (K[i][0] - K[i - 1][0]), u = t * t * (3 - 2 * t); return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * u; }
  }
  return K[K.length - 1][1];
}

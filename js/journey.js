// chain/js/journey.js  (page lane)
// Everything on the DOM side that is a function of the journey progress p: the scrubbed master timeline
// (background, HUD fades, progress bar), the threshold classes (nav ink, pill, active link, counter), the
// placement of the DOM planes from the world camera and the wordmark fit.
// fix r2 (the user: "the text is glitching"): no speed echo any more. Text only moves with its plane (and the intro's
// plain rises and fades), so it never doubles or flickers, however fast the scroll. No card captions either (no cards).

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const PARK = 'translate3d(-400vw, 0, 0)';
// the background canvas runs at 1 / BG_DIV of the stage in CSS px (perf pass): fine enough that the gradient dither
// stays invisible once scaled up, 16 to 36 times fewer pixels than the CSS gradients it replaces
const BG_DIV = 2;

// ---------------------------------------------------------------- colour helpers (OKLab interpolation)
const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255); };
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function rgbToLab([r, g, b]) {
  r = toLin(r); g = toLin(g); b = toLin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function labToCss([L, A, B], alpha = 1) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((c) => Math.round(clamp(toSrgb(clamp(c, 0, 1)), 0, 1) * 255));
  return alpha >= 0.999 ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
}
const mixLab = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// allocation-free versions for the per-frame background (perf pass): OKLab mix -> 0..255 sRGB into out[o..o+2]
function labMixToRgb(a, b, t, out, o) {
  const L = a[0] + (b[0] - a[0]) * t, A = a[1] + (b[1] - a[1]) * t, B = a[2] + (b[2] - a[2]) * t;
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  out[o] = Math.round(clamp(toSrgb(clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, 0, 1)), 0, 1) * 255);
  out[o + 1] = Math.round(clamp(toSrgb(clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, 0, 1)), 0, 1) * 255);
  out[o + 2] = Math.round(clamp(toSrgb(clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s, 0, 1)), 0, 1) * 255);
}

// ---------------------------------------------------------------- background keyframes (build-plan 5.1)
// [p, top, mid, bottom, glowA {c, x, y, r} | null, glowB | null]; r in vmax
const BG_KEYS = [
  // brand pass: Meridian's navy everywhere (academy.meridianterminal.org); the section change is carried by the light:
  // the hero has the login page's soft violet glow top-left and a teal-navy glow right, the course a lavender glow
  // behind the statement, the labs a violet floor glow and a cyan glow, the finale a violet glow behind the CTA and a
  // cyan one at the badge.
  [0.00, '#10173A', '#0F172A', '#0B1222', { c: '#2E2370', x: 10, y: 0, r: 70 }, { c: '#0E2A3A', x: 96, y: 55, r: 55 }],
  [0.15, '#10173A', '#0F172A', '#0B1222', { c: '#2E2370', x: 10, y: 0, r: 70 }, { c: '#0E2A3A', x: 96, y: 55, r: 55 }],
  [0.19, '#0B1222', '#0E1530', '#121A3A', { c: '#2A2366', x: 16, y: 44, r: 45 }, { c: '#0D2433', x: 90, y: 90, r: 50 }],
  [0.30, '#0B1222', '#0E1530', '#111938', { c: '#272163', x: 16, y: 44, r: 40 }, { c: '#0D2433', x: 90, y: 90, r: 45 }],
  [0.34, '#080D1A', '#090F1F', '#0B1222', null, { c: '#24125A', x: 50, y: 114, r: 40 }],
  [0.42, '#080D1A', '#090F1F', '#0C1326', null, { c: '#2A1466', x: 50, y: 112, r: 45 }],
  [0.50, '#080D1A', '#0A1124', '#0E1630', null, { c: '#311A74', x: 50, y: 108, r: 70 }],
  [0.60, '#080D1A', '#0B1226', '#0F1732', { c: '#0B3344', x: 30, y: 35, r: 30 }, { c: '#311A74', x: 50, y: 105, r: 75 }],
  [0.75, '#080D1A', '#0B1226', '#0F1732', { c: '#0B3344', x: 30, y: 35, r: 30 }, { c: '#311A74', x: 50, y: 105, r: 75 }],
  [0.87, '#0A0F22', '#0E1430', '#121A3A', { c: '#0C3446', x: 75, y: 30, r: 40 }, { c: '#3B1C86', x: 35, y: 85, r: 66 }],
  [1.00, '#0A0F22', '#0E1430', '#121A3A', { c: '#0C3446', x: 75, y: 30, r: 40 }, { c: '#3B1C86', x: 35, y: 85, r: 66 }],
];
function prepGlows(idx) {
  // a missing glow fades out in place: it takes colour, position and radius from the nearest key that has one
  return BG_KEYS.map((k, i) => {
    let g = k[idx], a = 1;
    if (!g) {
      a = 0;
      for (let d = 1; d < BG_KEYS.length && !g; d++) g = (BG_KEYS[i + d] && BG_KEYS[i + d][idx]) || (BG_KEYS[i - d] && BG_KEYS[i - d][idx]);
      g = g || { c: '#000000', x: 50, y: 50, r: 50 };
    }
    return { lab: rgbToLab(hex(g.c)), a, x: g.x, y: g.y, r: g.r };
  });
}
const BG = BG_KEYS.map((k) => ({ p: k[0], top: rgbToLab(hex(k[1])), mid: rgbToLab(hex(k[2])), bot: rgbToLab(hex(k[3])) }));
const GA = prepGlows(4), GB = prepGlows(5);
// numeric background at p into N (Float64Array(23)): top rgb 0-2, mid 3-5, bot 6-8, glow A rgb a x y r 9-15, glow B 16-22
export function bgNumAt(p, N) {
  let i = 0; while (i < BG.length - 2 && p > BG[i + 1].p) i++;
  const a = BG[i], b = BG[i + 1], t = clamp((p - a.p) / (b.p - a.p || 1), 0, 1);
  labMixToRgb(a.top, b.top, t, N, 0); labMixToRgb(a.mid, b.mid, t, N, 3); labMixToRgb(a.bot, b.bot, t, N, 6);
  for (let g = 0; g < 2; g++) {
    const G = g ? GB : GA, x = G[i], y = G[i + 1], o = 9 + 7 * g;
    labMixToRgb(x.lab, y.lab, t, N, o);
    N[o + 3] = x.a + (y.a - x.a) * t; N[o + 4] = x.x + (y.x - x.x) * t; N[o + 5] = x.y + (y.y - x.y) * t; N[o + 6] = x.r + (y.r - x.r) * t;
  }
  return N;
}
export function bgAt(p) {
  let i = 0; while (i < BG.length - 2 && p > BG[i + 1].p) i++;
  const a = BG[i], b = BG[i + 1], t = clamp((p - a.p) / (b.p - a.p || 1), 0, 1);
  const g = (G) => { const x = G[i], y = G[i + 1]; return { c: labToCss(mixLab(x.lab, y.lab, t), x.a + (y.a - x.a) * t), x: x.x + (y.x - x.x) * t, y: x.y + (y.y - x.y) * t, r: x.r + (y.r - x.r) * t }; };
  return { top: labToCss(mixLab(a.top, b.top, t)), mid: labToCss(mixLab(a.mid, b.mid, t)), bot: labToCss(mixLab(a.bot, b.bot, t)), ga: g(GA), gb: g(GB) };
}

// ---------------------------------------------------------------- hysteresis bands (build-plan 5.3)
const HYST = 0.002;
function band(p, cur, edges) {
  let up = 0, dn = 0;
  for (const e of edges) { if (p >= e + HYST) up++; if (p >= e - HYST) dn++; }
  if (cur == null) { let i = 0; for (const e of edges) if (p >= e) i++; return i; }
  return cur < up ? up : cur > dn ? dn : cur;
}

export function createJourney({ gsap, stage, flags }) {
  const body = document.body;
  const bgEl = document.getElementById('bg');
  const hud = document.querySelector('.hud');
  const hint = hud.querySelector('.hint');
  const cue = hud.querySelector('.cue');
  const counter = hud.querySelector('.counter');
  const counterText = counter.querySelector('.ct');
  const fill = counter.querySelector('.fill');
  const COUNTERS = JSON.parse(counter.getAttribute('data-counters') || '["01 / 03","02 / 03","03 / 03"]');
  const navLinks = [...document.querySelectorAll('.nav .links a')];

  // ---- planes and captions
  const planes = [...document.querySelectorAll('#stage .plane')].map((el) => ({
    el, id: el.id || [...el.classList].find((c) => c !== 'plane') || 'plane',
    p: parseFloat(el.dataset.p || '0'), k: parseFloat(el.dataset.k || '1'),
    p0: parseFloat(el.dataset.p || '0'), pPhone: el.dataset.pPhone != null ? parseFloat(el.dataset.pPhone) : null,
    k0: parseFloat(el.dataset.k || '1'), kPhone: el.dataset.kPhone != null ? parseFloat(el.dataset.kPhone) : null,
    lx: null, ly: null, x: 0, y: 0, s: 1, vis: true, off: false, moving: false, tf: '',
  }));
  const captions = [...document.querySelectorAll('#stage figure.card')].map((fig) => ({
    fig, el: fig.querySelector('figcaption'), id: fig.dataset.card, p: parseFloat(fig.dataset.p || '0'), k: parseFloat(fig.dataset.k || '1'),
    lx: null, ly: null, x: 0, y: 0, s: 1, vis: false, tf: '',
  }));

  // ---- the master timeline: everything scrubbed by p (build-plan 7.3); driven with master.progress(p)
  // perf pass: the background (the same keyframes, colours, glows and OKLab mix) is painted into a small 2D canvas,
  // half the stage size in CSS px (BG_DIV), that the compositor scales up (the gradients are soft, so it looks the same). The CSS
  // gradients it replaces were re-rasterised at full resolution on every scrolled frame: on the laptop GPU that was
  // the biggest DOM cost (the GPU went from ~20 % to 45-67 % busy while scrolling with the 3D switched off).
  // Repainted only when a value changes (in the flat stretches between keyframes nothing is drawn at all).
  const bgState = { v: 0 };
  let lastBgP = -1, bgP = 0, bgW = 0, bgH = 0, bgDirty = true;
  const bgCv = document.createElement('canvas'); bgCv.className = 'bgc'; bgCv.setAttribute('aria-hidden', 'true');
  let bctx = null;
  try { bctx = bgCv.getContext('2d', { alpha: false }); } catch (e) {}
  if (bctx) { bgEl.appendChild(bgCv); bgEl.classList.add('has-cv'); }
  const BGN = new Float64Array(23), BGP = new Float64Array(23).fill(-1);
  const rgba = (o, a) => `rgba(${BGN[o]},${BGN[o + 1]},${BGN[o + 2]},${a.toFixed(4)})`;
  function sizeBg(w, h) {
    if (!bctx) return;
    const cw = Math.max(32, Math.round(w / BG_DIV)), ch = Math.max(32, Math.round(h / BG_DIV));
    if (cw !== bgW || ch !== bgH) { bgW = bgCv.width = cw; bgH = bgCv.height = ch; bgDirty = true; }
  }
  function applyBg(p) {
    bgP = p;
    if (!bctx || !bgW || (!bgDirty && Math.abs(p - lastBgP) < 1e-5)) return;
    lastBgP = p;
    bgNumAt(p, BGN);
    let same = !bgDirty;
    for (let i = 0; i < 23 && same; i++) if (Math.abs(BGN[i] - BGP[i]) > (i === 12 || i === 19 ? 0.002 : 0.01)) same = false;
    if (same) return;
    BGP.set(BGN); bgDirty = false;
    const c = bctx, w = bgW, h = bgH, vmax = Math.max(w, h) / 100;
    const lg = c.createLinearGradient(0, 0, 0, h);
    lg.addColorStop(0, rgba(0, 1)); lg.addColorStop(0.5, rgba(3, 1)); lg.addColorStop(1, rgba(6, 1));
    c.globalCompositeOperation = 'source-over'; c.fillStyle = lg; c.fillRect(0, 0, w, h);
    // CSS order: glow B is listed first, so it paints on top of glow A
    for (const o of [9, 16]) {
      const a = BGN[o + 3]; if (a < 0.002) continue;
      const x = (BGN[o + 4] / 100) * w, y = (BGN[o + 5] / 100) * h, r = Math.max(0.5, BGN[o + 6] * vmax);
      const rg = c.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, rgba(o, a)); rg.addColorStop(1, rgba(o, 0));
      c.fillStyle = rg; c.fillRect(0, 0, w, h);
    }
  }
  const master = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
  master.fromTo(hud, { '--hf': 1, '--hy': 0 }, { '--hf': 0, '--hy': 8, duration: 0.03 }, 0.02);   // hud-hero
  master.fromTo(counter, { opacity: 0 }, { opacity: 1, duration: 0.03 }, 0.08);                  // hud-counter
  master.fromTo(fill, { scaleX: 0 }, { scaleX: 1, duration: 1 }, 0);                              // bar
  master.fromTo(bgState, { v: 0 }, { v: 1, duration: 1, onUpdate: () => applyBg(bgState.v) }, 0); // bg-* (5.1 keyframes)
  // integration: the white statement and rows reach the right edge while the page is still light grey (p 0.146),
  // where the reference shows nothing yet; they fade in with the darkening (statement from 8.2 s, list from 8.4 s)
  const stEl = document.querySelector('#stage .plane.statement'), rowsEl = document.querySelector('#stage .plane.rows');
  if (stEl) master.fromTo(stEl, { opacity: 0 }, { opacity: 1, duration: 0.012 }, 0.148);
  if (rowsEl) master.fromTo(rowsEl, { opacity: 0 }, { opacity: 1, duration: 0.016 }, 0.152);
  // fix3 (critic #12): the hero's right column (numbers + paragraph) is gone by p 0.09, as in the reference (it lingered
  // top left, beside the nav pill); a custom property (the intro owns their opacity), applied by css as filter: opacity()
  // only once the journey has left the hero
  const heroEl = document.getElementById('top');
  if (heroEl) master.fromTo(heroEl, { '--rf': 1 }, { '--rf': 0, duration: 0.032, ease: 'power1.in' }, 0.058);
  master.progress(0);
  applyBg(0);

  // ---- threshold state
  const st = { theme: null, pill: null, active: null, counter: null, hintOff: null, away: false, afterActive: -1 };
  // brand pass: the whole site is navy, so the nav reads the same everywhere; the theme / pill bands still switch (they
  // are reported by state() and name the section light: violet hero, lavender course, cyan labs and finale)
  const THEMES = ['light', 'dark', 'cyan'], PILLS = ['black', 'red', 'navy'];
  function setBodyClass(prefix, val, all) { for (const v of all) body.classList.toggle(prefix + v, v === val); }
  function applyThresholds(p, away) {
    // mono pass: the nav turns white at p 0.17, where the white page has darkened to mid grey (was 0.14: white on white)
    const th = band(p, st.theme, [0.17, 0.44]);
    if (th !== st.theme) { st.theme = th; setBodyClass('theme-', THEMES[th], THEMES); }
    const pl = band(p, st.pill, [0.17, 0.64]);
    if (pl !== st.pill) { st.pill = pl; setBodyClass('pill-', PILLS[pl], PILLS); }
    let ac = band(p, st.active == null ? null : st.active + 1, [0.135, 0.34, 0.86]) - 1;
    if (away && st.afterActive !== -2) ac = st.afterActive;   // after the journey: the A-section in view
    if (ac !== st.active) { st.active = ac; navLinks.forEach((a, i) => { a.classList.toggle('on', i === ac); if (i === ac) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); }
    const ct = band(p, st.counter, [0.34, 0.86]);
    if (ct !== st.counter) { st.counter = ct; counterText.textContent = COUNTERS[ct]; }
    const ho = p > 0.05;
    if (ho !== st.hintOff) { st.hintOff = ho; hint.style.visibility = ho ? 'hidden' : ''; cue.style.visibility = ho ? 'hidden' : ''; body.classList.toggle('in-hero', !ho); }   // in-hero: the phone tab bar waits (css)
    if (away !== st.away) { st.away = away; body.classList.toggle('hud-away', away); }
  }

  // ---- wordmark fit: MERIDIAN spans x0..x1 of the plane width (ink), baseline at 92 % of the plane height
  const wordmark = document.querySelector('#top .wordmark');
  const wmMask = document.querySelector('#top .wm-mask');
  const canvas2d = document.createElement('canvas').getContext('2d');
  function fitWordmark(W, H, phone) {
    if (!wordmark) return;
    const x0 = phone ? 6 : 3, x1 = phone ? 94 : 97;
    // brand pass: measure in the wordmark's own font (Meridian's SF Pro / Inter stack, 800)
    const cs = getComputedStyle(wordmark);
    canvas2d.font = `${cs.fontWeight || 800} 100px ${cs.fontFamily}`;
    if (!/100px/.test(canvas2d.font)) canvas2d.font = '800 100px Inter, "Helvetica Neue", Arial, sans-serif';
    const m = canvas2d.measureText(wordmark.firstChild.nodeValue.trim());
    const inkW = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, lsb = -m.actualBoundingBoxLeft;
    const F = ((x1 - x0) / 100) * W / (inkW / 100 - 0.14);
    wordmark.style.fontSize = F.toFixed(2) + 'px';
    wordmark.style.left = ((x0 / 100) * W - F * (lsb / 100)).toFixed(2) + 'px';
    const bl = wordmark.querySelector('.bl');
    const maskTop = wmMask.offsetTop;
    const bOff = bl ? bl.offsetTop : F * 0.86;
    wordmark.style.top = (0.92 * H - maskTop - bOff).toFixed(2) + 'px';
  }

  // ---- per-frame placement of planes and captions
  let W = 1, Hh = 1, unit = 0.01;
  function resize(w, h) {
    W = w; Hh = h; unit = w / 100;
    sizeBg(w, h); applyBg(bgP);
    // integration: a plane may rest at another station on phones (data-p-phone), e.g. the labs heading at S3
    const phone = w / h < 1 || w <= 700;
    for (const pl of planes) pl.p = phone && pl.pPhone != null ? pl.pPhone : pl.p0;
    // fill fix: and at another depth (data-k-phone): a smaller k passes quicker, so the "mind" note fits between
    // "Skills that pay off" and "Real talk" on phones without peeking in at either one's station
    for (const pl of planes) pl.k = phone && pl.kPhone != null ? pl.kPhone : pl.k0;
  }

  function placePlanes(project, dtMs) {
    const f60 = dtMs > 0 ? 16.67 / dtMs : 0;
    for (const pl of planes) {
      const r = project(pl);
      const s = r.s;
      const vis = r.visible && s > 0.02 && s < 6 && r.x + (s * W) / 2 > 0 && r.x - (s * W) / 2 < W && r.y + (s * Hh) / 2 > 0 && r.y - (s * Hh) / 2 < Hh;
      if (vis !== !pl.off) { pl.off = !vis; pl.el.classList.toggle('off', !vis); }
      let v = 0;
      if (pl.lx != null && f60 > 0 && vis) v = Math.hypot(r.x - pl.lx, r.y - pl.ly) * f60;
      pl.lx = r.x; pl.ly = r.y; pl.x = r.x; pl.y = r.y; pl.s = s; pl.vis = vis;
      if (!vis) {
        // park it off-screen: its links stay focusable for keyboard users (focus scrolls to the station)
        if (pl.tf !== PARK) { pl.tf = PARK; pl.el.style.transform = PARK; }
        continue;
      }
      const moving = v > 0.5;
      if (moving !== pl.moving) { pl.moving = moving; pl.el.classList.toggle('moving', moving); }
      let tx = r.x - W / 2, ty = r.y - Hh / 2, sc = s;
      if (!moving) { tx = Math.round(tx * 2) / 2; ty = Math.round(ty * 2) / 2; if (Math.abs(sc - 1) < 2e-4) sc = 1; }
      const tf = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(5)})`;
      if (tf !== pl.tf) { pl.tf = tf; pl.el.style.transform = tf; }
    }
  }
  function placeCaptions(anchors, dtMs) {
    const f60 = dtMs > 0 ? 16.67 / dtMs : 0;
    for (const c of captions) {
      const a = anchors && anchors.get ? anchors.get(c.id) : null;
      const sc = a ? a.s * c.k : 1;
      const vis = !!(a && a.visible && sc > 0.05 && sc < 8 && a.x < W && a.x > -40 * unit * sc && a.y < Hh && a.y > -3 * unit * sc);
      if (vis !== c.vis) { c.vis = vis; c.el.classList.toggle('vis', vis); }
      if (!vis) { c.lx = null; if (c.tf !== PARK) { c.tf = PARK; c.el.style.transform = PARK; } continue; }
      let v = 0;
      if (c.lx != null && f60 > 0) v = Math.hypot(a.x - c.lx, a.y - c.ly) * f60;
      c.lx = a.x; c.ly = a.y; c.x = a.x; c.y = a.y; c.s = sc;
      const off = 0.55 * unit * sc;
      let x = a.x, y = a.y + off;   // brand pass: a glass label hung just under the card's lower-left corner
      if (v <= 0.5) { x = Math.round(x * 2) / 2; y = Math.round(y * 2) / 2; }
      const tf = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sc.toFixed(5)})`;
      if (tf !== c.tf) { c.tf = tf; c.el.style.transform = tf; }
    }
  }

  return {
    master, planes, captions, st, resize, fitWordmark, applyThresholds, placePlanes, placeCaptions,
    setAfterActive(i) { st.afterActive = i; },
    progress(p) { master.progress(p); },
  };
}

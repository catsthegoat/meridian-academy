// chain/js/ui.js  (page lane)
// DOM interactions in journey mode (build-plan 7.7, 4): in-page anchors mapped to p, the rows accordion,
// card clicks, focus -> station, and pointer forwarding to the world (mono pass: no colour swatches).

const INTERACTIVE = 'a, button, summary, input, label, select, textarea, [data-ui]';
export const ANCHOR_P = { top: 0, course: 0.238, labs: 0.391, pricing: 1.0 };   // course 0.246 -> 0.238: the row numbers sat off the left edge
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createUI({ app }) {
  const stage = document.getElementById('stage');
  const nav = document.getElementById('nav');
  const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // ---------------------------------------------------------------- in-page links
  // fix (QA #1): a plane's resting p depends on the layout: data-p-phone on phones (same rule as journey.js resize),
  // data-p elsewhere. The labs anchor is the labs heading's own station (0.366 on laptops, 0.391 on phones); the old
  // fixed 0.391 landed laptops past the heading ("ABS" clipped under the nav, then only the chain).
  const isPhoneLayout = () => { const w = stage.clientWidth, h = stage.clientHeight || 1; return w / h < 1 || w <= 700; };
  function planeP(el, fallback = 0) {
    const d = el && el.dataset; if (!d) return fallback;
    const v = parseFloat(isPhoneLayout() && d.pPhone != null ? d.pPhone : d.p);
    return Number.isFinite(v) ? v : fallback;
  }
  const labsHeading = stage.querySelector('.plane.heading');
  const anchorP = (id) => (id === 'labs' && labsHeading ? planeP(labsHeading, ANCHOR_P.labs) : ANCHOR_P[id]);
  function scrollToId(id, { instant = false } = {}) {
    if (id in ANCHOR_P) { app.scrollToP(anchorP(id), { smooth: !instant }); return true; }
    const el = document.getElementById(id);
    if (!el) return false;
    const off = (nav ? nav.getBoundingClientRect().height : 0) + 12;
    const y = Math.max(0, el.getBoundingClientRect().top + app.scrollY() - off);
    app.scrollToY(y, { smooth: !instant });
    if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SUMMARY|DETAILS)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
    try { el.focus({ preventScroll: true }); } catch (e) {}
    return true;
  }
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href').slice(1);
    if (!id) return;
    if (!(id in ANCHOR_P) && !document.getElementById(id)) return;
    e.preventDefault();
    scrollToId(id);
    try { history.replaceState(null, '', '#' + id); } catch (err) {}
  });

  // ---------------------------------------------------------------- rows accordion (one open at a time)
  const rows = [...document.querySelectorAll('#stage .row')];
  function openRow(i, { toggle = false } = {}) {
    rows.forEach((r, j) => {
      const open = j === i ? (toggle ? !r.classList.contains('is-open') : true) : false;
      r.classList.toggle('is-open', open);
      r.querySelector('.row-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  // a row that hover-intent just opened stays open on the click that usually follows (no open-then-close flicker)
  let hoverOpened = -1, hoverOpenedAt = 0;
  rows.forEach((r, i) => r.querySelector('.row-btn').addEventListener('click', () => {
    if (i === hoverOpened && performance.now() - hoverOpenedAt < 2000 && r.classList.contains('is-open')) { hoverOpened = -1; return; }
    openRow(i, { toggle: true });
  }));
  if (canHover) {
    // hover intent on real pointer movement only (layout shifts under a resting pointer never re-trigger it)
    let timer = 0, lastChange = 0;
    const list = document.querySelector('#stage .rowlist');
    list && list.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = e.target.closest('.row');
      if (!r || r.classList.contains('is-open')) { clearTimeout(timer); return; }
      clearTimeout(timer);
      const wait = Math.max(120, 450 - (performance.now() - lastChange));
      timer = setTimeout(() => { const k = rows.indexOf(r); openRow(k); lastChange = performance.now(); hoverOpened = k; hoverOpenedAt = lastChange; }, wait);
    });
    list && list.addEventListener('pointerleave', () => clearTimeout(timer));
  }

  // mono pass: the colour swatches are gone (the site is black and white); markSwatch stays as a no-op for callers
  const markSwatch = () => {};

  // ---------------------------------------------------------------- focus inside a plane -> its station
  stage.addEventListener('focusin', (e) => {
    stage.scrollLeft = 0; stage.scrollTop = 0;
    const host = e.target.closest('.plane, figure.card');
    if (!host) return;
    let p = planeP(host, 0);
    if (host.classList.contains('rows')) p = ANCHOR_P.course;
    if (Math.abs(app.p() - p) > 0.004) app.scrollToP(p, { smooth: true });
  });

  // ---------------------------------------------------------------- pointer forwarding (build-plan 9.2)
  const ptr = app.pointer;
  const stageXY = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const evOf = (e) => { const q = stageXY(e); return { x: q.x, y: q.y, type: e.pointerType || 'mouse', id: e.pointerId, button: e.button }; };
  window.addEventListener('pointermove', (e) => {
    const ev = evOf(e);
    ptr.x = ev.x; ptr.y = ev.y; ptr.inside = true; ptr.type = ev.type;
    try { app.world().pointerMove(ev); } catch (err) {}
  }, { passive: true });
  document.addEventListener('pointerleave', () => { ptr.inside = false; });
  window.addEventListener('blur', () => { ptr.inside = false; });
  document.documentElement.addEventListener('mouseleave', () => { ptr.inside = false; });
  let captured = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest(INTERACTIVE)) return;
    const ev = evOf(e);
    ptr.x = ev.x; ptr.y = ev.y; ptr.inside = true; ptr.type = ev.type;
    let took = false;
    try { took = app.world().pointerDown(ev); } catch (err) { console.warn(err); }
    if (took) { try { stage.setPointerCapture(e.pointerId); captured = e.pointerId; } catch (err) {} }
  });
  const up = (e, cancelled) => {
    if (captured === e.pointerId) { try { stage.releasePointerCapture(e.pointerId); } catch (err) {} captured = null; }
    try { app.world().pointerUp(evOf(e), cancelled); } catch (err) {}
    if (e.pointerType === 'touch') ptr.inside = false;
  };
  stage.addEventListener('pointerup', (e) => up(e, false));
  stage.addEventListener('pointercancel', (e) => up(e, true));

  return {
    scrollToId, openRow, markSwatch, anchorP,
    bindWorld(world) {
      world.on('cardclick', () => scrollToId('lab-demo'));
      // hero pass: the "grab the coin" hint fades out for good once the coin has been grabbed
      world.on('emblem', () => { const h = document.querySelector('.hud .hint'); if (h) h.classList.add('used'); });
    },
    initialHash() {
      const id = decodeURIComponent(location.hash.slice(1));
      if (id && (id in ANCHOR_P || document.getElementById(id))) scrollToId(id, { instant: true });
    },
    easeInOutCubic,
  };
}

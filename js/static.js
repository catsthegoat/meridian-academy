// chain/js/static.js  (page lane)
// Static mode (build-plan 7.9): reduced motion, no WebGL2, a world failure or timeout, and ?static.
// The same HTML as normal vertical sections: no loader, no Lenis, no scrubbing, no echo, no canvas.
// enterStatic() also turns a running journey page into the static page after a failure.

export function enterStatic({ reason = 'static', cleanup } = {}) {
  const html = document.documentElement;
  try { cleanup && cleanup(); } catch (e) { console.warn(e); }
  html.classList.remove('js-journey', 'intro-pending', 'intro-done', 'lenis', 'lenis-smooth', 'lenis-scrolling', 'lenis-stopped');
  html.classList.add('static');
  const canvas = document.getElementById('gl');
  if (canvas) canvas.remove();
  const loader = document.getElementById('loader');
  if (loader) { loader.style.display = 'none'; loader.classList.remove('on'); }
  // clear every inline transform / state the journey wrote
  document.querySelectorAll('#stage [style], .nav[style], .hud [style], .hud[style], #journey[style], #after [style]').forEach((el) => {
    if (el.matches('.ph')) return;
    el.removeAttribute('style');
  });
  document.querySelectorAll('.echo').forEach((el) => el.remove());
  document.querySelectorAll('.plane').forEach((el) => el.classList.remove('off', 'moving', 'echoing'));
  document.querySelectorAll('#stage .row').forEach((r) => { r.classList.add('is-open'); const b = r.querySelector('.row-btn'); b && b.setAttribute('aria-expanded', 'true'); });
  document.body.classList.remove('hud-away');
  html.dataset.staticReason = reason;
  initStatic();
}

let inited = false;
export function initStatic() {
  if (inited) return; inited = true;
  const body = document.body;
  // all rows readable
  document.querySelectorAll('#stage .row').forEach((r) => { r.classList.add('is-open'); const b = r.querySelector('.row-btn'); b && b.setAttribute('aria-expanded', 'true'); });
  // images that are not there yet (the assets lane works in parallel) must not leave broken icons
  const hideBroken = (img) => img.classList.add('broken');
  document.querySelectorAll('#stage img').forEach((img) => {
    img.addEventListener('error', () => hideBroken(img));
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) {
      // a lazy image that has not started yet reports complete=false; one that failed reports complete && 0
      if (img.currentSrc) hideBroken(img);
    }
  });
  // nav colours follow the section under it
  const themeOf = { top: 'light', facts: 'light', course: 'dark', labs: 'dark', pricing: 'cyan', numbers: 'light' };   // mono: #numbers is a white band
  const set = (t) => { for (const v of ['light', 'dark', 'cyan']) body.classList.toggle('theme-' + v, v === t); body.classList.toggle('pill-black', t === 'light'); body.classList.toggle('pill-red', t === 'dark'); body.classList.toggle('pill-navy', t === 'cyan'); };
  set('light');
  if ('IntersectionObserver' in window) {
    const vis = new Map();
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) vis.set(en.target, en.isIntersecting);
      let cur = 'cyan';
      for (const [el, on] of vis) if (on) { cur = themeOf[el.id] || 'cyan'; break; }
      const order = [...vis.keys()].filter((el) => vis.get(el));
      if (order.length) cur = themeOf[order[0].id] || 'cyan';
      set(cur);
    }, { rootMargin: '0px 0px -92% 0px' });
    ['top', 'facts', 'course', 'labs', 'pricing', 'numbers', 'after'].forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  }
}

// chain/js/after.js  (page lane)
// Behaviour of the content after the journey (A1 to A10), used in both modes (build-plan 7.8):
// the $100-a-month chart with its live age slider, the strategy-builder lab with a draggable stock price,
// smooth accordions, scroll reveals (journey mode only) and the nav underline for A6 to A9.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fmt = (v) => '$' + Math.round(v).toLocaleString('en-US');

export function initAfter({ gsap = window.gsap, reduced = false, reveal = false, onActive } = {}) {
  const tasks = [];
  let raf = 0;
  const loop = () => { raf = 0; let again = false; for (const t of tasks) again = t() || again; if (again) raf = requestAnimationFrame(loop); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

  // ---------------------------------------------------------------- A2: $100 a month, live age slider
  (function chart() {
    const age = document.getElementById('age'), ptsEl = document.getElementById('chart-pts');
    if (!age || !ptsEl) return;
    const pts = JSON.parse(ptsEl.textContent);
    const out = document.getElementById('ageo'), bal = document.getElementById('bal'), sub = document.getElementById('bsub'), dot = document.getElementById('dot');
    const r = Math.pow(1.15, 1 / 12) - 1, n = pts.length - 1;
    const balAt = (a) => (100 * (Math.pow(1 + r, 12 * (a - 18)) - 1)) / r;
    const x0 = pts[0][0], x1 = pts[n][0], y0 = pts[0][1], y1 = pts[n][1], bMax = balAt(18 + n);
    let goal = +age.value, shown = goal;
    function paint(a) {
      const b = balAt(a), put = 1200 * (a - 18);
      bal.textContent = fmt(b);
      sub.textContent = 'at age ' + Math.round(a) + ' · you put in ' + fmt(put) + ' · growth ' + fmt(b - put);
      dot.setAttribute('cx', (x0 + ((x1 - x0) * (a - 18)) / n).toFixed(2));
      dot.setAttribute('cy', (y0 + ((y1 - y0) * b) / bMax).toFixed(2));
    }
    let last = performance.now();
    tasks.push(() => {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      const d = goal - shown;
      if (Math.abs(d) < 0.004) { if (shown !== goal) { shown = goal; paint(shown); } return false; }
      shown += d * (1 - Math.exp(-dt / 0.09)); paint(shown); return true;
    });
    age.addEventListener('input', () => {
      goal = +age.value; out.textContent = goal;
      if (reduced) { shown = goal; paint(goal); } else { last = performance.now(); kick(); }
    });
    out.textContent = goal; paint(goal);
  })();

  // ---------------------------------------------------------------- A6: strategy builder, draggable price
  (function lab() {
    const card = document.querySelector('.lab[data-geom]');
    if (!card) return;
    const G = JSON.parse(card.getAttribute('data-geom'));
    const svg = document.getElementById('lab-chart'), line = document.getElementById('lab-mline'), mdot = document.getElementById('lab-mdot');
    const range = document.getElementById('lab-price'), sOut = document.getElementById('lab-s'), plOut = document.getElementById('lab-pl');
    const LX = (s) => G.LL + ((G.LW - G.LL - G.LR) * (s - 80)) / 40;
    const LY = (p) => G.LT + (G.LH - G.LT - G.LB) * (1 - (p + 600) / 2600);
    const pl = (s) => Math.max(s - 100, 0) * 100 - 416;
    function set(s) {
      s = clamp(Math.round(s * 2) / 2, 80, 120);
      const v = pl(s), x = LX(s).toFixed(1);
      line.setAttribute('x1', x); line.setAttribute('x2', x);
      mdot.setAttribute('cx', x); mdot.setAttribute('cy', LY(v).toFixed(1));
      sOut.textContent = '$' + s.toFixed(2);
      plOut.textContent = (v >= 0 ? '+' : '−') + '$' + Math.abs(Math.round(v)).toLocaleString('en-US');
      plOut.className = v >= 0 ? 'pos' : 'neg';
      if (+range.value !== s) range.value = String(s);
    }
    function fromEvent(e) {
      const r = svg.getBoundingClientRect();
      const vx = ((e.clientX - r.left) / r.width) * G.LW;
      return 80 + ((vx - G.LL) / (G.LW - G.LL - G.LR)) * 40;
    }
    let dragging = null, sx = 0, sy = 0, locked = false;
    svg.addEventListener('pointerdown', (e) => {
      dragging = e.pointerId; sx = e.clientX; sy = e.clientY; locked = e.pointerType !== 'touch';
      if (locked) { svg.setPointerCapture(e.pointerId); svg.classList.add('drag'); set(fromEvent(e)); }
    });
    svg.addEventListener('pointermove', (e) => {
      if (dragging !== e.pointerId) return;
      if (!locked) {   // touch: only a clearly sideways drag moves the price; vertical swipes keep scrolling
        const dx = Math.abs(e.clientX - sx), dy = Math.abs(e.clientY - sy);
        if (dx > 8 && dx > 1.5 * dy) { locked = true; try { svg.setPointerCapture(e.pointerId); } catch (err) {} svg.classList.add('drag'); }
        else if (dy > 10) { dragging = null; return; }
        else return;
      }
      set(fromEvent(e));
    });
    const end = (e) => { if (dragging === e.pointerId) { if (!locked && e.type === 'pointerup') set(fromEvent(e)); dragging = null; svg.classList.remove('drag'); } };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    range.addEventListener('input', () => set(+range.value));
    set(+range.value);
  })();

  // ---------------------------------------------------------------- smooth accordions (details)
  if (!reduced && Element.prototype.animate) {
    document.querySelectorAll('#after details').forEach((d) => {
      const s = d.querySelector('summary'), body = s && s.nextElementSibling;
      if (!s) return;
      let anim = null;
      s.addEventListener('click', (e) => {
        e.preventDefault();
        const opening = !d.open || d.classList.contains('closing');
        const from = d.offsetHeight;
        if (anim) { anim.onfinish = null; anim.cancel(); }
        let to;
        if (opening) { d.classList.remove('closing'); d.open = true; to = d.offsetHeight; }
        else { d.classList.add('closing'); to = s.offsetHeight; }
        const ms = clamp(240 + Math.abs(to - from) * 0.45, 300, 620);
        d.style.overflow = 'hidden';
        anim = d.animate({ height: [from + 'px', to + 'px'] }, { duration: ms, easing: opening ? 'cubic-bezier(.22,1,.36,1)' : 'cubic-bezier(.4,0,.2,1)' });
        if (body && opening) body.animate({ opacity: [0, 1], transform: ['translate3d(0,-6px,0)', 'none'] }, { duration: ms, easing: 'cubic-bezier(.22,1,.36,1)' });
        anim.onfinish = () => { anim = null; d.style.overflow = ''; if (!opening) { d.open = false; d.classList.remove('closing'); } };
      });
    });
  }

  // ---------------------------------------------------------------- reveals (journey mode only)
  if (reveal && !reduced && gsap && window.ScrollTrigger) {
    document.querySelectorAll('#after [data-rv]').forEach((el) => {
      gsap.fromTo(el, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out', immediateRender: false,
        scrollTrigger: { trigger: el, start: 'top 85%', once: true, onEnter: () => {} } });
      // hide only what is still below the fold, so nothing flashes or stays hidden if the trigger is late
      if (el.getBoundingClientRect().top > innerHeight * 0.85) gsap.set(el, { opacity: 0, y: 30 });
    });
  }

  // ---------------------------------------------------------------- nav underline after the journey
  if (onActive && 'IntersectionObserver' in window) {
    const map = [['curriculum', 0], ['lab-demo', 1], ['plan', 2], ['faq', 2]];
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) seen.set(en.target.id, en.isIntersecting);
      let act = -1;
      for (const [id, i] of map) if (seen.get(id)) act = i;
      onActive(act);
    }, { rootMargin: '-45% 0px -50% 0px' });
    for (const [id] of map) { const el = document.getElementById(id); if (el) io.observe(el); }
  }
}

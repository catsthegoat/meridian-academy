// chain/js/intro.js  (page lane)
// The loader (mini student card + hairline bar) and the time-based intro timeline (build-plan 7.5).
// The intro clock t also drives the world (introT). t = 0 is the moment the world is ready and the loader
// has shown for at least 0.6 s. The clock is ours (not GSAP's), so it can be paused and seeked exactly.

export const INTRO_END = 4.2;

export function createIntro({ gsap, noload }) {
  const html = document.documentElement;
  const loader = document.getElementById('loader');
  const bar = loader.querySelector('.ld-bar i');
  const nav = document.querySelector('.nav');
  const hud = document.querySelector('.hud');
  const hero = document.getElementById('top');
  const q = (s) => hero.querySelectorAll(s);

  // drop the CSS pre-paint hiding first, in the same task (no paint in between): GSAP must read untransformed
  // elements, or it would cache the CSS translateY(100%) as a pixel offset on top of its own yPercent
  html.classList.remove('intro-pending');
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
  // 0.20 -> 0.45 loader card and bar fade out (display: none from 0.45, handled in render())
  tl.fromTo(loader, { opacity: 1 }, { opacity: 0, duration: 0.25, ease: 'power1.out' }, 0.2);
  // 0.20 -> 0.40 nav fades in
  tl.fromTo(nav, { opacity: 0, y: -6 }, { opacity: 1, y: 0, duration: 0.2, ease: 'power1.out' }, 0.2);
  // fix r2 (the user: "just the logo in the middle"): no keycap sphere any more, so the hero no longer waits for one.
  // The logo coin rises and spins into place from 0.3 to 1.6 s (world.js, its violet glow swelling as it lands); the
  // text comes in with it: MERIDIAN rises in its mask 0.75 -> 1.45 s, the headline lines 0.85 s (stagger 0.06), the
  // numbers, the buttons and the paragraph by 1.6 s; the chain strands slide in 1.0 -> 2.2 s (chain.js). Everything
  // rests by about 2.4 s; the clock still runs to INTRO_END (4.2 s, the test API's end state).
  tl.fromTo(q('.wordmark'), { yPercent: 200, y: 0 }, { yPercent: 0, y: 0, duration: 0.7, ease: 'power2.out' }, 0.75);   // 200: on phones the wordmark sits so low that 100 % left a sliver of its cap tops at the bottom edge
  tl.fromTo(q('h1 .li'), { yPercent: 100, y: 0 }, { yPercent: 0, y: 0, duration: 0.5, stagger: 0.06 }, 0.85);
  tl.fromTo(q('.kicker'), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45 }, 0.85);
  tl.fromTo(q('.stats .num, .stats .cap'), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.45 }, 0.95);
  tl.fromTo(q('.btns'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45 }, 1.0);
  tl.fromTo(q('.para'), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.45 }, 1.05);
  // the grab hint once the coin has landed, then the SCROLL cue
  tl.fromTo(hud, { '--hi': 0 }, { '--hi': 1, duration: 0.3, ease: 'power1.out' }, 1.7);
  tl.fromTo(hud, { '--ci': 0 }, { '--ci': 1, duration: 0.4, ease: 'power1.out' }, 1.8);
  tl.set({}, {}, INTRO_END);
  tl.time(0, true);

  const I = {
    t: 0, state: 'loading', paused: false, timeScale: 1, done: false, progress: 0,
    setProgress(f) {
      I.progress = Math.max(I.progress, Math.min(1, f || 0));
      bar.style.transform = `scaleX(${I.progress.toFixed(3)})`;
      loader.setAttribute('aria-valuenow', String(Math.round(I.progress * 100)));
    },
    start() { if (I.state === 'loading') { I.state = 'running'; I.render(); } },
    skip() { I.state = 'running'; I.t = INTRO_END; I.render(); },
    seek(t) { if (I.state === 'loading') I.state = 'running'; I.paused = true; I.timeScale = 1; I.t = Math.max(0, Math.min(INTRO_END, t)); I.render(); },
    play() { I.paused = false; if (I.state === 'loading') I.state = 'running'; },
    finishFast() { if (I.state === 'running' && !I.paused && I.t < INTRO_END) I.timeScale = Math.max(I.timeScale, (INTRO_END - I.t) / 0.4); },
    update(dt) {
      if (I.state !== 'running' || I.paused || I.t >= INTRO_END) return;
      I.t = Math.min(INTRO_END, I.t + dt * I.timeScale);
      I.render();
    },
    render() {
      tl.time(I.t, true);
      const showLoader = I.state === 'loading' || I.t < 0.45;
      loader.classList.toggle('on', showLoader);
      loader.style.display = showLoader ? 'block' : 'none';
      const done = I.t >= INTRO_END;
      if (done !== I.done) { I.done = done; html.classList.toggle('intro-done', done); }
    },
    introT() { return I.state === 'loading' ? 0 : I.t; },
    kill() { tl.kill(); },
  };
  if (noload) { loader.style.display = 'none'; }
  else { loader.classList.add('on'); loader.style.display = 'block'; }
  return I;
}

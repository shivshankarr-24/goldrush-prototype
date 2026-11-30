/* Motion layer: Lenis smooth scroll + GSAP ScrollTrigger.
   Refined, not loud: long expo-out eases, masked heading reveals, count-ups, slow parallax.
   Falls back to the plain CSS reveals when GSAP is missing or the visitor prefers reduced motion. */
(function () {
  const GR = window.GR;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const html = document.documentElement;

  // ---------- day-part accordion (works with or without motion) ----------
  $$('[data-daypart]').forEach((root) => {
    const items = $$('[data-dp-item]', root);
    const imgs = $$('[data-dp-img]', root);
    function open(i) {
      items.forEach((item, j) => {
        const on = i === j;
        const head = $('.dp-item__head', item);
        const panel = $('.dp-item__panel', item);
        const was = item.classList.contains('is-open');
        item.classList.toggle('is-open', on);
        head.setAttribute('aria-expanded', on);
        if (on && !was) {
          panel.hidden = false;
          if (window.gsap && html.classList.contains('motion')) gsap.fromTo(panel, { height: 0, opacity: 0 }, { height: 'auto', opacity: 1, duration: 0.7, ease: 'expo.out', onComplete: () => window.ScrollTrigger && ScrollTrigger.refresh() });
        } else if (!on && was) {
          if (window.gsap && html.classList.contains('motion')) gsap.to(panel, { height: 0, opacity: 0, duration: 0.5, ease: 'expo.out', onComplete: () => { panel.hidden = true; gsap.set(panel, { clearProps: 'height,opacity' }); } });
          else panel.hidden = true;
        }
      });
      imgs.forEach((im, j) => im.classList.toggle('is-on', i === j));
    }
    items.forEach((item, i) => $('.dp-item__head', item).addEventListener('click', () => open(i)));
  });

  // ---------- product image zoom on hover (desktop pointers) ----------
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    $$('.pdp__slide').forEach((slide) => {
      const img = $('img', slide);
      if (!img) return;
      slide.classList.add('can-zoom');
      slide.addEventListener('mousemove', (e) => {
        const r = slide.getBoundingClientRect();
        img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
      });
      slide.addEventListener('mouseenter', () => slide.classList.add('is-zoomed'));
      slide.addEventListener('mouseleave', () => slide.classList.remove('is-zoomed'));
    });
  }

  // ---------- guard ----------
  if (!html.classList.contains('motion') || !window.gsap || !window.ScrollTrigger) {
    html.classList.remove('motion');
    GR.reveal && GR.reveal();
    return;
  }
  GR.motion = true;
  gsap.registerPlugin(ScrollTrigger);
  const EASE = 'expo.out';
  const watchers = new Map();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const fns = watchers.get(en.target) || [];
      watchers.delete(en.target);
      io.unobserve(en.target);
      fns.forEach((fn) => fn());
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  // run fn once when el first comes into view
  const seen = (el, fn) => { if (!el) return; watchers.set(el, [...(watchers.get(el) || []), fn]); io.observe(el); };
  // safety net: anything already on screen or scrolled past fires even if the observer missed a fast jump
  const fire = (el) => { const fns = watchers.get(el) || []; watchers.delete(el); io.unobserve(el); fns.forEach((fn) => fn()); };
  const sweep = () => { const limit = innerHeight * 0.92; for (const el of [...watchers.keys()]) if (el.getBoundingClientRect().top < limit) fire(el); };
  window.addEventListener('scroll', sweep, { passive: true });
  window.addEventListener('load', () => setTimeout(sweep, 300));
  const mm = gsap.matchMedia();

  // ---------- smooth scroll ----------
  let lenis = null;
  if (window.Lenis) {
    lenis = new Lenis({ lerp: 0.085, anchors: { offset: -80 }, autoRaf: false });
    GR.lenis = lenis;
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    // freeze page scroll while a modal layer is open
    const openLayer = GR.openLayer, closeLayer = GR.closeLayer;
    GR.openLayer = (name, el, opts = {}) => { openLayer(name, el, opts); if (opts.lock !== false) lenis.stop(); };
    GR.closeLayer = (silent) => { closeLayer(silent); lenis.start(); };
  }

  // ---------- header hides on the way down, returns on the way up ----------
  const header = $('[data-header]');
  // native scroll speed, shared by the header, the marquee and the progress line (works for touch too)
  const scrollState = { y: scrollY, v: 0, t: performance.now() };
  window.addEventListener('scroll', () => {
    const now = performance.now(), dy = scrollY - scrollState.y;
    scrollState.v = dy / Math.max(16, now - scrollState.t);
    scrollState.y = scrollY; scrollState.t = now;
    if (header) {
      const busy = header.classList.contains('is-searching') || (GR.layerName && GR.layerName());
      if (dy > 2 && scrollY > 520 && !busy) header.classList.add('is-hidden');
      else if (dy < -2 || scrollY < 520) header.classList.remove('is-hidden');
    }
  }, { passive: true });

  // ---------- split headings into masked words ----------
  function split(el) {
    if (el.dataset.splitDone) return [];
    el.dataset.splitDone = '1';
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    el.setAttribute('aria-label', text);
    el.innerHTML = text.split(' ').map((w) => `<span class="w" aria-hidden="true"><span class="wi">${GR.esc(w)}</span></span>`).join(' ');
    return $$('.wi', el);
  }
  const headings = $$('[data-split], .section-head .h2, .story-strip__line, .ab-open__title, .ab-cta .h1, .coll-head .h1');
  headings.forEach((h) => {
    const words = split(h);
    gsap.set(words, { yPercent: 110 });
    seen(h, () => gsap.to(words, { yPercent: 0, duration: 1.2, ease: EASE, stagger: 0.06 }));
  });

  // ---------- reveals ----------
  gsap.set('.reveal', { opacity: 0, y: 36 });
  gsap.set('.reveal--x', { y: 0, x: 48 });
  let batch = [], flushTimer = null;
  const flush = () => {
    const els = batch; batch = []; flushTimer = null;
    els.forEach((e) => e.classList.add('is-in'));
    gsap.to(els, { opacity: 1, y: 0, x: 0, duration: 1.2, ease: EASE, stagger: 0.09, overwrite: true });
  };
  $$('.reveal').forEach((el) => seen(el, () => { batch.push(el); if (!flushTimer) flushTimer = setTimeout(flush, 30); }));

  // ---------- count-ups on big numbers ----------
  $$('.display-number, .card__number, .fb-item__num b').forEach((el) => {
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent));
    if (!node || el.querySelector('[data-count]')) return;
    const m = node.textContent.match(/^(\s*)([\d.,]+)(.*)$/s);
    if (!m) return;
    const span = document.createElement('span');
    span.dataset.count = '';
    span.textContent = m[2];
    node.replaceWith(document.createTextNode(m[1]), span, document.createTextNode(m[3]));
  });
  $$('[data-count]').forEach((el) => {
    const raw = el.textContent.trim();
    const end = parseFloat(raw.replace(/,/g, ''));
    if (!isFinite(end)) return;
    const decimals = (raw.split('.')[1] || '').length;
    const fmt = (v) => (el.dataset.format === 'thousands' ? Math.round(v).toLocaleString('en-IN') : v.toFixed(decimals));
    el.textContent = fmt(0);
    const o = { v: 0 };
    seen(el, () => gsap.to(o, { v: end, duration: 1.8, ease: 'power3.out', onUpdate: () => (el.textContent = fmt(o.v)) }));
  });

  // ---------- hero: slow zoom-in, words rise, gentle parallax out ----------
  const hero = $('.hero');
  if (hero) {
    const img = $('.hero__media img', hero);
    const title = $('.hero__title', hero);
    const words = split(title);
    const rest = $$('.hero__sub, .hero__actions', hero);
    const tl = gsap.timeline({ defaults: { ease: EASE } });
    tl.fromTo(img, { scale: 1.16 }, { scale: 1, duration: 2.8 }, 0)
      .fromTo(words, { yPercent: 110 }, { yPercent: 0, duration: 1.4, stagger: 0.08 }, 0.25)
      .fromTo(rest, { opacity: 0, y: 28 }, { opacity: 1, y: 0, duration: 1.2, stagger: 0.1 }, 0.7);
    gsap.to('.hero__media', { yPercent: 14, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
    gsap.to('.hero__content', { yPercent: -18, opacity: 0.25, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
  }

  // ---------- large images open from a soft inset ----------
  // full-bleed bands: the photo drifts slower than the page
  $$('[data-band]').forEach((b) => gsap.fromTo($('[data-band-img]', b), { yPercent: -6, scale: 1.08 }, { yPercent: 6, scale: 1, ease: 'none', scrollTrigger: { trigger: b, start: 'top bottom', end: 'bottom top', scrub: true } }));
  const banner = $('[data-banner-img]');
  if (banner) gsap.fromTo(banner, { scale: 1.12 }, { scale: 1, duration: 2.2, ease: EASE });
  $$('.sub__media, .ab-open__media, .ab-src__media, .stats__media, .daypart__stage, .tl__media, .athlete__portrait').forEach((el) => {
    const img = $('img', el);
    gsap.set(el, { clipPath: 'inset(7% 7% 7% 7% round 24px)' });
    const zoom = img && !el.classList.contains('daypart__stage');
    if (zoom) gsap.set(img, { scale: 1.18 });
    seen(el, () => {
      gsap.to(el, { clipPath: 'inset(0% 0% 0% 0% round 16px)', duration: 1.6, ease: EASE });
      if (zoom) gsap.to(img, { scale: 1, duration: 1.8, ease: EASE });
    });
  });

  // ---------- marquee: steady drift, quickens with scroll speed, rests on hover ----------
  $$('[data-marquee]').forEach((m) => {
    const track = $('[data-marquee-track]', m);
    const loop = gsap.to(track, { xPercent: -50, duration: 48, ease: 'none', repeat: -1 });
    let boost = 1, hover = false;
    window.addEventListener('scroll', () => { boost = 1 + Math.min(Math.abs(scrollState.v) * 1.6, 3.5); }, { passive: true });
    gsap.ticker.add(() => {
      const target = hover ? 0 : boost;
      loop.timeScale(loop.timeScale() + (target - loop.timeScale()) * 0.06);
      boost += (1 - boost) * 0.04;
    });
    m.addEventListener('mouseenter', () => (hover = true));
    m.addEventListener('mouseleave', () => (hover = false));
  });

  // ---------- caffeine compare: bars grow in sequence ----------
  $$('[data-compare]').forEach((sec) => {
    const fills = $$('[data-compare-fill]', sec);
    seen($('.compare__chart', sec), () => gsap.to(fills, { scaleX: 1, duration: 1.5, ease: EASE, stagger: 0.12 }));
  });

  // ---------- stats: photo settles, cards drift at their own speeds (desktop) ----------
  mm.add('(min-width: 900px)', () => {
    $$('[data-stats]').forEach((sec) => {
      const stage = $('.stats__stage', sec);
      gsap.fromTo($('[data-stats-img]', sec), { scale: 1.14 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: stage, start: 'top bottom', end: 'bottom top', scrub: true } });
      $$('.stat-card', sec).forEach((card) => {
        const s = Number(card.dataset.speed) || 10;
        gsap.fromTo(card, { yPercent: s }, { yPercent: -s, ease: 'none', scrollTrigger: { trigger: stage, start: 'top bottom', end: 'bottom top', scrub: 0.6 } });
      });
    });
    // gentle depth on the subscription photo
    const subImg = $('.sub__media img');
    if (subImg) gsap.fromTo(subImg, { yPercent: -5 }, { yPercent: 5, ease: 'none', scrollTrigger: { trigger: '.sub__media', start: 'top bottom', end: 'bottom top', scrub: true } });
  });

  // ---------- magnetic primary buttons (fine pointers only) ----------
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    $$('.hero__actions .btn, .ap__copy .btn, .sub__actions .btn, .ab-cta__inner .btn, .advisor-fab').forEach((b) => {
      const xTo = gsap.quickTo(b, 'x', { duration: 0.6, ease: 'power3.out' });
      const yTo = gsap.quickTo(b, 'y', { duration: 0.6, ease: 'power3.out' });
      b.addEventListener('mousemove', (e) => {
        const r = b.getBoundingClientRect();
        xTo((e.clientX - r.left - r.width / 2) * 0.22);
        yTo((e.clientY - r.top - r.height / 2) * 0.3);
      });
      b.addEventListener('mouseleave', () => { xTo(0); yTo(0); });
    });
  }

  // ---------- price changes tick in ----------
  $$('[data-atc], [data-sticky-btn]').forEach((b) => {
    new MutationObserver(() => gsap.fromTo(b, { opacity: 0.55 }, { opacity: 1, duration: 0.45, ease: 'power2.out', overwrite: true })).observe(b, { childList: true, characterData: true, subtree: true });
  });

  // ---------- reading progress: a thin gold line under the header ----------
  const bar = document.createElement('div');
  bar.className = 'scroll-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  gsap.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: document.documentElement, start: 'top top', end: 'bottom bottom', scrub: 0.3 } });

  // ---------- hero keeps breathing after the intro ----------
  const heroImg = $('.hero__media img');
  if (heroImg) gsap.to(heroImg, { scale: 1.06, duration: 14, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 3 });

  // ---------- phones and tablets ----------
  mm.add('(max-width: 899px)', () => {
    // stats: the photo settles and the cards rise at different speeds
    $$('[data-stats]').forEach((sec) => {
      gsap.fromTo($('[data-stats-img]', sec), { scale: 1.18 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: $('.stats__media', sec), start: 'top bottom', end: 'bottom top', scrub: true } });
      $$('.stat-card', sec).forEach((card, i) => gsap.fromTo(card, { y: 40 + i * 14 }, { y: 0, ease: 'none', scrollTrigger: { trigger: card, start: 'top bottom', end: 'top 55%', scrub: true } }));
    });
    // photos drift inside their frames
    $$('.dp-item__media-mobile img, .tl__media img, .sub__media img, .ab-src__media img, .moment img').forEach((img) => {
      gsap.fromTo(img, { yPercent: -7, scale: 1.14 }, { yPercent: 7, scale: 1.14, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
    // product cards tilt up into place as they arrive
    $$('.card__media, .bp-card__media').forEach((m) => {
      gsap.fromTo(m, { rotateX: 8, transformPerspective: 900, transformOrigin: '50% 100%' }, { rotateX: 0, ease: 'none', scrollTrigger: { trigger: m, start: 'top bottom', end: 'top 60%', scrub: true } });
    });
  });

  // horizontal rails: the card in view lifts, its neighbours rest
  $$('.rail').forEach((rail) => {
    const items = [...rail.children];
    const rio = new IntersectionObserver((entries) => entries.forEach((en) => en.target.classList.toggle('is-centered', en.intersectionRatio > 0.6)), { root: rail, threshold: [0, 0.6, 1] });
    items.forEach((it) => rio.observe(it));
  });

  // blend picker on phones: swipe between blends, panels slide in
  $$('[data-blend-picker]').forEach((root) => {
    const grid = $('.bp-grid', root);
    const tabs = $$('[data-blend-tab]', root);
    let x0 = null, y0 = null;
    grid.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    grid.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
      const next = tabs[Math.max(0, Math.min(tabs.length - 1, i + (dx < 0 ? 1 : -1)))];
      if (next && next !== tabs[i]) { grid.dataset.dir = dx < 0 ? 'next' : 'prev'; next.click(); }
    }, { passive: true });
    tabs.forEach((t) => t.addEventListener('click', () => {
      if (!matchMedia('(max-width: 899px)').matches) return;
      const panel = $('[data-blend-panel="' + t.dataset.blendTab + '"]', root);
      const dir = grid.dataset.dir === 'prev' ? -1 : 1;
      delete grid.dataset.dir;
      gsap.fromTo(panel, { x: 36 * dir, opacity: 0 }, { x: 0, opacity: 1, duration: 0.7, ease: EASE, overwrite: true });
      gsap.fromTo($('.bp-card__mg [data-count], .bp-card__mg', panel), { y: 14, opacity: 0.4 }, { y: 0, opacity: 1, duration: 0.6, ease: EASE, delay: 0.08 });
    }));
  });

  // ---------- soft page transitions between templates ----------
  const main = $('#main');
  gsap.fromTo(main, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power2.out' });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/\.html$/.test(url.pathname) || (url.pathname === location.pathname && url.hash)) return;
    e.preventDefault();
    gsap.to(main, { opacity: 0, y: -12, duration: 0.35, ease: 'power2.in', onComplete: () => (location.href = url.href) });
  });
  // coming back via the back button restores a hidden page; show it again
  window.addEventListener('pageshow', (e) => { if (e.persisted) gsap.set(main, { opacity: 1, y: 0 }); });

  // layout can shift once fonts and images settle
  // re-measure scroll positions whenever the page height changes (images, accordion panels, fonts)
  let rh = document.body.offsetHeight, rt = null;
  new ResizeObserver(() => { const h = document.body.offsetHeight; if (Math.abs(h - rh) < 2) return; rh = h; clearTimeout(rt); rt = setTimeout(() => ScrollTrigger.refresh(), 150); }).observe(document.body);
  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener('load', () => ScrollTrigger.refresh());
})();

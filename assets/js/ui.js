/* Global UI: offer bar, header, menu, search, cart drawer, toasts, reveal, quick add, newsletter. */
(function () {
  const GR = window.GR;
  const BASE = window.GR_BASE || '';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  GR.$ = $; GR.$$ = $$;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  GR.esc = esc;

  // ---------- focus trap + layers ----------
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])';
  GR.trap = function (el, returnTo) {
    function onKey(e) {
      if (e.key !== 'Tab') return;
      const f = $$(FOCUSABLE, el).filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    el.addEventListener('keydown', onKey);
    return () => { el.removeEventListener('keydown', onKey); if (returnTo && returnTo.focus) returnTo.focus({ preventScroll: true }); };
  };
  const overlay = $('[data-overlay]');
  let openLayer = null;
  GR.openLayer = function (name, el, opts = {}) {
    if (openLayer) GR.closeLayer(true);
    const returnTo = opts.returnTo || document.activeElement;
    el.hidden = false;
    void el.offsetWidth; // commit the hidden->shown state so the slide-in transition runs
    el.classList.add('is-open');
    if (opts.overlay !== false) overlay.classList.add('is-open');
    if (opts.lock !== false) document.body.classList.add('is-locked');
    const release = GR.trap(el, returnTo);
    openLayer = { name, el, release, onClose: opts.onClose, animated: opts.animated };
    const target = opts.focus ? $(opts.focus, el) : $(FOCUSABLE, el);
    setTimeout(() => target && target.focus({ preventScroll: true }), 40);
  };
  GR.closeLayer = function (silent) {
    if (!openLayer) return;
    const { el, release, onClose, animated } = openLayer;
    openLayer = null;
    el.classList.remove('is-open');
    overlay.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    const hide = () => { el.hidden = true; };
    animated ? setTimeout(hide, 300) : hide();
    release();
    onClose && onClose();
  };
  GR.layerName = () => openLayer && openLayer.name;
  overlay.addEventListener('click', () => GR.closeLayer());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openLayer) GR.closeLayer(); });

  // ---------- toasts ----------
  const toasts = $('[data-toasts]');
  GR.toast = function (text, opts = {}) {
    const t = document.createElement('div');
    t.className = 'toast' + (opts.error ? ' toast--error' : '');
    t.innerHTML = `<span class="toast__dot" aria-hidden="true"></span><span>${esc(text)}</span>`;
    if (opts.action) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = opts.action.label;
      b.addEventListener('click', () => { opts.action.run(); dismiss(); });
      t.appendChild(b);
    }
    toasts.appendChild(t);
    const timer = setTimeout(dismiss, 4000);
    function dismiss() { clearTimeout(timer); t.classList.add('is-out'); setTimeout(() => t.remove(), 260); }
  };

  // ---------- offer bar ----------
  const offer = $('[data-offer-bar]');
  function setOfferH() { document.documentElement.style.setProperty('--offer-h', offer && !offer.hidden ? offer.offsetHeight + 'px' : '0px'); }
  if (offer) {
    if (localStorage.getItem('gr-offer-dismissed') === '1') { offer.hidden = true; document.body.classList.add('offer-dismissed'); }
    $('[data-offer-close]', offer).addEventListener('click', () => {
      offer.hidden = true; document.body.classList.add('offer-dismissed');
      localStorage.setItem('gr-offer-dismissed', '1'); setOfferH();
    });
    setOfferH();
    window.addEventListener('resize', setOfferH, { passive: true });
  }

  // ---------- header ----------
  const header = $('[data-header]');
  let ticking = false;
  function onScroll() {
    header.classList.toggle('is-scrolled', window.scrollY > 24);
    ticking = false;
  }
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // mobile menu
  const menu = $('[data-menu]');
  $$('[data-menu-open]').forEach((b) => b.addEventListener('click', () => {
    b.setAttribute('aria-expanded', 'true');
    GR.openLayer('menu', menu, { overlay: false, onClose: () => b.setAttribute('aria-expanded', 'false') });
  }));
  $$('[data-menu-close]').forEach((b) => b.addEventListener('click', () => { if (GR.layerName() === 'menu') GR.closeLayer(b.hasAttribute('data-advisor-open')); }));

  // ---------- predictive search ----------
  const search = $('[data-search]');
  const sInput = $('[data-search-input]');
  const sResults = $('[data-search-results]');
  const sOpen = $('[data-search-open]');
  function closeSearch() { search.hidden = true; sOpen.setAttribute('aria-expanded', 'false'); header.classList.remove('is-searching'); }
  sOpen.addEventListener('click', () => {
    const open = search.hidden;
    if (!open) return closeSearch();
    search.hidden = false; sOpen.setAttribute('aria-expanded', 'true'); header.classList.add('is-scrolled', 'is-searching'); sInput.focus();
  });
  $('[data-search-close]').addEventListener('click', () => { closeSearch(); sOpen.focus(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSearch(); sOpen.focus(); } });
  sInput.addEventListener('input', async () => {
    const q = sInput.value.trim().toLowerCase();
    const d = await GR.data;
    if (!q) { sResults.innerHTML = ''; return; }
    const hits = d.products.filter((p) => [p.display_name, p.tagline, p.range_label, ...(p.tasting_notes || []), ...(p.ingredients || [])].join(' ').toLowerCase().includes(q)).slice(0, 5);
    sResults.innerHTML = hits.length
      ? hits.map((p) => `<li><a href="${BASE}products/${p.handle}.html"${p.coming_soon ? ' aria-disabled="true"' : ''}>${p.image ? `<img src="${BASE}assets/img/${p.image}" alt="" width="48" height="48">` : '<img alt="" width="48" height="48" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">'}<b>${esc(p.display_name)}</b><span>${p.price ? GR.money(p.price) : 'Coming soon'}</span></a></li>`).join('')
      : `<li class="muted small" style="padding:16px 0">No match for “${esc(sInput.value)}”. Try “Bolt” or “protein”.</li>`;
  });

  // ---------- cart drawer ----------
  const drawer = $('[data-cart-drawer]');
  const countEls = $$('[data-cart-count]');
  const cartBtn = $('[data-cart-open]');
  GR.openCart = () => GR.openLayer('cart', drawer, { animated: true, returnTo: cartBtn, focus: '[data-cart-close]' });
  cartBtn.addEventListener('click', GR.openCart);
  $$('[data-cart-close]').forEach((b) => b.addEventListener('click', () => GR.closeLayer()));

  function thumb(i) {
    return i.image ? `<img src="${BASE}${i.image}" alt="" width="80" height="96" loading="lazy"${i.image_cover ? ' class="is-cover"' : ''}>`
      : `<div class="ph-art" data-tone="${i.placeholder_tone || 'gold'}"><span class="ph-art__ball" data-name="${esc(i.product_title.replace(/ Ball$/, ''))}"></span></div>`;
  }
  async function renderCart(cart) {
    const d = await GR.data;
    countEls.forEach((el) => { el.textContent = cart.item_count; el.hidden = cart.item_count === 0; });
    cartBtn.setAttribute('aria-label', `Cart, ${cart.item_count} item${cart.item_count === 1 ? '' : 's'}`);
    $('[data-cart-count-label]').textContent = cart.item_count ? `(${cart.item_count})` : '';

    const list = $('[data-cart-items]');
    list.innerHTML = cart.items.map((i) => `
      <li data-key="${i.key}">
        <a class="drawer__thumb" href="${BASE}${i.url}" tabindex="-1" aria-hidden="true">${thumb(i)}</a>
        <div class="drawer__info">
          <a class="drawer__name" href="${BASE}${i.url}">${esc(i.product_title)}</a>
          <span class="drawer__variant">${esc(i.variant_title)}</span>
          ${i.selling_plan_allocation ? `<span class="drawer__plan">Subscription · every ${i.selling_plan_allocation.selling_plan.weeks} weeks · save ${d.shop.subscription_discount_pct}%</span>` : '<span class="drawer__variant">One-time</span>'}
          <div class="drawer__controls">
            <div class="qty qty--sm">
              <button type="button" aria-label="Decrease quantity of ${esc(i.product_title)}" data-qty="-1">−</button>
              <input type="number" min="0" max="99" value="${i.quantity}" aria-label="Quantity of ${esc(i.product_title)}" data-qty-input>
              <button type="button" aria-label="Increase quantity of ${esc(i.product_title)}" data-qty="1">+</button>
            </div>
            <button class="drawer__remove" type="button" data-remove>Remove</button>
          </div>
        </div>
        <div class="drawer__price">
          <span class="price">${GR.money(i.final_line_price)}</span>
          ${i.original_line_price > i.final_line_price ? `<s>${GR.money(i.original_line_price)}</s>` : ''}
        </div>
      </li>`).join('');

    $('[data-cart-empty]').hidden = cart.items.length > 0;
    $('[data-cart-foot]').hidden = cart.items.length === 0;
    $('[data-cart-total]').textContent = GR.money(cart.total_price);

    // free-shipping progress
    const goal = d.shop.free_shipping_threshold;
    const left = Math.max(0, goal - cart.total_price);
    const pct = Math.min(100, Math.round((cart.total_price / goal) * 100));
    $('[data-ship-text]').innerHTML = cart.total_price === 0 ? `Free shipping over <b>${GR.money(goal)}</b>.`
      : left > 0 ? `You're <b>${GR.money(left)}</b> away from free shipping.` : `<b>Free shipping</b> unlocked.`;
    const meter = $('[data-ship-meter]');
    meter.style.setProperty('--pct', pct + '%');
    meter.setAttribute('aria-valuenow', pct);

    // one cross-sell: a Fuel Bomb if there's coffee and no Fuel Bomb, else a blend
    const xs = $('[data-cart-xsell]');
    const handles = cart.items.map((i) => i.handle);
    const hasCoffee = cart.items.some((i) => i.caffeine_mg);
    const pick = cart.items.length === 0 ? null
      : hasCoffee && !handles.includes('golden-protein-ball') ? d.byHandle['golden-protein-ball']
      : !hasCoffee ? d.byHandle['inspired-by-jordan'] : null;
    xs.hidden = !pick;
    if (pick) {
      xs.innerHTML = `${pick.image ? `<img src="${BASE}assets/img/${pick.image}" alt="" width="64" height="64">` : `<div class="drawer__thumb" style="width:64px;height:64px"><div class="ph-art" data-tone="${pick.placeholder_tone}"><span class="ph-art__ball"></span></div></div>`}
        <p><b>${esc(pick.display_name)}</b>${pick.caffeine_mg ? pick.caffeine_mg + ' mg caffeine' : (pick.protein_g ? pick.protein_g + ' g protein' : '')} · ${GR.money(pick.price)}</p>
        <button class="btn btn--small btn--secondary" type="button" data-quick-add="${pick.handle}" aria-label="Add ${esc(pick.display_name)}">Add</button>`;
    }
  }
  document.addEventListener('cart:updated', (e) => renderCart(e.detail.cart));

  drawer.addEventListener('click', (e) => {
    const li = e.target.closest('[data-key]');
    if (!li) return;
    const key = li.dataset.key;
    const input = $('[data-qty-input]', li);
    if (e.target.closest('[data-qty]')) { drawer.classList.add('is-busy'); GR.cart.change(key, Number(input.value) + Number(e.target.closest('[data-qty]').dataset.qty)).finally(() => drawer.classList.remove('is-busy')); }
    if (e.target.closest('[data-remove]')) { drawer.classList.add('is-busy'); GR.cart.change(key, 0).then(() => GR.toast('Removed from cart')).finally(() => drawer.classList.remove('is-busy')); }
  });
  drawer.addEventListener('change', (e) => {
    if (!e.target.matches('[data-qty-input]')) return;
    GR.cart.change(e.target.closest('[data-key]').dataset.key, Math.max(0, Number(e.target.value) || 0));
  });
  $('[data-checkout]').addEventListener('click', (e) => {
    GR.toast('Prototype: this button goes to Shopify checkout.');
  });

  GR.cart.get();

  // ---------- quick add (delegated) ----------
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-quick-add]');
    if (!btn) return;
    e.preventDefault(); e.stopPropagation();
    const handle = btn.dataset.quickAdd;
    const sel = btn.dataset.grindFrom ? $(btn.dataset.grindFrom) : null;
    btn.classList.add('is-loading'); btn.setAttribute('aria-busy', 'true');
    try {
      const d = await GR.data;
      const p = d.byHandle[handle];
      await GR.cart.add({ handle, quantity: 1, options: { grind: sel ? sel.value : undefined } });
      const v = GR.variantFor(p, { grind: sel ? sel.value : undefined });
      GR.toast(`Added ${p.display_name}${v.title ? ', ' + v.title : ''}`, { action: { label: 'View cart', run: GR.openCart } });
    } catch (err) {
      GR.toast(err.message || 'Could not add to cart', { error: true });
    } finally {
      btn.classList.remove('is-loading'); btn.removeAttribute('aria-busy');
    }
  });

  // ---------- reveal on scroll ----------
  const io = 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches
    ? new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' })
    : null;
  GR.reveal = (root = document) => $$('.reveal:not(.is-in)', root).forEach((el) => (io ? io.observe(el) : el.classList.add('is-in')));
  if (!document.documentElement.classList.contains('motion')) GR.reveal();

  // ---------- newsletter ----------
  $$('[data-newsletter]').forEach((form) => {
    const input = $('[data-nl-input]', form);
    const label = $('[data-nl-label]', form);
    const err = $('[data-nl-error]', form);
    let channel = 'email';
    $$('[data-channel]', form).forEach((b) => b.addEventListener('click', () => {
      channel = b.dataset.channel;
      $$('[data-channel]', form).forEach((x) => { const on = x === b; x.setAttribute('aria-checked', on); x.setAttribute('aria-selected', on); });
      const wa = channel === 'whatsapp';
      input.type = wa ? 'tel' : 'email';
      input.inputMode = wa ? 'tel' : 'email';
      input.autocomplete = wa ? 'tel' : 'email';
      input.placeholder = wa ? '+91 98xxx xxxxx' : 'you@example.com';
      label.textContent = wa ? 'WhatsApp number' : 'Email address';
      input.value = ''; err.hidden = true; input.removeAttribute('aria-invalid');
      input.focus();
    }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      const ok = channel === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) : /^\+?[\d\s-]{10,15}$/.test(v);
      if (!ok) {
        err.textContent = channel === 'email' ? 'Enter a valid email, like you@example.com.' : 'Enter a 10-digit mobile number.';
        err.hidden = false; input.setAttribute('aria-invalid', 'true'); input.focus(); return;
      }
      const btn = $('button[type=submit]', form);
      btn.classList.add('is-loading');
      setTimeout(() => {
        form.hidden = true;
        const ok = form.parentElement.querySelector('[data-nl-success]');
        ok.hidden = false; ok.focus();
      }, 500);
    });
  });
})();

/* The hero has its own "Find your fuel" button, so the floating advisor button waits until the hero scrolls away. */
(function () {
  const hero = document.querySelector('.hero');
  const fab = document.querySelector('.advisor-fab');
  if (!hero || !fab || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(([en]) => fab.classList.toggle('is-tucked', en.intersectionRatio > 0.35), { threshold: [0, 0.35, 1] }).observe(hero);
})();

/* Once the visitor scrolls, the advisor pill shrinks to a small circle so it covers less content. */
(function () {
  const fab = document.querySelector('.advisor-fab');
  if (!fab) return;
  const set = () => fab.classList.toggle('is-compact', window.scrollY > 480);
  window.addEventListener('scroll', set, { passive: true });
  set();
})();


/* Subscription builder on the home page: one choice per row, live price, link carries the choice. */
(function () {
  const root = document.querySelector('[data-sub-builder]');
  if (!root) return;
  const go = document.querySelector('[data-sub-go]');
  const rhythm = document.querySelector('[data-sub-rhythm]');
  const state = {};
  root.querySelectorAll('[aria-checked="true"]').forEach((b) => (state[b.dataset.sub] = b.dataset.value));
  function sync() {
    const u = new URL(root.dataset.base + 'products/' + state.blend + '.html', location.href);
    u.searchParams.set('plan', 'subscribe');
    u.searchParams.set('grind', state.grind);
    u.searchParams.set('weeks', state.weeks);
    go.href = u.pathname + u.search;
    rhythm.textContent = 'every ' + state.weeks + ' weeks';
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sub]');
    if (!b) return;
    root.querySelectorAll('[data-sub="' + b.dataset.sub + '"]').forEach((x) => x.setAttribute('aria-checked', x === b));
    state[b.dataset.sub] = b.dataset.value;
    sync();
  });
  sync();
})();

/* Product page: gallery, variant picker, subscribe toggle, quantity, price in the button,
   sticky add to cart on mobile, brew-guide tabs. */
(function () {
  const root = document.querySelector('[data-product]');
  const GR = window.GR;

  // brew tabs (any page)
  document.querySelectorAll('[data-brew]').forEach((brew) => {
    const tabs = Array.from(brew.querySelectorAll('[role=tab]'));
    function select(t, focus) {
      tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; });
      if (focus) t.focus();
    }
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length], true); } });
    });
  });

  if (!root) return;
  const product = JSON.parse(root.querySelector('[data-product-json]').textContent);
  const form = root.querySelector('[data-product-form]');
  const atc = root.querySelector('[data-atc]');
  const qty = root.querySelector('[data-qty]');
  const freqWrap = root.querySelector('[data-freq-wrap]');
  const stickyBar = root.querySelector('[data-sticky-atc]');
  const stickyBtn = root.querySelector('[data-sticky-btn]');
  const stickyVariant = root.querySelector('[data-sticky-variant]');

  // ---- gallery ----
  const slides = root.querySelector('[data-slides]');
  const figs = Array.from(slides.children);
  const thumbs = root.querySelector('[data-thumbs]');
  const dots = root.querySelector('[data-dots]');
  if (figs.length > 1) {
    figs.forEach((f, i) => {
      const img = f.querySelector('img');
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', `Image ${i + 1} of ${figs.length}`);
      b.setAttribute('aria-selected', i === 0);
      b.innerHTML = img ? `<img src="${img.src}" alt="" width="80" height="80" loading="lazy" class="${f.classList.contains('pdp__slide--pack') ? 'is-pack' : ''}">` : '<span class="ph-art" data-tone="' + (product.placeholder_tone || 'gold') + '"><span class="ph-art__ball"></span></span>';
      b.addEventListener('click', () => slides.scrollTo({ left: f.offsetLeft - slides.offsetLeft, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
      thumbs.appendChild(b);
      dots.appendChild(document.createElement('span'));
    });
    const sync = () => {
      const i = Math.round(slides.scrollLeft / slides.clientWidth);
      thumbs.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-selected', i === j));
      dots.querySelectorAll('span').forEach((d, j) => d.classList.toggle('is-on', i === j));
    };
    slides.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
    slides.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); slides.scrollBy({ left: d * slides.clientWidth, behavior: 'smooth' }); } });
    sync();
  }

  // ---- state ----
  function state() {
    const fd = new FormData(form);
    return {
      grind: fd.get('grind') || undefined,
      pack: fd.get('pack') || undefined,
      plan: fd.get('plan'),
      weeks: fd.get('plan') === 'subscribe' ? Number(fd.get('freq')) : null,
      quantity: Math.max(1, Math.min(99, Number(qty.value) || 1)),
    };
  }
  function update() {
    const s = state();
    root.querySelectorAll('[data-selected]').forEach((el) => { if (s[el.dataset.selected]) el.textContent = s[el.dataset.selected]; });
    freqWrap.hidden = s.plan !== 'subscribe';
    const unit = s.plan === 'subscribe' ? product.sub_price : product.price;
    const total = unit * s.quantity;
    const saving = (product.price - product.sub_price) * s.quantity;
    atc.textContent = s.plan === 'subscribe' ? `Subscribe · ${GR.money(total)} · save ${GR.money(saving)}` : `Add to cart · ${GR.money(total)}`;
    stickyBtn.textContent = s.plan === 'subscribe' ? `Subscribe · ${GR.money(total)}` : `Add · ${GR.money(total)}`;
    stickyVariant.textContent = [s.grind, s.pack, s.plan === 'subscribe' ? `every ${s.weeks} weeks` : 'one-time'].filter(Boolean).join(' · ');
    root.querySelector('[data-step="-1"]').disabled = s.quantity <= 1;
  }
  form.addEventListener('change', update);
  root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { qty.value = Math.max(1, Math.min(99, (Number(qty.value) || 1) + Number(b.dataset.step))); update(); }));
  qty.addEventListener('input', update);

  const qp = new URL(location.href).searchParams;
  if (qp.get('plan') === 'subscribe') form.querySelector('input[name=plan][value=subscribe]').checked = true;
  if (qp.get('grind')) { const g = form.querySelector('input[name=grind][value="' + CSS.escape(qp.get('grind')) + '"]'); if (g) g.checked = true; }
  if (qp.get('weeks')) { const f = form.querySelector('select[name=freq]'); if (f) f.value = qp.get('weeks'); }
  update();

  // ---- add to cart ----
  async function add(btn) {
    const s = state();
    btn.classList.add('is-loading'); atc.disabled = true;
    try {
      await GR.cart.add({ handle: product.handle, quantity: s.quantity, options: { grind: s.grind, pack: s.pack }, selling_plan_weeks: s.weeks });
      btn.classList.remove('is-loading');
      const label = btn.textContent;
      btn.textContent = 'Added ✓';
      await new Promise((r) => setTimeout(r, 650));
      btn.textContent = label;
      update();
      GR.openCart();
    } catch (err) {
      GR.toast(err.message, { error: true });
    } finally {
      btn.classList.remove('is-loading'); atc.disabled = false;
    }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); add(atc); });
  stickyBtn.addEventListener('click', () => add(stickyBtn));

  // ---- sticky bar: shows once the main button scrolls away (mobile) ----
  const buy = root.querySelector('[data-buy]');
  const mq = matchMedia('(max-width: 1023px)');
  new IntersectionObserver(([en]) => {
    const show = !en.isIntersecting && en.boundingClientRect.top < 0;
    stickyBar.classList.toggle('is-visible', show);
    stickyBar.setAttribute('aria-hidden', !show);
    stickyBtn.tabIndex = show ? 0 : -1;
    document.body.classList.toggle('has-sticky-atc', show && mq.matches);
  }).observe(buy);

  // review button placeholder
  const rw = document.querySelector('[data-review-write]');
  rw && rw.addEventListener('click', () => GR.toast('Prototype: opens the reviews app form.'));
})();

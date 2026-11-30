/* Mock cart with the same request and response shape as Shopify's AJAX cart API
   (/cart.js, /cart/add.js, /cart/change.js). Going live means replacing `transport`
   with a fetch to those endpoints. Nothing else changes. */
(function () {
  const GR = (window.GR = window.GR || {});
  const BASE = window.GR_BASE || '';
  const STORE_KEY = 'gr-cart-v1';

  GR.money = (cents) => '₹' + Math.round(cents / 100).toLocaleString('en-IN');

  // ---- product data ----
  GR.data = fetch(BASE + 'data/products.json')
    .then((r) => r.json())
    .then((d) => {
      d.byHandle = Object.fromEntries(d.products.map((p) => [p.handle, p]));
      return d;
    });

  // Variant ids are derived so the same selection always maps to the same id.
  GR.variantFor = function (p, opts) {
    const grind = (p.options && p.options.grind) || [];
    const pack = (p.options && p.options.pack) || [];
    const g = opts.grind && grind.includes(opts.grind) ? opts.grind : grind[0];
    const k = opts.pack && pack.includes(opts.pack) ? opts.pack : pack[0];
    const id = p.id * 100 + Math.max(0, grind.indexOf(g)) * 10 + Math.max(0, pack.indexOf(k));
    const title = [g, k].filter(Boolean).join(' / ');
    return { id, title, grind: g, pack: k };
  };
  GR.sellingPlan = function (shop, weeks) {
    if (!weeks) return null;
    return { id: 9000 + Number(weeks), name: `Delivered every ${weeks} weeks, ${shop.subscription_discount_pct}% off`, weeks: Number(weeks) };
  };

  // ---- storage ----
  const empty = () => ({ token: 'proto-' + Date.now().toString(36), items: [], note: null, attributes: {}, currency: 'INR', item_count: 0, total_price: 0, original_total_price: 0, total_discount: 0, requires_shipping: true });
  function load() { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || empty(); } catch { return empty(); } }
  function save(c) { localStorage.setItem(STORE_KEY, JSON.stringify(c)); }
  function totals(c) {
    c.item_count = c.items.reduce((n, i) => n + i.quantity, 0);
    c.items.forEach((i) => { i.line_price = i.final_price * i.quantity; i.final_line_price = i.line_price; i.original_line_price = i.original_price * i.quantity; });
    c.total_price = c.items.reduce((n, i) => n + i.final_line_price, 0);
    c.original_total_price = c.items.reduce((n, i) => n + i.original_line_price, 0);
    c.total_discount = c.original_total_price - c.total_price;
    return c;
  }

  // ---- the one function to swap for production ----
  async function transport(endpoint, body) {
    await new Promise((r) => setTimeout(r, 220)); // feel the network
    const d = await GR.data;
    const cart = load();
    if (endpoint === '/cart.js') return cart;

    if (endpoint === '/cart/add.js') {
      for (const item of body.items) {
        const p = d.byHandle[item.handle];
        if (!p || !p.price) throw Object.assign(new Error('This product is not available yet.'), { status: 422 });
        const v = GR.variantFor(p, item.options || {});
        const unavailable = (p.unavailable && p.unavailable.pack) || [];
        if (unavailable.includes(v.pack)) throw Object.assign(new Error(`${v.pack} is sold out.`), { status: 422 });
        const plan = GR.sellingPlan(d.shop, item.selling_plan_weeks);
        const key = `${v.id}:${plan ? plan.id : 0}`;
        const price = plan ? Math.round((p.price * (100 - d.shop.subscription_discount_pct)) / 10000) * 100 : p.price;
        const existing = cart.items.find((i) => i.key === key);
        if (existing) existing.quantity += item.quantity || 1;
        else cart.items.push({
          key, id: v.id, variant_id: v.id, product_id: p.id, handle: p.handle,
          product_title: p.display_name, variant_title: v.title, title: `${p.display_name} - ${v.title}`,
          quantity: item.quantity || 1, price, final_price: price, original_price: p.price,
          image: p.image ? `assets/img/${p.image}` : null, image_cover: !!p.image_cover, placeholder_tone: p.placeholder_tone || null,
          url: `products/${p.handle}.html`, caffeine_mg: p.caffeine_mg || null,
          selling_plan_allocation: plan ? { selling_plan: plan, price, compare_at_price: p.price } : null,
          properties: {},
        });
      }
      save(totals(cart));
      return cart;
    }

    if (endpoint === '/cart/change.js') {
      const i = cart.items.findIndex((x) => x.key === body.id);
      if (i < 0) throw Object.assign(new Error('Item not found'), { status: 404 });
      if (body.quantity <= 0) cart.items.splice(i, 1);
      else cart.items[i].quantity = Math.min(99, body.quantity);
      save(totals(cart));
      return cart;
    }
    if (endpoint === '/cart/clear.js') { const c = empty(); save(c); return c; }
    throw new Error('Unknown endpoint ' + endpoint);
  }

  function emit(cart, detail = {}) { document.dispatchEvent(new CustomEvent('cart:updated', { detail: { cart, ...detail } })); return cart; }

  GR.cart = {
    get: () => transport('/cart.js').then((c) => emit(c)),
    add: (items) => transport('/cart/add.js', { items: [].concat(items) }).then((c) => emit(c, { added: [].concat(items) })),
    change: (key, quantity) => transport('/cart/change.js', { id: key, quantity }).then((c) => emit(c)),
    clear: () => transport('/cart/clear.js').then((c) => emit(c)),
  };
})();

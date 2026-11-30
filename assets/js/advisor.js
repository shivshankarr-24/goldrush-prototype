/* Fuel Advisor, prototype. The conversation is scripted; every number is calculated here in code,
   the way the serverless backend will do it (calculate_targets, build_stack). The model only talks.
   Guardrails from the brief: never plan above the caffeine budget, no medical claims, hand over
   on refunds, damage, anger or three misses in a row. */
(function () {
  const GR = window.GR;
  const BASE = window.GR_BASE || '';
  const $ = (s, r = document) => r.querySelector(s);
  const panel = $('[data-advisor]');
  if (!panel) return;
  const log = $('[data-advisor-log]', panel);
  const repliesEl = $('[data-advisor-replies]', panel);
  const form = $('[data-advisor-form]', panel);
  const text = $('[data-advisor-text]', panel);
  const fab = $('.advisor-fab');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = GR.esc;

  let gen = 0;            // bumps on restart so old flows stop
  let pending = null;     // the question waiting for an answer
  let misses = 0;
  let started = false;
  let profile = {};
  let plan = null;

  // ---------- open / close ----------
  function open() {
    fab.classList.add('is-hidden');
    fab.setAttribute('aria-expanded', 'true');
    GR.openLayer('advisor', panel, { overlay: matchMedia('(max-width: 767px)').matches, lock: matchMedia('(max-width: 767px)').matches, focus: '[data-advisor-text]', onClose: () => { fab.classList.remove('is-hidden'); fab.setAttribute('aria-expanded', 'false'); } });
    if (!started) { started = true; start(); }
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-advisor-open]')) { e.preventDefault(); open(); } });
  $('[data-advisor-close]', panel).addEventListener('click', () => GR.closeLayer());
  $('[data-advisor-restart]', panel).addEventListener('click', () => start());

  // ---------- chat primitives ----------
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
  function scroll() { log.scrollTop = log.scrollHeight; }
  function add(node) { log.appendChild(node); scroll(); return node; }
  function bubble(html, who = 'bot') { const d = document.createElement('div'); d.className = `msg msg--${who}`; d.innerHTML = html; return add(d); }
  async function say(html, delay = 420) {
    const g = gen;
    const t = add(Object.assign(document.createElement('div'), { className: 'msg msg--bot msg--typing', innerHTML: '<span></span><span></span><span></span>' }));
    t.setAttribute('aria-hidden', 'true');
    await wait(delay);
    t.remove();
    if (g !== gen) throw new Error('stale');
    return bubble(html);
  }
  function note(html) { const d = bubble(html); d.className = 'msg msg--note'; return d; }

  function setReplies(options) {
    repliesEl.innerHTML = '';
    (options || []).forEach((o) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'reply' + (o.quiet ? ' reply--quiet' : '');
      b.textContent = o.label;
      b.addEventListener('click', () => answer(o.label, o.value ?? o.label));
      repliesEl.appendChild(b);
    });
    requestAnimationFrame(scroll); setTimeout(scroll, 60);
  }

  // ask() resolves with the chosen value or typed text
  function ask(options, opts = {}) {
    const g = gen;
    setReplies(options);
    text.placeholder = opts.placeholder || 'Type a message';
    text.inputMode = opts.numeric ? 'decimal' : 'text';
    return new Promise((resolve) => { pending = { resolve, options: options || [], opts, g }; });
  }
  function answer(label, value) {
    if (!pending) return;
    bubble(esc(label), 'user');
    const p = pending; pending = null;
    setReplies([]);
    if (p.g === gen) p.resolve(value);
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = text.value.trim();
    if (!v) return;
    text.value = '';
    if (!pending) { bubble(esc(v), 'user'); freeText(v); return; }
    const hit = pending.options.find((o) => o.label.toLowerCase() === v.toLowerCase() || (o.match && o.match.test(v)));
    if (hit) return answer(hit.label, hit.value ?? hit.label);
    if (pending.opts.free) return answer(v, v);
    // typed something off-menu while a choice is open
    const p = pending; pending = null;
    bubble(esc(v), 'user');
    handleOffScript(v).then((handled) => {
      if (p.g !== gen) return;
      pending = p; setReplies(p.options);
      if (!handled) say('Pick one of the options below, or tap <b>Start over</b>.').catch(() => {});
    });
  });

  // ---------- data + maths (server code in production) ----------
  let D;
  const coffees = () => D.products.filter((p) => p.range === 'coffee' && !p.coming_soon).sort((a, b) => a.caffeine_mg - b.caffeine_mg);
  const by = (h) => D.byHandle[h];

  function calculateTargets(pr) {
    const base = { low: 200, medium: 300, high: 400 }[pr.tolerance] || 300;
    let budget = Math.min(base, D.shop.daily_caffeine_limit_mg);
    if (pr.weight) budget = Math.min(budget, Math.round(pr.weight * 5.7));     // about 5.7 mg/kg/day
    if (pr.health === 'pregnant') budget = Math.min(budget, 200);
    if (pr.health === 'heart' || pr.health === 'sensitive') budget = Math.min(budget, 200);
    const factor = { strength: 1.8, 'fat-loss': 1.8, endurance: 1.5, focus: 1.2 }[pr.goal] || 1.4;
    const protein = pr.weight ? Math.round(pr.weight * factor) : null;
    const bmi = pr.weight && pr.height ? Math.round((pr.weight / Math.pow(pr.height / 100, 2)) * 10) / 10 : null;
    return { budget, protein, bmi };
  }

  function buildStack(pr, t, forceBlend) {
    const pref = { endurance: ['inspired-by-jordan', 'inspired-by-tiger', 'inspired-by-bolt'], strength: ['inspired-by-bolt', 'inspired-by-jordan', 'inspired-by-tiger'], 'fat-loss': ['inspired-by-jordan', 'inspired-by-bolt', 'inspired-by-tiger'], focus: ['inspired-by-tiger', 'inspired-by-jordan', 'inspired-by-bolt'] }[pr.goal];
    let blend = forceBlend ? by(forceBlend) : (pref.map(by).find((p) => p && p.caffeine_mg <= t.budget));
    let half = false;
    if (!blend) { blend = coffees()[0]; half = true; }   // under 191 mg: half dose of Tiger
    const grind = { aeropress: 'Fine', 'french-press': 'Coarse', espresso: 'Very fine', 'pour-over': 'Medium', unsure: 'Whole bean' }[pr.brew] || 'Whole bean';
    const cupsPerWeek = { '1-2': 2, '3-4': 4, '5+': 6 }[pr.days] || 4;
    const weeksPerBag = 16 / cupsPerWeek;  // 250 g is about 16 cups at 15 g
    const weeks = [2, 4, 6].reduce((a, b) => (Math.abs(b - weeksPerBag) < Math.abs(a - weeksPerBag) ? b : a));
    const bomb = by('golden-protein-ball');
    const reasons = {
      blend: half
        ? `${blend.caffeine_mg} mg is above your ${t.budget} mg budget, so brew a half dose (8 g) for about ${Math.round(blend.caffeine_mg / 2)} mg.`
        : `${blend.caffeine_mg} mg a cup fits your ${t.budget} mg budget${pr.goal === 'focus' ? ' and keeps focus steady' : pr.goal === 'strength' ? ' and hits hard before lifting' : ' for long sessions'}.`,
      grind: `${grind} suits ${{ aeropress: 'Aeropress', 'french-press': 'French press', espresso: 'espresso', 'pour-over': 'pour-over', unsure: 'any brewer, grind fresh' }[pr.brew] || 'your brewer'}.`,
      bomb: `${bomb.protein_g} g protein a serving${t.protein ? `, toward your ${t.protein} g a day` : ''}. One on each training day.`,
      weeks: `About ${cupsPerWeek} cups a week, so a bag lasts ${Math.round(weeksPerBag)} weeks.`,
    };
    return { blend, grind, bomb, weeks, half, reasons };
  }

  // ---------- flows ----------
  async function start() {
    gen++; pending = null; misses = 0; profile = {}; plan = null;
    log.innerHTML = ''; setReplies([]);
    D = await GR.data;
    try {
      await say('Hi. I find your fuel in about 60 seconds. What do you need?', 250);
      const v = await ask([
        { label: 'Find my fuel', value: 'fuel', match: /fuel|recommend|which|blend|start/i },
        { label: 'Ask a question', value: 'faq', match: /question|ask/i },
        { label: 'Track my order', value: 'track', match: /track|order|where/i },
        { label: 'Manage my subscription', value: 'sub', match: /subscri|skip|pause|cancel/i },
      ]);
      if (v === 'fuel') return await findFuel();
      if (v === 'faq') return await faqFlow();
      if (v === 'track') return await trackFlow();
      if (v === 'sub') return await subFlow();
    } catch (e) { if (e.message !== 'stale') throw e; }
  }

  async function findFuel() {
    try {
      await say('What are you training for?');
      profile.goal = await ask([{ label: 'Endurance', value: 'endurance' }, { label: 'Strength', value: 'strength' }, { label: 'Fat loss', value: 'fat-loss' }, { label: 'Focus', value: 'focus' }]);
      await say('How many days a week?');
      profile.days = await ask([{ label: '1 to 2', value: '1-2' }, { label: '3 to 4', value: '3-4' }, { label: '5 or more', value: '5+' }]);
      await say('When do you usually train?');
      profile.time = await ask([{ label: 'Early morning', value: 'morning' }, { label: 'Midday', value: 'midday' }, { label: 'Evening', value: 'evening' }]);
      await say('How do you handle caffeine?');
      profile.tolerance = await ask([{ label: 'Low', value: 'low' }, { label: 'Medium', value: 'medium' }, { label: 'High', value: 'high' }]);
      await say('How do you brew?');
      profile.brew = await ask([{ label: 'Aeropress', value: 'aeropress' }, { label: 'French press', value: 'french-press' }, { label: 'Espresso', value: 'espresso' }, { label: 'Pour-over', value: 'pour-over' }, { label: 'Not sure', value: 'unsure' }]);
      await say('Height and weight? Like <b>175 cm, 72 kg</b>. It sets your protein target and caffeine budget.');
      for (;;) {
        const hw = await ask([{ label: 'Skip', value: 'skip', quiet: true }], { free: true, placeholder: '175 cm, 72 kg' });
        if (hw === 'skip') break;
        const nums = String(hw).match(/\d+(\.\d+)?/g) || [];
        const h = nums.map(Number).find((n) => n >= 120 && n <= 230);
        const w = nums.map(Number).find((n) => n >= 30 && n <= 200 && n !== h);
        if (w) { profile.weight = w; if (h) profile.height = h; break; }
        await say('I need a weight in kg, like <b>72 kg</b>. Or tap Skip.');
      }
      await say('Anything I should know? This only shapes the plan.');
      profile.health = await ask([{ label: 'Nothing', value: 'none' }, { label: 'Pregnant or breastfeeding', value: 'pregnant', match: /pregnan|breast/i }, { label: 'Heart condition', value: 'heart', match: /heart|blood pressure|bp/i }, { label: 'Caffeine sensitive', value: 'sensitive', match: /sensitiv|anxi|insomnia/i }]);
      if (profile.health === 'pregnant') note('Please check with your doctor before using our coffee. I\'ll keep your plan at or under 200 mg a day and skip Bolt.');
      if (profile.health === 'heart') note('Talk to a doctor before high-caffeine coffee. I\'ll keep your plan at or under 200 mg a day. Want a human? Type <b>talk to a person</b>.');
      return recommend();
    } catch (e) { if (e.message !== 'stale') throw e; }
  }

  function targetsCard(t) {
    const d = document.createElement('div');
    d.className = 'targets';
    d.innerHTML = `<div><b>${t.budget}</b><span>mg caffeine a day, max</span></div>
      <div><b>${t.protein ?? '–'}</b><span>${t.protein ? 'g protein a day' : 'protein: add weight'}</span></div>
      <div><b>${t.bmi ?? '–'}</b><span>${t.bmi ? 'BMI' : 'BMI: add height'}</span></div>`;
    return add(d);
  }
  function recCard(p, lines, actions) {
    const d = document.createElement('div');
    d.className = 'rec';
    d.innerHTML = `<div class="rec__img">${p.image ? `<img src="${BASE}assets/img/${p.image}" alt="" width="72" height="88">` : `<div class="ph-art" data-tone="${p.placeholder_tone}"><span class="ph-art__ball"></span></div>`}</div>
      <div class="rec__body"><span class="rec__name">${esc(p.display_name)}</span>${lines.map((l) => `<span class="${l.cls || 'rec__why'}">${l.html}</span>`).join('')}</div>`;
    if (actions) { const a = document.createElement('div'); a.className = 'rec__actions'; actions.forEach((x) => a.appendChild(x)); d.appendChild(a); }
    return add(d);
  }
  function btn(label, cls, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn--small ' + (cls || ''); b.textContent = label; b.addEventListener('click', () => fn(b)); return b; }

  async function recommend(forceBlend) {
    const t = calculateTargets(profile);
    plan = buildStack(profile, t, forceBlend);
    await say('Your numbers, calculated from your answers:');
    targetsCard(t);
    await say('Your stack:', 300);
    recCard(plan.blend, [
      { html: `${plan.blend.caffeine_mg} mg a cup · ${esc(plan.grind)} grind` + (plan.half ? ' · half dose' : ''), cls: 'rec__meta' },
      { html: esc(plan.reasons.blend) },
      { html: esc(plan.reasons.grind) },
    ]);
    recCard(plan.bomb, [
      { html: `${plan.bomb.protein_g} g protein ${esc(plan.bomb.protein_basis)} · ${GR.money(plan.bomb.price)}`, cls: 'rec__meta' },
      { html: esc(plan.reasons.bomb) },
    ]);
    if (profile.time === 'evening') note('Evening sessions: keep coffee at least 6 hours before bed.');
    const subTotal = Math.round(((plan.blend.price + plan.bomb.price) * (100 - D.shop.subscription_discount_pct)) / 10000) * 100;
    await say(`${esc(plan.reasons.weeks)} Subscribe every <b>${plan.weeks} weeks</b> for ${GR.money(subTotal)} a delivery, ${D.shop.subscription_discount_pct}% off.`);
    return afterRec();
  }

  async function addPlan(subscribe) {
    const weeks = subscribe ? plan.weeks : null;
    await GR.cart.add([
      { handle: plan.blend.handle, quantity: 1, options: { grind: plan.grind }, selling_plan_weeks: weeks },
      { handle: plan.bomb.handle, quantity: 1, selling_plan_weeks: weeks },
    ]);
  }

  async function afterRec() {
    const v = await ask([
      { label: `Subscribe and save ${D.shop.subscription_discount_pct}%`, value: 'sub', match: /subscri|save/i },
      { label: 'Add once', value: 'once', match: /once|add|cart|buy/i },
      { label: 'Swap blend', value: 'swap', match: /swap|change blend|other/i },
      { label: 'Change rhythm', value: 'freq', match: /rhythm|frequen|weeks/i },
      { label: 'Save my plan', value: 'save', quiet: true, match: /save|email/i },
      { label: 'Start over', value: 'restart', quiet: true },
    ]);
    if (v === 'restart') return start();
    if (v === 'sub' || v === 'once') {
      await addPlan(v === 'sub');
      await say(v === 'sub' ? `Added. Delivered every ${plan.weeks} weeks, ${D.shop.subscription_discount_pct}% off. Checkout happens on Shopify, I never take payment details.` : 'Added to your cart. Checkout happens on Shopify, I never take payment details.');
      const n = await ask([{ label: 'View cart', value: 'cart' }, { label: 'Save my plan', value: 'save', quiet: true }, { label: 'Done', value: 'done', quiet: true }]);
      if (n === 'cart') { GR.closeLayer(); GR.openCart(); return; }
      if (n === 'save') return savePlan();
      await say('Train hard. I\'m here if you need me.');
      return;
    }
    if (v === 'swap') {
      const t = calculateTargets(profile);
      const opts = coffees().filter((c) => c.handle !== plan.blend.handle).map((c) => ({ label: `${c.short_name || c.display_name.replace('Inspired By ', '')} · ${c.caffeine_mg} mg`, value: c.handle }));
      await say('Which one?');
      const h = await ask(opts);
      const c = by(h);
      if (c.caffeine_mg > t.budget) {
        await say(`${c.display_name} is ${c.caffeine_mg} mg a cup, over your ${t.budget} mg budget. I can't plan above it. Staying with ${plan.blend.display_name}.`);
        return afterRec();
      }
      return recommend(h);
    }
    if (v === 'freq') {
      await say('How often?');
      plan.weeks = Number(await ask(D.shop.subscription_frequencies.map((f) => ({ label: f.label, value: f.value }))));
      await say(`Done. Every ${plan.weeks} weeks.`);
      return afterRec();
    }
    if (v === 'save') return savePlan();
  }

  async function savePlan() {
    await say('Can I save your profile and email you this plan? Health answers are kept only as long as needed.');
    const ok = await ask([{ label: 'Yes, save it', value: 'yes' }, { label: 'No thanks', value: 'no', quiet: true }]);
    if (ok === 'no') { await say('Nothing saved.'); return plan ? afterRec() : null; }
    await say('Your email?');
    for (;;) {
      const e = await ask([], { free: true, placeholder: 'you@example.com' });
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) break;
      await say('That doesn\'t look like an email. Try again?');
    }
    note('Prototype: nothing is stored or sent. In the live store this goes to Klaviyo with your consent.');
    await say('Saved. Your plan is on its way.');
    return plan ? afterRec() : null;
  }

  async function faqFlow() {
    await say('Ask me anything about caffeine, grind, brewing or subscriptions.');
    const q = await ask(D.faq.slice(0, 3).map((f) => ({ label: f.q, value: f.q, quiet: true })), { free: true, placeholder: 'Type your question' });
    await freeText(q, true);
  }

  async function trackFlow() {
    await say('Your order number?');
    await ask([], { free: true, placeholder: '#1001' });
    await say('And the phone number on the order?');
    await ask([], { free: true, placeholder: '+91 98xxx xxxxx' });
    note('Prototype: in the live store I look this up in Shopify and Shiprocket and show the latest status.');
    return backToMenu();
  }
  async function subFlow() {
    await say('I\'ll send a secure link to skip, pause or change your subscription. Which email is it under?');
    await ask([], { free: true, placeholder: 'you@example.com' });
    note('Prototype: in the live store this sends a link to the subscription portal.');
    return backToMenu();
  }
  async function backToMenu() {
    const v = await ask([{ label: 'Find my fuel', value: 'fuel' }, { label: 'Start over', value: 'restart', quiet: true }]);
    return v === 'fuel' ? findFuel() : start();
  }
  async function handover(reason) {
    note(`Handing you to a person on WhatsApp with a summary of this chat${reason ? ` (${esc(reason)})` : ''}. Prototype: no message is sent.`);
  }

  // ---------- free text and guardrails ----------
  async function handleOffScript(v) {
    const s = v.toLowerCase();
    try {
      if (/refund|damag|broken|leak|angry|worst|terrible|complain|person|human|agent/.test(s)) { await say('Sorry about that. Let me get a person.'); await handover('requested'); return true; }
      if (/discount|coupon|code|offer|cheaper/.test(s)) { await say(`No codes from me. Subscribing saves ${D.shop.subscription_discount_pct}% on every bag, and shipping is free over ${GR.money(D.shop.free_shipping_threshold)}.`); return true; }
      if (/pregnan|breastfeed/.test(s)) { await say('Please check with your doctor first. If you go ahead, stay at or under 200 mg a day. Tiger is 191 mg a cup.'); return true; }
      if (/diabet|blood pressure|medicat|heart|doctor|lose weight|weight loss|cure/.test(s)) { await say('I can\'t give medical advice. A doctor or dietitian is the right call. Want a person from our team?'); await handover('medical question'); return true; }
      if (/decaf|energy drink|pre-?workout powder|gummies|bar\b|creatine|whey/.test(s)) { await say('We don\'t make that. Closest fit: Tiger at 191 mg for a lighter dose, or a Golden Protein Ball for 20 g protein.'); return true; }
      const f = D.faq.find((x) => x.q.toLowerCase().split(/\W+/).filter((w) => w.length > 4).some((w) => s.includes(w)));
      if (f) { await say(esc(f.a)); return true; }
    } catch (e) { if (e.message !== 'stale') throw e; return true; }
    return false;
  }

  async function freeText(v, fromFaq) {
    try {
      if (!D) D = await GR.data;
      if (/^(hi|hello|hey|start)/i.test(v)) return start();
      if (/blend|recommend|which|fuel|coffee for/i.test(v)) return findFuel();
      const handled = await handleOffScript(v);
      if (handled) { misses = 0; if (fromFaq) return backToMenu(); return; }
      misses++;
      if (misses >= 3) { await say('I\'m not getting this right.'); await handover('three missed answers'); misses = 0; return; }
      await say('I\'m not sure about that one yet. Try asking about caffeine, grind, brewing or subscriptions.');
      if (fromFaq) return backToMenu();
    } catch (e) { if (e.message !== 'stale') throw e; }
  }
})();

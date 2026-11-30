/* Collection filters. State lives in the URL (?range=coffee&level=high&goal=focus&moment=pre-workout),
   so filtered views can be linked and shared. On mobile the filters open in a drawer. */
(function () {
  const root = document.querySelector('[data-collection]');
  if (!root) return;
  const GR = window.GR;
  const cards = Array.from(root.querySelectorAll('[data-card]'));
  const groups = ['range', 'level', 'goal', 'moment'];
  const countEl = root.querySelector('[data-result-count]');
  const emptyEl = root.querySelector('[data-empty]');
  const activeEl = root.querySelector('[data-active-filters]');
  const filterCountEls = root.querySelectorAll('[data-filter-count]');
  const labels = {};
  root.querySelectorAll('[data-filter]').forEach((b) => (labels[b.dataset.filter + ':' + b.dataset.value] = b.dataset.label || b.textContent.trim()));

  function readState() {
    const u = new URL(location.href);
    const s = {};
    groups.forEach((g) => (s[g] = (u.searchParams.get(g) || '').split(',').filter(Boolean)));
    return s;
  }
  function writeState(s) {
    const u = new URL(location.href);
    groups.forEach((g) => (s[g].length ? u.searchParams.set(g, s[g].join(',')) : u.searchParams.delete(g)));
    history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
  }
  function matches(card, s) {
    const data = { range: [card.dataset.range], level: [card.dataset.level], goal: (card.dataset.goal || '').split(' '), moment: (card.dataset.moment || '').split(' ') };
    return groups.every((g) => !s[g].length || s[g].some((v) => data[g].includes(v)));
  }
  function apply(s) {
    let n = 0;
    cards.forEach((c) => { const ok = matches(c, s); c.hidden = !ok; if (ok) n++; });
    root.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', s[b.dataset.filter].includes(b.dataset.value)));
    const bundle = root.querySelector('[data-bundle-tile]');
    if (bundle) bundle.hidden = s.range.length > 0 && !s.range.includes('bundles') && !s.range.includes('coffee');
    countEl.textContent = `${n} product${n === 1 ? '' : 's'}`;
    emptyEl.hidden = n > 0;
    const active = groups.flatMap((g) => s[g].map((v) => [g, v]));
    filterCountEls.forEach((el) => { el.textContent = active.length ? `(${active.length})` : ''; });
    activeEl.innerHTML = active.map(([g, v]) => `<button class="chip chip--solid" type="button" data-remove-filter="${g}:${v}" aria-label="Remove filter ${GR.esc(labels[g + ':' + v] || v)}">${GR.esc(labels[g + ':' + v] || v)} <span aria-hidden="true">×</span></button>`).join('')
      + (active.length ? '<button class="link small" type="button" data-clear-filters>Clear all</button>' : '');
    activeEl.hidden = !active.length;
  }

  // counts per filter value, from the cards on the page
  root.querySelectorAll('[data-filter]').forEach((b) => {
    const g = b.dataset.filter, v = b.dataset.value;
    const n = cards.filter((c) => matches(c, { range: [], level: [], goal: [], moment: [], [g]: [v] })).length;
    const span = document.createElement('span');
    span.className = 'chip__count';
    span.textContent = n;
    span.setAttribute('aria-label', n + ' products');
    b.appendChild(span);
    if (!n) b.disabled = true;
  });

  let state = readState();
  apply(state);

  root.addEventListener('click', (e) => {
    const f = e.target.closest('[data-filter]');
    const rm = e.target.closest('[data-remove-filter]');
    const clear = e.target.closest('[data-clear-filters]');
    if (f) {
      const g = f.dataset.filter, v = f.dataset.value;
      state[g] = state[g].includes(v) ? state[g].filter((x) => x !== v) : [...state[g], v];
    } else if (rm) {
      const [g, v] = rm.dataset.removeFilter.split(':');
      state[g] = state[g].filter((x) => x !== v);
    } else if (clear) {
      groups.forEach((g) => (state[g] = []));
    } else return;
    writeState(state);
    apply(state);
  });

  // mobile drawer
  const panel = root.querySelector('[data-filter-panel]');
  const openBtn = root.querySelector('[data-filters-open]');
  openBtn && openBtn.addEventListener('click', () => {
    openBtn.setAttribute('aria-expanded', 'true');
    GR.openLayer('filters', panel, { animated: true, onClose: () => openBtn.setAttribute('aria-expanded', 'false') });
  });
  root.querySelectorAll('[data-filters-close]').forEach((b) => b.addEventListener('click', () => GR.closeLayer()));
  const mq = matchMedia('(min-width: 1024px)');
  function syncPanel() { if (mq.matches) { if (GR.layerName() === 'filters') GR.closeLayer(true); panel.hidden = false; } else if (GR.layerName() !== 'filters') panel.hidden = true; }
  mq.addEventListener('change', syncPanel);
  syncPanel();
})();

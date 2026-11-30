/* Choose your rush: tabs on the caffeine scale. On mobile the active blend's card shows;
   on desktop all three show and the active one is outlined. Arrow keys move between blends. */
(function () {
  const root = document.querySelector('[data-blend-picker]');
  if (!root) return;
  const tabs = Array.from(root.querySelectorAll('[data-blend-tab]'));
  const fill = root.querySelector('[data-scale-fill]');

  function select(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      root.querySelector(`[data-blend-panel="${t.dataset.blendTab}"]`).classList.toggle('is-active', on);
    });
    fill.parentElement.style.setProperty('--fill', (Number(tab.dataset.mg) / 400) * 100 + '%');
    if (focus) tab.focus();
  }
  const grid = root.querySelector('.bp-grid');
  const engage = () => grid.classList.add('is-engaged');
  root.addEventListener('pointerenter', engage, { once: true });
  root.addEventListener('focusin', engage, { once: true });
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === 'Home') { e.preventDefault(); select(tabs[0], true); }
      if (e.key === 'End') { e.preventDefault(); select(tabs[tabs.length - 1], true); }
      if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length], true); }
    });
  });
  // clicking a card on desktop selects it too
  root.querySelectorAll('[data-blend-panel]').forEach((panel) => panel.addEventListener('pointerenter', () => {
    if (matchMedia('(min-width: 900px)').matches) select(tabs.find((t) => t.dataset.blendTab === panel.dataset.blendPanel));
  }));
  select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
})();

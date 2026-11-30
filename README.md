# Goldrush Sports Coffee: Phase 1 prototype

The HTML/CSS/JS prototype from the Goldrush design and build brief: design system plus Home, Category, Product and About. It is built so each piece moves into a Shopify Online Store 2.0 theme without a rewrite.

## Live preview

GitHub Pages builds and publishes the site on every push to `main` (see `.github/workflows/pages.yml`). The preview is marked noindex so search engines leave it out.

## Run it

Needs Node 18 or newer. Nothing to install.

```
node serve.mjs
```

Open http://localhost:4173. The server rebuilds `dist/` whenever a template, section, style, script or `data/products.json` changes. To build once without serving: `node build.mjs`.

## How it maps to Shopify

| Prototype | Shopify theme |
|---|---|
| `layout/theme.html` | `layout/theme.liquid` |
| `index.html`, `collection.html`, `product.html`, `about.html` | `templates/index.json`, `collection.json`, `product.json`, `page.about.json` |
| `sections/*.html` (one per section, own CSS file) | `sections/*.liquid`, each with a settings schema |
| `snippets/*.html` | `snippets/*.liquid` |
| `assets/css/tokens.css` | theme settings (colours, fonts, radius) |
| `data/products.json` | products, variants, `goldrush.*` metafields, shop metafields |
| `assets/js/cart.js` `transport()` | Shopify AJAX cart API (`/cart/add.js`, `/cart/change.js`, `/cart.js`) |
| `snippets/advisor.html` + `assets/js/advisor.js` | theme app embed plus the serverless Claude backend |

Templates already use Liquid syntax (`{% section %}`, `{% render %}`, `{% for %}`, `{{ product.price | money }}`), rendered by a small engine in `build.mjs`. Most sections convert by renaming the file and adding a `{% schema %}`.

Every page section is self-contained: its own partial in `sections/` and its own file in `assets/css/section-*.css`. Colours, type, spacing, radius and motion come only from `tokens.css`. Product names, prices, caffeine, protein and copy come only from `data/products.json`.

## What works

- Mock cart, end to end: quick add, variants, subscribe and save (selling plans), quantity, remove, free-shipping progress, one cross-sell, toasts. Persists in localStorage.
- Category filters (range, caffeine level, goal, moment) kept in the URL, mobile filter drawer.
- Product page: gallery (swipe on mobile, thumbnails on desktop), grind and pack pills with sold-out crossed out, subscribe toggle with the saving in the button, sticky add to cart on mobile, caffeine meter or nutrition panel, brew-guide tabs, FAQ.
- Fuel Advisor (scripted prototype): find my fuel, FAQ, order tracking and subscription stubs. Caffeine budget, protein target, BMI and plan rhythm are calculated in code. Guardrails: never above the caffeine budget, pregnancy and heart warnings, no medical advice, hand-over on refunds, damage, anger or three misses.
- Accessibility basics: skip link, focus rings, focus trapped in the cart, menu, filters and chat, Escape closes them, 44 px targets, alt text, reduced motion.

## Waiting on the client

Shown on the site as clearly marked placeholders:

- Lifestyle photography (licensed Unsplash photos stand in, tagged "Stock placeholder").
- Fuel Bomb packshots and full nutrition. Chocolate Hemp and Pistachio Rose protein is "TBC".
- SVG logo and transparent packshots (the current site's PNGs are used).
- FSSAI number: 11224333002261 is read from the pack label and needs confirming.
- Support email, phone and social links.
- Permission to feature C.S. Santosh and Tim Sharma. Their quotes are verbatim from the current site.
- Product reviews (the home page quotes are from the current site, some about the café).
- Per-blend origins. The five sourcing countries are shown at brand level.
- Whether a 500 g pack exists. It is shown crossed out to demo the sold-out state.

## Credits

Photos from Unsplash (Unsplash License): Munbaik Cycling Clothing (hero), Alexander Red, Charles Gaudreault, Sincerely Media, SUNDAY II SUNDAY, Monaz Hastam, Clint McKoy, Miguel A Amutio, Andrew Tanglao, Ophélie Pgt, Nature Zen, sheri silver, GC Libraries Creative Tech Lab, Mir Jamshed, Markus Spiske, tabitha turner, Mike Kenneally, Steffan Mitchell, Nathan Dumlao, Anastasiia Chepinska, Faith & Yarn. Every stock photo is tagged on the site as a placeholder. Fonts: Fraunces and Inter (SIL Open Font License). Product art and logo: Goldrush.

## Design run

Built with the cook skill over five rounds of build, screenshots and fresh-context critic scoring. The run state (references, ledger, stills) is kept locally and is not part of this repo.

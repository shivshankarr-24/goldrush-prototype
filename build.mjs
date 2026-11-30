// Goldrush prototype build.
// Renders the four templates with a tiny Liquid-style engine so every section
// and snippet already uses Shopify syntax: {% section %}, {% render %}, {% for %},
// {% if %}, {% assign %}, {{ value | filter }}. Output goes to dist/.
//
// Usage: node build.mjs        (one build)
//        node build.mjs --watch (rebuild on change)

import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, rmSync, existsSync, watch } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// ---------- template engine ----------

function tokenize(src) {
  const out = [];
  const re = /\{\{-?\s*([\s\S]*?)\s*-?\}\}|\{%-?\s*([\s\S]*?)\s*-?%\}/g;
  let last = 0, m;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push({ t: 'text', v: src.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ t: 'out', v: m[1] });
    else out.push({ t: 'tag', v: m[2] });
    last = re.lastIndex;
  }
  if (last < src.length) out.push({ t: 'text', v: src.slice(last) });
  return out;
}

function parse(tokens, stopAt = []) {
  const nodes = [];
  while (tokens.length) {
    const tok = tokens[0];
    if (tok.t === 'tag') {
      const name = tok.v.split(/\s+/)[0];
      if (stopAt.includes(name)) return nodes;
      tokens.shift();
      if (name === 'comment') { while (tokens.length && !(tokens[0].t === 'tag' && tokens[0].v === 'endcomment')) tokens.shift(); tokens.shift(); continue; }
      if (name === 'if' || name === 'unless') {
        const branches = [];
        let cond = tok.v.slice(name.length).trim();
        if (name === 'unless') cond = `not (${cond})`;
        for (;;) {
          const body = parse(tokens, ['elsif', 'else', 'endif', 'endunless']);
          branches.push({ cond, body });
          const end = tokens.shift();
          if (!end) throw new Error('unclosed if: ' + tok.v);
          const en = end.v.split(/\s+/)[0];
          if (en === 'elsif') { cond = end.v.slice(5).trim(); continue; }
          if (en === 'else') { branches.push({ cond: 'true', body: parse(tokens, ['endif', 'endunless']) }); tokens.shift(); }
          break;
        }
        nodes.push({ k: 'if', branches });
      } else if (name === 'for') {
        const m = tok.v.match(/^for\s+(\w+)\s+in\s+(.+?)(?:\s+limit:\s*(\d+))?$/);
        if (!m) throw new Error('bad for: ' + tok.v);
        const body = parse(tokens, ['else', 'endfor']);
        let empty = [];
        const end = tokens.shift();
        if (end.v === 'else') { empty = parse(tokens, ['endfor']); tokens.shift(); }
        nodes.push({ k: 'for', v: m[1], expr: m[2], limit: m[3] ? +m[3] : null, body, empty });
      } else {
        nodes.push({ k: 'tag', v: tok.v });
      }
    } else {
      tokens.shift();
      nodes.push(tok.t === 'text' ? { k: 'text', v: tok.v } : { k: 'out', v: tok.v });
    }
  }
  return nodes;
}

const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function lookup(path, scope) {
  path = path.trim();
  if (path === 'true') return true;
  if (path === 'false') return false;
  if (path === 'nil' || path === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
  if (/^'.*'$|^".*"$/.test(path)) return path.slice(1, -1);
  const parts = path.match(/[^.[\]]+/g) || [];
  let v = scope;
  for (const p of parts) {
    if (v == null) return undefined;
    if (p === 'size') v = Array.isArray(v) || typeof v === 'string' ? v.length : Object.keys(v).length;
    else if (p === 'first') v = Array.isArray(v) ? v[0] : v[p];
    else if (p === 'last') v = Array.isArray(v) ? v[v.length - 1] : v[p];
    else v = v[/^\d+$/.test(p) ? +p : p];
  }
  return v;
}

function truthy(v) { return !(v === false || v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)); }

function evalCond(expr, scope) {
  expr = expr.trim();
  if (expr.startsWith('not (') && expr.endsWith(')')) return !evalCond(expr.slice(5, -1), scope);
  const or = splitTop(expr, ' or ');
  if (or.length > 1) return or.some((e) => evalCond(e, scope));
  const and = splitTop(expr, ' and ');
  if (and.length > 1) return and.every((e) => evalCond(e, scope));
  const m = expr.match(/^(.+?)\s*(==|!=|>=|<=|>|<|contains)\s*(.+)$/);
  if (m) {
    const a = evalExpr(m[1], scope), b = evalExpr(m[3], scope);
    switch (m[2]) {
      case '==': return a == b;
      case '!=': return a != b;
      case '>': return a > b;
      case '<': return a < b;
      case '>=': return a >= b;
      case '<=': return a <= b;
      case 'contains': return Array.isArray(a) ? a.includes(b) : String(a ?? '').includes(b);
    }
  }
  return truthy(evalExpr(expr, scope));
}

function splitTop(s, sep) {
  const out = []; let depth = 0, q = null, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = null; cur += c; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (depth === 0 && s.startsWith(sep, i)) { out.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

const FILTERS = {
  money: (v) => (v == null ? '' : '₹' + (v / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })),
  money_raw: (v) => (v == null ? '' : String(Math.round(v / 100))),
  json: (v) => JSON.stringify(v).replace(/</g, '\\u003c'),
  join: (v, sep = ', ') => (Array.isArray(v) ? v.join(sep) : v),
  default: (v, d) => (truthy(v) ? v : d),
  upcase: (v) => String(v ?? '').toUpperCase(),
  downcase: (v) => String(v ?? '').toLowerCase(),
  handleize: (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  times: (v, n) => Number(v) * Number(n),
  divided_by: (v, n) => Number(v) / Number(n),
  minus: (v, n) => Number(v) - Number(n),
  plus: (v, n) => Number(v) + Number(n),
  round: (v, n = 0) => Number(Number(v).toFixed(n)),
  pct: (v, of) => Math.round((Number(v) / Number(of)) * 1000) / 10,
  asset_img: (v, base) => `${base}assets/img/${v}`,
  product_url: (p, base) => `${base}products/${p.handle}.html`,
  raw: (v) => v,
  escape: (v) => escapeHtml(v ?? ''),
  append: (v, s) => String(v ?? '') + s,
  prepend: (v, s) => s + String(v ?? ''),
  where: (arr, key, val) => (arr || []).filter((x) => (val === undefined ? truthy(x[key]) : Array.isArray(x[key]) ? x[key].includes(val) : x[key] == val)),
  find: (arr, key, val) => (arr || []).find((x) => x[key] == val),
  map: (arr, key) => (arr || []).map((x) => x[key]),
  first: (arr) => (arr || [])[0],
  size: (v) => (v == null ? 0 : v.length ?? Object.keys(v).length),
  stars: (v) => { const n = Math.round(Number(v) || 0); return '★'.repeat(n) + '☆'.repeat(5 - n); },
};

function evalExpr(expr, scope) {
  const [head, ...filters] = splitTop(expr, '|').map((s) => s.trim());
  let v = lookup(head, scope);
  let escaped = true;
  for (const f of filters) {
    const i = f.indexOf(':');
    const name = (i < 0 ? f : f.slice(0, i)).trim();
    const args = i < 0 ? [] : splitTop(f.slice(i + 1), ',').map((a) => lookup(a, scope));
    if (!FILTERS[name]) throw new Error('unknown filter: ' + name);
    if (name === 'raw' || name === 'json') escaped = false;
    v = FILTERS[name](v, ...args);
  }
  evalExpr.lastRaw = !escaped;
  return v;
}

function render(nodes, scope, ctx) {
  let out = '';
  for (const n of nodes) {
    if (n.k === 'text') out += n.v;
    else if (n.k === 'out') {
      const v = evalExpr(n.v, scope);
      const raw = evalExpr.lastRaw;
      out += v == null ? '' : raw ? String(v) : escapeHtml(v);
    } else if (n.k === 'if') {
      for (const b of n.branches) if (evalCond(b.cond, scope)) { out += render(b.body, scope, ctx); break; }
    } else if (n.k === 'for') {
      let list = evalExpr(n.expr, scope) || [];
      if (!Array.isArray(list)) list = Object.values(list);
      if (n.limit) list = list.slice(0, n.limit);
      if (!list.length) { out += render(n.empty, scope, ctx); continue; }
      list.forEach((item, i) => {
        const s = Object.create(scope);
        s[n.v] = item;
        s.forloop = { index: i + 1, index0: i, first: i === 0, last: i === list.length - 1, length: list.length };
        out += render(n.body, s, ctx);
      });
    } else if (n.k === 'tag') out += runTag(n.v, scope, ctx);
  }
  return out;
}

function runTag(v, scope, ctx) {
  let m;
  if ((m = v.match(/^section\s+'([\w-]+)'(.*)$/))) {
    ctx.sections.add(m[1]);
    const inner = renderFile(`sections/${m[1]}.html`, scope, ctx);
    return `<!-- section: ${m[1]} -->\n<div class="shopify-section" id="section-${m[1]}" data-section="${m[1]}">${inner}</div>\n`;
  }
  if ((m = v.match(/^render\s+'([\w-]+)'\s*,?\s*(.*)$/))) {
    const s = Object.create(scope);
    for (const pair of splitTop(m[2], ',').filter((x) => x.trim())) {
      const i = pair.indexOf(':');
      s[pair.slice(0, i).trim()] = evalExpr(pair.slice(i + 1), scope);
    }
    return renderFile(`snippets/${m[1]}.html`, s, ctx);
  }
  if ((m = v.match(/^assign\s+(\w+)\s*=\s*(.+)$/))) { scope[m[1]] = evalExpr(m[2], scope); return ''; }
  if ((m = v.match(/^capture\s+(\w+)$/))) throw new Error('capture not supported');
  throw new Error('unknown tag: ' + v);
}

const cache = new Map();
function renderFile(path, scope, ctx) {
  if (!cache.has(path)) cache.set(path, parse(tokenize(read(path))));
  return render(cache.get(path), scope, ctx);
}

// ---------- data ----------

function loadData() {
  const d = JSON.parse(read('data/products.json'));
  const byHandle = Object.fromEntries(d.products.map((p) => [p.handle, p]));
  const sellable = d.products.filter((p) => !p.coming_soon);
  for (const p of d.products) {
    p.url_path = `products/${p.handle}.html`;
    p.short_name = p.display_name.replace(/^Inspired By /, '').replace(/ Ball$/, '');
    if (p.caffeine_mg) p.caffeine_pct = Math.round((p.caffeine_mg / d.shop.daily_caffeine_limit_mg) * 1000) / 10;
    if (p.price) p.sub_price = Math.round((p.price * (100 - d.shop.subscription_discount_pct)) / 10000) * 100;
    p.key_number = p.caffeine_mg ? { value: p.caffeine_mg, unit: 'mg', label: 'caffeine per cup' }
      : null;
    // non-enumerable so `{{ product | json }}` doesn't follow the circular pairing
    Object.defineProperty(p, 'pairs', { value: p.pairs_with ? byHandle[p.pairs_with] : null, enumerable: false });
  }
  for (const p of d.products) {
    if (!p.pairs) continue;
    const others = d.products.filter((x) => !x.coming_soon && x.handle !== p.handle && x !== p.pairs && x.range !== p.range);
    const sameRange = d.products.filter((x) => !x.coming_soon && x.handle !== p.handle && x !== p.pairs && x.range === p.range);
    Object.defineProperty(p, 'stack', { value: [p.pairs, ...others, ...sameRange].slice(0, 3), enumerable: false });
  }
  return {
    ...d,
    by_handle: byHandle,
    coffees: d.products.filter((p) => p.range === 'coffee').sort((a, b) => a.caffeine_mg - b.caffeine_mg),
    fuel_bombs: d.products.filter((p) => p.range === 'fuel-bombs'),
    sellable,
    coming_soon: d.products.filter((p) => p.coming_soon),
    ranges: [
      { handle: 'coffee', title: 'Coffee' },
      { handle: 'fuel-bombs', title: 'Fuel Bombs' },
      { handle: 'bundles', title: 'Bundles' },
      { handle: 'merch', title: 'Merch' },
    ],
    caffeine_levels: [
      { handle: 'low', title: 'Low', note: 'under 200 mg' },
      { handle: 'medium', title: 'Medium', note: '200 to 300 mg' },
      { handle: 'high', title: 'High', note: '300 mg plus' },
    ],
    goals: [
      { handle: 'endurance', title: 'Endurance' },
      { handle: 'strength', title: 'Strength' },
      { handle: 'fat-loss', title: 'Fat loss' },
      { handle: 'focus', title: 'Focus' },
    ],
  };
}

// ---------- pages ----------

function page(template, outPath, base, extra, data) {
  const ctx = { sections: new Set() };
  const scope = { ...data, base, template, ...extra };
  scope.content_for_layout = renderFile(`${template}.html`, scope, ctx);
  const html = renderFile('layout/theme.html', scope, ctx);
  const full = join(DIST, outPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, html);
  return outPath;
}

function bundle(dir, files, out) {
  const parts = files.map((f) => `/* ${f} */\n` + readFileSync(join(dir, f), 'utf8'));
  writeFileSync(join(DIST, out), parts.join('\n'));
}

function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const e of readdirSync(src, { withFileTypes: true })) {
    if (e.isDirectory()) copyDir(join(src, e.name), join(dst, e.name));
    else copyFileSync(join(src, e.name), join(dst, e.name));
  }
}

function build() {
  cache.clear();
  const t0 = Date.now();
  const data = loadData();
  if (existsSync(DIST)) for (const e of readdirSync(DIST)) rmSync(join(DIST, e), { recursive: true, force: true });
  mkdirSync(join(DIST, 'assets'), { recursive: true });

  const out = [];
  out.push(page('index', 'index.html', '', { page_title: 'Goldrush Sports Coffee | Performance coffee and Fuel Bombs' }, data));
  out.push(page('collection', 'collections/all.html', '../', { page_title: 'Shop all | Goldrush' }, data));
  for (const p of data.sellable) out.push(page('product', `products/${p.handle}.html`, '../', { product: p, page_title: `${p.display_name} | Goldrush` }, data));
  out.push(page('about', 'pages/about.html', '../', { page_title: 'Our story | Goldrush' }, data));

  // CSS: tokens first, then base and components, then one file per section.
  const css = readdirSync(join(ROOT, 'assets/css'));
  const order = ['tokens.css', 'base.css', 'components.css'];
  bundle(join(ROOT, 'assets/css'), [...order, ...css.filter((f) => !order.includes(f)).sort()], 'assets/theme.css');
  const js = ['cart.js', 'ui.js', 'blend-picker.js', 'collection.js', 'product.js', 'advisor.js', 'motion.js'];
  bundle(join(ROOT, 'assets/js'), js, 'assets/theme.js');
  copyDir(join(ROOT, 'assets/img'), join(DIST, 'assets/img'));
  copyDir(join(ROOT, 'assets/fonts'), join(DIST, 'assets/fonts'));
  copyDir(join(ROOT, 'assets/vendor'), join(DIST, 'assets/vendor'));
  mkdirSync(join(DIST, 'data'), { recursive: true });
  copyFileSync(join(ROOT, 'data/products.json'), join(DIST, 'data/products.json'));
  // client preview: keep it out of search engines
  writeFileSync(join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');

  console.log(`built ${out.length} pages in ${Date.now() - t0} ms`);
}

// one build at a time: a lock file in dist's parent folder, released when the build ends
import { openSync, closeSync, unlinkSync, statSync as statLock } from 'node:fs';
const LOCK = join(ROOT, '.build.lock');
function withLock(fn) {
  const start = Date.now();
  for (;;) {
    try { closeSync(openSync(LOCK, 'wx')); break; } catch {
      try { if (Date.now() - statLock(LOCK).mtimeMs > 15000) { unlinkSync(LOCK); continue; } } catch {}
      if (Date.now() - start > 20000) throw new Error('build lock busy');
      const t = Date.now(); while (Date.now() - t < 100) {}
    }
  }
  try { fn(); } finally { try { unlinkSync(LOCK); } catch {} }
}
try { withLock(build); } catch (e) { console.error('BUILD FAILED:', e.message); if (!process.argv.includes('--watch')) process.exit(1); }

if (process.argv.includes('--watch')) {
  let timer;
  for (const d of ['', 'sections', 'snippets', 'layout', 'assets/css', 'assets/js', 'data']) {
    watch(join(ROOT, d), (ev, file) => {
      if (d === '' && !/^(index|collection|product|about)\.html$/.test(file || '')) return; // ignore dist/ and other root files
      clearTimeout(timer); timer = setTimeout(() => { try { withLock(build); } catch (e) { console.error('BUILD FAILED:', e.message); } }, 120); });
  }
  console.log('watching for changes');
}

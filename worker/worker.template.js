/* Daily Dish short links.
 *   POST /api/bowl   from krillion.io only: stores one bowl, answers {id, url}
 *   GET  /<id>       the read-only bowl page, with that bowl built in
 *   GET  /           the same page; older links carry the bowl after the #
 * Storage: the BOWLS KV namespace, one JSON value per id, deleted automatically after one year.
 */
const PAGE = __PAGE_HTML__;
const ALLOWED_ORIGINS = ['https://krillion.io', 'https://www.krillion.io'];
const ID_CHARS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/l/I
const ID_LEN = 6;
const MAX_BODY = 8192;

function cors(origin) {
  return ALLOWED_ORIGINS.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : { Vary: 'Origin' };
}
const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
const CTRL = new RegExp('[' + String.fromCharCode(0) + '-' + String.fromCharCode(31) + String.fromCharCode(127) + ']', 'g');
const str = (v, max) => String(v ?? '').replace(CTRL, ' ').trim().slice(0, max);

function clean(b) {
  if (!b || typeof b !== 'object') return null;
  const c = String(b.c || '');
  if (!/^[xpcfsdg]{1,40}$/.test(c)) return null;
  const n = Number.isInteger(b.n) && b.n > 0 && b.n < 1e6 ? b.n : 0;
  const t = Number.isInteger(b.t) && b.t >= 0 && b.t <= 10000 ? b.t : 0;
  const a = (Array.isArray(b.a) ? b.a : []).slice(0, c.length).map(x => str(x, 120));
  const q = (Array.isArray(b.q) ? b.q : []).slice(0, c.length).map(x => str(x, 200));
  return { v: 1, n, t, c, a, q };
}
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_LEN));
  let id = '';
  for (const x of bytes) id += ID_CHARS[x % ID_CHARS.length];
  return id;
}
function esc(s) { return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function page(bowl) {
  let html = PAGE;
  if (bowl) {
    const title = `Krillion${bowl.n ? ' #' + bowl.n : ''} · ${bowl.t} · Daily Dish`;
    const desc = 'A Krillion dive, served as a noodle bowl. Hover each topping to see the answer.';
    html = html.replace('<title>Daily Dish</title>', `<title>${esc(title)}</title>\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(desc)}">\n<meta property="og:type" content="website">`);
    const LS = new RegExp(String.fromCharCode(0x2028), 'g'), PS = new RegExp(String.fromCharCode(0x2029), 'g');
    const data = JSON.stringify(bowl).replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');
    html = html.replace('<div id="stage"></div>', `<script>window.__BOWL__=${data};</script>\n<div id="stage"></div>`);
  }
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': bowl ? 'public, max-age=3600' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    if (url.pathname === '/api/bowl') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
      if (request.method !== 'POST') return json({ error: 'method' }, 405, cors(origin));
      if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'origin' }, 403, cors(origin));
      const len = Number(request.headers.get('Content-Length') || 0);
      if (len > MAX_BODY) return json({ error: 'too big' }, 413, cors(origin));
      const text = await request.text();
      if (text.length > MAX_BODY) return json({ error: 'too big' }, 413, cors(origin));
      let bowl;
      try { bowl = clean(JSON.parse(text)); } catch (e) { bowl = null; }
      if (!bowl) return json({ error: 'bad bowl' }, 400, cors(origin));
      let id = '';
      for (let i = 0; i < 5; i++) { const t = newId(); if (!(await env.BOWLS.get(t))) { id = t; break; } }
      if (!id) return json({ error: 'busy' }, 503, cors(origin));
      await env.BOWLS.put(id, JSON.stringify({ ...bowl, at: Date.now() }), { expirationTtl: 60 * 60 * 24 * 365 }); // kept for one year, then deleted
      return json({ id, url: `${url.origin}/${id}` }, 201, cors(origin));
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    if (url.pathname === '/' || url.pathname === '/index.html') return page(null);
    if (url.pathname === '/icon128.png' || url.pathname === '/favicon.ico') return new Response(null, { status: 404 });
    const m = url.pathname.match(/^\/([A-Za-z0-9]{6})$/);
    if (m) {
      const raw = await env.BOWLS.get(m[1]);
      if (raw) { try { return page(JSON.parse(raw)); } catch (e) {} }
      return page(null);
    }
    return new Response('Not found', { status: 404 });
  },
};

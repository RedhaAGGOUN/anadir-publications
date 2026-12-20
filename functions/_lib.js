// Shared helpers for the A-NADIR store API (Cloudflare Pages Functions + D1 binding "DB").
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export const bad = (msg, status = 400) => json({ error: msg }, status);
export const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const newToken = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
export async function sha256(text) { return b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
export const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '');
export const isEmail = (v) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(v);

let ready = false;
export async function db(env) {
  if (!env.DB) throw new Error('no-db');
  if (!ready) {
    await env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS authors (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, book_title TEXT, about TEXT, lang TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, decided_at TEXT, token_hash TEXT, ip_hash TEXT)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS authors_email ON authors(email)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS authors_token ON authors(token_hash)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS books (id TEXT PRIMARY KEY, author_id TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, price_da INTEGER NOT NULL, lang TEXT, contact_type TEXT NOT NULL, contact_value TEXT NOT NULL, cover BLOB, cover_type TEXT, status TEXT NOT NULL DEFAULT 'pending', note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS books_status ON books(status)`),
      // the locked (encrypted) book file, kept in pieces so readers can download it from the book page
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS files (book_id TEXT NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (book_id, idx))`),
      // readers' orders for books sold by A-NADIR
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, book_id TEXT NOT NULL, title TEXT, price_da INTEGER, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, lang TEXT, status TEXT NOT NULL DEFAULT 'new', code TEXT, created_at TEXT NOT NULL, delivered_at TEXT, ip_hash TEXT)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS orders_status ON orders(status)`),
      // readers' star ratings and comments: one per unlock code (kept only as a hash), shown after the admin approves
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, book_id TEXT NOT NULL, code_hash TEXT NOT NULL, stars INTEGER NOT NULL, name TEXT NOT NULL, comment TEXT, lang TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, decided_at TEXT, ip_hash TEXT, UNIQUE (book_id, code_hash))`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS reviews_book ON reviews(book_id, status)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS review_tries (ip_hash TEXT NOT NULL, at TEXT NOT NULL)`),
    ]);
    // later additions: when the book file was received and when it was encrypted (both required before publishing)
    let cols = [];
    try { cols = (await env.DB.prepare(`PRAGMA table_info(books)`).all()).results.map((c) => c.name); } catch (e) {}
    for (const c of ['file_at', 'enc_at', 'key_book', 'seller', 'pb_name', 'pb_size', 'pb_parts']) if (!cols.includes(c)) { try { await env.DB.prepare(`ALTER TABLE books ADD COLUMN ${c} TEXT`).run(); } catch (e) {} }
    ready = true;
  }
  return env.DB;
}

// ---- admin identity: a Cloudflare Access login is required; nothing else opens the console ----
let certCache = { at: 0, keys: [] };
async function accessKeys(team) {
  if (Date.now() - certCache.at < 3600e3 && certCache.keys.length) return certCache.keys;
  const r = await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
  const j = await r.json();
  certCache = { at: Date.now(), keys: j.keys || [] };
  return certCache.keys;
}
export async function adminEmail(request, env) {
  if (env.LOCAL_DEV_ADMIN === 'yes-local-only' && new URL(request.url).hostname === 'localhost') return 'local@test';
  const team = env.ACCESS_TEAM, aud = env.ACCESS_AUD, allowed = (env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (!team || !aud || !allowed.length) return null;
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) return null;
  try {
    const [h, p, s] = jwt.split('.');
    const head = JSON.parse(new TextDecoder().decode(unb64u(h))), body = JSON.parse(new TextDecoder().decode(unb64u(p)));
    if (head.alg !== 'RS256') return null;
    const jwk = (await accessKeys(team)).find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(s), new TextEncoder().encode(h + '.' + p));
    const auds = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (!ok || !auds.includes(aud) || body.exp * 1000 < Date.now() || body.iss !== `https://${team}.cloudflareaccess.com`) return null;
    const email = String(body.email || '').toLowerCase();
    return allowed.includes(email) ? email : null;
  } catch (e) { return null; }
}
export async function authorFromToken(request, env) {
  const t = request.headers.get('x-author-token') || '';
  if (t.length < 40 || t.length > 60) return null;
  const d = await db(env);
  return await d.prepare(`SELECT id, name, email, status FROM authors WHERE token_hash = ? AND status = 'approved'`).bind(await sha256(t)).first();
}
export const ipHash = async (request) => (await sha256('anadir|' + (request.headers.get('cf-connecting-ip') || 'x'))).slice(0, 22);

// Alert email to the A-NADIR inbox through the anadir-notify Worker. Never blocks or breaks the request it belongs to.
export function notify(ctx, subject, lines) {
  const svc = ctx.env && ctx.env.NOTIFY; if (!svc) return;
  const text = lines.filter(Boolean).join('\n') + '\n\nOpen the console: https://a-nadir.com/admin/';
  const job = svc.fetch('https://notify.internal/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subject, text }) }).then((r) => r.text()).catch(() => {});
  try { ctx.waitUntil(job); } catch (e) {}
}

// ---- codes: same rules as the key service (anadir-keys Worker), whose database is bound as KEYS ----
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I/L)
export const newCode = () => { let s = ''; while (s.length < 12) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += ALPHA[b % 31]; } return s; };
export const bookTag = (bookId) => { let h = 2166136261; for (const ch of String(bookId)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; let t = ''; for (let i = 0; i < 4; i++) { t += ALPHA[h % 31]; h = Math.floor(h / 31); } return t; };
export const showCode = (c, bookId) => bookTag(bookId) + '-' + c.match(/.{4}/g).join('-');
export const isKeyBook = (v) => /^b_[0-9a-f]{6,40}$/.test(String(v || ''));

// ---- A-NADIR's own editions: locked files that ship with the site (/books/*.pbook). The console creates their codes directly. ----
export const HOUSE_AUTHOR = 'رضا شوقي عڤون';
export const HOUSE = [
  { id: 'kantic-t1', key_book: 'b_3c4340b9bbca8327', title: 'الذاكرة الكوانطية · الجزء الأول: الصحوة والتأسيس', label: 'Kantic Memory · Tome 1', cover: 'cover-kantic-t1.jpg' },
  { id: 'kantic-t2', key_book: 'b_56bf9787532fe6b0', title: 'الذاكرة الكوانطية · الجزء الثاني: التيه والأقنعة والتشريح', label: 'Kantic Memory · Tome 2', cover: 'cover-kantic-t2.jpg' },
  { id: 'kantic-t3', key_book: 'b_0d6701bfdfd014c7', title: 'الذاكرة الكوانطية · الجزء الثالث: الارتداد والمعراج', label: 'Kantic Memory · Tome 3', cover: 'cover-kantic-t3.jpg' },
];
// New codes for one book of the key service, written where the Reader app looks them up.
export async function makeCodes(env, keyBook, title, owner, n) {
  const made = [], t = Date.now();
  for (let tries = 0; made.length < n && tries < n + 20; tries++) {
    const code = newCode();
    const r = await env.KEYS.prepare(`INSERT OR IGNORE INTO codes (code, book_id, title, owner, status, created) VALUES (?,?,?,?, 'new', ?)`).bind(code, keyBook, String(title).slice(0, 300), String(owner).slice(0, 120), t).run();
    if (r.meta.changes) made.push(showCode(code, keyBook));
  }
  return made;
}

// ---- reviews: which key-service book a review page belongs to (an A-NADIR edition or an approved store book) ----
export async function reviewBook(env, id) {
  id = String(id || '');
  const h = HOUSE.find((x) => x.id === id);
  if (h) return { id: h.id, key_book: h.key_book, title: h.title };
  if (!/^[0-9a-zA-Z_-]{8,40}$/.test(id)) return null;
  const d = await db(env);
  const b = await d.prepare(`SELECT b.id, b.key_book, b.title FROM books b JOIN authors a ON a.id = b.author_id WHERE b.id = ? AND b.status = 'approved' AND a.status = 'approved' AND b.key_book IS NOT NULL`).bind(id).first();
  return b ? { id: b.id, key_book: b.key_book, title: b.title } : null;
}

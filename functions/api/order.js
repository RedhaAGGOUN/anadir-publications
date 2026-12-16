// Public: a reader orders a book that A-NADIR sells. Nothing is charged here; the order waits in the admin console.
import { json, bad, db, uid, now, clean, isEmail, ipHash, notify } from '../_lib.js';
export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  let b; try { b = await request.json(); } catch (e) { return bad('invalid'); }
  if (b.website) return json({ ok: true }); // honeypot
  const name = clean(b.name, 120), email = clean(b.email, 254).toLowerCase(), phone = clean(b.phone, 40), lang = ['ar', 'fr', 'en'].includes(b.lang) ? b.lang : 'ar';
  if (name.length < 2 || !isEmail(email)) return bad('missing');
  if (b.agree !== true) return bad('agree');
  const d = await db(env);
  const k = await d.prepare(`SELECT b.id, b.title, b.price_da, a.name AS author FROM books b JOIN authors a ON a.id = b.author_id WHERE b.id = ? AND b.status = 'approved' AND a.status = 'approved' AND b.seller = 'anadir'`).bind(clean(b.book, 40)).first();
  if (!k) return bad('not-found', 404);
  const ip = await ipHash(request), hourAgo = new Date(Date.now() - 3600e3).toISOString();
  if ((await d.prepare(`SELECT COUNT(*) AS n FROM orders WHERE ip_hash = ? AND created_at > ?`).bind(ip, hourAgo).first()).n >= 5) return bad('slow-down', 429);
  const dup = await d.prepare(`SELECT id FROM orders WHERE book_id = ? AND email = ? AND status = 'new'`).bind(k.id, email).first();
  if (dup) return json({ ok: true, already: true });
  await d.prepare(`INSERT INTO orders (id, book_id, title, price_da, name, email, phone, lang, status, created_at, ip_hash) VALUES (?,?,?,?,?,?,?,?,'new',?,?)`).bind(uid(), k.id, k.title, k.price_da, name, email, phone, lang, now(), ip).run();
  notify(ctx, 'New order: ' + k.title, ['A reader ordered a book sold by A-NADIR.', '', 'Book: ' + k.title + ' (' + k.author + ')', 'Price: ' + k.price_da + ' DA', 'Reader: ' + name, 'Email: ' + email, phone && 'Phone: ' + phone, 'Language: ' + lang]);
  return json({ ok: true });
}

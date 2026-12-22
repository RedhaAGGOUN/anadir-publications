// Public: a reader claims a free code for a free edition (Volume 1 of the Sulh series). The code is returned at once.
// One code per email per book (asking again returns the same code); limited per IP and per day.
import { json, bad, db, uid, now, clean, isEmail, ipHash, makeCodes, HOUSE, HOUSE_AUTHOR, FREE_BOOKS } from '../_lib.js';
export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch (e) { return bad('invalid'); }
  if (b.website) return json({ ok: true }); // honeypot
  const email = clean(b.email, 254).toLowerCase(), name = clean(b.name, 80), lang = ['ar', 'fr', 'en'].includes(b.lang) ? b.lang : 'ar';
  if (!isEmail(email)) return bad('email');
  const h = FREE_BOOKS.includes(b.book) ? HOUSE.find((x) => x.id === b.book) : null;
  if (!h) return bad('not-free', 404);
  if (!env.KEYS) return bad('no-keys', 503);
  const d = await db(env);
  const old = await d.prepare(`SELECT code FROM claims WHERE book_id = ? AND email = ?`).bind(h.id, email).first();
  if (old) return json({ ok: true, code: old.code, already: true });
  const ip = await ipHash(request), hourAgo = new Date(Date.now() - 3600e3).toISOString(), dayAgo = new Date(Date.now() - 86400e3).toISOString();
  if ((await d.prepare(`SELECT COUNT(*) AS n FROM claims WHERE ip_hash = ? AND created_at > ?`).bind(ip, hourAgo).first()).n >= 5) return bad('slow-down', 429);
  if ((await d.prepare(`SELECT COUNT(*) AS n FROM claims WHERE created_at > ?`).bind(dayAgo).first()).n >= 400) return bad('busy', 429);
  const [code] = await makeCodes(env, h.key_book, h.title, 'free: ' + email, 1);
  if (!code) return bad('failed', 500);
  await d.prepare(`INSERT INTO claims (id, book_id, email, name, lang, code, created_at, ip_hash) VALUES (?,?,?,?,?,?,?,?)`).bind(uid(), h.id, email, name, lang, code, now(), ip).run();
  return json({ ok: true, code });
}

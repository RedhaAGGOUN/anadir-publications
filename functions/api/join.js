// Public: an author asks to join. Nothing is published; the request waits for the admin.
import { json, bad, db, uid, now, clean, isEmail, ipHash, notify } from '../_lib.js';
export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  let b; try { b = await request.json(); } catch (e) { return bad('invalid'); }
  if (b.website) return json({ ok: true }); // honeypot: bots fill it, people never see it
  const name = clean(b.name, 120), email = clean(b.email, 254).toLowerCase(), phone = clean(b.phone, 40), book = clean(b.book_title, 200), about = clean(b.about, 1500), lang = ['ar', 'fr', 'en'].includes(b.lang) ? b.lang : 'ar';
  if (name.length < 2 || !isEmail(email) || book.length < 1) return bad('missing');
  if (b.agree !== true) return bad('agree');
  const d = await db(env), ip = await ipHash(request), hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const recent = await d.prepare(`SELECT COUNT(*) AS n FROM authors WHERE ip_hash = ? AND created_at > ?`).bind(ip, hourAgo).first();
  if (recent.n >= 5) return bad('slow-down', 429);
  const dup = await d.prepare(`SELECT status FROM authors WHERE email = ? ORDER BY created_at DESC LIMIT 1`).bind(email).first();
  if (dup && dup.status !== 'rejected') return json({ ok: true, already: true });
  await d.prepare(`INSERT INTO authors (id, name, email, phone, book_title, about, lang, status, created_at, ip_hash) VALUES (?,?,?,?,?,?,?,'pending',?,?)`).bind(uid(), name, email, phone, book, about, lang, now(), ip).run();
  notify(ctx, 'New author request: ' + name, ['A new author asks to join A-NADIR.', '', 'Name: ' + name, 'Email: ' + email, phone && 'Phone: ' + phone, 'Book: ' + book, about && 'About: ' + about, 'Language: ' + lang]);
  return json({ ok: true });
}

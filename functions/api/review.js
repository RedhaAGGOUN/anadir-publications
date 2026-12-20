// Public: a reader rates a book (1 to 5 stars) with an optional comment. The unlock code proves they read it; each code rates once.
// The rating waits in the admin console until it is approved.
import { json, bad, db, uid, now, clean, sha256, ipHash, notify, reviewBook, bookTag } from '../_lib.js';
export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  let b; try { b = await request.json(); } catch (e) { return bad('invalid'); }
  if (b.website) return json({ ok: true }); // honeypot
  const stars = Math.floor(Number(b.stars)), name = clean(b.name, 40), comment = clean(b.comment, 1000), lang = ['ar', 'fr', 'en'].includes(b.lang) ? b.lang : 'ar';
  if (!(stars >= 1 && stars <= 5)) return bad('stars');
  if (name.length < 2) return bad('name');
  const book = await reviewBook(env, b.book);
  if (!book) return bad('not-found', 404);
  if (!env.KEYS) return bad('no-keys', 503);
  const d = await db(env), ip = await ipHash(request), hourAgo = new Date(Date.now() - 3600e3).toISOString();
  if ((await d.prepare(`SELECT COUNT(*) AS n FROM review_tries WHERE ip_hash = ? AND at > ?`).bind(ip, hourAgo).first()).n >= 15) return bad('slow-down', 429);
  // the code as printed (TAG-XXXX-XXXX-XXXX) or without its first four letters
  let raw = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length === 16) { if (raw.slice(0, 4) !== bookTag(book.key_book)) { await d.prepare(`INSERT INTO review_tries (ip_hash, at) VALUES (?,?)`).bind(ip, now()).run(); return bad('code'); } raw = raw.slice(4); }
  const fail = async (e) => { await d.prepare(`INSERT INTO review_tries (ip_hash, at) VALUES (?,?)`).bind(ip, now()).run(); return bad(e); };
  if (raw.length !== 12) return fail('code');
  const c = await env.KEYS.prepare(`SELECT status, book_id FROM codes WHERE code = ?`).bind(raw).first();
  if (!c || c.book_id !== book.key_book) return fail('code');
  if (c.status !== 'used') return bad('unused'); // the reader must have opened the book first
  const hash = await sha256('rv|' + book.id + '|' + raw);
  if (await d.prepare(`SELECT id FROM reviews WHERE book_id = ? AND code_hash = ?`).bind(book.id, hash).first()) return bad('already', 409);
  await d.prepare(`INSERT INTO reviews (id, book_id, code_hash, stars, name, comment, lang, status, created_at, ip_hash) VALUES (?,?,?,?,?,?,?,'pending',?,?)`).bind(uid(), book.id, hash, stars, name, comment, lang, now(), ip).run();
  notify(ctx, 'New review: ' + stars + ' stars · ' + book.title, ['A reader rated a book. It waits for your approval.', '', 'Book: ' + book.title, 'Stars: ' + stars + ' / 5', 'Reader: ' + name, comment && 'Comment: ' + comment]);
  return json({ ok: true });
}

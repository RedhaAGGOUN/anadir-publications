// Public: approved star ratings and comments. ?book=<id> gives one book's summary and comments; ?all=1 gives every book's average.
import { db, reviewBook, HOUSE } from '../_lib.js';
const H = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' };
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), d = await db(env);
  if (u.searchParams.get('all')) {
    const rows = (await d.prepare(`SELECT book_id, COUNT(*) AS n, AVG(stars) AS avg FROM reviews WHERE status = 'approved' GROUP BY book_id`).all()).results;
    const out = {}; for (const r of rows) out[r.book_id] = { n: r.n, avg: Math.round(r.avg * 10) / 10 };
    return new Response(JSON.stringify({ summary: out }), { headers: H });
  }
  const book = await reviewBook(env, u.searchParams.get('book'));
  if (!book) return new Response(JSON.stringify({ error: 'not-found' }), { status: 404, headers: { 'content-type': H['content-type'] } });
  const s = await d.prepare(`SELECT COUNT(*) AS n, AVG(stars) AS avg FROM reviews WHERE book_id = ? AND status = 'approved'`).bind(book.id).first();
  const rows = (await d.prepare(`SELECT stars, name, comment, lang, created_at FROM reviews WHERE book_id = ? AND status = 'approved' ORDER BY created_at DESC LIMIT 50`).bind(book.id).all()).results;
  return new Response(JSON.stringify({ n: s.n, avg: s.n ? Math.round(s.avg * 10) / 10 : 0, reviews: rows.map((r) => ({ stars: r.stars, name: r.name, comment: r.comment || '', lang: r.lang, date: String(r.created_at).slice(0, 10) })) }), { headers: H });
}

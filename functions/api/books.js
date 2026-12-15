// Public: the approved book pages shown in the store.
import { db } from '../_lib.js';
export async function onRequestGet({ env }) {
  const d = await db(env);
  const rows = (await d.prepare(`SELECT b.id, b.title, b.summary, b.price_da, b.lang, b.contact_type, b.contact_value, b.updated_at, a.name AS author FROM books b JOIN authors a ON a.id = b.author_id WHERE b.status = 'approved' AND a.status = 'approved' ORDER BY b.updated_at DESC LIMIT 200`).all()).results;
  return new Response(JSON.stringify({ books: rows }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' } });
}

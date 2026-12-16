// Public: the approved book pages shown in the store.
import { db } from '../_lib.js';
export async function onRequestGet({ env }) {
  const d = await db(env);
  const rows = (await d.prepare(`SELECT b.id, b.title, b.summary, b.price_da, b.lang, b.contact_type, b.contact_value, b.updated_at, b.seller, b.pb_size, a.name AS author FROM books b JOIN authors a ON a.id = b.author_id WHERE b.status = 'approved' AND a.status = 'approved' ORDER BY b.updated_at DESC LIMIT 200`).all()).results;
  for (const r of rows) { r.seller = r.seller === 'anadir' ? 'anadir' : 'author'; r.file_size = Number(r.pb_size) || 0; delete r.pb_size; if (r.seller === 'anadir') { delete r.contact_type; delete r.contact_value; } } // a book sold by A-NADIR does not expose its author's contact
  return new Response(JSON.stringify({ books: rows }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' } });
}

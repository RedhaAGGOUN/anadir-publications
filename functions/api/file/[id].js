// Public: the locked (encrypted) file of a published book. It opens only in the A-NADIR Reader, with a code.
import { db } from '../../_lib.js';
export async function onRequestGet({ env, params }) {
  const d = await db(env), id = String(params.id).slice(0, 40);
  const b = await d.prepare(`SELECT b.title, b.pb_size, b.pb_parts FROM books b JOIN authors a ON a.id = b.author_id WHERE b.id = ? AND b.status = 'approved' AND a.status = 'approved'`).bind(id).first();
  const parts = b ? Number(b.pb_parts) || 0 : 0;
  if (!parts) return new Response('not found', { status: 404 });
  let i = 0;
  const body = new ReadableStream({
    async pull(c) {
      if (i >= parts) return c.close();
      const row = await d.prepare(`SELECT data FROM files WHERE book_id = ? AND idx = ?`).bind(id, i++).first();
      if (!row) return c.error(new Error('missing piece'));
      c.enqueue(new Uint8Array(row.data));
    },
  });
  const name = (String(b.title || 'book').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 120) || 'book') + '.pbook';
  return new Response(body, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(Number(b.pb_size) || 0), 'content-disposition': "attachment; filename=\"book.pbook\"; filename*=UTF-8''" + encodeURIComponent(name), 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' } });
}

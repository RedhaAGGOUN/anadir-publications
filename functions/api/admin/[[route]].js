// Admin console API. Every call requires a verified Cloudflare Access login of an allowed admin email.
import { json, bad, db, now, clean, newToken, sha256, adminEmail } from '../../_lib.js';
export async function onRequest({ request, env, params }) {
  const who = await adminEmail(request, env);
  if (!who) return bad('forbidden', 403);
  const route = (params.route || []).join('/'), d = await db(env);
  if (request.method === 'GET' && route === 'overview') {
    const authors = (await d.prepare(`SELECT id, name, email, phone, book_title, about, lang, status, created_at, decided_at, token_hash IS NOT NULL AS has_link FROM authors ORDER BY created_at DESC LIMIT 500`).all()).results;
    const books = (await d.prepare(`SELECT b.id, b.author_id, a.name AS author_name, a.email AS author_email, b.title, b.summary, b.price_da, b.lang, b.contact_type, b.contact_value, b.status, b.note, b.created_at, b.updated_at, b.file_at, b.enc_at, b.cover IS NOT NULL AS has_cover FROM books b JOIN authors a ON a.id = b.author_id ORDER BY b.updated_at DESC LIMIT 500`).all()).results;
    return json({ admin: who, authors, books });
  }
  if (request.method === 'GET' && route.startsWith('cover/')) {
    const c = await d.prepare(`SELECT cover, cover_type FROM books WHERE id = ?`).bind(route.slice(6, 46)).first();
    if (!c || !c.cover) return bad('not-found', 404);
    return new Response(new Uint8Array(c.cover), { headers: { 'content-type': c.cover_type || 'image/jpeg', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  }
  if (request.method !== 'POST') return bad('not-found', 404);
  let b; try { b = await request.json(); } catch (e) { return bad('invalid'); }
  const id = clean(b.id, 40);
  if (route === 'author') {
    const a = await d.prepare(`SELECT id, name, email, lang FROM authors WHERE id = ?`).bind(id).first();
    if (!a) return bad('not-found', 404);
    if (b.action === 'approve' || b.action === 'new-link') {
      const token = newToken(); // shown once to the admin, only its hash is kept
      await d.prepare(`UPDATE authors SET status = 'approved', decided_at = ?, token_hash = ? WHERE id = ?`).bind(now(), await sha256(token), id).run();
      return json({ ok: true, link: new URL('/author/#' + token, request.url).href, name: a.name, email: a.email, lang: a.lang });
    }
    if (b.action === 'reject' || b.action === 'suspend') {
      await d.prepare(`UPDATE authors SET status = 'rejected', decided_at = ?, token_hash = NULL WHERE id = ?`).bind(now(), id).run();
      await d.prepare(`UPDATE books SET status = 'hidden', updated_at = ? WHERE author_id = ? AND status = 'approved'`).bind(now(), id).run();
      return json({ ok: true });
    }
    if (b.action === 'delete') { // permanent: the author and every book page of theirs
      await d.batch([d.prepare(`DELETE FROM books WHERE author_id = ?`).bind(id), d.prepare(`DELETE FROM authors WHERE id = ?`).bind(id)]);
      return json({ ok: true });
    }
  }
  if (route === 'book') {
    const k = await d.prepare(`SELECT id, status, file_at, enc_at FROM books WHERE id = ?`).bind(id).first();
    if (!k) return bad('not-found', 404);
    const set = (sql, ...v) => d.prepare(`UPDATE books SET ${sql}, updated_at = ? WHERE id = ?`).bind(...v, now(), id).run();
    switch (b.action) {
      case 'file': // the whole book file has reached A-NADIR (or undo)
        if (b.on) await set(`file_at = ?`, now()); else await set(`file_at = NULL, enc_at = NULL, status = CASE WHEN status = 'approved' THEN 'pending' ELSE status END`);
        return json({ ok: true });
      case 'enc': // the book has been encrypted (or undo)
        if (b.on && !k.file_at) return bad('steps', 409);
        if (b.on) await set(`enc_at = ?`, now()); else await set(`enc_at = NULL, status = CASE WHEN status = 'approved' THEN 'pending' ELSE status END`);
        return json({ ok: true });
      case 'approve': // nothing is published before the file is received and encrypted
        if (!k.file_at || !k.enc_at) return bad('steps', 409);
        await set(`status = 'approved', note = NULL`); return json({ ok: true });
      case 'reject': await set(`status = 'rejected', note = ?`, clean(b.note, 500)); return json({ ok: true });
      case 'archive': case 'hide': await set(`status = 'archived'`); return json({ ok: true });
      case 'restore': await set(`status = 'pending'`); return json({ ok: true });
      case 'delete': await d.prepare(`DELETE FROM books WHERE id = ?`).bind(id).run(); return json({ ok: true });
    }
    return bad('invalid');
  }
  return bad('not-found', 404);
}

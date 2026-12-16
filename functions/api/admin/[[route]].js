// Admin console API. Every call requires a verified Cloudflare Access login of an allowed admin email.
import { json, bad, db, now, clean, newToken, sha256, adminEmail, newCode, showCode, isKeyBook } from '../../_lib.js';
const PRICE_PER_COPY = 150; // DA owed to A-NADIR for each code a reader has used
export async function onRequest({ request, env, params }) {
  const who = await adminEmail(request, env);
  if (!who) return bad('forbidden', 403);
  const route = (params.route || []).join('/'), d = await db(env);
  if (request.method === 'GET' && route === 'overview') {
    const authors = (await d.prepare(`SELECT id, name, email, phone, book_title, about, lang, status, created_at, decided_at, token_hash IS NOT NULL AS has_link FROM authors ORDER BY created_at DESC LIMIT 500`).all()).results;
    const books = (await d.prepare(`SELECT b.id, b.author_id, a.name AS author_name, a.email AS author_email, b.title, b.summary, b.price_da, b.lang, b.contact_type, b.contact_value, b.status, b.note, b.created_at, b.updated_at, b.file_at, b.enc_at, b.key_book, a.lang AS author_lang, b.cover IS NOT NULL AS has_cover FROM books b JOIN authors a ON a.id = b.author_id ORDER BY b.updated_at DESC LIMIT 500`).all()).results;
    // codes made and used per book, read from the key service's database
    let codesOn = false;
    if (env.KEYS) { try {
      const rows = (await env.KEYS.prepare(`SELECT book_id, COUNT(*) AS total, SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) AS used FROM codes GROUP BY book_id`).all()).results, m = new Map(rows.map((r) => [r.book_id, r]));
      for (const k of books) if (k.key_book) { const c = m.get(k.key_book); k.codes = { total: c ? c.total : 0, used: c ? c.used || 0 : 0 }; }
      codesOn = true;
    } catch (e) {} }
    return json({ admin: who, authors, books, codesOn, pricePerCopy: PRICE_PER_COPY });
  }
  if (request.method === 'GET' && route.startsWith('codes/')) { // every code of one book
    const k = await d.prepare(`SELECT key_book FROM books WHERE id = ?`).bind(route.slice(6, 46)).first();
    if (!k || !k.key_book || !env.KEYS) return bad('not-found', 404);
    const rows = (await env.KEYS.prepare(`SELECT code, status, name, email, created, used FROM codes WHERE book_id = ? ORDER BY created, code`).bind(k.key_book).all()).results;
    return json({ codes: rows.map((c) => ({ code: showCode(c.code, k.key_book), used: c.status === 'used', name: c.name, email: c.email, created: c.created, usedAt: c.used })) });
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
    const k = await d.prepare(`SELECT b.id, b.title, b.status, b.file_at, b.enc_at, b.key_book, a.name AS author_name FROM books b JOIN authors a ON a.id = b.author_id WHERE b.id = ?`).bind(id).first();
    if (!k) return bad('not-found', 404);
    const set = (sql, ...v) => d.prepare(`UPDATE books SET ${sql}, updated_at = ? WHERE id = ?`).bind(...v, now(), id).run();
    switch (b.action) {
      case 'file': // the whole book file has reached A-NADIR (or undo)
        if (b.on) await set(`file_at = ?`, now()); else await set(`file_at = NULL, enc_at = NULL, status = CASE WHEN status = 'approved' THEN 'pending' ELSE status END`);
        return json({ ok: true });
      case 'enc': // the book has been encrypted (or undo)
        if (b.on && !k.file_at) return bad('steps', 409);
        if (b.on && b.keyBook) { // the locked file was shown to the console: remember which book of the key service this is
          if (!isKeyBook(b.keyBook)) return bad('invalid');
          const other = await d.prepare(`SELECT id FROM books WHERE key_book = ? AND id <> ?`).bind(b.keyBook, id).first();
          if (other) return bad('linked', 409);
          await set(`enc_at = COALESCE(enc_at, ?), key_book = ?`, now(), b.keyBook); return json({ ok: true });
        }
        if (b.on) await set(`enc_at = ?`, now()); else await set(`enc_at = NULL, status = CASE WHEN status = 'approved' THEN 'pending' ELSE status END`);
        return json({ ok: true });
      case 'approve': // nothing is published before the file is received and encrypted
        if (!k.file_at || !k.enc_at) return bad('steps', 409);
        await set(`status = 'approved', note = NULL`); return json({ ok: true });
      case 'reject': await set(`status = 'rejected', note = ?`, clean(b.note, 500)); return json({ ok: true });
      case 'archive': case 'hide': await set(`status = 'archived'`); return json({ ok: true });
      case 'restore': await set(`status = 'pending'`); return json({ ok: true });
      case 'delete': await d.prepare(`DELETE FROM books WHERE id = ?`).bind(id).run(); return json({ ok: true });
      case 'codes': { // new codes for this book, written where the Reader app looks them up
        if (!k.key_book || !k.enc_at) return bad('steps', 409);
        if (!env.KEYS) return bad('no-keys', 503);
        const n = Math.min(200, Math.max(1, Math.floor(Number(b.count) || 0))), made = [], t = Date.now();
        for (let tries = 0; made.length < n && tries < n + 20; tries++) {
          const code = newCode();
          const r = await env.KEYS.prepare(`INSERT OR IGNORE INTO codes (code, book_id, title, owner, status, created) VALUES (?,?,?,?, 'new', ?)`).bind(code, k.key_book, String(k.title).slice(0, 300), String(k.author_name).slice(0, 120), t).run();
          if (r.meta.changes) made.push(showCode(code, k.key_book));
        }
        return json({ ok: true, codes: made });
      }
    }
    return bad('invalid');
  }
  return bad('not-found', 404);
}

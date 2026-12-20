// Admin console API. Every call requires a verified Cloudflare Access login of an allowed admin email.
import { json, bad, db, now, clean, newToken, sha256, adminEmail, newCode, showCode, isKeyBook, HOUSE, HOUSE_AUTHOR, makeCodes } from '../../_lib.js';
const PART = 900 * 1024, MAX_PARTS = 80; // a locked file is stored in pieces of at most 900 KB (about 70 MB in all)
const PRICE_PER_COPY = 150; // DA owed to A-NADIR for each code a reader has used
export async function onRequest({ request, env, params }) {
  const who = await adminEmail(request, env);
  if (!who) return bad('forbidden', 403);
  const route = (params.route || []).join('/'), d = await db(env);
  if (request.method === 'GET' && route === 'overview') {
    const authors = (await d.prepare(`SELECT id, name, email, phone, book_title, about, lang, status, created_at, decided_at, token_hash IS NOT NULL AS has_link FROM authors ORDER BY created_at DESC LIMIT 500`).all()).results;
    const books = (await d.prepare(`SELECT b.id, b.author_id, a.name AS author_name, a.email AS author_email, b.title, b.summary, b.price_da, b.lang, b.contact_type, b.contact_value, b.status, b.note, b.created_at, b.updated_at, b.file_at, b.enc_at, b.key_book, b.seller, b.pb_name, b.pb_size, a.lang AS author_lang, b.cover IS NOT NULL AS has_cover FROM books b JOIN authors a ON a.id = b.author_id ORDER BY b.updated_at DESC LIMIT 500`).all()).results;
    // codes made and used per book, read from the key service's database
    let codesOn = false;
    const house = HOUSE.map((h) => ({ id: h.id, title: h.title, label: h.label, cover: h.cover, codes: { total: 0, used: 0 } }));
    if (env.KEYS) { try {
      const rows = (await env.KEYS.prepare(`SELECT book_id, COUNT(*) AS total, SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) AS used FROM codes GROUP BY book_id`).all()).results, m = new Map(rows.map((r) => [r.book_id, r]));
      for (const k of books) if (k.key_book) { const c = m.get(k.key_book); k.codes = { total: c ? c.total : 0, used: c ? c.used || 0 : 0 }; }
      for (const h of house) { const c = m.get(HOUSE.find((x) => x.id === h.id).key_book); if (c) h.codes = { total: c.total, used: c.used || 0 }; }
      codesOn = true;
    } catch (e) {} }
    const orders = (await d.prepare(`SELECT id, book_id, title, price_da, name, email, phone, lang, status, code, created_at, delivered_at FROM orders ORDER BY created_at DESC LIMIT 1000`).all()).results;
    for (const k of books) { k.seller = k.seller === 'anadir' ? 'anadir' : 'author'; k.pb_size = Number(k.pb_size) || 0; k.delivered = orders.filter((o) => o.book_id === k.id && o.status === 'delivered').length; }
    // readers' ratings waiting for approval, and those already decided
    const titles = new Map([...HOUSE.map((h) => [h.id, h.title]), ...books.map((k) => [k.id, k.title])]);
    const reviews = (await d.prepare(`SELECT id, book_id, stars, name, comment, lang, status, created_at FROM reviews ORDER BY created_at DESC LIMIT 500`).all()).results;
    for (const r of reviews) r.title = titles.get(r.book_id) || '(book removed)';
    return json({ admin: who, authors, books, orders, house, reviews, codesOn, pricePerCopy: PRICE_PER_COPY });
  }
  if (request.method === 'GET' && route.startsWith('house-codes/')) { // every code of one A-NADIR edition
    const h = HOUSE.find((x) => x.id === route.slice(12));
    if (!h || !env.KEYS) return bad('not-found', 404);
    const rows = (await env.KEYS.prepare(`SELECT code, status, name, email, created, used FROM codes WHERE book_id = ? ORDER BY created DESC, code`).bind(h.key_book).all()).results;
    return json({ codes: rows.map((c) => ({ code: showCode(c.code, h.key_book), used: c.status === 'used', name: c.name, email: c.email, created: c.created, usedAt: c.used })) });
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
  if (request.method === 'POST' && route.startsWith('piece/')) { // one piece of a locked book file: piece/<book id>/<index>
    const [, bid, i] = route.split('/'), idx = Number(i);
    if (!(await d.prepare(`SELECT id FROM books WHERE id = ?`).bind(String(bid).slice(0, 40)).first()) || !(idx >= 0 && idx < MAX_PARTS)) return bad('not-found', 404);
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length || buf.length > PART) return bad('size', 413);
    await d.prepare(`INSERT OR REPLACE INTO files (book_id, idx, data) VALUES (?,?,?)`).bind(bid, idx, buf).run();
    return json({ ok: true });
  }
  if (request.method !== 'POST') return bad('not-found', 404);
  let b; try { b = await request.json(); } catch (e) { return bad('invalid'); }
  const id = clean(b.id, 40);
  if (route === 'review') { // approve, hide or delete a reader's rating
    const r = await d.prepare(`SELECT id FROM reviews WHERE id = ?`).bind(id).first();
    if (!r) return bad('not-found', 404);
    if (b.action === 'delete') { await d.prepare(`DELETE FROM reviews WHERE id = ?`).bind(id).run(); return json({ ok: true }); }
    const st = b.action === 'approve' ? 'approved' : b.action === 'hide' ? 'hidden' : null;
    if (!st) return bad('invalid');
    await d.prepare(`UPDATE reviews SET status = ?, decided_at = ? WHERE id = ?`).bind(st, now(), id).run();
    return json({ ok: true });
  }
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
      await d.batch([d.prepare(`DELETE FROM files WHERE book_id IN (SELECT id FROM books WHERE author_id = ?)`).bind(id), d.prepare(`DELETE FROM books WHERE author_id = ?`).bind(id), d.prepare(`DELETE FROM authors WHERE id = ?`).bind(id)]);
      return json({ ok: true });
    }
  }
  if (route === 'house') { // new codes for one of A-NADIR's own editions
    const h = HOUSE.find((x) => x.id === id);
    if (!h || b.action !== 'codes') return bad('not-found', 404);
    if (!env.KEYS) return bad('no-keys', 503);
    const n = Math.min(50, Math.max(1, Math.floor(Number(b.count) || 0)));
    return json({ ok: true, codes: await makeCodes(env, h.key_book, h.title, HOUSE_AUTHOR, n) });
  }
  if (route === 'book') {
    const k = await d.prepare(`SELECT b.id, b.title, b.status, b.file_at, b.enc_at, b.key_book, b.seller, b.pb_size, a.name AS author_name FROM books b JOIN authors a ON a.id = b.author_id WHERE b.id = ?`).bind(id).first();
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
          const parts = Math.floor(Number(b.parts) || 0), size = Math.floor(Number(b.size) || 0);
          if (parts > 0) { // the locked file was uploaded piece by piece: check that all of it arrived
            const got = await d.prepare(`SELECT COUNT(*) AS n, SUM(LENGTH(data)) AS bytes FROM files WHERE book_id = ? AND idx < ?`).bind(id, parts).first();
            if (got.n !== parts || got.bytes !== size) return bad('incomplete', 409);
            await d.prepare(`DELETE FROM files WHERE book_id = ? AND idx >= ?`).bind(id, parts).run();
            await set(`enc_at = COALESCE(enc_at, ?), key_book = ?, pb_name = ?, pb_size = ?, pb_parts = ?`, now(), b.keyBook, clean(b.name, 200), String(size), String(parts));
          } else await set(`enc_at = COALESCE(enc_at, ?), key_book = ?`, now(), b.keyBook);
          return json({ ok: true });
        }
        if (b.on) await set(`enc_at = ?`, now()); else await set(`enc_at = NULL, status = CASE WHEN status = 'approved' THEN 'pending' ELSE status END`);
        return json({ ok: true });
      case 'approve': // nothing is published before the file is received and encrypted
        if (!k.file_at || !k.enc_at) return bad('steps', 409);
        if (k.seller === 'anadir' && (!k.key_book || !Number(k.pb_size))) return bad('needs-file', 409); // A-NADIR sells it: readers need the download and the codes
        await set(`status = 'approved', note = NULL`); return json({ ok: true });
      case 'reject': await set(`status = 'rejected', note = ?`, clean(b.note, 500)); return json({ ok: true });
      case 'archive': case 'hide': await set(`status = 'archived'`); return json({ ok: true });
      case 'restore': await set(`status = 'pending'`); return json({ ok: true });
      case 'delete': await d.batch([d.prepare(`DELETE FROM files WHERE book_id = ?`).bind(id), d.prepare(`DELETE FROM books WHERE id = ?`).bind(id)]); return json({ ok: true });
      case 'seller': { // who sells this book to readers: its author, or A-NADIR
        const to = b.seller === 'anadir' ? 'anadir' : 'author';
        if (to === 'anadir' && k.status === 'approved' && (!k.key_book || !Number(k.pb_size))) return bad('needs-file', 409);
        await set(`seller = ?`, to); return json({ ok: true });
      }
      case 'codes': { // new codes for this book, written where the Reader app looks them up
        if (!k.key_book || !k.enc_at) return bad('steps', 409);
        if (!env.KEYS) return bad('no-keys', 503);
        const n = Math.min(200, Math.max(1, Math.floor(Number(b.count) || 0)));
        return json({ ok: true, codes: await makeCodes(env, k.key_book, k.title, k.author_name, n) });
      }
    }
    return bad('invalid');
  }
  if (route === 'order') {
    const o = await d.prepare(`SELECT o.*, b.key_book, b.title AS book_title, a.name AS author_name FROM orders o LEFT JOIN books b ON b.id = o.book_id LEFT JOIN authors a ON a.id = b.author_id WHERE o.id = ?`).bind(id).first();
    if (!o) return bad('not-found', 404);
    if (b.action === 'deliver') { // one fresh code for this reader, written where the Reader app looks it up
      if (o.status === 'delivered' && o.code) return json({ ok: true, code: o.code });
      if (!o.key_book) return bad('needs-file', 409);
      if (!env.KEYS) return bad('no-keys', 503);
      let shown = null;
      for (let tries = 0; !shown && tries < 20; tries++) {
        const code = newCode();
        const r = await env.KEYS.prepare(`INSERT OR IGNORE INTO codes (code, book_id, title, owner, status, created) VALUES (?,?,?,?, 'new', ?)`).bind(code, o.key_book, String(o.book_title || '').slice(0, 300), String(o.author_name || '').slice(0, 120), Date.now()).run();
        if (r.meta.changes) shown = showCode(code, o.key_book);
      }
      if (!shown) return bad('no-keys', 503);
      await d.prepare(`UPDATE orders SET status = 'delivered', code = ?, delivered_at = ? WHERE id = ?`).bind(shown, now(), id).run();
      return json({ ok: true, code: shown });
    }
    if (b.action === 'cancel') { if (o.status === 'delivered') return bad('delivered', 409); await d.prepare(`UPDATE orders SET status = 'cancelled' WHERE id = ?`).bind(id).run(); return json({ ok: true }); }
    if (b.action === 'reopen') { if (o.status !== 'cancelled') return bad('invalid'); await d.prepare(`UPDATE orders SET status = 'new' WHERE id = ?`).bind(id).run(); return json({ ok: true }); }
    if (b.action === 'delete') { await d.prepare(`DELETE FROM orders WHERE id = ?`).bind(id).run(); return json({ ok: true }); }
    return bad('invalid');
  }
  return bad('not-found', 404);
}

// The approved author's own space: read and submit book pages. Identified by the personal link's token.
import { json, bad, db, uid, now, clean, isEmail, authorFromToken, notify } from '../../_lib.js';
const MAX_COVER = 450 * 1024;
function cover(dataUrl) {
  const m = /^data:(image\/jpeg|image\/webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return null;
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length < 100 || bytes.length > MAX_COVER) return null;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8, webp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45;
  if ((m[1] === 'image/jpeg' && !jpeg) || (m[1] === 'image/webp' && !webp)) return null;
  return { type: m[1], bytes };
}
export async function onRequest(ctx) {
  const { request, env, params } = ctx;
  const a = await authorFromToken(request, env);
  if (!a) return bad('forbidden', 403);
  const route = (params.route || []).join('/'), d = await db(env);
  if (request.method === 'GET' && route === 'me') {
    const books = (await d.prepare(`SELECT id, title, summary, price_da, lang, contact_type, contact_value, status, note, updated_at, file_at IS NOT NULL AS file_ok, enc_at IS NOT NULL AS enc_ok, seller, cover IS NOT NULL AS has_cover FROM books WHERE author_id = ? ORDER BY updated_at DESC`).bind(a.id).all()).results;
    return json({ name: a.name, email: a.email, books });
  }
  if (request.method === 'POST' && route === 'book') {
    let b; try { b = await request.json(); } catch (e) { return bad('invalid'); }
    const title = clean(b.title, 200), summary = clean(b.summary, 3000), price = Math.round(Number(b.price_da)), lang = ['ar', 'fr', 'en', 'other'].includes(b.lang) ? b.lang : 'ar';
    const ctype = b.contact_type === 'email' ? 'email' : 'whatsapp';
    let cval = clean(b.contact_value, 254);
    if (ctype === 'whatsapp') { cval = cval.replace(/[^\d]/g, ''); if (cval.length < 8 || cval.length > 15) return bad('contact'); } else if (!isEmail(cval)) return bad('contact');
    if (title.length < 1 || summary.length < 20 || !(price >= 0 && price <= 100000)) return bad('missing');
    const id = clean(b.id, 40), c = b.cover ? cover(b.cover) : null;
    if (b.cover && !c) return bad('cover');
    if (id) {
      const own = await d.prepare(`SELECT id, cover IS NOT NULL AS has_cover FROM books WHERE id = ? AND author_id = ?`).bind(id, a.id).first();
      if (!own) return bad('not-found', 404);
      if (!c && !own.has_cover) return bad('cover');
      if (c) await d.prepare(`UPDATE books SET cover = ?, cover_type = ? WHERE id = ?`).bind(c.bytes, c.type, id).run();
      await d.prepare(`UPDATE books SET title=?, summary=?, price_da=?, lang=?, contact_type=?, contact_value=?, status='pending', note=NULL, updated_at=? WHERE id=?`).bind(title, summary, price, lang, ctype, cval, now(), id).run();
      notify(ctx, 'Book page changed: ' + title, ['An author changed a book page. It waits for your review.', '', 'Book: ' + title, 'Author: ' + a.name + ' · ' + a.email, 'Price: ' + price + ' DA']);
      return json({ ok: true, id });
    }
    if (!c) return bad('cover');
    const count = await d.prepare(`SELECT COUNT(*) AS n FROM books WHERE author_id = ?`).bind(a.id).first();
    if (count.n >= 30) return bad('too-many');
    const nid = uid();
    await d.prepare(`INSERT INTO books (id, author_id, title, summary, price_da, lang, contact_type, contact_value, cover, cover_type, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,'pending',?,?)`).bind(nid, a.id, title, summary, price, lang, ctype, cval, c.bytes, c.type, now(), now()).run();
    notify(ctx, 'New book page: ' + title, ['An author added a book page. It waits for your review.', '', 'Book: ' + title, 'Author: ' + a.name + ' · ' + a.email, 'Price: ' + price + ' DA']);
    return json({ ok: true, id: nid });
  }
  return bad('not-found', 404);
}

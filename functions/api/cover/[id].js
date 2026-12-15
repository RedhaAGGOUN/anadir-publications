// Cover image of a book. Public for approved books; the owning author may preview their own.
import { db, authorFromToken } from '../../_lib.js';
export async function onRequestGet({ request, env, params }) {
  const d = await db(env);
  const b = await d.prepare(`SELECT b.cover, b.cover_type, b.status, b.author_id, a.status AS astatus FROM books b JOIN authors a ON a.id = b.author_id WHERE b.id = ?`).bind(String(params.id).slice(0, 40)).first();
  if (!b || !b.cover) return new Response('not found', { status: 404 });
  const pub = b.status === 'approved' && b.astatus === 'approved';
  if (!pub) { const a = await authorFromToken(request, env); if (!a || a.id !== b.author_id) return new Response('not found', { status: 404 }); }
  return new Response(new Uint8Array(b.cover), { headers: { 'content-type': b.cover_type || 'image/jpeg', 'cache-control': pub ? 'public, max-age=300' : 'no-store', 'x-content-type-options': 'nosniff' } });
}

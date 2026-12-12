// One deployment holds many families. Each family lives under /<key>/, and the key is the secret part of its link.
//   /                 the start page, where anyone can set up a new family
//   /api/create       makes a family and returns its key
//   /<key>/           the lists app
//   /admin/           the site owner's usage dashboard (counts only, behind ADMIN_PASSWORD)
//   /<key>/api/...    that family's data
// Each person signs in with their own password. Purchases for a list are never sent to the person the list belongs to.

const ID = /^[A-Za-z0-9._-]{1,90}$/;
const KEY = /^[A-Za-z0-9]{16,40}$/;
const MAX_PEOPLE = 20, MAX_ITEMS = 300, MIN_PASS = 4, MAX_PASS = 100;
const PASS_ROUNDS = 20000, TOKEN_DAYS = 120, MAX_FAILS = 5, LOCK_MS = 60000;
const ITEM_COLS = 'id,owner,title,note,price,url,store,img,"order",removed,createdAt,updatedAt';
const enc = new TextEncoder();

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const text = (v, max) => String(v == null ? '' : v).slice(0, max);
const int = v => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const tidy = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));

function newKey() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  while (out.length < 24) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 24) out += abc[b % 62];
  }
  return out;
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function hashPass(pass, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PASS_ROUNDS }, k, 256));
}
async function sign(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
// A sign-in token names the person, their password version and an expiry, signed with the family's secret.
// Changing or resetting a password bumps the version, which ends every older sign-in.
async function makeToken(fam, person) {
  const body = person.id + '.' + person.ver + '.' + (Date.now() + TOKEN_DAYS * 86400000);
  return body + '.' + await sign(fam.secret, body);
}
async function whoIs(request, fam, db) {
  const m = /^Bearer (.+)$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  const parts = m[1].split('.');
  if (parts.length < 4) return null;
  const sig = parts.pop(), exp = parts.pop(), ver = parts.pop(), id = parts.join('.');
  if (!ID.test(id) || !(Number(exp) > Date.now())) return null;
  if (!same(sig, await sign(fam.secret, id + '.' + ver + '.' + exp))) return null;
  const p = await db.prepare('SELECT * FROM people WHERE family = ? AND id = ?').bind(fam.key, id).first();
  return p && String(p.ver) === ver ? p : null;
}
function slug(name, used) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'p';
  let id = base, n = 2;
  while (used.has(id)) id = base + '-' + n++;
  used.add(id);
  return id;
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/');
  try {
    // The start page is the only one search engines may list. Family pages and the dashboard always say noindex.
    if (url.pathname === '/') return page(await env.ASSETS.fetch(new Request(new URL('/start/', url.origin), request)), true);
    if (url.pathname === '/festive.css' || url.pathname === '/festive.js' || url.pathname === '/favicon.svg' || url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') return env.ASSETS.fetch(request);
    if (url.pathname === '/admin' || url.pathname === '/admin/') return page(await env.ASSETS.fetch(new Request(new URL('/admin/', url.origin), request)));
    if (url.pathname === '/api/owner/stats') return await ownerStats(request, env);
    if (url.pathname === '/api/config') return json({ needsCode: !!env.SIGNUP_CODE });
    if (url.pathname === '/api/create') return await create(request, env);
    if (!KEY.test(parts[1])) return new Response('Not found', { status: 404 });
    if (parts.length === 2) return Response.redirect(url.origin + '/' + parts[1] + '/', 302);
    const rest = '/' + parts.slice(2).join('/');
    if (rest.startsWith('/api/')) {
      const fam = await env.DB.prepare('SELECT * FROM families WHERE key = ?').bind(parts[1]).first();
      if (!fam) return json({ error: 'no family' }, 404);
      return await api(request, env.DB, fam, rest, url);
    }
    // The page itself holds nothing private; a wrong key gets the shell and then a "no such list" message from the API.
    return page(await env.ASSETS.fetch(new Request(new URL(rest, url.origin), request)));
  } catch (e) {
    return json({ error: 'server' }, 500);
  }
}
function page(res, listed) {
  const out = new Response(res.body, res);
  if (!listed) out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  out.headers.set('Referrer-Policy', 'no-referrer');
  return out;
}

/* ---------- the site owner's dashboard ---------- */

// Family names, member names and counts. It never returns a family's link, anyone's wishes, or who bought what,
// so looking at it can't let the owner into a family or spoil their own surprise.
async function ownerStats(request, env) {
  if (!env.ADMIN_PASSWORD) return json({ error: 'off' }, 404);
  const m = /^Bearer (.+)$/.exec(request.headers.get('authorization') || '');
  let given = '';
  try { given = m ? decodeURIComponent(m[1]) : ''; } catch (e) { given = ''; }
  if (!given || !same(await sign('owner', given), await sign('owner', String(env.ADMIN_PASSWORD)))) return json({ error: 'wrong' }, 403);
  const db = env.DB;
  const [fams, people] = await db.batch([
    db.prepare(`SELECT f.key, f.title, f.organizer, f.createdAt,
        (SELECT COUNT(*) FROM items i WHERE i.family = f.key AND i.removed = 0) AS wishes,
        (SELECT COUNT(*) FROM buys b WHERE b.family = f.key) AS bought,
        MAX(f.createdAt, COALESCE((SELECT MAX(i.updatedAt) FROM items i WHERE i.family = f.key), 0), COALESCE((SELECT MAX(b.at) FROM buys b WHERE b.family = f.key), 0)) AS lastActive
      FROM families f ORDER BY lastActive DESC`),
    db.prepare(`SELECT p.family, p.id, p.name, p.hash <> '' AS signedIn,
        (SELECT COUNT(*) FROM items i WHERE i.family = p.family AND i.owner = p.id AND i.removed = 0) AS wishes
      FROM people p ORDER BY p."order", p.id`)
  ]);
  const members = {};
  for (const p of people.results) (members[p.family] = members[p.family] || []).push(p);
  return json({ now: Date.now(), families: fams.results.map(f => ({
    title: f.title, createdAt: f.createdAt, wishes: f.wishes, bought: f.bought, lastActive: f.lastActive,
    members: (members[f.key] || []).map(p => ({ name: p.name, signedIn: !!p.signedIn, wishes: p.wishes, organizer: p.id === f.organizer }))
  })) });
}

/* ---------- setting up a new family ---------- */

function cleanNames(list) {
  if (!Array.isArray(list)) return null;
  const names = list.map(n => tidy(n, 24));
  const seen = new Set();
  for (const n of names) {
    if (!n || seen.has(n.toLowerCase())) return null;
    seen.add(n.toLowerCase());
  }
  return names;
}
async function create(request, env) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const b = await request.json().catch(() => null);
  if (!b) return json({ error: 'body' }, 400);
  if (env.SIGNUP_CODE && !same(String(b.code || ''), String(env.SIGNUP_CODE))) return json({ error: 'code' }, 403);
  const title = tidy(b.title, 40), names = cleanNames(b.people), pass = String(b.password || '');
  if (!title) return json({ error: 'title' }, 400);
  if (!names || names.length < 2 || names.length > MAX_PEOPLE) return json({ error: 'people' }, 400);
  if (!Number.isInteger(b.me) || b.me < 0 || b.me >= names.length) return json({ error: 'me' }, 400);
  if (pass.length < MIN_PASS || pass.length > MAX_PASS) return json({ error: 'short' }, 400);
  const limit = int(env.MAX_FAMILIES) || 2000;
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM families').first();
  if (n >= limit) return json({ error: 'full' }, 403);

  const key = newKey(), secret = rand(32), used = new Set(), now = Date.now();
  const people = names.map((name, i) => ({ id: slug(name, used), name, order: i + 1 }));
  const me = people[b.me], salt = rand(16), hash = await hashPass(pass, salt);
  const db = env.DB;
  await db.batch([
    db.prepare('INSERT INTO families (key,title,secret,organizer,createdAt) VALUES (?,?,?,?,?)').bind(key, title, secret, me.id, now),
    ...people.map(p => db.prepare('INSERT INTO people (family,id,name,"order",salt,hash,ver) VALUES (?,?,?,?,?,?,0)')
      .bind(key, p.id, p.name, p.order, p === me ? salt : '', p === me ? hash : ''))
  ]);
  return json({ key, me: me.id, token: await makeToken({ secret }, { id: me.id, ver: 0 }) });
}

/* ---------- one family's data ---------- */

async function api(request, db, fam, path, url) {
  const F = fam.key, post = request.method === 'POST';
  const me = await whoIs(request, fam, db);

  if (path === '/api/family') {
    const { results } = await db.prepare('SELECT id,name,hash FROM people WHERE family = ? ORDER BY "order", id').bind(F).all();
    return json({ title: fam.title, organizer: fam.organizer, me: me ? me.id : null, people: results.map(p => ({ id: p.id, name: p.name, claimed: !!p.hash })) });
  }
  if (path === '/api/items' && !post) {
    const { results } = await db.prepare(`SELECT ${ITEM_COLS} FROM items WHERE family = ? ORDER BY id`).bind(F).all();
    return json(results.map(r => ({ ...r, removed: !!r.removed })));
  }

  const body = post ? await request.json().catch(() => null) : null;
  if (post && !body) return json({ error: 'body' }, 400);

  // First visit makes a password for a name; after that the name only opens with it.
  if (path === '/api/signin') {
    if (!post) return json({ error: 'method' }, 405);
    const pass = String(body.password || '');
    const p = typeof body.person === 'string' ? await db.prepare('SELECT * FROM people WHERE family = ? AND id = ?').bind(F, body.person).first() : null;
    if (!p) return json({ error: 'person' }, 400);
    if (body.mode === 'create') {
      if (p.hash) return json({ error: 'claimed' }, 409);
      if (pass.length < MIN_PASS || pass.length > MAX_PASS) return json({ error: 'short' }, 400);
      const salt = rand(16);
      const r = await db.prepare("UPDATE people SET salt = ?, hash = ?, fails = 0, lockUntil = 0 WHERE family = ? AND id = ? AND hash = ''").bind(salt, await hashPass(pass, salt), F, p.id).run();
      if (!r.meta.changes) return json({ error: 'claimed' }, 409);
      return json({ me: p.id, token: await makeToken(fam, p) });
    }
    if (!p.hash) return json({ error: 'unclaimed' }, 409);
    if (p.lockUntil > Date.now()) return json({ error: 'locked' }, 429);
    if (!same(p.hash, await hashPass(pass.slice(0, MAX_PASS), p.salt))) {
      const fails = p.fails + 1, lock = fails >= MAX_FAILS;
      await db.prepare('UPDATE people SET fails = ?, lockUntil = ? WHERE family = ? AND id = ?').bind(lock ? 0 : fails, lock ? Date.now() + LOCK_MS : 0, F, p.id).run();
      return json({ error: lock ? 'locked' : 'wrong' }, lock ? 429 : 403);
    }
    if (p.fails) await db.prepare('UPDATE people SET fails = 0 WHERE family = ? AND id = ?').bind(F, p.id).run();
    return json({ me: p.id, token: await makeToken(fam, p) });
  }

  // Everything below needs a signed-in person.
  if (!me) return json({ error: 'signin' }, 401);

  if (path === '/api/buys' && !post) {
    const owner = url.searchParams.get('owner');
    if (owner === me.id) return json({ error: 'own list' }, 403);   // the whole point: you never get your own
    const { results } = await db.prepare('SELECT id,item,owner,"by",note,at FROM buys WHERE family = ? AND owner = ? ORDER BY id').bind(F, owner).all();
    return json(results);
  }
  if (!post) return json({ error: 'not found' }, 404);

  if (path === '/api/password') {
    const next = String(body.next || '');
    if (!same(me.hash, await hashPass(String(body.old || '').slice(0, MAX_PASS), me.salt))) return json({ error: 'wrong' }, 403);
    if (next.length < MIN_PASS || next.length > MAX_PASS) return json({ error: 'short' }, 400);
    const salt = rand(16), ver = me.ver + 1;
    await db.prepare('UPDATE people SET salt = ?, hash = ?, ver = ?, fails = 0, lockUntil = 0 WHERE family = ? AND id = ?').bind(salt, await hashPass(next, salt), ver, F, me.id).run();
    return json({ me: me.id, token: await makeToken(fam, { id: me.id, ver }) });
  }

  if (path.startsWith('/api/admin/')) return admin(db, fam, me, path, body);

  const m = path.match(/^\/api\/(items|buys)\/(set|update|delete)$/);
  if (!m) return json({ error: 'not found' }, 404);
  const coll = m[1], verb = m[2], id = body.id, d = body.data || {};
  if (typeof id !== 'string' || !ID.test(id)) return json({ error: 'id' }, 400);

  if (coll === 'items') {
    // You can only add to, change or remove things on your own list.
    const cur = await db.prepare('SELECT owner FROM items WHERE family = ? AND id = ?').bind(F, id).first();
    if (cur && cur.owner !== me.id) return json({ error: 'not yours' }, 403);
    if (verb === 'delete') {
      await db.prepare('DELETE FROM items WHERE family = ? AND id = ?').bind(F, id).run();
      return json({ ok: true });
    }
    if (verb === 'set') {
      if (d.owner !== me.id) return json({ error: 'not yours' }, 403);
      if (!text(d.title, 140).trim()) return json({ error: 'item' }, 400);
      if (!cur) {
        const { n } = await db.prepare('SELECT COUNT(*) AS n FROM items WHERE family = ? AND owner = ?').bind(F, me.id).first();
        if (n >= MAX_ITEMS) return json({ error: 'full' }, 400);
      }
      await db.prepare('INSERT OR REPLACE INTO items (family,id,owner,title,note,price,url,store,img,"order",removed,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(F, id, me.id, text(d.title, 140), text(d.note, 600), text(d.price, 40), text(d.url, 800), text(d.store, 40), text(d.img, 200), Number(d.order) || 0, d.removed ? 1 : 0, int(d.createdAt), int(d.updatedAt)).run();
      return json({ ok: true });
    }
    if (!cur) return json({ error: 'missing' }, 400);
    const sets = [], vals = [];
    const str = { title: 140, note: 600, price: 40, url: 800, store: 40 };
    for (const k in str) if (k in d) { sets.push(k + ' = ?'); vals.push(text(d[k], str[k])); }
    if ('removed' in d) { sets.push('removed = ?'); vals.push(d.removed ? 1 : 0); }
    if ('updatedAt' in d) { sets.push('updatedAt = ?'); vals.push(int(d.updatedAt)); }
    if (!sets.length || ('title' in d && !text(d.title, 140).trim())) return json({ error: 'patch' }, 400);
    await db.prepare(`UPDATE items SET ${sets.join(', ')} WHERE family = ? AND id = ?`).bind(...vals, F, id).run();
    return json({ ok: true });
  }

  // buys: a mark is always your own, and never on your own list
  if (verb === 'set') {
    if (typeof d.item !== 'string' || id !== d.item + '.' + me.id) return json({ error: 'buy' }, 400);
    const item = await db.prepare('SELECT owner FROM items WHERE family = ? AND id = ?').bind(F, d.item).first();
    if (!item) return json({ error: 'buy' }, 400);
    if (item.owner === me.id) return json({ error: 'own list' }, 403);
    await db.prepare('INSERT OR REPLACE INTO buys (family,id,item,owner,"by",note,at) VALUES (?,?,?,?,?,?,?)')
      .bind(F, id, d.item, item.owner, me.id, text(d.note, 160), int(d.at)).run();
    return json({ ok: true });
  }
  if (verb === 'delete') {
    await db.prepare('DELETE FROM buys WHERE family = ? AND id = ? AND "by" = ?').bind(F, id, me.id).run();
    return json({ ok: true });
  }
  if (!('note' in d)) return json({ error: 'patch' }, 400);
  const r = await db.prepare('UPDATE buys SET note = ? WHERE family = ? AND id = ? AND "by" = ?').bind(text(d.note, 160), F, id, me.id).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: 'missing' }, 400);
}

/* ---------- the organizer's controls ---------- */

async function admin(db, fam, me, path, body) {
  const F = fam.key;
  if (me.id !== fam.organizer) return json({ error: 'organizer only' }, 403);

  if (path === '/api/admin/title') {
    const title = tidy(body.title, 40);
    if (!title) return json({ error: 'title' }, 400);
    await db.prepare('UPDATE families SET title = ? WHERE key = ?').bind(title, F).run();
    return json({ ok: true });
  }
  if (path !== '/api/admin/person') return json({ error: 'not found' }, 404);

  const { results: people } = await db.prepare('SELECT id,name,"order" FROM people WHERE family = ?').bind(F).all();
  const target = people.find(p => p.id === body.id);
  const taken = (name, but) => people.some(p => p.id !== but && p.name.toLowerCase() === name.toLowerCase());

  if (body.op === 'add') {
    const name = tidy(body.name, 24);
    if (!name || taken(name)) return json({ error: 'name' }, 400);
    if (people.length >= MAX_PEOPLE) return json({ error: 'full' }, 400);
    const id = slug(name, new Set(people.map(p => p.id)));
    const order = Math.max(0, ...people.map(p => Number(p.order) || 0)) + 1;
    await db.prepare('INSERT INTO people (family,id,name,"order") VALUES (?,?,?,?)').bind(F, id, name, order).run();
    return json({ ok: true, id });
  }
  if (!target) return json({ error: 'person' }, 400);
  if (body.op === 'rename') {
    const name = tidy(body.name, 24);
    if (!name || taken(name, target.id)) return json({ error: 'name' }, 400);
    await db.prepare('UPDATE people SET name = ? WHERE family = ? AND id = ?').bind(name, F, target.id).run();
    return json({ ok: true });
  }
  if (target.id === me.id) return json({ error: 'self' }, 400);
  if (body.op === 'reset') {   // clears the password so they can make a new one; ends their sign-ins
    await db.prepare("UPDATE people SET salt = '', hash = '', ver = ver + 1, fails = 0, lockUntil = 0 WHERE family = ? AND id = ?").bind(F, target.id).run();
    return json({ ok: true });
  }
  if (body.op === 'remove') {
    if (people.length <= 2) return json({ error: 'too few' }, 400);
    await db.batch([
      db.prepare('DELETE FROM buys WHERE family = ? AND (owner = ? OR "by" = ?)').bind(F, target.id, target.id),
      db.prepare('DELETE FROM items WHERE family = ? AND owner = ?').bind(F, target.id),
      db.prepare('DELETE FROM people WHERE family = ? AND id = ?').bind(F, target.id)
    ]);
    return json({ ok: true });
  }
  return json({ error: 'op' }, 400);
}

// Classroom: students add each other and chat one-to-one, like a messaging app.
// To add someone you enter their Gmail, their username and their reg number; all three must match
// their account. They get a request and can accept or decline. Only accepted pairs can message.
// Signed-in only. Uses the same pg_session cookie that account.js sets.
const crypto = require('crypto');
const { Pool } = require('pg');

const ORIGINS = ['https://pulsegpa.vercel.app', 'https://pulsegpa-umohvictor799-2492.vercel.app'];
const COOKIE = 'pg_session';
const MAX_BODY = 1000;
const MAX_PER_10S = 6;

let pool;
function db() {
  if (!pool) {
    const u = new URL(process.env.DATABASE_URL);
    u.searchParams.delete('sslmode');
    u.searchParams.delete('uselibpqcompat');
    pool = new Pool({ connectionString: u.toString(), ssl: { rejectUnauthorized: true }, max: 3 });
  }
  return pool;
}
let ready = null;
function ensureTables() {
  if (!ready) {
    ready = (async () => {
      await db().query(`CREATE TABLE IF NOT EXISTS classroom_links (
        id BIGSERIAL PRIMARY KEY,
        requester_id TEXT NOT NULL,
        addressee_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await db().query('CREATE UNIQUE INDEX IF NOT EXISTS classroom_links_pair ON classroom_links (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))');
      await db().query(`CREATE TABLE IF NOT EXISTS classroom_dm (
        id BIGSERIAL PRIMARY KEY,
        from_id TEXT NOT NULL,
        to_id TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await db().query('CREATE INDEX IF NOT EXISTS classroom_dm_pair ON classroom_dm (from_id, to_id, id)');
    })().catch(err => { ready = null; throw err; });
  }
  return ready;
}

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function readCookie(req) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map(p => p.trim()).find(p => p.startsWith(COOKIE + '='));
  return hit ? decodeURIComponent(hit.slice(COOKIE.length + 1)) : null;
}
async function currentUser(req) {
  const token = readCookie(req);
  if (!token) return null;
  const r = await db().query(
    'SELECT u.id, u.name, u.reg_no FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()',
    [sha(token)]
  );
  return r.rows[0] || null;
}

const firstName = n => String(n || 'Student').trim().split(/\s+/)[0] || 'Student';
const fullName = n => String(n || 'Student').trim().slice(0, 60) || 'Student';
const cleanBody = v => String(v || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
const normReg = v => String(v || '').trim().toUpperCase();

async function linkBetween(a, b) {
  const r = await db().query(
    'SELECT id, status, requester_id, addressee_id FROM classroom_links WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1) LIMIT 1',
    [String(a), String(b)]
  );
  return r.rows[0] || null;
}

async function listAll(me) {
  const id = String(me.id);
  const rows = (await db().query(
    `SELECT l.id AS link_id, l.status, l.requester_id, l.addressee_id, o.id AS other_id, o.name AS other_name, o.reg_no AS other_reg
       FROM classroom_links l
       JOIN users o ON o.id::text = CASE WHEN l.requester_id = $1 THEN l.addressee_id ELSE l.requester_id END
      WHERE l.requester_id = $1 OR l.addressee_id = $1
      ORDER BY l.id DESC`, [id])).rows;
  const chats = [], incoming = [], outgoing = [];
  for (const r of rows) {
    const base = { linkId: Number(r.link_id), userId: String(r.other_id), name: firstName(r.other_name), fullName: fullName(r.other_name), reg: r.other_reg || '' };
    if (r.status === 'accepted') {
      const last = (await db().query(
        `SELECT body, created_at FROM classroom_dm
          WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1)
          ORDER BY id DESC LIMIT 1`, [id, String(r.other_id)])).rows[0];
      chats.push({ ...base, last: last ? last.body : '', at: last ? last.created_at : null });
    } else if (String(r.addressee_id) === id) incoming.push(base);
    else outgoing.push(base);
  }
  chats.sort((a, b) => String(b.at || 0).localeCompare(String(a.at || 0)));
  return { me: { id, name: firstName(me.name), fullName: fullName(me.name), reg: me.reg_no || '' }, chats, incoming, outgoing };
}

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  if (origin && !ORIGINS.includes(origin)) return res.status(403).json({ error: 'origin' });

  try {
    const me = await currentUser(req);
    if (!me) return res.status(401).json({ error: 'signed_out' });
    await ensureTables();
    const myId = String(me.id);
    const action = String((req.query && req.query.action) || (req.body && req.body.action) || '');

    if (req.method === 'GET' && action === 'list') {
      return res.status(200).json(await listAll(me));
    }

    if (req.method === 'GET' && action === 'messages') {
      const peer = String(req.query.with || '');
      const after = Number(req.query.after || 0);
      const link = await linkBetween(myId, peer);
      if (!link || link.status !== 'accepted') return res.status(403).json({ error: 'not_connected' });
      const rows = after > 0
        ? (await db().query('SELECT id, from_id, body, created_at FROM classroom_dm WHERE ((from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1)) AND id > $3 ORDER BY id ASC LIMIT 100', [myId, peer, after])).rows
        : (await db().query('SELECT id, from_id, body, created_at FROM classroom_dm WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1) ORDER BY id DESC LIMIT 80', [myId, peer])).rows.reverse();
      return res.status(200).json({ messages: rows.map(r => ({ id: Number(r.id), mine: String(r.from_id) === myId, body: r.body, at: r.created_at })) });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    const body = req.body || {};

    if (action === 'request') {
      const email = String(body.email || '').trim().toLowerCase();
      const username = String(body.username || '').trim().replace(/\s+/g, ' ');
      const regNo = normReg(body.regNo);
      if (!/^[^\s@]+@gmail\.com$/.test(email)) return res.status(400).json({ error: 'gmail' });
      if (username.length < 2) return res.status(400).json({ error: 'username' });
      if (!regNo) return res.status(400).json({ error: 'reg' });
      const found = (await db().query(
        'SELECT id, name, reg_no FROM users WHERE lower(email) = $1 AND lower(trim(name)) = lower($2) AND upper(trim(reg_no)) = $3 LIMIT 1',
        [email, username, regNo]
      )).rows[0];
      // One message for every mismatch, so nobody can tell which of the three details is wrong.
      if (!found) return res.status(404).json({ error: 'not_found' });
      if (String(found.id) === myId) return res.status(400).json({ error: 'self' });
      const existing = await linkBetween(myId, found.id);
      if (existing) return res.status(409).json({ error: existing.status === 'accepted' ? 'already' : 'pending' });
      await db().query('INSERT INTO classroom_links (requester_id, addressee_id) VALUES ($1, $2)', [myId, String(found.id)]);
      return res.status(201).json({ ok: true, name: firstName(found.name) });
    }

    if (action === 'respond') {
      const linkId = Number(body.linkId);
      if (!linkId) return res.status(400).json({ error: 'link' });
      if (body.accept) {
        const r = await db().query("UPDATE classroom_links SET status = 'accepted' WHERE id = $1 AND addressee_id = $2 AND status = 'pending'", [linkId, myId]);
        if (!r.rowCount) return res.status(404).json({ error: 'not_found' });
      } else {
        await db().query("DELETE FROM classroom_links WHERE id = $1 AND addressee_id = $2 AND status = 'pending'", [linkId, myId]);
      }
      return res.status(200).json({ ok: true });
    }

    if (action === 'send') {
      const peer = String(body.to || '');
      const text = cleanBody(body.body);
      if (!text || text.length > MAX_BODY) return res.status(400).json({ error: 'length' });
      const link = await linkBetween(myId, peer);
      if (!link || link.status !== 'accepted') return res.status(403).json({ error: 'not_connected' });
      const recent = await db().query("SELECT count(*)::int AS n FROM classroom_dm WHERE from_id = $1 AND created_at > now() - interval '10 seconds'", [myId]);
      if (recent.rows[0].n >= MAX_PER_10S) return res.status(429).json({ error: 'slow_down' });
      const r = await db().query('INSERT INTO classroom_dm (from_id, to_id, body) VALUES ($1, $2, $3) RETURNING id, created_at', [myId, peer, text]);
      return res.status(201).json({ message: { id: Number(r.rows[0].id), mine: true, body: text, at: r.rows[0].created_at } });
    }

    return res.status(400).json({ error: 'action' });
  } catch (err) {
    console.error('classroom failed:', err && err.message);
    return res.status(500).json({ error: 'server' });
  }
};

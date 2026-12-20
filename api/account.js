// Accounts and cloud saving. Sign-up needs a name, a Gmail address and a password.
// The app gives every student a registration number in the form 025/CYB/001 (sequential).
// Students sign in with that number and their password.
// Passwords are hashed with scrypt. Sessions are random tokens stored only as SHA-256 hashes.
// Each user has one saved copy of their data (courses, notes, progress) in Neon Postgres.
const crypto = require('crypto');
const { Pool } = require('pg');

const ORIGINS = ['https://pulsegpa.vercel.app', 'https://pulsegpa-umohvictor799-2492.vercel.app'];
const COOKIE = 'pg_session';
const SESSION_DAYS = 30;
const MAX_STATE_BYTES = 2 * 1024 * 1024;

let pool;
// The connection string may carry its own sslmode, which overrides the pool setting. Remove it and verify the certificate here instead.
function connectionString() {
  const u = new URL(process.env.DATABASE_URL);
  u.searchParams.delete('sslmode');
  u.searchParams.delete('uselibpqcompat');
  return u.toString();
}
// Neon closes idle connections. A dropped connection is replaced and the query is retried once.
function resetPool() { const p = pool; pool = null; if (p) p.end().catch(() => {}); }
async function dbq(text, params) {
  try { return await db().query(text, params); }
  catch (err) {
    if (err && err.code === '23505') throw err;
    const msg = String((err && err.message) || '');
    const dropped = /terminated|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EPIPE|Connection|timeout/i.test(msg) || ['57P01', '08006', '08003', '08000'].includes(err && err.code);
    if (!dropped) throw err;
    resetPool();
    return db().query(text, params);
  }
}
function db() {
  if (!pool) pool = new Pool({ connectionString: connectionString(), ssl: { rejectUnauthorized: true }, max: 3, idleTimeoutMillis: 5000, keepAlive: true, connectionTimeoutMillis: 10000 });
  return pool;
}
// Wrong-password lockout: five wrong attempts lock the registration number for 15 minutes.
let limiterReady = null;
function ensureLimiter() {
  if (!limiterReady) limiterReady = dbq('CREATE TABLE IF NOT EXISTS login_fails (reg_no TEXT PRIMARY KEY, fails INT NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ)')
    .catch(err => { limiterReady = null; throw err; });
  return limiterReady;
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return 'scrypt$' + salt.toString('base64') + '$' + hash.toString('base64');
}
function checkPassword(pw, stored) {
  const [kind, s, h] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !s || !h) return false;
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), want.length);
  return crypto.timingSafeEqual(got, want);
}

function readCookie(req) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map(p => p.trim()).find(p => p.startsWith(COOKIE + '='));
  return hit ? decodeURIComponent(hit.slice(COOKIE.length + 1)) : null;
}
function setSession(res, token) {
  res.setHeader('Set-Cookie', [COOKIE + '=' + encodeURIComponent(token), 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=' + (SESSION_DAYS * 86400)].join('; '));
}
function clearSession(res) {
  res.setHeader('Set-Cookie', COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
}

const publicUser = u => ({ email: u.email, name: u.name || '', regNo: u.reg_no || '' });

async function currentUser(req) {
  const token = readCookie(req);
  if (!token) return null;
  const r = await dbq(
    'SELECT u.id, u.email, u.name, u.reg_no FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()',
    [sha(token)]
  );
  return r.rows[0] || null;
}
async function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await dbq(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)",
    [sha(token), userId, String(SESSION_DAYS)]
  );
  setSession(res, token);
}

const validGmail = e => typeof e === 'string' && e.length <= 200 && /^[a-z0-9._%+-]+@gmail\.com$/.test(e);
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 80);
// Accepts 025/CYB/001, 025-cyb-001, 025cyb001 and similar, and returns the canonical form.
const canonicalReg = raw => {
  const m = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').match(/^(\d{3})(CYB)(\d{3,})$/);
  return m ? m[1] + '/' + m[2] + '/' + m[3] : '';
};
// Every student gets a registration number once, the first time the account is used.
async function ensureRegNo(row) {
  if (!row || row.reg_no) return row;
  const r = await dbq(
    "UPDATE users SET reg_no = '025/CYB/' || lpad(nextval('reg_seq')::text, 3, '0') WHERE id = $1 AND reg_no IS NULL RETURNING id, email, name, reg_no",
    [row.id]
  );
  return r.rows[0] || row;
}

const PUSH_HOSTS = [
  /^https:\/\/fcm\.googleapis\.com\//, /^https:\/\/updates\.push\.services\.mozilla\.com\//,
  /^https:\/\/web\.push\.apple\.com\//, /^https:\/\/[a-z0-9-]+\.notify\.windows\.com\//
];
// Subscriptions and reminder history. Created on first use.
let pushReady = null;
function ensurePush() {
  if (!pushReady) pushReady = dbq(`CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id BIGINT NOT NULL, sub JSONB NOT NULL);
    CREATE TABLE IF NOT EXISTS reminder_log (user_id BIGINT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (user_id, key));`)
    .catch(err => { pushReady = null; throw err; });
  return pushReady;
}

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  if (origin && !ORIGINS.includes(origin)) return res.status(403).json({ error: 'origin' });
  const action = String((req.query && req.query.action) || '');
  const body = req.body || {};

  try {
    if (action === 'config') {
      return res.status(200).json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' });
    }

    if (action === 'me') {
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'signed_out' });
      return res.status(200).json({ user: publicUser(await ensureRegNo(u)) });
    }

    if (action === 'password' && req.method === 'POST') {
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'signed_out' });
      const cur = await dbq('SELECT pass_hash FROM users WHERE id = $1', [u.id]);
      if (!checkPassword(String(body.current || ''), cur.rows[0] && cur.rows[0].pass_hash)) return res.status(401).json({ error: 'credentials' });
      const next = String(body.next || '');
      if (next.length < 8 || next.length > 200) return res.status(400).json({ error: 'password' });
      await dbq('UPDATE users SET pass_hash = $1 WHERE id = $2', [hashPassword(next), u.id]);
      return res.status(200).json({ ok: true });
    }

    if (action === 'register' && req.method === 'POST') {
      const name = cleanName(body.name);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (name.length < 2) return res.status(400).json({ error: 'name' });
      if (!validGmail(email)) return res.status(400).json({ error: 'gmail' });
      if (password.length < 8 || password.length > 200) return res.status(400).json({ error: 'password' });
      // Private app: only the first account (the owner) can be created. Everyone else is turned away.
      const count = await dbq('SELECT COUNT(*)::int AS n FROM users');
      if (count.rows[0].n > 0) return res.status(403).json({ error: 'closed' });
      const exists = await dbq('SELECT id FROM users WHERE email = $1', [email]);
      if (exists.rows.length) return res.status(409).json({ error: 'exists' });
      const r = await dbq(
        'INSERT INTO users (email, pass_hash, name) VALUES ($1, $2, $3) RETURNING id, email, name, reg_no',
        [email, hashPassword(password), name]
      );
      const row = await ensureRegNo(r.rows[0]);
      await startSession(res, row.id);
      return res.status(201).json({ user: publicUser(row) });
    }

    if (action === 'login' && req.method === 'POST') {
      const regNo = canonicalReg(body.regNo);
      const password = String(body.password || '');
      if (!regNo) return res.status(401).json({ error: 'credentials' });
      await ensureLimiter();
      const held = await dbq('SELECT 1 FROM login_fails WHERE reg_no = $1 AND locked_until > now()', [regNo]);
      if (held.rows.length) return res.status(429).json({ error: 'locked' });
      const r = await dbq('SELECT id, email, name, reg_no, pass_hash FROM users WHERE reg_no = $1', [regNo]);
      const u = r.rows[0];
      if (!u || !checkPassword(password, u.pass_hash)) {
        await dbq(
          `INSERT INTO login_fails (reg_no, fails, locked_until) VALUES ($1, 1, NULL)
           ON CONFLICT (reg_no) DO UPDATE SET
             fails = CASE WHEN login_fails.locked_until IS NOT NULL AND login_fails.locked_until <= now() THEN 1 ELSE login_fails.fails + 1 END,
             locked_until = CASE
               WHEN login_fails.locked_until IS NOT NULL AND login_fails.locked_until <= now() THEN NULL
               WHEN login_fails.fails + 1 >= 5 THEN now() + interval '15 minutes'
               ELSE NULL END`,
          [regNo]
        );
        return res.status(401).json({ error: 'credentials' });
      }
      await dbq('DELETE FROM login_fails WHERE reg_no = $1', [regNo]);
      await startSession(res, u.id);
      return res.status(200).json({ user: publicUser(await ensureRegNo(u)) });
    }

    if (action === 'google' && req.method === 'POST') {
      const clientId = process.env.GOOGLE_CLIENT_ID;
      if (!clientId) return res.status(503).json({ error: 'google_off' });
      const idToken = String(body.credential || '');
      if (!idToken) return res.status(400).json({ error: 'credential' });
      const info = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken))
        .then(r => (r.ok ? r.json() : null)).catch(() => null);
      const verified = info && (info.email_verified === 'true' || info.email_verified === true);
      if (!info || info.aud !== clientId || !verified) return res.status(401).json({ error: 'google' });
      const email = String(info.email).toLowerCase();
      const r = await dbq(
        `INSERT INTO users (email, google_sub, name) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO UPDATE SET google_sub = EXCLUDED.google_sub
         RETURNING id, email, name, reg_no`,
        [email, String(info.sub), cleanName(info.name)]
      );
      const row = await ensureRegNo(r.rows[0]);
      await startSession(res, row.id);
      return res.status(200).json({ user: publicUser(row) });
    }

    if (action === 'logout' && req.method === 'POST') {
      const token = readCookie(req);
      if (token) await dbq('DELETE FROM sessions WHERE token_hash = $1', [sha(token)]);
      clearSession(res);
      return res.status(200).json({ ok: true });
    }

    if (action === 'push') {
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'signed_out' });
      await ensurePush();
      if (req.method === 'PUT') {
        const sub = body.subscription;
        if (!sub || typeof sub.endpoint !== 'string' || !sub.keys || !PUSH_HOSTS.some(rx => rx.test(sub.endpoint))) {
          return res.status(400).json({ error: 'subscription' });
        }
        await dbq(
          'INSERT INTO push_subs (endpoint, user_id, sub) VALUES ($1, $2, $3) ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, sub = EXCLUDED.sub',
          [sub.endpoint, u.id, JSON.stringify(sub)]
        );
        return res.status(200).json({ ok: true });
      }
      if (req.method === 'DELETE') {
        await dbq('DELETE FROM push_subs WHERE endpoint = $1 AND user_id = $2', [String(body.endpoint || ''), u.id]);
        return res.status(200).json({ ok: true });
      }
    }

    if (action === 'push') {
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'signed_out' });
      await ensurePush();
      if (req.method === 'PUT') {
        const sub = body.subscription;
        if (!sub || typeof sub.endpoint !== 'string' || !sub.keys || !PUSH_HOSTS.some(rx => rx.test(sub.endpoint))) {
          return res.status(400).json({ error: 'subscription' });
        }
        await dbq(
          'INSERT INTO push_subs (endpoint, user_id, sub) VALUES ($1, $2, $3) ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, sub = EXCLUDED.sub',
          [sub.endpoint, u.id, JSON.stringify(sub)]
        );
        return res.status(200).json({ ok: true });
      }
      if (req.method === 'DELETE') {
        await dbq('DELETE FROM push_subs WHERE endpoint = $1 AND user_id = $2', [String(body.endpoint || ''), u.id]);
        return res.status(200).json({ ok: true });
      }
    }

    if (action === 'state') {
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'signed_out' });
      if (req.method === 'GET') {
        const r = await dbq('SELECT state, saved_at FROM app_state WHERE user_id = $1', [u.id]);
        if (!r.rows[0]) return res.status(200).json({ state: null, savedAt: 0 });
        return res.status(200).json({ state: r.rows[0].state, savedAt: Number(r.rows[0].saved_at) });
      }
      if (req.method === 'DELETE') {
        await dbq('DELETE FROM app_state WHERE user_id = $1', [u.id]);
        return res.status(200).json({ ok: true });
      }
      if (req.method === 'PUT') {
        const state = body.state;
        const savedAt = Number(body.savedAt) || Date.now();
        if (!state || typeof state !== 'object') return res.status(400).json({ error: 'state' });
        const json = JSON.stringify(state);
        if (json.length > MAX_STATE_BYTES) return res.status(413).json({ error: 'too_large' });
        // Only overwrite the saved copy when this device's copy is newer.
        await dbq(
          `INSERT INTO app_state (user_id, state, saved_at, updated_at) VALUES ($1, $2, $3, now())
           ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, saved_at = EXCLUDED.saved_at, updated_at = now()
           WHERE app_state.saved_at <= EXCLUDED.saved_at`,
          [u.id, json, savedAt]
        );
        return res.status(200).json({ ok: true, savedAt });
      }
    }

    return res.status(404).json({ error: 'not_found' });
  } catch (err) {
    if (err && err.code === '23505') return res.status(409).json({ error: 'exists' });
    console.error('account error', action, err && err.message);
    return res.status(500).json({ error: 'server' });
  }
};

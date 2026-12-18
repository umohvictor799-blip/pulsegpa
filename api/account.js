// Accounts and cloud saving. Sign-up needs a name, a Gmail address, a school registration number and a password.
// Passwords are hashed with scrypt. Sessions are random tokens stored only as SHA-256 hashes.
// Each user has one saved copy of their data (courses, notes, progress) in Neon Postgres.
const crypto = require('crypto');
const { Pool } = require('pg');

const ORIGINS = ['https://pulsegpa.vercel.app', 'https://pulsegpa-umohvictor799-2492.vercel.app'];
const COOKIE = 'pg_session';
const SESSION_DAYS = 30;
const MAX_STATE_BYTES = 2 * 1024 * 1024;

let pool;
function db() {
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, max: 3 });
  return pool;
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
  const r = await db().query(
    'SELECT u.id, u.email, u.name, u.reg_no FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()',
    [sha(token)]
  );
  return r.rows[0] || null;
}
async function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db().query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)",
    [sha(token), userId, String(SESSION_DAYS)]
  );
  setSession(res, token);
}

const validGmail = e => typeof e === 'string' && e.length <= 200 && /^[a-z0-9._%+-]+@gmail\.com$/.test(e);
const validRegNo = r => typeof r === 'string' && /^[A-Z0-9\/\-.]{4,30}$/.test(r);
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const cleanReg = r => String(r || '').trim().toUpperCase();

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
      return res.status(200).json({ user: publicUser(u) });
    }

    if (action === 'register' && req.method === 'POST') {
      const name = cleanName(body.name);
      const email = String(body.email || '').trim().toLowerCase();
      const regNo = cleanReg(body.regNo);
      const password = String(body.password || '');
      if (name.length < 2) return res.status(400).json({ error: 'name' });
      if (!validGmail(email)) return res.status(400).json({ error: 'gmail' });
      if (!validRegNo(regNo)) return res.status(400).json({ error: 'regno' });
      if (password.length < 8 || password.length > 200) return res.status(400).json({ error: 'password' });
      const taken = await db().query('SELECT email, reg_no FROM users WHERE email = $1 OR reg_no = $2', [email, regNo]);
      if (taken.rows.some(r => r.email === email)) return res.status(409).json({ error: 'exists' });
      if (taken.rows.length) return res.status(409).json({ error: 'regno_taken' });
      const r = await db().query(
        'INSERT INTO users (email, pass_hash, name, reg_no) VALUES ($1, $2, $3, $4) RETURNING id, email, name, reg_no',
        [email, hashPassword(password), name, regNo]
      );
      await startSession(res, r.rows[0].id);
      return res.status(201).json({ user: publicUser(r.rows[0]) });
    }

    if (action === 'login' && req.method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const r = await db().query('SELECT id, email, name, reg_no, pass_hash FROM users WHERE email = $1', [email]);
      const u = r.rows[0];
      if (!u || !checkPassword(password, u.pass_hash)) return res.status(401).json({ error: 'credentials' });
      await startSession(res, u.id);
      return res.status(200).json({ user: publicUser(u) });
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
      const r = await db().query(
        `INSERT INTO users (email, google_sub, name) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO UPDATE SET google_sub = EXCLUDED.google_sub
         RETURNING id, email, name, reg_no`,
        [email, String(info.sub), cleanName(info.name)]
      );
      await startSession(res, r.rows[0].id);
      return res.status(200).json({ user: publicUser(r.rows[0]) });
    }

    if (action === 'profile' && req.method === 'POST') {
      // Used once by Google sign-ins, which do not yet have a name and registration number on the account.
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'signed_out' });
      if (u.reg_no) return res.status(409).json({ error: 'regno_set' });
      const name = cleanName(body.name);
      const regNo = cleanReg(body.regNo);
      if (name.length < 2) return res.status(400).json({ error: 'name' });
      if (!validRegNo(regNo)) return res.status(400).json({ error: 'regno' });
      try {
        const r = await db().query('UPDATE users SET name = $2, reg_no = $3 WHERE id = $1 RETURNING id, email, name, reg_no', [u.id, name, regNo]);
        return res.status(200).json({ user: publicUser(r.rows[0]) });
      } catch (e) {
        if (e && e.code === '23505') return res.status(409).json({ error: 'regno_taken' });
        throw e;
      }
    }

    if (action === 'logout' && req.method === 'POST') {
      const token = readCookie(req);
      if (token) await db().query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)]);
      clearSession(res);
      return res.status(200).json({ ok: true });
    }

    if (action === 'state') {
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'signed_out' });
      if (req.method === 'GET') {
        const r = await db().query('SELECT state, saved_at FROM app_state WHERE user_id = $1', [u.id]);
        if (!r.rows[0]) return res.status(200).json({ state: null, savedAt: 0 });
        return res.status(200).json({ state: r.rows[0].state, savedAt: Number(r.rows[0].saved_at) });
      }
      if (req.method === 'DELETE') {
        await db().query('DELETE FROM app_state WHERE user_id = $1', [u.id]);
        return res.status(200).json({ ok: true });
      }
      if (req.method === 'PUT') {
        const state = body.state;
        const savedAt = Number(body.savedAt) || Date.now();
        if (!state || typeof state !== 'object') return res.status(400).json({ error: 'state' });
        const json = JSON.stringify(state);
        if (json.length > MAX_STATE_BYTES) return res.status(413).json({ error: 'too_large' });
        // Only overwrite the saved copy when this device's copy is newer.
        await db().query(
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
    console.error('account error', action, err && err.message);
    return res.status(500).json({ error: 'server' });
  }
};

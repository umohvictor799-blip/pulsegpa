// Class reminders. An external scheduler calls this every minute with the CRON_SECRET key.
// For each saved timetable, it sends a phone alert 60, 30, 5 and 1 minutes before each class,
// and once when the class starts. Each alert is sent once per device. Times are Africa/Lagos.
const crypto = require('crypto');
const webpush = require('web-push');
const { Pool } = require('pg');
const { ensurePushTables } = require('./_db');

const ZONE = 'Africa/Lagos';
const MARKS = [60, 30, 5, 1, 0];
let pool;
function db() {
  if (!pool) {
    const u = new URL(process.env.DATABASE_URL);
    u.searchParams.delete('sslmode'); u.searchParams.delete('uselibpqcompat');
    pool = new Pool({ connectionString: u.toString(), ssl: { rejectUnauthorized: true }, max: 2 });
  }
  return pool;
}
function lagosNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = t => parts.find(p => p.type === t).value;
  return { day: get('weekday'), date: get('year') + '-' + get('month') + '-' + get('day') };
}
const short = h => crypto.createHash('sha256').update(h).digest('hex').slice(0, 12);

module.exports = async (req, res) => {
  const given = String((req.query && req.query.key) || '') || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const want = process.env.CRON_SECRET || '';
  if (!want || given !== want) return res.status(401).json({ error: 'unauthorized' });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://pulsegpa.vercel.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  try {
    await ensurePushTables(db());
    const now = Date.now();
    const { day, date } = lagosNow();
    const rows = (await db().query(
      'SELECT p.user_id, p.endpoint, p.sub, s.state FROM push_subs p JOIN app_state s ON s.user_id = p.user_id'
    )).rows;
    let sent = 0, skipped = 0;
    for (const row of rows) {
      const slots = (row.state && Array.isArray(row.state.timetable)) ? row.state.timetable : [];
      for (const slot of slots) {
        if (slot.day !== day || !/^\d{2}:\d{2}$/.test(slot.start || '')) continue;
        const mins = (Date.parse(date + 'T' + slot.start + ':00+01:00') - now) / 60000;
        const mark = MARKS.find(k => mins <= k && mins > k - 1);
        if (mark === undefined) continue;
        const key = date + '|' + slot.id + '|' + mark + '|' + short(row.endpoint);
        const fresh = await db().query('INSERT INTO reminder_log (user_id, key) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING key', [row.user_id, key]);
        if (!fresh.rows.length) { skipped++; continue; }
        const name = slot.code + (slot.title ? ' ' + slot.title : '');
        const payload = mark === 0
          ? { title: slot.code + ' has started', body: name + ' is starting now. Open PulseGPA to join your lecture.' }
          : { title: slot.code + ' starts ' + (mark === 60 ? 'in 1 hour' : mark === 1 ? 'in about a minute' : 'in ' + mark + ' minutes'), body: name + ' at ' + slot.start + '. Get ready to join.' };
        try {
          await webpush.sendNotification(row.sub, JSON.stringify(payload), { TTL: 900 });
          sent++;
        } catch (err) {
          if (err && (err.statusCode === 404 || err.statusCode === 410)) {
            await db().query('DELETE FROM push_subs WHERE endpoint = $1', [row.endpoint]);
          }
        }
      }
    }
    return res.status(200).json({ ok: true, sent, skipped });
  } catch (err) {
    console.error('reminders error', err && err.message);
    return res.status(500).json({ error: 'server' });
  }
};

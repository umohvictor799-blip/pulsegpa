// Sends one alert to one device's push subscription. Stores nothing.
const webpush = require('web-push');

const ALLOWED_HOSTS = [
  /^https:\/\/fcm\.googleapis\.com\//,
  /^https:\/\/updates\.push\.services\.mozilla\.com\//,
  /^https:\/\/web\.push\.apple\.com\//,
  /^https:\/\/[a-z0-9-]+\.notify\.windows\.com\//
];

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { subscription, title, body } = req.body || {};
  if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.keys) {
    return res.status(400).json({ error: 'subscription' });
  }
  if (!ALLOWED_HOSTS.some(rx => rx.test(subscription.endpoint))) {
    return res.status(400).json({ error: 'endpoint' });
  }
  const t = String(title || 'PulseGPA').slice(0, 80);
  const b = String(body || '').slice(0, 240);
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'https://pulsegpa.vercel.app',
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );
    await webpush.sendNotification(subscription, JSON.stringify({ title: t, body: b }), { TTL: 3600 });
    return res.status(201).json({ ok: true });
  } catch (err) {
    const code = err && err.statusCode ? err.statusCode : 500;
    return res.status(code === 404 || code === 410 ? code : 502).json({ error: 'push' });
  }
};

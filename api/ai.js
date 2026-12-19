// AI for the public site. Tries a free service that needs no API key first.
// If that is unavailable and GEMINI_API_KEY is set, uses Gemini. Keys stay on the server.
const ORIGINS = ['https://pulsegpa.vercel.app', 'https://pulsegpa-umohvictor799-2492.vercel.app'];
const FREE_URL = 'https://text.pollinations.ai/openai';
const FREE_GET_URL = 'https://text.pollinations.ai/';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent';
const TIMEOUT_MS = 25000;
const webpush = require('web-push');
// Push services PulseGPA may send alerts to (a device's own subscription only).
const PUSH_HOSTS = [
  /^https:\/\/fcm\.googleapis\.com\//,
  /^https:\/\/updates\.push\.services\.mozilla\.com\//,
  /^https:\/\/web\.push\.apple\.com\//,
  /^https:\/\/[a-z0-9-]+\.notify\.windows\.com\//
];
/* Sends one alert to the device that asked for the work. Runs on the server, so it still
   arrives when the phone has moved to another app and paused the page. */
async function notifyDevice(n) {
  if (!n || !n.subscription || typeof n.subscription.endpoint !== 'string' || !n.subscription.keys) return;
  if (!PUSH_HOSTS.some(rx => rx.test(n.subscription.endpoint))) return;
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'https://pulsegpa.vercel.app',
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );
    await webpush.sendNotification(n.subscription,
      JSON.stringify({ title: String(n.title || 'PulseGPA').slice(0, 80), body: String(n.body || '').slice(0, 240) }),
      { TTL: 3600 });
  } catch (e) { console.log('push failed:', e && e.statusCode, e && e.message); }
}

async function viaFreePost(prompt, system) {
  const r = await fetch(FREE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: system + '\n\n' + prompt }] }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!r.ok) throw new Error('post ' + r.status);
  const data = await r.json();
  const text = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
  if (!text.trim()) throw new Error('post empty');
  return text.trim();
}

async function viaFreeGet(prompt, system) {
  const r = await fetch(FREE_GET_URL + encodeURIComponent(system + '\n\n' + prompt), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error('get ' + r.status);
  const text = (await r.text()).trim();
  if (!text) throw new Error('get empty');
  return text;
}

async function viaFree(prompt, system) {
  try { return await viaFreePost(prompt, system); }
  catch (e1) { return await viaFreeGet(prompt, system); }
}

const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

async function geminiOnce(model, prompt, key) {
  return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 16000, temperature: 0.4 } }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
}

async function viaGemini(prompt, key) {
  let r = null;
  for (const model of GEMINI_MODELS) {
    r = await geminiOnce(model, prompt, key);
    if (r.status !== 429 && r.status !== 503) break;
    await new Promise(res => setTimeout(res, 1500));
  }
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).error.message; } catch (e) { /* no body */ }
    throw new Error('gemini ' + r.status + (msg ? ': ' + msg.slice(0, 160) : ''));
  }
  const data = await r.json();
  const part = data && data.candidates && data.candidates[0] && data.candidates[0].content &&
    data.candidates[0].content.parts && data.candidates[0].content.parts[0];
  const text = ((part && part.text) || '').trim();
  if (!text) throw new Error('gemini empty');
  return text;
}

async function getText(prompt, json) {
  const system = json ? 'You are a precise study assistant. Reply with only valid JSON, no commentary, no code fences.'
                      : 'You are a patient, accurate university study assistant.';
  const full = json ? prompt + '\n\nReturn only valid JSON.' : prompt;
  if (process.env.GEMINI_API_KEY) {
    try { return await viaGemini(full, process.env.GEMINI_API_KEY); }
    catch (e) { console.log('gemini failed, trying free source:', e && e.message); }
  }
  return await viaFree(full, system);
}

function parseJsonReply(text) {
  const clean = text.replace(/```json|```/g, '').trim();
  try { return JSON.parse(clean); } catch (e) {
    const a = clean.indexOf('{'), b = clean.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(clean.slice(a, b + 1));
    throw e;
  }
}

async function check(label, fn) {
  try { const t = await fn(); return { [label]: 'ok', reply: t.slice(0, 80) }; }
  catch (e) { return { [label]: 'failed', detail: String(e && e.message || e).slice(0, 200) }; }
}

module.exports = async (req, res) => {
  // Diagnostic: GET /api/ai?ping=1 tests each AI source from Vercel's network.
  if (req.method === 'GET' && req.query && req.query.ping) {
    const out = {
      freePost: await check('post', () => viaFreePost('Reply with the word OK.', 'Reply briefly.')),
      freeGet: await check('get', () => viaFreeGet('Reply with the word OK.', 'Reply briefly.')),
      gemini: process.env.GEMINI_API_KEY
        ? await check('gemini', () => viaGemini('Reply with the word OK.', process.env.GEMINI_API_KEY))
        : 'no GEMINI_API_KEY set'
    };
    return res.status(200).json(out);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const origin = req.headers.origin || '';
  if (origin && !ORIGINS.includes(origin)) return res.status(403).json({ error: 'origin' });
  const { prompt, json, notify } = req.body || {};
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) {
    return res.status(400).json({ error: 'prompt' });
  }
  try {
    const text = await getText(prompt, !!json);
    let out;
    if (json) {
      try { out = { json: parseJsonReply(text) }; }
      catch (e) { return res.status(502).json({ error: 'invalid_json' }); }
    } else {
      out = { text };
    }
    await notifyDevice(notify);
    return res.status(200).json(out);
  } catch (e) {
    console.log('api/ai failed:', e && e.message);
    return res.status(502).json({ error: 'upstream', detail: String(e && e.message || '').slice(0, 200) });
  }
};

// AI for the public site. Uses Gemini with the server-side GEMINI_API_KEY.
// Long study notes need time, so the main model gets most of the 60-second function limit,
// and a faster model is tried for the remainder. Keys never leave the server.
const ORIGINS = ['https://pulsegpa.vercel.app', 'https://pulsegpa-umohvictor799-2492.vercel.app'];
// Quick chat questions try the lighter model first; long notes use the stronger one.
const FAST_MODELS = [
  { name: 'gemini-flash-lite-latest', timeoutMs: 18000 },
  { name: 'gemini-flash-latest', timeoutMs: 25000 }
];
const NOTE_MODELS = [
  { name: 'gemini-flash-latest', timeoutMs: 40000 },
  { name: 'gemini-flash-lite-latest', timeoutMs: 14000 }
];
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

async function postModel(model, body, key, timeoutMs) {
  return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  });
}

async function callModel(model, prompt, key, timeoutMs, maxTokens) {
  // thinkingBudget 0 skips the hidden reasoning step, which is the main source of delay.
  const base = { contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4 } };
  let r = await postModel(model, Object.assign({}, base, { generationConfig: Object.assign({}, base.generationConfig, { thinkingConfig: { thinkingBudget: 0 } }) }), key, timeoutMs);
  if (r.status === 400) {
    // Some models reject thinkingConfig; retry once without it.
    r = await postModel(model, base, key, timeoutMs);
  }
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).error.message; } catch (e) { /* no body */ }
    throw new Error(model + ' ' + r.status + (msg ? ': ' + msg.slice(0, 160) : ''));
  }
  const data = await r.json();
  const part = data && data.candidates && data.candidates[0] && data.candidates[0].content &&
    data.candidates[0].content.parts && data.candidates[0].content.parts[0];
  const text = ((part && part.text) || '').trim();
  if (!text) throw new Error(model + ' returned no text');
  return text;
}

// Cerebras runs open models very fast on a generous free tier. It is tried first when its key is set.
const CEREBRAS_MODEL = process.env.CEREBRAS_MODEL || 'llama-3.3-70b';
async function callCerebras(prompt, maxTokens, timeoutMs) {
  const key = process.env.CEREBRAS_API_KEY;
  const r = await fetch('https://api.cerebras.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
    body: JSON.stringify({ model: CEREBRAS_MODEL, messages: [{ role: 'user', content: prompt }], max_tokens: maxTokens, temperature: 0.4 }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).message || ''; } catch (e) { /* no body */ }
    throw new Error('cerebras ' + r.status + (msg ? ': ' + String(msg).slice(0, 160) : ''));
  }
  const data = await r.json();
  const text = ((data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
  if (!text) throw new Error('cerebras returned no text');
  return text;
}

async function getText(prompt, json, fast) {
  const full = json ? prompt + '\n\nReturn only valid JSON. No commentary, no code fences.' : prompt;
  const maxTokens = (fast && !json) ? 2048 : 6000;
  let lastError = null;
  if (process.env.CEREBRAS_API_KEY) {
    try { return await callCerebras(full, maxTokens, 30000); }
    catch (e) { lastError = e; console.log('cerebras attempt failed:', e && e.message); }
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw lastError || new Error('No AI key is set on the server');
  const list = (fast && !json) ? FAST_MODELS : NOTE_MODELS;
  for (const m of list) {
    try { return await callModel(m.name, full, key, m.timeoutMs, maxTokens); }
    catch (e) { lastError = e; console.log('ai attempt failed:', e && e.message); }
  }
  throw lastError;
}

function parseJsonReply(text) {
  const clean = text.replace(/```json|```/g, '').trim();
  try { return JSON.parse(clean); } catch (e) {
    const a = clean.indexOf('{'), b = clean.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(clean.slice(a, b + 1));
    throw e;
  }
}

module.exports = async (req, res) => {
  // Diagnostic: GET /api/ai?ping=1 checks the AI from Vercel's network.
  if (req.method === 'GET' && req.query && req.query.ping) {
    try {
      const reply = await getText('Reply with the word OK.', false, true);
      return res.status(200).json({ ai: 'ok', reply: reply.slice(0, 40) });
    } catch (e) {
      return res.status(200).json({ ai: 'failed', detail: String(e && e.message || e).slice(0, 200) });
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const origin = req.headers.origin || '';
  if (origin && !ORIGINS.includes(origin)) return res.status(403).json({ error: 'origin' });
  const { prompt, json, notify, fast } = req.body || {};
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) {
    return res.status(400).json({ error: 'prompt' });
  }
  try {
    const text = await getText(prompt, !!json, !!fast);
    let out;
    if (json) {
      try { out = { json: parseJsonReply(text) }; }
      catch (e) { return res.status(502).json({ error: 'invalid_json', detail: 'The reply was not complete. Try again.' }); }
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

// AI for the public site. Uses Gemini with the server-side GEMINI_API_KEY.
// Long study notes need time, so the main model gets most of the 60-second function limit,
// and a faster model is tried for the remainder. Keys never leave the server.
const ORIGINS = ['https://pulsegpa.vercel.app', 'https://pulsegpa-umohvictor799-2492.vercel.app'];
// Quick chat questions try the lighter model first; long notes use the stronger one.
const FAST_MODELS = [
  { name: 'gemini-flash-lite-latest', timeoutMs: 18000 },
  { name: 'gemini-flash-latest', timeoutMs: 25000 }
];
// Notes try the lighter, quicker model first so the student is not kept waiting; the stronger model takes over if it fails.
const NOTE_MODELS = [
  { name: 'gemini-flash-lite-latest', timeoutMs: 28000 },
  { name: 'gemini-flash-latest', timeoutMs: 25000 }
];
// Photos (snap or scan) need the stronger reader first.
const PHOTO_MODELS = [
  { name: 'gemini-flash-latest', timeoutMs: 40000 },
  { name: 'gemini-flash-lite-latest', timeoutMs: 14000 }
];
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_CHARS = 3000000;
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

async function callModel(model, prompt, key, timeoutMs, maxTokens, image) {
  // thinkingBudget 0 skips the hidden reasoning step, which is the main source of delay.
  const parts = image ? [{ inline_data: { mime_type: image.mime, data: image.data } }, { text: prompt }] : [{ text: prompt }];
  const base = { contents: [{ parts }], generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4 } };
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

// The platform stops this function at 60 seconds, and a stopped function returns no answer at all.
// So every attempt is capped by what is left of one budget, and a slow provider hands over to the next.
const BUDGET_MS = 52000;
const MIN_ATTEMPT_MS = 4000;
async function getText(prompt, json, fast, budgetMs = BUDGET_MS, image) {
  const deadline = Date.now() + budgetMs;
  const full = json ? prompt + '\n\nReturn only valid JSON. No commentary, no code fences.' : prompt;
  const maxTokens = (fast && !json) ? 4096 : 8000;
  let lastError = null;
  const attempt = async (name, run, capMs) => {
    const ms = Math.min(capMs, deadline - Date.now() - 2000);
    if (ms < MIN_ATTEMPT_MS) return null;
    try { return await run(ms); }
    catch (e) { lastError = e; console.log(name + ' attempt failed:', e && e.message); return null; }
  };
  if (process.env.CEREBRAS_API_KEY && !image) {
    const t = await attempt('cerebras', ms => callCerebras(full, maxTokens, ms), 20000);
    if (t) return t;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw lastError || new Error('No AI key is set on the server');
  const list = image ? PHOTO_MODELS : (fast && !json) ? FAST_MODELS : NOTE_MODELS;
  for (const m of list) {
    const t = await attempt(m.name, ms => callModel(m.name, full, key, ms, maxTokens, image), m.timeoutMs);
    if (t) return t;
  }
  throw lastError || new Error('out of time');
}
function failureInfo(e) {
  const msg = String((e && e.message) || '');
  if (/abort|timeout|timed out|out of time/i.test(msg) || (e && (e.name === 'TimeoutError' || e.name === 'AbortError'))) return { status: 504, code: 'timeout', msg };
  if (/\b429\b|\b503\b|rate|quota|overload|busy/i.test(msg)) return { status: 429, code: 'rate_limited', msg };
  return { status: 502, code: 'upstream', msg };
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
  const { prompt, json, notify, fast, image } = req.body || {};
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) {
    return res.status(400).json({ error: 'prompt' });
  }
  let photo = null;
  if (image) {
    if (!image || typeof image !== 'object' || !PHOTO_TYPES.includes(image.mime) ||
        typeof image.data !== 'string' || !image.data || image.data.length > PHOTO_MAX_CHARS ||
        !/^[A-Za-z0-9+/=]+$/.test(image.data)) {
      return res.status(400).json({ error: 'image', detail: 'Send a JPEG, PNG or WebP photo under the size limit.' });
    }
    photo = { mime: image.mime, data: image.data };
  }
  try {
    const text = await getText(prompt, !!json, !!fast, undefined, photo);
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
    const info = failureInfo(e);
    console.log('api/ai failed:', info.code, info.msg);
    return res.status(info.status).json({ error: info.code, detail: info.msg.slice(0, 200) });
  }
};

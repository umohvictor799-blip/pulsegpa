// Server-side AI for the public site. The Gemini key lives in the GEMINI_API_KEY
// environment variable, never in the page or the repo.
const ORIGINS = ['https://pulsegpa.vercel.app', 'https://pulsegpa-umohvictor799-2492.vercel.app'];
const MODEL_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

module.exports = async (req, res) => {
  console.log('api/ai', req.method, typeof req.body);
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const origin = req.headers.origin || '';
  if (origin && !ORIGINS.includes(origin)) return res.status(403).json({ error: 'origin' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'not_configured' });
  const { prompt, json } = req.body || {};
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) {
    return res.status(400).json({ error: 'prompt' });
  }
  try {
    const r = await fetch(MODEL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    if (!r.ok) return res.status(502).json({ error: 'upstream' });
    const data = await r.json();
    const part = data && data.candidates && data.candidates[0] && data.candidates[0].content &&
      data.candidates[0].content.parts && data.candidates[0].content.parts[0];
    const text = ((part && part.text) || '').trim();
    if (!text) return res.status(502).json({ error: 'empty' });
    if (json) {
      try { return res.status(200).json({ json: JSON.parse(text.replace(/```json|```/g, '').trim()) }); }
      catch (e) { return res.status(502).json({ error: 'invalid_json' }); }
    }
    return res.status(200).json({ text });
  } catch (e) {
    return res.status(502).json({ error: 'upstream' });
  }
};

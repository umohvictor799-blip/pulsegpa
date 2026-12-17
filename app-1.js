/* ============================================================
   PulseGPA — app logic
   Grades: attendance (20) + theory tests (30) + objective exam (50)
   ============================================================ */

const AI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

function c(code, title, level, sem, units) { return { code, title, level, sem, units }; }

/* Full B.Tech. Cybersecurity course list, 100L–500L (no scores pre-loaded).
   Carryover retakes appear once, under their 100L entry. */
const COURSES = [
  c('BIO101','General Biology I','100','1st',2),
  c('BIO107','General Biology Practical I','100','1st',1),
  c('COS101','Introduction to Computing Sciences','100','1st',3),
  c('FCSC107','Laboratory Practical I Using BASIC','100','1st',1),
  c('FCSC113','Computer in Society','100','1st',2),
  c('FCYB103','Fundamentals of Linux I','100','1st',2),
  c('GST111','Communication in English','100','1st',2),
  c('MTH101','Elementary Mathematics I','100','1st',2),
  c('PHY101','General Physics I','100','1st',2),
  c('PHY107','General Practical Physics I','100','1st',1),
  c('STA111','Descriptive Statistics','100','1st',3),
  c('COS102','Problem Solving','100','2nd',3),
  c('FCMT102','Communication Techniques','100','2nd',1),
  c('FCSC102','Basic Computer Application using LATEX','100','2nd',2),
  c('FCSC106','Computational Thinking','100','2nd',2),
  c('FCSC108','Laboratory Practical II Using Python','100','2nd',1),
  c('FCYB104','Fundamentals of Linux System II','100','2nd',2),
  c('FGST122','Use of Library and E-Library Technology','100','2nd',1),
  c('FSEN112','Principles of Programming (Elective)','100','2nd',2),
  c('GST112','Nigerian People and Culture','100','2nd',2),
  c('MTH102','Elementary Mathematics II','100','2nd',2),
  c('PHY102','General Physics II','100','2nd',2),
  c('PHY108','General Practical Physics II','100','2nd',1),

  c('COS201','Computer Programming I','200','1st',3),
  c('CYB201','Introduction to Cybersecurity and Strategy','200','1st',2),
  c('CSC203','Discrete Structures','200','1st',2),
  c('SEN201','Introduction to Software Engineering','200','1st',2),
  c('IFT211','Digital Logic Design','200','1st',2),
  c('ENT211','Entrepreneurship and Innovation','200','1st',2),
  c('MTH201','Mathematical Methods I','200','1st',2),
  c('STA201','Probability and Statistics','200','1st',2),
  c('FCYB201','Linux System Administration & Shell Scripting','200','1st',2),
  c('COS202','Computer Programming II','200','2nd',3),
  c('CYB202','Cybercrime, Law and Countermeasures','200','2nd',2),
  c('CSC204','Data Structures and Algorithms','200','2nd',3),
  c('CYB204','Introduction to Cryptography','200','2nd',2),
  c('IFT212','Computer Architecture and Organization','200','2nd',2),
  c('GST212','Philosophy, Logic and Human Existence','200','2nd',2),
  c('FCYB202','Practical Network Fundamentals','200','2nd',1),

  c('CYB301','Cryptography Techniques, Algorithms and Applications','300','1st',3),
  c('CYB303','Cybersecurity Risks Analysis, Challenges and Mitigation','300','1st',2),
  c('CSC301','Data Structures and Algorithm Analysis','300','1st',3),
  c('CSC305','Operating Systems','300','1st',3),
  c('CSC309','Database Management Systems','300','1st',3),
  c('ICT305','Data Communication Systems & Networks','300','1st',3),
  c('CYB305','Digital Forensics and Investigation Methods','300','1st',2),
  c('ENT312','Venture Creation','300','1st',2),
  c('CYB302','Biometrics Security','300','2nd',2),
  c('CYB304','Information Security Policy & Governance','300','2nd',2),
  c('CYB306','System Security and Vulnerability Analysis','300','2nd',3),
  c('CYB308','Network Security & Firewalls','300','2nd',3),
  c('CYB310','Cloud Computing Security','300','2nd',2),
  c('CYB312','Research Methodology and Technical Report Writing','300','2nd',2),
  c('FCYB302','Ethical Hacking & Penetration Testing Lab','300','2nd',2),
  c('SEN306','Web Application Security','300','2nd',2),

  c('CYB401','Systems Security','400','1st',3),
  c('CYB403','Cyber Threat Intelligence','400','1st',2),
  c('CYB405','Malware Analysis and Reverse Engineering','400','1st',3),
  c('CYB407','Cloud Security and Privacy','400','1st',2),
  c('CYB409','Secure Software Development','400','1st',2),
  c('CYB411','Database and Web Security','400','1st',2),
  c('CYB413','Wireless and Mobile Security','400','1st',2),
  c('CYB497','Seminar in Cybersecurity','400','1st',2),
  c('SIW400','Students Industrial Work Experience Scheme (SIWES)','400','2nd',6),
  c('SIW402','Industrial Training Technical Report & Defense','400','2nd',2),

  c('CYB501','Incident Response and Disaster Recovery','500','1st',3),
  c('CYB503','Security Operations Center (SOC) & SIEM','500','1st',2),
  c('CYB505','Artificial Intelligence & Machine Learning in Cybersecurity','500','1st',3),
  c('CYB507','Critical Infrastructure & IoT Security','500','1st',2),
  c('CYB509','Information Security Auditing & Compliance','500','1st',2),
  c('CYB511','Blockchain & Decentralized Security (Elective)','500','1st',2),
  c('CYB599A','Final Year Research Project I','500','1st',3),
  c('CYB502','Advanced Ethical Hacking & Red Teaming','500','2nd',3),
  c('CYB504','Cyber Warfare, Geopolitics & Defense','500','2nd',2),
  c('CYB506','Digital Forensics Capstone Lab','500','2nd',2),
  c('CYB508','Professional Ethics & Tech Entrepreneurship','500','2nd',2),
  c('CYB510','Special Topics in Emerging Cyber Threats (Elective)','500','2nd',2),
  c('CYB599B','Final Year Research Project II','500','2nd',3)
];

const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
let currentFilter = 'ALL';
let activeDay = DAYS[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1];
let timerInterval = null;
let openCode = null;

const defaultState = {
  apiKey: '',
  email: '',
  activeWeek: 1,
  streak: 0,
  lastCheckIn: '',
  progress: {},   // code -> { attDates:[], minutes, test, exam, examLast, doneWeeks:[] }
  quiz: {},       // code -> { mcq:[], theory:[], examAnswers:{} }
  topics: {},     // code -> [topic names]
  lessons: {},    // code -> [{ title, url, pct }]
  books: {},      // code -> [{ title }]
  notes: [],
  chat: {},       // code -> [{ role:'user'|'ai', text, topic }]
  cls: { code: '', topic: '' },
  timetable: [],
  timer: { running: false, startTime: null, elapsedBefore: 0, code: COURSES[0].code, topic: '' },
  coach: { history: [], lastAlertAt: 0 },
  lastBackup: 0
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function loadState() {
  try {
    const raw = localStorage.getItem('pulsegpa_v2');
    const s = raw ? Object.assign(clone(defaultState), JSON.parse(raw)) : clone(defaultState);
    return s;
  } catch { return clone(defaultState); }
}
let state = loadState();

/* Cloud sync state: the Claude `db` capability keeps one private document per viewer,
   data/users/<id>/state. The API key is never sent there. */
let dbDoc = null, dbLive = false, dbDirty = false, dbWriting = false, dbTimer = null;

function saveState() {
  state.savedAt = Date.now();
  let json;
  try { json = JSON.stringify(state); localStorage.setItem('pulsegpa_v2', json); }
  catch { flash('Browser storage is full. Export a backup in Settings.'); }
  // Second copy in IndexedDB; it survives some cases where localStorage is wiped.
  if (json) idbPut('state', state).catch(() => {});
  scheduleDbSave();
}

function scheduleDbSave() {
  if (!dbDoc || !dbLive) return;
  dbDirty = true;
  clearTimeout(dbTimer);
  dbTimer = setTimeout(flushDb, 900);
}
const DB_FATAL = ['invalid_argument', 'not_granted', 'revoked', 'capability_disabled', 'capability_removed', 'transform_error', 'quota_exceeded'];
async function flushDb() {
  if (!dbDoc || !dbLive || dbWriting || !dbDirty) return;
  const copy = Object.assign({}, state); delete copy.apiKey;
  const body = { savedAt: state.savedAt || 0, state: copy };
  if (new Blob([JSON.stringify(body)]).size > 250000) {
    dbDirty = false;
    return flash('Your data is too large for cloud sync. It is still saved on this device. Export a backup in Settings.');
  }
  dbDirty = false; dbWriting = true;
  let ok = true;
  try { await dbDoc.set(body); }
  catch (e) {
    ok = false;
    if (e && DB_FATAL.includes(e.code)) { dbLive = false; }
    else { dbDirty = true; clearTimeout(dbTimer); dbTimer = setTimeout(flushDb, 5000); }
  } finally { dbWriting = false; }
  if (ok && dbDirty) scheduleDbSave();
}
function hasLocalData() {
  return Object.keys(state.progress).length + Object.keys(state.quiz).length + Object.keys(state.topics).length +
    Object.keys(state.books).length + state.notes.length + state.timetable.length > 0;
}
async function initCloudSync() {
  const [db, user] = await Promise.all([getCap('db'), getCap('user')]);
  if (!db) return;
  let uid = null;
  try { uid = user ? await user.id() : null; } catch {}
  if (!uid) return;
  try { dbDoc = db.doc('data/users/' + uid + '/state'); } catch { dbDoc = null; return; }
  let snap;
  try { snap = await dbDoc.get(); } catch { dbDoc = null; return; }
  dbLive = true;
  const remote = snap.exists ? snap.data() : null;
  if (remote && remote.state && (remote.savedAt || 0) > (state.savedAt || 0)) {
    // The cloud copy is newer (saved from another device): adopt it and keep this device's API key.
    state = Object.assign(clone(defaultState), remote.state, { apiKey: state.apiKey, savedAt: remote.savedAt });
    try { localStorage.setItem('pulsegpa_v2', JSON.stringify(state)); } catch {}
    location.reload();
    return;
  }
  if (hasLocalData() && (!remote || (state.savedAt || 0) > (remote.savedAt || 0))) {
    if (!state.savedAt) state.savedAt = Date.now();
    scheduleDbSave();
  }
}
function idbDel(key) {
  return idbOpen().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').delete(key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => reject(tx.error);
  }));
}

/* ---------- IndexedDB mirror ---------- */
function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('pulsegpa', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbPut(key, val) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(val, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => reject(tx.error);
  });
}
async function idbGet(key) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const req = db.transaction('kv').objectStore('kv').get(key);
    req.onsuccess = () => { db.close(); resolve(req.result); };
    req.onerror = () => reject(req.error);
  });
}

/* ---------- encrypted backup (AES-256-GCM, key from passphrase via PBKDF2) ---------- */
const KDF_ITER = 250000;
function b64enc(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
function b64dec(str) { const s = atob(str); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
async function deriveKey(pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encryptBackup(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt, KDF_ITER);
  const copy = Object.assign({}, state); delete copy.apiKey;
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(copy)));
  return JSON.stringify({ format: 'pulsegpa-encrypted', v: 1, kdf: 'PBKDF2-SHA256', iter: KDF_ITER, salt: b64enc(salt), iv: b64enc(iv), data: b64enc(new Uint8Array(ct)) }, null, 2);
}
async function decryptBackup(text, pass) {
  const o = JSON.parse(text);
  if (o.format !== 'pulsegpa-encrypted') throw new Error('not an encrypted PulseGPA backup');
  const key = await deriveKey(pass, b64dec(o.salt), o.iter);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64dec(o.iv) }, key, b64dec(o.data));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function exportEncryptedBackup() {
  const pass = document.getElementById('backupPass').value;
  if (pass.length < 8) return flash('Use a passphrase of at least 8 characters');
  if (!window.crypto || !crypto.subtle) return flash('Encryption is not available in this browser');
  try {
    const txt = await encryptBackup(pass);
    downloadText('pulsegpa-backup.encrypted.json', txt);
    state.lastBackup = Date.now(); saveState();
    document.getElementById('backupPass').value = '';
    flash('Encrypted backup saved. Keep your passphrase safe; it cannot be recovered.');
  } catch (e) { flash('Could not create the backup.'); }
}
async function restoreEncryptedBackup() {
  const pass = document.getElementById('backupPass').value;
  const file = document.getElementById('restoreFile').files[0];
  if (!file) return flash('Choose a backup file first');
  if (!pass) return flash('Enter the passphrase for this backup');
  try {
    const data = await decryptBackup(await file.text(), pass);
    if (!(await askConfirm('Replace everything on this device with this backup?'))) return;
    state = Object.assign(clone(defaultState), data);
    saveState();
    flash('Backup restored');
    setTimeout(() => location.reload(), 600);
  } catch (e) { flash('Wrong passphrase, or the file is damaged.'); }
}
function downloadText(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
}
function findCourse(code) { return COURSES.find(x => x.code === code); }

/* ---------- progress & grading ---------- */
function getCourseProg(code) {
  if (!state.progress[code]) {
    state.progress[code] = { attDates: [], minutes: 0, test: null, exam: null, examLast: null, doneWeeks: [] };
  }
  const p = state.progress[code];
  // migrate v2 records that stored a plain attendance count
  if (!p.attDates) {
    p.attDates = Array.from({ length: p.attendance || 0 }, (_, i) => 'legacy-' + i);
    delete p.attendance;
  }
  if (!p.doneWeeks) p.doneWeeks = [];
  return p;
}

/* Score parts. Attendance is capped at 20 (one count per day), test at 30, exam at 50. */
function scoreParts(p) {
  if (!p) return { att: 0, test: 0, exam: 0, total: 0, graded: false };
  const att = Math.min(20, (p.attDates ? p.attDates.length : 0) * 2 + (p.minutes || 0) / 15);
  const test = p.test != null ? (p.test / 100) * 30 : 0;
  const exam = p.exam != null ? (p.exam / 100) * 50 : 0;
  return { att, test, exam, total: Math.round(Math.min(100, att + test + exam)), graded: p.exam != null };
}
/* A course is graded only once its objective exam has been taken. */
function getCourseScore(p) {
  if (!p || p.exam == null) return null;
  return scoreParts(p).total;
}

function scoreToGP(score) {
  if (score >= 70) return { grade: 'A', gp: 5, cls: 'badge-green' };
  if (score >= 60) return { grade: 'B', gp: 4, cls: 'badge-green' };
  if (score >= 50) return { grade: 'C', gp: 3, cls: 'badge-amber' };
  if (score >= 45) return { grade: 'D', gp: 2, cls: 'badge-amber' };
  if (score >= 40) return { grade: 'E', gp: 1, cls: 'badge-amber' };
  return { grade: 'F', gp: 0, cls: 'badge-crimson' };
}

function calcCgpa() {
  let totalUnits = 0, totalWgp = 0, totalMins = 0;
  COURSES.forEach(c => {
    const p = state.progress[c.code];
    if (!p) return;
    totalMins += p.minutes || 0;
    const sc = getCourseScore(p);
    if (sc !== null) {
      totalUnits += c.units;
      totalWgp += scoreToGP(sc).gp * c.units;
    }
  });
  const cgpa = totalUnits > 0 ? totalWgp / totalUnits : 0;
  return { cgpa, totalUnits, totalWgp, totalHours: (totalMins / 60).toFixed(1) };
}

function getDegreeClass(cgpa, units) {
  if (!units) return 'No graded courses yet';
  if (cgpa >= 4.5) return 'First Class Honours';
  if (cgpa >= 3.5) return 'Second Class Upper (2:1)';
  if (cgpa >= 2.4) return 'Second Class Lower (2:2)';
  if (cgpa >= 1.5) return 'Third Class';
  return 'Pass / Academic Probation';
}

function isCarryover(code) {
  const s = getCourseScore(state.progress[code]);
  return s !== null && scoreToGP(s).gp === 0;
}

function getDefaultTopic(course, week) {
  const list = ['Course Overview & Core Principles','Fundamental Concepts & Terminology','Architecture, Models & Frameworks','Core Techniques & Methods','Practical Tools & Hands-On Lab','Applied Case Studies & Threats','Mid-Semester Review & Problem Sets','Security Controls & Countermeasures','Analysis, Testing & Evaluation','Optimization & Best Practices','Revision & Past Question Walkthrough','Exam Prep & Capstone Summary'];
  return `Week ${week}: ${list[(week - 1) % list.length]} (${course.code})`;
}
function topicFor(course, week) {
  const t = (state.topics[course.code] || [])[week - 1];
  return t ? `Week ${week}: ${t} (${course.code})` : getDefaultTopic(course, week);
}


/* ---------- toast ---------- */
function flash(msg) {
  let el = document.getElementById('appToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'appToast';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:calc(96px + env(safe-area-inset-bottom));transform:translate(-50%,12px);background:rgba(30,30,42,.96);border:1px solid rgba(255,255,255,.12);color:#f8fafc;padding:10px 16px;border-radius:14px;font-size:14px;opacity:0;transition:opacity .25s,transform .25s;pointer-events:none;z-index:90;max-width:90%;box-shadow:0 12px 30px rgba(0,0,0,.45)';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = '1';
  el.style.transform = 'translate(-50%,0)';
  clearTimeout(flash._t);
  flash._t = setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translate(-50%,12px)'; }, 2200);
}

/* ---------- AI helper ----------
   Primary: Claude, through the artifact's `sample` capability (no key needed).
   Fallback: Gemini with the user's own key, for when the page runs outside Claude. */
/* In-page confirmation. Browser confirm() is blocked inside a published artifact (it returns false). */
function askConfirm(message) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:500;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)';
    const card = document.createElement('div');
    card.style.cssText = 'max-width:340px;width:100%;background:#15151d;color:#f4f4f5;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:20px';
    const p = document.createElement('p');
    p.style.cssText = 'margin:0 0 16px;line-height:1.5';
    p.textContent = message;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
    const no = document.createElement('button');
    no.type = 'button'; no.textContent = 'Cancel';
    no.style.cssText = 'padding:9px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:transparent;color:inherit;cursor:pointer';
    const yes = document.createElement('button');
    yes.type = 'button'; yes.textContent = 'Confirm';
    yes.style.cssText = 'padding:9px 16px;border-radius:10px;border:0;background:#e11d48;color:#fff;font-weight:600;cursor:pointer';
    const done = v => { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') done(false); };
    no.onclick = () => done(false);
    yes.onclick = () => done(true);
    document.addEventListener('keydown', onKey);
    row.append(no, yes); card.append(p, row); wrap.append(card);
    wrap.addEventListener('click', e => { if (e.target === wrap) done(false); });
    document.body.append(wrap);
    yes.focus();
  });
}

function getCap(name) {
  try { return window.claude && window.claude.use ? window.claude.use(name) : Promise.resolve(null); }
  catch { return Promise.resolve(null); }
}
let sampleCap = null;
const sampleReady = getCap('sample').then(s => { sampleCap = s || null; return sampleCap; }, () => null);

async function callGemini(prompt, asJson) {
  const sample = sampleCap || await sampleReady;
  if (sample) {
    const r = asJson ? await sample.json(prompt) : await sample(prompt);
    if (asJson) return r;
    const text = (r.text || '').trim();
    if (!text) throw new Error('empty');
    return text;
  }
  if (!state.apiKey) throw new Error('nokey');
  const res = await fetch(AI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': state.apiKey },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
  });
  if (!res.ok) throw new Error('http ' + res.status);
  const data = await res.json();
  let text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!text.trim()) throw new Error('empty');
  if (!asJson) return text.trim();
  return JSON.parse(text.replace(/```json|```/g, '').trim());
}
function aiError(e) {
  const code = e && e.code;
  if (e && e.message === 'nokey') return 'AI is not available here. Open Settings to add a Gemini key, or use PulseGPA inside Claude.';
  if (code === 'not_granted') return 'Allow Claude to answer in this app to use AI features.';
  if (code === 'rate_limited') return 'Too many AI requests right now. Wait a moment and try again.';
  if (code === 'sampling_disabled') return 'Claude is not available for your account here.';
  if (code === 'invalid_json') return 'The AI reply was not in the expected format. Try again.';
  return 'AI request failed. Try again in a moment.';
}

/* ---------- tabs & dashboard ---------- */
function switchTab(id) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.getElementById('tab-' + id).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === id));
  if (id === 'dashboard') updateDashboard();
  if (id === 'courses') renderCourses();
  if (id === 'timetable') renderTimetable();
  if (id === 'notebook') renderNotebook();
  if (id === 'classroom') populateClassroom();
  updateNavBadges();
  moveNavIndicator();
}

function updateDashboard() {
  const { cgpa, totalUnits, totalHours } = calcCgpa();
  document.getElementById('dashCgpa').textContent = cgpa.toFixed(2);
  document.getElementById('dashUnits').textContent = totalUnits;
  document.getElementById('dashStreak').textContent = state.streak + 'd';
  document.getElementById('dashHours').textContent = totalHours + 'h';
  document.getElementById('dashClass').textContent = getDegreeClass(cgpa, totalUnits);
  document.getElementById('dashWeek').textContent = state.activeWeek;
  document.getElementById('dashNoteCount').textContent = state.notes.length;
  document.getElementById('dashCourseCount').textContent = COURSES.length;
  const pct = Math.min(100, Math.round((cgpa / 3.5) * 100));
  document.getElementById('dashTargetPct').textContent = pct + '%';
  document.getElementById('dashProgressFill').style.width = pct + '%';
  updateNowBanner();
}

function updateNowBanner() {
  const now = new Date();
  const dayName = DAYS[now.getDay() === 0 ? 6 : now.getDay() - 1];
  const hhmm = now.toTimeString().slice(0, 5);
  const todaySlots = state.timetable.filter(s => s.day === dayName).sort((a, b) => a.start.localeCompare(b.start));
  const current = todaySlots.find(s => hhmm >= s.start && hhmm <= s.end) || todaySlots.find(s => s.start > hhmm) || todaySlots[0];
  if (!current) {
    document.getElementById('nowBadge').textContent = 'FREE PERIOD';
    document.getElementById('nowTimeRange').textContent = dayName;
    document.getElementById('nowCourseTitle').textContent = 'No class scheduled today';
    document.getElementById('nowTopicText').textContent = 'Add slots in the Schedule tab or pick a course to study.';
    window._bannerSlot = null;
    return;
  }
  const course = findCourse(current.code) || COURSES[0];
  const isNow = hhmm >= current.start && hhmm <= current.end;
  document.getElementById('nowBadge').textContent = isNow ? 'NOW STUDYING' : 'UP NEXT';
  document.getElementById('nowTimeRange').textContent = `${current.day} • ${current.start}–${current.end}`;
  document.getElementById('nowCourseTitle').textContent = `${course.code} — ${course.title}`;
  const topic = current.topic || topicFor(course, state.activeWeek);
  document.getElementById('nowTopicText').textContent = topic;
  window._bannerSlot = { course, topic };
}

function startTimerFromBanner() {
  if (window._bannerSlot) {
    state.timer.code = window._bannerSlot.course.code;
    state.timer.topic = window._bannerSlot.topic;
    saveState();
    populateSelects();
  }
  switchTab('timer');
  if (!state.timer.running) toggleTimer();
}

function openAiFromBanner() {
  if (window._bannerSlot) {
    document.getElementById('aiCourseSelect').value = window._bannerSlot.course.code;
    document.getElementById('aiTopicInput').value = window._bannerSlot.topic;
  }
  switchTab('ai');
}

/* ---------- course list ---------- */
function setLevelFilter(lvl, el) {
  currentFilter = lvl;
  document.querySelectorAll('#levelFilters .chip').forEach(ch => ch.classList.remove('active'));
  el.classList.add('active');
  renderCourses();
}

function renderCourses() {
  const q = (document.getElementById('courseSearch').value || '').toLowerCase();
  const list = COURSES.filter(c => {
    if (!(c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q))) return false;
    if (currentFilter === 'ALL') return true;
    if (currentFilter === 'CO') return isCarryover(c.code);
    return c.level === currentFilter;
  });
  document.getElementById('courseList').innerHTML = list.length ? list.map(c => {
    const p = state.progress[c.code];
    const sc = getCourseScore(p);
    const g = sc !== null ? scoreToGP(sc) : null;
    const carry = sc !== null && g.gp === 0;
    const inProg = p && (p.attDates.length || p.minutes || p.test != null) ? scoreParts(p).total : null;
    return `<div class="glass course-card" onclick="openCourseModal('${c.code}')">
      <div class="course-top">
        <div>
          <span class="badge ${carry ? 'badge-crimson' : 'badge-amber'}">${c.code}${carry ? ' • CARRYOVER' : ''}</span>
          <div class="course-title">${esc(c.title)}</div>
          <div class="course-meta">${c.level}L • ${c.sem} Sem • ${c.units} Units</div>
        </div>
        <div class="score-box">
          <strong>${sc !== null ? sc + '%' : (inProg !== null ? inProg + '%' : '—')}</strong>
          <small>${g ? g.grade + ' (' + g.gp + '.0)' : (inProg !== null ? 'In progress' : 'Not started')}</small>
        </div>
      </div>
    </div>`;
  }).join('') : '<div class="glass muted">No courses match this filter.</div>';
}

/* ---------- course modal ---------- */
function openCourseModal(code) {
  openCode = code;
  renderCourseModal(code);
  document.getElementById('courseModal').style.display = 'flex';
}

function renderCourseModal(code) {
  const c = findCourse(code);
  const p = getCourseProg(code);
  const parts = scoreParts(p);
  const q = state.quiz[code] || { mcq: null, theory: null, examAnswers: {} };
  const today = new Date().toDateString();
  const checkedToday = p.attDates.includes(today);
  const lessons = state.lessons[code] || [];
  const avgLesson = lessons.length ? Math.round(lessons.reduce((a, l) => a + l.pct, 0) / lessons.length) : 0;
  const topics = state.topics[code] || [];
  const books = state.books[code] || [];

  document.getElementById('cmCode').textContent = c.code;
  document.getElementById('cmTitle').textContent = c.title;
  document.getElementById('cmMeta').textContent = `${c.level}L • ${c.sem} Semester • ${c.units} Units • ${parts.graded ? 'Final ' + parts.total + '%' : 'Not graded yet'}`;

  /* 1. Attendance & study */
  const attHtml = `<div class="glass" style="margin-bottom:12px;">
    <div class="row-between">
      <div>
        <strong>Attendance & Study (20%)</strong>
        <div class="muted small">Days attended: ${p.attDates.length} • Study time: ${p.minutes} min</div>
      </div>
      <button class="btn btn-primary btn-sm" ${checkedToday ? 'disabled' : ''} onclick="checkInAttendance('${code}')">${checkedToday ? 'Present today ✓' : '+ Check In'}</button>
    </div>
  </div>`;

  /* 2. Topics */
  const topicsHtml = `<div class="glass" style="margin-bottom:12px;">
    <div class="row-between"><strong>Topics</strong><small class="muted">${topics.length} listed</small></div>
    ${topics.map((t, i) => `<div class="row-between" style="margin-top:6px;"><span class="small">${i + 1}. ${esc(t)}</span><button class="icon-btn" style="width:26px;height:26px;" onclick="delTopic('${code}',${i})">&times;</button></div>`).join('') || '<p class="muted small">No topics yet. Generate them with AI or add your own.</p>'}
    <div class="btn-row" style="margin-top:10px;">
      <input id="newTopic_${code}" type="text" placeholder="Add a topic" style="flex:1;" />
      <button class="btn btn-ghost btn-sm" onclick="addTopic('${code}')">Add</button>
    </div>
    <button class="btn btn-primary btn-sm full" style="margin-top:8px;" onclick="genTopics('${code}')">✨ Generate topics with AI</button>
  </div>`;

  /* 3. Lessons */
  const lessonsHtml = `<div class="glass" style="margin-bottom:12px;">
    <div class="row-between"><strong>Video Lessons</strong><small class="muted">${avgLesson}% watched</small></div>
    ${lessons.map((l, i) => `<div style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08);">
      <div class="row-between"><span class="small"><strong>${esc(l.title)}</strong></span><span class="small muted">${l.pct}%</span></div>
      <input type="text" placeholder="Paste video link" value="${esc(l.url)}" onchange="setLesson('${code}',${i},'url',this.value)" />
      <input type="range" min="0" max="100" value="${l.pct}" style="width:100%;" onchange="setLesson('${code}',${i},'pct',this.value)" />
      <div class="row-between">
        ${l.url ? `<a class="btn btn-ghost btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener">Open video</a>` : '<small class="muted">No link yet</small>'}
        <button class="icon-btn" style="width:26px;height:26px;" onclick="delLesson('${code}',${i})">&times;</button>
      </div></div>`).join('') || '<p class="muted small">No lessons yet.</p>'}
    <div class="btn-row" style="margin-top:10px;">
      <input id="newLesson_${code}" type="text" placeholder="Lesson title" style="flex:1;" />
      <button class="btn btn-ghost btn-sm" onclick="addLesson('${code}')">Add</button>
    </div>
  </div>`;

  /* 4. Theory tests (subjective, AI-marked) */
  const theoryItems = q.theory || [];
  const theoryHtml = `<div class="glass" style="margin-bottom:12px;">
    <div class="row-between"><strong>Theory Tests (30%)</strong><small class="muted">${p.test != null ? 'Average ' + Math.round(p.test) + '%' : 'Not taken'}</small></div>
    ${theoryItems.length ? theoryItems.map((t, i) => `<div style="margin-top:10px;">
      <div class="small"><strong>${i + 1}. ${esc(t.q)}</strong></div>
      <textarea id="theory_${code}_${i}" rows="4" placeholder="Write your answer" style="width:100%;margin-top:6px;" onchange="setDraft('${code}',${i},this.value)">${esc(t.answer || '')}</textarea>
      <div class="row-between">
        <button class="btn btn-primary btn-sm" onclick="markTheory('${code}',${i})">Submit for AI marking</button>
        ${t.score != null ? `<span class="badge ${t.score >= 50 ? 'badge-green' : 'badge-crimson'}">${t.score}/100</span>` : ''}
      </div>
      ${t.fb ? `<p class="muted small" style="margin-top:6px;">${esc(t.fb)}</p>` : ''}
    </div>`).join('') : '<p class="muted small">No theory questions yet.</p>'}
    <button class="btn btn-ghost btn-sm full" style="margin-top:10px;" onclick="genQuiz('${code}','theory')">✨ ${theoryItems.length ? 'New' : 'Generate'} theory questions</button>
  </div>`;

  /* 5. Objective exam (MCQ only) */
  const mcq = q.mcq || [];
  const ea = q.examAnswers || {};
  const examHtml = `<div class="glass" style="margin-bottom:12px;">
    <div class="row-between"><strong>Objective Exam (50%)</strong><small class="muted">${p.exam != null ? 'Last score ' + p.exam + '%' : 'Not taken'}</small></div>
    ${mcq.length ? mcq.map((item, i) => `<div style="margin-top:10px;">
      <div class="small"><strong>${i + 1}. ${esc(item.q)}</strong></div>
      ${item.options.map((o, j) => {
        const L = 'ABCD'[j];
        const on = ea[i] === L;
        return `<button class="btn btn-ghost btn-sm full" style="text-align:left;margin-top:6px;${on ? 'background:rgba(225,29,72,.35);border-color:#e11d48;' : ''}" onclick="selectOpt('${code}',${i},'${L}')">${L}. ${esc(o)}</button>`;
      }).join('')}
    </div>`).join('') + `<button class="btn btn-primary full" style="margin-top:12px;" onclick="submitExam('${code}')">Submit exam</button>` : '<p class="muted small">No objective questions yet.</p>'}
    <button class="btn btn-ghost btn-sm full" style="margin-top:10px;" onclick="genQuiz('${code}','mcq')">✨ ${mcq.length ? 'New' : 'Generate'} objective questions</button>
    ${p.examLast ? `<details style="margin-top:10px;"><summary class="small">Last exam: ${p.examLast.pct}% — review</summary>${p.examLast.detail.map(d => `<div class="small" style="margin-top:6px;">${esc(d.q)}<br><span class="${d.ok ? 'g' : 'r'}">You: ${d.your || '—'} • Answer: ${d.ans}</span></div>`).join('')}</details>` : ''}
  </div>`;

  /* 6. Books */
  const booksHtml = `<div class="glass" style="margin-bottom:12px;">
    <strong>Textbooks & References</strong>
    ${books.map((b, i) => `<div class="row-between" style="margin-top:6px;"><span class="small">${esc(b.title)}</span><button class="icon-btn" style="width:26px;height:26px;" onclick="delBook('${code}',${i})">&times;</button></div>`).join('') || '<p class="muted small">No books added yet.</p>'}
    <div class="btn-row" style="margin-top:10px;">
      <input id="newBook_${code}" type="text" placeholder="Book title and author" style="flex:1;" />
      <button class="btn btn-ghost btn-sm" onclick="addBook('${code}')">Add</button>
    </div>
  </div>`;

  /* 7. Weekly scheme */
  let weeksHtml = '';
  for (let w = 1; w <= 12; w++) {
    const done = p.doneWeeks.includes(w);
    const topic = topicFor(c, w);
    weeksHtml += `<div class="scheme-item">
      <label style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;">
        <input type="checkbox" ${done ? 'checked' : ''} onchange="toggleWeekDone('${code}', ${w})" style="width:auto;margin:0;" />
        <span class="small" style="${done ? 'text-decoration:line-through;opacity:0.6;' : ''}">${esc(topic)}</span>
      </label>
      <button class="btn btn-ghost btn-sm" onclick="sendTopicToAi('${code}', ${JSON.stringify(topic).replace(/"/g, '&quot;')})">AI</button>
    </div>`;
  }

  document.getElementById('courseModalBody').innerHTML = `
    <div class="kv-row small muted" style="margin-bottom:10px;">Attendance ${parts.att.toFixed(0)}/20 • Theory ${parts.test.toFixed(0)}/30 • Exam ${parts.exam.toFixed(0)}/50</div>
    ${attHtml}${topicsHtml}${lessonsHtml}${theoryHtml}${examHtml}${booksHtml}
    <h4 style="margin:16px 0 8px;">12-Week Scheme of Work</h4>
    ${weeksHtml}`;
}


/* Online first: the phone copy opens the live site when it can reach it, so the AI works.
   Saved data moves across once, inside the link, and only into a live site that has no data yet. */
(function onlineFirst() {
  const LIVE = 'https://pulsegpa.vercel.app';
  const LIVE_HOSTS = ['pulsegpa.vercel.app', 'pulsegpa-umohvictor799-2492.vercel.app'];
  const host = location.hostname;
  const hasData = raw => {
    try {
      const o = JSON.parse(raw) || {};
      return ['progress', 'quiz', 'topics', 'books'].some(k => Object.keys(o[k] || {}).length) ||
        ['notes', 'timetable'].some(k => Array.isArray(o[k]) && o[k].length);
    } catch (e) { return false; }
  };
  try {
    if (LIVE_HOSTS.includes(host)) {
      if (location.hash.indexOf('#import=') === 0) {
        const raw = location.hash.slice(8);
        history.replaceState(null, '', location.pathname + location.search);
        const existing = localStorage.getItem('pulsegpa_v2');
        if (!existing || !hasData(existing)) {
          const json = decodeURIComponent(escape(atob(raw)));
          if (hasData(json)) localStorage.setItem('pulsegpa_v2', json);
        }
      }
      return;
    }
    if (host === 'localhost' || host === '127.0.0.1') return;
    if (!navigator.onLine) return;
    const cur = localStorage.getItem('pulsegpa_v2');
    const carry = cur && hasData(cur) ? cur : '';
    const dest = LIVE + '/' + (carry ? '#import=' + btoa(unescape(encodeURIComponent(carry))) : '');
    if (carry && dest.length > 1500000) return;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 4000);
    fetch(LIVE + '/', { mode: 'no-cors', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(() => { clearTimeout(timer); location.replace(dest); })
      .catch(() => { clearTimeout(timer); });
  } catch (e) { /* stay on the phone copy */ }
})();
/* ============================================================
   PulseGPA — app logic
   Grades: attendance (20) + theory tests (30) + objective exam (50)
   ============================================================ */

const AI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
/* Inline icons, used in place of emoji */
const ICON = {
  spark: '<polyline points="12 3 13.9 8.8 19.7 10.7 13.9 12.6 12 18.4 10.1 12.6 4.3 10.7 10.1 8.8 12 3"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'
};
function svgIcon(inner) {
  return `<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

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
  quiz: {},       // code -> { sessionDue, testScores:[], examDone, active: open test or null }
  topics: {},     // code -> [topic names]
  lessons: {},    // code -> [{ title, url, pct }]
  books: {},      // code -> [{ title }]
  notes: [],
  chat: {},       // code -> [{ role:'user'|'ai', text, topic }]
  cls: { code: '', topic: '' },
  timetable: [],
  timer: { running: false, startTime: null, elapsedBefore: 0, code: COURSES[0].code, topic: '' },
  coach: { history: [], lastAlertAt: 0 },
  lastBackup: 0,
  owner: '',      // email of the account this device last signed in with
  reg: { done: false, level: '', carryovers: [], courses: [] },
  reviews: [],        // [{ code, topic, stage, due }] topics to review again (spacing)
  priorChecks: {},    // code|topic -> { questions, answers, feedback, at }
  examples: {},       // code|topic -> { items, at } worked examples
  weekGoal: 300,      // study minutes per 7 days
  outcomes: {}        // code -> { titles, items, at } learning outcomes per lecture topic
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

/* Cloud sync: a signed-in user keeps one saved copy of their data on the PulseGPA server
   (api/account.js). The API key is never sent. Signing out keeps the data on this device. */
let cloudUser = null, dbLive = false, dbDirty = false, dbWriting = false, dbTimer = null;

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
  if (!cloudUser || !dbLive) return;
  dbDirty = true;
  clearTimeout(dbTimer);
  dbTimer = setTimeout(flushDb, 900);
}
async function flushDb() {
  if (!cloudUser || !dbLive || dbWriting || !dbDirty) return;
  const copy = Object.assign({}, state); delete copy.apiKey;
  const body = { savedAt: state.savedAt || 0, state: copy };
  if (new Blob([JSON.stringify(body)]).size > 2000000) {
    dbDirty = false;
    return flash('Your data is too large for cloud sync. It is still saved on this device. Export a backup in Settings.');
  }
  dbDirty = false; dbWriting = true;
  let ok = true;
  try {
    const r = await fetch('/api/account?action=state', {
      method: 'PUT', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    // A session that has ended only pauses cloud saving. The user signs out themselves.
    if (r.status === 401) { dbLive = false; dbDirty = true; }
    else if (!r.ok) throw new Error('save');
  } catch {
    ok = false;
    if (cloudUser) { dbDirty = true; clearTimeout(dbTimer); dbTimer = setTimeout(flushDb, 5000); }
  } finally { dbWriting = false; }
  if (ok && dbDirty) scheduleDbSave();
}
function hasLocalData() {
  return Object.keys(state.progress).length + Object.keys(state.quiz).length + Object.keys(state.topics).length +
    Object.keys(state.books).length + state.notes.length + state.timetable.length > 0;
}
async function apiCall(action, method, payload) {
  const opts = { method: method || 'GET', credentials: 'same-origin', headers: {} };
  if (payload) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(payload); }
  const attempt = async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const r = await fetch('/api/account?action=' + action, Object.assign({}, opts, { signal: ctrl.signal }));
      const data = await r.json().catch(() => ({}));
      if (!r.ok && !data.error) data.error = r.status >= 500 ? 'server' : 'server';
      return { ok: r.ok, status: r.status, data };
    } catch (e) {
      return { ok: false, status: 0, data: { error: e && e.name === 'AbortError' ? 'timeout' : 'network' } };
    } finally { clearTimeout(timer); }
  };
  let res = await attempt();
  // Reads are safe to repeat; a sign-up is not, so it is only retried for reads.
  if (res.status === 0 && (opts.method === 'GET' || action === 'login')) { await new Promise(r => setTimeout(r, 1500)); res = await attempt(); }
  if (res.status === 0 && (opts.method === 'GET' || action === 'login')) { await new Promise(r => setTimeout(r, 3000)); res = await attempt(); }
  return res;
}
/* The account last signed in on this phone, so a reload still shows it. */
function saveAccount(u) { try { localStorage.setItem('pulsegpa_account', JSON.stringify({ email: u.email, name: u.name || '', regNo: u.regNo || '' })); } catch {} }
function loadAccount() { try { return JSON.parse(localStorage.getItem('pulsegpa_account') || 'null'); } catch { return null; } }
/* Attach this device to the signed-in account: take the newer copy, or upload this device's data. */
async function startCloud(user) {
  if (state.owner && state.owner !== user.email) {
    // Another account used this device: keep its data as a backup on this phone, so nothing is lost or mixed.
    try { localStorage.setItem('pulsegpa_prev_' + state.owner, JSON.stringify(state)); } catch {}
    state = clone(defaultState);
    try { localStorage.removeItem('pulsegpa_v2'); } catch {}
  }
  cloudUser = user;
  saveAccount(user);
  const remote = await apiCall('state');
  if (!remote.ok) { dbLive = false; renderAccount(); return; }
  dbLive = true;
  const rs = remote.data;
  if (rs.state && (rs.savedAt || 0) > (state.savedAt || 0)) {
    state = Object.assign(clone(defaultState), rs.state, { savedAt: rs.savedAt, owner: user.email });
    try { localStorage.setItem('pulsegpa_v2', JSON.stringify(state)); } catch {}
    location.reload();
    return;
  }
  if (!state.owner) state.owner = user.email;
  if (hasLocalData() && (!rs.state || (state.savedAt || 0) > (rs.savedAt || 0))) {
    if (!state.savedAt) state.savedAt = Date.now();
    scheduleDbSave();
  }
  migrateRegistration();
  if (savedPushSub()) saveSubToServer(savedPushSub());
  renderAccount();
  if (!pinUnlocked()) openGate('signin');
  else if (!state.reg.done) openGate('level');
  else if (!(state.timetable || []).length) { closeGate(); refreshAll(); openGate('schedule'); }
  else { closeGate(); refreshAll(); }
}
async function initCloudSync() {
  migrateRegistration();
  const me = await apiCall('me');
  if (me.ok && me.data.user) return startCloud(me.data.user);
  // Session ended or server not reachable: keep the account shown and the data on this phone. No sign-in prompt.
  if (!cloudUser) cloudUser = loadAccount();
  dbLive = false;
  renderAccount();
  // Every launch starts at the PIN. Then registration, if the student has not registered yet.
  if (!pinUnlocked()) openGate('signin');
  else if (!(state.reg && state.reg.done)) openGate('level');
  // A brand-new device with no account: show registration first (not sign-in).
}

const ACCOUNT_ERRORS = {
  closed: 'This PulseGPA is private to its owner. New accounts cannot be created.',
  credentials: 'That registration number or password is not right.',
  network: 'Could not reach PulseGPA. Check your mobile data or Wi-Fi, then tap again.',
  timeout: 'The server is taking too long. Tap the button to try again.',
  server: 'The server had a problem. Try again in a moment.',
  exists: 'An account with this Gmail address already exists. Sign in instead.',
  gmail: 'Use your Gmail address, the one ending in @gmail.com.',
  name: 'Enter your full name.',
  password: 'Use a password of at least 8 characters.',
  google: 'Google sign-in could not be confirmed. Try again.',
  google_off: 'Google sign-in is not set up yet. Use your registration number and password.',
  locked: 'Too many wrong attempts. Wait 15 minutes, then try again.'
};

/* ---------- sign-in and course registration (full-screen steps) ---------- */
const LEVELS = ['100', '200', '300', '400', '500'];
const gate = { step: '', mode: 'in', fields: {}, level: '', sem: '', carry: [], courses: [] };
function myCourses() {
  if (!state.reg || !state.reg.done) return COURSES;
  const set = new Set(state.reg.courses || []);
  return COURSES.filter(c => set.has(c.code));
}
function migrateRegistration() {
  if (!state.reg) state.reg = { done: false, level: '', carryovers: [], courses: [] };
  // Devices that already have progress keep the courses they were using.
  const have = Object.keys(state.progress || {}).filter(code => findCourse(code));
  if (!state.reg.done && have.length) {
    state.reg = { done: true, level: '', carryovers: [], courses: have };
    saveState();
  }
}
function refreshAll() {
  populateSelects(); updateDashboard(); renderCourses(); renderNotebook(); renderTimetable();
  if (document.getElementById('tab-classroom').classList.contains('active')) renderClassroom();
  updateNavBadges(); renderAccount();
}
function closeGate() { const el = document.getElementById('authGate'); if (el) el.remove(); }
function openGate(step) {
  gate.step = step; gate.editing = false;
  if (step === 'signin') { gate.pin = ''; gate.msg = ''; }
  if (step === 'level') { gate.level = ''; gate.carry = []; gate.courses = []; gate.sem = (state.reg && state.reg.semester) || ''; }
  let el = document.getElementById('authGate');
  if (!el) { el = document.createElement('div'); el.id = 'authGate'; el.className = 'auth-gate'; document.body.appendChild(el); }
  gateRender();
}
function gateRender() {
  const el = document.getElementById('authGate');
  if (!el) return;
  const map = { signin: gateSigninHtml, regedit: gateRegEditHtml, level: gateLevelHtml, carry: gateCarryHtml, carrypick: gateCarryPickHtml, courses: gateCoursesHtml, schedule: gateScheduleHtml };
  if (gate.step === 'signin') {
    el.classList.add('pin-mode');
    el.innerHTML = `<div class="pin-screen" role="dialog" aria-modal="true" aria-labelledby="gateTitle">${gateSigninHtml()}</div>`;
    return;
  }
  el.classList.remove('pin-mode');
  el.innerHTML = `<div class="auth-card" role="dialog" aria-modal="true" aria-labelledby="gateTitle">${(map[gate.step] || gateLevelHtml)()}</div>`;
  const first = el.querySelector('input, button');
  if (first && gate.step !== 'level' && gate.step !== 'regedit') first.focus();
}
function gateField(id, label, type, ac, ph, keep) {
  const val = keep ? esc(gate.fields[id] || (id === 'gName' ? 'Victor Sunday Umoh' : '')) : '';
  return `<label class="field-label" for="${id}">${label}</label><input id="${id}" type="${type}" autocomplete="${ac}" placeholder="${esc(ph || '')}" value="${val}" oninput="gateKeep(this)" />`;
}
function gateKeep(el) { if (el.type !== 'password') gate.fields[el.id] = el.value; }
function gateMsg(text) { const m = document.getElementById('gMsg'); if (m) m.textContent = text; }
const APP_PIN = '1973';
function pinUnlocked() { try { return sessionStorage.getItem('pulsegpa_unlocked') === '1'; } catch { return false; } }
function gateSigninHtml() {
  const n = (gate.pin || '').length;
  const dots = [0, 1, 2, 3].map(i => `<span class="pin-dot${i < n ? ' on' : ''}"></span>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map(k => {
    if (k === '') return '<span></span>';
    const fn = k === '⌫' ? 'pinBack()' : `pinPress('${k}')`;
    return `<button class="pin-key" type="button" onclick="${fn}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`;
  }).join('');
  return `<div class="pin-head">
      <p class="gate-brand">Pulse<span>GPA</span></p>
      <h2 id="gateTitle">Enter your PIN</h2>
      <p class="muted small" id="gMsg" role="status">${esc(gate.msg || 'Enter your 4-digit PIN to open PulseGPA.')}</p>
      <div class="pin-dots" aria-label="${n} of 4 digits entered">${dots}</div>
    </div>
    <div class="pin-pad">${keys}</div>`;
}
function pinPress(d) {
  gate.pin = gate.pin || '';
  if (gate.pin.length >= 4) return;
  gate.pin += d;
  gate.msg = '';
  if (gate.pin.length < 4) return gateRender();
  if (gate.pin === APP_PIN) {
    gate.pin = ''; gate.msg = '';
    try { sessionStorage.setItem('pulsegpa_unlocked', '1'); } catch {}
    if (state.reg && state.reg.done) { closeGate(); refreshAll(); }
    else openGate('level');
    return;
  }
  gate.pin = '';
  gate.msg = 'Wrong PIN. Try again.';
  gateRender();
}
function pinBack() { gate.pin = (gate.pin || '').slice(0, -1); gate.msg = ''; gateRender(); }
async function gateSubmit() {
  const password = gateValue('gPass');
  const regNo = gateValue('gReg').trim();
  if (!regNo || !password) return gateMsg('Enter your registration number and password.');
  gateMsg('Signing in…');
  const res = await apiCall('login', 'POST', { regNo, password });
  if (!res.ok) return gateMsg(ACCOUNT_ERRORS[res.data.error] || 'Could not reach the server. Check your connection and try again.');
  await showRegPopup('Signed in', res.data.user.name || 'Welcome', res.data.user.regNo || '');
  await startCloud(res.data.user);
}
/* A confident pop-up with one button. Resolves when the button is pressed. */
function showPopup(title, bodyHtml, okLabel, altLabel) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop reg-pop-backdrop';
    wrap.style.cssText = 'display:flex;z-index:990;';
    wrap.innerHTML = `<div class="modal-sheet small-sheet reg-pop" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><div class="pop-body">${bodyHtml}</div>
      <div class="pop-actions"><button class="btn btn-ghost" type="button" id="popAlt" ${altLabel ? '' : 'hidden'}>${esc(altLabel || '')}</button><button class="btn btn-primary" type="button" id="popOk">${esc(okLabel || 'OK')}</button></div></div>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#popOk').onclick = () => { wrap.remove(); resolve('ok'); };
    wrap.querySelector('#popAlt').onclick = () => { wrap.remove(); resolve('alt'); };
  });
}
const COPY_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
/* Pop-up after sign-up or sign-in: the registration number, with a copy icon. Resolves when continued. */
function showRegPopup(title, name, regNo) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop reg-pop-backdrop';
    wrap.style.cssText = 'display:flex;z-index:990;';
    wrap.innerHTML = `<div class="modal-sheet small-sheet reg-pop" role="dialog" aria-modal="true" aria-labelledby="regPopTitle">
      <h3 id="regPopTitle">${esc(title)}</h3>
      <p class="muted small">${esc(name)}, keep this registration number. You sign in with it and your password.</p>
      <div class="reg-card reg-card-copy"><small>Your registration number</small>
        <div class="reg-copy-row"><strong>${esc(regNo || 'Not available yet')}</strong>
        <button type="button" class="icon-btn reg-copy" aria-label="Copy registration number" title="Copy">${COPY_ICON}</button></div></div>
      <button class="btn btn-primary full" type="button" id="regPopOk">Continue</button></div>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#regPopOk').onclick = () => { wrap.remove(); resolve(); };
    wrap.querySelector('.reg-copy').onclick = async () => {
      if (!regNo) return flash('No number to copy yet.');
      try { await navigator.clipboard.writeText(regNo); flash('Registration number copied'); }
      catch (e) { flash('Could not copy. Press and hold the number to copy it.'); }
    };
  });
}
function gateValue(id) { const f = document.getElementById(id); return f ? f.value : ''; }
function gateLevelHtml() {
  const canClose = state.reg && state.reg.done;
  const semBtn = (v, label, note) => `<button type="button" class="level-btn ${gate.sem === v ? 'active' : ''}" onclick="gatePickSem('${v}')"><strong>${label}</strong><small>${note}</small></button>`;
  return `<p class="gate-step">Step 1 of 3</p>
    <h2 id="gateTitle">Your semester and level</h2>
    <p class="muted small">Choose the semester you are in now. Only that semester's courses will show.</p>
    <div class="level-grid">${semBtn('1st', 'First semester', 'Start of the session')}${semBtn('2nd', 'Second semester', 'Second half of the session')}</div>
    <p class="muted small" style="margin-top:14px;">Then choose your level.</p>
    <div class="level-grid">${LEVELS.map(l => `<button type="button" class="level-btn" onclick="gatePickLevel('${l}')"><strong>${l} Level</strong><small>Year ${Number(l) / 100}</small></button>`).join('')}</div>
    ${canClose ? '<button class="btn btn-ghost full" type="button" onclick="closeGate()">Keep my current courses</button>' : ''}`;
}
function gatePickSem(v) { gate.sem = v; gateRender(); }
function gatePickLevel(l) {
  if (!gate.sem) return flash('Choose your semester first.');
  const keep = !!gate.editing && l === ((state.reg || {}).level);
  gate.level = l;
  gate.carry = keep ? (gate.carry || []) : [];
  if (l === '100') { gate.carry = []; return gateGoCourses(); }
  gate.step = 'carry'; gateRender();
}
function gateCarryHtml() {
  const prev = String(Number(gate.level) - 100);
  return `<p class="gate-step">Step 2 of 3</p>
    <h2 id="gateTitle">Do you have carryovers?</h2>
    <p class="muted small">A carryover is a ${prev} Level course you did not pass and still need to take.</p>
    <div class="btn-row">
      <button class="btn btn-primary" type="button" onclick="gateCarryAnswer(true)">Yes</button>
      <button class="btn btn-ghost" type="button" onclick="gateCarryAnswer(false)">No</button>
    </div>
    <button class="btn btn-ghost full" type="button" onclick="openGate('level')">Back</button>`;
}
function gateCarryAnswer(yes) {
  if (!yes) { gate.carry = []; return gateGoCourses(); }
  gate.step = 'carrypick'; gateRender();
}
function gateCarryPickHtml() {
  const prev = String(Number(gate.level) - 100);
  const list = COURSES.filter(c => c.level === prev);
  return `<p class="gate-step">Step 2 of 3</p>
    <h2 id="gateTitle">Select your carryovers</h2>
    <p class="muted small">Tick each ${prev} Level course you still have to take.</p>
    <div class="pick-list">${list.map(c => `<label class="pick"><input type="checkbox" value="${c.code}" ${gate.carry.includes(c.code) ? 'checked' : ''} onchange="gateTick(this,'carry')" /><span><b>${c.code}</b> ${esc(c.title)}<small>${c.units} units · ${c.sem} semester</small></span></label>`).join('')}</div>
    <div class="btn-row">
      <button class="btn btn-ghost" type="button" onclick="gateCarryAnswer(true)">Back</button>
      <button class="btn btn-primary" type="button" onclick="gateCarryDone()">Continue</button>
    </div>`;
}
function gateTick(el, list) {
  const set = new Set(gate[list]);
  if (el.checked) set.add(el.value); else set.delete(el.value);
  gate[list] = Array.from(set);
}
function gateCarryDone() { gateGoCourses(); }
function gateGoCourses() {
  const lvl = COURSES.filter(c => c.level === gate.level && c.sem === gate.sem).map(c => c.code);
  gate.courses = Array.from(new Set([...lvl, ...gate.carry]));
  gate.step = 'courses'; gateRender();
}
function gateCoursesHtml() {
  const lvl = COURSES.filter(c => c.level === gate.level && c.sem === gate.sem);
  const carry = COURSES.filter(c => gate.carry.includes(c.code) && c.level !== gate.level);
  const row = c => `<label class="pick"><input type="checkbox" value="${c.code}" ${gate.courses.includes(c.code) ? 'checked' : ''} onchange="gateTick(this,'courses')" /><span><b>${c.code}</b> ${esc(c.title)}<small>${c.units} units</small></span></label>`;
  return `<p class="gate-step">Step 3 of 3</p>
    <h2 id="gateTitle">Your ${gate.level} Level courses</h2>
    <p class="muted small">Every course is ticked. Untick any you are not taking.</p>
    ${carry.length ? `<div class="pick-head">Carryovers from ${Number(gate.level) - 100} Level</div><div class="pick-list">${carry.map(row).join('')}</div>` : ''}
    <div class="pick-head">${gate.sem === '1st' ? 'First' : 'Second'} semester courses</div><div class="pick-list">${lvl.map(row).join('')}</div>
    <div class="btn-row">
      <button class="btn btn-ghost" type="button" onclick="openGate('level')">Back</button>
      <button class="btn btn-primary" type="button" onclick="gateSave()">Save my courses</button>
    </div>
    <small class="muted" id="gMsg" role="status"></small>`;
}
function gateSave() {
  const codes = COURSES.filter(c => gate.courses.includes(c.code)).map(c => c.code);
  if (!codes.length) return gateMsg('Select at least one course.');
  state.reg = {
    done: true,
    level: gate.level,
    semester: gate.sem,
    carryovers: gate.carry.filter(c => codes.includes(c)),
    courses: codes
  };
  saveState();
  flushDb();
  gate.sched = gate.sched || { times: ['morning', 'afternoon'], days: [], perDay: 2 };
  gate.step = 'schedule';
  gateRender();
}

async function accountSignOut() {
  if (!(await askConfirm('Sign out of PulseGPA on this device? Your data stays saved to your account.'))) return;
  await apiCall('logout', 'POST');
  cloudUser = null; dbLive = false; clearTimeout(dbTimer); dbDirty = false;
  state = clone(defaultState);
  try { localStorage.removeItem('pulsegpa_v2'); localStorage.removeItem('pulsegpa_account'); } catch {}
  idbDel('state').catch(() => {});
  location.reload();
}
/* Google sign-in, shown on the sign-in page once the server has GOOGLE_CLIENT_ID set. */
let gsiLoaded = false;
async function loadGoogleSignIn() {
  const cfg = await apiCall('config');
  const clientId = cfg.ok && cfg.data.googleClientId;
  const slot = document.getElementById('gsiButton');
  if (!clientId || !slot) return;
  const render = () => {
    if (!window.google || !google.accounts || !google.accounts.id) return;
    google.accounts.id.initialize({
      client_id: clientId,
      callback: async resp => {
        const res = await apiCall('google', 'POST', { credential: resp.credential });
        if (!res.ok) return gateMsg(ACCOUNT_ERRORS[res.data.error] || 'Google sign-in failed.');
        await startCloud(res.data.user);
      }
    });
    google.accounts.id.renderButton(slot, { theme: 'filled_black', size: 'large', text: 'signin_with', width: 280 });
  };
  if (gsiLoaded) return render();
  gsiLoaded = true;
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true; s.onload = render;
  document.head.appendChild(s);
}
/* Change the password of the signed-in account. */
function openChangePassword() {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop reg-pop-backdrop';
  wrap.style.cssText = 'display:flex;z-index:990;';
  wrap.innerHTML = `<div class="modal-sheet small-sheet reg-pop" role="dialog" aria-modal="true"><h3>Change password</h3>
    <label class="field-label" for="cpCur">Current password</label><input id="cpCur" type="password" autocomplete="current-password" />
    <label class="field-label" for="cpNew">New password (8+ characters)</label><input id="cpNew" type="password" autocomplete="new-password" />
    <label class="field-label" for="cpNew2">Type the new password again</label><input id="cpNew2" type="password" autocomplete="new-password" />
    <small class="muted" id="cpMsg" role="status"></small>
    <div class="pop-actions"><button class="btn btn-ghost" type="button" id="cpCancel">Cancel</button><button class="btn btn-primary" type="button" id="cpSave">Save</button></div></div>`;
  document.body.appendChild(wrap);
  wrap.querySelector('#cpCancel').onclick = () => wrap.remove();
  wrap.querySelector('#cpSave').onclick = async () => {
    const cur = wrap.querySelector('#cpCur').value, n1 = wrap.querySelector('#cpNew').value, n2 = wrap.querySelector('#cpNew2').value;
    const msg = wrap.querySelector('#cpMsg');
    if (n1.length < 8) { msg.textContent = 'The new password needs 8 or more characters.'; return; }
    if (n1 !== n2) { msg.textContent = 'The two new passwords do not match.'; return; }
    msg.textContent = 'Saving…';
    const r = await apiCall('password', 'POST', { current: cur, next: n1 });
    if (r.ok) { wrap.remove(); flash('Password changed'); return; }
    msg.textContent = r.data.error === 'credentials' ? 'Your current password is not right.' : (ACCOUNT_ERRORS[r.data.error] || 'Could not change the password. Try again.');
  };
}
function renderAccount() {
  const box = document.getElementById('accountBox');
  if (!box) return;
  box.textContent = '';
  const line = (text, cls) => { const p = document.createElement('p'); p.className = cls || 'muted small'; p.textContent = text; box.appendChild(p); };
  const btn = (text, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls || 'btn btn-ghost full'; b.textContent = text; b.onclick = fn; box.appendChild(b); };
  const reg = state.reg || {};
  line('Course registration', 'strong');
  line('Level ' + (reg.level || '-') + ' · ' + (reg.semester === '2nd' ? 'Second' : 'First') + ' semester · ' + (reg.carryovers || []).length + ' carryover(s) · ' + (reg.courses || []).length + ' courses');
  btn('Edit courses and carryovers', () => { closeModal('settingsModal'); openRegEdit(); }, 'btn btn-primary full');
  btn('About PulseGPA', () => { closeModal('settingsModal'); openAbout(); }, 'btn btn-ghost full');
  line('Delete account', 'strong');
  line('Erases your courses, timetable, notes and progress from this phone. You will need the PIN and registration again.');
  btn('Delete account', deleteAccount, 'btn btn-ghost full danger-text');
}
async function deleteAccount() {
  if (!(await askConfirm('Delete your PulseGPA account? Your courses, timetable, notes and progress on this phone will be erased. This cannot be undone.'))) return;
  if (cloudUser && dbLive) await apiCall('state', 'DELETE').catch(() => {});
  try { localStorage.removeItem('pulsegpa_v2'); localStorage.removeItem('pulsegpa_account'); sessionStorage.removeItem('pulsegpa_unlocked'); } catch {}
  idbDel('state').catch(() => {});
  clearTimeout(dbTimer); dbDirty = false;
  cloudUser = null; dbLive = false;
  state = clone(defaultState);
  closeModal('settingsModal');
  populateSelects(); updateDashboard(); renderCourses(); renderNotebook(); updateTimerUI(); renderAccount();
  openGate('signin');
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
  myCourses().forEach(c => {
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
  if (state.reg && (state.reg.carryovers || []).includes(code)) return true;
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
    yes.style.cssText = 'padding:9px 16px;border-radius:10px;border:0;background:#d7263d;color:#fff;font-weight:600;cursor:pointer';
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

async function callGemini(prompt, asJson, notify, fast, image) {
  if (testLocked() && !testMarking) throw Object.assign(new Error('locked'), { code: 'locked' });
  const sample = image ? null : (sampleCap || await sampleReady);
  if (sample) {
    const r = asJson ? await sample.json(prompt) : await sample(prompt);
    if (asJson) return r;
    const text = (r.text || '').trim();
    if (!text) throw new Error('empty');
    return text;
  }
  return serverAi(prompt, asJson, notify, fast, image);
}
/* Asks the server for an answer. A timeout, a network drop or a bad-format reply gets one more try
   after a short pause. A busy-service reply is not retried at once, so the user is not kept waiting. */
async function serverAi(prompt, asJson, notify, fast, image) {
  if (!/^https?:$/.test(location.protocol)) throw new Error('nokey');
  const body = JSON.stringify({ prompt, json: !!asJson, notify: notify || null, fast: !!fast, image: image || null });
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let res;
    try {
      res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    } catch (e) {
      lastErr = Object.assign(new Error('network'), { code: 'network' });
      await new Promise(r => setTimeout(r, 1500));
      continue;
    }
    if (res.status === 503 || res.status === 404) throw new Error('nokey');
    if (res.ok) {
      const data = await res.json();
      if (asJson) return data.json;
      if (!data.text) throw new Error('empty');
      return data.text;
    }
    let serverCode = '';
    try { serverCode = (await res.json()).error || ''; } catch (e) { /* no body */ }
    const code = res.status === 429 ? 'rate_limited' : res.status === 504 || serverCode === 'timeout' ? 'timeout' : serverCode === 'invalid_json' ? 'invalid_json' : 'upstream';
    lastErr = Object.assign(new Error('http ' + res.status), { code });
    // A rate limit clears within about a minute: wait a little longer before the one retry.
    await new Promise(r => setTimeout(r, code === 'rate_limited' ? 7000 : 1500));
  }
  throw lastErr || new Error('nokey');
}
function aiError(e) {
  const code = e && e.code;
  if (code === 'locked') return 'Finish your test first. The assistant is paused until then.';
  if (e && e.message === 'nokey') return 'The assistant is not available right now. Try again in a moment.';
  if (code === 'not_granted') return 'Allow the assistant in this app to continue.';
  if (code === 'rate_limited') return 'Too many requests right now. Wait a moment and try again.';
  if (code === 'sampling_disabled') return 'The assistant is not available for your account here.';
  if (code === 'invalid_json') return 'The reply was not in the expected format. Try again.';
  if (code === 'timeout') return 'The assistant took too long to answer. Tap again; a second try usually works.';
  if (code === 'network') return 'Could not reach the assistant. Check your mobile data or Wi-Fi, then tap again.';
  if (code === 'upstream') return 'The assistant service had a problem. Tap again in a moment.';
  return 'Something went wrong. Try again in a moment.';
}

/* ---------- tabs & dashboard ---------- */
const NAV_OF = { ai: 'notebook', timetable: 'dashboard' };
function switchTab(id) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.getElementById('tab-' + id).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === (NAV_OF[id] || id)));
  if (id === 'dashboard') updateDashboard();
  if (id === 'courses') renderCourses();
  if (id === 'timetable') renderTimetable();
  if (id === 'notebook') renderNotebook();
  if (id === 'classroom') renderClassroom();
  if (id === 'ai') {
    const cc = document.getElementById('aiCourseSelect');
    if (cc && state.cls.code) cc.value = state.cls.code;
    const ti = document.getElementById('aiTopicInput');
    if (ti && !ti.value.trim()) ti.value = state.cls.topic || '';
  }
  updateNavBadges();
  moveNavIndicator();
  goTop();
}

function updateDashboard() {
  renderHome();
  const { cgpa, totalUnits, totalHours } = calcCgpa();
  document.getElementById('dashCgpa').textContent = cgpa.toFixed(2);
  document.getElementById('dashUnits').textContent = totalUnits;
  document.getElementById('dashStreak').textContent = studyStreak() + 'd';
  document.getElementById('dashHours').textContent = totalHours + 'h';
  document.getElementById('dashClass').textContent = getDegreeClass(cgpa, totalUnits);
  document.getElementById('dashWeek').textContent = state.activeWeek;
  document.getElementById('dashNoteCount').textContent = state.notes.length;
  document.getElementById('dashCourseCount').textContent = myCourses().length;
  const pct = Math.min(100, Math.round((cgpa / 3.5) * 100));
  document.getElementById('dashTargetPct').textContent = pct + '%';
  document.getElementById('dashProgressFill').style.width = pct + '%';
  updateNowBanner();
}

function updateNowBanner() {
  const now = lagosNow();
  const live = liveSlot();
  const todays = state.timetable.filter(s => s.day === now.day && s.end > now.hhmm).sort((a, b) => a.start.localeCompare(b.start));
  const joinBtn = document.getElementById('joinBtn');
  if (!live && !todays.length) {
    document.getElementById('nowBadge').textContent = 'NO CLASS TODAY';
    document.getElementById('nowTimeRange').textContent = now.day;
    document.getElementById('nowCourseTitle').textContent = 'No class available at the moment';
    document.getElementById('nowTopicText').textContent = 'Your timetable shows here when a class is coming up.';
    if (joinBtn) joinBtn.style.display = 'none';
    window._bannerSlot = null;
    return;
  }
  const slot = live || todays[0];
  const course = findCourse(slot.code) || COURSES[0];
  const topic = slot.topic || nextLectureTopic(course.code);
  document.getElementById('nowBadge').textContent = live ? 'CLASS IS ONLINE' : 'UP NEXT';
  document.getElementById('nowTimeRange').textContent = `Week ${Math.min(14, (getCourseProg(course.code).lectureNo || 0) + 1)} • ${slot.day} • ${slot.start}–${slot.end}`;
  if (live) {
    document.getElementById('nowCourseTitle').textContent = `${course.code} — ${course.title}`;
    document.getElementById('nowTopicText').textContent = topic;
    window._bannerSlot = { course, topic };
    if (window._liveId !== slot.id) { window._liveId = slot.id; addNotice('Class is online', course.code + ' ' + course.title + ' has started. Join class now.'); }
  } else {
    document.getElementById('nowCourseTitle').textContent = 'No class available at the moment';
    document.getElementById('nowTopicText').textContent = `Next: ${course.code} at ${slot.start}`;
    window._bannerSlot = null;
  }
  if (joinBtn) joinBtn.style.display = live ? '' : 'none';
}


function openAiFromBanner() {
  if (window._bannerSlot) {
    document.getElementById('aiCourseSelect').value = window._bannerSlot.course.code;
    document.getElementById('aiTopicInput').value = window._bannerSlot.topic;
    setCurrentTopic(window._bannerSlot.course.code, window._bannerSlot.topic);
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
  const list = myCourses().filter(c => {
    if (!(c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q))) return false;
    if (currentFilter === 'ALL') return true;
    if (currentFilter === 'CO') return isCarryover(c.code);
    return c.level === currentFilter;
  });
  document.getElementById('courseList').innerHTML = list.length ? list.map(c => {
    const p = state.progress[c.code];
    const sc = getCourseScore(p);
    const g = sc !== null ? scoreToGP(sc) : null;
    const carry = isCarryover(c.code);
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
  }).join('') : `<div class="glass muted">${currentFilter === 'CO' ? 'You have no carryover courses.' : 'No courses match this filter.'}</div>`;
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
      <button class="btn btn-primary btn-sm" ${checkedToday ? 'disabled' : ''} onclick="checkInAttendance('${code}')">${checkedToday ? svgIcon(ICON.check) + ' Present today' : svgIcon(ICON.plus) + ' Check In'}</button>
    </div>
  </div>`;

  /* 2. Topics */
  const topicsHtml = `<div class="glass" style="margin-bottom:12px;">
    <div class="row-between"><strong>Topics</strong><small class="muted">${topics.length} listed</small></div>
    ${topics.map((t, i) => `<div class="row-between" style="margin-top:6px;"><span class="small">${i + 1}. ${esc(t)}</span><button class="icon-btn" style="width:26px;height:26px;" onclick="delTopic('${code}',${i})">&times;</button></div>`).join('') || '<p class="muted small">No topics yet. Generate them or add your own.</p>'}
    <div class="btn-row" style="margin-top:10px;">
      <input id="newTopic_${code}" type="text" placeholder="Add a topic" style="flex:1;" />
      <button class="btn btn-ghost btn-sm" onclick="addTopic('${code}')">Add</button>
    </div>
    <button class="btn btn-primary btn-sm full" style="margin-top:8px;" onclick="genTopics('${code}')">${svgIcon(ICON.spark)} Generate topics</button>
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

  /* 4. Assessments: a session test after each class, and the final exam after 3 class days */
  const qz = quizState(code);
  const days = p.attDates.length;
  const passedCourse = getCourseScore(p) >= 40;
  const testOpen = qz.active && qz.active.kind === 'session';
  const examOpen = qz.active && qz.active.kind === 'final';
  const assessHtml = `<div class="glass" style="margin-bottom:12px;">
    <strong>Assessments</strong>
    <div style="margin-top:12px;">
      <div class="row-between"><span class="small"><strong>Session test</strong> · after each class</span><small class="muted">${p.test != null ? 'Average ' + Math.round(p.test) + '%' : 'Not taken'}</small></div>
      ${testOpen ? `<button class="btn btn-primary btn-sm full" style="margin-top:8px;" onclick="showTestLock()">Resume session test</button>`
        : qz.sessionDue ? `<button class="btn btn-primary btn-sm full" style="margin-top:8px;" onclick="startSessionTest('${code}')">Start session test</button>`
        : `<p class="muted small" style="margin-top:6px;">Check in to a class to unlock a session test.</p>`}
      ${qz.lastSession ? `<details style="margin-top:10px;"><summary class="small">Last session test: ${qz.lastSession.pct}% (${esc(qz.lastSession.at)}) · review</summary>${qz.lastSession.detail.map(d => `<div class="small" style="margin-top:6px;"><strong>${esc(d.q)}</strong><br>Score ${d.score}/100. ${esc(d.fb)}</div>`).join("")}</details>` : ""}
    </div>
    <div style="margin-top:14px;">
      <div class="row-between"><span class="small"><strong>Final exam</strong> · 35 objective questions</span><small class="muted">${p.exam != null ? p.exam + '% · ' + (passedCourse ? 'Passed' : 'Failed') : 'Not taken'}</small></div>
      ${examOpen ? `<button class="btn btn-primary btn-sm full" style="margin-top:8px;" onclick="showTestLock()">Resume final exam</button>`
        : p.exam != null ? `<p class="muted small" style="margin-top:6px;">Marked and added to your CGPA.</p>`
        : days >= 3 ? `<button class="btn btn-primary btn-sm full" style="margin-top:8px;" onclick="startFinalExam('${code}')">Start final exam</button>`
        : `<p class="muted small" style="margin-top:6px;">Unlocks after 3 class days (${days}/3 so far).</p>`}
      ${p.examLast ? `<details style="margin-top:10px;"><summary class="small">Final exam review</summary>${p.examLast.detail.map((d, i) => `<div class="small" style="margin-top:6px;">${i + 1}. ${esc(d.q)}<br><span class="${d.ok ? 'g' : 'r'}">You: ${d.your || '—'} • Answer: ${d.ans}</span></div>`).join('')}</details>` : ''}
    </div>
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
      <button class="btn btn-ghost btn-sm" onclick="sendTopicToAi('${code}', ${JSON.stringify(topic).replace(/"/g, '&quot;')})">Ask</button>
    </div>`;
  }

  document.getElementById('courseModalBody').innerHTML = `
    <div class="kv-row small muted" style="margin-bottom:10px;">Attendance ${parts.att.toFixed(0)}/20 • Theory ${parts.test.toFixed(0)}/30 • Exam ${parts.exam.toFixed(0)}/50</div>
    ${attHtml}${topicsHtml}${lessonsHtml}${assessHtml}${booksHtml}
    <h4 style="margin:16px 0 8px;">12-Week Scheme of Work</h4>
    ${weeksHtml}`;
}

function checkInAttendance(code) {
  const p = getCourseProg(code);
  const today = new Date().toDateString();
  if (p.attDates.includes(today)) return flash('Already checked in today');
  p.attDates.push(today);
  quizState(code).sessionDue = true;
  logActivity({ type: 'class', code, topic: 'Attendance signed', mins: 0 });
  saveState();
  renderCourseModal(code);
  updateDashboard();
}

function signedToday(code) { return !!code && getCourseProg(code).attDates.includes(new Date().toDateString()); }
function signAttendance(code) {
  if (!code) return;
  if (signedToday(code)) return flash('Attendance is already signed for ' + code + ' today');
  checkInAttendance(code);
  flash('Attendance signed for ' + code + '. Your streak counts today.');
  renderClassroom(); renderTimetable();
}
function toggleWeekDone(code, w) {
  const p = getCourseProg(code);
  const idx = p.doneWeeks.indexOf(w);
  if (idx >= 0) p.doneWeeks.splice(idx, 1); else p.doneWeeks.push(w);
  saveState();
  renderCourseModal(code);
}

function sendTopicToAi(code, topic) {
  closeModal('courseModal');
  setCurrentTopic(code, topic);
  switchTab('classroom');
}

/* ---------- topics, lessons, books ---------- */
function addTopic(code) {
  const el = document.getElementById('newTopic_' + code);
  const v = el.value.trim();
  if (!v) return flash('Type a topic first');
  (state.topics[code] = state.topics[code] || []).push(v);
  saveState(); renderCourseModal(code);
}
function delTopic(code, i) { state.topics[code].splice(i, 1); saveState(); renderCourseModal(code); }

async function genTopics(code) {
  const c = findCourse(code);
  flash('Generating topics…');
  try {
    const arr = await callGemini(`List 10 to 12 key topics, in teaching order, for the Nigerian university course ${c.code} "${c.title}" (${c.level} level). Return only a JSON array of short topic strings.`, true);
    if (!Array.isArray(arr)) throw new Error('bad');
    state.topics[code] = arr.map(String).filter(Boolean).slice(0, 12);
    saveState(); renderCourseModal(code); flash('Topics added');
  } catch (e) { flash(aiError(e)); }
}

function addLesson(code) {
  const el = document.getElementById('newLesson_' + code);
  const v = el.value.trim();
  if (!v) return flash('Type a lesson title first');
  (state.lessons[code] = state.lessons[code] || []).push({ title: v, url: '', pct: 0 });
  saveState(); renderCourseModal(code);
}
function setLesson(code, i, field, val) {
  const l = state.lessons[code][i];
  if (field === 'url') l.url = val.trim(); else l.pct = Math.max(0, Math.min(100, Number(val) || 0));
  saveState();
  if (field === 'pct') renderCourseModal(code);
}
function delLesson(code, i) { state.lessons[code].splice(i, 1); saveState(); renderCourseModal(code); }

function addBook(code) {
  const el = document.getElementById('newBook_' + code);
  const v = el.value.trim();
  if (!v) return flash('Type a book title first');
  (state.books[code] = state.books[code] || []).push({ title: v });
  saveState(); renderCourseModal(code);
}
function delBook(code, i) { state.books[code].splice(i, 1); saveState(); renderCourseModal(code); }

/* ---------- assessments: session tests and the final exam ---------- */
/* A session test (5 subjective questions, answer any 3) is due after every check-in.
   The final exam (35 objective questions, marked at once) unlocks after 3 class days.
   While a test is open, a full-screen lock covers the app and no AI call goes through. */
let testMarking = false;
function quizState(code) {
  state.quiz = state.quiz || {};
  state.quiz[code] = state.quiz[code] || {};
  const q = state.quiz[code];
  if (!Array.isArray(q.testScores)) q.testScores = [];
  if (typeof q.sessionDue !== 'boolean') q.sessionDue = false;
  if (typeof q.examDone !== 'boolean') q.examDone = false;
  return q;
}
function activeTestCode() {
  return Object.keys(state.quiz || {}).find(k => state.quiz[k] && state.quiz[k].active) || null;
}
function testLocked() { return !!activeTestCode(); }
function activeTest() {
  const code = activeTestCode();
  return code ? { code, a: state.quiz[code].active, c: findCourse(code) } : null;
}
function answeredCount(a) {
  return a.kind === 'session' ? a.items.filter((_, i) => (a.answers[i] || '').trim()).length : Object.keys(a.answers).length;
}
function courseTopicsText(code) {
  const c = findCourse(code);
  return (state.topics[code] || []).join(', ') || c.title;
}


/* Session test: five A/B/C/D questions from the lecture notes, marked the moment the student submits. */
function sessionNoteFor(code, topic) {
  const notes = state.notes.filter(n => n.code === code && Array.isArray(n.sections) && n.sections.length);
  return notes.find(n => n.topic === topic) || notes[notes.length - 1] || null;
}
function noteFactsText(n) {
  return n.sections.map(s => s.heading + ': ' + s.explanation + (s.subtopics || []).map(t => ' ' + t.heading + ': ' + t.explanation).join('')).join('\n').slice(0, 6000);
}
function shuffleArr(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const tmp = a[i]; a[i] = a[j]; a[j] = tmp; }
  return a;
}
/* Built from the notes themselves, so a session test is always available even when the AI is not. */
function localSessionItems(n) {
  const pool = (n.keyTerms || []).filter(k => k && k.term && k.meaning).map(k => ({ head: k.term, text: String(k.meaning) }))
    .concat((n.sections || []).flatMap(s => (s.subtopics || []).filter(t => t.heading && t.explanation).map(t => ({ head: t.heading, text: String(t.explanation) }))))
    .concat((n.sections || []).filter(s => s.heading && s.explanation).map(s => ({ head: s.heading, text: String(s.explanation) })));
  const fillers = ['It is not covered in today\'s lecture', 'It is covered in a later lecture', 'It is not related to this course'];
  return pool.slice(0, 5).map((p, i) => {
    const others = shuffleArr(pool.filter((_, j) => j !== i).map(o => o.text).filter(t => t !== p.text));
    const wrong = others.slice(0, 3).concat(fillers).slice(0, 3);
    const opts = shuffleArr([p.text].concat(wrong).slice(0, 4));
    return { q: 'Which statement best describes "' + p.head + '"?', options: opts, ans: 'ABCD'[opts.indexOf(p.text)] };
  });
}
async function startSessionTest(code, topic) {
  const c = findCourse(code), q = quizState(code);
  q.sessionDue = true; saveState();
  if (testLocked()) return showTestLock();
  const t = topic || getCourseProg(code).lastTopic || '';
  const note = sessionNoteFor(code, t);
  let items = [];
  if (note) {
    flash('Preparing your session test…');
    try {
      const arr = await callGemini(`Create 5 multiple-choice questions for the university course ${c.code} "${c.title}", testing only the study notes below. Each question must be answerable from the notes. Return only a JSON array of 5 items. Each item: {"q": question, "options": [exactly 4 different strings], "answer": "A" | "B" | "C" | "D"}.\n\nNOTES:\n${noteFactsText(note)}`, true);
      items = (Array.isArray(arr) ? arr : [])
        .filter(x => x && x.q && Array.isArray(x.options) && x.options.length === 4 && /^[ABCD]$/.test(x.answer))
        .slice(0, 5).map(x => ({ q: String(x.q), options: x.options.map(String), ans: x.answer }));
    } catch (e) { items = []; }
    if (items.length < 5) items = localSessionItems(note);
  }
  if (!items.length) { renderCourseModal(code); return flash('Your notes for this class were not saved, so the session test cannot be built.'); }
  quizState(code).active = { kind: 'session', topic: t, items, answers: {}, result: null };
  saveState(); renderCourseModal(code); showTestLock();
}

async function startFinalExam(code) {
  const c = findCourse(code), q = quizState(code);
  if (q.examDone || getCourseProg(code).attDates.length < 3) return flash('The final exam unlocks after 3 class days');
  if (testLocked()) return showTestLock();
  flash('Preparing your final exam…');
  try {
    const arr = await callGemini(`Create 35 multiple-choice questions for the final exam of the university course ${c.code} "${c.title}". Cover: ${courseTopicsText(code)}. Vary the difficulty and test understanding, not only recall. Return only a JSON array of 35 items. Each item: {"q": question, "options": [exactly 4 strings], "answer": "A" | "B" | "C" | "D"}.`, true);
    const items = (Array.isArray(arr) ? arr : [])
      .filter(x => x && x.q && Array.isArray(x.options) && x.options.length === 4 && /^[ABCD]$/.test(x.answer))
      .slice(0, 35).map(x => ({ q: String(x.q), options: x.options.map(String), ans: x.answer }));
    if (items.length < 30) throw new Error('bad');
    quizState(code).active = { kind: 'final', items, answers: {}, result: null };
    saveState(); renderCourseModal(code); showTestLock();
  } catch (e) { flash(aiError(e)); }
}

/* Full-screen lock. It is drawn above everything and stays until the test is finished. */
function showTestLock() {
  const old = activeTest();
  if (old && old.a.kind === 'session' && old.a.items && old.a.items.length && !old.a.items[0].options) { state.quiz[old.code].active = null; saveState(); }
  const t = activeTest();
  let el = document.getElementById('testLock');
  if (!t) { if (el) { el.hidden = true; el.innerHTML = ''; } return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'testLock'; el.className = 'test-lock';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  const y = el.scrollTop;
  el.hidden = false;
  el.innerHTML = t.a.result ? testResultHtml(t) : testFormHtml(t);
  el.scrollTop = y;
  updateTestSubmit();
}

function testFormHtml(t) {
  const a = t.a, c = t.c, isSession = a.kind === 'session';
  const head = `<div class="test-head"><span class="badge badge-green">${isSession ? 'Session test' : 'Final exam'}</span>
    <h2>${esc(c.code)} · ${esc(c.title)}</h2>
    <p class="muted small">${isSession
      ? `Answer all ${a.items.length} questions from today's notes. Your score and grade appear the moment you submit.`
      : `Answer all ${a.items.length} questions. The exam is marked as soon as you submit. Nothing else in PulseGPA is available until you finish.`}</p></div>`;
  const body = a.items.map((it, i) => `<div class="test-q"><strong>${i + 1}. ${esc(it.q)}</strong>${it.options.map((o, j) => {
      const L = 'ABCD'[j];
      const on = a.answers[i] === L;
      return `<button type="button" role="checkbox" aria-checked="${on}" class="test-opt ${on ? 'on' : ''}" onclick="testPick(${i}, '${L}')"><span class="tick-box">${on ? '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</span><span>${L}. ${esc(o)}</span></button>`;
    }).join('')}</div>`).join('');
  const skip = isSession ? '<button class="btn btn-ghost full" type="button" onclick="skipSessionTest()">Skip for now (counts as 0)</button>' : '';
  return `<div class="test-wrap">${head}${body}<div class="test-foot">${skip}<button id="testSubmit" class="btn btn-primary full" onclick="${isSession ? 'submitSessionTest()' : 'submitFinalExam()'}">Submit</button></div></div>`;
}

function testResultHtml(t) {
  const a = t.a, c = t.c, r = a.result;
  if (a.kind === 'session') {
    const passed = r.pct >= 40;
    return `<div class="test-wrap"><div class="test-head"><span class="badge ${passed ? 'badge-green' : 'badge-crimson'}">${passed ? 'Passed' : 'Failed'}</span>
      <h2>${r.correct} of ${r.total} · ${r.pct}% · Grade ${scoreToGP(r.pct).grade}</h2>
      <p class="muted small">Your test average for ${esc(c.code)} is now ${Math.round(getCourseProg(t.code).test)}%. It counts 30% of the course grade.</p></div>
      ${r.detail.map((d, i) => `<div class="test-q"><div class="small"><strong>${i + 1}. ${esc(d.q)}</strong></div><span class="small ${d.ok ? 'g' : 'r'}">You: ${d.your || '—'} • Answer: ${d.ans}</span></div>`).join('')}
      <div class="test-foot"><button class="btn btn-primary full" onclick="closeTest()">Done</button></div></div>`;
  }
  const total = getCourseScore(getCourseProg(t.code));
  const passed = total >= 40;
  return `<div class="test-wrap"><div class="test-head"><span class="badge ${passed ? 'badge-green' : 'badge-crimson'}">${passed ? 'Passed' : 'Failed'}</span>
    <h2>${r.pct}% in the exam</h2>
    <p class="muted small">${r.correct} of ${r.total} correct. ${esc(c.code)} is graded now: course total ${total}/100 (grade ${scoreToGP(total).grade}), and it is added to your CGPA.</p></div>
    ${r.detail.map((d, i) => `<div class="test-q"><div class="small"><strong>${i + 1}. ${esc(d.q)}</strong></div><span class="small ${d.ok ? 'g' : 'r'}">You: ${d.your || '—'} • Answer: ${d.ans}</span></div>`).join('')}
    <div class="test-foot"><button class="btn btn-primary full" onclick="closeTest()">Done</button></div></div>`;
}

function updateTestSubmit() {
  const t = activeTest(), btn = document.getElementById('testSubmit');
  if (!t || !btn) return;
  const a = t.a, n = answeredCount(a);
  btn.disabled = n < a.items.length;
  btn.textContent = a.kind === 'session' ? `Submit test (${n}/${a.items.length} answered)` : `Submit exam (${n}/${a.items.length} answered)`;
}
function testType(i, el) {
  const t = activeTest(); if (!t) return;
  t.a.answers[i] = el.value; saveState(); updateTestSubmit();
}
function testPick(i, L) {
  const t = activeTest(); if (!t) return;
  t.a.answers[i] = L; saveState(); showTestLock();
}

function submitSessionTest() {
  const t = activeTest();
  if (!t || t.a.kind !== 'session') return;
  const a = t.a, code = t.code;
  const left = a.items.filter((_, i) => !a.answers[i]).length;
  if (left) return flash(left + ' question(s) still unanswered');
  let correct = 0;
  const detail = a.items.map((it, i) => {
    const your = a.answers[i], ok = your === it.ans;
    if (ok) correct++;
    const right = it.options['ABCD'.indexOf(it.ans)];
    return { q: it.q, your, ans: it.ans, right, ok, score: ok ? 100 : 0, fb: ok ? 'Correct.' : 'Wrong. The answer is ' + it.ans + ': ' + right + '.' };
  });
  const total = a.items.length, pct = Math.round(correct / total * 100), grade = scoreToGP(pct).grade;
  const q = quizState(code);
  q.testScores.push(pct);
  getCourseProg(code).test = q.testScores.reduce((s, x) => s + x, 0) / q.testScores.length;
  q.sessionDue = false;
  a.result = { pct, correct, total, detail };
  saveState(); showTestLock(); updateDashboard(); renderCourses();
  const passed = pct >= 40;
  const wrong = detail.filter(d => !d.ok).map(d => '<li>' + esc(d.q) + '<br><span class="r">Correct answer: ' + d.ans + '. ' + esc(d.right) + '</span></li>').join('');
  const body = '<p>You got <strong>' + correct + ' of ' + total + '</strong> right: <strong>' + pct + '%</strong>, grade <strong>' + grade + '</strong>. ' +
    (passed ? 'You passed this session test.' : 'This is below the pass mark of 40%.') + '</p>' +
    (wrong ? '<p class="small">Questions to review:</p><ol class="pop-list">' + wrong + '</ol>' : '<p class="g small">Every answer is correct.</p>') +
    '<p class="muted small">Your test average for ' + esc(code) + ' is now ' + Math.round(getCourseProg(code).test) + '%.</p>';
  const topic = a.topic || '';
  showPopup('Session test: ' + pct + '% (grade ' + grade + ')', body, 'OK', topic ? 'Read notes' : '')
    .then(r => { if (r === 'alt' && topic) openTopicNote(code, topic); });
}
function skipSessionTest() {
  const t = activeTest();
  if (!t || t.a.kind !== 'session' || testMarking) return;
  const a = t.a, code = t.code;
  const answered = a.items.map((it, i) => ({ q: it.q, answered: !!(a.answers[i] || '').trim() }));
  const count = answered.filter(x => x.answered).length;
  const topic = getCourseProg(code).lastTopic || '';
  const record = (failed) => {
    const q = quizState(code);
    q.testScores.push(0);
    getCourseProg(code).test = q.testScores.reduce((s, x) => s + x, 0) / q.testScores.length;
    q.sessionDue = false;
    q.lastSession = { at: new Date().toDateString(), pct: 0, skipped: true, failed, answered: count, total: a.items.length, questions: answered, topic,
      detail: answered.map(x => ({ q: x.q, score: 0, fb: x.answered ? 'Not marked: this session test was skipped.' : 'Not answered.' })) };
    q.active = null;
    saveState(); showTestLock(); renderCourseModal(code); updateDashboard(); renderCourses();
  };
  if (count === 0) {
    showPopup('Are you sure?', '<p>You have not answered any question. If you skip now, this session test is recorded as <strong>failed (0)</strong> in your tests grade.</p>', 'Yes', 'No')
      .then(r => {
        if (r !== 'ok') return;
        record(true);
        showPopup('Failed', '<p>You did not answer any question in this session test, so it is recorded as <strong>failed (0)</strong>.</p>' +
          '<p class="muted small">Please review the topic before your next class' + (topic ? ': ' + esc(topic) : '') + '.</p>', 'OK', topic ? 'Read notes' : '')
          .then(r2 => { if (r2 === 'alt' && topic) openTopicNote(code, topic); });
      });
    return;
  }
  record(false);
  const list = answered.map((x, i) => '<li>' + (i + 1) + '. ' + esc(x.q) + ' <span class="' + (x.answered ? 'g' : 'r') + '">' + (x.answered ? 'Answered' : 'Not answered') + '</span></li>').join('');
  const body = '<p>You answered <strong>' + count + ' of ' + a.items.length + '</strong> session questions for ' + esc(code) + '. This session is recorded as <strong>0</strong> in your tests grade.</p>' +
    '<ol class="pop-list">' + list + '</ol>' +
    '<p class="muted small">Please review the topic before your next class' + (topic ? ': ' + esc(topic) : '') + '.</p>';
  showPopup('Session test skipped', body, 'OK', topic ? 'Read notes' : '').then(r => { if (r === 'alt' && topic) openTopicNote(code, topic); });
}
function submitFinalExam() {
  const t = activeTest();
  if (!t || t.a.kind !== 'final') return;
  const a = t.a, code = t.code;
  const left = a.items.filter((_, i) => !a.answers[i]).length;
  if (left) return flash(left + ' question(s) still unanswered');
  let correct = 0;
  const detail = a.items.map((it, i) => {
    const your = a.answers[i], ok = your === it.ans;
    if (ok) correct++;
    return { q: it.q, your, ans: it.ans, ok };
  });
  const pct = Math.round(correct / a.items.length * 100);
  const p = getCourseProg(code);
  p.exam = pct; p.examLast = { pct, detail };
  quizState(code).examDone = true;
  a.result = { pct, correct, total: a.items.length, detail };
  saveState(); showTestLock(); updateDashboard(); renderCourses(); checkGpaProgress();
}
function closeTest() {
  const code = activeTestCode();
  if (!code) return;
  const qz = quizState(code);
  if (qz.active && qz.active.kind === 'session' && qz.active.result) qz.lastSession = { at: new Date().toDateString(), pct: qz.active.result.pct, detail: qz.active.result.detail };
  qz.active = null;
  saveState(); showTestLock(); renderCourseModal(code); updateDashboard(); renderCourses();
}
document.addEventListener('DOMContentLoaded', () => { try { showTestLock(); } catch (e) {} });

/* ---------- timetable ---------- */
let timetableView = 'day';
function renderTimetable() {
  const views = `<div class="chip-row" style="margin-bottom:10px;"><button class="chip ${timetableView === 'day' ? 'active' : ''}" type="button" onclick="timetableView='day';renderTimetable()">Daily</button><button class="chip ${timetableView === 'weeks' ? 'active' : ''}" type="button" onclick="timetableView='weeks';renderTimetable()">14-week plan</button></div>`;
  if (timetableView === 'weeks') {
    document.getElementById('dayChips').innerHTML = '';
    document.getElementById('timetableList').innerHTML = views + weekPlanHtml();
    return;
  }
  document.getElementById('dayChips').innerHTML = DAYS.map(d =>
    `<button class="chip ${d === activeDay ? 'active' : ''}" onclick="activeDay='${d}';renderTimetable();">${d}</button>`
  ).join('');
  const liveNow = liveSlot();
  const slots = state.timetable.filter(s => s.day === activeDay).sort((a, b) => a.start.localeCompare(b.start));
  document.getElementById('timetableList').innerHTML = views + (slots.length ? slots.map(s => {
    const c = findCourse(s.code) || { code: s.code, title: s.code, level: '', sem: '', units: 0 };
    const topic = s.topic || topicFor(c, state.activeWeek);
    return `<div class="glass">
      <div class="row-between">
        <span class="badge badge-crimson">${s.start} – ${s.end}</span>
        <button class="icon-btn" style="width:28px;height:28px;font-size:13px;" onclick="deleteSlot(${s.id})">&times;</button>
      </div>
      <div class="course-title" style="margin-top:6px;">${esc(c.code)} — ${esc(c.title)}</div>
      <div class="muted small">${esc(topic)}</div>
      ${s.day === lagosNow().day ? (signedToday(s.code) ? '<div class="muted small" style="margin-top:10px;">Attendance signed for today</div>' : `<button class="btn btn-ghost btn-sm full" style="margin-top:10px;" onclick="signAttendance('${esc(s.code)}')">Sign attendance</button>`) : ''}
      ${missedDateFor(s) && !(liveNow && liveNow.id === s.id)
        ? `<div class="row-between" style="margin-top:10px;"><span class="badge badge-crimson">Missed</span></div><button class="btn btn-primary btn-sm full" style="margin-top:8px;" onclick="makeUpClass(${s.id}, '${missedDateFor(s)}')">Go back to this class</button>`
        : ''}
      ${liveNow && liveNow.id === s.id
        ? `<button class="btn btn-primary btn-sm full" style="margin-top:10px;" onclick="startSlot(${s.id})">Join class</button>`
        : `<div class="muted small" style="margin-top:10px;">No class available at the moment. Starts at ${s.start}.</div>`}
    </div>`;
  }).join('') : `<div class="glass muted">No classes scheduled for ${activeDay}. Tap "+ Add Slot" to add one.</div>`);
}

function openSlotModal() { document.getElementById('slotModal').style.display = 'flex'; }
function saveTimetableSlot() {
  const start = document.getElementById('slotStart').value;
  const end = document.getElementById('slotEnd').value;
  if (!start || !end || start >= end) return flash('End time must be after start time.');
  state.timetable.push({
    id: Date.now(),
    day: document.getElementById('slotDay').value,
    code: document.getElementById('slotCourse').value,
    start, end,
    topic: document.getElementById('slotTopic').value.trim()
  });
  saveState();
  closeModal('slotModal');
  renderTimetable();
  updateDashboard();
}
function deleteSlot(id) {
  state.timetable = state.timetable.filter(s => s.id !== id);
  saveState(); renderTimetable(); updateDashboard();
}

/* ---------- AI Note Studio ---------- */
/* ---------- notebook ---------- */
/* In-page text dialog. Browser prompt() is blocked inside a published artifact (it returns null). */
function askText(label, multiline) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:500;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)';
    const card = document.createElement('div');
    card.style.cssText = 'max-width:420px;width:100%;background:#15151d;color:#f4f4f5;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px';
    const lab = document.createElement('label');
    lab.style.cssText = 'font-weight:600';
    lab.textContent = label;
    const field = document.createElement(multiline ? 'textarea' : 'input');
    field.style.cssText = 'width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:#0b0b0c;color:inherit;font:inherit';
    if (multiline) field.rows = 6; else field.type = 'text';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
    const no = document.createElement('button');
    no.type = 'button'; no.textContent = 'Cancel';
    no.style.cssText = 'padding:9px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:transparent;color:inherit;cursor:pointer';
    const yes = document.createElement('button');
    yes.type = 'button'; yes.textContent = 'Save';
    yes.style.cssText = 'padding:9px 16px;border-radius:10px;border:0;background:#d7263d;color:#fff;font-weight:600;cursor:pointer';
    const done = v => { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') done(null); };
    no.onclick = () => done(null);
    yes.onclick = () => done(field.value.trim() ? field.value : null);
    field.addEventListener('keydown', e => { if (e.key === 'Enter' && !multiline) { e.preventDefault(); yes.click(); } });
    document.addEventListener('keydown', onKey);
    row.append(no, yes); card.append(lab, field, row); wrap.append(card);
    wrap.addEventListener('click', e => { if (e.target === wrap) done(null); });
    document.body.append(wrap);
    field.focus();
  });
}
async function openManualNoteModal() {
  const topic = await askText('Note title');
  if (!topic) return;
  const body = (await askText('Write your note', true)) || '';
  state.notes.unshift({ id: Date.now(), code: 'GENERAL', topic, body, date: new Date().toLocaleDateString() });
  saveState(); renderNotebook(); updateDashboard();
}
function copyNote(id) {
  const n = state.notes.find(x => x.id === id);
  if (n) { navigator.clipboard.writeText(n.body); flash('Copied!'); }
}
function deleteNote(id) {
  state.notes = state.notes.filter(n => n.id !== id);
  saveState(); renderNotebook(); updateDashboard();
}

/* ---------- focus timer ---------- */
function formatTime(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}
function updateTimerUI() {
  document.body.classList.remove('timer-on');
}
/* Ending a class logs its minutes, moves the course on one lecture, and makes the session test due. */
function stopAndLogTimer() {
  if (!state.timer.running) return flash('No class is running');
  let elapsed = state.timer.elapsedBefore || 0;
  if (state.timer.startTime) elapsed += Math.floor((Date.now() - state.timer.startTime) / 1000);
  const code = state.timer.code, topic = state.timer.topic;
  const selfStudy = state.timer.mode === 'self';
  const mins = Math.max(0, Math.round(elapsed / 60));
  if (code) {
    const p = getCourseProg(code);
    p.minutes += mins;
    if (!selfStudy) {
      p.lectureNo = (p.lectureNo || 0) + 1;
      p.lastTopic = topic || p.lastTopic || '';
    }
  }
  state.timer = { running: false, startTime: null, elapsedBefore: 0, code: '', topic: '' };
  saveState(); updateTimerUI(); updateDashboard(); renderCourses();
  const course = findCourse(code) || {};
  const title = course.title || code || 'Study session';
  state.finished = [{ code: code || '', title, topic: topic || '', mins, endedAt: Date.now() }].concat(state.finished || []).slice(0, 30);
  saveState();
  closeLecture();
  showPopup('Class ended', `<p><strong>${esc(code || 'Study session')}${code ? ' — ' + esc(title) : ''}</strong></p>` +
    `<p class="muted small">${esc(topic || '')}</p>` +
    `<p>${mins} min logged${code ? ' to ' + esc(code) : ''}. It stays in your Classroom and Notebook, so you can come back to it at any time.</p>`, 'Go to Classroom')
    .then(() => { switchTab('classroom'); if (!selfStudy && code && findCourse(code)) startSessionTest(code, topic); });
}
/* Starting a class: check in, start the timer, and the AI lecturer teaches the next topic in the week plan. */
async function startClass(code, topic, mode) {
  if (code && topic) { try { getCourseProg(code).lastTopic = topic; } catch (e) { /* ignore */ } }
  const c = findCourse(code);
  if (!c) return;
  if (testLocked()) return showTestLock();
  if (state.timer.running) return flash('Finish the class that is running first');
  const p = getCourseProg(code);
  const t = topic || nextLectureTopic(code);
  const lastTopic = p.lastTopic || '';
  const selfMode = mode === 'self';
  if (!selfMode && !p.attDates.includes(new Date().toDateString())) checkInAttendance(code);
  roomQa = [];
  state.timer = { running: true, startTime: Date.now(), elapsedBefore: 0, code, topic: t, mode: selfMode ? 'self' : 'class' };
  setCurrentTopic(code, t);
  saveState(); updateTimerUI(); updateDashboard(); renderCourses();
  renderLecture(code, t, null, lastTopic);
  try {
    const old = state.notes.find(n => n.code === code && n.topic === t && Array.isArray(n.sections) && n.sections.length);
    const note = old || await buildNote(code, t, 'standard');
    if (!old) saveNote(code, t, note);
    renderLecture(code, t, note, lastTopic);
  } catch (err) {
    renderLecture(code, t, null, lastTopic, aiError(err));
  }
}
/* The next topic in the course's week plan: one lecture per class, in order. */
function nextLectureTopic(code) {
  const c = findCourse(code);
  if (!c) return '';
  const week = Math.min(14, (getCourseProg(code).lectureNo || 0) + 1);
  return topicFor(c, week);
}

/* ---------- AI lecturer: full-screen lecture, read aloud ---------- */
let lecScript = '';
function openLectureShell() {
  let el = document.getElementById('lecture');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lecture'; el.className = 'test-lock';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.hidden = false;
  return el;
}
function closeLecture() {
  const el = document.getElementById('lecture');
  if (el) { el.hidden = true; el.innerHTML = ''; }
}
/* The lecture note as it was read today, for the full-screen notes page. */
let lecNote = null;

const EXPAND_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>';
const COPY_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const TRASH_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>';
function openNoteFull(id) {
  const n = state.notes.find(x => x.id === id);
  if (!n) return flash('That note is no longer saved.');
  showFullNotes(noteHtml(n));
}
function openLectureFull() {
  if (!lecNote) return flash('The notes are not ready yet.');
  showFullNotes(noteHtml(lecNote));
}
function showFullNotes(bodyHtml) {
  let el = document.getElementById('lecNotes');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lecNotes'; el.className = 'test-lock';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.hidden = false;
  el.innerHTML = `<button class="fs-close" type="button" aria-label="Close full screen" onclick="closeFullPage('lecNotes')"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` +
    `<div class="test-wrap nb-page fs-notes"><div class="doc-wrap">${bodyHtml}</div></div>`;
  syncBackBtn();
  setTimeout(goTop, 0);
}
function renderLecture(code, topic, note, lastTopic, error) {
  lecNote = note ? Object.assign({ code, topic, createdAt: Date.now() }, note) : null;
  setTimeout(goTop, 0);
  const el = openLectureShell();
  const c = findCourse(code) || { code, title: code };
  const day = DAYS[(new Date().getDay() + 6) % 7];
  const week = Math.min(14, (getCourseProg(code).lectureNo || 0) + 1);
  let body = '<p class="muted small">The lecturer is preparing today\'s lesson…</p>';
  let outline = '';
  if (error) body = `<p class="r small">${esc(error)}</p>`;
  if (note) {
    outline = note.sections.map((s, i) => `<li><strong>${i + 1}. ${esc(s.heading)}</strong><ul>${(s.subtopics || []).map(t => `<li>${esc(t.heading)}</li>`).join('')}</ul></li>`).join('');
    body = `<article class="doc-page">
      <header class="doc-head"><div class="doc-kicker">${esc(c.code)} · ${esc(c.title)}</div><h1>${esc(topic)}</h1><div class="doc-meta">Week ${week} · ${day} · ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div></header>
      ${note.sections.map((s, i) => `<section class="doc-sec"><h2>${i + 1}. ${esc(s.heading)}</h2><p>${esc(s.explanation)}</p>` + (s.subtopics || []).map((t, j) =>
        `<h3>${i + 1}.${j + 1} ${esc(t.heading)}</h3><p>${esc(t.explanation)}</p>${t.example ? `<blockquote class="doc-ex"><strong>Worked example.</strong> ${esc(t.example)}</blockquote>` : ''}`).join('') + '</section>').join('')}
      <footer class="doc-foot">Pulse GPA · ${esc(c.code)} · Study notes</footer></article>`;
    lecScript = lectureScript(code, topic, note);
  }
  el.innerHTML = `<div class="test-wrap">
    <div class="test-head"><span class="badge badge-green">${state.timer.mode === 'self' ? 'Study room' : 'Week ' + week + ' • ' + day}</span>
      <h2>${esc(c.code)} · ${esc(c.title)}</h2>
      <p class="small"><strong>Today:</strong> ${esc(topic)}</p>
      <p class="muted small"><strong>Where we stopped:</strong> ${lastTopic ? esc(lastTopic) : 'This is the first lecture of the course.'}</p>
    </div>
    ${outline ? `<div class="test-q"><strong>Outline</strong><ol class="small">${outline}</ol></div>` : ''}
    <div class="test-q"><div class="lec-card-head"><strong>Lecture</strong>${note ? '<button class="expand-btn" type="button" aria-label="Full screen" title="Full screen" onclick="openLectureFull()"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg></button>' : ''}</div>${body}</div>
    <div class="lec-bottom">${askDockHtml('room', 0, !note)}
      <div class="test-foot lec-foot"><button class="btn btn-danger" type="button" onclick="endLecture()">End class</button></div>
    </div>
  </div>`;
}
function lectureScript(code, topic, note) {
  const c = findCourse(code) || { title: code };
  const parts = ['Welcome to ' + c.title + '. Today we cover ' + topic + '.'];
  note.sections.forEach(s => {
    parts.push(s.heading + '.', s.explanation);
    (s.subtopics || []).forEach(t => parts.push(t.heading + '.', t.explanation));
  });
  parts.push('That ends today\'s lecture. Your session test is next.');
  return parts.join(' ');
}
const ICON_PLAY = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"/></svg>';
const ICON_PAUSE = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';
const ICON_BACK = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="19 5 9 12 19 19 19 5"/><rect x="5" y="5" width="2.5" height="14"/></svg>';
const ICON_NEXT = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="5 5 15 12 5 19 5 5"/><rect x="16.5" y="5" width="2.5" height="14"/></svg>';
/* The chosen voice if the student picked one, otherwise the best English voice on the device. */
/* Speaks a line and reports: started, silent (no sound within 4 seconds), error or unsupported. */
/* Chrome stops long speech after about fifteen seconds; a short pause and resume keeps it going. */
function endLecture() {
  stopAndLogTimer();
}
function saveSubToServer(sub) {
  if (cloudUser && sub && sub.endpoint) apiCall('push', 'PUT', { subscription: sub }).catch(() => {});
}

function startSlot(id) {
  const slot = state.timetable.find(x => x.id === id);
  const live = liveSlot();
  if (!slot || !live || live.id !== id) return flash('No class available at the moment.');
  startClass(slot.code, slot.topic || '');
}
function startTimerFromBanner() {
  if (!window._bannerSlot) return flash('No class available at the moment.');
  startClass(window._bannerSlot.course.code, window._bannerSlot.topic);
}

/* Course level filters: only the student's own level and carryovers. */
function renderLevelFilters() {
  const el = document.getElementById('levelFilters');
  if (!el) return;
  const lvl = (state.reg && state.reg.done && state.reg.level) || '100';
  if (currentFilter !== 'CO') currentFilter = lvl;
  el.innerHTML = `<button class="chip ${currentFilter === lvl ? 'active' : ''}" onclick="setLevelFilter('${lvl}', this)">${lvl} Level</button>` +
    `<button class="chip ${currentFilter === 'CO' ? 'active' : ''}" onclick="setLevelFilter('CO', this)">Carryovers</button>`;
}

/* Timetable: class blocks, and an arrangement of the registered courses across them. */
const CLASS_BLOCKS = {
  morning: ['09:00', '10:00', 'Morning'],
  afternoon: ['13:00', '14:00', 'Afternoon'],
  night: ['18:00', '19:00', 'Night']
};
function buildTimetable(codes, sched) {
  const days = DAYS.slice(0, 5).filter(d => !sched.days.length || sched.days.includes(d));
  const blocks = ['morning', 'afternoon', 'night'].filter(b => sched.times.includes(b)).slice(0, Math.max(1, sched.perDay));
  const pairs = [];
  blocks.forEach(b => days.forEach(d => pairs.push({ day: d, block: b })));
  const slots = codes.slice(0, pairs.length).map((code, i) => ({
    id: Date.now() + i, day: pairs[i].day, code, title: (findCourse(code) || { title: code }).title,
    start: CLASS_BLOCKS[pairs[i].block][0], end: CLASS_BLOCKS[pairs[i].block][1], topic: ''
  }));
  return { slots, unplaced: codes.length - slots.length };
}
function gateScheduleHtml() {
  const s = gate.sched || (gate.sched = { times: ['morning', 'afternoon'], days: [], perDay: 2 });
  const timeRow = k => `<label class="pick"><input type="checkbox" value="${k}" ${s.times.includes(k) ? 'checked' : ''} onchange="gateSchedTick(this,'times')" /><span><b>${CLASS_BLOCKS[k][2]}</b><small>${CLASS_BLOCKS[k][0]} – ${CLASS_BLOCKS[k][1]}</small></span></label>`;
  const dayRow = d => `<label class="pick"><input type="checkbox" value="${d}" ${s.days.includes(d) ? 'checked' : ''} onchange="gateSchedTick(this,'days')" /><span><b>${d}</b></span></label>`;
  const perDay = n => `<button type="button" class="btn btn-ghost btn-sm" style="flex:1;${s.perDay === n ? 'background:rgba(215,38,61,.35);border-color:#d7263d;' : ''}" onclick="gateSchedPerDay(${n})">${n}</button>`;
  return `<p class="gate-step">Your timetable</p>
    <h2 id="gateTitle">When are your classes?</h2>
    <p class="muted small">Choose the times that suit you and how many lectures you have a day. If you pick no days, classes run Monday to Friday. The timetable is arranged for you, and you can change it later.</p>
    <div class="pick-head">Time of day</div><div class="pick-list">${['morning', 'afternoon', 'night'].map(timeRow).join('')}</div>
    <div class="pick-head">Days (optional)</div><div class="pick-list">${DAYS.slice(0, 5).map(dayRow).join('')}</div>
    <div class="pick-head">Lectures per day</div><div class="btn-row">${[1, 2, 3].map(perDay).join('')}</div>
    <p class="gate-msg" id="gMsg"></p>
    <div class="btn-row">
      <button class="btn btn-ghost" type="button" onclick="gateSchedLater()">Later</button>
      <button class="btn btn-primary" type="button" onclick="gateSchedSave()">Build my timetable</button>
    </div>`;
}
function gateSchedTick(el, key) {
  const set = new Set(gate.sched[key]);
  if (el.checked) set.add(el.value); else set.delete(el.value);
  gate.sched[key] = Array.from(set);
  gateRender();
}
function gateSchedPerDay(n) { gate.sched.perDay = n; gateRender(); }
function gateSchedLater() { closeGate(); refreshAll(); }
function gateSchedSave() {
  const sc = gate.sched || {};
  if (!sc.times || !sc.times.length) return gateMsg('Choose at least one time of day.');
  const codes = (state.reg && state.reg.courses) || [];
  const built = buildTimetable(codes, { times: sc.times, days: sc.days || [], perDay: sc.perDay || 2 });
  state.timetable = built.slots;
  state.reg = Object.assign({}, state.reg, { schedule: { times: sc.times, days: sc.days || [], perDay: sc.perDay || 2 } });
  saveState(); flushDb(); closeGate(); refreshAll();
  flash(built.unplaced ? built.unplaced + ' course(s) did not fit. Add a day or a lecture slot.' : 'Your timetable is ready.');
  if (pushSupported() && !savedPushSub()) {
    askConfirm('Turn on phone notifications?')
      .then(ok => { if (ok) enableNotifications(); });
  }
}

/* ---------- GPA coach ---------- */
function checkGpaProgress() {
  const { cgpa } = calcCgpa();
  state.coach.history.push({ cgpa: Number(cgpa.toFixed(2)), ts: Date.now() });
  if (state.coach.history.length > 20) state.coach.history.shift();
  saveState();
  if (state.coach.history.length < 3) return;
  const prev = state.coach.history[state.coach.history.length - 3].cgpa;
  if (cgpa <= prev && cgpa < 4.5 && Date.now() - state.coach.lastAlertAt > 86400000) {
    state.coach.lastAlertAt = Date.now();
    saveState();
    openGpaCoach();
  }
}
function openGpaCoach() {
  const { cgpa } = calcCgpa();
  const weak = myCourses().map(c => ({ code: c.code, score: getCourseScore(state.progress[c.code]) }))
    .filter(x => x.score !== null && x.score < 60)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3);
  document.getElementById('coachSummary').textContent = `Your current CGPA is ${cgpa.toFixed(2)}. Target your weakest graded courses first:`;
  document.getElementById('coachTips').innerHTML = weak.length
    ? weak.map(w => `• <b>${esc(w.code)}</b> (${w.score}%) — review the scheme of work and take a practice quiz.`).join('<br>')
    : '• Check in for attendance today.<br>• Log a Focus Timer session.<br>• Generate a note for your current topic.';
  document.getElementById('coachEmailInput').value = state.email || '';
  window._coachLetter = `Hi${(state.profile && state.profile.name) ? ' ' + state.profile.name : ''},\n\nYour PulseGPA check-in shows a current CGPA of ${cgpa.toFixed(2)}.\n\nRecommended Next Steps:\n1. Study your weakest course for 30 minutes using the Focus Timer.\n2. Generate simplified notes in Note Studio.\n3. Keep your attendance streak going.\n\n— PulseGPA Academic Coach`;
  document.getElementById('gpaCoachModal').style.display = 'flex';
}
function sendCoachEmail() {
  const email = document.getElementById('coachEmailInput').value.trim();
  if (!email) return flash('Enter an email address first.');
  state.email = email; saveState();
  window.location.href = `mailto:${email}?subject=${encodeURIComponent('PulseGPA Academic Check-In')}&body=${encodeURIComponent(window._coachLetter || '')}`;
}
function copyCoachLetter() {
  navigator.clipboard.writeText(window._coachLetter || '');
  flash('Advisory letter copied!');
}

/* ---------- settings, backup, reset ---------- */
function prefsNow() {
  const out = Object.assign({ notifyNotes: true, notifyMarks: true, notifyClass: true, answerLength: 'normal', noteDetail: 'standard', textSize: 'medium' }, state.prefs || {});
  if (out.textSize === 'normal' || !['small', 'medium', 'large'].includes(out.textSize)) out.textSize = 'medium';
  return out;
}
function applyPrefs() {
  const P = prefsNow();
  document.documentElement.dataset.textSize = P.textSize;
}
function openSettings() {
  const P = prefsNow();
  document.getElementById('setEmail').value = state.email || '';
  document.getElementById('setAnswerLength').value = P.answerLength;
  document.getElementById('setNoteDetail').value = P.noteDetail;
  document.getElementById('setNotifyNotes').checked = P.notifyNotes;
  document.getElementById('setNotifyMarks').checked = P.notifyMarks;
  document.getElementById('setNotifyClass').checked = P.notifyClass;
  document.getElementById('setTextSize').value = P.textSize;
  renderNotifStatus();
  const syncNote = cloudUser
    ? 'Cloud saving is on for ' + cloudUser.email + '.'
    : 'Cloud saving is off: your data stays on this device. Save an encrypted backup regularly.';
  document.getElementById('signOutBtn').style.display = cloudUser ? '' : 'none';
  document.getElementById('storageStatus').textContent = syncNote + ' ' + (storageProtected
    ? 'Browser storage is protected from automatic clearing.'
    : 'Browser may clear this data when space is low.');
  document.getElementById('settingsModal').style.display = 'flex';
}
function saveSettings() {
  state.email = document.getElementById('setEmail').value.trim();
  state.prefs = {
    answerLength: document.getElementById('setAnswerLength').value,
    noteDetail: document.getElementById('setNoteDetail').value,
    notifyNotes: document.getElementById('setNotifyNotes').checked,
    notifyMarks: document.getElementById('setNotifyMarks').checked,
    notifyClass: document.getElementById('setNotifyClass').checked,
    textSize: ['small', 'medium', 'large'].includes(document.getElementById('setTextSize').value) ? document.getElementById('setTextSize').value : 'medium'
  };
  applyPrefs();
  saveState(); closeModal('settingsModal');
  flash('Settings saved!');
}
async function resetAllData() {
  if (!(await askConfirm('Erase all PulseGPA progress, notes and settings? This also removes the cloud copy.'))) return;
  try { localStorage.removeItem('pulsegpa_v2'); } catch {}
  idbDel('state').catch(() => {});
  clearTimeout(dbTimer); dbDirty = false;
  if (cloudUser && dbLive) await apiCall('state', 'DELETE').catch(() => {});
  state = clone(defaultState);
  closeModal('settingsModal');
  populateSelects(); updateDashboard(); renderCourses(); renderNotebook(); updateTimerUI();
  // Back to the start: the sign-in page, where the student enters their details and registers courses again.
  openGate('signin');
}
function closeModal(id) {
  document.getElementById(id).style.display = 'none';
  if (id === 'courseModal') openCode = null;
}

/* ---------- selects & boot ---------- */
function populateSelects() {
  applyPrefs();
  const opts = myCourses().map(c => `<option value="${c.code}">${c.code} — ${esc(c.title)}</option>`).join('');
  document.getElementById('aiCourseSelect').innerHTML = opts;
  document.getElementById('slotCourse').innerHTML = opts;
  document.getElementById('slotDay').innerHTML = DAYS.map(d => `<option value="${d}">${d}</option>`).join('');
  document.getElementById('activeWeekSelect').innerHTML = Array.from({ length: 14 }, (_, i) =>
    `<option value="${i + 1}" ${state.activeWeek === i + 1 ? 'selected' : ''}>Week ${i + 1}</option>`
  ).join('');
  renderLevelFilters();
}

populateSelects();
updateDashboard();
renderCourses();
renderTimetable();
renderNotebook();
updateTimerUI();
setInterval(() => { updateTimerUI(); updateNavBadges(); }, 1000);
updateNavBadges();
window.addEventListener('resize', moveNavIndicator);
requestAnimationFrame(moveNavIndicator);

/* ---------- dynamic nav: sliding indicator + live badges ---------- */
function moveNavIndicator() {
  const nav = document.querySelector('.bottom-nav');
  const ind = nav && nav.querySelector('.nav-indicator');
  const act = nav && nav.querySelector('.nav-btn.active');
  if (!ind || !act) return;
  const n = nav.getBoundingClientRect(), r = act.getBoundingClientRect();
  ind.style.setProperty('--ind-w', r.width + 'px');
  ind.style.setProperty('--ind-x', (r.left - n.left - nav.clientLeft) + 'px');
}
/* Press and hold a nav icon, then slide across the bar to open each page as the finger passes it. */
let navSuppressClick = false;
(function navSlide() {
  const nav = document.querySelector('.bottom-nav');
  if (!nav) return;
  let press = null;
  nav.addEventListener('pointerdown', e => {
    const btn = e.target.closest && e.target.closest('.nav-btn');
    if (!btn) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false, dragged: false, last: btn.dataset.tab, timer: null };
    press.timer = setTimeout(() => { if (press) press.active = true; }, 160);
  });
  nav.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id) return;
    const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
    if (!press.active && dx > 8 && dx > dy) { press.active = true; }
    if (!press.active) return;
    if (dx > 6 || dy > 6) press.dragged = true;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const btn = under && under.closest && under.closest('.nav-btn');
    if (btn && btn.dataset.tab && btn.dataset.tab !== press.last) {
      press.last = btn.dataset.tab;
      switchTab(press.last);
      if (navigator.vibrate) navigator.vibrate(5);
    }
  });
  const finish = e => {
    if (!press || e.pointerId !== press.id) return;
    clearTimeout(press.timer);
    if (press.dragged) navSuppressClick = true;
    press = null;
  };
  nav.addEventListener('pointerup', finish);
  nav.addEventListener('pointercancel', finish);
  /* After a slide, the release must not also trigger the button it ended on. */
  nav.addEventListener('click', e => {
    if (!navSuppressClick) return;
    navSuppressClick = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
})();

function setNavBadge(tab, val, dot) {
  const b = document.querySelector(`.nav-btn[data-tab="${tab}"]`);
  if (!b) return;
  let el = b.querySelector('.nb-badge');
  if (!val && val !== 0) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('i'); el.className = 'nb-badge'; b.appendChild(el); }
  el.classList.toggle('nb-dot', !!dot);
  el.textContent = dot ? '' : val;
}
function updateNavBadges() {
  const carry = myCourses().filter(c => isCarryover(c.code)).length;
  setNavBadge('courses', carry > 0 ? carry : null);
}

/* ---------- Classroom: a study chat that picks up the topic and notes you are on ---------- */
/* One current topic for the whole app. Choosing it anywhere (Note Studio, Classroom,
   a timetable slot, a course) sets it everywhere, and it is added to the Classroom list. */
function setCurrentTopic(code, topic) {
  if (!code || !findCourse(code)) return;
  state.cls.code = code;
  state.cls.topic = topic || '';
  if (topic) {
    state.topics[code] = state.topics[code] || [];
    if (!state.topics[code].includes(topic)) state.topics[code].push(topic);
  }
  const ac = document.getElementById('aiCourseSelect'), ai = document.getElementById('aiTopicInput');
  if (ac) ac.value = code;
  if (ai) ai.value = topic || '';
  saveState();
}
function syncTopicFromNote() {
  setCurrentTopic(document.getElementById('aiCourseSelect').value, document.getElementById('aiTopicInput').value.trim());
}

/* ---------- boot-time data safety ---------- */
(async () => {
  try {
    if (!localStorage.getItem('pulsegpa_v2')) {
      const saved = await idbGet('state');
      if (saved) { localStorage.setItem('pulsegpa_v2', JSON.stringify(saved)); location.reload(); return; }
    }
  } catch (e) { /* IndexedDB unavailable: nothing to recover */ }
})();
let storageProtected = false;
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().then(ok => { storageProtected = ok; }).catch(() => {});
}
if (!sessionStorage.getItem('pulsegpa_reminded') && Object.keys(state.progress).length + state.notes.length > 0 &&
    (!state.lastBackup || Date.now() - state.lastBackup > 7 * 864e5)) {
  sessionStorage.setItem('pulsegpa_reminded', '1');
  setTimeout(() => flash('Tip: back up your data in Settings'), 1500);
}
initCloudSync().catch(() => {});

/* Offline support and home-screen install (guarded: not every host allows service workers). */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  /* When a newer app version takes over from an older cached one, reload once so the phone runs the new code. */
  const hadWorker = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadWorker && !reloaded) { reloaded = true; location.reload(); }
  });
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* ignore */ }
}
window.__pgBooted = true;

/* If the app fails to start, show a clear message with a reload button instead of a blank screen. */
function showStartError() {
  if (window.__pgBooted || document.getElementById('startError')) return;
  const box = document.createElement('div');
  box.id = 'startError';
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:90px;z-index:999;padding:14px 16px;border-radius:16px;background:#1d2a28;color:#e8f4f1;border:1px solid rgba(79,184,168,.35);font:600 14px system-ui,sans-serif;display:flex;gap:12px;align-items:center;justify-content:space-between;';
  const msg = document.createElement('span');
  msg.textContent = 'PulseGPA did not finish loading.';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Reload';
  btn.style.cssText = 'padding:8px 14px;border-radius:10px;border:0;background:#4fb8a8;color:#06201c;font-weight:700;cursor:pointer;';
  btn.onclick = () => location.reload();
  box.append(msg, btn);
  document.body.appendChild(box);
}
window.addEventListener('error', showStartError);
window.addEventListener('unhandledrejection', showStartError);


/* ---------- Phone notifications (Web Push) ----------
   The device keeps its own push subscription in localStorage (never in backups).
   /api/push sends an alert to that subscription only. */
const PUSH_API = '/api/push';
const PUSH_PUBLIC_KEY = 'BICZ-eLKqCEP3zK2jpVYvZOFyV-0d8Efnipc6Aq3cdyrG5vG1WppFsNvu4SUKW7JVQAz-mKczQOWdMixB4IKA3g';
function urlB64ToBytes(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const raw = atob((str + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && /^https?:$/.test(location.protocol);
}
function savedPushSub() {
  try { return JSON.parse(localStorage.getItem('pulsegpa_push') || 'null'); } catch { return null; }
}
function renderNotifStatus() {
  const sw = document.getElementById('setPhoneNotify');
  if (!sw) return;
  sw.checked = pushSupported() && !!savedPushSub();
  sw.disabled = !pushSupported();
}
function togglePhoneNotify(sw) {
  const turnOn = sw.checked;
  (turnOn ? enableNotifications() : disableNotifications()).finally(renderNotifStatus);
}
async function enableNotifications() {
  if (!pushSupported()) return flash('Open PulseGPA from its web address to turn on notifications.');
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return flash('Notifications are blocked. Allow them in your browser or phone settings.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToBytes(PUSH_PUBLIC_KEY) });
    localStorage.setItem('pulsegpa_push', JSON.stringify(sub.toJSON()));
    saveSubToServer(sub.toJSON());
    flash('Notifications are on for this device');
  } catch (e) {
    flash('Could not turn on notifications. Try again.');
  }
  renderNotifStatus();
}
async function disableNotifications() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (e) { /* nothing to unsubscribe */ }
  localStorage.removeItem('pulsegpa_push');
  flash('Notifications are off');
  renderNotifStatus();
}
function notifySelf(title, body) {
  const sub = savedPushSub();
  if (!sub || !sub.endpoint) return;
  fetch(PUSH_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub, title, body })
  }).then(r => { if (r.status === 404 || r.status === 410) localStorage.removeItem('pulsegpa_push'); })
    .catch(() => {});
}
/* Alert for the server to send when this work finishes, or null if the device or settings do not allow it. */
function pushFor(title, body, pref) {
  const sub = savedPushSub();
  if (!sub || !sub.endpoint) return null;
  if (pref && prefsNow()[pref] === false) return null;
  return { subscription: sub, title, body };
}


/* Stop the blue text-selection box and the Copy / Share menu on press-and-hold.
   Text boxes keep normal behaviour. */
document.addEventListener('selectstart', e => {
  const t = e.target;
  if (!(t && t.closest && t.closest('input, textarea, [contenteditable="true"]'))) e.preventDefault();
});
document.addEventListener('contextmenu', e => {
  const t = e.target;
  if (!(t && t.closest && t.closest('input, textarea'))) e.preventDefault();
});


/* ---------- Topic -> AI notes -> Notebook ---------- */
/* ---------- notes: full study notes, saved automatically under their course ---------- */
const NOTE_STYLES = {
  standard: 'Write a complete, well-structured explanation that a student can study from alone.',
  simple: 'Explain in plain, everyday language, as to a first-year student, and give a simple analogy for each subtopic.',
  summary: 'Keep each explanation concise, but still define every term and state the key reasoning.',
  qa: 'Write each subtopic as a clear explanation, and make its example a likely exam question with a full model answer.'
};
const NOTE_DETAIL = {
  standard: 'Use 4 sections. Each section has 2 subtopics.',
  indepth: 'Use 5 sections. Each section has 2 to 3 subtopics.'
};
function noteDetailNow() { return NOTE_DETAIL[prefsNow().noteDetail] ? prefsNow().noteDetail : 'standard'; }

async function buildNote(code, topic, style, image) {
  const course = findCourse(code);
  const label = course ? `${course.code} "${course.title}" (${course.level} Level, B.Tech. Cybersecurity, Nigerian university)` : (image ? 'not yet known' : code);
  const codeList = (myCourses() || []).map(c => c.code).join(', ');
  const courseLine = image && !course ? `\nAlso set "course" to the code of the course this page belongs to, chosen only from: ${codeList}. Use an empty string if none of them fits.` : '';
  const photoLine = image ? `The student photographed their notes or a page for this topic. Read the photo carefully, use what it says as the source, and write the complete study note from it, adding whatever is needed for a full explanation.\n` : '';
  const prompt = `${photoLine}You are writing the complete study note a lecturer would give a student. Course: ${label}. Topic: "${topic}".
${NOTE_STYLES[style] || NOTE_STYLES.standard}
Requirements:
- Cover the topic fully. Order the sections from basics to advanced, so each one builds on the last.
- Each subtopic "explanation" must be 2 to 3 clear sentences: what the idea is and why it matters.
- Define every technical term the first time it appears.
- Each subtopic gives 2 "keyPoints" (short statements) and one short "example" of one or two sentences.
- "diagram" on a subtopic: a short plain-text diagram made from characters (boxes with + - |, arrows with > or v) when the idea has parts that relate to each other; otherwise an empty string.
- "keyTerms": 4 important terms, each with a short meaning.
- "reviewQuestions": 3 questions a student can answer from this note.
${NOTE_DETAIL[noteDetailNow()]}
${courseLine}
Return only JSON in exactly this shape: {"title": string, "overview": string, "sections": [{"heading": string, "explanation": string, "subtopics": [{"heading": string, "explanation": string, "keyPoints": [string], "example": string, "diagram": string}]}], "keyTerms": [{"term": string, "meaning": string}], "reviewQuestions": [string]}
Plain English. No markdown symbols, no references, no URLs.`;
  const data = await callGemini(prompt, true, pushFor('Your notes are ready', `${topic} (${code}) is saved in your Notebook.`, 'notifyNotes'), false, image || null);
  const note = sanitizeNote(data, topic);
  if (image && !course) note._course = String((data && data.course) || '').trim().toUpperCase();
  return note;
}
function sanitizeNote(data, topic) {
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const arr = v => (Array.isArray(v) ? v : []);
  const sections = arr(data && data.sections).filter(s => s && s.heading).slice(0, 10).map(s => ({
    heading: str(s.heading, 160),
    explanation: str(s.explanation, 2000),
    subtopics: arr(s.subtopics).filter(t => t && t.heading).slice(0, 8).map(t => ({
      heading: str(t.heading, 160),
      explanation: str(t.explanation, 2500),
      keyPoints: arr(t.keyPoints).map(k => str(k, 400)).filter(Boolean).slice(0, 8),
      example: str(t.example, 1200),
      diagram: str(t.diagram, 1500)
    }))
  })).filter(s => s.subtopics.length || s.explanation);
  if (!sections.length) throw new Error('invalid_json');
  const keyTerms = arr(data.keyTerms).filter(k => k && k.term).slice(0, 20).map(k => ({ term: str(k.term, 120), meaning: str(k.meaning, 500) }));
  const reviewQuestions = arr(data.reviewQuestions).map(q => str(q, 300)).filter(Boolean).slice(0, 12);
  return { title: str(data.title, 160) || topic, overview: str(data.overview, 1500), sections, keyTerms, reviewQuestions };
}
function noteToText(n) {
  const out = [n.title || n.topic];
  if (n.overview) out.push('', n.overview);
  (n.sections || []).forEach((sec, i) => {
    out.push('', (i + 1) + '. ' + sec.heading);
    if (sec.explanation) out.push(sec.explanation);
    (sec.points || []).forEach(p => out.push('- ' + p));
    (sec.subtopics || []).forEach(t => {
      out.push('', t.heading);
      if (t.explanation) out.push(t.explanation);
      (t.keyPoints || []).forEach(k => out.push('- ' + k));
      if (t.example) out.push('Example: ' + t.example);
    });
  });
  if (n.keyTerms && n.keyTerms.length) { out.push('', 'Key terms'); n.keyTerms.forEach(k => out.push(k.term + ': ' + k.meaning)); }
  if (n.reviewQuestions && n.reviewQuestions.length) { out.push('', 'Questions to test yourself'); n.reviewQuestions.forEach((q, i) => out.push((i + 1) + '. ' + q)); }
  return out.join('\n');
}
/* Every generated note is saved at once, with its course, topic and the time it was saved. */
function saveNote(code, topic, note) {
  const now = Date.now();
  const n = Object.assign({ id: now, code, topic, savedAt: now, date: new Date(now).toLocaleDateString('en-GB') }, note);
  n.body = noteToText(n);
  state.notes.unshift(n);
  saveState();
  return n;
}
function noteTime(n) {
  return new Date(n.savedAt || n.id).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
/* Every saved or generated note is laid out as a PDF-style page (same look as the lecture). */
function noteHtml(n) {
  const c = findCourse(n.code) || { code: n.code || '', title: n.code || '' };
  let when = '';
  try { when = noteTime(n); } catch (e) { when = ''; }
  const head = `<header class="doc-head"><div class="doc-kicker">${esc(c.code)}${c.title && c.title !== c.code ? ' · ' + esc(c.title) : ''}</div><h1>${esc(n.title || n.topic || 'Study note')}</h1><div class="doc-meta">${esc(when)}</div></header>`;
  if (!Array.isArray(n.sections) || !n.sections.length) {
    return `<article class="doc-page">${head}<section class="doc-sec"><p style="white-space:pre-wrap">${esc(n.body || '')}</p></section><footer class="doc-foot">Pulse GPA · ${esc(c.code)} · Study notes</footer></article>`;
  }
  const parts = [];
  if (n.overview) parts.push(`<p class="doc-lead">${esc(n.overview)}</p>`);
  n.sections.forEach((sec, i) => {
    let s = `<section class="doc-sec"><h2>${i + 1}. ${esc(sec.heading)}</h2>`;
    if (sec.explanation) s += `<p>${esc(sec.explanation)}</p>`;
    if (sec.points && sec.points.length) s += `<ul>${sec.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`;
    (sec.subtopics || []).forEach((t, j) => {
      s += `<h3>${i + 1}.${j + 1} ${esc(t.heading)}</h3>`;
      if (t.explanation) s += `<p>${esc(t.explanation)}</p>`;
      if (t.keyPoints && t.keyPoints.length) s += `<ul>${t.keyPoints.map(k => `<li>${esc(k)}</li>`).join('')}</ul>`;
      if (t.diagram) s += `<pre class="doc-diagram">${esc(t.diagram)}</pre>`;
      if (t.example) s += `<blockquote class="doc-ex"><strong>Worked example.</strong> ${esc(t.example)}</blockquote>`;
    });
    parts.push(s + '</section>');
  });
  if (n.keyTerms && n.keyTerms.length) parts.push(`<section class="doc-sec"><h2>Key terms</h2><dl class="doc-terms">${n.keyTerms.map(k => `<dt>${esc(k.term)}</dt><dd>${esc(k.meaning)}</dd>`).join('')}</dl></section>`);
  return `<article class="doc-page">${head}${parts.join('')}<footer class="doc-foot">Pulse GPA · ${esc(c.code)} · Study notes</footer></article>`;
}
/* Asking about a note now opens the note page, where the question box is. */
function askAboutNote(id) { openNote(id); }

async function generateAiNote() {
  const code = document.getElementById('aiCourseSelect').value;
  const topic = document.getElementById('aiTopicInput').value.trim();
  const style = document.getElementById('aiStyleSelect').value;
  if (!topic) return flash('Enter a topic first.');
  const btn = document.getElementById('btnGenerateNote');
  const original = btn.innerHTML;
  btn.textContent = 'Writing your note…';
  btn.disabled = true;
  try {
    const note = await buildNote(code, topic, style);
    const saved = saveNote(code, topic, note);
    setCurrentTopic(code, topic);
    document.getElementById('aiOutputBody').innerHTML = noteHtml(saved);
    document.getElementById('aiOutputCard').style.display = 'block';
    updateDashboard();
    flash('Saved to ' + code + ' in your Notebook');
  } catch (err) {
    flash(aiError(err));
  } finally {
    btn.innerHTML = original;
    btn.disabled = false;
  }
}
function copyAiDraft() {
  const text = document.getElementById('aiOutputBody').innerText;
  navigator.clipboard.writeText(text);
  flash('Copied!');
}

/* Notes are kept in course boxes: one box per course, with the course name in bold.
   Tap a box for that course's notes; tap a note to read it and ask about it. */
/* Scan notes: photograph a page, choose its course and topic, and the notes are written from the photo and saved. */
function scanNotesPick() { document.getElementById('scanCam').click(); }
async function scanNotesPicked(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  let photo;
  try { photo = await shrinkPhoto(file); } catch (e) { return flash('Could not read that photo. Try again.'); }
  const ok = await showPopup('Scanned page', `<img src="${photo.preview}" alt="Scanned page" style="width:100%;border-radius:10px;margin-bottom:10px;"><p class="muted small">PulseGPA will read the page and add it to your notes.</p>`, 'Add to notes', 'Cancel');
  if (ok !== 'ok') return;
  flash('Reading your page. It will be added to your notes when ready.');
  try {
    const note = await buildNote('', 'the photographed page', 'standard', photo);
    const suggested = note._course || '';
    delete note._course;
    let code = findCourse(suggested) ? suggested : '';
    let name = note.title || 'Scanned notes';
    if (!code) {
      const nm = await askText('What would you like to name this?');
      if (nm === null) return flash('Note not saved.');
      name = String(nm).trim() || name;
      const first = (myCourses()[0] || {}).code || 'CYB201';
      const codeIn = String((await askText('What course are you naming this under? Type its code, for example ' + first)) || '').trim().toUpperCase();
      if (!codeIn) return flash('Note not saved. Choose a course to save it under.');
      if (!findCourse(codeIn)) return flash(codeIn + ' is not in your course list.');
      code = codeIn;
    }
    const n = saveNote(code, name, note);
    saveState(); renderNotebook();
    openNote(n.id);
  } catch (err) { flash(aiError(err)); }
}
function renderNotebook() {
  const q = (document.getElementById('noteSearch').value || '').toLowerCase();
  const list = state.notes.filter(n => [n.topic, n.title, n.body, n.code].some(v => String(v || '').toLowerCase().includes(q)));
  const el = document.getElementById('notebookList');
  el.onclick = e => {
    const cube = e.target.closest('[data-code]');
    if (cube) openCourseNotes(cube.dataset.code);
  };
  if (!state.notes.length) { el.innerHTML = '<div class="glass muted">No saved notes yet. Generate one in Note Studio or in a class and it is saved here, in a box for its course.</div>'; return; }
  if (!list.length) { el.innerHTML = '<div class="glass muted">No notes match your search.</div>'; return; }
  const groups = new Map();
  list.forEach(n => { if (!groups.has(n.code)) groups.set(n.code, []); groups.get(n.code).push(n); });
  el.innerHTML = '<div class="nb-cubes">' + Array.from(groups.entries()).map(([code, notes]) => {
    const course = findCourse(code);
    const title = course ? course.title : 'General notes';
    const count = notes.length + ' note' + (notes.length === 1 ? '' : 's');
    return `<button class="nb-cube" type="button" data-code="${esc(code)}"><span class="nb-cube-code">${esc(code || 'GENERAL')}</span><strong class="nb-cube-title">${esc(title)}</strong><small class="muted">${count} · latest: ${esc(notes[0].topic)}</small></button>`;
  }).join('') + '</div>';
}

async function generateTopicNotes() {
  const code = state.cls.code;
  const course = findCourse(code);
  const topic = state.cls.topic;
  if (!course || !topic) return flash('Pick a topic first');
  const btn = document.getElementById('btnClsNotes');
  btn.disabled = true; btn.textContent = 'Writing…';
  try {
    const note = await buildNote(code, topic, 'standard');
    saveNote(code, topic, note);
    updateDashboard();
    flash('Notes saved under ' + code);
    switchTab('notebook');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    flash(aiError(e));
  } finally {
    btn.disabled = false; btn.textContent = 'Generate notes';
  }
}

/* ---------- live class check (Lagos time) ---------- */
function lagosNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = t => (parts.find(p => p.type === t) || {}).value || '';
  const wd = get('weekday').slice(0, 3).toLowerCase();
  return { day: DAYS.find(d => d.toLowerCase() === wd) || DAYS[0], hhmm: get('hour').padStart(2, '0') + ':' + get('minute').padStart(2, '0') };
}
function liveSlot() {
  const now = lagosNow();
  return state.timetable.filter(s => s.day === now.day && now.hhmm >= s.start && now.hhmm < s.end)[0] || null;
}

/* ---------- Pulse GPA AI: a lecturer you can ask at any time (no class needed) ---------- */
const ASK_MAX = 40;
const ASK_PERSONA = 'You are PulseGPA AI, the strict lecturer of a Cybersecurity student at the Federal University of Technology, Ikot Abasi, Nigeria. Teach properly: define terms, give concrete examples, and correct every wrong statement plainly. Do not flatter, do not praise effort, and do not use pet names, titles, emojis or closing pleasantries. Give as much detail as the question needs and no more. Do not claim to see the student\'s notes, results or files. ' +
  'Carry out what the student asks. If they ask you to answer a question or tell them the answer, give the answer directly with a short reason, and do not ask them a question back. If they say they do not know, answer it. Only ask the student a question when they are learning and did not ask for the answer. ' +
  'Strict mode: when the current mode is strict, give no hints; mark each answer right or wrong with the reason and a mark out of 10. Relax mode: teach normally with examples. If the student says move forward, teach the next point after the last one you taught. ' +
  'When you give the student questions to answer, put them between the lines [[PAPER]] and [[/PAPER]]: one question per line starting Q1, Q2 and so on, and each option on its own line starting A, B, C or D. Use that block only for questions. Write everything else as plain text with no markdown symbols.';
let askBusy = false;
let askPhoto = null; // a photo waiting to be sent: { mime, data, preview }
function askHistory() { return Array.isArray(state.askChat) ? state.askChat : []; }
function openAskAI() {
  document.getElementById('askAI').hidden = false;
  renderAskLog(); renderAskSuggest(); renderAskPhoto();
  setTimeout(() => document.getElementById('askInput').focus(), 150);
}
function closeAskAI() { document.getElementById('askAI').hidden = true; }
function renderAskSuggest() {
  const box = document.getElementById('askSuggest');
  const qs = ['What should I study first today?', 'Explain the main idea of my next lecture', 'Give me three quick practice questions'];
  const list = askHistory().length ? [] : qs;
  box.innerHTML = list.map(q => '<button class="chip" type="button">' + esc(q) + '</button>').join('');
}
/* Turns the model's text into safe HTML: bold and italics become real formatting, no stray asterisks or hashes. */
function fmtAi(text) {
  const parts = String(text || '').split(/\[\[PAPER\]\]([\s\S]*?)\[\[\/PAPER\]\]/);
  return parts.map((p, i) => (i % 2 ? paperHtml(p) : fmtPlain(p))).join('');
}
function fmtPlain(text) {
  let s = esc(String(text || ''));
  s = s.replace(/^#{1,6}\s*(.+)$/gm, '<strong>$1</strong>');
  s = s.replace(/^\s*[*-]\s+/gm, '• ');
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+?)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,:;!?]|$)/g, '$1<em>$2</em>');
  s = s.replace(/\*/g, '');
  return s.replace(/\n/g, '<br>');
}
/* Questions from the AI are set out like a printed question paper, so each one is easy to read. */
function paperHtml(body) {
  const rows = String(body).split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const e = esc(l);
    if (/^Q\d+[.)]?\s/i.test(l)) return '<p class="paper-q">' + e.replace(/^(Q\d+[.)]?)/i, '<strong>$1</strong>') + '</p>';
    if (/^[A-D][.)]\s/.test(l)) return '<p class="paper-opt">' + e + '</p>';
    return '<p class="paper-text">' + e + '</p>';
  }).join('');
  return '<div class="paper">' + rows + '</div>';
}
function renderAskLog() {
  const log = document.getElementById('askLog');
  const hist = askHistory();
  const items = hist.length ? hist : [{ role: 'ai', text: "Hello, I'm Pulse GPA AI, your lecturer. Ask me about any course, topic or lecture, and I will explain it step by step." }];
  log.innerHTML = '';
  items.forEach(m => {
    const d = document.createElement('div');
    d.className = 'ask-msg ' + (m.role === 'user' ? 'user' : 'ai');
    if (m.role === 'user' || m.role === 'err') d.textContent = m.text; else d.innerHTML = fmtAi(m.text);
    log.appendChild(d);
  });
  log.scrollTop = log.scrollHeight;
}
function sendAskAI(e) {
  e.preventDefault();
  if (askBusy) return flash('Wait for the reply first');
  const input = document.getElementById('askInput');
  const q = input.value.trim();
  if (!q && !askPhoto) return;
  const photo = askPhoto ? { mime: askPhoto.mime, data: askPhoto.data } : null;
  askPhoto = null; renderAskPhoto();
  input.value = '';
  askSend(q, photo);
}
function askCamPick() { document.getElementById('askCam').click(); }
/* Makes a phone photo small enough to send: longest side 1280px, JPEG. */
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const sc = Math.min(1, 1280 / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * sc));
        cv.height = Math.max(1, Math.round(img.height * sc));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const full = cv.toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(url);
        resolve({ mime: 'image/jpeg', data: full.split(',')[1], preview: cv.toDataURL('image/jpeg', 0.4) });
      } catch (e) { reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('photo')); };
    img.src = url;
  });
}
async function askCamPicked(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try { askPhoto = await shrinkPhoto(file); renderAskPhoto(); }
  catch (e) { flash('Could not read that photo. Try again.'); }
}
function renderAskPhoto() {
  const box = document.getElementById('askPhoto');
  if (!box) return;
  if (!askPhoto) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = '<img src="' + askPhoto.preview + '" alt="Photo to read">' +
    '<span class="muted small">Photo ready. Type a question about it, or send it to turn it into notes.</span>' +
    '<button class="icon-btn" type="button" aria-label="Remove photo" onclick="askPhotoClear()">&times;</button>';
}
function askPhotoClear() { askPhoto = null; renderAskPhoto(); }
async function askSend(q, photo) {
  if (askBusy) return;
  q = String(q || '').trim();
  const cmd = q.toLowerCase().replace(/[.!?]+$/, '');
  if (cmd === 'strict') state.askMode = 'strict';
  else if (cmd === 'relax') state.askMode = 'normal';
  askBusy = true;
  const send = document.getElementById('askSend');
  send.disabled = true;
  const shown = (q || (photo ? 'Turn this photo into notes' : '')) + (photo && q ? ' (photo attached)' : '');
  state.askChat = askHistory().concat([{ role: 'user', text: shown }]).slice(-ASK_MAX);
  renderAskLog(); renderAskSuggest();
  const log = document.getElementById('askLog');
  const wait = document.createElement('div'); wait.className = 'ask-msg ai muted'; wait.textContent = 'Pulse GPA AI is typing…'; log.appendChild(wait); log.scrollTop = log.scrollHeight;
  const courses = myCourses().map(c => c.code + ' ' + c.title).join('; ') || 'no courses yet';
  const convo = askHistory().filter(m => m.role !== 'err').slice(-10).map(m => (m.role === 'user' ? 'Student: ' : 'Pulse GPA AI: ') + m.text).join('\n');
  const mode = state.askMode === 'strict' ? 'strict' : 'normal';
  const task = photo
    ? (q ? 'The student attached a photo. Read the text in it, then answer this question from it: "' + q + '".'
         : 'The student attached a photo. Read the text in it and turn it into clear study notes: a title, a short explanation of each idea, the key terms, and one pointed question for the student at the end.')
    : 'Reply to the student\'s last message.';
  const prompt = ASK_PERSONA + '\nCurrent mode: ' + mode + '.\nThe student is taking: ' + courses + '.\n\nConversation so far:\n' + convo + '\n\n' + askGreeting(!askHistory().some(m => m.role === 'ai')) + ' ' + task;
  let reply;
  try { reply = await callGemini(prompt, false, null, true, photo || null); state.askChat = askHistory().concat([{ role: 'ai', text: reply }]).slice(-ASK_MAX); }
  catch (err) { state.askChat = askHistory().concat([{ role: 'err', text: aiError(err) }]).slice(-ASK_MAX); }
  saveState();
  askBusy = false; send.disabled = false;
  renderAskLog();
}
function setupAskAI() {
  const sug = document.getElementById('askSuggest');
  if (sug) sug.addEventListener('click', e => { const b = e.target.closest('button'); if (b) askSend(b.textContent); });
  const input = document.getElementById('askInput');
  if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('askForm').requestSubmit(); } });
}
function startLiveWatch() {
  setupAskAI();
  renderHome();
  setTimeout(maybeSeasonToast, 800);
  updateNowBanner();
  setInterval(() => { updateNowBanner(); if (document.getElementById('timetableList')) renderTimetable(); }, 30000);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startLiveWatch); else startLiveWatch();

/* ---------- 14-week plan: every week, every topic, tests and exams marked ---------- */
const PLAN_WEEKS = 14;
const TEST_WEEK = 7;      // continuous assessment test (covers weeks 1 to 6)
const REVISION_WEEK = 13; // revision and problem solving
const EXAM_WEEK = 14;     // final examination week
function weekKind(w) {
  if (w === TEST_WEEK) return 'test';
  if (w === REVISION_WEEK) return 'revision';
  if (w === EXAM_WEEK) return 'exam';
  return 'lecture';
}
function weekPlan(code) {
  const c = findCourse(code) || { code, title: code };
  const own = state.topics[code] || [];
  const plan = [];
  let lectureNo = 0;
  for (let w = 1; w <= PLAN_WEEKS; w++) {
    const kind = weekKind(w);
    let title;
    if (kind === 'test') title = 'Continuous assessment test (topics of weeks 1 to 6)';
    else if (kind === 'revision') title = 'Revision and problem solving';
    else if (kind === 'exam') title = 'Final examination (all topics of the course)';
    else {
      lectureNo++;
      title = own[lectureNo - 1] || getDefaultTopic(c, w).replace(/^Week \d+: /, '').replace(/ \([^)]*\)$/, '');
    }
    plan.push({ week: w, kind, title });
  }
  return plan;
}
function weekPlanHtml() {
  const codes = [...new Set(state.timetable.map(s => s.code))];
  const courses = codes.length ? codes.map(findCourse).filter(Boolean) : myCourses();
  if (!courses.length) return '<div class="glass muted">Build your timetable first. Your 14-week plan appears here.</div>';
  return courses.map(c => {
    const slots = state.timetable.filter(s => s.code === c.code).sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
    const when = slots.length ? slots.map(s => s.day + ' ' + s.start + '–' + s.end).join(', ') : 'Not on your timetable yet';
    const rows = weekPlan(c.code).map(w => {
      const tag = w.kind === 'test' ? '<span class="badge" style="color:var(--amber)">TEST</span>'
        : w.kind === 'exam' ? '<span class="badge badge-crimson">EXAM</span>'
        : w.kind === 'revision' ? '<span class="badge">REVISION</span>' : '';
      return `<div class="week-row ${w.kind}"><span class="week-no">W${w.week}</span><div><div class="small">${esc(w.title)}</div>${w.kind === 'lecture' ? `<div class="muted small">${esc(when)}</div>` : ''}</div>${tag}</div>`;
    }).join('');
    return `<div class="glass" style="margin-bottom:12px;"><div class="course-title">${esc(c.code)} — ${esc(c.title)}</div><div class="muted small" style="margin-bottom:6px;">${c.level}L · ${c.sem} semester</div>${rows}</div>`;
  }).join('');
}

/* ---------- Study room: learn on your own any time ---------- */
let roomQa = [];
function roomQaHtml() {
  return roomQa.map(m => '<div class="ask-msg ' + (m.role === 'user' ? 'user' : 'ai') + '">' + esc(m.text) + '</div>').join('');
}
async function roomAsk(e) {
  e.preventDefault();
  const input = document.getElementById('roomQ');
  const q = (input.value || '').trim();
  if (!q) return;
  input.value = '';
  askSheetToggle('room', true);
  roomQa.push({ role: 'user', text: q });
  const sendBtn = document.getElementById('roomSend');
  if (sendBtn) sendBtn.disabled = true;
  const log = document.getElementById('roomQaLog');
  if (log) log.innerHTML = roomQaHtml() + '<div class="ask-msg ai muted">Pulse GPA AI is typing…</div>';
  const code = state.timer.code || '';
  const c = findCourse(code) || { code, title: code };
  const excerpt = (lecScript || '').slice(0, 3500);
  const prompt = ASK_PERSONA + '\nThe student is in a self-study room for ' + c.code + ' ' + c.title + ', lesson "' + (state.timer.topic || '') + '". Lesson notes (excerpt): ' + excerpt + '\n\nStudent question: ' + q + '\n\n' + askGreeting(!roomQa.some(m => m.role === 'ai'));
  try { roomQa.push({ role: 'ai', text: await callGemini(prompt, false, null, true) }); }
  catch (err) { roomQa.push({ role: 'ai', text: aiError(err) }); }
  if (sendBtn) sendBtn.disabled = false;
  const now = document.getElementById('roomQaLog');
  if (now) { now.innerHTML = roomQaHtml(); now.scrollTop = now.scrollHeight; }
}

function openStudyPicker() {
  let el = document.getElementById('studyPick');
  if (!el) {
    el = document.createElement('div');
    el.id = 'studyPick'; el.className = 'test-lock';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.hidden = false;
  el.innerHTML = `<div class="test-wrap"><div class="test-head"><span class="badge badge-green">Study room</span><h2>What do you want to study?</h2>
    <p class="muted small">Study on your own, any time. Your timer runs, and your notes and questions open in one place. This does not move your class plan or add a session test.</p></div>
    <div class="study-list">${myCourses().map(c => `<button class="pick-course" type="button" onclick="studyPickCourse('${c.code}')"><b>${esc(c.code)}</b> ${esc(c.title)}</button>`).join('') || '<p class="muted">Add your courses first.</p>'}</div>
    <div class="test-foot"><button class="btn btn-ghost" type="button" onclick="document.getElementById('studyPick').hidden=true">Close</button></div></div>`;
}
function studyPickCourse(code) {
  const el = document.getElementById('studyPick');
  el.innerHTML = `<div class="test-wrap"><div class="test-head"><span class="badge badge-green">Study room</span><h2>${esc(code)}: choose a topic</h2>
    <p class="muted small">Pick any week from the 14-week plan.</p></div>
    <div class="study-list">${weekPlan(code).map(w => `<button class="pick-course" type="button" onclick="studyStart('${code}',${w.week})"><b>W${w.week}</b> ${esc(w.title)}</button>`).join('')}</div>
    <div class="test-foot"><button class="btn btn-ghost" type="button" onclick="openStudyPicker()">Back</button></div></div>`;
}
function studyStart(code, week) {
  const c = findCourse(code); if (!c) return;
  const title = weekPlan(code)[week - 1].title;
  document.getElementById('studyPick').hidden = true;
  startClass(code, 'Week ' + week + ': ' + title + ' (' + code + ')', 'self');
}

/* ---------- Greeting and seasonal cards (Lagos time) ---------- */
function lagosDate() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = t => Number((parts.find(p => p.type === t) || {}).value || 0);
  return { y: g('year'), m: g('month'), d: g('day') };
}
function easterDate(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return { m: Math.floor((h + l - 7 * m + 114) / 31), d: ((h + l - 7 * m + 114) % 31) + 1 };
}
// Islamic festival dates vary by moon sighting; these are close estimates for 2026 and 2027.
const ISLAMIC = { 2026: { ramadanStart: [2, 18], eidFitr: [3, 20], eidAdha: [5, 27] }, 2027: { ramadanStart: [2, 8], eidFitr: [3, 10], eidAdha: [5, 16] } };
function seasonFor(now) {
  const { y, m, d } = now, md = m * 100 + d, first = firstName();
  const who = first ? ', ' + first : '';
  const near = (target, span) => { const t = target[0] * 100 + target[1]; return md >= t - span && md <= t + span; };
  if (m === 12 && d >= 10 && d <= 26) return { title: 'Merry Christmas', text: 'Wishing you a warm and restful Christmas' + who + '. Well done on the work you have put in this year.' };
  if ((m === 12 && d >= 27) || (m === 1 && d <= 3)) return { title: 'Happy New Year', text: 'A fresh start' + who + '. Plan your semester and let Pulse GPA keep you on track.' };
  const e = easterDate(y);
  if (md >= e.m * 100 + e.d - 2 && md <= e.m * 100 + e.d + 1) return { title: 'Happy Easter', text: 'Happy Easter' + who + '. Enjoy the break, and come back rested.' };
  const isl = ISLAMIC[y];
  if (isl) {
    const rs = isl.ramadanStart;
    if (md >= rs[0] * 100 + rs[1] && md < isl.eidFitr[0] * 100 + isl.eidFitr[1]) return { title: 'Ramadan Kareem', text: 'Ramadan Kareem' + who + '. May your study and prayers bring you peace.' };
    if (near(isl.eidFitr, 2)) return { title: 'Eid Mubarak', text: 'Eid Mubarak' + who + '. Wishing you joy and peace with your family.' };
    if (near(isl.eidAdha, 2)) return { title: 'Eid Mubarak', text: 'Eid Mubarak' + who + '. Wishing you a blessed celebration.' };
  }
  if (m === 2 && d === 14) return { title: 'Happy Valentine\'s Day', text: 'Spread a little love today' + who + '.' };
  if (m === 5 && d === 1) return { title: 'Happy Workers\' Day', text: 'Rest well today' + who + '.' };
  if (m === 6 && d === 12) return { title: 'Happy Democracy Day', text: 'Celebrating freedom and the work of our democracy' + who + '.' };
  if (m === 10 && d === 1) return { title: 'Happy Independence Day', text: 'Happy Independence Day' + who + '. Proud of where we have come from.' };
  return null;
}
function firstName() {
  const full = (cloudUser && cloudUser.name) || (state.profile && state.profile.name) || '';
  return full.trim().split(/\s+/)[0] || '';
}
function greetingText() {
  const h = Number(lagosNow().hhmm.slice(0, 2));
  const part = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Good night';
  const first = firstName();
  return first ? part + ', ' + first : part;
}
function renderHome() {
  const greet = document.getElementById('greetLine');
  if (greet) greet.textContent = greetingText();
  const hdr = document.querySelector('.app-header');
  if (!hdr) return;
  let home = document.getElementById('homeTop');
  if (!home) {
    home = document.createElement('section');
    home.id = 'homeTop'; home.className = 'home-top';
    hdr.insertAdjacentElement('afterend', home);
  }
  home.innerHTML = '';
  ensureNotifButton();
}

/* ---------- Activity: what you did, day by day, with pie charts ---------- */
const ACT_LABEL = { class: 'Class', self: 'Study room', note: 'Note', question: 'Question', test: 'Test', review: 'Review', check: 'Before-reading check' };
const PIE_COLORS = ['#d7263d', '#f59e0b', '#60a5fa', '#f472b6', '#a78bfa', '#34d399', '#fb7185', '#facc15'];
const DAILY_GOAL_MIN = 90;
let activityDay = '';
function logActivity(entry) {
  try {
    state.activity = state.activity || {};
    const k = lagosDateKey();
    (state.activity[k] = state.activity[k] || []).push(Object.assign({ at: Date.now() }, entry));
    const keys = Object.keys(state.activity).sort();
    while (keys.length > 120) delete state.activity[keys.shift()];
    saveState();
  } catch (e) { /* logging must never break the app */ }
}
function lagosDateKey() {
  const x = lagosDate();
  return x.y + '-' + String(x.m).padStart(2, '0') + '-' + String(x.d).padStart(2, '0');
}
function pieSvg(items) {
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!total) return '<div class="pie-empty muted small">Nothing recorded for this view yet.</div>';
  const r = 60, cx = 70, cy = 70;
  let a0 = -Math.PI / 2, paths = '';
  items.forEach((it, i) => {
    const color = PIE_COLORS[i % PIE_COLORS.length];
    const frac = it.value / total;
    if (items.length === 1) { paths += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + color + '"/>'; return; }
    const a1 = a0 + frac * 2 * Math.PI;
    const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    paths += '<path d="M' + cx + ',' + cy + ' L' + x0.toFixed(2) + ',' + y0.toFixed(2) + ' A' + r + ',' + r + ' 0 ' + (frac > 0.5 ? 1 : 0) + ' 1 ' + x1.toFixed(2) + ',' + y1.toFixed(2) + ' Z" fill="' + color + '"/>';
    a0 = a1;
  });
  const legend = items.map((it, i) => '<li><span class="swatch" style="background:' + PIE_COLORS[i % PIE_COLORS.length] + '"></span>' + esc(it.label) + ' <b>' + esc(it.display) + '</b></li>').join('');
  return '<div class="pie-wrap"><svg viewBox="0 0 140 140" class="pie" role="img" aria-label="Pie chart">' + paths + '</svg><ul class="pie-legend">' + legend + '</ul></div>';
}
function dayLabel(key) {
  if (key === lagosDateKey()) return 'Today';
  return new Date(key + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
function timeLabel(at) {
  return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });
}
function openActivity() {
  activityDay = activityDay || lagosDateKey();
  let el = document.getElementById('activityModal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'activityModal'; el.className = 'test-lock';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.hidden = false;
  renderActivity();
}
/* Date and time of an entry, in Lagos time. */
function stampLabel(at) {
  try { return new Date(at).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
}
/* Opens the topic's saved note; writes and saves it first if the topic has none yet. */
async function openTopicNote(code, topic) {
  const saved = state.notes.find(n => n.code === code && n.topic === topic);
  if (saved) { closeActivity(); return openNote(saved.id); }
  /* First time a topic is opened: a short check of what the student already knows comes first,
     while the note is being written in the background. Skipping the check still opens the note. */
  const key = priorKey(code, topic);
  const needCheck = !((state.priorChecks || {})[key]);
  flash('Writing your note…');
  const notePromise = buildNote(code, topic, 'standard');
  notePromise.catch(() => {});
  let check = null;
  if (needCheck) {
    try {
      const qs = await priorQuestions(code, topic);
      check = await priorCheckModal(topic, qs);
    } catch (e) { check = null; }
  }
  try {
    const note = await notePromise;
    if (check) {
      state.priorChecks = state.priorChecks || {};
      state.priorChecks[key] = { questions: check.questions, answers: check.answers, feedback: '', at: Date.now() };
      logActivity({ type: 'check', code, topic });
    }
    const s = saveNote(code, topic, note);
    scheduleReview(code, topic);
    saveState();
    closeActivity();
    openNote(s.id);
  } catch (err) { flash(aiError(err)); }
}
function closeActivity() { const el = document.getElementById('activityModal'); if (el) el.hidden = true; }
function setActivityDay(k) { activityDay = k; renderActivity(); }
function resumeTopic(code, topic) {
  if (state.timer.running) return flash('Finish the session that is running first.');
  closeActivity();
  startClass(code, topic, 'self');
}
function renderActivity() {
  const el = document.getElementById('activityModal');
  if (!el) return;
  const all = state.activity || {};
  const today = lagosDateKey();
  const days = Object.keys(all).sort().reverse().slice(0, 14);
  if (!days.includes(today)) days.unshift(today);
  const log = all[activityDay] || [];
  const timed = log.filter(e => e.type === 'class' || e.type === 'self');
  const mins = timed.reduce((s, e) => s + (e.mins || 0), 0);
  const byCourse = {};
  timed.forEach(e => { if (e.code) byCourse[e.code] = (byCourse[e.code] || 0) + (e.mins || 0); });
  const courseItems = Object.keys(byCourse).filter(c => byCourse[c] > 0).map(c => ({ label: c, value: byCourse[c], display: byCourse[c] + ' min' }));
  const counts = {};
  log.forEach(e => { counts[e.type] = (counts[e.type] || 0) + 1; });
  const mixItems = Object.keys(counts).map(t => ({ label: ACT_LABEL[t] || t, value: counts[t], display: counts[t] }));
  const pct = Math.min(100, Math.round((mins / DAILY_GOAL_MIN) * 100));
  const chips = days.map(k => '<button class="chip ' + (k === activityDay ? 'active' : '') + '" type="button" onclick="setActivityDay(\'' + k + '\')">' + esc(dayLabel(k)) + '</button>').join('');
  const dateTitle = new Date(activityDay + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const items = log.slice().sort((x, y) => x.at - y.at).map(e => {
    const c = findCourse(e.code);
    const what = e.type === 'question' ? e.topic : (e.code ? e.code + (c ? ' · ' + c.title : '') : '');
    const detail = e.type === 'question' ? '' : (e.topic || '');
    const open = (e.type === 'class' || e.type === 'self') && e.code && e.topic && activityDay === today
      ? '<button class="btn btn-ghost btn-sm" type="button" onclick="resumeTopic(\'' + e.code + '\',\'' + String(e.topic).replace(/'/g, "\\'") + '\')">Go back</button>' : '';
    const link = e.type !== 'question' && e.code && e.topic ? ' act-link' : '';
    const dataAttr = link ? ' data-topic-code="' + esc(e.code) + '" data-topic="' + esc(e.topic) + '"' : '';
    return '<div class="act-item' + link + '"' + dataAttr + '><span class="act-time">' + stampLabel(e.at) + '</span><div style="flex:1;min-width:0"><span class="badge">' + esc(ACT_LABEL[e.type] || e.type) + '</span>' +
      (e.mins ? ' <span class="muted small">' + e.mins + ' min</span>' : '') +
      '<div class="small" style="margin-top:4px;overflow-wrap:anywhere">' + esc(what) + '</div>' +
      (detail ? '<div class="muted small" style="overflow-wrap:anywhere">' + esc(detail) + '</div>' : '') +
      (open ? '<div style="margin-top:6px">' + open + '</div>' : '') + '</div></div>';
  }).join('');
  el.onclick = e => {
    if (e.target.closest('button')) return;
    const row = e.target.closest('[data-topic-code]');
    if (row) openTopicNote(row.dataset.topicCode, row.dataset.topic);
  };
  el.innerHTML = '<div class="test-wrap">' +
    '<div class="test-head"><div class="row-between"><span class="badge badge-green">Activity</span><button class="icon-btn" type="button" onclick="closeActivity()" aria-label="Close">&times;</button></div>' +
    '<h2>' + esc(dateTitle) + '</h2></div>' +
    '<div class="study-list" style="flex-direction:row;flex-wrap:wrap;max-height:none">' + chips + '</div>' +
    '<div class="glass" style="margin-top:12px"><div class="row-between small"><span>Study time</span><b>' + mins + ' of ' + DAILY_GOAL_MIN + ' min</b></div>' +
    '<div class="act-bar" style="margin-top:8px"><span style="width:' + pct + '%"></span></div></div>' +
    '<div class="glass" style="margin-top:12px"><div class="small"><b>Time by course</b></div>' + pieSvg(courseItems) + '</div>' +
    '<div class="glass" style="margin-top:12px"><div class="small"><b>What you did</b></div>' + pieSvg(mixItems) + '</div>' +
    '<div class="glass" style="margin-top:12px"><div class="small" style="margin-bottom:6px"><b>Topics handled</b></div>' +
    (items || '<p class="muted small">No activity on this day yet. Start a class or a study room to begin.</p>') + '</div>' +
    '</div>';
}

/* Record activity from the existing flows without changing how they work. */
const _saveNote = saveNote;
saveNote = function (code, topic, note) { logActivity({ type: 'note', code: code || '', topic: topic || '' }); return _saveNote(code, topic, note); };
const _askSend = askSend;
askSend = function (q, photo) { logActivity({ type: 'question', code: '', topic: (photo ? 'Photo: ' : '') + String(q || '').slice(0, 120) }); return _askSend(q, photo); };
const _roomAsk = roomAsk;
roomAsk = function (e) { logActivity({ type: 'question', code: (state.timer && state.timer.code) || '', topic: 'In study room: ' + ((state.timer && state.timer.topic) || '') }); return _roomAsk(e); };
const _submitSessionTest = submitSessionTest;
submitSessionTest = async function () {
  let code = ''; try { code = activeTestCode() || ''; } catch (e) {}
  const r = await _submitSessionTest.apply(this, arguments);
  logActivity({ type: 'test', code, topic: 'Session test marked' });
  return r;
};
const _submitFinalExam = submitFinalExam;
submitFinalExam = function () {
  let code = ''; try { code = activeTestCode() || ''; } catch (e) {}
  const r = _submitFinalExam.apply(this, arguments);
  logActivity({ type: 'test', code, topic: 'Final exam marked' });
  return r;
};

/* ---------- Notifications: a bell with a red dot until you have looked ---------- */
function addNotice(title, body) {
  try {
    state.notifs = state.notifs || [];
    state.notifs.unshift({ id: Date.now() + Math.random(), at: Date.now(), title: String(title).slice(0, 80), body: String(body || '').slice(0, 240), read: false });
    state.notifs = state.notifs.slice(0, 50);
    saveState(); renderNotifDot();
  } catch (e) { /* never break the app for a notice */ }
}
function unreadCount() { return (state.notifs || []).filter(n => !n.read).length; }
function renderNotifDot() { const dot = document.getElementById('notifDot'); if (dot) dot.hidden = unreadCount() === 0; }
function ensureNotifButton() {
  const acts = document.querySelector('.header-actions');
  if (!acts || document.getElementById('notifBtn')) return;
  const b = document.createElement('button');
  b.id = 'notifBtn'; b.className = 'icon-btn notif-btn'; b.type = 'button';
  b.title = 'Notifications'; b.setAttribute('aria-label', 'Notifications');
  b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg><span id="notifDot" class="notif-dot" hidden></span>';
  b.onclick = openNotifs;
  acts.insertBefore(b, acts.firstChild);
  renderNotifDot();
}
function openNotifs() {
  let el = document.getElementById('notifPanel');
  if (!el) {
    el = document.createElement('div');
    el.id = 'notifPanel'; el.className = 'test-lock';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.hidden = false;
  const list = state.notifs || [];
  el.innerHTML = '<div class="test-wrap"><div class="test-head"><div class="row-between"><span class="badge badge-green">Notifications</span><button class="icon-btn" type="button" onclick="closeNotifs()" aria-label="Close">&times;</button></div><h2>What is new</h2></div>' +
    (list.length ? list.map(n => '<div class="notif-item ' + (n.read ? '' : 'unread') + '"><div class="small"><b>' + esc(n.title) + '</b></div>' +
      (n.body ? '<div class="muted small">' + esc(n.body) + '</div>' : '') +
      '<div class="muted small">' + new Date(n.at).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '</div></div>').join('')
      : '<p class="muted small">No notifications yet.</p>') + '</div>';
}
function closeNotifs() {
  const el = document.getElementById('notifPanel'); if (el) el.hidden = true;
  (state.notifs || []).forEach(n => { n.read = true; });
  saveState(); renderNotifDot();
}
/* The seasonal greeting pops up for about ten seconds, once a day, and is kept in the bell list. */
function maybeSeasonToast() {
  const s = seasonFor(lagosDate());
  if (!s) return;
  const key = lagosDateKey() + '|' + s.title;
  if (state.seasonKey === key) return;
  state.seasonKey = key; saveState();
  addNotice(s.title, s.text);
}
/* Notices for the main events. */
const _stopAndLog = stopAndLogTimer;
stopAndLogTimer = function () {
  const wasRunning = state.timer && state.timer.running, code = state.timer && state.timer.code;
  const r = _stopAndLog.apply(this, arguments);
  if (wasRunning) addNotice('Session ended', (code || 'Session') + ' has been logged to today\'s activity.');
  return r;
};
const _saveNote3 = saveNote;
saveNote = function (code, topic, note) { addNotice('Notes ready', topic || 'Your lesson notes are ready.'); return _saveNote3(code, topic, note); };
const _submitSessionTest2 = submitSessionTest;
submitSessionTest = async function () { const r = await _submitSessionTest2.apply(this, arguments); addNotice('Test marked', 'Your session test has been marked. Open the course to see the result.'); return r; };

/* Coming back to a session that is still running: open exactly the same topic. */
async function goBackToClass() {
  const t = state.timer;
  if (!t || !t.running) return flash('No class is running.');
  const cached = state.notes.find(n => n.code === t.code && n.topic === t.topic && Array.isArray(n.sections) && n.sections.length);
  const last = getCourseProg(t.code).lastTopic || '';
  if (cached) return renderLecture(t.code, t.topic, cached, last);
  renderLecture(t.code, t.topic, null, last);
  try {
    const note = await buildNote(t.code, t.topic, 'standard');
    saveNote(t.code, t.topic, note);
    renderLecture(t.code, t.topic, note, last);
  } catch (err) { renderLecture(t.code, t.topic, null, last, aiError(err)); }
}
/* ---------- Classroom: class activities only. What is live, what is next, and what to prepare. ---------- */
let clsItems = [];
function clsSlots() {
  return (state.timetable || []).slice().sort((a, b) => (DAYS.indexOf(a.day) - DAYS.indexOf(b.day)) || a.start.localeCompare(b.start));
}
function clsItem(s, live) {
  clsItems.push({ id: s.id, code: s.code, topic: s.topic || nextLectureTopic(s.code) || '', live: !!live });
  return clsItems.length - 1;
}
let clsDoneList = [];
function clsOpenFinished(i) { const f = clsDoneList[i]; if (f && f.code) openTopicNote(f.code, f.topic); }
function clsEnter(i) { const it = clsItems[i]; if (it) startSlot(it.id); }
/* Missed classes: a timetable slot from today (already ended) or yesterday, with no attendance signed for that date. */
function dayDateStr(k) { const d = new Date(); d.setDate(d.getDate() - k); return d.toDateString(); }
function missedDateFor(s) {
  if (!s || !s.code) return null;
  const now = lagosNow(), todayIdx = DAYS.indexOf(now.day);
  for (let k = 0; k < 2; k++) {
    if (DAYS[(todayIdx - k + 7) % 7] !== s.day) continue;
    if (k === 0 && s.end > now.hhmm) return null;
    const ds = dayDateStr(k);
    return getCourseProg(s.code).attDates.includes(ds) ? null : ds;
  }
  return null;
}
function missedList() {
  const out = [];
  (state.timetable || []).forEach(s => { const ds = missedDateFor(s); if (ds) out.push({ slot: s, date: ds }); });
  return out;
}
/* Going back to a missed class: records it as attended for that date and opens its lesson to study. */
function makeUpClass(id, ds) {
  const s = (state.timetable || []).find(x => x.id === id);
  if (!s || !ds) return;
  if (state.timer && state.timer.running) return flash('Finish the class that is running first.');
  const topic = s.topic || nextLectureTopic(s.code);
  if (!topic) return flash('No topic is planned for this class yet.');
  state.makeUp = { id, code: s.code, topic, date: ds };
  saveState();
  startMakeUpNote();
}
/* Generates the lesson for the missed class. The class stays on the list until the student finishes or leaves. */
let makeUpRun = 0;
function startMakeUpNote() {
  const m = state.makeUp;
  if (!m) return;
  const run = ++makeUpRun;
  const saved = state.notes.find(n => n.code === m.code && n.topic === m.topic && Array.isArray(n.sections) && n.sections.length);
  if (saved) return renderMakeUp(saved, null);
  renderMakeUp(null, null);
  buildNote(m.code, m.topic, 'standard').then(note => {
    if (run !== makeUpRun || !state.makeUp) return;
    const n = saveNote(m.code, m.topic, note);
    saveState();
    renderMakeUp(n, null);
  }).catch(err => {
    if (run !== makeUpRun || !state.makeUp) return;
    renderMakeUp(null, aiError(err));
  });
}
function retryMakeUp() { startMakeUpNote(); }
function renderMakeUp(note, error) {
  const m = state.makeUp;
  if (!m) return;
  const el = openLectureShell();
  const c = findCourse(m.code) || { code: m.code, title: m.code };
  let body;
  if (note) body = noteHtml(note);
  else if (error) body = `<div class="test-q"><p class="r small">${esc(error)}</p><button class="btn btn-primary full" type="button" onclick="retryMakeUp()">Tap to retry</button></div>`;
  else body = '<div class="test-q"><strong>Generating your notes</strong><p class="muted small">This can take a few minutes. Please wait; the notes will appear here.</p></div>';
  el.innerHTML = `<div class="test-wrap">
    <div class="test-head"><span class="badge badge-crimson">Missed class · ${esc(m.date)}</span>
      <h2>${esc(c.code)} · ${esc(c.title)}</h2>
      <p class="small"><strong>Today:</strong> ${esc(m.topic)}</p></div>
    <div class="doc-wrap">${body}</div>
    <div class="lec-bottom"><div class="test-foot lec-foot" style="gap:8px;">
      <button class="btn btn-ghost" type="button" onclick="finishMakeUp()">Leave class</button>
      <button class="btn btn-primary" type="button" onclick="finishMakeUp()">Finish class</button>
    </div></div>
  </div>`;
}
/* Finishing or leaving a missed class records it as attended for its date, removes it from the list, and returns to the classroom. */
function finishMakeUp() {
  const m = state.makeUp;
  if (!m) return;
  makeUpRun++;
  state.makeUp = null;
  const p = getCourseProg(m.code);
  if (!p.attDates.includes(m.date)) p.attDates.push(m.date);
  quizState(m.code).sessionDue = true;
  logActivity({ type: 'class', code: m.code, topic: 'Went back to a missed class: ' + m.topic, mins: 0 });
  saveState();
  closeFullPage('lecture');
  switchTab('classroom');
  renderClassroom(); renderTimetable();
  flash('Back to class. ' + m.code + ' is recorded as attended.');
}
/* Closing the page any other way (the back button) also finishes the missed class. */
const _closeFullPageBase = closeFullPage;
closeFullPage = function (id) {
  const r = _closeFullPageBase.apply(this, arguments);
  if (id === 'lecture' && state.makeUp) finishMakeUp();
  return r;
};
function missedCardHtml(list) {
  if (!list.length) return '';
  return `<section class="cls-list"><div class="cls-list-title">Missed classes</div>${list.map(m => {
    const c = findCourse(m.slot.code) || { code: m.slot.code, title: m.slot.code };
    return `<div class="cls-row"><div class="cls-time"><strong>${esc(m.slot.start)}</strong><small>${esc(m.slot.day)}</small></div>
      <div class="cls-main"><div class="cls-course">${esc(c.code)} — ${esc(c.title)}</div><div class="muted small">You did not attend this class.</div><span class="badge badge-crimson">Missed</span></div>
      <div class="cls-act"><button class="btn btn-primary btn-sm" type="button" onclick="makeUpClass(${m.slot.id}, '${m.date}')">Go back to this class</button></div></div>`;
  }).join('')}</section>`;
}
function clsPrepare(i) {
  const it = clsItems[i];
  if (!it || !it.topic) return flash('No topic is planned for this class yet.');
  openTopicNote(it.code, it.topic);
}

/* ---------- Classroom: your courses, every topic readable as notes ---------- */
function clsRead(code, week) {
  const plan = weekPlan(code);
  const row = plan[week - 1];
  if (!row || row.kind !== 'lecture') return flash('This week is not a lecture topic.');
  openTopicNote(code, row.title);
}
function clsAddTopic(code) {
  const el = document.getElementById('clsNew_' + code);
  const v = el ? el.value.trim() : '';
  if (!v) return flash('Type a topic first');
  (state.topics[code] = state.topics[code] || []).push(v);
  saveState(); renderClassroom();
  flash('Topic added to ' + code);
}
function clsCoursesHtml() {
  const courses = myCourses();
  if (!courses.length) return '<div class="glass muted">Add your courses in Courses and they will show here.</div>';
  return courses.map(c => {
    const prog = getCourseProg(c.code);
    const plan = weekPlan(c.code);
    const lectures = plan.filter(p => p.kind === 'lecture');
    const topicRows = plan.map(p => {
      if (p.kind !== 'lecture') {
        const label = p.kind === 'test' ? 'Test' : p.kind === 'exam' ? 'Exam' : 'Revision';
        return '<div class="cls-topic cls-topic-special"><span class="cls-wk">W' + p.week + '</span><div class="cls-topic-main"><b>' + esc(p.title) + '</b><small class="muted">' + label + '</small></div></div>';
      }
      return '<div class="cls-topic"><span class="cls-wk">W' + p.week + '</span><div class="cls-topic-main"><b>' + esc(p.title) + '</b>' + outcomeLine(c.code, p.title) + '</div>' +
        '<button class="btn btn-primary btn-sm" type="button" onclick="clsRead(\'' + esc(c.code) + '\',' + p.week + ')">Read notes</button></div>';
    }).join('');
    return '<details class="cls-course-card glass">' +
      '<summary><span class="cls-course-code">' + esc(c.code) + '</span><span class="cls-course-title">' + esc(c.title) + '</span>' +
      '<small class="muted">' + lectures.length + ' topics</small></summary>' +
      '<div class="cls-course-body">' +
        '<p class="small"><strong>' + lectures.length + ' lecture topics</strong> · ' + (prog.lectureNo || 0) + ' classes done</p>' +
        courseExtrasHtml(c) + '<div class="cls-topics">' + topicRows + '</div>' +
        '<div class="cls-add"><input id="clsNew_' + esc(c.code) + '" class="input" type="text" placeholder="Add a topic, e.g. Network protocols" maxlength="120">' +
        '<button class="btn btn-ghost btn-sm" type="button" onclick="clsAddTopic(\'' + esc(c.code) + '\')">Add topic</button></div>' +
      '</div></details>';
  }).join('');
}

/* ---------- Study habits: spaced review, streak, weekly goal, prior check, worked examples ---------- */
const REVIEW_GAPS = [1, 3, 7];          // days: first review after reading, then after each review
const WEEK_GOALS = [150, 300, 450];     // minutes per 7 days
let clsReviewList = [];
function priorKey(code, topic) { return code + '|' + topic; }
function scheduleReview(code, topic) {
  state.reviews = state.reviews || [];
  if (state.reviews.some(r => r.code === code && r.topic === topic)) return;
  state.reviews.push({ code: code || '', topic: topic || '', stage: 0, due: Date.now() + REVIEW_GAPS[0] * 86400000 });
}
function dueReviews() {
  const now = Date.now();
  return (state.reviews || []).filter(r => r.due <= now).sort((a, b) => a.due - b.due);
}
function reviewCardHtml() {
  clsReviewList = dueReviews();
  const later = (state.reviews || []).length - clsReviewList.length;
  if (!clsReviewList.length) {
    return `<section class="cls-list review-card"><div class="cls-list-title">Review</div><div class="glass muted small">Nothing to review today. Each topic you read comes back here after 1, 3 and 7 days.${later ? ' ' + later + ' more coming up.' : ''}</div></section>`;
  }
  return `<section class="cls-list review-card"><div class="cls-list-title">Review today · ${clsReviewList.length}</div>${clsReviewList.map((r, i) => {
    const c = findCourse(r.code) || { code: r.code, title: r.code };
    return `<div class="cls-row review-row"><div class="cls-main"><div class="cls-course">${esc(r.topic)}</div><div class="muted small">${esc(c.code)} · review ${Math.min(r.stage + 1, REVIEW_GAPS.length)} of ${REVIEW_GAPS.length}</div></div>
      <div class="cls-act review-act"><button class="btn btn-ghost btn-sm" type="button" onclick="reviewOpen(${i})">Notes</button><button class="btn btn-primary btn-sm" type="button" onclick="reviewDone(${i})">Done</button></div></div>`;
  }).join('')}</section>`;
}
function reviewOpen(i) { const r = clsReviewList[i]; if (r) openTopicNote(r.code, r.topic); }
function reviewDone(i) {
  const r = clsReviewList[i];
  if (!r) return;
  const list = state.reviews || [];
  const cur = list.find(x => x.code === r.code && x.topic === r.topic);
  if (!cur) return;
  cur.stage += 1;
  if (cur.stage >= REVIEW_GAPS.length) state.reviews = list.filter(x => x !== cur);
  else cur.due = Date.now() + REVIEW_GAPS[cur.stage] * 86400000;
  logActivity({ type: 'review', code: r.code, topic: r.topic });
  saveState(); renderClassroom();
  flash('Review saved');
}
function dayKeyOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function studyStreak() {
  const days = new Set(Object.keys(state.activity || {}).filter(k => (state.activity[k] || []).length));
  const d = new Date(lagosDateKey() + 'T12:00:00');
  if (!days.has(dayKeyOf(d))) d.setDate(d.getDate() - 1);   // today not studied yet: count from yesterday
  let n = 0;
  while (days.has(dayKeyOf(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function weekMinutes() {
  const d = new Date(lagosDateKey() + 'T12:00:00');
  let mins = 0;
  for (let i = 0; i < 7; i++) {
    (((state.activity || {})[dayKeyOf(d)]) || []).forEach(e => { if (e.type === 'class' || e.type === 'self') mins += e.mins || 0; });
    d.setDate(d.getDate() - 1);
  }
  return mins;
}
function habitCardHtml() {
  const streak = studyStreak();
  const goal = WEEK_GOALS.includes(state.weekGoal) ? state.weekGoal : 300;
  const mins = weekMinutes();
  const pct = Math.min(100, Math.round((mins / goal) * 100));
  return `<section class="cls-list habit-card glass">
    <div class="habit-row"><div><span class="habit-num">${streak}</span><small class="muted">day streak</small></div>
      <div class="habit-goal"><div class="row-between small"><span>Last 7 days</span><b>${mins} of ${goal} min</b></div><div class="habit-bar"><span style="width:${pct}%"></span></div></div></div>
    <div class="habit-foot"><span class="muted small">${streak ? 'Study today to keep your streak.' : 'Study today to start a streak.'}</span>
      <label class="small muted">Weekly goal <select class="input habit-select" onchange="setWeekGoal(this.value)">${WEEK_GOALS.map(g => `<option value="${g}" ${g === goal ? 'selected' : ''}>${g} min</option>`).join('')}</select></label></div>
  </section>`;
}
function setWeekGoal(v) {
  const g = Number(v);
  if (!WEEK_GOALS.includes(g)) return;
  state.weekGoal = g; saveState(); renderClassroom();
}
async function priorQuestions(code, topic) {
  const c = findCourse(code) || { code, title: code };
  const prompt = `You are the lecturer for ${c.code} "${c.title}" (B.Tech. Cybersecurity, Nigerian university). Before a student reads the topic "${topic}", write 3 short questions that check what they already know: one about the idea they need before this topic, and two about the core of this topic. Plain English. No markdown symbols. Return only JSON in exactly this shape: {"questions": [string, string, string]}`;
  const data = await callGemini(prompt, true);
  const qs = (data && Array.isArray(data.questions) ? data.questions : []).map(q => String(q || '').trim().slice(0, 240)).filter(Boolean).slice(0, 3);
  if (qs.length < 2) throw new Error('invalid_json');
  return qs;
}
/* Resolves { questions, answers } when the student taps Read notes, or null when skipped. */
function priorCheckModal(topic, questions) {
  return new Promise(resolve => {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop reg-pop-backdrop';
    bd.innerHTML = `<div class="reg-pop prior-pop" role="dialog" aria-modal="true">
      <h3>Before you read</h3>
      <p class="muted small">${esc(topic)}. Answer what you can. Nothing is graded, and your answers stay with this note.</p>
      ${questions.map((q, i) => `<label class="prior-q"><span>${i + 1}. ${esc(q)}</span><textarea id="pq${i}" rows="2" maxlength="600" class="input"></textarea></label>`).join('')}
      <div class="pop-actions"><button class="btn btn-ghost" type="button" data-act="skip">Skip</button><button class="btn btn-primary" type="button" data-act="go">Read notes</button></div></div>`;
    document.body.appendChild(bd);
    bd.onclick = e => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      const answers = questions.map((q, i) => { const el = document.getElementById('pq' + i); return el ? el.value.trim() : ''; });
      bd.remove();
      resolve(act.dataset.act === 'go' ? { questions, answers } : null);
    };
  });
}
function examplesHtml(items) {
  return items.map((ex, i) => `<div class="practice-ex"><div class="practice-ex-title">Example ${i + 1}</div>
    <p>${esc(ex.problem)}</p>
    <ol class="practice-steps">${ex.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    <p class="practice-answer"><strong>Answer:</strong> ${esc(ex.answer)}</p></div>`).join('');
}
function practiceHtml(n) {
  const key = priorKey(n.code, n.topic);
  const pc = (state.priorChecks || {})[key];
  let checkCard = '';
  if (pc && (pc.answers || []).some(a => a)) {
    checkCard = `<section class="glass practice-card"><h3>Your check before reading</h3>
      ${pc.questions.map((q, i) => `<div class="practice-q"><strong>${esc(q)}</strong><p class="small">${pc.answers[i] ? esc(pc.answers[i]) : '<span class="muted">No answer</span>'}</p></div>`).join('')}
      ${pc.feedback ? `<div class="practice-fb">${fmtAi(pc.feedback)}</div>` : `<button class="btn btn-ghost btn-sm" type="button" id="fbBtn" onclick="priorFeedback(${n.id})">Get feedback on my answers</button>`}
    </section>`;
  }
  const ex = (state.examples || {})[key];
  return `<section class="glass practice-card"><h3>Worked examples</h3>
    <p class="muted small">Two examples solved step by step. Follow them before you try your own.</p>
    <div id="workedOut">${ex ? examplesHtml(ex.items) : ''}</div>
    ${ex ? '' : `<button class="btn btn-primary btn-sm" type="button" id="workedBtn" onclick="workedExamples(${n.id})">Show worked examples</button>`}
  </section>${checkCard}`;
}
async function workedExamples(id) {
  const n = state.notes.find(x => x.id === id);
  if (!n) return;
  const key = priorKey(n.code, n.topic);
  const btn = document.getElementById('workedBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Working on it…'; }
  const c = findCourse(n.code) || { code: n.code || '', title: n.code || '' };
  const prompt = `You are the lecturer for ${c.code} "${c.title}" (B.Tech. Cybersecurity, Nigerian university). Write 2 worked examples on the topic "${n.topic}" that a student can follow step by step. If the topic involves a calculation or a procedure, solve a numerical or procedural problem. If it is conceptual, give a short realistic scenario and reason through it. Keep each step under 40 words. Plain English, no markdown symbols, no URLs. Return only JSON in exactly this shape: {"examples": [{"problem": string, "steps": [string], "answer": string}]}`;
  try {
    const data = await callGemini(prompt, true);
    const items = (data && Array.isArray(data.examples) ? data.examples : []).map(ex => ({
      problem: String((ex && ex.problem) || '').trim().slice(0, 600),
      steps: (Array.isArray(ex && ex.steps) ? ex.steps : []).map(s => String(s || '').trim().slice(0, 300)).filter(Boolean).slice(0, 8),
      answer: String((ex && ex.answer) || '').trim().slice(0, 400)
    })).filter(ex => ex.problem && ex.steps.length).slice(0, 3);
    if (!items.length) throw new Error('invalid_json');
    state.examples = state.examples || {};
    state.examples[key] = { items, at: Date.now() };
    saveState();
    const out = document.getElementById('workedOut');
    if (out) out.innerHTML = examplesHtml(items);
    if (btn) btn.remove();
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = 'Show worked examples'; }
    flash(aiError(err));
  }
}
async function priorFeedback(id) {
  const n = state.notes.find(x => x.id === id);
  const pc = n && (state.priorChecks || {})[priorKey(n.code, n.topic)];
  if (!n || !pc) return;
  const btn = document.getElementById('fbBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
  const c = findCourse(n.code) || { code: n.code || '', title: n.code || '' };
  const pairs = pc.questions.map((q, i) => `Q${i + 1}: ${q}\nStudent answer: ${pc.answers[i] || '(no answer)'}`).join('\n');
  const excerpt = String(n.body || noteToText(n) || '').slice(0, 3000);
  const prompt = `You are the lecturer for ${c.code} "${c.title}". A student answered these questions before reading the topic "${n.topic}". The note they will read is below.\n\nNote:\n${excerpt}\n\n${pairs}\n\nFor each question, say in one or two plain sentences whether the answer is right, partly right or wrong, and give the correct idea briefly. Plain English, no markdown symbols. Under 220 words. Return only JSON in exactly this shape: {"feedback": string}`;
  try {
    const data = await callGemini(prompt, true);
    const text = String((data && data.feedback) || '').trim().slice(0, 2000);
    if (!text) throw new Error('invalid_json');
    pc.feedback = text;
    saveState();
    if (btn) btn.outerHTML = `<div class="practice-fb">${fmtAi(text)}</div>`;
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = 'Get feedback on my answers'; }
    flash(aiError(err));
  }
}

/* ---------- Course outline, learning outcomes, practice quiz, progress, lecturer ---------- */
function outcomeLine(code, title) {
  const o = (state.outcomes || {})[code];
  if (!o) return '';
  const i = (o.titles || []).indexOf(title);
  return i >= 0 && o.items[i] ? '<small class="cls-outcome">' + esc(o.items[i]) + '</small>' : '';
}
function courseExtrasHtml(c) {
  const prog = getCourseProg(c.code);
  const score = getCourseScore(prog);
  const hasOut = !!(state.outcomes || {})[c.code];
  const meta = [c.level ? 'Level ' + c.level : '', c.sem || '', c.units ? c.units + ' units' : ''].filter(Boolean).join(' · ');
  return `<div class="course-outline glass">
    <div class="cls-list-title">Course outline</div>
    ${meta ? `<p class="small">${esc(meta)}</p>` : ''}
    <p class="small muted">Grading: attendance 20, tests 30, final exam 50. Pass mark 40.</p>
    <p class="small muted">Continuous assessment test in week ${TEST_WEEK} (covers weeks 1 to 6). Revision in week ${REVISION_WEEK}. Final exam in week ${EXAM_WEEK}.</p>
    <p class="small">Your score so far: <strong>${score == null ? 'not final yet' : Math.round(score) + ' / 100'}</strong>${score != null && score < 40 ? ' <span class="badge badge-crimson">Below pass mark</span>' : ''}</p>
    <div class="cls-add"><button class="btn btn-ghost btn-sm" type="button" onclick="makeOutcomes('${esc(c.code)}')">${hasOut ? 'Refresh learning outcomes' : 'Make learning outcomes'}</button>
    <button class="btn btn-ghost btn-sm" type="button" onclick="practiceQuiz('${esc(c.code)}')">Practice quiz</button></div>
    <div id="pq_${esc(c.code)}"></div>
  </div>`;
}
async function makeOutcomes(code) {
  const c = findCourse(code) || { code, title: code };
  const titles = weekPlan(code).filter(p => p.kind === 'lecture').map(p => p.title);
  if (!titles.length) return;
  flash('Writing learning outcomes…');
  const prompt = `You are the lecturer for ${c.code} "${c.title}" (B.Tech. Cybersecurity, Nigerian university). For each topic below, write one learning outcome that starts with "By the end of this topic, you should be able to" and then one specific action (for example explain, compare, configure, identify). Keep each under 25 words. Plain English, no markdown symbols. Topics in order:\n${titles.map((t, i) => (i + 1) + '. ' + t).join('\n')}\n\nReturn only JSON in exactly this shape: {"outcomes": [string]} with exactly ${titles.length} items in the same order.`;
  try {
    const data = await callGemini(prompt, true);
    const items = (data && Array.isArray(data.outcomes) ? data.outcomes : []).map(x => String(x || '').trim().slice(0, 240));
    if (items.length < titles.length) throw new Error('invalid_json');
    state.outcomes = state.outcomes || {};
    state.outcomes[code] = { titles, items: items.slice(0, titles.length), at: Date.now() };
    saveState(); renderClassroom();
    flash('Learning outcomes saved');
  } catch (err) { flash(aiError(err)); }
}
async function practiceQuiz(code) {
  const box = document.getElementById('pq_' + code);
  if (!box) return;
  const c = findCourse(code) || { code, title: code };
  const prog = getCourseProg(code);
  const plan = weekPlan(code).filter(p => p.kind === 'lecture');
  const topic = prog.lastTopic || (plan[0] && plan[0].title) || c.title;
  box.innerHTML = '<p class="small muted">Writing questions…</p>';
  const prompt = `You are the lecturer for ${c.code} "${c.title}" (B.Tech. Cybersecurity, Nigerian university). Write 5 practice questions on the topic "${topic}", a mix of recall and short explanation, at university test level. Each has a model answer under 60 words. Plain English, no markdown symbols. Return only JSON in exactly this shape: {"questions": [{"q": string, "a": string}]} with 5 items.`;
  try {
    const data = await callGemini(prompt, true);
    const items = (data && Array.isArray(data.questions) ? data.questions : [])
      .map(x => ({ q: String((x && x.q) || '').trim().slice(0, 400), a: String((x && x.a) || '').trim().slice(0, 600) }))
      .filter(x => x.q && x.a).slice(0, 5);
    if (!items.length) throw new Error('invalid_json');
    box.innerHTML = `<div class="practice-quiz"><div class="cls-list-title">Practice · ${esc(topic)}</div>
      <p class="small muted">Answer each question in your head or on paper first, then open the model answer.</p>
      ${items.map((x, i) => `<details class="practice-item"><summary>${i + 1}. ${esc(x.q)}</summary><p class="small">${esc(x.a)}</p></details>`).join('')}</div>`;
  } catch (err) { box.innerHTML = `<p class="small muted">${esc(aiError(err))}</p>`; }
}

/* ---------- Ask bar (always at the bottom), answer sheet, questions in a note ---------- */
var askSheetOpen = { note: false, room: false };
function askSheetToggle(kind, show) {
  askSheetOpen[kind] = !!show;
  const el = document.getElementById(kind === 'note' ? 'noteQaLogSheet' : 'roomQaLogSheet');
  if (el) el.hidden = !show;
}
function askGreeting(first) {
  return first
    ? 'Start your reply with exactly this line: "' + greetingText() + '. I am your PulseGPA AI lecturer." Then answer the question directly.'
    : 'Do not greet the student. Go straight to the answer.';
}
function askDockHtml(kind, id, disabled) {
  const isNote = kind === 'note';
  const logHtml = isNote ? noteQaHtml(id) : roomQaHtml();
  const sub = isNote ? 'noteAsk(event, ' + id + ')' : 'roomAsk(event)';
  return '<div class="ask-dock ' + (isNote ? '' : 'ask-dock-lec') + '">' +
    '<div class="ask-sheet" id="' + (isNote ? 'noteQaLogSheet' : 'roomQaLogSheet') + '" ' + (askSheetOpen[kind] ? '' : 'hidden') + '>' +
      '<div class="ask-sheet-head"><span class="small muted">Answers</span><button class="btn btn-ghost btn-sm" type="button" onclick="askSheetToggle(\'' + kind + '\', false)">Close</button></div>' +
      '<div id="' + (isNote ? 'noteQaLog' : 'roomQaLog') + '">' + logHtml + '</div>' +
    '</div>' +
    '<form class="ask-form" onsubmit="' + sub + '">' +
      '<input id="' + (isNote ? 'noteQ' : 'roomQ') + '" type="text" maxlength="500" placeholder="Ask a question" autocomplete="off" />' +
      '<button class="btn btn-primary" type="submit" id="' + (isNote ? 'noteSend' : 'roomSend') + '"' + (disabled ? ' disabled' : '') + '>Ask</button>' +
    '</form></div>';
}
function questionsHtml(n) {
  const qs = n.reviewQuestions || [];
  if (!qs.length) return '';
  const ans = n.answers || {}, fb = n.feedback || {};
  return '<section class="glass questions-card"><h3>Questions</h3><p class="muted small">Answer in your own words, then check your answer.</p>' +
    qs.map((q, i) => '<div class="q-item"><p><strong>' + (i + 1) + '. ' + esc(q) + '</strong></p>' +
      '<textarea class="input q-answer" id="qa_' + n.id + '_' + i + '" rows="5" maxlength="2000" placeholder="Write your answer here">' + esc(ans[i] || '') + '</textarea>' +
      '<div class="q-actions"><button class="btn btn-ghost btn-sm" type="button" onclick="saveAnswer(' + n.id + ', ' + i + ')">Save</button>' +
      '<button class="btn btn-primary btn-sm" type="button" onclick="checkAnswer(' + n.id + ', ' + i + ')">Check my answer</button></div>' +
      '<div class="q-feedback" id="qf_' + n.id + '_' + i + '">' + (fb[i] ? fmtAi(fb[i]) : '') + '</div></div>').join('') +
    '</section>';
}
function saveAnswer(id, i) {
  const n = state.notes.find(x => x.id === id);
  const el = document.getElementById('qa_' + id + '_' + i);
  if (!n || !el) return;
  n.answers = n.answers || {};
  n.answers[i] = el.value.trim().slice(0, 2000);
  saveState();
  flash('Answer saved');
}
async function checkAnswer(id, i) {
  const n = state.notes.find(x => x.id === id);
  const el = document.getElementById('qa_' + id + '_' + i);
  const out = document.getElementById('qf_' + id + '_' + i);
  if (!n || !el || !out) return;
  const ans = el.value.trim();
  if (!ans) return flash('Write your answer first');
  saveAnswer(id, i);
  const c = findCourse(n.code) || { code: n.code || '', title: n.code || '' };
  out.innerHTML = '<p class="small muted">Checking…</p>';
  const excerpt = String(noteToText(n) || '').slice(0, 3000);
  const prompt = 'You are the lecturer for ' + c.code + ' "' + c.title + '". Question: ' + n.reviewQuestions[i] + '\nStudent answer: ' + ans + '\n\nNote:\n' + excerpt +
    '\n\nSay whether the answer is correct, partly correct or wrong. Then give the correct answer, and say what to fix. Plain English, no greeting, no markdown symbols. Be as detailed as the answer needs.';
  try {
    const text = await callGemini(prompt, false);
    n.feedback = n.feedback || {};
    n.feedback[i] = text;
    saveState();
    out.innerHTML = fmtAi(text);
  } catch (err) { out.innerHTML = '<p class="small muted">' + esc(aiError(err)) + '</p>'; }
}

/* Progress: one plain row per course, so the text has the full width of the phone. */
function progressCardHtml() {
  const rows = myCourses().map(c => {
    const prog = getCourseProg(c.code);
    const score = getCourseScore(prog);
    const ls = ((state.quiz || {})[c.code] || {}).lastSession;
    const flagged = (score != null && score < 40) || !!(ls && (ls.failed || ls.skipped));
    return { c, score, flagged, att: (prog.attDates || []).length };
  });
  if (!rows.length) return '';
  rows.sort((a, b) => (b.flagged - a.flagged) || ((a.score == null ? 101 : a.score) - (b.score == null ? 101 : b.score)));
  return '<section class="cls-list progress-card"><div class="cls-list-title">Your progress</div>' +
    rows.map(r => '<div class="prog-row"><div class="prog-main"><b>' + esc(r.c.code) + ' · ' + esc(r.c.title) + '</b>' +
      '<small class="muted">' + (r.score == null ? 'Score not final yet' : 'Score ' + Math.round(r.score) + ' / 100') + ' · ' + r.att + ' classes attended</small></div>' +
      '<span class="badge' + (r.flagged ? ' badge-crimson' : '') + '">' + (r.flagged ? 'Revisit' : 'On track') + '</span></div>').join('') +
    '</section>';
}

/* Edit course registration (Settings): pick the year (level) and semester you are in now, then the courses. No sign-out. */
function openRegEdit() {
  const reg = state.reg || {};
  gate.regLevel = reg.level || '100';
  gate.sem = reg.semester || '1st';
  gate.carry = (reg.carryovers || []).slice();
  gate.editing = true;
  gate.step = 'regedit';
  let el = document.getElementById('authGate');
  if (!el) { el = document.createElement('div'); el.id = 'authGate'; el.className = 'auth-gate'; document.body.appendChild(el); }
  gateRender();
}
function gateRegEditHtml() {
  const reg = state.reg || {};
  const now = reg.done ? `Currently ${reg.level} Level, ${reg.semester === '2nd' ? 'second' : 'first'} semester` : 'Not registered yet';
  return `<p class="gate-step">Course registration</p>
    <h2 id="gateTitle">Change your level</h2>
    <p class="muted small">${now}. Pick your year, semester, carryovers and courses. You stay signed in.</p>
    <p class="field-label">Year</p>
    <div class="level-grid">${LEVELS.map(l => `<button type="button" class="level-btn ${gate.regLevel === l ? 'active' : ''}" onclick="gateRegPick('level','${l}')"><strong>${l} Level</strong><small>Year ${Number(l) / 100}</small></button>`).join('')}</div>
    <p class="field-label" style="margin-top:14px;">Semester</p>
    <div class="level-grid"><button type="button" class="level-btn ${gate.sem === '1st' ? 'active' : ''}" onclick="gateRegPick('sem','1st')"><strong>First semester</strong><small>Start of the session</small></button><button type="button" class="level-btn ${gate.sem === '2nd' ? 'active' : ''}" onclick="gateRegPick('sem','2nd')"><strong>Second semester</strong><small>Second half of the session</small></button></div>
    <div class="btn-row" style="margin-top:14px;">
      <button class="btn btn-ghost" type="button" onclick="closeGate()">Cancel</button>
      <button class="btn btn-primary" type="button" onclick="gateRegContinue()">Continue to courses</button>
    </div>`;
}
function gateRegPick(kind, v) {
  if (kind === 'level') gate.regLevel = v; else gate.sem = v;
  gateRender();
}
function gateRegContinue() {
  if (!gate.regLevel) return flash('Choose your year first.');
  if (!gate.sem) return flash('Choose your semester first.');
  gatePickLevel(gate.regLevel);
}

function renderClassroom() {
  const root = document.getElementById('classRoot');
  if (!root) return;
  const now = lagosNow();
  const live = liveSlot();
  const slots = clsSlots();
  const todays = slots.filter(s => s.day === now.day && s.end > now.hhmm);
  const next = live || todays[0] || null;
  clsItems = [];
  const running = !!(state.timer && state.timer.running);
  const liveTitle = running ? ((findCourse(state.timer.code) || {}).title || state.timer.code || 'Study session') : '';
  const liveCard = running ? `<div class="cls-hero glass cls-live"><span class="cls-kicker">Class in progress</span><h3>${esc(state.timer.code || 'Study session')}${liveTitle && state.timer.code ? ' — ' + esc(liveTitle) : ''}</h3><p class="small"><strong>Today:</strong> ${esc(state.timer.topic || '')}</p><div class="cls-actions"><button class="btn btn-primary" type="button" onclick="goBackToClass()">Back to class</button>${state.timer.code && !signedToday(state.timer.code) ? `<button class="btn btn-ghost" type="button" onclick="signAttendance('${esc(state.timer.code)}')">Sign attendance</button>` : ''}<button class="btn btn-danger" type="button" onclick="endLecture()">End class</button></div></div>` : '';
  const today = new Date().toDateString();
  clsDoneList = (state.finished || []).filter(f => new Date(f.endedAt).toDateString() === today);
  const finishedCard = clsDoneList.length ? `<section class="cls-list"><div class="cls-list-title">Finished today</div>${clsDoneList.map((f, i) => `<div class="cls-row"><div class="cls-time"><strong>${new Date(f.endedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</strong><small>${f.mins} min</small></div><div class="cls-main"><div class="cls-course">${esc(f.code || 'Study session')}${f.code ? ' — ' + esc(f.title) : ''}</div><div class="muted small">${esc(f.topic || '')}</div><span class="badge">Finished</span></div><div class="cls-act">${f.code ? `<button class="btn btn-ghost btn-sm" type="button" onclick="clsOpenFinished(${i})">Notes</button>` : ''}</div></div>`).join('')}</section>` : '';
  const missed = missedList();
  let hero;
  if (!next) {
    hero = '<div class="cls-hero glass"><span class="cls-kicker">Nothing today</span><h3>No class available at the moment</h3><p class="muted small">Your timetable shows here when a class is coming up.</p></div>';
  } else {
    const c = findCourse(next.code) || { code: next.code, title: next.code };
    const i = clsItem(next, !!live);
    hero = `<div class="cls-hero glass">
      <span class="cls-kicker">${live ? 'Live now' : 'Up next'} · ${esc(next.day)} · ${esc(next.start)}–${esc(next.end)}</span>
      <h3>${esc(c.code)} — ${esc(c.title)}</h3>
      <p class="small"><strong>Today:</strong> ${esc(clsItems[i].topic || 'Topic to be confirmed')}</p>
      <p class="muted small">${live ? 'The class has started. Enter when you are ready.' : 'Prepare the topic before the class starts.'}</p>
      <div class="cls-actions">
        ${live ? `<button class="btn btn-primary" type="button" onclick="clsEnter(${i})">Enter class</button>` : ''}
        ${signedToday(next.code) ? '<span class="badge badge-green">Attendance signed</span>' : `<button class="btn btn-ghost" type="button" onclick="signAttendance('${esc(next.code)}')">Sign attendance</button>`}
        <button class="btn ${live ? 'btn-ghost' : 'btn-primary'}" type="button" onclick="clsPrepare(${i})">Prepare notes</button>
      </div></div>`;
  }
  const days = DAYS.map(d => {
    const list = slots.filter(s => s.day === d);
    if (!list.length) return '';
    return `<div class="cls-day"><div class="cls-day-title">${d}</div>${list.map(s => {
      const c = findCourse(s.code) || { code: s.code, title: s.code };
      const isLive = !!(live && live.id === s.id);
      const ended = d === now.day && s.end <= now.hhmm;
      const i = clsItem(s, isLive);
      const miss = isLive ? null : missedDateFor(s);
      const badge = isLive ? '<span class="badge badge-crimson">Live now</span>' : miss ? '<span class="badge badge-crimson">Missed</span>' : ended ? '<span class="badge">Ended</span>' : '<span class="badge">Upcoming</span>';
      const act = isLive
        ? `<button class="btn btn-primary btn-sm" type="button" onclick="clsEnter(${i})">Enter</button>`
        : miss ? `<button class="btn btn-primary btn-sm" type="button" onclick="makeUpClass(${s.id}, '${miss}')">Go back</button>`
        : `<button class="btn btn-ghost btn-sm" type="button" onclick="clsPrepare(${i})">Prepare</button>`;
      return `<div class="cls-row"><div class="cls-time"><strong>${esc(s.start)}</strong><small>${esc(s.end)}</small></div>
        <div class="cls-main"><div class="cls-course">${esc(c.code)} — ${esc(c.title)}</div><div class="muted small">${esc(clsItems[i].topic)}</div>${badge}</div>
        <div class="cls-act">${act}</div></div>`;
    }).join('')}</div>`;
  }).join('');
  root.innerHTML = `<header class="cls-head"><h2>Classroom</h2><p class="muted small">Your class activities for the week.</p></header>
    ${liveCard}${missedCardHtml(missed)}${finishedCard}${reviewCardHtml()}
    ${hero}${habitCardHtml()}${progressCardHtml()}
    <section class="cls-list"><div class="cls-list-title">Class activities</div>${days || '<div class="glass muted">No classes on your timetable yet. Add them in Timetable.</div>'}</section>
    <section class="cls-list cls-foot-list"><div class="cls-list-title">Your courses</div>${clsCoursesHtml()}</section>`;
}
let lastScrollAt = 0;
window.addEventListener('scroll', () => { lastScrollAt = Date.now(); }, { passive: true });
setInterval(() => { if (Date.now() - lastScrollAt < 3000) return; const tab = document.getElementById('tab-classroom'); if (tab && tab.classList.contains('active')) renderClassroom(); }, 30000);

/* ===================== Pages open at the top; full-screen pages ===================== */
function goTop() {
  try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
  document.querySelectorAll('.test-lock:not([hidden]), .ask-screen:not([hidden]), .modal-sheet, #mainContent').forEach(el => { el.scrollTop = 0; });
}
function openFullPage(id) {
  setTimeout(syncBackBtn, 0);
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id; el.className = 'test-lock';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.hidden = false;
  return el;
}
function closeFullPage(id) {
  const el = document.getElementById(id);
  if (el) { el.hidden = true; el.innerHTML = ''; }
  syncBackBtn();
}
/* Back button: shows on the full-screen pages that can be left, and closes the one on top. */
const BACK_IDS = ['lecture', 'notePage', 'courseNotes', 'studyPick', 'notifPanel', 'aboutPage'];
function topBackPage() {
  return Array.from(document.querySelectorAll('.test-lock:not([hidden])')).filter(el => BACK_IDS.includes(el.id)).pop() || null;
}
function syncBackBtn() {
  const btn = document.getElementById('backBtn');
  if (!btn) return;
  const top = topBackPage();
  const fullNotes = !!document.querySelector('#lecNotes:not([hidden])');
  btn.hidden = !top || fullNotes;
  document.body.classList.toggle('has-back', !!top && !fullNotes);
}
function goBackFull() {
  const top = topBackPage();
  if (!top) return syncBackBtn();
  closeFullPage(top.id);
}
function clsGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

/* ---------- Notes: course boxes, course page, note page with questions ---------- */
const noteQa = {};
function noteQaHtml(id) {
  return (noteQa[id] || []).map(m => '<div class="ask-msg ' + (m.role === 'user' ? 'user' : 'ai') + '">' + (m.role === 'user' ? esc(m.text) : fmtAi(m.text)) + '</div>').join('');
}
function openCourseNotes(code) {
  const el = openFullPage('courseNotes');
  const c = findCourse(code) || { code: code || '', title: code ? code : 'General notes' };
  const notes = state.notes.filter(n => n.code === code);
  el.innerHTML = `<div class="test-wrap nb-page">
    <div class="nb-bar"><span class="nb-bar-title">${esc(c.code)}</span></div>
    <h2 class="nb-h">${esc(c.title)}</h2>
    <p class="muted small">${notes.length} saved note${notes.length === 1 ? '' : 's'}. Tap a note to read it and ask about it.</p>
    <div class="nb-list">${notes.map(n => `<button class="nb-row" type="button" data-note-id="${n.id}"><strong>${esc(n.topic)}</strong><small class="muted">${esc(noteTime(n))}</small></button>`).join('') || '<div class="glass muted">No notes in this course yet.</div>'}</div>
  </div>`;
  el.onclick = e => {
    const row = e.target.closest('[data-note-id]');
    if (row) openNote(Number(row.dataset.noteId));
  };
  goTop();
}
/* Listen to a note as an audiobook: read in order, pause and resume, keeps going while you walk. */
/* About PulseGPA: credits the creator first, then how to use the app, what is new, and what it is for. */
function openAbout() {
  const el = openFullPage('aboutPage');
  el.innerHTML = `<div class="test-wrap about-wrap">
    <div class="test-head"><h2>About PulseGPA</h2><p class="muted small">For Cybersecurity students at the Federal University of Technology, Ikot Abasi</p></div>

    <div class="test-q"><strong>Created by</strong>
      <p class="small">PulseGPA was created and produced by <strong>Victor Sunday Umoh</strong>, its creator and developer. Thank you for building a study tool for students of this university, and for every feature in it.</p></div>

    <div class="test-q"><strong>What it is for</strong>
      <p class="small">PulseGPA helps you run your semester in one place: your courses and carryovers, your timetable and classes, your attendance and study streak, your notes, and a lecturer you can ask questions. It also works out your GPA and CGPA from your grades.</p></div>

    <div class="test-q"><strong>What it can do</strong>
      <ul class="small">
        <li>Keep your registered courses, carryovers and semester, and change them any time from Settings.</li>
        <li>Plan your week in the Timetable and see today's classes in the Classroom.</li>
        <li>Write study notes for any topic, from your course outline or from a photo of your notes.</li>
        <li>Test you after a class with five A, B, C or D questions, marked on the spot.</li>
        <li>Answer your questions with a strict AI lecturer that can also set you practice questions.</li>
        <li>Track attendance and your daily study streak.</li>
      </ul></div>

    <div class="test-q"><strong>Step by step</strong>
      <ol class="small">
        <li><strong>Register your courses.</strong> Open Settings (the gear at the top right) and tap <em>Edit course registration</em>. Pick your year, your semester, any carryovers, then your courses. You stay signed in.</li>
        <li><strong>Plan your timetable.</strong> On Home, tap <em>Timetable</em>, then add each class slot with its day, start time, end time and course.</li>
        <li><strong>Go to the Classroom</strong> (bottom bar). Today's classes are listed with their topic. When a class is live, tap <em>Enter</em>.</li>
        <li><strong>Sign attendance</strong> for each class with the <em>Sign attendance</em> button. Each signed day adds to your study streak.</li>
        <li><strong>Prepare or read the notes.</strong> Tap <em>Prepare</em> on a class to open its notes. Your notes are also kept in the <em>Notes</em> tab, grouped by course.</li>
        <li><strong>Missed a class?</strong> A class from today or yesterday that you did not attend shows as <em>Missed</em>. Tap <em>Go back to this class</em> to generate its notes and study them. Tap <em>Finish class</em> or <em>Leave class</em> when you are done, and it is recorded as attended and removed from the list.</li>
        <li><strong>Take the class test.</strong> After a class ends, answer the five A, B, C or D questions. Your score, grade and the correct answers to any you missed appear straight away.</li>
        <li><strong>Ask your lecturer.</strong> Tap the sparkle button at the bottom right to open Ask AI. Type a question, or tap the camera to snap a page and ask about it.</li>
        <li><strong>Review your courses.</strong> The <em>Courses</em> tab shows your courses, carryovers and grades. Your current CGPA is on Home.</li>
      </ol></div>

    <div class="test-q"><strong>Finding your way</strong>
      <ul class="small">
        <li><strong>Bottom bar:</strong> Home, Courses, Classroom and Notes.</li>
        <li><strong>Top right:</strong> the bell for notifications, the pulse for activity, and the gear for Settings.</li>
        <li><strong>Back arrow:</strong> closes the page you are on, and any page opened full screen.</li>
        <li><strong>Notes tab:</strong> search your notes, add one with <em>+ Note</em>, or scan a photo of your notes with the camera icon.</li>
        <li><strong>Full screen:</strong> the expand icon on a note or lecture shows only the text, with a small X to leave.</li>
      </ul></div>

    <div class="test-q"><strong>New in this version</strong>
      <ul class="small">
        <li>Edit your year, semester, carryovers and courses from Settings, without signing out.</li>
        <li>Missed classes from today and yesterday, with <em>Go back to this class</em>.</li>
        <li>Sign attendance on each class, so your streak counts.</li>
        <li>Scan notes from a photo, and snap or scan text for the AI lecturer.</li>
        <li>Strict and relaxed lecturer modes, with <em>Move forward</em> and <em>Answer for me</em>.</li>
        <li>Questions from the lecturer shown as a printed question sheet.</li>
        <li>Full-screen notes and lectures, and smoother scrolling on phones.</li>
      </ul></div>

    <div class="test-foot"><button class="btn btn-primary full" type="button" onclick="closeFullPage('aboutPage')">Close</button></div>
  </div>`;
  syncBackBtn();
  setTimeout(goTop, 0);
}
function openNote(id) {
  const n = state.notes.find(x => x.id === id);
  if (!n) return flash('That note is no longer saved.');
  const el = openFullPage('notePage');
  el.innerHTML = `<div class="test-wrap nb-page">
    <div class="nb-bar">
      <div class="nb-bar-actions">
        <button class="icon-act" type="button" aria-label="Full screen" title="Full screen" onclick="openNoteFull(${id})">${EXPAND_SVG}</button>
        <button class="icon-act" type="button" aria-label="Copy note" title="Copy" onclick="copyNote(${id})">${COPY_SVG}</button>
        <button class="icon-act icon-act-danger" type="button" aria-label="Delete note" title="Delete" onclick="deleteNoteFromPage(${id})">${TRASH_SVG}</button>
      </div></div>
    <div class="doc-wrap">${noteHtml(n)}</div>
    ${practiceHtml(n)}
    ${questionsHtml(n)}
    ${askDockHtml('note', id)}
  </div>`;
  el.onclick = e => {
    const back = e.target.closest('[data-back]');
    if (back) { closeFullPage('notePage'); openCourseNotes(back.dataset.back); }
  };
  goTop();
}
function deleteNoteFromPage(id) {
  const n = state.notes.find(x => x.id === id);
  if (!n) return;
  const code = n.code;
  deleteNote(id);
  delete noteQa[id];
  if (state.notes.some(x => x.code === code)) { closeFullPage('notePage'); openCourseNotes(code); }
  else { closeFullPage('notePage'); closeFullPage('courseNotes'); }
}
async function noteAsk(e, id) {
  e.preventDefault();
  const input = document.getElementById('noteQ');
  const q = (input.value || '').trim();
  if (!q) return;
  const n = state.notes.find(x => x.id === id);
  if (!n) return;
  input.value = '';
  askSheetToggle('note', true);
  const list = (noteQa[id] = noteQa[id] || []);
  list.push({ role: 'user', text: q });
  const btn = document.getElementById('noteSend');
  if (btn) btn.disabled = true;
  const paint = typing => {
    const log = document.getElementById('noteQaLog');
    if (!log) return;
    log.innerHTML = noteQaHtml(id) + (typing ? '<div class="ask-msg ai muted">Pulse GPA AI is typing…</div>' : '');
    log.scrollTop = log.scrollHeight;
  };
  paint(true);
  const c = findCourse(n.code) || { code: n.code || '', title: n.code || '' };
  const excerpt = String(n.body || noteToText(n) || '').slice(0, 3500);
  const prompt = ASK_PERSONA + '\nThe student is reading their saved note "' + (n.topic || '') + '" for ' + c.code + ' ' + c.title + '. Note:\n' + excerpt + '\n\nStudent question: ' + q + '\n\n' + askGreeting(!list.some(m => m.role === 'ai'));
  try { list.push({ role: 'ai', text: await callGemini(prompt, false, null, true) }); }
  catch (err) { list.push({ role: 'ai', text: aiError(err) }); }
  logActivity({ type: 'question', code: n.code || '', topic: n.topic || '' });
  if (btn) btn.disabled = false;
  paint(false);
}

/* ---------- Ask AI bubble: draggable, and hidden where it would get in the way ---------- */
const ASK_POS_KEY = 'pg_ask_pos';
function clampAskBubble(b, x, y) {
  const w = b.offsetWidth || 110, h = b.offsetHeight || 44;
  const nx = Math.min(Math.max(8, x), window.innerWidth - w - 8);
  const ny = Math.min(Math.max(8, y), window.innerHeight - h - 8);
  b.style.left = nx + 'px'; b.style.top = ny + 'px';
  b.style.right = 'auto'; b.style.bottom = 'auto';
  return { x: nx, y: ny };
}
function placeAskBubble() {
  const b = document.getElementById('askBubble');
  if (!b) return;
  let pos = null;
  try { pos = JSON.parse(localStorage.getItem(ASK_POS_KEY) || 'null'); } catch (e) { pos = null; }
  if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') clampAskBubble(b, pos.x, pos.y);
}
function setupAskBubble() {
  const b = document.getElementById('askBubble');
  if (!b || b.dataset.ready) return;
  b.dataset.ready = '1';
  placeAskBubble();
  let press = null;
  b.addEventListener('pointerdown', e => {
    const r = b.getBoundingClientRect();
    press = { sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, pos: null };
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  b.addEventListener('pointermove', e => {
    if (!press) return;
    if (!press.moved && Math.hypot(e.clientX - press.sx, e.clientY - press.sy) < 6) return;
    press.moved = true;
    press.pos = clampAskBubble(b, e.clientX - press.dx, e.clientY - press.dy);
  });
  const release = () => {
    if (!press) return;
    if (press.moved && press.pos) { try { localStorage.setItem(ASK_POS_KEY, JSON.stringify(press.pos)); } catch (e) { /* ignore */ } }
    b.dataset.dragged = press.moved ? '1' : '';
    press = null;
  };
  b.addEventListener('pointerup', release);
  b.addEventListener('pointercancel', release);
  b.addEventListener('click', () => {
    if (b.dataset.dragged) { b.dataset.dragged = ''; return; }
    openAskAI();
  });
  window.addEventListener('resize', placeAskBubble);
}
function askBubbleAllowed() {
  const active = document.querySelector('.tab-panel.active');
  if (active && active.id === 'tab-classroom') return false;
  if (document.querySelector('.test-lock:not([hidden]), .ask-screen:not([hidden]), .auth-gate')) return false;
  return ![...document.querySelectorAll('.modal-backdrop')].some(m => getComputedStyle(m).display !== 'none');
}
function syncAskBubble() {
  syncBackBtn();
  const b = document.getElementById('askBubble');
  if (!b) return;
  const want = askBubbleAllowed();
  if (b.hidden === want) b.hidden = !want;
}
setInterval(syncAskBubble, 1000);

/* Pages that open from a tap also start at the top. */
['openActivity', 'openNotifs', 'openStudyPicker', 'openAskAI'].forEach(name => {
  const orig = window[name];
  if (typeof orig !== 'function') return;
  window[name] = function () { const r = orig.apply(this, arguments); goTop(); return r; };
});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupAskBubble); else setupAskBubble();
document.addEventListener('visibilitychange', () => {
  const tab = document.getElementById('tab-classroom');
  if (!document.hidden && tab && tab.classList.contains('active')) renderClassroom();
});


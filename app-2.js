function checkInAttendance(code) {
  const p = getCourseProg(code);
  const today = new Date().toDateString();
  if (p.attDates.includes(today)) return flash('Already checked in today');
  p.attDates.push(today);
  if (state.lastCheckIn !== today) { state.streak += 1; state.lastCheckIn = today; }
  saveState();
  renderCourseModal(code);
  updateDashboard();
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
  document.getElementById('aiCourseSelect').value = code;
  document.getElementById('aiTopicInput').value = topic;
  switchTab('ai');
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

/* ---------- theory tests & objective exams ---------- */
async function genQuiz(code, kind) {
  const c = findCourse(code);
  const topics = (state.topics[code] || []).join(', ') || c.title;
  const q = state.quiz[code] = state.quiz[code] || { mcq: null, theory: null, examAnswers: {} };
  flash('Generating questions…');
  try {
    if (kind === 'mcq') {
      const arr = await callGemini(`Create 5 multiple-choice questions for the university course ${c.code} "${c.title}". Cover: ${topics}. Return only a JSON array. Each item: {"q": question, "options": [exactly 4 strings], "answer": "A" | "B" | "C" | "D"}.`, true);
      const ok = (Array.isArray(arr) ? arr : []).filter(x => x && x.q && Array.isArray(x.options) && x.options.length === 4 && 'ABCD'.includes(x.answer));
      if (!ok.length) throw new Error('bad');
      q.mcq = ok.map(x => ({ q: String(x.q), options: x.options.map(String), ans: x.answer }));
      q.examAnswers = {};
    } else {
      const arr = await callGemini(`Create 3 theory (essay-style) questions for the university course ${c.code} "${c.title}". Cover: ${topics}. Return only a JSON array. Each item: {"q": question, "model": a 3 to 4 sentence model answer}.`, true);
      const ok = (Array.isArray(arr) ? arr : []).filter(x => x && x.q);
      if (!ok.length) throw new Error('bad');
      q.theory = ok.map(x => ({ q: String(x.q), model: String(x.model || ''), answer: '', score: null, fb: '' }));
    }
    saveState(); renderCourseModal(code); flash('Questions ready');
  } catch (e) { flash(aiError(e)); }
}

function setDraft(code, i, val) {
  const t = state.quiz[code].theory[i];
  if (t) { t.answer = val; saveState(); }
}

async function markTheory(code, i) {
  const q = state.quiz[code];
  const item = q.theory[i];
  const ans = (document.getElementById(`theory_${code}_${i}`).value || '').trim();
  if (!ans) return flash('Write an answer first');
  item.answer = ans;
  flash('Marking…');
  try {
    const res = await callGemini(`You are marking a university student's answer.\nQuestion: ${item.q}\nModel answer: ${item.model || '(use your own knowledge)'}\nStudent answer: ${ans}\nScore it from 0 to 100 for accuracy and completeness. Return only JSON: {"score": integer, "feedback": "2 to 3 sentences"}.`, true);
    item.score = Math.max(0, Math.min(100, Math.round(Number(res.score) || 0)));
    item.fb = String(res.feedback || '');
    const scored = q.theory.filter(t => t.score != null);
    getCourseProg(code).test = scored.reduce((a, t) => a + t.score, 0) / scored.length;
    saveState(); renderCourseModal(code); updateDashboard(); renderCourses();
    flash('Marked');
  } catch (e) { flash(aiError(e)); }
}

function selectOpt(code, i, L) {
  const q = state.quiz[code];
  q.examAnswers[i] = L;
  saveState(); renderCourseModal(code);
}

function submitExam(code) {
  const q = state.quiz[code];
  const total = q.mcq.length;
  const left = q.mcq.filter((_, i) => !q.examAnswers[i]).length;
  if (left) return flash(left + ' question(s) still unanswered');
  let correct = 0;
  const detail = q.mcq.map((item, i) => {
    const your = q.examAnswers[i], ok = your === item.ans;
    if (ok) correct++;
    return { q: item.q, your, ans: item.ans, ok };
  });
  const p = getCourseProg(code);
  p.exam = Math.round(correct / total * 100);
  p.examLast = { pct: p.exam, detail };
  q.examAnswers = {};
  saveState(); renderCourseModal(code); updateDashboard(); renderCourses(); checkGpaProgress();
  flash('Exam submitted: ' + p.exam + '%');
}

/* ---------- timetable ---------- */
function renderTimetable() {
  document.getElementById('dayChips').innerHTML = DAYS.map(d =>
    `<button class="chip ${d === activeDay ? 'active' : ''}" onclick="activeDay='${d}';renderTimetable();">${d}</button>`
  ).join('');
  const slots = state.timetable.filter(s => s.day === activeDay).sort((a, b) => a.start.localeCompare(b.start));
  document.getElementById('timetableList').innerHTML = slots.length ? slots.map(s => {
    const c = findCourse(s.code) || { code: s.code, title: s.code, level: '', sem: '', units: 0 };
    const topic = s.topic || topicFor(c, state.activeWeek);
    return `<div class="glass">
      <div class="row-between">
        <span class="badge badge-crimson">${s.start} – ${s.end}</span>
        <button class="icon-btn" style="width:28px;height:28px;font-size:13px;" onclick="deleteSlot(${s.id})">&times;</button>
      </div>
      <div class="course-title" style="margin-top:6px;">${esc(c.code)} — ${esc(c.title)}</div>
      <div class="muted small">${esc(topic)}</div>
    </div>`;
  }).join('') : `<div class="glass muted">No classes scheduled for ${activeDay}. Tap "+ Add Slot" to add one.</div>`;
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
async function generateAiNote() {
  const code = document.getElementById('aiCourseSelect').value;
  const topic = document.getElementById('aiTopicInput').value.trim();
  const style = document.getElementById('aiStyleSelect').value;
  if (!topic) return flash('Enter a topic first.');
  if (!(await sampleReady) && !state.apiKey) { openSettings(); return flash('AI is not available here. Add a Gemini key in Settings, or use PulseGPA inside Claude.'); }
  const btn = document.getElementById('btnGenerateNote');
  const original = btn.innerHTML;
  btn.textContent = 'Generating...';
  btn.disabled = true;
  try {
    const c = findCourse(code);
    const prompt = `Write a ${style} university study note for course ${code} ${c ? '"' + c.title + '"' : ''} on the topic: "${topic}". Use clear headings and bullet points.`;
    const text = await callGemini(prompt, false);
    document.getElementById('aiOutputText').value = text;
    document.getElementById('aiOutputCard').style.display = 'block';
  } catch (err) {
    flash(aiError(err));
  } finally {
    btn.innerHTML = original;
    btn.disabled = false;
  }
}
function copyAiDraft() {
  navigator.clipboard.writeText(document.getElementById('aiOutputText').value);
  flash('Copied!');
}
function saveAiNoteToNotebook() {
  const code = document.getElementById('aiCourseSelect').value;
  const topic = document.getElementById('aiTopicInput').value.trim() || 'Untitled Note';
  const body = document.getElementById('aiOutputText').value.trim();
  if (!body) return;
  state.notes.unshift({ id: Date.now(), code, topic, body, date: new Date().toLocaleDateString() });
  saveState(); updateDashboard();
  flash('Saved to Notebook!');
  switchTab('notebook');
}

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
    field.style.cssText = 'width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:#0a0a0f;color:inherit;font:inherit';
    if (multiline) field.rows = 6; else field.type = 'text';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
    const no = document.createElement('button');
    no.type = 'button'; no.textContent = 'Cancel';
    no.style.cssText = 'padding:9px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:transparent;color:inherit;cursor:pointer';
    const yes = document.createElement('button');
    yes.type = 'button'; yes.textContent = 'Save';
    yes.style.cssText = 'padding:9px 16px;border-radius:10px;border:0;background:#e11d48;color:#fff;font-weight:600;cursor:pointer';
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
function renderNotebook() {
  const q = (document.getElementById('noteSearch').value || '').toLowerCase();
  const list = state.notes.filter(n => n.topic.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || n.code.toLowerCase().includes(q));
  document.getElementById('notebookList').innerHTML = list.length ? list.map(n => `
    <div class="glass">
      <div class="row-between">
        <span class="badge badge-green">${esc(n.code)}</span>
        <small class="muted">${esc(n.date)}</small>
      </div>
      <div class="course-title" style="margin-top:6px;">${esc(n.topic)}</div>
      <p class="muted small" style="white-space:pre-wrap;max-height:110px;overflow:hidden;">${esc(n.body)}</p>
      <div class="btn-row">
        <button class="btn btn-ghost btn-sm" onclick="copyNote(${n.id})">Copy</button>
        <button class="btn btn-danger btn-sm" onclick="deleteNote(${n.id})">Delete</button>
      </div>
    </div>`).join('') : '<div class="glass muted">No saved notes yet. Generate one in AI Note Studio!</div>';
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
  let elapsed = state.timer.elapsedBefore || 0;
  if (state.timer.running && state.timer.startTime) elapsed += Math.floor((Date.now() - state.timer.startTime) / 1000);
  const str = formatTime(elapsed);
  document.getElementById('timerDisplay').textContent = str;
  document.getElementById('miniTimerClock').textContent = str;
  document.getElementById('miniTimerCourse').textContent = state.timer.code || 'Studying';
  document.getElementById('miniTimerBar').style.display = state.timer.running ? 'flex' : 'none';
  document.getElementById('btnTimerToggle').innerHTML = state.timer.running
    ? `<svg class="icon icon-sm" viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg><span>Pause</span>`
    : `<svg class="icon icon-sm" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>Start</span>`;
}
function toggleTimer() {
  if (state.timer.running) {
    state.timer.elapsedBefore += Math.floor((Date.now() - state.timer.startTime) / 1000);
    state.timer.startTime = null;
    state.timer.running = false;
  } else {
    state.timer.code = document.getElementById('timerCourseSelect').value;
    state.timer.topic = document.getElementById('timerTopicInput').value.trim();
    state.timer.startTime = Date.now();
    state.timer.running = true;
  }
  saveState(); updateTimerUI();
}
function stopAndLogTimer() {
  let elapsed = state.timer.elapsedBefore || 0;
  if (state.timer.running && state.timer.startTime) elapsed += Math.floor((Date.now() - state.timer.startTime) / 1000);
  const mins = Math.max(0, Math.round(elapsed / 60));
  if (mins > 0) {
    getCourseProg(state.timer.code).minutes += mins;
    flash(`Logged ${mins} min to ${state.timer.code}!`);
  }
  state.timer = { running: false, startTime: null, elapsedBefore: 0, code: state.timer.code, topic: '' };
  saveState(); updateTimerUI(); updateDashboard();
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
  const weak = COURSES.map(c => ({ code: c.code, score: getCourseScore(state.progress[c.code]) }))
    .filter(x => x.score !== null && x.score < 60)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3);
  document.getElementById('coachSummary').textContent = `Your current CGPA is ${cgpa.toFixed(2)}. Target your weakest graded courses first:`;
  document.getElementById('coachTips').innerHTML = weak.length
    ? weak.map(w => `• <b>${esc(w.code)}</b> (${w.score}%) — review the scheme of work and take a practice quiz.`).join('<br>')
    : '• Check in for attendance today.<br>• Log a Focus Timer session.<br>• Generate an AI Note for your current topic.';
  document.getElementById('coachEmailInput').value = state.email || '';
  window._coachLetter = `Hi,\n\nYour PulseGPA check-in shows a current CGPA of ${cgpa.toFixed(2)}.\n\nRecommended Next Steps:\n1. Study your weakest course for 30 minutes using the Focus Timer.\n2. Generate simplified notes in AI Note Studio.\n3. Keep your attendance streak going.\n\n— PulseGPA Academic Coach`;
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
function openSettings() {
  document.getElementById('setApiKey').value = state.apiKey || '';
  document.getElementById('setEmail').value = state.email || '';
  const syncNote = dbLive
    ? 'Cloud sync is on: your data is also kept for you in Claude and follows you to other devices.'
    : 'Cloud sync is off: your data stays on this device. Save an encrypted backup regularly.';
  document.getElementById('storageStatus').textContent = syncNote + ' ' + (storageProtected
    ? 'Browser storage is protected from automatic clearing.'
    : 'Browser may clear this data when space is low.');
  document.getElementById('settingsModal').style.display = 'flex';
}
function saveSettings() {
  state.apiKey = document.getElementById('setApiKey').value.trim();
  state.email = document.getElementById('setEmail').value.trim();
  saveState(); closeModal('settingsModal');
  flash('Settings saved!');
}
function exportBackup() {
  const copy = Object.assign({}, state);
  delete copy.apiKey; // never write the API key into a backup file
  downloadText('pulsegpa-backup.json', JSON.stringify(copy, null, 2));
  state.lastBackup = Date.now(); saveState();
}
async function resetAllData() {
  if (!(await askConfirm('Erase all PulseGPA progress, notes and your API key? This also removes the cloud copy.'))) return;
  try { localStorage.removeItem('pulsegpa_v2'); } catch {}
  idbDel('state').catch(() => {});
  clearTimeout(dbTimer); dbDirty = false;
  if (dbDoc && dbLive) dbDoc.delete().catch(() => {});
  state = clone(defaultState);
  closeModal('settingsModal');
  populateSelects(); updateDashboard(); renderCourses(); renderNotebook(); updateTimerUI();
}
function closeModal(id) {
  document.getElementById(id).style.display = 'none';
  if (id === 'courseModal') openCode = null;
}

/* ---------- selects & boot ---------- */
function populateSelects() {
  const opts = COURSES.map(c => `<option value="${c.code}">${c.code} — ${esc(c.title)}</option>`).join('');
  document.getElementById('aiCourseSelect').innerHTML = opts;
  document.getElementById('timerCourseSelect').innerHTML = opts;
  document.getElementById('slotCourse').innerHTML = opts;
  document.getElementById('slotDay').innerHTML = DAYS.map(d => `<option value="${d}">${d}</option>`).join('');
  document.getElementById('activeWeekSelect').innerHTML = Array.from({ length: 14 }, (_, i) =>
    `<option value="${i + 1}" ${state.activeWeek === i + 1 ? 'selected' : ''}>Week ${i + 1}</option>`
  ).join('');
  document.getElementById('timerCourseSelect').value = state.timer.code || COURSES[0].code;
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
  const carry = COURSES.filter(c => isCarryover(c.code)).length;
  setNavBadge('courses', carry > 0 ? carry : null);
  setNavBadge('timer', state.timer.running ? true : null, true);
}

/* ---------- AI Classroom: ask about the topic you just learned ---------- */
function clsTopicList(code) {
  const course = findCourse(code);
  const own = state.topics[code] || [];
  return own.length ? own : Array.from({ length: 12 }, (_, i) => topicFor(course, i + 1));
}
function populateClassroom() {
  const cc = document.getElementById('clsCourse');
  if (!cc) return;
  if (!state.cls.code || !findCourse(state.cls.code)) state.cls.code = state.timer.code || COURSES[0].code;
  cc.innerHTML = COURSES.map(c => `<option value="${c.code}">${c.code} — ${esc(c.title)}</option>`).join('');
  cc.value = state.cls.code;
  const sel = document.getElementById('clsTopicSelect');
  sel.innerHTML = clsTopicList(state.cls.code).map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  if (state.cls.topic && [...sel.options].some(o => o.value === state.cls.topic)) sel.value = state.cls.topic;
  document.getElementById('clsTopicInput').value = '';
  renderClsLog();
}
function clsTopic() {
  return document.getElementById('clsTopicInput').value.trim() || document.getElementById('clsTopicSelect').value || '';
}
function clsCourseChanged() {
  state.cls.code = document.getElementById('clsCourse').value;
  state.cls.topic = '';
  saveState();
  populateClassroom();
}
function clsTopicChanged() {
  state.cls.topic = document.getElementById('clsTopicSelect').value;
  saveState();
}
function renderClsLog() {
  const log = document.getElementById('clsLog');
  if (!log) return;
  const msgs = state.chat[state.cls.code] || [];
  log.innerHTML = msgs.length
    ? msgs.map(m => {
        const tag = m.role === 'user' ? (m.topic ? '<span class="cls-tag">' + esc(m.topic) + '</span>' : '') : '<span class="cls-tag">Tutor</span>';
        return '<div class="cls-msg ' + m.role + (m.error ? ' error' : '') + '">' + tag + esc(m.text) + '</div>';
      }).join('')
    : '<p class="muted small">Pick the course and the topic you just learned, then ask anything about it. The tutor remembers this conversation for the course.</p>';
  log.scrollTop = log.scrollHeight;
}
async function clsSend() {
  const input = document.getElementById('clsInput');
  const q = input.value.trim();
  if (!q) return flash('Type a question first');
  const code = state.cls.code;
  const course = findCourse(code);
  const topic = clsTopic() || course.title;
  const hist = (state.chat[code] = state.chat[code] || []);
  const prior = hist.slice(-6).map(m => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.text}`).join('\n');
  hist.push({ role: 'user', text: q, topic });
  input.value = '';
  const btn = document.getElementById('btnClsSend');
  btn.disabled = true; btn.textContent = 'Thinking…';
  saveState(); renderClsLog();
  const prompt = `You are a patient, precise university tutor for ${course.code} "${course.title}" (${course.level} level, Nigerian university, B.Tech. Cybersecurity). The student has just learned about: "${topic}". Answer the question clearly with a short example where it helps. Keep the answer under 250 words unless asked for more. Do not invent references.\n${prior ? 'Earlier in this conversation:\n' + prior + '\n' : ''}Student question: ${q}`;
  try {
    const text = await callGemini(prompt, false);
    hist.push({ role: 'ai', text });
  } catch (e) {
    hist.push({ role: 'ai', text: aiError(e), error: true });
  }
  if (hist.length > 60) hist.splice(0, hist.length - 60);
  btn.disabled = false; btn.textContent = 'Ask';
  saveState(); renderClsLog();
}
async function clsClear() {
  if (!(await askConfirm("Clear this course's classroom chat?"))) return;
  state.chat[state.cls.code] = [];
  saveState(); renderClsLog();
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
  setTimeout(() => flash('Tip: back up your data in Settings (⚙)'), 1500);
}
initCloudSync().catch(() => {});

/* Offline support and home-screen install (guarded: not every host allows service workers). */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* ignore */ }
}

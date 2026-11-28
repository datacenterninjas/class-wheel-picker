// MCQ questions for the Class Wheel.
// Bulk-upload a CSV/XLSX question bank (Topic, Question, A–F, Answer, Explanation).
// With "Ask a question after each pick" on, a random question from the chosen topic
// pops up under the picked name. Press the option the student said (keys A–F): the
// correct answer turns green, a wrong choice red, the explanation shows, and the
// matching credit (+2 right / 0 wrong) is pre-selected — Enter gives it.
// Questions are kept in this browser and, when connected, in the Sheet's Questions tab.
// Loaded before the main script; uses its globals only inside functions.
const QZ = (() => {
  const BANK_KEY = 'classWheel:questions:v1', CFG_KEY = 'classWheel:quiz-cfg:v1', USED_KEY = 'classWheel:quiz-used:v1';
  const L = 'ABCDEF';
  const cfg = { on: false, topic: '*', noRepeat: true };
  let bank = [], used = {}, cur = null, pending = null;   // cur = question on screen; pending = parsed upload

  function readJSON(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } }
  function writeJSON(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
  const saveBank = () => writeJSON(BANK_KEY, bank), saveCfg = () => writeJSON(CFG_KEY, cfg), saveUsed = () => writeJSON(USED_KEY, used);
  function hash(s){ let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  const withId = q => ({ ...q, id: hash(q.topic + '|' + q.q) });
  const topics = () => [...new Set(bank.map(q => q.topic))].sort((a, b) => a.localeCompare(b));
  const inTopic = t => bank.filter(q => t === '*' || q.topic === t);
  const short = (s, n = 70) => s.length > n ? s.slice(0, n - 1) + '…' : s;

  function loadLocal(){
    Object.assign(cfg, readJSON(CFG_KEY) || {});
    bank = (readJSON(BANK_KEY) || []).filter(q => q && q.q && Array.isArray(q.opts)).map(withId);
    used = readJSON(USED_KEY) || {};
  }

  /* ---------- asking ---------- */
  const active = () => cfg.on && inTopic(cfg.topic).length > 0;

  /** Random question from the topic, skipping ones already asked (when no-repeat is on). */
  function next(exceptId){
    const all = inTopic(cfg.topic); if (!all.length) return null;
    const others = all.filter(q => q.id !== exceptId);
    if (!others.length) return all[0];                       // only one question in the topic
    const seen = new Set(used[cfg.topic] || []);
    let pool = cfg.noRepeat ? others.filter(q => !seen.has(q.id)) : others;
    if (!pool.length){ used[cfg.topic] = []; saveUsed(); render(); toast(`All ${all.length} questions asked. Starting the topic again.`); pool = others; }
    return pool[randInt(pool.length)];
  }

  function markUsed(q){
    const list = used[cfg.topic] || (used[cfg.topic] = []);
    if (!list.includes(q.id)){ list.push(q.id); saveUsed(); }
    render();
  }

  function html(q){
    const asked = (used[cfg.topic] || []).length, total = inTopic(cfg.topic).length;
    return `<div class="quiz" data-qid="${q.id}">` +
      `<div class="quiz-top"><span>${esc(q.topic)}</span><span>${Math.min(asked + 1, total)} of ${total}</span></div>` +
      `<div class="quiz-q">${esc(q.q)}</div>` +
      `<div class="quiz-opts">${q.opts.map((o, i) => `<button class="qopt" data-i="${i}"><b>${L[i]}</b><span>${esc(o)}</span></button>`).join('')}</div>` +
      `<div class="quiz-exp" hidden></div>` +
      `<div class="quiz-foot"><button class="btn small" data-qact="reveal">Show answer</button><button class="btn small" data-qact="swap">↻ Another question</button>` +
      `<span class="hint">Press <kbd>A</kbd>–<kbd>${L[q.opts.length - 1]}</kbd> for the student's answer</span></div></div>`;
  }

  /** Question block to put under a single picked name ('' when off). */
  function blockFor(){
    if (!active()) return '';
    cur = next(); return cur ? html(cur) : '';
  }

  function quizEl(){ return $('mBody').querySelector('.quiz'); }

  /** i = option the student chose, or null for "no answer / show answer". */
  function answer(i){
    const el = quizEl(); if (!el || el.classList.contains('done') || !cur) return;
    const right = i === cur.ans;
    el.classList.add('done', i == null ? 'skipped' : right ? 'right' : 'wrong');
    el.querySelectorAll('.qopt').forEach(b => {
      const k = +b.dataset.i; b.disabled = true;
      b.classList.toggle('correct', k === cur.ans); b.classList.toggle('chosen-wrong', k === i && !right); b.classList.toggle('dim', k !== cur.ans && k !== i);
    });
    const exp = el.querySelector('.quiz-exp');
    exp.innerHTML = `<b>${i == null ? 'Answer' : right ? '✅ Correct!' : '❌ Not quite.'}</b> The answer is <b>${L[cur.ans]}. ${esc(cur.opts[cur.ans])}</b>` +
      (cur.exp ? `<div class="quiz-why">${esc(cur.exp)}</div>` : '');
    exp.hidden = false;
    el.querySelector('[data-qact="reveal"]').hidden = true; el.querySelector('[data-qact="swap"]').hidden = true;
    el.querySelector('.quiz-foot .hint').innerHTML = 'Press <kbd>Enter</kbd> to give the highlighted credit, or pick another';
    // tell the credit buttons what happened; pre-select the matching credit
    const aw = $('mBody').querySelector('.award[data-solo]');
    if (aw){
      aw.dataset.note = `Q[${cur.topic}] ${short(cur.q)} | said ${i == null ? '—' : L[i]} | ans ${L[cur.ans]}${right ? ' ✓' : ''}`;
      aw.querySelectorAll('.pts').forEach(b => b.classList.toggle('suggest', b.dataset.pts === (right ? '2' : '0')));
    }
    markUsed(cur);
  }

  function swap(){
    const el = quizEl(); if (!el || el.classList.contains('done')) return;
    const q = next(cur && cur.id);
    if (!q || (cur && q.id === cur.id)) return toast('No other question in this topic');
    cur = q; el.outerHTML = html(q);
  }

  /** Delegated clicks in the modal. Returns true when handled. */
  function onClick(e){
    const o = e.target.closest('.qopt'); if (o){ answer(+o.dataset.i); return true; }
    const a = e.target.closest('[data-qact]'); if (!a) return false;
    const act = a.dataset.qact;
    if (act === 'reveal') answer(null);
    else if (act === 'swap') swap();
    else if (act === 'import') doImport();
    else if (act === 'del') delTopic(a.dataset.topic);
    else if (act === 'template') template();
    return true;
  }

  /** Keyboard: A–F answers, Enter gives the pre-selected credit. Returns true when handled. */
  function key(e){
    const el = quizEl(); if (!el) return false;
    if (!el.classList.contains('done') && /^[a-f]$/i.test(e.key)){
      const i = L.indexOf(e.key.toUpperCase()); if (cur && i < cur.opts.length){ answer(i); return true; }
      return false;
    }
    if (e.key === 'Enter'){
      if (!el.classList.contains('done')) return true;           // ignore Enter until the question is answered
      const s = $('mBody').querySelector('.award[data-solo]:not(.done) .pts.suggest');
      if (s){ s.click(); return true; }
    }
    return false;
  }

  /* ---------- bulk upload ---------- */
  function findCol(head, re){ return head.findIndex(h => re.test(h)); }

  /** rows (array of arrays, first row = headers) → { qs, errors } */
  function parse(rows, fallbackTopic){
    rows = rows.filter(r => r && r.some(c => String(c ?? '').trim()));
    if (rows.length < 2) return { qs: [], errors: ['The file has no question rows under the header row.'] };
    const head = rows[0].map(c => String(c ?? '').trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' '));
    const cTopic = findCol(head, /^(topic|set|chapter|module|unit|category)$/);
    const cQ = findCol(head, /^(question|questions|q|question text)$/);
    const cAns = findCol(head, /^(answer|correct|correct answer|correct option|ans|key|answer key)$/);
    const cExp = findCol(head, /^(explanation|reason|solution|why|notes?)$/);
    const cOpt = [...L].map((ch, i) => findCol(head, new RegExp(`^(option ?${ch.toLowerCase()}|opt ?${ch.toLowerCase()}|${ch.toLowerCase()}|option ?${i + 1}|choice ?${ch.toLowerCase()}|choice ?${i + 1})$`)));
    const errors = [];
    if (cQ < 0) errors.push('No "Question" column found.');
    if (cAns < 0) errors.push('No "Answer" column found.');
    if (cOpt[0] < 0 || cOpt[1] < 0) errors.push('Need at least option columns "A" and "B".');
    if (errors.length) return { qs: [], errors };
    const qs = [];
    rows.slice(1).forEach((r, n) => {
      const line = n + 2, cell = c => c < 0 ? '' : String(r[c] ?? '').trim();
      const q = cell(cQ); if (!q) return;
      const opts = cOpt.map(cell).filter((v, i) => cOpt[i] >= 0);
      while (opts.length && !opts[opts.length - 1]) opts.pop();   // drop empty trailing options
      if (opts.length < 2 || opts.some(o => !o)) return errors.push(`Row ${line}: needs at least 2 options and no gaps.`);
      const raw = cell(cAns), up = raw.toUpperCase().replace(/^OPTION\s*/, '').replace(/[.)]$/, '');
      let ans = L.indexOf(up); if (up.length !== 1) ans = -1;
      if (ans < 0 && /^[1-6]$/.test(up)) ans = +up - 1;
      if (ans < 0) ans = opts.findIndex(o => o.toLowerCase() === raw.toLowerCase());
      if (ans < 0 || ans >= opts.length) return errors.push(`Row ${line}: answer "${raw}" doesn't match an option.`);
      qs.push(withId({ topic: cell(cTopic) || fallbackTopic, q, opts, ans, exp: cell(cExp) }));
    });
    return { qs, errors };
  }

  async function readFile(f){
    const ext = f.name.split('.').pop().toLowerCase();
    if (ext === 'xlsx' || ext === 'xls'){
      if (!window.XLSX) throw new Error('Excel reader not loaded (offline?). Save as CSV and try again.');
      const wb = XLSX.read(await f.arrayBuffer());
      return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false });
    }
    if (ext === 'csv') return parseCSVFull(await f.text());
    throw new Error('Use a .csv or .xlsx file');
  }

  /** CSV with quoted fields that may contain commas and line breaks. */
  function parseCSVFull(text){
    text = text.replace(/^﻿/, '');
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++){
      const ch = text[i];
      if (q){ if (ch === '"'){ if (text[i + 1] === '"'){ cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ','){ row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r'){ if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur || row.length){ row.push(cur); rows.push(row); }
    return rows;
  }

  async function handleUpload(f){
    if (!f) return;
    let rows;
    try { rows = await readFile(f); } catch(e){ return toast(e.message); }
    const fallback = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'General';
    const { qs, errors } = parse(rows, fallback);
    if (!qs.length){
      return showModal('Could not import questions', `<div class="qz-errs">${errors.map(e => `<p>${esc(e)}</p>`).join('') || '<p>No questions found.</p>'}</div>` +
        `<p class="hint">Use the template: Topic, Question, A, B, C, D, Answer (letter), Explanation.</p><div class="row" style="justify-content:center"><button class="btn" data-qact="template">⬇ Download template</button></div>`, '');
    }
    pending = qs;
    const byTopic = {}; qs.forEach(q => { byTopic[q.topic] = (byTopic[q.topic] || 0) + 1; });
    const replacing = Object.keys(byTopic).filter(t => bank.some(q => q.topic === t));
    showModal(`Import ${qs.length} question${qs.length === 1 ? '' : 's'}?`,
      `<table class="qz-table"><tr><th>Topic</th><th>Questions</th><th></th></tr>` +
      Object.entries(byTopic).map(([t, n]) => `<tr><td>${esc(t)}</td><td>${n}</td><td>${replacing.includes(t) ? `<small class="neg">replaces ${bank.filter(q => q.topic === t).length} existing</small>` : '<small>new</small>'}</td></tr>`).join('') + `</table>` +
      `<div class="qz-sample"><b>First question:</b> ${esc(qs[0].q)}<br>${qs[0].opts.map((o, i) => `<span class="${i === qs[0].ans ? 'ok' : ''}">${L[i]}. ${esc(o)}</span>`).join(' · ')}</div>` +
      (errors.length ? `<details class="qz-errs" open><summary>${errors.length} row(s) skipped</summary>${errors.slice(0, 30).map(e => `<p>${esc(e)}</p>`).join('')}</details>` : '') +
      `<div class="row" style="justify-content:center;margin-top:14px"><button class="btn primary" data-qact="import">Import</button></div>` +
      `<p class="hint">Questions in other topics are kept.${CR.connected() ? ' The Sheet’s Questions tab is updated too.' : ''}</p>`, '');
  }

  function doImport(){
    if (!pending) return;
    const qs = pending; pending = null;
    const ts = [...new Set(qs.map(q => q.topic))];
    bank = bank.filter(q => !ts.includes(q.topic)).concat(qs);
    ts.forEach(t => { used[t] = []; }); used['*'] = []; saveUsed(); saveBank();
    if (cfg.topic !== '*' && !topics().includes(cfg.topic)) cfg.topic = '*';
    if (ts.length === 1){ cfg.topic = ts[0]; } saveCfg();
    closeModal(); render(); toast(`Imported ${qs.length} questions`);
    ts.forEach(t => push(t));
  }

  function push(topic){
    if (!CR.connected()) return;
    const list = bank.filter(q => q.topic === topic).map(q => ({ q: q.q, opts: q.opts, ans: q.ans, exp: q.exp }));
    CR.call('POST', { action: 'setQuestions', topic, questions: list })
      .catch(e => toast(`Saved here, but the Sheet's Questions tab was not updated (${topic}): ${e.message}`));
  }

  /** Sheet → this browser. If the Sheet has none yet but this browser does, send them up. */
  async function pull(){
    if (!CR.connected()) return;
    try {
      const res = await CR.call('GET', { action: 'questions' });
      const qs = (res.questions || []).filter(q => q.q && Array.isArray(q.opts) && q.opts.length >= 2).map(withId);
      if (qs.length){ bank = qs; saveBank(); if (cfg.topic !== '*' && !topics().includes(cfg.topic)){ cfg.topic = '*'; saveCfg(); } render(); }
      else if (bank.length) topics().forEach(push);
    } catch(e){ /* keep the local bank */ }
  }

  function delTopic(t){
    if (!confirm(`Delete all ${bank.filter(q => q.topic === t).length} questions in "${t}"?`)) return;
    bank = bank.filter(q => q.topic !== t); delete used[t]; saveBank(); saveUsed();
    if (cfg.topic === t){ cfg.topic = '*'; saveCfg(); }
    push(t); render(); manage();
  }

  function manage(){
    const ts = topics();
    showModal('Question bank', ts.length
      ? `<table class="qz-table"><tr><th>Topic</th><th>Questions</th><th>Asked</th><th></th></tr>` +
        ts.map(t => `<tr><td>${esc(t)}</td><td>${bank.filter(q => q.topic === t).length}</td><td>${(used[t] || []).length}</td><td><button class="btn small" data-qact="del" data-topic="${esc(t)}">Delete</button></td></tr>`).join('') + `</table>` +
        `<p class="hint">To edit questions, change the file and upload it again, or edit the Questions tab in the Sheet and reload the page.</p>`
      : '<p class="hint">No questions yet. Use Bulk upload.</p>', '');
  }

  function template(){
    const rows = [
      ['Topic', 'Question', 'A', 'B', 'C', 'D', 'Answer', 'Explanation'],
      ['DAX basics', 'Which DAX function changes the filter context of a calculation?', 'SUM', 'CALCULATE', 'RELATED', 'FORMAT', 'B', 'CALCULATE evaluates an expression in a modified filter context.'],
      ['DAX basics', 'A calculated column is evaluated…', 'At query time', 'Row by row when data refreshes', 'Only in visuals', 'Never', 'B', 'Columns are computed per row at refresh; measures at query time.'],
      ['Power Query', 'Which step turns columns into attribute/value rows?', 'Pivot', 'Unpivot', 'Merge', 'Append', 'B', '']
    ];
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'mcq-questions-template.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------- card ---------- */
  function render(){
    if (!$('qzTopic')) return;
    const ts = topics();
    $('qzTopic').innerHTML = `<option value="*">All topics (${bank.length})</option>` + ts.map(t => `<option value="${esc(t)}">${esc(t)} (${bank.filter(q => q.topic === t).length})</option>`).join('');
    $('qzTopic').value = ts.includes(cfg.topic) ? cfg.topic : '*';
    $('qzOn').checked = cfg.on; $('qzNoRepeat').checked = cfg.noRepeat;
    const n = inTopic(cfg.topic).length, asked = Math.min((used[cfg.topic] || []).length, n);
    $('qzInfo').textContent = !bank.length ? 'No questions yet. Upload a CSV or Excel file.' : `${asked} of ${n} asked in this topic`;
    $('qzOn').disabled = !bank.length;
  }

  function init(){
    $('qzOn').onchange = () => { cfg.on = $('qzOn').checked; saveCfg(); toast(cfg.on ? 'A question will pop up after each pick' : 'Questions off'); };
    $('qzNoRepeat').onchange = () => { cfg.noRepeat = $('qzNoRepeat').checked; saveCfg(); };
    $('qzTopic').onchange = () => { cfg.topic = $('qzTopic').value; saveCfg(); render(); };
    $('qzUploadBtn').onclick = () => $('qzFile').click();
    $('qzFile').onchange = e => { handleUpload(e.target.files[0]); e.target.value = ''; };
    $('qzTemplateBtn').onclick = template;
    $('qzManageBtn').onclick = manage;
    $('qzResetBtn').onclick = () => { used[cfg.topic] = []; saveUsed(); render(); toast('Asked list cleared for this topic'); };
    render();
    pull();
  }

  return { loadLocal, init, render, active, blockFor, onClick, key, pull, parse, parseCSVFull };
})();

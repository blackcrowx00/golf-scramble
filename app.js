import { CONFIG } from './config.js';
import {
  MAX_TEAMS, MAX_STROKES, STARTER_COURSES, validPars, parTotal, fmtToPar, scoreLabel, scoreClass, readRound, getScore,
  leaderboard, nextOpenHole, isGood, newScores, latestScores, describeScore, parsePars
} from './logic.js';
import { startSync, store } from './sync.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const niceDate = s => new Date(s + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const appUrl = () => new URL('./', location.href).href;

const SHORT = { all: 'All', good: 'Birdies+', off: 'Off' };
const QUICK_NOTICES = ['Lunch at the turn.', 'Weather delay. Stay where you are.', 'Play is back on.', 'All done? Meet at the clubhouse.'];
const ALERTS = { all: 'Every score', good: 'Birdies or better', off: 'Off' };
let tab = 'board', myTeam = null, teamRound = null, alertsOn = store.get('alerts') || 'all';
let hole = null, draft = null;        // score screen: draft is null until you touch it
let form = null, past = null;         // setup screen
let round = null, offlineSince = Date.now();

let sync = null;
sync = startSync(CONFIG, { onChange: render, onScores, onConfirmed, onDropped });

// ---------- drawing ----------
function render() {
  if (!sync) return;                  // Firebase can call back before startSync returns
  const s = sync.state;
  round = readRound(sync.roundId(), sync.raw());
  if (round && !s.viewId) {
    if (round.id !== teamRound) {     // a different round: forget the old hole and score, and ask for the team again
      const kept = store.get('team');
      teamRound = round.id; hole = null; draft = null;
      myTeam = kept && kept.rid === round.id ? kept.tid : null;
    }
    if (!round.teams.some(t => t.id === myTeam)) { myTeam = null; draft = null; }
  }
  $('#title').textContent = round ? round.name : 'Golf Scramble';
  $('#subtitle').textContent = round ? `${round.courseName} · Par ${round.pars.reduce((a, b) => a + b, 0)}` : '';
  $('#alerts').textContent = 'Alerts: ' + SHORT[alertsOn];
  if (s.connected) offlineSince = null; else offlineSince ??= Date.now();
  renderStatus();
  renderBoard(); renderCard(); renderScore();
  renderNotice(); renderChat();
  // never redraw over someone's typing
  if (!form && ![...document.querySelectorAll('#tab-admin input, #tab-admin textarea')].some(i => i.value || i === document.activeElement)) renderSetup();
}

function renderStatus() {
  const s = sync.state, n = s.pending.length, waiting = `${n} score${n === 1 ? '' : 's'}`;
  let msg = '', cls = '';
  if (s.denied || s.writeDenied) {
    cls = 'bad'; msg = 'Scores are NOT being shared. The Firebase rules need updating (docs/SETUP.md, step 1). Tell the host.';
  } else if (!s.connected && Date.now() - offlineSince > 4000) {
    cls = 'warn'; msg = n ? `No signal. ${waiting} saved on this phone and will send by themselves.` : 'No signal. This may be out of date.';
  } else if (n) { cls = 'warn'; msg = `Sending ${waiting}…`; }
  else if (s.viewId) { cls = 'info'; msg = 'You are looking at a past round.'; }
  const el = $('#status');
  el.className = cls;
  el.innerHTML = esc(msg) + (s.viewId ? ' <button data-act="back-live">Back to the live round</button>' : '');
}
setInterval(renderStatus, 2000);

const noRound = () => sync.state.loaded && !sync.state.liveId;
const empty = () => `<div class="empty"><h2>${noRound() ? 'No round yet' : 'Connecting…'}</h2>
  <p>${noRound() ? 'Set the course and the teams, and every phone will follow along.' : 'Getting the latest scores.'}</p>
  ${noRound() ? '<button class="primary" data-act="new-round">Set up a round</button>' : ''}</div>`;

function renderBoard() {
  if (!round) { $('#board').innerHTML = empty(); return; }
  const rows = leaderboard(round), all = rows.length && rows.every(r => r.done);
  const winners = all ? rows.filter(r => r.toPar === rows[0].toPar).map(r => r.team.name) : [];
  const latest = latestScores(round, 6);
  $('#board').innerHTML = `
    ${all ? `<p class="winner">${winners.length > 1 ? 'Tied: ' + esc(winners.join(' and ')) : esc(winners[0]) + ' wins!'}</p>` : ''}
    <ol class="board">${rows.map(r => `<li style="--c:${r.team.color}">
      <span class="pos">${r.pos}</span>
      <span class="who"><b>${esc(r.team.name)}</b><small>${esc(r.team.players)}</small></span>
      <span class="thru">${!r.thru ? 'Not started' : r.done ? 'Final' : 'Thru ' + r.thru}${r.mulligans ? `<br>${r.mulligans} mull.` : ''}</span>
      <span class="topar ${r.thru && r.toPar < 0 ? 'under' : ''}">${r.thru ? fmtToPar(r.toPar) : '–'}</span></li>`).join('')}</ol>
    ${latest.length ? `<h2>Latest scores</h2><ul class="feed">${latest.map(e =>
      `<li style="--c:${e.team.color}"><i></i><span>${esc(describeScore(e))}</span></li>`).join('')}</ul>` : ''}`;
}

function renderCard() {
  if (!round) { $('#tab-card').innerHTML = empty(); return; }
  const nine = (from, name) => {
    const hs = round.pars.map((_, i) => i + 1).slice(from, from + 9), sum = a => a.reduce((x, y) => x + y, 0);
    return `<div class="scroll"><table><thead><tr><th>${name}</th>${hs.map(h => `<th>${h}</th>`).join('')}<th>Tot</th></tr></thead><tbody>
      <tr class="par"><th>Par</th>${hs.map(h => `<td>${round.pars[h - 1]}</td>`).join('')}<td>${sum(hs.map(h => round.pars[h - 1]))}</td></tr>
      ${round.teams.map(t => {
        const v = hs.map(h => getScore(round, t.id, h));
        return `<tr><th style="--c:${t.color}">${esc(t.name)}</th>${v.map((x, i) => `<td>${x ? `<span class="m ${scoreClass(x.s - round.pars[hs[i] - 1])}">${x.s}</span>${x.m ? '<sup>M</sup>' : ''}` : ''}</td>`).join('')}<td><b>${sum(v.map(x => (x ? x.s : 0))) || '–'}</b></td></tr>`;
      }).join('')}</tbody></table></div>`;
  };
  $('#tab-card').innerHTML = `<p class="key">${[['eagle', 2, 'Eagle'], ['birdie', 3, 'Birdie'], ['bogey', 5, 'Bogey'], ['double', 6, 'Double']].map(([c, n, l]) =>
    `<span><span class="m ${c}">${n}</span>${l}</span>`).join('')}${round.mulligans ? '<span><sup>M</sup> Mulligan</span>' : ''}</p>`
    + nine(0, round.pars.length > 9 ? 'Front' : 'Hole') + (round.pars.length > 9 ? nine(9, 'Back') : '');
}

function renderScore() {
  const el = $('#tab-score');
  if (!round) { el.innerHTML = empty(); return; }
  if (sync.state.viewId) { el.innerHTML = '<div class="empty"><h2>Past round</h2><p>Go back to the live round to enter scores.</p></div>'; return; }
  const teams = `<div class="teams">${round.teams.map(t => `<button data-team="${esc(t.id)}" class="${t.id === myTeam ? 'on' : ''}" style="--c:${t.color}">${esc(t.name)}</button>`).join('')}</div>`;
  if (!myTeam) { el.innerHTML = `<h2>Which team are you scoring for?</h2>${teams}`; return; }
  if (!hole || hole > round.pars.length) { hole = nextOpenHole(round, myTeam); draft = null; }
  const par = round.pars[hole - 1], saved = getScore(round, myTeam, hole);
  const cur = draft || { s: saved ? saved.s : par, m: saved ? saved.m : false };
  el.innerHTML = `${teams}
    <div class="holes">${round.pars.map((_, i) => `<button data-hole="${i + 1}" aria-label="Hole ${i + 1}" class="${getScore(round, myTeam, i + 1) ? 'done' : ''} ${hole === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('')}</div>
    <div class="entry"><h2>Hole ${hole} <span>Par ${par}</span></h2>
      <div class="step"><button data-act="minus" aria-label="One fewer stroke">−</button>
        <div><b id="strokes">${cur.s}</b><small>${scoreLabel(cur.s, par)}</small></div>
        <button data-act="plus" aria-label="One more stroke">+</button></div>
      ${round.mulligans ? `<button data-act="mulligan" class="toggle ${cur.m ? 'on' : ''}" aria-pressed="${cur.m}">Mulligan used: ${cur.m ? 'Yes' : 'No'}</button>` : ''}
      <button data-act="save-score" class="primary">${saved ? 'Update' : 'Save'} hole ${hole}</button>
      ${saved ? '<button data-act="clear-score" class="ghost">Clear this hole</button>' : ''}</div>`;
}

// ---------- announcements and chat ----------
let noticeRound = null, noticeAt = 0;
function renderNotice() {
  const n = round && !sync.state.viewId ? round.notice : null;
  $('#notice').textContent = n ? n.text : '';
  if (!round || sync.state.viewId) return;
  const at = n ? n.at : 0;
  if (noticeRound === round.id && at > noticeAt && tab !== 'admin') { toast('Announcement: ' + n.text, 'good'); chime(true); }
  noticeRound = round.id; noticeAt = Math.max(at, noticeAt);
}
function renderChat() {
  const past = !!sync.state.viewId, list = round ? round.chat : [];
  $('#chat-form').hidden = !round || past;
  if (round && !past) {
    if (tab === 'chat' && list[0]) store.set('chatSeen', list[0].at);
    const seen = store.get('chatSeen') || 0, n = list.filter(m => m.at > seen).length;
    $('#nav-chat').textContent = n ? `Chat (${n > 99 ? '99+' : n})` : 'Chat';
  }
  $('#chat-list').innerHTML = !round ? '<p>Chat opens when a round starts.</p>' : list.slice(0, 200).map(m => {
    const t = round.teams.find(x => x.id === m.team);
    return `<div class="chat" style="--c:${t ? t.color : '#59605B'}"><b>${esc([m.name, t && t.name].filter(Boolean).join(' · '))}</b>
      <small>${esc(new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</small><p>${esc(m.text)}</p>
      ${store.get('admin') && !past ? `<button class="ghost small" data-unchat="${esc(m.id)}">Delete</button>` : ''}</div>`;
  }).join('') || '<p>No messages yet.</p>';
}
async function sendChat(text) {
  const name = $('#chat-name').value.trim();
  if (!text.trim() || chatting) return;
  if (!name && !myTeam) { toast('Add your name first.', 'plain'); $('#chat-name').focus(); return; }
  store.set('name', name);
  const m = { name, text: text.trim() };
  if (myTeam) m.team = myTeam;
  chatting = true;
  try { await sync.sendChat(newId(), m); if ($('#chat-text').value === text) $('#chat-text').value = ''; toast('Sent.', 'plain'); }
  catch (err) { toast(isRefused(err) ? 'Not sent: Firebase refused it. Tell the host.' : 'Not sent: no signal. Try again in a moment.', 'plain'); }
  finally { chatting = false; }
}
const isRefused = err => /permission/i.test(err.message);
const adminError = err => (isRefused(err) ? 'Your admin code was refused. Tap Lock admin, then enter it again.' : 'Not saved: no signal. Try again in a moment.');
let announcing = false, chatting = false;
async function announce(text) {
  if (announcing) return;
  announcing = true;
  const phones = round && round.phoneAlerts !== 'off';
  try {
    await sync.announce(text);
    if (text && phones && CONFIG.ntfyTopic) sendPush(JSON.stringify({ topic: CONFIG.ntfyTopic, title: 'Golf Scramble announcement', message: text, priority: 4, click: appUrl() }));
    if (!form && $('#notice-text')) { const typed = text ? '' : $('#notice-text').value; renderSetup(); $('#notice-text').value = typed; }
    toast(text ? 'Sent to every phone.' : 'Announcement cleared.', 'plain');
  } catch (err) { toast(adminError(err), 'plain'); } finally { announcing = false; }
}

// Help, past rounds: below the leaderboard, for everyone.
function renderMore() {
  const open = !!document.querySelector('#more details[open]');
  $('#more').innerHTML = `<details ${open ? 'open' : ''}><summary>Invite, locked-phone alerts, past rounds</summary>
    <h2>Get everyone on</h2>
    <p>Same link every time. On an iPhone, open it in Safari, tap Share, then Add to Home Screen.</p>
    <button class="ghost" data-act="share">Share the link</button>
    <h2>Alerts on a locked phone</h2>
    <p>Alerts show here while the app is open. To get them with the phone in your pocket, do this once:</p>
    <ol class="steps"><li>Install the free app called <b>ntfy</b>.</li><li>In ntfy, tap + and subscribe to this name:<br><code>${esc(CONFIG.ntfyTopic)}</code></li></ol>
    <button class="ghost" data-act="copy-topic">Copy the name</button>
    <h2>Past rounds</h2>
    ${past ? past.map(r => `<div class="past"><span><b>${esc(r.name)}</b><small>${esc(r.courseName)}, ${esc(niceDate(r.date))}</small></span>
        <button class="ghost" data-view="${esc(r.id)}">View</button>${store.get('admin') ? `<button class="ghost" data-live="${esc(r.id)}">Make live</button>` : ''}</div>`).join('') || '<p>None yet.</p>'
      : '<button class="ghost" data-act="show-past">Show past rounds</button>'}</details>`;
}

// ---------- admin ----------
const courses = () => {
  const mine = Object.entries(sync.state.courses).filter(([, c]) => c && validPars(c.pars)).map(([id, c]) => ({ id, ...c, saved: true }));
  return mine.concat(STARTER_COURSES.filter(c => !mine.some(m => m.id === c.id))).sort((a, b) => a.name.localeCompare(b.name));
};

function openForm(isNew) {
  const st = (!sync.state.viewId && sync.raw() && sync.raw().setup) || null;
  const teams = round && round.teams.length ? round.teams.map(t => ({ id: t.id, name: t.name, players: t.players }))
    : [1, 2, 3, 4].map(n => ({ id: 't' + n, name: 'Team ' + n, players: '' }));
  form = {
    isNew, rid: isNew ? newId() : round.id, teams,
    name: isNew ? 'Golf Scramble' : round.name, date: isNew ? today() : round.date,
    courseId: '', courseName: isNew ? '' : st.course.name, pars: isNew ? '' : st.course.pars, base: isNew ? '' : JSON.stringify(st),
    mulligans: st ? !!st.mulligans : true, phoneAlerts: st ? st.phoneAlerts : 'all', msg: ''
  };
  renderSetup(); showTab('admin'); scrollTo(0, 0);
}

function readForm() {               // copy what's typed into the form before any redraw
  if (!form) return;
  document.querySelectorAll('#tab-admin [data-f]').forEach(i => { form[i.dataset.f] = i.value; });
  document.querySelectorAll('#tab-admin [data-tn]').forEach(i => { form.teams[i.dataset.tn].name = i.value; });
  document.querySelectorAll('#tab-admin [data-tp]').forEach(i => { form.teams[i.dataset.tp].players = i.value; });
}

function renderSetup() {
  const el = $('#tab-admin');
  if (!store.get('admin')) {
    form = null;
    el.innerHTML = `<h2>Admin</h2><p>For the host: set up rounds, courses and teams, and send announcements.</p>
      <form id="code-form"><label>Admin code<input id="code" type="password" inputmode="numeric" autocomplete="off" maxlength="12"></label>
      <p class="msg" id="code-msg" role="alert"></p><button class="primary">Unlock</button></form>`;
    return;
  }
  if (!form) {
    const live = round && !sync.state.viewId;
    el.innerHTML = `
      ${live ? `<h2>Announcement</h2>
        ${round.notice ? `<p class="now">Showing now: ${esc(round.notice.text)}</p><button class="ghost" data-act="clear-notice">Clear it</button>` : ''}
        <form id="notice-form"><label>Message to every phone<textarea id="notice-text" rows="2" maxlength="140"></textarea></label>
        <div class="presets">${QUICK_NOTICES.map((q, i) => `<button type="button" class="ghost small" data-notice="${i}">${esc(q)}</button>`).join('')}</div>
        <button class="primary">Send to everyone</button></form>
        <p>${round.phoneAlerts === 'off' ? 'Locked-phone alerts are off for this round, so this shows in the app only.' : 'It also goes to locked phones that have ntfy.'}</p>
        <h2>This round</h2><p>${esc(round.courseName)}, ${esc(niceDate(round.date))}. ${round.teams.length} teams.</p>
        <button class="primary" data-act="edit-round">Change teams or course</button>` : '<h2>Rounds</h2>'}
      <button class="${live ? 'ghost' : 'primary'}" data-act="new-round">Start a new round</button>
      <p class="hint">To fix any team's score, use the Score tab. To delete a chat message, use the Chat tab.</p>
      <h2>Admin code</h2>
      <form id="newcode-form"><label>New code (4 to 12 digits)<input id="newcode" inputmode="numeric" autocomplete="off" maxlength="12"></label><button class="ghost">Change the code</button></form>
      <button class="ghost" data-act="lock">Lock admin on this phone</button>`;
    return;
  }
  const f = form, picked = courses().find(c => c.id === f.courseId);
  el.innerHTML = `
    <h2>${f.isNew ? 'New round' : 'Change this round'}</h2>
    <label>Name of the round<input data-f="name" maxlength="40" value="${esc(f.name)}"></label>
    <label>Date<input type="date" data-f="date" value="${esc(f.date)}"></label>
    <h2>Course</h2>
    <label>Pick a saved course<select id="course-pick"><option value="">${f.pars && !f.courseId ? 'Keep the pars below' : 'Choose…'}</option>
      ${courses().map(c => `<option value="${esc(c.id)}" ${c.id === f.courseId ? 'selected' : ''}>${esc(c.name)} (${c.pars.length} holes, par ${parTotal(c.pars)})</option>`).join('')}</select></label>
    ${picked && picked.saved ? '<button class="ghost small" data-act="delete-course">Delete this saved course</button>' : ''}
    <details ${f.adding ? 'open' : ''}><summary>Add a new course</summary>
      <p>Paste the par row from the scorecard. On an iPhone you can hold your finger on the numbers in a photo to copy them.</p>
      <textarea id="paste" rows="3" placeholder="Par 4 5 3 4 4 3 4 4 5 …"></textarea>
      <button class="ghost" data-act="read-pars">Read the pars</button>
      <label class="file">Or upload a text or CSV file<input type="file" id="course-file" accept=".csv,.txt,text/csv,text/plain"></label>
      <button class="ghost" data-act="blank-18">Tap in 18 holes</button> <button class="ghost" data-act="blank-9">Tap in 9 holes</button></details>
    ${f.pars ? `<label>Course name<input data-f="courseName" maxlength="40" value="${esc(f.courseName)}" placeholder="Name this course"></label>
      <p>Tap a par to change it. Total: <b>par ${parTotal(f.pars)}</b></p>
      <div class="pars">${[...f.pars].map((p, i) => `<button data-par="${i}" aria-label="Hole ${i + 1}, par ${p}"><small>${i + 1}</small>${p}</button>`).join('')}</div>` : ''}
    <h2>Teams</h2>
    ${f.teams.map((t, i) => `<div class="team-row"><div><input data-tn="${i}" maxlength="24" aria-label="Team ${i + 1} name" placeholder="Team name" value="${esc(t.name)}">
      <input data-tp="${i}" maxlength="80" aria-label="Team ${i + 1} players" placeholder="Players (optional)" value="${esc(t.players)}"></div>
      <button class="ghost" data-drop="${i}" aria-label="Remove team ${i + 1}">Remove</button></div>`).join('')}
    ${f.teams.length < MAX_TEAMS ? '<button class="ghost" data-act="add-team">Add a team</button>' : ''}
    <h2>Options</h2>
    <button data-act="form-mulligans" class="toggle ${f.mulligans ? 'on' : ''}" aria-pressed="${f.mulligans}">Track mulligans: ${f.mulligans ? 'Yes' : 'No'}</button>
    <label>Locked-phone alerts for<select data-f="phoneAlerts">${Object.entries(ALERTS).map(([k, v]) => `<option value="${k}" ${k === f.phoneAlerts ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <p class="msg" role="alert">${esc(f.msg)}</p>
    <button class="primary" data-act="save-round" ${f.busy ? 'disabled' : ''}>${f.busy ? 'Saving…' : f.isNew ? 'Start this round on every phone' : 'Save changes'}</button>
    <button class="ghost" data-act="cancel-form">Cancel</button>`;
}
const redrawForm = change => { readForm(); change(form); renderSetup(); };

function usePars(text) {
  const r = parsePars(text);
  redrawForm(f => {
    f.adding = true;
    if (r.error) f.msg = r.error;
    else Object.assign(f, { pars: r.pars, courseId: '', courseName: '', adding: false, msg: '' });
  });
  if (r.error) toast(r.error, 'plain'); else toast(`Found ${r.pars.length} holes, par ${parTotal(r.pars)}. Check them below.`, 'plain');
}

async function saveRound() {
  readForm();
  const f = form, name = f.name.trim(), courseName = f.courseName.trim();
  const teams = f.teams.map(t => ({ ...t, name: t.name.trim(), players: t.players.trim() }));
  const names = teams.map(t => t.name.toLowerCase());
  const moved = !f.isNew && (sync.state.liveId !== f.rid || JSON.stringify((sync.raw() || {}).setup) !== f.base);
  f.msg = moved ? 'Someone else changed the setup while you had this open. Tap Cancel, then open it again.'
    : !name ? 'Give the round a name.' : !f.date ? 'Pick a date.' : !validPars(f.pars) ? 'Pick or add a course first.' : !courseName ? 'Give the course a name.'
    : teams.length < 2 ? 'Add at least two teams.' : names.includes('') ? 'Every team needs a name.'
      : new Set(names).size < names.length ? 'Two teams have the same name.' : '';
  if (f.msg) return renderSetup();
  if (f.isNew && round && !sync.state.viewId && !leaderboard(round).every(r => r.done)
    && !confirm('This moves every phone to the new round. The old one is kept under Past rounds. Go ahead?')) return;
  f.busy = true; renderSetup();
  const setup = {
    name, date: f.date, course: { name: courseName, pars: f.pars }, mulligans: f.mulligans, phoneAlerts: f.phoneAlerts,
    teams: Object.fromEntries(teams.map((t, i) => [t.id, { name: t.name, players: t.players, order: i }]))
  };
  try {
    // The same name means the same course, so correcting a par updates it instead of adding a copy.
    const same = courses().find(c => c.name.toLowerCase() === courseName.toLowerCase());
    const add = !same || same.pars !== f.pars ? { [same ? same.id : newId()]: { name: courseName, pars: f.pars } } : {};
    await sync.saveSetup(f.rid, setup, f.isNew, add);
    form = null; past = null; renderMore();
    if (f.isNew) sync.view(null);
    showTab('board'); render();
    toast(f.isNew ? 'The round is live on every phone.' : 'Saved on every phone.', 'plain');
  } catch (err) {
    f.busy = false;
    f.msg = /permission/i.test(err.code || err.message) ? 'Your admin code was refused. Tap Cancel, then Lock admin, and enter it again.' : 'Not saved: no signal. Try again in a moment.';
    renderSetup();
  }
}

// ---------- alerts ----------
let audio = null;
document.addEventListener('pointerup', () => { // iPhones only allow sound that a tap has switched on
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch { /* no sound here */ }
});
function chime(good) {
  if (!audio || audio.state !== 'running') return;
  (good ? [523, 659, 784, 1047] : [523, 659]).forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.14;
    o.frequency.value = f; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4); o.start(t); o.stop(t + 0.42);
  });
}
function toast(text, cls = '') {
  const d = document.createElement('div');
  d.className = 'toast ' + cls; d.textContent = text;
  // Never bury the screen: one note about your own taps, and at most two alerts.
  const box = $('#toasts'), old = [...box.children].filter(x => x.classList.contains('plain') === (cls === 'plain'));
  old.slice(0, Math.max(0, old.length - (cls === 'plain' ? 0 : 1))).forEach(x => x.remove());
  box.append(d); setTimeout(() => d.remove(), cls === 'plain' ? 4000 : 8000);
}
function onScores(before, after) {
  if (alertsOn === 'off' || !round) return;
  const list = newScores(round, before, after).filter(e => e.team.id !== myTeam && (alertsOn === 'all' || isGood(e.strokes, e.par)));
  if (!list.length) return;
  if (list.length > 2) toast(`${list.length} new scores came in. See Latest scores.`);
  else list.forEach(e => toast(describeScore(e), isGood(e.strokes, e.par) ? 'good' : ''));
  chime(list.some(e => isGood(e.strokes, e.par)));
}
// Runs on the scorer's phone once the server has the score. ntfy passes it on to locked phones.
function onConfirmed(p) {
  if (!round || p.rid !== round.id || round.phoneAlerts === 'off' || !CONFIG.ntfyTopic) return;
  const team = round.teams.find(t => t.id === p.tid), par = round.pars[p.hole - 1];
  if (!team || !par || (round.phoneAlerts === 'good' && !isGood(p.s, par))) return;
  const row = leaderboard(round).find(r => r.team.id === p.tid);
  sendPush(JSON.stringify({
    topic: CONFIG.ntfyTopic, title: describeScore({ team, hole: p.hole, par, strokes: p.s }),
    message: `${team.name} is now ${fmtToPar(row.toPar)} thru ${row.thru}.`, click: appUrl()
  }));
}
function sendPush(body, tries = 3) {
  fetch('https://ntfy.sh/', { method: 'POST', body }).catch(() => { if (tries > 1) setTimeout(() => sendPush(body, tries - 1), 5000); });
}
function onDropped(p) {
  if (p.s) toast(`Your ${p.s} on hole ${p.hole} was not saved: the host removed that team.`);
}

// ---------- taps ----------
function showTab(t) {
  tab = t;
  ['board', 'card', 'score', 'chat', 'admin'].forEach(x => { $('#tab-' + x).hidden = x !== t; });
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $('#admin').classList.toggle('on', t === 'admin');
  if (t === 'chat') renderChat();
}
function setDraft(change) {
  const saved = getScore(round, myTeam, hole);
  draft ||= { s: saved ? saved.s : round.pars[hole - 1], m: saved ? saved.m : false };
  change(draft); renderScore();
}
const copy = async text => { try { await navigator.clipboard.writeText(text); toast('Copied.', 'plain'); } catch { prompt('Copy this:', text); } };

const ACTIONS = {
  minus: () => setDraft(d => { d.s = Math.max(1, d.s - 1); }),
  plus: () => setDraft(d => { d.s = Math.min(MAX_STROKES, d.s + 1); }),
  mulligan: () => setDraft(d => { d.m = !d.m; }),
  'save-score'() {
    const saved = getScore(round, myTeam, hole), was = hole;
    const v = draft || { s: saved ? saved.s : round.pars[hole - 1], m: saved ? saved.m : false };
    draft = null;
    sync.saveScore(myTeam, was, v.s, v.m);
    hole = nextOpenHole(round, myTeam, was); renderScore();
    toast(`Hole ${was}: ${v.s} saved.`, 'plain');
  },
  'clear-score'() { if (confirm(`Clear hole ${hole}?`)) { draft = null; sync.saveScore(myTeam, hole, 0, false); } },
  alerts() {
    const k = Object.keys(ALERTS); alertsOn = k[(k.indexOf(alertsOn) + 1) % k.length]; store.set('alerts', alertsOn); render();
    toast('Alerts on this phone: ' + ALERTS[alertsOn], 'plain');
  },
  'back-live': () => sync.view(null),
  admin() { if (!form) renderSetup(); showTab('admin'); scrollTo(0, 0); },
  lock() { store.set('admin', null); renderSetup(); renderMore(); renderChat(); toast('Admin is locked on this phone.', 'plain'); },
  'clear-notice': () => announce(null),
  'new-round'() { if (store.get('admin')) return openForm(true); ACTIONS.admin(); },
  'edit-round': () => openForm(false),
  'cancel-form': () => { if (form.busy) return; form = null; renderSetup(); },
  'save-round': saveRound,
  'read-pars': () => usePars($('#paste').value),
  'blank-18': () => redrawForm(f => Object.assign(f, { pars: '4'.repeat(18), courseId: '', courseName: '', msg: '' })),
  'blank-9': () => redrawForm(f => Object.assign(f, { pars: '4'.repeat(9), courseId: '', courseName: '', msg: '' })),
  'add-team': () => redrawForm(f => f.teams.push({ id: newId(), name: '', players: '' })),
  'form-mulligans': () => redrawForm(f => { f.mulligans = !f.mulligans; }),
  async 'delete-course'() {
    if (!confirm('Delete this saved course? Rounds already played on it are kept.')) return;
    try { await sync.deleteCourse(form.courseId); redrawForm(f => { f.courseId = ''; }); } catch (err) { toast(adminError(err), 'plain'); }
  },
  async share() {
    if (navigator.share) { try { await navigator.share({ title: 'Golf Scramble', url: appUrl() }); } catch { /* closed the sheet */ } } else copy(appUrl());
  },
  'copy-topic': () => copy(CONFIG.ntfyTopic),
  async 'show-past'() {
    try {
      const all = await sync.allRounds();
      past = Object.entries(all).map(([id, r]) => readRound(id, r)).filter(r => r && r.id !== sync.state.liveId)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
      renderMore();
    } catch { toast('Could not load past rounds. Try again with signal.', 'plain'); }
  }
};

document.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.tab) { showTab(d.tab); if (d.tab === 'score' && round && !sync.state.viewId && myTeam && !draft) { hole = nextOpenHole(round, myTeam, hole ? hole - 1 : 0); renderScore(); } scrollTo(0, 0); }
  else if (d.team) { myTeam = d.team; store.set('team', { rid: round.id, tid: myTeam }); draft = null; hole = nextOpenHole(round, myTeam); renderScore(); }
  else if (d.hole) { hole = Number(d.hole); draft = null; renderScore(); }
  else if (d.par) redrawForm(f => { const a = [...f.pars]; a[d.par] = { 3: '4', 4: '5', 5: '6', 6: '3' }[a[d.par]]; f.pars = a.join(''); });
  else if (d.drop) {
    const t = form.teams[d.drop];
    if (!form.isNew && Object.values((round.scores || {})[t.id] || {}).some(x => x.s) && !confirm(`${t.name} already has scores. Remove them anyway?`)) return;
    redrawForm(f => f.teams.splice(d.drop, 1));
  } else if (d.view) { past = null; renderMore(); sync.view(d.view); showTab('board'); }
  else if (d.live) {
    if (!confirm('Move every phone to this round?')) return;
    try { await sync.makeLive(d.live); past = null; sync.view(null); renderMore(); showTab('board'); } catch (err) { toast(adminError(err), 'plain'); }
  } else if (d.quick) sendChat(d.quick);
  else if (d.notice) { $('#notice-text').value = QUICK_NOTICES[d.notice]; }
  else if (d.unchat) {
    if (!confirm('Delete this message for everyone?')) return;
    try { await sync.deleteChat(d.unchat); } catch (err) { toast(adminError(err), 'plain'); }
  } else if (ACTIONS[d.act]) ACTIONS[d.act]();
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'chat-form') sendChat($('#chat-text').value);
  else if (e.target.id === 'notice-form') { const t = $('#notice-text').value.trim(); if (t) announce(t); }
  else if (e.target.id === 'code-form') {
    const code = $('#code').value.trim(), msg = $('#code-msg');
    msg.textContent = 'Checking…';
    try {
      if (!/^[0-9]{4,12}$/.test(code)) throw new Error('permission');
      if (await sync.unlock(code)) toast('This is now the admin code.', 'plain');
      renderSetup(); renderMore(); renderChat(); }
    catch (err) { msg.textContent = isRefused(err) ? 'That code is not right. If no code has been set yet, the new Firebase rules may not be in (docs/SETUP.md, step 1).' : 'No signal. Try again in a moment.'; }
  } else if (e.target.id === 'newcode-form') {
    const code = $('#newcode').value.trim();
    if (!/^[0-9]{4,12}$/.test(code)) return toast('Use 4 to 12 digits.', 'plain');
    try { await sync.changeCode(code); renderSetup(); toast('The admin code is changed.', 'plain'); } catch (err) { toast(adminError(err), 'plain'); }
  }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'course-pick') {
    const c = courses().find(x => x.id === e.target.value);
    redrawForm(f => { f.courseId = c ? c.id : ''; if (c) Object.assign(f, { courseName: c.name, pars: c.pars, adding: false, msg: '' }); });
  } else if (e.target.id === 'course-file' && e.target.files[0]) usePars(await e.target.files[0].text());
});

window.appBusy = () => !!(form || draft || $('#chat-text').value || [...document.querySelectorAll('#tab-admin input, #tab-admin textarea')].some(i => i.value));
$('#chat-name').value = store.get('name') || '';
renderMore();
render();

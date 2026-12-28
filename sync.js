// Everything that talks to Firebase. A score goes into an outbox on this phone first and leaves it only
// when the server confirms it, so losing signal or closing the app never loses a score.
import { mergePending } from './logic.js';

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('gs:' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('gs:' + k, JSON.stringify(v)); } catch { /* private mode: keep going in memory */ } }
};
export { store };

export function startSync(cfg, { onChange, onScores, onConfirmed, onDropped }) {
  const fb = window.firebase;
  fb.initializeApp(cfg.firebase);
  const db = fb.database();

  const cached = store.get('cache') || {};
  const s = {
    connected: false, everConnected: false, denied: false, writeDenied: false, loaded: false,
    liveId: cached.liveId || null, viewId: null, raw: cached.raw || null, courses: cached.courses || {},
    pending: store.get('outbox') || []
  };
  let offset = 0, roundRef = null, watching = null, baseline = null;
  const sending = new Set();

  // Refused: say so on screen, and keep asking, so fixed rules are picked up without reopening the app.
  let retry = null;
  const denied = err => {
    console.error('Firebase refused:', err); s.denied = true; onChange();
    retry ||= setTimeout(() => { retry = null; listen(); }, 10000);
  };
  const answered = () => { s.denied = false; };

  // Setup changes are sent once, now or not at all. The Firebase library would queue them and
  // could start a round minutes after the host was told it had failed.
  async function sendNow(changes) {
    if (!s.connected) throw new Error('offline');
    const url = new URL(cfg.firebase.databaseURL); url.pathname = '/.json';
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 10000);
    try {
      const r = await fetch(url, { method: 'PATCH', body: JSON.stringify(changes), signal: stop.signal });
      if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'permission' : 'server ' + r.status);
    } finally { clearTimeout(timer); }
  }
  // Setup changes carry the admin code. The database checks it against a copy that no phone can read.
  // The code is tied to the time n, so what is stored from the last change can't be used again.
  let lastProof = 0;
  function asAdmin(changes, code = store.get('admin')) {
    lastProof = Math.max(Math.round(serverNow()), lastProof + 1);
    return sendNow({ ...changes, proof: { code: `${code || ''}:${lastProof}`, n: String(lastProof) } });
  }
  const serverNow = () => Date.now() + offset;
  const saveCache = () => { if (!s.viewId) store.set('cache', { liveId: s.liveId, raw: s.raw, courses: s.courses }); };
  const saveOutbox = () => store.set('outbox', s.pending);

  db.ref('.info/serverTimeOffset').on('value', x => { offset = x.val() || 0; });
  db.ref('.info/connected').on('value', x => {
    s.connected = !!x.val();
    if (s.connected) { s.everConnected = true; flush(); }
    onChange();
  });
  function listen() {
    db.ref('courses').off(); db.ref('current').off();
    db.ref('courses').on('value', x => { answered(); s.courses = x.val() || {}; saveCache(); onChange(); }, denied);
    db.ref('current').on('value', x => {
      answered(); s.liveId = x.val();
      if (!s.liveId) { s.loaded = true; s.raw = null; }
      if (!s.viewId) watch(s.liveId);
      onChange();
    }, denied);
    if (watching) { const id = watching; watching = null; watch(id); }
  }
  listen();
  setInterval(() => flush(), 20000); // a score that was refused or stalled gets another go

  function watch(id) {
    if (id === watching) return;
    if (roundRef) roundRef.off();
    roundRef = null; watching = id; baseline = null;
    if (!id) return;
    const kept = store.get('cache') || {};
    if (!s.raw || s.rawId !== id) s.raw = kept.liveId === id ? kept.raw : null;
    s.rawId = id;
    roundRef = db.ref('rounds/' + id);
    roundRef.on('value', x => {
      const before = baseline;
      answered(); s.raw = x.val(); s.loaded = true; baseline = (s.raw && s.raw.scores) || {};
      saveCache(); onChange();
      if (before && !s.viewId) onScores(before, baseline);
    }, denied);
  }

  function drop(p) {
    s.pending = s.pending.filter(q => q !== p); saveOutbox(); s.writeDenied = false;
    onDropped(p); onChange();
  }
  async function send(p) {
    const teams = p.rid === watching && s.raw && s.raw.setup && s.raw.setup.teams;
    if (teams && !teams[p.tid]) { // the host removed this team, so there is nowhere to send it
      drop(p);
      return;
    }
    p.at = Math.min(p.at, serverNow() + 30000); // a phone whose clock was far ahead while offline
    const key = [p.rid, p.tid, p.hole, p.at].join('/');
    if (sending.has(key)) return;
    sending.add(key); saveOutbox();
    let previous = null;
    try {
      const res = await db.ref(`rounds/${p.rid}/scores/${p.tid}/h${p.hole}`).transaction(cur => {
        previous = cur;
        if (cur && cur.at > p.at) return undefined; // someone saved a newer one: theirs stays
        return { s: p.s, m: p.m, at: p.at };
      }, undefined, false);
      s.pending = s.pending.filter(q => q !== p); saveOutbox(); s.writeDenied = false;
      // The same time means this very score got in before the signal dropped, so its alert is still owed.
      if (res.committed && p.s > 0 && (!previous || previous.s !== p.s || previous.at === p.at)) onConfirmed(p);
    } catch (err) {
      // A dropped connection is retried on reconnect. A refusal is shown, and the score stays on this phone.
      if (/permission/i.test(err.code || err.message || '')) {
        // Refused because the host removed the team? Then it has nowhere to go. Otherwise say so on screen.
        const gone = await db.ref(`rounds/${p.rid}/setup`).once('value')
          .then(x => x.exists() && !x.child('teams/' + p.tid).exists()).catch(() => false);
        if (gone) drop(p);
        else { console.error('Firebase refused a score:', err); s.writeDenied = true; }
      }
      else if (s.connected) setTimeout(flush, 3000);
    } finally { sending.delete(key); onChange(); }
  }
  function flush() { if (s.connected) s.pending.forEach(send); }

  return {
    state: s,
    // The round on screen, with this phone's unsent scores on top.
    raw: () => s.raw && { ...s.raw, scores: mergePending(s.raw.scores, s.pending, watching || s.liveId) },
    roundId: () => watching || s.liveId,
    saveScore(tid, hole, strokes, mulligan) {
      const rid = watching || s.liveId;
      // Never older than what is on screen, even if this phone's clock is slow.
      const shown = (((mergePending((s.raw || {}).scores, s.pending, rid))[tid] || {})['h' + hole] || {}).at || 0;
      const p = { rid, tid, hole, s: strokes, m: mulligan, at: Math.max(serverNow(), shown + 1) };
      s.pending = s.pending.filter(q => !(q.rid === rid && q.tid === tid && q.hole === hole)).concat(p);
      saveOutbox(); onChange(); flush();
    },
    saveSetup(rid, setup, makeLive, courses = {}) {
      const up = { [`rounds/${rid}/setup`]: setup };
      for (const [id, c] of Object.entries(courses)) up['courses/' + id] = c;
      if (makeLive) up.current = rid;
      return asAdmin(up);
    },
    makeLive: rid => asAdmin({ current: rid }),
    deleteCourse: id => asAdmin({ ['courses/' + id]: null }),
    // Returns true when no code existed yet, so this one is now the admin code. The rules allow that only once.
    async unlock(code) {
      let first = false;
      try { await asAdmin({}, code); } catch (err) {
        if (!/permission/.test(err.message)) throw err;
        await sendNow({ secret: { code } }); first = true;
      }
      store.set('admin', code);
      return first;
    },
    async changeCode(code) { await asAdmin({ 'secret/code': code }); store.set('admin', code); },
    announce: text => asAdmin({ [`rounds/${s.liveId}/notice`]: text ? { text, at: { '.sv': 'timestamp' } } : null }),
    sendChat: (id, m) => sendNow({ [`rounds/${s.liveId}/chat/${id}`]: { ...m, at: { '.sv': 'timestamp' } } }),
    deleteChat: id => asAdmin({ [`rounds/${s.liveId}/chat/${id}`]: null }),
    async allRounds() {
      if (!s.connected) throw new Error('offline');
      return (await db.ref('rounds').once('value')).val() || {};
    },
    view(rid) { s.viewId = rid && rid !== s.liveId ? rid : null; watch(s.viewId || s.liveId); onChange(); }
  };
}

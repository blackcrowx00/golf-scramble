// Pure scoring and parsing rules. No page, no network, no clock: everything here is tested in tests/logic.test.js.

export const MAX_TEAMS = 8;
export const MAX_STROKES = 15;
export const TEAM_COLORS = ['#C62F3B', '#1F7A8C', '#C98A0C', '#6B4FA0', '#2F7D3B', '#B4532A', '#2F5DA8', '#8C2F6B'];

// Courses from the two earlier builds, so there is something to pick on day one.
export const STARTER_COURSES = [
  { id: 'maxbatch', name: 'Max Batch course', pars: '453443445443545434' },
  { id: 'firstscramble', name: 'First scramble course', pars: '455343344434543444' }
];

export const validPars = s => typeof s === 'string' && /^[3-6]{9}([3-6]{9})?$/.test(s);
export const parTotal = s => [...s].reduce((a, c) => a + Number(c), 0);
export const fmtToPar = n => (n === 0 ? 'E' : n > 0 ? '+' + n : '−' + Math.abs(n));

export function scoreLabel(strokes, par) {
  if (strokes === 1) return 'Hole in one';
  const d = strokes - par;
  if (d <= -3) return 'Albatross';
  return { '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' }[d] || '+' + d;
}
export const scoreClass = d => (d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? '' : d === 1 ? 'bogey' : 'double');

// Turns what is stored in Firebase into one simple shape. Returns null when there is no usable round.
export function readRound(id, raw) {
  const st = raw && raw.setup;
  if (!st || !st.course || !validPars(st.course.pars)) return null;
  const teams = Object.entries(st.teams || {})
    .map(([tid, t]) => ({ id: tid, name: String(t.name), players: String(t.players || ''), order: Number(t.order) || 0 }))
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
    .map((t, i) => ({ ...t, color: TEAM_COLORS[i % TEAM_COLORS.length] }));
  return {
    id, name: st.name, date: st.date, courseName: st.course.name, pars: [...st.course.pars].map(Number),
    teams, mulligans: !!st.mulligans, phoneAlerts: st.phoneAlerts || 'off', scores: raw.scores || {},
    notice: raw.notice && raw.notice.text ? raw.notice : null,
    chat: Object.entries(raw.chat || {}).map(([mid, m]) => ({ id: mid, ...m })).sort((a, b) => b.at - a.at)
  };
}

// A stored score of 0 means "cleared". Returns null when the hole has no score.
export function getScore(round, tid, hole) {
  const v = ((round.scores || {})[tid] || {})['h' + hole];
  return v && v.s > 0 ? v : null;
}

export function teamStats(round, tid) {
  let thru = 0, strokes = 0, toPar = 0, mulligans = 0;
  round.pars.forEach((par, i) => {
    const v = getScore(round, tid, i + 1);
    if (!v) return;
    thru++; strokes += v.s; toPar += v.s - par; if (v.m) mulligans++;
  });
  return { thru, strokes, toPar, mulligans, done: thru === round.pars.length };
}

// Best score first. Teams that haven't started go last, with no position.
export function leaderboard(round) {
  const rows = round.teams.map(t => ({ team: t, ...teamStats(round, t.id) }));
  rows.sort((a, b) => (b.thru > 0) - (a.thru > 0) || a.toPar - b.toPar || b.thru - a.thru || a.team.order - b.team.order);
  const started = rows.filter(r => r.thru > 0);
  return rows.map(r => {
    if (!r.thru) return { ...r, pos: '–' };
    const same = started.filter(x => x.toPar === r.toPar).length;
    const pos = started.findIndex(x => x.toPar === r.toPar) + 1;
    return { ...r, pos: (same > 1 ? 'T' : '') + pos };
  });
}

// The next hole without a score, going forward and wrapping past the last, so shotgun starts work.
export function nextOpenHole(round, tid, after = 0) {
  const n = round.pars.length;
  for (let i = 0; i < n; i++) {
    const h = ((after + i) % n) + 1;
    if (!getScore(round, tid, h)) return h;
  }
  return Math.min(Math.max(after, 1), n);
}

export const isGood = (strokes, par) => strokes < par || strokes === 1;

// What changed between two copies of the same round's scores.
export function newScores(round, before, after) {
  const out = [];
  for (const team of round.teams) {
    round.pars.forEach((par, i) => {
      const hole = i + 1;
      const a = getScore({ scores: before }, team.id, hole), b = getScore({ scores: after }, team.id, hole);
      if (b && (!a || a.s !== b.s)) out.push({ team, hole, par, strokes: b.s, mulligan: !!b.m, at: b.at });
    });
  }
  return out.sort((x, y) => x.at - y.at);
}

export const latestScores = (round, limit) => newScores(round, {}, round.scores).reverse().slice(0, limit);

export const describeScore = e => `${e.team.name}: ${scoreLabel(e.strokes, e.par)} on hole ${e.hole} (${e.strokes} on a par ${e.par})`;

// Puts scores still waiting on this phone on top of what the server sent. The newer one wins.
export function mergePending(scores, pending, roundId) {
  const out = structuredClone(scores || {});
  for (const p of pending) {
    if (p.rid !== roundId) continue;
    const cur = (out[p.tid] || {})['h' + p.hole];
    if (cur && cur.at > p.at) continue;
    (out[p.tid] ||= {})['h' + p.hole] = { s: p.s, m: p.m, at: p.at };
  }
  return out;
}

// Finds 9 or 18 pars in pasted text, a scorecard copied off a photo, or a CSV file.
export function parsePars(text) {
  const src = String(text || '');
  const nums = s => (s.match(/\d+/g) || []);
  const good = list => {
    const p = list.filter(x => /^[3-6]$/.test(x)).join('');
    return validPars(p) ? p : null;
  };
  const lines = src.split(/\r?\n/).filter(l => l.trim());

  // A solid run of digits, like 453443445443545434
  const glued = nums(src).filter(validPars);
  if (glued.length === 1) return { pars: glued[0] };
  if (glued.length === 2 && glued.every(g => g.length === 9)) return { pars: glued.join('') };

  // Two columns: hole number, then par
  const pairs = lines.map(nums).filter(a => a.length >= 2);
  if ((pairs.length === 9 || pairs.length === 18) && pairs.every((a, i) => Number(a[0]) === i + 1)) {
    const p = pairs.map(a => a[1]).join('');
    if (validPars(p)) return { pars: p };
  }

  // Lines that start with "Par"
  const parLines = lines.filter(l => /^\W*par\b/i.test(l));
  if (parLines.length) {
    const each = [...new Set(parLines.map(l => good(nums(l))).filter(Boolean))];
    const all = good(parLines.flatMap(nums));
    if (all) return { pars: all };
    if (each.length === 1) return { pars: each[0] };
  }

  // Anything else: drop runs of hole numbers (1 to 9, 10 to 18), then look at what's left
  const rest = nums(src);
  for (const start of [1, 10]) {
    for (let i = 0; i + 9 <= rest.length; i++) {
      if (rest.slice(i, i + 9).every((x, k) => Number(x) === start + k)) { rest.splice(i, 9); i--; }
    }
  }
  const p = good(rest);
  if (p) return { pars: p };
  const found = rest.filter(x => /^[3-6]$/.test(x)).length;
  return { error: `I found ${found} pars, but a course needs 9 or 18. Paste just the par row, or tap the pars in below.` };
}

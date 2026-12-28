// Several pretend phones against the Firebase emulator, using the real firebase-rules.json.
// Run with: npm run test:phones   (add SHOTS=<folder> to save screenshots)
import http from 'node:http';
import net from 'node:net';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const [dbHost, dbPort] = (process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000').split(':');
const NS = 'demo-golf-default-rtdb', DB = `http://${dbHost}:${dbPort}`;
const root = new URL('../', import.meta.url);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' };
const web = http.createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { 'content-type': TYPES[p.split('.').pop()] || 'text/plain' }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
await new Promise(ok => web.once('listening', ok));
const APP = `http://127.0.0.1:${web.address().port}/`;

// Each phone gets its own line to the database, so its signal can be cut.
// Lines use 4-digit ports like the database's own, so swapping the port keeps every message the same length.
let nextPort = 9101;
async function line() {
  const live = new Set(); let up = true, mode = '';
  const srv = net.createServer(a => {
    if (!up) return a.destroy();
    const b = net.connect(Number(dbPort), dbHost);
    for (const [x, y] of [[a, b], [b, a]]) { live.add(x); x.on('error', () => {}); x.on('close', () => { live.delete(x); y.destroy(); }); }
    a.on('data', d => { if (mode !== 'stalled') b.write(d); });
    b.on('data', d => mode || a.write(Buffer.from(d.toString('latin1').replaceAll(`127.0.0.1:${dbPort}`, `127.0.0.1:${srv.address().port}`), 'latin1')));
  }).listen(nextPort++, '127.0.0.1');
  await new Promise(ok => srv.once('listening', ok));
  return { port: srv.address().port, cut() { up = false; live.forEach(s => s.destroy()); }, restore() { up = true; mode = ''; },
    stall() { mode = 'stalled'; }, deaf() { mode = 'deaf'; } }; // deaf: sends still arrive, answers don't
}

const browser = await chromium.launch(), pushes = [], problems = [];
async function phone(name) {
  const signal = await line();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript',
    body: `export const CONFIG = { ntfyTopic: 'test', firebase: { apiKey: 'x', projectId: 'demo-golf', databaseURL: 'http://127.0.0.1:${signal.port}?ns=${NS}' } };` }));
  await ctx.route('https://ntfy.sh/**', r => { pushes.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 200, body: '{}' }); });
  const open = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', e => problems.push(`${name}: ${e.message}`));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(9000);
    await p.goto(APP);
    return p;
  };
  return { name, signal, ctx, open, page: await open() };
}
const shot = async (p, n, keepAlerts) => {
  if (!process.env.SHOTS) return;
  const css = keepAlerts ? null : await p.addStyleTag({ content: '#toasts{visibility:hidden}' });
  await p.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: n === 'setup' });
  if (css) await css.evaluate(x => x.remove());
};
const tabTo = (p, t) => p.click(`nav [data-tab=${t}]`);
const see = (p, sel, text) => p.locator(sel, { hasText: text }).first().waitFor({ state: sel === '.feed' ? 'attached' : 'visible' });
const step = s => console.log('ok  ' + s);
const CODE = '2468';
async function admin(p) {
  await p.click('#admin');
  if (await p.locator('#code').count()) { await p.fill('#code', CODE); await p.click('#code-form button'); }
  await p.locator('#tab-admin [data-act=new-round]').waitFor();
}
async function more(p) { await tabTo(p, 'board'); if (!(await p.locator('#more details[open]').count())) await p.click('#more summary'); }
const get = async path => (await fetch(`${DB}/${path}.json?ns=${NS}`)).json();
const put = async (path, v) => (await fetch(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', body: JSON.stringify(v) })).status;
async function save(p, team, hole, clicks = 0) {
  await tabTo(p, 'score');
  await p.locator('.teams button', { hasText: team }).click();
  await p.click(`.holes [data-hole="${hole}"]`);
  for (let i = 0; i < Math.abs(clicks); i++) await p.click(`[data-act=${clicks < 0 ? 'minus' : 'plus'}]`);
  await p.click('[data-act=save-score]');
}

let code = 0;
try {
  const [host, ann, bo] = await Promise.all(['host', 'ann', 'bo'].map(phone));

  await see(host.page, '#tab-board', 'No round yet');
  await host.page.click('#tab-board [data-act=new-round]');
  await admin(host.page);                              // the first code ever entered becomes the code
  await host.page.click('[data-act=lock]');
  await host.page.fill('#code', '1111'); await host.page.click('#code-form button');
  await see(host.page, '#code-msg', 'not right');
  await admin(host.page); await host.page.click('#tab-admin [data-act=new-round]');
  await host.page.click('#tab-admin summary');
  await host.page.fill('#paste', 'Par 4 4 4');
  await host.page.click('[data-act=read-pars]');
  await see(host.page, '.msg', 'I found 3 pars');
  await host.page.fill('#paste', 'Hole 1 2 3 4 5 6 7 8 9\nPar 4 5 3 4 4 3 4 4 5 36\nPar 4 4 3 5 4 5 4 3 4 36');
  await host.page.click('[data-act=read-pars]');
  await host.page.fill('[data-f=courseName]', 'Pine Hills');
  for (const [i, n] of ['Birdie Bunch', "O'Malley & Sons", '<b>Bogey</b>'].entries()) await host.page.fill(`[data-tn="${i}"]`, n);
  await host.page.fill('[data-tp="0"]', 'Al, Bea, Cy, Di');
  await host.page.click('[data-drop="3"]');
  await shot(host.page, 'setup');
  await host.page.click('[data-act=save-round]');
  for (const x of [host, ann, bo]) await see(x.page, '#tab-board', '<b>Bogey</b>');
  assert.equal(await ann.page.textContent('#subtitle'), 'Pine Hills · Par 72');
  step('a pasted course and three team names reach every phone');

  await save(ann.page, 'Birdie Bunch', 1, -1);
  for (const x of [host, ann, bo]) await see(x.page, '.feed', 'Birdie Bunch: Birdie on hole 1');
  await see(bo.page, '.toast.good', 'Birdie Bunch: Birdie on hole 1 (3 on a par 4)');
  assert.equal(await ann.page.locator('.toast', { hasText: 'Birdie Bunch: Birdie' }).count(), 0);
  await tabTo(bo.page, 'board'); await shot(bo.page, 'alert', true);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].message, 'Birdie Bunch is now −1 thru 1.');
  step("every phone sees Ann's birdie, the others are alerted, and one locked-phone alert goes out");

  await bo.page.click('#alerts');                    // birdies or better
  await save(ann.page, 'Birdie Bunch', 2);
  await see(bo.page, '.feed', 'Par on hole 2');
  assert.equal(await bo.page.locator('.toast', { hasText: 'Par on hole 2' }).count(), 0);
  step('a phone set to birdies only stays quiet for a par');

  bo.signal.cut();
  await save(bo.page, "O'Malley", 1, 1);
  await save(bo.page, "O'Malley", 2);
  await see(bo.page, '#status', '2 scores saved on this phone');
  await shot(bo.page, 'no-signal');
  await bo.page.close();                              // app swiped away before it could send
  assert.equal(await host.page.locator('.feed', { hasText: "O'Malley" }).count(), 0);
  bo.signal.restore();
  bo.page = await bo.open();
  await see(host.page, '.feed', "O'Malley & Sons: Bogey on hole 1");
  await see(host.page, '.feed', "O'Malley & Sons: Par on hole 2");
  await bo.page.waitForFunction(() => localStorage['gs:outbox'] === '[]');
  step('scores entered with no signal survive closing the app, then arrive');

  bo.signal.cut();
  await bo.page.waitForTimeout(300);
  await save(bo.page, 'Birdie Bunch', 5, 3);
  await ann.page.waitForTimeout(100);
  await save(ann.page, 'Birdie Bunch', 5, -1);       // Ann corrects it later, with signal
  await see(host.page, '.feed', 'Birdie on hole 5');
  bo.signal.restore();
  await bo.page.waitForFunction(() => localStorage['gs:outbox'] === '[]', null, { timeout: 60000 });
  const live = await get('current'), t1 = Object.entries((await get(`rounds/${live}/setup/teams`))).find(([, t]) => t.name === 'Birdie Bunch')[0];
  assert.equal((await get(`rounds/${live}/scores/${t1}/h5`)).s, 3);
  step('an old score sent late does not overwrite a newer correction');

  await admin(host.page);
  await host.page.click('[data-act=edit-round]');
  await host.page.fill('[data-tn="0"]', 'Eagle Eyes');
  await host.page.click('[data-par="0"]');            // hole 1: par 4 becomes par 5
  await host.page.click('[data-act=save-round]');
  await see(ann.page, '.feed', 'Eagle Eyes: Eagle on hole 1 (3 on a par 5)');
  step('renaming a team and fixing a par mid-round updates every phone and keeps the scores');

  await save(ann.page, 'Eagle Eyes', 18);
  await see(host.page, '.feed', 'hole 18');
  await ann.page.click('.holes [data-hole="18"]');
  await ann.page.click('[data-act=mulligan]');
  await shot(ann.page, 'score');
  await ann.page.click('[data-act=save-score]');
  await tabTo(host.page, 'card'); await see(host.page, '#tab-card td sup', 'M'); await shot(host.page, 'card');
  await ann.page.click('.holes [data-hole="18"]'); await ann.page.click('[data-act=clear-score]');
  await host.page.waitForFunction(() => !document.querySelector('#tab-card td sup'));
  step('mulligans and clearing a hole work');

  await admin(host.page); await host.page.click('[data-act=new-round]');
  await host.page.fill('[data-f=name]', 'Fall Scramble');
  await host.page.selectOption('#course-pick', { label: 'First scramble course (18 holes, par 70)' });
  await host.page.click('[data-act=add-team]'); await host.page.fill('[data-tn="3"]', 'Late Entry');
  await host.page.click('[data-act=save-round]');
  await see(ann.page, '#title', 'Fall Scramble'); await see(ann.page, '.teams button', 'Late Entry');
  assert.equal(await ann.page.locator('.feed').count(), 0);
  step('a second round on another course moves every phone over with a clean board');

  await more(host.page); await host.page.click('[data-act=show-past]'); await host.page.click('[data-view]');
  await see(host.page, '#tab-board .feed', 'Eagle Eyes: Eagle on hole 1');
  await see(host.page, '#status', 'past round');
  await host.page.click('[data-act=back-live]'); await see(host.page, '#title', 'Fall Scramble');
  await admin(host.page); await shot(host.page, 'setup-home');
  step('the first round is still there under Past rounds');

  // --- Jack's review, 2026-12-27 ---
  await tabTo(ann.page, 'score');
  await see(ann.page, '#tab-score h2', 'Which team are you scoring for?');
  step('a new round asks for the team again');

  const edit = async p => { await admin(p); await p.click('[data-act=edit-round]'); };
  await edit(ann.page); await edit(host.page);
  await host.page.click('[data-act=add-team]'); await host.page.fill('[data-tn="4"]', 'Doomed');
  await host.page.click('[data-act=save-round]'); await bo.page.waitForFunction(() => document.querySelector('#tab-board').textContent.includes('Doomed'));
  await ann.page.click('[data-act=save-round]'); await see(ann.page, '.msg', 'Someone else changed the setup');
  await ann.page.click('[data-act=cancel-form]');
  step("an out-of-date setup form can't wipe out someone else's change");

  bo.signal.cut();
  await save(bo.page, 'Doomed', 1); await see(bo.page, '#status', '1 score saved on this phone');
  await edit(host.page); await host.page.click('[data-drop="4"]'); await host.page.click('[data-act=save-round]');
  await see(host.page, '.toast', 'Saved on every phone');
  bo.signal.restore();
  await bo.page.waitForFunction(() => localStorage['gs:outbox'] === '[]', null, { timeout: 60000 });
  await bo.page.waitForFunction(() => !document.querySelector('#status.bad'));
  step('a waiting score for a removed team is let go without a false alarm');

  await more(host.page); await host.page.click('[data-act=show-past]'); await host.page.click('[data-view]');
  await see(host.page, '#status', 'past round');
  host.signal.cut(); await host.page.waitForTimeout(300);
  await host.page.click('[data-act=back-live]'); await see(host.page, '#tab-board', 'Late Entry');
  host.signal.restore();
  step('coming back from a past round works with no signal');

  const before = pushes.length;
  ann.signal.deaf();
  await save(ann.page, 'Late Entry', 4, -1);
  await see(bo.page, '.feed', 'Late Entry: Birdie on hole 4');
  assert.equal(pushes.length, before);
  ann.signal.cut(); ann.signal.restore();
  await ann.page.waitForFunction(() => localStorage['gs:outbox'] === '[]', null, { timeout: 60000 });
  await ann.page.waitForTimeout(300);
  assert.equal(pushes.length, before + 1);
  step('a score whose confirmation was lost still sends its locked-phone alert, once');

  const wasLive = await get('current');
  await admin(ann.page); await ann.page.click('[data-act=new-round]');
  await ann.page.selectOption('#course-pick', { index: 1 });
  ann.signal.stall();
  await ann.page.click('[data-act=save-round]');
  await ann.page.locator('.msg', { hasText: 'Not saved' }).waitFor({ timeout: 15000 });
  await ann.page.click('[data-act=cancel-form]');
  ann.signal.cut(); ann.signal.restore();
  await ann.page.waitForTimeout(4000);
  assert.equal(await get('current'), wasLive);
  step("a round that failed to start doesn't start by itself later");

  await bo.ctx.route('https://ntfy.sh/**', r => r.abort());
  const r2 = await get('current'), S = `rounds/${r2}/scores/${t1}/`, now = Date.now(), ok = { s: 4, m: false, at: now };
  assert.equal(await put(S + 'h1', ok), 200);
  for (const [path, v] of [[S + 'h1', { ...ok, at: now - 5 }], [S + 'h19', ok], [S + 'h2', { ...ok, s: 99 }], [S + 'h2', { ...ok, s: 2.5 }],
    [S + 'h2', { ...ok, at: now + 1e9 }], [`rounds/${r2}/scores/nobody/h1`, ok], ['current', 'missing'], ['rounds', {}], ['junk', 1],
    ['courses/x', { name: 'X', pars: '999' }], ['courses/x', { name: 'X', pars: '444444444' }], [`rounds/${r2}/setup`, null],
    ['current', r2], [`rounds/${r2}/setup/name`, 'Hacked'], [`rounds/${r2}/notice`, { text: 'fake', at: { '.sv': 'timestamp' } }], ['secret', { code: '9999' }],
    ['secret', null], ['proof', null], ['proof', { code: `1111:${now}`, n: String(now) }], [`rounds/${r2}/chat`, null]]) {
    const st = await put(path, v); assert.ok(st === 401 || st === 403, `${path} ${JSON.stringify(v)} gave ${st}`);
  }
  assert.ok((await get('secret')).error && (await get('proof')).error, 'the admin code must not be readable');
  const patch = async v => (await fetch(`${DB}/.json?ns=${NS}`, { method: 'PATCH', body: JSON.stringify(v) })).status;
  assert.equal(await patch({ [`rounds/${r2}/setup/name`]: 'Hacked', proof: { code: `1111:${Date.now()}`, n: String(Date.now()) } }), 401);
  // Reusing what is left from the admin's last change (Jack, 2026-12-28)
  for (const n of [String(Date.now() + 5000), Date.now() + 5000]) {
    assert.equal(await patch({ [`rounds/${r2}/setup/name`]: 'Hacked', 'proof/n': n }), 401);
    assert.equal(await patch({ 'secret/code': '9999', 'proof/n': n }), 401);
    assert.equal(await patch({ 'proof/n': n }), 401);
  }
  assert.equal(await patch({ [`rounds/${r2}/setup/name`]: 'Hacked' }), 401);
  step('the rules refuse bad scores, junk, wiping, and any setup change without the admin code');

  await tabTo(ann.page, 'chat');
  await ann.page.fill('#chat-name', 'Ann'); await ann.page.fill('#chat-text', 'Nice <i>putt</i>!'); await ann.page.evaluate(() => { const b = document.querySelector('#chat-form .primary'); b.click(); b.click(); });
  await see(bo.page, '#nav-chat', 'Chat (1)');
  await tabTo(bo.page, 'chat'); await see(bo.page, '.chat', 'Nice <i>putt</i>!');
  await bo.page.waitForFunction(() => document.querySelector('#nav-chat').textContent === 'Chat');
  await bo.page.fill('#chat-name', 'Bo'); await bo.page.fill('#chat-text', 'half typed'); await bo.page.click('[data-quick="🔥"]');
  await see(ann.page, '.chat', '🔥');
  assert.equal(await bo.page.inputValue('#chat-text'), 'half typed');
  assert.equal(await bo.page.locator('[data-unchat]').count(), 0);
  await shot(ann.page, 'chat');
  const quiet = pushes.length;
  await tabTo(host.page, 'chat'); await host.page.locator('.chat', { hasText: 'putt' }).locator('[data-unchat]').click();
  await bo.page.waitForFunction(() => document.querySelectorAll('.chat').length === 1);
  assert.equal(pushes.length, quiet);
  step('chat reaches every phone, stays off locked phones, and only the admin can delete');

  await admin(host.page); await host.page.fill('#notice-text', 'Lunch at');
  await save(ann.page, 'Late Entry', 9); await host.page.waitForTimeout(500);
  assert.equal(await host.page.inputValue('#notice-text'), 'Lunch at', 'a score coming in must not wipe typing');
  await host.page.click('[data-notice="0"]'); await shot(host.page, 'admin'); await host.page.click('#notice-form .primary');
  for (const x of [host, ann, bo]) await see(x.page, '#notice', 'Lunch at the turn.');
  await see(bo.page, '.toast.good', 'Announcement: Lunch at the turn.');
  assert.equal(pushes.filter(x => x.message === 'Lunch at the turn.').length, 1);
  await tabTo(bo.page, 'board'); await shot(bo.page, 'notice');
  await host.page.fill('#notice-text', 'next one'); await host.page.click('[data-act=clear-notice]');
  await ann.page.waitForFunction(() => !document.querySelector('#notice').textContent);
  assert.equal(await host.page.inputValue('#notice-text'), 'next one');
  step('an announcement shows on every phone, goes to locked phones once, and clears');

  host.signal.stall();                                 // slow signal: open the form while the announcement is still going
  await host.page.fill('#notice-text', 'slow one'); await host.page.click('#notice-form .primary');
  await host.page.click('[data-act=edit-round]'); await host.page.fill('[data-tn="0"]', 'Half typed');
  assert.equal(await host.page.evaluate(() => appBusy()), true);
  await host.page.locator('.toast', { hasText: 'no signal' }).waitFor({ timeout: 15000 }); assert.equal(await host.page.inputValue('[data-tn="0"]'), 'Half typed');
  host.signal.cut(); host.signal.restore();
  await host.page.click('[data-act=cancel-form]');
  await host.page.waitForFunction(() => !document.querySelector('#status').textContent, null, { timeout: 60000 });
  await host.page.fill('#notice-text', 'fast one'); await host.page.click('#notice-form .primary'); await host.page.click('[data-act=edit-round]');
  await host.page.fill('[data-tn="0"]', 'Half typed'); await see(host.page, '.toast', 'Sent to every phone');
  assert.equal(await host.page.inputValue('[data-tn="0"]'), 'Half typed');
  await host.page.click('[data-act=cancel-form]');
  step('sending an announcement never disturbs a half-filled form');

  await host.page.fill('#newcode', '13579'); await host.page.click('#newcode-form button'); await see(host.page, '.toast', 'code is changed');
  await admin(ann.page); await ann.page.fill('#notice-text', 'x'); await ann.page.click('#notice-form .primary');
  await see(ann.page, '.toast', 'admin code was refused');
  await host.page.click('[data-act=lock]'); await see(host.page, '#code-form', 'Admin code');
  await host.page.fill('#code', '13579'); await host.page.click('#code-form button'); await see(host.page, '#tab-admin', 'This round');
  step('the admin code can be changed in the app, and the old one stops working');

  // The old bug: rules that block reading must never fail silently again.
  const good = JSON.parse(await readFile(new URL('firebase-rules.json', root), 'utf8'));
  const setRules = r => fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(r) });
  assert.equal((await setRules({ rules: { scores: { $t: { $h: { '.read': true, '.write': true } } } } })).status, 200);
  const old = await phone('old-rules');
  await see(old.page, '#status.bad', 'Scores are NOT being shared');
  await shot(old.page, 'old-rules');
  await setRules(good);
  await old.page.waitForFunction(() => !document.querySelector('#status.bad'), null, { timeout: 25000 });
  step("last time's bad rules now show a red warning, which clears when the rules are fixed");

  assert.deepEqual(problems, []);
  console.log('ALL PHONE CHECKS PASSED');
} catch (e) { code = 1; console.error('FAILED:', e); console.error('page errors:', problems); }
await browser.close(); process.exit(code);

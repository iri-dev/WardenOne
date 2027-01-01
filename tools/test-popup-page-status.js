/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* The popup says "Running" only when the page answered, and lists every site WardenOne is off on.
   Run: node tools/test-popup-page-status.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, file), 'utf8');
const POPUP = read('popup.js');
const BG = read('background.js');
const HTML = read('popup.html');

function grab(name) {
  const start = POPUP.search(new RegExp('^function ' + name + '\\(', 'm'));
  assert(start >= 0, 'missing ' + name);
  return POPUP.slice(start, POPUP.indexOf('\n}', start) + 2);
}

const config = { enabled: true, allowlist: ['b.example', 'c.example'], allowlistUntil: { 'a.example': Date.now() + 6e5, 'old.example': 1 } };
const api = new Function('config', 'describeRemaining',
  ['pausedUntilFor', 'pausedSites', 'siteDashState'].map(grab).join('\n') + '\nreturn { pausedSites, siteDashState };')(config, () => 'a while');

const say = (page) => api.siteDashState('site.example', page);
assert.strictEqual(say({ state: 'verified' }).text, 'Running');
for (const page of [undefined, null, {}, { state: 'unknown' }, { state: 'unknown', reason: 'loading' }, { state: 'unconfigured' },
  { state: 'unknown', reason: 'timeout' }, { state: 'unknown', reason: 'no-answer' }, { state: 'unknown', reason: 'stale' },
  { state: 'failed' }, { state: 'paused' }, { state: 'excluded' }, { state: 'sleeping' }]) {
  const state = say(page);
  assert.notStrictEqual(state.text, 'Running', JSON.stringify(page));
  assert(state.cls, 'only a page that answered gets the plain style: ' + JSON.stringify(page));
}
for (const page of [{ state: 'failed' }, { state: 'unknown', reason: 'no-answer' }, { state: 'unknown', reason: 'stale' }]) {
  assert.strictEqual(say(page).text, 'Not running');
  assert.strictEqual(say(page).reload, true, 'a page WardenOne is not running on offers a reload');
}
assert(/WardenOne restarted while this page was open/.test(say({ state: 'unknown', reason: 'no-answer', restarted: true }).line), 'a page cut off by a restart says why');
assert(!/restarted/.test(say({ state: 'unknown', reason: 'no-answer' }).line), 'and nothing is guessed without evidence');
for (const [result, current, expected] of [[true, true, true], [false, true, undefined], [true, false, undefined]]) {
  const summary = { page: {} }; let painted = 0;
  new Function('chrome', 'siteDashLast', 'paintSiteCard', 'summary', grab('explainCutOffPage') + '\nexplainCutOffPage(7, summary);')(
    { runtime: {}, scripting: { executeScript: (_, done) => done([{ result }]) } }, current ? summary : {}, () => { painted++; }, summary);
  assert.strictEqual(summary.page.restarted, expected);
  assert.strictEqual(painted, expected ? 1 : 0, 'only the page still on screen is repainted');
}
assert.strictEqual(say({ state: 'paused' }).text, 'Allowlisted');
config.enabled = false;
assert.strictEqual(say({ state: 'verified' }).text, 'Off', 'the master switch wins over a page that still answers');
config.enabled = true;

/* The health line and the site row must end on the same answer, and must never chase each other. */
{
  const HEALTH = read('popup-health.js');
  assert(/healthPageAnswer = pageAnswerKey\(res\.tab\);\s*settlePageAnswers\('health'\);/.test(HEALTH));
  assert(/settlePageAnswers\('site'\);/.test(grab('refreshSiteDashboard')));
  const settle = (truth, site, health) => {
    const asked = { site: 0, health: 0 };
    const box = new Function('truth', 'asked', 'site', 'health', `
      let siteDashLast = site && { page: site }, healthPageAnswer = '';
      const queue = [];
      const renderProtectionHealth = () => { asked.health++; queue.push(() => { healthPageAnswer = pageAnswerKey(truth.health()); settlePageAnswers('health'); }); };
      const scheduleSiteDashRefresh = () => { asked.site++; queue.push(() => { siteDashLast = { page: truth.site() }; settlePageAnswers('site'); }); };
      ${grab('pageAnswerKey')}
      ${POPUP.match(/^const pageAnswersChased = .*$/m)[0]}
      ${grab('settlePageAnswers')}
      const seen = (first) => { healthPageAnswer = pageAnswerKey(health); settlePageAnswers(first); for (let i = 0; i < 50 && queue.length; i++) queue.shift()(); return { site: pageAnswerKey(siteDashLast && siteDashLast.page), health: healthPageAnswer, left: queue.length }; };
      return seen;`)(truth, asked, site, health);
    return { box, asked };
  };
  const running = { state: 'verified' }, silent = { state: 'unknown', reason: 'no-answer' };
  const now = { site: () => running, health: () => running };
  for (const [name, site, health, newer] of [['the site row moved on', running, silent, 'site'], ['the health line moved on', silent, running, 'health']]) {
    const { box, asked } = settle(now, site, health);
    assert.deepStrictEqual(box(newer), { site: 'verified:', health: 'verified:', left: 0 }, name);
    assert.strictEqual(asked.site + asked.health, 1, name + ': one more question is enough');
  }
  const same = settle(now, running, running);
  same.box('site');
  assert.strictEqual(same.asked.site + same.asked.health, 0, 'answers that agree ask nothing');
  const stuck = settle({ site: () => running, health: () => silent }, running, silent);
  assert.strictEqual(stuck.box('site').left, 0);
  assert(stuck.asked.site + stuck.asked.health <= 2, 'answers that never agree do not keep asking');
  const blocked = settle(now, { state: 'unconfigured', blockedByYou: true }, silent);
  blocked.box('site');
  assert.strictEqual(blocked.asked.site + blocked.asked.health, 0, 'a site you blocked is left alone');
}

assert.deepStrictEqual(api.pausedSites().map((s) => [s.host, s.until > 0]), [['a.example', true], ['c.example', false], ['b.example', false]],
  'timed and lasting exceptions are both listed, newest first, and lapsed ones are not');
assert(/const PAUSED_SITES_SHOWN = 5;/.test(POPUP)
  && /\['paused-sites-all', 'open-allowlist'\][\s\S]{0,120}allowlist\.html/.test(POPUP),
'the popup list stays short, and both buttons open the one full list');
assert(HTML.includes('id="open-allowlist"'));
assert(/siteState\.paused\.length > SITE_FILTER_FROM/.test(read('settings.js')), 'a long allowlist can be searched');

assert(HTML.indexOf('id="paused-sites"') > HTML.indexOf('id="allowlist"')
  && HTML.indexOf('id="paused-sites"') < HTML.indexOf('id="verify-repair"'), 'the list sits right under the Allowlist button');
assert(!/data-layout="A"\] \.site-card-status \{ display: none/.test(HTML), 'both card layouts show the status');
assert(/pageProtectionFor\(tab\)/.test(BG) && /tabProtectionEvidence\(tab/.test(BG.slice(BG.indexOf('async function pageProtectionFor'))));

/* The page itself, against a small storage. */
(async () => {
  const page = read('allowlist.js');
  const store = { wardenone_config: { enabled: true, blockTrackers: false, allowlist: ['one.example', 'two.example'], allowlistUntil: { 'timed.example': Date.now() + 6e5 } } };
  const nodes = {};
  const node = () => ({ value: '', textContent: '', children: [], listeners: {}, setAttribute() {},
    append(...kids) { this.children.push(...kids); }, appendChild(kid) { this.children.push(kid); }, addEventListener(type, run) { this.listeners[type] = run; } });
  const document = { getElementById: (id) => (nodes[id] = nodes[id] || node()), createElement: node };
  const lists = { typed: [{ id: 'b1', pattern: 'typed.example', scope: 'tomorrow' }], learned: [{ domain: 'caught.example', reason: 'a trap' }, { domain: 'mine.example', userBlocked: true }] };
  const sent = [];
  const chrome = { runtime: { sendMessage(message, done) {
    sent.push(message);
    if (message.kind === 'blocklist-remove') lists.typed = lists.typed.filter((entry) => entry.id !== message.id);
    if (message.kind === 'remove-learned') lists.learned = lists.learned.filter((entry) => entry.domain !== message.domain);
    if (message.kind === 'blocklist-add') lists.typed.push({ id: 'b2', pattern: message.pattern, scope: message.scope });
    done({ ok: true, items: message.kind === 'blocklist-get' ? lists.typed : message.kind === 'list-learned' ? lists.learned : [], entry: { host: message.pattern } });
  } }, storage: { onChanged: { addListener() {} }, local: {
    get(keys, done) { setTimeout(() => done(JSON.parse(JSON.stringify(store))), 0); },
    set(patch, done) { Object.assign(store, JSON.parse(JSON.stringify(patch))); setTimeout(done, 0); } } } };
  const run = new Function('document', 'chrome', 'withConfigLock', 'stampConfigWrite', 'confirmConfigWrite', 'WO_CONFIG_WRITES_KEY',
    page + '\nreturn { load, turnBackOn, allowAgain, unblock, block, blocked: () => blocked, hosts: () => sites.map((s) => s.host) };');
  const list = run(document, chrome, (task) => task(), () => ({ id: 'x', order: 1, record: {} }), () => {}, 'writes');
  await list.load();
  assert.deepStrictEqual(list.hosts(), ['timed.example', 'two.example', 'one.example']);
  assert.deepStrictEqual(list.blocked().map((b) => b.host), ['typed.example', 'mine.example', 'caught.example'], 'typed, right click and caught blocks share one list');
  assert(/caught this one: a trap/.test(list.blocked()[2].line));
  await list.unblock(list.blocked()[1]);
  assert(sent.some((m) => m.kind === 'remove-learned' && m.domain === 'mine.example'));
  await list.unblock(list.blocked()[0]);
  assert.deepStrictEqual(list.blocked().map((b) => b.host), ['caught.example']);
  await list.block('typed.example', 'tomorrow');
  assert.strictEqual(list.blocked()[0].line, 'You blocked this until tomorrow');
  await list.block('one.example', 'forever');
  assert(/that wins/.test(nodes.said.children.map((c) => c.textContent).join(' ')), 'an allowed site says why the block does nothing');
  store.wardenone_config.allowlist.push('elsewhere.example');
  await list.turnBackOn({ host: 'two.example', until: 0 });
  assert.deepStrictEqual(store.wardenone_config.allowlist, ['one.example', 'elsewhere.example'], 'only that site goes, and one added elsewhere stays');
  assert.strictEqual(store.wardenone_config.blockTrackers, false, 'other settings are untouched');
  await list.allowAgain({ host: 'two.example', until: 0 });
  assert(store.wardenone_config.allowlist.includes('two.example'), 'Undo puts it back');
  await list.turnBackOn({ host: 'timed.example', until: 1 });
  assert.deepStrictEqual(store.wardenone_config.allowlistUntil, {}, 'a timed pause can be ended here too');
  chrome.storage.local.set = (patch, done) => { chrome.runtime.lastError = { message: 'full' }; done(); chrome.runtime.lastError = null; };
  await list.turnBackOn({ host: 'one.example', until: 0 });
  assert(list.hosts().includes('one.example'), 'a save that failed leaves the site listed');
  console.log('  ok  the allowlist page turns one site back on, and can undo it');
})().catch((error) => { console.error(error); process.exit(1); });

console.log('  ok  the popup reports what the open page answered, and lists the sites WardenOne is off on');

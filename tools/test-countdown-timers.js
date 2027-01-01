/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Fake countdown timers: which timers are read, what proves one started again, and which are left alone. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const BRIDGE = read('bridge.js');
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/* ---- the worker ---- */
function worker(config) {
  const s = { cfg: Object.assign({ enabled: true, fakeCountdowns: true }, config), session: {}, history: [], now: 1.8e12 };
  const urlHost = (raw) => { try { return new URL(raw).hostname.toLowerCase(); } catch (_) { return ''; } };
  const under = (host, list) => (list || []).some((d) => host === d || host.endsWith('.' + d));
  class Clock extends Date { static now() { return s.now; } }
  const box = vm.createContext({ Object, Array, Number, String, Promise, Date: Clock, DEFAULT_CONFIG: { enabled: true, fakeCountdowns: false }, urlHost, localGet: async () => ({ wardenone_config: s.cfg }), hostMatchesAllowlist: under, activeAllowlist: (c) => c.allowlist || [], hostMatchesSite: (h, p) => under(h, [p]),
    queueHistory: (e) => s.history.push(e), chrome: { storage: { session: { get: async (k) => ({ [k]: s.session[k] && JSON.parse(JSON.stringify(s.session[k])) }), set: async (o) => Object.assign(s.session, JSON.parse(JSON.stringify(o))) } } } });
  const helper = read('app-impostors.js'); const at = helper.indexOf('function fakeFileSwitchOn');
  vm.runInContext(helper.slice(at, helper.indexOf('\n}\n', at) + 3) + read('countdown-timers.js'), box);
  s.see = async (left, o = {}) => { const url = o.url || 'https://kettles.shop/sale'; const reply = await box.handleCountdowns({ url, tab: { id: 1, url, incognito: !!o.priv } }, { timers: [{ left, words: o.words || 'Offer ends in :', held: !!o.held }], reloaded: !!o.reloaded }); return reply.moved ? reply.moved.length : 'off'; };
  s.notes = () => s.session.wardenone_countdowns || {};
  return s;
}

/* ---- the page's reading of a timer ---- */
const start = BRIDGE.indexOf('  /* Sale timers that start again.');
const block = BRIDGE.slice(start, BRIDGE.indexOf('  // The key goes last', start));
const reader = vm.runInNewContext('(() => {' + block.slice(block.indexOf('      const TIMERS'), block.indexOf('      const timersOn')) + block.slice(block.indexOf('      const timeLeft'), block.indexOf('      const around')) + 'return { timeLeft, SALE, HONEST, HELD }; })()');

(async () => {
  assert(/^ {2}fakeCountdowns: false,$/m.test(read('background.js')), 'off until someone turns it on');
  for (const [text, want] of [['09:59', 9 * MIN + 59000], ['02:14:33', 2 * HOUR + 14 * MIN + 33000], ['1 : 02 : 14 : 33', DAY + 2 * HOUR + 14 * MIN + 33000], ['2h 14m 33s', 2 * HOUR + 14 * MIN + 33000], ['02 Hours 14 Mins 33 Secs', 2 * HOUR + 14 * MIN + 33000], ['02 14 33 Hours Minutes Seconds', 2 * HOUR + 14 * MIN + 33000], ['1d 2h 3m 4s', DAY + 2 * HOUR + 3 * MIN + 4000], ['Ends in 09:59', 9 * MIN + 59000],
    ['Kitchen timer', null], ['4 days', null], ['Model 14 33 hours', null], ['12:00:00:00:00', null], ['x'.repeat(161) + '09:59', null]]) assert.strictEqual(reader.timeLeft(text), want, text);
  for (const words of ['Offer ends in 09:59', 'Hurry! Sale ends soon', 'Your cart is reserved for 09:59', '20% off for 09:59']) assert(reader.SALE.test(words) && !reader.HONEST.test(words), words);
  for (const words of ['Current bid, ends in 09:59', 'Order within 2h 14m, get it tomorrow', 'Order in 2h for next day delivery', 'Sale starts in 09:59', 'Exam ends in 09:59']) assert(reader.HONEST.test(words), words);
  assert(!reader.SALE.test('Pomodoro 24:59'), 'a timer of your own is not a sale');

  /* The words around a timer leave out buttons and links. */
  const wordsIn = vm.runInNewContext('(' + block.slice(block.indexOf('(el, context) => {'), block.indexOf('      /* Milliseconds left')).trim().replace(/;$/, '') + ')', { NodeFilter: { SHOW_TEXT: 4 }, document: { createTreeWalker: (nodes) => { let at = -1; return { nextNode: () => nodes[++at] || null }; } } });
  const said = (data, button) => ({ data, parentNode: { nodeName: 'SPAN', closest: () => (button ? {} : null) } });
  const kettle = [said('Kettle boils in'), said(' 02:59 '), said('Add to cart', true)];
  assert.strictEqual(wordsIn(kettle, true), 'Kettle boils in 02:59'); assert(!reader.SALE.test(wordsIn(kettle, true)), 'a button beside a timer does not make it a sale'); assert(/Add to cart/.test(wordsIn(kettle)));

  let s = worker();
  assert.strictEqual(await s.see(10 * MIN), 0, 'the first look proves nothing'); s.now += 2 * MIN;
  assert.strictEqual(await s.see(8 * MIN), 0, 'an honest timer carried on'); assert.strictEqual(await s.see(8 * MIN + 30000), 0, 'half a minute is only a slow page');
  assert.strictEqual(await s.see(10 * MIN), 1, 'it started again'); assert.deepStrictEqual(JSON.parse(JSON.stringify(s.history)), [{ type: 'blocked_countdown', detail: { was: 1.8e12 + 10 * MIN, ends: s.now + 10 * MIN }, url: 'https://kettles.shop', at: s.now }]);
  s.now += MIN; assert.strictEqual(await s.see(10 * MIN), 1, 'and again'); assert.strictEqual(s.history.length, 1, 'one line in the history');
  assert.strictEqual(await s.see(10 * MIN, { url: 'https://kettles.shop/other' }), 0, 'another page is another timer'); assert.strictEqual(await s.see(20 * MIN, { words: 'Free gift ends in :' }), 0, 'and so are other words');
  s = worker(); await s.see(10 * MIN); s.now += 11 * MIN; assert.strictEqual(await s.see(DAY), 0, 'a new offer after the old one ended is fair');
  s = worker(); await s.see(10 * MIN, { held: true }); s.now += MIN; assert.strictEqual(await s.see(10 * MIN, { held: true }), 0, 'a basket filled again is held again'); assert.strictEqual(await s.see(10 * MIN, { held: true, reloaded: true }), 1, 'a reload holds nothing new');
  s = worker(); await s.see(10 * MIN, { priv: true }); assert.strictEqual(await s.see(20 * MIN), 0, 'a private window shares nothing with an ordinary one'); assert.strictEqual(await s.see(20 * MIN, { priv: true }), 1); assert.strictEqual(s.history.length, 0, 'nor with the history');
  s = worker(); for (let i = 0; i < 230; i += 1) { s.now += 1; await s.see(DAY, { url: 'https://kettles.shop/' + i }); } assert.strictEqual(Object.keys(s.notes()).length, 200); s.now += 2 * DAY; await s.see(HOUR); assert.strictEqual(Object.keys(s.notes()).length, 1, 'timers that ran out are forgotten');
  s = worker(); await Promise.all([s.see(10 * MIN, { url: 'https://a.shop/' }), s.see(10 * MIN, { url: 'https://b.shop/' })]); assert.strictEqual(Object.keys(s.notes()).length, 2, 'two tabs at once both count');
  for (const [why, config] of [['off', { fakeCountdowns: false }], ['never chosen', { fakeCountdowns: undefined }], ['WardenOne off', { enabled: false }], ['an allowed site', { allowlist: ['kettles.shop'] }], ['off for this site', { siteOverrides: { 'kettles.shop': { fakeCountdowns: false } } }]]) { s = worker(config); assert.strictEqual(await s.see(10 * MIN), 'off', why); assert.deepStrictEqual(s.session, {}, 'nothing is noted: ' + why); }
  assert(!/fetch\(|localSet\(|storage\.local\.set/.test(read('countdown-timers.js')), 'nothing is sent and nothing reaches the disk');
  assert(!/\.remove\(|removeChild|innerHTML/.test(block), 'the page keeps its timer');
  console.log('countdown timer tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

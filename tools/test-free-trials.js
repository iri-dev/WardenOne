/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* The free trial warning: when it speaks, what it says, and that only a real answer saves anything. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const TERMS = { price: '\u00a39.99', every: 'month', clear: true, date: '2027-01-25', trial: true, name: '' };

function worker(o = {}) {
  const s = { cfg: Object.assign({ enabled: true, freeTrialWarning: true }, o.config), session: {}, saved: o.saved || [], cards: [], asked: [], history: [], now: new Date('2026-12-26T15:00').getTime(), on: {}, one: Object.assign({}, TERMS, o.one) };
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(s.now); } static now() { return s.now; } }
  const box = vm.createContext({ Date: Clock, Map, Object, String, Promise, setTimeout: (fn) => setImmediate(fn), navigator: { language: o.language || 'en-GB' }, DEFAULT_CONFIG: { freeTrialWarning: true },
    urlHost: (u) => new URL(u).hostname, localGet: async () => ({ wardenone_config: s.cfg }), fakeFileSwitchOn: () => s.cfg.enabled !== false && !o.allowed,
    queueHistory: (e) => s.history.push(JSON.parse(JSON.stringify(e))),
    subscriptionDay: (t) => (t ? new Date(t + 'T10:00') : null), subscriptionDaysLeft: (t) => Math.round((new Date(t + 'T10:00') - s.now) / 86400000),
    handleSubscriptions: async (m) => { if (m.action !== 'save') return { ok: true, items: s.saved }; if (o.full) return { ok: false, items: s.saved }; s.saved.push(Object.assign({ id: 'new', remindAt: new Date('2027-01-23T10:00').getTime() }, m)); return { ok: true, id: 'new', items: s.saved }; },
    chrome: { storage: { session: { get: async (k) => ({ [k]: s.session[k] && JSON.parse(JSON.stringify(s.session[k])) }), set: async (v) => { Object.assign(s.session, JSON.parse(JSON.stringify(v))); } } },
      scripting: { executeScript: async (a) => { s.asked.push(JSON.parse(JSON.stringify(a))); return [{ result: o.noPage ? null : { site: 'Streambox', list: [], one: s.one } }]; } },
      tabs: { sendMessage: async (id, m) => { if (s.gone) { s.gone--; throw new Error('no page yet'); } s.cards.push(JSON.parse(JSON.stringify([id, m.kind, m.type, m.detail]))); return { ok: true }; }, onRemoved: { addListener() {} } } } });
  vm.runInContext(read('free-trials.js'), box);
  const from = (more) => Object.assign({ frameId: 0, url: 'https://www.streambox.com/join', tab: { id: 7, url: 'https://www.streambox.com/join', incognito: !!o.priv } }, more);
  s.press = (more) => box.handleFreeTrial(from(more), { kind: 'free-trial' });
  s.answer = async (answer, more) => JSON.parse(JSON.stringify(await box.handleFreeTrial(from(more), { kind: 'free-trial', answer })));
  s.load = async (id) => { box.followFreeTrial(id || 7); for (let i = 0; i < 12; i++) await new Promise(setImmediate); };
  return s;
}

function page(o = {}) {
  const src = read('bridge.js');
  const from = src.indexOf('  /* Starting a free trial.');
  const on = {}, sent = [];
  const box = { String, Date, window: {}, location: { protocol: 'https:' }, document: {}, bridgeConfigReady: true, bridgeConfig: Object.assign({ enabled: true, freeTrialWarning: true }, o.config), bridgeSilentModeOn: () => !!o.silent,
    bridgeHostAllowedByUser: () => !!o.allowed, woOn: (t, name, fn) => { on[name] = fn; }, chrome: { runtime: { sendMessage: (m) => sent.push(JSON.parse(JSON.stringify(m))) } } };
  box.window.top = o.framed ? {} : box.window;
  vm.runInNewContext(src.slice(from, src.indexOf('  /* The older Google sign in popup', from)), box);
  const press = (text, kind = 'click', trusted = true) => { const el = { textContent: text, getAttribute: () => null }; if (on[kind]) on[kind]({ isTrusted: trusted, target: { closest: () => el } }); };
  return { press, sent, box };
}

(async () => {
  /* It says the price and the day, saves nothing by itself, and saves what it read when told to. */
  let s = worker();
  await s.press();
  assert.deepStrictEqual(s.asked, [{ target: { tabId: 7, frameIds: [0] }, files: ['subscription-reader.js'] }]);
  assert.deepStrictEqual(s.cards, [[7, 'wo-blocked-action', 'warned_free_trial', { why: 'This looks free, but it\'s \u00a39.99 a month from 25 January.', save: true }]]);
  assert(s.cards[0][3].why.length <= 200, 'the bridge cuts longer words');
  assert.deepStrictEqual(s.saved, []);
  assert.deepStrictEqual(s.history.map((e) => [e.type, e.detail]), [['warned_free_trial', { price: '\u00a39.99', every: 'month' }]]);
  let reply = await s.answer('save');
  assert.deepStrictEqual(reply, { ok: true, said: 'Saved. I\'ll remind you on Saturday 23 January, so you can cancel in time.' });
  assert.deepStrictEqual([s.saved[0].host, s.saved[0].name, s.saved[0].price, s.saved[0].date, s.saved[0].trial], ['streambox.com', 'Streambox', '\u00a39.99', '2027-01-25', true]);
  assert.strictEqual((await s.answer('save')).ok, false, 'one answer, one entry');
  assert.strictEqual(s.saved.length, 1);
  await s.press();
  assert.strictEqual(s.cards.length, 1, 'already saved');

  /* No thanks is remembered, and does not follow to the next page. */
  s = worker(); await s.press();
  assert.strictEqual((await s.answer('no')).said, 'OK, I won\'t save it.');
  await s.load(); await s.press();
  assert.deepStrictEqual([s.cards.length, s.saved.length], [1, 0]);

  /* The press opens another page: the card follows, for a short while, in that tab only. */
  s = worker(); await s.press(); await s.load(9); assert.strictEqual(s.cards.length, 1);
  s.gone = 1; await s.load(); assert.strictEqual(s.cards.length, 2, 'it waits for the new page to be ready');
  s.now += 31000; await s.load(); assert.strictEqual(s.cards.length, 2);
  assert((await s.answer('save', { url: 'https://pay.example.com/' })).ok, 'answered on the payment page');
  assert.strictEqual(s.saved[0].host, 'streambox.com', 'it is still about the site where it started');
  s = worker(); await s.press(); s.now += 31 * 60000; assert.strictEqual((await s.answer('save')).ok, false, 'too long ago');
  assert.strictEqual((await worker().answer('save')).ok, false, 'an answer to nothing saves nothing');
  s = worker({ full: true }); await s.press(); assert(/didn't save/.test((await s.answer('save')).said));

  /* Nothing is said when it is not sure, or not wanted. */
  for (const [why, o, more] of [['no trial', { one: { trial: false } }], ['no price', { one: { price: '' } }], ['how often is a guess', { one: { clear: false } }], ['no date', { one: { date: undefined } }], ['nothing read', { noPage: true }],
    ['switched off', { config: { freeTrialWarning: false } }], ['WardenOne is off', { config: { enabled: false } }], ['a frame', {}, { frameId: 3 }]]) {
    s = worker(o); await s.press(more);
    assert.deepStrictEqual([s.cards.length, s.history.length, Object.keys(s.session.wardenone_free_trials || {}).length], [0, 0, 0], why);
  }
  s = worker({ priv: true }); await s.press();
  assert.deepStrictEqual([s.cards[0][3].save, s.cards[0][3].action, s.history.length], [undefined, 'This is a private window, so I won\'t save it.', 0], 'a private window is warned, never saved');
  assert.strictEqual((await s.answer('save')).ok, false);
  s = worker({ language: 'pl', one: { every: 'year' } }); await s.press(); assert(/a year from 25 January/.test(s.cards[0][3].why));

  /* Only a real press on a button that starts something. */
  for (const words of ['Start free trial', 'Try it free', 'Subscribe', 'Start membership', 'Agree and continue', 'Kostenlos testen']) { const p = page(); p.press(words); assert.deepStrictEqual(p.sent, [{ kind: 'free-trial' }], words); }
  for (const words of ['Log in', 'Freeze frame', 'Settings', 'Read more', 'Industrial tools']) { const p = page(); p.press(words); assert.deepStrictEqual(p.sent, [], words); }
  let p = page(); p.press('Start free trial', 'pointerdown'); p.press('Start free trial'); assert.strictEqual(p.sent.length, 1, 'one press, one look');
  assert(p.box.window.__woTrialPress, 'the reader learns which button');
  p = page(); p.press('Start free trial', 'click', false); assert.strictEqual(p.sent.length, 0, 'a press the page made up');
  for (const o of [{ config: { freeTrialWarning: false } }, { config: { enabled: false } }, { allowed: true }, { silent: true }, { framed: true }]) { p = page(o); p.press('Start free trial'); assert.strictEqual(p.sent.length, 0, JSON.stringify(o)); }

  /* The page cannot answer for someone, or choose what is saved. */
  const relay = read('bridge.js').match(/if \(msg\.kind === 'free-trial'\) \{[\s\S]*?\n      \}/)[0];
  assert(/userActivation\.isActive/.test(relay) && /relayRequestSigned\(msg, \{ kind: 'free-trial', answer: msg\.answer \}\)/.test(relay));
  assert(/return relayRequestSigned[^;]*\? \{ kind: 'free-trial', answer \} : null;/.test(relay), 'nothing else from the page goes along');
  assert(/change\.status === 'complete'\) \{[^}]*followFreeTrial\(tabId\);/.test(read('background.js')), 'the shared tab listener calls it');
  assert(/^ {2}freeTrialWarning: true,$/m.test(read('background.js')));
  assert(!/fetch\(|innerHTML/.test(read('free-trials.js') + read('subscription-reader.js')));
  console.log('free trial tests passed');
})().catch((error) => { console.error(error); process.exit(1); });

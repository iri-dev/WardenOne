/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Brand new shops: off until chosen, asked only when someone is about to buy, and which ages are worth a notice. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const BRIDGE = read('bridge.js');
const DAY = 86400000;

/* ---- the worker ---- */
function worker(config, ages = {}) {
  const s = { cfg: Object.assign({ enabled: true, newShopWarning: true }, config), cache: {}, asked: [], history: [], now: 1.8e12 };
  const urlHost = (raw) => { try { return new URL(raw).hostname.toLowerCase(); } catch (_) { return ''; } };
  const under = (host, list) => (list || []).some((d) => host === d || host.endsWith('.' + d));
  class Clock extends Date { static now() { return s.now; } }
  const box = vm.createContext({ Map, Object, Number, Math, Date: Clock, DEFAULT_CONFIG: { enabled: true, newShopWarning: false }, DOMAIN_AGE_CACHE_KEY: 'ages', urlHost, localGet: async (k) => (k === 'ages' ? { ages: s.cache } : { wardenone_config: s.cfg }),
    registrableDomainBg: (h) => h.split('.').slice(/\.co\.uk$/.test(h) ? -3 : -2).join('.'), hostMatchesAllowlist: under, activeAllowlist: (c) => c.allowlist || [], hostMatchesSite: (h, p) => under(h, [p]), queueHistory: (e) => s.history.push(e),
    lookupDomainAge: async (host) => { s.asked.push(host); const ageDays = ages[host.split('.').slice(-2).join('.')]; return ageDays === undefined ? { ok: false, noDate: true } : { ok: true, ageDays }; } });
  const helper = read('app-impostors.js'); const at = helper.indexOf('function fakeFileSwitchOn');
  vm.runInContext(helper.slice(at, helper.indexOf('\n}\n', at) + 3) + read('new-shops.js'), box);
  s.visit = async (url, incognito = false) => ({ ...(await box.handleNewShop({ url, tab: { id: 3, url, incognito } })) });
  return s;
}

/* ---- the page ---- */
const start = BRIDGE.indexOf('  /* A shop registered recently.');
const block = BRIDGE.slice(start, BRIDGE.indexOf('  /* Starting a free trial.', start));
function page(o) {
  const sent = [], notices = [], timers = [], on = {};
  const control = (words) => { const el = { textContent: words, getAttribute: () => '', closest: () => el }; return el; };
  const box = { Array, Math, Number, String, location: { protocol: 'https:', pathname: o.path || '/' }, bridgeConfigReady: true, bridgeConfig: Object.assign({ enabled: true, newShopWarning: true }, o.config), bridgeHostAllowedByUser: () => !!o.allowed, bridgeSilentModeOn: () => !!o.silent,
    document: { readyState: 'complete', querySelectorAll: () => (o.buttons || []).map(control), querySelector: () => (o.card ? {} : null) }, woOn: (_t, type, fn) => { on[type] = fn; }, woTimeout: (fn) => timers.push(fn), dispatchLocalNotice: (type, detail) => notices.push([type, { ...detail }]),
    chrome: { runtime: { sendMessage: (msg, done) => { sent.push({ ...msg }); done(o.reply || { ok: true, isNew: false }); } } } };
  box.window = box; box.top = o.frame ? {} : box;
  vm.runInNewContext(block, box);
  const settle = () => timers.splice(0).forEach((fn) => fn()); settle();
  return { sent, notices, press: (words, isTrusted = true) => on.click({ isTrusted, target: control(words) }) };
}

(async () => {
  assert(/^ {2}newShopWarning: false,$/m.test(read('background.js')), 'off until someone turns it on');
  let s = worker({}, { 'kettles.shop': 12 });
  assert.deepStrictEqual(await s.visit('https://www.kettles.shop/cart?item=9'), { ok: true, isNew: true, domain: 'kettles.shop', ageDays: 12 });
  assert.deepStrictEqual(s.asked, ['www.kettles.shop'], 'the lookup gets a host and never a page address');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(s.history)), [{ type: 'warned_new_shop', detail: { domain: 'kettles.shop', ageDays: 12 }, url: 'https://www.kettles.shop', at: 1.8e12 }]);
  await s.visit('https://www.kettles.shop/checkout'); assert.strictEqual(s.history.length, 1, 'one line in the history and not one per page');

  s = worker({}, { 'young.shop': 179, 'old.shop': 180 }); assert.strictEqual((await s.visit('https://young.shop/cart')).isNew, true); assert.strictEqual((await s.visit('https://old.shop/cart')).isNew, false); assert.deepStrictEqual(await s.visit('https://undated.shop/cart'), { ok: false }, 'no date means no notice');
  s = worker(); s.cache['old.shop'] = { cachedAt: 5, result: { created: '2001-02-03T00:00:00Z' } }; s.cache['bad.shop'] = { result: { created: 'soon' } };
  assert.strictEqual((await s.visit('https://old.shop/cart')).isNew, false); assert.strictEqual(s.asked.length, 0, 'a date already known is not asked for again'); await s.visit('https://bad.shop/cart'); assert.strictEqual(s.asked.length, 1);
  s = worker(); s.cache['new.shop'] = { result: { created: new Date(s.now - 40 * DAY).toISOString() } }; assert.strictEqual((await s.visit('https://new.shop/cart')).ageDays, 40, 'the age is counted from today');

  for (const [why, config, url, priv] of [['it is off', { newShopWarning: false }], ['it was never chosen', { newShopWarning: undefined }], ['WardenOne is off', { enabled: false }], ['the site is allowed', { allowlist: ['kettles.shop'] }], ['it is off for this site', { siteOverrides: { 'kettles.shop': { newShopWarning: false } } }],
    ['a private window', {}, '', true], ['a well known shop', {}, 'https://www.amazon.co.uk/gp/cart'], ['another one', {}, 'https://www.ebay.com/checkout']]) {
    s = worker(config, { 'kettles.shop': 1 }); s.visitHost = url || 'https://kettles.shop/cart'; const got = await s.visit(s.visitHost, priv); assert(!got.isNew, why); assert.deepStrictEqual([s.asked.length, s.history.length], [0, 0], 'nothing is sent or kept: ' + why);
  }
  s = worker({}, { 'amazon-kettles.com': 3 }); assert.strictEqual((await s.visit('https://amazon-kettles.com/cart')).isNew, true, 'a borrowed name is not a well known shop');

  const NEW = { reply: { ok: true, isNew: true, domain: 'kettles.shop', ageDays: 12 } };
  let p = page(Object.assign({ path: '/cart', buttons: ['Continue shopping', 'Proceed to checkout'] }, NEW));
  assert.deepStrictEqual(p.sent, [{ kind: 'new-shop' }], 'the page sends no address of its own');
  assert.deepStrictEqual(p.notices, [['warned_new_shop', { why: 'kettles.shop was registered 12 days ago. Scam shops are often this new, but some new shops are real.', severity: 'High' }]]);
  for (const [ageDays, says] of [[0, 'registered today'], [1, 'registered yesterday'], [59, 'registered 59 days ago'], [95, 'registered about 3 months ago']]) assert(page({ path: '/cart', buttons: ['Checkout'], reply: { isNew: true, domain: 'kettles.shop', ageDays } }).notices[0][1].why.includes(says), says);
  p = page({ path: '/products/kettle', buttons: ['Add to cart', 'Checkout'] }); assert.strictEqual(p.sent.length, 0, 'looking around a shop sends nothing');
  p.press('Add to cart', false); assert.strictEqual(p.sent.length, 0, 'a page cannot press for the reader'); p.press('Read reviews'); assert.strictEqual(p.sent.length, 0); p.press('Add to cart'); p.press('Add to cart'); assert.strictEqual(p.sent.length, 1, 'one question for the page');
  for (const words of ['Add to basket', 'Buy it now', 'In den Warenkorb', 'Ajouter au panier', 'Añadir al carrito', 'Aggiungi al carrello', 'Do koszyka']) { p = page({ path: '/p/1' }); p.press(words); assert.strictEqual(p.sent.length, 1, words); }
  assert.strictEqual(page({ path: '/payment/step-2', card: true }).sent.length, 1, 'a card box counts too');
  for (const [why, o] of [['a basket with nothing to pay', { path: '/cart', buttons: ['Continue shopping'] }], ['its switch off', { path: '/cart', buttons: ['Checkout'], config: { newShopWarning: false } }], ['WardenOne off', { path: '/cart', buttons: ['Checkout'], config: { enabled: false } }], ['an allowed site', { path: '/cart', buttons: ['Checkout'], allowed: true }], ['a frame', { path: '/cart', buttons: ['Checkout'], frame: true }], ['a page about bags', { path: '/baggage-rules', buttons: ['Pay now'] }]]) assert.strictEqual(page(o).sent.length, 0, 'quiet for ' + why);
  assert.strictEqual(page(Object.assign({ path: '/cart', buttons: ['Checkout'], silent: true }, NEW)).notices.length, 0, 'silent mode shows nothing');
  console.log('new shop tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

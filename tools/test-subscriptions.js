/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Subscription reminders: when they ring, what each answer does, and what is refused. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const KEY = 'wardenone_subscriptions';

function worker(now) {
  const s = { now: new Date(now).getTime(), store: {}, alarm: 0, rung: 0, writes: 0, on: {}, pages: [], popups: 0 };
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(s.now); } static now() { return s.now; } }
  const event = (name) => ({ addListener: (fn) => { s.on[name] = fn; } });
  const box = vm.createContext({ Date: Clock, localGet: async (k) => ({ [k]: s.store[k] && JSON.parse(JSON.stringify(s.store[k])) }), localSet: async (o) => { s.writes++; Object.assign(s.store, JSON.parse(JSON.stringify(o))); },
    showWardenSystemNotification: async (id, options, type) => { assert.strictEqual(type, 'subscription_reminder'); assert(!/title|message/.test(Object.keys(options).join())); s.rung++; },
    chrome: { alarms: { create: (n, o) => { s.alarm = o.when; }, clear: () => { s.alarm = 0; }, onAlarm: event('alarm') }, runtime: { onStartup: event('startup'), onInstalled: event('installed'), getURL: (p) => p },
      notifications: { onClicked: event('click'), clear() {} }, tabs: { create: (o) => s.pages.push(o.url) },
      windows: { getLastFocused: async () => ({ id: 4 }), update: async () => {} }, action: { openPopup: async () => { if (s.noPopup) throw new Error('no window'); s.popups++; } } } });
  vm.runInContext(read('subscription-reminders.js'), box);
  s.do = async (action, more) => JSON.parse(JSON.stringify(await box.handleSubscriptions(Object.assign({ action }, more))));
  s.keep = (more) => { s.store[KEY].find((i) => i.id === more.id).due = true; return s.do('keep', more); };
  s.at = async (when) => { s.now = new Date(when).getTime(); await box.handleSubscriptions(); return s.store[KEY] || []; };
  s.when = () => { const d = new Date(s.alarm); return s.alarm ? [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()].join(' ') : ''; };
  return s;
}
const trial = { host: 'www.streambox.com', date: '2027-01-09', price: '9.99', every: 'month' };

(async () => {
  /* A trial rings two days before, each morning after that, and stops after the day itself. */
  let s = worker('2026-12-26T15:00');
  let reply = await s.do('save', trial);
  assert(reply.ok);
  assert.deepStrictEqual([reply.items[0].id, reply.items[0].price, reply.items[0].trial, reply.items[0].due], ['streambox.com', '9.99', true, false]);
  assert.strictEqual(s.when(), '2027 1 7 10');
  await s.at('2027-01-07T09:00');
  assert.strictEqual(s.rung, 0, 'not early');
  await s.at('2027-01-07T10:00');
  assert.strictEqual(s.rung, 1);
  assert.strictEqual(s.when(), '2027 1 8 10');
  const writes = s.writes;
  await s.at('2027-01-07T12:00');
  assert.deepStrictEqual([s.rung, s.writes], [1, writes], 'opening the popup again does not ring or save again');
  await s.at('2027-01-08T10:00');
  await s.at('2027-01-09T10:00');
  assert.deepStrictEqual([s.rung, s.alarm], [3, 0], 'nothing after the day itself');
  assert.strictEqual((await s.at('2027-01-20T10:00'))[0].due, true, 'still waiting for an answer');

  /* The browser was closed the whole time. */
  s = worker('2026-12-26T15:00'); await s.do('save', trial);
  s.now = new Date('2027-01-12T18:00').getTime(); s.on.startup(); await s.do('list');
  assert.deepStrictEqual([s.rung, s.alarm], [1, 0]);

  /* The answers. */
  s = worker('2027-01-07T11:00'); await s.do('save', Object.assign({}, trial, { date: '2027-01-09' })); await s.at('2027-01-08T10:00');
  assert.deepStrictEqual((await s.do('opened', { id: 'streambox.com' })).items.map((i) => [i.due, i.opened]), [[true, true]], 'opening the site does not count as cancelled');
  reply = await s.do('later', { id: 'streambox.com' });
  assert.deepStrictEqual([reply.items[0].due, s.when()], [false, '2027 1 9 10']);
  reply = await s.keep({ id: 'streambox.com' });
  assert.deepStrictEqual([reply.items[0].date, reply.items[0].trial, reply.items[0].remindAt], ['2027-02-09', false, 0], 'a monthly one stays listed and goes quiet');
  assert.strictEqual((await s.at('2027-04-20T10:00'))[0].date, '2027-05-09', 'the listed date keeps up');
  reply = await s.do('save', Object.assign({}, trial, { date: '2027-05-09', price: '12' }));
  assert.deepStrictEqual([reply.items[0].price, reply.items[0].trial, reply.items[0].remindAt], ['12', false, 0], 'a new price keeps the answer');
  await s.do('again', { id: 'streambox.com' });
  assert.strictEqual(s.when(), '2027 5 7 10');
  assert.deepStrictEqual((await s.do('cancelled', { id: 'streambox.com' })).items, []);
  assert.strictEqual(s.alarm, 0);

  s = worker('2027-02-20T11:00'); await s.do('save', { host: 'photodesk.com', date: '2027-03-03', every: 'year' });
  await s.keep({ id: 'photodesk.com' });
  assert.strictEqual(s.when(), '2028 3 1 10', 'a yearly one asks again next year');
  assert.strictEqual((await s.do('keep', { id: 'photodesk.com' })).items[0].date, '2028-03-03', 'pressing twice does not skip a year');
  await s.do('save', { host: 'photodesk.com', date: '2027-03-03', every: 'once' });
  assert.deepStrictEqual((await s.keep({ id: 'photodesk.com' })).items, [], 'a one time charge is finished');

  /* The 31st, a leap day, and a close date. */
  s = worker('2027-01-20T11:00'); await s.do('save', { host: 'a.com', date: '2027-01-31' });
  assert.strictEqual((await s.keep({ id: 'a.com' })).items[0].date, '2027-02-28');
  assert.strictEqual((await s.at('2027-03-02T10:00'))[0].date, '2027-03-31');
  s = worker('2028-02-01T11:00'); await s.do('save', { host: 'a.com', date: '2028-02-29', every: 'year' });
  assert.strictEqual((await s.keep({ id: 'a.com' })).items[0].date, '2029-02-28');
  s = worker('2027-01-20T11:00'); await s.do('save', { host: 'a.com', date: '2027-01-22' });
  assert.strictEqual(s.when(), '2027 1 21 10', 'two days away: the day before');
  await s.do('save', { host: 'a.com', date: '2027-01-21' });
  assert.strictEqual(s.when(), '2027 1 20 12', 'tomorrow: in an hour');

  /* Refused, without losing what is saved. */
  for (const bad of [{ host: 'javascript:x' }, { host: 'a b.com' }, { host: 'localhost' }, { host: 'a.com/x' }, { date: '2027-02-30' }, { date: '2027-01-20' }, { date: '2026-01-01' }, { date: '2099-01-01' }, { date: '' }]) {
    reply = await s.do('save', Object.assign({}, trial, bad));
    assert.deepStrictEqual([reply.ok, reply.items.length], [false, 1], JSON.stringify(bad));
  }
  for (let i = 0; i < 59; i++) await s.do('save', Object.assign({}, trial, { host: 's' + i + '.com', date: '2027-02-09' }));
  assert.deepStrictEqual([(await s.do('save', Object.assign({}, trial, { host: 'more.com', date: '2027-02-09' }))).ok, s.store[KEY].length], [false, 60]);
  assert((await s.do('save', Object.assign({}, trial, { host: 's1.com', date: '2027-02-10' }))).ok, 'a full list can still be changed');
  s.store[KEY] = [null, { id: 'x' }]; assert.deepStrictEqual((await s.do('list')).items, [], 'damaged entries are dropped');

  /* Several on one site, told apart by name, and things that have no site. */
  s = worker('2027-01-01T11:00');
  const prime = { host: 'shop.com', name: 'Prime', date: '2027-02-01', price: '\u00a38.99' };
  await s.do('save', prime);
  reply = await s.do('save', { host: 'shop.com', name: 'Audio', date: '2027-02-03', trial: false });
  assert.deepStrictEqual(reply.items.map((i) => [i.name, i.trial]), [['Prime', true], ['Audio', false]]);
  const audio = reply.id;
  reply = await s.do('save', { id: audio, host: 'shop.com', name: 'Audio Plus', date: '2027-02-03' });
  assert.deepStrictEqual([reply.id, reply.items.length, reply.items[1].name, reply.items[1].trial], [audio, 2, 'Audio Plus', false], 'a new name changes the same entry');
  reply = await s.do('save', { host: 'shop.com', name: 'audio', date: '2027-02-05' });
  assert.deepStrictEqual([reply.items.length, new Set(reply.items.map((i) => i.id)).size], [3, 3], 'a name used before gets its own entry');
  assert.strictEqual((await s.do('save', Object.assign({}, prime, { name: 'PRIME', price: '\u00a39.99' }))).items.length, 3, 'the same name again is the same one');
  assert((await s.do('save', { name: 'Gym', date: '2027-02-05' })).ok);
  assert(!(await s.do('save', { name: ' \u0007 ', date: '2027-02-05' })).ok, 'no site and no name');
  reply = await s.do('save', { items: [{ host: 'pay.com', name: 'One', date: '2027-01-09', trial: false }, { host: 'pay.com', name: 'Bad', date: 'soon' }, null, { host: 'pay.com', name: 'Two', date: '2027-01-05', trial: false }] });
  assert.deepStrictEqual([reply.ok, reply.items.length, s.when()], [false, 6, '2027 1 3 10'], 'the good ones are kept');
  assert.strictEqual((await s.do('save', { name: 'x'.repeat(90), date: '2027-02-05' })).items.find((i) => /^x/.test(i.name)).name.length, 40);

  /* What the reader makes of a page. A list is a block on the page and a string is one line. */
  const readerCode = read('subscription-reader.js');
  const look = (body, lang, host, site) => {
    const block = (one) => (Array.isArray(one) ? { children: one.filter(Array.isArray).map(block), innerText: one.map((kid) => block(kid).innerText).join('\n') } : { innerText: one });
    class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(2026, 11, 26, 15); } }
    const out = vm.runInNewContext(readerCode, { Date: Clock, location: { hostname: host || 'streambox.com' }, document: { body: block(body), documentElement: { lang: lang || 'en' }, querySelector: () => (site ? { content: site } : null) } });
    return JSON.parse(JSON.stringify(out));
  };
  const one = (...a) => { const got = look(...a).one; return got && [got.price, got.every, got.date || '', !!got.trial]; };
  assert.deepStrictEqual(one([['30-day free trial, then \u00a39.99/month.'], ['Cancel any time.'], ['Offer ends 31 December 2026.']]), ['\u00a39.99', 'month', '2027-01-25', true]);
  assert.deepStrictEqual(one([[['Premium'], ['$14.99 per month'], ['Your subscription renews on January 14, 2027']], [['Gift cards'], ['From $25']]]), ['$14.99', 'month', '2027-01-14', false], 'the price beside the date, not another one');
  assert.deepStrictEqual(one([['Basic \u00a35/month'], ['Family \u00a312/month'], ['Try free for 14 days']]), ['', 'month', '2027-01-09', true], 'two prices: it does not pick one');
  assert.deepStrictEqual(one([['9,99 \u20ac pro Monat'], ['N\u00e4chste Zahlung: 7. Januar 2027']], 'de'), ['9,99 \u20ac', 'month', '2027-01-07', false]);
  assert.deepStrictEqual(one([['39,99 z\u0142 / miesi\u0105c'], ['Odnowi si\u0119 7 stycznia 2027']], 'pl'), ['39,99 z\u0142', 'month', '2027-01-07', false]);
  assert.deepStrictEqual(one([['Rp 150.000 / bulan'], ['Diperpanjang pada 7 Januari 2027']], 'id'), ['Rp 150.000', 'month', '2027-01-07', false]);
  assert.deepStrictEqual(one([['\u00a35 a month'], ['Next payment 03/04/2027']]), ['\u00a35', 'month', '', false], 'March or April: left alone');
  assert.deepStrictEqual(one([['\u00a35 a month'], ['Next payment 23/04/2027']]), ['\u00a35', 'month', '2027-04-23', false]);
  assert.deepStrictEqual(one([['\u20ac4 monthly'], ['Last payment: 16 December 2026']]), ['\u20ac4', 'month', '2027-01-16', false], 'the last payment gives the next one');
  assert.deepStrictEqual(one([['\u00a360 a year'], ['Renews on 5 Jan']]), ['\u00a360', 'year', '2027-01-05', false], 'no year on the page: the next one');
  for (const nothing of [[], [['Council renews bridge contract'], ['It cost \u00a34,000 and work starts on 14 January 2027.'], ['Shares rose $3.']], [['Your plan'], ['Cancelled'], ['It would have renewed on 4 January 2027']], [['Renews on 4 January 2020']]]) assert.strictEqual(one(nothing), null, JSON.stringify(nothing));
  const app = (name, price, when, more) => [[[name], [price], ...(more || [])], [when], ['Manage']];
  const store = look([['Subscriptions'], [['Active'], [app('Notes Pro', '\u00a33.99/month', 'Renews on 31 December 2026'), app('Yoga Daily', '\u00a339.99/year', 'Renews on 16 Mar'), app('Star Maps', '\u00a31.99/month', 'Free trial ends on 29 December 2026')]], [['Past'], [app('Old Game', '\u00a32/month', 'Renews on 4 February 2027', [['Expired']])]]]);
  assert.deepStrictEqual([store.one, store.list.map((i) => Object.values(i))], [null, [['Notes Pro', '\u00a33.99', 'month', '2026-12-31', false], ['Yoga Daily', '\u00a339.99', 'year', '2027-03-16', false], ['Star Maps', '\u00a31.99', 'month', '2026-12-29', true]]]);
  assert.deepStrictEqual(look([[['Musicbox'], ['$10.99 USD monthly'], [['Next payment'], ['Jan 1, 2027']]], [['Cloud Drive'], ['$2.99 USD monthly'], [['Next payment'], ['Jan 15, 2027']]]]).list.map((i) => [i.name, i.price, i.date]), [['Musicbox', '$10.99', '2027-01-01'], ['Cloud Drive', '$2.99', '2027-01-15']]);
  assert.deepStrictEqual(look([['Musicbox\t$10.99 monthly\tNext payment 1 January 2027'], ['Cloud Drive\t$2.99 monthly\tNext payment 15 January 2027']]).list.map((i) => i.name), ['Musicbox', 'Cloud Drive'], 'a table row is one line with tabs');
  assert.strictEqual(look([[['Musicbox'], ['$5 a month'], ['Next payment 1 January 2027']]], 'en', 'www.paypal.com').one.name, 'Musicbox');
  assert.strictEqual(look([[['Your plan'], ['$5 a month'], ['Next payment 1 January 2027']]]).one.name, '', 'on its own site the site gives the name');

  /* A pressed button is read with the plan it belongs to. */
  const plan = (name, price, trial) => ({ isConnected: true, innerText: [name, price, trial, 'Start free trial'].join('\n'), children: [] });
  const family = plan('Family', '\u00a312/month', '7 days free');
  const plans = vm.runInNewContext(readerCode, { Date, __woTrialPress: { isConnected: true, innerText: 'Start free trial', children: [], parentElement: family }, location: { hostname: 'streambox.com' },
    document: { body: { innerText: plan('Basic', '\u00a35/month', '14 days free').innerText + '\n' + family.innerText, children: [] }, documentElement: { lang: 'en' }, querySelector: () => null } }).one;
  const week = new Date(); week.setDate(week.getDate() + 7);
  assert.deepStrictEqual([plans.price, plans.clear, plans.trial, Number(plans.date.slice(-2))], ['\u00a312', true, true, week.getDate()]);
  assert.strictEqual(one([['30 days free returns'], ['Tea club \u00a39 a month']])[3], false, 'free returns are not a trial');

  /* The notice names nothing, and pressing it opens the popup, or its page when there is no window. */
  const schema = vm.createContext({});
  vm.runInContext(read('notification-schema.js'), schema);
  const shown = schema.wardenNotificationResolvedPreference({}, 'subscription_reminder');
  assert(!['off', 'history'].includes(shown.mode), 'the reminder is really shown and not only filed');
  const copy = /subscription_reminder: \[[^\]]+\]/.exec(read('notification-manager.js'))[0];
  assert(!/\+|\$/.test(copy));
  s.on.click('wo-subscription'); s.on.click('wo-other'); await new Promise(setImmediate);
  assert.strictEqual(s.popups, 1);
  s.noPopup = true; s.on.click('wo-subscription'); await new Promise(setImmediate);
  assert.deepStrictEqual(s.pages, ['popup.html']);

  /* The menu holds the currency and the box holds the number; saving puts them together. */
  const popup = read('popup-subscriptions.js');
  /* A day pressed before the saved list arrives waits for it, or the form forgets which entry it made. */
  assert(/if \(!ready\) \{ saving = date\.value; drawForm\(\); return; \}/.test(popup));
  assert(/await ask\(\{ action: 'list' \}\);[\s\S]*const early = saving &&[\s\S]*ready = true;\s+fill\([\s\S]*if \(early\) \{[\s\S]*void save\(\);/.test(popup));
  const money = vm.runInNewContext('(() => {' + popup.slice(popup.indexOf('  const splitPrice'), popup.indexOf('  /* A currency typed by hand')) + 'return { splitPrice, joinPrice, lastCurrency }; })()');
  for (const [typed, next, want] of [['$9.99', '12', '$12'], ['\u00a39.99', '1,200.50', '\u00a31,200.50'], ['39,99 z\u0142', '12', '12 z\u0142'], ['9,99\u20ac', '5,49', '5,49\u20ac'], ['Rp 150.000', '99.000', 'Rp 99.000'], ['Rp150.000', '99.000', 'Rp99.000'], ['USD 5', '6', 'USD 6'], ['1 299 kr', '49', '49 kr'], ['US$5', '6', 'US$6']]) {
    const parts = money.splitPrice(typed);
    assert.strictEqual(money.joinPrice(next, parts.form), want, typed);
    assert.strictEqual(money.joinPrice(parts.number, parts.form), typed, 'splitting and joining gives the same price');
  }
  for (const none of ['', '9.99', '9.', '5-', '9.99 a month', '9.99/mo', 'about 5 or 6', '$', '$5 $6 or so']) assert.strictEqual(money.splitPrice(none), null, none);
  assert.strictEqual(money.joinPrice(' 9.99 ', ''), '9.99');
  assert.strictEqual(money.joinPrice('', '$0'), '', 'a currency alone is not a price');
  assert.strictEqual(money.joinPrice('\u20ac5', '$0'), '\u20ac5', 'a currency you type is never replaced');
  assert.strictEqual(money.lastCurrency([{ price: '$5', at: 1 }, { price: '5 z\u0142', at: 3 }, { price: '7', at: 9 }]).form, '0 z\u0142');
  assert.strictEqual(money.lastCurrency([]), null);
  const menu = read('popup.html').match(/<select[^>]*id="sub-currency"[\s\S]*?<\/select>/)[0];
  const choices = [...menu.matchAll(/<option value="([^"]+)" aria-label="[^"]+">([^<]+)</g)];
  assert(choices.length > 15);
  assert.strictEqual(new Set(choices.map((one) => one[2])).size, choices.length, 'each symbol is listed once');
  for (const [, form, sign] of choices) {
    const parts = money.splitPrice(money.joinPrice('9.99', form));
    assert(parts && parts.form === form && parts.sign === sign && parts.number === '9.99', sign);
  }

  /* Sentences are in English, so their day names are too. */
  for (const file of ['popup-subscriptions.js', 'bridge.js', 'notifications.js', 'settings.js']) assert(!/toLocale(?:Date)?String\((?:\[\]|undefined), (?:Object\.assign\([^)]*)?\{ ?(?:weekday|day)/.test(read(file)), file);

  /* Web pages cannot reach it, and one site's erase finds it. */
  const background = read('background.js');
  const fromPages = background.slice(background.indexOf('const TAB_CONTEXT_ALLOWED_MESSAGES'), background.indexOf(']);', background.indexOf('const TAB_CONTEXT_ALLOWED_MESSAGES')));
  assert(!fromPages.includes("'subscriptions'"));
  assert(background.includes("msg.kind === 'subscriptions' && messageSenderIsExtensionPage(sender)"));
  assert(/siteErase: 'prune', keys: \['wardenone_subscriptions'\]/.test(background));
  assert(!/innerHTML|fetch\(/.test(read('popup-subscriptions.js') + read('subscription-reminders.js')));
  console.log('subscription reminder tests passed');
})().catch((error) => { console.error(error); process.exit(1); });

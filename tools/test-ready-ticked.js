/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Extras a shop ticked before the reader arrived: which words count, whose tick it was, and what the notice can undo. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), 'src', 'content.js'), 'utf8');
const region = SOURCE.slice(SOURCE.indexOf('/* DEFERRED-EXTRAS-BEGIN */'), SOURCE.indexOf('/* DEFERRED-EXTRAS-END */'));
assert(region.length > 1000, 'the module is there');

/* ---- the words ---- */
const words = region.slice(region.indexOf('const BUYING='), region.indexOf('const buyingHere='));
const kindOn = (host) => {
  const kindOf = vm.runInNewContext('(()=>{' + words + ';return kindOf})()', { location: { hostname: host, pathname: '/checkout' } });
  return (text, o = {}) => {
    const row = { innerText: text + ' ' + (o.beside || ''), parentElement: null, querySelectorAll: () => [1] };
    return kindOf({ name: o.name || '', id: '', getAttribute: () => o.aria || '' }, { text, at: row, named: o.named !== false });
  };
};
const kind = kindOn('shop.example');
for (const text of ['Travel insurance', 'Add shipping protection for $2.98', 'Protect my order from loss and damage', 'Yes, add a 2 year extended warranty', 'Donate £1 to charity',
  'Round up my total for local schools', 'Add a tip', 'Package protection', 'Automatically renew my plan', 'Auto-renewal', 'Cancellation cover £4.50', 'Add gift wrap for £3.00',
  'Yes, upgrade me to priority delivery €5,99', 'Include 30 day premium trial, then $9.99 a month', 'Reiseversicherung hinzufügen', 'Ajouter une assurance annulation', 'Añadir seguro de viaje',
  'Add shipping protection for $2.98 (terms apply)', 'Trip protection. You can cancel any time.']) assert.strictEqual(kind(text), 'paid', text);
assert.strictEqual(kind('Add gift wrap', { beside: '+ £3.00' }), 'paid', 'a price beside the label counts');
for (const text of ['Email me with news and offers', 'Sign up for our newsletter', 'Keep me updated about new products', 'Send me special offers. You can unsubscribe at any time.', 'Text me with exclusive deals',
  'Share my details with trusted partners', 'I would like to receive marketing emails. We never share your address.', "Don't miss out! Send me the latest offers", 'Newsletter abonnieren', 'Recevoir les offres spéciales',
  'Subscribe me to the mailing list. No spam.', 'Email me news and exclusive offers']) assert.strictEqual(kind(text), 'news', text);
assert.strictEqual(kind('Yes, stay in touch with me', { name: 'accepts_marketing' }), 'news', 'the name of the box tells when its words do not');
for (const text of ['', 'I agree to the Terms and Conditions', 'I have read and accept the privacy policy', 'Billing address is the same as shipping', 'Remember me', 'Keep me signed in', 'Save my card for next time',
  'No, I don’t want travel insurance', 'I do not want to receive offers', 'Tick here to opt out of marketing emails', 'Continue without protection', 'Do not share my details with partners', 'Ich möchte keine Angebote',
  'Free delivery', 'Text me when my order ships', 'Email me my receipt', 'Allow cookies for marketing', 'In stock only', 'Under £50', 'Premium cotton T shirt $20.00', 'Express', 'Add gift wrap', 'Add gift wrap £0.00',
  'Show price with VAT', 'This is a gift', 'Pago seguro', 'Leave with a neighbour', 'Make my donation anonymous', 'Gift Aid my donation', 'Hide my name from the donation list', 'Wireless earbuds $39.99']) assert.strictEqual(kind(text), '', 'left alone: ' + text);
assert.strictEqual(kind('Screen protection glass for phone $9', { aria: 'Select item' }), '', 'the box that picks a basket item');
assert.strictEqual(kindOn('www.bestinsurance.example')('Contents insurance'), '', 'an insurer sells insurance on purpose');
assert.strictEqual(kindOn('www.bestinsurance.example')('Email me with news and offers'), 'news', 'but not the emails');

/* ---- a small page ---- */
const settle = async (page) => { for (let i = 0; i < 12; i++) { page.run(); await new Promise((r) => setImmediate(r)); } };
function page(boxes, o = {}) {
  const logs = [], timers = [], on = {}; let now = 1e6;
  const make = (b) => {
    const el = { tagName: 'INPUT', name: b.name || '', id: '', checked: b.checked !== false, defaultChecked: b.attr !== false, disabled: false, required: !!b.required, isConnected: true, clicks: 0, parentElement: null,
      type: b.type || 'checkbox', getAttribute: () => null, closest(sel) { return sel === 'form' ? form : sel === 'label' ? label : b.inside && sel.includes(b.inside) ? {} : null; }, matches: (sel) => (b.type === 'radio' ? sel.includes('radio') : sel.includes('checkbox')),
      click() { this.clicks++; if (b.stuck) return; if (b.type === 'radio') { all.forEach((e) => { if (e.name === el.name) e.checked = e === el; }); } else this.checked = !this.checked; } };
    const label = { tagName: 'LABEL', innerText: b.text, textContent: b.text, isConnected: true, parentElement: null, getBoundingClientRect: () => ({ width: b.hidden ? 0 : 200, height: 20 }), querySelectorAll: () => [el], control: el, click() { this.pressed = 1; }, closest: () => label, matches: () => false, scrollIntoView() { this.shown = 1; }, animate() {} };
    el.labels = [label]; el.label = label; return el;
  };
  let all = [];
  const form = { querySelectorAll: (sel) => (sel.includes('radio') ? all.filter((e) => e.type === 'radio') : o.button ? [{ textContent: o.button }] : []) };
  all = boxes.map(make);
  const group = { contains: () => true, parentElement: null, previousElementSibling: null, getAttribute: () => '', querySelector: () => (o.head ? { textContent: o.head } : null), innerText: [o.head || ''].concat(boxes.map((b) => b.text)).join(' ') };
  all.forEach((e) => { if (e.type === 'radio') { e.parentElement = group; e.form = form; } });
  const loc = new URL(o.url || 'https://shop.example/checkout');
  const box = {
    URL, WeakMap, Set, Array, Promise, Date: { now: () => now }, location: loc,
    document: { hidden: false, referrer: o.referrer || '', getElementById: () => null, querySelectorAll: (sel) => all.filter((e) => sel.includes(e.type) && (!/checked/.test(sel) || e.checked)) },
    performance: { getEntriesByType: () => [{ type: o.nav || 'navigate' }] },
    setTimeout: (fn) => { timers.push(fn); return timers.length; }, WO_TOP: true, window: {},
    WO: Object.assign({ enabled: true, readyTickedExtras: true, untickReadyTicked: false, allowlist: [] }, o.config),
    navigation: { currentEntry: { index: 5 }, entries: () => (o.seen || []).map((url, index) => ({ url, index })) }, log: (type, detail) => logs.push([type, detail.count]), woOn: (_t, type, fn) => { on[type] = fn; }, woObserve: (fn) => { on.change = () => fn([], [], [], true); }, __woAfterParse: (fn) => fn(), __woIdle: (fn) => fn(),
  };
  const api = vm.runInNewContext('(()=>{' + region + ';return readyTicked})()', box);
  return { api, logs, all, on, WO: box.WO, run: () => timers.splice(0).forEach((fn) => fn()), add: (b) => { const el = make(b); all.push(el); return el; },
    press: (target) => { on.pointerdown({ isTrusted: true }); on.click({ isTrusted: true, target }); }, wait: (ms) => { now += ms; } };
}
const COVER = { text: 'Add shipping protection for $2.98' }, MAIL = { text: 'Email me with news and offers' };

(async () => {
  let p = page([COVER, MAIL, { text: 'I agree to the terms and conditions' }]); await settle(p);
  assert.deepStrictEqual(p.logs, [['warned_ready_ticked', 2]], 'one notice for the page');
  assert(p.api.why('warned_ready_ticked').includes('“Add shipping protection for $2.98” and “Email me with news and offers”'), p.api.why('warned_ready_ticked'));
  assert.deepStrictEqual(p.all.map((e) => e.clicks), [0, 0, 0], 'nothing changes until the reader asks');
  const [untick, show] = p.api.buttons('warned_ready_ticked'); assert.deepStrictEqual([untick[0], show[0]], ['Untick them', 'Show me']);
  assert.strictEqual(show[1](), true); assert(p.all[0].label.shown, 'Show me brings it into view');
  let said = untick[1](); await settle(p); assert.strictEqual(await said, 'Done. That takes $2.98 off. Check the total before you pay.');
  assert.deepStrictEqual(p.all.map((e) => e.checked), [false, false, true], 'only the two extras');
  p.on.change(); await settle(p); assert.strictEqual(p.logs.length, 1, 'and it is not said twice');

  p = page([Object.assign({ stuck: true }, COVER)]); await settle(p);
  said = p.api.buttons('warned_ready_ticked')[0][1](); await settle(p);
  assert.strictEqual(await said, 'The page kept one on. Turn it off by hand.', 'never claims what did not happen');

  p = page([COVER, MAIL], { config: { untickReadyTicked: true } }); await settle(p);
  assert.deepStrictEqual(p.logs, [['blocked_ready_ticked', 2]]); assert(p.all.every((e) => !e.checked));
  assert(/^WardenOne turned off “.*That takes \$2\.98 off\.$/.test(p.api.why('blocked_ready_ticked')), p.api.why('blocked_ready_ticked'));
  const [back] = p.api.buttons('blocked_ready_ticked'); assert.strictEqual(back[0], 'Put back'); back[1](); assert(p.all.every((e) => e.checked), 'Put back ticks them again');
  p.on.change(); await settle(p); assert(p.all.every((e) => e.checked) && p.logs.length === 1, 'and they stay that way');

  for (const [why, o] of [['a reload', { nav: 'reload' }], ['going back', { nav: 'back_forward' }], ['coming back by a link', { seen: ['https://shop.example/checkout', 'https://shop.example/checkout/review'] }], ['a page about insurance', { url: 'https://shop.example/travel-insurance/checkout' }], ['the same step drawn again', { referrer: 'https://shop.example/checkout?step=2' }]]) {
    p = page([COVER], Object.assign({ config: { untickReadyTicked: true } }, o)); await settle(p);
    assert(p.all[0].checked && p.logs[0][0] === 'warned_ready_ticked', 'only pointed at after ' + why);
  }

  for (const [why, boxes, o] of [['its own switch is off', [COVER], { config: { readyTickedExtras: false, untickReadyTicked: true } }], ['WardenOne is off', [COVER], { config: { enabled: false } }], ['the site is allowed', [COVER], { config: { allowlist: ['shop.example'] } }],
    ['a page that sells nothing', [COVER], { url: 'https://shop.example/blog/post' }], ['an account settings page', [MAIL], { url: 'https://shop.example/account/preferences' }], ['a box that must stay ticked', [Object.assign({ required: true }, MAIL)], {}],
    ['a newsletter page, where the ticks are the point', [MAIL], { url: 'https://shop.example/newsletter/subscribe' }], ['your own account page', [MAIL], { url: 'https://shop.example/my-account/join' }], ['a label nobody can see', [Object.assign({ hidden: true }, MAIL)], {}], ['a cookie choice', [Object.assign({ inside: 'cookie' }, MAIL)], {}], ['a box that starts empty', [Object.assign({ checked: false }, COVER)], {}],
    ['a tick the browser put back', [Object.assign({ attr: false }, COVER)], { nav: 'back_forward' }]]) {
    p = page(boxes, o); await settle(p); assert.strictEqual(p.logs.length, 0, 'quiet: ' + why); assert(p.all.every((e) => e.clicks === 0), 'untouched: ' + why);
  }
  p = page([COVER], { url: 'https://shop.example/product/kettle', button: 'Buy now' }); await settle(p); assert.strictEqual(p.logs.length, 1, 'a product page with a buy button counts');

  /* ---- choices that are not tick boxes ---- */
  const pick = (texts, on) => texts.map((text, i) => ({ type: 'radio', name: 'g', text, checked: i === on, attr: i === on }));
  const AUTO = { config: { untickReadyTicked: true } };
  for (const [head, texts, on, no, says] of [['Add a tip', ['No tip', '10%', '15%', '20%'], 2, 0, '“Add a tip: 15%”'], ['Travel insurance', ['Yes, £14.50', 'No thanks'], 0, 1, '“Travel insurance: Yes, £14.50”. That takes £14.50 off.'],
    ['', ['\u25cf Yes, protect my trip for $19.00', '\u25cb No, I will take the risk'], 0, 1, '“Yes, protect my trip for $19.00”. That takes $19.00 off.']]) {
    p = page(pick(texts, on), Object.assign({ head }, AUTO)); await settle(p);
    assert.deepStrictEqual(p.logs, [['blocked_ready_ticked', 1]], texts[on]); assert.deepStrictEqual(p.all.map((e) => e.checked), texts.map((_, i) => i === no), 'the plain no is picked');
    assert(p.api.why('blocked_ready_ticked').includes(says), p.api.why('blocked_ready_ticked'));
    p.api.buttons('blocked_ready_ticked')[0][1](); assert(p.all[on].checked, 'Put back picks it again'); p.on.change(); await settle(p); assert(p.all[on].checked && p.logs.length === 1);
  }
  p = page(pick(['No tip', '15%'], 1), { head: 'Add a tip' }); await settle(p); assert.strictEqual(p.api.buttons('warned_ready_ticked')[0][0], 'Turn it off', 'with the second switch off it only asks');
  for (const [why, head, texts, on, o] of [['delivery speeds', 'Delivery', ['Standard £3.99', 'Express £7.99'], 0], ['a cheaper parcel is not a plain no', 'Delivery and insurance', ['Tracked with insurance £4.99', 'No tracking £2.99'], 0], ['no rush delivery', 'Shipping insurance', ['Fast, insured £4.99', 'No rush'], 0],
    ['the no is already picked', 'Travel insurance', ['Yes, £14.50', 'No thanks'], 1], ['a question with no price', 'Do you have travel insurance?', ['Yes', 'No'], 0], ['Gift Aid', 'Gift Aid your £20 donation', ['Yes, I am a UK taxpayer', 'No'], 0], ['a size', 'Size', ['Medium', 'Large'], 0], ['a donation site', 'Your donation', ['£20', 'No thanks'], 0, { url: 'https://www.donate.example/donate' }]]) {
    p = page(pick(texts, on), Object.assign({ head }, AUTO, o)); await settle(p); assert(!p.logs.length && p.all[on].checked, 'left alone: ' + why);
  }
  p = page(pick(['No tip', '15%'], 0), Object.assign({ head: 'Add a tip' }, AUTO)); await settle(p); p.on.keydown({ isTrusted: true, key: 'ArrowDown' }); p.all[1].click(); p.on.change(); await settle(p); assert(p.all[1].checked && !p.logs.length, 'a tip picked with the arrow keys is theirs');

  p = page([Object.assign({}, COVER, { checked: false })], { config: { untickReadyTicked: true } }); await settle(p);
  p.press(p.all[0].label); p.all[0].checked = true; p.on.change(); await settle(p);
  assert(p.all[0].checked && !p.logs.length, 'a box the reader ticked is theirs');

  p = page([], { config: { untickReadyTicked: true } }); await settle(p);
  const button = { textContent: 'Add insurance', closest: (sel) => (sel === 'label' ? null : button), matches: () => false, querySelectorAll: () => [], querySelector: () => null };
  p.press(button); p.add(COVER); p.on.change(); await settle(p); assert(p.all[0].checked && !p.logs.length, 'so is one that follows an Add insurance button');
  p.wait(9000); p.add(MAIL); p.on.change(); await settle(p); assert.deepStrictEqual(p.logs, [['blocked_ready_ticked', 1]], 'a later step is looked at again');

  assert(!/detail[^;]*\bname\b|log\([^)]*(?:text|name)/.test(region), 'the words on the page never enter the event');
  console.log('ready ticked tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

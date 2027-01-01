/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Google's sign in popup: hidden only when a page opens it by itself, and passkeys and pressed sign ins are untouched. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const between = (source, from, to) => { const at = source.indexOf(from); assert(at > 0, from); return source.slice(at, source.indexOf(to, at)); };
const GOOGLE = { configURL: 'https://accounts.google.com/gsi/fedcm.json', clientId: 'x' };
const ask = (more, top) => Object.assign({ identity: Object.assign({ providers: [GOOGLE] }, more) }, top);

/* ---- the popup the browser draws ---- */
function page(config, o = {}) {
  const s = { events: [], asked: [], now: 1e6, config: Object.assign({ enabled: true, hideGooglePrompt: true }, config), ready: o.ready !== false };
  class CredentialsContainer {}
  const original = function get(options) { s.asked.push(options); return Promise.resolve('native'); };
  CredentialsContainer.prototype.get = original;
  class Clock extends Date { static now() { return s.now; } }
  const box = { CredentialsContainer: o.missing ? undefined : CredentialsContainer, Array, String, Promise, Reflect, URL, Date: Clock, location: { href: 'https://news.site/a' }, DOMException: class extends Error { constructor(m, n) { super(m); this.name = n; } },
    woTimeout: (fn) => fn(), configReady: () => s.ready, cfg: () => s.config, masterEnabled: () => s.config.enabled !== false && !o.allowed, woOn: (_t, _n, fn) => { s.click = fn; }, document: {}, emit: (type) => s.events.push(type) };
  s.start = vm.runInNewContext('(() => {' + between(read('anti-redirect.js'), '  const hideGooglePrompt = (() => {', '  const pressedGoogleSignInPopup') + 'return hideGooglePrompt; })()', box);
  s.start(); const holder = new CredentialsContainer();
  s.get = (options) => holder.get(options).catch((e) => e.name);
  s.native = () => CredentialsContainer.prototype.get === original;
  s.press = (words, isTrusted = true) => { const el = { getAttribute: () => null, textContent: words }; s.click({ isTrusted, target: { closest: () => el } }); };
  return s;
}

/* ---- the older frame in the page ---- */
const oldFrame = between(read('bridge.js'), '  /* The older Google sign in popup', '  /* Sale timers that start again.');
function frame(o = {}) {
  const added = [], on = {};
  const box = { String, location: { protocol: 'https:', hostname: o.host || 'news.site' }, bridgeConfigReady: true, bridgeConfig: Object.assign({ enabled: true, hideGooglePrompt: true }, o.config), bridgeHostAllowedByUser: () => !!o.allowed, woOn: (_t, n, fn) => { on[n] = fn; },
    document: { createElement: () => ({ disabled: false }), head: { appendChild: (el) => added.push(el) } } };
  box.window = box; box.top = o.child ? {} : box; vm.runInNewContext(oldFrame, box);
  return { added, press: (words, isTrusted = true) => on.click({ isTrusted, target: { closest: () => ({ getAttribute: () => null, textContent: words }) } }) };
}

(async () => {
  assert(/^ {2}hideGooglePrompt: false,$/m.test(read('background.js')), 'off until someone turns it on');
  let s = page();
  assert.strictEqual(await s.get(ask()), 'NetworkError', 'the answer Chrome gives with nobody signed in'); await s.get(ask());
  assert.deepStrictEqual([s.asked.length, s.events.length, s.events[0]], [0, 1, 'blocked_google_prompt'], 'counted once for the page');
  for (const [why, options] of [['a passkey', { publicKey: {} }], ['a passkey while typing', { publicKey: {}, mediation: 'conditional' }], ['a saved password', { password: true }], ['a text message code', { otp: { transport: ['sms'] } }], ['nothing at all', undefined], ['a sign in button', ask({ mode: 'active' })], ['an older sign in button', ask({}, { mode: 'button' })], ['a quiet sign in', ask({}, { mediation: 'silent' })],
    ['another company', ask({ providers: [{ configURL: 'https://id.company.example/fedcm.json' }] })], ['a choice of companies', ask({ providers: [GOOGLE, { configURL: 'https://id.company.example/fedcm.json' }] })], ['a lookalike address', ask({ providers: [{ configURL: 'https://accounts.google.com.evil.example/x' }] })], ['no company', ask({ providers: [] })], ['a broken address', ask({ providers: [{ configURL: 'https://' }] })]]) {
    s = page(); assert.strictEqual(await s.get(options), 'native', why + ' goes through'); assert.strictEqual(s.asked[0], options, 'and arrives unchanged'); assert.strictEqual(s.events.length, 0);
  }
  s = page(); s.press('Sign in with Google'); assert.strictEqual(await s.get(ask()), 'native', 'a pressed sign in shows it'); s.now += 11000; assert.strictEqual(await s.get(ask()), 'NetworkError', 'and only that one');
  s = page(); s.press('Read more'); s.press('Sign in', false); assert.strictEqual(await s.get(ask()), 'NetworkError', 'other presses, and presses the page makes up, do not');
  for (const [why, config, o] of [['its switch off', { hideGooglePrompt: false }], ['never chosen', { hideGooglePrompt: undefined }], ['WardenOne off', { enabled: false }], ['an allowed site', {}, { allowed: true }], ['settings not here yet', {}, { ready: false }]]) assert(page(config, o).native(), 'nothing is wrapped with ' + why);
  page({}, { missing: true });
  s = page(); s.config.hideGooglePrompt = false; assert.strictEqual(await s.get(ask()), 'native', 'turning it off works at once');
  assert(/popupBootstrapConfig = null;\s*hideGooglePrompt\(\);/.test(read('anti-redirect.js')), 'it starts when the settings arrive');

  let f = frame(); assert.strictEqual(f.added.length, 1); assert(/credential_picker_container/.test(f.added[0].textContent) && !/gsi\/button/.test(f.added[0].textContent), 'the sign in button stays');
  f.press('Read more'); f.press('Sign in', false); assert.strictEqual(f.added[0].disabled, false); f.press('Log in'); assert.strictEqual(f.added[0].disabled, true, 'a pressed sign in brings it back');
  for (const o of [{ config: { hideGooglePrompt: false } }, { config: { enabled: false } }, { allowed: true }, { child: true }, { host: 'accounts.google.com' }, { host: 'www.google.co.uk' }]) assert.strictEqual(frame(o).added.length, 0, JSON.stringify(o));
  assert.strictEqual(frame({ host: 'notgoogle.com' }).added.length, 1);
  console.log('Google sign in popup tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

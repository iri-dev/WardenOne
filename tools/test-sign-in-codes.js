/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Sign in code scams: which pages get the question, who sent the reader, what is remembered, and the pages that show a code. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const GUARD = read('oauth-guard.js');
const SOURCE = read('src/content.js');

/* ---- the addresses ---- */
const table = vm.runInNewContext('(' + /const CODE_PAGES = (\[[\s\S]*?\n {2}\]);/.exec(GUARD)[1] + ')');
const serviceFor = (url) => { const u = new URL(url); const hit = table.find(([, re]) => re.test(u.hostname + u.pathname + u.search + u.hash)); return hit ? hit[0] : ''; };
const entry = JSON.parse(read('manifest.json')).content_scripts.find((one) => one.js.includes('oauth-guard.js'));
const covered = (url) => { const u = new URL(url); return entry.matches.some((m) => { const [, host, rest] = /^https:\/\/([^/]+)(\/.*)$/.exec(m);
  const hostOk = host.startsWith('*.') ? u.hostname.endsWith(host.slice(1)) : host === u.hostname; return hostOk && new RegExp('^' + rest.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(u.pathname + u.search); }); };
for (const [url, name] of [['https://login.microsoftonline.com/common/oauth2/deviceauth', 'Microsoft'], ['https://login.microsoftonline.com/contoso.example/oauth2/v2.0/deviceauth?x=1', 'Microsoft'], ['https://login.live.com/oauth20_remoteconnect.srf', 'Microsoft'],
  ['https://accounts.google.com/o/oauth2/device/usercode?hl=en-GB&enable_delegation=1', 'Google'], ['https://github.com/login/device', 'GitHub'], ['https://github.com/login/device?skip_account_picker=true', 'GitHub'], ['https://gitlab.com/oauth/device', 'GitLab'],
  ['https://login.salesforce.com/setup/connect', 'Salesforce'], ['https://acme.my.salesforce.com/setup/connect', 'Salesforce'], ['https://acme.awsapps.com/start/#/device?user_code=ABCD-EFGH', 'AWS'], ['https://device.sso.us-east-1.amazonaws.com/?user_code=ABCD-EFGH', 'AWS'],
  ['https://www.amazon.co.uk/a/code', 'Amazon'], ['https://www.facebook.com/device', 'Facebook']]) {
  assert.strictEqual(serviceFor(url), name, url); assert(covered(url), 'the guard runs on ' + url);
}
for (const url of ['https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=x', 'https://login.live.com/login.srf', 'https://accounts.google.com/v3/signin/identifier', 'https://github.com/login', 'https://github.com/login/device/success', 'https://github.com/login/devices',
  'https://acme.awsapps.com/start/#/?tab=accounts', 'https://www.facebook.com/devices']) assert.strictEqual(serviceFor(url), '', 'an ordinary sign in is left alone: ' + url);

/* ---- the worker ---- */
function worker(config, tabs = 2) {
  const s = { store: Object.assign({ enabled: true }, config), history: [], removed: [], updated: [], now: 1e9 };
  const urlHost = (raw) => { try { return new URL(raw).hostname.toLowerCase(); } catch (_) { return ''; } };
  const under = (host, list) => (list || []).some((d) => host === d || host.endsWith('.' + d));
  s.opened = {};
  const box = vm.createContext({ OPENED_FROM: s.opened, Map, Object, String, Date: { now: () => s.now }, DEFAULT_CONFIG: { enabled: true, signInCodeGuard: true, silentMode: false }, urlHost, localGet: async () => ({ wardenone_config: s.store }), tabsQuery: async () => Array(tabs).fill({}),
    isLocalOrPrivateHost: (h) => /^(?:localhost|127\.|10\.|192\.168\.)|\.local$/.test(h), hostMatchesAllowlist: under, activeAllowlist: (c) => c.allowlist || [], hostMatchesSite: (h, p) => under(h, [p]), updateStoredConfig: async (fn) => { fn(s.store); }, queueHistory: (e) => s.history.push(e),
    chrome: { tabs: { remove: async (id) => s.removed.push(id), update: async (id, o) => s.updated.push([id, o.url]) } } });
  const helper = read('app-impostors.js'); const at = helper.indexOf('function fakeFileSwitchOn');
  vm.runInContext(helper.slice(at, helper.indexOf('\n}\n', at) + 3) + read('sign-in-codes.js'), box);
  const page = { Microsoft: 'https://login.microsoftonline.com/common/oauth2/deviceauth', GitHub: 'https://github.com/login/device' };
  s.send = (step, o = {}) => box.handleSignInCode({ url: o.url || page[o.service || 'Microsoft'], tab: { id: o.tab || 7, url: '' } }, { kind: 'sign-in-code', service: o.service || 'Microsoft', step, from: o.from || '', forever: o.forever });
  return s;
}

/* ---- a page showing a code ---- */
const region = SOURCE.slice(SOURCE.indexOf('/* DEFERRED-CODES-BEGIN */'), SOURCE.indexOf('/* DEFERRED-CODES-END */'));
function lure(o) {
  const logs = [], timers = [];
  const body = { textContent: o.text + ' ' + (o.script || ''), innerText: o.text };
  vm.runInNewContext(region, { Array, RegExp, WO: Object.assign({ enabled: true, signInCodeGuard: true, allowlist: [] }, o.config), WO_TOP: o.top !== false, location: { protocol: 'https:', hostname: o.host || 'files-share.example' }, log: (t, d) => logs.push([t, d]),
    document: { hidden: false, body, links: (o.links || []).map((href) => ({ href })), getElementsByTagName: () => ({ length: o.size || 80 }), querySelectorAll: (sel) => (sel.startsWith('pre') ? (o.pre || []).map((textContent) => ({ textContent })) : (o.values || []).map((value) => ({ value }))) },
    setTimeout: (fn) => { timers.push(fn); return 1; }, __woIdle: (fn) => fn(), __woAfterParse: (fn) => fn(), woOn() {}, woObserve() {} });
  for (let i = 0; i < 5; i++) timers.splice(0).forEach((fn) => fn());
  return logs;
}

(async () => {
  let s = worker();
  assert.deepStrictEqual({ ...(await s.send('seen')) }, { ok: true, ask: true, from: '' }, 'typed in by hand still asks');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(s.history)), [{ type: 'warned_sign_in_code', detail: { service: 'Microsoft', from: '' }, url: 'https://login.microsoftonline.com', at: 1e9 }]);
  assert.strictEqual((await s.send('seen', { from: 'https://www.files-share.example/doc?id=9' })).from, 'files-share.example', 'names the site and nothing else');
  for (const from of ['https://www.google.com/', 'https://www.bing.com/search?q=devicelogin', 'https://www.microsoft.com/', 'https://login.live.com/', 'http://homeassistant.local/', 'http://192.168.1.4/', 'not an address']) assert.strictEqual((await s.send('seen', { from })).from, '', 'not a site sending them: ' + from);

  s.opened[7] = { url: 'https://hidden.example/x', clickAt: s.now - 5000 }; assert.strictEqual((await s.send('seen')).from, 'hidden.example', 'a page that hides itself is still named'); s.opened[7] = { url: 'https://hidden.example/x', clickAt: 0, at: s.now - 6 * 60 * 1000 };
  assert.strictEqual((await s.send('seen')).from, '', 'an old tab does not blame the site that opened it');

  await s.send('mine'); assert.strictEqual((await s.send('seen')).ask, false, 'answered once for this visit');
  assert.strictEqual((await s.send('seen', { tab: 8 })).ask, true, 'another tab is another visit'); assert.strictEqual((await s.send('seen', { service: 'GitHub' })).ask, true, 'and so is another company');
  s.now += 11 * 60 * 1000; assert.strictEqual((await s.send('seen')).ask, true, 'a later visit asks again');

  s = worker({ toastMutes: { 'warned_x|a.example': 5 } }); await s.send('mine', { forever: true });
  assert.deepStrictEqual({ ...s.store.toastMutes }, { 'warned_x|a.example': 5, 'sign_in_code|Microsoft': 0 }, 'the tick is kept with the other silenced notices'); s.now += 11 * 60 * 1000;
  assert.strictEqual((await s.send('seen')).ask, false); assert.strictEqual((await s.send('seen', { from: 'https://files-share.example/' })).ask, true, 'but a site sending them there still asks');
  assert.strictEqual((await s.send('seen', { service: 'GitHub' })).ask, true, 'and it is for one company');

  for (const [why, config] of [['its switch off', { signInCodeGuard: false }], ['WardenOne off', { enabled: false }], ['an allowed site', { allowlist: ['microsoftonline.com'] }], ['off for this site', { siteOverrides: { 'login.microsoftonline.com': { signInCodeGuard: false } } }]]) {
    s = worker(config); assert.strictEqual((await s.send('seen', { from: 'https://files-share.example/' })).ask, false, 'quiet with ' + why); assert.strictEqual(s.history.length, 0);
  }
  s = worker({ silentMode: true }); assert.strictEqual((await s.send('seen')).ask, false); assert.strictEqual(s.history.length, 1, 'silent mode keeps the record');
  s = worker(); assert.strictEqual((await s.send('mine', { url: 'https://evil.example/', forever: true })).ok, false, 'only the real pages can answer'); assert(!s.store.toastMutes); assert.strictEqual((await s.send('seen', { service: 'constructor' })).ok, false);
  await s.send('leave'); assert.deepStrictEqual(s.removed, [7]); s = worker({}, 1); await s.send('leave'); assert.deepStrictEqual(s.updated, [[7, 'about:blank']], 'the last tab is emptied and not closed');

  const SAYS = 'Your document is ready. Copy this code and paste it on the next page: ', LINK = ['https://microsoft.com/devicelogin'];
  for (const [why, o] of [['a link', { text: SAYS + 'F7QK2M9XD', links: LINK }], ['an address kept in a script', { text: SAYS + 'F7QK2M9XD', script: "window.open('https://microsoft.com/devicelogin')" }], ['a code in a box', { text: SAYS, values: ['F7QK2M9XD'], links: LINK }],
    ['GitHub', { text: 'Verification code WDJB-MJHT', links: ['https://github.com/login/device'] }], ['Google', { text: 'Enter code GQV-HFT-KDS to join', links: ['https://www.google.com/device'] }], ['Spanish', { text: 'Tu código: F7QK2M9XD', links: LINK }]]) assert.deepStrictEqual(lure(o).map((l) => l[0]), ['warned_sign_in_code'], 'warns for ' + why);
  assert.deepStrictEqual({ ...lure({ text: SAYS + 'F7QK2M9XD', links: LINK })[0][1] }, {}, 'the code is never passed on');
  for (const [why, o] of [['no code', { text: SAYS, links: LINK }], ['no code page', { text: 'Your order code is F7QK2M9XD', links: ['https://shop.example/'] }], ['instructions', { text: SAYS + 'F7QK2M9XD', pre: ['enter the code F7QK2M9XD'], links: LINK }], ['a long article', { text: SAYS + 'F7QK2M9XD', links: LINK, size: 4000 }],
    ['the company itself', { host: 'learn.microsoft.com', text: SAYS + 'F7QK2M9XD', links: LINK }], ['a box at home', { host: 'homeassistant.local', text: SAYS + 'WDJB-MJHT', links: ['https://github.com/login/device'] }], ['plain words', { text: 'Use code DOWNLOAD at the next page', links: LINK }], ['an order number', { text: 'Code page, order 123456789', links: LINK }],
    ['its switch off', { text: SAYS + 'F7QK2M9XD', links: LINK, config: { signInCodeGuard: false } }], ['an allowed site', { text: SAYS + 'F7QK2M9XD', links: LINK, config: { allowlist: ['files-share.example'] } }], ['a frame', { text: SAYS + 'F7QK2M9XD', links: LINK, top: false }]]) assert.deepStrictEqual(lure(o), [], 'quiet for ' + why);

  const box = GUARD.slice(GUARD.indexOf('function showCodeQuestion'), GUARD.indexOf('function checkCodePage'));
  assert(box.includes('event.isTrusted && overlay.owns(button)'), 'only a real press on its own button counts');
  console.log('sign in code tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

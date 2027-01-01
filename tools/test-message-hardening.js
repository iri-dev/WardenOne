/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Exercise hostile worker-message inputs, sender gates and rate limits.
   Run: node tools/test-message-hardening.js */
'use strict';

const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('extension/background.js', 'utf8');
const manifest = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));

let failed = 0;
function check(name, ok, extra) {
  if (ok) { console.log('  ok  - ' + name); return; }
  failed++;
  console.error('  FAIL - ' + name + (extra ? ' :: ' + extra : ''));
}

/* ---------- load the real guards into a sandbox ---------- */
const EXT_ID = 'wardenone-test-id';
const context = {
  URL, String, Boolean, Object, Date, Math, console,
  chrome: {
    runtime: {
      id: EXT_ID, getURL: (p) => 'chrome-extension://' + EXT_ID + '/' + String(p || ''),
      getManifest: () => ({ ...manifest, web_accessible_resources: [
        ...manifest.web_accessible_resources, { resources: ['/public/*', 'shared+test.html'] },
      ] }),
    },
  },
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('extension/domain-utils.js', 'utf8'), context);

const from = source.indexOf('function messageSenderIsExtensionPage(sender)');
const to = source.indexOf('// Always-catch wrapper for promise-returning message handlers');
if (from < 0 || to <= from) throw new Error('guard source markers not found');

// The limiter depends on its store and pruner, so take the whole block.
const rateFrom = source.indexOf('const TAB_MESSAGE_RATE');
const rateEnd = source.indexOf('\n}', source.indexOf('function allowTabMessageRate(')) + 2;
if (rateFrom < 0 || rateEnd <= rateFrom) throw new Error('rate limiter source markers not found');
vm.runInContext(
  source.slice(rateFrom, rateEnd) + '\n'
    + source.slice(from, to)
    + '\nthis.api = { messageSenderIsExtensionPage, messageSenderIsWebAccessiblePage, messageSenderIsTab, messageSenderMatchesHost,'
    + ' messageCleanHost, messageSameHost, messageIsCookiePermissionEscape, allowTabMessageRate };',
  context,
);
const api = context.api;

/* ---------- the real tables, read from source ---------- */
const slice = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const allowed = new Set(
  [...slice('TAB_CONTEXT_ALLOWED_MESSAGES = new Set([', ']);').matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]),
);
const rateLimits = new Set(
  [...slice('TAB_CONTEXT_RATE_LIMITS = {', '\n};').matchAll(/'([a-z0-9-]+)':/g)].map((m) => m[1]),
);
const kinds = [...new Set([...source.matchAll(/msg\.kind === '([a-z0-9-]+)'/g)].map((m) => m[1]))];

/* A handler existing is not enough: the tab-context gate runs before dispatch. The
 * engine watchdog and navigation relay both spent a release in that exact state --
 * emitted by bridge.js, handled by background.js, and rejected between the two.
 * Derive the literal bridge sends so another message cannot fall into that gap. */
const bridgeSource = fs.readFileSync('extension/bridge.js', 'utf8');
const bridgeKinds = [...new Set(
  [...bridgeSource.matchAll(/chrome\.runtime\.sendMessage\(\s*\{\s*kind:\s*'([a-z0-9-]+)'/g)]
    .map((m) => m[1]),
)];
const SPECIAL_TAB_ESCAPES = new Set(['set-site-permission']);
const unroutableBridgeKinds = bridgeKinds.filter((kind) =>
  !allowed.has(kind) && !SPECIAL_TAB_ESCAPES.has(kind));

check('background handles a non-trivial message surface', kinds.length >= 60, kinds.length + ' kinds');
check('the tab allowlist is a strict subset of the surface',
  [...allowed].every((k) => kinds.includes(k)),
  [...allowed].filter((k) => !kinds.includes(k)).join(', '));
check('every literal bridge message can pass the tab-context gate',
  unroutableBridgeKinds.length === 0,
  'rejected before dispatch: ' + unroutableBridgeKinds.join(', '));

/* Rule: anything reachable from a web page must be rate limited. */
const unlimited = [...allowed].filter((k) => !rateLimits.has(k));
check('every tab-reachable message kind has a rate limit',
  unlimited.length === 0, 'missing: ' + unlimited.join(', '));

/* Rule: privileged kinds must NOT be reachable from a tab at all. */
const PRIVILEGED = ['clean-browser', 'clear-site-data', 'clear-learned', 'set-config',
  'apply-onboarding-recommended', 'apply-onboarding-max-privacy', 'force-list-update',
  'download-trust-add', 'download-trust-remove', 'breach-check',
  'review-extension-snapshot', 'forget-extension-review', 'import-extension-reputation',
  'clear-imported-extension-reputation', 'open-installed-extension-details',
  // Grants a temporary exemption from a malware/phishing verdict. Only the block
  // screen may ask for it; a page being able to self-exempt would defeat the block.
  'safe-browsing-allow-once',
  // User rules and custom lists. The setters are obvious -- a page that could
  // write filter rules or subscribe you to a list controls what you block. The
  // getters are here too: which lists someone subscribes to is a stable,
  // distinctive trait, so answering that question to a page would hand out a
  // fingerprint the rest of the extension exists to prevent.
  'user-rules-get', 'user-rules-set', 'custom-lists-get',
  'custom-list-add', 'custom-list-update', 'custom-list-toggle', 'custom-list-remove'];
for (const kind of PRIVILEGED) {
  if (!kinds.includes(kind)) continue;
  check('privileged kind is not tab-reachable: ' + kind, !allowed.has(kind));
}

/* ---------- forged senders ---------- */
const extPage = { id: EXT_ID, url: 'chrome-extension://' + EXT_ID + '/popup.html' };
const realTab = { id: EXT_ID, frameId: 0, url: 'https://example.com/page', tab: { id: 7, url: 'https://example.com/page' } };
const noSender = undefined;
const spoofedId = { id: 'some-other-extension', url: 'chrome-extension://some-other-extension/popup.html' };
const tabClaimingExtUrl = { id: EXT_ID, tab: { id: 9, url: 'https://evil.example/x' }, url: 'chrome-extension://' + EXT_ID + '/popup.html' };

check('extension page is recognized', api.messageSenderIsExtensionPage(extPage) === true);
check('a different extension id is rejected', api.messageSenderIsExtensionPage(spoofedId) === false);
check('another extension origin is rejected even with our sender id',
  api.messageSenderIsExtensionPage({ ...spoofedId, id: EXT_ID }) === false);
check('undefined sender is not an extension page', api.messageSenderIsExtensionPage(noSender) === false);
check('undefined sender is not a tab', api.messageSenderIsTab(noSender) === false);
check('real tab is recognized as a tab', api.messageSenderIsTab(realTab) === true);
check('extension page is not treated as a tab', api.messageSenderIsTab(extPage) === false);
check('a tab cannot promote itself by claiming an extension URL',
  api.messageSenderIsTab(tabClaimingExtUrl) === false
    && api.messageSenderIsExtensionPage(tabClaimingExtUrl) === true,
  'a tab supplying sender.url must not gain tab-context bypass silently');

const publicPaths = manifest.web_accessible_resources.flatMap((entry) => entry.resources).concat([
  'ip-logger-warning.html?view=compact#status', '%69p-logger-warning.html',
  'public/warning.html', 'public/nested/warning.html', 'shared+test.html', '%ZZ',
]);
const publicSenders = publicPaths.flatMap((path) => [0, 1].map((frameId) => ({
  id: EXT_ID, url: 'chrome-extension://' + EXT_ID + '/' + path,
  frameId, tab: { id: 9, url: 'https://evil.example/' },
})));
check('public resources, encoded paths and wildcard matches never receive private-page or tab trust',
  publicSenders.every((sender) => api.messageSenderIsWebAccessiblePage(sender)
    && !api.messageSenderIsExtensionPage(sender) && !api.messageSenderIsTab(sender)));
check('public path patterns preserve literal characters and directory boundaries',
  ['publicity.html', 'sharedXtest.html'].every((path) =>
    api.messageSenderIsExtensionPage({ ...extPage, url: 'chrome-extension://' + EXT_ID + '/' + path })));

/* ---------- host confusion ---------- */
check('tab may ask about its own host', api.messageSenderMatchesHost(realTab, 'https://example.com/other') === true);
check('tab may not ask about another host', api.messageSenderMatchesHost(realTab, 'https://bank.example') === false);
check('suffix confusion is rejected', api.messageSenderMatchesHost(realTab, 'https://example.com.evil.test') === false);
check('prefix confusion is rejected', api.messageSenderMatchesHost(realTab, 'https://notexample.com') === false);
check('empty host is rejected', api.messageSenderMatchesHost(realTab, '') === false);
check('non-host junk is rejected',
  api.messageCleanHost('javascript:alert(1)') === '' && api.messageCleanHost('a b c') === '');
check('www. is normalized, not a bypass', api.messageSameHost('https://www.example.com', 'https://example.com') === true);
check('a www tenant cannot claim its private hosting platform', !api.messageSameHost('www.webflow.io', 'webflow.io'));
check('unrelated private tenants cannot claim one another', !api.messageSameHost('alice.webflow.io', 'bob.webflow.io'));

/* ---------- the cookie-permission escape hatch ---------- */
const escape = { kind: 'set-site-permission', key: 'cookies', setting: 'allow', url: 'https://example.com/x' };
check('cookie escape works only for the sender own host',
  api.messageIsCookiePermissionEscape(escape, realTab) === true);
check('cookie escape refuses another host',
  api.messageIsCookiePermissionEscape({ ...escape, url: 'https://bank.example/x' }, realTab) === false);
check('cookie escape refuses a different setting',
  api.messageIsCookiePermissionEscape({ ...escape, setting: 'block' }, realTab) === false);
check('cookie escape refuses a different key',
  api.messageIsCookiePermissionEscape({ ...escape, key: 'javascript' }, realTab) === false);
check('cookie escape refuses a non-http scheme',
  api.messageIsCookiePermissionEscape({ ...escape, url: 'javascript:alert(1)' }, realTab) === false);

/* ---------- malformed payloads must not throw ---------- */
const JUNK = [null, undefined, 0, '', [], {}, { kind: null }, { kind: 123 },
  { kind: 'x'.repeat(5000) }, { kind: '__proto__' }, { kind: 'constructor' }];
let threw = '';
for (const m of JUNK) {
  for (const s of [noSender, extPage, realTab, spoofedId]) {
    try {
      api.messageSenderIsTab(s);
      api.messageSenderIsExtensionPage(s);
      api.messageSenderMatchesHost(s, m && m.kind);
      api.messageIsCookiePermissionEscape(m, s);
    } catch (e) { threw = JSON.stringify(m) + ' :: ' + e.message; }
  }
}
check('malformed messages never throw in the guards', threw === '', threw);

/* Exercise the shipped pre-dispatch gate, including its public-page exception. */
let messageListener;
let loggerListener;
context.chrome.runtime.onMessage = { addListener(fn) { messageListener = fn; } };
context.chrome.runtime.onConnect = { addListener(fn) { loggerListener = fn; } };
context.respond = (result, callback) => callback(result);
context.grabberNavigationStatus = () => ({ route: 'warning-status' });
context.resolveTrackingRedirect = () => ({ route: 'tracking-redirect' });
context.returnFromDownloadSite = () => ({ route: 'download-return' });
context.badgeRuleAction = () => ({ route: 'badge-action' });
const listenerStart = source.indexOf('chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {',
  source.indexOf('function privacyTestSettings('));
const gateEnd = source.indexOf("  if (msg && msg.kind === 'domain-age'", listenerStart);
if (listenerStart < 0 || gateEnd <= listenerStart) throw new Error('message gate source markers not found');
vm.runInContext(source.slice(source.indexOf('const TAB_CONTEXT_ALLOWED_MESSAGES ='),
  source.indexOf('const TAB_SAFE_BROWSING_CONTEXTS ='))
  + '\n' + source.slice(listenerStart, gateEnd) + "sendResponse({ route: 'private' }); return true; });", context);
function route(message, sender) {
  let result;
  messageListener(message, sender, (value) => { result = value; });
  return result;
}
const deniedMessages = kinds.filter((kind) => !['grabber-navigation-status', 'tracking-redirect-resolve', 'download-site-return'].includes(kind))
  .concat('future-privileged-kind').map((kind) => ({ kind })).concat(JUNK);
check('every other message kind, including tab-allowed and future kinds, is denied from public pages',
  publicSenders.every((sender) => deniedMessages.every((message) =>
    route(message, sender)?.error === 'Not allowed from this context.')));
check('public pages can reach the warning-status validation handler', publicSenders.every((sender) =>
  route({ kind: 'grabber-navigation-status' }, sender)?.route === 'warning-status'));
check('redirect messages reach only the scoped redirect validation handler', publicSenders.every((sender) =>
  route({ kind: 'tracking-redirect-resolve' }, sender)?.route === 'tracking-redirect'));
check('download return messages reach only the scoped return validation handler', publicSenders.every((sender) =>
  route({ kind: 'download-site-return' }, sender)?.route === 'download-return'));
check('download return rejects caller-supplied destinations and tab identifiers', publicSenders.every((sender) =>
  [{ url: 'https://attacker.example/' }, { tabId: 1 }].every(extra =>
    route({ kind: 'download-site-return', ...extra }, sender)?.ok === false)));
check('private extension pages retain their normal message route',
  route({ kind: 'get-config' }, extPage)?.route === 'private');

let activityListener;
context.chrome.runtime.onMessage.addListener = (fn) => { activityListener = fn; };
const activityStart = source.indexOf('chrome.runtime.onMessage.addListener((msg, sender) => {');
const activityGateEnd = source.indexOf('  const tabId = sender.tab.id;', activityStart);
if (activityStart < 0 || activityGateEnd <= activityStart) throw new Error('activity gate source markers not found');
vm.runInContext(source.slice(activityStart, activityGateEnd) + 'this.activityAccepted = true; });', context);
check('public pages cannot bypass the router through the separate activity listener', publicSenders.every((sender) => {
  context.activityAccepted = false;
  activityListener({ kind: 'rg-block' }, sender);
  return !context.activityAccepted;
}));
context.activityAccepted = false;
activityListener({ kind: 'rg-block' }, realTab);
check('real content scripts retain their activity route', context.activityAccepted === true);

const loggerStart = source.indexOf('chrome.runtime.onConnect.addListener((port) => {');
const loggerGateEnd = source.indexOf('    LOG_PORTS.add(port);', loggerStart);
if (loggerStart < 0 || loggerGateEnd <= loggerStart) throw new Error('logger gate source markers not found');
vm.runInContext(source.slice(loggerStart, loggerGateEnd) + 'this.loggerAccepted = true; });', context);
check('public pages cannot open the privileged logger port', publicSenders.every((sender) => {
  let disconnected = false;
  context.loggerAccepted = false;
  loggerListener({ name: 'wardenone-logger', sender, disconnect() { disconnected = true; } });
  return disconnected && !context.loggerAccepted;
}));
context.loggerAccepted = false;
loggerListener({ name: 'wardenone-logger', sender: {
  ...extPage, url: 'chrome-extension://' + EXT_ID + '/network.html',
}, disconnect() {} });
check('the private network logger page retains its port', context.loggerAccepted === true);

/* ---------- rate limiting actually limits ---------- */
let allowedCount = 0;
for (let i = 0; i < 50; i++) if (api.allowTabMessageRate(1, 'test-bucket', 10, 60000)) allowedCount++;
check('rate limiter caps a flood', allowedCount === 10, 'allowed ' + allowedCount + '/50');
check('rate limiter is per tab', api.allowTabMessageRate(2, 'test-bucket', 10, 60000) === true);

if (failed) { console.error('\n' + failed + ' failed'); process.exit(1); }
console.log('\nmessage hardening checks passed (' + kinds.length + ' kinds audited)');

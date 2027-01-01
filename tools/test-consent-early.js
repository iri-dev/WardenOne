/* Auto Reject Consent answers without a settings round trip on the sites consent-ready.js vouches for, presses the
   button instead of the dialog around it, and never vouches for a site that is switched off. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const consent = read('consent-reject.js');
const background = read('background.js');
let failed = 0;
let passed = 0;
function check(name, ok) {
  if (ok) { passed++; return; }
  failed++;
  console.log('  FAIL ' + name);
}
function between(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error('missing: ' + from + ' .. ' + to);
  return source.slice(start, end);
}

/* The worker's side: which sites the script may start on by itself. */
const worker = vm.createContext({ Date });
vm.runInContext(`
  const normalizeAllowlistHost = (h) => { h = String(h || '').toLowerCase(); return /^[a-z0-9.-]+\\.[a-z0-9-]+$/.test(h) ? h : ''; };
  const activeAllowlist = (cfg) => cfg.allowlist || [];
  const CONSENT_REJECT_EXCLUDE_MATCHES = ['https://*.paypal.com/*'];
` + between(background, 'function consentRejectActive(cfg)', 'async function reconcileConsentReadyInjection')
  .replace(/function injectConsentRejectIntoOpenTabs[\s\S]*$/, ''), worker);
const define = (cfg) => { worker.cfg = cfg; return vm.runInContext('consentReadyDefinition(cfg)', worker); };
const on = { enabled: true, autoRejectConsent: true };
const open = define(on);
check('vouches everywhere when nothing is off', open && open.allFrames === true && open.excludeMatches.join() === 'https://*.paypal.com/*');
check('nothing is vouched for with the feature off', define({ enabled: true, autoRejectConsent: false }) === null);
check('nothing is vouched for with WardenOne off', define({ enabled: false, autoRejectConsent: true }) === null);
for (const [name, extra] of [
  ['the feature is off for a site', { siteOverrides: { 'example.com': { autoRejectConsent: false } } }],
  ['WardenOne is off for a site', { siteOverrides: { '*.example.com': { enabled: false } } }],
  ['a site is allowed', { allowlist: ['example.com'] }],
]) {
  const made = define({ ...on, ...extra });
  check('left out: ' + name, made && made.excludeMatches.includes('*://*.example.com/*'));
  check('frames wait for their settings when ' + name, made && made.allFrames === false && made.matchOriginAsFallback === false);
}
check('an address that cannot be left out stops the vouching', define({ ...on, siteOverrides: { localhost: { autoRejectConsent: false } } }) === null);
check('an unrelated site switch changes nothing', define({ ...on, siteOverrides: { 'example.com': { adShield: false } } }).allFrames === true);
check('a failed update takes the old registration away',
  /catch \(error\) \{[\s\S]{0,260}unregisterContentScripts\(\{ ids \}\)/.test(between(background, 'async function reconcileConsentReadyInjection', 'function injectConsentRejectIntoOpenTabs')));

/* The marker works whichever script runs first. */
for (const first of [true, false]) {
  let armed = 0;
  const window = first ? {} : { __wardenOneConsentArm: () => { armed++; } };
  vm.runInNewContext(read('consent-ready.js'), { window });
  check('marker ' + (first ? 'before' : 'after') + ' the script', window.__wardenOneConsentReady === 1 && armed === (first ? 0 : 1));
}

/* The page's side. */
const page = vm.createContext({});
vm.runInContext(between(consent, '  function wrapsButtons(el)', '  function safeRejectCandidate(el)'), page);
const el = (localName, buttons) => { page.el = { localName, querySelector: () => (buttons ? {} : null) }; return vm.runInContext('wrapsButtons(el)', page); };
check('a focusable dialog with buttons inside is not a button', el('div', true) === true);
check('a div made into a button still counts', el('div', false) === false);
check('a real button always counts', el('button', true) === false);
for (const fn of ['safeRejectCandidate', 'saveChoicesCandidate', 'settingsCandidate']) {
  check(fn + ' skips wrappers', between(consent, '  function ' + fn + '(', '\n  }\n').includes('wrapsButtons(el)'));
}

const pace = vm.createContext({ Date });
vm.runInContext(`
  let active = true, settled = false, scanQueued = false, needsTimedScan = true, lastScanAt = 0, scanDeferred = null, painted = true, frames = 0;
  const SCAN_MIN_GAP_MS = 250, woAbort = { signal: { aborted: false } }, document = { readyState: 'loading' };
  const pagePainted = () => painted, scan = () => {}, woTimeout = () => {}, requestAnimationFrame = () => { frames++; };
` + between(consent, '  function queueScan(throttled)', '  // Wake the full scanner'), pace);
const run = (code) => vm.runInContext(code, pace);
check('before the settings: waits while the page is parsing', run('queueScan(); frames') === 0);
check('before the settings: waits for the first paint', run("document.readyState = 'interactive'; painted = false; queueScan(); frames") === 0);
check('then scans without any settings', run('painted = true; queueScan(); frames') === 1);
check('with the settings a parsing page is scanned as before', run("scanQueued = false; settled = true; document.readyState = 'loading'; queueScan(); frames") === 2);

const host = vm.createContext({ Date, location: { hostname: 'www.shop.example' } });
vm.runInContext("const COMPAT_ALLOWLIST = []; let config = {};" + between(consent, '  function cleanHost(value)', '  /* The switch set for one site'), host);
const allowed = (cfg) => { host.cfg = cfg; return vm.runInContext('config = cfg; hostAllowed()', host); };
check('a running pause counts as allowed', allowed({ allowlistUntil: { 'shop.example': Date.now() + 60000 } }) === true);
check('a finished pause does not', allowed({ allowlistUntil: { 'shop.example': Date.now() - 1 } }) === false);
check('no pause list is fine', allowed({}) === false);

const start = between(consent, '  function start() {', '\n  const refreshConfigState');
check('only a vouched site starts or hides anything before the settings', /__wardenOneConsentArm = \(\) => \{\s*if \(settled \|\| woAbort\.signal\.aborted\) return;/.test(start)
  && start.split('curtainWhileWaiting(').length === 2 && start.indexOf('curtainWhileWaiting(') < start.indexOf('loadConfig('));
check('settings that say no bring the banner back', /if \(!active\) \{ liftCurtains\(\); return; \}/.test(start));
check('hiding ends by itself', /target\.animate\([^\n]*\{ duration: left \}\)/.test(consent) && !/fill: 'forwards'/.test(consent));
const wait = vm.createContext({ Date });
vm.runInContext("let disabledWaiting = false, choiceRetry = null, lastRefusalAt = 0, seen = false; const REFUSAL_SETTLE_MS = 2000, handledSurfaces = new Map([[{}, {}]]), consentSurfaceVisible = () => seen;"
  + between(consent, '  function settingsMustWait()', '  function tryKnownCmp(roots)'), wait);
const waits = (code) => vm.runInContext(code + '; settingsMustWait()', wait);
check('settings open as usual when nothing was refused', waits('') === false);
check('settings wait while a refusal is queued', waits('choiceRetry = 1') === true);
check('settings wait while a refusal settles', waits('choiceRetry = null; seen = true; lastRefusalAt = Date.now()') === true);
check('settings open if the banner ignored the refusal', waits('lastRefusalAt = Date.now() - 3000') === false);
check('settings stay shut once the banner is gone', waits('seen = false') === true);
check('settings wait while Reject is still disabled', waits('lastRefusalAt = 0; disabledWaiting = true') === true);
const slow = vm.createContext({});
vm.runInContext("let now = 1000, curtains = 0; const Date = { now: () => now }, drawCurtain = () => { curtains++; }, woTimeout = () => {}, queueScan = () => {};"
  + between(consent, '  const DISABLED_WAIT_MS', '  function performChoice('), slow);
const button = (code) => vm.runInContext(code, slow);
check('a ready button is pressed at once', button('waitForDisabled({ disabled: false }, {})') === false);
check('a disabled one is waited for', button('waitForDisabled({ disabled: true }, {}) && disabledWaiting') === true);
check('but not for ever', button('now = 5000; waitForDisabled({ disabled: true }, {}) || disabledWaiting') === false);
check('both ways into the settings ask first', consent.split('settingsMustWait()').length === 4);

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);

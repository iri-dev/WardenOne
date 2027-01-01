/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* A failed listener registration must leave later listeners active and expose the missing capability. (LIFE-04)
   Run: node tools/test-listener-registration.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const WORKERS = ['background.js', 'background-downloads.js', 'background-memory.js', 'background-extension-watch.js', 'background-extension-reputation.js', 'background-startup.js'];
const BG = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'background.js'), 'utf8');

let pass = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { pass++; return; }
  failures.push(name + (detail ? ' — ' + detail : ''));
}

/* ---- the card's regression assertion: one namespace per shared try ------------------------- */
{
  const mixed = [];
  let blocks = 0;
  for (const f of WORKERS) {
    const lines = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, f), 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!/^try \{\s*$/.test(lines[i])) continue;
      let j = i + 1;
      while (j < lines.length && !/^\} catch/.test(lines[j])) j++;
      const block = lines.slice(i, j + 1).join('\n');
      const regs = [...block.matchAll(/chrome\.([a-zA-Z]+)(?:\?)?\.([a-zA-Z]+)(?:\?)?\.addListener\(/g)].map((m) => m[1] + '.' + m[2]);
      if (!regs.length) continue;
      blocks++;
      const ns = new Set(regs.map((r) => r.split('.')[0]));
      if (ns.size > 1) mixed.push(f + ':' + (i + 1) + ' registers ' + regs.join(', '));
    }
  }
  check('the census still sees the worker\'s top-level registration blocks', blocks >= 15, blocks + ' block(s)');
  check('no top-level try registers listeners for more than one Chrome API namespace', mixed.length === 0, mixed.join('; '));
}

/* ---- the block that carried the two navigation guards ------------------------------------- */
const start = BG.indexOf('const LISTENERS_NOT_REGISTERED = [];');
const end = BG.indexOf("registerListener('blocked-notice carry-over'", start);
check('the redirect block is registered one listener at a time', start >= 0 && end > start, 'registerListener block not found');

function boot(options) {
  const o = options || {};
  const registered = [];
  const listener = (name) => ({
    addListener: (fn, filter) => {
      if (o.throwOn === name) throw new Error(o.throwOn + ' refused the filter');
      registered.push({ name, fn, filter });
    },
  });
  const sandbox = {
    console: { warn() {}, log() {} }, Object, Array, String, Number, Date, Error,
    chrome: {
      webRequest: { onBeforeRedirect: listener('webRequest.onBeforeRedirect') },
      webNavigation: {
        onCompleted: listener('webNavigation.onCompleted'),
        onCreatedNavigationTarget: listener('webNavigation.onCreatedNavigationTarget'),
        onCommitted: listener('webNavigation.onCommitted'),
      },
      tabs: { onCreated: listener('tabs.onCreated'), onRemoved: listener('tabs.onRemoved') },
      windows: { onCreated: listener('windows.onCreated') },
    },
    noteRedirectHop() {}, evaluateRedirectChain() {}, domainOfTab() { return ''; }, forgetNavSignals() {}, forgetRebindTab() {}, notePermissionVisit() {}, resetPermissionsOnLeave() {},
    forgetWarningRecordsForTab() {}, maybeClearOnLeave() {}, maybeClearServiceWorkersOnLeave() {}, maybeBlockForcedTopRedirect() {},
    navigationIsFileDownload() { return false; }, frameDrivenRedirectContext() { return null; }, maybeFlagFrameDrivenRedirect() {},
    leftSiteOfTab: async () => '',   // the durable read the two tab listeners make since LIFE-01
    POPUP_OPENED_AT: {}, REDIRECT_CHAINS: {}, LAST_TOP_URL: {},
    LAST_GESTURE_AT: {}, FORCED_NAV_GESTURE_MS: 5000, searchClickRedirector() { return false; }, linkWrapperRedirector() { return false; }, OPENED_FROM: {}, noteOpenedFrom() {}, noteInvitePress() {},
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(BG.slice(start, end) + '\nthis.api = { LISTENERS_NOT_REGISTERED, registerListener };', ctx, { filename: 'listener-block.js' });
  return { registered, api: sandbox.api, sandbox };
}

if (start >= 0 && end > start) {
  {
    const b = boot();
    check('with nothing throwing, all seven listeners register', b.registered.length === 7 && b.api.LISTENERS_NOT_REGISTERED.length === 0,
      b.registered.map((r) => r.name).join(', '));
    const hop = b.registered.find((r) => r.name === 'webRequest.onBeforeRedirect');
    check('the redirect-hop listener still carries its main_frame filter', !!hop && hop.filter && hop.filter.types && hop.filter.types[0] === 'main_frame');
  }
  {
    /* The card's verification: the first registration throws. */
    const b = boot({ throwOn: 'webRequest.onBeforeRedirect' });
    check('when the first registration throws, the other six still register',
      b.registered.length === 6 && b.registered.map((r) => r.name).join(',') === 'webNavigation.onCompleted,webNavigation.onCreatedNavigationTarget,tabs.onCreated,windows.onCreated,tabs.onRemoved,webNavigation.onCommitted',
      b.registered.map((r) => r.name).join(', '));
    check('and the failure is recorded by the name a reader would recognize', b.api.LISTENERS_NOT_REGISTERED.join(',') === 'redirect-hop recording', b.api.LISTENERS_NOT_REGISTERED.join(','));
    /* And the guard the card was most worried about still works through its listener. */
    const commit = b.registered.find((r) => r.name === 'webNavigation.onCommitted');
    let guardCalled = false;
    b.sandbox.maybeBlockForcedTopRedirect = () => { guardCalled = true; };
    commit.fn({ frameId: 0, tabId: 7, url: 'https://next.example/' });
    check('the forced-redirect guard runs on the committed navigation', guardCalled && b.sandbox.LAST_TOP_URL[7] === 'https://next.example/');
  }
  {
    const b = boot({ throwOn: 'tabs.onRemoved' });
    check('a throw in the middle costs only that one listener', b.registered.length === 6 && b.api.LISTENERS_NOT_REGISTERED.join(',') === 'tab-close cleanup',
      b.registered.map((r) => r.name).join(', ') + ' / ' + b.api.LISTENERS_NOT_REGISTERED.join(','));
  }
  {
    const b = boot();
    check('the helper reports its outcome', b.api.registerListener('x', () => {}) === true && b.api.registerListener('y', () => { throw new Error('no'); }) === false
      && b.api.LISTENERS_NOT_REGISTERED.join(',') === 'y');
  }
}

/* ---- Protection Health says so --------------------------------------------------------------- */
check('Protection Health reports a listener that could not register as a top-level danger',
  /if \(LISTENERS_NOT_REGISTERED\.length\) \{\s*addIssue\('danger', 'Could not start in this browser session: ' \+ LISTENERS_NOT_REGISTERED\.slice\(0, 6\)\.join\(', '\)/.test(BG)
    && /restarting the browser usually clears this\.', true(?:, \{ fix: '[a-z:]+' \})?\);/.test(BG));

console.log('');
if (failures.length) {
  for (const f of failures) console.log('  FAIL ' + f);
  console.log('\n' + failures.length + ' check(s) failed, ' + pass + ' passed');
  process.exit(1);
}
console.log('  ok  ' + pass + ' checks: one listener failing to register costs that listener, and the popup is told');

/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Keep side caches and lifecycle markers aligned with current state after updates and teardown. (M1, M5)
   Run: node tools/test-stale-state.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const BG = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const BRIDGE = fs.readFileSync(layoutPath(ROOT, 'bridge.js'), 'utf8');
const SRC = fs.readFileSync(layoutPath(ROOT, 'src', 'content.js'), 'utf8');
const MIN = fs.readFileSync(layoutPath(ROOT, 'content.min.js'), 'utf8');

let failures = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  [ok] ' + name); return; }
  failures++;
  console.error('  [FAIL] ' + name + (detail ? '  -> ' + detail : ''));
}

function sourceBetween(src, a, b) {
  const start = src.indexOf(a);
  assert(start >= 0, 'missing marker: ' + a);
  const end = src.indexOf(b, start + a.length);
  assert(end > start, 'missing marker after ' + a + ': ' + b);
  return src.slice(start, end);
}

// M1: restore session badge counts without losing in-flight updates or reviving closed tabs.
// Do not recover counts from toolbar text, which may show the unrelated global unread count.
function loadBadge(options) {
  const opts = options || {};
  const written = [], text = [], colors = [];
  const session = Object.assign({}, opts.session || {});
  const reads = [];
  const sets = [];
  let failuresLeft = 0;
  let failureMode = 'callback';
  const sandbox = {
    Number, Object, String, Math, JSON, console,
    // Held rather than run: the 3s belt-and-braces finish must not pre-empt the
    // storage read the test is deliberately holding open.
    setTimeout: (fn) => { sandbox.__timers.push(fn); return sandbox.__timers.length; },
    counts: Object.create(null),
    chrome: {
      runtime: { lastError: null },
      action: {
        setBadgeText: (o) => { text.push(o); },
        setTitle: (o) => { written.push(o); },
        setBadgeBackgroundColor(o) { colors.push(o.color); },
      },
      storage: {
        session: {
          // Deferred, like the real async call, so operations land in the gap.
          get: (key, cb) => { reads.push(() => cb({ [key]: session[key] })); },
          set: (items, cb) => {
            sets.push(JSON.stringify(items));
            if (failuresLeft > 0) {
              failuresLeft--;
              if (failureMode === 'throw') throw Error('storage unavailable');
              sandbox.chrome.runtime.lastError = { message: 'storage unavailable' };
              if (cb) cb();
              sandbox.chrome.runtime.lastError = null;
              return;
            }
            Object.assign(session, items);
            if (cb) cb();
          },
        },
      },
      tabs: {
        query: (_q, cb) => cb((opts.openTabs || []).map((id) => ({ id }))),
      },
    },
  };
  sandbox.__timers = [];
  vm.createContext(sandbox);
  vm.runInContext(
    sourceBetween(BG, 'function setBadge(tabId) {', 'const TOKEN_EXFIL_HISTORY_COOLDOWN_MS'),
    sandbox, { filename: 'background.js:badge' });
  return {
    sandbox,
    written, text, colors,
    session,
    begin: () => vm.runInContext('beginBadgeCountRecovery()', sandbox),
    bump: (tabId) => vm.runInContext('bumpBadge(' + tabId + ')', sandbox),
    remove: (tabId) => vm.runInContext('removeBadge(' + tabId + ')', sandbox),
    reset: (tabId) => vm.runInContext('resetBadge(' + tabId + ')', sandbox),
    failWrites: (number, mode = 'callback') => { failuresLeft = number; failureMode = mode; },
    // Let the held storage read answer, which is what finishes recovery.
    settle: () => { const q = reads.splice(0); q.forEach((f) => f()); },
    count: (tabId) => vm.runInContext('counts[' + tabId + ']', sandbox),
    ready: () => vm.runInContext('badgeCountsReady', sandbox),
    sets,
    /* Run the held timers, as the event loop would once the burst is over. */
    flushTimers: () => { const q = sandbox.__timers.splice(0); q.forEach((f) => { try { f(); } catch (_) {} }); },
  };
}

{
  /* PERF-08: a burst of blocks is one storage write, not one per block, and an unchanged
     snapshot is not written again. */
  const b = loadBadge({ openTabs: [7, 8] });
  b.begin();
  b.settle();
  b.flushTimers();
  const before = b.sets.length;
  for (let i = 0; i < 60; i++) b.bump(i % 2 ? 7 : 8);
  check('a burst of blocks writes nothing until the burst is over', b.sets.length === before, (b.sets.length - before) + ' writes during the burst');
  b.flushTimers();
  check('and then exactly one write carries the whole burst', b.sets.length === before + 1
    && /"7":30/.test(b.sets[b.sets.length - 1]) && /"8":30/.test(b.sets[b.sets.length - 1]), b.sets.slice(before).join(' | '));
  vm.runInContext('persistBadgeCounts()', b.sandbox);
  b.flushTimers();
  check('an unchanged snapshot is not written again', b.sets.length === before + 1, b.sets.length - before + ' writes');
  check('the counts themselves were never delayed', b.count(7) === 30 && b.count(8) === 30);
}

{
  // A block that lands before recovery has answered must not be dropped.
  const b = loadBadge({ openTabs: [7] });
  b.begin();
  b.bump(7);
  check('a block during recovery is not counted yet', b.count(7) === undefined,
    'counts[7]=' + b.count(7));
  check('and nothing is painted from a half-known state', b.written.length === 0,
    b.written.length + ' writes');
  b.settle();
  check('once recovery answers, the queued block is applied', b.count(7) === 1,
    'counts[7]=' + b.count(7));
  check('and the icon tooltip points to it', b.written.some((w) => w.tabId === 7 && /see what it did here/.test(w.title)),
    JSON.stringify(b.written));
}

{
  // What storage.session held comes back, and later blocks add to it.
  const b = loadBadge({ session: { __wardenone_badge_counts: { 7: 5 } }, openTabs: [7] });
  b.begin();
  b.settle();
  check('a stored count is recovered', b.count(7) === 5, 'counts[7]=' + b.count(7));
  b.bump(7);
  check('and counting continues from it', b.count(7) === 6, 'counts[7]=' + b.count(7));
}

{
  // Tab IDs are reused. A count for a tab that closed while the worker slept
  // must not be handed to whatever tab inherits that ID.
  const b = loadBadge({
    session: { __wardenone_badge_counts: { 7: 5, 99: 3 } },
    openTabs: [7],
  });
  b.begin();
  b.settle();
  check('a count for a tab that is still open survives', b.count(7) === 5);
  check('a count for a tab that is gone is dropped', b.count(99) === undefined,
    'counts[99]=' + b.count(99));
}

{
  // Blocks never reach the icon's text: a number there covered the logo and read as a problem.
  const b = loadBadge({ openTabs: [7] });
  b.begin();
  b.settle();
  b.bump(7);
  b.remove(7);
  vm.runInContext('setBadge(7)', b.sandbox);
  const last = b.written.filter((w) => w.tabId === 7).pop();
  check('an emptied count leaves the plain name', last && last.title === 'WardenOne', JSON.stringify(last));
  check('a page count never writes text on the icon', b.text.length === 0, JSON.stringify(b.text));
  vm.runInContext("setWardenNotificationBadgeState(3, true)", b.sandbox);
  check('unread notifications are not painted as an alarm', b.text.pop().text === '3' && b.colors.pop() !== '#dc2626');
  vm.runInContext("setWardenExtensionAttentionBadgeState('!')", b.sandbox);
  check('a real warning is still red', b.text.pop().text === '!' && b.colors.pop() === '#dc2626');
}

for (const duringRecovery of [false, true]) {
  const b = loadBadge({ session: { __wardenone_badge_counts: { 7: 9 } }, openTabs: [7] });
  b.begin();
  if (!duringRecovery) b.settle();
  b.reset(7);
  if (duringRecovery) b.settle();
  b.flushTimers();
  const cold = loadBadge({ session: b.session, openTabs: [7] });
  cold.begin(); cold.settle(); cold.bump(7);
  check('navigation reset survives a restart ' + (duringRecovery ? 'during hydration' : 'after hydration'), cold.count(7) === 1);
}
for (const mode of ['callback', 'throw']) {
  const b = loadBadge({ openTabs: [7] });
  b.begin(); b.settle(); b.flushTimers();
  b.failWrites(1, mode);
  b.bump(7); b.flushTimers();
  check(mode + ' storage failure is not marked as committed', !b.session.__wardenone_badge_counts[7]);
  b.flushTimers();
  check(mode + ' storage failure retries the same snapshot', b.session.__wardenone_badge_counts[7] === 1);
  b.failWrites(20, mode);
  const before = b.sets.length;
  b.bump(7);
  for (let i = 0; i < 8; i++) b.flushTimers();
  check(mode + ' storage retries are bounded', b.sets.length - before === 4);
}
const navigationBadge = sourceBetween(BG, '// Reset the count when a tab starts loading', '// pushState/replaceState');
check('navigation uses the ordered reset path', /resetBadge\(details.tabId\)/.test(navigationBadge)
  && !/counts\[details.tabId\]\s*=/.test(navigationBadge));

// ===========================================================================
// M5: the veto flags are computed, not latched.
// ===========================================================================
function loadVeto(fields) {
  const sandbox = {
    Array, Object, String, Set, Math, console,
    document: {
      querySelectorAll: () => fields || [],
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(
    sourceBetween(BRIDGE, '  const FORM_SCAN_CAP = 4000;', '  const liveStreams = new Set();')
    + '\nthis.__ask = pageHasUnsavedInput;',
    sandbox, { filename: 'bridge.js:form-dirty' });
  return () => sandbox.__ask();
}

function input(type, props) {
  return Object.assign({
    tagName: 'INPUT', type, value: '', defaultValue: '',
    checked: false, defaultChecked: false, isContentEditable: false,
  }, props || {});
}

{
  // The protective direction first, and hardest: genuine unsaved input must still be protected.
  const protective = [
    ['typed text', [input('text', { value: 'hello' })]],
    ['typed into a textarea', [{ tagName: 'TEXTAREA', value: 'draft', defaultValue: '' }]],
    ['edited a pre-filled field', [input('text', { value: 'changed', defaultValue: 'original' })]],
    ['cleared a pre-filled input', [input('text', { value: '', defaultValue: 'Important draft' })]],
    ['cleared a pre-filled textarea', [{ tagName: 'TEXTAREA', value: '', defaultValue: 'Important draft' }]],
    ['typed a password', [input('password', { value: 'secret' })]],
    ['checked a checkbox', [input('checkbox', { checked: true, defaultChecked: false })]],
    ['unchecked a pre-checked checkbox', [input('checkbox', { checked: false, defaultChecked: true })]],
    ['chose a file', [input('file', { files: [{ name: 'a.pdf' }] })]],
    ['changed a dropdown', [{
      tagName: 'SELECT',
      options: [{ selected: false, defaultSelected: true }, { selected: true, defaultSelected: false }],
    }]],
    ['wrote in a contenteditable', [{ tagName: 'DIV', isContentEditable: true, textContent: 'a draft' }]],
    ['one dirty field among many clean ones', [
      input('text'), input('text'), input('text', { value: 'typed' }), input('text'),
    ]],
  ];
  for (const [label, fields] of protective) {
    check('protected: ' + label, loadVeto(fields)() === true);
  }

  // A field that throws when inspected is unknown, so it must protect.
  check('protected: a field that throws when read', loadVeto([{
    tagName: 'INPUT',
    get type() { throw new Error('hostile getter'); },
  }])() === true);

  // More fields than the scan cap is also unknown.
  const many = [];
  for (let i = 0; i < 4001; i++) many.push(input('text'));
  check('protected: more fields than the scan cap', loadVeto(many)() === true);
}

{
  // The permissive direction: the cases the latch got wrong.
  const eligible = [
    ['no fields at all', []],
    ['an empty search box', [input('search')]],
    ['typed then cleared', [input('text', { value: '' })]],
    ['a pre-filled field left untouched', [input('text', { value: 'preset', defaultValue: 'preset' })]],
    ['a non-editable element with text', [{ tagName: 'DIV', isContentEditable: false, textContent: 'Read-only', value: 'Read-only' }]],
    ['an untouched checkbox', [input('checkbox')]],
    ['an untouched dropdown', [{
      tagName: 'SELECT',
      options: [{ selected: true, defaultSelected: true }, { selected: false, defaultSelected: false }],
    }]],
    ['an empty contenteditable', [{ tagName: 'DIV', isContentEditable: true, textContent: '   ' }]],
    ['a submit button', [input('submit', { value: 'Send' })]],
    ['a hidden field carrying a token', [input('hidden', { value: 'csrf-abc' })]],
    ['a file input with nothing chosen', [input('file', { files: [] })]],
  ];
  for (const [label, fields] of eligible) {
    check('eligible: ' + label, loadVeto(fields)() === false);
  }
}

{
  // Media: live capture protects, stopped capture does not -- without relying on 'ended'.
  const sandbox = { Array, Object, Set, console };
  vm.createContext(sandbox);
  vm.runInContext(
    sourceBetween(BRIDGE, '  const liveStreams = new Set();', '  // Honest scope: page scripts')
    + '\nthis.__live = pageHasLiveCapture; this.__streams = liveStreams;',
    sandbox, { filename: 'bridge.js:media' });

  const stream = (states) => ({ getTracks: () => states.map((s) => ({ readyState: s })) });
  check('media: no capture reads as idle', sandbox.__live() === false);

  sandbox.__streams.add(stream(['live']));
  check('media: a live track protects the tab', sandbox.__live() === true);

  sandbox.__streams.clear();
  // stop() leaves tracks 'ended' without ever dispatching the event.
  sandbox.__streams.add(stream(['ended', 'ended']));
  check('media: stopped tracks read as idle even though "ended" never fired',
    sandbox.__live() === false);
  check('media: dead streams are pruned from the set', sandbox.__streams.size === 0,
    'size=' + sandbox.__streams.size);

  sandbox.__streams.clear();
  sandbox.__streams.add(stream(['ended', 'live']));
  check('media: one live track among ended ones still protects', sandbox.__live() === true);

  sandbox.__streams.clear();
  sandbox.__streams.add({ getTracks() { throw new Error('gone'); } });
  check('media: a stream that throws is treated as idle and dropped',
    sandbox.__live() === false && sandbox.__streams.size === 0);
}

check('the reply computes both answers rather than reading flags',
  /formDirty: pageHasUnsavedInput\(\)/.test(BRIDGE)
  && /mediaActive: pageHasLiveCapture\(\) \|\| relayMediaActive/.test(BRIDGE));
check('no latched formDirty variable survives', !/let formDirty = false;/.test(BRIDGE));
check('no latched mediaActive variable survives', !/let mediaActive = false;/.test(BRIDGE));

// The engine half: it must stop depending on 'ended' to report inactive.
check('the engine reports media-inactive from a self-clearing poll',
  /woMediaPoll=__woInterval\(/.test(SRC) && /woMediaIdle\(\)&&clearInterval\(woMediaPoll\)/.test(SRC));
check('...and it survived the build',
  MIN.includes('woMediaIdle') && MIN.includes('clearInterval(woMediaPoll)'));
check('the engine still honors "ended" as the fast path',
  /addEventListener\("ended",\s*\(\)=>\{\s*woMediaIdle\(\)/.test(SRC));

if (failures) {
  console.error('[fail] stale-state tests: ' + failures + ' failure(s)');
  process.exit(1);
}
console.log('[ok] stale-state tests passed');

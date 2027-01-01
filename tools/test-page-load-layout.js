/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Layout work WardenOne must not force while a page loads: the confirm-bait frame size gate (innerWidth in a child frame
   lays out the parent page) and the badge's first placement (scrollbar probe and corner hit tests).
   Run: node tools/test-page-load-layout.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;
const check = (name, ok, detail) => {
  if (!ok) { console.error('  FAIL ' + name + (detail ? ' :: ' + detail : '')); process.exitCode = 1; return; }
  passed++;
  console.log('  ok  ' + name);
};

/* ---- confirm-bait frame size gate (anti-redirect.js) ---- */
const guard = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'anti-redirect.js'), 'utf8');
const gStart = guard.indexOf('const BAIT_FRAME_MIN_W');
const gEnd = guard.indexOf('/* CREDENTIAL_FRAME_GUARD_START', gStart);
assert(gStart > 0 && gEnd > gStart, 'the frame size gate is present in anti-redirect.js');
const gate = guard.slice(gStart, gEnd);

function runGate({ top = false, width = 300, height = 200, media = true } = {}) {
  const state = { installs: 0, widthReads: 0, queries: [], listeners: {}, mql: null };
  const win = {
    get innerWidth() { state.widthReads++; return width; },
    get innerHeight() { state.widthReads++; return height; },
  };
  if (media) {
    win.matchMedia = (q) => {
      state.queries.push(q);
      const m = /min-width: (\d+)px\) and \(min-height: (\d+)px/.exec(q);
      state.mql = { get matches() { return !!m && width >= +m[1] && height >= +m[2]; } };
      return state.mql;
    };
  }
  const ctx = {
    window: win,
    TOP_FRAME: top,
    woHold: (x) => x,
    woOn: (target, type, fn) => { (state.listeners[type] = state.listeners[type] || []).push({ target, fn }); },
    /* What the real installConfirmBaitSweep touches; one observer per install. */
    MEDIA_APP_HOST: false,
    DISCORD_APP_HOST: false,
    document: { documentElement: {} },
    woObserver: () => { state.installs++; return { observe() {} }; },
    woTimeout: () => 0,
  };
  vm.runInNewContext(gate, ctx);
  state.resize = (w, h) => { width = w; height = h; for (const l of state.listeners.change || []) l.fn(); for (const l of state.listeners.resize || []) l.fn(); };
  return state;
}

{
  const s = runGate({ top: true, width: 300, height: 200 });
  check('the top frame always arms the sweep', s.installs === 1);
  check('and never asks a media query', s.queries.length === 0);
}
{
  const s = runGate({ width: 728, height: 400 });
  check('a dialog sized child frame arms the sweep at once', s.installs === 1);
  check('without reading innerWidth, which would lay out the parent page', s.widthReads === 0, s.widthReads + ' reads');
  check('the query uses the same minimum size', s.queries[0] === '(min-width: 400px) and (min-height: 300px)', s.queries[0]);
}
{
  const s = runGate({ width: 300, height: 250 });
  check('a small ad frame does not arm the sweep', s.installs === 0);
  check('and reads no size from the window', s.widthReads === 0);
  s.resize(320, 280);
  check('growing but still small leaves it unarmed', s.installs === 0);
  s.resize(800, 600);
  check('growing past the minimum arms it', s.installs === 1);
  s.resize(900, 700);
  check('only once', s.installs === 1);
}
{
  const s = runGate({ width: 800, height: 600, media: false });
  check('without matchMedia a large frame still arms the sweep', s.installs === 1);
  const t = runGate({ width: 200, height: 100, media: false });
  t.resize(800, 600);
  check('and a small one arms on resize as before', t.installs === 1);
}

/* ---- badge first placement (src/content.js) ---- */
const source = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'src', 'content.js'), 'utf8');
const bStart = source.indexOf('settleBadgePlacement=host=>{');
const bEnd = source.indexOf('mount=()=>{', bStart);
assert(bStart > 0 && bEnd > bStart, 'settleBadgePlacement is present before mount');
const settleSrc = 'const ' + source.slice(bStart, bEnd).replace(/,\s*$/, '') + ';';

function runSettle(readyState) {
  const state = { idle: [], frames: [], timers: [], load: [], aligned: 0, yields: [] };
  const ctx = {
    document: { readyState },
    badgeHost: 'host-a',
    __woIdle: (fn, timeout) => state.idle.push({ fn, timeout }),
    __woOnFrame: (fn) => state.frames.push(fn),
    alignBadge: () => { state.aligned++; },
    updateBadgeYield: (force) => { state.yields.push(force); },
    woOn: (target, type, fn) => { if (type === 'load') state.load.push(fn); },
    setTimeout: (fn, ms) => { state.timers.push({ fn, ms }); return state.timers.length; },
    window: {},
  };
  vm.runInNewContext(settleSrc + ' globalThis.settle = settleBadgePlacement;', ctx);
  state.ctx = ctx;
  state.drain = () => { while (state.idle.length || state.frames.length) { if (state.idle.length) state.idle.shift().fn(); if (state.frames.length) state.frames.shift()(); } };
  state.settle = () => ctx.settle('host-a');
  return state;
}

{
  const s = runSettle('loading');
  s.settle();
  check('mid load, the first placement measures nothing yet', s.aligned === 0 && s.yields.length === 0 && s.idle.length === 0);
  check('it waits for load, capped at 2.5 s', s.load.length === 1 && s.timers.length === 1 && s.timers[0].ms === 2500);
  s.load[0]();
  check('after load it asks for an idle task', s.idle.length === 1 && s.idle[0].timeout === 1000);
  s.drain();
  check('then measures once, in a frame, with a forced yield check', s.aligned === 1 && s.yields.length === 1 && s.yields[0] === true);
  s.timers[0].fn();
  s.drain();
  check('the 2.5 s cap firing later does not measure again', s.aligned === 1 && s.yields.length === 1);
}
{
  const s = runSettle('interactive');
  s.settle();
  s.timers[0].fn();
  s.drain();
  check('a page that never finishes loading is placed at the cap', s.aligned === 1 && s.yields.length === 1);
  s.load[0]();
  s.drain();
  check('and its late load event does not place it twice', s.aligned === 1);
}
{
  const s = runSettle('complete');
  s.settle();
  check('a loaded page goes straight to an idle task', s.idle.length === 1 && s.load.length === 0 && s.timers.length === 0);
  s.ctx.badgeHost = 'host-b';
  s.drain();
  check('a badge replaced in the meantime is not measured for the old one', s.aligned === 0 && s.yields.length === 0);
}

const mountStart = source.indexOf('mount=()=>{', bStart);
const mountEnd = source.indexOf('syncBadgeVisibility=()=>{', mountStart);
const mountSrc = source.slice(mountStart, mountEnd);
check('a new badge takes no input until it has been placed',
  /bEl\.classList\.add\("inert"\),\s*settleBadgePlacement\(host\),/.test(mountSrc));
check('building the badge no longer measures at once',
  !/woOn\(pEl,"keydown"[\s\S]{0,260}\}\),\s*alignBadge\(\),/.test(mountSrc));
check('the first timed recheck no longer runs immediately at mount',
  !/9000\),\s*recheckBadge\(\);/.test(mountSrc) && /9000\),[\s\S]{0,120}watchTwitchChat\(\);/.test(mountSrc));
check('a reattached badge is still placed at once (it was already placed)',
  /document\.documentElement\.appendChild\(badgeHost\),\s*alignBadge\(\),\s*updateBadgeYield\(!0\);/.test(mountSrc));

console.log(passed + ' page load layout checks' + (process.exitCode ? ' (with failures)' : ' passed'));

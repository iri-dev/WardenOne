/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* The toast countdown bar steps a few times a second and never runs an animation. The old bar animated its
   !important transform with a transition, which Chrome cannot composite: the page renderer drew a full main
   frame 60 times a second for the toast's whole dwell (Guardian: 466 frames in 7 s instead of 64, 5.5 s of CPU
   per load against 1.2 s). A composited animation still kept the frame pipeline busy (3.6 s). This runs the
   built paintProgress against a recording element and fake clock.
   Run: node tools/test-toast-progress-frames.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const CONTENT = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'content-deferred.min.js'), 'utf8');

let pass = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { pass++; return; }
  failures.push(name + (detail ? ' — ' + detail : ''));
}

const start = CONTENT.indexOf('progress=oDiv(card,');
assert(start > 0, 'the toast progress bar is not in the built engine');
const end = CONTENT.indexOf(',dismiss=event=>', start);
assert(end > start, 'paintProgress no longer sits before dismiss in the built engine');
const segment = CONTENT.slice(start, end);
const barStyle = /^progress=oDiv\(card,"([^"]*)"\)/.exec(segment);
assert(barStyle, 'the bar style is no longer one literal');

const declarations = barStyle[1].split(';').map((d) => d.trim()).filter(Boolean);
check('bar style declares no !important transform', !declarations.some((d) => /^transform\s*:/i.test(d) && /!important/i.test(d)),
  barStyle[1]);
check('bar style declares no transition or animation', !declarations.some((d) => /^(transition|animation)/i.test(d)));
check('bar still shrinks toward its left edge', declarations.some((d) => /^transform-origin\s*:\s*left/i.test(d)));
check('the countdown code starts no animation or transition', !/\.animate\(|"transition",\s*"[^"]*(ms|s) /.test(segment));

function harness(persistent) {
  const writes = [];
  const style = {
    _t: '',
    get transform() { return this._t; },
    set transform(v) { this._t = v; writes.push(v); },
    setProperty(name, value, priority) { writes.push([name, value, priority]); if (name === 'transform') this._t = value; },
    removeProperty() {},
  };
  const bar = { style };
  const clock = { now: 1000, intervals: new Map(), next: 1 };
  const sandbox = {
    bar, persistent, activeDwellMs: 9000, out: null,
    card: { setAttribute() {} },
    Date: { now: () => clock.now },
    Math,
    __woInterval: (fn, ms) => { const id = clock.next++; clock.intervals.set(id, { fn, ms }); return id; },
    clearInterval: (id) => { clock.intervals.delete(id); },
  };
  vm.createContext(sandbox);
  vm.runInContext('const oDiv=()=>bar;let ' + segment + ';out=paintProgress;', sandbox);
  const advance = (ms) => {
    for (let t = 0; t < ms; t += 50) {
      clock.now += 50;
      for (const [, iv] of [...clock.intervals]) { iv.elapsed = (iv.elapsed || 0) + 50; if (iv.elapsed >= iv.ms) { iv.elapsed = 0; iv.fn(); } }
    }
  };
  return { paint: sandbox.out, style, writes, clock, advance };
}

const scaleOf = (v) => Number(/scaleX\(([\d.]+)\)/.exec(v)?.[1]);

{
  const h = harness(false);
  h.paint(1, 9000);
  check('countdown starts full', h.style.transform === 'scaleX(1)', h.style.transform);
  const iv = [...h.clock.intervals.values()][0];
  check('countdown runs one stepping timer', h.clock.intervals.size === 1);
  check('steps are at least 200 ms apart, so at most 5 frames a second', iv && iv.ms >= 200, iv && String(iv.ms));
  h.advance(4500);
  const mid = scaleOf(h.style.transform);
  check('halfway through the dwell the bar is about half', mid > 0.4 && mid < 0.6, h.style.transform);
  const writesBefore = h.writes.length;
  h.advance(5000);
  check('the bar reaches empty at the end of the dwell', scaleOf(h.style.transform) === 0, h.style.transform);
  check('the timer stops once the bar is empty', h.clock.intervals.size === 0);
  check('steps keep the frame rate low', h.writes.length - writesBefore <= Math.ceil(5000 / 200) + 1, String(h.writes.length - writesBefore));
  check('nothing on the bar is set !important while counting',
    !h.writes.some((w) => Array.isArray(w) && w[2] === 'important'), JSON.stringify(h.writes.filter(Array.isArray)));
}

{
  /* Hover holds the bar where it is; leaving resumes from there. */
  const h = harness(false);
  h.paint(1, 9000);
  h.advance(3000);
  h.paint(0.6, 0);
  check('hold stops the stepping timer', h.clock.intervals.size === 0);
  check('hold leaves the bar at the remaining share', h.style.transform === 'scaleX(0.6)');
  h.advance(2000);
  check('a held bar does not move', h.style.transform === 'scaleX(0.6)');
  h.paint(0.6, 5400);
  h.advance(2700);
  const s = scaleOf(h.style.transform);
  check('resume counts down from the held share', s > 0.25 && s < 0.35, h.style.transform);
  check('resume runs one timer, not two', h.clock.intervals.size === 1);
}

{
  const h = harness(true);
  h.paint(1, 9000);
  check('persistent toasts draw no countdown', h.clock.intervals.size === 0 && h.style.transform === '');
}

/* dismiss ends the timer so a removed card stops stepping. */
const dismissAt = CONTENT.indexOf(',dismiss=event=>{', start);
check('dismiss stops the countdown', CONTENT.slice(dismissAt, dismissAt + 140).includes('stopProgress()'));

/* The same trap anywhere else in the toast: a long linear transition on an !important property. */
const toastAt = CONTENT.indexOf('renderToast=(type,detail,info,detailWhy,severity,action,matched)=>{');
assert(toastAt > 0, 'renderToast is not in the built engine');
const toast = CONTENT.slice(toastAt, CONTENT.indexOf('woOn(document,"wo-event"', toastAt));
check('no linear countdown transition is set in the toast', !/"transition",\s*"[^"]*linear/.test(toast));

if (failures.length) {
  console.error('toast progress frames: ' + failures.length + ' failed');
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log('toast progress frames: ' + pass + ' checks pass');

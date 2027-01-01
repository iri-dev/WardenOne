/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE. */
/* The hidden overlay notice leaves quickly, but never while someone is about to press it.
   Run: node tools/test-overlay-notice.js */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), 'src', 'content.js'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('showUndoChip=('), end = source.indexOf(',\n      mediaRectState={', start);
assert(start >= 0 && end > start, 'the notice is where this test looks for it');

function world() {
  let now = 0, next = 1; const timers = new Map();
  const node = (tag) => {
    const events = {}, style = {};
    return { tag, children: [], attributes: {}, hovered: false, textContent: '', style: { setProperty: (k, v) => { style[k] = v; }, get opacity() { return style.opacity; } },
      setAttribute(k, v) { this.attributes[k] = v; }, addEventListener(type, run) { events[type] = run; }, fire(type) { events[type]?.({ isTrusted: true }); },
      appendChild(child) { child.parent = this; this.children.push(child); return child; },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; },
      matches() { return this.hovered; }, contains(other) { return other === this || this.children.includes(other); } };
  };
  const root = node('html');
  const document = { body: node('body'), documentElement: root, activeElement: null, createElement: node, createElementNS: (_, tag) => node(tag),
    getElementById: (id) => root.children.find((c) => c.id === id) || null };
  const ctx = { document, __woBadgeThemeDark: false, undoStack: [], S: (el, css) => { el.setAttribute('style', css); return el; }, clearNode: (el) => { el.children = []; },
    requestAnimationFrame: (run) => run(), clearTimeout: (id) => timers.delete(id), setTimeout: (run, ms) => { timers.set(next, { at: now + ms, run }); return next++; } };
  vm.createContext(ctx); vm.runInContext('const ' + source.slice(start, end) + ';this.show=showUndoChip;', ctx);
  return { ctx, document, show: () => { ctx.undoStack.push(() => { ctx.undone = (ctx.undone || 0) + 1; }); ctx.show('', null); },
    chip: () => document.getElementById('rg-undo-chip'),
    pass: (ms) => { const until = now + ms; for (;;) { const due = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; timers.delete(due[0]); now = due[1].at; due[1].run(); } now = until; } };
}
const texts = (w) => w.chip().children.slice(1).map((c) => c.textContent);

let w = world(); w.show();
assert.deepEqual(texts(w), ['Overlay hidden', '×']);
assert.equal(w.chip().children[2].attributes['aria-label'], 'Close');
w.pass(3000); assert.equal(w.chip().style.opacity, '1', 'still readable and clickable after 3 seconds');
w.pass(1000); assert.equal(w.chip(), null, 'gone within 4 seconds');

w = world(); w.show(); w.pass(3000); w.chip().hovered = true; w.chip().fire('mouseenter');
w.pass(20000); assert.equal(w.chip().style.opacity, '1', 'it waits under the mouse');
w.show(); w.pass(20000); assert.deepEqual(texts(w), ['2 overlays hidden', '×'], 'an update does not restart the clock under the mouse');
w.chip().hovered = false; w.chip().fire('mouseleave'); w.pass(1000); assert(w.chip()); w.pass(1000); assert.equal(w.chip(), null);

w = world(); w.show(); w.pass(3600); assert.equal(w.chip().style.opacity, '0');
w.chip().hovered = true; w.chip().fire('mouseenter'); w.pass(5000); assert.equal(w.chip().style.opacity, '1', 'a mouse that arrives during the fade brings it back');

w = world(); w.show(); w.document.activeElement = w.chip().children[2]; w.chip().fire('focusin'); w.pass(20000); assert(w.chip(), 'it waits for the keyboard');
w.document.activeElement = null; w.chip().fire('focusout'); w.pass(2000); assert.equal(w.chip(), null);

w = world(); w.show(); w.chip().children[2].fire('click'); assert.equal(w.ctx.undone, undefined); assert.equal(w.chip(), null);
console.log('[ok] the hidden overlay notice leaves quickly and waits for the mouse and keyboard');

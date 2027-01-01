/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* An unseen box over a link lets presses through, and the press goes to the link. Anything visible is left alone. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const BRIDGE = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'bridge.js'), 'utf8');
const GUARD = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'anti-redirect.js'), 'utf8');
function grab(source, name) {
  const start = source.indexOf('  function ' + name + '(');
  assert(start > 0, name + ' is still there');
  return source.slice(start, source.indexOf('\n  }\n', start) + 5);
}

/* ---- the private side: is this box really invisible? ---- */
const CLEAR = { position: 'static', display: 'block', visibility: 'visible', opacity: '1', backgroundImage: 'none', backgroundColor: 'rgba(0, 0, 0, 0)',
  boxShadow: 'none', backdropFilter: 'none', borderTopStyle: 'none', borderRightStyle: 'none', borderBottomStyle: 'none', borderLeftStyle: 'none',
  borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px' };
class El {
  constructor(tagName, css, text) {
    this.nodeType = 1; this.tagName = tagName; this.css = Object.assign({}, CLEAR, css); this.kids = []; this.parentElement = null; this.root = null;
    this.childNodes = text ? [{ nodeType: 3, nodeValue: text }] : [];
    const set = this.set = {}; this.style = { setProperty(name, value, priority) { set[name] = value + ' ' + priority; } };
  }
  get childElementCount() { return this.kids.length; }
  add(el) { this.kids.push(el); this.childNodes.push(el); el.parentElement = this; return el; }
  querySelectorAll() { return this.kids.flatMap((k) => [k, ...k.querySelectorAll()]); }
  getRootNode() { return this.root || (this.parentElement ? this.parentElement.getRootNode() : this.top); }
}
function judge(build, x = 10, y = 10) {
  const body = new El('BODY'), documentElement = new El('HTML');
  const document = { body, documentElement };
  body.top = document;
  const shadows = new Map();
  const attach = (host, ...parts) => {
    const root = { elementFromPoint: () => parts[parts.length - 1], querySelectorAll: () => parts.flatMap((p) => [p, ...p.querySelectorAll()]) };
    for (const p of parts) p.root = root;
    shadows.set(host, root);
  };
  const hit = build({ body, attach });
  document.elementFromPoint = () => hit;
  const box = { document, getComputedStyle: (el) => el.css, chrome: { dom: { openOrClosedShadowRoot: (el) => shadows.get(el) || null } }, Number, parseFloat };
  vm.runInNewContext(grab(BRIDGE, 'openCoverAt') + 'globalThis.run = openCoverAt;', box);
  const opened = box.run(x, y);
  const all = [...body.querySelectorAll(), ...[...shadows.values()].flatMap((r) => r.querySelectorAll())];
  assert.strictEqual(all.some((el) => el.set['pointer-events'] === 'none important'), opened, 'only an opened box is touched');
  return opened;
}
const FIXED = { position: 'fixed' };
const closed = (css, text, extra) => ({ body, attach }) => {
  const host = body.add(new El('DIV')), layer = new El('DIV', Object.assign({}, FIXED, css), text);
  if (extra) layer.add(extra);
  attach(host, layer);
  return host;
};
const plain = (css, text) => ({ body }) => body.add(new El('DIV', Object.assign({}, FIXED, css), text));

for (const [name, build] of [
  ['a box in a closed compartment', closed()], ['a box in the page itself', plain()],
  ['a painted box nobody can see', closed({ opacity: '0.01', backgroundColor: 'rgb(255, 0, 0)' })],
  ['a box with an empty child', closed({}, '', new El('SPAN'))],
  ['a box holding a hidden note', closed({}, '', new El('P', { display: 'none' }, 'hidden'))],
]) assert.strictEqual(judge(build), true, name + ' lets presses through');

for (const [name, build] of [
  ['a white dialog', closed({ backgroundColor: 'rgb(255, 255, 255)' }, 'Join our newsletter')], ['a tinted backdrop', closed({ backgroundColor: 'rgba(0, 0, 0, 0.4)' })],
  ['a clear box with words', closed({}, 'Close this first')], ['a clear box with a button', closed({}, '', new El('BUTTON'))],
  ['a clear box with a frame', closed({}, '', new El('IFRAME'))], ['a picture', plain({ backgroundImage: 'url("a.png")' })],
  ['a blurred backdrop', plain({ backdropFilter: 'blur(4px)' })], ['an outlined box', plain({ borderTopStyle: 'solid', borderTopWidth: '2px' })],
  ['an ordinary empty part of the page', plain({ position: 'static' })], ['the page itself', ({ body }) => body],
]) assert.strictEqual(judge(build), false, name + ' is left alone');
assert.strictEqual(judge(plain(), NaN, 5), false, 'a broken position does nothing');
assert(/if \(kind === 'covered-press'\) \{\s*if \(bridgeRateOk\('covered-press', 60, 60000\)\) openCoverAt\(/.test(BRIDGE)
  && BRIDGE.indexOf("if (kind === 'covered-press') {") > BRIDGE.indexOf("engineMac('nav-signal'"), 'only a signed request is judged, and never passed on');

/* ---- the page side: does the press reach the link? ---- */
function press(o) {
  const clicked = [], signals = [], waits = [];
  const link = { href: o.href || 'https://files.example/get', click() { clicked.push(this.href); }, closest: () => link };
  const boxes = [1, 2, 3].map(() => ({ closest: () => null }));
  let covers = o.covers === undefined ? 1 : o.covers;
  const box = {
    document: { elementFromPoint: () => (covers > 0 ? boxes[covers - 1] : o.nothing ? { closest: () => null } : link) }, Date, URL,
    pageHostile: () => o.hostile !== false, strictPopupEnabled: () => o.on !== false, downloadButtonOf: () => null,
    downloadControlUrl: (el) => (el ? el.href : ''), hostOf: (u) => new URL(u).hostname,
    woTimeout: (fn, ms) => waits.push([fn, ms]),
    signal: (kind, at) => { signals.push([kind, at.x, at.y]); if (o.opens !== false) covers--; },
  };
  vm.runInNewContext('var token = this.key, woKey = this.key; let coveredPress = null, lastPopupLetThrough = this.through, pressedControl, pressedControlUrl, pressedControlHost, intendedHost, pressedControlAt, intentWasExplicit, lastGestureTainted = true;'
    + /const linkUnder = .*;/.exec(GUARD)[0] + grab(GUARD, 'serveCoveredPress')
    + 'globalThis.run = (p) => { coveredPress = p; serveCoveredPress(p); return { pressedControlUrl, intentWasExplicit, lastGestureTainted }; };',
  Object.assign(box, { key: o.late ? '' : 'k', through: o.through ? { at: Date.now() + 60000 } : null }));
  const state = box.run({ at: Date.now() - (o.ago || 0), pt: { x: 5, y: 6 }, clicks: o.clicks || [] });
  return { clicked, signals, state, waits, box };
}
{
  const r = press({});
  assert.deepStrictEqual(r.clicked, ['https://files.example/get'], 'the link under the box gets the press, once');
  assert.deepStrictEqual(r.signals, [['covered-press', 5, 6]]);
  assert(r.state.intentWasExplicit && !r.state.lastGestureTainted && r.state.pressedControlUrl === 'https://files.example/get', 'as the link that was pressed');
}
assert.strictEqual(press({ covers: 3 }).clicked.length, 1, 'through three boxes');
assert.strictEqual(press({ covers: 0 }).clicked.length, 1, 'or when the ad already took its box away');
assert.strictEqual(press({ clicks: [{ defaultPrevented: true }] }).clicked.length, 1, 'or when its copy of the press was refused');
{
  const r = press({ late: true });
  assert.deepStrictEqual([r.clicked.length, r.signals.length, r.waits.length], [0, 0, 1], 'settings not here yet: wait, do not give up');
  r.box.token = r.box.woKey = 'k';
  r.waits[0][0]();
  assert.strictEqual(r.clicked.length, 1, 'and the press lands once they are');
}
for (const [name, o] of [
  ['no popup was stopped here', { hostile: false }], ['the switch is off', { on: false }], ['the box is visible', { opens: false }],
  ['nothing is under it', { nothing: true }], ['a tab already opened', { through: true }], ['the link was already pressed', { clicks: [{ defaultPrevented: false }] }],
  ['the press is old', { ago: 2500 }], ['the link runs code', { href: 'javascript:go()' }], ['the link opens an app', { href: 'search-ms:query' }],
]) assert.strictEqual(press(o).clicked.length, 0, 'no second press when ' + name);

console.log('covered links: 5 unseen boxes opened, 11 others left alone, 14 presses judged');

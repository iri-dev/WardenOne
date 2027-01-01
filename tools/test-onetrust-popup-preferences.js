/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* On sites whose only way back to OneTrust's settings is its floating button (dell.com), the stand-in never draws one,
   so the popup opens the panel instead. The stand-in, the isolated world handler and the popup row run here as they
   ship. Page script must not be able to load the real SDK through any of it. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, file), 'utf8');
const SURROGATE = read('surrogates/onetrust.js');
const REJECT = read('consent-reject.js');
const POPUP_JS = read('popup.js');
const POPUP_HTML = read('popup.html');
const STUB = 'https://cdn.cookielaw.org/scripttemplates/otSDKStub.js';
let failed = 0, passed = 0;
function check(what, ok, detail) { if (ok) passed++; else { failed++; console.error('FAIL - ' + what + (detail ? ' :: ' + detail : '')); } }

function target(extra) {
  const listeners = {};
  return Object.assign({
    addEventListener(type, fn, opts) { (listeners[type] ||= []).push({ fn, once: !!(opts && opts.once) }); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter(l => l.fn !== fn); },
    dispatchEvent(e) {
      if (!e.target) e.target = this;
      for (const l of (listeners[e.type] || []).slice()) {
        if (l.once) this.removeEventListener(e.type, l.fn);
        l.fn.call(this, e);
      }
      if (e.bubbles && this !== this.__document && this.__document) this.__document.dispatchEvent(e);
      return true;
    },
    listenerCount: (type) => (listeners[type] || []).length,
  }, extra);
}

/* A page that loaded OneTrust's stub through rule 900013. `allowed` stands for the worker's allow rule: without it,
   the browser answers a new stub request with the stand-in again. */
function page({ activation = false } = {}) {
  const timers = [];
  const clock = { now: 0, ids: 0 };
  const appended = [];
  const realSdk = { toggles: 0, loads: 0 };
  const state = { allowed: false };
  const document = target({
    readyState: 'complete',
    cookie: 'OptanonAlertBoxClosed=2026-12-01T00:00:00.000Z; OptanonConsent=groups=C0001%3A1%2CC0002%3A0',
    currentScript: null,
    getElementById: () => null,
    head: null,
  });
  document.__document = document;
  const makeScript = (attrs) => {
    const attributes = Object.entries(attrs).map(([name, value]) => ({ name, value }));
    const el = target({
      __document: document, localName: 'script', nonce: 'n1', attributes, isConnected: true,
      setAttribute(name, value) { const hit = attributes.find(a => a.name === name); if (hit) hit.value = value; else attributes.push({ name, value }); },
      hasAttribute(name) { return attributes.some(a => a.name === name); },
      remove() { el.isConnected = false; },
    });
    Object.defineProperty(el, 'src', { get: () => (attributes.find(a => a.name === 'src') || {}).value || '' });
    return el;
  };
  const source = makeScript({ src: STUB, 'data-domain-script': 'abc' });
  const win = {
    document, location: { hostname: 'www.dell.com', protocol: 'https:' },
    navigator: { globalPrivacyControl: true, userActivation: { isActive: activation } },
    setTimeout: (fn, ms) => { const t = { fn, at: clock.now + (ms || 0), id: ++clock.ids }; timers.push(t); return t.id; },
    clearTimeout: (id) => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: function (type, init) { this.type = type; this.bubbles = !!(init && init.bubbles); this.isTrusted = false; },
    CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; },
    dispatchEvent() { return true; },
  };
  win.window = win;
  vm.createContext(win);
  const run = (script) => {
    document.currentScript = script;
    vm.runInContext(SURROGATE, win, { filename: 'surrogates/onetrust.js' });
    document.currentScript = null;
  };
  document.createElement = (tag) => {
    const el = makeScript({});
    el.tag = tag;
    return el;
  };
  document.documentElement = {
    append(el) {
      appended.push(el);
      el.isConnected = true;
      if (state.allowed && /otSDKStub\.js/.test(el.src)) {
        realSdk.loads++;
        win.OneTrust = { IsAlertBoxClosed: () => true, ToggleInfoDisplay: () => { realSdk.toggles++; } };
      } else {
        run(el);
      }
      if (el.isConnected) win.setTimeout(() => el.dispatchEvent(new win.Event('load')), 50);
    },
  };
  const seen = [];
  const recordStandIn = (e) => seen.push(e.target);
  document.addEventListener('wardenone-onetrust-stand-in', recordStandIn);
  run(source);
  const api = win.OneTrust;
  /* Runs due timers in time order for `ms` of page time. */
  const settle = (ms = 20000) => {
    const until = clock.now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      if (!timers.length || timers[0].at > until) break;
      const t = timers.shift();
      clock.now = t.at;
      t.fn();
    }
    clock.now = until;
  };
  settle();
  return { win, document, source, api, appended, realSdk, state, seen, settle };
}

/* 1. The stand-in says it is here, on its own script element, so the isolated world can find it. */
{
  const p = page();
  check('the stand-in announces itself on its script', p.seen.length === 1 && p.seen[0] === p.source);
  check('the stand-in is OneTrust in the page', p.api && p.api.__wardenOne === true);
}

/* 2. A page script calling ToggleInfoDisplay without a click does nothing at all. */
{
  const p = page({ activation: false });
  p.state.allowed = true;
  const asked = [];
  p.document.addEventListener('wardenone-onetrust-preferences', (e) => asked.push(e.target));
  p.api.ToggleInfoDisplay();
  check('ToggleInfoDisplay without a click waits for nothing', p.source.listenerCount('wardenone-onetrust-preferences-ready') === 0);
  p.settle();
  check('ToggleInfoDisplay without a click loads nothing', p.appended.length === 0 && p.realSdk.loads === 0);
  check('ToggleInfoDisplay without a click asks the isolated world nothing', asked.length === 0);
  check('the stand-in stays in place', p.win.OneTrust === p.api);
  const clicked = page({ activation: true });
  const heard = [];
  clicked.document.addEventListener('wardenone-onetrust-preferences', (e) => heard.push(e.target));
  clicked.api.ToggleInfoDisplay();
  clicked.settle(10);
  check('with a real click the isolated world is asked, so the check above has teeth', heard.length === 1 && heard[0] === clicked.source);
}

/* 3. A page forging the grant gets only the stand-in back, because the redirect still holds. */
{
  const p = page();
  p.source.dispatchEvent(new p.win.Event('wardenone-onetrust-preferences-granted'));
  p.settle();
  check('a forged grant never reaches the real SDK', p.realSdk.loads === 0);
  check('a forged grant tries one request at most', p.appended.length === 1 && p.appended[0].src === STUB);
  check('the reloaded stand-in steps aside instead of starting over', p.win.OneTrust === p.api && p.win.Optanon === p.api);
  check('the loader backs out and removes its tag', p.appended[0].isConnected === false);
  p.source.dispatchEvent(new p.win.Event('wardenone-onetrust-preferences-granted'));
  p.settle();
  check('it can be asked again after backing out', p.appended.length === 2 && p.realSdk.loads === 0);
}

/* 4. With the worker's allow rule in place, the grant loads the real SDK and opens its panel. */
{
  const p = page();
  p.state.allowed = true;
  p.source.dispatchEvent(new p.win.Event('wardenone-onetrust-preferences-granted'));
  p.settle(400);
  check('the grant loads the real stub once', p.realSdk.loads === 1 && p.appended.length === 1);
  check('the real stub keeps the site\'s own attributes and nonce',
    p.appended[0].attributes.some(a => a.name === 'data-domain-script' && a.value === 'abc') && p.appended[0].nonce === 'n1');
  check('the real panel is asked to open', p.realSdk.toggles >= 1, String(p.realSdk.toggles));
}

/* 5. The isolated world: only this extension's popup can ask, and it asks the worker first. */
const start = REJECT.indexOf('  const ONETRUST_STUB_SRC =');
const end = REJECT.indexOf("    woOn(document, 'click', event => {\n      if (!event.isTrusted) return;", start);
check('consent-reject.js holds the popup handler before the settings click listener', start > 0 && end > start);
function isolated({ active = true, sdkDrawn = false, workerOk = true } = {}) {
  const docListeners = {};
  const messageListeners = [];
  const workerMessages = [];
  const document = {
    getElementById: (id) => (sdkDrawn && id === 'onetrust-consent-sdk' ? {} : null),
  };
  const chrome = {
    runtime: {
      id: 'wardenone', lastError: undefined,
      sendMessage(msg, cb) { workerMessages.push(msg); cb(workerOk ? { ok: true } : { ok: false }); },
    },
  };
  const sandbox = {
    document, chrome, active, isTopFrame: true, Event: function (type) { this.type = type; },
    woOn: (t, type, fn) => { (docListeners[type] ||= []).push(fn); },
    woOnMessage: (fn) => messageListeners.push(fn),
  };
  vm.createContext(sandbox);
  vm.runInContext('(() => {' + REJECT.slice(start, end) + '}})()', sandbox, { filename: 'consent-reject.js#onetrust-popup' });
  const script = { localName: 'script', src: STUB, isConnected: true, events: [], dispatchEvent(e) { this.events.push(e.type); } };
  const fire = (type, targetEl) => (docListeners[type] || []).forEach(fn => fn({ target: targetEl }));
  const ask = (msg, sender) => {
    let reply, async = false;
    for (const fn of messageListeners) if (fn(msg, sender, r => { reply = r; }) === true) async = true;
    return { reply, async };
  };
  return { script, fire, ask, workerMessages };
}
const POPUP = { id: 'wardenone', url: 'chrome-extension://wardenone/popup.html' };
{
  const w = isolated();
  check('no stand-in seen yet means no action', w.ask({ kind: 'onetrust-stand-in-query' }, POPUP).reply?.standIn === false);
  w.fire('wardenone-onetrust-stand-in', { localName: 'div' });
  check('a presence event from something other than a script is ignored', w.ask({ kind: 'onetrust-stand-in-query' }, POPUP).reply?.standIn === false);
  w.fire('wardenone-onetrust-stand-in', w.script);
  check('the popup sees the stand-in', w.ask({ kind: 'onetrust-stand-in-query' }, POPUP).reply?.standIn === true);
  check('a content script cannot ask', w.ask({ kind: 'onetrust-open-preferences' }, { id: 'wardenone', tab: { id: 3 } }).reply === undefined);
  check('another extension cannot ask', w.ask({ kind: 'onetrust-open-preferences' }, { id: 'someone-else' }).reply === undefined);
  check('neither reached the worker or the page', w.workerMessages.length === 0 && w.script.events.length === 0);
  const opened = w.ask({ kind: 'onetrust-open-preferences' }, POPUP);
  check('the popup press asks the worker for the allow rule', w.workerMessages.length === 1 && w.workerMessages[0].kind === 'onetrust-preferences'
    && Object.keys(w.workerMessages[0]).length === 1);
  check('then grants the stand-in', opened.reply?.ok === true && w.script.events.join() === 'wardenone-onetrust-preferences-granted');
}
{
  const w = isolated({ workerOk: false });
  w.fire('wardenone-onetrust-stand-in', w.script);
  const opened = w.ask({ kind: 'onetrust-open-preferences' }, POPUP);
  check('a worker refusal grants nothing', opened.reply?.ok === false && w.script.events.length === 0);
}
{
  const w = isolated({ sdkDrawn: true });
  w.fire('wardenone-onetrust-stand-in', w.script);
  check('no action once the real SDK is drawn', w.ask({ kind: 'onetrust-stand-in-query' }, POPUP).reply?.standIn === false);
  check('and no press goes through then', w.ask({ kind: 'onetrust-open-preferences' }, POPUP).reply?.ok === false && w.workerMessages.length === 0);
}
{
  const w = isolated({ active: false });
  w.fire('wardenone-onetrust-stand-in', w.script);
  check('no action where automatic refusal is off or paused', w.ask({ kind: 'onetrust-stand-in-query' }, POPUP).reply?.standIn === false);
}

/* 6. The popup row: hidden until the tab says so, asks only the top frame, and reads in iri's voice. */
{
  const row = POPUP_HTML.match(/<div class="row" id="onetrust-settings-row" hidden>[\s\S]*?<\/button>\s*<\/div>/);
  check('popup.html has the hidden row', !!row);
  const words = row ? row[0].replace(/<[^>]+>/g, ' ') : '';
  check('the row has no em dash', !/—|&mdash;/.test(row ? row[0] : ''));
  check('the row has no hyphenated compound words', !/[A-Za-z]-[A-Za-z]/.test(words), words);
  check('the hidden row really hides', /#onetrust-settings-row\[hidden\]/.test(POPUP_HTML));
  const fn = POPUP_JS.slice(POPUP_JS.indexOf('function wireOneTrustSettings('), POPUP_JS.indexOf('function enableYoutubeFromPopup('));
  check('the popup asks only the top frame', (fn.match(/\{ frameId: 0 \}/g) || []).length === 2);
  check('the popup shows the row only on a yes', /reply\?\.standIn !== true\) return;\s*row\.hidden = false;/.test(fn));
  check('the popup wires it once it has painted', /paintSiteControls\(\);\s*wireOneTrustSettings\(\);/.test(POPUP_JS));
}

console.log(`OneTrust popup preferences: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/*
 * Node harness for anti-redirect.js — loads the hardener into a stub DOM (vm
 * sandbox) and drives synthetic gestures + navigation attempts through the
 * real hooks. Run: node tools/test-anti-redirect.js
 */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const woAuth = require('./lib/wo-auth');
/* This suite lifts a guard's source and runs it in a hand-built sandbox. The guards now use
 * AbortController to release their listeners on teardown, which a bare vm context does not have. */
const { installPlatformGlobals } = require('./lib/engine-ambient.js');

const SRC = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'anti-redirect.js'), 'utf8');
const DOMAIN_UTILS = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'domain-utils.js'), 'utf8');

const PREDS = {
  'a[href],area[href]': (el) => (el.tagName === 'A' || el.tagName === 'AREA') && (el.attrs.href != null || el.href),
  'button,input': (el) => el.tagName === 'BUTTON' || el.tagName === 'INPUT',
  'button,input[type="button"],input[type="submit"],[role="button"]': (el) => el.tagName === 'BUTTON'
    || (el.tagName === 'INPUT' && ['button', 'submit'].includes(el.attrs.type)) || el.attrs.role === 'button',
  'form[action]': (el) => el.tagName === 'FORM' && el.attrs.action != null,
  'a,button,input,[role="button"],[tabindex]': (el) => ['A', 'BUTTON', 'INPUT'].indexOf(el.tagName) >= 0 || el.attrs.role === 'button' || el.attrs.tabindex != null,
  'video,audio': (el) => el.tagName === 'VIDEO' || el.tagName === 'AUDIO',
  '[role="slider"],input[type="range"],.jw-slider-time,.vjs-progress-control,.plyr__progress,.dplayer-bar,.art-progress': (el) => el.attrs.role === 'slider' || (el.tagName === 'INPUT' && el.attrs.type === 'range') || /\b(?:jw-slider-time|vjs-progress-control|plyr__progress|dplayer-bar|art-progress)\b/.test(el.className),
  '.video-js,.jwplayer,.plyr,[data-player],#player': (el) => /\bvideo-js\b|\bjwplayer\b|\bplyr\b/.test(el.className) || el.id === 'player' || el.attrs['data-player'] != null,
  '.video-js,.jwplayer,.plyr,.dplayer,.art-video-player,.shaka-video-container,video': (el) => /\b(?:video-js|jwplayer|plyr|dplayer|art-video-player|shaka-video-container)\b/.test(el.className) || el.tagName === 'VIDEO',
  'button,[role="button"],[role="menuitem"],[role="menuitemradio"],[role="option"],[role="tab"],input[type="button"],input[type="submit"],[onclick],[data-link],[data-src],[data-server],[data-embed]': (el) =>
    el.tagName === 'BUTTON' || ['button', 'menuitem', 'menuitemradio', 'option', 'tab'].includes(el.attrs.role)
      || (el.tagName === 'INPUT' && ['button', 'submit'].includes(el.attrs.type))
      || ['onclick', 'data-link', 'data-src', 'data-server', 'data-embed'].some((a) => el.attrs[a] != null),
  'a[href],area[href],form,input:not([type="range"]),textarea,select': (el) => ((el.tagName === 'A' || el.tagName === 'AREA') && (el.attrs.href != null || el.href)) || el.tagName === 'FORM' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.attrs.type !== 'range'),
};

/* The controls the popup policy asks a press about, lifted from the source so this predicate
   answers for exactly that selector string. */
const GESTURE_CONTROL = vm.runInNewContext(/const GESTURE_CONTROL = ([\s\S]*?);\n/.exec(SRC)[1]);
const CONTROL_TAGS = ['button', 'input', 'select', 'textarea', 'label', 'summary', 'option', 'iframe', 'video', 'audio', 'canvas', 'embed', 'object'];
const CONTROL_ROLES = new Set([...GESTURE_CONTROL.matchAll(/\[role="([a-z]+)"\]/g)].map((m) => m[1]));
PREDS[GESTURE_CONTROL] = (el) => ((el.tagName === 'A' || el.tagName === 'AREA') && (el.attrs.href != null || el.href))
  || CONTROL_TAGS.includes(el.tagName.toLowerCase()) || el.attrs.onclick != null || el.attrs.contenteditable != null
  || (el.attrs.tabindex != null && String(el.attrs.tabindex) !== '-1') || CONTROL_ROLES.has(el.attrs.role);

function makeEl(props) {
  props = props || {};
  const el = {
    nodeType: 1,
    tagName: String(props.tag || 'DIV').toUpperCase(),
    attrs: props.attrs || {},
    parent: props.parent || null,
    parentElement: props.parent || null,
    previousElementSibling: props.previous || null,
    nextSibling: props.next || null,
    textContent: props.text || '',
    id: props.id || '',
    className: props.className || '',
    href: props.href,
    formAction: props.formAction,
    action: props.action,
    target: props.target || '',
    form: props.form || null,
    disabled: !!props.disabled,
    duration: props.duration,
    currentTime: props.currentTime || 0,
    style: Object.assign({
      /* A plain assignment (style['pointer-events'] = 'auto'), like the CSSOM one a page makes,
         replaces the declaration and its !important; setProperty records the priority. */
      setProperty(name, value, priority) {
        this[name] = value;
        Object.defineProperty(this, '__val_' + name, { value, writable: true, configurable: true });
        Object.defineProperty(this, '__prio_' + name, { value: priority || '', writable: true, configurable: true });
      },
      getPropertyValue(name) { return this[name] || ''; },
      getPropertyPriority(name) { return this[name] === this['__val_' + name] ? (this['__prio_' + name] || '') : ''; },
      removeProperty(name) { delete this[name]; },
    }, props.style || {}),
    children: props.children || [],
    childNodes: props.childNodes || [],
    rect: props.rect || { left: 0, top: 0, width: 10, height: 10, right: 10, bottom: 10 },
    containsVideo: !!props.containsVideo,
    getAttribute(n) { return this.attrs[n] != null ? this.attrs[n] : null; },
    hasAttribute(n) { return this.attrs[n] != null; },
    setAttribute(n, v) { this.attrs[n] = String(v); },
    removeAttribute(n) { delete this.attrs[n]; },
    get attributes() { return Object.keys(this.attrs).map((name) => ({ name, value: this.attrs[name] })); },
    getElementsByTagName(tag) {
      const out = [];
      (function walk(list) { for (const c of list) { if (tag === '*' || c.tagName === String(tag).toUpperCase()) out.push(c); walk(c.children || []); } })(this.children);
      return out;
    },
    getBoundingClientRect() { return this.rect; },
    querySelector(sel) {
      const parts = String(sel).split(',').map((p) => p.trim());
      if (parts.includes('a[href]')) {
        const link = this.getElementsByTagName('A').find((c) => c.href || c.attrs.href != null);
        if (link) return link;
      }
      return parts.includes('video') && this.containsVideo ? makeEl({ tag: 'video' }) : null;
    },
    click() { if (props.onClick) props.onClick(); },
    play() { if (props.onPlay) return props.onPlay(); },
    closest(sel) {
      const p = PREDS[sel];
      let e = this;
      while (e) {
        if (p && p(e)) return e;
        e = e.parent || null;
      }
      return null;
    },
  };
  return el;
}

function build(opts) {
  opts = opts || {};
  const state = { opened: [], popupNavigations: [], handles: [], assigned: [], replaced: [], hrefSets: [], submitted: [], emits: [], navSignals: [] };
  const listeners = {};
  const sandbox = {};
  let clockNow = Number.isFinite(opts.now) ? Number(opts.now) : Date.now();
  class HarnessDate extends Date {}
  HarnessDate.now = () => clockNow;
  sandbox.window = sandbox;
  sandbox.top = opts.framed ? {} : sandbox;
  sandbox.self = sandbox;
  if (typeof opts.browserActivation === 'boolean') {
    class UserActivation {
      get isActive() { return opts.browserActivation; }
    }
    sandbox.navigator = { userActivation: new UserActivation() };
  }
  sandbox.innerWidth = 1000;
  sandbox.innerHeight = 800;
  sandbox.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  const nativeOpen = function (u) {
    const initial = String(u == null ? 'about:blank' : u);
    state.opened.push(initial);
    /* The browser's own popup blocker, once the click's one popup has been spent. */
    if (opts.popupsRefused) return null;
    let popupHref = initial;
    const popupLocation = {
      assign(v) { this.href = v; },
      replace(v) { this.href = v; },
    };
    Object.defineProperty(popupLocation, 'href', {
      configurable: true,
      enumerable: true,
      get() { return popupHref; },
      set(v) {
        popupHref = String(v);
        state.popupNavigations.push(popupHref);
      },
    });
    const handle = {
      __nativeWindow: true,
      closed: false,
      location: popupLocation,
      close() { this.closed = true; },
    };
    state.handles.push(handle);
    return handle;
  };
  sandbox.open = nativeOpen;
  sandbox.URL = URL;
  sandbox.URLSearchParams = URLSearchParams;
  sandbox.Date = opts.fakeClock ? HarnessDate : Date;
  sandbox.Number = Number;
  sandbox.Object = Object;
  sandbox.String = String;
  sandbox.Math = Math;
  sandbox.CustomEvent = class CustomEvent { constructor(t, i) { this.type = t; this.detail = i && i.detail; } };
  sandbox.getComputedStyle = (el) => ({
    opacity: String(el && el.style && el.style.opacity != null ? el.style.opacity : '1'),
    position: String(el && el.style && el.style.position || 'static'),
    zIndex: String(el && el.style && el.style.zIndex || 'auto'),
    backgroundColor: String(el && el.style && el.style.backgroundColor || 'rgba(0, 0, 0, 0)'),
    backgroundImage: String(el && el.style && el.style.backgroundImage || 'none'),
    cursor: String(el && el.style && el.style.cursor || 'auto'),
    userSelect: String(el && el.style && el.style.userSelect || 'auto'),
  });
  /* The Navigation API, so the player-frame guard can be handed navigate events. */
  const navListeners = [];
  if (opts.navigationApi !== false) {
    sandbox.navigation = { addEventListener(type, fn) { if (type === 'navigate') navListeners.push(fn); } };
  }
  const timers = [];
  if (opts.timers) sandbox.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  /* Child frames as the top frame sees them: same-origin ones carry the published press time. */
  if (opts.childFrames) sandbox.frames = opts.childFrames;
  /* And the parent, as a child frame sees it. */
  if (opts.parentFrame) sandbox.parent = opts.parentFrame;
  /* A MutationObserver the test can fire by hand. */
  const observers = [];
  if (opts.mutationObserver) {
    sandbox.MutationObserver = class {
      constructor(fn) { this.fn = fn; this.targets = []; observers.push(this); }
      observe(target) { this.targets.push(target); }
      disconnect() { this.targets = []; }
    };
  }
  sandbox.Location = function Location() {};
  const nativeAssign = function (u) { state.assigned.push(String(u)); };
  const nativeReplace = function (u) { state.replaced.push(String(u)); };
  sandbox.Location.prototype.assign = nativeAssign;
  sandbox.Location.prototype.replace = nativeReplace;
  /* Element.click and dispatchEvent, which a detached link's popup goes through. */
  state.nativeClicks = [];
  state.nativeDispatches = [];
  sandbox.HTMLElement = function HTMLElement() {};
  sandbox.HTMLElement.prototype.click = function () { state.nativeClicks.push(this); };
  sandbox.EventTarget = function EventTarget() {};
  sandbox.EventTarget.prototype.dispatchEvent = function (ev) { state.nativeDispatches.push(ev); return true; };
  sandbox.HTMLFormElement = function HTMLFormElement() {};
  const nativeSubmit = function () { state.submitted.push(1); };
  sandbox.HTMLFormElement.prototype.submit = nativeSubmit;

  const videos = (opts.videoRects || []).map((r) => makeEl({ tag: 'video', rect: r }));
  const iframes = (opts.iframeRects || []).map((r) => makeEl({ tag: 'iframe', rect: r }));
  const playerSurfaces = (opts.playerRects || []).map((r) => makeEl({ tag: 'div', className: 'video-player', rect: r }));
  const loc = {};
  let hrefVal = opts.href || 'https://videosite.com/page';
  const nativeHrefGet = function () { return hrefVal; };
  const nativeHrefSet = function (v) { state.hrefSets.push(String(v)); };
  Object.defineProperty(loc, 'href', {
    configurable: true, enumerable: true,
    get: nativeHrefGet,
    set: nativeHrefSet,
  });
  loc.hostname = opts.hostname || 'videosite.com';
  loc.pathname = opts.pathname || '/page';
  loc.origin = new URL(hrefVal).origin;
  sandbox.location = loc;
  sandbox.document = {
    readyState: 'loading',
    links: Object.assign(Array.from({ length: opts.links || 0 }, () => ({ href: 'https://www.games.example/post' })), opts.linkTo ? { 3: { href: opts.linkTo } } : {}),
    body: opts.bodyChildren || opts.htmlChildren ? { nodeType: 1, tagName: 'BODY', children: opts.bodyChildren || [] } : undefined,
    documentElement: opts.bodyChildren || opts.htmlChildren ? { nodeType: 1, tagName: 'HTML', children: opts.htmlChildren || [] } : undefined,
    activeElement: null,
    elementsFromPoint: opts.elementStack ? () => opts.elementStack : undefined,
    dispatchEvent(ev) {
      if (ev && ev.type === 'wo-event') state.emits.push(ev.detail);
      if (ev && ev.type === 'wo-nav-signal') state.navSignals.push(ev.detail);
    },
    getElementsByTagName(tag) {
      tag = String(tag || '').toLowerCase();
      if (tag === 'video') return videos;
      if (tag === 'iframe') return iframes;
      return [];
    },
    querySelector(selector) {
      const selectors = String(selector || '').split(',').map((part) => part.trim());
      if (opts.playerSelector && selectors.indexOf(opts.playerSelector) >= 0) return makeEl({ tag: 'div' });
      if (selectors.indexOf('video') >= 0 && videos.length) return videos[0];
      if (selectors.some((part) => /^iframe/.test(part)) && iframes.length) return iframes[0];
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'iframe') return iframes;
      return String(sel || '').indexOf('player') >= 0 || String(sel || '').indexOf('video') >= 0 ? playerSurfaces : [];
    },
  };

  /* The key arrives on the document (SEC-01), so its listeners must be real. */
  const dispatchDoc = woAuth.documentEvents(sandbox.document);
  if (opts.globals) Object.assign(sandbox, opts.globals);
  installPlatformGlobals(sandbox);
  vm.createContext(sandbox);
  vm.runInContext(DOMAIN_UTILS, sandbox);
  vm.runInContext(SRC, sandbox);
  // Inside the vm, `window` resolves to the contextified global proxy, not the
  // raw sandbox object — the handshake's `event.source !== window` check needs
  // the inner identity.
  const innerWindow = vm.runInContext('window', sandbox);

  const api = {
    state,
    sandbox,
    videos,
    iframes,
    playerSurfaces,
    nativeApisUntouched() {
      const hrefDesc = Object.getOwnPropertyDescriptor(loc, 'href');
      return sandbox.open === nativeOpen
        && sandbox.Location.prototype.assign === nativeAssign
        && sandbox.Location.prototype.replace === nativeReplace
        && sandbox.HTMLFormElement.prototype.submit === nativeSubmit
        && hrefDesc && hrefDesc.get === nativeHrefGet && hrefDesc.set === nativeHrefSet;
    },
    fire(type, ev) {
      ev = ev || {};
      ev.type = type;
      if (ev.isTrusted === undefined) ev.isTrusted = true;
      ev.defaultPrevented = false;
      ev.immediatePropagationStopped = false;
      ev.preventDefault = () => { ev.defaultPrevented = true; };
      ev.stopImmediatePropagation = () => { ev.immediatePropagationStopped = true; };
      ev.stopPropagation = () => { ev.propagationStopped = true; };
      (listeners[type] || []).forEach((fn) => fn(ev));
      return ev;
    },
    userClick(el, x, y) {
      api.fire('pointerdown', { target: el, clientX: x, clientY: y });
      return api.fire('click', { target: el, clientX: x, clientY: y });
    },
    navListeners,
    /* A navigate event the way Chrome builds one; returns it so a test can read defaultPrevented. */
    navigate(url, extra) {
      const ev = Object.assign({
        cancelable: true, hashChange: false, downloadRequest: null, navigationType: 'push',
        userInitiated: false, sourceElement: null, destination: { url },
        defaultPrevented: false,
      }, extra || {});
      ev.preventDefault = () => { ev.defaultPrevented = true; };
      navListeners.forEach((fn) => fn(ev));
      return ev;
    },
    runTimers() { while (timers.length) timers.shift()(); },
    /* Fire every observer watching this node, the way a mutation inside it would. */
    mutate(node) { observers.filter((o) => o.targets.includes(node)).forEach((o) => o.fn([{ addedNodes: [] }])); },
    open(u, name, features) { return sandbox.open(u, name, features); },
    advanceTime(ms) { clockNow += Number(ms) || 0; },
    assign(u) { sandbox.Location.prototype.assign.call(loc, u); },
    /* The page clicking an element from script: el.click(), or dispatching a click on it. */
    scriptClick(el) { return sandbox.HTMLElement.prototype.click.call(el); },
    scriptDispatchClick(el) { return sandbox.EventTarget.prototype.dispatchEvent.call(el, { type: 'click' }); },
    setHref(u) { loc.href = u; },
    submit(form) { sandbox.HTMLFormElement.prototype.submit.call(form); },
    lastEmit() { return state.emits[state.emits.length - 1] || null; },
    engineEvent(type, seq, overrides, deliver = true, src = 'engine') {
      const authRegion = SRC.slice(SRC.indexOf('/* AUTH-BEGIN'), SRC.indexOf('/* AUTH-END'));
      const auth = vm.runInNewContext('(function(){' + authRegion + ';return __woAuth;})()');
      const d = { token: api.link.token, src, type, eseq: seq, detail: { action: 'resume' } };
      d.emac = auth.hmac(auth.key(api.link.key), auth.eventText(d.src, seq, type, d.detail));
      Object.assign(d, overrides);
      if (deliver) dispatchDoc('wo-event', d);
      return d;
    },
    deliverEngine(detail) { dispatchDoc('wo-event', detail); },
    handshake(config) {
      if (!api.link) {
        const body = sandbox.document.body, root = sandbox.document.documentElement;
        sandbox.document.body = null;
        sandbox.document.documentElement = null;
        api.link = woAuth.handshake(dispatchDoc, (data) => api.fire('message', { source: innerWindow, data }));
        sandbox.document.body = body;
        sandbox.document.documentElement = root;
      }
      if (config !== false) {
        api.link.sendConfig(Object.assign({
          enabled: true,
          blockGesturelessNav: true,
          blockForcedPopups: true,
          strictPopupShield: true,
          gestureWindowMs: 2400,
        }, config || opts.config || {}));
      }
    },
    sendBootstrap(overrides) {
      const data = api.link.sign('redirect-bootstrap', JSON.stringify(overrides), {
        source: 'wardenone', kind: 'redirect-bootstrap', token: api.link.token, overrides,
      });
      api.fire('message', { source: innerWindow, data });
    },
    forgeBootstrap(overrides) {
      api.fire('message', { source: innerWindow, data: {
        source: 'wardenone', kind: 'redirect-bootstrap', token: api.link.token,
        overrides, seq: 999, mac: 'f'.repeat(64),
      } });
    },
    /* A page's attempt: the same message without a valid signature. */
    forgeConfig(overrides) {
      api.fire('message', { source: innerWindow, data: { source: 'wardenone', kind: 'config', token: api.link ? api.link.token : 'tok', overrides, seq: 999, mac: 'f'.repeat(64) } });
    },
  };
  api.handshake(opts.deferConfig ? false : undefined);
  return api;
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  - ' + name); }
  else {
    fail++;
    let detail = '';
    if (extra) {
      try { detail = ' :: ' + JSON.stringify(extra); } catch (_) { detail = ' :: [non-serializable value]'; }
    }
    console.log('  FAIL - ' + name + detail);
  }
}

// T1: gestureless popup blocked
{
  const t = build();
  t.open('https://ads1-example.com/x');
  check('T1 gestureless popup blocked', t.state.opened.length === 0, t.state);
  const pop = t.open('https://ads2-example.com/y');
  check('T1b blocked popup returns inert closed facade', !!pop && pop.closed === true && pop.document && typeof pop.document.write === 'function', pop);
}

// T2: plain-element gesture allows ONE non-suspicious popup, second is blocked
{
  const t = build();
  const div = makeEl({});
  t.userClick(div, 50, 50);
  t.open('https://randomapp.com/dash');
  t.open('https://randomapp2.com/dash');
  check('T2a first gesture popup allowed', t.state.opened.length === 1, t.state.opened);
  check('T2b second popup same gesture blocked (popunder chain)', t.state.opened.length === 1, t.state.opened);
  const e = t.lastEmit();
  check('T2c popup block is silent', !!e && e.detail.silent === true, e);
}

// T3: gesture ON the video never allows a cross-site popup
{
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  t.userClick(t.videos[0], 300, 300);
  t.open('https://randomapp.com/dash');
  check('T3 popup from video click blocked', t.state.opened.length === 0, t.state.opened);
}

{
  const t = build({ framed: true,
    videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  t.userClick(t.videos[0], 300, 300);
  check('T3 child-frame player click reports the signed attribution needed by the top-navigation backstop',
    t.state.navSignals.some((entry) => entry.kind === 'player-gesture'), t.state.navSignals);
  check('T3 child frames cannot grant general top-navigation authorization',
    !t.state.navSignals.some((entry) => entry.kind === 'gesture'), t.state.navSignals);
}

// A cold worker must not leave the first player click unguarded. The bridge
// sends a signed, storage-backed popup bootstrap before the full snapshot.
{
  const t = build({ deferConfig: true,
    videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  t.sendBootstrap({ enabled: true, blockForcedPopups: true, strictPopupShield: true, allowlist: [] });
  t.userClick(t.videos[0], 300, 300);
  t.open('https://newsboydurance.cfd/ad');
  check('T3 cold-start popup bootstrap blocks an ad on the first click', t.state.opened.length === 0);
  t.handshake({ enabled: false });
  t.open('https://newsboydurance.cfd/ad');
  check('T3 full disabled config replaces the bootstrap', t.state.opened.length === 1);
}
{
  /* Before the settings, the shipped defaults refuse this .cfd advert from a button press. A page
     forging "off" changes nothing; the reader's own "off", signed by the bridge, does. */
  const t = build({ deferConfig: true });
  t.forgeBootstrap({ enabled: false, blockForcedPopups: false, strictPopupShield: false });
  t.userClick(Object.assign(makeEl({ tag: 'button', text: 'Open' }), { isConnected: true }), 50, 50);
  t.open('https://newsboydurance.cfd/ad');
  check('T3 forged bootstrap cannot switch the guard off', t.state.opened.length === 0);
  const real = build({ deferConfig: true });
  real.sendBootstrap({ enabled: true, blockForcedPopups: false, strictPopupShield: false, allowlist: [] });
  real.userClick(Object.assign(makeEl({ tag: 'button', text: 'Open' }), { isConnected: true }), 50, 50);
  real.open('https://newsboydurance.cfd/ad');
  check('T3 where a genuine one does', real.state.opened.length === 1);
}

// T3b: gesture on a div that OVERLAYS the video (coords inside video rect)
{
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  const overlay = makeEl({});
  t.userClick(overlay, 300, 300);
  t.open('https://randomapp.com/dash');
  check('T3b popup from overlay-on-video click blocked', t.state.opened.length === 0, t.state.opened);
}

// T3c: a transparent cross-site link and anonymous click square over the Play
// button lose pointer access; the real player control gets one activation.
{
  const player = makeEl({ className: 'video-js' });
  let plays = 0;
  const button = makeEl({ tag: 'button', parent: player, onClick: () => { plays++; } });
  const video = makeEl({ tag: 'video', onPlay: () => { plays++; return Promise.resolve(); } });
  const cover = makeEl({ style: { position: 'fixed', opacity: '0.01', zIndex: '2147483647' },
    rect: { left: 0, top: 0, width: 1000, height: 800 } });
  const link = makeEl({ tag: 'a', parent: cover, href: 'https://wearadmiration.com/ads', attrs: { href: 'https://wearadmiration.com/ads' } });
  const square = makeEl({ style: { position: 'fixed', zIndex: '2147483647' },
    rect: { left: 240, top: 240, width: 120, height: 120 }, text: '' });
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }],
    elementStack: [square, link, cover, button, video] });
  const press = t.fire('pointerdown', { target: square, clientX: 300, clientY: 300 });
  check('T3c layered ad press is canceled and the play control activates', press.defaultPrevented && plays === 1, { press: press.defaultPrevented, plays });
  check('T3c both ad layers lose pointer access', square.style['pointer-events'] === 'none' && cover.style['pointer-events'] === 'none');
  const click = t.fire('click', { target: makeEl({}), clientX: 300, clientY: 300 });
  check('T3c follow-up trusted click cannot launch the ad', click.defaultPrevented);
}
{
  const player = makeEl({ className: 'video-js' });
  const button = makeEl({ tag: 'button', parent: player });
  const cover = makeEl({ style: { position: 'fixed', opacity: '1', zIndex: '2147483647' },
    rect: { left: 0, top: 0, width: 1000, height: 800 } });
  const link = makeEl({ tag: 'a', parent: cover, href: 'https://example.com/guide', attrs: { href: 'https://example.com/guide' } });
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }],
    elementStack: [link, cover, button] });
  const press = t.fire('pointerdown', { target: link, clientX: 300, clientY: 300 });
  check('T3c visible linked player control is left alone', !press.defaultPrevented && cover.style['pointer-events'] !== 'none');
}

// T4: same-tab redirect from a plain-element gesture is blocked (interstitial)
{
  const t = build();
  const div = makeEl({});
  t.userClick(div, 50, 50);
  t.assign('https://randomsite.com/lander');
  check('T4a same-tab forced redirect blocked', t.state.assigned.length === 0, t.state.assigned);
  const e = t.lastEmit();
  check('T4b non-silent (interstitial offers Continue)', !!e && e.detail.silent === false && e.detail.why === 'forced redirect after a click', e);
}

// T5: same-tab redirect from a video click is blocked SILENTLY
{
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  t.userClick(t.videos[0], 300, 300);
  t.setHref('https://randomsite.com/lander');
  check('T5a href redirect from video click blocked', t.state.hrefSets.length === 0, t.state.hrefSets);
  const e = t.lastEmit();
  check('T5b block is silent (user keeps watching)', !!e && e.detail.silent === true, e);
}

// T6: real link click to dest.com allows same-tab nav to dest.com
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://dest.com/page', attrs: { href: 'https://dest.com/page' } });
  t.userClick(a, 50, 50);
  t.assign('https://dest.com/other');
  check('T6 explicit link click allows matching-site nav', t.state.assigned.length === 1, t.state);
}

// T7: real link click to dest.com does NOT allow nav to evil.com
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://dest.com/page', attrs: { href: 'https://dest.com/page' } });
  t.userClick(a, 50, 50);
  t.assign('https://evil-lander.com/x');
  check('T7a mismatched nav blocked', t.state.assigned.length === 0, t.state.assigned);
  const e = t.lastEmit();
  check('T7b why = click did not target this site', !!e && e.detail.why === 'click did not target this site' && e.detail.silent === false, e);
}

// T8: labeled login button allows same-tab nav to an SSO host
{
  const t = build();
  const btn = makeEl({ tag: 'button', text: 'Sign in' });
  t.userClick(btn, 50, 50);
  t.assign('https://sso.identityprovider.com/auth');
  check('T8 login-labeled button allows SSO redirect', t.state.assigned.length === 1, t.state);
}

// T9: page-generated (untrusted) click on a cross-site link is canceled
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://adnetwork-lander.com/z', attrs: { href: 'https://adnetwork-lander.com/z' } });
  const ev = t.fire('click', { target: a, isTrusted: false });
  check('T9 synthetic cross-site anchor click canceled', ev.defaultPrevented === true, ev);
}

// T10: bait-and-switch href swap between press and click
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://goodshop.com/x', attrs: { href: 'https://goodshop.com/x' } });
  t.fire('pointerdown', { target: a, clientX: 50, clientY: 50 });
  a.href = 'https://sneakylander.com/z';
  a.attrs.href = 'https://sneakylander.com/z';
  const ev = t.fire('click', { target: a, clientX: 50, clientY: 50 });
  check('T10a swapped link click canceled', ev.defaultPrevented === true, ev);
  t.open('https://sneakylander.com/z');
  check('T10b follow-up popup to swap target blocked', t.state.opened.length === 0, t.state.opened);
}

// T10c: search-engine tracking rewrite (same-origin redirector <-> real destination
// swapped around mousedown, e.g. google.com/url?q=) is NOT a bait-and-switch hijack,
// so the FIRST click must NOT be canceled. Regression for the "2 clicks to open a
// search result" bug.
{
  const t = build(); // page host = videosite.com
  const a = makeEl({ tag: 'a', href: 'https://videosite.com/redir?u=gamedrive.org', attrs: { href: 'https://videosite.com/redir?u=gamedrive.org' } });
  t.fire('pointerdown', { target: a, clientX: 50, clientY: 50 });
  // page un-wraps its own same-origin tracking link to the real external destination
  a.href = 'https://gamedrive.org/game';
  a.attrs.href = 'https://gamedrive.org/game';
  const ev = t.fire('click', { target: a, clientX: 50, clientY: 50 });
  check('T10c same-origin tracking rewrite NOT canceled', ev.defaultPrevented !== true, ev);
}

// T10f: a GameDrive-style click starts on a named link, then the page retargets
// the click and spends the gesture on an unrelated popup.
for (const [name, pressed, popup, allowed] of [
  ['unrelated downloader', 'https://link-vault.org/c/example#torrent', 'https://link-file-abc.ai3zxo9jn.space/file', false],
  ['unrelated Discord ad', 'https://gamedrive.org/discord', 'https://link-file-abc.ai3zxo9jn.space/file', false],
  ['named destination', 'https://link-vault.org/c/example#torrent', 'https://link-vault.org/c/example#torrent', true],
]) {
  const t = build();
  const a = makeEl({ tag: 'a', href: pressed, attrs: { href: pressed } });
  t.fire('pointerdown', { target: a, clientX: 50, clientY: 50 });
  t.fire('click', { target: makeEl({}), clientX: 50, clientY: 50 });
  t.open(popup);
  check('T10f ' + name, (t.state.opened.length === 1) === allowed, t.state);
}

// T10g: a confirmed mismatched popup may restore only a signed, new-tab
// download destination. Ordinary links keep their native click behavior.
for (const [name, options, eligible] of [
  ['GameDrive download', { hostname: 'gamedrive.org' }, true],
  ['other site download', { hostname: 'files.example' }, true],
  ['Click Here below download heading', { text: 'Click Here', heading: 'DOWNLOAD LINKS' }, true],
  ['Click Here below mirror heading', { text: 'Click Here', heading: 'Download mirrors:' }, true],
  ['Click Here outside downloads', { text: 'Click Here' }, false],
  ['ordinary link below download heading', { text: 'Read article', heading: 'DOWNLOAD LINKS' }, false],
  ['Click Here below unrelated heading', { text: 'Click Here', heading: 'Latest news' }, false],
  ['accessible download label', { text: 'Click Here', ariaLabel: 'Download file' }, true],
  ['literal file-host link with an adjacent archive name', { text: 'https://vikingfile.com/f/vE7SETC7Nf',
    url: 'https://vikingfile.com/f/vE7SETC7Nf', filename: '1551360.B19909478-Games4U.Org.part1.rar' }, true],
  ['an adjacent name does not authorize a mislabeled URL', { text: 'https://vikingfile.com/f/vE7SETC7Nf',
    filename: '1551360.B19909478-Games4U.Org.part1.rar' }, false],
  ['ordinary adjacent prose', { text: 'https://vikingfile.com/f/vE7SETC7Nf',
    url: 'https://vikingfile.com/f/vE7SETC7Nf', filename: 'Read this article' }, false],
  ['ordinary link', { text: 'Read article' }, false],
  ['same-site link', { url: 'https://gamedrive.org/download' }, true],
  ['same-tab link', { target: '_self' }, true],
  ['hidden link', { opacity: 0 }, false],
  ['press outside link bounds', { outside: true }, false],
  ['modified click', { ctrlKey: true }, false],
  ['credentialed URL', { url: 'https://user:pass@link-vault.org/c/example#torrent' }, false],
  ['download attribute', { text: 'File', download: true }, true],
  ['untrusted press', { trusted: false }, false],
  ['allowlisted site', { allowlist: true }, false],
]) {
  const hostname = options.hostname || 'gamedrive.org';
  const t = build({ hostname, href: 'https://' + hostname + '/game',
    config: options.allowlist ? { allowlist: [hostname] } : undefined });
  const url = options.url || 'https://link-vault.org/c/example#torrent';
  const heading = options.heading ? makeEl({ tag: 'h2', text: options.heading }) : null;
  const row = makeEl({ tag: 'p', text: 'Vikingfile (Recommended) – Click Here', previous: heading });
  const a = makeEl({ tag: 'a', href: url, parent: row,
    next: options.filename ? { nodeType: 3, textContent: ' ' + options.filename + '\n' } : null,
    attrs: Object.assign({ href: url }, options.download ? { download: '' } : {}, options.ariaLabel ? { 'aria-label': options.ariaLabel } : {}),
    target: options.target || '_blank', text: options.text || 'DOWNLOAD',
    style: options.opacity === 0 ? { opacity: 0 } : {},
    rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
  a.isConnected = true;
  t.fire('pointerdown', { target: a, button: 0, clientX: options.outside ? 150 : 50,
    clientY: 50, ctrlKey: !!options.ctrlKey, isTrusted: options.trusted !== false });
  const press = t.state.navSignals.find(signal => signal.kind === 'link-press');
  check('T10g ' + name + ' URL scope', (!!press && press.url === url) === (eligible || name === 'same-site link'), press);
  t.open('https://fake-downloader.example/ad');
  const hijack = t.state.navSignals.find(signal => signal.kind === 'download-hijack');
  check('T10g ' + name + ' recovery trigger', !!hijack === eligible, t.state.navSignals);
}

for (const [name, gap, interveningHeading, containerTag, eligible] of [
  ['sixth download row', 5, false, 'DIV', true],
  ['heading outside the sibling limit', 8, false, 'DIV', false],
  ['a new section after downloads', 0, true, 'DIV', false],
  ['download heading outside this article', 0, false, 'ARTICLE', false],
]) {
  const t = build({ hostname: 'files.example', href: 'https://files.example/game' });
  let previous = makeEl({ tag: 'h2', text: 'DOWNLOAD LINKS' });
  if (interveningHeading) previous = makeEl({ tag: 'h2', text: 'Other pages', previous });
  for (let i = 0; i < gap; i++) previous = makeEl({ tag: 'p', text: 'Mirror – Click Here', previous });
  const section = makeEl({ tag: containerTag, previous });
  const row = makeEl({ tag: 'p', parent: section });
  const url = 'https://link-vault.org/c/example';
  const a = makeEl({ tag: 'a', parent: row, href: url, attrs: { href: url }, target: '_blank', text: 'Click Here',
    rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
  a.isConnected = true;
  t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50, isTrusted: true });
  check('download section scope: ' + name,
    t.state.navSignals.some(signal => signal.kind === 'link-press' && signal.url === url) === eligible,
    t.state.navSignals);
}

{
  const source = 'https://txtlink.cybar.to/views/4ss9XcQpLl';
  const url = 'https://vikingfile.com/f/vE7SETC7Nf';
  const fake = 'https://media-whuk.whuw8g.site/';
  const setup = () => {
    const t = build({ hostname: 'txtlink.cybar.to', href: source });
    const a = makeEl({ tag: 'a', href: url, attrs: { href: url }, target: '_blank', text: url,
      next: { nodeType: 3, textContent: ' 1551360.B19909478-Games4U.Org.part1.rar\n' },
      rect: { left: 10, top: 10, right: 410, bottom: 40, width: 400, height: 30 } });
    a.isConnected = true;
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 25, isTrusted: true });
    return t;
  };
  const popup = setup();
  popup.open(fake);
  check('the supplied unrelated popup is refused before native window.open', popup.state.opened.length === 0);
  check('the observed filename/link layout can recover the captured Vikingfile link',
    popup.state.navSignals.some(signal => signal.kind === 'link-press' && signal.url === url)
      && popup.state.navSignals.some(signal => signal.kind === 'download-hijack'));
  const navigate = setup();
  check('the supplied unrelated same-tab script navigation is canceled before commit',
    navigate.navigate(fake).defaultPrevented === true);
  check('that cancellation opens only the captured host page',
    navigate.state.opened.length === 1 && navigate.state.opened[0] === url, navigate.state.opened);
  const gate = build({ hostname: 'txtlink.cybar.to', href: 'https://txtlink.cybar.to/gets/m7dLAKqau6' });
  const getLink = makeEl({ tag: 'a', href: source, attrs: { href: source }, text: 'GET LINK',
    rect: { left: 10, top: 10, right: 210, bottom: 60, width: 200, height: 50 } });
  getLink.isConnected = true;
  gate.fire('pointerdown', { target: getLink, button: 0, clientX: 50, clientY: 25, isTrusted: true });
  gate.open('https://www.opera.com/computer/thanks?utm_source=PWNgames&utm_campaign=PWN_GB_HVR_9571_WEB_458');
  check('an unrelated promoted-browser popup is refused before it gets a native tab', gate.state.opened.length === 0);
  check('the gate\'s own link-list navigation stays available', gate.navigate(source).defaultPrevented === false);
}

for (const [name, options, eligible] of [
  ['native button', { tag: 'button', attrs: { 'data-url': 'https://files.example/download/game' } }, true],
  ['input button', { tag: 'input', text: '', attrs: { type: 'button', value: 'Download', 'data-href': 'https://files.example/download/game' } }, true],
  ['ARIA button', { attrs: { role: 'button', 'data-link': 'https://files.example/download/game' } }, true],
  ['keyboard activation', { tag: 'button', attrs: { 'data-download-url': 'https://files.example/download/game' }, keyboard: true }, true],
  ['touch activation', { tag: 'button', attrs: { 'data-url': 'https://files.example/download/game' }, touch: true }, true],
  ['ordinary button', { tag: 'button', text: 'Read article', attrs: { 'data-url': 'https://files.example/download/game' } }, false],
  ['form submitter', { tag: 'button', form: {}, attrs: { 'data-url': 'https://files.example/download/game' } }, false],
  ['disabled button', { tag: 'button', disabled: true, attrs: { 'data-url': 'https://files.example/download/game' } }, false],
  ['invisible button', { tag: 'button', style: { opacity: 0 }, attrs: { 'data-url': 'https://files.example/download/game' } }, false],
  ['ambiguous button destinations', { tag: 'button', attrs: { 'data-url': 'https://files.example/download/game', 'data-link': 'https://other.example/file' } }, false],
  ['credentialed button URL', { tag: 'button', attrs: { 'data-url': 'https://user:pass@files.example/download/game' } }, false],
  ['script-only handler', { tag: 'button', attrs: { onclick: 'location.href="https://files.example/download/game"' } }, false],
  ['script-scheme metadata', { tag: 'button', attrs: { 'data-url': 'javascript:location.href="https://files.example/download/game"' } }, false],
  ['oversized metadata', { tag: 'button', attrs: { 'data-url': 'https://files.example/' + 'x'.repeat(2050) } }, false],
  ['synthetic button press', { tag: 'button', attrs: { 'data-url': 'https://files.example/download/game' }, trusted: false }, false],
]) {
  const t = build({ hostname: 'catalog.example', href: 'https://catalog.example/game' });
  const control = makeEl(Object.assign({ text: 'Download',
    rect: { left: 10, top: 10, right: 210, bottom: 60, width: 200, height: 50 } }, options));
  control.isConnected = true;
  t.fire(options.keyboard ? 'keydown' : options.touch ? 'touchstart' : 'pointerdown', {
    target: control, button: options.touch || options.keyboard ? undefined : 0, key: 'Enter',
    clientX: options.keyboard ? undefined : 50, clientY: options.keyboard ? undefined : 25, isTrusted: options.trusted !== false,
    touches: options.touch ? [{ clientX: 50, clientY: 25 }] : undefined,
  });
  check('download controls: captured destination for ' + name,
    t.state.navSignals.some(signal => signal.kind === 'link-press' && signal.url === 'https://files.example/download/game') === eligible,
    t.state.navSignals);
  const event = t.navigate('https://unrelated.example/offer');
  check('download controls: early mismatch guard for ' + name, event.defaultPrevented === eligible);
  if (eligible) check('download controls: only the captured destination reopens for ' + name,
    t.state.opened.length === 1 && t.state.opened[0] === 'https://files.example/download/game', t.state.opened);
}

{
  const t = build({ hostname: 'catalog.example' });
  const control = makeEl({ tag: 'button', text: 'Download', attrs: { 'data-url': 'https://files.example/original' },
    rect: { left: 10, top: 10, right: 210, bottom: 60, width: 200, height: 50 } });
  control.isConnected = true;
  const press = { target: control, button: 0, clientX: 50, clientY: 25, isTrusted: true };
  t.fire('pointerdown', press);
  control.attrs['data-url'] = 'https://unrelated.example/swapped';
  t.fire('mousedown', press);
  t.fire('click', press);
  t.open('https://unrelated.example/swapped');
  check('a pointer/mouse sequence retains the pre-handler button URL',
    t.state.navSignals.filter(signal => signal.kind === 'link-press' && signal.url).every(signal => signal.url === 'https://files.example/original'));
  check('changed button metadata cannot authorize the replacement destination', t.state.opened.length === 0);
  check('its later script navigation is canceled', t.navigate('https://unrelated.example/swapped').defaultPrevented === true);
  check('recovery still opens only the first captured destination', t.state.opened.length === 1
    && t.state.opened[0] === 'https://files.example/original', t.state.opened);
}

{
  const makeButton = (text = 'Download') => {
    const button = makeEl({ tag: 'button', text,
      rect: { left: 10, top: 10, right: 210, bottom: 60, width: 200, height: 50 } });
    button.isConnected = true;
    return button;
  };
  const press = (t, text, trusted = true) => t.fire('pointerdown', {
    target: makeButton(text), button: 0, clientX: 50, clientY: 25, isTrusted: trusted,
  });
  const review = t => t.state.emits.filter(event => event.type === 'blocked_gestureless_nav'
    && event.detail.kind === 'download-destination');
  const hostile = () => {
    const t = build({ fakeClock: true, now: 5000000, hostname: 'catalog.example' });
    t.open('https://ads.cfd/offer');
    t.advanceTime(4000);
    return t;
  };
  const t = hostile();
  press(t, 'Download');
  t.open('https://files.example/opaque');
  check('a hidden destination on a page with a blocked hijack never gets a native popup', t.state.opened.length === 0);
  const event = review(t)[0]?.detail;
  check('it gets a one-time destination review', review(t).length === 1 && event.silent === false);
  check('the review states that the destination is unverified', !!event && /not verified/i.test(event.why));
  check('the review is signed for that exact destination', !!event && event.mac === woAuth.hmac(t.link.key,
    'redirect-warning\n' + event.seq + '\n' + event.url + '\n' + event.why + '\n' + event.kind));
  t.open('https://files.example/retry');
  check('a retry cannot stack destination reviews', review(t).length === 1);
  const direct = hostile();
  press(direct, 'Download');
  check('a hidden scripted destination is canceled before navigation',
    direct.navigate('https://files.example/opaque').defaultPrevented === true);
  check('that navigation gets the same review', review(direct).length === 1);
  check('a second navigation stays blocked while the first review is pending',
    direct.navigate('https://other.example/retry').defaultPrevented === true && review(direct).length === 1);
  const assignment = hostile();
  press(assignment, 'Download');
  assignment.assign('https://files.example/opaque');
  check('direct Location hooks cannot bypass the destination review', assignment.state.assigned.length === 0 && review(assignment).length === 1);
  assignment.assign('https://other.example/retry');
  check('direct Location retries stay blocked without stacking reviews', assignment.state.assigned.length === 0 && review(assignment).length === 1);
  for (const url of ['https://files.example/' + 'x'.repeat(2050), 'https://user:pass@files.example/opaque']) {
    const invalid = hostile();
    press(invalid, 'Download');
    invalid.open(url);
    check('an unreviewable hidden destination is blocked without a native popup', invalid.state.opened.length === 0, url.length);
    check('it does not offer a shortened or credentialed Continue destination', review(invalid).length === 0);
    check('an unreviewable scripted destination is canceled too', invalid.navigate(url).defaultPrevented === true);
  }
  const revoked = hostile();
  press(revoked, 'Download');
  press(revoked, 'Read article');
  revoked.open('https://files.example/opaque');
  check('a later ordinary press revokes the hidden-download request', review(revoked).length === 0);
  const expired = hostile();
  press(expired, 'Download');
  expired.advanceTime(31000);
  expired.open('https://files.example/opaque');
  check('a stale button press cannot create a destination review', review(expired).length === 0);
  const delayed = hostile();
  press(delayed, 'Download');
  delayed.advanceTime(5000);
  check('a countdown cannot bypass hidden-destination review', delayed.navigate('https://files.example/opaque').defaultPrevented === true
    && review(delayed).length === 1);
  const replaced = hostile();
  const replacedButton = makeButton('Download');
  replaced.fire('pointerdown', { target: replacedButton, button: 0, clientX: 50, clientY: 25, isTrusted: true });
  replacedButton.isConnected = false;
  replaced.advanceTime(5000);
  check('removing the pressed button during a countdown cannot bypass review',
    replaced.navigate('https://files.example/opaque').defaultPrevented === true && review(replaced).length === 1);
  const fresh = build({ hostname: 'catalog.example' });
  press(fresh, 'Download');
  fresh.open('https://files.example/opaque');
  check('a page without blocked-hijack evidence keeps its ordinary download button',
    fresh.state.opened.length === 1 && review(fresh).length === 0);
  for (const [name, label, trusted, patch] of [
    ['an ordinary control', 'Read article', true, {}],
    ['synthetic activation', 'Download', false, {}],
    ['sign-in context', 'Sign in to download', true, {}],
    ['disabled master', 'Download', true, { enabled: false }],
    ['disabled popup guard', 'Download', true, { blockForcedPopups: false }],
    ['disabled trick guard', 'Download', true, { blockPopupTricks: false }],
    ['paused source', 'Download', true, { allowlist: ['catalog.example'] }],
  ]) {
    const c = hostile();
    c.handshake(patch);
    press(c, label, trusted);
    c.open('https://files.example/opaque');
    check('hidden destination review compatibility: ' + name, review(c).length === 0);
  }
}

// T10h: SteamRIP's DOWNLOAD HERE to FileDitch (2026-10-31). The ad took the click, WardenOne refused the
// ad, and nothing opened. Every refusal path asks the worker to reopen the pressed link.
{
  const setup = (extra) => {
    const t = build(Object.assign({ hostname: 'steamrip.com', href: 'https://steamrip.com/game' }, extra));
    const url = 'https://fileditchfiles.st/balpha5/677b/Game.rar';
    const a = makeEl({ tag: 'a', href: url, attrs: { href: url }, target: '_blank', text: 'DOWNLOAD HERE',
      rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
    a.isConnected = true;
    return { t, a, url };
  };
  const hijacks = (t) => t.state.navSignals.filter(signal => signal.kind === 'download-hijack').length;
  {
    const { t, a, url } = setup();
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50, isTrusted: true });
    a.href = a.attrs.href = 'https://fake-download.example/get';
    const event = t.fire('click', { target: a, button: 0, clientX: 50, clientY: 50, isTrusted: true });
    check('a swapped new-tab download is canceled before native navigation', event.defaultPrevented === true);
    check('only its captured original URL is opened', t.state.opened.length === 1 && t.state.opened[0] === url, t.state.opened);
  }
  {
    const { t, a, url } = setup();
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50, isTrusted: true });
    const event = t.navigate('https://fake-download.example/get');
    check('a download press cannot send the source tab to a different destination', event.defaultPrevented === true);
    check('that cancellation restores the original URL inside the gesture', t.state.opened.length === 1 && t.state.opened[0] === url, t.state.opened);
    check('recovery severs the new tab\'s opener', t.state.handles[0]?.opener === null);
    check('a retry of the unwanted navigation is canceled too', t.navigate('https://fake-download.example/retry').defaultPrevented === true);
    check('retries cannot open duplicate download tabs', t.state.opened.length === 1, t.state.opened);
  }
  for (const [name, destination, options, extra, blocked] of [
    ['the pressed destination', 'https://fileditchfiles.st/balpha5/677b/Game.rar', {}, {}, false],
    ['the source site', 'https://steamrip.com/other', {}, {}, false],
    ['a real native link navigation', 'https://other.example/get', {}, { userInitiated: true }, false],
    ['a form submission', 'https://other.example/get', {}, { formData: {} }, false],
    ['back and forward', 'https://other.example/get', {}, { navigationType: 'traverse' }, false],
    ['a reload', 'https://other.example/get', {}, { navigationType: 'reload' }, false],
    ['a same-document change', 'https://other.example/get', {}, { destination: { url: 'https://other.example/get', sameDocument: true } }, false],
    ['a non-cancelable navigation', 'https://other.example/get', {}, { cancelable: false }, false],
    ['an explicit download event', 'https://other.example/get', {}, { downloadRequest: 'Game.rar' }, false],
    ['a sign-in flow', 'https://accounts.google.com/o/oauth2/auth', {}, {}, false],
    ['the master switch', 'https://other.example/get', { config: { enabled: false } }, {}, false],
    ['the redirect switch', 'https://other.example/get', { config: { blockGesturelessNav: false } }, {}, false],
    ['the popup-trick switch', 'https://other.example/get', { config: { blockPopupTricks: false } }, {}, false],
    ['a paused source', 'https://other.example/get', { config: { allowlist: ['steamrip.com'] } }, {}, false],
  ]) {
    const { t, a } = setup(options);
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50, isTrusted: true });
    check('download navigation compatibility: ' + name, t.navigate(destination, extra).defaultPrevented === blocked);
  }
  {
    const { t, a } = setup();
    t.sandbox.__wardenOnePopupMatchers.register('scriptlet:nowoif', (u) => /trip\.example/.test(u) ? 'ad popup' : null);
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
    t.open('https://trip.example/?Allianceid=1&SID=2');
    check('T10h a popup the ad lists refuse after the press reopens the pressed download', hijacks(t) === 1, t.state.navSignals);
  }
  {
    /* Canceling the click means nothing else will open the download, so it opens here, inside the click:
       a tab the worker opens instead carries no Sec-Fetch-User and arrives at the host's home page. */
    const { t, a, url } = setup();
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
    a.href = 'https://ads.example/i.ashx?a=1840&c=8332&clickid=1';
    a.attrs.href = a.href;
    const ev = t.fire('click', { target: a, button: 0, clientX: 50, clientY: 50 });
    check('T10h the link swapped to an ad between press and click is canceled', ev.defaultPrevented === true, ev);
    check('T10h and the download pressed before the swap opens inside that click', t.state.opened.includes(url), t.state.opened);
    check('T10h not the address the page swapped in', !t.state.opened.some(u => /ads\.example/.test(u)), t.state.opened);
    check('T10h so the worker is not asked to reopen it as well', hijacks(t) === 0, t.state.navSignals);
  }
  {
    const { t, a } = setup({ popupsRefused: true });
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
    a.href = 'https://ads.example/i.ashx?a=1840&c=8332&clickid=1';
    a.attrs.href = a.href;
    t.fire('click', { target: a, button: 0, clientX: 50, clientY: 50 });
    check('T10h when the browser refuses that tab, the worker is asked instead', hijacks(t) === 1, t.state.navSignals);
  }
  {
    const { t, a } = setup();
    a.href = 'https://ads.example/i.ashx?a=1840&c=8332&clickid=1';
    a.attrs.href = a.href;
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
    t.fire('click', { target: a, button: 0, clientX: 50, clientY: 50 });
    t.open('https://ads.example/i.ashx?a=1840&c=8332&clickid=1');
    check('T10h a link that already pointed at the ad when pressed asks for nothing', hijacks(t) === 0, t.state.navSignals);
  }
  {
    const { t, a } = setup();
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
    t.open('https://files.fileditchfiles.st/mirror');
    check('T10h a popup to the pressed link\'s own site asks for nothing', hijacks(t) === 0, t.state.navSignals);
  }
  {
    /* The bridge drops a link press whose host is not the URL's exact hostname, so a www. link never armed. */
    const t = build({ hostname: 'steamrip.com', href: 'https://steamrip.com/game' });
    const url = 'https://www.mediafire.com/file/abc/Game.rar';
    const a = makeEl({ tag: 'a', href: url, attrs: { href: url }, target: '_blank', text: 'DOWNLOAD HERE',
      rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
    a.isConnected = true;
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
    const press = t.state.navSignals.find(signal => signal.kind === 'link-press');
    check('T10h a download link on a subdomain names the hostname the bridge checks',
      press && press.url === url && press.host === 'www.mediafire.com', press);
  }
}

// DuckDuckGo's own Duck.ai button opens duck.ai, a different domain from the same company.
{
  const press = (target) => {
    const t = build({ hostname: 'duckduckgo.com', href: 'https://duckduckgo.com/?q=wardenone&ia=web' });
    const url = 'https://duckduckgo.com/?q=wardenone&ia=chat';
    const a = makeEl({ tag: 'a', href: url, attrs: { href: url }, text: 'Duck.ai',
      rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
    a.isConnected = true;
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
    t.open(target);
    return t;
  };
  check('T10i Duck.ai opened from DuckDuckGo\'s own button is allowed',
    press('https://duck.ai/chat?q=wardenone').state.opened.some((u) => /^https:\/\/duck\.ai\//.test(u)));
  check('T10i an unrelated tab from the same press is still refused',
    !press('https://ads.example/i.ashx?a=1').state.opened.some((u) => /ads\.example/.test(u)));
  check('T10i a look-alike of duck.ai is not taken for it',
    !press('https://duck.ai.example.org/chat').state.opened.some((u) => /duck\.ai\.example/.test(u)));
}

// A real content link supplies its own site to the browser popup backstop.
// Pawchive can open the post and a native ad tab from the same click.
{
  const t = build({ hostname: 'pawchive.pw', href: 'https://pawchive.pw/patreon/user/4618037' });
  const url = 'https://pawchive.pw/patreon/user/4618037/post/172291325';
  const post = makeEl({ tag: 'a', href: url, attrs: { href: '/patreon/user/4618037/post/172291325' },
    text: 'Read post', rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
  post.isConnected = true;
  t.fire('pointerdown', { target: post, button: 0, clientX: 50, clientY: 50 });
  const press = t.state.navSignals.find(signal => signal.kind === 'link-press');
  check('T10g ordinary same-site post press names its destination', press && press.host === 'pawchive.pw' && press.url === url, press);
  t.fire('pointerdown', { target: makeEl({}), button: 0, clientX: 50, clientY: 50 });
  const clears = t.state.navSignals.filter(signal => signal.kind === 'link-press');
  check('T10g a later unrelated press clears the post intent', clears.length === 2 && clears[1].url === '', clears);
}
for (const [name, href, text, opacity] of [
  ['sign-in link', 'https://pawchive.pw/account/login', 'Log in', 1],
  ['invisible post link', 'https://pawchive.pw/patreon/user/4618037/post/1', 'Read post', 0],
]) {
  const t = build({ hostname: 'pawchive.pw', href: 'https://pawchive.pw/patreon/user/4618037' });
  const a = makeEl({ tag: 'a', href, attrs: { href }, text, style: { opacity },
    rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
  a.isConnected = true;
  t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50 });
  check('T10g ' + name + ' does not arm native popup cleanup',
    !t.state.navSignals.some(signal => signal.kind === 'link-press' && signal.url), t.state.navSignals);
}
{
  const t = build({ hostname: 'gamedrive.org', href: 'https://gamedrive.org/game' });
  const a = makeEl({ tag: 'a', href: 'https://link-vault.org/file',
    attrs: { href: 'https://link-vault.org/file' }, target: '_blank', text: 'DOWNLOAD',
    rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
  a.isConnected = true;
  t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 50, isTrusted: true });
  t.open('https://fake-downloader.cfd/ad');
  check('T10g known bad popup also restores pressed download',
    t.state.navSignals.some(signal => signal.kind === 'download-hijack'), t.state.navSignals);
}

// A quick ordinary click must revoke a recoverable download on the same host.
{
  const t = build({ hostname: 'gamedrive.org', href: 'https://gamedrive.org/game' });
  const download = makeEl({ tag: 'a', href: 'https://link-vault.org/file',
    attrs: { href: 'https://link-vault.org/file' }, target: '_blank', text: 'DOWNLOAD',
    rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
  download.isConnected = true;
  const ordinary = makeEl({ tag: 'a', href: 'https://link-vault.org/help',
    attrs: { href: 'https://link-vault.org/help' }, target: '_blank', text: 'Help',
    rect: { left: 10, top: 10, right: 110, bottom: 60, width: 100, height: 50 } });
  ordinary.isConnected = true;
  const plain = build({ hostname: 'gamedrive.org', href: 'https://gamedrive.org/game' });
  plain.fire('pointerdown', { target: ordinary, button: 0, clientX: 50, clientY: 50, isTrusted: true });
  check('T10g ordinary links do not wake the worker',
    !plain.state.navSignals.some(signal => signal.kind === 'link-press'), plain.state.navSignals);
  t.fire('pointerdown', { target: download, button: 0, clientX: 50, clientY: 50, isTrusted: true });
  t.fire('pointerdown', { target: ordinary, button: 0, clientX: 50, clientY: 50, isTrusted: true });
  const presses = t.state.navSignals.filter(signal => signal.kind === 'link-press');
  check('T10g quick ordinary click clears prior download', presses.length === 2
    && presses[0].url === 'https://link-vault.org/file' && presses[1].url === '', presses);
  for (const [name, type, detail] of [
    ['button press', 'pointerdown', { button: 0, clientX: 50, clientY: 50 }],
    ['keyboard activation', 'keydown', { key: 'Enter' }],
  ]) {
    const next = build({ hostname: 'gamedrive.org', href: 'https://gamedrive.org/game' });
    next.fire('pointerdown', { target: download, button: 0, clientX: 50, clientY: 50, isTrusted: true });
    next.fire(type, Object.assign({ target: makeEl({ tag: 'button' }), isTrusted: true }, detail));
    const signals = next.state.navSignals.filter(signal => signal.kind === 'link-press');
    check('T10g ' + name + ' clears prior download', signals.length === 2
      && signals[1].url === '', signals);
  }
}

// T10d: third-party redirector wrappers that visibly carry the final URL are
// also normal tracking/unshim behavior, not a bait-and-switch hijack.
{
  const t = build();
  const wrapped = 'https://outbound.example/track?url=https%3A%2F%2Fgamedrive.org%2Fgame';
  const a = makeEl({ tag: 'a', href: wrapped, attrs: { href: wrapped } });
  t.fire('pointerdown', { target: a, clientX: 50, clientY: 50 });
  a.href = 'https://gamedrive.org/game';
  a.attrs.href = 'https://gamedrive.org/game';
  const ev = t.fire('click', { target: a, clientX: 50, clientY: 50 });
  check('T10d third-party redirect wrapper to final URL NOT canceled', ev.defaultPrevented !== true, ev);
}

// T10e: some sites rewrite in the other direction for click accounting.
{
  const t = build();
  const wrapped = 'https://outbound.example/track?url=https%3A%2F%2Frexagames.com%2Ftopic%2F123';
  const a = makeEl({ tag: 'a', href: 'https://rexagames.com/topic/123', attrs: { href: 'https://rexagames.com/topic/123' } });
  t.fire('pointerdown', { target: a, clientX: 50, clientY: 50 });
  a.href = wrapped;
  a.attrs.href = wrapped;
  const ev = t.fire('click', { target: a, clientX: 50, clientY: 50 });
  check('T10e final URL to third-party redirect wrapper NOT canceled', ev.defaultPrevented !== true, ev);
}

// T11: same-tab nav to a KNOWN_GOOD host from a plain gesture still works
{
  const t = build();
  const div = makeEl({});
  t.userClick(div, 50, 50);
  t.assign('https://accounts.google.com/signin');
  check('T11 known-good (login provider) nav allowed', t.state.assigned.length === 1, t.state);
}

// T12: invisible cross-site link click canceled
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://lander-xyz.com/a', attrs: { href: 'https://lander-xyz.com/a' }, style: { opacity: '0' } });
  const ev = t.userClick(a, 50, 50);
  check('T12 invisible cross-site link canceled', ev.defaultPrevented === true, ev);
}

// T13: page-covering cross-site link canceled (non-silent)
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://lander-xyz.com/a', attrs: { href: 'https://lander-xyz.com/a' }, rect: { left: 0, top: 0, width: 1000, height: 800, right: 1000, bottom: 800 } });
  const ev = t.userClick(a, 400, 400);
  check('T13a page-covering link canceled', ev.defaultPrevented === true, ev);
  const e = t.lastEmit();
  check('T13b non-silent (Continue available)', !!e && e.detail.silent === false, e);
}

// T13c: a normal same-tab link over the player remains native. Popup overlays
// are handled only when target=_blank and confirmed/suspicious.
{
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  const a = makeEl({ tag: 'a', href: 'https://lander-xyz.com/a', attrs: { href: 'https://lander-xyz.com/a' }, rect: { left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 } });
  const ev = t.userClick(a, 300, 300);
  check('T13c ordinary same-tab link over video player stays native', ev.defaultPrevented === false, ev);
}

// T13d: a normal link wrapping media is likewise left native.
{
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  const a = makeEl({ tag: 'a', href: 'https://adult-lander.com/a', attrs: { href: 'https://adult-lander.com/a' }, rect: { left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }, containsVideo: true });
  const ev = t.userClick(a, 300, 300);
  check('T13d ordinary link wrapping video player stays native', ev.defaultPrevented === false, ev);
}

// T13e: a script cannot reuse an explicit video-link destination for same-tab redirect
{
  const t = build({ videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  const a = makeEl({ tag: 'a', href: 'https://adult-lander.com/a', attrs: { href: 'https://adult-lander.com/a' }, rect: { left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }, containsVideo: true });
  t.fire('pointerdown', { target: a, clientX: 300, clientY: 300 });
  t.assign('https://adult-lander.com/a');
  check('T13e video click does not authorize scripted redirect', t.state.assigned.length === 0, t.state.assigned);
}

// T13f: an iframe/media rectangle alone is not proof that a real link is an ad.
{
  const t = build({ iframeRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  const a = makeEl({ tag: 'a', href: 'https://adult-lander.com/a', attrs: { href: 'https://adult-lander.com/a' }, rect: { left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 } });
  const ev = t.userClick(a, 300, 300);
  check('T13f ordinary link over iframe player stays native', ev.defaultPrevented === false, ev);
}

// T13g: Playmogo's timeline layer uses an ordinary same-tab link, then opens
// the advert from its click handler. Stop that handler and retain the seek.
{
  const video = makeEl({ tag: 'video', duration: 600, rect: { left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 } });
  const slider = makeEl({ attrs: { role: 'slider' }, rect: { left: 100, top: 440, width: 600, height: 20, right: 700, bottom: 460 } });
  const a = makeEl({ tag: 'a', href: 'https://dadgah.org/4/52106d0b?sub3=invoke_layer', attrs: { href: 'https://dadgah.org/4/52106d0b?sub3=invoke_layer' } });
  const t = build({ elementStack: [a, slider, video] });
  const ev = t.userClick(a, 400, 450);
  check('T13g timeline advertising layer is canceled before its click handler runs',
    ev.defaultPrevented && ev.immediatePropagationStopped && a.style['pointer-events'] === 'none', ev);
  check('T13g the same timeline press still seeks the underlying video', video.currentTime === 300, video.currentTime);
}

// T13h-T13p: Playmogo's player, measured live (2026-10-08). Monetag's "invoke layer" is a
// position:fixed, inset:0, z-index 2147483647, opacity 0.01 box holding one target=_blank link to
// the ad; beside it sit an empty 120x120 square over the big play button and a hidden
// full-frame box. Every press on the player landed on one of them instead of the control.
const FULL = { left: 0, top: 0, width: 1000, height: 800, right: 1000, bottom: 800 };
const VIDEO_RECT = { left: 0, top: 0, width: 1000, height: 560, right: 1000, bottom: 560 };
function invokeLayer(href) {
  const link = makeEl({ tag: 'a', href, attrs: { href, target: '_blank' }, target: '_blank', rect: FULL });
  const cover = makeEl({ id: 'khz2y9w', style: { position: 'fixed', zIndex: '2147483647', opacity: '0.01' }, rect: FULL, children: [link] });
  link.parent = cover;
  link.parentElement = cover;
  return { link, cover };
}
const MONETAG = 'https://dadgah.org/4/52106d0b?refer=https%3A%2F%2Fplaymogo.com%2Fd%2F7qftyd95nnrj&sub3=invoke_layer';
{
  const { link, cover } = invokeLayer(MONETAG);
  const square = makeEl({ style: { position: 'fixed', zIndex: '2147483647' }, rect: { left: 440, top: 220, width: 120, height: 120, right: 560, bottom: 340 } });
  const t = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [cover, square] });
  check('T13h the invisible ad layer is made click-through before anyone presses it',
    cover.style['pointer-events'] === 'none' && link.style['pointer-events'] === 'none', cover.style);
  check('T13h it is reported once, silently, as a blocked popup',
    t.state.emits.some((e) => e.type === 'blocked_popup' && e.detail.kind === 'click-layer' && e.detail.silent === true), t.state.emits);
  check('T13h the empty square over the play button goes with it once the layer is confirmed',
    square.style['pointer-events'] === 'none', square.style);
}
{
  /* A trap that arrived before the layer is caught by the follow-up sweep. */
  const { cover } = invokeLayer(MONETAG);
  const hidden = makeEl({ style: { position: 'fixed', zIndex: '9999999' }, rect: { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 } });
  const t = build({ framed: true, timers: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [hidden, cover] });
  check('T13i a trap seen before the layer is not judged on its own', hidden.style['pointer-events'] !== 'none', hidden.style);
  t.runTimers();
  check('T13i the follow-up sweep disarms it once the layer has shown what the page is',
    hidden.style['pointer-events'] === 'none' && cover.style['pointer-events'] === 'none', hidden.style);
}
{
  /* Without a confirmed layer an empty max-z box is left alone: on its own the shape proves little. */
  const square = makeEl({ style: { position: 'fixed', zIndex: '2147483647' }, rect: { left: 440, top: 220, width: 120, height: 120, right: 560, bottom: 340 } });
  build({ framed: true, timers: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [square] });
  check('T13j an empty box with no ad layer beside it stays as the page drew it', square.style['pointer-events'] !== 'none', square.style);
}
{
  /* A visible link, a same-site layer, and a page with no player are not this shape. */
  const visible = makeEl({ tag: 'a', href: MONETAG, attrs: { href: MONETAG }, rect: FULL });
  const box = makeEl({ style: { position: 'fixed', zIndex: '2147483647', opacity: '1' }, rect: FULL, children: [visible] });
  visible.parent = box; visible.parentElement = box;
  const same = invokeLayer('https://playmogo.com/d/other');
  const t = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [box, same.cover] });
  check('T13k a visible cross-site banner and a same-site layer are left alone',
    box.style['pointer-events'] !== 'none' && same.cover.style['pointer-events'] !== 'none', [box.style, same.cover.style]);
  const off = invokeLayer(MONETAG);
  build({ framed: true, hostname: 'example-news.com', bodyChildren: [off.cover] });
  check('T13k a page with no player is not touched', off.cover.style['pointer-events'] !== 'none', off.cover.style);
  const strictOff = invokeLayer(MONETAG);
  build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [strictOff.cover], config: { strictPopupShield: false } });
  check('T13k it follows the strict ad-popup shield switch', strictOff.cover.style['pointer-events'] !== 'none', strictOff.cover.style);
}
{
  /* The press-time path: disarming only the link left its box catching the next press. */
  const video = makeEl({ tag: 'video', duration: 600, rect: VIDEO_RECT });
  const slider = makeEl({ attrs: { role: 'slider' }, rect: { left: 0, top: 520, width: 1000, height: 20, right: 1000, bottom: 540 } });
  const { link, cover } = invokeLayer(MONETAG);
  const t = build({ hostname: 'playmogo.com', elementStack: [link, cover, slider, video], deferConfig: true });
  t.handshake();
  const ev = t.userClick(link, 250, 530);
  check('T13l a pressed ad link disarms its transparent box as well as itself',
    ev.defaultPrevented && link.style['pointer-events'] === 'none' && cover.style['pointer-events'] === 'none', cover.style);
  check('T13l and the press still seeks', video.currentTime === 150, video.currentTime);
}
{
  /* A press on the layer over the timeline is answered with the seek it was meant to be. */
  const video = makeEl({ tag: 'video', duration: 1200, rect: VIDEO_RECT });
  const player = makeEl({ className: 'video-js', rect: VIDEO_RECT });
  const holder = makeEl({ className: 'vjs-progress-holder vjs-slider', attrs: { role: 'slider' }, parent: player, rect: { left: 100, top: 520, width: 800, height: 12, right: 900, bottom: 532 } });
  const played = makeEl({ className: 'vjs-play-progress', parent: holder, rect: holder.rect });
  const { link, cover } = invokeLayer(MONETAG);
  const t = build({ hostname: 'playmogo.com', videoRects: [VIDEO_RECT], elementStack: [link, cover, played, holder, video] });
  const ev = t.fire('pointerdown', { target: link, clientX: 700, clientY: 526 });
  check('T13m the layered press is stopped before the ad script sees it', ev.defaultPrevented && ev.immediatePropagationStopped, ev);
  check('T13m and becomes a seek to that point of the timeline', video.currentTime === 900, video.currentTime);
  check('T13m the box is click-through for every press after it', cover.style['pointer-events'] === 'none', cover.style);
}
{
  /* The volume bar is a slider too; a press there is not a seek. */
  const video = makeEl({ tag: 'video', duration: 600, currentTime: 42, rect: VIDEO_RECT });
  const volume = makeEl({ className: 'vjs-volume-bar vjs-slider-bar vjs-slider', attrs: { role: 'slider', 'aria-label': 'Volume Level' }, rect: { left: 100, top: 520, width: 80, height: 12, right: 180, bottom: 532 } });
  const { link, cover } = invokeLayer(MONETAG);
  const t = build({ hostname: 'playmogo.com', elementStack: [link, cover, volume, video] });
  t.userClick(link, 150, 526);
  check('T13n a press on the volume bar under the layer does not move the video', video.currentTime === 42, video.currentTime);
}
{
  /* The player frame replaced by an advert: a press on the video, then the frame's own script
     sends the frame to another site (dd.gillyspencie.com -> newsboydurance.cfd on Playmogo). */
  const HOP = 'https://newsboydurance.cfd/iHLdjudwSFBYBrucp/70849/?scontext_r=Gi&nrb=1&param_3=nortb_fallback';
  const t = build({ framed: true, fakeClock: true, hostname: 'playmogo.com', pathname: '/e/7qftyd95nnrj', videoRects: [VIDEO_RECT] });
  check('T13o the guard listens for navigations of a child frame', t.navListeners.some((fn) => fn.name === 'guardPlayerFrameNavigation'), t.navListeners.length);
  t.userClick(t.videos[0], 500, 280);
  t.advanceTime(800);
  const ev = t.navigate(HOP);
  check('T13o a script sending the player frame to another site after a press on the video is canceled', ev.defaultPrevented === true, ev);
  check('T13o it is recorded as a silent forced-redirect block',
    t.state.emits.some((e) => e.type === 'blocked_gestureless_nav' && e.detail.kind === 'frame' && e.detail.silent === true), t.state.emits);
  check('T13o replace() is the same navigation', t.navigate(HOP, { navigationType: 'replace' }).defaultPrevented === true);
  check('T13o the player frame may still move within its own site', t.navigate('https://playmogo.com/e/other').defaultPrevented === false);
  check('T13o and to a trusted sign-in host', t.navigate('https://accounts.google.com/signin').defaultPrevented === false);
  check('T13o a reload or back/forward is never touched',
    t.navigate(HOP, { navigationType: 'reload' }).defaultPrevented === false
      && t.navigate(HOP, { navigationType: 'traverse' }).defaultPrevented === false);
  check('T13o a navigation the browser will not let anyone cancel is left alone', t.navigate(HOP, { cancelable: false }).defaultPrevented === false);
  t.advanceTime(6500);
  check('T13o long after the press, a frame moving itself is an embed switching mirror, not this', t.navigate(HOP).defaultPrevented === false);
}
{
  /* Before the full config. Measured on a slow runner: a press on the player a moment after the
     frame loaded was counted as one, and the frame's own script still sent it to the advert half
     a second later -- the guard was waiting for the full config. The popup switches the bridge
     sends first decide until it arrives, as they do for the popup guards. */
  const HOP = 'https://newsboydurance.cfd/iHLdjudwSFBYBrucp/70849/';
  const boot = { enabled: true, blockForcedPopups: true, strictPopupShield: true, blockPopupTricks: true, allowlist: [] };
  const frame = (bootstrap, forged) => {
    const t = build({ framed: true, fakeClock: true, deferConfig: true, hostname: 'playmogo.com', pathname: '/e/7qftyd95nnrj', videoRects: [VIDEO_RECT] });
    if (bootstrap && forged) t.forgeBootstrap(bootstrap);
    else if (bootstrap) t.sendBootstrap(bootstrap);
    t.userClick(t.videos[0], 500, 280);
    t.advanceTime(500);
    return t;
  };
  const early = frame(boot);
  check('T13r a frame hijack right after load is canceled on the switches the bridge sends first',
    early.navigate(HOP).defaultPrevented === true);
  check('T13r with nothing from the bridge yet, the frame still fails open', frame(null).navigate(HOP).defaultPrevented === false);
  check('T13r the popup-tricks switch turned off is honored before the full config',
    frame(Object.assign({}, boot, { blockPopupTricks: false })).navigate(HOP).defaultPrevented === false);
  check('T13r a bootstrap that does not carry the switch does not arm the guard',
    frame({ enabled: true, blockForcedPopups: true, strictPopupShield: true, allowlist: [] }).navigate(HOP).defaultPrevented === false);
  check('T13r an allowed site is left alone before the full config',
    frame(Object.assign({}, boot, { allowlist: ['playmogo.com'] })).navigate(HOP).defaultPrevented === false);
  check('T13r the master switch off is left alone before the full config',
    frame(Object.assign({}, boot, { enabled: false })).navigate(HOP).defaultPrevented === false);
  check('T13r a bootstrap the page forged does not arm the guard', frame(boot, true).navigate(HOP).defaultPrevented === false);
  early.handshake({ blockPopupTricks: false });
  check('T13r the full config replaces the bootstrap', early.navigate(HOP).defaultPrevented === false);
}
{
  const HOP = 'https://deforcejackmen.qpon/lp/PyGaSbyv2lFDFbqG';
  /* No press at all: a redirect an embed does on its own (mirror, region, expiry) is not judged here. */
  const quiet = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  check('T13p a player frame moving itself with no press in it fails open', quiet.navigate(HOP).defaultPrevented === false);
  /* A press beside the video (a server list under the player) is the reader choosing, not the trap. */
  const beside = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  beside.userClick(makeEl({ tag: 'button' }), 500, 700);
  check('T13p a press outside the video does not arm the guard', beside.navigate(HOP).defaultPrevented === false);
  /* A visible link in the player that names where it goes. */
  const linked = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  const visible = makeEl({ tag: 'a', href: 'https://mirror-host.example/e/7qftyd95nnrj', attrs: { href: 'https://mirror-host.example/e/7qftyd95nnrj' }, rect: { left: 10, top: 10, width: 200, height: 40, right: 210, bottom: 50 } });
  linked.userClick(visible, 50, 30);
  check('T13p a real press on a visible link over the video still goes where it says',
    linked.navigate('https://mirror-host.example/e/7qftyd95nnrj', { userInitiated: true, sourceElement: visible }).defaultPrevented === false);
  check('T13p but that press cannot carry a script to a different site',
    linked.navigate(HOP, { userInitiated: false }).defaultPrevented === true);
  /* The top frame, a page with no player, and the switch. */
  const top = build({ hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  top.userClick(top.videos[0], 500, 280);
  check('T13p the child-frame guard never judges the top frame\'s own navigations',
    !top.navListeners.some(listener => listener.name === 'guardPlayerFrameNavigation')
      && top.navigate(HOP).defaultPrevented === false);
  const noPlayer = build({ framed: true, hostname: 'example-news.com' });
  noPlayer.userClick(makeEl({}), 500, 280);
  check('T13p a frame with no player is not judged', noPlayer.navigate(HOP).defaultPrevented === false);
  const off = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], config: { blockPopupTricks: false } });
  off.userClick(off.videos[0], 500, 280);
  check('T13p it follows "Block popup and redirect tricks"', off.navigate(HOP).defaultPrevented === false);
  const yt = build({ framed: true, hostname: 'www.youtube.com', pathname: '/embed/abc', videoRects: [VIDEO_RECT] });
  check('T13p media apps only get the app link guard', yt.navListeners.map((fn) => fn.name).join() === 'guardAppLinkNavigation', yt.navListeners.length);
  const old = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], navigationApi: false });
  old.userClick(old.videos[0], 500, 280);
  check('T13p a browser without the Navigation API keeps every other guard', old.navListeners.length === 0 && typeof old.open === 'function');
}
{
  /* Once a layer has been confirmed, a press on the player carries the beacon the worker uses to
     close the blank popunder the page then opens (it used to ride the press on the layer). */
  const { cover } = invokeLayer(MONETAG);
  const t = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [cover] });
  t.userClick(t.videos[0], 500, 280);
  check('T13q a press on the player of a confirmed ad page reports the overlay beacon',
    t.state.navSignals.some((s) => s.kind === 'popup-overlay'), t.state.navSignals);
  const clean = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  clean.userClick(clean.videos[0], 500, 280);
  check('T13q an ordinary player page does not', !clean.state.navSignals.some((s) => s.kind === 'popup-overlay'), clean.state.navSignals);
}

{
  const rect = { left: 65, top: 32, width: 800, height: 450, right: 865, bottom: 482 };
  const t = build({ hostname: 'playmogo.com', iframeRects: [rect, rect], mutationObserver: true, timers: true });
  const [player, ad] = t.iframes;
  const body = (text, label) => ({
    innerText: text,
    querySelector() { return null; },
    querySelectorAll() { return label ? [{ ...makeEl({ tag: 'button' }), innerText: label }] : []; },
  });
  player.setAttribute('src', '/e/fixture');
  player.setAttribute('allowfullscreen', '');
  player.isConnected = true;
  player.remove = () => { player.isConnected = false; };
  let video = true;
  player.contentDocument = { body: body('Player', ''), querySelector: () => video ? {} : null };
  ad.setAttribute('src', '/fallback.html');
  ad.setAttribute('srcdoc', '<video></video>');
  ad.setAttribute('allowfullscreen', '');
  ad.isConnected = true;
  ad.remove = () => { ad.isConnected = false; };
  ad.contentDocument = { body: body('Confirm to watch the video', 'Play'), querySelector: () => ({}) };
  t.runTimers();
  check('the anonymous Play bait frame is removed', !ad.isConnected);

  video = false;
  player.contentDocument.body = body('Network error! Please reload the page & play the video again.', 'Play');
  t.mutate(player.contentDocument);
  t.runTimers();
  check('the same-origin media frame keeps its error after the video element is replaced', player.isConnected);

  const original = player.contentDocument;
  player.contentDocument = { body: body('Confirm to watch the video', 'Play'), querySelector: () => null };
  t.mutate(original);
  t.runTimers();
  check('a new document in the same iframe does not inherit the player exemption', !player.isConnected);
}

{
  /* The interstitial shell on <html> whose advert never arrived: fixed, inset 0, z-index
     2147483647, holding only empty boxes and a <style>. Over the player iframe it took every press. */
  const IFRAME_RECT = { left: 65, top: 32, width: 1110, height: 624, right: 1175, bottom: 656 };
  const shellOf = (style, kidsText) => {
    const inner = makeEl({ className: 'notranslate', childNodes: kidsText ? [{ nodeType: 3, nodeValue: kidsText }] : [] });
    const box = makeEl({ className: 'D1BnW', children: [inner] });
    inner.parent = inner.parentElement = box;
    const sheet = makeEl({ tag: 'style', childNodes: [{ nodeType: 3, nodeValue: '.D1BnW { position: relative }' }] });
    const shell = makeEl({ attrs: { 'data-shb': '1', dir: 'ltr' }, style: Object.assign({ position: 'fixed', zIndex: '2147483647' }, style || {}), rect: FULL, children: [box, sheet] });
    box.parent = box.parentElement = shell;
    sheet.parent = sheet.parentElement = shell;
    return shell;
  };
  const shell = shellOf();
  const t = build({ hostname: 'playmogo.com', iframeRects: [IFRAME_RECT], htmlChildren: [shell], mutationObserver: true });
  check('T13w an empty full-screen shell over the player frame is made click-through on its shape alone',
    shell.style['pointer-events'] === 'none', shell.style);
  const painted = shellOf({ backgroundColor: 'rgba(0, 0, 0, 0.5)' });
  const low = shellOf({ zIndex: '1300' });
  const worded = shellOf(null, 'Sign in to keep watching');
  build({ hostname: 'playmogo.com', iframeRects: [IFRAME_RECT], htmlChildren: [painted, low, worded] });
  check('T13w a dimmed backdrop, a framework-level one and one that says something are left alone',
    [painted, low, worded].every((s) => s.style['pointer-events'] !== 'none'), [painted.style, low.style, worded.style]);
  const nothingToCover = shellOf();
  build({ hostname: 'example-news.com', htmlChildren: [nothingToCover] });
  check('T13w with no player under it, an empty box is the page\'s own business', nothingToCover.style['pointer-events'] !== 'none');
  /* An app that mounts into a full-screen root gets its presses back once it has content. */
  shell.children[0].children[0].childNodes.push({ nodeType: 3, nodeValue: 'Now showing' });
  t.mutate(shell);
  check('T13w the moment the shell holds something, it is given its presses back',
    shell.style['pointer-events'] === undefined && shell.attrs['data-wardenone-blocked-popup-overlay'] === undefined, shell.style);
}
{
  /* A neutralized layer the ad script hands its presses back, on the same DOM node. Remembering
     the node as done skipped it from then on, so the next press landed on the advert again. */
  const { link, cover } = invokeLayer(MONETAG);
  const t = build({ framed: true, fakeClock: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [cover], mutationObserver: true });
  const neutral = (el) => el.style['pointer-events'] === 'none' && el.style.getPropertyPriority('pointer-events') === 'important';
  check('T13z the layer starts neutralized', neutral(cover) && neutral(link), cover.style);
  cover.style['pointer-events'] = 'auto';
  t.mutate(cover);
  check('T13z style.pointerEvents = "auto" on the same node is undone', neutral(cover), cover.style);
  link.style['pointer-events'] = 'auto';
  t.mutate(cover);
  check('T13z and so is re-arming the link inside it', neutral(link), link.style);
  delete cover.style['pointer-events'];
  t.mutate(cover);
  check('T13z and a cssText rewrite that drops the declaration', neutral(cover), cover.style);
  check('T13z the layer coming back is reported once, not each time',
    t.state.emits.filter((e) => e.type === 'blocked_popup' && e.detail.kind === 'click-layer').length === 1, t.state.emits);
  for (let i = 0; i < 25; i++) { cover.style['pointer-events'] = 'auto'; t.mutate(cover); }
  check('T13z a page that fights back in a tight loop is left to the press-time guards, not fought forever',
    cover.style['pointer-events'] === 'auto', cover.style);
  t.advanceTime(5000);
  t.handshake();
  check('T13z a later look at the page takes the node up again', neutral(cover), cover.style);
}
{
  /* Without an observer to see the style change, the next look at the page judges the node on its
     actual state rather than on having been seen before. */
  const { link, cover } = invokeLayer(MONETAG);
  const t = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [cover] });
  cover.style['pointer-events'] = 'auto';
  link.style['pointer-events'] = 'auto';
  t.handshake();
  check('T13z a re-armed node is neutralized again when it is looked at again',
    cover.style['pointer-events'] === 'none' && link.style['pointer-events'] === 'none', [cover.style, link.style]);
}
{
  /* The site's own controls over the video. A visible "Switch server" button that moves the
     player with location.assign is the reader's choice; the hijack it resembles is not. */
  const SERVER2 = 'https://another-video-server.example/embed/123';
  const HOP = 'https://newsboydurance.cfd/iXnuzrgAKPULKgXUy/70849/';
  const button = (props) => makeEl(Object.assign({ tag: 'button', rect: { left: 860, top: 12, width: 120, height: 32, right: 980, bottom: 44 } }, props));
  const pressAndClick = (t, el, during) => {
    t.fire('pointerdown', { target: el, clientX: 900, clientY: 28 });
    let navigated = null;
    if (during) t.sandbox.addEventListener('click', () => { navigated = navigated || t.navigate(during); });
    t.fire('click', { target: el, clientX: 900, clientY: 28 });
    return navigated;
  };
  const switchServer = button({ text: 'Switch server' });
  const t = build({ framed: true, timers: true, fakeClock: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  const ev = pressAndClick(t, switchServer, SERVER2);
  check('T13y a visible server switch over the video may move the player from its own click', ev && ev.defaultPrevented === false, ev);
  check('T13y and that press is not published as a press on the video', vm.runInContext('window.__wardenOnePlayerPressAt', t.sandbox) === 0);
  t.runTimers();
  t.advanceTime(400);
  check('T13y a timer that sends the player elsewhere after it is still stopped', t.navigate(HOP).defaultPrevented === true);

  const named = button({ text: 'Server 2', attrs: { 'data-link': SERVER2 } });
  const tn = build({ framed: true, timers: true, fakeClock: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  pressAndClick(tn, named);
  tn.runTimers();
  tn.advanceTime(700);
  check('T13y a control that names its destination may be followed there a moment later', tn.navigate(SERVER2).defaultPrevented === false);
  check('T13y but not anywhere else', tn.navigate(HOP).defaultPrevented === true);

  for (const [label, el] of [
    ['the player\'s own play button', button({ className: 'vjs-big-play-button', text: 'Play Video', attrs: { title: 'Play Video' } })],
    ['a control whose label is a media action', button({ text: 'Mute' })],
    ['a bare bait word', button({ text: 'Continue' })],
    ['an icon-only control', button({ text: '' })],
    ['a control too small to see', button({ text: 'Switch server', rect: { left: 900, top: 20, width: 4, height: 4, right: 904, bottom: 24 } })],
  ]) {
    const tb = build({ framed: true, timers: true, fakeClock: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
    check('T13y ' + label + ' grants nothing: the player frame is still not sent away', pressAndClick(tb, el, HOP).defaultPrevented === true);
  }
  const ghost = button({ text: 'Switch server' });
  const veil = makeEl({ style: { opacity: '0.01' }, children: [ghost] });
  ghost.parent = ghost.parentElement = veil;
  const tg = build({ framed: true, timers: true, fakeClock: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  check('T13y nor does one the reader could not see', pressAndClick(tg, ghost, HOP).defaultPrevented === true);
}
{
  /* The player frame publishes when the video was pressed, read-only, for the top frame. */
  const t = build({ framed: true, fakeClock: true, now: 5000000, hostname: 'playmogo.com', videoRects: [VIDEO_RECT] });
  const read = () => vm.runInContext('window.__wardenOnePlayerPressAt', t.sandbox);
  check('T13u nothing is published before a press', read() === 0, read());
  t.userClick(t.videos[0], 500, 280);
  check('T13u a press on the video is published', read() === 5000000, read());
  vm.runInContext('try { window.__wardenOnePlayerPressAt = 1; } catch (e) {} try { Object.defineProperty(window, "__wardenOnePlayerPressAt", { value: 1 }); } catch (e) {}', t.sandbox);
  check('T13u and the page cannot rewrite it', read() === 5000000, read());
  t.userClick(makeEl({ tag: 'button' }), 500, 700);
  check('T13u a press beside the video does not move it', read() === 5000000, read());
}
{
  /* The press the page took: on some loads the same network's scripts in the page laid a box over
     the player frame, the press landed in the page, and the page sent the player frame away. */
  const HOP = 'https://newsboydurance.cfd/ilJqwqXxBqPOXyrOWWzAzor/70849/?scontext_r=G';
  const NOW = 7000000;
  const page = build({ fakeClock: true, now: NOW, hostname: 'playmogo.com', iframeRects: [{ left: 65, top: 32, width: 1110, height: 624, right: 1175, bottom: 656 }] });
  page.userClick(makeEl({}), 600, 340);
  check('T13x a press the page took over its player frame is published by the page',
    vm.runInContext('window.__wardenOnePlayerPressAt', page.sandbox) === NOW);
  page.userClick(makeEl({ tag: 'button' }), 600, 720);
  check('T13x a press beside the player frame is not', vm.runInContext('window.__wardenOnePlayerPressAt', page.sandbox) === NOW);
  const child = (parentAt, extra) => build(Object.assign({ framed: true, fakeClock: true, now: NOW, hostname: 'playmogo.com', pathname: '/e/7qftyd95nnrj',
    videoRects: [VIDEO_RECT], parentFrame: { __wardenOnePlayerPressAt: parentAt } }, extra || {}));
  check('T13x the player frame treats that press as its own and refuses to be sent away', child(NOW - 900).navigate(HOP).defaultPrevented === true);
  check('T13x a press long ago in the page does not count', child(NOW - 9000).navigate(HOP).defaultPrevented === false);
  check('T13x nor does a page that never pressed anything', child(0).navigate(HOP).defaultPrevented === false);
  const crossOriginParent = build({ framed: true, fakeClock: true, now: NOW, hostname: 'playmogo.com', videoRects: [VIDEO_RECT],
    parentFrame: Object.defineProperty({}, '__wardenOnePlayerPressAt', { get() { throw new Error('SecurityError'); } }) });
  check('T13x a cross-origin parent, which cannot be read, arms nothing', crossOriginParent.navigate(HOP).defaultPrevented === false);
}
{
  /* The top frame: an ad SDK in a same-origin player frame (tsyndicate engine.js on Playmogo)
     answers the press on play by sending the whole tab to an ad click broker. */
  const BROKER = 'https://tsyndicate.com/api/v1/direct/ed85951b219e49ffa74b7b74a3c8089c?param3=p.js';
  const NOW = 9000000;
  const make = (pressedAgo, extra) => build(Object.assign({ fakeClock: true, now: NOW, hostname: 'playmogo.com',
    childFrames: [{ __wardenOnePlayerPressAt: pressedAgo == null ? 0 : NOW - pressedAgo }] }, extra || {}));
  const t = make(700);
  const ev = t.navigate(BROKER);
  check('T13v a script sending the whole tab away just after a press in the player frame is canceled', ev.defaultPrevented === true, ev);
  check('T13v it is recorded silently',
    t.state.emits.some((e) => e.type === 'blocked_gestureless_nav' && e.detail.kind === 'frame-top' && e.detail.silent === true), t.state.emits);
  check('T13v a real link press in the page is still the reader\'s choice', make(700).navigate(BROKER, { userInitiated: true }).defaultPrevented === false);
  check('T13v the tab may still move within its own site', make(700).navigate('https://playmogo.com/d/other').defaultPrevented === false);
  check('T13v and to a trusted sign-in host', make(700).navigate('https://accounts.google.com/o/oauth2/auth').defaultPrevented === false);
  check('T13v with no press in any player frame, the top frame\'s navigations are untouched', make(null).navigate(BROKER).defaultPrevented === false);
  check('T13v long after the press it is untouched too', make(7000).navigate(BROKER).defaultPrevented === false);
  const pressedTop = make(700);
  pressedTop.userClick(makeEl({ tag: 'button' }), 50, 50);
  check('T13v a press in the top document leaves the decision where it was', pressedTop.navigate(BROKER).defaultPrevented === false);
  const crossOrigin = build({ fakeClock: true, now: NOW, hostname: 'playmogo.com',
    childFrames: [Object.defineProperty({}, '__wardenOnePlayerPressAt', { get() { throw new Error('SecurityError'); } })] });
  check('T13v a cross-origin frame, which cannot be read, changes nothing', crossOrigin.navigate(BROKER).defaultPrevented === false);
  check('T13v it follows "Block popup and redirect tricks"', make(700, { config: { blockPopupTricks: false } }).navigate(BROKER).defaultPrevented === false);
  check('T13v reload and back/forward are never touched',
    make(700).navigate(BROKER, { navigationType: 'reload' }).defaultPrevented === false
      && make(700).navigate(BROKER, { navigationType: 'traverse' }).defaultPrevented === false);
}
{
  /* The transparent full-frame box at z-index 300000 that took the first press of every visit
     covers the whole frame and paints nothing, so it goes on its shape. The 120x120 square over
     the play button does not prove itself that way: on a load with no link layer it is armed by
     the first popup a press on the player tried to open. */
  const box = makeEl({ style: { position: 'fixed', zIndex: '300000' }, rect: FULL });
  const square = makeEl({ style: { position: 'fixed', zIndex: '2147483647' }, rect: { left: 440, top: 220, width: 120, height: 120, right: 560, bottom: 340 } });
  const t = build({ framed: true, timers: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [box, square] });
  t.runTimers();
  check('T13r the full-frame box is made click-through as soon as it is seen', box.style['pointer-events'] === 'none', box.style);
  check('T13r the small square is not judged before the page has shown anything', square.style['pointer-events'] !== 'none', square.style);
  t.userClick(t.videos[0], 500, 280);
  t.open('https://deforcejackmen.qpon/lp/x');
  t.runTimers();
  check('T13r once a press on the player has been spent on a popup, the square goes too',
    square.style['pointer-events'] === 'none', square.style);
}
{
  /* The press itself. dd.gillyspencie.com listens at the top of the document and calls
     preventDefault and stopImmediatePropagation on every mousedown and click, so video.js
     (seek on mousedown, play on click) never heard it. Here a listener at the top of the
     document is modeled by calling the event's methods with it as currentTarget, in capture. */
  const player = makeEl({ className: 'video-js', rect: VIDEO_RECT });
  const holder = makeEl({ className: 'vjs-progress-holder', attrs: { role: 'slider' }, parent: player, rect: { left: 100, top: 520, width: 800, height: 12, right: 900, bottom: 532 } });
  const { cover } = invokeLayer(MONETAG);
  const t = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [cover] });
  const harvest = (ev) => {
    ev.eventPhase = 1;
    ev.currentTarget = t.sandbox.document;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    ev.stopPropagation();
    return ev;
  };
  const down = harvest(t.fire('mousedown', { target: holder, clientX: 500, clientY: 526 }));
  check('T13s a listener at the top of the document can no longer stop a press on the player\'s timeline',
    down.immediatePropagationStopped === false && down.defaultPrevented === false, down);
  const click = harvest(t.fire('click', { target: holder, clientX: 500, clientY: 526 }));
  check('T13s nor the click that follows it', click.immediatePropagationStopped === false && click.defaultPrevented === false, click);
  const own = t.fire('click', { target: holder, clientX: 500, clientY: 526 });
  own.eventPhase = 3;
  own.currentTarget = holder;
  own.stopImmediatePropagation();
  own.preventDefault();
  check('T13s the player\'s own handlers, down the tree, keep every power they had',
    own.immediatePropagationStopped === true && own.defaultPrevented === true, own);
  const link = makeEl({ tag: 'a', href: 'https://elsewhere.example/', attrs: { href: 'https://elsewhere.example/' }, parent: player });
  const onLink = harvest(t.fire('mousedown', { target: link, clientX: 20, clientY: 20 }));
  check('T13s a link inside the player is left to the guards that stop links on purpose', onLink.immediatePropagationStopped === true, onLink);
  const page = harvest(t.fire('mousedown', { target: makeEl({}), clientX: 500, clientY: 700 }));
  check('T13s a press outside the player is untouched', page.immediatePropagationStopped === true && page.defaultPrevented === true, page);
  const synthetic = harvest(t.fire('mousedown', { target: holder, isTrusted: false, clientX: 500, clientY: 526 }));
  check('T13s and so is a press the page made up', synthetic.immediatePropagationStopped === true, synthetic);
}
{
  /* Without any sign the page spends presses on adverts, a page keeps its listeners' powers:
     a first-party login or age gate may stop a press on purpose. */
  const player = makeEl({ className: 'video-js', rect: VIDEO_RECT });
  const button = makeEl({ tag: 'button', className: 'vjs-big-play-button', parent: player, rect: { left: 440, top: 240, width: 120, height: 80, right: 560, bottom: 320 } });
  const t = build({ framed: true, hostname: 'example-video.com', videoRects: [VIDEO_RECT] });
  const ev = t.fire('click', { target: button, clientX: 500, clientY: 280 });
  ev.eventPhase = 1;
  ev.currentTarget = t.sandbox.document;
  ev.stopImmediatePropagation();
  check('T13t an ordinary player page keeps its own capture listeners as they were', ev.immediatePropagationStopped === true, ev);
  const off = build({ framed: true, hostname: 'playmogo.com', videoRects: [VIDEO_RECT], bodyChildren: [invokeLayer(MONETAG).cover], config: { strictPopupShield: false } });
  const ev2 = off.fire('click', { target: button, clientX: 500, clientY: 280 });
  ev2.eventPhase = 1;
  ev2.currentTarget = off.sandbox.document;
  ev2.stopImmediatePropagation();
  check('T13t and it follows the strict ad-popup shield switch', ev2.immediatePropagationStopped === true, ev2);
}

// T14: same-site nav always allowed, even gestureless
{
  const t = build();
  t.assign('https://videosite.com/next-episode');
  check('T14 same-site nav allowed', t.state.assigned.length === 1, t.state);
}

// T15: gestureless cross-site redirect blocked with the right reason
{
  const t = build();
  t.assign('https://randomsite.com/lander');
  const e = t.lastEmit();
  check('T15 gestureless redirect blocked', t.state.assigned.length === 0 && !!e && e.detail.why === 'no recent user gesture', e);
}

/* Google's button frame takes the press, so the page sees no click. GIS opens its sign in window first and its
   account picker if that fails (accounts.google.com/gsi/client: the button popup flow, then picker_url). */
function focusGlobals(focus) {
  class FakeElement {}
  Object.defineProperty(FakeElement.prototype, 'shadowRoot', { get() { return this.shadow || null; } });
  class FakeShadowRoot {}
  Object.defineProperty(FakeShadowRoot.prototype, 'activeElement', { get() { return this.active || null; } });
  class FakeIFrame extends FakeElement { constructor(src) { super(); this.frameSrc = src; } }
  Object.defineProperty(FakeIFrame.prototype, 'src', {
    get() { if (!(this instanceof FakeIFrame)) throw new TypeError('Illegal invocation'); return this.frameSrc; },
  });
  class FakeDocument {}
  let active = null;
  if (focus && focus.frame) active = new FakeIFrame(focus.frame);
  if (focus && focus.plain) active = new FakeElement();
  if (focus && focus.shadowFrame) {
    active = new FakeElement();
    active.shadow = Object.assign(new FakeShadowRoot(), { active: new FakeIFrame(focus.shadowFrame) });
  }
  Object.defineProperty(FakeDocument.prototype, 'activeElement', { get() { return active; } });
  const globals = { Document: FakeDocument, HTMLIFrameElement: FakeIFrame };
  if (focus && focus.shadowFrame) Object.assign(globals, { Element: FakeElement, ShadowRoot: FakeShadowRoot });
  return globals;
}
for (const hostname of ['uk.pinterest.com', 'www.patreon.com']) {
  const href = 'https://' + hostname + '/login/';
  const origin = new URL(href).origin;
  const clientId = '84775188414-a1b2.apps.googleusercontent.com';
  const button = 'https://accounts.google.com/gsi/button?'
    + new URLSearchParams({ theme: 'outline', size: 'large', text: 'continue_with', client_id: clientId,
      iframe_id: 'gsi_123_456', cas: 'YyLa4HjFCaN1AvJHSJjq36NARg6' });
  const pressed = { focus: { frame: button } };
  const oauth = 'https://accounts.google.com/o/oauth2/v2/auth?'
    + new URLSearchParams({ as: 'YyLa4HjFCaN1AvJHSJjq36NARg6', client_id: clientId, scope: 'openid email profile',
      response_type: 'id_token', gsiwebsdk: 'gis_attributes', redirect_uri: 'gis_transform', response_mode: 'form_post',
      origin, display: 'popup' });
  const picker = 'https://accounts.google.com/gsi/select?'
    + new URLSearchParams({ client_id: clientId, ux_mode: 'popup', ui_mode: 'card', as: 'YyLa4HjFCaN1AvJHSJjq36NARg6',
      channel_id: '4ffb520', origin });
  const open = (t, target) => {
    t.sandbox.oauthProbeTarget = target;
    vm.runInContext('window.open(oauthProbeTarget)', t.sandbox);
  };
  const otherOrigin = (url) => url.replace(encodeURIComponent(origin), encodeURIComponent('https://example.org'));
  const otherClient = '99999999999-z9.apps.googleusercontent.com';
  for (const [label, target, options, opened] of [
    ['the Google frame click activates sign in', oauth, {}, true],
    ['the account picker fallback opens too', picker, {}, true],
    ['a Google button inside a web component still counts', oauth, { focus: { shadowFrame: button } }, true],
    ['a click anywhere else on the page cannot open sign in', oauth, { focus: null }, false],
    ['a click anywhere else on the page cannot open the picker', picker, { focus: null }, false],
    ['a click on the page itself cannot open sign in', oauth, { focus: { plain: true } }, false],
    ['a click in an ad frame cannot open sign in', oauth, { focus: { frame: 'https://ads.example/frame?client_id=' + clientId } }, false],
    ['a Google button for another client cannot open this sign in', oauth,
      { focus: { frame: button.replace(encodeURIComponent(clientId), encodeURIComponent(otherClient)) } }, false],
    ['a lookalike Google button does not count', oauth,
      { focus: { frame: button.replace('accounts.google.com', 'accounts.google.com.example.org') } }, false],
    ['a Google button for another client cannot open this picker', picker,
      { focus: { frame: button.replace(encodeURIComponent(clientId), encodeURIComponent(otherClient)) } }, false],
    ['no activation still blocks sign in', oauth, { browserActivation: false }, false],
    ['no activation still blocks the picker', picker, { browserActivation: false }, false],
    ['another site cannot open sign in for this one', oauth, { hostname: 'ads.example', href: 'https://ads.example/' }, false],
    ['another site cannot open the picker for this one', picker, { hostname: 'ads.example', href: 'https://ads.example/' }, false],
    ['a child frame cannot use the exception', oauth, { framed: true }, false],
    ['a child frame cannot open the picker', picker, { framed: true }, false],
    ['a lookalike provider is refused', oauth.replace('accounts.google.com', 'accounts.google.com.example.org'), {}, false],
    ['a lookalike picker is refused', picker.replace('accounts.google.com', 'accounts.google.com.example.org'), {}, false],
    ['a different Google path is refused', oauth.replace('/o/oauth2/v2/auth', '/ServiceLogin'), {}, false],
    ['an external origin is refused', otherOrigin(oauth), {}, false],
    ['an external origin on the picker is refused', otherOrigin(picker), {}, false],
    ['an external callback is refused', oauth.replace('gis_transform', 'https://example.org/'), {}, false],
    ['conflicting callback parameters are refused', oauth + '&redirect_uri=https://example.org/', {}, false],
    ['a picker that sends you back to a page is refused', picker + '&login_uri=https://example.org/', {}, false],
    ['a picker outside popup mode is refused', picker.replace('ux_mode=popup', 'ux_mode=redirect'), {}, false],
    ['a picker without a Google client is refused', picker.replace(encodeURIComponent(clientId), 'x.example.org'), {}, false],
    ['coercible targets cannot use the exception', { toString: () => oauth }, {}, false],
    ['an ad popup is still refused', 'https://advertising.example/', {}, false],
  ]) {
    const merged = { hostname, href, browserActivation: true, ...pressed, ...options };
    const t = build({ ...merged, globals: focusGlobals(merged.focus) });
    open(t, target);
    check(hostname + ' Google sign in: ' + label, (t.state.opened.length === 1) === opened, t.state.opened);
  }
  const t = build({ hostname, href, browserActivation: false, globals: focusGlobals(pressed.focus) });
  t.sandbox.navigator.userActivation = { isActive: true };
  open(t, oauth);
  check(hostname + ' Google sign in: replacing userActivation cannot authorize a popup', t.state.opened.length === 0);
}

// T16: synthetic click on a cross-site download link is allowed
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://cdn.somefilehost.com/file.bin', attrs: { href: 'https://cdn.somefilehost.com/file.bin', download: '' } });
  const ev = t.fire('click', { target: a, isTrusted: false });
  check('T16 synthetic download anchor allowed', ev.defaultPrevented === false, ev);
}

// T17: hostile-page latch — after one blocked hijack, gesture popups are gone
{
  const t = build();
  t.open('https://ads1-example.com/x'); // gestureless -> blocked, page marked hostile
  const div = makeEl({});
  t.userClick(div, 50, 50);
  t.open('https://randomapp.com/dash');
  check('T17 hostile page loses the gesture-popup allowance', t.state.opened.length === 0, t.state.opened);
}

// T18: normal same-tab top-frame form submit untouched
{
  const t = build();
  const form = makeEl({ tag: 'form', attrs: { action: 'https://searchpartner.com/q' }, action: 'https://searchpartner.com/q' });
  const ev = t.fire('submit', { target: form });
  check('T18 same-tab top-frame form submit allowed', ev.defaultPrevented === false, ev);
}

// T19: keyboard activation (Enter on a focused link) works as explicit intent
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://dest.com/page', attrs: { href: 'https://dest.com/page' } });
  t.sandbox.document.activeElement = a;
  t.fire('keydown', { key: 'Enter', target: a });
  t.assign('https://dest.com/other');
  check('T19 Enter on link allows matching-site nav', t.state.assigned.length === 1, t.state);
}

// T20: suspicious target from a plain gesture is blocked silently
{
  const t = build();
  const div = makeEl({});
  t.userClick(div, 50, 50);
  t.setHref('https://tracker.popads.net/go');
  const e = t.lastEmit();
  check('T20 flagged ad-network target blocked silently', t.state.hrefSets.length === 0 && !!e && e.detail.silent === true, e);
}

// T21: a generic gesture cannot reserve a navigable blank popup.
{
  const t = build();
  const btn = makeEl({ tag: 'button', text: 'Yes, please' });
  t.userClick(btn, 50, 50);
  const pop = t.open('about:blank');
  check('T21 non-auth blank popup is contained by an inert facade', t.state.opened.length === 0 && pop && pop.closed === true && pop.document && typeof pop.document.write === 'function', t.state);
}

// T22: native target=_blank is likewise allowed under the fresh gesture
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'about:blank', attrs: { href: 'about:blank', target: '_blank' }, target: '_blank', text: 'Resume video' });
  const ev = t.userClick(a, 50, 50);
  check('T22 blank target popup link not canceled', ev.defaultPrevented === false, ev);
}

// T23: login-labeled blank popup still works for OAuth-style flows
{
  const t = build();
  const btn = makeEl({ tag: 'button', text: 'Sign in' });
  t.userClick(btn, 50, 50);
  const pop = t.open('about:blank');
  check('T23 login-labeled about:blank returns real handle', t.state.opened.length === 1 && pop === t.state.handles[0], t.state.opened);
}

// T24: an auth-labeled staged popup remains the real handle when the SDK navigates it
for (const [label, provider, expected] of [
  ['Continue with Google', '', true],
  ['Continuar con Apple', '', true],
  ['', 'apple', true],
  ['Se connecter avec Microsoft', '', true],
  ['Google でログイン', '', true],
  ['Continue', '', false],
  ['Download', 'apple', false],
  ['', 'unknown', false],
  ['Get rewards with Google', '', false],
]) {
  const t = build();
  t.userClick(makeEl({ tag: 'button', text: label, attrs: { 'aria-label': label, 'data-provider': provider } }), 50, 50);
  const popup = t.open('about:blank');
  check('staged sign in recognizes the pressed control: ' + (label || provider),
    (popup?.__nativeWindow === true) === expected, t.state.opened);
  t.open('about:blank');
  check('staged sign in keeps the one popup limit: ' + (label || provider),
    t.state.opened.length === Number(expected), t.state.opened);
}

{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://gamedrive.org/game', attrs: { href: 'https://gamedrive.org/game' }, text: 'Sign in with GameDrive' });
  t.userClick(a, 50, 50);
  const pop = t.open('about:blank');
  pop.location.href = 'https://gamedrive.org/game';
  check('T24 staged popup navigates through real handle', t.state.opened.length === 1 && t.state.opened[0] === 'about:blank' && pop.location.href === 'https://gamedrive.org/game', t.state);
}

// T25: a generic staged popup cannot navigate its inert handle to an ad.
{
  const t = build();
  const a = makeEl({ tag: 'a', href: 'https://gamedrive.org/game', attrs: { href: 'https://gamedrive.org/game' }, text: 'Open GameDrive' });
  t.userClick(a, 50, 50);
  const pop = t.open('about:blank');
  pop.location.href = 'https://adnetwork-lander.com/pop';
  check('T25 generic blank popup cannot be navigated to an ad', t.state.opened.length === 0 && pop && pop.closed === true && String(pop.location.href) === 'about:blank', t.state);
}

// T26: a generic button does not receive OAuth/SSO blank-window compatibility
{
  const t = build();
  const btn = makeEl({ tag: 'button', text: 'Open' });
  t.userClick(btn, 50, 50);
  const pop = t.open('about:blank');
  pop.location.assign('https://gamedrive.org/game');
  check('T26 plain-button staged blank popup stays inert', t.state.opened.length === 0 && pop && pop.closed === true && String(pop.location.href) === 'about:blank', t.state);
}

// T27: even an auth blank-window allowance remains single-use per gesture
{
  const t = build();
  const btn = makeEl({ tag: 'button', text: 'Sign in' });
  t.userClick(btn, 50, 50);
  const first = t.open('about:blank');
  const second = t.open('about:blank');
  check('T27 only one real auth blank popup per gesture', !!first && first.__nativeWindow === true && second && second.closed === true && t.state.opened.length === 1, t.state);
}

// T28: do not overwrite a page/identity SDK wrapper on the next gesture
{
  const t = build();
  const sdkOpen = function () { return 'sdk-open'; };
  const sdkAssign = function () { return 'sdk-assign'; };
  t.sandbox.open = sdkOpen;
  t.sandbox.Location.prototype.assign = sdkAssign;
  t.userClick(makeEl({ tag: 'button', text: 'Continue' }), 50, 50);
  check('T28 SDK navigation wrappers stay installed', t.sandbox.open === sdkOpen && t.sandbox.Location.prototype.assign === sdkAssign);
}

// T29: native navigation primitives stay entirely untouched on compatibility surfaces
{
  const surfaces = [
    ['drive.google.com', '/drive/my-drive'],
    ['docs.google.com', '/document/d/1/edit'],
    ['mail.google.com', '/mail/u/0/'],
    ['calendar.google.com', '/calendar/u/0/r'],
    ['classroom.google.com', '/u/0/h'],
    ['meet.google.com', '/abc-defg-hij'],
    ['chat.google.com', '/u/0/'],
    ['myaccount.google.com', '/security'],
    ['apply.ucas.com', '/account/login'],
    ['portal.example.ac.uk', '/sso'],
    ['student.example.edu', '/login'],
  ];
  const broken = surfaces.filter(([hostname, pathname]) => !build({ hostname, pathname, href: 'https://' + hostname + pathname }).nativeApisUntouched());
  check('T29 compatibility surfaces retain native APIs', broken.length === 0, broken);
}

// T30: high-confidence custom federation endpoints work without a recent gesture
{
  const t = build();
  t.assign('https://idp.customer.example/Shibboleth.sso/SAML2/Redirect/SSO');
  t.assign('https://login.partner.example/oauth2/authorize?client_id=client&redirect_uri=https%3A%2F%2Fportal.example%2Fcallback&response_type=code');
  t.assign('https://auth.customer.example/openathens/login?return=https%3A%2F%2Fportal.example%2F');
  check('T30 custom Shibboleth, OIDC and OpenAthens destinations allowed', t.state.assigned.length === 3, t.state);
}

// T31: a framed SAML browser-POST keeps native form submission semantics
{
  const t = build({ framed: true });
  const form = makeEl({ tag: 'form', action: 'https://service.example/consume', attrs: { action: 'https://service.example/consume', target: '_top' } });
  form.querySelector = (selector) => String(selector).indexOf('SAMLResponse') >= 0 ? makeEl({ tag: 'input' }) : null;
  t.submit(form);
  const ev = t.fire('submit', { target: form });
  check('T31 hidden SAML response form is not blocked', t.state.submitted.length === 1 && ev.defaultPrevented === false, { state: t.state, event: ev });
}

// T32: CAS + identity-host SSO (login./auth./sso.) redirects work gestureless
{
  const t = build();
  t.assign('https://idp.university.example/cas/login?service=https%3A%2F%2Fportal.university.example%2F');
  t.assign('https://login.company.example/oauth/authorize?next=%2Fhome');
  t.assign('https://auth.college.example/simplesaml/saml2/idp/SSOService.php?spentityid=x');
  check('T32 CAS / login-host OAuth / SimpleSAMLphp redirects allowed', t.state.assigned.length === 3, t.state);
}

// T33: widening did NOT open a generic bypass -- a plain host still needs a real
// federation shape, not just auth-ish words in the path.
{
  const t = build();
  t.assign('https://promo.example/login/continue?redirect=https%3A%2F%2Fspam.example');
  check('T33 auth words on a non-identity host stay blocked', t.state.assigned.length === 0, t.state);
}

// T34: an icon-only "sign in with X" button allows its own same-tab login redirect
{
  const t = build();
  const btn = makeEl({ tag: 'button', className: 'btn social-login-google', text: '' });
  t.userClick(btn, 50, 50);
  t.assign('https://portal.someschool.example/start/session');
  check('T34 icon-only OAuth button allows its same-tab redirect', t.state.assigned.length === 1, t.state);
}

// T35: a plain icon button (no login text/structure) does NOT
{
  const t = build();
  const btn = makeEl({ tag: 'button', className: 'btn', text: '' });
  t.userClick(btn, 50, 50);
  t.assign('https://portal.someschool.example/start/session');
  check('T35 plain icon button does not open a same-tab cross-site redirect', t.state.assigned.length === 0, t.state);
}

// T36: an existing named frame is a navigation destination, not a popup.
// Unresolved names and reserved _blank must still pass through popup blocking.
{
  const t = build({ href: 'https://videosite.com/watch/episode', pathname: '/watch/episode' });
  t.iframes.push(makeEl({ tag: 'iframe', attrs: { name: 'MediaFrame' } }));
  // Even a hostile-looking destination is legitimate when it is loaded into
  // a frame already owned by the current page.
  const named = t.open('https://embed.example/player/episode', 'MediaFrame');
  const missing = t.open('https://popads.example/embed/episode', 'MissingPlayer');
  const blank = t.open('https://popads.example/embed/episode', '_blank');
  check('T36 existing named frame stays native', !!named && named.__nativeWindow === true && t.state.opened.length === 1, t.state);
  check('T36b unresolved named target stays blocked', !!missing && !missing.__nativeWindow && t.state.opened.length === 1, t.state);
  check('T36c _blank stays blocked', !!blank && !blank.__nativeWindow && t.state.opened.length === 1, t.state);
}

// T37: native anchor navigation follows the same exact-name rule. Rel-based
// opener isolation deliberately opts out of reusing a named frame.
{
  const t = build({ href: 'https://videosite.com/watch/episode', pathname: '/watch/episode' });
  t.iframes.push(makeEl({ tag: 'iframe', attrs: { name: 'MediaFrame' } }));
  const link = (target, rel) => makeEl({
    tag: 'a',
    href: 'https://popads.example/embed/episode',
    target,
    attrs: { href: 'https://popads.example/embed/episode', target, ...(rel ? { rel } : {}) },
  });
  const named = t.userClick(link('MediaFrame'), 50, 50);
  const wrongCase = t.userClick(link('mediaframe'), 50, 50);
  const isolated = t.userClick(link('MediaFrame', 'noopener'), 50, 50);
  check('T37 existing named-frame anchor stays native', named.defaultPrevented === false, named);
  check('T37b named-frame matching remains case-sensitive', wrongCase.defaultPrevented === true, wrongCase);
  check('T37c noopener named target stays under popup scrutiny', isolated.defaultPrevented === true, isolated);
}

// T38: disabled WindowFeatures values do not isolate an existing named frame.
// Bare/true values still force the request through popup scrutiny.
{
  const t = build({ href: 'https://videosite.com/watch/episode', pathname: '/watch/episode' });
  t.iframes.push(makeEl({ tag: 'iframe', attrs: { name: 'MediaFrame' } }));
  const numericFalse = t.open('https://embed.example/player/episode', 'MediaFrame', 'width=800,noopener=0,noreferrer=false');
  const wordFalse = t.open('https://embed.example/player/episode', 'MediaFrame', 'noopener=no noreferrer=off');
  const isolated = t.open('https://embed.example/player/episode', 'MediaFrame', 'width=800,noopener=yes');
  check('T38 false-valued opener features reuse the named frame', !!numericFalse && numericFalse.__nativeWindow === true && !!wordFalse && wordFalse.__nativeWindow === true && t.state.opened.length === 2, t.state);
  check('T38b true-valued opener feature does not reuse the named frame', !!isolated && !isolated.__nativeWindow && t.state.opened.length === 2, t.state);
}

// T39: form targets use the same exact named-frame and opener-isolation rules.
{
  const t = build({ href: 'https://videosite.com/watch/episode', pathname: '/watch/episode' });
  t.iframes.push(makeEl({ tag: 'iframe', attrs: { name: 'MediaFrame' } }));
  const form = (rel) => makeEl({
    tag: 'form',
    action: 'https://popads.example/embed/episode',
    target: 'MediaFrame',
    attrs: { action: 'https://embed.example/player/episode', target: 'MediaFrame', ...(rel ? { rel } : {}) },
  });
  const nativeForm = form('');
  const falseIsolation = form('noopener=0 noreferrer=false');
  const isolated = form('noopener');
  t.submit(nativeForm);
  t.submit(falseIsolation);
  t.submit(isolated);
  const nativeEvent = t.fire('submit', { target: nativeForm });
  const isolatedEvent = t.fire('submit', { target: isolated });
  check('T39 named-frame forms without isolation remain native', t.state.submitted.length === 2 && nativeEvent.defaultPrevented === false, { state: t.state, event: nativeEvent });
  check('T39b rel-isolated named-frame form stays under navigation scrutiny', isolatedEvent.defaultPrevented === true, isolatedEvent);
}

// T40: common player signatures receive compatibility facades, while broad
// class-name fragments do not turn an ordinary document into a player page.
{
  const signatures = [
    '.video-js',
    '.jwplayer',
    '.plyr',
    '[data-plyr-provider]',
    '.shaka-video-container',
    '.dplayer',
    '.art-video-player',
    '.clappr-container',
    '#player',
    'iframe[src*="/embed/" i]',
    'iframe[src*="/player/" i]',
  ];
  let allRecognized = true;
  for (const playerSelector of signatures) {
    const t = build({ playerSelector, href: 'https://videosite.com/home', pathname: '/home' });
    const blocked = t.open('https://popads.net/landing');
    allRecognized = allRecognized && !!blocked && blocked.closed === false && t.state.opened.length === 0;
  }
  const broadFragments = ['.video-player-ad', '.dplayer-ad', '.art-video-player-shell', '.clappr-container-ad'];
  let broadRejected = true;
  for (const playerSelector of broadFragments) {
    const broad = build({ playerSelector, href: 'https://videosite.com/home', pathname: '/home' });
    const broadPopup = broad.open('https://popads.net/landing');
    broadRejected = broadRejected && !!broadPopup && broadPopup.closed === true;
  }
  check('T40 bounded common player signatures are recognized', allRecognized, signatures);
  check('T40b broad player-like class fragments are not recognized', broadRejected, broadFragments);
}

// T41: a blocked player popup looks open only for the bounded compatibility
// window, and page code cannot swap in a navigable location object.
{
  const t = build({ href: 'https://videosite.com/player/episode', pathname: '/player/episode', fakeClock: true, now: 1000 });
  const blocked = t.open('https://popads.net/landing');
  const inertLocation = blocked && blocked.location;
  const descriptor = blocked && Object.getOwnPropertyDescriptor(blocked, 'location');
  let redefineBlocked = false;
  try { Object.defineProperty(blocked, 'location', { value: { href: 'https://popads.net/retry' } }); } catch (_) { redefineBlocked = true; }
  blocked.location = { href: 'https://popads.net/second-hop' };
  blocked.location.href = 'https://popads.net/third-hop';
  check('T41 inert facade location is non-replaceable', descriptor && descriptor.configurable === false && typeof descriptor.get === 'function' && typeof descriptor.set === 'function' && redefineBlocked && blocked.location === inertLocation && blocked.location.href === 'about:blank', descriptor);
  check('T41b player facade starts open-looking', blocked.closed === false, blocked);
  t.advanceTime(1501);
  check('T41c player facade automatically closes after its grace period', blocked.closed === true, blocked);
}

// T42: the user's allowlist reaches this guard too.
//
// Every other guard honors it. This one is a separate <all_urls> content script,
// statically declared so it cannot be skipped per host at injection time, and the
// bridge hands it the raw toggles rather than the allowlist-gated ones the main
// engine computes for itself. "Allow this site" therefore left forced-popup,
// gestureless-navigation and meta-refresh blocking running there anyway.
{
  const t = build({ hostname: 'videosite.com', href: 'https://videosite.com/page', config: { allowlist: ['videosite.com'] } });
  t.open('https://ads1-example.com/x');
  check('T42 allowlisted host may open a popup without a gesture', t.state.opened.length === 1, t.state);
}

{
  const t = build({ hostname: 'sub.videosite.com', href: 'https://sub.videosite.com/page', config: { allowlist: ['videosite.com'] } });
  t.open('https://ads1-example.com/x');
  check('T42b the allowlist covers subdomains', t.state.opened.length === 1, t.state);
}

{
  const t = build({ hostname: 'www.videosite.com', href: 'https://www.videosite.com/page', config: { allowlist: ['www.videosite.com'] } });
  t.open('https://ads1-example.com/x');
  check('T42c www is normalized on both sides', t.state.opened.length === 1, t.state);
}

{
  const t = build({ hostname: 'videosite.com', href: 'https://videosite.com/page', config: { allowlist: ['othersite.com'] } });
  t.open('https://ads1-example.com/x');
  check('T42d an unrelated allowlist entry protects nothing', t.state.opened.length === 0, t.state);
}

{
  // A suffix match must be on a label boundary: notvideosite.com is not videosite.com.
  const t = build({ hostname: 'notvideosite.com', href: 'https://notvideosite.com/page', config: { allowlist: ['videosite.com'] } });
  t.open('https://ads1-example.com/x');
  check('T42e a lookalike host is not allowlisted', t.state.opened.length === 0, t.state);
}

{
  const t = build({ hostname: 'videosite.com', href: 'https://videosite.com/page', config: { allowlist: [] } });
  t.open('https://ads1-example.com/x');
  check('T42f an empty allowlist changes nothing', t.state.opened.length === 0, t.state);
}

// T43: the popunder's "first click anywhere" (pawchive.pw, Clickadu's anti-adblock loader). Its
// document listener spends the first press wherever it lands; a press on plain page -- a section,
// text, empty margin -- does not get the one-popup allowance a press on a control keeps.
const onPage = (props) => Object.assign(makeEl(props), { isConnected: true });
const PAWCHIVE = { hostname: 'pawchive.pw', href: 'https://pawchive.pw/patreon/user/4618037', pathname: '/patreon/user/4618037' };
{
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'section', className: 'site-section site-section--user' }), 219, 160);
  t.open('https://qmyamxdku.in/odtafx?dQ=Fi&zcsd=0');
  check('T43 a press on plain page cannot open a cross-site popup', t.state.opened.length === 0, t.state.opened);
  const e = t.lastEmit();
  check('T43 and the block names why', !!e && e.type === 'blocked_popup' && /empty part of the page/.test(e.detail.why), e);
  t.userClick(onPage({ tag: 'p', text: 'Some post text' }), 300, 300);
  t.open('https://pawchive.pw/patreon/user/4618037/post/1');
  check('T43 the site itself may still open its own page from there', t.state.opened.length === 1, t.state.opened);
}
for (const [name, el] of [
  ['a button', onPage({ tag: 'button', text: 'Open dashboard' })],
  ['a card drawn with a pointer cursor', onPage({ tag: 'div', style: { cursor: 'pointer' } })],
  ['a role=button control', onPage({ tag: 'div', attrs: { role: 'button' } })],
  ['a focusable custom control', onPage({ tag: 'div', attrs: { tabindex: '0' } })],
  ['a custom element', onPage({ tag: 'my-share-card' })],
  ['an app control drawn with the default arrow and unselectable text', onPage({ tag: 'div', text: 'Share', style: { cursor: 'default', userSelect: 'none' } })],
  ['a node the press removed', makeEl({ tag: 'div' })],
]) {
  const t = build();
  t.userClick(el, 50, 50);
  t.open('https://randomapp.com/dash');
  check('T43b a press on ' + name + ' keeps the one-popup allowance', t.state.opened.length === 1, t.state.opened);
}
{
  const t = build();
  t.userClick(onPage({ tag: 'p', text: 'Article text', style: { cursor: 'default' } }), 50, 50);
  t.open('https://randomapp.com/dash');
  check('T43b but selectable page text under a default arrow is still plain page', t.state.opened.length === 0, t.state.opened);
}
{
  const t = build();
  const inner = onPage({ tag: 'button', text: 'Share' });
  const host = onPage({ tag: 'div' });
  t.fire('pointerdown', { target: host, clientX: 50, clientY: 50, composedPath: () => [inner, host] });
  t.open('https://randomapp.com/share');
  check('T43c a control inside a shadow root is judged by what was pressed, not by its host', t.state.opened.length === 1, t.state.opened);
}
{
  const t = build();
  t.fire('pointerdown', { target: onPage({ tag: 'div' }), clientX: 50, clientY: 50, composedPath: () => [onPage({ tag: 'span' })] });
  t.open('https://randomapp.com/dash');
  check('T43c and plain page inside a shadow root is still plain page', t.state.opened.length === 0, t.state.opened);
}
{
  const t = build();
  t.fire('keydown', { key: 'Enter', target: onPage({ tag: 'body' }) });
  t.open('https://randomapp.com/dash');
  check('T43d Enter with nothing focused cannot open a cross-site popup', t.state.opened.length === 0, t.state.opened);
}
{
  const t = build();
  t.fire('keydown', { key: 'Enter', target: onPage({ tag: 'button', text: 'Open' }) });
  t.open('https://randomapp.com/dash');
  check('T43d Enter on a focused button still can', t.state.opened.length === 1, t.state.opened);
}
{
  const t = build({ config: { strictPopupShield: false } });
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  t.open('https://randomapp.com/dash');
  check('T43e with the strict popup shield off, a plain-page press keeps its allowance', t.state.opened.length === 1, t.state.opened);
}

// T44: the auction popup the worker used to close after its tab had opened -- the flash the
// reader could see -- is refused before the tab exists, even from a press on a control.
const auctionUrl = (host, fields, payload) => 'https://' + host + '/odtafx?'
  + Array.from({ length: fields }, (_, i) => 'k' + i + '=' + (i === 7 ? 'p'.repeat(payload) : 'v'.repeat(52))).join('&');
{
  const url = auctionUrl('qmyamxdku.in', 30, 200);
  check('T44 the sample is the observed shape (long query, many fields, one opaque payload)', url.length > 1600);
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'button', text: 'Favorite' }), 50, 50);
  t.open(url);
  check('T44 an ad-auction popup is refused from a press on a control', t.state.opened.length === 0, t.state.opened);
  check('T44 and named as one', /ad-auction popup/.test((t.lastEmit() || { detail: {} }).detail.why), t.lastEmit());
}
{
  const t = build({ config: { strictPopupShield: false } });
  t.userClick(onPage({ tag: 'button', text: 'Open' }), 50, 50);
  t.open(auctionUrl('qmyamxdku.in', 30, 200));
  check('T44b with the strict popup shield off, the worker\'s rule is not applied here either', t.state.opened.length === 1, t.state.opened);
}
{
  /* Kept identical to the worker's copy: one rule, applied before the tab exists and after. */
  const page = /\n  function popupAuctionPayload\(rawTarget\) \{[\s\S]*?\n  \}\n/.exec(SRC)[0];
  const worker = /\nfunction popupAuctionPayload\(rawUrl\) \{[\s\S]*?\n\}\n/.exec(fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'background.js'), 'utf8'))[0];
  const login = (u) => /accounts\.example-idp\.com/.test(String(u));
  const pageFn = vm.runInNewContext(page + ';popupAuctionPayload', { URL, location: { href: 'https://pawchive.pw/' }, federationUrlShape: login });
  const workerFn = vm.runInNewContext(worker + ';popupAuctionPayload', { URL, isLoginCompatibilityUrl: login });
  const samples = [
    auctionUrl('qmyamxdku.in', 30, 200), auctionUrl('qmyamxdku.in', 24, 200), auctionUrl('qmyamxdku.in', 30, 149),
    auctionUrl('accounts.example-idp.com', 30, 200), 'https://qmyamxdku.in/odtafx?a=1', 'ftp://x.example/?' + 'a=b&'.repeat(600),
    'https://q.example/?' + Array.from({ length: 40 }, (_, i) => 'f' + i + '=' + 'x'.repeat(i ? 30 : 400)).join('&'),
  ];
  const verdicts = samples.map((u) => [pageFn(u), workerFn(u)]);
  check('T44c the page and the worker agree on what an auction popup is', verdicts.every(([a, b]) => a === b), verdicts);
  check('T44c and the samples exercise both answers', verdicts.some(([a]) => a) && verdicts.some(([a]) => !a), verdicts);
}

// T44d: a page full of its own links throws the tab at another site by itself. The reader stays, with a notice in the corner.
{
  const PAGE = { hostname: 'www.games.example', href: 'https://www.games.example/', links: 60, browserActivation: false };
  const t = build(PAGE);
  check('T44d a jump nobody pressed for is canceled', t.navigate('https://a1b2.robot-check.example/x/?lp_key=1').defaultPrevented === true);
  const e = t.lastEmit();
  check('T44d and shows the corner notice, not a whole page', !!e && e.type === 'blocked_gestureless_nav' && e.detail.kind === 'forced-jump' && e.detail.silent === true
    && e.detail.url === 'https://a1b2.robot-check.example/x/?lp_key=1', e);
  check('T44d a known ad machine is canceled whatever its path says', build(PAGE).navigate('https://x.vaultlogic.co.in/verify/').defaultPrevented === true);
  const pressed = build(PAGE);
  pressed.userClick(onPage({ tag: 'button', text: 'Shop' }), 50, 50);
  check('T44d a jump right after a press is left to the other guards', pressed.navigate('https://partner.example/offer').defaultPrevented === false);
  const idle = build(Object.assign({ fakeClock: true }, PAGE));
  idle.advanceTime(61000);
  check('T44d a page open for over a minute may sign you out elsewhere', idle.navigate('https://partner.example/bye').defaultPrevented === false);
  check('T44d but not into a known ad machine', idle.navigate('https://x.vaultlogic.co.in/x/').defaultPrevented === true);
  for (const [name, opts, url, extra] of [
    ['a thin page taking you onward', { links: 2 }, 'https://partner.example/offer'],
    ['a leaving page that names the address', { href: 'https://www.games.example/away?to=https%3A%2F%2Fpartner.example%2Foffer' }, 'https://partner.example/offer'],
    ['a page with a plain link there, in case nothing happens', { linkTo: 'https://partner.example/offer' }, 'https://partner.example/offer'],
    ['a press only the browser saw', { browserActivation: true }, 'https://partner.example/offer'],
    ['its own site', {}, 'https://shop.games.example/offer'],
    ['the same brand in another country', {}, 'https://www.games.co.uk/'],
    ['a sign in', {}, 'https://login.partner.example/start'],
    ['a sign in path', {}, 'https://partner.example/sso/start'],
    ['a payment page', {}, 'https://partner.example/checkout/pay'],
    ['a chat invite', {}, 'https://discord.gg/AbCdEf'],
    ['a file', {}, 'https://mirror.partner.example/app-1.2.zip'],
    ['a file host', {}, 'https://dl.partner.example/x1'],
    ['a download page that starts the file itself', { href: 'https://www.games.example/download/thanks', pathname: '/download/thanks' }, 'https://partner.example/x1'],
    ['a link the browser says was pressed', {}, 'https://partner.example/offer', { userInitiated: true }],
    ['a reload or going back', {}, 'https://partner.example/offer', { navigationType: 'traverse' }],
    ['redirect protection switched off', { config: { blockPopupTricks: false } }, 'https://partner.example/offer'],
    ['WardenOne switched off', { config: { enabled: false } }, 'https://partner.example/offer'],
  ]) check('T44d left alone: ' + name, build(Object.assign({}, PAGE, opts)).navigate(url, extra).defaultPrevented === false);
}

// T45: the tab-under (pawchive.pw, 2026-10-15: "it still redirected me and sent me back"). The page
// opens a copy of itself or the pressed post in a new tab and sends THIS tab to an advert from
// script, which the unforgeable Location members never show the hooks; the navigate event does.
const AD_DIRECT = 'https://tsyndicate.com/api/v1/direct/0f3c?pt=1';
const POST = 'https://pawchive.pw/patreon/user/4618037/post/172380567';
const postLink = () => Object.assign(onPage({ tag: 'a', href: POST, attrs: { href: POST }, text: 'MeowWithMe post',
  rect: { left: 200, top: 300, width: 300, height: 200, right: 500, bottom: 500 } }), {});
{
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'section' }), 219, 160);
  const copy = t.open(PAWCHIVE.href);
  check('T45 the copy of the page is a same-site popup, which the popup policy lets through', t.state.opened.length === 1 && copy && copy.__nativeWindow === true);
  const nav = t.navigate(AD_DIRECT);
  check('T45 a tab-under from a press on plain page is canceled', nav.defaultPrevented === true, nav);
  check('T45 and the decoy copy is closed', copy.closed === true, copy);
  const e = t.lastEmit();
  check('T45 and it is reported as a blocked redirect', !!e && e.type === 'blocked_gestureless_nav' && e.detail.kind === 'tab-under' && e.detail.matched === 'tsyndicate.com', e);
}
{
  const t = build(PAWCHIVE);
  t.userClick(postLink(), 300, 400);
  const post = t.open(POST);
  check('T45b a tab-under from a press on a post link is canceled', t.navigate('https://ad-landing.example/offer').defaultPrevented === true);
  check('T45b and the post the reader pressed stays open for them', post && post.closed === false, post);
}
{
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'section' }), 219, 160);
  t.open('https://qmyamxdku.in/odtafx?dQ=Fi');
  check('T45c the popunder is refused first', t.state.opened.length === 0);
  check('T45c and its fallback, sending this tab to the advert instead, is canceled too', t.navigate('https://go.ad-landing.example/pop.go').defaultPrevented === true);
}
for (const [name, setup, destination] of [
  ['a download button that opens an ad and then goes to its file host', (t) => {
    t.userClick(onPage({ tag: 'button', text: 'Download' }), 50, 50);
    t.open('https://randomapp.com/offer');
  }, 'https://files.example-host.net/d/abc'],
  ['a control that names where it goes', (t) => {
    t.userClick(onPage({ tag: 'button', text: 'Mirror 2', attrs: { 'data-link': 'https://mirror-two.example/watch/1' } }), 50, 50);
    t.open(PAWCHIVE.href);
  }, 'https://mirror-two.example/watch/1'],
  ['a sign-in button', (t) => {
    t.userClick(onPage({ tag: 'button', text: 'Sign in' }), 50, 50);
    t.open(PAWCHIVE.href);
  }, 'https://login.example-idp.com/authorize'],
  ['a press on a link to the place the tab goes', (t) => {
    const a = onPage({ tag: 'a', href: 'https://mirror.example/x', attrs: { href: 'https://mirror.example/x' }, text: 'Mirror', rect: { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 } });
    t.userClick(a, 50, 20);
    t.open('https://unrelated-ad.example/x');
  }, 'https://mirror.example/x'],
  ['a cross-site navigation with no popup in sight', (t) => {
    t.userClick(onPage({ tag: 'section' }), 50, 50);
  }, 'https://elsewhere.example/'],
  ['a button that opens another of the site\'s pages, then the site sends the tab on', (t) => {
    t.userClick(onPage({ tag: 'button', text: 'Open receipt' }), 50, 50);
    t.open('https://pawchive.pw/account/receipt/77');
  }, 'https://checkout.example-bank.com/return'],
  ['the site going to its own page', (t) => {
    t.userClick(onPage({ tag: 'section' }), 50, 50);
    t.open(PAWCHIVE.href);
  }, POST],
]) {
  const t = build(PAWCHIVE);
  setup(t);
  check('T45d left alone: ' + name, t.navigate(destination).defaultPrevented === false, t.state);
}
{
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  t.open(PAWCHIVE.href);
  check('T45e a real link press is the reader\'s own navigation', t.navigate(AD_DIRECT, { userInitiated: true }).defaultPrevented === false);
  check('T45e and so is Back', t.navigate(AD_DIRECT, { navigationType: 'traverse' }).defaultPrevented === false);
}
{
  const t = build(Object.assign({ fakeClock: true }, PAWCHIVE));
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  t.open(PAWCHIVE.href);
  t.advanceTime(3500);
  check('T45f a popup from long ago is not evidence for a later navigation', t.navigate(AD_DIRECT).defaultPrevented === false);
}
{
  const t = build(Object.assign({ config: { blockForcedPopups: false } }, PAWCHIVE));
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  t.open(PAWCHIVE.href);
  check('T45g with forced-popup blocking off, the guard stands down', t.navigate(AD_DIRECT).defaultPrevented === false);
}
{
  const t = build(Object.assign({ config: { allowlist: ['pawchive.pw'] } }, PAWCHIVE));
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  t.open(PAWCHIVE.href);
  check('T45g and on a site the reader allowed', t.navigate(AD_DIRECT).defaultPrevented === false);
}

// T46: before the settings arrive. A busy worker (just reloaded, rebuilding its lists) answered the
// page seconds late, and a first click on playmogo inside that window sent the tab to the advert.
{
  const t = build(Object.assign({ deferConfig: true }, PAWCHIVE));
  t.userClick(onPage({ tag: 'section' }), 219, 160);
  const copy = t.open(PAWCHIVE.href);
  check('T46 with no settings yet, a tab-under is still canceled', t.navigate(AD_DIRECT).defaultPrevented === true);
  check('T46 and its copy closed', copy && copy.closed === true, copy);
}
{
  const t = build({ deferConfig: true });
  t.open('https://ads1-example.com/x');
  check('T46b with no settings yet, a popup with no gesture behind it is refused', t.state.opened.length === 0, t.state.opened);
  check('T46b and named as such', /no recent user gesture/.test((t.lastEmit() || { detail: {} }).detail.why), t.lastEmit());
}
for (const [name, el, allowed] of [
  ['a press on a control keeps its one popup', () => onPage({ tag: 'button', text: 'Open dashboard' }), true],
  ['a press on plain page does not', () => onPage({ tag: 'section' }), false],
]) {
  const t = build({ deferConfig: true });
  t.userClick(el(), 50, 50);
  t.open('https://randomapp.com/dash');
  check('T46c with no settings yet the shipped defaults apply: ' + name, (t.state.opened.length === 1) === allowed, t.state.opened);
}
{
  const t = build({ deferConfig: true });
  t.userClick(onPage({ tag: 'button', text: 'Favorite' }), 50, 50);
  t.open(auctionUrl('qmyamxdku.in', 30, 200));
  check('T46c and an ad-auction popup is refused', t.state.opened.length === 0, t.state.opened);
}
{
  /* A frame whose settings never come stops applying the defaults after the grace period, so an
     allowlist entry or off switch is not overridden for good. */
  const t = build({ deferConfig: true, fakeClock: true });
  t.advanceTime(16000);
  t.open('https://ads1-example.com/x');
  check('T46e a frame still without settings after the grace period stands aside again', t.state.opened.length === 1, t.state.opened);
}
for (const [name, settings] of [
  ['the master switch off', { enabled: false }],
  ['forced-popup blocking off', { blockForcedPopups: false }],
  ['the site on the allowlist', { allowlist: ['pawchive.pw'] }],
]) {
  const full = build(Object.assign({ deferConfig: true }, PAWCHIVE));
  full.handshake(settings);
  full.open('https://ads1-example.com/x');
  full.userClick(onPage({ tag: 'section' }), 219, 160);
  full.open(PAWCHIVE.href);
  check('T46d once the settings say ' + name + ', both stand down',
    full.state.opened.length === 2 && full.navigate(AD_DIRECT).defaultPrevented === false, full.state.opened);
  const boot = build(Object.assign({ deferConfig: true }, PAWCHIVE));
  boot.sendBootstrap(Object.assign({ enabled: true, blockForcedPopups: true, strictPopupShield: true, blockPopupTricks: true, allowlist: [] }, settings));
  boot.open('https://ads1-example.com/x');
  check('T46d and so they do when only the bootstrap has said ' + name, boot.state.opened.length === 1, boot.state.opened);
}

// T47: a popup through a link the page never put in the document. Pawchive's Clickadu loader makes
// <a target=_blank href=advert>, leaves it detached, and clicks it on the first press; the click
// never reaches the window, so the click layer never saw it and the worker closed the tab after
// it had flashed open.
const detachedLink = (href, target, extra) => Object.assign(makeEl({ tag: 'a', href, attrs: Object.assign({ href }, target ? { target } : {}), target: target || '' }), { isConnected: false }, extra || {});
{
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'section' }), 219, 160);
  t.scriptClick(detachedLink(auctionUrl('rarvalrh.in', 30, 200), '_blank'));
  check('T47 a detached advert link clicked from a press on plain page does not open', t.state.nativeClicks.length === 0, t.state.nativeClicks.length);
  const e = t.lastEmit();
  check('T47 and is reported as a blocked popup', !!e && e.type === 'blocked_popup' && e.detail.matched === 'rarvalrh.in', e);
}
for (const [name, setup, href, target, opens] of [
  ['an outbound link a button opens this way', (t) => t.userClick(onPage({ tag: 'button', text: 'Open on Patreon' }), 50, 50), 'https://www.patreon.com/meowwithme', '_blank', true],
  ['a link with no gesture behind it', () => {}, 'https://randomapp.com/dash', '_blank', false],
  ['a link from a press on plain page', (t) => t.userClick(onPage({ tag: 'section' }), 50, 50), 'https://randomapp.com/dash', '_blank', false],
  ['a same-tab link, which the navigation guards judge', (t) => t.userClick(onPage({ tag: 'section' }), 50, 50), 'https://randomapp.com/dash', '', true],
  ['a link to the site itself', (t) => t.userClick(onPage({ tag: 'button', text: 'Open' }), 50, 50), PAWCHIVE.href, '_blank', true],
]) {
  const t = build(PAWCHIVE);
  setup(t);
  t.scriptClick(detachedLink(href, target));
  check('T47b ' + (opens ? 'opens: ' : 'refused: ') + name, (t.state.nativeClicks.length === 1) === opens, t.state);
}
{
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  const inDocument = Object.assign(detachedLink('https://randomapp.com/dash', '_blank'), { isConnected: true });
  t.scriptClick(inDocument);
  check('T47c a link in the document is left to the click layer, which sees its click', t.state.nativeClicks.length === 1);
}
{
  const t = build(PAWCHIVE);
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  const result = t.scriptDispatchClick(detachedLink(auctionUrl('rarvalrh.in', 30, 200), '_blank'));
  check('T47d a click dispatched on a detached advert link is refused too', result === false && t.state.nativeDispatches.length === 0, t.state.nativeDispatches);
  t.scriptDispatchClick(onPage({ tag: 'div' }));
  check('T47d and every other dispatch goes through untouched', t.state.nativeDispatches.length === 1);
}
{
  const t = build(Object.assign({ deferConfig: true }, PAWCHIVE));
  t.userClick(onPage({ tag: 'section' }), 219, 160);
  t.scriptClick(detachedLink(auctionUrl('rarvalrh.in', 30, 200), '_blank'));
  check('T47e before the settings arrive, the defaults refuse it as well', t.state.nativeClicks.length === 0);
}
{
  /* A press on a post. The advert's address carries the referring page, as every auction does;
     that is not the reader's link, and used to be enough to let the popup through. */
  const t = build(PAWCHIVE);
  t.userClick(postLink(), 300, 400);
  t.scriptClick(detachedLink('https://rarvalrh.in/odtafx?ref=' + encodeURIComponent(PAWCHIVE.href) + '&z=1', '_blank'));
  check('T47f a popup that only mentions this site is not the post that was pressed', t.state.nativeClicks.length === 0, t.state.nativeClicks.length);
  const u = build(PAWCHIVE);
  u.userClick(postLink(), 300, 400);
  u.scriptClick(detachedLink('https://out.example-redirector.com/go?url=' + encodeURIComponent(POST), '_blank'));
  check('T47f but one that carries the pressed post\'s own address is', u.state.nativeClicks.length === 1, u.state.nativeClicks.length);
}

// T48: a child frame Chrome injects nothing into. PopAds (in Playmogo's player) builds an iframe
// with src="javascript:false", which carries a window.open of its own and no copy of this guard,
// and opens its about:blank pop-out window through it on the player press.
function unguardedChild() {
  const child = { opened: [] };
  child.open = function (u) { child.opened.push(String(u)); return { real: true, closed: false }; };
  return child;
}
{
  const child = unguardedChild();
  const t = build({ hostname: 'playmogo.com', pathname: '/e/gk49gvu4can6', childFrames: [child],
    videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  t.userClick(t.videos[0], 300, 300);
  const pop = child.open('about:blank', '', 'width=1280,height=720,left=4000');
  check('T48 a popunder window opened through an unguarded child frame is refused', child.opened.length === 0, child.opened);
  check('T48 and the player is handed the decoy, open for now, so the ad library does not keep taking presses', !!pop && pop.real !== true && pop.closed === false, pop);
  const e = t.lastEmit();
  check('T48 and it is reported', !!e && e.type === 'blocked_popup', e);
}
{
  const child = unguardedChild();
  const t = build({ childFrames: [child] });
  t.userClick(onPage({ tag: 'button', text: 'Open dashboard' }), 50, 50);
  child.open('https://randomapp.com/dash');
  check('T48b a press on a control keeps its one popup through a child frame too', child.opened.length === 1, child.opened);
}
{
  const child = unguardedChild();
  const own = child.open;
  child.__wardenOneAntiRedirectHardener = '1.0.2';
  const t = build({ childFrames: [child] });
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  check('T48c a child that runs its own guard is left to guard itself', child.open === own);
}
{
  const child = unguardedChild();
  const t = build({ childFrames: [child] });
  t.fire('keydown', { key: 'a', target: onPage({ tag: 'body' }) });
  const own = child.open;
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  child.open('about:blank');
  check('T48d the child is reached at the press, through window.frames', child.open !== own && child.opened.length === 0, child.opened);
}
{
  /* The frame loads a new document: same window handle, a fresh native open. */
  const child = unguardedChild();
  const t = build({ childFrames: [child] });
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  const fresh = [];
  child.open = function (u) { fresh.push(String(u)); return { real: true, closed: false }; };
  t.userClick(onPage({ tag: 'section' }), 50, 50);
  child.open('about:blank');
  check('T48e a child that loaded a new document is guarded again', fresh.length === 0, fresh);
}
{
  /* PopAds' other door: a link made in the helper frame and clicked there. */
  const child = unguardedChild();
  const clicked = [];
  child.HTMLElement = function HTMLElement() {};
  child.HTMLElement.prototype.click = function () { clicked.push(this); };
  child.EventTarget = function EventTarget() {};
  child.EventTarget.prototype.dispatchEvent = function () { clicked.push(this); return true; };
  const t = build({ hostname: 'playmogo.com', pathname: '/e/gk49gvu4can6', childFrames: [child],
    videoRects: [{ left: 100, top: 100, width: 600, height: 400, right: 700, bottom: 500 }] });
  t.userClick(t.videos[0], 300, 300);
  const link = detachedLink('https://ads.example-network.com/pop', '_blank');
  child.HTMLElement.prototype.click.call(link);
  child.EventTarget.prototype.dispatchEvent.call(link, { type: 'click' });
  check('T48f a detached link clicked through an unguarded child realm is refused, both ways', clicked.length === 0, clicked.length);
}

{
  const t = build();
  t.handshake({ enabled: true, detectRedirectChains: true, blockPopupTricks: false, blockForcedPopups: false, strictPopupShield: false, blockGesturelessNav: false });
  t.engineEvent('blocked_redirect_chain', 1);
  t.open('https://videosite.com/another-hop');
  t.open('about:blank');
  t.open('https://external.example/fake');
  check('T49 a signed engine chain stop blocks popup escapes independently of popup settings', t.state.opened.length === 0);
  t.engineEvent('allowed_redirect_chain', 2, { emac: '0'.repeat(64) });
  t.engineEvent('allowed_redirect_chain', 2, { src: 'bridge' });
  t.open('https://external.example/forged-release');
  check('T49b forged releases cannot clear the chain stop', t.state.opened.length === 0);
  t.engineEvent('allowed_redirect_chain', 2);
  t.open('https://external.example/explicit-resume');
  check('T49c a signed explicit resume releases the chain popup stop', t.state.opened.length === 1);
  t.engineEvent('blocked_redirect_chain', 1);
  t.open('https://external.example/replayed-block');
  check('T49d replaying an older engine event cannot change the stop state', t.state.opened.length === 2);
  const changing = t.engineEvent('blocked_redirect_chain', 3, undefined, false);
  let reads = 0;
  Object.defineProperty(changing, 'type', { get() { return ++reads <= 2 ? 'blocked_redirect_chain' : 'allowed_redirect_chain'; } });
  t.deliverEngine(changing);
  t.open('https://external.example/changing-event');
  check('T49h event accessors cannot change a verified block into a release', t.state.opened.length === 2);
}
for (const setting of ['enabled', 'detectRedirectChains']) {
  const t = build();
  t.handshake({ enabled: true, detectRedirectChains: true, blockPopupTricks: false, blockForcedPopups: false, strictPopupShield: false });
  t.engineEvent('blocked_redirect_chain', 1);
  t.handshake({ enabled: true, detectRedirectChains: true, blockPopupTricks: false, blockForcedPopups: false, strictPopupShield: false, [setting]: false });
  t.open('https://external.example/paused');
  check('T49e chain popup enforcement respects disabled ' + setting, t.state.opened.length === 1);
}
{
  const t = build();
  t.handshake({ enabled: true, detectRedirectChains: true, blockPopupTricks: false, blockForcedPopups: false, strictPopupShield: false });
  t.engineEvent('blocked_redirect_chain', 1);
  const link = makeEl({ tag: 'a', attrs: { href: 'https://videosite.com/fake', target: '_blank', download: 'fake.zip' } });
  link.href = link.attrs.href;
  const synthetic = t.fire('click', { target: link, isTrusted: false });
  const native = t.userClick(link);
  check('T49f synthetic same-site download anchors cannot escape the chain stop', synthetic.defaultPrevented);
  check('T49g genuine native destination links remain usable', !native.defaultPrevented);
}

// T50: WardenOne's own link check holds a shortened link's click, then presses the same link again
// from script (x.com bio links through t.co). That replay is the reader's press, nothing more.
{
  const bioLink = (href) => {
    const a = makeEl({ tag: 'a', href, attrs: { href, target: '_blank', rel: 'noopener noreferrer nofollow' }, target: '_blank',
      text: 'github.com', rect: { left: 10, top: 10, right: 110, bottom: 30, width: 100, height: 20 } });
    a.isConnected = true;
    return a;
  };
  const press = (opts) => {
    const t = build(Object.assign({ hostname: 'x.com', href: 'https://x.com/github', browserActivation: true }, opts || {}));
    const a = bioLink('https://t.co/bbJgfyzKzp');
    t.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 20 });
    const first = t.fire('click', { target: a, button: 0, clientX: 50, clientY: 20 });
    return { t, a, first };
  };
  {
    const { t, a, first } = press();
    const replay = t.fire('click', { target: a, isTrusted: false });
    check('T50a the reader\'s own press is let through', first.defaultPrevented === false, first);
    check('T50a the link check\'s replay of that same link opens it', replay.defaultPrevented === false,
      t.state.emits.map((e) => e && e.detail && e.detail.why));
  }
  {
    const { t } = press();
    const other = bioLink('https://t.co/bbJgfyzKzp');
    const forged = t.fire('click', { target: other, isTrusted: false });
    check('T50b a scripted click on any other element is still a page-generated popup', forged.defaultPrevented === true);
  }
  {
    const { t, a } = press();
    a.href = 'https://ads.example/landing';
    a.attrs.href = a.href;
    const swapped = t.fire('click', { target: a, isTrusted: false });
    check('T50c the same element with a new address is not a replay', swapped.defaultPrevented === true);
  }
  {
    /* The same wrapper host with another path: only the address check tells this apart from the press. */
    const { t, a } = press();
    a.href = 'https://t.co/someOtherLink';
    a.attrs.href = a.href;
    const sameHost = t.fire('click', { target: a, isTrusted: false });
    check('T50f a new address on the same host is not a replay either', sameHost.defaultPrevented === true);
  }
  {
    const { t, a } = press({ browserActivation: false });
    const stale = t.fire('click', { target: a, isTrusted: false });
    check('T50d without the browser\'s live click permission the replay is refused', stale.defaultPrevented === true);
  }
  {
    const { t, a } = press({ fakeClock: true });
    t.advanceTime(6000);
    const late = t.fire('click', { target: a, isTrusted: false });
    check('T50e a replay long after the press is refused', late.defaultPrevented === true);
  }
}

// T51: local apps and the home network are not ad servers; a bare public address still is.
{
  const open = (href) => {
    const t = build({ hostname: 'chatgpt.com', href: 'https://chatgpt.com/c/1' });
    const a = makeEl({ tag: 'a', href, attrs: { href, target: '_blank', rel: 'noopener noreferrer' }, target: '_blank',
      text: href, rect: { left: 10, top: 10, right: 210, bottom: 30, width: 200, height: 20 } });
    a.isConnected = true;
    return t.userClick(a, 50, 20).defaultPrevented;
  };
  check('T51a a link to this computer opens (127.0.0.1)', open('http://127.0.0.1:3000/?utm_source=chatgpt.com') === false);
  check('T51b a link to the home router opens', open('http://192.168.1.1/') === false);
  check('T51c a link to a private network server opens', open('http://10.0.0.5:8080/') === false);
  check('T51d a 172.16-31 private address opens', open('http://172.20.1.4/') === false);
  check('T51e a bare public address is still refused', open('http://45.33.32.156/download') === true);
  check('T51f 172.32 is public, not private', open('http://172.32.0.1/') === true);
  check('T51g an ordinary link with utm_campaign tags opens', open('https://blog.example.org/post?utm_source=newsletter&utm_campaign=nov') === false);
  check('T51h an ad hop naming its campaign is still refused', open('https://track.example-media.org/go?zone_id=70849&campaign_id=213781') === true);
}

// T52: a website-controlled "Continue with Google" label never trusts suspicious destinations or extra popups.
{
  const t = build({ hostname: 'sketchy.example', href: 'https://sketchy.example/' });
  const btn = makeEl({ tag: 'button', text: 'Continue with Google', attrs: { 'aria-label': 'Continue with Google' } });
  t.userClick(btn, 40, 20);
  const adPop = t.sandbox.open('https://popads.net/click?aff_id=1', '_blank');
  check('T52a spoofed Continue with Google button still blocks ad popup destination', adPop === null || adPop.closed === true);
  t.userClick(btn, 40, 20);
  const installPop = t.sandbox.open('https://boost-your-browser.com/prelander', '_blank');
  check('T52b spoofed Continue with Google button still blocks fake-install popup destination', installPop === null || installPop.closed === true);
  t.userClick(btn, 40, 20);
  const firstBlank = t.sandbox.open('', '_blank');
  const secondBlank = t.sandbox.open('', '_blank');
  check('T52c staged auth button allows only one blank popup per gesture',
    firstBlank !== null && firstBlank.closed !== true && (secondBlank === null || secondBlank.closed === true));
}

{
  /* Risky app links: a File Explorer search or a Windows app install never opens; other apps do. */
  const SEARCH = 'search-ms:query=invoice&crumb=location:%5C%5Cfiles.example%5Cshare';
  const INSTALL = 'ms-appinstaller:?source=https://files.example/app.msix';
  const told = (t) => t.state.emits.filter((e) => e.type === 'blocked_app_link');
  const link = (href, extra) => Object.assign(makeEl({ tag: 'a', href, attrs: { href } }), { isConnected: true }, extra || {});
  for (const [name, url, kind] of [['search', SEARCH, 'search'], ['older search', 'search:query=x', 'search'],
    ['install', INSTALL, 'install'], ['capital letters', 'SEARCH-MS:query=x', 'search'], ['a hidden tab character', 'sea\trch-ms:query=x', 'search']]) {
    const t = build({ hostname: 'example-news.com' });
    const press = t.userClick(link(url), 50, 50);
    check('T53 a pressed ' + name + ' link is stopped', press.defaultPrevented && press.immediatePropagationStopped);
    check('T53 a page jump to ' + name + ' is stopped', t.navigate(url).defaultPrevented === true);
    check('T53 a new tab for ' + name + ' is stopped', t.open(url) === null && t.state.opened.length === 0);
    check('T53 a link that was never on the page is stopped for ' + name,
      (t.scriptClick(link(url, { isConnected: false })), told(t).length === 4), told(t).length);
    check('T53 the notice says which kind and never carries the address',
      told(t).every((e) => e.detail.kind === kind && !/example|query/.test(JSON.stringify(e.detail))), JSON.stringify(told(t)[0]));
  }
  for (const url of ['zoommtg://zoom.us/join?confno=1', 'discord://-/channels/1', 'steam://run/1', 'mailto:a@b.example', 'tel:123',
    'ms-word:ofe|u|https://files.example/a.docx', 'ms-settings:display', 'https://example-news.com/search-ms:query', '/search?q=search-ms:x', '#search-ms:']) {
    const t = build({ hostname: 'example-news.com' });
    const press = t.userClick(link(url), 50, 50);
    check('T53 left alone: ' + url, !press.defaultPrevented && !t.navigate(url).defaultPrevented && told(t).length === 0);
  }
  for (const [name, config] of [['its own switch', { riskyAppLinks: false }], ['the master switch', { enabled: false }], ['the allowlist', { allowlist: ['example-news.com'] }]]) {
    const t = build({ hostname: 'example-news.com', config });
    check('T53 off with ' + name, !t.userClick(link(SEARCH), 50, 50).defaultPrevented && !t.navigate(SEARCH).defaultPrevented && told(t).length === 0);
  }
  {
    /* "Open anyway" on the notice: one address, once, and only on a signed word from the notice itself. */
    const t = build({ hostname: 'example-news.com', timers: true });
    const made = [];
    t.sandbox.document.createElement = () => { const a = { href: '', click() { made.push(this.href); } }; return a; };
    const sent = () => made.filter((u) => u === SEARCH).length;
    t.userClick(link(SEARCH), 50, 50);
    t.engineEvent('allowed_app_link', 1, { emac: '0'.repeat(64), src: 'deferred' });
    t.engineEvent('allowed_app_link', 1);
    check('T53 a forged Open anyway opens nothing', sent() === 0);
    const signed = (seq) => t.engineEvent('allowed_app_link', seq, null, true, 'deferred');
    signed(1);
    check('T53 Open anyway sends the stopped address on', sent() === 1 && t.navigate(SEARCH).defaultPrevented === false);
    t.runTimers();
    check('T53 and only that once', t.navigate(SEARCH).defaultPrevented === true);
    t.userClick(link(SEARCH), 50, 50);
    signed(1);
    check('T53 a replayed Open anyway opens nothing', sent() === 1);
    const frame = build({ framed: true, hostname: 'ads.example' });
    frame.userClick(link(SEARCH), 50, 50);
    check('T53 a frame never offers it', told(frame)[0].detail.open === false && told(t)[0].detail.open === true);
  }
  const asked = build({ hostname: 'example-news.com' });
  asked.fire('blur');
  check('T53 losing focus for any other reason says nothing', asked.state.emits.every((e) => e.type !== 'warned_app_link'));
  asked.sandbox.document.querySelector = (selector) => (/search-ms:/.test(selector) ? {} : null);
  asked.fire('blur');
  check('T53 a frame already in the HTML gets the warning to choose Cancel', asked.state.emits.filter((e) => e.type === 'warned_app_link').length === 1);
  const framed = build({ framed: true, hostname: 'ads.example' });
  check('T53 a frame is held to the same rule', framed.navigate(SEARCH).defaultPrevented === true);
  check('T53 a jump the browser will not let a page stop is not claimed as stopped',
    framed.navigate(SEARCH, { cancelable: false }).defaultPrevented === false && told(framed).length === 1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

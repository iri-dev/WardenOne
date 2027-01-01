/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/*
 * Page-level and packaging regressions for the dedicated Twitch ad blocker.
 *
 * This suite deliberately executes twitch-adblock.js in a small MAIN-world
 * harness. What the worker does with playlists is in test-twitch-breaks.js,
 * which runs the worker runtime of this module against a pretend Twitch.
 *
 * Run: node tools/test-twitch-adblock.js
 */
'use strict';

const fs = require('fs');
const vm = require('vm');
const auth = require('./lib/wo-auth.js');
/* This suite lifts a region of the engine and runs it in a hand-built sandbox, so it has to be
 * given the helpers the engine declares in its teardown preamble -- a lifted fragment cannot see
 * them otherwise. Only those helpers are supplied, not the whole preamble, so a fragment that
 * reaches for anything else it should not see still fails. */
const { installEngineAmbient } = require('./lib/engine-ambient.js');

const ROOT = process.cwd();
const MODULE_SOURCE = fs.readFileSync('extension/twitch-adblock.js', 'utf8');
const LEGACY_SOURCE = fs.readFileSync('src/content.js', 'utf8');
const LEGACY_RUNTIME = fs.readFileSync('extension/content.min.js', 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function equal(actual, expected, message) {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  assert(left === right, message + '\nexpected: ' + right + '\nactual:   ' + left);
}

class EventTargetHarness {
  constructor() {
    this.listeners = new Map();
  }

  /* Honors { signal } as a browser does. Teardown releases every listener through one abort, so
     a harness that ignored it would keep a released copy listening to settings and hide exactly
     the stale-state failures the replacement tests are there to catch. */
  addEventListener(type, callback, options) {
    const signal = options && typeof options === 'object' ? options.signal : null;
    if (signal && signal.aborted) return;
    const list = this.listeners.get(type) || [];
    list.push(callback);
    this.listeners.set(type, list);
    if (signal) signal.addEventListener('abort', () => this.removeEventListener(type, callback), { once: true });
  }

  removeEventListener(type, callback) {
    const list = this.listeners.get(type);
    if (!list) return;
    const index = list.indexOf(callback);
    if (index >= 0) list.splice(index, 1);
  }

  dispatchEvent(event) {
    const list = this.listeners.get(event && event.type) || [];
    for (const callback of list.slice()) {
      callback.call(this, event);
      if (event && event.immediatePropagationStopped) break;
    }
    return true;
  }
}

class StyleHarness {
  constructor(onMutation) {
    this.values = new Map();
    this.onMutation = typeof onMutation === 'function' ? onMutation : null;
  }

  setProperty(property, value, priority) {
    const entry = { value: String(value), priority: String(priority || '') };
    this.values.set(String(property), entry);
    if (this.onMutation) this.onMutation({ type: 'style-set', property: String(property), ...entry });
  }

  removeProperty(property) {
    const previous = this.getPropertyValue(property);
    this.values.delete(String(property));
    if (this.onMutation) this.onMutation({ type: 'style-remove', property: String(property) });
    return previous;
  }

  getPropertyValue(property) {
    const entry = this.values.get(String(property));
    return entry ? entry.value : '';
  }

  getPropertyPriority(property) {
    const entry = this.values.get(String(property));
    return entry ? entry.priority : '';
  }
}

function harnessTimeRanges(ranges) {
  const list = Array.isArray(ranges) ? ranges : [];
  return {
    length: list.length,
    start(index) { return list[index][0]; },
    end(index) { return list[index][1]; },
  };
}

/* Enough of CSS for the selectors the module uses: lists of tags, classes and attributes, and descendants. */
function matchesCompound(node, compound) {
  const parts = compound.match(/^[a-z][\w-]*|\.[\w-]+|\[[^\]]+\]/gi) || [];
  return parts.join('') === compound && parts.every((part) => {
    if (part[0] === '.') return String(node.getAttribute('class') || '').split(/\s+/).includes(part.slice(1));
    if (part[0] !== '[') return node.tagName === part.toUpperCase();
    const [, name, how, wanted, fold] = /^\[([\w-]+)(?:([*^]?=)"([^"]*)"\s*(i)?)?\]$/.exec(part);
    if (!node.hasAttribute(name)) return false;
    if (!how) return true;
    const [value, search] = [node.getAttribute(name), wanted].map((text) => (fold ? text.toLowerCase() : text));
    return how === '=' ? value === search : how === '*=' ? value.includes(search) : value.startsWith(search);
  });
}

function matchesSelector(node, selector) {
  return selector.split(/,(?![^[]*\])/).some((one) => {
    const chain = one.trim().split(/\s+(?![^[]*\])/);
    if (!matchesCompound(node, chain.pop())) return false;
    let above = node.parentElement;
    while (chain.length && above) {
      if (matchesCompound(above, chain[chain.length - 1])) chain.pop();
      above = above.parentElement;
    }
    return !chain.length;
  });
}

class ElementHarness extends EventTargetHarness {
  constructor(tagName) {
    super();
    this.tagName = String(tagName || 'div').toUpperCase();
    this.attributes = new Map();
    this.children = [];
    this.parentElement = null;
    this.isConnected = false;
    this.style = new StyleHarness();
  }

  appendChild(node) {
    node.parentElement = this;
    node.isConnected = this.isConnected;
    this.children.push(node);
    return node;
  }

  removeChild(node) {
    const index = this.children.indexOf(node);
    if (index < 0) throw new Error('removeChild: the node is not a child of this element');
    this.children.splice(index, 1);
    node.parentElement = null;
    node.isConnected = false;
    return node;
  }

  remove() {
    if (this.parentElement) this.parentElement.removeChild(this);
  }

  setAttribute(name, value) {
    this.attributes.set(String(name), String(value));
  }

  getAttribute(name) {
    const key = String(name);
    return this.attributes.has(key) ? this.attributes.get(key) : null;
  }

  removeAttribute(name) {
    this.attributes.delete(String(name));
  }

  hasAttribute(name) {
    return this.attributes.has(String(name));
  }

  matches(selector) {
    return matchesSelector(this, selector);
  }

  closest(selector) {
    let node = this;
    while (node && !node.matches(selector)) node = node.parentElement;
    return node;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      for (const child of node.children || []) {
        if (child.matches(selector)) matches.push(child);
        visit(child);
      }
    };
    visit(this);
    return matches;
  }
}

function createPageHarness(config, harnessOptions) {
  harnessOptions = harnessOptions || {};
  const sessionValues = harnessOptions.sessionValues || new Map();
  const sessionStorage = {
    getItem(key) {
      key = String(key);
      return sessionValues.has(key) ? sessionValues.get(key) : null;
    },
    setItem(key, value) {
      sessionValues.set(String(key), String(value));
    },
    removeItem(key) {
      sessionValues.delete(String(key));
    },
  };
  const state = {
    fetchCalls: [],
    xhrOpens: [],
    xhrSends: [],
    workerInstances: [],
    workerSourceReads: 0,
    blobSources: new Map(),
    revokedUrls: [],
    timeouts: [],
    intervals: 0,
    mutationObservers: [],
    videos: [],
    streamDisplayAdSignal: !!harnessOptions.streamDisplayAdSignal,
    onLine: true,
    documentHidden: !!harnessOptions.documentHidden,
    now: harnessOptions.now == null ? Date.now() : Number(harnessOptions.now),
  };

  let blobId = 0;
  let timerId = 0;

  class HarnessURL extends URL {}
  HarnessURL.createObjectURL = (blob) => {
    const url = 'blob:wardenone-twitch-' + (++blobId);
    state.blobSources.set(url, String(blob && blob.source || ''));
    return url;
  };
  HarnessURL.revokeObjectURL = (url) => state.revokedUrls.push(String(url));

  class HarnessBlob {
    constructor(parts, options) {
      this.source = (parts || []).map(String).join('');
      this.type = options && options.type || '';
    }
  }

  class NativeWorker extends EventTargetHarness {
    constructor(url, options) {
      super();
      this.url = String(url);
      this.options = options;
      this.messages = [];
      this.terminateCalls = 0;
      this.terminated = false;
      state.workerInstances.push(this);
    }

    postMessage(message) {
      this.messages.push(message);
    }

    terminate() {
      this.terminateCalls++;
      this.terminated = true;
    }
  }

  class HarnessXHR {
    open(method, url, async) {
      this.method = method;
      this.url = String(url);
      this.async = async;
      state.xhrOpens.push({
        xhr: this,
        method: String(method),
        url: this.url,
        async: async,
        args: Array.from(arguments),
      });
    }

    overrideMimeType() {}

    send(body) {
      state.xhrSends.push({ xhr: this, method: this.method, url: this.url, async: this.async, body: body });
      if (/^blob:/i.test(String(this.url || ''))) {
        state.workerSourceReads++;
        if (harnessOptions.workerSourceThrows) throw new Error('fixture worker source read failed');
        this.responseText = Object.prototype.hasOwnProperty.call(harnessOptions, 'workerSource')
          ? String(harnessOptions.workerSource || '')
          : 'self.__wardenOneOriginalWorkerRan = true;';
        return;
      }
      this.responseText = Object.prototype.hasOwnProperty.call(harnessOptions, 'xhrResponse')
        ? String(harnessOptions.xhrResponse || '')
        : 'native xhr response';
    }
  }

  class HarnessVideoElement extends ElementHarness {
    constructor(options) {
      super('video');
      options = options || {};
      this.operations = [];
      this.style = new StyleHarness((operation) => this.operations.push(operation));
      this.currentSrc = String(options.currentSrc || '');
      this.paused = options.paused === true;
      this.readyState = options.readyState == null ? 4 : Number(options.readyState);
      this.error = options.error || null;
      this.defaultMuted = !!options.defaultMuted;
      this.muted = !!options.muted;
      this.volume = options.volume == null ? 1 : Number(options.volume);
      this.pauseCalls = 0;
      this.playCalls = 0;
      // Live-timeline surface. Seeks written by the module are recorded
      // separately from playback the fixture models, so a test can tell the two
      // apart; playTo() moves the playhead the way normal playback would.
      this.seeks = [];
      this._currentTime = options.currentTime == null ? 0 : Number(options.currentTime);
      this.duration = options.duration == null ? Infinity : Number(options.duration);
      this.playbackRate = options.playbackRate == null ? 1 : Number(options.playbackRate);
      this.seeking = options.seeking === true;
      this.ended = options.ended === true;
      this.ranges = Array.isArray(options.ranges) ? options.ranges.map((range) => range.slice()) : [];
      if (options.src != null) this.setAttribute('src', options.src);
      if (options.label != null) this.setAttribute('aria-label', options.label);
      for (const [property, entry] of Object.entries(options.style || {})) {
        const value = entry && typeof entry === 'object' ? entry.value : entry;
        const priority = entry && typeof entry === 'object' ? entry.priority : '';
        this.style.setProperty(property, value, priority);
      }
      this.operations.length = 0;
    }

    get defaultMuted() {
      return this._defaultMuted;
    }

    set defaultMuted(value) {
      this._defaultMuted = !!value;
      if (this.operations) this.operations.push({ type: 'defaultMuted', value: this._defaultMuted });
    }

    get muted() {
      return this._muted;
    }

    set muted(value) {
      this._muted = !!value;
      if (this.operations) this.operations.push({ type: 'muted', value: this._muted });
    }

    get volume() {
      return this._volume;
    }

    set volume(value) {
      this._volume = Number(value);
      if (this.operations) this.operations.push({ type: 'volume', value: this._volume });
    }

    setAttribute(name, value) {
      super.setAttribute(name, value);
      if (this.operations) this.operations.push({ type: 'attribute-set', name: String(name), value: String(value) });
    }

    removeAttribute(name) {
      super.removeAttribute(name);
      if (this.operations) this.operations.push({ type: 'attribute-remove', name: String(name) });
    }

    pause() {
      this.pauseCalls++;
      this.paused = true;
      this.operations.push({ type: 'pause' });
    }

    play() {
      this.playCalls++;
      this.paused = false;
      this.operations.push({ type: 'play' });
      return Promise.resolve();
    }

    get currentTime() {
      return this._currentTime;
    }

    set currentTime(value) {
      this._currentTime = Number(value);
      if (this.seeks) this.seeks.push(Number(value));
    }

    get buffered() {
      return harnessTimeRanges(this.ranges);
    }

    get seekable() {
      return harnessTimeRanges(this.ranges);
    }

    playTo(current, bufferedEnd) {
      this._currentTime = Number(current);
      this.ranges = [[0, Number(bufferedEnd)]];
    }
  }

  class HarnessMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.observeCalls = [];
      this.disconnected = false;
      state.mutationObservers.push(this);
    }

    observe(target, options) {
      this.observeCalls.push({ target, options });
      this.disconnected = false;
    }

    disconnect() {
      this.disconnected = true;
    }

    trigger(records) {
      if (!this.disconnected) this.callback(records || []);
    }
  }

  const document = new EventTargetHarness();
  document.readyState = 'loading';
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get() { return state.documentHidden; },
  });
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get() { return state.documentHidden ? 'hidden' : 'visible'; },
  });
  Object.defineProperty(document, 'webkitHidden', {
    configurable: true,
    get() { return state.documentHidden; },
  });
  const root = new ElementHarness('html');
  root.getElementsByTagName = () => [];
  root.isConnected = true;
  /* rootless starts the module before the document has a root, as at the earliest document_start;
     attachRoot() then supplies it. */
  const attachRoot = () => {
    document.head = root;
    document.documentElement = root;
  };
  if (harnessOptions.rootless) {
    document.head = null;
    document.documentElement = null;
  } else {
    attachRoot();
  }
  document.createElement = (tagName) => {
    const node = new ElementHarness(tagName);
    node.id = '';
    node.textContent = '';
    node.disabled = false;
    return node;
  };
  document.querySelectorAll = (selector) => {
    if (/stream-display-ad|vertical-video-ad|sda-wrapper|ad-banner-default-container|ad-banner-top|tw-ad-label|tw-ad-countdown/i.test(selector)) {
      return state.streamDisplayAdSignal ? [root] : [];
    }
    if (selector === 'video' || selector.includes('video')) {
      return state.videos.filter((video) => video.isConnected &&
        (selector === 'video' || video.inPlayer === true));
    }
    return root.querySelectorAll(selector);
  };
  document.querySelector = (selector) => document.querySelectorAll(selector)[0] || null;

  const window = new EventTargetHarness();
  window.top = window;
  window.location = {
    hostname: 'www.twitch.tv',
    pathname: '/fixturechannel',
    href: 'https://www.twitch.tv/fixturechannel',
  };
  window.__WO_CONFIG__ = Object.assign({ enabled: true, twitchAdBlock: true, __configReady: true }, config || {});
  window.sessionStorage = sessionStorage;
  window.Worker = NativeWorker;
  if (typeof harnessOptions.configureWindow === 'function') {
    harnessOptions.configureWindow(window, state);
  }

  async function nativeFetch(input, init) {
    state.fetchCalls.push({ input: input, init: init });
    if (typeof harnessOptions.nativeFetch === 'function') {
      return harnessOptions.nativeFetch(input, init, state);
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  }
  window.fetch = nativeFetch;

  const NativeDate = Date;
  const HarnessDate = harnessOptions.fakeClock ? class HarnessDate extends NativeDate {
    constructor(...args) {
      super(...(args.length ? args : [state.now]));
    }

    static now() {
      return state.now;
    }
  } : NativeDate;

  const sandbox = {
    window: window,
    document: document,
    location: window.location,
    URL: HarnessURL,
    Blob: HarnessBlob,
    XMLHttpRequest: HarnessXHR,
    Headers,
    Request,
    Response,
    AbortController,
    AbortSignal,
    navigator: { get onLine() { return state.onLine; } },
    sessionStorage,
    Date: HarnessDate,
    setTimeout(callback, ms) {
      const id = ++timerId;
      const delay = Number(ms) || 0;
      state.timeouts.push({ id: id, callback: callback, ms: delay, due: state.now + delay,
        cleared: false, fired: false });
      return id;
    },
    clearTimeout(id) {
      const timer = state.timeouts.find((entry) => entry.id === id);
      if (timer) timer.cleared = true;
    },
    setInterval() {
      state.intervals++;
      throw new Error('dedicated Twitch module installed a polling interval');
    },
    Element: ElementHarness,
    HTMLVideoElement: HarnessVideoElement,
    MutationObserver: HarnessMutationObserver,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    console,
  };

  const natives = {
    fetch: nativeFetch,
    xhrOpen: HarnessXHR.prototype.open,
    workerDescriptor: Object.getOwnPropertyDescriptor(window, 'Worker'),
  };

  const authKey = auth.newKey();
  const authToken = 'twitch-fixture';
  const signer = new auth.Signer(authKey);
  const sendConfig = (patch) => window.dispatchEvent({ type: 'message', source: window,
    data: auth.configMessage(signer, authToken, patch) });
  document.addEventListener('wo-bridge-replay', () => {
    document.dispatchEvent({ type: 'wo-key', detail: { token: authToken, key: authKey } });
    if (window.__WO_CONFIG__.__configReady !== false) sendConfig(window.__WO_CONFIG__);
  });
  vm.createContext(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(harnessOptions.moduleSource || MODULE_SOURCE, sandbox, { filename: 'twitch-adblock.js' });
  return {
    sandbox,
    window,
    document,
    sendConfig,
    authToken,
    signer,
    state,
    natives,
    NativeWorker,
    root,
    attachRoot,
    createVideo(options) {
      const video = new HarnessVideoElement(options);
      video.inPlayer = !!(options && options.inPlayer);
      video.isConnected = !options || options.connected !== false;
      state.videos.push(video);
      return video;
    },
    addSource(video, src) {
      const source = new ElementHarness('source');
      source.setAttribute('src', src);
      video.appendChild(source);
      return source;
    },
    fireMedia(type, video) {
      document.dispatchEvent({ type, target: video });
    },
    setStreamDisplayAdSignal(value) {
      state.streamDisplayAdSignal = !!value;
    },
    setDocumentHidden(value, eventName) {
      state.documentHidden = !!value;
      const event = {
        type: eventName || 'visibilitychange',
        defaultPrevented: false,
        propagationStopped: false,
        immediatePropagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; },
        stopImmediatePropagation() { this.immediatePropagationStopped = true; },
      };
      document.dispatchEvent(event);
      return event;
    },
    advance(ms) {
      state.now += Number(ms) || 0;
      while (true) {
        const timer = state.timeouts
          .filter((entry) => !entry.cleared && !entry.fired && entry.due <= state.now)
          .sort((left, right) => left.due - right.due || left.id - right.id)[0];
        if (!timer) break;
        timer.fired = true;
        timer.callback();
      }
    },
  };
}

function executeWorkerWrapper(source, queuedMessages, nativeFetch) {
  const listeners = [];
  const state = { calls: [], messages: [] };
  const workerGlobal = {
    async fetch(input, init) {
      const url = typeof input === 'string' ? input : String(input && input.url || input || '');
      state.calls.push({ url, init });
      return nativeFetch(url, init, state);
    },
    addEventListener(type, callback) {
      if (type === 'message') listeners.push(callback);
    },
    postMessage(message) {
      state.messages.push(message);
    },
  };
  const sandbox = {
    self: workerGlobal,
    URL,
    Response,
    Headers,
    Request,
    AbortController,
    Map,
    Set,
    Date,
    Math,
    Promise,
    Error,
    console,
    setTimeout,
    clearTimeout,
  };
  vm.createContext(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(String(source || ''), sandbox, { filename: 'wrapped-twitch-worker.js' });
  const post = (message) => {
    const event = { data: message };
    for (const listener of listeners.slice()) listener(event);
  };
  for (const message of queuedMessages || []) post(message);
  return { fetch: workerGlobal.fetch, state, post };
}

function createWorkerFetchHarness(nativeFetch, enabled) {
  const page = createPageHarness();
  const worker = new page.window.Worker('blob:https://www.twitch.tv/worker-fetch-ads-fixture');
  const wrapper = page.state.blobSources.get(worker.url) || '';
  assert(wrapper, 'FetchAds worker fixture was not wrapped');
  const queuedMessages = enabled === false ? [{
    __woTwitchAdblock: page.window.__wardenOneTwitchAdblockReady,
    type: 'config',
    enabled: false,
  }] : [];
  return executeWorkerWrapper(wrapper, queuedMessages, nativeFetch);
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function fetchAdsOperation(kind) {
  return {
    operationName: 'FetchAdsService_FetchAds',
    variables: {
      input: {
        playerContext: { contentType: 'LIVE', playerType: 'site' },
        rollType: kind || 'PREROLL',
      },
    },
  };
}

function playbackTokenOperation(playerType, platform, retained) {
  return {
    operationName: 'PlaybackAccessToken',
    variables: {
      isLive: true,
      login: 'fixturechannel',
      isVod: false,
      vodID: '',
      playerType: playerType,
      platform: platform,
      retained: retained || 'yes',
    },
    extensions: { persistedQuery: { version: 1, sha256Hash: 'captured-token-hash' } },
  };
}

function deniedPlaybackToken() {
  return { data: { streamPlaybackAccessToken: null, videoPlaybackAccessToken: null } };
}

function mixedPipFailureBody() {
  return JSON.stringify([
    { operationName: 'ChannelShell', variables: { login: 'fixturechannel' } },
    playbackTokenOperation('picture-by-picture', 'web', 'pip'),
    playbackTokenOperation('site', 'android', 'ordinary'),
  ]);
}

function assertMixedPipSubsetDispatchedOnce(harness, label) {
  assert(harness.state.fetchCalls.length === 1,
    label + ' replayed the already-dispatched mixed-token subset');
  const call = harness.state.fetchCalls[0];
  const forwarded = JSON.parse(call.init && call.init.body || 'null');
  assert(Array.isArray(forwarded) && forwarded.length === 2,
    label + ' did not dispatch exactly the non-PiP subset');
  assert(forwarded.every((entry) =>
    !/picture-by-picture/i.test(String(entry && entry.variables && entry.variables.playerType || ''))),
  label + ' leaked a PiP token onto the native request');
}

function videoAdDeclineOperation() {
  return {
    operationName: 'VideoAdRequestDecline',
    variables: {
      context: {
        adSessionID: 'fixture-ad-session',
        playerContext: { playerType: 'site', contentType: 'LIVE' },
        rollType: 'PREROLL',
        adFormat: 'STANDARD_VIDEO',
      },
    },
  };
}

function nativeVideoAdDecline(id) {
  return {
    data: {
      adContext: {
        id: id,
        radToken: 'native-rad-token-' + id,
        declineState: { reason: 'reason_native', shouldDecline: false },
      },
    },
  };
}

function gqlJson(value) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function fetchedVideoAd(id) {
  return {
    data: {
      fetchAds: {
        requestID: 'request-' + id,
        ads: {
          __typename: 'FetchedVideoAd',
          format: 'STANDARD_VIDEO',
          vast: '<VAST version="3.0"><Ad id="' + id + '"><InLine/></Ad></VAST>',
        },
      },
    },
  };
}

function fetchedDisplayAd(id) {
  return {
    data: {
      fetchAds: {
        requestID: 'request-' + id,
        ads: {
          __typename: 'FetchedDisplayAd',
          ads: [{
            id: id,
            format: 'SQUEEZEBACK',
            html: '<iframe src="https://ads.example/' + id + '"></iframe>',
            impressionURL: 'https://ads.example/impression/' + id,
          }],
        },
      },
    },
  };
}

function assertFetchAdsNoFill(value, label) {
  const data = value && value.data;
  assert(data && Object.prototype.hasOwnProperty.call(data, 'fetchAds'),
    label + ' did not return a GraphQL FetchAds result');
  const fetchAds = data.fetchAds;
  const noFill = fetchAds === null || (fetchAds &&
    Object.prototype.hasOwnProperty.call(fetchAds, 'ads') && fetchAds.ads === null);
  assert(noFill, label + ' did not replace the creative with GraphQL-safe no-fill');
  const encoded = JSON.stringify(value);
  assert(!/<VAST|FetchedVideoAd|FetchedDisplayAd|<iframe|impressionURL/i.test(encoded),
    label + ' still exposed executable ad creative data');
}

function assertVideoAdDecline(value, label) {
  const context = value && value.data && value.data.adContext;
  assert(context && typeof context.id === 'string' && context.id,
    label + ' did not return an adContext id');
  assert(context.radToken === null, label + ' did not clear the RAD token');
  equal(context.declineState, { reason: 'reason_ratelimit', shouldDecline: true },
    label + ' returned the wrong decline state');
}

function videoPresentation(video) {
  const styles = {};
  for (const property of ['display', 'visibility', 'pointer-events']) {
    styles[property] = {
      value: video.style.getPropertyValue(property),
      priority: video.style.getPropertyPriority(property),
    };
  }
  return {
    styles,
    defaultMuted: video.defaultMuted,
    muted: video.muted,
    volume: video.volume,
    guardAttribute: video.getAttribute('data-wo-twitch-independent-ad'),
  };
}

function assertGuarded(video, label) {
  for (const [property, value] of [
    ['display', 'none'],
    ['visibility', 'hidden'],
    ['pointer-events', 'none'],
  ]) {
    assert(video.style.getPropertyValue(property) === value, label + ' did not set ' + property);
    assert(video.style.getPropertyPriority(property) === 'important',
      label + ' did not make ' + property + ' important');
  }
  assert(video.defaultMuted === true, label + ' did not set defaultMuted');
  assert(video.muted === true, label + ' did not mute');
  assert(video.volume === 0, label + ' did not zero volume');
  assert(video.getAttribute('data-wo-twitch-independent-ad') === 'true',
    label + ' omitted the guard marker attribute');
}

function assertDetachedCleanup(video, original, label) {
  assert(video.pauseCalls === 1, label + ' did not pause the detached ad exactly once');
  assert(video.operations.length > 1 && video.operations[0].type === 'pause',
    label + ' restored presentation state before pausing detached media');
  equal(videoPresentation(video), original, label + ' did not restore exact original presentation state');
  assert(video.style.getPropertyValue('display') !== 'none' &&
    video.style.getPropertyValue('visibility') !== 'hidden',
  label + ' left reused media hidden');
  assert(video.muted === original.muted && video.defaultMuted === original.defaultMuted &&
    video.volume === original.volume,
  label + ' left reused media silent');
}

test('manifest injects the dedicated Twitch module in MAIN at document_start', () => {
  const entries = (MANIFEST.content_scripts || []).filter((entry) =>
    Array.isArray(entry.js) && entry.js.includes('twitch-adblock.js'));
  assert(entries.length === 1, 'manifest must have exactly one twitch-adblock.js content-script entry');
  const entry = entries[0];
  assert((entry.matches || []).includes('*://*.twitch.tv/*'), 'Twitch manifest match is missing');
  assert(entry.run_at === 'document_start', 'Twitch module must run at document_start');
  assert(entry.all_frames === true, 'Twitch module must be injected with all_frames');
  assert(entry.world === 'MAIN', 'Twitch module must run in the MAIN world');
  assert(entry.match_origin_as_fallback === true, 'Twitch module must cover Twitch-origin fallback frames');
});

test('the shared engine does not carry a second Twitch worker or watchdog', () => {
  const legacyHook = /\b(?:installTwitchHook|__woTwDisplayGuard|__woTwWatch)\b/;
  assert(!legacyHook.test(LEGACY_SOURCE) && !legacyHook.test(LEGACY_RUNTIME),
    'the shared page engine contains a legacy Twitch hook or watchdog');
  assert(MODULE_SOURCE.includes('function twitchWorkerRuntime('),
    'dedicated module no longer contains the current worker runtime');
  assert(!MODULE_SOURCE.includes('__woTwWatch') && !MODULE_SOURCE.includes('installTwitchHook'),
    'dedicated module accidentally reintroduced a legacy Twitch hook/watchdog');
});

const OWN_LOGIN = {
  'Client-ID': 'captured-client-id',
  'X-Device-Id': 'captured-device-id',
  'Client-Version': 'captured-client-version',
  'Client-Session-Id': 'captured-session-id',
  'Client-Integrity': 'captured-integrity',
  Authorization: 'OAuth captured-authorization',
};

/* The page sends the viewer's own questions with these; the module may only look at them. */
async function askAsSignedInViewer(harness, headers) {
  const init = { method: 'POST', headers: Object.assign({}, OWN_LOGIN, headers), body: '[\n  ' +
    JSON.stringify({ operationName: 'ChannelShell', variables: { login: 'fixturechannel' } }) + ',\n  ' +
    JSON.stringify(playbackTokenOperation('site', 'android')) + '\n]' };
  await harness.window.fetch('https://gql.twitch.tv/gql', init);
  return init;
}

/* The player's worker asks its page for a token in the viewer's name, and gets this answer. */
async function askPageForToken(harness, worker, question) {
  const id = question.id || 1;
  worker.dispatchEvent({
    type: 'message',
    data: Object.assign({ __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady, type: 'token', id: id,
      login: 'fixturechannel', playerType: 'site', platform: 'android' }, question),
    stopImmediatePropagation() {},
  });
  for (let round = 0; round < 6; round++) await new Promise((resolve) => setImmediate(resolve));
  return worker.messages.filter((message) => message && message.type === 'token' && message.id === id).pop();
}

test('the viewer\'s own stream question is left alone and nothing of their login reaches the worker', async () => {
  const harness = createPageHarness();
  const init = await askAsSignedInViewer(harness);
  const body = init.body;
  assert(harness.state.fetchCalls.length === 1, 'page GQL hook made extra requests');
  assert(harness.state.fetchCalls[0].init === init && init.body === body, 'the viewer\'s own token question was changed');

  const worker = new harness.window.Worker('blob:https://www.twitch.tv/fixture-player-worker');
  const wrapper = harness.state.blobSources.get(worker.url) || '';
  assert(wrapper, 'Twitch worker was not wrapped');
  announceWorkerReady(worker, harness.window.__wardenOneTwitchAdblockReady);
  const known = wrapper + JSON.stringify(worker.messages);
  for (const secret of Object.values(OWN_LOGIN)) assert(!known.includes(secret), 'the worker was told ' + secret);
});

test('a token in the viewer\'s name is asked for at Twitch alone, and only the token reaches the worker', async () => {
  const harness = createPageHarness(null, {
    nativeFetch: () => gqlJson({ data: { streamPlaybackAccessToken: { value: 'token-value', signature: 'token-signature', extra: 'no' } } }),
  });
  await askAsSignedInViewer(harness, { 'X-Not-Ours': 'other' });
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/own-token-worker');
  for (const [playerType, platform] of [['site', 'android'], ['picture-by-picture', 'web'], ['autoplay', 'android']]) {
    const before = harness.state.fetchCalls.length;
    const answer = await askPageForToken(harness, worker, { id: playerType, playerType, platform });
    equal(harness.state.fetchCalls.length, before + 1, playerType + ' was not asked for exactly once');
    const { input, init } = harness.state.fetchCalls.at(-1);
    equal([input, init.method, init.credentials], ['https://gql.twitch.tv/gql', 'POST', 'omit'], 'the question went out differently');
    equal(init.headers, Object.assign({ 'Content-Type': 'application/json' },
      Object.fromEntries(['Client-ID', 'X-Device-Id', 'Client-Version', 'Client-Session-Id', 'Client-Integrity', 'Authorization']
        .sort().map((name) => [name, OWN_LOGIN[name]]))), 'the question carried other headers than Twitch\'s own');
    equal(JSON.parse(init.body).variables, { login: 'fixturechannel', playerType, platform }, 'the question asked for something else');
    equal([answer.signedIn, answer.token], [true, { value: 'token-value', signature: 'token-signature' }], 'the worker got a different answer');
  }
});

test('no token in the viewer\'s name for other kinds, odd names, signed out viewers or a switched off ad blocker', async () => {
  const harness = createPageHarness(null, {
    nativeFetch: () => gqlJson({ data: { streamPlaybackAccessToken: { value: 'v', signature: 's' } } }),
  });
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/refused-token-worker');
  await harness.window.fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'anyone' }, body: '{}' });
  equal(await askPageForToken(harness, worker, { id: 'signed out' }).then((answer) => [answer.signedIn, answer.token]), [false, null],
    'a signed out viewer got a token');
  await askAsSignedInViewer(harness);
  const asked = harness.state.fetchCalls.length;
  for (const question of [{ id: 'a', playerType: 'embed' }, { id: 'b', platform: 'ios' }, { id: 'c', login: 'a/b' }, { id: 'd', login: '' },
    { id: 'e', login: 'x'.repeat(26) }]) {
    equal((await askPageForToken(harness, worker, question)).token, null, 'a token was given for ' + JSON.stringify(question));
  }
  setTwitchConfig(harness, { twitchAdBlock: false });
  equal((await askPageForToken(harness, worker, { id: 'off' })).token, null, 'a token was given with the ad blocker off');
  equal(harness.state.fetchCalls.length, asked, 'a refused token was asked for at Twitch');
});

test('a token question that Twitch does not answer ends in no token', async () => {
  for (const nativeFetch of [() => { throw new Error('offline'); }, () => new Response('nope', { status: 503 }), () => gqlJson({ data: {} }),
    () => gqlJson({ errors: [{ message: 'failed' }], data: { streamPlaybackAccessToken: null } })]) {
    let signedIn = false;
    const harness = createPageHarness(null, { nativeFetch: (...args) => (signedIn ? nativeFetch(...args) : gqlJson([])) });
    await askAsSignedInViewer(harness);
    signedIn = true;
    const worker = new harness.window.Worker('blob:https://www.twitch.tv/failed-token-worker');
    equal(await askPageForToken(harness, worker, {}).then((answer) => [answer.signedIn, answer.token]), [true, null],
      'a failed question did not end in no token');
  }
});

test('embed, preview, and off-channel tokens remain byte-for-byte native', async () => {
  const offChannel = playbackTokenOperation('site', 'android', 'off-channel');
  offChannel.variables.login = 'previewchannel';
  const cases = [
    ['embed', playbackTokenOperation('embed', 'android', 'embed')],
    ['preview', playbackTokenOperation('preview', 'android', 'preview')],
    ['off-channel', offChannel],
  ];
  for (const [label, operation] of cases) {
    const harness = createPageHarness();
    const body = JSON.stringify(operation);
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fixture-Header': label },
      body,
    };
    await harness.window.fetch('https://gql.twitch.tv/gql', init);
    assert(harness.state.fetchCalls.length === 1,
      label + ' token was swallowed or replayed');
    const forwarded = harness.state.fetchCalls[0];
    assert(forwarded.init === init && forwarded.init.body === body,
      label + ' token was rewritten instead of passing through byte-for-byte');
    assert(new Headers(forwarded.init.headers).get('X-Fixture-Header') === label,
      label + ' token lost caller headers');
  }
});

test('all picture-by-picture token requests settle locally with matching response shape', async () => {
  const harness = createPageHarness();
  const singleBody = JSON.stringify(playbackTokenOperation('picture-by-picture', 'web'));
  const singleInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Fixture-Header': 'single' },
    body: singleBody,
  };
  const singleResponse = await harness.window.fetch('https://gql.twitch.tv/gql', singleInit);
  equal(await singleResponse.json(), deniedPlaybackToken(),
    'single picture-by-picture token did not return a local null token');
  assert(singleInit.body === singleBody, 'single picture-by-picture handling mutated caller init');
  assert(harness.state.fetchCalls.length === 0,
    'single picture-by-picture token reached the native network');

  const batchBody = JSON.stringify([
    playbackTokenOperation('picture-by-picture', 'web', 'first'),
    playbackTokenOperation('Picture-By-Picture', 'android', 'second'),
  ]);
  const request = new Request('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Fixture-Header': 'batch' },
    body: batchBody,
  });
  const batchResponse = await harness.window.fetch(request);
  equal(await batchResponse.json(), [deniedPlaybackToken(), deniedPlaybackToken()],
    'all-picture-by-picture batch did not preserve its array shape');
  assert(request.bodyUsed === false,
    'local all-picture-by-picture handling consumed the caller-owned Request body');
  assert(request.headers.get('X-Fixture-Header') === 'batch',
    'local all-picture-by-picture handling changed caller Request headers');
  assert(harness.state.fetchCalls.length === 0,
    'all-picture-by-picture Request reached the native network');
});

test('mixed picture-by-picture token batches preserve order and Request semantics', async () => {
  const channelResult = { data: { channelShell: { login: 'fixturechannel' } } };
  const ordinaryTokenResult = {
    data: { streamPlaybackAccessToken: { value: 'ordinary-token', signature: 'ordinary-signature' } },
  };
  const identityResult = { data: { connectAdIdentity: { opaqueIdentity: 'fixture-identity' } } };
  let nativeBody = '';
  const harness = createPageHarness(null, {
    async nativeFetch(input, init) {
      nativeBody = input instanceof Request ? await input.clone().text() : String(init && init.body || '');
      return new Response(JSON.stringify([channelResult, ordinaryTokenResult, identityResult]), {
        status: 200,
        statusText: 'Fixture OK',
        headers: { 'content-type': 'application/json', 'x-fixture-response': 'preserved' },
      });
    },
  });
  const unrelatedBefore = { operationName: 'ChannelShell', variables: { login: 'fixturechannel' } };
  const pipToken = playbackTokenOperation('picture-by-picture', 'web', 'pip');
  const ordinaryToken = playbackTokenOperation('site', 'android', 'ordinary');
  const unrelatedAfter = {
    operationName: 'ConnectAdIdentityMutation',
    variables: { opaqueIdentity: 'fixture' },
  };
  const originalBatch = [unrelatedBefore, pipToken, ordinaryToken, unrelatedAfter];
  const originalBody = JSON.stringify(originalBatch);
  const controller = new AbortController();
  const request = new Request('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Fixture-Header': 'preserve-me' },
    body: originalBody,
    signal: controller.signal,
  });

  const response = await harness.window.fetch(request);
  assert(request.bodyUsed === false, 'mixed-token handling consumed the caller-owned Request body');
  assert(harness.state.fetchCalls.length === 1,
    'mixed-token handling duplicated or swallowed the native batch');
  const forwarded = harness.state.fetchCalls[0];
  assert(forwarded.input instanceof Request && forwarded.input !== request,
    'mixed-token handling did not use a replacement Request for the rewritten body');
  assert(forwarded.init === undefined, 'mixed-token handling invented a caller init object');
  assert(forwarded.input.method === 'POST' && forwarded.input.url === request.url,
    'mixed-token handling changed Request method or URL');
  assert(forwarded.input.headers.get('X-Fixture-Header') === 'preserve-me',
    'mixed-token handling changed Request headers');
  assert(forwarded.input.signal.aborted === false,
    'mixed-token handling started with an aborted forwarded Request');
  controller.abort();
  assert(forwarded.input.signal.aborted === true,
    'mixed-token handling did not retain caller abort semantics');

  const forwardedBatch = JSON.parse(nativeBody);
  assert(Array.isArray(forwardedBatch) && forwardedBatch.length === 3,
    'mixed-token handling sent the wrong batch shape to Twitch');
  equal(forwardedBatch[0], unrelatedBefore,
    'mixed-token handling changed the entry before the denied token');
  assert(forwardedBatch.every((entry) =>
    !/picture-by-picture/i.test(String(entry && entry.variables && entry.variables.playerType || ''))),
  'picture-by-picture token was forwarded to Twitch');
  equal(forwardedBatch[1], ordinaryToken,
    'mixed PiP filtering changed the ordinary native token');
  equal(forwardedBatch[2], unrelatedAfter,
    'mixed-token handling changed the entry after the ordinary token');

  assert(response.status === 200 && response.statusText === 'Fixture OK' &&
    response.headers.get('x-fixture-response') === 'preserved',
  'mixed-token response rebuild lost native response metadata');
  equal(await response.json(), [channelResult, deniedPlaybackToken(), ordinaryTokenResult, identityResult],
    'mixed-token response did not restore the original order with a local PiP denial');
});

test('a non-OK mixed-PiP subset response is returned without replaying the original batch', async () => {
  let nativeResponse = null;
  const harness = createPageHarness(null, {
    nativeFetch() {
      nativeResponse = new Response('fixture upstream unavailable', {
        status: 503,
        statusText: 'Fixture Unavailable',
        headers: { 'x-fixture-response': 'non-ok' },
      });
      return nativeResponse;
    },
  });
  const response = await harness.window.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: mixedPipFailureBody(),
  });

  assertMixedPipSubsetDispatchedOnce(harness, 'non-OK response');
  assert(response === nativeResponse && response.status === 503 &&
    response.statusText === 'Fixture Unavailable' && response.headers.get('x-fixture-response') === 'non-ok',
  'non-OK mixed-PiP handling replaced native response metadata');
  assert(await response.text() === 'fixture upstream unavailable',
    'non-OK mixed-PiP handling changed the native response body');
});

test('a malformed mixed-PiP subset response is returned without replaying the original batch', async () => {
  let nativeResponse = null;
  const malformedBody = '{"fixture":"truncated"';
  const harness = createPageHarness(null, {
    nativeFetch() {
      nativeResponse = new Response(malformedBody, {
        status: 200,
        statusText: 'Fixture Malformed',
        headers: { 'content-type': 'application/json', 'x-fixture-response': 'malformed' },
      });
      return nativeResponse;
    },
  });
  const response = await harness.window.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: mixedPipFailureBody(),
  });

  assertMixedPipSubsetDispatchedOnce(harness, 'malformed response');
  assert(response === nativeResponse && response.statusText === 'Fixture Malformed' &&
    response.headers.get('x-fixture-response') === 'malformed',
  'malformed mixed-PiP handling replaced native response metadata');
  assert(await response.text() === malformedBody,
    'malformed mixed-PiP handling changed the native response body');
});

test('a rejected mixed-PiP subset request propagates without replaying the original batch', async () => {
  const failure = new Error('fixture native rejection');
  const harness = createPageHarness(null, {
    nativeFetch() { return Promise.reject(failure); },
  });
  let caught = null;
  try {
    await harness.window.fetch('https://gql.twitch.tv/gql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: mixedPipFailureBody(),
    });
  } catch (error) {
    caught = error;
  }

  assert(caught === failure, 'mixed-PiP rejection did not preserve the native error');
  assertMixedPipSubsetDispatchedOnce(harness, 'rejected request');
});

test('a Request object with a question for Twitch itself is passed on byte for byte', async () => {
  const harness = createPageHarness();
  const originalBody = JSON.stringify([{
    operationName: 'AdRequest',
    variables: {
      channelLogin: 'fixturechannel',
      adSessionId: 'fixture-session',
      retained: 'byte-for-byte',
    },
    extensions: { persistedQuery: { version: 1, sha256Hash: 'fixture-ad-hash' } },
  }]);
  const controller = new AbortController();
  const cases = [
    ['without init', undefined],
    ['with empty init', {}],
    ['with signal init', { signal: controller.signal }],
  ];
  for (const [label, init] of cases) {
    const request = new Request('https://gql.twitch.tv/gql', {
      method: 'POST',
      headers: {
        'Client-ID': 'request-client-id',
        'Content-Type': 'application/json',
        'X-Fixture-Header': 'preserve-me',
      },
      body: originalBody,
    });
    const before = harness.state.fetchCalls.length;
    await harness.window.fetch(request, init);
    assert(request.bodyUsed === false, label + ' consumed the caller-owned Request body');
    assert(harness.state.fetchCalls.length === before + 1, label + ' duplicated the Request-object GQL');
    const forwarded = harness.state.fetchCalls.at(-1);
    assert(forwarded.init === init, label + ' replaced the caller init object');
    assert(forwarded.input instanceof Request, label + ' was not forwarded as a Request');
    assert(forwarded.input.method === request.method && forwarded.input.url === request.url,
      label + ' changed the Request method or URL');
    assert(forwarded.input.headers.get('X-Fixture-Header') === 'preserve-me',
      label + ' changed the Request headers');
    assert(await forwarded.input.clone().text() === originalBody,
      label + ' changed the Request body bytes');
  }
});

test('FetchAdsService is answered with no ads, without asking Twitch', async () => {
  const harness = createPageHarness(null, { nativeFetch: () => gqlJson(fetchedVideoAd('unexpected')) });
  for (const batch of [false, true]) {
    const operation = fetchAdsOperation('PREROLL');
    const response = await harness.window.fetch('https://gql.twitch.tv/gql', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch ? [operation] : operation),
    });
    assert(response.status === 200, 'no ads changed the successful GQL status');
    const answer = await response.json();
    assert(Array.isArray(answer) === batch, 'the answer has another shape than the question');
    assertFetchAdsNoFill(batch ? answer[0] : answer, 'FetchAdsService');
  }
  equal(harness.state.fetchCalls.length, 0, 'the ad question reached Twitch');
});

test('in a mixed batch only the ad questions are answered here and the order stays', async () => {
  const operations = {
    channel: { operationName: 'ChannelShell', variables: { login: 'fixturechannel' } },
    identity: { operationName: 'ConnectAdIdentityMutation', variables: { opaqueIdentity: 'fixture' } },
  };
  const results = {
    channel: { data: { channelShell: { id: 'channel-result', login: 'fixturechannel' } } },
    identity: { data: { connectAdIdentity: { opaqueIdentity: 'identity-result' } } },
  };
  for (const [adOperation, check] of [[fetchAdsOperation('PREROLL'), assertFetchAdsNoFill], [videoAdDeclineOperation(), assertVideoAdDecline]]) {
    const harness = createPageHarness(null, { nativeFetch: () => gqlJson([results.channel, results.identity]) });
    const init = { method: 'POST', headers: { 'Client-ID': 'kept' },
      body: JSON.stringify([operations.channel, adOperation, operations.identity, adOperation]) };
    const answer = await (await harness.window.fetch('https://gql.twitch.tv/gql', init)).json();
    equal(answer.length, 4, 'the answer has another length than the question');
    equal([answer[0], answer[2]], [results.channel, results.identity], 'Twitch\'s own answers were changed or moved');
    check(answer[1], 'first ad question');
    check(answer[3], 'second ad question');
    equal(harness.state.fetchCalls.length, 1, 'the rest of the batch was not asked exactly once');
    const sent = harness.state.fetchCalls[0].init;
    equal(JSON.parse(sent.body), [operations.channel, operations.identity], 'Twitch was asked something else than the rest');
    equal([sent.method, sent.headers], [init.method, init.headers], 'the rest went out differently');
    equal(JSON.parse(init.body).length, 4, 'the page\'s own request was changed');
  }
});

test('an answer that does not fit the rest of a batch reaches the page as it is', async () => {
  for (const [body, status] of [['{"error":"nope"}', 500], ['not json', 200], ['[{"data":1},{"data":2}]', 200]]) {
    const harness = createPageHarness(null, { nativeFetch: () => new Response(body, { status }) });
    const response = await harness.window.fetch('https://gql.twitch.tv/gql', { method: 'POST',
      body: JSON.stringify([{ operationName: 'ChannelShell' }, fetchAdsOperation('PREROLL')]) });
    equal([response.status, await response.text()], [status, body], 'a failed answer was changed');
  }
});

test('a Request-object FetchAds body stays unconsumed while its response becomes no-fill', async () => {
  const harness = createPageHarness(null, {
    nativeFetch() { return gqlJson(fetchedVideoAd('request-object-video')); },
  });
  const requestBody = JSON.stringify(fetchAdsOperation('PREROLL'));
  const request = new Request('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: {
      'Client-ID': 'request-client-id',
      'Content-Type': 'application/json',
      'X-Fixture-Header': 'preserve-me',
    },
    body: requestBody,
  });
  const response = await harness.window.fetch(request);
  assert(request.bodyUsed === false, 'FetchAds response handling consumed the caller-owned Request body');
  assertFetchAdsNoFill(await response.json(), 'Request-object video VAST');
  assert(harness.state.fetchCalls.length <= 1,
    'Request-object FetchAds response handling duplicated the native request');
  if (harness.state.fetchCalls.length) {
    const forwarded = harness.state.fetchCalls[0];
    assert(forwarded.input === request, 'Request-object FetchAds replaced the caller Request');
    assert(await forwarded.input.clone().text() === requestBody,
      'Request-object FetchAds changed the forwarded body bytes');
    assert(forwarded.input.headers.get('X-Fixture-Header') === 'preserve-me',
      'Request-object FetchAds changed caller headers');
  }
});

test('identity GQL and config-off FetchAds responses remain untouched', async () => {
  const identityResult = { data: { connectAdIdentity: { opaqueIdentity: 'native-identity-result' } } };
  const identityHarness = createPageHarness(null, {
    nativeFetch() { return gqlJson(identityResult); },
  });
  const identityWorker = new identityHarness.window.Worker('blob:https://www.twitch.tv/identity-pass-through');
  identityWorker.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: identityHarness.window.__wardenOneTwitchAdblockReady, type: 'ready' },
    stopImmediatePropagation() {},
  });
  const identityBody = JSON.stringify({
    operationName: 'ConnectAdIdentityMutation',
    variables: { opaqueIdentity: 'fixture' },
  });
  const identityResponse = await identityHarness.window.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    body: identityBody,
  });
  equal(await identityResponse.json(), identityResult, 'identity-cookie response was redacted as an ad creative');
  assert(identityHarness.state.fetchCalls.length === 1 &&
    identityHarness.state.fetchCalls[0].init.body === identityBody,
  'identity-cookie request was swallowed, duplicated, or changed');
  assert(!identityWorker.messages.some((message) => message && message.type === 'ad-imminent'),
    'identity-cookie request armed the clean-stream fallback');

  const disabledAdResult = fetchedVideoAd('config-off-video');
  const disabledHarness = createPageHarness({ twitchAdBlock: false }, {
    nativeFetch() { return gqlJson(disabledAdResult); },
  });
  const disabledBody = JSON.stringify(fetchAdsOperation('PREROLL'));
  const disabledResponse = await disabledHarness.window.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    body: disabledBody,
  });
  equal(await disabledResponse.json(), disabledAdResult,
    'config-off FetchAds response was changed instead of passing through');
  assert(disabledHarness.state.fetchCalls.length === 1 &&
    disabledHarness.state.fetchCalls[0].init.body === disabledBody,
  'config-off FetchAds request was swallowed, duplicated, or changed');
});

test('VideoAdRequestDecline is answered here in Twitch\'s own words', async () => {
  const harness = createPageHarness(null, { nativeFetch: () => gqlJson(nativeVideoAdDecline('unexpected')) });
  const response = await harness.window.fetch('https://gql.twitch.tv/gql', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(videoAdDeclineOperation()),
  });
  assert(response.status === 200, 'the answer changed the successful GQL status');
  assertVideoAdDecline(await response.json(), 'page VideoAdRequestDecline');
  equal(harness.state.fetchCalls.length, 0, 'VideoAdRequestDecline reached Twitch');
});

test('config-off page VideoAdRequestDecline remains byte- and response-preserving', async () => {
  const nativeResult = nativeVideoAdDecline('native-page-config-off');
  const harness = createPageHarness({ twitchAdBlock: false }, {
    nativeFetch() { return gqlJson(nativeResult); },
  });
  const requestBody = JSON.stringify(videoAdDeclineOperation());
  const response = await harness.window.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody,
  });

  equal(await response.json(), nativeResult,
    'config-off page VideoAdRequestDecline response was changed instead of passing through');
  assert(harness.state.fetchCalls.length === 1 && harness.state.fetchCalls[0].init.body === requestBody,
    'config-off page VideoAdRequestDecline request was swallowed, duplicated, or changed');
});

/* Webpack caches a module before running its factory, so requiring the AdManager module before a dependency's chunk
   loaded left that dependency empty forever and the home page crashed on `undefined.headliner` (blank page). */
function exposeLazyWebpackAdManager(window, manager) {
  const cache = {};
  function requireFn(id) {
    if (cache[id]) return cache[id].exports;
    const module = cache[id] = { exports: {} };
    requireFn.m[id].call(module.exports, module, module.exports, requireFn);
    return module.exports;
  }
  requireFn.m = {
    'lazy-ad-manager': function lazyAdManagerFactory(e, t, i) {
      const adConstants = i(588572);
      e.exports = { AdManager: manager, headliner: adConstants.headliner, keys: ['startProcessingRequests', 'declineReason'] };
    },
  };
  exposeWebpackRuntime(window, 'webpackChunkTwitchLazyFixture', requireFn);
  return { requireFn, cache };
}

test('worker-originated FetchAdsService settles locally without exposing a VAST creative', async () => {
  const nativeAdResult = fetchedVideoAd('worker-single-video');
  const runtime = createWorkerFetchHarness(() => gqlJson(nativeAdResult), true);
  const requestBody = JSON.stringify(fetchAdsOperation('PREROLL'));
  const response = await runtime.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody,
  });

  assert(response.status === 200, 'worker FetchAds no-fill changed the successful GQL status');
  assertFetchAdsNoFill(await response.json(), 'worker-originated video VAST');
  assert(runtime.state.calls.length === 0,
    'all-FetchAds worker request reached the native network instead of settling locally');
});

test('a worker\'s batch with other questions in it goes out and comes back as it is', async () => {
  for (const [operation, result] of [[fetchAdsOperation('PREROLL'), fetchedVideoAd('worker-batch')],
    [videoAdDeclineOperation(), nativeVideoAdDecline('worker-batch')]]) {
    const native = [{ data: { channelShell: { id: 'worker-channel' } } }, result];
    const runtime = createWorkerFetchHarness(() => gqlJson(native), true);
    const init = { method: 'POST', body: JSON.stringify([{ operationName: 'ChannelShell', variables: { login: 'fixturechannel' } }, operation]) };
    equal(await (await runtime.fetch('https://gql.twitch.tv/gql', init)).json(), native, 'the worker\'s mixed batch got another answer');
    assert(runtime.state.calls.length === 1 && runtime.state.calls[0].init === init, 'the worker\'s mixed batch was changed or repeated');
  }
});

test('config-off worker FetchAds traffic remains byte- and response-preserving', async () => {
  const nativeAdResult = fetchedVideoAd('worker-config-off-video');
  const runtime = createWorkerFetchHarness(() => gqlJson(nativeAdResult), false);
  const requestBody = JSON.stringify(fetchAdsOperation('PREROLL'));
  const response = await runtime.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody,
  });

  equal(await response.json(), nativeAdResult,
    'config-off worker FetchAds response was changed instead of passing through');
  assert(runtime.state.calls.length === 1 && runtime.state.calls[0].init &&
    runtime.state.calls[0].init.body === requestBody,
  'config-off worker FetchAds request was swallowed, duplicated, or changed');
});

test('a worker\'s VideoAdRequestDecline is answered here in Twitch\'s own words', async () => {
  const runtime = createWorkerFetchHarness(() => gqlJson(nativeVideoAdDecline('unexpected-native-worker')), true);
  const response = await runtime.fetch('https://gql.twitch.tv/gql', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(videoAdDeclineOperation()),
  });
  assert(response.status === 200, 'worker decline contract changed the successful GQL status');
  assertVideoAdDecline(await response.json(), 'worker VideoAdRequestDecline');
  equal(runtime.state.calls.length, 0, 'worker VideoAdRequestDecline reached Twitch');
});

test('config-off worker VideoAdRequestDecline remains byte- and response-preserving', async () => {
  const nativeResult = nativeVideoAdDecline('native-worker-config-off');
  const runtime = createWorkerFetchHarness(() => gqlJson(nativeResult), false);
  const requestBody = JSON.stringify(videoAdDeclineOperation());
  const response = await runtime.fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody,
  });

  equal(await response.json(), nativeResult,
    'config-off worker VideoAdRequestDecline response was changed instead of passing through');
  assert(runtime.state.calls.length === 1 && runtime.state.calls[0].init &&
    runtime.state.calls[0].init.body === requestBody,
  'config-off worker VideoAdRequestDecline request was swallowed, duplicated, or changed');
});

test('current Twitch module workers are wrapped without changing their worker mode', () => {
  const harness = createPageHarness();
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/module-player-worker', {
    type: 'module',
    name: 'twitch-player',
  });
  assert(/^blob:wardenone-twitch-/.test(worker.url),
    'module player worker bypassed playlist interception');
  assert(worker.options && worker.options.type === 'module' && worker.options.name === 'twitch-player',
    'module player worker options were changed');
  const wrapper = harness.state.blobSources.get(worker.url) || '';
  assert(wrapper.includes('self.__wardenOneOriginalWorkerRan = true;'),
    'module wrapper omitted the original Twitch worker source');
});

test('page master capture finishes before the native response is handed to Twitch', async () => {
  const masterUrl = 'https://usher.ttvnw.net/api/v2/channel/hls/fixturechannel.m3u8' +
    '?allow_source=true&player_backend=mediaplayer';
  const mediaUrl = 'https://video-weaver.fixture.ttvnw.net/v2/fixturechannel/capture-source.m3u8';
  const masterText = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=6000000,CODECS="avc1.64002A,mp4a.40.2",RESOLUTION=1920x1080',
    mediaUrl,
    '',
  ].join('\n');
  let finishClone;
  const cloneText = new Promise((resolve) => { finishClone = resolve; });
  const nativeResponse = {
    ok: true,
    url: masterUrl,
    clone() {
      return { text() { return cloneText; } };
    },
  };
  const harness = createPageHarness(null, {
    nativeFetch() { return nativeResponse; },
  });
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/master-ordering-worker');
  let delivered = false;
  const pending = harness.window.fetch(masterUrl).then((response) => {
    delivered = true;
    return response;
  });

  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  const deliveredBeforeCapture = delivered;
  finishClone(masterText);
  const response = await pending;
  await new Promise((resolve) => setImmediate(resolve));

  assert(response === nativeResponse, 'page master capture replaced the native response object');
  const captured = worker.messages.find((message) => message && message.type === 'master');
  assert(captured && captured.url === masterUrl && captured.text === masterText,
    'delayed page master clone was not captured byte-for-byte');
  assert(deliveredBeforeCapture === false,
    'Twitch received the native master response before its clone populated the worker map');
});

test('a new worker knows its channel when the very first list has an ad in it', async () => {
  const masterUrl = 'https://usher.ttvnw.net/api/v2/channel/hls/fixturechannel.m3u8' +
    '?allow_source=true&player_backend=mediaplayer';
  const mediaUrl = 'https://video-weaver.fixture.ttvnw.net/v2/fixturechannel/first-media.m3u8' +
    '?token=opaque%2Bfixture';
  const masterText = [
    '#EXTM3U',
    '#EXT-X-TWITCH-INFO:CLUSTER="fixture",MANIFEST-CLUSTER="fixture"',
    '#EXT-X-STREAM-INF:BANDWIDTH=6000000,CODECS="avc1.64002A,mp4a.40.2",RESOLUTION=1920x1080',
    mediaUrl,
    '',
  ].join('\n');
  const adMedia = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:2',
    '#EXT-X-MEDIA-SEQUENCE:100',
    '#EXT-X-TWITCH-ELAPSED-SECS:200.000',
    '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="2026-12-01T00:00:00.000Z",DURATION=30.000',
    '#EXTINF:2.000,Amazon|577720843099905092',
    'https://video-weaver.fixture.ttvnw.net/v2/fixturechannel/ad-1.ts',
    '',
  ].join('\n');
  const page = createPageHarness(null, {
    nativeFetch(input) {
      const url = typeof input === 'string' ? input : String(input && input.url || '');
      return new Response(url === masterUrl ? masterText : '{}', {
        status: 200,
        headers: { 'content-type': url === masterUrl ? 'application/vnd.apple.mpegurl' : 'application/json' },
      });
    },
  });

  await page.window.fetch(masterUrl);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  const replacement = new page.window.Worker('blob:https://www.twitch.tv/first-media-replacement');
  const wrapper = page.state.blobSources.get(replacement.url) || '';
  assert(wrapper, 'replacement Twitch worker was not wrapped');

  const runtime = executeWorkerWrapper(wrapper, replacement.messages.slice(), async (url) => {
    return new Response(url === mediaUrl ? adMedia : '{}', {
      status: 200,
      headers: { 'content-type': url === mediaUrl ? 'application/vnd.apple.mpegurl' : 'application/json' },
    });
  });
  const answer = runtime.fetch(mediaUrl);
  const questions = () => runtime.state.calls.filter((call) => call.url === 'https://gql.twitch.tv/gql');
  for (let round = 0; round < 100 && !questions().length; round++) await new Promise((resolve) => setTimeout(resolve, 10));
  const question = questions()[0];
  assert(question && JSON.parse(question.init.body).variables.login === 'fixturechannel',
    'the worker did not look for another copy of the channel from its cached master');
  equal([question.init.credentials, Object.keys(question.init.headers).sort()], ['omit', ['Client-ID', 'Content-Type']],
    'the signed out question carried something of the viewer');
  runtime.post({ __woTwitchAdblock: page.window.__wardenOneTwitchAdblockReady, type: 'config', enabled: false });
  assert(!(await (await answer).text()).includes('ad-1.ts'), 'the first list handed the ad to the player');
});

test('a V2 master fetched before worker replacement is replayed byte-for-byte', async () => {
  const masterUrl = 'https://usher.ttvnw.net/api/v2/channel/hls/fixturechannel.m3u8' +
    '?allow_source=true&fast_bread=true&player_backend=mediaplayer';
  const masterText = [
    '#EXTM3U',
    '#EXT-X-TWITCH-INFO:CLUSTER="fixture",MANIFEST-CLUSTER="fixture",NODE="video-weaver.fixture",SERVER-TIME=1720000000.000',
    '#EXT-X-MEDIA:TYPE=VIDEO,GROUP-ID="chunked",NAME="1080p60",AUTOSELECT=YES,DEFAULT=YES',
    '#EXT-X-STREAM-INF:BANDWIDTH=6000000,CODECS="avc1.64002A,mp4a.40.2",RESOLUTION=1920x1080,VIDEO="chunked"',
    'https://video-weaver.fixture.ttvnw.net/v2/fixturechannel/fixture-source.m3u8?token=opaque%2Bvalue',
    '',
  ].join('\n');
  const harness = createPageHarness(null, {
    fakeClock: true,
    now: 1000,
    nativeFetch(input) {
      const url = typeof input === 'string' ? input : input.url;
      return new Response(url === masterUrl ? masterText : '{}', {
        status: 200,
        headers: { 'content-type': url === masterUrl ? 'application/vnd.apple.mpegurl' : 'application/json' },
      });
    },
  });
  const original = new harness.window.Worker('blob:https://www.twitch.tv/v2-master-original');
  original.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady, type: 'ready' },
    stopImmediatePropagation() {},
  });

  await harness.window.fetch(masterUrl);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  const liveMaster = original.messages.filter((message) => message && message.type === 'master').at(-1);
  assert(liveMaster && liveMaster.url === masterUrl && liveMaster.text === masterText,
    'live worker did not receive the fetched V2 master bytes');
  assert(liveMaster.channel === 'fixturechannel', 'live V2 master lost its page channel');

  harness.advance(121000);
  original.dispatchEvent({ type: 'error' });
  const replacement = new harness.window.Worker('blob:https://www.twitch.tv/v2-master-replacement');
  replacement.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady, type: 'ready' },
    stopImmediatePropagation() {},
  });
  const replayed = replacement.messages.filter((message) => message && message.type === 'master');
  assert(replayed.length === 1, 'replacement worker did not receive exactly one cached V2 master');
  assert(replayed[0].url === masterUrl && replayed[0].text === masterText &&
    replayed[0].channel === 'fixturechannel',
  'replacement worker received a changed or incomplete V2 master');
});

test('a target master fetched before a SPA route flip is replayed current to its replacement worker', async () => {
  const targetChannel = 'guang233';
  const targetMasterUrl = 'https://usher.ttvnw.net/api/v2/channel/hls/' + targetChannel + '.m3u8' +
    '?allow_source=true&fast_bread=true&player_backend=mediaplayer';
  const targetMediaUrl = 'https://video-weaver.fixture.ttvnw.net/v2/' + targetChannel +
    '/route-flip-source.m3u8?token=opaque%2Btarget';
  const targetMasterText = [
    '#EXTM3U',
    '#EXT-X-TWITCH-INFO:CLUSTER="fixture",MANIFEST-CLUSTER="fixture"',
    '#EXT-X-STREAM-INF:BANDWIDTH=6000000,CODECS="avc1.64002A,mp4a.40.2",RESOLUTION=1920x1080,VIDEO="chunked"',
    targetMediaUrl,
    '',
  ].join('\n');
  const harness = createPageHarness(null, {
    nativeFetch(input) {
      const url = typeof input === 'string' ? input : String(input && input.url || '');
      return new Response(url === targetMasterUrl ? targetMasterText : '{}', {
        status: 200,
        headers: { 'content-type': url === targetMasterUrl ? 'application/vnd.apple.mpegurl' : 'application/json' },
      });
    },
  });
  const existing = new harness.window.Worker('blob:https://www.twitch.tv/pre-route-flip-worker');
  existing.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady, type: 'ready' },
    stopImmediatePropagation() {},
  });

  await harness.window.fetch(targetMasterUrl);
  const existingTargetMasters = existing.messages.filter((message) =>
    message && message.type === 'master' && message.channel === targetChannel);
  assert(existingTargetMasters.length === 1 && existingTargetMasters[0].current === false,
    'target master activated over the old pathname before the SPA route changed');
  assert(existingTargetMasters[0].url === targetMasterUrl && existingTargetMasters[0].text === targetMasterText,
    'existing worker received changed target master bytes');

  harness.window.location.pathname = '/' + targetChannel;
  harness.window.location.href = 'https://www.twitch.tv/' + targetChannel;
  const replacement = new harness.window.Worker('blob:https://www.twitch.tv/post-route-flip-worker');
  replacement.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady, type: 'ready' },
    stopImmediatePropagation() {},
  });
  const replayedTargetMasters = replacement.messages.filter((message) =>
    message && message.type === 'master' && message.channel === targetChannel);
  assert(replayedTargetMasters.length === 1 && replayedTargetMasters[0].current === true,
    'replacement worker did not activate the cached target master after the SPA route flip');
  assert(replayedTargetMasters[0].url === targetMasterUrl && replayedTargetMasters[0].text === targetMasterText,
    'replacement worker did not receive the cached target master byte-for-byte');
  assert(existing.messages.filter((message) => message && message.type === 'master' &&
    message.channel === targetChannel && message.current === true).length === 0,
  'route flip retroactively activated the target master in the existing worker');
});

test('unreadable and throwing Twitch worker blobs fail open to the native Worker', () => {
  for (const [label, options] of [
    ['empty source', { workerSource: '' }],
    ['throwing source read', { workerSourceThrows: true }],
  ]) {
    const harness = createPageHarness(null, options);
    const originalUrl = 'blob:https://www.twitch.tv/' + label.replace(/\s+/g, '-');
    const worker = new harness.window.Worker(originalUrl, { name: label });
    assert(worker.url === originalUrl, label + ' was wrapped without readable source bytes');
    assert(worker.options && worker.options.name === label, label + ' changed native Worker options');
    assert(harness.state.workerSourceReads === 1, label + ' did not attempt exactly one source read');
    assert(harness.state.blobSources.size === 0, label + ' created a partial wrapper Blob');
  }
});

test('terminated workers receive no later page broadcasts', () => {
  const harness = createPageHarness();
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/terminated-player');
  worker.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady, type: 'ready' },
    stopImmediatePropagation() {},
  });
  const beforeTerminate = worker.messages.length;
  worker.terminate();
  assert(worker.terminateCalls === 1 && worker.terminated === true,
    'wrapped terminate did not call the native Worker termination exactly once');
  harness.window.__WO_CONFIG__.twitchAdBlock = false;
  harness.sendConfig(harness.window.__WO_CONFIG__);
  assert(worker.messages.length === beforeTerminate,
    'terminated worker remained registered for config broadcasts');
});

test('blocking state is reference-counted across concurrent player workers', () => {
  const harness = createPageHarness();
  const ready = harness.window.__wardenOneTwitchAdblockReady;
  const first = new harness.window.Worker('blob:https://www.twitch.tv/refcount-first');
  const second = new harness.window.Worker('blob:https://www.twitch.tv/refcount-second');
  const send = (worker, type, state) => worker.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: ready, type, state },
    stopImmediatePropagation() {},
  });
  send(first, 'ready');
  send(second, 'ready');
  send(first, 'ad-state', 'blocked-clean');
  send(second, 'ad-state', 'blocked-clean');
  send(second, 'ad-state', 'clear');
  assert(harness.document.documentElement.hasAttribute('data-wo-twitch-adblock'),
    'one worker cleared the shared blocking state while another was still blocking');
  first.terminate();
  assert(!harness.document.documentElement.hasAttribute('data-wo-twitch-adblock'),
    'terminating the last blocking worker left stale shared blocking state');
});

test('only blocked-clean gates ad chrome and worker states never mutate live playback', () => {
  const harness = createPageHarness();
  const live = harness.createVideo({
    currentSrc: 'blob:https://www.twitch.tv/state-only-live',
    inPlayer: true,
    label: 'Twitch video player',
    defaultMuted: false,
    muted: false,
    volume: 0.65,
    currentTime: 42,
  });
  const original = videoPresentation(live);
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/state-only-worker');
  const send = (state, extra) => worker.dispatchEvent({
    type: 'message',
    data: Object.assign({
      __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady,
      type: 'ad-state',
      state,
    }, extra || {}),
    stopImmediatePropagation() {},
  });

  for (const staleState of ['blocked-native', 'blocked-gap', 'blocked-hold', 'blocked-imminent']) {
    send(staleState);
    assert(!harness.document.documentElement.hasAttribute('data-wo-twitch-adblock'),
      staleState + ' incorrectly gated page ad chrome');
  }
  assert(!harness.document.documentElement.children.some((node) => node.id === 'wo-twitch-ad-chrome'),
    'a native fail-open state mounted the ad-chrome stylesheet');

  send('blocked-clean');
  assert(harness.document.documentElement.getAttribute('data-wo-twitch-adblock') === 'blocked-clean',
    'clean backup state did not gate ad chrome');
  assert(harness.document.documentElement.children.some((node) => node.id === 'wo-twitch-ad-chrome'),
    'clean backup state did not mount the ad-chrome stylesheet');
  send('clear', { offsetMs: 20000 });
  assert(!harness.document.documentElement.hasAttribute('data-wo-twitch-adblock'),
    'clean backup state did not clear at the native boundary');

  equal(videoPresentation(live), original,
    'worker state handling changed the live player presentation or audio');
  assert(live.pauseCalls === 0 && live.playCalls === 0,
    'worker state handling paused or restarted native playback');
  assert(live.currentTime === 42 && live.seeks.length === 0,
    'worker state handling retained post-swap catch-up seeking');
  for (const eventName of ['pause', 'waiting', 'stalled', 'seeking', 'ratechange', 'emptied', 'error']) {
    assert((live.listeners.get(eventName) || []).length === 0,
      'removed post-swap catch-up retained a ' + eventName + ' listener');
  }
  assert(!/closeCatchUpEpisode|blockingSwapOffsetMs|CATCHUP_SETTLE_MS/.test(MODULE_SOURCE),
    'removed post-swap catch-up implementation remains in the module');
});

test('a late delegating Worker wrapper composes with Twitch and non-Twitch workers', () => {
  const harness = createPageHarness();
  const installed = harness.window.Worker;
  const customCalls = [];
  harness.window.Worker = function LatePageWorker(url, options) {
    customCalls.push({ url: String(url), options });
    return new installed(url, options);
  };
  assert(harness.window.Worker === installed,
    'late custom wrapper removed the outer Twitch interception hook');

  const externalUrl = 'https://example.test/ordinary-worker.js';
  const external = new harness.window.Worker(externalUrl, { name: 'ordinary' });
  assert(external.url === externalUrl && customCalls.length === 1 && customCalls[0].url === externalUrl,
    'non-Twitch worker did not pass through the late custom wrapper exactly once');

  const worker = new harness.window.Worker('blob:https://www.twitch.tv/late-assignment-player');
  assert(/^blob:wardenone-twitch-/.test(worker.url),
    'player worker bypassed interception after a late Worker assignment');
  assert(customCalls.length === 2 && customCalls[1].url === worker.url,
    'wrapped Twitch worker did not compose with the late custom wrapper exactly once');

  harness.window.Worker = harness.NativeWorker;
  const afterCachedNative = new harness.window.Worker('blob:https://www.twitch.tv/cached-native-assignment');
  assert(/^blob:wardenone-twitch-/.test(afterCachedNative.url),
    'cached native Worker assignment bypassed Twitch interception');
  assert(customCalls.length === 3,
    'cached native assignment unexpectedly discarded the compatible custom delegate');
});

test('successive late Worker wrappers chain instead of replacing each other', () => {
  const harness = createPageHarness();
  const { window, state } = harness;
  const calls = [];
  const lateWrapper = (name) => {
    const Inner = window.Worker;
    return function LateWorker(url, options) {
      calls.push(name + ' ' + String(url));
      return new Inner(url, options);
    };
  };
  const first = lateWrapper('first');
  window.Worker = first;
  const second = lateWrapper('second');
  window.Worker = second;
  assert(window.Worker !== first && window.Worker !== second,
    'precondition: the accessor took both late wrappers as delegates');

  const externalUrl = 'https://example.test/two-wrappers-worker.js';
  const external = new window.Worker(externalUrl);
  equal(calls, ['second ' + externalUrl, 'first ' + externalUrl],
    'non-Twitch worker did not pass through both late wrappers, newest first, once each');
  assert(external.url === externalUrl, 'non-Twitch worker did not reach the native Worker unchanged');

  calls.length = 0;
  const readsBefore = state.workerSourceReads;
  const player = new window.Worker('blob:https://www.twitch.tv/two-wrappers-player');
  assert(/^blob:wardenone-twitch-/.test(player.url), 'player worker bypassed interception behind two late wrappers');
  equal(calls, ['second ' + player.url, 'first ' + player.url],
    'wrapped Twitch worker did not pass through both late wrappers once each');
  assert(state.workerSourceReads === readsBefore + 1, 'a nested wrapper call re-read the Twitch blob');

  calls.length = 0;
  window.Worker = first;
  new window.Worker(externalUrl);
  equal(calls, ['first ' + externalUrl], 'putting back the older wrapper did not drop the newer one');

  window.Worker = second;
  window.__wardenOneTwitchAdblockDispose();
  assert(window.Worker === second, 'teardown did not hand back the newest late wrapper');
});

test('page config-off path forwards GQL and workers untouched', async () => {
  const harness = createPageHarness({ twitchAdBlock: false });
  const body = JSON.stringify([{
    operationName: 'PlaybackAccessToken',
    variables: { isLive: true, login: 'fixturechannel', playerType: 'site', platform: 'android' },
  }]);
  const init = { method: 'POST', headers: { 'Client-ID': 'untouched' }, body: body };
  await harness.window.fetch('https://gql.twitch.tv/gql', init);
  assert(harness.state.fetchCalls.length === 1, 'config-off GQL request was duplicated');
  assert(harness.state.fetchCalls[0].init === init, 'config-off GQL init was replaced');
  assert(harness.state.fetchCalls[0].init.body === body, 'config-off GQL body was modified');

  const workerUrl = 'blob:https://www.twitch.tv/config-off-worker';
  const worker = new harness.window.Worker(workerUrl);
  assert(worker.url === workerUrl,
    'config-off path still wrapped the Twitch worker');
  assert(harness.state.blobSources.size === 0, 'config-off path created a worker wrapper Blob');
  assert(harness.state.mutationObservers.length === 0,
    'config-off path installed the independent-video observer');
});

// A pre-roll is the client-side ad path, so the playlist engine never sees it.
// It must be ANSWERED rather than refused: the player does not leave its ad
// state until the request settles, so a blocked one freezes the break.
test('the client-side ad request is answered locally with Twitch own no-fill status', async () => {
  const harness = createPageHarness();
  for (const url of [
    'https://edge.ads.twitch.tv/ads/format?afmt=STANDARD_VIDEO&bp=preroll',
    'https://edge.ads.twitch.tv/ads?afmt=PAUSE_ADS',
    'https://edge.ads.twitch.tv/2018-01-01/ads?sid=current-session&afmt=STANDARD_VIDEO',
    'https://edge.ads.twitch.tv/2018-01-01/3p/ads?sid=current-session&afmt=STANDARD_VIDEO',
    'https://vaes.amazon-adsystem.com/2018-01-01/3p/ads?sid=current-session&afmt=STANDARD_VIDEO',
  ]) {
    const response = await harness.window.fetch(url);
    // 204 is the branch the ad SDK resolves on immediately. A 200 would be
    // content-type sniffed and run through a bid validator that throws.
    assert(response.status === 204, 'ad request must settle as no-fill: ' + url);
    const text = await response.text();
    assert(text === '', 'a no-fill answer must carry no body: ' + url);
  }
  assert(harness.state.fetchCalls.length === 0,
    'the ad request was put on the network instead of being answered');
});

test('the ad responder never intercepts ordinary Twitch traffic', async () => {
  const harness = createPageHarness();
  for (const url of [
    'https://www.twitch.tv/adsomething',
    'https://edge.ads.twitch.tv/health',
    'https://usher.ttvnw.net/api/channel/hls/fixture.m3u8',
  ]) {
    await harness.window.fetch(url);
  }
  assert(harness.state.fetchCalls.length === 3,
    'the ad responder swallowed a request that was not an ad request');
});

test('with the Twitch ad block off, the ad request is left alone', async () => {
  const harness = createPageHarness({ twitchAdBlock: false });
  await harness.window.fetch('https://edge.ads.twitch.tv/ads/format?afmt=STANDARD_VIDEO');
  assert(harness.state.fetchCalls.length === 1,
    'config-off path still answered the ad request locally');
});

test('Twitch visibility recovery preserves native events and resumes only the same stream that was playing', () => {
  const harness = createPageHarness();
  let lateTwitchVisibilityEvents = 0;
  harness.document.addEventListener('visibilitychange', () => { lateTwitchVisibilityEvents++; }, true);
  const live = harness.createVideo({
    currentSrc: 'blob:https://www.twitch.tv/visibility-primary',
    inPlayer: true,
    label: 'Twitch video player',
    muted: false,
  });
  assert(harness.document.hidden === false && harness.document.visibilityState === 'visible',
    'visible Twitch fixture did not expose its native visibility state');

  const hiddenEvent = harness.setDocumentHidden(true);
  assert(!hiddenEvent.defaultPrevented && !hiddenEvent.propagationStopped &&
    !hiddenEvent.immediatePropagationStopped,
  'visibility recovery swallowed the browser native hide event');
  assert(lateTwitchVisibilityEvents === 1,
    'a later Twitch listener did not receive the native hide event');
  assert(harness.document.hidden === true && harness.document.visibilityState === 'hidden',
    'visibility recovery spoofed a hidden tab as visible');
  live.paused = true;
  harness.setDocumentHidden(true, 'webkitvisibilitychange');
  harness.setDocumentHidden(false);
  assert(live.playCalls === 1 && live.paused === false,
    'a duplicate hidden event erased the playing stream that needed resuming');
  assert(lateTwitchVisibilityEvents === 2,
    'a later Twitch listener did not receive the native show event');

  live.paused = true;
  harness.setDocumentHidden(true);
  harness.setDocumentHidden(false);
  assert(live.playCalls === 1,
    'visibility recovery overrode a deliberate pause that existed before tab hide');

  live.paused = false;
  harness.setDocumentHidden(true);
  live.currentSrc = 'blob:https://www.twitch.tv/replacement-player';
  live.paused = true;
  harness.setDocumentHidden(false);
  assert(live.playCalls === 1,
    'visibility recovery resumed a replacement media source from a previous channel');

  harness.setDocumentHidden(true);
  harness.window.__WO_CONFIG__.twitchAdBlock = false;
  harness.sendConfig(harness.window.__WO_CONFIG__);
  assert(harness.document.hidden === true && harness.document.visibilityState === 'hidden',
    'config-off did not restore the browser native visibility surface');
  const disabledEvent = harness.setDocumentHidden(false);
  assert(!disabledEvent.defaultPrevented && !disabledEvent.immediatePropagationStopped,
    'config-off visibility listener still blocked the page event');
  assert(lateTwitchVisibilityEvents === 8,
    'visibility events were not delivered continuously before and after config-off');
});

test('a page opened in a background tab keeps the native hidden surface and safely resumes its stream', () => {
  const harness = createPageHarness(null, { documentHidden: true });
  assert(harness.state.documentHidden === true && harness.document.hidden === true &&
    harness.document.visibilityState === 'hidden',
  'initially hidden page did not expose its native background state');
  let lateEvents = 0;
  harness.document.addEventListener('visibilitychange', () => { lateEvents++; }, true);
  const live = harness.createVideo({
    currentSrc: 'blob:https://www.twitch.tv/background-open-primary',
    inPlayer: true,
    label: 'Twitch video player',
    muted: true,
  });
  harness.setDocumentHidden(true);
  live.paused = true;
  harness.setDocumentHidden(false);
  assert(lateEvents === 2, 'initially hidden Twitch page did not receive native visibility transitions');
  assert(live.playCalls === 1 && live.paused === false,
    'background-opened stream that had started was not resumed on first focus');
});

test('independent-video guard uses one targeted observer plus delegated media events', () => {
  const harness = createPageHarness();
  assert(harness.state.mutationObservers.length === 1,
    'independent-video guard must install exactly one MutationObserver');
  const observer = harness.state.mutationObservers[0];
  assert(observer.observeCalls.length === 1, 'independent-video observer was not installed exactly once');
  const options = observer.observeCalls[0].options || {};
  assert(options.childList === true && options.subtree === true && options.attributes === true,
    'independent-video observer is missing its targeted subtree/attribute coverage');
  assert(options.attributeOldValue === true,
    'independent-video observer cannot recognize a removed display-ad identity');
  equal(Array.from(options.attributeFilter || []),
    ['aria-label', 'src', 'class', 'aria-hidden', 'data-a-target', 'data-test-selector'],
    'independent-video observer watches unexpected attributes');
  for (const eventName of ['loadstart', 'loadedmetadata', 'play', 'playing', 'volumechange']) {
    assert((harness.document.listeners.get(eventName) || []).length === 1,
      'independent-video guard is missing delegated ' + eventName + ' handling');
  }
  assert((MODULE_SOURCE.match(/new\s+MutationObserver\s*\(/g) || []).length === 1,
    'dedicated Twitch module contains more than one MutationObserver constructor');
});

test('unrelated attribute mutations never scan descendant subtrees or videos', () => {
  const harness = createPageHarness();
  const largeUnrelatedNode = harness.document.createElement('section');
  largeUnrelatedNode.setAttribute('class', 'chat-scrollable-area__message-container');
  harness.document.documentElement.appendChild(largeUnrelatedNode);
  let branch = largeUnrelatedNode;
  for (let index = 0; index < 250; index++) {
    const child = harness.document.createElement('div');
    branch.appendChild(child);
    branch = child;
  }

  let descendantQueries = 0;
  largeUnrelatedNode.querySelector = () => {
    descendantQueries++;
    return null;
  };
  largeUnrelatedNode.querySelectorAll = () => {
    descendantQueries++;
    return [];
  };

  harness.state.mutationObservers[0].trigger([{
    type: 'attributes',
    target: largeUnrelatedNode,
    attributeName: 'class',
    oldValue: 'chat-scrollable-area',
  }]);
  assert(descendantQueries === 0,
    'unrelated Twitch attribute mutation traversed a large descendant subtree');
});

test('display-ad CSS hides creative leaves but never player/root modifiers', () => {
  const harness = createPageHarness();
  const style = harness.document.documentElement.children.find((node) => node.id === 'wo-twitch-adblock-css');
  assert(style && typeof style.textContent === 'string', 'Twitch ad CSS did not mount');
  const hideEnd = style.textContent.indexOf('{display:none!important');
  assert(hideEnd > 0, 'Twitch ad CSS hide rule is missing');
  const hideSelectors = style.textContent.slice(0, hideEnd);
  for (const selector of [
    '[data-test-selector*="stream-display-ad" i]',
    '[data-test-selector*="vertical-video-ad" i]',
    '[data-a-target*="stream-display-ad" i]',
    '[data-a-target*="vertical-video-ad" i]',
    '[class*="stream-display-ad" i]',
    '[class*="vertical-video-ad" i]',
    '[class*="video-player--stream-display-ad" i]',
  ]) {
    assert(!hideSelectors.includes(selector), 'live player/root selector entered the display:none rule: ' + selector);
  }
  assert(hideSelectors.includes('[class*="stream-display-ad__creative"]') &&
      hideSelectors.includes('[class*="vertical-video-ad__creative"]') &&
      hideSelectors.includes('[data-test-selector="sda-wrapper"]'),
    'confirmed display-ad creative leaves are no longer hidden');
  const layoutRule = style.textContent.slice(hideEnd);
  assert(layoutRule.includes('[class*="video-player--stream-display-ad" i]') &&
      layoutRule.includes('[class*="video-player"][class*="vertical-video-ad" i]'),
    'display/vertical live player modifiers are not restored to full size');
  assert(!style.textContent.includes('blocked-native') &&
      !style.textContent.includes('Ad hidden · Stream resumes automatically'),
    'native fallback still covers the live player or mounts status copy');
});

// Selector lists carry :where()/:is() groups, so a naive comma split would tear
// them apart and make the guard assertions below pass on rules that do not have
// the guard at all.
function splitSelectorList(text) {
  const selectors = [];
  let depth = 0;
  let current = '';
  for (const character of String(text)) {
    if (character === '(') depth++;
    else if (character === ')') depth--;
    if (character === ',' && depth === 0) {
      if (current.trim()) selectors.push(current.trim());
      current = '';
      continue;
    }
    current += character;
  }
  if (current.trim()) selectors.push(current.trim());
  return selectors;
}

function gatedAdChromeSheet() {
  const harness = createPageHarness(null, { fakeClock: true, now: 1000 });
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/ad-chrome-worker');
  const ready = harness.window.__wardenOneTwitchAdblockReady;
  worker.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: ready, type: 'ready' },
    stopImmediatePropagation() {},
  });
  worker.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: ready, type: 'ad-state', state: 'blocked-clean' },
    stopImmediatePropagation() {},
  });
  const style = harness.document.documentElement.children.find((node) => node.id === 'wo-twitch-ad-chrome');
  assert(style && typeof style.textContent === 'string' && style.textContent,
    'gated Twitch ad-chrome sheet did not mount on the first blocked state');
  return style.textContent;
}

test('gated ad-chrome CSS stays gated and can never hide an ancestor of the live player', () => {
  const sheet = gatedAdChromeSheet();
  const gate = 'html[data-wo-twitch-adblock="blocked-clean"] ';
  const selectors = [];
  for (const rule of sheet.split('}')) {
    const head = rule.split('{')[0].trim();
    if (head) selectors.push(...splitSelectorList(head));
  }
  assert(selectors.length > 0, 'gated Twitch ad-chrome sheet declared no selectors');
  for (const selector of selectors) {
    assert(selector.startsWith(gate), 'ad-chrome selector is not gated on an active swap: ' + selector);
  }
  // display:none on any ancestor blanks the picture regardless of what the rule
  // meant to hide, so every selector that could name a wrapper must refuse to
  // match an element that contains a video.
  for (const selector of selectors) {
    for (const token of [
      '[data-a-target*="video-ad" i]',
      '[aria-label*="advertisement" i]',
      '.video-player__ad-info-container',
      '.picture-by-picture-player',
      '[data-a-target="pbyp-player-instance"]',
      '.picture-by-picture-overlay',
    ]) {
      if (!selector.includes(token)) continue;
      assert(selector.includes(':not(:has('),
        'ancestor-capable ad-chrome selector ships without a structural guard: ' + selector);
    }
  }
  for (const selector of selectors) {
    if (!selector.includes('.picture-by-picture-player') && !selector.includes('pbyp-player-instance')) continue;
    for (const identity of [
      'video[aria-label="Twitch video player" i]',
      '[data-a-target="video-ref"]',
      '[data-test-selector="video-player__video-container"]',
    ]) {
      assert(selector.includes(':not(:has(' + identity + '))'),
        'picture-by-picture rule does not spare live player identity ' + identity + ': ' + selector);
    }
  }
  assert(!selectors.includes(gate + '.picture-by-picture-overlay'),
    'the pbyp overlay is hidden unconditionally again, stripping the chrome off the box rule 3 spares');
  assert(selectors.some((selector) => selector.includes('.picture-by-picture-overlay') &&
      selector.includes('.picture-by-picture-player')),
    'the pbyp overlay rule is no longer scoped to a non-live pbyp box');
  // The badge rule is deliberately kept out of the :has() family so an engine
  // without :has() still applies it.
  assert(!sheet.split('}')[0].includes(':has('),
    'the leaf ad-marker rule now depends on :has() and dies with it');
  assert(sheet.includes('/how-to-allow-ads-browser'),
    'the Turbo/allow-ads overlay probe was dropped');
});

test('native ad pass-through keeps Twitch ad labels visible', () => {
  const harness = createPageHarness();
  const base = harness.document.documentElement.children.find((node) => node.id === 'wo-twitch-adblock-css');
  const hidden = splitSelectorList(base.textContent.slice(0, base.textContent.indexOf('{display:none!important')));
  for (const marker of [
    '[aria-label="Advertisement"]', '[data-a-target="video-ad"]',
    '[data-a-target="video-ad-label"]', '[data-a-target="video-ad-countdown"]',
    '[data-a-target="ad-countdown-timer"]', '.tw-ad-label', '.tw-ad-countdown',
  ]) {
    assert(!hidden.includes(marker), 'native ad label was hidden before a clean swap: ' + marker);
  }
  const sheet = gatedAdChromeSheet();
  const gate = 'html[data-wo-twitch-adblock="blocked-clean"] ';
  assert(sheet.includes(gate + '[data-a-target="video-ad-label"]') &&
    sheet.includes(gate + '.tw-ad-countdown'), 'a clean swap no longer hides known ad chrome');
  assert(sheet.includes(gate + '[aria-label="Advertisement"]:not(:has(video))'),
    'the aria-labeled ad wrapper can hide the live video');
});

test('Turbo house overlay is hidden at startup without ungating generic ad chrome', () => {
  const harness = createPageHarness();
  assert(!harness.document.documentElement.hasAttribute('data-wo-twitch-adblock'),
    'startup Turbo-overlay fixture unexpectedly began in blocked-clean state');
  const style = harness.document.documentElement.children.find((node) => node.id === 'wo-twitch-adblock-css');
  assert(style && typeof style.textContent === 'string' && style.textContent,
    'startup Twitch ad CSS did not mount before the first worker state');
  const hideEnd = style.textContent.indexOf('{display:none!important');
  assert(hideEnd > 0, 'startup Twitch ad CSS hide rule is missing');
  const startupSelectors = splitSelectorList(style.textContent.slice(0, hideEnd));
  const turboOverlaySelector = '.video-player__overlay .player-overlay-background:has(' +
    '> div[class^="Layout-"] > div[class^="Layout-"] > div[class^="Layout-"]' +
    ' > a:is([href*="/how-to-allow-ads-browser"],[href="https://www.twitch.tv/turbo"]))';
  assert(startupSelectors.includes(turboOverlaySelector),
    'the Twitch Turbo/allow-ads house overlay waits for blocked-clean before it is hidden');

  for (const unsafeGeneric of [
    '[data-a-target*="video-ad" i]',
    '[aria-label*="advertisement" i]',
    '.video-player__ad-info-container',
    '.picture-by-picture-player',
    '[data-a-target="pbyp-player-instance"]',
    '.picture-by-picture-overlay',
  ]) {
    assert(!startupSelectors.some((selector) => selector.includes(unsafeGeneric)),
      'generic ancestor-capable ad chrome escaped its blocked-clean gate: ' + unsafeGeneric);
  }
});

test('media-amazon direct and child sources are guarded without pausing attached media', () => {
  const harness = createPageHarness();
  const direct = harness.createVideo({
    currentSrc: 'https://cdn.media-amazon.com/twitch/direct-ad.mp4',
    volume: 0.65,
  });
  harness.fireMedia('loadedmetadata', direct);
  assertGuarded(direct, 'direct media-amazon video');
  assert(direct.pauseCalls === 0, 'attached direct ad video was paused');

  const childBacked = harness.createVideo({ volume: 0.4 });
  const source = harness.addSource(childBacked,
    'https://delivery.media-amazon.com/twitch/child-source-ad.mp4');
  harness.state.mutationObservers[0].trigger([{
    type: 'childList',
    target: childBacked,
    addedNodes: [source],
  }]);
  assertGuarded(childBacked, 'child-source media-amazon video');
  assert(childBacked.pauseCalls === 0, 'attached child-source ad video was paused');
});

test('active Stream Display Ad shell rescans, guards, and restores with reversed video order', () => {
  const harness = createPageHarness();
  const creative = harness.createVideo({
    currentSrc: 'blob:https://www.twitch.tv/display-creative',
    inPlayer: true,
    volume: 1,
  });
  const live = harness.createVideo({
    currentSrc: 'blob:https://www.twitch.tv/live-stream',
    inPlayer: true,
    label: 'Twitch video player',
    volume: 0.7,
  });
  const originalCreative = videoPresentation(creative);

  // Twitch keeps a stream-display scaffold with wrapper-hidden on normal pages.
  // With no active signal, a second video must remain untouched.
  harness.fireMedia('loadedmetadata', creative);
  equal(videoPresentation(creative), originalCreative,
    'persistent hidden SDA scaffold misclassified the second video');

  const shell = harness.document.createElement('div');
  shell.setAttribute('data-test-selector', 'sda-wrapper');
  shell.setAttribute('class', 'stream-display-ad__wrapper');
  harness.setStreamDisplayAdSignal(true);
  harness.state.mutationObservers[0].trigger([{
    type: 'childList',
    target: harness.document.documentElement,
    addedNodes: [shell],
    removedNodes: [],
  }]);
  assertGuarded(creative, 'stream-display creative');
  assert(live.getAttribute('data-wo-twitch-independent-ad') === null && live.volume === 0.7,
    'stream-display fallback altered the blob-backed live stream');

  shell.setAttribute('class', 'stream-display-ad__wrapper stream-display-ad__wrapper-hidden');
  harness.setStreamDisplayAdSignal(false);
  harness.state.mutationObservers[0].trigger([{
    type: 'attributes',
    target: shell,
    attributeName: 'class',
  }]);
  equal(videoPresentation(creative), originalCreative,
    'SDA shell deactivation did not restore the creative video exactly');
  assert(MODULE_SOURCE.includes('[class*="video-player"][class*="display-ad" i]'),
    'stream-display fallback no longer restores the live player to full size');
});

test('label fallback requires a distinct blob primary and never guards primary or unresolved video', () => {
  const withoutPrimary = createPageHarness();
  const loneLabel = withoutPrimary.createVideo({
    currentSrc: 'https://video-edge-fixture.ttvnw.net/live/labeled-secondary.mp4',
    label: 'Video Advertisement',
  });
  withoutPrimary.fireMedia('playing', loneLabel);
  assert(loneLabel.getAttribute('data-wo-twitch-independent-ad') === null,
    'label-only video was guarded without a distinct blob primary');

  const harness = createPageHarness();
  const primary = harness.createVideo({
    currentSrc: 'blob:https://www.twitch.tv/primary-player',
    label: 'Video Advertisement',
    inPlayer: true,
  });
  harness.fireMedia('playing', primary);
  assert(primary.getAttribute('data-wo-twitch-independent-ad') === null,
    'primary blob video was guarded by its label');
  assert(primary.muted === false && primary.volume === 1 && primary.pauseCalls === 0,
    'primary blob video presentation/playback was changed');

  const secondary = harness.createVideo({
    currentSrc: 'https://video-edge-fixture.ttvnw.net/live/labeled-secondary.mp4',
    label: 'This advertisement supports the streamer',
  });
  harness.fireMedia('playing', secondary);
  assertGuarded(secondary, 'labeled non-blob secondary video');

  const unresolved = harness.createVideo({ label: 'Video Advertisement' });
  harness.fireMedia('playing', unresolved);
  assert(unresolved.getAttribute('data-wo-twitch-independent-ad') === null,
    'unresolved label-only video was guarded without a concrete non-blob source');
  assert(unresolved.muted === false && unresolved.volume === 1 && unresolved.pauseCalls === 0,
    'unresolved label-only video presentation/playback was changed');

  const css = harness.document.head.children.find((node) => node.id === 'wo-twitch-adblock-css');
  const videoRootSelectors = css ? css.textContent.slice(0, css.textContent.indexOf('{display:none!important'))
    .split(',').filter((selector) => /^\s*video\[(?:aria-label|src)/i.test(selector)) : [];
  assert(css && videoRootSelectors.length === 0,
    'blanket video CSS bypasses the independent-video source/primary safety checks');
});

test('guard re-silences volume changes, restores on source reuse, and restores exactly on toggle-off', () => {
  const harness = createPageHarness();
  const video = harness.createVideo({
    currentSrc: 'https://cdn.media-amazon.com/twitch/reused-ad.mp4',
    defaultMuted: false,
    muted: false,
    volume: 0.37,
    style: {
      display: { value: 'inline-flex', priority: 'important' },
      visibility: { value: 'visible', priority: '' },
      'pointer-events': { value: 'auto', priority: 'important' },
    },
  });
  const original = videoPresentation(video);
  harness.fireMedia('playing', video);
  assertGuarded(video, 'initial independent ad');

  video.defaultMuted = false;
  video.muted = false;
  video.volume = 0.9;
  harness.fireMedia('volumechange', video);
  assertGuarded(video, 'volumechange independent ad');
  assert(video.pauseCalls === 0, 'attached ad was paused while being re-silenced');

  video.currentSrc = 'blob:https://www.twitch.tv/reused-primary';
  harness.fireMedia('loadstart', video);
  equal(videoPresentation(video), original, 'source reuse did not restore exact original presentation state');
  assert(video.pauseCalls === 0, 'attached reused video was paused during restoration');

  video.currentSrc = 'https://cdn.media-amazon.com/twitch/reused-ad-again.mp4';
  harness.fireMedia('loadedmetadata', video);
  assertGuarded(video, 'reused independent ad');
  harness.window.__WO_CONFIG__.twitchAdBlock = false;
  harness.sendConfig(harness.window.__WO_CONFIG__);
  equal(videoPresentation(video), original, 'toggle-off did not restore exact original presentation state');
  assert(video.pauseCalls === 0, 'toggle-off paused an attached guarded video');
  assert(harness.state.mutationObservers[0].disconnected === true,
    'toggle-off did not disconnect the independent-video observer');
});

test('toggle-off pauses then restores a detached ad before blob-video reuse', () => {
  const harness = createPageHarness(undefined, { fakeClock: true, now: 1000 });
  const video = harness.createVideo({
    currentSrc: 'https://cdn.media-amazon.com/twitch/detached-toggle-ad.mp4',
    defaultMuted: false,
    muted: false,
    volume: 0.42,
    style: {
      display: { value: 'inline-block', priority: '' },
      visibility: { value: 'visible', priority: 'important' },
      'pointer-events': { value: 'auto', priority: '' },
    },
  });
  const original = videoPresentation(video);
  harness.fireMedia('playing', video);
  assertGuarded(video, 'toggle-off detached fixture');

  video.operations.length = 0;
  video.pauseCalls = 0;
  video.isConnected = false;
  harness.window.__WO_CONFIG__.twitchAdBlock = false;
  harness.sendConfig(harness.window.__WO_CONFIG__);
  assertDetachedCleanup(video, original, 'toggle-off detached cleanup');

  video.currentSrc = 'blob:https://www.twitch.tv/reused-after-toggle';
  video.isConnected = true;
  harness.fireMedia('loadstart', video);
  assertDetachedCleanup(video, original, 'toggle-off blob reuse');
});

test('10-second prune pauses then restores a detached ad before blob-video reuse', () => {
  const harness = createPageHarness(undefined, { fakeClock: true, now: 1000 });
  const video = harness.createVideo({
    currentSrc: 'https://delivery.media-amazon.com/twitch/detached-prune-ad.mp4',
    defaultMuted: false,
    muted: false,
    volume: 0.42,
    style: {
      display: { value: 'inline-block', priority: '' },
      visibility: { value: 'visible', priority: 'important' },
      'pointer-events': { value: 'auto', priority: '' },
    },
  });
  const original = videoPresentation(video);
  harness.fireMedia('playing', video);
  assertGuarded(video, 'timed-prune detached fixture');

  video.operations.length = 0;
  video.pauseCalls = 0;
  video.isConnected = false;
  harness.state.mutationObservers[0].trigger([{
    type: 'childList',
    target: harness.document.documentElement,
    addedNodes: [],
  }]);
  harness.advance(9999);
  assert(video.pauseCalls === 0, 'detached ad was pruned before the 10-second grace period');
  assert(video.getAttribute('data-wo-twitch-independent-ad') === 'true' &&
    video.style.getPropertyValue('display') === 'none' && video.muted === true && video.volume === 0,
  'detached ad lost suppression before its prune deadline');

  harness.advance(1);
  assertDetachedCleanup(video, original, '10-second detached prune');
  video.currentSrc = 'blob:https://www.twitch.tv/reused-after-prune';
  video.isConnected = true;
  harness.fireMedia('loadstart', video);
  assertDetachedCleanup(video, original, 'pruned blob reuse');
});

/* Steadier playback. Measured live: in Low Latency mode a clean backup (no prefetch hints) ran
   with under one segment buffered through every ad break and stalled on any hiccup; with Low
   Latency off the same breaks held a 3 s floor. Twitch reads IG.get('lowLatencyModeEnabled', true)
   from localStorage, so only an unset value is answered 'false', and nothing is ever written. */
function storageHarness(config, harnessOptions) {
  class HarnessStorage {
    constructor() { this.data = new Map(); }
    getItem(key) { return this.data.has(String(key)) ? this.data.get(String(key)) : null; }
    setItem(key, value) { this.data.set(String(key), String(value)); }
  }
  const nativeGetItem = HarnessStorage.prototype.getItem;
  const seed = (harnessOptions && harnessOptions.seedStorage) || {};
  const harness = createPageHarness(config, Object.assign({}, harnessOptions, {
    configureWindow(window) {
      window.Storage = HarnessStorage;
      window.localStorage = new HarnessStorage();
      for (const key of Object.keys(seed)) window.localStorage.setItem(key, seed[key]);
    },
  }));
  return { harness, window: harness.window, nativeGetItem, other: new HarnessStorage() };
}

function loadReplacementTwitchModule(harness) {
  const parts = MANIFEST.version.split('.').map(Number);
  parts[2]++;
  const replacementVersion = parts.join('.');
  const source = MODULE_SOURCE.replace(/const VERSION = '[^']+';/,
    "const VERSION = '" + replacementVersion + "';");
  assert(source !== MODULE_SOURCE, 'replacement Twitch module did not receive a newer version');
  vm.runInContext(source, harness.sandbox, { filename: 'replacement-twitch-adblock.js' });
  return replacementVersion;
}

/* What 1.0.0 and 1.0.1 shipped: a teardown that released listeners and timers but left fetch, XHR
   open, Worker and getItem installed, bound to settings the copy no longer heard, and left its
   stylesheets mounted -- so its disposer carried no __woReleases mark. Built from the current
   source with only the hook and stylesheet release and the mark taken out, so the hooks and sheets
   are the real ones. */
const LEGACY_TWITCH_VERSION = '0.0.0-legacy-teardown';
function legacyTwitchSource() {
  const hookRelease = '    woDisposed = true;\n' +
    '    for (const restore of woRestore.splice(0, woRestore.length)) {\n' +
    '      try { restore(); } catch (_) {}\n' +
    '    }\n';
  const styleRelease = '  woHold({ disconnect() { unmountStyle(adCss); unmountStyle(adChromeCss); } });\n';
  const releaseMark = "  Object.defineProperty(window.__wardenOneTwitchAdblockDispose, '__woReleases', { value: true });\n";
  assert(MODULE_SOURCE.includes(hookRelease), 'legacy fixture could not find the hook release to remove');
  assert(MODULE_SOURCE.includes(styleRelease), 'legacy fixture could not find the stylesheet release to remove');
  assert(MODULE_SOURCE.includes(releaseMark), 'legacy fixture could not find the release mark to remove');
  return MODULE_SOURCE.replace(hookRelease, '').replace(styleRelease, '').replace(releaseMark, '')
    .replace(/const VERSION = '[^']+';/, "const VERSION = '" + LEGACY_TWITCH_VERSION + "';");
}

/* The <style> elements a Twitch copy mounts, in the places it mounts them. */
const TWITCH_STYLE_IDS = ['wo-twitch-adblock-css', 'wo-twitch-ad-chrome'];
function mountedTwitchStyles(harness) {
  return harness.root.children.filter((node) => node.tagName === 'STYLE' && TWITCH_STYLE_IDS.includes(node.id));
}

/* Starts a clean ad break on a fresh player worker, which is what mounts the ad-chrome sheet. */
function startCleanAdBreak(harness, url) {
  const worker = new harness.window.Worker(url);
  worker.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: harness.window.__wardenOneTwitchAdblockReady, type: 'ad-state', state: 'blocked-clean' },
    stopImmediatePropagation() {},
  });
  return worker;
}

function announceWorkerReady(worker, version) {
  worker.dispatchEvent({
    type: 'message',
    data: { __woTwitchAdblock: version, type: 'ready' },
    stopImmediatePropagation() {},
  });
}

function setTwitchConfig(harness, patch) {
  harness.window.__WO_CONFIG__ = Object.assign({}, harness.window.__WO_CONFIG__, patch);
  harness.sendConfig(harness.window.__WO_CONFIG__);
}

test('steadier playback answers an unset Twitch Low Latency preference with off', () => {
  const { window } = storageHarness();
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'false', 'unset Low Latency preference was not answered off');
  equal(window.localStorage.getItem('volume'), null, 'an unrelated key was changed');
  equal(window.localStorage.data.has('lowLatencyModeEnabled'), false, 'the preference was written to storage');
});

test('steadier playback keeps a Low Latency choice the viewer made in Twitch', () => {
  const { window } = storageHarness();
  window.localStorage.setItem('lowLatencyModeEnabled', 'true');
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'true', 'an explicit Low Latency choice was overridden');
  window.localStorage.setItem('lowLatencyModeEnabled', 'false');
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'false', 'an explicit off choice was not kept');
});

test('steadier playback leaves other storage and the switched-off cases alone', () => {
  const on = storageHarness();
  equal(on.other.getItem('lowLatencyModeEnabled'), null, 'a storage object other than localStorage was answered');
  equal(storageHarness({ twitchSteadyPlayback: false }).window.localStorage.getItem('lowLatencyModeEnabled'), null,
    'switching steadier playback off did not restore Twitch\'s default');
  equal(storageHarness({ twitchAdBlock: false }).window.localStorage.getItem('lowLatencyModeEnabled'), null,
    'the preference was answered with the ad blocker off');
  equal(storageHarness({ enabled: false }).window.localStorage.getItem('lowLatencyModeEnabled'), null,
    'the preference was answered with WardenOne off');
});

test('steadier playback honors a saved off setting at module startup', () => {
  const { window } = storageHarness({ twitchSteadyPlayback: false });
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null,
    'startup answered Low Latency off before the saved setting was available');
});

test('steadier playback stays native until authoritative config arrives', () => {
  const { harness, window } = storageHarness({ __configReady: false, twitchSteadyPlayback: true });
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null,
    'placeholder config applied the Steady Playback default before authentication');

  window.__WO_CONFIG__ = Object.assign({}, window.__WO_CONFIG__, {
    __configReady: true,
    twitchSteadyPlayback: true,
  });
  harness.sendConfig(harness.window.__WO_CONFIG__);
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'false',
    'authoritative enabled setting did not activate the preference hook');

  window.__WO_CONFIG__.twitchSteadyPlayback = false;
  harness.sendConfig(harness.window.__WO_CONFIG__);
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null,
    'authoritative disabled setting did not restore native preference behavior');
});

/* Twitch reads the preference while its player starts, often before this load's settings arrive.
   Measured live: of two tabs opened together one ran Low Latency for its whole session and stalled
   at each switch to the clean stream. The last setting that did arrive stands in until they come. */
test('steadier playback remembers the last setting that arrived for the next start-up', () => {
  const { harness, window } = storageHarness({ __configReady: false, twitchSteadyPlayback: true });
  equal(window.localStorage.getItem('__woTwitchSteadyPlayback'), null, 'a placeholder setting was remembered');
  setTwitchConfig(harness, { __configReady: true, twitchSteadyPlayback: true });
  equal(window.localStorage.getItem('__woTwitchSteadyPlayback'), '1', 'an arrived on setting was not remembered');
  setTwitchConfig(harness, { twitchSteadyPlayback: false });
  equal(window.localStorage.getItem('__woTwitchSteadyPlayback'), '0', 'an arrived off setting was not remembered');
  equal(window.localStorage.data.has('lowLatencyModeEnabled'), false, 'Twitch\'s own preference was written');
});

test('a remembered setting answers Twitch\'s start-up read before this load\'s settings arrive', () => {
  for (const [remembered, expected] of [['1', 'false'], ['0', null]]) {
    const { harness, window } = storageHarness({ __configReady: false, twitchSteadyPlayback: true }, {
      seedStorage: { __woTwitchSteadyPlayback: remembered },
    });
    equal(window.localStorage.getItem('lowLatencyModeEnabled'), expected,
      'start-up read did not follow the remembered setting ' + remembered);
    setTwitchConfig(harness, { __configReady: true, twitchSteadyPlayback: remembered !== '1' });
    equal(window.localStorage.getItem('lowLatencyModeEnabled'), remembered === '1' ? null : 'false',
      'the arrived setting did not take over from the remembered one');
    equal(window.localStorage.data.has('lowLatencyModeEnabled'), false, 'Twitch\'s own preference was written');
  }
});

test('steadier playback follows a live settings change and keeps a native-looking hook', () => {
  const { harness, window, nativeGetItem } = storageHarness();
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'false', 'precondition: answered off');
  window.__WO_CONFIG__ = Object.assign({}, window.__WO_CONFIG__, { twitchSteadyPlayback: false });
  harness.sendConfig(harness.window.__WO_CONFIG__);
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null, 'a live switch-off was not honored');
  const hook = window.Storage.prototype.getItem;
  assert(hook !== nativeGetItem, 'precondition: the hook is installed');
  equal(hook.name, 'getItem', 'hook name gives it away');
  equal(hook.toString(), Function.prototype.toString.call(nativeGetItem), 'hook source gives it away');
});

test('steadier playback restores the native hook on dispose', () => {
  const { window, nativeGetItem } = storageHarness();
  assert(window.Storage.prototype.getItem !== nativeGetItem, 'precondition: the hook is installed');
  window.__wardenOneTwitchAdblockDispose();
  assert(window.Storage.prototype.getItem === nativeGetItem,
    'dispose did not restore the native storage method');
});

test('steadier playback restores its hook before a replacement module installs', () => {
  const { harness, window, nativeGetItem } = storageHarness({ twitchSteadyPlayback: false });
  const oldHook = window.Storage.prototype.getItem;
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null, 'precondition: old module leaves the preference native');

  window.__WO_CONFIG__ = Object.assign({}, window.__WO_CONFIG__, { twitchSteadyPlayback: true });
  const replacementVersion = loadReplacementTwitchModule(harness);

  assert(window.__wardenOneTwitchAdblockReady === replacementVersion,
    'replacement Twitch module did not install');
  assert(window.Storage.prototype.getItem !== oldHook, 'replacement module reused the disposed hook');
  assert(window.Storage.prototype.getItem !== nativeGetItem, 'replacement module did not install its hook');
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'false',
    'replacement module did not control the steady playback preference');
});

test('steadier playback does not restore a hook replaced by the page', () => {
  const { window } = storageHarness();
  const pageGetItem = function pageGetItem() { return 'page replacement'; };
  window.Storage.prototype.getItem = pageGetItem;
  window.__wardenOneTwitchAdblockDispose();
  assert(window.Storage.prototype.getItem === pageGetItem,
    'module teardown overwrote a later page replacement');
});

/* A newer copy releases the older one before installing. The release used to cover listeners,
   timers and getItem but not fetch, XHR open or Worker -- and the newer copy, finding a Twitch
   hook where it expected the browser's, declined to install its own. The tab then ran the old
   hooks on frozen settings while reporting the new version as ready. */
const STANDARD_VIDEO_AD_URL = 'https://edge.ads.twitch.tv/ads/format?afmt=STANDARD_VIDEO&bp=preroll';

test('teardown hands fetch and Worker back exactly as it found them, and XHR is never touched', () => {
  const harness = createPageHarness();
  const { window, natives } = harness;
  const XHR = harness.sandbox.XMLHttpRequest;
  assert(window.fetch !== natives.fetch && window.Worker !== harness.NativeWorker, 'precondition: both hooks are installed');
  assert(XHR.prototype.open === natives.xhrOpen, 'the module replaced the browser\'s XHR open');

  window.__wardenOneTwitchAdblockDispose();
  assert(window.fetch === natives.fetch, 'teardown left the Twitch fetch hook installed');
  assert(XHR.prototype.open === natives.xhrOpen, 'teardown changed the browser\'s XHR open');
  equal(Object.getOwnPropertyDescriptor(window, 'Worker'), natives.workerDescriptor,
    'teardown did not restore the original Worker property');
  assert(window.Worker === harness.NativeWorker, 'teardown left the Twitch Worker accessor installed');
});

test('a newer copy replaces the fetch and Worker hooks of the copy it releases', async () => {
  const harness = createPageHarness();
  const { window, state } = harness;
  const released = { fetch: window.fetch, Worker: window.Worker };

  const replacementVersion = loadReplacementTwitchModule(harness);
  assert(window.__wardenOneTwitchAdblockReady === replacementVersion, 'replacement Twitch module did not install');
  for (const [name, hook, old] of [
    ['fetch', window.fetch, released.fetch],
    ['Worker', window.Worker, released.Worker],
  ]) {
    assert(hook !== old, name + ' still runs the released copy\'s hook');
    assert(hook.__woTwitchCurrent === replacementVersion, name + ' hook did not come from the replacement copy');
  }

  /* Each new hook wraps the browser's own, not the released copy's. */
  await window.fetch('https://www.twitch.tv/fixture-ordinary.json');
  assert(state.fetchCalls.length === 1, 'an ordinary request did not reach native fetch exactly once');
  const worker = new window.Worker('blob:https://www.twitch.tv/replacement-player');
  const wrapper = state.blobSources.get(worker.url) || '';
  assert(worker instanceof harness.NativeWorker && state.blobSources.size === 1,
    'the player worker was wrapped more than once');
  assert(wrapper.includes(JSON.stringify(replacementVersion)) && !wrapper.includes(JSON.stringify(MANIFEST.version)),
    'the player worker was wrapped by the released copy');

  /* The replacement's settings are the ones in force. The released copy stopped listening, so any
     hook of its still in the chain would keep answering ads after the switch-off. */
  announceWorkerReady(worker, replacementVersion);
  assert((await window.fetch(STANDARD_VIDEO_AD_URL)).status === 204 && state.fetchCalls.length === 1,
    'the replacement copy did not answer the ad request locally');

  setTwitchConfig(harness, { twitchAdBlock: false });
  const passed = await window.fetch(STANDARD_VIDEO_AD_URL);
  assert(passed.status === 200 && state.fetchCalls.length === 2,
    'switching the ad blocker off left an ad request answered by a stale hook');
  const offWorker = new window.Worker('blob:https://www.twitch.tv/replacement-player-off');
  assert(offWorker.url === 'blob:https://www.twitch.tv/replacement-player-off',
    'switching the ad blocker off left player workers wrapped by a stale hook');
});

/* A released copy stops hearing settings, so a stylesheet it left mounted kept hiding and reshaping
   the page after the ad blocker was switched off in that tab, until the page was reloaded. */
test('a newer copy takes the stylesheets of the copy it releases out of the page', () => {
  const harness = createPageHarness();
  startCleanAdBreak(harness, 'blob:https://www.twitch.tv/released-styles-player');
  const released = mountedTwitchStyles(harness);
  equal(released.map((node) => node.id).sort(), TWITCH_STYLE_IDS.slice().sort(),
    'precondition: the first copy mounted both of its stylesheets');

  const replacementVersion = loadReplacementTwitchModule(harness);
  assert(harness.window.__wardenOneTwitchAdblockReady === replacementVersion, 'replacement Twitch module did not install');
  assert(released.every((node) => !node.isConnected && node.parentElement === null),
    'the released copy left a stylesheet mounted');
  const current = mountedTwitchStyles(harness);
  assert(current.length === 1 && current[0].id === 'wo-twitch-adblock-css' && !released.includes(current[0]),
    'the replacement did not mount exactly its own ad stylesheet');

  setTwitchConfig(harness, { twitchAdBlock: false });
  const off = mountedTwitchStyles(harness);
  assert(off.length === 1 && off.every((node) => node.disabled),
    'switching the ad blocker off left a WardenOne Twitch stylesheet applied');

  /* The replacement's own ad-chrome sheet arrives with its own first clean break, and goes with it. */
  setTwitchConfig(harness, { twitchAdBlock: true });
  startCleanAdBreak(harness, 'blob:https://www.twitch.tv/replacement-styles-player');
  const chrome = mountedTwitchStyles(harness).filter((node) => node.id === 'wo-twitch-ad-chrome');
  assert(chrome.length === 1 && !released.includes(chrome[0]),
    'the replacement\'s clean break did not mount exactly one ad-chrome stylesheet of its own');
  harness.window.__wardenOneTwitchAdblockDispose();
  assert(mountedTwitchStyles(harness).length === 0, 'teardown left a stylesheet the copy mounted');
});

test('a released copy cannot mount its stylesheet once the document gains a root', () => {
  const harness = createPageHarness(null, { rootless: true });
  const { document } = harness;
  const releasedMount = (document.listeners.get('readystatechange') || []).slice();
  assert(releasedMount.length === 1, 'precondition: the first copy waits on readystatechange to mount its stylesheet');

  loadReplacementTwitchModule(harness);
  assert(!(document.listeners.get('readystatechange') || []).includes(releasedMount[0]),
    'teardown left the released copy listening for readystatechange');

  /* Called directly, as a browser would run an event it had already queued for the listener. */
  harness.attachRoot();
  releasedMount[0].call(document, { type: 'readystatechange', target: document });
  assert(mountedTwitchStyles(harness).length === 0, 'the released copy mounted its stylesheet after teardown');

  document.dispatchEvent({ type: 'readystatechange', target: document });
  const current = mountedTwitchStyles(harness);
  assert(current.length === 1 && current[0].id === 'wo-twitch-adblock-css' && !current[0].disabled,
    'the replacement did not mount its own stylesheet once the document had a root');
});

test('a released copy goes inert where the page has wrapped over its hooks', async () => {
  const harness = createPageHarness();
  const { window, state } = harness;
  const XHR = harness.sandbox.XMLHttpRequest;
  const released = { fetch: window.fetch, open: XHR.prototype.open, Worker: window.Worker };
  const pageFetch = function fetch() { return released.fetch.apply(this, arguments); };
  const pageOpen = function open() { return released.open.apply(this, arguments); };
  const pageWorker = { configurable: true, enumerable: false, get() { return released.Worker; } };
  window.fetch = pageFetch;
  XHR.prototype.open = pageOpen;
  Object.defineProperty(window, 'Worker', pageWorker);

  window.__wardenOneTwitchAdblockDispose();
  assert(window.fetch === pageFetch, 'teardown overwrote a later page fetch wrapper');
  assert(XHR.prototype.open === pageOpen, 'teardown overwrote a later page XHR open wrapper');
  assert(Object.getOwnPropertyDescriptor(window, 'Worker').get === pageWorker.get,
    'teardown overwrote a later page Worker accessor');

  /* Still reachable through the page's wrappers, the released hooks now only pass through. */
  const response = await window.fetch(STANDARD_VIDEO_AD_URL);
  assert(response.status === 200 && state.fetchCalls.length === 1,
    'a released fetch hook still answered an ad request');
  const url = 'blob:https://www.twitch.tv/cached-released-constructor';
  const worker = new window.Worker(url);
  assert(worker instanceof harness.NativeWorker && worker.url === url && state.blobSources.size === 0,
    'a released Worker hook still wrapped a player worker');
});

test('teardown hands a late Worker wrapper back as the page\'s Worker', () => {
  const harness = createPageHarness();
  const { window, state } = harness;
  const Inner = window.Worker;
  const lateCalls = [];
  function LateWorker(url, options) {
    lateCalls.push(String(url));
    return new Inner(url, options);
  }
  window.Worker = LateWorker;
  assert(window.Worker !== LateWorker, 'precondition: the accessor took the late wrapper as its delegate');

  window.__wardenOneTwitchAdblockDispose();
  assert(window.Worker === LateWorker, 'teardown dropped the page\'s late Worker wrapper');
  const url = 'blob:https://www.twitch.tv/late-wrapper-after-teardown';
  const worker = new window.Worker(url);
  assert(lateCalls.length === 1 && worker.url === url && state.workerInstances.length === 1,
    'the late wrapper did not reach the native Worker exactly once through the released hook');
});

/* A copy that cannot release its hooks is not replaced in place. Its fetch and getItem hooks keep
   the browser's functions in a closure, so a newer copy could only stack on top -- and once the old
   copy's listeners were released, the layer underneath kept answering ad requests and Low Latency
   whatever the switches said. So the newer copy steps aside and the tab keeps the old copy, whole
   and still listening, until it reloads. */
test('a newer copy leaves an older one that cannot release its hooks in charge', () => {
  const { harness, window } = storageHarness(null, { moduleSource: legacyTwitchSource() });
  const { state } = harness;
  const XHR = harness.sandbox.XMLHttpRequest;
  startCleanAdBreak(harness, 'blob:https://www.twitch.tv/legacy-styles-player');
  const legacy = {
    fetch: window.fetch,
    open: XHR.prototype.open,
    Worker: window.Worker,
    getItem: window.Storage.prototype.getItem,
    dispose: window.__wardenOneTwitchAdblockDispose,
    styles: mountedTwitchStyles(harness),
  };
  assert(legacy.Worker.__woTwitchCurrent === LEGACY_TWITCH_VERSION && legacy.fetch.__woTwitchCurrent === LEGACY_TWITCH_VERSION,
    'precondition: the legacy copy hooked the page');
  assert(legacy.styles.length === 2, 'precondition: the legacy copy mounted both of its stylesheets');
  assert(legacy.dispose.__woReleases !== true, 'precondition: the legacy disposer carries no release mark');

  vm.runInContext(MODULE_SOURCE, harness.sandbox, { filename: 'twitch-adblock.js' });
  equal(window.__wardenOneTwitchAdblockReady, LEGACY_TWITCH_VERSION, 'the current copy installed over a legacy copy');
  assert(window.fetch === legacy.fetch && XHR.prototype.open === legacy.open && window.Worker === legacy.Worker &&
    window.Storage.prototype.getItem === legacy.getItem && window.__wardenOneTwitchAdblockDispose === legacy.dispose,
  'the current copy stacked a hook on a legacy copy it cannot release');
  const styles = mountedTwitchStyles(harness);
  assert(styles.length === 2 && styles.every((node) => legacy.styles.includes(node)),
    'the current copy changed the legacy copy\'s stylesheets');

  const before = state.blobSources.size;
  const worker = new window.Worker('blob:https://www.twitch.tv/after-legacy-player');
  const wrapper = state.blobSources.get(worker.url) || '';
  assert(state.blobSources.size === before + 1 && wrapper.includes(JSON.stringify(LEGACY_TWITCH_VERSION)) &&
    !wrapper.includes(JSON.stringify(MANIFEST.version)),
  'a player worker was not wrapped exactly once, by the copy left in charge');
});

test('a legacy copy left in charge still follows the switches', async () => {
  const { harness, window } = storageHarness(null, { moduleSource: legacyTwitchSource() });
  const { state } = harness;
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'false', 'precondition: legacy steadier playback is on');
  assert((await window.fetch(STANDARD_VIDEO_AD_URL)).status === 204 && state.fetchCalls.length === 0,
    'precondition: the legacy ad blocker answers ad requests');

  vm.runInContext(MODULE_SOURCE, harness.sandbox, { filename: 'twitch-adblock.js' });
  setTwitchConfig(harness, { twitchAdBlock: false, twitchSteadyPlayback: false });

  const passed = await window.fetch(STANDARD_VIDEO_AD_URL);
  assert(passed.status === 200 && state.fetchCalls.length === 1,
    'with the ad blocker off, an ad request did not reach the browser\'s fetch');
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null,
    'with steadier playback off, Low Latency was still answered off');
  const offUrl = 'blob:https://www.twitch.tv/legacy-player-off';
  assert(new window.Worker(offUrl).url === offUrl, 'with the ad blocker off, a player worker was still wrapped');

  setTwitchConfig(harness, { twitchAdBlock: true, twitchSteadyPlayback: true });
  assert((await window.fetch(STANDARD_VIDEO_AD_URL)).status === 204 && state.fetchCalls.length === 1,
    'switching the ad blocker back on was not heard');
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), 'false', 'switching steadier playback back on was not heard');
});

/* A disposer can carry the mark and still fail. Whatever it did not release is still live, so the
   newer copy must not stack on it: the running copy stays in charge, hooks and settings intact. */
test('a marked disposer that throws keeps the newer copy out', async () => {
  const { harness, window } = storageHarness();
  const { state } = harness;
  const XHR = harness.sandbox.XMLHttpRequest;
  const running = {
    fetch: window.fetch, open: XHR.prototype.open, Worker: window.Worker, getItem: window.Storage.prototype.getItem,
  };
  let attempts = 0;
  const failing = () => { attempts++; throw new Error('teardown failed'); };
  Object.defineProperty(failing, '__woReleases', { value: true });
  window.__wardenOneTwitchAdblockDispose = failing;

  loadReplacementTwitchModule(harness);
  equal(attempts, 1, 'the newer copy did not try the marked disposer exactly once');
  equal(window.__wardenOneTwitchAdblockReady, MANIFEST.version, 'the newer copy installed after a failed teardown');
  assert(window.fetch === running.fetch && XHR.prototype.open === running.open && window.Worker === running.Worker &&
    window.Storage.prototype.getItem === running.getItem, 'the newer copy stacked a hook after a failed teardown');

  assert((await window.fetch(STANDARD_VIDEO_AD_URL)).status === 204 && state.fetchCalls.length === 0,
    'the running copy stopped answering ad requests');
  setTwitchConfig(harness, { twitchAdBlock: false, twitchSteadyPlayback: false });
  assert((await window.fetch(STANDARD_VIDEO_AD_URL)).status === 200 && state.fetchCalls.length === 1,
    'the running copy stopped following the ad blocker switch');
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null, 'the running copy stopped following steadier playback');
});

test('dedicated module installs no React/reload/polling recovery', () => {
  const harness = createPageHarness();
  assert(harness.state.intervals === 0, 'module installed a setInterval watchdog');
  assert(!/\bsetSrc\s*\(/.test(MODULE_SOURCE), 'module calls React player setSrc');
  assert(!/(?:window\.)?location\.(?:reload|assign|replace)\s*\(/.test(MODULE_SOURCE),
    'module performs a page navigation/reload');
  assert(!/history\.(?:go|back|forward|pushState|replaceState)\s*\(/.test(MODULE_SOURCE),
    'module navigates browser history');
  // The claim is that this module never polls. Since it gained a woInterval helper so teardown
  // can clear timers, a bare "contains no setInterval" search now matches the helper's own
  // declaration rather than any polling. What matters is that nothing CALLS it, and that the one
  // raw setInterval in the file is the helper.
  assert(!/woInterval\(/.test(MODULE_SOURCE), 'module contains a polling interval');
  assert((MODULE_SOURCE.match(/\bsetInterval\s*\(/g) || []).length <= 1,
    'module has a raw polling interval outside the teardown helper');
  assert(!/__react|_reactRootContainer|mediaPlayerInstance/i.test(MODULE_SOURCE),
    'module depends on Twitch React internals');
});

test('only authenticated configuration changes Twitch protection state', () => {
  const harness = createPageHarness();
  const css = () => mountedTwitchStyles(harness).find(node => node.id === 'wo-twitch-adblock-css');
  assert(css() && !css().disabled, 'signed initial configuration enables protection');
  const post = data => harness.window.dispatchEvent({ type: 'message', source: harness.window, data });
  harness.sendConfig({ enabled: false });
  assert(css().disabled, 'legitimate off switch applies');
  const old = auth.configMessage(harness.signer, harness.authToken, { enabled: false });
  post(old);
  harness.sendConfig({ enabled: true });
  for (const message of [
    { source: 'wardenone-handshake', token: 'attacker-picked' },
    { source: 'wardenone', kind: 'config', token: 'attacker-picked', overrides: { enabled: false } },
    { ...old, seq: 1000000, mac: '0'.repeat(64) }, { ...old, mac: undefined }, old,
  ]) post(message);
  harness.window.__WO_CONFIG__ = { enabled: false, twitchAdBlock: false, __configReady: true };
  harness.document.dispatchEvent({ type: 'wo-config-change', detail: { config: harness.window.__WO_CONFIG__ } });
  assert(!css().disabled, 'handshakes, forgery, replay and page globals cannot disable protection');
  harness.sendConfig({ enabled: false });
  assert(css().disabled, 'a rejected forgery does not prevent the next legitimate toggle');
});

/* No settings used to mean on, so a request made before the bridge answered was rewritten even
   for a viewer who had switched Twitch blocking off. */
const settle = () => new Promise((resolve) => setImmediate(resolve));
const GQL_FIXTURE_URL = 'https://gql.twitch.tv/gql';

test('an ad request made before settings arrive waits for them and is then answered', async () => {
  const harness = createPageHarness({ __configReady: false });
  const css = () => mountedTwitchStyles(harness).find((node) => node.id === 'wo-twitch-adblock-css');
  assert(css() && css().disabled, 'ad cosmetics applied before settings arrived');
  let answered = null;
  const held = harness.window.fetch(STANDARD_VIDEO_AD_URL).then((response) => (answered = response));
  await settle();
  assert(answered === null, 'the ad request was answered before settings arrived');
  equal(harness.state.fetchCalls.length, 0, 'the ad request went out before settings arrived');
  harness.sendConfig({ enabled: true, twitchAdBlock: true });
  equal((await held).status, 204, 'the held ad request was not answered once settings said on');
  equal(harness.state.fetchCalls.length, 0, 'the held ad request reached the network');
  assert(!css().disabled, 'ad cosmetics stayed off after settings said on');
});

test('settings that say off release held requests untouched', async () => {
  const harness = createPageHarness({ __configReady: false });
  const adInit = { method: 'GET' };
  const ad = harness.window.fetch(STANDARD_VIDEO_AD_URL, adInit);
  const body = JSON.stringify([fetchAdsOperation('PREROLL')]);
  const gqlInit = { method: 'POST', headers: { 'Client-ID': 'untouched' }, body: body };
  const gql = harness.window.fetch(GQL_FIXTURE_URL, gqlInit);
  await settle();
  equal(harness.state.fetchCalls.length, 0, 'requests that would be rewritten went out before settings arrived');
  harness.sendConfig({ enabled: true, twitchAdBlock: false });
  equal((await ad).status, 200, 'the held ad request was answered locally with Twitch blocking off');
  await gql;
  const adCall = harness.state.fetchCalls.find((call) => call.input === STANDARD_VIDEO_AD_URL);
  const gqlCall = harness.state.fetchCalls.find((call) => call.input === GQL_FIXTURE_URL);
  equal(harness.state.fetchCalls.length, 2, 'held requests were not forwarded exactly once');
  assert(adCall && adCall.init === adInit, 'the held ad request was not forwarded untouched');
  assert(gqlCall && gqlCall.init === gqlInit && gqlCall.init.body === body,
    'the held FetchAds request was not forwarded byte for byte');
  new harness.window.Worker('blob:https://www.twitch.tv/after-settings-off');
  equal(harness.state.blobSources.size, 0, 'a player worker was wrapped after settings said off');
});

test('requests that need no rewrite never wait for settings', async () => {
  const harness = createPageHarness({ __configReady: false });
  const body = JSON.stringify([playbackTokenOperation('site', 'web')]);
  const init = { method: 'POST', headers: { 'Client-ID': 'fixture-client' }, body: body };
  await harness.window.fetch(GQL_FIXTURE_URL, init);
  await harness.window.fetch('https://www.twitch.tv/fixture-asset.js');
  equal(harness.state.fetchCalls.length, 2, 'a request with nothing to rewrite waited for settings');
  assert(harness.state.fetchCalls[0].init === init && harness.state.fetchCalls[0].init.body === body,
    'a token request was changed before settings arrived');
});

test('without settings, held requests go out untouched at the deadline and late settings still apply', async () => {
  const harness = createPageHarness({ __configReady: false });
  const held = harness.window.fetch(STANDARD_VIDEO_AD_URL);
  await settle();
  equal(harness.state.fetchCalls.length, 0, 'precondition: the ad request is held');
  harness.advance(2500);
  equal((await held).status, 200, 'the held ad request did not go out untouched at the deadline');
  equal((await harness.window.fetch(STANDARD_VIDEO_AD_URL)).status, 200,
    'a request after the deadline was rewritten without settings');
  equal(harness.state.fetchCalls.length, 2, 'requests after the deadline were not forwarded');
  harness.sendConfig({ enabled: true, twitchAdBlock: true });
  equal((await harness.window.fetch(STANDARD_VIDEO_AD_URL)).status, 204, 'late settings did not switch blocking on');
  equal(harness.state.fetchCalls.length, 2, 'the ad request after late settings reached the network');
});

test('a player worker made before settings arrive is wrapped inactive and holds its playlists for them', async () => {
  const page = createPageHarness({ __configReady: false });
  const worker = new page.window.Worker('blob:https://www.twitch.tv/early-player');
  const wrapper = page.state.blobSources.get(worker.url) || '';
  assert(wrapper, 'a worker made before settings arrived was not wrapped, so it could never be switched on');
  announceWorkerReady(worker, page.window.__wardenOneTwitchAdblockReady);
  assert(!worker.messages.some((message) => message && message.type === 'config'),
    'the page answered for settings it had not received');
  const runtime = executeWorkerWrapper(wrapper, [], async () => new Response('#EXTM3U\n', { status: 200 }));
  const masterUrl = 'https://usher.ttvnw.net/api/v2/channel/hls/fixturechannel.m3u8?p=early';
  const mediaUrl = 'https://video-edge-fixture.ttvnw.net/v1/playlist/early.m3u8';
  let mediaDone = false;
  const media = runtime.fetch(mediaUrl).then((response) => { mediaDone = true; return response; });
  await runtime.fetch(masterUrl);
  await settle();
  assert(!mediaDone, 'the worker answered a media playlist before settings arrived');
  equal(runtime.state.calls.map((call) => call.url), [masterUrl],
    'the worker held its master or fetched media before settings arrived');
  page.sendConfig({ enabled: true, twitchAdBlock: false });
  const configs = worker.messages.filter((message) => message && message.type === 'config');
  equal(configs.map((message) => message.enabled), [false], 'the worker was not told settings said off');
  runtime.post(configs[0]);
  equal(await (await media).text(), '#EXTM3U\n', 'the held media playlist was not passed through');
  equal(runtime.state.calls.map((call) => call.url), [masterUrl, mediaUrl],
    'the held media playlist was not fetched natively once settings said off');
});

test('a player worker made before settings arrive is switched on when they say on', () => {
  const page = createPageHarness({ __configReady: false });
  const worker = new page.window.Worker('blob:https://www.twitch.tv/early-player-on');
  announceWorkerReady(worker, page.window.__wardenOneTwitchAdblockReady);
  page.sendConfig({ enabled: true, twitchAdBlock: true });
  equal(worker.messages.filter((message) => message && message.type === 'config').map((message) => message.enabled),
    [true], 'the early worker was not switched on by verified settings');
});

/* Measured on a browser that had just started: the settings reached one page after 1.6 s and the next not within 9 s. */
test('until settings arrive the ad blocker is as it was on the last visit', async () => {
  const { harness, window } = storageHarness({ __configReady: false }, { seedStorage: { __woTwitchAdBlock: '1' } });
  const inTime = (promise) => Promise.race([promise, settle().then(() => { throw new Error('it waited for settings'); })]);
  equal((await inTime(window.fetch(STANDARD_VIDEO_AD_URL))).status, 204, 'an ad request went out');
  const small = playbackTokenOperation('picture-by-picture', 'web');
  const answer = await inTime(window.fetch(GQL_FIXTURE_URL, { method: 'POST', body: JSON.stringify([small]) }));
  equal((await answer.json())[0].data.streamPlaybackAccessToken, null, 'the small player got a stream');
  equal(harness.state.fetchCalls.length, 0, 'a request about ads reached the network');
  const worker = new window.Worker('blob:https://www.twitch.tv/remembered-on');
  announceWorkerReady(worker, window.__wardenOneTwitchAdblockReady);
  assert(!worker.messages.some((message) => message && message.type === 'config'), 'a remembered answer was sent as the verified one');
  const mediaUrl = 'https://video-edge-fixture.ttvnw.net/v1/playlist/remembered.m3u8';
  const slot = '#EXT-X-DATERANGE:ID="slot",CLASS="twitch-maf-ad",START-DATE="2026-12-25T12:00:00.000Z"\n';
  const list = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:7\n' + slot +
    '#EXT-X-PROGRAM-DATE-TIME:2026-12-25T12:00:00.000Z\n#EXTINF:2.000,live\nhttps://video-edge-fixture.ttvnw.net/v1/segment/7.ts\n';
  const runtime = executeWorkerWrapper(harness.state.blobSources.get(worker.url), [], async (input) =>
    new Response(/usher/.test(String(input)) ? '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,VIDEO="chunked"\n' + mediaUrl + '\n' : list, { status: 200 }));
  await runtime.fetch('https://usher.ttvnw.net/api/v2/channel/hls/fixturechannel.m3u8?p=remembered');
  const told = await (await inTime(runtime.fetch(mediaUrl))).text();
  assert(told.includes('/segment/7.ts') && !told.includes('twitch-maf-ad'), 'the worker was not working before settings arrived');
});

test('settings that say off end a remembered on, and are remembered', async () => {
  const { harness, window } = storageHarness({ __configReady: false }, { seedStorage: { __woTwitchAdBlock: '1' } });
  const worker = new window.Worker('blob:https://www.twitch.tv/remembered-wrong');
  announceWorkerReady(worker, window.__wardenOneTwitchAdblockReady);
  setTwitchConfig(harness, { __configReady: true, twitchAdBlock: false });
  equal(worker.messages.filter((message) => message && message.type === 'config').map((message) => message.enabled), [false],
    'the worker was not switched off');
  equal((await window.fetch(STANDARD_VIDEO_AD_URL)).status, 200, 'the ad request was still answered here');
  equal(window.localStorage.getItem('__woTwitchAdBlock'), '0', 'off was not remembered');
  setTwitchConfig(harness, { twitchAdBlock: true });
  equal(window.localStorage.getItem('__woTwitchAdBlock'), '1', 'on was not remembered');
});

test('a remembered off, or nothing remembered, waits for the settings', async () => {
  for (const seedStorage of [{ __woTwitchAdBlock: '0' }, {}]) {
    const { harness, window } = storageHarness({ __configReady: false }, { seedStorage: seedStorage });
    const held = window.fetch(STANDARD_VIDEO_AD_URL);
    await settle();
    equal(harness.state.fetchCalls.length, 0, 'the request did not wait');
    setTwitchConfig(harness, { __configReady: true, twitchAdBlock: true });
    equal((await held).status, 204, 'settings that say on were not followed');
  }
});

test('the remembered Low Latency answer follows the ad blocker switch', () => {
  const { harness, window } = storageHarness({ __configReady: false, twitchSteadyPlayback: true });
  setTwitchConfig(harness, { __configReady: true, twitchAdBlock: false, twitchSteadyPlayback: true });
  equal(window.localStorage.getItem('__woTwitchSteadyPlayback'), '0',
    'the next start-up would answer Low Latency off with Twitch blocking switched off');
  equal(window.localStorage.getItem('lowLatencyModeEnabled'), null, 'the preference was answered with the ad blocker off');
});

/* ---- What the page does around a break ---- */

/* A player as Twitch builds it: a container, the live video in it, and a worker that reports to the page. */
function createPlayer(options) {
  const harness = createPageHarness(null, Object.assign({ fakeClock: true, now: 1000000 }, options));
  const container = harness.document.createElement('div');
  container.setAttribute('class', 'video-player__container');
  harness.root.appendChild(container);
  const live = harness.createVideo({ currentSrc: 'blob:https://www.twitch.tv/live', inPlayer: true, label: 'Twitch video player',
    currentTime: 42, volume: 0.65 });
  live.parentElement = container;
  const worker = new harness.window.Worker('blob:https://www.twitch.tv/player');
  const ready = harness.window.__wardenOneTwitchAdblockReady;
  const say = (state, soon) => worker.dispatchEvent({ type: 'message', stopImmediatePropagation() {},
    data: { __woTwitchAdblock: ready, type: 'ad-state', state: state, soon: !!soon } });
  announceWorkerReady(worker, ready);
  const notes = () => container.children.filter((node) => node.getAttribute('role') === 'status').map((node) => node.textContent);
  return { harness, container, live, worker, say, notes };
}

test('trouble in the player never switches the ad blocker off and never touches the video', async () => {
  const { harness, live, worker, say } = createPlayer();
  say('blocked-clean');
  const configs = () => worker.messages.filter((message) => message && message.type === 'config').map((message) => message.enabled);
  const before = configs().length;
  for (let round = 0; round < 40; round++) {
    for (const type of ['waiting', 'stalled', 'pause', 'emptied', 'playing']) harness.fireMedia(type, live);
    live.error = { code: round % 2 ? 2 : 4 };
    harness.fireMedia('error', live);
    harness.advance(3000);
  }
  assert(configs().slice(before).every((enabled) => enabled === true), 'the worker was switched off');
  equal((await harness.window.fetch(STANDARD_VIDEO_AD_URL)).status, 204, 'ad questions are no longer answered');
  assert(!Array.from(harness.root.attributes.keys()).some((name) => /fail-open/.test(name)), 'the page says that ads may show');
  equal([live.pauseCalls, live.playCalls, live.seeks.length, live.playbackRate, live.volume, live.muted], [0, 0, 0, 1, 0.65, false],
    'the live video was touched');
});

test('the module leaves the code Twitch loads alone', () => {
  const loaded = [];
  createPageHarness(null, { configureWindow(window) {
    const queue = window.webpackChunktwitch_twilight = [];
    queue.push = (entry) => { loaded.push(entry); return loaded.length; };
  } });
  equal(loaded.length, 0, 'the module put something into Twitch\'s module loader');
  assert(!/webpackChunk|webpackJsonp/.test(MODULE_SOURCE), 'the module knows of Twitch\'s module loader');
});

test('a viewer who has to wait is told why, but not for a moment\'s wait', () => {
  const { harness, say, notes } = createPlayer();
  say('waiting');
  harness.advance(1000);
  equal(notes(), [], 'the note came up right away');
  say('blocked-clean');
  harness.advance(5000);
  equal(notes(), [], 'the note came up although the picture went on');
  say('waiting', true);
  harness.advance(1600);
  equal(notes(), ['WardenOne is keeping an ad off your screen. The stream carries on in a few seconds.'], 'the viewer was not told');
  say('waiting', false);
  equal(notes(), ['WardenOne is keeping an ad off your screen. The stream carries on as soon as the ad is over.'], 'the note was not kept true');
  say('clear');
  equal(notes(), [], 'the note stayed after the wait');
});

test('the note goes when the ad blocker is switched off, the player closes or the module is replaced', () => {
  for (const end of [({ harness }) => setTwitchConfig(harness, { twitchAdBlock: false }), ({ worker }) => worker.terminate(),
    ({ harness }) => harness.window.__wardenOneTwitchAdblockDispose()]) {
    const player = createPlayer();
    player.say('waiting');
    player.harness.advance(1600);
    equal(player.notes().length, 1, 'precondition: the note is shown');
    end(player);
    equal(player.notes(), [], 'the note stayed');
  }
});

/* The panel Twitch lays over a player that gave up, with its reload button. */
function showGate(player, text, buttons) {
  const gate = player.harness.document.createElement('div');
  gate.setAttribute('data-a-target', 'player-overlay-content-gate');
  gate.textContent = text;
  const pressed = [];
  for (let index = 0; index < (buttons === undefined ? 1 : buttons); index++) {
    const button = player.harness.document.createElement('button');
    button.click = () => pressed.push(player.harness.state.now);
    gate.appendChild(button);
  }
  player.container.appendChild(gate);
  player.harness.state.mutationObservers[0].trigger([{ type: 'childList', target: player.container, addedNodes: [gate], removedNodes: [] }]);
  return { gate, pressed };
}

test('a player that gave up is reloaded with its own button, more and more seldom', () => {
  for (const number of ['1000', '2000', '3000']) {
    const player = createPlayer();
    const { gate, pressed } = showGate(player, 'There was a network error. Please try again. (Error #' + number + ')');
    const began = player.harness.state.now;
    player.harness.advance(1400);
    equal(pressed.length, 0, 'the button was pressed at once');
    player.harness.advance(200);
    equal(pressed.length, 1, 'the button was not pressed for #' + number);
    for (let second = 0; second < 200; second++) player.harness.advance(1000);
    const waits = pressed.map((at, index) => at - (index ? pressed[index - 1] : began));
    assert(waits.length >= 4 && waits.length <= 6 && waits.every((wait, index) => !index || wait >= waits[index - 1]),
      'pressed after ' + waits);
    gate.remove();
    const count = pressed.length;
    player.harness.advance(200000);
    equal(pressed.length, count, 'pressed a button that is gone');
  }
});

test('no other panel over the player is ever pressed', () => {
  for (const [text, buttons] of [['The broadcaster indicated that the channel is intended for mature audiences.', 1],
    ['This video is only available to subscribers.', 1], ['Error #4000', 1], ['Error #2000', 2], ['Error #2000', 0], ['Order #120001', 1]]) {
    const player = createPlayer();
    const { pressed } = showGate(player, text, buttons);
    player.harness.advance(120000);
    equal(pressed.length, 0, 'pressed a button of: ' + text);
  }
});

test('without a connection or with the ad blocker off the button is left to the viewer', () => {
  const offline = createPlayer();
  offline.harness.state.onLine = false;
  const gate = showGate(offline, 'Error #2000');
  offline.harness.advance(120000);
  equal(gate.pressed.length, 0, 'pressed without a connection');
  offline.harness.state.onLine = true;
  offline.harness.window.dispatchEvent({ type: 'online' });
  offline.harness.advance(1600);
  equal(gate.pressed.length, 1, 'not pressed once the connection was back');

  const off = createPlayer();
  setTwitchConfig(off.harness, { twitchAdBlock: false });
  const other = showGate(off, 'Error #2000');
  off.harness.advance(120000);
  equal(other.pressed.length, 0, 'pressed with the ad blocker off');
});

test('a recording the browser cannot decode is not used again on this page', () => {
  const decodeError = (player, code) => { player.live.error = { code: code }; player.harness.fireMedia('error', player.live); };
  const recording = (player) => player.worker.messages.filter((message) => message && message.type === 'config').at(-1).recording;
  const player = createPlayer();
  decodeError(player, 3);
  equal(recording(player), true, 'a decode error without a break was put down to the recording');
  player.say('blocked-clean');
  decodeError(player, 2);
  equal(recording(player), true, 'a network error was put down to the recording');
  decodeError(player, 3);
  equal(recording(player), false, 'the recording is still used after a decode error in a break');
  const next = new player.harness.window.Worker('blob:https://www.twitch.tv/next-player');
  announceWorkerReady(next, player.harness.window.__wardenOneTwitchAdblockReady);
  equal(next.messages.filter((message) => message.type === 'config').at(-1).recording, false, 'the next player uses the recording again');

  const later = createPlayer();
  later.say('blocked-clean');
  later.say('clear');
  later.harness.advance(30000);
  decodeError(later, 3);
  equal(recording(later), false, 'a decode error soon after a break was not put down to the recording');
});

(async () => {
  let passed = 0;
  let failed = 0;
  for (const item of tests) {
    try {
      await item.fn();
      passed++;
      console.log('  ok  - ' + item.name);
    } catch (error) {
      failed++;
      console.error('  FAIL - ' + item.name + ' :: ' + (error && error.message || error));
    }
  }
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exit(1);
})().catch((error) => {
  console.error(error && error.stack || error);
  process.exit(1);
});

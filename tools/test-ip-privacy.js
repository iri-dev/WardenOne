/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/*
 * Node harness for IP Privacy / blockWebRTCLeak.
 * Runs the shipped content.min.js guard slice and asserts:
 *   - common IP echo APIs are denied before fetch/beacon/socket network leaves
 *   - normal RTCPeerConnection/ICE/SDP/stats behavior is preserved so calls work
 *
 * Run: node tools/test-ip-privacy.js
 */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
/* This suite lifts a region of the engine and runs it in a hand-built sandbox, so it has to be
 * given the helpers the engine declares in its teardown preamble -- a lifted fragment cannot see
 * them otherwise. Only those helpers are supplied, not the whole preamble, so a fragment that
 * reaches for anything else it should not see still fails. */
const { installEngineAmbient } = require('./lib/engine-ambient.js');

const MIN = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'content.min.js'), 'utf8');
const START = MIN.indexOf('if(WO.blockWebRTCLeak)try{const IP_LOOKUP_HOST_RE=');
const END = MIN.indexOf('try{let locationEventCount=0;', START);
if (START < 0 || END < 0 || END <= START) {
  console.error('FATAL: IP privacy markers not found in content.min.js');
  process.exit(1);
}
const SLICE = MIN.slice(START, END);

let pass = 0;
let fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  - ' + name); return; }
  fail++;
  console.log('  FAIL - ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
}

const LEAK_SDP = [
  'v=0',
  'o=- 1 2 IN IP4 192.168.1.23',
  'c=IN IP4 203.0.113.9',
  'a=candidate:1 1 udp 2122260223 192.168.1.23 54321 typ host',
  '',
].join('\r\n');

function makeSandbox(opts) {
  const logs = [];
  const fetchCalls = [];
  const beacons = [];
  const socketUrls = [];
  const addedListeners = [];
  const statsInput = new Map([[
    'local',
    {
      type: 'local-candidate',
      address: '192.168.1.23',
      ip: '203.0.113.9',
      ipAddress: '203.0.113.9',
      relatedAddress: '10.0.0.5',
      networkType: 'wifi',
      candidateType: 'host',
      candidate: 'candidate:1 1 udp 2122260223 192.168.1.23 54321 typ host',
      url: 'stun:stun.l.google.com:19302',
    },
  ]]);

  function FakeResponse(body, init) {
    this.body = body;
    this.status = init && init.status;
    this.statusText = init && init.statusText;
  }

  function RealWebSocket(url) {
    socketUrls.push(String(url));
    this.url = String(url);
  }

  function RealEventSource(url) {
    socketUrls.push(String(url));
    this.url = String(url);
  }

  function FakeRTC(config) {
    this.config = config || {};
    this.setConfigArg = null;
    this.setLocalArg = null;
    this._local = { type: 'offer', sdp: LEAK_SDP };
  }
  FakeRTC.prototype.addEventListener = function (type, listener) {
    addedListeners.push(type);
    this.listener = listener;
  };
  FakeRTC.prototype.setLocalDescription = function (desc) {
    this.setLocalArg = desc;
    this._local = desc;
    return Promise.resolve();
  };
  FakeRTC.prototype.createOffer = function () {
    return Promise.resolve({ type: 'offer', sdp: LEAK_SDP });
  };
  FakeRTC.prototype.createAnswer = function () {
    return Promise.resolve({ type: 'answer', sdp: LEAK_SDP });
  };
  FakeRTC.prototype.setConfiguration = function (config) {
    this.setConfigArg = config;
  };
  FakeRTC.prototype.getStats = function () {
    return Promise.resolve(statsInput);
  };
  Object.defineProperty(FakeRTC.prototype, 'localDescription', {
    configurable: true,
    get() { return this._local; },
  });
  Object.defineProperty(FakeRTC.prototype, 'currentLocalDescription', {
    configurable: true,
    get() { return this._local; },
  });
  Object.defineProperty(FakeRTC.prototype, 'pendingLocalDescription', {
    configurable: true,
    get() { return this._local; },
  });

  const sandbox = {
    WO: Object.assign({ blockWebRTCLeak: true }, opts && opts.WO),
    trustedMediaHost: false,
    webrtcCompatHost: !!(opts && opts.webrtcCompatHost),
    log(type, detail) { logs.push({ type, detail }); },
    location: { hostname: 'example.test', href: 'https://example.test/' },
    navigator: {
      sendBeacon(url) { beacons.push(String(url)); return true; },
    },
    window: {},
    Response: FakeResponse,
    DOMException,
    URL,
    Promise,
    Object,
    String,
    Map,
    Array,
  };
  sandbox.window.fetch = function (url) {
    fetchCalls.push(String(url && url.url || url));
    return Promise.resolve(new FakeResponse('real', { status: 200, statusText: 'OK' }));
  };
  sandbox.window.WebSocket = RealWebSocket;
  sandbox.window.EventSource = RealEventSource;
  sandbox.window.RTCPeerConnection = FakeRTC;
  sandbox.RTCPeerConnection = FakeRTC;
  sandbox.window.webkitRTCPeerConnection = null;
  sandbox.window.mozRTCPeerConnection = null;
  sandbox.__state = { logs, fetchCalls, beacons, socketUrls, addedListeners };
  vm.createContext(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(SLICE, sandbox);
  return sandbox;
}

/* Which hosts WebRTC hardening skips, decided by the shipped declarations rather than a copy. */
function hostDeclarator(name) {
  const tail = '.test(location.hostname)';
  const from = MIN.indexOf(name + '=/');
  const to = MIN.indexOf(tail, from);
  if (from < 0 || to < 0) throw new Error(name + ' declaration missing from content.min.js');
  return MIN.slice(from, to + tail.length);
}
const COMPAT_FROM = MIN.indexOf('webrtcCompatHost=');
if (COMPAT_FROM < 0) throw new Error('webrtcCompatHost declaration missing from content.min.js');
const COMPAT_DECL = MIN.slice(COMPAT_FROM, MIN.indexOf(',', COMPAT_FROM));
function webrtcCompatHost(hostname) {
  const box = { location: { hostname } };
  vm.createContext(box);
  vm.runInContext('const ' + hostDeclarator('trustedMediaHost') + ',' + hostDeclarator('conversationHost') + ','
    + COMPAT_DECL + ';this.__compat=webrtcCompatHost;', box);
  return box.__compat;
}

/* The Media Shield half of the hardening: a peer connection made with no recent input is refused. */
const RTC_GUARD_START = MIN.indexOf('if(!0===WO.blockSuspiciousWebRTC&&!webrtcCompatHost){');
const RTC_GUARD_END = MIN.indexOf('log("media_shield_active"', RTC_GUARD_START);
if (RTC_GUARD_START < 0 || RTC_GUARD_END <= RTC_GUARD_START) {
  console.error('FATAL: WebRTC hardening gate not found in content.min.js');
  process.exit(1);
}
function runUnpromptedPeerConnection(hostname) {
  const notes = [];
  function NativeRTC(config) { this.config = config; }
  const box = {
    WO: { blockSuspiciousWebRTC: true },
    webrtcCompatHost: webrtcCompatHost(hostname),
    window: { RTCPeerConnection: NativeRTC },
    recentMediaGesture: () => false,
    noteMedia(type) { notes.push(type); },
    mediaRisk: { webrtc: 'High' },
    DOMException,
    Object,
  };
  vm.createContext(box);
  installEngineAmbient(box);
  vm.runInContext(MIN.slice(RTC_GUARD_START, RTC_GUARD_END), box);
  let error = null;
  try { new box.window.RTCPeerConnection({}); } catch (e) { error = e; }
  return { error, notes, native: box.window.RTCPeerConnection === NativeRTC };
}

(async () => {
  const s = makeSandbox();

  const blocked = await s.window.fetch('https://api.ipify.org/?format=json');
  await s.window.fetch('https://example.test/ok');
  check('fetch to IP echo service is answered locally and real network is not called',
    blocked.status === 403 && s.__state.fetchCalls.length === 1 && /example\.test/.test(s.__state.fetchCalls[0]),
    { status: blocked.status, fetchCalls: s.__state.fetchCalls });

  const beaconOk = s.navigator.sendBeacon('https://ipinfo.io/json', 'x');
  check('sendBeacon to IP echo service is swallowed', beaconOk === true && s.__state.beacons.length === 0,
    s.__state.beacons);

  let socketBlocked = false;
  try { new s.window.WebSocket('wss://ipinfo.io/ws'); } catch (_) { socketBlocked = true; }
  check('WebSocket to IP echo service is denied', socketBlocked && s.__state.socketUrls.length === 0,
    s.__state.socketUrls);

  const pc = new s.window.RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.example' }] });
  check('constructor preserves configured ICE servers', Array.isArray(pc.config.iceServers) && pc.config.iceServers.length === 1,
    pc.config);
  pc.setConfiguration({ iceServers: [{ urls: 'turn:turn.example' }] });
  check('setConfiguration preserves later ICE servers', Array.isArray(pc.setConfigArg.iceServers) && pc.setConfigArg.iceServers.length === 1,
    pc.setConfigArg);
  pc.onicecandidate = function () {};
  pc.addEventListener('icecandidate', function () {});
  check('icecandidate listeners are preserved', typeof pc.onicecandidate === 'function' && s.__state.addedListeners.includes('icecandidate'),
    { onicecandidate: pc.onicecandidate, added: s.__state.addedListeners });

  const offer = await pc.createOffer();
  check('createOffer SDP is not rewritten', offer.sdp === LEAK_SDP, offer.sdp);
  await pc.setLocalDescription({ type: 'offer', sdp: LEAK_SDP });
  check('setLocalDescription receives the original SDP', pc.setLocalArg.sdp === LEAK_SDP,
    pc.setLocalArg.sdp);
  check('localDescription getter preserves the browser result', pc.localDescription.sdp === LEAK_SDP,
    pc.localDescription.sdp);

  const stats = await pc.getStats();
  const local = stats.get('local');
  check('getStats preserves the native report shape and values',
    stats instanceof Map && local.address === '192.168.1.23' && local.ip === '203.0.113.9' &&
    local.relatedAddress === '10.0.0.5' && local.networkType === 'wifi' &&
    local.url === 'stun:stun.l.google.com:19302' && local.candidateType === 'host',
    local);

  check('IP privacy events are logged', s.__state.logs.some((l) => l.type === 'blocked_ip_lookup') &&
    s.__state.logs.some((l) => l.type === 'webrtc_transport_preserved') &&
    !s.__state.logs.some((l) => l.type === 'webrtc_leak_guard_installed'), s.__state.logs);

  /* FEAT-03: the visible switch says what the default state does, and the WebRTC hardening it
     used to imply is a visible switch of its own -- a second level of the same guard, not a
     counted shield, and not something "Turn everything on" flips, because it breaks calls. */
  const POPUP_HTML = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'popup.html'), 'utf8');
  const POPUP_JS = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'popup.js'), 'utf8');
  const BG = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'background.js'), 'utf8');
  const README = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'README.md'), 'utf8');
  check('the visible switch no longer promises to hide WebRTC leaks', !/Hide WebRTC IP leaks/.test(POPUP_HTML) && /Native WebRTC is left alone by this switch/.test(POPUP_HTML));
  check('WebRTC hardening has a visible switch of its own', /data-key="blockSuspiciousWebRTC"/.test(POPUP_HTML) && /Harden WebRTC \(may break calls\)/.test(POPUP_HTML));
  check('the popup binds it', /'blockWebRTCLeak', 'blockSuspiciousWebRTC', 'certificateGuard'/.test(POPUP_JS));
  check('"Turn everything on" leaves it alone', /MANUAL_ONLY_TOGGLES = new Set\(\[[^\]]*'blockSuspiciousWebRTC'/.test(POPUP_JS));
  check('it is a mode of the guard, not a second counted shield', !/'blockSuspiciousWebRTC'/.test(BG.slice(BG.indexOf('const HEALTH_SHIELD_KEYS = ['), BG.indexOf('];', BG.indexOf('const HEALTH_SHIELD_KEYS = [')))));
  check('the engine still gates the native patch on both switches', /if\(WO\.blockWebRTCLeak&&!webrtcCompatHost&&WO\.blockSuspiciousWebRTC\)try\{/.test(MIN));

  /* Signed-in ChatGPT opens a peer connection as a message is sent. Hardening refused it for want of
     a click, and the reply never came. ChatGPT and the media hosts keep native WebRTC; nothing else
     does, other assistants included, since none was measured needing it. */
  const ordinary = runUnpromptedPeerConnection('example.test');
  check('hardening still refuses an unprompted peer connection on an ordinary site',
    ordinary.error && ordinary.error.name === 'SecurityError' && ordinary.notes.includes('blocked_suspicious_webrtc'),
    { error: ordinary.error && String(ordinary.error), notes: ordinary.notes });
  for (const hostname of ['chatgpt.com', 'www.youtube.com']) {
    const run = runUnpromptedPeerConnection(hostname);
    check('hardening leaves native WebRTC alone on ' + hostname, !run.error && run.native && !run.notes.length,
      { error: run.error && String(run.error), notes: run.notes });
  }
  for (const hostname of ['claude.ai', 'gemini.google.com', 'chat.openai.com', 'chatgpt.com.evil.test', 'notchatgpt.com']) {
    const run = runUnpromptedPeerConnection(hostname);
    check('hardening still applies on ' + hostname, run.error && run.error.name === 'SecurityError',
      { error: run.error && String(run.error) });
  }
  const hardened = new (makeSandbox({ WO: { blockSuspiciousWebRTC: true } }).window.RTCPeerConnection)({ iceServers: [{ urls: 'stun:stun.example' }] });
  check('hardening strips ICE servers on an ordinary site', Array.isArray(hardened.config.iceServers) && hardened.config.iceServers.length === 0,
    hardened.config);
  const assistantBox = makeSandbox({ WO: { blockSuspiciousWebRTC: true }, webrtcCompatHost: webrtcCompatHost('chatgpt.com') });
  const assistantPc = new assistantBox.window.RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.example' }] });
  check('hardening keeps ICE servers on chatgpt.com', assistantPc.config.iceServers.length === 1
    && !assistantBox.__state.logs.some((l) => l.type === 'webrtc_leak_guard_installed'), assistantPc.config);
  const from = MIN.indexOf('function buildConfig(overrides){');
  const to = MIN.indexOf('Object.assign(__woConfigStore,buildConfig(null))', from);
  if (from < 0 || to <= from) throw new Error('buildConfig markers missing');
  const configSandbox = {
    DEFAULTS: { enabled: true, blockWebRTCLeak: true, blockSuspiciousWebRTC: false, allowlist: [], notificationSettings: {} },
    GRABBER_DOMAINS: [], ADULT_DOMAINS: [], location: { hostname: 'privacy-audit.net' },
    hostMatchesSite: (host, site) => host === site || host.endsWith('.' + site),
  };
  vm.createContext(configSandbox);
  vm.runInContext(fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'domain-utils.js'), 'utf8'), configSandbox);
  vm.runInContext(MIN.slice(from, to), configSandbox);
  for (const lookup of [false, true]) {
    for (const harden of [false, true]) {
      for (const paused of [false, true]) {
        for (const enabled of [false, true]) {
          const cfg = { enabled, blockWebRTCLeak: lookup, blockSuspiciousWebRTC: harden,
            allowlist: paused ? ['privacy-audit.net'] : [] };
          check('saved WebRTC choice reaches the engine: ' + JSON.stringify(cfg),
            configSandbox.buildConfig(cfg).blockSuspiciousWebRTC === (enabled && !paused && lookup && harden));
        }
      }
    }
  }
  check('native hardening stays off on a fresh install', configSandbox.buildConfig(null).blockSuspiciousWebRTC === false);
  check('the README describes both levels', /\*\*Block IP address lookups\*\* \(on by default\)/.test(README) && /\*\*Harden WebRTC\*\* \(off by default\)/.test(README));

  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});

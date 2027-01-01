/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Run behavioral scoring against ordinary site patterns as well as malicious fixtures.
   Run: node tools/test-behavioral-false-positives.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
/* This suite lifts a region of the engine and runs it in a hand-built sandbox, so it has to be
 * given the helpers the engine declares in its teardown preamble -- a lifted fragment cannot see
 * them otherwise. Only those helpers are supplied, not the whole preamble, so a fragment that
 * reaches for anything else it should not see still fails. */
const { installEngineAmbient } = require('./lib/engine-ambient.js');

const ROOT = path.resolve(__dirname, '..');
const domainScript = new vm.Script(fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'domain-utils.js'), 'utf8'));
const CONTENT = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'content.min.js'), 'utf8');

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

function sourceBetween(startNeedle, endNeedle, includeStart) {
  const start = CONTENT.indexOf(startNeedle);
  assert(start >= 0, 'missing runtime marker: ' + startNeedle);
  const end = CONTENT.indexOf(endNeedle, start + startNeedle.length);
  assert(end > start, 'missing runtime marker after ' + startNeedle + ': ' + endNeedle);
  return CONTENT.slice(includeStart === false ? start + startNeedle.length : start, end);
}

// The real boundary/verification helpers, so host classification under test is
// the shipped one rather than a re-implementation.
const HELPERS = 'const ' + sourceBetween('SITE_BOUNDARY=(()=>{', 'isGoogleSearchResults=').replace(/,$/, '');
const SCANNER = sourceBetween(
  'if(WO.behavioralScan||WO.xssBehaviorGuard||WO.fingerprintProbeDetection)try{',
  'catch(e){log("behavioral_scan_failed"',
) + 'catch(e){this.__scanError=e}';

// The shipped "somewhere to type" selector, read by a matcher for the subset it uses:
// tag, [attr], [attr=value] and :not([attr=value]), comma-separated.
const ENTRY_SELECTOR = (() => {
  const m = /BEHAVE_ENTRY_SELECTOR="([^"]+)"/.exec(CONTENT);
  assert(m, 'missing runtime marker: BEHAVE_ENTRY_SELECTOR');
  return m[1];
})();

function matchesSelector(el, selector) {
  return selector.split(',').some((part) => {
    const tag = /^[a-z]+/i.exec(part);
    if (tag && tag[0].toLowerCase() !== el.tag) return false;
    const rest = part.slice(tag ? tag[0].length : 0);
    const re = /(:not\()?\[([a-z-]+)(?:=([^\]]+))?\]\)?/gi;
    let consumed = 0;
    let m;
    let ok = true;
    while ((m = re.exec(rest))) {
      consumed += m[0].length;
      const has = Object.prototype.hasOwnProperty.call(el.attrs, m[2]);
      const want = m[3] === undefined ? null : m[3].replace(/^["']|["']$/g, '').toLowerCase();
      const hit = want === null ? has : has && String(el.attrs[m[2]]).toLowerCase() === want;
      if (m[1] ? hit : !hit) ok = false;
    }
    if (consumed !== rest.length) throw new Error('selector syntax this test cannot read: ' + part);
    return ok;
  });
}

function element(tag, attrs) {
  return { tag, attrs: attrs || {}, matches(selector) { return matchesSelector(this, selector); } };
}

function runScan(options) {
  const opts = options || {};
  const url = new URL(opts.page);
  const clock = { t: 1700000000000 };
  const logs = [];
  const timers = [];
  const ageRequests = [];
  const elements = (opts.elements || []).slice();
  const listeners = {};

  class HTMLCanvasElement {
    toDataURL() { return 'data:,'; }
    toBlob() {}
  }
  class CanvasRenderingContext2D {
    getImageData() { return { data: [] }; }
  }
  class WebGLRenderingContext {
    getParameter() { return ''; }
  }
  class HTMLImageElement {}
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    get() { return this.__src || ''; },
    set(v) { this.__src = v; },
  });
  class XMLHttpRequest {
    open() {}
  }

  const sandbox = {
    URL,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Math,
    JSON,
    RegExp,
    Promise,
    Date: { now: () => clock.t },
    HTMLCanvasElement,
    CanvasRenderingContext2D,
    WebGLRenderingContext,
    WebGL2RenderingContext: null,
    HTMLImageElement,
    XMLHttpRequest,
    location: { href: url.href, hostname: url.hostname, pathname: url.pathname },
    navigator: { sendBeacon() { return true; } },
    performance: { getEntriesByType: () => [{ redirectCount: opts.redirectCount || 0 }] },
    getComputedStyle() { return { display: 'block', visibility: 'visible', opacity: '1' }; },
    document: {
      querySelectorAll() { return []; },
      querySelector(selector) { return elements.find((el) => el.matches(selector)) || null; },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    fetch() { return Promise.resolve({ ok: true }); },
    regDomain: (h) => String(h || '').replace(/^www\./, '').toLowerCase(),
    log(type, detail) { logs.push({ type, detail }); },
    __woBackgroundRequest(msg, cb) { ageRequests.push({ msg, cb }); },
    WO: {
      behavioralScan: true,
      xssBehaviorGuard: true,
      fingerprintProbeDetection: true,
      grabberDomains: opts.grabberDomains || [],
    },
  };
  sandbox.window = sandbox;
  sandbox.window.addEventListener = () => {};
  vm.createContext(sandbox);
  installEngineAmbient(sandbox);
  domainScript.runInContext(sandbox);
  vm.runInContext(HELPERS + ';' + SCANNER, sandbox, {
    filename: 'content.min.js:behavioral-scanner',
  });
  assert(!sandbox.__scanError, 'scanner threw: ' + (sandbox.__scanError && sandbox.__scanError.stack));

  // Ambient traffic every real site produces, before the visitor clicks anything.
  for (const request of (opts.requests || [])) sandbox.fetch(request);
  for (let i = 0; i < (opts.fingerprintProbes || 0); i++) {
    if (i === 0) new HTMLCanvasElement().toDataURL();
    else if (i === 1) new CanvasRenderingContext2D().getImageData();
    else new WebGLRenderingContext().getParameter(37445);
  }

  if (opts.ageDays != null) {
    for (const request of ageRequests) request.cb({ ok: true, ageDays: opts.ageDays });
  }

  // Past the domain-age grace window, then the scanner's own backstop timer.
  clock.t += 5000;
  while (timers.length) timers.shift()();

  return {
    logs,
    risk: sandbox.WO.__pageRisk || null,
    get warnings() { return logs.filter((entry) => entry.type === 'behavioral_risk'); },
    ageRequests,
    // A field the page renders later, then the visitor moving into it.
    focus(el) {
      elements.push(el);
      for (const fn of (listeners.focusin || [])) fn({ type: 'focusin', target: el, composedPath: () => [el] });
    },
  };
}

// A busy, entirely legitimate page: its own CDN plus canvas/WebGL measurement.
const BUSY_PAGE = {
  fingerprintProbes: 3,
  ageDays: 4000,
};

test('mainstream sites receive no baseline behavioral scoring', () => {
  const sites = [
    ['https://x.com/home', 'https://abs.twimg.com/app.js'],
    ['https://twitter.com/home', 'https://pbs.twimg.com/media/a.jpg'],
    ['https://www.reddit.com/r/all', 'https://www.redditstatic.com/bundle.js'],
    ['https://www.linkedin.com/feed/', 'https://static.licdn.com/bundle.js'],
    ['https://discord.com/channels/@me', 'https://cdn.discordapp.com/asset.js'],
    ['https://www.netflix.com/browse', 'https://assets.nflxext.com/app.js'],
    ['https://www.instagram.com/', 'https://scontent.cdninstagram.com/a.jpg'],
    ['https://github.com/iri-dev/WardenOne', 'https://github.githubassets.com/app.js'],
    ['https://www.ebay.co.uk/', 'https://i.ebayimg.com/a.jpg'],
    ['https://open.spotify.com/', 'https://i.scdn.co/image/a.jpg'],
    ['https://www.bbc.co.uk/news', 'https://static.bbci.co.uk/bundle.js'],
    ['https://stackoverflow.com/questions', 'https://cdn.sstatic.net/bundle.js'],
  ];
  for (const [page, asset] of sites) {
    const result = runScan(Object.assign({ page, requests: [asset] }, BUSY_PAGE));
    assert.strictEqual(result.warnings.length, 0, page + ' raised a suspicious-behavior warning');
    assert.strictEqual(result.risk, null, page + ' received baseline behavioral points');
    assert.strictEqual(result.ageRequests.length, 0, page + ' spent a domain-age lookup');
  }
});

test('an ordinary site is never warned about on ambient signals alone', () => {
  const result = runScan(Object.assign({
    page: 'https://forum.example.org/thread/1',
    requests: ['https://cdn.jsdelivr.net/npm/lib.js', 'https://unrelated-cdn.example.net/app.js'],
  }, BUSY_PAGE));
  assert.strictEqual(result.warnings.length, 0,
    'a cross-site request plus fingerprinting warned on its own: '
      + JSON.stringify(result.risk && result.risk.behavioralReasons));
});

test("a site's own asset host is first-party, whatever its subdomain", () => {
  const sameSite = runScan({
    page: 'https://shop.example.co.uk/cart',
    requests: ['https://assets.example.co.uk/app.js', 'https://img.example.co.uk/a.jpg'],
    ageDays: 4000,
  });
  assert.strictEqual(sameSite.risk, null, 'a sibling asset host counted as phoning home');

  const reputableCdn = runScan({
    page: 'https://blog.example.org/post',
    requests: ['https://cdnjs.cloudflare.com/lib.js', 'https://fonts.gstatic.com/f.woff2'],
    ageDays: 4000,
  });
  assert.strictEqual(reputableCdn.risk, null, 'a mainstream CDN counted as phoning home');
});

test('a brand-new throwaway domain that phones home is still flagged', () => {
  const result = runScan({
    page: 'https://a8f31c9d0b2e.secure-login.cfd/verify',
    requests: ['https://collector.example.net/log?ip=1'],
    ageDays: 3,
    fingerprintProbes: 1,
  });
  assert.strictEqual(result.warnings.length, 1, 'a 3-day-old scam-shaped domain was not flagged');
  assert(/^(Caution|Suspicious|Dangerous)$/.test(result.warnings[0].detail.level),
    'unexpected level: ' + result.warnings[0].detail.level);
});

test('a known IP logger is flagged immediately, without waiting on domain age', () => {
  const result = runScan({
    page: 'https://grabify.example/track',
    grabberDomains: ['grabify.example'],
  });
  assert.strictEqual(result.warnings.length, 1, 'a known IP-logger page was not flagged');
  assert.strictEqual(result.warnings[0].detail.level, 'Dangerous',
    'known IP logger was downgraded to ' + result.warnings[0].detail.level);
});

test('a brand lookalike is not trusted just for containing the brand name', () => {
  const result = runScan({
    page: 'https://google.com.account-verify.cfd/signin',
    requests: ['https://collector.example.net/log'],
    ageDays: 2,
  });
  assert(result.risk, 'a google.com.<attacker>.cfd lookalike skipped the scan entirely');
  assert.strictEqual(result.warnings.length, 1, 'the lookalike was not flagged');
});

test('an established domain is not warned about below Suspicious', () => {
  const result = runScan({
    page: 'https://tools.example.xyz/app',
    requests: ['https://api.other-example.net/collect'],
    ageDays: 900,
    fingerprintProbes: 1,
  });
  assert.strictEqual(result.warnings.length, 0,
    'a 900-day-old domain warned at Caution: '
      + JSON.stringify(result.risk && result.risk.behavioralReasons));
});

// A registrar's parking lander on a 12-day-old domain, measured live: the registrar's analytics
// beacon fires before any click, so it scores Caution with nowhere on the page to type.
const PARKED_PAGE = {
  page: 'https://wardenone.com/lander',
  requests: [
    'https://csp.secureserver.net/eventbus/web?clientid=b18ef4f046435b64a469b32c3c1c20a3',
    'https://api.aws.parking.godaddy.com/v1/parking/landers/wardenone.com?trafficTarget=gd',
  ],
  ageDays: 12,
};

test('a parked page on a brand-new domain is not called suspicious', () => {
  const blank = runScan(PARKED_PAGE);
  assert.strictEqual(blank.warnings.length, 0, 'a parked lander raised Suspicious site behavior');
  assert.strictEqual(blank.risk && blank.risk.behavioralLevel, 'Caution',
    'the parked fixture no longer reaches Caution, so it tests nothing');
  assert.strictEqual(blank.risk.newDomain, true, 'the new-domain fact other checks read was dropped');

  const controlsOnly = runScan(Object.assign({
    elements: [element('input', { type: 'hidden' }), element('input', { type: 'submit' }),
      element('button'), element('a', { href: '/buy' }), element('select')],
  }, PARKED_PAGE));
  assert.strictEqual(controlsOnly.warnings.length, 0, 'buttons and hidden inputs counted as somewhere to type');
});

test('the held notice arrives when the visitor moves into a field', () => {
  const result = runScan(PARKED_PAGE);
  result.focus(element('button'));
  assert.strictEqual(result.warnings.length, 0, 'focusing a button released the notice');
  result.focus(element('input', { type: 'email' }));
  assert.strictEqual(result.warnings.length, 1, 'a field rendered after load never released the notice');
  assert.strictEqual(result.warnings[0].detail.level, 'Caution');
});

test('a brand-new domain asking for credentials is still warned at Caution', () => {
  const result = runScan(Object.assign({ elements: [element('input', { type: 'password' })] }, PARKED_PAGE));
  assert.strictEqual(result.warnings.length, 1, 'a fresh domain with a login field was not warned');
  assert.strictEqual(result.warnings[0].detail.level, 'Caution');
});

test('Suspicious and hard evidence does not wait for a field', () => {
  const result = runScan({
    page: 'https://a8f31c9d0b2e.secure-login.cfd/verify',
    requests: ['https://collector.example.net/log?ip=1'],
    ageDays: 3,
    fingerprintProbes: 1,
  });
  assert.strictEqual(result.warnings.length, 1, 'a Suspicious page with no field was held back');
  assert.notStrictEqual(result.warnings[0].detail.level, 'Caution');
});

test('the entry selector counts typing surfaces and nothing else', () => {
  const typing = [['input', {}], ['input', { type: 'text' }], ['input', { type: 'email' }],
    ['input', { type: 'password' }], ['input', { type: 'search' }], ['input', { type: 'tel' }],
    ['input', { type: 'file' }], ['textarea', {}], ['div', { contenteditable: '' }],
    ['div', { contenteditable: 'true' }]];
  const notTyping = [['input', { type: 'hidden' }], ['input', { type: 'submit' }],
    ['input', { type: 'button' }], ['input', { type: 'reset' }], ['input', { type: 'image' }],
    ['input', { type: 'checkbox' }], ['input', { type: 'radio' }], ['input', { type: 'range' }],
    ['input', { type: 'color' }], ['button', {}], ['select', {}], ['a', { href: '/' }],
    ['div', { contenteditable: 'false' }]];
  for (const [tag, attrs] of typing) {
    assert(element(tag, attrs).matches(ENTRY_SELECTOR), tag + JSON.stringify(attrs) + ' is not counted as a field');
  }
  for (const [tag, attrs] of notTyping) {
    assert(!element(tag, attrs).matches(ENTRY_SELECTOR), tag + JSON.stringify(attrs) + ' is counted as a field');
  }
});

void (async () => {
  let failures = 0;
  for (const item of tests) {
    try {
      await item.fn();
      console.log('ok - ' + item.name);
    } catch (error) {
      failures++;
      console.error('not ok - ' + item.name);
      console.error(error && error.stack ? error.stack : error);
    }
  }
  if (failures) process.exitCode = 1;
  else console.log('\n' + tests.length + ' behavioral false-positive tests passed.');
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});

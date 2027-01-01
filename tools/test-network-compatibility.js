/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/*
 * Network-policy regressions for login and portal compatibility.
 *
 * Run with:
 *   node tools/test-network-compatibility.js
 */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { installSessionIo } = require('./lib/dynamic-rule-io.js');
const resourceTypes = require('./lib/resource-types.js');
/* This suite lifts a region of the engine and runs it in a hand-built sandbox, so it has to be
 * given the helpers the engine declares in its teardown preamble -- a lifted fragment cannot see
 * them otherwise. Only those helpers are supplied, not the whole preamble, so a fragment that
 * reaches for anything else it should not see still fails. */
const { installEngineAmbient } = require('./lib/engine-ambient.js');

const ROOT = path.resolve(__dirname, '..');
const BACKGROUND = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const CONTENT = fs.readFileSync(layoutPath(ROOT, 'src/content.js'), 'utf8');

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

function sourceBetween(start, end) {
  const from = BACKGROUND.indexOf(start);
  const to = BACKGROUND.indexOf(end, from + start.length);
  assert(from !== -1, 'missing source marker: ' + start);
  assert(to !== -1, 'missing source marker: ' + end);
  return BACKGROUND.slice(from, to);
}

function arrayConstant(name) {
  /* Resource-type lists derive from a shared inventory now rather than being
     array literals, so a regex for "const X = [...]" no longer finds them. Ask
     the resolver for those, and keep the regex for every other constant. */
  if (/RESOURCE_TYPES$/.test(name)) return resourceTypes.resolve(name, BACKGROUND);
  const match = BACKGROUND.match(new RegExp('const\\s+' + name + '\\s*=\\s*(\\[[\\s\\S]*?\\]);'));
  assert(match, 'missing array constant: ' + name);
  return vm.runInNewContext(match[1]);
}

function loadNetworkParsers(realMedia = false) {
  const yields = { count: 0 };
  const sandbox = {
    URL,
    isMediaCompatFilter: () => false,
    isNeverBlockDomain: () => false,
    isUnsafeFeedBlockTarget: () => false,
    remoteRuleSourceKind: (kind) => kind === 'adshield' || kind === 'tracker' ? kind : 'security',
    setTimeout(callback, ms) {
      yields.count++;
      return setTimeout(callback, ms);
    },
  };
  if (!realMedia) sandbox.isMediaCompatDomainLowercase = () => false;
  vm.createContext(sandbox);
  installSessionIo(sandbox);
  installEngineAmbient(sandbox);
  if (realMedia) {
    vm.runInContext(sourceBetween('const MEDIA_COMPAT_DOMAINS', '\n// Compatibility safeguards')
      + '\nthis.__media = { domains: Array.from(MEDIA_COMPAT_DOMAINS), isMediaCompatDomain, isMediaCompatDomainLowercase };', sandbox);
  }
  vm.runInContext(
    fs.readFileSync(layoutPath(ROOT, 'idn-utils.js'), 'utf8') + '\n'
      + sourceBetween('const UBO_TYPE_MAP', '\nfunction getListMeta')
      + '\nthis.__api = { parseList, parseListInSlices, parseNetworkRules, remoteListBlockAllowed };',
    sandbox,
  );
  return Object.assign({ yields, media: sandbox.__media }, sandbox.__api);
}

function loadRedirectPolicy() {
  const sandbox = {
    URL,
    REDIRECT_CHAINS: {},
    REDIRECT_CHAIN_MAX_HOPS: 12,
    chainAbuseTld: () => false,
    BLOCKED_DOMAINS: new Set(['relay.example']),
    rememberRecentRedirectChain() {},
    SECURITY_DOMAINS: new Set(['malware.example', 'evil.tracker.example', 'unsafe.yelp.co.uk']),
    registrableDomainBg: host => host.split('.').slice(host.endsWith('.co.uk') ? -3 : -2).join('.'),
  };
  vm.createContext(sandbox);
  installSessionIo(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(
    fs.readFileSync(layoutPath(ROOT, 'idn-utils.js'), 'utf8') + '\n'
      + sourceBetween('function isLoginCompatibilityUrl(', 'function isMainWorldRepairExcludedUrl(')
      + sourceBetween('function resetRedirectChain(', 'function redirectChainContainsKnownAuth(')
      + sourceBetween('function redirectChainContainsKnownAuth', '\nasync function evaluateRedirectChain')
      + '\nthis.__api = { resetRedirectChain, noteRedirectHop, redirectChainContainsKnownAuth, redirectChainShouldInterrupt, chains: REDIRECT_CHAINS };',
    sandbox,
  );
  return sandbox.__api;
}

function loadMediaCompatibilityRules() {
  const state = {
    rules: [{
      id: 806000, priority: 95000, action: { type: 'allowAllRequests' },
      condition: { requestDomains: ['youtube.com'], resourceTypes: ['main_frame', 'sub_frame'] },
    }, {
      id: 806090,
      priority: 99000,
      action: { type: 'block' },
      condition: { urlFilter: '||edge.ads.twitch.tv^', resourceTypes: ['media'] },
    }],
    updates: [],
  };
  const declarativeNetRequest = {
    async getDynamicRules(filter) {
      const ids = filter && Array.isArray(filter.ruleIds) ? new Set(filter.ruleIds) : null;
      return state.rules.filter((rule) => !ids || ids.has(rule.id));
    },
    async updateDynamicRules(update) {
      if (state.failWrite) { state.failWrite = false; throw new Error('media write failed'); }
      const removeRuleIds = Array.from(update.removeRuleIds || []);
      const removeSet = new Set(removeRuleIds);
      const addRules = Array.from(update.addRules || []);
      state.updates.push({ removeRuleIds, addRules });
      state.rules = state.rules.filter((rule) => !removeSet.has(rule.id)).concat(addRules);
    },
  };
  const sandbox = Object.assign({
    MEDIA_COMPAT_RULE_BASE: 806000,
    MEDIA_COMPAT_RULES_BUDGET: 100,
    chrome: { declarativeNetRequest },
    console,
    getDynamicRulesInBand: async (base, size) => declarativeNetRequest.getDynamicRules({
      ruleIds: Array.from({ length: size }, (_, i) => base + i),
    }),
    writeDynamicRules: (update) => declarativeNetRequest.updateDynamicRules(update),
    dnrBandUnchanged: (existing, desired) => existing.length === desired.length
      && JSON.stringify(existing.slice().sort((a, b) => a.id - b.id)) === JSON.stringify(desired.slice().sort((a, b) => a.id - b.id)),
    normalizeAllowlistHost: value => typeof value === 'string' && /^[a-z0-9.-]+$/.test(value) ? value.replace(/^www\./, '') : '',
    hostMatchesSite: (host, pattern) => host === pattern || host.endsWith('.' + pattern),
  }, resourceTypes.resolveAll(BACKGROUND));
  vm.createContext(sandbox);
  installSessionIo(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(
    sourceBetween('let __mediaCompatibilityRulesEnabled', '\nlet __loginCompatibilityRulesEnabled')
      + sourceBetween('function domainToRule(', '\nfunction isWardenOneDynamicRuleId(')
      + '\nthis.__applyMediaCompatibilityRules = applyMediaCompatibilityRules;',
    sandbox,
  );
  return { apply: sandbox.__applyMediaCompatibilityRules, securityRule: sandbox.domainToRule, state };
}

function loadRemoteListCommitGuard(options = {}) {
  const state = {
    config: { enabled: true },
    updates: [],
    removeAllCalls: 0,
  };
  const sandbox = {
    localGet: async () => ({ wardenone_config: Object.assign({}, state.config) }),
    removeWardenOneDynamicRules: async () => { state.removeAllCalls += 1; },
    sharedContentConfigSnapshot: async () => { if (options.onPrepare) options.onPrepare(state); return {}; },
    heldHiddenElements: async () => ({}),
    writeDynamicRules: async (update) => {
      state.updates.push(update);
      if (typeof options.onUpdate === 'function') await options.onUpdate(state);
    },
  };
  vm.createContext(sandbox);
  installSessionIo(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(
    sourceBetween('async function commitRemoteListRules', '\nlet __remoteListUpdateInFlight')
      + '\nthis.__commitRemoteListRules = commitRemoteListRules;',
    sandbox,
  );
  return { commit: sandbox.__commitRemoteListRules, state };
}

function runStoredConfigUpdateMigration(config) {
  const cfg = Object.assign({}, config || {});
  const result = require('../extension/upgrade-config.js').migrateStoredConfig(cfg, {});
  return { cfg, changed: result !== false };
}

function loadExactDomainRuleHelpers() {
  /* Seed every resource-type list rather than naming the two this happened to
     need. domainToRule started reading a third the day security rules widened,
     and a sandbox that stubs a hand-picked subset fails as a ReferenceError at
     the moment the code under test grows, not at the moment it goes wrong. */
  const sandbox = Object.assign({}, resourceTypes.resolveAll(BACKGROUND));
  vm.createContext(sandbox);
  installSessionIo(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(
    sourceBetween('function domainToRule', '\nfunction isWardenOneDynamicRuleId')
      + '\n'
      + sourceBetween('function loginCompatibilityRuleCondition', '\nasync function applyLoginCompatibilityRules')
      + '\nthis.__api = { domainToRule, loginCompatibilityRuleCondition };',
    sandbox,
  );
  return sandbox.__api;
}

// Mirrors declarativeNetRequest requestDomains matching: an entry covers the
// named host and its subdomains, but cannot match a hostname merely because it
// begins with the same text.
function requestDomainsMatchHost(condition, rawHost) {
  const host = String(rawHost || '').replace(/^\.+|\.+$/g, '').toLowerCase();
  return Array.from((condition && condition.requestDomains) || []).some((rawDomain) => {
    const domain = String(rawDomain || '').replace(/^\.+|\.+$/g, '').toLowerCase();
    return host === domain || host.endsWith('.' + domain);
  });
}

test('simple-list parser accepts only unambiguous whole hosts', () => {
  const { parseList } = loadNetworkParsers();
  const parsed = Array.from(parseList([
    'plain.feed-fixture.net',
    'www.keep.feed-fixture.net',
    '0.0.0.0 hosts-one.feed-fixture.net hosts-two.feed-fixture.net',
    '127.0.0.1 localhost',
    '::1 ipv6-hosts.feed-fixture.net',
    '||exact-abp.feed-fixture.net^',
    'commented.feed-fixture.net # trailing comment',
    'b\u00fccher.feed-fixture.net',
    'https://url.feed-fixture.net/path',
    '||path-filter.feed-fixture.net/tracker.js$script',
    '||option-filter.feed-fixture.net^$script',
    '@@||exception.feed-fixture.net^',
    '*.wildcard.feed-fixture.net',
    'two.feed-fixture.net domains.feed-fixture.net',
    'comma.feed-fixture.net,second.feed-fixture.net',
  ].join('\n')));

  assert.deepStrictEqual(parsed, [
    'plain.feed-fixture.net',
    'www.keep.feed-fixture.net',
    'hosts-one.feed-fixture.net',
    'hosts-two.feed-fixture.net',
    'ipv6-hosts.feed-fixture.net',
    'exact-abp.feed-fixture.net',
    'commented.feed-fixture.net',
    'xn--bcher-kva.feed-fixture.net',
  ]);
});

/* StevenBlack's hosts list (section of 24 Nov 2023) names CNN's app bundle host. As a third-party tracker rule it hid
   CNN's video player entirely; a security feed naming it still counts, and CNN's telemetry hosts stay blocked. */
test('CNN\'s app host is skipped by tracker and ad lists, never by security lists', () => {
  const real = loadNetworkParsers(true);
  const feed = ['0.0.0.0 registry.api.cnn.io', '0.0.0.0 zion.api.cnn.io', '0.0.0.0 zion-telemetry.api.cnn.io',
    '0.0.0.0 registry.api.cnn.io.mirror-cnn.net'].join('\n');
  const hosts = Array.from(real.parseList(feed));
  const allowed = (kind) => hosts.filter((host) => real.remoteListBlockAllowed(host, '', kind));
  assert.deepStrictEqual(allowed('tracker'), ['zion.api.cnn.io', 'zion-telemetry.api.cnn.io', 'registry.api.cnn.io.mirror-cnn.net'],
    'a tracker list blocks CNN telemetry and look-alikes, but not the app host');
  assert.deepStrictEqual(allowed('adshield'), allowed('tracker'), 'ad lists behave like tracker lists');
  assert.deepStrictEqual(allowed('security'), hosts, 'a security list still blocks every one of them');
});
/* Round 5b, 2026-11-19: Blocklist Project's tracking list names hsforms.com and intercom.io whole, which removed
   HubSpot contact forms and Intercom chat everywhere. Only that list's bare entries are dropped. */
test('Blocklist Project tracking drops only its bare HubSpot forms and Intercom entries', () => {
  const real = loadNetworkParsers(true);
  const listUrl = 'https://raw.githubusercontent.com/blocklistproject/Lists/master/tracking.txt';
  for (const host of ['hsforms.com', 'intercom.io']) {
    assert.strictEqual(real.remoteListBlockAllowed(host, '', 'tracker', listUrl), false, host + ' bare from that list');
    for (const other of [undefined, 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/pro.txt',
      listUrl + '?x=1', listUrl.replace('https:', 'http:')]) {
      assert.strictEqual(real.remoteListBlockAllowed(host, '', 'tracker', other), true, host + ' from ' + other);
    }
    assert.strictEqual(real.remoteListBlockAllowed(host, '', 'security', listUrl), false, 'the exclusion is by source, not kind');
  }
  for (const host of ['perf.hsforms.com', 'nexus-websocket-a.intercom.io', 'hsforms.com.evil-forms.net', 'intercom.io-login.net',
    'www.hsforms.com', 'track.hubspot.com']) {
    assert.strictEqual(real.remoteListBlockAllowed(host, '', 'tracker', listUrl), true, host + ' stays blockable');
  }
  assert.strictEqual(real.remoteListBlockAllowed('hsforms.com', '||hsforms.com/*/counters.gif', 'tracker', listUrl), true,
    'a path rule naming the same host is still kept');
  assert.strictEqual(real.remoteListBlockAllowed('intercom.io', '||intercom.io/messenger/web/page_view_events', 'tracker', listUrl), true);
});

test('media-domain suffix matching preserves exact, child, case, and deceptive-host behavior', () => {
  const real = loadNetworkParsers(true);
  const unfiltered = loadNetworkParsers();
  const known = new Set(real.media.domains);
  const previous = (raw) => {
    const d = String(raw || '').replace(/^www\./, '').toLowerCase();
    if (!d) return false;
    if (known.has(d)) return true;
    for (let dot = d.indexOf('.'); dot !== -1; dot = d.indexOf('.', dot + 1)) {
      if (known.has(d.slice(dot + 1))) return true;
    }
    return false;
  };
  const entries = [];
  for (const domain of known) {
    entries.push([domain, true], [domain.toUpperCase(), true],
      ['www.' + domain, true], ['WWW.' + domain.toUpperCase(), true],
      ['a.' + domain, true], ['a.b.' + domain, true],
      ['not' + domain, previous('not' + domain)], [domain + '.evil.example', false],
      [domain + '-evil.example', false]);
  }
  entries.push(['', false], ['googlevideo.com.evil', false], ['googlevideo-com.example', false],
    ['a.googlevideo.com.evil.example', false], ['a.youtubei.googleapis.com', true]);
  for (const [host, expected] of entries) {
    assert.strictEqual(real.media.isMediaCompatDomain(host), previous(host), 'old/new mismatch: ' + host);
    assert.strictEqual(real.media.isMediaCompatDomain(host), expected, 'unexpected media verdict: ' + host);
    assert.strictEqual(real.media.isMediaCompatDomainLowercase(host.toLowerCase()), expected,
      'normalized path mismatch: ' + host);
  }
  const feed = entries.filter(([host]) => host).map(([host]) => '0.0.0.0 ' + host).join('\n');
  const parsed = Array.from(real.parseList(feed));
  assert.deepStrictEqual(parsed, Array.from(unfiltered.parseList(feed)), 'parsing must retain security-feed candidates');
  assert.deepStrictEqual(parsed.filter(host => real.remoteListBlockAllowed(host, '', 'tracker')),
    parsed.filter(host => !previous(host)), 'tracker compatibility changed');
  assert(parsed.every(host => real.remoteListBlockAllowed(host, '', 'security')), 'media compatibility vetoed security evidence');
});

/* Reported 2026-10-02: Google results for SteamRIP said "On a malware and scam blocklist", and the
   site itself was blocked. Only one of the sixteen security feeds lists steamrip.com; the fakes
   that copy its name are listed by others. The site and its www. host come out however a feed
   writes them. Nothing wider does: any other subdomain a feed lists stays blockable, and the
   copies go on being blocked. */
test('a single-feed listing is dropped for the domain and www only, and everything else is kept', () => {
  const { parseList } = loadNetworkParsers();
  const parsed = Array.from(parseList([
    'steamrip.com',
    'www.steamrip.com',
    '0.0.0.0 steamrip.com',
    '||steamrip.com^',
    '||www.steamrip.com^',
    'STEAMRIP.COM',
    'evil.steamrip.com',
    '0.0.0.0 login.steamrip.com',
    '||cdn.www.steamrip.com^',
    'www2.steamrip.com',
    'steamrip-en.pages.dev',
    '||steamrip.us.com^',
    'steamripzone.com',
    'notsteamrip.com',
  ].join('\n')));
  assert.deepStrictEqual(parsed, [
    'evil.steamrip.com',
    'login.steamrip.com',
    'cdn.www.steamrip.com',
    'www2.steamrip.com',
    'steamrip-en.pages.dev',
    'steamrip.us.com',
    'steamripzone.com',
    'notsteamrip.com',
  ]);

  const fromJson = Array.from(parseList(JSON.stringify({ blocklist: ['steamrip.com', 'steamrip.us.com'] })));
  assert.deepStrictEqual(fromJson, ['steamrip.us.com']);
});

/* Reported 2026-10-17: Google results for support.metamask.io said "On a malware and scam
   blocklist". Two causes. MetaMask's own phishing config keeps the real sites its look-alike
   matching protects under "fuzzylist", and the parser read that key as blocks, so metamask.io,
   etherscan.io and opensea.io were listed by the very feed that protects them. And one feed,
   HaGeZi's threat intelligence list, names the help center itself. */
test('a feed\'s fuzzylist is never read as blocks, and the MetaMask help center comes out alone', () => {
  const { parseList } = loadNetworkParsers();
  const config = {
    version: 2,
    tolerance: 1,
    fuzzylist: ['metamask.io', 'etherscan.io', 'opensea.io', 'launchpad.ethereum.org'],
    whitelist: ['metamask.io', 'opensea.io'],
    blacklist: ['metamask.io-token.vip', 'app-metamask.io', 'etherscan-io.com'],
  };
  assert.deepStrictEqual(Array.from(parseList(JSON.stringify(config))),
    ['metamask.io-token.vip', 'app-metamask.io', 'etherscan-io.com']);
  assert.deepStrictEqual(Array.from(parseList(JSON.stringify({
    FuzzyList: ['metamask.io'],
    list: { fuzzy_list: ['opensea.io'], blocked: ['opensea-io.com'] },
  }))), ['opensea-io.com']);

  const parsed = Array.from(parseList([
    '||support.metamask.io^',
    '0.0.0.0 www.support.metamask.io',
    'SUPPORT.METAMASK.IO',
    '||metamask.io.in^',
    'metamask.io-token.vip',
    'app-metamask.io',
    'support-metamask.io',
    'fake.support.metamask.io',
  ].join('\n')));
  assert.deepStrictEqual(parsed, [
    'metamask.io.in',
    'metamask.io-token.vip',
    'app-metamask.io',
    'support-metamask.io',
    'fake.support.metamask.io',
  ]);
});

/* Parsing a whole feed in one task held the service worker for seconds after a fresh install, and
   a settings change made meanwhile reached open tabs only after it. The update path now parses a
   feed in slices of lines and gives the worker back between them; what comes out must be exactly
   parseList's answer, including repeats that straddle a slice and slices that open with "[". */
test('a long feed parsed in slices gives the worker back and yields exactly parseList\'s hosts', async () => {
  const { parseList, parseListInSlices, yields } = loadNetworkParsers();
  const lines = ['﻿[Adblock Plus 2.0]', '! Title: fixture feed'];
  for (let i = 0; i < 12000; i++) {
    if (i === 3998) lines.push('[section opening the second slice]');
    else if (i === 7998) lines.push('{"looks":"like json"}');
    else if (i % 997 === 0) lines.push('0.0.0.0 hosts-' + i + '.feed-fixture.net hosts-b' + i + '.feed-fixture.net');
    else if (i % 499 === 0) lines.push('||abp-' + i + '.feed-fixture.net^');
    else if (i % 333 === 0) lines.push('https://url-' + i + '.feed-fixture.net/path');
    else if (i % 101 === 0) lines.push('repeat-' + (i % 7) + '.feed-fixture.net');
    else lines.push('host-' + i + '.feed-fixture.net # trailing comment');
  }
  const text = lines.join('\n');
  yields.count = 0;
  const sliced = Array.from(await parseListInSlices(text));
  assert(yields.count >= 3, 'a 12,000-line feed was parsed without giving the worker back: ' + yields.count + ' yields');
  assert.deepStrictEqual(sliced, Array.from(parseList(text)), 'slicing changed the hosts or their order');
  assert(sliced.includes('hosts-b997.feed-fixture.net') && sliced.includes('repeat-0.feed-fixture.net'), 'fixture hosts were not parsed');

  yields.count = 0;
  const json = JSON.stringify({ blocklist: ['json-a.feed-fixture.net', 'json-b.feed-fixture.net'] });
  assert.deepStrictEqual(Array.from(await parseListInSlices(json)), Array.from(parseList(json)), 'a JSON feed changed');
  /* Pretty-printed, a JSON feed runs to thousands of lines, and cut at a line it is not JSON. */
  const longJson = JSON.stringify({ blocklist: Array.from({ length: 6000 }, (_, i) => 'json-' + i + '.feed-fixture.net') }, null, 1);
  const longJsonHosts = Array.from(await parseListInSlices(longJson));
  assert.deepStrictEqual(longJsonHosts, Array.from(parseList(longJson)), 'a long JSON feed was cut into lines');
  assert.strictEqual(longJsonHosts.length, 6000, 'the long JSON fixture did not parse');
  const short = 'one.feed-fixture.net\ntwo.feed-fixture.net';
  assert.deepStrictEqual(Array.from(await parseListInSlices(short)), Array.from(parseList(short)), 'a short feed changed');
  assert.strictEqual(yields.count, 0, 'a JSON or short feed was sliced');
});

test('line scanning preserves slice boundaries, CRLF, and a trailing empty line', async () => {
  const { parseList, parseListInSlices, yields } = loadNetworkParsers();
  const hosts = Array.from({ length: 4000 }, (_, i) => 'host-' + i + '.feed-fixture.net');
  yields.count = 0;
  const exact = hosts.join('\r\n');
  assert.deepStrictEqual(Array.from(await parseListInSlices(exact)), Array.from(parseList(exact)));
  assert.strictEqual(yields.count, 0, 'exactly 4000 lines should stay on the short-list path');

  const over = hosts.join('\r\n') + '\r\n';
  yields.count = 0;
  assert.deepStrictEqual(Array.from(await parseListInSlices(over)), Array.from(parseList(over)));
  assert.strictEqual(yields.count, 2, 'the trailing empty line is the 4001st line');

  const boundary = hosts.join('\r\n') + '\r\n[section] CRLF boundary\r\nlast.feed-fixture.net';
  yields.count = 0;
  assert.deepStrictEqual(Array.from(await parseListInSlices(boundary)), Array.from(parseList(boundary)));
  assert.strictEqual(yields.count, 2);
});

test('network-rule line scanning keeps order, scope, cap, and final unterminated line', () => {
  const { parseNetworkRules } = loadNetworkParsers();
  const feed = [
    '! heading',
    '||first.example^$script,third-party',
    '||ignored.example^$script,redirect=noop',
    '@@||allowed.example^$script,domain=site.example',
    '||last.example^$image,first-party',
  ].join('\r\n');
  const full = Array.from(parseNetworkRules(feed, 700, 10));
  assert.deepStrictEqual(full.map((rule) => rule.id), [700, 701, 702]);
  assert.deepStrictEqual(full.map((rule) => rule.condition.urlFilter), [
    '||first.example^', '||allowed.example^', '||last.example^',
  ]);
  assert.deepStrictEqual(full.map((rule) => rule.condition.domainType), [
    'thirdParty', undefined, 'firstParty',
  ]);
  assert.strictEqual(full[1].action.type, 'allow');
  assert.deepStrictEqual(Array.from(parseNetworkRules(feed + '\r\n', 700, 2)), full.slice(0, 2));
});

test('JSON list parsing does not broaden URLs, options, or allowlist entries', () => {
  const { parseList } = loadNetworkParsers();
  const parsed = Array.from(parseList(JSON.stringify({
    blocklist: ['json.feed-fixture.net', 'https://reject.feed-fixture.net/path', '||scoped.feed-fixture.net^$script'],
    allowlist: ['safe.feed-fixture.net'],
  })));
  assert.deepStrictEqual(parsed, ['json.feed-fixture.net']);
});

test('network parser preserves first/third-party and resource-type scope', () => {
  const { parseNetworkRules } = loadNetworkParsers();
  const third = parseNetworkRules('||cdn.example/ads.js$script,third-party', 100, 10);
  assert.strictEqual(third.length, 1);
  assert.deepStrictEqual(Array.from(third[0].condition.resourceTypes), ['script']);
  assert.strictEqual(third[0].condition.domainType, 'thirdParty');

  const first = parseNetworkRules('||cdn.example/ads.js$script,first-party', 110, 10);
  assert.strictEqual(first.length, 1);
  assert.strictEqual(first[0].condition.domainType, 'firstParty');

  const negatedThird = parseNetworkRules('||cdn.example/ads.js$script,~third-party', 120, 10);
  assert.strictEqual(negatedThird.length, 1);
  assert.strictEqual(negatedThird[0].condition.domainType, 'firstParty');

  assert.strictEqual(parseNetworkRules('||cdn.example^$~image', 130, 10).length, 0);
});

test('unsupported popup and strict-party options are dropped, not broadened', () => {
  const { parseNetworkRules } = loadNetworkParsers();
  for (const option of ['popup', 'popunder', 'strict1p', 'strict3p']) {
    assert.strictEqual(
      parseNetworkRules('||target.example^$' + option, 200, 10).length,
      0,
      option + ' must be rejected',
    );
  }
});

test('redirect length alone is log-only and known auth chains are never interrupted', () => {
  const { redirectChainShouldInterrupt } = loadRedirectPolicy();
  const manyHarmlessHops = {
    hops: Array.from({ length: 12 }, (_, i) => ({ to: 'https://hop' + i + '.example/' })),
    flagged: true,
    maxed: true,
  };
  assert.strictEqual(redirectChainShouldInterrupt(manyHarmlessHops, 'https://portal.example/'), false);
  assert.strictEqual(redirectChainShouldInterrupt({ blocklisted: true, hops: [] }, 'https://evil.example/'), true);
  assert.strictEqual(redirectChainShouldInterrupt({ abuseTld: true, hops: [] }, 'https://evil.example/'), true);
  assert.strictEqual(
    redirectChainShouldInterrupt(
      { blocklisted: true, hops: [{ to: 'https://appleid.apple.com/auth/authorize' }] },
      'https://portal.example/',
    ),
    false,
  );
});

test('a known identity provider remains recognized at the start of a redirect chain', () => {
  const { resetRedirectChain, noteRedirectHop, redirectChainShouldInterrupt, chains } = loadRedirectPolicy();
  for (const [i, origin, auth] of [
    [1, 'https://accounts.google.com/o/oauth2/v2/auth', true],
    [2, 'https://appleid.apple.com/auth/authorize', true],
    [3, 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', true],
    [4, 'https://ordinary.example/start', false],
  ]) {
    const relay = 'https://relay.example/forward';
    const end = 'https://portal.example/callback';
    for (const hadStartEvent of [true, false]) {
      const tabId = i * 2 + Number(hadStartEvent);
      if (hadStartEvent) resetRedirectChain(tabId, origin);
      noteRedirectHop({ tabId, frameId: 0, url: origin, redirectUrl: relay });
      noteRedirectHop({ tabId, frameId: 0, url: relay, redirectUrl: end });
      assert.equal(redirectChainShouldInterrupt(chains[tabId], end), !auth);
      assert.ok(!JSON.stringify(chains[tabId]).includes(origin), 'the provider URL is not stored');
    }
  }
});

test('same-site tracker redirects preserve the page while security and cross-site hops still interrupt', () => {
  const { redirectChainShouldInterrupt } = loadRedirectPolicy();
  for (const [domains, target, extra, expected] of [
    [['tracker.example'], 'https://www.tracker.example/', {}, false],
    [['tracker.example'], 'https://evil.tracker.example/', {}, true],
    [['malware.example'], 'https://malware.example/', {}, true],
    [['tracker.example'], 'https://www.tracker.example/', { abuseTld: true }, true],
    [['tracker.example'], 'https://www.tracker.example/', { fakeInstall: true }, true],
    [['start.example', 'tracker.example'], 'https://www.tracker.example/', {}, true],
    [['yelp.com', 'yelp.co.uk'], 'https://www.yelp.co.uk/', {}, false],
    [['yelp.com', 'yelp.co.uk'], 'https://unsafe.yelp.co.uk/', {}, true],
    [['yelp.com', 'yelp.co.uk'], 'https://www.yelp.co.uk/?next=%2F%2Fexternal.example', {}, true],
    [['tracker.example'], 'not a URL', {}, true],
  ]) assert.equal(redirectChainShouldInterrupt({ blocklisted: true, domains, hops: [{ to: target }], ...extra }, target), expected, JSON.stringify({ domains, target, extra }));
});

test('third-party cookie stripping cannot touch navigation or application traffic', () => {
  const types = Array.from(arrayConstant('THIRD_PARTY_COOKIE_RESOURCE_TYPES'));
  assert.deepStrictEqual(types, ['image', 'ping']);
  const passiveRule = sourceBetween('async function applyThirdPartyCookieRule', 'const TRACKER_COOKIE_RULE_ID');
  assert(passiveRule.includes("requestHeaders: [{ header: 'cookie', operation: 'remove' }]"));
  for (const sensitive of ['main_frame', 'sub_frame', 'xmlhttprequest', 'script']) {
    assert(!types.includes(sensitive), sensitive + ' must retain Set-Cookie headers');
  }
});

test('HTTPS upgrade is opt-in, top-level-only, and excludes local callbacks', () => {
  assert(/forceHttps:\s*false/.test(BACKGROUND), 'forceHttps must default off');
  assert(!/applyHttpsUpgradeRule\(on\s*&&\s*cfg\.forceHttps\s*!==\s*false\)/.test(BACKGROUND));
  assert.deepStrictEqual(Array.from(arrayConstant('HTTPS_UPGRADE_RESOURCE_TYPES')), ['main_frame']);
  const excluded = Array.from(arrayConstant('HTTPS_UPGRADE_EXCLUDED_DOMAINS'));
  assert(excluded.includes('localhost'));
  assert(excluded.includes('127.0.0.1'));
});

test('remote-list commit cannot reinstall DNR rules after the master switch turns off', async () => {
  const beforeCommit = loadRemoteListCommitGuard();
  let releaseFetch;
  const simulatedFetch = new Promise((resolve) => { releaseFetch = resolve; });
  const refresh = (async () => {
    await simulatedFetch;
    return beforeCommit.commit([10000], [{ id: 10000, action: { type: 'block' }, condition: { urlFilter: '||bad.example^' } }]);
  })();
  beforeCommit.state.config.enabled = false;
  releaseFetch();
  const result = await refresh;
  assert.strictEqual(result.applied, false);
  assert.strictEqual(result.disabled, true);
  assert.strictEqual(beforeCommit.state.updates.length, 0,
    'stale refresh reinstalled rules after the master switch turned off');
  assert.strictEqual(beforeCommit.state.removeAllCalls, 1,
    'disabled commit did not reconcile stale WardenOne rules');

  const duringCommit = loadRemoteListCommitGuard({
    onUpdate: async (state) => { state.config.enabled = false; },
  });
  const raced = await duringCommit.commit([], [{ id: 10001, action: { type: 'block' }, condition: { urlFilter: '||bad2.example^' } }]);
  assert.strictEqual(raced.applied, false);
  assert.strictEqual(raced.disabled, true);
  assert.strictEqual(duringCommit.state.updates.length, 1);
  assert.strictEqual(duringCommit.state.removeAllCalls, 1,
    'post-commit master check did not remove rules from a commit-boundary race');

  const preparing = loadRemoteListCommitGuard({ onPrepare: (state) => { state.config.enabled = false; } });
  const stopped = await preparing.commit([], [{ id: 10001 }]);
  assert.strictEqual(stopped.disabled, true);
  assert.strictEqual(preparing.state.updates.length, 0, 'a switch off while settings load must stop the save');

  const unchanged = loadRemoteListCommitGuard();
  const stable = await unchanged.commit([10002], [{ id: 10002 }], true);
  assert.strictEqual(stable.applied, true);
  assert.strictEqual(stable.unchanged, true);
  assert.strictEqual(unchanged.state.updates.length, 0,
    'identical remote-list rules caused an unnecessary Chrome transaction');
  assert(/const unchanged = !!fingerprint && fingerprint === \(previousMeta && previousMeta\.rulesFingerprint\)\s*&& await remoteListRulesInstalled\(addRules\.length, optionRules\.length, redirectRuleCount, cspRuleCount\);\s*const replacement = await commitRemoteListRules\(remoteListRuleIds\(\), desiredRules, unchanged\);/.test(BACKGROUND),
    'remote-list planner did not pass its fingerprint check to the guarded commit');
});

test('location-privacy update migration preserves an explicit disabled setting', () => {
  const explicitOff = runStoredConfigUpdateMigration({ blockGeolocation: false });
  assert.strictEqual(explicitOff.cfg.blockGeolocation, false,
    'migration silently re-enabled location blocking');
  assert.strictEqual(explicitOff.cfg.__locationPrivacyV344Enabled, true);
  assert.strictEqual(explicitOff.changed, true);

  const missing = runStoredConfigUpdateMigration({});
  assert.strictEqual(missing.cfg.blockGeolocation, true,
    'migration did not supply the default for a genuinely missing setting');
  assert.strictEqual(missing.cfg.__locationPrivacyV344Enabled, true);
});

test('whole-domain DNR generators use bounded requestDomains conditions', () => {
  const { domainToRule, loginCompatibilityRuleCondition } = loadExactDomainRuleHelpers();
  const blockRule = domainToRule('blocked.example', 12345);
  assert.deepStrictEqual(Array.from(blockRule.condition.requestDomains || []), ['blocked.example']);
  assert(!Object.prototype.hasOwnProperty.call(blockRule.condition, 'urlFilter'));
  assert(requestDomainsMatchHost(blockRule.condition, 'blocked.example'));
  assert(requestDomainsMatchHost(blockRule.condition, 'cdn.blocked.example'));
  assert(!requestDomainsMatchHost(blockRule.condition, 'blocked.example.evil'),
    'whole-domain block escaped into a hostile suffix');

  const exactLogin = loginCompatibilityRuleCondition('||accounts.google.com');
  assert.deepStrictEqual(Array.from(exactLogin.requestDomains || []), ['accounts.google.com']);
  assert(!Object.prototype.hasOwnProperty.call(exactLogin, 'urlFilter'));
  assert(requestDomainsMatchHost(exactLogin, 'accounts.google.com'));
  assert(!requestDomainsMatchHost(exactLogin, 'accounts.google.com.evil'),
    'whole-domain allow escaped into a hostile suffix');

  const pathLogin = loginCompatibilityRuleCondition('||accounts.google.com/gsi/');
  assert.strictEqual(pathLogin.urlFilter, '||accounts.google.com/gsi/');
  assert(!Object.prototype.hasOwnProperty.call(pathLogin, 'requestDomains'),
    'path-scoped login rule was incorrectly broadened into a domain allow');

  const facebookOAuth = loginCompatibilityRuleCondition({
    requestDomains: ['facebook.com'],
    urlFilter: '/dialog/oauth',
  });
  assert.deepStrictEqual(Array.from(facebookOAuth.requestDomains || []), ['facebook.com']);
  assert.strictEqual(facebookOAuth.urlFilter, '/dialog/oauth');
  assert(requestDomainsMatchHost(facebookOAuth, 'www.facebook.com'));
  assert(requestDomainsMatchHost(facebookOAuth, 'm.facebook.com'));
  assert(!requestDomainsMatchHost(facebookOAuth, 'unrelated.example'),
    'an OAuth-looking query on an unrelated host matched the Facebook allowance');
  assert(new URL('https://www.facebook.com/v24.0/dialog/oauth?client_id=client').pathname.includes(facebookOAuth.urlFilter),
    'Facebook\'s versioned OAuth path is not covered by the bounded rule');

  assert(!/urlFilter:\s*['"]\|\|['"]\s*\+/.test(BACKGROUND),
    'a generated whole-domain rule still uses an unbounded ||domain URL filter');
});

test('background no longer closes blank login popups or blocks client-cert prompts', () => {
  assert(!BACKGROUND.includes('maybeCloseBlankPopupTarget'));
  assert(!BACKGROUND.includes('tabsRemoveSafe'));
  const sandbox = {
    trustHostFromUrl: () => 'portal.example',
    recentlyForcedFromHttp: () => null,
  };
  vm.createContext(sandbox);
  installSessionIo(sandbox);
  installEngineAmbient(sandbox);
  vm.runInContext(
    sourceBetween('function classifyTrustError', '\nasync function trustErrorPageUrl')
      + '\nthis.__classifyTrustError = classifyTrustError;',
    sandbox,
  );
  assert.strictEqual(
    sandbox.__classifyTrustError(
      'net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED',
      'https://portal.example/',
      { forceHttps: false },
      1,
    ),
    null,
  );
});

test('media compatibility removes stale edge-ad blocks while retaining Twitch media allows', async () => {
  const { apply, state } = loadMediaCompatibilityRules();
  await apply(true);
  assert(state.updates[0].removeRuleIds.includes(806090),
    'media compatibility did not remove the formerly installed edge-ad rule');
  assert(!state.rules.some((rule) =>
    rule.condition && rule.condition.urlFilter === '||edge.ads.twitch.tv^'),
  'edge.ads.twitch.tv must not be blocked by DNR');

  const broadTwitchAllow = state.rules.find((rule) =>
    rule.condition && Array.from(rule.condition.requestDomains || []).includes('twitch.tv'));
  assert(broadTwitchAllow, 'missing broad Twitch compatibility allow');
  assert.strictEqual(broadTwitchAllow.action.type, 'allow');
  assert(broadTwitchAllow.priority > 1100 && broadTwitchAllow.priority < 2000,
    'Twitch compatibility must stay above ordinary ad rules and below security blocks');
  assert(!Object.prototype.hasOwnProperty.call(broadTwitchAllow.condition, 'urlFilter'),
    'Twitch compatibility allow must use a bounded requestDomains condition');
  assert(!requestDomainsMatchHost(broadTwitchAllow.condition, 'twitch.tv.evil'),
    'Twitch compatibility allow escaped into a hostile suffix');
  assert(Array.from(broadTwitchAllow.condition.resourceTypes || []).includes('media'),
    'Twitch compatibility allow no longer covers media');

  const updateCount = state.updates.length;
  await apply(true);
  assert.strictEqual(state.updates.length, updateCount,
    'unchanged media compatibility state performed a redundant DNR update');
});

test('media compatibility replaces legacy frame exemptions without overriding security rules', async () => {
  const { apply, securityRule, state } = loadMediaCompatibilityRules();
  await apply(true);
  assert(state.updates[0].removeRuleIds.includes(806000), 'the legacy frame exemption must be removed');
  assert(state.rules.every((rule) => rule.action.type === 'allow'), 'media compatibility must never exempt descendants');
  for (const domain of ['youtube.com', 'youtube-nocookie.com', 'youtu.be']) {
    const frame = state.rules.find((rule) => rule.condition.requestDomains.includes(domain)
      && rule.condition.resourceTypes.includes('main_frame'));
    assert(frame, domain + ' retains its frame-navigation compatibility rule');
    assert.deepStrictEqual(Array.from(frame.condition.resourceTypes), ['main_frame', 'sub_frame']);
  }
  for (const rule of state.rules) {
    const domains = Array.from(rule.condition.requestDomains || []);
    assert(domains.length > 0, 'every media exception must name a destination');
    if (!rule.condition.resourceTypes.includes('main_frame')) {
      assert(rule.condition.initiatorDomains.length > 0, 'subresource exceptions must name initiators');
    }
    const security = securityRule(domains[0], 6000001, 'security');
    assert(security.priority > rule.priority, 'security blocks must outrank media exceptions for ' + domains[0]);
  }
  await apply(false);
  assert.equal(state.rules.length, 0, 'disabling compatibility clears the entire old and new band');
});

test('X application-family DNR allows are first-party scoped and keep ping blocking intact', async () => {
  const { apply, state } = loadMediaCompatibilityRules();
  await apply(true);
  const expectedInitiators = ['twitter.com', 'x.com'];
  for (const domain of ['x.com', 'twitter.com', 'twimg.com']) {
    const rule = state.rules.find((candidate) =>
      candidate.condition && Array.from(candidate.condition.requestDomains || []).includes(domain));
    assert(rule, 'missing X application-family allow for ' + domain);
    assert.strictEqual(rule.action.type, 'allow', domain + ' must use a scoped allow, not allowAllRequests');
    assert(rule.priority > 1100 && rule.priority < 2000, domain + ' must retain the security priority boundary');
    assert.deepStrictEqual(
      Array.from(rule.condition.initiatorDomains || []).sort(),
      expectedInitiators,
      domain + ' must only be allowed for X/Twitter initiators',
    );
    const types = Array.from(rule.condition.resourceTypes || []);
    for (const required of ['script', 'stylesheet', 'image', 'font', 'xmlhttprequest', 'media', 'websocket']) {
      assert(types.includes(required), domain + ' compatibility is missing ' + required);
    }
    assert(!types.includes('ping'), domain + ' compatibility must not unblock tracking pings');
    assert(!rule.condition.urlFilter, domain + ' compatibility must use exact requestDomains, not a prefix URL filter');
  }
  assert(!state.rules.some((rule) =>
    rule.action && rule.action.type === 'allowAllRequests'
      && rule.condition
      && /(?:x|twitter|twimg)\.com/.test(String(rule.condition.urlFilter || ''))),
  'X compatibility must not use a blanket allowAllRequests rule');
});
test('YouTube pause coordinates narrowly scoped ad requests and restore removes them', async () => {
  const { apply, securityRule, state } = loadMediaCompatibilityRules();
  const adRules = () => state.rules.filter(rule => rule.condition.requestDomains.some(domain => /doubleclick|googlesyndication|googleadservices/.test(domain)));
  await apply(true);
  assert.equal(adRules().length, 0);
  const cfg = { siteOverrides: { 'm.youtube.com': { scriptletEngine: false }, 'elsewhere.example': { scriptletEngine: false },
    'youtube.com.attacker.example': { scriptletEngine: false }, 'youtube.com': { adShield: false } } };
  await apply(true, undefined, undefined, cfg);
  assert.equal(adRules().length, 6);
  for (const rule of adRules()) {
    assert.equal(rule.action.type, 'allow');
    assert.deepEqual(Array.from(rule.condition.initiatorDomains), ['m.youtube.com']);
    assert(!rule.condition.resourceTypes.includes('main_frame'));
    assert.equal(rule.priority, 1900);
    assert(securityRule(rule.condition.requestDomains[0], 6000001, 'security').priority > rule.priority);
    assert(2000 > rule.priority, 'targeted malicious resource blocks retain authority');
  }
  const writes = state.updates.length;
  await apply(true, undefined, undefined, cfg); assert.equal(state.updates.length, writes);
  await apply(true, undefined, undefined, { siteOverrides: {} });
  assert.equal(adRules().length, 0, 'restore removes the ad allowances');
  await apply(true, undefined, undefined, { scriptletEngine: false });
  assert.equal(adRules().length, 6);
  assert.deepEqual(Array.from(adRules()[0].condition.initiatorDomains), ['youtube.com', 'youtube-nocookie.com']);
  state.failWrite = true;
  assert.equal(await apply(false), false);
  await apply(false); assert.equal(state.rules.length, 0, 'failed removal retries on the same state');
});

test('X compatibility does not globally exempt Twitter tracking infrastructure', () => {
  const protectedMatch = BACKGROUND.match(/const\s+TRACKER_PROTECTED_DOMAINS\s*=\s*new Set\((\[[\s\S]*?\])\);/);
  const neverBlockMatch = BACKGROUND.match(/const\s+NEVER_BLOCK_DOMAINS\s*=\s*new Set\((\[[\s\S]*?\])\);/);
  assert(protectedMatch && neverBlockMatch, 'missing tracker or never-block domain set');
  const protectedDomains = Array.from(vm.runInNewContext(protectedMatch[1]));
  const neverBlockDomains = Array.from(vm.runInNewContext(neverBlockMatch[1]));
  for (const domain of ['x.com', 'twitter.com', 'twimg.com']) {
    assert(!protectedDomains.includes(domain), domain + ' was globally exempted from tracker learning');
  }
  for (const domain of ['x.com', 'twitter.com', 'twimg.com']) {
    assert(!neverBlockDomains.includes(domain), domain + ' was globally exempted from downloaded network filters');
  }
  const trackerIgnoreLine = /TRACKER_IGNORE=\/([^\n]+)\/i/.exec(CONTENT);
  assert(trackerIgnoreLine, 'missing tracker-ignore policy in shipped content');
  for (const token of ['x\\.com', 'twitter\\.com', 'twimg\\.com']) {
    assert(!trackerIgnoreLine[1].includes(token), token + ' was globally ignored by tracker observation');
  }
});

test('a trusted app keeps its functional socket, not just its xhr', () => {
  /* A downloaded rule that names no resourceTypes matches EVERY type. Allowing
     xhr but not websocket on the same host lets the fetch through and drops the
     socket, which does not read as a block -- it reads as a feature quietly not
     working. Reported as: the Spotify web player plays fine but Discord never
     shows what you are listening to, because the player publishes that state
     over a socket. */
  const fnStart = BACKGROUND.indexOf('async function applyNeverBlockAllowRules');
  const fnEnd = BACKGROUND.indexOf('function isMediaCompatFilter');
  assert(fnStart > 0 && fnEnd > fnStart, 'the never-block allow builder moved');
  const typesMatch = BACKGROUND.slice(fnStart, fnEnd).match(/resourceTypes:\s*(\[[^\]]*\])/);
  assert(typesMatch, 'the never-block allow rule no longer names its resource types');
  const types = vm.runInNewContext(typesMatch[1]);
  for (const type of ['script', 'stylesheet', 'font', 'xmlhttprequest', 'websocket', 'sub_frame']) {
    assert(types.includes(type), type + ' is functional infrastructure and must survive a false positive');
  }
  /* And the property this rule has always had, which the fix must not trade away:
     a pixel served from a trusted domain stays blockable. */
  for (const type of ['image', 'ping']) {
    assert(!types.includes(type), type + ' must stay blockable so tracking pixels are not exempted');
  }
});

test('trusted infrastructure covers hosts that are not siblings of the apex', () => {
  /* isNeverBlockDomain matches by suffix, so a host on a different registrable
     domain is never covered by the app it belongs to. Each of these serves a
     listed app and would not be protected by that app's entry. */
  const start = BACKGROUND.indexOf('const NEVER_BLOCK_DOMAINS');
  const end = BACKGROUND.indexOf('async function applyNeverBlockAllowRules');
  assert(start > 0 && end > start, 'the never-block domain region moved');
  const region = BACKGROUND.slice(start, end);
  for (const [domain, why] of [
    ['discord.gg', 'gateway.discord.gg carries every message and presence update'],
    ['scdn.co', 'i.scdn.co is where Spotify artwork comes from'],
    ['spotifycdn.com', 'Spotify player assets'],
  ]) {
    assert(region.includes("'" + domain + "'"), domain + ' is unprotected: ' + why);
  }
});


test('an ad-block wall is told apart from an access gate and from a page that mentions one', () => {
  const { looksLikeWall } = require('../extension/anti-adblock-shield.js');
  // Wordings taken off real walls, including the two YouTube variants that never put the
  // words "ad blocker" in the sentence doing the blocking.
  for (const text of [
    'Ad blockers are not allowed on YouTube. Try YouTube Premium.',
    'Video player will be blocked after 3 videos',
    'Video playback is blocked unless YouTube is allowlisted or the ad blocker is disabled.',
    'Video playback will be blocked unless YouTube is\nallowlisted or the ad\u00a0blocker is disabled.',
    'Please disable your ad blocker to continue reading.',
    'Werbeblocker erkannt. Bitte deaktivieren Sie ihn.',
    'Nous avons d\u00e9tect\u00e9 un bloqueur de publicit\u00e9. Merci de le d\u00e9sactiver.',
  ]) assert(looksLikeWall(text, false), text);
  // A gate deciding who may watch is not a wall, even when it says the word, and stays put
  // however much of the viewport it covers.
  for (const text of ['Subscribe to watch this video', 'Sign in to confirm you\u2019re not a bot',
    'Ad blockers are not allowed on YouTube. Verify\nthat you are human.', 'This video is members only.',
    'Video playback is blocked unless YouTube is allowlisted or the ad blocker is disabled. Sign in to watch.']) {
    assert(!looksLikeWall(text, false), text);
    assert(!looksLikeWall(text, true), text + ' (covering)');
  }
  // Prose about ad blockers asks the reader for nothing, so it only counts once something is
  // covering the viewport -- which an article body, held off by looksLikeContent, never is.
  for (const text of ['How ad blockers work', 'The best ad blockers of 2026, ranked.']) {
    assert(!looksLikeWall(text, false), text);
    assert(looksLikeWall(text, true), text + ' (covering)');
  }
  assert(!looksLikeWall('Accept cookies to continue.', true));
});

test('only a blocked anti-adblock loader has its error stopped', () => {
  const { isLoaderError } = require('../extension/anti-adblock-shield.js');
  class Script { constructor(src) { this.src = src; } }
  class Img { constructor(src) { this.src = src; } }
  const trusted = (target) => ({ isTrusted: true, target });
  // The three publishers that rendered blank, by the loader each one used.
  for (const src of ['https://html-load.com/themeBundle/abc.js', 'https://html-load.com/app.js',
    'https://stg.html-load.com/themeBundle/x.js', 'https://html-load.cc/core.js',
    'https://content-loader.com/loader.js']) {
    assert(isLoaderError(trusted(new Script(src)), Script), src);
  }
  assert(!isLoaderError(trusted(new Script('https://cdn.example.com/app.js')), Script), 'an ordinary script error passes');
  assert(!isLoaderError(trusted(new Img('https://html-load.com/pixel.gif')), Script), 'a non-script resource passes');
  assert(!isLoaderError(trusted(new Script('https://html-load.com.example.org/app.js')), Script), 'a lookalike host passes');
  assert(!isLoaderError(trusted(new Script('https://nothtml-load.com/app.js')), Script), 'a suffix-only lookalike passes');
  assert(!isLoaderError({ isTrusted: false, target: new Script('https://html-load.com/app.js') }, Script),
    'a page-dispatched error cannot use this to silence anything');
  assert(!isLoaderError(trusted(new Script('not a url')), Script));
});

test('a blocked loader cannot run its inline page replacement handler', () => {
  const { stopLoaderError } = require('../extension/anti-adblock-shield.js');
  class Script {
    constructor(src) { this.src = src; this.onerror = () => {}; this.attributes = new Set(['onerror']); }
    removeAttribute(name) { this.attributes.delete(name); }
  }
  const target = new Script('https://html-load.com/core.js');
  let stopped = false;
  const event = { isTrusted: true, target, stopImmediatePropagation() { stopped = true; } };
  assert(stopLoaderError(event, Script));
  assert(stopped);
  assert.strictEqual(target.onerror, null);
  assert(!target.attributes.has('onerror'));

  const unrelated = new Script('https://cdn.example.com/app.js');
  stopped = false;
  assert(!stopLoaderError({ ...event, target: unrelated }, Script));
  assert(!stopped);
  assert.strictEqual(typeof unrelated.onerror, 'function');
  assert(unrelated.attributes.has('onerror'));
});

test('Anti-Adblock Shield registration follows the master and its own switch', async () => {
  const registry = new Map();
  const scripting = {
    async getRegisteredContentScripts({ ids }) { return ids.map(id => registry.get(id)).filter(Boolean); },
    async registerContentScripts(rows) { for (const row of rows) registry.set(row.id, row); },
    async updateContentScripts(rows) { for (const row of rows) registry.set(row.id, row); },
    async unregisterContentScripts({ ids }) { for (const id of ids) registry.delete(id); },
  };
  const sandbox = {
    chrome: { scripting }, WOAntiAdblockShield: require('../extension/anti-adblock-shield.js'),
    activeAllowlist: cfg => cfg.allowlist || [], hostMatchesSite: (host, site) => host === site || host.endsWith('.' + site),
  };
  vm.runInNewContext(sourceBetween('function antiAdblockShieldOn(', '\nasync function reconcileConsentWallInjection('), sandbox);
  const id = 'wo-anti-adblock-shield';
  await sandbox.reconcileAntiAdblockShieldInjection({});
  const registration = registry.get(id);
  assert.deepStrictEqual(Array.from(registration.matches), ['<all_urls>']);
  assert.strictEqual(registration.runAt, 'document_start');
  assert.strictEqual(registration.world, 'ISOLATED');
  assert(!registration.allFrames);
  // A paused site no longer changes the registration: the page script reads the same switches
  // and stands down there, which is the only place the wall actually is.
  await sandbox.reconcileAntiAdblockShieldInjection({ allowlist: ['mirror.co.uk'], siteOverrides: { 'youtube.com': { antiAdblockShield: false } } });
  assert.deepStrictEqual(Array.from(registry.get(id).matches), ['<all_urls>']);
  assert(!sandbox.WOAntiAdblockShield.activeForHost({ allowlist: ['mirror.co.uk'] }, 'www.mirror.co.uk'));
  assert(!sandbox.WOAntiAdblockShield.activeForHost({ siteOverrides: { 'youtube.com': { antiAdblockShield: false } } }, 'www.youtube.com'));
  assert(sandbox.WOAntiAdblockShield.activeForHost({ allowlist: ['mirror.co.uk'] }, 'www.techradar.com'));
  await sandbox.reconcileAntiAdblockShieldInjection({ antiAdblockShield: false });
  assert(!registry.has(id));
  await sandbox.reconcileAntiAdblockShieldInjection({});
  await sandbox.reconcileAntiAdblockShieldInjection({ enabled: false });
  assert(!registry.has(id));
});

test('Anti-Adblock rollback derives the site from the current top document', async () => {
  const current = { adShield: true, blockTrackers: true };
  const history = [];
  const recovery = require('../extension/site-recovery.js');
  const sandbox = {
    URL, WOAntiAdblockShield: require('../extension/anti-adblock-shield.js'), WOSiteRecovery: recovery, INCOGNITO_CONTEXT: false,
    messageSenderStillCurrent: async sender => sender.frameId === 0 && sender.current === true,
    localGet: async () => ({ wardenone_config: current }),
    activeAllowlist: cfg => cfg.allowlist || [], hostMatchesSite: (host, site) => host === site || host.endsWith('.' + site),
    normalizeAllowlistHost: host => host.replace(/^www\./, ''),
    updateStoredConfig: async update => update(current), queueHistory: entry => history.push(entry),
  };
  vm.runInNewContext(sourceBetween('function antiAdblockShieldOn(', '\nasync function reconcileConsentWallInjection(')
    + sourceBetween('async function recordAntiAdblockResult(', '\nasync function siteRecoveryAction('), sandbox);
  const event = { kind: 'anti-adblock-result', outcome: 'rollback' };
  const sender = { url: 'https://www.techradar.com/uk?private=value', frameId: 0, current: true };
  for (const invalid of [{ ...sender, frameId: 1 }, { ...sender, current: false }, { ...sender, url: 'http://www.techradar.com/' }]) {
    assert(!(await sandbox.recordAntiAdblockResult(event, invalid)).ok);
  }
  // Extra fields are a forged report, whatever they say.
  assert(!(await sandbox.recordAntiAdblockResult({ ...event, host: 'www.youtube.com' }, sender)).ok);
  assert((await sandbox.recordAntiAdblockResult(event, sender)).paused);
  assert.strictEqual(current.siteRecoveryUntil['techradar.com'].key, 'antiAdblockShield');
  assert(current.adShield && current.blockTrackers);
  assert.strictEqual(history.length, 1);
  assert.strictEqual(history[0].url, 'https://www.techradar.com');
  const effective = recovery.effective(current, Date.now(), sandbox.normalizeAllowlistHost);
  assert(!sandbox.antiAdblockActiveFor(effective, 'www.techradar.com'));
  assert(sandbox.antiAdblockActiveFor(effective, 'www.tomshardware.com'));
});

void (async () => {
  let failures = 0;
  for (const item of tests) {
    try {
      await item.fn();
      console.log('ok - ' + item.name);
    } catch (error) {
      failures += 1;
      console.error('not ok - ' + item.name);
      console.error(error && error.stack ? error.stack : error);
    }
  }

  if (failures) process.exitCode = 1;
  else console.log('\n' + tests.length + ' network compatibility tests passed.');
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});

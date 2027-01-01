/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const vm = require('vm');
const { webcrypto } = require('crypto');
const source = fs.readFileSync('extension/background.js', 'utf8');
const ORIGIN = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/';
const HANDLE = 'a'.repeat(32);
const URL_A = 'https://shared.example.com/tenant-a?token=secret-value';
function region(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, start);
  return source.slice(a, b);
}
function world(store = {}, verdict = { ok: true, hit: true, threats: ['MALWARE'] }) {
  let now = 1700000000000;
  const activeTabs = new Map();
  const calls = [], updates = [], history = [], programGrants = [];
  let programGrantResult = true;
  const session = {
    async get(key) { return structuredClone({ [key]: store[key] }); },
    async set(values) { Object.assign(store, structuredClone(values)); },
    async remove(key) { delete store[key]; },
  };
  const box = {
    URL, TextEncoder, Uint8Array, crypto: webcrypto, console,
    Date: class extends Date { static now() { return now; } },
    chrome: { storage: { session }, runtime: { id: ORIGIN.split('/')[2], getURL: p => ORIGIN + p,
      getContexts: async () => [...activeTabs].map(([tabId, tab]) => ({ ...tab, tabId, frameId: 0,
        documentUrl: tab.url, contextType: 'TAB' })) },
      webNavigation: { getFrame: async ({ tabId }) => ({ documentId: activeTabs.get(tabId)?.documentId }) } },
    INCOGNITO_CONTEXT: false,
    isLocalOrPrivateHost: host => host === '127.0.0.1' || host === 'localhost' || host.endsWith('.local'),
    isLocalTrustHost: () => false,
    isNeverBlockDomain: host => /(^|\.)discord\.com$/i.test(String(host || '')),
    trustHostFromUrl: raw => new URL(raw).hostname,
    queueHistory: entry => history.push(entry),
    urlReputationConfig: async () => ({ enabled: true }),
    locallyBlockedReputationHost: async () => '',
    localPhishingUrlVerdict: async () => null,
    registerListener: () => {},
    urlReputationLookupUrl: async url => { calls.push(url); return structuredClone(verdict); },
    tabsGet: async id => ({ id, ...activeTabs.get(id) }), tabsUpdate: async (...args) => updates.push(args),
    bumpBadge() {}, safeBrowsingThreatLabel: () => 'malware',
    safeBrowsingBlockPageUrl: async () => ORIGIN + 'safe-browsing-block.html?w=' + HANDLE,
    showIpProgramBlockPage: async () => false,
    allowIpProgramOnce: async (tabId, url) => { programGrants.push([tabId, url]); return programGrantResult; },
  };
  vm.createContext(box);
  vm.runInContext([
    region('function normalizeSafeBrowsingUrl(url)', '\n// PRIV-03'),
    region('const WARNING_RECORD_PREFIX = ', '\nfunction warningRecordHandle'),
    'const safeBrowsingNavigationChecks = new Set();',
    region('const SAFE_BROWSING_BYPASS_KEY = ', '\nasync function checkVirusTotalUrl'),
    region('async function messageSenderStillCurrent(', '\nfunction messageCleanHost('),
    'globalThis.api = { addSafeBrowsingBypass, consumeSafeBrowsingBypass, clearSafeBrowsingBypass, handleSafeBrowsingNavigation, key: SAFE_BROWSING_BYPASS_KEY };',
  ].join('\n'), box);
  const sender = (tabId = 7, handle = HANDLE) => ({
    id: box.chrome.runtime.id, frameId: 0, documentId: 'document-a', tab: { id: tabId }, url: ORIGIN + 'safe-browsing-block.html?w=' + handle,
  });
  const seed = (tabId = 7, url = URL_A, handle = HANDLE, fields = {}) => {
    activeTabs.set(tabId, { url: ORIGIN + 'safe-browsing-block.html?w=' + handle, documentId: 'document-a', incognito: false });
    store['wardenone_warning:' + handle] = { kind: 'safe-browsing', context: 'page', tabId, url, at: now, ...fields };
    return sender(tabId, handle);
  };
  const navigate = (tabId = 7, url = URL_A, frameId = 0) => {
    if (frameId === 0) activeTabs.set(tabId, { url, documentId: 'document-a', incognito: false });
    return box.api.handleSafeBrowsingNavigation({ tabId, url, frameId });
  };
  return { ...box.api, store, session, seed, sender, navigate, calls, updates, history, programGrants,
    refuseProgramGrant() { programGrantResult = false; }, advance(ms) { now += ms; },
    active(url, document = 'document-a', privateTab = false) { activeTabs.set(7, { url, documentId: document, incognito: privateTab }); } };
}
async function grant(w, tabId = 7, url = URL_A, handle = HANDLE) {
  assert.equal((await w.addSafeBrowsingBypass(handle, w.seed(tabId, url, handle))).ok, true);
}
async function run() {
  for (const [url, document, privateTab] of [['https://elsewhere.example/', 'document-a', false],
    [ORIGIN + 'safe-browsing-block.html?w=' + HANDLE, 'document-b', false],
    [ORIGIN + 'safe-browsing-block.html?w=' + HANDLE, 'document-a', true]]) {
    const w = world(), sender = w.seed();
    w.active(url, document, privateTab);
    assert.equal((await w.addSafeBrowsingBypass(HANDLE, sender)).ok, false, 'a stale or cross-context warning cannot issue a grant');
    assert(!w.store[w.key]);
  }
  {
    const w = world(); await grant(w);
    assert(!w.store['wardenone_warning:' + HANDLE]);
    assert(!JSON.stringify(w.store).includes('secret-value'), 'grant stores a digest, not the address');
    assert(!JSON.stringify(w.history).includes('secret-value'));
    assert.equal(w.history[0].detail.uses, 1);
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A + '#section'), true);
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A), false);
    assert(!w.store[w.key]);
  }
  for (const url of [
    'https://shared.example.com/tenant-b?token=secret-value',
    URL_A + '-changed', URL_A.replace('https:', 'http:'),
    URL_A.replace('.com/', '.com:8443/'), URL_A.replace('shared.', 'other.'), 'about:blank',
  ]) {
    const w = world(); await grant(w);
    assert.equal(await w.consumeSafeBrowsingBypass(7, url), false, url);
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A), false, 'another navigation cancels the grant');
  }
  {
    /* A bare IP program warning also opens its network rule, for that tab and that exact address. */
    const program = 'http://93.184.216.34/files/a/setup.exe?id=1';
    const w = world();
    assert.equal((await w.addSafeBrowsingBypass(HANDLE, w.seed(7, program, HANDLE, { ipProgram: true }))).ok, true);
    assert.deepEqual(w.programGrants, [[7, program]]);
    const plain = world(); await grant(plain);
    assert.equal(plain.programGrants.length, 0, 'an ordinary reputation warning opens no network rule');
    const refused = world(); refused.refuseProgramGrant();
    assert.equal((await refused.addSafeBrowsingBypass(HANDLE, refused.seed(7, program, HANDLE, { ipProgram: true }))).ok, false,
      'without the network rule the grant would only reach a blocked page');
    assert(refused.store['wardenone_warning:' + HANDLE], 'a failed grant keeps the warning so it can be tried again');
    assert(!refused.store[refused.key], 'and records no navigation grant');
  }
  {
    const w = world(); await grant(w);
    assert.equal(await w.consumeSafeBrowsingBypass(8, URL_A), false);
    await w.navigate(7, URL_A, 2);
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A), true, 'another tab or subframe cannot consume it');
  }
  {
    /* Until the blocked page commits, the tab still shows the page it came from with nothing pending. */
    const w = world();
    w.active('https://previous.example/');
    await w.handleSafeBrowsingNavigation({ tabId: 7, url: URL_A, frameId: 0 });
    assert.equal(w.updates.length, 1, 'a page blocked before it commits still gets the warning');
    const blank = world();
    blank.active('about:blank');
    await blank.handleSafeBrowsingNavigation({ tabId: 7, url: URL_A, frameId: 0 });
    assert.equal(blank.updates.length, 1, 'a new tab blocked on its first page gets the warning');
    const moved = world();
    moved.active('https://previous.example/');
    const pending = moved.handleSafeBrowsingNavigation({ tabId: 7, url: URL_A, frameId: 0 });
    moved.active('https://next.example/');
    await pending;
    assert.equal(moved.updates.length, 0, 'a tab that moved on to another page is left alone');
  }
  for (const elapsed of [59999, 60000, 60001]) {
    const w = world(); await grant(w); w.advance(elapsed);
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A), elapsed < 60000, 'expiry at ' + elapsed);
  }
  {
    const w = world(); await grant(w);
    const outcomes = await Promise.all([w.consumeSafeBrowsingBypass(7, URL_A), w.consumeSafeBrowsingBypass(7, URL_A)]);
    assert.equal(outcomes.filter(Boolean).length, 1, 'concurrent navigation checks cannot reuse a grant');
    const sender = w.seed();
    const replays = await Promise.all([w.addSafeBrowsingBypass(HANDLE, sender), w.addSafeBrowsingBypass(HANDLE, sender)]);
    assert.equal(replays.filter(r => r.ok).length, 1, 'the warning record can only grant once');
  }
  {
    const w = world();
    await Promise.all([grant(w), grant(w, 8, URL_A, 'b'.repeat(32))]);
    await w.clearSafeBrowsingBypass(7);
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A), false);
    assert.equal(await w.consumeSafeBrowsingBypass(8, URL_A), true, 'concurrent grants retain separate tabs');
  }
  {
    const w = world(); await grant(w);
    const restarted = world(w.store);
    assert.equal(await restarted.consumeSafeBrowsingBypass(7, URL_A), true, 'worker restart preserves unused grant');
    assert.equal(await world(w.store).consumeSafeBrowsingBypass(7, URL_A), false, 'restart cannot restore consumed grant');
    const legacy = world({ __wardenone_sb_bypass: { 'shared.example.com': Date.now() + 1800000 } });
    assert.equal(await legacy.consumeSafeBrowsingBypass(7, URL_A), false, 'legacy host grants have no authority');
  }
  const forged = [
    s => ({ ...s, id: 'other-extension' }), s => ({ ...s, frameId: 1 }),
    s => ({ ...s, url: 'https://evil.example/' }), s => ({ ...s, url: ORIGIN + 'popup.html' }),
    s => ({ ...s, url: s.url + '&other=1' }), s => ({ ...s, tab: { id: 8 } }),
    s => ({ ...s, tab: undefined }), s => ({ ...s, frameId: undefined }),
    s => ({ ...s, documentId: undefined }), s => ({ ...s, documentId: 'replaced-document' }),
  ];
  for (const change of forged) {
    const w = world();
    assert.equal((await w.addSafeBrowsingBypass(HANDLE, change(w.seed()))).ok, false);
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A), false);
  }
  for (const fields of [
    { kind: 'redirect' }, { context: 'download' }, { tabId: '7' }, { at: 1 },
    { at: 1700000000001 }, { at: '1700000000000' }, { url: 'file:///secret' }, { url: 'http://127.0.0.1/' },
  ]) {
    const w = world();
    assert.equal((await w.addSafeBrowsingBypass(HANDLE, w.seed(7, URL_A, HANDLE, fields))).ok, false, JSON.stringify(fields));
  }
  {
    const w = world();
    assert.equal((await w.addSafeBrowsingBypass(HANDLE, w.sender())).ok, false);
    assert.equal((await w.addSafeBrowsingBypass('../key', w.seed())).ok, false);
    const sender = w.seed();
    w.session.set = async () => { throw Error('storage unavailable'); };
    assert.equal((await w.addSafeBrowsingBypass(HANDLE, sender)).ok, false);
    assert(!w.store['wardenone_warning:' + HANDLE], 'failed persistence does not leave a replayable warning');
  }
  {
    const w = world(); await grant(w);
    w.session.remove = async () => { throw Error('storage unavailable'); };
    assert.equal(await w.consumeSafeBrowsingBypass(7, URL_A), false, 'failed consumption cannot authorize navigation');
  }
  {
    const w = world(); await grant(w);
    await w.navigate(); assert.equal(w.calls.length, 0); assert.equal(w.updates.length, 0);
    await w.navigate(); await w.navigate();
    assert.equal(w.calls.length, 2); assert.equal(w.updates.length, 2, 'even immediate repeated visits are blocked');
    await grant(w);
    await w.navigate();
    await w.navigate(7, 'https://shared.example.com/tenant-b');
    assert.equal(w.calls.at(-1), 'https://shared.example.com/tenant-b', 'redirect destination is checked');
    assert.equal(w.updates.length, 3);
  }
  assert(source.includes('respond(addSafeBrowsingBypass(msg.handle, sender), sendResponse)'));
  assert(source.includes('void clearSafeBrowsingBypass(tabId)'));
  assert(source.includes("if ((details.transitionQualifiers || []).includes('server_redirect')) handleSafeBrowsingNavigation(details)"));
  assert.match(fs.readFileSync('extension/safe-browsing-block.html', 'utf8'), /exact address once, in this tab/);

  /* Phishing kits point at discord.com/login?redirect_to=, so providers list that address and the real
     login page inherits the verdict. On a host we already refuse to block from a feed, a hit that names
     no threat type is somebody else's listing, not a verdict on the site. Named threats still stand. */
  {
    const DISCORD = 'https://discord.com/login?redirect_to=%2Fquest-home';
    const named = world();
    await named.navigate(31, DISCORD);
    assert.equal(named.updates.length, 1, 'a named threat on a never-block host still blocks');

    const typeless = world({}, { ok: true, hit: true, threats: [] });
    await typeless.navigate(32, DISCORD);
    assert.equal(typeless.updates.length, 0, 'a typeless reputation hit does not block the real Discord login');
    assert.equal(typeless.history.filter(e => /safe_browsing|reputation/.test(e.type)).length, 0,
      'and it raises no reputation warning');

    const warned = world({}, { ok: true, warning: true, hit: false, provider: 'AbuseIPDB', score: 90 });
    await warned.navigate(33, DISCORD);
    assert.equal(warned.history.filter(e => /reputation|abuseipdb/.test(e.type)).length, 0,
      'a score-only warning on a never-block host stays quiet too');

    const ordinary = world({}, { ok: true, hit: true, threats: [] });
    await ordinary.navigate(34, 'https://shared.example.com/tenant-b');
    assert.equal(ordinary.updates.length, 1, 'the same typeless hit still blocks an ordinary host');
  }
  console.log('[ok] reputation grants: exact URL, one use, original tab, expiry, replay/race/storage failures, worker restart and navigation checks');
}
run().catch(e => { console.error(e.stack || e); process.exitCode = 1; });

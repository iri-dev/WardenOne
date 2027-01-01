/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne */
/*
 * Private-window persistence regression tests.
 * Run: node tools/test-incognito-isolation.js
 */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const DOWNLOADS = fs.readFileSync(layoutPath(ROOT, 'background-downloads.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(layoutPath(ROOT, 'manifest.json'), 'utf8'));

function grabFn(source, name) {
  const marker = 'function ' + name;
  const found = source.indexOf(marker);
  const at = source.slice(Math.max(0, found - 6), found) === 'async ' ? found - 6 : found;
  assert(at >= 0, name + ' is missing');
  let depth = 0;
  let opened = false;
  for (let i = at; i < source.length; i++) {
    if (source[i] === '{') { depth++; opened = true; }
    if (source[i] === '}') {
      depth--;
      if (opened && depth === 0) return source.slice(at, i + 1);
    }
  }
  throw new Error(name + ' is unterminated');
}

function payloadApi(incognito) {
  const start = SOURCE.indexOf('const INCOGNITO_EPHEMERAL_LOCAL_KEYS');
  const end = SOURCE.indexOf('\nfunction localSet', start);
  assert(start >= 0 && end > start, 'incognito local-write policy markers moved');
  const sandbox = { Set, Object, String, INCOGNITO_CONTEXT: incognito };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE.slice(start, end) + '\nthis.filter=persistentLocalPayload;', sandbox);
  return sandbox.filter;
}

assert.strictEqual(MANIFEST.incognito, 'split', 'incognito does not get a separately identifiable worker');
assert(/chrome\.extension\s*&&\s*chrome\.extension\.inIncognitoContext/.test(SOURCE),
  'worker does not derive private context from Chrome');

const filter = payloadApi(true);
const filtered = filter({
  wardenone_history: [{ url: 'https://private.example/' }],
  wardenone_learned: { 'private.example': {} },
  wardenone_tracker_learner: { domains: { 'tracker.example': {} } },
  wardenone_domain_age_cache: { 'private.example': {} },
  wardenone_whoisxml_cache: { 'private.example': {} },
  wardenone_safe_browsing_cache: { 'private.example': {} },
  wardenone_phishtank_cache: { 'private.example': {} },
  wardenone_abuseipdb_cache: { 'private.example': {} },
  wardenone_urlhaus_cache: { 'private.example': {} },
  wardenone_whoisxml_reputation_cache: { 'private.example': {} },
  wardenone_whoisxml_threat_cache: { 'private.example': {} },
  wardenone_breach_cache: { 'private.example': {} },
  wardenone_script_drift_baselines: { 'private.example': {} },
  wardenone_hidden_elements: { 'private.example': ['#secret'] },
  wardenone_script_trusted_hosts: ['private.example'],
  wardenone_js_allowlist: ['private.example'],
  wardenone_pending_downloads: { 7: { url: 'https://private.example/file.exe' } },
  wardenone_download_handled: { 7: { decision: 'blocked' } },
  wardenone_download_trusted_sites: ['private.example'],
  wardenone_session_started_at: 123,
  wardenone_startup_report: { when: 1, tabs: [{ id: 3, host: 'private.example', why: 'on a known malware/scam blocklist' }] },
  wardenone_config: { enabled: true },
  wardenone_list_meta: { updatedAt: 1 },
  wardenone_blocked_domains: ['malware.example'],
});
assert.deepStrictEqual(Object.keys(filtered).sort(), [
  'wardenone_blocked_domains', 'wardenone_config', 'wardenone_list_meta',
]);
assert.deepStrictEqual(payloadApi(false)({ wardenone_history: [1], wardenone_config: { enabled: true } }),
  { wardenone_history: [1], wardenone_config: { enabled: true } });

async function checkPrivateSaveReplies() {
  let durableWrites = 0;
  const sandbox = {
    Promise, Object, Set, String, INCOGNITO_CONTEXT: true,
    chrome: { runtime: { lastError: null }, storage: { local: { set(_obj, cb) { durableWrites++; cb(); } } } },
    contentConfigInputKeys: () => [], invalidateContentConfigMemo() {},
    HIDDEN_STORE_KEY: 'wardenone_hidden_elements', HIDDEN_MAX_PER_HOST: 20, HIDDEN_MAX_HOSTS: 500,
    normalizeAllowlistHost: (host) => host, isSafeSelector: () => true,
    readHiddenElements: async () => ({}), refreshHiddenRulesForHost() {},
    SCRIPT_TRUSTED_KEY: 'wardenone_script_trusted_hosts',
    normalizeAllowlistHosts: (items) => items, getTrustedScriptHosts: async () => [],
    applyScriptShieldRules() { throw new Error('unsaved private script trust was applied'); },
  };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE.slice(SOURCE.indexOf('const INCOGNITO_EPHEMERAL_LOCAL_KEYS'), SOURCE.indexOf('\nfunction localSet'))
    + '\n' + grabFn(SOURCE, 'localSet')
    + '\n' + grabFn(SOURCE, 'addHiddenElement')
    + '\n' + grabFn(SOURCE, 'setTrustedScriptHosts')
    + '\n' + grabFn(SOURCE, 'addTrustedScriptHost')
    + '\nthis.api={localSet,addHiddenElement,addTrustedScriptHost};', sandbox);
  const rejected = await sandbox.api.localSet({ wardenone_hidden_elements: { 'private.example': ['#secret'] } });
  assert.strictEqual(rejected.persisted, false);
  assert.strictEqual(rejected.reason, 'incognito');
  const hidden = await sandbox.api.addHiddenElement('private.example', '#secret');
  assert.strictEqual(hidden.ok, true);
  assert.strictEqual(hidden.persisted, false);
  const trusted = await sandbox.api.addTrustedScriptHost('private.example');
  assert.strictEqual(trusted.ok, false);
  assert.strictEqual(trusted.persisted, false);
  assert.strictEqual(durableWrites, 0);
  assert(SOURCE.includes('persisted: write.persisted'), 'JavaScript allowlist does not return the write outcome');
  const PICKER = fs.readFileSync(layoutPath(ROOT, 'element-picker.js'), 'utf8');
  const POPUP = fs.readFileSync(layoutPath(ROOT, 'popup.js'), 'utf8');
  assert(/res\.persisted === false[\s\S]{0,160}only until this page reloads/.test(PICKER));
  assert(/if \(tab\.incognito\)[\s\S]{0,160}cannot be saved/.test(POPUP));
  assert(POPUP.includes('Private window JavaScript change lasts only for this session'));
}

assert(/function queueHistory\(entry\)\s*\{\s*if \(INCOGNITO_CONTEXT\) return;/.test(SOURCE),
  'private events still enter the history buffer');
assert(/function flushHistory\(\)\s*\{\s*__histTimer = null;\s*if \(INCOGNITO_CONTEXT\)/.test(SOURCE),
  'history has no second private-context barrier at the durable writer');
assert(/if \(INCOGNITO_CONTEXT\) \{\s*markHistRecoveryDone\(\);\s*\} else \{\s*try \{\s*chrome\.storage\.session\.get/.test(SOURCE),
  'private worker still recovers a previous history write-ahead buffer');

const queueSandbox = {
  INCOGNITO_CONTEXT: true,
  __histBuffer: [],
  safeUrlForLog() { throw new Error('private history was sanitized instead of refused'); },
};
vm.createContext(queueSandbox);
vm.runInContext(grabFn(SOURCE, 'queueHistory') + '\nqueueHistory({url:"https://private.example/"});', queueSandbox);
assert.deepStrictEqual(queueSandbox.__histBuffer, []);

assert(SOURCE.includes("const CONTENT_SETTING_SCOPE = INCOGNITO_CONTEXT ? 'incognito_session_only' : 'regular';"),
  'private site permissions are not session-scoped');
assert(!/\.set\(\{\s*primaryPattern,\s*setting/.test(SOURCE),
  'a content-setting write bypasses the context-aware scope helper');
assert(!/\.clear\(\{\s*scope:\s*'regular'/.test(SOURCE),
  'a content-setting clear still reaches the regular profile from a private worker');
assert(/async function publishRebindQuarantine\(\)\s*\{\s*try \{[\s\S]{0,260}if \(INCOGNITO_CONTEXT\) return;/.test(SOURCE),
  'private DNS-rebinding hostnames can still enter durable config');
assert(/async function pruneStorageIfNeeded\(reason\)\s*\{[\s\S]{0,240}if \(INCOGNITO_CONTEXT\) return/.test(SOURCE),
  'private activity can still prune or timestamp the regular storage profile');

const downloadPolicyStart = DOWNLOADS.indexOf('const DOWNLOAD_PENDING_KEY');
const downloadPolicyEnd = DOWNLOADS.indexOf('const DOWNLOAD_HASH_TIMEOUT_MS', downloadPolicyStart);
assert(downloadPolicyStart >= 0 && downloadPolicyEnd > downloadPolicyStart, 'download-state policy markers moved');
const downloadWrites = [];
const downloadSandbox = {
  Set, Object, Array, Promise,
  INCOGNITO_CONTEXT: true,
  localGet: async () => { throw new Error('private download state read durable storage'); },
  localSet: async () => { throw new Error('private download state wrote durable storage'); },
  chrome: {
    storage: {
      session: {
        get: async () => ({ wardenone_pending_downloads: { 7: { id: 7 } } }),
        set: async (obj) => { downloadWrites.push(obj); },
      },
    },
  },
};
vm.createContext(downloadSandbox);
vm.runInContext(DOWNLOADS.slice(downloadPolicyStart, downloadPolicyEnd)
  + '\nthis.api={downloadStateGet,downloadStateSet};', downloadSandbox);

async function snapshotLearned(incognito) {
  const start = SOURCE.indexOf('function contentConfigInputKeys() {');
  const end = SOURCE.indexOf('\nlet __contentConfigRefreshTimer', start);
  assert(start >= 0 && end > start, 'the content snapshot builder moved');
  const sandbox = {
    Promise, Object, Array, String, Set, Date, INCOGNITO_CONTEXT: incognito,
    localGet: async () => ({ wardenone_config: { enabled: true }, wardenone_learned: { 'sentinel-learned.example': { hits: 1 } } }),
    SUPPLEMENTAL_LIST_STORAGE_KEY: 'sup',
    sanitizeContentConfig: (c) => c, sanitizeSupplementalLists: () => ({}), sanitizeSearchJunkForContent: () => [],
    sanitizeLearnedForContent: (raw) => Object.fromEntries(Object.keys(raw || {}).map((host) => [host, true])),
    searchJunkSeed: async () => ({ hosts: [], ok: true, error: '' }), searchJunkStoredHosts: () => [],
  };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE.slice(start, end) + '\nthis.api={sharedContentConfigSnapshot};', sandbox);
  return JSON.parse(JSON.stringify((await sandbox.api.sharedContentConfigSnapshot()).learned));
}

async function checkPrivateSnapshot() {
  assert.deepStrictEqual(await snapshotLearned(true), {},
    'a private window snapshot read the regular profile learned sites');
  assert.deepStrictEqual(await snapshotLearned(false), { 'sentinel-learned.example': true },
    'the regular profile lost its learned sites');
}

Promise.all([
  checkPrivateSaveReplies(),
  checkPrivateSnapshot(),
  downloadSandbox.api.downloadStateGet('wardenone_pending_downloads').then((value) => {
    assert(value.wardenone_pending_downloads[7], 'private pending review was not recovered from session storage');
  }),
  downloadSandbox.api.downloadStateSet({ wardenone_pending_downloads: { 8: { id: 8 } } }),
]).then(() => {
  assert.strictEqual(downloadWrites.length, 1, 'private pending review did not use session storage');
  console.log('incognito isolation tests passed');
}).catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});

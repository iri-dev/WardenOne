/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const dynamicRuleIo = require('./lib/dynamic-rule-io.js');

const ROOT = path.resolve(__dirname, '..');
const BACKGROUND = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const BRIDGE = fs.readFileSync(layoutPath(ROOT, 'bridge.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(layoutPath(ROOT, 'manifest.json'), 'utf8'));

// Track the shipped cap instead of restating it, so raising the production bound
// re-exercises these tests at the new value rather than silently disagreeing.
const RECOVERY_MAX_HOSTS_PER_TAB = Number(
  (BACKGROUND.match(/SMART_SCRIPT_RECOVERY_MAX_HOSTS_PER_TAB = (\d+)/) || [])[1],
);
const RECOVERY_MAX_TABS = Number((BACKGROUND.match(/SMART_SCRIPT_RECOVERY_MAX_TABS = (\d+)/) || [])[1]);
assert(Number.isInteger(RECOVERY_MAX_HOSTS_PER_TAB) && RECOVERY_MAX_HOSTS_PER_TAB > 0,
  'could not read SMART_SCRIPT_RECOVERY_MAX_HOSTS_PER_TAB from background.js');

function sourceBetween(start, end) {
  const from = BACKGROUND.indexOf(start);
  const to = BACKGROUND.indexOf(end, from + start.length);
  assert(from >= 0, 'missing source marker: ' + start);
  assert(to > from, 'missing end marker: ' + end);
  return BACKGROUND.slice(from, to);
}

function bridgeFunction(name) {
  const marker = 'function ' + name + '(';
  const start = BRIDGE.indexOf(marker);
  assert(start >= 0, 'missing bridge function: ' + name);
  let depth = 0;
  let opened = false;
  for (let i = start; i < BRIDGE.length; i++) {
    if (BRIDGE[i] === '{') { depth++; opened = true; }
    if (BRIDGE[i] === '}' && opened && --depth === 0) return BRIDGE.slice(start, i + 1);
  }
  assert.fail('unterminated bridge function: ' + name);
}

function simpleHost(raw) {
  try {
    const value = String(raw || '').includes('://') ? new URL(String(raw)).hostname : String(raw || '');
    const host = value.replace(/^www\./, '').replace(/^\.+|\.+$/g, '').toLowerCase();
    return /^[a-z0-9.-]+$/.test(host) && host.includes('.') ? host : '';
  } catch (_) {
    return '';
  }
}

function createHarness(options = {}) {
  const state = {
    mode: options.mode || 'smart',
    enabled: options.enabled !== false,
    trusted: Array.from(options.trusted || []),
    dynamicRules: Array.from(options.dynamicRules || [
      { id: 930000, priority: 1000, action: { type: 'block' }, condition: { domainType: 'thirdParty', resourceTypes: ['script'] } },
      { id: 930001, priority: 1002, action: { type: 'allow' }, condition: { requestDomains: ['old-trusted.example'], resourceTypes: ['script'] } },
      { id: 41000, priority: 1100, action: { type: 'block' }, condition: { requestDomains: ['tracker.example'] } },
      { id: 42000, priority: 3000, action: { type: 'block' }, condition: { requestDomains: ['security.example'] } },
    ]),
    sessionRules: Array.from(options.sessionRules || []),
    dynamicUpdates: [],
    sessionUpdates: [],
    dynamicReads: [],
    sessionReads: [],
    reloadCalls: [],
    reloadResponse: options.reloadResponse || { ok: true },
    errorObserver: null,
    modeReadGate: null,
  };
  state.holdNextModeRead = () => {
    let release;
    let entered;
    const wait = new Promise((resolve) => { release = resolve; });
    const enteredPromise = new Promise((resolve) => { entered = resolve; });
    state.modeReadGate = { wait, release, entered };
    return { entered: enteredPromise, release };
  };
  const replaceRules = (rules, update) => {
    const removed = new Set(Array.from(update.removeRuleIds || []));
    return rules.filter((rule) => !removed.has(rule.id)).concat(Array.from(update.addRules || []));
  };
  const readRules = (rules, filter) => {
    const ids = filter && filter.ruleIds;
    return Array.isArray(ids) ? rules.filter((rule) => ids.includes(rule.id)) : rules.slice();
  };
  const chrome = {
    declarativeNetRequest: {
      async getDynamicRules(filter) {
        state.dynamicReads.push(filter);
        return readRules(state.dynamicRules, filter);
      },
      async getSessionRules(filter) {
        state.sessionReads.push(filter);
        return readRules(state.sessionRules, filter);
      },
      async updateDynamicRules(update) {
        state.dynamicUpdates.push(update);
        state.dynamicRules = replaceRules(state.dynamicRules, update);
      },
      async updateSessionRules(update) {
        state.sessionUpdates.push(update);
        state.sessionRules = replaceRules(state.sessionRules, update);
      },
    },
    webRequest: {
      onErrorOccurred: {
        addListener(listener, filter) {
          state.errorObserver = { listener, filter };
        },
      },
    },
    tabs: {
      sendMessage(tabId, message, optionsArg, callback) {
        state.reloadCalls.push({ tabId, message, options: optionsArg });
        callback(state.reloadResponse);
      },
    },
    runtime: { lastError: null },
  };
  const sandbox = {
    URL,
    Map,
    Set,
    Promise,
    Date,
    console,
    chrome,
    DEFAULT_CONFIG: { enabled: true },
    SCRIPT_SHIELD_RULE_BASE: 930000,
    SCRIPT_SHIELD_RULE_MAX: 1000,
    SMART_SCRIPT_REPLACEMENT_RULE_OFFSET: 1,
    SMART_SCRIPT_STAGE_TWO_RULE_OFFSET: 100,
    SMART_SCRIPT_STAGE_TWO_RULE_PRIORITY: 1900,
    SCRIPT_SHIELD_MODE_KEY: 'wardenone_script_shield_mode',
    SCRIPT_TRUSTED_KEY: 'wardenone_script_trusted_hosts',
    SMART_SCRIPT_RECOVERY_MAX_TABS: RECOVERY_MAX_TABS,
    SMART_SCRIPT_RECOVERY_MAX_HOSTS_PER_TAB: RECOVERY_MAX_HOSTS_PER_TAB,
    SMART_SCRIPT_PLAYER_CONTEXT_MAX: 256,
    SMART_SCRIPT_PLAYER_INTENT_MAX: 256,
    SMART_SCRIPT_PENDING_MAX: 128,
    SMART_SCRIPT_RETRY_MAX: 128,
    SMART_SCRIPT_PLAYER_CONTEXT_TTL_MS: 90000,
    SMART_SCRIPT_PLAYER_INTENT_TTL_MS: 15000,
    SMART_SCRIPT_PENDING_TTL_MS: 45000,
    SMART_SCRIPT_RETRY_TTL_MS: 600000,
    SMART_SCRIPT_TOP_RELOAD_TTL_MS: 8000,
    BLOCKED_DOMAINS: new Set(options.blocked || ['security.example']),
    GRABBER_FEED_DOMAINS: new Set(options.grabbers || ['grabber.example']),
    FINGERPRINT_SCRIPT_DOMAIN_FILTERS: Array.from(options.fingerprintDomains || ['fingerprint.example']),
    FINGERPRINT_SCRIPT_URL_FILTERS: Array.from(options.fingerprintPaths || ['fingerprintjs']),
    normalizeAllowlistHost: simpleHost,
    normalizeAllowlistHosts(list, limit) {
      return Array.from(new Set(Array.from(list || []).map(simpleHost).filter(Boolean))).slice(0, limit || 500);
    },
    registrableDomainBg(host) {
      const parts = simpleHost(host).split('.');
      return parts.length >= 2 ? parts.slice(-2).join('.') : '';
    },
    siteIdentityBg(host) {
      const parts = simpleHost(host).split('.');
      return parts.length >= 2 ? parts.slice(-2).join('.') : '';
    },
    async localGet(key) {
      if (key === 'wardenone_script_shield_mode') {
        const gate = state.modeReadGate;
        if (gate) {
          state.modeReadGate = null;
          gate.entered();
          await gate.wait;
        }
        return { wardenone_script_shield_mode: state.mode };
      }
      if (key === 'wardenone_script_trusted_hosts') return { wardenone_script_trusted_hosts: state.trusted.slice() };
      if (key === 'wardenone_config') return { wardenone_config: { enabled: state.enabled } };
      return {};
    },
    async localSet(value) {
      if (value.wardenone_script_trusted_hosts) state.trusted = value.wardenone_script_trusted_hosts.slice();
      return { persisted: true, keys: Object.keys(value) };
    },
    // Unreadable unless a test supplies matches, the case where the notice judges without feedback.
    async readMatchedRuleEvidence(filter, purpose) {
      state.feedbackReads.push({ filter, purpose });
      if (!options.matchedRules) return { ok: false, reason: 'unsupported' };
      return { ok: true, matches: options.matchedRules.filter((info) => info.tabId === filter.tabId
        && Number(info.timeStamp) >= Number(filter.minTimeStamp || 0)) };
    },
  };
  if (options.trackerHosts) sandbox.WO_TRACKER_NETWORK_DATA = { trackerHosts: Array.from(options.trackerHosts) };
  state.feedbackReads = [];
  vm.createContext(sandbox);
  vm.runInContext(
    /* Script Shield reads its dynamic band through the worker's shared read, and compares
       before it writes. */
    sourceBetween('function dnrValueMatches(', 'function ownDynamicRuleBands(')
      + dynamicRuleIo.prelude(BACKGROUND, [[930000, 1000]])
      + sourceBetween('function normalizeScriptShieldMode', '\nconst FINGERPRINT_SCRIPT_RESOURCE_TYPES')
      + '\nthis.__api = {'
      + 'applyScriptShieldRules, buildScriptShieldRulePlan, handleSmartScriptFailure, '
      + 'handleSmartScriptPlayerContext, handleSmartScriptPlayerIntent, clearSmartScriptRecoveryForTab, handleSmartScriptTopNavigation, '
      + 'handleSmartScriptPageStatus, handleSmartScriptTrustSite, smartScriptRefusedHostsForTab, '
      + 'SMART_SCRIPT_FRAME_HOSTS, '
      + 'normalizeSmartScriptFailure, SMART_SCRIPT_PLAYER_CONTEXTS, SMART_SCRIPT_PENDING_ERRORS, '
      + 'SMART_SCRIPT_PLAYER_INTENTS, SMART_SCRIPT_RECOVERED_TABS, SMART_SCRIPT_RETRY_KEYS, SMART_SCRIPT_NAVIGATION_EPOCHS, '
      + 'SCRIPT_SHIELD_PLAYER_INFRA_HOSTS, SCRIPT_SHIELD_FIRST_PARTY_APP_HOSTS};',
    sandbox,
  );
  return { api: sandbox.__api, state };
}

// Hosts Smart mode never blanket-blocks: player/CDN infrastructure plus the asset
// domains sites use to serve their own app code. Both are exempt by construction,
// so recovery assertions care only about what is exempted BEYOND them.
function alwaysExempt(api) {
  return api.SCRIPT_SHIELD_PLAYER_INFRA_HOSTS.concat(api.SCRIPT_SHIELD_FIRST_PARTY_APP_HOSTS);
}

function smartRule(state) {
  return state.sessionRules.find((rule) => rule.id === 930000);
}

async function testModesAndTrustScope() {
  const { api, state } = createHarness({ trusted: ['trusted.example'] });
  assert.strictEqual(await api.applyScriptShieldRules('smart'), true);
  const dynamicFilter = state.dynamicReads[0];
  const sessionFilter = state.sessionReads[state.sessionReads.length - 1];
  for (const filter of [dynamicFilter, sessionFilter]) {
    assert(filter && Array.isArray(filter.ruleIds), 'Script Shield read all DNR bands');
    assert.strictEqual(filter.ruleIds.length, 1000, 'Script Shield read outside its rule band');
    assert.strictEqual(filter.ruleIds[0], 930000);
    assert.strictEqual(filter.ruleIds[999], 930999);
  }
  assert(!state.dynamicRules.some((rule) => rule.id >= 930000 && rule.id < 931000),
    'stale dynamic Smart block/allow rules survived migration');
  const rule = smartRule(state);
  assert(rule && rule.action.type === 'block', 'Smart session block was not installed');
  assert.strictEqual(rule.condition.domainType, 'thirdParty');
  assert.deepStrictEqual(Array.from(rule.condition.resourceTypes || []), ['script']);
  assert.deepStrictEqual(Array.from(rule.condition.excludedInitiatorDomains || []), ['trusted.example']);
  assert(!Object.prototype.hasOwnProperty.call(rule.condition, 'requestDomains'),
    'trusting a site globally allowed that request host');
  assert(state.dynamicRules.some((candidate) => candidate.id === 41000 && candidate.action.type === 'block'),
    'ordinary tracker block disappeared for a trusted site');
  assert(state.dynamicRules.some((candidate) => candidate.id === 42000 && candidate.priority === 3000),
    'security block disappeared for a trusted site');

  api.SMART_SCRIPT_RECOVERED_TABS.set(55, { at: Date.now(), failedHosts: ['cdn.player.example'] });
  await api.applyScriptShieldRules('smart');
  assert(Array.from((smartRule(state).condition.excludedTabIds || [])).includes(55));
  await api.applyScriptShieldRules('normal');
  assert(!smartRule(state), 'normal mode retained the Smart blanket block');
  await api.applyScriptShieldRules('smart');
  assert(!Array.from((smartRule(state).condition.excludedTabIds || [])).length,
    'Smart -> normal -> Smart resurrected a stale recovered-tab exclusion');
  await api.applyScriptShieldRules('lockdown');
  assert(!smartRule(state), 'lockdown mode retained a separate Smart DNR block');

  const disabled = createHarness({ enabled: false, trusted: ['trusted.example'] });
  await disabled.api.applyScriptShieldRules('smart');
  assert(!smartRule(disabled.state), 'master-off state installed Smart DNR');
}

async function testRecoveryAndRetryBound() {
  const { api, state } = createHarness();
  await api.applyScriptShieldRules('smart');
  const sender = {
    tab: { id: 4, url: 'https://stream.example/watch/show/1' },
    frameId: 0,
    url: 'https://stream.example/watch/show/1',
  };
  await api.handleSmartScriptPlayerContext(sender, { evidence: 'media-embed' });
  await api.handleSmartScriptPlayerIntent(sender);
  const failure = {
    type: 'script',
    error: 'net::ERR_BLOCKED_BY_CLIENT',
    tabId: 4,
    frameId: 3,
    parentFrameId: 0,
    url: 'https://cdn.media.example/player-module.js?build=1',
    documentUrl: 'https://embed.player.test/e/1',
    initiator: 'https://embed.player.test',
  };
  assert.strictEqual(await api.handleSmartScriptFailure(failure), true);
  assert.deepStrictEqual(Array.from(smartRule(state).condition.excludedTabIds || []), [4],
    'confirmed player tab was not removed from the blanket rule');
  const tabRule = state.sessionRules.find((rule) =>
    rule.condition && Array.from(rule.condition.tabIds || []).includes(4));
  assert(tabRule && tabRule.action.type === 'block', 'recovered tab has no replacement Smart block');
  assert.strictEqual(tabRule.condition.domainType, 'thirdParty');
  assert.deepStrictEqual(
    Array.from(tabRule.condition.excludedRequestDomains || [])
      .filter((host) => !alwaysExempt(api).includes(host)),
    ['cdn.media.example'],
    'replacement rule did not exempt only the failed request-domain family');
  alwaysExempt(api).forEach((host) => {
    assert(Array.from(tabRule.condition.excludedRequestDomains || []).includes(host),
      'replacement rule dropped the always-allowed host ' + host);
  });
  assert(!state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
    'recovery installed an allow action');
  assert.strictEqual(state.reloadCalls.length, 1, 'failing frame was not reloaded exactly once');
  assert.strictEqual(state.reloadCalls[0].tabId, 4);
  assert.strictEqual(state.reloadCalls[0].options.frameId, 3);
  assert.strictEqual(state.reloadCalls[0].message.expectedUrl, failure.documentUrl);
  assert.strictEqual(state.reloadCalls[0].message.failedHost, 'cdn.media.example');
  assert.strictEqual(state.reloadCalls[0].message.recoveryStage, 1);
  assert(!state.dynamicRules.some((rule) => rule.id >= 930000 && rule.id < 931000),
    'recovery installed a broad dynamic allow rule');
  assert(state.dynamicRules.some((rule) => rule.id === 41000), 'recovery removed the tracker fixture');
  assert(state.dynamicRules.some((rule) => rule.id === 42000), 'recovery removed the security fixture');

  assert.strictEqual(await api.handleSmartScriptFailure(failure), false,
    'stage two reused the player gesture consumed by stage one');
  await api.handleSmartScriptPlayerContext(sender, { evidence: 'media-embed' });
  assert.strictEqual(state.reloadCalls.length, 1, 'second-stage retry ran without a new player interaction');
  assert(!state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
    'stage two installed an allow before a fresh interaction');

  const secondIntent = await api.handleSmartScriptPlayerIntent(sender);
  assert.strictEqual(secondIntent.recovered, true, 'fresh player intent did not activate the bounded second stage');
  assert.strictEqual(state.reloadCalls.length, 2, 'second-stage exact script retry did not run once');
  assert.strictEqual(state.reloadCalls[1].message.recoveryStage, 2);
  const allowRule = state.sessionRules.find((rule) => rule.action && rule.action.type === 'allow');
  assert(allowRule, 'second correlated failure did not emit a session allow rule');
  assert.strictEqual(allowRule.priority, 1900);
  assert.deepStrictEqual(Array.from(allowRule.condition.tabIds || []), [4]);
  assert.deepStrictEqual(Array.from(allowRule.condition.requestDomains || []), ['cdn.media.example']);
  assert.deepStrictEqual(Array.from(allowRule.condition.initiatorDomains || []), ['embed.player.test']);
  assert.deepStrictEqual(Array.from(allowRule.condition.resourceTypes || []), ['script']);
  assert.strictEqual(allowRule.condition.isUrlFilterCaseSensitive, true);
  const exactPath = new RegExp(allowRule.condition.regexFilter);
  assert(exactPath.test('https://cdn.media.example/player-module.js?build=2'),
    'stage-two rule did not tolerate a cache-busting query on the exact path');
  assert(!exactPath.test('https://cdn.media.example/other-module.js?build=2'),
    'stage-two rule escaped to another script path on the same host');
  assert(!exactPath.test('https://sub.cdn.media.example/player-module.js'),
    'stage-two request-domain family was not narrowed back to the exact request host');

  const sameHostSecondPath = Object.assign({}, failure, {
    url: 'https://cdn.media.example/other-module.js',
  });
  await api.handleSmartScriptPlayerIntent(sender);
  assert.strictEqual(await api.handleSmartScriptFailure(sameHostSecondPath), true,
    'a distinct bootstrap path on the recovered host did not receive its own stage-one observation');
  assert.strictEqual(state.reloadCalls.length, 3, 'distinct same-host path did not receive one stage-one reload');
  assert.strictEqual(state.reloadCalls[2].message.recoveryStage, 1);
  assert.strictEqual(state.sessionRules.filter((rule) => rule.action && rule.action.type === 'allow').length, 1,
    'new same-host path skipped directly to stage two');
  assert.deepStrictEqual(
    Array.from(api.SMART_SCRIPT_RECOVERED_TABS.get(4).failedHosts || []),
    ['cdn.media.example'],
    'same-host path created a duplicate request-domain family exclusion',
  );
  assert.strictEqual(Array.from(api.SMART_SCRIPT_RECOVERED_TABS.get(4).stageOne || []).length, 2,
    'same-host bootstrap paths were not tracked as separate bounded stage-one entries');

  assert.strictEqual(await api.handleSmartScriptFailure(sameHostSecondPath), false,
    'second path reused the gesture consumed by its stage-one retry');
  const secondPathIntent = await api.handleSmartScriptPlayerIntent(sender);
  assert.strictEqual(secondPathIntent.recovered, true,
    'fresh intent did not escalate the independently observed second path');
  assert.strictEqual(state.reloadCalls.length, 4, 'second path did not receive one bounded stage-two reload');
  const sameHostAllows = state.sessionRules.filter((rule) => rule.action && rule.action.type === 'allow');
  assert.strictEqual(sameHostAllows.length, 2, 'same host did not retain separate exact-path allow rules');
  const secondPathAllow = sameHostAllows.find((rule) => new RegExp(rule.condition.regexFilter)
    .test('https://cdn.media.example/other-module.js'));
  assert(secondPathAllow, 'second same-host path did not emit its own exact-path rule');
  assert(!new RegExp(secondPathAllow.condition.regexFilter).test('https://cdn.media.example/third-module.js'),
    'second same-host path rule broadened to another path');

  const secondHost = Object.assign({}, failure, {
    url: 'https://modules.media.example/player-addon.js',
  });
  await api.handleSmartScriptPlayerIntent(sender);
  assert.strictEqual(await api.handleSmartScriptFailure(secondHost), true,
    'second required host in the same frame/document was rejected as a duplicate');
  const updatedTabRule = state.sessionRules.find((rule) =>
    rule.condition && Array.from(rule.condition.tabIds || []).includes(4));
  assert.deepStrictEqual(
    Array.from(updatedTabRule.condition.excludedRequestDomains || [])
      .filter((host) => !alwaysExempt(api).includes(host)),
    ['cdn.media.example', 'modules.media.example'],
    'bounded per-tab rule did not retain both failed request-domain families',
  );
  assert.strictEqual(state.reloadCalls.length, 5, 'second request-domain family did not receive its one bounded retry');
  await api.handleSmartScriptFailure(secondHost);
  assert.strictEqual(state.reloadCalls.length, 5, 'same host/route retried without a new player interaction');

  const cleanup = api.clearSmartScriptRecoveryForTab(4);
  assert(!api.SMART_SCRIPT_RECOVERED_TABS.has(4),
    'navigation cleanup left the tab recovered until an asynchronous DNR read completed');
  await cleanup;
  assert(!Array.from((smartRule(state).condition.excludedTabIds || [])).includes(4),
    'tab lifecycle cleanup left a Smart exclusion behind');
  assert(!state.sessionRules.some((rule) => rule.condition && Array.from(rule.condition.tabIds || []).includes(4)),
    'tab lifecycle cleanup left its replacement block behind');
}

async function testSyntheticAndNonPlayerRejection() {
  const { api, state } = createHarness();
  await api.applyScriptShieldRules('smart');
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(await api.handleSmartScriptPlayerContext(
      { tab: { id: 8, url: 'https://plain.example/' }, frameId: 0, url: 'https://plain.example/' },
      { evidence: 'page-says-player' },
    ))),
    { ok: false },
  );
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(await api.handleSmartScriptPlayerContext(
      { tab: { id: 8, url: 'https://plain.example/' }, frameId: 0, url: 'https://plain.example/' },
      { evidence: 'video-element' },
    ))),
    { ok: false },
    'an uncorroborated raw video was accepted as strong player evidence',
  );
  const unrelated = {
    type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 8, frameId: 0, parentFrameId: -1,
    url: 'https://cdn.media.example/app.js', documentUrl: 'https://plain.example/', initiator: 'https://plain.example',
  };
  assert.strictEqual(await api.handleSmartScriptFailure(unrelated), false);
  assert.strictEqual(state.reloadCalls.length, 0, 'non-player error triggered recovery');
  assert(!Array.from((smartRule(state).condition.excludedTabIds || [])).includes(8));

  await api.handleSmartScriptPlayerContext(
    { tab: { id: 9, url: 'https://video.example/watch/1' }, frameId: 0, url: 'https://video.example/watch/1' },
    { evidence: 'video-element' },
  );
  const sameParty = Object.assign({}, unrelated, {
    tabId: 9,
    url: 'https://cdn.video.example/app.js',
    documentUrl: 'https://video.example/watch/1',
    initiator: 'https://video.example',
  });
  assert.strictEqual(api.normalizeSmartScriptFailure(sameParty), null,
    'same-party block was misattributed to Smart third-party blocking');
  assert.strictEqual(await api.handleSmartScriptFailure(sameParty), false);
  assert.strictEqual(state.reloadCalls.length, 0);

  const wrongParent = createHarness();
  await wrongParent.api.applyScriptShieldRules('smart');
  await wrongParent.api.handleSmartScriptPlayerContext(
    { tab: { id: 10, url: 'https://stream.example/watch/3' }, frameId: 0, url: 'https://stream.example/watch/3' },
    { evidence: 'media-embed' },
  );
  assert.strictEqual(await wrongParent.api.handleSmartScriptFailure({
    type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 10, frameId: 4, parentFrameId: 2,
    url: 'https://cdn.media.example/player.js', documentUrl: 'https://embed.player.test/e/3', initiator: 'https://embed.player.test',
  }), false, 'a top-frame signal recovered a child whose exact parent was different');
  assert.strictEqual(wrongParent.state.reloadCalls.length, 0);

  for (const type of ['main_frame', 'image', 'ping']) {
    assert.strictEqual(api.normalizeSmartScriptFailure(Object.assign({}, unrelated, { type })), null,
      type + ' was accepted by the script-only recovery observer');
  }
  const longPath = 'x'.repeat(950) + '.js';
  assert.strictEqual(api.normalizeSmartScriptFailure(Object.assign({}, unrelated, {
    url: 'https://cdn.media.example/' + longPath,
  })), null, 'an overlong exact-path rule candidate was accepted');
}

async function testSecurityAndFingerprintTargetsNeverEscalate() {
  const cases = [
    { url: 'https://security.example/player.js', label: 'security domain' },
    { url: 'https://grabber.example/player.js', label: 'grabber domain' },
    { url: 'https://fingerprint.example/player.js', label: 'fingerprint domain' },
    { url: 'https://cdn.media.example/fingerprintjs-loader.js', label: 'fingerprint path' },
  ];
  for (let index = 0; index < cases.length; index++) {
    const item = cases[index];
    const { api, state } = createHarness();
    await api.applyScriptShieldRules('smart');
    const sender = {
      tab: { id: 100 + index, url: 'https://watch.example/watch/security-boundary' },
      frameId: 0,
      url: 'https://watch.example/watch/security-boundary',
    };
    const failure = {
      type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 100 + index,
      frameId: 0, parentFrameId: -1, url: item.url,
      documentUrl: sender.url, initiator: 'https://watch.example',
    };
    await api.handleSmartScriptPlayerContext(sender, { evidence: 'known-player-root' });
    await api.handleSmartScriptPlayerIntent(sender);
    assert.strictEqual(await api.handleSmartScriptFailure(failure), true,
      item.label + ' did not receive the harmless stage-one Smart-only retry');
    await api.handleSmartScriptPlayerIntent(sender);
    assert.strictEqual(await api.handleSmartScriptFailure(failure), false,
      item.label + ' escaped into the stronger second stage');
    assert(!state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
      item.label + ' produced a compatibility allow rule');
    assert.strictEqual(state.reloadCalls.length, 1, item.label + ' received a second reload');
  }
}

async function testRejectedReloadRollsBackExclusion() {
  const { api, state } = createHarness({ reloadResponse: { ok: false } });
  await api.applyScriptShieldRules('smart');
  await api.handleSmartScriptPlayerContext(
    { tab: { id: 14, url: 'https://stream.example/watch/2' }, frameId: 0, url: 'https://stream.example/watch/2' },
    { evidence: 'media-embed' },
  );
  await api.handleSmartScriptPlayerIntent(
    { tab: { id: 14, url: 'https://stream.example/watch/2' }, frameId: 0, url: 'https://stream.example/watch/2' },
  );
  const failure = {
    type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 14, frameId: 2, parentFrameId: 0,
    url: 'https://cdn.media.example/player.js', documentUrl: 'https://embed.player.test/e/2', initiator: 'https://embed.player.test',
  };
  assert.strictEqual(await api.handleSmartScriptFailure(failure), false,
    'bridge rejection was treated as a successful reload');
  assert(!Array.from((smartRule(state).condition.excludedTabIds || [])).includes(14),
    'failed frame delivery stranded a tab exclusion');
  assert(!api.SMART_SCRIPT_RECOVERED_TABS.has(14), 'failed frame delivery stranded in-memory recovery state');
  state.reloadResponse = { ok: true };
  assert.strictEqual(await api.handleSmartScriptFailure(failure), true,
    'rolled-back retry could not recover after bridge delivery resumed');
  assert.strictEqual(state.reloadCalls.length, 2);
}

async function testTrustedIntentGateAndStaleness() {
  const { api, state } = createHarness();
  await api.applyScriptShieldRules('smart');
  const sender = {
    tab: { id: 21, url: 'https://stream.example/watch/intent' },
    frameId: 0,
    url: 'https://stream.example/watch/intent',
  };
  const failure = {
    type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 21, frameId: 0, parentFrameId: -1,
    url: 'https://exact.cdn.example/player.js',
    documentUrl: sender.url,
    initiator: 'https://stream.example',
  };
  // A blocked script with no player context at all must never recover: evidence is
  // what scopes this to real players, and without it there is nothing to act on.
  assert.strictEqual(await api.handleSmartScriptFailure(failure), false,
    'a blocked script recovered with no player evidence for the frame');
  assert.strictEqual(state.reloadCalls.length, 0);

  // Verified player evidence alone drives stage one. This is deliberate: when the
  // player UI is built by the blocked script, no clickable player element ever
  // exists, so a gesture requirement here can never be satisfied. Stage one only
  // drops Smart's heuristic for this host in this tab and emits no allow rule.
  await api.handleSmartScriptPlayerContext(sender, { evidence: 'known-player-root' });
  assert.strictEqual(state.reloadCalls.length, 1,
    'verified player evidence did not release the pending failed script');
  assert.strictEqual(state.reloadCalls[0].message.recoveryStage, 1);
  assert(!state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
    'evidence-only stage one installed an allow rule');

  // Stage two emits a real allow rule, so it still requires a fresh trusted gesture
  // and evidence alone must never reach it.
  assert.strictEqual(await api.handleSmartScriptFailure(failure), false,
    'evidence alone escaped into the stronger second stage');
  assert.strictEqual(state.reloadCalls.length, 1, 'stage two ran without a player interaction');
  assert(!state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
    'stage two installed an allow before a trusted interaction');
  const intentResult = await api.handleSmartScriptPlayerIntent(sender);
  assert.strictEqual(intentResult.recovered, true, 'trusted player intent did not activate the second stage');
  assert.strictEqual(state.reloadCalls.length, 2);
  assert.strictEqual(state.reloadCalls[1].message.recoveryStage, 2);

  // A stale gesture must not authorize stage two either.
  const stale = createHarness();
  await stale.api.applyScriptShieldRules('smart');
  const staleSender = {
    tab: { id: 22, url: 'https://stream.example/watch/stale' }, frameId: 0,
    url: 'https://stream.example/watch/stale',
  };
  const staleFailure = Object.assign({}, failure, {
    tabId: 22,
    documentUrl: staleSender.url,
    initiator: 'https://stream.example',
  });
  await stale.api.handleSmartScriptPlayerContext(staleSender, { evidence: 'route-video' });
  await stale.api.handleSmartScriptPlayerIntent(staleSender);
  assert.strictEqual(await stale.api.handleSmartScriptFailure(staleFailure), true);
  assert.strictEqual(stale.state.reloadCalls.length, 1);
  // Stage one consumed that gesture. Register another, then age it past its TTL.
  await stale.api.handleSmartScriptPlayerIntent(staleSender);
  stale.api.SMART_SCRIPT_PLAYER_INTENTS.get('22:0').at = Date.now() - 15001;
  assert.strictEqual(await stale.api.handleSmartScriptFailure(staleFailure), false,
    'stale player intent authorized the stronger second stage');
  assert.strictEqual(stale.state.reloadCalls.length, 1);
  assert(!stale.state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
    'stale player intent produced a compatibility allow rule');
}

async function testNavigationEpochCancelsInFlightRecovery() {
  const { api, state } = createHarness();
  await api.applyScriptShieldRules('smart');
  const sender = {
    tab: { id: 31, url: 'https://stream.example/watch/race' }, frameId: 0,
    url: 'https://stream.example/watch/race',
  };
  const failure = {
    type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 31, frameId: 0, parentFrameId: -1,
    url: 'https://race.cdn.example/player.js', documentUrl: sender.url, initiator: 'https://stream.example',
  };
  await api.handleSmartScriptPlayerContext(sender, { evidence: 'route-video' });
  await api.handleSmartScriptPlayerIntent(sender);
  const gate = state.holdNextModeRead();
  const recovery = api.handleSmartScriptFailure(failure);
  await gate.entered;
  const cleanup = api.clearSmartScriptRecoveryForTab(31);
  assert.strictEqual(api.SMART_SCRIPT_NAVIGATION_EPOCHS.get(31).epoch, 1,
    'navigation did not synchronously invalidate the recovery epoch');
  assert(!api.SMART_SCRIPT_RECOVERED_TABS.has(31));
  const newSender = {
    tab: { id: 31, url: 'https://stream.example/watch/race-new' }, frameId: 0,
    url: 'https://stream.example/watch/race-new',
  };
  const newFailure = Object.assign({}, failure, {
    url: 'https://new-route.cdn.example/player.js',
    documentUrl: newSender.url,
  });
  await api.handleSmartScriptPlayerContext(newSender, { evidence: 'route-video' });
  await api.handleSmartScriptPlayerIntent(newSender);
  assert.strictEqual(await api.handleSmartScriptFailure(newFailure), true,
    'new navigation epoch was rejected by the canceled old in-flight recovery');
  gate.release();
  assert.strictEqual(await recovery, false, 'pre-navigation recovery survived the epoch change');
  await cleanup;
  assert.strictEqual(state.reloadCalls.length, 1, 'old frame was reloaded in addition to the new route');
  assert.strictEqual(state.reloadCalls[0].message.failedHost, 'new-route.cdn.example');
  const tabRule = state.sessionRules.find((rule) =>
    rule.condition && Array.from(rule.condition.tabIds || []).includes(31));
  assert(tabRule, 'new epoch replacement rule was lost when the old recovery finished');
  assert.deepStrictEqual(
    Array.from(tabRule.condition.excludedRequestDomains || [])
      .filter((host) => !alwaysExempt(api).includes(host)),
    ['new-route.cdn.example'],
    'old recovery host leaked into the new navigation epoch');
}

async function testRestartRehydrationAndCaps() {
  const persisted = createHarness({
    sessionRules: [{
      id: 930000,
      priority: 1000,
      action: { type: 'block' },
      condition: { domainType: 'thirdParty', resourceTypes: ['script'], excludedTabIds: [77] },
    }],
  });
  assert.strictEqual(persisted.api.SMART_SCRIPT_RECOVERED_TABS.size, 0,
    'test must begin with empty in-memory recovery state');
  await persisted.api.clearSmartScriptRecoveryForTab(77);
  assert(!Array.from((smartRule(persisted.state).condition.excludedTabIds || [])).includes(77),
    'service-worker restart left a persisted excludedTabId after navigation cleanup');

  const rehydrated = createHarness({
    sessionRules: [
      {
        id: 930000, priority: 1000, action: { type: 'block' },
        condition: { domainType: 'thirdParty', resourceTypes: ['script'], excludedTabIds: [88] },
      },
      {
        id: 930001, priority: 1000, action: { type: 'block' },
        condition: {
          domainType: 'thirdParty', resourceTypes: ['script'], tabIds: [88],
          excludedRequestDomains: ['exact.cdn.example'],
        },
      },
      {
        id: 930100, priority: 1900, action: { type: 'allow' },
        condition: {
          tabIds: [88], requestDomains: ['exact.cdn.example'],
          initiatorDomains: ['embed.player.test'], resourceTypes: ['script'],
          regexFilter: '^https://exact\\.cdn\\.example/player\\.js(?:\\?[^#]*)?$',
          isUrlFilterCaseSensitive: true,
        },
      },
    ],
  });
  await rehydrated.api.applyScriptShieldRules('smart');
  assert.deepStrictEqual(
    Array.from(rehydrated.api.SMART_SCRIPT_RECOVERED_TABS.get(88).failedHosts || []),
    ['exact.cdn.example'],
    'cold worker did not rehydrate the least-privilege per-tab host state',
  );
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(rehydrated.api.SMART_SCRIPT_RECOVERED_TABS.get(88).stageTwo || [])),
    [{
      requestHost: 'exact.cdn.example', initiatorHost: 'embed.player.test',
      resourceType: 'script', requestPath: 'https://exact.cdn.example/player.js',
    }],
    'cold worker did not rehydrate the exact-path second-stage state',
  );
  const rehydratedAllow = rehydrated.state.sessionRules.find((rule) => rule.action && rule.action.type === 'allow');
  assert(rehydratedAllow && rehydratedAllow.condition.regexFilter === '^https://exact\\.cdn\\.example/player\\.js(?:\\?[^#]*)?$',
    'reconciliation dropped or broadened the persisted exact-path allow');

  const hostOnly = createHarness({
    sessionRules: [
      {
        id: 930000, priority: 1000, action: { type: 'block' },
        condition: { domainType: 'thirdParty', resourceTypes: ['script'], excludedTabIds: [89] },
      },
      {
        id: 930001, priority: 1000, action: { type: 'block' },
        condition: {
          domainType: 'thirdParty', resourceTypes: ['script'], tabIds: [89],
          excludedRequestDomains: ['exact.cdn.example'],
        },
      },
    ],
  });
  await hostOnly.api.applyScriptShieldRules('smart');
  const sender = {
    tab: { id: 89, url: 'https://watch.example/watch/cold-route' }, frameId: 0,
    url: 'https://watch.example/watch/cold-route',
  };
  await hostOnly.api.handleSmartScriptPlayerContext(sender, { evidence: 'known-player-root' });
  await hostOnly.api.handleSmartScriptPlayerIntent(sender);
  const coldPath = {
    type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 89, frameId: 0, parentFrameId: -1,
    url: 'https://exact.cdn.example/different-path.js', documentUrl: sender.url,
    initiator: 'https://watch.example',
  };
  assert.strictEqual(await hostOnly.api.handleSmartScriptFailure(coldPath), true,
    'cold host-only state did not rebuild exact-path stage-one evidence');
  assert.strictEqual(hostOnly.state.reloadCalls[0].message.recoveryStage, 1,
    'cold host-only state skipped directly to stage two');
  assert(!hostOnly.state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
    'cold host-only state emitted a stage-two allow without persisted path evidence');
  assert.strictEqual(await hostOnly.api.handleSmartScriptFailure(coldPath), false,
    'cold exact-path observation reused the gesture consumed by stage one');
  assert(!hostOnly.state.sessionRules.some((rule) => rule.action && rule.action.type === 'allow'),
    'cold exact-path observation escalated without a new trusted interaction');

  const pathCapped = createHarness();
  await pathCapped.api.applyScriptShieldRules('smart');
  const capSender = {
    tab: { id: 90, url: 'https://watch.example/watch/path-cap' }, frameId: 0,
    url: 'https://watch.example/watch/path-cap',
  };
  await pathCapped.api.handleSmartScriptPlayerContext(capSender, { evidence: 'known-player-root' });
  const pathFailure = (index) => ({
    type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 90, frameId: 0, parentFrameId: -1,
    url: 'https://shared.cdn.example/bootstrap-' + index + '.js',
    documentUrl: capSender.url, initiator: 'https://watch.example',
  });
  for (let index = 1; index <= RECOVERY_MAX_HOSTS_PER_TAB; index++) {
    await pathCapped.api.handleSmartScriptPlayerIntent(capSender);
    assert.strictEqual(await pathCapped.api.handleSmartScriptFailure(pathFailure(index)), true,
      'bounded same-host stage-one path ' + index + ' was rejected early');
  }
  await pathCapped.api.handleSmartScriptPlayerIntent(capSender);
  assert.strictEqual(await pathCapped.api.handleSmartScriptFailure(pathFailure(RECOVERY_MAX_HOSTS_PER_TAB + 1)), false,
    'exact path past the per-tab recovery cap was still recovered');
  assert.strictEqual(pathCapped.api.SMART_SCRIPT_RECOVERED_TABS.get(90).stageOne.length, RECOVERY_MAX_HOSTS_PER_TAB,
    'exact-path stage-one state exceeded the per-tab cap');
  assert.deepStrictEqual(Array.from(pathCapped.api.SMART_SCRIPT_RECOVERED_TABS.get(90).failedHosts || []),
    ['shared.cdn.example'], 'same-host path cap duplicated the request-domain family');
  assert.strictEqual(pathCapped.state.reloadCalls.length, RECOVERY_MAX_HOSTS_PER_TAB,
    'same-host path past the cap received a recovery reload');

  const capped = createHarness();
  for (let id = 1; id <= 60; id++) {
    capped.api.SMART_SCRIPT_RECOVERED_TABS.set(id, {
      at: Date.now(),
      failedHosts: Array.from(
        { length: RECOVERY_MAX_HOSTS_PER_TAB + 1 },
        (_unused, index) => 'host-' + index + '-' + id + '.cdn.example',
      ),
    });
  }
  await capped.api.applyScriptShieldRules('smart');
  assert.strictEqual(Array.from(smartRule(capped.state).condition.excludedTabIds || []).length, 32,
    'Smart recovery tab exclusions exceeded the fixed cap');
  assert.strictEqual(capped.state.sessionRules.filter((rule) => rule.condition && rule.condition.tabIds).length, 32,
    'per-tab Smart replacement rule count exceeded the fixed cap');
  for (const rule of capped.state.sessionRules.filter((candidate) => candidate.condition && candidate.condition.tabIds)) {
    assert.strictEqual(
      Array.from(rule.condition.excludedRequestDomains || [])
        .filter((host) => !alwaysExempt(capped.api).includes(host)).length,
      RECOVERY_MAX_HOSTS_PER_TAB,
      'request-domain family exclusions exceeded the per-tab cap');
  }
}

// H13. The evidence test asked for artifacts the blocking removes, so a player built entirely in
// script could never satisfy it -- a deadlock, not a missing selector. 'route-blocked' reports the
// absence instead. The whole safety of that rests on it granting nothing by itself, so that is the
// first thing asserted here.
async function testDeadlockReportGrantsNothingAlone() {
  // 1. The security boundary. A page on a watch route that renders nothing can say so, and it must
  //    change absolutely nothing unless webRequest independently saw a script blocked in that frame.
  {
    const { api, state } = createHarness();
    await api.applyScriptShieldRules('smart');
    const before = JSON.stringify(smartRule(state));
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(await api.handleSmartScriptPlayerContext(
        { tab: { id: 21, url: 'https://forge.example/watch/1' }, frameId: 0, url: 'https://forge.example/watch/1' },
        { evidence: 'route-blocked' },
      ))),
      { ok: true },
      'the deadlock report was rejected outright, so a genuine deadlock cannot be reported either',
    );
    assert.strictEqual(state.reloadCalls.length, 0,
      'a deadlock report with no observed block triggered recovery -- any page could lift script blocking on itself');
    assert.strictEqual(JSON.stringify(smartRule(state)), before,
      'a deadlock report with no observed block changed the blocking rule');
    assert(!Array.from(smartRule(state).condition.excludedTabIds || []).includes(21));
  }

  // 2. The deadlock itself. Same report, but this time the extension really did block a script in
  //    that frame -- which is the case H13 describes, and the one that used to hang forever.
  {
    const { api, state } = createHarness();
    await api.applyScriptShieldRules('smart');
    await api.handleSmartScriptPlayerContext(
      { tab: { id: 22, url: 'https://anime.example/watch/9' }, frameId: 0, url: 'https://anime.example/watch/9' },
      { evidence: 'route-blocked' },
    );
    assert.strictEqual(await api.handleSmartScriptFailure({
      type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 22, frameId: 0, parentFrameId: -1,
      url: 'https://cdn.player.test/hls.js', documentUrl: 'https://anime.example/watch/9', initiator: 'https://anime.example',
    }), true, 'a script-built player on a blocked route still could not recover');
    assert.strictEqual(state.reloadCalls.length, 1, 'recovery did not reload the deadlocked frame');
  }

  // 3. Reporting the deadlock must not become a way to un-block a tracker. This is the case a page
  //    would actually want: reference something known-bad, claim the player is broken, get it back.
  {
    const { api, state } = createHarness();
    await api.applyScriptShieldRules('smart');
    await api.handleSmartScriptPlayerContext(
      { tab: { id: 23, url: 'https://anime.example/watch/9' }, frameId: 0, url: 'https://anime.example/watch/9' },
      { evidence: 'route-blocked' },
    );
    for (const host of ['security.example', 'grabber.example', 'fingerprint.example']) {
      await api.handleSmartScriptFailure({
        type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 23, frameId: 0, parentFrameId: -1,
        url: 'https://' + host + '/track.js', documentUrl: 'https://anime.example/watch/9', initiator: 'https://anime.example',
      });
    }
    const stageTwo = state.dynamicRules.concat(state.sessionRules)
      .filter((rule) => rule.action && rule.action.type === 'allow');
    for (const host of ['security.example', 'grabber.example', 'fingerprint.example']) {
      assert(!JSON.stringify(stageTwo).includes(host),
        host + ' was allowed through a deadlock report');
    }
  }

  // 4. 'media-embed' may match a pending error in a *parent* frame, because an embed chain reports
  //    from the outer frame. A deadlock report gets no such reach: its own frame or nothing.
  {
    const { api, state } = createHarness();
    await api.applyScriptShieldRules('smart');
    await api.handleSmartScriptPlayerContext(
      { tab: { id: 24, url: 'https://anime.example/watch/9' }, frameId: 0, url: 'https://anime.example/watch/9' },
      { evidence: 'route-blocked' },
    );
    assert.strictEqual(await api.handleSmartScriptFailure({
      type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 24, frameId: 5, parentFrameId: 0,
      url: 'https://cdn.player.test/hls.js', documentUrl: 'https://embed.player.test/e/9', initiator: 'https://embed.player.test',
    }), false, 'a deadlock report in the top frame recovered a child frame, which only media-embed may do');
    assert.strictEqual(state.reloadCalls.length, 0);

    // And the other arrival order, which is where the parent-frame fallback actually lives: the
    // child's block is already pending when the parent reports. Only 'media-embed' may reach across
    // frames like that. Asserting one order alone leaves this path untested -- it was, until a
    // mutation that widened the fallback to 'route-blocked' went unnoticed.
    const reverse = createHarness();
    await reverse.api.applyScriptShieldRules('smart');
    assert.strictEqual(await reverse.api.handleSmartScriptFailure({
      type: 'script', error: 'net::ERR_BLOCKED_BY_CLIENT', tabId: 25, frameId: 5, parentFrameId: 0,
      url: 'https://cdn.player.test/hls.js', documentUrl: 'https://embed.player.test/e/9', initiator: 'https://embed.player.test',
    }), false, 'a child-frame block recovered with no player context at all');
    await reverse.api.handleSmartScriptPlayerContext(
      { tab: { id: 25, url: 'https://anime.example/watch/9' }, frameId: 0, url: 'https://anime.example/watch/9' },
      { evidence: 'route-blocked' },
    );
    assert.strictEqual(reverse.state.reloadCalls.length, 0,
      'a deadlock report adopted a child frame\'s pending block, which only media-embed may do');
  }

  // 5. The bridge half: reporting is scoped and bounded, so this is a deadlock report and not an
  //    impatience report. A page whose player works has had a dozen scans to render it.
  {
    // sourceBetween() reads background.js; this half lives in the bridge, so slice it here.
    const from = BRIDGE.indexOf('  const SMART_PLAYER_DEADLOCK_MS');
    const to = BRIDGE.indexOf('  function sendSmartPlayerContext');
    assert(from >= 0 && to > from, 'the bridge no longer defines the deadlock reporter');
    const src = BRIDGE.slice(from, to);
    // The reporter now asks the shared blank test, so it has to come along.
    const blankFrom = BRIDGE.indexOf('  function smartPageIsBlank() {');
    const blankTo = BRIDGE.indexOf('\n  }\n', blankFrom);
    assert(blankFrom >= 0 && blankTo > blankFrom, 'the bridge no longer defines smartPageIsBlank');
    const blankSrc = BRIDGE.slice(blankFrom, blankTo + 4);

    // THE regression, and the reason this group exists in this shape. The first version of this fix
    // gated on smartPlayerScanCount, which only climbs when domWatch fires -- and domWatch fires on
    // DOM mutations, produced by the scripts that were blocked. It could never fire on the pages it
    // was written for: H13's own circular dependency, one level up. Tested live, still black.
    // Anything the reporter waits for must not be something the page has to do.
    assert(!/smartPlayerScanCount/.test(src),
      'the deadlock reporter depends on the scan count again, which the blocking itself prevents from climbing');
    assert(/woTimeout\(/.test(BRIDGE.slice(BRIDGE.indexOf('function armSmartPlayerObservation'), from + 4000))
      || /woTimeout\(/.test(BRIDGE.slice(BRIDGE.indexOf('smartPlayerDeadlockDue = false'))),
      'nothing drives the deadlock check, so on a page with no mutations it is never evaluated');
    // It must also send for itself: on a deadlocked page nothing else calls sendSmartPlayerContext.
    const armStart = BRIDGE.indexOf('function armSmartPlayerObservation');
    const armEnd = BRIDGE.indexOf('\n  }\n', BRIDGE.indexOf('SMART_PLAYER_DEADLOCK_MS', armStart));
    const armSrc = BRIDGE.slice(armStart, armEnd + 4);
    assert(/sendSmartPlayerContext\(/.test(armSrc),
      'the deadlock timer never reports, so reaching the deadline changes nothing');
    assert(/smartPlayerSettled\s*=\s*false/.test(armSrc),
      'SPA/player re-arming does not reset the healthy-page settled state');
    const scheduleStart = BRIDGE.indexOf('function scheduleSmartPlayerScan');
    const scheduleEnd = BRIDGE.indexOf('\n  }\n', scheduleStart);
    const scheduleSrc = BRIDGE.slice(scheduleStart, scheduleEnd + 4);
    assert(/SMART_PLAYER_LATE_SCAN_MS/.test(scheduleSrc)
      && /smartPlayerSettled && !late/.test(scheduleSrc)
      && /const remaining = SMART_PLAYER_LATE_SCAN_MS - \(now - smartPlayerLateScanAt\)/.test(scheduleSrc),
    'healthy-page follow-up scans are not throttled separately from initial discovery');
    assert(/domWatch\(\(\) => scheduleSmartPlayerScan\(\s*smartPlayerSettled \? 300 : 120, smartPlayerSettled\), true\)/.test(armSrc),
      'the Smart Player watcher is not element-only or does not enter bounded late-check mode');
    assert((armSrc.match(/sendSmartPlayerContext\(true\)/g) || []).length >= 2,
      'the bounded final check disappeared, so a shell that becomes blank after four seconds is missed');
    assert(/if \(generation !== smartPlayerObserverGeneration\) return;\s*cancelSmartPlayerScan\(\);\s*if \(!smartPlayerEvidence\) sendSmartPlayerContext\(true\);/.test(armSrc),
      'the final check either inspects a stale generation or skips late blank-page recovery');
    const finalTimer = armSrc.slice(armSrc.lastIndexOf('woTimeout(() => {'));
    assert(/if \(smartPlayerUnwatch\) \{[\s\S]*?smartPlayerUnwatch\(\);[\s\S]*?smartPlayerUnwatch = null;/.test(finalTimer)
      && !/if \([^\n]*smartPlayerEvidence[^\n]*\) return;/.test(finalTimer),
    'rate-limited evidence can bypass the final teardown and leave the hot observer subscribed');

    const teardownBox = { timers: [], unwatchCalls: 0, sendCalls: 0 };
    vm.createContext(teardownBox);
    vm.runInContext(
      "const SMART_PLAYER_DEADLOCK_MS = 4000;\n"
        + "let smartPlayerEvidence = '', smartPlayerLastSignalAt = 0, smartPlayerScanCount = 0,"
        + " smartPlayerSettled = false, smartPlayerLateScanAt = 0, smartPlayerUnwatch = null,"
        + " smartPlayerScanTimer = null, smartPlayerObserverGeneration = 0, smartPlayerDeadlockDue = false;\n"
        + 'const bridgeRateOk = () => true;\n'
        + 'globalThis.cancelCalls = 0; const cancelSmartPlayerScan = () => { cancelCalls++; smartPlayerScanTimer = null; };\n'
        + 'const scheduleSmartPlayerScan = () => {};\n'
        + 'const domWatch = () => () => { unwatchCalls++; };\n'
        + 'const woTimeout = (fn, delay) => { timers.push({ fn, delay }); return timers.length; };\n'
        + 'const sendSmartPlayerContext = () => { sendCalls++; };\n'
        + armSrc + '\n'
        + "armSmartPlayerObservation(); smartPlayerEvidence = 'rate-limited-evidence';\n"
        + 'timers.find((entry) => entry.delay === 20000).fn();',
      teardownBox,
      { filename: 'bridge.js:smart-player-final-teardown' },
    );
    assert.strictEqual(teardownBox.sendCalls, 0,
      'the final timer resent evidence that was already recorded');
    assert.strictEqual(teardownBox.unwatchCalls, 1,
      'existing evidence bypassed the final observer teardown');
    assert.strictEqual(teardownBox.cancelCalls, 2,
      're-arm and final teardown did not each cancel a pending scan');

    const relevantMutationSrc = bridgeFunction('smartPlayerMutationMayMatter');
    const quietWatchSrc = bridgeFunction('setSmartPlayerQuietWatch');
    const mutationBox = {};
    vm.createContext(mutationBox);
    vm.runInContext(relevantMutationSrc + ';this.__matters=smartPlayerMutationMayMatter;', mutationBox,
      { filename: 'bridge.js:smart-player-quiet-filter' });
    const oldVolume = { nodeType: 3, nodeValue: 'Volume 60' };
    const newVolume = { nodeType: 3, nodeValue: 'Volume 61' };
    assert.strictEqual(mutationBox.__matters([{
      addedNodes: [newVolume], removedNodes: [oldVolume],
    }]), false, 'a volume-label replacement escaped the quiet-mode filter');
    assert.strictEqual(mutationBox.__matters([{
      addedNodes: [{ nodeType: 3, nodeValue: 'Loading…' }],
      removedNodes: [{ nodeType: 3, nodeValue: 'Rendered application '.repeat(20) }],
    }]), true, 'replacing a rendered shell with short loading text is invisible to late recovery');
    assert.strictEqual(mutationBox.__matters([{
      addedNodes: [], removedNodes: [{ nodeType: 3, nodeValue: 'application content' }],
    }]), true, 'clearing a page through textContent is invisible to late recovery');
    assert.strictEqual(mutationBox.__matters([{
      addedNodes: [], removedNodes: [{ nodeType: 1, tagName: 'MAIN' }],
    }]), true, 'removing the rendered application root is invisible to late recovery');
    assert(/domWatch\(\(records\) => \{\s*if \(!smartPlayerMutationMayMatter\(records\)\) return;/.test(quietWatchSrc)
      && !/\}, true\);/.test(quietWatchSrc),
    'quiet mode does not receive its narrowly filtered text-removal batches');

    const throttleBox = { now: 5000, timers: [], sends: 0, Math, Number };
    throttleBox.Date = { now: () => throttleBox.now };
    vm.createContext(throttleBox);
    vm.runInContext(
      'const SMART_PLAYER_LATE_SCAN_MS = 1500;\n'
        + "let smartPlayerEvidence = '', smartPlayerScanTimer = null, smartPlayerScanCount = 0,"
        + ' smartPlayerSettled = true, smartPlayerLateScanAt = 4000;\n'
        + 'const woTimeout = (fn, delay) => { const timer = { fn, delay }; timers.push(timer); return timer; };\n'
        + 'const sendSmartPlayerContext = () => { sends++; };\n'
        + scheduleSrc + '\n'
        + 'scheduleSmartPlayerScan(300, true);',
      throttleBox,
      { filename: 'bridge.js:smart-player-late-throttle' },
    );
    assert.strictEqual(throttleBox.timers[0].delay, 500,
      'a late mutation inside the cooldown was dropped instead of trailing-coalesced');
    throttleBox.now = 5500;
    throttleBox.timers[0].fn();
    throttleBox.now = 5600;
    vm.runInContext('scheduleSmartPlayerScan(300, true);', throttleBox);
    assert.strictEqual(throttleBox.timers[1].delay, 1400,
      'the late throttle is not measured from the previous scan completion');

    const mk = (due, href, isTop, blank, becomeBlank) => {
      const sandbox = {
        location: { href }, window: {}, URL, String, blankState: blank, blankReads: 0,
        blankChecks: 0,
      };
      sandbox.window.top = isTop ? sandbox.window : {};
      const body = {};
      Object.defineProperty(body, 'innerText', {
        get() {
          sandbox.blankReads++;
          return sandbox.blankState ? '' : 'x'.repeat(400);
        },
      });
      sandbox.document = {
        prerendering: false,
        querySelector: () => {
          sandbox.blankChecks++;
          return sandbox.blankState ? null : {};
        }, // a canvas/video counts as content
        body,
      };
      vm.createContext(sandbox);
      vm.runInContext(
        'const smartPlayerRoute = (raw) => /(?:^|\\/)(?:watch|episode|stream|video|play|player|embed)(?:\\/|$|[-_?])/i'
          + '.test(new URL(raw || location.href).pathname);\n'
          + 'let smartPlayerUnwatch = () => { this.unwatchCalls = (this.unwatchCalls || 0) + 1; };\n'
          + 'const setSmartPlayerQuietWatch = () => { smartPlayerSettled = true; };\n'
          + blankSrc + '\n'
          + src + '\nsmartPlayerDeadlockDue = ' + String(due) + ';\nthis.out = smartPlayerDeadlock();'
          + (becomeBlank ? '\nthis.blankState = true; this.again = smartPlayerDeadlock();' : '')
          + '\nthis.settled = smartPlayerSettled;',
        sandbox,
      );
      return {
        out: sandbox.out,
        again: sandbox.again,
        settled: sandbox.settled,
        unwatchCalls: Number(sandbox.unwatchCalls) || 0,
        blankReads: Number(sandbox.blankReads) || 0,
        blankChecks: Number(sandbox.blankChecks) || 0,
      };
    };
    const notDue = mk(false, 'https://anime.example/watch/9', true, true);
    assert.strictEqual(notDue.out, '',
      'the deadlock was reported before the deadline elapsed');
    assert.strictEqual(notDue.settled, false, 'a pre-deadline page retired observation early');
    assert.strictEqual(notDue.unwatchCalls, 0, 'a pre-deadline page unsubscribed early');
    const route = mk(true, 'https://anime.example/watch/9', true, true);
    assert.strictEqual(route.out, 'route-blocked',
      'a watch route still rendering nothing at the deadline reported nothing');
    assert.strictEqual(route.settled, false, 'a blocked watch route retired before recovery');
    assert.strictEqual(route.unwatchCalls, 0, 'a blocked watch route unsubscribed before recovery');
    const subframe = mk(true, 'https://opaque.test/x7f2', false, false);
    assert.strictEqual(subframe.out, 'route-blocked',
      'a subframe is a player context in its own right and should still report');
    assert.strictEqual(subframe.settled, false, 'a blocked subframe retired before recovery');
    assert.strictEqual(subframe.unwatchCalls, 0, 'a blocked subframe unsubscribed before recovery');
    // An ordinary top-level page that painted nothing is the shape a site takes when its own
    // application code is refused as third-party. It used to report nothing and stay blank.
    const blankPage = mk(true, 'https://plain.example/about', true, true);
    assert.strictEqual(blankPage.out, 'page-blocked',
      'a blank top-level page at the deadline reported nothing, so it had no recovery path');
    assert.strictEqual(blankPage.settled, false, 'a blank page retired before recovery');
    assert.strictEqual(blankPage.unwatchCalls, 0, 'a blank page unsubscribed before recovery');
    // ...but a page that rendered fine is not a deadlock just because the timer elapsed. The
    // mutation observer retires at that point, while the bounded final timer can still detect an
    // application shell that later becomes blank without putting body reads on every UI change.
    const healthy = mk(true, 'https://plain.example/about', true, false, true);
    assert.strictEqual(healthy.out, '',
      'an ordinary page that rendered content reported a deadlock');
    assert.strictEqual(healthy.settled, true,
      'a healthy top-level non-player page did not settle its player recovery observer');
    assert.strictEqual(healthy.again, 'page-blocked',
      'the final bounded check missed a healthy shell that later became blank');
    assert.strictEqual(healthy.unwatchCalls, 0,
      'the deadlock classifier itself tore down the bounded late-recovery subscription');
    assert.strictEqual(healthy.blankChecks, 2,
      'the initial deadline and simulated final deadline did not each inspect blankness once');
    assert.strictEqual(healthy.blankReads, 1,
      'the healthy canvas fast path unexpectedly forced a body text read');
  }

  // 6. And the strings have to be ones the background actually accepts, or none of the above runs.
  assert(/SMART_SCRIPT_PLAYER_EVIDENCE = new Set\(\[[^\]]*'route-blocked'/.test(BACKGROUND),
    'the bridge reports route-blocked but background does not accept it');
  assert(/SMART_SCRIPT_PLAYER_EVIDENCE = new Set\(\[[^\]]*'page-blocked'/.test(BACKGROUND),
    'the bridge reports page-blocked but background does not accept it');
  // One definition of blank, shared by the recovery signal and the user-facing notice.
  assert(/function smartPageIsBlank\(\)/.test(BRIDGE)
    && /return smartPageIsBlank\(\) \? 'nothing rendered' : '';/.test(BRIDGE),
  'the notice and the recovery signal have separate ideas of what a blank page is');
}

// Office on the web. word.cloud.microsoft serves every one of its scripts from res.cdn.office.net,
// which shares no registrable domain with the page, so Smart Script Shield read first-party
// application code as third-party and refused it. Word stopped on its splash icon and named nothing.
// These hosts must be excluded by the BASE rule, not merely reachable through recovery -- recovery
// needs an observed block first, which means the app has already failed to start once.
async function testFirstPartyAppHostsAreExcludedUpFront() {
  const { api, state } = createHarness();
  await api.applyScriptShieldRules('smart');
  const excluded = Array.from(smartRule(state).condition.excludedRequestDomains || []);
  // ChatGPT's reply runner loads from cdn.platform.openai.com inside an opaque-origin sandbox, where
  // every request reads as third-party; refusing it left every signed-in reply loading forever.
  for (const host of ['office.net', 'officeapps.live.com', 'tiktokcdn-eu.com', 'ttwstatic.com', 'cdn.platform.openai.com']) {
    assert(excluded.includes(host),
      host + ' is not excluded by the base smart rule, so that site loads nothing before any recovery can run');
  }
  // The exclusion must be a listed first-party app host, not a side effect of some broader wildcard
  // that would also spare unrelated third parties.
  assert(!excluded.includes('openai.com') && !excluded.includes('platform.openai.com'),
    'the ChatGPT runner exemption grew past its own host to the brand domain');
  assert(!excluded.includes('microsoft.com'),
    'the exclusion list has grown a whole brand domain, which is wider than first-party app hosts');
  assert(!excluded.some((h) => h === 'akamaized.net' || h === 'azureedge.net'),
    'a shared CDN was added to the first-party list, which would spare every tenant on it');
}

function testRegistrationAndBridgeBounds() {
  assert(/chrome\.webRequest\?\.onErrorOccurred\?\.addListener\([\s\S]*types:\s*\['script'\]/.test(BACKGROUND),
    'script errors are not observed with a script-only webRequest filter');
  // Matched on intent -- a direct chrome.runtime.sendMessage from the bridge carrying
  // the signal -- rather than on the exact argument list, so adding a callback that
  // reads runtime.lastError does not read as the signal being relayed via the page.
  assert(/chrome\.runtime\.sendMessage\(\{\s*kind:\s*'smart-player-context',\s*evidence\s*\}/.test(BRIDGE),
    'player signal is not sent directly from the isolated bridge');
  assert(BRIDGE.includes('const smartFrameReloadedUrls = new Set()'), 'bridge retry is not URL/host-bounded');
  assert(BRIDGE.includes("const reloadKey = expected + '|' + failedHost + '|stage-'"),
    'bridge retry does not distinguish exact failed hosts and recovery stages');
  assert(BRIDGE.includes('smartFrameReloadedUrls.clear()'), 'SPA route change does not reset bounded reload keys');
  assert(BRIDGE.includes("msg.kind === 'smart-script-reload-frame'"), 'bridge lacks frame reload receiver');
  assert(!BRIDGE.includes("if (document.querySelector('video')) return 'video-element'"),
    'an uncorroborated raw video still creates player evidence');
  assert(BRIDGE.includes("if (document.querySelector('video')) return 'route-video'"),
    'route-corroborated video evidence is missing');
  assert(BRIDGE.includes('const scopedPlayerContext = smartPlayerRoute() || window.top !== window'),
    'known player roots are not route/frame corroborated');
  assert(BRIDGE.includes("return 'media-embed'"), 'bridge lacks strong media-embed evidence');
  /* Matched on the events, not on the registration call: the bridge's listeners go through its
     teardown registry now, which changed nothing about when it rescans. */
  assert(/'popstate'/.test(BRIDGE), 'bridge does not rescan after SPA history navigation');
  assert(/'hashchange'/.test(BRIDGE), 'bridge does not rescan after hash-route navigation');
  assert(BACKGROUND.includes('chrome.webNavigation?.onHistoryStateUpdated?.addListener'),
    'recovered tabs are not cleaned up on SPA history navigation');
  assert(BACKGROUND.includes("kind: 'smart-script-route-changed'"),
    'pushState/replaceState changes do not re-arm the isolated bridge');
  assert(BRIDGE.includes('[30000, 90000, 180000]'),
    'delayed player startup has no bounded rescan windows');
  assert(BRIDGE.includes("bridgeRateOk('smart-player-rearm', 16, 60000)"),
    'SPA/delayed player rescans are not rate bounded');
  assert(BRIDGE.includes('if (!event || event.isTrusted !== true) return;'),
    'player intent does not require an explicitly trusted browser event');
  assert(/chrome\.runtime\.sendMessage\(\{\s*kind:\s*'smart-player-intent'\s*\}/.test(BRIDGE),
    'trusted player intent is not sent directly from the isolated bridge');
  assert(BACKGROUND.includes('SMART_SCRIPT_PLAYER_INTENT_TTL_MS = 15000'),
    'generic host recovery intent is not short-lived');
  assert(BACKGROUND.includes('SMART_SCRIPT_PENDING_TTL_MS = 45000'),
    'pending player failures do not survive long enough for a bounded user click');
  const bridgeRegistration = (MANIFEST.content_scripts || []).find((entry) =>
    Array.isArray(entry.js) && entry.js.includes('bridge.js'));
  assert(bridgeRegistration && bridgeRegistration.all_frames === true && bridgeRegistration.world === 'ISOLATED',
    'player context bridge is not isolated and all-frame');
  /* This began as a scope guard: the script-recovery work must not quietly take a
     new permission. declarativeNetRequestFeedback is now carried deliberately,
     for the network logger, which needs the matched rule id to say WHICH rule
     blocked a request instead of guessing. The guard still stands, expressed
     against its one legitimate consumer -- if the permission is present, the
     logger must be what uses it, and recovery must not have reached for it. */
  if ((MANIFEST.permissions || []).includes('declarativeNetRequestFeedback')) {
    assert(BACKGROUND.includes('function logOnRuleMatched('),
      'the feedback permission is present with no logger to justify it');
    /* The logger checks, attaches and detaches; the targeted ad notice listens
       for two known block rules. Recovery still has no feedback dependency. */
    assert((BACKGROUND.match(/declarativeNetRequest\.onRuleMatchedDebug/g) || []).length <= 4
      && /function attachTargetedAdNoticeListeners\(\)/.test(BACKGROUND),
      'onRuleMatchedDebug has an unexpected consumer');
    assert(!/SMART_SCRIPT[\s\S]{0,600}onRuleMatchedDebug/.test(BACKGROUND),
      'script recovery is using the feedback permission');
  }
  assert(BACKGROUND.includes("'smart-player-context': { max: 8, windowMs: 60000 }"),
    'background player signals are not rate-limited');
  assert(BACKGROUND.includes('SMART_SCRIPT_RECOVERY_MAX_TABS = 32'),
    'recovered-tab exclusions are not capped');
  const { api } = createHarness();
  const fullRecovery = Array.from({ length: RECOVERY_MAX_TABS }, (_, tabId) => ({
    tabId, failedHosts: ['player.cdn.example'],
    stageTwo: Array.from({ length: RECOVERY_MAX_HOSTS_PER_TAB }, (_, index) => ({
      requestHost: 'player.cdn.example', initiatorHost: 'video.example',
      requestPath: 'https://player.cdn.example/player-' + index + '.js', resourceType: 'script',
    })),
  }));
  const plan = api.buildScriptShieldRulePlan('smart', true, [], fullRecovery);
  const budget = Number((BACKGROUND.match(/SCRIPT_SHIELD_RULES_BUDGET = (\d+)/) || [])[1]);
  assert.strictEqual(plan.sessionRules.length, 1 + RECOVERY_MAX_TABS * (1 + RECOVERY_MAX_HOSTS_PER_TAB),
    'full recovery fixture must exercise every per-tab rule');
  assert(plan.sessionRules.length <= budget, 'Script Shield exceeds its session allocation at full recovery');
  assert.strictEqual(plan.dynamicRules.length, 0, 'Script Shield allocation assumes session-only rules');
  assert.strictEqual(new Set(plan.sessionRules.map((rule) => rule.id)).size, plan.sessionRules.length,
    'recovery rule IDs overlap at full capacity');
  assert(BACKGROUND.includes('const SMART_SCRIPT_STAGE_TWO_RULE_OFFSET = 100;'),
    'stage-two rule band is not separated from per-tab replacement rules');
  assert(BRIDGE.includes("return { kind: 'adshield-cosmetic', hostname, playerPage: msg.playerPage === true }"),
    'isolated relay does not forward playerPage with strict boolean semantics');
}

// Regression: Smart mode blocks third-party scripts, but plenty of large sites serve
// their OWN application code from a separate registrable domain. Pinterest ships every
// .mjs bundle from pinimg.com while the page is pinterest.com, so the blanket rule
// blocked the entire app and the page rendered blank with React never hydrating.
// Recovery could not save it either -- that only engages on video-player pages.
async function testFirstPartyAppCdnsStayLoadable() {
  const { api, state } = createHarness();
  await api.applyScriptShieldRules('smart');
  const blanket = smartRule(state);
  assert(blanket && blanket.action.type === 'block', 'Smart mode installed no blanket rule');
  const exempt = Array.from(blanket.condition.excludedRequestDomains || []);

  assert(exempt.includes('static.doodcdn.io'), 'Playmogo cannot load its Video.js plugin bundle in Smart mode');
  for (const host of ['doodcdn.io', 'i.doodcdn.io']) {
    assert(!exempt.includes(host), 'Playmogo player compatibility exempts an ad script host: ' + host);
  }
  assert(exempt.includes('awswaf.com'), 'AWS WAF browser verification scripts (awswaf.com) are still blocked in Smart mode');
  assert(!state.sessionRules.concat(state.dynamicRules).some((rule) =>
    rule.action && rule.action.type === 'allow'
    && Array.from((rule.condition && rule.condition.requestDomains) || []).includes('awswaf.com')),
  'AWS WAF exemption leaked into an allow rule');

  // The reported breakage, stated as the site that broke.
  assert(exempt.includes('pinimg.com'),
    'Pinterest app bundles (pinimg.com) are still caught by the blanket third-party script block');

  // Its peers fail identically: same shape, different domain.
  ['twimg.com', 'fbcdn.net', 'licdn.com', 'redditstatic.com', 'gstatic.com'].forEach((host) => {
    assert(exempt.includes(host), 'first-party app CDN is still blanket-blocked: ' + host);
  });

  // The exemption must stay narrow. Multi-tenant CDNs host arbitrary third parties,
  // so exempting them would hand any attacker a free pass through Smart mode.
  ['cloudfront.net', 'azureedge.net', 'akamaized.net', 'herokuapp.com'].forEach((host) => {
    assert(!exempt.includes(host), 'multi-tenant CDN must not be exempt from Smart mode: ' + host);
  });

  // Exemption is from the heuristic only -- it must never become an allow rule,
  // or ad/tracker/learned/security rules would stop applying to these hosts.
  assert(!state.sessionRules.concat(state.dynamicRules).some((rule) =>
    rule.action && rule.action.type === 'allow'
    && Array.from((rule.condition && rule.condition.requestDomains) || []).includes('pinimg.com')),
  'first-party CDN exemption leaked into an allow rule');
}

// M36. The shield used to break sites silently, so every instance cost a support round-trip: the
// page failed, nothing named the feature, and the only route out was to already suspect the
// extension. Two halves have to agree before anything is said -- the page decides it looks broken,
// background decides we actually refused something -- and the trust action must not become a way
// for a page to switch the shield off for itself.
function blockedScriptOn(tabId, frameId, pageUrl, requestUrl) {
  return {
    type: 'script',
    error: 'net::ERR_BLOCKED_BY_CLIENT',
    tabId,
    frameId,
    parentFrameId: frameId === 0 ? -1 : 0,
    url: requestUrl,
    documentUrl: pageUrl,
    initiator: new URL(pageUrl).origin,
  };
}

async function testSilentBreakageIsExplained() {
  const { api, state } = createHarness();
  await api.applyScriptShieldRules('smart');
  const sender = { tab: { id: 9, url: 'https://app.example/doc/1' }, frameId: 0 };

  // Nothing refused yet: there is nothing to explain, and the notice must not appear.
  assert.strictEqual((await api.handleSmartScriptPageStatus(sender)).refused, 0,
    'offered an explanation for a page where nothing was blocked');
  assert.strictEqual((await api.handleSmartScriptTrustSite(sender)).ok, false,
    'trusted a site with no recorded refusal');

  await api.handleSmartScriptFailure(blockedScriptOn(9, 0, 'https://app.example/doc/1', 'https://cdn.other.example/app.js'));
  await api.handleSmartScriptFailure(blockedScriptOn(9, 0, 'https://app.example/doc/1', 'https://metrics.other.example/t.js'));
  const status = await api.handleSmartScriptPageStatus(sender);
  assert.strictEqual(status.refused, 2, 'refused-script count is not reported to the page');
  assert.strictEqual(status.host, 'app.example', 'status named a host other than the page it is about');
  assert.deepStrictEqual(Array.from(status.hosts || []), ['cdn.other.example', 'metrics.other.example'],
    'the blocked hosts were not offered as evidence');

  // A refusal from the previous page must never be offered as the explanation for this one.
  const epochs = api.SMART_SCRIPT_NAVIGATION_EPOCHS;
  const before = api.smartScriptRefusedHostsForTab(9).length;
  await api.clearSmartScriptRecoveryForTab(9);
  assert(before > 0 && api.smartScriptRefusedHostsForTab(9).length === 0,
    'a refusal survived the navigation that ended it');
  assert(epochs.get(9), 'navigation epoch was not recorded');

  // Stated directly, because navigation normally empties this map and so nothing else would notice
  // if the epoch check went away -- and then any future path that left an entry behind would hand
  // the user a wrong explanation for the page in front of them.
  const currentEpoch = Number((epochs.get(9) || {}).epoch || 0);
  api.SMART_SCRIPT_FRAME_HOSTS.set('9:0', { epoch: currentEpoch - 1, at: Date.now(), hosts: ['stale.example'] });
  assert.deepStrictEqual(Array.from(api.smartScriptRefusedHostsForTab(9)), [],
    'a refusal recorded against an earlier navigation was offered as this page\'s explanation');
  api.SMART_SCRIPT_FRAME_HOSTS.set('9:0', { epoch: currentEpoch, at: Date.now(), hosts: ['fresh.example'] });
  assert.deepStrictEqual(Array.from(api.smartScriptRefusedHostsForTab(9)), ['fresh.example'],
    'a refusal from the current navigation was not offered');
  api.SMART_SCRIPT_FRAME_HOSTS.delete('9:0');

  // Off means off: nothing is offered when Smart mode is not the active mode.
  const off = createHarness({ mode: 'normal' });
  await off.api.handleSmartScriptFailure(blockedScriptOn(9, 0, 'https://app.example/doc/1', 'https://cdn.other.example/app.js'));
  assert.strictEqual((await off.api.handleSmartScriptPageStatus(sender)).refused, 0,
    'explained a block while Smart mode was off');
  assert.strictEqual((await off.api.handleSmartScriptTrustSite(sender)).ok, false,
    'trusted a site while Smart mode was off');

  // Already trusted, exactly or by parent domain: there is nothing left to offer. Subdomains count
  // because that is how the shield's own excludedInitiatorDomains matches.
  for (const scenario of [
    { trusted: ['app.example'], url: 'https://app.example/doc/1' },
    { trusted: ['example.com'], url: 'https://app.example.com/doc/1' },
  ]) {
    const done = createHarness({ trusted: scenario.trusted });
    await done.api.handleSmartScriptFailure(blockedScriptOn(9, 0, scenario.url, 'https://cdn.other.example/app.js'));
    const quiet = { tab: { id: 9, url: scenario.url }, frameId: 0 };
    assert.strictEqual((await done.api.handleSmartScriptPageStatus(quiet)).refused, 0,
      'nagged about a site already trusted via ' + scenario.trusted[0]);
    assert.strictEqual((await done.api.handleSmartScriptTrustSite(quiet)).ok, false,
      'offered to trust a site that is already trusted via ' + scenario.trusted[0]);
  }

  // The trust action. The host comes from the sender's own tab and never from the message, so a
  // forged field cannot aim it at somewhere else -- the worst a stray message can do is trust the
  // site it was sent from.
  const { api: trustApi, state: trustState } = createHarness();
  await trustApi.applyScriptShieldRules('smart');
  await trustApi.handleSmartScriptFailure(blockedScriptOn(9, 0, 'https://app.example/doc/1', 'https://cdn.other.example/app.js'));
  const result = await trustApi.handleSmartScriptTrustSite(sender, { host: 'bank.example' });
  assert.strictEqual(result.ok, true, 'the offered trust action did not work');
  assert.strictEqual(result.host, 'app.example', 'trust was aimed somewhere other than the sending tab');
  assert(!trustState.trusted.includes('bank.example'), 'a forged host field reached the trust list');
  assert(Array.from(smartRule(trustState).condition.excludedInitiatorDomains || []).includes('app.example'),
    'trusting from the notice did not reach the shield rule');
  // Trusting the site must not turn into a global allow for whatever it happened to load.
  assert(!Object.prototype.hasOwnProperty.call(smartRule(trustState).condition, 'requestDomains'),
    'trusting a site from the notice allowed its request hosts everywhere');

  // A tab-less or non-web sender gets nothing.
  for (const bad of [{}, { tab: { id: 9, url: 'chrome://extensions' } }, { tab: { url: 'https://app.example/' } }]) {
    assert.strictEqual((await trustApi.handleSmartScriptPageStatus(bad)).refused, 0,
      'answered a sender with no usable tab identity');
    assert.strictEqual((await trustApi.handleSmartScriptTrustSite(bad)).ok, false,
      'trusted from a sender with no usable tab identity');
  }
}

// corehalla.com/stats/player/... loaded fine, yet the notice said Smart had broken it: the two
// scripts it named were Google's tag and ad scripts, refused by the tracker lists (Brave Shields
// refuses them too), which trusting the site would not have brought back. Only blocks the browser
// attributes to Smart's own rules earn the notice, and hosts other lists block are never named.
async function testNoticeNeedsSmartsOwnBlock() {
  const page = 'https://corehalla.com/stats/player/7838302';
  const sender = { tab: { id: 9, url: page }, frameId: 0 };
  const refuse = async (api) => {
    await api.handleSmartScriptFailure(blockedScriptOn(9, 0, page, 'https://www.googletagmanager.com/gtag/js?id=G-1'));
    await api.handleSmartScriptFailure(blockedScriptOn(9, 0, page, 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'));
  };
  const now = Date.now() + 1000;
  const smartMatch = { tabId: 9, timeStamp: now, rule: { ruleId: 930000, rulesetId: '_session' } };

  for (const [label, matchedRules] of [
    ['no rule matched at all', []],
    ['only a tracker list matched', [{ tabId: 9, timeStamp: now, rule: { ruleId: 5, rulesetId: 'rules_trackers' } }]],
    ['only a Smart allow rule matched', [{ tabId: 9, timeStamp: now, rule: { ruleId: 930100, rulesetId: '_session' } }]],
    ['Smart blocked on another tab', [Object.assign({}, smartMatch, { tabId: 10 })]],
    ['a dynamic rule shares Smart\'s id', [{ tabId: 9, timeStamp: now, rule: { ruleId: 930000, rulesetId: '_dynamic' } }]],
  ]) {
    const { api, state } = createHarness({ matchedRules });
    await api.applyScriptShieldRules('smart');
    await refuse(api);
    assert.strictEqual((await api.handleSmartScriptPageStatus(sender)).refused, 0,
      'blamed Smart Script Shield for a page where ' + label);
    assert(state.feedbackReads.some((read) => read.purpose === 'notice' && read.filter.tabId === 9),
      'the notice did not ask which rule refused the scripts');
  }

  const { api } = createHarness({ matchedRules: [smartMatch] });
  await api.applyScriptShieldRules('smart');
  await refuse(api);
  const status = await api.handleSmartScriptPageStatus(sender);
  assert.strictEqual(status.refused, 2, 'a block Smart really made was not explained');
  assert.deepStrictEqual(Array.from(status.hosts), ['www.googletagmanager.com', 'pagead2.googlesyndication.com']);

  // Feedback can be unreadable (quota). Hosts another WardenOne list blocks are still never named,
  // and a page whose only refusals are theirs gets no notice.
  const listed = createHarness({ trackerHosts: ['googletagmanager.com'], blocked: ['googlesyndication.com'] });
  await listed.api.applyScriptShieldRules('smart');
  await refuse(listed.api);
  assert.strictEqual((await listed.api.handleSmartScriptPageStatus(sender)).refused, 0,
    'named scripts the tracker and security lists block as Smart Script Shield\'s doing');
  await listed.api.handleSmartScriptFailure(blockedScriptOn(9, 0, page, 'https://cdn.widgets.example/app.js'));
  assert.deepStrictEqual(Array.from((await listed.api.handleSmartScriptPageStatus(sender)).hosts),
    ['cdn.widgets.example'], 'a listed host was named beside the one Smart may have refused');

  assert(/const DNR_FEEDBACK_READ_LIMITS = \{[^}]*\bnotice: [1-9]/.test(BACKGROUND),
    'the notice has no matched-rule read budget, so every read would be refused for quota');
}

// The page's half of the condition, run against real documents rather than asserted from source.
// It is deliberately narrow: it catches the shapes the three reports actually had, and a detector
// broad enough to catch "one widget did not render" would fire on working pages.
function testStalledPageDetection() {
  // From the shared blank test, which smartScriptPageStalled now defers to.
  const from = BRIDGE.indexOf('  function smartPageIsBlank() {');
  const to = BRIDGE.indexOf('  function showSmartScriptNotice(');
  assert(from >= 0 && to > from, 'smartScriptPageStalled source markers not found in bridge.js');

  const run = (doc, playerRoute) => {
    const sandbox = { document: doc, String, smartPlayerRoute: () => !!playerRoute };
    vm.createContext(sandbox);
    vm.runInContext(BRIDGE.slice(from, to) + '\nthis.__stalled = smartScriptPageStalled();', sandbox);
    return sandbox.__stalled;
  };
  const doc = (options) => ({
    prerendering: options.prerendering === true,
    readyState: options.readyState || 'complete',
    querySelector(sel) {
      if (/video/.test(sel) && options.video) return {};
      if (/canvas/.test(sel) && options.canvas) return {};
      return null;
    },
    body: { innerText: options.text || '' },
  });
  const prose = 'x'.repeat(400);

  assert.strictEqual(run(doc({ readyState: 'loading', text: prose })), 'the page never finished loading');
  assert.strictEqual(run(doc({ readyState: 'interactive', text: prose })), 'the page never finished loading');
  assert.strictEqual(run(doc({ text: prose }), true), 'the player never appeared',
    'a watch route with no player was treated as working');
  assert.strictEqual(run(doc({ text: prose, video: true }), true), '',
    'a watch route that painted its player was reported broken');
  assert.strictEqual(run(doc({ text: 'Loading...' })), 'nothing rendered',
    'a splash screen that never advanced was treated as working');
  assert.strictEqual(run(doc({ text: prose })), '', 'an ordinary page with content was reported broken');
  assert.strictEqual(run(doc({ text: '', canvas: true })), '',
    'a canvas app was reported broken for having no text');
  assert.strictEqual(run(doc({ text: '', video: true })), '',
    'a video page was reported broken for having no text');
  assert.strictEqual(run(doc({ prerendering: true, readyState: 'loading' })), '',
    'a prerendered document was judged before it was ever shown');

  // The notice itself: owned, non-modal, top-frame only, and no forgeable target.
  assert(BRIDGE.includes("woOwnedOverlay('wo-script-shield-notice')"),
    'the notice is not extension-owned UI');
  assert(/panel\.setAttribute\('role', 'status'\)/.test(BRIDGE),
    'the notice does not announce itself');
  assert(!/smartScriptNoticeOverlay\.dialog\(/.test(BRIDGE),
    'an advisory notice must not steal focus or trap the keyboard');
  // Non-modal still means keyboard-usable. The ring has to listen inside the shadow root: focus
  // events are retargeted on the way out of a closed one, so a listener on the host would see the
  // host every time and the ring would never reach the button.
  assert(BRIDGE.includes('ring = woFocusRing(root);') && !/woFocusRing\(smartScriptNoticeOverlay\.hostNode\(\)\)/.test(BRIDGE),
    'the notice binds its focus ring where the event has already been retargeted');
  assert(/&& window\.top === window;/.test(BRIDGE.slice(BRIDGE.indexOf('function smartScriptNoticeAllowed'))),
    'the notice is not restricted to the top frame');
  assert(/!bridgeSilentModeOn\(\)/.test(BRIDGE.slice(BRIDGE.indexOf('function smartScriptNoticeAllowed'), BRIDGE.indexOf('function smartScriptPageStalled'))),
    'the notice ignores silent mode');
  assert(/!bridgeHostAllowedByUser\(\)/.test(BRIDGE.slice(BRIDGE.indexOf('function smartScriptNoticeAllowed'), BRIDGE.indexOf('function smartScriptPageStalled'))),
    'the notice appears on sites the user allowlisted');
  assert(BRIDGE.includes('!smartScriptNoticeOverlay.owns(trust)'),
    'the trust button does not verify it is our own node');
  assert(/chrome\.runtime\.sendMessage\(\{ kind: 'smart-script-trust-site' \}/.test(BRIDGE),
    'the trust message carries a payload, which is a field to forge');
  assert(BACKGROUND.includes("'smart-script-status'") && BACKGROUND.includes("'smart-script-trust-site'"),
    'the new kinds are not declared to the message router');
}

void (async () => {
  await testModesAndTrustScope();
  console.log('ok - Smart modes migrate stale rules and trust only the initiating site');
  await testFirstPartyAppCdnsStayLoadable();
  console.log('ok - sites serving their own app code from a separate CDN still load');
  await testRecoveryAndRetryBound();
  console.log('ok - confirmed player recovery excludes one tab and retries one frame once');
  await testSyntheticAndNonPlayerRejection();
  console.log('ok - synthetic, non-player, and same-party failures are rejected');
  await testSecurityAndFingerprintTargetsNeverEscalate();
  console.log('ok - security, grabber, and fingerprint targets never enter stage two');
  await testRejectedReloadRollsBackExclusion();
  console.log('ok - rejected frame reload rolls back the temporary tab exclusion');
  await testTrustedIntentGateAndStaleness();
  console.log('ok - generic recovery requires fresh trusted player intent');
  await testNavigationEpochCancelsInFlightRecovery();
  console.log('ok - navigation epoch cancels an in-flight old-frame recovery');
  await testRestartRehydrationAndCaps();
  console.log('ok - restart lifecycle cleanup and exclusion caps hold');
  await testDeadlockReportGrantsNothingAlone();
  console.log('ok - a deadlock report grants nothing without an observed block');
  await testFirstPartyAppHostsAreExcludedUpFront();
  console.log('ok - first-party app hosts are excluded before any block is needed');
  testRegistrationAndBridgeBounds();
  console.log('ok - observer, isolated bridge, rate, and permission bounds hold');
  await testSilentBreakageIsExplained();
  await testNoticeNeedsSmartsOwnBlock();
  console.log('ok - a page the shield broke is explained, and trust cannot be aimed elsewhere');
  testStalledPageDetection();
  console.log('ok - only the broken-page shapes ask, and the notice is owned and non-modal');
  console.log('\n14 Smart Script Shield recovery test groups passed.');
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});

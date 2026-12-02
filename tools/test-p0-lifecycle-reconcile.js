'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const bg = fs.readFileSync(path.resolve(__dirname, '..', 'background.js'), 'utf8');

// P0.1: refreshExtensionState must keep __refreshExtensionStateQueued in sync for browser harnesses
// while coalescing and chaining queued transitions onto __refreshExtensionStateWork so callers
// awaiting master-off (enabled: false) do not resolve before removeWardenOneDynamicRules completes.
assert.equal(
  /\blet\s+__refreshExtensionStateQueued\s*=\s*false\b/.test(bg),
  true,
  '__refreshExtensionStateQueued flag must remain defined for browser regression harnesses'
);
const inFlightIdx = bg.indexOf('if (__refreshExtensionStateInFlightKey)');
assert.ok(inFlightIdx > 0, 'refreshExtensionState in-flight guard must exist');
const inFlightBlock = bg.slice(inFlightIdx, inFlightIdx + 900);
assert.match(
  inFlightBlock,
  /__refreshExtensionStateQueuedWork\s*=\s*Promise\.resolve\(pending\)\.then\(runQueued,\s*runQueued\)/,
  'refreshExtensionState must coalesce queued transitions into a single chained promise that still runs after rejection'
);
assert.match(
  inFlightBlock,
  /__refreshExtensionStateQueuedUpdateTabs\s*=\s*__refreshExtensionStateQueuedUpdateTabs\s*\|\|\s*updateOpenTabs\s*!==\s*false/,
  'queued transitions must preserve updateOpenTabs=true if any queued caller requested it'
);

// P0.2: clean reconcile must clear the 30-second fallback alarm only when no further refresh is queued or scheduled.
assert.ok(
  bg.includes("if (!__refreshExtensionStateQueuedWork && !__refreshExtensionStateTimer) {\n            try { await chrome.alarms.clear('wardenone-reconcile'); } catch (_) {}\n          }"),
  'clean reconcile must clear wardenone-reconcile only when no follow-up refresh is pending'
);

// P0.3: AdGuard filter_3_Spyware cap must accommodate >16 MiB upstream list size.
const spywareMatch = bg.match(/'https:\/\/raw\.githubusercontent\.com\/AdguardTeam\/FiltersRegistry\/master\/filters\/filter_3_Spyware\/filter\.txt'\s*:\s*(\d+)\s*\*\s*1024\s*\*\s*1024/);
assert.ok(spywareMatch, 'AdGuard filter_3_Spyware must have a reviewed byte cap');
assert.ok(Number(spywareMatch[1]) >= 24, 'AdGuard filter_3_Spyware cap must be at least 24 MiB');

// P2.3: settleAdOverlapCandidates must respect host-level optionRuleBuckets (e.g. $3p rules) without demoting
// path-scoped shared-host rules or dedicated security entries.
const vm = require('node:vm');
const settleStart = bg.indexOf('function settleAdOverlapCandidates(');
const settleEnd = bg.indexOf('\nfunction remoteListSourceKind(');
assert.ok(settleStart > 0 && settleEnd > settleStart, 'settleAdOverlapCandidates must be extractable');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(bg.slice(settleStart, settleEnd), ctx);
const buckets = { security: new Set(['real-malware.example']), tracker: new Set(), adshield: new Set() };
const optionBuckets = {
  tracker: [
    { action: { type: 'block' }, condition: { requestDomains: ['idot.cz'], domainType: 'thirdParty' } },
    { action: { type: 'block' }, condition: { urlFilter: '||google.com/ads/track.js', domainType: 'thirdParty' } },
    { action: { type: 'allow' }, condition: { requestDomains: ['allow-only.example'] } },
  ],
  adshield: [
    { action: { type: 'block' }, condition: { urlFilter: '||fundingchoicesmessages.google.com^', domainType: 'thirdParty' } },
  ],
};
ctx.settleAdOverlapCandidates(
  new Set(['real-malware.example', 'idot.cz', 'fundingchoicesmessages.google.com', 'evil.google.com', 'allow-only.example']),
  buckets,
  new Set(),
  optionBuckets
);
assert.equal(buckets.security.has('real-malware.example'), true, 'dedicated security entry stays in security');
assert.equal(buckets.tracker.has('idot.cz'), true, 'host-level $3p tracker rule demotes oisd overlap to tracker');
assert.equal(buckets.security.has('idot.cz'), false, 'idot.cz must not be promoted to first-party security');
assert.equal(buckets.tracker.has('fundingchoicesmessages.google.com'), true, 'host-level $3p adshield rule demotes oisd overlap to tracker');
assert.equal(buckets.security.has('evil.google.com'), true, 'path-scoped google.com/ads/ rule must NOT demote unrelated subdomains from security');
assert.equal(buckets.security.has('allow-only.example'), true, 'non-block rules must NOT demote security entries');

// Behavioral P0.1 / P0.2 tests: run the shipped refreshExtensionState orchestrator and
// refreshBlocklistRuleset in a VM to verify queue flag synchronization, rejected work
// recovery, and that master-off does not resolve before removeWardenOneDynamicRules finishes.
function between(source, startMark, endMark, what) {
  const a = source.indexOf(startMark);
  assert.ok(a >= 0, 'cannot find start of ' + what);
  const b = source.indexOf(endMark, a + startMark.length);
  assert.ok(b > a, 'cannot find end of ' + what);
  return source.slice(a, b);
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flushTurns = (n = 8) => (async () => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
})();

const CONFIG_CACHE = between(bg, 'let __cfgCache = null;', '\n/* These stores are derived from sites visited', 'config cache');
const BLOCKLIST_RULESET = between(bg, 'let __blocklistRulesetStateKey = \'\';', '\nconst ALL_COOKIES_BACKUP_KEY = ', 'refreshBlocklistRuleset');
const ORCHESTRATOR = between(bg, 'const RECONCILE_DEGRADED_KEY = ', '\nfunction searchAiCleanupActive', 'reconciler');
const RUN_CALLS = [...ORCHESTRATOR.matchAll(/run\('([A-Za-z]+)', \((?:submitRules)?\) => ([A-Za-z]+)\(/g)]
  .map((m) => ({ name: m[1], fn: m[2] }));

function createReconcileHarness({
  initialConfig,
  onBlocklistRuleset,
  onRemoveDynamicRules,
  onPrivacyHeaders,
  onPendingWrite,
  failDegradedWrite,
} = {}) {
  let currentConfig = Object.assign({}, initialConfig || { enabled: true });
  const sessionStore = {};
  const alarms = new Map();
  const events = [];
  const session = {
    get(key, cb) {
      const out = {};
      const keys = key === null ? Object.keys(sessionStore) : (Array.isArray(key) ? key : [key]);
      for (const k of keys) if (sessionStore[k] !== undefined) out[k] = JSON.parse(JSON.stringify(sessionStore[k]));
      if (typeof cb === 'function') { cb(out); return undefined; }
      return Promise.resolve(out);
    },
    set(obj, cb) {
      if (onPendingWrite && Object.prototype.hasOwnProperty.call(obj, 'wardenone_reconcile_pending')) {
        return onPendingWrite(obj);
      }
      if (failDegradedWrite && Object.prototype.hasOwnProperty.call(obj, 'wardenone_reconcile_degraded')) {
        if (cb) { cb(); return undefined; }
        return Promise.reject(new Error('session degraded write failed'));
      }
      for (const k of Object.keys(obj)) sessionStore[k] = JSON.parse(JSON.stringify(obj[k]));
      if (cb) cb();
      return Promise.resolve();
    },
    remove(keys, cb) {
      for (const k of (Array.isArray(keys) ? keys : [keys])) delete sessionStore[k];
      if (cb) cb();
      return Promise.resolve();
    },
  };

  const ctx = {
    console: { warn() {}, log() {} },
    Promise, Object, Array, String, Number, JSON, Date, Math, Set, Map, setTimeout, clearTimeout,
    chrome: {
      alarms: {
        create(name, details) { alarms.set(name, details); return Promise.resolve(); },
        clear(name) { alarms.delete(name); events.push('alarm:clear:' + name); return Promise.resolve(true); },
      },
      runtime: { lastError: null, getURL: (p) => 'chrome-extension://test/' + p },
      declarativeNetRequest: {
        getSessionRules: async () => [],
        updateEnabledRulesets: async (change) => { events.push('dnr:rulesets:' + (change.enableRulesetIds || []).length); },
      },
      storage: {
        local: {
          get(key, cb) {
            setTimeout(() => { cb({ wardenone_config: JSON.parse(JSON.stringify(currentConfig)) }); }, 0);
          },
        },
        session,
      },
    },
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    sessionArea: () => session,
    activeAllowlist: (cfg) => (cfg && cfg.allowlist) || [],
    disabledListSources: (cfg) => (cfg && cfg.disabledListSources) || [],
    locationExemptHosts: (cfg) => (cfg && cfg.allowlist) || [],
    scheduleSitePauseExpiry: () => {},
    eyeShieldThemingActive: () => false,
    resourceSaverScriptFiles: () => [],
    eyeShieldPreloadFile: () => '',
    eyeShieldRegistrationScope: () => ({ matches: ['<all_urls>'], excludeMatches: [] }),
    eyeShieldUsesBootstrap: () => false,
    eyeShieldActiveProfileHosts: () => [],
    consentRejectActive: () => false,
    searchSponsoredCleanupActive: () => false,
    youtubeAdCompatibilityInitiators: () => [],
    getDynamicRulesInBand: async () => [],
    writeDynamicRules: async () => {},
    writeSessionRules: async () => {},
    STATIC_RULESET_ACTIVE: {},
    ADSHIELD_STATIC_RULESET_ID: 'adshield',
    SPOTIFY_MEDIA_RULESET_ID: 'spotify',
    TRACKERS_STATIC_RULESET_ID: 'trackers',
    EASYPRIVACY_STATIC_RULESET_ID: 'easyprivacy',
    EASYPRIVACY_GENERAL_STATIC_RULESET_ID: 'easyprivacy_general',
    BADGER_STATIC_RULESET_ID: 'badger',
    CNAME_STATIC_RULESET_ID: 'cname',
    UBO_FILTERS_STATIC_RULESET_ID: 'ubo',
    PRIVACY_FILTERS_STATIC_RULESET_ID: 'privacy',
    BADWARE_FILTERS_STATIC_RULESET_ID: 'badware',
    applyLearnedRules: async () => ({ ok: true }),
    applyTrackerLearnerRules: async () => true,
    removeWardenOneDynamicRules: async () => {
      events.push('removeWardenOneDynamicRules:start');
      if (onRemoveDynamicRules) await onRemoveDynamicRules();
      events.push('removeWardenOneDynamicRules:done');
    },
    __grabberFeedReady: true,
    __userBandsAppliedFor: null,
    userFilterBandStep: async () => true,
    firewallBandStep: async () => true,
    userBlocklistBandStep: async () => true,
  };

  for (const { fn } of RUN_CALLS) {
    if (fn === 'refreshBlocklistRuleset') continue;
    ctx[fn] = (...args) => {
      if (fn === 'reconcilePrivacySignalsInjection' && onPrivacyHeaders) return onPrivacyHeaders(...args);
      return Promise.resolve(true);
    };
  }
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(
    CONFIG_CACHE + '\n' + BLOCKLIST_RULESET + '\n' + ORCHESTRATOR
    + '\nglobalThis.__origRefreshBlocklistRuleset = refreshBlocklistRuleset;'
    + '\nglobalThis.api = {'
    + '  refreshExtensionState,'
    + '  publishConfig: (next) => { __cfgCacheSet(next); },'
    + '  setBlocklistOverride: (fn) => { refreshBlocklistRuleset = fn; },'
    + '  setDegradedOverride: (fn) => { noteReconcileDegraded = fn; },'
    + '  origBlocklistRuleset: () => __origRefreshBlocklistRuleset,'
    + '  state: () => ({'
    + '    lastKey: __refreshExtensionStateLastKey,'
    + '    inFlightKey: __refreshExtensionStateInFlightKey,'
    + '    work: __refreshExtensionStateWork,'
    + '    queued: __refreshExtensionStateQueued,'
    + '    queuedWork: __refreshExtensionStateQueuedWork,'
    + '    queuedUpdateTabs: __refreshExtensionStateQueuedUpdateTabs,'
    + '  }),'
    + '};',
    ctx
  );

  if (onBlocklistRuleset) {
    const orig = ctx.api.origBlocklistRuleset();
    ctx.api.setBlocklistOverride((cfg) => onBlocklistRuleset(cfg, orig));
  }

  return {
    api: ctx.api,
    alarms,
    events,
    setConfig(next) {
      currentConfig = Object.assign({}, next);
      ctx.api.publishConfig(currentConfig);
    },
    setFailureModes({ pendingWrite, degraded }) {
      onPendingWrite = pendingWrite || null;
      failDegradedWrite = !!degraded;
    },
  };
}

(async () => {
  // 1. Overlapping master-on -> master-off transition:
  //    - __refreshExtensionStateQueued flips true while queued and resets false when queued run begins
  //    - coalesced queued calls preserve updateOpenTabs=true
  //    - master-off promise does NOT resolve before removeWardenOneDynamicRules() completes
  //    - wardenone-reconcile alarm is cleared only after the queued master-off finishes
  {
    const masterOnGate = deferred();
    const removeRulesGate = deferred();
    const privacyUpdateTabsCalls = [];
    let onCallCount = 0;

    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onPrivacyHeaders: (_enabled, _cfg, updateOpenTabs) => {
        privacyUpdateTabsCalls.push(updateOpenTabs);
        return Promise.resolve(true);
      },
      onBlocklistRuleset: async (cfg, orig) => {
        if (cfg.enabled !== false) {
          onCallCount++;
          h.events.push('master-on:blocklist:start');
          await masterOnGate.promise;
          const res = await orig(cfg);
          h.events.push('master-on:blocklist:done');
          return res;
        }
        h.events.push('master-off:blocklist:start');
        const res = await orig(cfg);
        h.events.push('master-off:blocklist:done');
        return res;
      },
      onRemoveDynamicRules: () => removeRulesGate.promise,
    });

    h.alarms.set('wardenone-reconcile', { delayInMinutes: 0.5 });

    const p1 = h.api.refreshExtensionState(false);
    await flushTurns();
    assert.equal(onCallCount, 1, 'master-on reconcile started');
    assert.equal(h.api.state().queued, false, 'queued flag is false while only master-on is in flight');
    assert.equal(h.api.state().queuedWork, null, 'queuedWork is null while only master-on is in flight');

    // Same-state overlap must NOT mark queue as pending.
    const pSame = h.api.refreshExtensionState(false);
    await flushTurns();
    assert.equal(h.api.state().queued, false, 'same-state call must not set __refreshExtensionStateQueued');
    assert.equal(h.api.state().queuedWork, null, 'same-state call must not allocate __refreshExtensionStateQueuedWork');

    // Flip to master-off while master-on is still in flight.
    h.setConfig({ enabled: false });
    let masterOffSettled = false;
    const pOff1 = h.api.refreshExtensionState(false).then((res) => {
      masterOffSettled = true;
      h.events.push('master-off:promise-resolved');
      return res;
    });
    await flushTurns();
    assert.equal(h.api.state().queued, true, '__refreshExtensionStateQueued becomes true when different state is queued');
    assert.ok(h.api.state().queuedWork, '__refreshExtensionStateQueuedWork is created');
    assert.equal(h.api.state().queuedUpdateTabs, false, 'queuedUpdateTabs stays false when caller passed false');
    assert.equal(masterOffSettled, false, 'master-off promise must not resolve while master-on is in flight');

    const queuedPromiseRef = h.api.state().queuedWork;
    // Second overlapping queued caller requesting updateOpenTabs=true must coalesce and preserve true.
    const pOff2 = h.api.refreshExtensionState(true);
    await flushTurns();
    assert.equal(h.api.state().queued, true, '__refreshExtensionStateQueued remains true on coalesced overlap');
    assert.equal(h.api.state().queuedWork, queuedPromiseRef, 'coalesced overlap reuses single queued promise');
    assert.equal(h.api.state().queuedUpdateTabs, true, 'coalesced overlap preserves updateOpenTabs=true');

    // Finish master-on; queued master-off must begin, reset queued flag, and pause on dynamic rule removal.
    masterOnGate.resolve();
    await Promise.all([p1, pSame]);
    await flushTurns();

    assert.equal(h.api.state().queued, false, '__refreshExtensionStateQueued resets to false when queued processing begins');
    assert.equal(h.api.state().queuedWork, null, '__refreshExtensionStateQueuedWork resets to null when queued processing begins');
    assert.equal(h.api.state().queuedUpdateTabs, false, '__refreshExtensionStateQueuedUpdateTabs resets when queued processing begins');
    assert.ok(h.events.includes('removeWardenOneDynamicRules:start'), 'master-off invoked removeWardenOneDynamicRules');
    assert.equal(masterOffSettled, false, 'master-off must NOT report completion before removeWardenOneDynamicRules finishes');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'fallback alarm must stay armed while queued master-off is still running');
    assert.equal(privacyUpdateTabsCalls[privacyUpdateTabsCalls.length - 1], true, 'queued refresh received merged updateOpenTabs=true');

    // Now finish dynamic rule removal; master-off may finally report completion.
    removeRulesGate.resolve();
    const [resOff1, resOff2] = await Promise.all([pOff1, pOff2]);
    assert.deepEqual(Array.from(resOff1), [], 'queued master-off completed cleanly');
    assert.deepEqual(Array.from(resOff2), [], 'coalesced master-off completed cleanly');
    assert.equal(masterOffSettled, true, 'master-off resolved after dynamic rule removal finished');
    assert.equal(h.api.state().queued, false, '__refreshExtensionStateQueued stays false after completion');
    assert.equal(h.api.state().inFlightKey, '', 'inFlightKey clears after completion');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'wardenone-reconcile alarm clears after final queued refresh succeeds');

    const removeDoneIdx = h.events.indexOf('removeWardenOneDynamicRules:done');
    const resolvedIdx = h.events.indexOf('master-off:promise-resolved');
    assert.ok(removeDoneIdx > 0 && resolvedIdx > removeDoneIdx, 'removeWardenOneDynamicRules must complete before master-off resolves');
  }

  // 2. Rejected/degraded in-flight work: queued master-off still executes, resets the flag, and finishes cleanly.
  {
    const rejectGate = deferred();
    const removeRulesGate = deferred();
    let firstPass = true;

    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onBlocklistRuleset: async (cfg, orig) => {
        if (firstPass) {
          firstPass = false;
          await rejectGate.promise;
          throw new Error('simulated first-pass failure');
        }
        return orig(cfg);
      },
      onRemoveDynamicRules: () => removeRulesGate.promise,
    });

    const p1 = h.api.refreshExtensionState(false);
    await flushTurns();

    h.setConfig({ enabled: false });
    let offDone = false;
    const p2 = h.api.refreshExtensionState(false).then((res) => { offDone = true; return res; });
    await flushTurns();
    assert.equal(h.api.state().queued, true, 'queued flag set while failing pass is in flight');

    rejectGate.resolve();
    const p1Result = await p1;
    assert.ok(Array.isArray(p1Result) && p1Result.includes('blocklistRulesets'), 'first pass reported degraded component');
    await flushTurns();
    assert.equal(h.api.state().queued, false, 'queued flag reset after degraded first pass handed off to queued refresh');
    assert.equal(offDone, false, 'queued master-off still awaits dynamic rule removal after degraded first pass');

    removeRulesGate.resolve();
    assert.deepEqual(Array.from(await p2), [], 'queued master-off recovered and completed after degraded first pass');
    assert.equal(h.api.state().queued, false, 'queued flag remains false after recovery');
  }

  // 3. Hard rejection of __refreshExtensionStateWork (markReconcilePending rejects and error handler throws):
  //    Promise.resolve(pending).then(runQueued, runQueued) must still run the queued master-off refresh.
  {
    const pendingGate = deferred();
    const removeRulesGate = deferred();
    let interceptedPending = false;
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onPendingWrite: () => {
        if (!interceptedPending) {
          interceptedPending = true;
          return pendingGate.promise;
        }
        return Promise.resolve();
      },
      onRemoveDynamicRules: () => removeRulesGate.promise,
    });
    h.api.setDegradedOverride(async () => { throw new Error('degraded handler threw'); });

    const p1 = h.api.refreshExtensionState(false);
    await flushTurns();
    assert.equal(interceptedPending, true, 'first pass is paused inside markReconcilePending');

    h.setConfig({ enabled: false });
    let offSettled = false;
    const p2 = h.api.refreshExtensionState(false).then((res) => { offSettled = true; return res; });
    await flushTurns();
    assert.equal(h.api.state().queued, true, 'queued flag true before hard rejection of pending work');
    const workPromise = h.api.state().work;
    let workRejected = false;
    workPromise.catch(() => { workRejected = true; });

    // Reject markReconcilePending while noteReconcileDegraded throws, so __refreshExtensionStateWork rejects.
    pendingGate.reject(new Error('pending write hard failure'));
    await p1.catch(() => {});
    assert.equal(workRejected, true, '__refreshExtensionStateWork rejected before queued continuation ran');
    h.setFailureModes({ pendingWrite: null, degraded: false });

    await flushTurns();
    assert.equal(h.api.state().queued, false, 'queued flag resets when runQueued starts after rejected work');
    assert.equal(h.api.state().queuedWork, null, 'queuedWork clears when runQueued starts after rejected work');
    assert.equal(offSettled, false, 'queued master-off still waits for dynamic rule removal after rejected work');

    removeRulesGate.resolve();
    assert.deepEqual(Array.from(await p2), [], 'queued master-off completes cleanly after prior work rejected');
    assert.equal(h.api.state().queued, false, 'queued flag stays false after completion');
  }

  console.log('[ok] P0/P2 lifecycle reconcile, queue sync, master-off dynamic rule removal, idle alarm guard, Spyware list cap, and settleAdOverlapCandidates verified');
})().catch((error) => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});

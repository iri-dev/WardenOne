'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const bg = fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), 'background.js'), 'utf8');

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
const inFlightBlock = bg.slice(inFlightIdx, inFlightIdx + 2000);
assert.match(
  inFlightBlock,
  /__refreshExtensionStateQueuedWork\s*=\s*Promise\.resolve\(pending\)\.then\(runQueued,\s*runQueued\)/,
  'refreshExtensionState must coalesce queued transitions into a single chained promise that still runs after rejection'
);
assert.match(
  inFlightBlock,
  /__refreshExtensionStateQueuedUpdateTabs\s*=\s*__refreshExtensionStateQueuedUpdateTabs\s*\|\|\s*(?:updateOpenTabs\s*!==\s*false|wantsTabs)/,
  'queued transitions must preserve updateOpenTabs=true if any queued caller requested it'
);

// P0.2 / P1: pending marker and 30-second fallback alarm form a single generation-gated recovery contract.
assert.ok(
  bg.includes('function hasPendingReconcileWork(generation)')
  && bg.includes('await clearReconcilePending(pendingGeneration);')
  && bg.includes("try { await chrome.alarms.clear('wardenone-reconcile'); } catch (_) {}"),
  'clean reconcile must clear both pending marker and wardenone-reconcile through the generation-gated recovery contract'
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

/* A promise that never settles lets Node drain its event loop and exit 0 halfway through. Track the last
   scenario reached so a stall fails and says where. */
let finished = false;
let scenario = 'start';
process.on('exit', (code) => {
  if (!finished && code === 0) {
    console.error('lifecycle reconcile test stalled during: ' + scenario + ' (a promise never settled)');
    process.exitCode = 1;
  }
});

/* Waits for a named lifecycle checkpoint instead of a guessed number of event loop turns. It always yields
   once first, so pending promise callbacks have run before the condition is read. */
async function until(cond, label, ms = 2000) {
  const end = Date.now() + ms;
  do {
    await new Promise((r) => setImmediate(r));
    if (cond()) return;
  } while (Date.now() < end);
  assert.fail('timed out waiting for: ' + label);
}

const CONFIG_CACHE = between(bg, 'let __cfgCache = null;', '\n/* These stores are derived from sites visited', 'config cache');
const BLOCKLIST_RULESET = between(bg, 'let __blocklistRulesetStateKey = \'\';', '\nconst ALL_COOKIES_BACKUP_KEY = ', 'refreshBlocklistRuleset');
const ORCHESTRATOR = between(bg, 'const RECONCILE_DEGRADED_KEY = ', '\nfunction searchAiCleanupActive', 'reconciler');
const RUN_CALLS = [...ORCHESTRATOR.matchAll(/run\('([A-Za-z]+)', \((?:submitRules)?\) => ([A-Za-z]+)\(/g)]
  .map((m) => ({ name: m[1], fn: m[2] }));
/* Discovery must find every applier, or a reformatted run() call would silently escape the stubs and the
   assertions below. Each stub must also name a real function in the worker. */
const RUN_SITES = (ORCHESTRATOR.match(/\brun\('[A-Za-z]+',/g) || []).length;
assert.equal(RUN_CALLS.length, RUN_SITES, 'every run() applier in the reconciler is discovered (' + RUN_CALLS.length + ' of ' + RUN_SITES + ')');
assert.ok(RUN_CALLS.length >= 40, 'the reconciler still drives its full applier inventory');
const WORKER = [bg].concat([...bg.matchAll(/^\s*importScripts\('([^']+)'\);/gm)]
  .map((m) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), m[1]), 'utf8'))).join('\n');
/* One owner for recovery cleanup: the alarm is cleared only inside clearReconcilePending's serialized step,
   after its last pending-work check. A second clear elsewhere races the scheduler across its own awaits. */
const ALARM_CLEARS = [...WORKER.matchAll(/chrome\.alarms\.clear\(\s*['"]wardenone-reconcile['"]/g)].length;
assert.equal(ALARM_CLEARS, 1, 'the worker clears the recovery alarm in exactly one place (found ' + ALARM_CLEARS + ')');
const CLEAR_FN = between(ORCHESTRATOR, 'function clearReconcilePending(', '\n}\n', 'clearReconcilePending');
assert.ok(/chrome\.alarms\.clear\('wardenone-reconcile'\)/.test(CLEAR_FN), 'and that place is clearReconcilePending');
for (const { fn } of RUN_CALLS) {
  assert.ok(new RegExp('(?:^|\\n)\\s*(?:async\\s+)?function\\s+' + fn + '\\s*\\(|(?:^|\\n)\\s*(?:const|let|var)\\s+' + fn + '\\s*=').test(WORKER),
    'applier ' + fn + ' is defined in the worker');
}

function createReconcileHarness({
  initialConfig,
  sharedSessionStore,
  onBlocklistRuleset,
  onRemoveDynamicRules,
  onPrivacyHeaders,
  onPendingWrite,
  onPendingRemove,
  failDegradedWrite,
} = {}) {
  let currentConfig = Object.assign({}, initialConfig || { enabled: true });
  const sessionStore = sharedSessionStore || {};
  const alarms = new Map();
  const events = [];
  const applierCalls = [];
  /* Timers of 100 ms or more (the 150 ms scheduler, the batch deadline) wait for the test to fire them. */
  const manualTimers = [];
  const fakeSetTimeout = (fn, ms, ...args) => {
    if (Number(ms) >= 100) {
      const id = { manualTimer: true };
      manualTimers.push({ id, fn, ms: Number(ms), args });
      return id;
    }
    return setTimeout(fn, ms, ...args);
  };
  const fakeClearTimeout = (id) => {
    const i = manualTimers.findIndex((t) => t.id === id);
    if (i >= 0) manualTimers.splice(i, 1);
    else clearTimeout(id);
  };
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
        return onPendingWrite(obj, () => {
          for (const k of Object.keys(obj)) sessionStore[k] = JSON.parse(JSON.stringify(obj[k]));
          if (cb) cb();
        });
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
      const list = Array.isArray(keys) ? keys : [keys];
      if (onPendingRemove && list.includes('wardenone_reconcile_pending')) {
        return onPendingRemove(list, () => {
          for (const k of list) delete sessionStore[k];
          if (cb) cb();
        });
      }
      for (const k of list) delete sessionStore[k];
      if (cb) cb();
      return Promise.resolve();
    },
  };

  const ctx = {
    console: { warn() {}, log() {} },
    Promise, Object, Array, String, Number, JSON, Date, Math, Set, Map, setTimeout: fakeSetTimeout, clearTimeout: fakeClearTimeout,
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
      applierCalls.push({ fn, args });
      if (fn === 'reconcilePrivacySignalsInjection' && onPrivacyHeaders) return onPrivacyHeaders(...args);
      return Promise.resolve(true);
    };
  }
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(
    CONFIG_CACHE + '\n' + BLOCKLIST_RULESET + '\n' + ORCHESTRATOR
    /* Count config reads (each caller's decision point) and keep every reconcile promise, including the ones
       the reconciler starts itself, so tests can wait for the real checkpoints. */
    + '\nvar __configReads = 0; const __origLocalGet = localGet;'
    + '\nlocalGet = function () { return __origLocalGet.apply(this, arguments).then((v) => { __configReads++; return v; }); };'
    + '\nvar __refreshCalls = []; const __origRefresh = refreshExtensionState;'
    + '\nrefreshExtensionState = function () { const p = __origRefresh.apply(this, arguments); __refreshCalls.push(Promise.resolve(p)); return p; };'
    + '\nglobalThis.__origRefreshBlocklistRuleset = refreshBlocklistRuleset;'
    + '\nglobalThis.api = {'
    + '  refreshExtensionState,'
    + '  scheduleExtensionStateRefresh,'
    + '  retryDegradedReconcileOnWake,'
    + '  publishConfig: (next) => { __cfgCacheSet(next); },'
    + '  setBlocklistOverride: (fn) => { refreshBlocklistRuleset = fn; },'
    + '  setDegradedOverride: (fn) => { noteReconcileDegraded = fn; },'
    + '  pendingOps: () => __reconcilePendingOps,'
    + '  origBlocklistRuleset: () => __origRefreshBlocklistRuleset,'
    + '  state: () => ({'
    + '    lastKey: __refreshExtensionStateLastKey,'
    + '    inFlightKey: __refreshExtensionStateInFlightKey,'
    + '    work: __refreshExtensionStateWork,'
    + '    queued: __refreshExtensionStateQueued,'
    + '    queuedWork: __refreshExtensionStateQueuedWork,'
    + '    queuedUpdateTabs: __refreshExtensionStateQueuedUpdateTabs,'
    + '    pendingGeneration: __refreshExtensionStatePendingGeneration,'
    + '  }),'
    + '};',
    ctx
  );

  if (onBlocklistRuleset) {
    const orig = ctx.api.origBlocklistRuleset();
    ctx.api.setBlocklistOverride((cfg) => onBlocklistRuleset(cfg, orig));
  }

  const marker = () => sessionStore.wardenone_reconcile_pending;
  return {
    api: ctx.api,
    alarms,
    events,
    sessionStore,
    applierCalls,
    marker,
    reads: () => ctx.__configReads,
    until,
    pendingTimers: (ms) => manualTimers.filter((t) => t.ms === ms).length,
    /* Fires the timers of that delay that are due now, as the browser would once it elapsed. */
    fireTimers(ms) {
      const due = manualTimers.filter((t) => t.ms === ms);
      for (const t of due) manualTimers.splice(manualTimers.indexOf(t), 1);
      for (const t of due) t.fn(...t.args);
      return due.length;
    },
    /* Settles once every reconcile call has finished and no new one started meanwhile, with the marker
       queue drained. This is the checkpoint "the reconciler has nothing left to do". */
    async idle() {
      for (;;) {
        const seen = ctx.__refreshCalls.length;
        await Promise.allSettled(ctx.__refreshCalls);
        await ctx.api.pendingOps().catch(() => {});
        await new Promise((r) => setImmediate(r));
        if (ctx.__refreshCalls.length === seen) return;
      }
    },
    setConfig(next) {
      currentConfig = Object.assign({}, next);
      ctx.api.publishConfig(currentConfig);
    },
    setFailureModes({ pendingWrite, pendingRemove, degraded }) {
      onPendingWrite = pendingWrite || null;
      onPendingRemove = pendingRemove || null;
      failDegradedWrite = !!degraded;
    },
  };
}

(async () => {
  scenario = '1';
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

    const p1 = h.api.refreshExtensionState(false);
    await until(() => onCallCount === 1, 'master-on reaching its blocklist step');
    assert.equal(onCallCount, 1, 'master-on reconcile started');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'a direct refresh arms the recovery alarm with its marker');
    assert.equal(h.api.state().queued, false, 'queued flag is false while only master-on is in flight');
    assert.equal(h.api.state().queuedWork, null, 'queuedWork is null while only master-on is in flight');

    // Same-state overlap must NOT mark queue as pending.
    const pSame = h.api.refreshExtensionState(false);
    await until(() => h.reads() >= 2, 'the same-state caller reading config and deciding');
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
    await until(() => h.reads() >= 3, 'the master-off caller reading config and deciding');
    assert.equal(h.api.state().queued, true, '__refreshExtensionStateQueued becomes true when different state is queued');
    assert.ok(h.api.state().queuedWork, '__refreshExtensionStateQueuedWork is created');
    assert.equal(h.api.state().queuedUpdateTabs, false, 'queuedUpdateTabs stays false when caller passed false');
    assert.equal(masterOffSettled, false, 'master-off promise must not resolve while master-on is in flight');

    const queuedPromiseRef = h.api.state().queuedWork;
    // Second overlapping queued caller requesting updateOpenTabs=true must coalesce and preserve true.
    const pOff2 = h.api.refreshExtensionState(true);
    await until(() => h.reads() >= 4, 'the second master-off caller reading config and deciding');
    assert.equal(h.api.state().queued, true, '__refreshExtensionStateQueued remains true on coalesced overlap');
    assert.equal(h.api.state().queuedWork, queuedPromiseRef, 'coalesced overlap reuses single queued promise');
    assert.equal(h.api.state().queuedUpdateTabs, true, 'coalesced overlap preserves updateOpenTabs=true');

    // Finish master-on; queued master-off must begin, reset queued flag, and pause on dynamic rule removal.
    masterOnGate.resolve();
    await Promise.all([p1, pSame]);
    await until(() => h.events.includes('removeWardenOneDynamicRules:start'), 'the queued master-off reaching dynamic rule removal');

    assert.equal(h.api.state().queued, false, '__refreshExtensionStateQueued resets to false when queued processing begins');
    assert.equal(h.api.state().queuedWork, null, '__refreshExtensionStateQueuedWork resets to null when queued processing begins');
    assert.equal(h.api.state().queuedUpdateTabs, false, '__refreshExtensionStateQueuedUpdateTabs resets when queued processing begins');
    assert.ok(h.events.includes('removeWardenOneDynamicRules:start'), 'master-off invoked removeWardenOneDynamicRules');
    const privacyCallsDuringRemoval = privacyUpdateTabsCalls.length;
    assert.equal(masterOffSettled, false, 'master-off must NOT report completion before removeWardenOneDynamicRules finishes');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'fallback alarm must stay armed while queued master-off is still running');

    // Now finish dynamic rule removal; master-off may finally report completion.
    removeRulesGate.resolve();
    const [resOff1, resOff2] = await Promise.all([pOff1, pOff2]);
    /* Switching off removes the list rules before the other appliers run, so the tab push follows the removal. */
    assert.ok(privacyUpdateTabsCalls.length > privacyCallsDuringRemoval, 'switching off holds the other appliers until the list rules are gone');
    assert.equal(privacyUpdateTabsCalls[privacyUpdateTabsCalls.length - 1], true, 'queued refresh received merged updateOpenTabs=true');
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

  scenario = '2';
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
    await until(() => !firstPass, 'the first pass reaching its blocklist step');

    h.setConfig({ enabled: false });
    let offDone = false;
    const p2 = h.api.refreshExtensionState(false).then((res) => { offDone = true; return res; });
    await until(() => h.reads() >= 2, 'the master-off caller reading config and deciding');
    assert.equal(h.api.state().queued, true, 'queued flag set while failing pass is in flight');

    rejectGate.resolve();
    const p1Result = await p1;
    assert.ok(Array.isArray(p1Result) && p1Result.includes('blocklistRulesets'), 'first pass reported degraded component');
    await until(() => h.events.includes('removeWardenOneDynamicRules:start'), 'the queued master-off reaching dynamic rule removal');
    assert.equal(h.api.state().queued, false, 'queued flag reset after degraded first pass handed off to queued refresh');
    assert.equal(offDone, false, 'queued master-off still awaits dynamic rule removal after degraded first pass');

    removeRulesGate.resolve();
    assert.deepEqual(Array.from(await p2), [], 'queued master-off recovered and completed after degraded first pass');
    assert.equal(h.api.state().queued, false, 'queued flag remains false after recovery');
  }

  scenario = '3';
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
    await until(() => interceptedPending, 'the first pass reaching its marker write');
    assert.equal(interceptedPending, true, 'first pass is paused inside markReconcilePending');

    h.setConfig({ enabled: false });
    let offSettled = false;
    const p2 = h.api.refreshExtensionState(false).then((res) => { offSettled = true; return res; });
    await until(() => h.reads() >= 2, 'the master-off caller reading config and deciding');
    assert.equal(h.api.state().queued, true, 'queued flag true before hard rejection of pending work');
    const workPromise = h.api.state().work;
    let workRejected = false;
    workPromise.catch(() => { workRejected = true; });

    // Reject markReconcilePending while noteReconcileDegraded throws, so __refreshExtensionStateWork rejects.
    pendingGate.reject(new Error('pending write hard failure'));
    await p1.catch(() => {});
    assert.equal(workRejected, true, '__refreshExtensionStateWork rejected before queued continuation ran');
    h.setFailureModes({ pendingWrite: null, degraded: false });

    await until(() => h.events.includes('removeWardenOneDynamicRules:start'), 'the queued master-off reaching dynamic rule removal');
    assert.equal(h.api.state().queued, false, 'queued flag resets when runQueued starts after rejected work');
    assert.equal(h.api.state().queuedWork, null, 'queuedWork clears when runQueued starts after rejected work');
    assert.equal(offSettled, false, 'queued master-off still waits for dynamic rule removal after rejected work');

    removeRulesGate.resolve();
    assert.deepEqual(Array.from(await p2), [], 'queued master-off completes cleanly after prior work rejected');
    assert.equal(h.api.state().queued, false, 'queued flag stays false after completion');
  }

  scenario = '4';
  // 4. P1 reconcile recovery contract:
  //    - Reconcile A completing while B is queued must NOT delete wardenone_reconcile_pending or clear the alarm,
  //      even if B has not yet persisted its own marker (simulated by blocking B's marker write).
  //    - A cold worker sharing session storage detects the surviving marker and schedules recovery.
  {
    const aGate = deferred();
    const bWriteGate = deferred();
    let pendingWrites = 0;
    let aStarted = false;
    const sharedSessionStore = {};
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      sharedSessionStore,
      onBlocklistRuleset: async (cfg, orig) => {
        if (cfg.enabled !== false) { aStarted = true; await aGate.promise; }
        return orig(cfg);
      },
      onPendingWrite: (_obj, commit) => {
        pendingWrites++;
        if (pendingWrites === 1) {
          commit();
          return Promise.resolve();
        }
        return bWriteGate.promise.then(() => { commit(); });
      },
    });
    const pA = h.api.refreshExtensionState(false);
    await until(() => aStarted, 'A reaching its blocklist step');
    assert.ok(sharedSessionStore.wardenone_reconcile_pending, 'A persisted pending marker before running');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'A armed the recovery alarm with its marker');
    const aGen = sharedSessionStore.wardenone_reconcile_pending.generation;

    // Queue B while A is in flight; B's marker write is intentionally stalled to model worker death before B persists.
    h.setConfig({ enabled: false });
    const pB = h.api.refreshExtensionState(false);
    await until(() => pendingWrites === 2, 'B reaching its (stalled) marker write');
    assert.equal(h.api.state().queued, true, 'B is queued behind A');

    // Complete A while B's write has still not landed, and look once the queued pass has taken over.
    aGate.resolve();
    await pA;
    await until(() => h.reads() >= 3, 'the queued pass for B reading config');

    assert.ok(
      sharedSessionStore.wardenone_reconcile_pending,
      'A completing while B is queued must keep wardenone_reconcile_pending intact'
    );
    assert.equal(
      sharedSessionStore.wardenone_reconcile_pending.generation,
      aGen,
      'A must not erase its own marker before B persists its newer generation'
    );
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'alarm must stay armed while B is pending');

    // Simulate worker termination right here: a cold worker sees the surviving marker and recovers B.
    const cold = createReconcileHarness({
      initialConfig: { enabled: false },
      sharedSessionStore: JSON.parse(JSON.stringify(sharedSessionStore)),
    });
    const recovered = await cold.api.retryDegradedReconcileOnWake();
    assert.equal(recovered, true, 'cold worker must detect surviving pending marker and schedule recovery');
    assert.equal(cold.alarms.has('wardenone-reconcile'), true, 'the cold wake arms its own recovery alarm');
    assert.equal(cold.pendingTimers(150), 1, 'and schedules the refresh');
    cold.fireTimers(150);
    await cold.idle();
    assert.equal(Boolean(cold.sessionStore.wardenone_reconcile_pending), false, 'cold worker clears pending marker after recovery');
    assert.equal(cold.alarms.has('wardenone-reconcile'), false, 'cold worker clears alarm after recovery');

    // Unblock B in the original worker and confirm final cleanup clears both marker and alarm.
    bWriteGate.resolve();
    assert.deepEqual(Array.from(await pB), [], 'B completes cleanly once unblocked');
    assert.equal(Boolean(sharedSessionStore.wardenone_reconcile_pending), false, 'final B clears pending marker');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'final B clears recovery alarm');
  }

  scenario = '5';
  // 5. Scheduled refresh overlapping A, then reverting to A's state (no-op early-out):
  //    - A keeps marker + alarm while the 150ms timer is pending
  //    - the scheduled refresh clears both marker + alarm even when stateKey === lastKey
  {
    const aGate = deferred();
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onBlocklistRuleset: async (cfg, orig) => {
        await aGate.promise;
        return orig(cfg);
      },
    });
    const pA = h.api.refreshExtensionState(false);
    await until(() => h.reads() >= 1 && h.api.state().inFlightKey !== '', 'A starting its pass');
    h.api.scheduleExtensionStateRefresh();
    assert.equal(h.pendingTimers(150), 1, 'the scheduled refresh is waiting on its timer');

    aGate.resolve();
    await pA;
    await h.api.pendingOps();
    assert.ok(h.sessionStore.wardenone_reconcile_pending, 'A must not clear marker while scheduled timer is pending');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'A must not clear alarm while scheduled timer is pending');

    h.fireTimers(150);
    await h.idle();
    assert.equal(Boolean(h.sessionStore.wardenone_reconcile_pending), false, 'no-op scheduled refresh clears pending marker once latest state is confirmed');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'no-op scheduled refresh clears alarm once latest state is confirmed');
  }

  scenario = '6';
  // 6. Race during clearReconcilePending: new request arrives while session.remove is in flight.
  //    clearReconcilePending must restore the pending marker and leave the alarm armed.
  {
    const removeGate = deferred();
    let interceptedRemove = false;
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onPendingRemove: (_keys, commit) => {
        if (!interceptedRemove) {
          interceptedRemove = true;
          return removeGate.promise.then(() => { commit(); });
        }
        commit();
        return Promise.resolve();
      },
    });
    const pA = h.api.refreshExtensionState(false);
    await until(() => interceptedRemove, 'A reaching its marker removal');
    assert.equal(interceptedRemove, true, 'clearReconcilePending paused inside session.remove');

    // New scheduled refresh arrives mid-remove.
    h.api.scheduleExtensionStateRefresh();
    removeGate.resolve();
    await pA;
    await h.api.pendingOps();

    assert.ok(h.sessionStore.wardenone_reconcile_pending, 'marker must be restored when a newer refresh arrives mid-remove');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'alarm must stay armed when a newer refresh arrives mid-remove');

    h.fireTimers(150);
    await h.idle();
    assert.equal(Boolean(h.sessionStore.wardenone_reconcile_pending), false, 'subsequent scheduled refresh clears restored marker');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'subsequent scheduled refresh clears alarm');
  }

  scenario = '7';
  // 7. A settings change that reaches refreshExtensionState directly (never through the scheduler):
  //    marker and alarm are armed together before any applier runs, a failed marker write still
  //    leaves the alarm, and a queued B re-arms the alarm even if it was lost after A started.
  {
    const aGate = deferred();
    const bGate = deferred();
    let alarmAtApply = null;
    let markerAtApply = null;
    let writes = 0;
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onBlocklistRuleset: async (cfg, orig) => {
        if (cfg.enabled !== false) {
          alarmAtApply = h.alarms.has('wardenone-reconcile');
          markerAtApply = Boolean(h.sessionStore.wardenone_reconcile_pending);
          await aGate.promise;
        }
        return orig(cfg);
      },
      onRemoveDynamicRules: () => bGate.promise,
      onPendingWrite: (_obj, commit) => {
        writes++;
        commit();
        return Promise.resolve();
      },
    });
    const pA = h.api.refreshExtensionState(false);
    await until(() => alarmAtApply !== null, 'A reaching its blocklist step');
    assert.equal(alarmAtApply, true, 'alarm is armed before the first applier runs');
    assert.equal(markerAtApply, true, 'marker is written before the first applier runs');

    // Lose the alarm (browser cleared it), then queue B: B must re-arm it alongside its marker.
    h.alarms.delete('wardenone-reconcile');
    h.setConfig({ enabled: false });
    const pB = h.api.refreshExtensionState(false);
    await until(() => writes >= 2, 'queued B writing its marker');
    await h.api.pendingOps();
    assert.equal(writes >= 2, true, 'queued B wrote its own marker');
    assert.equal(h.sessionStore.wardenone_reconcile_pending.generation, h.api.state().pendingGeneration, 'marker holds the newest generation');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'queued B re-armed the recovery alarm');

    aGate.resolve();
    await pA;
    await until(() => h.events.includes('removeWardenOneDynamicRules:start'), 'the queued pass for B reaching dynamic rule removal');
    assert.ok(h.sessionStore.wardenone_reconcile_pending, 'A finishing under queued B keeps the marker');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'A finishing under queued B keeps the alarm');
    bGate.resolve();
    assert.deepEqual(Array.from(await pB), [], 'B completes cleanly');
    assert.equal(Boolean(h.sessionStore.wardenone_reconcile_pending), false, 'B clears the marker');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'B clears the alarm');
  }
  {
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onPendingWrite: () => Promise.reject(new Error('session write failed')),
    });
    h.api.setDegradedOverride(async () => ({ failed: ['reconcile'], attempts: 1 }));
    const res = await h.api.refreshExtensionState(false);
    assert.deepEqual(Array.from(res), ['reconcile'], 'failed marker write reports a degraded reconcile');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'failed marker write still leaves the recovery alarm armed');
  }

  scenario = '8-9';
  // 8-9. Rapid A, B, A transitions: the third caller must wait for the queued pass that rereads the
  //      newest config, not resolve with A's promise, and the browser must end on the last setting.
  //      Only the queued pass removes the marker (A skips it while work is queued), so holding that
  //      removal holds exactly the queued pass.
  for (const [first, second] of [[true, false], [false, true]]) {
    const label = (on) => (on ? 'on' : 'off');
    const name = label(first) + ' -> ' + label(second) + ' -> ' + label(first);
    const firstGate = deferred();
    const queuedGate = deferred();
    let queuedClearSeen = false;
    const applies = [];
    const h = createReconcileHarness({
      initialConfig: { enabled: first },
      onBlocklistRuleset: async (cfg, orig) => {
        applies.push(label(cfg.enabled !== false));
        if (applies.length === 1 && first) await firstGate.promise;
        return orig(cfg);
      },
      onRemoveDynamicRules: () => (applies.length === 1 && !first ? firstGate.promise : Promise.resolve()),
      onPendingRemove: (_keys, commit) => {
        queuedClearSeen = true;
        return queuedGate.promise.then(() => { commit(); });
      },
    });
    const resolved = new Set();
    const track = (key, p) => p.then((res) => { resolved.add(key); return res; });
    const pA = track('A', h.api.refreshExtensionState(false));
    await until(() => (first ? applies.length === 1 : h.events.includes('removeWardenOneDynamicRules:start')), name + ': A reaching its gate');
    h.setConfig({ enabled: second });
    const pB = track('B', h.api.refreshExtensionState(false));
    await until(() => h.reads() >= 2, name + ': B reading config and deciding');
    h.setConfig({ enabled: first });
    const pC = track('C', h.api.refreshExtensionState(false));
    await until(() => h.reads() >= 3, name + ': C reading config and deciding');
    assert.equal(h.api.state().queued, true, name + ': B left a queued pass');

    firstGate.resolve();
    await pA;
    await until(() => queuedClearSeen, name + ': the queued pass reaching its clear');
    assert.equal(queuedClearSeen, true, name + ': the queued pass reread config and reached its clear');
    assert.equal(resolved.has('B'), false, name + ': B waits for the queued pass');
    assert.equal(resolved.has('C'), false, name + ': C waits for the queued pass instead of returning A\'s promise');

    queuedGate.resolve();
    const results = await Promise.all([pA, pB, pC]);
    results.forEach((r, i) => assert.deepEqual(Array.from(r), [], name + ': caller ' + 'ABC'[i] + ' completes cleanly'));
    assert.deepEqual(applies, [label(first)], name + ': the transient middle state is never applied');
    assert.equal(h.api.state().lastKey.split('|')[0], first ? '1' : '0', name + ': browser state ends on the last setting');
    assert.equal(h.api.state().queued, false, name + ': no queued pass is left behind');
    assert.equal(Boolean(h.sessionStore.wardenone_reconcile_pending), false, name + ': marker cleared');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, name + ': alarm cleared');
  }

  scenario = '10';
  // 10. Same state with conflicting updateOpenTabs: a caller asking for open tabs while the running
  //     pass was started without them gets a follow-up pass that updates tabs; the reverse does not.
  {
    const aGate = deferred();
    const tabCalls = [];
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onPrivacyHeaders: (_enabled, _cfg, updateOpenTabs) => { tabCalls.push(updateOpenTabs); return Promise.resolve(true); },
      onBlocklistRuleset: async (cfg, orig) => {
        if (tabCalls.length === 1) await aGate.promise;
        return orig(cfg);
      },
    });
    let cDone = false;
    const pA = h.api.refreshExtensionState(false);
    await until(() => tabCalls.length === 1 && h.api.state().inFlightKey !== '', 'A applying');
    const pC = h.api.refreshExtensionState(true).then((res) => { cDone = true; return res; });
    await until(() => h.reads() >= 2, 'C reading config and deciding');
    assert.equal(h.api.state().queued, true, 'tab escalation on the same state queues a follow-up pass');
    aGate.resolve();
    await pA;
    assert.deepEqual(Array.from(await pC), [], 'escalated caller completes cleanly');
    assert.equal(cDone, true, 'escalated caller resolved');
    assert.deepEqual(tabCalls, [false, true], 'open tabs were updated by the follow-up pass, despite an unchanged state key');
    assert.equal(Boolean(h.sessionStore.wardenone_reconcile_pending), false, 'tab follow-up clears the marker');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'tab follow-up clears the alarm');
  }
  {
    const aGate = deferred();
    const tabCalls = [];
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onPrivacyHeaders: (_enabled, _cfg, updateOpenTabs) => { tabCalls.push(updateOpenTabs); return Promise.resolve(true); },
      onBlocklistRuleset: async (cfg, orig) => {
        if (tabCalls.length === 1) await aGate.promise;
        return orig(cfg);
      },
    });
    const pA = h.api.refreshExtensionState(true);
    await until(() => tabCalls.length === 1 && h.api.state().inFlightKey !== '', 'A applying');
    const pD = h.api.refreshExtensionState(false);
    const pE = h.api.refreshExtensionState(true);
    await until(() => h.reads() >= 3, 'D and E reading config and deciding');
    assert.equal(h.api.state().queued, false, 'same state asking for no more than the running pass joins it');
    aGate.resolve();
    await Promise.all([pA, pD, pE]);
    assert.deepEqual(tabCalls, [true], 'no extra pass when the running pass already updates tabs');
  }

  scenario = '10b';
  // 10b. B is queued but its marker write fails, so the stored marker still holds A's generation and the
  //      generation guard cannot help. The in-memory queue check is then the only thing that keeps the
  //      recovery alarm armed, and the clear must put a marker back for B.
  {
    const aGate = deferred();
    const bGate = deferred();
    const bPassWrite = deferred();
    let aStarted = false;
    let writes = 0;
    const h = createReconcileHarness({
      initialConfig: { enabled: true },
      onBlocklistRuleset: async (cfg, orig) => {
        if (cfg.enabled !== false) { aStarted = true; await aGate.promise; }
        return orig(cfg);
      },
      onRemoveDynamicRules: () => bGate.promise,
      onPendingWrite: (_obj, commit) => {
        writes++;
        if (writes === 2) return Promise.reject(new Error('session write failed for B'));
        /* B's own pass writes its marker third; holding it shows what a worker dying in the handoff leaves. */
        if (writes === 3) return bPassWrite.promise.then(() => { commit(); });
        commit();
        return Promise.resolve();
      },
    });
    const pA = h.api.refreshExtensionState(false);
    await until(() => aStarted, 'A reaching its blocklist step');
    const aGen = h.marker().generation;
    h.setConfig({ enabled: false });
    const pB = h.api.refreshExtensionState(false);
    await until(() => writes >= 2, 'B attempting its marker write');
    await h.api.pendingOps().catch(() => {});
    assert.equal(h.marker().generation, aGen, 'B\'s failed write left A\'s marker in place');

    aGate.resolve();
    await pA;
    await until(() => writes >= 3, 'B\'s own pass reaching its marker write');
    assert.ok(h.marker(), 'between A finishing and B\'s pass persisting, the store still holds a marker for a dying worker to leave behind');
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'and the alarm stays armed');
    bPassWrite.resolve();
    bGate.resolve();
    assert.deepEqual(Array.from(await pB), [], 'B completes');
    await h.idle();
    assert.equal(Boolean(h.marker()), false, 'B clears the marker');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'and the alarm');
  }

  scenario = '11';
  // 11. Every entry point arms recovery itself. Direct calls (1, 7), queued passes (7) and cold wakes (4) are
  //     covered above; here the scheduler, from a worker with nothing armed yet.
  {
    const h = createReconcileHarness({ initialConfig: { enabled: true } });
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'a fresh worker starts with no recovery alarm');
    h.api.scheduleExtensionStateRefresh();
    await h.api.pendingOps();
    assert.equal(h.alarms.has('wardenone-reconcile'), true, 'scheduling a refresh arms the recovery alarm');
    assert.ok(h.marker() && h.marker().generation === h.api.state().pendingGeneration, 'and persists a marker for its generation');
    h.fireTimers(150);
    await h.idle();
    assert.equal(Boolean(h.marker()), false, 'the scheduled refresh clears the marker once applied');
    assert.equal(h.alarms.has('wardenone-reconcile'), false, 'and the alarm');
    assert.equal(h.events.filter((e) => e === 'alarm:clear:wardenone-reconcile').length, 1, 'with a single alarm clear for the whole pass');
  }
  {
    const h = createReconcileHarness({ initialConfig: { enabled: true } });
    assert.deepEqual(Array.from(await h.api.refreshExtensionState(false)), [], 'a lone refresh applies');
    await h.idle();
    assert.equal(h.events.filter((e) => e === 'alarm:clear:wardenone-reconcile').length, 1, 'an idle completion clears the recovery alarm once, not twice');
  }

  scenario = '12';
  // 12. Master off reaches every applier with an off instruction. The appliers are stubs, so this proves the
  //     orchestrator's half: each component is called, and nothing it is handed asks it to stay on. Whether a
  //     component then honors that is its own suite's job (and the real browser jobs').
  {
    const everything = {
      sendPrivacySignals: true, clientHintProtection: true, capReferrer: true, capLeakyReferrer: true,
      trackerCacheProtection: true, blockThirdPartyCookies: true, loginCompatibility: true, forceHttps: true,
      stripTrackingParams: true, unshimLinks: true, adShield: true, antiAdblockShield: true, blockTrackers: true,
      blockCnameTrackers: true, trackerLearner: true, trackerLearnerAuto: true, blockGrabberResources: true,
      warnGrabberDomains: true, blockMalwareSites: true, blockAllCookies: true, blockFingerprintScripts: true,
      blockFraudVendorScripts: true, blockGeolocation: true, blockWebRTCLeak: true, intranetProtection: true,
      intranetNetworkRules: true, downloadReputation: true, socialWidgetGuard: true, safeSearch: true,
      googleWebResultsOnly: true,
    };
    /* What in an applier's arguments would ask it to keep something on. */
    const asksOn = (args) => {
      for (const a of args) {
        if (a === true) return 'a true flag';
        if (a && typeof a === 'object' && !Array.isArray(a)) {
          if ('enabled' in a) { if (a.enabled !== false) return 'enabled: ' + a.enabled; continue; }
          for (const [k, v] of Object.entries(a)) if (v === true) return k + ': true';
        }
      }
      return null;
    };
    const runWith = async (enabled) => {
      const h = createReconcileHarness({ initialConfig: Object.assign({ enabled }, everything) });
      assert.deepEqual(Array.from(await h.api.refreshExtensionState(false)), [], 'master ' + (enabled ? 'on' : 'off') + ' applies cleanly');
      await h.idle();
      return h;
    };
    const off = await runWith(false);
    const on = await runWith(true);
    const stubbed = RUN_CALLS.filter((c) => c.fn !== 'refreshBlocklistRuleset');
    for (const { name, fn } of stubbed) {
      const calls = off.applierCalls.filter((c) => c.fn === fn);
      assert.ok(calls.length > 0, 'master off reaches ' + name + ' (' + fn + ')');
      for (const c of calls) {
        const why = asksOn(c.args);
        assert.equal(why, null, 'master off must not ask ' + name + ' to stay on, but passed ' + why);
      }
    }
    /* The check above would pass vacuously if no applier were ever told to turn on; the on pass shows it bites. */
    const toldOn = stubbed.filter(({ fn }) => on.applierCalls.some((c) => c.fn === fn && asksOn(c.args)));
    assert.ok(toldOn.length >= 20, 'with master on, most appliers are told to turn on (' + toldOn.length + ')');
    assert.ok(off.events.includes('removeWardenOneDynamicRules:done'), 'master off removes dynamic rules');
    assert.equal(off.events.filter((e) => e.startsWith('dnr:rulesets:')).pop(), 'dnr:rulesets:0', 'master off leaves no static ruleset enabled');
    assert.notEqual(on.events.filter((e) => e.startsWith('dnr:rulesets:')).pop(), 'dnr:rulesets:0', 'while master on enables rulesets');
  }

  finished = true;
  console.log('[ok] P0/P1/P2 lifecycle reconcile, generation-gated recovery contract, queue sync, master-off dynamic rule removal, Spyware list cap, and settleAdOverlapCandidates verified');
})().catch((error) => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});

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

console.log('[ok] P0/P2 lifecycle reconcile, idle alarm guard, Spyware list cap, and settleAdOverlapCandidates verified');

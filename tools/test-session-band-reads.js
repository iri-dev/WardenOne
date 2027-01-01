/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* The cleanups that run on every page commit read only their own session rule band. A full getSessionRules
   copies every session rule on the browser's main thread (about 3 ms each, two per page), at the moment the
   page's first stylesheet requests need that thread, and Wikipedia's first paint waited on it.
   Run: node tools/test-session-band-reads.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const BG = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'background.js'), 'utf8');

let pass = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { pass++; return; }
  failures.push(name + (detail ? ' — ' + detail : ''));
}

function fn(name) {
  const at = BG.indexOf('async function ' + name + '(');
  assert(at >= 0, name + ' is not in background.js');
  let depth = 0;
  for (let i = BG.indexOf('{', at); i < BG.length; i++) {
    if (BG[i] === '{') depth++;
    else if (BG[i] === '}' && --depth === 0) return BG.slice(at, i + 1);
  }
  throw new Error('unbalanced ' + name);
}
const constant = (name) => {
  const m = new RegExp('const ' + name + ' = (\\d+);').exec(BG);
  assert(m, name + ' is not a plain number');
  return Number(m[1]);
};

const TR_BASE = constant('TRACKING_REDIRECT_FALLBACK_BASE');
const TR_SIZE = constant('TRACKING_REDIRECT_FALLBACK_BUDGET');
const IP_BASE = constant('IP_PROGRAM_ONCE_RULE_BASE');
const IP_SIZE = constant('IP_PROGRAM_ONCE_RULES_BUDGET');

function load(honorFilter) {
  const reads = [];
  const writes = [];
  const session = [
    { id: TR_BASE, condition: { tabIds: [7] } },
    { id: TR_BASE + 3, condition: { tabIds: [9] } },
    { id: IP_BASE, condition: { tabIds: [7], regexFilter: '^https?://93\\.184\\.216\\.34/a\\.exe$' } },
    { id: IP_BASE + 1, condition: { tabIds: [7], regexFilter: '^https?://93\\.184\\.216\\.34/keep\\.exe$' } },
    /* Neighbors outside both bands, on the same tab: never touched. */
    { id: TR_BASE - 1, condition: { tabIds: [7] } },
    { id: TR_BASE + TR_SIZE, condition: { tabIds: [7] } },
    { id: IP_BASE + IP_SIZE, condition: { tabIds: [7], regexFilter: 'x' } },
  ];
  const sandbox = {
    TRACKING_REDIRECT_FALLBACK_BASE: TR_BASE, TRACKING_REDIRECT_FALLBACK_BUDGET: TR_SIZE,
    IP_PROGRAM_ONCE_RULE_BASE: IP_BASE, IP_PROGRAM_ONCE_RULES_BUDGET: IP_SIZE,
    serializeSubsystem: (_name, job) => job(),
    writeSessionRules: async (change) => { writes.push(change); },
    chrome: { declarativeNetRequest: { getSessionRules: async (filter) => {
      reads.push(filter);
      return honorFilter && filter && filter.ruleIds ? session.filter((r) => filter.ruleIds.includes(r.id)) : session.slice();
    } } },
    Array, RegExp, Promise, out: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(BG.slice(BG.indexOf('function ipProgramOnceRule('), BG.indexOf('}', BG.indexOf('function ipProgramOnceRule(')) + 1)
    + ';' + fn('clearTrackingRedirectFallback') + ';' + fn('clearIpProgramOnce')
    + ';out={tr:clearTrackingRedirectFallback,ip:clearIpProgramOnce};', sandbox);
  return { api: sandbox.out, reads, writes };
}

const band = (base, size) => Array.from({ length: size }, (_, i) => base + i);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  for (const honor of [true, false]) {
    const label = honor ? '' : ' (browser ignores the filter)';
    {
      const t = load(honor);
      await t.api.tr(7);
      check('tracking redirect cleanup reads only its band' + label, t.reads.length === 1 && same(t.reads[0] && t.reads[0].ruleIds, band(TR_BASE, TR_SIZE)),
        JSON.stringify(t.reads[0]));
      check('tracking redirect cleanup removes this tab\'s fallback only' + label, t.writes.length === 1 && same(t.writes[0].removeRuleIds, [TR_BASE]),
        JSON.stringify(t.writes));
    }
    {
      const t = load(honor);
      await t.api.ip(7, 'https://93.184.216.34/keep.exe');
      check('IP program cleanup reads only its band' + label, t.reads.length === 1 && same(t.reads[0] && t.reads[0].ruleIds, band(IP_BASE, IP_SIZE)),
        JSON.stringify(t.reads[0]));
      check('IP program cleanup keeps the page that just committed' + label, t.writes.length === 1 && same(t.writes[0].removeRuleIds, [IP_BASE]),
        JSON.stringify(t.writes));
    }
    {
      const t = load(honor);
      await t.api.tr(12);
      await t.api.ip(12, 'https://example.com/');
      check('a tab with no allows writes nothing' + label, t.writes.length === 0, JSON.stringify(t.writes));
    }
  }

  /* Both cleanups are the ones wired to every top level commit. */
  const committed = BG.split('chrome.webNavigation.onCommitted.addListener(').slice(1).map((s) => s.slice(0, 300));
  check('tracking redirect cleanup still runs on commit', committed.some((s) => s.includes('clearTrackingRedirectFallback(')));
  check('IP program cleanup still runs on commit', committed.some((s) => s.includes('clearIpProgramOnce(')));

  if (failures.length) {
    console.error('session band reads: ' + failures.length + ' failed');
    for (const f of failures) console.error('  ' + f);
    process.exit(1);
  }
  console.log('session band reads: ' + pass + ' checks pass');
})().catch((e) => { console.error(e); process.exit(1); });

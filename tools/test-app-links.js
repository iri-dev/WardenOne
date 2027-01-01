/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* The server reply half of "Stop risky app links". The page half is T53 in test-anti-redirect.js. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (name) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), name), 'utf8');
const BG = read('background.js');
const from = BG.indexOf('let __appLinkBounceRuleKey = null;'), to = BG.indexOf('\n/* While automatic refusal is on', from);
assert(from > 0 && to > from, 'the rule is where the slice expects it');

(async () => {
  const writes = [];
  let refuse = false;
  const box = { APP_LINK_BOUNCE_RULE_ID: 900017, console: { warn() {} },
    activeAllowlist: (cfg) => cfg.allowlist || [], normalizeSiteHost: (host) => String(host).toLowerCase(),
    writeSessionRules: async (change) => { if (refuse) throw new Error('responseHeaders is not supported'); writes.push(JSON.parse(JSON.stringify(change))); } };
  vm.createContext(box);
  vm.runInContext(BG.slice(from, to) + '\nthis.apply = applyAppLinkBounceRule;', box);

  await box.apply(true, {});
  const rule = writes[0].addRules[0];
  assert.deepStrictEqual(writes[0].removeRuleIds, [900017], 'it replaces only its own rule');
  assert.strictEqual(rule.action.type, 'block');
  assert.deepStrictEqual(rule.condition, { resourceTypes: ['main_frame', 'sub_frame'],
    responseHeaders: [{ header: 'location', values: ['search-ms:*', 'search:*', 'ms-appinstaller:*'] }] },
  'only a page or frame whose reply bounces to one of the three schemes is refused');

  await box.apply(true, {});
  assert.strictEqual(writes.length, 1, 'an unchanged setting writes nothing');

  await box.apply(true, { allowlist: ['trusted.example'], siteOverrides: { 'apps.example': { riskyAppLinks: false }, 'paused.example': { enabled: false }, 'other.example': { adShield: false } } });
  assert.deepStrictEqual(writes[1].addRules[0].condition.excludedRequestDomains, ['trusted.example', 'apps.example', 'paused.example'],
    'allowlisted sites and sites where it is off are left alone, and no others');

  await box.apply(false, {});
  assert.deepStrictEqual(writes[2], { removeRuleIds: [900017], addRules: [] }, 'switching off removes the rule');

  refuse = true;
  assert.strictEqual(await box.apply(true, {}), false, 'a browser that cannot read replies refuses the rule quietly');
  refuse = false;
  await box.apply(true, {});
  assert.strictEqual(writes.length, 4, 'and it is tried again next time');

  assert(BG.includes("run('appLinkBounce', () => applyAppLinkBounceRule(on && cfg.riskyAppLinks !== false, cfg));"), 'the settings pass applies it');
  const refresh = BG.slice(BG.indexOf('function refreshExtensionState('));
  assert(/cfg\.riskyAppLinks !== false \? 1 : 0,/.test(refresh.slice(0, refresh.indexOf("].join('|');"))), 'the settings pass notices a change');
  const serialized = BG.slice(BG.indexOf('const SERIALIZED_STATE_APPLIERS = ['));
  assert(serialized.slice(0, serialized.indexOf('];')).includes("'applyAppLinkBounceRule'"), 'its writes are serialized');
  /* "Open anyway" in the worker. */
  const made = [];
  const open = vm.runInNewContext('(' + BG.slice(BG.indexOf('async function openBlockedLink('), BG.indexOf('\nasync function muteToastType(')) + ')',
    { URL, chrome: { tabs: { create: async (props) => { made.push(props); } } } });
  const from7 = { frameId: 0, tab: { windowId: 3, index: 4 } };
  assert.strictEqual((await open(from7, 'https://shop.example/a?b=1')).ok, true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(made)), [{ url: 'https://shop.example/a?b=1', windowId: 3, index: 5, active: true }], 'it opens beside the page, with no opener to be judged by');
  for (const bad of ['javascript:alert(1)', 'search-ms:query=x', 'chrome://settings', 'https://user:pass@shop.example/', '', 'https://shop.example/' + 'x'.repeat(2100)]) {
    assert.strictEqual((await open(from7, bad)).ok, false, 'refused: ' + bad.slice(0, 40));
  }
  assert.strictEqual((await open({ frameId: 2, tab: from7.tab }, 'https://shop.example/')).ok, false, 'a frame cannot ask');
  assert.strictEqual(made.length, 1);
  console.log('app links: bounce rule, exceptions and wiring checked');
})().catch((error) => { console.error('FAIL - ' + (error && error.stack || error)); process.exit(1); });

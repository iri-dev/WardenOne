/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* The network rules behind Twitch's second video connection. twitch-adblock.js marks a repeated request, and these
   rules must reach that request alone, carry no cookie either way, and be there only where the ad blocker runs. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const BG = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'background.js'), 'utf8');
const ENGINE = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'twitch-adblock.js'), 'utf8');
let failed = 0, passed = 0;
function check(what, ok) { if (ok) passed++; else { failed++; console.error('FAIL - ' + what); } }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const from = BG.indexOf('const TWITCH_SECOND_LINE_MARK'), to = BG.indexOf('let __headerShieldDesired', from);
  check('the rules are where the slice expects them', from > 0 && to > from);
  const ids = JSON.parse(/const TWITCH_SECOND_LINE_RULE_IDS = (\[[^\]]+\]);/.exec(BG)[1]);
  const writes = [];
  let refuse = false;
  const box = { TWITCH_SECOND_LINE_RULE_IDS: ids, console: { warn() {} }, activeAllowlist: (cfg) => cfg.allowlist || [],
    hostMatchesSite: (host, site) => host === site || host.endsWith('.' + site),
    writeSessionRules: async (change) => { if (refuse) throw new Error('refused'); writes.push(JSON.parse(JSON.stringify(change))); } };
  vm.createContext(box);
  vm.runInContext(BG.slice(from, to) + '\nthis.apply = applyTwitchSecondLineRules; this.pages = twitchSecondLinePages; this.forget = () => { __twitchSecondLineRuleKey = null; };', box);

  const every = Array.from(box.pages({}));
  refuse = true;
  check('a refused rule is reported, not thrown', (await box.apply(true, {})) === false);
  refuse = false;
  await box.apply(true, {});
  check('and asked for again the next time', writes.length === 1);
  const rules = writes[0].addRules;
  check('only their own ids are replaced', same(writes[0].removeRuleIds, ids) && same(rules.map((rule) => rule.id), ids));
  check('one rule for each page that plays Twitch', same(rules.map((rule) => rule.condition.initiatorDomains), [['www.twitch.tv'], ['player.twitch.tv'], ['m.twitch.tv']]));
  const mark = /const SECOND_LINE = '([^']+)';/.exec(ENGINE)[1];
  const hosts = /const VIDEO_HOST_RE = \/\(\?:\^\|\\\.\)\(\?:([a-z|]+)\)\\\.net\$\/i;/.exec(ENGINE)[1].split('|').map((name) => name + '.net');
  for (const { condition, action, priority } of rules) {
    const page = condition.initiatorDomains[0];
    check(page + ': only a request that ends in the engine\'s own mark', condition.urlFilter === mark + '|');
    check(page + ': only the video hosts the engine asks twice', same(condition.requestDomains, hosts) && same(condition.resourceTypes, ['xmlhttprequest']));
    check(page + ': no cookie goes out or comes back', action.type === 'modifyHeaders' && same(action.requestHeaders, [{ header: 'cookie', operation: 'remove' }])
      && action.responseHeaders.some((one) => one.header === 'set-cookie' && one.operation === 'remove'));
    check(page + ': the answer can be read by that page alone', action.responseHeaders.some((one) => one.header === 'access-control-allow-origin'
      && one.operation === 'set' && one.value === 'https://' + page));
    /* Chrome ignores header rules that do not outrank a matching allow, and the video hosts are allowed at 1900. */
    check(page + ': above the allow for video hosts, below the security rules', priority > 1900 && priority < 2000);
  }
  await box.apply(true, {});
  check('an unchanged setting writes nothing', writes.length === 1);
  await box.apply(false, {});
  check('switching off removes them', writes.length === 2 && writes[1].addRules.length === 0 && same(writes[1].removeRuleIds, ids));
  box.forget();
  await box.apply(false, {});
  check('a new worker clears what an older one may have left', writes.length === 3 && writes[2].addRules.length === 0);

  const pages = (cfg) => Array.from(box.pages(cfg));
  check('they go with the allowlist', same(pages({ allowlist: ['twitch.tv'] }), []) && same(pages({ allowlist: ['player.twitch.tv'] }), ['www.twitch.tv', 'm.twitch.tv'])
    && same(pages({ allowlist: ['example.com'] }), every));
  check('and with what is off for one site', same(pages({ siteOverrides: { 'twitch.tv': { twitchAdBlock: false } } }), [])
    && same(pages({ siteOverrides: { 'www.twitch.tv': { enabled: false } } }), ['player.twitch.tv', 'm.twitch.tv'])
    && same(pages({ siteOverrides: { 'twitch.tv': { mediaShield: false }, 'example.com': { twitchAdBlock: false } } }), every));
  await box.apply(true, { allowlist: ['www.twitch.tv', 'player.twitch.tv'] });
  check('a page keeps its own rule number', same(writes[3].addRules.map((rule) => [rule.id, rule.condition.initiatorDomains[0]]), [[ids[2], 'm.twitch.tv']]));
  const wanted = 'applyTwitchSecondLineRules(on && cfg.twitchAdBlock !== false, cfg)';
  check('and with the master switch and the Twitch switch, wherever settings are applied', BG.split(wanted).length === 3);
  check('a reset of the rules forgets their state', /function resetReconcileApplierCaches\(\) \{[^}]*__twitchSecondLineRuleKey = null;/.test(BG));
  check('they are written one after the other with the other session rules', /const SERIALIZED_STATE_APPLIERS = \[[^\]]*'applyTwitchSecondLineRules'/.test(BG));

  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();

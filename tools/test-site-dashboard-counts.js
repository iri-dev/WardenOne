/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE. */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(layoutPath(root, 'site-dashboard-shared.js'), 'utf8');
const popup = fs.readFileSync(layoutPath(root, 'popup.html'), 'utf8');
const settings = fs.readFileSync(layoutPath(root, 'settings.html'), 'utf8');
const settingsJs = fs.readFileSync(layoutPath(root, 'settings.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source, context);

context.report = {
  network: { available: true, byCategory: { trackers: 2, ads: 1, security: 1 } },
  page: { typeCounts: {
    youtube_ads_removed: 4,
    scriptlet_mutator_blocked: 3,
    blocked_popup: 2,
    warned_phishing: 1,
    memory_slept: 9,
  } },
};
const combined = vm.runInContext('wardenSiteDashSummarize(report)', context);
assert.equal(combined.cats.ads, 5, 'YouTube player removals and network ad blocks share the Ads count');
assert.equal(combined.cats.trackers, 5, 'page and network tracker actions are combined');
assert.equal(combined.cats.popups, 2);
assert.equal(combined.cats.security, 1);
assert.equal(combined.noticed, 1, 'warnings remain outside the stopped-action total');
assert.equal(combined.total, 13, 'tab housekeeping is not presented as a page action');

context.report = {
  network: { available: true, byCategory: { trackers: 0, ads: 0 } },
  page: { typeCounts: { youtube_ads_removed: 4 } },
};
const screenshotCase = vm.runInContext('wardenSiteDashSummarize(report)', context);
assert.equal(screenshotCase.cats.ads, 4,
  'Settings must not show zero ads when the popup counted four YouTube player removals');

for (const [name, html, entry] of [['popup', popup, 'popup.js'], ['Settings', settings, 'settings.js']]) {
  assert(html.indexOf('src="site-dashboard-shared.js"') >= 0 && html.indexOf('src="site-dashboard-shared.js"') < html.indexOf('src="' + entry + '"'),
    name + ' loads the shared counter before its entry script');
}
assert(settingsJs.includes('wardenSiteDashSummarize(report)'), 'Settings uses the shared counter');
assert(settingsJs.includes('WardenOne actions on this page'), 'Settings labels the combined total honestly');
assert(!settingsJs.includes('Network blocks on this tab'), 'Settings no longer labels page actions as network-only');

const background = fs.readFileSync(layoutPath(root, 'background.js'), 'utf8').replace(/\r\n/g, '\n');
function lift(start, end) {
  const from = background.indexOf(start);
  const to = background.indexOf(end, from);
  assert(from >= 0 && to > from, start + ' exists');
  return background.slice(from, to);
}

{
  const kinds = vm.createContext({ logRuleSource: (id) => (id >= 10000 ? 'Blocklist' : 'IP-logger list') });
  vm.runInContext(lift('const SITE_DASH_SOURCE_CATEGORY', '\n// The log keeps some entries') + lift('function siteDashSource', '\nasync function siteDashNetwork'), kinds);
  kinds.lists = { base: 10000, kinds: ['security', 'tracker', 'adshield'] };
  const category = (id, lists = 'lists') => vm.runInContext('SITE_DASH_SOURCE_CATEGORY[siteDashSource({ ruleId: ' + id + " }, " + lists + ')]', kinds);
  assert.deepEqual([10000, 10001, 10002, 5].map((id) => category(id)), ['security', 'trackers', 'ads', 'security'],
    'a downloaded list rule is counted by what its list is for, never as a risk because it came from a list');
  assert.equal(category(10002, 'null'), 'security', 'without saved sources the old answer stands');
  assert.equal(background.split('SITE_DASH_SOURCE_CATEGORY[').length, 3, 'the live count and the saved tally are the only two readers');
  assert(!background.includes('SITE_DASH_SOURCE_CATEGORY[logRuleSource'), 'neither count skips the list kind');

  const popupJs = fs.readFileSync(layoutPath(root, 'popup.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = popupJs.indexOf('function renderSiteDashRecent'), to = popupJs.indexOf('\nfunction renderSiteDashChecks', from);
  const el = (cls, text) => ({ cls, text: text || '', kids: [], classes: {}, appendChild(k) { this.kids.push(k); }, classList: { toggle(name, on) { box.classes[name] = on; } } });
  let box = null;
  const table = (day, week) => {
    box = el('box');
    vm.runInNewContext(popupJs.slice(from, to) + '\nrenderSiteDashRecent({ recent: { day: day, week: week } });', { day, week, $: () => box, fmtCount: String,
      wardenSiteDashBuckets: (v) => v, siteDashEl: (tag, cls, text) => el(cls, text), SITE_DASH_CATEGORIES: [{ id: 'ads', label: 'Ads' }] });
    return { rows: box.kids.filter((k) => /recent-row/.test(k.cls)).map((k) => k.kids.map((c) => c.text)), dayOnly: box.classes['is-day-only'], notes: box.kids.filter((k) => /note/.test(k.cls)).length };
  };
  assert.deepEqual(table({ ads: 4 }, { ads: 4 }), { rows: [['Activity', '24 hours'], ['Ads', '4']], dayOnly: true, notes: 2 }, 'nothing older: one column, and it says why');
  assert.deepEqual(table({ ads: 4 }, { ads: 9 }), { rows: [['Activity', '24 hours', '7 days'], ['Ads', '4', '9']], dayOnly: false, notes: 1 }, 'older activity brings the week back');
}

(async () => {
  const MIN = 60 * 1000;
  let now = 200 * MIN;
  const calls = [];
  const matches = [10, 50, 100, 199].map((minute) => ({ tabId: 7, timeStamp: minute * MIN, rule: { ruleId: 1, rulesetId: 'ads' } }))
    .concat({ tabId: 8, timeStamp: 199 * MIN, rule: { ruleId: 1, rulesetId: 'ads' } });
  const worker = vm.createContext({ listRuleSources: async () => null,
    Date: { now: () => now }, Math, Number, Array, Map, setTimeout,
    chrome: { declarativeNetRequest: { getMatchedRules: async (filter) => {
      calls.push(filter);
      return { rulesMatchedInfo: matches.filter((m) => (filter.tabId == null || m.tabId === filter.tabId) && m.timeStamp >= filter.minTimeStamp) };
    } } },
    logMatchedRulesAvailable: () => true, loadStaticNonStoppingRules: async () => {}, matchedRuleActions: async () => new Map(),
    logRuleCanBlock: () => true, logRuleSource: () => 'AdShield / EasyList',
  });
  vm.runInContext(lift('const DNR_FEEDBACK_WINDOW_MS', '\nconst GRABBER_NAV_ATTEMPTS'), worker);
  vm.runInContext(lift('const SITE_DASH_MATCH_TTL_MS', '\n// The log keeps some entries'), worker);
  vm.runInContext(lift('function siteDashSource', '\nasync function buildSiteDashboard'), worker);
  const count = (since) => vm.runInContext('siteDashNetwork(7, ' + since + ')', worker);

  assert.equal((await count(5 * MIN)).total, 4, 'a page open for hours keeps the blocks from before the last five minutes');
  assert.equal((await count(60 * MIN)).total, 2, 'a new page load does not inherit the blocks of the page before it');
  assert.equal((await count(0)).total, 1, 'a page with no readable start is given its last ten minutes only');

  for (let i = 0; i < 8; i++) { now += MIN / 2; await count(5 * MIN); }
  assert(calls.length <= 5, 'the page count stays inside its share of the browser limit');
  const spent = await count(5 * MIN);
  assert.equal(spent.available && spent.total, 4, 'with the limit used up the last count stays instead of dropping to none');
  assert.equal((await count(70 * MIN)).reason, 'busy', 'a page that was never counted says so');
  assert.equal((await vm.runInContext("readMatchedRuleEvidence({ tabId: 7 }, 'background')", worker)).matches.length, 0 + matches.filter((m) => m.tabId === 7 && m.timeStamp >= now - 5 * MIN).length,
    'the shared reading of every tab still covers five minutes');

  /* A loading page is counted again shortly after, but never at the cost of the next page's first count. */
  now += 30 * MIN; calls.length = 0;
  const early = (since) => vm.runInContext('siteDashNetwork(7, ' + since + ', true)', worker);
  await early(150 * MIN); now += 1000; await early(150 * MIN);
  assert.equal(calls.length, 1, 'an early count is still shared for a moment');
  now += 1000; await count(150 * MIN); now += 5000; await count(150 * MIN);
  assert.equal(calls.length, 2, 'then counted once more, and that one is kept');
  await early(151 * MIN); now += 3000; await count(151 * MIN);
  assert.equal(calls.length, 3, 'no second look once the limit is running low');

  const asked = [];
  const rules = vm.createContext({ Map, Set, Array, Number, Promise, writeDynamicRules: { revision: 1 }, writeSessionRules: {}, chrome: { declarativeNetRequest: {
    getDynamicRules: (f) => { asked.push('dynamic'); const type = rules.type || 'block'; return new Promise((resolve, reject) => setTimeout(() => type === 'fail' ? reject(Error('busy')) : resolve(f.ruleIds.filter((id) => id !== 404).map((id) => ({ id, action: { type } }))), 20)); },
    getSessionRules: async (f) => { asked.push('session'); return [{ id: f.ruleIds[0], action: { type: 'allow' } }]; } } } });
  vm.runInContext(lift('const MATCHED_RULE_ACTIONS', '\n/* Only blocking-capable rules'), rules);
  rules.found = [{ rule: { ruleId: 5, rulesetId: '_dynamic' } }, { rule: { ruleId: 5, rulesetId: '_session' } }];
  const reading = vm.runInContext('matchedRuleActions(found)', rules);
  assert.deepEqual(asked, ['dynamic', 'session'], 'both rule tables are asked at once');
  assert.deepEqual([...await reading].sort(), [['_dynamic:5', 'block'], ['_session:5', 'allow']], 'and neither answer is mistaken for the other');
  const again = async () => (await vm.runInContext('matchedRuleActions(found)', rules)).get('_dynamic:5');
  asked.length = 0; assert.equal(await again(), 'block'); assert.deepEqual(asked, [], 'known rules are not read again');
  rules.type = 'allow'; rules.writeDynamicRules.revision++;
  assert.equal(await again(), 'allow', 'a rule change drops every remembered answer');
  assert.deepEqual(asked, ['dynamic'], 'and only for the kind that changed');
  rules.writeDynamicRules.revision++; rules.type = 'block';
  const during = again(); rules.writeDynamicRules.revision++; rules.type = 'allow'; await during;
  assert.equal(await again(), 'allow', 'an answer read while rules were changing is not kept');
  rules.writeDynamicRules.revision++; rules.type = 'fail'; assert.equal(await again(), undefined);
  rules.type = 'block'; assert.equal(await again(), 'block', 'a failed read is tried again');
  rules.found = [{ rule: { ruleId: 404, rulesetId: '_dynamic' } }]; asked.length = 0;
  await again(); await again(); assert.equal(asked.length, 1, 'a rule that no longer exists is looked up once');

  const start = vm.createContext({ Number, Math, chrome: { scripting: { executeScript: (job) => job.injectImmediately ? Promise.resolve([{ result: 1234.5 }]) : new Promise(() => {}) } } });
  vm.runInContext(lift('async function siteDashPageSince', '\nasync function siteDashNetwork'), start);
  assert.equal(await Promise.race([vm.runInContext('siteDashPageSince(7)', start), new Promise((resolve) => setTimeout(resolve, 200, 'waited'))]), 1234,
    'the page start is read without waiting for the page to finish loading');

  /* The answer carries both the page's own actions and whether protection runs there; one must not replace the other. */
  const handler = vm.createContext({
    Number, Object, Promise, chrome: { runtime: {}, tabs: { get: (id, done) => done({ id }) } }, respond: (work, send) => work.then(send),
    messageSenderIsExtensionPage: () => true, publishBadgeActivity() {},
    buildSiteDashboard: async () => ({ ok: true, web: true, host: 'youtube.com', since: 1, countedFrom: 1,
      network: { available: true, byCategory: { trackers: 2 } }, page: { typeCounts: { youtube_ads_removed: 3 }, events: [], tallies: [{ type: 'youtube_ads_removed', n: 3 }] } }),
    pageProtectionFor: async () => ({ state: 'active', reason: '' }), wardenSiteBlockState: async () => ({ mine: false }),
  });
  vm.runInContext('function handle(msg, sender, sendResponse) {' + lift("  if (msg && msg.kind === 'site-dashboard') {", "\n  if (msg && msg.kind === 'site-block-set')") + '\n}', handler);
  const answer = await new Promise((resolve) => handler.handle({ kind: 'site-dashboard', tabId: 7 }, {}, resolve));
  context.report = answer;
  const shown = vm.runInContext('wardenSiteDashSummarize(report)', context);
  assert.equal(shown.cats.ads, 3, 'removed YouTube ads reach the popup and Settings');
  assert.equal(shown.total, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(answer.protection)), { state: 'active', reason: '', blockedByYou: false });
  const popupJs = fs.readFileSync(layoutPath(root, 'popup.js'), 'utf8');
  assert(/page: res\.protection \|\| null/.test(popupJs), 'the popup reads the running state from its own field');

  console.log('[ok] shared Site Dashboard counts include network and page actions');
})().catch((error) => { console.error(error); process.exitCode = 1; });

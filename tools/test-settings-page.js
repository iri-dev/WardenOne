/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/*
 * The Settings page (settings.html), checked without a browser.
 * Run: node tools/test-settings-page.js
 *
 * tools/build-settings-data.js --check keeps settings-data.js in step with the popup and the
 * worker. This keeps the page itself honest about them: every switch the popup offers has a place
 * on it, nothing is a hand copy or a placeholder, a utility a package leaves out takes its controls
 * with it, and the Store package can strip Twitch Rewind from both files. The page's behavior in
 * a real browser is tools/browser-settings-data.js and tools/browser-settings-arrange.js.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, file), 'utf8');
const settingsJs = read('settings.js');
const settingsHtml = read('settings.html');
const dataJs = read('settings-data.js');
const popupJs = read('popup.js');
const manifest = JSON.parse(read('manifest.json'));
const store = require('./build-store-package.js');

let checks = 0;
function check(label, ok) {
  checks++;
  assert(ok, label);
}

/* Switches the popup offers that need the tab it is open over, so have no place on a page of their own. */
const POPUP_ONLY = { 'js-site': 'blocks scripts on the site in the active tab' };

const data = {};
vm.runInNewContext(dataJs + '\nthis.D = SETTINGS_DATA;', data);
const rows = data.D.sections.flatMap((s) => s.rows).concat(data.D.carried.flatMap((c) => c.rows));
const popupKeys = Array.from(new Set(rows.map((r) => r.key)));
check('the generated data names the popup’s switches', popupKeys.length > 120 && popupKeys.includes('blockTrackers') && popupKeys.includes('tl-guard'));

/* Every key the page places: the string arrays handed to G() and every sw() call. */
const placed = new Set();
for (const m of settingsJs.matchAll(/\bsw\(([^)]*)\)/g)) for (const k of m[1].matchAll(/'([A-Za-z-]+)'/g)) placed.add(k[1]);
for (const m of settingsJs.matchAll(/\bG\('i-[a-z-]+',[\s\S]*?,\s*\[((?:\s*'[A-Za-z-]+'\s*,?)+)\]\)/g)) for (const k of m[1].matchAll(/'([A-Za-z-]+)'/g)) placed.add(k[1]);
const unplaced = popupKeys.filter((k) => !placed.has(k) && !POPUP_ONLY[k] && !/^cl-/.test(k));
assert.deepStrictEqual(unplaced, [], 'every switch the popup offers has a place in Settings; add it to a page in settings.js');
check('the exempt list names only switches that still exist', Object.keys(POPUP_ONLY).every((k) => popupKeys.includes(k)));

check('no table is copied into settings.js by hand',
  !/^const (?:DATA|POPUP_DEFAULTS|IMPORT_ONLY_DEFAULTS|TOAST_TITLES|SHIELD_KEYS|WATCH_ONLY_KEYS) = [{[]/m.test(settingsJs));
check('nothing on the page is a placeholder', !/\bmock|data-mock|Would (?:open|save|list|clear|build|fetch|pause|ask)\b/i.test(settingsJs + settingsHtml));
check('Memory Shield explains its unconditional video and camera/mic protections',
  settingsJs.includes('Video/live platforms and active camera/mic sessions are always protected.'));

const scripts = Array.from(settingsHtml.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
assert.deepStrictEqual(scripts, ['build-profile.js', 'build-update.js', 'list-coverage.js', 'eyeshield-profiles.js', 'protection-event-settings.js', 'notification-schema.js', 'popup-diagnostics.js', 'settings-data.js', 'site-dashboard-shared.js', 'config-lock.js', 'domain-utils.js', 'settings.js'], 'settings.html loads what settings.js uses, before it');
check('the page loads nothing from outside the package', !/(?:src|href)="(?:https?:)?\/\//.test(settingsHtml.replace(/<a [^>]*>/g, '')) && !settingsHtml.includes('../'));
check('the browser’s Extension options is Settings', manifest.options_page === 'settings.html');
check('the popup’s Settings button opens it as the options page', /settingsBtn\.addEventListener\('click', \(\) => \{\s*try \{\s*chrome\.runtime\.openOptionsPage\(/.test(popupJs));
check('the popup’s Activity link no longer goes through the options page',
  /\$\('open-activity'\)\.addEventListener\('click', \(e\) => \{\s*e\.preventDefault\(\);\s*window\.open\(chrome\.runtime\.getURL\('history\.html'\)\);/.test(popupJs));

/* A utility the package leaves out takes its switches and controls with it, as in the popup. */
function filterFor(build) {
  const ctx = { WARDENONE_BUILD: build, FIELD_OF: { 'tl-guard': 'tabLimitGuard', 'tl-close': 'tabLimitClose', 'tl-warn': 'tabLimitWarn' } };
  const at = settingsJs.indexOf('const BUILD = ');
  const end = settingsJs.indexOf('\n', settingsJs.indexOf('const carriedItem = '));
  assert(at > 0 && end > at, 'the build-profile filter has moved');
  vm.runInNewContext(settingsJs.slice(at, settingsJs.indexOf('\n', end + 1)) + '\nthis.carried = carriedItem;', ctx);
  return ctx.carried;
}
const fullBuild = filterFor({ omitted: [], features: {} });
check('the full build carries everything', fullBuild({ type: 'switch', key: 'tl-guard' }) && fullBuild({ type: 'num', feature: 'tabLimit' }));
const noTabLimit = filterFor({ omitted: ['tabLimit'], features: { tabLimit: { keys: ['tabLimitGuard', 'tabLimitMax', 'tabLimitClose', 'tabLimitMinIdleMinutes', 'tabLimitWarn'] } } });
check('a package without Tab Limit drops its id-wired switches and its numbers',
  !noTabLimit({ type: 'switch', key: 'tl-guard' }) && !noTabLimit({ type: 'num', feature: 'tabLimit', field: 'tabLimitMax' }));
check('and keeps everything else', noTabLimit({ type: 'switch', key: 'blockTrackers' }) && noTabLimit({ type: 'slider', feature: 'eyeShield' }));
check('every number, level and list setting names its utility where it has one',
  /num\('tabLimitMax'[^\n]*'tabLimit'\)/.test(settingsJs) && /num\('twitchRewindMinutes'[^\n]*'twitchRewind'\)/.test(settingsJs)
    && (settingsJs.match(/slider\('eyeShield[A-Za-z]+'[^\n]*'eyeShield'\)/g) || []).length === 5
    && /tagged\(choice\('eyeshield'[^\n]*'eyeShield'\)/.test(settingsJs) && /tagged\(choice\('memoryMode'[^\n]*'memoryShield'\)/.test(settingsJs));

/* The Store package strips Twitch Rewind from both files, and nothing of it is left outside the marks. */
for (const [name, text] of [['settings.js', settingsJs], ['settings-data.js', dataJs]]) {
  const stripped = store.rewriteStoreRuntime(name, text);
  check(name + ' keeps Twitch Rewind inside one Store block', stripped !== text && !store.DEAD_STORE_REWIND.test(stripped));
}
const storeData = {};
vm.runInNewContext(store.rewriteStoreRuntime('settings-data.js', dataJs) + '\nthis.D = SETTINGS_DATA;', storeData);
check('the Store data still parses, with nothing carried back in', Array.isArray(storeData.D.sections) && storeData.D.carried.length === 0);
check('settings.js copes with the block gone', /typeof TWITCH_REPLAY === 'object' \? TWITCH_REPLAY\.sub : /.test(settingsJs)
  && /sw\('twitchAdBlock', 'twitchSteadyPlayback'\)\.concat\(typeof TWITCH_REPLAY === 'object' \? TWITCH_REPLAY\.items : \[\]\)/.test(settingsJs));

/* Protections off for one site come from the popup's own table, and a left-out utility's keys travel
   with its rows. */
check('the per-site table is the popup’s', data.D.siteOverrideScope && data.D.siteOverrideScope.page.length > 20 && data.D.siteOverrideScope.mixed.length > 20);
check('Settings folds a carried block’s per-site keys back in', /extra\.siteOverrideScope/.test(settingsJs));
check('the Store data has no Twitch Rewind per-site keys', !store.DEAD_STORE_REWIND.test(JSON.stringify(storeData.D.siteOverrideScope)));

/* Every health item says where it is put right, and the overview knows each kind of answer. */
const background = read('background.js');
const summaryAt = background.indexOf('async function buildProtectionHealthSummary(tab) {');
const summary = background.slice(summaryAt, background.indexOf('\n}\n', summaryAt));
const calls = [];
for (let at = summary.indexOf('addIssue('); at >= 0; at = summary.indexOf('addIssue(', at + 1)) {
  if (summary.slice(at - 6, at) === 'const ') continue;
  let depth = 0, i = at + 'addIssue'.length;
  for (; i < summary.length; i++) {
    if (summary[i] === '(') depth++;
    else if (summary[i] === ')' && --depth === 0) break;
  }
  calls.push(summary.slice(at, i + 1));
}
const unhinted = calls.filter((call) => !/fix: '[^']+'/.test(call) && !/kind: 'extension-alerts',\s*fix:/.test(call));
check('the health check still raises its issues', calls.length >= 25);
assert.deepStrictEqual(unhinted.map((c) => c.slice(0, 70)), [calls.find((c) => c.includes('startup security finding')).slice(0, 70)],
  'every health issue but the popup-only startup findings carries a fix hint');
const fixes = Array.from(new Set(Array.from(summary.matchAll(/fix: '([^']+)'/g), (m) => m[1])));
const knownFix = (fix) => fix === 'master' || fix === 'repair' || fix === 'page:lists' || fix === 'page:extensions'
  || (fix.startsWith('setting:') && placed.has(fix.slice(8)));
assert.deepStrictEqual(fixes.filter((f) => !knownFix(f)), [], 'every fix hint points at something Settings can show: a placed switch, a page or repair');
check('the overview answers each kind of hint', ["fix.startsWith('setting:')", "fix === 'page:lists'", "fix === 'page:extensions'", "fix === 'repair'", "i.fix !== 'master'"].every((s) => settingsJs.includes(s)));

/* Search: words in any order, everyday words, joined words and small typos, against the real names. */
const engineAt = settingsJs.indexOf('/* ---------- Search engine ----------');
const engineEnd = settingsJs.indexOf('/* ---------- Search engine end ---------- */');
assert(engineAt > 0 && engineEnd > engineAt, 'the search engine block has moved');
const engine = { URLSearchParams };
vm.runInNewContext(settingsJs.slice(engineAt, engineEnd) + '\nthis.E = { searchNorm, searchTokens, searchDistance, searchPlan, searchScore, initialSettingsSearch, SEARCH_ALIASES, SEARCH_GROUPS };', engine);
const E = engine.E;
check('plurals and apostrophes fold', E.searchNorm('Cookies') === 'cookie' && E.searchNorm('entries') === 'entry' && E.searchNorm('site’s') === 'site' && E.searchNorm('access') === 'access');
check('a hyphenated word is found joined and by its parts', ['thirdparty', 'third', 'party', 'cookie'].every((t) => E.searchTokens('Third-party cookies').has(t)));
check('two swapped letters are one slip', E.searchDistance('cookei', 'cookie', 1) === 1 && E.searchDistance('phising', 'phishing', 1) === 1 && E.searchDistance('dark', 'trackers', 1) > 1);
const searchable = [];
data.D.sections.concat(data.D.carried.flatMap((c) => [{ title: '', rows: c.rows }])).forEach((s) => s.rows.forEach((r) => searchable.push({ key: r.key, fields: [
  { tokens: E.searchTokens(E.SEARCH_ALIASES[r.key] || ''), weight: 7 }, { tokens: E.searchTokens(r.name), weight: 6 },
  { tokens: E.searchTokens(s.title), weight: 3 }, { tokens: E.searchTokens(r.desc), weight: 2 }] })));
const vocab = new Set();
searchable.forEach((x) => x.fields.forEach((f) => f.tokens.forEach((t) => vocab.add(t))));
const search = (q) => {
  const plan = E.searchPlan(q, vocab);
  const hits = searchable.map((x, i) => ({ key: x.key, i, s: E.searchScore(x.fields, plan, false) })).filter((h) => h.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
  return { keys: hits.map((h) => h.key), corrected: plan.corrected };
};
for (const [q, first] of [['ads', 'adShield'], ['vpn', 'blockWebRTCLeak'], ['third party cookies', 'blockThirdPartyCookies'], ['pop ups', 'blockForcedPopups'],
  ['pop-ups', 'blockForcedPopups'], ['keep me logged in', 'loginCompatibility'], ['phising', 'detectPhishing'], ['cookies third-party', 'blockThirdPartyCookies']]) {
  const found = search(q).keys[0];
  check('“' + q + '” finds ' + first + ' first, not ' + found, found === first);
}
const typo = search('cokie');
check('a typo is read as the word it was one slip from, and says so', typo.corrected.length === 1 && typo.corrected[0][1] === 'cookie' && typo.keys.includes('blockThirdPartyCookies'));
check('a short word is never guessed at', search('dark').corrected.length === 0);
check('nonsense finds nothing', search('zzzz qqqq').keys.length === 0);
for (const [query, hash, expected] of [
  ['?search=cookie_blocked', '#q=ads', 'cookie_blocked'],
  ['?search=blocked_thirdparty_cookie', '', 'blocked_thirdparty_cookie'],
  ['', '#q=third%20party%20cookies', 'third party cookies'],
  ['?search=', '#q=ads', ''],
  ['?search=%3Cimg%20src%3Dx%3E', '', '<img src=x>'],
  ['?search=' + 'a'.repeat(201), '', 'a'.repeat(200)],
]) {
  const input = { value: '' };
  const start = settingsJs.indexOf('const initialSearch = initialSettingsSearch(');
  const end = settingsJs.indexOf("if (hash.get('inspect'))", start);
  const ctx = { initialSettingsSearch: E.initialSettingsSearch, location: { search: query, hash }, $: () => input };
  vm.runInNewContext(settingsJs.slice(start, end), ctx);
  check('the search deep link becomes bounded input text: ' + query.slice(0, 48), input.value === expected);
}
{
  const navigation = [], ctx = {
    URLSearchParams, SETTINGS_PAGE_KEY: 'test', localStorage: { setItem() {} },
    location: { pathname: '/settings.html', search: '?search=cookie_blocked&other=keep', hash: '#q=ads&inspect=blockAllCookies' },
    history: { replaceState(state, title, url) { navigation.push(url); } },
  };
  const start = settingsJs.indexOf('function rememberPage('), end = settingsJs.indexOf('\nfunction goTo(', start);
  vm.runInNewContext(settingsJs.slice(start, end) + '\nrememberPage("privacy");', ctx);
  check('choosing a category clears the event deep link without leaving the Options page', navigation[0] === '/settings.html?other=keep#page=privacy');
}
{
  const pane = { innerHTML: '' }, rendered = [];
  const items = ['blockAllCookies', 'blockThirdPartyCookies', 'blockCameraMic', '__master'].map((key) => ({ type: 'switch', key }));
  const group = { title: 'Privacy', items };
  const ctx = {
    PAGES: [{ title: 'Privacy', groups: [group] }, { title: 'Also privacy', groups: [{ title: 'Repeated', items: [items[0]] }] }],
    groupsOf: (page) => page.groups,
    ROW_OF_FIELD: { enabled: '__master' },
    state: Object.fromEntries(items.map((item) => [item.key, true])),
    searchFilter: 'all', SEARCH_FILTERS: [['all', 'Everything']], SEARCH_FILTER_SAYS: {}, SEARCH_FILTER_TEST: { all: () => true },
    info: (key) => ({ name: ({ blockAllCookies: 'Block all cookies', blockThirdPartyCookies: 'Block third-party cookies', blockCameraMic: 'Block camera and microphone', __master: 'Master switch' })[key], line: '', long: '' }),
    wardenEventProtectionKeys: (type) => type === 'blocked_thirdparty_cookie' ? ['blockThirdPartyCookies']
      : type === 'cookie_blocked' ? ['blockAllCookies', 'blockThirdPartyCookies', 'blockAllCookies']
        : type === 'engine_disabled' ? ['enabled'] : [],
    headHTML: (title, summary) => title + summary, itemHTML: (item) => { rendered.push(item.key); return item.key; },
    plural: (n, label) => n + ' ' + label + (n === 1 ? '' : 's'), icon: () => '', esc: (value) => String(value),
    $: () => pane, $$: () => [],
  };
  const start = settingsJs.indexOf('function searchFields(');
  const end = settingsJs.indexOf('\nconst CHECKS =', start);
  vm.runInNewContext(settingsJs.slice(engineAt, engineEnd) + '\n' + settingsJs.slice(start, end), ctx);
  for (const [query, expected] of [
    ['blocked_thirdparty_cookie', ['blockThirdPartyCookies']], ['  BLOCKED_THIRDPARTY_COOKIE  ', ['blockThirdPartyCookies']],
    ['cookie_blocked', ['blockAllCookies', 'blockThirdPartyCookies']], ['cookie_blokced', []],
    ['engine_disabled', ['__master']], ['camera', ['blockCameraMic']],
  ]) {
    rendered.length = 0;
    ctx.renderSearch(query);
    assert.deepStrictEqual(rendered, expected, query + ' resolves only the intended unique controls');
  }
  const catalog = {};
  vm.runInNewContext(read('protection-event-settings.js'), catalog);
  ctx.wardenEventProtectionKeys = catalog.wardenEventProtectionKeys;
  for (const [query, expected] of [
    ['cookie_blocked', ['blockAllCookies', 'blockThirdPartyCookies']],
    ['blocked_thirdparty_cookie', ['blockThirdPartyCookies']], ['blocked_media_capture', ['blockCameraMic']],
  ]) {
    rendered.length = 0;
    ctx.renderSearch(query);
    assert.deepStrictEqual(rendered, expected, query + ' follows the shipped event ownership registry');
  }
  rendered.length = 0;
  ctx.renderSearch('detected_beacon');
  assert.deepStrictEqual(rendered, [], 'a watch-only event does not invent a switch');
  assert.ok(pane.innerHTML.includes('This event has no control on this page.'));
  check('exact event IDs and aliases route to responsible controls without fuzzy fallback', true);
}
const placedOrIds = new Set(Array.from(placed).concat(['eyeshield', 'shortcuts']));
assert.deepStrictEqual(Object.keys(E.SEARCH_ALIASES).filter((k) => !placedOrIds.has(k)), [], 'every search alias names a setting on the page');

/* Keyboard shortcuts are read from the browser, and no key is written into the page's words. */
check('shortcuts come from chrome.commands.getAll()', /chrome\.commands\.getAll\(/.test(settingsJs));
const manifestKeys = Object.values(manifest.commands || {}).map((c) => c.suggested_key && c.suggested_key.default).filter(Boolean);
check('the page never spells out a suggested key itself', manifestKeys.length > 0 && manifestKeys.every((k) => !settingsJs.includes(k)));
check('every command has a line saying what it does', Object.keys(manifest.commands || {}).every((name) => new RegExp("'" + name + "': '").test(settingsJs)));

const review = { ROW_OF_FIELD: {}, pageOfKey: {} };
const reviewStart = settingsJs.indexOf('function importReviewSections(');
const reviewEnd = settingsJs.indexOf('\nfunction reviewSettingsImport(', reviewStart);
vm.runInNewContext(settingsJs.slice(reviewStart, reviewEnd), review);
const entries = review.importReviewSections(['enabled', 'allowlist'], { enabled: true, allowlist: [] },
  { enabled: false, allowlist: ['paused.example'] }, {
    trustedScriptSites: ['scripts.example'], trustedDownloadSites: ['downloads.example'],
    firewall: [['site.example', 'cdn.example', 'all', 'allow']],
    filterLines: Array.from({ length: 30 }, (_, i) => '@@||site' + i + '.example^'),
    filterLists: [{ enabled: true, url: 'https://lists.example/actual', title: '<img src=x onerror=alert(1)>' }],
    blockedSites: ['blocked.example'], hidden: [['site.example', '.popup']],
  });
const shown = entries.flatMap((section) => section.entries).join('\n');
for (const entry of ['Master protection: true → false', 'paused.example', 'scripts.example', 'downloads.example',
  'site.example → cdn.example · all: allow', '@@||site29.example^', 'https://lists.example/actual', '<img src=x onerror=alert(1)>', 'blocked.example', '.popup']) {
  check('import preview retains the actual change: ' + entry, shown.includes(entry));
}
check('the import preview renders entries as text, not file-supplied markup',
  /entries\.textContent = section\.entries\.join/.test(settingsJs) && /dialog\.showModal\(\);\s*cancel\.focus\(\)/.test(settingsJs));
check('settings imports identify their filter source to the worker', /kind: 'user-rules-set', source: 'settings-import'/.test(settingsJs));
{
  const start = settingsJs.indexOf('function reviewSettingsImport(');
  const end = settingsJs.indexOf('\nasync function importSettings(', start);
  const harness = () => {
    let current;
    class Result {
      constructor(executor) { this.count = 0; executor((v) => { this.value = v; this.count++; }); }
      static resolve(v) { return new Result((resolve) => resolve(v)); }
    }
    const document = {
      getElementById: () => current || null,
      body: { append(dialog) { current = dialog; } },
      createElement(tag) {
        return { tag, children: [], handlers: {}, open: false,
          setAttribute() {}, append(...children) { this.children.push(...children); },
          addEventListener(type, callback) { this.handlers[type] = callback; },
          showModal() { this.open = true; }, focus() {},
          close(value) { this.open = false; this.returnValue = value; },
          remove() { if (current === this) current = null; },
        };
      },
    };
    const box = { document, Promise: Result };
    vm.runInNewContext(settingsJs.slice(start, end), box);
    const result = box.reviewSettingsImport('Fixture', []);
    return { result, dialog: current, review: box.reviewSettingsImport, document };
  };
  for (const [choice, approved] of [['Apply import', true], ['Cancel', false]]) {
    const h = harness();
    check(choice + ' waits for an explicit choice', h.result.count === 0);
    const button = h.dialog.children[2].children.find((node) => node.textContent === choice);
    button.handlers.click();
    check(choice + ' settles even when the native close event is delayed', h.result.count === 1
      && h.result.value === approved && !h.document.getElementById('import-review'));
    h.dialog.handlers.close();
    check(choice + ' ignores a later native close notification', h.result.count === 1 && h.result.value === approved);
  }
  const escape = harness();
  escape.dialog.handlers.cancel?.({ preventDefault() {} });
  check('Escape cancels without waiting for another event', escape.result.count === 1 && escape.result.value === false);
  const closed = harness();
  closed.dialog.close('apply'); closed.dialog.handlers.close();
  check('a native close alone cannot approve an import', closed.result.count === 1 && closed.result.value === false);
  const duplicate = harness();
  const refused = duplicate.review('Second review', []);
  check('a second import cannot replace an unresolved review', refused.value === false && duplicate.result.count === 0);
}
console.log('settings page: ' + checks + ' checks passed');

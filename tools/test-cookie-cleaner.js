/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Delete recognized consent/tracking cookies while retaining authentication and ambiguous cookie names.
   Run: node tools/test-cookie-cleaner.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const BG = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'background.js'), 'utf8');

let failed = 0;
function check(name, condition, extra) {
  if (condition) { console.log('  ok  - ' + name); return; }
  failed++;
  console.error('  FAIL - ' + name + (extra ? ' :: ' + extra : ''));
}

// Lift the classifier and the tables it reads, so this tests the shipped decision rather than a
// description of it.
const from = BG.indexOf('const CONSENT_COOKIE_EXACT');
const to = BG.indexOf('// Rebuild the URL a cookie was set for');
if (from < 0 || to <= from) throw new Error('cookie classifier not found in background.js');

const sandbox = { console, Set, RegExp, String, Object, Array };
vm.createContext(sandbox);
vm.runInContext(BG.slice(from, to) + '\nglobalThis.__disposable = cookieIsDisposable;', sandbox);
const disposable = (name, domain, opts) => sandbox.__disposable(
  Object.assign({ name, domain: domain || 'example.com' }, opts || {}));

// Anti-vacuity: if the classifier said "no" to everything, every keep assertion below would pass
// while the feature did nothing at all.
check('the classifier can say yes to something', disposable('_ga', 'example.com') === true,
  'nothing would ever be removed');

// ---------------------------------------------------------------------------
// 1. THE ONE THAT MATTERS. None of these may ever be removed.
// ---------------------------------------------------------------------------
{
  const KEEP = [
    ['sessionid', 'bank.example'],
    ['SESSION', 'shop.example'],
    ['PHPSESSID', 'forum.example'],
    ['JSESSIONID', 'work.example'],
    ['connect.sid', 'app.example'],
    ['auth_token', 'mail.example'],
    ['access_token', 'api.example'],
    ['refresh_token', 'api.example'],
    ['jwt', 'app.example'],
    ['remember_me', 'shop.example'],
    ['csrftoken', 'bank.example'],
    ['XSRF-TOKEN', 'app.example'],
    ['user_session', 'github.com'],
    ['SID', 'google.com'],
    ['SAPISID', 'google.com'],
    ['__Secure-1PSID', 'google.com'],
    ['li_at', 'linkedin.com'],
    ['c_user', 'facebook.com'],
    ['xs', 'facebook.com'],
    ['sessionKey', 'example.com'],
    ['cart', 'shop.example'],
    ['basket_id', 'shop.example'],
    ['theme', 'blog.example'],
    ['lang', 'blog.example'],
    ['currency', 'shop.example'],
    // A cookie nobody has ever heard of. The default must be to keep it.
    ['some_unknown_thing_2026', 'random.example'],
    ['wp-settings-1', 'blog.example'],
    ['_shopify_y', 'shop.example'],
  ];
  for (const [name, domain] of KEEP) {
    check('kept: ' + name + ' on ' + domain, disposable(name, domain) === false,
      'this would have signed someone out or lost their state');
  }
}

// ---------------------------------------------------------------------------
// 2. The consent banners, which is what the user actually asked to be rid of.
// ---------------------------------------------------------------------------
{
  const CONSENT = [
    ['euconsent-v2', 'news.example'],
    ['OptanonConsent', 'shop.example'],
    ['OptanonAlertBoxClosed', 'shop.example'],
    ['CookieConsent', 'blog.example'],
    ['cookielawinfo-checkbox-necessary', 'wp.example'],
    ['cmplz_consented_services', 'wp.example'],
    ['didomi_token', 'news.example'],
    ['CybotCookiebotDialogConsent', 'news.example'],
    ['_iub_cs-12345', 'shop.example'],
    ['viewed_cookie_policy', 'wp.example'],
    ['borlabs-cookie', 'de.example'],
    ['notice_gdpr_prefs', 'news.example'],
    ['usprivacy', 'news.example'],
  ];
  for (const [name, domain] of CONSENT) {
    check('removed: ' + name, disposable(name, domain) === true);
  }
}

// ---------------------------------------------------------------------------
// 3. The trackers riding along with them.
// ---------------------------------------------------------------------------
{
  const TRACKERS = [
    ['_ga', 'shop.example'], ['_ga_ABC123', 'shop.example'], ['_gid', 'shop.example'],
    ['_fbp', 'shop.example'], ['_gcl_au', 'shop.example'], ['__hstc', 'shop.example'],
    ['_hjSessionUser_123', 'shop.example'], ['_clck', 'shop.example'], ['_uetsid', 'shop.example'],
    ['mp_abc_mixpanel', 'app.example'], ['_pk_id.1.abc', 'site.example'],
    ['IDE', 'doubleclick.net'], ['test_cookie', 'doubleclick.net'], ['MUID', 'bing.com'],
    ['personalization_id', 'twitter.com'], ['_rdt_uuid', 'reddit.com'],
  ];
  for (const [name, domain] of TRACKERS) {
    check('removed: ' + name + ' on ' + domain, disposable(name, domain) === true);
  }
}

// ---------------------------------------------------------------------------
// 4. Generic names are only disposable on hosts whose business is tracking.
//    `uid` on an adtech host is a tracker; `uid` on a shop is probably your account.
// ---------------------------------------------------------------------------
{
  check('uid on an adtech host is removed', disposable('uid', 'adnxs.net') === true);
  check('uid on an ordinary site is kept', disposable('uid', 'shop.example') === false,
    'a generic name was removed off a site the user may have an account with');
  check('c on an adtech host is removed', disposable('c', 'crwdcntrl.net') === true);
  check('c on an ordinary site is kept', disposable('c', 'blog.example') === false);
  check('consent on an ordinary site is kept', disposable('consent', 'shop.example') === false);
  const generic = ['c', 'uid', 'uids', 'ug', 'gckp', 'consent', 'cookie_consent'];
  for (const domain of ['adnxs.net', '.ADNXS.NET', 'sync.adnxs.net', 'doubleclick.com',
    'doubleclick.net', 'ads.doubleclick.net', 'crwdcntrl.net', 'sync.criteo.com']) {
    for (const name of generic) check('generic vendor cookie removed: ' + name + ' on ' + domain,
      disposable(name, domain) === true);
  }
  for (const domain of ['notadnxs.net', '.notadnxs.net', 'notdoubleclick.com', 'returndoubleclick.net',
    'sync.notadnxs.net', 'notcrwdcntrl.net', 'adnxs.net.shop.example', 'doubleclick.com.example',
    'adnxs.netx', 'doubleclick.net.io']) {
    for (const name of generic) check('generic lookalike cookie kept: ' + name + ' on ' + domain,
      disposable(name, domain) === false);
  }
}

// ---------------------------------------------------------------------------
// 5. The belt-and-braces guard: a session-shaped name is refused even if it matched.
// ---------------------------------------------------------------------------
{
  check('a session-shaped name is refused outright', disposable('_ga_session_token', 'x.example') === false);
  check('an auth-shaped name is refused outright', disposable('consent_auth_token', 'x.example') === false);
}

if (failed) { console.error('\n' + failed + ' cookie-cleaner check(s) failed'); process.exit(1); }
async function testFilteredSweep() {
  const start = BG.indexOf('async function cleanConsentAndTrackingCookies(options = {}) {');
  const end = BG.indexOf('\nfunction privacyStoreTimestamp', start);
  const urlStart = BG.indexOf('function cookieRemovalUrl(cookie) {');
  const urlEnd = BG.indexOf('\n\n', urlStart);
  const removed = [];
  const cookies = [
    { name: '_ga', domain: '.example.com', hostOnly: false },
    { name: 'sessionid', domain: 'other.test', hostOnly: true },
    { name: '_gid', domain: 'other.test', hostOnly: true },
    { name: '_ga', domain: 'tracker.test', partitionKey: { topLevelSite: 'https://example.com', hasCrossSiteAncestor: true } },
    { name: '_ga', domain: 'tracker.test', partitionKey: { topLevelSite: 'https://free.test', hasCrossSiteAncestor: true } },
    { name: '_ga', domain: 'failed.test', hostOnly: true },
  ].map(cookie => ({ path: '/', secure: true, storeId: '0', ...cookie }));
  const ctx = { URL, cookieIsDisposable: sandbox.__disposable, chrome: { cookies: {
    getAll: async filter => { assert.equal(JSON.stringify(filter.partitionKey), '{}'); return cookies; },
    remove: async details => { if (details.url.includes('failed.test')) return null; removed.push(details); return details; },
  } } };
  vm.createContext(ctx);
  vm.runInContext(BG.slice(urlStart, urlEnd) + '\n' + BG.slice(start, end), ctx);
  let result = await ctx.cleanConsentAndTrackingCookies({ protectedOrigins: ['https://mail.example.com'] });
  assert.equal(result.removed, 2); assert.equal(result.failed, 1);
  assert(!removed.some(cookie => cookie.url.includes('example.com')), 'parent-domain cookies on a protected site remain');
  assert(!removed.some(cookie => cookie.name === 'sessionid'), 'the shipped classifier protects recognized authentication');
  assert(removed.some(cookie => cookie.partitionKey && cookie.partitionKey.topLevelSite === 'https://free.test'));
  assert(!removed.some(cookie => cookie.partitionKey && cookie.partitionKey.topLevelSite === 'https://example.com'));
  removed.length = 0;
  result = await ctx.cleanConsentAndTrackingCookies({ protectedOrigins: ['https://mail.example.com.'] });
  assert.equal(result.removed, 2, 'DNS trailing dots cannot bypass protected-cookie matching');
  assert(!removed.some(cookie => cookie.url.includes('example.com')));
  removed.length = 0;
  result = await ctx.cleanConsentAndTrackingCookies({ protectedOrigins: ['https://example.com'], origin: 'https://other.test' });
  assert.equal(result.removed, 1); assert.equal(removed[0].url, 'https://other.test/');
  ctx.chrome.cookies.getAll = async () => { throw Error('Not available'); };
  await assert.rejects(() => ctx.cleanConsentAndTrackingCookies(), /Not available/);
}
const assert = require('assert/strict');
testFilteredSweep().then(() => console.log('\n[ok] shared classifier, protected domains, scoped/partitioned removal and verified failure counts'))
  .catch(error => { console.error(error); process.exitCode = 1; });

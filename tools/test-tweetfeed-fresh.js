/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';
/* TweetFeed between daily rebuilds: exact url rows and reported hosts reach the page check, an unchanged file is
   not parsed again, a collapsed file is refused, and the switches that own the feed turn the check off. */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const source = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'background.js'), 'utf8');
const slice = (from, to) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert(start > 0 && end > start, 'missing ' + from);
  return source.slice(start, end);
};

const store = {};
let fetchText = '';
let fetchCount = 0;
let disabled = [];
const context = vm.createContext({
  URL, Set, Map, Number, String, Date, Promise, JSON, Object, Array, console,
  TWEETFEED_IOC_LIST_URL: 'https://raw.githubusercontent.com/0xDanielLopez/TweetFeed/master/month.csv',
  PHISHUNT_FEED_URL: 'https://phishunt.io/feed.txt', PHISHUNT_MAX: 20000,
  sharedTenantSuffix: (h) => (/.gitbook.io$/.test(h) ? 'gitbook.io' : ''),
  TWEETFEED_IOC_MAX: 20000, FEED_NEVER_BLOCK_IPS: new Set(['8.8.8.8']), LIST_FETCH_TIMEOUT_MS: 1000,
  DEFAULT_CONFIG: {},
  normalizeIpLiteral: (x) => x,
  isLocalOrPrivateHost: (h) => /^(?:10\.|192\.168\.|localhost$)/.test(h),
  wardenOneIsPublicSuffix: (h) => ['com', 'google', 'co.uk'].includes(h),
  isPathTenantHost: () => false,
  isNeverBlockDomain: (h) => h === 'github.com',
  isUnsafeFeedBlockTarget: (h) => h === 'gitbook.io',
  isFeedFalsePositiveDomain: () => false,
  disabledListSources: () => disabled,
  localGet: async (key) => (key === 'wardenone_config' ? { wardenone_config: store.cfg || {} } : { [key]: store[key] }),
  localSet: async (obj) => { Object.assign(store, JSON.parse(JSON.stringify(obj))); },
  sha256TextHex: async (t) => require('crypto').createHash('sha256').update(t).digest('hex'),
  fetchValidatedRemoteListText: async () => { fetchCount++; return { ok: true, text: fetchText }; },
});
vm.runInContext(slice('function phishUrlKeyParts(', '/* seenAt runs beside urls')
  + slice('function phishingUrlFeedEntry(', 'async function parsePhishingUrlFeed(')
  + slice('function phishingUrlIndexHas(', '/* Link redirectors')
  + slice('function tweetFeedIocAddresses(', 'async function compileRemoteNetworkSource(')
  + ';this.api={refresh:refreshTweetFeedFresh,index:getTweetFeedUrlIndex,has:phishingUrlIndexHas,host:tweetFeedHostListed,'
  + 'store:storeTweetFeedFresh,urls:tweetFeedIocUrlKeys,phishunt:PHISHUNT_FRESH,compilePhishunt:compilePhishuntSource,reset(){TWEETFEED_FRESH.index=null;PHISHUNT_FRESH.index=null;}};', context);
const api = context.api;
let checks = 0;
const ok = (value, message) => { assert(value, message); checks++; };

const row = (type, value) => '2026-12-03 10:00:00,someone,' + type + ',' + value + ',#malware,https://x.com/s/1';
const csv = (extra) => [
  row('url', 'http://share.google/QLGMsj9ENxrYf0tSX'),
  row('url', 'https://github.com/someone/tool/releases/download/v1/setup.exe'),
  row('url', 'http://plain-host.example.net/'),
  row('domain', 'fresh-c2.example.net'),
  row('ip', '45.38.60.192'),
  row('domain', 'gitbook.io'),
  ...(extra || []),
].join('\n');

(async () => {
  const cfg = { blockMalwareSites: true };
  store.cfg = cfg;
  fetchText = csv();
  let r = await api.refresh();
  ok(r.ok && r.hosts === 2, 'first refresh stores the reported host and IP: ' + JSON.stringify(r));
  const index = await api.index(cfg);
  ok(api.has(index, 'http://share.google/QLGMsj9ENxrYf0tSX'), 'a reported short link is caught by its exact address');
  ok(api.has(index, 'https://share.google/QLGMsj9ENxrYf0tSX?utm_source=x'), 'added tracking parameters still match');
  ok(!api.has(index, 'https://share.google/SomethingElse'), 'the rest of share.google is untouched');
  ok(api.has(index, 'https://github.com/someone/tool/releases/download/v1/setup.exe'), 'a payload path on a never-blocked host matches exactly');
  ok(!api.has(index, 'https://github.com/someone/tool'), 'the repository page itself is untouched');
  ok(!api.has(index, 'http://plain-host.example.net/'), 'a bare host url row is not an address entry');
  ok(api.host(index, 'fresh-c2.example.net') && api.host(index, 'cdn.fresh-c2.example.net'), 'a reported domain covers its subdomains');
  ok(api.host(index, '45.38.60.192'), 'a reported IP matches');
  ok(!api.host(index, 'example.net') && !api.host(index, 'gitbook.io') && !api.host(index, 'docs.gitbook.io'), 'parents and shared platforms are not listed');

  r = await api.refresh();
  ok(r.ok && r.unchanged && fetchCount === 2, 'an unchanged file is fetched (revalidated) but not parsed again');

  api.reset();
  ok(api.has(await api.index(cfg), 'http://share.google/QLGMsj9ENxrYf0tSX'), 'a restarted worker reads the stored set back');

  const many = [];
  for (let i = 0; i < 400; i++) many.push(row('domain', 'bad' + i + '.example.org'));
  fetchText = csv(many);
  r = await api.refresh();
  ok(r.ok && r.hosts === 402, 'a grown file replaces the set');
  fetchText = csv();
  r = await api.refresh();
  ok(!r.ok && /shrank/.test(r.error), 'a sudden collapse is refused');
  ok(api.host(await api.index(cfg), 'bad7.example.org'), 'and the last good set stays');

  store.cfg = { blockMalwareSites: false };
  const before = fetchCount;
  ok((await api.refresh()).skipped && fetchCount === before, 'dangerous site blocking off: no fetch');
  ok(!(await api.index({ blockMalwareSites: false })), 'and no page check');
  store.cfg = { autoUpdateLists: false };
  ok((await api.refresh()).skipped, 'automatic list updates off: no fetch');
  disabled = [context.TWEETFEED_IOC_LIST_URL];
  ok(!(await api.index(cfg)), 'TweetFeed switched off as a source: no page check');
  disabled = [];

  store.wardenone_tweetfeed_urls.cachedAt = Date.now() - 8 * 24 * 60 * 60 * 1000;
  api.reset();
  ok(!(await api.index(cfg)), 'a set older than a week is not used');

  const scheduler = slice('function scheduleUpdates(', '// Retry transient feed failures');
  ok(/TWEETFEED_FRESH_ALARM, \{ periodInMinutes: TWEETFEED_FRESH_PERIOD_MIN \}/.test(scheduler), 'the four hour alarm is scheduled');
  ok(/TWEETFEED_FRESH_PERIOD_MIN = 240;/.test(source), 'every four hours');
  ok(/alarm\.name === TWEETFEED_FRESH_ALARM\) refreshTweetFeedFresh\(\)/.test(source), 'the alarm runs the refresh');
  const verdict = slice('async function localPhishingUrlVerdict(', 'function ipv4FromMappedIpv6(');
  ok(/phishingUrlIndexHas\(tweetUrls, candidate\) \|\| tweetFeedHostListed\(tweetUrls/.test(verdict), 'the page check reads both');
  ok(/if \(tweetFeed\) await storeTweetFeedFresh\(text, hash\);/.test(source), 'the daily rebuild refreshes the set after its integrity check');
  ok(/'wardenone_tweetfeed_urls'/.test(source.slice(source.indexOf('const PRIVACY_STORE_POLICY = '))), 'the stored set is in the storage policy');
  ok(/cache: 'no-cache'/.test(slice('async function fetchRemoteListTextRaw(', '// Session rule ID')), 'list fetches revalidate instead of downloading again');
  /* Phishunt: whole free hosting tenants become host rules; every other link is matched exactly. */
  const phishuntText = [
    'https://kuc0inlgin2.gitbook.io/us',
    'https://trezorsuite-app.gitbook.io',
    'https://gitbook.io/phish-path',
    'https://github.com/someone/repo/login.html',
    'https://hacked-bakery.example.com/wp-content/plugins/x/login.php',
    'not a link',
  ].join('\n');
  const compiledPh = api.compilePhishunt(phishuntText);
  ok(JSON.stringify(compiledPh.domains.sort()) === JSON.stringify(['kuc0inlgin2.gitbook.io', 'trezorsuite-app.gitbook.io']),
    'only whole tenants become host rules: ' + JSON.stringify(compiledPh.domains));
  store.cfg = cfg;
  fetchText = phishuntText;
  r = await api.phishunt.refresh();
  ok(r.ok && r.hosts === 2 && r.links === 4, 'Phishunt refresh stores tenants and links (a bare tenant is a host, not a link): ' + JSON.stringify(r));
  const ph = await api.phishunt.get(cfg);
  ok(api.host(ph, 'kuc0inlgin2.gitbook.io') && api.host(ph, 'trezorsuite-app.gitbook.io'), 'a listed tenant is caught on any page');
  ok(!api.host(ph, 'gitbook.io') && !api.host(ph, 'docs.gitbook.io') && !api.host(ph, 'kucoin.gitbook.io'), 'the platform and other tenants are not');
  ok(api.has(ph, 'https://hacked-bakery.example.com/wp-content/plugins/x/login.php'), 'a link on an ordinary site matches exactly');
  ok(!api.has(ph, 'https://hacked-bakery.example.com/') && !api.host(ph, 'hacked-bakery.example.com'), 'and the rest of that site is untouched');
  ok(!api.has(ph, 'https://github.com/someone/repo'), 'a shared host is never widened');
  disabled = [context.PHISHUNT_FEED_URL];
  ok(!(await api.phishunt.get(cfg)), 'Phishunt switched off as a source: no page check');
  disabled = [];
  ok(/const MALWARE_LISTS = \[[\s\S]*?'https:\/\/phishunt\.io\/feed\.txt'/.test(source), 'Phishunt is a dangerous site list');
  ok(/phishunt \? compilePhishuntSource\(text\)/.test(source) && /if \(phishunt\) await PHISHUNT_FRESH\.store\(text, hash\);/.test(source), 'the daily rebuild compiles and stores it');
  ok(/PHISHUNT_FRESH_ALARM, \{ periodInMinutes: PHISHUNT_FRESH_PERIOD_MIN \}/.test(scheduler) && /PHISHUNT_FRESH_PERIOD_MIN = 60;/.test(source), 'checked every hour');
  ok(/alarm\.name === PHISHUNT_FRESH_ALARM\) PHISHUNT_FRESH\.refresh\(\)/.test(source), 'the hourly alarm runs the refresh');
  ok(/freshFeedHostListed\(phishunt, trustHostFromUrl\(candidate\)\)/.test(verdict) && /'Phishunt reports'/.test(verdict), 'the page check reads Phishunt');
  ok(/feed\.tenants && feed\.tenants\.has\(/.test(verdict) && /tenants\.add\(tenant\)/.test(slice('function buildOpenPhishFeed(', '/* OpenPhish')), 'OpenPhish tenants count on any page');
  ok(/'wardenone_phishunt_urls'/.test(source.slice(source.indexOf('const PRIVACY_STORE_POLICY = '))), 'the Phishunt set is in the storage policy');
  console.log('[ok] TweetFeed and Phishunt fresh checks passed (' + checks + ' checks)');
})().catch((e) => { console.error(e); process.exit(1); });

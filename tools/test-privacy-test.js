/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Derive self-test verdicts from MAIN/ISOLATED readings, using settings only to explain intentional exposure.
   Run: node tools/test-privacy-test.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PAGE_JS = fs.readFileSync(layoutPath(ROOT, 'privacy-test.js'), 'utf8');
const PAGE_HTML = fs.readFileSync(layoutPath(ROOT, 'privacy-test.html'), 'utf8');
const PROBE = fs.readFileSync(layoutPath(ROOT, 'privacy-probe.js'), 'utf8');
const BG = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const POPUP_JS = fs.readFileSync(layoutPath(ROOT, 'popup.js'), 'utf8');

let failed = 0;
function check(what, ok, why) {
  if (ok) return;
  failed++;
  console.error('[fail] ' + what + (why === undefined ? '' : ' -- ' + why));
}

/* The verdict logic, run for real. Sliced from the first helper to the renderer, so the
   scoring and every per-surface rule come from the shipped file. */
const start = PAGE_JS.indexOf('function same(a, b) {');
const end = PAGE_JS.indexOf('function render(rows, data) {');
const sliceable = start > 0 && end > start;
check('the verdict logic is where the slice expects it', sliceable);
if (!sliceable) { console.error('privacy test: ' + failed + ' failed'); process.exit(1); }
const sandbox = { JSON, Object, String, Number, Boolean, Array, Math, console };
vm.createContext(sandbox);
vm.runInContext(PAGE_JS.slice(start, end)
  + ';globalThis.__compare = compare;globalThis.__build = buildChecks;globalThis.__score = score;',
  sandbox, { filename: 'privacy-test.js:verdicts' });
const compare = sandbox.__compare;
const build = sandbox.__build;
const scoreOf = sandbox.__score;

/* ---- the verdict follows the reading, never the setting -------------------- */
{
  check('different readings are protected, whatever the setting says',
    compare('aaa', 'bbb', false).verdict === 'protected',
    'the switch being off cannot unmake a difference that was measured');
  check('identical readings are never protected',
    compare('aaa', 'aaa', true).verdict !== 'protected');
}
{
  /* The distinction the settings exist for, and the only thing they are allowed to do. */
  check('unchanged with the shield ON is exposed', compare('x', 'x', true).verdict === 'exposed');
  check('unchanged with the shield OFF is allowed by design',
    compare('x', 'x', false).verdict === 'design',
    'crying wolf over a choice somebody made is how a report becomes fearware');
}
{
  check('absent on both sides is not a failure',
    compare(null, null, true).verdict === 'design',
    'a browser that does not offer a surface has exposed nothing');
  check('a probe that answered in neither run is untested',
    compare(undefined, undefined, true).verdict === 'untested');
}
check('no verdict is derived from a setting alone',
  !/settings\.[a-zA-Z]+ \?\s*'protected'/.test(PAGE_JS)
  && !/verdict: 'protected'[^\n]*settings/.test(PAGE_JS),
  'reading a switch and printing a tick is the thing this page argues against');

/* ---- whole reports, built from readings that disagree with the settings ----- */
function report(shielded, bare, settings, extra) {
  return build({ shielded: shielded || {}, bare: bare || {}, settings: settings || {}, ...(extra || {}) });
}
function verdictOf(rows, name) {
  const row = rows.find((r) => r.name === name);
  return row ? row.verdict : '(missing)';
}
{
  const rows = report(
    { canvas2d: 'shielded-hash', webgl: { vendor: 'X', renderer: 'Y', version: 'v' } },
    { canvas2d: 'real-hash', webgl: { vendor: 'NVIDIA', renderer: 'RTX', version: 'v' } },
    { antiFingerprintNoise: false },
  );
  check('a canvas that really was changed reads protected even with the shield reported off',
    verdictOf(rows, 'Canvas fingerprinting') === 'protected',
    'the measurement is the evidence; the setting is only a label');
  check('and so does the GPU', verdictOf(rows, 'GPU identity (WebGL)') === 'protected');
}
{
  const same = { canvas2d: 'real-hash' };
  const on = report(same, { canvas2d: 'real-hash' }, { antiFingerprintNoise: true });
  const off = report(same, { canvas2d: 'real-hash' }, { antiFingerprintNoise: false });
  check('an unchanged canvas with the shield on is exposed',
    verdictOf(on, 'Canvas fingerprinting') === 'exposed');
  check('the same reading with the shield off is not',
    verdictOf(off, 'Canvas fingerprinting') === 'design');
}

/* ---- the probes that measure what WardenOne does TO the page ---------------- */
{
  const rows = report({ linkPing: { pingSurvived: false, hrefIntact: true } }, {}, { unshimLinks: true });
  check('a stripped ping reads protected', verdictOf(rows, 'Hyperlink auditing (a ping)') === 'protected');
}
{
  const rows = report({ linkPing: { pingSurvived: true, hrefIntact: true } }, {}, { unshimLinks: true });
  check('a surviving ping with cleaning on reads exposed',
    verdictOf(rows, 'Hyperlink auditing (a ping)') === 'exposed');
}
{
  const rows = report({ linkPing: { pingSurvived: false, hrefIntact: false } }, {}, { unshimLinks: true });
  check('a link whose destination was altered is a failure, not a success',
    verdictOf(rows, 'Hyperlink auditing (a ping)') === 'exposed',
    'removing the beacon is the job; changing where the link goes is damage');
}
/* Links are cleaned as they are followed (installed rules), never on the page, so the page's link
   stays intact and the verdict comes from what the rules would send. */
const PAGE_LINK = { utmGone: false, fbclidGone: false, idKept: true, href: 'https://example.invalid/item?utm_source=probe&fbclid=probe&id=7' };
const linkVerdict = (sent, settings) => verdictOf(report({ linkParams: PAGE_LINK }, {}, settings || { stripTrackingParams: true },
  sent === undefined ? {} : { linkCleaning: { url: sent, rules: 7 } }), 'Tracking parameters on links');
check('both tracking parameters removed on the way out, the link\'s own kept, reads protected',
  linkVerdict('https://example.invalid/item?id=7') === 'protected');
check('one of two removed reads partly protected, not protected',
  linkVerdict('https://example.invalid/item?fbclid=probe&id=7') === 'partial');
check("a cleaner that would drop the link's OWN parameter is reported as exposed",
  linkVerdict('https://example.invalid/item') === 'exposed', 'a cleaner that breaks the link is not a stronger cleaner');
check('missing cleaning rules with the switch on read exposed, whatever the setting says',
  linkVerdict(undefined) === 'exposed' && linkVerdict('https://example.invalid/item?utm_source=probe&fbclid=probe&id=7') === 'exposed');
check('switched off is by design, not a failure',
  linkVerdict(undefined, { stripTrackingParams: false }) === 'design');
{
  const rows = report({ linkParams: { utmGone: false, fbclidGone: false, idKept: false, href: 'x' } },
    {}, { stripTrackingParams: true }, { linkCleaning: { url: 'https://example.invalid/item?id=7', rules: 7 } });
  check("editing the page's own link is a failure even when navigation cleaning works",
    verdictOf(rows, 'Tracking parameters on links') === 'exposed');
}
check('the worker reports what its installed link rules send for the probe link',
  /linkCleanApply\(await getDynamicRulesInBand\(LINK_CLEAN_RULE_BASE, LINK_CLEAN_RULES_BUDGET\)/.test(BG) && /\blinkCleaning,\n/.test(BG));
{
  const rows = report({ historyParams: { utmGone: true, ownParamKept: false } }, {}, { stripTrackingParams: true });
  check('a history cleaner that eats the app\'s own parameter is a failure',
    verdictOf(rows, 'Tracking parameters added by the site (pushState)') === 'exposed');
}

/* ---- local addresses -------------------------------------------------------- */
for (const blockWebRTCLeak of [false, true]) {
  for (const blockSuspiciousWebRTC of [false, true]) {
    for (const scope of [{ enabled: true }, { enabled: false }, { enabled: true, allowlisted: true }]) {
      const settings = { ...scope, blockWebRTCLeak, blockSuspiciousWebRTC };
      const active = scope.enabled && !scope.allowlisted && blockWebRTCLeak && blockSuspiciousWebRTC;
      const address = { webrtcLocalIps: { available: true, ips: ['192.168.1.5'] } };
      const empty = { webrtcLocalIps: { available: true, ips: [] } };
      for (const [shielded, bare, expected] of [
        [address, address, active ? 'exposed' : 'design'],
        [empty, address, 'protected'],
        [empty, empty, 'minimal'],
        [{}, address, 'untested'],
        [address, {}, 'untested'],
        [{ errors: { webrtcLocalIps: 'offer failed' } }, address, 'untested'],
        [address, { errors: { webrtcLocalIps: 'offer failed' } }, 'untested'],
      ]) {
        const rows = report(shielded, bare, settings);
        check('WebRTC choice and measurement matrix: ' + JSON.stringify(settings) + ' / ' + expected,
          verdictOf(rows, 'Local network addresses (WebRTC)') === expected);
      }
    }
  }
}
{
  const start = BG.indexOf('function privacyTestSettings(');
  const end = BG.indexOf('\nchrome.runtime.onMessage.addListener(', start);
  check('worker settings helper exists', start >= 0 && end > start);
  const worker = { activeAllowlist: (cfg) => cfg.allowlist || [],
    hostMatchesAllowlist: (host, list) => list.some((site) => worker.hostMatchesSite(host, site)) };
  vm.createContext(worker);
  vm.runInContext(fs.readFileSync(layoutPath(ROOT, 'domain-utils.js'), 'utf8')
    + BG.slice(start, end) + '\nglobalThis.settingsFor = privacyTestSettings;', worker);
  const base = { enabled: true, blockWebRTCLeak: true, blockSuspiciousWebRTC: true, allowlist: [] };
  for (const key of ['enabled', 'blockWebRTCLeak', 'blockSuspiciousWebRTC']) {
    const cfg = { ...base, siteOverrides: { 'audit.net': { [key]: false } } };
    check('site exception reaches self-test: ' + key, worker.settingsFor(cfg, 'sub.audit.net')[key] === false);
    check('site exception stays host-scoped: ' + key, worker.settingsFor(cfg, 'other.net')[key] === true);
    check('diagnostic does not mutate stored choice: ' + key, cfg[key] === true);
  }
  const cfg = { ...base, blockSuspiciousWebRTC: false,
    siteOverrides: { 'audit.net': { blockSuspiciousWebRTC: true } } };
  check('site settings cannot enable globally disabled hardening', worker.settingsFor(cfg, 'audit.net').blockSuspiciousWebRTC === false);
  check('site allowlist reaches self-test', worker.settingsFor({ ...base, allowlist: ['audit.net'] }, 'sub.audit.net').allowlisted === true);
  check('worker uses the resolved settings in its response', /settings: privacyTestSettings\(cfg, new URL\(tab\.url\)\.hostname\)/.test(BG));
}
{
  const rows = report({}, {}, {});
  check('missing WebRTC and font probes are untested',
    verdictOf(rows, 'Local network addresses (WebRTC)') === 'untested'
      && verdictOf(rows, 'Installed fonts') === 'untested');
  check('missing probes cannot fabricate a 100% headline', scoreOf(rows) === null);
}
{
  const absent = { webrtcLocalIps: { available: false, ips: [] }, fonts: { available: false } };
  const rows = report(absent, absent, {});
  check('browser-absent WebRTC and font APIs are allowed by design',
    verdictOf(rows, 'Local network addresses (WebRTC)') === 'design'
      && verdictOf(rows, 'Installed fonts') === 'design');
}
{
  const bare = { webrtcLocalIps: { available: true, ips: ['192.168.1.5'] }, fonts: { available: true } };
  const shielded = { webrtcLocalIps: { available: false, ips: [] }, fonts: { available: false } };
  const rows = report(shielded, bare, {});
  check('only a shielded absence against a bare capability is protected',
    verdictOf(rows, 'Local network addresses (WebRTC)') === 'protected'
      && verdictOf(rows, 'Installed fonts') === 'protected');
}
{
  const rows = report({ errors: { webrtcLocalIps: 'offer failed', fonts: 'permission check failed' } },
    { webrtcLocalIps: { available: true, ips: [] }, fonts: { available: true } }, {});
  check('probe errors stay visible and untested',
    verdictOf(rows, 'Local network addresses (WebRTC)') === 'untested'
      && verdictOf(rows, 'Installed fonts') === 'untested'
      && rows.some((r) => /offer failed/.test(r.why))
      && rows.some((r) => /permission check failed/.test(r.why)));
}

/* ---- what must stay untestable ---------------------------------------------- */
{
  const rows = report({}, {}, {});
  check('the referrer a third party sees is never graded',
    verdictOf(rows, 'Referrer sent to another site') === 'untested',
    'it can only be measured by a third party, and inventing a result is the dishonesty '
    + 'this whole page exists to argue against');
  check('third-party trackers are never graded either',
    verdictOf(rows, 'Third party trackers and cookies') === 'untested',
    'finding out whether a tracker is blocked by contacting one does the thing it checks');
  check('IP lookup endpoint blocking is not inferred from local ICE readings',
    verdictOf(rows, 'IP lookup services') === 'untested');
}
check('the page says what it deliberately cannot measure',
  /deliberately not here/i.test(PAGE_HTML) && /no server/i.test(PAGE_HTML));

/* ---- the score is honest ----------------------------------------------------- */
{
  const rows = [
    { verdict: 'protected' }, { verdict: 'protected' }, { verdict: 'exposed' },
    { verdict: 'design' }, { verdict: 'design' }, { verdict: 'untested' }, { verdict: 'minimal' },
  ];
  const s = scoreOf(rows);
  check('only measurable checks are counted', s.total === 3, JSON.stringify(s),
    'a score dragged down by a setting somebody chose is a score telling them to undo it');
  check('and the percentage is of those', s.percent === 67, JSON.stringify(s));
}
{
  check('a report with nothing measurable scores nothing rather than 100%',
    scoreOf([{ verdict: 'design' }, { verdict: 'untested' }]) === null,
    'an empty measurement is not a perfect one');
}
{
  const s = scoreOf([{ verdict: 'partial' }, { verdict: 'protected' }]);
  check('a partial counts as half', s.percent === 75, JSON.stringify(s));
}

/* ---- the probe itself --------------------------------------------------------- */
const probeCode = PROBE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
for (const forbidden of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'importScripts', 'WebSocket']) {
  check('the probe never reaches the network with ' + forbidden, probeCode.indexOf(forbidden) < 0,
    'a privacy test that phones out has failed its own subject');
}
check('the WebRTC probe uses no STUN server', /iceServers: \[\]/.test(PROBE),
  'a STUN lookup contacts a third party to find out whether you are leaking to third parties');
check('the probe puts the address bar back',
  /finally \{[\s\S]{0,400}history\.replaceState\(history\.state, '', original\)/.test(PROBE),
  'a test that leaves its own tracking parameters in the reader\'s address bar has failed '
  + 'at the one thing it was measuring');
check('and removes the nodes it added',
  (PROBE.match(/a\.remove\(\)/g) || []).length >= 2);
check('it never reads controller model names',
  !/\.id\b/.test(probeCode.slice(probeCode.indexOf("safe('gamepads'"), probeCode.indexOf("safe('mediaCapabilities'"))),
  'copying the fingerprint into the report is not a way to warn about the fingerprint');
check('it does not raise a permission prompt for fonts',
  /called: false/.test(PROBE) && !/queryLocalFonts\(\)/.test(probeCode),
  'a test that makes the browser ask for something is a test nobody runs twice');

/* ---- it measures a real page, not this one ------------------------------------ */
check('the probe is injected into a tab, in both worlds',
  /files: \['privacy-probe\.js'\], world: world/.test(BG)
  && /runIn\('MAIN'\)/.test(BG) && /runIn\('ISOLATED'\)/.test(BG),
  'content scripts do not run on extension pages, so measuring this page would report '
  + 'every shield missing -- truthfully and uselessly');
check('the two runs are sequential, not overlapped',
  /const shielded = await runIn\('MAIN'\);\s*const bare = await runIn\('ISOLATED'\);/.test(BG),
  'both copies write into the same document and one restores the address bar');
check('it refuses a tab that is not an ordinary web page',
  /not an ordinary web page/.test(BG));
check('the handler is extension-page only',
  /kind === 'privacy-test-run'[\s\S]{0,220}messageSenderIsExtensionPage\(sender\)/.test(BG),
  'a web page able to ask for this would get a survey of the reader\'s machine');
check('the popup passes the tab it was opened from',
  /privacy-test\.html'\)\s*\+ '\?tab='/.test(POPUP_JS));
check('the page tells the reader which tab it measured',
  /Measured on /.test(PAGE_JS) && /Will measure the page in your other tab/.test(PAGE_JS));
check('an allowlisted site is explained rather than scored as broken',
  /allowlisted/.test(PAGE_JS) && /That is the allowlist working, not a fault/.test(PAGE_JS));
check('a failure offers Verify & repair',
  /Verify & repair/.test(PAGE_JS),
  'the self-test finds it from outside, Verify & repair looks inside -- they are halves '
  + 'of the same answer');
check('and only when something actually failed',
  /if \(exposed\.length\) \{/.test(PAGE_JS),
  'offering to repair a working extension is noise');

if (failed) {
  console.error('privacy test: ' + failed + ' failed');
  process.exit(1);
}
console.log('privacy test: all checks passed');

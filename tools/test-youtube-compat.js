/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Keep YouTube’s paused protections explicit and disclose the same list the engine applies.
   Run: node tools/test-youtube-compat.js */
'use strict';

const fs = require('fs');
const vm = require('vm');

const SRC = fs.readFileSync('src/content.js', 'utf8');
const MIN = fs.readFileSync('extension/content.min.js', 'utf8');
let failed = 0;

function check(what, ok, why) {
  if (ok) return;
  failed++;
  console.error('[fail] ' + what + (why ? ' -- ' + why : ''));
}

/* ---- the shipped pause list ------------------------------------------- */
const a = MIN.indexOf('const YT_COMPAT_PAUSED=[');
const b = MIN.indexOf('],WO={}', a);
check('the pause list is in the shipped engine', a >= 0 && b > a);
if (a < 0 || b < a) { console.error('youtube compat: cannot continue'); process.exit(2); }
const box = {};
vm.createContext(box);
vm.runInContext(MIN.slice(a, b + 1) + ';globalThis.L=YT_COMPAT_PAUSED;', box,
  { filename: 'content.min.js:yt-compat' });
const PAUSED = box.L;

check('it is a non-empty list of names', Array.isArray(PAUSED) && PAUSED.length > 0);
check('every entry is a string', PAUSED.every((k) => typeof k === 'string' && k));

/* ---- the real defaults ------------------------------------------------- */
const region = SRC.slice(SRC.indexOf('enabled:!0'), SRC.indexOf('enabled:!0') + 14000);
const defaults = {};
for (const m of region.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*):(!0|!1),?$/gm)) {
  defaults[m[1]] = m[2] === '!0';
}
check('the defaults block was found', Object.keys(defaults).length > 50,
  'got ' + Object.keys(defaults).length + ' keys');

/* Every paused name must be a real setting. A typo would silently pause
   nothing, which is the failure mode this whole file exists to prevent. */
const unknown = PAUSED.filter((k) => typeof defaults[k] !== 'boolean');
check('every paused name is a real boolean setting', unknown.length === 0,
  'unknown: ' + unknown.join(', '));

/* ---- what the list means for a default install ------------------------- *
 * This applies the shipped LIST to the shipped DEFAULTS. The other half -- that
 * the engine's branch really applies the list and nothing else -- is pinned in
 * tools/test-engine-config-ownership.js, which boots the actual config chain for
 * www.youtube.com and reads WO back. Verified: reintroducing the blanket kill
 * there fails two of its checks. Keep both; this one alone would not notice a
 * branch that ignored the list. */
const derived = Object.assign({}, defaults);
for (const k of PAUSED) if (typeof derived[k] === 'boolean') derived[k] = false;
const liveOnYouTube = Object.keys(derived).filter((k) => derived[k]);

/* The regression this file was written for. Before, exactly two survived. */
check('YouTube is no longer stripped back to two protections',
  liveOnYouTube.length > 30,
  'only ' + liveOnYouTube.length + ' live; the blanket kill is back');

/* Named protections that must be live on YouTube. Each was silently off, and
   each is one the popup claims is on. cleanCopyLinks is the sharpest: the
   right-click "Copy clean link" entry and the automatic copy cleaning are the
   same feature, and a YouTube watch URL is the exact case it was built for. */
for (const key of [
  'enabled', 'cleanCopyLinks', 'stripTrackingParams', 'unshimLinks',
  'detectPhishing', 'blockTrackers', 'blockThirdPartyCookies',
  'sessionShield', 'blockTokenExfil', 'detectSkimmers', 'paymentCardGuard',
  'intranetProtection', 'blockGrabberResources', 'blockCameraMic',
  'blockScreenCapture', 'blockGeolocation', 'formTrapDetector',
  'fingerprintProbeDetection', 'blockFingerprintScripts',
]) {
  check('YouTube keeps ' + key, derived[key] === true,
    'the popup shows it as on, so it has to be on');
}

/* enabled:false was the self-defeating part -- it killed adShield and
   scriptletEngine through scriptletRuntimeOn after the branch restored them. */
check('scriptletRuntimeOn still reads WO.enabled first',
  /scriptletRuntimeOn=\(\)=>!!\(WO\.enabled&&WO\.adShield&&WO\.scriptletEngine\)/.test(MIN),
  'if this changes, the reason enabled:false was harmful changes with it');
check('so the derivation must leave enabled on', derived.enabled === true,
  'enabled:false silently disabled the ad blocking the branch tried to keep');

/* And the things that genuinely do break a video page must STAY paused. This is
   the other direction: restoring these would break playback or navigation. */
for (const key of [
  'removeOverlays', 'autoRejectConsent', 'blockAutoplay', 'mediaShield',
  'fullscreenGuard', 'blockGesturelessNav', 'blockMetaRefresh',
  'detectRedirectChains', 'gateAdultSites', 'antiClickjacking',
]) {
  check('YouTube still pauses ' + key, derived[key] === false,
    'this one can break playback or the page\'s own navigation');
}

/* The blanket form must not come back. */
check('nothing turns every boolean off wholesale any more',
  !/for\(const k of Object\.keys\(safe\)\)"boolean"==typeof safe\[k\]&&\(safe\[k\]=!1\);\s*safe\.adShield/.test(MIN),
  'the blanket kill is what hid 64 paused protections');
check('the branch marks itself for the popup',
  /safe\.__youtubeCompatibilityMode=!0/.test(MIN));

/* Only YouTube and university and school sites pause anything, each by its own
   named list (tools/test-education-compat.js covers the second). Amazon and Shopify used to
   take a much larger exit -- the runtime returned before installing, and the
   config derivation turned every boolean off -- while both still stamped
   __wardenOneInstalled, so the tab reported itself protected. Removed. */
check('no host takes a whole-engine compatibility exit',
  !/__amazonCompatibilityMode/.test(MIN)
    && !/if\(__woAmazonHost\.test\(location\.hostname\)\|\|\/\(\^\|\\.\)shopify/.test(MIN),
  'a site-wide off switch is exactly what this file exists to prevent');
check('and there is one derived config, not one per site',
  (MIN.match(/const safe=Object\.assign\(\{\},cfg\);/g) || []).length === 1,
  'a second derived copy means a second site is being quietly stripped');

{
  const helper = SRC.match(/const youtubeAdUiPaused=[^;]+;/);
  check('the shared YouTube ad UI gate exists', !!helper);
  if (helper) for (const [name, media, youtube, ready, feature, expected] of [
    ['paused YouTube', true, true, true, false, true],
    ['YouTube awaiting config', true, true, false, true, true],
    ['active YouTube', true, true, true, true, false],
    ['other media host', true, false, true, false, false],
    ['ordinary site', false, false, true, false, false],
  ]) {
    const ctx = { trustedMediaHost: media, WO: { __youtubeCompatibilityMode: youtube, scriptletEngine: feature }, __woConfigStore: { __configReady: ready } };
    vm.createContext(ctx); vm.runInContext(helper[0] + 'this.paused=youtubeAdUiPaused();', ctx);
    check(name + ' uses the correct ad UI state', ctx.paused === expected);
  }
  check('the general cosmetic engine waits at execution and retries after configuration',
    SRC.includes('if(WO.adShield)try{') && SRC.includes('woOn(document,"wo-config-change",maybeStartAdshieldCosmetics)')
      && /maybeStartAdshieldCosmetics=\(\)=>\{\s*if\([^\n]*youtubeAdUiPaused\(\)/.test(SRC)
      && /requestAndApply=\(\)=>\{\s*try\{\s*if\(youtubeAdUiPaused\(\)\)/.test(SRC));
  const startCosmetics = SRC.indexOf('      let adshieldCosmeticsStarted=!1;');
  const endCosmetics = SRC.indexOf('      maybeStartAdshieldCosmetics(),', startCosmetics);
  check('the deferred cosmetic initializer remains locatable', startCosmetics >= 0 && endCosmetics > startCosmetics);
  if (startCosmetics >= 0 && endCosmetics > startCosmetics) {
    let paused = true, requests = 0;
    const ctx = { document: { documentElement: {} }, youtubeAdUiPaused: () => paused,
      allowGoogleSearchCosmetics: () => true, requestAndApply: () => { requests++; } };
    vm.createContext(ctx);
    vm.runInContext(SRC.slice(startCosmetics, endCosmetics) + 'this.start=maybeStartAdshieldCosmetics;', ctx);
    ctx.start(); check('a pending YouTube config does not start cosmetics', requests === 0);
    paused = false; ctx.start(); ctx.start();
    check('authenticated activation starts cosmetics once after the initial attempt', requests === 1);
  }
  const from = SRC.indexOf('        const __woMaybeAdCollapse=()=>{');
  const end = SRC.indexOf('      __woMaybeAdCollapse(),', from);
  check('the generic ad collapse path remains locatable', from >= 0 && end > from);
  if (helper && from >= 0 && end > from) for (const paused of [true, false]) {
    let styles = 0;
    const ctx = {
      WO: { adShield: true }, trustedMediaHost: true, __woConfigStore: { __configReady: true },
      __woAdCollapseStarted: false,
      document: { readyState: 'complete', createElement: () => ({}), head: { appendChild() { styles++; } }, querySelectorAll: () => [] },
      isGoogleSearchResults: () => false, woOn() {}, woObserve() {}, __woIdle: fn => fn(), __woAfterParse: fn => fn(), setTimeout,
    };
    ctx.WO.__youtubeCompatibilityMode = true; ctx.WO.scriptletEngine = !paused;
    vm.createContext(ctx); vm.runInContext(helper[0] + SRC.slice(from, end) + '__woMaybeAdCollapse();', ctx);
    check((paused ? 'paused' : 'active') + ' YouTube generic ad styles', styles === (paused ? 0 : 1));
  }
}

if (failed) {
  console.error('youtube compat: ' + failed + ' failed');
  process.exit(1);
}
console.log('youtube compat: all checks passed (' + liveOnYouTube.length
  + ' protections live on YouTube, ' + PAUSED.length + ' paused by name)');

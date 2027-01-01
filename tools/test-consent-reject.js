/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
'use strict';

const fs = require('fs');
const vm = require('vm');
const { installPlatformGlobals } = require('./lib/engine-ambient.js');

const src = fs.readFileSync('src/content.js', 'utf8');
const min = fs.readFileSync('extension/content.min.js', 'utf8') + '\n' + fs.readFileSync('extension/content-deferred.min.js', 'utf8');
const consent = fs.readFileSync('extension/consent-reject.js', 'utf8');
const background = fs.readFileSync('extension/background.js', 'utf8');

let pass = 0;
let fail = 0;

function check(name, cond, extra) {
  if (cond) {
    pass++;
    console.log('  ok  - ' + name);
    return;
  }
  fail++;
  console.log('  FAIL - ' + name + (extra ? ' :: ' + extra : ''));
}

function runConsentDialog(dialogText, labels, scheduled, options = {}) {
  const clicks = [];
  const rect = (width, height) => ({ width, height, top: 40, left: 50, right: 50 + width, bottom: 40 + height });
  let dialog;
  const controls = labels.map((entry) => {
    if (entry && typeof entry === 'object' && entry.checkbox) {
      const box = {
        nodeType: 1,
        tagName: 'INPUT',
        type: 'checkbox',
        checked: !!entry.checked,
        innerText: '',
        textContent: '',
        className: '',
        name: '',
        id: '',
        isConnected: true,
        parentElement: null,
        getAttribute(attr) { return attr === 'type' ? 'checkbox' : attr === 'aria-label' ? entry.checkbox : null; },
        hasAttribute(attr) { return attr === 'type' || attr === 'aria-label'; },
        getBoundingClientRect() { return options.hidden ? rect(0, 0) : rect(20, 20); },
        querySelectorAll() { return []; },
        closest() { return null; },
        focus() {},
        click() {
          if (!entry.stuck) box.checked = !box.checked;
          clicks.push('checkbox:' + entry.checkbox + '=' + box.checked);
          if (options.onClick) options.onClick();
        },
      };
      return box;
    }
    const label = String(entry);
    return {
      nodeType: 1,
      tagName: 'BUTTON',
      type: 'button',
      innerText: label,
      textContent: label,
      className: '',
      name: '',
      id: '',
      isConnected: true,
      parentElement: null,
      getAttribute() { return null; },
      hasAttribute() { return false; },
      getBoundingClientRect() { return options.hidden ? rect(0, 0) : rect(180, 48); },
      querySelectorAll() { return []; },
      closest() { return null; },
      focus() {},
      click() { clicks.push(label); if (options.onClick) options.onClick(); },
    };
  });

  dialog = {
    nodeType: 1,
    tagName: 'DIV',
    innerText: dialogText,
    textContent: dialogText,
    className: 'surface',
    name: '',
    id: '',
    isConnected: true,
    parentElement: null,
    getAttribute(name) { return name === 'role' && !options.generic ? 'dialog' : null; },
    hasAttributes() { return !options.generic; },
    hasAttribute() { return false; },
    getBoundingClientRect() {
      if (options.hidden) return rect(0, 0);
      if (options.offscreen) return { width: 140, height: 24, top: 1200, bottom: 1224, left: 50, right: 190 };
      return options.small ? rect(140, 24) : rect(820, 650);
    },
    querySelectorAll(selector) {
      const sel = String(selector);
      if (sel.startsWith('button')) return controls;
      if (sel.startsWith('input[type="checkbox"]')) return controls.filter((c) => c.tagName === 'INPUT');
      return [];
    },
  };
  controls.forEach((control) => { control.parentElement = dialog; });

  const body = {
    nodeType: 1,
    tagName: 'BODY',
    innerText: dialogText,
    textContent: dialogText,
    isConnected: true,
    parentElement: null,
    hasAttributes() { return false; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return rect(1000, 800); },
    getAttribute() { return null; },
  };
  const html = {
    nodeType: 1,
    tagName: 'HTML',
    innerText: dialogText,
    textContent: dialogText,
    isConnected: true,
    parentElement: null,
    hasAttributes() { return false; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return rect(1000, 800); },
    getAttribute() { return null; },
  };
  dialog.parentElement = body;
  body.parentElement = html;

  const document = {
    nodeType: 9,
    documentElement: html,
    body,
    querySelectorAll(selector) {
      const value = String(selector);
      if (value.includes('[role="dialog"]')) return options.generic ? [] : [dialog];
      if (value.startsWith('button')) return controls;
      return [];
    },
    /* consent-reject walks every element for its containers; the dialog matches by its role. */
    getElementsByTagName(tag) { return tag === '*' ? [html, body, dialog] : []; },
    createTreeWalker() {
      if (options.stats) options.stats.rootWalks = (options.stats.rootWalks || 0) + 1;
      return { nextNode() { return null; } };
    },
    addEventListener() {},
  };
  const window = {};
  window.top = window;

  const context = {
    window,
    document,
    location: {
      hostname: 'consent-fixture.invalid',
      pathname: '/prompt',
      href: 'https://consent-fixture.invalid/prompt',
      origin: 'https://consent-fixture.invalid',
    },
    innerWidth: 1000,
    innerHeight: 800,
    URL,
    CSS: { escape(value) { return String(value); } },
    getComputedStyle(el) {
      if (options.stats && controls.includes(el)) options.stats.controlStyles++;
      return {
        display: 'block',
        visibility: 'visible',
        opacity: '1',
        position: el === dialog ? 'fixed' : 'static',
      };
    },
    MutationObserver: class {
      constructor(fn) { this.fn = fn; this.targets = new Set(); if (options.observers) options.observers.push(this); }
      observe(target) { this.targets.add(target); }
      disconnect() { this.targets.clear(); }
    },
    chrome: {
      storage: {
        local: { get(_key, done) { done({ wardenone_config: { enabled: true, autoRejectConsent: true } }); } },
        onChanged: { addListener() {} },
      },
      runtime: {
        lastError: null,
        sendMessage(message, done) {
          if (options.messages) options.messages.push(message);
          if (message && message.kind === 'content-config-get' && typeof done === 'function') {
            done({ ok: true, overrides: Object.assign({ enabled: true, autoRejectConsent: true }, options.overrides || {}) });
          }
        },
      },
    },
    requestAnimationFrame(fn) { fn(); },
    setTimeout(fn, delay) {
      if (scheduled) scheduled.push(delay);
      if (options.timers) options.timers.push({ fn, delay });
      if (delay === 0) fn();
      return 1;
    },
    setInterval(fn, delay) { if (options.intervals) options.intervals.push({ fn, delay }); return 1; },
    clearInterval(id) { if (options.clearedIntervals) options.clearedIntervals.push(id); },
    console,
    Date: options.clock ? class extends Date { static now() { return options.clock.now; } } : Date,
    Set,
    WeakSet,
  };
  /* The teardown registry at the top of the file needs AbortController and friends, which a bare
     vm sandbox does not have. One place answers for those. */
  installPlatformGlobals(context);
  vm.runInNewContext(consent, context, { filename: 'consent-reject.js' });
  if (options.fixture) Object.assign(options.fixture, { dialog, controls, document, window });
  return clicks;
}

check('the shared page engine leaves auto rejection to the consent script',
  [src, min].every(engine => !/\b(?:REJECT_TEXT|releaseConsentLock)\b/.test(engine)));
check('legacy remove-overlays consent click helper no-ops in source',
  src.includes('clickConsentReject=root=>') && src.includes('try{\n          return!1;'));
check('legacy remove-overlays consent click helper no-ops in runtime',
  min.includes('clickConsentReject=root=>{try{return!1;'));

const protectMatch = consent.match(/const PROTECT_RE = ([^\n]+);/);
const protect = protectMatch ? protectMatch[1] : '';
[
  'payment',
  'billing',
  'checkout',
  'card',
  'password',
  'delete',
].forEach((word) => {
  check('consent reject protect regex includes ' + word, protect.toLowerCase().includes(word));
});

const excludeMatch = background.match(/const CONSENT_REJECT_EXCLUDE_MATCHES = \[([\s\S]*?)\];/);
const excludes = excludeMatch ? excludeMatch[1] : '';
[
  'checkout.stripe.com',
  'paypal.com',
  'adyen.com',
  'braintreepayments.com',
  'klarna.com',
  'cash.app',
].forEach((host) => {
  check('consent dynamic exclude list includes ' + host, excludes.includes(host));
});

check('dynamic consent registration uses excludeMatches',
  /excludeMatches: CONSENT_REJECT_EXCLUDE_MATCHES/.test(background));
check('dynamic consent registration persists across sessions',
  /persistAcrossSessions: true/.test(background));

check('consent reject refuses real navigation links',
  /function isUnsafeAutoClickLink/.test(consent)
    && /url\.origin !== location\.origin/.test(consent)
    && /url\.pathname !== location\.pathname/.test(consent)
    && /function clickControl\(el\)[\s\S]*isUnsafeAutoClickLink\(el\)/.test(consent));
check('consent reject treats legal and cookie-choice links as informational',
  /INFO_LINK_RE/.test(consent)
    && /cookie\\s\+choices\?/.test(consent)
    && /privacy\\s\+\(\?:notice\|policy\|choices\?\)/.test(consent)
    && /legal/.test(consent));
check('Twitch consent fast path cannot click navigational legal links',
  /function tryTwitchReject/.test(consent)
    && /\^reject\(\?:\\s\+all\)\?\$/.test(consent)
    && /!isUnsafeAutoClickLink\(el\)/.test(consent));

check('consent reject has an attribute-agnostic banner fallback for obfuscated bars (e.g. X BottomBar)',
  /function tryGenericReject/.test(consent)
    && /function consentBannerAncestor/.test(consent)
    && /if \(tryGenericReject\(roots, noteCandidate\)\) return;/.test(consent));
check('generic reject fallback still requires a safe reject control inside a real consent banner',
  /tryGenericReject[\s\S]*safeRejectCandidate\(el\)[\s\S]*consentBannerAncestor\(el\)/.test(consent)
    && /consentBannerAncestor[\s\S]*hasStrongConsentLanguage\(own\)[\s\S]*protectedContainerContext\(n, el\)/.test(consent));

const rejectTimers = [];
const auxiliaryAuthDialogClicks = runConsentDialog(
  'Before you continue. Sign in. We use cookies and data to maintain services, measure engagement, build an advertising profile, transfer data, and let you withdraw consent.',
  ['Reject all', 'Accept all', 'More options'],
  rejectTimers
);
check('an explicit consent decision pair is not suppressed by an unrelated authentication control',
  auxiliaryAuthDialogClicks.length === 1 && auxiliaryAuthDialogClicks[0] === 'Reject all',
  JSON.stringify(auxiliaryAuthDialogClicks));
check('a successful rejection does not schedule obsolete page-unlock retries',
  !rejectTimers.includes(250) && !rejectTimers.includes(900));

const ambiguousAuthDialogClicks = runConsentDialog(
  'Sign in to manage privacy preferences and cookie settings.',
  ['Reject all', 'Continue']
);
check('authentication context without a complete consent decision pair remains protected',
  ambiguousAuthDialogClicks.length === 0,
  JSON.stringify(ambiguousAuthDialogClicks));

const sensitiveDialogClicks = runConsentDialog(
  'Payment and billing profile. We use cookies and data for personalised ads.',
  ['Reject all', 'Accept all']
);
check('sensitive account context remains protected even when reject and accept labels coexist',
  sensitiveDialogClicks.length === 0,
  JSON.stringify(sensitiveDialogClicks));

/* Consent-or-pay walls, with the labels the Round 5 crawl met (2026-11-14): refusing there means paying, so nothing in
   the dialog may be pressed. Before this, the Guardian's "Reject all and subscribe" and Radio Times' "Reject & Pay"
   were clicked and the tab landed on a payment page. */
const PAY_WALLS = [
  ['theguardian.com', 'Personalised advertising - it is your choice. Accept personalised advertising and all cookies, or reject all and subscribe to Guardian Ad-Lite for £5 per month.', ['Accept all', 'Reject all and subscribe']],
  ['radiotimes.com', 'We use cookies and process personal data for advertising with our partners. Reject and pay with contentpass, or accept all.', ['Reject & Pay', 'Already a contentpass user? Log in here', 'Accept All & Continue']],
  ['thesun.co.uk', 'We and our partners use cookies and personal data for personalised advertising. You can pay to reject.', ['Pay to Reject FAQs', 'Pay to Reject', 'Accept']],
  ['independent.co.uk', 'We use cookies and personal data for personalised advertising and measurement.', ['PAY TO REMOVE ADS', 'ALREADY A PAYING SUBSCRIBER? LOG IN', 'ACCEPT']],
  ['priced variant', 'We use cookies and personal data for advertising with our partners. Reject all for €2.99, or accept all.', ['Reject all for €2.99', 'Manage options', 'Accept all']],
];
for (const [site, text, labels] of PAY_WALLS) {
  const messages = [];
  const clicks = runConsentDialog(text, labels, null, { messages });
  check('consent-or-pay wall left to the person: ' + site, clicks.length === 0, JSON.stringify(clicks));
  const left = messages.filter((m) => m && m.type === 'consent_outcome' && m.detail && m.detail.status === 'left');
  check('consent-or-pay wall logged once as left for the person: ' + site, left.length === 1 && /refuse by paying/.test(left[0].detail.why),
    JSON.stringify(messages.filter((m) => m && m.type === 'consent_outcome')));
}
/* The switch set for one site stops auto reject there (2026-11-21: it used to be ignored, so switching it off for a
   site to change a OneTrust choice still refused the banner). Other sites' switches and other keys change nothing. */
for (const [name, siteOverrides, want] of [
  ['auto reject off for this site', { 'consent-fixture.invalid': { autoRejectConsent: false } }, 0],
  ['WardenOne off for this site', { 'consent-fixture.invalid': { enabled: false } }, 0],
  ['written with www', { 'www.consent-fixture.invalid': { autoRejectConsent: false } }, 0],
  ['auto reject off for another site', { 'other.invalid': { autoRejectConsent: false } }, 1],
  ['another switch off for this site', { 'consent-fixture.invalid': { removeOverlays: false } }, 1],
  ['a lookalike parent', { 'fixture.invalid': { autoRejectConsent: false } }, 1],
]) {
  const clicks = runConsentDialog('We use cookies for analytics and advertising with our partners.', ['Reject all', 'Accept all'], null,
    { overrides: { siteOverrides } });
  check('site switch: ' + name, clicks.length === want, JSON.stringify(clicks));
}
/* Near misses: ordinary dialogs whose other controls merely contain the letters, or no payment at all, still reject. */
for (const [name, labels] of [
  ['display settings beside reject', ['Reject all', 'Accept all', 'Display settings']],
  ['privacy policy link beside reject', ['Reject all', 'Accept all', 'Privacy policy']],
  ['free text in a partner list label', ['Reject all', 'Accept all', 'Show 812 partners']],
  ['decline wording', ['Decline', 'Accept']],
]) {
  const messages = [];
  const clicks = runConsentDialog('We use cookies for analytics and advertising with our partners.', labels, null, { messages });
  check('ordinary consent dialog still rejected: ' + name, clicks.length === 1 && /^(Reject all|Decline)$/.test(clicks[0]), JSON.stringify(clicks));
  check('ordinary consent dialog is not logged as a pay wall: ' + name,
    !messages.some((m) => m && m.type === 'consent_outcome' && m.detail && m.detail.status === 'left'));
}
check('the final click helper refuses pay or subscribe controls on every path',
  /function clickControl\(el\) \{[\s\S]{0,260}offersPayment\(el\)/.test(consent));
check('known consent platform profiles skip consent-or-pay containers before choosing a control',
  /protectedContainerContext\(container, null\)\) continue;\s*if \(consentOrPay\(container, profile\)\) continue;/.test(consent));

const genericStats = { controlStyles: 0 };
const genericClicks = runConsentDialog('We use cookies for advertising. Choose Reject all or Accept all.',
  Array(150).fill('Visit').concat('Reject all'), null, { generic: true, stats: genericStats });
check('obfuscated consent banner still rejects after ordinary controls',
  genericClicks.length === 1 && genericClicks[0] === 'Reject all', JSON.stringify(genericClicks));
check('generic fallback checks labels before measuring ordinary controls',
  genericStats.controlStyles < 10, String(genericStats.controlStyles));

const emptyStats = { controlStyles: 0, rootWalks: 0 };
const emptyTimers = [];
runConsentDialog('An ordinary page', Array(150).fill('Visit'), null,
  { generic: true, stats: emptyStats, timers: emptyTimers });
const emptyWalks = emptyStats.rootWalks;
emptyTimers.find((timer) => timer.delay === 50).fn();
check('fast poll skips a full rescan when no banner candidate was present',
  emptyStats.rootWalks === emptyWalks, String(emptyStats.rootWalks));

const footerStats = { rootWalks: 0 };
const footerTimers = [];
runConsentDialog('Cookie statement', ['Visit'], null,
  { small: true, stats: footerStats, timers: footerTimers });
const footerWalks = footerStats.rootWalks;
footerTimers.find((timer) => timer.delay === 50).fn();
check('a visible cookie footer link does not keep full-page fast polling active',
  footerStats.rootWalks === footerWalks, String(footerStats.rootWalks));

const offscreenStats = { rootWalks: 0 };
const offscreenTimers = [];
runConsentDialog('Cookie statement', ['Visit'], null,
  { offscreen: true, stats: offscreenStats, timers: offscreenTimers });
const offscreenWalks = offscreenStats.rootWalks;
offscreenTimers.find((timer) => timer.delay === 50).fn();
check('an offscreen footer link does not keep full-page fast polling active',
  offscreenStats.rootWalks === offscreenWalks, String(offscreenStats.rootWalks));

const smallBannerClicks = runConsentDialog('We use cookies for advertising. Reject all Accept all.',
  ['Reject all', 'Accept all'], null, { small: true });
check('a compact named banner with a reject action still works',
  smallBannerClicks.length === 1 && smallBannerClicks[0] === 'Reject all',
  JSON.stringify(smallBannerClicks));

for (const generic of [false, true]) {
  const hidden = { generic, hidden: true, timers: [] };
  const hiddenClicks = runConsentDialog('We use cookies for advertising.', ['Reject all', 'Accept all'], null, hidden);
  hidden.hidden = false;
  hidden.timers.find((timer) => timer.delay === 50).fn();
  check((generic ? 'obfuscated' : 'named') + ' CSS-only banner reveal still receives a fast poll',
    hiddenClicks.length === 1 && hiddenClicks[0] === 'Reject all', JSON.stringify(hiddenClicks));
}

for (const reveal of ['style', 'hidden', 'reinsert']) {
  const options = { clock: { now: 10000 }, observers: [], timers: [], fixture: {} };
  options.onClick = () => { options.hidden = true; };
  const clicks = runConsentDialog('We use cookies for analytics and advertising.', ['Reject all', 'Accept all'], null, options);
  const { dialog, document } = options.fixture;
  const notify = records => { for (const observer of options.observers) if (observer.targets.size) observer.fn(records); };
  check(reveal + ': first appearance rejects once', clicks.length === 1);
  if (reveal === 'reinsert') {
    dialog.isConnected = false;
    notify([{ type: 'childList', target: document.body, addedNodes: [], removedNodes: [dialog] }]);
  }
  options.clock.now += 130000;
  options.timers.find(timer => timer.delay === 120000).fn();
  check(reveal + ': watcher stays available beyond initial discovery', options.observers.some(observer => observer.targets.has(document.documentElement)));
  options.hidden = false; dialog.isConnected = true;
  notify(reveal === 'reinsert' ? [{ type: 'childList', target: document.body, addedNodes: [dialog], removedNodes: [] }]
    : [{ type: 'attributes', attributeName: reveal, target: dialog }]);
  check(reveal + ': reused reject control works when the banner returns', clicks.length === 2, JSON.stringify(clicks));
  options.clock.now += 1500; options.hidden = false;
  notify([{ type: 'attributes', attributeName: reveal === 'reinsert' ? 'class' : reveal, target: dialog }]);
  check(reveal + ': further appearances keep rejecting', clicks.length === 3, JSON.stringify(clicks));
}
{
  const options = { clock: { now: 10000 }, generic: true, intervals: [], clearedIntervals: [] };
  runConsentDialog('An ordinary article', ['Visit'], null, options);
  options.clock.now += 95;
  options.intervals.find(timer => timer.delay === 95).fn();
  check('startup polling remains available before a delayed banner arrives', options.clearedIntervals.length === 0);
}
{
  const options = { clock: { now: 10000 }, observers: [], timers: [], fixture: {}, stats: { rootWalks: 0 } };
  const clicks = runConsentDialog('We use cookies for analytics and advertising.', ['Reject all', 'Accept all'], null, options);
  const { dialog } = options.fixture;
  options.clock.now += 2000;
  for (const observer of options.observers) if (observer.targets.size) observer.fn([{ type: 'attributes', attributeName: 'class', target: dialog }]);
  check('a continuously visible banner is not clicked repeatedly', clicks.length === 1);
  const walks = options.stats.rootWalks;
  for (let i = 0; i < 20; i++) for (const observer of options.observers) if (observer.targets.size) observer.fn([
    { type: 'childList', addedNodes: [{ nodeType: 3, nodeValue: 'Ordinary article text' }] },
  ]);
  check('ordinary page updates do not wake full consent scans after rejection', options.stats.rootWalks === walks);
  options.fixture.window.__wardenOneConsentRejectDispose();
  check('disposal disconnects recurring-banner watchers', options.observers.every(observer => observer.targets.size === 0));
}

/* Which button counts as "no".
   The matcher had two alternatives that required the adjective and "only" to be
   adjacent, so "Only required cookies" was recognized and "Required cookies only"
   was not -- and the second is the more common wording on a UK/EU banner. Nothing
   tested the wording list, so it read as working. Both directions matter here: a
   miss leaves the banner up, and a false positive clicks Accept for the user. */
const rejectMatch = consent.match(/const REJECT_RE = (\/.*\/i);/);
check('the reject matcher is still findable', !!rejectMatch);
if (rejectMatch) {
  const REJECT_RE = eval(rejectMatch[1]);
  const LABELS = [
    ['Required cookies only', true],
    ['Necessary cookies only', true],
    ['Essential cookies only', true],
    ['Strictly necessary cookies only', true],
    ['Only required cookies', true],
    ['Only necessary cookies', true],
    ['Essential only', true],
    ['Use necessary cookies only', true],
    ['Reject all', true],
    ['Decline', true],
    ['Continue without accepting', true],
    ['Do not sell my personal information', true],
    // A bare "Strictly necessary cookies" is as often a section label beside a
    // toggle as it is a button, so it needs the word "only" to count.
    ['Strictly necessary cookies', false],
    ['Manage preferences', false],
    ['Accept all cookies', false],
    ['Accept all', false],
    ['Allow all cookies', false],
    ['OK', false],
    ['Got it', false],
    ['I agree', false],
  ];
  for (const [label, want] of LABELS) {
    check((want ? 'counts as no: ' : 'never clicked: ') + label,
      REJECT_RE.test(label) === want, label);
  }
}

/* CookieYes / CCPA Opt-out Preferences: checking the opt-out box opts out, then Save My Preferences confirms it. */
const cookieYesText = 'Opt-out Preferences. We use third-party cookies. You can opt out by checking "Do Not Sell or Share My Personal Information" and clicking the "Save My Preferences" button. Powered by CookieYes';
const cookieYesClicks = runConsentDialog(cookieYesText, [
  { checkbox: 'Do Not Sell or Share My Personal Information', checked: false },
  'Cancel',
  'Save My Preferences',
]);
check('CookieYes opt-out preferences checks Do Not Sell and clicks Save My Preferences',
  cookieYesClicks.length === 2
    && cookieYesClicks[0] === 'checkbox:Do Not Sell or Share My Personal Information=true'
    && cookieYesClicks[1] === 'Save My Preferences',
  JSON.stringify(cookieYesClicks));

const stuckOptOutClicks = runConsentDialog(cookieYesText, [
  { checkbox: 'Do Not Sell or Share My Personal Information', checked: false, stuck: true },
  'Cancel',
  'Save My Preferences',
]);
check('CookieYes opt-out does not click Save if the opt-out checkbox did not turn on',
  !stuckOptOutClicks.includes('Save My Preferences'),
  JSON.stringify(stuckOptOutClicks));

const preCheckedOptOutClicks = runConsentDialog(cookieYesText, [
  { checkbox: 'Do Not Sell or Share My Personal Information', checked: true },
  'Cancel',
  'Save My Preferences',
]);
check('CookieYes opt-out still clicks Save when Do Not Sell is already checked (e.g. via GPC)',
  preCheckedOptOutClicks.length === 1 && preCheckedOptOutClicks[0] === 'Save My Preferences',
  JSON.stringify(preCheckedOptOutClicks));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

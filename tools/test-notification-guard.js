/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Detect imperative notification bait and page-created scam alerts without storing notification wording.
   Run: node tools/test-notification-guard.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const CONTENT = fs.readFileSync(layoutPath(ROOT, 'content.min.js'), 'utf8');
const SOURCE = fs.readFileSync(layoutPath(ROOT, 'src', 'content.js'), 'utf8');
const HISTORY = fs.readFileSync(layoutPath(ROOT, 'history.js'), 'utf8');
const POPUP_HTML = fs.readFileSync(layoutPath(ROOT, 'popup.html'), 'utf8');
const CHAIN = fs.readFileSync(layoutPath(ROOT, 'permission-chain.js'), 'utf8');

const START = 'if(WO.notificationAbuseGuard&&!trustedMediaHost)try{';
const END = 'if(WO.deviceAccessGuard)try{';
const from = CONTENT.indexOf(START);
const to = CONTENT.indexOf(END, from + START.length);
assert(from >= 0 && to > from, 'the shipped notification guard markers are missing');
/* Whole block, header included, so the toggle and the media exemption are real. */
const GUARD = CONTENT.slice(from, to).replace(/\s*$/, '');
/* The ask is noted at document_start, outside the guard, so a page that asks before the
   config arrives still counts. Lifted as the second slice. */
/* Code anchors: comments are stripped from content.min.js (2026-11-20). */
const OBS_START = 'let __woNotifAsked=!1,__woNotifAskHook=null,__woNotifAskRefuse=null;';
const OBS_END = 'let __woRuntimeStarted=!1;';
const obsFrom = CONTENT.indexOf(OBS_START);
const obsTo = CONTENT.indexOf(OBS_END, obsFrom);
assert(obsFrom >= 0 && obsTo > obsFrom, 'the ask observer markers are missing');
const OBSERVER = CONTENT.slice(obsFrom, obsTo);

function run(options) {
  const o = options || {};
  const logs = [];
  const timers = [];
  const built = [];
  const shown = [];

  function RealNotification(title, opts) { built.push([title, opts]); this.title = title; }
  RealNotification.permission = o.permission === undefined ? 'default' : o.permission;
  RealNotification.maxActions = 2;
  RealNotification.requestPermission = function (...args) {
    RealNotification.__requested = (RealNotification.__requested || 0) + 1;
    return Promise.resolve('granted');
  };
  RealNotification.__isReal = true;

  function ServiceWorkerRegistration() {}
  ServiceWorkerRegistration.prototype.showNotification = function (title, opts) {
    shown.push([title, opts]);
    return Promise.resolve('native');
  };
  function PushManager() {}
  PushManager.prototype.subscribe = function () {
    PushManager.__subscribed = (PushManager.__subscribed || 0) + 1;
    return Promise.resolve({ endpoint: 'https://push.example/x' });
  };

  const sandbox = {
    WO: { notificationAbuseGuard: o.enabled !== false },
    WO_TOP: o.top !== false,
    trustedMediaHost: !!o.trustedMediaHost,
    Notification: RealNotification,
    ServiceWorkerRegistration,
    PushManager,
    document: { body: { innerText: o.pageText || '' }, documentElement: {},
      querySelectorAll: () => (o.prominent || []).map((innerText) => ({ innerText })) },
    log(type, detail) { logs.push({ type, detail }); },
    __woObserver: () => ({ observe() {}, disconnect() {} }),
    setTimeout(fn) { timers.push(fn); return timers.length; },
    Object, Math, Number, String, Array, Promise, Date, Set, RegExp,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(OBSERVER, sandbox, { filename: 'notification-ask-observer-slice.js' });
  /* A bait page asks at load, often before the config -- and so the guard -- has arrived. */
  if (o.askedEarly) sandbox.Notification.requestPermission();
  vm.runInContext(GUARD, sandbox, { filename: 'notification-guard-slice.js' });
  /* The page asking for the permission is what turns coaching text into bait. */
  if (o.asked) sandbox.Notification.requestPermission();
  if (o.push) new sandbox.PushManager().subscribe();
  const drain = () => { while (timers.length) { const fn = timers.shift(); if (typeof fn === 'function') fn(); } };
  drain();
  return { logs, sandbox, built, shown, RealNotification, ServiceWorkerRegistration, PushManager, drain };
}

let passed = 0;
function check(name, condition, extra) {
  if (condition) { passed++; console.log('  ok  - ' + name); return; }
  console.error('  FAIL - ' + name + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra)));
  process.exitCode = 1;
}
const types = (r) => r.logs.map((l) => l.type);

// ---------------------------------------------------------------------------
// Before: the page talking you into it
// ---------------------------------------------------------------------------
{
  for (const [wording, note] of [
    ['Click Allow to continue watching', 'the classic'],
    ['Press "Allow" if you are not a robot', 'fake robot check'],
    ['Tap ALLOW to download your file', 'download bait'],
    ['Allow notifications to continue', 'plain'],
  ]) {
    const r = run({ pageText: wording, asked: true });
    check('coaxing is caught: ' + note, types(r).includes('warned_notification_bait'), { wording, logs: r.logs });
  }
}

/* The words alone are not the trick; the prompt is. A page that describes notification
   scams -- a security write-up, a help page, this project's own README rendered on
   GitHub ("coaching you to press Allow through fake CAPTCHAs") -- says the same words
   and never asks, and every one of them was reported as bait. */
{
  const prose = 'Notification bait is caught while a page is coaching you to press Allow through fake CAPTCHAs, download steps or invented security checks.';
  const r = run({ pageText: prose });
  check('a page that only talks about the prompt is not bait', r.logs.length === 0, r.logs);
  const asked = run({ pageText: prose, asked: true });
  check('the same words on a page that asks for the permission are', types(asked).includes('warned_notification_bait'), asked.logs);
  const late = run({ pageText: 'Click Allow to continue' });
  check('nothing is said while the page has not asked', late.logs.length === 0, late.logs);
  late.sandbox.Notification.requestPermission();
  check('and the warning comes the moment it asks, before any timer', types(late).includes('warned_notification_bait'), late.logs);
  late.drain();
  check('once, not again from the queued check', late.logs.filter((l) => l.type === 'warned_notification_bait').length === 1, late.logs);
  const push = run({ pageText: 'Click Allow to continue', push: true });
  check('a push subscription counts as asking', types(push).includes('warned_notification_bait') && push.PushManager.__subscribed === 1, push.logs);
  check('and the subscription itself is passed through untouched', /return realSubscribe\.apply\(this,\s*arguments\)/.test(OBSERVER));
  const early = run({ pageText: 'Click Allow to continue', askedEarly: true });
  check('an ask made before the guard has started -- the cold-worker case -- still counts', types(early).includes('warned_notification_bait') && early.RealNotification.__requested === 1, early.logs);
  check('the observer is installed at document_start, before the runtime starts', CONTENT.indexOf(OBS_START) < CONTENT.indexOf('const __woStartRuntime=') && CONTENT.indexOf(OBS_START) > CONTENT.indexOf('woOn(document,"wo-key",'));
}

{
  const r = run({ pageText: 'Click Allow to continue', asked: true });
  const d = r.logs[0] && r.logs[0].detail;
  check('it tells you what to click instead', d && /Choose Block/i.test(d.action), d);
  check('it does not claim to have changed the prompt', d && /left alone/i.test(d.outcome), d);
}

{
  const r = run({ pageText: 'Click Allow to continue', permission: 'granted', asked: true });
  check('once the site is already allowed the wording is just wording',
    !types(r).includes('warned_notification_bait'), r.logs);
}

{
  const r = run({ pageText: 'Click Allow to continue', permission: 'denied', asked: true });
  check('and once blocked there is nothing left to warn about',
    !types(r).includes('warned_notification_bait'), r.logs);
}

{
  const r = run({ pageText: 'We allow returns within 30 days. Cookies allow us to remember your basket.', asked: true });
  check('ordinary uses of the word "allow" are not bait, even on a page that asks', r.logs.length === 0, r.logs);
}

/* This check reads the WHOLE page body, so a loose pattern accuses a site of being
   scam-shaped over a sentence its author wrote in good faith. Every line below is
   ordinary English that was flagged as notification bait -- the first is real, off a
   creator's own donation page. "allow <someone> to <do something>" is prose; the bait
   form is an imperative aimed at a button. */
{
  for (const [wording, note] of [
    ['Contributions allow me to continue developing and growing, building tools that prioritize people.',
      'a creator describing what support pays for'],
    ['Your donations allow us to continue our work.', 'nearly every charity on the web'],
    ['This setting will allow you to continue where you left off.', 'ordinary product copy'],
    ['We allow members to download their data at any time.', 'a terms page'],
    ['Premium allows you to download every report.', 'a pricing page'],
  ]) {
    const r = run({ pageText: wording, asked: true });
    check('not bait, even when the page asks: ' + note, r.logs.length === 0, { wording, logs: r.logs });
  }
}

/* ...while none of that may cost the real detections. */
{
  for (const [wording, note] of [
    ['Allow this site to continue', 'bare imperative at a site'],
    ['Allow notifications to download the file', 'download bait without a click verb'],
  ]) {
    const r = run({ pageText: wording, asked: true });
    check('still caught: ' + note, types(r).includes('warned_notification_bait'), { wording, logs: r.logs });
  }
}

/* A page that says the prompt proves you are human is answered with Block, and the prompt never opens. */
{
  const lure = 'Click Allow to verify you are not a robot. Press Allow on the browser notification prompt to continue.';
  for (const [wording, note] of [
    [lure, 'the robot check'],
    ['Press Allow to prove you are human and watch the video', 'prove you are human'],
    ['Age verification: tap Allow to confirm you are 18', 'age check'],
  ]) {
    const r = run({ pageText: wording, prominent: [wording] });
    let legacy = null;
    const answer = r.sandbox.Notification.requestPermission((v) => { legacy = v; });
    r.drain();
    check('refused without a prompt: ' + note, !r.RealNotification.__requested && legacy === 'denied' && answer && typeof answer.then === 'function', { legacy, n: r.RealNotification.__requested });
    answer.then((v) => check('  the promise answers denied: ' + note, v === 'denied', v));
    const note1 = r.logs.find((l) => l.type === 'warned_notification_bait' && /never opened/.test(l.detail.outcome));
    check('  and no second, softer note for the same request', r.logs.filter((l) => /left alone/.test(l.detail.outcome) && !/before the page asked/.test(l.detail.outcome)).length === 0, r.logs);
    check('  and the note says the prompt never opened', note1 && /never opened/.test(note1.detail.outcome) && !/\u2014/.test(JSON.stringify(note1.detail)), r.logs);
  }
  const early = run({ pageText: lure, prominent: ['Click Allow to verify you are not a robot', 'Continue & Allow Notifications'] });
  check('a lure in a heading or button is warned about before the page asks', types(early).includes('warned_notification_bait') && /before the page asked/.test(early.logs[0].detail.outcome), early.logs);
  const article = 'Scammers write things like click Allow to verify you are not a robot. ' + 'Here is how the trick works and how to spot it. '.repeat(60);
  const quoted = run({ pageText: article, prominent: ['How notification scams work'] });
  check('an article quoting the lure in prose is not warned', quoted.logs.length === 0, quoted.logs);
  quoted.sandbox.Notification.requestPermission();
  check('and its own request still reaches the prompt', quoted.RealNotification.__requested === 1);
  for (const [wording, note] of [
    ['Click Allow to continue watching', 'plain coaxing without a human check'],
    ['Please verify you are human. I am not a robot.', 'a real captcha page that never mentions Allow'],
  ]) {
    const r = run({ pageText: wording, prominent: [wording] });
    r.sandbox.Notification.requestPermission();
    check('not refused: ' + note, r.RealNotification.__requested === 1, r.logs);
  }
  const granted = run({ pageText: lure, prominent: [lure], permission: 'granted' });
  granted.sandbox.Notification.requestPermission();
  check('a site you already allowed is not second guessed', granted.RealNotification.__requested === 1);
  const off = run({ enabled: false, pageText: lure, prominent: [lure] });
  off.sandbox.Notification.requestPermission();
  check('with the guard off the prompt opens as usual', off.RealNotification.__requested === 1);
  const frame = run({ top: false, pageText: lure, prominent: [lure] });
  frame.sandbox.Notification.requestPermission();
  check('a frame is not answered for', frame.RealNotification.__requested === 1);
}

{
  const r = run({ pageText: 'Click Allow to continue', top: false, asked: true });
  check('a frame does not warn on the top page\'s behalf', r.logs.length === 0, r.logs);
}

// ---------------------------------------------------------------------------
// After: what actually arrives
// ---------------------------------------------------------------------------
{
  for (const [title, body, shape] of [
    ['Warning', 'Virus detected on your computer. Click to remove.', 'fake malware alert'],
    ['Alert', 'Your PC is infected with 5 trojans', 'fake malware alert'],
    ['(3) new messages', '', 'fake unread-message badge'],
    ['Congratulations!', 'You have won a prize, claim your reward now', 'prize bait'],
    ['Your antivirus subscription has expired', '', 'fake expiry notice'],
    ['Update your Flash Player', '', 'fake update prompt'],
    ['Security alert', 'Immediate action required', 'urgency bait'],
  ]) {
    const r = run({ permission: 'granted' });
    new r.sandbox.Notification(title, { body });
    check('a ' + shape + ' is caught', types(r).includes('warned_notification_scam'), { title, body, logs: r.logs });
    if (r.logs.length) check('  and named as a ' + shape, r.logs[0].detail.shape === shape, r.logs[0].detail);
  }
}

{
  const r = run({ permission: 'granted' });
  new r.sandbox.Notification('Build finished', { body: 'Your deploy to staging succeeded' });
  check('an ordinary notification is left alone', r.logs.length === 0, r.logs);
}

{
  const r = run({ permission: 'granted' });
  r.ServiceWorkerRegistration.prototype.showNotification.call({}, 'Virus detected', { body: 'Scan now' });
  check('a notification raised through a registration is covered too',
    types(r).includes('warned_notification_scam'), r.logs);
}

{
  const r = run({ permission: 'granted' });
  new r.sandbox.Notification('Virus detected on your PC', {});
  new r.sandbox.Notification('Virus detected on your PC', {});
  new r.sandbox.Notification('Trojan found, remove now', {});
  check('the same shape is reported once, not once per notification',
    r.logs.filter((l) => l.type === 'warned_notification_scam').length === 1, r.logs);
}

// ---------------------------------------------------------------------------
// The wrapper sits on an API real sites construct
// ---------------------------------------------------------------------------
{
  const r = run({ permission: 'granted' });
  const made = new r.sandbox.Notification('Build finished', { body: 'ok' });
  check('the notification is still actually created', r.built.length === 1, r.built);
  check('and the page gets a real instance back', made instanceof r.RealNotification);
}

{
  const r = run({ permission: 'granted' });
  const out = r.ServiceWorkerRegistration.prototype.showNotification.call({}, 'Build finished', {});
  check('showNotification still returns what the browser returned',
    out && typeof out.then === 'function', out);
  check('and still reaches the browser', r.shown.length === 1, r.shown);
}

{
  const r = run({ permission: 'granted' });
  check('Notification.permission still reads through', r.sandbox.Notification.permission === 'granted');
  check('static properties are not lost', r.sandbox.Notification.maxActions === 2);
}

{
  const r = run({});
  r.sandbox.Notification.requestPermission();
  check('requestPermission still reaches the real one', r.RealNotification.__requested === 1);
  check('and asking is not logged here -- permission-chain.js owns that',
    r.logs.length === 0, r.logs);
  check('permission-chain still has its own wrapper', /__woPermChainRequest/.test(CHAIN));
}

{
  const r = run({ permission: 'granted' });
  const first = r.sandbox.Notification;
  vm.runInContext(GUARD, r.sandbox, { filename: 'notification-guard-slice.js' });
  check('installing twice does not stack wrappers', r.sandbox.Notification === first);
}

// ---------------------------------------------------------------------------
// Privacy, noise and the switch
// ---------------------------------------------------------------------------
{
  const r = run({ permission: 'granted' });
  new r.sandbox.Notification('Virus detected: SECRETPAYLOAD', { body: 'SECRETBODY here' });
  const serialized = JSON.stringify(r.logs);
  check('the notification wording never reaches the log',
    !/SECRETPAYLOAD|SECRETBODY/.test(serialized), serialized);
}

{
  const r = run({ permission: 'granted' });
  for (const t of ['Virus detected', '(1) new message', 'You have won a prize',
    'Your subscription expired', 'Update your Flash Player', 'Security alert']) {
    new r.sandbox.Notification(t, {});
  }
  check('a site cannot flood the log', r.logs.length <= 4, r.logs.length);
}

{
  const r = run({ trustedMediaHost: true, pageText: 'Click Allow to continue', permission: 'default', asked: true });
  check('the established media hosts are exempt', r.logs.length === 0, r.logs);
}

{
  const r = run({ enabled: false, pageText: 'Click Allow to continue', asked: true });
  new r.sandbox.Notification('Virus detected', {});
  check('turning the guard off silences it', r.logs.length === 0, r.logs);
}

// ---------------------------------------------------------------------------
// Wiring, and the limit stated honestly
// ---------------------------------------------------------------------------
{
  check('it ships on by default', /notificationAbuseGuard:!0/.test(SOURCE));
  check('the toggle is gated by the master switch',
    /notificationAbuseGuard:gate\(cfg\.notificationAbuseGuard\)/.test(SOURCE));
  check('the popup can turn it off', /data-key="notificationAbuseGuard"/.test(POPUP_HTML));
  check('Activity Center names both events',
    /warned_notification_bait: '/.test(HISTORY) && /warned_notification_scam: '/.test(HISTORY));
  check('the in-page notices explain themselves',
    /warned_notification_bait:\{/.test(SOURCE) && /warned_notification_scam:\{/.test(SOURCE));
  check('nothing is suppressed on the page\'s behalf',
    !/preventDefault|return null|throw /.test(GUARD),
    'silently swallowing a notification would be a worse surprise than the notification');
  check('the service-worker limit is written down where it will be read',
    // Whitespace-tolerant: the comment wraps, so a single-space pattern would
    // fail on wording that is actually present.
    /service worker's\s+push\s+event/i.test(SOURCE) && /cannot\s+reach\s+it/i.test(SOURCE),
    'a limit nobody records becomes a claim nobody checks');
  check('the popup says so too', /service worker/i.test(POPUP_HTML));
}

if (process.exitCode) console.error('\nnotification guard checks failed');
else console.log('\n' + passed + ' notification guard checks passed.');

/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* A brand sign in page on a throwaway host that posts the password to another site.
   Runs the real detector against a small stand-in page. Run: node tools/test-phishing-login-form.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const domainScript = new vm.Script(fs.readFileSync(layoutPath(ROOT, 'domain-utils.js'), 'utf8'));
const idnScript = new vm.Script(fs.readFileSync(layoutPath(ROOT, 'idn-utils.js'), 'utf8'));
const lines = fs.readFileSync(layoutPath(ROOT, 'src', 'content.js'), 'utf8').split('\n');

const start = lines.findIndex((l) => l.indexOf('const BRANDS={') >= 0);
const endMark = lines.findIndex((l, i) => i > start && l.indexOf('phishHit.confidence="high"),') >= 0);
assert(start >= 0 && endMark > start, 'the phishing detector has moved');
const sbStart = lines.findIndex((l) => l.indexOf('SITE_BOUNDARY=(()=>{') >= 0);
const sbEnd = lines.findIndex((l, i) => i > sbStart && l.indexOf('VERIFICATION_FLOW_POLICY=(()=>{') >= 0);
assert(sbStart >= 0 && sbEnd > sbStart, 'SITE_BOUNDARY has moved');
const boundary = 'const ' + lines.slice(sbStart, sbEnd).join('\n').replace(/,\s*$/, ';');
let body = boundary + '\n' + lines.slice(start, endMark + 1).join('\n');
body = body.replace(
  /if\(phishHit&&isPuny&&\(phishHit\.kind="homograph",\s*phishHit\.confidence="high"\),\s*$/,
  'if(phishHit&&isPuny){phishHit.kind="homograph";phishHit.confidence="high";}',
);
assert(/kind:"brand-login-form"/.test(body), 'the sign in form check is missing from the detector');

function verdict(page) {
  const href = 'https://' + page.host + '/login';
  const action = page.action;
  const pw = action === undefined ? null : {
    form: { getAttribute: (n) => (n === 'action' ? action : null) },
    closest() { return this.form; },
  };
  const listeners = [];
  const sandbox = {
    location: { hostname: page.host, href },
    WO: {},
    URL, RegExp, Object, Set, Math, String, Array, Number, JSON,
    document: {
      readyState: page.loading ? 'loading' : 'complete',
      title: page.title || '',
      querySelector: (sel) => (/password/.test(sel) ? pw : null),
      querySelectorAll: () => (page.h1 ? [{ textContent: page.h1 }] : []),
    },
    woOn: (target, type, fn) => listeners.push(type),
    __result: null,
  };
  vm.createContext(sandbox);
  domainScript.runInContext(sandbox);
  idnScript.runInContext(sandbox);
  vm.runInContext('(function woPhishCheck(){' + body + '__result=phishHit;})();', sandbox, { timeout: 5000 });
  return { hit: sandbox.__result, listeners };
}

const PHISH = {
  host: 'signin-account-verify.sbs',
  title: 'Sign in to your Microsoft account',
  h1: 'Microsoft 365 Sign In',
  action: 'https://evil-cred-sink.sbs/steal',
};

let pass = 0;
function check(name, fn) { fn(); pass++; console.log('ok - ' + name); }

check('a brand sign in page on a throwaway host posting the password elsewhere is flagged', () => {
  const { hit } = verdict(PHISH);
  assert(hit, 'not flagged');
  assert.strictEqual(hit.brand, 'microsoft');
  assert.strictEqual(hit.kind, 'brand-login-form');
  assert.strictEqual(hit.confidence, 'medium', 'page content alone must never block');
});

check('the same page on an ordinary host is not flagged', () => {
  assert.strictEqual(verdict({ ...PHISH, host: 'benign-login.example' }).hit, null);
  assert.strictEqual(verdict({ ...PHISH, host: 'portal.contoso.com' }).hit, null);
});

check('each missing piece of evidence clears it', () => {
  assert.strictEqual(verdict({ ...PHISH, action: '/login' }).hit, null, 'posts to its own site');
  assert.strictEqual(verdict({ ...PHISH, action: 'https://id.signin-account-verify.sbs/do' }).hit, null, 'own subdomain');
  assert.strictEqual(verdict({ ...PHISH, action: undefined }).hit, null, 'no password field');
  assert.strictEqual(verdict({ ...PHISH, title: 'Sign in', h1: 'Welcome back' }).hit, null, 'no brand named');
  assert.strictEqual(verdict({ ...PHISH, host: 'cheap-deals.sbs' }).hit, null, 'no sign in word in the host');
  assert.strictEqual(verdict({ ...PHISH, action: 'https://login.microsoftonline.com/common/login' }).hit, null,
    'posts to the brand itself');
  assert.strictEqual(verdict({ ...PHISH, title: 'Account login', h1: 'Apple pie club members' }).hit, null,
    'a brand that is an ordinary word');
});

check('a page still loading waits for its content once', () => {
  const r = verdict({ ...PHISH, loading: true });
  assert.strictEqual(r.hit, null);
  assert.deepStrictEqual(r.listeners, ['DOMContentLoaded']);
});

/* A copied Google page: its name, logo and wording sit outside the form, on any address. */
const source = lines.join('\n');
const copyStart = source.indexOf('      GOOGLE_PAGE_TITLE=');
const copyEnd = source.indexOf('      isOverlay=el=>{', copyStart);
assert(copyStart > 0 && copyEnd > copyStart, 'the Google copy check has moved');
const copyCode = 'const ' + source.slice(copyStart, copyEnd).trim().replace(/,$/, ';');
const el = (tag, text, o = {}) => ({
  tagName: tag, textContent: text, childElementCount: 0, o,
  closest: () => (o.pressable ? {} : null),
  getAttribute: (n) => (n === 'class' ? o.cls || '' : o.fill || ''),
  getBoundingClientRect: () => (o.hidden ? { width: 0, height: 0 } : { width: 90, height: 30 }),
  querySelectorAll: () => (o.fills || []).map((fill) => ({ getAttribute: () => fill })),
});
const LOGO = ['#4285F4', '#34A853', '#FBBC05', '#EA4335'];
function copied({ host = 'files-8841.com', title = '', text = [], logo = null, svg = null, controls = [] }) {
  const sandbox = {
    here: host, WO: {}, BRAND_LOGIN: { google: ['google.com', 'youtube.com'] },
    sibling: (a, b) => a === b || a.endsWith('.' + b) || b.endsWith('.' + a),
    getComputedStyle: () => ({ visibility: 'visible', opacity: '1', cursor: 'auto' }),
    document: { title, querySelectorAll: (sel) => (sel === 'svg' ? (svg ? [svg] : [])
      : /^h1,h2/.test(sel) ? text : /^iframe/.test(sel) ? controls : (logo ? [logo] : [])) },
  };
  vm.createContext(sandbox);
  domainScript.runInContext(sandbox);
  idnScript.runInContext(sandbox);
  return vm.runInContext('(()=>{' + copyCode + 'return googleCopyClaim()})()', sandbox);
}
const USE = el('P', 'Use your Google Account');
const G = el('svg', '', { fills: LOGO });
check('two of Google\'s own signs around a password box make it a copy', () => {
  assert(copied({ title: 'Sign in - Google Accounts', text: [USE] }), 'title and wording');
  assert(copied({ title: 'Sign in - Google Accounts', logo: el('DIV', 'Google') }), 'title and logo');
  assert(copied({ title: 'Voicemail', text: [USE], svg: G }), 'wording and an unlabeled logo');
  assert(copied({ title: 'Anmelden – Google Konten', svg: G }), 'another language');
  assert(copied({ text: [el('H1', 'Sign in to Google')] }), 'a heading that says so outright');
  assert(copied({ text: [el('P', 'to continue to Google Drive')], svg: G }), 'shared file bait');
});
check('one sign alone is a coincidence', () => {
  assert(!copied({ title: 'Google Account' }));
  assert(!copied({ text: [USE] }));
  assert(!copied({ svg: G }));
  assert(!copied({ title: 'How to delete a Google Account', svg: null, text: [el('H1', 'How to delete a Google Account')] }));
  assert(!copied({ svg: G, text: [el('P', 'Sign in with your school Google account')] }));
});
check('a site that offers Google as a button is left alone', () => {
  assert(!copied({ text: [el('SPAN', 'Use your Google Account', { pressable: true })], svg: el('svg', '', { fills: LOGO, pressable: true }) }));
  assert(!copied({ text: [USE], svg: G, controls: [el('BUTTON', 'Continue with Google')] }));
});
check('hidden signs and other colors do not count', () => {
  assert(!copied({ text: [USE], svg: el('svg', '', { fills: LOGO, hidden: true }) }));
  assert(!copied({ text: [USE], svg: el('svg', '', { fills: LOGO.slice(0, 3) }) }));
});
check('Google\'s own addresses, in any country, are never a copy', () => {
  for (const host of ['accounts.google.com', 'google.com', 'youtube.com', 'accounts.google.co.uk', 'google.ca', 'localhost']) {
    assert(!copied({ host, title: 'Sign in - Google Accounts', text: [USE], svg: G }), host);
  }
  assert(copied({ host: 'accounts.google.com.session-8841.com', title: 'Sign in - Google Accounts', text: [USE] }), 'a longer address is not Google');
});
check('one suspicious page gets one warning', () => {
  assert(/!\(WO\.blockHighConfidencePhishing&&WO\.__pageRisk&&WO\.__pageRisk\.phishing&&"high"===WO\.__pageRisk\.confidence\)/.test(source), 'no card on top of the full block');
  assert(source.includes('__woPhishBar&&__woPhishBar.remove()') && source.includes('||__woWarn.up("wo-formtrap-warn"))return;'), 'the bar and the card never stand together');
});

console.log(`\n${pass} sign in form checks passed.`);

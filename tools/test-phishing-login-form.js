/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* A brand sign in page on a throwaway host that posts the password to another site.
   Runs the real detector against a small stand-in page. Run: node tools/test-phishing-login-form.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const domainScript = new vm.Script(fs.readFileSync(path.join(ROOT, 'domain-utils.js'), 'utf8'));
const idnScript = new vm.Script(fs.readFileSync(path.join(ROOT, 'idn-utils.js'), 'utf8'));
const lines = fs.readFileSync(path.join(ROOT, 'src', 'content.js'), 'utf8').split('\n');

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

console.log(`\n${pass} sign in form checks passed.`);

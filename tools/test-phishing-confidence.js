/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Require corroborating evidence for high-confidence brand-spoof warnings.
   Run: node tools/test-phishing-confidence.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { domainToASCII } = require('url');

const ROOT = path.resolve(__dirname, '..');
const domainScript = new vm.Script(fs.readFileSync(layoutPath(ROOT, 'domain-utils.js'), 'utf8'));
const SRC = fs.readFileSync(layoutPath(ROOT, 'src', 'content.js'), 'utf8');
const BG = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const POPUP_JS = fs.readFileSync(layoutPath(ROOT, 'popup.js'), 'utf8');
const POPUP_HTML = fs.readFileSync(layoutPath(ROOT, 'popup.html'), 'utf8');
const idnScript = new vm.Script(fs.readFileSync(layoutPath(ROOT, 'idn-utils.js'), 'utf8'));
const lines = SRC.split('\n');

let pass = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { pass++; return; }
  failures.push(name + (detail ? ' — ' + detail : ''));
}

/* The real detector, lifted. A restatement would agree with itself. */
function loadDetector() {
  const start = lines.findIndex((l) => l.indexOf('const BRANDS={') >= 0);
  const endMark = lines.findIndex((l, i) => i > start && l.indexOf('phishHit.confidence="high"),') >= 0);
  assert(start >= 0 && endMark > start, 'the phishing detector has moved');

  /* SITE_BOUNDARY lives far above the detector and the detector depends on it.
     Left out, every case dies with "not defined" -- which on a pass/fail count
     reads exactly like "nothing is flagged any more", i.e. like success. */
  const sbStart = lines.findIndex((l) => l.indexOf('SITE_BOUNDARY=(()=>{') >= 0);
  const sbEnd = lines.findIndex((l, i) => i > sbStart && l.indexOf('VERIFICATION_FLOW_POLICY=(()=>{') >= 0);
  assert(sbStart >= 0 && sbEnd > sbStart, 'SITE_BOUNDARY has moved');
  const boundary = 'const ' + lines.slice(sbStart, sbEnd).join('\n').replace(/,\s*$/, ';');

  let body = boundary + '\n' + lines.slice(start, endMark + 1).join('\n');
  // The slice stops mid-expression, at the punycode upgrade. Close it off.
  body = body.replace(
    /if\(phishHit&&isPuny&&\(phishHit\.kind="homograph",\s*phishHit\.confidence="high"\),\s*$/,
    'if(phishHit&&isPuny){phishHit.kind="homograph";phishHit.confidence="high";}',
  );

  return (hostname) => {
    const sandbox = {
      location: { hostname },
      WO: {},
      Object, Set, Math, String, Array, Number, JSON,
      __result: null,
    };
    vm.createContext(sandbox);
    domainScript.runInContext(sandbox);
    idnScript.runInContext(sandbox);
    vm.runInContext('(function(){' + body + '__result=phishHit;})();', sandbox, { timeout: 5000 });
    return sandbox.__result;
  };
}

const verdict = loadDetector();

/* Ordinary sites. Every one of these is real, and every one contains a brand
   name somewhere in the hostname -- which is the whole difficulty. */
const ORDINARY = [
  'apple.stackexchange.com',
  'sony.co.uk',
  'wise.edu.au',
  'crypto.stanford.edu',
  'steam.oxfordjournals.org',
  'target.scene7.com',
  'chase.pgatour.com',
  'square.github.io',
  'uber.github.io',
  'gemini.google.com',
  'signal.org',
  'discord.com',
  'disboard.org',
  'developer.apple.com',
  'support.google.com',
];

/* Shapes that really are phishing. Blocking has to survive, or the tier is
   worthless and the switch may as well not exist. */
const PHISHING = [
  'paypal.tk',
  'paypa1.com',
  'apple.secure-login.tk',
];

(function highIsNeverSpentOnAnOrdinarySite() {
  const wrong = [];
  ORDINARY.forEach((host) => {
    let v = null;
    try { v = verdict(host); } catch (e) { failures.push(host + ' threw: ' + e.message); return; }
    if (v && v.confidence === 'high') wrong.push(host + ' (' + v.kind + '/' + v.brand + ')');
  });
  check('no ordinary site is rated high', wrong.length === 0,
    'these would be BLOCKED for anyone with the switch on: ' + wrong.join(', '));
}());

(function theTwoThatWereWrongForStructuralReasons() {
  /* Kept by name because they failed for a cause a corpus alone would not
     explain: the public suffix. If the registrable label goes back to being
     counted from the right, these two come back first. */
  ['sony.co.uk', 'wise.edu.au'].forEach((host) => {
    const v = verdict(host);
    check(host + ' is not flagged at all', !v,
      v && (v.confidence + '/' + v.kind + ' — the registrable label is being counted, not resolved'));
  });
}());

(function theDiscordDirectoryIsItsOwnSite() {
  const v = verdict('disboard.org');
  check('Disboard is not a Discord look-alike in the page detector', !v,
    v && (v.confidence + '/' + v.kind));
}());

(function shortNamesNeedMoreThanSpellingProximity() {
  for (const host of [
    'iri.dev', 'www.iri.dev', 'login.iri.dev', 'iri.co.uk',
    'dcl.example', 'd6l.example', 'dlh.example', 'usp.example',
    'tsc.example', 'dpb.example', 'pnt.example',
  ]) {
    const v = verdict(host);
    check(host + ' is not a short-brand look-alike', !v, v && (v.kind + '/' + v.brand));
  }
  for (const [host, brand, kind, confidence] of [
    ['ir5.example', 'irs', 'typosquat', 'high'],
    ['up5.example', 'ups', 'typosquat', 'high'],
    ['dh1.example', 'dhl', 'typosquat', 'high'],
    [domainToASCII('\u0456rs.example'), 'irs', 'homograph', 'high'],
    ['irs-login.example', 'irs', 'brand-in-name', 'medium'],
    ['ups-login.example', 'ups', 'brand-in-name', 'medium'],
    ['login.irs.attacker.example', 'irs', 'subdomain-spoof', 'high'],
    ['irs.gov.attacker.example', 'irs', 'subdomain-spoof', 'medium'],
    ['dhl.example', 'dhl', 'tld-swap', 'high'],
    ['visb.example', 'visa', 'typosquat', 'medium'],
  ]) {
    const v = verdict(host);
    check(host + ' retains its brand warning', !!v && v.brand === brand && v.kind === kind
      && v.confidence === confidence, JSON.stringify(v));
  }
}());

(function realPhishingIsStillCaught() {
  PHISHING.forEach((host) => {
    const v = verdict(host);
    check(host + ' is still rated high', !!v && v.confidence === 'high',
      v ? v.confidence + '/' + v.kind : 'not flagged at all');
  });
}());

(function aBrandSubdomainAloneIsNotEnough() {
  /* The specific demotion. A brand word left of the registrable domain is the
     weakest signal here and was the only one rated high; it now needs a
     phishing word or a throwaway TLD beside it. Both halves are checked, so
     "demote everything" cannot pass this. */
  const bare = verdict('apple.stackexchange.com');
  check('a bare brand subdomain is a warning, not a block',
    !!bare && bare.confidence === 'medium', bare && bare.confidence);
  const corroborated = verdict('apple.secure-login.tk');
  check('the same shape with a phishing word beside it is still high',
    !!corroborated && corroborated.confidence === 'high', corroborated && corroborated.confidence);
}());

(function theNarrowBlockIsTheDefaultWithAnEscapePath() {
  const configAt = BG.indexOf('const DEFAULT_CONFIG = {');
  const backgroundDefaults = BG.slice(configAt, BG.indexOf('\n};', configAt));
  const defaults = [
    ['background', backgroundDefaults, /blockHighConfidencePhishing:\s*true/],
    ['popup', POPUP_JS, /detectPhishing:\s*true,\s*blockHighConfidencePhishing:\s*true/],
    ['page engine', SRC, /blockHighConfidencePhishing:!0/],
  ];
  defaults.forEach(([surface, source, pattern]) => {
    check(surface + ' defaults high-confidence blocking on', pattern.test(source),
      surface + ' can briefly disagree with the saved fresh-install value');
  });

  const at = BG.indexOf('const ONBOARDING_RECOMMENDED');
  const bundle = BG.slice(at, BG.indexOf('\n};', at));
  check('Recommended switches the narrow block on',
    /blockHighConfidencePhishing:\s*true/.test(bundle),
    'applying Recommended can silently weaken the fresh-install phishing default');

  check('the interstitial keeps an explicit continue path',
    /"I understand the risk, continue",\s*\(\)=>\{\s*teardown&&teardown\(\)/.test(SRC)
      && /go back, or continue at your own risk/i.test(SRC),
    'a false positive could leave the reader with no safe, explicit bypass');
  check('the setting remains exposed so the default can be disabled',
    /data-key="blockHighConfidencePhishing"/.test(POPUP_HTML),
    'the new default cannot be changed in the popup');

  /* And the warning stays unconditional, for everyone, whatever the bundle. */
  check('the warning does not depend on the block being on',
    /log\("warned_phishing"/.test(SRC) && !/blockHighConfidencePhishing&&.*log\("warned_phishing"/.test(SRC),
    'the warning has been folded behind the block switch');
}());

if (failures.length) {
  console.error('FAIL (' + failures.length + ')');
  failures.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('phishing confidence: ' + pass + ' checks passed');

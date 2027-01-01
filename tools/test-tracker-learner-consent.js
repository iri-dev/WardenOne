/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Forged observations may create a proposal, but only explicit approval may create a learned block. (SEC-04)
   Run: node tools/test-tracker-learner-consent.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const dynamicRuleIo = require('./lib/dynamic-rule-io.js');

const ROOT = path.resolve(__dirname, '..');
const BG = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const POPUP_HTML = fs.readFileSync(layoutPath(ROOT, 'popup.html'), 'utf8');
const POPUP_JS = fs.readFileSync(layoutPath(ROOT, 'popup.js'), 'utf8');
const HISTORY = fs.readFileSync(layoutPath(ROOT, 'history.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(layoutPath(ROOT, 'manifest.json'), 'utf8'));
const DOMAIN_UTILS = fs.readFileSync(layoutPath(ROOT, 'domain-utils.js'), 'utf8');

let failures = 0;
function check(label, condition, extra) {
  if (condition) { console.log('  ok  ' + label); return; }
  failures++;
  console.log('  FAIL ' + label + (extra === undefined ? '' : ' :: ' + (typeof extra === 'string' ? extra : JSON.stringify(extra))));
}
function lift(name) {
  let start = BG.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('background.js no longer declares ' + name);
  if (BG.slice(start - 6, start) === 'async ') start -= 6;
  let depth = 0;
  for (let i = BG.indexOf('{', start); i < BG.length; i++) {
    if (BG[i] === '{') depth++;
    else if (BG[i] === '}') { depth--; if (depth === 0) return BG.slice(start, i + 1); }
  }
  throw new Error(name + ' is unterminated');
}
const PIECES = ['normalizeTrackerDomain', 'siteIdentityBg', 'trackerStoreShape', 'trackerDistinctSiteCount',
  'trackerDistinctSessionCount', 'trackerDay', 'trackerNewSalt', 'trackerSaltShape', 'trackerLearnerSalt', 'trackerMarkPositions', 'trackerMarkHas', 'trackerMarkAdd',
  'trackerSessionState', 'noteTrackerSessionSeen', 'noteTrackerSiteView', 'noteTrackerEvidenceSeen', 'trackerLearnerLock', 'commitTrackerLearnerDecision', 'trackerSiteViewFor', 'resetTrackerSessionState', 'trackerControlledDomains',
  'isProtectedTrackerDomain', 'looksLikeKnownTrackerHost',
  'ownProviderDomains', 'noteTrackerObservation', 'pruneTrackerLearnerStore', 'saveTrackerLearner',
  'applyTrackerLearnerRules', 'trackerLearnerProposals', 'decideTrackerProposal', 'decideAllTrackerProposals',
  'trackerLearnerStatus', 'setTrackerLearnerSiteMode', 'dnrValueMatches', 'dnrBandUnchanged'];
const CONSTS = BG.slice(BG.indexOf('const TRACKER_LEARNER_KEY ='), BG.indexOf('\n', BG.indexOf('const TRACKER_RESOURCE_TYPES')));

function rig(options) {
  const o = options || {};
  const state = { history: [], written: [], dnr: [], updates: [], session: o.session || 'session-A', learner: null, sessionStore: {} };
  const sandbox = {
    WOLearner: require('../extension/tracker-learner-utils.js'), WO_TRACKER_NETWORK_DATA: require('./build-tracker-network-data.js').build(),
    WOCname: require('./build-cname-data.js').helpers().WOCname, isMediaCompatDomain: () => false,
    activeAllowlist: cfg => cfg.allowlist || [], hostMatchesAllowlist: (host, values) => values.some(value => host === value || host.endsWith('.' + value)),
    console: { warn() {}, log() {} }, Math, Date, Object, Array, Set, Map, Number, String, URL, JSON, isNaN, Promise, Uint8Array,
    /* Deterministic keys for the site sketch: a fresh random key puts a third fixture site on
       already-set bits about once in sixty runs (the documented extra observation), which a
       fixed-count check reads as a failure. First key per realm is fixed; later ones differ. */
    crypto: { getRandomValues: (bytes) => { state.salts = (state.salts || 0) + 1; for (let i = 0; i < bytes.length; i++) bytes[i] = ((i * 0x11) + state.salts - 1) & 0xff; return bytes; } },
    /* The session half of the learner (PRIV-01) lives in storage.session through this mirror; the
       fake writes at once into a store a browser restart empties. */
    sessionMirror: (key, snapshot, restore) => ({
      ready: async () => { restore(state.sessionStore[key] ? JSON.parse(JSON.stringify(state.sessionStore[key])) : null); },
      persist: () => { state.sessionStore[key] = JSON.parse(JSON.stringify(snapshot())); },
    }),
    TRACKER_RULES_BUDGET: 300,
    TRACKER_PROTECTED_DOMAINS: new Set(['stripe.com', 'okta.com']),
    LOGIN_COMPAT_NEVER_BLOCK_DOMAINS: [],
    DEFAULT_CONFIG: { enabled: true, trackerLearner: true },
    localGet: async () => ({ wardenone_config: { enabled: true, trackerLearner: true } }),
    localSet: async (obj) => { state.written.push(JSON.parse(JSON.stringify(obj))); },
    queueHistory: (e) => state.history.push(e),
    chrome: {
      runtime: { getManifest: () => MANIFEST },
      storage: { session: { get: async () => ({ __wo_tracker_session: state.session }), set: async () => {} } },
      declarativeNetRequest: {
        getDynamicRules: async () => state.dnr.slice(),
        updateDynamicRules: async ({ removeRuleIds, addRules }) => {
          state.updates.push({ removeRuleIds: (removeRuleIds || []).slice(), addRules: JSON.parse(JSON.stringify(addRules || [])) });
          state.dnr = state.dnr.filter((r) => !(removeRuleIds || []).includes(r.id)).concat(JSON.parse(JSON.stringify(addRules || [])));
        },
      },
    },
  };
  vm.createContext(sandbox);
  /* trackerStoreShape must run before TRACKER_LEARNER is assigned, so declare the pieces first. */
  vm.runInContext(DOMAIN_UTILS + '\nvar __trackerSession=null;var __ownProviderDomains=null;\n' + CONSTS + '\n' + PIECES.map(lift).join('\n')
    + '\n' + dynamicRuleIo.prelude(BG)
    + '\nvar TRACKER_LEARNER = trackerStoreShape(' + JSON.stringify(o.store || {}) + ');'
    + '\nvar loadTrackerLearner = async () => TRACKER_LEARNER;'
    + '\nglobalThis.api = { note: noteTrackerObservation, shape: trackerStoreShape, proposals: trackerLearnerProposals,'
    + ' decide: decideTrackerProposal, decideAll: decideAllTrackerProposals, apply: applyTrackerLearnerRules,'
    + ' status: trackerLearnerStatus, setMode: setTrackerLearnerSiteMode, norm: normalizeTrackerDomain, learner: () => TRACKER_LEARNER,'
    + ' releaseSession: () => { __trackerSession = null; } };', sandbox);
  /* A browser restart: the worker's session state is released and storage.session is gone. The
     session used to be an id the rig handed out; now it is the record's own lifetime. */
  sandbox.api.newSession = () => { sandbox.api.releaseSession(); state.sessionStore = {}; };
  return { api: sandbox.api, state, entry: (d) => (sandbox.api.learner().domains || {})[sandbox.api.norm(d)] || {} };
}
/* A hostile page forging the event, exactly as bridge.js would relay it. */
const forge = (r, site, domain) => r.api.note('https://' + site + '/', { domain, signal: 'tracking-path' });
let attacks = 0;
/* Three attacker sites, then a browser restart, then the same three again. Each attack uses two
   fresh session ids, so several attacks in one rig each count two sessions of their own. */
async function attack(r, domain) {
  attacks += 1;
  r.state.session = 'session-' + attacks + '-A'; r.api.newSession();
  for (const site of ['attacker-one.example', 'attacker-two.example', 'attacker-three.example']) await forge(r, site, domain);
  r.state.session = 'session-' + attacks + '-B'; r.api.newSession();
  for (const site of ['attacker-one.example', 'attacker-two.example', 'attacker-three.example']) await forge(r, site, domain);
}
const rulesFor = (r, domain) => r.state.dnr.filter((x) => x.condition && (x.condition.requestDomains || []).includes(r.api.norm(domain)));

(async () => {
  console.log('\ntracker learner consent\n');

  /* ---- 1. the record's attack, both sessions forged ---------------------------------- */
  {
    const r = rig();
    await attack(r, 'victim-api.net');
    check('three forged sites across two forged sessions reach a PROPOSAL, not a rule', r.entry('victim-api.net').state === 'proposed', r.entry('victim-api.net'));
    check('the proposal is stamped and explained', r.entry('victim-api.net').proposedAt > 0 && /3 different sites/.test(r.entry('victim-api.net').reason));
    await r.api.apply();
    check('the rule builder writes nothing for it', rulesFor(r, 'victim-api.net').length === 0 && r.state.dnr.length === 0, r.state.dnr);
    check('it is recorded as noticed, waiting for the reader', r.state.history.some((h) => h.type === 'proposed_tracker_domain' && /Nothing is blocked until you say so/.test(h.detail.why)) && !r.state.history.some((h) => h.type === 'learned_tracker_domain'));
    const listed = r.api.proposals();
    check('the popup is told about it', listed.length === 1 && listed[0].domain === 'victim-api.net' && listed[0].sites === 3 && listed[0].sessions === 2 && listed[0].legacy === false, listed);
    const before = r.state.history.length;
    await attack(r, 'victim-api.net');
    check('more forged evidence cannot move it past the proposal, or re-raise it', r.entry('victim-api.net').state === 'proposed' && r.state.history.length === before);
    check('the status the popup reads counts it as waiting', (await r.api.status('https://attacker-one.example/')).proposedCount === 1 && (await r.api.status('https://attacker-one.example/')).learnedCount === 0);
  }

  /* ---- 2. the reader ignores it --------------------------------------------------- */
  {
    const r = rig();
    await attack(r, 'victim-api.net');
    const res = await r.api.decide('victim-api.net', 'ignore');
    check('ignore dismisses the proposal', res.ok && res.state === 'dismissed' && r.entry('victim-api.net').state === 'dismissed' && r.entry('victim-api.net').dismissedAt > 0, res);
    await attack(r, 'victim-api.net');
    check('a dismissed domain is never proposed again, however much the page insists', r.entry('victim-api.net').state === 'dismissed' && r.api.proposals().length === 0);
    await r.api.apply();
    check('and still gets no rule', r.state.dnr.length === 0);
  }

  /* ---- 3. the reader approves it -------------------------------------------------- */
  {
    const r = rig();
    await attack(r, 'victim-api.net');
    check('a domain not waiting cannot be decided', (await r.api.decide('other-thing.net', 'block')).ok === false && (await r.api.decide('attacker-one.example', 'block')).ok === false);
    check('a decision must be block or ignore', (await r.api.decide('victim-api.net', 'nuke')).ok === false && r.entry('victim-api.net').state === 'proposed');
    const res = await r.api.decide('victim-api.net', 'block');
    const e = r.entry('victim-api.net');
    check('block makes it learned, with the approval stamped', res.ok && e.state === 'learned' && e.approvedAt > 0 && e.legacy === false, e);
    check('and only then is a rule written', rulesFor(r, 'victim-api.net').length === 1, r.state.dnr);
    const rule = rulesFor(r, 'victim-api.net')[0];
    check('the rule is the bounded third-party block the learner always meant', rule.priority === 1800 && rule.action.type === 'block' && rule.condition.domainType === 'thirdParty'
      && JSON.stringify(rule.condition.resourceTypes) === JSON.stringify(['image', 'xmlhttprequest', 'ping', 'webtransport']) && !rule.condition.initiatorDomains, rule);
    check('the approval is recorded as the reader\'s', r.state.history.some((h) => h.type === 'learned_tracker_domain' && /You approved/.test(h.detail.why)));
    check('the store was persisted with the stamp', r.state.written.some((w) => w.wardenone_tracker_learner && w.wardenone_tracker_learner.domains['victim-api.net'].approvedAt > 0));
    check('deciding it again is refused', (await r.api.decide('victim-api.net', 'ignore')).ok === false && r.entry('victim-api.net').state === 'learned');
  }

  /* ---- 4. deciding everything at once --------------------------------------------- */
  {
    const r = rig();
    await attack(r, 'one-tracker.net');
    await attack(r, 'two-tracker.net');
    check('two proposals are waiting', r.api.proposals().length === 2);
    const res = await r.api.decideAll('block');
    check('block all approves both', res.ok && res.decided === 2 && r.entry('one-tracker.net').state === 'learned' && r.entry('two-tracker.net').state === 'learned', res);
    check('and both are rules now', r.state.dnr.length === 2);
    const r2 = rig();
    await attack(r2, 'one-tracker.net');
    await attack(r2, 'two-tracker.net');
    const res2 = await r2.api.decideAll('ignore');
    check('ignore all dismisses both, and writes no rule', res2.ok && res2.decided === 2 && r2.api.proposals().length === 0 && r2.state.dnr.length === 0, res2);
  }

  /* ---- 5. what an earlier build left behind --------------------------------------- */
  {
    /* Recent times: observations now expire after 30 days (PRIV-01), and an epoch-old fixture
       would be swept before these checks could see it. */
    const recent = Date.now() - 3600000;
    const store = { domains: {
      'old-auto.net': { state: 'learned', hits: 9, firstSeen: recent, lastSeen: recent, sites: { 'x.example': { hits: 3 }, 'y.example': { hits: 3 }, 'z.example': { hits: 3 } }, sessions: ['s1', 's2'] },
      'approved.net': { state: 'learned', approvedAt: 1700000000000, hits: 4, firstSeen: recent, lastSeen: recent, sites: { 'x.example': { hits: 4 } } },
      'declined.net': { state: 'dismissed', dismissedAt: 1700000000000, hits: 4, firstSeen: recent, lastSeen: recent, sites: { 'x.example': { hits: 4 } } },
      'watching.net': { state: 'candidate', hits: 2, firstSeen: recent, lastSeen: recent, sites: { 'x.example': { hits: 2 } }, sessions: ['s1'] },
    } };
    const r = rig({ store });
    check('a learned entry with no approval behind it comes back as a proposal, marked legacy',
      r.entry('old-auto.net').state === 'proposed' && r.entry('old-auto.net').legacy === true && r.entry('old-auto.net').proposedAt > 0, r.entry('old-auto.net'));
    check('an approved entry stays learned, its approval kept to the day', r.entry('approved.net').state === 'learned' && r.entry('approved.net').approvedAt === 1699920000000);
    check('a dismissed entry stays dismissed', r.entry('declined.net').state === 'dismissed');
    check('a candidate keeps how many sessions it has seen -- as a count now, never the ids (PRIV-01)',
      r.entry('watching.net').sessions === 1 && r.entry('old-auto.net').sessions === 2 && r.entry('watching.net').sites === 1 && r.entry('old-auto.net').sites === 3);
    await r.api.apply();
    check('after the migration only the approved entry has a rule', r.state.dnr.length === 1 && rulesFor(r, 'approved.net').length === 1, r.state.dnr);
    const listed = r.api.proposals();
    check('the popup is told which proposals are legacy', listed.length === 1 && listed[0].domain === 'old-auto.net' && listed[0].legacy === true);
    /* a candidate that finishes its evidence after a restart */
    r.state.session = 's2';
    await forge(r, 'y.example', 'watching.net');
    await forge(r, 'z.example', 'watching.net');
    check('a candidate reaches the proposal across a restart, because its sessions survived the reload', r.entry('watching.net').state === 'proposed', r.entry('watching.net'));
  }

  for (const [alice, bob] of [
    ['alice.webflow.io', 'bob.webflow.io'],
    ['alice.github.io', 'bob.github.io'],
    ['alice.netlify.app', 'bob.netlify.app'],
    ['alice.foo.kawasaki.jp', 'bob.foo.kawasaki.jp'],
  ]) {
    const r = rig();
    await attack(r, 'analytics.' + alice);
    await attack(r, 'analytics.' + bob);
    check('proposals retain separate tenants: ' + alice,
      JSON.stringify(r.api.proposals().map(p => p.domain).sort()) === JSON.stringify([alice, bob].sort()));
    await r.api.apply();
    check('neither tenant is blocked before approval: ' + alice, r.state.dnr.length === 0);
    const approved = await r.api.decide('analytics.' + alice, 'block');
    check('approval names only the selected tenant: ' + alice,
      approved.ok && approved.domain === alice && r.entry(alice).state === 'learned' && r.entry(bob).state === 'proposed');
    check('the rule cannot cover the unrelated tenant: ' + bob,
      r.state.dnr.length === 1 && r.state.dnr[0].condition.requestDomains[0] === alice
      && !r.state.dnr.some(rule => rule.condition.requestDomains.some(d => bob === d || bob.endsWith('.' + d))));
    const saved = r.state.written[r.state.written.length - 1].wardenone_tracker_learner;
    const restored = rig({ store: saved });
    await restored.api.apply();
    check('approval and scope survive restore: ' + alice,
      restored.entry(alice).approvedAt > 0 && restored.entry(bob).state === 'proposed'
      && restored.state.dnr.length === 1 && restored.state.dnr[0].condition.requestDomains[0] === alice);
  }
  {
    const r = rig();
    await forge(r, 'news.alice.webflow.io', 'beacon-collector.net');
    await forge(r, 'shop.alice.webflow.io', 'beacon-collector.net');
    await forge(r, 'news.bob.webflow.io', 'beacon-collector.net');
    check('first-party corroboration counts tenants, not subdomains or platform apexes',
      r.entry('beacon-collector.net').sites === 2);
    for (const host of ['webflow.io', 'github.io', 'co.uk', 'amazonaws.com', '*.webflow.io', 'bad..com']) {
      check('an invalid tracker scope is refused: ' + host, r.api.norm(host) === '');
    }
    check('a www label can be a tenant', r.api.norm('www.webflow.io') === 'www.webflow.io');
    const own = rig();
    await forge(own, 'shop.alice.webflow.io', 'analytics.alice.webflow.io');
    check('one tenant does not become its own third-party tracker', Object.keys(own.api.learner().domains).length === 0);
  }
  {
    const r = rig();
    const alice = 'alice.webflow.io', bob = 'bob.webflow.io', target = 'alice.netlify.app';
    await r.api.setMode('https://shop.' + alice + '/', 'analytics.' + target, 'block');
    await r.api.setMode('https://shop.' + bob + '/', 'analytics.' + target, 'allow');
    check('per-site controls preserve both target and initiator tenant boundaries',
      r.state.dnr.length === 2 && r.state.dnr.every(rule => rule.condition.requestDomains[0] === target)
      && r.state.dnr.some(rule => rule.action.type === 'block' && rule.condition.initiatorDomains[0] === alice)
      && r.state.dnr.some(rule => rule.action.type === 'allow' && rule.condition.initiatorDomains[0] === bob));
    const a = await r.api.status('https://news.' + alice + '/');
    const b = await r.api.status('https://news.' + bob + '/');
    const c = await r.api.status('https://charlie.webflow.io/');
    check('status never borrows another tenant\'s decision',
      a.site === alice && a.items[0].mode === 'block' && b.site === bob && b.items[0].mode === 'allow' && c.items.length === 0);
    const rejected = await r.api.setMode('https://webflow.io/', target, 'block');
    check('a platform-wide initiator cannot create a per-site rule', rejected.ok === false && r.state.dnr.length === 2);
  }

  /* ---- 6. the wiring: handlers, popup, labels ------------------------------------- */
  check('the worker answers the popup\'s three questions', ["msg.kind === 'tracker-learner-history'", "msg.kind === 'tracker-learner-decide'", "msg.kind === 'tracker-learner-decide-all'"].every((k) => BG.indexOf(k) !== -1));
  const tabAllowed = BG.slice(BG.indexOf('const TAB_CONTEXT_ALLOWED_MESSAGES = new Set(['), BG.indexOf(']);', BG.indexOf('const TAB_CONTEXT_ALLOWED_MESSAGES = new Set([')));
  check('none of them can be sent by a page', !/tracker-learner/.test(tabAllowed));
  check('the learner no longer promotes to learned on its own', !/entry\.state = 'learned';\s*entry\.reason = strongHost/.test(BG) && /entry\.state = 'proposed';\s*entry\.proposedAt = day;/.test(BG));
  check('an observation never applies rules', /\/\/ A proposal changes no rule, so nothing is applied here; only a decision does that\.\s*await saveTrackerLearner\(false\);/.test(BG));
  check('the rule builder still keys on learned alone', /\.filter\(\(domain\) => TRACKER_LEARNER\.domains\[domain\] && TRACKER_LEARNER\.domains\[domain\]\.state === 'learned'\)/.test(BG));
  check('the popup shows the proposals with a decision beside each',
    /id="tracker-learner-proposals"/.test(POPUP_HTML) && /id="tracker-proposals-row"/.test(POPUP_HTML)
    && /kind: 'tracker-learner-history'/.test(POPUP_JS) && /kind: 'tracker-learner-decide', domain, decision/.test(POPUP_JS) && /kind: 'tracker-learner-decide-all', decision/.test(POPUP_JS));
  check('the popup requires review for suggestions and distinguishes independent tracker blocklists', /Suggestions need review/.test(POPUP_JS) && /Your tracker blocklists work independently/.test(POPUP_HTML));
  check('the popup names a legacy proposal for what it is', /Earlier unapproved rule; review before blocking\./.test(POPUP_JS));
  check('the Activity Center labels both moments', /proposed_tracker_domain: 'Tracker noticed, waiting for your decision'/.test(HISTORY) && /learned_tracker_domain: 'Tracker blocked everywhere, on your approval'/.test(HISTORY));

  console.log('');
  if (failures) { console.log(failures + ' check(s) failed'); process.exit(1); }
  console.log('the learner suggests; the reader decides');
})().catch((e) => { console.error(e); process.exit(1); });

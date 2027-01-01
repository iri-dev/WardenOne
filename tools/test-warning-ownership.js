/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Page-created lookalike IDs must not suppress warnings held in the private node registry. (M44, H15)
   Run: node tools/test-warning-ownership.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(layoutPath(ROOT, 'src', 'content.js'), 'utf8');
const MIN = fs.readFileSync(layoutPath(ROOT, 'content.min.js'), 'utf8');
const BRIDGE = fs.readFileSync(layoutPath(ROOT, 'bridge.js'), 'utf8');

const WARNINGS = ['wo-scam-lock', 'wo-cmd-warn', 'wo-formtrap-warn', 'wo-clip-swap'];
const OWNED_WARNINGS = WARNINGS.concat(['wo-sb-block', 'wo-paste-warn', 'wo-insecure-login', 'wo-fake-window', 'wo-fullscreen-spoof']);

let failed = 0;
function check(name, condition, extra) {
  if (condition) { console.log('  ok  - ' + name); return; }
  failed++;
  console.error('  FAIL - ' + name + (extra ? ' :: ' + extra : ''));
}

// ---------------------------------------------------------------------------
// 1. The registry itself, lifted from the engine rather than re-described here.
// ---------------------------------------------------------------------------
const decl = /const __woWarn=\{[\s\S]*?\n  \};/.exec(SRC);
if (!decl) throw new Error('__woWarn declaration not found in src/content.js');

const emitted = [];
const sandbox = { Map, console, __woEmit: (event) => emitted.push(event) };
vm.createContext(sandbox);
vm.runInContext(decl[0].replace(/^const /, 'var ') + '\nglobalThis.__W=__woWarn;', sandbox);
const W = sandbox.__W;

{
  const ours = { isConnected: true };
  check('a warning that has never been shown is not "up"', W.up('wo-cmd-warn') === false);

  W.mark('wo-cmd-warn', ours);
  check('after marking, the warning reports itself up', W.up('wo-cmd-warn') === true);
  W.mark('wo-paste-warn', { isConnected: true, textContent: 'A secret is about to be pasted' });
  check('marking a panel sends only its ID over the signed engine event bus',
    emitted.some((event) => event.type === 'warning_panel' && event.detail.id === 'wo-paste-warn'
      && Object.keys(event.detail).length === 1));
  W.mark('wo-paste-warn', { isConnected: true }, 7);
  check('a paste warning binds its isolated choice to one pending request',
    emitted.some((event) => event.type === 'warning_panel' && event.detail.id === 'wo-paste-warn'
      && event.detail.decisionId === 7));

  ours.isConnected = false;
  check('a warning removed from the page is no longer up, so it can be re-shown',
    W.up('wo-cmd-warn') === false, 'a removed warning would never reappear');

  // The decoy: an element the page created. It is not in the registry, so it cannot answer for us.
  check('a page-planted element carrying our id does not count as our warning',
    W.up('wo-formtrap-warn') === false, 'a decoy still suppresses the warning');

  check('warnings are tracked independently', W.up('wo-scam-lock') === false && W.up('wo-clip-swap') === false);
}

{
  const src = SRC.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const id of OWNED_WARNINGS) {
    check(id + ' is registered for isolated warning ownership',
      BRIDGE.includes("'" + id + "'") && src.includes('__woWarn.mark("' + id + '"'));
  }
  check('bridge requires an engine signature before creating the isolated copy',
    /type === 'warning_panel'[\s\S]*?d\.src === 'engine'[^\n]*eventSigned\(d\)[\s\S]*?showOwnedMainWarning/.test(BRIDGE));
  check('isolated warning relay captures before page listeners can stop propagation',
    BRIDGE.includes("woOn(window, 'wo-event', (e) => {")
      && /woOn\(window, 'wo-event',[\s\S]*?\}, true\);/.test(BRIDGE));
  check('isolated warning uses a closed-shadow owned overlay and trusted dismissal',
    BRIDGE.includes("woOwnedOverlay('wo-owned-main-warning')")
      && BRIDGE.includes('if (!e.isTrusted || mainWarningOverlay !== overlay || !overlay.owns(button)) return;'));
  /* One warning, one box: the isolated copy waits behind the engine's own panel. tools/browser-warning-integrity.js
     drives this in a real browser. */
  {
    const phrases = [.../^    '(wo-[a-z-]+)': '([^']+)',$/gm[Symbol.matchAll](
      BRIDGE.slice(BRIDGE.indexOf('const engineWarningPhrase'), BRIDGE.indexOf('const engineWarnings')))];
    check('every warning except the paste one waits behind the engine panel',
      phrases.map((m) => m[1]).sort().join() === OWNED_WARNINGS.filter((id) => id !== 'wo-paste-warn').sort().join());
    for (const [, id, phrase] of phrases) check(id + ' is recognized by words its panel really shows', src.includes(phrase), phrase);
    check('the paste warning always uses the isolated copy, and hides the page panel behind it',
      BRIDGE.includes('if (mainWarningOverlay || !engineWarningPhrase[id]) return false;')
        && BRIDGE.indexOf('standBehindEngineWarning(id, detail)) return;') < BRIDGE.indexOf('    retireEngineCard(id);'));
    check('only a real press closes a watched panel quietly',
      /const onPress = \(e\) => \{\s*if \(e\.isTrusted && /.test(BRIDGE) && BRIDGE.includes('if (Date.now() - pressedAt > 3000) { takeOver(); return; }'));
  }
  /* 2026-11-26 (ollama.com): both copies sat at top:24px, so the isolated card covered the engine's own. */
  {
    const owned = BRIDGE.slice(BRIDGE.indexOf('function showOwnedMainWarning'), BRIDGE.indexOf('const mainToastCopy'));
    check('the isolated copy stacks under another warning still on screen instead of over it',
      /for \(const \{ card: engineCard \} of engineWarnings\.values\(\)\)/.test(owned)
        && /top = Math\.max\(top, Math\.min\(Math\.round\(rect\.bottom\) \+ 12, Math\.round\(window\.innerHeight \* 0\.5\)\)\)/.test(owned)
        && /'top:' \+ top \+ 'px!important;/.test(owned)
        && /max-height:min\(70vh,calc\(100vh - ' \+ \(top \+ 16\) \+ 'px\)\)/.test(owned));
  }
  check('isolated warning copy is fixed in bridge and checks for occlusion',
    BRIDGE.includes('const message = mainWarningCopy[id];')
      && BRIDGE.includes("kind: 'warning-ui-compromised'"));
  const toastList = /const OWNED_TOAST_TYPES=new Set\(\[([\s\S]*?)\]\);/.exec(src);
  const toastMap = /const mainToastCopy = Object\.freeze\(\{([\s\S]*?)\n  \}\);/.exec(BRIDGE);
  const emittedToasts = toastList ? [...toastList[1].matchAll(/"([a-z_]+)"/g)].map((match) => match[1]).sort() : [];
  const ownedToasts = toastMap ? [...toastMap[1].matchAll(/^    ([a-z_]+):/gm)].map((match) => match[1]).sort() : [];
  check('every high-stakes toast emitted by MAIN has fixed isolated copy',
    emittedToasts.length >= 10 && JSON.stringify(emittedToasts) === JSON.stringify(ownedToasts)
      && emittedToasts.every((type) => src.includes(type + ':{')));
  check('the notice code asks for the isolated copy only after its own card was removed or hidden by the page',
    src.split('type:"warning_toast"').length === 2
      && /if\(card\.isConnected\)\{\s*if\(document\.hidden\|\|__woBridge\.warningVisible\(card\)\)return[^}]*\}\s*done=!0;\s*watcher\.disconnect\(\);\s*__woEmit\(\{type:"warning_toast"/.test(src)
      && src.includes('OWNED_TOAST_TYPES.has(type)&&guardToast(card,wrap,type,()=>closing)')
      && src.includes('if(event&&!1===event.isTrusted)return;'));
  const deferred = fs.readFileSync(layoutPath(ROOT, 'src', 'content-deferred.js'), 'utf8');
  check('waiting warnings are claimed when the notice code starts, not while it still waits for settings',
    deferred.split('claimPendingToasts()').length === 2
      && deferred.indexOf('claimPendingToasts()') > deferred.indexOf('const __woStartDeferred=')
      && deferred.indexOf('claimPendingToasts()') < deferred.indexOf('@wardenone-include DEFERRED-UI'));
  {
    /* The first settings can arrive without these, and a missing fallback threw away every notice. */
    const built = fs.readFileSync(layoutPath(ROOT, 'content-deferred.min.js'), 'utf8');
    const from = deferred.indexOf('const DEFAULTS={') + 'const DEFAULTS='.length;
    const defaults = vm.runInNewContext('(' + deferred.slice(from, deferred.indexOf('};', from) + 1) + ')');
    const used = [...new Set([...built.matchAll(/(?<![A-Z_])DEFAULTS\.([A-Za-z]+)/g)].map((m) => m[1]))];
    const missing = used.filter((key) => !Object.prototype.hasOwnProperty.call(defaults, key));
    check('every fallback setting the notice code reads exists in its own defaults', used.length > 0 && !missing.length, missing.join());
  }
  check('the bridge accepts signed warnings from the deferred file that really draws them',
    /type === 'warning_toast'\) \{\s*if \(d\.src === 'deferred' && eventSigned\(d\)\) showOwnedMainToast/.test(BRIDGE)
      && /type === 'warning_panel'\) \{\s*if \(\(d\.src === 'engine' \|\| d\.src === 'deferred'\) && eventSigned\(d\)\)/.test(BRIDGE)
      && BRIDGE.includes("woOwnedOverlay('wo-owned-security-toast')"));
  check('warnings raised before the toast listener is ready are delivered after it registers',
    src.includes('const __woToastPending=[];')
      && src.includes('if(__woToastPending.length>32)__woToastPending.shift()')
      && src.indexOf('woOn(document,"wo-event",') < src.indexOf('__woToastReady=!0;')
      && src.includes('showToast(pending.type,pending.detail)'));
  check('paste continuation belongs to the isolated overlay, not the page-owned panel',
    !/go\.textContent="Paste anyway"/.test(src)
      && BRIDGE.includes("continuePaste.textContent = 'Paste anyway'")
      && BRIDGE.includes('if (!e.isTrusted || mainWarningOverlay !== overlay || !overlay.owns(continuePaste)) return;'));
  check('the isolated choice is signed and the engine rejects replayed decisions',
    BRIDGE.includes("const type = 'warning_decision'")
      && BRIDGE.includes('if (!dispatchWarningDecision(id, decisionId)) return;')
      && src.includes('"warning_decision"!==d.type||"bridge"!==d.src||!__woEventTrusted(d,e)')
      && src.includes('seq<=pasteDecisionSeq')
      && src.includes('d.detail.decisionId!==pasteDecisionId'));
}

{
  const start = SRC.indexOf('let pasteWarned=!1,');
  const end = SRC.indexOf('const showPastePanel=', start);
  if (start < 0 || end < start) throw new Error('paste decision listener was not found');
  let listener = null;
  let accepted = 0;
  const context = {
    document: {}, Number,
    woOn: (_target, type, fn) => { if (type === 'wo-event') listener = fn; },
    __woEventTrusted: (detail) => detail.emac === 'valid',
  };
  vm.createContext(context);
  vm.runInContext(SRC.slice(start, end)
    + '\nglobalThis.setPasteDecision=(id,fn)=>{pasteDecisionId=id;pasteDecision=fn};'
    + '\nglobalThis.pasteDecisionSequence=()=>pasteDecisionSeq;', context);
  if (!listener) throw new Error('paste decision listener was not installed');
  const decision = (seq, id, mac = 'valid') => ({ detail: {
    type: 'warning_decision', src: 'bridge', eseq: seq, emac: mac,
    detail: { id: 'wo-paste-warn', decisionId: id },
  } });
  context.setPasteDecision(8, () => { accepted++; });
  listener(decision(1, 8, 'forged'));
  listener(decision(2, 7));
  check('forged and old-request decisions cannot continue a paste', accepted === 0);
  listener(decision(3, 8));
  check('a signed choice continues its own pending paste once', accepted === 1);
  listener(decision(3, 8));
  context.setPasteDecision(9, () => { accepted++; });
  listener(decision(4, 8));
  check('replay of a previous paste choice cannot authorize the next request', accepted === 1);
  listener(decision(5, 9));
  check('a new signed choice can authorize the new request', accepted === 2 && context.pasteDecisionSequence() === 5);
}

// ---------------------------------------------------------------------------
// 2. Every one of the four asks the registry, and none of them asks the document.
//    Checked in the shipped build, because that is the file the browser loads.
// ---------------------------------------------------------------------------
{
  const codeOnly = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
  const src = codeOnly(SRC);
  const min = codeOnly(MIN);

  for (const id of WARNINGS) {
    check(id + ' no longer asks the document whether it is showing',
      !src.includes('getElementById("' + id + '")'),
      'the decoy suppression is back');
    check(id + ' asks the private registry instead',
      src.includes('__woWarn.up("' + id + '")'));
    check(id + ' records the node it built',
      src.includes('__woWarn.mark("' + id + '"'));
    check(id + ' carries the same arrangement into the shipped build',
      min.includes('__woWarn.up("' + id + '")') && !min.includes('getElementById("' + id + '")'));
  }
}

if (failed) { console.error('\n' + failed + ' warning-ownership check(s) failed'); process.exit(1); }
console.log('\nthe warned-about page cannot suppress its own warning with a decoy');

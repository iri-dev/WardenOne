/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Keep forced layout reads off ordinary interaction paths.
   Run: node tools/test-hot-path-layout.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const source = fs.readFileSync(layoutPath(ROOT, 'src', 'content.js'), 'utf8');

function slice(from, to, what) {
  const a = source.indexOf(from);
  assert(a >= 0, what + ': start anchor missing (' + from.slice(0, 40) + ')');
  const b = source.indexOf(to, a + from.length);
  assert(b > a, what + ': end anchor missing (' + to.slice(0, 40) + ')');
  return source.slice(a, b);
}
/* Comments explain why a read is avoided and would otherwise fail the check that they
   document -- the ordering assertion below matched the phrase "getComputedStyle" inside
   the comment explaining that getComputedStyle now runs second. Line comments are
   stripped only when they own the whole line, so a "https://" inside real code survives. */
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

/* The parentheses make V8 compile the engine's start function with the file. Bare, it was parsed twice,
   the second time just before CNN first painted: about 9 ms (traced 2026-12-11). */
assert(fs.readFileSync(layoutPath(ROOT, 'content.min.js'), 'utf8').includes('const __woStartRuntime=(()=>{'),
  'the shipped engine start function must stay in parentheses');

/* ---- the click path -------------------------------------------------------- */
const clickText = code(slice('clickText=el=>{', 'clickTarget=el=>{', 'clickText'));
assert(!/\binnerText\b/.test(clickText),
  'clickText must not read innerText -- it is layout-dependent, and this runs on every '
  + 'click on anything button-shaped, before the filter that rejects almost all of them');
assert(/\btextContent\b/.test(clickText),
  'clickText still has to read the label, just without forcing layout');
for (const forbidden of ['getBoundingClientRect', 'getComputedStyle', 'offsetWidth', 'offsetHeight']) {
  assert(!clickText.includes(forbidden), 'clickText must not call ' + forbidden);
}

/* Ordering: the cheap regex must reject before anything measures the page.
   looksCovered calls elementFromPoint, which is a forced layout -- fine once a label
   has actually matched, never as the opening move. */
const handler = code(slice('const target=clickTarget(e.target);', 'warnedClick.add(target)', 'click handler'));
const filterAt = handler.indexOf('SENSITIVE_CLICK.test');
const coveredAt = handler.indexOf('looksCovered(');
assert(filterAt >= 0, 'the click handler still filters on SENSITIVE_CLICK');
assert(coveredAt >= 0, 'the click handler still checks whether the control was covered');
assert(filterAt < coveredAt,
  'the cheap word test must run before elementFromPoint, not after');

/* ---- the consent scanner --------------------------------------------------- */
/* Measured as the single most expensive thing WardenOne did while dragging Spotify's
   volume slider: 26ms of a 32ms budget. Its MutationObserver watches the 'style'
   attribute across the whole document, and a slider rewrites its inline style on every
   frame it moves -- so a drag became a continuous full-document scan. One scan calls
   isVisible on up to 500 candidates, and isVisible used to compute style before
   testing the rect. */
const consent = fs.readFileSync(layoutPath(ROOT, 'consent-reject.js'), 'utf8');
const isVisibleAt = consent.indexOf('function isVisible(el)');
assert(isVisibleAt > 0, 'isVisible is where the slice expects it');
const isVisible = code(consent.slice(isVisibleAt, consent.indexOf('function collectRoots', isVisibleAt)));
{
  const rectAt = isVisible.indexOf('getBoundingClientRect');
  const styleAt = isVisible.indexOf('getComputedStyle');
  assert(rectAt > 0 && styleAt > 0, 'isVisible still does both reads');
  assert(rectAt < styleAt,
    'isVisible must test the rect BEFORE computing style -- both conditions must hold, so '
    + 'the order is free, and style is the expensive half paid for every off-screen candidate');
}
{
  const elementText = code(consent.slice(consent.indexOf('function elementText(el)'),
    consent.indexOf('function ', consent.indexOf('function elementText(el)') + 10)));
  assert(!/\bel\.innerText\b/.test(elementText),
    'elementText must not read innerText -- it forces layout, and textContent is already '
    + 'in the same joined string');
  assert(/\bleadingText\(el, 500\)/.test(elementText), 'elementText still needs the text, read only as far as it keeps');
  const leadingText = code(consent.slice(consent.indexOf('function leadingText(el, limit)'),
    consent.indexOf('function elementText(el)')));
  assert(/createTreeWalker/.test(leadingText) && !/innerText/.test(leadingText),
    'leadingText walks text nodes and never forces layout');
}
{
  /* The document-wide reject scan runs safeRejectCandidate on every link and button: the cheap stem check must come
     before controlLabel's innerText. */
  const safe = code(consent.slice(consent.indexOf('function safeRejectCandidate(el)'),
    consent.indexOf('function ', consent.indexOf('function safeRejectCandidate(el)') + 10)));
  assert(safe.indexOf('mayBeRejectControl(el)') > 0 && safe.indexOf('mayBeRejectControl(el)') < safe.indexOf('controlLabel(el)'),
    'safeRejectCandidate checks the stems before reading innerText');
}
{
  /* controlLabel takes the FIRST truthy bit rather than joining, so innerText there is
     load-bearing -- this asserts the distinction was understood, not copied. */
  const controlLabel = code(consent.slice(consent.indexOf('function controlLabel(el)'),
    consent.indexOf('function ', consent.indexOf('function controlLabel(el)') + 10)));
  assert(/\bel\.innerText\b/.test(controlLabel),
    'controlLabel picks the first truthy label, so dropping innerText there would change '
    + 'which label wins -- it must stay');
}
{
  const queueScan = code(consent.slice(consent.indexOf('function queueScan('),
    consent.indexOf('function startObserver')));
  assert(/throttled\s*!==\s*true\s*&&\s*!needsTimedScan/.test(queueScan),
    'a completed choice must quiet timed discovery while allowing filtered returning-banner mutations');
  const queueFunction = code(consent.slice(consent.indexOf('function queueScan('),
    consent.indexOf('function mutationNodeMayAffectConsent(')));
  let frames = 0;
  const quiet = vm.createContext({ Date, woAbort: { signal: { aborted: false } },
    requestAnimationFrame() { frames++; }, woTimeout() {}, scan() {}, pagePainted() { return true; } });
  vm.runInContext('let settled=true,scanQueued=false,active=true,needsTimedScan=false,lastScanAt=0,scanDeferred=null;const SCAN_MIN_GAP_MS=250;'
    + queueFunction + '\nqueueScan();', quiet);
  assert.strictEqual(frames, 0, 'startup timers must do no scanning after a completed choice');
  vm.runInContext('queueScan(true);', quiet);
  assert.strictEqual(frames, 1, 'a filtered returning banner must still schedule a throttled scan');
  /* Mentioning the constant is not enough -- a disabled gate still mentions it. The
     gate itself has to be there and has to compare against it. */
  assert(/throttled\s*===\s*true/.test(queueScan),
    'queueScan must actually branch on the mutation-driven flag');
  assert(/<\s*SCAN_MIN_GAP_MS/.test(queueScan),
    'mutation-driven scans must be rate-limited, or a slider drag scans every frame');
  assert(/scanDeferred/.test(queueScan),
    'a throttled request must be deferred rather than dropped, or a banner arriving '
    + 'inside the window is never acted on');
  const observer = code(consent.slice(consent.indexOf('function startObserver'),
    consent.indexOf('function start()')));
  assert(/mutationsMayAffectConsent\(records\)/.test(observer),
    'the consent observer must reject unrelated mutations before waking the full scanner');
  assert(/queueScan\(true\)/.test(observer),
    'the observer must ask for the throttle explicitly -- a MutationObserver passes its '
    + 'records array, which is truthy, so it cannot be inferred from the argument');
  /* Inline style is what animations and drag feedback rewrite. Watching it document-wide
     meant a full consent scan per frame of any drag, on any site. */
  const filter = (observer.match(/attributeFilter:\s*\[[^\]]*\]/) || [''])[0];
  assert(filter, 'the consent observer still declares an attributeFilter');
  assert(!/['"]style['"]/.test(filter),
    "the consent observer must not watch 'style' -- a range slider rewrites it every "
    + 'frame it moves, and banners that reveal that way are covered by the timed passes');
  assert(/['"]class['"]/.test(filter),
    'class must still be watched -- it is how banners actually toggle visible');
}
{
  const observerSource = consent.slice(consent.indexOf('function startObserver()'),
    consent.indexOf('function start()'));
  let onMutation;
  let filterCalls = 0;
  let scanCalls = 0;
  let visibilityChecks = 0;
  const sandbox = {
    document: { documentElement: {} },
    woObserver(callback) { onMutation = callback; return { observe() {}, disconnect() {} }; },
    woTimeout() {},
    mutationsMayAffectConsent() { filterCalls++; return true; },
    queueScan() { scanCalls++; },
    woAbort: { signal: { aborted: false } }, OBSERVER_LIFETIME_MS: 120000,
    handledSurfaces: new Map(), everActed: true,
    refreshHandledSurfaces() { visibilityChecks++; },
  };
  vm.createContext(sandbox);
  vm.runInContext('let scanQueued = false, scanDeferred = null, active = true, observer = null, domVersion = 0, firstScanAt = 1, needsTimedScan = true;\n'
    + observerSource + '\nstartObserver();this.version = () => domVersion;', sandbox);
  assert.strictEqual(typeof onMutation, 'function');
  {
    /* The container match cache is only safe if every callback marks the page changed, skipped ones included. */
    const before = sandbox.version();
    vm.runInContext('scanQueued = true', sandbox);
    onMutation([{ type: 'childList', addedNodes: [] }]);
    vm.runInContext('scanQueued = false; active = false', sandbox);
    onMutation([{ type: 'childList', addedNodes: [] }]);
    vm.runInContext('active = true', sandbox);
    assert.strictEqual(sandbox.version(), before + 2, 'every observer callback bumps domVersion, even one that schedules nothing');
  }
  for (const state of ['scanQueued', 'scanDeferred', 'active']) {
    vm.runInContext(state + ' = ' + (state === 'active' ? 'false' : 'true'), sandbox);
    onMutation([{ type: 'childList', addedNodes: [] }]);
    assert.strictEqual(filterCalls, 0, 'a pending or inactive scan must skip the mutation filter: ' + state);
    assert.strictEqual(visibilityChecks, 0, 'a pending or inactive scan must not measure banner visibility: ' + state);
    vm.runInContext(state + ' = ' + (state === 'active' ? 'true' : 'false'), sandbox);
  }
  onMutation([{ type: 'childList', addedNodes: [] }]);
  assert.strictEqual(filterCalls, 1, 'an idle observer still filters new mutations');
  assert.strictEqual(scanCalls, 1, 'a matching mutation still schedules a scan');
  assert.strictEqual(visibilityChecks, 1, 'only a matching mutation measures handled banners');
  const detached = { isConnected: false }, remembered = { control: { isConnected: false }, hidden: false };
  sandbox.handledSurfaces.set(detached, remembered);
  vm.runInContext('scanQueued=true;', sandbox);
  onMutation([{ type: 'childList', addedNodes: [], removedNodes: [detached] }]);
  assert.strictEqual(remembered.hidden, true, 'a detached banner is remembered even while another scan is pending');
  assert.strictEqual(filterCalls, 1, 'remembering detachment does not run the expensive mutation filter');
  assert.strictEqual(visibilityChecks, 1, 'remembering detachment does not force layout');
}
{
  /* The 250ms throttle only caps how often a scan can happen; it does not make an
     1800-node scan cheap. Run the real mutation filter so a range control changing
     its state class and value label cannot wake that scan at all. */
  const declarations = [
    (consent.match(/const CONSENT_FRAME_HINT_RE = [^\n]+;/) || [''])[0],
    consent.slice(consent.indexOf('const CONTAINER_SELECTOR = ['), consent.indexOf('const CONTROL_SELECTOR = [')),
    (consent.match(/const STRONG_CONSENT_TEXT_RE = [^\n]+;/) || [''])[0],
    (consent.match(/const WEAK_CONSENT_TEXT_RE = [^\n]+;/) || [''])[0],
    (consent.match(/const CONSENT_ACTION_TEXT_RE = [^\n]+;/) || [''])[0],
    consent.slice(consent.indexOf('function hasConsentLanguage('), consent.indexOf('function hasStrongConsentLanguage(')),
    consent.slice(consent.indexOf('function mutationNodeMayAffectConsent('), consent.indexOf('function startObserver(')),
  ].join('\n');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(declarations + '\nthis.testMutations = mutationsMayAffectConsent;', sandbox);
  const containerSelector = vm.runInContext('CONTAINER_SELECTOR', sandbox);
  for (const [broad, covered] of [
    ['cookie', ['cookieyes', 'cookielaw', 'cookiehub']],
    ['cmp', ['qc-cmp']],
    ['privacy', ['privacy-manager']],
  ]) {
    assert(containerSelector.includes('[id*="' + broad + '" i]')
      && containerSelector.includes('[class*="' + broad + '" i]'),
    'the broad consent selector must cover ' + covered.join(', '));
    for (const specific of covered) assert(!containerSelector.includes('"' + specific + '"'),
      specific + ' must not add a redundant selector arm');
  }
  const node = (values) => Object.assign({
    nodeType: 1, id: '', className: '', textContent: '', parentElement: null,
    getAttribute() { return null; }, matches() { return false; }, querySelector() { return null; },
  }, values || {});
  const slider = node({ className: 'volume-slider active', textContent: 'Volume 61' });
  assert.strictEqual(sandbox.testMutations([
    { type: 'attributes', target: slider, attributeName: 'class' },
    { type: 'childList', target: slider, addedNodes: [{ nodeType: 3, nodeValue: '61' }] },
  ]), false, 'volume feedback must not wake the document-wide consent scan');
  assert.strictEqual(sandbox.testMutations([
    { type: 'childList', addedNodes: [node({ id: 'onetrust-banner-sdk' })] },
  ]), true, 'a known consent vendor inserted late must still wake the scanner');
  assert.strictEqual(sandbox.testMutations([
    { type: 'childList', addedNodes: [node({ textContent: 'We use cookies. Reject all or accept all.' })] },
  ]), true, 'an obfuscated consent banner with no useful attributes must still wake the scanner');
  {
    let parentReads = 0;
    const single = node({ textContent: 'We use cookies. Reject all or accept all.' });
    Object.defineProperty(single, 'parentElement', { get() { parentReads++; return null; } });
    assert.strictEqual(sandbox.testMutations([{ type: 'childList', addedNodes: [single] }]), true);
    assert.strictEqual(parentReads, 0, 'one added node cannot be nested in the same batch');
  }
  let rootReads = 0;
  let childReads = 0;
  let descendantQueries = 0;
  const root = node({ childNodes: [], querySelector() { descendantQueries++; return null; } });
  Object.defineProperty(root, 'textContent', { get() { rootReads++; return 'ordinary content'; } });
  const children = Array.from({ length: 100 }, () => {
    const child = node({ parentElement: root, childNodes: [] });
    Object.defineProperty(child, 'textContent', { get() { childReads++; return 'ordinary content'; } });
    return child;
  });
  assert.strictEqual(sandbox.testMutations([
    { type: 'childList', addedNodes: [root] },
    { type: 'childList', addedNodes: children },
  ]), false);
  assert.strictEqual(rootReads, 1, 'the added subtree should be read once');
  assert.strictEqual(childReads, 0, 'nested additions should not rebuild their subtree text');
  assert.strictEqual(descendantQueries, 1, 'the consent selector should inspect the outer root once');
  const subtree = (attrs, localName = 'div') => node({
    textContent: 'ordinary content',
    getElementsByTagName() { return [{ localName, getAttribute(name) { return attrs[name] || null; } }]; },
    querySelector() { throw new Error('broad descendant selector ran'); },
  });
  for (const [attrs, localName] of [
    [{ id: 'cookieyes-banner' }], [{ class: 'qc-cmp-cleanslate' }],
    [{ class: 'privacy-manager' }], [{ class: 'x cky-panel' }], [{ id: 'cky' }],
    [{ role: 'dialog' }], [{ 'aria-modal': 'true' }],
    [{ 'aria-label': 'Privacy choices' }], [{ 'data-testid': 'cookie-banner' }],
    [{}, 'dialog'],
  ]) {
    assert.strictEqual(sandbox.testMutations([{ type: 'childList', addedNodes: [subtree(attrs, localName)] }]), true,
      'a nested consent marker still wakes the scanner: ' + JSON.stringify(attrs));
  }
  for (const attrs of [{ class: 'card' }, { class: 'tricky' }, { 'data-test': 'cookie-banner' }]) {
    assert.strictEqual(sandbox.testMutations([{ type: 'childList', addedNodes: [subtree(attrs)] }]), false,
      'ordinary descendants do not wake the scanner: ' + JSON.stringify(attrs));
  }
  for (const [, attribute, token] of containerSelector.matchAll(/\[(id|class|aria-label|data-testid)\*="([^"]+)" i\]/g)) {
    const attrs = { [attribute]: 'x' + token + 'y' };
    assert.strictEqual(sandbox.testMutations([{ type: 'childList', addedNodes: [subtree(attrs)] }]), true,
      'the direct descendant scan must cover ' + attribute + '*=' + token);
  }
  for (const attrs of [{ class: 'cky' }, { class: 'x\tcky\ny' }, { class: 'cky-panel' },
    { class: 'x cky-panel' }, { id: 'cky-panel' }]) {
    assert.strictEqual(sandbox.testMutations([{ type: 'childList', addedNodes: [subtree(attrs)] }]), true,
      'the direct descendant scan must cover the cky selector: ' + JSON.stringify(attrs));
  }
  /* DOM-shaped children: the filter walks firstChild/nextSibling, as a real element offers. */
  const withChildren = (list) => {
    list.forEach((c, i) => { c.nextSibling = list[i + 1] || null; });
    return { childNodes: list, firstChild: list[0] || null };
  };
  const late = node(Object.assign({ parentElement: root }, withChildren([{ nodeType: 3, nodeValue: 'Cookie choices' }])));
  assert.strictEqual(sandbox.testMutations([
    { type: 'childList', addedNodes: [root, late] },
  ]), true, 'direct consent text in a nested addition should still wake the scanner');

  {
    let ancestorReads = 0;
    let parent = null;
    for (let i = 0; i < 12; i++) {
      const above = parent;
      parent = node();
      Object.defineProperty(parent, 'parentElement', { get() { ancestorReads++; return above; } });
    }
    const leaves = Array.from({ length: 100 }, () => node({ parentElement: parent }));
    assert.strictEqual(sandbox.testMutations([{ type: 'childList', addedNodes: leaves }]), false);
    assert(ancestorReads < 24, 'sibling additions should share the ancestor walk within one mutation batch');
  }

  /* The per-node test must answer exactly as the joined form it replaced, which built a fresh
     array of identity fields per node and joined the direct text nodes with spaces. That form is
     kept here as the reference and run in its own realm against random nodes over the fields
     and words that decide it, nested and not, with and without attributes. */
  const REFERENCE = [
    'function mutationNodeMayAffectConsent(node, nested, fullText) {',
    '  try {',
    '    if (!node) return false;',
    "    if (node.nodeType === 3) return hasConsentLanguage(String(node.nodeValue || ''));",
    '    if (node.nodeType !== 1) return false;',
    "    const role = node.getAttribute && node.getAttribute('role');",
    "    const identity = [node.id, typeof node.className === 'string' ? node.className : '', role,",
    "      node.getAttribute && node.getAttribute('aria-label'), node.getAttribute && node.getAttribute('data-testid'),",
    "      node.getAttribute && node.getAttribute('data-test')].filter(Boolean).join(' ');",
    '    if (CONSENT_FRAME_HINT_RE.test(identity)) return true;',
    "    if (String(node.tagName || '').toLowerCase() === 'dialog' || role === 'dialog'",
    "        || (node.getAttribute && node.getAttribute('aria-modal') === 'true')) return true;",
    '    if (!nested && node.matches && node.matches(CONTAINER_SELECTOR)) return true;',
    '    let text;',
    '    if (nested && node.childNodes) {',
    '      const direct = [];',
    "      for (const child of node.childNodes) if (child.nodeType === 3) direct.push(child.nodeValue || '');",
    "      text = direct.join(' ');",
    '    } else {',
    "      const all = String(node.textContent || '');",
    '      text = fullText ? all : all.slice(0, 2400);',
    '    }',
    '    if (hasConsentLanguage(text)) return true;',
    '    if (CONSENT_ACTION_TEXT_RE.test(text)) {',
    "      const parentText = String(node.parentElement && node.parentElement.textContent || '').slice(0, 2400);",
    '      if (hasConsentLanguage(parentText)) return true;',
    '    }',
    '    return !nested && !!(node.querySelector && node.querySelector(CONTAINER_SELECTOR));',
    '  } catch (_) {',
    '    return false;',
    '  }',
    '}',
  ].join('\n');
  const shippedText = consent.slice(consent.indexOf('function mutationNodeMayAffectConsent('), consent.indexOf('function consentHint('));
  assert(/id = attributed \? node\.id/.test(shippedText) && /consentHint\(id\)/.test(shippedText),
    'the shipped filter caches each reflected identity field before testing it');
  const referenceRealm = {};
  vm.createContext(referenceRealm);
  vm.runInContext(declarations.replace(shippedText, REFERENCE + '\n'), referenceRealm);
  const reference = vm.runInContext('mutationNodeMayAffectConsent', referenceRealm);
  const shipped = vm.runInContext('mutationNodeMayAffectConsent', sandbox);
  assert(/filter\(Boolean\)/.test(String(reference)) && !/filter\(Boolean\)/.test(String(shipped)), 'the two forms are the ones meant');
  const words = ['', 'card', 'cookie', 'onetrust', 'sp_message', 'privacy-manager', 'Consent', 'privacy', 'settings',
    'reject all', 'manage', 'partners', 'cookies-x', 'xcookie', 'dialog', 'true', 'item 3', 'do not', 'sell'];
  let seed = 7;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  const pick = () => words[rnd(words.length)];
  let positives = 0;
  for (let i = 0; i < 4000; i++) {
    const attrs = {};
    for (const name of ['role', 'aria-label', 'data-testid', 'data-test', 'aria-modal']) if (!rnd(3)) attrs[name] = pick();
    const id = rnd(3) ? '' : pick();
    const className = rnd(2) ? '' : pick() + (rnd(2) ? ' ' + pick() : '');
    const texts = Array.from({ length: rnd(4) }, () => (rnd(3) ? { nodeType: 3, nodeValue: pick() } : { nodeType: 1 }));
    const n = node(Object.assign({
      id, className, tagName: rnd(12) ? 'DIV' : 'DIALOG',
      parentElement: { textContent: rnd(2) ? 'we use cookies' : 'ordinary' },
      textContent: texts.map((t) => t.nodeValue || '').join(''),
      hasAttributes: () => !!id || !!className || Object.keys(attrs).length > 0,
      getAttribute: (name) => (Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null),
    }, withChildren(texts)));
    for (const nested of [true, false]) {
      const want = reference(n, nested, !nested);
      assert.strictEqual(shipped(n, nested, !nested), want,
        'the per-field filter diverged from the joined form: ' + JSON.stringify({ id, className, attrs, nested }));
      if (want) positives++;
    }
  }
  assert(positives > 1000 && positives < 7000, 'the random nodes exercise both answers (' + positives + ' of 8000 positive)');

  /* Without the batch argument the root still checks every descendant, as before.
     Compare that path with mixed added/prebuilt trees, including detached subtrees. */
  const batchReferenceRealm = {};
  vm.createContext(batchReferenceRealm);
  vm.runInContext(declarations.replace('mutationNodeMayAffectConsent(node, nested, !nested, batch)',
    'mutationNodeMayAffectConsent(node, nested, !nested)')
    + '\nthis.testMutations = mutationsMayAffectConsent;', batchReferenceRealm);
  const namesMatch = vm.runInContext('consentContainerNamesMatch', sandbox);
  const labelMatch = /cookie|consent|privacy/i;
  const batchStats = { attributes: 0 };
  const makeElement = (attrs = {}, children = [], options = {}) => {
    const el = node({
      nodeType: 1, localName: options.dialog ? 'dialog' : 'div', tagName: options.dialog ? 'DIALOG' : 'DIV',
      id: attrs.id || '', className: options.svg ? {} : attrs.class || '',
      hasAttributes: () => Object.keys(attrs).length > 0,
      getAttribute(name) { batchStats.attributes++; return attrs[name] || null; },
      matches() {
        return el.localName === 'dialog' || namesMatch(attrs.id, attrs.class) || attrs.role === 'dialog'
          || attrs['aria-modal'] === 'true' || labelMatch.test(attrs['aria-label'] || '')
          || labelMatch.test(attrs['data-testid'] || '');
      },
      getElementsByTagName() {
        const descendants = [];
        const visit = (parent) => {
          for (const child of parent.childNodes || []) if (child.nodeType === 1) {
            descendants.push(child);
            visit(child);
          }
        };
        visit(el);
        return descendants;
      },
      querySelector() { return el.getElementsByTagName('*').find((child) => child.matches()) || null; },
    });
    Object.assign(el, withChildren(children));
    for (const child of children) child.parentNode = child.parentElement = el;
    Object.defineProperty(el, 'textContent', {
      get() { return children.map((child) => child.nodeType === 3 ? child.nodeValue || '' : child.textContent).join(''); },
    });
    return el;
  };
  const text = (value) => ({ nodeType: 3, nodeValue: value });
  for (const attrs of [
    { id: 'xcookiey' }, { class: 'xconsenty' }, { class: 'x cky-panel' }, { class: 'x\tcky\ny' },
    { 'aria-label': 'xprivacyy' }, { 'data-testid': 'xcookiey' }, { 'data-test': 'sp_message' },
    { role: 'dialog' }, { 'aria-modal': 'true' },
  ]) {
    const child = makeElement(attrs);
    const parent = makeElement({}, [child]);
    assert.strictEqual(sandbox.testMutations([{ addedNodes: [parent, child] }]), true,
      'batch descendants preserve both broad container markers and identity hints: ' + JSON.stringify(attrs));
  }
  for (const child of [makeElement({ class: 'CookieConsent' }, [], { svg: true }),
    makeElement({}, [], { dialog: true })]) {
    const parent = makeElement({}, [child]);
    assert.strictEqual(sandbox.testMutations([{ addedNodes: [parent, child] }]), true,
      'nested SVG class attributes and attribute-free dialogs retain their container checks');
  }
  {
    const child = makeElement({}, [text('x'), text('cookie'), text('y')]);
    const parent = makeElement({}, [child]);
    assert.strictEqual(parent.textContent, 'xcookiey');
    assert.strictEqual(sandbox.testMutations([{ addedNodes: [parent, child] }]), true,
      'a nested addition still checks direct text with spaces between sibling text nodes');
  }
  {
    const children = Array.from({ length: 100 }, () => makeElement({ class: 'card' }));
    const parent = makeElement({}, children);
    const records = [{ addedNodes: [parent] }, { addedNodes: children }];
    batchStats.attributes = 0;
    assert.strictEqual(batchReferenceRealm.testMutations(records), false);
    const before = batchStats.attributes;
    batchStats.attributes = 0;
    assert.strictEqual(sandbox.testMutations(records), false);
    assert.strictEqual(batchStats.attributes, 500,
      'each nested negative identity is read in one pass, alongside its hint/text check');
    assert.strictEqual(before - batchStats.attributes, 600,
      'a hundred nested additions avoid six duplicate attribute reads each');
  }
  let negativeBatches = 0;
  let positiveBatches = 0;
  const markers = ['card', 'ordinary', 'xcookiey', 'sp_message', 'xprivacyy', 'x cky-panel', 'tricky'];
  for (let i = 0; i < 1200; i++) {
    const added = [];
    const grow = (depth) => {
      const attrs = {};
      if (!rnd(2)) attrs.class = 'card';
      if (!rnd(8)) attrs[['id', 'class', 'aria-label', 'data-testid', 'data-test'][rnd(5)]] = markers[rnd(markers.length)];
      if (!rnd(40)) attrs[['role', 'aria-modal'][rnd(2)]] = rnd(2) ? 'dialog' : 'true';
      const children = depth ? Array.from({ length: rnd(4) }, () => grow(depth - 1)) : [];
      if (!rnd(8)) children.push(text(rnd(2) ? 'ordinary' : 'cookie'));
      const el = makeElement(attrs, children, { svg: !rnd(16), dialog: !rnd(80) });
      if (rnd(3)) added.push(el);
      return el;
    };
    const root = grow(3);
    added.push(root);
    if (!rnd(3)) added.reverse();
    if (!rnd(5)) added.push(makeElement({ 'data-test': 'sp_choice' }));
    const records = [{ type: 'childList', addedNodes: added }];
    if (!rnd(7)) records.unshift({ type: 'attributes', target: grow(0), attributeName: 'class' });
    const expected = batchReferenceRealm.testMutations(records);
    assert.strictEqual(sandbox.testMutations(records), expected,
      'mixed added/prebuilt/detached trees preserve the pre-batch filter answer at case ' + i);
    if (expected) positiveBatches++; else negativeBatches++;
  }
  assert(positiveBatches > 100 && negativeBatches > 100,
    'mixed-tree comparisons exercise both filter answers: ' + positiveBatches + '/' + negativeBatches);
}
{
  const declarations = [
    consent.slice(consent.indexOf('const CONTAINER_MATCH_MAX_AGE_MS'), consent.indexOf('function getControls(')),
    consent.slice(consent.indexOf('function visibleControlsInDocument('), consent.indexOf('function tryTwitchReject(')),
  ].join('\n');
  const banner = { id: 'shadow-cookie-banner', localName: 'div', hasAttributes: () => true,
    getAttribute: (n) => (n === 'id' ? 'shadow-cookie-banner' : null), getBoundingClientRect: () => ({ width: 400, height: 120 }) };
  const reject = { id: 'shadow-reject' };
  const documentRoot = { querySelectorAll: () => [] };
  /* Containers come from one '*' pass (a shadow root has no getElementsByTagName); controls from CONTROL_SELECTOR. */
  const shadowRoot = { querySelectorAll: (selector) => selector === '*' ? [banner] : [reject] };
  let rootWalks = 0;
  const sandbox = {
    document: documentRoot, CONTAINER_SELECTOR: 'banner', CONTROL_SELECTOR: 'button',
    innerWidth: 1000, innerHeight: 800, CONSENT_ACTION_TEXT_RE: /reject/i, elementText: () => '',
    collectRoots: () => { rootWalks++; return [documentRoot, shadowRoot]; },
    looksLikeConsentContainer: () => true, containerScore: () => 0, isVisible: () => true,
    observer: null, domVersion: 0, WeakMap, Date,
  };
  vm.createContext(sandbox);
  vm.runInContext(declarations + '\nthis.getContainers = getContainers; this.visibleControls = visibleControlsInDocument;'
    + 'this.matches = containerMatches;', sandbox);
  const roots = sandbox.collectRoots();
  assert.strictEqual(sandbox.getContainers(roots)[0], banner, 'a shadow-root banner stays discoverable');
  {
    /* The match cache: reused while nothing changed, refreshed after a change or a second, never without an observer. */
    let passes = 0;
    const counted = { querySelectorAll: () => { passes++; return [banner]; } };
    sandbox.matches(counted); sandbox.matches(counted);
    assert.strictEqual(passes, 2, 'with no observer every scan matches afresh');
    sandbox.observer = {};
    passes = 0;
    sandbox.matches(counted); sandbox.matches(counted); sandbox.matches(counted);
    assert.strictEqual(passes, 1, 'with the observer quiet, one selector pass serves the next scans');
    sandbox.domVersion++;
    sandbox.matches(counted);
    assert.strictEqual(passes, 2, 'any observed change matches afresh');
    const realNow = Date.now;
    sandbox.Date = { now: () => realNow() + 1500 };
    sandbox.matches(counted);
    assert.strictEqual(passes, 3, 'and so does a list older than a second');
    sandbox.Date = Date; sandbox.observer = null;
  }
  assert.strictEqual(sandbox.visibleControls(roots)[0], reject, 'the same shadow root supplies its controls');
  assert.strictEqual(rootWalks, 1, 'one scan should collect document and shadow roots once');
  const scan = consent.slice(consent.indexOf('function scan()'), consent.indexOf('function queueScan('));
  assert(/const roots = collectRoots\(document\);/.test(scan) && (scan.match(/collectRoots\(document\)/g) || []).length === 1
    && /const containers = getContainers\(roots(?:, \w+)?\);/.test(scan) && /tryKnownCmp\(roots\)/.test(scan)
    && /tryGenericReject\(roots(?:, \w+)?\)/.test(scan), 'scan must collect shared roots once and pass them to all consent searches');
}
{
  const declarations = [
    consent.slice(consent.indexOf('function explicitConsentDecisionPair('), consent.indexOf('function protectedContainerContext(')),
    consent.slice(consent.indexOf('function getControls('), consent.indexOf('function controlLabel(')),
    consent.slice(consent.indexOf('function turnOffOptionalToggles('), consent.indexOf('function saveChoicesCandidate(')),
  ].join('\n');
  const reject = { label: 'Reject all' };
  const accept = { label: 'Accept all' };
  let containerQueries = 0;
  let shadowQueries = 0;
  const container = { querySelectorAll() { containerQueries++; return [reject]; } };
  const shadowRoot = { querySelectorAll() { shadowQueries++; return [accept]; } };
  const sandbox = {
    CONTROL_SELECTOR: 'button', EXPLICIT_REJECT_RE: /^Reject all$/, EXPLICIT_ACCEPT_RE: /^Accept all$/,
    collectRoots: () => [container, shadowRoot], elementText: () => 'Cookie choices',
    hasStrongConsentLanguage: () => true, isVisible: () => true,
    isUnsafeAutoClickLink: () => false, controlLabel: (el) => el.label,
    optionalToggleCandidate: () => false,
    optOutToggleCandidate: () => false,
  };
  vm.createContext(sandbox);
  vm.runInContext(declarations + '\nthis.pair = explicitConsentDecisionPair; this.controls = getControls; this.toggles = turnOffOptionalToggles;', sandbox);
  assert.strictEqual(sandbox.pair(container), true, 'a shadow-root accept control completes the consent pair');
  assert.strictEqual(containerQueries, 1, 'pair search should query the container once');
  assert.strictEqual(shadowQueries, 1, 'pair search should query its shadow root once');
  assert.strictEqual(sandbox.controls(container).length, 2, 'banner controls still include the shadow root');
  assert.strictEqual(containerQueries, 2, 'control search should query the container once');
  assert.strictEqual(shadowQueries, 2, 'control search should query its shadow root once');
  assert.strictEqual(sandbox.toggles(container), 0);
  assert.strictEqual(containerQueries, 3, 'toggle search should query the container once');
  assert.strictEqual(shadowQueries, 3, 'toggle search should query its shadow root once');
}
{
  /* A page that has gone twenty seconds without a banner does not have one. Without
     this, every DOM change for the rest of the 120s window buys another 1800-node walk. */
  const scanFn = code(consent.slice(consent.indexOf('function scan()'),
    consent.indexOf('function queueScan(')));
  assert(/SCAN_GIVE_UP_MS/.test(scanFn) && /observer\.disconnect/.test(scanFn),
    'scan must stop reacting to mutations once a page has proven it has no banner');
  /* PROTECTION, not just cost: stepping down must not become giving up. A banner that
     reveals late -- or reveals by inline style, which the attributeFilter deliberately
     no longer watches -- still has to be caught. */
  assert(/slowTimer/.test(scanFn) && /SLOW_SCAN_MS/.test(scanFn),
    'disconnecting the observer must step DOWN to a slow poll, never stop scanning: '
    + 'coverage must not shrink, only cost');
  assert(/OBSERVER_LIFETIME_MS/.test(scanFn),
    'the slow poll must end on the same deadline the observer had, not run forever');
  /* The poll must run in IDLE time. Scheduling it on the next frame instead traded a
     per-frame cost for a ~50ms hitch every few seconds -- measurably worse during a
     drag, which is the exact thing being fixed. */
  assert(/idleScan\(\)/.test(scanFn),
    'the slow poll must go through idleScan, not queueScan -- queueScan lands the work '
    + 'inside a rAF callback, i.e. in the middle of frame production');
  const idleScan = code(consent.slice(consent.indexOf('function idleScan()'),
    consent.indexOf('function queueScan(')));
  assert(/requestIdleCallback/.test(idleScan),
    'idleScan must actually wait for idle time');
  assert(/timeout/.test(idleScan),
    'idle work needs a timeout or a permanently busy page starves the scan entirely');
  assert(/!everActed/.test(scanFn),
    'the no-banner give-up must not stop an unfinished settings flow before its save button appears');
  const logAction = code(consent.slice(consent.indexOf('function logAction('),
    consent.indexOf('function scan()')));
  assert(logAction.indexOf('everActed = true') < logAction.indexOf('lastLogAt < 1200'),
    'everActed must be set before the log rate limit, or a coalesced log would leave a '
    + 'page that DOES have a banner looking like one that never found anything');
}
{
  /* Completed choices stop polling; the filtered observer remains available for returning banners. */
  const finish = code(consent.slice(consent.indexOf('function finishConsentWork()'),
    consent.indexOf('function idleScan()')));
  assert(/needsTimedScan\s*=\s*false/.test(finish),
    'finishing consent work must stop timed discovery');
  let watchers = 0;
  const cleared = [];
  const completed = vm.createContext({ woPending: new Set([12]), refreshHandledSurfaces() {},
    startObserver() { watchers++; }, clearTimeout(id) { cleared.push(id); }, clearInterval(id) { cleared.push(id); } });
  vm.runInContext('let firstChoiceMade=false,everActed=false,needsTimedScan=true,scanQueued=true,scanDeferred=12,slowTimer=13;'
    + finish + ';finishConsentWork();this.result={everActed,needsTimedScan,scanQueued,scanDeferred,slowTimer};', completed);
  assert.strictEqual(completed.result.needsTimedScan, false);
  assert.strictEqual(completed.result.scanQueued, false);
  assert.strictEqual(completed.result.everActed, true, 'a handled banner keeps its watcher available past discovery deadlines');
  assert.strictEqual(watchers, 1, 'finishing retains a filtered watcher for another appearance');
  assert.deepStrictEqual(cleared, [12, 13], 'pending scans and slow polling are canceled');
  assert.strictEqual(completed.woPending.size, 0);
  assert(/clearTimeout\(scanDeferred\)/.test(finish),
    'finishing consent work must cancel a mutation scan already waiting to run');
  assert(/clearInterval\(slowTimer\)/.test(finish),
    'finishing consent work must stop the fallback poll too');
  const calls = (code(consent).match(/finishConsentWork\(\)/g) || []).length;
  assert.strictEqual(calls, 2, 'terminal choices share one finish call plus its declaration');
  const terminal = consent.slice(consent.indexOf('function performChoice('), consent.indexOf('function tryKnownCmp('));
  assert(/finishConsentWork\(\)/.test(terminal), 'the shared terminal choice must finish scanning');
  for (const [name, end] of [['tryTwitchReject', 'function safeRejectCandidate('], ['tryGenericReject', 'function settingsCandidate('], ['tryKnownCmp', 'let acceptReported'], ['scan', 'function idleScan(']]) {
    const body = consent.slice(consent.indexOf('function ' + name + '('), consent.indexOf(end, consent.indexOf('function ' + name + '(') + name.length));
    assert(/performChoice\(/.test(body), name + ' must use the shared terminal choice');
  }
  const start = code(consent.slice(consent.indexOf('function start()'),
    consent.indexOf('const refreshConfigState')));
  assert(/firstChoiceMade/.test(start),
    'the 95ms startup poll must stop after a successful choice instead of running all 24 passes');
}

/* ---- the badge path -------------------------------------------------------- */
const badgeWiring = code(slice('!badgeEventsBound){', 'const NO_BADGE_TYPES=', 'badge wiring'));
for (const ev of ['pointermove', 'mousemove', 'pointerover', 'scroll']) {
  assert(!badgeWiring.includes('"' + ev + '"'),
    'the badge must not hit-test from ' + ev + ' -- elementsFromPoint forces layout');
}
/* pointerenter on the badge element is allowed -- it fires once per crossing, not per
   move. But it must NOT force: forcing skips the layout cache, so each crossing pays
   ~43 forced-layout reads again. That is the accumulation iri found ("it starts to lag
   after the badge activates too many times"). Asserted on the WIRING, because the unit
   test calls updateBadgeYield directly and so cannot see how it is hooked up. */
assert(/"pointerenter"/.test(badgeWiring), 'the hover re-check must still exist');
assert(/"pointerenter",[\s\S]{0,80}?updateBadgeYield\(\)/.test(badgeWiring),
  'the pointerenter handler must call updateBadgeYield() unforced -- forcing it past '
  + 'the cache is what made repeated crossings degrade');

/* ---- what the badge animates ------------------------------------------------ */
/* transform and opacity are composited on the GPU. box-shadow and background are not:
   transitioning those repaints the badge and everything under it for the whole
   duration. The badge sits in the corner a player's volume slider sits in, so crossing
   it quickly re-triggered overlapping repaint-driving transitions right where something
   else was already repainting. Reported as "fine going slowly, not fast". */
{
  const badgeCss = (source.match(/\.b\{[^}]*\}/) || [''])[0];
  assert(badgeCss, 'the badge rule is still where the test expects it');
  const transition = (badgeCss.match(/transition:[^;}]*/) || [''])[0];
  assert(transition, 'the badge still declares a transition');
  for (const prop of ['box-shadow', 'background', 'filter', 'width', 'height', 'top', 'left']) {
    assert(!transition.includes(prop),
      'the badge must not transition ' + prop + ' -- it is not GPU-composited, so every '
      + 'frame of that transition is a repaint under the badge');
  }
  assert(/opacity|transform/.test(transition),
    'the badge should still animate something -- opacity and transform are free');
}

/* ---- the media path -------------------------------------------------------- */
const media = code(slice('!1!==WO.blockAutoplayMedia&&!trustedMediaHost&&window.HTMLMediaElement',
  'if(!0===WO.blockSuspiciousWebRTC', 'hidden media play guard'));
assert(/proto\.play=guardedPlay/.test(media), 'the media decision must happen at play time');
assert(!/querySelectorAll|woObserve|\.autoplay=|\.muted=|\.removeAttribute\(/.test(media),
  'the hidden-media guard must not scan or change author media state');

/* ---- frame aligned layout reads (Round 6 performance, 2026-11-27) ------------------------------------------------
   Timed and mutation driven passes that hit test or measure wait for the next frame, so their layout is the one the
   frame does anyway; hidden documents draw no frames and keep running at once. */
{
  const helper = slice('__woNativeRaf=', '};', 'the engine frame helper') + '};';
  const run = (hidden, withRaf) => {
    const queued = [];
    const box = { document: { hidden }, window: { requestAnimationFrame: withRaf ? function (cb) { queued.push(cb); } : undefined } };
    vm.createContext(box);
    vm.runInContext('const ' + helper + ' this.onFrame = __woOnFrame;', box);
    let ran = 0;
    box.onFrame(() => { ran++; });
    return { ran, queued: queued.length };
  };
  assert.deepStrictEqual(run(false, true), { ran: 0, queued: 1 }, 'a visible page must wait for the next frame');
  assert.deepStrictEqual(run(true, true), { ran: 1, queued: 0 }, 'a hidden page draws no frames, so the pass runs at once');
  assert.deepStrictEqual(run(false, false), { ran: 1, queued: 0 }, 'without requestAnimationFrame the pass runs at once');
  assert(source.indexOf('__woNativeRaf=') < source.indexOf('const __woStartRuntime'),
    'the frame helper must capture requestAnimationFrame before page scripts can replace it');
  const badgeFollowUps = (source.match(/setTimeout\(\(\)=>__woOnFrame\(recheckBadge\),/g) || []).length;
  assert.strictEqual(badgeFollowUps, 3, 'the badge follow-up hit tests must wait for a frame');
  const shield = fs.readFileSync(layoutPath(ROOT, 'anti-adblock-shield.js'), 'utf8');
  assert(/later\(\(\) => onFrame\(scan\), delay \|\| 150\)/.test(shield), 'the anti adblock hit tests must wait for a frame');
  assert(/document\.hidden && typeof requestAnimationFrame === 'function'\) \{ requestAnimationFrame\(fn\); return; \}/.test(shield)
    && /\n    fn\(\);\n  \};/.test(shield), 'the anti adblock frame helper must run at once on a hidden page');
}

console.log('hot path layout tests passed');

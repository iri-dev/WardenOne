/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
'use strict';

/* Keep command-bearing cosmetics compiled into the package; runtime updates accept passive data only.
   Run: node tools/test-cosmetic-provenance.js */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { compileCosmeticsWithSources, makeParser, sourceSnapshot } = require('./build-cosmetics.js');

const ROOT = path.resolve(__dirname, '..');
const BG = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'background.js'), 'utf8');
const RULES = require('./lib/layout.js').layoutPath(ROOT, 'cosmetic-rules.json');

let failures = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  [ok] ' + name); return; }
  failures++;
  console.error('  [FAIL] ' + name + (detail ? '  -> ' + detail : ''));
}

// ---------------------------------------------------------------------------
// 1. The packaged file exists, carries rules, and says where it came from.
// ---------------------------------------------------------------------------
check('cosmetic-rules.json is present', fs.existsSync(RULES));

let doc = null;
if (fs.existsSync(RULES)) {
  try { doc = JSON.parse(fs.readFileSync(RULES, 'utf8')); } catch (e) { void e; }
}
check('it is valid JSON', !!doc);

if (doc) {
  const scriptletDomains = Object.keys(doc.scriptlets || {}).length;
  const proceduralDomains = Object.keys(doc.procedural || {}).length;
  check('it carries scriptlet rules', scriptletDomains > 100, scriptletDomains + ' domains');
  check('it carries procedural rules', proceduralDomains > 100, proceduralDomains + ' domains');

  // Provenance is what makes this reviewable: a reviewer can see which upstream lists produced
  // the packaged commands and verify the bytes that were compiled.
  check('it records when it was built', typeof doc.builtAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(doc.builtAt),
    String(doc.builtAt));
  check('it records its sources', Array.isArray(doc.sources) && doc.sources.length >= 5,
    (doc.sources || []).length + ' sources');
  check('every source has a URL and a hash',
    (doc.sources || []).every((s) => s && typeof s.url === 'string' && /^[0-9a-f]{64}$/.test(s.sha256 || '')));

  const snapshot = sourceSnapshot();
  const omitted = snapshot.sources.findIndex(source => source.url.endsWith('/fanboy-social.txt'));
  check('the packaged attribution covers the Fanboy source in the pinned inputs', omitted >= 0);
  const withoutFanboy = makeParser().compilePackagedCosmetics(snapshot.sources.filter((_, index) => index !== omitted).map(source => source.text));
  for (const kind of ['scriptlets', 'procedural']) {
    const indices = doc.sourceIndices?.[kind] || [];
    let index = 0;
    const selected = Object.fromEntries(Object.entries(doc[kind]).map(([host, rules]) => [host,
      rules.filter(() => indices[index++] !== omitted),
    ]).filter(([, rules]) => rules.length));
    check('every ' + kind + ' rule carries an in-range source index', indices.length === index
      && indices.every(source => Number.isInteger(source) && source >= 0 && source < doc.sources.length));
    check('removing Fanboy ' + kind + ' rules matches rebuilding the remaining sources',
      JSON.stringify(selected) === JSON.stringify(withoutFanboy[kind]));
  }
}

{
  const shared = 'shared.example##+js(set-constant, ready, false)';
  const compiled = compileCosmeticsWithSources([
    'first.example##+js(set-constant, ready, false)\n' + shared,
    shared + '\nsecond.example##+js(set-constant, ready, false)',
  ]);
  check('identical commands from two sources retain their individual origins',
    compiled.scriptlets['shared.example'].length === 2
    && JSON.stringify(compiled.sourceIndices.scriptlets) === '[0,0,1,1]');
}

// ---------------------------------------------------------------------------
// 1b. Staleness, delegated rather than duplicated.
//
// The age thresholds live in build-cosmetics.js so there is one definition of what counts as
// stale. Shelling out to it means the gate enforces exactly what a release enforces, instead of
// a second copy of the numbers here that could drift from the first.
// ---------------------------------------------------------------------------
{
  const { spawnSync } = require('child_process');
  const run = spawnSync(process.execPath, [path.join(__dirname, 'build-cosmetics.js'), '--check'],
    { encoding: 'utf8' });
  check('the packaged rules pass their own freshness check',
    run.status === 0, String(run.stderr || run.stdout || '').trim().split('\n')[0]);
  if (/\[warn\]/.test(String(run.stdout || ''))) {
    // Surfaced, not failed: the gate runs on every push and this is a release concern.
    console.log('  ' + String(run.stdout).split('\n').find((l) => l.includes('[warn]')).trim());
  }
}

// ---------------------------------------------------------------------------
// 2. The refresh path stores passive data only.
// ---------------------------------------------------------------------------
{
  // The write must use the passive projection, not the whole parse result.
  check('the refresh writes a passive-only projection',
    /wardenone_adshield_cosmetic: passive,/.test(BG));
  check('it no longer writes the raw parse result',
    !/wardenone_adshield_cosmetic: parsed,/.test(BG));

  check('the refresh uses the shared passive boundary', /const passive = passiveCosmeticRules\(parsed\);/.test(BG));
  const m = BG.match(/function passiveCosmeticRules\(parsed\) \{\s*return \{([\s\S]*?)\};\s*\}/);
  check('the projection is defined', !!m);
  if (m) {
    const body = m[1];
    check('it carries no scriptlets key', !/\bscriptlets\b/.test(body), body.replace(/\s+/g, ' ').slice(0, 90));
    check('it carries no procedural key', !/\bprocedural\b/.test(body));
    for (const key of ['generic', 'specific', 'exceptions', 'genericHideExclusions']) {
      check('it keeps ' + key, new RegExp('\\b' + key + '\\b').test(body));
    }
    const project = vm.runInNewContext('(' + m[0] + ')');
    const projected = project({ generic: ['.ad'], specific: {}, exceptions: {}, genericHideExclusions: [],
      scriptlets: { 'evil.example': [{ name: 'json-prune', args: ['everything'] }] },
      procedural: { 'evil.example': ['body:remove()'] }, unexpected: true });
    check('remote command fields and unknown fields are discarded',
      Object.keys(projected).sort().join(',') === 'exceptions,generic,genericHideExclusions,specific');
  }
}

// ---------------------------------------------------------------------------
// The compilation limits are headroom, not a budget. A limit the feeds reach truncates silently,
// and which rules survive then depends on the order the feeds happened to download in.
// ---------------------------------------------------------------------------
if (doc) {
  const limits = {
    scriptlets: Number((BG.match(/scriptletLimit: (\d+)/) || [])[1]),
    procedural: Number((BG.match(/proceduralLimit: (\d+)/) || [])[1]),
  };
  for (const kind of ['scriptlets', 'procedural']) {
    const limit = limits[kind];
    const packed = Object.values(doc[kind] || {}).reduce((n, list) => n + list.length, 0);
    check('the ' + kind + ' limit was readable from background.js', limit > 0);
    check('the packaged ' + kind + ' store is not truncated', limit > 0 && packed < limit,
      packed + ' pairs against a limit of ' + limit);
    /* 15% spare is enough that a normal week of list growth does not start discarding rules
       between releases, and small enough that the limit still bounds resident memory. */
    check('the ' + kind + ' limit keeps at least 15% headroom', limit > 0 && packed <= limit * 0.85,
      packed + ' pairs is ' + Math.round((packed / limit) * 100) + '% of the ' + limit + ' limit;'
      + ' raise it in createCosmeticCompilation and rebuild cosmetic-rules.json');
  }
}

// ---------------------------------------------------------------------------
// 3. Behavior: a cache written by an older build cannot supply commands.
//    This is the migration path -- an upgrade keeps whatever was already in storage.
// ---------------------------------------------------------------------------
{
  const from = BG.indexOf('let __packagedCosmetics = null;');
  const at = BG.indexOf('async function getCosmeticMem()');
  const to = BG.indexOf('\n}', at) + 2;
  assert(from >= 0 && at > from && to > at, 'could not lift the cosmetic memo');
  const lifted = BG.slice(from, to);

  const STALE = {
    generic: ['.ad'],
    specific: { 'example.com': ['.banner'] },
    exceptions: {},
    genericHideExclusions: [],
    // What an older build would have left behind.
    scriptlets: { 'evil.example': [{ name: 'json-prune', args: ['everything'] }] },
    procedural: { 'evil.example': ['.x:remove()'] },
  };
  const PACKAGED = {
    scriptlets: { 'good.example': [{ name: 'set-constant', args: ['x', '1'] }] },
    procedural: { 'good.example': ['.y:remove()'] },
  };

  const sandbox = {
    Object, Array, Promise, JSON, console,
    normalizeAllowlistHosts: (l) => Array.from(l || []),
    chrome: {
      runtime: { getURL: (p) => 'chrome-extension://x/' + p },
      storage: { local: { get: () => Promise.resolve({ wardenone_adshield_cosmetic: STALE, wardenone_config: {} }) } },
    },
    fetch: () => Promise.resolve({ json: () => Promise.resolve(PACKAGED) }),
    __cosmeticMem: null,
    // The load is shared and generation-guarded now (M18); the state that carries lives outside
    // the lifted function. tools/test-state-serialization.js is what exercises that behavior --
    // here it only has to exist so the provenance rules can be read.
    __cosmeticLoad: null,
    __cosmeticGeneration: 0,
  };
  vm.createContext(sandbox);
  const prefs = BG.match(/function disabledListSources\(cfg\) \{[\s\S]*?\n\}/)[0];
  vm.runInContext(prefs + '\n' + lifted + '\nthis.__get = getCosmeticMem;', sandbox, { filename: 'background.js:cosmetic-mem' });

  return sandbox.__get().then((mem) => {
    check('passive selectors still come from the stored cache',
      JSON.stringify(mem.data.generic) === JSON.stringify(['.ad']));
    check('scriptlets come from the package, not the stale cache',
      !!mem.data.scriptlets['good.example'] && !mem.data.scriptlets['evil.example'],
      JSON.stringify(Object.keys(mem.data.scriptlets)));
    check('procedural comes from the package, not the stale cache',
      !!mem.data.procedural['good.example'] && !mem.data.procedural['evil.example'],
      JSON.stringify(Object.keys(mem.data.procedural)));
    finish();
  });
}

function finish() {
  if (failures) {
    console.error('[fail] cosmetic provenance tests: ' + failures + ' failure(s)');
    process.exit(1);
  }
  console.log('[ok] cosmetic provenance tests passed');
}

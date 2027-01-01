/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
'use strict';

/* Compile command-bearing cosmetics at release time so remote updates remain passive data.
   Lift the runtime parser from background.js to avoid a second syntax implementation.
   Run: node tools/build-cosmetics.js [--check] */

const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const OUT = layoutPath(ROOT, 'cosmetic-rules.json');
const BG = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const SNAPSHOT = layoutPath(ROOT, 'docs', 'filter-source-snapshot.json.gz');

function cosmeticSource(text) {
  /* Network records do not generate the packaged command rules. Keep original
     cosmetic source and comments, including publisher notices and provenance. */
  return text.split(/\r?\n/).filter((line) => /^\s*(?:!|\[|$)/.test(line) || /#(?:\?#|\$#|%#|#|@#)/.test(line)).join('\n');
}

function sourceSnapshot() {
  const snapshot = JSON.parse(zlib.gunzipSync(fs.readFileSync(SNAPSHOT)).toString('utf8'));
  if (!Array.isArray(snapshot.sources) || !snapshot.sources.length) throw new Error('Empty filter source snapshot');
  for (const source of snapshot.sources) {
    if (crypto.createHash('sha256').update(source.text).digest('hex') !== source.textSha256) {
      throw new Error('Filter source snapshot hash mismatch: ' + source.url);
    }
  }
  return snapshot;
}

// ---------------------------------------------------------------------------
// Lift the real parser out of background.js.
// ---------------------------------------------------------------------------
function liftFunction(name) {
  const at = BG.indexOf('function ' + name + '(');
  if (at < 0) throw new Error('cannot find function ' + name + ' in background.js');
  let depth = 0;
  for (let i = BG.indexOf('{', at); i < BG.length; i++) {
    if (BG[i] === '{') depth++;
    else if (BG[i] === '}') { depth--; if (depth === 0) return BG.slice(at, i + 1); }
  }
  throw new Error('cannot brace-match ' + name);
}

function liftConst(name) {
  const m = BG.match(new RegExp('^const ' + name + ' = ([^;]+);', 'm'));
  if (!m) throw new Error('cannot find const ' + name);
  return 'const ' + name + ' = ' + m[1] + ';';
}

function liftFeedList(BG) {
  const at = BG.indexOf('const ADSHIELD_COSMETIC_LISTS = [');
  if (at < 0) throw new Error('cannot find ADSHIELD_COSMETIC_LISTS');
  const end = BG.indexOf('];', at);
  return BG.slice(at, end + 2);
}

function makeParser(source = BG) {
  const BG = source;
  const sandbox = {
    Set, Map, Object, Array, String, Number, Boolean, RegExp, JSON, console,
    // Host classification is only used to scope where a rule may apply; a permissive
    // stand-in is correct here because the compiler stores rules for every domain and
    // the runtime re-applies its own host checks when it serves them.
    normalizeAllowlistHost: (h) => String(h || '').replace(/^www\./i, '').toLowerCase(),
    normalizeAllowlistHosts: (l) => Array.from(l || []),
    hostMatchesAllowlist: () => false,
    isVideoPlatformHost: () => false,
    __cosmeticHostCache: new Map(),
    COSMETIC_HOST_CACHE_MAX: 256,
  };
  vm.createContext(sandbox);
  // One contiguous region rather than cherry-picked functions. The parsing machinery -- the caps,
  // the scriptlet alias table, the storage-mutation guards and the parser itself -- is a single
  // block in background.js. Lifting it whole means a helper added in the middle cannot silently
  // go missing here, which is what happened twice while this tool was being written.
  const from = BG.indexOf('const ADSHIELD_COSMETIC_MAX');
  const at = BG.indexOf('function parseCosmeticFilters(');
  if (from < 0 || at < from) throw new Error('cannot locate the cosmetic parser region');
  let depth = 0;
  let to = -1;
  for (let i = BG.indexOf('{', at); i < BG.length; i++) {
    if (BG[i] === '{') depth++;
    else if (BG[i] === '}') { depth--; if (depth === 0) { to = i + 1; break; } }
  }
  if (to < 0) throw new Error('cannot brace-match parseCosmeticFilters');

  vm.runInContext([
    BG.slice(from, to),
    liftFeedList(BG),
    'this.__api = { parseCosmeticFilters, classifyCosmeticFilterLine, createCosmeticCompilation,',
    ' compilePassiveCosmeticRule, compileProceduralCosmeticRule, compileScriptletRule,',
    ' passiveCosmeticRules, packagedCosmeticRules, compilePackagedCosmetics, ADSHIELD_COSMETIC_LISTS };',
  ].join('\n'), sandbox, { filename: 'background.js:cosmetic-parser' });
  return sandbox.__api;
}

function compileCosmeticsWithSources(texts, compile = makeParser().compilePackagedCosmetics) {
  const sources = { scriptlets: new Map(), procedural: new Map() };
  const rules = compile(texts);
  texts.forEach((text, sourceIndex) => {
    const contribution = compile([text]);
    for (const kind of Object.keys(sources)) {
      const byDomain = sources[kind];
      for (const [domain, commands] of Object.entries(contribution[kind])) {
        const compiled = rules[kind][domain];
        if (!compiled) continue;
        if (!byDomain.has(domain)) byDomain.set(domain, []);
        const indices = byDomain.get(domain);
        for (const command of commands) {
          if (indices.length >= compiled.length) break;
          if (JSON.stringify(command) !== JSON.stringify(compiled[indices.length])) {
            throw new Error('Packaged cosmetic command order does not match its sources: ' + domain);
          }
          indices.push(sourceIndex);
        }
      }
    }
  });
  const sourceIndices = Object.fromEntries(Object.keys(sources).map(kind => [kind,
    Object.entries(rules[kind]).flatMap(([domain, commands]) => {
      const indices = sources[kind].get(domain);
      if (indices?.length !== commands.length) throw new Error('Packaged cosmetic rules have missing sources: ' + domain);
      return indices;
    }),
  ]));
  return { ...rules, sourceIndices };
}

// ---------------------------------------------------------------------------
// --check: the release invariant. Does not touch the network.
// ---------------------------------------------------------------------------
function check() {
  if (!fs.existsSync(OUT)) {
    console.error('[fail] cosmetic-rules.json is missing. Run: node tools/build-cosmetics.js');
    process.exit(1);
  }
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  } catch (e) {
    console.error('[fail] cosmetic-rules.json is not valid JSON: ' + e.message);
    process.exit(1);
  }
  const scriptletDomains = Object.keys(doc.scriptlets || {}).length;
  const proceduralDomains = Object.keys(doc.procedural || {}).length;
  if (!scriptletDomains && !proceduralDomains) {
    console.error('[fail] cosmetic-rules.json carries no rules; the package would lose coverage.');
    process.exit(1);
  }
  if (!doc.builtAt || !Array.isArray(doc.sources) || !doc.sources.length) {
    console.error('[fail] cosmetic-rules.json has no provenance (builtAt / sources).');
    process.exit(1);
  }
  const snapshot = sourceSnapshot();
  const inputRecords = snapshot.sources.map(({ text, textSha256, ...record }) => record);
  const rebuilt = compileCosmeticsWithSources(snapshot.sources.map((source) => source.text));
  if (snapshot.builtAt !== doc.builtAt || JSON.stringify(inputRecords) !== JSON.stringify(doc.sources)
    || JSON.stringify(rebuilt.scriptlets) !== JSON.stringify(doc.scriptlets)
    || JSON.stringify(rebuilt.procedural) !== JSON.stringify(doc.procedural)
    || JSON.stringify(rebuilt.sourceIndices) !== JSON.stringify(doc.sourceIndices)) {
    throw new Error('Packaged cosmetic rules disagree with their supplied corresponding source');
  }
  // Bundled rules no longer refresh at runtime. Ordinary checks warn on aging data; abandoned data fails, and --release
  // uses a stricter age limit.
  const WARN_DAYS = 30;
  const STALE_DAYS = 90;
  const built = Date.parse(doc.builtAt + 'T00:00:00Z');
  const ageDays = Number.isFinite(built)
    ? Math.floor((Date.now() - built) / 86400000)
    : null;

  if (ageDays === null) {
    console.error('[fail] cosmetic-rules.json has an unreadable builtAt: ' + doc.builtAt);
    process.exit(1);
  }

  const releaseMode = process.argv.includes('--release');
  const limit = releaseMode ? WARN_DAYS : STALE_DAYS;

  if (ageDays > limit) {
    console.error('[fail] the packaged cosmetic rules are ' + ageDays + ' days old (limit '
      + limit + (releaseMode ? ' for a release' : '') + ').');
    console.error('       Upstream filter lists change daily. Rebuild before shipping:');
    console.error('         node tools/build-cosmetics.js --refresh');
    process.exit(1);
  }

  console.log('[ok] cosmetic-rules.json: ' + scriptletDomains + ' scriptlet domains, '
    + proceduralDomains + ' procedural domains, built ' + doc.builtAt
    + ' (' + ageDays + ' days ago)');

  if (ageDays > WARN_DAYS) {
    console.log('[warn] older than ' + WARN_DAYS + ' days. Not a failure here, but a release will'
      + ' refuse it -- rebuild with: node tools/build-cosmetics.js --refresh');
  }
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Compile.
// ---------------------------------------------------------------------------
async function build() {
  const { compilePackagedCosmetics, ADSHIELD_COSMETIC_LISTS } = makeParser();
  const snapshot = process.argv.includes('--from-snapshot') ? sourceSnapshot() : null;
  const feeds = snapshot ? snapshot.sources.map((source) => source.url) : ADSHIELD_COSMETIC_LISTS;
  console.log('  parser lifted from background.js; ' + ADSHIELD_COSMETIC_LISTS.length + ' feeds');

  const CACHE = layoutPath(ROOT, ".publish", "feed-cache");
  fs.mkdirSync(CACHE, { recursive: true });
  const fresh = process.argv.includes("--refresh");

  const texts = [];
  const sources = [];
  for (const url of feeds) {
    const cached = path.join(CACHE, crypto.createHash("sha1").update(url).digest("hex") + ".txt");
    process.stdout.write('  ' + url + ' ... ');
    try {
      let text;
      if (snapshot) {
        text = snapshot.sources.find((source) => source.url === url).text;
      } else if (!fresh && fs.existsSync(cached)) {
        text = fs.readFileSync(cached, "utf8");
        process.stdout.write("cached ");
      } else {
        const res = await fetch(url, { redirect: 'follow' });
        if (!res.ok) { console.log('HTTP ' + res.status + ' (skipped)'); continue; }
        text = await res.text();
        fs.writeFileSync(cached, text, "utf8");
      }
      texts.push(text);
      sources.push(snapshot ? (({ text, textSha256, ...record }) => record)(snapshot.sources.find((source) => source.url === url)) : {
        url,
        bytes: text.length,
        sha256: crypto.createHash('sha256').update(text).digest('hex'),
      });
      console.log(text.length + ' bytes');
    } catch (e) {
      console.log('failed: ' + String(e.message).slice(0, 60) + ' (skipped)');
    }
  }

  if (sources.length < feeds.length) {
    console.log('  [warn] ' + (feeds.length - sources.length)
      + ' feed(s) did not download. Compiling from what arrived would silently ship reduced');
    console.log('         coverage, so this is a hard stop. Re-run when the network is healthy.');
    process.exit(1);
  }

  const parsed = compileCosmeticsWithSources(texts, compilePackagedCosmetics);

  // Only the command-bearing halves are packaged. Passive selectors keep coming from the daily
  // refresh, which is what the policy permits and what keeps ordinary hiding rules fresh.
  const doc = {
    builtAt: snapshot ? snapshot.builtAt : new Date().toISOString().slice(0, 10),
    note: 'Compiled at release time from the feeds listed below. The runtime does not accept '
      + 'scriptlet or procedural records from network refreshes; it reads them only from here. '
      + 'Source indices follow each command table in order and refer to the sources array.',
    sources,
    scriptlets: parsed.scriptlets || {},
    procedural: parsed.procedural || {},
    sourceIndices: parsed.sourceIndices,
  };

  const scriptletDomains = Object.keys(doc.scriptlets).length;
  const proceduralDomains = Object.keys(doc.procedural).length;
  const scriptletRules = Object.values(doc.scriptlets).reduce((n, a) => n + a.length, 0);
  const proceduralRules = Object.values(doc.procedural).reduce((n, a) => n + a.length, 0);

  fs.writeFileSync(OUT, JSON.stringify(doc), 'utf8');
  if (!snapshot) fs.writeFileSync(SNAPSHOT, zlib.gzipSync(Buffer.from(JSON.stringify({
    builtAt: doc.builtAt,
    selection: 'Original cosmetic source and comments; unused network records omitted. sha256 identifies the original full input; textSha256 identifies the supplied source subset.',
    sources: sources.map((source, index) => {
      const text = cosmeticSource(texts[index]);
      return { ...source, text, textSha256: crypto.createHash('sha256').update(text).digest('hex') };
    }),
  })), { level: 9 }));

  console.log('  ---------------------------------------------');
  console.log('  scriptlets:  ' + scriptletRules + ' rules across ' + scriptletDomains + ' domains');
  console.log('  procedural:  ' + proceduralRules + ' rules across ' + proceduralDomains + ' domains');
  console.log('  written:     cosmetic-rules.json  ('
    + Math.round(fs.statSync(OUT).size / 1024) + ' KB)');
}

module.exports = { makeParser, sourceSnapshot, cosmeticSource, compileCosmeticsWithSources };
if (require.main === module) {
  if (process.argv.includes('--check')) check();
  else build().catch((e) => {
    console.error('[fail] ' + (e && e.stack ? e.stack : e));
    process.exitCode = 1;
  });
}

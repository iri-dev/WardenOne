#!/usr/bin/env node
'use strict';

/* The gate's suite runner: results come back in the order given, failures keep their output, no more than the
   asked number of suites run at once, and suites marked alone run with nothing else running. */

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { runSuites, defaultJobs, resolveOptionalFirefoxTest } = require('./gate-runner.js');
let checks = 0;
const ok = (cond, msg) => { assert(cond, msg); checks++; };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wo-gate-runner-'));
  try {
    const log = path.join(tmp, 'log.jsonl');
    const readEvents = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    /* Each fake suite records when it starts and ends, then sleeps, prints and exits as told. */
    const script = path.join(tmp, 'suite.js');
    fs.writeFileSync(script, [
      "const fs = require('fs');",
      'const [log, name, ms, code] = process.argv.slice(2);',
      "fs.appendFileSync(log, JSON.stringify({ name, at: Date.now(), edge: 'start' }) + '\\n');",
      'setTimeout(() => {',
      "  fs.appendFileSync(log, JSON.stringify({ name, at: Date.now(), edge: 'end' }) + '\\n');",
      "  if (Number(code)) { process.stderr.write('boom from ' + name); process.exit(Number(code)); }",
      "  process.stdout.write('hello from ' + name);",
      '}, Number(ms));',
    ].join('\n'));
    const suite = (name, ms, extra = {}) => Object.assign({ label: name, args: [script, log, name, String(ms), String(extra.code || 0)] }, extra);
    const suites = [
      suite('a', 300), suite('b', 300), suite('c', 300), suite('d', 300),
      suite('fails', 50, { code: 3 }), suite('quick', 20),
      suite('slow', 400, { first: true }),
      suite('timing1', 150, { alone: true }), suite('timing2', 150, { alone: true }),
    ];
    const results = await runSuites(suites, { cwd: ROOT, jobs: 3 });

    ok(results.length === suites.length && results.every(Boolean), 'every suite has a result');
    ok(results[0].code === 0 && results[0].stdout === 'hello from a', 'results stay in the order given');
    ok(results[4].code === 3 && results[4].stderr === 'boom from fails', 'a failure keeps its exit code and its output');
    ok(results[5].code === 0 && results[5].stdout === 'hello from quick', 'a quick suite after a failure still runs');

    const events = readEvents();
    const spans = new Map();
    for (const e of events) {
      const s = spans.get(e.name) || {};
      s[e.edge] = e.at;
      spans.set(e.name, s);
    }
    ok(spans.size === suites.length && [...spans.values()].every((s) => s.start && s.end), 'every suite started and ended');

    /* Count how many shared suites ran at once at each start. */
    const shared = suites.filter((s) => !s.alone).map((s) => s.label);
    let most = 0;
    for (const name of shared) {
      const at = spans.get(name).start;
      most = Math.max(most, shared.filter((other) => spans.get(other).start <= at && spans.get(other).end > at).length);
    }
    ok(most >= 2 && most <= 3, 'shared suites overlap but never beyond the job limit: ' + most);

    const lastSharedEnd = Math.max(...shared.map((name) => spans.get(name).end));
    const t1 = spans.get('timing1');
    const t2 = spans.get('timing2');
    ok(t1.start >= lastSharedEnd && t2.start >= lastSharedEnd, 'timing suites start only after every shared suite has finished');
    ok(t2.start >= t1.end, 'timing suites run one at a time');

    fs.writeFileSync(log, '');
    await runSuites([suite('regular', 20), suite('priority', 20, { first: true })], { cwd: ROOT, jobs: 1 });
    const scheduled = readEvents().filter((e) => e.edge === 'start').map((e) => e.name);
    ok(scheduled.join(',') === 'priority,regular', 'suites marked first are scheduled ahead of regular suites');

    const missing = await runSuites([{ label: 'missing', args: [path.join(tmp, 'no-such-suite.js')] }], { cwd: ROOT, jobs: 2 });
    ok(missing[0].code !== 0 && /Cannot find module/.test(missing[0].stderr), 'a missing suite fails with its error');

    ok(defaultJobs({ WARDENONE_GATE_JOBS: '1' }) === 1, 'WARDENONE_GATE_JOBS=1 runs one suite at a time');
    ok(defaultJobs({ WARDENONE_GATE_JOBS: 'lots' }) === Math.max(1, Math.min(8, os.cpus().length)), 'a bad value falls back to the default');

    /* The gate's own lists name suites it really runs, so a rename cannot quietly drop a timing suite into the crowd. */
    const gate = fs.readFileSync(layoutPath(ROOT, 'tools', 'check-maintainability.js'), 'utf8');
    const listed = (name) => [...((new RegExp('const ' + name + ' = new Set\\(\\[([\\s\\S]*?)\\]\\)').exec(gate) || [])[1] || '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const alone = listed('ALONE_SUITES');
    ok(alone.includes('tools/test-xss-sink-cost.js'), 'the XSS sink cost suite, which fails under load, runs alone');
    for (const file of alone.concat(listed('FIRST_SUITES'))) {
      ok(fs.existsSync(layoutPath(ROOT, file)) && new RegExp("checkCommand\\([^\\n]*'" + file.replace(/[.]/g, '\\.') + "'").test(gate), file + ' exists and is run by the gate');
    }

    /* Firefox gate: the builder and its tests travel together, and only an explicit request makes them required.
       Every combination of builder, tests and request is decided here, and nothing is read from workflow text. */
    const ff = (hasBuilder, hasTest, how) => resolveOptionalFirefoxTest({
      hasBuilder, hasTest,
      argv: how === 'flag' ? ['--require-firefox'] : [],
      env: how === 'env' ? { WARDENONE_REQUIRE_FIREFOX: '1' } : {},
    });
    for (const how of ['none', 'flag', 'env']) {
      const asked = how !== 'none';
      const label = asked ? ' when a Firefox release is requested by ' + how : ' when no Firefox release is requested';
      const both = ff(true, true, how);
      ok(both.action === 'run' && both.required === asked, 'runs the Firefox tests with builder and tests present' + label);
      const builderOnly = ff(true, false, how);
      ok(builderOnly.action === 'fail' && /build-firefox\.js is present without its tests/.test(builderOnly.reason), 'fails on a builder without its tests' + label);
      const testOnly = ff(false, true, how);
      ok(testOnly.action === 'fail' && /test-build-firefox\.js is present without the builder/.test(testOnly.reason), 'fails on tests without their builder' + label);
      const neither = ff(false, false, how);
      if (asked) ok(neither.action === 'fail' && /both missing/.test(neither.reason), 'fails with both missing' + label);
      else ok(neither.action === 'skip' && /^\[skip\].*--require-firefox/.test(neither.message), 'skips, saying so and naming the flag,' + label);
    }
    ok(ff(false, false, 'none').action === 'skip'
      && resolveOptionalFirefoxTest({ hasBuilder: false, hasTest: false, argv: [], env: { WARDENONE_REQUIRE_FIREFOX: 'true' } }).action === 'skip',
      'only the exact value 1 requests a Firefox release through the environment');
    ok(resolveOptionalFirefoxTest({ hasTest: false, argv: [], env: {} }).action === 'fail',
      'fails closed when the caller does not say whether the builder exists');
    ok(resolveOptionalFirefoxTest({ hasBuilder: false, hasTest: false, workflowText: 'run: node tools/build-firefox.js', argv: [], env: {} }).action === 'skip',
      'workflow text is not read as release intent (a comment or unrelated step cannot change the decision)');
    ok(gate.includes('resolveOptionalFirefoxTest(') && !/if \(fs\.existsSync\('tools\/test-build-firefox\.js'\)\)/.test(gate) && !/workflowText/.test(gate),
      'check-maintainability.js routes Firefox testing through resolveOptionalFirefoxTest and passes no workflow text');
    ok(/hasBuilder: exists\('tools\/build-firefox\.js'\)/.test(gate) && /hasTest: exists\('tools\/test-build-firefox\.js'\)/.test(gate),
      'and tells it about both files');
    /* Two suites asking for the staged tree at once must not collide on git's lock. */
    const root = path.resolve(__dirname, '..');
    const { spawnSync } = require('child_process');
    const busyIndex = path.join(tmp, 'shared-index');
    fs.copyFileSync(layoutPath(root, process.env.GIT_INDEX_FILE
      || spawnSync('git', ['rev-parse', '--git-path', 'index'], { cwd: root, encoding: 'utf8' }).stdout.trim()), busyIndex);
    fs.writeFileSync(busyIndex + '.lock', '');
    const env = Object.assign({}, process.env, { GIT_INDEX_FILE: busyIndex });
    const ask = spawnSync(process.execPath, ['-e', "console.log(require('./tools/index-tree.js').indexTree(process.cwd()))"], { cwd: root, env, encoding: 'utf8' });
    ok(/^[0-9a-f]{40}$/.test(ask.stdout.trim()), 'the staged tree can be read while another git command holds the lock: ' + ask.stderr.slice(0, 200));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('[ok] gate runner checks passed (' + checks + ')');
})().catch((error) => {
  console.error(error && error.stack || error);
  process.exit(1);
});

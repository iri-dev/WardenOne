/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Runs the gate's suites as child processes, several at a time, and returns their results in the order given.
   Suites marked alone run afterwards one by one with nothing else running; suites marked first start first. */
'use strict';

const { spawn } = require('child_process');
const os = require('os');

/* WARDENONE_GATE_JOBS=1 runs one suite at a time, for comparing against the old behaviour. */
function defaultJobs(env = process.env) {
  const asked = Number(env.WARDENONE_GATE_JOBS);
  if (Number.isInteger(asked) && asked >= 1) return asked;
  return Math.max(1, Math.min(8, os.cpus().length));
}

function runOne(suite, cwd) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (code) => { if (!settled) { settled = true; resolve({ code, stdout, stderr }); } };
    let child;
    try {
      child = spawn(process.execPath, suite.args, { cwd });
    } catch (error) {
      stderr = String((error && error.message) || error);
      finish(null);
      return;
    }
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => { stderr += String((error && error.message) || error); finish(null); });
    child.on('close', (code) => finish(code));
  });
}

async function runSuites(suites, { cwd = process.cwd(), jobs = defaultJobs() } = {}) {
  const results = new Array(suites.length);
  const indexes = suites.map((_, i) => i);
  const shared = indexes.filter((i) => !suites[i].alone);
  const queue = shared.filter((i) => suites[i].first).concat(shared.filter((i) => !suites[i].first));
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const i = queue[next++];
      results[i] = await runOne(suites[i], cwd);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, jobs), queue.length) }, worker));
  for (const i of indexes.filter((i) => suites[i].alone)) results[i] = await runOne(suites[i], cwd);
  return results;
}

function resolveOptionalFirefoxTest({
  hasTest,
  hasBuilder = false,
  workflowText = '',
  argv = process.argv.slice(2),
  env = process.env,
}) {
  const required = hasBuilder
    || /build-firefox\.js/.test(String(workflowText || ''))
    || (Array.isArray(argv) && argv.includes('--require-firefox'))
    || (env && env.WARDENONE_REQUIRE_FIREFOX === '1');
  if (hasTest) return { action: 'run' };
  if (required) {
    return {
      action: 'fail',
      reason: 'Firefox build tests (tools/test-build-firefox.js) are required for Firefox release validation but missing',
    };
  }
  return { action: 'skip', message: '[skip] Firefox build tests are not present in this checkout' };
}

module.exports = { runSuites, defaultJobs, resolveOptionalFirefoxTest };

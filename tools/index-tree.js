/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

/* The staged tree's id. write-tree locks the index it reads, so each caller uses its own copy and suites can run together. */
function indexTree(cwd) {
  const run = (args, env) => spawnSync('git', args, { cwd, encoding: 'utf8', env: Object.assign({}, process.env, env) });
  const where = run(['rev-parse', '--git-path', 'index']);
  if (where.status !== 0) throw new Error('git rev-parse failed: ' + String(where.stderr || '').trim());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wardenone-index-'));
  try {
    const copy = path.join(dir, 'index');
    fs.copyFileSync(path.resolve(cwd, process.env.GIT_INDEX_FILE || where.stdout.trim()), copy);
    const tree = run(['write-tree'], { GIT_INDEX_FILE: copy });
    if (tree.status !== 0) throw new Error('git write-tree failed: ' + String(tree.stderr || '').trim());
    return tree.stdout.trim();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { indexTree };

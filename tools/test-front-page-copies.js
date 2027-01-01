/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');

/* The package ships these from extension/; GitHub and older links read them at the top of the repository. */
const root = path.resolve(__dirname, '..');
for (const name of ['LICENSE', 'NOTICE', 'CREDITS.md']) {
  assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), fs.readFileSync(path.join(root, 'extension', name), 'utf8'),
    name + ' differs from extension/' + name + '; copy the packaged one over it');
}
console.log('front page copies match the packaged documents');

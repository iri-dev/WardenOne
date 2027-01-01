/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';
const fs = require('fs');
const path = require('path');

/* Everything the browser loads lives in extension/. Tools keep naming those files the way the package does. */
const REPO_ONLY = /^(?:\.[^/]*|docs|site|src|tools|tmp|extension|[^/]+\.(?:zip|crx|xpi)|(?:README|CHANGELOG|PRIVACY|SECURITY|SUPPORT|AGENTS)\.md)(?:\/|$)/;

function layoutPath(root, ...parts) {
  const shippedPath = /^\/(?!\/)/.test(parts[0]) && fs.existsSync(path.join(root, 'extension', parts[0]));
  if (path.isAbsolute(parts[0]) && !shippedPath) return path.resolve(...parts);
  const name = path.posix.normalize(parts.join('/').replace(/\\/g, '/')).replace(/^\/+/, '');
  const inside = name === '.' || REPO_ONLY.test(name) || !fs.existsSync(path.join(root, 'extension', 'manifest.json'));
  return inside ? path.join(root, name) : path.join(root, 'extension', name);
}
/* The folder Chrome loads, and the one git archive runs in so the ZIP keeps manifest.json at its top. */
function extensionRoot(root) {
  const inside = path.join(root, 'extension');
  return fs.existsSync(path.join(inside, 'manifest.json')) ? inside : root;
}
const fromHere = (name) => (path.isAbsolute(name) ? name : layoutPath(process.cwd(), name));

module.exports = { layoutPath, extensionRoot, fromHere };

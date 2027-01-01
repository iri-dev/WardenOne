/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Tie Store screenshots to the package and the capture evidence they represent. (CWS-04)
   Run: node tools/test-store-assets.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const STORE = layoutPath(ROOT, 'docs', 'store');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(STORE, 'candidates.json'), 'utf8'));
const PROMO = 'promo-440x280.png';

let failures = 0;
function check(label, condition, extra) {
  if (condition) { console.log('  ok  ' + label); return; }
  failures++;
  console.log('  FAIL ' + label + (extra ? ' :: ' + extra : ''));
}

function pngSize(file) {
  if (!fs.existsSync(require('./lib/layout.js').fromHere(file))) return null;
  const b = fs.readFileSync(require('./lib/layout.js').fromHere(file));
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}
/* The PNG captures are local sources -- they stay out of the repo, and the README
   ships their .webp twins -- so a checkout without them (the gate on GitHub) still has to be
   able to hold every frame to a capture. A source counts as present when the PNG is here or
   its tracked .webp twin is. */
function localPath(source) { return layoutPath(ROOT, String(source || '').replace(/\//g, path.sep)); }
function captureExists(source) {
  const p = localPath(source);
  return fs.existsSync(require('./lib/layout.js').fromHere(p)) || fs.existsSync(p.replace(/\.png$/i, '.webp'));
}

/* ---- the folder and the manifest agree ------------------------------------------- */

const onDisk = fs.readdirSync(STORE).filter((f) => /\.png$/i.test(f) && f !== PROMO).sort();
const listed = (MANIFEST.screenshots || []).map((s) => s.file).sort();
check('the manifest lists at most five screenshots', listed.length >= 1 && listed.length <= 5, listed.length + ' listed');
check('every frame on disk is a manifest entry', onDisk.every((f) => listed.includes(f)),
  onDisk.filter((f) => !listed.includes(f)).join(', ') + ' -- a frame nobody can trace to a capture');
check('every manifest entry has its frame on disk', listed.every((f) => onDisk.includes(f)),
  listed.filter((f) => !onDisk.includes(f)).join(', ') + ' -- run tools/build-store-assets.py');
check('the promo tile the site uses is still there', fs.existsSync(path.join(STORE, PROMO)));

/* ---- the old frames are gone ---------------------------------------------------- */

for (const stale of ['redirect.png', 'permissions.png', 'popup.png', 'activity.png', 'network.png', 'onboarding.png', 'site-blocked.png']) {
  check('the August frame ' + stale + ' is gone', !fs.existsSync(path.join(STORE, stale)),
    'it carried WebWarden branding, a wrong permission count, or a state the product no longer has');
}

/* ---- each frame is Store-sized, sourced, and captioned --------------------------- */

const frame = MANIFEST.frame || {};
check('the frame is the Store size', frame.width === 1280 && frame.height === 800);
for (const entry of MANIFEST.screenshots || []) {
  const size = pngSize(path.join(STORE, entry.file));
  check(entry.file + ' is exactly ' + frame.width + 'x' + frame.height,
    size && size.width === frame.width && size.height === frame.height, size && (size.width + 'x' + size.height));
  check(entry.file + ' names the capture it came from', /^docs\/screenshots\/[^/]+\.png$/.test(String(entry.source || '')), entry.source);
  check(entry.file + '\'s capture exists, as the PNG or its tracked .webp twin', captureExists(entry.source));
  check(entry.file + ' has a caption', typeof entry.caption === 'string' && entry.caption.trim().length >= 12);
  if (entry.controlled) {
    check(entry.file + ' says on the image that it is a controlled example',
      /controlled example/i.test(entry.caption) && /(test|local)/i.test(entry.caption), entry.caption);
  }
  check(entry.file + ' carries no old branding in its caption', !/webwarden/i.test(entry.caption));
}

/* ---- the package the frames describe is recorded -------------------------------- */

const pkg = MANIFEST.package || {};
check('the manifest records the package version', pkg.version === JSON.parse(fs.readFileSync(layoutPath(ROOT, 'manifest.json'), 'utf8')).version,
  'manifest.json is ' + JSON.parse(fs.readFileSync(layoutPath(ROOT, 'manifest.json'), 'utf8')).version + ', candidates say ' + pkg.version);
check('and a commit', /^[0-9a-f]{7,40}$/.test(String(pkg.commit || '')), pkg.commit);
check('and a capture date', /^\d{4}-\d{2}-\d{2}$/.test(String(MANIFEST.captured || '')), MANIFEST.captured);
check('and says whether the tree was clean', typeof pkg.dirty === 'boolean');
if (pkg.dirty === true) {
  check('a dirty capture says it must be regenerated before submission', /[Rr]egenerate/.test(String(pkg.note || '')));
}

/* ---- exclusions are reasons, not silence ---------------------------------------- */

for (const ex of MANIFEST.excluded || []) {
  check('excluded ' + path.basename(String(ex.source || '')) + ' says why', typeof ex.why === 'string' && ex.why.length >= 20);
}
check('superseded popup captures remain excluded until replaced',
  !(MANIFEST.screenshots || []).some((s) => /popup|protection-health/.test(String(s.source)))
  && (MANIFEST.excluded || []).some((e) => e.reasonCode === 'bulk-toggle-wording')
  && (MANIFEST.excluded || []).some((e) => e.reasonCode === 'protection-wording'),
  'the popup shows "Turn everything on" and "You\'re safe", both of which are open findings about the product, not the picture');

/* ---- the site shows the current build ------------------------------------------- */

/* The website copies its product captures from docs/screenshots when it is built
   (site/sync-data.js), so it cannot fall behind them. What can still go wrong is a capture it
   names that the repository no longer tracks, which would stop the deploy. site/check.js holds
   each page's declared image sizes to the real files. */
const SYNC = fs.readFileSync(layoutPath(ROOT, 'site', 'sync-data.js'), 'utf8');
const siteCaptures = [...((/const captures = \[([\s\S]*?)\];/.exec(SYNC) || [])[1] || '').matchAll(/'([^']+\.webp)'/g)].map((m) => m[1]);
check('the site names the captures it copies', siteCaptures.length >= 5, siteCaptures.length + ' found in site/sync-data.js');
const missingCaptures = siteCaptures.filter((name) => !fs.existsSync(layoutPath(ROOT, 'docs', 'screenshots', name)));
check('every capture the site copies is in docs/screenshots', missingCaptures.length === 0, missingCaptures.join(', '));
const sitePages = fs.readdirSync(layoutPath(ROOT, 'site', 'src', 'pages')).filter((f) => f.endsWith('.html'))
  .map((f) => 'site/src/pages/' + f);
const siteText = sitePages.map((f) => fs.readFileSync(layoutPath(ROOT, f), 'utf8')).join('\n');
check('and the site does not describe a scan the images do not show', !/live per-site security scan/.test(siteText));

/* ---- no old branding anywhere a listing is built from --------------------------- */

for (const file of ['README.md', 'PRIVACY.md', ...sitePages, 'popup.html', 'permissions.html', 'manifest.json', 'docs/store/candidates.json']) {
  check(file + ' carries no WebWarden branding', !/webwarden/i.test(fs.readFileSync(layoutPath(ROOT, file.replace(/\//g, path.sep)), 'utf8')));
}

console.log('');
if (failures) { console.log(failures + ' check(s) failed'); process.exit(1); }
console.log('all Store asset checks passed');

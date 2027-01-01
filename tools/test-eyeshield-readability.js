/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/*
 * Regression checks for EyeShield's computed readability guard.
 * Run: node tools/test-eyeshield-readability.js
 */
'use strict';

const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('extension/eyeshield.js', 'utf8');

function assert(condition, message) {
  if (!condition) {
    console.error('[fail] ' + message);
    process.exit(1);
  }
}

function sliceBetween(startNeedle, endNeedle) {
  const start = source.indexOf(startNeedle);
  assert(start >= 0, 'missing ' + startNeedle);
  const end = source.indexOf(endNeedle, start + startNeedle.length);
  assert(end > start, 'missing ' + endNeedle + ' after ' + startNeedle);
  return source.slice(start, end);
}

const scheduleBlock = sliceBetween('function scheduleContrastGuard', 'function ewClearContrastFixNode');
const contrastBlock = sliceBetween('function contrastGuard', '// Incrementally theme shadow roots');
const colorBlock = sliceBetween('  const SKIP_VAL =', '  function roleForProp');
const replaceColors = vm.runInNewContext(
  '(function () {\n' + colorBlock + '\nreturn replaceColors;\n})()',
  Object.create(null),
  { filename: 'eyeshield.js:replaceColors' },
);

assert(/readability-guard-v2/.test(source), 'EyeShield version should include readability-guard-v2 marker');
assert(!/isManagedThemeHost\(\)[^;\n]*return/.test(scheduleBlock), 'contrast guard must not skip all managed theme hosts');
assert(/function ewTextPaint/.test(source), 'contrast guard should inspect actual text paint');
assert(/getPropertyValue\('-webkit-text-fill-color'\)/.test(source), 'contrast guard should read -webkit-text-fill-color');
assert(/ewContrastThreshold/.test(source), 'contrast guard should use text-size-aware thresholds');
assert(/largeText \? 3 : 4\.5/.test(source), 'normal text should require 4.5:1 contrast');
assert(/EW_CONTRAST_FIELD_SEL/.test(source), 'contrast guard should include form controls and editable fields');
assert(/__ewContrastOriginals = new WeakMap/.test(source), 'contrast guard should preserve original inline paint');
assert(/ewClearContrastFixNode/.test(source), 'contrast guard should have a per-node restore path');
assert(/style\.setProperty\('-webkit-text-fill-color', 'currentColor', 'important'\)/.test(contrastBlock), 'contrast fixes should override text fill');
assert(/style\.setProperty\('text-shadow', 'none', 'important'\)/.test(contrastBlock), 'contrast fixes should neutralize low-contrast text shadow');
assert(/scheduleContrastGuard\(activeRemap\);/.test(source), 'late DOM rebuilds should re-run the readability guard');

/* A surface is not always a background-color. Mozilla's feature cards and Google's AI panels paint
   theirs with a gradient; reading only background-color walks straight past it, assumes the theme's
   dark base and leaves white text sitting on a pale card. */
assert(/function ewBgImageColor/.test(source), 'the effective background should understand gradient surfaces');
assert(/const painted = ewBgImageColor\(cs\);\n\s*if \(painted\) return painted;/.test(source),
  'the ancestor walk should fall back to a gradient surface when no background color is painted');
const gradientBlock = sliceBetween('function ewBgImageColor', 'function ewEffectiveBg');
assert(/c\.a >= 0\.5/.test(gradientBlock), 'only a solid enough gradient stop counts as the surface');
assert(/indexOf\('gradient'\) < 0/.test(gradientBlock), 'a url() background carries no color we can read, so it is left alone');
const gradientStops = 'linear-gradient(rgba(0, 0, 0, 0) 0px, rgb(34, 36, 42) 80px)'.match(/rgba?\([^)]*\)/g);
assert(gradientStops && gradientStops.length === 2 && gradientStops[1] === 'rgb(34, 36, 42)',
  'gradient stops are extracted in order so the solid end wins');

const quotedUrl = 'url("/assets/white#fff-red.svg?fill=rgb(1,2,3)")';
const mixed = 'linear-gradient(#fff, red, rgb(1, 2, 3)), ' + quotedUrl + ' "blue #000"';
const mixedOut = replaceColors(mixed, 'dark', 'bg');
assert(mixedOut !== mixed, 'actual color tokens outside literals should still be transformed');
assert(mixedOut.includes(quotedUrl), 'quoted url(...) must remain byte-for-byte unchanged');
assert(mixedOut.endsWith(' "blue #000"'), 'double-quoted CSS strings must remain byte-for-byte unchanged');

const bareUrl = 'url(/img/white.png#fff?color=red&fallback=rgb(1,2,3))';
assert(replaceColors(bareUrl, 'ultra', 'fg') === bareUrl, 'unquoted url(...) must remain byte-for-byte unchanged');

const spacedUpperUrl = 'URL(  \'data:image/svg+xml,<svg fill="#fff">red</svg>\'  )';
assert(replaceColors(spacedUpperUrl, 'light', 'bg') === spacedUpperUrl, 'case-insensitive URL functions and their spacing must remain unchanged');

const strings = '"say \\"red\\" and #fff" \'blue rgb(1,2,3)\' #fff';
const stringsOut = replaceColors(strings, 'dark', 'fg');
assert(stringsOut.startsWith('"say \\"red\\" and #fff" \'blue rgb(1,2,3)\' '), 'escaped and single-quoted strings must remain unchanged');
assert(stringsOut !== strings, 'a color following quoted strings should still transform');

const nestedUrl = "url(data:image/svg+xml,<svg fill='%23fff'><text>(red)</text></svg>)";
assert(replaceColors(nestedUrl, 'dark', 'bg') === nestedUrl, 'parentheses inside a data URL must not expose URL contents to color replacement');

const escapedCloseUrl = 'url(/asset/red\\)#fff.svg)';
assert(replaceColors(escapedCloseUrl, 'dark', 'fg') === escapedCloseUrl, 'escaped closing parentheses inside URL values must remain unchanged');

const notAUrl = 'myurl(#fff) red';
assert(replaceColors(notAUrl, 'dark', 'fg') !== notAUrl, 'url text inside a longer function name must not suppress real color transforms');

/* Near-white surfaces take each dark mode's own page base. Fluent UI's faintly warm #faf9f8 and
   #f3f2f1 rows came out brown on the blue-gray page, and white landed a shade off the base the app
   roots are painted with, so neighboring panels were different colors. */
assert(replaceColors('#ffffff', 'dark', 'bg') === 'rgb(17, 19, 22)', 'white is the Dark page base exactly');
assert(replaceColors('#ffffff', 'ultra', 'bg') === 'rgb(0, 0, 0)', 'white is the Ultra page base exactly');
assert(replaceColors('#faf9f8', 'dark', 'bg') === replaceColors('#ffffff', 'dark', 'bg'), 'a warm near-white row matches the page in Dark');
const warmGray = replaceColors('#f3f2f1', 'dark', 'bg').match(/\d+/g).map(Number);
assert(warmGray[2] > warmGray[0], 'a warm gray panel takes the cool Dark base tone instead of turning brown');
assert(/^rgb\((\d+), \1, \1\)$/.test(replaceColors('#f3f2f1', 'ultra', 'bg')), 'a warm gray panel is neutral in Ultra');
assert(replaceColors('#ffffff', 'light', 'bg') === 'rgb(255, 255, 255)', 'Light leaves white alone');
const lightBlue = replaceColors('#deecf9', 'dark', 'bg').match(/\d+/g).map(Number);
assert(lightBlue[2] > lightBlue[0] + 10, 'a real tint such as a selected row keeps its hue');

/* Rules a script adds through insertRule (Fluent UI, emotion) arrive after the theme was built and
   make no mutation, so they are themed into a sheet of their own when their nodes arrive. */
assert(/function themeLateRules\(mode\)/.test(source) && /function markPageRulesSeen\(\)/.test(source),
  'rules added after the theme have their own pass');
assert(/if \(!isManagedThemeHost\(\)\) themeLateRules\(activeRemap\);[\s\S]{0,400}applyComputedBgFix\(activeRemap, nodes\[i\]\)/.test(source),
  'late rules are themed before the computed fallback looks at new nodes');
const bgFixBlock = sliceBetween('function applyComputedBgFix', '\n  }\n');
assert(/replaceColors\(cs\.backgroundColor, mode, 'bg'\)/.test(bgFixBlock), 'the computed fallback maps the real color instead of one flat gray');

/* The overlay and button repairs only paint real overlays and real buttons. On the Marketplace the
   class-name match caught Fluent UI's tooltip wrappers and menu holders, and every column title and
   resize handle was filled as a button. */
const raisedLine = sliceBetween('const raisedByClass =', 'const text =');
assert(!/\[class\*="tooltip" i\]/.test(raisedLine), 'a tooltip is matched by role, not by a class that marks the thing it explains');
assert(/\[role="tooltip"\]/.test(raisedLine) && /\[class\*="menu" i\]/.test(raisedLine), 'real overlays are still raised');
['host', 'wrapper', 'container', 'icon', 'item'].forEach((word) => {
  assert(raisedLine.includes('[class*="' + word + '" i]'), 'an overlay class on a ' + word + ' is not raised');
});
const buttonLine = sliceBetween('const buttonFlat =', 'const selectedControl =');
['[role="tab"]', '[role="menuitem"]', '[role="columnheader"] *', '[class*="sizer" i]', '.ms-Button--command'].forEach((sel) => {
  assert(buttonLine.includes(sel), sel + ' is not filled as a button');
});
assert(/buttonSafe = button \+ .*\+ buttonFlat;/.test(buttonLine), 'the flat exclusions apply to the button repair');

/* The page badge takes its dark style while EyeShield has darkened the page. */
const bridge = fs.readFileSync('extension/bridge.js', 'utf8');
assert(/badgeThemeResolved = pageDark \|\|/.test(bridge), 'the badge goes dark on a page EyeShield darkened');
assert(/window\.__wardenOneBadgePageDark = pageDarkChanged/.test(bridge) && /window\.__wardenOneEyeShieldDark === true/.test(bridge),
  'the bridge hears EyeShield whichever of them starts first');
assert(/window\.__wardenOneEyeShieldDark = dark;/.test(source) && /function applyConfig\(raw\) \{\s*setConfig\(raw\);\s*tellBadgeTheme\(\);/.test(source),
  'EyeShield tells the badge each time settings land');

console.log('[ok] EyeShield readability guard checks passed');

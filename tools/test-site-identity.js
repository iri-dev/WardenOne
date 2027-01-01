/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne */
/*
 * Shared-host identity regression tests.
 *
 * A platform suffix is not a site. These checks pin that trust, cookie controls,
 * allowlists and learned-block exceptions cannot cross from one tenant to another.
 * Run: node tools/test-site-identity.js
 */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const DOMAIN = fs.readFileSync(layoutPath(ROOT, 'domain-utils.js'), 'utf8');
assert.strictEqual(fs.readFileSync(layoutPath(ROOT, 'domain-utils-isolated.js'), 'utf8'), DOMAIN,
  'both worlds use the canonical matching rules');
const BACKGROUND = fs.readFileSync(layoutPath(ROOT, 'background.js'), 'utf8');
const ANTI = fs.readFileSync(layoutPath(ROOT, 'anti-redirect.js'), 'utf8');
const BRIDGE = fs.readFileSync(layoutPath(ROOT, 'bridge.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(layoutPath(ROOT, 'manifest.json'), 'utf8'));

function grabFn(source, name) {
  const at = source.indexOf('function ' + name);
  assert(at >= 0, name + ' is missing');
  let depth = 0;
  let opened = false;
  for (let i = at; i < source.length; i++) {
    if (source[i] === '{') { depth++; opened = true; }
    if (source[i] === '}') {
      depth--;
      if (opened && depth === 0) return source.slice(at, i + 1);
    }
  }
  throw new Error(name + ' is unterminated');
}

function loadDomainApi() {
  const sandbox = { URL, Set, Object, String, Array };
  vm.createContext(sandbox);
  vm.runInContext(DOMAIN + '\nthis.api={regDomain,registrableDomain,sameSiteDomain,sharedTenantSuffix,isSharedTenantHost,hostMatchesSite};', sandbox);
  return sandbox.api;
}

const domain = loadDomainApi();
assert.strictEqual(domain.registrableDomain('www.shop.example.com'), 'example.com');
assert.strictEqual(domain.registrableDomain('portal.example.co.uk'), 'example.co.uk');
assert.strictEqual(domain.registrableDomain('https://Sub.Alice.GitHub.io:443/path'), 'alice.github.io');
assert.strictEqual(domain.registrableDomain('sub.alice.github.io'), 'alice.github.io');
assert.strictEqual(domain.registrableDomain('bob.github.io'), 'bob.github.io');
assert.strictEqual(domain.sameSiteDomain('sub.alice.github.io', 'alice.github.io'), true);
assert.strictEqual(domain.sameSiteDomain('alice.github.io', 'bob.github.io'), false);
assert.strictEqual(domain.sameSiteDomain('one.pages.dev', 'two.pages.dev'), false);
assert.strictEqual(domain.sameSiteDomain('one.netlify.app', 'two.netlify.app'), false);
assert.strictEqual(domain.registrableDomain('bucket.s3.eu-west-2.amazonaws.com'), 'bucket.s3.eu-west-2.amazonaws.com');
assert.strictEqual(domain.sameSiteDomain('bucket-a.s3.amazonaws.com', 'bucket-b.s3.amazonaws.com'), false);
assert.strictEqual(domain.sameSiteDomain('d111.cloudfront.net', 'd222.cloudfront.net'), false);
assert.strictEqual(domain.hostMatchesSite('docs.alice.github.io', 'alice.github.io'), true);
assert.strictEqual(domain.hostMatchesSite('bob.github.io', 'alice.github.io'), false);
assert.strictEqual(domain.hostMatchesSite('alice.github.io', 'github.io'), false);
assert.strictEqual(domain.hostMatchesSite('child.bucket.s3.amazonaws.com', 'bucket.s3.amazonaws.com'), false);
assert.strictEqual(domain.hostMatchesSite('login.example.com', 'example.com'), true);

const partySandbox = { URL, Set, Object, String, Array };
vm.createContext(partySandbox);
vm.runInContext(DOMAIN + '\n' + grabFn(ANTI, 'regHost') + '\n' + grabFn(ANTI, 'baseDomain') + '\n'
  + grabFn(ANTI, 'ownSite') + '\nfunction cfg() { return {}; }\n'
  + grabFn(ANTI, 'sameParty') + '\nthis.sameParty=sameParty;', partySandbox);
assert.strictEqual(partySandbox.sameParty('app.example.com', 'login.example.com'), true);
for (const suffix of ['or.jp', 'web.id', 'me.uk', 'ltd.uk', 'sch.uk', 'nhs.uk', 'or.kr', 'pe.kr', 'id.au', 'k12.ca.us']) {
  assert.strictEqual(partySandbox.sameParty('x.' + suffix, 'y.' + suffix), false, suffix);
}
assert.strictEqual(partySandbox.sameParty('docs.alice.github.io', 'auth.alice.github.io'), true);
assert.strictEqual(partySandbox.sameParty('alice.github.io', 'bob.github.io'), false);
assert.strictEqual(partySandbox.sameParty('bucket.s3.amazonaws.com', 'child.bucket.s3.amazonaws.com'), false);

const patternSandbox = { URL, Set, Object, String, Array };
vm.createContext(patternSandbox);
vm.runInContext(
  DOMAIN
    + '\nfunction registrableDomainBg(host){return registrableDomain(host);}\n'
    + '\nfunction siteIdentityBg(host){return siteIdentity(host);}\n'
    + grabFn(BACKGROUND, 'siteContentSettingPatterns') + '\n'
    + grabFn(BACKGROUND, 'cookieContentSettingPatterns')
    + '\nthis.api={siteContentSettingPatterns,cookieContentSettingPatterns};',
  patternSandbox,
);
const aliceCookies = Array.from(patternSandbox.api.cookieContentSettingPatterns('https://docs.alice.github.io/account'));
assert(aliceCookies.includes('https://*.alice.github.io/*'));
assert(!aliceCookies.includes('https://*.github.io/*'));
const s3Cookies = Array.from(patternSandbox.api.cookieContentSettingPatterns('https://bucket.s3.amazonaws.com/object'));
assert(!s3Cookies.includes('https://*.amazonaws.com/*'));
assert(!s3Cookies.includes('https://*.s3.amazonaws.com/*'));
const ordinaryCookies = Array.from(patternSandbox.api.cookieContentSettingPatterns('https://login.example.com/'));
assert(ordinaryCookies.includes('https://*.example.com/*'));

const neverStart = BACKGROUND.indexOf('const NEVER_BLOCK_DOMAINS');
const neverEnd = BACKGROUND.indexOf('const NEVER_BLOCK_ALLOW_EXCLUDE', neverStart);
assert(neverStart >= 0 && neverEnd > neverStart, 'never-block policy markers moved');
const neverSandbox = { URL, Set, Object, String, Array };
vm.createContext(neverSandbox);
vm.runInContext(
  DOMAIN + '\nconst LOGIN_COMPAT_NEVER_BLOCK_DOMAINS=[];\n'
    + BACKGROUND.slice(neverStart, neverEnd)
    + '\nthis.isNeverBlockDomain=isNeverBlockDomain;',
  neverSandbox,
);
const never = neverSandbox.isNeverBlockDomain;
assert.strictEqual(never('github.io'), true, 'a platform-apex feed rule could block every tenant');
assert.strictEqual(never('phish-kit.github.io'), false, 'an unrelated GitHub Pages tenant became unblockable');
assert.strictEqual(never('iri-dev.github.io'), true, 'the project tenant lost its exact exception');
assert.strictEqual(never('docs.iri-dev.github.io'), true, 'the project tenant exception lost its subdomain');
assert.strictEqual(never('githubusercontent.com'), true, 'shared delivery apex is not protected from broad feed rules');
assert.strictEqual(never('evil.githubusercontent.com'), false, 'all Google/GitHub user-content tenants became trusted');
assert.strictEqual(never('raw.githubusercontent.com'), true, 'known GitHub delivery infrastructure lost protection');
assert.strictEqual(never('ordinary.s3.amazonaws.com'), false, 'every S3 customer became unblockable');
assert.strictEqual(never('github-cloud.s3.amazonaws.com'), true, 'GitHub upload infrastructure lost its narrow exception');

const scripts = MANIFEST.content_scripts || [];
const antiEntry = scripts.find((entry) => Array.isArray(entry.js) && entry.js.includes('anti-redirect.js'));
assert(antiEntry, 'anti-redirect content-script entry is missing');
assert(antiEntry.js.indexOf('domain-utils.js') >= 0 && antiEntry.js.indexOf('domain-utils.js') < antiEntry.js.indexOf('anti-redirect.js'));
const badgeControlsEntry = scripts.find((entry) => Array.isArray(entry.js) && entry.js.includes('badge-controls.js'));
assert(badgeControlsEntry && badgeControlsEntry.all_frames === false && badgeControlsEntry.world === 'ISOLATED',
  'badge-controls.js stays top-frame-only in isolated world');
const bridgeEntry = scripts.find((entry) => Array.isArray(entry.js) && entry.js.includes('bridge.js'));
assert(bridgeEntry, 'bridge content-script entry is missing');
assert.deepStrictEqual(bridgeEntry.js.slice(0, 5),
  ['domain-utils-isolated.js', 'engine-compat.js', 'protection-event-settings.js', 'bridge.js', 'frame-image-logger.js']);
assert(scripts.indexOf(badgeControlsEntry) < scripts.indexOf(bridgeEntry),
  'badge-controls.js loads before bridge.js on top frames');
assert.strictEqual(bridgeEntry.world, 'ISOLATED');
assert.strictEqual(antiEntry.world, 'MAIN');

// Repair no longer injects files into live tabs (it reloads them, SEC-03), so the manifest is
// the only place the shared identity helper's ordering is decided.
const redirectEntry = scripts.find((entry) => Array.isArray(entry.js) && entry.js.includes('anti-redirect.js'));
assert(redirectEntry && redirectEntry.js.indexOf('domain-utils.js') === 0, 'anti-redirect.js must load after domain-utils.js');
assert(!/repairMainWorldFilesForUrl/.test(BACKGROUND), 'a repair file selector is back; the manifest is the one description');
assert(!/TRUSTED_BASE_DOMAINS[\s\S]*?'amazonaws\.com'/.test(ANTI.slice(0, ANTI.indexOf('function cfg'))));
assert(ANTI.includes('hostMatchesSite(host, base)'), 'top-frame trusted-host checks bypass shared identity');
assert(ANTI.includes('hostMatchesSite(clean, base)'), 'credential-frame trusted-host checks bypass shared identity');
assert(BRIDGE.includes('hostMatchesSite(h, item)'), 'isolated allowlist checks bypass shared identity');

console.log('site identity tests passed');

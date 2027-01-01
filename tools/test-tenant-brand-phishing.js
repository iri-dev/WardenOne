#!/usr/bin/env node
'use strict';
/* Brand disguises on free hosting tenants are warned about before the page loads, while ordinary tenant names,
   brands' own docs and learning projects stay untouched. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(require('./lib/layout.js').layoutPath(root, f), 'utf8');
const ctx = { console, chrome: { runtime: { onStartup: { addListener() {} } } }, setTimeout() {} };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['psl-private.js', 'domain-utils.js', 'background-startup.js']) vm.runInContext(read(f), ctx, { filename: f });
vm.runInContext('globalThis.__risk = sharedTenantBrandRisk;', ctx);
const risk = (h) => ctx.__risk(h);

const disguised = {
  'trezorsuite-app.gitbook.io': 'brand-word',
  'kuc0inlgin2.gitbook.io': 'lookalike',
  'kucoinprologin.gitbook.io': 'brand-word',
  'd8ea-4c29-5133-c0inbase-list.pages.dev': 'lookalike',
  'ec0d-67ae-colnbase-listings.pages.dev': 'typo',
  'metamask-wallet-connect.vercel.app': 'brand-word',
  'ledger-live-app.netlify.app': 'brand-word',
  'paypal-login-secure.web.app': 'brand-word',
  'binance-kyc-verify.pages.dev': 'brand-word',
  'instagramrecovery.blogspot.com': 'brand-word',
  'metarnask-wallet.pages.dev': 'lookalike',
  'pay-p1.gitbook.io': 'typo',
  'microsoft-support.screenconnect.com': 'remote-support',
  'paypal.screenconnect.com': 'remote-support',
  'norton-helpdesk.hostedrmm.com': 'remote-support',
  'geeksquad.screenconnect.com': 'remote-support',
  'mcafee-renewal-billing.azurewebsites.net': 'brand-word',
  'norton-refund.web.app': 'brand-word',
  'paypal-account-verify.weebly.com': 'brand-word',
  'amazon-refund-desk.trycloudflare.com': 'brand-word',
};
for (const [host, kind] of Object.entries(disguised)) {
  const r = risk(host);
  assert.ok(r, host + ' should be warned about');
  assert.strictEqual(r.kind, kind, host + ' kind');
  assert.ok(!/—/.test(r.reason), 'reason has no em dash');
}

const ordinary = [
  'acme-it.screenconnect.com', 'smithplumbing.screenconnect.com', 'amazonas-travel.screenconnect.com',
  'chase-family-dental.screenconnect.com', 'applebees-franchise.screenconnect.com', 'screenconnect.com',
  'norton-family-reunion.github.io', 'mcafee-fans.weebly.com', 'joes-bakery.weebly.com', 'my-portfolio.glitch.me',
  /* The brand's own tenant, its docs, and its official domains. */
  'trezor.gitbook.io', 'metamask.github.io', 'coinbase.github.io', 'binance-docs.github.io', 'google.github.io',
  'google-research.github.io', 'microsoft.github.io', 'github-login.github.io', 'docs.trezor.io', 'kucoin.com',
  'uniswap-v3-docs.gitbook.io', 'opensea-js.gitbook.io', 'paypal-sdk.github.io', 'coinbase-commerce.gitbook.io',
  /* Learning projects copy brands openly. */
  'netflix-clone.vercel.app', 'amazon-clone-app.netlify.app', 'facebook-login-clone.netlify.app', 'my-portfolio.vercel.app',
  /* Words that hold a brand by accident, or sit one letter from it. */
  'pineapple-login.pages.dev', 'papal-history.github.io', 'applied-math.github.io', 'amazing-site.github.io',
  'finance-tracker.github.io', 'googly-eyes.netlify.app', 'steam-deck-guide.github.io', 'chase-the-sun.vercel.app',
  'ledger-notes.gitbook.io', 'exodus-movie.github.io', 'kraken-game.github.io', 'revolt-chat.github.io',
  'payplace.gitbook.io', 'payple.gitbook.io', 'kucing.gitbook.io', 'kucinglucu.gitbook.io', 'opensanctions.gitbook.io',
  'opensats.gitbook.io', 'trustwaletnow.gitbook.io', 'stearnsbank.gitbook.io', 'totalpassword.gitbook.io',
  'steamshipauthority.gitbook.io', 'steamdesktopauthenticator.gitbook.io', 'steamunlocked.gitbook.io', 'cn-app13.gitbook.io',
  'appleseed.github.io', 'proton-mail-guide.gitbook.io', 'discord-bot-help.github.io', 'bitwarden-community.github.io',
  /* Not a tenant at all: the registered domain is judged by the feeds and the sign-in check, not here. */
  'trezorsuite-app.com', 'kucoin-login.com',
];
for (const host of ordinary) assert.strictEqual(risk(host), null, host + ' should not be warned about');

const bg = read('background.js');
const fn = bg.slice(bg.indexOf('async function localPhishingUrlVerdict'), bg.indexOf('function ipv4FromMappedIpv6'));
assert.ok(/sharedTenantBrandRisk\(host\)/.test(fn), 'navigation check asks the tenant brand check');
assert.ok(/hostMatchesAllowlist\(host, allowlist\)/.test(fn), 'an allowlisted tenant is never warned about');
assert.ok(/cfg\.blockMalwareSites !== false/.test(fn.slice(fn.indexOf('sharedTenantBrandRisk') - 400)), 'follows the dangerous site switch');
assert.ok(fn.indexOf('OpenPhish') < fn.indexOf('sharedTenantBrandRisk(host)'), 'list verdicts are reported before the name check');

console.log('[ok] tenant brand phishing checks passed (' + Object.keys(disguised).length + ' disguised, ' + ordinary.length + ' ordinary)');

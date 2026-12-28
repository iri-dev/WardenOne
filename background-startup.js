/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Loaded synchronously by background.js; shares worker/domain helpers and exposes startup reports plus loginRiskVerdict. */

/* global chrome, DEFAULT_CONFIG, localGet, regDomainBg, BLOCKED_DOMAINS, reconcileExtensionChanges, refreshExtensionAttentionBadge */
/* Startup security check: review restored tabs and extension changes, then publish a popup report.
   This check does not close tabs or remove extensions. */
var STARTUP_REPORT_KEY = 'wardenone_startup_report';
/* Private reports belong in storage.session: split-mode workers share storage.local.
   Do not retain titles, which can contain search terms, document names or message subjects (PRIV-06). */
var STARTUP_REPORT_TTL_MS = 24 * 60 * 60 * 1000;
function startupReportPrivate() {
  try { return typeof INCOGNITO_CONTEXT !== 'undefined' && INCOGNITO_CONTEXT; } catch (_) { return false; }
}
function startupReportGet() {
  return (startupReportPrivate() ? chrome.storage.session.get(STARTUP_REPORT_KEY) : localGet(STARTUP_REPORT_KEY))
    .then((s) => {
      const rep = s && s[STARTUP_REPORT_KEY];
      /* A report is a moment, not a record: older than a day, it is not shown again. */
      if (!rep || typeof rep.when !== 'number' || (Date.now() - rep.when) > STARTUP_REPORT_TTL_MS) return null;
      return rep;
    });
}
function startupReportSet(report) {
  return startupReportPrivate()
    ? chrome.storage.session.set({ [STARTUP_REPORT_KEY]: report })
    : localSet({ [STARTUP_REPORT_KEY]: report });
}
try { globalThis.startupReportGet = startupReportGet; globalThis.startupReportSet = startupReportSet; } catch (_) {}

async function startupCheckEnabled() {
  try {
    const s = await localGet('wardenone_config');
    const cfg = (s && s.wardenone_config) || {};
    return cfg.enabled !== false && cfg.startupCheck !== false;
  } catch (_) { return false; }
}

async function extensionUiAllowed() {
  try {
    const s = await localGet('wardenone_config');
    const cfg = Object.assign({}, DEFAULT_CONFIG, (s && s.wardenone_config) || {});
    return cfg.enabled !== false && cfg.silentMode !== true;
  } catch (_) { return true; }
}

var LOGIN_BRAND_PROFILES = [
  { label: 'PayPal', token: 'paypal', domains: ['paypal.com', 'paypal.de', 'paypal.me', 'paypalobjects.com'] },
  { label: 'Google', token: 'google', domains: ['google.com', 'google.co.uk', 'google.us', 'google.dev', 'google.org', 'google.net', 'google.eu', 'google.in', 'google.hk', 'google.jp', 'google.co', 'google.play', 'g.co', 'goo.gle', 'googl.com', 'googleapps.com', 'withgoogle.com', 'googleblog.com', 'accounts.google.com', 'googleapis.com', 'googleapis.cn', 'gstatic.com', 'googleusercontent.com', 'googlemail.com', 'youtube.com', 'gmail.com'] },
  { label: 'Microsoft', token: 'microsoft', domains: ['microsoft.com', 'microsoft.us', 'microsoft.net', 'microsoft.ai', 'microsoft.de', 'microsoft.design', 's-microsoft.com', 'microsoft365.com', 'live.com', 'outlook.com', 'office.com', 'office365.com', 'microsoftonline.com', 'microsoftonline.us', 'microsoftonline.cn', 'microsoftonline.de', 'microsoftonline-p.com', 'microsoftonline-p.net', 'sharepoint.com', 'onmicrosoft.com', 'msftauth.net', 'msauth.net', 'azure.com', 'azureedge.net', 'aka.ms', 'windows.com', 'xbox.com'] },
  { label: 'Apple', token: 'apple', domains: ['apple.com', 'icloud.com'] },
  { label: 'Amazon', token: 'amazon', domains: ['amazon.com', 'amazon.co.uk', 'amazon.ca', 'amazon.de', 'amazon.in', 'amazon.co.jp', 'amazon.jp', 'amazon.com.au', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.eu', 'amazon.dev', 'amazon.jobs', 'amazon.work', 'amazonaws.com', 'amazonaws.com.cn', 'amazonaws.eu', 'amazonaws.cn', 'amzn.com', 'amzn.to', 'amazonpay.com'] },
  { label: 'Facebook', token: 'facebook', domains: ['facebook.com', 'facebook.net', 'facebook.de', 'facebook.fr', 'facebook.pl', 'facebook.com.br', 'fb.com', 'fb.me', 'messenger.com', 'meta.com', 'facebookmail.com', 'fbcdn.net'] },
  { label: 'Instagram', token: 'instagram', domains: ['instagram.com', 'instagram.com.br', 'instagram.de'] },
  { label: 'Netflix', token: 'netflix', domains: ['netflix.com', 'netflix.net'] },
  { label: 'Discord', token: 'discord', domains: ['discord.com', 'discordapp.com', 'discordapp.net'] },
  { label: 'Steam', token: 'steam', domains: ['steampowered.com', 'steamcommunity.com'] },
  { label: 'Coinbase', token: 'coinbase', domains: ['coinbase.com'] },
  { label: 'Binance', token: 'binance', domains: ['binance.com', 'binance.us', 'binance.vision'] },
  { label: 'MetaMask', token: 'metamask', domains: ['metamask.io'] },
  { label: 'GitHub', token: 'github', domains: ['github.com', 'github.blog', 'github.dev', 'githubusercontent.com', 'githubassets.com', 'github.io'] },
  { label: 'Dropbox', token: 'dropbox', domains: ['dropbox.com', 'dropboxusercontent.com'] },
  { label: '1Password', token: '1password', domains: ['1password.com', '1password.eu', '1password.ca'] },
  { label: 'Bitwarden', token: 'bitwarden', domains: ['bitwarden.com', 'bitwarden.eu', 'bitwarden.net'] },
  { label: 'Proton', token: 'proton', domains: ['proton.me', 'proton.ch', 'protonvpn.com', 'protonvpn.ch', 'protonvpn.net'] },
  { label: 'Bank of America', token: 'bankofamerica', domains: ['bankofamerica.com', 'bofa.com'] },
  { label: 'Chase', token: 'chase', domains: ['chase.com', 'jpmorganchase.com', 'chasepaymentech.com'] },
  { label: 'Wells Fargo', token: 'wellsfargo', domains: ['wellsfargo.com'] },
];

function loginHostMatchesOfficialBrand(host, profile) {
  const h = String(host || '').replace(/^www\./, '').toLowerCase();
  return (profile.domains || []).some((d) => h === d || h.endsWith('.' + d))
    || ((profile.token === 'google' || profile.token === 'microsoft' || profile.token === 'apple' || profile.token === 'amazon') && h.endsWith('.' + profile.token))
    || (typeof wardenOneBrandCountrySite === 'function' && wardenOneBrandCountrySite(h, profile.token));
}

function normalizeBrandish(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/[@]/g, 'a')
    .replace(/[0]/g, 'o')
    .replace(/[1]/g, 'l')
    .replace(/[!]/g, 'i')
    .replace(/[2]/g, 'z')
    .replace(/[3]/g, 'e')
    .replace(/[4]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/[6]/g, 'g')
    .replace(/[7]/g, 't')
    .replace(/[8]/g, 'b')
    .replace(/[9]/g, 'g')
    .replace(/[^a-z0-9]/g, '');
}

function editDistanceWithin(a, b, limit) {
  a = String(a || '');
  b = String(b || '');
  if (Math.abs(a.length - b.length) > limit) return false;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    let rowMin = prev[0];
    for (let j = 1; j <= b.length; j++) {
      const old = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? last : Math.min(last, prev[j - 1], prev[j]) + 1;
      last = old;
      rowMin = Math.min(rowMin, prev[j]);
    }
    if (rowMin > limit) return false;
  }
  return prev[b.length] > 0 && prev[b.length] <= limit;
}

function oneAdjacentSwap(a, b) {
  if (a.length !== b.length || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i + 1 < a.length && a[i] === b[i + 1] && a[i + 1] === b[i]
    && a.slice(i + 2) === b.slice(i + 2);
}

/* Brand words that are also ordinary words, mirrored from the engine's COMMON_WORD_BRANDS: the
   exact word on some other TLD proves nothing by itself (chase.co.uk is a bank; steam.xyz is a
   word), so for these only a subdomain, a phishing word, a typo or a moved official domain counts. */
var LOGIN_BRAND_COMMON_WORDS = new Set(['apple', 'chase', 'steam', 'discord', 'proton']);

/* The names a brand is known by in a hostname: its token, and the second-level labels of its
   official domains that carry the token (steampowered, steamcommunity, paypalobjects,
   microsoftonline...). A typo or a TLD move of one of those is the classic kit --
   steamcommunlty.com, steamcommunity.ru -- and the bare token would never see it. */
function loginBrandTokens(profile) {
  const brand = normalizeBrandish(profile.token);
  const tokens = [brand];
  for (const d of profile.domains || []) {
    const sld = normalizeBrandish(String(d).split('.')[0]);
    if (sld !== brand && sld.length > brand.length && sld.includes(brand) && !tokens.includes(sld)) tokens.push(sld);
  }
  return tokens;
}

/* Match the engine’s brand shapes: login-like hostnames, misleading subdomains, TLD swaps and typos.
   A brand substring or an independent site’s /login path alone is not impersonation evidence. */
function loginBrandRiskForHost(host, url) {
  const h = String(host || '').replace(/^www\./, '').toLowerCase();
  if (/\.(gov|mil|edu|(?:gov|gob|gouv|go|govt|gv|ac|edu)\.[a-z]{2}|gc\.ca)$/i.test(h)) return null;
  const rd = (typeof registrableDomainBg === 'function' ? registrableDomainBg : regDomainBg)(h);
  if (!rd) return null;
  const core = rd.split('.')[0] || '';
  if ((core === 'stern' || core === 'finance') && !/(login|signin|verify|account|secure)/i.test(h)) return null;
  const compact = normalizeBrandish(core);
  const fullCompact = normalizeBrandish(rd);
  const labels = h.split('.').filter(Boolean);
  const subLabels = labels.slice(0, Math.max(0, labels.length - rd.split('.').length));
  const subTokens = [];
  for (const label of subLabels) for (const piece of label.split(/[-_]/)) if (piece) subTokens.push(normalizeBrandish(piece));
  const authWord = /(login|logon|signin|sign-in|verify|verification|account|secure|security|password|passwd|mfa|2fa|oauth|session|billing|invoice|payment|wallet|bank|recover|recovery|confirm|unlock|update|suspended)/i;
  const normalizedHost = normalizeBrandish(h);
  const urlAuthish = authWord.test(String(url || ''));
  const idnLabels = wardenOneIdnLabels(h);
  for (const profile of LOGIN_BRAND_PROFILES) {
    if (loginHostMatchesOfficialBrand(h, profile)) continue;
    const brand = normalizeBrandish(profile.token);
    /* The sign-in word must be outside the brand's own name. Otherwise 1Password
       always contains "password", Bank of America contains "bank", and even
       "steamfans" accidentally contains "mfa" across the two words. */
    const hostAuthish = authWord.test(normalizedHost.replace(brand, ''));
    const authish = hostAuthish || urlAuthish;
    let kind = '';
    for (const token of loginBrandTokens(profile)) {
      if (idnLabels.some((label) => normalizeBrandish(label.skeleton) === token)) { kind = 'homograph'; break; }
      const common = token === brand && LOGIN_BRAND_COMMON_WORDS.has(brand);
      const visualSwap = compact === token && core !== token;
      /* Two edits from a seven-letter brand is too broad: disboard is a Discord directory,
         not a Discord typo. For common-word brands a plain one-letter suffix is also an
         ordinary name shape (discords), unless it repeats the final letter (discordd). Keep visual
         substitutions and one-edit mistakes; rn/m and vv/w are folded above. */
      const plainSuffix = common && compact.length === token.length + 1 && compact.startsWith(token)
        && compact[compact.length - 1] !== compact[compact.length - 2];
      if (visualSwap || oneAdjacentSwap(compact, token)
        || (!plainSuffix && editDistanceWithin(compact, token, 1))) { kind = 'typosquat'; break; }
      if (compact === token && !common) { kind = 'tld-swap'; break; }
      if (subTokens.includes(token)) { kind = 'subdomain'; break; }
      if (fullCompact.includes(token) && hostAuthish) { kind = 'brand-in-name'; break; }
    }
    if (!kind) continue;
    const reason = kind === 'homograph' ? 'uses look-alike characters to imitate ' + profile.label
      : kind === 'typosquat' ? 'resembles ' + profile.label
      : kind === 'tld-swap' ? 'uses the exact name of ' + profile.label
        : kind === 'subdomain' ? 'puts the name of ' + profile.label + ' in a subdomain'
          : 'uses the name of ' + profile.label + ' beside a sign-in word';
    return {
      brand: profile.label,
      matched: rd,
      kind,
      reason: reason + ' but is not an official ' + profile.label + ' domain',
      authish,
    };
  }
  return null;
}

/* Wallets and exchanges whose kits live on free tenants (gitbook.io, pages.dev, vercel.app). Not in LOGIN_BRAND_PROFILES,
   which the page engine mirrors; these only feed the tenant check below. */
var TENANT_EXTRA_BRANDS = [
  { label: 'Trezor', token: 'trezor', domains: ['trezor.io'], money: true },
  { label: 'KuCoin', token: 'kucoin', domains: ['kucoin.com'], money: true },
  { label: 'Ledger', token: 'ledger', domains: ['ledger.com'], money: true, common: true },
  { label: 'Trust Wallet', token: 'trustwallet', domains: ['trustwallet.com'], money: true },
  { label: 'Exodus', token: 'exodus', domains: ['exodus.com'], money: true, common: true },
  { label: 'Kraken', token: 'kraken', domains: ['kraken.com'], money: true, common: true },
  { label: 'Uniswap', token: 'uniswap', domains: ['uniswap.org'], money: true },
  { label: 'OpenSea', token: 'opensea', domains: ['opensea.io'], money: true },
  { label: 'Bybit', token: 'bybit', domains: ['bybit.com'], money: true },
  { label: 'Robinhood', token: 'robinhood', domains: ['robinhood.com'], money: true },
  { label: 'Revolut', token: 'revolut', domains: ['revolut.com'], money: true },
  /* Names support scammers borrow when they hand you a remote control link. */
  { label: 'Norton', token: 'norton', domains: ['norton.com', 'nortonlifelock.com'], support: true, common: true },
  { label: 'McAfee', token: 'mcafee', domains: ['mcafee.com'], support: true },
  { label: 'Geek Squad', token: 'geeksquad', domains: ['geeksquad.com', 'bestbuy.com'], support: true },
];
/* Free site builders the public suffix list does not name, for this check only. */
var TENANT_EXTRA_SUFFIXES = ['weebly.com', 'godaddysites.com', 'mystrikingly.com', 'glitch.me'];
/* Hosted remote control services. A brand on one of these is how a support scam gets a stranger onto your computer;
   no bank, store or antivirus company runs its help desk on a tenant named after itself there. */
var TENANT_REMOTE_SUPPORT_SUFFIXES = ['screenconnect.com', 'hostedrmm.com'];
var TENANT_SUPPORT_WORD = /support|help|desk|tech|remote|care|service|fix|repair|secur|refund|billing|agent|assist|virus|protect|scan|renew|subscri/;
/* Away from remote control services, an antivirus name needs a scam word, since fans and resellers use the name too. */
var TENANT_SUPPORT_SCAM_WORD = /support|helpdesk|refund|billing|renew|subscri|virus|expired|alert|tech/;
var TENANT_MONEY_TOKENS = new Set(['paypal', 'coinbase', 'binance', 'metamask', '1password', 'bitwarden', 'bankofamerica', 'chase', 'wellsfargo']);
/* Words that turn a brand in a tenant name into a disguise. The second set only counts for money brands, where an
   "app" or "suite" tenant is how fake wallet downloads and seed phrase pages are dressed. */
var TENANT_SIGNIN_WORD = /login|logon|signin|verif|account|secure|security|password|recover|restore|confirm|validat|billing|payment|invoice|refund|kyc|suspend/;
var TENANT_MONEY_WORD = /wallet|seed|phrase|app|suite|live|desktop|extension|download|connect|sync|official|support|help|claim|airdrop|reward|bonus|giveaway|access|portal/;
/* Learning projects copy brands openly; they are not trying to pass as the real site. */
var TENANT_LEARNING_WORD = /clone|replica|tutorial|project|demo|practice|portfolio|redesign|homework|assignment|example|sample|course|learn|student/;
/* Real words one letter away from a brand (paypal, revolut). */
var TENANT_TYPO_REAL_WORDS = ['papal', 'revolt'];

/* Where a one-letter slip of brand b starting at i ends in t, or -1: a dropped inner letter, two swapped letters,
   or l for i. */
function tenantBrandTypoEnd(t, i, b) {
  if (b.length < 6 || t.startsWith(b, i)) return -1;
  for (let k = 1; k < b.length - 1; k++) {
    if (t.startsWith(b.slice(0, k) + b.slice(k + 1), i)) return i + b.length - 1;
  }
  const window = t.substr(i, b.length);
  if (window.length === b.length) {
    if (oneAdjacentSwap(window, b)) return i + b.length;
    let diff = -1;
    for (let k = 0; k < b.length; k++) if (window[k] !== b[k]) { if (diff >= 0) { diff = -2; break; } diff = k; }
    if (diff >= 0 && /^(?:li|il)$/.test(window[diff] + b[diff])) return i + b.length;
  }
  return -1;
}

/* A brand hidden in the name of a free hosting tenant: the host costs nothing, so the name is the whole disguise.
   The exact brand alone (trezor.gitbook.io) is left alone, since companies host their own docs there too. */
function sharedTenantBrandRisk(host) {
  const h = String(host || '').replace(/^www\./, '').toLowerCase().replace(/\.$/, '');
  if (!h || typeof sharedTenantSuffix !== 'function') return null;
  const listed = (list) => list.find((x) => h.endsWith('.' + x)) || '';
  const remote = listed(TENANT_REMOTE_SUPPORT_SUFFIXES);
  const suffix = remote || sharedTenantSuffix(h) || listed(TENANT_EXTRA_SUFFIXES);
  if (!suffix || h === suffix || !h.endsWith('.' + suffix)) return null;
  const tenant = h.slice(0, -(suffix.length + 1));
  const pieces = tenant.split(/[.\-_]+/).filter(Boolean);
  if (!pieces.length) return null;
  const raw = pieces.join('');
  const t = normalizeBrandish(raw);
  if (TENANT_LEARNING_WORD.test(raw)) return null;
  const starts = [];
  let at = 0;
  for (const piece of pieces) { starts.push(normalizeBrandish(raw.slice(0, at)).length); at += piece.length; }
  for (const profile of LOGIN_BRAND_PROFILES.concat(TENANT_EXTRA_BRANDS)) {
    if (loginHostMatchesOfficialBrand(h, profile)) continue;
    const b = normalizeBrandish(profile.token);
    const money = profile.money === true || TENANT_MONEY_TOKENS.has(b);
    const common = profile.common === true || LOGIN_BRAND_COMMON_WORDS.has(b);
    let kind = '';
    const found = t.indexOf(b);
    /* The brand has to start a word (or, for brands that are not ordinary words, end one): pineapple is not Apple. */
    const ends = found >= 0 && starts.concat(t.length).some((s) => s === found + b.length);
    const wordy = (s) => TENANT_SIGNIN_WORD.test(s) || (money && TENANT_MONEY_WORD.test(s))
      || (remote ? TENANT_SUPPORT_WORD.test(s) : profile.support === true && TENANT_SUPPORT_SCAM_WORD.test(s));
    if (remote && found >= 0 && starts.includes(found)
      && ((!common && ends) || wordy(t.slice(0, found) + ' ' + t.slice(found + b.length)))) {
      kind = 'remote-support';
    } else if (found >= 0 && t !== b && (starts.includes(found) || (!common && ends))) {
      const rest = t.slice(0, found) + ' ' + t.slice(found + b.length);
      if (!raw.includes(profile.token)) {
        /* A digit inside the brand (kuc0in, c0inbase), not a number after it (app13). rn and vv only read as m and w
           for money brands: stearns is a name, metarnask is not. */
        const span = t.length === raw.length ? raw.slice(found, found + b.length) : '';
        if (span ? /\d/.test(span.slice(1, -1)) && /[a-z]$/.test(span) : money) kind = 'lookalike';
      } else if (wordy(rest)) kind = 'brand-word';
    } else if (found < 0 && !common && !TENANT_TYPO_REAL_WORDS.some((w) => t.includes(w)) && (money || TENANT_SIGNIN_WORD.test(t))) {
      /* A slip has to finish a word or run into a sign-in or wallet word: payplace and kucing are names. */
      for (const i of starts) {
        const end = tenantBrandTypoEnd(t, i, b);
        if (end >= 0 && (end === t.length || starts.includes(end) || wordy(t.slice(end)))) { kind = 'typo'; break; }
      }
    }
    if (!kind) continue;
    return {
      brand: profile.label,
      kind,
      matched: h,
      reason: kind === 'remote-support'
        ? 'puts the name of ' + profile.label + ' on a remote control service, which is how support scams reach your computer, and is not ' + profile.label
        : (kind === 'brand-word' ? 'puts the name of ' + profile.label + ' beside a sign-in or wallet word'
          : 'spells ' + profile.label + ' with look-alike letters') + ' on a free hosting service, and is not ' + profile.label,
    };
  }
  return null;
}

function loginRiskVerdict(host, url, age, maxDays) {
  const h = String(host || '').replace(/^www\./, '').toLowerCase();
  const rd = regDomainBg(h) || h;
  const reasons = [];
  const brand = loginBrandRiskForHost(h, url);
  if (brand) reasons.push(brand.reason);
  const ageDays = age && typeof age.ageDays === 'number' ? age.ageDays : null;
  const isNew = typeof ageDays === 'number' && ageDays < maxDays;
  if (isNew) reasons.push('domain is only ' + ageDays + ' day(s) old');
  return {
    risky: reasons.length > 0,
    hardBlock: reasons.length > 0,
    isNew,
    ageDays,
    brand: (brand && brand.brand) || '',
    matched: (brand && brand.matched) || rd,
    reasons,
  };
}

function looksLikeLookalikeHost(host) {
  // lightweight reuse of the punycode + digit-substitution heuristics
  const h = String(host || '').replace(/^www\./, '').toLowerCase();
  const rd = (typeof registrableDomainBg === 'function' ? registrableDomainBg : regDomainBg)(h);
  if (!rd) return false;
  const brand = loginBrandRiskForHost(h, '');
  if (brand) {
    if (brand.kind !== 'subdomain' || brand.authish) return true;
    const profile = LOGIN_BRAND_PROFILES.find((p) => p.label === brand.brand);
    if (profile && profile.domains.some((d) => h.startsWith(d + '.') || h.includes('.' + d + '.'))) return true;
  }
  // brand with digit substitution (paypa1, g00gle, micros0ft, amaz0n)
  const BRANDS = ['paypal', 'google', 'microsoft', 'amazon', 'apple', 'facebook', 'netflix', 'coinbase', 'binance', 'instagram'];
  const core = rd.split('.')[0];
  for (const b of BRANDS) {
    if (core === b) return false; // exact brand word handled by real-domain check elsewhere
    // same length, <=2 char differences, looks like the brand
    if (Math.abs(core.length - b.length) <= 1) {
      let diff = 0; const n = Math.max(core.length, b.length);
      for (let i = 0; i < n; i++) if (core[i] !== b[i]) diff++;
      if (diff > 0 && diff <= 2 && /[0-9]/.test(core)) return true;
    }
  }
  return false;
}

async function runStartupCheck(reason, opts = {}) {
  if (!opts.force && !(await startupCheckEnabled())) return null;
  // The startup fast-path (setTimeout) and its backstop (alarm) can both fire for a
  // single browser start. If a startup sweep already ran in the last 2 minutes, reuse
  // it instead of repeating the work and re-notifying. Reads storage so it holds even
  // if the worker was torn down and restarted between the two triggers.
  if (!opts.force && (reason || 'startup') === 'startup') {
    try {
      const rep = await startupReportGet();
      if (rep && typeof rep.when === 'number' && (Date.now() - rep.when) < 120000) return rep;
    } catch (_) {}
  }
  const findings = { tabs: [], extensions: [], downloads: [], when: Date.now(), reason: reason || 'startup' };
  // 1) open/restored tabs on risky domains
  try {
    const tabs = await new Promise((r) => { try { chrome.tabs.query({}, (t) => r(t || [])); } catch { r([]); } });
    for (const t of tabs) {
      const url = t.url || '';
      if (!/^https?:/i.test(url)) continue;
      let host = '';
      try { host = new URL(url).hostname; } catch (_) { continue; }
      const rd = (typeof registrableDomainBg === 'function' ? registrableDomainBg : regDomainBg)(host);
      const blocked = rd && (BLOCKED_DOMAINS.has(rd) || BLOCKED_DOMAINS.has(host));
      const lookalike = looksLikeLookalikeHost(host);
      if (blocked || lookalike) {
        findings.tabs.push({ id: t.id, host: rd, why: blocked ? 'on a known malware/scam blocklist' : 'a look-alike of a real brand domain' });
      }
    }
  } catch (_) {}
  // 2) extension changes use the same serialized reconciler as live events and
  //    the periodic backstop. The old startup path independently snapshotted the
  //    inventory and could erase the exact change the live watcher needed to show.
  try {
    const events = await reconcileExtensionChanges('startup');
    for (const event of events) {
      findings.extensions.push({
        id: event.id,
        name: String(event.name || '').slice(0, 80),
        enabled: event.enabled !== false,
        risky: event.severity === 'medium' || event.severity === 'high' || event.severity === 'critical',
        severity: event.severity,
        change: event.summary,
      });
    }
  } catch (_) {}
  // Downloads are intentionally NOT scanned at startup any more. The Download Guard
  //    already reviews risky downloads live as they happen (and logs them to Activity),
  //    so re-scanning old download entries on every launch just re-nagged about the same
  //    files. findings.downloads stays empty only for old-report/schema compatibility.

  const total = findings.tabs.length + findings.extensions.length;
  findings.total = total;
  try { await startupReportSet(findings); } catch (_) {}
  const uiAllowed = await extensionUiAllowed();
  if (uiAllowed) {
    try { await refreshExtensionAttentionBadge(); } catch (_) {}
  }
  if (total > 0 && uiAllowed) {
    try {
      queueHistory({
        type: 'startup_review',
        url: '',
        at: Date.now(),
        detail: { message: total + ' item' + (total === 1 ? '' : 's') + ' need review.' },
      });
    } catch (_) {}
    try {
      await showWardenSystemNotification('wo-startup-' + Date.now(), {
        type: 'basic', iconUrl: 'icons/icon128.png',
        title: 'WardenOne startup check', priority: 1,
        message: total + ' thing' + (total === 1 ? '' : 's') + ' to review: ' +
          [findings.tabs.length ? findings.tabs.length + ' tab(s)' : '', findings.extensions.length ? findings.extensions.length + ' extension change(s)' : ''].filter(Boolean).join(', '),
      }, 'startup_review');
    } catch (_) {}
  }
  return findings;
}

// run shortly after startup (give tabs/extensions time to settle)
try {
  chrome.runtime.onStartup?.addListener(() => {
    // Fast path runs shortly after startup; the alarm is a backstop in case the MV3
    // worker is torn down before the setTimeout fires (it would otherwise be lost).
    setTimeout(() => runStartupCheck('startup'), 2500);
    try { chrome.alarms.create('wardenone-startup-check', { delayInMinutes: 0.5 }); } catch (_) {}
  });
} catch (_) {}

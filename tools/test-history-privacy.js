/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Check history retention, redaction and private-context storage boundaries.
   Run: node tools/test-history-privacy.js */
'use strict';

const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('extension/background.js', 'utf8');
const start = source.indexOf('const LOG_URL_MAX = 300;');
const end = source.indexOf('function queueHistory(entry)', start);
if (start < 0 || end <= start) throw new Error('history sanitizer source markers not found');

// sanitizeHistoryDetail depends on the prototype-key guard, which is declared further up so that
// normalizeTabBlockMessage can share it. Lift that region too rather than stubbing it: a stub would
// let the guard be deleted from background.js while these tests kept passing.
const guardStart = source.indexOf('const UNSAFE_DETAIL_KEYS = new Set(');
const guardEnd = source.indexOf('function normalizeTabBlockMessage(msg, sender)', guardStart);
if (guardStart < 0 || guardEnd <= guardStart) throw new Error('prototype-key guard source markers not found');

const context = { URL, String, Object, Array, Number, Set };
vm.createContext(context);
vm.runInContext(
  source.slice(guardStart, guardEnd)
    + '\n' + source.slice(start, end)
    + '\nthis.safeUrlForLog = safeUrlForLog;'
    + '\nthis.sanitizeHistoryDetail = sanitizeHistoryDetail;'
    + '\nthis.safeDetailAssign = safeDetailAssign;',
  context,
);
const { safeUrlForLog, sanitizeHistoryDetail, safeDetailAssign } = context;

let failed = 0;
function check(name, condition, extra) {
  if (condition) { console.log('  ok  - ' + name); return; }
  failed++;
  console.error('  FAIL - ' + name + (extra ? ' :: ' + extra : ''));
}

const SECRETS = [
  'https://site.example/callback?access_token=SECRET123',
  'https://site.example/login?code=SECRET123&state=x',
  'https://site.example/reset?reset_token=SECRET123',
  'https://site.example/signup?email=person%40example.com',
  'https://site.example/path#access_token=SECRET123',
];

for (const raw of SECRETS) {
  const out = safeUrlForLog(raw);
  check('strips secret-bearing query/fragment: ' + raw.slice(0, 46),
    !/SECRET123|person%40example|access_token|reset_token|[?#]/.test(out), 'got ' + out);
}

check('keeps scheme, host and path',
  safeUrlForLog('https://site.example/a/b?t=1') === 'https://site.example/a/b',
  'got ' + safeUrlForLog('https://site.example/a/b?t=1'));

check('keeps a bare domain rather than blanking it',
  safeUrlForLog('example.com') === 'example.com/',
  'got ' + safeUrlForLog('example.com'));

check('strips a query from a scheme-less host/path too',
  !/token/.test(safeUrlForLog('example.com/reset?token=SECRET123')),
  'got ' + safeUrlForLog('example.com/reset?token=SECRET123'));

check('empty input stays empty', safeUrlForLog('') === '' && safeUrlForLog(null) === '');

check('output is bounded', safeUrlForLog('https://e.example/' + 'a'.repeat(5000)).length <= 300);

// Details carry URLs one field over -- redirect targets, script sources.
const detail = {
  target: 'https://evil.example/grab?access_token=SECRET123',
  reason: 'redirect chain looked hostile',
  nested: { src: 'https://cdn.example/x.js?sig=SECRET123' },
  list: ['https://a.example/p?code=SECRET123', 'not a url at all'],
  count: 3,
  flag: true,
};
const clean = sanitizeHistoryDetail(detail, 0);

check('detail: top-level URL sanitized', !/SECRET123/.test(clean.target), 'got ' + clean.target);
check('detail: nested URL sanitized', !/SECRET123/.test(clean.nested.src), 'got ' + clean.nested.src);
check('detail: URL inside array sanitized', !/SECRET123/.test(clean.list[0]), 'got ' + clean.list[0]);
check('detail: non-URL string untouched', clean.reason === detail.reason);
check('detail: plain array entry untouched', clean.list[1] === 'not a url at all');
check('detail: non-string values preserved', clean.count === 3 && clean.flag === true);
check('detail: no secret survives anywhere', !/SECRET123/.test(JSON.stringify(clean)));

const xssDetail = sanitizeHistoryDetail({
  source: 'location.search',
  sink: 'innerHTML',
  confidence: 'High',
  severity: 'Medium',
  why: 'A value originating from this page\'s URL query was inserted into innerHTML.',
  evidenceUrl: 'https://site.example/callback?access_token=SECRET123',
  outcome: 'Observed locally; no request or page action was blocked.',
}, 0);
check('XSS detail URL is sanitized through the shared history privacy boundary',
  !/SECRET123|access_token|\?/.test(JSON.stringify(xssDetail)), JSON.stringify(xssDetail));
check('XSS safe source/sink and assessment labels survive sanitization',
  xssDetail.source === 'location.search' && xssDetail.sink === 'innerHTML'
    && xssDetail.confidence === 'High' && xssDetail.severity === 'Medium');

// queueHistory must be the choke point, so no caller can reintroduce this.
const queueBody = source.slice(source.indexOf('function queueHistory(entry)'),
  source.indexOf('// Prepend session recovery', source.indexOf('function queueHistory(entry)')));
check('queueHistory sanitizes url before buffering',
  /safe\.url = safeUrlForLog\(safe\.url\)/.test(queueBody));
check('queueHistory sanitizes detail before buffering',
  /safe\.detail = sanitizeHistoryDetail\(safe\.detail, 0\)/.test(queueBody));
check('queueHistory buffers the sanitized copy, not the caller entry',
  /__histBuffer\.push\(safe\)/.test(queueBody) && !/__histBuffer\.push\(entry\)/.test(queueBody));

// ---------------------------------------------------------------------------
// H11. A detail object reaches here from a content script, across a JSON boundary. JSON.parse
// creates "__proto__" as an own ENUMERABLE property, so Object.keys lists it and both a plain
// assignment and Object.assign go through [[Set]] -- which invokes the prototype setter on our
// output instead of storing a value. The damage is per-object, not global, so a global-pollution
// test can pass while this is live. That is why these assert on the RESULT object.
// ---------------------------------------------------------------------------
{
  const hostilePayload = () => JSON.parse('{"__proto__":{"pwned":true},"matched":"real"}');

  // Prototype identity is per-realm. sanitizeHistoryDetail builds its output with `{}` INSIDE the
  // vm, so that object's prototype is the vm's intrinsic Object.prototype, not this file's -- a
  // direct comparison against the host's would fail on correct code. Compare against a control the
  // same function built from a harmless input instead, which is realm-correct either way.
  const cleanControl = sanitizeHistoryDetail({ matched: 'real' }, 0);
  const expectedProto = Object.getPrototypeOf(cleanControl);

  for (const [label, build] of [
    ['sanitizeHistoryDetail', (src) => sanitizeHistoryDetail(src, 0)],
    ['safeDetailAssign', (src) => safeDetailAssign({}, src)],
  ]) {
    const out = build(hostilePayload());
    check(label + ' does not let __proto__ replace the result prototype',
      Object.getPrototypeOf(out) === Object.getPrototypeOf(build({ matched: 'real' })),
      'prototype was replaced');
    check(label + ' does not expose an inherited property from __proto__',
      out.pwned === undefined, 'out.pwned = ' + out.pwned);
    check(label + ' keeps the legitimate sibling key',
      out.matched === 'real', 'matched = ' + out.matched);
    check(label + ' drops __proto__ rather than storing it as data',
      !Object.prototype.hasOwnProperty.call(out, '__proto__'));
  }

  // constructor and prototype do not hijack the prototype chain, but a detail object carrying them
  // still has no business reaching a log, and code that reads detail.constructor would be misled.
  for (const key of ['constructor', 'prototype']) {
    const src = JSON.parse('{"' + key + '":{"pwned":true},"matched":"real"}');
    const out = sanitizeHistoryDetail(src, 0);
    check('sanitizeHistoryDetail drops ' + key,
      !Object.prototype.hasOwnProperty.call(out, key), key + ' survived');
    check('sanitizeHistoryDetail keeps siblings alongside a dropped ' + key,
      out.matched === 'real');
    check('sanitizeHistoryDetail leaves ' + key + ' meaning intact',
      out.constructor === cleanControl.constructor);
  }

  // Nested, because the sanitizer recurses and each level builds a fresh object.
  {
    const nested = JSON.parse('{"outer":{"__proto__":{"pwned":true},"keep":"yes"}}');
    const out = sanitizeHistoryDetail(nested, 0);
    check('sanitizeHistoryDetail guards nested levels too',
      Object.getPrototypeOf(out.outer) === expectedProto && out.outer.pwned === undefined,
      'nested prototype was replaced');
    check('sanitizeHistoryDetail keeps nested legitimate data',
      out.outer.keep === 'yes');
  }

  // And the separate global property, so a regression here cannot be mistaken for the other bug.
  check('no global Object.prototype pollution from any of the above',
    ({}).pwned === undefined && Object.prototype.pwned === undefined);

  // Both live call sites must actually use the guard -- fixing the helper is worthless if a caller
  // still hands a hostile object to a bare Object.assign.
  const normalizeBody = source.slice(
    source.indexOf('function normalizeTabBlockMessage(msg, sender)'),
    source.indexOf('const UNSAFE_DETAIL_KEYS') > 0
      ? source.indexOf('// Seed the counters from what Chrome is already showing')
      : undefined,
  );
  check('normalizeTabBlockMessage copies detail through the guard',
    /safeDetailAssign\(\{\}, msg\.detail\)/.test(normalizeBody)
      && !/Object\.assign\(\{\}, msg\.detail\)/.test(normalizeBody));
  check('the token-exfil detail merge also goes through the guard',
    /Object\.assign\(safeDetailAssign\(\{\}, detailObj\)/.test(normalizeBody));
}


// ---------------------------------------------------------------------------
// L18. Stripping the query was only half the job. Password-reset links, magic links, signed
// downloads and session routes carry their secret in a PATH SEGMENT, which survived
// query-stripping completely intact and then sat in exportable local history.
//
// Segments are redacted by default now and kept only when they read as route vocabulary. These
// assert both directions, because a redactor that eats the whole path is safe and useless.
// ---------------------------------------------------------------------------
{
  const leaks = [
    ['https://site.example/reset-password/SECRET123?utm=x', 'SECRET123', 'password reset token'],
    ['https://site.example/magic/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', 'eyJhbGci', 'JWT-shaped segment'],
    ['https://site.example/d/9f8e7d6c5b4a3928/report.pdf', '9f8e7d6c5b4a3928', 'signed download id'],
    ['https://site.example/u/person%40example.com/settings', 'person@example.com', 'percent-encoded email'],
    ['https://site.example/invite/AbC123XyZ789', 'AbC123XyZ789', 'mixed-case invite token'],
    ['https://site.example/s/550e8400-e29b-41d4-a716-446655440000', '550e8400', 'UUID session id'],
    ['https://site.example/dl/aGVsbG93b3JsZGZvbw==', 'aGVsbG93', 'base64 payload'],
  ];
  for (const [url, secret, label] of leaks) {
    const out = safeUrlForLog(url);
    check('L18 path secret does not survive: ' + label,
      !out.includes(secret), 'got ' + out);
  }

  // The origin must still be there, or the entry stops being useful at all.
  check('L18 the origin survives redaction',
    safeUrlForLog('https://site.example/reset-password/SECRET123') === 'https://site.example/reset-password/*');

  // Route vocabulary is what makes the log worth keeping.
  const kept = [
    ['https://site.example/login', 'https://site.example/login'],
    ['https://site.example/account/settings/privacy', 'https://site.example/account/settings/privacy'],
    ['https://site.example/orders/page/2', 'https://site.example/orders/page/2'],
    ['https://site.example/blog/2026/11', 'https://site.example/blog/2026/11'],
    ['https://site.example/help/two-factor-auth', 'https://site.example/help/two-factor-auth'],
  ];
  for (const [url, want] of kept) {
    check('L18 route context is kept: ' + url.replace('https://site.example', ''),
      safeUrlForLog(url) === want, 'got ' + safeUrlForLog(url));
  }

  // A secret one field over, inside detail, must be redacted by the same rule.
  const nested = sanitizeHistoryDetail({ target: 'https://site.example/reset/SECRET123' }, 0);
  check('L18 detail URLs are redacted too', !JSON.stringify(nested).includes('SECRET123'));

  // Scheme-less callers take the second parse path, which must redact identically -- it did not
  // in an earlier draft, because only the first branch had been changed.
  check('L18 the scheme-less parse path redacts as well',
    !safeUrlForLog('site.example/reset/SECRET123').includes('SECRET123'),
    'got ' + safeUrlForLog('site.example/reset/SECRET123'));
}

{
  const cases = [
    ['/reset/123456?token=REDACT', '/reset/*'],
    ['/verify/abcdefghijklmno?token=REDACT', '/verify/*'],
    ['/reset/ABCD123456?token=REDACT', '/reset/*'],
    ['/invite/alice/team/123456', '/invite/*/*/*'],
    ['/magic/abc', '/magic/*'],
    ['/account/reset-password/123456/confirm', '/account/reset-password/*/*'],
    ['/password_reset/abcdefgh', '/password_reset/*'],
    ['/verify-email/alice/123456', '/verify-email/*/*'],
    ['/reset//123456/', '/reset//*/'],
    ['/%72eset/123456', '/reset/*'],
    ['/%2572eset/123456', '/*/*'],
    ['/auth%2Freset/123456', '/*/*'],
    ['/reset;lang=en/123456', '/*/*'],
    ['/RESET/123456', '/*/*'],
    ['/orders/1234', '/orders/1234'],
    ['/orders/123456', '/orders/*'],
    ['/docs/resetting/1234', '/docs/resetting/1234'],
    ['/login/123456', '/login/*'],
    ['/login/1234', '/login/*'],
    ['/auth/654321', '/auth/*'],
    ['/oauth/87654321', '/oauth/*'],
    ['/oauth2/callback/abc', '/oauth2/*/*'],
    ['/account/12345678', '/account/*'],
    ['/LOGIN/123', '/*/*'],
    ['/Login/123', '/*/*'],
    ['/%6Cogin/1234', '/login/*'],
    ['/sign-in/1234', '/sign-in/*'],
    ['/signin/abc/1234', '/signin/*/*'],
    ['/sso/saml/1234', '/sso/*/*'],
    ['/mfa/1234', '/mfa/*'],
    ['/2fa/1234', '/*/*'],
    ['/confirm/1234', '/confirm/*'],
    ['/help/login-issues', '/help/login-issues'],
    ['/blog/authors/1234', '/blog/authors/1234'],
    ['/catalog/12345678901', '/catalog/*'],
  ];
  for (const [input, expected] of cases) {
    for (const prefix of ['https://site.example', 'site.example']) {
      const actual = safeUrlForLog(prefix + input);
      check('sensitive route context: ' + prefix + input, actual === prefix + expected, actual);
    }
  }
}

{
  const secretUrl = 'https://site.example/reset/123456?token=super-secret#fragment-secret';
  const input = { one: { two: { three: { url: secretUrl, list: [secretUrl] } } } };
  const output = sanitizeHistoryDetail(input, 0);
  check('depth-three objects do not bypass URL sanitization',
    output.one.two.three.url === 'https://site.example/reset/*'
      && output.one.two.three.list[0] === 'https://site.example/reset/*', JSON.stringify(output));
  check('sanitization leaves the source unchanged', input.one.two.three.url === secretUrl);
  check('sanitized nested objects are copies', output.one !== input.one && output.one.two.three !== input.one.two.three);
  check('leading whitespace cannot hide a detail URL',
    sanitizeHistoryDetail({ url: '\n  ' + secretUrl }, 0).url === 'https://site.example/reset/*');

  let deep = { url: secretUrl };
  for (let i = 0; i < 20; i++) deep = { next: deep };
  const deepOut = sanitizeHistoryDetail(deep, 0);
  check('content beyond the depth limit is dropped', !JSON.stringify(deepOut).includes('super-secret'));
  check('a caller starting at the depth limit receives no unexamined object', sanitizeHistoryDetail({ url: secretUrl }, 6) === null);
  const cyclic = { url: secretUrl };
  cyclic.self = cyclic;
  const cyclicOut = sanitizeHistoryDetail(cyclic, 0);
  check('cycles are dropped while safe sibling evidence survives',
    cyclicOut.url === 'https://site.example/reset/*' && !('self' in cyclicOut));

  const list = sanitizeHistoryDetail(Array.from({ length: 10000 }, () => secretUrl), 0);
  check('array entries are capped and every retained entry is sanitized',
    list.length === 32 && list.every(item => item === 'https://site.example/reset/*'));
  const wide = sanitizeHistoryDetail(Object.fromEntries(Array.from({ length: 10000 }, (_, i) => ['field' + i, secretUrl])), 0);
  check('object fields are capped and no excess value is copied',
    Object.keys(wide).length === 32 && !JSON.stringify(wide).includes('super-secret'));

  function fieldCount(value) {
    if (!value || typeof value !== 'object') return 0;
    return Object.keys(value).length + Object.values(value).reduce((sum, child) => sum + fieldCount(child), 0);
  }
  const tree = () => Object.fromEntries(Array.from({ length: 32 }, (_, i) => ['f' + i, { a: 1, b: 2, c: 3, d: 4 }]));
  check('the field budget is shared across branches', fieldCount(sanitizeHistoryDetail(tree(), 0)) <= 128);
  for (const text of ['a'.repeat(1024), '\u0000'.repeat(1024), '漢'.repeat(1024), '😀'.repeat(512)]) {
    const large = Object.fromEntries(Array.from({ length: 32 }, (_, i) => ['field' + i, text]));
    check('serialized detail size stays bounded for ' + JSON.stringify(text.slice(0, 2)),
      JSON.stringify(sanitizeHistoryDetail(large, 0)).length <= 8192);
  }
  const oversized = sanitizeHistoryDetail({ tooLong: 'a'.repeat(1025), ['k'.repeat(81)]: secretUrl, keep: 1 }, 0);
  check('oversized strings and keys are dropped', Object.keys(oversized).join(',') === 'keep');
  let accessorRead = false;
  const accessors = { keep: true, get url() { accessorRead = true; throw new Error('must not execute'); } };
  const accessorOut = sanitizeHistoryDetail(accessors, 0);
  check('accessor properties are not executed or copied', !accessorRead && accessorOut.keep && !('url' in accessorOut));
  const unusual = sanitizeHistoryDetail({ invalid: NaN, fn() {}, big: 1n, keep: false }, 0);
  check('unsupported scalar values are dropped without breaking history', Object.keys(unusual).join(',') === 'keep');
  const keyOut = sanitizeHistoryDetail({ [secretUrl]: 'value' }, 0);
  check('URL-shaped field names are sanitized too', Object.keys(keyOut)[0] === 'https://site.example/reset/*');
}


console.log('\nhistory privacy checks passed');

// ---------------------------------------------------------------------------
// M16. The writer wedge.
//
// flushHistory takes the whole batch, empties the live buffer, and sets __histWriting. The value it
// then read back was accepted with `(x && x.wardenone_history) || []` -- no array check -- so a
// truthy non-array made unshift throw. That throw happened inside an ASYNC callback, which the
// surrounding try never covered, so the lock was never released: the batch was gone from memory and
// from session storage, and every future write returned early for the rest of the worker's life.
//
// One corrupt stored value, history dead until the extension restarted.
// ---------------------------------------------------------------------------
{
  const writerFrom = source.indexOf('function scheduleHistoryFlush()');
  const writerTo = source.indexOf('function discardProtectionHistoryBuffers()');
  if (writerFrom < 0 || writerTo <= writerFrom) throw new Error('history writer source markers not found');

  function runWriter(storedValue, opts) {
    const options = opts || {};
    const timers = [];
    const box = {
      __histTimer: null,
      __histWriting: false,
      __histInFlight: [],
      /* Stamped, as every real entry is: the writer now ages the store by `at` (PRIV-08). */
      __histBuffer: options.buffer || [{ url: 'https://a.example/', t: 1, at: Date.now() }, { url: 'https://b.example/', t: 2, at: Date.now() }],
      __histPersistTimer: null,
      persistCalls: 0,
      sessionRemoved: 0,
      setCalls: [],
      thrown: null,
    };
    const sandbox = {
      Object, Array, Set, String, Number, Math, JSON, Date,
      INCOGNITO_CONTEXT: false,
      // M26 added a cold-start gate that flushHistory reads. These cases exercise the WRITE path,
      // not the cold start, so the gate stands open -- M26's own cases below drive it closed.
      // Declared here because the lifted region starts at scheduleHistoryFlush and so does not
      // carry the `let` itself; leaving it out made the lifted code throw ReferenceError, which is
      // exactly how this harness's scope gap surfaces.
      __histRecoveryDone: options.recoveryDone !== false,
      setTimeout: (fn) => { timers.push(fn); return timers.length; },
      clearTimeout: () => {},
      persistHistBuffer() { box.persistCalls++; },
      safeUrlForLog, sanitizeHistoryDetail,
      pruneStorageIfNeeded: () => ({ catch: () => ({ finally: (f) => { f(); } }) }),
      chrome: {
        runtime: { lastError: options.getError || null },
        storage: {
          session: {
            remove() { box.sessionRemoved++; return { catch: () => {} }; },
            set(data) { box.sessionBuffer = JSON.parse(JSON.stringify(data.__wardenone_hist_buffer)); return Promise.resolve(); },
          },
          local: {
            get(_k, cb) {
              if (options.holdGet) box.finishRead = () => cb({ wardenone_history: storedValue });
              else cb({ wardenone_history: storedValue });
            },
            set(obj, cb) {
              box.setCalls.push(obj.wardenone_history);
              sandbox.chrome.runtime.lastError = options.setError || null;
              if (options.holdSet) box.finishWrite = cb;
              else cb();
            },
          },
        },
      },
    };
    // The module-scope history state lives in the sandbox so the lifted code mutates the same
    // bindings the assertions read.
    Object.defineProperties(sandbox, {
      __histTimer: { get: () => box.__histTimer, set: (v) => { box.__histTimer = v; }, configurable: true },
      __histWriting: { get: () => box.__histWriting, set: (v) => { box.__histWriting = v; }, configurable: true },
      __histBuffer: { get: () => box.__histBuffer, set: (v) => { box.__histBuffer = v; }, configurable: true },
      __histInFlight: { get: () => box.__histInFlight, set: (v) => { box.__histInFlight = v; }, configurable: true },
      __histPersistTimer: { get: () => box.__histPersistTimer, set: (v) => { box.__histPersistTimer = v; }, configurable: true },
    });
    vm.createContext(sandbox);
    sandbox.WO_HISTORY = {
      epoch: 0, changing: false,
      read: (key, callback) => sandbox.chrome.storage.local.get(key, callback),
      write: (values, callback) => sandbox.chrome.storage.local.set(values, callback),
      journal: entries => sandbox.chrome.storage.session.set({ __wardenone_hist_buffer: entries }),
    };
    /* The writer prunes by time before it caps (PRIV-08); the pruner and its two constants sit
       above the slice, so they come along. */
    const pruneFrom = source.indexOf('const HISTORY_MAX = ');
    const pruneTo = source.indexOf('async function pruneHistoryStore(', pruneFrom);
    const pruner = pruneFrom >= 0 && pruneTo > pruneFrom ? source.slice(pruneFrom, pruneTo) : '';
    const persistFrom = source.indexOf('function persistHistBufferNow()');
    const persistTo = source.indexOf('\nfunction persistHistBuffer()', persistFrom);
    vm.runInContext(pruner + '\n' + source.slice(persistFrom, persistTo) + '\n'
      + source.slice(writerFrom, writerTo) + '\nthis.__flush = flushHistory; this.__persist = persistHistBufferNow;', sandbox);
    box.persistNow = () => sandbox.__persist();
    try { sandbox.__flush(); } catch (e) { box.thrown = e; }
    return box;
  }

  for (const [label, value] of [
    ['a corrupt object', { corrupt: true }],
    ['a corrupt string', 'not-an-array'],
    ['a number', 42],
    ['a null value', null],
  ]) {
    const r = runWriter(value);
    check('M16 ' + label + ' does not wedge the writer lock',
      r.__histWriting === false, '__histWriting stayed true');
    check('M16 ' + label + ' does not lose the batch',
      r.setCalls.length === 1 ? r.setCalls[0].length === 2 : r.__histBuffer.length === 2,
      'batch was neither written nor restored');
    check('M16 ' + label + ' throws nothing out of flushHistory',
      r.thrown === null, String(r.thrown));
  }

  // A healthy array still writes, newest first, and only then drops the write-ahead copy.
  {
    const r = runWriter([{ url: 'https://old.example/', t: 0, at: Date.now() }]);
    check('M16 a valid array still writes', r.setCalls.length === 1);
    check('M16 the batch is written newest-first ahead of existing history',
      r.setCalls[0].length === 3 && r.setCalls[0][2].url === 'https://old.example/');
    check('M16 the write-ahead copy is dropped only after the write is confirmed',
      r.sessionRemoved === 1 && r.__histWriting === false);
  }

  // A failed set must restore, unlock and re-persist -- never silently drop.
  {
    const r = runWriter([], { setError: { message: 'QUOTA_BYTES exceeded' } });
    check('M16 a failed write restores the batch', r.__histBuffer.length === 2);
    check('M16 a failed write unlocks', r.__histWriting === false);
    check('M16 a failed write re-persists the write-ahead copy', r.persistCalls >= 1);
    check('M16 a failed write does not drop the write-ahead copy', r.sessionRemoved === 0);
  }

  // The Activity Log must survive the same corrupt value.
  for (const phase of ['holdGet', 'holdSet']) {
    const held = runWriter([], { [phase]: true });
    held.__histBuffer.push({ url: 'https://c.example/', t: 3, at: Date.now() });
    held.persistNow();
    check('a new entry preserves the in-flight batch during ' + phase,
      held.sessionBuffer.length === 3 && held.sessionBuffer.map((entry) => entry.t).join(',') === '1,2,3');
    const cold = runWriter([], { buffer: held.sessionBuffer });
    check('termination during ' + phase + ' replays every session-backed entry',
      cold.setCalls.length === 1 && cold.setCalls[0].map((entry) => entry.t).sort().join(',') === '1,2,3');
    if (phase === 'holdGet') held.finishRead();
    else held.finishWrite();
    held.persistNow();
    check('acknowledged history leaves only the newly queued entry in session storage',
      held.sessionBuffer.length === 1 && held.sessionBuffer[0].t === 3 && held.__histInFlight.length === 0);
  }

  {
    const ui = fs.readFileSync('extension/history.js', 'utf8');
    check('M16 the Activity Log normalizes a corrupt history value',
      /Array\.isArray\(raw\)\s*\?\s*raw\s*:\s*\[\]/.test(ui)
        && !/render\(\(x && x\.wardenone_history\) \|\| \[\]\)/.test(ui));
  }
// ---------------------------------------------------------------------------
// M26. Session-buffer recovery is asynchronous, and the block listener is live before it finishes.
// A cold start triggered by a block could queue an entry, schedule a flush, and complete the whole
// write-and-clear cycle while the recovery read was still in flight -- and that cycle ends by
// deleting the session key being read. The recovered entries then landed in memory after the write
// meant to persist them, and went at the next suspension.
// ---------------------------------------------------------------------------
{
  // Gate closed: nothing may drain.
  const held = runWriter([], { recoveryDone: false });
  check('M26 a flush before recovery does not write',
    held.setCalls.length === 0, 'wrote ' + held.setCalls.length + ' time(s)');
  check('M26 a flush before recovery does not drain the buffer',
    held.__histBuffer.length === 2, 'buffer had ' + held.__histBuffer.length);
  check('M26 a flush before recovery does not clear the write-ahead copy',
    held.sessionRemoved === 0);
  check('M26 the held flush leaves the writer unlocked for the retry',
    held.__histWriting === false);
  check('M26 the held flush re-arms rather than giving up',
    held.__histTimer !== null, 'no retry timer was set');

  // Gate open: the same call writes, so the gate is what held it and not something else.
  const open = runWriter([], { recoveryDone: true });
  check('M26 the same flush writes once recovery has settled',
    open.setCalls.length === 1 && open.setCalls[0].length === 2);

  // The gate must exist in the shipped worker, and must open on both the callback and a fallback:
  // a storage.session that never calls back must not silence history for the worker's lifetime.
  // Plain substring checks, not regexes. These assertions were first written as regex literals
  // inside a template literal, which ate every backslash -- \s* reached the file as s*, and the
  // resulting pattern was a syntax error rather than a weaker test. Substrings cannot lose an
  // escape they never had.
  check('M26 the worker gates the first drain on recovery',
    source.includes('if (!__histRecoveryDone) {'));
  check('M26 recovery opens the gate on the callback path',
    source.includes('markHistRecoveryDone();'));
  check('M26 the gate also opens if storage.session never answers',
    source.includes('setTimeout(markHistRecoveryDone, 3000)'));
  // Scoped to markHistRecoveryDone's own body. Checking the two substrings anywhere in the file
  // passed even with the drain deleted, because that same line also appears in the flush
  // completion path -- a substring test is only as good as the region it is asked about.
  const gateBody = source.slice(
    source.indexOf('function markHistRecoveryDone()'),
    source.indexOf('\n}', source.indexOf('function markHistRecoveryDone()')),
  );
  check('M26 opening the gate drains anything queued while it was shut',
    gateBody.includes('__histRecoveryDone = true;')
      && gateBody.includes('if (__histBuffer.length) scheduleHistoryFlush();'),
    'markHistRecoveryDone does not schedule the deferred drain');
  check('M26 recovery still prepends rather than overwriting',
    source.includes('__histBuffer = recovered.concat(__histBuffer)'));
}
}

if (failed) { console.error('\n' + failed + ' failed'); process.exit(1); }

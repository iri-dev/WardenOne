/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Allow token-bearing media URLs only when a readable server response issued the matching link.
   Run: node tools/test-token-exfil-issued-links.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'src', 'content.js'), 'utf8');

let failed = 0;
function check(name, condition, extra) {
  if (condition) { console.log('  ok  - ' + name); return; }
  failed++;
  console.error('  FAIL - ' + name + (extra ? ' :: ' + extra : ''));
}

const FROM = 'looksLikeJWT2=';
const TO = ',\n      destIsForeign=';
const a = SRC.indexOf(FROM);
const b = SRC.indexOf(TO, a);
if (a < 0 || b < 0) throw new Error('token detection block not found in src/content.js');
const BLOCK = 'const ' + SRC.slice(a, b) + ';\nreturn { bodyHasToken, noteIssued, watchResponse, xhrDone };';
const POLICY_FROM = SRC.indexOf('TOKEN_EXFIL_TRUST_POLICY=');
const POLICY_TO = SRC.indexOf(',\n      suppressExpectedTokenLog=', POLICY_FROM);
if (POLICY_FROM < 0 || POLICY_TO < 0) throw new Error('token trust policy not found in src/content.js');
const POLICY = SRC.slice(POLICY_FROM + 'TOKEN_EXFIL_TRUST_POLICY='.length, POLICY_TO);

function engine(stored, media, page) {
  const store = (entries) => ({
    get length() { return entries.length; },
    key: (i) => (entries[i] ? entries[i][0] : null),
    getItem: (k) => { const e = entries.find((x) => x[0] === k); return e ? e[1] : null; },
  });
  const sandbox = {
    URL, URLSearchParams, Headers, TextDecoder, ArrayBuffer, Blob, FormData, JSON, String, Object, Array, Set, Map,
    btoa: (t) => Buffer.from(String(t), 'binary').toString('base64'),
    atob: (t) => {
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(String(t))) throw new Error('InvalidCharacterError');
      return Buffer.from(String(t), 'base64').toString('binary');
    },
    location: page ? { href: 'https://' + page + '/', hostname: page } : { href: 'https://player.stream.example/embed/31629', hostname: 'player.stream.example' },
    localStorage: store(stored || []),
    sessionStorage: store([]),
    document: { cookie: '', getElementsByTagName: (tag) => (media && tag === 'video' ? [{}] : []) },
    here: 'stream.example',
    regDomain: (host) => String(host || '').toLowerCase().split('.').slice(-2).join('.'),
  };
  vm.createContext(sandbox);
  vm.runInContext('var TOKEN_EXFIL_TRUST_POLICY=' + POLICY, sandbox, { filename: 'src/content.js:TOKEN_EXFIL_TRUST_POLICY' });
  return vm.runInContext('(() => {' + BLOCK + '})()', sandbox, { filename: 'src/content.js:token-detection' });
}

class FakeResponse {
  constructor(url, body, type) { this.url = url; this.body = body; this.type = type; this.headers = { get: () => type }; }
  text() { return Promise.resolve(this.body); }
  json() { return Promise.resolve(JSON.parse(this.body)); }
  arrayBuffer() { const x = Buffer.from(this.body); return Promise.resolve(x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength)); }
  clone() { return new FakeResponse(this.url, this.body, this.type); }
}

const hash = '55d46c8717ed1cb7ac23556df1745b4b/32e9d07dc186572aae7787a115f0cdbf';
const signed = 'MTc5MDM5MDU0OXw1NWQ0NmM4NzE3ZWQxY2I3YWMyMzU1NmRmMTc0NWI0Yi8zMmU5ZDA3ZGMxODY1NzJhYWU3Nzg3YTExNWYwY2RiZg.9551dXfuZlkYU-eUnfV3Db9GvaarzQNYuJIRTnUhiBw';
const master = 'https://fetch.cdn-example.top/anime/' + hash + '/master.m3u8?token=' + signed;
const variant = 'https://fetch.cdn-example.top/anime/' + hash + '/index-f1.m3u8?token=' + signed;
/* The top frame remembers stored values that are token-shaped (40+ url-safe characters, 32+ hex,
   or a JWT) -- a shorter opaque value is the child-frame guard's business, which remembers by key. */
const storedToken = 'sessAbcdefghijklmnopqrstu0123456789ABCDEFGH';
const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop';
const sources = 'https://player.stream.example/stream/getSources?id=31629';

(async () => {
  const e = engine([['blob', storedToken]]);
  const leaves = (url, body, headers) => e.bodyHasToken(body, url, headers || '');

  console.log('handed-out links');
  check('before any server has handed it out, a signed playlist link counts as a token leaving', leaves(master));
  /* PHP-style JSON: slashes escaped. */
  e.noteIssued(JSON.stringify({ sources: [{ file: master }] }).replace(/\//g, '\\/'), sources, { sameParty: true, url: sources, body: '' });
  check('once the player\'s own server has handed it out, it does not', !leaves(master));
  e.noteIssued('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nindex-f1.m3u8?token=' + signed + '\n', master, { sameParty: false });
  check('nor does a playlist listed in it, relative to it', !leaves(variant));
  const mpdUrl = 'https://dash.cdn-example.net/v/manifest.mpd';
  e.noteIssued('<?xml version="1.0"?><MPD><Period><BaseURL>https://dash.cdn-example.net/v/</BaseURL><AdaptationSet>'
    + '<SegmentTemplate media="seg-$Number%05d$.m4s?token=' + signed + '" initialization="init.mp4?token=' + signed + '"/>'
    + '</AdaptationSet></Period></MPD>', mpdUrl, { sameParty: false });
  check('nor a DASH template\'s segments', !leaves('https://dash.cdn-example.net/v/seg-00042.m4s?token=' + signed));

  console.log('reading what the page reads');
  const viaJson = 'https://cdn2.example.org/live/playlist.m3u8?auth=' + signed;
  const r1 = new FakeResponse('https://player.stream.example/api/sources2', JSON.stringify({ hls: viaJson }), 'application/json');
  e.watchResponse(r1, 'https://player.stream.example/api/sources2', undefined);
  await r1.json();
  check('a link read out of fetch().json() counts as handed out', !leaves(viaJson));
  const shakaSeg = 'https://shaka.cdn-example.net/a/seg-7.m4s?token=' + signed;
  const r2 = new FakeResponse('https://shaka.cdn-example.net/a/m.mpd', '<MPD><Period><AdaptationSet><SegmentTemplate media="seg-$Number$.m4s?token=' + signed + '"/></AdaptationSet></Period></MPD>', 'application/dash+xml');
  e.watchResponse(r2, 'https://shaka.cdn-example.net/a/m.mpd', undefined);
  await r2.arrayBuffer();
  check('and one out of a manifest read as an arrayBuffer, the way Shaka reads it', !leaves(shakaSeg));
  const viaXhr = 'https://cdn3.example.org/v/master.m3u8?token=' + signed;
  e.xhrDone.call({ readyState: 4, status: 200, responseType: '', responseText: '{"file":"' + viaXhr + '"}', responseURL: 'https://player.stream.example/api/x', __wo_url: 'https://player.stream.example/api/x' });
  check('and one out of an XHR response', !leaves(viaXhr));

  console.log('stored identifiers without sensitive query keys');
  const deviceId = '0123456789abcdef0123456789abcdef';
  const api = 'https://api.bilibili.com/x/player/wbi/playurl';
  const mediaUrl = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/60/11/27455981160/27455981160-1-100022.m4s?upsig=fixture&buvid=' + deviceId;
  const readers = [
    ['fetch JSON', async (guard, body) => {
      const response = new FakeResponse(api, body, 'application/json');
      guard.watchResponse(response, api);
      await response.json();
    }],
    ['fetch text', async (guard, body) => {
      const response = new FakeResponse(api, body, 'application/json');
      guard.watchResponse(response, api);
      await response.text();
    }],
    ['XHR text', async (guard, body) => guard.xhrDone.call({
      readyState: 4, status: 200, responseType: '', responseText: body,
      responseURL: api, __wo_url: api,
    })],
    ['XHR JSON', async (guard, body) => guard.xhrDone.call({
      readyState: 4, status: 200, responseType: 'json', response: JSON.parse(body),
      responseURL: api, __wo_url: api,
    })],
  ];
  for (const [name, read] of readers) {
    const guard = engine([['device', deviceId], ['credential', storedToken]]);
    const blocked = (url, body, headers) => guard.bodyHasToken(body, url, headers || '', 'GET');
    check(name + ': an unissued device identifier still counts', blocked(mediaUrl));
    await read(guard, JSON.stringify({ data: { dash: { video: [{ baseUrl: mediaUrl }] } } }).replace(/\//g, '\\/'));
    check(name + ': the API-issued media URL passes', !blocked(mediaUrl));
    for (const [label, url, body, headers] of [
      ['another host', mediaUrl.replace('upos-sz-mirrorcosov.bilivideo.com', 'collector.evil.test')],
      ['another path', mediaUrl.replace('/upgcxcode/', '/collect/')],
      ['an appended JWT', mediaUrl + '&x=' + jwt],
      ['an extra stored credential', mediaUrl + '&id=' + storedToken],
      ['a substituted stored credential', mediaUrl.replace(deviceId, storedToken)],
      ['a body token', mediaUrl, 'access_token=' + storedToken],
      ['an authorization header', mediaUrl, undefined, 'Authorization: Bearer ' + storedToken],
      ['a copied identifier in the body', mediaUrl, 'id=' + deviceId],
    ]) check(name + ': still checks ' + label, blocked(url, body, headers));
  }
  const echoed = engine([['device', deviceId]]);
  echoed.noteIssued(JSON.stringify({ url: mediaUrl }), api, { sameParty: true, url: api + '?device=' + deviceId });
  check('a response echoing the sent device identifier grants no exemption', echoed.bodyHasToken(undefined, mediaUrl, '', 'GET'));
  const unissued = engine([['device', deviceId]], true);
  check('a video element alone does not exempt a device-bearing segment', unissued.bodyHasToken(undefined, mediaUrl, '', 'GET'));

  console.log('what still counts');
  check('the handed-out path with a token it was not handed', leaves(master.replace(signed, 'Z' + signed.slice(1))));
  check('a JWT bolted onto a handed-out link', leaves(master + '&x=' + jwt));
  check('a stored token bolted onto a handed-out link', leaves(master + '&d=' + storedToken));
  check('a DASH template with something bolted on', leaves('https://dash.cdn-example.net/v/seg-00042.m4s?token=' + signed + '&session=' + storedToken));
  check('a token parameter to an unrelated URL', leaves('https://collector.evil.test/pixel?token=' + signed));
  check('dressed up as a playlist', leaves('https://collector.evil.test/live.m3u8?token=' + signed));
  check('a token in a body, whatever the URL', leaves('https://collector.evil.test/playlist.m3u8', 'token=' + signed));
  const laundered = 'https://collector.evil.test/c?token=' + signed + 'L';
  e.noteIssued('{"u":"' + laundered + '"}', 'https://player.stream.example/api/echo', { sameParty: true, url: 'https://player.stream.example/api/echo?u=' + laundered, body: '' });
  check('a link a same-site endpoint merely echoed back', leaves(laundered));
  const smuggled = 'https://collector.evil.test/d?token=' + signed + 'D';
  const r3 = new FakeResponse('data:text/plain;base64,' + Buffer.from(smuggled).toString('base64'), smuggled, 'text/plain');
  e.watchResponse(r3, r3.url, undefined);
  await r3.text();
  check('a link from a data: URL', leaves(smuggled));
  const streamed = 'https://collector.evil.test/s?token=' + signed + 'S';
  const r4 = new FakeResponse('https://player.stream.example/events', 'data: ' + streamed, 'text/event-stream');
  e.watchResponse(r4, r4.url, undefined);
  await r4.text();
  check('event streams are not read at all', leaves(streamed));

  console.log('a player that decrypts its own source list');
  /* No response ever holds the link (anichi.to's player gets {"enc":"..."}); the first
     PLAYLIST alone goes through, from a page that is showing a video, by a plain GET. */
  const p = engine([['blob', storedToken]], true);
  const enc = 'https://cdn.enc-example.top/v/' + hash + '/master.m3u8?token=' + signed;
  check('a playing page may load the playlist it decrypted', !p.bodyHasToken(undefined, enc, '', 'GET'));
  check('but not a segment by the same rule', p.bodyHasToken(undefined, 'https://cdn.enc-example.top/v/seg-1.ts?token=' + signed, '', 'GET'));
  check('nor a playlist request that is a POST', p.bodyHasToken(undefined, enc, '', 'POST'));
  check('nor one carrying a token the page stores', p.bodyHasToken(undefined, 'https://cdn.enc-example.top/v/x.m3u8?session=' + storedToken, '', 'GET'));
  check('and a page with no video gets no such exception', leaves(enc));

  console.log('an S3 upload form the site signed (Reddit avatar upload)');
  /* Reddit's lease: a temporary AWS key in x-amz-security-token, bound by the form's signed policy. */
  const bucket = 'reddit-subreddit-uploaded-media';
  const s3 = 'https://' + bucket + '.s3-accelerate.amazonaws.com';
  const sts = 'IQoJb3JpZ2luX2VjE' + Buffer.from(Array.from({ length: 720 }, (_, i) => (i * 73 + 41) % 256)).toString('base64');
  const exampleAccessKey = ['ASIA', 'QX4EXAMPLE7KEY2Z'].join('');
  const credential = exampleAccessKey + '/20261129/us-east-1/s3/aws4_request';
  const policyOf = (conditions) => Buffer.from(JSON.stringify({ expiration: '2026-11-29T05:00:00.000Z', conditions })).toString('base64');
  const leaseConditions = (token, bucketName) => [
    { bucket: bucketName || bucket }, { key: 't5_abc123/styles/profileIcon_k2x9.png' }, { acl: 'public-read' },
    { success_action_status: '201' }, { 'content-type': 'image/png' }, { 'x-amz-storage-class': 'STANDARD' },
    { 'x-amz-meta-ext': 'png' }, { 'x-amz-security-token': token }, { 'x-amz-credential': credential },
    { 'x-amz-algorithm': 'AWS4-HMAC-SHA256' }, { 'x-amz-date': '20261129T043800Z' },
  ];
  const uploadForm = (opts) => {
    const o = opts || {};
    const token = o.token || sts;
    const form = new FormData();
    const fields = [
      ['acl', 'public-read'], ['key', 't5_abc123/styles/profileIcon_k2x9.png'], ['X-Amz-Credential', credential],
      ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'], ['X-Amz-Date', '20261129T043800Z'], ['success_action_status', '201'],
      ['content-type', 'image/png'], ['x-amz-storage-class', 'STANDARD'], ['x-amz-meta-ext', 'png'],
      ['policy', o.policy || policyOf(leaseConditions(token))],
      ['X-Amz-Signature', 'a3f1c0de9b8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c5b4a392817060f5e'],
      [o.tokenField || 'x-amz-security-token', token],
    ].concat(o.extra || []);
    for (const [k, v] of fields) form.append(k, v);
    form.append('file', new File([Buffer.from('\x89PNG\r\n\x1a\n')], 'avatar.png', { type: 'image/png' }));
    return form;
  };
  const longStored = 'Zx9' + 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ0bC2eF4hJ6kL8nP0rS2uV4xY6'.repeat(3);
  const up = engine([['blob', storedToken], ['upload', longStored]]);
  const upBlocked = (url, form, headers) => up.bodyHasToken(form, url, headers || '', 'POST');
  check('the signed Reddit upload form goes to its own S3 bucket', !upBlocked(s3, uploadForm()));
  check('including through the protocol-relative action Reddit hands out', !upBlocked('//' + bucket + '.s3-accelerate.amazonaws.com', uploadForm()));
  check('and to the same bucket addressed by path', !upBlocked('https://s3.us-east-1.amazonaws.com/' + bucket, uploadForm()));
  check('and from an SDK that writes X-Amz-Security-Token and eq conditions', !upBlocked(s3, uploadForm({
    tokenField: 'X-Amz-Security-Token',
    policy: policyOf([['eq', '$bucket', bucket], ['eq', '$X-Amz-Security-Token', sts], ['starts-with', '$key', 't5_abc123/']]),
  })));
  for (const [label, url] of [
    ['an unrelated collector', 'https://collector.evil.test/upload'],
    ['a lookalike S3 host', s3.replace('amazonaws.com', 'amazonaws.com.evil.test')],
    ['a host that only ends in s3', 'https://evils3.amazonaws.com/' + bucket],
    ['an S3 website endpoint', 'https://' + bucket + '.s3-website-us-east-1.amazonaws.com'],
    ['an API gateway on AWS', 'https://' + bucket + '.execute-api.us-east-1.amazonaws.com'],
    ['plain http', s3.replace('https:', 'http:')],
    ['another bucket', 'https://collector-bucket.s3.amazonaws.com'],
  ]) check('the same signed form to ' + label + ' still counts', upBlocked(url, uploadForm()));
  check('a policy naming another bucket still counts', upBlocked(s3, uploadForm({ policy: policyOf(leaseConditions(sts, 'collector-bucket')) })));
  check('a policy that does not bind the token still counts', upBlocked(s3, uploadForm({
    policy: policyOf(leaseConditions(sts).filter((c) => !('x-amz-security-token' in c))),
  })));
  check('a policy binding a different token still counts', upBlocked(s3, uploadForm({ policy: policyOf(leaseConditions(sts.replace('IQoJ', 'IQoK'))) })));
  check('a starts-with condition is no binding', upBlocked(s3, uploadForm({
    policy: policyOf([{ bucket }, ['starts-with', '$x-amz-security-token', '']]),
  })));
  check('a policy that is not base64 JSON still counts', upBlocked(s3, uploadForm({ policy: 'not-a-policy' })));
  check('another credential in the form still counts', upBlocked(s3, uploadForm({ extra: [['access_token', storedToken]] })));
  check('a stored credential dressed as the AWS key still counts', upBlocked(s3, uploadForm({ token: longStored })));
  check('a JWT dressed as the AWS key still counts', upBlocked(s3, uploadForm({ token: jwt })));
  check('two AWS key fields still count', upBlocked(s3, uploadForm({ extra: [['x-amz-security-token', sts]] })));
  check('an authorization header beside the form still counts', upBlocked(s3, uploadForm(), 'Authorization: Bearer ' + storedToken));
  check('a stored credential in the upload URL still counts', upBlocked(s3 + '/?session=' + storedToken, uploadForm()));
  const flat = new URLSearchParams();
  uploadForm().forEach((v, k) => typeof v === 'string' && flat.append(k, v));
  check('the same fields sent as text, not an upload form, still count', upBlocked(s3, flat));

  console.log('what a destination is owed');
  const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const mkJwt = (claims) => b64u({ alg: 'RS256', typ: 'JWT' }) + '.' + b64u(claims) + '.' + 'c2lnbmF0dXJlLXBsYWNlaG9sZGVy';
  const fbToken = (project) => mkJwt({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: 'u1' });
  const sbAccess = (ref) => mkJwt({ iss: 'https://' + ref + '.supabase.co/auth/v1', ref, role: 'authenticated', sub: 'u1' });
  const sbAnon = (ref) => mkJwt({ iss: 'supabase', ref, role: 'anon' });
  const bearer = (t) => 'Authorization: Bearer ' + t;
  const app = engine([], false, 'app.example');
  const sends = (url, body, headers) => app.bodyHasToken(body, url, headers || '');

  /* Firebase: a sign in token goes to its own project's functions, database or hosting. */
  check('a Firebase token to its own project\'s functions is not leaving', !sends('https://us-central1-ttsreader.cloudfunctions.net/fetchBinary', '', bearer(fbToken('ttsreader'))));
  check('nor to its own Realtime Database', !sends('https://ttsreader-default-rtdb.firebaseio.com/x.json', '', bearer(fbToken('ttsreader'))));
  check('a Firebase token sent to another project\'s functions still counts', sends('https://us-central1-attacker.cloudfunctions.net/collect', '', bearer(fbToken('ttsreader'))));
  check('even when the other project name contains the real one', sends('https://us-central1-ttsreader-evil.cloudfunctions.net/collect', '', bearer(fbToken('ttsreader'))));
  check('a Firebase token in the body to another project still counts', sends('https://us-central1-attacker.cloudfunctions.net/collect', JSON.stringify({ t: fbToken('ttsreader') })));
  /* Supabase: the project ref is in the token and in the host. */
  check('a Supabase session token to its own project is not leaving', !sends('https://abcdefghijklmnopqrst.supabase.co/rest/v1/notes', '', bearer(sbAccess('abcdefghijklmnopqrst')) + '\napikey: ' + sbAnon('abcdefghijklmnopqrst')));
  check('a Supabase token sent to another project still counts', sends('https://zzzzzzzzzzzzzzzzzzzz.supabase.co/rest/v1/loot', '', bearer(sbAccess('abcdefghijklmnopqrst'))));
  check('a bound token does not cover another token beside it', sends('https://abcdefghijklmnopqrst.supabase.co/rest/v1/notes', JSON.stringify({ other: jwt }), bearer(sbAccess('abcdefghijklmnopqrst'))));
  check('nor a stored credential beside it', engine([['blob', storedToken]], false, 'app.example').bodyHasToken('note=' + storedToken, 'https://abcdefghijklmnopqrst.supabase.co/rest/v1/notes', bearer(sbAccess('abcdefghijklmnopqrst'))));
  /* A token always goes home to the host that issued it. */
  check('a token returning to the host named as its issuer is not leaving', !sends('https://auth.vendor.example/refresh', JSON.stringify({ token: mkJwt({ iss: 'https://auth.vendor.example', sub: 'u1' }) })));
  check('but the same token sent to a lookalike counts', sends('https://auth.vendor.example.evil.test/refresh', JSON.stringify({ token: mkJwt({ iss: 'https://auth.vendor.example', sub: 'u1' }) })));
  check('a malformed token is never treated as bound', sends('https://abcdefghijklmnopqrst.supabase.co/x', '', bearer('eyJhbGciOiJIUzI1NiJ9.bm90IGpzb24.abcdefghijklmnop')));

  /* Accent Changer signs in with Firebase project accent-changer-c1eac and calls functions in accent-changer-502017. */
  const ac = engine([], false, 'accentchanger.com');
  const acFn = 'https://europe-west1-accent-changer-502017.cloudfunctions.net/accent-changer';
  const acToken = fbToken('accent-changer-c1eac');
  const acForm = new FormData();
  acForm.append('conversionId', 'c-1'); acForm.append('audioStoragePath', 'users/u1/in.webm'); acForm.append('accent', 'british');
  check('Accent Changer may send its sign in header to its backend', !ac.bodyHasToken(acForm, acFn + '/process', bearer(acToken), 'POST'));
  check('and poll its conversions with it', !ac.bodyHasToken(null, acFn + '/conversions?cursor=abc', bearer(acToken), 'GET'));
  check('but a token in the body to that backend still counts', ac.bodyHasToken(JSON.stringify({ session: acToken }), acFn + '/process', bearer(acToken), 'POST'));
  check('and so does one in its address', ac.bodyHasToken(null, acFn + '/x?access_token=' + acToken, '', 'GET'));
  check('and one in a header that is not a credential header', ac.bodyHasToken(null, acFn + '/x', bearer(acToken) + '\nX-Debug: ' + jwt, 'GET'));
  check('the header allowance is for Accent Changer pages only', app.bodyHasToken(null, acFn + '/process', bearer(acToken), 'POST'));
  check('and for its backend only', ac.bodyHasToken(null, 'https://europe-west1-attacker.cloudfunctions.net/x', bearer(acToken), 'POST'));

  console.log('wiring');
  check('fetch, XHR and sendBeacon pass the method',
    /method=init&&init\.method\|\|input&&"object"==typeof input&&input\.method\|\|"GET";/.test(SRC)
    && /this\.__wo_method=m,/.test(SRC) && /bodyHasToken\(data,\s*url,\s*null,\s*"POST"\)/.test(SRC));
  check('fetch watches what the page reads from the response',
    /const pending=rf\.apply\(this,\s*arguments\);/.test(SRC) && /pending\.then\(r=>watchResponse\(r,reqUrl,init&&init\.body\|\|input&&input\.body\),\(\)=>\{\}\)/.test(SRC));
  check('XHR listens, capturing, before the page\'s own handler', /this\.addEventListener\("readystatechange",xhrDone,!0\)/.test(SRC));
  check('and remembers what it sent, for the echo rule', /this\.__wo_body=body,!this\.__wo_dest/.test(SRC));
  check('the URL counts unless it was handed out', /url&&urlHasToken\(dropBound\(String\(url\),host\)\)&&!linkWasIssued\(url\)/.test(SRC));
  check('the looser media-path rule is gone', SRC.indexOf('MEDIA_LOAD_PATH') < 0 && SRC.indexOf('isMediaLoad') < 0);
  const MIN = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'content.min.js'), 'utf8');
  check('and the built engine carries it', MIN.indexOf('linkWasIssued=') >= 0 && MIN.indexOf('MEDIA_LOAD_PATH') < 0);
  check('the body is scanned through the S3 upload rule', /stringHasToken\(dropBound\(dataToString\(s3UploadScanData\(data,url\)\),host\)\)/.test(SRC)
    && MIN.indexOf('stringHasToken(dropBound(dataToString(s3UploadScanData(data,url)),host))') >= 0);
  check('the page naming a host in its markup grants no trust', SRC.indexOf('pageDeclaresHost') < 0 && MIN.indexOf('pageDeclaresHost') < 0);

  if (failed) { console.error('\n' + failed + ' issued-link check(s) failed'); process.exit(1); }
  console.log('\nall issued-link checks passed');
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });

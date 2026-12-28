/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* What a viewer sees and what Twitch gets asked, from opening a channel to the end of an ad break. Everything runs
   against the pretend Twitch in lib/twitch-sim.js, in virtual time.
   One test: node tools/test-twitch-breaks.js "part of its name"
   A third of them: node tools/test-twitch-breaks.js --part 1/3
   More random viewers than the usual ones: node tools/test-twitch-breaks.js --sessions 1000 1200 */
'use strict';

const assert = require('assert');
const sim = require('./lib/twitch-sim.js');
const { ENTRY, open } = sim;

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const seconds = (viewer) => viewer.stops.map((stop) => stop[1] / 1000);
const isAd = (text) => /stitched-ad|twitch-ad-quartile|twitch-maf-ad|Amazon\|/.test(text);

const helped = (viewer) => viewer.logs.filter((line) => line.includes('starting it again')).length;

/* Nothing that a break may do to a viewer, whatever covers it. */
function assertUnharmed(viewer) {
  assert.strictEqual(viewer.error, '', 'the player stopped with an error');
  assert.strictEqual(viewer.ads(), 0, 'an ad was shown');
  assert(!viewer.wentBack, 'the numbering went back, which leaves the player waiting for good');
  assert(!viewer.skipped, 'what the player needed next was gone from the list');
  assert.deepStrictEqual(viewer.gaps, [], 'a jump left a hole in the video');
  assert.deepStrictEqual(viewer.halves, [], 'cut short, but handed over as whole');
  assert(!helped(viewer), 'the player had to be started again');
  assert(!viewer.lists.some((list) => isAd(list.text)), 'the player was told of an ad');
  assert(viewer.speeds.every(([, speed]) => speed === 1 || speed === 1.05), 'played at an odd speed');
}

const videoRequests = (twitch) => twitch.log.filter((one) => one.host !== 'gql.twitch.tv' && one.host !== 'usher.ttvnw.net');
const questions = (twitch) => twitch.log.filter((one) => one.host === 'gql.twitch.tv');

/* ---- No ad in sight ---- */

test('without an ad the player gets what Twitch sends, asks for nothing more and is not a moment later', async () => {
  const seen = [];
  for (const enabled of [true, false]) {
    const { viewer, twitch } = open({}, { enabled });
    await viewer.watch(60);
    assert.strictEqual(viewer.stopped(), 0);
    assert.deepStrictEqual(viewer.states, []);
    seen.push({ lists: viewer.lists.map((list) => list.text), asked: twitch.log.map((one) => one.at + ' ' + one.url),
      shown: viewer.shown.map((one) => one.at + ' ' + one.label) });
  }
  const [on, off] = seen;
  assert.deepStrictEqual(on.asked, off.asked, 'the ad blocker asked Twitch for something nobody needed');
  assert.deepStrictEqual(on.shown, off.shown, 'the ad blocker changed when something is seen');
  const withoutPageAds = (text) => text.split('\n').filter((line) => !line.includes('twitch-maf-ad')).join('\n');
  assert.deepStrictEqual(on.lists, off.lists.map(withoutPageAds), 'a list without an ad was changed');
});

test('a list that Twitch sends without any ad line is handed on untouched', async () => {
  const { viewer, twitch } = open({}, {});
  const list = twitch.list.bind(twitch);
  twitch.list = (...args) => list(...args).split('\n').filter((line) => !line.includes('twitch-maf-ad')).join('\n');
  const given = [];
  const fetch = viewer.self.fetch;
  const native = twitch.fetch.bind(twitch);
  const answers = new Set();
  twitch.fetch = async (input, init) => { const response = await native(input, init); answers.add(response); return response; };
  viewer.self.fetch = async (input, init) => {
    const response = await fetch(input, init);
    if (String(input).includes('/playlist/')) given.push(response);
    return response;
  };
  await viewer.watch(20);
  assert(given.length > 5 && given.every((response) => answers.has(response)), 'an untouched list came as a copy');
});

test('everything that is not the live stream goes out and comes back as it is', async () => {
  const { viewer, twitch } = open({}, {});
  await viewer.watch(5);
  const asked = [];
  twitch.fetch = async (...args) => { const response = new Response('{}'); asked.push([...args, response]); return response; };
  const question = (operationName) => ({ method: 'POST', body: JSON.stringify([{ operationName, variables: {} }]) });
  for (const [url, init] of [['https://d2vi6trrdongqn.cloudfront.net/abc_somebody_1_2/chunked/index-dvr.m3u8'], ['https://production.assets.clips.twitchcdn.net/v2/media/abc/video-1080.mp4'],
    ['https://usher.ttvnw.net/vod/v2/123.m3u8?sig=s'], ['https://static-cdn.jtvnw.net/x.jpg', { cache: 'force-cache' }], ['https://spade.twitch.tv/track', { method: 'POST', body: 'data=1' }],
    ['https://gql.twitch.tv/gql', question('PlaybackAccessToken')], ['https://gql.twitch.tv/gql', question('VideoPlayerStatusOverlayChannel')]]) {
    const response = await viewer.self.fetch(url, init);
    const [input, sent, given] = asked.pop();
    assert(input === url && sent === init && given === response && !asked.length, 'touched ' + url);
  }
});

test('a request the player gives up ends at once, and a list Twitch refuses for good is not hidden from it', async () => {
  const { viewer, twitch, clock } = open({}, {});
  await viewer.watch(10);
  viewer.pause();
  await clock.run(3000);
  const controller = new AbortController();
  const count = twitch.log.length;
  const asked = viewer.self.fetch(viewer.variants.get('chunked'), { signal: controller.signal }).then(() => 'answered', (error) => error.name);
  controller.abort();
  await clock.run(100);
  assert.strictEqual(await asked, 'AbortError');
  assert(twitch.log.length <= count + 1, 'asked again for something nobody waits for');

  for (const how of [403, 404, 410]) {
    const refused = open({ faults: [{ from: 15000, to: 1e9, match: /playlist/, how, second: true }] }, {});
    await refused.viewer.watch(32);
    assert.strictEqual(refused.viewer.error, '#2000 lists', 'the player does not know that the stream is gone');
  }
});

/* ---- Telling an ad from the stream ---- */

const inside = (...names) => open({}, { runtime: sim.Viewer.looking(names) }).viewer.self.inside;

test('an ad is known by its number, its address or two signs together, never by one sign alone', () => {
  const { readPlaylist } = inside('readPlaylist');
  const when = 'START-DATE="2026-12-25T10:00:00.000Z"';
  const range = (kind) => '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-' + kind + '",' + when + ',DURATION=30.000';
  const source = (name) => '#EXT-X-DATERANGE:ID="source-1",CLASS="twitch-stream-source",' + when + ',END-ON-NEXT=YES,X-TV-TWITCH-STREAM-SOURCE="' + name + '"';
  const read = (title, address, ...lines) => readPlaylist(['#EXTM3U', '#EXT-X-MEDIA-SEQUENCE:5', '#EXT-X-TWITCH-LIVE-SEQUENCE:900', ...lines,
    '#EXT-X-PROGRAM-DATE-TIME:2026-12-25T10:00:04.000Z', '#EXTINF:2.000,' + title, address].join('\n'), 'https://a.playlist.ttvnw.net/v1/playlist/x.m3u8').entries[0];
  const live = 'https://video.abc.hls.ttvnw.net/v1/segment/x.ts';
  for (const entry of [read('Amazon|577720843099905092', live), read('live', live, source('Amazon|577720843099905092')), read('preroll', live, range('stitched-ad')),
    read('live', live, range('stitched-ad'), source('Amazon')), read('preroll', live, source('Amazon')), read('live', 'https://x.ttvnw.net/adsquared/1.ts'),
    read('live', 'https://x.ttvnw.net/v1/_404/preparing.ts'), read('live', 'https://x.ttvnw.net/processing/1.ts'), read('live', 'https://x.ttvnw.net/v1/stitched-ad-1.ts')]) {
    assert(entry.ad && entry.number === null, 'taken for the stream: ' + JSON.stringify(entry));
  }
  const cue = ['#EXT-X-CUE-OUT:30.000', '#EXT-X-DATERANGE:ID="splice-1",CLASS="scte35",' + when + ',SCTE35-OUT=0xFC30'];
  for (const entry of [read('live', live), read('', live), read('Rerun', live), read('live', live, range('stitched-ad')), read('live', live, range('ad-quartile')),
    read('live', live, source('live')), read('live', live, source('Rerun')), read('live', 'https://x.ttvnw.net/v1/segment/processing-1.ts'), read('live', live, '#EXT-X-DISCONTINUITY', ...cue)]) {
    assert(!entry.ad && entry.number === 900, 'taken for an ad: ' + JSON.stringify(entry));
  }
  assert.deepStrictEqual(read('live', live, '#EXT-X-DISCONTINUITY', ...cue).tags, cue, 'the broadcaster\'s own marks were lost');
});

test('another copy is taken in the same quality, or else in the nearest that is no larger', () => {
  const { sameRendition } = inside('sameRendition');
  const make = (name, height, fps, codecs) => ({ url: name, name, area: Math.round(height * height * 16 / 9), height, fps, codecs });
  const [source, small, slow, better, sound] = [make('chunked', 1080, 60, 'avc1.64002A,mp4a.40.2'), make('720p60', 720, 60, 'avc1.4D401F,mp4a.40.2'),
    make('1080p30', 1080, 30, 'avc1.64002A,mp4a.40.2'), make('1440p60', 1440, 60, 'hvc1.1.2.L150,mp4a.40.2'), make('audio_only', 0, 0, 'mp4a.40.2')];
  const other = make('1080p60', 1080, 60, 'hvc1.1.2.L123,mp4a.40.2');
  for (const [wanted, there, name, exact] of [[source, [small, other, slow, source], 'chunked', true], [source, [small, other, better], '1080p60', false], [source, [better, small, sound], '720p60', false],
    [small, [source, better, slow], null], [better, [source, small], 'chunked', false], [sound, [source, sound], 'audio_only', true], [source, [sound], null], [sound, [source], null]]) {
    const found = sameRendition(there, wanted);
    assert.deepStrictEqual(found && [found.variant.url, found.exact], name && [name, exact], wanted.name + ' from ' + there.map((one) => one.name));
  }
});

/* ---- An ad in the middle ---- */

test('a clean copy of the stream carries the picture through a break without a stop or a jump', async () => {
  const { viewer, twitch } = open({ breaks: [[20, 30]] }, {});
  await viewer.watch(19);
  assert.strictEqual(questions(twitch).length, 0, 'something was asked before there was an ad');
  await viewer.watch(60);
  assertUnharmed(viewer);
  assert.strictEqual(viewer.stopped(), 0);
  assert.deepStrictEqual(viewer.jumps(), []);
  assert.deepStrictEqual(viewer.states.map((state) => state[1]), ['blocked-clean', 'clear']);
  const own = [...twitch.sessions.values()].find((session) => session.kind === 'player').id;
  const last = videoRequests(twitch).slice(-6);
  assert(last.every((one) => one.url.includes('/' + own)), 'playback did not return to the stream Twitch gave the player');
  assert(!viewer.lists.some((list) => list.text.includes('cloudfront')), 'the recording was used without need');
});

test('the viewer\'s own login is the second choice, and stays with the page', async () => {
  const asked = [];
  const clean = open({ breaks: [[20, 30]] }, { signedIn: true });
  await clean.viewer.watch(70);
  assert.deepStrictEqual(clean.viewer.asked, [], 'the login was used although a signed out copy had no ad');

  const { viewer, twitch } = open({ breaks: [[20, 30]], spares: (kind) => { asked.push(kind); return 'ad'; }, own: () => 'clean' },
    { signedIn: true });
  await viewer.watch(80);
  assertUnharmed(viewer);
  assert.strictEqual(viewer.stopped(), 0);
  assert.deepStrictEqual(viewer.jumps(), []);
  assert(asked.length >= 1 && viewer.asked.length >= 1);
  assert(viewer.asked.every((kind) => ['site@android', 'picture-by-picture@web', 'autoplay@android'].includes(kind)),
    'asked for a kind of player the page does not answer for: ' + viewer.asked);
  for (const one of questions(twitch)) {
    assert.deepStrictEqual(Object.keys(one.headers).sort(), ['client-id', 'content-type'], 'a signed out question named the viewer');
    assert.strictEqual(one.credentials, 'omit');
  }
});

test('with only the recording clean there is one stop, nothing is missed, and the picture gets back to live', async () => {
  for (const from of [20, 23.4, 27.1]) for (const late of [0.1, 2.3]) {
    const { viewer } = open({ breaks: [[from, 30]], spares: () => 'ad', recording: { late } }, {});
    await viewer.watch(75);
    assertUnharmed(viewer);
    assert(viewer.stops.length === 1 && seconds(viewer)[0] <= 10.8, 'stops of ' + seconds(viewer) + ' s');
    assert.deepStrictEqual(viewer.jumps(), [], 'something was missed or shown twice');
    assert(viewer.behind() < 16, 'ended ' + viewer.behind().toFixed(1) + ' s behind');
    const after = viewer.behind();
    await viewer.watch(200);
    assert(viewer.behind() < 7, 'still ' + viewer.behind().toFixed(1) + ' s behind, from ' + after.toFixed(1));
    assert.strictEqual(viewer.speed, 1, 'went on faster than Twitch plays');
    assert.deepStrictEqual(viewer.jumps(), []);
    assert.strictEqual(viewer.stops.length, 1);
  }
});

test('when Twitch has nothing without the ad the picture waits, and goes on live right after it', async () => {
  const { viewer } = open({ breaks: [[20, 30]], spares: () => 'ad', recording: false }, {});
  await viewer.watch(45);
  assert.deepStrictEqual(viewer.states.map((state) => state[1]), ['blocked-clean', 'waiting'], 'the page was not told that the viewer waits');
  await viewer.watch(35);
  assertUnharmed(viewer);
  assert(viewer.stops.length === 1 && seconds(viewer)[0] < 32.5, 'waited ' + seconds(viewer) + ' s for an ad of 30');
  assert(viewer.behind() < 8, 'came back ' + viewer.behind().toFixed(1) + ' s behind');
  assert.strictEqual(viewer.states.at(-1)[1], 'clear');
});

test('a recording that cannot help is not used: refused, gone, or with the ad in it', async () => {
  for (const recording of [{ late: 0.5, refused: true }, { late: 0.5, gone: true }, { late: 0.5, ads: true }]) {
    const { viewer } = open({ breaks: [[20, 30]], spares: () => 'ad', recording }, {});
    await viewer.watch(80);
    assertUnharmed(viewer);
    assert(!viewer.lists.some((list) => list.text.includes('wo-part=')), 'played ' + JSON.stringify(recording));
    assert(viewer.behind() < 8);
  }
});

test('a copy in a much smaller picture is only used when nothing else is there', async () => {
  const sharp = open({ breaks: [[20, 30]], spares: (kind) => (kind === 'mobile_feed@android' ? 'low' : 'clean') }, {});
  await sharp.viewer.watch(80);
  assertUnharmed(sharp.viewer);
  const blurred = sharp.viewer.shown.filter((one) => one.label.endsWith('160p30')).length * ENTRY;
  assert(blurred <= 8, 'the picture was small for ' + blurred + ' s although a sharp copy was there');
  const low = open({ breaks: [[20, 30]], spares: () => 'low', recording: false }, {});
  await low.viewer.watch(80);
  assertUnharmed(low.viewer);
  assert.strictEqual(low.viewer.stopped(), 0, 'waited although a small picture was there');
});

test('two breaks after each other both stay covered', async () => {
  for (const spares of [() => 'clean', () => 'ad']) {
    const { viewer } = open({ breaks: [[20, 30], [70, 30]], spares }, {});
    await viewer.watch(150);
    assertUnharmed(viewer);
    assert.deepStrictEqual(viewer.jumps(), []);
    if (spares() === 'clean') assert.deepStrictEqual(viewer.stops, []);
    else assert(seconds(viewer).slice(1).every((stop) => stop < 1), 'the second break stopped it for ' + seconds(viewer)[1] + ' s again');
  }
  /* What is left over from the first stop carries a second one, so nothing is stopped just to have more in hand. */
  for (const second of [64, 68, 76]) {
    const { viewer } = open({ breaks: [[20, 30], [second, 30]], spares: () => 'ad' }, {});
    await viewer.watch(second + 50);
    assertUnharmed(viewer);
    assert.strictEqual(viewer.stops.length, 1, 'stops: ' + seconds(viewer));
  }
});

test('an ad that never ends is shown to the viewer in the end, without an error', async () => {
  const { viewer } = open({ breaks: [[20, 600]], spares: () => 'ad', recording: false }, {});
  await viewer.watch(255);
  assert.strictEqual(viewer.ads(), 0, 'gave up too early');
  await viewer.watch(40);
  assert.strictEqual(viewer.error, '');
  assert(viewer.ads() > 0, 'held a still picture for good');
  assert(!viewer.wentBack);
});

/* ---- An ad right at the start ---- */

test('opening a channel on an ad starts at once from a clean copy, and within seconds from the recording', async () => {
  const quick = open({ breaks: [[-4, 34]] }, {});
  await quick.viewer.watch(70);
  assertUnharmed(quick.viewer);
  assert(quick.viewer.startedAt < 1000, 'started after ' + quick.viewer.startedAt + ' ms');
  assert.strictEqual(quick.viewer.stopped(), 0);
  assert.deepStrictEqual(quick.viewer.jumps(), []);
  for (const age of [3601, 3604.7, 3608.2]) {
    const { viewer } = open({ age, breaks: [[-4, 34]], spares: () => 'ad', recording: { late: 1 } }, {});
    await viewer.watch(70);
    assertUnharmed(viewer);
    assert(viewer.startedAt < 5000, 'started after ' + viewer.startedAt + ' ms');
    assert.deepStrictEqual(viewer.jumps(), []);
    assert(viewer.behind() < 17, 'ended ' + viewer.behind().toFixed(1) + ' s behind');
  }
});

test('opening a channel gives a second round of copies the chance to answer before it takes the recording', async () => {
  const slow = { clean: [], ad: [] };
  for (const second of ['clean', 'ad']) for (const age of [3600, 3603.1, 3606.4, 3609.7]) {
    let asked = 0;
    const next = () => (asked++ ? second : 'ad');
    const { viewer } = open({ age, breaks: [[-4, 34]], spares: next, own: next, latency: 150, recording: { late: 0.5 } }, { signedIn: true });
    await viewer.watch(45);
    assertUnharmed(viewer);
    assert.strictEqual(viewer.stopped(), 0);
    assert.deepStrictEqual(viewer.jumps(), []);
    slow[second].push(viewer.startedAt);
    if (second === 'clean') assert(viewer.behind() < 9, 'took the recording, ' + viewer.behind().toFixed(1) + ' s behind');
  }
  assert(Math.max(...slow.clean, ...slow.ad) < 3500, 'started after ' + JSON.stringify(slow));
});

test('opening a channel with nothing clean starts when the ad is over', async () => {
  const { viewer } = open({ breaks: [[-4, 34]], spares: () => 'ad', recording: false }, {});
  await viewer.watch(60);
  assertUnharmed(viewer);
  assert(viewer.startedAt > 28000 && viewer.startedAt < 38000, 'started after ' + viewer.startedAt + ' ms');
  assert.strictEqual(viewer.stopped(), 0);
});

/* ---- The viewer does something in a break ---- */

test('pausing and changing the quality inside a break costs a moment, not the break', async () => {
  for (const spares of [() => 'clean', () => 'ad']) for (const what of ['pause', 'quality']) for (const at of [35, 38.3, 41.1]) {
    const { viewer } = open({ breaks: [[20, 60]], spares }, {});
    await viewer.watch(at);
    const before = viewer.shown.at(-1);
    if (what === 'pause') { viewer.pause(); await viewer.watch(5); viewer.play(); } else viewer.pick('720p60');
    const from = viewer.since();
    await viewer.watch(15);
    const next = viewer.shown.find((one) => one.at >= from && one !== before);
    assert(next && next.at - from < 1500, what + ' at ' + at + ' s: the picture came back after ' + (next && next.at - from) + ' ms');
    if (what === 'quality') assert(viewer.shown.at(-1).label.endsWith('720p60'), 'the new quality never came');
    await viewer.watch(45);
    assertUnharmed(viewer);
  }
});

test('the player changing the quality by itself inside a break costs nothing', async () => {
  const nothing = [() => 'ad', false];
  for (const way of [[() => 'clean', false], [() => 'ad', { late: 1 }], nothing]) for (const from of [20, -4]) for (const at of [33, 38.3]) {
    const { viewer } = open({ breaks: [[from, 50]], spares: way[0], recording: way[1] }, {});
    await viewer.watch(at);
    viewer.adapt('720p60');
    await viewer.watch(70);
    assertUnharmed(viewer);
    assert(viewer.shown.at(-1).label.endsWith('720p60'), 'the new quality never came');
    assert(viewer.jumps().every((jump) => way === nothing && jump[1] > 1), 'from ' + from + ' at ' + at + ': ' + JSON.stringify(viewer.jumps()));
    assert(viewer.stops.length <= (way[0]() === 'clean' ? 0 : 1), 'stops: ' + seconds(viewer));
  }
});

/* Recorded video comes in pieces of ten seconds. What is loaded of one in the old quality is played to its end. */
test('a change by itself while the recording plays does not wait for the same piece in the new quality', async () => {
  for (const map of [false, true]) for (const quality of ['chunked', '160p30']) {
    const { viewer, twitch } = open({ breaks: [[40, 60]], spares: () => 'ad', recording: { late: 1 }, map, link: 10 }, { quality: '720p60' });
    await viewer.watch(66);
    viewer.adapt(quality);
    const at = viewer.since();
    await viewer.watch(0.2);
    assert.strictEqual(viewer.quality, quality, 'the list of the new quality was held up');
    await viewer.watch(60);
    assertUnharmed(viewer);
    assert.strictEqual(viewer.stops.length, 1, 'stops: ' + seconds(viewer));
    assert.deepStrictEqual(viewer.jumps(), []);
    const piece = (one) => Number(/\/(\d+)\.ts$/.exec(one.url)[1]);
    const pieces = twitch.log.filter((one) => /cloudfront\.net\/broadcast\/.*\.ts$/.test(one.url) && !one.headers.range);
    const old = pieces.filter((one) => one.at < at).map(piece);
    assert(pieces.filter((one) => one.at >= at).every((one) => piece(one) > Math.max(...old)), 'a piece was downloaded twice');
    const turn = viewer.shown.findIndex((one) => one.label.endsWith(quality));
    assert(viewer.shown[turn].mark, 'the player was not told of the other picture size');
  }
});

/* The recording reaches the player out of memory. Taken at its word, "Auto" would then ask for more than fits through. */
test('on a slow connection "Auto" stays with what fits through while the recording plays', async () => {
  for (const link of [2, 5]) {
    const { viewer } = open({ breaks: [[40, 60]], spares: () => 'ad', recording: { late: 1 }, link }, { auto: true });
    await viewer.watch(130);
    assertUnharmed(viewer);
    const quality = (one) => one.label.split(' ').pop();
    const before = viewer.shown.filter((one) => one.at < 40000).pop();
    const inBreak = viewer.shown.filter((one) => one.at > 40000 && one.at < 100000);
    assert(inBreak.every((one) => quality(one) === quality(before)), 'the quality changed on ' + link + ' megabits');
    assert.strictEqual(viewer.stops.length, 1, link + ' megabits: ' + viewer.stops);
    assert(viewer.stopped() < 12, link + ' megabits: ' + viewer.stopped());
    assert.deepStrictEqual(viewer.jumps(), []);
  }
});

test('nobody waits for that on a quick connection, in the best quality or in one they picked', async () => {
  const wait = async (link, options, pick) => {
    const { viewer } = open({ breaks: [[40, 60]], spares: () => 'ad', recording: { late: 1 }, link }, options);
    await viewer.watch(5);
    if (pick) viewer.pick(pick);
    await viewer.watch(85);
    assertUnharmed(viewer);
    assert.strictEqual(viewer.stops.length, 1);
    return viewer.stopped();
  };
  const quick = await wait(60, { auto: true });
  assert(quick < 8, quick);
  const best = await wait(9, { auto: true });
  const slow = await wait(6, { auto: true });
  assert(best < 10 && best < slow, best + ' ' + slow);
  const picked = await wait(6, {}, '720p60');
  assert(picked < slow - 1, picked + ' ' + slow);
});

test('a quality change in an opening break does not count the broadcast twice', async () => {
  const { viewer } = open({ breaks: [[-4, 50]], spares: () => 'ad', recording: { late: 1 } }, {});
  await viewer.watch(20);
  viewer.pick('720p60');
  await viewer.watch(12);
  viewer.pick('chunked');
  await viewer.watch(90);
  assertUnharmed(viewer);
  const back = viewer.jumps().filter((jump) => jump[1] < -8);
  assert.deepStrictEqual(back, [], 'older video came back');
});

test('another channel or a closed player in the middle of a break leaves nothing behind', async () => {
  const nothing = { breaks: [[20, 60]], spares: () => 'ad', recording: false };
  const closed = open(nothing, {}).viewer;
  await closed.watch(35);
  closed.toWorker({ id: 1, funcName: 'delete', args: [] });
  await closed.watch(1);
  assert.strictEqual(closed.states.at(-1)[1], 'clear', 'the page still tells the viewer to wait');
  const asked = closed.twitch.log.length;
  await closed.watch(20);
  assert.strictEqual(closed.twitch.log.length, asked, 'went on looking for video nobody watches');

  const { viewer } = open(nothing, {});
  await viewer.watch(35);
  assert.strictEqual(viewer.states.at(-1)[1], 'waiting');
  viewer.twitch.breaks = [];
  viewer.channel = 'somebody_else';
  viewer.playing = false;
  const shown = viewer.shown.length;
  viewer.load();
  await viewer.watch(6);
  assert(viewer.shown.length > shown, 'the new channel does not play');
  assert.strictEqual(viewer.states.at(-1)[1], 'clear', 'the page still tells the viewer to wait');
  await viewer.watch(20);
  assertUnharmed(viewer);
});

test('the end of a stream reaches the player, inside a break too', async () => {
  const nothing = { breaks: [[20, 60]], spares: () => 'ad', recording: false };
  for (const [options, last, until] of [[{}, 1823, 56], [{ breaks: [[20, 60]] }, 1823, 56], [{ breaks: [[20, 20]] }, 1823, 56],
    [{ breaks: [[20, 60]], spares: () => 'ad' }, 1824, 70], [nothing, 1809, 56]]) {
    const { viewer, twitch } = open(Object.assign({ endsAt: 3600 + 50 }, options), {});
    await viewer.watch(90);
    assertUnharmed(viewer);
    assert(viewer.overAt < until * 1000, 'the player was told after ' + viewer.overAt + ' ms that the stream is over');
    assert.strictEqual(viewer.shown.at(-1).label, 'live ' + last + ' chunked');
    assert.notStrictEqual(viewer.states.length && viewer.states.at(-1)[1], 'waiting', 'the page still tells the viewer to wait');
    assert(twitch.log.at(-1).at <= viewer.overAt, 'went on asking after the end');
  }
});

/* ---- Trouble on the way ---- */

const faulty = (faults, options) => open(Object.assign({ breaks: [[20, 30]], faults }, options), {});

test('a connection that stands still is passed by, in a break and without one', async () => {
  for (const spares of [() => 'clean', () => 'ad']) {
    const { viewer, twitch } = faulty([8, 27, 34, 60].map((at) => ({ from: at * 1000, to: at * 1000 + 5000, match: /ttvnw|cloudfront/, how: 'stuck' })), { spares });
    await viewer.watch(90);
    assertUnharmed(viewer);
    const long = viewer.stops.filter((stop) => stop[0] < 20000 || stop[0] > 56000);
    assert.deepStrictEqual(long, [], 'stood still outside the break');
    assert(viewer.stops.length <= (spares() === 'clean' ? 0 : 1), 'stops: ' + seconds(viewer));
    const second = twitch.log.filter((one) => one.second);
    assert(second.length > 0 && second.every((one) => /\.(?:ttvnw|cloudfront)\.net$/.test(one.host) && one.credentials === 'include'),
      'the second connection is for video hosts only');
  }
});

test('without the extension\'s network rule everything still works over one connection', async () => {
  const { viewer } = faulty([{ from: 8000, to: 11000, match: /playlist/, how: 'stuck' }], { secondLine: false });
  await viewer.watch(80);
  assertUnharmed(viewer);
  assert(viewer.stopped() < 2, 'stood still for ' + viewer.stopped() + ' s');
});

test('an entry that stops half way is completed, not repeated', async () => {
  for (const map of [false, true]) {
    const { viewer } = faulty([{ from: 9000, to: 9500, match: /segment/, how: 'half' }, { from: 11000, to: 13200, match: /segment/, how: 'half' }], { map });
    await viewer.watch(60);
    assertUnharmed(viewer);
    assert.deepStrictEqual(viewer.jumps(), []);
    assert(viewer.stopped() < 1.5, 'stood still for ' + viewer.stopped() + ' s');
    assert.deepStrictEqual(viewer.heard.map((label) => label.replace('sound of ', '')).slice(0, 20), viewer.shown.map((one) => one.label).slice(0, 20));
  }
});

/* When asking for the rest fails once, the player must not get the first half as if that were all. */
test('an entry whose second half is refused at first still arrives whole', async () => {
  for (const back of [9600, 10500, 11700]) {
    const { viewer } = faulty([{ from: 7900, to: 8300, match: /segment/, how: 'half' }, { from: 8300, to: back, match: /segment/, how: 'fail', second: true }], { breaks: [] });
    await viewer.watch(50);
    assertUnharmed(viewer);
    assert.deepStrictEqual(viewer.jumps(), []);
    assert.deepStrictEqual(viewer.heard.map((label) => label.replace('sound of ', '')).slice(0, 20), viewer.shown.map((one) => one.label).slice(0, 20));
  }
});

/* The smallest quality needs 0.3 megabits. Each time is a while with less, then one with enough. */
test('a line that is too slow every now and then never leaves the picture standing for good', async () => {
  const times = [
    [[0.04, 14, 0.5, 9], [0.08, 17, 0.28, 4], [0.09, 21, 0.48, 8], [0.11, 10, 0.27, 12]],
    [[0.07, 27, 0.44, 6], [0.07, 22, 0.46, 8], [0.06, 27, 0.44, 14], [0.09, 13, 0.32, 11]],
    [[0.03, 21, 0.34, 15], [0.04, 25, 0.4, 15], [0.14, 21, 0.37, 11], [0.05, 18, 0.35, 7]],
    [[0.06, 11, 0.49, 14], [0.13, 23, 0.53, 4], [0.12, 26, 0.52, 9], [0.13, 25, 0.34, 11]]
  ];
  for (const breaks of [[], [[30, 45]]]) for (const line of times) {
    const { viewer, twitch } = open({ breaks, spares: () => 'ad', recording: breaks.length ? { late: 1 } : false, link: 5 }, { quality: '160p30' });
    await viewer.watch(12);
    for (const [slow, long, enough, rest] of line) {
      twitch.link = slow;
      await viewer.watch(long);
      twitch.link = enough;
      await viewer.watch(rest);
    }
    twitch.link = 5;
    await viewer.watch(20);
    assertUnharmed(viewer);
    assert(viewer.playing, 'stands still since ' + viewer.stoppedAt + ' ms');
    assert(viewer.behind() < 18, viewer.behind().toFixed(1) + ' s behind');
  }
});

/* Twitch's lists can lose entries too. Two holes close to each other with some video in front stop its player for good. */
function withTwoHoles() {
  const { viewer, twitch } = open({}, {});
  const list = twitch.list.bind(twitch);
  /* From then on only these entries: the list stands still, gets one more, then loses entries twice. */
  const stages = [[20, 0, 1807], [28, 0, 1808], [34, 1812, 1812], [40, 1815, Infinity]];
  twitch.list = (...args) => {
    const text = list(...args);
    const [, from, upTo] = stages.findLast(([at]) => viewer.since() >= at * 1000) || [0, 0, Infinity];
    const lines = text.split('\n');
    let number = Number(/MEDIA-SEQUENCE:(\d+)/.exec(text)[1]);
    const first = Math.max(number, from);
    const start = lines.findIndex((line) => line.startsWith('#EXT-X-PROGRAM-DATE-TIME'));
    const kept = lines.slice(0, start);
    for (const line of lines.slice(start)) {
      if (!line || (number >= from && number <= upTo)) kept.push(line);
      if (line && line[0] !== '#') number++;
    }
    return kept.join('\n').replace(/SEQUENCE:\d+/g, 'SEQUENCE:' + first);
  };
  return viewer;
}

test('a player that stands still with plenty of video is started again, and no other', async () => {
  const viewer = withTwoHoles();
  await viewer.watch(75);
  assert.strictEqual(helped(viewer), 1, 'started again ' + helped(viewer) + ' times');
  assert(viewer.playing && !viewer.error && viewer.behind() < 9, 'playing ' + viewer.playing + ' ' + viewer.error);

  const left = withTwoHoles();
  await left.watch(43.5);
  assert(!left.playing && !helped(left));
  left.toWorker({ id: 1, funcName: 'delete', args: [] });
  await left.watch(30);
  assert.strictEqual(helped(left), 0, 'the page had already thrown this player away');

  /* Nothing to play, nobody watching or no connection is no reason. */
  for (const [options, before] of [[{ breaks: [[20, 90]], recording: false, spares: () => 'ad' }], [{}, 'pause'], [{ faults: [{ from: 20000, to: 58000, match: /./, how: 'fail', second: true }] }],
    [{ link: 0.12 }]]) {
    const calm = open(options, options.link ? { quality: '160p30' } : {}).viewer;
    await calm.watch(19);
    if (before) calm[before]();
    await calm.watch(60);
    assert.strictEqual(helped(calm), 0, JSON.stringify(options));
  }
});

test('Twitch\'s own list hanging in a break does not hold up what covers the ad', async () => {
  for (const spares of [() => 'clean', () => 'ad']) {
    const { viewer } = faulty([{ from: 38000, to: 47000, match: /playlist\/player\d/, how: 'half', second: true }], { spares, breaks: [[20, 60]] });
    await viewer.watch(110);
    assertUnharmed(viewer);
    assert.deepStrictEqual(viewer.jumps(), []);
    assert(viewer.stops.length <= (spares() === 'clean' ? 0 : 1), 'stops: ' + seconds(viewer));
  }
});

test('waking up in a break ends near live, not at the oldest video there is', async () => {
  const { viewer } = open({ breaks: [[20, 60], [112, 15.4]], recording: false }, {});
  await viewer.watch(66);
  viewer.sleep(58);
  await viewer.watch(40);
  assertUnharmed(viewer);
  assert(viewer.behind() < 10.5, 'ended ' + viewer.behind().toFixed(1) + ' s behind');
  assert(viewer.jumps().length <= 1);
});

test('Twitch\'s other servers failing in a break leaves a still picture, never the ad', async () => {
  const { viewer } = faulty([{ from: 0, to: 45000, match: /gql|usher\.ttvnw\.net\/(?!api\/v2\/channel\/hls\/somebody\.m3u8\?supported_codecs=av1%2Ch264&sig)|cloudfront/, how: 503, second: true }]);
  await viewer.watch(80);
  assertUnharmed(viewer);
  assert(viewer.behind() < 9);
});

test('sleep and a lost connection end near live, with one jump forward', async () => {
  for (const trouble of ['sleep', 'offline']) for (const options of [{ breaks: [] }, {}, { spares: () => 'ad' }]) {
    const { viewer } = faulty(trouble === 'offline' ? [{ from: 34000, to: 62000, match: /./, how: 'fail', second: true }] : [], options);
    await viewer.watch(34);
    if (trouble === 'sleep') viewer.sleep(28);
    await viewer.watch(trouble === 'sleep' ? 40 : 68);
    assertUnharmed(viewer);
    const ahead = viewer.jumps().filter((jump) => jump[1] > 1);
    assert(ahead.length <= 1, trouble + ': jumps ' + JSON.stringify(ahead));
    assert(viewer.behind() < (options.spares ? 20 : 10.5), trouble + ': ' + viewer.behind().toFixed(1) + ' s behind');
  }
});

test('a change of quality by itself while the picture jumps past an ad does not step back', async () => {
  for (const [recording, from] of [[false, 51.3], [{ late: 1 }, 48]]) for (let at = from; at < from + 0.9; at += 0.2) {
    const { viewer } = open({ breaks: [[20, 30]], spares: () => 'ad', recording });
    await viewer.watch(at);
    viewer.adapt('720p60');
    await viewer.watch(40);
    assert(!viewer.wentBack, 'changed at ' + at.toFixed(1) + ' s, went back at ' + viewer.wentBack);
    assert(viewer.playing && !viewer.error && viewer.behind() < 14, 'ended ' + viewer.behind().toFixed(1) + ' s behind');
    assert.strictEqual(viewer.ads(), 0);
  }
});

test('a change of quality by itself in a break with a clean spare is not noticed', async () => {
  for (let at = 26; at < 28; at += 0.12) {
    const { viewer } = open({ breaks: [[20, 30]], spares: () => 'clean', latency: 60 });
    await viewer.watch(at);
    viewer.adapt('160p30');
    await viewer.watch(20);
    assert.deepStrictEqual([viewer.stops, viewer.jumps(), viewer.ads()], [[], [], 0], 'changed at ' + at.toFixed(2) + ' s');
  }
});

test('a pause while the lists fail does not start again from an old one', async () => {
  for (const breaks of [[], [[20, 60]]]) for (const how of [500, 'fail']) {
    const { viewer } = open({ breaks, spares: () => 'clean', faults: [{ from: 38000, to: 58000, match: /m3u8/, how, second: true }] });
    await viewer.watch(42);
    viewer.pause();
    await viewer.watch(9);
    viewer.play();
    await viewer.watch(20);
    assert(viewer.playing && !viewer.error, String(viewer.error));
    assert(viewer.behind() < 9, 'ended ' + viewer.behind().toFixed(1) + ' s behind');
  }
});

test('a change of quality by itself after a sleep does not lose the way back to live', async () => {
  for (const after of [0.1, 1]) {
    const { viewer } = open({ breaks: [[20, 60]] }, {});
    await viewer.watch(34);
    viewer.sleep(22);
    await viewer.watch(after);
    viewer.adapt('720p60');
    await viewer.watch(54);
    assertUnharmed(viewer);
    assert(viewer.behind() < 10.5, viewer.behind().toFixed(1) + ' s behind');
  }
});

test('a short dropout is made up for without a jump', async () => {
  const { viewer } = faulty([{ from: 30000, to: 37000, match: /./, how: 'fail', second: true }], { breaks: [] });
  await viewer.watch(60);
  assertUnharmed(viewer);
  assert.deepStrictEqual(viewer.jumps(), []);
  await viewer.watch(180);
  assert(viewer.behind() < 6.2 + 3.5, 'still ' + viewer.behind().toFixed(1) + ' s behind');
  assert.strictEqual(viewer.speed, 1);
});

/* Twitch's player waits for two more seconds of video after each stop, up to ten. */
test('on a live channel the wait after a stop does not grow, and nothing else is changed', async () => {
  const { viewer } = open({}, {});
  const heard = [];
  const told = viewer.told.bind(viewer);
  viewer.told = (message) => { if (message.funcName === 'updatePlayerConfiguration') heard.push(message); told(message); };
  const most = () => viewer.rules.minBufferCeilingSeconds;
  await viewer.watch(5);
  assert.strictEqual(most(), 4);
  const settings = () => ({ logLevel: 'warn', other: { kept: true }, bufferControl: { maxBufferSeconds: 30,
    normalLatency: { minBufferSeconds: 2, rebufferPenaltySeconds: 2, minBufferCeilingSeconds: 10 } } });
  viewer.toWorker({ id: 1, funcName: 'updatePlayerConfiguration', args: [settings()] });
  const own = settings();
  own.bufferControl.normalLatency.minBufferCeilingSeconds = 4;
  assert.deepStrictEqual(heard.at(-1).args, [own], 'something else in the settings changed');
  viewer.config(false);
  assert.strictEqual(most(), 10, 'switched off, the player keeps a setting that is not its own');
  viewer.config(true);
  assert.strictEqual(most(), 4);

  viewer.toWorker({ id: 2, funcName: 'load', args: ['https://usher.ttvnw.net/vod/v2/123.m3u8?sig=s'] });
  viewer.toWorker({ id: 2, funcName: 'updatePlayerConfiguration', args: [settings()] });
  assert.deepStrictEqual(heard.at(-1).args, [settings()], 'a video that is not live was touched');
});

/* ---- The switches ---- */

test('switched off, the worker only passes on what Twitch sends', async () => {
  const { viewer, twitch } = open({ breaks: [[20, 60]] }, { enabled: false });
  await viewer.watch(40);
  assert(viewer.ads() > 0 && !questions(twitch).length && !viewer.states.length);

  const during = open({ breaks: [[20, 60]], spares: () => 'ad' }, {});
  await during.viewer.watch(45);
  during.viewer.config(false);
  await during.viewer.watch(20);
  assert(during.viewer.ads() > 0, 'the ad blocker went on although it was switched off');
  assert.strictEqual(during.viewer.states.at(-1)[1], 'clear');
});

test('switched on in the middle of an ad, only what the player already had of it is still shown', async () => {
  const cleans = [[() => 'clean', { late: 1 }], [() => 'ad', { late: 1 }], [() => 'ad', false]];
  const ways = [
    { on: false, breaks: [[20, 60]], before: async (viewer) => { await viewer.watch(40); } },
    { on: false, breaks: [[-4, 60]], before: async (viewer) => { await viewer.watch(15); } },
    { on: true, breaks: [[20, 60]], before: async (viewer) => { await viewer.watch(33); viewer.config(false); await viewer.watch(14); } },
    { on: true, breaks: [[20, 30], [80, 60]], before: async (viewer) => { await viewer.watch(12); viewer.config(false); await viewer.watch(90); } }
  ];
  for (const [spares, recording] of cleans) for (const way of ways) {
    const { viewer } = open({ breaks: way.breaks, spares, recording }, { enabled: way.on });
    await way.before(viewer);
    const shown = viewer.ads();
    const inHand = Math.ceil(viewer.left / ENTRY);
    const from = viewer.since();
    const next = viewer.next;
    viewer.config(true);
    await viewer.watch(75);
    assert(viewer.ads() - shown <= inHand, 'it still showed ' + (viewer.ads() - shown) + ' ad entries with ' + inHand + ' in hand');
    assert(!viewer.wentBack && !viewer.error);
    assert(viewer.behind() < (recording && spares() === 'ad' ? 20 : 9.5), 'ended ' + viewer.behind().toFixed(1) + ' s behind');
    if (spares() === 'clean') assert.deepStrictEqual(viewer.stops.filter((stop) => stop[0] >= from), []);
    const back = viewer.lists.find((list) => list.at >= from && list.last >= next && list.text.includes('#EXTINF'));
    assert(back.text.includes('#EXT-X-DISCONTINUITY'), 'the player was not told that the ad stops here');
  }
});

test('before the settings arrive a list waits for them, and "off" means Twitch\'s own list', async () => {
  for (const enabled of [true, false]) {
    const { viewer, twitch } = open({ breaks: [[-4, 34]] }, { enabled: false, settingsHold: 2500 });
    await viewer.watch(0.8);
    assert.strictEqual(viewer.lists.length, 0, 'a list was answered before the settings said how');
    viewer.config(enabled);
    await viewer.watch(20);
    assert.strictEqual(viewer.ads() > 0, !enabled);
    assert.strictEqual(questions(twitch).length > 0, enabled);
  }
});

test('a page that had trouble decoding the recording does without it', async () => {
  const { viewer, twitch } = open({ breaks: [[20, 30]], spares: () => 'ad' }, { recordingAllowed: false });
  await viewer.watch(80);
  assertUnharmed(viewer);
  assert(!twitch.log.some((one) => /cloudfront/.test(one.host)));
});

/* ---- What Twitch is asked ---- */

test('a break with nothing clean does not turn into a flood of requests', async () => {
  const { viewer, twitch } = open({ breaks: [[20, 90]], spares: () => 'ad', own: () => 'ad', recording: false }, { signedIn: true });
  await viewer.watch(130);
  assertUnharmed(viewer);
  assert(twitch.tokens <= 40, twitch.tokens + ' tokens in one break of 90 s');
});

test('recorded video is let go of once the break is over, in every quality and channel', async () => {
  const runtime = sim.Viewer.looking(['parts', 'recordings']);
  const { viewer } = open({ breaks: [[20, 60]], spares: () => 'ad', recording: { late: 1 } }, { runtime });
  const { parts, recordings } = viewer.self.inside;
  let most = 0;
  const watch = async (time) => { for (let gone = 0; gone < time; gone += 2) { await viewer.watch(2); most = Math.max(most, parts.size); } };
  await watch(40);
  viewer.adapt('720p60');
  await watch(20);
  viewer.adapt('160p30');
  await watch(30);
  assert(most > 5 && most <= 30, 'kept ' + most + ' entries');
  await watch(70);
  assert.strictEqual(parts.size, 0, 'still there after the break: ' + parts.size);
  assert.strictEqual(recordings.size, 0);
});

test('copies are asked for in the formats this browser\'s player can play', async () => {
  const { viewer, twitch } = open({ breaks: [[20, 30]], spares: () => 'ad' }, {});
  await viewer.watch(50);
  const formats = twitch.log.filter((one) => one.host === 'usher.ttvnw.net').map((one) => [new URL(one.url).pathname.split('/')[1], new URL(one.url).searchParams.get('supported_codecs')]);
  assert(formats.some(([kind]) => kind === 'vod') && formats.filter(([kind]) => kind === 'api').length > 1);
  assert(formats.every(([, named]) => named === 'av1,h264'), JSON.stringify(formats));
});

test('signed out requests carry the channel and nothing of the viewer', async () => {
  const { viewer, twitch } = open({ breaks: [[20, 30]], spares: () => 'ad', own: () => 'ad' }, { signedIn: true });
  await viewer.watch(80);
  const own = /[?&]sig=s&token=%7B%22kind%22%3A%22player%22%7D$/;
  for (const one of twitch.log) {
    if (one.host === 'gql.twitch.tv') {
      assert.deepStrictEqual(Object.keys(JSON.parse(one.body)).sort(), ['query', 'variables']);
      assert(Object.keys(JSON.parse(one.body).variables).every((name) => ['login', 'playerType', 'platform'].includes(name)));
    } else if (!own.test(one.url) && !one.second && /usher|cloudfront/.test(one.host)) {
      assert.strictEqual(one.credentials, 'omit', one.url);
    }
    assert(!Object.keys(one.headers).some((name) => /authorization|device|integrity|session|cookie/i.test(name)), 'sent ' + JSON.stringify(one.headers));
  }
});

/* ---- The recording cut to entries ---- */

test('recorded entries hold their own picture and sound, in both formats and across the video clock\'s wrap', async () => {
  const wrap = 8589934592 / 90000;
  for (const options of [{ recording: { late: 0.5, moveSound: true } }, { map: true }, { base: Math.round(wrap - 3600 - 34), recording: { late: 0.5, moveSound: true } }]) {
    const { viewer } = open(Object.assign({ breaks: [[20, 40]], spares: () => 'ad' }, options), {});
    await viewer.watch(90);
    assertUnharmed(viewer);
    assert(viewer.lists.some((list) => list.text.includes('wo-part=')), 'the recording was not used');
    assert.deepStrictEqual(viewer.jumps(), []);
    assert.strictEqual(viewer.stops.length, 1);
    const heard = viewer.heard.map((label) => Number(/live (\d+)/.exec(label)[1]));
    assert.deepStrictEqual(heard, heard.map((_, index) => heard[0] + index), 'sound was lost, doubled or out of order');
  }
});

/* ---- Low Latency ---- */

test('Low Latency hints never announce an ad, and a break stays covered with them', async () => {
  for (const spares of [() => 'clean', () => 'ad']) {
    const { viewer } = open({ breaks: [[20, 30]], hints: true, spares }, { lowLatency: true });
    await viewer.watch(80);
    assertUnharmed(viewer);
    assert(viewer.lists.some((list) => list.text.includes('#EXT-X-TWITCH-PREFETCH:')), 'the hints were lost');
    const own = viewer.lists.filter((list) => /PREFETCH/.test(list.text) && /\/ad\//.test(list.text));
    assert.deepStrictEqual(own, []);
  }
});

/* ---- Random viewers: anything at any time ---- */

/* The ones that found something while this was written, and a few more. */
const SESSIONS = [24, 34, 40, 101, 262, 385, 574, 810, 931, 3, 17, 88, 140, 203, 316, 450];

async function randomViewer(seed) {
  const plan = sim.randomPlan(seed);
  const { viewer, twitch } = open(plan.twitch, Object.assign({ runtime: sim.Viewer.looking(['sessions', 'recordings', 'parts', 'pieceSources', 'tokenWaiters']) }, plan.viewer));
  const resets = [];
  for (const [what, value] of plan.steps) {
    if (viewer.error) break;
    if (what === 'watch') { await viewer.watch(value); continue; }
    viewer[what](value);
    if (what !== 'sleep' && what !== 'adapt') resets.push(viewer.since() / 1000);
  }
  const problems = [];
  const say = (wrong, text) => { if (wrong) problems.push(text); };
  const near = (jump) => resets.some((at) => Math.abs(jump[0] - at) < 12);
  const needless = plan.calm && plan.kinds === 'clean';
  say(viewer.ads(), 'ads: ' + viewer.ads());
  say(viewer.error, 'error ' + viewer.error);
  say(viewer.wentBack, 'the numbering went back');
  say(viewer.skipped, 'what the player needed next was gone from the list');
  say(viewer.halves.length, 'cut short: ' + viewer.halves.join());
  say(viewer.gaps.length, 'holes in the video: ' + viewer.gaps.join());
  say(helped(viewer), 'the player had to be started again');
  say(viewer.jumps().some((jump) => jump[1] < 1 && !near(jump)), 'something was shown twice');
  say(needless && viewer.stops.length, 'needless stops ' + seconds(viewer));
  say(needless && viewer.jumps().some((jump) => jump[1] > 1 && !near(jump)), 'needless jumps');
  const now = viewer.since() / 1000;
  const inBreak = plan.twitch.breaks.some(([from, dur]) => now > from && now < from + dur + 12);
  /* The picture goes back to live by itself from 15 seconds on, or 18 when it slipped, and later with a recording. */
  const recorded = plan.twitch.recording && !plan.twitch.recording.ads;
  if (!inBreak || plan.kinds !== 'ad' || recorded) {
    say(!viewer.shown.length || viewer.behind() > (plan.kinds === 'clean' || !recorded ? 18.5 : 21), 'far behind: ' + viewer.behind());
    say(viewer.stoppedAt !== undefined && viewer.since() - viewer.stoppedAt > 4000, 'stands still at the end');
  }
  say(viewer.speeds.some(([, speed]) => speed !== 1 && speed !== 1.05), 'odd speed');
  say(!inBreak && viewer.states.length && viewer.states.at(-1)[1] !== 'clear', 'the page still thinks there is an ad');
  say(twitch.tokens > 40 * Math.max(1, plan.twitch.breaks.filter(([from]) => from < now).length), 'asked for ' + twitch.tokens + ' tokens');
  const inside = viewer.self.inside;
  const held = new Set([...inside.parts.values()].map((part) => part.bytes && part.bytes.buffer)
    .concat([...inside.pieceSources.values()].flatMap((one) => [...one.source.loaded.values()].flatMap((piece) => piece.parts.map((part) => part.bytes.buffer)))));
  const bytes = [...held].reduce((sum, buffer) => sum + (buffer ? buffer.byteLength : 0), 0);
  say(bytes > 3e6 || inside.tokenWaiters.size || inside.sessions.some((one) => one.tracks.some((track) => track.items.size > 60)), 'keeps too much: ' + bytes);
  return problems;
}

test('viewers who pause, switch, sleep and lose their connection never see an ad or get stuck', async () => {
  for (const seed of SESSIONS) assert.deepStrictEqual(await randomViewer(seed), [], 'session ' + seed);
});

let finished = false;
process.on('exit', () => {
  if (finished) return;
  console.error('FAIL  a test waits for something that never comes');
  process.exitCode = 1;
});

(async () => {
  const at = process.argv.indexOf('--sessions');
  if (at > 0) {
    let bad = 0;
    for (let seed = Number(process.argv[at + 1]); seed <= Number(process.argv[at + 2]); seed++) {
      const problems = await randomViewer(seed);
      if (problems.length) { bad++; console.log('session ' + seed + ': ' + problems.join('; ')); }
    }
    console.log(bad + ' sessions with problems');
    finished = true;
    process.exit(bad ? 1 : 0);
  }
  const [part, parts] = process.argv[2] === '--part' ? process.argv[3].split('/').map(Number) : [1, 1];
  const only = process.argv[2] && process.argv[2] !== '--part' ? process.argv[2] : '';
  let failed = 0;
  let passed = 0;
  for (const item of tests.filter((one, index) => one.name.includes(only) && index % parts === part - 1)) {
    const began = Date.now();
    try {
      await item.fn();
      passed++;
      console.log('ok    ' + item.name + ' (' + (Date.now() - began) + ' ms)');
    } catch (error) {
      failed++;
      console.error('FAIL  ' + item.name + '\n      ' + String(error && error.message || error).split('\n').slice(0, 12).join('\n      '));
    }
  }
  console.log(passed + ' passed, ' + failed + ' failed');
  finished = true;
  if (failed) process.exit(1);
})();

/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* A pretend Twitch and a pretend viewer for the worker half of twitch-adblock.js. Time is virtual, so minutes of
   watching take milliseconds. The lists have the tags Twitch really sends, recorded on 25 December 2026. */
'use strict';

const fs = require('fs');
const path = require('path');

const ENTRY = 2;
const PIECE_ENTRIES = 5;
const COMES_OUT = 0.8;
const FLAG = '__woTwitchAdblock';
const VERSION = 'test';
const QUALITIES = { chunked: [1920, 1080, 60], '720p60': [1280, 720, 60], '160p30': [284, 160, 30] };
/* What a second of each takes to send, in millions of bits. */
const MEGABITS = { chunked: 6, '720p60': 3, '160p30': 0.3 };

/* ---- Time ---- */

class Clock {
  constructor(at) {
    this.now = at;
    this.timers = new Map();
    this.last = 0;
  }

  set(fn, ms, ...args) {
    this.timers.set(++this.last, { at: this.now + Math.max(0, Number(ms) || 0), fn: () => fn(...args), id: this.last });
    return this.last;
  }

  clear(id) { this.timers.delete(id); }

  pause(ms) { return new Promise((resolve) => this.set(resolve, ms)); }

  async settle() { for (let round = 0; round < 3; round++) await new Promise(setImmediate); }

  async run(ms) {
    const end = this.now + ms;
    for (;;) {
      await this.settle();
      let next = null;
      for (const timer of this.timers.values()) {
        if (timer.at <= end && (!next || timer.at < next.at || (timer.at === next.at && timer.id < next.id))) next = timer;
      }
      if (!next) break;
      this.now = Math.max(this.now, next.at);
      this.timers.delete(next.id);
      next.fn();
    }
    this.now = end;
    await this.settle();
  }
}

/* ---- Video: transport stream entries with real clocks in them, and a label to recognize them by ---- */

const TICKS = 90000;
const WRAP = 8589934592;

function packet(pid, start, payload) {
  const out = new Uint8Array(188).fill(0xff);
  out.set([0x47, (start ? 0x40 : 0) | (pid >> 8), pid & 0xff, 0x10]);
  out.set(payload.subarray(0, 184), 4);
  return out;
}

function frame(stream, ticks, text) {
  const t = ((Math.round(ticks) % WRAP) + WRAP) % WRAP;
  const head = [0, 0, 1, stream, 0, 0, 0x80, 0x80, 5, 0x21 | ((Math.floor(t / 1073741824) & 7) << 1),
    Math.floor(t / 4194304) & 255, ((Math.floor(t / 32768) & 127) << 1) | 1, Math.floor(t / 128) & 255, ((t & 127) << 1) | 1];
  return Uint8Array.from(head.concat(Array.from(Buffer.from(text + '\n'))));
}

const TABLE = packet(0, true, Uint8Array.from([0, 0, 0xb0, 13]));
const PROGRAM = packet(0x1000, true, Uint8Array.from([0, 2, 0xb0, 23]));

/* Packets a player skips. They make an entry as large as a real one where the size matters. */
const EMPTY = Buffer.alloc(188 * 2048, packet(0x1fff, false, new Uint8Array(0)));

function entryPackets(label, seconds, dur, size) {
  const packets = [TABLE, PROGRAM];
  const filler = size ? EMPTY.subarray(0, Math.round(size * 0.5 / dur / 188) * 188) : null;
  for (let at = 0; at < dur - 0.01; at += 0.5) {
    packets.push(packet(0x100, true, frame(0xe0, (seconds + at) * TICKS, label)));
    packets.push(packet(0x100, false, Uint8Array.from(Buffer.from('more picture\n'))));
    packets.push(packet(0x101, true, frame(0xc0, (seconds + at + 0.01) * TICKS, 'sound of ' + label)));
    if (filler) packets.push(filler);
  }
  return packets;
}

/* ---- The same as fragmented MP4, the way channels in newer formats send it ---- */

const MP4_TICKS = 15360;
const word = (value) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const ascii = (text) => Array.from(Buffer.from(text));

function box(type, ...parts) {
  const body = parts.flatMap((part) => Array.from(part));
  return word(body.length + 8).concat(ascii(type), body);
}

const mp4Track = (id, kind, scale) => box('trak', box('tkhd', [0, 0, 0, 7], word(0), word(0), word(id), word(0)),
  box('mdia', box('mdhd', [0, 0, 0, 0], word(0), word(0), word(scale), word(0)), box('hdlr', word(0), word(0), ascii(kind), word(0))));

const mp4Header = () => Uint8Array.from(box('ftyp', ascii('iso6')).concat(
  box('moov', mp4Track(1, 'soun', 48000), mp4Track(2, 'vide', MP4_TICKS))));

function mp4Part(id, ticks, key, text) {
  const traf = box('traf', box('tfhd', [0, 2, 0, 0], word(id)), box('tfdt', [0, 0, 0, 0], word(Math.round(ticks))),
    box('trun', [0, 0, 0, 4], word(1), word(key ? 0x2000000 : 0x1010000)));
  return box('moof', box('mfhd', word(0), word(1)), traf).concat(box('mdat', ascii(text + '\n')));
}

/* One keyframe and three more parts, each with its sound, and an event box in front. */
function mp4Entry(label, seconds, dur, size) {
  const out = [Uint8Array.from(box('emsg', ascii('note')))];
  for (let at = 0; at < dur - 0.01; at += 0.5) {
    out.push(Uint8Array.from(mp4Part(2, (seconds + at) * MP4_TICKS, at === 0, label).concat(mp4Part(1, (seconds + at) * 48000, false, 'sound of ' + label))));
    if (!size) continue;
    const filler = Buffer.alloc(Math.round(size * 0.5 / dur));
    filler.set(word(filler.length).concat(ascii('free')));
    out.push(filler);
  }
  return joinBytes(out);
}

const joinBytes = (chunks) => new Uint8Array(Buffer.concat(chunks));

/* The label on every frame, in order. A whole entry has two frames for each second. */
function framesIn(bytes, sound) {
  if (bytes[0] !== 0x47) {
    const texts = Array.from(Buffer.from(bytes).toString('latin1').matchAll(/mdat([^\n]+)\n/g), (match) => match[1]);
    return texts.filter((text) => text.startsWith('sound of ') === !!sound);
  }
  const found = [];
  const wanted = sound ? 0x101 : 0x100;
  for (let at = 0; at + 188 <= bytes.length; at += 188) {
    if (bytes[at] !== 0x47) throw new Error('not a transport stream');
    const pid = ((bytes[at + 1] & 0x1f) << 8) | bytes[at + 2];
    if (pid !== wanted || !(bytes[at + 1] & 0x40)) continue;
    found.push(Buffer.from(bytes.subarray(at + 18, at + 188)).toString('latin1').split('\n')[0]);
  }
  return found;
}

/* Every label in the picture, in order: what a viewer would see. */
const labelsIn = (bytes, sound) => framesIn(bytes, sound).filter((text, index, all) => text !== all[index - 1]);

/* ---- Twitch ---- */

class Twitch {
  /* breaks: [{ from, dur }] in seconds of the broadcast. spares: (kind, at) => 'clean' | 'ad' | 'low' | 'refused'.
     recording: false or { late, ads, gone }. login: 'none' or the same as spares for the viewer's own login.
     link: how many millions of bits the viewer's connection carries in a second, or 0 for any number. */
  constructor(clock, options) {
    Object.assign(this, {
      clock: clock, age: 3600, breaks: [], spares: () => 'clean', own: null, recording: { late: 0.5 }, latency: 40,
      hints: false, faults: [], secondLine: true, base: 1000, map: false, endsAt: Infinity, link: 0
    }, options);
    this.began = clock.now - this.age * 1000;
    this.sessions = new Map();
    this.log = [];
    this.tokens = 0;
  }

  aired() { return (this.clock.now - this.began) / 1000; }

  label(n, quality) { return 'live ' + n + ' ' + quality; }

  /* On a line with a speed the files are as large as the real ones. */
  sizeOf(label) { return this.link ? Math.round((MEGABITS[label.split(' ').pop()] || 3) * ENTRY * 1e6 / 8) : 0; }

  entry(label, seconds) {
    const size = this.sizeOf(label);
    return this.map ? mp4Entry(label, seconds, ENTRY, size) : joinBytes(entryPackets(label, seconds, ENTRY, size));
  }

  bytesOf(n, quality) { return this.entry(this.label(n, quality), this.base + n * ENTRY); }

  adBytes(id, k) { return this.entry('AD ' + id + ' ' + k, 5000 + k * ENTRY); }

  open(kind, how) {
    const id = kind.replace(/\W/g, '') + (this.sessions.size + 1);
    const at = this.aired();
    const holds = (one) => one.from + one.dur > at && (kind === 'player' ? true : one.from >= at);
    const session = { id: id, kind: kind, how: how, at: at, breaks: this.breaks.filter(holds) };
    if (how === 'ad') session.breaks = [{ from: at - 4, dur: 600, opening: true }];
    if (how === 'clean' || how === 'low') session.breaks = [];
    for (const one of session.breaks) if (one.from < at) Object.assign(one, { opening: true });
    this.sessions.set(id, session);
    return session;
  }

  master(session, only) {
    const lines = ['#EXTM3U', '#EXT-X-TWITCH-INFO:NODE="test"'];
    for (const name of Object.keys(QUALITIES)) {
      if (only && !only.includes(name)) continue;
      const [width, height, fps] = QUALITIES[name];
      lines.push('#EXT-X-MEDIA:TYPE=VIDEO,GROUP-ID="' + name + '",NAME="' + name + '",AUTOSELECT=YES,DEFAULT=YES',
        '#EXT-X-STREAM-INF:BANDWIDTH=' + width * height * 3 + ',RESOLUTION=' + width + 'x' + height +
        ',CODECS="avc1.64002A,mp4a.40.2",VIDEO="' + name + '",FRAME-RATE=' + fps + '.000',
        'https://list.abc.hls.ttvnw.net/v1/playlist/' + session.id + '-' + name + '.m3u8');
    }
    return lines.join('\n') + '\n';
  }

  /* What this session lists by now: the broadcast, with every break's advertising in place of what aired then. */
  timeline(session) {
    const now = Math.min(this.aired(), this.endsAt);
    const newest = Math.floor((now - COMES_OUT) / ENTRY) - 1;
    const out = [];
    let n = Math.max(0, Math.floor(Math.min(session.at, ...session.breaks.map((one) => one.from)) / ENTRY) - 16);
    session.breaks.forEach((one, index) => {
      const first = Math.floor(one.from / ENTRY);
      const count = Math.ceil(one.dur / ENTRY);
      if (!one.opening) while (n < first && n <= newest) out.push({ n: n++ });
      const outAt = one.opening ? 0 : (first + 1) * ENTRY + COMES_OUT;
      if (now < outAt) { n = Infinity; return; }
      for (let k = 0; k < count; k++) {
        if (now < (one.opening ? one.from : outAt) + Math.max(0, k - 2) * ENTRY) { n = Infinity; return; }
        out.push({ ad: 'b' + index + session.id, k: k, dur: Math.min(ENTRY, one.dur - k * ENTRY), whole: one.dur, opening: one.opening });
      }
      n = first + count;
    });
    while (n <= newest) out.push({ n: n++ });
    return out;
  }

  list(session, quality) {
    const all = this.timeline(session);
    const opening = all[0] && all[0].opening;
    const shown = opening && all.filter((entry) => entry.n !== undefined).length < 15 ? all : all.slice(-16);
    const skipped = all.length - shown.length;
    const start = (entry) => this.began + entry.n * ENTRY * 1000;
    const firstLive = shown.find((entry) => entry.n !== undefined);
    const elapsed = shown[0].n !== undefined ? shown[0].n * ENTRY : Math.floor((session.at - COMES_OUT) / ENTRY) * ENTRY;
    const lines = ['#EXTM3U', '#EXT-X-VERSION:' + (this.map ? 6 : 3), '#EXT-X-TARGETDURATION:6',
      '#EXT-X-MEDIA-SEQUENCE:' + (opening ? skipped : (all[0].n || 0) + skipped)];
    if (shown[0].n !== undefined) lines.push('#EXT-X-TWITCH-LIVE-SEQUENCE:' + shown[0].n);
    lines.push('#EXT-X-TWITCH-ELAPSED-SECS:' + elapsed + '.000', '#EXT-X-TWITCH-TOTAL-SECS:' + (elapsed + shown.length * ENTRY) + '.000',
      '#EXT-X-DATERANGE:ID="playlist-creation-1",CLASS="timestamp",START-DATE="2026-12-25T01:51:51.040Z",END-ON-NEXT=YES,X-SERVER-TIME="1.04"',
      '#EXT-X-DATERANGE:ID="source-1",CLASS="twitch-stream-source",START-DATE="2026-12-25T01:51:21.284Z",END-ON-NEXT=YES,X-TV-TWITCH-STREAM-SOURCE="live"',
      '#EXT-X-DATERANGE:ID="trigger-1",CLASS="twitch-trigger",START-DATE="2026-12-25T01:51:21.284Z",END-ON-NEXT=YES,X-TV-TWITCH-TRIGGER-URL="https://trigger.abc.hls.ttvnw.net/trigger/x"',
      '#EXT-X-DATERANGE:ID="maf-ad-1",CLASS="twitch-maf-ad",START-DATE="2026-12-25T02:03:41.284Z",PLANNED-DURATION=60.000,END-ON-NEXT=YES');
    let before = null;
    let clock = firstLive ? start(firstLive) - (shown.indexOf(firstLive)) * ENTRY * 1000 : this.clock.now - 8000;
    const mapLine = (url) => { if (this.map) lines.push('#EXT-X-MAP:URI="' + url + '"'); };
    shown.forEach((entry, index) => {
      const dur = entry.dur || ENTRY;
      const iso = new Date(clock).toISOString();
      if (entry.ad) {
        if (!before || before.ad !== entry.ad) {
          lines.push('#EXT-X-DATERANGE:ID="stitched-ad-' + entry.ad + '",CLASS="twitch-stitched-ad",START-DATE="' +
            new Date(clock - entry.k * ENTRY * 1000).toISOString() + '",DURATION=' + entry.whole.toFixed(3) +
            ',X-TV-TWITCH-AD-POD-LENGTH="1",X-TV-TWITCH-AD-ROLL-TYPE="' + (entry.opening ? 'PREROLL' : 'MIDROLL') + '"',
          '#EXT-X-DATERANGE:ID="source-2",CLASS="twitch-stream-source",START-DATE="' + iso +
            '",END-ON-NEXT=YES,X-TV-TWITCH-STREAM-SOURCE="Amazon|577720843099905092"',
          '#EXT-X-DATERANGE:ID="quartile-0",CLASS="twitch-ad-quartile",START-DATE="' + iso + '",DURATION=2.000,X-TV-TWITCH-AD-QUARTILE="0"',
          '#EXT-X-DISCONTINUITY');
        }
        lines.push('#EXT-X-PROGRAM-DATE-TIME:' + iso, '#EXTINF:' + dur.toFixed(3) + ',Amazon|577720843099905092',
          'https://video.abc.hls.ttvnw.net/v1/segment/' + session.id + '/ad/' + entry.ad + '/' + entry.k + '.ts');
      } else {
        if (before && before.ad) {
          lines.push('#EXT-X-DATERANGE:ID="source-3",CLASS="twitch-stream-source",START-DATE="' + iso +
            '",END-ON-NEXT=YES,X-TV-TWITCH-STREAM-SOURCE="live"', '#EXT-X-DISCONTINUITY', '#EXT-X-TWITCH-LIVE-SEQUENCE:' + entry.n);
        }
        if (!index || (before && before.ad)) mapLine('https://video.abc.hls.ttvnw.net/v1/header/' + session.id + '/' + quality + '.mp4');
        lines.push('#EXT-X-PROGRAM-DATE-TIME:' + iso, '#EXTINF:' + dur.toFixed(3) + ',live', this.address(session, entry.n, quality));
      }
      clock += dur * 1000;
      before = entry;
    });
    if (this.aired() > this.endsAt) return lines.concat('#EXT-X-ENDLIST').join('\n') + '\n';
    if (this.hints && before.n !== undefined) {
      for (const ahead of [1, 2]) lines.push('#EXT-X-TWITCH-PREFETCH:' + this.address(session, before.n + ahead, quality));
    }
    return lines.join('\n') + '\n';
  }

  address(session, n, quality) {
    return 'https://video.abc.hls.ttvnw.net/v1/segment/' + session.id + '/' + quality + '/' + n + '.ts';
  }

  recordedList(quality) {
    const ready = this.aired() - this.recording.late - COMES_OUT;
    const pieces = Math.floor(Math.min(ready, this.endsAt) / (ENTRY * PIECE_ENTRIES));
    const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:10', '#EXT-X-PLAYLIST-TYPE:EVENT', '#EXT-X-MEDIA-SEQUENCE:0'];
    if (this.recording.ads) lines.push('#EXT-X-DATERANGE:ID="stitched-ad-9",CLASS="twitch-stitched-ad",START-DATE="2026-12-25T01:58:37.797Z",DURATION=30');
    if (this.map) lines.push('#EXT-X-MAP:URI="init-0.mp4"');
    for (let k = 0; k < pieces; k++) lines.push('#EXTINF:10.000,', k + '.ts');
    return lines.join('\n') + '\n';
  }

  /* A recorded piece holds its five entries whole, except that some sound sits with the entry before its own. */
  recordedPiece(k, quality) {
    const inIt = Array.from({ length: PIECE_ENTRIES }, (_, i) => k * PIECE_ENTRIES + i);
    if (this.map) return joinBytes(inIt.map((n) => this.bytesOf(n, quality)));
    const packets = [];
    for (const n of inIt) packets.push(entryPackets(this.label(n, quality), this.base + n * ENTRY, ENTRY, this.sizeOf(quality)));
    if (this.recording.moveSound) for (let i = 1; i < packets.length; i++) packets[i - 1].push(packets[i].splice(4, 1)[0]);
    return joinBytes(packets.flat());
  }

  /* ---- What it answers ---- */

  answer(url, init) {
    const json = (value) => ({ status: 200, body: JSON.stringify(value) });
    if (url.hostname === 'gql.twitch.tv') {
      const asked = JSON.parse(init.body);
      const query = String(asked.query || '');
      if (/archiveVideo/.test(query)) {
        const on = this.recording && !this.recording.gone;
        return json({ data: { user: { stream: { archiveVideo: on ? { id: '77' } : null }, videos: { edges: on ? [{ node: {
          id: '77', status: 'RECORDING', playbackAccessToken: { value: 'vod', signature: 's' } } }] : [] } } } });
      }
      if (/streamPlaybackAccessToken/.test(query)) return json({ data: { streamPlaybackAccessToken: this.token(asked.variables, false) } });
      return json({ data: { asked: asked.operationName || null } });
    }
    if (url.hostname === 'usher.ttvnw.net') {
      if (url.pathname.startsWith('/vod/')) {
        return { status: this.recording.refused ? 403 : 200, body: this.master({ id: 'vod' }).replace(/https:\/\/list\.abc\.hls\.ttvnw\.net\/v1\/playlist\/vod-([^.\s]+)\.m3u8/g,
          'https://dexample.cloudfront.net/broadcast/$1/index-dvr.m3u8') };
      }
      const kind = JSON.parse(url.searchParams.get('token')).kind;
      const how = kind === 'player' ? '' : JSON.parse(url.searchParams.get('token')).how;
      if (how === 'refused') return { status: 403, body: '' };
      return { status: 200, body: this.master(this.open(kind, how), how === 'low' ? ['160p30'] : null) };
    }
    if (url.pathname.endsWith('.mp4')) return { status: 200, body: mp4Header() };
    const recorded = /^\/broadcast\/([^/]+)\/(?:(index-dvr\.m3u8)|(\d+)\.ts)$/.exec(url.pathname);
    if (recorded) return { status: 200, body: recorded[2] ? this.recordedList(recorded[1]) : this.recordedPiece(Number(recorded[3]), recorded[1]) };
    const list = /^\/v1\/playlist\/([^/]+)-(chunked|720p60|160p30)\.m3u8$/.exec(url.pathname);
    if (list) return { status: 200, body: this.list(this.sessions.get(list[1]), list[2]) };
    const ad = /^\/v1\/segment\/[^/]+\/ad\/([^/]+)\/(\d+)\.ts$/.exec(url.pathname);
    if (ad) return { status: 200, body: this.adBytes(ad[1], Number(ad[2])) };
    const entry = /^\/v1\/segment\/[^/]+\/([^/]+)\/(\d+)\.ts$/.exec(url.pathname);
    if (entry) return { status: 200, body: this.bytesOf(Number(entry[2]), entry[1]) };
    return { status: 404, body: '' };
  }

  /* Everything a viewer downloads at the same time shares one line, 16 KB at a time. */
  overLink(body, signal) {
    let at = 0;
    return new ReadableStream({
      pull: async (controller) => {
        const chunk = body.subarray(at, at + 16384);
        this.free = Math.max(this.free || 0, this.clock.now) + chunk.length * 8 / 1000 / this.link;
        await this.clock.pause(this.free - this.clock.now);
        if (signal && signal.aborted) return controller.error(new DOMException('The operation was aborted.', 'AbortError'));
        controller.enqueue(chunk.slice());
        if ((at += chunk.length) >= body.length) controller.close();
      }
    }, { highWaterMark: 0 });
  }

  token(variables, own) {
    this.tokens++;
    const kind = variables.playerType + '@' + variables.platform;
    const how = (own ? this.own : this.spares)(kind, this.aired());
    return how === 'none' ? null : { value: JSON.stringify({ kind: kind, how: how }), signature: 's' };
  }

  /* faults: [{ from, to, match, how, second }] with from and to in milliseconds since the start; how is 'stuck',
     'fail', a status, or 'half' for a body that stops in the middle. They only hit the first connection. */
  async fetch(input, init) {
    const address = typeof input === 'string' ? input : input.url;
    const options = Object.assign({}, typeof input === 'string' ? {} : { method: input.method, headers: input.headers }, init);
    const second = address.endsWith('#wo-second-line');
    const url = new URL(address.split('#')[0]);
    const at = this.clock.now;
    const since = at - this.startedAt;
    const headers = new Headers(options.headers || {});
    this.log.push({
      at: since, url: url.href, host: url.hostname, second: second, credentials: options.credentials || '', body: options.body || '',
      headers: Object.fromEntries(headers.entries())
    });
    const signal = options.signal;
    const gone = () => new DOMException('The operation was aborted.', 'AbortError');
    const wait = (ms) => new Promise((resolve, reject) => {
      if (signal && signal.aborted) return reject(gone());
      const timer = ms === Infinity ? 0 : this.clock.set(resolve, ms);
      if (signal) signal.addEventListener('abort', () => { this.clock.clear(timer); reject(gone()); }, { once: true });
    });
    const fault = this.faults.find((one) => since >= one.from && since < one.to && one.match.test(url.href) && (!second || one.second));
    if (second && !this.secondLine) { await wait(5); throw new TypeError('Failed to fetch'); }
    if (fault && fault.how === 'fail') { await wait(20); throw new TypeError('Failed to fetch'); }
    if (fault && fault.how === 'stuck') await wait(Math.max(0, fault.to - since));
    await wait(this.latency);
    if (fault && typeof fault.how === 'number') return new Response('', { status: fault.how });
    const answer = this.answer(url, options);
    let body = typeof answer.body === 'string' ? new TextEncoder().encode(answer.body) : answer.body;
    const values = { 'content-type': 'text/plain' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(headers.get('range') || '');
    let status = answer.status;
    if (range && status === 200) {
      const from = Number(range[1]);
      const to = range[2] ? Math.min(body.length - 1, Number(range[2])) : body.length - 1;
      values['content-range'] = 'bytes ' + from + '-' + to + '/' + body.length;
      body = body.subarray(from, to + 1);
      status = 206;
    }
    values['content-length'] = String(body.length);
    if (this.link && status < 300 && /\/\d+\.ts$/.test(url.pathname)) return new Response(this.overLink(body, signal), { status: status, headers: values });
    if (!(fault && fault.how === 'half')) return new Response(body, { status: status, headers: values });
    const half = body.subarray(0, Math.floor(body.length / 2));
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(half);
      if (signal) signal.addEventListener('abort', () => { try { controller.error(gone()); } catch (_) {} }, { once: true });
    } }), { status: status, headers: values });
  }
}

/* ---- The viewer: a player that behaves as Twitch's own does ---- */

/* What Twitch's page tells its player about waiting for video. */
const SETTINGS = { logLevel: 'warn', bufferControl: {
  liveCatchUpSpeedUpEnabled: true, maxBufferSeconds: 30,
  lowLatency: { minBufferSeconds: 1, rebufferPenaltySeconds: 1, minBufferCeilingSeconds: 6 },
  normalLatency: { minBufferSeconds: 2, rebufferPenaltySeconds: 2, minBufferCeilingSeconds: 10 }
} };

class Viewer {
  constructor(clock, twitch, options) {
    Object.assign(this, { clock: clock, twitch: twitch, quality: 'chunked', channel: 'somebody', enabled: true, signedIn: false,
      settingsHold: null, recordingAllowed: true, lowLatency: false, auto: false }, options);
    if (this.auto) this.quality = '160p30';
    this.measured = [];
    this.states = [];
    this.logs = [];
    this.shown = [];
    this.stops = [];
    this.speeds = [];
    this.lists = [];
    this.heard = [];
    this.halves = [];
    this.gaps = [];
    this.asked = [];
    this.error = '';
    this.left = 0;
    this.speed = 1;
    this.playing = false;
    this.starting = true;
    this.run = 0;
    this.dry = 0;
    this.buffer = [];
    twitch.startedAt = clock.now;
    this.startWorker();
    this.call('create', [{ mseSupported: true }, SETTINGS]);
    this.call('updatePlayerConfiguration', [SETTINGS]);
  }

  since() { return this.clock.now - this.twitch.startedAt; }

  startWorker() {
    const heard = [];
    const viewer = this;
    const clock = this.clock;
    const self = {
      fetch: (input, init) => this.twitch.fetch(input, init),
      postMessage: (message) => clock.set(() => viewer.fromWorker(message), 0),
      addEventListener: (type, fn) => { if (type === 'message') heard.push(fn); }
    };
    const FakeDate = class extends Date {
      constructor(...args) { if (args.length) super(...args); else super(clock.now); }
      static now() { return clock.now; }
    };
    const runtime = new Function('self', 'setTimeout', 'clearTimeout', 'Date', 'return (' + (this.runtime || Viewer.runtime) + ')')(self,
      (...args) => clock.set(...args), (id) => clock.clear(id), FakeDate);
    this.self = self;
    this.toWorker = (message) => {
      let stopped = false;
      for (const fn of heard) if (!stopped) fn({ data: message, stopImmediatePropagation() { stopped = true; } });
      if (!stopped) this.told(message);
    };
    self.dispatchEvent = (event) => this.toWorker(event.data);
    runtime(VERSION, this.enabled, null, this.settingsHold, this.recordingAllowed, 'query { streamPlaybackAccessToken }', true);
  }

  fromWorker(message) {
    if (!message) return;
    if (message[FLAG] !== VERSION) {
      if (message.arg && message.arg.name === 'setPlaybackRate') this.setSpeed(message.arg.arg);
      return;
    }
    if (message.type === 'ad-state') this.states.push([this.since(), message.state + (message.soon ? ' soon' : '')]);
    if (message.type === 'log') this.logs.push((this.since() / 1000).toFixed(2) + ' ' + message.m);
    if (message.type === 'token') {
      this.asked.push(message.playerType + '@' + message.platform);
      const token = this.signedIn ? this.twitch.token(message, true) : null;
      this.clock.set(() => this.toWorker({ [FLAG]: VERSION, type: 'token', id: message.id, signedIn: this.signedIn, token: token }), 80);
    }
  }

  setSpeed(speed) {
    if (speed !== this.speed) this.speeds.push([this.since(), speed]);
    this.speed = speed;
  }

  config(enabled, recording) {
    this.toWorker({ [FLAG]: VERSION, type: 'config', enabled: enabled, recording: recording !== false });
  }

  call(name, args) { this.toWorker(structuredClone({ id: 1, funcName: name, args: args || [] })); }

  /* What reaches the player itself, after everybody in front of it. */
  told(message) {
    if (message.id !== 1) return;
    const settings = (message.args || []).find((one) => one && one.bufferControl);
    if (settings) this.rules = settings.bufferControl.normalLatency;
    if (message.funcName === 'pause' && this.variants) {
      this.run++;
      this.paused = true;
      this.left = 0;
      this.buffer = [];
      this.playing = false;
      this.order('pause');
    }
    if (message.funcName === 'play' && this.paused) {
      this.paused = false;
      this.begin();
    }
    if (message.funcName === 'delete') {
      this.run++;
      this.paused = true;
      this.playing = false;
    }
  }

  /* What it tells the page to do with the picture. */
  order(name) { this.self.postMessage({ id: 1, type: 5, arg: { name: name } }); }

  masterUrl() {
    return 'https://usher.ttvnw.net/api/v2/channel/hls/' + this.channel + '.m3u8?supported_codecs=av1%2Ch264&sig=s&token=' + encodeURIComponent(JSON.stringify({ kind: 'player' }));
  }

  /* The player tells the page to play at its own speed whenever it starts. */
  async load() {
    this.call('load', [this.masterUrl()]);
    this.self.postMessage({ id: 1, arg: { name: 'setPlaybackRate', arg: 1 } });
    if (this.auto) this.call('setAutoQualityMode', [true]);
    const response = await this.self.fetch(this.masterUrl(), {});
    if (!response.ok) return this.stop('master');
    this.variants = new Map((await response.text()).split('\n').filter((line) => line.startsWith('https://'))
      .map((line) => [/-([^-]+)\.m3u8$/.exec(line)[1], line]));
    this.begin();
  }

  begin() {
    this.run++;
    this.left = 0;
    this.next = this.last = null;
    this.buffer = [];
    this.entries = [];
    this.failures = 0;
    this.starting = true;
    this.loading = false;
    this.going = '';
    this.fed = null;
    this.order('pause');
    this.poll(this.run);
  }

  pause() { this.call('pause'); }

  play() { this.call('play'); }

  /* The player itself goes to another quality, on "Auto". It goes on with the old one until it has a list of the new
     one, and what it has in hand stays. */
  async adapt(quality) {
    if (quality === (this.going || this.quality)) return;
    /* A quality that was picked stays, until they choose "Auto" again. */
    if (this.fixed) this.call('setAutoQualityMode', [true]);
    this.fixed = false;
    const run = this.run;
    this.going = quality;
    let text = '';
    try {
      const response = await this.self.fetch(this.variants.get(quality), {});
      if (response.ok) text = await response.text();
    } catch (_) {}
    if (run !== this.run || this.going !== quality) return;
    this.going = '';
    if (!text) return;
    this.quality = quality;
    this.wentAt = this.clock.now;
    this.take(text);
    this.feed(run);
  }

  /* It takes the best quality that fits, going by how fast the last entries came. */
  choose(label, ms) {
    this.measured = this.measured.concat({ bits: ENTRY * (MEGABITS[label.split(' ').pop()] || 1), ms: Math.max(1, ms) }).slice(-4);
    const speed = this.measured.reduce((sum, one) => sum + one.bits, 0) / this.measured.reduce((sum, one) => sum + one.ms, 0) * 1000;
    this.adapt(Object.keys(QUALITIES).find((name) => MEGABITS[name] <= speed * 0.8) || '160p30');
  }

  pick(quality) {
    this.quality = quality;
    this.fixed = true;
    this.call('setQuality', [{ name: quality }]);
    this.playing = false;
    this.begin();
  }

  stop(why) { this.error = this.error || why; this.run++; }

  async poll(run) {
    while (run === this.run) {
      const at = this.clock.now;
      const quality = this.quality;
      let text = '';
      try {
        const response = await this.self.fetch(this.variants.get(quality), {});
        if (response.ok) text = await response.text();
      } catch (_) {}
      if (run !== this.run) return;
      /* It went to another quality in the meantime, and has read that one's list by now. */
      if (quality !== this.quality) {
        await this.clock.pause(Math.max(50, this.wentAt + 2000 - this.clock.now));
        continue;
      }
      if (!text) {
        if (++this.failures >= 3) return this.stop('#2000 lists');
        await this.clock.pause(1000);
        continue;
      }
      this.failures = 0;
      this.take(text);
      this.feed(run);
      if (this.ended) return this.finish();
      const pace = text.includes('#EXTINF') ? (this.lowLatency ? 1000 : 2000) : 1000;
      await this.clock.pause(Math.max(50, at + pace - this.clock.now));
    }
  }

  take(text) {
    const sequence = Number((/#EXT-X-MEDIA-SEQUENCE:(\d+)/.exec(text) || [])[1]);
    const entries = [];
    let mark = false;
    for (const line of text.split('\n')) {
      if (line === '#EXT-X-DISCONTINUITY') mark = true;
      else if (line && line[0] !== '#') { entries.push({ number: sequence + entries.length, url: line, mark: mark }); mark = false; }
    }
    this.lists.push({ at: this.since(), text: text, first: sequence, last: sequence + entries.length - 1 });
    this.ended = text.includes('#EXT-X-ENDLIST');
    /* The real player takes this for the end of the broadcast once it has had any video, and never asks again. */
    if (!entries.length) {
      if (this.next !== null) this.stop('an empty list in the middle of playing');
      return;
    }
    if (this.next === null) this.next = Math.max(sequence, entries[entries.length - 1].number - 1);
    if (entries[entries.length - 1].number < this.next - 1) this.wentBack = this.wentBack || this.since();
    this.entries = entries;
  }

  async feed(run) {
    if (this.loading) return;
    this.loading = true;
    while (run === this.run) {
      /* What it wanted has gone from the list ("Outside live window"), so it goes on with the oldest there is. */
      if (this.entries.length && this.entries[0].number > this.next) {
        this.skipped = (this.skipped || 0) + this.entries[0].number - this.next;
        this.next = this.entries[0].number;
      }
      const entry = this.entries.find((one) => one.number === this.next);
      if (!entry) break;
      const asked = this.clock.now;
      let bytes = null;
      for (let attempt = 0; attempt < 4 && !bytes && run === this.run; attempt++) {
        try {
          const response = await this.self.fetch(entry.url, {});
          if (response.ok) bytes = new Uint8Array(await response.arrayBuffer());
        } catch (_) {}
        if (!bytes) await this.clock.pause(500);
      }
      if (run !== this.run) return;
      if (!bytes) return this.stop('#2000 entry');
      const joined = entry.mark && entry.number === this.last + 1;
      this.last = entry.number;
      this.next = entry.number + 1;
      labelsIn(bytes).forEach((label, index) => this.keep(label, joined && !index));
      if (framesIn(bytes).length < ENTRY * 2) this.halves.push(labelsIn(bytes)[0]);
      if (this.auto) this.choose(labelsIn(bytes)[0], this.clock.now - asked);
      this.heard.push(...labelsIn(bytes, true));
      this.left = this.pieces()[0];
    }
    if (run === this.run) this.loading = false;
  }

  /* The real player joins a new stretch on when it is marked and has the number after the last entry. Anything else
     goes to its own place in time, marked or not, so video that was skipped leaves a gap. */
  keep(label, joined) {
    const number = Number((/^live (\d+)/.exec(label) || [])[1]);
    const gap = !joined && this.fed !== null && number > this.fed + 1;
    if (gap) this.gaps.push(this.since());
    this.buffer.push({ label: label, left: ENTRY, mark: joined, gap: gap });
    if (number >= 0) this.fed = number;
  }

  /* Seconds it can play before the first gap, and what every gap is followed by. */
  pieces() {
    const found = [0];
    for (const item of this.buffer) {
      if (item.gap) found.push(0);
      found[found.length - 1] += item.left;
    }
    return found;
  }

  /* After every stop it waits for more video than the time before. */
  wanted() {
    if (this.starting || !this.dry) return ENTRY * 2;
    return Math.min(this.rules.minBufferCeilingSeconds, this.rules.minBufferSeconds + this.rules.rebufferPenaltySeconds * this.dry);
  }

  /* In front of a gap only the piece after it counts, so two gaps close to each other can stop it for good. Less than
     a tenth of a second in front does not count as video. */
  ready() {
    const pieces = this.pieces();
    if (pieces.length > 1 && pieces[0] <= 0.1) pieces.shift();
    return pieces[pieces.length > 1 ? 1 : 0] >= this.wanted() - 0.01;
  }

  /* The last entry was shown and the player was told that no more will come. */
  finish() {
    if (this.overAt || this.left > 0.01 || this.loading || this.entries.some((entry) => entry.number >= this.next)) return;
    this.overAt = this.since();
    this.playing = false;
    this.stoppedAt = undefined;
  }

  /* One tenth of a second of watching. */
  tick() {
    if (this.paused || this.error || this.overAt) return;
    if (!this.playing) {
      if (this.ready()) {
        const gap = this.buffer.findIndex((item) => item.gap);
        if (gap >= 0 && this.pieces()[0] <= 0.1) {
          this.buffer.splice(0, gap);
          this.buffer[0].gap = false;
        }
        this.playing = true;
        this.order('play');
        if (this.stoppedAt !== undefined) this.stops.push([this.stoppedAt, this.since() - this.stoppedAt]);
        this.stoppedAt = undefined;
        this.starting = false;
        if (this.startedAt === undefined) this.startedAt = this.since();
      } else if (this.stoppedAt === undefined && !this.starting) this.stoppedAt = this.since();
    }
    if (this.playing) {
      let amount = 0.1 * this.speed;
      while (amount > 0 && this.buffer.length && !this.buffer[0].gap) {
        const first = this.buffer[0];
        const last = this.shown[this.shown.length - 1];
        if (!last || last.entry !== first) this.shown.push({ at: this.since(), label: first.label, mark: first.mark, entry: first });
        const used = Math.min(amount, first.left);
        first.left -= used;
        amount -= used;
        if (first.left < 0.0001) this.buffer.shift();
      }
      this.left = this.pieces()[0];
      if (!this.left) {
        this.playing = false;
        this.dry++;
        this.stoppedAt = this.since();
        this.order('pause');
        if (this.ended) this.finish();
      }
    }
  }

  /* Any changes to the worker's text that a test wants to look inside it. */
  static looking(names) {
    const ready = "    post('ready');";
    if (Viewer.runtime.split(ready).length !== 2) throw new Error('the worker announces itself elsewhere now');
    return Viewer.runtime.replace(ready, () => '    self.inside = { ' + names.join(', ') + ' };\n' + ready);
  }

  async watch(seconds) {
    const end = this.clock.now + seconds * 1000;
    let step = this.steps || 0;
    while (this.clock.now < end) {
      await this.clock.run(100);
      this.tick();
      /* It says nothing while it stands still. */
      if (++step % 5 === 0 && this.playing) this.call('onClientSinkUpdate', [{ bufferDuration: this.left }]);
    }
    this.steps = step;
  }

  /* The computer sleeps: no time passes for the player, but the broadcast goes on. */
  sleep(seconds) { this.clock.now += seconds * 1000; }

  /* ---- What came of it ---- */

  numbers() { return this.shown.map((one) => Number((/^live (\d+)/.exec(one.label) || [])[1])); }

  ads() { return this.shown.filter((one) => one.label.startsWith('AD')).length; }

  /* Where the picture jumped, as [seconds, entries]; 0 would be a repeat. */
  jumps() {
    const numbers = this.numbers();
    return numbers.slice(1).map((number, index) => [this.shown[index + 1].at / 1000, number - numbers[index]]).filter((jump) => jump[1] !== 1);
  }

  stopped() { return this.stops.reduce((sum, stop) => sum + stop[1], 0) / 1000 + (this.stoppedAt === undefined ? 0 : (this.since() - this.stoppedAt) / 1000); }

  behind() {
    const last = this.shown[this.shown.length - 1];
    return this.twitch.aired() - (Number(/^live (\d+)/.exec(last.label)[1]) * ENTRY + ENTRY - last.entry.left);
  }
}

Viewer.runtime = (() => {
  const source = fs.readFileSync(require('./layout.js').layoutPath(path.resolve(__dirname, '..', '..'), 'twitch-adblock.js'), 'utf8');
  const from = source.indexOf('  function twitchWorkerRuntime(');
  const to = source.indexOf('\n  }\n', from);
  if (from < 0 || to < 0) throw new Error('twitchWorkerRuntime not found');
  return source.slice(from, to + 4);
})();

/* A channel with a viewer on it. Times in breaks count from the moment the viewer opens it. */
function open(twitchOptions, viewerOptions) {
  const clock = new Clock(Date.UTC(2026, 11, 25, 2, 0, 0));
  const options = Object.assign({ age: 3600 }, twitchOptions);
  options.breaks = (options.breaks || []).map(([from, dur]) => ({ from: options.age + from, dur: dur }));
  const twitch = new Twitch(clock, options);
  const viewer = new Viewer(clock, twitch, viewerOptions);
  viewer.load();
  return { clock: clock, twitch: twitch, viewer: viewer };
}

/* What a made up viewer does and what goes wrong meanwhile. The same seed gives the same session. */
function randomPlan(seed) {
  let state = seed * 7919 + 13;
  const chance = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
  for (let round = 0; round < 5; round++) chance();
  const pick = (list) => list[Math.floor(chance() * list.length)];
  const kinds = pick(['clean', 'clean', 'ad', 'ad', 'mixed', 'low']);
  const breaks = [];
  for (let at = pick([-10, -3, 12, 18]) + chance() * 6; at < 150;) {
    const dur = pick([15.4, 30.2, 60.1, 90]);
    breaks.push([at, dur]);
    at += dur + 12 + chance() * 60;
  }
  const twitch = {
    age: 1200 + Math.floor(chance() * 9000), breaks: breaks, hints: chance() < 0.25,
    recording: chance() < 0.7 ? { late: chance() * 2.4, moveSound: chance() < 0.5, ads: chance() < 0.1 } : false,
    base: chance() < 0.1 ? 95443.7 - 3650 : 1000 + chance() * 80000,
    spares: kinds === 'mixed' ? (kind) => (kind.length % 3 ? 'ad' : 'clean') : () => kinds,
    own: () => pick(['clean', 'ad']), latency: pick([30, 60, 150]), secondLine: chance() < 0.8, faults: []
  };
  const calm = chance() < 0.3;
  const steps = [];
  for (let at = 0; at < 170;) {
    const wait = 4 + chance() * 30;
    steps.push(['watch', wait]);
    at += wait;
    const what = chance();
    if (what < 0.18) {
      const rest = 1 + chance() * 14;
      steps.push(['pause'], ['watch', rest], ['play']);
      at += rest;
    } else if (what < 0.34) steps.push(['pick', pick(Object.keys(QUALITIES))]);
    else if (what >= 0.62 && what < 0.74) steps.push(['adapt', Object.keys(QUALITIES)[Math.floor((what - 0.62) * 25)]]);
    else if (calm) continue;
    else if (what < 0.42) steps.push(['sleep', 3 + chance() * 60]);
    else if (what < 0.62) {
      twitch.faults.push({
        from: at * 1000, to: (at + 1 + chance() * (chance() < 0.2 ? 30 : 6)) * 1000,
        match: pick([/./, /m3u8/, /segment/, /cloudfront/, /playlist/]),
        how: pick(['fail', 'stuck', 'stuck', 500, 'half']), second: chance() < 0.3
      });
      /* Twitch's servers refusing everything for longer than this ends in an error for anybody. */
      const fault = twitch.faults[twitch.faults.length - 1];
      if (fault.how === 500) fault.to = Math.min(fault.to, fault.from + 20000);
    }
  }
  steps.push(['watch', 45]);
  return { calm: calm, kinds: kinds, twitch: twitch, steps: steps, viewer: { signedIn: chance() < 0.5 } };
}

module.exports = { Clock, Twitch, Viewer, open, randomPlan, labelsIn, joinBytes, entryPackets, packet, frame, ENTRY, FLAG, VERSION };

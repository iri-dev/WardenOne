/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
// Runs the REAL yt-adblock.js in a mocked browser context and asserts the
// prune logic removes ad fields while preserving playback data.
const { layoutPath } = require('./lib/layout.js');
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");
const auth = require("./lib/wo-auth.js");

const src = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), "yt-adblock.js"), "utf8");

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name); }
}

// Minimal Response stub good enough for the fetch path.
class FakeResponse {
  constructor(body, opts) { this._t = body; this.status = (opts && opts.status) || 200; this.statusText = (opts && opts.statusText) || ""; this.headers = (opts && opts.headers) || {}; }
  clone() { return this; }
  text() { return Promise.resolve(this._t); }
}

// Minimal XHR stub: open() records the url, send() records the (possibly
// shaped) body the script passes through to the real send.
class FakeXHR {
  open(method, url) { this._method = method; this._url = url; }
  send(body) { this._sentBody = body; }
}

class FakeRequest {
  constructor(input, init) {
    this.url = typeof input === "string" ? input : (input && input.url) || String(input || "");
    this.method = init && init.method;
    this.body = init && init.body;
  }
}

function newCtx(networkBody) {
  const location = { href: "https://www.youtube.com/watch?v=abc", search: "?v=abc", hostname: "www.youtube.com" };
  const listeners = {};
  const addWindowListener = (type, cb) => {
    listeners[type] = listeners[type] || [];
    listeners[type].push(cb);
  };
  const ctx = {
    window: { location, addEventListener: addWindowListener },
    self: { fetch: function () { return Promise.resolve(new FakeResponse(networkBody, { status: 200 })); } },
    document: { readyState: "loading", body: null, createElement: () => ({}), head: { appendChild(node) { ctx.document.__lastStyle = node; } },
      documentElement: { localName: "html", attributes: [], getElementsByTagName: () => [], appendChild() {} }, location },
    CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; },
    Response: FakeResponse,
    XMLHttpRequest: FakeXHR,
    Request: FakeRequest,
    location,
    // Isolated JSON per context: the IIFE reassigns JSON.parse, so it must not
    // mutate the outer test's JSON (the test uses native JSON.parse to assert).
    JSON: { parse: function () { return JSON.parse.apply(JSON, arguments); }, stringify: function () { return JSON.stringify.apply(JSON, arguments); } },
    Promise, Object, Array, String, console, Reflect, Proxy, WeakMap, WeakSet, Date, Map,
    URLSearchParams, setTimeout,
  };
  ctx.__postWindowMessage = (data, source = ctx.window) => {
    (listeners.message || []).forEach((cb) => cb({ source, data }));
  };
  ctx.__dispatchDocument = auth.documentEvents(ctx.document);
  ctx.document.dispatchEvent = event => { ctx.__dispatchDocument(event.type, event.detail); return true; };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  return ctx;
}

function coldSample() {
  return {
    playabilityStatus: { status: "OK" },
    streamingData: {
      serverAbrStreamingUrl: "https://r1.googlevideo.com/abr",
      adaptiveFormats: [{ itag: 140, url: "x" }],
      formats: [{ itag: 18, playerAds: "must-survive-deep" }],
    },
    adPlacements: [{ adPlacementRenderer: {} }],
    adSlots: [{ adSlotRenderer: {} }],
    playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
    videoDetails: { videoId: "abc123" },
  };
}
function runModule(ctx, initial = { enabled: true, scriptletEngine: true }) {
  if (initial) ctx.document.addEventListener('wo-bridge-replay', () => {
    if (!ctx.__bridge) ctx.__bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    ctx.__bridge.sendConfig(initial);
  });
  vm.runInContext(src, ctx);
}
function streamingIntact(r) {
  return r && r.streamingData &&
    r.streamingData.serverAbrStreamingUrl === "https://r1.googlevideo.com/abr" &&
    Array.isArray(r.streamingData.adaptiveFormats) && r.streamingData.adaptiveFormats.length === 1 &&
    Array.isArray(r.streamingData.formats) && r.streamingData.formats.length === 1 &&
    r.streamingData.formats[0].playerAds === "must-survive-deep" &&
    r.videoDetails && r.videoDetails.videoId === "abc123";
}
function adsGone(r) {
  return r && !("adPlacements" in r) && !("adSlots" in r) && !("playerAds" in r);
}

async function main() {
  {
    const ctx = newCtx('{}');
    let css = '';
    ctx.document.createElement = () => ({ set textContent(value) { css = value; } });
    runModule(ctx);
    const wrapperSelector = css.slice(0, css.indexOf(',ytd-ad-slot-renderer'));
    ok('ad rich-grid wrappers collapse when a menu sibling remains',
      wrapperSelector.startsWith('ytd-rich-item-renderer:has(> :is(ytd-ad-slot-renderer,')
        && wrapperSelector.includes(',> #content > :is(ytd-ad-slot-renderer,')
        && wrapperSelector.includes('ytd-promoted-video-renderer))')
        && !wrapperSelector.includes(':only-child'));
    ok('ordinary video cards stay outside the wrapper selector',
      wrapperSelector.includes('> #content > :is(')
        && !wrapperSelector.includes('ytd-rich-grid-media')
        && css.includes('ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer'));
    ok('the full-width membership promotion collapses with its reserved feed space',
      css.includes('ytd-rich-section-renderer:has(:is(ytd-brand-video-singleton-renderer,ytd-statement-banner-renderer)),:is(ytd-brand-video-singleton-renderer,ytd-statement-banner-renderer),'));
    ok('ordinary rich shelves stay outside the membership-promotion selector',
      !css.includes('ytd-rich-section-renderer{display:none')
        && !css.includes('ytd-rich-shelf-renderer'));
  }

  console.log("1) Cold-load trap (set before script runs):");
  {
    const ctx = newCtx("{}");
    ctx.window.ytInitialPlayerResponse = coldSample();
    runModule(ctx);
    const r = ctx.window.ytInitialPlayerResponse;
    ok("player data already on the page is pruned at once", adsGone(r));
    ok("streamingData/videoDetails/deep-field intact", streamingIntact(r));
  }

  console.log("2) Cold-load trap (setter path, assigned after script):");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    ctx.window.ytInitialPlayerResponse = coldSample();
    const r = ctx.window.ytInitialPlayerResponse;
    ok("ads removed", adsGone(r));
    ok("streamingData intact", streamingIntact(r));
  }

  console.log("3) JSON.parse hook (response.text()+JSON.parse path):");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    const r = ctx.JSON.parse(JSON.stringify(coldSample()));
    ok("ads removed", adsGone(r));
    ok("streamingData intact", streamingIntact(r));
  }

  console.log("4) JSON.parse hook leaves unrelated JSON untouched:");
  {
    const ctx = newCtx("{}");
    let stringifies = 0;
    const originalStringify = ctx.JSON.stringify;
    ctx.JSON.stringify = function () { stringifies++; return originalStringify.apply(this, arguments); };
    runModule(ctx);
    stringifies = 0;
    const r = ctx.JSON.parse(JSON.stringify({ foo: 1, bar: { baz: 2, data: 'x'.repeat(50000) } }));
    ok("object unchanged", r.foo === 1 && r.bar.baz === 2);
    ok("ordinary JSON is not serialized again for error detection", stringifies === 0);
  }

  console.log("5) fetch-response hook on /youtubei/v1/player:");
  {
    const ctx = newCtx(JSON.stringify(coldSample()));
    runModule(ctx);
    const resp = await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x");
    const r = JSON.parse(await resp.text());
    ok("ads removed in rebuilt response", adsGone(r));
    ok("streamingData intact in rebuilt response", streamingIntact(r));
  }

  console.log("6) fetch on a NON-player URL is passed through untouched:");
  {
    const ctx = newCtx(JSON.stringify(coldSample()));
    runModule(ctx);
    const resp = await ctx.self.fetch("https://www.youtube.com/api/stats/watchtime");
    const r = JSON.parse(await resp.text());
    ok("non-player response NOT pruned (ads still present)", r && "adPlacements" in r);
  }

  console.log("7) Nested playlist [].playerResponse.* + Shorts [-] splice:");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    const playlist = ctx.JSON.parse(JSON.stringify([
      { playerResponse: { adPlacements: [1], adSlots: [1], streamingData: { adaptiveFormats: [1] } } },
    ]));
    ok("nested ads removed", !("adPlacements" in playlist[0].playerResponse) && !("adSlots" in playlist[0].playerResponse));
    ok("nested streamingData intact", playlist[0].playerResponse.streamingData.adaptiveFormats.length === 1);

    const shorts = ctx.JSON.parse(JSON.stringify({
      entries: [
        { command: { reelWatchEndpoint: { adClientParams: { isAd: true } } } },
        { command: { reelWatchEndpoint: { videoId: "real" } } },
      ],
    }));
    ok("Shorts ad entry spliced, real kept", shorts.entries.length === 1 && shorts.entries[0].command.reelWatchEndpoint.videoId === "real");
  }

  console.log("8) STEALTH: hooked fetch/JSON.parse report [native code] via toString:");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    const fStr = Function.prototype.toString.call(ctx.self.fetch);
    const jStr = Function.prototype.toString.call(ctx.JSON.parse);
    ok("fetch toString is [native code] (Proxy stealth)", /\[native code\]/.test(fStr) && !/PLAYER_RE|args\[0\]/.test(fStr));
    ok("JSON.parse toString is [native code] (Proxy stealth)", /\[native code\]/.test(jStr) && !/mightHaveAds/.test(jStr));
    ok("fetch.name spoofed to 'fetch'", ctx.self.fetch.name === "fetch");
    ok("fetch.length spoofed to 1", ctx.self.fetch.length === 1);
    ok("JSON.parse.name native ('parse')", ctx.JSON.parse.name === "parse");
  }

  // Helper: run a /player FETCH with a given client.userAgent and return what
  // the underlying fetch actually received after AdGuard-style shaping.
  async function fetchPlayer(ua, extra) {
    let captured = null;
    const ctx = newCtx("{}");
    ctx.self.fetch = function () { captured = arguments; return Promise.resolve(new FakeResponse("{}", { status: 200 })); };
    runModule(ctx);
    const body = Object.assign({ context: { client: { clientName: "WEB", userAgent: ua } }, videoId: "abc" }, extra);
    await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", { method: "POST", body: JSON.stringify(body) });
    return captured && captured[1] && captured[1].body;
  }

  console.log("9) /player shaping follows AdGuard player-body rules:");
  {
    // Non-player-shaped bodies stay untouched.
    const plain = await fetchPlayer("Mozilla/5.0 (Windows NT 10.0)");
    const plainObj = JSON.parse(plain);
    ok("plain /player request is untouched", !("params" in plainObj) && !plainObj.context.client.clientScreen);
    // Real YouTube player bodies include contentPlaybackContext; AdGuard applies param_first.
    const shaped = JSON.parse(await fetchPlayer("Mozilla/5.0 (Windows NT 10.0)", {
      playbackContext: { contentPlaybackContext: {} },
    }));
    ok("AdGuard param_first -> params:eAFgAQ", shaped.params === "eAFgAQ");
    ok("AdGuard param_first stamps lactMilliseconds", /^\d+$/.test(shaped.playbackContext.contentPlaybackContext.lactMilliseconds));
    ok("AdGuard param_first does not set clientScreen", !shaped.context.client.clientScreen);
    ok("fields preserved through shaping", shaped.videoId === "abc" && shaped.context.client.clientName === "WEB");
  }

  console.log("9b) mobile YouTube never receives desktop recovery params:");
  {
    let captured = null;
    const ctx = newCtx("{}");
    ctx.location.hostname = "m.youtube.com";
    ctx.location.href = "https://m.youtube.com/watch?v=mobile";
    ctx.self.fetch = function () {
      captured = arguments;
      return Promise.resolve(new FakeResponse("{}", { status: 200 }));
    };
    runModule(ctx);
    const body = {
      context: { client: { clientName: "MWEB", userAgent: "UA" } },
      videoId: "mobile",
      playbackContext: { contentPlaybackContext: {} },
    };
    await ctx.self.fetch("https://m.youtube.com/youtubei/v1/player?key=x", {
      method: "POST",
      body: ctx.JSON.stringify(body),
    });
    const mobile = JSON.parse(captured[1].body);
    ok("mobile request has no desktop params", !mobile.params);
    ok("mobile request has no desktop clientScreen", !mobile.context.client.clientScreen);
    ok("mobile request retains mobile lact stamp",
      !!mobile.playbackContext.contentPlaybackContext.lactMilliseconds);
  }

  console.log("10) Non-player request body is NOT modified:");
  {
    let captured = null;
    const ctx = newCtx("{}");
    ctx.self.fetch = function () { captured = arguments; return Promise.resolve(new FakeResponse("{}", { status: 200 })); };
    runModule(ctx);
    const original = JSON.stringify({ context: { client: { userAgent: "x" } }, videoId: "xyz", playbackContext: { contentPlaybackContext: {} } });
    await ctx.self.fetch("https://www.youtube.com/youtubei/v1/browse", { method: "POST", body: original });
    ok("browse request body unchanged", captured && captured[1] && captured[1].body === original);
  }

  console.log("11) Promise.then defuser no-ops onAbnormalityDetected callbacks only:");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    let normalRan = false, abnormalRan = false;
    await Promise.resolve().then(function () { normalRan = true; });
    const abnormalCb = function () { /* onAbnormalityDetected */ abnormalRan = true; };
    await Promise.resolve().then(abnormalCb);
    ok("normal then callback still runs", normalRan === true);
    ok("onAbnormalityDetected callback neutralized", abnormalRan === false);
    const tStr = Function.prototype.toString.call(Promise.prototype.then);
    ok("patched then reports [native code] (Proxy stealth)", /\[native code\]/.test(tStr));
  }

  console.log("12) Outbound /player XHR request gets AdGuard-style shaping (real desktop path):");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    const xhr = new ctx.XMLHttpRequest();
    xhr.open("POST", "https://www.youtube.com/youtubei/v1/player?key=x");
    xhr.send(JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "vid42", playbackContext: { contentPlaybackContext: {} } }));
    const sent = JSON.parse(xhr._sentBody);
    ok("params:eAFgAQ injected via XHR", sent.params === "eAFgAQ");
    ok("lactMilliseconds set via XHR", !!(sent.playbackContext && sent.playbackContext.contentPlaybackContext && /^\d+$/.test(sent.playbackContext.contentPlaybackContext.lactMilliseconds)));
    ok("original XHR fields preserved", sent.videoId === "vid42" && sent.context.client.clientName === "WEB");
    // Body without contentPlaybackContext/adSignalsInfo is untouched.
    const xhr2 = new ctx.XMLHttpRequest();
    const orig = JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA-plain" } }, videoId: "v2" });
    xhr2.open("POST", "https://www.youtube.com/youtubei/v1/player?key=x");
    xhr2.send(orig);
    ok("plain XHR /player is untouched", xhr2._sentBody === orig);
    // XHR stealth: send must still report native.
    ok("XHR.send toString native (Proxy stealth)", /\[native code\]/.test(Function.prototype.toString.call(ctx.XMLHttpRequest.prototype.send)));
  }

  console.log("13) Non-player XHR body is NOT modified:");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    const xhr = new ctx.XMLHttpRequest();
    const original = JSON.stringify({ context: { client: { userAgent: "x; channel" } }, videoId: "zzz" });
    xhr.open("POST", "https://www.youtube.com/youtubei/v1/browse");
    xhr.send(original);
    ok("browse XHR body unchanged", xhr._sentBody === original);
  }

  console.log("14) Request constructor carries AdGuard /player shaping:");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    const original = JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "req1", playbackContext: { contentPlaybackContext: {} } });
    const req = new ctx.Request("https://www.youtube.com/youtubei/v1/player?key=x", { method: "POST", body: original });
    const reqBody = JSON.parse(req.body);
    ok("Request(/player) -> params:eAFgAQ", reqBody.params === "eAFgAQ");
    ok("Request(/player) preserves method", req.method === "POST");
    const browse = new ctx.Request("https://www.youtube.com/youtubei/v1/browse", { method: "POST", body: original });
    ok("Request(non-player) body unchanged", browse.body === original);
  }

  console.log("15) AdGuard iframe workaround shares hooked fetch/Request:");
  {
    const ctx = newCtx("{}");
    ctx.HTMLIFrameElement = class {
      constructor() { this.src = "about:blank"; this.contentWindow = {}; }
    };
    ctx.Node = function () {};
    ctx.Node.prototype.appendChild = function (child) { return child; };
    runModule(ctx);
    const frame = new ctx.HTMLIFrameElement();
    new ctx.Node().appendChild(frame);
    ok("about:blank iframe gets hooked fetch", frame.contentWindow.fetch === ctx.self.fetch);
    ok("about:blank iframe gets hooked Request", frame.contentWindow.Request === ctx.Request);
  }

  console.log("16) unrelated native 17s timers retain their requested delay:");
  {
    let capturedDelay = null;
    const ctx = newCtx("{}");
    ctx.window.setTimeout = function (_cb, delay) { capturedDelay = delay; return 1; };
    ctx.setTimeout = ctx.window.setTimeout;
    runModule(ctx);
    ctx.window.setTimeout(ctx.Array.prototype.push, 17000);
    ok("native 17000ms timeout is unchanged", capturedDelay === 17000);
  }

  console.log("16b) SSAP push interception is bounded and captured segments still work:");
  {
    let restorePush = null;
    let domCb = null;
    const video = { duration: 10, currentTime: 0, loop: false };
    const ctx = newCtx("{}");
    const originalPush = ctx.Array.prototype.push;
    ctx.window.setTimeout = function (cb, delay) {
      if (delay === 10000) restorePush = cb;
      return 1;
    };
    ctx.setTimeout = ctx.window.setTimeout;
    ctx.window.yt = { config_: { EXPERIMENT_FLAGS: { html5_enable_ssap_entity_id: true } } };
    const addDocumentListener = ctx.document.addEventListener;
    ctx.document.addEventListener = function (ev, cb) { addDocumentListener(ev, cb); if (ev === "DOMContentLoaded") domCb = cb; };
    ctx.document.querySelector = function (selector) { return selector === "video" ? video : null; };
    ctx.MutationObserver = class { observe() {} };
    runModule(ctx);
    const hookedPush = ctx.Array.prototype.push;
    hookedPush.call([], { start: 0, end: 5000, namespace: "ssap", id: "ssap-1" });
    hookedPush.call([], { start: 5000, end: 10000, namespace: "ssap", id: "ssap-2" });
    ok("SSAP startup capture temporarily hooks push", hookedPush !== originalPush);
    if (restorePush) restorePush();
    ok("SSAP startup capture restores push", ctx.Array.prototype.push === originalPush);
    if (domCb) domCb();
    ok("captured SSAP segments remain actionable after restore", video.currentTime === 5);
  }

  /* Array#push is one of the hottest methods on any page: routing every call
     through the capture Proxy measured 15.6ns -> 41.5ns, and the capture is
     installed for ten seconds after every load AND again on every
     yt-navigate-start, which is once per track in a mix. It can only ever
     collect anything while html5_enable_ssap_entity_id is on, so when the page
     config is already loaded and says otherwise there is nothing to catch. */
  console.log("16c) SSAP push capture is skipped when the flag says it cannot fire:");
  {
    const ctx = newCtx("{}");
    const originalPush = ctx.Array.prototype.push;
    ctx.window.yt = { config_: { EXPERIMENT_FLAGS: { html5_enable_ssap_entity_id: false } } };
    ctx.MutationObserver = class { observe() {} };
    runModule(ctx);
    ok("push is left alone when the experiment flag is off",
      ctx.Array.prototype.push === originalPush);
  }

  /* The negative control for the check above: before the page config arrives we
     cannot tell, and catching the early pushes is the entire point, so an
     unknown flag must still install. A skip here would silently stop the
     capture working on exactly the loads it exists for. */
  console.log("16d) ...but an unknown flag still installs the capture:");
  {
    const ctx = newCtx("{}");
    const originalPush = ctx.Array.prototype.push;
    ctx.window.yt = undefined;
    ctx.MutationObserver = class { observe() {} };
    runModule(ctx);
    ok("push is still hooked when the config has not loaded yet",
      ctx.Array.prototype.push !== originalPush);
  }
  {
    const ctx = newCtx("{}");
    const originalPush = ctx.Array.prototype.push;
    ctx.window.yt = { config_: {} };
    ctx.MutationObserver = class { observe() {} };
    runModule(ctx);
    ok("and when EXPERIMENT_FLAGS is not there yet",
      ctx.Array.prototype.push !== originalPush);
  }

  console.log("17) a refused player request is answered before the player sees it:");
  {
    const error = (extra) => ({ status: "ERROR", errorScreen: { playerErrorMessageRenderer: Object.assign({
      reason: { simpleText: "Something went wrong. Please try again later." }, subreason: { simpleText: "282054944" } }, extra) } });
    const reply = (playabilityStatus) => Object.assign(coldSample(), { playabilityStatus });
    /* YouTube's own request: one Request object holding a gzipped body. */
    const lab = (answer, opts = {}) => {
      const ctx = newCtx("{}");
      const sent = [];
      Object.assign(ctx, { Request, Response, Headers, Blob, DecompressionStream, CompressionStream, Uint8Array });
      ctx.location.href = opts.href || ctx.location.href;
      if (opts.hostname) ctx.location.hostname = opts.hostname;
      if (opts.status) ctx.document.getElementById = () => ({ getPlayerResponse: () => ({ playabilityStatus: { status: opts.status } }) });
      ctx.self.fetch = async (request) => {
        const raw = Buffer.from(await request.arrayBuffer());
        const zipped = raw[0] === 0x1f && raw[1] === 0x8b;
        const body = JSON.parse((zipped ? zlib.gunzipSync(raw) : raw).toString());
        sent.push({ body, zipped, url: request.url, method: request.method,
          encoding: request.headers.get("content-encoding"), auth: request.headers.get("authorization") });
        const out = answer(body, sent.length);
        if (out instanceof Error) throw out;
        return new Response(typeof out.body === "string" ? out.body : JSON.stringify(out.body || reply(out)), { status: out.http || 200 });
      };
      if (opts.before) opts.before(ctx);
      runModule(ctx, opts.config);
      const ask = (videoId, extra) => {
        const body = Object.assign({ context: { client: { clientName: "WEB", configInfo: { appInstallData: "app" } } }, videoId, cpn: "cpn-" + videoId,
          playbackContext: { contentPlaybackContext: { lactMilliseconds: "-1" } } }, extra);
        const request = new ctx.Request(opts.url || "https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
          method: "POST", headers: { "content-encoding": "gzip", authorization: "SAPISIDHASH 1_abc" },
          body: zlib.gzipSync(ctx.JSON.stringify(body)) });
        return ctx.self.fetch(request);
      };
      return { ctx, sent, ask, play: async (videoId, extra) => JSON.parse(await (await ask(videoId, extra)).text()) };
    };
    const refusing = (...refused) => (body) => refused.includes(body.params) ? error() : { status: "OK" };

    const fine = lab(refusing());
    ok("an accepted request is sent once", (await fine.play("a")).playabilityStatus.status === "OK" && fine.sent.length === 1);
    ok("with the ad free form and no CHANNEL screen", fine.sent[0].body.params === "eAFgAQ" && !fine.sent[0].body.context.client.clientScreen);

    const second = lab(refusing("eAFgAQ"));
    const played = await second.play("a");
    ok("error 282054944 never reaches the player when another form plays", played.playabilityStatus.status === "OK" && adsGone(played));
    ok("the second form is tried next", second.sent.map((s) => s.body.params).join() === "eAFgAQ,oAEBogYBLg");
    ok("the second request keeps the same address, sign in header and video", second.sent[1].url === second.sent[0].url
      && second.sent[1].method === "POST" && second.sent[1].auth === "SAPISIDHASH 1_abc" && second.sent[1].body.videoId === "a"
      && second.sent[1].body.cpn === "cpn-a");
    ok("and is packed the way YouTube packed the first", second.sent[1].zipped && second.sent[1].encoding === "gzip");
    ok("nothing but the form changes between the two", JSON.stringify(second.sent[1].body).split("oAEBogYBLg").join("eAFgAQ") === JSON.stringify(second.sent[0].body));
    await second.play("b");
    ok("the form that worked is used first from then on", second.sent.length === 3 && second.sent[2].body.params === "oAEBogYBLg");

    const written = lab(refusing("eAFgAQ", "oAEBogYBLg"));
    const plain = await written.play("a", { params: "YouTubeOwn" });
    ok("the last try carries YouTube's own params", written.sent.length === 3 && written.sent[2].body.params === "YouTubeOwn"
      && !("params" in written.sent[2].body.playbackContext) && written.sent[2].body.cpn === "cpn-a");
    ok("and its ads are still taken out", plain.playabilityStatus.status === "OK" && adsGone(plain) && streamingIntact(plain));
    await written.play("b");
    ok("the next video still starts ad free", written.sent[3].body.params === "eAFgAQ");
    const untouched = lab(refusing("eAFgAQ", "oAEBogYBLg"));
    await untouched.play("a");
    ok("a request that had no params gets none on the last try", !("params" in untouched.sent[2].body));

    /* YouTube stringifies a draft holding its own params, then sends a fuller body copied from it. */
    const drafted = lab(refusing("eAFgAQ", "oAEBogYBLg"));
    const draft = { context: { client: { clientName: "WEB" } }, videoId: "a", params: "FromTheLink", playbackContext: { vis: 0 } };
    drafted.ctx.JSON.stringify(draft);
    await drafted.play("a", { params: draft.params, serviceIntegrityDimensions: { poToken: "token" } });
    ok("a retry is built from the request that was sent, never from its draft",
      drafted.sent.length === 3 && drafted.sent.every((s) => s.body.serviceIntegrityDimensions.poToken === "token" && s.body.cpn === "cpn-a"));
    ok("with the params taken from the draft", drafted.sent[2].body.params === "FromTheLink");

    /* Brave's own blocker wraps JSON.stringify before us, so it edits whatever we write as well. */
    const alsoBlocking = (ctx) => {
      const before = ctx.JSON.stringify;
      ctx.JSON.stringify = function (value) {
        if (value && value.context && value.context.client) value.context.client.clientScreen = "CHANNEL";
        return before.apply(this, arguments);
      };
    };
    const channelRefused = (body) => body.context.client.clientScreen === "CHANNEL"
      ? { status: "UNPLAYABLE", reason: "This content isn't available. Try again later." } : { status: "OK" };
    for (const screen of ["WATCH", undefined]) {
      const shared = lab(channelRefused, { before: alsoBlocking });
      const both = await shared.play("a", { context: { client: { clientName: "WEB", clientScreen: screen } } });
      ok("a screen another blocker added is taken back out" + (screen ? "" : " when YouTube set none"),
        shared.sent[0].body.context.client.clientScreen === "CHANNEL" && both.playabilityStatus.status === "OK"
        && shared.sent.length === 2 && shared.sent[1].body.context.client.clientScreen === screen);
    }
    const odd = lab(refusing("eAFgAQ"), { before: () => {} });
    const oddBody = { list: [1, null, true, "q\"uote\n\u2028"], empty: {}, none: [], deep: { a: [{ b: "ü" }] } };
    await odd.play("a", { odd: oddBody });
    ok("a retry writes every kind of value the way JSON does", JSON.stringify(odd.sent[1].body.odd) === JSON.stringify(oddBody));

    const gone = lab(() => ({ status: "ERROR", reason: "Video unavailable" }));
    ok("a removed video shows YouTube's own answer after the bounded tries",
      (await gone.play("a")).playabilityStatus.reason === "Video unavailable" && gone.sent.length === 3);
    const blocked = lab((body) => body.params ? { status: "UNPLAYABLE" } : { status: "UNPLAYABLE", reason: "Not in your country" });
    ok("so does a region lock", (await blocked.play("a")).playabilityStatus.reason === "Not in your country");
    const translated = lab((body) => body.params === "eAFgAQ" ? { status: "UNPLAYABLE", reason: "Bu içerik kullanılamıyor" } : { status: "OK" });
    ok("a translated error is recognised by its status", (await translated.play("a")).playabilityStatus.status === "OK");
    for (const status of ["LOGIN_REQUIRED", "LIVE_STREAM_OFFLINE", "AGE_CHECK_REQUIRED", "CONTENT_CHECK_REQUIRED"]) {
      const left = lab(() => ({ status }));
      ok(status + " is passed on without a second request", (await left.play("a")).playabilityStatus.status === status && left.sent.length === 1);
    }
    const signIn = lab((body) => body.params === "oAEBogYBLg" ? { status: "LOGIN_REQUIRED" } : body.params ? error() : { status: "OK" });
    ok("a sign in prompt on the second form moves on to YouTube's own request",
      (await signIn.play("a")).playabilityStatus.status === "OK" && signIn.sent.length === 3);
    const http = lab((body) => body.params === "eAFgAQ" ? { http: 400, body: { error: { code: 400 } } } : { status: "OK" });
    ok("a rejected request (400) is retried too", (await http.play("a")).playabilityStatus.status === "OK");
    const limited = lab(() => ({ http: 429, body: { error: { code: 429 } } }));
    ok("but a rate limit (429) is not", (await limited.ask("a")).status === 429 && limited.sent.length === 1);
    const offline = lab((body, n) => n === 1 ? error() : new TypeError("Failed to fetch"));
    ok("a failed retry leaves YouTube's first answer", (await offline.play("a")).playabilityStatus.status === "ERROR");
    const html = lab((body, n) => n === 1 ? error() : { body: "<html>" });
    ok("and so does a reply that is not player data", (await html.play("a")).playabilityStatus.status === "ERROR");

    const notOurs = lab(() => error());
    await notOurs.play("a", { params: "YAHIabc" });
    ok("a request WardenOne did not change is never sent twice", notOurs.sent.length === 1 && notOurs.sent[0].body.params === "YAHIabc");
    /* Brave's own blocker can mark the request before WardenOne sees it. */
    const onWatch = (ctx) => { ctx.location.pathname = "/watch"; ctx.location.search = "?v=a"; };
    const channel = { context: { client: { clientName: "WEB", clientScreen: "CHANNEL" } } };
    const marked = lab((body) => body.context.client.clientScreen === "CHANNEL" ? error() : { status: "OK" }, { before: onWatch });
    ok("unless another blocker marked it and YouTube answers with error 282054944", (await marked.play("a", channel)).playabilityStatus.status === "OK"
      && marked.sent.length === 2 && marked.sent[1].body.params === "eAFgAQ" && !marked.sent[1].body.context.client.clientScreen);
    const markedUnplayable = lab((body) => body.context.client.clientScreen === "CHANNEL" ? { status: "UNPLAYABLE" } : { status: "OK" }, { before: onWatch });
    ok("or as unplayable", (await markedUnplayable.play("a", channel)).playabilityStatus.status === "OK" && markedUnplayable.sent.length === 2);
    const markedGone = lab(() => ({ status: "ERROR", reason: "Video unavailable" }), { before: onWatch });
    ok("a removed video still shows YouTube's own answer, after the same bounded tries",
      (await markedGone.play("a", channel)).playabilityStatus.reason === "Video unavailable" && markedGone.sent.length === 4);
    const markedElsewhere = lab(() => error(), { before: (ctx) => { ctx.location.pathname = "/@someone"; ctx.location.search = ""; } });
    await markedElsewhere.play("a", channel);
    ok("nor is a channel page's own video", markedElsewhere.sent.length === 1);

    const stuck = async (opts = {}) => {
      const loads = [], timers = [];
      let shown = error();
      const trial = lab(() => ({ body: { playabilityStatus: error() } }), { before: (ctx) => {
        onWatch(ctx);
        ctx.setTimeout = (cb, ms) => { timers.push([cb, ms]); return timers.length; };
        ctx.document.getElementById = () => ({ getPlayerResponse: () => ({ playabilityStatus: shown }), getCurrentTime: () => 0,
          loadVideoById: (...args) => loads.push(args) });
      } });
      const due = () => timers.filter(([, ms]) => [1500, 6000, 20000].includes(ms));
      const answer = await trial.play("a");
      if (opts.then) shown = opts.then;
      if (opts.moved) trial.ctx.location.search = "?v=b";
      for (let i = 0; i < 5; i++) { const next = due()[i]; if (!next) break; next[0](); if (loads.length > i) await trial.play("a"); }
      return { loads, waits: due().map(([, ms]) => ms), answer };
    };
    const kept = await stuck();
    ok("when every form is refused the video is asked for again, three times at most and further apart",
      kept.answer.playabilityStatus.status === "ERROR" && kept.loads.length === 3 && kept.loads[0][0] === "a" && kept.waits.join() === "1500,6000,20000", kept);
    ok("not once it plays", (await stuck({ then: { status: "OK" } })).loads.length === 0);
    ok("and not after moving on to another video", (await stuck({ moved: true })).loads.length === 0);
    const needsSignIn = lab(() => error(), { status: "LOGIN_REQUIRED" });
    await needsSignIn.play("a");
    ok("nor one for a video that asks for a sign in", needsSignIn.sent.length === 1 && !needsSignIn.sent[0].body.params);
    const heartbeat = lab(() => error(), { url: "https://www.youtube.com/youtubei/v1/player/heartbeat?prettyPrint=false" });
    await heartbeat.play("a");
    ok("nor the player's heartbeat", heartbeat.sent.length === 1);
    const embed = lab(() => error(), { href: "https://www.youtube.com/embed/abc" });
    await embed.play("a");
    ok("nor an embedded player's request", embed.sent.length === 1);
    const paused = lab(() => error(), { config: { enabled: true, scriptletEngine: false } });
    ok("nor anything while YouTube protection is off", (await paused.play("a")).playabilityStatus.status === "ERROR"
      && paused.sent.length === 1 && !paused.sent[0].body.params);

    const combined = lab((body) => ({ body: [{ playerResponse: reply(body.params === "eAFgAQ" ? error() : { status: "OK" }) }] }),
      { url: "https://www.youtube.com/youtubei/v1/get_watch?prettyPrint=false" });
    const merged = await combined.play("a");
    ok("a combined watch reply is retried as well", merged[0].playerResponse.playabilityStatus.status === "OK" && adsGone(merged[0].playerResponse));
  }

  console.log("17b) a first video that arrives as an error is asked for again in place:");
  {
    const first = async (status, opts = {}) => {
      const ctx = newCtx("{}");
      const asked = [], on = {};
      let reloads = 0, visible = opts.hidden ? "hidden" : "visible";
      class Document {}
      Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => visible });
      ctx.Document = Document;
      Object.setPrototypeOf(ctx.document, Document.prototype);
      ctx.location.pathname = opts.pathname || "/watch";
      ctx.location.search = opts.search || "?v=abc";
      ctx.location.reload = () => { reloads++; };
      const keep = (target, add) => (type, cb, o) => { (on[type] = on[type] || []).push(cb); return add.call(target, type, cb, o); };
      ctx.window.addEventListener = keep(ctx.window, ctx.window.addEventListener);
      ctx.document.addEventListener = keep(ctx.document, ctx.document.addEventListener);
      const drop = (type, cb) => { on[type] = (on[type] || []).filter((f) => f !== cb); };
      ctx.window.removeEventListener = drop; ctx.document.removeEventListener = drop;
      ctx.document.querySelector = (sel) => sel === "#movie_player" ? { loadVideoById: (...args) => asked.push(args) } : null;
      ctx.setTimeout = (cb) => { cb(); return 1; };
      runModule(ctx, opts.config);
      ctx.window.ytInitialPlayerResponse = { playabilityStatus: status, videoDetails: { videoId: "abc" } };
      const given = ctx.window.ytInitialPlayerResponse;
      const early = asked.length;
      ctx.document.readyState = "complete";
      (on.load || []).slice().forEach((cb) => cb());
      const whileHidden = asked.length;
      visible = "visible";
      (on.visibilitychange || []).slice().forEach((cb) => cb());
      (on.visibilitychange || []).slice().forEach((cb) => cb());
      return { asked, early, whileHidden, reloads, given };
    };
    const error = (subreason, reason = "Something went wrong. Please try again later.") =>
      ({ status: "ERROR", errorScreen: { playerErrorMessageRenderer: { reason: { simpleText: reason }, subreason } } });
    const hit = await first(error({ simpleText: "282054944" }));
    ok("error 282054944 in the page is asked for once more", hit.asked.length === 1 && hit.asked[0][0] === "abc" && hit.early === 0);
    ok("without reloading the page", hit.reloads === 0);
    ok("and the page never gets the faulty details it would draw the error from", hit.given === undefined);
    ok("a code written as runs counts too", (await first(error({ runs: [{ text: "282054944" }] }))).asked.length === 1);
    ok("and so does a translated message", (await first(error({ simpleText: "282054944" }, "Bir hata oluştu"))).asked.length === 1);
    const hidden = await first(error({ simpleText: "282054944" }), { hidden: true });
    ok("a tab in the background waits until it is looked at", hidden.whileHidden === 0 && hidden.asked.length === 1);
    ok("the link's start time is kept", (await first(error({ simpleText: "282054944" }), { search: "?v=abc&t=1h2m3s" })).asked[0][1] === 3723);
    for (const [name, status, opts] of [
      ["a removed video", error({ simpleText: "This video has been removed by the uploader" }, "Video unavailable")],
      ["a private video", error({ simpleText: "This video is private" })],
      ["an error without a code", error(undefined)],
      ["a blocked video", Object.assign(error({ simpleText: "282054944" }), { status: "UNPLAYABLE" })],
      ["a video that plays", { status: "OK" }],
      ["a page that is not a watch page", error({ simpleText: "282054944" }), { pathname: "/" }],
      ["YouTube switched off", error({ simpleText: "282054944" }), { config: { enabled: true, scriptletEngine: false } }],
    ]) {
      const left = await first(status, opts);
      ok(name + " is left as it is", left.asked.length === 0 && left.given && left.given.playabilityStatus === status);
    }
  }

  console.log("17c) YouTube's page cannot cover a video that plays:");
  {
    const fault = { status: "ERROR", errorScreen: { playerErrorMessageRenderer: { subreason: { simpleText: "282054944" } } } };
    const make = (extra) => Object.assign({ responseContext: {}, playabilityStatus: { status: "OK" }, videoDetails: { videoId: "abc" }, adPlacements: [{}], streamingData: {} }, extra);
    /* YouTube's own two writes, in its own order. */
    const cover = (pr, status) => { pr.playabilityStatus = Object.assign({}, pr.playabilityStatus, status); pr.videoDetails = undefined; };
    const open = (config) => { const ctx = newCtx("{}"); ctx.location.pathname = "/watch"; ctx.location.search = "?v=abc"; runModule(ctx, config); return ctx; };
    const ways = {
      "in the page": (ctx, pr) => { ctx.window.ytInitialPlayerResponse = pr; return ctx.window.ytInitialPlayerResponse; },
      "in an answer": (ctx, pr) => { ctx.__t = JSON.stringify(pr); return vm.runInContext("JSON.parse(__t)", ctx); },
      "inside a wrapper": (ctx, pr) => { ctx.__t = JSON.stringify({ playerResponse: pr }); return vm.runInContext("JSON.parse(__t)", ctx).playerResponse; },
    };
    for (const [where, get] of Object.entries(ways)) {
      const pr = get(open(), make());
      ok("ads are still removed " + where, pr.adPlacements === undefined);
      cover(pr, fault);
      ok("the numbered error never lands " + where, pr.playabilityStatus.status === "OK" && pr.videoDetails && pr.videoDetails.videoId === "abc");
      const copy = JSON.parse(JSON.stringify(pr)), spread = Object.assign({}, pr);
      ok("and copies stay complete " + where, copy.playabilityStatus.status === "OK" && copy.videoDetails.videoId === "abc" && spread.videoDetails.videoId === "abc"
        && Object.keys(pr).includes("playabilityStatus") && Object.keys(pr).includes("videoDetails"));
    }
    for (const [name, status] of [
      ["a removed video", { status: "ERROR", errorScreen: { playerErrorMessageRenderer: { subreason: { simpleText: "This video has been removed by the uploader" } } } }],
      ["an error without a code", { status: "ERROR" }],
      ["a sign in request", { status: "LOGIN_REQUIRED" }],
      ["a blocked video", Object.assign({}, fault, { status: "UNPLAYABLE" })],
    ]) {
      const pr = ways["in an answer"](open(), make());
      cover(pr, status);
      ok(name + " still shows", pr.playabilityStatus.status === status.status && pr.videoDetails === undefined);
    }
    const later = ways["in an answer"](open(), make());
    cover(later, fault);
    later.videoDetails = { videoId: "next" };
    later.playabilityStatus = { status: "LOGIN_REQUIRED" };
    later.videoDetails = undefined;
    ok("later writes land as usual", later.playabilityStatus.status === "LOGIN_REQUIRED" && later.videoDetails === undefined);
    const off = ways["in an answer"](open({ enabled: false }), make());
    cover(off, fault);
    ok("with WardenOne off, YouTube's page is untouched", off.playabilityStatus.status === "ERROR" && off.videoDetails === undefined);
    const frozen = ways["in the page"](open(), Object.freeze(make()));
    ok("details that cannot be changed pass through", frozen.playabilityStatus.status === "OK");
  }

  console.log("18) bounded recovery section installs without throwing + stays stealthy:");
  {
    const ctx = newCtx("{}");
    // Give the mock document the listener API so the DOMContentLoaded path runs.
    let domCb = null;
    const addDocumentListener = ctx.document.addEventListener;
    ctx.document.addEventListener = function (ev, cb) { addDocumentListener(ev, cb); if (ev === "DOMContentLoaded") domCb = cb; };
    ctx.document.getElementById = function () { return null; };
    ctx.MutationObserver = class { observe() {} };
    runModule(ctx);
    // Map.has must still be native (Proxy stealth) and pass through transparently.
    ok("Map.prototype.has toString native", /\[native code\]/.test(Function.prototype.toString.call(ctx.globalThis.Map.prototype.has)));
    const m = new ctx.globalThis.Map([["k", 1]]);
    ok("Map.has passes through (true)", m.has("k") === true);
    ok("Map.has passes through (false)", m.has("nope") === false);
    // Firing DOMContentLoaded with no player must not throw.
    let threw = false;
    try { if (domCb) domCb(); } catch (_) { threw = true; }
    ok("DOMContentLoaded handler safe with no movie_player", threw === false);
  }

  console.log("19) the first video does not sit through the length of an ad that is gone:");
  {
    const STREAM = "https://rr1---sn-abc.googlevideo.com/videoplayback?expire=1&sabr=1";
    const open = (opts = {}) => {
      const ctx = newCtx("{}");
      const asked = [], back = [], later = [], on = [], sizes = {};
      let now = 1000, visible = opts.hidden ? "hidden" : "visible";
      const tab = { state: 3, readyState: 0, paused: false };
      class Document {}
      Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => visible });
      ctx.Document = Document;
      Object.setPrototypeOf(ctx.document, Document.prototype);
      ctx.Date = class extends Date { static now() { return now; } };
      ctx.performance = { now: () => now, getEntriesByName: (url) => url in sizes ? [{ encodedBodySize: sizes[url] }] : [] };
      ctx.location.pathname = opts.pathname || "/watch";
      ctx.location.search = "?v=abc";
      const add = ctx.document.addEventListener;
      ctx.document.addEventListener = (type, cb, o) => { if (type === "visibilitychange" && o && o.once) on.push(cb); return add.call(ctx.document, type, cb, o); };
      ctx.document.getElementById = (id) => id === "movie_player" ? {
        querySelector: () => ({ readyState: tab.readyState, paused: tab.paused }),
        getPlayerState: () => { if (opts.broken) throw new Error("changed"); return tab.state; },
        loadVideoById: (...args) => { asked.push(args); },
        loadVideoByPlayerVars: opts.oldPlayer ? undefined : (vars) => { back.push(vars); },
      } : null;
      ctx.setTimeout = (cb, ms) => { if (ms === 10 || ms === 50) later.push(cb); return 1; };
      const replies = [];
      ctx.self.fetch = () => { const reply = { ok: opts.ok !== false, status: 200 }; replies.push(reply); return Promise.resolve(reply); };
      runModule(ctx, opts.config);
      ctx.window.ytInitialPlayerResponse = Object.assign({ playabilityStatus: { status: "OK" }, videoDetails: { videoId: "abc" }, adPlacements: [{}] }, opts.details);
      const given = ctx.window.ytInitialPlayerResponse;
      const pass = (times = 1, ms = 50) => { while (times-- > 0) { now += ms; later.splice(0).forEach((cb) => cb()); } };
      const stream = async (size, url = STREAM) => {
        if (size !== undefined) sizes[url] = size;
        const reply = await ctx.self.fetch(url, { method: "POST" });
        await settle();
        return reply === replies[replies.length - 1];
      };
      return { asked, back, tab, given, later, sizes, pass, stream, ctx, show() { visible = "visible"; on.splice(0).forEach((cb) => cb()); } };
    };
    const settle = () => new Promise((done) => setImmediate(done));

    const held = open();
    const untouched = await held.stream(105);
    ok("a video held back for an ad is asked for once more", held.asked.length === 1 && held.asked[0][0] === "abc" && held.asked[0][1] === undefined);
    await held.stream(105, STREAM + "&rn=2"); held.pass(5);
    ok("only once", held.asked.length === 1 && held.later.length === 0);
    ok("YouTube gets its own stream reply", untouched);
    ok("and its own details, without the ads", !!held.given && held.given.videoDetails.videoId === "abc" && adsGone(held.given));

    const late = open();
    await late.stream(undefined); late.pass(3, 10);
    const before = late.asked.length;
    late.sizes[STREAM] = 105; late.pass(1, 10);
    ok("it looks again until the browser has the reply's size", before === 0 && late.asked.length === 1);
    const never = open();
    await never.stream(undefined); never.pass(400, 10);
    ok("and gives up when there is none", never.asked.length === 0 && never.later.length === 0);

    const moves = open();
    await moves.stream(1135);
    const redirected = moves.asked.length;
    await moves.stream(105, STREAM + "&rn=2");
    ok("being sent to another server first does not end the watch", redirected === 0 && moves.asked.length === 1);

    const plays = open();
    await plays.stream(480247); await plays.stream(129, STREAM + "&rn=2");
    ok("a video that comes at once is never asked for again", plays.asked.length === 0);
    const unknown = open();
    await unknown.stream(0);
    ok("nor is one whose size the browser will not tell", unknown.asked.length === 0 && unknown.later.length === 0);
    const refused = open({ ok: false });
    await refused.stream(105);
    ok("nor after a failed reply", refused.asked.length === 0);

    const early = open();
    early.tab.state = -1; early.tab.paused = true; await early.stream(105); early.pass(3);
    const unready = early.asked.length;
    early.tab.state = 3; early.pass();
    ok("it waits until YouTube's player is loading", unready === 0 && early.asked.length === 1);
    const trying = open();
    trying.tab.state = -1; trying.tab.paused = true; await trying.stream(105); trying.pass(3);
    const blocked = trying.asked.length;
    trying.tab.paused = false; trying.pass();
    ok("or is trying to play, not stopped by the browser", blocked === 0 && trying.asked.length === 1);
    const started = open({ details: { playerConfig: { playbackStartConfig: { startSeconds: 30 } } } });
    await started.stream(105);
    ok("a start time YouTube chose is kept", started.asked[0][1] === 30);

    const hidden = open({ hidden: true });
    await hidden.stream(105); hidden.pass(3);
    const unseen = hidden.asked.length;
    hidden.show();
    ok("a tab in the background waits until it is looked at", unseen === 0 && hidden.asked.length === 1);
    const old = open({ hidden: true });
    await old.stream(105); old.pass(1, 60000); old.show();
    ok("and is left alone once the wait would be over", old.asked.length === 0);

    const moved = open();
    moved.ctx.location.search = "?v=other"; await moved.stream(105);
    ok("moving on to another video first leaves that one alone", moved.asked.length === 0);
    const playing = open();
    playing.tab.readyState = 1; await playing.stream(105);
    ok("a video that already has its picture is never restarted", playing.asked.length === 0 && playing.later.length === 0);
    const paused = open();
    paused.tab.state = 2; await paused.stream(105); paused.pass(400);
    ok("nor is one that is not loading, and it stops looking", paused.asked.length === 0 && paused.later.length === 0);
    const broken = open({ broken: true });
    await broken.stream(105); broken.pass(3);
    ok("a changed player is left alone quietly", broken.asked.length === 0 && broken.later.length === 0);

    const CHECKS = "https://www.youtube.com/youtubei/v1/att/log?prettyPrint=false";
    const far = (opts) => open(Object.assign({ details: { playerConfig: { playbackStartConfig: { startSeconds: 90 } } } }, opts));
    const deep = far();
    await deep.stream(105); deep.pass(20);
    const rushed = deep.asked.length;
    await deep.stream(undefined, CHECKS); deep.pass();
    ok("a link far into a video waits for YouTube's own checks first", rushed === 0 && deep.asked.length === 1 && deep.asked[0][1] === 90);
    const ready = far();
    await ready.stream(undefined, CHECKS); await ready.stream(105);
    ok("and not at all when they are already done", ready.asked.length === 1);
    const silent = far();
    await silent.stream(105); silent.pass(59);
    const patient = silent.asked.length;
    silent.pass(2);
    ok("or for long when they never come", patient === 0 && silent.asked.length === 1);

    const denied = far();
    await denied.stream(undefined, CHECKS); await denied.stream(105);
    const soon = denied.back.length;
    await denied.stream(168, STREAM + "&rn=2");
    const vars = denied.back[0] || {};
    ok("a refused request goes back to the page's own details", soon === 0 && denied.back.length === 1 && vars.video_id === "abc" && vars.start === 90);
    ok("which still have no ads in them", vars.raw_player_response === denied.given && adsGone(denied.given));
    await denied.stream(105, STREAM + "&rn=3"); await denied.stream(105, STREAM + "&rn=4"); denied.pass(5);
    ok("and are then left to play", denied.back.length === 1 && denied.asked.length === 1 && denied.later.length === 0);
    const near = open();
    await near.stream(105); await near.stream(168, STREAM + "&rn=2");
    ok("the same goes for a video played from its start", near.back.length === 1 && near.back[0].start === undefined);
    const granted = far();
    await granted.stream(undefined, CHECKS); await granted.stream(105);
    await granted.stream(2216752, STREAM + "&rn=2"); await granted.stream(127, STREAM + "&rn=3");
    ok("a granted one never goes back", granted.asked.length === 1 && granted.back.length === 0);
    const gone = open();
    await gone.stream(105); gone.ctx.location.search = "?v=other"; await gone.stream(168, STREAM + "&rn=2");
    ok("nor does one the viewer has left", gone.back.length === 0);
    const shown = open();
    await shown.stream(105); shown.tab.readyState = 4; await shown.stream(168, STREAM + "&rn=2");
    ok("nor one that already has its picture", shown.back.length === 0);
    const older = open({ oldPlayer: true });
    await older.stream(105); await older.stream(168, STREAM + "&rn=2");
    ok("a player without that door is left alone quietly", older.asked.length === 1 && older.later.length === 0);

    for (const [name, opts, url] of [
      ["a page that is not a watch page", { pathname: "/" }],
      ["YouTube switched off", { config: { enabled: true, scriptletEngine: false } }],
      ["a small reply from anywhere else", {}, "https://www.youtube.com/videoplayback?x=1"],
    ]) {
      const left = open(opts);
      await left.stream(105, url); left.pass(3);
      ok(name + " is left as it is", left.asked.length === 0);
    }
  }

  console.log("19b) videos fill the row a hidden home ad leaves open:");
  {
    const from = src.indexOf('function homeCardOrder('), to = src.indexOf('var homeGrid = null');
    const order = vm.runInNewContext('(' + src.slice(from, to).trim() + ')');
    /* a = hidden ad, v = video, S = shelf, c = the loader at the end */
    const shown = (feed, perRow) => {
      const kinds = [...feed].map((k) => ({ a: 'skip', v: 'video', S: 'shelf', c: 'other' })[k]);
      const at = order(kinds, perRow);
      return [...feed].map((k, i) => ({ k, i })).filter(({ k }) => k !== 'a').sort((x, y) => at[x.i] - at[y.i] || x.i - y.i).map(({ k }) => k).join('');
    };
    ok('a shelf after an ad waits for a full row', shown('avvSvvvc', 3) === 'vvvSvvc');
    ok('two shelves both wait for full rows', shown('avvSavvSvvvvc', 3) === 'vvvSvvvSvvc');
    ok('wider and narrower grids follow their own row length', shown('avvvSvvvvc', 4) === 'vvvvSvvvc' && shown('avSvvc', 2) === 'vvSvc');
    ok('a feed without a hole keeps its order', order(['video', 'video', 'video', 'shelf', 'video', 'other'], 3).every((n) => n === 0));
    ok('a shelf stays put when too few videos follow', shown('avvSc', 3) === 'vvSc');
    ok('videos never change order among themselves', (() => {
      const at = order(['skip', 'video', 'video', 'shelf', 'video', 'video', 'video'], 3);
      return at[1] <= at[2] && at[2] <= at[4] && at[4] <= at[5] && at[5] <= at[6];
    })());
  }

  console.log("20) page functions are left alone while the page loads:");
  {
    const ctx = newCtx("{}");
    const call = vm.runInContext("Function.prototype.call", ctx);
    runModule(ctx);
    ok("Function.prototype.call is never wrapped", vm.runInContext("Function.prototype.call", ctx) === call);
  }

  console.log("21) master-off config makes YouTube hooks pass through:");
  for (const route of ['bootstrap', 'json', 'fetch', 'xhr']) {
    const ctx = newCtx('{}'); ctx.window.__wardenOneYouTubePause = 1; runModule(ctx, null);
    if (route === 'bootstrap') { ctx.window.ytInitialPlayerResponse = coldSample(); void ctx.window.ytInitialPlayerResponse; }
    if (route === 'json') ctx.JSON.parse(JSON.stringify(coldSample()));
    if (route === 'fetch') await ctx.self.fetch('https://www.youtube.com/youtubei/v1/player');
    if (route === 'xhr') { const xhr = new ctx.XMLHttpRequest(); xhr.open('GET', '/youtubei/v1/player'); xhr.send(); }
    const bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    bridge.sendConfig({ enabled: true, scriptletEngine: true });
    ok('late enabled settings cannot switch an already unmodified ' + route + ' player into pruning', !adsGone(ctx.JSON.parse(JSON.stringify(coldSample()))));
    ok('late enabled settings still install ad UI cosmetics after ' + route, ctx.document.__lastStyle?.textContent.includes('ytd-ad-slot-renderer'));
  }
  {
    const ctx = newCtx('{}'); ctx.window.__wardenOneYouTubePause = 1; runModule(ctx, null);
    ctx.window.ytInitialPlayerResponse = coldSample();
    const bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    bridge.sendConfig({ enabled: true, scriptletEngine: true });
    ok('bootstrap assigned before settings is pruned when first read after authenticated activation', adsGone(ctx.window.ytInitialPlayerResponse));
  }
  {
    const ctx = newCtx(JSON.stringify(coldSample()));
    let sent = null;
    const raw = new FakeResponse(JSON.stringify(coldSample()), { status: 200 });
    ctx.self.fetch = (_url, init) => { sent = init.body; return Promise.resolve(raw); };
    ctx.window.__wardenOneYouTubePause = 1;
    runModule(ctx, null);
    const body = JSON.stringify({ context: { client: { clientName: 'WEB' } }, playbackContext: { contentPlaybackContext: {} } });
    const pending = ctx.self.fetch('https://www.youtube.com/youtubei/v1/player', { method: 'POST', body });
    const initial = coldSample(); ctx.window.ytInitialPlayerResponse = initial;
    ok('a paused page passes bootstrap and JSON player data through before its settings', !adsGone(initial) && !adsGone(ctx.JSON.parse(JSON.stringify(coldSample()))));
    const bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    bridge.sendConfig({ enabled: true, scriptletEngine: false });
    ok('a paused fresh document sends the original player request and response', sent === body && await pending === raw);
    ok('paused configuration never retroactively rewrites consumed bootstrap data', !adsGone(initial) && streamingIntact(initial));
    ctx.__postWindowMessage({ source: 'wardenone', kind: 'config', token: bridge.token, overrides: { scriptletEngine: true } });
    ok('an unsigned enable cannot change a paused player', !adsGone(ctx.JSON.parse(JSON.stringify(coldSample()))));
  }
  {
    let receivedBody = "";
    const ctx = newCtx(JSON.stringify(coldSample()));
    ctx.self.fetch = function (_url, init) {
      receivedBody = init && init.body;
      return Promise.resolve(new FakeResponse(JSON.stringify(coldSample()), { status: 200 }));
    };
    runModule(ctx);
    const bridge = ctx.__bridge || auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    bridge.sendConfig({ enabled: false });
    const body = { context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "off", playbackContext: { contentPlaybackContext: {} } };
    const resp = await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", { method: "POST", body: JSON.stringify(body) });
    const sent = JSON.parse(receivedBody);
    const rawResponse = JSON.parse(await resp.text());
    ok("master off leaves /player request body untouched", !sent.params && !sent.playbackContext.contentPlaybackContext.lactMilliseconds);
    ok("master off leaves player response ads intact", rawResponse.adPlacements && rawResponse.playerAds && rawResponse.adSlots);
    const initialPlayer = coldSample();
    ctx.window.ytInitialPlayerResponse = initialPlayer;
    ok("master off leaves cold-load bootstrap player data unchanged", !adsGone(initialPlayer)
      && initialPlayer.adPlacements && initialPlayer.playerAds && initialPlayer.adSlots && streamingIntact(initialPlayer));
    const initialData = { playerResponse: coldSample() };
    ctx.window.ytInitialData = initialData;
    ok("master off leaves cold-load nested bootstrap data unchanged", initialData.playerResponse.adPlacements
      && initialData.playerResponse.playerAds && initialData.playerResponse.adSlots && streamingIntact(initialData.playerResponse));
    bridge.sendConfig({ enabled: true });
    const resumed = await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", { method: "POST", body: JSON.stringify(body) });
    ok("signed master on restores response pruning", adsGone(JSON.parse(await resumed.text())));
    ok("signed master on restores request shaping", !!JSON.parse(receivedBody).params);
  }

  {
    const ctx = newCtx(JSON.stringify(coldSample()));
    runModule(ctx, { enabled: true, scriptletEngine: false });
    const bridge = ctx.__bridge || auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    const prunes = () => adsGone(ctx.JSON.parse(JSON.stringify(coldSample())));
    bridge.sendConfig({ enabled: true, scriptletEngine: false });
    ok("YouTube site pause preserves player ads and streaming data", !prunes());
    const original = await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x");
    const originalData = JSON.parse(await original.text());
    ok("YouTube site pause leaves the media response and streaming URLs intact", !adsGone(originalData) && streamingIntact(originalData));
    bridge.sendConfig({ enabled: true });
    ok("a master-only update does not undo the YouTube site pause", !prunes());
    bridge.sendConfig({ scriptletEngine: true });
    ok("resuming YouTube protection waits for the requested reload", !prunes());
    const reloaded = newCtx('{}'); runModule(reloaded);
    ok("a new document applies the restored YouTube setting", adsGone(reloaded.JSON.parse(JSON.stringify(coldSample()))));
    bridge.sendConfig({ enabled: false });
    bridge.sendConfig({ scriptletEngine: true });
    ok("a YouTube-only update cannot enable a disabled master", !prunes());
  }

  {
    for (const field of ['enabled', 'scriptletEngine']) for (const delayBody of [false, true]) {
      let release;
      const raw = new FakeResponse(JSON.stringify(coldSample()), { status: 200 });
      const ctx = newCtx("{}");
      if (delayBody) raw.text = () => new Promise(resolve => { release = () => resolve(raw._t); });
      ctx.self.fetch = () => delayBody ? Promise.resolve(raw) : new Promise(resolve => { release = () => resolve(raw); });
      runModule(ctx);
      const bridge = ctx.__bridge || auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
      const pending = ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x");
      if (delayBody) await Promise.resolve();
      bridge.sendConfig({ [field]: false });
      release();
      const response = await pending;
      ok(field + " change keeps the in-flight " + (delayBody ? "response body" : "response") + " consistent with its request",
        field === 'enabled' ? response === raw : adsGone(JSON.parse(await response.text())));
    }
  }

  console.log("22) authenticated configuration:");
  {
    const protecting = ctx => adsGone(ctx.JSON.parse(JSON.stringify(coldSample())));
    const ctx = newCtx("{}");
    runModule(ctx);
    const fake = { source: "wardenone", kind: "config", token: "attacker-picked", overrides: { enabled: false } };
    ctx.__postWindowMessage({ source: "wardenone-handshake", token: fake.token });
    ctx.__postWindowMessage(fake);
    ok("a fake window handshake and unsigned config cannot disable pruning", protecting(ctx));
    const foreign = auth.handshake(() => {}, ctx.__postWindowMessage, { token: fake.token });
    foreign.sendConfig({ enabled: false });
    ok("a self-signed config without the document-start key is rejected", protecting(ctx));
    const bridge = ctx.__bridge || auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    const genuine = auth.configMessage(bridge.signer, bridge.token, { enabled: false });
    for (const [name, change] of [
      ["missing MAC", { mac: undefined }], ["invalid MAC", { mac: "0".repeat(64) }],
      ...[undefined, null, [], "config"].map(overrides => ["invalid payload " + JSON.stringify(overrides), { overrides }]),
      ["modified payload", { overrides: { enabled: false, changed: true } }],
      ["wrong token", { token: "another-frame" }], ["wrong source", { source: "page" }],
      ["wrong message kind", { kind: "dispose" }], ["advanced unsigned sequence", { seq: 1000000, mac: "0".repeat(64) }],
      ...[0, -1, 0.5, "1", NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map(seq => ["invalid sequence " + seq, { seq }]),
    ]) {
      ctx.__postWindowMessage({ ...genuine, ...change });
      ok(name + " cannot disable pruning", protecting(ctx));
    }
    ctx.__postWindowMessage(genuine, {});
    ok("a config from another window is rejected", protecting(ctx));
    ctx.__dispatchDocument("wo-key", { token: foreign.token, key: foreign.key });
    foreign.sendConfig({ enabled: false });
    ok("a replacement key cannot take over an established channel", protecting(ctx));
    ctx.__postWindowMessage(genuine);
    ok("rejected messages do not consume a genuine config sequence", !protecting(ctx));
    bridge.sendConfig({ enabled: true });
    ctx.__postWindowMessage(genuine);
    ok("replaying an older signed disable cannot undo a newer enable", protecting(ctx));
    const changedSequence = { ...genuine, seq: bridge.signer.seq + 1 };
    ctx.__postWindowMessage(changedSequence);
    ok("changing a replay's sequence invalidates its MAC", protecting(ctx));
    const snapshot = auth.configMessage(bridge.signer, bridge.token, { enabled: true });
    let reads = 0;
    snapshot.overrides = { get enabled() { return ++reads === 1; } };
    ctx.__postWindowMessage(snapshot);
    ok("only the authenticated payload snapshot is applied", protecting(ctx) && reads === 1);
    const duplicate = auth.configMessage(bridge.signer, bridge.token, { enabled: true });
    ctx.__postWindowMessage(duplicate);
    let applied = 0;
    duplicate.overrides = { toJSON() { applied++; return { enabled: true }; } };
    ctx.__postWindowMessage(duplicate);
    ok("an exact duplicate is rejected before its payload is inspected", applied === 0 && protecting(ctx));
    bridge.sendConfig({ enabled: false });
    ok("later signed toggles still work after rejected replays", !protecting(ctx));
    const late = newCtx("{}");
    const lateBridge = auth.handshake(() => {}, late.__postWindowMessage);
    let replays = 0;
    late.document.addEventListener("wo-bridge-replay", () => {
      replays++;
      late.__dispatchDocument("wo-key", { token: lateBridge.token, key: lateBridge.key });
      lateBridge.sendConfig({ enabled: false, scriptletEngine: true });
    });
    vm.runInContext(src, late);
    ok("a module loaded after the bridge obtains authenticated config through replay", replays === 1 && !protecting(late));
    lateBridge.sendConfig({ enabled: true });
    ok("replayed initialization preserves later legitimate toggles", protecting(late));
    const invalidKey = newCtx("{}");
    runModule(invalidKey, null);
    invalidKey.__dispatchDocument("wo-key", { token: "forged", key: "not-a-key" });
    const validKey = auth.handshake(invalidKey.__dispatchDocument, invalidKey.__postWindowMessage);
    validKey.sendConfig({ enabled: false, scriptletEngine: true });
    ok("malformed key handoffs cannot poison legitimate initialization", !protecting(invalidKey));
  }
  for (const [name, change, startsOn] of [
    ["completed page", doc => { doc.readyState = "complete"; }, false],
    ["existing body", doc => { doc.body = {}; }, false],
    ["executable script", doc => { doc.documentElement.getElementsByTagName = () => [{ localName: "script", attributes: [] }]; }, true],
    ["event-handler attribute", doc => { doc.documentElement.attributes = [{ name: "onload" }]; }, true],
  ]) {
    const ctx = newCtx("{}");
    change(ctx.document);
    runModule(ctx, null);
    const protecting = () => adsGone(ctx.JSON.parse(JSON.stringify(coldSample())));
    ok(name + (startsOn ? " still starts protected" : " does not start protection by itself"), protecting() === startsOn);
    const forged = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    forged.sendConfig({ enabled: !startsOn, scriptletEngine: !startsOn });
    ok(name + " cannot establish a key or change player handling", protecting() === startsOn);
  }

  {
    /* Exercise the shipped parent-frame fetch patch, including same-origin sandboxes without scripts.
       Only inaccessible opaque origins may be skipped; Chrome’s injection warning is unrelated. */
    const guard = /var opaqueOrigin = ([^;]+);/.exec(src);
    ok("the sandbox guard is in the iframe proxy", !!guard);
    ok("the old allow-scripts skip is gone", !/var scriptsBlocked =/.test(src));
    if (guard) {
      const skips = new Function("sandboxAttr", "return " + guard[1] + ";");
      ok("an ordinary about:blank frame still gets our fetch", skips(null) === false);
      ok("a same-origin frame that cannot run scripts gets it too", skips("allow-same-origin") === false);
      ok("and when allow-same-origin is not first", skips("allow-forms allow-same-origin") === false);
      ok("a same-origin frame that can run scripts gets it", skips("allow-scripts allow-same-origin") === false);
      ok("a fully sandboxed frame is left alone: its origin is opaque", skips("") === true);
      ok("so is one that may run scripts but is not same-origin", skips("allow-scripts allow-popups") === true);
      /* Substring matching would read allow-same-origin-extra as permission. */
      ok("a lookalike token does not count as permission", skips("allow-same-origin-extra") === true);
      /* Unreadable attribute must fall toward hooking: failing the other way
         silently stops hooking every about:blank frame, which is the thing this
         proxy exists for. Two suite checks caught exactly that. */
      ok("an unreadable sandbox attribute does not disable the hook", skips(undefined) === false);
    }
  }

  const isProtecting = (ctx) => adsGone(ctx.JSON.parse(JSON.stringify(coldSample())));
  const pausedPage = (ctx) => { ctx.window.__wardenOneYouTubePause = 1; return ctx; };

  console.log("23) protection is on before any settings arrive:");
  {
    const ctx = newCtx(JSON.stringify(coldSample()));
    runModule(ctx, null);
    ctx.window.ytInitialPlayerResponse = coldSample();
    ok("a bootstrap read before any settings is pruned", adsGone(ctx.window.ytInitialPlayerResponse));
    const response = await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x");
    ok("later player responses are pruned too", adsGone(JSON.parse(await response.text())));
    ok("ad boxes are hidden from the start", !!ctx.document.__lastStyle);
    ok("nothing readable is left for the page", ctx.window.__wardenOneYouTubePause === undefined
      && !Object.keys(ctx.window).some((key) => /pause|arm/i.test(key)));
  }
  for (const [name, overrides, on] of [
    ["signed settings that agree", { enabled: true, scriptletEngine: true }, true],
    ["settings with the master switch off", { enabled: false, scriptletEngine: true }, false],
    ["settings with YouTube ads allowed", { enabled: true, scriptletEngine: false }, false],
    ["settings that allow this site", { enabled: true, scriptletEngine: true, allowlist: ["youtube.com"] }, false],
    ["settings with an empty allowlist", { enabled: true, scriptletEngine: true, allowlist: [] }, true],
    ["an update that says nothing about YouTube", { enabled: true }, true],
  ]) {
    const ctx = newCtx("{}");
    runModule(ctx, null);
    auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage).sendConfig(overrides);
    ok(name + " leave it " + (on ? "on" : "off"), isProtecting(ctx) === on);
  }
  {
    const ctx = newCtx("{}");
    runModule(ctx, null);
    const bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    bridge.sendConfig({ enabled: true, scriptletEngine: true });
    bridge.sendConfig({ enabled: true, scriptletEngine: false });
    ok("only the first settings decide, so one page never mixes both states", isProtecting(ctx));
  }
  for (const [name, change] of [
    ["finished page", (doc) => { doc.readyState = "complete"; }],
    ["page with a body", (doc) => { doc.body = {}; }],
  ]) {
    const ctx = newCtx("{}");
    change(ctx.document);
    runModule(ctx, null);
    ok("a copy put into a " + name + " waits for signed settings", !isProtecting(ctx));
  }

  console.log("23b) a paused or allowed YouTube is left alone from the start:");
  for (const before of [true, false]) {
    const ctx = newCtx(JSON.stringify(coldSample()));
    if (before) pausedPage(ctx);
    runModule(ctx, null);
    if (!before) pausedPage(ctx);
    const where = before ? "before" : "after";
    ok("a pause placed " + where + " the engine is consumed", ctx.window.__wardenOneYouTubePause === undefined);
    const initial = coldSample();
    ctx.window.ytInitialPlayerResponse = initial;
    ok("and the player data is untouched", !adsGone(ctx.window.ytInitialPlayerResponse));
    const response = await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x");
    ok("as is the reply to a player request", !adsGone(JSON.parse(await response.text())));
  }
  {
    const ctx = pausedPage(newCtx("{}"));
    runModule(ctx, null);
    auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage).sendConfig({ enabled: true, scriptletEngine: true });
    ok("signed settings still switch a page on when its pause is out of date", isProtecting(ctx));
  }
  {
    /* Another extension may add a node before any page script; that must not refuse the pause. */
    const ctx = newCtx("{}");
    const nodes = [{ localName: "script", attributes: [] }];
    ctx.document.getElementsByTagName = () => nodes;
    ctx.document.documentElement.getElementsByTagName = () => nodes;
    runModule(ctx, null);
    ok("another extension's early script does not stop protection starting", ctx.document.__lastStyle && isProtecting(ctx));
    pausedPage(ctx);
    ok("or a pause from being accepted", !isProtecting(ctx));
  }
  {
    const ctx = newCtx("{}");
    const nodes = [];
    ctx.document.getElementsByTagName = () => nodes;
    ctx.document.documentElement.getElementsByTagName = () => nodes;
    runModule(ctx, null);
    nodes.push({ localName: "script", attributes: [] });
    ctx.window.__wardenOneYouTubePause = 1;
    ok("a page script cannot pause protection itself", isProtecting(ctx));
  }
  {
    const ctx = newCtx("{}");
    runModule(ctx, null);
    ctx.document.body = {};
    ctx.window.__wardenOneYouTubePause = 1;
    ok("nor can a page that already has a body", isProtecting(ctx));
  }
  {
    const ctx = newCtx("{}");
    runModule(ctx, null);
    ctx.__dispatchDocument("DOMContentLoaded");
    ok("the pause slot is gone once the page has loaded", !Object.prototype.hasOwnProperty.call(ctx.window, "__wardenOneYouTubePause"));
  }

  console.log("24) a page still paused just after YouTube was switched on reloads once at most:");
  {
    const late = (opts = {}) => {
      const ctx = newCtx(JSON.stringify(coldSample()));
      let reloads = 0;
      ctx.location.reload = () => { reloads++; };
      ctx.performance = { now: () => opts.age || 2300, getEntriesByType: () => [{ type: opts.navType || "navigate" }] };
      ctx.navigator = { userActivation: { hasBeenActive: !!opts.touched } };
      if (opts.paused !== false) pausedPage(ctx);
      runModule(ctx, null);
      /* The page reads its player data, which is what settles how this visit is handled. */
      if (!opts.settingsFirst) { ctx.window.ytInitialPlayerResponse = coldSample(); void ctx.window.ytInitialPlayerResponse; }
      const bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
      bridge.sendConfig(opts.config || { enabled: true, scriptletEngine: true });
      if (opts.settingsFirst) ctx.window.ytInitialPlayerResponse = coldSample();
      return { ctx, bridge, reloads: () => reloads };
    };
    const ordinary = late({ paused: false });
    ok("an ordinary page with late settings is protected and never reloaded",
      adsGone(ordinary.ctx.window.ytInitialPlayerResponse) && ordinary.reloads() === 0);
    ok("nor is a restored tab", late({ paused: false, navType: "back_forward" }).reloads() === 0);
    const stale = late();
    ok("the page left as YouTube served it is not half handled", !adsGone(stale.ctx.window.ytInitialPlayerResponse));
    ok("and is reloaded once settings say AdShield is on", stale.reloads() === 1);
    stale.bridge.sendConfig({ enabled: true, scriptletEngine: true });
    ok("a second settings message does not reload it again", stale.reloads() === 1);
    ok("a page that is itself a reload is left alone, so it cannot loop", late({ navType: "reload" }).reloads() === 0);
    ok("a page the reader has already used is not interrupted", late({ touched: true }).reloads() === 0);
    ok("nor one that has been open a while", late({ age: 45000 }).reloads() === 0);
    ok("AdShield switched off means there is nothing to recover", late({ config: { enabled: true, scriptletEngine: false } }).reloads() === 0);
    ok("a paused WardenOne is not reloaded either", late({ config: { enabled: false, scriptletEngine: true } }).reloads() === 0);
    ok("nor an allowed YouTube", late({ config: { enabled: true, scriptletEngine: true, allowlist: ["youtube.com"] } }).reloads() === 0);
    const onTime = late({ settingsFirst: true });
    ok("settings that arrive in time need no reload", onTime.reloads() === 0 && adsGone(onTime.ctx.window.ytInitialPlayerResponse));
  }

  console.log("25) background visibility:");
  {
    const hiddenPage = () => {
      const ctx = newCtx(JSON.stringify(coldSample()));
      const state = { visible: "hidden", listeners: [] };
      Object.defineProperty(ctx.document, "visibilityState", { configurable: true, get: () => state.visible });
      const add = ctx.document.addEventListener;
      ctx.document.addEventListener = (t, fn, opts) => { if (t === "visibilitychange") state.listeners.push(fn); return add(t, fn, opts); };
      ctx.document.removeEventListener = (t, fn) => { state.listeners = state.listeners.filter((f) => f !== fn); };
      state.show = () => { state.visible = "visible"; state.listeners.slice().forEach((fn) => fn()); };
      return { ctx, state };
    };
    const hidden = hiddenPage();
    runModule(hidden.ctx);
    hidden.ctx.JSON.stringify({ videoId: "abc", context: { client: { clientName: "WEB" } }, playbackContext: { contentPlaybackContext: {} } });
    ok("hidden restored tab does not force visibilityState to visible", hidden.ctx.document.visibilityState === "hidden");

    const deferred = hiddenPage();
    let reloads = 0;
    deferred.ctx.location.reload = () => { reloads++; };
    deferred.ctx.performance = { now: () => 45000, getEntriesByType: () => [{ type: "navigate" }] };
    deferred.ctx.navigator = { userActivation: { hasBeenActive: false } };
    pausedPage(deferred.ctx);
    runModule(deferred.ctx, null);
    deferred.ctx.window.ytInitialPlayerResponse = coldSample();
    void deferred.ctx.window.ytInitialPlayerResponse;
    auth.handshake(deferred.ctx.__dispatchDocument, deferred.ctx.__postWindowMessage).sendConfig({ enabled: true, scriptletEngine: true });
    ok("a background page with an out of date pause waits while hidden", reloads === 0);
    deferred.state.show();
    ok("and reloads once when first focused", reloads === 1);
  }

  console.log("26) the worker registers the pause only where YouTube is off, paused or allowed:");
  {
    const worker = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), "background.js"), "utf8");
    const grab = (name) => {
      const at = worker.search(new RegExp("(?:async )?function " + name + "\\("));
      return worker.slice(at, worker.indexOf("\n}\n", at) + 3);
    };
    const constants = worker.match(/const YOUTUBE_(?:PAUSE|LEGACY)[^\n]+/g).join("\n");
    const registry = new Map();
    const calls = [];
    const scripting = {
      getRegisteredContentScripts: async ({ ids }) => ids.filter((id) => registry.has(id)).map((id) => registry.get(id)),
      registerContentScripts: async ([d]) => { calls.push("register"); if (registry.has(d.id)) throw new Error("duplicate"); registry.set(d.id, { ...d, matches: [...d.matches].reverse() }); },
      updateContentScripts: async ([d]) => { calls.push("update"); registry.set(d.id, { ...d, matches: [...d.matches].reverse() }); },
      unregisterContentScripts: async ({ ids }) => { calls.push("unregister"); ids.forEach((id) => { if (!registry.delete(id)) throw new Error("missing " + id); }); },
    };
    const domains = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), "domain-utils.js"), "utf8");
    const psl = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), "psl-private.js"), "utf8");
    const box = { chrome: { scripting }, console: { warn: (...args) => calls.push("warn " + args[1]) }, URL };
    box.self = box; box.globalThis = box;
    vm.createContext(box);
    vm.runInContext([psl, domains, constants, grab("ipv4FromMappedIpv6"), grab("normalizeIpLiteral"), grab("isLocalOrPrivateHost"), grab("normalizeAllowlistHost"), grab("normalizeAllowlistHosts"), grab("activeAllowlist"),
      grab("youtubePauseMatches"), grab("reconcileYouTubePauseInjection"),
      "globalThis.api = { youtubePauseMatches, reconcileYouTubePauseInjection };"].join("\n"), box);
    const matches = (cfg) => [...box.api.youtubePauseMatches(cfg)];
    const all = ["*://*.youtube-nocookie.com/*", "*://*.youtube.com/*", "*://*.youtube.googleapis.com/*"];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    ok("nothing is paused by default", same(matches({}), []) && same(matches(undefined), []));
    ok("the master switch pauses every YouTube address", same(matches({ enabled: false }), all));
    ok("so does allowing YouTube ads", same(matches({ scriptletEngine: false }), all));
    ok("allowing youtube.com pauses only that", same(matches({ allowlist: ["youtube.com"] }), ["*://*.youtube.com/*"]));
    ok("allowing YouTube Music leaves the main site protected", same(matches({ allowlist: ["music.youtube.com"] }), ["*://*.music.youtube.com/*"]));
    ok("a temporary pass counts until it ends", same(matches({ allowlistUntil: { "youtube.com": Date.now() + 60000 } }), ["*://*.youtube.com/*"])
      && same(matches({ allowlistUntil: { "youtube.com": Date.now() - 1 } }), []));
    ok("a per site switch counts", same(matches({ siteOverrides: { "youtube.com": { scriptletEngine: false } } }), ["*://*.youtube.com/*"]));
    ok("other per site switches do not", same(matches({ siteOverrides: { "youtube.com": { antiAdblockShield: false, scriptletEngine: true } } }), []));
    ok("other sites and lookalikes do not", same(matches({ allowlist: ["example.com", "notyoutube.com", "youtube.com.evil.test"],
      siteOverrides: { "vimeo.com": { enabled: false } } }), []));

    registry.set("wo-youtube-arm", { id: "wo-youtube-arm", js: ["yt-adblock-arm.js"], matches: all });
    await box.api.reconcileYouTubePauseInjection({});
    ok("an older version's registration is removed", registry.size === 0 && same(calls, ["unregister"]));
    calls.length = 0;
    await box.api.reconcileYouTubePauseInjection({});
    ok("a protected YouTube needs no registration at all", calls.length === 0);
    await box.api.reconcileYouTubePauseInjection({ enabled: false });
    const entry = registry.get("wo-youtube-pause");
    ok("switching off registers the pause for the next page", !!entry && same(calls, ["register"]) && entry.world === "MAIN"
      && entry.runAt === "document_start" && entry.allFrames === true && entry.persistAcrossSessions === true && same(entry.js, ["yt-adblock-pause.js"]));
    await box.api.reconcileYouTubePauseInjection({ enabled: false });
    ok("and it is not written again when only the order differs", same(calls, ["register"]));
    await box.api.reconcileYouTubePauseInjection({ allowlist: ["youtube.com"] });
    ok("a narrower pause updates it", same(calls, ["register", "update"]) && same(registry.get("wo-youtube-pause").matches, ["*://*.youtube.com/*"]));
    await box.api.reconcileYouTubePauseInjection({});
    ok("switching back on removes it", registry.size === 0 && same(calls, ["register", "update", "unregister"]));
    ok("every pause address is one the engine runs on", (() => {
      const entry = require("../extension/manifest.json").content_scripts.find((c) => (c.js || []).includes("yt-adblock.js"));
      return entry && same([...entry.matches].sort(), all) && entry.run_at === "document_start" && entry.world === "MAIN";
    })());
    ok("the pause script only sets its own slot", (() => {
      const box2 = { window: {} };
      vm.runInNewContext(fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), "yt-adblock-pause.js"), "utf8"), box2);
      return same(box2.window, { __wardenOneYouTubePause: 1 });
    })());
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}
main();

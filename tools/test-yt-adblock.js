/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
// Runs the REAL yt-adblock.js in a mocked browser context and asserts the
// prune logic removes ad fields while preserving playback data.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const auth = require("./lib/wo-auth.js");

const src = fs.readFileSync(path.join(__dirname, "..", "yt-adblock.js"), "utf8");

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
      wrapperSelector.includes('ytd-rich-item-renderer:has(> #content > :is(ytd-ad-slot-renderer,')
        && wrapperSelector.includes('ytd-promoted-video-renderer))')
        && !wrapperSelector.includes(':only-child'));
    ok('ordinary video cards stay outside the wrapper selector',
      wrapperSelector.includes('> #content > :is(')
        && !wrapperSelector.includes('ytd-rich-grid-media')
        && css.includes('ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer'));
    ok('the full-width membership promotion collapses with its reserved feed space',
      css.includes('ytd-rich-section-renderer:has(ytd-brand-video-singleton-renderer),ytd-brand-video-singleton-renderer,'));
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
    ok("bootstrap received before authenticated config stays untouched", !adsGone(r));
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

  console.log("17) Player errors rotate through AdGuard recovery modes:");
  {
    let captured = null;
    const ctx = newCtx("{}");
    ctx.location.search = "?v=rot";
    ctx.self.fetch = function () { captured = arguments; return Promise.resolve(new FakeResponse("{}", { status: 200 })); };
    runModule(ctx);
    ctx.JSON.parse(JSON.stringify({ responseContext: {}, playabilityStatus: { status: "UNPLAYABLE" }, videoDetails: { videoId: "rot" } }));
    await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
      method: "POST",
      body: JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "rot", playbackContext: { contentPlaybackContext: {} } }),
    });
    const rotated = JSON.parse(captured[1].body);
    ok("UNPLAYABLE rotates -> params:8AUB", rotated.params === "8AUB");
    ok("UNPLAYABLE rotates -> clientScreen:CHANNEL", rotated.context.client.clientScreen === "CHANNEL");

    captured = null;
    const ctx2 = newCtx("{}");
    ctx2.location.search = "?v=login";
    ctx2.self.fetch = function () { captured = arguments; return Promise.resolve(new FakeResponse("{}", { status: 200 })); };
    runModule(ctx2);
    ctx2.JSON.parse(JSON.stringify({ responseContext: {}, playabilityStatus: { status: "LOGIN_REQUIRED" }, videoDetails: { videoId: "login" } }));
    await ctx2.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
      method: "POST",
      body: JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "login", playbackContext: { contentPlaybackContext: {} } }),
    });
    const login = JSON.parse(captured[1].body);
    ok("LOGIN_REQUIRED does not rotate past param_first", login.params === "eAFgAQ" && !login.context.client.clientScreen);

    for (const [label, input, reviver] of [
      ["escaped player error", '{"playabilityStatus":{"status":"\\u0055NPLAYABLE"},"videoDetails":{"videoId":"escaped"}}'],
      ["reviver-produced player error", '{"playabilityStatus":{"status":"RECOVER"},"videoDetails":{"videoId":"revived"}}',
        (key, value) => key === "status" ? "UNPLAYABLE" : value],
    ]) {
      captured = null;
      const errorCtx = newCtx("{}");
      errorCtx.location.search = "?v=" + JSON.parse(input).videoDetails.videoId;
      errorCtx.self.fetch = function () { captured = arguments; return Promise.resolve(new FakeResponse("{}", { status: 200 })); };
      runModule(errorCtx);
      errorCtx.JSON.parse(input, reviver);
      await errorCtx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
        method: "POST",
        body: JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, playbackContext: { contentPlaybackContext: {} } }),
      });
      ok(label + " still rotates", JSON.parse(captured[1].body).params === "8AUB");
    }

    // Fetch recovery stays on the failed video and ignores repeated parses.
    {
      const calls = [];
      const fetchCtx = newCtx("{}");
      fetchCtx.location.search = "?v=vidA";
      fetchCtx.self.fetch = function (url, init) {
        calls.push(JSON.parse(init.body));
        const body = calls.length === 1
          ? JSON.stringify({
              responseContext: {},
              playabilityStatus: {
                status: "ERROR",
                errorScreen: { playerErrorMessageRenderer: { reason: { simpleText: "Something went wrong." } } },
              },
              videoDetails: { videoId: "vidA" },
            })
          : JSON.stringify({ responseContext: {}, playabilityStatus: { status: "OK" }, videoDetails: { videoId: "vidB" } });
        return Promise.resolve(new FakeResponse(body, { status: 200 }));
      };
      runModule(fetchCtx);
      const request = (videoId) => fetchCtx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
        method: "POST",
        body: JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId, playbackContext: { contentPlaybackContext: {} } }),
      });
      const firstText = await (await request("vidA")).text();
      fetchCtx.JSON.parse(firstText);
      await request("vidB");
      fetchCtx.JSON.parse(firstText);
      await request("vidA");
      fetchCtx.location.search = "?v=vidB";
      fetchCtx.JSON.parse(firstText);
      await request("vidB");
      ok("prefetch does not inherit the current video's fallback", calls[1].params === "eAFgAQ");
      ok("fetch ERROR advances for the current video only once", calls[2].params === "8AUB" && calls[2].context.client.clientScreen === "CHANNEL");
      ok("a stale player error leaves the next video on its initial mode", calls[3].params === "eAFgAQ" && !calls[3].context.client.clientScreen);
    }

    {
      const scoped = newCtx("{}");
      let body;
      scoped.self.fetch = (url, init) => {
        body = JSON.parse(init.body);
        return Promise.resolve(new FakeResponse("{}", { status: 200 }));
      };
      runModule(scoped);
      scoped.JSON.parse('{"metadata":"UNPLAYABLE"}');
      scoped.JSON.parse('{"playabilityStatus":{"status":"UNPLAYABLE","reason":"This video is private.","errorScreen":{"playerErrorMessageRenderer":{}}},"videoDetails":{"videoId":"abc"}}');
      await scoped.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
        method: "POST",
        body: JSON.stringify({ context: { client: { clientName: "WEB" } }, videoId: "abc", playbackContext: { contentPlaybackContext: {} } }),
      });
      ok("unrelated data and restricted videos do not advance playback recovery", body.params === "eAFgAQ");
    }

    // LOGIN_REQUIRED carrying playerErrorMessageRenderer must still stay on param_first.
    {
      let loginCaptured = null;
      const loginCtx = newCtx("{}");
      loginCtx.location.search = "?v=login2";
      loginCtx.self.fetch = function () {
        loginCaptured = arguments;
        return Promise.resolve(new FakeResponse(JSON.stringify({
          responseContext: {},
          playabilityStatus: { status: "LOGIN_REQUIRED", errorScreen: { playerErrorMessageRenderer: {} } },
          videoDetails: { videoId: "login2" },
        }), { status: 200 }));
      };
      runModule(loginCtx);
      await loginCtx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
        method: "POST",
        body: JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "login2", playbackContext: { contentPlaybackContext: {} } }),
      });
      await loginCtx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
        method: "POST",
        body: JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "login2", playbackContext: { contentPlaybackContext: {} } }),
      });
      const parsed = JSON.parse(loginCaptured[1].body);
      ok("fetch LOGIN_REQUIRED with playerErrorMessageRenderer stays on param_first", parsed.params === "eAFgAQ" && !parsed.context.client.clientScreen);
    }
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

  console.log("19) missing transport snapshot never restarts healthy playback:");
  {
    const ctx = newCtx("{}");
    let loadCb = null;
    let loaded = null;
    ctx.location.href = "https://www.youtube.com/watch?v=healthy";
    ctx.location.search = "?v=healthy";
    const addWindowListener = ctx.window.addEventListener;
    ctx.window.addEventListener = function (ev, cb) { addWindowListener(ev, cb); if (ev === "load") loadCb = cb; };
    ctx.document.getElementById = function (id) {
      if (id !== "movie_player") return null;
      return { loadVideoById: (videoId, start) => { loaded = { videoId, start }; } };
    };
    ctx.document.querySelector = function (selector) {
      return selector === "#movie_player" ? ctx.document.getElementById("movie_player") : null;
    };
    ctx.MutationObserver = class { observe() {} };
    ctx.setTimeout = (cb) => { cb(); return 1; };
    runModule(ctx);
    if (loadCb) loadCb();
    await Promise.resolve();
    ok("no snapshot means no recovery reload", loaded === null);
  }

  console.log("20) backoffTimeMs snapshot triggers one bounded recovery:");
  {
    const ctx = newCtx("{}");
    let loadCb = null;
    let loaded = null;
    let captured = null;
    ctx.self.fetch = function () { captured = arguments; return Promise.resolve(new FakeResponse("{}", { status: 200 })); };
    ctx.location.href = "https://www.youtube.com/watch?v=back";
    ctx.location.search = "?v=back";
    const addWindowListener = ctx.window.addEventListener;
    ctx.window.addEventListener = function (ev, cb) { addWindowListener(ev, cb); if (ev === "load") loadCb = cb; };
    ctx.document.getElementById = function (id) {
      if (id !== "movie_player") return null;
      return {
        getPlayerResponse: () => ({ videoDetails: { videoId: "back" } }),
        getVideoData: () => ({ video_id: "back" }),
        loadVideoById: (videoId, start) => { loaded = { videoId, start }; },
      };
    };
    ctx.document.querySelector = function (selector) {
      return selector === "#movie_player" ? ctx.document.getElementById("movie_player") : null;
    };
    ctx.MutationObserver = class { observe() {} };
    ctx.setTimeout = (cb) => { cb(); return 1; };
    runModule(ctx);
    vm.runInContext("(function(){}).call({ requestNumber: 1, snapshot: { transport: { backoffTimeMs: 250 } } });", ctx);
    if (loadCb) loadCb();
    await Promise.resolve();
    ok("backoff snapshot reloads current video", loaded && loaded.videoId === "back" && loaded.start === 0);
    await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x", {
      method: "POST",
      body: JSON.stringify({ context: { client: { clientName: "WEB", userAgent: "UA" } }, videoId: "back", playbackContext: { contentPlaybackContext: {} } }),
    });
    const recovered = JSON.parse(captured[1].body);
    ok("backoff recovery enables params:eAFgAQ", recovered.params === "eAFgAQ");
    ok("backoff first recovery avoids clientScreen", !recovered.context.client.clientScreen);
  }

  console.log("21) master-off config makes YouTube hooks pass through:");
  for (const route of ['bootstrap', 'json', 'fetch', 'xhr']) {
    const ctx = newCtx('{}'); runModule(ctx, null);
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
    const ctx = newCtx('{}'); runModule(ctx, null);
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
    runModule(ctx, null);
    const body = JSON.stringify({ context: { client: { clientName: 'WEB' } }, playbackContext: { contentPlaybackContext: {} } });
    const pending = ctx.self.fetch('https://www.youtube.com/youtubei/v1/player', { method: 'POST', body });
    const initial = coldSample(); ctx.window.ytInitialPlayerResponse = initial;
    ok('before authenticated settings, bootstrap and JSON player data pass through', !adsGone(initial) && !adsGone(ctx.JSON.parse(JSON.stringify(coldSample()))));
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
  for (const [name, change] of [
    ["completed page", doc => { doc.readyState = "complete"; }],
    ["existing body", doc => { doc.body = {}; }],
    ["executable script", doc => { doc.documentElement.getElementsByTagName = () => [{ localName: "script", attributes: [] }]; }],
    ["event-handler attribute", doc => { doc.documentElement.attributes = [{ name: "onload" }]; }],
  ]) {
    const ctx = newCtx("{}");
    change(ctx.document);
    runModule(ctx);
    const forged = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    forged.sendConfig({ enabled: true, scriptletEngine: true });
    ok(name + " cannot establish a key or enable player modifications", !adsGone(ctx.JSON.parse(JSON.stringify(coldSample()))));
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

  console.log("23) the registered arm stands in for a late worker reply:");
  {
    /* Arm first, engine second: the bootstrap is read before any config, as it is when the
       worker is busy, and is pruned instead of latching AdShield off for the visit. */
    const ctx = newCtx(JSON.stringify(coldSample()));
    ctx.window.__wardenOneYouTubeArm = 1;
    runModule(ctx, null);
    ctx.window.ytInitialPlayerResponse = coldSample();
    ok("an arm placed before the engine prunes a bootstrap read before config", adsGone(ctx.window.ytInitialPlayerResponse));
    ok("and is consumed rather than left for the page", ctx.window.__wardenOneYouTubeArm === undefined);
    const response = await ctx.self.fetch("https://www.youtube.com/youtubei/v1/player?key=x");
    ok("later player responses are pruned too", adsGone(JSON.parse(await response.text())));
  }
  {
    const ctx = newCtx(JSON.stringify(coldSample()));
    runModule(ctx, null);
    ctx.window.__wardenOneYouTubeArm = 1;
    ctx.window.ytInitialPlayerResponse = coldSample();
    ok("an arm arriving after the engine works the same way", adsGone(ctx.window.ytInitialPlayerResponse));
  }
  {
    /* A page that ran first could plant the arm before a late re-injection; it is refused for
       the same reason a key offered then is. */
    const ctx = newCtx(JSON.stringify(coldSample()));
    ctx.document.body = {};
    ctx.window.__wardenOneYouTubeArm = 1;
    runModule(ctx, null);
    const initial = coldSample(); ctx.window.ytInitialPlayerResponse = initial;
    ok("an arm found after page scripts could have run is refused", !adsGone(ctx.window.ytInitialPlayerResponse));
  }
  {
    const ctx = newCtx(JSON.stringify(coldSample()));
    runModule(ctx, null);
    ctx.document.body = {};
    ctx.window.__wardenOneYouTubeArm = 1;
    ok("a page setting the arm itself is refused", !adsGone(ctx.JSON.parse(JSON.stringify(coldSample()))));
  }
  {
    /* Pausing everything still wins over an armed page. */
    const ctx = newCtx(JSON.stringify(coldSample()));
    ctx.window.__wardenOneYouTubeArm = 1;
    runModule(ctx, null);
    const bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
    bridge.sendConfig({ enabled: false });
    ok("a signed master pause still stops an armed engine", !adsGone(ctx.JSON.parse(JSON.stringify(coldSample()))));
  }

  console.log("24) a page that read its player data before any settings is reloaded once:");
  {
    /* Measured on a tab the browser restored at start-up: no arm (registered scripts were not
       loaded yet), player data read at ~0.9 s, settings at ~2.3 s. AdShield stayed off for the
       whole visit. */
    const late = (opts = {}) => {
      const ctx = newCtx(JSON.stringify(coldSample()));
      let reloads = 0;
      ctx.location.reload = () => { reloads++; };
      ctx.performance = { now: () => opts.age || 2300, getEntriesByType: () => [{ type: opts.navType || "back_forward" }] };
      ctx.navigator = { userActivation: { hasBeenActive: !!opts.touched } };
      runModule(ctx, null);
      /* The page reads its player data, which is what settles how this visit is handled. */
      if (!opts.settingsFirst) { ctx.window.ytInitialPlayerResponse = coldSample(); void ctx.window.ytInitialPlayerResponse; }
      const bridge = auth.handshake(ctx.__dispatchDocument, ctx.__postWindowMessage);
      bridge.sendConfig(opts.config || { enabled: true, scriptletEngine: true });
      if (opts.settingsFirst) ctx.window.ytInitialPlayerResponse = coldSample();
      return { ctx, bridge, reloads: () => reloads };
    };
    const restored = late();
    ok("the page left as YouTube served it is not half handled", !adsGone(restored.ctx.window.ytInitialPlayerResponse));
    ok("and is reloaded once settings say AdShield is on", restored.reloads() === 1);
    restored.bridge.sendConfig({ enabled: true, scriptletEngine: true });
    ok("a second settings message does not reload it again", restored.reloads() === 1);
    ok("a page that is itself a reload is left alone, so it cannot loop", late({ navType: "reload" }).reloads() === 0);
    ok("a page the reader has already used is not interrupted", late({ touched: true }).reloads() === 0);
    ok("nor one that has been open a while", late({ age: 45000 }).reloads() === 0);
    ok("AdShield switched off means there is nothing to recover", late({ config: { enabled: true, scriptletEngine: false } }).reloads() === 0);
    ok("a paused WardenOne is not reloaded either", late({ config: { enabled: false, scriptletEngine: true } }).reloads() === 0);
    const onTime = late({ settingsFirst: true });
    ok("settings that arrive in time need no reload", onTime.reloads() === 0 && adsGone(onTime.ctx.window.ytInitialPlayerResponse));
  }

  console.log("25) restored-tab YouTube error recovery and background visibility:");
  {
    const ctx = newCtx("{}");
    runModule(ctx);
    const makeReq = () => JSON.parse(ctx.JSON.stringify({
      videoId: "abc",
      context: { client: { clientName: "WEB" } },
      playbackContext: { contentPlaybackContext: {} },
    }));
    ok("starts in param_first", makeReq().params === "eAFgAQ");
    ctx.JSON.parse(JSON.stringify({
      videoDetails: { videoId: "abc" },
      playabilityStatus: {
        status: "ERROR",
        errorScreen: {
          playerErrorMessageRenderer: {
            reason: { simpleText: "Something went wrong. Please try again later." },
            subreason: { simpleText: "282054944" },
          },
        },
      },
    }));
    ok("Something went wrong. Please try again later. with playback ID rotates out of param_first", makeReq().params === "8AUB");

    const privCtx = newCtx("{}");
    runModule(privCtx);
    privCtx.JSON.parse(JSON.stringify({
      videoDetails: { videoId: "abc" },
      playabilityStatus: {
        status: "ERROR",
        errorScreen: {
          playerErrorMessageRenderer: {
            reason: { simpleText: "Something went wrong. Please try again later." },
            subreason: { simpleText: "This video is private" },
          },
        },
      },
    }));
    const afterPrivate = JSON.parse(privCtx.JSON.stringify({
      videoId: "abc",
      context: { client: { clientName: "WEB" } },
      playbackContext: { contentPlaybackContext: {} },
    }));
    ok("real non-recoverable subreason still does not rotate", afterPrivate.params === "eAFgAQ");

    const hiddenCtx = newCtx("{}");
    let visState = "hidden";
    const visListeners = [];
    Object.defineProperty(hiddenCtx.document, "visibilityState", {
      configurable: true,
      get: () => visState,
    });
    const origAdd = hiddenCtx.document.addEventListener;
    hiddenCtx.document.addEventListener = (t, fn, opts) => {
      if (t === "visibilitychange") visListeners.push(fn);
      return origAdd(t, fn, opts);
    };
    hiddenCtx.document.removeEventListener = (t, fn) => {
      const idx = visListeners.indexOf(fn);
      if (idx >= 0) visListeners.splice(idx, 1);
    };
    runModule(hiddenCtx);
    hiddenCtx.JSON.stringify({
      videoId: "abc",
      context: { client: { clientName: "WEB" } },
      playbackContext: { contentPlaybackContext: {} },
    });
    ok("hidden restored tab does not force visibilityState to visible", hiddenCtx.document.visibilityState === "hidden");

    const deferCtx = newCtx(JSON.stringify(coldSample()));
    let deferReloads = 0;
    let deferVis = "hidden";
    const deferVisListeners = [];
    Object.defineProperty(deferCtx.document, "visibilityState", {
      configurable: true,
      get: () => deferVis,
    });
    const origDeferAdd = deferCtx.document.addEventListener;
    deferCtx.document.addEventListener = (t, fn, opts) => {
      if (t === "visibilitychange") deferVisListeners.push(fn);
      return origDeferAdd(t, fn, opts);
    };
    deferCtx.document.removeEventListener = (t, fn) => {
      const idx = deferVisListeners.indexOf(fn);
      if (idx >= 0) deferVisListeners.splice(idx, 1);
    };
    deferCtx.location.reload = () => { deferReloads++; };
    deferCtx.performance = { now: () => 45000, getEntriesByType: () => [{ type: "back_forward" }] };
    deferCtx.navigator = { userActivation: { hasBeenActive: false } };
    runModule(deferCtx, null);
    deferCtx.window.ytInitialPlayerResponse = coldSample();
    void deferCtx.window.ytInitialPlayerResponse;
    const deferBridge = auth.handshake(deferCtx.__dispatchDocument, deferCtx.__postWindowMessage);
    deferBridge.sendConfig({ enabled: true, scriptletEngine: true });
    ok("hidden restored tab defers late-passthrough reload while hidden", deferReloads === 0);
    deferVis = "visible";
    deferVisListeners.slice().forEach((fn) => fn());
    ok("and reloads once when first focused", deferReloads === 1);
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}
main();

/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* YouTube module based on AdGuard’s Extension/filters/chromium/filter_2.txt, lines 37700–37732.
   Ports JSON pruning, anti-abnormality handling, iframe fetch/Request, SSAP and bounded recovery. */
(function () {
  "use strict";

  var YT_MODULE_VERSION = "1.0.4";
  if (window.__wardenOneYouTubeReadyVersion === YT_MODULE_VERSION) return;
  window.__wardenOneYouTubeVersion = YT_MODULE_VERSION;

  var realFetch = self.fetch;
  var realRequest = typeof Request === "function" ? Request : null;
  var realParse = JSON.parse;
  var realStringify = JSON.stringify;
  var woMasterEnabled = true;
  var woYoutubeEnabled = true;
  var woYoutubeConfigured = false;
  var woYoutubeAssumedOn = false;
  var woYoutubePassthroughStarted = false;
  var cosmeticStyle = null;
  var installSsapPushCapture = function () {};
  var restoreSsapPushCapture = function () {};

  /* AdShield reports the ad breaks it strips to the Site Dashboard's count, signed like every
     other page-world report so a page cannot inflate it: the bridge hands over its key at
     document_start, before any page script can run, and only the HMAC pads are kept. */
  /* AUTH-BEGIN: shared by MAIN-world receivers and the isolated bridge. */
  const __woAuth=(function(){
    const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    const U8=Uint8Array,U32=Uint32Array,D="0123456789abcdef";
    /* Derive HMAC pads before page scripts run. Signing must not call replaceable built-ins with key data;
       a patched string/typed-array method could otherwise capture the key. Message data is not secret. */
    function encode(text){
      const s=String(text),out=new U8(3*s.length+3);
      let n=0;
      for(let i=0;i<s.length;i++){
        let c=s.charCodeAt(i);
        if(c>=0xd800&&c<0xdc00&&i+1<s.length){const d=s.charCodeAt(i+1);if(d>=0xdc00&&d<0xe000){c=0x10000+((c-0xd800)<<10)+(d-0xdc00),i++}}
        if(c<0x80)out[n++]=c;
        else if(c<0x800)out[n++]=0xc0|(c>>6),out[n++]=0x80|(c&63);
        else if(c<0x10000)out[n++]=0xe0|(c>>12),out[n++]=0x80|((c>>6)&63),out[n++]=0x80|(c&63);
        else out[n++]=0xf0|(c>>18),out[n++]=0x80|((c>>12)&63),out[n++]=0x80|((c>>6)&63),out[n++]=0x80|(c&63)
      }
      return{b:out,n:n}
    }
    const rotr=(x,n)=>(x>>>n)|(x<<(32-n));
    function sha256(msg,len){
      const total=((len+9+63)>>6)<<6,padded=new U8(total);
      for(let i=0;i<len;i++)padded[i]=msg[i];
      padded[len]=0x80;
      const bits=len*8;
      padded[total-4]=(bits>>>24)&255,padded[total-3]=(bits>>>16)&255,padded[total-2]=(bits>>>8)&255,padded[total-1]=bits&255;
      const h=new U32(8),w=new U32(64);
      h[0]=0x6a09e667,h[1]=0xbb67ae85,h[2]=0x3c6ef372,h[3]=0xa54ff53a,h[4]=0x510e527f,h[5]=0x9b05688c,h[6]=0x1f83d9ab,h[7]=0x5be0cd19;
      for(let off=0;off<total;off+=64){
        for(let i=0;i<16;i++)w[i]=(padded[off+4*i]<<24)|(padded[off+4*i+1]<<16)|(padded[off+4*i+2]<<8)|padded[off+4*i+3];
        for(let i=16;i<64;i++){
          const s0=rotr(w[i-15],7)^rotr(w[i-15],18)^(w[i-15]>>>3),s1=rotr(w[i-2],17)^rotr(w[i-2],19)^(w[i-2]>>>10);
          w[i]=(w[i-16]+s0+w[i-7]+s1)|0
        }
        let a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],k=h[7];
        for(let i=0;i<64;i++){
          const S1=rotr(e,6)^rotr(e,11)^rotr(e,25),ch=(e&f)^(~e&g),t1=(k+S1+ch+K[i]+w[i])|0,S0=rotr(a,2)^rotr(a,13)^rotr(a,22),mj=(a&b)^(a&c)^(b&c),t2=(S0+mj)|0;
          k=g,g=f,f=e,e=(d+t1)|0,d=c,c=b,b=a,a=(t1+t2)|0
        }
        h[0]=(h[0]+a)|0,h[1]=(h[1]+b)|0,h[2]=(h[2]+c)|0,h[3]=(h[3]+d)|0,h[4]=(h[4]+e)|0,h[5]=(h[5]+f)|0,h[6]=(h[6]+g)|0,h[7]=(h[7]+k)|0
      }
      const out=new U8(32);
      for(let i=0;i<8;i++)out[4*i]=h[i]>>>24,out[4*i+1]=(h[i]>>>16)&255,out[4*i+2]=(h[i]>>>8)&255,out[4*i+3]=h[i]&255;
      return out
    }
    function hex(bytes){
      let s="";
      for(let i=0;i<32;i++)s+=D[bytes[i]>>4]+D[bytes[i]&15];
      return s
    }
    /* The key's two pad blocks, made once. Call it only where the page cannot have run yet (the
       wo-key hand-off at document_start) or cannot reach (the bridge's own world). */
    function key(keyHex){
      const s=String(keyHex||""),n=s.length>>1,raw=new U8(n);
      for(let i=0;i<n;i++)raw[i]=parseInt(s.substr(2*i,2),16)||0;
      const k=n>64?sha256(raw,n):raw,kl=n>64?32:n,ipad=new U8(64),opad=new U8(64);
      for(let i=0;i<64;i++){
        const b=i<kl?k[i]:0;
        ipad[i]=b^0x36,opad[i]=b^0x5c
      }
      return{i:ipad,o:opad}
    }
    function hmac(k,text){
      const pads="string"==typeof k?key(k):k,e=encode(text),n=e.n,data=e.b,inner=new U8(64+n),outer=new U8(96);
      for(let i=0;i<64;i++)inner[i]=pads.i[i],outer[i]=pads.o[i];
      for(let i=0;i<n;i++)inner[64+i]=data[i];
      const ih=sha256(inner,64+n);
      for(let i=0;i<32;i++)outer[64+i]=ih[i];
      return hex(sha256(outer,96))
    }
    /* Constant-time-enough equality for two short hex strings; a mismatch is not a secret. */
    function same(a,b){
      a=String(a||""),b=String(b||"");
      if(a.length!==b.length||!a.length)return!1;
      let diff=0;
      for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
      return 0===diff
    }
    /* A signed event's text: who sent it, its number, its type and a canonical form of its detail
       -- keys sorted, every value typed, every string length-prefixed -- so the page's world and
       the bridge's, which each hold their own copy of the detail, compute the same text from it. */
    function canon(v,depth){
      if(void 0===v)return"u";
      if(null===v)return"n";
      const t=typeof v;
      if("string"===t)return"s"+v.length+":"+v;
      if("number"===t)return"d"+String(v);
      if("boolean"===t)return v?"T":"F";
      if("object"!==t||depth>8)return"x";
      let s;
      if(Array.isArray(v)){
        s="[";
        for(let i=0;i<v.length&&i<256;i++)s+=canon(v[i],depth+1)+",";
        return s+"]"
      }
      const keys=Object.keys(v).sort();
      s="{";
      for(let i=0;i<keys.length&&i<256;i++)s+=keys[i].length+":"+keys[i]+"="+canon(v[keys[i]],depth+1)+",";
      return s+"}"
    }
    function eventText(src,seq,type,detail){
      return"event\n"+String(src)+"\n"+String(seq)+"\n"+String(type)+"\n"+canon(detail,0)
    }
    const parse=JSON.parse,stringify=JSON.stringify,isSafeInteger=Number.isSafeInteger,isArray=Array.isArray;
    function config(message,pads,lastSeq){
      try{
        const seq=message.seq;
        if(!pads||!isSafeInteger(seq)||seq<=lastSeq)return null;
        const payload=stringify(message.overrides);
        if(!payload||payload.length>1048576)return null;
        const overrides=parse(payload);
        if(!overrides||typeof overrides!=="object"||isArray(overrides))return null;
        if(!same(message.mac,hmac(pads,seq+"\nconfig\n"+payload)))return null;
        return{seq:seq,overrides:overrides}
      }catch(_){return null}
    }
    function pageCouldHaveRun(doc){
      try{
        if(doc.readyState!=="loading"||doc.body)return true;
        const root=doc.documentElement;
        if(!root)return false;
        const all=root.getElementsByTagName("*");
        if(all.length>64)return true;
        for(let i=-1;i<all.length;i++){
          const el=i<0?root:all[i];
          if(i>=0&&!/^(?:head|meta|title|link|style|base)$/.test(String(el.localName||"").toLowerCase()))return true;
          for(let j=0;el.attributes&&j<el.attributes.length;j++)if(/^on/i.test(String(el.attributes[j].name||"")))return true;
        }
        return false
      }catch(_){return true}
    }
    function configReceiver(){
      let token=null,pads=null,lastSeq=0;
      return{
        acceptKey(detail,doc){
          if(pads||!detail||typeof detail.token!=="string"||!detail.token||typeof detail.key!=="string"||!/^[0-9a-f]{64}$/i.test(detail.key)||pageCouldHaveRun(doc))return false;
          token=detail.token,pads=key(detail.key);
          return true
        },
        read(event,win){
          try{
            const message=event.data;
            if(event.source!==win||!message||message.source!=="wardenone"||message.kind!=="config"||token===null||message.token!==token)return null;
            const verified=config(message,pads,lastSeq);
            if(!verified)return null;
            lastSeq=verified.seq;
            return verified.overrides
          }catch(_){return null}
        }
      }
    }
    return{hmac:hmac,same:same,key:key,canon:canon,eventText:eventText,config:config,configReceiver:configReceiver,pageCouldHaveRun:pageCouldHaveRun}
  })();
  /* AUTH-END */
  var woKey = null;
  var woToken = "";
  var configReceiver = __woAuth.configReceiver();
  var adshieldEventSeq = 0;
  var adsCountedByVideo = Object.create(null);

  try {
    document.addEventListener("wo-key", function (e) {
      var d = e && e.detail;
      if (!configReceiver.acceptKey(d, document)) return;
      woToken = d.token;
      woKey = __woAuth.key(d.key);
    }, true);
  } catch (_) {}

  /* One count per video: the same player response can pass through JSON.parse and the fetch
     path both, so a video only ever adds what it has not already reported. */
  function noteAdsRemoved(count, videoId) {
    if (!count || !woKey || !woToken) return;
    var key = videoId || ("page:" + String(location.pathname || ""));
    var prior = adsCountedByVideo[key] || 0;
    if (count <= prior) return;
    adsCountedByVideo[key] = count;
    var detail = { count: count - prior };
    adshieldEventSeq += 1;
    try {
      document.dispatchEvent(new CustomEvent("wo-event", { detail: {
        token: woToken, type: "youtube_ads_removed", detail: detail, at: Date.now(),
        src: "adshield", eseq: adshieldEventSeq,
        emac: __woAuth.hmac(woKey, __woAuth.eventText("adshield", adshieldEventSeq, "youtube_ads_removed", detail))
      } }));
    } catch (_) {}
  }

  /* The ad breaks a player response schedules: each adPlacements entry is one break (pre-roll,
     a mid-roll, a post-roll); playerAds or adSlots without placements count as one. */
  function countPlayerAds(obj) {
    var n = 0;
    var add = function (pr) {
      if (!pr || typeof pr !== "object") return;
      if (Array.isArray(pr.adPlacements) && pr.adPlacements.length) n += pr.adPlacements.length;
      else if (pr.playerAds || pr.adSlots) n += 1;
    };
    add(obj);
    add(obj && obj.playerResponse);
    if (Array.isArray(obj)) {
      for (var i = 0; i < obj.length; i++) add(obj[i] && obj[i].playerResponse);
    }
    return n;
  }

  function masterEnabled() {
    return featureEnabled() && !woYoutubePassthroughStarted;
  }

  function featureEnabled() {
    return woYoutubeConfigured && woMasterEnabled !== false && woYoutubeEnabled !== false;
  }

  function setMasterEnabled(value) {
    woMasterEnabled = value !== false;
    if (!masterEnabled()) {
      restoreSsapPushCapture();
      restoreVisibility();
    } else {
      installSsapPushCapture();
    }
    if (featureEnabled()) applyCosmetics(); else removeCosmetics();
  }

  try {
    window.addEventListener("message", function (event) {
      var overrides = configReceiver.read(event, window);
      if (overrides) {
        /* Player bootstraps and requests must use one feature state until the requested reload. */
        if ((!woYoutubeConfigured || woYoutubeAssumedOn) && typeof overrides.scriptletEngine === "boolean") {
          /* The bridge leaves only this page's own host in the list, so any entry means "allowed". */
          var allowed = Array.isArray(overrides.allowlist) && overrides.allowlist.length > 0;
          woYoutubeEnabled = overrides.scriptletEngine && !allowed;
          woYoutubeConfigured = true;
          woYoutubeAssumedOn = false;
        }
        setMasterEnabled(typeof overrides.enabled === "boolean" ? overrides.enabled : woMasterEnabled);
        recoverFromLatePassthrough();
      }
    });
  } catch (_) {}

  /* Only a page that waited for its settings can miss its first player data: one opened just after
     YouTube was switched back on, while the pause below was still registered. Reload it once, only
     while fresh and untouched, and never after a reload, so this cannot loop. */
  var woYoutubeRecoveryTried = false;
  var woYoutubeRecoveryDeferred = false;
  function recoverFromLatePassthrough() {
    if (woYoutubeRecoveryTried || !woYoutubePassthroughStarted || !featureEnabled()) return;
    try {
      var nav = performance.getEntriesByType("navigation")[0];
      if (!nav || nav.type === "reload") { woYoutubeRecoveryTried = true; return; }
      if (navigator.userActivation && navigator.userActivation.hasBeenActive) { woYoutubeRecoveryTried = true; return; }
      if (document.prerendering) return;
      if (document.visibilityState === "hidden") {
        if (!woYoutubeRecoveryDeferred) {
          woYoutubeRecoveryDeferred = true;
          document.addEventListener("visibilitychange", function onVis() {
            if (document.visibilityState === "hidden") return;
            document.removeEventListener("visibilitychange", onVis);
            if (woYoutubeRecoveryTried || !woYoutubePassthroughStarted || !featureEnabled()) return;
            woYoutubeRecoveryTried = true;
            try {
              if (navigator.userActivation && navigator.userActivation.hasBeenActive) return;
              location.reload();
            } catch (_) {}
          });
        }
        return;
      }
      woYoutubeRecoveryTried = true;
      if (performance.now() > 30000) return;
      location.reload();
    } catch (_) { woYoutubeRecoveryTried = true; }
  }

  function parsedElementCount() {
    try { return document.getElementsByTagName("*").length; } catch (_) { return NaN; }
  }
  var elementsAtStart = parsedElementCount();
  /* Protection starts on, so a busy or sleeping worker can never leave a page unprotected. A copy
     put into a page that is already open waits for signed settings instead. */
  function assumeOn() {
    try { if (document.readyState !== "loading" || document.body) return; } catch (_) { return; }
    woYoutubeEnabled = true;
    woYoutubeConfigured = true;
    woYoutubeAssumedOn = true;
  }
  /* yt-adblock-pause.js is registered only where YouTube is switched off, paused or allowed, and
     sends this copy back to waiting for signed settings. Refused once the page has parsed anything,
     so a page script cannot use it. */
  function acceptPause() {
    if (!woYoutubeAssumedOn) return;
    if (parsedElementCount() !== elementsAtStart && __woAuth.pageCouldHaveRun(document)) return;
    woYoutubeConfigured = false;
    woYoutubeAssumedOn = false;
    setMasterEnabled(woMasterEnabled);
  }
  var pauseSlotLive = false;
  function dropPauseSlot() {
    if (!pauseSlotLive) return;
    pauseSlotLive = false;
    try { delete window.__wardenOneYouTubePause; } catch (_) {}
  }
  try {
    assumeOn();
    /* Static and registered scripts may run in either order. */
    if (Object.prototype.hasOwnProperty.call(window, "__wardenOneYouTubePause")) {
      delete window.__wardenOneYouTubePause;
      acceptPause();
    } else {
      Object.defineProperty(window, "__wardenOneYouTubePause", {
        configurable: true, enumerable: false,
        get: function () { return undefined; },
        set: function () { acceptPause(); dropPauseSlot(); },
      });
      pauseSlotLive = true;
      document.addEventListener("DOMContentLoaded", dropPauseSlot, { once: true });
    }
  } catch (_) {}

  var host = "";
  try { host = String(location.hostname || "").replace(/^www\./, "").toLowerCase(); } catch (_) {}
  // `host` has already had a leading `www.` removed. Keep the desktop request
  // recovery modes off m.youtube.com, which has its own lighter-weight body
  // stamping path below and is not compatible with desktop client params.
  var isDesktopWatch = host === "youtube.com";
  var isMobileWatch = host === "m.youtube.com";

  var PLAYER_RESPONSE_RE = /playlist\?list=|\/player(?!.*get_drm_license)|player\?|watch\?[tv]=|get_watch\?|get_video_info/i;
  var PLAYER_REQUEST_RE = /\/youtubei\/v1\/player(?:[?/]|$)|\/player\?/i;
  var RETRY_REQUEST_RE = /\/youtubei\/v1\/(?:player|get_watch)(?:\?|$)/i;
  var INITPLAYBACK_RE = /googlevideo\.com\/initplayback\?[^#]*source=youtube(?=[^#]*\bc=TVHTML5\b)(?=[^#]*\boad\b)/i;

  /* Both forms ask for the video without its ads. YouTube refuses one or the other at times. */
  var AD_FREE_PARAMS = ["eAFgAQ", "oAEBogYBLg"];
  var AS_WRITTEN = "";
  var preferredParams = AD_FREE_PARAMS[0];
  var writtenRequests = [];
  var visibilityDescriptor = null;

  try {
    if (typeof Document !== "undefined") {
      visibilityDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState");
    }
  } catch (_) {}

  function isObject(value) {
    return value !== null && typeof value === "object";
  }

  function own(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function currentUrl() {
    try { return String(location.href || ""); } catch (_) { return ""; }
  }

  function watchVideoId() {
    return new URLSearchParams(location.search).get("v");
  }

  function playerShapingAllowed() {
    var href = currentUrl();
    return isDesktopWatch &&
      href.indexOf("/shorts/") === -1 &&
      href.indexOf("youtube.com/tv") === -1 &&
      href.indexOf("youtube.com/embed/") === -1;
  }

  var everVisible = true;
  try { everVisible = !document || document.visibilityState !== "hidden"; } catch (_) { everVisible = true; }
  if (!everVisible) {
    try {
      document.addEventListener("visibilitychange", function onFirstVis() {
        if (document.visibilityState !== "hidden") {
          everVisible = true;
          document.removeEventListener("visibilitychange", onFirstVis);
        }
      });
    } catch (_) {}
  }

  function forceVisible() {
    if (!everVisible) return;
    try {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: function () { return "visible"; },
      });
    } catch (_) {}
  }

  function restoreVisibility() {
    try {
      if (visibilityDescriptor) Object.defineProperty(document, "visibilityState", visibilityDescriptor);
    } catch (_) {}
  }

  function playbackContexts(body) {
    var out = [];
    if (body && body.playbackContext) out.push(body.playbackContext);
    if (body && body.playerRequest && body.playerRequest.playbackContext) {
      out.push(body.playerRequest.playbackContext);
    }
    return out;
  }

  function ensureContentPlayback(ctx) {
    ctx.contentPlaybackContext = ctx.contentPlaybackContext || {};
    return ctx.contentPlaybackContext;
  }

  function setParams(body, params) {
    body.params = params;
    if (body.playerRequest && body.playerRequest.params !== params) body.playerRequest.params = params;
    if (body.playbackContext && body.playbackContext.params !== params) body.playbackContext.params = params;
  }

  function stripAppInstallData(body) {
    try {
      if ((body.playbackContext || body.playerRequest) &&
          body.context && body.context.client && body.context.client.configInfo) {
        delete body.context.client.configInfo.appInstallData;
      }
    } catch (_) {}
  }

  function currentPlayerStatus() {
    try {
      var mp = document.getElementById("movie_player");
      var pr = mp && mp.getPlayerResponse && mp.getPlayerResponse();
      return pr && pr.playabilityStatus && pr.playabilityStatus.status;
    } catch (_) {
      return "";
    }
  }

  function isAdFreeParams(params) {
    return AD_FREE_PARAMS.indexOf(params) !== -1;
  }

  function requestVideoId(body) {
    return String(body.videoId || (body.playerRequest && body.playerRequest.videoId) || "");
  }

  function paramHolders(body) {
    return [body, body.playerRequest, body.playbackContext];
  }

  /* YouTube shapes a draft first and copies it into the request it sends, so the values it wrote
     itself are only seen on the draft. Kept per video, for putting back if the request is refused. */
  function rememberWritten(body) {
    if (isAdFreeParams(body.params)) return;
    var videoId = requestVideoId(body);
    writtenRequests = writtenRequests.filter(function (entry) { return entry.videoId !== videoId; }).slice(-7);
    writtenRequests[writtenRequests.length] = { videoId: videoId, screen: body.context.client.clientScreen,
      params: paramHolders(body).map(function (part) {
        return isObject(part) && typeof part.params === "string" ? part.params : "";
      }) };
  }

  function writtenRequest(body) {
    var videoId = requestVideoId(body);
    return writtenRequests.filter(function (entry) { return entry.videoId === videoId; })[0] || { params: [] };
  }

  function restoreWrittenParams(body) {
    var written = writtenRequest(body);
    paramHolders(body).forEach(function (part, i) {
      if (!isObject(part) || !isAdFreeParams(part.params)) return;
      if (written.params[i]) part.params = written.params[i];
      else delete part.params;
    });
  }

  /* Another blocker in the browser, such as Brave's own, may set this screen on top of our params,
     and YouTube refuses the two together. We never shape a request that already had it. */
  function restoreWrittenScreen(body) {
    var client = body.context && body.context.client;
    if (!client || client.clientScreen !== "CHANNEL") return;
    var written = writtenRequest(body);
    if (written.screen) client.clientScreen = written.screen;
    else delete client.clientScreen;
  }

  function shapePlayerRequest(body) {
    try {
      if (!playerShapingAllowed() || !isObject(body) || Array.isArray(body)) return false;
      if (!body.context || !body.context.client) return false;
      var contexts = playbackContexts(body);
      if (!contexts.length) return false;
      var status = currentPlayerStatus();
      if (status === "LOGIN_REQUIRED" || status === "CONTENT_CHECK_REQUIRED") {
        restoreVisibility();
        return false;
      }
      if (body.context.client.clientScreen === "CHANNEL" || String(body.params || "").indexOf("YAHI") === 0) return false;
      rememberWritten(body);
      setParams(body, preferredParams);
      var stamp = String(Date.now());
      for (var i = 0; i < contexts.length; i++) ensureContentPlayback(contexts[i]).lactMilliseconds = stamp;
      stripAppInstallData(body);
      forceVisible();
      return true;
    } catch (_) {}
    return false;
  }

  function shapeOutboundText(text) {
    try {
      if (!playerShapingAllowed()) return null;
      if (typeof text !== "string") return null;
      if (text.indexOf("\"contentPlaybackContext\"") === -1 && text.indexOf("\"adSignalsInfo\"") === -1) return null;
      var body = realParse(text);
      if (!body || !body.context || !body.context.client) return null;
      return shapePlayerRequest(body) ? realStringify(body) : null;
    } catch (_) {
      return null;
    }
  }

  function stampMobileBody(body) {
    try {
      if (!isMobileWatch || !isObject(body) || !body.context || !body.context.client) return false;
      if (currentUrl().indexOf("/shorts/") !== -1 ||
          currentUrl().indexOf("youtube.com/tv") !== -1 ||
          currentUrl().indexOf("youtube.com/embed/") !== -1) return false;
      var contexts = playbackContexts(body);
      var stamp = String(Date.now());
      var changed = false;
      for (var i = 0; i < contexts.length; i++) {
        if (contexts[i].adPlaybackContext === undefined) {
          ensureContentPlayback(contexts[i]).lactMilliseconds = stamp;
          changed = true;
        }
      }
      return changed;
    } catch (_) {
      return false;
    }
  }

  function walkDelete(root, parts, index) {
    if (!isObject(root)) return;
    var part = parts[index];
    if (part === "[]") {
      if (Array.isArray(root)) {
        for (var i = 0; i < root.length; i++) walkDelete(root[i], parts, index + 1);
      }
      return;
    }
    if (part === "[-]") {
      if (!Array.isArray(root)) return;
      var rest = parts.slice(index + 1);
      for (var j = root.length - 1; j >= 0; j--) {
        if (resolvePath(root[j], rest, 0)) root.splice(j, 1);
      }
      return;
    }
    if (index === parts.length - 1) {
      if (own(root, part)) delete root[part];
      return;
    }
    walkDelete(root[part], parts, index + 1);
  }

  function resolvePath(root, parts, index) {
    if (!isObject(root)) return false;
    var value = root[parts[index]];
    if (index === parts.length - 1) return value !== undefined && value !== null && value !== false;
    return resolvePath(value, parts, index + 1);
  }

  var PRUNE_PATHS = [
    "playerResponse.adPlacements",
    "playerResponse.playerAds",
    "playerResponse.adSlots",
    "[].playerResponse.adPlacements",
    "[].playerResponse.playerAds",
    "[].playerResponse.adSlots",
    "adPlacements",
    "playerAds",
    "adSlots",
    "entries.[-].command.reelWatchEndpoint.adClientParams.isAd",
    "playerResponse.messages.[].youThereRenderer",
  ];

  /* A bare number: YouTube's own code for a passing fault. */
  function numericFault(status) {
    if (!isObject(status) || status.status !== "ERROR") return false;
    var renderer = status.errorScreen && status.errorScreen.playerErrorMessageRenderer;
    return /^[0-9]{6,}$/.test(subreasonText(renderer && renderer.subreason));
  }

  /* YouTube's page compares the details with a signature made while the ads were in them. When they differ it
     writes a numbered error over details that play. Only that write is refused; every other status lands. */
  function keepWorkingStatus(obj) {
    var status = obj.playabilityStatus, details = obj.videoDetails, refused = false;
    if (!isObject(status) || status.status !== "OK" || !isObject(details)) return;
    var held = Object.getOwnPropertyDescriptor(obj, "playabilityStatus");
    var heldDetails = Object.getOwnPropertyDescriptor(obj, "videoDetails");
    if (!held || held.get || !held.configurable || !heldDetails || !heldDetails.configurable) return;
    Object.defineProperty(obj, "playabilityStatus", {
      configurable: true,
      enumerable: true,
      get: function () { return status; },
      set: function (value) {
        refused = masterEnabled() && isObject(status) && status.status === "OK" && numericFault(value);
        if (!refused) status = value;
      },
    });
    Object.defineProperty(obj, "videoDetails", {
      configurable: true,
      enumerable: true,
      get: function () { return details; },
      set: function (value) {
        if (refused && value === undefined) refused = false;
        else details = value;
      },
    });
  }

  function fixPlayerObject(obj) {
    if (!isObject(obj)) return;
    try { keepWorkingStatus(obj); } catch (_) {}
    try {
      if (obj.responseContext || obj.playabilityStatus) {
        delete obj.adSlots;
        delete obj.playerAds;
        delete obj.adPlacements;
      }
      var audio = obj.playerConfig && obj.playerConfig.audioConfig;
      var shouldFixMute = audio && audio.muteOnStart &&
        (currentUrl().indexOf("/watch") !== -1 || (obj.cards && !(obj.playabilityStatus && obj.playabilityStatus.miniplayer)));
      if (shouldFixMute) {
        delete audio.muteOnStart;
        if (obj.messages && obj.messages[0]) delete obj.messages[0].youThereRenderer;
      }
      if (obj.auxiliaryUi && obj.auxiliaryUi.messageRenderers) {
        delete obj.auxiliaryUi.messageRenderers.bkaEnforcementMessageViewModel;
      }
    } catch (_) {}
  }

  function pruneAdGuard(obj) {
    if (!masterEnabled() || !isObject(obj)) return obj;
    var adCount = 0;
    var videoId = "";
    try {
      adCount = countPlayerAds(obj);
      videoId = responseVideoId(obj) || (Array.isArray(obj) && obj[0] ? responseVideoId(obj[0]) : "");
    } catch (_) {}
    try {
      for (var i = 0; i < PRUNE_PATHS.length; i++) walkDelete(obj, PRUNE_PATHS[i].split("."), 0);
      fixPlayerObject(obj);
      fixPlayerObject(obj.playerResponse);
      if (Array.isArray(obj)) {
        for (var j = 0; j < obj.length; j++) {
          fixPlayerObject(obj[j] && obj[j].playerResponse);
        }
      }
    } catch (_) {}
    if (adCount) noteAdsRemoved(adCount, videoId);
    return obj;
  }

  function mightContainPlayerAds(obj) {
    if (!isObject(obj)) return false;
    return !!(
      obj.responseContext || obj.playabilityStatus || obj.playerResponse ||
      obj.adPlacements || obj.playerAds || obj.adSlots || obj.entries
    );
  }

  function responseVideoId(obj) {
    try {
      return (obj && obj.videoDetails && obj.videoDetails.videoId) ||
        (obj && obj.playerResponse && obj.playerResponse.videoDetails && obj.playerResponse.videoDetails.videoId) ||
        "";
    } catch (_) {
      return "";
    }
  }

  function subreasonText(sub) {
    if (!sub) return "";
    if (typeof sub === "string") return sub.trim();
    if (typeof sub.simpleText === "string") return sub.simpleText.trim();
    if (Array.isArray(sub.runs)) {
      var out = "";
      for (var i = 0; i < sub.runs.length; i++) {
        if (sub.runs[i] && typeof sub.runs[i].text === "string") out += sub.runs[i].text;
      }
      return out.trim();
    }
    return "";
  }

  function playerStatus(obj) {
    if (!isObject(obj)) return null;
    if (isObject(obj.playabilityStatus)) return obj.playabilityStatus;
    if (isObject(obj.playerResponse)) return playerStatus(obj.playerResponse);
    if (Array.isArray(obj)) {
      for (var i = 0; i < obj.length; i++) {
        if (isObject(obj[i]) && isObject(obj[i].playerResponse)) return playerStatus(obj[i].playerResponse);
      }
    }
    return null;
  }

  /* Judged by status, never by wording, which YouTube translates and changes. */
  function replyRefused(obj, resp) {
    if (resp && (resp.status === 400 || resp.status === 403)) return true;
    var status = playerStatus(obj);
    return !!status && (status.status === "ERROR" || status.status === "UNPLAYABLE");
  }

  function replyPlayable(obj) {
    var status = playerStatus(obj);
    return !!status && (status.status === "OK" || status.status === "LIVE_STREAM_OFFLINE");
  }

  function definePlain(name, value) {
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        enumerable: true,
        writable: true,
        value: value,
      });
    } catch (_) {}
  }

  function trapInitial(name) {
    try {
      var existing = window[name];
      if (existing !== undefined) {
        settleInitial(name, existing);
        return;
      }
      var pendingValue, assigned = false;
      Object.defineProperty(window, name, {
        configurable: true,
        enumerable: true,
        get: function () {
          return assigned ? settleInitial(name, pendingValue) : undefined;
        },
        set: function (value) { pendingValue = value; assigned = true; },
      });
    } catch (_) {}
  }

  function noteUnconfiguredPlayer(value) {
    if (woYoutubeConfigured || !isObject(value)) return;
    if (value.playabilityStatus || value.streamingData || value.playerResponse && value.playerResponse.playabilityStatus)
      woYoutubePassthroughStarted = true;
  }

  /* "90", "90s" or "1h2m3s"; undefined leaves the start to YouTube, which may resume the video. */
  function startSeconds() {
    var m = /^(?:([0-9]+)h)?(?:([0-9]+)m)?(?:([0-9]+)s?)?$/.exec(new URLSearchParams(location.search).get("t") || "");
    return m && m[0] ? (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0) : undefined;
  }

  function startVideoInPlace(videoId) {
    var seconds = startSeconds();
    var end = Date.now() + 10000;
    var tick = function () {
      var player = document.querySelector("#movie_player");
      if (player && typeof player.loadVideoById === "function") {
        try { if (watchVideoId() === videoId) player.loadVideoById(videoId, seconds); } catch (_) {}
      } else if (Date.now() <= end) setTimeout(tick, 200);
    };
    tick();
  }

  /* YouTube marks a passing fault with a bare number, unlike a removed or private video. */
  function passingFault(value) {
    if (!masterEnabled() || !playerShapingAllowed()) return false;
    try {
      var status = playerStatus(value);
      return location.pathname === "/watch" && !!watchVideoId() && numericFault(status);
    } catch (_) { return false; }
  }

  /* Every form was refused, so the error is on screen. The same video is asked for again with a fresh
     request, a few times and further apart, for as long as that error is what the player shows. */
  var FAULT_WAITS = [1500, 6000, 20000];
  var faultVideo = "";
  var faultTries = 0;
  function askAgainAfterFault(videoId) {
    if (faultVideo !== videoId) { faultVideo = videoId; faultTries = 0; }
    if (faultTries >= FAULT_WAITS.length) return;
    setTimeout(function () {
      try {
        var player = document.getElementById("movie_player");
        if (!videoId || watchVideoId() !== videoId || !passingFault(player.getPlayerResponse())) return;
        player.loadVideoById(videoId, player.getCurrentTime() || startSeconds());
      } catch (_) {}
    }, FAULT_WAITS[faultTries++]);
  }

  function tabHidden() {
    return (visibilityDescriptor && visibilityDescriptor.get ? visibilityDescriptor.get.call(document) : document.visibilityState) === "hidden";
  }

  /* The page draws its error screen from the faulty details, so they are held back, and its player is
     asked for the same video once, when the tab is in view. The page itself is never reloaded. */
  function askAgainInPlace() {
    var videoId = watchVideoId();
    var start = function () {
      if (document.readyState !== "complete" || tabHidden()) return;
      window.removeEventListener("load", start);
      document.removeEventListener("visibilitychange", start);
      startVideoInPlace(videoId);
    };
    window.addEventListener("load", start);
    document.addEventListener("visibilitychange", start);
  }

  var STREAM_RE = /^https:\/\/[^\/]+\.googlevideo\.com\/videoplayback\?/;
  var CHECKS_RE = /\/youtubei\/v1\/att\/log\b/;
  var checksSent = false;
  var firstStream = null;

  function expectFirstStream(details) {
    if (!isObject(details) || !playerShapingAllowed() || location.pathname !== "/watch" || !watchVideoId()) return;
    var from = details.playerConfig && details.playerConfig.playbackStartConfig;
    firstStream = {
      videoId: watchVideoId(),
      seconds: from && Number(from.startSeconds) || undefined,
      details: details,
      asked: false
    };
  }

  function askPastWait(first) {
    var began = Date.now();
    var end = began + 15000;
    var ask = function () {
      try {
        if (!masterEnabled() || watchVideoId() !== first.videoId || Date.now() > end) return;
        if (tabHidden()) {
          document.addEventListener("visibilitychange", ask, { once: true });
          return;
        }
        var player = document.getElementById("movie_player");
        var video = player && player.querySelector("video");
        if (!video || video.readyState > 0 || typeof player.loadVideoById !== "function") return;
        var state = player.getPlayerState();
        var loading = state === 3 || (state === -1 && !video.paused);
        /* Far into a video, YouTube can refuse a request made before its own page checks are done. */
        var tooSoon = first.seconds > 45 && !checksSent && Date.now() - began < 3000;
        if (!loading || tooSoon) {
          setTimeout(ask, 50);
          return;
        }
        first.asked = true;
        firstStream = first;
        player.loadVideoById(first.videoId, first.seconds);
      } catch (_) {}
    };
    ask();
  }

  /* A refused request stays refused, but the page's own details still work once their wait is over. */
  function returnToOwnDetails(first) {
    try {
      var player = document.getElementById("movie_player");
      if (!masterEnabled() || watchVideoId() !== first.videoId || player.querySelector("video").readyState > 0) return;
      player.loadVideoByPlayerVars({ video_id: first.videoId, start: first.seconds, raw_player_response: first.details });
    } catch (_) {}
  }

  /* Details made with an ad in them get a first stream reply with no video, only an order to wait for
     as long as the ad would last. Asking the player once more gets a stream without that wait. The
     reply's size is read from the browser's own timing list, so the stream itself is never touched. */
  function readFirstStream(url, resp) {
    var first = firstStream;
    if (!first || !resp || !resp.ok) return;
    var end = Date.now() + 3000;
    var look = function () {
      if (firstStream !== first) return;
      var entry = performance.getEntriesByName(url).pop();
      if (!entry) {
        if (Date.now() < end) setTimeout(look, 10);
        else firstStream = null;
      } else if (entry.encodedBodySize > 4096 || !entry.encodedBodySize) firstStream = null;
      else if (entry.encodedBodySize <= 512) {
        firstStream = null;
        if (first.asked) returnToOwnDetails(first);
        else askPastWait(first);
      }
    };
    look();
  }

  function settleInitial(name, value) {
    noteUnconfiguredPlayer(value);
    if (name === "ytInitialPlayerResponse") {
      try { expectFirstStream(value); } catch (_) {}
    }
    /* The first video's details arrive inside the page, where the retry in fetch cannot see them. */
    var fault = name === "ytInitialPlayerResponse" && passingFault(value);
    if (fault) askAgainInPlace();
    var settled = fault ? undefined : pruneAdGuard(value);
    definePlain(name, settled);
    return settled;
  }

  trapInitial("ytInitialPlayerResponse");
  trapInitial("ytInitialData");

  function urlFromInput(input) {
    try {
      return typeof input === "string" ? input : (input && input.url) || String(input || "");
    } catch (_) {
      return "";
    }
  }

  function isInitPlayback(url) {
    return INITPLAYBACK_RE.test(String(url || ""));
  }

  function shouldPruneUrl(url) {
    return PLAYER_RESPONSE_RE.test(String(url || ""));
  }

  function responseFromText(text, resp) {
    return new Response(text, {
      status: resp.status,
      statusText: resp.statusText,
      headers: resp.headers,
    });
  }

  /* A copy of the outgoing player request, in case YouTube refuses it. */
  function spareRequest(url, args) {
    try {
      if (!realRequest || !RETRY_REQUEST_RE.test(url) || !playerShapingAllowed()) return null;
      var input = args[0], init = args[1];
      if (init && init.body && typeof init.body.getReader === "function") return null;
      var copy = input && typeof input.clone === "function" ? input.clone() : input;
      return init || copy === input ? new realRequest(copy, init) : copy;
    } catch (_) { return null; }
  }

  function throughStream(data, stream) {
    return new Response(new Blob([data]).stream().pipeThrough(stream));
  }

  /* YouTube gzips the body before it builds the request. */
  function readRequest(request) {
    return request.arrayBuffer().then(function (buffer) {
      var head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
      var zipped = head[0] === 0x1f && head[1] === 0x8b;
      return (zipped ? throughStream(buffer, new DecompressionStream("gzip")) : new Response(buffer)).text()
        .then(function (text) { return { text: text, zipped: zipped }; });
    });
  }

  /* Another blocker may have wrapped JSON.stringify before us and would edit a retry again, so the
     objects are written out here and only single values go through it. */
  function plainJson(value) {
    if (Array.isArray(value)) return "[" + value.map(plainJson).join(",") + "]";
    if (!isObject(value)) return realStringify(value);
    return "{" + Object.keys(value).map(function (key) { return realStringify(key) + ":" + plainJson(value[key]); }).join(",") + "}";
  }

  function packBody(text, zipped) {
    return zipped ? throughStream(text, new CompressionStream("gzip")).arrayBuffer() : Promise.resolve(text);
  }

  /* YouTube asks once and shows whatever comes back, so a refusal has to be answered before the
     player sees it: the same request in the other ad free form, then with YouTube's own params. */
  function retryRefused(spare, send) {
    return readRequest(spare).then(function (sent) {
      var first = realParse(sent.text);
      if (!isObject(first)) return null;
      /* Another blocker may have marked the request before us, and YouTube can refuse that mark too. */
      var marked = location.pathname === "/watch" && first.context && first.context.client && first.context.client.clientScreen === "CHANNEL";
      if (!isAdFreeParams(first.params) && !marked) return null;
      var forms = AD_FREE_PARAMS.filter(function (params) { return params !== first.params; }).concat(AS_WRITTEN);
      var tryNext = function () {
        if (!forms.length || !masterEnabled()) return null;
        var params = forms.shift();
        var body = realParse(sent.text);
        restoreWrittenScreen(body);
        if (params !== AS_WRITTEN) setParams(body, params);
        else restoreWrittenParams(body);
        return packBody(plainJson(body), sent.zipped).then(function (packed) {
          return send(new realRequest(spare, { method: "POST", headers: spare.headers, body: packed }));
        }).then(function (resp) {
          return resp.text().then(function (reply) {
            var obj = realParse(reply);
            if (params !== AS_WRITTEN) {
              if (!replyPlayable(obj)) return tryNext();
              preferredParams = params;
            } else if (!playerStatus(obj) || passingFault(obj)) return null;
            return responseFromText(realStringify(pruneAdGuard(obj)), resp);
          });
        });
      };
      return tryNext();
    }).catch(function () { return null; });
  }

  self.fetch = new Proxy(realFetch, {
    get: function (target, prop, receiver) {
      if (prop === "name") return "fetch";
      if (prop === "length") return 1;
      return Reflect.get(target, prop, receiver);
    },
    apply: function (target, thisArg, args) {
      var url = urlFromInput(args && args[0]);
      if (!masterEnabled()) {
        if (!woYoutubeConfigured && shouldPruneUrl(url)) woYoutubePassthroughStarted = true;
        return Reflect.apply(target, thisArg, args);
      }
      try {
        if (isInitPlayback(url)) {
          return Promise.resolve(new Response("", { status: 204, statusText: "No Content" }));
        }
        if (url && PLAYER_REQUEST_RE.test(url) && args[1] && typeof args[1].body === "string") {
          var shaped = shapeOutboundText(args[1].body);
          if (shaped !== null) {
            args = args.slice();
            args[1] = Object.assign({}, args[1], { body: shaped });
          }
        }
      } catch (_) {}

      var spare = spareRequest(url, args);
      var promise = Reflect.apply(target, thisArg, args);
      if (!checksSent && CHECKS_RE.test(url)) checksSent = true;
      if (firstStream && STREAM_RE.test(url)) promise.then(function (resp) { readFirstStream(url, resp); }).catch(function () {});
      if (!url || !shouldPruneUrl(url)) return promise;
      return promise.then(function (resp) {
        if (!masterEnabled()) return resp;
        try {
          if (!resp || typeof resp.clone !== "function") return resp;
          return resp.clone().text().then(function (text) {
            if (!masterEnabled()) return resp;
            try {
              var obj = null;
              try { obj = realParse(text); } catch (_) {}
              var answer = function () {
                return isObject(obj) ? responseFromText(realStringify(pruneAdGuard(obj)), resp) : resp;
              };
              if (!spare || !replyRefused(obj, resp)) return answer();
              return retryRefused(spare, function (request) {
                return Reflect.apply(target, thisArg, [request]);
              }).then(function (better) {
                if (better) return better;
                if (passingFault(obj)) askAgainAfterFault(responseVideoId(obj) || watchVideoId());
                return answer();
              });
            } catch (_) {
              return resp;
            }
          }, function () { return resp; });
        } catch (_) {
          return resp;
        }
      });
    },
  });

  try {
    var xhrUrls = new WeakMap();
    var realOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = new Proxy(realOpen, {
      apply: function (target, thisArg, args) {
        try { xhrUrls.set(thisArg, String(args && args[1] || "")); } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });
    var realSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = new Proxy(realSend, {
      apply: function (target, thisArg, args) {
        if (!masterEnabled()) {
          if (!woYoutubeConfigured && shouldPruneUrl(xhrUrls.get(thisArg) || '')) woYoutubePassthroughStarted = true;
          return Reflect.apply(target, thisArg, args);
        }
        try {
          var url = xhrUrls.get(thisArg) || "";
          if (isInitPlayback(url)) return undefined;
          var body = args && args[0];
          if (url && PLAYER_REQUEST_RE.test(url)) {
            var text = Array.isArray(body) ? body[0] : body;
            var shaped = shapeOutboundText(text);
            if (shaped !== null) {
              args = args.slice();
              if (Array.isArray(body)) args[0][0] = shaped;
              else args[0] = shaped;
            }
          }
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  try {
    if (realRequest) {
      Request = new Proxy(realRequest, {
        construct: function (target, args, newTarget) {
          if (!masterEnabled()) return Reflect.construct(target, args, newTarget);
          try {
            var input = args && args[0];
            var init = args && args[1];
            var url = urlFromInput(input);
            var body = init && init.body;
            if (url && PLAYER_REQUEST_RE.test(url) && typeof body === "string") {
              var shaped = shapeOutboundText(body);
              if (shaped !== null) {
                args = args.slice();
                args[1] = Object.assign({}, init, { body: shaped });
              }
            }
          } catch (_) {}
          return Reflect.construct(target, args, newTarget);
        },
      });
    }
  } catch (_) {}

  try {
    if (typeof TextEncoder !== "undefined" && TextEncoder.prototype && TextEncoder.prototype.encode) {
      var realEncode = TextEncoder.prototype.encode;
      TextEncoder.prototype.encode = new Proxy(realEncode, {
        apply: function (target, thisArg, args) {
          if (!masterEnabled()) return Reflect.apply(target, thisArg, args);
          try {
            var shaped = shapeOutboundText(args && args[0]);
            if (shaped !== null) {
              args = args.slice();
              args[0] = shaped;
            }
          } catch (_) {}
          return Reflect.apply(target, thisArg, args);
        },
      });
    }
  } catch (_) {}

  JSON.stringify = new Proxy(realStringify, {
    apply: function (target, thisArg, args) {
      if (!masterEnabled()) return Reflect.apply(target, thisArg, args);
      try {
        var value = args && args[0];
        if (isObject(value)) {
          if (shapePlayerRequest(value) || stampMobileBody(value)) {
            args = args.slice();
            args[0] = value;
          }
        }
      } catch (_) {}
      return Reflect.apply(target, thisArg, args);
    },
  });

  JSON.parse = new Proxy(realParse, {
    apply: function (target, thisArg, args) {
      var obj = Reflect.apply(target, thisArg, args);
      noteUnconfiguredPlayer(obj);
      try {
        if (masterEnabled()) {
          if (mightContainPlayerAds(obj)) pruneAdGuard(obj);
        }
      } catch (_) {}
      return obj;
    },
  });

  try {
    var realThen = Promise.prototype.then;
    Promise.prototype.then = new Proxy(realThen, {
      apply: function (target, thisArg, args) {
        if (!masterEnabled()) return Reflect.apply(target, thisArg, args);
        try {
          var cb = args && args[0];
          if (typeof cb === "function") {
            var source = String(cb);
            if (source.indexOf("onAbnormalityDetected") !== -1) {
              args = args.slice();
              args[0] = function () {};
            } else if (source.indexOf(".next(") !== -1) {
              args = args.slice();
              args[0] = new Proxy(cb, {
                apply: function (innerTarget, innerThis, innerArgs) {
                  try {
                    var first = innerArgs && innerArgs[0];
                    if (masterEnabled() && first && typeof first.value === "string" && first.value.indexOf("playerResponse") !== -1) {
                      first.value = first.value
                        .replace(/"muteOnStart":true/g, "\"muteOnStart\":false")
                        .replace(/"youThereRenderer":/g, "\"no_youThereRenderer\":")
                        .replace(/"(adSlots|playerAds)":/g, "\"no_ads\":");
                    }
                  } catch (_) {}
                  return Reflect.apply(innerTarget, innerThis, innerArgs);
                },
              });
            } else if (source.indexOf("jspbResponseCtor") !== -1) {
              args = args.slice();
              args[0] = new Proxy(cb, {
                apply: function (innerTarget, innerThis, innerArgs) {
                  var result = Reflect.apply(innerTarget, innerThis, innerArgs);
                  try { if (masterEnabled()) pruneAdGuard(result); } catch (_) {}
                  return result;
                },
              });
            }
          }
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  try {
    if (typeof Node !== "undefined" && typeof HTMLIFrameElement !== "undefined") {
      var realAppendChild = Node.prototype.appendChild;
      Node.prototype.appendChild = new Proxy(realAppendChild, {
        apply: function (target, thisArg, args) {
          var out = Reflect.apply(target, thisArg, args);
          try {
            if (masterEnabled() && out instanceof HTMLIFrameElement && out.src === "about:blank") {
              /* Same-origin frames sandboxed without allow-scripts still need the parent’s fetch patch.
                 Opaque origins are inaccessible. Chrome’s sandbox injection warning concerns content-script
                 injection, not this property write. */
              var sandboxAttr = null;
              /* Skip only confirmed opaque sandbox frames. If attributes are unreadable, retain the ordinary-frame hook. */
              try { sandboxAttr = out.getAttribute ? out.getAttribute("sandbox") : null; } catch (_) { sandboxAttr = null; }
              var opaqueOrigin = typeof sandboxAttr === "string" && !/(^|\s)allow-same-origin(\s|$)/.test(sandboxAttr);
              if (!opaqueOrigin && out.contentWindow) {
                out.contentWindow.fetch = self.fetch;
                out.contentWindow.Request = Request;
              }
            }
          } catch (_) {}
          return out;
        },
      });
    }
  } catch (_) {}

  try {
    var realTimeout = window.setTimeout || setTimeout;
    var timeoutProxy = new Proxy(realTimeout, {
      apply: function (target, thisArg, args) {
        if (!masterEnabled()) return Reflect.apply(target, thisArg, args);
        try {
          var cb = args && args[0];
          var delay = Number(args && args[1]);
          if (delay === 5000 && String(cb).indexOf("(),a,b)") !== -1) {
            return 0;
          }
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });
    window.setTimeout = timeoutProxy;
    try { setTimeout = timeoutProxy; } catch (_) {}
  } catch (_) {}

  try {
    var pageUrl = document.location && document.location.href;
    var ssapSegments = [];
    var ssapIds = [];
    var ssapArmed = false;
    var lastJumpKey = "";
    var realPush = Array.prototype.push;
    var ssapPushProxy = new Proxy(realPush, {
      apply: function (target, thisArg, args) {
        if (!masterEnabled()) return Reflect.apply(target, thisArg, args);
        try {
          var item = args && args[0];
          var flag = window.yt && window.yt.config_ && window.yt.config_.EXPERIMENT_FLAGS &&
            window.yt.config_.EXPERIMENT_FLAGS.html5_enable_ssap_entity_id;
          if (flag && item && item !== window && typeof item.start === "number" &&
              item.end && item.namespace === "ssap" && item.id) {
            if (!ssapArmed || item.start !== 0 || ssapIds.indexOf(item.id) === -1) {
              if (!ssapArmed || item.start === 0) {
                ssapSegments.length = 0;
                ssapIds.length = 0;
                ssapArmed = true;
              }
              realPush.call(ssapSegments, item);
              realPush.call(ssapIds, item.id);
            }
          }
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });
    var ssapPushRestoreTimer = 0;
    restoreSsapPushCapture = function () {
      if (ssapPushRestoreTimer) {
        try { clearTimeout(ssapPushRestoreTimer); } catch (_) {}
        ssapPushRestoreTimer = 0;
      }
      // Do not overwrite a newer page patch installed after ours.
      if (Array.prototype.push === ssapPushProxy) Array.prototype.push = realPush;
    };
    installSsapPushCapture = function () {
      if (!masterEnabled()) return;
      // Skip the Array#push proxy once config proves the experiment is off; it is a hot page-wide method.
      // Before config arrives, retain capture so early pushes are not missed.
      var ssapFlags = window.yt && window.yt.config_ && window.yt.config_.EXPERIMENT_FLAGS;
      if (ssapFlags && !ssapFlags.html5_enable_ssap_entity_id) return;
      if (Array.prototype.push !== realPush && Array.prototype.push !== ssapPushProxy) return;
      restoreSsapPushCapture();
      Array.prototype.push = ssapPushProxy;
      try {
        if (typeof realTimeout !== "function") throw new Error("timeout unavailable");
        ssapPushRestoreTimer = realTimeout(restoreSsapPushCapture, 10000);
        // Node-based regression harnesses should not be kept alive by the
        // browser-only startup watchdog.
        if (ssapPushRestoreTimer && typeof ssapPushRestoreTimer.unref === "function") {
          ssapPushRestoreTimer.unref();
        }
      } catch (_) {
        // Never leave a page-wide prototype hook installed without a working
        // watchdog to remove it.
        restoreSsapPushCapture();
      }
    };
    installSsapPushCapture();
    window.addEventListener("yt-navigate-start", function () {
      ssapSegments.length = 0;
      ssapIds.length = 0;
      ssapArmed = false;
      lastJumpKey = "";
      installSsapPushCapture();
    });
    window.addEventListener("pagehide", restoreSsapPushCapture, { once: true });
    document.addEventListener("DOMContentLoaded", function () {
      try {
        if (!masterEnabled()) return;
        if (!(window.yt && window.yt.config_ && window.yt.config_.EXPERIMENT_FLAGS &&
            window.yt.config_.EXPERIMENT_FLAGS.html5_enable_ssap_entity_id)) return;
        var check = function () {
          try {
            var video = document.querySelector("video");
            if (!video || !ssapSegments.length) return;
            var duration = Math.round(video.duration);
            var last = ssapSegments[ssapSegments.length - 1];
            var end = Math.round(last.end / 1000);
            var key = ssapIds.join(",");
            if (pageUrl !== document.location.href) {
              pageUrl = document.location.href;
              ssapSegments.length = 0;
              ssapIds.length = 0;
              ssapArmed = false;
              return;
            }
            if (duration && duration === end && ((!video.loop && lastJumpKey !== key) || video.loop)) {
              var start = last.start / 1000;
              if (video.currentTime < start) {
                video.currentTime = start;
                ssapArmed = false;
                lastJumpKey = key;
              }
            }
          } catch (_) {}
        };
        check();
        var checkQueued = false;
        var queueCheck = function () {
          if (checkQueued) return;
          checkQueued = true;
          setTimeout(function () {
            checkQueued = false;
            check();
          }, 150);
        };
        new MutationObserver(queueCheck).observe(document, { childList: true, subtree: true });
      } catch (_) {}
    });
  } catch (_) {}

  try {
    var flagTimer = setInterval(function () {
      try {
        if (!woYoutubeConfigured) return;
        if (!masterEnabled()) {
          clearInterval(flagTimer);
          return;
        }
        if (window.ytcfg && ytcfg.data_ && ytcfg.data_.EXPERIMENT_FLAGS) {
          ytcfg.data_.EXPERIMENT_FLAGS.web_streaming_watch = false;
          clearInterval(flagTimer);
        }
      } catch (_) {}
    }, 200); // PERF: 50ms was needlessly tight on weak CPUs; flag is read once early. Still bounded by the 5s deadline below.
    setTimeout(function () { try { clearInterval(flagTimer); } catch (_) {} }, 5000);
  } catch (_) {}

  var AD_CARD_PARTS = ":is(ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-display-ad-renderer,ytd-promoted-sparkles-web-renderer,ytd-promoted-video-renderer)";
  /* YouTube serves two home cards: the ad directly inside the card, or inside its #content. */
  var AD_CARD = "ytd-rich-item-renderer:has(> " + AD_CARD_PARTS + ",> #content > " + AD_CARD_PARTS + ")";

  /* YouTube's own adverts for Premium and the like, drawn across the whole page. */
  var OWN_PROMO = ":is(ytd-brand-video-singleton-renderer,ytd-statement-banner-renderer)";

  /* YouTube counts an ad card towards a full row, so a shelf right after it leaves a hole. Work out the
     flex order that lets the next videos fill that row first; nothing in the page is moved or removed. */
  function homeCardOrder(kinds, perRow) {
    var out = [], waiting = [], count = 0, order = [], group = 0, last = -1;
    var later = kinds.filter(function (kind) { return kind === "video"; }).length;
    kinds.forEach(function (kind, i) {
      order.push(0);
      if (kind === "skip") return;
      if (kind === "video") {
        out.push(i); count++; later--;
        if (count % perRow === 0) { out = out.concat(waiting); waiting = []; }
      } else if (kind === "shelf" && count % perRow && later >= perRow - count % perRow) {
        waiting.push(i);
      } else {
        out = out.concat(waiting, i); waiting = [];
        if (kind === "shelf") count = 0;
      }
    });
    out.concat(waiting).forEach(function (i) {
      if (i < last) group++;
      last = i;
      order[i] = group;
    });
    return order;
  }

  var homeGrid = null, homeGridSize = null, homeGridTimer = 0, homeCardsSeen = null;
  function fillHomeRows() {
    homeGridTimer = 0;
    try {
      if (!homeGrid || !cosmeticStyle) return;
      var cards = Array.from(homeGrid.children);
      /* Observing a card twice would report it again and never settle. */
      cards.forEach(function (card) {
        if (!homeCardsSeen.has(card)) { homeCardsSeen.add(card); homeGridSize.observe(card); }
      });
      var perRow = parseInt(getComputedStyle(homeGrid.parentElement).getPropertyValue("--ytd-rich-grid-items-per-row"), 10);
      var kinds = cards.map(function (card) {
        if (card.hidden || card.matches(AD_CARD) || card.querySelector(OWN_PROMO)) return "skip";
        return card.localName === "ytd-rich-item-renderer" ? "video" : card.localName === "ytd-rich-section-renderer" ? "shelf" : "other";
      });
      var order = perRow > 1 && cards.some(function (card) { return card.matches(AD_CARD); }) ? homeCardOrder(kinds, perRow) : [];
      cards.forEach(function (card, i) {
        var value = order[i] ? String(order[i]) : "";
        if (card.style.order !== value) card.style.order = value;
      });
    } catch (_) {}
  }

  function releaseHomeGrid() {
    if (homeGridSize) homeGridSize.disconnect();
    if (homeGridTimer) clearTimeout(homeGridTimer);
    if (homeGrid) Array.from(homeGrid.children).forEach(function (card) { if (card.style.order) card.style.order = ""; });
    homeGrid = homeGridSize = null;
    homeGridTimer = 0;
  }

  /* Sizes are all that is watched: the grid grows when cards load, and an ad card shrinks to nothing
     when it is hidden, even if the grid's height ends up the same. */
  function watchHomeGrid(triesLeft) {
    try {
      if (!cosmeticStyle || location.pathname !== "/") { releaseHomeGrid(); return; }
      var grid = document.querySelector('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents');
      if (!grid) { if (triesLeft > 0) setTimeout(watchHomeGrid, 500, triesLeft - 1); return; }
      if (grid === homeGrid) return;
      releaseHomeGrid();
      homeGrid = grid;
      homeCardsSeen = new WeakSet();
      homeGridSize = new ResizeObserver(function () {
        if (!homeGridTimer) homeGridTimer = setTimeout(fillHomeRows, 150);
      });
      homeGridSize.observe(grid);
    } catch (_) {}
  }
  try { document.addEventListener("yt-navigate-finish", function () { watchHomeGrid(10); }); } catch (_) {}

  function removeCosmetics() {
    try {
      releaseHomeGrid();
      if (cosmeticStyle && cosmeticStyle.parentNode) cosmeticStyle.parentNode.removeChild(cosmeticStyle);
      cosmeticStyle = null;
    } catch (_) {}
  }

  function applyCosmetics() {
    if (!featureEnabled() || cosmeticStyle) return;
    try {
    var css =
      /* An ad card can keep a menu beside its hidden ad renderer; collapse the card too. */
      AD_CARD + "," +
      /* YouTube's membership promo is full-width; hiding only its content leaves a split row and a large blank shelf. */
      "ytd-rich-section-renderer:has(" + OWN_PROMO + ")," + OWN_PROMO + "," +
      "ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-display-ad-renderer," +
      "ytd-promoted-sparkles-web-renderer,ytd-promoted-video-renderer," +
      "ytd-companion-slot-renderer,ytd-action-companion-ad-renderer," +
      "ytd-banner-promo-renderer,#masthead-ad,#player-ads," +
      "ytm-promoted-sparkles-web-renderer,ytm-companion-slot-renderer" +
      "{display:none!important}";
    var style = document.createElement("style");
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
      cosmeticStyle = style;
      watchHomeGrid(10);
    } catch (_) {}
  }

  applyCosmetics();
  elementsAtStart = parsedElementCount();
  window.__wardenOneYouTubeReadyVersion = YT_MODULE_VERSION;
  try { document.dispatchEvent(new CustomEvent("wo-bridge-replay")); } catch (_) {}
})();

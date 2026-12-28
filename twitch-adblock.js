/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Twitch ad blocker. When an ad starts, the same video goes on from a second, signed out session or from the
   channel's own live recording. If neither has it, the picture waits until the ad is over.
   Strategy informed by MIT-licensed TwitchAdSolutions, scamorza/TwitchAdBlock and GosuDRM/TTV-AB, and by
   Purple AdBlock (Apache 2.0); Turbo/allow-ads cosmetics adapted from GPLv3 uAssets. */
(function wardenOneTwitchAdblock() {
  'use strict';

  const VERSION = '1.0.4';
  // Off in every release: it would print into the console of a site that is not ours.
  const WO_TWITCH_DEBUG = false;
  const TWITCH_HOST_RE = /(^|\.)twitch\.tv$/i;
  const GQL_URL_RE = /^https:\/\/gql\.twitch\.tv\/gql(?:[?#]|$)/i;
  const MASTER_URL_RE = /\/api\/(?:v2\/)?channel\/hls\/[^/?#]+\.m3u8/i;
  // SSAI uses stitchedAdMetadata; client-side creatives use clientSideAdMetadata.
  // The SDK’s withAdFormat() moves requests from Amazon bidding to edge.ads.twitch.tv:
  // /ads/format for standard video, /ads for outstream and pause ads.
  const AD_SERVICE_URL_RE =
    /^https:\/\/(?:edge\.ads\.twitch\.tv\/(?:ads|2018-01-01\/(?:3p\/)?ads)(?:[/?#]|$)|vaes\.amazon-adsystem\.com(?:[/?#]|$))/i;
  const MESSAGE_FLAG = '__woTwitchAdblock';
  const STREAM_DISPLAY_AD_IDENTITY_RE = /(?:stream-display-ad|vertical-video-ad|sda-(?:wrapper|container|transform|frame|iframe)|outstream-ad|companion-ad|ad-banner-(?:default|top)|video-ad-(?:label|countdown)|ad-countdown-timer|tw-ad-(?:label|countdown)|player-twitch-ad-header)/i;
  const STREAM_DISPLAY_AD_SIGNAL_SELECTOR = [
    '[data-test-selector="sda-wrapper"]:not([class*="wrapper-hidden" i]):not([aria-hidden="true"])',
    '[data-test-selector="sda-container"]',
    '[data-test-selector="sda-transform"]',
    '[data-test-selector="sda-frame"]',
    '[data-test-selector^="sda-iframe"]',
    '[data-test-selector="ad-banner-default-container"]',
    '[data-test-selector="ad-banner-top"]',
    '[data-test-selector="unmuted-ads-text"]',
    '[data-test-selector="muted-ads-text"]',
    '[data-a-target="video-ad-label"]',
    '[data-a-target="video-ad-countdown"]',
    '[data-a-target="ad-countdown-timer"]',
    '[data-a-target*="vertical-video-ad" i]',
    '[data-a-target="video-ad"]',
    '[class*="stream-display-ad__wrapper" i]:not([class*="wrapper-hidden" i]):not([aria-hidden="true"])',
    '[class*="vertical-video-ad" i]:not([class*="hidden" i]):not([aria-hidden="true"])',
    '.player-twitch-ad-header',
    '.tw-ad-label',
    '.tw-ad-countdown'
  ].join(',');
  const TWITCH_TURBO_OVERLAY_SELECTOR =
    '.video-player__overlay .player-overlay-background:has(> div[class^="Layout-"] > div[class^="Layout-"]' +
    ' > div[class^="Layout-"] > a:is([href*="/how-to-allow-ads-browser"],' +
    '[href="https://www.twitch.tv/turbo"]))';

  if (!TWITCH_HOST_RE.test(location.hostname)) return;
  if (window.top !== window) {
    const embedFrame = /^(?:player|embed)\.twitch\.tv$/i.test(location.hostname) ||
      /^\/embed\//i.test(location.pathname || '');
    if (!embedFrame) return;
  }
  if (/^clips\.twitch\.tv$/i.test(location.hostname) || /^\/[^/]+\/clip\//i.test(location.pathname || '')) return;
  /* Replace an older copy only when its captured disposer advertises __woReleases and succeeds.
     Legacy disposers leave fetch/storage hooks active; keep them in charge until tab reload. */
  if (window.__wardenOneTwitchAdblockReady === VERSION) return;
  if (window.__wardenOneTwitchAdblockReady) {
    const previous = window.__wardenOneTwitchAdblockDispose;
    if (typeof previous !== 'function' || previous.__woReleases !== true) return;
    try { previous(); } catch (_) { return; }
  }
  window.__wardenOneTwitchAdblockReady = VERSION;


  const woAbort = new AbortController();
  const woKeep = [];
  const woPending = new Set();
  const woHold = (item) => { woKeep.push(item); return item; };
  const woOn = (target, type, fn, opts) => {
    const base = (opts && typeof opts === 'object')
      ? Object.assign({}, opts)
      : (opts === true ? { capture: true } : {});
    base.signal = woAbort.signal;
    try { target.addEventListener(type, fn, base); } catch (_) {}
  };
  const woObserver = (...a) => woHold(new MutationObserver(...a));
  const woInterval = (...a) => woHold(setInterval(...a));
  /* Preserve the native timer callback’s this binding. */
  const woTimeout = (fn, ms, ...rest) => {
    let id;
    id = setTimeout(function (...a) {
      woPending.delete(id);
      return typeof fn === 'function' ? fn.apply(this, a) : undefined;
    }, ms, ...rest);
    woPending.add(id);
    return id;
  };
  window.__wardenOneTwitchAdblockDispose = () => {
    try { woAbort.abort(); } catch (_) {}
    woPending.forEach((id) => { try { clearTimeout(id); } catch (_) {} });
    woPending.clear();
    const held = woKeep.splice(0, woKeep.length);
    for (const item of held) {
      try {
        if (item && typeof item.disconnect === 'function') item.disconnect();
        else clearInterval(item);
      } catch (_) {}
    }
  };
  /* Restore globals only while they still hold this copy's hooks. Other wrappers remain intact; unreleasable hooks pass
     through after disposal. __woReleases permits replacement without changing the shared registry. */
  const woRestore = [];
  let woDisposed = false;
  const woTwitchResourceDispose = window.__wardenOneTwitchAdblockDispose;
  window.__wardenOneTwitchAdblockDispose = () => {
    woDisposed = true;
    for (const restore of woRestore.splice(0, woRestore.length)) {
      try { restore(); } catch (_) {}
    }
    woTwitchResourceDispose();
  };
  Object.defineProperty(window.__wardenOneTwitchAdblockDispose, '__woReleases', { value: true });
  const woClearTimeout = (id) => {
    if (!id) return;
    woPending.delete(id);
    try { clearTimeout(id); } catch (_) {}
  };

  /* Until verified settings arrive the blocker is as it was on the last visit. Without one it is off: the hooks
     only observe, and a request they would rewrite waits up to CONFIG_HOLD_MS, then goes out untouched. */
  let enabled = false;
  let assumedOn = false;
  const CONFIG_HOLD_MS = 2500;
  let configHoldUntil = Date.now() + CONFIG_HOLD_MS;
  let configWaiters = [];
  let configHoldTimer = 0;
  let steadyPlayback = false;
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
  const configReceiver = __woAuth.configReceiver();
  let trustedConfig = null;
  const workers = new Set();
  const workerAdStates = new Map();
  let lastBreakAt = 0;
  let recordingWorks = true;
  const independentAdVideos = new Map();
  let primaryLiveVideo = null;
  const mediaSourceHandleKeys = new WeakMap();
  let mediaSourceHandleSerial = 0;
  let independentAdObserver = null;
  let independentAdPruneTimer = 0;
  const nativeFetch = window.fetch;
  const NativeWorker = window.Worker;

  function pageActuallyHidden() {
    try {
      return document.hidden === true || document.webkitHidden === true ||
        document.visibilityState === 'hidden';
    } catch (_) {}
    return false;
  }

  let visibilityGuardEnabled = false;
  let visibilityWasPlaying = false;
  let visibilityPath = '';
  let visibilitySource = '';

  function setTwitchVisibilityGuardEnabled(nextEnabled) {
    visibilityGuardEnabled = nextEnabled === true;
    if (!visibilityGuardEnabled) {
      visibilityWasPlaying = false;
      visibilityPath = '';
      visibilitySource = '';
    }
  }

  function twitchVisibilityChanged() {
    if (!enabled || !visibilityGuardEnabled) return;
    try {
      const hidden = pageActuallyHidden();
      const video = primaryPlayerVideo();
      if (hidden) {
        const nextPath = location.pathname || '';
        const nextSource = video ? videoMediaSource(video) : '';
        const playing = !!(video && !video.paused && !video.ended);
        if (!visibilityPath || visibilityPath !== nextPath ||
            (visibilitySource && nextSource && visibilitySource !== nextSource)) {
          visibilityWasPlaying = playing;
          visibilityPath = nextPath;
          visibilitySource = nextSource;
        } else {
          visibilityWasPlaying = visibilityWasPlaying || playing;
          if (!visibilitySource && nextSource) visibilitySource = nextSource;
        }
      } else {
        const currentSource = video ? videoMediaSource(video) : '';
        const shouldResume = visibilityWasPlaying && visibilityPath === (location.pathname || '') &&
          visibilitySource && currentSource === visibilitySource && video && video.isConnected && video.paused === true &&
          !video.ended && !video.error && !waitingForVideo();
        visibilityWasPlaying = false;
        visibilityPath = '';
        visibilitySource = '';
        if (shouldResume) {
          const resumed = video.play();
          if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
        }
      }
    } catch (_) {}
  }

  for (const eventName of ['visibilitychange', 'webkitvisibilitychange']) {
    woOn(document, eventName, twitchVisibilityChanged);
  }

  const adCss = document.createElement('style');
  adCss.id = 'wo-twitch-adblock-css';
  adCss.textContent = [
    '#player-ads',
    '[data-test-selector="sda-wrapper"]',
    '[data-test-selector="sda-container"]',
    '[data-test-selector="sda-transform"]',
    '[data-test-selector="sda-frame"]',
    '[data-test-selector^="sda-iframe"]',
    '[data-test-selector="ad-banner-default-container"]',
    '[data-test-selector="ad-banner-top"]',
    '[data-test-selector="unmuted-ads-text"]',
    '[data-test-selector="muted-ads-text"]',
    '[data-test-selector="sad-overlay"]',
    'video[data-wo-twitch-independent-ad="true"]',
    '[class*="stream-display-ad__wrapper"]',
    '[class*="stream-display-ad__container"]',
    '[class*="stream-display-ad__frame"]',
    '[class*="stream-display-ad__iframe"]',
    '[class*="stream-display-ad__creative"]',
    '[class*="vertical-video-ad__wrapper"]',
    '[class*="vertical-video-ad__container"]',
    '[class*="vertical-video-ad__frame"]',
    '[class*="vertical-video-ad__iframe"]',
    '[class*="vertical-video-ad__creative"]',
    '.audio-ax-overlay-base',
    'button[aria-label="Learn more about this ad"]',
    TWITCH_TURBO_OVERLAY_SELECTOR,
    '.stream-display-ad__wrapper + div > div[style^="position:"] > div[class^="Layout-sc-"]:has(video[src^="https://m.media-amazon.com"])',
    '.chat-shell > div[class^="Layout-sc-"] > div[style^="transition:"]:has(video[src^="https://m.media-amazon.com"])'
  ].join(',') + '{display:none!important;visibility:hidden!important;pointer-events:none!important;}\n' +
    '[class*="video-player--stream-display-ad" i],' +
    '[class*="video-player"][class*="display-ad" i],' +
    '[class*="video-player"][class*="vertical-video-ad" i],' +
    '[class*="video-player"][class*="pushdown-sda" i]{width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;inset:0!important;transform:none!important;}';
  /* Mounted on the first clean ad break, by installAdChromeCss. */
  let adChromeCss = null;

  /* A copy's stylesheets leave with it. A released copy no longer hears settings, so a sheet it
     left mounted would go on hiding and reshaping the page in whatever state the switch was in
     when it stopped listening. */
  function unmountStyle(style) {
    try { if (style) style.remove(); } catch (_) {}
  }
  woHold({ disconnect() { unmountStyle(adCss); unmountStyle(adChromeCss); } });

  function mountCss() {
    if (woDisposed || adCss.isConnected) return;
    const root = document.head || document.documentElement;
    if (!root) return;
    root.appendChild(adCss);
  }

  mountCss();
  if (!adCss.isConnected) woOn(document, 'readystatechange', mountCss, { once: true });

  function restoreInlineStyle(video, property, state) {
    if (state.value) video.style.setProperty(property, state.value, state.priority);
    else video.style.removeProperty(property);
  }

  function restoreIndependentAdVideo(video) {
    const state = independentAdVideos.get(video);
    if (!state) return;
    try {
      restoreInlineStyle(video, 'display', state.display);
      restoreInlineStyle(video, 'visibility', state.visibility);
      restoreInlineStyle(video, 'pointer-events', state.pointerEvents);
      video.defaultMuted = state.defaultMuted;
      video.muted = state.muted;
      video.volume = state.volume;
      video.removeAttribute('data-wo-twitch-independent-ad');
    } catch (_) {}
    independentAdVideos.delete(video);
  }

  function videoMediaSource(video) {
    /* Modern Twitch attaches worker-owned MSE via srcObject; currentSrc stays
       empty. Give each genuine handle a private identity so intervention scopes
       recognize it and cannot leak across replacement players. */
    try {
      const handle = video && video.srcObject;
      if (handle && typeof window.MediaSourceHandle === 'function' && handle instanceof window.MediaSourceHandle) {
        let key = mediaSourceHandleKeys.get(handle);
        if (!key) {
          key = 'wo-mse-handle:' + (++mediaSourceHandleSerial);
          mediaSourceHandleKeys.set(handle, key);
        }
        return key;
      }
    } catch (_) {}
    return String(video && (video.currentSrc || video.getAttribute('src')) || '');
  }

  function liveMediaSource(source) {
    return !!source && (source.startsWith('blob:') || source.startsWith('wo-mse-handle:'));
  }

  function primaryPlayerVideo() {
    try {
      const allVideos = document.querySelectorAll('video');
      // Twitch exposes two stable identities for the genuine live element. Use
      // them before DOM order: current SDA/vertical creatives can also be blob
      // videos and may be inserted before the live player in the tree.
      for (const video of allVideos) {
        if (!(video instanceof HTMLVideoElement) || !video.isConnected || !liveMediaSource(videoMediaSource(video))) continue;
        const label = String(video.getAttribute('aria-label') || '').trim().toLowerCase();
        const parentTarget = String(video.parentElement && video.parentElement.getAttribute('data-a-target') || '').toLowerCase();
        if (label === 'twitch video player' || parentTarget === 'video-ref') {
          primaryLiveVideo = video;
          return video;
        }
      }
      if (primaryLiveVideo instanceof HTMLVideoElement && primaryLiveVideo.isConnected &&
          liveMediaSource(videoMediaSource(primaryLiveVideo)) && !independentAdVideos.has(primaryLiveVideo)) {
        return primaryLiveVideo;
      }
      primaryLiveVideo = null;
      const players = document.querySelectorAll('[data-a-target="video-player"] video, .video-player video');
      for (const video of players) {
        if (video instanceof HTMLVideoElement && video.isConnected && liveMediaSource(videoMediaSource(video))) {
          primaryLiveVideo = video;
          return video;
        }
      }
      for (const video of allVideos) {
        if (video instanceof HTMLVideoElement && video.isConnected && liveMediaSource(videoMediaSource(video))) {
          primaryLiveVideo = video;
          return video;
        }
      }
    } catch (_) {}
    return null;
  }

  function streamDisplayAdSignalPresent() {
    try {
      return !!document.querySelector(STREAM_DISPLAY_AD_SIGNAL_SELECTOR);
    } catch (_) {
      try { return document.querySelectorAll(STREAM_DISPLAY_AD_SIGNAL_SELECTOR).length > 0; } catch (_) {}
    }
    return false;
  }

  function nodeOwnIdentityTouchesStreamDisplayAdShell(node) {
    if (!(node instanceof Element)) return false;
    try {
      const identity = [
        node.getAttribute('class'),
        node.getAttribute('id'),
        node.getAttribute('data-a-target'),
        node.getAttribute('data-test-selector'),
        node.getAttribute('aria-label')
      ].filter(Boolean).join(' ').toLowerCase();
      return STREAM_DISPLAY_AD_IDENTITY_RE.test(identity);
    } catch (_) {}
    return false;
  }

  function subtreeTouchesStreamDisplayAdShell(node) {
    if (!(node instanceof Element)) return false;
    if (nodeOwnIdentityTouchesStreamDisplayAdShell(node)) return true;
    try {
      return !!node.querySelector(STREAM_DISPLAY_AD_SIGNAL_SELECTOR);
    } catch (_) {
      try { return node.querySelectorAll(STREAM_DISPLAY_AD_SIGNAL_SELECTOR).length > 0; } catch (_) {}
    }
    return false;
  }

  function knownIndependentAdVideo(video) {
    if (!(video instanceof HTMLVideoElement)) return false;
    const sources = [video.currentSrc, video.getAttribute('src')];
    try {
      for (const source of video.querySelectorAll('source[src]')) sources.push(source.getAttribute('src'));
    } catch (_) {}
    for (const source of sources) {
      if (!source) continue;
      try {
        const host = new URL(source, location.href).hostname.toLowerCase();
        if (host === 'media-amazon.com' || host.endsWith('.media-amazon.com')) return true;
      } catch (_) {}
    }
    const label = String(video.getAttribute('aria-label') || '').trim().toLowerCase();
    const mediaSource = videoMediaSource(video);
    const primary = primaryPlayerVideo();
    if (!mediaSource || !primary || primary === video) return false;
    if (label === 'video advertisement' || label.startsWith('this advertisement')) return true;
    return streamDisplayAdSignalPresent();
  }

  function clearIndependentAdPruneTimer() {
    if (independentAdPruneTimer) clearTimeout(independentAdPruneTimer);
    independentAdPruneTimer = 0;
  }

  function pruneIndependentAdVideos() {
    clearIndependentAdPruneTimer();
    const now = Date.now();
    let nextDelay = 0;
    for (const [video, state] of Array.from(independentAdVideos.entries())) {
      if (video.isConnected) {
        state.detachedAt = 0;
        continue;
      }
      if (!state.detachedAt) state.detachedAt = now;
      const remaining = 10000 - (now - state.detachedAt);
      if (remaining > 0) {
        nextDelay = nextDelay ? Math.min(nextDelay, remaining) : remaining;
        continue;
      }
      // Detached ads cannot advance their on-page lifecycle and must not regain
      // audio while being discarded.
      try { video.pause(); } catch (_) {}
      restoreIndependentAdVideo(video);
    }
    if (nextDelay) independentAdPruneTimer = woTimeout(pruneIndependentAdVideos, nextDelay);
  }

  function guardIndependentAdVideo(video) {
    if (!(video instanceof HTMLVideoElement)) return false;
    if (!enabled || !knownIndependentAdVideo(video)) {
      restoreIndependentAdVideo(video);
      return false;
    }
    try {
      if (!independentAdVideos.has(video)) {
        independentAdVideos.set(video, {
          display: { value: video.style.getPropertyValue('display'), priority: video.style.getPropertyPriority('display') },
          visibility: { value: video.style.getPropertyValue('visibility'), priority: video.style.getPropertyPriority('visibility') },
          pointerEvents: { value: video.style.getPropertyValue('pointer-events'), priority: video.style.getPropertyPriority('pointer-events') },
          defaultMuted: video.defaultMuted,
          muted: video.muted,
          volume: video.volume,
          detachedAt: 0
        });
      }
      video.style.setProperty('display', 'none', 'important');
      video.style.setProperty('visibility', 'hidden', 'important');
      video.style.setProperty('pointer-events', 'none', 'important');
      if (!video.defaultMuted) video.defaultMuted = true;
      if (!video.muted) video.muted = true;
      if (video.volume !== 0) video.volume = 0;
      video.setAttribute('data-wo-twitch-independent-ad', 'true');
      return true;
    } catch (_) {
      restoreIndependentAdVideo(video);
      return false;
    }
  }

  function guardIndependentAdsForNode(node) {
    if (node instanceof HTMLVideoElement) return guardIndependentAdVideo(node) ? 1 : 0;
    if (!(node instanceof Element)) return 0;
    let guarded = 0;
    const parent = node.closest('video');
    if (parent instanceof HTMLVideoElement && guardIndependentAdVideo(parent)) guarded++;
    try {
      for (const video of node.querySelectorAll('video')) {
        if (guardIndependentAdVideo(video)) guarded++;
      }
    } catch (_) {}
    return guarded;
  }

  function guardIndependentAdForAttributeTarget(node) {
    if (node instanceof HTMLVideoElement) return guardIndependentAdVideo(node) ? 1 : 0;
    if (!(node instanceof Element)) return 0;
    try {
      const video = node.closest('video');
      return video instanceof HTMLVideoElement && guardIndependentAdVideo(video) ? 1 : 0;
    } catch (_) {}
    return 0;
  }

  function installIndependentAdObserver() {
    if (independentAdObserver || typeof MutationObserver !== 'function') return;
    try {
      independentAdObserver = woObserver((records) => {
        mountCss();
        let streamDisplayShellChanged = false;
        for (const record of records) {
          if (record.type === 'attributes') {
            // Attribute records are the hot path on Twitch. Inspect only the
            // target (or its containing video); never traverse an unrelated
            // chat/player subtree because a class or aria-hidden value changed.
            guardIndependentAdForAttributeTarget(record.target);
            if (nodeOwnIdentityTouchesStreamDisplayAdShell(record.target) ||
                STREAM_DISPLAY_AD_IDENTITY_RE.test(String(record.oldValue || ''))) {
              streamDisplayShellChanged = true;
            }
            continue;
          }
          for (const node of record.addedNodes) {
            guardIndependentAdsForNode(node);
            if (node instanceof Element && (node.matches(STOPPED_PLAYER_SELECTOR) ||
                node.querySelector(STOPPED_PLAYER_SELECTOR))) planReload();
            if (subtreeTouchesStreamDisplayAdShell(node)) streamDisplayShellChanged = true;
          }
          for (const node of record.removedNodes || []) {
            if (subtreeTouchesStreamDisplayAdShell(node)) streamDisplayShellChanged = true;
          }
        }
        if (streamDisplayShellChanged) {
          try {
            for (const video of document.querySelectorAll('video')) guardIndependentAdVideo(video);
          } catch (_) {}
        }
        pruneIndependentAdVideos();
      });
      independentAdObserver.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['aria-label', 'src', 'class', 'aria-hidden', 'data-a-target', 'data-test-selector']
      });
    } catch (_) {
      independentAdObserver = null;
    }
  }

  function setIndependentAdGuardEnabled(nextEnabled) {
    if (!nextEnabled) {
      if (independentAdObserver) independentAdObserver.disconnect();
      independentAdObserver = null;
      clearIndependentAdPruneTimer();
      for (const video of Array.from(independentAdVideos.keys())) {
        if (!video.isConnected) {
          try { video.pause(); } catch (_) {}
          restoreIndependentAdVideo(video);
        } else {
          restoreIndependentAdVideo(video);
        }
      }
      return;
    }
    installIndependentAdObserver();
    try {
      for (const video of document.querySelectorAll('video')) guardIndependentAdVideo(video);
    } catch (_) {}
  }

  for (const eventName of ['loadstart', 'loadedmetadata', 'play', 'playing', 'volumechange']) {
    woOn(document, eventName, (event) => guardIndependentAdVideo(event.target), true);
  }

  function sendWorkerConfig(worker) {
    try {
      worker.postMessage({ [MESSAGE_FLAG]: VERSION, type: 'config', enabled: enabled, recording: recordingWorks });
    } catch (_) {}
  }

  function broadcastStreamConfig() {
    /* A worker's first config message is the verified answer, so none goes out before it. */
    if (trustedConfig) workers.forEach(sendWorkerConfig);
  }

  /* A picture the browser cannot decode during a break is most likely the recording's, so this page does without
     the recording from then on. */
  woOn(document, 'error', (event) => {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement) || !video.error || video.error.code !== 3 || !recordingWorks) return;
    if (!workerAdStates.size && Date.now() - lastBreakAt > 60 * 1000) return;
    recordingWorks = false;
    broadcastStreamConfig();
  }, true);

  /* ---- What the viewer is told while the picture has to wait ---- */

  const WAITING_NOTE_AFTER_MS = 1500;
  let waitingNote = null;
  let waitingNoteTimer = 0;

  const waitingForVideo = () => Array.from(workerAdStates.values()).some((held) => held.state === 'waiting');

  function hideWaitingNote() {
    woClearTimeout(waitingNoteTimer);
    waitingNoteTimer = 0;
    unmountStyle(waitingNote);
    waitingNote = null;
  }

  function showWaitingNote() {
    waitingNoteTimer = 0;
    const video = primaryPlayerVideo();
    const home = (video && video.closest('.video-player__container')) || document.querySelector('.video-player__container');
    if (!home) return;
    const note = document.createElement('div');
    const look = {
      position: 'absolute', top: '16px', left: '50%', transform: 'translateX(-50%)', 'z-index': '10',
      'box-sizing': 'border-box', width: 'max-content', 'max-width': 'calc(100% - 32px)', padding: '8px 14px',
      'border-radius': '6px', background: 'rgba(14, 14, 16, 0.86)', color: '#efeff1', 'font-size': '14px',
      'line-height': '1.4', 'text-align': 'center', 'pointer-events': 'none'
    };
    for (const name of Object.keys(look)) note.style.setProperty(name, look[name]);
    note.setAttribute('role', 'status');
    home.appendChild(note);
    waitingNote = note;
    writeWaitingNote();
  }

  function writeWaitingNote() {
    const soon = Array.from(workerAdStates.values()).some((held) => held.state === 'waiting' && held.soon);
    const text = 'WardenOne is keeping an ad off your screen. The stream carries on ' +
      (soon ? 'in a few seconds.' : 'as soon as the ad is over.');
    if (waitingNote && waitingNote.textContent !== text) waitingNote.textContent = text;
  }

  woHold({ disconnect: hideWaitingNote });

  /* ---- Getting a player that gave up going again ---- */

  /* After a longer connection problem Twitch shows an error number and a button that reloads the player. Pressing
     it is all that is needed, so do that for the viewer, more and more seldom while it does not help. */
  const STOPPED_PLAYER_SELECTOR = '[data-a-target="player-overlay-content-gate"]';
  const STOPPED_PLAYER_RE = /#[123]000\b/;
  const RELOAD_WAITS_MS = [1500, 5000, 15000, 60000];
  const RELOADS_FORGOTTEN_MS = 5 * 60 * 1000;
  let reloadTimer = 0;
  let reloads = 0;
  let reloadedAt = 0;

  function stoppedPlayerButton() {
    const gate = document.querySelector(STOPPED_PLAYER_SELECTOR);
    const buttons = gate && STOPPED_PLAYER_RE.test(gate.textContent || '') ? gate.querySelectorAll('button') : [];
    return buttons.length === 1 ? buttons[0] : null;
  }

  function planReload() {
    if (reloadTimer || !enabled || !stoppedPlayerButton()) return;
    if (Date.now() - reloadedAt > RELOADS_FORGOTTEN_MS) reloads = 0;
    reloadTimer = woTimeout(reloadStoppedPlayer, RELOAD_WAITS_MS[Math.min(reloads, RELOAD_WAITS_MS.length - 1)]);
  }

  function reloadStoppedPlayer() {
    reloadTimer = 0;
    const button = enabled ? stoppedPlayerButton() : null;
    /* Without a connection there is nothing to load; the browser says when it is back. */
    if (!button || navigator.onLine === false) return;
    reloads++;
    reloadedAt = Date.now();
    button.click();
    woTimeout(planReload, 3000);
  }

  woOn(window, 'online', planReload);

  /* Cache the last setting under WardenOne’s key because Twitch reads Low Latency before config arrives.
     Use it only for an unset native preference; first visits retain native behavior until config arrives. */
  const STEADY_PLAYBACK_MEMORY_KEY = '__woTwitchSteadyPlayback';
  /* The same for the ad blocker itself: just after a browser start settings can take more than ten seconds. */
  const BLOCKING_MEMORY_KEY = '__woTwitchAdBlock';
  let nativeStorageGetItem = null;
  let nativeStorageSetItem = null;
  try {
    nativeStorageGetItem = window.Storage && window.Storage.prototype.getItem;
    nativeStorageSetItem = window.Storage && window.Storage.prototype.setItem;
  } catch (_) {}

  function remembered(key) {
    try {
      const value = nativeStorageGetItem.call(window.localStorage, key);
      return value === '1' ? true : value === '0' ? false : null;
    } catch (_) {
      return null;
    }
  }

  function remember(key, value) {
    const next = value ? '1' : '0';
    try {
      if (nativeStorageGetItem.call(window.localStorage, key) !== next) {
        nativeStorageSetItem.call(window.localStorage, key, next);
      }
    } catch (_) {}
  }

  assumedOn = remembered(BLOCKING_MEMORY_KEY) === true;

  function configPending() {
    return !trustedConfig && !assumedOn && !woDisposed && Date.now() < configHoldUntil;
  }

  function releaseConfigHold() {
    configHoldUntil = 0;
    woClearTimeout(configHoldTimer);
    configHoldTimer = 0;
    for (const resolve of configWaiters.splice(0, configWaiters.length)) {
      try { resolve(); } catch (_) {}
    }
  }

  function afterConfig() {
    return new Promise((resolve) => {
      configWaiters.push(resolve);
      if (!configHoldTimer) {
        configHoldTimer = woTimeout(releaseConfigHold, Math.max(0, configHoldUntil - Date.now()));
      }
    });
  }

  woHold({ disconnect: releaseConfigHold });

  function updateEnabled() {
    const config = trustedConfig;
    enabled = config ? config.enabled !== false && config.twitchAdBlock !== false : assumedOn;
    /* Remembered only together with the ad blocker, so a start-up read cannot answer for a
       viewer who switched Twitch blocking off. */
    if (config && config.__configReady === true) {
      steadyPlayback = enabled && config.twitchSteadyPlayback !== false;
      remember(STEADY_PLAYBACK_MEMORY_KEY, steadyPlayback);
      remember(BLOCKING_MEMORY_KEY, enabled);
    } else {
      steadyPlayback = remembered(STEADY_PLAYBACK_MEMORY_KEY) === true;
    }
    adCss.disabled = !enabled;
    setIndependentAdGuardEnabled(enabled);
    setTwitchVisibilityGuardEnabled(enabled);
    if (!enabled) workerAdStates.clear();
    showAdState();
    broadcastStreamConfig();
    planReload();
  }

  woOn(document, 'wo-key', (event) => configReceiver.acceptKey(event.detail, document), true);
  woOn(window, 'message', (event) => {
    const config = configReceiver.read(event, window);
    if (!config) return;
    trustedConfig = Object.assign({}, config, { __configReady: true });
    updateEnabled();
    releaseConfigHold();
  });

  function requestUrl(input) {
    try {
      return typeof input === 'string' ? input : String(input && input.url || input || '');
    } catch (_) {
      return '';
    }
  }

  function tokenOperation(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const vars = entry.variables;
    return !!(vars && vars.isLive === true && vars.isVod !== true &&
      typeof vars.login === 'string' && 'playerType' in vars &&
      (/PlaybackAccessToken/i.test(String(entry.operationName || '')) || !entry.operationName));
  }

  /* ---- Questions about ads, answered here in Twitch's own words for "none" ---- */

  const LOCAL_QUESTION_RE = /"(?:FetchAdsService_FetchAds|VideoAdRequestDecline)"|picture-by-picture/i;

  function localAnswer(entry) {
    switch (entry && entry.operationName) {
      case 'FetchAdsService_FetchAds':
        return { data: { fetchAds: { ads: null, error: null } } };
      case 'VideoAdRequestDecline':
        return { data: { adContext: {
          id: '0', radToken: null, declineState: { reason: 'reason_ratelimit', shouldDecline: true }
        } } };
    }
    /* The small second window Twitch opens beside an ad gets no stream of its own. */
    return tokenOperation(entry) && /picture-by-picture/i.test(String(entry.variables.playerType || ''))
      ? { data: { streamPlaybackAccessToken: null, videoPlaybackAccessToken: null } } : null;
  }

  /* Which questions in a request can be answered here, and what is left of the request without them. */
  function localAnswers(body) {
    if (typeof body !== 'string' || body.length > 1024 * 1024 || !LOCAL_QUESTION_RE.test(body)) return null;
    try {
      const parsed = JSON.parse(body);
      const entries = Array.isArray(parsed) ? parsed : [parsed];
      const answers = entries.map(localAnswer);
      if (!answers.some(Boolean)) return null;
      const rest = entries.filter((entry, index) => !answers[index]);
      return { batch: Array.isArray(parsed), answers: answers, rest: rest.length ? JSON.stringify(rest) : '' };
    } catch (_) {
      return null;
    }
  }

  function jsonResponse(value, like) {
    const headers = new Headers(like ? like.headers : undefined);
    headers.set('Content-Type', 'application/json');
    return new Response(JSON.stringify(value), {
      status: like ? like.status : 200, statusText: like ? like.statusText : '', headers: headers
    });
  }

  async function withLocalAnswers(pending, plan) {
    const response = await pending;
    if (!response || !response.ok) return response;
    try {
      const given = JSON.parse(await response.clone().text());
      if (!Array.isArray(given) || given.length !== plan.answers.filter((answer) => !answer).length) return response;
      return jsonResponse(plan.answers.map((answer) => answer || given.shift()), response);
    } catch (_) {
      return response;
    }
  }

  /* ---- A stream token in the viewer's own name ---- */

  const TOKEN_QUERY = 'query($login: String!, $playerType: String!, $platform: String!) { ' +
    'streamPlaybackAccessToken(channelName: $login, params: {platform: $platform, playerBackend: "mediaplayer", ' +
    'playerType: $playerType}) { value signature } }';
  const OWN_SPARES = ['site@android', 'picture-by-picture@web', 'autoplay@android'];
  const OWN_HEADERS = ['Authorization', 'Client-ID', 'Client-Integrity', 'Client-Session-Id', 'Client-Version', 'X-Device-Id'];

  /* The headers Twitch's own page sends with a signed in viewer's questions. They are never stored, never handed to
     the player's worker, and only ever go back to gql.twitch.tv. */
  let ownHeaders = null;

  function noteLogin(input, init) {
    try {
      const headers = new Headers(init && init.headers || (input instanceof Request ? input.headers : undefined));
      if (!/^OAuth \S/.test(headers.get('Authorization') || '')) return;
      const own = Object.assign({}, ownHeaders);
      for (const name of OWN_HEADERS) if (headers.get(name)) own[name] = headers.get(name);
      ownHeaders = own;
    } catch (_) {}
  }

  async function answerTokenQuestion(worker, message) {
    const answer = { [MESSAGE_FLAG]: VERSION, type: 'token', id: message.id, signedIn: !!ownHeaders, token: null };
    const login = String(message.login || '');
    const kind = message.playerType + '@' + message.platform;
    try {
      if (enabled && ownHeaders && /^[a-z0-9_]{1,25}$/.test(login) && OWN_SPARES.includes(kind)) {
        const response = await nativeFetch.call(window, 'https://gql.twitch.tv/gql', {
          method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(4500),
          headers: Object.assign({ 'Content-Type': 'application/json' }, ownHeaders),
          body: JSON.stringify({
            query: TOKEN_QUERY, variables: { login: login, playerType: message.playerType, platform: message.platform }
          })
        });
        const data = (await response.json()).data;
        const token = data && data.streamPlaybackAccessToken;
        if (token) answer.token = { value: String(token.value), signature: String(token.signature) };
      }
    } catch (_) {}
    try { worker.postMessage(answer); } catch (_) {}
  }

  function pageChannelName() {
    try {
      const match = /^\/([^/?#]+)/.exec(location.pathname || '');
      if (match) return decodeURIComponent(match[1]).toLowerCase();
      const queryChannel = new URL(location.href).searchParams.get('channel') || '';
      return /^[a-z0-9_]{1,25}$/i.test(queryChannel) ? queryChannel.toLowerCase() : '';
    } catch (_) {
      return '';
    }
  }

  function channelFromMasterUrl(url) {
    const match = /\/api\/(?:v2\/)?channel\/hls\/([^/?#]+)\.m3u8/i.exec(String(url || ''));
    if (!match) return '';
    try { return decodeURIComponent(match[1]).toLowerCase(); } catch (_) { return match[1].toLowerCase(); }
  }

  let lastMaster = null;
  const masterSnapshots = new Map();

  function broadcastMaster(url, text) {
    if (!text) return;
    const fetchedChannel = channelFromMasterUrl(url);
    const currentChannel = pageChannelName();
    const channel = fetchedChannel || currentChannel;
    if (!channel) return;
    const snapshot = { url: url, text: text, channel: channel, at: Date.now() };
    masterSnapshots.delete(channel);
    masterSnapshots.set(channel, snapshot);
    for (const [name, cached] of masterSnapshots) {
      if (!cached || Date.now() - cached.at >= 120000) masterSnapshots.delete(name);
    }
    while (masterSnapshots.size > 6) masterSnapshots.delete(masterSnapshots.keys().next().value);
    const current = !currentChannel || currentChannel === channel;
    // On a fresh load the master is fetched before the player creates its worker,
    // so a live broadcast alone would reach nobody. Keep the last one and replay
    // it on handshake -- that is precisely the pre-roll case. A SPA can fetch the
    // next channel before location.pathname changes, so cache/map that master too
    // without activating it over the stream that is still current.
    if (current) lastMaster = snapshot;
    for (const worker of workers) {
      try {
        worker.postMessage({ [MESSAGE_FLAG]: VERSION, type: 'master', url: url, text: text,
          channel: channel, current: current });
      } catch (_) {}
    }
  }

  function currentMasterSnapshot() {
    const currentChannel = pageChannelName();
    if (currentChannel) {
      const cached = masterSnapshots.get(currentChannel);
      if (cached && Date.now() - cached.at < 120000) return cached;
      if (lastMaster && currentChannel === lastMaster.channel) return lastMaster;
      return null;
    }
    if (!lastMaster) return null;
    if (!currentChannel && Date.now() - lastMaster.at < 120000) return lastMaster;
    return null;
  }

  // Blocking the request strands Twitch's ad lifecycle. A local 204 follows
  // its no-fill path without parsing an ad body; leave XHR native because a
  // partial synthetic XHR can break the player.
  function emptyAdResponse() {
    return new Response(null, { status: 204, statusText: 'No Content' });
  }

  // In Low Latency the player holds two or three seconds of video, and every small hiccup stops the picture.
  // Answer false only for an unset preference; preserve the viewer’s explicit Twitch choice.
  // Never write Twitch’s key, so disabling this restores its default on the next player load.
  const LOW_LATENCY_KEY = 'lowLatencyModeEnabled';
  function installSteadyPlaybackPreference() {
    let proto = null;
    try { proto = window.Storage && window.Storage.prototype; } catch (_) { return; }
    const nativeGetItem = proto && proto.getItem;
    if (typeof nativeGetItem !== 'function' || nativeGetItem.__woTwitchCurrent === VERSION) return;
    function getItem(key) {
      const value = nativeGetItem.apply(this, arguments);
      try {
        if (value === null && key === LOW_LATENCY_KEY && !woDisposed && steadyPlayback &&
            this === window.localStorage) return 'false';
      } catch (_) {}
      return value;
    }
    try {
      Object.defineProperty(getItem, '__woTwitchCurrent', { value: VERSION });
      Object.defineProperty(getItem, 'name', { value: 'getItem' });
      Object.defineProperty(getItem, 'length', { value: 1 });
      getItem.toString = Function.prototype.toString.bind(nativeGetItem);
      proto.getItem = getItem;
      woRestore.push(() => { if (proto.getItem === getItem) proto.getItem = nativeGetItem; });
    } catch (_) {}
  }

  function installFetchHook() {
    if (typeof nativeFetch !== 'function' || nativeFetch.__woTwitchCurrent === VERSION) return;
    function fetchAfterConfig(context, args) {
      return afterConfig().then(() => twitchFetch.apply(context, args));
    }
    function fetchMaster(context, args, url) {
      const pending = nativeFetch.apply(context, args);
      return Promise.resolve(pending).then(async (response) => {
        try {
          if (response && response.ok) broadcastMaster(response.url || url, await response.clone().text());
        } catch (_) {}
        return response;
      });
    }
    function fetchGql(context, args, body) {
      const plan = localAnswers(body);
      if (plan && configPending()) return fetchAfterConfig(context, args);
      if (!plan || !enabled) return nativeFetch.apply(context, args);
      if (!plan.rest) return Promise.resolve(jsonResponse(plan.batch ? plan.answers : plan.answers[0]));
      const init = Object.assign({}, args[1] || {}, { body: plan.rest });
      const asked = args[1] && typeof args[1].body === 'string';
      const pending = nativeFetch.apply(context, asked ? [args[0], init] : [new Request(args[0], init)]);
      return withLocalAnswers(pending, plan);
    }
    function twitchFetch(input, init) {
      const args = arguments;
      const context = this;
      if (woDisposed || (trustedConfig && !enabled)) return nativeFetch.apply(context, args);
      const url = requestUrl(input);
      if (AD_SERVICE_URL_RE.test(url)) {
        if (configPending()) return fetchAfterConfig(context, args);
        return enabled ? Promise.resolve(emptyAdResponse()) : nativeFetch.apply(context, args);
      }
      // Passive and byte-preserving, so it also runs before settings arrive.
      if (MASTER_URL_RE.test(url)) return fetchMaster(context, args, url);
      if (!GQL_URL_RE.test(url)) return nativeFetch.apply(context, args);
      noteLogin(input, init);
      if (init && typeof init.body === 'string') return fetchGql(context, args, init.body);
      if (typeof Request !== 'undefined' && input instanceof Request &&
          String(init && init.method || input.method || '').toUpperCase() === 'POST') {
        return input.clone().text().then((body) => fetchGql(context, args, body), () => nativeFetch.apply(context, args));
      }
      return nativeFetch.apply(context, args);
    }
    try {
      Object.defineProperty(twitchFetch, '__woTwitchCurrent', { value: VERSION });
      Object.defineProperty(twitchFetch, 'name', { value: 'fetch' });
      Object.defineProperty(twitchFetch, 'length', { value: 1 });
      twitchFetch.toString = Function.prototype.toString.bind(nativeFetch);
    } catch (_) {}
    window.fetch = twitchFetch;
    woRestore.push(() => { if (window.fetch === twitchFetch) window.fetch = nativeFetch; });
  }

  // Hide native ad chrome only while a clean-stream swap is active.
  // Inject once outside the MutationObserver to avoid triggering a write/observe loop.

  let adChromeCssInstalled = false;
  function installAdChromeCss() {
    if (adChromeCssInstalled || woDisposed) return;
    try {
      const root = document.documentElement;
      if (!root) return;
      adChromeCssInstalled = true;
      const style = document.createElement('style');
      style.id = 'wo-twitch-ad-chrome';
      adChromeCss = style;
      const gate = 'html[data-wo-twitch-adblock="blocked-clean"] ';
      // Keep ad labels when no clean replacement exists; the text-only break placeholder has no safe selector.
      // Selectors that can match a video ancestor need :not(:has(video)) to avoid blanking playback.
      // Keep leaf-only rules free of :has() for engines without support.
      const leafSelectors = [
        '[data-a-target="video-ad-label"]',
        '[data-a-target="video-ad-countdown"]',
        '[data-a-target*="ad-countdown" i]',
        '[class*="circle-countdown" i]',
        '.player-twitch-ad-header',
        '.tw-ad-label',
        '.tw-ad-countdown'
      ];
      // Substring supersets of markers Twitch has used, plus the aria-labeled
      // chrome. Each of these can name a wrapper as easily as a badge, so none of
      // them is allowed to match an element that contains a video. The :where()
      // list additionally spares the player's own identities by name.
      const wrapperSelectors = [
        '[aria-label="Advertisement"]',
        '[data-a-target*="video-ad" i]',
        '[aria-label*="advertisement" i]',
        '.video-player__ad-info-container'
      ];
      const notPlayer = ':not(:has(video))' +
        ':not(:where(video,.video-player,.video-player__container,[data-a-target="video-player"],[data-a-target="video-ref"]))';
      // The picture-by-picture "watch while the ad plays" box. Twitch sometimes
      // wraps the GENUINE live stream in it, and hiding it then blanks the player
      // -- src/content.js:9068 refuses the same box for the same reason, using
      // the video container identity that is included here as the third test.
      const pbypBoxes = ['.picture-by-picture-player', '[data-a-target="pbyp-player-instance"]'];
      const notLiveBox = ':not(:has(video[aria-label="Twitch video player" i]))' +
        ':not(:has([data-a-target="video-ref"]))' +
        ':not(:has([data-test-selector="video-player__video-container"]))';
      style.textContent = leafSelectors.map((sel) => gate + sel).join(',') + '{display:none!important;}\n' +
        wrapperSelectors.map((sel) => gate + sel + notPlayer).join(',') + '{display:none!important;}\n' +
        pbypBoxes.map((sel) => gate + sel + notLiveBox).join(',') + '{display:none!important;}\n' +
        // Scoped under an ad box on purpose. The reference implementation hides
        // this overlay only once a non-live pbyp box was actually found
        // (src/content.js:9087); hiding it unconditionally would strip the chrome
        // off the very box the rule above deliberately spares.
        pbypBoxes.map((sel) => gate + sel + notLiveBox + ' .picture-by-picture-overlay').join(',') +
        '{display:none!important;}\n' +
        // The purple full-player "allow ads / get Turbo" gate. Matched by content
        // rather than by class, because the wrapper classes also back the pause,
        // loading and mature-content screens.
        gate + TWITCH_TURBO_OVERLAY_SELECTOR + '{display:none!important;}';
      root.appendChild(style);
    } catch (_) {}
  }

  function workerOriginIsTwitch(rawUrl) {
    try {
      const url = new URL(String(rawUrl), location.href);
      return TWITCH_HOST_RE.test(url.hostname) || /(^|\.)twitch\.tv$/i.test(new URL(url.origin).hostname);
    } catch (_) {
      return false;
    }
  }

  /* Synchronous because Worker() must return a worker whose script already holds the original
     source. Twitch's blob is only an importScripts() stub, so this reads about 100 bytes. */
  function readWorkerSource(url) {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', String(url), false);
      xhr.overrideMimeType('text/javascript');
      xhr.send();
      return typeof xhr.responseText === 'string' ? xhr.responseText : '';
    } catch (_) {
      return '';
    }
  }

  function applyWorkerAdState(worker, message) {
    if (enabled && (message.state === 'blocked-clean' || message.state === 'waiting')) {
      workerAdStates.set(worker, { state: message.state, soon: message.soon === true });
    } else workerAdStates.delete(worker);
    lastBreakAt = Date.now();
    showAdState();
  }

  function showAdState() {
    try {
      if (workerAdStates.size) {
        installAdChromeCss();
        document.documentElement.setAttribute('data-wo-twitch-adblock', 'blocked-clean');
      } else document.documentElement.removeAttribute('data-wo-twitch-adblock');
    } catch (_) {}
    if (!waitingForVideo()) hideWaitingNote();
    else if (waitingNote) writeWaitingNote();
    else if (!waitingNoteTimer && !woDisposed) waitingNoteTimer = woTimeout(showWaitingNote, WAITING_NOTE_AFTER_MS);
  }

  function twitchWorkerRuntime(runtimeVersion, initiallyEnabled, initialMaster, settingsHoldMs, recordingAtStart, tokenQuery, debug) {
    'use strict';

    const FLAG = '__woTwitchAdblock';
    const CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
    const GQL_RE = /^https:\/\/gql\.twitch\.tv\/gql(?:[?#]|$)/i;
    const AD_URI_RE = /\/(?:adsquared|_404|processing)\/|\/stitched-ad(?:[-_.\/]|$)/i;
    const AD_RANGE_RE = /CLASS="twitch-(?:stitched-ad|ad-quartile|maf-ad)"/i;
    const AD_ID_RE = /\d{6,}/;
    const PART_RE = /[?&]wo-part=(\d+)$/;

    /* Twitch finishes its recording in pieces of about ten seconds and lists each when it is complete, on some
       channels two seconds after that. From one piece to the next the time is even to a third of a second, and looking
       for it and loading it take up to another second. */
    const RECORDED_SECONDS = 11;
    const PIECE_SPARE_SECONDS = 1.6;
    /* The player itself uses 1.03 to catch up with a live stream. */
    const CATCH_UP = 1.05;
    const LISTED_ENTRIES = 15;
    const LISTED_SECONDS = 32;
    const KEPT_ENTRIES = 40;
    const KEPT_PARTS = 10;
    const KEPT_PIECES = 3;
    const KEPT_SESSIONS = 6;
    const LIST_HOLD_MS = 2000;
    const OPENING_HOLD_MS = 7000;
    const OPENING_WAIT_MS = 4500;
    const OPENING_SPARE_MS = 2500;
    const LIST_FAILURE_MS = 45 * 1000;
    const SETTLED_MS = 900;
    const AWAY_MS = 6000;
    const HOLD_BACK_MS = 20 * 1000;
    const JUMP_AGAIN_MS = 30 * 1000;
    const FAR_SECONDS = 15;
    const SLIPPED_SECONDS = 3.5;
    const OLD_SECONDS = 6;
    const FILL_STEP_MS = 400;
    const ASLEEP_MS = 5000;
    const SPARE_POLL_MS = 1000;
    const SPARE_STUCK_MS = 6500;
    const SPARE_SLOW_MS = 900;
    const SPARE_LOST_MS = 60 * 1000;
    const BETTER_SPARES = 3;
    const BETTER_SPARE_MS = 3000;
    const RECORDING_AFTER_MS = 1200;
    const RECORDING_RETRY_MS = 60 * 1000;
    const UNREACHED_MS = 1000;
    const RECORDING_WORKS_MS = 25 * 1000;
    const RECORDING_STALE_MS = 2500;
    const PIECE_POLL_MS = 400;
    const STUCK_MS = 18 * 1000;
    const HOLD_LIMIT_MS = 240 * 1000;
    const QUIET_MS = 20 * 1000;
    const CATCH_UP_AFTER_MS = 2000;
    const PACE_MS = 8000;
    const USUAL_SECONDS = 5;
    const PLAYER_GONE_MS = 15 * 1000;
    const PATIENCE_MS = 800;
    const PATIENCE_LIMIT_MS = 1500;
    const SECOND_LINE_MS = 10 * 1000;
    const SECOND_LINE_RETRY_MS = 60 * 1000;
    const ENTRY_ANSWER_MS = 4000;
    const ENTRY_SILENCE_MS = 1000;
    const SLOW_SILENCE_MS = 8000;
    /* Milliseconds for a second of the best quality: a connection that needs less has room for any, or for that one. */
    const ROOMY_MS = 600;
    const ROOM_ENOUGH_MS = 800;
    const ENTRY_RETRIES_MS = [300, 500, 1300, 2800];
    const SAME_MOMENT = 0.06;
    const WATCH_MS = 2000;
    const PLENTY_SECONDS = 12;

    /* What a spare session is asked for as. Asked too often, Twitch puts its ads into every signed out one, so they
       are opened sparingly, and the kinds marked "own" go out with the viewer's own login. One that turns out to
       have an ad goes to the back. */
    const spareKinds = [
      { type: 'mobile_feed', platform: 'android' }, { type: 'site', platform: 'android', own: true },
      { type: 'picture-by-picture', platform: 'web', own: true }, { type: 'popout', platform: 'web' },
      { type: 'autoplay', platform: 'android', own: true }, { type: 'site', platform: 'android' },
      { type: 'embed', platform: 'web' }, { type: 'autoplay', platform: 'android' }, { type: 'frontpage', platform: 'web' }
    ];

    let active = initiallyEnabled !== false;
    let recordingAllowed = recordingAtStart !== false;
    /* settingsHoldMs is null once the page has verified settings. Until its first config message this
       worker stays inactive and holds what it would rewrite for at most settingsHoldMs. */
    let configured = settingsHoldMs == null;
    let configWaiters = !configured && Number(settingsHoldMs) > 0 ? [] : null;
    const configHoldTimer = configWaiters ? setTimeout(releaseConfigHold, Number(settingsHoldMs)) : 0;
    const realFetch = self.fetch.bind(self);
    const sessions = [];
    const tracks = new Map();
    const players = new Map();
    const recordings = new Map();
    const headers = new Map();
    const parts = new Map();
    const pieceSources = new Map();
    const listed = new Map();
    /* The last address asked for that was in none of those lists: while the ad blocker is off, the player's last entry. */
    let unlisted = '';
    const tokenWaiters = new Map();
    let tokensAsked = 0;
    let signedIn = true;
    let shown = 'clear';
    /* The video formats this browser's player asks for. A copy in any other might not play. */
    let formats = 'h264';

    function releaseConfigHold() {
      const waiters = configWaiters || [];
      configWaiters = null;
      clearTimeout(configHoldTimer);
      for (const resolve of waiters) {
        try { resolve(); } catch (_) {}
      }
    }

    function post(type, extra) {
      try {
        self.postMessage(Object.assign({ [FLAG]: runtimeVersion, type: type }, extra || {}));
      } catch (_) {}
    }

    function wlog(m) { if (debug) post('log', { m: m }); }

    /* Tells the page that a break is being covered, that the picture has to wait for clean video, or neither. */
    const STATES = ['clear', 'blocked-clean', 'waiting', 'waiting soon'];

    function setAdState(target, state) {
      target.state = state;
      tellState();
    }

    /* A player that was given another channel leaves its old session behind, and that one no longer counts. */
    function tellState() {
      let now = 0;
      for (const target of sessions) {
        const watched = !players.size || Array.from(players.values()).some((player) => player.channel === target.channel);
        if (watched && Date.now() - target.polledAt < PLAYER_GONE_MS) now = Math.max(now, STATES.indexOf(target.state));
      }
      if (shown === STATES[now]) return;
      shown = STATES[now];
      post('ad-state', { state: shown.split(' ')[0], soon: now === 3 });
    }

    const waiting = (target) => target.state.startsWith('waiting');

    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    /* Keeps a map from growing for as long as the page is open. */
    function trim(map, size) {
      for (const key of map.keys()) {
        if (map.size <= size) break;
        map.delete(key);
      }
    }

    function urlOf(input) {
      try {
        return typeof input === 'string' ? input : String(input && input.url || input || '');
      } catch (_) {
        return '';
      }
    }

    function parsedUrl(url) {
      try { return new URL(String(url || '')); } catch (_) { return null; }
    }

    function canonical(url) {
      const value = parsedUrl(url);
      return value ? value.origin + value.pathname : String(url || '').split(/[?#]/)[0];
    }

    /* A live list. Videos and clips have theirs elsewhere, and usher hands out the masters. */
    function twitchMediaUrl(url) {
      const value = parsedUrl(url);
      return !!value && /(^|\.)ttvnw\.net$/i.test(value.hostname) && !/^usher\./i.test(value.hostname) &&
        /\.m3u8$/i.test(value.pathname);
    }

    function masterPlaylistUrl(url) {
      const value = parsedUrl(url);
      return !!value && /(^|\.)ttvnw\.net$/i.test(value.hostname) &&
        /\/api\/(?:v2\/)?channel\/hls\/[^/]+\.m3u8$/i.test(value.pathname);
    }

    function channelName(value) {
      const channel = String(value || '').trim().toLowerCase();
      return /^[a-z0-9_]{1,25}$/.test(channel) ? channel : '';
    }

    function channelFromMaster(url) {
      const match = /\/hls\/([^./?]+)\.m3u8/i.exec(String(url || ''));
      return match ? channelName(match[1]) : '';
    }

    function absoluteUrl(raw, base) {
      try { return new URL(String(raw || '').trim(), base).href; } catch (_) { return String(raw || '').trim(); }
    }

    function attribute(line, name) {
      const match = new RegExp('[:,]' + name + '=(?:"([^"]*)"|([^,]*))').exec(line);
      return match ? (match[1] !== undefined ? match[1] : match[2]) : '';
    }

    function requestSignals(input, init) {
      const signals = [];
      try {
        if (init && init.signal) signals.push(init.signal);
        if (typeof Request !== 'undefined' && input instanceof Request && input.signal &&
            !signals.includes(input.signal)) signals.push(input.signal);
      } catch (_) {}
      return signals;
    }

    function requestAborted(input, init) {
      return requestSignals(input, init).some((signal) => signal.aborted);
    }

    function namedResponse(like, body, headerValues) {
      const response = new Response(body, {
        status: like.status || 200, statusText: like.statusText || 'OK', headers: headerValues
      });
      try {
        Object.defineProperty(response, 'url', { value: like.url || '', configurable: true });
        Object.defineProperty(response, 'redirected', { value: !!like.redirected, configurable: true });
        Object.defineProperty(response, 'type', { value: like.type || 'basic', configurable: true });
      } catch (_) {}
      return response;
    }

    function responseWithText(response, text, contentType) {
      try {
        const values = new Headers(response.headers || {});
        values.delete('content-length');
        values.set('content-type', contentType);
        return namedResponse(response, text, values);
      } catch (_) {
        return response;
      }
    }

    function playlistResponse(response, url, text, original) {
      if (response && text === original) return response;
      return responseWithText(response && response.ok ? response : { url: url }, text, 'application/vnd.apple.mpegurl');
    }

    /* One request that is given up after ms, or as soon as any of the signals says so. */
    async function tryFetch(input, init, ms, read, signals) {
      const controller = new AbortController();
      const stop = () => controller.abort();
      if (signals.some((signal) => signal.aborted)) stop();
      for (const signal of signals) signal.addEventListener('abort', stop, { once: true });
      const timer = setTimeout(stop, ms);
      try {
        const response = await realFetch(input, Object.assign({}, init || {}, { signal: controller.signal }));
        return read ? await read(response) : response;
      } finally {
        clearTimeout(timer);
        if (read) for (const signal of signals) signal.removeEventListener('abort', stop);
      }
    }

    /* Everything from one host travels over one connection, and every few minutes such a connection stops for up to
       five seconds while others are fine. Browsers keep requests that may carry cookies on a connection of their own.
       The extension has a network rule that takes any cookie off such a request and lets it read the answer. The rule
       knows it by this mark, which never leaves the browser. */
    const SECOND_LINE = '#wo-second-line';
    const VIDEO_HOST_RE = /(?:^|\.)(?:ttvnw|cloudfront)\.net$/i;
    const lines = new Map();

    /* What is known of a host's second connection: not to be used before, and to be asked first until. */
    function lineTo(url) {
      const value = parsedUrl(url);
      if (!value || !VIDEO_HOST_RE.test(value.hostname)) return null;
      if (!lines.has(value.hostname)) lines.set(value.hostname, { from: 0, first: 0 });
      trim(lines, 20);
      return lines.get(value.hostname);
    }

    /* When an answer takes unusually long the same is asked a second time, and the first answer counts. */
    let usualAnswerMs = 200;
    let heard = null;
    const nextAnswer = () => {
      if (!heard) {
        heard = {};
        heard.promise = new Promise((resolve) => { heard.resolve = resolve; });
      }
      return heard.promise;
    };

    function boundedFetch(input, init, ms, read) {
      const signals = requestSignals(input, init);
      const url = urlOf(input);
      const line = lineTo(url);
      const second = line && Date.now() >= line.from ? url + SECOND_LINE : '';
      return new Promise((resolve, reject) => {
        const tries = [];
        const began = Date.now();
        let failed = 0;
        let refused = false;
        let settled = false;
        const another = (address) => {
          const own = new AbortController();
          tries.push(own);
          const at = Date.now();
          const how = address ? { credentials: 'include', cache: 'no-store', headers: init && init.headers || {} } : init;
          tryFetch(address || input, how, ms, read, signals.concat(own.signal)).then((answer) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            usualAnswerMs += (Math.min(2000, Date.now() - at) - usualAnswerMs) / 12;
            for (const other of tries) if (other !== own) other.abort();
            if (heard) heard.resolve();
            heard = null;
            if (own !== tries[0]) {
              if (line) line.first = address ? Date.now() + SECOND_LINE_MS : 0;
              if (refused && !address) line.from = Date.now() + SECOND_LINE_RETRY_MS;
              wlog('  slow answer: ' + (address ? 'the second connection' : 'a second try') + ' needed ' + (Date.now() - at) +
                ' ms, asked after ' + (at - began));
            }
            resolve(answer);
          }, (error) => {
            if (settled) return;
            failed++;
            const over = Date.now() - began > ms / 2 || signals.some((signal) => signal.aborted);
            if (address) refused = true;
            if (!over && tries.length < (second ? 3 : 2)) {
              clearTimeout(timer);
              another(refused ? '' : second);
            } else if (failed === tries.length) {
              settled = true;
              clearTimeout(timer);
              reject(error);
            }
          });
        };
        const first = line && Date.now() < line.first ? second : '';
        const timer = setTimeout(() => { if (!settled && tries.length < 2) another(first ? '' : second); },
          Math.max(PATIENCE_MS, Math.min(PATIENCE_LIMIT_MS, usualAnswerMs * 4)));
        another(first);
      });
    }

    async function fetchBytes(url, ms, headerValues) {
      return boundedFetch(url, { headers: headerValues || {}, credentials: 'omit', cache: 'no-store' }, ms, async (response) => {
        if (!response.ok) throw new Error('http ' + response.status);
        return { response: response, bytes: new Uint8Array(await response.arrayBuffer()) };
      });
    }

    async function fetchText(url, ms) {
      return new TextDecoder().decode((await fetchBytes(url, ms)).bytes);
    }

    /* Asked as a signed out visitor. No cookie, login or device identity of the viewer goes with it. */
    async function askTwitch(query, variables) {
      return boundedFetch('https://gql.twitch.tv/gql', {
        method: 'POST', credentials: 'omit',
        headers: { 'Client-ID': CLIENT_ID, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query, variables: variables })
      }, 6000, async (response) => {
        const answer = await response.json();
        return answer && answer.data || null;
      });
    }

    const NOT_SIGNED_IN = 'not signed in';

    /* The viewer's login never comes in here. The page asks Twitch and passes on the stream's token alone. */
    function askThroughPage(channel, kind) {
      return new Promise((resolve, reject) => {
        const id = ++tokensAsked;
        const timer = setTimeout(() => answered({}), 5000);
        const answered = (message) => {
          clearTimeout(timer);
          tokenWaiters.delete(id);
          if (message.signedIn === false) {
            signedIn = false;
            reject(new Error(NOT_SIGNED_IN));
          } else resolve(message.token || null);
        };
        tokenWaiters.set(id, answered);
        post('token', { id: id, login: channel, playerType: kind.type, platform: kind.platform });
      });
    }

    function usherUrl(path, token, platform) {
      const url = new URL('https://usher.ttvnw.net' + path + '.m3u8');
      const query = {
        allow_source: 'true', allow_audio_only: 'true', platform: platform, player_backend: 'mediaplayer',
        playlist_include_framerate: 'true', supported_codecs: formats,
        p: String(Math.floor(Math.random() * 1e7)), sig: token.signature, token: token.value
      };
      for (const name of Object.keys(query)) url.searchParams.set(name, query[name]);
      return url.href;
    }

    /* ---- Playlists ---- */

    function readMaster(text, base) {
      const lines = String(text || '').split('\n');
      const variants = [];
      for (let index = 0; index < lines.length - 1; index++) {
        const line = lines[index].trim();
        if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;
        const next = lines[index + 1].trim();
        if (!next || next[0] === '#') continue;
        const size = /^(\d+)x(\d+)$/.exec(attribute(line, 'RESOLUTION')) || [];
        variants.push({
          url: absoluteUrl(next, base),
          name: attribute(line, 'VIDEO') || attribute(line, 'IVS-NAME'),
          area: Number(size[1] || 0) * Number(size[2] || 0),
          height: Number(size[2] || 0),
          fps: Math.round(Number(attribute(line, 'FRAME-RATE') || 0)),
          codecs: attribute(line, 'CODECS'),
          bandwidth: Number(attribute(line, 'BANDWIDTH') || 0)
        });
      }
      return variants;
    }

    function videoCodec(variant) {
      const match = /(avc|hvc|hev|av0|vp0?9)/i.exec(String(variant.codecs || ''));
      return match ? match[1].toLowerCase().replace('hev', 'hvc') : '';
    }

    /* The same quality in another master, or else the nearest one that is no larger. */
    function sameRendition(variants, wanted) {
      const codec = videoCodec(wanted);
      const alike = variants.filter((variant) => videoCodec(variant) === codec);
      const exact = alike.find((variant) => variant.area === wanted.area && variant.fps === wanted.fps) ||
        alike.find((variant) => variant.name && variant.name === wanted.name && variant.area === wanted.area);
      if (exact) return { variant: exact, exact: true };
      if (!wanted.area) return null;
      const nearest = variants.filter((variant) => variant.area && variant.area <= wanted.area)
        .sort((left, right) => right.area - left.area || (videoCodec(right) === codec) - (videoCodec(left) === codec) ||
          right.fps - left.fps)[0];
      return nearest ? { variant: nearest, exact: false } : null;
    }

    /* Twitch counts the broadcast itself in EXT-X-TWITCH-LIVE-SEQUENCE. The count goes on underneath an ad and
       is the same in every session and quality, so a number says exactly which seconds an entry holds. */
    function readPlaylist(text, base) {
      const list = { sequence: 0, elapsed: 0, counted: false, head: [], entries: [], hints: [], ads: 0, ended: false };
      const ranges = [];
      let number = null;
      let source = '';
      let map = '';
      let pdt = 0;
      let split = false;
      let extinf = null;
      let tags = [];
      let body = false;
      for (const raw of String(text || '').split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        if (line[0] !== '#') {
          if (!extinf) continue;
          const url = absoluteUrl(line, base);
          const title = extinf.title;
          const signs = (title && title !== 'live' ? 1 : 0) + (source && source !== 'live' ? 1 : 0) +
            (pdt && ranges.some((range) => pdt > range.from - 250 && pdt < range.to - 250) ? 1 : 0);
          const ad = signs > 1 || AD_ID_RE.test(title) || AD_ID_RE.test(source) || AD_URI_RE.test(canonical(url));
          list.entries.push({
            number: ad ? null : number, url: url, dur: extinf.dur, map: map, pdt: pdt, split: split, tags: tags, ad: ad
          });
          if (ad) {
            list.ads++;
            number = null;
          } else if (number !== null) number++;
          if (pdt) pdt += extinf.dur * 1000;
          extinf = null;
          split = false;
          tags = [];
          continue;
        }
        if (line.startsWith('#EXT-X-DATERANGE:')) {
          const kind = attribute(line, 'CLASS');
          if (kind === 'twitch-stitched-ad') {
            const from = Date.parse(attribute(line, 'START-DATE'));
            const seconds = Number(attribute(line, 'DURATION') || 0);
            ranges.push({ from: from, to: from + seconds * 1000 });
          } else if (kind === 'twitch-stream-source') {
            source = attribute(line, 'X-TV-TWITCH-STREAM-SOURCE');
            if (source !== 'live') continue;
          }
          if (!AD_RANGE_RE.test(line)) (body ? tags : list.head).push(line);
          continue;
        }
        const colon = line.indexOf(':');
        const tag = colon < 0 ? line : line.slice(0, colon);
        const value = colon < 0 ? '' : line.slice(colon + 1);
        if (/^#EXT(?:INF|-X-(?:DISCONTINUITY|MAP|PROGRAM-DATE-TIME))$/.test(tag)) body = true;
        switch (tag) {
          case '#EXT-X-MEDIA-SEQUENCE': list.sequence = Number(value) || 0; break;
          case '#EXT-X-TWITCH-LIVE-SEQUENCE': number = Number(value); list.counted = true; break;
          case '#EXT-X-TWITCH-ELAPSED-SECS': list.elapsed = Number(value) || 0; break;
          case '#EXT-X-TWITCH-TOTAL-SECS': break;
          case '#EXT-X-START': break;
          case '#EXT-X-DISCONTINUITY': split = true; break;
          case '#EXT-X-MAP': map = absoluteUrl(attribute(line, 'URI'), base); break;
          case '#EXT-X-PROGRAM-DATE-TIME': pdt = Date.parse(value) || 0; break;
          case '#EXT-X-TWITCH-PREFETCH': list.hints.push(absoluteUrl(value, base)); break;
          case '#EXT-X-ENDLIST': list.ended = true; break;
          case '#EXTINF': {
            const comma = value.indexOf(',');
            extinf = { dur: parseFloat(value) || 0, title: comma < 0 ? '' : value.slice(comma + 1).trim() };
            break;
          }
          default: (body ? tags : list.head).push(line);
        }
      }
      return list;
    }

    /* ---- Cutting a recorded piece back into the live entries it was made of ---- */

    const TICKS = 90000;
    const WRAP_SECONDS = 8589934592 / TICKS;

    /* Seconds from one frame to another. The clock of a transport stream starts over every 26 hours or so. */
    function secondsBetween(from, to, map) {
      const gap = to - from;
      if (map) return gap;
      return gap > WRAP_SECONDS / 2 ? gap - WRAP_SECONDS : gap < -WRAP_SECONDS / 2 ? gap + WRAP_SECONDS : gap;
    }

    function pesTicks(bytes, at) {
      return (bytes[at] & 0x0e) * 536870912 + bytes[at + 1] * 4194304 + (bytes[at + 2] & 0xfe) * 16384 +
        bytes[at + 3] * 128 + (bytes[at + 4] >> 1);
    }

    /* One transport packet: which stream it belongs to and, when a frame starts in it, that frame's time. */
    function readPacket(bytes, at, out) {
      out.pid = ((bytes[at + 1] & 0x1f) << 8) | bytes[at + 2];
      out.ticks = -1;
      out.stream = 0;
      const field = (bytes[at + 3] >> 4) & 3;
      if (!(bytes[at + 1] & 0x40) || !(field & 1)) return out;
      let p = at + 4;
      if (field & 2) p += 1 + bytes[p];
      if (p + 14 > at + 188 || bytes[p] || bytes[p + 1] || bytes[p + 2] !== 1) return out;
      out.stream = bytes[p + 3];
      if (bytes[p + 7] & 0x80) out.ticks = pesTicks(bytes, p + 9);
      return out;
    }

    const isVideo = (stream) => stream >= 0xe0 && stream <= 0xef;
    const isSound = (stream) => stream >= 0xc0 && stream <= 0xdf;

    /* When the first frame is shown, in seconds, or null. */
    function transportTime(bytes) {
      const packet = {};
      let sound = null;
      for (let at = 0; at + 188 <= bytes.length; at += 188) {
        if (bytes[at] !== 0x47) return null;
        readPacket(bytes, at, packet);
        if (packet.ticks < 0) continue;
        if (isVideo(packet.stream)) return packet.ticks / TICKS;
        if (sound === null && isSound(packet.stream)) sound = packet.ticks / TICKS;
      }
      return sound;
    }

    /* Every live entry opens with a fresh program table, so each table marks a cut. In the recording sound can
       sit seconds away from its picture, so it goes to the entry its own time belongs to. */
    function cutTransport(bytes, partial) {
      const cuts = [];
      const packet = {};
      let video = false;
      for (let at = 0; at + 188 <= bytes.length; at += 188) {
        if (bytes[at] !== 0x47) return null;
        readPacket(bytes, at, packet);
        if (packet.pid === 0) cuts.push({ at: at, ticks: null, video: false });
        else if (packet.ticks >= 0 && cuts.length) {
          const cut = cuts[cuts.length - 1];
          if (isVideo(packet.stream)) {
            if (!cut.video) cut.ticks = packet.ticks;
            cut.video = video = true;
          } else if (cut.ticks === null && isSound(packet.stream)) cut.ticks = packet.ticks;
        }
      }
      const usable = (cut) => cut.ticks !== null && (!video || cut.video);
      while (partial && cuts.length && !usable(cuts[cuts.length - 1])) cuts.pop();
      if (!cuts.length || cuts[0].at !== 0 || !cuts.every(usable)) return null;
      const runs = cuts.map(() => []);
      const size = cuts.map(() => 0);
      const owner = new Map();
      const sound = new Set();
      let table = -1;
      let open = null;
      for (let at = 0; at + 188 <= bytes.length; at += 188) {
        readPacket(bytes, at, packet);
        if (packet.pid === 0 && table + 1 < cuts.length) table++;
        let part = table;
        if (packet.ticks >= 0 && !isVideo(packet.stream)) {
          part = 0;
          while (part + 1 < cuts.length &&
              secondsBetween(cuts[part + 1].ticks / TICKS, packet.ticks / TICKS, '') > -0.0001) part++;
          owner.set(packet.pid, part);
          if (isSound(packet.stream)) sound.add(packet.pid);
        } else if (packet.stream) owner.set(packet.pid, table);
        else if (owner.has(packet.pid)) part = owner.get(packet.pid);
        if (open && open.part === part && open.to === at) open.to = at + 188;
        else runs[part].push(open = { part: part, from: at, to: at + 188 });
        size[part] += 188;
      }
      const found = cuts.map((cut, index) => ({
        time: cut.ticks / TICKS, build: () => joined(bytes, runs[index], size[index])
      }));
      /* While a piece is still arriving, an entry is whole once every sound track has moved past it. */
      found.ready = partial ? Math.min(cuts.length - 1, ...Array.from(sound, (pid) => owner.get(pid))) : cuts.length;
      return found;
    }

    function joined(bytes, runs, size) {
      if (runs.length === 1) return bytes.subarray(runs[0].from, runs[0].to);
      const out = new Uint8Array(size);
      let at = 0;
      for (const run of runs) {
        out.set(bytes.subarray(run.from, run.to), at);
        at += run.to - run.from;
      }
      return out;
    }

    function boxes(bytes, from, to) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const found = [];
      let at = from;
      while (at + 8 <= to) {
        let size = view.getUint32(at);
        const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
        let header = 8;
        if (size === 1 && at + 16 <= to) { size = Number(view.getBigUint64(at + 8)); header = 16; }
        if (size < header) break;
        found.push({ type: type, at: at, body: at + header, end: at + size, whole: at + size <= to });
        at += size;
      }
      return found;
    }

    /* Which track carries the picture, and how many ticks it has to a second. */
    function readInit(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const moov = boxes(bytes, 0, bytes.length).find((box) => box.type === 'moov');
      if (!moov) return null;
      let fallback = null;
      for (const trak of boxes(bytes, moov.body, moov.end).filter((box) => box.type === 'trak')) {
        const inner = boxes(bytes, trak.body, trak.end);
        const header = inner.find((box) => box.type === 'tkhd');
        const media = inner.find((box) => box.type === 'mdia');
        if (!header || !media) continue;
        const id = view.getUint32(header.body + (bytes[header.body] === 1 ? 20 : 12));
        let scale = 0;
        let kind = '';
        for (const box of boxes(bytes, media.body, media.end)) {
          if (box.type === 'mdhd') scale = view.getUint32(box.body + (bytes[box.body] === 1 ? 20 : 12));
          if (box.type === 'hdlr') kind = String.fromCharCode(...bytes.subarray(box.body + 8, box.body + 12));
        }
        if (kind === 'vide') return { id: id, scale: scale, video: true };
        if (!fallback) fallback = { id: id, scale: scale, video: false };
      }
      return fallback;
    }

    function readFragment(bytes, moof, track) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (const traf of boxes(bytes, moof.body, moof.end).filter((box) => box.type === 'traf')) {
        const inner = boxes(bytes, traf.body, traf.end);
        const header = inner.find((box) => box.type === 'tfhd');
        if (!header || view.getUint32(header.body + 4) !== track.id) continue;
        const flags = view.getUint32(header.body) & 0xffffff;
        let preset = null;
        if (flags & 0x20) {
          preset = view.getUint32(header.body + 8 + (flags & 1 ? 8 : 0) + (flags & 2 ? 4 : 0) +
            (flags & 8 ? 4 : 0) + (flags & 0x10 ? 4 : 0));
        }
        const time = inner.find((box) => box.type === 'tfdt');
        const run = inner.find((box) => box.type === 'trun');
        if (!time || !run) return null;
        const stamp = bytes[time.body] === 1 ? Number(view.getBigUint64(time.body + 4)) : view.getUint32(time.body + 4);
        const how = view.getUint32(run.body) & 0xffffff;
        let at = run.body + 8 + (how & 1 ? 4 : 0);
        let sample = preset;
        if (how & 4) sample = view.getUint32(at);
        else if (how & 0x400) sample = view.getUint32(at + (how & 0x100 ? 4 : 0) + (how & 0x200 ? 4 : 0));
        return { stamp: stamp, key: sample === null || !(sample & 0x10000) };
      }
      return null;
    }

    /* A live entry is one keyframe's worth of fragments, together with the event boxes written ahead of it. */
    function cutFragments(bytes, track, partial) {
      const cuts = [];
      let from = 0;
      for (const box of boxes(bytes, 0, bytes.length)) {
        if (!box.whole) {
          if (partial) break;
          return null;
        }
        if (box.type === 'moof') {
          const fragment = readFragment(bytes, box, track);
          if (fragment && (fragment.key || !cuts.length)) cuts.push({ at: from, time: fragment.stamp / track.scale });
        }
        if (box.type === 'mdat') from = box.end;
      }
      if (!cuts.length || cuts[0].at !== 0) return null;
      const found = cuts.map((cut, index) => ({
        time: cut.time,
        build: () => bytes.subarray(cut.at, index + 1 < cuts.length ? cuts[index + 1].at : bytes.length)
      }));
      found.ready = partial ? cuts.length - 1 : cuts.length;
      return found;
    }

    function fragmentTime(bytes, track) {
      for (const box of boxes(bytes, 0, bytes.length)) {
        const fragment = box.type === 'moof' && box.whole ? readFragment(bytes, box, track) : null;
        if (fragment) return fragment.stamp / track.scale;
      }
      return null;
    }

    /* The header an entry needs before it can be decoded, fetched once. */
    function headerAt(url) {
      let held = headers.get(url);
      if (!held) {
        held = fetchBytes(url, 5000).then((got) => {
          const track = readInit(got.bytes);
          if (!track) throw new Error('unreadable header');
          return { bytes: got.bytes, track: track };
        });
        held.catch(() => headers.delete(url));
        headers.set(url, held);
        trim(headers, 12);
      }
      return held;
    }

    async function sameHeader(left, right) {
      if (left === right) return true;
      if (!left || !right) return false;
      try {
        const [a, b] = await Promise.all([headerAt(left), headerAt(right)]);
        return a.bytes.length === b.bytes.length && a.bytes.every((value, index) => value === b.bytes[index]);
      } catch (_) {
        return false;
      }
    }

    /* When an entry's first frame is shown, read from its opening bytes. */
    async function openingTime(url, map) {
      const [got, header] = await Promise.all([
        fetchBytes(url, 4000, { Range: 'bytes=0-65535' }), map ? headerAt(map) : null
      ]);
      return header ? fragmentTime(got.bytes, header.track) : transportTime(got.bytes);
    }

    /* ---- The channel's live recording ---- */

    const RECORDING_QUERY = 'query($login: String!) { user(login: $login) { stream { archiveVideo { id } } ' +
      'videos(first: 1, type: ARCHIVE, sort: TIME) { edges { node { id status playbackAccessToken(params: ' +
      '{platform: "web", playerBackend: "mediaplayer", playerType: "site"}) { value signature } } } } } }';

    function openRecording(channel) {
      const held = recordings.get(channel);
      if (held && (held.found !== false || Date.now() - held.at < RECORDING_RETRY_MS)) return held.promise;
      const entry = { at: Date.now(), found: undefined, promise: null };
      entry.promise = findRecording(channel).then((recording) => {
        entry.found = !!recording;
        wlog('recording ' + (recording ? 'found, ' + recording.variants.length + ' qualities' : 'not available'));
        return recording;
      }, (error) => {
        entry.found = false;
        if (!answered(error)) entry.at -= RECORDING_RETRY_MS - UNREACHED_MS;
        wlog('recording lookup failed: ' + (error && error.message || error));
        return null;
      });
      recordings.set(channel, entry);
      trim(recordings, 4);
      return entry.promise;
    }

    async function findRecording(channel) {
      const data = await askTwitch(RECORDING_QUERY, { login: channel });
      const user = data && data.user;
      const video = user && user.videos && user.videos.edges[0] && user.videos.edges[0].node;
      const live = user && user.stream && user.stream.archiveVideo;
      const token = video && video.playbackAccessToken;
      if (!live || !token || video.status !== 'RECORDING' || String(live.id) !== String(video.id)) return null;
      const master = usherUrl('/vod/v2/' + encodeURIComponent(video.id), token, 'web');
      const variants = readMaster(await fetchText(master, 6000), master);
      return variants.length ? { variants: variants, sources: new Map() } : null;
    }

    /* Some viewers are sent recordings with ads in them. */
    const ADS_RECORDED = 'ads in the recording';

    function sourceFor(recording, track) {
      const match = sameRendition(recording.variants, track.variant);
      if (!match) return null;
      const key = match.variant.url + (match.exact ? '' : '#lower');
      let source = recording.sources.get(key);
      if (!source) {
        const best = Math.max(...recording.variants.map((variant) => variant.bandwidth));
        source = {
          variant: match.variant, exact: match.exact, pieces: [], length: 0, at: 0, readAt: 0, tie: null, loaded: new Map(),
          best: match.variant.bandwidth ? best / match.variant.bandwidth : 1
        };
        recording.sources.set(key, source);
      }
      return source;
    }

    function readRecording(text, source, last) {
      if (AD_RANGE_RE.test(text)) throw new Error(ADS_RECORDED);
      const pieces = [];
      let start = last ? last.start + last.dur : 0;
      let map = last ? last.map : '';
      let dur = 0;
      let split = false;
      for (const raw of text.split('\n')) {
        const line = raw.trim();
        if (line.startsWith('#EXTINF:')) dur = parseFloat(line.slice(8)) || 0;
        else if (line.startsWith('#EXT-X-MAP:')) map = absoluteUrl(attribute(line, 'URI'), source.variant.url);
        else if (line === '#EXT-X-DISCONTINUITY') split = true;
        else if (line && line[0] !== '#') {
          pieces.push({ name: line, url: absoluteUrl(line, source.variant.url), dur: dur, start: start, map: map, split: split });
          start += dur;
          split = false;
        }
      }
      return pieces;
    }

    /* The list only ever grows and is hundreds of kilobytes after a day, so later reads ask for its end alone. */
    async function refreshRecording(source) {
      const watched = Date.now() - source.readAt < 2000;
      source.at = Date.now();
      if (source.pieces.length) {
        const from = Math.max(0, source.length - 400);
        const got = await fetchBytes(source.variant.url, 4000, { Range: 'bytes=' + from + '-' });
        source.readAt = Date.now();
        const text = new TextDecoder().decode(got.bytes);
        const last = source.pieces[source.pieces.length - 1];
        const at = text.lastIndexOf('\n' + last.name + '\n');
        if (at >= 0) {
          const added = readRecording(text.slice(at + last.name.length + 2), source, last);
          if (!added.length) return false;
          if (watched) added[added.length - 1].seenAt = Date.now();
          source.pieces = source.pieces.concat(added).slice(-KEPT_ENTRIES);
          source.length = got.response.status === 206 ? from + got.bytes.length : got.bytes.length;
          return true;
        }
      }
      const got = await fetchBytes(source.variant.url, 6000);
      source.readAt = Date.now();
      source.length = got.bytes.length;
      source.tie = null;
      source.pieces = readRecording(new TextDecoder().decode(got.bytes), source, null).slice(-KEPT_ENTRIES);
      return source.pieces.length > 0;
    }

    /* Looks for a new piece from the moment it can be complete, more often the less video is left. */
    async function awaitPiece(source, hand, due) {
      const pace = Math.max(PIECE_POLL_MS, Math.min(1500, hand * 150));
      const wait = Math.max(due, source.at + pace - Date.now());
      if (wait > 0) await pause(Math.min(wait, 1000));
      if (wait > 1000) return;
      /* The far away storage some channels use takes most of a second to answer, so do not wait for one check
         to come back before sending the next. */
      const check = refreshRecording(source);
      check.catch(() => {});
      await Promise.race([check, pause(PIECE_POLL_MS)]);
    }

    /* How many seconds into the recording a moment of the broadcast lies. */
    async function placeOf(source, moment) {
      const newest = source.pieces[source.pieces.length - 1];
      if (!source.tie) source.tie = { start: newest.start, time: await openingTime(newest.url, newest.map) };
      if (source.tie.time === null) throw new Error('recorded piece without a time');
      return source.tie.start + secondsBetween(source.tie.time, moment, newest.map);
    }

    /* The recorded piece with that place in it, or null while it is still being finished. */
    function pieceAt(source, place) {
      const pieces = source.pieces;
      const newest = pieces[pieces.length - 1];
      if (place > newest.start + newest.dur - SAME_MOMENT) return null;
      let index = pieces.length - 1;
      while (index > 0 && pieces[index].start > place + SAME_MOMENT) index--;
      return pieces[index];
    }

    /* Downloads one piece and hands over each live entry in it as soon as all of it has arrived. */
    async function loadPiece(piece, controller, onPart) {
      const header = piece.map ? await headerAt(piece.map) : null;
      let began = 0;
      let handed = 0;
      let left = piece.dur;
      const hand = (bytes, done) => {
        const cut = header ? cutFragments(bytes, header.track, !done) : cutTransport(bytes, !done);
        if (!cut && done) throw new Error('piece does not divide');
        for (; cut && handed < cut.ready; handed++) {
          const next = cut[handed + 1];
          const dur = next ? secondsBetween(cut[handed].time, next.time, piece.map) : left;
          if (!(dur > 0.2 && dur < 20)) throw new Error('piece divides unevenly');
          left -= dur;
          const own = cut[handed].build();
          onPart({
            index: handed, time: cut[handed].time, dur: dur, offset: piece.dur - left - dur,
            bytes: own, ms: (Date.now() - began) * own.length / bytes.length
          });
        }
      };
      const init = { credentials: 'omit', cache: 'no-store', signal: controller.signal };
      const response = await boundedFetch(piece.url, init, 5000);
      if (!response.ok || !response.body) throw new Error('piece http ' + response.status);
      began = Date.now();
      const reader = unbroken(response, piece.url, init).body.getReader();
      let bytes = new Uint8Array(Number(response.headers.get('content-length')) || 1 << 20);
      let length = 0;
      let looked = 0;
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        if (length + next.value.length > bytes.length) {
          const wider = new Uint8Array(Math.max(bytes.length * 2, length + next.value.length));
          wider.set(bytes.subarray(0, length));
          bytes = wider;
        }
        bytes.set(next.value, length);
        length += next.value.length;
        if (length - looked > bytes.length / 12) {
          looked = length;
          hand(bytes.subarray(0, length), false);
        }
      }
      hand(bytes.subarray(0, length), true);
    }

    /* Each piece is downloaded once; whoever needs it shares the same download. */
    function cutPiece(source, piece, onPart) {
      let held = source.loaded.get(piece.url);
      if (!held) {
        held = { parts: [], listeners: new Set(), stop: new AbortController(), asked: false, done: null };
        held.done = loadPiece(piece, held.stop, (part) => {
          held.parts.push(part);
          for (const listener of held.listeners) listener(part);
        });
        held.done.catch(() => { if (source.loaded.get(piece.url) === held) source.loaded.delete(piece.url); });
        source.loaded.set(piece.url, held);
        trim(source.loaded, KEPT_PIECES);
        pieceSources.set(piece.url, { source: source, piece: piece });
        trim(pieceSources, 30);
      }
      if (onPart) {
        held.parts.forEach(onPart);
        held.listeners.add(onPart);
        const stop = () => held.listeners.delete(onPart);
        held.done.then(stop, stop);
      }
      return held.done.then(() => held.parts);
    }

    /* Recorded pieces nobody waits for any more would only take the line away from live video. */
    function dropPieces(target) {
      const recording = recordings.get(target.channel);
      if (!recording || !recording.found) return;
      recording.promise.then((found) => {
        const held = found ? Array.from(found.sources.values()).flatMap((source) => Array.from(source.loaded.values())) : [];
        for (const one of held) if (!one.asked) one.stop.abort();
      });
    }

    /* ---- The session: what the player has been given, and what is known of the broadcast ---- */

    function openSession(channel, text, base) {
      const asked = parsedUrl(base);
      const named = asked && asked.searchParams.get('supported_codecs');
      if (named && /^[a-z0-9,]+$/i.test(named)) formats = named;
      const held = sessions.find((other) => other.text === text);
      if (held) return held;
      const variants = readMaster(text, base);
      return variants.length ? addSession(channel, text, variants) : null;
    }

    function addSession(channel, text, variants) {
      const target = {
        channel: channel, text: text, variants: variants, tracks: [], track: null, head: [],
        /* An entry's number here is Twitch's own broadcast number plus shift, which is null until the two are
           matched up when a session opens on an ad. The player sees the number plus offset. */
        shift: 0, offset: 0, delta: 0, top: null, from: null, first: 0, newest: null, asked: null,
        clock: new Map(), aliases: new Map(), waiters: new Set(),
        engaged: false, restarting: true, reopened: false, run: 0, heldAt: 0, polledAt: 0, answeredAt: 0, farSince: 0,
        quietAt: 0, dryAt: 0,
        slipped: false, usual: 0, late: 0, state: 'clear', stuckAt: 0, hidden: false,
        spares: [], lead: null, nextSpareAt: 0, refusals: 0, better: 0, wanted: null, wantedAt: 0, lookedAt: 0, adsSince: 0,
        filling: false, reading: false, recordedAt: 0, aligning: false, passing: false, over: false, cut: false, cutAt: null,
        /* The number under which the player takes its next entry, null when it starts anew. */
        comes: null,
        told: '', jumpedAt: 0, past: 0,
        /* Seconds of video the player took since it last stopped, and downloads that are on their way to it. */
        taken: 0, open: 0
      };
      sessions.push(target);
      for (const variant of variants) addTrack(target, variant, canonical(variant.url));
      while (sessions.length > KEPT_SESSIONS) {
        closeSession(sessions.filter((other) => other !== target).sort((left, right) => left.polledAt - right.polledAt)[0]);
      }
      return target;
    }

    function closeSession(target) {
      sessions.splice(sessions.indexOf(target), 1);
      for (const [key, track] of tracks) if (track.session === target) tracks.delete(key);
      letGo(target);
      wake(target);
    }

    function addTrack(target, variant, key) {
      const track = {
        session: target, variant: variant, items: new Map(), list: null, text: '', map: '', top: null,
        failures: 0, failingSince: 0, readAt: 0, asked: 0
      };
      target.tracks.push(track);
      tracks.set(key, track);
      return track;
    }

    /* A playlist whose master this worker never saw still gets a session of its own. */
    function trackFor(url) {
      const key = canonical(url);
      if (!tracks.has(key)) {
        addSession('', url, [{ url: url, name: '', area: 0, height: 0, fps: 0, codecs: '', bandwidth: 0 }]);
      }
      return tracks.get(key);
    }

    function wake(target) {
      const waiters = Array.from(target.waiters);
      target.waiters.clear();
      for (const resolve of waiters) resolve();
    }

    function changed(target, ms) {
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          target.waiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        target.waiters.add(done);
      });
    }

    /* The player drops everything it has when it is loaded, paused or given another quality, and then starts
       from the last two entries of the next list it is shown. */
    function startOver(target) {
      target.restarting = true;
      target.reopened = false;
      target.heldAt = target.dryAt = target.usual = target.farSince = target.stuckAt = 0;
      target.slipped = target.over = false;
      target.cutAt = null;
    }

    /* The entry the player takes next, which after a jump is the one with the mark. Null before its first. */
    function due(target) {
      if (target.cutAt !== null && (target.asked === null || target.asked < target.cutAt)) return target.cutAt;
      return target.asked === null ? null : target.asked + 1;
    }

    /* Seconds of video the player still has to show: what it last said itself, or else what it was given. */
    function inHand(target) {
      const now = Date.now();
      for (const player of players.values()) {
        const since = now - player.saidAt;
        if (player.channel === target.channel && since < 3000) return Math.max(0, player.left - since / 1000);
      }
      return Math.max(0, (target.dryAt - now) / 1000);
    }

    /* A player falls silent when it runs dry and when the computer sleeps. Either way it still has what it last said. */
    function leftOver(target) {
      const silent = Array.from(players.values())
        .find((player) => player.channel === target.channel && Date.now() - player.saidAt >= 3000);
      return silent && silent.said.length ? silent.left : inHand(target);
    }

    function handed(target, seconds) {
      target.dryAt = Math.max(target.dryAt, Date.now()) + seconds * 1000;
    }

    const sessionOf = (player) => sessions.filter((target) => target.channel === player.channel)
      .sort((left, right) => right.polledAt - left.polledAt)[0];

    /* After every stop the player waits for two more seconds of video than the time before, up to ten. A live stream
       has that much to give only by falling further behind, so there it stays with what it wants after the first. */
    function shortWait(settings) {
      const control = Object.assign({}, settings.bufferControl);
      for (const kind of ['normalLatency', 'lowLatency']) {
        const rule = control[kind];
        const first = rule ? rule.minBufferSeconds + rule.rebufferPenaltySeconds : 0;
        if (!(first > 0 && rule.minBufferCeilingSeconds > first)) continue;
        control[kind] = Object.assign({}, rule, { minBufferCeilingSeconds: first });
      }
      return Object.assign({}, settings, { bufferControl: control });
    }

    const waits = new Map();
    let ordering = false;

    function noteSettings(id, args) {
      const at = args.findIndex((one) => one && one.bufferControl);
      if (at < 0 || ordering) return;
      const wait = { own: args[at], short: Boolean(waits.get(id) && waits.get(id).short) };
      waits.set(id, wait);
      trim(waits, 8);
      if (wait.short) args[at] = shortWait(wait.own);
    }

    /* Tells the player something the way the page does. */
    function order(id, name, args) {
      self.dispatchEvent(new MessageEvent('message', { data: { id: id, funcName: name, args: args } }));
    }

    function fitWait(id) {
      const wait = waits.get(id);
      const short = active && Boolean((players.get(id) || {}).channel);
      if (!wait || wait.short === short) return;
      wait.short = short;
      ordering = true;
      try { order(id, 'updatePlayerConfiguration', [short ? shortWait(wait.own) : wait.own]); } catch (_) {}
      ordering = false;
    }

    /* Twitch's player can stand still for good with plenty of video loaded, or ask for nothing more although there is.
       A viewer would press pause and play, and it gets the same from here. */
    function watchOver(player) {
      clearTimeout(player.watch);
      const target = sessionOf(player);
      if (!player.stopped || !target) return;
      const asked = target.asked;
      player.watch = setTimeout(() => {
        const next = due(target);
        const silent = !target.open && asked === target.asked && next !== null && next <= target.top;
        player.useless = active && (silent || target.taken > PLENTY_SECONDS) ? player.useless + 1 : 0;
        if (player.useless >= (silent ? 5 : 2) && player.helped < 3) {
          wlog('  stands still with ' + target.taken.toFixed(0) + ' s taken, starting it again');
          player.helped++;
          player.useless = target.taken = 0;
          order(player.id, 'pause', []);
          order(player.id, 'play', []);
        }
        watchOver(player);
      }, WATCH_MS);
    }

    function noteCall(message) {
      const name = message && message.funcName;
      if (!name) return;
      const args = Array.isArray(message.args) ? message.args : [];
      noteSettings(message.id, args);
      if (name === 'load') {
        clearTimeout((players.get(message.id) || {}).watch);
        players.set(message.id, {
          id: message.id, channel: channelFromMaster(args[0]), left: 0, saidAt: 0, said: [], own: 1, speed: 1, fixed: false,
          paused: false, stopped: false, useless: 0, helped: 0, watch: 0
        });
        trim(players, 8);
        fitWait(message.id);
        tellState();
      }
      const player = players.get(message.id);
      if (!player) return;
      if (name === 'delete') {
        const target = sessionOf(player);
        clearTimeout(player.watch);
        players.delete(player.id);
        waits.delete(player.id);
        if (target && !Array.from(players.values()).some((other) => sessionOf(other) === target)) {
          target.polledAt = 0;
          dropPieces(target);
          tellState();
        }
        return;
      }
      if (name === 'onClientSinkUpdate' && args[0] && args[0].bufferDuration >= 0) {
        player.left = args[0].bufferDuration;
        player.saidAt = Date.now();
        player.said.push({ at: player.saidAt, left: player.left });
        while (player.said[0].at < player.saidAt - PACE_MS) player.said.shift();
        if (sessionOf(player)) keepPace(sessionOf(player), player);
      }
      if (name === 'pause' || name === 'play') player.paused = name === 'pause';
      if (name === 'setQuality' || name === 'setAutoQualityMode') player.fixed = name === 'setQuality' || args[0] === false;
      if (name === 'load' || name === 'pause' || name === 'setQuality') {
        player.said = [];
        for (const other of name === 'load' ? sessions : []) if (other.channel !== player.channel) dropPieces(other);
        const target = sessionOf(player);
        if (!target) return;
        if (name === 'setQuality') dropPieces(target);
        target.run++;
        target.told = '';
        target.comes = null;
        startOver(target);
      }
    }

    /* The player's own order to the page to play at another speed, kept so the same order can be given with
       another number in it. */
    const tellPage = self.postMessage;
    let speedOrder = null;
    self.postMessage = function postMessage(message) {
      try {
        const said = message && message.arg;
        const player = said && players.get(message.id);
        if (said && said.name === 'setPlaybackRate' && said.arg > 0) {
          speedOrder = message;
          if (player) player.own = player.speed = said.arg;
        }
        if (player && (said.name === 'pause' || said.name === 'play')) {
          const stopped = said.name === 'pause' && !player.paused;
          if (stopped && !player.stopped && sessionOf(player)) sessionOf(player).taken = 0;
          if (said.name === 'play') player.helped = player.useless = 0;
          player.stopped = stopped;
          watchOver(player);
        }
      } catch (_) {}
      return tellPage.apply(self, arguments);
    };

    /* The video in hand on average since then, or null while that is too short a time to say. It goes up and down
       with every entry. The player's own figure for its delay is no use here: on some channels it is negative. */
    function averageHand(player, since) {
      const said = player.said.filter((one) => one.at >= since);
      if (said.length < 4 || said[said.length - 1].at - said[0].at < PACE_MS * 0.7) return null;
      return said.reduce((sum, one) => sum + one.left, 0) / said.length;
    }

    /* Since when the player has been getting live video and nothing else, or 0. In a break that takes a spare. */
    function liveSince(target) {
      if (target.quietAt) return missing(target.track) === null ? target.quietAt : 0;
      const spare = target.lead && carries(target.lead) && target.lead.newest;
      const last = target.track.items.get(target.top);
      return spare && last && !last.recorded && target.top >= spare - 2 ? target.adsSince : 0;
    }

    /* A break played from the recording, or a connection that stood still, leaves the picture some seconds further
       behind live than it was. All of that is video in hand, so the player runs a little faster until it has as
       much as before. Nothing is ever skipped for this, and the speed is never touched for any other reason. */
    function keepPace(target, player) {
      let speed = player.own;
      const since = active && !target.restarting && target.newest && Date.now() - target.polledAt < AWAY_MS ? liveSince(target) : 0;
      if (since) {
        const hand = averageHand(player, since + CATCH_UP_AFTER_MS);
        const usual = target.usual || Math.max(USUAL_SECONDS, target.newest.dur * 2.5);
        if (hand - usual > (target.usual ? 1.2 : SLIPPED_SECONDS)) target.slipped = true;
        if (hand === null) speed = player.speed;
        else if (hand - usual < (player.speed === player.own ? 1.2 : 0.4)) {
          target.slipped = false;
          target.usual = 0;
        } else if (target.slipped && player.left > 1) speed = Math.max(speed, CATCH_UP);
      }
      if (!speedOrder || player.speed === speed) return;
      player.speed = speed;
      tellPage.call(self, Object.assign({}, speedOrder, { id: player.id, arg: Object.assign({}, speedOrder.arg, { arg: speed }) }));
      wlog('  speed ' + speed + ' with ' + player.left.toFixed(1) + ' s in hand');
    }

    function noteEntry(url, target, number, hint) {
      const known = listed.get(url);
      if (known && known.session === target && known.number === number && known.hint === hint) return known;
      const entry = { session: target, number: number, hint: hint, shownAs: null };
      listed.set(url, entry);
      trim(listed, 200);
      return entry;
    }

    /* A player that starts begins with the last entry but one of the first list it gets. */
    function startsAt(target, first, last) {
      if (target.comes === null) target.comes = Math.max(first, last - 1);
    }

    function noteAsk(entry) {
      const target = entry.session;
      if (target.asked !== entry.number) target.taken += target.newest ? target.newest.dur : 2;
      target.asked = entry.number;
      if (entry.shownAs !== null) target.comes = entry.shownAs + 1;
      if (target.heldAt) target.restarting = false;
    }

    function keep(track, item) {
      const held = track.items.get(item.number);
      noteEntry(item.url, track.session, item.number, false);
      if (held && (held.given || held.stream.exact !== false || item.stream.exact === false)) return false;
      track.items.set(item.number, item);
      const taken = Math.min(item.number, track.session.asked === null ? item.number : track.session.asked);
      for (const [number, old] of track.items) {
        if (number < taken - KEPT_PARTS) parts.delete(old.url);
        if (number < item.number - KEPT_ENTRIES) track.items.delete(number);
      }
      return true;
    }

    /* Lists are read every two seconds, so an entry is mostly seen some time after it came out. They come out
       evenly, though, and that tells the real moment. An ad listed after it is about as long as it has been out. */
    function noteNewest(target, entry, covered) {
      const number = entry.number + target.shift;
      const before = target.newest;
      if (before && number <= before.number) return;
      const now = Date.now();
      const due = before ? before.at + (number - before.number) * entry.dur * 1000 + 20 : now;
      const known = due < now && now - due < (entry.dur + covered) * 1000 + 500;
      target.newest = {
        number: number, dur: entry.dur, at: known ? due : now - Math.max(0, covered - 2 * entry.dur) * 1000
      };
    }

    /* Files every clean entry of one of Twitch's live lists under its broadcast number. The same number is the
       same video in every session, down to the last byte. */
    function learn(track, list, stream) {
      const target = track.session;
      if (target.shift === null) return;
      const isClean = (entry) => !entry.ad && entry.number !== null;
      const at = list.entries.findLastIndex(isClean);
      if (at >= 0) noteNewest(target, list.entries[at], list.entries.slice(at + 1).reduce((sum, entry) => sum + entry.dur, 0));
      let elapsed = list.elapsed;
      let previous = false;
      for (const entry of list.entries) {
        const clean = isClean(entry);
        if (clean) {
          const number = entry.number + target.shift;
          keep(track, {
            number: number, broadcast: entry.number, url: entry.url, dur: entry.dur, map: entry.map, tags: entry.tags,
            split: entry.split && previous, stream: stream, follows: null, time: null, given: false,
            pdt: entry.pdt, elapsed: elapsed
          });
        }
        elapsed += entry.dur;
        previous = clean;
      }
    }

    /* Two sessions name the same header differently. Sending the player to one name keeps it from starting over. */
    async function settleHeaders(track, list) {
      const target = track.session;
      for (const map of new Set(list.entries.filter((entry) => !entry.ad && entry.map).map((entry) => entry.map))) {
        if (map === track.map || target.aliases.has(map)) continue;
        if (track.map && await sameHeader(track.map, map)) target.aliases.set(map, headerFor(target, track.map));
        else track.map = map;
      }
    }

    const headerFor = (target, map) => target.aliases.get(map) || map;

    /* An opening from the recording is numbered by what is played of it, in whatever quality, until it is matched up. */
    const unmatched = (target) => target.shift === null && target.tracks.some((track) => track.items.size);

    const flows = (before, item) => !!before && !!item &&
      (before.stream === item.stream || item.follows === before.stream);

    const cleanTail = (list) => {
      const last = list && list.entries[list.entries.length - 1];
      return !!last && !last.ad && last.number !== null;
    };

    /* Where the list for this track has to go on from. */
    function startOf(track) {
      const target = track.session;
      if (target.top === null) return target.from;
      if (track.top !== null) return track.top;
      return Math.max(target.first, Math.min(target.top, target.asked === null ? target.top : target.asked) - 1);
    }

    /* The newest entry the player can reach from there without a hole. */
    function reach(track) {
      let end = startOf(track);
      if (!track.items.has(end)) return null;
      while (flows(track.items.get(end), track.items.get(end + 1))) end++;
      return end;
    }

    /* The next entry to find, or null once the player has everything Twitch itself lists. */
    function missing(track) {
      const target = track.session;
      const end = reach(track);
      if (end === null) return startOf(track);
      const entries = track.list && track.list.entries;
      const newest = target.shift !== null && cleanTail(track.list)
        ? entries[entries.length - 1].number + target.shift : null;
      return newest !== null && end >= newest ? null : end + 1;
    }

    /* ---- Where a start begins ---- */

    /* The number after the last entry that is known to be in the recording. */
    function recordedUpTo(target) {
      let end = 0;
      for (const track of target.tracks) {
        const item = Array.from(track.items.values()).findLast((one) => one.recorded);
        if (!item) continue;
        const newest = item.stream.pieces[item.stream.pieces.length - 1];
        end = Math.max(end, item.number + Math.round((newest.start + newest.dur - item.place) / item.dur));
      }
      return end;
    }

    /* The player starts from the last two entries it is shown. Only the recording needs a start further back;
       a second of that goes by while the player starts. */
    function reopen(track, list) {
      const target = track.session;
      target.past = !target.hidden ? 0 : target.asked === null ? target.top : target.asked;
      target.reopened = true;
      target.top = target.asked = null;
      for (const other of target.tracks) {
        other.top = null;
        other.text = '';
      }
      const newest = target.shift === null ? null : target.newest;
      if (!newest) {
        /* The numbers of an opening are a guess until it is matched up, so another start in it counts anew. */
        for (const other of target.tracks) other.items.clear();
        target.clock.clear();
        const live = list.elapsed + (Date.now() - target.adsSince) / 1000;
        target.from = Math.max(1, target.first + 1, Math.round((live - RECORDED_SECONDS) / (list.entries[0].dur || 2)));
      } else if (cleanTail(list) || (target.lead && carries(target.lead))) target.from = newest.number - 1;
      else {
        const behind = RECORDED_SECONDS + Math.max(0, target.late);
        target.from = Math.floor(newest.number + 1 + (airedFor(target, newest.number + 1) + 1 - behind) / newest.dur);
        /* Rather a little further back than waiting for the next piece. */
        const ready = recordedUpTo(target) - 2;
        if (ready < target.from && (target.from - ready) * newest.dur < 5) target.from = ready;
      }
      target.from = Math.max(target.from, target.past + 1);
    }

    /* A live list that arrives before anything was shown makes for a start as close to live as any other. */
    function aim(target, newest) {
      if (target.top === null) target.from = Math.max(newest - 1, target.past + 1);
    }

    /* ---- Spare sessions ---- */

    /* Twitch puts a break into the sessions that are open when it begins. One that is opened after that, signed
       out and as another kind of player, shows the live picture instead. */
    function openSpare(target) {
      const kind = spareKinds.find((other) => (signedIn || !other.own) && !target.spares.some((spare) => spare.kind === other));
      if (!kind) return;
      const spare = {
        kind: kind, name: kind.type + '@' + kind.platform + (kind.own ? ' (own)' : ''), variants: null, streams: new Map(),
        exact: false, busy: null, openedAt: Date.now(), at: 0, newest: null, ended: false, movedAt: Date.now(), failures: 0, failingSince: 0
      };
      const asked = kind.own ? askThroughPage(target.channel, kind) : askTwitch(tokenQuery, {
        login: target.channel, playerType: kind.type, platform: kind.platform
      }).then((data) => data && data.streamPlaybackAccessToken);
      spare.opening = asked.then(async (token) => {
        if (!token) throw new Error('no token');
        const master = usherUrl('/api/v2/channel/hls/' + encodeURIComponent(target.channel), token, kind.platform);
        spare.variants = readMaster(await fetchText(master, 5000), master);
      });
      spare.opening.catch(() => {});
      target.spares.push(spare);
    }

    function pollSpare(track, spare) {
      if (!spare.busy) spare.busy = readSpare(track, spare);
      return spare.busy;
    }

    async function readSpare(track, spare) {
      const target = track.session;
      spare.at = Date.now();
      try {
        await spare.opening;
        const match = sameRendition(spare.variants, track.variant);
        if (!match) throw new Error('no picture');
        const address = match.variant.url;
        const list = readPlaylist(await fetchText(address, 3000), address);
        if (!cleanTail(list)) throw new Error('an ad');
        spare.failures = spare.failingSince = 0;
        if (unmatched(target)) await align(track, list, spareStream(track, spare, match));
        else await fileSpare(track, spare, match, list);
      } catch (error) {
        spare.failures++;
        if (!spare.failingSince) spare.failingSince = Date.now();
        if (!spare.variants || answered(error) || Date.now() - spare.failingSince > SPARE_LOST_MS) dropSpare(target, spare, error);
      } finally {
        spare.busy = null;
        wake(target);
      }
    }

    /* The same quality from another session is one unbroken stream with Twitch's own. */
    function spareStream(track, spare, match) {
      if (match.exact) return track;
      const key = match.variant.url;
      if (!spare.streams.has(key)) spare.streams.set(key, { exact: false });
      return spare.streams.get(key);
    }

    async function fileSpare(track, spare, match, list) {
      const target = track.session;
      if (match.exact) await settleHeaders(track, list);
      spare.exact = match.exact;
      if (target.lead && target.lead !== spare && carries(target.lead) && (target.lead.exact || !spare.exact)) return;
      if (target.shift === null) target.shift = 0;
      const last = list.entries[list.entries.length - 1];
      const newest = last.number + target.shift;
      if (spare.newest === null || newest > spare.newest) spare.movedAt = Date.now();
      spare.newest = newest;
      spare.ended = list.ended;
      spare.hints = match.exact ? list.hints : [];
      aim(target, newest);
      learn(track, list, spareStream(track, spare, match));
      if (target.lead !== spare) wlog('  clean from ' + spare.name + (spare.exact ? '' : ' in a lower quality') + ' up to ' + newest);
      target.lead = spare;
    }

    function dropSpare(target, spare, error) {
      wlog('  spare ' + spare.name + ' dropped: ' + (error && error.message || error));
      target.spares = target.spares.filter((other) => other !== spare);
      if (target.lead === spare) target.lead = null;
      if (error && error.message === NOT_SIGNED_IN) return;
      if (!answered(error)) {
        target.nextSpareAt = Date.now() + UNREACHED_MS;
        return;
      }
      target.refusals++;
      target.nextSpareAt = Date.now() + Math.min(10000, 150 * target.refusals * target.refusals);
      const at = spareKinds.indexOf(spare.kind);
      if (at >= 0) spareKinds.push(...spareKinds.splice(at, 1));
    }

    /* Whether Twitch said no, or could not be reached at all. */
    const answered = (error) => /^(?:http 4|an ad$|no )/.test(String(error && error.message || ''));

    const carries = (spare) => !spare.failures && Date.now() - spare.movedAt < SPARE_STUCK_MS;

    function keepSpares(track) {
      const target = track.session;
      const now = Date.now();
      const lead = target.lead;
      if (lead && !lead.busy && now - lead.at >= SPARE_POLL_MS) pollSpare(track, lead);
      if (!target.channel) return;
      if (lead && carries(lead)) {
        if (lead.exact || target.better >= BETTER_SPARES || now - lead.openedAt < BETTER_SPARE_MS * (target.better + 1)) return;
        if (target.spares.length < 2) {
          target.better++;
          openSpare(target);
        }
      } else if (target.refusals > 2 && now - target.recordedAt < RECORDING_WORKS_MS) return;
      else if (now >= target.nextSpareAt) {
        const slow = target.spares.length && now - target.spares[0].openedAt > SPARE_SLOW_MS;
        while (target.spares.length < (target.refusals || slow ? 2 : 1)) {
          const before = target.spares.length;
          openSpare(target);
          if (target.spares.length === before) break;
        }
      }
      for (const spare of target.spares) {
        if (spare !== lead && !spare.busy && now - spare.at >= SPARE_POLL_MS) pollSpare(track, spare);
      }
    }

    /* ---- Filling the hole an ad leaves ---- */

    async function fill(target) {
      if (target.filling) return;
      target.filling = true;
      try {
        while (active && sessions.includes(target) && Date.now() - target.polledAt < PLAYER_GONE_MS) {
          const track = target.track;
          carryOver(track);
          const wanted = missing(track);
          if (wanted === null) dropPieces(target);
          if (wanted === null || target.passing || target.over) break;
          const now = Date.now();
          if (target.wanted !== wanted || now - target.lookedAt > ASLEEP_MS) {
            target.wanted = wanted;
            target.wantedAt = now;
          }
          target.lookedAt = now;
          const before = track.items.get(wanted - 1);
          const held = track.items.get(wanted);
          if (before && held && wanted > startOf(track)) {
            if (await joinUp(track, before, held)) continue;
          } else seek(track, wanted);
          await changed(target, FILL_STEP_MS);
        }
      } catch (error) {
        wlog('  fill: ' + (error && error.message || error));
      } finally {
        target.filling = false;
        if (waiting(target) && Date.now() - target.polledAt >= PLAYER_GONE_MS) setAdState(target, 'clear');
      }
    }

    /* The player went to another quality by itself. What it has and what is loaded in the one it left comes first, or
       the picture would wait for a whole recorded piece in the new one. */
    function carryOver(track) {
      const target = track.session;
      if (!Array.from(players.values()).some((player) => player.channel === target.channel && !player.fixed)) return;
      for (let wanted = missing(track); wanted !== null && !track.items.has(wanted); wanted++) {
        const item = target.tracks.filter((other) => other !== track).map((other) => other.items.get(wanted))
          .find((held) => held && (held.recorded ? parts.has(held.url) : wanted <= target.asked));
        if (!item) return;
        const before = track.items.get(wanted - 1);
        const stream = item.stream.other || (item.stream.other = Object.assign(Object.create(item.stream), { exact: false }));
        keep(track, Object.assign({}, item, {
          stream: stream, follows: before ? before.stream : null, split: !!before && (before.stream !== stream || item.split), given: false
        }));
      }
    }

    /* A spare session has the next entry at once and the channel's recording some seconds later. When neither has
       it, the picture waits until Twitch's own ad is over. */
    function seek(track, wanted) {
      const target = track.session;
      const late = Date.now() - target.wantedAt;
      keepSpares(track);
      const recording = recordings.get(target.channel);
      if (inHand(target) < 0.2) {
        setAdState(target, recordingAllowed && !(recording && recording.found === false) ? 'waiting soon' : 'waiting');
      }
      if (target.lead && carries(target.lead) && target.lead.newest < wanted) return;
      const soon = target.top === null || target.refusals > 1;
      if ((soon || late > RECORDING_AFTER_MS) && recordingAllowed) readOn(track, wanted);
      if (late > (recording && recording.found ? STUCK_MS : RECORDING_AFTER_MS * 2)) skipAhead(track, wanted);
    }

    function readOn(track, wanted) {
      const target = track.session;
      const known = recordings.get(target.channel);
      if (target.reading || !target.channel || (known && known.found === false && Date.now() - known.at < RECORDING_RETRY_MS)) return;
      const began = Date.now();
      target.reading = true;
      supplyFromRecording(track, wanted).catch((error) => {
        wlog('  recording: ' + (error && error.message || error));
        if (error && error.message === ADS_RECORDED) recordings.get(target.channel).found = false;
        return pause(PIECE_POLL_MS);
      }).then(() => (Date.now() - began < 50 ? pause(50) : null)).then(() => {
        target.reading = false;
        wake(target);
      });
    }

    /* Nobody had what the ad covered, so the picture stood still. Go on from the next video there is. */
    function skipAhead(track, wanted) {
      const target = track.session;
      if (target.shift === null) {
        const entries = track.list ? track.list.entries : [];
        const last = entries[entries.length - 1];
        if (unmatched(target) || !cleanTail(track.list) || entries.length < 2 || entries[entries.length - 2].ad) return;
        target.shift = 0;
        aim(target, last.number);
        target.from = Math.max(target.from, entries.find((entry) => !entry.ad && entry.number !== null).number);
        learn(track, track.list, track);
        wake(target);
        return;
      }
      const there = Array.from(track.items.keys()).sort((left, right) => left - right).filter((number) =>
        number > wanted && flows(track.items.get(number), track.items.get(number + 1)));
      if (!there.length) return;
      const next = there.find((number) => airedFor(target, number) < FAR_SECONDS) || there[there.length - 1];
      wlog('  nobody had ' + wanted + ', going on from ' + next);
      if (target.top === null) {
        target.from = next;
        wake(target);
        return;
      }
      const by = wanted - next;
      const moved = Array.from(track.items.values()).filter((item) => item.number >= next);
      for (const other of target.tracks) {
        for (const number of Array.from(other.items.keys())) if (number >= wanted) other.items.delete(number);
      }
      target.shift += by;
      if (target.newest) target.newest.number += by;
      for (const spare of target.spares) if (spare.newest !== null) spare.newest += by;
      moved[0].split = true;
      for (const item of moved) {
        item.number += by;
        keep(track, item);
      }
      wake(target);
    }

    async function readTime(item) {
      if (item.time !== null) return;
      try { item.time = await openingTime(item.url, item.map); } catch (_) {}
    }

    /* Entries from two places only run on without a mark when the second starts exactly where the first ends. */
    async function joinUp(track, before, item) {
      const target = track.session;
      const alike = before.stream.exact !== false && item.stream.exact !== false;
      if (alike) await Promise.all([readTime(before), readTime(item)]);
      item.tries = (item.tries || 0) + 1;
      if (alike && (before.time === null || item.time === null) && item.tries < 3) return false;
      const gap = before.time === null || item.time === null ? null
        : secondsBetween(before.time + before.dur, item.time, item.map);
      const smooth = alike && gap !== null && Math.abs(gap) < SAME_MOMENT && await sameHeader(before.map, item.map);
      if (smooth && headerFor(target, before.map) !== headerFor(target, item.map)) {
        target.aliases.set(item.map, headerFor(target, before.map));
      }
      item.split = !smooth;
      item.follows = before.stream;
      wlog('  joined at ' + item.number + (smooth ? '' : ' with a mark, gap ' + gap));
      wake(target);
      return true;
    }

    /* The moment an entry begins, worked out from the nearest one known in any quality. */
    async function momentOf(track, wanted) {
      const typical = track.session.newest ? track.session.newest.dur : 2;
      for (const other of [track].concat(track.session.tracks)) {
        const own = other.items.get(wanted);
        if (own && own.time !== null) return own.time;
        let seconds = 0;
        let asked = 0;
        for (let number = wanted - 1; number > wanted - KEPT_ENTRIES && asked < 2; number--) {
          const item = other.items.get(number);
          seconds += item ? item.dur : typical;
          if (!item) continue;
          if (item.time === null) asked++;
          await readTime(item);
          if (item.time !== null) return item.time + seconds;
        }
      }
      return null;
    }

    /* Seconds since the first frame of an entry aired, or null when no live entry was seen yet. */
    function airedFor(target, number) {
      const newest = target.newest;
      return newest && (newest.number + 1 - number) * newest.dur + (Date.now() - newest.at) / 1000;
    }

    async function supplyFromRecording(track, wanted) {
      const target = track.session;
      const recording = await openRecording(target.channel);
      const source = recording && sourceFor(recording, track);
      if (!source || (!source.pieces.length && !await refreshRecording(source))) return;
      if (target.shift === null && !unmatched(target)) return openFromRecording(track, source, wanted);
      const moment = await momentOf(track, wanted);
      if (moment === null) return;
      const place = await placeOf(source, moment);
      const piece = pieceAt(source, place);
      if (!piece) {
        const aired = airedFor(target, wanted);
        const newest = source.pieces[source.pieces.length - 1];
        const left = aired === null ? 0 : newest.start + newest.dur * 2 - 1 - place - aired;
        return awaitPiece(source, inHand(target), left * 1000);
      }
      const early = tooEarly(track, source, piece, wanted, place);
      if (early > 0) {
        cutPiece(source, piece).catch(() => {});
        await pause(Math.min(early * 1000, 1000));
      /* The recording's clock jumped, most likely because the broadcast restarted: line it up again. */
      } else if (!await takePiece(track, source, piece, wanted, moment, 0)) source.tie = null;
    }

    /* A viewer close to live would run dry at the end of every piece, so the first change to the recording waits once
       for all of them: until what is then in hand lasts to the piece after this one. Where only the reserve is missing,
       a picture that still plays goes on: that stop would be certain, and one later on is not. */
    function tooEarly(track, source, piece, wanted, place) {
      const target = track.session;
      const longest = Math.max(...source.pieces.slice(-4).map((other) => other.dur)) + PIECE_SPARE_SECONDS;
      const hand = inHand(target);
      const aired = airedFor(target, wanted);
      const skipped = target.asked === null || !target.newest ? 0 : Math.max(0, target.asked + 1 - wanted) * target.newest.dur;
      const listed = piece.seenAt ? (Date.now() - piece.seenAt) / 1000 : null;
      if (listed !== null && aired !== null) target.late = aired - listed - (piece.start + piece.dur - place);
      const before = track.items.get(wanted - 1);
      if (target.restarting || hand > longest || !before || (before.recorded && hand > 0.1)) return 0;
      const wait = listed !== null ? place + skipped - piece.start + longest - piece.dur - hand - listed
        : aired === null ? 0 : longest + Math.max(0, target.late) - aired + skipped - hand;
      return hand > 0.1 && wait < PIECE_SPARE_SECONDS ? 0 : wait;
    }

    /* After an ad at the very start there is nothing to run on from. Twitch's count of elapsed seconds and the
       recording both begin with the broadcast, so together they say where the live picture is. */
    async function openFromRecording(track, source, wanted) {
      const target = track.session;
      /* A quality that was left a while ago has an old list. */
      if (Date.now() - source.readAt > RECORDING_STALE_MS) await refreshRecording(source);
      const pieces = source.pieces;
      const newest = pieces[pieces.length - 1];
      const end = newest.start + newest.dur;
      const live = track.list.elapsed + (Date.now() - target.adsSince) / 1000;
      const best = (live > end - 4 && live < end + 20 ? live : end) - RECORDED_SECONDS - 1;
      if (best > end - 4 && Date.now() - target.wantedAt < OPENING_WAIT_MS) return awaitPiece(source, 0, 0);
      const from = Math.min(end - 4, best);
      let index = pieces.length - 1;
      while (index > 0 && pieces[index].start > from + SAME_MOMENT) index--;
      for (const piece of pieces.slice(index)) cutPiece(source, piece).catch(() => {});
      /* A clean copy starts some seven seconds closer to live, so a second round of them gets the chance to answer. */
      while (target.top === null && target.refusals < 3 && !(target.lead && carries(target.lead)) &&
        Date.now() - target.wantedAt < OPENING_SPARE_MS) await pause(50);
      if (target.shift !== null) return;
      await takePiece(track, source, pieces[index], wanted, null, Math.max(0, from - pieces[index].start));
    }

    async function takePiece(track, source, piece, wanted, moment, skip) {
      const target = track.session;
      const map = piece.map && await sameHeader(track.map, piece.map) ? track.map : piece.map;
      const kind = piece.map ? 'video/mp4' : 'video/mp2t';
      let number = wanted;
      let next = moment;
      await cutPiece(source, piece, (part) => {
        if (part.index === 0) source.tie = { start: piece.start, time: part.time };
        const gap = next === null ? 0 : secondsBetween(next, part.time, piece.map);
        if (gap < -part.dur / 2 || (next === null && part.offset < skip - part.dur / 2)) return;
        const url = piece.url + (piece.url.includes('?') ? '&' : '?') + 'wo-part=' + part.index;
        const before = track.items.get(number - 1);
        const item = {
          number: number, broadcast: target.shift === null ? null : number - target.shift, url: url, dur: part.dur,
          map: map, tags: [], stream: source, recorded: true, place: piece.start + part.offset,
          follows: before ? before.stream : null, time: part.time, given: false, pdt: 0, elapsed: 0,
          split: !!before && (Math.abs(gap) > SAME_MOMENT || headerFor(target, before.map) !== headerFor(target, map) ||
            (piece.split && part.index === 0) || (before.stream !== source && (!source.exact || before.stream.exact === false)))
        };
        if (keep(track, item)) parts.set(url, { bytes: part.bytes, kind: kind, wait: arrival(source, part) });
        trim(parts, KEPT_PARTS * 3);
        target.recordedAt = Date.now();
        number++;
        next = part.time + part.dur;
        if ((number - wanted) % 2 === 0 || inHand(target) > 0.2) wake(target);
      });
      wake(target);
      return number > wanted;
    }

    /* After an ad at the very start: find where a live list's entry lies in what was played from the recording. */
    async function align(track, list, stream) {
      const target = track.session;
      const entry = list.entries.find((candidate) => !candidate.ad && candidate.number !== null);
      if (target.aligning || !entry) return;
      target.aligning = true;
      try {
        const time = await openingTime(entry.url, entry.map);
        if (time === null || target.shift !== null) return;
        let match = null;
        for (const item of target.tracks.flatMap((other) => Array.from(other.items.values()))) {
          if (item.time === null) continue;
          const away = Math.round(secondsBetween(item.time, time, entry.map) / item.dur);
          if (Math.abs(away) <= LISTED_ENTRIES && (!match || Math.abs(away) < Math.abs(match.away))) {
            match = { away: away, number: item.number + away };
          }
        }
        if (!match) return;
        target.shift = match.number - entry.number;
        wlog('  opening matched up, shift ' + target.shift);
        learn(track, list, stream);
        wake(target);
      } catch (_) {} finally {
        target.aligning = false;
      }
    }

    /* ---- What the player asks for ---- */

    async function handleMaster(input, init, url) {
      let response = await boundedFetch(input, init, 20000);
      if (response.status >= 500 && !requestAborted(input, init)) {
        await pause(400);
        response = await boundedFetch(input, init, 20000);
      }
      if (!response.ok) return response;
      try { openSession(channelFromMaster(url), await response.clone().text(), response.url || url); } catch (_) {}
      return response;
    }

    /* The player stopped waiting for this answer, or has started over since it asked. */
    const dropped = (track, ask) => requestAborted(ask.input, ask.init) || ask.run !== track.session.run;

    async function handleMedia(track, input, init, url) {
      const target = track.session;
      const now = Date.now();
      const ask = { input: input, init: init, url: url, run: target.run };
      if (!players.size && target.answeredAt && now - target.answeredAt > AWAY_MS) {
        target.comes = null;
        startOver(target);
      }
      if (target.heldAt && now - target.heldAt > SETTLED_MS) target.restarting = false;
      target.polledAt = now;
      /* Going to another quality by itself, the player asks for the old one's list until it has the new one's. */
      const newer = target.track;
      if (newer && newer !== track && !(newer.asked && newer.top === null && track.top !== null)) {
        track.top = null;
        track.text = '';
        target.track = track;
      }
      if (!newer) target.track = track;
      track.asked++;
      if (active && target.lead && !target.lead.busy && now - target.lead.at > SPARE_POLL_MS / 2 &&
          !cleanTail(track.list)) pollSpare(track, target.lead);
      try {
        return await answerMedia(track, ask);
      } finally {
        track.asked--;
        target.answeredAt = Date.now();
      }
    }

    const readOwn = (ask, ms) => boundedFetch(ask.input, ask.init, ms, async (got) => [got, got.ok ? await got.clone().text() : '']);

    /* What covers an ad does not depend on Twitch's own list, so one that comes late is used when it is there. */
    async function takeLate(track, ask, reading) {
      try {
        const [response, text] = await reading;
        const list = readPlaylist(text, response.url || track.variant.url);
        if (dropped(track, ask) || !list.entries.length || !list.counted || list.sequence < track.list.sequence) return;
        track.failures = track.failingSince = 0;
        track.list = list;
        await takeIn(track, list);
      } catch (_) {}
    }

    async function answerMedia(track, ask) {
      const target = track.session;
      const url = ask.url;
      let response = null;
      let text = '';
      let failure = null;
      const reading = readOwn(ask, 8000);
      const lost = track.failingSince && Date.now() - track.failingSince > LIST_FAILURE_MS;
      const patience = track.failingSince ? 500 : Math.min(2500, Math.max(500, (inHand(target) - 1) * 1000));
      if (target.engaged && !target.restarting && track.text && !lost &&
          !await Promise.race([reading.catch((error) => error), pause(patience)])) {
        if (!track.failingSince) track.failingSince = Date.now();
        takeLate(track, ask, reading);
        return playlistResponse(null, url, await nextPlaylist(track, ask));
      }
      try {
        [response, text] = await reading;
      } catch (error) {
        if (requestAborted(ask.input, ask.init)) throw error;
        failure = error;
      }
      if (active && track.text && dropped(track, ask)) return playlistResponse(null, url, track.text);
      const list = text ? readPlaylist(text, response.url || url) : null;
      if (list && !list.entries.length) return response;
      if (!list) {
        /* Three failed lists in a row end in the player's Error #2000, so a short outage is answered with the last. */
        track.failures++;
        if (!track.failingSince) track.failingSince = Date.now();
        const gone = response && response.status < 500 && response.status !== 429 && track.failures > 1;
        if (!active || !(track.text || target.engaged) || gone || Date.now() - track.failingSince > LIST_FAILURE_MS) {
          if (response) return response;
          throw failure;
        }
        return playlistResponse(null, url, target.engaged ? await nextPlaylist(track, ask)
          : outdated(target, target.top) ? nothingYet(track) : track.text);
      }
      track.failures = 0;
      track.failingSince = 0;
      track.list = list;
      if (!list.ads || !target.head.length) target.head = list.head;
      if (!list.counted) {
        /* No broadcast count: use the playlist's own, which only an ad can throw off. */
        list.entries.forEach((entry, index) => { if (!entry.ad) entry.number = list.sequence + index; });
      }
      try {
        return await coverAds(track, list, response, text, ask);
      } catch (error) {
        wlog('unexpected: ' + (error && error.stack || error));
        return response;
      }
    }

    async function coverAds(track, list, response, text, ask) {
      const target = track.session;
      const url = ask.url;
      if (!active || (target.passing && list.ads)) return asTwitchSentIt(track, list, response, url, text);
      target.passing = false;
      if (target.top !== null && target.shift !== null) learn(track, list, track);
      if (!target.engaged && !list.ads && !farBehind(track)) {
        setAdState(target, 'clear');
        return playlistResponse(response, url, passOn(track, list, text), text);
      }
      if (!target.engaged) engage(track, list, text);
      await takeIn(track, list);
      const next = await nextPlaylist(track, ask);
      return target.passing ? asTwitchSentIt(track, list, response, url, text) : playlistResponse(response, url, next);
    }

    /* The entry the player asked for keeps failing. */
    const entryStuck = (target) => Date.now() - target.stuckAt < ENTRY_ANSWER_MS * 2;

    /* Seconds of video between what the player has and live: what aired since the newest entry it was told of, and
       what it was told of but has not got. */
    function notInHand(target) {
      if (target.restarting || target.top === null || target.shift === null || !target.newest) return 0;
      const next = due(target);
      const coming = (next === null ? 0 : Math.max(0, target.top + 1 - next)) + (entryStuck(target) ? 1 : 0);
      return airedFor(target, target.top + 1) + coming * target.newest.dur;
    }

    /* Whether the picture is far behind live although newer video is there. A recording is some seconds behind by
       itself, and what that costs is made up for without a jump. On a slow connection a jump inside a recording
       throws away what was on its way, so the next one waits. */
    function farBehind(track) {
      const target = track.session;
      const live = cleanTail(track.list) || (target.lead && carries(target.lead));
      if (!target.told) return false;
      if (!live && (!(recordings.get(target.channel) || {}).found || Date.now() - target.jumpedAt < JUMP_AGAIN_MS)) return false;
      const more = !live ? RECORDED_SECONDS - USUAL_SECONDS : target.slipped ? 3 : 0;
      const far = FAR_SECONDS + more - (target.farSince ? 3 : 0);
      const away = notInHand(target);
      return away > far - USUAL_SECONDS && away + leftOver(target) > far;
    }

    /* After sleep or a lost connection the player goes on where it stopped and would stay that far behind for good.
       Once what it still had is nearly over, it is shown the newest entries alone. False until then. */
    function backToLive(track) {
      const target = track.session;
      const lead = target.lead;
      if (!target.farSince) target.farSince = Date.now();
      if (track.failures || entryStuck(target) || (lead && lead.busy && !carries(lead) && !cleanTail(track.list))) return false;
      if (leftOver(target) > 3 && Date.now() - target.farSince < HOLD_BACK_MS) return false;
      wlog('  far behind, back to live');
      target.jumpedAt = Date.now();
      target.cut = true;
      dropPieces(target);
      startOver(target);
      target.hidden = true;
      reopen(track, track.list);
      if (missing(track) !== null) fill(target);
      return true;
    }

    async function takeIn(track, list) {
      const target = track.session;
      track.readAt = Date.now();
      await settleHeaders(track, list);
      if (unmatched(target)) await align(track, list, track);
      learn(track, list, track);
      if (target.restarting && !target.reopened) reopen(track, list);
      noteState(track, list);
      if (missing(track) !== null) fill(target);
    }

    /* The player is still waiting for its first list: look whether the ad is over by now. */
    function readAgain(track, ask) {
      track.readAt = Date.now();
      return takeLate(track, ask, readOwn(ask, 4000));
    }

    /* Remembers how much video the viewer has in hand, unless an earlier break is still being made up for. */
    function breakBegan(target) {
      target.adsSince = Date.now();
      wlog('ad found, ' + (target.top === null ? 'before anything played' : 'after ' + target.top));
      if (target.slipped || target.top === null) return;
      for (const player of players.values()) {
        if (player.channel === target.channel) target.usual = averageHand(player, 0) || target.usual;
      }
    }

    function noteState(track, list) {
      const target = track.session;
      const now = Date.now();
      if (!cleanTail(list)) {
        if (!target.adsSince) breakBegan(target);
        target.quietAt = 0;
        if (!waiting(target)) setAdState(target, 'blocked-clean');
        if (target.wantedAt && now - target.wantedAt > HOLD_LIMIT_MS) {
          wlog('  held long enough, showing what Twitch sends');
          target.passing = true;
        }
        return;
      }
      if (missing(track) !== null) return;
      if (!target.quietAt) target.quietAt = now;
      target.adsSince = target.wantedAt = 0;
      target.wanted = null;
      setAdState(target, 'clear');
      if (now - target.quietAt > QUIET_MS) tidy(target);
    }

    /* Recorded video takes some thirty megabytes. An entry asked for after all is loaded again. */
    function letGo(target) {
      for (const track of target.tracks) for (const item of track.items.values()) if (item.recorded) parts.delete(item.url);
    }

    /* The next break needs sessions of its own, and a recording may have been restarted by then. */
    function tidy(target) {
      letGo(target);
      target.spares = [];
      target.lead = null;
      target.refusals = target.better = 0;
      signedIn = true;
      const recording = recordings.get(target.channel);
      if (!recording) return;
      recordings.delete(target.channel);
      recording.promise.then((found) => {
        for (const source of found ? found.sources.values() : []) source.loaded.clear();
      });
    }

    /* Nothing was changed yet: Twitch's own list, less the lines that ask the page for ads of its own. */
    function passOn(track, list, text) {
      const target = track.session;
      if (target.shift === null) target.shift = 0;
      const first = list.entries[0].number + target.shift;
      const end = first + list.entries.length - 1;
      target.offset = list.sequence + target.delta - first;
      learn(track, list, track);
      track.map = list.entries[list.entries.length - 1].map;
      let elapsed = list.elapsed;
      for (const entry of list.entries) {
        const number = entry.number + target.shift;
        if (!target.clock.has(number)) target.clock.set(number, { pdt: entry.pdt, elapsed: elapsed, dur: entry.dur });
        elapsed += entry.dur;
      }
      trim(target.clock, 200);
      target.restarting = false;
      if (!target.quietAt) target.quietAt = Date.now();
      const seconds = list.entries.reduce((sum, entry) => sum + entry.dur, 0) / list.entries.length;
      const fresh = target.top === null || !target.dryAt ? Math.min(2, list.entries.length) : end - target.top;
      if (fresh > 0) handed(target, fresh * seconds);
      target.top = track.top = end;
      const show = (address, number, hint) => { noteEntry(address, target, number, hint).shownAs = number + target.offset; };
      list.entries.forEach((entry, index) => show(entry.url, first + index, false));
      list.hints.forEach((address, index) => show(address, end + 1 + index, true));
      startsAt(target, first + target.offset, end + target.offset);
      for (const item of track.items.values()) if (item.number <= end) item.given = true;
      track.text = AD_RANGE_RE.test(text) ? text.split('\n').filter((line) => !AD_RANGE_RE.test(line)).join('\n') : text;
      if (target.delta) track.text = renumbered(track.text, list.sequence + target.delta);
      return target.told = track.text;
    }

    /* The beginning of a list, with that many entries and without the ad lines. */
    function upTo(text, count) {
      const lines = [];
      for (const line of text.split('\n')) {
        if (!count) break;
        if (line.trim() && line[0] !== '#') count--;
        if (!AD_RANGE_RE.test(line)) lines.push(line);
      }
      return lines.join('\n') + '\n';
    }

    const renumbered = (text, sequence) => text.replace(/#EXT-X-MEDIA-SEQUENCE:\d+/, '#EXT-X-MEDIA-SEQUENCE:' + sequence);

    /* Twitch's own list, ads and all, counted on from the last number the player was given. */
    function asTwitchSentIt(track, list, response, url, text) {
      const target = track.session;
      if (target.engaged) {
        const at = list.entries.findIndex((entry) => !entry.ad && entry.number !== null);
        const next = at >= 0 && target.shift !== null ? list.entries[at].number + target.shift
          : (target.top === null ? target.from - 1 : target.top) + 1;
        target.delta = next + target.offset - list.sequence - Math.max(0, at);
        target.engaged = false;
        if (target.shift === null) {
          for (const other of target.tracks) other.items.clear();
          target.clock.clear();
        }
        setAdState(target, 'clear');
      }
      const sequence = list.sequence + target.delta;
      list.entries.forEach((entry, index) => {
        const known = listed.get(entry.url);
        if (known) known.shownAs = sequence + index;
      });
      startsAt(target, sequence, sequence + list.entries.length - 1);
      target.told = target.delta ? renumbered(text, sequence) : text;
      return playlistResponse(response, url, target.told, text);
    }

    function engage(track, list, text) {
      const target = track.session;
      const first = list.entries[0];
      target.engaged = true;
      target.wantedAt = 0;
      if (list.ads) breakBegan(target);
      /* Switched on in the middle of an ad, the ad blocker counts on from what the player already has. */
      const at = unlisted ? list.entries.findLastIndex((entry) => entry.url === unlisted) : -1;
      const served = at < 0 ? null : list.sequence + target.delta + at;
      if (served !== null) {
        target.told = renumbered(upTo(text, at + 1), list.sequence + target.delta);
        target.comes = served + 1;
      }
      if (target.top === null) {
        target.cut = target.hidden = served !== null;
        if (first.ad || first.number === null) target.shift = null;
        else target.offset = list.sequence - first.number;
      } else if (served !== null) {
        for (const other of target.tracks) {
          other.top = null;
          other.text = '';
        }
        target.top = track.top = target.asked = served - target.offset;
        target.cutAt = target.top + 1;
      }
    }

    async function nextPlaylist(track, ask) {
      const target = track.session;
      const until = Date.now() + (target.top === null ? OPENING_HOLD_MS : LIST_HOLD_MS);
      for (;;) {
        if (dropped(track, ask)) return track.text || nothingYet(track);
        const far = farBehind(track) && !backToLive(track);
        if (!far) target.farSince = 0;
        carryOver(track);
        const end = far ? null : reach(track);
        const old = outdated(target, end);
        const enough = end !== null && !old && end > Math.max(startOf(track), track.top === null ? target.asked : 0);
        if (enough || (end !== null && !old && (missing(track) === null || isOver(track, end)))) return give(track, end);
        const left = until - Date.now();
        if (left <= 0 || !active || target.passing) {
          return end !== null && !old ? give(track, end) : target.told || nothingYet(track);
        }
        await changed(target, Math.min(left, far ? FILL_STEP_MS : LIST_HOLD_MS));
        if (left > LIST_HOLD_MS && Date.now() - track.readAt >= LIST_HOLD_MS) await readAgain(track, ask);
      }
    }

    /* A player that starts anew does so from the end of the list it is given and stays that far behind. While Twitch's
       lists fail there may only be an old one. */
    const outdated = (target, end) => target.restarting && !target.reopened && end !== null &&
      airedFor(target, end + 1) > OLD_SECONDS;

    /* A broadcast that ends in a break is over for the viewer once no other copy has more of it. */
    function isOver(track, end) {
      const target = track.session;
      if (!track.list.ended || target.restarting) return false;
      if (missing(track) === null) return true;
      if (target.lead && target.lead.ended) return end >= target.lead.newest;
      return target.wantedAt > 0 && Date.now() - target.wantedAt > (RECORDED_SECONDS + PIECE_SPARE_SECONDS) * 1000;
    }

    /* A list without entries is only for a player that is starting: it just asks again. In the middle of playing it
       would take that for the end of the broadcast, so there it is told the same as before. */
    const nothingYet = (track) => track.session.head.filter(early)
      .concat('#EXT-X-MEDIA-SEQUENCE:' + Math.max(startOf(track) + track.session.offset, track.session.comes || 0)).join('\n') + '\n';

    function give(track, end) {
      const target = track.session;
      if (target.restarting && target.reopened) {
        end = Math.min(end, target.from + 1);
        if (target.hidden) target.first = target.from;
        target.hidden = false;
        if (!target.heldAt) target.heldAt = Date.now();
      }
      const items = [track.items.get(end)];
      let seconds = items[0].dur;
      const next = due(target);
      const wanted = next === null ? end : next;
      while (((items.length < LISTED_ENTRIES && seconds < LISTED_SECONDS) || items[0].number > wanted) &&
          (items.length < 2 || items[0].number > target.first)) {
        const before = track.items.get(items[0].number - 1);
        if (!flows(before, items[0])) break;
        items.unshift(before);
        seconds += before.dur;
      }
      target.first = Math.max(target.first, items[0].number);
      /* Another quality may not have what the player needs next. */
      if (target.cut || (target.top !== null && items[0].number > wanted)) target.cutAt = target.first = items[0].number;
      target.cut = false;
      /* The player joins a new stretch on when its marked first entry has the number after the last one it took. Any
         other number leaves a hole in its timeline, and two of those can stop it for good. */
      if (target.comes !== null && target.cutAt !== null && due(target) === target.cutAt) target.offset = target.comes - target.cutAt;
      startsAt(target, items[0].number + target.offset, end + target.offset);
      const gained = target.top === null || end > target.top;
      handed(target, items.reduce((sum, item) => sum + (target.top === null || item.number > target.top ? item.dur : 0), 0));
      if (items.some((item) => item.recorded && !item.given)) target.slipped = true;
      target.top = track.top = end;
      for (const item of items) item.given = true;
      target.over = isOver(track, end);
      if (target.over) setAdState(target, 'clear');
      else if (gained && waiting(target)) setAdState(target, 'blocked-clean');
      track.text = writePlaylist(track, items, missing(track) === null && !target.restarting) + (target.over ? '#EXT-X-ENDLIST\n' : '');
      return target.told = track.text;
    }

    const early = (line) => /^#EXT(?:M3U|-X-(?:VERSION|TARGETDURATION)\b)/.test(line);

    /* Dates and elapsed time run straight on from what the player was given before; an ad moves Twitch's own. */
    function clockAt(target, item) {
      const held = target.clock.get(item.number);
      if (held) return held;
      const before = target.clock.get(item.number - 1);
      const after = before ? null : target.clock.get(item.number + 1);
      const time = before ? { pdt: before.pdt + before.dur * 1000, elapsed: before.elapsed + before.dur, dur: item.dur }
        : after ? { pdt: after.pdt - item.dur * 1000, elapsed: Math.max(0, after.elapsed - item.dur), dur: item.dur }
          : { pdt: item.pdt || Date.now() - RECORDED_SECONDS * 1000, elapsed: item.elapsed || item.number * item.dur, dur: item.dur };
      target.clock.set(item.number, time);
      trim(target.clock, 200);
      return time;
    }

    function writePlaylist(track, items, newest) {
      const target = track.session;
      const start = clockAt(target, items[0]);
      const total = items.reduce((sum, item) => sum + item.dur, 0);
      const longest = Math.ceil(Math.max(...items.map((item) => item.dur)));
      const lines = target.head.filter(early).map((line) => line.startsWith('#EXT-X-TARGETDURATION:')
        ? '#EXT-X-TARGETDURATION:' + Math.max(longest, parseInt(line.slice(22), 10) || 0) : line);
      lines.push('#EXT-X-MEDIA-SEQUENCE:' + (items[0].number + target.offset));
      if (items[0].broadcast !== null) lines.push('#EXT-X-TWITCH-LIVE-SEQUENCE:' + items[0].broadcast);
      lines.push('#EXT-X-TWITCH-ELAPSED-SECS:' + start.elapsed.toFixed(3));
      lines.push('#EXT-X-TWITCH-TOTAL-SECS:' + (start.elapsed + total).toFixed(3));
      for (const line of target.head) if (!early(line)) lines.push(line);
      let map = '';
      items.forEach((item, index) => {
        const own = headerFor(target, item.map);
        if (index) lines.push(...item.tags);
        if ((index && item.split) || item.number === target.cutAt) lines.push('#EXT-X-DISCONTINUITY');
        if (own && (own !== map || (index && item.split))) lines.push('#EXT-X-MAP:URI="' + own + '"');
        map = own;
        lines.push('#EXT-X-PROGRAM-DATE-TIME:' + new Date(clockAt(target, item).pdt).toISOString());
        lines.push('#EXTINF:' + item.dur.toFixed(3) + ',live', item.url);
        noteEntry(item.url, target, item.number, false).shownAs = item.number + target.offset;
      });
      const lead = target.lead;
      const hints = newest ? track.list.hints
        : lead && !target.restarting && lead.newest === items[items.length - 1].number ? lead.hints : [];
      hints.forEach((hint, index) => {
        const number = items[items.length - 1].number + 1 + index;
        noteEntry(hint, target, number, true).shownAs = number + target.offset;
        lines.push('#EXT-X-TWITCH-PREFETCH:' + hint);
      });
      return lines.join('\n') + '\n';
    }

    /* On "Auto" the player picks the quality by how fast video arrives, and a recorded entry is there at once. On a slow
       connection it would pick more than fits through, so there the end of an entry comes when all of it would have,
       but never later than it takes to watch: that already keeps the player from asking for more. */
    function arrival(source, part) {
      return part.ms * source.best > part.dur * (source.best > 1 ? ROOMY_MS : ROOM_ENOUGH_MS)
        ? Math.min(part.ms + Math.min(200, usualAnswerMs), part.dur * 1000) : 0;
    }

    function paced(bytes, ms) {
      const most = Math.floor(bytes.length * 0.9);
      let begun = false;
      return new ReadableStream({
        async pull(controller) {
          if (!begun) {
            begun = true;
            controller.enqueue(bytes.slice(0, most));
            return;
          }
          await pause(ms);
          controller.enqueue(bytes.slice(most));
          controller.close();
        }
      }, { highWaterMark: 0 });
    }

    async function handlePart(url) {
      let part = parts.get(url);
      if (!part) {
        const held = pieceSources.get(url.replace(PART_RE, ''));
        const index = Number(PART_RE.exec(url)[1]);
        const loaded = held && cutPiece(held.source, held.piece);
        if (held) held.source.loaded.get(held.piece.url).asked = true;
        const found = held && (await loaded)[index];
        if (!found) return new Response('', { status: 404 });
        part = { bytes: found.bytes, kind: held.piece.map ? 'video/mp4' : 'video/mp2t', wait: 0 };
      }
      const auto = Array.from(players.values()).some((player) => !player.fixed);
      return namedResponse({ url: url }, auto && part.wait ? paced(part.bytes, part.wait) : part.bytes, {
        'content-type': part.kind, 'content-length': String(part.bytes.length)
      });
    }

    function plainRequest(input, init) {
      const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
      const method = String(init && init.method || request && request.method || 'GET').toUpperCase();
      const asked = init && init.headers ? new Headers(init.headers) : request && request.headers;
      return method === 'GET' && !(asked && asked.get('range'));
    }

    /* Counts a download as on its way to the player until the function it returns is called, or the player gives it up. */
    function onItsWay(target, input, init) {
      let counted = 1;
      const over = () => {
        target.open -= counted;
        counted = 0;
      };
      target.open++;
      for (const signal of requestSignals(input, init)) signal.addEventListener('abort', over, { once: true });
      return over;
    }

    /* Four failed tries at one entry end in Error #2000 after some six seconds. This asks a little longer before the
       player hears of a refusal, and much longer while the connection is gone. */
    async function fetchEntry(input, init, target) {
      const began = Date.now();
      let over = onItsWay(target, input, init);
      try {
        for (let attempt = 0; ; attempt++) {
          let response = null;
          let failure = null;
          try {
            response = await boundedFetch(input, init, ENTRY_ANSWER_MS * Math.min(3, attempt + 1));
          } catch (error) {
            if (requestAborted(input, init)) throw error;
            failure = error;
          }
          if (response && response.ok) {
            target.stuckAt = 0;
            const answer = unbroken(response, input, init, over);
            if (answer !== response) over = null;
            return answer;
          }
          const gone = response && response.status < 500 && response.status !== 429 && attempt > 0;
          target.stuckAt = Date.now();
          if (gone || (response ? attempt >= ENTRY_RETRIES_MS.length : Date.now() - began > LIST_FAILURE_MS)) {
            if (response) return response;
            throw failure;
          }
          await pause(ENTRY_RETRIES_MS[0]);
          const longer = pause(ENTRY_RETRIES_MS[Math.min(attempt, ENTRY_RETRIES_MS.length - 1)]);
          await (response ? longer : Promise.race([longer, nextAnswer()]));
          if (requestAborted(input, init)) throw failure || new Error('The operation was aborted.');
        }
      } finally {
        if (over) over();
        wake(target);
      }
    }

    function within(promise, ms) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(null), ms);
        promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
      });
    }

    /* What all video downloads together bring in while one of them waits, over the last two seconds or so. */
    const flow = { bytes: 0, ms: 0, at: 0, waiting: 0 };

    function countFlow(bytes) {
      const now = Date.now();
      flow.ms += now - flow.at;
      flow.bytes += bytes;
      flow.at = now;
      if (flow.ms > 2000) {
        flow.ms /= 2;
        flow.bytes /= 2;
      }
    }

    /* Video comes in records of up to 16 KB, and on a slow line the next one takes its time. */
    function silenceAllowed(retries) {
      const record = flow.bytes > 0 ? 16384 * flow.waiting * flow.ms / flow.bytes : 0;
      return Math.max(ENTRY_SILENCE_MS * (retries + 1), Math.min(SLOW_SILENCE_MS, record * 2));
    }

    async function readSome(reader, retries) {
      if (!flow.waiting++) flow.at = Date.now();
      try {
        const next = await within(reader.read(), silenceAllowed(retries));
        countFlow(next && next.value ? next.value.byteLength : 0);
        return next;
      } finally {
        flow.waiting--;
      }
    }

    /* The player waits for ever on a body that went silent, then skips it. This one is asked for again from where
       it stopped. */
    function unbroken(response, input, init, over) {
      if (!response.body || typeof ReadableStream !== 'function') return response;
      let reader = response.body.getReader();
      let delivered = 0;
      let skip = 0;
      let retries = 0;
      const again = async () => {
        const asked = typeof Request !== 'undefined' && input instanceof Request ? input.headers : init && init.headers;
        const values = new Headers(asked || undefined);
        if (delivered) values.set('Range', 'bytes=' + delivered + '-');
        const next = await boundedFetch(input, Object.assign({}, init || {}, { headers: values }), ENTRY_ANSWER_MS * retries);
        const from = /^bytes\s+(\d+)-/i.exec(String(next.headers.get('content-range') || ''));
        if (!next.ok || !next.body || (next.status === 206 && !(from && Number(from[1]) === delivered))) {
          throw new Error('entry http ' + next.status);
        }
        skip = next.status === 206 ? 0 : delivered;
        reader = next.body.getReader();
      };
      const body = new ReadableStream({
        async pull(controller) {
          for (;;) {
            let next = null;
            let failure = null;
            const open = reader;
            try {
              if (!open) await again();
              next = await readSome(reader, retries);
            } catch (error) {
              failure = error;
            }
            if (!next) {
              if (requestAborted(input, init) || retries >= 3) {
                if (over) over();
                controller.error(failure || new Error('entry stopped arriving'));
                return;
              }
              retries++;
              const line = lineTo(urlOf(input));
              if (line && line.from < Date.now()) line.first = Date.now() + SECOND_LINE_MS;
              try { if (reader) reader.cancel().catch(() => {}); } catch (_) {}
              reader = null;
              if (!open) await pause(300 * retries);
              continue;
            }
            if (next.done) {
              if (over) over();
              controller.close();
              return;
            }
            retries = 0;
            const chunk = skip ? next.value.subarray(Math.min(skip, next.value.byteLength)) : next.value;
            skip = Math.max(0, skip - next.value.byteLength);
            if (!chunk.byteLength) continue;
            delivered += chunk.byteLength;
            controller.enqueue(chunk);
            return;
          }
        },
        cancel(reason) {
          if (over) over();
          return reader ? reader.cancel(reason) : undefined;
        }
      });
      return namedResponse(response, body, new Headers(response.headers));
    }

    /* A question that asks for nothing but ads is answered here with "none". */
    async function answerAdQuestion(input, init) {
      try {
        const own = init && typeof init.body === 'string' ? init.body
          : typeof Request !== 'undefined' && input instanceof Request && input.method === 'POST' ? await input.clone().text() : '';
        if (!own || !/"(?:FetchAdsService_FetchAds|VideoAdRequestDecline)"/.test(own)) return null;
        const parsed = JSON.parse(own);
        const answers = (Array.isArray(parsed) ? parsed : [parsed]).map((entry) => {
          if (entry && entry.operationName === 'FetchAdsService_FetchAds') return { data: { fetchAds: { ads: null, error: null } } };
          if (entry && entry.operationName !== 'VideoAdRequestDecline') return null;
          return { data: { adContext: { id: '0', radToken: null, declineState: { reason: 'reason_ratelimit', shouldDecline: true } } } };
        });
        if (!answers.length || !answers.every(Boolean)) return null;
        return new Response(JSON.stringify(Array.isArray(parsed) ? answers : answers[0]), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        });
      } catch (_) {
        return null;
      }
    }

    self.addEventListener('message', (event) => {
      const message = event && event.data;
      if (!message) return;
      if (message[FLAG] !== runtimeVersion) {
        try { noteCall(message); } catch (_) {}
        return;
      }
      try { if (event.stopImmediatePropagation) event.stopImmediatePropagation(); } catch (_) {}
      if (message.type === 'config') {
        active = message.enabled !== false;
        recordingAllowed = message.recording !== false;
        configured = true;
        releaseConfigHold();
        for (const id of players.keys()) fitWait(id);
        for (const target of sessions) wake(target);
      } else if (message.type === 'token') {
        const answered = tokenWaiters.get(message.id);
        if (answered) answered(message);
      } else if (message.type === 'master') {
        try {
          const url = String(message.url || '');
          openSession(channelFromMaster(url) || channelName(message.channel), String(message.text || ''), url);
        } catch (_) {}
      }
    });

    self.fetch = function twitchWorkerFetch(input, init) {
      return routeWorkerFetch(input, init, urlOf(input));
    };

    async function routeWorkerFetch(input, init, url) {
      const entry = listed.get(url);
      if (entry) noteAsk(entry);
      if (PART_RE.test(url)) return handlePart(url).finally(entry ? onItsWay(entry.session, input, init) : null);
      /* An entry asked for ahead of time arrives as slowly as it airs, so its silences mean nothing. */
      if (entry && active && !entry.hint && plainRequest(input, init)) return fetchEntry(input, init, entry.session);
      if (entry) return realFetch(input, init);
      if (masterPlaylistUrl(url)) return handleMaster(input, init, url);
      const question = GQL_RE.test(url);
      if (!question && !twitchMediaUrl(url)) {
        unlisted = url;
        return realFetch(input, init);
      }
      if (!configured && configWaiters) await new Promise((resolve) => configWaiters.push(resolve));
      if (question) return active && await answerAdQuestion(input, init) || realFetch(input, init);
      const track = active ? trackFor(url) : tracks.get(canonical(url));
      const touched = track && (active || track.session.engaged || track.session.delta);
      return touched ? handleMedia(track, input, init, url) : realFetch(input, init);
    }

    try {
      Object.defineProperty(self.fetch, 'name', { value: 'fetch' });
      Object.defineProperty(self.fetch, 'length', { value: 1 });
      self.fetch.toString = Function.prototype.toString.bind(realFetch);
    } catch (_) {}

    try {
      if (initialMaster && initialMaster.url && initialMaster.text) {
        const url = String(initialMaster.url);
        openSession(channelFromMaster(url) || channelName(initialMaster.channel), String(initialMaster.text), url);
      }
    } catch (_) {}

    post('ready');
  }

  function installWorkerHook() {
    /* An older copy hands Worker back before this one installs, so a Twitch constructor still here
       is one nothing accounts for; layering over it would double the worker runtime, so decline. */
    if (typeof NativeWorker !== 'function' || NativeWorker.__woTwitchCurrent) return;

    /* Late wrappers, oldest first. Each caches this hook as its inner Worker, so a nested call goes
       on to the next older one and the chain matches what plain assignments would have built. */
    const workerDelegates = [];
    let workerDelegateDepth = 0;

    function constructWorker(scriptUrl, options) {
      const Delegate = workerDelegates[workerDelegates.length - 1 - workerDelegateDepth];
      if (typeof Delegate !== 'function') return new NativeWorker(scriptUrl, options);
      workerDelegateDepth++;
      try {
        return new Delegate(scriptUrl, options);
      } finally {
        workerDelegateDepth--;
      }
    }

    function TwitchWorker(scriptUrl, options) {
      // A disposed copy can still be reached through a reference cached before it
      // was replaced -- a late wrapper's inner constructor, say. Go straight to the
      // browser's Worker: routing through the delegate or window.Worker again could
      // loop back into whichever wrapper made the call.
      if (woDisposed) return new NativeWorker(scriptUrl, options);
      // A late wrapper calls a cached copy of this constructor (or window.Worker) as
      // its inner one. Continue that nested call down the chain without re-wrapping
      // the Twitch blob.
      if (workerDelegateDepth) return constructWorker(scriptUrl, options);
      let protocol = '';
      try { protocol = new URL(String(scriptUrl), location.href).protocol; } catch (_) {}
      // Twitch can create either classic or module blob workers. The bootstrap is
      // valid in both worker modes and the original options are preserved, so
      // skipping module workers silently bypasses every playlist interception.
      var woTwitchBlob = protocol === 'blob:' && workerOriginIsTwitch(scriptUrl);
      /* A worker made before settings arrive is wrapped but starts inactive, so it can still be
         switched on; once they say off, workers stay native. */
      if ((trustedConfig && !enabled) || !woTwitchBlob) {
        if (WO_TWITCH_DEBUG && woTwitchBlob) { try { console.log('[WO-Twitch] worker skipped (adblock disabled)'); } catch (_) {} }
        return constructWorker(scriptUrl, options);
      }
      const originalSource = readWorkerSource(scriptUrl);
      if (!originalSource) {
        if (WO_TWITCH_DEBUG) { try { console.log('[WO-Twitch] worker NOT hooked: blob source unreadable'); } catch (_) {} }
        return constructWorker(scriptUrl, options);
      }

      let wrapperUrl = '';
      try {
        const bootstrap = '(' + twitchWorkerRuntime.toString() + ')(' + [VERSION, enabled, currentMasterSnapshot(),
          trustedConfig || assumedOn ? null : Math.max(0, configHoldUntil - Date.now()), recordingWorks, TOKEN_QUERY, WO_TWITCH_DEBUG
        ].map((value) => JSON.stringify(value)).join(',') + ');\n';
        wrapperUrl = URL.createObjectURL(new Blob([bootstrap, originalSource], { type: 'application/javascript' }));
        const worker = constructWorker(wrapperUrl, options);
        if (WO_TWITCH_DEBUG) { try { console.log('[WO-Twitch] worker HOOKED — ad interception active'); } catch (_) {} }
        workers.add(worker);
        let workerCleaned = false;
        const cleanupWorker = () => {
          if (workerCleaned) return;
          workerCleaned = true;
          workers.delete(worker);
          if (workerAdStates.delete(worker)) showAdState();
        };
        try {
          const nativeTerminate = worker.terminate;
          if (typeof nativeTerminate === 'function') {
            worker.terminate = function terminate() {
              cleanupWorker();
              return nativeTerminate.apply(this, arguments);
            };
          }
        } catch (_) {}
        let revokeTimer = woTimeout(() => {
          try { URL.revokeObjectURL(wrapperUrl); } catch (_) {}
          revokeTimer = 0;
        }, 10000);

        woOn(worker, 'message', (event) => {
          const message = event && event.data;
          if (!message || message[MESSAGE_FLAG] !== VERSION) return;
          try { if (event.stopImmediatePropagation) event.stopImmediatePropagation(); } catch (_) {}
          if (message.type === 'ready') {
            if (revokeTimer) clearTimeout(revokeTimer);
            revokeTimer = 0;
            try { URL.revokeObjectURL(wrapperUrl); } catch (_) {}
            try {
              if (trustedConfig) sendWorkerConfig(worker);
              const master = currentMasterSnapshot();
              if (master) {
                worker.postMessage({
                  [MESSAGE_FLAG]: VERSION, type: 'master',
                  url: master.url, text: master.text, channel: master.channel, current: true,
                });
              }
            } catch (_) {}
          } else if (message.type === 'ad-state') {
            applyWorkerAdState(worker, message);
          } else if (message.type === 'token') {
            answerTokenQuestion(worker, message);
          } else if (message.type === 'log') {
            if (WO_TWITCH_DEBUG) { try { console.log('[WO-Twitch]', message.m); } catch (_) {} }
          }
        });
        /* An error with a message comes from a worker that is still running, so only a failed load ends here. */
        woOn(worker, 'error', (event) => { if (!event || !event.message) cleanupWorker(); });
        return worker;
      } catch (_) {
        if (wrapperUrl) {
          try { URL.revokeObjectURL(wrapperUrl); } catch (_) {}
        }
        return constructWorker(scriptUrl, options);
      }
    }

    try {
      TwitchWorker.prototype = NativeWorker.prototype;
      Object.setPrototypeOf(TwitchWorker, NativeWorker);
      Object.defineProperty(TwitchWorker, '__woTwitchCurrent', { value: VERSION });
      Object.defineProperty(TwitchWorker, 'name', { value: 'Worker' });
      TwitchWorker.toString = Function.prototype.toString.bind(NativeWorker);
    } catch (_) {}
    let replaced = null;
    try { replaced = Object.getOwnPropertyDescriptor(window, 'Worker') || null; } catch (_) {}
    const enumerable = replaced ? !!replaced.enumerable : true;
    const accessor = {
      configurable: true,
      enumerable: enumerable,
      get() { return TwitchWorker; },
      // Cached native/current assignments must not bypass the Twitch hook. Another
      // wrapper joins the chain; putting back one already in it drops those added
      // after it, as a plain property would.
      set(value) {
        if (value === TwitchWorker || value === NativeWorker || typeof value !== 'function') return;
        const at = workerDelegates.indexOf(value);
        if (at >= 0) workerDelegates.length = at + 1;
        else workerDelegates.push(value);
      }
    };
    try {
      Object.defineProperty(window, 'Worker', accessor);
    } catch (_) {
      window.Worker = TwitchWorker;
    }
    // Put back what was there, unless the page has moved on. The newest late
    // wrapper is the page's latest Worker, so it is what the page gets back.
    woRestore.push(() => {
      const current = Object.getOwnPropertyDescriptor(window, 'Worker');
      const newest = workerDelegates[workerDelegates.length - 1];
      if (current && current.get === accessor.get) {
        if (newest) {
          Object.defineProperty(window, 'Worker', {
            configurable: true, enumerable: enumerable, writable: true, value: newest
          });
        } else if (!replaced) {
          delete window.Worker;
        } else {
          Object.defineProperty(window, 'Worker', replaced);
        }
      } else if (current && current.value === TwitchWorker) {
        window.Worker = NativeWorker;
      }
    });
  }

  updateEnabled();
  installSteadyPlaybackPreference();
  installWorkerHook();
  installFetchHook();
  try { document.dispatchEvent(new CustomEvent('wo-bridge-replay')); } catch (_) {}
})();

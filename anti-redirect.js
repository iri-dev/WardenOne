/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Same-tab redirects need a named destination or login/payment context, not just any gesture.
   Popups get a single-use control gesture allowance; strict mode excludes media/plain-page presses.
   Native click guards cover invisible overlays and link swaps that bypass JavaScript hooks. */
(function () {
  'use strict';

  const WO_GUARD_VERSION = '1.0.4';
  /* SEC-03: refuse a second copy of any version. Repair reloads the tab; no page-callable disposer is exposed. */
  if (window.__wardenOneAntiRedirectHardener) return;
  window.__wardenOneAntiRedirectHardener = WO_GUARD_VERSION;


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
  /* Reachable only through a signed "dispose" message from the isolated bridge. */
  const woDispose = () => {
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

  let token = null;
  /* The routing token is public; the key is handed over once, in a synchronous wo-key event at
     document_start, and never again (SEC-01). Config counts only when it is signed with it. */
  let woKey = null;
  let woLastSeq = 0;
  /* Synchronous DOM replies need HMAC without crypto.subtle, which is async and unavailable on HTTP. Capture built-ins
     before page scripts; keys are fixed 32-byte hex values. */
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

  /* Verify a signed message from the bridge: a sequence number that only moves forward and an
     HMAC under the key over that number, the kind and the payload (SEC-01). */
  const woVerify = (kind, payload, m) => {
    if (!woKey || !m) return false;
    const seq = Number(m.seq);
    if (!Number.isInteger(seq) || seq <= woLastSeq) return false;
    if (!__woAuth.same(m.mac, __woAuth.hmac(woKey, seq + '\n' + kind + '\n' + String(payload)))) return false;
    woLastSeq = seq;
    return true;
  };

  let queuedEvents = [];
  let redirectChainStopped = false;
  let redirectChainEventSeq = 0;
  let noticeEventSeq = 0;
  woOn(document, 'wo-event', event => {
    try {
      const d = event && event.detail;
      if (!woKey || !d || d.token !== token || (d.src !== 'engine' && d.src !== 'deferred')) return;
      const src = d.src, type = d.type, seq = d.eseq, detail = d.detail, mac = d.emac;
      /* Notices are drawn by the deferred engine, which signs under its own name and count. */
      if (type === 'allowed_app_link') {
        if (src !== 'deferred' || !Number.isSafeInteger(seq) || seq <= noticeEventSeq
            || !__woAuth.same(mac, __woAuth.hmac(woKey, __woAuth.eventText(src, seq, type, detail)))) return;
        noticeEventSeq = seq;
        openRefusedAppLink();
        return;
      }
      if (src !== 'engine' || (type !== 'blocked_redirect_chain' && type !== 'allowed_redirect_chain')) return;
      if (!Number.isSafeInteger(seq) || seq <= redirectChainEventSeq
          || !__woAuth.same(mac, __woAuth.hmac(woKey, __woAuth.eventText('engine', seq, type, detail)))) return;
      redirectChainEventSeq = seq;
      redirectChainStopped = type === 'blocked_redirect_chain';
    } catch (_) {}
  }, true);
  let guardConfig = {
    __configReady: false,
    enabled: true,
    blockGesturelessNav: true,
    blockForcedPopups: true,
    strictPopupShield: true,
    blockPopupTricks: true,
    riskyAppLinks: true,
    blockTokenExfil: true,
    detectSkimmers: true,
    paymentCardGuard: true,
    gestureWindowMs: 2400,
  };
  let popupBootstrapConfig = null;
  let lastGestureAt = 0;
  let intendedHost = '';
  let intentWasExplicit = false;
  let lastIntentText = '';
  let lastIntentStructural = false;
  let lastIntentStagedAuth = false;
  // True when the current gesture landed on/over actual media/embed content.
  // Strict popup mode treats that signal as tainted; ordinary native player
  // controls and same-tab navigation remain untouched.
  let lastGestureTainted = false;
  // The lenient "gesture on a plain element may open one popup" allowance is
  // single-use per gesture (kills popunder chains)...
  let nonExplicitPopupSpent = false;
  // ...and is temporarily revoked after a hijack attempt. A short TTL stops
  // retry bursts without permanently breaking a site's later legitimate UI.
  let pageHostileUntil = 0;
  let downloadPageNeedsReview = false;
  // Sticky: this document has tried to turn a press on its player into an advert. Read by the empty-trap sweep and the
  // guard that keeps player controls for the player.
  let playerAdEvidence = false;
  // When the reader last pressed a player in this document: the video itself, or in
  // a page, whatever sat over a player frame. Published read-only below, for the
  // copies of this script in the frames around this one.
  let lastPlayerPressAt = 0;
  // A press over the player that landed on the site's own visible control, such as a server list: { at, control, hosts },
  // and whether its click is being dispatched now.
  let lastPressSiteControl = null;
  let siteControlClickActive = false;
  // Snapshot the pressed link before a page can retarget the click; the worker
  // also uses a signed same-site link press to judge browser-native popups.
  let pressedControl = null;
  let pressedControlHost = '';
  let pressedControlUrl = '';
  let pressedControlAt = 0;
  let recoverableDownloadPress = false;
  let pressedDownloadOpened = false;
  let unresolvedDownloadPress = null;
  let pointerSnapshotPending = false;
  let nativeWindowOpen = null;
  let lastLinkPressBeaconHost = '';
  let lastLinkPressBeaconUrl = '';
  let lastLinkPressBeaconAt = 0;
  // The innermost element the last press or key activation landed on, judged only when
  // that gesture asks for a cross-site popup (gestureOnPageBackground).
  let gestureTarget = null;
  let gestureTargetAt = 0;
  // The last popup the window.open hook handed through to the browser, for the tab-under guard:
  // { at, url, copy, handle } -- copy as popupCopy reads it.
  let lastPopupLetThrough = null;

  const DEFAULT_WINDOW_MS = 2400;
  const HOSTILE_TTL_MS = 3000;
  const TOP_FRAME = (function () {
    try { return window.top === window.self; } catch (_) { return false; }
  }());
  // Match the engine’s trustedMediaHost list; test-confirm-bait-linked-overlay.js checks parity.
  // Do not remove framework-owned player UI on these hosts. Third-party embeds keep their own guards.
  const MEDIA_APP_HOST = (function () {
    try {
      return /(^|\.)((youtube|youtu)\.be|youtube\.com|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|twitch\.tv|ttvnw\.net|jtvnw\.net|twitchcdn\.net|spotify\.com|spotifycdn\.com|scdn\.co|x\.com|twitter\.com|twimg\.com)$/i.test(location.hostname);
    } catch (_) {
      return false;
    }
  }());
  // Discord's onboarding dialogs are React-owned; removing them strands the reader. Skip only the confirm-bait remover on
  // Discord's own hosts.
  const DISCORD_APP_HOST = (function () {
    try { return /^(?:discord\.com|discordapp\.com|canary\.discord\.com|ptb\.discord\.com)$/i.test(location.hostname); }
    catch (_) { return false; }
  }());
  const TRUSTED_BASE_DOMAINS = new Set([
    'google.com', 'accounts.google.co.uk', 'googleapis.com', 'gstatic.com', 'googleusercontent.com', 'recaptcha.net',
    'hcaptcha.com', 'facebook.com', 'fbcdn.net', 'apple.com', 'cdn-apple.com', 'icloud.com',
    'microsoft.com', 'microsoftonline.com', 'msauth.net', 'msftauth.net', 'live.com', 'office.com',
    'paypal.com', 'paypalobjects.com', 'stripe.com', 'stripe.network', 'braintreegateway.com',
    'braintreepayments.com', 'adyen.com', 'adyenpayments.com', 'twitter.com', 'x.com', 't.co',
    'linkedin.com', 'github.com', 'gitlab.com', 'amazon.com', 'amazoncognito.com',
    'spotify.com', 'youtube.com', 'googlevideo.com', 'ytimg.com', 'twitch.tv', 'ttvnw.net',
    'jtvnw.net', 'twitchcdn.net', 'zoom.us', 'slack.com', 'dropbox.com', 'okta.com',
    'oktacdn.com', 'oktapreview.com', 'okta-emea.com', 'auth0.com', 'onelogin.com',
    'duosecurity.com', 'pingidentity.com', 'pingone.com', 'pingone.eu', 'pingone.asia',
    'pingone.ca', 'forgerock.io', 'forgerock.com', 'jumpcloud.com', 'miniorange.com',
    'b2clogin.com', 'ciamlogin.com', 'workos.com', 'frontegg.com', 'descope.com', 'stytch.com',
    'openathens.net', 'shibboleth.net', 'cloudflare.com',
  ]);

  function cfg() {
    return guardConfig;
  }

  function configReady() {
    return cfg().__configReady === true;
  }

  // Apply allowlist checks locally: this statically injected script receives raw toggles rather than the engine's gated
  // settings.
  function hostAllowedByUser(config) {
    try {
      const list = (config || cfg()).allowlist;
      if (!Array.isArray(list) || !list.length) return false;
      const host = String(location.hostname || '').replace(/^www\./, '').toLowerCase();
      if (!host) return false;
      return list.some((item) => hostMatchesSite(host, item));
    } catch (_) {
      return false;
    }
  }

  function masterEnabled() {
    const c = cfg();
    return configReady() && c.enabled !== false && !hostAllowedByUser();
  }

  function navigationEnabled() {
    return TOP_FRAME && masterEnabled() && cfg().blockGesturelessNav !== false;
  }

  function redirectChainStopApplies() {
    return redirectChainStopped && masterEnabled() && cfg().detectRedirectChains !== false;
  }

  // Cross-origin top navigation bypasses the top frame’s Location hooks. Send frame gesture and
  // explicit authorization evidence to the worker, excluding clicks harvested by destinationless overlays.
  function gestureOnOverlay(target) {
    try {
      for (let el = target, depth = 0; el && el.nodeType === 1 && el !== document.body && el !== document.documentElement && depth < 10; el = el.parentElement, depth++) {
        const cs = getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
        const z = parseInt(cs.zIndex, 10);
        if (!(z >= 1000)) continue;
        const r = el.getBoundingClientRect();
        if (r.width >= 160 && r.height >= 80) return el;
      }
    } catch (_) {}
    return null;
  }

  // A dialog that asks you to confirm without naming an amount, file, account or site. Kept narrow, and it only warns.
  // "Download report.pdf" is not bait; a bare "DOWNLOAD" is.
  const BAIT_CONTROL = /^(?:continue|ok|okay|confirm|proceed|yes|allow|start|go|next|watch|play|download|install|get|open|view|claim|unlock|access|resume|stream|free|enter|i\s*am|i['\u2019]m)\b/i;

  // Hard exclusions protect transactions, credentials and deletion in every frame.
  // Soft age/cookie/terms claims exempt page-owned dialogs, but not anonymous injected frames.
  const BAIT_SUBJECT_HARD = new RegExp([
    '[£$\\u20ac]\\s?\\d',
    '\\b\\d+(?:\\.\\d+)?\\s?(?:kb|mb|gb|bytes)\\b',
    '\\b[\\w-]+\\.(?:pdf|zip|docx?|xlsx?|csv|png|jpe?g|mp4|mp3|exe|dmg|apk|txt)\\b',
    '\\bpayment', '\\bpassword', '\\bsign\\s?in', '\\blog\\s?in', '\\bdelete',
    '\\bcancel\\s+your', '\\bsubscription', '\\border\\b',
  ].join('|'), 'i');

  const BAIT_SUBJECT_SOFT = new RegExp([
    '\\bcookie', '\\bconsent', '\\bage\\b', '\\b18\\b', '\\bolder\\b', '\\badult',
    '\\bverify', '\\bterms\\b', '\\bprivacy\\b', '\\bemail\\b', '\\baccount\\b',
    '\\bversion\\b', '\\bupdate\\s+to\\b',
  ].join('|'), 'i');

  // Check ancestor links too: a destinationless "Play all" control can sit inside a real linked card.
  // Use the same href allowance as direct controls; wrapping in a link must not change the policy.
  function insideLink(node) {
    try {
      for (let el = node, depth = 0; el && el.nodeType === 1 && depth < 40; el = el.parentElement, depth++) {
        if (String(el.tagName || '').toLowerCase() === 'a' && el.getAttribute && el.getAttribute('href')) return true;
      }
    } catch (_) {}
    return false;
  }

  function overlayControls(el) {
    const out = [];
    const push = (node) => {
      const text = String((node && node.innerText) || (node && node.value) || '').replace(/\s+/g, ' ').trim();
      if (text && text.length <= 24) {
        out.push({ text: text, href: node.getAttribute ? node.getAttribute('href') : null, linked: insideLink(node) });
      }
    };
    try {
      const nodes = el.querySelectorAll('button,[role="button"],a,input[type="button"],input[type="submit"]');
      for (let i = 0; i < nodes.length && out.length < 8; i++) push(nodes[i]);
      if (out.length) return out;
      // If the box already has icon controls, do not reinterpret surrounding titles as buttons.
      // The text fallback is only for boxes with no controls.
      if (nodes.length) return out;
      // Without declared controls, inspect short-labeled leaves so div/span buttons still count.
      const all = el.querySelectorAll('*');
      for (let i = 0; i < all.length && i < 400 && out.length < 8; i++) {
        const node = all[i];
        if (node.children && node.children.length) continue;
        push(node);
      }
    } catch (_) {}
    return out;
  }

  // Match confirm bait by late overlay shape and dead-end control, not changing copy.
  // A demand to click the browser's Allow button overrides age-gate exclusions;
  // legitimate age gates do not require notification permission.
  const BAIT_PERMISSION_COERCION = /\b(?:click|press|tap|choose|select|hit)\s*(?:on\s*)?["'\u2018\u2019\u201c\u201d]?allow["'\u2018\u2019\u201c\u201d]?[^.]{0,40}?\b(?:to\s+)?(?:view|continue|watch|access|enter|download|proceed|see|play)\b/i;

  const PLAYER_PROMOTION = /\b(?:try(?:\s+it)?\s+free|free\s+trial|limited[- ]time\s+offer|sponsored|advertisement|upgrade\s+now)\b/i;
  const PLAYER_PROMOTION_GENERIC_ACCEPT = /^(?:ok|okay|continue|yes|proceed|go|next)$/i;
  const PLAYER_PROMOTION_DISMISS = /^(?:cancel|close|no(?:\s+thanks)?|not\s+now)$/i;
  function playerPromotionOverlay(overlay, text) {
    try {
      if (!text || text.length > 500 || !PLAYER_PROMOTION.test(text) || !playerDocument()) return null;
      if (overlay.querySelector('input,textarea,select')) return false;
      const controls = overlayControls(overlay);
      if (controls.length < 2 || controls.length > 4) return false;
      return controls.some((c) => PLAYER_PROMOTION_DISMISS.test(c.text))
        && controls.some((c) => PLAYER_PROMOTION_GENERIC_ACCEPT.test(c.text) && !c.href && !c.linked);
    } catch (_) {
      return null;
    }
  }

  // Preserve player resume prompts that name a playback position and offer a decline.
  // A generic confirmation on the same player still needs checking.
  const RESUME_QUESTION = /\b(?:resume|continue\s+watching|pick\s+up\s+where|left\s+off)\b/i;
  const RESUME_POSITION = /\b\d{1,2}:\d{2}(?::\d{2})?\b/;
  const RESUME_DECLINE = /^(?:no\b|cancel\b|not\s+now|start\s+over|restart|(?:play\s+)?from\s+the\s+(?:start|beginning))/i;
  function playerResumePrompt(overlay, text) {
    try {
      if (!text || text.length > 300 || !RESUME_QUESTION.test(text) || !RESUME_POSITION.test(text)) return false;
      if (!playerDocument()) return false;
      const controls = overlayControls(overlay);
      if (controls.length < 2 || controls.length > 3) return false;
      return controls.some((c) => RESUME_DECLINE.test(c.text))
        && controls.some((c) => !RESUME_DECLINE.test(c.text) && BAIT_CONTROL.test(c.text));
    } catch (_) {
      return false;
    }
  }

  // Anonymous injected frames lack an independent source, so soft subject exclusions do not apply.
  // Page-owned age/cookie gates retain those exclusions; hard transaction exclusions always apply.
  function confirmBaitOverlay(overlay, anonymousFrame) {
    try {
      if (!overlay) return false;
      const text = String(overlay.innerText || '').replace(/\s+/g, ' ').trim();
      if (playerResumePrompt(overlay, text)) return false;
      /* A long player advert can explain itself and still harvest a generic OK.
         Require both the promotion language and the Cancel/OK shape. */
      const playerPromotion = playerPromotionOverlay(overlay, text);
      if (playerPromotion !== null) return playerPromotion;
      if (text && text.length <= 140 && BAIT_PERMISSION_COERCION.test(text)) {
        // The words are the whole tell here, so the controls are not asked to
        // identify themselves -- this one's buttons were a red cross and a green
        // tick with no text in them at all, which no label-matching would ever see.
        let clickable = false;
        try {
          clickable = !!(overlay.querySelector
            && overlay.querySelector('a,button,[role="button"],img,svg,input,[onclick]'));
        } catch (_) {
          clickable = false;
        }
        if (clickable) return true;
        // No real control in there, so fall through and let the ordinary rules
        // judge it on its labels. This branch only ever adds a way to say yes.
      }
      // Explaining takes room. The four seen so far are 51, 43, 55 and 39 characters.
      if (!text || text.length > 140) return false;
      if (BAIT_SUBJECT_HARD.test(text)) return false;
      if (!anonymousFrame && BAIT_SUBJECT_SOFT.test(text)) return false;
      // A box with somewhere to type is collecting something, not just a click.
      try {
        if (overlay.querySelector('input[type="text"],input[type="email"],input[type="password"],input[type="search"],input:not([type]),textarea,select')) return false;
      } catch (_) {}
      const controls = overlayControls(overlay);
      if (!controls.length || controls.length > 4) return false;
      const affirmative = controls.filter((c) => BAIT_CONTROL.test(c.text));
      if (!affirmative.length) return false;
      // A control that genuinely goes somewhere says where -- on itself, or on the link it sits
      // inside (see insideLink). These never do.
      return !affirmative.some((c) => c.href || c.linked);
    } catch (_) {
      return false;
    }
  }

  // Inspect bait in each frame's own document; top-frame hit tests see only the iframe, not its text.
  function confirmBaitEnabled() {
    if (MEDIA_APP_HOST || DISCORD_APP_HOST) return false;
    const c = cfg();
    // Run this sweep before config is ready because some third-party frames never receive a handshake.
    // It uses shipped defaults until config arrives, then honors updated switches and allowlist state.
    return c.enabled !== false && c.blockPopupTricks !== false && !hostAllowedByUser();
  }

  // Remove bait before it collects a click. Inspect added nodes after a short fill-in delay.
  // Cap remove/reinsert loops, but continue checking new bait rather than spending a lifetime budget.
  const BAIT_REMOVE_CAP = 25;
  let baitRemoved = 0;
  const baitPending = new Set();

  // Release class-based and fixed-body scroll locks as well as inline overflow.
  // Try the least invasive tier first and escalate only while the page remains locked.
  const BAIT_LOCK_CLASS_RE = /^(?:modal-open|no-?scroll|noscroll|scroll-?lock(?:ed)?|is-?locked|body-?lock(?:ed)?|overflow-?hidden|is-clipped|ReactModal__Body--open|prevent-?scroll|disable-?scroll|fixed-?body|popup-?open|sp-message-open)$/i;
  function baitPageStuck() {
    // scrollHeight stays at its full value while the page is frozen, so it cannot answer this.
    // Asking the page to scroll and reading the offset back can.
    try {
      const y = window.scrollY;
      if (y > 50) return false;
      window.scrollTo(0, 700);
      const moved = window.scrollY > 50;
      window.scrollTo(0, y);
      return !moved;
    } catch (_) { return false; }
  }
  function releaseBaitLock() {
    try {
      const html = document.documentElement;
      const body = document.body;
      if (!html || !body || !baitPageStuck()) return;
      // The parked scroll offset. These boxes set body top to minus the offset to hold the
      // reader's place; clearing it without reading it back drops them at the top of the page.
      let parked = 0;
      try { parked = Math.abs(parseInt(getComputedStyle(body).top, 10) || 0); } catch (_) {}

      for (const el of [html, body]) {
        try {
          for (const cls of Array.from(el.classList)) {
            if (BAIT_LOCK_CLASS_RE.test(cls)) el.classList.remove(cls);
          }
        } catch (_) {}
      }
      if (baitPageStuck()) {
        for (const el of [html, body]) {
          for (const prop of ['position', 'top', 'left', 'width', 'height', 'overflow', 'overflow-y']) {
            try { el.style.removeProperty(prop); } catch (_) {}
          }
        }
      }
      if (baitPageStuck()) {
        try {
          body.style.setProperty('position', 'static', 'important');
          body.style.setProperty('overflow', 'visible', 'important');
          body.style.setProperty('height', 'auto', 'important');
          html.style.setProperty('overflow', 'visible', 'important');
        } catch (_) {}
      }
      if (parked) { try { window.scrollTo(0, parked); } catch (_) {} }
    } catch (_) {}
  }
  /* One pending sweep at a time: both schedulers fire from a MutationObserver, and a busy page would queue tens of sweeps a
     second. */
  let baitSweepTimer = 0;
  function scheduleConfirmBaitSweep(delay) {
    if (baitSweepTimer) return;
    baitSweepTimer = woTimeout(() => { baitSweepTimer = 0; sweepConfirmBait(); }, delay);
  }

  function sweepConfirmBait() {
    const nodes = Array.from(baitPending);
    baitPending.clear();
    if (!confirmBaitEnabled() || baitRemoved >= BAIT_REMOVE_CAP) return;
    const candidates = [];
    for (const node of nodes) {
      try {
        if (!node.isConnected) continue;
        const box = gestureOnOverlay(node) || (isOverlayBox(node) ? node : null);
        if (box && candidates.indexOf(box) === -1) candidates.push(box);
      } catch (_) {}
    }
    for (const box of boxesInTheWay()) {
      if (candidates.indexOf(box) === -1) candidates.push(box);
    }
    for (const entry of sameOriginFrameBoxes()) {
      try {
        if (!entry.frame.isConnected) continue;
        if (overlayAdFramesEnabled() && !confirmBaitOverlay(entry.body, entry.anonymous)
            && overlayAdFrame(entry.frame, entry.body)) {
          if (baitRemoved >= BAIT_REMOVE_CAP) break;
          baitRemoved++;
          try { entry.frame.remove(); } catch (_) {}
          emit('blocked_overlay_ad_frame', { matched: 'script-built frame, no address', silent: true, quiet: true });
          continue;
        }
        if (!confirmBaitOverlay(entry.body, entry.anonymous)) continue;
        if (baitRemoved >= BAIT_REMOVE_CAP) break;
        baitRemoved++;
        const label = String(entry.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        try { entry.frame.remove(); } catch (_) {}
        // A bait box framed from the same origin locks the host page exactly as an inline
        // one does, so it needs the same release.
        releaseBaitLock();
        emit('blocked_confirm_bait', { matched: label, silent: true, quiet: true });
      } catch (_) {}
    }
    for (const overlay of candidates) {
      try {
        if (!overlay.isConnected || !confirmBaitOverlay(overlay)) continue;
        baitRemoved++;
        const label = String(overlay.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        try { overlay.remove(); } catch (_) {}
        releaseBaitLock();
        emit('blocked_confirm_bait', { matched: label, silent: true, quiet: true });
      } catch (_) {}
    }
  }

  function isOverlayBox(el) {
    try {
      const r = el.getBoundingClientRect();
      if (r.width < 160 || r.height < 80) return false;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'absolute' || cs.position === 'sticky') return true;
      // In a frame, the frame itself sits over the page, so the box inside it need not be positioned.
      if (!TOP_FRAME) {
        const w = window.innerWidth || 0;
        const h = window.innerHeight || 0;
        return w > 0 && h > 0 && r.width >= w * 0.6 && r.height >= h * 0.4;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  // Sample a grid of topmost painted elements so off-center dialogs are covered without z-index guesses.
  // Rate-limit elementFromPoint because it can force layout on mutation-heavy pages.
  let lastGridAt = 0;
  const GRID_MIN_MS = 500;
  const GRID_MAX_MS = 8000;
  let gridInterval = GRID_MIN_MS;
  function boxesInTheWay() {
    const found = [];
    try {
      const w = window.innerWidth || 0;
      const h = window.innerHeight || 0;
      if (w < 150 || h < 120) return found;   // an ad frame is smaller than a page
      const now = Date.now();
      /* elementFromPoint can force layout. Back off after empty grids and restore the fast cadence when an overlay appears. */
      if (now - lastGridAt < gridInterval) return found;
      lastGridAt = now;
      const fractions = [0.15, 0.3, 0.5, 0.7, 0.85];
      for (let a = 0; a < fractions.length; a++) {
        for (let b = 0; b < fractions.length; b++) {
          if (found.length >= 6) return found;
          let el = document.elementFromPoint(Math.floor(w * fractions[a]), Math.floor(h * fractions[b]));
          // Walk up to the box itself rather than the label inside it.
          for (let i = 0; el && el.nodeType === 1 && i < 8; i++) {
            if (isOverlayBox(el)) { if (found.indexOf(el) === -1) found.push(el); break; }
            el = el.parentElement;
          }
        }
      }
    } catch (_) {}
    gridInterval = found.length
      ? GRID_MIN_MS
      : Math.min(GRID_MAX_MS, Math.round(gridInterval * 1.6));
    return found;
  }

  // Script-built about:blank frames are same-origin, so inspect their document.
  // Watch for late content and remove the frame only when its inner box matches;
  // cross-origin frames are handled by their own injected guard.
  const watchedFrameDocs = new WeakSet();
  const playerFrameDocs = new WeakSet();
  function watchFrameDocument(doc) {
    try {
      if (!doc || watchedFrameDocs.has(doc)) return;
      watchedFrameDocs.add(doc);
      const observer = woObserver(() => { scheduleConfirmBaitSweep(30); });
      observer.observe(doc.documentElement || doc, { childList: true, subtree: true });
    } catch (_) {}
  }

  // Judge graphic-only bait separately from text dialogs: require an anonymous popup-enabled sandbox,
  // a clickable element and little text. Keep a separate switch because this is heuristic removal.
  function overlayAdFrame(frame, body) {
    try {
      const src = String(frame.getAttribute('src') || '').trim().toLowerCase();
      if (src && src !== 'about:blank') return false;
      const sandbox = String(frame.getAttribute('sandbox') || '').toLowerCase();
      if (!sandbox || sandbox.indexOf('allow-popups') === -1) return false;
      const text = String(body.innerText || '').replace(/\s+/g, ' ').trim();
      // Anything that explains itself is not a bare creative.
      if (text.length > 40) return false;
      return !!body.querySelector('a,img,button,[onclick]');
    } catch (_) {
      return false;
    }
  }

  function overlayAdFramesEnabled() {
    const c = cfg();
    return c.enabled !== false && c.blockPopupTricks !== false && !hostAllowedByUser();
  }

  function sameOriginFrameBoxes() {
    const out = [];
    try {
      const frames = document.querySelectorAll('iframe');
      for (let i = 0; i < frames.length && out.length < 8; i++) {
        const frame = frames[i];
        let doc = null;
        try { doc = frame.contentDocument; } catch (_) { doc = null; }
        if (!doc) continue;
        // Watch frames before checking size: a 0x0 frame may later grow without a parent childList mutation.
        watchFrameDocument(doc);
        const r = frame.getBoundingClientRect();
        if (r.width < 160 || r.height < 80) continue;
        if (!doc.body) continue;
        const src = String(frame.getAttribute('src') || '').trim().toLowerCase();
        const anonymous = !src || src === 'about:blank' || frame.getAttribute('srcdoc') !== null;
        // Leave the frame intact if its player has replaced the video with an error.
        if (!anonymous && frame.getAttribute('allowfullscreen') !== null
            && (playerFrameDocs.has(doc) || doc.querySelector('video,audio'))) {
          playerFrameDocs.add(doc);
          continue;
        }
        out.push({ frame: frame, body: doc.body, anonymous });
      }
    } catch (_) {}
    return out;
  }

  /* Until the full config arrives, the popup switches handed over first decide, so a press just after a frame loads is
     still guarded. */
  function frameTopRedirectEnabled() {
    if (configReady()) return masterEnabled() && cfg().blockPopupTricks !== false;
    const c = popupBootstrapConfig;
    return !!c && c.enabled !== false && !hostAllowedByUser(c) && c.blockPopupTricks === true;
  }

  let lastGestureBeacon = 0;
  let lastPopupOverlayBeacon = 0;
  let navSignalSeq = 0;
  // SEC-13: navigation beacons suppress redirect warnings, so sign their sequence, kind and host.
  // The public routing token cannot authorize a jump or replay a prior authorization.
  function signal(kind, extra) {
    if (!token || !woKey) return;
    // The gesture beacon fires on every click and keypress. The worker only needs
    // to know one happened recently, so twice a second is plenty and keeps this
    // well inside the bridge budget.
    if (kind === 'gesture') {
      const now = Date.now();
      if (now - lastGestureBeacon < 500) return;
      lastGestureBeacon = now;
    }
    const host = extra && typeof extra.host === 'string' ? extra.host : '';
    const url = kind === 'link-press' && extra && typeof extra.url === 'string' ? extra.url : '';
    navSignalSeq += 1;
    const detail = Object.assign({ token, kind }, extra || {}, {
      seq: navSignalSeq,
      mac: __woAuth.hmac(woKey, 'nav-signal\n' + navSignalSeq + '\n' + kind + '\n' + host + (url ? '\n' + url : '')),
    });
    try {
      document.dispatchEvent(new CustomEvent('wo-nav-signal', { detail }));
    } catch (_) {}
  }

  function popupEnabled() {
    const c = configReady() ? cfg() : popupBootstrapConfig;
    return !!c && c.enabled !== false && !hostAllowedByUser(c) && c.blockForcedPopups !== false;
  }

  function strictPopupEnabled() {
    return popupEnabled() && (configReady() ? cfg() : popupBootstrapConfig).strictPopupShield === true;
  }

  // Use shipped popup/tab-under defaults during a short config bootstrap window.
  // Player/frame guards still wait for settings; after fifteen seconds without config, stand aside
  // so a missing handshake cannot permanently override the user’s off switch or allowlist.
  const SETTINGS_GRACE_MS = 15000;
  const guardStartedAt = Date.now();
  function settingsNotYetKnown() {
    return !configReady() && !popupBootstrapConfig && Date.now() - guardStartedAt < SETTINGS_GRACE_MS;
  }
  function popupPolicyApplies() {
    return popupEnabled() || settingsNotYetKnown();
  }
  function strictPopupPolicyApplies() {
    return strictPopupEnabled() || settingsNotYetKnown();
  }

  // Links that open a File Explorer search or a Windows app install. Network rules never see these
  // schemes, so the page is the only place to stop them. Every other app link is left alone.
  const RISKY_APP_SCHEMES = { 'search-ms:': 'search', 'search:': 'search', 'ms-appinstaller:': 'install' };
  function riskyAppLinksEnabled() {
    if (configReady()) return masterEnabled() && cfg().riskyAppLinks !== false;
    const c = popupBootstrapConfig;
    if (!c) return settingsNotYetKnown();
    return c.enabled !== false && !hostAllowedByUser(c) && c.riskyAppLinks !== false;
  }
  let refusedAppLink = '';
  let appLinkPass = '';
  function refuseAppLink(raw, how) {
    try {
      const url = new URL(String(raw), document.baseURI || location.href);
      if (appLinkPass && url.href === appLinkPass) return false;
      const kind = Object.prototype.hasOwnProperty.call(RISKY_APP_SCHEMES, url.protocol) ? RISKY_APP_SCHEMES[url.protocol] : '';
      if (!kind || !riskyAppLinksEnabled()) return false;
      if (TOP_FRAME) refusedAppLink = url.href;
      emit('blocked_app_link', { kind, how, scheme: url.protocol.slice(0, -1), target: url.protocol.slice(0, -1), open: TOP_FRAME });
      return true;
    } catch (_) {
      return false;
    }
  }
  // The reader pressed Open anyway: that one address goes through once, and the browser still asks.
  function openRefusedAppLink() {
    if (!TOP_FRAME || !refusedAppLink) return;
    appLinkPass = refusedAppLink;
    refusedAppLink = '';
    /* A link, not a script jump, so the redirect guards do not judge it on a hostile page. */
    try {
      const a = document.createElement('a');
      a.href = appLinkPass;
      a.click();
    } catch (_) {}
    woTimeout(() => { appLinkPass = ''; }, 0);
  }

  function playerDocument() {
    try {
      const path = String(location.pathname || '').toLowerCase();
      if (/(?:^|[\/_-])(?:watch|episodes?|streams?|videos?|embed|player)(?:[\/_.-]|$)/i.test(path)) return true;
      return !!document.querySelector('video,audio,embed,object,[data-player],[data-video],.video-js,.jwplayer,.plyr,[data-plyr-provider],.shaka-video-container,.dplayer,.art-video-player,.clappr-container,#player,iframe[allow*="autoplay" i],iframe[allowfullscreen],iframe[src*="/embed/" i],iframe[src*="/player/" i]');
    } catch (_) {
      return false;
    }
  }

  function pageHostile() {
    return Date.now() < pageHostileUntil;
  }

  function markHostile() {
    pageHostileUntil = Date.now() + HOSTILE_TTL_MS;
    downloadPageNeedsReview = true;
    if (!playerAdEvidence && lastGestureTainted && playerDocument()) notePlayerAdEvidence();
  }

  function notePlayerAdEvidence() {
    if (playerAdEvidence) return;
    playerAdEvidence = true;
    // Traps the page parked before it gave itself away.
    try { woTimeout(sweepClickLayers, 0); } catch (_) {}
  }

  function gestureWindowMs() {
    const n = Number(cfg().gestureWindowMs);
    return Number.isFinite(n) && n > 0 ? Math.max(n, DEFAULT_WINDOW_MS) : DEFAULT_WINDOW_MS;
  }

  function regHost(host) {
    return regDomain(host);
  }

  function isTrustedHost(host) {
    host = regHost(host);
    if (!host) return false;
    for (const base of TRUSTED_BASE_DOMAINS) {
      if (hostMatchesSite(host, base)) return true;
    }
    return false;
  }

  function isGoogleAppSurface(host) {
    return /^(drive|docs|mail|calendar|classroom|meet|chat|myaccount)\.google\.com$/i.test(regHost(host));
  }

  function isUcasHost(host) {
    host = regHost(host);
    return host === 'ucas.com' || host.endsWith('.ucas.com') || host === 'ucas.ac.uk' || host.endsWith('.ucas.ac.uk');
  }

  function isEducationPortalHost(host) {
    host = regHost(host);
    if (!host) return false;
    if (/\.edu$/i.test(host)) return true;
    if (/\.(?:ac|edu|sch)\.[a-z]{2}$/i.test(host)) return true;
    if (/\.k12\.[a-z]{2}\.us$/i.test(host)) return true;
    return /\.(?:university|college|academy|school|education)$/i.test(host);
  }

  function federationUrlShape(rawTarget) {
    try {
      const u = new URL(String(rawTarget || ''), location.href);
      if (!/^https?:$/i.test(u.protocol)) return false;
      const host = regHost(u.hostname);
      const path = String(u.pathname || '').toLowerCase();
      const tail = (path + ' ' + String(u.search || '') + ' ' + String(u.hash || '')).toLowerCase();
      if (host === 'auth.openai.com') return true;
      const params = new Set();
      u.searchParams.forEach((_value, key) => params.add(String(key || '').toLowerCase()));
      const has = (key) => params.has(key);

      // SAML browser POST/Redirect bindings and Shibboleth/ADFS endpoints.
      if ((has('samlrequest') || has('samlresponse')) && (has('relaystate') || /saml|shibboleth|adfs|sso/.test(path))) return true;
      if (/(?:^|\/)(?:shibboleth\.sso|saml2?|adfs\/ls)(?:\/|$)/i.test(path)
          && /(sso|acs|consume|post|redirect|login|auth|callback|\/ls)/i.test(path)) return true;

      // OAuth/OIDC authorization requests and their state-bound callbacks.
      if (has('client_id') && has('redirect_uri') && has('response_type')
          && /oauth|oidc|openid-connect|connect\/authorize|\/authorize(?:\/|$)|auth\/realms/.test(path)) return true;
      if (has('state') && (has('code') || has('id_token') || has('access_token') || has('error'))
          && /oauth|oidc|openid|callback|signin|login/.test(tail)) return true;

      // CAS (Apereo/Jasig) is the dominant university/enterprise SSO. Its /cas/
      // endpoints and service=/ticket= params are distinctive enough not to be a
      // generic redirect bypass, so recognize them on any host.
      if (/(?:^|\/)cas\/(?:login|logout|oidc|oauth2(?:\.0)?|saml(?:validate)?|idp)(?:\/|$)/i.test(path)) return true;
      if ((has('service') || has('ticket') || has('gateway') || has('renew')) && /(?:^|\/)cas(?:\/|$)/i.test(path)) return true;

      // Require federation paths or parameters as well as an identity-host prefix; login.* alone cannot authorize a
      // redirect.
      const identitySurface = /(^|[.-])(openathens|shibboleth|shib|sso|idp|identity|login|logon|signin|auth|accounts?|sts|adfs|cas|wayf|idpselect|fedauth)([.-]|$)/i.test(host)
        || /(?:^|\/)(?:openathens|shibboleth|adfs|cas|simplesaml|oidc)(?:\/|$)/i.test(path);
      return identitySurface && /auth|login|logon|signin|sso|saml|oauth|oidc|openid|federat|wayf|discovery|redirect|authorize|realms|connect|accountchooser|idp|ticket/.test(tail);
    } catch (_) {
      return false;
    }
  }

  function isLoginCompatibilityPage() {
    const host = regHost(location.hostname);
    const path = String(location.pathname || '').toLowerCase();
    // These are complex first-party applications and education/federation
    // surfaces. Leave their SDK-owned navigation primitives completely native.
    if (isGoogleAppSurface(host) || isUcasHost(host) || isEducationPortalHost(host)) return true;
    if (/^(accounts\.google\.com|accounts\.google\.co\.uk|oauth2\.googleapis\.com|apis\.google\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseinstallations\.googleapis\.com|firebaseappcheck\.googleapis\.com|clientservices\.googleapis\.com|login\.microsoftonline\.com|login\.live\.com|appleid\.apple\.com|appleid\.cdn-apple\.com|cdn\.auth0\.com|accounts\.spotify\.com|login\.spotify\.com|login5\.spotify\.com|challenges\.cloudflare\.com|turnstile\.cloudflare\.com)$/.test(host)) return true;
    if (/(^|\.)(okta\.com|oktacdn\.com|oktapreview\.com|okta-emea\.com|auth0\.com|onelogin\.com|duosecurity\.com|hcaptcha\.com|recaptcha\.net|amazoncognito\.com|pingidentity\.com|pingone\.com|pingone\.eu|pingone\.asia|pingone\.ca|forgerock\.io|forgerock\.com|jumpcloud\.com|miniorange\.com|b2clogin\.com|ciamlogin\.com|msauth\.net|msftauth\.net|workos\.com|frontegg\.com|descope\.com|stytch\.com|openathens\.net|shibboleth\.net)$/.test(host)) return true;
    if (host === 'github.com' && path.indexOf('/login/oauth') === 0) return true;
    if ((host === 'discord.com' || host === 'discordapp.com') && /^\/(api\/)?oauth2\//.test(path)) return true;
    if ((host === 'facebook.com' || host === 'www.facebook.com') && path.indexOf('/dialog/oauth') === 0) return true;
    if ((host === 'paypal.com' || host === 'www.paypal.com') && /\/(signin|checkout)\b/.test(path)) return true;
    if (host === 'shopify.com' || host.endsWith('.shopify.com')) return true;
    if (federationUrlShape(location.href)) return true;
    return false;
  }

  if (isLoginCompatibilityPage()) return;

  // One window.open hook owns all popup decisions. AdShield scriptlets register
  // URL matchers here instead of stacking more wrappers around the page API.
  const popupMatcherEntries = new Map();
  const CORE_MATCHER_PREFIX = 'core:';
  const popupMatcherApi = Object.freeze({
    version: 1,
    register(id, matcher) {
      id = String(id || '').slice(0, 160);
      // This API is necessarily visible in MAIN world. Never let page code
      // replace the built-in policy by claiming its reserved identifier.
      if (!id || id.indexOf(CORE_MATCHER_PREFIX) === 0 || typeof matcher !== 'function') return function () {};
      if (!popupMatcherEntries.has(id) && popupMatcherEntries.size >= 160) return function () {};
      popupMatcherEntries.set(id, matcher);
      return function unregisterMatcher() {
        if (popupMatcherEntries.get(id) === matcher) popupMatcherEntries.delete(id);
      };
    },
    unregister(id) {
      id = String(id || '').slice(0, 160);
      if (!id || id.indexOf(CORE_MATCHER_PREFIX) === 0) return false;
      return popupMatcherEntries.delete(id);
    },
    match(url, context) {
      const value = typeof url === 'string' ? url : String(url == null ? '' : url);
      for (const [id, matcher] of popupMatcherEntries) {
        try {
          const result = matcher(value, context || {});
          if (result) return { id, reason: typeof result === 'string' ? result : id };
        } catch (_) {
          // A malformed remote matcher must never break the native popup path.
        }
      }
      return null;
    },
  });
  try {
    Object.defineProperty(window, '__wardenOnePopupMatchers', {
      configurable: false,
      enumerable: false,
      writable: false,
      value: popupMatcherApi,
    });
  } catch (_) {}

  function hostOf(url) {
    try {
      const u = new URL(String(url || ''), location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return regHost(u.hostname);
    } catch (_) {
      return '';
    }
  }

  function baseDomain(host) {
    /* domain-utils.js is injected immediately before this script in the same MAIN
       world. Keeping the wrapper makes every existing navigation/storage caller use
       the shared private-suffix policy without retaining a second reducer here. */
    try { return registrableDomain(host); } catch (_) { return regHost(host); }
  }

  /* The worker's signed site can tighten the local PSL boundary. */
  function ownSite() {
    const site = cfg().frameSite;
    return typeof site === 'string' ? site : '';
  }

  function sameParty(a, b) {
    a = regHost(a);
    b = regHost(b);
    if (!a || !b) return false;
    /* Sites one company runs under unrelated domains, where its own button opens the other: Duck.ai
       opened from DuckDuckGo was blocked as a popup nobody pressed. Kept short and checked by hand. */
    const owner = (host) => [['duckduckgo.com', 'duck.ai']].findIndex((group) => group.some((d) => host === d || host.endsWith('.' + d)));
    if (owner(a) >= 0 && owner(a) === owner(b)) return true;
    const own = ownSite();
    if (own) {
      const aOwn = a === own || a.endsWith('.' + own);
      const bOwn = b === own || b.endsWith('.' + own);
      // A hint may withdraw trust, but the authoritative matcher must still agree.
      if (aOwn !== bOwn) return false;
    }
    return hostMatchesSite(a, b)
      || hostMatchesSite(b, a)
      || sameSiteDomain(a, b);
  }

  function decodedUrlishText(value) {
    let out = String(value || '');
    for (let i = 0; i < 3; i++) {
      try {
        const next = decodeURIComponent(out.replace(/\+/g, ' '));
        if (next === out) break;
        out = next;
      } catch (_) {
        break;
      }
    }
    return out;
  }

  function redirectWrapperPointsAt(sourceHref, targetHref) {
    try {
      const target = new URL(String(targetHref || ''), location.href);
      const targetHost = regHost(target.hostname);
      if (!targetHost || !/^https?:$/i.test(target.protocol)) return false;
      const source = new URL(String(sourceHref || ''), location.href);
      if (!/^https?:$/i.test(source.protocol)) return false;
      const keys = ['url', 'u', 'q', 'to', 'target', 'dest', 'destination', 'redirect', 'redirect_url', 'redirect_uri', 'go', 'link'];
      for (const key of keys) {
        const values = source.searchParams.getAll(key);
        for (let i = 0; i < values.length; i++) {
          const decoded = decodedUrlishText(values[i]);
          try {
            const nested = new URL(decoded, location.href);
            if (sameParty(nested.hostname, targetHost)) return true;
          } catch (_) {}
          if (decoded.toLowerCase().indexOf(targetHost) >= 0) return true;
        }
      }
      const haystack = decodedUrlishText((source.search || '') + ' ' + (source.hash || '')).toLowerCase();
      return haystack.indexOf(targetHost) >= 0;
    } catch (_) {
      return false;
    }
  }

  // Cross-site links may authorize their named host. Same-site links must name the pressed URL itself; ad auctions
  // routinely include the referring host.
  function popupCarriesPressedLink(rawTarget) {
    if (!pressedControlUrl) return false;
    if (redirectWrapperPointsAt(pressedControlUrl, rawTarget)) return true;
    if (!sameParty(pressedControlHost, location.hostname)) return redirectWrapperPointsAt(rawTarget, pressedControlUrl);
    try {
      const pressed = new URL(pressedControlUrl, location.href);
      const page = (pressed.host + pressed.pathname + pressed.search).toLowerCase().replace(/\/$/, '');
      if (page.length <= pressed.host.length + 1) return false;
      return decodedUrlishText(String(rawTarget || '')).toLowerCase().indexOf(page) >= 0;
    } catch (_) {
      return false;
    }
  }

  function sameSiteTarget(rawTarget) {
    const targetHost = hostOf(rawTarget);
    return !targetHost || sameParty(targetHost, location.hostname);
  }

  function blankPopupTarget(rawTarget) {
    const s = String(rawTarget == null ? '' : rawTarget).trim();
    return !s || /^about:(blank|srcdoc)(?:[?#]|$)/i.test(s);
  }

  // A named target can be a frame this document already has, which video sites use to switch providers. Attribute lookup
  // only, so odd names never become selectors.
  function existingNamedFrameTarget(rawName) {
    const name = String(rawName == null ? '' : rawName).trim();
    if (!name || /^_(?:blank|self|parent|top)$/i.test(name)) return false;
    for (const tag of ['iframe', 'frame']) {
      let frames;
      try { frames = document.getElementsByTagName(tag); } catch (_) { continue; }
      const max = Math.min((frames && frames.length) || 0, 200);
      for (let i = 0; i < max; i++) {
        const frame = frames[i];
        try {
          if (frame && frame.isConnected !== false
              && String((frame.getAttribute && frame.getAttribute('name')) || frame.name || '') === name) {
            return true;
          }
        } catch (_) {}
      }
    }
    return false;
  }

  function openerIsolationRequested(rawValue) {
    const features = String(rawValue || '');
    const token = /(?:^|[\s,])(noopener|noreferrer)(?:\s*=\s*([^\s,]*))?(?=$|[\s,])/ig;
    let match;
    while ((match = token.exec(features))) {
      const value = match[2];
      if (value == null || value === '' || !/^(?:0|false|no|off)$/i.test(value)) return true;
    }
    return false;
  }

  // Recognize forced browser-install affiliate funnels by preland/prelander paths or browser-sales hostnames; this does not
  // classify them as malware.
  function fakeInstallLander(host, raw) {
    let path = '';
    try { path = new URL(String(raw || ''), location.href).pathname.toLowerCase(); } catch (_) { path = ''; }
    if (/(?:^|\/)pre-?land(?:er|ing)?(?:\/|$)/.test(path)) return true;
    return /(?:^|[.-])(?:boost|speed|fast|turbo|update|install|get|download|secure|safe|best|new)[-_]?(?:you|your|my|the)?[-_]?browsers?(?:[.-]|$)/i
      .test(String(host || ''));
  }

  // Fake file pages that change address and brand; background.js explains and holds the same test.
  function fakeFileLander(rawTarget) {
    try {
      const target = new URL(String(rawTarget || ''), location.href);
      return /^https?:$/.test(target.protocol) && (/(?:^|\.)(?:whuw8g\.site|s5486y\.store|s9m1u1\.site|ascvedc\.info|vryuipkdes\.cfd|dadesdr\.sbs)\.*$/.test(target.hostname)
        || /^https?:\/\/[^/?]+\/(?:\?[0-9a-f]{7}=[0-9a-f]{8}&(?:data|tag)=|\?[A-Za-z0-9]{25,}=\d+&[A-Za-z0-9]{24}|[A-Za-z0-9]{8}(?::|%3a)C\d{1,2}(?::|%3a)eyJ)/i.test(target.href));
    } catch (_) { return false; }
  }

  function suspiciousRedirectTarget(rawTarget) {
    const targetHost = hostOf(rawTarget);
    if (!targetHost) return false;
    if (fakeFileLander(rawTarget)) return true;
    const raw = String(rawTarget || '');
    /* A bare public address is how throwaway ad and malware servers show up. This computer and the home
       network are not: an ad network cannot serve from them, and they are where local apps and routers live. */
    if (/^xn--/i.test(targetHost)
      || (/^\d{1,3}(\.\d{1,3}){3}$/.test(targetHost) && !/^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(targetHost))) return true;
    // Keep this a superset of the throwaway lists in background.js and content.min.js, so the outer shield never lags
    // behind. .zip and .mov look like file names.
    if (/\.(zip|mov|cfd|sbs|top|xyz|click|link|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol|mom|hair|tattoo|skin|beauty|makeup|bond|autos|boats|christmas)$/i.test(targetHost)) return true;
    if (/(^|\.)(popads|popcash|propellerads|adsterra|hilltopads|exoclick|juicyads|trafficjunky|mgid|revcontent|adcash|clickadu|ad-maven|admaven|onclickads|onclicka|popmyads|adnxs|popunder[a-z]*|bidvertiser|clickaine|adskeeper|galaksion|coinzilla|adexchangeprime|hookgate|adventurefeeds|tsyndicate|trafficstars)\.[a-z.]+$/i.test(targetHost)) return true;
    // Ad machines met on real pages; background.js and rules-download-landings.json name them too.
    if (/(^|\.)(?:analyytics\.com|analxytics\.com|cloudfroze\.com|tolvira\.one|405kk\.com|vaultlogic\.co\.in|pritronstallyse\.co\.in|duskishwinrace\.com|osetutrix\.cfd|farnuq73xy\.com|proadblocker\.pro|ardance\.org)$/i.test(targetHost)) return true;
    // Ad hops usually carry their destination percent-encoded, so test the decoded form as well.
    let decoded = raw;
    try { decoded = decodeURIComponent(raw); } catch (_) { decoded = raw; }
    // utm_campaign tags ordinary links everywhere; an ad hop names its campaign as a field of its own.
    if (/(adurl|popunder|onclickad|invoke[_-]?layer|(?<![a-z0-9_])campaign|aff_id|affiliate|clickid|utm_source=ad|doubleclick|adservice|taboola|outbrain)/i.test(raw + ' ' + decoded)) return true;
    if (fakeInstallLander(targetHost, raw)) return true;
    return false;
  }

  function freshGesture() {
    return Date.now() - lastGestureAt < gestureWindowMs();
  }

  function blankPopupAllowanceAvailable(requireAuthIntent) {
    if (!freshGesture() || lastGestureTainted || nonExplicitPopupSpent) return false;
    if (requireAuthIntent && !authIntentAllows() && !lastIntentStagedAuth) return false;
    return true;
  }

  function consumeBlankPopupAllowance(requireAuthIntent) {
    if (!blankPopupAllowanceAvailable(requireAuthIntent)) return false;
    nonExplicitPopupSpent = true;
    return true;
  }

  function explicitUrlFromElement(el) {
    if (!el || !el.closest) return '';
    const a = el.closest('a[href],area[href]');
    if (a) {
      const href = String(a.getAttribute('href') || '').trim();
      if (href && !/^(#|javascript:|void\()/i.test(href)) return a.href || href;
    }
    const submitter = el.closest('button,input');
    if (submitter) {
      const formaction = String(submitter.getAttribute('formaction') || '').trim();
      if (formaction) return submitter.formAction || formaction;
    }
    const form = el.closest('form[action]');
    if (form) {
      const action = String(form.getAttribute('action') || '').trim();
      if (action) return form.action || action;
    }
    return '';
  }

  function coordsOf(event) {
    if (!event) return null;
    if (typeof event.clientX === 'number' && (event.clientX !== 0 || event.clientY !== 0)) {
      return { x: event.clientX, y: event.clientY };
    }
    const t = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (t && typeof t.clientX === 'number') return { x: t.clientX, y: t.clientY };
    return null;
  }

  // Is this point inside a rendered player? Pointer gestures only. Uses the hit stack, then media rectangles; class names
  // are too broad to cancel a click on.
  function pointOnVideo(x, y) {
    try {
      if (typeof document.elementsFromPoint === 'function') {
        const stack = document.elementsFromPoint(x, y).slice(0, 16);
        for (const el of stack) {
          if (!el || !el.tagName) continue;
          if (/^(VIDEO|IFRAME|EMBED|OBJECT)$/.test(el.tagName)) return true;
          if (el.closest && el.closest('video,iframe,embed,object')) return true;
        }
      }
    } catch (_) {}
    const tags = ['video', 'iframe', 'embed', 'object'];
    for (let t = 0; t < tags.length; t++) {
      let els;
      try { els = document.getElementsByTagName(tags[t]); } catch (_) { continue; }
      const max = Math.min(els.length || 0, 12);
      for (let i = 0; i < max; i++) {
        let r;
        try { r = els[i].getBoundingClientRect(); } catch (_) { continue; }
        if (r && r.width > 80 && r.height > 60 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
      }
    }
    return false;
  }

  // Allow visible site-owned server/mirror controls to navigate player frames. Media controls, invisible overlays and
  // generic bait labels confer no such authorization.
  const SITE_CONTROL = 'button,[role="button"],[role="menuitem"],[role="menuitemradio"],[role="option"],[role="tab"],input[type="button"],input[type="submit"],[onclick],[data-link],[data-src],[data-server],[data-embed]';
  const PLAYER_LIBRARY_CONTROL = /(?:^|\s)(?:vjs-(?:play|big-play|progress|volume|mute|fullscreen|seek|playback-rate|subs-caps|captions|picture-in-picture|chromecast|remaining|current-time|duration|live|poster|tech|text-track|loading|control-bar)|jw-(?:icon|slider|display|controlbar|knob|rail)|plyr__(?:control|progress|volume|time|poster)|dplayer-(?:play|bar|volume|full|setting)|art-(?:control|progress))/;
  const MEDIA_ACTION = /\b(?:play|pause|replay|resume|seek|skip|rewind|forward|mute|unmute|volume|full\s*screen|fullscreen|caption|subtitles?|cc|settings?|quality|speed|playback|picture|pip|cast|airplay|theat(?:er|re)|close|dismiss|progress)\b/i;
  function siteControlOf(target) {
    try {
      const control = target && target.closest ? target.closest(SITE_CONTROL) : null;
      if (!control || (control.closest && control.closest('video,audio'))) return null;
      if (PLAYER_LIBRARY_CONTROL.test(typeof control.className === 'string' ? control.className : '')) return null;
      if (control.getAttribute && control.getAttribute('data-plyr') != null) return null;
      const label = [control.textContent, control.getAttribute('aria-label'), control.getAttribute('title'), control.getAttribute('value')]
        .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      if (!label || label.length > 80 || MEDIA_ACTION.test(label)) return null;
      if (BAIT_CONTROL.test(label) && label.split(' ').length <= 2) return null;
      const r = control.getBoundingClientRect();
      if (!r || r.width < 12 || r.height < 10) return null;
      let opacity = 1;
      for (let el = control, depth = 0; el && el.nodeType === 1 && depth < 10; el = el.parentElement, depth++) {
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return null;
        const own = Number(cs.opacity);
        if (own >= 0) opacity *= own;
      }
      return opacity >= 0.2 ? control : null;
    } catch (_) {
      return null;
    }
  }
  // The hosts a control names in its own markup (data-link, an inline onclick, a value):
  // a destination the reader can be said to have picked even when the page navigates
  // to it a moment later.
  function hostsNamedBy(control) {
    const hosts = new Set();
    try {
      for (let el = control, depth = 0; el && el.nodeType === 1 && depth < 3; el = el.parentElement, depth++) {
        const attrs = el.attributes || [];
        for (let i = 0; i < attrs.length && i < 40; i++) {
          const found = String(attrs[i].value || '').match(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/ig) || [];
          for (const url of found.slice(0, 5)) {
            const host = hostOf(url.indexOf('//') === 0 ? 'https:' + url : url);
            if (host) hosts.add(host);
          }
        }
      }
    } catch (_) {}
    return hosts;
  }
  function siteControlAllows(host) {
    const press = lastPressSiteControl;
    if (!press || Date.now() - press.at > PLAYER_FRAME_HIJACK_MS) return false;
    // Navigated from the control's own click, while it was still being dispatched.
    if (siteControlClickActive) return true;
    for (const named of press.hosts) if (sameParty(host, named)) return true;
    return false;
  }

  function downloadLinkIntent(anchor) {
    const label = String(anchor.textContent || '').slice(0, 120);
    const downloadWords = /\b(?:download|torrent|get file|mirror)\b/i;
    if (anchor.hasAttribute('download') || downloadWords.test(label)
        || downloadWords.test(String(anchor.value || anchor.getAttribute('value') || '').slice(0, 120))
        || downloadWords.test(String(anchor.getAttribute('aria-label') || '').slice(0, 120))
        || downloadWords.test(String(anchor.getAttribute('title') || '').slice(0, 120))) return true;
    try {
      const next = anchor.nextSibling;
      const filename = next && next.nodeType === 3 ? String(next.textContent || '').trim() : '';
      if (filename.length <= 255 && /^[^\r\n<>/\\\x00-\x1f]+\.(?:zip|rar|7z|tar|gz|bz2|xz|iso|torrent)$/i.test(filename)
          && new URL(label.trim()).href === new URL(anchor.href).href) return true;
    } catch (_) {}
    if (!/^\s*(?:click\s+here|here)\s*$/i.test(label)) return false;
    for (let node = anchor, depth = 0; node && depth < 4; node = node.parentElement, depth++) {
      if (/^(?:BODY|HTML|MAIN|ARTICLE)$/.test(node.tagName)) break;
      let previous = node.previousElementSibling;
      for (let seen = 0; previous && seen < 8; previous = previous.previousElementSibling, seen++) {
        const text = String(previous.textContent || '').trim();
        if (/^download\s+(?:links?|mirrors?)\s*:?$/i.test(text)) return true;
        if (/^H[1-6]$/.test(previous.tagName)) return false;
      }
    }
    return false;
  }

  const DOWNLOAD_BUTTON = 'button,input[type="button"],input[type="submit"],[role="button"]';
  const DOWNLOAD_DESTINATION_REVIEW_MS = 30000;
  function downloadButtonOf(target) {
    const control = target && target.closest ? target.closest(DOWNLOAD_BUTTON) : null;
    if (!control || control.form || (control.closest && control.closest('form')) || !downloadLinkIntent(control)) return null;
    return control;
  }

  function downloadControlUrl(control) {
    if (!control) return '';
    if (/^(?:A|AREA)$/.test(control.tagName)) {
      const raw = String(control.getAttribute('href') || '').trim();
      return raw && !/^(?:#|javascript:|data:)/i.test(raw) ? String(control.href || raw) : '';
    }
    let address = '';
    for (const name of ['data-url', 'data-href', 'data-link', 'data-download-url']) {
      const raw = control.getAttribute(name);
      if (raw == null || !String(raw).trim()) continue;
      if (String(raw).length > 2048 || /[\x00-\x20]/.test(String(raw).trim())) return '';
      let url;
      try { url = new URL(String(raw).trim(), location.href); } catch (_) { return ''; }
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return '';
      if (address && address !== url.href) return '';
      address = url.href;
    }
    return address;
  }

  function downloadControlVisible(control, event, keyboard) {
    if (!control || !control.isConnected || control.disabled) return false;
    const rect = control.getBoundingClientRect();
    if (rect.width < 16 || rect.height < 12) return false;
    if (!keyboard) {
      const point = coordsOf(event);
      if (!point || point.x < rect.left || point.x >= rect.right || point.y < rect.top || point.y >= rect.bottom) return false;
    }
    let opacity = 1;
    for (let node = control, depth = 0; node && node.nodeType === 1 && depth < 10; node = node.parentElement, depth++) {
      const style = getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none') return false;
      const own = Number(style.opacity);
      if (own >= 0) opacity *= own;
    }
    return opacity >= 0.2;
  }

  function markIntent(event) {
    if (event && event.isTrusted === false) return;
    // Plain typing keystrokes don't start navigations/popups — skip the expensive
    // closest()/text intent computation (innerText forced a layout reflow per keystroke).
    if (event && event.type === 'keydown') {
      const k = event.key;
      if (k !== 'Enter' && k !== ' ' && k !== 'Spacebar') return;
      // Keyboard activation is a new, untainted gesture with a fresh popup allowance.
      lastGestureTainted = false;
      nonExplicitPopupSpent = false;
      pressedControlAt = 0;
      if (TOP_FRAME && lastLinkPressBeaconUrl) {
        signal('link-press', { host: lastLinkPressBeaconHost, url: '' });
        lastLinkPressBeaconUrl = '';
      }
    }
    lastGestureAt = Date.now();
    const target = event && event.target && event.target.nodeType === 1 ? event.target : document.activeElement;
    const isPress = !!event && (event.type === 'pointerdown' || event.type === 'mousedown' || event.type === 'touchstart');
    if (isPress || (event && event.type === 'keydown')) {
      // A listener on the window sees a shadow host as the target; the path names what was pressed.
      let inner = target;
      try {
        const path = typeof event.composedPath === 'function' ? event.composedPath() : null;
        if (path && path[0] && path[0].nodeType === 1) inner = path[0];
      } catch (_) {}
      gestureTarget = inner;
      gestureTargetAt = Date.now();
    }
    const keyboard = !!event && event.type === 'keydown';
    const innerTarget = gestureTarget || target;
    const currentControl = innerTarget && innerTarget.closest
      ? innerTarget.closest('a[href],area[href]') || innerTarget.closest(DOWNLOAD_BUTTON) : null;
    /* Pointerdown and its compatibility mousedown are one press. Keep the destination captured before page handlers. */
    const duplicateMousePress = event && event.type === 'mousedown' && pointerSnapshotPending
      && pressedControl && currentControl === pressedControl
      && Date.now() - (pressedControlAt || (unresolvedDownloadPress && unresolvedDownloadPress.at) || 0) < 1500;
    if (event && event.type === 'pointerdown') pointerSnapshotPending = true;
    else if (keyboard || (event && event.type === 'mousedown')) pointerSnapshotPending = false;
    if ((isPress || keyboard) && !duplicateMousePress) {
      nonExplicitPopupSpent = false;
      const inner = gestureTarget || target;
      pressedControl = inner && inner.closest ? inner.closest('a[href],area[href]') || downloadButtonOf(inner) : null;
      pressedControlHost = '';
      pressedControlUrl = '';
      pressedControlAt = 0;
      recoverableDownloadPress = false;
      pressedDownloadOpened = false;
      unresolvedDownloadPress = null;
      if (pressedControl) {
        try {
          pressedControlUrl = downloadControlUrl(pressedControl);
          pressedControlHost = pressedControlUrl ? hostOf(pressedControlUrl) : '';
          const primary = (keyboard && (event.key === 'Enter' || !/^(?:A|AREA)$/.test(pressedControl.tagName)))
            || event.button === 0 || (event.type === 'touchstart' && event.touches && event.touches.length === 1);
          const plainPress = TOP_FRAME && primary
            && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
            && pressedControlUrl.length <= 2048;
          if (pressedControlUrl && pressedControlHost) {
            pressedControlAt = Date.now();
            const rawHref = String(pressedControl.getAttribute('href') || pressedControlUrl).trim();
            const targetName = String(pressedControl.target || '').toLowerCase();
            recoverableDownloadPress = plainPress && /^(?:|_blank|_self|_top|_parent)$/.test(targetName)
              && pressedControlUrl.split('#')[0] !== String(location.href).split('#')[0];
            if (recoverableDownloadPress) recoverableDownloadPress = downloadLinkIntent(pressedControl);
            const parsed = new URL(pressedControlUrl);
            let sameSiteLinkPress = plainPress && !!rawHref && /^https?:$/.test(parsed.protocol)
              && sameParty(pressedControlHost, location.hostname)
              && !/^(?:#|javascript:|data:)/i.test(rawHref)
              && !/(?:^|\/)(?:log(?:in|out)|sign(?:in|up)|register|oauth|sso|auth|account|checkout|pay|billing)(?:\/|$)/i.test(parsed.pathname)
              && !/\b(?:log[ -]?in|sign[ -]?in|sign[ -]?up|register|oauth|sso|account|checkout|pay|billing)\b/i.test(String(pressedControl.textContent || '').slice(0, 120));
            if (recoverableDownloadPress || sameSiteLinkPress) {
              if (parsed.username || parsed.password || !downloadControlVisible(pressedControl, event, keyboard)) {
                recoverableDownloadPress = false;
                sameSiteLinkPress = false;
              }
            }
            const beaconUrl = recoverableDownloadPress || sameSiteLinkPress ? pressedControlUrl : '';
            if (TOP_FRAME && (beaconUrl || lastLinkPressBeaconUrl) && popupEnabled()
                && (lastLinkPressBeaconHost !== pressedControlHost
                || lastLinkPressBeaconUrl !== beaconUrl
                || pressedControlAt - lastLinkPressBeaconAt > 200)) {
              /* The bridge and worker match the URL's exact hostname; pressedControlHost is the site, so a
                 www. or files. download link was dropped and could never be restored. */
              signal('link-press', { host: beaconUrl ? parsed.hostname.toLowerCase() : pressedControlHost, url: beaconUrl });
              lastLinkPressBeaconHost = pressedControlHost;
              lastLinkPressBeaconUrl = beaconUrl;
              lastLinkPressBeaconAt = pressedControlAt;
            }
          } else if (plainPress && downloadLinkIntent(pressedControl)
              && downloadControlVisible(pressedControl, event, keyboard)) {
            /* A countdown may replace the control; the validated press remains until superseded or expired. */
            unresolvedDownloadPress = { at: Date.now(), reviewed: false };
          }
        } catch (_) {}
      }
      if (TOP_FRAME && !pressedControlHost && lastLinkPressBeaconUrl) {
        signal('link-press', { host: lastLinkPressBeaconHost, url: '' });
        lastLinkPressBeaconUrl = '';
      }
    }
    const pt = coordsOf(event);
    if (pt) {
      let onPlayer = false;
      try { onPlayer = !!(target && target.closest && target.closest('video,audio')); } catch (_) {}
      lastGestureTainted = onPlayer || pointOnVideo(pt.x, pt.y);
    }
    const explicitUrl = recoverableDownloadPress && pressedControlAt && Date.now() - pressedControlAt < 1500
      ? pressedControlUrl : explicitUrlFromElement(target);
    intendedHost = explicitUrl ? hostOf(explicitUrl) : regHost(location.hostname);
    intentWasExplicit = !!(explicitUrl && intendedHost);
    if (isPress) {
      lastPressSiteControl = null;
      if (lastGestureTainted && !intentWasExplicit && playerDocument()) {
        const control = siteControlOf(target);
        if (control) lastPressSiteControl = { at: Date.now(), control, hosts: hostsNamedBy(control) };
        else lastPlayerPressAt = Date.now();
      }
    } else if (event && event.type === 'click' && lastPressSiteControl
        && Date.now() - lastPressSiteControl.at < 2000 && siteControlOf(target) === lastPressSiteControl.control) {
      // Only for the length of this click's dispatch: a page script that navigates later
      // from a timer is not the control's own handler.
      siteControlClickActive = true;
      try { woTimeout(() => { siteControlClickActive = false; }, 0); } catch (_) { siteControlClickActive = false; }
    }
    // Only when the click landed on a player and had no URL of its own. A real link around an iframe sets intentWasExplicit
    // and never raises this.
    if (frameTopRedirectEnabled()) {
      if (lastGestureTainted && !intentWasExplicit) signal('player-gesture');
      // Once an ad layer is disarmed, a press reaches the player and the page may open the same popunder, so that press
      // carries the beacon too.
      if (isPress && clickLayerConfirmed && lastGestureTainted && !intentWasExplicit
          && Date.now() - lastPopupOverlayBeacon > 500) {
        lastPopupOverlayBeacon = Date.now();
        signal('popup-overlay');
      }
      // Do not turn a harvested overlay click into cross-site authorization.
      // Controls naming their destination and explicit top-nav-authorized signals retain their own paths.
      /* A child player must report its own media click because that event never
         crosses the frame boundary. General gesture authorization remains top
         frame only so an unrelated advert frame cannot authorize a later jump. */
      if (TOP_FRAME) {
        const overlay = intentWasExplicit ? null : gestureOnOverlay(target);
        if (!overlay) signal('gesture');
        // Not on a media app, where the box under a click is the site's own player (MEDIA_APP_HOST).
        else if (!MEDIA_APP_HOST && !DISCORD_APP_HOST && confirmBaitOverlay(overlay)) {
          emit('warned_confirm_bait', {
            matched: String(lastIntentText || '').slice(0, 40),
            silent: true,
          });
        }
      }
    }
    lastIntentStructural = false;
    lastIntentStagedAuth = false;
    try {
      const controlSelector = 'a,button,input,[role="button"],[tabindex]';
      const el = target?.closest ? target.closest(controlSelector) : target;
      if (TOP_FRAME) {
        const inner = event?.composedPath?.()?.[0];
        lastIntentStagedAuth = stagedAuthButton(inner && inner !== target ? inner.closest?.(controlSelector) : el);
      }
      lastIntentText = [
        el && (el.textContent || ''),
        el && el.getAttribute && el.getAttribute('aria-label'),
        el && el.getAttribute && el.getAttribute('title'),
        el && el.getAttribute && el.getAttribute('value'),
        el && el.id,
        el && typeof el.className === 'string' ? el.className : '',
      ].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 240);
      // Covers icon-only login controls: inside a form with a password field, or a provider button recognizable from its
      // own attributes. Never the destination URL.
      const form = el && el.closest ? el.closest('form') : null;
      if (form && form.querySelector('input[type="password"]')) {
        lastIntentStructural = true;
      } else {
        const hint = [
          el && typeof el.className === 'string' ? el.className : '',
          el && el.getAttribute && el.getAttribute('data-provider'),
          el && el.getAttribute && el.getAttribute('data-testid'),
          el && el.getAttribute && el.getAttribute('data-a-target'),
        ].filter(Boolean).join(' ').toLowerCase();
        lastIntentStructural = /(oauth|openid|\bsso\b|saml|federat|\bidp\b|(?:sign|log)[ -]?in|social-?login|\bauth\b)/.test(hint)
          && /(google|microsoft|azure|apple|github|gitlab|facebook|okta|auth0|onelogin|ping|shibboleth|\bcas\b|saml|oidc|\bsso\b)/.test(hint);
      }
    } catch (_) {
      lastIntentText = '';
      lastIntentStructural = false;
      lastIntentStagedAuth = false;
    }
  }

  function stagedAuthButton(el) {
    if (!el?.getAttribute || (el.tagName !== 'BUTTON' && el.getAttribute('role') !== 'button')) return false;
    const labels = [el.getAttribute('aria-label'), el.textContent, el.getAttribute('title')]
      .map((value) => String(value || '').trim().replace(/\s+/g, ' ')).filter(Boolean);
    const provider = String(el.getAttribute('data-provider') || '').toLowerCase();
    if (!labels.length) return /^(?:google|apple|microsoft|github|facebook|discord)$/.test(provider);
    return labels.some((label) =>
      /^(?:continue with|continuar con|iniciar sesión con|se connecter avec|continuer avec) (?:Google|Apple|Microsoft|GitHub|Facebook|Discord)$/iu.test(label)
      || /^mit (?:Google|Apple|Microsoft|GitHub|Facebook|Discord) anmelden$/iu.test(label)
      || /^(?:Google|Apple|Microsoft|GitHub|Facebook|Discord)\s*で(?:ログイン|続行)$/iu.test(label));
  }

  // Did the user press a login or checkout control? Uses its own text or structure, never the target URL, since ad URLs
  // contain words like "continue".
  function intentTextAllows() {
    return lastIntentStructural
      || /\b(log[ -]?in|sign[ -]?in|sign[ -]?up|register|oauth|sso|account|verify|verification|checkout|pay|payment|billing|subscribe|donate|authorize|continue)\b/i.test(lastIntentText);
  }

  function authIntentAllows() {
    return lastIntentStructural
      || /\b(log[ -]?in|sign[ -]?in|sign[ -]?up|register|oauth|sso|account|verify|verification|checkout|pay|payment|billing|authorize)\b/i.test(lastIntentText);
  }

  function navigationTargetAllowed(rawTarget) {
    const targetHost = hostOf(rawTarget);
    if (!targetHost) return true;
    if (sameParty(targetHost, location.hostname)) return true;
    // Distinctive SAML/OIDC/CAS plumbing may redirect without an immediately
    // visible click. A brand-like hostname alone is not enough for that bypass.
    if (federationUrlShape(rawTarget)) return true;
    if (!freshGesture()) return false;
    if (isTrustedHost(targetHost)) return true;
    if (lastGestureTainted) return false;
    if (intentWasExplicit && intendedHost && sameParty(targetHost, intendedHost)) return true;
    if (suspiciousRedirectTarget(rawTarget)) return false;
    // Same-tab redirects (and cross-window form posts): a gesture on a plain
    // element is NOT enough -- the control must clearly read as login/checkout.
    return !intentWasExplicit && !pageHostile() && intentTextAllows();
  }

  function unresolvedDownloadNeedsReview(rawTarget) {
    const press = unresolvedDownloadPress;
    if (!press || Date.now() - press.at > DOWNLOAD_DESTINATION_REVIEW_MS
        || !downloadPageNeedsReview || !popupEnabled() || !frameTopRedirectEnabled() || authIntentAllows()) return false;
    let target;
    try { target = new URL(String(rawTarget || ''), location.href); } catch (_) { return false; }
    if (!/^https?:$/.test(target.protocol)) return false;
    const host = hostOf(target.href);
    return !!host && !sameParty(host, location.hostname)
      && !federationUrlShape(target.href) && !suspiciousRedirectTarget(target.href) && !popupAuctionPayload(target.href);
  }

  function requestUnresolvedDownloadReview(rawTarget) {
    if (redirectChainStopApplies()) return false;
    if (!unresolvedDownloadNeedsReview(rawTarget)) return false;
    const target = new URL(String(rawTarget), location.href);
    if (target.href.length > 2048 || target.username || target.password) {
      markHostile();
      emit('blocked_gestureless_nav', {
        kind: 'download-destination-invalid',
        matched: target.hostname,
        why: 'This hidden download destination could not be reviewed and was blocked without opening it.',
        silent: true,
      });
      return true;
    }
    if (unresolvedDownloadPress.reviewed) return true;
    unresolvedDownloadPress.reviewed = true;
    emit('blocked_gestureless_nav', {
      kind: 'download-destination',
      url: target.href,
      matched: hostOf(rawTarget),
      why: 'An earlier popup or redirect was blocked on this page. This button\'s destination is not verified.',
      silent: false,
    });
    return true;
  }

  // SEC-15: sign interstitial destination, reason, kind and monotonic sequence under the bridge key.
  // A token-only event must not create a branded Continue page. With no key, withhold the offer;
  // silent blocks do not request an interstitial.
  let interstitialSeq = 0;
  function signInterstitial(detail) {
    if (!woKey || !detail || detail.silent === true || !detail.url || detail.why === 'no recent user gesture') return detail;
    interstitialSeq += 1;
    return Object.assign({}, detail, {
      seq: interstitialSeq,
      mac: __woAuth.hmac(woKey, 'redirect-warning\n' + interstitialSeq + '\n' + String(detail.url) + '\n' + String(detail.why || '') + '\n' + String(detail.kind || '')),
    });
  }

  let hardenerEventSeq = 0;
  function emit(type, detail) {
    const payload = { type, detail: detail || {}, at: Date.now() };
    if (!token) {
      queuedEvents.push(payload);
      if (queuedEvents.length > 8) queuedEvents.shift();
      return;
    }
    // Signed here, at dispatch, so an event queued before the handshake is signed when it goes out.
    if (type === 'blocked_gestureless_nav') payload.detail = signInterstitial(payload.detail);
    /* And the event itself, as the 'hardener' sender (bridge.js eventSigned): the token routes it,
       the signature is what makes the bridge and the engine believe it. */
    const signedEvent = Object.assign({ token }, payload);
    if (woKey) {
      hardenerEventSeq += 1;
      signedEvent.src = 'hardener';
      signedEvent.eseq = hardenerEventSeq;
      signedEvent.emac = __woAuth.hmac(woKey, __woAuth.eventText('hardener', hardenerEventSeq, type, payload.detail));
    }
    try {
      document.dispatchEvent(new CustomEvent('wo-event', { detail: signedEvent }));
    } catch (_) {}
  }

  function flushEvents() {
    if (!token || !queuedEvents.length) return;
    const events = queuedEvents.slice();
    queuedEvents = [];
    events.forEach((event) => emit(event.type, event.detail));
  }

  function blockNavigation(rawTarget, kind) {
    // SEC-13: every allowed top-driven navigation must publish authorization bound to its destination host, so a decoy
    // cannot authorize another host.
    if (!navigationEnabled()) {
      if (!sameSiteTarget(rawTarget)) signal('top-nav-authorized', { host: hostOf(rawTarget) });
      return false;
    }
    if (sameSiteTarget(rawTarget)) return false;
    if (requestUnresolvedDownloadReview(rawTarget)) return true;
    if (navigationTargetAllowed(rawTarget)) {
      signal('top-nav-authorized', { host: hostOf(rawTarget) });
      return false;
    }
    markHostile();
    const targetHost = hostOf(rawTarget);
    const gestured = freshGesture();
    const sameTabKind = kind === 'assign' || kind === 'replace' || kind === 'href';
    // Silent = the user keeps the page they were on. The interstitial (raised
    // by the bridge when silent is false) is reserved for ambiguous same-tab
    // cases where "Continue" might genuinely be wanted.
    const silent = !gestured || !sameTabKind || lastGestureTainted || suspiciousRedirectTarget(rawTarget);
    emit('blocked_gestureless_nav', {
      kind,
      url: String(rawTarget || '').slice(0, 2048),
      matched: targetHost,
      why: gestured
        ? (intentWasExplicit ? 'click did not target this site' : 'forced redirect after a click')
        : 'no recent user gesture',
      silent,
    });
    return true;
  }

  // A cross-site popup needs a press on a control, not plain page content. Unreadable or closed custom controls fail open.
  const GESTURE_CONTROL = 'a[href],area[href],button,input,select,textarea,label,summary,option,'
    + 'iframe,video,audio,canvas,embed,object,[onclick],[contenteditable],[tabindex]:not([tabindex="-1"]),'
    + '[role="button"],[role="link"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],'
    + '[role="option"],[role="tab"],[role="switch"],[role="checkbox"],[role="radio"],[role="treeitem"],'
    + '[role="gridcell"],[role="combobox"],[role="slider"]';
  function gestureOnPageBackground() {
    const el = gestureTarget;
    if (!el || Date.now() - gestureTargetAt > gestureWindowMs()) return false;
    try {
      if (el.nodeType !== 1 || el.isConnected !== true || el.closest(GESTURE_CONTROL)) return false;
      for (let node = el, depth = 0; node && node.nodeType === 1 && depth < 4; node = node.parentElement, depth++) {
        if (String(node.tagName || '').indexOf('-') >= 0) return false;
      }
      // cursor is inherited, so a clickable card drawn as one answers for its children.
      const cs = getComputedStyle(el);
      const cursor = String(cs.cursor || '');
      if (/^(?:auto|text|vertical-text)$/.test(cursor)) return true;
      // An app's own controls are often drawn with the default arrow on purpose -- and then
      // their text is made unselectable, which a page's own text is not. So the arrow over
      // selectable text is plain page; over unselectable text it may be a control, and is left.
      if (cursor !== 'default') return false;
      const select = String(cs.userSelect || cs.webkitUserSelect || '');
      return select !== 'none';
    } catch (_) {
      return false;
    }
  }

  // The ad auction the worker closes once its tab exists (popupAuctionPayload in background.js,
  // kept identical by tools/test-anti-redirect.js T44c): a long query of many rotating
  // fields carrying one opaque payload. Refused here, the tab never flashes open.
  function popupAuctionPayload(rawTarget) {
    let target;
    try { target = new URL(String(rawTarget || ''), location.href); } catch (_) { return false; }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return false;
    if (target.search.length < 1500 || federationUrlShape(target.href)) return false;
    let fields = 0;
    let opaquePayload = false;
    for (const [, value] of target.searchParams) {
      fields += 1;
      if (value.length >= 150) opaquePayload = true;
      if (fields >= 25 && opaquePayload) return true;
    }
    return false;
  }

  /* Google's sign in popup on other sites, drawn by the browser when a page asks for it by itself. The page gets the
     answer Chrome gives when nobody is signed in. Nothing is wrapped until the switch is on, so passkeys never pass
     through here otherwise, and pressing a sign in control lets the popup show. */
  const hideGooglePrompt = (() => {
    const SIGN_IN = /\b(?:google|sign ?in|log ?in|sign ?up|register|join|account|continue|anmelden|connexion|iniciar|accedi|entrar)\b/i;
    let wanted = 0;
    let installed = false;
    const on = () => configReady() && masterEnabled() && cfg().hideGooglePrompt === true;
    const byItself = (options) => {
      const identity = options && options.identity;
      if (!identity || options.mediation === 'silent') return false;
      if (/^(?:active|button)$/.test(String(identity.mode || options.mode || ''))) return false;
      const providers = Array.from(identity.providers || []);
      return providers.length > 0 && providers.every((one) => new URL(one.configURL, location.href).hostname === 'accounts.google.com');
    };
    return () => {
      if (installed || !on() || typeof CredentialsContainer !== 'function') return;
      const original = CredentialsContainer.prototype.get;
      if (typeof original !== 'function') return;
      installed = true;
      woOn(document, 'click', (event) => {
        const control = event.isTrusted && event.target && event.target.closest ? event.target.closest('button,a,[role="button"],input') : null;
        if (control && SIGN_IN.test(String(control.getAttribute('aria-label') || control.textContent || control.value || '').slice(0, 120))) wanted = Date.now();
      }, true);
      let told = false;
      const wrapped = { get(...args) {
        let hide = false;
        try { hide = on() && Date.now() - wanted > 10000 && byItself(args[0]); } catch (_) {}
        if (!hide) return Reflect.apply(original, this, args);
        if (!told) { told = true; emit('blocked_google_prompt', {}); }
        return new Promise((_resolve, reject) => { woTimeout(() => reject(new DOMException('Error retrieving a token.', 'NetworkError')), 600); });
      } }.get;
      try { CredentialsContainer.prototype.get = wrapped; } catch (_) {}
    };
  })();

  /* A press in Google's sign in button frame focuses that frame and activates this page, with no click here. Only that
     press may open Google's sign in window, or its account picker, for the same client and this page's origin. */
  const pressedGoogleSignInPopup = (() => {
    const refuse = () => false;
    if (!TOP_FRAME) return refuse;
    try {
      const activation = navigator.userActivation;
      const isActive = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(activation), 'isActive').get.bind(activation);
      const activeElementOf = Function.call.bind(Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement').get);
      const frameSrc = Function.call.bind(Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src').get);
      const nativeGetter = (owner, name) => {
        const desc = owner && Object.getOwnPropertyDescriptor(owner.prototype, name);
        return desc && typeof desc.get === 'function' ? Function.call.bind(desc.get) : null;
      };
      const shadowRootOf = nativeGetter(typeof Element === 'function' && Element, 'shadowRoot');
      const shadowActiveOf = nativeGetter(typeof ShadowRoot === 'function' && ShadowRoot, 'activeElement');
      const matchGoogleButton = RegExp.prototype.exec.bind(/^https:\/\/accounts\.google\.com\/gsi\/button\?/);
      const matchGoogleSignIn = RegExp.prototype.exec.bind(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
      const matchGooglePicker = RegExp.prototype.exec.bind(/^https:\/\/accounts\.google\.com\/gsi\/select\?/);
      const matchClientId = RegExp.prototype.exec.bind(/^[a-z0-9-]+\.apps\.googleusercontent\.com$/);
      const NativeURL = URL;
      const searchParams = Function.call.bind(Object.getOwnPropertyDescriptor(URL.prototype, 'searchParams').get);
      const getAll = Function.call.bind(URLSearchParams.prototype.getAll);
      const origin = location.origin;
      const singleParam = (params, name) => {
        const values = getAll(params, name);
        return values.length === 1 ? values[0] : '';
      };
      const focusedGoogleButtonClient = () => {
        try {
          let el = activeElementOf(document);
          for (let depth = 0; el && shadowRootOf && shadowActiveOf && depth < 8; depth++) {
            const root = shadowRootOf(el);
            const inner = root ? shadowActiveOf(root) : null;
            if (!inner) break;
            el = inner;
          }
          const src = el ? frameSrc(el) : '';
          return matchGoogleButton(src) ? singleParam(searchParams(new NativeURL(src)), 'client_id') : '';
        } catch (_) { return ''; }
      };
      return (rawTarget) => {
        const signIn = !!matchGoogleSignIn(rawTarget);
        if ((!signIn && !matchGooglePicker(rawTarget)) || !isActive()) return false;
        const params = searchParams(new NativeURL(rawTarget));
        const client = singleParam(params, 'client_id');
        if (singleParam(params, 'origin') !== origin || !matchClientId(client) || focusedGoogleButtonClient() !== client) return false;
        if (!signIn) return singleParam(params, 'ux_mode') === 'popup' && getAll(params, 'login_uri').length === 0;
        return singleParam(params, 'gsiwebsdk') === 'gis_attributes' && singleParam(params, 'redirect_uri') === 'gis_transform'
          && singleParam(params, 'response_mode') === 'form_post';
      };
    } catch (_) { return refuse; }
  })();

  function corePopupPolicy(rawTarget, context) {
    if (redirectChainStopApplies() && !(context && context.nativeAnchor && context.trustedActivation)) return 'stopped redirect chain';
    if (!popupPolicyApplies()) return false;
    if (blankPopupTarget(rawTarget)) {
      // Real OAuth/SSO SDKs reserve a blank WindowProxy synchronously from a
      // recognizable auth/payment control. A generic click gets an inert handle
      // instead, so it cannot be navigated to an ad after this hook returns.
      return blankPopupAllowanceAvailable(true) ? false : 'non-auth staged blank popup';
    }
    const targetHost = hostOf(rawTarget);
    if (!freshGesture() && !(context && context.pressedLinkReplay === true)) {
      return context && context.directWindowOpen && pressedGoogleSignInPopup(rawTarget) ? false : 'no recent user gesture';
    }
    if (!targetHost || sameParty(targetHost, location.hostname)) return false;
    if (unresolvedDownloadNeedsReview(rawTarget)) return 'unverified download destination after a blocked redirect';
    if (suspiciousRedirectTarget(rawTarget)) return 'confirmed suspicious popup target';
    if (strictPopupPolicyApplies() && popupAuctionPayload(rawTarget)) return 'ad-auction popup';
    if (intentWasExplicit && intendedHost && sameParty(targetHost, intendedHost)) return false;
    if ((isTrustedHost(targetHost) || federationUrlShape(rawTarget)) && authIntentAllows()) return false;
    // The press can start on a real link before a page swaps the click target.
    // Its named destination still limits what popup this gesture may open.
    if (pressedControlAt && Date.now() - pressedControlAt < 1500 && pressedControlHost
        && !sameParty(targetHost, pressedControlHost) && !authIntentAllows()
        && !popupCarriesPressedLink(rawTarget)) {
      return 'popup did not match the link pressed';
    }
    if (strictPopupPolicyApplies()) {
      if (lastGestureTainted && !authIntentAllows()) return 'popup triggered by a player/media click';
      // Ad-supported embeds often attach a popup to an otherwise legitimate
      // server/play control.  The popup must be blocked without treating that
      // control as permission to open an unrelated site.
      if (playerDocument() && !authIntentAllows()) return 'cross-site popup triggered by a player page';
      if (pageHostile() && !authIntentAllows()) return 'popup retry after a blocked hijack';
      if (gestureOnPageBackground() && !authIntentAllows()) return 'a click on an empty part of the page tried to open another site';
    }
    if (!intentWasExplicit) {
      if (nonExplicitPopupSpent) return 'more than one popup from one gesture';
    }
    return false;
  }

  // Install the protected core entry directly. Public register/unregister calls
  // cannot replace it, even when the guarded page is actively adversarial.
  popupMatcherEntries.set('core:popup-policy', corePopupPolicy);

  function popupBlockMatch(rawTarget, directWindowOpen = false) {
    if (!masterEnabled() && !popupPolicyApplies()) return null;
    const match = popupMatcherApi.match(rawTarget, {
      topFrame: TOP_FRAME,
      directWindowOpen: directWindowOpen && typeof rawTarget === 'string',
      freshGesture: freshGesture(),
      strict: strictPopupEnabled(),
      playerGesture: lastGestureTainted,
      explicitIntent: intentWasExplicit,
      intendedHost,
      authIntent: authIntentAllows(),
    });
    if (match) return match;

    // Registry matching is public and therefore deliberately side-effect-free.
    // Spend the single-use allowance only when our own window.open hook is
    // actually about to hand a real popup through to the native implementation.
    if (popupPolicyApplies()) {
      if (blankPopupTarget(rawTarget)) {
        consumeBlankPopupAllowance(true);
      } else {
        const targetHost = hostOf(rawTarget);
        if (targetHost && !sameParty(targetHost, location.hostname) && !intentWasExplicit) {
          nonExplicitPopupSpent = true;
        }
      }
    }
    return null;
  }

  /* A refused popup elsewhere, right after a press on a visible download link, means the page took the
     reader's click. Any matcher counts, and the click guard too: the worker reopens only the signed link
     that was pressed, so a forged refusal cannot open anything else. */
  /* The link the reader pressed, opened with the click's own permission. Never the href as it reads now:
     a page that swapped it between press and click must not get a tab out of this. */
  function openPressedDownloadHere() {
    if (!recoverableDownloadPress || !pressedControlUrl || !nativeWindowOpen
        || !pressedControlAt || Date.now() - pressedControlAt > 1500 || !pressedControl || !pressedControl.isConnected) return false;
    try {
      const parsed = new URL(pressedControlUrl);
      if (!/^https?:$/.test(parsed.protocol)) return false;
      if (pressedDownloadOpened) return true;
      const opened = nativeWindowOpen.call(window, parsed.href, '_blank');
      if (!opened) return false;
      pressedDownloadOpened = true;
      try { opened.opener = null; } catch (_) {}
      return true;
    } catch (_) {
      return false;
    }
  }

  function noteHijackedDownload(popupHost) {
    if (recoverableDownloadPress && pressedControlHost && popupHost && !sameParty(popupHost, pressedControlHost)
        && pressedControlAt && Date.now() - pressedControlAt < 1500 && pressedControl && pressedControl.isConnected) {
      signal('download-hijack');
    }
  }

  function noteBlockedPopup(rawTarget, match) {
    requestUnresolvedDownloadReview(rawTarget);
    markHostile();
    const popupHost = hostOf(rawTarget);
    if (match) noteHijackedDownload(popupHost);
    emit('blocked_popup', {
      kind: 'open',
      url: String(rawTarget || '').slice(0, 2048),
      matched: popupHost,
      why: (match && match.reason) || 'popup policy',
      matcher: match && match.id,
      silent: true,
    });
  }

  function inertWindowFacade(temporarilyOpen) {
    const openedAt = Date.now();
    let explicitlyClosed = !temporarilyOpen;
    const documentFacade = {
      body: null,
      documentElement: null,
      open() { return this; },
      close() {},
      write() {},
      writeln() {},
    };
    const locationFacade = {
      assign() {},
      replace() {},
      reload() {},
      toString() { return 'about:blank'; },
    };
    try {
      Object.defineProperty(locationFacade, 'href', {
        configurable: false,
        enumerable: true,
        get() { return 'about:blank'; },
        set(_value) {},
      });
    } catch (_) {}
    const facade = {
      opener: null,
      length: 0,
      location: locationFacade,
      document: documentFacade,
      close() { explicitlyClosed = true; },
      focus() {},
      blur() {},
      postMessage() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() { return false; },
    };
    try {
      Object.defineProperty(facade, 'location', {
        configurable: false,
        enumerable: true,
        get() { return locationFacade; },
        set(_value) {},
      });
    } catch (_) {}
    try {
      Object.defineProperty(facade, 'closed', {
        configurable: false,
        enumerable: true,
        // A short-lived open-looking handle prevents ad-gated players from
        // aborting on `!popup || popup.closed`.  It never owns a real browsing
        // context and every navigation/document method above remains inert.
        get() { return explicitlyClosed || (temporarilyOpen && Date.now() - openedAt > 1500); },
      });
    } catch (_) {
      facade.closed = !temporarilyOpen;
    }
    facade.window = facade;
    facade.self = facade;
    facade.top = facade;
    facade.parent = facade;
    facade.frames = facade;
    try { Object.defineProperty(facade, Symbol.toStringTag, { value: 'Window' }); } catch (_) {}
    return facade;
  }

  function popupAnchorOwnsPlayer(anchor) {
    try {
      return !!(anchor && anchor.querySelector && anchor.querySelector('video,audio,iframe,embed,object'));
    } catch (_) {
      return false;
    }
  }

  // Return the outermost nearly invisible full-frame link layer, or null.
  // Multiply ancestor opacity: a link’s own opacity can be 1 inside an invisible overlay.
  function transparentClickLayer(start) {
    try {
      const vw = Math.max(1, window.innerWidth || 1);
      const vh = Math.max(1, window.innerHeight || 1);
      let layer = null;
      let opacity = 1;
      for (let el = start, depth = 0; el && el.nodeType === 1 && depth < 12; el = el.parentElement, depth++) {
        const cs = getComputedStyle(el);
        const own = Number(cs && cs.opacity);
        if (own >= 0) opacity *= own;
        if (el === document.body || el === document.documentElement) continue;
        if (depth > 6 || (cs.position !== 'fixed' && cs.position !== 'absolute')) continue;
        const r = el.getBoundingClientRect();
        if (!r || !(r.width > 0) || !(r.height > 0)) continue;
        const cover = (Math.min(r.width, vw) * Math.min(r.height, vh)) / (vw * vh);
        if (cover >= 0.6) layer = el;
      }
      if (!layer || opacity >= 0.05 || popupAnchorOwnsPlayer(layer)) return null;
      return layer;
    } catch (_) {
      return null;
    }
  }

  // Make hijack layers click-through without removing them and triggering reconstruction.
  // Watch style/class changes to reapply the guard, but stop fighting tight loops and leave
  // those to the press-time checks. Report each layer only once.
  const reportedClickLayers = new WeakSet();
  const neutralizedTraps = new WeakMap();
  const NativeMutationObserver = typeof MutationObserver === 'function' ? MutationObserver : null;
  const TRAP_FIGHT_WINDOW_MS = 1000;
  const TRAP_FIGHT_LIMIT = 20;
  let clickLayerReports = 0;
  // Set once this document has carried a confirmed layer. The press beacon in
  // markIntent relies on it; confirming one also sets playerAdEvidence.
  let clickLayerConfirmed = false;

  function trapStillNeutral(node, entry) {
    for (const el of [node].concat(entry.links)) {
      try {
        if (el.style.getPropertyValue('pointer-events') !== 'none'
            || el.style.getPropertyPriority('pointer-events') !== 'important') return false;
      } catch (_) {
        return false;
      }
    }
    return true;
  }

  function applyNeutral(node, entry) {
    for (const el of [node].concat(entry.links)) {
      try {
        el.style.setProperty('pointer-events', 'none', 'important');
        el.setAttribute('data-wardenone-blocked-popup-overlay', 'true');
      } catch (_) {}
    }
  }

  // A shell judged on being empty gets its presses back the moment it is not: an
  // app that mounts into a full-screen root must not be left click-through.
  function releaseTrap(node, entry) {
    try { if (entry.watch) entry.watch.disconnect(); } catch (_) {}
    neutralizedTraps.delete(node);
    try {
      if (entry.before) node.style.setProperty('pointer-events', entry.before);
      else node.style.removeProperty('pointer-events');
      node.removeAttribute('data-wardenone-blocked-popup-overlay');
    } catch (_) {}
  }

  function watchTrap(node, entry) {
    if (!NativeMutationObserver || entry.watch) return;
    try {
      const watch = new NativeMutationObserver(() => {
        if (woAbort.signal.aborted || node.isConnected === false) {
          watch.disconnect();
          entry.watch = null;
          return;
        }
        if (entry.kind === 'shell' && !emptyFullScreenShell(node)) { releaseTrap(node, entry); return; }
        if (trapStillNeutral(node, entry)) return;
        const now = Date.now();
        if (now - entry.fightStart > TRAP_FIGHT_WINDOW_MS) { entry.fightStart = now; entry.fights = 0; }
        if (++entry.fights > TRAP_FIGHT_LIMIT) {
          watch.disconnect();
          entry.watch = null;
          return;
        }
        applyNeutral(node, entry);
      });
      watch.observe(node, entry.kind === 'shell'
        ? { attributes: true, attributeFilter: ['style', 'class'], subtree: true, childList: true, characterData: true }
        : { attributes: true, attributeFilter: ['style', 'class'], subtree: true });
      entry.watch = watch;
    } catch (_) {}
  }

  // kind: 'layer' (a transparent cover holding an ad link), 'trap' (an empty box
  // that needed evidence) or 'shell' (an empty full-screen box, judged on shape).
  function neutralizeTrap(node, links, kind) {
    let entry = neutralizedTraps.get(node);
    if (!entry) {
      let before = '';
      try { before = node.style.getPropertyValue('pointer-events'); } catch (_) {}
      entry = { kind, links: [], before, watch: null, fightStart: 0, fights: 0 };
      neutralizedTraps.set(node, entry);
    }
    for (const link of links || []) if (link && entry.links.indexOf(link) < 0) entry.links.push(link);
    if (!trapStillNeutral(node, entry)) applyNeutral(node, entry);
    watchTrap(node, entry);
    return entry;
  }

  function disarmClickLayer(layer, link, quiet) {
    if (!layer) return false;
    neutralizeTrap(layer, link ? [link] : [], 'layer');
    clickLayerConfirmed = true;
    notePlayerAdEvidence();
    // Monetag re-arms its layer after each click; one page should not fill the
    // history with the same layer coming back. A quiet call was already recorded
    // by the click guard that made it, so it counts as reported too.
    if (reportedClickLayers.has(layer)) return true;
    reportedClickLayers.add(layer);
    if (!quiet && clickLayerReports < 3) {
      clickLayerReports += 1;
      let raw = '';
      try { raw = String((link && (link.href || link.getAttribute('href'))) || ''); } catch (_) {}
      emit('blocked_popup', {
        kind: 'click-layer',
        url: raw.slice(0, 2048),
        matched: hostOf(raw),
        why: 'an invisible advertising link covered the video player',
        silent: true,
      });
    }
    return true;
  }

  // Empty transparent player overlays are ambiguous. Disarm them only after this document has attempted to hijack a player
  // press.
  function emptyClickTrap(el) {
    try {
      if (!el || el.nodeType !== 1 || !/^(?:DIV|SPAN|INS|SECTION)$/.test(el.tagName)) return false;
      if ((el.children && el.children.length) || String(el.textContent || '').trim()) return false;
      if (String((el.getAttribute && el.getAttribute('class')) || '').trim()) return false;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || !(Number(cs.zIndex) >= 10000)) return false;
      const painted = String(cs.backgroundImage || 'none') !== 'none'
        || !/^(?:transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i.test(String(cs.backgroundColor || 'transparent').trim());
      return !painted || Number(cs.opacity) < 0.05;
    } catch (_) {
      return false;
    }
  }

  // Disarm empty, unpainted full-viewport shells above a player at very high z-index.
  // They can intercept every press even when their advert never loads.
  const SHELL_VISIBLE = 'img,picture,svg,canvas,video,audio,iframe,embed,object,input,button,select,textarea,a[href],[contenteditable]';
  function plausibleShell(node) {
    try {
      return /^(?:DIV|SPAN|SECTION|INS|ASIDE)$/.test(node.tagName)
        && node.getElementsByTagName('*').length <= 40 && !node.querySelector(SHELL_VISIBLE);
    } catch (_) {
      return false;
    }
  }
  function unpainted(cs) {
    return String(cs.backgroundImage || 'none') === 'none'
      && /^(?:transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i.test(String(cs.backgroundColor || 'transparent').trim());
  }
  function visiblePlayerInView() {
    const vw = Math.max(1, window.innerWidth || 1);
    const vh = Math.max(1, window.innerHeight || 1);
    for (const tag of ['video', 'iframe', 'embed', 'object']) {
      let els;
      try { els = document.getElementsByTagName(tag); } catch (_) { continue; }
      const max = Math.min((els && els.length) || 0, 12);
      for (let i = 0; i < max; i++) {
        let r;
        try { r = els[i].getBoundingClientRect(); } catch (_) { continue; }
        if (r && r.width >= 200 && r.height >= 150 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh) return true;
      }
    }
    return false;
  }
  function emptyFullScreenShell(el) {
    try {
      if (!el || el.nodeType !== 1 || !plausibleShell(el)) return false;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || !(Number(cs.zIndex) >= 10000)) return false;
      const vw = Math.max(1, window.innerWidth || 1);
      const vh = Math.max(1, window.innerHeight || 1);
      const r = el.getBoundingClientRect();
      if (!r || (Math.min(r.width, vw) * Math.min(r.height, vh)) / (vw * vh) < 0.9) return false;
      const seeThrough = Number(cs.opacity) < 0.05;
      const nodes = [el];
      const all = el.getElementsByTagName('*');
      for (let i = 0; i < all.length; i++) nodes.push(all[i]);
      for (const n of nodes) {
        if (/^(?:STYLE|SCRIPT|TEMPLATE|NOSCRIPT)$/.test(n.tagName)) continue;
        for (const c of n.childNodes) if (c.nodeType === 3 && /\S/.test(c.nodeValue || '')) return false;
        if (!seeThrough && !unpainted(n === el ? cs : getComputedStyle(n))) return false;
      }
      return visiblePlayerInView();
    } catch (_) {
      return false;
    }
  }

  // The cross-site link an added element is or holds, if any. Node-local, so most
  // of what a page appends is dismissed here before anything reads the document,
  // styles or layout.
  function crossSiteLinkIn(node) {
    try {
      const link = node.tagName === 'A' ? node : (node.querySelector ? node.querySelector('a[href]') : null);
      if (!link) return null;
      const host = hostOf(link.href || link.getAttribute('href') || '');
      return host && !sameParty(host, location.hostname) && !isTrustedHost(host) ? link : null;
    } catch (_) {
      return null;
    }
  }

  /* On a long article with no player each player query walks the whole document, and click layers ask for every
     node added to <body>. A "no player" answer is reused for 250 ms (each candidate gets another look at 300 ms),
     on a clock captured before the page runs and at most 12 times, so a page that stops time cannot keep it. */
  const clickLayerClock = typeof performance === 'object' && performance && typeof performance.now === 'function'
    ? performance.now.bind(performance) : Date.now;
  const NO_PLAYER_REUSE_MS = 250;
  const NO_PLAYER_REUSE_MAX = 12;
  let noPlayerAt = -1;
  let noPlayerReuses = 0;
  function clickLayerPlayerPage() {
    const now = clickLayerClock();
    const age = now - noPlayerAt;
    if (noPlayerAt >= 0 && age >= 0 && age < NO_PLAYER_REUSE_MS && noPlayerReuses < NO_PLAYER_REUSE_MAX) {
      noPlayerReuses++;
      return false;
    }
    const player = playerDocument();
    noPlayerAt = player ? -1 : now;
    noPlayerReuses = 0;
    return player;
  }
  /* One answer per batch of added nodes: it cannot change while one batch is being judged. */
  function playerDocumentOnce() {
    let known;
    return () => (known === undefined ? (known = clickLayerPlayerPage()) : known);
  }

  // Look at one element the page added: is it (or does it hold) a cross-site
  // link inside a transparent layer, on a page that has a player to protect?
  function considerClickLayer(node, onPlayerPage) {
    try {
      if (!node || node.nodeType !== 1) return false;
      // Already neutralized and still so: nothing to judge. A remembered element
      // that has been handed its presses back is judged again like a new one.
      const known = neutralizedTraps.get(node);
      if (known && known.watch && trapStillNeutral(node, known)) return true;
      const link = crossSiteLinkIn(node);
      const shellShape = !link && plausibleShell(node);
      if (!link && !playerAdEvidence && !shellShape) return false;
      if (!strictPopupEnabled() || !(onPlayerPage ? onPlayerPage() : playerDocument())) return false;
      if (!link) {
        const shell = shellShape && emptyFullScreenShell(node);
        if (!shell && !(playerAdEvidence && emptyClickTrap(node))) return false;
        neutralizeTrap(node, [], shell ? 'shell' : 'trap');
        return true;
      }
      const layer = transparentClickLayer(link);
      return layer ? disarmClickLayer(layer, link) : false;
    } catch (_) {
      return false;
    }
  }

  const CLICK_LAYER_SKIP = /^(?:SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|IFRAME|FRAME|IMG|PICTURE|VIDEO|AUDIO|SOURCE|TRACK|BR|HR|HEAD|BODY|svg)$/;
  function sweepClickLayers() {
    try {
      // Check strict-popup/player eligibility before resolving links during the sweep.
      if (!strictPopupEnabled() || !playerDocument()) return;
      /* Just asked above, so no child asks the document again. */
      const onPlayerPage = () => true;
      const roots = [document.body, document.documentElement];
      for (const root of roots) {
        const kids = root && root.children;
        const max = Math.min((kids && kids.length) || 0, 200);
        for (let i = 0; i < max; i++) {
          const kid = kids[i];
          if (kid && !CLICK_LAYER_SKIP.test(kid.tagName || '')) considerClickLayer(kid, onPlayerPage);
        }
      }
    } catch (_) {}
  }

  // The layers are appended straight to <body> or <html>; observe only those child lists.
  // Recheck after styling and configuration arrive, without a document-wide subtree observer.
  let clickLayerWatchInstalled = false;
  function watchForClickLayers() {
    if (clickLayerWatchInstalled || MEDIA_APP_HOST || DISCORD_APP_HOST) return;
    clickLayerWatchInstalled = true;
    try {
      let bodyWatched = null;
      const onAdded = (records) => {
        const onPlayerPage = playerDocumentOnce();
        const later = [];
        for (const rec of records) {
          const added = rec.addedNodes || [];
          for (let i = 0; i < added.length && i < 40; i++) {
            const node = added[i];
            if (!node || node.nodeType !== 1) continue;
            if (node === document.body) { watchBody(); continue; }
            if (CLICK_LAYER_SKIP.test(node.tagName || '')) continue;
            if (considerClickLayer(node, onPlayerPage)) continue;
            // Looked at again only if it could still turn out to be one.
            if (!playerAdEvidence && !crossSiteLinkIn(node) && !plausibleShell(node)) continue;
            later.push(node);
          }
        }
        if (!later.length) return;
        const recheck = () => {
          const again = playerDocumentOnce();
          for (const node of later) considerClickLayer(node, again);
        };
        woTimeout(recheck, 300);
        woTimeout(recheck, 1500);
      };
      const observer = woObserver(onAdded);
      const watchBody = () => {
        const body = document.body;
        if (!body || bodyWatched === body) return;
        bodyWatched = body;
        observer.observe(body, { childList: true });
      };
      observer.observe(document.documentElement || document, { childList: true });
      watchBody();
      woOn(document, 'DOMContentLoaded', () => { watchBody(); sweepClickLayers(); });
    } catch (_) {}
  }
  watchForClickLayers();

  function timelineControlOf(el) {
    try {
      return el && el.closest
        ? el.closest('[role="slider"],input[type="range"],.jw-slider-time,.vjs-progress-control,.plyr__progress,.dplayer-bar,.art-progress')
        : null;
    } catch (_) {
      return null;
    }
  }

  function isTimelineControl(control) {
    try {
      const role = String(control.getAttribute('role') || '').toLowerCase();
      const type = String(control.getAttribute('type') || '').toLowerCase();
      const cls = typeof control.className === 'string' ? control.className : '';
      /* A volume slider is a slider too; it is not the timeline. */
      if (/volume/i.test(cls) || /volume/i.test(String(control.getAttribute('aria-label') || ''))) return false;
      return role === 'slider' || (control.tagName === 'INPUT' && type === 'range')
        || /(?:^|\s)(?:jw-slider-time|vjs-progress-control|vjs-progress-holder|plyr__progress|dplayer-bar|art-progress)(?:\s|$)/.test(cls);
    } catch (_) {
      return false;
    }
  }

  // Seek the video to where the press landed along the timeline. Returns false
  // when the media has no duration yet, so the caller can fall back to a click.
  function seekAlongTimeline(control, pt, stack) {
    let rail = null;
    try { rail = control.getBoundingClientRect(); } catch (_) {}
    let media = (stack || []).find((node) => node && node.tagName === 'VIDEO');
    if (!media) { try { media = document.querySelector('video'); } catch (_) {} }
    const duration = Number(media && media.duration);
    if (!rail || !(rail.width > 0) || !Number.isFinite(duration) || !(duration > 0)) return false;
    const ratio = Math.max(0, Math.min(1, (pt.x - rail.left) / rail.width));
    try { media.currentTime = duration * ratio; } catch (_) { return false; }
    return true;
  }

  function neutralizePopupOverlay(anchor, event) {
    if (!anchor) return;
    try {
      if (anchor.style && anchor.style.setProperty) anchor.style.setProperty('pointer-events', 'none', 'important');
      if (anchor.setAttribute) anchor.setAttribute('data-wardenone-blocked-popup-overlay', 'true');
    } catch (_) {}
    // Disarming only the link left its transparent box catching every later press:
    // the next click on the timeline hit the box, found no link and went nowhere.
    const layer = transparentClickLayer(anchor);
    /* Quiet: the click guard that called this records the block itself. */
    if (layer) disarmClickLayer(layer, anchor, true);

    // When the ad link sat over a real control, preserve this same activation
    // instead of making the user click twice. Links and frames stay excluded.
    const pt = coordsOf(event);
    if (!pt || typeof document.elementsFromPoint !== 'function') return;
    let stack = [];
    try { stack = document.elementsFromPoint(pt.x, pt.y).slice(0, 16); } catch (_) { return; }
    for (const el of stack) {
      if (!el || el === anchor || el === layer) continue;
      try { if (anchor.contains && anchor.contains(el)) continue; } catch (_) {}
      let control = null;
      try {
        control = el.closest ? el.closest('button,[role="button"],video,audio,[tabindex]') : null;
        if (!control) control = timelineControlOf(el);
      } catch (_) {}
      if (!control || control === anchor || typeof control.click !== 'function') continue;
      if (isTimelineControl(control) && seekAlongTimeline(control, pt, stack)) break;
      try { control.click(); } catch (_) {}
      break;
    }
  }

  // Some ads put a nearly transparent page-sized link and a fixed square over a player and take mousedown. Remove only that
  // layered shape, over a real player control.
  let layeredPlayerClick = null;
  function guardLayeredPlayerPopup(event) {
    if (!strictPopupEnabled() || !event || event.isTrusted === false) return;
    const pt = coordsOf(event);
    if (!pt || !pointOnVideo(pt.x, pt.y) || typeof document.elementsFromPoint !== 'function') return;
    let stack = [];
    try { stack = document.elementsFromPoint(pt.x, pt.y).slice(0, 16); } catch (_) { return; }
    const inPlayer = (el) => !!(el && el.closest && el.closest('.video-js,.jwplayer,.plyr,[data-player],#player'));
    const playerButton = stack.find((el) => el && el.tagName === 'BUTTON' && inPlayer(el));
    // The timeline is the control this layer costs the most: a seek happens on the
    // press, so a press that lands on the layer is a seek that never happens.
    let timeline = null;
    if (!playerButton) {
      for (const el of stack) {
        const control = inPlayer(el) ? timelineControlOf(el) : null;
        if (control && isTimelineControl(control)) { timeline = control; break; }
      }
    }
    if (!playerButton && !timeline) return;
    const baitAnchor = stack.find((el) => {
      if (!el || el.tagName !== 'A') return false;
      const host = hostOf(el.href || (el.getAttribute && el.getAttribute('href')) || '');
      if (!host || sameParty(host, location.hostname)) return false;
      const parent = el.parentElement;
      if (!parent) return false;
      let rect;
      try { rect = parent.getBoundingClientRect(); } catch (_) { return false; }
      if (!rect || rect.width * rect.height < window.innerWidth * window.innerHeight * 0.6) return false;
      try {
        const css = getComputedStyle(parent);
        return css.position === 'fixed' && Number(css.opacity) < 0.05;
      } catch (_) { return false; }
    });
    if (!baitAnchor) return;
    const baitUrl = String(baitAnchor.href || '').slice(0, 500);
    const cover = baitAnchor.parentElement;
    if (cover) neutralizeTrap(cover, [baitAnchor], 'layer');
    else neutralizeTrap(baitAnchor, [], 'layer');
    if (cover) reportedClickLayers.add(cover);
    for (const el of stack) {
      if (!el || el === baitAnchor || el === cover || el.tagName !== 'DIV') continue;
      try {
        const rect = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        if (css.position === 'fixed' && Number(css.zIndex) >= 1000000000
            && rect.width <= 240 && rect.height <= 240
            && !el.textContent.trim() && !el.children.length) {
          neutralizeTrap(el, [], 'trap');
        }
      } catch (_) {}
    }
    try { event.preventDefault(); event.stopImmediatePropagation(); } catch (_) {}
    layeredPlayerClick = { at: Date.now(), x: pt.x, y: pt.y };
    markHostile();
    lastGestureTainted = true;
    intentWasExplicit = false;
    signal('popup-overlay');
    emit('blocked_popup', {
      kind: 'player-overlay', url: baitUrl, matched: hostOf(baitUrl),
      why: 'a transparent cross-site link covered a player control', silent: true,
    });
    if (timeline) {
      seekAlongTimeline(timeline, pt, stack);
      return;
    }
    const media = stack.find((el) => el && el.tagName === 'VIDEO' && typeof el.play === 'function');
    if (media) {
      try {
        const started = media.play();
        if (started && typeof started.catch === 'function') started.catch(() => { try { playerButton.click(); } catch (_) {} });
      } catch (_) { try { playerButton.click(); } catch (_) {} }
    } else {
      try { playerButton.click(); } catch (_) {}
    }
  }

  ['pointerdown', 'mousedown', 'click', 'auxclick', 'keydown', 'touchstart', 'touchend'].forEach((name) => {
    try { woOn(window, name, markIntent, true); } catch (_) {}
  });
  try { woOn(window, 'pointerdown', guardLayeredPlayerPopup, true); } catch (_) {}
  try { woOn(window, 'mousedown', guardLayeredPlayerPopup, true); } catch (_) {}
  try { woOn(window, 'click', (event) => {
    const prior = layeredPlayerClick;
    if (!prior || event.isTrusted === false || Date.now() - prior.at > 700) return;
    const pt = coordsOf(event);
    if (!pt || Math.abs(pt.x - prior.x) > 24 || Math.abs(pt.y - prior.y) > 24) return;
    layeredPlayerClick = null;
    try { event.preventDefault(); event.stopImmediatePropagation(); } catch (_) {}
  }, true); } catch (_) {}

  /* An ad can lay an unseen box over a page's links, so a press opens the ad and the link does nothing. Once a popup
     has been stopped here, bridge.js, which can see into closed shadow roots, judges the box and lets presses
     through; this press then goes to the link under it. */
  let coveredPress = null;
  const linkUnder = (el) => (el && el.closest ? el.closest('a[href],area[href]') || downloadButtonOf(el) : null);
  function noteCoveredPress(event) {
    if (event.isTrusted === false) return;
    const el = gestureTarget;
    const pt = coordsOf(event);
    const plain = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    coveredPress = plain && pt && el && el !== document.body && el !== document.documentElement
      && !(el.closest && el.closest(GESTURE_CONTROL)) ? { at: Date.now(), pt, clicks: [] } : null;
  }
  function serveCoveredPress(press) {
    if (coveredPress !== press || !pageHostile() || !strictPopupEnabled() || Date.now() - press.at > 2000) return;
    // Settings can arrive after the page during a list update; bridge.js answers only once they have.
    if (!token || !woKey) { woTimeout(() => { try { serveCoveredPress(press); } catch (_) {} }, 200); return; }
    coveredPress = null;
    if (press.clicks.some((click) => !click.defaultPrevented)) return;
    if (lastPopupLetThrough && lastPopupLetThrough.at >= press.at) return;
    const at = () => { try { return document.elementFromPoint(press.pt.x, press.pt.y); } catch (_) { return null; } };
    let link = linkUnder(at());
    for (let i = 0; !link && i < 3; i++) {
      const cover = at();
      if (!cover) return;
      signal('covered-press', { x: press.pt.x, y: press.pt.y });
      if (at() === cover) return;
      link = linkUnder(at());
    }
    const url = downloadControlUrl(link);
    if (!url || !/^https?:$/.test(new URL(url).protocol)) return;
    pressedControl = link;
    pressedControlUrl = url;
    pressedControlHost = intendedHost = hostOf(url);
    pressedControlAt = Date.now();
    intentWasExplicit = true;
    lastGestureTainted = false;
    link.click();
  }
  if (TOP_FRAME) {
    try { woOn(window, 'pointerdown', noteCoveredPress, true); } catch (_) {}
    try { woOn(window, 'click', (event) => {
      const press = coveredPress;
      if (!press) return;
      if (event.isTrusted === false) { if (linkUnder(event.target)) press.clicks.push(event); return; }
      const pt = coordsOf(event);
      if (!pt || Math.abs(pt.x - press.pt.x) > 24 || Math.abs(pt.y - press.pt.y) > 24) { coveredPress = null; return; }
      woTimeout(() => { try { serveCoveredPress(press); } catch (_) {} }, 0);
    }, true); } catch (_) {}
  }

  function pressedLinkTargetChanged(anchor, raw, host) {
    return pressedControl && anchor === pressedControl && pressedControlHost && host !== pressedControlHost
      && !sameParty(host, pressedControlHost)
      && !sameParty(host, location.hostname) && !sameParty(pressedControlHost, location.hostname)
      && !redirectWrapperPointsAt(pressedControlUrl, raw)
      && !redirectWrapperPointsAt(raw, pressedControlUrl);
  }

  /* WardenOne's link check holds a click while it looks the address up, then presses the same link again.
     That second click comes from a script, but it repeats the reader's press exactly: the same element, the
     address it had when pressed, while the browser still counts the press as a fresh user action. */
  const PRESSED_LINK_REPLAY_MS = 5000;
  const userActivationIsActive = (() => {
    try {
      const activation = navigator.userActivation;
      const get = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(activation), 'isActive').get;
      return () => { try { return get.call(activation) === true; } catch (_) { return false; } };
    } catch (_) { return () => false; }
  })();
  function replaysPressedLink(event, anchor, raw) {
    if (!event || event.isTrusted !== false || !anchor || anchor !== pressedControl || !anchor.isConnected) return false;
    if (!pressedControlAt || Date.now() - pressedControlAt > PRESSED_LINK_REPLAY_MS || lastGestureTainted) return false;
    if (!pressedControlUrl || String(raw || '').split('#')[0] !== pressedControlUrl.split('#')[0]) return false;
    return userActivationIsActive();
  }

  // Click-layer guard: cancels hijack clicks whose default action navigates
  // natively (so the window.open/location hooks below never see them).
  function guardClick(event) {
    if (!masterEnabled() && !popupPolicyApplies()) return;
    let el = event && event.target && event.target.nodeType === 1 ? event.target : null;
    try {
      const path = event && typeof event.composedPath === 'function' ? event.composedPath() : null;
      if (path && path[0] && path[0].nodeType === 1) el = path[0];
    } catch (_) {}
    const a = el && el.closest ? el.closest('a[href],area[href]') : null;
    if (!a) return;
    let raw = '';
    try { raw = String(a.href || a.getAttribute('href') || ''); } catch (_) {}
    let opensPopup = false;
    let namedFrameNavigation = false;
    try {
      const rawTargetName = String((a.getAttribute && a.getAttribute('target')) || a.target || '').trim();
      const t = rawTargetName.toLowerCase();
      const rel = String((a.getAttribute && a.getAttribute('rel')) || a.rel || '');
      namedFrameNavigation = existingNamedFrameTarget(rawTargetName) && !openerIsolationRequested(rel);
      opensPopup = !!(t && t !== '_self' && t !== '_top' && t !== '_parent');
    } catch (_) {}
    // Let a real, already-present player frame receive its provider switch.
    // Missing custom targets and `_blank` continue through popup scrutiny.
    if (namedFrameNavigation) return;
    const host = hostOf(raw);
    const replay = replaysPressedLink(event, a, raw);
    const cancel = (why, silent, popupClick) => {
      try { event.preventDefault(); } catch (_) {}
      // A hijack click means hostile page: taint the gesture and drop any
      // "explicit intent" markIntent derived from the hijacking link, so the
      // page can't replay the same destination through window.open/assign.
      markHostile();
      lastGestureTainted = true;
      intentWasExplicit = false;
      intendedHost = regHost(location.hostname);
      /* The page swapped the link between press and click. This click is canceled, so open the pressed link here, where the
         browser still counts it as a click. The worker reopens it only if refused. */
      if ((popupClick || recoverableDownloadPress) && a === pressedControl && !openPressedDownloadHere()) noteHijackedDownload(host);
      emit(popupClick ? 'blocked_popup' : 'blocked_gestureless_nav', {
        kind: 'click',
        url: raw.slice(0, 2048),
        matched: host,
        why,
        silent: !!silent,
      });
    };

    if (redirectChainStopApplies() && event.isTrusted !== true) {
      try { event.preventDefault(); event.stopImmediatePropagation(); } catch (_) {}
      return;
    }

    // Native target=_blank anchors do not pass through window.open. Keep this
    // branch popup-only, and never consume the underlying media/iframe click.
    if (opensPopup) {
      if (!host && blankPopupTarget(raw)) {
        if (!popupPolicyApplies()) return;
        if (event.isTrusted !== false && consumeBlankPopupAllowance(false)) return;
        return cancel('blank popup opened from the page', true, true);
      }
      if (!host || sameParty(host, location.hostname)) return;
      if ((isTrustedHost(host) || federationUrlShape(raw)) && authIntentAllows()) return;
      if (popupPolicyApplies() && recoverableDownloadPress && pressedLinkTargetChanged(a, raw, host)) {
        return cancel('link changed destination after you pressed it', false, true);
      }
      const pt = coordsOf(event);
      const coversPlayer = !!(strictPopupPolicyApplies() && pt && pointOnVideo(pt.x, pt.y) && !popupAnchorOwnsPlayer(a));
      const matcherHit = popupMatcherApi.match(raw, {
        nativeAnchor: true,
        trustedActivation: event.isTrusted === true || replay,
        pressedLinkReplay: replay,
        topFrame: TOP_FRAME,
        freshGesture: freshGesture(),
        strict: strictPopupEnabled(),
        playerGesture: lastGestureTainted,
        explicitIntent: true,
        intendedHost: host,
        authIntent: authIntentAllows(),
      });
      if (matcherHit) {
        if (coversPlayer) {
          try { event.stopImmediatePropagation(); } catch (_) {}
          neutralizePopupOverlay(a, event);
        }
        return cancel('popup matcher: ' + matcherHit.reason, true, true);
      }
      if (!popupPolicyApplies()) return;
      if (event.isTrusted === false && !replay) {
        let isDownload = false;
        try { isDownload = !!(a.hasAttribute && a.hasAttribute('download')); } catch (_) {}
        if (isDownload && !suspiciousRedirectTarget(raw)) return;
        return cancel('page-generated popup link', true, true);
      }
      if (!strictPopupPolicyApplies()) return;
      if (coversPlayer) {
        try { event.stopImmediatePropagation(); } catch (_) {}
        neutralizePopupOverlay(a, event);
        return cancel('a cross-site popup link was layered over the video player', true, true);
      }
      let rect = null;
      let opacity = 1;
      try { rect = a.getBoundingClientRect(); } catch (_) {}
      try {
        const cs = getComputedStyle(a);
        const own = Number(cs && cs.opacity);
        if (own >= 0) opacity = own;
        const p = a.parentElement;
        if (p) {
          const po = Number(getComputedStyle(p).opacity);
          if (po >= 0) opacity = Math.min(opacity, po);
        }
      } catch (_) {}
      if (suspiciousRedirectTarget(raw)) return cancel('confirmed suspicious popup link', true, true);
      if (opacity < 0.05) return cancel('invisible cross-site popup link', true, true);
      if (rect && rect.width > 0 && rect.height > 0) {
        const vw = Math.max(1, window.innerWidth || 1);
        const vh = Math.max(1, window.innerHeight || 1);
        const cover = (Math.min(rect.width, vw) * Math.min(rect.height, vh)) / (vw * vh);
        if (cover >= 0.6) return cancel('a popup link was covering the page', true, true);
      }
      return;
    }

    // Same-tab anchor scrutiny belongs only to the top-frame redirect feature.
    // Subframes keep all of their own location, form, and media navigation native.
    if (!navigationEnabled()) return;
    if (!host || sameParty(host, location.hostname) || isTrustedHost(host) || federationUrlShape(raw)) return;
    if (event.isTrusted === false && !replay) {
      let isDownload = false;
      try { isDownload = !!(a.hasAttribute && a.hasAttribute('download')); } catch (_) {}
      if (isDownload && !suspiciousRedirectTarget(raw)) return;
      return cancel('page-generated click on a cross-site link', true, false);
    }
    // Treat href swaps as hijacks only when both destinations are external.
    // Search/social sites legitimately wrap or unwrap same-party tracking redirectors on mousedown.
    if (pressedLinkTargetChanged(a, raw, host)) {
      return cancel('link changed destination after you pressed it', false, false);
    }
    let rect = null;
    let opacity = 1;
    try { rect = a.getBoundingClientRect(); } catch (_) {}
    try {
      const cs = getComputedStyle(a);
      const own = Number(cs && cs.opacity);
      if (own >= 0) opacity = own;
      const p = a.parentElement;
      if (p) {
        const po = Number(getComputedStyle(p).opacity);
        if (po >= 0) opacity = Math.min(opacity, po);
      }
    } catch (_) {}
    const suspicious = suspiciousRedirectTarget(raw);
    if (opacity < 0.05) return cancel('invisible cross-site link', true, false);
    if (rect && rect.width > 0 && rect.height > 0) {
      const vw = Math.max(1, window.innerWidth || 1);
      const vh = Math.max(1, window.innerHeight || 1);
      const cover = (Math.min(rect.width, vw) * Math.min(rect.height, vh)) / (vw * vh);
      if (cover >= 0.6) return cancel('a link covering the page pointed at a different site', false, false);
      const pt = coordsOf(event);
      if (pt && suspicious && pointOnVideo(pt.x, pt.y)) {
        try { event.stopImmediatePropagation(); } catch (_) {}
        neutralizePopupOverlay(a, event);
        return cancel('a suspicious link was layered over the video player', true, false);
      }
    }
  }
  try { woOn(window, 'click', guardClick, true); } catch (_) {}

  // Detached scripted links bypass guardClick. Judge their popups like window.open before native activation; attached links
  // remain with guardClick.
  function detachedLinkPopupRefused(el) {
    try {
      const a = el && el.nodeType === 1 && el.closest ? el.closest('a[href],area[href]') : null;
      if (!a || a.isConnected) return false;
      if (refuseAppLink(a.href, 'link')) return true;
      const targetName = String((a.getAttribute && a.getAttribute('target')) || a.target || '').trim();
      const t = targetName.toLowerCase();
      if (!t || t === '_self' || t === '_top' || t === '_parent' || existingNamedFrameTarget(targetName)) return false;
      const raw = String(a.href || a.getAttribute('href') || '');
      const match = popupBlockMatch(raw);
      if (match) {
        noteBlockedPopup(raw, match);
        return true;
      }
      if (TOP_FRAME) lastPopupLetThrough = { at: Date.now(), url: raw, copy: popupCopy(raw), handle: null };
      return false;
    } catch (_) {
      return false;
    }
  }
  // The wrappers this guard installs, in this realm or a child's, so a second look can tell its
  // own from a method a fresh document brought with it.
  const guardWrappers = new WeakSet();
  function guardDetachedLinkClicks(realm) {
    try {
      const proto = realm.HTMLElement && realm.HTMLElement.prototype;
      const realClick = proto && proto.click;
      if (typeof realClick === 'function' && !guardWrappers.has(realClick)) {
        const click = function () {
          if (detachedLinkPopupRefused(this)) return undefined;
          return realClick.apply(this, arguments);
        };
        guardWrappers.add(click);
        proto.click = click;
      }
    } catch (_) {}
    try {
      const proto = realm.EventTarget && realm.EventTarget.prototype;
      const realDispatch = proto && proto.dispatchEvent;
      if (typeof realDispatch === 'function' && !guardWrappers.has(realDispatch)) {
        const dispatchEvent = function (event) {
          if (event && event.type === 'click' && this && this.nodeType === 1 && detachedLinkPopupRefused(this)) return false;
          return realDispatch.apply(this, arguments);
        };
        guardWrappers.add(dispatchEvent);
        proto.dispatchEvent = dispatchEvent;
      }
    } catch (_) {}
  }
  guardDetachedLinkClicks(window);
  try { woOn(window, 'auxclick', guardClick, true); } catch (_) {}

  // A top-level capture listener on ad players can steal control presses before
  // the player receives them. After player-ad evidence, protect trusted presses
  // on its controls while leaving links, forms and WardenOne's guards intact.
  const PLAYER_CHROME = '.video-js,.jwplayer,.plyr,.dplayer,.art-video-player,.shaka-video-container,video';
  const NATIVE_CANCEL_BUBBLE = (() => {
    try { return Object.getOwnPropertyDescriptor(Event.prototype, 'cancelBubble') || null; } catch (_) { return null; }
  })();
  const NATIVE_RETURN_VALUE = (() => {
    try { return Object.getOwnPropertyDescriptor(Event.prototype, 'returnValue') || null; } catch (_) { return null; }
  })();
  function topOfDocument(node) {
    return node === window || node === document || node === document.documentElement || node === document.body;
  }
  function keepPressForPlayer(event) {
    try {
      if (!playerAdEvidence || MEDIA_APP_HOST || DISCORD_APP_HOST || !event || event.isTrusted !== true) return;
      if (!strictPopupEnabled()) return;
      const target = event.target && event.target.nodeType === 1 ? event.target : null;
      if (!target || !target.closest || !target.closest(PLAYER_CHROME)) return;
      if (target.closest('a[href],area[href],form,input:not([type="range"]),textarea,select')) return;
      // Asked at call time: only a listener at the top of the document, before the
      // press has reached the player, loses the power to stop it.
      const harvesting = (ev) => ev.eventPhase === 1 && topOfDocument(ev.currentTarget);
      for (const name of ['stopImmediatePropagation', 'stopPropagation', 'preventDefault']) {
        const prior = event[name];
        if (typeof prior !== 'function') continue;
        Object.defineProperty(event, name, {
          configurable: true,
          value: function () { return harvesting(this) ? undefined : prior.apply(this, arguments); },
        });
      }
      for (const [name, desc] of [['cancelBubble', NATIVE_CANCEL_BUBBLE], ['returnValue', NATIVE_RETURN_VALUE]]) {
        if (!desc || typeof desc.get !== 'function' || typeof desc.set !== 'function') continue;
        Object.defineProperty(event, name, {
          configurable: true,
          get() { return desc.get.call(this); },
          set(value) {
            /* cancelBubble = true and returnValue = false are the old spellings of the two calls. */
            if (harvesting(this) && (name === 'cancelBubble' ? !!value : value === false)) return;
            desc.set.call(this, value);
          },
        });
      }
    } catch (_) {}
  }
  for (const name of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'touchstart', 'touchend']) {
    try { woOn(window, name, keepPressForPlayer, true); } catch (_) {}
  }

  function guardPressedDownloadNavigation(event) {
    try {
      if (!navigationEnabled() || !frameTopRedirectEnabled() || (!recoverableDownloadPress && !unresolvedDownloadPress)) return;
      if (recoverableDownloadPress && (!pressedControlAt || Date.now() - pressedControlAt > 1500)) return;
      if (!event || event.defaultPrevented || !event.cancelable || event.userInitiated
          || event.hashChange || event.downloadRequest || event.formData) return;
      if (event.navigationType !== 'push' && event.navigationType !== 'replace') return;
      const destination = event.destination;
      if (!destination || destination.sameDocument) return;
      const url = String(destination.url || '');
      const host = hostOf(url);
      if (!recoverableDownloadPress) {
        if (unresolvedDownloadNeedsReview(url)) {
          event.preventDefault();
          requestUnresolvedDownloadReview(url);
        }
        return;
      }
      if (!host || sameParty(host, location.hostname) || sameParty(host, pressedControlHost)
          || federationUrlShape(url) || (isTrustedHost(host) && authIntentAllows())) return;
      event.preventDefault();
      markHostile();
      if (!openPressedDownloadHere()) noteHijackedDownload(host);
      emit('blocked_gestureless_nav', {
        kind: 'download-click',
        url: url.slice(0, 2048),
        matched: host,
        why: 'a script tried to send this tab somewhere other than the download link you pressed',
        silent: true,
      });
    } catch (_) {}
  }
  if (TOP_FRAME && !MEDIA_APP_HOST) {
    try {
      const nav = window.navigation;
      if (nav && typeof nav.addEventListener === 'function') woOn(nav, 'navigate', guardPressedDownloadNavigation);
    } catch (_) {}
  }

  // A player frame can replace itself with an ad through the Navigation API.
  // Cancel only cross-site, non-explicit navigation soon after a player press;
  // same-origin parents can report presses on overlays covering the frame.
  const PLAYER_FRAME_HIJACK_MS = 6000;
  function parentPlayerPressAt() {
    try { return Number(window.parent.__wardenOnePlayerPressAt) || 0; } catch (_) { return 0; }
  }
  function guardPlayerFrameNavigation(event) {
    try {
      if (TOP_FRAME || MEDIA_APP_HOST || !frameTopRedirectEnabled()) return;
      if (!event || !event.cancelable || event.hashChange || event.downloadRequest) return;
      if (event.navigationType !== 'push' && event.navigationType !== 'replace') return;
      const url = String((event.destination && event.destination.url) || '');
      const host = hostOf(url);
      if (!host || sameParty(host, location.hostname) || isTrustedHost(host) || federationUrlShape(url)) return;
      // The reader pressed one of the site's own controls over the player (a server
      // switch): its own click handler, or the destination it names, is their choice.
      if (siteControlAllows(host)) return;
      const pressedHere = lastGestureTainted && Date.now() - lastGestureAt <= PLAYER_FRAME_HIJACK_MS;
      const parentAt = pressedHere ? 0 : parentPlayerPressAt();
      if (!pressedHere && !(parentAt && Date.now() - parentAt <= PLAYER_FRAME_HIJACK_MS)) return;
      if (!playerDocument()) return;
      if (event.userInitiated) {
        // The reader pressed a link. It counts when it named this destination and
        // was something they could see -- not the invisible layer's link.
        const source = event.sourceElement || pressedControl;
        const hidden = !!(source && transparentClickLayer(source));
        if (!hidden && intentWasExplicit && intendedHost && sameParty(host, intendedHost)) return;
      }
      event.preventDefault();
      markHostile();
      emit('blocked_gestureless_nav', {
        kind: 'frame',
        url: url.slice(0, 2048),
        matched: host,
        why: 'a script tried to replace the video player with another site',
        silent: true,
      });
    } catch (_) {}
  }
  if (!TOP_FRAME && !MEDIA_APP_HOST) {
    try {
      const nav = window.navigation;
      if (nav && typeof nav.addEventListener === 'function') woOn(nav, 'navigate', guardPlayerFrameNavigation);
    } catch (_) {}
  }
  // Shares the press with copies of this script in nearby frames. A getter on a non-configurable property; a page that
  // fakes one only stops more of its own redirects.
  if (!MEDIA_APP_HOST) {
    try {
      Object.defineProperty(window, '__wardenOnePlayerPressAt', {
        configurable: false,
        enumerable: false,
        get() { return lastPlayerPressAt; },
      });
    } catch (_) {}
  }

  // A same-origin player frame can send the top tab to an ad on play.
  // Cancel non-explicit cross-site hops after a child-frame player press;
  // cross-origin frames retain the worker backstop.
  function childPlayerPressedRecently() {
    try {
      const max = Math.min((window.frames && window.frames.length) || 0, 40);
      for (let i = 0; i < max; i++) {
        let at = 0;
        try { at = Number(window.frames[i].__wardenOnePlayerPressAt) || 0; } catch (_) { continue; }
        if (at && Date.now() - at < PLAYER_FRAME_HIJACK_MS) return true;
      }
    } catch (_) {}
    return false;
  }
  function guardTopFromPlayerFrame(event) {
    try {
      if (!TOP_FRAME || MEDIA_APP_HOST || DISCORD_APP_HOST || !frameTopRedirectEnabled()) return;
      if (!event || !event.cancelable || event.hashChange || event.downloadRequest || event.userInitiated) return;
      if (event.navigationType !== 'push' && event.navigationType !== 'replace') return;
      const url = String((event.destination && event.destination.url) || '');
      const host = hostOf(url);
      if (!host || sameParty(host, location.hostname) || isTrustedHost(host) || federationUrlShape(url)) return;
      // A press in the top document is the top page's own business, as before.
      if (freshGesture()) return;
      if (!childPlayerPressedRecently()) return;
      event.preventDefault();
      markHostile();
      emit('blocked_gestureless_nav', {
        kind: 'frame-top',
        url: url.slice(0, 2048),
        matched: host,
        why: 'an embedded player tried to send the whole tab to another site',
        silent: true,
      });
    } catch (_) {}
  }
  if (TOP_FRAME && !MEDIA_APP_HOST) {
    try {
      const nav = window.navigation;
      if (nav && typeof nav.addEventListener === 'function') woOn(nav, 'navigate', guardTopFromPlayerFrame);
    } catch (_) {}
  }

  function guardAppLinkClick(event) {
    try {
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      const el = path[0] && path[0].nodeType === 1 ? path[0] : event.target;
      const a = el && el.closest ? el.closest('a[href],area[href]') : null;
      if (!a || !refuseAppLink(a.href, 'link')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    } catch (_) {}
  }
  function guardAppLinkNavigation(event) {
    try {
      if (event.cancelable && event.destination && refuseAppLink(event.destination.url, 'page')) event.preventDefault();
    } catch (_) {}
  }
  // A frame asks the browser the moment its address is set, before any event, so check it first.
  // These sit on the iframe prototype only; other elements keep the native methods.
  try {
    const frameProto = HTMLIFrameElement.prototype;
    const src = Object.getOwnPropertyDescriptor(frameProto, 'src');
    if (src && src.set && src.configurable) {
      Object.defineProperty(frameProto, 'src', Object.assign({}, src, {
        set(value) { if (!refuseAppLink(value, 'frame')) src.set.call(this, value); },
      }));
    }
    const setAttribute = Element.prototype.setAttribute;
    Object.defineProperty(frameProto, 'setAttribute', {
      configurable: true, enumerable: false, writable: true,
      value: function (name, value) {
        if (String(name).toLowerCase() === 'src' && refuseAppLink(value, 'frame')) return undefined;
        return setAttribute.apply(this, arguments);
      },
    });
  } catch (_) {}
  // A frame written straight into the HTML asks first. The page loses focus to the browser's question,
  // so that is when to say what it is.
  function explainAppLinkQuestion() {
    try {
      if (!riskyAppLinksEnabled()) return;
      const asking = Object.keys(RISKY_APP_SCHEMES).map((scheme) => 'iframe[src^="' + scheme + '" i]').join();
      if (document.querySelector(asking)) emit('warned_app_link', { target: 'frame' });
    } catch (_) {}
  }
  try { woOn(window, 'blur', explainAppLinkQuestion); } catch (_) {}
  try { woOn(window, 'click', guardAppLinkClick, true); } catch (_) {}
  try { woOn(window, 'auxclick', guardAppLinkClick, true); } catch (_) {}
  try {
    if (window.navigation && typeof window.navigation.addEventListener === 'function') woOn(window.navigation, 'navigate', guardAppLinkNavigation);
  } catch (_) {}

  // Use the cancelable navigate event: script Location writes can bypass these hooks.
  // Refuse tab-unders only with recent popup/open-refusal evidence, excluding same-site, sign-in
  // and destinations named by the press.
  const TAB_UNDER_MS = 3000;
  // Is a popup the tab-under's copy -- this page itself ('page'), or the link just pressed
  // ('pressed')? Those two are its mark: the content moves to the new tab so the old one can
  // go to the advert. Any other page of the same site opened in a new tab is just that.
  function popupCopy(rawTarget) {
    try {
      if (blankPopupTarget(rawTarget) || !sameSiteTarget(rawTarget)) return '';
      const opened = new URL(String(rawTarget), location.href).href.split('#')[0];
      if (opened === String(location.href).split('#')[0]) return 'page';
      if (pressedControlUrl && pressedControlAt && Date.now() - pressedControlAt < TAB_UNDER_MS
          && opened === new URL(pressedControlUrl, location.href).href.split('#')[0]) return 'pressed';
    } catch (_) {}
    return '';
  }
  function tabUnderDestinationNamed(url, host) {
    if (intentWasExplicit && intendedHost && sameParty(host, intendedHost)) return true;
    if (popupCarriesPressedLink(url)) return true;
    if (authIntentAllows() || isTrustedHost(host) || federationUrlShape(url)) return true;
    try {
      const control = gestureTarget && gestureTarget.closest ? gestureTarget.closest(SITE_CONTROL) : null;
      if (control) for (const named of hostsNamedBy(control)) if (sameParty(host, named)) return true;
    } catch (_) {}
    return false;
  }
  function guardTabUnder(event) {
    try {
      if (!event || event.defaultPrevented || !event.cancelable || event.userInitiated || event.hashChange || event.downloadRequest || event.formData) return;
      if (event.navigationType === 'reload' || event.navigationType === 'traverse') return;
      const destination = event.destination;
      if (!destination || destination.sameDocument) return;
      const url = String(destination.url || '');
      if (!/^https?:/i.test(url) || sameSiteTarget(url)) return;
      if (!settingsNotYetKnown() && (!popupEnabled() || !frameTopRedirectEnabled())) return;
      const opened = lastPopupLetThrough && Date.now() - lastPopupLetThrough.at < TAB_UNDER_MS ? lastPopupLetThrough : null;
      const refused = pageHostile();
      if (!opened && !refused) return;
      const host = hostOf(url);
      if (!host || tabUnderDestinationNamed(url, host)) return;
      // A copy of this page is a tab-under. Otherwise the jump must be one the press could not have asked for, so a
      // download button that opens an ad still reaches its file.
      const adShaped = suspiciousRedirectTarget(url) || popupAuctionPayload(url);
      if (!(opened && opened.copy) && !adShaped && !intentWasExplicit && !gestureOnPageBackground()) return;
      event.preventDefault();
      markHostile();
      // A copy of this very page, or one opened from a press on plain page, was only ever the
      // decoy; a post the reader pressed is left open for them.
      if (opened && (opened.copy === 'page' || (opened.copy && gestureOnPageBackground()))
          && opened.handle && typeof opened.handle.close === 'function') {
        try { opened.handle.close(); } catch (_) {}
      }
      lastPopupLetThrough = null;
      emit('blocked_gestureless_nav', {
        kind: 'tab-under',
        url: url.slice(0, 2048),
        matched: host,
        why: opened
          ? 'the page opened a new tab and tried to send this one to another site'
          : 'the page tried to send this tab to another site after its popup was blocked',
        silent: true,
      });
    } catch (_) {}
  }
  // A jump to another site that nobody pressed for, on a page full of its own content: the reader stays, and the
  // notice has Open anyway. Sign ins, payments, invites, file downloads, a brand's other site and thin "taking you
  // there" pages are left to the worker, which judges them after the jump.
  const JUMP_LEFT_ALONE = /(?:^|[./_-])(?:log-?(?:in|out)|sign-?(?:in|out|up)|sso|o?auth2?|saml|idp|adfs|accounts?|consent|callback|verif[a-z]*|pay(?:ment)?s?|checkout|3ds2?|secure|downloads?|dl|get|files?|cdn|releases?|invite|join|discord|telegram|t\.me)(?:[./_-]|$)/i;
  function guardForcedJump(event) {
    try {
      if (!event || event.defaultPrevented || !event.cancelable || event.userInitiated || event.hashChange || event.downloadRequest || event.formData) return;
      if (event.navigationType === 'reload' || event.navigationType === 'traverse') return;
      const destination = event.destination;
      if (!destination || destination.sameDocument) return;
      const url = String(destination.url || '');
      if (!/^https?:/i.test(url) || sameSiteTarget(url)) return;
      if (!settingsNotYetKnown() && (!frameTopRedirectEnabled() || (configReady() && !navigationEnabled()))) return;
      if (Date.now() - lastGestureAt < 5000 || (navigator.userActivation && navigator.userActivation.isActive)) return;
      const host = hostOf(url);
      if (!host || !(document.links && document.links.length >= 12)) return;
      if (isTrustedHost(host) || federationUrlShape(url) || federationUrlShape(location.href)) return;
      if (regHost(host).split('.')[0] === regHost(location.hostname).split('.')[0]) return;
      if (!suspiciousRedirectTarget(url)) {
        const target = new URL(url);
        // An idle sign out, or a "leaving this site" page that names where it goes.
        if (Date.now() - guardStartedAt > 60000 || redirectWrapperPointsAt(location.href, url)) return;
        for (let i = 0; i < Math.min(document.links.length, 1500); i++) if (document.links[i].href === target.href) return;
        if (JUMP_LEFT_ALONE.test(target.hostname + target.pathname) || JUMP_LEFT_ALONE.test(location.hostname + location.pathname)
            || /\.(?!html?$|php\d?$|aspx?$|jsp$)[a-z0-9]{2,5}$/i.test(target.pathname)) return;
      }
      event.preventDefault();
      markHostile();
      emit('blocked_gestureless_nav', { kind: 'forced-jump', url: url.slice(0, 2048), matched: host,
        why: 'This page tried to send you to another site by itself.', silent: true });
    } catch (_) {}
  }
  if (TOP_FRAME && !MEDIA_APP_HOST) {
    try {
      const nav = window.navigation;
      if (nav && typeof nav.addEventListener === 'function') {
        woOn(nav, 'navigate', guardTabUnder);
        woOn(nav, 'navigate', guardForcedJump);
      }
    } catch (_) {}
  }

  function guardedOpen(realOpenFn, self, args) {
    const url = args[0];
    const name = args[1];
    const features = args[2];
    const rawTarget = url || 'about:blank';
    if (refuseAppLink(rawTarget, 'window')) return null;
    if (existingNamedFrameTarget(name) && !openerIsolationRequested(features)) {
      return realOpenFn.apply(self, args);
    }
    const match = popupBlockMatch(rawTarget, self === window);
    if (match) {
      noteBlockedPopup(rawTarget, match);
      return inertWindowFacade(playerDocument());
    }
    const handle = realOpenFn.apply(self, args);
    if (TOP_FRAME) {
      lastPopupLetThrough = {
        at: Date.now(),
        url: String(rawTarget),
        copy: popupCopy(rawTarget),
        handle,
      };
    }
    return handle;
  }
  try {
    const realOpen = window.open;
    nativeWindowOpen = realOpen;
    window.open = function (url, name, features) {
      return guardedOpen(realOpen, this, arguments);
    };
  } catch (_) {}

  // Guard same-origin helper frames Chrome cannot inject, such as javascript:false frames.
  // Check on contentWindow reads and presses through window.frames; cover detached-link clicks too.
  // Recheck each document because navigation preserves the window handle but replaces its native APIs.
  function guardChildWindowOpen(win) {
    try {
      if (!win || win === window || win.__wardenOneAntiRedirectHardener) return;
      const childOpen = win.open;
      if (typeof childOpen === 'function' && !guardWrappers.has(childOpen)) {
        const open = function (url, name, features) {
          return guardedOpen(childOpen, this, arguments);
        };
        guardWrappers.add(open);
        win.open = open;
      }
      guardDetachedLinkClicks(win);
    } catch (_) {}
  }
  function guardChildFrames() {
    try {
      const n = Math.min(Number(window.frames.length) || 0, 32);
      for (let i = 0; i < n; i++) guardChildWindowOpen(window.frames[i]);
    } catch (_) {}
  }
  try {
    for (const proto of [HTMLIFrameElement.prototype, HTMLFrameElement.prototype]) {
      const desc = Object.getOwnPropertyDescriptor(proto, 'contentWindow');
      if (!desc || typeof desc.get !== 'function') continue;
      Object.defineProperty(proto, 'contentWindow', Object.assign({}, desc, {
        get() {
          const win = desc.get.call(this);
          if (win) guardChildWindowOpen(win);
          return win;
        },
      }));
    }
  } catch (_) {}
  try { woOn(window, 'pointerdown', guardChildFrames, true); } catch (_) {}
  try { woOn(window, 'mousedown', guardChildFrames, true); } catch (_) {}
  try { woOn(window, 'touchstart', guardChildFrames, true); } catch (_) {}

  if (TOP_FRAME) try {
    const proto = Location.prototype;
    const realAssign = proto.assign;
    const realReplace = proto.replace;
    proto.assign = function (url) {
      if (blockNavigation(url, 'assign')) return undefined;
      return realAssign.call(this, url);
    };
    proto.replace = function (url) {
      if (blockNavigation(url, 'replace')) return undefined;
      return realReplace.call(this, url);
    };
    const hrefDesc = Object.getOwnPropertyDescriptor(window.location, 'href') || Object.getOwnPropertyDescriptor(Location.prototype, 'href');
    if (hrefDesc && hrefDesc.set) {
      Object.defineProperty(window.location, 'href', {
        configurable: true,
        enumerable: true,
        get() { return hrefDesc.get ? hrefDesc.get.call(this) : String(location); },
        set(value) {
          if (blockNavigation(value, 'href')) return;
          hrefDesc.set.call(this, value);
        },
      });
    }
  } catch (_) {}

  // Leave same-tab top-frame form submissions native for SSO/checkout. Inspect only new-window targets;
  // child-frame forms stay outside this popup-only layer.
  function formStaysInTab(form) {
    try {
      if (window.top !== window.self) return false;
      const rawTargetName = String((form && form.getAttribute && form.getAttribute('target')) || (form && form.target) || '').trim();
      const t = rawTargetName.toLowerCase();
      if (t && t !== '_self' && t !== '_top' && t !== '_parent') {
        const rel = String((form && form.getAttribute && form.getAttribute('rel')) || (form && form.rel) || '');
        if (!existingNamedFrameTarget(rawTargetName) || openerIsolationRequested(rel)) return false;
      }
      return true;
    } catch (_) { return false; }
  }

  function isFederationForm(form) {
    try {
      if (!form || !form.querySelector) return false;
      return !!form.querySelector('input[name="SAMLRequest"],input[name="SAMLResponse"],input[name="RelayState"],input[name="client_id"],input[name="response_type"]');
    } catch (_) {
      return false;
    }
  }
  if (TOP_FRAME) try {
    const realSubmit = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () {
      const action = this && this.action ? this.action : location.href;
      if (!formStaysInTab(this) && !isFederationForm(this) && blockNavigation(action, 'form-submit')) return undefined;
      return realSubmit.apply(this, arguments);
    };
    woOn(window, 'submit', (event) => {
      const form = event && event.target;
      if (formStaysInTab(form) || isFederationForm(form)) return; // native same-tab and federation POSTs
      const action = form && form.action ? form.action : location.href;
      if (!blockNavigation(action, 'submit-event')) return;
      try {
        event.preventDefault();
        event.stopImmediatePropagation();
      } catch (_) {}
    }, true);
  } catch (_) {}

  // ---- confirm-bait sweep: installed per document, but not in every frame at once ----
  // Arm child-frame sweeps only once the frame is dialog-sized; resize catches expanding ad frames.
  // Always arm the top frame. Tiny embeds should not pay for the observer and layout grid (PERF-02).
  const BAIT_FRAME_MIN_W = 400;
  const BAIT_FRAME_MIN_H = 300;
  function baitFrameLargeEnough() {
    try { return (window.innerWidth || 0) >= BAIT_FRAME_MIN_W && (window.innerHeight || 0) >= BAIT_FRAME_MIN_H; } catch (_) { return false; }
  }
  let baitInstalled = false;
  function installConfirmBaitSweep() {
    // Not installed at all on a media app: its chat and player churn would drive the sweep every
    // few frames for a guard that is switched off there (see MEDIA_APP_HOST).
    if (baitInstalled || MEDIA_APP_HOST || DISCORD_APP_HOST) return;
    baitInstalled = true;
    try {
      const baitObserver = woObserver((records) => {
        if (baitRemoved >= BAIT_REMOVE_CAP) return;
        let queued = false;
        for (const rec of records) {
          const added = rec.addedNodes || [];
          for (let i = 0; i < added.length && baitPending.size < 40; i++) {
            const node = added[i];
            if (node && node.nodeType === 1) {
              if (!queued && !confirmBaitEnabled()) return;
              baitPending.add(node);
              queued = true;
            }
          }
        }
        if (queued) scheduleConfirmBaitSweep(60);
      });
      baitObserver.observe(document.documentElement || document, { childList: true, subtree: true });
      // Bounded follow-ups cover insertion before config and later visibility changes, which childList observation alone
      // misses.
      for (const delay of [120, 350, 800, 2000, 4000, 8000, 15000]) {
        woTimeout(() => { baitPending.clear(); sweepConfirmBait(); }, delay);
      }
    } catch (_) {}
  }
  /* innerWidth in a child frame makes Chrome lay out the parent page first, and this runs at document_start in every
     frame. A media query reads the frame's own size, and its change event fires once the frame grows past it. */
  function baitFrameSizeQuery() {
    try {
      return typeof window.matchMedia === 'function'
        ? woHold(window.matchMedia('(min-width: ' + BAIT_FRAME_MIN_W + 'px) and (min-height: ' + BAIT_FRAME_MIN_H + 'px)'))
        : null;
    } catch (_) { return null; }
  }
  const baitFrameSize = TOP_FRAME ? null : baitFrameSizeQuery();
  if (TOP_FRAME || (baitFrameSize ? baitFrameSize.matches : baitFrameLargeEnough())) {
    installConfirmBaitSweep();
  } else if (baitFrameSize) {
    woOn(baitFrameSize, 'change', () => { if (!baitInstalled && baitFrameSize.matches) installConfirmBaitSweep(); });
  } else {
    try {
      woOn(window, 'resize', () => { if (!baitInstalled && baitFrameLargeEnough()) installConfirmBaitSweep(); });
    } catch (_) {}
  }

  /* CREDENTIAL_FRAME_GUARD_START
     The top-frame engine cannot inspect child credentials. Keep bounded values in this realm and block exact-value
     exfiltration; never emit or persist them. */
  const CREDENTIAL_FRAME_VALUE_LIMIT = 80;
  const CREDENTIAL_FRAME_TRUSTED_BASES = new Set([
    'google.com', 'googleapis.com', 'gstatic.com', 'googleusercontent.com',
    /* Keep Google account-refresh destinations aligned with the top-frame SessionShield family so YouTube sessions remain
       usable. */
    'youtube.com', 'youtube-nocookie.com', 'youtu.be', 'googlevideo.com',
    'ytimg.com', 'ggpht.com',
    'microsoft.com', 'microsoftonline.com', 'msauth.net', 'msftauth.net', 'live.com',
    'apple.com', 'icloud.com', 'cdn-apple.com', 'paypal.com', 'paypalobjects.com',
    'stripe.com', 'stripe.network', 'braintreegateway.com', 'braintreepayments.com',
    'braintree-api.com', 'adyen.com', 'adyenpayments.com', 'checkout.com',
    'hcaptcha.com', 'recaptcha.net', 'arkoselabs.com', 'funcaptcha.com',
    /* Spotify's services and audio CDN, as the top-frame engine trusts them. An embedded player
       sends signed song links there that arrive in binary responses, so they never look "handed out". */
    'spotify.com', 'scdn.co', 'spotifycdn.com', 'spotify.map.fastly.net',
    /* A DRM license service, as the top-frame engine trusts it: embedded players send their playback
       license token there. */
    'expressplay.com',
  ]);
  const credentialFrameValues = new Map();
  const credentialFrameXhrs = new WeakMap();
  let credentialFrameLastFieldScan = 0;
  let credentialFrameBlocked = 0;
  let credentialFrameTokensSeeded = false;

  function credentialFrameEnabled(key) {
    const c = cfg();
    return !TOP_FRAME
      && window.__wardenOneAntiRedirectHardener === WO_GUARD_VERSION
      && c.enabled !== false
      && c[key] !== false
      && !hostAllowedByUser();
  }

  function credentialFrameBaseUrl() {
    const candidates = [];
    try { candidates.push(document.baseURI); } catch (_) {}
    try { candidates.push(location.href); } catch (_) {}
    try { candidates.push(document.referrer); } catch (_) {}
    for (const candidate of candidates) {
      try {
        const parsed = new URL(String(candidate || ''));
        if (/^https?:$/.test(parsed.protocol)) return parsed.href;
      } catch (_) {}
    }
    return '';
  }

  function credentialFrameSourceHost() {
    try { return regHost(new URL(credentialFrameBaseUrl()).hostname); } catch (_) { return ''; }
  }

  /* Do not exempt first-party frames: the engine guards the top document, while this layer owns every child frame's token
     boundary. */
  function credentialFrameTarget(rawTarget) {
    try {
      const base = credentialFrameBaseUrl();
      if (!base) return null;
      const parsed = new URL(String(rawTarget || base), base);
      if (!/^(?:https?|wss?):$/.test(parsed.protocol)) return null;
      const sourceHost = credentialFrameSourceHost();
      const targetHost = regHost(parsed.hostname);
      if (!sourceHost || !targetHost || sameParty(sourceHost, targetHost)) return null;
      return { url: parsed, host: targetHost, sourceHost };
    } catch (_) {
      return null;
    }
  }

  function credentialFrameTrustedHost(host) {
    const clean = regHost(host);
    if (!clean) return false;
    for (const base of CREDENTIAL_FRAME_TRUSTED_BASES) {
      if (hostMatchesSite(clean, base)) return true;
    }
    return false;
  }

  function credentialFrameLuhn(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    let sum = 0;
    let alternate = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = Number(digits.charAt(i));
      if (!Number.isFinite(n)) return false;
      if (alternate) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
      alternate = !alternate;
    }
    return sum % 10 === 0;
  }

  function credentialFrameFieldKind(field) {
    try {
      if (!field || !/^(?:INPUT|TEXTAREA)$/.test(String(field.tagName || '').toUpperCase())) return '';
      const type = String(field.type || '').toLowerCase();
      const hint = [field.name, field.id, field.autocomplete, field.placeholder,
        field.getAttribute && field.getAttribute('aria-label')].join(' ').toLowerCase();
      if (type === 'password') return 'password';
      if (/cc-|card|credit|debit|cardnumber|ccnum|(?:^|\W)pan(?:\W|$)|cvc|cvv|security.?code/.test(hint)) return 'card';
    } catch (_) {}
    return '';
  }

  function credentialFrameRemember(value, kind) {
    try {
      let clean = String(value == null ? '' : value).trim();
      if (!clean || clean.length > 2048) return;
      if (kind === 'card') {
        clean = clean.replace(/\D/g, '');
        if (!credentialFrameLuhn(clean)) return;
      } else if (kind === 'password') {
        if (clean.length < 6 || clean.length > 512) return;
      } else if (kind === 'token') {
        clean = clean.replace(/^Bearer\s+/i, '').replace(/^['"]|['"]$/g, '');
        if (clean.length < 16 || clean.length > 1024) return;
      } else {
        return;
      }
      if (credentialFrameValues.has(clean)) credentialFrameValues.delete(clean);
      credentialFrameValues.set(clean, kind);
      while (credentialFrameValues.size > CREDENTIAL_FRAME_VALUE_LIMIT) {
        credentialFrameValues.delete(credentialFrameValues.keys().next().value);
      }
    } catch (_) {}
  }

  function credentialFrameRememberField(field) {
    const kind = credentialFrameFieldKind(field);
    if (!kind) return;
    if (kind === 'password' && !credentialFrameEnabled('detectSkimmers')) return;
    if (kind === 'card' && !credentialFrameEnabled('detectSkimmers')
        && !credentialFrameEnabled('paymentCardGuard')) return;
    credentialFrameRemember(field.value, kind);
  }

  function credentialFrameScanFields(root, force) {
    try {
      const now = Date.now();
      if (!force && now - credentialFrameLastFieldScan < 250) return;
      credentialFrameLastFieldScan = now;
      const fields = (root && root.querySelectorAll ? root : document).querySelectorAll('input,textarea');
      const max = Math.min((fields && fields.length) || 0, 120);
      for (let i = 0; i < max; i++) credentialFrameRememberField(fields[i]);
    } catch (_) {}
  }

  function credentialFrameSensitiveKey(key) {
    const normalized = String(key || '').trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
    if (!normalized || /(?:captcha|challenge|human|verification)_?(?:response|answer)?$/.test(normalized)) return false;
    return /(^|_)(?:token|auth|authorization|session|sess|jwt|bearer|secret|credential|password|passwd)(?:_|$)/.test(normalized)
      || /(^|_)(?:api|private|csrf|xsrf|access|refresh|identity|client)_(?:key|token|secret|id)(?:_|$)/.test(normalized);
  }

  function credentialFrameRememberTokenText(value, key) {
    try {
      const text = String(value == null ? '' : value).trim();
      if (!text || text.length > 8192) return;
      if (credentialFrameSensitiveKey(key)) credentialFrameRemember(text, 'token');
      const matches = text.match(/\b(?:ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|[A-Fa-f0-9]{32,}|[A-Za-z0-9_-]{40,})\b/g) || [];
      for (let i = 0; i < Math.min(matches.length, 12); i++) credentialFrameRemember(matches[i], 'token');
    } catch (_) {}
  }

  function credentialFrameSeedTokens() {
    if (credentialFrameTokensSeeded || !credentialFrameEnabled('blockTokenExfil')) return;
    credentialFrameTokensSeeded = true;
    try {
      for (const store of [window.localStorage, window.sessionStorage]) {
        if (!store) continue;
        const max = Math.min(Number(store.length) || 0, 160);
        for (let i = 0; i < max; i++) {
          const key = store.key(i);
          credentialFrameRememberTokenText(store.getItem(key), key);
        }
      }
    } catch (_) {}
    try {
      const cookies = String(document.cookie || '').split(';').slice(0, 160);
      for (const cookie of cookies) {
        const at = cookie.indexOf('=');
        if (at > 0) credentialFrameRememberTokenText(cookie.slice(at + 1), cookie.slice(0, at));
      }
    } catch (_) {}
  }

  function credentialFrameDataText(data) {
    try {
      if (data == null) return '';
      if (typeof data === 'string') return data.slice(0, 1048576);
      if (typeof URLSearchParams !== 'undefined' && data instanceof URLSearchParams) return data.toString().slice(0, 1048576);
      if (typeof FormData !== 'undefined' && data instanceof FormData) {
        const parts = [];
        data.forEach((value, key) => {
          if (parts.length < 160 && typeof value !== 'object') parts.push(String(key) + '=' + String(value));
        });
        return parts.join('&').slice(0, 1048576);
      }
      if (typeof Headers !== 'undefined' && data instanceof Headers) {
        const parts = [];
        data.forEach((value, key) => { if (parts.length < 160) parts.push(String(key) + ': ' + String(value)); });
        return parts.join('\n').slice(0, 1048576);
      }
      if (typeof ArrayBuffer !== 'undefined' && (data instanceof ArrayBuffer || ArrayBuffer.isView(data))) {
        if ((data.byteLength || 0) > 524288 || typeof TextDecoder === 'undefined') return '';
        return new TextDecoder('utf-8').decode(data).slice(0, 1048576);
      }
      if (typeof data === 'object') return JSON.stringify(data).slice(0, 1048576);
      return String(data).slice(0, 1048576);
    } catch (_) {
      return '';
    }
  }

  function credentialFrameHeadersText(headers) {
    try {
      if (Array.isArray(headers)) return headers.map(credentialFrameHeadersText).join('\n').slice(0, 1048576);
      if (typeof Headers !== 'undefined' && headers instanceof Headers) {
        const parts = [];
        headers.forEach((value, key) => { if (parts.length < 160) parts.push(String(key) + ': ' + String(value)); });
        return parts.join('\n').slice(0, 1048576);
      }
      if (headers && typeof headers === 'object') {
        return Object.keys(headers).slice(0, 160)
          .map((key) => String(key) + ': ' + String(headers[key])).join('\n').slice(0, 1048576);
      }
      return credentialFrameDataText(headers);
    } catch (_) {
      return '';
    }
  }

  function credentialFrameHasToken(text) {
    const haystack = String(text || '');
    if (haystack.length < 16) return false;
    if (/\b(?:ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|[A-Fa-f0-9]{32,}|[A-Za-z0-9_-]{40,})\b/.test(haystack)) return true;
    const pair = /(?:^|[?&\n{,;])\s*['"]?([A-Za-z0-9_-]{1,64})['"]?\s*(?:=|:)\s*['"]?(?:Bearer\s+)?([A-Za-z0-9_.-]{16,})/gi;
    let match;
    while ((match = pair.exec(haystack))) {
      if (credentialFrameSensitiveKey(match[1])) return true;
    }
    for (const [value, kind] of credentialFrameValues) {
      if (kind === 'token' && value.length >= 16
          && (haystack.indexOf(value) >= 0 || haystack.indexOf(encodeURIComponent(value)) >= 0)) return true;
    }
    return false;
  }

  /* LINKS A SERVER HANDED OUT.
     Allow exact issued media URLs or DASH templates only from readable HTTP(S) responses.
     Require the path and every token-like query value to match; same-site request echoes issue nothing. */
  const CREDENTIAL_FRAME_ISSUED_LIMIT = 3000;
  const CREDENTIAL_FRAME_SCAN_MAX = 2097152;
  const credentialFrameIssued = new Map();
  const credentialFrameIssuedPatterns = [];

  /* Judge query/fragment values as credentials. Paths often contain content IDs, so require a
     strong mixed-case/digit token shape there; JWTs and locally held secrets count anywhere. */
  function credentialFrameUrlHasToken(rawUrl, base) {
    const text = String(rawUrl || '');
    if (text.length < 16) return false;
    let parsed;
    try { parsed = new URL(text, base || undefined); } catch (_) { return credentialFrameHasToken(text); }
    if (/(?:^|[^A-Za-z0-9_-])ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(parsed.href)) return true;
    const tail = String(parsed.search || '') + String(parsed.hash || '');
    if (tail.length >= 16 && credentialFrameHasToken(tail)) return true;
    const runs = String(parsed.pathname || '').match(/[A-Za-z0-9_-]{40,}/g) || [];
    for (const run of runs) {
      if (/[A-Z]/.test(run) && /[a-z]/.test(run) && /[0-9]/.test(run)) return true;
    }
    for (const [value, kind] of credentialFrameValues) {
      if (kind === 'token' && value.length >= 16
          && (parsed.href.indexOf(value) >= 0 || parsed.href.indexOf(encodeURIComponent(value)) >= 0)) return true;
    }
    return false;
  }

  /* Every value in a link that could be a token: token shapes anywhere in it, the values
     of sensitive keys, and anything this frame holds as a credential. */
  function credentialFrameLinkParts(parsed, wholeLink) {
    const parts = [];
    const text = wholeLink ? parsed.href : String(parsed.search || '') + String(parsed.hash || '');
    const shapes = text.match(/ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|[A-Fa-f0-9]{32,}|[A-Za-z0-9_-]{40,}/g) || [];
    for (let i = 0; i < shapes.length && parts.length < 24; i++) parts.push(shapes[i]);
    for (const piece of [parsed.search, parsed.hash]) {
      try {
        for (const [key, value] of new URLSearchParams(String(piece || '').replace(/^[?#]/, ''))) {
          if (parts.length < 24 && credentialFrameSensitiveKey(key) && String(value || '').length >= 8) parts.push(String(value));
        }
      } catch (_) {}
    }
    for (const [value, kind] of credentialFrameValues) {
      if (kind === 'token' && value.length >= 8
          && (parsed.href.indexOf(value) >= 0 || parsed.href.indexOf(encodeURIComponent(value)) >= 0)) parts.push(value);
    }
    return parts;
  }

  /* Encrypted source lists may reveal no playlist URL. Permit plain GETs for .m3u8/.mpd on media pages unless they carry
     held credentials; segments, keys and subtitles still require response evidence. */
  const CREDENTIAL_FRAME_PLAYLIST_PATH = /\.(?:m3u8|m3u|mpd)$/i;
  function credentialFramePlaylistFallback(target, data, method, rawTarget) {
    try {
      if (data != null && data !== '') return false;
      if (method && !/^(?:GET|HEAD)$/i.test(String(method))) return false;
      if (!CREDENTIAL_FRAME_PLAYLIST_PATH.test(target.url.pathname)) return false;
      if (typeof document.getElementsByTagName !== 'function'
          || !(document.getElementsByTagName('video').length || document.getElementsByTagName('audio').length)) return false;
      const href = String(rawTarget || '');
      for (const [value, kind] of credentialFrameValues) {
        if (kind === 'token' && value.length >= 8
            && (href.indexOf(value) >= 0 || href.indexOf(encodeURIComponent(value)) >= 0)) return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function credentialFrameIssuedMatch(parsed) {
    try {
      const href = parsed.href.split('#')[0];
      const list = credentialFrameIssued.get(parsed.origin + parsed.pathname);
      if (list) {
        const parts = credentialFrameLinkParts(parsed, false);
        for (const issued of list) {
          if (parts.every((part) => issued.indexOf(part) >= 0 || issued.indexOf(encodeURIComponent(part)) >= 0)) return true;
        }
      }
      for (const pattern of credentialFrameIssuedPatterns) if (pattern.test(href)) return true;
    } catch (_) {}
    return false;
  }

  function credentialFrameRememberIssued(raw, base, echo) {
    try {
      const parsed = new URL(String(raw || '').trim(), base);
      if (!/^https?:$/.test(parsed.protocol)) return;
      const href = parsed.href.split('#')[0];
      if (!credentialFrameUrlHasToken(href)) return;
      if (echo) {
        for (const part of credentialFrameLinkParts(parsed, true)) if (echo.indexOf(part) >= 0) return;
      }
      const key = parsed.origin + parsed.pathname;
      let list = credentialFrameIssued.get(key);
      if (list) credentialFrameIssued.delete(key); else list = [];
      credentialFrameIssued.set(key, list);
      if (list.indexOf(href) < 0) {
        list.push(href);
        if (list.length > 8) list.shift();
      }
      while (credentialFrameIssued.size > CREDENTIAL_FRAME_ISSUED_LIMIT) {
        credentialFrameIssued.delete(credentialFrameIssued.keys().next().value);
      }
    } catch (_) {}
  }

  /* A DASH SegmentTemplate names every segment at once ($Number$, $Time$, ...); what was
     handed out is the template, so it is kept as an anchored pattern of itself. */
  function credentialFrameRememberTemplate(template, base) {
    try {
      const filled = String(template || '').replace(/\$\$/g, 'w0dollarx').replace(/\$[A-Za-z]+(?:%0\d+d)?\$/g, 'w0slotx');
      const href = new URL(filled, base).href.split('#')[0];
      if (href.indexOf('w0slotx') < 0) { credentialFrameRememberIssued(href.replace(/w0dollarx/g, '$'), base, ''); return; }
      if (!/^https?:/i.test(href)) return;
      const source = '^' + href.split('w0slotx').map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/?#&]*')
        .replace(/w0dollarx/g, '\\$') + '$';
      if (credentialFrameIssuedPatterns.length >= 200) credentialFrameIssuedPatterns.shift();
      credentialFrameIssuedPatterns.push(new RegExp(source));
    } catch (_) {}
  }

  function credentialFrameNoteIssued(text, responseUrl, request) {
    try {
      if (typeof text !== 'string' || !text || text.length > CREDENTIAL_FRAME_SCAN_MAX) return;
      let base;
      try { base = new URL(String(responseUrl || '')); } catch (_) { return; }
      if (!/^https?:$/.test(base.protocol)) return;
      const echo = request && request.sameParty ? String(request.url || '') + '\n' + String(request.body || '') : '';
      const head = text.slice(0, 4096);
      let found = 0;
      if (/^\s*#EXTM3U/.test(head)) {
        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length && found < 6000; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          if (line.charAt(0) !== '#') { found++; credentialFrameRememberIssued(line, base, echo); continue; }
          const uri = /URI="([^"]+)"/.exec(line);
          if (uri) { found++; credentialFrameRememberIssued(uri[1], base, echo); }
        }
      } else if (/<MPD[\s>]/.test(head)) {
        const unxml = (value) => String(value || '').replace(/&amp;/g, '&');
        const bases = [];
        const baseRe = /<BaseURL[^>]*>\s*([^<\s]+)\s*<\/BaseURL>/gi;
        let m;
        while ((m = baseRe.exec(text)) && bases.length < 20) {
          try { bases.push(new URL(unxml(m[1]), bases.length ? bases[bases.length - 1] : base)); } catch (_) {}
          try { bases.push(new URL(unxml(m[1]), base)); } catch (_) {}
        }
        if (!bases.length) bases.push(base);
        const attrRe = /\b(?:media|initialization|sourceURL)="([^"]+)"/g;
        while ((m = attrRe.exec(text)) && found < 2000) {
          found++;
          const value = unxml(m[1]);
          for (const b of bases) {
            if (value.indexOf('$') >= 0) credentialFrameRememberTemplate(value, b);
            else credentialFrameRememberIssued(value, b, echo);
          }
        }
      }
      if (text.indexOf('http') < 0) return;
      let flat = text;
      if (flat.indexOf('\\/') >= 0) flat = flat.replace(/\\\//g, '/');
      if (/\\u0026/i.test(flat)) flat = flat.replace(/\\u0026/gi, '&');
      if (flat.indexOf('&amp;') >= 0) flat = flat.replace(/&amp;/g, '&');
      /* Only links that could carry a token are looked at closely: a 1 MB feed of ordinary
         links costs a regex pass, not a URL parse per link. */
      const linkRe = /https?:\/\/[^\s"'<>`\\()[\]{}|^]+/g;
      const maybeToken = /[?#&;=][A-Za-z0-9_.%~-]{16,}|[A-Za-z0-9_-]{40,}|ey[A-Za-z0-9_-]{8,}\./;
      let link;
      let looked = 0;
      while ((link = linkRe.exec(flat)) && looked < 1000) {
        if (!maybeToken.test(link[0])) continue;
        looked++;
        credentialFrameRememberIssued(link[0], base, echo);
      }
    } catch (_) {}
  }

  function credentialFrameJsonText(value) {
    const out = [];
    let seen = 0;
    const walk = (v, depth) => {
      if (++seen > 20000 || depth > 12 || out.length > 2000) return;
      if (typeof v === 'string') { if (v.indexOf('://') >= 0 || v.indexOf('#EXTM3U') >= 0) out.push(v); return; }
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) walk(v[i], depth + 1); return; }
      for (const key in v) if (Object.prototype.hasOwnProperty.call(v, key)) walk(v[key], depth + 1);
    };
    try { walk(value, 0); } catch (_) {}
    return out.join('\n');
  }

  function credentialFrameTextualType(type) {
    return /mpegurl|dash\+xml|xml|json|javascript|text\/|vtt/i.test(String(type || ''));
  }

  function credentialFrameBufferText(buffer) {
    try {
      if (!buffer || (buffer.byteLength || 0) > CREDENTIAL_FRAME_SCAN_MAX || typeof TextDecoder === 'undefined') return '';
      return new TextDecoder('utf-8').decode(buffer);
    } catch (_) { return ''; }
  }

  /* A frame on a trusted service (a YouTube or Google embed) reads large JSON full of links,
     and every request it sends to its own family is trusted anyway; it keeps no record. */
  function credentialFrameRecords() {
    return credentialFrameEnabled('blockTokenExfil') && !credentialFrameTrustedHost(credentialFrameSourceHost());
  }

  function credentialFrameRequestOf(url, body) {
    if (credentialFrameTarget(url)) return { sameParty: false };
    return { sameParty: true, url: String(url || ''), body: credentialFrameDataText(body).slice(0, 65536) };
  }

  /* Notes what the frame's own reads return before the page gets it, so nothing is decoded twice. Event streams and media
     bodies are left alone. */
  function credentialFrameWatchResponse(response, url, body) {
    try {
      if (!response || typeof response.text !== 'function' || !/^https?:/i.test(String(response.url || ''))) return;
      const type = String((response.headers && response.headers.get && response.headers.get('content-type')) || '').toLowerCase();
      if (/event-stream|ndjson|^(?:image|video|audio|font)\//.test(type)) return;
      const request = credentialFrameRequestOf(url, body);
      const note = (text) => credentialFrameNoteIssued(text, response.url, request);
      const realText = response.text;
      const realJson = response.json;
      const realBuffer = response.arrayBuffer;
      const realClone = response.clone;
      response.text = function () { return realText.apply(this, arguments).then((text) => { note(text); return text; }); };
      /* json() is text() then a parse, as the browser's own is, so the scan reads the text it
         already has instead of walking the parsed object. */
      if (typeof realJson === 'function') {
        response.json = function () { return realText.apply(this, arguments).then((text) => { note(text); return JSON.parse(text); }); };
      }
      if (typeof realBuffer === 'function' && credentialFrameTextualType(type)) {
        response.arrayBuffer = function () { return realBuffer.apply(this, arguments).then((buffer) => { note(credentialFrameBufferText(buffer)); return buffer; }); };
      }
      if (typeof realClone === 'function') {
        response.clone = function () { const copy = realClone.apply(this, arguments); credentialFrameWatchResponse(copy, url, body); return copy; };
      }
    } catch (_) {}
  }

  /* XHR: a capturing listener on the request itself runs before the page's own
     onreadystatechange/onload, so the links are known before the page's handler asks for
     the next file. */
  function credentialFrameXhrDone() {
    try {
      if (this.readyState !== 4) return;
      /* Done -- loaded, failed or aborted, all end here -- so the listener goes with the
         request instead of outliving it; open() adds it again if the object is reused. */
      try { this.removeEventListener('readystatechange', credentialFrameXhrDone, true); } catch (_) {}
      if (!(this.status >= 200 && this.status < 400)) return;
      if (!credentialFrameRecords()) return;
      const state = credentialFrameXhrs.get(this) || {};
      const type = this.responseType;
      let text = '';
      if (type === '' || type === 'text') text = this.responseText;
      else if (type === 'json') text = credentialFrameJsonText(this.response);
      else if (type === 'arraybuffer' && credentialFrameTextualType(this.getResponseHeader && this.getResponseHeader('content-type'))) text = credentialFrameBufferText(this.response);
      else return;
      credentialFrameNoteIssued(text, this.responseURL, credentialFrameRequestOf(state.url, state.body));
    } catch (_) {}
  }

  function credentialFrameHasRemembered(text, wantedKind) {
    const haystack = String(text || '');
    if (!haystack) return false;
    let decoded = haystack;
    try { decoded = decodeURIComponent(haystack.replace(/\+/g, ' ')); } catch (_) {}
    let digitHaystack = '';
    for (const [value, kind] of credentialFrameValues) {
      if (kind !== wantedKind) continue;
      if (wantedKind === 'card') {
        if (!digitHaystack) digitHaystack = decoded.replace(/\D/g, '');
        if (digitHaystack.indexOf(value) >= 0) return true;
      } else if (haystack.indexOf(value) >= 0 || decoded.indexOf(value) >= 0
          || haystack.indexOf(encodeURIComponent(value)) >= 0) {
        return true;
      }
      try {
        for (let padding = 0; padding < 3; padding++) {
          const core = btoa('xx'.slice(0, padding) + value).slice(4, -4);
          if (core.length >= 10 && haystack.indexOf(core) >= 0) return true;
        }
      } catch (_) {}
    }
    return false;
  }

  function credentialFramePaymentRisk(target) {
    try {
      const host = target.host;
      const label = host.split('.')[0] || '';
      const rawIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || /^\[[0-9a-f:]+\]$/i.test(host);
      const odd = /^xn--/i.test(host)
        || /\.(?:cfd|sbs|top|xyz|click|link|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol)$/.test(host)
        || /^[a-f0-9]{12,}$/i.test(label);
      return target.url.protocol !== 'https:' && target.url.protocol !== 'wss:' || rawIp || odd;
    } catch (_) {
      return false;
    }
  }

  function credentialFrameNoteBlock(type, target, channel) {
    if (++credentialFrameBlocked > 40) return;
    emit(type, {
      dest: String(target && target.host || '').slice(0, 120),
      channel: String(channel || '').slice(0, 24),
      frame: true,
    });
  }

  /* A pixel or script address can carry skimmed card data in its query, URL-encoded. Only the card and
     password check applies here: signed image links are normal, so the token rule stays with the send paths. */
  function credentialFrameSrcBlocks(rawUrl, channel) {
    const raw = String(rawUrl || '');
    if (raw.length < 16) return false;
    const target = credentialFrameTarget(raw);
    if (!target) return false;
    let decoded = raw;
    try { decoded = decodeURIComponent(raw); } catch (_) {}
    credentialFrameScanFields(document, false);
    const text = raw + '\n' + decoded;
    const hasSecret = credentialFrameHasRemembered(text, 'card') || credentialFrameHasRemembered(text, 'password');
    if (hasSecret && credentialFrameEnabled('detectSkimmers') && !credentialFrameTrustedHost(target.host)) {
      credentialFrameNoteBlock('blocked_skimmer_exfil', target, channel);
      return true;
    }
    return false;
  }

  function credentialFrameBlocks(rawTarget, data, headers, channel, method) {
    const target = credentialFrameTarget(rawTarget);
    if (!target) return false;
    credentialFrameScanFields(document, false);
    credentialFrameSeedTokens();
    const bodyText = credentialFrameDataText(data);
    const headerText = credentialFrameHeadersText(headers);
    const text = String(rawTarget || '') + '\n' + bodyText + '\n' + headerText;
    const trusted = credentialFrameTrustedHost(target.host);
    /* A token in what is SENT (body, headers) always counts. One in the URL counts unless
       a server handed out that very link (see credentialFrameNoteIssued), or it is the
       playing page's own first playlist (credentialFramePlaylistFallback). */
    const tokenLeaves = credentialFrameHasToken(bodyText + '\n' + headerText)
      || (credentialFrameUrlHasToken(rawTarget, credentialFrameBaseUrl())
        && !credentialFrameIssuedMatch(target.url)
        && !credentialFramePlaylistFallback(target, data, method, rawTarget));
    if (credentialFrameEnabled('blockTokenExfil') && !trusted && tokenLeaves) {
      credentialFrameNoteBlock('blocked_token_exfil', target, channel);
      return true;
    }
    const hasCard = credentialFrameHasRemembered(text, 'card');
    const hasPassword = credentialFrameHasRemembered(text, 'password');
    if (hasCard && credentialFrameEnabled('paymentCardGuard') && credentialFramePaymentRisk(target)) {
      credentialFrameNoteBlock('blocked_payment_card_submit', target, channel);
      return true;
    }
    if ((hasCard || hasPassword) && credentialFrameEnabled('detectSkimmers') && !trusted) {
      credentialFrameNoteBlock('blocked_skimmer_exfil', target, channel);
      return true;
    }
    return false;
  }

  function credentialFrameFormData(form) {
    try { return new FormData(form); } catch (_) {}
    try {
      const pairs = [];
      const fields = form && form.querySelectorAll ? form.querySelectorAll('input,textarea,select') : [];
      const max = Math.min((fields && fields.length) || 0, 160);
      for (let i = 0; i < max; i++) pairs.push(String(fields[i].name || '') + '=' + String(fields[i].value || ''));
      return pairs.join('&');
    } catch (_) {
      return '';
    }
  }

  function credentialFrameFailXhr(xhr) {
    woTimeout(() => {
      try {
        const shadow = (name, value) => {
          try { Object.defineProperty(xhr, name, { configurable: true, value }); } catch (_) {}
        };
        shadow('readyState', 4);
        shadow('status', 0);
        shadow('statusText', '');
        shadow('responseURL', '');
        const makeEvent = (type) => {
          try { return new ProgressEvent(type); } catch (_) {
            try { return new Event(type); } catch (_) { return { type }; }
          }
        };
        for (const type of ['readystatechange', 'error', 'loadend']) {
          try { xhr.dispatchEvent(makeEvent(type)); } catch (_) {}
        }
      } catch (_) {}
    }, 0);
  }

  function installCredentialFrameGuard() {
    if (TOP_FRAME) return;
    woOn(document, 'input', (event) => {
      try { credentialFrameRememberField(event && event.target); } catch (_) {}
    }, true);

    try {
      if (typeof window.fetch === 'function') {
        const realFetch = window.fetch;
        window.fetch = function credentialFrameFetch(input, init) {
          let url = '';
          let body;
          try {
            url = typeof input === 'string' || input instanceof URL ? String(input) : input && input.url;
            body = init && init.body !== undefined ? init.body : input && input.body;
            const headers = [input && input.headers, init && init.headers];
            const method = (init && init.method) || (input && typeof input === 'object' && input.method) || 'GET';
            if (credentialFrameBlocks(url, body, headers, 'fetch', method)) {
              return Promise.reject(new DOMException('Blocked by WardenOne credential guard', 'SecurityError'));
            }
          } catch (_) {}
          const pending = realFetch.apply(this, arguments);
          try {
            if (credentialFrameRecords() && pending && typeof pending.then === 'function') {
              pending.then((response) => credentialFrameWatchResponse(response, url, body), () => {});
            }
          } catch (_) {}
          return pending;
        };
      }
    } catch (_) {}

    try {
      if (navigator && typeof navigator.sendBeacon === 'function') {
        const realBeacon = navigator.sendBeacon.bind(navigator);
        navigator.sendBeacon = function credentialFrameBeacon(url, data) {
          if (credentialFrameBlocks(url, data, null, 'beacon', 'POST')) return false;
          return realBeacon(url, data);
        };
      }
    } catch (_) {}

    try {
      if (window.XMLHttpRequest && XMLHttpRequest.prototype) {
        const realOpen = XMLHttpRequest.prototype.open;
        const realSetHeader = XMLHttpRequest.prototype.setRequestHeader;
        const realSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function credentialFrameXhrOpen(method, url) {
          credentialFrameXhrs.set(this, { url, method, headers: [] });
          try {
            if (typeof this.addEventListener === 'function') this.addEventListener('readystatechange', credentialFrameXhrDone, true);
          } catch (_) {}
          return realOpen.apply(this, arguments);
        };
        if (typeof realSetHeader === 'function') {
          XMLHttpRequest.prototype.setRequestHeader = function credentialFrameXhrHeader(name, value) {
            try {
              const state = credentialFrameXhrs.get(this);
              if (state && state.headers.length < 80) state.headers.push(String(name) + ': ' + String(value));
            } catch (_) {}
            return realSetHeader.apply(this, arguments);
          };
        }
        XMLHttpRequest.prototype.send = function credentialFrameXhrSend(body) {
          const state = credentialFrameXhrs.get(this) || { url: '', headers: [] };
          state.body = body;
          if (credentialFrameBlocks(state.url, body, state.headers, 'xhr', state.method)) {
            credentialFrameFailXhr(this);
            return undefined;
          }
          return realSend.apply(this, arguments);
        };
      }
    } catch (_) {}

    try {
      if (window.WebSocket && WebSocket.prototype && typeof WebSocket.prototype.send === 'function') {
        const realWebSocketSend = WebSocket.prototype.send;
        WebSocket.prototype.send = function credentialFrameWebSocketSend(data) {
          if (credentialFrameBlocks(this && this.url, data, null, 'websocket', 'SEND')) return undefined;
          return realWebSocketSend.apply(this, arguments);
        };
      }
    } catch (_) {}

    try {
      const srcBlocked = (value, channel) => {
        try { return credentialFrameSrcBlocks(value, channel); } catch (_) { return false; }
      };
      const guardSrc = (proto, prop, channel) => {
        const desc = proto && Object.getOwnPropertyDescriptor(proto, prop);
        if (!desc || typeof desc.set !== 'function' || !desc.configurable) return;
        const realSet = desc.set;
        Object.defineProperty(proto, prop, Object.assign({}, desc, {
          set: function credentialFrameSrcSet(value) {
            if (srcBlocked(value, channel)) return;
            return realSet.call(this, value);
          },
        }));
      };
      if (window.HTMLImageElement && HTMLImageElement.prototype) {
        guardSrc(HTMLImageElement.prototype, 'src', 'image');
        guardSrc(HTMLImageElement.prototype, 'srcset', 'image');
      }
      if (window.HTMLScriptElement && HTMLScriptElement.prototype) guardSrc(HTMLScriptElement.prototype, 'src', 'script');
      if (window.Element && Element.prototype && typeof Element.prototype.setAttribute === 'function') {
        const realSetAttribute = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function credentialFrameSetAttribute(name, value) {
          if (/^(?:src|srcset)$/i.test(String(name))
            && ((window.HTMLImageElement && this instanceof HTMLImageElement) || (window.HTMLScriptElement && this instanceof HTMLScriptElement))
            && srcBlocked(value, 'element')) return undefined;
          return realSetAttribute.apply(this, arguments);
        };
      }
    } catch (_) {}

    try {
      if (window.Storage && Storage.prototype && typeof Storage.prototype.setItem === 'function') {
        const realStorageSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function credentialFrameStorageSetItem(key, value) {
          if (credentialFrameEnabled('blockTokenExfil')) credentialFrameRememberTokenText(value, key);
          return realStorageSetItem.apply(this, arguments);
        };
      }
    } catch (_) {}

    try {
      if (window.HTMLFormElement && HTMLFormElement.prototype) {
        const realFrameSubmit = HTMLFormElement.prototype.submit;
        HTMLFormElement.prototype.submit = function credentialFrameSubmit() {
          credentialFrameScanFields(this, true);
          const action = this && this.action ? this.action : credentialFrameBaseUrl();
          if (credentialFrameBlocks(action, credentialFrameFormData(this), null, 'form')) return undefined;
          return realFrameSubmit.apply(this, arguments);
        };
      }
    } catch (_) {}

    woOn(document, 'submit', (event) => {
      try {
        const form = event && event.target;
        if (!form) return;
        credentialFrameScanFields(form, true);
        const action = form.action || credentialFrameBaseUrl();
        if (!credentialFrameBlocks(action, credentialFrameFormData(form), null, 'form')) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      } catch (_) {}
    }, true);
  }

  installCredentialFrameGuard();
  /* CREDENTIAL_FRAME_GUARD_END */

  // Tracker-frame cookie and storage guard.
  // This all-frame module owns the in-page half; the top-frame engine cannot reach it.
  // Restrict it to known trackers to preserve login/federation cookies on other embeds.
  const TRACKER_FRAME_HOSTS = [
    'scorecardresearch.com', 'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com',
    'doubleclick.net', 'googlesyndication.com', 'google-analytics.com', 'googletagmanager.com',
    'quantserve.com', 'adsrvr.org', 'adnxs.com', 'rubiconproject.com', 'openx.net',
    'pubmatic.com', 'bluekai.com', 'demdex.net', 'everesttech.net', 'hotjar.com',
    'fullstory.com', 'mouseflow.com',
  ];

  function isTrackerHost(host) {
    host = String(host || '').toLowerCase();
    while (host.charAt(host.length - 1) === '.') host = host.slice(0, -1);
    return TRACKER_FRAME_HOSTS.some((d) => host === d || host.endsWith('.' + d));
  }

  // A host framing itself is first-party to itself. What matters is cross-SITE
  // storage, so the embedder has to be a different site. If reading top is
  // refused, that refusal IS the cross-origin answer.
  function isCrossSiteFrame() {
    try {
      if (TOP_FRAME) return false;
      try {
        return baseDomain(window.top.location.hostname) !== baseDomain(location.hostname);
      } catch (_) {
        return true;
      }
    } catch (_) {
      return false;
    }
  }

  function isTrackerFrame() {
    return isCrossSiteFrame() && isTrackerHost(location.hostname);
  }

  function trackerCookiesBlocked() {
    try { return masterEnabled() && !!cfg().blockThirdPartyCookies; } catch (_) { return false; }
  }

  // Report routine third-party cookie blocks without a red badge. Cap repeated writes per frame.
  let trackerCookieLogged = 0;

  function noteTrackerCookieBlocked() {
    if (trackerCookieLogged >= 50) return;
    trackerCookieLogged++;
    try {
      emit('blocked_thirdparty_cookie', {
        scope: String(location.hostname || '').slice(0, 200),
        why: 'a known tracker in an embedded frame tried to store a cross-site cookie',
      });
    } catch (_) {}
  }

  let trackerStorageCleared = false;

  function clearTrackerFrameStorage() {
    if (trackerStorageCleared) return;
    try { if (!masterEnabled() || !cfg().blockSupercookies) return; } catch (_) { return; }
    if (!isTrackerFrame()) return;
    trackerStorageCleared = true;
    try { localStorage.clear(); } catch (_) {}
    try { sessionStorage.clear(); } catch (_) {}
    try { window.name = ''; } catch (_) {}
    try {
      String(document.cookie || '').split(';').forEach((pair) => {
        const name = pair.split('=')[0].trim();
        if (!name) return;
        const dead = '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
        try { document.cookie = name + dead; } catch (_) {}
        try { document.cookie = name + dead + ';domain=.' + baseDomain(location.hostname); } catch (_) {}
      });
    } catch (_) {}
    try {
      if (indexedDB && typeof indexedDB.databases === 'function') {
        indexedDB.databases().then((dbs) => {
          (dbs || []).forEach((db) => {
            try { if (db && db.name) indexedDB.deleteDatabase(db.name); } catch (_) {}
          });
        }).catch(() => {});
      }
    } catch (_) {}
  }

  // Installed at document_start to beat the frame's scripts. Decided per access: before config lands, or with the feature
  // off, the real cookie jar answers.
  if (isTrackerFrame()) {
    try {
      const native = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
      if (native && typeof native.get === 'function' && typeof native.set === 'function') {
        Object.defineProperty(document, 'cookie', {
          configurable: true,
          enumerable: true,
          get() { return trackerCookiesBlocked() ? '' : native.get.call(document); },
          set(v) {
            if (!trackerCookiesBlocked()) { native.set.call(document, v); return; }
            noteTrackerCookieBlocked();
          },
        });
      }
    } catch (_) {}
  }

  // Storage Access API.
  // Hook inside cross-origin frames: DNR and contentSettings cannot observe this API.
  // Deny known trackers, record other requests and reserve blanket refusal for the explicit switch.
  const SAA_DENIED = 'Storage access refused by WardenOne';

  function storageAccessEnabled() {
    try { return masterEnabled() && cfg().storageAccessGuard !== false; } catch (_) { return false; }
  }

  function refuseEveryStorageAccess() {
    try { return masterEnabled() && cfg().blockAllStorageAccess === true; } catch (_) { return false; }
  }

  // Inside its own frame a hidden embed still reports its layout size, so this
  // needs no access to the parent. A frame with no area is not showing anyone a
  // sign-in button.
  function frameHasNoArea() {
    try { return window.innerWidth <= 2 || window.innerHeight <= 2; } catch (_) { return false; }
  }

  // Chrome can grant storage access with no prompt, so a request with no recent press is the interesting case. Absent API
  // means no opinion.
  function hasTransientActivation() {
    try {
      const ua = navigator.userActivation;
      return !ua || typeof ua.isActive !== 'boolean' ? true : ua.isActive;
    } catch (_) {
      return true;
    }
  }

  function storageAccessSuspicions() {
    const out = [];
    try {
      if (isTrackerHost(location.hostname)) out.push('it belongs to a known tracker');
      if (!hasTransientActivation()) out.push('nothing was clicked or typed first');
      if (frameHasNoArea()) out.push('the frame is invisible');
    } catch (_) {}
    return out;
  }

  function noteStorageAccess(method, refused, why) {
    const detail = {
      // The embedded origin is the whole point of recording this: it is the one
      // party the top page cannot see and the user was never shown.
      host: String(location.hostname || '').slice(0, 200),
      method,
      why: why.join(', ') || 'an embedded third party asked for its cross-site cookies',
    };
    if (refused) emit('blocked_storage_access', detail);
    else if (why.length) emit('warned_storage_access', detail);
    else emit('detected_storage_access', detail);
  }

  function installStorageAccessGuard() {
    let proto;
    try { proto = window.Document && Document.prototype; } catch (_) { return; }
    if (!proto) return;

    // The embedded-frame side. Cross-site only: a same-site frame asking for its
    // own storage is not a third party by any definition that matters.
    if (isCrossSiteFrame() && typeof proto.requestStorageAccess === 'function') {
      const realRequest = proto.requestStorageAccess;
      proto.requestStorageAccess = function requestStorageAccess(...args) {
        if (!storageAccessEnabled()) return realRequest.apply(this, args);
        const why = storageAccessSuspicions();
        const refused = refuseEveryStorageAccess() || isTrackerHost(location.hostname);
        noteStorageAccess('requestStorageAccess', refused, why);
        // A rejected promise is the shape every caller already handles, because
        // the user has always been able to decline. Throwing synchronously, or
        // resolving with nothing, is not a refusal any page understands.
        if (refused) return Promise.reject(new DOMException(SAA_DENIED, 'NotAllowedError'));
        return realRequest.apply(this, args);
      };
    }

    // hasStorageAccess() takes no gesture and shows no prompt, so it is a silent
    // probe whose answer is itself a cross-site signal: it tells an embed whether
    // it has been granted before. Worth recording even when nothing is requested.
    if (isCrossSiteFrame() && typeof proto.hasStorageAccess === 'function') {
      const realHas = proto.hasStorageAccess;
      proto.hasStorageAccess = function hasStorageAccess(...args) {
        if (!storageAccessEnabled()) return realHas.apply(this, args);
        const refused = refuseEveryStorageAccess() || isTrackerHost(location.hostname);
        noteStorageAccess('hasStorageAccess', refused, refused ? ['it belongs to a known tracker'] : []);
        // Report the normal ungranted state when storage access is refused.
        if (refused) return Promise.resolve(false);
        return realHas.apply(this, args);
      };
    }

    // The other direction, and the one that is easy to forget: the TOP page can
    // ask on an embed's behalf. Same grant, same consequence, opposite caller.
    if (TOP_FRAME && typeof proto.requestStorageAccessFor === 'function') {
      const realFor = proto.requestStorageAccessFor;
      proto.requestStorageAccessFor = function requestStorageAccessFor(origin, ...rest) {
        if (!storageAccessEnabled()) return realFor.call(this, origin, ...rest);
        let host = '';
        try { host = new URL(String(origin)).hostname; } catch (_) { host = String(origin || '').slice(0, 200); }
        const tracker = isTrackerHost(host);
        const refused = refuseEveryStorageAccess() || tracker;
        const why = tracker ? ['it belongs to a known tracker'] : [];
        if (!hasTransientActivation()) why.push('nothing was clicked or typed first');
        const detail = {
          host: String(host || '').slice(0, 200),
          method: 'requestStorageAccessFor',
          why: why.join(', ') || 'this page asked for an embedded third party to get its cross-site cookies',
        };
        if (refused) emit('blocked_storage_access', detail);
        else if (why.length) emit('warned_storage_access', detail);
        else emit('detected_storage_access', detail);
        if (refused) return Promise.reject(new DOMException(SAA_DENIED, 'NotAllowedError'));
        return realFor.call(this, origin, ...rest);
      };
    }
  }

  // Installed at document_start, before the frame's own scripts run. The config
  // arrives later over postMessage, so every decision is made per call and the
  // wrappers fall straight through until it lands.
  installStorageAccessGuard();

  // ---- ClickFix clipboard guard, for frames (SEC-06) ----
  // Refuse matched clipboard commands here and ask the top engine to show its panel.
  // Keep patterns/doc-host exceptions aligned with src/content.js via test-frame-clickfix.js.
  const FRAME_CMD_PATTERNS = [
    /\b(?:powershell|pwsh)(?:\.exe)?\s+.{0,1200}?-(?:e|ec|en|enc|enco|encod|encode|encoded|encodedc|encodedco|encodedcom|encodedcomm|encodedcomma|encodedcomman|encodedcommand)\b/i,
    /\b(iwr|irm|invoke-(webrequest|expression)|iex)\b[\s\S]{0,1200}?\|\s*iex\b/i,
    /\b(?:iex|invoke-expression)\s*\(\s*(?:iwr|irm|invoke-webrequest)\b/i,
    /\bcurl\b[\s\S]{0,1200}?\|\s*(bash|sh|zsh)\b/i,
    /\bwget\b[\s\S]{0,1200}?\|\s*(bash|sh|zsh)\b/i,
    /\b(?:curl|wget)\b[^\r\n]{0,800}(?:-o|--output)\b[^\r\n]{0,300}(?:&&|;|\n)\s*(?:chmod\s+\+x\s+)?(?:\.\/|bash\b|sh\b|zsh\b|cmd(?:\.exe)?\b|powershell(?:\.exe)?\b|pwsh(?:\.exe)?\b)/i,
    /\bmshta(?:\.exe)?["']?\s+https?:/i,
    /\bregsvr32\b.{0,1200}\/i:/i,
    /\bcertutil\b.{0,1200}-urlcache/i,
    /\bbitsadmin\b.{0,1200}\/transfer/i,
    /\b(rundll32|msiexec)\b.{0,1200}https?:/i,
    /\b(?:powershell|pwsh)(?:\.exe)?\s+.{0,1200}(downloadstring|downloadfile|webclient|invoke-webrequest)/i,
    /\b(?:powershell|pwsh|cmd|conhost|mshta|msiexec|rundll32|wscript|cscript|forfiles|curl)(?:\.exe)?["']?\s[^\r\n]{0,1200}?(?:\s(?:#|::|&?\s?rem\s)[^\r\n]{0,60}?(?:[a-z]:\\|\\\\\w|captcha|not a robot|verification id|ray id)|\s{20}["']?(?:[a-z]:\\|\\\\\w))[^\r\n|<>]{2,260}\s*$/i
  ];
  const FRAME_CLICKFIX_DOC_HOST = /(^|\.)(developer\.mozilla\.org|developers\.google\.com|web\.dev|stackoverflow\.com|stackexchange\.com|github\.com|githubusercontent\.com|gitlab\.com|bitbucket\.org|codeberg\.org|sr\.ht|codepen\.io|codesandbox\.io|learn\.microsoft\.com|docs\.microsoft\.com|npmjs\.com|pypi\.org|crates\.io|pkg\.go\.dev|rubygems\.org|packagist\.org|nuget\.org|docs\.docker\.com|kubernetes\.io|go\.dev|rust-lang\.org|python\.org|nodejs\.org)$/i;
  function frameNormalizeClipboardText(text) {
    let value = String(text || '');
    try { value = value.normalize('NFKC'); } catch (_) {}
    return value.replace(/[\u00AD\u180E\u200B-\u200D\u2060\uFEFF]/g, '')
      .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
  }
  function frameCommandSample(text) {
    let t = frameNormalizeClipboardText(text);
    if (t.length < 8) return '';
    if (t.length > 65536) t = t.slice(0, 32768) + ' ' + t.slice(-32768);
    for (const re of FRAME_CMD_PATTERNS) {
      const m = t.match(re);
      if (m) return String(m[0] || '').slice(0, 160);
    }
    return '';
  }
  function frameClipboardGuardOn() {
    return !TOP_FRAME && masterEnabled() && cfg().commandPasteGuard !== false;
  }
  let frameClipboardReported = 0;
  // Returns true when the write must be refused.
  function frameClipboardHit(where, text) {
    if (!frameClipboardGuardOn()) return false;
    const sample = frameCommandSample(text);
    if (!sample) return false;
    // A documentation site embedded in a frame copying "curl ... | bash" is the one honest
    // false positive; the top-frame guard makes the same exception, by the same list.
    if (FRAME_CLICKFIX_DOC_HOST.test(location.hostname)) return false;
    if (frameClipboardReported < 3) {
      frameClipboardReported++;
      emit('blocked_command_paste_frame', {
        where: String(where || 'clipboard').slice(0, 40),
        sample,
        frameHost: String(location.hostname || '').slice(0, 120),
      });
    }
    return true;
  }
  function installFrameClipboardGuard() {
    if (TOP_FRAME) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        const realWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText = function (text) {
          const stable = String(text == null ? '' : text);
          if (frameClipboardHit('clipboard', stable)) {
            return Promise.reject(new DOMException('Blocked by WardenOne command-paste guard', 'NotAllowedError'));
          }
          return realWriteText(stable);
        };
      }
      if (navigator.clipboard && typeof navigator.clipboard.write === 'function') {
        const realWrite = navigator.clipboard.write.bind(navigator.clipboard);
        navigator.clipboard.write = function (items) {
          const list = Array.isArray(items) ? items : [];
          const texts = [];
          for (const item of list) {
            try {
              const types = item && Array.isArray(item.types) ? item.types : [];
              for (const type of types) {
                if (/^text\//i.test(String(type)) && typeof item.getType === 'function') texts.push(item.getType(type));
              }
            } catch (_) {}
          }
          if (!texts.length) return realWrite(items);
          return Promise.all(texts.map((p) => Promise.resolve(p).then((blob) => (blob && typeof blob.text === 'function' ? blob.text() : ''), () => '')))
            .then((values) => {
              if (values.some((v) => frameClipboardHit('clipboard', v))) {
                throw new DOMException('Blocked by WardenOne command-paste guard', 'NotAllowedError');
              }
              return realWrite(items);
            });
        };
      }
      if (typeof document.execCommand === 'function') {
        const realExec = document.execCommand.bind(document);
        document.execCommand = function (command) {
          if (String(command || '').toLowerCase() === 'copy') {
            let selected = '';
            try { selected = String(window.getSelection ? window.getSelection() : ''); } catch (_) {}
            try {
              const active = document.activeElement;
              if (active && typeof active.value === 'string' && typeof active.selectionStart === 'number') {
                selected += ' ' + active.value.slice(active.selectionStart, active.selectionEnd);
              }
            } catch (_) {}
            if (frameClipboardHit('clipboard (execCommand)', selected)) return false;
          }
          return realExec.apply(document, arguments);
        };
      }
      // A page that writes the clipboard from its own copy handler goes through setData.
      woOn(document, 'copy', (event) => {
        const transfer = event && event.clipboardData;
        if (!transfer || typeof transfer.setData !== 'function') return;
        const realSetData = transfer.setData.bind(transfer);
        transfer.setData = function (type, data) {
          if (/text/i.test(String(type || '')) && frameClipboardHit('copy event', String(data == null ? '' : data))) {
            try { event.preventDefault(); } catch (_) {}
            return realSetData(type, 'Blocked by WardenOne: this frame tried to copy a command to your clipboard.');
          }
          return realSetData(type, data);
        };
      }, true);
    } catch (_) {}
  }
  installFrameClipboardGuard();

  woOn(document, 'wo-key', (e) => {
    const d = e && e.detail;
    if (woKey || !d || typeof d.token !== 'string' || !d.token || typeof d.key !== 'string' || !/^[0-9a-f]{64}$/i.test(d.key) || __woAuth.pageCouldHaveRun(document)) return;
    token = d.token;
    woKey = __woAuth.key(d.key);
    flushEvents();
  });
  woOn(window, 'message', (event) => {
    if (event.source !== window) return;
    const msg = event.data || {};
    if (msg.source === 'wardenone' && msg.kind === 'dispose' && token && msg.token === token && woVerify('dispose', '', msg)) {
      woDispose();
      return;
    }
    if (msg.source === 'wardenone' && msg.kind === 'redirect-bootstrap' && token && msg.token === token
        && msg.overrides && typeof msg.overrides === 'object'
        && woVerify('redirect-bootstrap', JSON.stringify(msg.overrides), msg)) {
      if (!configReady()) popupBootstrapConfig = msg.overrides;
      sweepClickLayers();
      return;
    }
    if (msg.source === 'wardenone' && msg.kind === 'config' && token && msg.token === token) {
      const verified = __woAuth.config(msg, woKey, woLastSeq);
      if (!verified) return;
      woLastSeq = verified.seq;
      guardConfig = Object.assign({
        enabled: true,
        blockGesturelessNav: true,
        blockForcedPopups: true,
        strictPopupShield: true,
        blockPopupTricks: true,
    riskyAppLinks: true,
        blockTokenExfil: true,
        detectSkimmers: true,
        paymentCardGuard: true,
        gestureWindowMs: DEFAULT_WINDOW_MS,
      }, verified.overrides, { __configReady: true });
      popupBootstrapConfig = null;
      hideGooglePrompt();
      clearTrackerFrameStorage();
      sweepClickLayers();
    }
  }, true);
  /* In case the bridge ran first and its key found no listener here: ask once, now that the
     listeners above exist. The bridge answers only while no page script can be running. */
  try { document.dispatchEvent(new CustomEvent('wo-bridge-replay')); } catch (_) {}
}());

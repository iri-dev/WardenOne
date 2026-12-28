/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* ISOLATED-world bridge between MAIN-world guards and the extension worker.
   Authenticate relayed events and deliver worker-resolved configuration to the page modules. */
(function () {
  'use strict';

  const BRIDGE_VERSION = '1.0.4';
  if (window.__wardenOneBridgeVersion === BRIDGE_VERSION) {
    /* A same-version injection may replay config but must never reinstall listeners, even without a replay hook. */
    try {
      if (typeof window.__wardenOneBridgeReplay === 'function') window.__wardenOneBridgeReplay();
    } catch (_) {}
    return;
  }
  if (window.__wardenOneBridgeVersion) {
    /* Dispose the previous version before installing this bridge to avoid duplicate listeners and observers. */
    try {
      if (typeof window.__wardenOneBridgeDispose === 'function') window.__wardenOneBridgeDispose();
    } catch (_) {}
  }
  window.__wardenOneBridgeVersion = BRIDGE_VERSION;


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
  // Chrome events ignore AbortSignal; retain callback identities for removeListener during disposal.
  const woChromeListeners = [];
  const woOnMessage = (fn) => {
    try {
      chrome.runtime.onMessage.addListener(fn);
      woChromeListeners.push([chrome.runtime.onMessage, fn]);
    } catch (_) {}
    return fn;
  };

  /* Destroy overlays before aborting their handlers so keyboard traps, focus and self-heal watchers
     are released when Repair replaces this bridge. */
  const woOverlays = new Set();

  window.__wardenOneBridgeDispose = () => {
    /* Before anything is torn down, while focus restoration can still land somewhere real.
       Each destroy() deregisters itself, so the set is drained rather than iterated in place. */
    const overlays = Array.from(woOverlays);
    woOverlays.clear();
    for (const overlay of overlays) {
      try { overlay.destroy(); } catch (_) {}
    }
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
    const chromeHeld = woChromeListeners.splice(0, woChromeListeners.length);
    for (const [event, fn] of chromeHeld) {
      try { event.removeListener(fn); } catch (_) {}
    }
  };

  // The page-visible routing nonce is not a secret and cannot authenticate the sender (M27).
  // Treat token-only claims as forgeable; constrain them with worker corroboration,
  // sender checks, rate limits and input validation.
  const TOKEN = (function () {
    try {
      const a = new Uint32Array(4); crypto.getRandomValues(a);
      return Array.from(a, (n) => n.toString(36)).join('');
    } catch (_) { return String(Math.random()) + Date.now().toString(36); }
  })();

  // The postMessage nonce is public. MAIN-world authority uses a key handed over once at document_start and signed sequence
  // payloads. A late injection reloads the tab, as no private hand-off is left.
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

  const KEY = (function () {
    try {
      const b = new Uint8Array(32); crypto.getRandomValues(b);
      let out = '';
      for (let i = 0; i < b.length; i++) out += (b[i] < 16 ? '0' : '') + b[i].toString(16);
      return out;
    } catch (_) { return ''; }
  })();
  // The key goes to MAIN only before any page script can have run. A DOM snapshot cannot show that,
  // since a script can delete itself, so after the hand-off the bridge records every added node and
  // seals for good at the first that could run code. Extension-inserted styles are inert.
  const BRIDGE_INERT_TAG = /^(?:head|meta|title|link|style|base)$/;
  const pageCouldHaveRun = () => __woAuth.pageCouldHaveRun(document);
  const BRIDGE_FRESH = !pageCouldHaveRun();
  // A same-origin parent or opener can listen on this document without adding a node to it.
  // The start-up hand-off still goes out: same-origin player frames need their guards configured.
  const sameOriginRelative = (others) => others.some((other) => {
    try { return !!(other && other.document); } catch (_) { return false; }
  });
  let keySealed = !KEY || !BRIDGE_FRESH;
  let keyWatch = null;
  const inertNode = (node) => {
    if (!node || node.nodeType !== 1) return true;
    const all = [node].concat(Array.from(node.getElementsByTagName('*')));
    return all.length <= 64 && all.every((el) => BRIDGE_INERT_TAG.test(String(el.localName || '').toLowerCase())
      && !Array.from(el.attributes || []).some((attr) => /^on/i.test(String(attr.name || ''))));
  };
  const addsCode = (records) => records.some((record) => Array.from(record.addedNodes || []).some((node) => !inertNode(node)));
  const sealKey = () => {
    keySealed = true;
    if (keyWatch) { try { keyWatch.disconnect(); } catch (_) {} keyWatch = null; }
  };
  const keyOpen = () => {
    if (keySealed) return false;
    try {
      if ((keyWatch && addsCode(keyWatch.takeRecords())) || pageCouldHaveRun()) sealKey();
    } catch (_) { sealKey(); }
    return !keySealed;
  };
  /* Chrome keeps the initial blank window when a frame or popup navigates to a page of the same
     origin, so a same-origin ancestor or opener may have a listener on it before this bridge runs.
     A key handed out while one can reach this window cannot mute or quieten a notice. */
  let keySharedWithRelative = false;
  const sameOriginRelatives = () => {
    const others = [window.opener];
    try {
      for (let w = window; w !== window.top && others.length < 32;) { w = w.parent; others.push(w); }
    } catch (_) { return null; }
    return others;
  };
  /* Where the key may have been overheard, a signal that lifts a warning also needs the reader's
     own recent click in this frame, which a page cannot fake. */
  const keyTrustedNow = () => !keySharedWithRelative
    || !!(navigator.userActivation && navigator.userActivation.isActive);
  const deliverKey = () => {
    if (!keyOpen()) return false;
    const relatives = sameOriginRelatives();
    if (!relatives || sameOriginRelative(relatives)) keySharedWithRelative = true;
    try {
      document.dispatchEvent(new CustomEvent('wo-key', { detail: { token: TOKEN, key: KEY } }));
      return true;
    } catch (_) { return false; }
  };
  // The end of this bridge's start: every MAIN listener so far gets the key, then the watch begins.
  // Not the shared DOM watcher: a replay must read pending records at once, with takeRecords().
  const handOffKey = () => {
    const sent = deliverKey();
    if (!keySealed && !keyWatch) {
      try {
        keyWatch = woObserver((records) => {
          try { if (addsCode(records)) sealKey(); } catch (_) { sealKey(); }
        });
        keyWatch.observe(document, { childList: true, subtree: true });
      } catch (_) { sealKey(); }
    }
    return sent;
  };
  // For a MAIN module that starts after this bridge; never while a same-origin relative can reach it.
  const replayKey = () => (sameOriginRelative([window.parent !== window ? window.parent : null, window.opener])
    ? false : deliverKey());
  let authSeq = 0;
  // Sign a message in place: one counter for every kind, so a replayed message -- even a
  // genuine one from a minute ago -- fails on its sequence number.
  const signed = (kind, payload, message) => {
    authSeq += 1;
    message.seq = authSeq;
    message.mac = KEY ? __woAuth.hmac(KEY, authSeq + '\n' + kind + '\n' + String(payload)) : '';
    return message;
  };
  // A second MAC on a message signed() has already numbered, over a part only one reader needs,
  // bound to the same sequence number so it cannot be lifted onto another message. The readers
  // that ignore the part verify `mac` alone and never hash it.
  const signedPart = (kind, payload, message) => (KEY ? __woAuth.hmac(KEY, message.seq + '\n' + kind + '\n' + String(payload)) : '');
  const engineMac = (kind, text) => (KEY ? __woAuth.hmac(KEY, kind + '\n' + String(text)) : '');

  /* Authenticate security events, permission signals and media state with HMAC and monotonic sequences.
     A public routing token cannot authorize history, badge or warning updates. */
  const KEY_PADS = KEY ? __woAuth.key(KEY) : null;
  let badgeThemeResolved = null;
  let applyBadgeThemePreference = () => {};
  const badgeProtectionEvents = typeof WardenProtectionEvents === 'object' ? WardenProtectionEvents : null;
  const badgeControlsPanel = window === window.top && typeof WardenBadgeControls === 'object'
    ? WardenBadgeControls.create({ document, registry: badgeProtectionEvents, site: location.hostname,
      onActivity: snapshot => publishBadgeCounts(snapshot),
      send: (message, callback) => {
        try {
          if (!chrome.runtime.id) { callback({ ok: false, reloadRequired: true }); return; }
          chrome.runtime.sendMessage(message, result => {
            const error = chrome.runtime.lastError;
            callback(!error && result ? result : { ok: false, reloadRequired: !!error && /context invalidated/i.test(String(error.message || '')) });
          });
        } catch (_) { callback({ ok: false, reloadRequired: true }); }
      } }) : null;
  const EVENT_SOURCES = new Set(['engine', 'hardener', 'miner', 'bridge', 'adshield', 'realm', 'deferred']);
  const eventSeqSeen = Object.create(null);
  let deferredLastConfig = null;
  let deferredLastBadgeActivity = null;
  let deferredReady = false;
  const deferredConfigListeners = new Set();
  const deferredPendingToasts = [];
  const eventSigned = (d) => {
    const src = String((d && d.src) || '');
    const seq = Number(d && d.eseq);
    const type = String((d && d.type) || '');
    const detail = d && d.detail;
    if (!KEY_PADS || !EVENT_SOURCES.has(src) || !Number.isInteger(seq) || seq <= (eventSeqSeen[src] || 0)) return false;
    if (!__woAuth.same(d.emac, __woAuth.hmac(KEY_PADS, __woAuth.eventText(src, seq, type, detail)))) return false;
    eventSeqSeen[src] = seq;
    if (!deferredReady && (/^(?:blocked_|detected_|warned_)/.test(type) || type === 'behavioral_risk')) {
      deferredPendingToasts.push({ type, detail: detail && typeof detail === 'object' ? { ...detail } : detail });
      if (deferredPendingToasts.length > 32) deferredPendingToasts.shift();
    }
    if (badgeControlsPanel) badgeControlsPanel.observe(type, type === 'youtube_ads_removed' ? d.detail?.count : 1,
      type === 'detected_beacon' || type === 'detected_thirdparty_tracker' ? d.detail?.matched : undefined);
    return true;
  };
  let bridgeEventSeq = 0;
  function publishBadgeCounts(snapshot) {
    if (!KEY_PADS || !snapshot || !snapshot.current) return;
    const detail = { total: snapshot.current.total, networkAvailable: snapshot.current.networkAvailable === true };
    publishBadgeDisplay('badge_activity', detail);
  }
  function publishBadgeTheme() {
    if (badgeControlsPanel && badgeThemeResolved !== null) publishBadgeDisplay('badge_theme', { dark: badgeThemeResolved === 'dark' });
  }
  function publishBadgeDisplay(type, detail) {
    if (type === 'badge_activity' && detail) deferredLastBadgeActivity = detail;
    if (!KEY_PADS) return;
    bridgeEventSeq += 1;
    document.dispatchEvent(new CustomEvent('wo-badge-activity', { detail: { token: TOKEN, type, detail,
      src: 'bridge', eseq: bridgeEventSeq,
      emac: __woAuth.hmac(KEY_PADS, __woAuth.eventText('bridge', bridgeEventSeq, type, detail)) } }));
  }
  function installBadgeTheme() {
    if (!badgeControlsPanel) return;
    let selected = null, query = null;
    /* EyeShield runs in this world and says when it has turned the page dark. The badge keeps its
       dark style there whatever the appearance setting says: the light one sat on a black page as a
       pale smudge with faint lettering. */
    let pageDark = window.__wardenOneEyeShieldDark === true;
    const pageDarkChanged = (dark) => {
      if (pageDark === (dark === true)) return;
      pageDark = dark === true;
      if (selected !== null) apply();
    };
    window.__wardenOneBadgePageDark = pageDarkChanged;
    woHold({ disconnect() {
      applyBadgeThemePreference = () => {};
      if (window.__wardenOneBadgePageDark === pageDarkChanged) window.__wardenOneBadgePageDark = undefined;
      badgeControlsPanel.close();
    } });
    try { query = window.matchMedia('(prefers-color-scheme: dark)'); } catch (_) {}
    const apply = () => {
      badgeThemeResolved = pageDark || selected === 'dark' || selected === 'system' && query?.matches ? 'dark' : 'light';
      badgeControlsPanel.setTheme(badgeThemeResolved);
      publishBadgeTheme();
    };
    const choose = value => { selected = ['light', 'dark', 'system'].includes(value) ? value : 'light'; apply(); };
    applyBadgeThemePreference = choose;
    if (query?.addEventListener) woOn(query, 'change', () => { if (selected === 'system') apply(); });
    else if (query?.addListener) {
      const changed = () => { if (selected === 'system') apply(); };
      query.addListener(changed);
      woHold({ disconnect() { query.removeListener(changed); } });
    }
    if (bridgeSnapshot && Object.prototype.hasOwnProperty.call(bridgeSnapshot, 'appearance')) choose(bridgeSnapshot.appearance);
  }
  /* Only extension-owned notices are signed here. A page cannot call this isolated-world function
     or forge the resulting event, and the worker's popup event can now reach the page card. */
  const LOCAL_NOTICE_TYPES = new Set(['detected_manual_check', 'warned_new_shop', 'warned_free_trial', 'blocked_countdown', 'blocked_popup',
    'blocked_gestureless_nav', 'blocked_meta_refresh', 'blocked_redirect_chain']);
  const dispatchLocalNotice = (type, detail) => {
    if (!KEY_PADS || !LOCAL_NOTICE_TYPES.has(String(type || ''))) return false;
    bridgeEventSeq += 1;
    const safe = boundedBridgeDetail(detail || {});
    if (safe.url) safe.url = String(detail.url).slice(0, 2048);
    try {
      document.dispatchEvent(new CustomEvent('wo-event', { detail: {
        token: TOKEN, type, detail: safe, src: 'bridge', eseq: bridgeEventSeq,
        emac: __woAuth.hmac(KEY_PADS, __woAuth.eventText('bridge', bridgeEventSeq, type, safe)),
      } }));
      return true;
    } catch (_) { return false; }
  };
  const dispatchWarningDecision = (id, decisionId) => {
    if (!KEY_PADS || id !== 'wo-paste-warn' || !Number.isSafeInteger(decisionId) || decisionId < 1) return false;
    bridgeEventSeq += 1;
    const type = 'warning_decision';
    const detail = { id, decisionId };
    try {
      document.dispatchEvent(new CustomEvent('wo-event', { detail: {
        token: TOKEN, type, detail, src: 'bridge', eseq: bridgeEventSeq,
        emac: __woAuth.hmac(KEY_PADS, __woAuth.eventText('bridge', bridgeEventSeq, type, detail)),
      } }));
      return true;
    } catch (_) { return false; }
  };
  try { Object.defineProperty(window, '__wardenOneLocalNotice', { value: dispatchLocalNotice, configurable: true }); } catch (_) {}
  let permSignalSeqSeen = 0;
  const permissionSignalSigned = (d) => {
    const seq = Number(d && d.pseq);
    if (!KEY_PADS || !Number.isInteger(seq) || seq <= permSignalSeqSeen) return false;
    const body = Object.assign({}, d);
    delete body.token; delete body.pseq; delete body.pmac;
    if (!__woAuth.same(d.pmac, __woAuth.hmac(KEY_PADS, 'permission\n' + seq + '\n' + __woAuth.canon(body, 0)))) return false;
    permSignalSeqSeen = seq;
    return true;
  };
  let pageNoticeSeqSeen = 0;
  const pageNoticeSigned = (kind, data, extra) => {
    const seq = Number(data && data.seq);
    if (!KEY_PADS || !Number.isInteger(seq) || seq <= pageNoticeSeqSeen) return false;
    if (!__woAuth.same(data.mac, __woAuth.hmac(KEY_PADS, kind + '\n' + seq + '\n' + String(extra || '')))) return false;
    pageNoticeSeqSeen = seq;
    return true;
  };
  const BRIDGE_RATE = Object.create(null);
  function bridgeRateOk(bucket, max, windowMs) {
    const key = String(bucket || 'message');
    const now = Date.now();
    const start = now - (Number(windowMs) || 60000);
    const hits = Array.isArray(BRIDGE_RATE[key]) ? BRIDGE_RATE[key].filter((t) => t > start) : [];
    if (hits.length >= (Number(max) || 60)) {
      BRIDGE_RATE[key] = hits;
      return false;
    }
    hits.push(now);
    BRIDGE_RATE[key] = hits;
    return true;
  }

  /* This isolated bridge owns hand-hidden rules, including when AdShield is off
     or the site is allowlisted. Hidden edits never use the forgeable MAIN relay. */
  function bridgeSafeUserSelector(value, sheet) {
    const selector = String(value || '').trim();
    if (!selector || selector.length > 400 || /[{}<;@\\]/.test(selector)) return '';
    if (selector.indexOf('/*') >= 0 || selector.indexOf('*/') >= 0) return '';
    for (let i = 0; i < selector.length; i++) if (selector.charCodeAt(i) < 0x20) return '';
    if (/^(html|body|:root|\*)$/i.test(selector)) return '';
    try {
      /* CSS recovery can accept an unterminated selector but consume its body.
         Require the hide declaration to survive before using the parsed selector. */
      sheet.insertRule(selector + '{display:none!important;}', 0);
      const rule = sheet.cssRules[0];
      const canonical = rule.style && rule.style.length === 1
        && rule.style.getPropertyValue('display') === 'none'
        && rule.style.getPropertyPriority('display') === 'important' ? rule.selectorText : '';
      sheet.deleteRule(0);
      return canonical || '';
    } catch (_) { return ''; }
  }
  function bridgeApplyUserHidden(list) {
    try {
      const values = Array.isArray(list) ? list : [];
      const sheet = values.length ? new CSSStyleSheet() : null;
      const selectors = values.map((value) => bridgeSafeUserSelector(value, sheet)).filter(Boolean).slice(0, 100);
      let style = document.querySelector('style[data-wardenone-user-hidden="true"]');
      if (!style) {
        style = document.createElement('style');
        style.id = 'wo-user-hidden';
        style.setAttribute('data-wardenone-user-hidden', 'true');
        (document.head || document.documentElement).appendChild(style);
      }
      style.textContent = selectors.map((selector) => selector + '{display:none!important;}').join('\n');

      /* Undo must clear the Zapper's hide attribute as well as its stylesheet, allowing deleted rules to reveal elements
         without reloading. */
      try {
        const marked = document.querySelectorAll('[data-wardenone-zapped="true"]');
        for (let i = 0; i < marked.length; i++) {
          const node = marked[i];
          let stillHidden = false;
          for (let j = 0; j < selectors.length; j++) {
            try { if (node.matches(selectors[j])) { stillHidden = true; break; } } catch (_) {}
          }
          if (!stillHidden) node.removeAttribute('data-wardenone-zapped');
        }
      } catch (_) {}
    } catch (_) {}
  }
  /* The initial rules arrive with the config (content-config-get answers with a hidden list), so
     this separate round trip is only for a refresh after the reader edits the list. Every
     frame used to make it at document_start as well -- one of the two channels each child
     frame opened before doing anything, which PERF-02's fixture put at about a millisecond
     per frame. */
  function bridgeLoadUserHidden() {
    try {
      if (!/^https?:$/.test(location.protocol) || !location.hostname) return;
      chrome.runtime.sendMessage({ kind: 'hidden-list', hostname: location.hostname }, (res) => {
        void chrome.runtime.lastError;
        if (!res || !res.ok) return;
        bridgeApplyUserHidden(res.inherited);
      });
    } catch (_) {}
  }
  /* Chrome fires no event when a context menu opens, so tell the worker which site "Block this site" should name. */
  woOn(window, 'contextmenu', (event) => {
    if (!event.isTrusted) return;
    try {
      const nodes = event.composedPath().filter(node => node && node.nodeType === 1).slice(0, 12);
      let srcUrl = '', mediaType = '';
      for (const node of nodes) {
        if (/^(IMG|VIDEO|AUDIO)$/.test(node.tagName)) {
          srcUrl = node.currentSrc || node.src || node.poster || '';
          mediaType = node.tagName.toLowerCase() === 'img' ? 'image' : node.tagName.toLowerCase();
        } else {
          const background = getComputedStyle(node).backgroundImage;
          const match = /^url\(["']?(.*?)["']?\)$/.exec(background);
          if (match) { srcUrl = match[1]; mediaType = 'image'; }
        }
        if (srcUrl) break;
      }
      window.__wardenOneMenuContext = {
        at: Date.now(), selectionText: String(window.getSelection() || '').slice(0, 16000),
        srcUrl: String(srcUrl).slice(0, 65536), mediaType,
      };
    } catch (_) {}
    try {
      chrome.runtime.sendMessage({ kind: 'menu-opening', pageUrl: location.href },
        () => { void chrome.runtime.lastError; });
    } catch (_) {}
  }, true);

  woOnMessage((msg) => {
    if (!msg || msg.kind !== 'hidden-rules-refresh') return;
    bridgeLoadUserHidden();
  });

  // MAIN-world events are visible to the page and must be treated as untrusted.
  // Keep useful diagnostics, but never let a page enqueue megabytes of nested
  // data into extension messaging/history storage.
  function boundedBridgeDetail(value) {
    const seen = new WeakSet();
    const budget = { chars: 0 };
    const copy = (input, depth) => {
      if (input == null || typeof input === 'boolean') return input;
      if (typeof input === 'number') return Number.isFinite(input) ? input : 0;
      if (typeof input === 'string') {
        const text = input.slice(0, 600);
        budget.chars += text.length;
        return budget.chars <= 6000 ? text : '';
      }
      if (depth >= 2 || (typeof input !== 'object' && !Array.isArray(input))) return undefined;
      if (seen.has(input)) return undefined;
      seen.add(input);
      if (Array.isArray(input)) {
        const out = [];
        for (let i = 0; i < input.length && i < 16 && budget.chars <= 6000; i++) {
          const item = copy(input[i], depth + 1);
          if (item !== undefined) out.push(item);
        }
        return out;
      }
      const out = {};
      let count = 0;
      for (const key of Object.keys(input)) {
        if (count++ >= 24 || budget.chars > 6000) break;
        const cleanKey = String(key).slice(0, 80);
        budget.chars += cleanKey.length;
        let item;
        try { item = copy(input[key], depth + 1); } catch (_) { item = undefined; }
        if (item !== undefined) out[cleanKey] = item;
      }
      return out;
    };
    try { return copy(value, 0); } catch (_) { return null; }
  }

  function redirectReviewDetail(detail) {
    if (!detail || typeof detail.url !== 'string' || !detail.url || detail.url.length > 2048) return null;
    return {
      url: detail.url,
      why: String(detail.why || '').slice(0, 180),
      kind: String(detail.kind || '').slice(0, 40),
    };
  }

  function pageTargetOrigin() {
    try {
      if ((location.protocol === 'http:' || location.protocol === 'https:') && location.origin && location.origin !== 'null') {
        return location.origin;
      }
    } catch (_) {}
    return '*';
  }

  function postToPage(message) {
    try { window.postMessage(message, pageTargetOrigin()); } catch (_) {}
  }

  function publicSafeBrowsingResult(res) {
    const r = res && typeof res === 'object' ? res : { ok: false, error: 'No Safe Browsing response' };
    return {
      ok: !!r.ok,
      enabled: !!r.enabled,
      hit: !!r.hit,
      warning: !!r.warning,
      cached: !!r.cached,
      timeout: !!r.timeout,
      error: r.error ? String(r.error).slice(0, 120) : '',
    };
  }

  const WO_MODAL = {
    overlay: (align) => 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(61,42,82,.48)!important;color:#3d2a52!important;padding:24px!important;font-family:Nunito,system-ui,sans-serif!important;text-align:' + (align || 'left') + '!important;backdrop-filter:blur(10px) saturate(1.2)!important;-webkit-backdrop-filter:blur(10px) saturate(1.2)!important;',
    panel: (width, gap) => 'all:initial!important;box-sizing:border-box!important;display:flex!important;flex-direction:column!important;gap:' + (gap || '13px') + '!important;max-width:' + (width || '680px') + '!important;width:min(' + (width || '680px') + ',calc(100vw - 32px))!important;border:1px solid #cfa9e2!important;border-radius:16px!important;background:#faf2fe!important;color:#3d2a52!important;padding:22px!important;box-shadow:0 24px 90px rgba(120,55,160,.32)!important;font-family:Nunito,system-ui,sans-serif!important;',
    title: 'all:initial!important;color:#3d2a52!important;font:700 18px/1.25 Nunito,system-ui,sans-serif!important;',
    body: 'all:initial!important;color:#5f456f!important;font:600 14px/1.5 Nunito,system-ui,sans-serif!important;',
    meta: 'all:initial!important;color:#7a5f93!important;font:700 12px/1.45 Nunito,system-ui,sans-serif!important;background:#ede1f8!important;border:1px solid rgba(176,106,212,.22)!important;border-radius:9px!important;padding:9px 10px!important;word-break:break-word!important;',
    actions: (justify) => 'all:initial!important;display:flex!important;gap:9px!important;justify-content:' + (justify || 'flex-end') + '!important;flex-wrap:wrap!important;font-family:Nunito,system-ui,sans-serif!important;',
    status: 'all:initial!important;color:#7a5f93!important;font:700 12px/1.4 Nunito,system-ui,sans-serif!important;min-height:16px!important;',
    tag: (risk) => 'all:initial!important;align-self:flex-start!important;border-radius:999px!important;background:' + (/^high$/i.test(String(risk || '')) ? '#b3261e' : '#783593') + '!important;color:#fff!important;padding:4px 9px!important;font:700 11px/1 Nunito,system-ui,sans-serif!important;',
    button: (primary, size) => 'all:initial!important;box-sizing:border-box!important;border:' + (primary ? 'none' : '1px solid rgba(176,106,212,.38)') + '!important;background:' + (primary ? 'linear-gradient(135deg,#b06ad4,#e07ab0)' : 'rgba(61,42,82,.06)') + '!important;color:' + (primary ? '#fff' : '#5f456f') + '!important;cursor:pointer!important;border-radius:9px!important;padding:10px 14px!important;font:700 ' + (size || '12px') + '/1 Nunito,system-ui,sans-serif!important;box-shadow:' + (primary ? '0 8px 20px rgba(157,84,201,.26)' : 'none') + '!important;',
  };

  function bridgePrivateOrLocalHost(host) {
    const h = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (!h || h.includes('%')) return true;
    if (/^(localhost|0\.0\.0\.0|127(?:\.\d{1,3}){0,3}|::1)$/i.test(h)) return true;
    const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]), b = Number(ipv4[2]), c = Number(ipv4[3]), d = Number(ipv4[4]);
      if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true;
      if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a === 192 && b === 0 && c === 2) return true;
      if (a === 198 && (b === 18 || b === 19)) return true;
      if (a === 198 && b === 51 && c === 100) return true;
      if (a === 203 && b === 0 && c === 113) return true;
      return false;
    }
    if (h.includes(':')) return true;
    if (!h.includes('.')) return true;
    const tld = h.split('.').pop();
    return /^(local|localhost|lan|home|internal|intranet|corp|test|invalid|example)$/i.test(tld);
  }

  // normalizeBridgeHost is pure but builds a URL each time, and sendConfig repeats it, so answers are kept. Bounded against
  // very large user lists.
  const NORMALIZED_HOST_CACHE = new Map();
  const NORMALIZED_HOST_CACHE_MAX = 12000;
  function normalizeBridgeHost(value) {
    const key = typeof value === 'string' ? value : String(value || '');
    const cached = NORMALIZED_HOST_CACHE.get(key);
    if (cached !== undefined) return cached;
    const computed = normalizeBridgeHostUncached(value);
    if (NORMALIZED_HOST_CACHE.size >= NORMALIZED_HOST_CACHE_MAX) NORMALIZED_HOST_CACHE.clear();
    NORMALIZED_HOST_CACHE.set(key, computed);
    return computed;
  }

  // Lowercase DNS hosts can skip URL parsing. Numeric final labels and punycode retain parser validation;
  // test-bridge-host-lists.js checks equivalence.
  function hostParsesAsItself(raw) {
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(raw) || raw.indexOf('xn--') !== -1) return false;
    return !/^(?:[0-9]+|0x[0-9a-f]*)$/.test(raw.slice(raw.lastIndexOf('.') + 1));
  }

  function normalizeBridgeHostUncached(value) {
    let raw = String(value || '').trim();
    if (!raw || raw.length > 512) return '';
    try {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
        const u = new URL(raw);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
        raw = u.hostname;
      } else if (!hostParsesAsItself(raw)) {
        raw = new URL('https://' + raw).hostname;
      }
    } catch (_) {
      if (/[/?#]/.test(raw)) return '';
    }
    const h = regDomain(raw.toLowerCase().replace(/^\.+|\.+$/g, ''));
    if (!h || h.length > 253 || h.includes('*') || h.includes('%') || h.includes('/') || h.includes('\\')) return '';
    if (!/^[a-z0-9.-]+$/i.test(h) || h.includes('..') || bridgePrivateOrLocalHost(h)) return '';
    const labels = h.split('.');
    if (labels.length < 2) return '';
    if (labels.some((label) => !label || label.length > 63 || /^-|-$/.test(label))) return '';
    return h;
  }

  function sanitizeBridgeHostList(list, limit) {
    const out = [];
    const seen = new Set();
    const max = Math.max(1, Math.min(Number(limit) || 1000, 5000));
    (Array.isArray(list) ? list : []).forEach((item) => {
      if (out.length >= max) return;
      const h = normalizeBridgeHost(item);
      if (!h || seen.has(h)) return;
      seen.add(h);
      out.push(h);
    });
    return out;
  }

  // Hand the token to the main world once, immediately. content.js captures the
  // first token it sees at document_start and locks it in.
  postToPage({ source: 'wardenone-handshake', token: TOKEN });

  // Only the top-frame engine reads these host lists. Child frames must not fetch, normalize or authenticate unused copies.
  const BRIDGE_TOP_FRAME = window === window.top;
  let learnedGrabberDomains = [];
  let supplementalLists = { adultDomainsExtra: [], grabberDomainsExtra: [], trustedPaymentHostsExtra: [] };
  let bridgeConfig = {};
  let bridgeConfigReady = false;
  // This frame's own site as the worker computed it from the complete suffix list, '' until the
  // config answer names it. The guard's same-party test reads it from the signed config (SEC-07).
  let bridgeFrameSite = '';

  // ---- Shared DOM watcher ----
  // Share one observer across independent subscribers; disconnect only when the last leaves.
  // Allow later subscriptions to reconnect, and retain addedNodes for Script Drift.
  const domWatchers = new Set();
  const domElementWatchers = new Set();
  let domObserver = null;
  let domWatchPending = false;

  function domWatchStart() {
    if (domObserver || !domWatchers.size) return;
    const root = document.documentElement;
    if (!root) {
      // A document whose element is not up yet at document_start. Try once more.
      if (domWatchPending) return;
      domWatchPending = true;
      try {
        woOn(document, 'DOMContentLoaded', () => {
          domWatchPending = false;
          domWatchStart();
        }, { once: true });
      } catch (_) { domWatchPending = false; }
      return;
    }
    try {
      domObserver = woObserver((records) => {
        let structural = false;
        if (domElementWatchers.size) {
          structural = domRecordsHaveElementMutation(records);
          if (!structural && domElementWatchers.size === domWatchers.size) return;
        }
        // Snapshot the set: a subscriber may unsubscribe from inside its own
        // callback (the login-age watcher does), and one throwing must not stop the
        // rest from being told.
        for (const fn of Array.from(domWatchers)) {
          if (!structural && domElementWatchers.has(fn)) continue;
          try { fn(records); } catch (_) {}
        }
      });
      domObserver.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['type'],
      });
    } catch (_) {
      domObserver = null;
    }
  }

  function domWatchStop() {
    if (!domObserver) return;
    try { domObserver.disconnect(); } catch (_) {}
    domObserver = null;
  }

  // Returns an unsubscribe function. Safe to call more than once.
  function domWatch(fn, elementsOnly) {
    if (typeof fn !== 'function') return function () {};
    domWatchers.add(fn);
    if (elementsOnly) domElementWatchers.add(fn);
    domWatchStart();
    let released = false;
    return function () {
      if (released) return;
      released = true;
      domWatchers.delete(fn);
      domElementWatchers.delete(fn);
      if (!domWatchers.size) domWatchStop();
    };
  }

  /* Selector checks need an added or removed element, or an input turning into a password field, not text changes. Removals
     count, so owned warnings can be put back. */
  function domRecordsHaveElementMutation(records) {
    for (const record of records || []) {
      if (record && record.type === 'attributes' && record.attributeName === 'type'
          && record.target && String(record.target.tagName || '').toUpperCase() === 'INPUT') {
        return true;
      }
      const added = (record && record.addedNodes) || [];
      for (let i = 0; i < added.length; i++) {
        if (added[i] && added[i].nodeType === 1) return true;
      }
      const removed = (record && record.removedNodes) || [];
      for (let i = 0; i < removed.length; i++) {
        if (removed[i] && removed[i].nodeType === 1) return true;
      }
    }
    return false;
  }

  // Direct SCRIPT additions include inline code; only outer roots need descendant queries.
  function scriptDriftBatchHasScript(records) {
    const added = [];
    for (const record of records || []) {
      const nodes = (record && record.addedNodes) || [];
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (!node || node.nodeType !== 1) continue;
        const tag = node.tagName;
        if (tag === 'SCRIPT' || (tag && tag.length === 6 && tag.toLowerCase() === 'script')) return true;
        added.push(node);
      }
    }
    if (!added.length) return false;
    if (added.length === 1) return !!(added[0].querySelector && added[0].querySelector('script[src]'));
    const inBatch = new Set(added);
    const clear = new Set();
    const chain = [];
    for (const node of inBatch) {
      let parent = node.parentElement;
      chain.length = 0;
      while (parent && !inBatch.has(parent) && !clear.has(parent)) {
        chain.push(parent);
        parent = parent.parentElement;
      }
      if (parent && inBatch.has(parent)) continue;
      for (const ancestor of chain) clear.add(ancestor);
      if (node.querySelector && node.querySelector('script[src]')) return true;
    }
    return false;
  }

  // Page-owned selectors and IDs cannot authorize WardenOne controls.
  // Keep direct node references in closed shadow roots; public host markers
  // remain labels for styling and exclusions, never credentials.
  const WO_OWNED_HOST_STYLE = 'all:initial!important;position:fixed!important;inset:auto!important;'
    + 'z-index:2147483647!important;';

  // Apply focus outlines inline: the buttons’ inline all:initial!important defeats stylesheet rules.
  // Use currentColor for forced-colors mode. Bind inside the shadow root so focus targets
  // are not retargeted to the host.
  function woFocusRing(scope) {
    let painted = null;
    const drop = () => {
      if (!painted) return;
      try {
        painted.style.removeProperty('outline');
        painted.style.removeProperty('outline-offset');
      } catch (_) {}
      painted = null;
    };
    const paint = (el) => {
      drop();
      if (!el || !el.style) return;
      // The surrounding text color contrasts with the card; a filled button's own text color may not.
      let color = 'currentColor';
      try { color = getComputedStyle(el.parentElement).color || color; } catch (_) {}
      try {
        el.style.setProperty('outline', '3px solid ' + color, 'important');
        el.style.setProperty('outline-offset', '2px', 'important');
        painted = el;
      } catch (_) {}
    };
    // :focus-visible is the browser's own answer to "did a keyboard put focus here?", so ask it
    // rather than reimplementing the heuristic. A mouse click should not leave a ring behind.
    const onIn = (e) => {
      const target = e && e.target;
      let visible = true;
      try { visible = !target.matches || target.matches(':focus-visible'); } catch (_) {}
      if (visible) paint(target);
      else drop();
    };
    const onOut = () => drop();
    try {
      scope.addEventListener('focusin', onIn, true);
      scope.addEventListener('focusout', onOut, true);
    } catch (_) {}
    return {
      paint,
      release() {
        drop();
        try {
          scope.removeEventListener('focusin', onIn, true);
          scope.removeEventListener('focusout', onOut, true);
        } catch (_) {}
      },
    };
  }

  function woOwnedOverlay(id) {
    let host = null;
    let shadow = null;
    let unwatch = null;
    let gone = false;
    let restoreFocusTo = null;
    let trapHandler = null;
    let focusRing = null;
    let dialogFocus = null;

    const container = () => document.body || document.documentElement || null;

    function build() {
      host = document.createElement('div');
      try {
        host.id = id;
        host.setAttribute('data-wo-ui', '1');
        host.setAttribute('style', WO_OWNED_HOST_STYLE);
      } catch (_) {}
      // If attachShadow is unavailable or the page has broken it, fall back to rendering into
      // the host directly. That is the old, weaker arrangement rather than no warning at all --
      // for the interstitials, being removable beats being invisible.
      try {
        shadow = host.attachShadow({ mode: 'closed' });
      } catch (_) {
        shadow = host;
      }
      return shadow;
    }

    function place() {
      const parent = container();
      if (!parent || !host) return false;
      try {
        if (host.parentNode !== parent) {
          parent.appendChild(host);
          // Re-parenting drops focus from a closed shadow tree. A page can remove a
          // warning host, so restoring the host also has to restore its modal focus.
          if (dialogFocus) {
            try { dialogFocus.focus(); } catch (_) { try { host.focus(); } catch (_) {} }
          }
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    const api = {
      // The shadow root to render into. Built on first use.
      root() { return shadow || build(); },
      // The node identity check: only nodes we created live in our shadow root.
      owns(node) {
        if (!node || !shadow) return false;
        try {
          // getRootNode() on a node inside a closed shadow root returns that root, and a page
          // cannot obtain it -- so a decoy in the page's DOM can never satisfy this.
          return node.getRootNode() === shadow;
        } catch (_) {
          return false;
        }
      },
      mount() {
        if (gone) return false;
        if (!shadow) build();
        const placed = place();
        // Self-healing. A page that removes the host gets it put straight back; the warning it
        // is trying to delete is about that page. Re-placing is cheap because the node and its
        // shadow tree are kept, so nothing is rebuilt.
        if (placed && !unwatch) {
          unwatch = domWatch(() => {
            if (gone || !host) return;
            try {
              if (!host.isConnected) place();
            } catch (_) {}
          }, true);
        }
        return placed;
      },
      // M20: apply modal semantics and keyboard containment together, after the referenced heading exists.
      dialog(opts) {
        const o = opts || {};
        if (!shadow || !host) return false;
        try {
          const box = document.createElement('div');
          box.setAttribute('role', 'alertdialog');
          box.setAttribute('aria-modal', 'true');
          box.setAttribute('tabindex', '-1');
          if (o.label) box.setAttribute('aria-label', String(o.label));
          if (o.description) box.setAttribute('aria-description', String(o.description));
          box.setAttribute('style', 'all:initial!important;display:block!important;');
          // Re-parent what the caller already rendered, so callers keep building their own markup
          // and gain the semantics without knowing about them.
          while (shadow.firstChild) box.appendChild(shadow.firstChild);
          shadow.appendChild(box);
          // The shadow root, not the host: focus events are retargeted as they leave a closed
          // shadow tree, so a listener on the host only ever sees the host.
          focusRing = woFocusRing(shadow);

          const focusables = () => {
            try {
              return Array.prototype.slice.call(box.querySelectorAll(
                'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
              )).filter((n) => !n.disabled && !n.hidden && n.getAttribute('aria-hidden') !== 'true'
                && n.getAttribute('tabindex') !== '-1' && n.offsetParent !== null);
            } catch (_) { return []; }
          };

          // Remember where focus was so it can be handed back. A warning that steals focus and
          // never returns it leaves a keyboard user stranded on a page they were reading.
          try { restoreFocusTo = document.activeElement; } catch (_) { restoreFocusTo = null; }

          // Focus the safest action if the caller named one, otherwise the container. Never the
          // destructive action -- a warning that opens with "continue anyway" focused is a warning
          // that can be dismissed by a reflexive Enter.
          try {
            host.setAttribute('tabindex', '-1');
            const list = focusables();
            const chosen = o.focus && box.querySelector(o.focus);
            const first = (chosen && list.includes(chosen) && chosen) || list[0] || box;
            dialogFocus = first;
            if (first && first.focus) first.focus();
            // The dialog took focus without being asked to, so show where it went. From here on the
            // ring follows :focus-visible, which is what keeps a mouse click from leaving one.
            if (first && first !== box) focusRing.paint(first);
          } catch (_) {}

          // Contain Tab inside the dialog. Bound on the host, not the document, and removed in
          // destroy() below -- a trap that outlives its dialog breaks the page it was warning about.
          trapHandler = (e) => {
            if (gone || !e || e.key !== 'Tab') return;
            const list = focusables();
            if (!list.length) { e.preventDefault(); return; }
            const firstEl = list[0];
            const lastEl = list[list.length - 1];
            let active = null;
            try { active = shadow.activeElement || null; } catch (_) {}
            if (e.shiftKey && (active === firstEl || !active)) {
              e.preventDefault();
              try { lastEl.focus(); } catch (_) {}
            } else if (!e.shiftKey && active === lastEl) {
              e.preventDefault();
              try { firstEl.focus(); } catch (_) {}
            }
          };
          host.addEventListener('keydown', trapHandler, true);
          return true;
        } catch (_) {
          return false;
        }
      },
      destroy() {
        // Idempotent, and always deregisters: dispose drains the set and a caller may destroy
        // the same overlay first, so neither may depend on being the one that got there.
        woOverlays.delete(api);
        gone = true;
        if (unwatch) { try { unwatch(); } catch (_) {} unwatch = null; }
        // Before the host goes: release the keyboard and hand focus back. Both must happen on
        // every close path, which is why they live here rather than in each caller's dismiss
        // handler -- there are more close paths than dismiss buttons.
        if (trapHandler && host) {
          try { host.removeEventListener('keydown', trapHandler, true); } catch (_) {}
        }
        trapHandler = null;
        if (focusRing) { try { focusRing.release(); } catch (_) {} focusRing = null; }
        try { if (host) host.remove(); } catch (_) {}
        if (restoreFocusTo && restoreFocusTo.focus && restoreFocusTo.isConnected) {
          try { restoreFocusTo.focus(); } catch (_) {}
        }
        restoreFocusTo = null;
        dialogFocus = null;
        host = null;
        shadow = null;
      },
      // Only for our own bookkeeping; conveys no trust.
      hostNode() { return host; },
    };
    woOverlays.add(api);
    return api;
  }

  // Handles for the three interstitials, so replacing one destroys the overlay we built rather
  // than whatever the page currently has under that id.
  let scriptDriftOverlay = null;
  let permChainOverlay = null;
  let loginAgeOverlay = null;

  // A hostile page owns its light DOM, so high-stakes warnings have a copy in this world. The signed event carries only an
  // ID; every word here comes from ISOLATED.
  const mainWarningCopy = Object.freeze({
    'wo-sb-block': 'This address is known to be dangerous, so WardenOne stopped the action.',
    'wo-clip-swap': 'Something swapped it. If you send money to this address, it could go to a thief.',
    'wo-scam-lock': "A web page can't check your computer for viruses. Don't call any number it shows, and don't download anything it offers.",
    'wo-cmd-warn': "Pasting a command from a page can install malware or take over your accounts. The safest thing to do is close this page.",
    'wo-paste-warn': "This page has warning signs, so WardenOne stopped the paste. Only continue if you're sure it belongs here.",
    'wo-formtrap-warn': 'Something about it looks wrong. Check the address at the top of your browser before you type anything.',
    'wo-insecure-login': 'Nothing you type here is protected. Someone on the same network could read your password.',
    'wo-fake-window': 'The page drew it to look like a real browser window. Anything you type into it goes to this site.',
    'wo-fullscreen-spoof': "Your real address bar is hidden while the page is full screen, so don't trust the one you see.",
  });
  const mainWarningTitle = Object.freeze({
    'wo-sb-block': 'WardenOne blocked something dangerous',
    'wo-clip-swap': 'The address you pasted is not the one you copied',
    'wo-scam-lock': 'This virus warning looks fake',
    'wo-cmd-warn': 'Do not paste what this page gives you',
    'wo-paste-warn': 'That looks like a password or a secret key',
    'wo-formtrap-warn': 'This sign in box may be fake',
    'wo-insecure-login': "This page can't keep your password private",
    'wo-fake-window': 'This sign in window looks fake',
    'wo-fullscreen-spoof': 'This page drew a fake address bar',
  });
  // Words the page engine's own panel always shows, so a swapped panel is not taken for ours.
  const engineWarningPhrase = Object.freeze({
    'wo-sb-block': 'WardenOne stopped the action.',
    'wo-clip-swap': 'The address you pasted is not the one you copied',
    'wo-scam-lock': 'This virus warning looks fake',
    'wo-cmd-warn': 'Do not paste this',
    'wo-formtrap-warn': 'This sign in box may be fake',
    'wo-insecure-login': 'Your password is at risk',
    'wo-fake-window': 'This sign in window looks fake',
    'wo-fullscreen-spoof': 'This page drew a fake address bar',
  });
  const engineWarnings = new Map();
  const retiredEngineCards = new Map();
  const mainWarningText = new Map();
  let mainWarningOverlay = null;
  let mainWarningChecks = [];
  function ownedWarningIsVisible(overlay, card) {
    return warningIsVisible(overlay.hostNode(), card);
  }
  function warningIsVisible(host, card) {
    if (!host || !host.isConnected) return false;
    try {
      const rect = card.getBoundingClientRect();
      for (let node = host; node && node.nodeType === 1; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) < 0.5) return false;
        const filter = String(style.filter || 'none');
        const blur = /\bblur\(\s*([\d.]+)px\s*\)/i.exec(filter);
        const brightness = /\bbrightness\(\s*([\d.]+)(%)?\s*\)/i.exec(filter);
        const opacity = /\bopacity\(\s*([\d.]+)(%)?\s*\)/i.exec(filter);
        if ((blur && Number(blur[1]) >= 4)
          || (brightness && Number(brightness[1]) < (brightness[2] ? 35 : 0.35))
          || (opacity && Number(opacity[1]) < (opacity[2] ? 50 : 0.5))) return false;
      }
      if (rect.width <= 0 || rect.height <= 0) return false;
      const points = [[0.5, 0.12], [0.25, 0.5], [0.75, 0.5], [0.5, 0.88]];
      let visible = 0;
      for (const [fx, fy] of points) {
        const x = rect.left + rect.width * fx;
        const y = rect.top + rect.height * fy;
        if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit === host || host.contains(hit)
          || Array.from(engineWarnings.values()).some((other) => other.card.contains(hit))) visible++;
      }
      return visible >= 3;
    } catch (_) { return false; }
  }
  function clearMainWarningChecks() {
    for (const cancel of mainWarningChecks) cancel();
    mainWarningChecks = [];
  }
  function engineCardIsIntact(id, card) {
    try {
      if (!card.isConnected || !String(card.textContent || '').includes(engineWarningPhrase[id])) return false;
      for (const node of [card].concat(Array.from(card.querySelectorAll('*')))) {
        for (const pseudo of ['::before', '::after']) {
          if (!/^(?:none|normal)$/.test(getComputedStyle(node, pseudo).content)) return false;
        }
        if (node === card || !node.textContent) continue;
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        if (style.visibility !== 'visible' || Number(style.opacity) < 0.5 || rect.width < 2 || rect.height < 2) return false;
      }
      return warningIsVisible(card, card);
    } catch (_) { return false; }
  }
  /* One warning, one box. The page engine's panel has the detail, but it sits in the page's DOM, so watch it
     and return false (or show the isolated copy later) unless the reader closes it with a real press. */
  function standBehindEngineWarning(id, detail) {
    const prior = engineWarnings.get(id);
    if (prior) prior.release();
    if (mainWarningOverlay || !engineWarningPhrase[id]) return false;
    const found = document.querySelectorAll('[id="' + id + '"]');
    const card = found[0];
    if (found.length !== 1 || !card.parentNode || !engineCardIsIntact(id, card)) return false;
    const button = card.querySelector('button');
    if (!button) return false;
    const parent = card.parentNode;
    let done = false;
    let pressedAt = 0;
    let restoreTo = null;
    const timers = [];
    const release = () => {
      if (done) return;
      done = true;
      observer.disconnect();
      timers.forEach((cancel) => cancel());
      card.removeEventListener('click', onPress, true);
      card.removeEventListener('keydown', onKey, true);
      ring.release();
      if (engineWarnings.get(id) === entry) engineWarnings.delete(id);
    };
    const takeOver = () => {
      if (done) return;
      release();
      showOwnedMainWarning(detail, true);
    };
    const check = () => {
      if (done) return;
      if (card.isConnected) { if (!engineCardIsIntact(id, card)) takeOver(); return; }
      if (Date.now() - pressedAt > 3000) { takeOver(); return; }
      release();
      try { if (restoreTo && restoreTo.isConnected && restoreTo.focus) restoreTo.focus(); } catch (_) {}
    };
    const onPress = (e) => {
      if (e.isTrusted && e.target && e.target.closest && e.target.closest('button')) pressedAt = Date.now();
    };
    const onKey = (e) => {
      if (e.key !== 'Tab') return;
      const list = Array.from(card.querySelectorAll('button'));
      const at = list.indexOf(document.activeElement);
      e.preventDefault();
      try { list[(at + (e.shiftKey ? list.length - 1 : 1)) % list.length].focus(); } catch (_) {}
    };
    // The page engine gives the scam panel its own dialog behavior.
    const ownsFocus = id !== 'wo-scam-lock';
    const ring = ownsFocus ? woFocusRing(card) : { release() {}, paint() {} };
    if (ownsFocus) {
      card.setAttribute('role', 'alertdialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-label', 'WardenOne warning');
      restoreTo = document.activeElement;
      try { button.focus(); ring.paint(button); } catch (_) {}
      card.addEventListener('keydown', onKey, true);
    }
    card.addEventListener('click', onPress, true);
    const observer = woObserver((records) => {
      const changed = records.some((record) => record.target !== parent
        && (record.type !== 'attributes' || !record.target.closest || !record.target.closest('button'))
        && (record.type !== 'attributes' || ownsFocus || record.attributeName !== 'style'));
      if (changed) takeOver();
      else check();
    });
    const entry = { card, release };
    engineWarnings.set(id, entry);
    observer.observe(parent, { childList: true });
    observer.observe(card, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['style', 'hidden', 'id', 'popover', 'inert'] });
    for (const delay of [200, 800, 2500, 6000]) {
      const timer = woTimeout(check, delay);
      timers.push(() => clearTimeout(timer));
    }
    const interval = woInterval(check, 10000);
    timers.push(() => clearInterval(interval));
    return true;
  }
  // The isolated copy replaces the page engine's panel, so hide that one until this copy is answered.
  function retireEngineCard(id) {
    try {
      const card = document.getElementById(id);
      if (!card) return;
      card.style.setProperty('display', 'none', 'important');
      retiredEngineCards.set(id, card);
    } catch (_) {}
  }
  function dropRetiredEngineCards() {
    for (const [id, card] of retiredEngineCards) {
      try {
        // Its button also tells the engine the reader has seen this warning.
        if (id === 'wo-cmd-warn' && card.isConnected) card.querySelector('button').click();
        card.remove();
      } catch (_) {}
    }
    retiredEngineCards.clear();
  }
  function showOwnedMainWarning(detail, takingOver) {
    const id = String(detail && detail.id || '');
    const decisionId = Number(detail && detail.decisionId);
    if (!Object.prototype.hasOwnProperty.call(mainWarningCopy, id)) return;
    const message = mainWarningCopy[id];
    if (!message) return;
    if (mainToastOverlay) closeOwnedToast(mainToastOverlay);
    if (!takingOver && standBehindEngineWarning(id, detail)) return;
    retireEngineCard(id);
    if (mainWarningText.has(id)) mainWarningText.delete(id);
    mainWarningText.set(id, message);
    while (mainWarningText.size > 6) mainWarningText.delete(mainWarningText.keys().next().value);
    clearMainWarningChecks();
    if (mainWarningOverlay) mainWarningOverlay.destroy();
    const overlay = mainWarningOverlay = woOwnedOverlay('wo-owned-main-warning');
    const root = overlay.root();
    // Dressed like the page engine's own warning panels, so either one reads as the same product.
    /* A panel for a different warning may still stand at the top center. Stack under it, so neither covers the other. */
    let top = 24;
    try {
      for (const { card: engineCard } of engineWarnings.values()) {
        const rect = engineCard.getBoundingClientRect();
        if (rect.height > 0 && rect.top < 120 && rect.bottom > 0) top = Math.max(top, Math.min(Math.round(rect.bottom) + 12, Math.round(window.innerHeight * 0.5)));
      }
    } catch (_) {}
    const card = document.createElement('div');
    card.setAttribute('style', 'all:initial!important;box-sizing:border-box!important;position:fixed!important;'
      + 'top:' + top + 'px!important;left:50%!important;transform:translateX(-50%)!important;'
      + 'width:min(460px,calc(100vw - 32px))!important;max-height:min(70vh,calc(100vh - ' + (top + 16) + 'px))!important;overflow:auto!important;'
      + 'padding:20px 22px 22px!important;border:1px solid #d9bfec!important;border-radius:20px!important;'
      + 'background:#fdf9ff!important;color:#7a3fa8!important;'
      + 'box-shadow:0 22px 60px rgba(70,30,100,.32)!important;'
      + 'font:13px/1.5 "Nunito",-apple-system,"Segoe UI",system-ui,sans-serif!important;');
    const heading = document.createElement('strong');
    heading.setAttribute('style', 'all:initial!important;display:inline-block!important;'
      + 'background:#fbe4e3!important;color:#a3271c!important;padding:4px 11px!important;border-radius:999px!important;'
      + 'font:700 12px/1.4 "Quicksand",system-ui,sans-serif!important;');
    heading.textContent = 'WardenOne warning';
    card.appendChild(heading);
    for (const [warningId, warning] of mainWarningText) {
      const title = document.createElement('div');
      title.setAttribute('style', 'all:initial!important;display:block!important;margin:12px 0 6px!important;'
        + 'font:700 18px/1.3 "Quicksand",system-ui,sans-serif!important;color:#2d1b40!important;overflow-wrap:anywhere!important;');
      title.textContent = mainWarningTitle[warningId];
      card.appendChild(title);
      const item = document.createElement('p');
      item.setAttribute('style', 'all:initial!important;display:block!important;'
        + 'font:14px/1.5 "Nunito",-apple-system,"Segoe UI",system-ui,sans-serif!important;color:#4a3661!important;'
        + 'margin:0!important;white-space:normal!important;overflow-wrap:anywhere!important;');
      item.textContent = warning;
      card.appendChild(item);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('style', 'all:initial!important;display:block!important;box-sizing:border-box!important;'
      + 'width:100%!important;cursor:pointer!important;text-align:center!important;'
      + 'background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;padding:12px 16px!important;'
      + 'border-radius:12px!important;font:700 14px "Quicksand",system-ui,sans-serif!important;margin-top:16px!important;');
    button.textContent = 'I understand';
    const onAcknowledge = (e) => {
      if (!e.isTrusted || mainWarningOverlay !== overlay || !overlay.owns(button)) return;
      clearMainWarningChecks();
      mainWarningText.clear();
      mainWarningOverlay = null;
      overlay.destroy();
      dropRetiredEngineCards();
    };
    button.addEventListener('click', onAcknowledge);
    card.appendChild(button);
    let continuePaste = null;
    let onContinuePaste = null;
    if (id === 'wo-paste-warn' && Number.isSafeInteger(decisionId) && decisionId > 0) {
      continuePaste = document.createElement('button');
      continuePaste.type = 'button';
      continuePaste.setAttribute('style', 'all:initial!important;display:block!important;box-sizing:border-box!important;'
        + 'width:100%!important;cursor:pointer!important;text-align:center!important;'
        + 'background:#fff!important;color:#7a3fa8!important;padding:11px 16px!important;'
        + 'border:1px solid #d9b8ee!important;border-radius:12px!important;'
        + 'font:700 14px "Quicksand",system-ui,sans-serif!important;margin-top:8px!important;');
      continuePaste.textContent = 'Paste anyway';
      onContinuePaste = (e) => {
        if (!e.isTrusted || mainWarningOverlay !== overlay || !overlay.owns(continuePaste)) return;
        if (!dispatchWarningDecision(id, decisionId)) return;
        clearMainWarningChecks();
        mainWarningText.clear();
        mainWarningOverlay = null;
        overlay.destroy();
        dropRetiredEngineCards();
      };
      continuePaste.addEventListener('click', onContinuePaste);
      card.appendChild(continuePaste);
    }
    const destroyOwnedWarning = overlay.destroy.bind(overlay);
    overlay.destroy = () => {
      button.removeEventListener('click', onAcknowledge);
      if (continuePaste) continuePaste.removeEventListener('click', onContinuePaste);
      destroyOwnedWarning();
    };
    root.appendChild(card);
    overlay.mount();
    overlay.dialog({ label: 'WardenOne warning', focus: 'button' });
    let reportedOcclusion = false;
    const checkVisible = () => {
      if (mainWarningOverlay !== overlay || reportedOcclusion) return;
      if (!overlay.hostNode()) { clearMainWarningChecks(); mainWarningOverlay = null; return; }
      if (ownedWarningIsVisible(overlay, card)) return;
      reportedOcclusion = true;
      clearMainWarningChecks();
      try { chrome.runtime.sendMessage({ kind: 'warning-ui-compromised' }, () => { void chrome.runtime.lastError; }); } catch (_) {}
    };
    for (const delay of [200, 800, 2500, 6000]) {
      const timer = woTimeout(checkVisible, delay);
      mainWarningChecks.push(() => clearTimeout(timer));
    }
    const interval = woInterval(checkVisible, 10000);
    mainWarningChecks.push(() => clearInterval(interval));
  }

  /* Toasts whose loss would hide a security decision get a small independent copy.
     The notice code signs only its type, and only once the page has removed or hidden the notice.
     The page cannot supply wording or a decision action to this copy. */
  const mainToastCopy = Object.freeze({
    blocked_safe_browsing_link: 'WardenOne blocked a dangerous link.',
    blocked_safe_browsing_form: 'WardenOne blocked a form on a dangerous page.',
    blocked_safe_browsing_paste: 'WardenOne stopped a secret paste on a dangerous page.',
    blocked_token_exfil: 'WardenOne blocked a token-shaped value leaving this site.',
    blocked_skimmer_exfil: 'WardenOne blocked card or password data leaving this page.',
    blocked_payment_card_submit: 'WardenOne stopped card details from being sent by this checkout.',
    warned_confirm_bait: 'This page showed a fake confirmation box. Do not follow its instructions.',
    warned_notification_scam: 'This site raised a notification that resembles a fake alert.',
    warned_device_request: 'This site requested access to a device. Choose one only if you intended to.',
    warned_device_silent: 'This site used a device you allowed on an earlier visit.',
    blocked_speech_capture: 'WardenOne blocked speech recognition through your microphone.',
    warned_file_silent: 'This site used file access you allowed on an earlier visit.',
    warned_file_request: 'This site requested a file or folder. Choose one only if you intended to.',
    warned_speech_capture: 'This site started speech recognition. Leave if you did not start it.',
    warned_fake_window: 'This page may be imitating a sign-in window. Check the real address bar.',
    warned_fullscreen_spoof: 'This page may be imitating the browser in fullscreen. Exit fullscreen first.',
    blocked_media_capture: 'WardenOne blocked an unexpected camera or microphone request.',
    blocked_screen_capture: 'WardenOne blocked an unexpected screen capture request.',
    warned_media_capture: 'This site requested camera or microphone access.',
    warned_hidden_media_capture: 'This site requested camera or microphone access without a recent click.',
    warned_screen_capture: 'This site requested screen capture access.',
    warned_hidden_screen_capture: 'This site requested screen capture without a recent click.',
    warned_abuseipdb_server: 'An external reputation provider reported this server as suspicious.',
    warned_url_reputation: 'An external reputation provider reported this URL as suspicious.',
    warned_phishing: 'This site resembles a well-known brand. Check the real address before signing in.',
    warned_payment_card_entry: 'This checkout has payment-risk signals. Check its address before continuing.',
    warned_fake_update: 'This page offers a fake browser or system update. Do not run its download.',
    warned_honeytoken_read: 'A page script read a decoy credential. Be careful what you enter here.',
  });
  let mainToastOverlay = null;
  let mainToastChecks = [];
  const mainToastText = new Map();
  function closeOwnedToast(overlay, clearText = true) {
    if (mainToastOverlay !== overlay) return;
    for (const cancel of mainToastChecks) cancel();
    mainToastChecks = [];
    mainToastOverlay = null;
    if (clearText) mainToastText.clear();
    overlay.destroy();
  }
  function showOwnedMainToast(detail) {
    const id = String(detail && detail.id || '');
    if (!Object.prototype.hasOwnProperty.call(mainToastCopy, id) || mainWarningOverlay) return;
    if (mainToastText.has(id)) mainToastText.delete(id);
    mainToastText.set(id, mainToastCopy[id]);
    while (mainToastText.size > 4) mainToastText.delete(mainToastText.keys().next().value);
    if (mainToastOverlay) closeOwnedToast(mainToastOverlay, false);
    const overlay = mainToastOverlay = woOwnedOverlay('wo-owned-security-toast');
    const root = overlay.root();
    // Dressed exactly like the page engine's own toast (lavender card, purple edge, Quicksand
    // title) so it reads as WardenOne, not as a different product's alert.
    const card = document.createElement('div');
    card.setAttribute('role', 'alert');
    card.setAttribute('style', 'all:initial!important;box-sizing:border-box!important;position:fixed!important;'
      + 'top:16px!important;right:16px!important;width:min(340px,calc(100vw - 32px))!important;'
      + 'max-height:55vh!important;overflow:auto!important;padding:13px 15px!important;'
      + 'border:1px solid #cfa9e2!important;border-radius:14px!important;'
      + 'background:#faf2fe!important;color:#3d2a52!important;'
      + 'box-shadow:0 8px 28px rgba(120,55,160,.26)!important;'
      + 'font:13px/1.45 "Nunito",-apple-system,"Segoe UI",system-ui,sans-serif!important;');
    const heading = document.createElement('strong');
    heading.setAttribute('style', 'all:initial!important;display:block!important;'
      + 'font:700 13.5px/1.3 "Quicksand","Nunito",system-ui,sans-serif!important;color:#3d2a52!important;margin-bottom:2px!important;');
    heading.textContent = 'WardenOne warning';
    card.appendChild(heading);
    for (const copy of mainToastText.values()) {
      const message = document.createElement('span');
      message.setAttribute('style', 'all:initial!important;display:block!important;'
        + 'font:12px/1.45 "Nunito",-apple-system,"Segoe UI",system-ui,sans-serif!important;color:#7a5f93!important;margin:4px 0!important;');
      message.textContent = copy;
      card.appendChild(message);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('style', 'all:initial!important;display:inline-block!important;cursor:pointer!important;'
      + 'margin-top:8px!important;padding:2px 8px!important;border-radius:7px!important;'
      + 'border:1px solid #e0cff0!important;background:#f2e9f9!important;color:#5d3f78!important;'
      + 'font:600 11px/16px "Nunito",system-ui,sans-serif!important;');
    button.textContent = 'Dismiss';
    const dismiss = (e) => { if (e.isTrusted && overlay.owns(button)) closeOwnedToast(overlay); };
    button.addEventListener('click', dismiss);
    card.appendChild(button);
    const originalDestroy = overlay.destroy.bind(overlay);
    overlay.destroy = () => { button.removeEventListener('click', dismiss); originalDestroy(); };
    root.appendChild(card);
    overlay.mount();
    let reported = false;
    const check = () => {
      if (mainToastOverlay !== overlay || reported || ownedWarningIsVisible(overlay, card)) return;
      reported = true;
      try { chrome.runtime.sendMessage({ kind: 'warning-ui-compromised' }, () => { void chrome.runtime.lastError; }); } catch (_) {}
    };
    for (const delay of [200, 800, 2500, 6000]) {
      const timer = woTimeout(check, delay);
      mainToastChecks.push(() => clearTimeout(timer));
    }
    const interval = woInterval(check, 10000);
    mainToastChecks.push(() => clearInterval(interval));
    const expiry = woTimeout(() => closeOwnedToast(overlay), 15000);
    mainToastChecks.push(() => clearTimeout(expiry));
  }

  // Smart Script Shield recovery is deliberately driven by this isolated-world
  // signal, not by a page-visible CustomEvent. The evidence is intentionally
  // narrow: an actual video, a recognized player library root, or a media-route
  // page containing a fullscreen/autoplay embed. Background still requires a
  // matching third-party script ERR_BLOCKED_BY_CLIENT before changing any rule.
  let smartPlayerEvidence = '';
  let smartPlayerLastSignalAt = 0;
  let smartPlayerScanCount = 0;
  let smartPlayerScanTimer = null;
  let smartPlayerUnwatch = null;
  let smartPlayerObserverGeneration = 0;
  let smartPlayerHeartbeat = null;
  const SMART_PLAYER_HEARTBEAT_MAX = 15;
  function stopSmartPlayerHeartbeat() {
    if (!smartPlayerHeartbeat) return;
    try { clearInterval(smartPlayerHeartbeat); } catch (_) {}
    smartPlayerHeartbeat = null;
  }
  function smartPlayerRoute(rawUrl) {
    try {
      const url = rawUrl ? new URL(String(rawUrl), location.href) : new URL(location.href);
      return /(?:^|\/)(?:watch|episode|episodes|stream|streaming|video|videos|play|player|embed)(?:\/|$|[-_?])/i.test(url.pathname + url.search);
    } catch (_) { return false; }
  }
  function smartPlayerStrongEvidence() {
    try {
      const scopedPlayerContext = smartPlayerRoute() || window.top !== window;
      if (scopedPlayerContext && document.querySelector('.video-js,.jwplayer,.plyr,.dplayer,.art-video-player,.clappr-container,.shaka-video-container,[data-shaka-player-container]')) {
        return 'known-player-root';
      }
      if (window.top !== window && document.querySelector([
        'script[src*="video.js"]', 'script[src*="video.min.js"]', 'script[src*="jwplayer"]',
        'script[src*="hls.js"]', 'script[src*="shaka-player"]', 'script[src*="dash.all"]',
        'script[src*="clappr"]', 'script[src*="plyr"]',
      ].join(','))) return 'known-player-root';
      // A nested embed frame is a player context in its own right, even when its
      // URL does not look like a watch/embed route -- intermediate embed hosts
      // often use opaque paths. Being a subframe is already the scoping signal.
      if (scopedPlayerContext) {
        if (document.querySelector('video')) return 'route-video';
        if (document.querySelector([
          'iframe[allowfullscreen]', 'iframe[allow*="autoplay"]', 'iframe[allow*="fullscreen"]',
          'iframe[allow*="picture-in-picture"]', 'iframe[allow*="encrypted-media"]',
        ].join(','))) return 'media-embed';
      }
    } catch (_) {}
    return '';
  }
  // Blocked scripts may have been required to build every player signal.
  // Report timed absence only when the worker independently saw a blocked script;
  // a page cannot turn this report into an allowlist decision.
  const SMART_PLAYER_DEADLOCK_MS = 4000;
  const SMART_PLAYER_LATE_SCAN_MS = 1500;
  let smartPlayerDeadlockDue = false;
  let smartPlayerSettled = false;
  let smartPlayerLateScanAt = 0;
  function smartPlayerDeadlock() {
    if (!smartPlayerDeadlockDue) return '';
    // A watch-shaped route, or a subframe, which is a player context in its own right.
    if (smartPlayerRoute() || window.top !== window) return 'route-blocked';
    // Blankness only requests investigation. Recovery needs a worker-observed script block in this frame
    // and still excludes tracking/fingerprinting hosts. After a normal render, throttle follow-up scans
    // to element additions so text-changing controls do not trigger page-wide work.
    if (smartPageIsBlank()) return 'page-blocked';
    setSmartPlayerQuietWatch();
    return '';
  }
  function sendSmartPlayerContext(force) {
    const now = Date.now();
    const evidence = smartPlayerStrongEvidence() || smartPlayerDeadlock();
    if (!evidence) return false;
    smartPlayerEvidence = evidence;
    cancelSmartPlayerScan();
    if (!force && now - smartPlayerLastSignalAt < 45000) return true;
    if (!bridgeRateOk('smart-player-context', 4, 120000)) return true;
    smartPlayerLastSignalAt = now;
    try { chrome.runtime.sendMessage({ kind: 'smart-player-context', evidence }, () => { void chrome.runtime.lastError; }); } catch (_) {}
    if (smartPlayerUnwatch) {
      smartPlayerUnwatch();
      smartPlayerUnwatch = null;
    }
    if (!smartPlayerHeartbeat) {
      // Bounded, because this runs in every frame. Stop once the evidence is gone, the context is established, or the frame
      // goes away.
      let beats = 0;
      smartPlayerHeartbeat = woInterval(() => {
        if (!smartPlayerEvidence || ++beats > SMART_PLAYER_HEARTBEAT_MAX) {
          stopSmartPlayerHeartbeat();
          return;
        }
        sendSmartPlayerContext(true);
      }, 60000);
    }
    return true;
  }
  function cancelSmartPlayerScan() {
    if (!smartPlayerScanTimer) return;
    try { clearTimeout(smartPlayerScanTimer); } catch (_) {}
    try { woPending.delete(smartPlayerScanTimer); } catch (_) {}
    smartPlayerScanTimer = null;
  }
  function smartPlayerMutationMayMatter(records) {
    for (const record of records || []) {
      let addedText = false;
      let removedText = false;
      let addedChars = 0;
      let removedChars = 0;
      for (const node of (record && record.addedNodes) || []) {
        if (node && node.nodeType === 1) return true;
        if (node && node.nodeType === 3) {
          const value = String(node.nodeValue || '');
          if (/\S/.test(value)) {
            addedText = true;
            addedChars += Math.min(value.length, 1000);
          }
        }
      }
      for (const node of (record && record.removedNodes) || []) {
        if (node && node.nodeType === 1) return true;
        if (node && node.nodeType === 3) {
          const value = String(node.nodeValue || '');
          if (/\S/.test(value)) {
            removedText = true;
            removedChars += Math.min(value.length, 1000);
          }
        }
      }
      if (removedText && !addedText) return true;
      if (removedChars > addedChars) return true;
    }
    return false;
  }
  function setSmartPlayerQuietWatch() {
    if (smartPlayerSettled) return;
    smartPlayerSettled = true;
    if (smartPlayerUnwatch) {
      smartPlayerUnwatch();
      smartPlayerUnwatch = null;
    }
    smartPlayerUnwatch = domWatch((records) => {
      if (!smartPlayerMutationMayMatter(records)) return;
      scheduleSmartPlayerScan(300, true);
    });
  }
  function scheduleSmartPlayerScan(delay, late) {
    if (smartPlayerEvidence || smartPlayerScanTimer || (!late && smartPlayerScanCount >= 48)) return;
    if (smartPlayerSettled && !late) return;
    let wait = Math.max(0, Number(delay) || 0);
    if (late) {
      const now = Date.now();
      const remaining = SMART_PLAYER_LATE_SCAN_MS - (now - smartPlayerLateScanAt);
      if (remaining > wait) wait = remaining;
    }
    smartPlayerScanTimer = woTimeout(() => {
      smartPlayerScanTimer = null;
      if (late) smartPlayerLateScanAt = Date.now();
      smartPlayerScanCount += 1;
      sendSmartPlayerContext(false);
    }, wait);
  }
  function armSmartPlayerObservation() {
    if (!bridgeRateOk('smart-player-rearm', 16, 60000)) return false;
    cancelSmartPlayerScan();
    smartPlayerEvidence = '';
    smartPlayerLastSignalAt = 0;
    smartPlayerScanCount = 0;
    smartPlayerSettled = false;
    smartPlayerLateScanAt = 0;
    scheduleSmartPlayerScan(0);
    if (smartPlayerUnwatch) {
      smartPlayerUnwatch();
      smartPlayerUnwatch = null;
    }
    const generation = ++smartPlayerObserverGeneration;
    smartPlayerUnwatch = domWatch(() => scheduleSmartPlayerScan(
      smartPlayerSettled ? 300 : 120, smartPlayerSettled), true);
    // The deadlock check has to drive itself. On the pages it exists for nothing else will call
    // sendSmartPlayerContext again -- there are no mutations to schedule a scan, because the
    // scripts that would cause them were blocked.
    smartPlayerDeadlockDue = false;
    woTimeout(() => {
      if (generation !== smartPlayerObserverGeneration) return;
      if (smartPlayerEvidence) return;
      smartPlayerDeadlockDue = true;
      sendSmartPlayerContext(true);
    }, SMART_PLAYER_DEADLOCK_MS);
    woTimeout(() => {
      // The generation check keeps a stale timer from inspecting or tearing down
      // a later re-arm. This final, mutation-independent check preserves recovery
      // for an application shell that painted at four seconds but failed later.
      if (generation !== smartPlayerObserverGeneration) return;
      cancelSmartPlayerScan();
      if (!smartPlayerEvidence) sendSmartPlayerContext(true);
      if (smartPlayerUnwatch) {
        smartPlayerUnwatch();
        smartPlayerUnwatch = null;
      }
      smartPlayerSettled = true;
    }, 20000);
    return true;
  }
  let smartPlayerTrustedIntentAt = 0;
  function smartPlayerIntentTarget(rawTarget) {
    try {
      const target = rawTarget && rawTarget.closest ? rawTarget : null;
      if (!target) return false;
      if (target.closest([
        'video', '.video-js', '.jwplayer', '.plyr', '.dplayer', '.art-video-player',
        '.clappr-container', '.shaka-video-container', '[data-shaka-player-container]',
        'iframe[allowfullscreen]', 'iframe[allow*="autoplay"]', 'iframe[allow*="fullscreen"]',
        'iframe[allow*="picture-in-picture"]', 'iframe[allow*="encrypted-media"]',
      ].join(','))) return true;
      // After strong player evidence, accept any trusted frame click as player intent: blocked scripts
      // may have prevented the player UI from being built. Cross-origin embed clicks do not reach the parent.
      if (smartPlayerEvidence && (window.top !== window || smartPlayerRoute())) return true;
      if (!smartPlayerRoute()) return false;
      const control = target.closest('button,[role="button"],[data-episode],[data-server],a[href]');
      if (!control) return false;
      const label = String(control.textContent || control.getAttribute('aria-label')
        || control.getAttribute('title') || control.getAttribute('data-episode')
        || control.getAttribute('data-server') || '').slice(0, 160);
      return /(?:play|watch|server|episode|stream)/i.test(label);
    } catch (_) {
      return false;
    }
  }
  function sendSmartPlayerIntent() {
    if (!bridgeRateOk('smart-player-intent', 12, 60000)) return false;
    try { chrome.runtime.sendMessage({ kind: 'smart-player-intent' }, () => { void chrome.runtime.lastError; }); } catch (_) { return false; }
    return true;
  }
  function noteSmartPlayerIntent(event) {
    if (!event || event.isTrusted !== true) return;
    if (event.type === 'keydown' && !/^(?:Enter| |Spacebar|k|K|MediaPlayPause)$/.test(String(event.key || ''))) return;
    const target = event.type === 'keydown' && document.activeElement ? document.activeElement : event.target;
    if (!smartPlayerIntentTarget(target)) return;
    const now = Date.now();
    if (now - smartPlayerTrustedIntentAt < 400) return;
    smartPlayerTrustedIntentAt = now;
    sendSmartPlayerIntent();
  }
  try {
    // Not { once: true }: a page restored from the back/forward cache fires pagehide again. The stop is idempotent.
    woOn(window, 'pagehide', stopSmartPlayerHeartbeat);
    armSmartPlayerObservation();
    woOn(document, 'DOMContentLoaded', () => scheduleSmartPlayerScan(0), { once: true });
    woOn(window, 'load', () => scheduleSmartPlayerScan(0), { once: true });
    woOn(window, 'popstate', () => armSmartPlayerObservation());
    woOn(window, 'hashchange', () => armSmartPlayerObservation());
    woOn(document, 'pointerdown', noteSmartPlayerIntent, true);
    woOn(document, 'click', noteSmartPlayerIntent, true);
    woOn(document, 'keydown', noteSmartPlayerIntent, true);
    woOn(document, 'click', (event) => {
      if (!event || event.isTrusted === false) return;
      const target = event.target && event.target.closest
        ? event.target.closest('a[href],button,[role="button"],[data-episode]')
        : null;
      if (!target) return;
      const href = target.href || '';
      const label = String(target.textContent || target.getAttribute('aria-label') || target.getAttribute('data-episode') || '').slice(0, 160);
      if (!smartPlayerRoute(href) && !/(?:watch|episode|stream|play|server)/i.test(label)) return;
      woTimeout(() => armSmartPlayerObservation(), 0);
    }, true);
    [30000, 90000, 180000].forEach((delay) => {
      woTimeout(() => {
        if (!smartPlayerEvidence && smartPlayerRoute()) armSmartPlayerObservation();
      }, delay);
    });
  } catch (_) {}

  // M36. Show a broken-page notice only when page evidence and worker-observed script blocks agree.
  // Either signal alone is common on legitimate pages.
  let smartScriptNoticeOverlay = null;
  let smartScriptNoticeShown = false;
  let smartScriptNoticeAsked = false;

  function smartScriptNoticeAllowed() {
    return bridgeConfigReady
      && bridgeConfig.enabled !== false
      && !bridgeSilentModeOn()
      && !bridgeHostAllowedByUser()
      && window.top === window;
  }

  // Return a narrow broken-page reason or empty string. Share the blank-page definition with recovery;
  // the notice waits longer and also checks a page that never finishes loading.
  function smartPageIsBlank() {
    try {
      if (document.prerendering) return false;
      // A canvas or a video IS the content on plenty of pages, and neither carries text.
      if (document.querySelector('video,canvas')) return false;
      const text = String((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim();
      return text.length <= 200;
    } catch (_) {
      return false;
    }
  }

  function smartScriptPageStalled() {
    try {
      if (document.prerendering) return '';
      if (document.readyState !== 'complete') return 'the page never finished loading';
      // A watch or embed route that painted no player: loaded, but the one thing it exists to
      // show is missing.
      if (smartPlayerRoute() && !document.querySelector('video')) return 'the player never appeared';
      return smartPageIsBlank() ? 'nothing rendered' : '';
    } catch (_) {
      return '';
    }
  }

  function showSmartScriptNotice(info, reason) {
    if (smartScriptNoticeShown) return;
    smartScriptNoticeShown = true;
    let ring = null;
    try {
      /* Owned, not described. A page that has just had its scripts refused is not a trustworthy
         host for the explanation, and the button below changes a setting -- so it lives in a
         closed shadow root the page cannot read, reach into or dispatch on. */
      if (smartScriptNoticeOverlay) { try { smartScriptNoticeOverlay.destroy(); } catch (_) {} }
      smartScriptNoticeOverlay = woOwnedOverlay('wo-script-shield-notice');
      const root = smartScriptNoticeOverlay.root();
      if (!root) return;
      const panel = document.createElement('div');
      /* A status region, not a dialog. It does not cover the page and does not demand an answer,
         so it announces politely and never takes focus (M20). */
      panel.setAttribute('role', 'status');
      panel.setAttribute('style', 'all:initial!important;position:fixed!important;left:16px!important;'
        + 'bottom:16px!important;box-sizing:border-box!important;display:flex!important;'
        + 'flex-direction:column!important;gap:9px!important;max-width:380px!important;'
        + 'width:calc(100vw - 32px)!important;border:1px solid #cfa9e2!important;'
        + 'border-radius:14px!important;'
        + 'background:#faf2fe!important;color:#3d2a52!important;'
        + 'padding:16px!important;box-shadow:0 18px 60px rgba(120,55,160,.3)!important;'
        + 'font-family:Nunito,system-ui,sans-serif!important;');
      const title = document.createElement('div');
      title.setAttribute('style', WO_MODAL.title);
      title.textContent = 'This page may be broken by WardenOne';
      const body = document.createElement('div');
      body.setAttribute('style', WO_MODAL.body);
      const count = Number(info && info.refused) || 0;
      body.textContent = 'Smart Script Shield blocked ' + count + ' third-party '
        + (count === 1 ? 'script' : 'scripts') + ' here, and ' + reason
        + '. That is usually right. If this site needs them, you can allow them and reload.';
      const meta = document.createElement('div');
      meta.setAttribute('style', WO_MODAL.meta);
      const hosts = Array.isArray(info && info.hosts) ? info.hosts.slice(0, 3) : [];
      meta.textContent = 'Blocked: ' + (hosts.length ? hosts.join(', ') : 'third-party scripts')
        + (count > hosts.length ? ' and ' + (count - hosts.length) + ' more' : '');
      const actions = document.createElement('div');
      actions.setAttribute('style', WO_MODAL.actions('flex-start'));
      const mkBtn = (label, primary) => {
        const btn = document.createElement('button');
        btn.setAttribute('style', WO_MODAL.button(primary, '12px'));
        btn.textContent = label;
        return btn;
      };
      const trust = mkBtn('Allow scripts here', true);
      let trustInFlight = false;
      /* Bound to this exact node: a page cannot reach into a closed shadow root to dispatch on it. The background also
         checks it really refused a script here. */
      woOn(trust, 'click', (e) => {
        if (trustInFlight || !e || e.isTrusted === false) return;
        if (!smartScriptNoticeOverlay || !smartScriptNoticeOverlay.owns(trust)) return;
        trustInFlight = true;
        try { trust.disabled = true; trust.textContent = 'Allowing...'; } catch (_) {}
        try {
          chrome.runtime.sendMessage({ kind: 'smart-script-trust-site' }, (res) => {
            void chrome.runtime.lastError;
            if (chrome.runtime.lastError || !res || res.ok === false) {
              trustInFlight = false;
              try { trust.disabled = false; trust.textContent = 'Allow scripts here'; } catch (_) {}
              return;
            }
            try { location.reload(); } catch (_) {}
          });
        } catch (_) {
          trustInFlight = false;
        }
      });
      const dismiss = mkBtn('Dismiss', false);
      woOn(dismiss, 'click', (e) => {
        if (e && e.isTrusted === false) return;
        if (ring) { try { ring.release(); } catch (_) {} ring = null; }
        try { smartScriptNoticeOverlay.destroy(); } catch (_) {}
        smartScriptNoticeOverlay = null;
      });
      actions.appendChild(trust);
      actions.appendChild(dismiss);
      panel.appendChild(title);
      panel.appendChild(body);
      panel.appendChild(meta);
      panel.appendChild(actions);
      root.appendChild(panel);
      smartScriptNoticeOverlay.mount();
      /* No dialog() and no focus trap -- but the buttons still need a visible ring, and
         all:initial strips the one the browser would have drawn. Bound on the shadow root, where
         the focus events still name the button they came from. */
      ring = woFocusRing(root);
    } catch (_) {}
  }

  function checkSmartScriptNotice() {
    if (smartScriptNoticeAsked || smartScriptNoticeShown) return;
    if (!smartScriptNoticeAllowed()) return;
    const reason = smartScriptPageStalled();
    if (!reason) return;
    // Asked at most once per navigation, and only from here -- the page having already failed its
    // own check is what earns the question.
    smartScriptNoticeAsked = true;
    if (!bridgeRateOk('smart-script-status', 2, 60000)) return;
    try {
      chrome.runtime.sendMessage({ kind: 'smart-script-status' }, (res) => {
        void chrome.runtime.lastError;
        // The worker now lets this site's own CDN folder through; it answers this only once per folder.
        if (!chrome.runtime.lastError && res && res.ok && res.reload === true) {
          try { location.reload(); } catch (_) {}
          return;
        }
        if (chrome.runtime.lastError || !res || !res.ok || !Number(res.refused)) return;
        showSmartScriptNotice(res, reason);
      });
    } catch (_) {}
  }

  try {
    // Two chances, both bounded. Five seconds after load is late enough that a merely slow page
    // has settled; the twenty-second timer is for the pages where load never fires at all, which
    // is one of the failure shapes this exists to catch.
    woOn(window, 'load', () => woTimeout(checkSmartScriptNotice, 5000), { once: true });
    woTimeout(checkSmartScriptNotice, 20000);
  } catch (_) {}

  function setLearnedGrabberDomains(learned) {
    try {
      // Reject malformed learned keys before normalizing hosts. Normalization first could turn
      // a stored URL or edge-dotted key into a live auto-block. Validate once at the storage boundary.
      learnedGrabberDomains = sanitizeBridgeHostList(
        Object.keys(learned || {})
          .map((d) => String(d || '').replace(/^www\./, '').toLowerCase())
          .filter((d) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(d)),
        1000);
    } catch (_) {
      learnedGrabberDomains = [];
    }
  }

  function setSupplementalLists(raw) {
    const lists = raw && typeof raw === 'object' ? raw : {};
    supplementalLists = {
      adultDomainsExtra: sanitizeBridgeHostList(lists.adultDomainsExtra, 3000),
      grabberDomainsExtra: sanitizeBridgeHostList(lists.grabberDomainsExtra, 1500),
      trustedPaymentHostsExtra: sanitizeBridgeHostList(lists.trustedPaymentHostsExtra, 300),
    };
  }

  function mergeBridgeHostLists(limit, ...lists) {
    const out = [];
    const seen = new Set();
    const max = Math.max(1, Math.min(Number(limit) || 1000, 5000));
    for (const list of lists) {
      for (const item of (Array.isArray(list) ? list : [])) {
        if (out.length >= max) return out;
        const h = normalizeBridgeHost(item);
        if (!h || seen.has(h)) continue;
        seen.add(h);
        out.push(h);
      }
    }
    return out;
  }

  // Dedupe and cap only, for lists already through sanitizeBridgeHostList. Anything user or remote supplied must use
  // mergeBridgeHostLists.
  function mergeNormalizedHostLists(limit, ...lists) {
    const out = [];
    const seen = new Set();
    const max = Math.max(1, Math.min(Number(limit) || 1000, 5000));
    for (const list of lists) {
      for (const item of (Array.isArray(list) ? list : [])) {
        if (out.length >= max) return out;
        if (!item || seen.has(item)) continue;
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  }

  function permissionChainGuardOn() {
    return bridgeConfigReady && bridgeConfig.enabled !== false && bridgeConfig.permissionChainGuard !== false && !bridgeHostAllowedByUser();
  }

  function scriptDriftGuardOn() {
    return bridgeConfigReady && bridgeConfig.enabled !== false && bridgeConfig.scriptDriftGuard !== false && !bridgeHostAllowedByUser();
  }

  function loginAgeGuardOn() {
    return bridgeConfigReady && bridgeConfig.enabled !== false && bridgeConfig.loginAgeCheck !== false && !bridgeHostAllowedByUser();
  }

  function bridgeSilentModeOn() {
    return bridgeConfigReady && bridgeConfig.silentMode === true;
  }

  // The page's copy of the two presentation switches under Silent mode: both off while it
  // is on, untouched otherwise. Writes only into the copy it is handed.
  function gateSilentPresentation(cfg, silent) {
    if (!cfg || typeof cfg !== 'object' || silent !== true) return cfg;
    cfg.showToasts = false;
    cfg.showBadge = false;
    return cfg;
  }

  function bridgeCleanHost(value) {
    return regDomain(String(value || '').replace(/^\.+|\.+$/g, ''));
  }

  function bridgeHostMatchesList(host, list) {
    const h = bridgeCleanHost(host);
    if (!h || !Array.isArray(list)) return false;
    return list.some((item) => hostMatchesSite(h, item));
  }

  // On the permanent list, or holding a temporary pass that has not lapsed. The popup prunes lapsed passes.
  function bridgeActiveAllowlist(config) {
    const base = Array.isArray(config && config.allowlist) ? config.allowlist.slice(0, 1000) : [];
    const until = config && config.allowlistUntil;
    if (!until || typeof until !== 'object') return base;
    const now = Date.now();
    let added = 0;
    for (const host of Object.keys(until)) {
      if (added >= 200) break;
      const at = Number(until[host]);
      if (Number.isFinite(at) && at > now) { base.push(host); added++; }
    }
    return base;
  }

  // Which individual protections the user switched off for the page we are on.
  // Only ever turns something OFF: a site cannot enable a protection the user
  // disabled globally, so a stored true is ignored.
  function bridgeSiteOverridesFor(config, host) {
    const out = {};
    try {
      const rules = config && config.siteOverrides;
      if (!rules || typeof rules !== 'object') return out;
      const h = bridgeCleanHost(host);
      if (!h) return out;
      for (const pattern of Object.keys(rules)) {
        const d = bridgeCleanHost(pattern);
        if (!d || !hostMatchesSite(h, d)) continue;
        const entry = rules[pattern];
        if (!entry || typeof entry !== 'object') continue;
        for (const key of Object.keys(entry)) {
          if (entry[key] === false && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(key)) out[key] = false;
        }
      }
    } catch (_) {}
    return out;
  }

  function bridgeHostAllowedByUser() {
    return bridgeHostMatchesList(location.hostname, bridgeActiveAllowlist(bridgeConfig));
  }

  // ---- fingerprint noise in this frame (SEC-05)
  // ancestorOrigins includes cross-origin ancestors; about:blank and blob: retain their creators' origins.
  function bridgeHostOfOrigin(origin) {
    try {
      const o = String(origin || '');
      if (!o || o === 'null') return '';
      return bridgeCleanHost(new URL(o).hostname);
    } catch (_) { return ''; }
  }
  function bridgeOwnHost() {
    let h = '';
    try { h = bridgeCleanHost(location.hostname); } catch (_) { h = ''; }
    if (h) return h;
    try { return bridgeHostOfOrigin(location.origin); } catch (_) { return ''; }
  }
  function bridgeTopHost() {
    try {
      if (window === window.top) return bridgeOwnHost();
      const list = location.ancestorOrigins;
      if (!list || !list.length) return '';
      return bridgeHostOfOrigin(list[list.length - 1]);
    } catch (_) { return ''; }
  }
  // Resolve frame noise in ISOLATED and include it in signed config. Both frame and top-site choices
  // apply: pausing a page must also pause its embedded payment/captcha frames.
  // Frame-host overrides are already in clean; consult top-host overrides here.
  /* 'max' for the opt-in noise, 'standard' for the default shield, '' for none. A frame follows its own host and the
     page around it, so a site that turned either off is never noised through a frame. */
  function bridgeFrameNoiseLevel(clean) {
    try {
      if (!clean || clean.enabled === false) return '';
      let noise = clean.antiFingerprintNoise === true;
      let alias = clean.antiFingerprint === true;
      let shield = clean.fingerprintShield !== false;
      if (!noise && !alias && !shield) return '';
      const own = bridgeOwnHost();
      if (typeof wardenOneHostedAppHost === 'function' && wardenOneHostedAppHost(own)) return '';
      if (own && bridgeHostMatchesList(own, clean.allowlist)) return '';
      const top = bridgeTopHost();
      if (typeof wardenOneHostedAppHost === 'function' && wardenOneHostedAppHost(top)) return '';
      if (top && top !== own) {
        if (bridgeHostMatchesList(top, clean.allowlist)) return '';
        const topOff = bridgeSiteOverridesFor(clean, top);
        if (topOff.antiFingerprintNoise === false) noise = false;
        if (topOff.antiFingerprint === false) alias = false;
        if (topOff.fingerprintShield === false) shield = false;
      }
      return noise || alias ? 'max' : shield ? 'standard' : '';
    } catch (_) { return ''; }
  }
  function bridgeFrameNoiseAllowed(clean) { return bridgeFrameNoiseLevel(clean) !== ''; }

  function bridgeFrameClientHintsAllowed(clean) {
    try {
      if (!clean || clean.enabled === false || clean.clientHintProtection === false) return false;
      const own = bridgeOwnHost(), top = bridgeTopHost();
      for (const host of [own, top]) {
        if (!host) continue;
        if (bridgeHostMatchesList(host, clean.allowlist)) return false;
        if (typeof wardenOneHostedAppHost === 'function' && wardenOneHostedAppHost(host)) return false;
      }
      const off = top && top !== own ? bridgeSiteOverridesFor(clean, top) : {};
      return off.enabled !== false && off.clientHintProtection !== false;
    } catch (_) { return false; }
  }
  function bridgeFrameLearningAllowed(clean) {
    try {
      if (!clean || clean.enabled === false || clean.trackerLearner === false) return false;
      const own = bridgeOwnHost(), top = bridgeTopHost();
      if ([own, top].some(host => host && bridgeHostMatchesList(host, clean.allowlist))) return false;
      const off = top && top !== own ? bridgeSiteOverridesFor(clean, top) : {};
      return off.enabled !== false && off.trackerLearner !== false;
    } catch (_) { return false; }
  }

  function bridgeFrameGrabberWarningAllowed() {
    if (!bridgeConfigReady || bridgeConfig.enabled !== true || bridgeConfig.warnGrabberDomains !== true) return false;
    const own = bridgeOwnHost();
    if (!own) return false;
    const allowlist = bridgeActiveAllowlist(bridgeConfig);
    if (bridgeHostMatchesList(own, allowlist)) return false;
    const top = bridgeTopHost();
    if (top && top !== own) {
      if (bridgeHostMatchesList(top, allowlist)) return false;
      const off = bridgeSiteOverridesFor(bridgeConfig, top);
      if (off.enabled === false || off.warnGrabberDomains === false) return false;
    }
    return true;
  }

  /* WebGL is a page-tree choice: a cross-origin game or viewer embedded by a selected site
     follows the top page, rather than escaping because its own frame has another hostname. */
  function bridgeFrameWebGLDisabled(clean) {
    try {
      if (!clean || clean.enabled === false) return false;
      const mode = /^(?:selected|everywhere)$/.test(String(clean.webglSaverMode || '')) ? String(clean.webglSaverMode) : 'off';
      const host = bridgeTopHost() || bridgeOwnHost();
      if (!host || mode === 'off') return false;
      if (bridgeHostMatchesList(host, clean.allowlist)) return false;
      if (mode === 'selected') return bridgeHostMatchesList(host, sanitizeBridgeHostList(clean.webglSaverBlockHosts, 300));
      return !bridgeHostMatchesList(host, sanitizeBridgeHostList(clean.webglSaverAllowHosts, 300));
    } catch (_) { return false; }
  }

  const SEARCH_AI_PREPAINT_CSS = [
    ':is(.MjjYud,div[data-hveid],div[jscontroller],div[jsname],g-section-with-header,section,aside):has(#m-x-content):not(:has(#rso,#search,#res,#center_col,.related-question-pair))',
    ':is(#m-x-content):not(:has(#rso,#search,#res,#center_col))',
    '#llm-answer,.llm-answer,[data-testid="llm-answer"],[data-testid="ai-answer"],[data-testid="answer-with-ai"]',
  ].join(',') + '{display:none!important;visibility:hidden!important;pointer-events:none!important;}' +
    ':is(html,#rso,#search,#res,#center_col) .related-question-pair #m-x-content{display:block!important;visibility:visible!important;pointer-events:auto!important;}';
  const SEARCH_SPONSORED_PREPAINT_CSS = [
    '#tads,#tadsb,#bottomads,#taw,#tvcap,.commercial-unit-desktop-top,.commercial-unit-desktop-rhs,.commercial-unit-mobile-top,.pla-unit,.uEierd,[data-text-ad],[data-pla],[data-google-query-id],div[aria-label="Ads"],div[aria-label="Sponsored"]',
    '[data-testid="ad"],[data-testid="ad-result"],[data-testid="sponsored-result"],.ad-result,.sponsored-result',
  ].join(',') + '{display:none!important;visibility:hidden!important;pointer-events:none!important;}' +
    ':is(html,#rso,#search,#res,#center_col) .related-question-pair :is(div[aria-label="Sponsored"],div[aria-label="Ads"]){display:block!important;visibility:visible!important;pointer-events:auto!important;}';

  function bridgeIsSearchResults() {
    try {
      return (/(^|\.)google\.[a-z.]+$/i.test(location.hostname) && /^\/(search|webhp)?$/i.test(location.pathname || '/'))
        || (location.hostname === 'search.brave.com' && /^\/search$/i.test(location.pathname || '/'));
    } catch (_) {
      return false;
    }
  }

  function bridgeSearchAiCleanupOn() {
    return bridgeConfigReady
      && bridgeConfig.enabled !== false
      && (bridgeConfig.blockSearchAiAnswers === true || bridgeConfig.googleSearchResultCleanup === true)
      && !bridgeHostAllowedByUser();
  }

  function bridgeSearchSponsoredCleanupOn() {
    return bridgeConfigReady
      && bridgeConfig.enabled !== false
      && (bridgeConfig.blockSponsoredSearchResults === true || bridgeConfig.googleSearchResultCleanup === true)
      && !bridgeHostAllowedByUser();
  }

  function bridgeSyncGoogleCleanupCss() {
    try {
      if (!bridgeIsSearchResults()) return;
      const syncOne = (id, on, css) => {
        const existing = document.getElementById(id);
        if (!on) {
          if (existing) existing.remove();
          return;
        }
        if (existing) return;
        const s = document.createElement('style');
        s.id = id;
        s.textContent = css;
        (document.head || document.documentElement).appendChild(s);
      };
      syncOne('wo-search-ai-cleanup-prepaint-css', bridgeSearchAiCleanupOn(), SEARCH_AI_PREPAINT_CSS);
      syncOne('wo-search-sponsored-cleanup-prepaint-css', bridgeSearchSponsoredCleanupOn(), SEARCH_SPONSORED_PREPAINT_CSS);
    } catch (_) {}
  }

  const SAFE_BROWSING_INTENT_TTL_MS = 8000;
  const safeBrowsingIntentUrls = [];
  let safeBrowsingTrustedAt = 0;
  function safeBrowsingCanonicalUrl(raw) {
    try {
      const u = new URL(String(raw || ''), location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      u.hash = '';
      return u.href;
    } catch (_) {
      return '';
    }
  }
  function rememberSafeBrowsingIntent(raw) {
    const href = safeBrowsingCanonicalUrl(raw);
    if (!href) return;
    const now = Date.now();
    safeBrowsingIntentUrls.push({ href, at: now });
    while (safeBrowsingIntentUrls.length > 40) safeBrowsingIntentUrls.shift();
  }
  function rememberSafeBrowsingRedirectTargets(raw) {
    try {
      const href = safeBrowsingCanonicalUrl(raw);
      if (!href) return;
      const u = new URL(href);
      ['url', 'u', 'q', 'adurl', 'target', 'dest', 'destination', 'redirect', 'redirect_url', 'to'].forEach((key) => {
        const v = u.searchParams.get(key);
        if (/^https?:\/\//i.test(String(v || ''))) rememberSafeBrowsingIntent(v);
      });
    } catch (_) {}
  }
  function markTrustedSafeBrowsingEvent(e) {
    if (!e || e.isTrusted === false) return false;
    safeBrowsingTrustedAt = Date.now();
    return true;
  }
  function safeBrowsingFormAction(form) {
    try {
      return form && (form.getAttribute('action') || form.action) || location.href;
    } catch (_) {
      return location.href;
    }
  }
  function safeBrowsingIntentAllowed(rawUrl, context) {
    const href = safeBrowsingCanonicalUrl(rawUrl);
    if (!href) return false;
    const now = Date.now();
    for (let i = safeBrowsingIntentUrls.length - 1; i >= 0; i--) {
      if (now - safeBrowsingIntentUrls[i].at > SAFE_BROWSING_INTENT_TTL_MS) safeBrowsingIntentUrls.splice(i, 1);
    }
    const current = safeBrowsingCanonicalUrl(location.href);
    if (href === current) return true;
    if (safeBrowsingIntentUrls.some((item) => item.href === href)) return true;
    // Payment guards can use fetch/XHR after the click/input event that submitted
    // the checkout. There may be no DOM form action to bind to, so keep this short.
    return context === 'form' && now - safeBrowsingTrustedAt <= 2500;
  }
  try {
    woOn(document, 'click', (e) => {
      if (!markTrustedSafeBrowsingEvent(e)) return;
      const target = e.target;
      const link = target && target.closest ? target.closest('a[href],area[href]') : null;
      if (link) {
        rememberSafeBrowsingIntent(link.href || link.getAttribute('href'));
        rememberSafeBrowsingRedirectTargets(link.href || link.getAttribute('href'));
      }
      const form = target && target.closest ? target.closest('form') : null;
      if (form) rememberSafeBrowsingIntent(safeBrowsingFormAction(form));
    }, true);
    woOn(document, 'submit', (e) => {
      if (!markTrustedSafeBrowsingEvent(e)) return;
      rememberSafeBrowsingIntent(location.href);
      rememberSafeBrowsingIntent(safeBrowsingFormAction(e.target));
    }, true);
    woOn(document, 'paste', (e) => {
      if (!markTrustedSafeBrowsingEvent(e)) return;
      rememberSafeBrowsingIntent(location.href);
      const target = e.target;
      const form = target && target.closest ? target.closest('form') : null;
      if (form) rememberSafeBrowsingIntent(safeBrowsingFormAction(form));
    }, true);
    woOn(document, 'input', (e) => {
      const target = e && e.target;
      if (!markTrustedSafeBrowsingEvent(e) || !target) return;
      const hay = String((target.name || '') + ' ' + (target.id || '') + ' ' + (target.autocomplete || '') + ' ' + (target.placeholder || '')).toLowerCase();
      if (/cc-|card|credit|debit|cardnumber|ccnum|pan|cvc|cvv|security.?code/.test(hay)) {
        rememberSafeBrowsingIntent(location.href);
        const form = target.closest ? target.closest('form') : null;
        if (form) rememberSafeBrowsingIntent(safeBrowsingFormAction(form));
      }
    }, true);
  } catch (_) {}

  /* Download intent stays in ISOLATED world. Page messages cannot manufacture trusted clicks. */
  const downloadDocumentStartedAt = Date.now();
  let downloadGesture = null;
  let dismissDownloadOffer = null;
  const downloadApprovedLinks = new WeakSet();
  const DOWNLOAD_INTENT_MS = 30000;
  const DOWNLOAD_FILE_PATTERN = /\.(?:exe|msi|msix|scr|bat|cmd|ps1|vbs|js|jar|apk|dmg|pkg|zip|7z|rar|pdf|docx?|xlsx?|csv|png|jpe?g|mp[34]|webm)(?:$|[?#])/i;
  const DOWNLOAD_ACTIVE_PATTERN = /\.(?:exe|msi|msix|scr|bat|cmd|ps1|vbs|js|jar|apk|dmg|pkg)$/i;
  let downloadNavigationRemembered = false;

  function forcedDownloadGuardOn() {
    if (!bridgeConfigReady || bridgeConfig.enabled === false || bridgeConfig.forcedDownloadProtection !== true || bridgeHostAllowedByUser()) return false;
    for (const host of [bridgeOwnHost(), bridgeTopHost()]) {
      const off = bridgeSiteOverridesFor(bridgeConfig, host);
      if (off.enabled === false || off.forcedDownloadProtection === false) return false;
    }
    return true;
  }
  function downloadControl(event) {
    const path = event.composedPath ? event.composedPath() : [event.target];
    for (const node of path) {
      if (node && node.closest) {
        /* Chat apps draw file links as role="link" spans with no address, and menus as menu items. */
        const control = node.closest('a[href],area[href],button,input[type="submit"],input[type="button"],[role="button"],[role="link"],[role="menuitem"]');
        if (control) return control;
      }
    }
    return null;
  }
  function sameDownloadAddress(a, b) {
    try { return !!a && !!b && new URL(a).href.split('#')[0] === new URL(b).href.split('#')[0]; } catch (_) { return false; }
  }
  /* A request whose control named a file covers that file. One that named none covers the first
     file the page then starts, and retries of it, so a second unrelated file cannot ride on it. */
  function downloadRequestNamesFile(gesture) {
    return gesture.label === 'Download once' || /^(?:blob|data):/i.test(gesture.href || '') || DOWNLOAD_FILE_PATTERN.test(gesture.href || '');
  }
  function downloadIntentCovers(gesture, href) {
    if (downloadRequestNamesFile(gesture)) return sameDownloadAddress(gesture.href, href);
    if (!gesture.startedHref) gesture.startedHref = href;
    return sameDownloadAddress(gesture.startedHref, href);
  }
  function rememberDownloadNavigation(details) {
    if (!forcedDownloadGuardOn()) return;
    let href = '';
    try {
      const target = new URL(details.href);
      if (details.requested && !downloadRequestNamesFile(details) && target.origin === location.origin
        && !sameDownloadAddress(target.href, location.href)) href = target.href;
    } catch (_) {}
    if (!href && !downloadNavigationRemembered) return;
    downloadNavigationRemembered = !!href;
    try { chrome.runtime.sendMessage({ kind: 'download-navigation-intent', href }, () => { void chrome.runtime.lastError; }); } catch (_) {}
  }
  function adoptDownloadNavigationIntent(intent) {
    if (downloadGesture || !forcedDownloadGuardOn() || !intent || intent.navigation !== true
      || intent.requested !== true || !Number.isFinite(intent.at) || Date.now() - intent.at < 0
      || Date.now() - intent.at > DOWNLOAD_INTENT_MS) return;
    downloadGesture = { at: intent.at, requested: true, href: '', claimed: '', label: 'Download', navigation: true };
  }
  function downloadControlVisible(control) {
    if (!control || !control.isConnected) return false;
    const style = getComputedStyle(control);
    if (control.hidden || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = control.getBoundingClientRect();
    if (rect.width >= 3 && rect.height >= 3) return true;
    if (style.display === 'inline' && typeof control.querySelector === 'function') {
      const media = control.querySelector('img,picture,svg,canvas');
      if (media) {
        const ms = getComputedStyle(media);
        const mr = media.getBoundingClientRect();
        return !media.hidden && ms.display !== 'none' && ms.visibility !== 'hidden'
          && Number(ms.opacity) !== 0 && mr.width >= 3 && mr.height >= 3;
      }
    }
    return false;
  }
  function downloadControlDetails(control) {
    const label = String(control.innerText || control.value || control.getAttribute('aria-label') || '').trim().slice(0, 160);
    const rawHref = String(control.href || '');
    const href = rawHref.length <= 8192 ? rawHref : '';
    const rawClaimed = String(control.getAttribute('download') || '');
    const claimed = rawClaimed.length <= 255 ? rawClaimed : '';
    const requested = /\b(download|save|export|install|generate|build)\b/i.test(label)
      || /\bget\s+(?:the\s+)?(?:app|installer|file|setup)\b/i.test(label) || DOWNLOAD_FILE_PATTERN.test(label)
      || (DOWNLOAD_FILE_PATTERN.test(href) && /\b(windows|macos|linux|android|ios)\b/i.test(label));
    return { label, href, claimed, download: control.hasAttribute('download'), requested };
  }
  function downloadProductMismatch(details, filename) {
    if (!DOWNLOAD_ACTIVE_PATTERN.test(filename) || !/\/downloads?\//i.test(location.pathname)
      || !/\bdownload\b/i.test(details.label)) return false;
    try { if (new URL(details.href).origin === location.origin) return false; } catch (_) { return false; }
    const deliveredWords = filename.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length >= 3
      && !/^(exe|msi|msix|setup|installer|install|windows|win|x64|x86|amd64|arm64|latest|release|update|download)$/.test(word));
    if (deliveredWords.length < 2) return false;
    const heading = document.querySelector('main h1,article h1,h1');
    const product = String(heading && heading.textContent || '').toLowerCase().slice(0, 160);
    const tokens = product.match(/[a-z0-9]{3,}/g) || [];
    const meaningful = tokens.filter(word => !/^(download|windows|macos|linux|free|software|latest|version|installer|setup)$/.test(word));
    const file = filename.toLowerCase().replace(/[^a-z0-9]/g, '');
    return meaningful.length >= 2 && !meaningful.some(word => file.includes(word));
  }
  function offerUnexpectedDownload(details, why) {
    if (dismissDownloadOffer) dismissDownloadOffer();
    let destination;
    try { destination = new URL(details.href, location.href); } catch (_) { return; }
    const offer = woOwnedOverlay('wo-unexpected-download');
    const root = offer.root();
    if (!root) return;
    // Pages can revoke a generated file URL as soon as their original click returns.
    const abort = destination.protocol === 'blob:' ? new AbortController() : null;
    const retained = abort && fetch(destination.href, { signal: abort.signal }).catch(() => null);
    const dismiss = () => {
      if (dismissDownloadOffer !== dismiss) return;
      if (abort) abort.abort();
      offer.destroy();
      dismissDownloadOffer = null;
    };
    dismissDownloadOffer = dismiss;
    const box = document.createElement('div');
    box.setAttribute('style', WO_MODAL.panel('390px', '14px')
      + 'position:fixed!important;bottom:16px!important;right:16px!important;z-index:2147483647!important;pointer-events:auto!important;');
    const title = document.createElement('strong');
    title.setAttribute('style', WO_MODAL.title);
    title.textContent = 'WardenOne: Unexpected download stopped';
    const text = document.createElement('p');
    text.setAttribute('style', WO_MODAL.body);
    text.textContent = why + ' Destination: ' + destination.hostname + destination.pathname.slice(-160);
    const allow = document.createElement('button');
    allow.textContent = 'Download once';
    allow.setAttribute('style', WO_MODAL.button(true, '12px'));
    woOn(allow, 'click', async event => {
      if (!event.isTrusted || allow.disabled || dismissDownloadOffer !== dismiss) return;
      allow.disabled = true;
      let savedUrl = '';
      if (retained) {
        const response = await retained;
        if (dismissDownloadOffer !== dismiss) return;
        const file = response && response.ok ? await response.blob().catch(() => null) : null;
        if (dismissDownloadOffer !== dismiss) return;
        if (!file) {
          text.textContent = 'This file is no longer available. Try downloading it again from the page.';
          return;
        }
        savedUrl = URL.createObjectURL(file);
      }
      dismiss();
      const link = document.createElement('a');
      link.href = savedUrl || destination.href;
      if (details.download) link.download = details.claimed;
      link.rel = 'noopener';
      downloadApprovedLinks.add(link);
      downloadGesture = { at: Date.now(), requested: true, href: link.href, label: 'Download once', claimed: details.claimed };
      try {
        (document.body || document.documentElement).appendChild(link);
        link.click();
      } finally {
        link.remove();
        if (savedUrl) URL.revokeObjectURL(savedUrl);
      }
    });
    const cancel = document.createElement('button');
    cancel.textContent = 'Cancel';
    cancel.setAttribute('style', WO_MODAL.button(false, '12px'));
    woOn(cancel, 'click', event => { if (event.isTrusted) dismiss(); });
    box.append(title, text, allow, cancel); root.appendChild(box);
    offer.dialog({ label: 'WardenOne unexpected download', description: why });
    offer.mount();
  }
  function observeDownloadGesture(event) {
    const control = downloadControl(event);
    if (control && downloadApprovedLinks.has(control)) return;
    const details = control ? downloadControlDetails(control) : { label: '', href: '', claimed: '', requested: false };
    const fileLink = DOWNLOAD_FILE_PATTERN.test(details.href) || details.download;
    const visible = control && (details.requested || fileLink) && downloadControlVisible(control);
    const trusted = event.isTrusted === true;
    const previous = downloadGesture;
    if (trusted) downloadGesture = Object.assign({ at: Date.now() }, details,
      { visible: !!visible, requested: !!(visible && details.requested) || (event.type === 'contextmenu' && !!details.href) });
    if (trusted && event.type !== 'contextmenu') rememberDownloadNavigation(Object.assign({}, details, { requested: !!(visible && details.requested) }));
    if (!forcedDownloadGuardOn() || !control || !details.href || !/^https?:|^blob:|^data:/i.test(details.href)) return;
    if (!fileLink || event.type === 'contextmenu') return;
    let filename = '';
    try { filename = decodeURIComponent(new URL(details.href).pathname.split('/').pop()); } catch (_) {}
    const active = DOWNLOAD_ACTIVE_PATTERN.test(filename) || DOWNLOAD_ACTIVE_PATTERN.test(details.claimed || '');
    const recentSameNonActive = !trusted && !active && previous && previous.visible === true
      && Date.now() - previous.at <= DOWNLOAD_INTENT_MS
      && sameDownloadAddress(previous.href, details.href);
    const recentRequest = (!trusted && previous && previous.requested && Date.now() - previous.at <= DOWNLOAD_INTENT_MS
      && downloadIntentCovers(previous, details.href)) || recentSameNonActive;
    let why = '';
    if (!trusted && !recentRequest) why = 'The page started this download without a visible download request.';
    else if (trusted && !visible) why = 'A hidden control tried to start this download.';
    else if (trusted && active && !details.requested) why = 'This control did not identify itself as a download.';
    else if (trusted && downloadProductMismatch(details, filename)) why = 'This installer filename does not match the product heading on this page.';
    if (!why) return;
    event.preventDefault(); event.stopImmediatePropagation();
    downloadGesture = previous;
    offerUnexpectedDownload(details, why);
  }
  woOn(window, 'click', observeDownloadGesture, true);
  woOn(window, 'auxclick', observeDownloadGesture, true);
  woOn(window, 'contextmenu', observeDownloadGesture, true);
  woOn(window, 'keydown', event => {
    if (!event.isTrusted) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      downloadGesture = { at: Date.now(), requested: true, href: '', claimed: '', label: 'Save page' };
    } else if (event.key === 'Enter' || event.key === ' ') {
      const control = downloadControl(event);
      const details = control ? downloadControlDetails(control) : { requested: false, href: '', claimed: '', label: '' };
      downloadGesture = Object.assign({ at: Date.now() }, details, { requested: !!(control && details.requested && downloadControlVisible(control)) });
      rememberDownloadNavigation(downloadGesture);
    }
  }, true);
  woOnMessage((msg, sender, respond) => {
    if (!msg || msg.kind !== 'download-intent-query' || sender.id !== chrome.runtime.id || sender.tab) return;
    const gesture = downloadGesture && Date.now() - downloadGesture.at <= DOWNLOAD_INTENT_MS ? downloadGesture : null;
    /* The first download a request covers claims it; any other download finds it spent. */
    const id = String(msg.downloadId || '').slice(0, 40);
    const urls = Array.isArray(msg.urls) ? msg.urls.slice(0, 2).map((u) => String(u || '').slice(0, 8192)) : [];
    if (downloadGesture && downloadGesture.requested && id && !downloadGesture.claimedBy
      && (!downloadRequestNamesFile(downloadGesture) || urls.some((u) => sameDownloadAddress(u, downloadGesture.href)))) downloadGesture.claimedBy = id;
    const spent = !!(downloadGesture && downloadGesture.claimedBy && id && downloadGesture.claimedBy !== id);
    /* The browser's PDF viewer draws its own Save button where no page script can press it or be seen
       pressing it, so a PDF document asking to save itself is the reader's Save. */
    respond({ ok: true, configured: bridgeConfigReady, enabled: forcedDownloadGuardOn(), url: location.href, startedAt: downloadDocumentStartedAt, hadGesture: !!downloadGesture,
      spent, gesture, productMismatch: !!(gesture && downloadProductMismatch(gesture, String(msg.filename || '').slice(0, 200))),
      pdfViewer: document.contentType === 'application/pdf' });
  });

  const FRAME_CONFIG_FIELDS = [
    'enabled', 'allowlist', 'frameSite', 'frameNoise', 'frameNoiseLevel', 'frameClientHints', 'frameTrackerLearning', 'webglDisabled',
    'blockForcedPopups', 'strictPopupShield', 'blockPopupTricks', 'riskyAppLinks',
    'blockTokenExfil', 'detectSkimmers', 'paymentCardGuard', 'gestureWindowMs',
    'blockThirdPartyCookies', 'frameCookieIsolation', 'blockSupercookies', 'storageAccessGuard',
    'blockAllStorageAccess', 'commandPasteGuard', 'permissionChainGuard',
    'adShield', 'scriptletEngine', 'twitchAdBlock', 'twitchSteadyPlayback',
  ];
  function mainWorldConfigForHost(source, host, frameOnly) {
    source = source || {};
    const current = normalizeBridgeHost(host);
    if (frameOnly) {
      /* A child has no engine; select guard settings without copying private or top-only data. */
      const frame = {};
      for (const field of FRAME_CONFIG_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(source, field)) frame[field] = source[field];
      }
      frame.allowlist = current && bridgeHostMatchesList(current, source.allowlist) ? [current] : [];
      return frame;
    }
    const clean = Object.assign({}, source || {});
    clean.allowlist = current && bridgeHostMatchesList(current, clean.allowlist) ? [current] : [];
    // type|host entries name other sites the user visited; the page gets only its own, keyed by
    // type, in the host form the worker uses for these keys (toastMemoryKey).
    const toastHost = String(host || '').replace(/^www./, '').toLowerCase();
    const forThisSite = (map, byType) => {
      const out = {};
      if (!map || typeof map !== 'object') return out;
      // A mute of 0 lasts forever, so it outlasts any end time.
      const keep = (name, until) => {
        const had = out[name];
        out[name] = had === undefined ? until : (had === 0 || until === 0 ? 0 : Math.max(Number(had), Number(until)));
      };
      for (const key of Object.keys(map)) {
        const bar = key.indexOf('|');
        if (bar < 0) { if (byType) keep(key, map[key]); continue; }
        if (key.slice(bar + 1) === toastHost) keep(byType ? key.slice(0, bar) : key, map[key]);
      }
      return out;
    };
    clean.toastMutes = forThisSite(clean.toastMutes, true);
    clean.toastMemory = forThisSite(clean.toastMemory, false);
    delete clean.forgetMeList;
    delete clean.allowlistUntil;
    delete clean.siteOverrides;
    delete clean.memoryNeverSleepHosts;
    delete clean.rebindQuarantine;
    for (const field of Object.keys(clean)) {
      if (/ByHost$|Key$/.test(field)) delete clean[field];
    }
    return clean;
  }

  const sendConfig = (overrides) => {
    const raw = (overrides && typeof overrides === 'object') ? overrides : {};
    const replaying = raw === bridgeConfig;
    bridgeConfig = Object.assign({}, bridgeConfig, raw);
    bridgeConfig.allowlist = sanitizeBridgeHostList(bridgeConfig.allowlist, 1000);
    bridgeConfig.forgetMeList = sanitizeBridgeHostList(bridgeConfig.forgetMeList, 1000);
    bridgeConfigReady = true;
    bridgeSyncGoogleCleanupCss();
    const clean = Object.assign({}, raw);
    if (bridgeConfig.frameCookieIsolation !== undefined
      && !Object.prototype.hasOwnProperty.call(clean, 'frameCookieIsolation')) {
      clean.frameCookieIsolation = bridgeConfig.frameCookieIsolation;
    }
    // Provider API keys must never reach the MAIN world. Anything ending in "Key" is stripped by pattern, so a new provider
    // cannot leak; tools/test-secret-hygiene.js checks this.
    for (const field of Object.keys(clean)) {
      if (/Key$/.test(field)) delete clean[field];
    }
    delete clean.forgetMeAllConfirmedAt;
    // Everything downstream reads clean.allowlist and never learns that a pass
    // was temporary, which is the point: one resolution, no second opinion.
    clean.allowlist = sanitizeBridgeHostList(bridgeActiveAllowlist(clean), 1000);
    delete clean.allowlistUntil;
    // Per-site switches are applied here rather than shipped as data, so no
    // downstream script has to remember to consult them.
    const siteOff = bridgeSiteOverridesFor(clean, location.hostname);
    if (badgeControlsPanel && !replaying) {
      const global = {};
      const keys = new Set(badgeProtectionEvents.eventIds().flatMap(type => badgeProtectionEvents.pauseKeysFor(type)));
      for (const key of ['enabled', ...keys]) if (typeof raw[key] === 'boolean') global[key] = raw[key];
      const state = { global };
      if (Object.prototype.hasOwnProperty.call(raw, 'siteOverrides')) {
        const local = raw.siteOverrides && raw.siteOverrides[bridgeCleanHost(location.hostname)];
        state.paused = Object.keys(siteOff).filter(key => keys.has(key));
        state.local = Object.keys(local || {}).filter(key => keys.has(key) && local[key] === false);
      }
      badgeControlsPanel.configure(state);
    }
    for (const key of Object.keys(siteOff)) {
      if (typeof clean[key] === 'boolean') clean[key] = false;
      // The bridge's own gates (permission chain, script drift, login age, search cleanup) read
      // bridgeConfig, not the copy handed to the page; an override the page saw and the bridge
      // did not was half an exception (FEAT-01).
      if (typeof bridgeConfig[key] === 'boolean') bridgeConfig[key] = false;
    }
    clean.siteOverridesApplied = Object.keys(siteOff).filter((k) => typeof clean[k] === 'boolean');
    // Decided while siteOverrides is still here to consult for the top host (SEC-05). The engine
    // in the top frame ignores this field and decides for itself, as it always has.
    clean.frameNoiseLevel = bridgeFrameNoiseLevel(clean);
    clean.frameNoise = clean.frameNoiseLevel !== '';
    clean.frameClientHints = bridgeFrameClientHintsAllowed(clean);
    clean.frameTrackerLearning = bridgeFrameLearningAllowed(clean);
    clean.webglDisabled = bridgeFrameWebGLDisabled(clean);
    delete clean.webglSaverMode;
    delete clean.webglSaverBlockHosts;
    delete clean.webglSaverAllowHosts;
    delete clean.siteOverrides;
    // Project Silent mode onto showToasts/showBadge in the merged config without changing stored preferences.
    // Read the merged view so partial updates cannot re-enable presentation while Silent is active.
    gateSilentPresentation(clean, bridgeConfig.silentMode === true);
    clean.forgetMeList = sanitizeBridgeHostList(clean.forgetMeList, 1000);
    // Engine-only host lists have a separate MAC, so other MAIN-world readers do not hash
    // them. Child frames have no engine and receive none.
    let hostLists = null;
    if (BRIDGE_TOP_FRAME) {
      // raw.*Extra lists are user or remote supplied and need the full gate. The learned and supplemental lists already
      // passed it when stored.
      const pageHost = String(location.hostname || '').replace(/^www\./, '').toLowerCase();
      const pageSuffixes = new Set();
      for (let suffix = pageHost; suffix;) {
        pageSuffixes.add(suffix);
        const dot = suffix.indexOf('.');
        suffix = dot < 0 ? '' : suffix.slice(dot + 1);
      }
      /* Learned loggers come from this reader's own browsing and the page can read this message.
         Their network rules block them everywhere, so only an entry naming this page goes out. */
      const grabberExtras = mergeNormalizedHostLists(1500,
        sanitizeBridgeHostList(raw.grabberDomainsExtra, 1500),
        learnedGrabberDomains.filter((host) => pageSuffixes.has(host)),
        supplementalLists.grabberDomainsExtra);
      const adultExtras = mergeNormalizedHostLists(3000,
        sanitizeBridgeHostList(raw.adultDomainsExtra, 3000),
        supplementalLists.adultDomainsExtra);
      const paymentExtras = mergeNormalizedHostLists(300,
        sanitizeBridgeHostList(raw.trustedPaymentHostsExtra, 300),
        supplementalLists.trustedPaymentHostsExtra);
      hostLists = {};
      if (grabberExtras.length) hostLists.grabberDomainsExtra = grabberExtras;
      // The engine checks adult hosts only against this page. Keep the original merged
      // order and cap, then send only entries that can match its hostname check.
      const matchingAdults = adultExtras.filter((host) => pageSuffixes.has(host));
      if (matchingAdults.length) hostLists.adultDomainsExtra = matchingAdults;
      if (paymentExtras.length) hostLists.trustedPaymentHostsExtra = paymentExtras;
      if (!Object.keys(hostLists).length) hostLists = null;
    }
    delete clean.grabberDomainsExtra;
    delete clean.adultDomainsExtra;
    delete clean.trustedPaymentHostsExtra;
    // This frame's own site, from the bridge's own state only: an options-page config-update
    // carries no site, and a value that arrived inside overrides would be a second opinion on
    // who this frame is. Inside the signed copy, so the page cannot supply one either (SEC-07).
    clean.frameSite = bridgeFrameSite;
    const pageConfig = mainWorldConfigForHost(clean, location.hostname, !BRIDGE_TOP_FRAME);
    if (typeof deferredConfigListeners !== 'undefined') { deferredLastConfig = pageConfig; for (const fn of deferredConfigListeners) { try { fn(pageConfig); } catch (_) {} } }
    if (badgeControlsPanel && (pageConfig.enabled === false || pageConfig.showBadge === false)) badgeControlsPanel.close();
    const message = signed('config', JSON.stringify(pageConfig), { source: 'wardenone', kind: 'config', token: TOKEN, overrides: pageConfig });
    if (hostLists) {
      message.lists = hostLists;
      message.listsMac = signedPart('config-lists', JSON.stringify(hostLists), message);
    }
    postToPage(message);
    try { document.dispatchEvent(new CustomEvent('wo-bridge-config-ready')); } catch (_) {}
  };
  try {
    window.__woIsolatedBridge = Object.freeze({
      getKey: () => KEY,
      getToken: () => TOKEN,
      getConfig: () => deferredLastConfig,
      onConfig: (fn) => { if (typeof fn === 'function') { deferredConfigListeners.add(fn); if (deferredLastConfig) fn(deferredLastConfig); } },
      getBadgeTheme: () => ({ dark: badgeThemeResolved === 'dark', ready: badgeThemeResolved !== null }),
      getBadgeActivity: () => deferredLastBadgeActivity,
      warningVisible: (card) => warningIsVisible(card, card),
      claimPendingToasts: () => { deferredReady = true; return deferredPendingToasts.splice(0); },
      sendRequest: (payload, onResult) => {
        const done = (res) => { if (typeof onResult === 'function') { try { onResult(res); } catch (_) {} } };
        const msg = Object.assign({}, payload || {});
        if (msg.kind === 'badge-rule-menu' || msg.kind === 'badge-rule-menu-close') {
          const open = msg.kind === 'badge-rule-menu' ? (badgeControlsPanel ? badgeControlsPanel.toggle() : false) : (badgeControlsPanel && badgeControlsPanel.close(), false);
          done({ ok: true, open });
          return;
        }
        try {
          chrome.runtime.sendMessage(msg, (res) => {
            void chrome.runtime.lastError;
            done(res || { ok: false, error: 'No WardenOne response' });
          });
        } catch (_) { done({ ok: false, error: 'Could not reach WardenOne.' }); }
      },
    });
  } catch (_) {}
  const bridgeReplay = () => {
    // The key goes out again only while nothing but content scripts can be listening; a
    // detector registered after this bridge asks at its own document_start and gets it, a page
    // asking later gets the nonce and the config it has already seen.
    replayKey();
    publishBadgeTheme();
    postToPage({ source: 'wardenone-handshake', token: TOKEN });
    if (bridgeConfigReady) sendConfig(bridgeConfig);
  };
  try {
    window.__wardenOneBridgeReplay = bridgeReplay;
  } catch (_) {}

  // MAIN cannot call the ISOLATED window replay hook; use the shared document event instead.
  // Replay only the existing handshake/config, rate-limited with enough budget for every MAIN consumer.
  woOn(document, 'wo-bridge-replay', () => {
    if (!bridgeRateOk('wo-bridge-replay', 12, 60000)) return;
    try { bridgeReplay(); } catch (_) {}
  });

  // 1. Listen for the custom events the main-world trap dispatches on document,
  //    and forward block/detection counts to the background for the toolbar badge.
  /* ---- engine watchdog -------------------------------------------------------------
     ISOLATED watches for a missing or disposed MAIN engine and asks the worker to restore it.
     MAIN is page-controlled, so this detects outages rather than preventing all interference. */
  /* The engine has to PROVE it is there. SEC-03: require signed installed and synchronous challenge replies.
     Report document_start timing; repair reloads rather than injecting into a page-controlled document. */
  let bridgeEngineSeen = false;
  let bridgeEngineChecks = 0;
  let bridgePendingPong = null;
  const engineAnswers = () => {
    if (!KEY) return false;
    let nonce = '';
    try { const b = new Uint8Array(16); crypto.getRandomValues(b); for (let i = 0; i < b.length; i++) nonce += (b[i] < 16 ? '0' : '') + b[i].toString(16); } catch (_) { return false; }
    let answered = false;
    bridgePendingPong = { nonce, ok: () => { answered = true; } };
    try { document.dispatchEvent(new CustomEvent('wo-ping', { detail: { nonce } })); } catch (_) {}
    bridgePendingPong = null;
    return answered;
  };
  const bridgeCheckEngine = (why) => {
    if (bridgeEngineChecks++ > 4) return;   // never a loop, whatever the page does
    try {
      chrome.runtime.sendMessage({ kind: 'wo-engine-check', why: String(why || '').slice(0, 40), fresh: BRIDGE_FRESH, seen: bridgeEngineSeen },
        () => { void chrome.runtime.lastError; });
    } catch (_) { /* worker asleep; the next trigger will try again */ }
  };
  const bridgeVerifyEngine = (whenAbsent) => {
    if (!bridgeEngineSeen) { bridgeCheckEngine(whenAbsent); return; }
    if (!engineAnswers()) bridgeCheckEngine('disposed');
  };
  try {
    if (window.top === window && /^https?:$/.test(location.protocol)) {
      /* Long enough that a slow page has finished installing, short enough to matter. */
      woTimeout(() => { bridgeVerifyEngine('never-announced'); }, 6000);
      /* Coming back to a tab is a free moment to re-check, and it is when a page that
         switched the engine off after load would otherwise keep the benefit. */
      woOn(document, 'visibilitychange', () => {
        if (document.visibilityState === 'visible') bridgeVerifyEngine('still-absent');
      });
      /* And while the tab stays in front, a challenge now and then; a healthy engine answers
         for free, and only a failed answer costs a message. */
      woInterval(() => { if (document.visibilityState === 'visible' && bridgeEngineSeen) bridgeVerifyEngine('still-absent'); }, 45000);
    }
  } catch (_) {}

  /* SEC-15: interstitial requests navigate the tab, so require a signature over destination, reason,
     kind and monotonic sequence. A public routing token cannot authorize a branded Continue page. */
  let interstitialSeqSeen = 0;
  const interstitialRequestSigned = (detail) => {
    const seq = Number(detail && detail.seq);
    if (!KEY || !Number.isInteger(seq) || seq <= interstitialSeqSeen) return false;
    if (!__woAuth.same(detail.mac, engineMac('redirect-warning', seq + '\n' + String(detail.url) + '\n' + String(detail.why || '') + '\n' + String(detail.kind || '')))) return false;
    interstitialSeqSeen = seq;
    return true;
  };

  /* Capture at window before a page's document listener can stop propagation of a warning.
     MAIN dispatches on document; a non-bubbling event still travels down the capture path. */
  woOn(window, 'wo-event', (e) => {
    const d = (e && e.detail) || {};
    // Route only token-bearing events. The token is not treated as a true secret;
    // background learning and privileged actions are separately constrained.
    if (d.token !== TOKEN) return;
    const type = d.type || '';
    if (type === 'installed') {
      if (__woAuth.same(d.mac, engineMac('installed', TOKEN))) bridgeEngineSeen = true;
      return;
    }
    if (type === 'pong') {
      if (bridgePendingPong && d.nonce === bridgePendingPong.nonce && __woAuth.same(d.mac, engineMac('pong', bridgePendingPong.nonce))) bridgePendingPong.ok();
      return;
    }
    if (type === 'warning_panel') {
      if ((d.src === 'engine' || d.src === 'deferred') && eventSigned(d)) showOwnedMainWarning(d.detail);
      return;
    }
    if (type === 'warning_toast') {
      if (d.src === 'deferred' && eventSigned(d)) showOwnedMainToast(d.detail);
      return;
    }
    const securitySignal = type === 'behavioral_risk'
      || /^warned_(?:potential_)?xss_|^warned_potential_(?:dom_xss|xss_)|^warned_clickfix_|^warned_command_paste$/.test(type);
    if (type === 'detected_canvas_fingerprint') {
      if (d.src !== 'realm' || !eventSigned(d) || !bridgeRateOk('wo-canvas-observation', 1, 60000)) return;
      try { chrome.runtime.sendMessage({ kind: 'rg-block', type }, () => { void chrome.runtime.lastError; }); } catch (_) {}
      return;
    }
    /* Routine page actions go to the Site Dashboard's count only: no log entry and no badge. Signed, so a page cannot
       inflate them. */
    if (/^(?:cleaned_history_url|stripped_link_ping|cleaned_copied_link|consent_rejected|google_search_cleanup|scriptlet_mutator_blocked|youtube_ads_removed)$/.test(type)) {
      if (!eventSigned(d) || d.src === 'bridge') return;
      if (window !== window.top || !bridgeRateOk('wo-tally', 240, 60000)) return;
      const hidden = Number(d.detail && d.detail.hidden);
      const count = Number(d.detail && d.detail.count);
      const n = type === 'google_search_cleanup' && hidden > 0 ? Math.min(200, Math.floor(hidden))
        : type === 'youtube_ads_removed' && count > 0 ? Math.min(20, Math.floor(count)) : 1;
      let pageStart = 0;
      try { pageStart = Math.round(performance.timeOrigin); } catch (_) {}
      try {
        chrome.runtime.sendMessage({ kind: 'rg-tally', type, n, pageStart }, () => { void chrome.runtime.lastError; });
      } catch (_) {}
      return;
    }
    if (/^blocked_|^detected_|^gated_|^warned_/.test(type) || type === 'behavioral_risk') {
      /* Only a signed event is a finding (see eventSigned). The bridge's own notices are for the
         page's notice card and are not findings to record. */
      if (!eventSigned(d) || d.src === 'bridge') return;
      if (!bridgeRateOk(securitySignal ? 'wo-security-event' : 'wo-event', securitySignal ? 12 : 240, 60000)) return;
      /* With an overheard key the page could write the detail itself, so only the finding and its
         site are recorded, which is no more than the page could cause by really doing it. The image
         candidate keeps its address: the worker checks that address itself. */
      const detail = keySharedWithRelative && type !== 'detected_grabber_image_candidate' ? {} : boundedBridgeDetail(d.detail);
      try {
        chrome.runtime.sendMessage({ kind: 'rg-block', type, detail }, () => { void chrome.runtime.lastError; });
      } catch (_) {
        // background may be asleep; it's fine, the badge is best-effort
      }
      // silent === true keeps the user on their page without an interstitial.
      // A child-frame block reaches the top page through the worker's notice path.
      if (type === 'blocked_gestureless_nav' && d.detail && d.detail.url && d.detail.why !== 'no recent user gesture' && d.detail.silent !== true) {
        // And only the guard may ask for one (SEC-15); the badge above already has the block.
        const detail = redirectReviewDetail(d.detail);
        if (!detail) return;
        if (!interstitialRequestSigned(d.detail) || !keyTrustedNow()) return;
        try {
          chrome.runtime.sendMessage({ kind: 'redirect-warning', detail }, () => { void chrome.runtime.lastError; });
        } catch (_) {}
      }
    }
  }, true);

  /* Lets presses through an invisible box, shadow roots included. Judged here in full, so a page asking for it
     can only open a box nobody can see: any text, picture or painted part leaves it alone. */
  function openCoverAt(x, y) {
    try {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      const rootOf = (el) => (chrome.dom && chrome.dom.openOrClosedShadowRoot ? chrome.dom.openOrClosedShadowRoot(el) : el.shadowRoot);
      let el = document.elementFromPoint(x, y);
      let host = el;
      for (let root = el && rootOf(el), depth = 0; root && depth < 4; depth++) {
        const inner = root.elementFromPoint(x, y);
        if (!inner || inner === el || inner.getRootNode() !== root) break;
        el = inner;
        root = rootOf(el);
      }
      if (!el || el === document.body || el === document.documentElement) return false;
      while (el.parentElement && el.parentElement !== document.body && el.parentElement.childElementCount === 1
        && !/^(?:fixed|absolute)$/.test(getComputedStyle(el).position)) el = el.parentElement;
      if (!/^(?:fixed|absolute)$/.test(getComputedStyle(el).position)) return false;
      const own = el.getRootNode();
      const parts = own === document ? [el, ...el.querySelectorAll('*')] : [host, ...own.querySelectorAll('*')];
      if (parts.length > 60) return false;
      for (const part of parts) {
        if (/^(?:STYLE|SCRIPT|TEMPLATE|LINK|META|SLOT)$/.test(part.tagName)) continue;
        const css = getComputedStyle(part);
        if (css.display === 'none' || css.visibility === 'hidden') continue;
        for (const c of part.childNodes) if (c.nodeType === 3 && /\S/.test(c.nodeValue || '')) return false;
        let opacity = 1;
        for (let up = part; up && up.nodeType === 1; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
        if (opacity < 0.05) continue;
        if (/^(?:IMG|PICTURE|SVG|CANVAS|VIDEO|AUDIO|IFRAME|FRAME|EMBED|OBJECT|INPUT|BUTTON|SELECT|TEXTAREA)$/i.test(part.tagName)
            || css.backgroundImage !== 'none' || !/^(?:transparent|rgba\(\d+, ?\d+, ?\d+, ?0\))$/.test(css.backgroundColor)
            || ['Top', 'Right', 'Bottom', 'Left'].some((side) => css['border' + side + 'Style'] !== 'none' && parseFloat(css['border' + side + 'Width']) > 0)
            || css.boxShadow !== 'none' || (css.backdropFilter && css.backdropFilter !== 'none')) return false;
      }
      for (const part of parts) if (part.style) part.style.setProperty('pointer-events', 'none', 'important');
      return true;
    } catch (_) {
      return false;
    }
  }

  // Navigation attribution signals. Keep this control traffic outside history/badge budgets.
  // Bind kind, host and sequence to the bridge key because these signals suppress warnings (SEC-13).
  let navSignalSeqSeen = 0;
  woOn(document, 'wo-nav-signal', (e) => {
    const d = (e && e.detail) || {};
    if (d.token !== TOKEN) return;
    const kind = d.kind === 'player-gesture' || d.kind === 'popup-overlay' || d.kind === 'top-nav-authorized' || d.kind === 'gesture' || (BRIDGE_TOP_FRAME && (d.kind === 'link-press' || d.kind === 'download-hijack' || d.kind === 'covered-press'))
      ? d.kind : '';
    if (!kind) return;
    const host = kind === 'top-nav-authorized' || kind === 'link-press' ? String(d.host || '').toLowerCase() : '';
    if (host && !/^[a-z0-9.-]{1,253}$/.test(host)) return;
    if ((kind === 'top-nav-authorized' || kind === 'link-press') && !host) return;
    const url = kind === 'link-press' && typeof d.url === 'string' ? d.url : '';
    if (url) {
      if (url.length > 2048) return;
      try {
        const parsed = new URL(url);
        if (!/^https?:$/.test(parsed.protocol) || parsed.hostname.toLowerCase() !== host
            || parsed.username || parsed.password) return;
      } catch (_) { return; }
    }
    const seq = Number(d.seq);
    if (!Number.isInteger(seq) || seq <= navSignalSeqSeen) return;
    if (!KEY || !__woAuth.same(d.mac, engineMac('nav-signal', seq + '\n' + kind + '\n' + host + (url ? '\n' + url : '')))) return;
    navSignalSeqSeen = seq;
    if (kind === 'covered-press') {
      if (bridgeRateOk('covered-press', 60, 60000)) openCoverAt(Number(d.x), Number(d.y));
      return;
    }
    /* Each of these says the reader just acted, and lifts a redirect or popup warning. An empty
       link-press only withdraws that, so it needs no proof. */
    if (!(kind === 'link-press' && !url) && !keyTrustedNow()) return;
    if (!bridgeRateOk('wo-nav-signal', 180, 60000)) return;
    try {
      chrome.runtime.sendMessage({ kind: 'wo-nav-signal', signal: kind, host, url }, () => { void chrome.runtime.lastError; });
    } catch (_) {}
  });

  // Worker snapshots omit credentials. Retry with bounded backoff and apply only newer revisions, so a late reply cannot
  // roll settings back. Child frames skip the engine's host lists.
  const CONTENT_CONFIG_NEED = BRIDGE_TOP_FRAME ? ['overrides', 'learned', 'supplemental', 'hidden', 'appearance'] : ['overrides', 'hidden'];
  const CONFIG_RETRY_BASE_MS = 300;
  const CONFIG_RETRY_MAX_MS = 5000;
  const CONFIG_RETRY_ATTEMPTS = 8;
  // The last snapshot applied here, and its revision. `rev` is the worker's build time for
  // the shared snapshot: a newer configuration is a newer build.
  let bridgeSnapshot = null;
  let bridgeConfigRev = 0;
  // Calls cb(res) once with a usable answer, or cb(null) when the budget is spent or stop() says so. Defaults: 300 ms
  // doubling to 5 s, eight attempts.
  const bridgeAskUntilAnswered = (message, usable, cb, options) => {
    const o = options || {};
    const maxAttempts = Number(o.attempts) > 0 ? Number(o.attempts) : CONFIG_RETRY_ATTEMPTS;
    const baseMs = Number(o.baseMs) > 0 ? Number(o.baseMs) : CONFIG_RETRY_BASE_MS;
    const maxMs = Number(o.maxMs) > 0 ? Number(o.maxMs) : CONFIG_RETRY_MAX_MS;
    const deadlineMs = Number(o.deadlineMs) > 0 ? Number(o.deadlineMs) : 8000;
    const stop = typeof o.stop === 'function' ? o.stop : () => false;
    let attempts = 0;
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      try { cb(res); } catch (_) {}
    };
    const attempt = () => {
      if (settled) return;
      if (stop()) { finish(null); return; }
      attempts += 1;
      let called = false;
      // A reply that never comes at all is treated like a failed one: nothing in this
      // world can tell a dead worker from a slow one except waiting.
      const deadline = woTimeout(() => { if (!called) { called = true; retry(); } }, deadlineMs);
      const onReply = (res) => {
        if (called) return;
        called = true;
        clearTimeout(deadline);
        woPending.delete(deadline);
        const err = chrome.runtime.lastError;
        void err;
        if (err || !usable(res)) { retry(); return; }
        finish(res);
      };
      try {
        chrome.runtime.sendMessage(message, onReply);
      } catch (_) {
        if (!called) { called = true; clearTimeout(deadline); woPending.delete(deadline); retry(); }
      }
    };
    const retry = () => {
      if (settled) return;
      if (attempts >= maxAttempts || stop()) { finish(null); return; }
      const delay = Math.min(maxMs, baseMs * Math.pow(2, attempts - 1));
      woTimeout(attempt, delay);
    };
    attempt();
  };
  const bridgeFetchContentConfig = (need, cb, budget) => {
    const wanted = Array.isArray(need) && need.length ? need.slice(0, 8) : CONTENT_CONFIG_NEED.slice();
    const maxAttempts = Number(budget) > 0 ? Math.min(CONFIG_RETRY_ATTEMPTS, Number(budget)) : CONFIG_RETRY_ATTEMPTS;
    bridgeAskUntilAnswered({ kind: 'content-config-get', need: wanted }, (res) => !!(res && res.ok), cb,
      { attempts: maxAttempts });
  };
  // Fetch the small popup/player switch snapshot while the full config loads. Only an answered snapshot
  // may enable its guards; other MAIN guards wait for full config. Retry cold-worker failures briefly
  // and stop when full config arrives.
  const BOOTSTRAP_RETRY = { attempts: 5, baseMs: 150, maxMs: 1200, deadlineMs: 2000, stop: () => bridgeConfigReady };
  const requestRedirectBootstrap = () => {
    bridgeAskUntilAnswered({ kind: 'redirect-bootstrap-get' }, (res) => !!(res && res.ok && res.overrides), (res) => {
      if (!res || bridgeConfigReady) return;
      const bootstrap = res.overrides;
      postToPage(signed('redirect-bootstrap', JSON.stringify(bootstrap), {
        source: 'wardenone', kind: 'redirect-bootstrap', token: TOKEN, overrides: bootstrap,
      }));
    }, BOOTSTRAP_RETRY);
  };
  // Apply an answer to this frame. A revision older than the one already applied is a late
  // reply from an earlier request -- the worker has since rebuilt its snapshot -- and is dropped;
  // the same revision is applied again harmlessly (a refresh that changed nothing).
  const applyContentSnapshot = (res) => {
    if (!res || !res.ok) return false;
    const rev = Number(res.rev) || 0;
    if (rev && bridgeConfigRev && rev < bridgeConfigRev) return false;
    if (rev) bridgeConfigRev = rev;
    bridgeSnapshot = res;
    if (Object.prototype.hasOwnProperty.call(res, 'appearance')) applyBadgeThemePreference(res.appearance);
    setLearnedGrabberDomains(res.learned);
    setSupplementalLists(res.supplemental);
    if (Array.isArray(res.hidden) && res.hidden.length) bridgeApplyUserHidden(res.hidden);
    bridgeFrameSite = normalizeBridgeHost(res.site) || '';
    sendConfig(Object.assign({ siteOverrides: {} }, res.overrides || {}));
    if (res.downloadIntent) adoptDownloadNavigationIntent(res.downloadIntent);
    return true;
  };
  // Only one acquisition runs at a time; a new one (a refresh, a page shown again) supersedes
  // whatever an older one was still waiting for.
  let configAcquisition = 0;
  // Sibling requests must await an in-flight refresh; returning the old snapshot could undo newly saved settings.
  let acquisitionInFlight = false;
  const acquisitionWaiters = [];
  const releaseAcquisitionWaiters = () => {
    const waiting = acquisitionWaiters.splice(0, acquisitionWaiters.length);
    for (let i = 0; i < waiting.length; i++) { try { waiting[i](); } catch (_) {} }
  };
  const requestContentConfig = () => {
    const mine = ++configAcquisition;
    acquisitionInFlight = true;
    bridgeFetchContentConfig(CONTENT_CONFIG_NEED, (res) => {
      if (mine !== configAcquisition) return;
      acquisitionInFlight = false;
      applyContentSnapshot(res);
      releaseAcquisitionWaiters();
    });
  };
  requestRedirectBootstrap();
  requestContentConfig();
  // A document restored from the back/forward cache asks again -- the worker may have changed
  // while it slept and could not reach a frozen page -- and a document that was never answered
  // asks again when it becomes visible, in case its budget ran out while the worker was away.
  woOn(window, 'pageshow', (event) => {
    if ((event && event.persisted) || !bridgeConfigReady) requestContentConfig();
  });
  woOn(document, 'visibilitychange', () => {
    if (document.visibilityState === 'visible' && !bridgeConfigReady) requestContentConfig();
  });
  // Other isolated scripts use the applied snapshot when sufficient, otherwise a shorter retry budget. This isolated-world
  // handle is inaccessible to the page.
  const SIBLING_CONFIG_ATTEMPTS = 4;
  // How long a sibling waits on a refresh in flight before it is answered from what is held: a
  // worker that has gone away must not leave Eye Shield without any answer.
  const SIBLING_REFRESH_WAIT_MS = 8000;
  try {
    window.__wardenOneContentConfig = () => bridgeSnapshot;
    window.__wardenOneFrameGrabberConfig = () => ({
      enabled: bridgeFrameGrabberWarningAllowed(),
      site: bridgeFrameSite,
    });
    window.__wardenOneContentConfigRequest = (need, cb) => {
      const wanted = Array.isArray(need) && need.length ? need : CONTENT_CONFIG_NEED;
      const covered = wanted.every((n) => CONTENT_CONFIG_NEED.indexOf(n) >= 0);
      if (covered && bridgeSnapshot) {
        let answered = false;
        const answer = () => {
          if (answered) return;
          answered = true;
          const snap = bridgeSnapshot;
          woTimeout(() => { try { cb(snap); } catch (_) {} }, 0);
        };
        if (acquisitionInFlight) {
          acquisitionWaiters.push(answer);
          woTimeout(answer, SIBLING_REFRESH_WAIT_MS);
          return;
        }
        answer();
        return;
      }
      bridgeFetchContentConfig(wanted, cb, SIBLING_CONFIG_ATTEMPTS);
    };
  } catch (_) {}

  // Relay live config changes (from the options/popup page) into the page.
  try {
    const smartFrameReloadedUrls = new Set();
    woOnMessage((msg, _sender, sendResponse) => {
      if (msg && msg.kind === 'badge-activity-update' && badgeControlsPanel && _sender.id === chrome.runtime.id && !_sender.tab) {
        const since = Number(msg.snapshot && msg.snapshot.since);
        if (Number.isFinite(since) && Math.abs(performance.timeOrigin - since) < 2) badgeControlsPanel.update(msg.snapshot);
        return;
      }
      if (msg && msg.kind === 'config-update' && msg.overrides) sendConfig(msg.overrides);
      if (msg && msg.kind === 'wo-blocked-action' && window === window.top) {
        const d = msg.detail && typeof msg.detail === 'object' ? msg.detail : {};
        const shown = dispatchLocalNotice(msg.type, {
          why: String(d.why || '').slice(0, 200), matched: String(d.matched || '').slice(0, 120),
          ...(typeof d.url === 'string' && d.url ? { url: d.url } : {}),
          ...(d.save === true ? { save: true } : {}),
          ...(d.action ? { action: String(d.action).slice(0, 120) } : {}),
        });
        try { sendResponse({ ok: shown }); } catch (_) {}
        return true;
      }
      // Repair asks whether the engine answers the signed challenge; a page cannot answer for it.
      if (msg && msg.kind === 'wo-engine-status' && window === window.top) {
        let alive = false;
        try { alive = bridgeEngineSeen && engineAnswers(); } catch (_) { alive = false; }
        // `configured`: whether this document has received its settings yet (MV3-04). An engine
        // that answers but is still on compiled defaults is running, not confirmed.
        try { sendResponse({ ok: true, alive, seen: bridgeEngineSeen, fresh: BRIDGE_FRESH, configured: bridgeConfigReady }); } catch (_) {}
        return true;
      }
      if (msg && msg.kind === 'content-config-refresh') requestContentConfig();
      // A child frame has no engine to warn with, so the worker sends this to frame 0. Token-carried, so the page cannot
      // fake it (SEC-06).
      if (msg && msg.kind === 'frame-clickfix' && window === window.top) {
        const d = msg.detail && typeof msg.detail === 'object' ? msg.detail : {};
        const detail = { sample: String(d.sample || '').slice(0, 180), frameHost: String(d.frameHost || '').slice(0, 120) };
        postToPage(signed('frame-clickfix', JSON.stringify(detail), { source: 'wardenone', kind: 'frame-clickfix', token: TOKEN, detail }));
      }
      /* The ad spent this click's popup. Navigating from here keeps the page's referrer, which download hosts check; a tab
         opened by the worker has none. The worker decides whether to ask. */
      if (msg && msg.kind === 'open-pressed-download' && window === window.top) {
        let target = '';
        try {
          const parsed = new URL(String(msg.url || ''), location.href);
          if (/^https?:$/.test(parsed.protocol)) target = parsed.href;
        } catch (_) {}
        if (!target || target === location.href) {
          try { sendResponse({ ok: false }); } catch (_) {}
          return true;
        }
        try { sendResponse({ ok: true }); } catch (_) {}
        woTimeout(() => { try { location.href = target; } catch (_) {} }, 0);
        return true;
      }
      if (msg && msg.kind === 'smart-script-route-changed') {
        smartFrameReloadedUrls.clear();
        armSmartPlayerObservation();
        if (Date.now() - smartPlayerTrustedIntentAt <= 3000) sendSmartPlayerIntent();
        try { sendResponse({ ok: true }); } catch (_) {}
        return true;
      }
      if (msg && msg.kind === 'smart-script-reload-frame') {
        let expected = '';
        let current = '';
        // Players rewrite their own query while this message travels, so match origin and path. A frame that went somewhere
        // else is never reloaded.
        let sameFrame = false;
        const failedHost = String(msg.failedHost || '').replace(/^\.+|\.+$/g, '').toLowerCase();
        const recoveryStage = Number(msg.recoveryStage);
        try {
          const expectedUrl = new URL(String(msg.expectedUrl || ''));
          const currentUrl = new URL(location.href);
          expectedUrl.hash = '';
          currentUrl.hash = '';
          expected = expectedUrl.href;
          current = currentUrl.href;
          sameFrame = expected === current
            || (expectedUrl.origin === currentUrl.origin && expectedUrl.pathname === currentUrl.pathname);
        } catch (_) {}
        const reloadKey = expected + '|' + failedHost + '|stage-' + String(recoveryStage);
        if (!expected || !sameFrame || !failedHost || !failedHost.includes('.')
          || !/^[a-z0-9.-]+$/i.test(failedHost) || failedHost.includes('..')
          || (recoveryStage !== 1 && recoveryStage !== 2)
          || smartFrameReloadedUrls.has(reloadKey)) {
          try { sendResponse({ ok: false }); } catch (_) {}
          return true;
        }
        smartFrameReloadedUrls.add(reloadKey);
        if (smartFrameReloadedUrls.size > 16) smartFrameReloadedUrls.delete(smartFrameReloadedUrls.values().next().value);
        try { sendResponse({ ok: true }); } catch (_) {}
        woTimeout(() => { try { location.reload(); } catch (_) {} }, 0);
        return true;
      }
    });
  } catch (_) {}

  // A verdict is signed over its request id and its body (SEC-02), preventing forged clean replies.
  // Only the worker reads the Safe Browsing key.
  const postSafeBrowsingReply = (id, result) => {
    postToPage(signed('safe-browsing', id + '\n' + JSON.stringify(result), { source: 'wardenone-safe-browsing', token: TOKEN, id, result }));
  };
  try {
    const SAFE_BROWSING_CONTEXTS = new Set(['link', 'paste', 'form']);
    woOn(document, 'wo-safe-browsing-check', (e) => {
      const d = (e && e.detail) || {};
      const id = String(d.id || '');
      const url = String(d.url || '');
      const context = String(d.context || '').slice(0, 24);
      if (d.token !== TOKEN) return;
      if (!id || !/^https?:\/\//i.test(url)) return;
      if (url.length > 2048 || !SAFE_BROWSING_CONTEXTS.has(context)) return;
      if (!safeBrowsingIntentAllowed(url, context)) {
        postSafeBrowsingReply(id, { ok: false, error: 'No recent user intent for this reputation check.' });
        return;
      }
      if (!bridgeRateOk('safe-browsing-check', 45, 60000)) {
        postSafeBrowsingReply(id, { ok: false, error: 'Rate limited by WardenOne.' });
        return;
      }
      chrome.runtime.sendMessage({ kind: 'safe-browsing-check', url, context }, (res) => { void chrome.runtime.lastError;
        postSafeBrowsingReply(id, publicSafeBrowsingResult(res));
      });
    }, true);
  } catch (_) {}

  // Narrow MAIN-world -> background relay. content.js runs in the page's MAIN
  // world so it cannot rely on chrome.runtime directly; only these vetted message
  // kinds are forwarded through the isolated bridge.
  try {
    const relayPageHost = () => regDomain(location.hostname);
    const relaySamePageHost = (host) => {
      const clean = regDomain(host);
      const here = relayPageHost();
      return !!(clean && here && clean === here);
    };
    let relayRequestSeqSeen = 0;
    const relayRequestSigned = (raw, body) => {
      const seq = Number(raw && raw.rseq);
      /* Only the top frame's engine signs requests; a child frame's key may be a same-origin parent's. */
      if (window !== window.top) return false;
      if (!KEY_PADS || !Number.isInteger(seq) || seq <= relayRequestSeqSeen) return false;
      if (!__woAuth.same(raw.rmac, __woAuth.hmac(KEY_PADS, 'bg-request\n' + seq + '\n' + __woAuth.canon(body, 0)))) return false;
      relayRequestSeqSeen = seq;
      return true;
    };
    const relayAllowedMessage = (raw) => {
      const msg = Object.assign({}, raw || {});
      if (msg.kind === 'badge-rule-menu' || msg.kind === 'badge-rule-menu-close') {
        if (window !== window.top || !badgeControlsPanel || Object.keys(msg).length !== 3
            || !Object.prototype.hasOwnProperty.call(msg, 'kind')
            || !Object.prototype.hasOwnProperty.call(msg, 'rseq') || !Object.prototype.hasOwnProperty.call(msg, 'rmac')
            || !relayRequestSigned(msg, { kind: msg.kind })) return null;
        return { kind: msg.kind };
      }
      if (msg.kind === 'adshield-cosmetic') {
        const hostname = regDomain(msg.hostname);
        if (!hostname || !/^[a-z0-9.-]+$/i.test(hostname)) return null;
        if (!relaySamePageHost(hostname)) return null;
        return { kind: 'adshield-cosmetic', hostname, playerPage: msg.playerPage === true };
      }
      /* Silencing one kind of notice on this site. The page names only a type and a duration;
         the worker takes the site from the sending tab, so even a page holding the key can only
         quieten cards about itself. Turning a kind off everywhere stays a WardenOne settings choice. */
      /* Records that a notice was shown. The worker takes the host from the sending tab, so a page cannot silence another
         site. */
      /* SEC-14: both were reachable with the public token alone -- one forged mute silenced a
         class of security notices on every site, for good. They now carry the engine's signature
         over exactly these fields, with a sequence that only moves forward. */
      /* How this tab arrived, for the adult-site card's wording. Read-only; the worker answers for the sending tab. */
      if (msg.kind === 'adult-arrival') return { kind: 'adult-arrival' };
      /* "Load X embed" on WardenOne's placeholder. A page could lift the embed block for itself with a forged one,
         so it needs the engine's signature and a real click; the worker takes the tab and site from the sender. */
      if (msg.kind === 'social-embed-load') {
        const provider = String(msg.provider || '');
        if (!['X', 'Instagram', 'TikTok', 'Facebook'].includes(provider)) return null;
        if (!(navigator.userActivation && navigator.userActivation.isActive)) return null;
        if (!relayRequestSigned(msg, { kind: 'social-embed-load', provider: msg.provider })) return null;
        return { kind: 'social-embed-load', provider };
      }
      if (msg.kind === 'toast-shown') {
        const type = String(msg.type || '');
        if (!/^[a-z_]{3,60}$/.test(type)) return null;
        if (keySharedWithRelative || !relayRequestSigned(msg, { kind: 'toast-shown', type: msg.type })) return null;
        return { kind: 'toast-shown', type };
      }
      if (msg.kind === 'mute-toast') {
        const type = String(msg.type || '');
        if (!/^[a-z_]{3,60}$/.test(type)) return null;
        const minutes = Number(msg.minutes);
        if (![60, 120, 480, 0].includes(minutes)) return null;
        /* The mute buttons answer a real click, so a mute with no user activation is forged. */
        if (!(navigator.userActivation && navigator.userActivation.isActive)) return null;
        if (!relayRequestSigned(msg, { kind: 'mute-toast', type: msg.type, minutes: msg.minutes })) return null;
        /* The page may hold an overheard key here, so the reader confirms on WardenOne's own button. */
        if (keySharedWithRelative) return { kind: 'mute-toast-confirm', type, minutes };
        return { kind: 'mute-toast', type, minutes };
      }
      if (msg.kind === 'open-anyway') {
        const url = String(msg.url || '');
        if (url.length > 2048 || !/^https?:\/\//i.test(url) || window !== window.top) return null;
        if (!(navigator.userActivation && navigator.userActivation.isActive)) return null;
        if (!relayRequestSigned(msg, { kind: 'open-anyway', url: msg.url })) return null;
        return { kind: keySharedWithRelative ? 'open-anyway-confirm' : 'open-anyway', url };
      }
      if (msg.kind === 'free-trial') {
        const answer = msg.answer === 'save' ? 'save' : 'no';
        if (window !== window.top || !(navigator.userActivation && navigator.userActivation.isActive)) return null;
        return relayRequestSigned(msg, { kind: 'free-trial', answer: msg.answer }) ? { kind: 'free-trial', answer } : null;
      }
      return null;
    };
    const MUTE_SPANS = { 60: 'for an hour', 120: 'for two hours', 480: 'for today', 0: 'from now on' };
    let muteConfirm = null;
    /* A closed shadow root: the page cannot reach these buttons, so only the reader's own click answers. */
    const confirmOwned = (copy, done) => {
      if (muteConfirm) { try { muteConfirm.destroy(); } catch (_) {} muteConfirm = null; }
      const overlay = muteConfirm = woOwnedOverlay('wo-owned-mute-confirm');
      const root = overlay.root();
      if (!root) { muteConfirm = null; done(false); return; }
      const panel = document.createElement('div');
      panel.setAttribute('style', 'all:initial!important;position:fixed!important;top:16px!important;right:16px!important;'
        + 'width:min(340px,calc(100vw - 32px))!important;box-sizing:border-box!important;padding:14px 16px!important;'
        + 'border:1px solid #cfa9e2!important;border-radius:14px!important;'
        + 'background:#faf2fe!important;color:#3d2a52!important;'
        + 'box-shadow:0 8px 28px rgba(120,55,160,.26)!important;'
        + 'font:13px/1.45 "Nunito",-apple-system,"Segoe UI",system-ui,sans-serif!important;');
      const title = document.createElement('strong');
      title.setAttribute('style', 'all:initial!important;display:block!important;margin-bottom:4px!important;'
        + 'font:700 13.5px/1.3 "Quicksand","Nunito",system-ui,sans-serif!important;color:#3d2a52!important;');
      title.textContent = copy.title;
      panel.appendChild(title);
      const body = document.createElement('span');
      body.setAttribute('style', 'all:initial!important;display:block!important;margin-bottom:10px!important;'
        + 'font:12.5px/1.5 "Nunito",-apple-system,"Segoe UI",system-ui,sans-serif!important;color:#5a4470!important;');
      body.textContent = copy.text;
      panel.appendChild(body);
      const row = document.createElement('div');
      row.setAttribute('style', 'all:initial!important;display:flex!important;gap:8px!important;');
      const button = (label, primary, answer) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.setAttribute('style', 'all:initial!important;cursor:pointer!important;border-radius:10px!important;padding:8px 13px!important;'
          + 'font:700 12.5px/1.2 Quicksand,system-ui,sans-serif!important;'
          + (primary ? 'background:linear-gradient(135deg,#9d54c9,#c0549a)!important;color:#fff!important;border:0!important;'
            : 'background:rgba(176,106,212,.1)!important;color:#7a5f93!important;border:1px solid rgba(176,106,212,.3)!important;'));
        woOn(b, 'click', (e) => {
          if (!e || e.isTrusted === false || muteConfirm !== overlay || !overlay.owns(b)) return;
          muteConfirm = null;
          try { overlay.destroy(); } catch (_) {}
          done(answer);
        });
        row.appendChild(b);
      };
      button(copy.yes, true, true);
      button(copy.no, false, false);
      panel.appendChild(row);
      root.appendChild(panel);
      overlay.dialog({ label: copy.label, description: body.textContent });
      overlay.mount();
    };
    const confirmMute = (type, minutes, done) => {
      let owner = '';
      try {
        const keys = badgeProtectionEvents ? badgeProtectionEvents.keysFor(type) : [];
        owner = keys && keys[0] ? badgeProtectionEvents.settingLabel(keys[0]) : '';
      } catch (_) {}
      const site = String(location.hostname || '').replace(/^www\./, '');
      confirmOwned({ title: 'Hide these notices?', yes: 'Hide them', no: 'Keep showing', label: 'WardenOne: hide these notices on this site?',
        text: 'WardenOne will stop showing ' + (owner ? '“' + owner + '” notices' : 'this kind of notice')
          + ' on ' + (site || 'this site') + ' ' + (MUTE_SPANS[minutes] || '') + '. Protection keeps running.' }, done);
    };
    const postBackgroundReply = (id, result) => {
      postToPage(signed('bg-response', id + '\n' + JSON.stringify(result), { source: 'wardenone-bg-response', token: TOKEN, id, result }));
    };
    woOn(document, 'wo-background-message', (e) => {
      const d = (e && e.detail) || {};
      const id = String(d.id || '');
      if (d.token !== TOKEN || !id) return;
      const message = relayAllowedMessage(d.message);
      if (!message) return;
      if (!bridgeRateOk('background-relay-' + message.kind, 20, 60000)) {
        postBackgroundReply(id, { ok: false, error: 'Rate limited by WardenOne.' });
        return;
      }
      if (message.kind === 'mute-toast-confirm') {
        confirmMute(message.type, message.minutes, (yes) => {
          if (!yes) { postBackgroundReply(id, { ok: false, declined: true }); return; }
          chrome.runtime.sendMessage({ kind: 'mute-toast', type: message.type, minutes: message.minutes }, (res) => {
            void chrome.runtime.lastError;
            postBackgroundReply(id, res || { ok: false, error: 'No WardenOne response' });
          });
        });
        return;
      }
      if (message.kind === 'open-anyway-confirm') {
        let host = '';
        try { host = new URL(message.url).hostname; } catch (_) { return; }
        confirmOwned({ title: 'Open this link?', text: 'WardenOne stopped a link to ' + host + '. It will open in a new tab.',
          yes: 'Open it', no: 'Keep it closed', label: 'WardenOne: open the stopped link?' }, (yes) => {
          if (yes) chrome.runtime.sendMessage({ kind: 'open-anyway', url: message.url }, () => { void chrome.runtime.lastError; });
        });
        return;
      }
      if (message.kind === 'badge-rule-menu' || message.kind === 'badge-rule-menu-close') {
        const open = message.kind === 'badge-rule-menu' ? badgeControlsPanel.toggle() : (badgeControlsPanel.close(), false);
        postBackgroundReply(id, { ok: true, open });
        return;
      }
      chrome.runtime.sendMessage(message, (res) => { void chrome.runtime.lastError;
        postBackgroundReply(id, res || { ok: false, error: 'No WardenOne response' });
      });
    }, true);
  } catch (_) {}

  // Cookie reload-loop escape. Only trusted clicks on ISOLATED-owned controls may allow cookies.
  // The page can request a notice but cannot supply its wording or substitute the approval button.
  try {
    const cookieStopKey = () => '__wo_rlstop_' + String(location.hostname || '');
    let cookieOverlay = null;
    let cookieAllowInFlight = false;

    const showReloadLoopNotice = () => {
      if (cookieOverlay) { cookieOverlay.mount(); return; }
      cookieOverlay = woOwnedOverlay('rg-reload-loop');
      const root = cookieOverlay.root();
      if (!root) { cookieOverlay = null; return; }

      const panel = document.createElement('div');
      panel.setAttribute('style', 'all:initial!important;position:fixed!important;left:50%!important;'
        + 'bottom:24px!important;transform:translateX(-50%)!important;max-width:440px!important;'
        + 'width:calc(100vw - 32px)!important;box-sizing:border-box!important;'
        + 'background:rgba(250,243,253,.97)!important;backdrop-filter:blur(16px)!important;'
        + '-webkit-backdrop-filter:blur(16px)!important;border:1px solid rgba(176,106,212,.3)!important;'
        + 'border-radius:16px!important;padding:16px 18px!important;'
        + 'box-shadow:0 16px 48px rgba(80,30,110,.35)!important;'
        + 'font-family:Nunito,system-ui,sans-serif!important;');

      const title = document.createElement('div');
      title.setAttribute('style', 'all:initial!important;display:block!important;'
        + 'font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;'
        + 'font-size:14px!important;color:#2d1b40!important;margin:0 0 5px 0!important;');
      title.textContent = 'Stopped a reload loop';
      panel.appendChild(title);

      const body = document.createElement('div');
      body.setAttribute('style', 'all:initial!important;display:block!important;'
        + 'font-size:12.5px!important;color:#6a5685!important;line-height:1.5!important;'
        + 'margin:0 0 12px 0!important;font-family:Nunito,system-ui,sans-serif!important;');
      body.textContent = "This site keeps reloading because WardenOne is blocking its cookies and it can't"
        + ' start a session. Cookies are still blocked. You can allow cookies just for this site to'
        + ' use it normally.';
      panel.appendChild(body);

      const row = document.createElement('div');
      row.setAttribute('style', 'all:initial!important;display:flex!important;gap:8px!important;'
        + 'flex-wrap:wrap!important;');

      const allow = document.createElement('button');
      allow.setAttribute('style', 'all:initial!important;flex:none!important;cursor:pointer!important;'
        + 'background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;'
        + 'border-radius:10px!important;padding:9px 15px!important;'
        + 'font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;'
        + 'font-size:12.5px!important;');
      allow.textContent = 'Allow cookies here';
      // Bound to this exact node: a page cannot reach into a closed shadow root. owns() covers the fallback where
      // attachShadow was unavailable.
      woOn(allow, 'click', (e) => {
        if (cookieAllowInFlight || !e || e.isTrusted === false) return;
        if (!cookieOverlay || !cookieOverlay.owns(allow)) return;
        cookieAllowInFlight = true;
        try { allow.disabled = true; allow.textContent = 'Allowing...'; } catch (_) {}
        chrome.runtime.sendMessage({ kind: 'set-site-permission', url: location.href, key: 'cookies', setting: 'allow' }, (res) => {
          void chrome.runtime.lastError;
          if (chrome.runtime.lastError || !res || res.ok === false) {
            cookieAllowInFlight = false;
            try { allow.disabled = false; allow.textContent = 'Allow cookies here'; } catch (_) {}
            return;
          }
          try { sessionStorage.removeItem(cookieStopKey()); } catch (_) {}
          try { location.reload(); } catch (_) {}
        });
      });
      row.appendChild(allow);

      const dismiss = document.createElement('button');
      dismiss.setAttribute('style', 'all:initial!important;flex:none!important;cursor:pointer!important;'
        + 'border:1px solid rgba(176,106,212,.3)!important;background:rgba(176,106,212,.1)!important;'
        + 'color:#7a5f93!important;border-radius:10px!important;padding:9px 15px!important;'
        + 'font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;'
        + 'font-size:12.5px!important;');
      dismiss.textContent = 'Keep blocked';
      // Dismiss stops the self-healing too, or the notice would reappear immediately.
      woOn(dismiss, 'click', (e) => {
        if (!e || e.isTrusted === false) return;
        const overlay = cookieOverlay;
        cookieOverlay = null;
        try { if (overlay) overlay.destroy(); } catch (_) {}
      });
      row.appendChild(dismiss);

      panel.appendChild(row);
      root.appendChild(panel);
      cookieOverlay.dialog({ label: 'WardenOne: this page is reloading repeatedly',
        description: 'A choice is needed before the page can settle.' });
      cookieOverlay.mount();
    };

    woOn(window, 'message', (e) => {
      if (e.source !== window || !e.data) return;
      /* Signed like the media report: the token alone let any page raise WardenOne's own
         "reloading repeatedly" panel over itself. */
      if (e.data.source !== 'wardenone-reload-loop' || e.data.token !== TOKEN || !pageNoticeSigned('reload-loop', e.data, '')) return;
      showReloadLoopNotice();
    });
  } catch (_) {}

  // ---- Memory Shield: form-dirty + active-media tracking ----
  // Compute form state when queried rather than latching the first keystroke for the document’s lifetime.
  // Uncertain state counts as dirty: discarding can lose input, whereas keeping a tab only costs memory.
  const FORM_SCAN_CAP = 4000;

  // A field counts as edited only if it differs from what the markup shipped with -- otherwise
  // every page with a pre-filled form would look dirty before the user touched anything.
  const fieldIsEdited = (el) => {
    const tag = (el.tagName || '').toUpperCase();
    if (el.isContentEditable) return String(el.textContent || '').trim().length > 0;
    if (tag === 'SELECT') {
      const opts = el.options || [];
      for (let i = 0; i < opts.length; i++) {
        if (opts[i].selected !== opts[i].defaultSelected) return true;
      }
      return false;
    }
    if (tag === 'INPUT') {
      const type = (el.type || '').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'reset'
        || type === 'image' || type === 'hidden') return false;
      // Checkboxes and radios always carry a value, so compare state rather than value. The old
      // code read el.value here, which is "on" for an untouched checkbox -- so merely having one
      // on the page could mark the tab dirty.
      if (type === 'checkbox' || type === 'radio') return el.checked !== el.defaultChecked;
      if (type === 'file') return !!(el.files && el.files.length);
    }
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
    const value = String(el.value == null ? '' : el.value);
    return typeof el.defaultValue === 'string' ? value !== el.defaultValue : value.length > 0;
  };

  const pageHasUnsavedInput = () => {
    try {
      const fields = document.querySelectorAll(
        'input, textarea, select, [contenteditable]');
      const limit = Math.min(fields.length, FORM_SCAN_CAP);
      for (let i = 0; i < limit; i++) {
        try {
          if (fieldIsEdited(fields[i])) return true;
        } catch (_) {
          return true;
        }
      }
      // More fields than we were willing to scan: unknown, so protect the tab.
      if (fields.length > limit) return true;
      return false;
    } catch (_) {
      return true;
    }
  };
  // Track isolated-world streams directly and use the signed MAIN relay for page captures.
  // MediaStreamTrack.stop() emits no ended event, so inspect track state rather than latching a flag.
  const liveStreams = new Set();

  const pageHasLiveCapture = () => {
    let live = false;
    for (const stream of Array.from(liveStreams)) {
      let any = false;
      try {
        any = stream.getTracks().some((t) => t.readyState === 'live');
      } catch (_) {
        any = false;
      }
      if (any) live = true;
      // Prune as we go, so a long call that starts and stops capture repeatedly cannot grow
      // this set without bound.
      else liveStreams.delete(stream);
    }
    return live;
  };

  // Honest scope: page scripts call getUserMedia in the MAIN world and never reach this wrapper,
  // so in practice the set above stays empty and the MAIN-world relay below is what reports a
  // page's camera or microphone. The wrapper is kept because it costs nothing and does catch
  // capture started from this world, but it is not the mechanism that matters.
  try {
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) {
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = function (...args) {
        return orig(...args).then((stream) => {
          try { liveStreams.add(stream); } catch (_) {}
          return stream;
        });
      };
    }
  } catch (_) {}
  // Sign media state with its sequence: the public token cannot authorize an idle report that would make live
  // camera/microphone use eligible for sleep.
  let relayMediaActive = false;
  try {
    woOn(window, 'message', (e) => {
      if (e.source === window && e.data && e.data.source === 'wardenone-media'
        && e.data.token === TOKEN && pageNoticeSigned('media', e.data, e.data.active ? '1' : '0')) {
        relayMediaActive = !!e.data.active;
      }
    });
  } catch (_) {}
  try {
    woOnMessage((msg, sender, sendResponse) => {
      if (msg && msg.kind === 'memory-form-check') {
        sendResponse({
          formDirty: pageHasUnsavedInput(),
          mediaActive: pageHasLiveCapture() || relayMediaActive,
        });
        return true;
      }
      if (msg && msg.kind === 'memory-throttle') {
        const host = String(location.hostname || '').replace(/^www\./, '').toLowerCase();
        if (host === 'twitch.tv' || host.endsWith('.twitch.tv')
          || host === 'youtube.com' || host.endsWith('.youtube.com')
          || host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com')
          || host === 'youtu.be') {
          sendResponse({ ok: true, skipped: 'video-platform' });
          return true;
        }
        // Pauses media that is really playing in an inactive tab, and leaves muted background players alone. It saves CPU,
        // not memory.
        try {
          let paused = 0;
          document.querySelectorAll('video, audio').forEach((m) => {
            try { if (!m.paused && !m.ended) { m.pause(); paused++; } } catch (_) {}
          });
          sendResponse({ ok: true, paused });
        } catch (_) { sendResponse({ ok: false }); }
        return true;
      }
    });
  } catch (_) {}

  // ---- Script Drift Guard ----
  // Baselines third-party script hashes in the background and warns if the same
  // URL later serves different bytes with new suspicious behavior/hosts.
  try {
    if (window.top === window && /^https?:$/.test(location.protocol)) {
      let scriptDriftTimer = 0;
      let scriptDriftLastRun = 0;
      let scriptDriftWarnedKey = '';
      const regSite = (h) => siteIdentity(h);
      const SCRIPT_DRIFT_JS_TYPE = /^(?:|module|(?:text|application)\/(?:x-)?(?:javascript|ecmascript)|text\/jscript)$/i;
      const collectScriptUrls = () => {
        const pageSite = regSite(location.hostname);
        const seen = new Set();
        const out = [];
        try {
          const scripts = document.scripts || [];
          for (let i = 0; i < scripts.length && out.length < 20; i++) {
            const s = scripts[i];
            const src = s && s.src;
            if (!src) continue;
            // The page never requests these: consent tools park trackers as text/plain until you agree.
            if (s.noModule || !SCRIPT_DRIFT_JS_TYPE.test(String(s.type || '').trim())) continue;
            let u;
            try { u = new URL(src, location.href); } catch (_) { continue; }
            if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
            if (u.protocol === 'http:' && location.protocol === 'https:') continue;
            const scriptSite = regSite(u.hostname);
            if (!scriptSite || scriptSite === pageSite) continue;
            u.hash = '';
            const href = u.href.slice(0, 900);
            if (seen.has(href)) continue;
            seen.add(href);
            out.push({ url: href });
          }
        } catch (_) {}
        return out;
      };
      const showScriptDriftWarning = (warning) => {
        if (!scriptDriftGuardOn() || bridgeSilentModeOn()) return;
        const w = warning && typeof warning === 'object' ? warning : {};
        const key = String(w.script || '') + ':' + String(w.newHash || '');
        if (key && key === scriptDriftWarnedKey) return;
        scriptDriftWarnedKey = key;
        try {
          /* In a closed shadow root, so the page cannot read or delete it. Replace the overlay we built; never look one up
             by id, which a page could plant. */
          if (scriptDriftOverlay) { try { scriptDriftOverlay.destroy(); } catch (_) {} }
          scriptDriftOverlay = woOwnedOverlay('wo-script-drift');
          const root = scriptDriftOverlay.root();
          if (!root) return;
          const wrap = document.createElement('div');
          wrap.id = 'wo-script-drift';
          wrap.setAttribute('style', WO_MODAL.overlay('left'));
          const box = document.createElement('div');
          box.setAttribute('style', WO_MODAL.panel('700px'));
          const tag = document.createElement('div');
          const risk = String(w.risk || 'Medium');
          tag.setAttribute('style', WO_MODAL.tag(risk));
          tag.textContent = risk + ' script drift';
          const title = document.createElement('div');
          title.setAttribute('style', WO_MODAL.title);
          title.textContent = 'A third-party script changed unexpectedly';
          const body = document.createElement('div');
          body.setAttribute('style', WO_MODAL.body);
          const newBits = [];
          if (Array.isArray(w.newIndicators) && w.newIndicators.length) newBits.push('new behavior: ' + w.newIndicators.slice(0, 3).join(', '));
          if (Array.isArray(w.newHosts) && w.newHosts.length) newBits.push('new hosts: ' + w.newHosts.slice(0, 3).join(', '));
          body.textContent = 'WardenOne has seen this script URL before, but it now serves different code. ' + (newBits.length ? newBits.join('. ') + '. ' : '') + 'That can happen during normal deploys, but it is also how CDN/supply-chain compromises show up.';
          const meta = document.createElement('div');
          meta.setAttribute('style', WO_MODAL.meta);
          meta.textContent = 'Script: ' + String(w.script || w.scriptHost || 'third-party script').slice(0, 220) + ' | Hash ' + String(w.previousHash || '').slice(0, 8) + ' -> ' + String(w.newHash || '').slice(0, 8);
          const actions = document.createElement('div');
          actions.setAttribute('style', WO_MODAL.actions('flex-end'));
          const mkBtn = (label, primary) => {
            const btn = document.createElement('button');
            btn.setAttribute('style', WO_MODAL.button(primary, '12px'));
            btn.textContent = label;
            return btn;
          };
          const leave = mkBtn('Leave site', true);
          woOn(leave, 'click', (e) => {
            if (e && e.isTrusted === false) return;
            try { if (history.length > 1) history.back(); else location.href = 'about:blank'; } catch (_) { try { location.href = 'about:blank'; } catch (_) {} }
          });
          const dismiss = mkBtn('Dismiss', false);
          woOn(dismiss, 'click', (e) => {
            if (e && e.isTrusted === false) return;
            const overlay = scriptDriftOverlay;
            scriptDriftOverlay = null;
            try { if (overlay) overlay.destroy(); } catch (_) {}
          });
          actions.appendChild(leave);
          actions.appendChild(dismiss);
          box.appendChild(tag);
          box.appendChild(title);
          box.appendChild(body);
          box.appendChild(meta);
          box.appendChild(actions);
          wrap.appendChild(box);
          root.appendChild(wrap);
          /* Mounted only once the contents exist, so a half-built warning is never on screen. */
          if (scriptDriftOverlay) scriptDriftOverlay.dialog({
            label: 'WardenOne security warning: this site changed its code after loading',
            description: 'Review this before continuing.' });
          if (scriptDriftOverlay) scriptDriftOverlay.mount();
        } catch (_) {}
      };
      const runScriptDriftScan = () => {
        if (!scriptDriftGuardOn()) return;
        const now = Date.now();
        if (now - scriptDriftLastRun < 15000) return;
        scriptDriftLastRun = now;
        const scripts = collectScriptUrls();
        if (!scripts.length) return;
        try {
          chrome.runtime.sendMessage({ kind: 'script-drift-scan', scripts }, (res) => {
            if (chrome.runtime.lastError || !res || !res.ok || !Array.isArray(res.warnings) || !res.warnings.length) return;
            showScriptDriftWarning(res.warnings[0]);
          });
        } catch (_) {}
      };
      const scheduleScriptDriftScan = (delay) => {
        if (scriptDriftTimer) clearTimeout(scriptDriftTimer);
        scriptDriftTimer = woTimeout(() => {
          scriptDriftTimer = 0;
          runScriptDriftScan();
        }, Number(delay) || 1200);
      };
      if (document.readyState === 'loading') woOn(document, 'DOMContentLoaded', () => scheduleScriptDriftScan(1500), { once: true });
      else scheduleScriptDriftScan(1000);
      woOn(document, 'wo-bridge-config-ready', () => scheduleScriptDriftScan(300), { once: true });
      try {
        const driftUnwatch = domWatch((muts) => {
          if (!scriptDriftBatchHasScript(muts) || !scriptDriftGuardOn()) return;
          scheduleScriptDriftScan(2500);
        }, true);
        woTimeout(driftUnwatch, 60000);
      } catch (_) {}
    }
  } catch (_) {}

  // Permission Chain Guard: several sensitive requests in one visit can be a scam chain. Page hooks report here and the
  // background scores them.
  try {
    if (window.top === window && /^https?:$/.test(location.protocol)) {
      const PERM_KEYS = new Set([
        'notifications', 'camera', 'microphone', 'screen', 'clipboard-read',
        'clipboard-write', 'location', 'file-open', 'file-save', 'directory',
        'file-upload', 'automatic-downloads',
      ]);
      const PERM_ACTIONS = new Set(['request', 'granted', 'denied', 'selected', 'used', 'error']);
      let permChainShownAt = 0;
      let permChainShownKey = '';

      const cleanPermSignal = (raw) => {
        const d = raw && typeof raw === 'object' ? raw : {};
        const permission = String(d.permission || '').toLowerCase().replace(/_/g, '-').trim();
        if (!PERM_KEYS.has(permission)) return null;
        const action = String(d.action || 'request').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
        return {
          permission,
          action: PERM_ACTIONS.has(action) ? action : 'request',
          result: String(d.result || '').slice(0, 40),
          userGesture: !!d.userGesture,
        };
      };

      const textList = (items, empty) => {
        const arr = Array.isArray(items) ? items.filter(Boolean).slice(0, 8) : [];
        return arr.length ? arr.join(', ') : empty;
      };

      const showPermissionChainWarning = (verdict) => {
        if (!permissionChainGuardOn() || bridgeSilentModeOn()) return;
        const v = verdict && typeof verdict === 'object' ? verdict : {};
        const risk = String(v.risk || 'Medium');
        const key = risk + ':' + textList(v.permissions, '');
        const now = Date.now();
        if (key === permChainShownKey && now - permChainShownAt < 10 * 60 * 1000) return;
        permChainShownKey = key;
        permChainShownAt = now;
        try {
          /* In a closed shadow root, and replaced by reference for the same reason as the overlay above. */
          if (permChainOverlay) { try { permChainOverlay.destroy(); } catch (_) {} }
          permChainOverlay = woOwnedOverlay('wo-permission-chain');
          const root = permChainOverlay.root();
          if (!root) return;
          const wrap = document.createElement('div');
          wrap.id = 'wo-permission-chain';
          wrap.setAttribute('style', WO_MODAL.overlay('left'));
          const box = document.createElement('div');
          box.setAttribute('style', WO_MODAL.panel('680px'));
          const tag = document.createElement('div');
          tag.setAttribute('style', WO_MODAL.tag(risk));
          tag.textContent = risk + ' permission chain';
          const title = document.createElement('div');
          title.setAttribute('style', WO_MODAL.title);
          title.textContent = 'This site is asking for a lot of power';
          const body = document.createElement('div');
          body.setAttribute('style', WO_MODAL.body);
          body.textContent = 'WardenOne saw a chain of sensitive permission requests from this site: ' + textList(v.permissions, 'multiple permissions') + '. ' + (Array.isArray(v.reasons) && v.reasons.length ? String(v.reasons[0]).replace(/^[a-z]/, (c) => c.toUpperCase()) + '. ' : '') + 'You may want to set unused permissions back to Ask or Block.';
          const allowed = document.createElement('div');
          allowed.setAttribute('style', WO_MODAL.meta);
          allowed.textContent = 'Currently allowed here: ' + textList(v.allowed, 'none detected by Chrome settings');
          const actions = document.createElement('div');
          actions.setAttribute('style', WO_MODAL.actions('flex-end'));
          const status = document.createElement('div');
          status.setAttribute('style', WO_MODAL.status);

          const mkBtn = (label, primary) => {
            const btn = document.createElement('button');
            btn.setAttribute('style', WO_MODAL.button(primary, '12px'));
            btn.textContent = label;
            return btn;
          };
          const reset = mkBtn('Reset site permissions', true);
          woOn(reset, 'click', (e) => {
            if (e && e.isTrusted === false) return;
            reset.disabled = true;
            status.textContent = 'Resetting permissions for this site...';
            try {
              chrome.runtime.sendMessage({ kind: 'reset-site-permissions', url: location.href }, (res) => {
                if (chrome.runtime.lastError || !res || !res.ok) {
                  status.textContent = 'Could not reset automatically. Open Chrome settings and set unused permissions to Ask or Block.';
                  reset.disabled = false;
                  return;
                }
                status.textContent = 'Reset supported permissions. Reload this site if it still behaves oddly.';
                reset.textContent = 'Reset done';
              });
            } catch (_) {
              status.textContent = 'Could not reset automatically.';
              reset.disabled = false;
            }
          });
          const settings = mkBtn('Open Chrome settings', false);
          woOn(settings, 'click', (e) => {
            if (e && e.isTrusted === false) return;
            try {
              chrome.runtime.sendMessage({ kind: 'open-site-settings', url: location.href }, () => { void chrome.runtime.lastError; });
              status.textContent = 'Chrome settings opened. Set unused permissions to Ask or Block.';
            } catch (_) {}
          });
          const dismiss = mkBtn('Dismiss', false);
          woOn(dismiss, 'click', (e) => {
            if (e && e.isTrusted === false) return;
            const overlay = permChainOverlay;
            permChainOverlay = null;
            try { if (overlay) overlay.destroy(); } catch (_) {}
          });
          actions.appendChild(reset);
          actions.appendChild(settings);
          actions.appendChild(dismiss);
          box.appendChild(tag);
          box.appendChild(title);
          box.appendChild(body);
          box.appendChild(allowed);
          box.appendChild(status);
          box.appendChild(actions);
          wrap.appendChild(box);
          root.appendChild(wrap);
          /* Mounted only once the contents exist, so a half-built warning is never on screen. */
          if (permChainOverlay) permChainOverlay.dialog({
            label: 'WardenOne security warning: this site requested several sensitive permissions',
            description: 'Review what this site is asking for.' });
          if (permChainOverlay) permChainOverlay.mount();
        } catch (_) {}
      };

      woOn(document, 'wo-permission-signal', (e) => {
        const d = (e && e.detail) || {};
        if (d.token !== TOKEN || !permissionSignalSigned(d)) return;
        const signal = cleanPermSignal(d);
        if (!signal || (signal.action !== 'granted' && !permissionChainGuardOn())) return;
        if (!bridgeRateOk('permission-chain-' + signal.permission, 10, 60000)) return;
        try {
          chrome.runtime.sendMessage(Object.assign({ kind: 'permission-chain' }, signal), (res) => {
            if (chrome.runtime.lastError || !res || !res.ok || !res.warn) return;
            showPermissionChainWarning(res.verdict || {});
          });
        } catch (_) {}
      }, true);
    } else if (/^https?:$/.test(location.protocol)) {
      /* An embedded frame asks on behalf of the whole site; only its grants matter here. */
      woOn(document, 'wo-permission-signal', (e) => {
        const d = (e && e.detail) || {};
        if (d.token !== TOKEN || d.action !== 'granted' || !permissionSignalSigned(d)) return;
        if (!bridgeRateOk('permission-grant', 10, 60000)) return;
        try {
          chrome.runtime.sendMessage({ kind: 'permission-chain', action: 'granted', permission: String(d.permission || '') },
            () => { void chrome.runtime.lastError; });
        } catch (_) {}
      }, true);
    }
  } catch (_) {}

  // ---- Login Page Age Check ----
  // Check registration age after a password field appears, once per top frame, and warn before entry.
  try {
    if (window.top === window && /^https?:$/.test(location.protocol)) {
      let laChecked = false, laShown = false;
      const laVisiblePassword = () => {
        const fields = document.querySelectorAll('input[type="password" i]');
        for (const f of fields) {
          try {
            if (f.disabled || f.readOnly) continue;
            const r = f.getBoundingClientRect ? f.getBoundingClientRect() : null;
            if ((r && r.width > 0 && r.height > 0) || f.offsetParent !== null) return true;
          } catch (_) {}
        }
        return false;
      };
      const laInterstitial = (verdict) => {
        if (laShown || !loginAgeGuardOn() || bridgeSilentModeOn()) return;
        laShown = true;
        try {
          if (loginAgeOverlay) return;
          if (!document.body && !document.documentElement) return;
          const reasons = Array.isArray(verdict && verdict.reasons) ? verdict.reasons : [];
          const domain = String((verdict && verdict.domain) || location.hostname || '');
          const ageDays = typeof (verdict && verdict.ageDays) === 'number' ? verdict.ageDays : null;
          const wrap = document.createElement('div');
          wrap.id = 'wo-login-age';
          wrap.setAttribute('style', WO_MODAL.overlay('center') + 'flex-direction:column!important;gap:12px!important;');
          const txt = document.createElement('div');
          txt.setAttribute('style', WO_MODAL.panel('620px', '12px') + 'text-align:center!important;font:700 15px/1.5 Nunito,system-ui,sans-serif!important;');
          const riskSummary = reasons.length ? ' Signals: ' + reasons.slice(0, 4).join('; ') + '.' : '';
          const ageText = typeof ageDays === 'number' ? (ageDays <= 1 ? ' registered today' : ' registered ' + ageDays + ' day(s) ago') : '';
          txt.textContent = 'Do not enter your password here. WardenOne found phishing-risk signals for ' + domain + (ageText ? ' (' + ageText.trim() + ')' : '') + '.' + riskSummary;
          const x = document.createElement('button');
          x.setAttribute('style', WO_MODAL.button(false, '12px'));
          x.textContent = 'Dismiss warning';
          /* laShown above is what stops this warning returning, so clearing the handle here
             costs nothing and keeps all three interstitials closing the same way. */
          woOn(x, 'click', (e) => {
            if (e && e.isTrusted === false) return;
            const overlay = loginAgeOverlay;
            loginAgeOverlay = null;
            try { if (overlay) overlay.destroy(); } catch (_) {}
          });
          const leave = document.createElement('button');
          leave.setAttribute('style', WO_MODAL.button(true, '12px'));
          leave.textContent = 'Leave site';
          woOn(leave, 'click', (e) => {
            if (e && e.isTrusted === false) return;
            try { if (history.length > 1) history.back(); else location.href = 'about:blank'; } catch (_) { try { location.href = 'about:blank'; } catch (_) {} }
          });
          wrap.appendChild(txt); wrap.appendChild(leave); wrap.appendChild(x);
          /* The page this accuses must not be able to remove it, so it sits in a closed shadow root and is put back if its
             host is deleted. */
          loginAgeOverlay = woOwnedOverlay('wo-login-age');
          const laRoot = loginAgeOverlay.root();
          if (!laRoot) return;
          laRoot.appendChild(wrap);
          loginAgeOverlay.dialog({
            label: 'WardenOne phishing warning: this sign-in page is on a brand-new domain',
            description: 'Do not enter a password until you have checked the address.' });
          loginAgeOverlay.mount();
        } catch (_) {}
      };
      const laOffer = () => {
        if (laShown || (typeof bridgeSilentModeOn === 'function' && bridgeSilentModeOn()) || !loginAgeGuardOn() || !laVisiblePassword()) return;
        try {
          const offer = woOwnedOverlay('wo-login-age-check');
          const root = offer.root();
          if (!root) return;
          const box = document.createElement('div');
          box.setAttribute('style', WO_MODAL.panel('360px', '12px')
            + 'position:fixed!important;bottom:16px!important;right:16px!important;z-index:2147483647!important;');
          const text = document.createElement('p');
          text.textContent = 'Want me to check this domain’s age? I’ll send ' + location.hostname + ' to RDAP or your enabled WhoisXML service if you press Check.';
          const check = document.createElement('button');
          check.textContent = 'Check domain age';
          check.setAttribute('style', WO_MODAL.button(true, '12px'));
          woOn(check, 'click', event => {
            if (!event.isTrusted) return;
            offer.destroy();
            chrome.runtime.sendMessage({ kind: 'login-domain-age', domain: location.hostname, url: location.href }, res => {
              if (chrome.runtime.lastError || !res || !res.ok) return;
              if (res.hardBlock || res.isNew) laInterstitial(res);
            });
          });
          const dismiss = document.createElement('button');
          dismiss.textContent = 'Not now';
          dismiss.setAttribute('style', WO_MODAL.button(false, '12px'));
          woOn(dismiss, 'click', event => { if (event.isTrusted) offer.destroy(); });
          box.appendChild(text); box.appendChild(check); box.appendChild(dismiss);
          if (!chrome.extension?.inIncognitoContext) {
            const never = document.createElement('button');
            never.textContent = 'Don’t ask again here';
            never.setAttribute('style', WO_MODAL.button(false, '12px'));
            woOn(never, 'click', event => {
              if (!event.isTrusted) return;
              offer.destroy();
              chrome.runtime.sendMessage({ kind: 'login-age-choice', action: 'dismiss' }, () => { void chrome.runtime.lastError; });
            });
            box.appendChild(never);
          }
          root.appendChild(box); offer.mount();
        } catch (_) {}
      };
      const laCheck = () => {
        if (laChecked || laShown || !loginAgeGuardOn() || !laVisiblePassword()) return;
        laChecked = true;
        if (chrome.extension?.inIncognitoContext) { laOffer(); return; }
        try {
          chrome.runtime.sendMessage({ kind: 'login-age-choice', action: 'status' }, res => {
            if (chrome.runtime.lastError || !res || !res.dismissed) laOffer();
          });
        } catch (_) { laOffer(); }
      };
      if (document.readyState === 'loading') woOn(document, 'DOMContentLoaded', laCheck, { once: true });
      else laCheck();
      woOn(document, 'wo-bridge-config-ready', laCheck, { once: true });
      try {
        let laP = false;
        // A login form appears in the first seconds, so stop watching once checked. Other guards keep the shared observer
        // alive.
        const laUnwatch = domWatch(() => {
          if (laChecked || laShown) { laUnwatch(); return; }
          if (laP) return;
          laP = true;
          woTimeout(() => { laP = false; laCheck(); }, 600);
        }, true);
        woTimeout(laUnwatch, 60000);
      } catch (_) {}
    }
  } catch (_) {}
  /* A shop registered recently. The lookup starts only where someone is about to buy, never while they look around. */
  try {
    if (window.top === window && /^https?:$/.test(location.protocol)) {
      const SHOP_PATH = /(?:^|[/._-])(?:cart|basket|bag|trolley|checkouts?|payment|warenkorb|kasse|panier|commande|paiement|carrito|cesta|carrello|cassa|carrinho|winkelwagen|winkelmand|koszyk)(?:[/._?-]|$)/i;
      const SHOP_ADD = /\b(?:add to (?:my |your )?(?:cart|basket|bag|trolley)|buy (?:it )?now|in den warenkorb|ajouter au panier|a\u00f1adir (?:al carrito|a la cesta)|aggiungi al carrello|adicionar ao carrinho|in (?:mijn )?winkelwagen|do koszyka)\b/i;
      const SHOP_PAY = /\b(?:check ?out|place (?:my |your )?order|pay(?: now| with| securely)?|continue to (?:payment|shipping|delivery)|zur kasse|kaufen|commander|payer|pagar|tramitar pedido|paga|procedi|afrekenen|bestellen|zam[o\u00f3]w)\b/i;
      const CONTROLS = 'button,a,input[type="submit"],[role="button"]';
      const shopWords = (el) => String(el.value || el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      let shopAsked = false;
      const shopOn = () => bridgeConfigReady && bridgeConfig.enabled !== false && bridgeConfig.newShopWarning === true && !bridgeHostAllowedByUser();
      const shopAsk = () => {
        if (shopAsked || !shopOn()) return;
        shopAsked = true;
        try {
          chrome.runtime.sendMessage({ kind: 'new-shop' }, (reply) => {
            if (chrome.runtime.lastError || !reply || !reply.isNew || bridgeSilentModeOn()) return;
            const days = Number(reply.ageDays);
            const age = days < 1 ? 'today' : days < 2 ? 'yesterday' : days < 60 ? days + ' days ago' : 'about ' + Math.round(days / 30) + ' months ago';
            dispatchLocalNotice('warned_new_shop', { why: String(reply.domain) + ' was registered ' + age + '. Scam shops are often this new, but some new shops are real.', severity: days < 30 ? 'High' : 'Medium' });
          });
        } catch (_) {}
      };
      const shopLook = () => {
        if (shopAsked || !shopOn() || !SHOP_PATH.test(location.pathname)) return;
        if (Array.from(document.querySelectorAll(CONTROLS)).slice(0, 400).some((el) => SHOP_PAY.test(shopWords(el)))
          || document.querySelector('input[autocomplete^="cc-"]')) shopAsk();
      };
      woOn(document, 'click', (event) => {
        const control = event.isTrusted && event.target && event.target.closest ? event.target.closest(CONTROLS) : null;
        if (control && SHOP_ADD.test(shopWords(control))) shopAsk();
      }, true);
      woOn(document, 'wo-bridge-config-ready', () => woTimeout(shopLook, 400), { once: true });
      if (document.readyState === 'loading') woOn(document, 'DOMContentLoaded', () => woTimeout(shopLook, 400), { once: true });
      for (const wait of [1500, 4000, 9000]) woTimeout(shopLook, wait);
    }
  } catch (_) {}
  /* Starting a free trial. The worker reads the terms while this page is still here, which is why it asks on the press. */
  try {
    if (window.top === window && /^https?:$/.test(location.protocol)) {
      const STARTS = /\b(?:free|trial|subscribe|start (?:my |your )?(?:membership|plan|subscription|watching|listening|now)|join now|(?:agree|confirm) (?:and|&)|place (?:my |your )?order|testen|gratis|essai|essayer|prueba|prova|pr\u00f3bn\w*|wypr\u00f3buj|coba)(?!\w)/i;
      let startedAt = 0;
      const trialPress = (event) => {
        const control = event.isTrusted && event.target && event.target.closest ? event.target.closest('button,a,input[type="submit"],[role="button"]') : null;
        if (!control || Date.now() - startedAt < 3000 || !STARTS.test(String(control.value || control.textContent || control.getAttribute('aria-label') || '').slice(0, 120))) return;
        if (!bridgeConfigReady || bridgeConfig.enabled === false || bridgeConfig.freeTrialWarning !== true || bridgeSilentModeOn() || bridgeHostAllowedByUser()) return;
        startedAt = Date.now();
        window.__woTrialPress = control;
        try { chrome.runtime.sendMessage({ kind: 'free-trial' }, () => { void chrome.runtime.lastError; }); } catch (_) {}
      };
      woOn(document, 'pointerdown', trialPress, true);
      woOn(document, 'click', trialPress, true);
    }
  } catch (_) {}
  /* The older Google sign in popup is a frame in the page. Pressing a sign in control brings it back. */
  try {
    if (window.top === window && /^https?:$/.test(location.protocol) && !/(?:^|\.)google\.[a-z.]{2,6}$/.test(location.hostname)) {
      let promptStyle = null;
      const hidePrompt = () => {
        if (promptStyle || !bridgeConfigReady || bridgeConfig.enabled === false || bridgeConfig.hideGooglePrompt !== true || bridgeHostAllowedByUser()) return;
        promptStyle = document.createElement('style');
        promptStyle.textContent = '#credential_picker_container,#credential_picker_iframe,iframe[src*="accounts.google.com/gsi/iframe/select"]{display:none!important}';
        (document.head || document.documentElement).appendChild(promptStyle);
      };
      hidePrompt();
      woOn(document, 'wo-bridge-config-ready', hidePrompt, { once: true });
      woOn(document, 'click', (event) => {
        const control = promptStyle && event.isTrusted && event.target && event.target.closest ? event.target.closest('button,a,[role="button"]') : null;
        if (control && /\b(?:google|sign ?in|log ?in|sign ?up|register)\b/i.test(String(control.getAttribute('aria-label') || control.textContent || '').slice(0, 120))) promptStyle.disabled = true;
      }, true);
    }
  } catch (_) {}
  /* Sale timers that start again. A timer counts only when it is seen going down, and only the worker's note of when it
     said it would end can show that it moved. */
  try {
    if (window.top === window && /^https?:$/.test(location.protocol)) {
      const TIMERS = 'countdown-timer,[class*="countdown" i],[class*="count-down" i],[class*="timer" i],[id*="countdown" i],[id*="timer" i],[data-countdown]';
      const UNIT = /days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|(?<![a-z])[dhms](?![a-z])/gi;
      const SALE = /\b(?:offer|sale|deal|discount|coupon|promo|prices?|sav(?:e|ing)|hurry|ends?|ending|expires?|expiring|order|cart|basket|bag|checkout|reserved|\d+ ?% off)\b/i;
      const HONEST = /\b(?:bids?|bidding|auction|get it (?:by|tomorrow)|deliver(?:y|ed) (?:by|today|tomorrow)|dispatch(?:ed)?|next day|kick ?off|starts? in|quiz|exam|recipe)\b/i;
      const HELD = /\b(?:reserved|held|holding|hold)\b/i;
      const timersOn = () => bridgeConfigReady && bridgeConfig.enabled !== false && bridgeConfig.fakeCountdowns === true && !bridgeHostAllowedByUser();
      const wordsIn = (el, context) => {
        const parts = [];
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(), seen = 0; node && seen < 120; node = walk.nextNode(), seen += 1) {
          /* Add to cart beside a kettle timer does not make it a sale timer. */
          if (context && node.parentNode.closest('button,a,select,[role="button"]')) continue;
          if (!/^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(node.parentNode.nodeName) && node.data.trim()) parts.push(node.data.trim());
        }
        return parts.join(' ').replace(/\s+/g, ' ');
      };
      /* Milliseconds left in "2h 14m 33s", "02 14 33 Hours Mins Secs", "1:02:14:33" or "14:33". */
      const timeLeft = (text) => {
        if (text.length > 160) return null;
        const clock = text.match(/(?<![\d:])(?:(\d{1,3}) ?: ?)?(?:(\d{1,2}) ?: ?)?(\d{1,2}) ?: ?(\d{2})(?![\d:])/);
        const numbers = text.match(/\d+/g) || [];
        const units = text.match(UNIT) || [];
        if (clock) {
          const parts = clock.slice(1).filter((part) => part !== undefined).map(Number).reverse();
          return parts.reduce((sum, part, at) => sum + part * [1000, 60000, 3600000, 86400000][at], 0);
        }
        if (units.length < 2 || units.length !== numbers.length) return null;
        const size = { d: 86400000, h: 3600000, m: 60000, s: 1000 };
        return units.reduce((sum, unit, at) => sum + Number(numbers[at]) * size[unit[0].toLowerCase()], 0);
      };
      const around = (el) => {
        let words = wordsIn(el, true);
        for (let up = el.parentElement, step = 0; up && step < 3 && up !== document.body; up = up.parentElement, step += 1) {
          if (up.querySelector('video,audio')) return '';
          const more = wordsIn(up, true);
          if (more.length > 300) break;
          words = more;
        }
        return words;
      };
      const reloaded = () => { const nav = performance.getEntriesByType('navigation')[0]; return !!nav && nav.type === 'reload'; };
      const handled = new WeakSet();
      let timersBusy = false;
      const lookAtTimers = () => {
        if (timersBusy || !timersOn() || document.hidden) return;
        const first = [];
        for (const el of Array.from(document.querySelectorAll(TIMERS)).slice(0, 80)) {
          if (handled.has(el) || first.some((one) => one.el.contains(el))) continue;
          const left = timeLeft(wordsIn(el));
          if (left) first.push({ el, left });
        }
        if (!first.length) return;
        timersBusy = true;
        const started = performance.now();
        woTimeout(() => {
          timersBusy = false;
          const passed = performance.now() - started;
          const timers = [], shown = [];
          for (const { el, left } of first) {
            const now = timeLeft(wordsIn(el));
            if (!now || Math.abs(left - now - passed) > 1600 || left - now < 1000) continue;
            const words = around(el);
            if (!SALE.test(words) || HONEST.test(words)) continue;
            handled.add(el);
            timers.push({ left: now, words: words.replace(/\d+/g, '').replace(/\s+/g, ' ').slice(0, 160), held: HELD.test(words) });
            shown.push(el);
            if (timers.length === 5) break;
          }
          if (!timers.length) return;
          try {
            chrome.runtime.sendMessage({ kind: 'countdowns', timers, reloaded: reloaded() }, (reply) => {
              if (chrome.runtime.lastError || !reply || !Array.isArray(reply.moved) || !reply.moved.length) return;
              for (const one of reply.moved) timers.forEach((timer, at) => { if (timer.words === one.words) shown[at].style.setProperty('opacity', '0.3', 'important'); });
              if (bridgeSilentModeOn()) return;
              const { was, ends } = reply.moved[0];
              const far = new Date(ends).toDateString() !== new Date().toDateString();
              const clock = (at) => new Date(at).toLocaleString(/^en\b/.test(navigator.language) ? navigator.language : 'en-GB', Object.assign(far ? { weekday: 'short', day: 'numeric', month: 'short' } : {}, { hour: 'numeric', minute: '2-digit' }));
              const [then, later] = [clock(was), clock(ends)];
              dispatchLocalNotice('blocked_countdown', { why: (then === later ? 'This timer went back up since you last saw it' : 'Earlier this timer was set to end at ' + then + '. Now it says ' + later) + ', so it isn\'t a real deadline. I faded it.' });
            });
          } catch (_) {}
        }, 2200);
      };
      woOn(document, 'wo-bridge-config-ready', () => woTimeout(lookAtTimers, 800), { once: true });
      for (const wait of [1500, 5000, 11000]) woTimeout(lookAtTimers, wait);
    }
  } catch (_) {}
  // The key goes last: the engine sends its queued events the moment it has it, so every listener must exist. If the page
  // is already built, this bridge was late and the key stays here.
  installBadgeTheme();
  handOffKey();
  publishBadgeTheme();
  try { window.__wardenOneBridgeReadyVersion = BRIDGE_VERSION; } catch (_) {}
})();

/* WardenOne — Copyright (C) 2026 iri · GNU GPL v3 or later, see LICENSE · Official source: https://github.com/iri-dev/WardenOne · Upstream filter-list attribution: CREDITS.md · A modified copy must say so, with a date (GPLv3 5a), and keep this notice. */
!function(){
  "use strict";
  if("function"==typeof wardenOneEngineLoginUrl&&wardenOneEngineLoginUrl(location.href))return;
  const __WO_DEFERRED_VERSION="1.0.4";
  if(window.__wardenOneDeferredReadyVersion===__WO_DEFERRED_VERSION)return;
  const __woBridge=window.__woIsolatedBridge;
  if(!__woBridge)return;
  const __woFirstElementChild=Function.prototype.call.bind(Object.getOwnPropertyDescriptor(Element.prototype,"firstElementChild").get);
  const __woKeep=[],__woHold=item=>{try{if(item)__woKeep.push(item)}catch(_){}return item};
  const __woObserver=(...a)=>__woHold(new MutationObserver(...a));
  const __woInterval=(...a)=>__woHold(setInterval(...a));
  const __woAbort=new AbortController();
  const __woOpts=o=>{const base=o&&"object"==typeof o?Object.assign({},o):o===!0?{capture:!0}:{};base.signal=__woAbort.signal;return base};
  const woOn=(target,type,fn,o)=>{try{target.addEventListener(type,fn,__woOpts(o))}catch(_){}};
  /* @wardenone-include AUTH */
  const __woRawKey=__woBridge.getKey();
  const __woKey=__woRawKey?__woAuth.key(__woRawKey):null;
  const __woToken=__woBridge.getToken();
  let __woEventSeq=0,__woReqSeq=0;
  const __woPendingRequests=new Map();
  const __woEventLast=Object.create(null),__woEventAccepted=new WeakMap(),__woWeakGet=WeakMap.prototype.get,__woWeakSet=WeakMap.prototype.set,__woWeakDelete=WeakMap.prototype.delete,__woMicrotask="function"==typeof queueMicrotask?queueMicrotask:null,__woApply=Reflect.apply;
  woOn(window,"wo-event",e=>{if(!__woMicrotask||!e||"object"!=typeof e)return;try{__woApply(__woMicrotask,void 0,[()=>{try{__woApply(__woWeakDelete,__woEventAccepted,[e])}catch(_){}}])}catch(_){}},!0);
  function __woEventTrusted(d,ev){
    try{
      if(!d||"object"!=typeof d||null===__woKey)return!1;
      const src=String(d.src||""),seq=Number(d.eseq),seen=ev&&"object"==typeof ev?ev:d;
      if(!/^(?:engine|hardener|miner|bridge|deferred)$/.test(src)||!Number.isInteger(seq))return!1;
      const text=__woAuth.eventText(src,seq,String(d.type||""),d.detail),held=src+":"+seq+"|"+text;
      if(__woApply(__woWeakGet,__woEventAccepted,[seen])===held)return!0;
      if(!__woAuth.same(d.emac,__woAuth.hmac(__woKey,text)))return!1;
      if(seq<=(__woEventLast[src]||0))return!1;
      __woEventLast[src]=seq;
      __woApply(__woWeakSet,__woEventAccepted,[seen,held]);
      return!0
    }catch(_){return!1}
  }
  function __woSignedDetail(detail){
    const out=Object.assign({token:__woToken,src:"deferred",eseq:++__woEventSeq},detail);
    if(null!==__woKey)out.emac=__woAuth.hmac(__woKey,__woAuth.eventText("deferred",out.eseq,String(out.type||""),out.detail));
    return out
  }
  let __woToastReady=!1;
  const __woToastPending=[];
  function __woEmit(detail){
    if(!__woToastReady&&detail&&/^(?:blocked_|detected_|warned_)/.test(String(detail.type||""))){
      __woToastPending.push({type:String(detail.type),detail:detail.detail&&"object"==typeof detail.detail?{...detail.detail}:detail.detail});
      if(__woToastPending.length>32)__woToastPending.shift()
    }
    if(null!==__woToken)try{document.dispatchEvent(new CustomEvent("wo-event",{detail:__woSignedDetail(detail)}))}catch(_){}
  }
  const log=(type,detail)=>{try{__woEmit({type:type,detail:detail||{}})}catch(_){}};
  function __woSignedRequest(payload){
    return Object.assign({},payload)
  }
  function __woBackgroundRequest(payload,onResult,timeoutMs){
    if("function"!=typeof __woBridge.sendRequest)return;
    let settled=!1;
    const finish=res=>{if(settled)return;settled=!0;clearTimeout(timer);if("function"==typeof onResult)try{onResult(res)}catch(_){}};
    const timer=setTimeout(()=>finish({ok:!1,error:"Timed out waiting for WardenOne bridge."}),timeoutMs||6000);
    __woBridge.sendRequest(payload,finish)
  }
  const __woWarn={
    seen:new Map(),
    up(id){const el=this.seen.get(id);return!!(el&&el.isConnected)},
    sign(card){
      try{
        const name=document.createElement("div");
        name.setAttribute("style","position:absolute!important;top:24px!important;right:22px!important;color:#6b5183!important;font:700 12px/1.4 Quicksand,system-ui,sans-serif!important;");
        name.textContent="WardenOne";
        card.insertBefore(name,card.firstChild);
        card.style.setProperty("color","#7a3fa8","important");
        /* Reset every part first, or the page's own button and div styles pull the card apart. */
        for(const part of card.querySelectorAll("*"))part.setAttribute("style","all:unset!important;display:block!important;box-sizing:border-box!important;"+("BUTTON"===part.tagName?"text-align:center!important;":"")+(part.getAttribute("style")||""))
      }catch(_){}
    },
    mark(id,el,decisionId){
      this.seen.set(id,el);
      this.sign(el);
      try{
        const detail={id:String(id).slice(0,64)};
        if(Number.isInteger(decisionId)&&decisionId>0)detail.decisionId=decisionId;
        __woEmit({type:"warning_panel",detail:detail})
      }catch(_){}
    },
    strip(text){
      let out=String(text||"");
      if(!out)return out;
      this.seen.forEach(el=>{try{if(!el||!el.isConnected)return;const own=el.innerText||el.textContent||"";if(own&&own.length>8)out=out.split(own).join(" ")}catch(_){}});
      return out
    }
  };
  const theme0=__woBridge.getBadgeTheme()||{dark:!1,ready:!1};
  let __woBadgeThemeDark=!!theme0.dark,__woBadgeThemeReady=!!theme0.ready,__woBadgeThemeChanged=()=>{};
  woOn(document,"wo-badge-activity",event=>{
    const d=event&&event.detail,detail=d&&d.detail;
    if(!d||d.type!=="badge_theme"||d.src!=="bridge"||!detail||typeof detail.dark!=="boolean"||!__woEventTrusted(d,event))return;
    __woBadgeThemeDark=detail.dark;__woBadgeThemeReady=!0;__woBadgeThemeChanged()
  });
  const DEFAULTS={enabled:!0,showBadge:!0,showToasts:!0,removeOverlays:!0,fakeWindowGuard:!0,socialWidgetGuard:!0,signInCodeGuard:!0,readyTickedExtras:!0,untickReadyTicked:!0,adShield:!0,blockSearchAiAnswers:!0,blockSponsoredSearchResults:!0,googleSearchResultCleanup:!0,toastMutes:{},notificationRules:{},notificationSettings:{version:4,defaultDuration:"reading",position:"top-right",retentionDays:30,groupSimilar:!0,badgeEnabled:!1,soundEnabled:!1,soundMode:"important",volume:.55,rules:{}}};
  const __woConfigStore=Object.assign({},DEFAULTS,{__configReady:!1});
  const WO=__woConfigStore;
  const WO_TOP=(()=>{try{return window.top===window.self}catch(_){return!1}})();
  const regDomain=h=>"function"==typeof wardenOneRegistrableDomain?wardenOneRegistrableDomain(h):String(h||"").toLowerCase().replace(/^www\./,"");
  const regDom=regDomain;
  const toURL=u=>{try{return new URL(u,location.href)}catch(_){return null}};
  const trustedMediaHost=/(^|\.)((youtube|youtu)\.be|youtube\.com|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|vimeo\.com|vimeocdn\.com|dailymotion\.com|twitch\.tv|jtvnw\.net|ttvnw\.net|netflix\.com|nflxvideo\.net|hulu\.com|disneyplus\.com|primevideo\.com|soundcloud\.com|spotify\.com|scdn\.co|bandcamp\.com|tiktok\.com|tiktokcdn\.com|bilibili\.com|rumble\.com|odysee\.com|plex\.tv|crunchyroll\.com)$/i.test(location.hostname);
  const discordAppHost=/^(?:discord\.com|discordapp\.com|canary\.discord\.com|ptb\.discord\.com)$/i.test(location.hostname);
  const isGoogleSearchResults=()=>/(^|\.)google\.[a-z.]+$/i.test(location.hostname)&&/^\/(search|webhp)?$/i.test(location.pathname||"/");
  const youtubeAdUiPaused=()=>trustedMediaHost&&WO.__youtubeCompatibilityMode&&(!__woConfigStore.__configReady||!WO.adShield);
  const __woOnFrame=fn=>{let ran=!1;const run=()=>{if(ran)return;ran=!0;fn()};try{if("function"==typeof requestAnimationFrame&&!document.hidden){requestAnimationFrame(run);setTimeout(run,200);return}}catch(_){}run()};
  const __woIdle=(fn,ms)=>{try{if("function"==typeof requestIdleCallback&&!document.hidden)return void requestIdleCallback(fn,{timeout:ms||250})}catch(_){}setTimeout(fn,0)};
  const __woAfterParse=fn=>{if("loading"!==document.readyState)return void fn();woOn(document,"DOMContentLoaded",fn,{once:!0})};
  const __woMoSubs=[];
  let __woMoObserver=null;
  const woObserve=fn=>{
    if("function"!=typeof fn)return;
    __woMoSubs.push(fn);
    if(__woMoObserver)return;
    __woMoObserver=__woObserver(muts=>{
      const added=[],roots=[];
      let structural=!1;
      for(let i=0;i<muts.length;i++){
        const m=muts[i];
        if(m.addedNodes&&m.addedNodes.length){
          structural=!0;
          for(let j=0;j<m.addedNodes.length;j++){const n=m.addedNodes[j];if(n&&1===n.nodeType)added.push(n)}
        }
        if(m.removedNodes&&m.removedNodes.length)structural=!0;
        if(m.target&&1===m.target.nodeType)roots.push(m.target)
      }
      for(let i=0;i<__woMoSubs.length;i++){try{__woMoSubs[i](muts,added,roots,structural)}catch(_){}}
    });
    try{__woMoObserver.observe(document.documentElement||document,{childList:!0,subtree:!0})}catch(_){}
  };
  const PLAYER_FRAMEWORK_SHELL_SELECTOR='.jwplayer,.video-js,.plyr,.plyr__video-wrapper,.plyr__controls,.shaka-video-container,.shaka-controls-container,.shaka-controls-button-panel,[data-shaka-player-container],.dplayer,.art-video-player,.clappr-container';
  const PLAYER_SHELL_SELECTOR='[data-player],[data-video],[id="player" i],[id^="player-" i],[id$="-player" i],[class~="player" i],[class~="video-player" i],'+PLAYER_FRAMEWORK_SHELL_SELECTOR;
  const playerShellFor=el=>{try{return el&&el.closest?el.closest(PLAYER_SHELL_SELECTOR):null}catch(_){return null}};
  const playerFrameworkShellFor=el=>{try{return el&&el.closest?el.closest(PLAYER_FRAMEWORK_SHELL_SELECTOR):null}catch(_){return null}};
  const S=(el,css)=>{try{el.style.cssText=css}catch(_){}};
  const oDiv=(parent,css,text)=>{const d=document.createElement("div");S(d,css);if(null!=text)d.textContent=String(text);parent.appendChild(d);return d};
  const oTextDiv=(parent,css,text)=>{const d=document.createElement("div");S(d,css);d.textContent=null==text?"":String(text);parent.appendChild(d);return d};
  const clearNode=node=>{try{while(node&&node.firstChild)node.removeChild(node.firstChild)}catch(_){}return node};
  const svgNode=(tag,attrs)=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);Object.keys(attrs||{}).forEach(k=>n.setAttribute(k,attrs[k]));return n};
  const appendShieldSvg=(parent,kind)=>{
    const svg=svgNode("svg",{width:"check-soft"===kind?"19":"20",height:"check-soft"===kind?"19":"20",viewBox:"0 0 24 24",fill:"none"});
    if("check-soft"===kind){
      svg.appendChild(svgNode("path",{d:"M12 2.5c2.6 1.4 5 1.8 7 1.9.3 4.9-.6 11.3-7 15.1C5.6 15.7 4.7 9.3 5 4.4c2 0 4.4-.5 7-1.9z",fill:"#fff","fill-opacity":"0.25"}));
      svg.appendChild(svgNode("path",{d:"M8.3 12.2l2.6 2.6 5-5.6",stroke:"#fff","stroke-width":"2.2","stroke-linecap":"round","stroke-linejoin":"round"}))
    }else{
      svg.appendChild(svgNode("path",{d:"M12 3l7 3v5c0 4.2-2.9 7.4-7 8.5-4.1-1.1-7-4.3-7-8.5V6l7-3z",fill:"#fff",opacity:"0.95"}));
      svg.appendChild(svgNode("path",{d:"check"===kind?"M9 12l2 2 4-4.5":"M12 7v6",stroke:"#b06ad4","stroke-width":"2","stroke-linecap":"round","stroke-linejoin":"check"===kind?"round":""}));
      if("alert"===kind)svg.appendChild(svgNode("circle",{cx:"12",cy:"16",r:"1.25",fill:"#b06ad4"}))
    }
    parent.appendChild(svg);return svg
  };
  const oBtn=(parent,css,text,onClick)=>{
    const b=document.createElement("button");
    const fire=e=>{try{e&&e.preventDefault();e&&e.stopPropagation()}catch(_){}try{"function"==typeof onClick&&onClick(e)}catch(_){}};
    b.type="button";
    if("string"==typeof text&&"x"===text.toLowerCase()){b.setAttribute("aria-label","Close notification");b.title="Close"}
    S(b,css);b.textContent=text;woOn(b,"click",fire);parent.appendChild(b);return b
  };
  let __woDeferredStarted=!1;
  const __woStartDeferred=()=>{
    if(__woDeferredStarted||!WO.enabled)return;
    __woDeferredStarted=!0;
    /* Claimed here, not at load: a warning raised while the settings are still on their way would be lost. */
    __woToastPending.push(...__woBridge.claimPendingToasts()||[]);
    /* @wardenone-include DEFERRED-SOCIAL */
    /* @wardenone-include DEFERRED-BITB */
    /* @wardenone-include DEFERRED-EXTRAS */
    /* @wardenone-include DEFERRED-CODES */
    /* @wardenone-include DEFERRED-UI */
    const lastAct=__woBridge.getBadgeActivity();
    if(lastAct&&null!==__woKey){
      const eseq=++__woEventSeq;
      const d={token:__woToken,type:"badge_activity",detail:lastAct,src:"deferred",eseq:eseq,emac:__woAuth.hmac(__woKey,__woAuth.eventText("deferred",eseq,"badge_activity",lastAct))};
      try{document.dispatchEvent(new CustomEvent("wo-badge-activity",{detail:d}))}catch(_){}
    }
    window.__wardenOneDeferredReadyVersion=__WO_DEFERRED_VERSION
  };
  __woBridge.onConfig(cfg=>{
    if(!cfg||"object"!=typeof cfg)return;
    Object.assign(__woConfigStore,DEFAULTS,cfg,{__configReady:!0});
    try{document.dispatchEvent(new CustomEvent("wo-config-change",{detail:{config:__woConfigStore}}))}catch(_){}
    __woStartDeferred()
  })
}();

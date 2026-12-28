/* WardenOne — Copyright (C) 2026 iri · GNU GPL v3 or later, see LICENSE · Official source: https://github.com/iri-dev/WardenOne · Upstream filter-list attribution: CREDITS.md · A modified copy must say so, with a date (GPLv3 5a), and keep this notice. */
!function(){
  "use strict";
  if("function"==typeof wardenOneEngineLoginUrl&&wardenOneEngineLoginUrl(location.href))return;
  const __WO_RUNTIME_VERSION="1.0.4";
  if("string"==typeof window.__wardenOneReadyVersion&&window.__wardenOneReadyVersion)return;

  /* Only the authenticated bridge handler may update the closure-owned config.
     Page globals and DOM events are untrusted in the shared MAIN world. */
  const __woConfigStore={};
  /* Keep DOM scans independent of page overrides. */
  const __woNativeMatches=Element.prototype.matches,
  __woNativeQuerySelector=Element.prototype.querySelector,
  __woFirstElementChild=Function.prototype.call.bind(Object.getOwnPropertyDescriptor(Element.prototype,"firstElementChild")?.get||(()=>!0)),
  __woNativeRaf="function"==typeof window.requestAnimationFrame?window.requestAnimationFrame.bind(window):null,
  /* Layout reads cost least just before a frame lays out anyway; from a timer on a loading page they force a layout
     the next frame redoes. Hidden documents draw no frames, so they run at once. */
  __woOnFrame=fn=>{
    try{
      if(__woNativeRaf&&!document.hidden)return void __woNativeRaf(fn)
    }
    catch(_){

    }
    fn()
  };
  /* SEC-05: publish the frozen realm verdict through a non-configurable accessor before page scripts run.
     Same-origin children inherit its seed synchronously, before the page can borrow clean prototypes.
     The page may read the record but cannot replace it; bitmap exports remain native. */
  let __woRealmRecord=null;
  try{
    Object.defineProperty(window,
    "__wardenOneRealm",
    {
      get:function(){
        return __woRealmRecord
      },
      configurable:!1,
      enumerable:!1
    })
  }
  catch(_){

  }
  /* A realm-settled event only prompts children to re-read the protected record; page dispatches confer no authority. */
  const __woRealmSettled=()=>{
    try{
      document.dispatchEvent(new CustomEvent("wo-realm-settled"))
    }
    catch(_){

    }

  };
  /* WEBGL-SAVER-BEGIN
     Installed before configuration arrives, but initially passes every request through. The
     signed bridge verdict only changes future WebGL context creation; a reload is the reliable
     way to release a context a page already created. Shared with the child-frame realm bootstrap. */
  function __woWebGLSaver(){
    let blocked=!1;
    const patch=proto=>{
      if(!proto||"function"!=typeof proto.getContext||proto.getContext.__wardenoneWebGLSaver)return;
      const real=proto.getContext;
      function getContext(kind,...args){
        const type=String(kind||"").toLowerCase();
        return blocked&&/^(?:webgl|webgl2|experimental-webgl)$/.test(type)?null:real.call(this,kind,...args)
      }
      try{Object.defineProperty(getContext,"__wardenoneWebGLSaver",{value:!0})}catch(_){}
      try{proto.getContext=getContext}catch(_){}
    };
    try{patch(window.HTMLCanvasElement&&HTMLCanvasElement.prototype)}catch(_){}
    try{patch(window.OffscreenCanvas&&OffscreenCanvas.prototype)}catch(_){}
    return Object.freeze({set:value=>{blocked=!0===value}})
  }
  /* WEBGL-SAVER-END */
  const __woWebGLControl=__woWebGLSaver();
  /* CLIENT-HINTS-BEGIN */
  function __woClientHints(){
    /* The setting arrives after page scripts can already ask, so an early answer waits for it. The answer is a
       promise anyway; if the setting never comes the shipped default (on) applies. */
    let enabled=false,
    known=false;
    const waiting=[],
    timer=typeof setTimeout==="function"?setTimeout:fn=>fn();
    try{
      const data=navigator.userAgentData,
      proto=data&&Object.getPrototypeOf(data),
      descriptor=proto&&Object.getOwnPropertyDescriptor(proto,"getHighEntropyValues"),
      real=descriptor&&descriptor.value;
      if(typeof real!=="function")return{set(){}};
      const reduced=version=>typeof version==="string"&&/^\d+(?:\.\d+){1,3}$/.test(version)?version.split(".")[0]+".0.0.0":version;
      const shape=info=>{
        if(!enabled||!info||typeof info!=="object")return info;
        try{
          const out=Object.assign({},info);
          if(typeof out.model==="string")out.model="";
          if(typeof out.platformVersion==="string")out.platformVersion="";
          if("uaFullVersion"in out)out.uaFullVersion=reduced(out.uaFullVersion);
          if(Array.isArray(out.fullVersionList))out.fullVersionList=out.fullVersionList.map(entry=>entry&&typeof entry==="object"?Object.assign({},entry,{version:reduced(entry.version)}):entry);
          return out
        }catch(_){return info}
      };
      const mediaHost=(()=>{try{return typeof location!=="undefined"&&/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i.test(String(location.hostname||""))}catch(_){return false}})();
      const wrapped={getHighEntropyValues(hints){
        const result=Reflect.apply(real,this,arguments);
        return result.then(info=>known?shape(info):new Promise(resolve=>{
          let done=false;
          const finish=()=>{if(!done){done=true;resolve(shape(info))}};
          waiting.push(finish);
          timer(()=>{if(!done){known||(enabled=!mediaHost);finish()}},2000)
        }))
      }}.getHighEntropyValues;
      const install=()=>{
        if(Object.getOwnPropertyDescriptor(proto,"getHighEntropyValues")?.value===real)Object.defineProperty(proto,"getHighEntropyValues",Object.assign({},descriptor,{value:wrapped}))
      };
      install();
      return{set(on){
        enabled=on===true;
        known=true;
        waiting.splice(0).forEach(finish=>finish());
        if(enabled)install();
        else if(Object.getOwnPropertyDescriptor(proto,"getHighEntropyValues")?.value===wrapped)Object.defineProperty(proto,"getHighEntropyValues",descriptor)
      }}
    }catch(_){return{set(){}}}
  }
  /* CLIENT-HINTS-END */
  const __woClientHintsControl=__woClientHints();
  /* Capture the replaceable opener before page scripts run. Same-origin popups share its noise seed, while retaining their
     own protection verdict. */
  let __woOpenerAtStart=null;
  try{
    __woOpenerAtStart=window.opener||null
  }
  catch(_){

  }
  const __woInheritedRealm=()=>{
    try{
      const r=__woOpenerAtStart&&__woOpenerAtStart.__wardenOneRealm;
      return r&&"object"==typeof r&&1===r.v&&!0===r.noise&&Number.isInteger(r.seed)?r:null
    }
    catch(_){
      return null
    }

  };
  /* Hold warning nodes privately. A page can forge matching IDs, so document lookups cannot establish
     that our warning already exists. */
  const __woWarn={
    seen:new Map(),
    up(id){
      const el=this.seen.get(id);
      return !!(el&&el.isConnected)
    },
    sign(card){
      try{
        const name=document.createElement("div");
        name.setAttribute("style","position:absolute!important;top:24px!important;right:22px!important;color:#6b5183!important;font:700 12px/1.4 Quicksand,system-ui,sans-serif!important;");
        name.textContent="WardenOne";
        card.insertBefore(name,card.firstChild);
        card.style.setProperty("color","#7a3fa8","important");
        /* Reset every part first, or the page's own button and div styles pull the card apart. */
        for(const part of card.querySelectorAll("*"))part.setAttribute("style","all:unset!important;display:block!important;box-sizing:border-box!important;"+("BUTTON"===part.tagName?"text-align:center!important;":"")+(part.getAttribute("style")||""))
      }
      catch(_){

      }
    },
    mark(id,el,decisionId){
      this.seen.set(id,el);
      this.sign("wo-scam-lock"===id?el.firstElementChild:el);
      try{
        const detail={id:String(id).slice(0,64)};
        if(Number.isInteger(decisionId)&&decisionId>0)detail.decisionId=decisionId;
        __woEmit({type:"warning_panel",detail:detail})
      }
      catch(_){

      }
    },
    /* Exclude our own warning text from scans so panels cannot retrigger their detectors. */
    strip(text){
      let out=String(text||"");
      if(!out)return out;
      this.seen.forEach(el=>{
        try{
          if(!el||!el.isConnected)return;
          const own=el.innerText||el.textContent||"";
          if(own&&own.length>8)out=out.split(own).join(" ")
        }
        catch(_){

        }

      });
      return out
    }
  };
  let __woPhishBar=null;
  /* Keep the built overlay's identity private; a page can forge its id. */
  let __woLastOverlay=null;
  const __woAmazonHost=/(^|\.)amazon\.(com|com\.au|com\.be|com\.br|com\.co|com\.mx|com\.tr|co\.jp|co\.uk|co\.za|ae|ca|cl|cn|de|eg|es|fr|ie|in|it|nl|ng|pl|sa|se|sg)$/i;
  /* Dispose the previous engine’s observers and timers before replacing it in an open tab.
     Do not unwind prototype wrappers: restoring them out of order can leave partially patched APIs. */
  /* SEC-03: engines expose no teardown. Repair reloads the tab, and the guard refuses a second live engine. */
  const __woKeep=[];
  const __woHold=(item)=>{
    try{
      if(item)__woKeep.push(item)
    }
    catch(_){

    }
    return item
  };
  const __woObserver=(...a)=>__woHold(new MutationObserver(...a));
  const __woIntersection=(...a)=>__woHold(new IntersectionObserver(...a));
  const __woInterval=(...a)=>__woHold(setInterval(...a));
  /* One AbortSignal owns document/window listeners. Merge options to preserve capture and once semantics. */
  const __woAbort=new AbortController();
  const __woOpts=(o)=>{
    const base=(o&&typeof o==="object")?Object.assign({},o):(o===!0?{
      capture:!0
    }
    :{

    });
    base.signal=__woAbort.signal;
    return base
  };
  const woOn=(target,type,fn,o)=>{
    try{
      target.addEventListener(type,fn,__woOpts(o))
    }
    catch(_){

    }

  };
  const __woRedirectChainControl=(()=>{
    let armed=!1,enabled=!1,available=!1;
    try{
      const nav=window.navigation,apply=Reflect.apply,
      add=EventTarget.prototype.addEventListener,
      prevent=Event.prototype.preventDefault,
      getter=(proto,name)=>Object.getOwnPropertyDescriptor(proto,name).get,
      cancelable=getter(Event.prototype,"cancelable"),
      initiated=getter(NavigateEvent.prototype,"userInitiated"),
      destination=getter(NavigateEvent.prototype,"destination"),
      sameDocument=getter(NavigationDestination.prototype,"sameDocument");
      /* Keep the stop outside overlay teardown and capture navigation APIs before page scripts. */
      apply(add,nav,["navigate",event=>{
        if(!armed||!enabled)return;
        try{
          if(apply(initiated,event,[])||apply(sameDocument,apply(destination,event,[]),[]))return;
          if(apply(cancelable,event,[]))apply(prevent,event,[])
        }catch(_){}
      },{capture:!0,signal:__woAbort.signal}]);
      available=!0
    }catch(_){}
    return{
      configure(value){enabled=value},
      arm(){armed=!0;return available},
      release(){armed=!1},
      blocked(){return armed&&enabled}
    }
  })();
  /* abort() before send() emits no events because XHR’s send flag is unset.
     Fail blocked requests asynchronously with status 0, DONE, then readystatechange/error/loadend.
     Shadow the read-only prototype accessors so callers receive a terminal state. */
  const __woFailXhr=xhr=>{
    try{
      setTimeout(()=>{
        try{
          const shadow=(name,value)=>{
            try{
              Object.defineProperty(xhr,name,{
                value:value,
                configurable:!0
              })
            }
            catch(_){

            }

          };
          shadow("readyState",4),
          shadow("status",0),
          shadow("statusText",""),
          shadow("responseURL",""),
          shadow("responseText",""),
          shadow("response","");
          const fire=(type,progress)=>{
            try{
              let ev;
              try{
                ev=progress?new ProgressEvent(type):new Event(type)
              }
              catch(_){
                ev=document.createEvent("Event"),
                ev.initEvent(type,!1,!1)
              }
              xhr.dispatchEvent(ev)
            }
            catch(_){

            }

          };
          fire("readystatechange",!1),
          fire("error",!0),
          fire("loadend",!0)
        }
        catch(_){

        }

      },
      0)
    }
    catch(_){

    }

  };
  /* Internal bridge reads bypass XSS source tracking so they cannot make unread page messages count as consumed input. */
  const __woNativeMessageDataGetter=(()=>{
    try{
      const proto=window.MessageEvent&&MessageEvent.prototype,
      desc=proto&&Object.getOwnPropertyDescriptor(proto,"data");
      return desc&&"function"==typeof desc.get?desc.get:null
    }
    catch(_){
      return null
    }

  })(),
  __woMessageData=event=>{
    try{
      return __woNativeMessageDataGetter?__woNativeMessageDataGetter.call(event):event&&event.data
    }
    catch(_){
      return void 0
    }

  };
  /* Keep teardown reachable only through signed bridge disposal, not a page-callable global (SEC-03). */
  const __woTeardown=()=>{
      try{
        __woAbort.abort()
      }
      catch(_){

      }
      const held=__woKeep.splice(0,__woKeep.length);
      for(const item of held)try{
        if(typeof item==="number")clearInterval(item);
        else if(item&&typeof item.disconnect==="function")item.disconnect()
      }
      catch(_){

      }
      /* Clear ready markers on disposal so health checks and same-version reinjection see the stopped engine.
         This is health bookkeeping, not protection against a page calling the public disposer. */
      try{
        window.__wardenOneReadyVersion=void 0,
        window.__wardenOneInstalled=void 0
      }
      catch(_){

      }

  };
  const GRABBER_DOMAINS=["02ip.ru",
  "2no.co",
  "2no.it",
  "account.beauty",
  "barefoot.pics",
  "bc.ax",
  "blasze.com",
  "blasze.tk",
  "bmw.gs",
  "catchify.net",
  "catsnthings.com",
  "catsnthings.fun",
  "cheapcinema.club",
  "cliip.net",
  "cob.soy",
  "crxtra.com",
  "cryp-o.online",
  "crypto-o.click",
  "curiouscat.club",
  "dateing.club",
  "ed.tc",
  "ezstat.ru",
  "foot.wiki",
  "fortnight.space",
  "fortnitechat.site",
  "freegiftcards.co",
  "fvip.info",
  "gamer.hair",
  "gamer.tattoo",
  "gamergirl.pro",
  "gaming-at-my.best",
  "gamingfun.me",
  "gl1tch.me",
  "goo.by",
  "grabb.site",
  "grabify.com",
  "grabify.icu",
  "grabify.link",
  "grabify.org",
  "grabify.world",
  "grabifyicu.com",
  "gyazo.nl",
  "hd.gd",
  "headshot.monster",
  "ikwyd.com",
  "imagehub.fun",
  "imageshare.best",
  "imagevault.cloud",
  "imghost.pics",
  "ip-tracker.org",
  "ip-trap.com",
  "ipgrabber.ru",
  "ipgraber.ru",
  "ipgun.com",
  "iplis.ru",
  "iplist.ru",
  "iplog.co",
  "iplog.network",
  "iplogger.cn",
  "iplogger.co",
  "iplogger.com",
  "iplogger.icu",
  "iplogger.info",
  "iplogger.org",
  "iplogger.ru",
  "ipsniffer.com",
  "iptrackeronline.com",
  "iptracker.org",
  "lancremasteredpcps.com",
  "joingroups.pro",
  "joinmy.site",
  "leancoding.co",
  "location.cyou",
  "locations.quest",
  "locationtracker.cc",
  "lovebird.guru",
  "map-s.online",
  "maper.info",
  "massive.boats",
  "massive.mom",
  "mymap.icu",
  "mymap.quest",
  "mymassive.store",
  "mymassive.top",
  "mymassive.yachts",
  "myprivate.pics",
  "noodshare.pics",
  "notmy.club",
  "onbit.pro",
  "partpicker.shop",
  "photospace.life",
  "photovault.pics",
  "photovault.store",
  "pichost.pics",
  "picshost.pics",
  "plz.life",
  "programming.monster",
  "ps3cfw.com",
  "quickmessage.us",
  "screenshare.pics",
  "screenshot.best",
  "screensnaps.top",
  "shareit.pics",
  "sharevault.cloud",
  "sherkis.life",
  "shhh.lol",
  "shipment.website",
  "shrekis.life",
  "snifferip.com",
  "sportshub.bar",
  "stonks.boats",
  "stonks.fun",
  "stopify.co",
  "sugma.mom",
  "toes.beauty",
  "trackmyip.cc",
  "truelove.guru",
  "unl.one",
  "urlto.me",
  "whatstheirip.com",
  "wl.gl",
  "xtube.chat",
  "yip.su",
  "yourmy.monster",
  "ythingy.com",
  "yum.mom"],
  ADULT_DOMAINS=["adultfriendfinder.com",
  "ashleymadison.com",
  "beeg.com",
  "bongacams.com",
  "brazzers.com",
  "cam4.com",
  "chaturbate.com",
  "e-hentai.org",
  "en-honeytoon.com",
  "erome.com",
  "fakku.net",
  "fansly.com",
  "fapello.com",
  "hanime.tv",
  "heytoon.net",
  "hentai2read.com",
  "hentaicity.com",
  "hentaifox.com",
  "hentaihaven.xxx",
  "honeytoon.com",
  "honeytoon.site",
  "honeytoons.com",
  "livejasmin.com",
  "motherless.com",
  "myfreecams.com",
  "naughtyamerica.com",
  "nhentai.net",
  "nutaku.net",
  "onlyfans.com",
  "porn.com",
  "pornhub.com",
  "realitykings.com",
  "redtube.com",
  "rule34.xxx",
  "sex.com",
  "spankbang.com",
  "stripchat.com",
  "tnaflix.com",
  "tube8.com",
  "xhamster.com",
  "xnxx.com",
  "xvideos.com",
  "xxx.com",
  "youjizz.com",
  "youporn.com",
  "4tube.com",
  "8muses.com",
  "adultdvdempire.com",
  "adulttime.com",
  "alohatube.com",
  "badoinkvr.com",
  "babes.com",
  "bang.com",
  "bangbros.com",
  "bangtubevideos.com",
  "bdsmlr.com",
  "biqle.ru",
  "bravotube.net",
  "cams.com",
  "camsoda.com",
  "camster.com",
  "camwhores.tv",
  "clips4sale.com",
  "coomer.su",
  "daftsex.com",
  "digitalplayground.com",
  "dirtyship.com",
  "doujins.com",
  "drtuber.com",
  "efukt.com",
  "empflix.com",
  "eporner.com",
  "eroprofile.com",
  "erothots.co",
  "f95zone.to",
  "fancentro.com",
  "fap-nation.com",
  "fapality.com",
  "fetlife.com",
  "flirt4free.com",
  "freeones.com",
  "gotporn.com",
  "hbrowse.com",
  "hclips.com",
  "hdsex.org",
  "heavy-r.com",
  "hentai-foundry.com",
  "hentaihere.com",
  "hentaistream.com",
  "hitomi.la",
  "hqporner.com",
  "imlive.com",
  "jable.tv",
  "javbus.com",
  "javguru.com",
  "javhd.com",
  "javlibrary.com",
  "javmost.com",
  "javtiful.com",
  "jerkmate.com",
  "justfor.fans",
  "kemono.su",
  "leakgirls.com",
  "leaktube.net",
  "literotica.com",
  "lobstertube.com",
  "loyalfans.com",
  "manyvids.com",
  "metart.com",
  "missav.com",
  "missav.ws",
  "mofos.com",
  "mrdeepfakes.com",
  "noodlemagazine.com",
  "nudostar.com",
  "nuvid.com",
  "pichunter.com",
  "porndig.com",
  "porndoe.com",
  "porngo.com",
  "pornhd.com",
  "pornhits.com",
  "porntrex.com",
  "porzo.com",
  "puretaboo.com",
  "redgifs.com",
  "rule34.paheal.net",
  "sexvid.xxx",
  "simpcity.su",
  "slushe.com",
  "spankwire.com",
  "streamate.com",
  "sunporno.com",
  "thothub.to",
  "thumbzilla.com",
  "tsumino.com",
  "txxx.com",
  "vporn.com",
  "vrporn.com",
  "xfantazy.com",
  "xfreehd.com",
  "xhplanet.com",
  "xlovecam.com",
  "xozilla.com",
  "xrares.com",
  "xtube.com",
  "xxxbunker.com",
  "xxxdessert.com",
  "yespornplease.xxx",
  "yuvutu.com"],
  DEFAULTS={
    enabled:!0,
    blockGesturelessNav:!0,
    blockForcedPopups:!0,
    strictPopupShield:!0,
    blockMetaRefresh:!0,
    detectRedirectChains:!0,
    warnGrabberDomains:!0,
    blockGrabberResources:!0,
    blockWebRTCLeak:!0,
    gateAdultSites:!0,
    adultHeuristics:!0,
    warnRedirectParams:!0,
    warnShorteners:!0,
    monitorLoggerApi:!0,
    detectPhishing:!0,
    behavioralScan:!0,
    xssBehaviorGuard:!0,
    blockHighConfidencePhishing:!0,
    customBrands:{

    },
    removeOverlays:!0,
    autoSkipDownloadAds:!0,
    blockTrackers:!0,
    trackerLearner:!0,
    adShield:!0,
    googleSearchResultCleanup:!1,
    blockSearchAiAnswers:!1,
    blockSponsoredSearchResults:!0,
    scriptletEngine:!0,
    twitchAdBlock:!0,
    twitchSteadyPlayback:!0,
    blockAutoplay:!1,
    throttleBackgroundTabs:!1,
    killPrefetch:!1,
    lazyLoadMedia:!1,
    webglDisabled:!1,
    deAmp:!0,
    clientHintProtection:!0,
    capReferrer:!1,
    capLeakyReferrer:!0,
    autoRejectConsent:!0,
    sendPrivacySignals:!0,
    antiFingerprintNoise:!1,
    fingerprintShield:!0,
    fingerprintProbeDetection:!0,
    blockFingerprintScripts:!0,
    antiFingerprint:!1,
    blockThirdPartyCookies:!0,
    blockAllCookies:!1,
    blockFirstPartyTrackers:!1,
    sessionShield:!0,
    blockTokenExfil:!0,
    continuousTokenScan:!0,
    detectSkimmers:!0,
    paymentCardGuard:!0,
    breachCheck:!1,
    forceHttps:!1,
    downloadSafeBrowsing:!1,
    abuseIpDb:!1,
    openPhish:!0,
    phishTank:!1,
    urlHaus:!1,
    whoisXml:!1,
    whoisXmlReputation:!1,
    whoisXmlThreatIntel:!1,
    downloadReputation:!0,
    clipboardGuard:!1,
    clipboardSwapDetect:!0,
    keystrokePressure:!1,
    honeytokenMode:!1,
    scamLockGuard:!0,
    commandPasteGuard:!0,
    pasteProtection:!0,
    formTrapDetector:!0,
    fakeUpdateDetector:!0,
    riskySiteMode:!0,
    antiClickjacking:!0,
    intranetProtection:!0,
    mediaShield:!0,
    fullscreenGuard:!0,
    fakeWindowGuard:!0,
    deviceAccessGuard:!0,
    notificationAbuseGuard:!0,
    capabilityGuard:!0,
    logThirdPartyBeacons:!0,
    backTrapGuard:!0,
    blockCameraMic:!0,
    blockScreenCapture:!0,
    blockGeolocation:!0,
    blockAutoplayMedia:!0,
    blockSuspiciousWebRTC:!1,
    showBadge:!0,
    showDownloadBar:!0,
    showToasts:!0,
    notificationSettings:{
      version:4,
      defaultDuration:"reading",
      position:"top-right",
      retentionDays:30,
      groupSimilar:!0,
      badgeEnabled:!1,
      soundEnabled:!1,
      soundMode:"important",
      volume:.55,
      rules:{}
    },
    oneOpenPerGesture:!0,
    stripTrackingParams:!0,
    cleanCopyLinks:!0,
    unshimLinks:!0,
    socialWidgetGuard:!0,
    blockSupercookies:!0,
    insecureLoginGuard:!0,
    gestureWindowMs:2400,
    allowlist:[],
    /* The bridge resolves expiring allowlist entries and per-feature site overrides into one config
       shared by this engine and the other content scripts. */
    allowlistUntil:{

    },
    siteOverrides:{

    }
  };
  function buildConfig(overrides){
    const cfg=Object.assign({

    },
    DEFAULTS,
    overrides||{

    }),
    host=regDomain(location.hostname),
    /* Only the reader's allowlist may disable the whole engine. Compatibility
       relief must name individual paused protections, never silently gate every
       feature while leaving the ready marker set. */
    onAllowlist=(cfg.allowlist||[]).some(h=>hostMatchesSite(host,h)),
    masterOn=!1!==cfg.enabled&&!onAllowlist,
    gate=v=>!!masterOn&&v,
    cleanHostList=(list,
    limit,
    payment)=>{
      const out=[],
      seen=new Set,
      max=Math.max(0,
      Number(limit)||0);
      (Array.isArray(list)?list:[]).forEach(d=>{
        if(out.length>=max)return;
        const h=String(d||"").replace(/^www\./,
        "").replace(/^\.+|\.+$/g,
        "").toLowerCase();
        if(!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(h)||seen.has(h))return;
        if(payment&&(/(^|\.)xn--/i.test(h)||/\.(cfd|sbs|top|xyz|click|link|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol|zip|mov|hair|tattoo)$/i.test(h)||/^[a-f0-9]{12,}$/i.test(h.split(".")[0]||"")))return;
        seen.add(h),
        out.push(h)
      });
      return out
    },
    extraGrabbers=cleanHostList(cfg.grabberDomainsExtra,
    1500,
    !1),
    extraAdults=cleanHostList(cfg.adultDomainsExtra,
    3e3,
    !1),
    extraPaymentHosts=cleanHostList(cfg.trustedPaymentHostsExtra,
    300,
    !0),
    out={
      enabled:masterOn,
      blockGesturelessNav:gate(cfg.blockGesturelessNav),
      blockForcedPopups:gate(cfg.blockForcedPopups),
      strictPopupShield:gate(cfg.strictPopupShield),
      blockMetaRefresh:gate(cfg.blockMetaRefresh),
      detectRedirectChains:gate(cfg.detectRedirectChains),
      warnGrabberDomains:gate(cfg.warnGrabberDomains),
      grabberDomains:masterOn&&(cfg.warnGrabberDomains||cfg.blockGrabberResources)?Array.from(new Set(GRABBER_DOMAINS.concat(extraGrabbers))):[],
      blockGrabberResources:gate(cfg.blockGrabberResources),
      blockWebRTCLeak:gate(cfg.blockWebRTCLeak),
      gateAdultSites:gate(cfg.gateAdultSites),
      adultDomains:masterOn&&cfg.gateAdultSites?Array.from(new Set(ADULT_DOMAINS.concat(extraAdults))):[],
      adultHeuristics:gate(cfg.adultHeuristics),
      warnRedirectParams:gate(cfg.warnRedirectParams),
      warnShorteners:gate(cfg.warnShorteners),
      monitorLoggerApi:gate(cfg.monitorLoggerApi),
      detectPhishing:gate(cfg.detectPhishing),
      behavioralScan:gate(cfg.behavioralScan),
      xssBehaviorGuard:gate(cfg.xssBehaviorGuard),
      blockHighConfidencePhishing:gate(cfg.blockHighConfidencePhishing),
      customBrands:cfg.customBrands||{

      },
      removeOverlays:gate(cfg.removeOverlays),
      autoSkipDownloadAds:gate(cfg.autoSkipDownloadAds),
      blockTrackers:gate(cfg.blockTrackers),
      trackerLearner:gate(cfg.trackerLearner),
      adShield:gate(cfg.adShield),
      googleSearchResultCleanup:gate(!0===cfg.googleSearchResultCleanup),
      blockSearchAiAnswers:gate(!0===cfg.blockSearchAiAnswers||!0===cfg.googleSearchResultCleanup),
      blockSponsoredSearchResults:gate(!0===cfg.blockSponsoredSearchResults||!0===cfg.googleSearchResultCleanup),
      scriptletEngine:gate(cfg.scriptletEngine),
      twitchAdBlock:gate(cfg.twitchAdBlock),
      twitchSteadyPlayback:gate(cfg.twitchSteadyPlayback),
      blockAutoplay:gate(cfg.blockAutoplay),
      throttleBackgroundTabs:gate(cfg.throttleBackgroundTabs),
      killPrefetch:gate(cfg.killPrefetch),
      lazyLoadMedia:gate(cfg.lazyLoadMedia),
      webglDisabled:gate(!0===cfg.webglDisabled),
      deAmp:gate(cfg.deAmp),
      clientHintProtection:gate(!1!==cfg.clientHintProtection),
      capReferrer:gate(cfg.capReferrer),
      capLeakyReferrer:gate(!1!==cfg.capLeakyReferrer),
      autoRejectConsent:gate(cfg.autoRejectConsent),
      sendPrivacySignals:gate(cfg.sendPrivacySignals),
      antiFingerprintNoise:gate(cfg.antiFingerprintNoise||cfg.antiFingerprint),
      fingerprintShield:gate(!1!==cfg.fingerprintShield),
      fingerprintProbeDetection:gate(!1!==cfg.fingerprintProbeDetection),
      blockFingerprintScripts:gate(!1!==cfg.blockFingerprintScripts),
      antiFingerprint:gate(cfg.antiFingerprint),
      blockThirdPartyCookies:gate(cfg.blockThirdPartyCookies),
      blockAllCookies:gate(cfg.blockAllCookies),
      blockFirstPartyTrackers:gate(cfg.blockFirstPartyTrackers),
      sessionShield:gate(cfg.sessionShield),
      blockTokenExfil:gate(cfg.blockTokenExfil),
      continuousTokenScan:gate(cfg.continuousTokenScan),
      detectSkimmers:gate(cfg.detectSkimmers),
      paymentCardGuard:gate(!1!==cfg.paymentCardGuard),
      trustedPaymentHostsExtra:gate(!1!==cfg.paymentCardGuard)?extraPaymentHosts:[],
      breachCheck:gate(cfg.breachCheck),
      forceHttps:gate(cfg.forceHttps),
      downloadSafeBrowsing:gate(cfg.downloadSafeBrowsing),
      abuseIpDb:gate(cfg.abuseIpDb),
      openPhish:gate(cfg.openPhish),
      phishTank:gate(cfg.phishTank),
      urlHaus:gate(cfg.urlHaus),
      whoisXml:gate(cfg.whoisXml),
      whoisXmlReputation:gate(cfg.whoisXmlReputation),
      whoisXmlThreatIntel:gate(cfg.whoisXmlThreatIntel),
      downloadReputation:gate(cfg.downloadReputation),
      clipboardGuard:gate(cfg.clipboardGuard),
      clipboardSwapDetect:gate(cfg.clipboardSwapDetect),
      keystrokePressure:gate(cfg.keystrokePressure),
      honeytokenMode:gate(cfg.honeytokenMode),
      scamLockGuard:gate(cfg.scamLockGuard),
      commandPasteGuard:gate(cfg.commandPasteGuard),
      pasteProtection:gate(cfg.pasteProtection),
      formTrapDetector:gate(cfg.formTrapDetector),
      fakeUpdateDetector:gate(cfg.fakeUpdateDetector),
      riskySiteMode:gate(!1!==cfg.riskySiteMode),
      antiClickjacking:gate(!1!==cfg.antiClickjacking),
      intranetProtection:gate(!1!==cfg.intranetProtection),
      mediaShield:gate(cfg.mediaShield),
      fullscreenGuard:gate(cfg.fullscreenGuard),
      fakeWindowGuard:gate(cfg.fakeWindowGuard),
      deviceAccessGuard:gate(!0),
      notificationAbuseGuard:gate(cfg.notificationAbuseGuard),
      capabilityGuard:gate(!0),
      logThirdPartyBeacons:gate(!0),
      backTrapGuard:gate(cfg.backTrapGuard),
      blockCameraMic:gate(cfg.blockCameraMic),
      blockScreenCapture:gate(cfg.blockScreenCapture),
      blockGeolocation:gate(!0===cfg.blockGeolocation),
      blockAutoplayMedia:gate(cfg.blockAutoplayMedia),
      blockSuspiciousWebRTC:gate(cfg.blockWebRTCLeak&&!0===cfg.blockSuspiciousWebRTC),
      showBadge:cfg.showBadge,
      showDownloadBar:cfg.showDownloadBar,
      showToasts:cfg.showToasts,
      notificationSettings:cfg.notificationSettings&&"object"==typeof cfg.notificationSettings?cfg.notificationSettings:DEFAULTS.notificationSettings,
      oneOpenPerGesture:cfg.oneOpenPerGesture,
      stripTrackingParams:cfg.stripTrackingParams,
      cleanCopyLinks:gate(!1!==cfg.cleanCopyLinks),
      unshimLinks:gate(cfg.unshimLinks),
      socialWidgetGuard:gate(cfg.socialWidgetGuard),
      blockSupercookies:gate(cfg.blockSupercookies),
      insecureLoginGuard:gate(cfg.insecureLoginGuard),
      gestureWindowMs:cfg.gestureWindowMs,
      /* Retain suppression settings even when protection is off. buildConfig must explicitly include each worker-provided
         key. */
      toastMutes:cfg.toastMutes&&"object"==typeof cfg.toastMutes?cfg.toastMutes:null,
      toastMemory:cfg.toastMemory&&"object"==typeof cfg.toastMemory?cfg.toastMemory:null
    };
    if(!masterOn){
      for(const k of Object.keys(out))"gestureWindowMs"!==k&&("customBrands"!==k?Array.isArray(out[k])?out[k]=[]:"boolean"==typeof out[k]&&(out[k]=!1):out[k]={

      });
      out.enabled=!1
    }
    return out
  }
  Object.assign(__woConfigStore,buildConfig(null)),
  __woConfigStore.__configReady=!1,
  window.__WO_CONFIG__=Object.assign({},__woConfigStore);
  /* Domain evidence for the adult gate: an adult TLD scores 3, an explicit term 4, a suggestive one 1. */
  const __woAdultHostScore=(host,reasons)=>{
    const STRONG_LONG=/(xvideos|xnxx|xhamster|hentai|camgirl|camsex|sexcam|cumshot|creampie|gangbang|deepthroat|bukkake|onlyfans|rule34|pornhub|brazzers|shemale|blowjob|handjob|cumming)/i,
    STRONG_SHORT=/(^|[-_.0-9])(milf|bdsm|nsfw|xxx|jizz|fap)([-_.0-9]|$)/i,
    STRONG_COMPOUND=/(livecam|webcamsex|camwhore|camslut|sexcams?|adultcams?|livesex|freesex|xxxcam|nudecam|sexchat|adultchat|fuckbook|shagbook|milfcam)/i,
    PORN_SUBSTR=/porn/i,
    SFW_PORN=/(food|earth|nature|space|sky|cloud|weather|city|room|interior|home|history|design|architect|car|auto|gun|book|word|data|tech|plant|animal|cabin|mountain|abandoned|machine|monster|map|retro|train|aviation|military|gaming|hardware|kitchen|garden|coffee|watch)[-_]?porn/i,
    STRONG_HOST={
      test:h=>STRONG_LONG.test(h)||STRONG_SHORT.test(h)||STRONG_COMPOUND.test(h)||PORN_SUBSTR.test(h)&&!SFW_PORN.test(h)
    },
    SOFT_HOST=/(^|[-_.])(sex|adult|nude|naked|erotic|lust|kink|babe|escort|fetish|cam|girl)(s|sex|cam|girl|videos?)?([-_.0-9]|$)/i;
    let score=0;
    /\.(xxx|porn|sex|adult|sexy|cam|tube|webcam|porno)$/i.test(host)&&(score+=3,
    reasons.push("adult TLD")),
    STRONG_HOST.test(host)?(score+=4,
    reasons.push("explicit term in domain")):SOFT_HOST.test(host)&&(score+=1,
    reasons.push("suggestive term in domain"));
    return score
  };
  /* Set while this tab has an unanswered adult card on this origin. A site that moves to another of its own pages
     behind the card arrives with a same-site referrer, which on its own reads as browsing an accepted site. */
  const __WO_ADULT_PENDING_KEY="__wo_adult_pending",
  __WO_ADULT_RESUME_KEY="__wo_adult_resume",
  __WO_ADULT_SEEN_KEY="__wo_adult_seen",
  __WO_ADULT_OK_KEY="__wo_adult_ok",
  /* The reader answered "continue" for this site in this tab. A site whose own reloads keep bringing the card
     back would otherwise ask again every few seconds, so the answer lasts as long as the tab's session. */
  __woAdultAccepted=()=>{
    try{
      return!!sessionStorage.getItem(__WO_ADULT_OK_KEY)
    }
    catch(_){
      return!1
    }

  },
  __woAdultPending=()=>{
    try{
      return!!sessionStorage.getItem(__WO_ADULT_PENDING_KEY)
    }
    catch(_){
      return!1
    }

  },
  __woAdultSetPending=on=>{
    try{
      on?sessionStorage.setItem(__WO_ADULT_PENDING_KEY,
      "1"):sessionStorage.removeItem(__WO_ADULT_PENDING_KEY)
    }
    catch(_){

    }

  },
  /* One-shot, read once at document_start: this load is the reload the reader asked for by continuing past
     the card, so it is theirs and the gate stands aside. */
  __woAdultResumed=(()=>{
    try{
      const on=!!sessionStorage.getItem(__WO_ADULT_RESUME_KEY);
      return on&&sessionStorage.removeItem(__WO_ADULT_RESUME_KEY),
      on
    }
    catch(_){
      return!1
    }

  })();
  /* Explicit on its domain alone, before any of the page has been seen. */
  const __woAdultHost=hostname=>{
    const host=String(hostname||"").replace(/^www\./,"").toLowerCase();
    return!!host&&(ADULT_DOMAINS.some(d=>host===d||host.endsWith("."+d))||__woAdultHostScore(host,[])>=4)
  },
  /* The reader did not come from the same site after accepting it. A site reloading itself hands its own
     address in as the referrer, which is why a rapid reload does not count as having accepted anything. */
  __woAdultVeilWanted=(hostname,referrer,pending,rapidReload)=>{
    const host=String(hostname||"").replace(/^www\./,"").toLowerCase();
    let ref="";
    try{
      ref=referrer?new URL(referrer).hostname.replace(/^www\./,"").toLowerCase():""
    }
    catch(_){

    }
    const sameSite=!!ref&&(ref===host||host.endsWith("."+ref)||ref.endsWith("."+host));
    return __woAdultHost(hostname)&&(!sameSite||!!pending||!!rapidReload)
  };
  /* Settings reach the page asynchronously, after an explicit site can already paint. Hide the page from
     document_start until the adult gate decides; its own blocker then covers the page, or the page shows. */
  const __woAdultVeil=(()=>{
    let el=null,
    timer=0,
    stopped=!1,
    stopping=!1,
    timedOut=!1;
    const isReload=()=>{
      try{
        const nav=performance&&performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];
        return!!nav&&"reload"===nav.type
      }
      catch(_){
        return!1
      }

    },
    /* This adult page loading again within seconds of the last one: a loop the reader cannot answer over. */
    rapid=(()=>{
      try{
        if(!__woAdultHost(location.hostname))return!1;
        const prev=Number(sessionStorage.getItem(__WO_ADULT_SEEN_KEY)||0),
        now=Date.now();
        return sessionStorage.setItem(__WO_ADULT_SEEN_KEY,
        String(now)),
        isReload()&&prev>0&&now-prev<3000
      }
      catch(_){
        return!1
      }

    })(),
    /* Let Chromium paint a real body before interrupting its parser; otherwise even the warning stays blank. */
    stopLoad=()=>{
      if(stopped||stopping)return;
      stopping=!0;
      let observer=null;
      const afterBody=()=>{
        observer&&observer.disconnect();
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          stopping=!1;
          if(timedOut||__woAdultAccepted()||__woConfigStore.__configReady&&(__woConfigStore.enabled===!1||__woConfigStore.gateAdultSites===!1))return;
          try{window.stop();stopped=!0}catch(_){}
        }))
      };
      if(document.body)afterBody();
      else if(document.documentElement){
        observer=__woObserver(()=>{if(document.body)afterBody()}),
        observer.observe(document.documentElement,{childList:!0})
      }
      else stopping=!1
    },
    release=()=>{
      timer&&(clearTimeout(timer),
      timer=0);
      if(el){
        try{
          el.remove()
        }
        catch(_){

        }
        el=null
      }

    };
    try{
      if(!__woAdultResumed&&!__woAdultAccepted()&&__woAdultVeilWanted(location.hostname,document.referrer,__woAdultPending(),rapid)&&document.documentElement){
        el=document.createElement("style"),
        el.textContent="html{background:#0a0a0f!important}html>:not(head):not(#rg-adult-gate){opacity:0!important;pointer-events:none!important}",
        document.documentElement.appendChild(el),
        /* Nothing arrived to decide with. Fail open: start the page the veil stopped, without veiling it again. */
        timer=setTimeout(()=>{
          timedOut=!0;
          if(stopped){
            try{
              sessionStorage.setItem(__WO_ADULT_RESUME_KEY,
              "1")
            }
            catch(_){

            }
            release();
            try{
              location.reload()
            }
            catch(_){

            }
            return
          }
          release()
        },
        5000),
        /* A reload of a site the reader has not accepted is the site reloading itself. Stopping it before its
           scripts parse ends a reload loop in one load and gives the card time to arrive and be read. */
        isReload()&&stopLoad()
      }

    }
    catch(_){

    }
    return{
      release:release,
      stopLoad:stopLoad,
      stopped:()=>stopped,
      rapid:()=>rapid
    }

  })();
  let __woToken=null;
  /* SEC-01: the routing nonce is public. The bridge hands off the private HMAC key once at document_start.
     Authenticate config, verdicts, replies, frame relays and disposal with a sequence and payload;
     sign installed/challenge replies too. Page-visible bus traffic alone carries no authority. */
  let __woKey=null,
  __woLastSeq=0;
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

  function __woVerify(kind,payload,m){
    if(null===__woKey||!m)return!1;
    const seq=Number(m.seq);
    if(!Number.isInteger(seq)||seq<=__woLastSeq)return!1;
    if(!__woAuth.same(m.mac,__woAuth.hmac(__woKey,seq+"\n"+kind+"\n"+String(payload))))return!1;
    return __woLastSeq=seq,!0
  }
  /* Engine-only lists have their own MAC bound to the config sequence. A list from an
     earlier message fails verification; an invalid part is dropped without the config. */
  function __woConfigWithLists(m){
    const out=Object.assign({},m.overrides),
    lists=m.lists;
    if(null===__woKey||!lists||"object"!=typeof lists||Number(m.seq)!==__woLastSeq)return out;
    if(!__woAuth.same(m.listsMac,__woAuth.hmac(__woKey,__woLastSeq+"\nconfig-lists\n"+JSON.stringify(lists))))return out;
    ["grabberDomainsExtra","adultDomainsExtra","trustedPaymentHostsExtra"].forEach(k=>{
      Array.isArray(lists[k])&&(out[k]=lists[k])
    });
    return out
  }
  const __woEventQueue=[],
  __woRequestQueue=[],
  __woPendingRequests=new Map;
  /* Every event this engine sends is signed (bridge.js eventSigned explains why): the token that
     routes it is public, so the signature is what makes it a finding. "installed" keeps its own. */
  let __woEventSeq=0,
  __woNoticeSeq=0;
  function __woSignedDetail(detail){
    const d=Object.assign({
      token:__woToken
    },
    detail);
    if(null===__woKey)return d;
    if("installed"===d.type)return d.mac=__woAuth.hmac(__woKey,"installed\n"+__woToken),d;
    __woEventSeq+=1;
    d.src="engine";
    d.eseq=__woEventSeq;
    d.emac=__woAuth.hmac(__woKey,__woAuth.eventText("engine",__woEventSeq,String(d.type||""),d.detail));
    return d
  }
  /* A report to the bridge that is not an event (media went live or idle; the reload-loop panel):
     signed over its own number, shared by both, and what it says. */
  function __woSignedNotice(message,extra){
    const kind=message.kind;
    delete message.kind;
    if(null===__woKey)return message;
    __woNoticeSeq+=1;
    message.seq=__woNoticeSeq;
    message.mac=__woAuth.hmac(__woKey,kind+"\n"+__woNoticeSeq+"\n"+String(extra||""));
    return message
  }
  /* SEC-14: sign mute and shown reports; the public token alone must not suppress security notices. */
  let __woRequestSeq=0;
  function __woSignedRequest(message){
    const m=Object.assign({},message);
    if(null===__woKey)return m;
    __woRequestSeq+=1;
    m.rseq=__woRequestSeq;
    m.rmac=__woAuth.hmac(__woKey,"bg-request\n"+__woRequestSeq+"\n"+__woAuth.canon(message,0));
    return m
  }
  /* Cache authentication by Event identity, not detail: cross-world detail is copied for each listener.
     All listeners must accept the same signed event without spending its sequence twice.
     Capture WeakMap methods and Reflect.apply before page code can replace them. */
  const __woEventLast=Object.create(null),
  __woEventAccepted=new WeakMap,
  __woWeakGet=WeakMap.prototype.get,
  __woWeakSet=WeakMap.prototype.set,
  __woWeakDelete=WeakMap.prototype.delete,
  __woMicrotask="function"==typeof queueMicrotask?queueMicrotask:null,
  __woApply=Reflect.apply;
  /* Expire event authentication after this synchronous dispatch. Re-dispatch must face the advanced sequence number; queue
     cleanup before page listeners can queue work. */
  woOn(window,"wo-event",e=>{
    if(!__woMicrotask||!e||"object"!=typeof e)return;
    try{__woApply(__woMicrotask,void 0,[()=>{try{__woApply(__woWeakDelete,__woEventAccepted,[e])}catch(_){}}])}catch(_){}
  },!0);
  function __woEventTrusted(d,ev){
    try{
      if(!d||"object"!=typeof d||null===__woKey)return!1;
      const src=String(d.src||""),
      seq=Number(d.eseq),
      seen=ev&&"object"==typeof ev?ev:d;
      if(!/^(?:engine|hardener|miner|bridge|deferred)$/.test(src)||!Number.isInteger(seq))return!1;
      /* Later listeners of the same event compare the signed text instead of hashing it again. */
      const text=__woAuth.eventText(src,seq,String(d.type||""),d.detail),held=src+":"+seq+"|"+text;
      if(__woApply(__woWeakGet,__woEventAccepted,[seen])===held)return!0;
      if(!__woAuth.same(d.emac,__woAuth.hmac(__woKey,text)))return!1;
      if(seq<=(__woEventLast[src]||0))return!1;
      __woEventLast[src]=seq;
      __woApply(__woWeakSet,__woEventAccepted,[seen,held]);
      return!0
    }catch(_){
      return!1
    }
  }
  let __woBadgeThemeDark=!1,__woBadgeThemeReady=!1,__woBadgeThemeChanged=()=>{};
  woOn(document,"wo-badge-activity",event=>{
    const d=event&&event.detail,detail=d&&d.detail;
    if(!d||d.type!=="badge_theme"||d.src!=="bridge"||!detail||typeof detail.dark!=="boolean"||!__woEventTrusted(d,event))return;
    __woBadgeThemeDark=detail.dark,__woBadgeThemeReady=!0,__woBadgeThemeChanged()
  });
  let __woToastReady=!1;
  const __woToastPending=[];
  /* Worker notices can arrive before the full config starts the toast UI. */
  woOn(document,"wo-event",e=>{
    if(__woToastReady)return;
    const d=e&&e.detail;
    if(!d||d.src!=="bridge"||!/^(?:blocked_|detected_|warned_)/.test(String(d.type||""))||!__woEventTrusted(d,e))return;
    __woToastPending.push({type:String(d.type),detail:d.detail&&"object"==typeof d.detail?{...d.detail}:d.detail});
    if(__woToastPending.length>32)__woToastPending.shift()
  });
  function __woEmit(detail){
    if(detail&&/_(?:active|on)$/.test(String(detail.type||""))&&"risky_site_mode_active"!==detail.type)return;
    if(!__woToastReady&&detail&&/^(?:blocked_|detected_|warned_)/.test(String(detail.type||""))){
      __woToastPending.push({type:String(detail.type),detail:detail.detail&&"object"==typeof detail.detail?{...detail.detail}:detail.detail});
      if(__woToastPending.length>32)__woToastPending.shift()
    }
    if(null!==__woToken)try{
      document.dispatchEvent(new CustomEvent("wo-event",
      {
        detail:__woSignedDetail(detail)
      }))
    }
    catch(_){

    }
    else __woEventQueue.push(detail)
  }
  function __woDispatchRequest(entry){
    if(null===__woToken)return void __woRequestQueue.push(entry);
    const timeout=setTimeout(()=>{
      const pending=__woPendingRequests.get(entry.id);
      if(pending){
        __woPendingRequests.delete(entry.id);
        try{
          pending.callback({
            ok:!1,
            error:"Timed out waiting for WardenOne bridge."
          })
        }
        catch(_){

        }

      }

    },
    entry.timeoutMs||6e3);
    __woPendingRequests.set(entry.id,
    {
      callback:entry.callback,
      timeout:timeout
    });
    try{
      document.dispatchEvent(new CustomEvent("wo-background-message",
      {
        detail:{
          token:__woToken,
          id:entry.id,
          message:entry.message
        }

      }))
    }
    catch(_){
      clearTimeout(timeout),
      __woPendingRequests.delete(entry.id);
      try{
        entry.callback({
          ok:!1,
          error:"Could not reach WardenOne bridge."
        })
      }
      catch(_){

      }

    }

  }
  function __woBackgroundRequest(message,
  callback,
  timeoutMs){
    __woDispatchRequest({
      id:"rg-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2),
      message:message,
      callback:"function"==typeof callback?callback:()=>{

      },
      timeoutMs:timeoutMs
    })
  }
  woOn(window,"message",
  e=>{
    if(e.source!==window)return;
    const m=__woMessageData(e);
    if(!m||"wardenone-bg-response"!==m.source||m.token!==__woToken)return;
    if(!__woVerify("bg-response",String(m.id||"")+"\n"+JSON.stringify(m.result),m))return;
    const pending=__woPendingRequests.get(String(m.id||""));
    if(pending){
      __woPendingRequests.delete(String(m.id||"")),
      clearTimeout(pending.timeout);
      try{
        pending.callback(m.result||{
          ok:!1,
          error:"No response from WardenOne."
        })
      }
      catch(_){

      }

    }

  });
  /* SEC-06: only the authenticated bridge fills this child-frame clipboard-warning slot. A page-generated wake event cannot
     supply warning details. */
  let __woFrameClickfix=null;
  woOn(document,"wo-key",
  e=>{
    const d=e&&e.detail;
    if(null!==__woKey||!d||"string"!=typeof d.token||!d.token||"string"!=typeof d.key||!/^[0-9a-f]{64}$/i.test(d.key)||__woAuth.pageCouldHaveRun(document))return;
    __woToken=d.token,
    __woKey=__woAuth.key(d.key);
    for(;
    __woEventQueue.length;
    ){
      const q=__woEventQueue.shift();
      try{
        document.dispatchEvent(new CustomEvent("wo-event",
        {
          detail:__woSignedDetail(q)
        }))
      }
      catch(_){

      }

    }
    for(;
    __woRequestQueue.length;
    )__woDispatchRequest(__woRequestQueue.shift())
  });
  /* SEC-03: answer liveness challenges synchronously with the private key. Disposing the engine aborts this listener. */
  woOn(document,"wo-ping",
  e=>{
    const nonce=String(e&&e.detail&&e.detail.nonce||"");
    if(!nonce||null===__woKey)return;
    try{
      document.dispatchEvent(new CustomEvent("wo-event",
      {
        detail:{
          token:__woToken,
          type:"pong",
          nonce:nonce,
          mac:__woAuth.hmac(__woKey,"pong\n"+nonce)
        }

      }))
    }
    catch(_){

    }

  });
  woOn(window,"message",
  e=>{
    if(e.source!==window)return;
    const m=__woMessageData(e);
    if(m&&"object"==typeof m){
      if("wardenone"===m.source&&"dispose"===m.kind){
        if(null===__woToken||m.token!==__woToken||!__woVerify("dispose","",m))return;
        return void __woTeardown()
      }
      if("wardenone"===m.source&&"frame-clickfix"===m.kind){
        if(null===__woToken||m.token!==__woToken||!__woVerify("frame-clickfix",JSON.stringify(m.detail),m))return;
        const d=m.detail&&"object"==typeof m.detail?m.detail:{};
        __woFrameClickfix={
          sample:String(d.sample||"").slice(0,
          180),
          frameHost:String(d.frameHost||"").slice(0,
          120)
        };
        try{
          document.dispatchEvent(new CustomEvent("wo-frame-clickfix"))
        }
        catch(_){

        }
        return
      }
      if("wardenone"===m.source&&"config"===m.kind&&m.overrides){
        if(null===__woKey)return;
        const verified=__woAuth.config(m,__woKey,__woLastSeq);
        if(m.token!==__woToken||!verified)return void __woEmit({
          type:"blocked_config_spoof"
        });
        __woLastSeq=verified.seq;
        (overrides=>{
          const prev=__woConfigStore,
          next=buildConfig(overrides);
          Object.assign(prev,
          next),
          prev.__configReady=!0,
          window.__WO_CONFIG__=Object.assign({},prev);
          try{
            document.dispatchEvent(new CustomEvent("wo-config-change",
            {
              detail:{
                config:prev
              }

            }))
          }
          catch(_){

          }

        })(__woConfigWithLists(Object.assign({},m,{overrides:verified.overrides})))
      }

    }
  });
  /* Cross-world injection order is unspecified. Retry the key handoff after listeners exist; the bridge serves it only
     during document_start. */
  try{
    document.dispatchEvent(new CustomEvent("wo-bridge-replay"))
  }
  catch(_){

  }
  /* notification ask observer: record notification and push requests from document_start so early prompts count.
     permission-chain.js owns reporting; these wrappers pass through. */
  let __woNotifAsked=!1,
  __woNotifAskHook=null,
  __woNotifAskRefuse=null;
  const __woNoteNotifAsk=()=>{
    __woNotifAsked=!0;
    try{
      "function"==typeof __woNotifAskHook&&__woNotifAskHook()
    }
    catch(_){

    }

  };
  try{
    const N=window.Notification,
    realAsk=N&&N.requestPermission;
    if("function"==typeof realAsk&&!realAsk.__woNotifAsk){
      const askWrapped=function(){
        /* A page that says notifications prove you are human gets the answer Block would give, and no prompt.
           Decided before the ask is noted, so the refusal is the one note this request leaves. */
        let refuse=!1;
        try{refuse="function"==typeof __woNotifAskRefuse&&!0===__woNotifAskRefuse()}catch(_){ }
        __woNoteNotifAsk();
        if(refuse){
          const done=arguments[0];
          if("function"==typeof done)setTimeout(()=>{try{done("denied")}catch(_){ }},0);
          return Promise.resolve("denied")
        }
        return realAsk.apply(this,
        arguments)
      };
      askWrapped.__woNotifAsk=!0,
      N.requestPermission=askWrapped
    }
  }
  catch(_){

  }
  try{
    const pushProto=window.PushManager&&PushManager.prototype,
    realSubscribe=pushProto&&pushProto.subscribe;
    if("function"==typeof realSubscribe&&!realSubscribe.__woNotifAsk){
      const subscribeWrapped=function(){
        __woNoteNotifAsk();
        return realSubscribe.apply(this,
        arguments)
      };
      subscribeWrapped.__woNotifAsk=!0,
      pushProto.subscribe=subscribeWrapped
    }
  }
  catch(_){

  }
  /* end notification ask observer */
  let __woRuntimeStarted=!1;
    /* FINGERPRINT-NOISE-BEGIN
       Everything between this marker and FINGERPRINT-NOISE-END is copied verbatim into
       fingerprint-realm.js by tools/build-content.js. It must stay self-contained: bare
       globals only (they resolve to whichever realm runs it), no engine helpers, no WO, no
       log. `inherited` is the realm record of a same-origin parent, or null. */
    function __woFingerprintNoise(inherited,level,control){
      /* "standard" is the default shield; "max" adds the stronger, riskier changes. A child realm follows its parent. */
      const __woLevel=(level||inherited&&inherited.level)==="standard"?"standard":"max";
      /* Only the engine passes `control`, for the standard shield it arms before settings arrive. With `live` false
         every wrapper answers natively, and `restore` puts the original descriptors back. */
      const __woCtl=control&&"object"==typeof control?control:null,
      __woLive=()=>!__woCtl||!1!==__woCtl.live,
      __woUndo=[],
      keep=(obj,key)=>{try{const d=Object.getOwnPropertyDescriptor(obj,key);d&&__woUndo.push([obj,key,d])}catch(_){}};
      const woSeed=()=>{
        try{
          const a=new Uint32Array(2);
          return crypto.getRandomValues(a),
          (a[0]^2654435761*a[1])>>>0
        }
        catch{
          return 4294967296*Math.random()>>>0
        }

      };
      let _s=woSeed();
      /* Only the shared seed is published. Keep _sk private: known text and geometry inputs would otherwise let pages
         subtract their noise. */
      const _sc=inherited&&"object"==typeof inherited&&Number.isInteger(inherited.seed)&&inherited.seed>=0&&inherited.seed<=4294967295?inherited.seed>>>0:woSeed();
      const __woCloak=new WeakMap;
      try{const _oFTS=Function.prototype.toString,_cFTS={toString(){const n=__woCloak.get(this);return void 0!==n?"function "+n+"() { [native code] }":_oFTS.call(this)}}.toString;__woCloak.set(_cFTS,"toString"),Function.prototype.toString=_cFTS}catch(_){}
      const _sk=_s>>>0,
      rnd=()=>(_s=1664525*_s+1013904223>>>0,
      _s/4294967296),
      tinyNoise=(scale=0.01)=>(rnd()-.5)*scale,
      mixSeed=str=>{let h=(_sk^2166136261)>>>0;str=String(str);for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619)>>>0;return h>>>0},
      /* The site seed keeps the page's WebGL and WebGPU answers stable across frames and reloads. Core count and
         memory are rounded to common buckets below; workers still show the real values, a known gap. */
      woSiteKey=()=>{
        try{
          let host="";
          try{const a=location.ancestorOrigins;if(a&&a.length){const m=/^[a-z][a-z0-9+.-]*:\/\/([^/:?#]+)/i.exec(String(a[a.length-1]||""));if(m)host=m[1]}}catch(_){}
          if(!host)try{host=String(location.hostname||"")}catch(_){}
          if(!host)try{const m=/^[a-z][a-z0-9+.-]*:\/\/([^/:?#]+)/i.exec(String(location.origin||""));if(m)host=m[1]}catch(_){}
          host=host.toLowerCase().replace(/\.$/,"");
          /* An address is a whole site of its own (127.0.0.1, [::1]); labels mean nothing there. */
          if(/^\[|^\d+(?:\.\d+){3}$/.test(host))return host;
          const p=host.split(".");
          if(p.length<=2)return host;
          return"function"==typeof siteIdentity?siteIdentity(host):host
        }
        catch(_){
          return""
        }
      },
      _st=(()=>{let h=2166136261>>>0;const s="wo-site:"+woSiteKey();for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h>>>0})(),
      mixSite=str=>{let h=(_st^2166136261)>>>0;str=String(str);for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619)>>>0;return h>>>0},
      makeRnd=seed=>{let s=(seed>>>0)||1;return()=>(s=1664525*s+1013904223>>>0,s/4294967296)},
      seededTiny=(key,scale=0.01)=>(makeRnd(mixSeed(key))()-.5)*scale,
      cloak=(fn,name)=>{try{__woCloak.set(fn,name)}catch(_){}return fn};
      /* Read-back noise, at both levels. About one in eight pixels along edges and text has one color channel's low bit
         flipped, at places drawn from this page load and site, so a picture reads the same for the whole page but never
         the same twice across sites or visits. A color moves by one step at most and reading it again cannot drift. */
      try{
        const __woLoad=(_sc^_st)>>>0,
        TAP=Object.getPrototypeOf(Uint8Array.prototype),
        taTag=Object.getOwnPropertyDescriptor(TAP,Symbol.toStringTag).get,
        taLen=Object.getOwnPropertyDescriptor(TAP,"length").get,
        /* Native getters read the internal slots, so arrays made in another frame of the page are recognized and a
           shadowed length is ignored. Only the w by h pixels at `off` are touched, and only where a pixel differs from
           the one beside it: flat color stays exact, so exported pictures compress as before. */
        flipPixels=(data,w,h,off)=>{
          if(!__woLive())return;
          off=off>>>0;
          const len=taLen.call(data),px=Math.min(len>off?len-off:0,w*h*4)>>>2,cols=Math.max(1,w>>>0);
          if(!px||w*h>4194304)return;
          const r=makeRnd((__woLoad^Math.imul(w*65599+h,2246822519))>>>0),
          same=(i,j)=>data[i]===data[j]&&data[i+1]===data[j+1]&&data[i+2]===data[j+2]&&data[i+3]===data[j+3];
          for(let p=r()*8|0;p<px;p+=4+(r()*8|0)){
            const i=off+(p<<2),x=p%cols;
            0===data[i+3]||(0===x||same(i,i-4))&&(x===cols-1||p+1>=px||same(i,i+4))||(data[i+(r()*3|0)]^=1)
          }
        },
        C2D=window.CanvasRenderingContext2D&&CanvasRenderingContext2D.prototype,
        gid=C2D&&C2D.getImageData,
        pid=C2D&&C2D.putImageData,
        dri=C2D&&C2D.drawImage,
        HC=window.HTMLCanvasElement&&HTMLCanvasElement.prototype,
        tdu=HC&&HC.toDataURL,
        tbl=HC&&HC.toBlob,
        gctx=HC&&HC.getContext,
        mkEl=window.Document&&Document.prototype.createElement,
        noisedCopy=canvas=>{
          if(!__woLive())return null;
          const w=canvas.width,h=canvas.height;
          if(!w||!h||w*h>4194304||!gid||!pid||!dri||!gctx||!mkEl)return null;
          const copy=mkEl.call(document,"canvas");
          copy.width=w;
          copy.height=h;
          const cx=gctx.call(copy,"2d");
          dri.call(cx,canvas,0,0);
          const img=gid.call(cx,0,0,w,h);
          flipPixels(img.data,w,h);
          pid.call(cx,img,0,0);
          return copy
        };
        gid&&(keep(C2D,"getImageData"),C2D.getImageData=cloak({getImageData(sx,sy,sw,sh){const img=gid.apply(this,arguments);try{flipPixels(img.data,img.width,img.height)}catch(_){}return img}}.getImageData,"getImageData"));
        tdu&&(keep(HC,"toDataURL"),HC.toDataURL=cloak({toDataURL(){let c=null;try{c=noisedCopy(this)}catch(_){}return tdu.apply(c||this,arguments)}}.toDataURL,"toDataURL"));
        tbl&&(keep(HC,"toBlob"),HC.toBlob=cloak({toBlob(callback){let c=null;try{c=noisedCopy(this)}catch(_){}return tbl.apply(c||this,arguments)}}.toBlob,"toBlob"));
        const OC=window.OffscreenCanvasRenderingContext2D&&OffscreenCanvasRenderingContext2D.prototype,
        ogid=OC&&OC.getImageData;
        ogid&&(keep(OC,"getImageData"),OC.getImageData=cloak({getImageData(sx,sy,sw,sh){const img=ogid.apply(this,arguments);try{flipPixels(img.data,img.width,img.height)}catch(_){}return img}}.getImageData,"getImageData"));
        /* WebGL read-back only at the stronger level: 3D apps pick objects by reading back exact colors. */
        const patchRead=proto=>{
          const rp=proto&&proto.readPixels;
          if(!rp)return;
          proto.readPixels=cloak({readPixels(x,y,width,height,format,type,pixels){const r=rp.apply(this,arguments);try{const out=arguments[6],tag=null!==out&&"object"==typeof out?taTag.call(out):void 0,off=arguments.length>7&&"number"==typeof arguments[7]?arguments[7]:0;("Uint8Array"===tag||"Uint8ClampedArray"===tag)&&6408===format&&5121===type&&"number"==typeof width&&"number"==typeof height&&width>0&&height>0&&flipPixels(out,width,height,off)}catch(_){}return r}}.readPixels,"readPixels")
        };
        "max"===__woLevel&&(window.WebGLRenderingContext&&patchRead(WebGLRenderingContext.prototype),window.WebGL2RenderingContext&&patchRead(WebGL2RenderingContext.prototype));
        /* Rendered audio only. Buffers a page decodes or plays keep their samples. */
        const AB=window.AudioBuffer&&AudioBuffer.prototype,
        gcd=AB&&AB.getChannelData,
        cfc=AB&&AB.copyFromChannel,
        OAC=window.OfflineAudioContext&&OfflineAudioContext.prototype,
        srn=OAC&&OAC.startRendering,
        ael=window.EventTarget&&EventTarget.prototype.addEventListener,
        rendered=new WeakSet,
        shaken=new WeakMap,
        shake=(buf,ch,arr)=>{
          if(!__woLive())return;
          let seen=shaken.get(buf);
          seen||(seen=new Set,shaken.set(buf,seen));
          if(seen.has(ch)||arr.length>4194304)return;
          seen.add(ch);
          const r=makeRnd((__woLoad^Math.imul(ch+1,2654435761)^arr.length)>>>0);
          for(let i=0;i<arr.length;i++)arr[i]+=(r()-.5)*4e-7
        };
        srn&&(keep(OAC,"startRendering"),OAC.startRendering=cloak({startRendering(){try{ael&&ael.call(this,"complete",e=>{try{e&&e.renderedBuffer&&rendered.add(e.renderedBuffer)}catch(_){}})}catch(_){}const p=srn.apply(this,arguments);return p&&"function"==typeof p.then?p.then(b=>(b&&rendered.add(b),b)):p}}.startRendering,"startRendering"));
        gcd&&(keep(AB,"getChannelData"),AB.getChannelData=cloak({getChannelData(channel){const arr=gcd.apply(this,arguments);try{rendered.has(this)&&shake(this,channel>>>0,arr)}catch(_){}return arr}}.getChannelData,"getChannelData"));
        cfc&&gcd&&(keep(AB,"copyFromChannel"),AB.copyFromChannel=cloak({copyFromChannel(destination,channelNumber){try{rendered.has(this)&&shake(this,channelNumber>>>0,gcd.call(this,channelNumber>>>0))}catch(_){}return cfc.apply(this,arguments)}}.copyFromChannel,"copyFromChannel"));
        /* Core count and memory in a few common buckets, as other privacy browsers report them. */
        const defStd=(obj,name,val)=>{
          const native=Object.getOwnPropertyDescriptor(obj,name);
          if(!native||!native.get)return;
          const getter=Object.getOwnPropertyDescriptor({get [name](){return __woLive()?"function"==typeof val?val():val:native.get.call(this)}},name).get;
          keep(obj,name);
          Object.defineProperty(obj,name,{get:cloak(getter,"get "+name),configurable:native.configurable,enumerable:native.enumerable})
        },
        NP=window.Navigator&&Navigator.prototype,
        /* YouTube playback needs the browser's own system values. */
        nativeYouTubeSystem=typeof location!=="undefined"&&/^(?:www\.)?youtube\.com$/i.test(location.hostname);
        if(NP&&!nativeYouTubeSystem){
          const hcd=Object.getOwnPropertyDescriptor(NP,"hardwareConcurrency"),
          dmd=Object.getOwnPropertyDescriptor(NP,"deviceMemory"),
          realHc=hcd&&hcd.get?Number(hcd.get.call(navigator)):0,
          realDm=dmd&&dmd.get?Number(dmd.get.call(navigator)):0;
          realHc&&defStd(NP,"hardwareConcurrency","max"===__woLevel?4:realHc>=8?8:4);
          realDm&&defStd(NP,"deviceMemory","max"===__woLevel?4:realDm>=8?8:4)
        }
        /* The work area is reported as the whole screen. The stronger level rounds the screen itself further down. */
        if("standard"===__woLevel&&window.Screen&&!nativeYouTubeSystem){
          const SP=Screen.prototype,
          wd=Object.getOwnPropertyDescriptor(SP,"width"),
          hd=Object.getOwnPropertyDescriptor(SP,"height");
          wd&&wd.get&&hd&&hd.get&&(defStd(SP,"availWidth",()=>wd.get.call(screen)),defStd(SP,"availHeight",()=>hd.get.call(screen)),defStd(SP,"availTop",0),defStd(SP,"availLeft",0))
        }
      }
      catch(_){

      }
      if("standard"===__woLevel){
        __woCtl&&(__woCtl.restore=()=>{
          __woCtl.live=!1;
          for(let i=__woUndo.length-1;i>=0;i--)try{Object.defineProperty(__woUndo[i][0],__woUndo[i][1],__woUndo[i][2])}catch(_){}
        });
        return Object.freeze({
          v:1,
          noise:!0,
          seed:_sc,
          level:"standard"
        })
      }
      try{
        const patchMeasureText=proto=>{
          if(!proto||!proto.measureText)return;
          const orig=proto.measureText,font=Object.getOwnPropertyDescriptor(proto,"font")?.get;
          proto.measureText={measureText(text){
            const args=arguments;
            let converted=text;
            if(text!==null&&("object"===typeof text||"function"===typeof text)){
              const originalText=text;
              args[0]={toString(){return converted=String(originalText)}}
            }
            const metrics=orig.apply(this,
            args);
            try{
              const n=seededTiny(((font?font.call(this):this.font)||"")+"|"+String(converted),.02);
              return new Proxy(metrics,
              {
                get(target,
                prop){
                  const v=target[prop];
                  return prop==="width"?v===0?0:Math.max(0,v+n):"number"==typeof v&&/^(actualBoundingBox|fontBoundingBox|emHeight|hangingBaseline|alphabeticBaseline|ideographicBaseline)/.test(String(prop))?v+n:v
                }

              })
            }
            catch(_){
              return metrics
            }

          }}.measureText

        };
        patchMeasureText(window.CanvasRenderingContext2D&&CanvasRenderingContext2D.prototype),
        window.OffscreenCanvasRenderingContext2D&&patchMeasureText(OffscreenCanvasRenderingContext2D.prototype)
      }
      catch(_){

      }
      try{
        /* Seed once from geometry and draw four values without string allocations on this hot DOM read.
           Keep results deterministic for a geometry within the session. */
        const rectSeed=(a,b,c,d)=>{
          let h=(_sk^2166136261)>>>0;
          h=Math.imul(h^(0|a*8192),
          16777619)>>>0,
          h=Math.imul(h^(0|b*8192),
          16777619)>>>0,
          h=Math.imul(h^(0|c*8192),
          16777619)>>>0,
          h=Math.imul(h^(0|d*8192),
          16777619)>>>0;
          return h>>>0
        },
        wrapRect=r=>{
          try{
            if(!r)return r;
            const X=r.x||r.left||0,
            Y=r.y||r.top||0,
            W=r.width||0,
            H=r.height||0,
            draw=makeRnd(rectSeed(X,
            Y,
            W,
            H));
            return new DOMRect(X+(draw()-.5)*.04,
            Y+(draw()-.5)*.04,
            Math.max(0,
            W+(draw()-.5)*.03),
            Math.max(0,
            H+(draw()-.5)*.03))
          }
          catch(_){
            return r
          }

        },
        patchRectProto=proto=>{
          if(!proto)return;
          if(proto.getBoundingClientRect){
            const origBox=proto.getBoundingClientRect;
            proto.getBoundingClientRect={getBoundingClientRect(){
              return wrapRect(origBox.apply(this,
              arguments))
            }}.getBoundingClientRect

          }
          if(proto.getClientRects){
            const original=proto.getClientRects;
            proto.getClientRects={getClientRects(){
              const list=original.apply(this,arguments);
              let firstValue,firstRect,cache,item,proxy;
              const rect=value=>{
                if(!value||"object"!==typeof value)return value;
                if(value===firstValue)return firstRect;
                if(!firstValue){firstValue=value;firstRect=wrapRect(value);return firstRect}
                if(!cache)cache=new WeakMap([[firstValue,firstRect]]);
                if(!cache.has(value))cache.set(value,wrapRect(value));
                return cache.get(value)
              };
              proxy=new Proxy(list,{get(t,k){
                if(k==="item"&&"function"===typeof t.item){
                  if(!item)item=cloak({item(index){return rect(list.item.apply(this===proxy?list:this,arguments))}}.item,"item");
                  return item
                }
                const value=Reflect.get(t,k,t);
                return"string"===typeof k&&/^(0|[1-9][0-9]*)$/.test(k)?rect(value):value
              }});
              return proxy
            }}.getClientRects
          }

        };
        patchRectProto(window.Element&&Element.prototype),
        window.Range&&patchRectProto(Range.prototype)
      }
      catch(_){

      }
      try{
        const patchSvgText=proto=>{
          if(!proto)return;
          ["getComputedTextLength",
          "getSubStringLength"].forEach(name=>{
            const orig=proto[name];
            if(orig){
              const method={ [name](...args){
                const v=orig.apply(this,args);
                return"number"==typeof v&&v!==0?Math.max(0,v+seededTiny((this.textContent||"")+name,.02)):v
              }}[name];
              Object.defineProperty(method,"length",{value:orig.length,configurable:!0});
              proto[name]=cloak(method,name)
            }
          })
        };
        window.SVGTextContentElement&&patchSvgText(SVGTextContentElement.prototype)
      }
      catch(_){

      }
      /* Use a site-stable graphics identity on Windows; keep native graphics on other platforms. */
      const woPick=(arr,key)=>arr[Math.floor(makeRnd(mixSite(key))()*arr.length)%arr.length];
      const woPlatform=String(navigator.platform||""),
      woUaPlatform=String(navigator.userAgentData&&navigator.userAgentData.platform||""),
      woWindows=/^Win/i.test(woPlatform)&&(!woUaPlatform||/^Windows$/i.test(woUaPlatform)),
      woGpu=woWindows?woPick([
        {v:"Google Inc. (Intel)",r:"ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)",g:{vendor:"intel",architecture:"gen-9"}},
        {v:"Google Inc. (Intel)",r:"ANGLE (Intel, Intel(R) HD Graphics 630 (0x0000591B) Direct3D11 vs_5_0 ps_5_0, D3D11)",g:{vendor:"intel",architecture:"gen-9"}},
        {v:"Google Inc. (NVIDIA)",r:"ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)",g:{vendor:"nvidia",architecture:"turing"}},
        {v:"Google Inc. (NVIDIA)",r:"ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)",g:{vendor:"nvidia",architecture:"ampere"}},
        {v:"Google Inc. (AMD)",r:"ANGLE (AMD, AMD Radeon RX 580 Direct3D11 vs_5_0 ps_5_0, D3D11)",g:{vendor:"amd",architecture:"gcn-4"}}
      ],"gpu"):null;
      const patchGL=proto=>{
        if(!woGpu||!proto||!proto.getParameter)return;
        const orig=proto.getParameter,canvas=Object.getOwnPropertyDescriptor(proto,"canvas")?.get,
        validate=receiver=>{if(canvas)canvas.call(receiver);else orig.call(receiver,7938)};
        proto.getParameter={getParameter(p){
          if(!arguments.length)return orig.apply(this,arguments);
          let enumValue=p;
          if(p!==null&&("object"===typeof p||"function"===typeof p)){
            validate(this);
            enumValue=(+p)>>>0
          }
          const value=orig.call(this,enumValue);
          enumValue=(+enumValue)>>>0;
          return null==value?value:37445===enumValue?woGpu.v:37446===enumValue?woGpu.r:value
        }}.getParameter;
        try{
          const getExt=proto.getExtension;
          getExt&&(proto.getExtension={getExtension(name){
            if(!arguments.length||"symbol"===typeof name)return getExt.apply(this,arguments);
            validate(this);
            const converted=String(name);
            return/^WEBGL_debug_renderer_info$/i.test(converted)?null:getExt.call(this,converted)
          }}.getExtension)
        }
        catch(_){

        }
        try{
          const getSupported=proto.getSupportedExtensions;
          getSupported&&(proto.getSupportedExtensions={getSupportedExtensions(){
            const out=getSupported.apply(this,
            arguments);
            return Array.isArray(out)?out.filter(x=>!/^WEBGL_debug_renderer_info$/i.test(String(x||""))):out
          }}.getSupportedExtensions)
        }
        catch(_){

        }

      };
      /* Keep WebGPU adapter identity aligned with the seeded WebGL identity. Report
         required minimum limits to reduce fingerprinting without denying real device
         capabilities; requestDevice still checks the underlying adapter. Features
         remain truthful because hiding them can break fallback selection. */
      try{
        const woGpuLimits={
          maxTextureDimension1D:8192,
          maxTextureDimension2D:8192,
          maxTextureDimension3D:2048,
          maxTextureArrayLayers:256,
          maxBindGroups:4,
          maxBindGroupsPlusVertexBuffers:24,
          maxBindingsPerBindGroup:1e3,
          maxDynamicUniformBuffersPerPipelineLayout:8,
          maxDynamicStorageBuffersPerPipelineLayout:4,
          maxSampledTexturesPerShaderStage:16,
          maxSamplersPerShaderStage:16,
          maxStorageBuffersPerShaderStage:8,
          maxStorageTexturesPerShaderStage:4,
          maxUniformBuffersPerShaderStage:12,
          maxUniformBufferBindingSize:65536,
          maxStorageBufferBindingSize:134217728,
          minUniformBufferOffsetAlignment:256,
          minStorageBufferOffsetAlignment:256,
          maxVertexBuffers:8,
          maxBufferSize:268435456,
          maxVertexAttributes:16,
          maxVertexBufferArrayStride:2048,
          maxInterStageShaderComponents:64,
          maxInterStageShaderVariables:16,
          maxColorAttachments:8,
          maxColorAttachmentBytesPerSample:32,
          maxComputeWorkgroupStorageSize:16384,
          maxComputeInvocationsPerWorkgroup:256,
          maxComputeWorkgroupSizeX:256,
          maxComputeWorkgroupSizeY:256,
          maxComputeWorkgroupSizeZ:64,
          maxComputeWorkgroupsPerDimension:65535
        },
        woGpuInfo=(woGpu&&woGpu.g)||{vendor:"intel",architecture:"gen-9"},
        /* A real GPUAdapterInfo keeps device and description empty in Chrome
           unless the origin trial for unmasked info is on, so filling them in
           would stand out rather than blend in. */
        wrapInfo=real=>{
          if(!real||"object"!=typeof real)return real;
          return new Proxy(real,{get(t,k){
            const value=Reflect.get(t,k,t);
            if("string"!==typeof value)return value;
            return k==="vendor"?woGpuInfo.vendor:k==="architecture"?woGpuInfo.architecture:k==="device"||k==="description"?"":value
          }})
        },
        /* Memoize bound methods and substituted members so repeated property reads preserve native object identity. */
        stableGet=(target,fixed)=>{
          const memo=new Map;
          return(t,k)=>{
            if(memo.has(k))return memo.get(k);
            if(fixed&&Object.prototype.hasOwnProperty.call(fixed,k)){
              memo.set(k,fixed[k]);
              return fixed[k]
            }
            const v=Reflect.get(t,k);
            if("function"!=typeof v)return v;
            const bound=v.bind(t);
            memo.set(k,bound);
            return bound
          }
        },
        /* GPUSupportedLimits uses prototype accessors. Proxy known limits and pass unknown names through for newer Chrome
           versions. */
        wrapLimits=real=>{
          try{
            const get=stableGet(real);
            return new Proxy(real,{
              get:(t,k)=>{
                const value=get(t,k);
                if("number"!==typeof value||!Object.prototype.hasOwnProperty.call(woGpuLimits,k))return value;
                return k.startsWith("min")?Math.max(value,woGpuLimits[k]):Math.min(value,woGpuLimits[k])
              }
            })
          }
          catch(_){
            return real
          }

        },
        wrapDevice=dev=>{
          if(!dev||"object"!=typeof dev)return dev;
          try{
            const fixed={limits:wrapLimits(dev.limits)};
            if("adapterInfo"in dev)fixed.adapterInfo=wrapInfo(dev.adapterInfo);
            const get=stableGet(dev,fixed);
            return new Proxy(dev,{get,set:(t,k,value)=>Reflect.set(t,k,value,t)})
          }
          catch(_){
            return dev
          }

        },
        wrapAdapter=real=>{
          if(!real||"object"!=typeof real)return real;
          try{
            let proxy;
            const realDevice=real.requestDevice,
            fixed={
              limits:wrapLimits(real.limits),
              info:wrapInfo(real.info)
            };
            if("function"==typeof real.requestAdapterInfo){
              const originalInfo=real.requestAdapterInfo;
              fixed.requestAdapterInfo=cloak(function requestAdapterInfo(...args){
                return Promise.resolve(originalInfo.apply(this===proxy?real:this,args)).then(wrapInfo)
              },"requestAdapterInfo")
            }
            /* Devices expose their own limits and adapterInfo; wrap those too to keep adapter and device identities
               consistent. */
            "function"==typeof realDevice&&(fixed.requestDevice=cloak(function requestDevice(...args){
              return Promise.resolve(realDevice.apply(this===proxy?real:this,args)).then(wrapDevice)
            },"requestDevice"));
            const get=stableGet(real,fixed);
            proxy=new Proxy(real,{get});
            return proxy
          }
          catch(_){
            return real
          }

        };
        if(woGpu&&navigator.gpu&&navigator.gpu.requestAdapter){
          const gpu=navigator.gpu,
          realRequest=gpu.requestAdapter;
          /* Probe reporting belongs to the separate detection block; this shared noise implementation has no reporter in
             scope. */
          gpu.requestAdapter=cloak(function requestAdapter(...args){
            return Promise.resolve(realRequest.apply(this,args)).then(wrapAdapter)
          },"requestAdapter")
        }

      }
      catch(_){

      }
      /* Preserve supported so sites choose playable codecs. Flatten smooth and
         powerEfficient to false to reduce hardware fingerprints; this may lower
         quality, so the behavior belongs to the opt-in noise shield. */
      try{
        const mc=navigator.mediaCapabilities,
        flattenMediaInfo=info=>{
          try{
            if(!info||"object"!=typeof info)return info;
            /* A copy. The browser's own result object is handed to nothing else, but
            mutating it would be editing something the page may already hold. */
            return Object.assign({},
            info,
            {
              smooth:!1,
              powerEfficient:!1
            })
          }
          catch(_){
            return info
          }

        },
        wrapMediaInfo=name=>{
          try{
            const real=mc&&mc[name];
            if("function"!=typeof real||real.__wardenoneMediaFlat)return;
            const wrapped=cloak(function(...args){
              let out;
              try{
                out=real.apply(this,
                args)
              }
              catch(e){
                throw e
              }
              /* The page's own rejection is left alone; only a fulfilled answer is
              rewritten, and a non-promise return is handed back untouched. */
              return out&&"function"==typeof out.then?out.then(flattenMediaInfo):out
            },
            name);
            wrapped.__wardenoneMediaFlat=!0,
            mc[name]=wrapped
          }
          catch(_){

          }

        };
        mc&&(wrapMediaInfo("decodingInfo"),
        wrapMediaInfo("encodingInfo"))
      }
      catch(_){

      }
      if(window.WebGLRenderingContext&&patchGL(WebGLRenderingContext.prototype),
      window.WebGL2RenderingContext&&patchGL(WebGL2RenderingContext.prototype),
      window.AnalyserNode){
        const af=AnalyserNode.prototype.getFloatFrequencyData,
        bins=Object.getOwnPropertyDescriptor(AnalyserNode.prototype,"frequencyBinCount")?.get,
        length=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Float32Array.prototype),"length")?.get;
        af&&(AnalyserNode.prototype.getFloatFrequencyData={getFloatFrequencyData(arr){
          af.call(this,
          arr);
          try{
            const count=Math.min(length?length.call(arr):arr.length,bins?bins.call(this):arr.length);
            for(let i=0;
            i<count;
            i+=64)if(Number.isFinite(arr[i]))arr[i]=arr[i]+seededTiny("frequency|"+i+"|"+arr[i],8e-4)
          }
          catch(_){

          }

        }}.getFloatFrequencyData)
      }
      /* AudioBuffer exposes reusable playback samples. Keep it and sample-rate getters native. */
      try{[
        [HTMLCanvasElement.prototype,"toDataURL"],
        [HTMLCanvasElement.prototype,"toBlob"],
        [CanvasRenderingContext2D.prototype,"getImageData"],
        [CanvasRenderingContext2D.prototype,"measureText"],
        [Element.prototype,"getBoundingClientRect"],
        [Element.prototype,"getClientRects"],
        window.Range&&[Range.prototype,"getBoundingClientRect"],
        window.Range&&[Range.prototype,"getClientRects"],
        window.WebGLRenderingContext&&[WebGLRenderingContext.prototype,"getParameter"],
        window.WebGLRenderingContext&&[WebGLRenderingContext.prototype,"getExtension"],
        window.WebGLRenderingContext&&[WebGLRenderingContext.prototype,"getSupportedExtensions"],
        window.WebGL2RenderingContext&&[WebGL2RenderingContext.prototype,"getParameter"],
        window.WebGL2RenderingContext&&[WebGL2RenderingContext.prototype,"getExtension"],
        window.WebGL2RenderingContext&&[WebGL2RenderingContext.prototype,"getSupportedExtensions"],
        window.OffscreenCanvasRenderingContext2D&&[OffscreenCanvasRenderingContext2D.prototype,"getImageData"],
        window.OffscreenCanvasRenderingContext2D&&[OffscreenCanvasRenderingContext2D.prototype,"measureText"],
        window.AudioBuffer&&[AudioBuffer.prototype,"getChannelData"],
        window.AnalyserNode&&[AnalyserNode.prototype,"getFloatFrequencyData"]
      ].forEach(p=>{try{p&&p[0]&&"function"==typeof p[0][p[1]]&&cloak(p[0][p[1]],p[1])}catch(_){}})}catch(_){}
      const defp=(obj,
      name,
      val)=>{
        try{
          const g=cloak(function(){return"function"==typeof val?val():val},"get "+name);
          const native=Object.getOwnPropertyDescriptor(obj,name);
          Object.defineProperty(obj,
          name,
          {
            get:g,
            configurable:native?native.configurable:!0,
            enumerable:native?native.enumerable:!0
          })
        }
        catch(_){

        }

      };
      try{
        const realScreenW=screen.width||innerWidth||1200,
        realScreenH=screen.height||innerHeight||800,
        realAvailW=screen.availWidth||realScreenW,
        realAvailH=screen.availHeight||realScreenH,
        screenW=Math.max(1,100*Math.floor(realScreenW/100)),
        screenH=Math.max(2,100*Math.floor(realScreenH/100)),
        availW=Math.min(screenW,Math.max(1,100*Math.floor(realAvailW/100))),
        availH=Math.min(screenH-1,Math.max(1,100*Math.floor(realAvailH/100))),
        protectedW=()=>Math.max(screenW,Math.min(realScreenW,innerWidth||0)),
        protectedH=()=>Math.max(screenH,Math.min(realScreenH,innerHeight||0));
        window.Screen&&(defp(Screen.prototype,
        "width",
        protectedW),
        defp(Screen.prototype,
        "height",
        protectedH),
        defp(Screen.prototype,
        "availWidth",
        availW),
        defp(Screen.prototype,
        "availHeight",
        availH),
        defp(Screen.prototype,
        "colorDepth",
        24),
        defp(Screen.prototype,
        "pixelDepth",
        24),
        /* isExtended answers "does this person have more than one monitor" with
           no permission prompt in front of it at all, which makes it a cheap and
           unusually stable bit to collect. Everyone reports one screen. */
        defp(Screen.prototype,
        "isExtended",
        !1)),
        /* Report the same rounded display size as Screen to avoid contradictory fingerprints.
           Keep the real devicePixelRatio because the engine does not mask window.devicePixelRatio. */
        "function"==typeof window.getScreenDetails&&(window.getScreenDetails=cloak(function getScreenDetails(){
          const one={
            availLeft:0,
            availTop:0,
            availWidth:availW,
            availHeight:availH,
            width:protectedW(),
            height:protectedH(),
            colorDepth:24,
            pixelDepth:24,
            devicePixelRatio:window.devicePixelRatio||1,
            isExtended:!1,
            isInternal:!0,
            isPrimary:!0,
            label:"",
            left:0,
            top:0,
            onchange:null
          };
          return Promise.resolve({
            screens:[one],
            currentScreen:one,
            oncurrentscreenchange:null,
            onscreenschange:null,
            addEventListener(){

            },
            removeEventListener(){

            },
            dispatchEvent(){
              return!0
            }

          })
        },"getScreenDetails"))
      }
      catch(_){

      }
      /* Deny Local Font Access with Chrome’s normal Block error. A small curated font list
         would itself be distinctive and would not match typical installed-font counts. */
      try{
        "function"==typeof window.queryLocalFonts&&(window.queryLocalFonts=cloak(function queryLocalFonts(){
          return Promise.reject(new DOMException("Permission denied.","NotAllowedError"))
        },"queryLocalFonts"))
      }
      catch(_){

      }
      /* Report US QWERTY to stay consistent with the masked en-US language and Accept-Language header. */
      try{
        const kbFp=navigator.keyboard;
        if(kbFp&&"function"==typeof kbFp.getLayoutMap){
          const US_LAYOUT=[
            ["KeyA","a"],["KeyB","b"],["KeyC","c"],["KeyD","d"],["KeyE","e"],["KeyF","f"],
            ["KeyG","g"],["KeyH","h"],["KeyI","i"],["KeyJ","j"],["KeyK","k"],["KeyL","l"],
            ["KeyM","m"],["KeyN","n"],["KeyO","o"],["KeyP","p"],["KeyQ","q"],["KeyR","r"],
            ["KeyS","s"],["KeyT","t"],["KeyU","u"],["KeyV","v"],["KeyW","w"],["KeyX","x"],
            ["KeyY","y"],["KeyZ","z"],
            ["Digit1","1"],["Digit2","2"],["Digit3","3"],["Digit4","4"],["Digit5","5"],
            ["Digit6","6"],["Digit7","7"],["Digit8","8"],["Digit9","9"],["Digit0","0"],
            ["Minus","-"],["Equal","="],["BracketLeft","["],["BracketRight","]"],
            ["Backslash","\\"],["Semicolon",";"],["Quote","'"],["Backquote","`"],
            ["Comma",","],["Period","."],["Slash","/"],["Space"," "]
          ];
          kbFp.getLayoutMap=cloak(function getLayoutMap(){
            /* A KeyboardLayoutMap is a read-only Map. A real Map answers get,
               has, size, keys, values, entries and forEach the same way, so
               handing one back behaves correctly for every caller. */
            return Promise.resolve(new Map(US_LAYOUT))
          },"getLayoutMap")
        }

      }
      catch(_){

      }
      /* Filter voices to the reported language, but retain the native list if that would empty it.
         An empty result breaks speech playback and can itself identify the browser. */
      try{
        const synth=window.speechSynthesis;
        if(synth&&"function"==typeof synth.getVoices){
          const realVoices=synth.getVoices.bind(synth),
          claimedLang=String(navigator.language||"en-US").slice(0,2).toLowerCase();
          synth.getVoices=cloak(function getVoices(){
            try{
              const all=realVoices();
              if(!all||!all.length)return all;
              const kept=all.filter(v=>{
                try{
                  return String(v&&v.lang||"").slice(0,2).toLowerCase()===claimedLang
                }
                catch(_){
                  return!1
                }

              });
              return kept.length?kept:all
            }
            catch(_){
              return realVoices()
            }

          },"getVoices")
        }

      }
      catch(_){

      }
      try{
        if(navigator.userAgentData){
          const uaProto=Object.getPrototypeOf(navigator.userAgentData),
          origHigh=uaProto&&uaProto.getHighEntropyValues;
          origHigh&&(uaProto.getHighEntropyValues=function(hints){
            return Promise.resolve(origHigh.call(this,
            hints)).then(res=>{
              const out=Object.assign({

              },
              res||{

              }),
              major=String((out.uaFullVersion||navigator.userAgent.match(/(?:Chrome|Chromium|Edg|Brave)\/(\d+)/)&&navigator.userAgent.match(/(?:Chrome|Chromium|Edg|Brave)\/(\d+)/)[1]||"120")).split(".")[0];
              return"architecture"in out&&(out.architecture=""),
              "bitness"in out&&(out.bitness=""),
              "model"in out&&(out.model=""),
              "platformVersion"in out&&(out.platformVersion=""),
              "uaFullVersion"in out&&(out.uaFullVersion=major+".0.0.0"),
              Array.isArray(out.fullVersionList)&&(out.fullVersionList=out.fullVersionList.map(b=>({
                brand:String(b.brand||"Chromium"),
                version:String(b.version||major).split(".")[0]+".0.0.0"
              }))),
              out
            })
          })
        }

      }
      catch(_){

      }
      try{
        if(navigator.mediaDevices&&navigator.mediaDevices.enumerateDevices){
          const origEnum=navigator.mediaDevices.enumerateDevices;
          navigator.mediaDevices.enumerateDevices={enumerateDevices(){
            /* Device IDs are also camera/microphone selection constraints. Keep the
               browser's opaque IDs usable while hiding descriptive metadata. */
            return Promise.resolve(origEnum.apply(this,arguments)).then(list=>(list||[]).map(d=>{
              if(!d||"object"!==typeof d)return d;
              let proxy;
              const methods=new Map;
              const json=cloak({toJSON(){const value=d.toJSON.apply(this===proxy?d:this,arguments);return Object.assign({},value,{label:"",groupId:""})}}.toJSON,"toJSON");
              proxy=new Proxy(d,{get(t,k){
                if(k==="label"||k==="groupId")return"";
                if(k==="toJSON"&&"function"===typeof t.toJSON)return json;
                const value=Reflect.get(t,k,t);
                if("function"!==typeof value||k==="constructor")return value;
                if(!methods.has(k)){
                  const method={ [value.name](...args){return Reflect.apply(value,this===proxy?t:this,args)} }[value.name];
                  Object.defineProperty(method,"length",{value:value.length,configurable:!0});
                  methods.set(k,cloak(method,value.name))
                }
                return methods.get(k)
              }});
              return proxy
            }))
          }}.enumerateDevices

        }

      }
      catch(_){

      }
      try{
        if(Navigator.prototype.getBattery)Navigator.prototype.getBattery=function(){
          return Promise.resolve({
            charging:!0,
            chargingTime:0,
            dischargingTime:1/0,
            level:1,
            onchange:null,
            onchargingchange:null,
            onchargingtimechange:null,
            ondischargingtimechange:null,
            onlevelchange:null,
            addEventListener:()=>{

            },
            removeEventListener:()=>{

            },
            dispatchEvent:()=>!0
          })
        }

      }
      catch(_){

      }
      return Object.freeze({
        v:1,
        noise:!0,
        seed:_sc,
        level:"max"
      })
    }
    /* FINGERPRINT-NOISE-END */

  /* Chrome clears the registered early scripts on every install and update, and after a restart the worker needs a
     second or two to register them again, so the engine arms the standard shield itself. The early scripts then
     confirm it, raise it or undo it before page code runs; with none, the settings decide when they arrive. Hosted
     editors and sign in providers keep their pause. */
  let __woFpProvisional=null;
  try{
    if(!__woRealmRecord?.noise&&!("function"==typeof wardenOneHostedAppHost&&wardenOneHostedAppHost(location.hostname))){
      const ctl={live:!0};
      __woRealmRecord=__woFingerprintNoise(__woInheritedRealm(),"standard",ctl);
      __woFpProvisional=ctl;
      __woRealmSettled()
    }
  }catch(_){}
  /* A page can dispatch these events too, so they only count before page code could have run. */
  const __woFpEarly=()=>"loading"===document.readyState&&!__woAuth.pageCouldHaveRun(document),
  __woFpUndo=()=>{
    const ctl=__woFpProvisional,seed=__woRealmRecord&&__woRealmRecord.seed;
    if(!ctl)return null;
    __woFpProvisional=null;
    try{ctl.restore?ctl.restore():ctl.live=!1}catch(_){ctl.live=!1}
    __woRealmRecord=null;
    return Number.isInteger(seed)?seed:null
  },
  __woFpMax=seed=>{
    try{
      __woRealmRecord=__woFingerprintNoise(null===seed?__woInheritedRealm():{v:1,noise:!0,seed:seed,level:"max"},"max");
      __woRealmSettled()
    }catch(_){}
  };
  woOn(document,"wo-fingerprint-early-on",()=>{
    if(__woFpProvisional){
      __woFpEarly()&&__woFpMax(__woFpUndo());
      return
    }
    document.readyState!=="loading"||__woRealmRecord?.noise||__woFpMax(null)
  });
  woOn(document,"wo-fingerprint-early-standard",()=>{
    if(__woFpProvisional){
      __woFpEarly()&&(__woFpProvisional=null);
      return
    }
    if(document.readyState!=="loading"||__woRealmRecord?.noise)return;
    try{
      __woRealmRecord=__woFingerprintNoise(__woInheritedRealm(),"standard");
      __woRealmSettled()
    }catch(_){}
  });
  woOn(document,"wo-fingerprint-early-off",()=>{
    __woFpProvisional&&__woFpEarly()&&(__woFpUndo(),__woRealmSettled())
  });
  const __woHiddenStyle={host:null,report:null};
  /* HIDDEN-STYLE-BEGIN */
  /* Runnable code kept in a style value is only there so another script can read it back and run it unseen,
     often in the first lines of the page, so this is ready before settings arrive. Hand back nothing instead. Colors, fonts, images and gradients never have this shape. */
  try{
    const styleProto=CSSStyleDeclaration.prototype,
    realStyleValue=styleProto.getPropertyValue,
    judgedStyleValues=new Map,
    runnableShape=text=>/\b(?:createElement|eval|Function|atob|import|fetch|setTimeout|insertAdjacentHTML|XMLHttpRequest)\s*\(/.test(text)&&/\b(?:document|window|self|globalThis|location|navigator|script)\b/.test(text),
    hiddenStyleCode=value=>{
      const text=String(value).trim().replace(/^["']|["']$/g,"").trim();
      if(text.length<120||text.length>262144||/^(?:url|var|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/i.test(text))return"";
      const packed=text.replace(/\\?\s+/g,"");
      try{
        if(/^(?:[0-9a-f]{2})+$/i.test(packed)){
          const plain=packed.replace(/../g,pair=>String.fromCharCode(parseInt(pair,16)));
          return runnableShape(plain)?plain:""
        }
        if(/^[A-Za-z0-9+/_-]+={0,2}$/.test(packed)){
          const plain=atob(packed.replace(/-/g,"+").replace(/_/g,"/"));
          return runnableShape(plain)?plain:""
        }
        const plain=/%[0-9a-f]{2}/i.test(text)?decodeURIComponent(text):text;
        return runnableShape(plain)?plain:""
      }
      catch(_){
        return""
      }
    },
    hiddenStyleHost=code=>{
      try{
        const packed=/atob\(\s*["'`]([A-Za-z0-9+/=]{8,2000})["'`]/.exec(code),
        found=/(?:https?:)?\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i.exec((packed?atob(packed[1])+" ":"")+code);
        return found?found[1].toLowerCase():""
      }
      catch(_){
        return""
      }
    };
    styleProto.getPropertyValue={getPropertyValue(name){
      const value=realStyleValue.apply(this,arguments);
      if("string"!=typeof value||value.length<120||!__woConfigStore.enabled||!__woConfigStore.xssBehaviorGuard)return value;
      try{
        let code=judgedStyleValues.get(value);
        if(void 0===code){
          judgedStyleValues.size>63&&judgedStyleValues.clear(),
          judgedStyleValues.set(value,code=hiddenStyleCode(value))
        }
        if(!code)return value;
        null===__woHiddenStyle.host&&(__woHiddenStyle.host=hiddenStyleHost(code),
        __woHiddenStyle.report&&__woHiddenStyle.report(__woHiddenStyle.host));
        return""
      }
      catch(_){
        return value
      }
    }}.getPropertyValue
  }
  catch(_){

  }
  /* HIDDEN-STYLE-END */
  woOn(document,"wo-hidden-style-early-off",()=>{
    __woConfigStore.__configReady||!__woFpEarly()||(__woConfigStore.xssBehaviorGuard=!1)
  });
  /* WardenOne switched off for this site, or everywhere: the registered engine-early-off.js says so before page code
     runs, where the worker's answer lands about 150 ms in. The real settings still replace this when they arrive. */
  woOn(document,"wo-engine-early-off",()=>{
    if(__woConfigStore.__configReady||!__woFpEarly())return;
    Object.assign(__woConfigStore,buildConfig({enabled:!1})),
    window.__WO_CONFIG__=Object.assign({},__woConfigStore);
    try{
      document.dispatchEvent(new CustomEvent("wo-config-change",{detail:{config:__woConfigStore}}))
    }catch(_){}
  });
  /* Referrer cap. A page asking for its full address to go to every other site (unsafe-url, or the older
     no-referrer-when-downgrade) gets the browser's default added after its own, and a later meta wins, so other sites
     see only its origin from then on. Images in the first HTML can leave before this runs; the worker rewrites the same
     policy sent as a header. The whole page is watched until it has parsed, then only its head. */
  const __woRefCap={on:!0,ours:new WeakSet,page:"",added:!1,mo:null};
  try{
    const weak=/^\s*(?:unsafe-url|always|no-referrer-when-downgrade)\s*$/i,
    visit=n=>{
      if(!__woRefCap.on||!n||"META"!==n.nodeName||__woRefCap.ours.has(n)||"referrer"!==String(n.getAttribute("name")||"").toLowerCase())return;
      __woRefCap.page=String(n.getAttribute("content")||"");
      if(!weak.test(__woRefCap.page))return;
      const m=document.createElement("meta");
      m.setAttribute("name","referrer");
      m.setAttribute("content","strict-origin-when-cross-origin");
      __woRefCap.ours.add(m);
      n.after(m);
      __woRefCap.added=!0
    };
    let headOnly=!1;
    const lockHead=()=>{
      if(headOnly||!__woRefCap.on||!__woRefCap.mo||!document.head)return;
      headOnly=!0;
      __woRefCap.mo.disconnect();
      __woRefCap.mo.observe(document.head,{childList:!0,subtree:!0,attributes:!0,attributeFilter:["content"]})
    };
    __woRefCap.mo=__woObserver(list=>{
      for(const r of list)if("attributes"===r.type)visit(r.target);else for(const n of r.addedNodes)visit(n);
      if(!headOnly&&document.body&&document.head)lockHead()
    });
    __woRefCap.mo.observe(document,{childList:!0,subtree:!0,attributes:!0,attributeFilter:["content"]});
    woOn(document,"DOMContentLoaded",lockHead,{once:!0})
  }catch(_){}
  /* With the cap off for this site, the page's own policy goes back on top. */
  const __woRefCapOff=()=>{
    if(!__woRefCap.on)return;
    __woRefCap.on=!1;
    try{__woRefCap.mo&&__woRefCap.mo.disconnect()}catch(_){}
    if(!__woRefCap.added)return;
    try{
      const m=document.createElement("meta");
      m.setAttribute("name","referrer");
      m.setAttribute("content",__woRefCap.page);
      __woRefCap.ours.add(m);
      (document.head||document.documentElement).appendChild(m)
    }catch(_){}
  };
  /* Kept in parentheses: they make the browser compile this once, at load. Without them it skims the whole function
     and parses it again when the engine starts, often just before the page first paints. */
  const __woStartRuntime=(()=>{
    if(__woRuntimeStarted)return;
    __woRuntimeStarted=!0;
    /* Another copy already ran this page's adult gate. */
    if(window.__wardenOneInstalled===__WO_RUNTIME_VERSION&&window.__wardenOneReadyVersion===__WO_RUNTIME_VERSION)return void __woAdultVeil.release();
    window.__wardenOneInstalled=__WO_RUNTIME_VERSION;
    const __woMoConsumers=[],
    __woMoSourceConsumers=[];
    let __woMoStarted=!1,
    __woMoImageSources=!1,
    __woMoObserver=null;
    /* Scan only outermost added subtrees once per mutation batch, but still run
       node-level guards on every added node. Descendant subtree scans would
       duplicate work without finding new elements. */
    function __woBatchNodes(muts){
      const added=[];
      let structural=!1,
      sourceOnly=muts.length>0;
      for(const mu of muts){
        if(mu.type!=="attributes"||mu.attributeName!=="src"&&mu.attributeName!=="srcset")sourceOnly=!1;
        "attributes"===mu.type&&"type"===mu.attributeName&&mu.target&&"INPUT"===String(mu.target.tagName||"").toUpperCase()&&(structural=!0);
        const a=mu.addedNodes||[];
        for(let i=0;
        i<a.length;
        i++){
          const n=a[i];
          1===n.nodeType&&(structural=!0,
          added.push(n))
        }
        if(!structural){
          const removed=mu.removedNodes||[];
          for(let i=0;
          i<removed.length;
          i++)if(1===removed[i].nodeType){
            structural=!0;
            break
          }
        }

      }
      if(added.length<2)return{
        added:added,
        roots:added,
        structural:structural,
        sourceOnly:sourceOnly
      };
      const inBatch=new Set(added),
      /* Memoize ancestor paths within this mutation batch to avoid repeated root walks. The result depends on this batch's
         added nodes. */
      clear=new Set,
      chain=[],
      roots=[];
      for(let i=0;
      i<added.length;
      i++){
        let p=added[i].parentElement,
        nested=!1;
        chain.length=0;
        while(p){
          if(inBatch.has(p)){
            nested=!0;
            break
          }
          if(clear.has(p))break;
          chain.push(p),
          p=p.parentElement
        }
        if(!nested){
          roots.push(added[i]);
          for(let c=0;
          c<chain.length;
          c++)clear.add(chain[c])
        }

      }
      return{
        added:added,
        roots:roots,
        structural:structural,
        sourceOnly:sourceOnly
      }
    }
    const __woMoOptions=()=>({
      childList:!0,
      subtree:!0,
      attributes:!0,
      attributeFilter:__woMoImageSources?["type","src","srcset"]:["type"]
    });
    function woObserve(cb,imageSources){
      __woMoConsumers.push(cb);
      if(imageSources){
        __woMoSourceConsumers.push(cb);
        if(!__woMoImageSources){
          __woMoImageSources=!0;
          try{__woMoObserver&&__woMoObserver.observe(document.documentElement,__woMoOptions())}catch(_){}
        }
      }
      if(!__woMoStarted&&document.documentElement){
        __woMoStarted=!0;
        try{
          __woMoObserver=__woObserver(muts=>{
            const batch=__woBatchNodes(muts);
            const consumers=batch.sourceOnly?__woMoSourceConsumers:__woMoConsumers;
            for(let i=0;
            i<consumers.length;
            i++)try{
              consumers[i](muts,
              batch.added,
              batch.roots,
              batch.structural)
            }
            catch(_){

            }

          });
          __woMoObserver.observe(document.documentElement,__woMoOptions())
        }
        catch(_){

        }

      }

    }
    /* The engine's authoritative config. Refresh in place: runtime closures retain this object.
       Replacing it would strand listeners on defaults when the fallback starts before config arrives. */
    /* Pause only named protections that can disrupt YouTube playback or UI.
       Keep the popup disclosure in sync; tools/test-youtube-compat.js checks it. */
    const YT_COMPAT_PAUSED=[
      /* Overlay cleanup can mistake elevated player controls for notices. */
      "removeOverlays",
      "autoRejectConsent",
      /* Reaches the player or the media element. */
      "blockAutoplay",
      "blockAutoplayMedia",
      "mediaShield",
      "fullscreenGuard",
      "lazyLoadMedia",
      "throttleBackgroundTabs",
      /* Intercepts navigation. YouTube pushes history constantly and opens its
      own windows, so a guard that expects a click before a navigation reads
      ordinary use as an attack. */
      "blockGesturelessNav",
      "blockForcedPopups",
      "strictPopupShield",
      "blockMetaRefresh",
      "detectRedirectChains",
      "backTrapGuard",
      "oneOpenPerGesture",
      /* Would put an interstitial in front of ordinary videos. */
      "gateAdultSites",
      "adultHeuristics",
      /* Hooks storage and capability APIs the player itself depends on. */
      "blockSupercookies",
      "deviceAccessGuard",
      "capabilityGuard",
      "notificationAbuseGuard",
      /* The embedded player is a legitimate frame. */
      "antiClickjacking"
    ],
    /* Hosted editors and identity portals keep their controls and browser signals native.
       Page-level security checks remain active outside the manifest's login routes. */
    HOSTED_APP_COMPAT_HOST=/^(?:(?:docs|drive)\.google\.com|(?:[a-z0-9-]+\.)*(?:okta|auth0|onelogin|duosecurity|pingone|b2clogin|ciamlogin|amazoncognito|shopify|captcha-delivery)\.com)$/i,
    HOSTED_APP_COMPAT_PAUSED=["removeOverlays","autoRejectConsent","antiFingerprintNoise","antiFingerprint","fingerprintShield","clientHintProtection"],
    /* Pause these guards on education sites for login, exam and proctoring flows; keep the rest running.
       Fingerprint realms remain excluded in the manifest to avoid identity-provider challenges.
       Keep this list aligned with SITE_DASH_EDU_PAUSED via test-education-compat.js. */
    EDU_COMPAT_HOST=/(^|\.)(edu|edu\.au|edu\.sg|edu\.hk|ac\.uk|ac\.nz|ac\.za|ac\.in|ucas\.com)$/i,
    EDU_COMPAT_PAUSED=[
      /* Sign-in prompts and course notices look like overlays and banners. */
      "removeOverlays",
      "autoRejectConsent",
      /* Education sign-in flows need refreshes and redirect chains. anti-redirect.js retains its own sign-in allowances;
         this list covers engine settings only. */
      "blockMetaRefresh",
      "detectRedirectChains",
      "backTrapGuard",
      "fakeWindowGuard",
      /* Sign-in sessions and the tokens handed from the identity provider to each tool. The engine's
      half of blockTokenExfil is paused; anti-redirect.js keeps its own. */
      "sessionShield",
      "blockTokenExfil",
      "continuousTokenScan",
      /* Classes, exams and proctoring: camera, microphone, screen sharing, attendance by location,
      full-screen exams, lecture recordings. */
      "blockCameraMic",
      "blockScreenCapture",
      "blockGeolocation",
      "deviceAccessGuard",
      "capabilityGuard",
      "notificationAbuseGuard",
      "blockAutoplayMedia",
      "mediaShield",
      "fullscreenGuard",
      /* Health, biology and medicine courses would meet an adult-content interstitial. */
      "gateAdultSites",
      "adultHeuristics",
      /* Course tools and lecture recordings are embedded in frames. */
      "antiClickjacking"
    ],
    WO={},
    __woSyncConfig=()=>{
      const cfg=__woConfigStore,
      host=String(location.hostname||"").replace(/^www\./,
      "").toLowerCase();
      let next=cfg;
      /* Compatibility pauses name individual features; they never switch off the engine. */
      const youtube=/(^|\.)youtube(-nocookie)?\.com$|(^|\.)youtu\.be$/i.test(location.hostname),
      hostedApp=HOSTED_APP_COMPAT_HOST.test(host),
      paused=youtube?YT_COMPAT_PAUSED:EDU_COMPAT_HOST.test(host)?EDU_COMPAT_PAUSED:hostedApp?HOSTED_APP_COMPAT_PAUSED:null;
      if(paused){
        const safe=Object.assign({

        },
        cfg);
        for(let i=0;
        i<paused.length;
        i++){
          const k=paused[i];
          "boolean"==typeof safe[k]&&(safe[k]=!1)
        }
        youtube?safe.__youtubeCompatibilityMode=!0:hostedApp?safe.__hostedAppCompatibilityMode=!0:safe.__educationCompatibilityMode=!0;
        next=safe
      }
      /* Drop removed keys and rebuild derived site configs on every sync so upstream changes cannot leave stale settings. */
      for(const k of Object.keys(WO))k in next||delete WO[k];
      Object.assign(WO,next),
      __woWebGLControl.set(!0===next.webglDisabled);
      __woClientHintsControl.set(!0===next.clientHintProtection);
      __woRedirectChainControl.configure(next.enabled!==!1&&next.detectRedirectChains===!0);
      if(__woRedirectChainControl.blocked())WO.__frozen=!0;
      if(__woRealmRecord){
        __woRealmRecord=Object.freeze(Object.assign({},__woRealmRecord,{webglBlocked:!0===next.webglDisabled,clientHints:!0===next.clientHintProtection})),
        __woRealmSettled()
      }
      /* The public ready version means the script ran, including on paused sites.
         Only the signed bridge challenge establishes health; do not publish an unused protection boolean. */
    },
    __woConfigBound=(()=>{
      __woSyncConfig();
      /* The config arrives asynchronously and can land after the runtime has started. Re-derive on
         the same event the start path already listens for, rather than trusting a single read. */
      try{
        woOn(document,"wo-config-change",__woSyncConfig)
      }
      catch(_){

      }
      return !0
    })(),
    WO_TOP=window===window.top,
    /* Shared with the autoplay and synchronous scam scanners; initialize before either can run. */
    trustedMediaHost=/(^|\.)((youtube|youtu)\.be|youtube\.com|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|twitch\.tv|ttvnw\.net|jtvnw\.net|twitchcdn\.net|spotify\.com|spotifycdn\.com|scdn\.co|x\.com|twitter\.com|twimg\.com)$/i.test(location.hostname),
    /* Discord's role/profile dialogs resemble click bait. Exempt only overlay heuristics; keep link and request checks
       active. */
    discordAppHost=/^(?:discord\.com|discordapp\.com|canary\.discord\.com|ptb\.discord\.com)$/i.test(location.hostname),
    /* Assistant conversations can quote scam instructions, so skip page-text heuristics on exact hosts.
       Clipboard actions remain checked. */
    conversationHost=/(^|\.)(chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|gemini\.google\.com|bard\.google\.com|aistudio\.google\.com|perplexity\.ai|copilot\.microsoft\.com|poe\.com|grok\.com|deepseek\.com|mistral\.ai|huggingface\.co)$/i.test(location.hostname),
    /* Signed-in ChatGPT opens a peer connection for voice as a message is sent, without a click of its
       own; refusing it left the reply waiting forever. Only that measured host joins the media hosts. */
    webrtcCompatHost=trustedMediaHost||/(^|\.)chatgpt\.com$/i.test(location.hostname),
    /* Search snippets can quote scam instructions, so skip page-text heuristics on exact search hosts.
       Clipboard actions remain checked. User-content hosts such as sites.google.com are not exempt. */
    searchResultsHost=/^(?:www\.)?(?:google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})|bing\.com|(?:html\.|lite\.)?duckduckgo\.com|search\.brave\.com|(?:[a-z]{2}\.)?search\.yahoo\.(?:com|co\.jp)|ecosia\.org|startpage\.com|mojeek\.com|qwant\.com|kagi\.com|yandex\.(?:com|[a-z]{2}|com\.[a-z]{2})|baidu\.com|search\.marginalia\.nu)$/i.test(location.hostname),
    regDomain=h=>String(h||"").replace(/^www\./,
    "").toLowerCase(),
    /* Stop walking text nodes at the cap instead of allocating the whole page’s text on every scan. */
    /* Defer periodic cosmetic sweeps to idle time, with a timeout and timer fallback. Stylesheets already hide their
       targets. */
    __woIdle=(fn,timeout)=>{
      try{
        if("function"==typeof window.requestIdleCallback)return void window.requestIdleCallback(fn,{
          timeout:timeout||250
        })
      }
      catch(_){

      }
      setTimeout(fn,0)
    },
    /* One off sweeps of what a page already holds, and UI it does not need while parsing, wait until it has parsed and
       then take an idle task each. Their observers and hooks still start at once, so nothing added meanwhile is missed. */
    __woAfterParse=fn=>{
      const go=()=>__woIdle(fn,600);
      "loading"===document.readyState?woOn(document,"DOMContentLoaded",go,{once:!0}):go()
    },
    bodyTextCapped=cap=>{
      try{
        if(!document.body)return"";
        const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),
        parts=[];
        let len=0,
        node;
        while(len<cap&&(node=walker.nextNode())){
          const v=node.nodeValue;
          if(v){
            parts.push(v);
            len+=v.length
          }

        }
        return parts.join("").slice(0,cap)
      }
      catch(_){
        return""
      }

    },
    /* One scheduler for the three page-text detectors: Scam Lock, ClickFix and Fake Update (PERF-03).
       Filter irrelevant mutations, skip unchanged negatives, back off repeated tokens and defer hidden tabs.
       New tokens, route changes and visibility restore the base cadence; user actions stay immediate. */
    __woTextScan=(()=>{
      const consumers=[],
      SNAPSHOT_CAP=2e4,
      ADDED_CAP=4096,
      BACKOFF_MAX_MS=3e4;
      let started=!1,
      lastHref="",
      snapshot=null;
      const snapshotText=()=>(null===snapshot&&(snapshot=bodyTextCapped(SNAPSHOT_CAP)),
      snapshot),
      digest=s=>{
        let h=2166136261;
        for(let i=0;
        i<s.length;
        i++)h=Math.imul(h^s.charCodeAt(i),
        16777619)>>>0;
        return s.length+":"+h
      },
      addedTextOf=(muts,
      roots)=>{
        let out="";
        try{
          for(let i=0;
          i<roots.length&&out.length<ADDED_CAP;
          i++)out+=" "+String(roots[i].textContent||"").slice(0,
          ADDED_CAP-out.length);
          for(let i=0;
          i<muts.length&&out.length<ADDED_CAP;
          i++){
            const a=muts[i].addedNodes||[];
            for(let j=0;
            j<a.length&&out.length<ADDED_CAP;
            j++)if(3===a[j].nodeType){
              /* The node's own block, so a sentence assembled from several nodes is read whole. */
              const parent=a[j].parentElement;
              out+=" "+String(parent?parent.textContent:a[j].nodeValue||"").slice(0,
              ADDED_CAP-out.length)
            }
          }
        }
        catch(_){

        }
        return out
      },
      backoff=c=>Math.min(BACKOFF_MAX_MS,
      c.delay*Math.pow(2,
      c.negatives)),
      pass=(c,
      trigger)=>{
        try{
          if(c.done())return;
          const text=snapshotText(),
          sig=digest(text)+"|"+digest(trigger||"");
          if(sig===c.lastNegative)return;
          if(!0===c.run(text))return void(c.negatives=0,
          c.lastNegative="");
          c.negatives=Math.min(c.negatives+1,
          8),
          c.lastNegative=sig
        }
        catch(_){

        }

      },
      fire=c=>{
        c.timer=0;
        if(c.done())return;
        if(document.hidden)return void(c.deferred=!0);
        /* The snapshot is not reset here: every mutation batch resets it (observer callbacks are
           microtasks and land before any timer), so two detectors due in the same tick share
           one walk of the page. */
        __woIdle(()=>{
          const trigger=c.trigger;
          c.trigger="",
          pass(c,
          trigger)
        },
        600)
      },
      arm=(c,
      delay)=>{
        c.timer||(c.timer=setTimeout(()=>fire(c),
        delay))
      },
      resetAll=()=>{
        for(const c of consumers)c.negatives=0,
        c.lastNegative="",
        c.token=""
      },
      onBatch=(muts,
      added,
      roots)=>{
        snapshot=null;
        const href=location.href;
        href!==lastHref&&(lastHref=href,
        resetAll());
        let text=null;
        for(const c of consumers){
          if(c.done()||c.timer)continue;
          if(null===text&&!(text=addedTextOf(muts,
          roots)))return;
          const token=c.relevant(text);
          if(!token)continue;
          token!==c.token&&(c.token=token,
          c.negatives=0),
          c.trigger=text,
          arm(c,
          backoff(c))
        }
      },
      onVisible=()=>{
        if(document.hidden)return;
        for(const c of consumers)c.deferred&&(c.deferred=!1,
        c.negatives=0,
        arm(c,
        c.delay))
      };
      return{
        add(spec){
          const c=Object.assign({
            timer:0,
            negatives:0,
            lastNegative:"",
            token:"",
            trigger:"",
            deferred:!1
          },
          spec);
          consumers.push(c),
          started||(started=!0,
          lastHref=location.href,
          woObserve(onBatch),
          woOn(document,"visibilitychange",onVisible));
          return{
            now(){
              pass(c,
              "")
            }
          }
        }
      }
    })(),
    SITE_BOUNDARY=(()=>{
      const normalize=host=>"function"==typeof regDomain?regDomain(host):String(host||"").trim().toLowerCase(),
      site=host=>{
        return"function"==typeof siteIdentity?siteIdentity(host):normalize(host)
      };
      return{
        site:site,
        same:(left,
        right)=>{
          const a=normalize(left),
          b=normalize(right);
          return!!a&&!!b&&("function"==typeof hostMatchesSite?hostMatchesSite(a,b)||hostMatchesSite(b,a):a===b)
        },
        siblingCandidate:(left,
        right)=>{
          const a=normalize(left),
          b=normalize(right);
          return!!a&&!!b&&a!==b&&!a.endsWith("."+b)&&!b.endsWith("."+a)&&site(a)===site(b)
        },
        normalize:normalize
      }
    })(),
    VERIFICATION_FLOW_POLICY=(()=>{
      const semantic=/(^|[^a-z])(?:captcha|challenge|verification|verify|human)(?:[^a-z]|$)/i,
      frameHosts=()=>{
        const out=[];
        try{
          const frames=Array.from(document.querySelectorAll("iframe[src]")).slice(0,
          24);
          for(const frame of frames){
            const meta=[frame.getAttribute("title"),
            frame.getAttribute("name"),
            frame.getAttribute("aria-label"),
            frame.getAttribute("src")].filter(Boolean).join(" ");
            if(!semantic.test(meta))continue;
            const rect=frame.getBoundingClientRect();
            if(!rect||rect.width<120||rect.height<40)continue;
            const style="function"==typeof getComputedStyle?getComputedStyle(frame):null;
            if(style&&("none"===style.display||"hidden"===style.visibility||"0"===style.opacity))continue;
            const host=new URL(frame.src,
            location.href).hostname;
            host&&out.push(host)
          }

        }
        catch(_){

        }
        return out
      },
      noticeTargetExpected=(targetHost,
      visibleFrameHosts)=>{
        const frames=Array.isArray(visibleFrameHosts)?visibleFrameHosts:[];
        if(!frames.length)return!1;
        return frames.some(host=>SITE_BOUNDARY.same(host,
        targetHost)||SITE_BOUNDARY.siblingCandidate(host,
        targetHost))
      };
      return{
        frameHosts:frameHosts,
        hasVisibleChallenge:()=>!!frameHosts().length,
        fingerprintNoticePoints:hit=>frameHosts().length?0:Number(hit)>=3?40:10,
        noticeTargetExpected:noticeTargetExpected,
        expectsNoticeUrl:url=>{
          try{
            const target=new URL(url,
            location.href);
            return noticeTargetExpected(target.hostname,
            frameHosts())
          }
          catch(_){
            return!1
          }

        }
      }
    })(),
    isGoogleSearchResults=()=>/(^|\.)google\.[a-z.]+$/i.test(location.hostname)&&/^\/(search|webhp)?$/i.test(location.pathname||"/"),
    isBraveSearchResults=()=>/^search\.brave\.com$/i.test(location.hostname)&&/^\/search$/i.test(location.pathname||"/"),
    CRYPTO_ADDR_RE=/\b(0x[a-fA-F0-9]{40}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[a-z0-9]{20,71}|[LM][a-km-zA-HJ-NP-Z1-9]{26,33}|r[0-9a-zA-Z]{24,34}|T[a-zA-Z0-9]{33}|4[0-9AB][0-9a-zA-Z]{93,104})\b/,
    log=(type,
    detail)=>{
      __woEmit({
        type:type,
        detail:detail,
        at:Date.now()
      })
    },
    safeBrowsingThreatText=verdict=>{
      const threats=Array.isArray(verdict&&verdict.threats)?verdict.threats:[];
      return threats.length?threats.map(t=>String(t||"").replace(/_/g,
      " ").toLowerCase()).join(", "):"known dangerous URL"
    },
    urlReputationOn=()=>!0===WO.downloadSafeBrowsing||!0===WO.phishTank||!0===WO.openPhish||!0===WO.abuseIpDb||!0===WO.urlHaus||!0===WO.whoisXml||!0===WO.whoisXmlReputation||!0===WO.whoisXmlThreatIntel,
    urlReputationProvider=verdict=>String(verdict&&verdict.provider||"URL reputation"),
    reputationWarningType=verdict=>"AbuseIPDB"===urlReputationProvider(verdict)?"warned_abuseipdb_server":"warned_url_reputation",
    logReputationWarning=(type,
    verdict,
    fallbackUrl)=>{
      try{
        if(!verdict||!verdict.warning)return;
        log(type||reputationWarningType(verdict),
        {
          matched:verdict.url||fallbackUrl||"",
          provider:urlReputationProvider(verdict),
          ip:verdict.ip||"",
          score:Number(verdict.score||0),
          domain:verdict.domain||"",
          hostOnly:!!verdict.hostOnly,
          urlCount:Number(verdict.urlCount||0),
          onlineUrlCount:Number(verdict.onlineUrlCount||0),
          reputationScore:null!=verdict.reputationScore?Number(verdict.reputationScore):null,
          ageDays:null!=verdict.ageDays?Number(verdict.ageDays):null,
          domainAgeRisk:verdict.domainAgeRisk||"",
          registrar:verdict.registrar||"",
          domainPrivacy:!!verdict.domainPrivacy,
          warningCodes:verdict.warningCodes||[],
          threatTypes:verdict.threatTypes||[],
          total:Number(verdict.total||0),
          threats:verdict.threats||[],
          why:safeBrowsingThreatText(verdict)
        })
      }
      catch(_){

      }

    },
    safeBrowsingPending=new Map;
    try{
      woOn(window,"message",
      e=>{
        const m=__woMessageData(e);
        if(e.source!==window||!m||"wardenone-safe-browsing"!==m.source)return;
        if(null===__woToken||m.token!==__woToken)return;
        const id=String(m.id||"");
        if(!__woVerify("safe-browsing",id+"\n"+JSON.stringify(m.result),m))return;
        const pending=safeBrowsingPending.get(id);
        pending&&(safeBrowsingPending.delete(id),
        pending.resolve(m.result||{
          ok:!1,
          error:"No Safe Browsing response"
        }))
      })
    }
    catch(_){

    }
    const safeBrowsingCheck=(url,
    context,
    timeoutMs)=>{
      if(!urlReputationOn())return Promise.resolve({
        ok:!0,
        enabled:!1,
        hit:!1
      });
      let href="";
      try{
        const u=new URL(String(url||""),
        location.href);
        if("http:"!==u.protocol&&"https:"!==u.protocol)return Promise.resolve({
          ok:!0,
          enabled:!1,
          hit:!1
        });
        u.hash="",
        href=u.href
      }
      catch(_){
        return Promise.resolve({
          ok:!1,
          enabled:!1,
          hit:!1
        })
      }
      return new Promise(resolve=>{
        const id="sb-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2),
        timer=setTimeout(()=>{
          safeBrowsingPending.delete(id),
          resolve({
            ok:!1,
            enabled:!0,
            hit:!1,
            timeout:!0
          })
        },
        timeoutMs||4500);
        safeBrowsingPending.set(id,
        {
          resolve:result=>{
            clearTimeout(timer),
            resolve(result||{
              ok:!1,
              enabled:!0,
              hit:!1
            })
          }

        });
        try{
          document.dispatchEvent(new CustomEvent("wo-safe-browsing-check",
          {
            detail:{
              id:id,
              url:href,
              context:context||"",
              token:__woToken
            }

          }))
        }
        catch(_){
          clearTimeout(timer),
          safeBrowsingPending.delete(id),
          resolve({
            ok:!1,
            enabled:!0,
            hit:!1
          })
        }

      })
    },
    showSafeBrowsingPanel=(title,
    verdict,
    url)=>{
      try{
        const old=document.getElementById("wo-sb-block");
        if(old&&old.remove(),
        !document.body&&!document.documentElement)return;
        const wrap=document.createElement("div");
        wrap.id="wo-sb-block",
        wrap.setAttribute("style",
        "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;box-sizing:border-box!important;max-width:460px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
        const tag=document.createElement("div");
        tag.setAttribute("style",
        "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
        tag.textContent=urlReputationProvider(verdict),
        wrap.appendChild(tag);
        const h=document.createElement("div");
        h.setAttribute("style",
        "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
        h.textContent=title||"Dangerous link blocked",
        wrap.appendChild(h);
        const body=document.createElement("div");
        body.setAttribute("style",
        "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
        body.textContent=urlReputationProvider(verdict)+" says this address is "+safeBrowsingThreatText(verdict)+". WardenOne stopped the action.",
        wrap.appendChild(body);
        const code=document.createElement("div");
        code.setAttribute("style",
        "font-family:ui-monospace,monospace!important;font-size:12px!important;color:#3d2a52!important;word-break:break-all!important;background:#f1e7f8!important;border-radius:8px!important;padding:7px 9px!important;margin:0 0 12px 0!important;"),
        code.textContent=String(url||verdict&&verdict.url||"").slice(0,
        240),
        wrap.appendChild(code);
        const btn=document.createElement("button");
        btn.setAttribute("style",
        "width:100%!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
        btn.textContent="Stay here",
        btn.addEventListener("click",
        ()=>{
          try{
            wrap.remove()
          }
          catch(_){

          }

        }),
        wrap.appendChild(btn),
        (document.body||document.documentElement).appendChild(wrap),
        __woWarn.mark("wo-sb-block",wrap)
      }
      catch(_){

      }

    };
    const PLAYER_ROUTE_RE=/(?:^|[\/_-])(?:watch|episodes?|streams?|videos?|embed|player)(?:[\/_.-]|$)/i,
    PLAYER_FRAMEWORK_SHELL_SELECTOR='.jwplayer,.video-js,.plyr,.plyr__video-wrapper,.plyr__controls,.shaka-video-container,.shaka-controls-container,.shaka-controls-button-panel,[data-shaka-player-container],.dplayer,.art-video-player,.clappr-container',
    PLAYER_SHELL_SELECTOR='[data-player],[data-video],[id="player" i],[id^="player-" i],[id$="-player" i],[class~="player" i],[class~="video-player" i],'+PLAYER_FRAMEWORK_SHELL_SELECTOR,
    PLAYER_PAGE_SELECTOR='video,audio,embed,object,'+PLAYER_SHELL_SELECTOR+',iframe[allow*="autoplay" i],iframe[allowfullscreen],iframe[src*="/embed/" i],iframe[src*="/player/" i]',
    playerShellFor=el=>{
      try{
        return el&&el.closest?el.closest(PLAYER_SHELL_SELECTOR):null
      }
      catch(_){
        return null
      }

    },
    playerFrameworkShellFor=el=>{
      try{
        return el&&el.closest?el.closest(PLAYER_FRAMEWORK_SHELL_SELECTOR):null
      }
      catch(_){
        return null
      }

    },
    playerPageDetected=(()=>{
      let scannedAt=0,
      scanCached=!1;
      return force=>{
        try{
          if(PLAYER_ROUTE_RE.test(location.pathname||""))return!0;
          const now=Date.now();
          if(!force&&scannedAt&&now-scannedAt<300)return scanCached;
          scannedAt=now,
          scanCached=!!document.querySelector(PLAYER_PAGE_SELECTOR);
          return scanCached
        }
        catch(_){
          return!1
        }

      }
    })();
    !function(){
      try{
        const host=location.hostname;
        if(!host||"about:"===location.protocol||"chrome:"===location.protocol)return;
        if(window.top!==window.self)return;
        if(__woAmazonHost.test(host)){
          try{
            sessionStorage.removeItem("__wo_rl_"+host),
            sessionStorage.removeItem("__wo_rlstop_"+host)
          }
          catch(_){

          }
          return
        }
        const KEY="__wo_rl_"+host,
        STOP_KEY="__wo_rlstop_"+host,
        now=Date.now(),
        WINDOW_MS=6e3,
        THRESHOLD=4;
        let isReload=!1;
        try{
          const nav=performance&&performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];
          isReload=!!(nav&&"reload"===nav.type)
        }
        catch(_){

        }
        if(!isReload){
          try{
            sessionStorage.removeItem(KEY),
            sessionStorage.removeItem(STOP_KEY)
          }
          catch(_){

          }
          return
        }
        let stopped=!1;
        try{
          stopped=now-Number(sessionStorage.getItem(STOP_KEY)||0)<WINDOW_MS
        }
        catch(_){

        }
        let hits=[];
        try{
          hits=JSON.parse(sessionStorage.getItem(KEY)||"[]")
        }
        catch(_){
          hits=[]
        }
        hits=hits.filter(t=>now-t<WINDOW_MS),
        hits.push(now);
        try{
          sessionStorage.setItem(KEY,
          JSON.stringify(hits))
        }
        catch(_){

        }
        if(!(hits.length>=THRESHOLD||stopped))return;
        try{
          sessionStorage.setItem(STOP_KEY,
          String(now))
        }
        catch(_){

        }
        try{
          sessionStorage.removeItem(KEY)
        }
        catch(_){

        }
        log("reload_loop_broken",
        {
          host:host
        });
        try{
          window.stop&&window.stop()
        }
        catch(_){

        }
        /* The isolated bridge owns the notice in a closed shadow root. MAIN-world nodes cannot authorize cookie changes
           because pages can forge them. */
        const askBridgeForNotice=()=>{
            try{
              window.postMessage(__woSignedNotice({
                source:"wardenone-reload-loop",
                token:__woToken,
                kind:"reload-loop"
              },
              ""),
              "*")
            }
            catch(_){

            }

          };
        document.body?askBridgeForNotice():woOn(document,"DOMContentLoaded",
        askBridgeForNotice,
          {
            once:!0
          })
      }
      catch(_){

      }

    }
    ();
    const TRACKING_PARAMS=[/^utm_/i,
    /^fbclid$/i,
    /^gclid$/i,
    /^dclid$/i,
    /^msclkid$/i,
    /^mc_eid$/i,
    /^mc_cid$/i,
    /^igshid$/i,
    /^_hsenc$/i,
    /^_hsmi$/i,
    /^yclid$/i,
    /^_openstat$/i,
    /^twclid$/i,
    /^spm$/i],
    toURL=(h,
    b)=>{
      try{
        return new URL(h,
        b||location.href)
      }
      catch{
        return null
      }

    },
    siteKey=h=>{
      return"function"==typeof siteIdentity?siteIdentity(h):regDomain(h)
    },
    sameSite=(a,
    b)=>{
      const ua=toURL(a),
      ub=toURL(b);
      return!(!ua||!ub)&&siteKey(ua.hostname)===siteKey(ub.hostname)
    },
    isFederatedAuthTarget=raw=>{
      try{
        const u=toURL(raw);
        if(!u||"https:"!==u.protocol)return!1;
        const host=regDomain(u.hostname),
        path=(u.pathname+u.search).toLowerCase();
        if(/(^|\.)(accounts\.google\.(?:com|co\.uk)|auth\.openai\.com|oauth2\.googleapis\.com|login\.microsoftonline\.com|login\.live\.com|appleid\.apple\.com|okta\.com|oktacdn\.com|oktapreview\.com|okta-emea\.com|auth0\.com|onelogin\.com|duosecurity\.com|openathens\.net|shibboleth\.net|pingidentity\.com|pingone\.(com|eu|asia|ca)|forgerock\.(io|com)|b2clogin\.com|ciamlogin\.com|amazoncognito\.com)$/.test(host))return!0;
        if(["samlrequest",
        "samlresponse",
        "relaystate",
        "wresult",
        "wctx",
        "wtrealm",
        "id_token",
        "access_token"].some(k=>u.searchParams.has(k)))return!0;
        if(u.searchParams.has("client_id")&&(u.searchParams.has("redirect_uri")||u.searchParams.has("response_type")||u.searchParams.has("scope")))return!0;
        if(u.searchParams.has("code")&&u.searchParams.has("state"))return!0;
        return/(^|\.)(login|auth|sso|idp|identity|accounts?|signin|sts)[.-]/i.test(host)&&/(oauth|openid|saml|authorize|accountchooser|sign[/-]?in|log[/-]?in|federat|callback)/i.test(path)
      }
      catch(_){
        return!1
      }
    },
    isHighRiskNavigationTarget=raw=>{
      try{
        const u=toURL(raw);
        if(!u||!/^https?:$/.test(u.protocol))return!1;
        const host=regDomain(u.hostname),
        text=u.href;
        if((__woConfigStore.grabberDomains||[]).some(d=>host===d||host.endsWith("."+d)))return!0;
        if(/(^|\.)(popads|popcash|propellerads|adsterra|hilltopads|exoclick|trafficjunky|clickadu|ad-maven|admaven|onclickads|popunder[a-z]*|bidvertiser|clickaine|adskeeper|galaksion)\./i.test(host))return!0;
        return/(adurl|popunder|onclickad|affiliate|utm_source=ad|doubleclick|adservice)/i.test(text)&&/\.(zip|mov|cfd|sbs|top|xyz|click|link|rest|quest|cyou|icu|monster|lol)$/i.test(host)
      }
      catch(_){
        return!1
      }
    },
    COPY_CLEAN_GLOBAL=/^(utm_\w*|fbclid|gclid|dclid|msclkid|mc_eid|mc_cid|igshid|igsh|_hsenc|_hsmi|__hssc|__hstc|__hsfp|hsCtaTracking|yclid|_openstat|twclid|ttclid|spm|gclsrc|wbraid|gbraid|srsltid|sca_esv|gad_source|gad_campaignid|gcl_aw|gcl_dc|li_fat_id|_branch_match_id|_branch_referrer|vero_id|vero_conv|_ga|_gl|mkt_tok|epik|rb_clickid|irclickid|irgwc|zanpid|oly_anon_id|oly_enc_id|ml_subscriber|ml_subscriber_hash|mtm_\w*|pk_(campaign|kwd|source|medium)|fb_(action_ids|action_types|ref|source)|soc_src|soc_trk|wicked(id|source)|_kx|elq(track(id)?|campaignid|aid|at)|trk_(contact|msg|module|sid)|at_medium|at_campaign|cmpid|WT\.\w+)$/i,
    COPY_CLEAN_SITES=[[/(^|\.)youtube\.com$|(^|\.)youtu\.be$/i,
    /^(si|feature|pp|embeds_referring_euri|source_ve_path|app|persist_app)$/i],
    [/(^|\.)open\.spotify\.com$/i,
    /^(si|context|nd|_branch_match_id|_branch_referrer)$/i],
    [__woAmazonHost,
    /^(ref|ref_\w*|tag|linkCode|linkId|ascsubtag|creative|creativeASIN|camp|adid|pd_rd_\w+|pf_rd_\w+|qid|sr|srs|crid|sprefix|dib|dib_tag|keywords|content-id|social_share|starsLeft|skipTwisterOG|_encoding|smid|psc)$/i],
    [/(^|\.)(x|twitter)\.com$/i,
    /^(s|t|ref_src|ref_url)$/i],
    [/(^|\.)instagram\.com$/i,
    /^(igsh|igshid|ig_mid|ig_rid)$/i],
    [/(^|\.)tiktok\.com$/i,
    /^(_r|_t|u_code|share_app_id|share_link_id|sender_device|sender_web_id|is_from_webapp|is_copy_url|checksum|tt_from|refer|share_author_id)$/i],
    [/(^|\.)reddit\.com$/i,
    /^(rdt|share_id|ref|ref_source|ref_campaign|correlation_id)$/i],
    [/(^|\.)ebay\.[a-z.]+$/i,
    /^(mkcid|mkevt|mkrid|campid|toolid|customid|mkpid|ssspo|sssrc|ssuid|widget_ver|_trkparms|_trksid)$/i],
    [/(^|\.)aliexpress\.[a-z.]+$/i,
    /^(scm|scm_id|scm-url|pdp_npi|sourceType|gatewayAdapt|aff_\w+|terminal_id|afSmartRedirect|utparam-url)$/i],
    [/(^|\.)linkedin\.com$/i,
    /^(trk|trkInfo|li_fat_id|refId|trackingId|midToken|midSig|trkEmail|lipi)$/i],
    [/(^|\.)facebook\.com$/i,
    /^(__cft__.*|__tn__|mibextid|sfnsn|extid|rdid|paipv|eav|comment_tracking|notif_id|notif_t)$/i],
    [/^(www\.)?google\.[a-z.]+$/i,
    /^(ved|ei|sa|usg|sxsrf|sourceid|gs_lp|gs_lcrp|gs_ssp|aqs|sclient|uact|iflsig|rlz|oq|prmd|biw|bih|opi)$/i]],
    COPY_REDIRECT_SITES=[
      [/(^|\.)google\.[a-z.]+$|(^|\.)googleusercontent\.com$/i,
      /^\/(url|imgres|aclk)$/i,
      ["url",
      "q",
      "adurl"]],
      [/(^|\.)youtube\.com$/i,
      /^\/redirect$/i,
      ["q",
      "url"]],
      [/(^|\.)(facebook|messenger)\.com$|(^|\.)instagram\.com$|(^|\.)l\.facebook\.com$/i,
      /\/(l\.php|flx\/warn\/?)/i,
      ["u"]],
      [/(^|\.)out\.reddit\.com$/i,
      /^\/?/i,
      ["url"]],
      [/(^|\.)reddit\.com$/i,
      /\/out/i,
      ["url"]],
      [/(^|\.)linkedin\.com$/i,
      /^\/safety\/go/i,
      ["url"]],
      [/(^|\.)steamcommunity\.com$/i,
      /^\/linkfilter\//i,
      ["url"]],
      [/(^|\.)duckduckgo\.com$/i,
      /^\/l\//i,
      ["uddg"]],
      [/(^|\.)safelinks\.protection\.outlook\.com$/i,
      /^\/?/i,
      ["url"]]],
    decodeCopyUrlValue=v=>{
      const s=String(v||"").trim();
      if(!s)return"";
      try{
        const d=decodeURIComponent(s);
        if(/^https?:\/\//i.test(d))return d
      }
      catch(_){

      }
      return s
    },
    copyRedirectTarget=u=>{
      try{
        const host=String(u.hostname||"").toLowerCase();
        for(const[hre,
        pre,
        params]of COPY_REDIRECT_SITES){
          if(!hre.test(host)||!pre.test(u.pathname))continue;
          for(const p of params){
            const raw=u.searchParams.get(p);
            if(!raw)continue;
            const candidate=decodeCopyUrlValue(raw);
            if(!/^https?:\/\//i.test(candidate))continue;
            const dest=toURL(candidate);
            if(dest&&/^https?:$/i.test(dest.protocol)&&dest.hostname.toLowerCase()!==host)return dest.toString()
          }
        }
      }
      catch(_){

      }
      return""
    },
    cleanCopyUrl=raw=>{
      try{
        const normalized=String(raw||"").replace(/&amp;/gi,
        "&"),
        u=toURL(normalized);
        if(!u||!/^https?:$/i.test(u.protocol))return raw;
        const redirected=copyRedirectTarget(u);
        if(redirected)return cleanCopyUrl(redirected);
        const host=String(u.hostname||"").toLowerCase();
        let siteRe=null;
        for(const[hre,
        pre]of COPY_CLEAN_SITES)if(hre.test(host)){
          siteRe=pre;
          break
        }
        siteRe&&/^(www\.)?google\./i.test(host)&&/^\/(url|imgres)$/i.test(u.pathname)&&(siteRe=null);
        let changed=!1;
        for(const key of[...u.searchParams.keys()])(TRACKING_PARAMS.some(re=>re.test(key))||COPY_CLEAN_GLOBAL.test(key)||siteRe&&siteRe.test(key))&&(u.searchParams.delete(key),
        changed=!0);
        /* Text fragments can expose selected text. Remove the directive while retaining any preceding section anchor. */
        const textDirective=String(u.hash||"").indexOf(":~:");
        textDirective>=0&&(u.hash=textDirective>1?u.hash.slice(0,
        textDirective):"",
        changed=!0);
        if(__woAmazonHost.test(host)&&/\/ref=[^/?#]*/i.test(u.pathname)){
          u.pathname=u.pathname.replace(/\/ref=[^/?#]*/gi,
          ""),
          changed=!0
        }
        if(__woAmazonHost.test(host)){
          const m=u.pathname.match(/\/(?:[^/?#]+\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?#]|$)/i);
          m&&(u.pathname="/dp/"+m[1],
          changed=!0)
        }
        return changed?u.toString():raw
      }
      catch(_){
        return raw
      }

    },
    cleanCopyText=text=>{
      try{
        const s=String(text||"");
        if(!s||s.length>2e5||-1===s.indexOf("http"))return s;
        return s.replace(/https?:\/\/[^\s<>"')\]]+/g,
        m=>{
          const tail=(m.match(/[.,;:!?]+$/)||[""])[0],
          core=tail?m.slice(0,
          -tail.length):m;
          return cleanCopyUrl(core)+tail
        })
      }
      catch(_){
        return String(text||"")
      }

    },
    REAL={
      reload:location.reload.bind(location),
      assign:location.assign.bind(location),
      back:history.back.bind(history),
      hrefSet:(()=>{
        try{
          const d=Object.getOwnPropertyDescriptor(Location.prototype,
          "href")||Object.getOwnPropertyDescriptor(window.location,
          "href");
          return d&&d.set?d.set.bind(location):null
        }
        catch{
          return null
        }

      })()
    },
    realGoBack=()=>{
      if(WO.__frozen=!1,
      history.length>1)try{
        return void REAL.back()
      }
      catch{

      }
      (url=>{
        if(WO.__frozen=!1,
        REAL.hrefSet)try{
          return void REAL.hrefSet(url)
        }
        catch{

        }
        try{
          REAL.assign(url)
        }
        catch{
          location.href=url
        }

      })("about:blank")
    },
    S=(el,
    css)=>(el.setAttribute("style",
    css),
    el),
    buildOverlay=(id,
    bg)=>{
      const host=document.createElement("div");
      return __woLastOverlay=host,
      host.id=id,
      S(host,
      "all:initial!important;position:fixed!important;inset:0!important;top:0!important;left:0!important;right:0!important;bottom:0!important;width:100vw!important;height:100vh!important;z-index:2147483647!important;margin:0!important;padding:24px!important;box-sizing:border-box!important;background:"+bg+"!important;display:flex!important;align-items:center!important;justify-content:center!important;font-family:system-ui,-apple-system,sans-serif!important;visibility:visible!important;opacity:1!important;transform:none!important;"),
      host
    },
    oDiv=(parent,
    css,
    text)=>{
      const d=document.createElement("div");
      return S(d,
      css),
      null!=text&&(d.textContent=String(text)),
      parent.appendChild(d),
      d
    },
    oTextDiv=(parent,
    css,
    text)=>{
      const d=document.createElement("div");
      return S(d,
      css),
      d.textContent=null==text?"":String(text),
      parent.appendChild(d),
      d
    },
    appendText=(parent,
    text)=>(parent.appendChild(document.createTextNode(String(null==text?"":text))),
    parent),
    appendBold=(parent,
    text)=>{
      const b=document.createElement("b");
      return b.textContent=String(null==text?"":text),
      parent.appendChild(b),
      b
    },
    clearNode=node=>{
      try{
        for(;
        node&&node.firstChild;
        )node.removeChild(node.firstChild)
      }
      catch(_){

      }
      return node
    },
    svgNode=(tag,
    attrs)=>{
      const n=document.createElementNS("http://www.w3.org/2000/svg",
      tag);
      return Object.keys(attrs||{

      }).forEach(k=>n.setAttribute(k,
      attrs[k])),
      n
    },
    appendShieldSvg=(parent,
    kind)=>{
      const svg=svgNode("svg",
      {
        width:"check-soft"===kind?"19":"20",
        height:"check-soft"===kind?"19":"20",
        viewBox:"0 0 24 24",
        fill:"none"
      });
      if("check-soft"===kind)svg.appendChild(svgNode("path",
      {
        d:"M12 2.5c2.6 1.4 5 1.8 7 1.9.3 4.9-.6 11.3-7 15.1C5.6 15.7 4.7 9.3 5 4.4c2 0 4.4-.5 7-1.9z",
        fill:"#fff",
        "fill-opacity":"0.25"
      })),
      svg.appendChild(svgNode("path",
      {
        d:"M8.3 12.2l2.6 2.6 5-5.6",
        stroke:"#fff",
        "stroke-width":"2.2",
        "stroke-linecap":"round",
        "stroke-linejoin":"round"
      }));
      else svg.appendChild(svgNode("path",
      {
        d:"M12 3l7 3v5c0 4.2-2.9 7.4-7 8.5-4.1-1.1-7-4.3-7-8.5V6l7-3z",
        fill:"#fff",
        opacity:"0.95"
      })),
      svg.appendChild(svgNode("path",
      {
        d:"check"===kind?"M9 12l2 2 4-4.5":"M12 7v6",
        stroke:"#b06ad4",
        "stroke-width":"2",
        "stroke-linecap":"round",
        "stroke-linejoin":"check"===kind?"round":""
      })),
      "alert"===kind&&svg.appendChild(svgNode("circle",
      {
        cx:"12",
        cy:"16",
        r:"1.25",
        fill:"#b06ad4"
      }));
      return parent.appendChild(svg),
      svg
    },
    oBtn=(parent,
    css,
    text,
    onClick)=>{
      const b=document.createElement("button"),
      fire=e=>{
        try{
          e&&e.preventDefault(),
          e&&e.stopPropagation()
        }
        catch(_){

        }
        try{
          "function"==typeof onClick&&onClick(e)
        }
        catch(_){

        }

      };
      return b.type="button",
      "string"==typeof text&&"x"===text.toLowerCase()&&(b.setAttribute("aria-label",
      "Close notification"),
      b.title="Close"),
      S(b,
      "all:unset!important;box-sizing:border-box!important;cursor:pointer!important;pointer-events:auto!important;touch-action:manipulation!important;user-select:none!important;display:inline-block!important;text-align:center!important;"+css),
      b.textContent=text,
      b.addEventListener("click",
      fire,
      !0),
      parent.appendChild(b),
      b
    },
    /* Apply focus outlines inline: the host/button resets use inline !important declarations.
       A stylesheet cannot override them. Use currentColor so forced-colors mode keeps the outline. */
    woFocusRing=host=>{
      let painted=null;
      const drop=()=>{
        if(!painted)return;
        try{
          painted.style.removeProperty("outline"),
          painted.style.removeProperty("outline-offset")
        }
        catch(_){

        }
        painted=null
      },
      paint=el=>{
        if(drop(),
        !el||!el.style)return;
        /* The surrounding text color contrasts with the card; a filled button's own text color may not. */
        let color="currentColor";
        try{
          color=getComputedStyle(el.parentElement).color||color
        }
        catch(_){

        }
        try{
          el.style.setProperty("outline",
          "3px solid "+color,
          "important"),
          el.style.setProperty("outline-offset",
          "2px",
          "important"),
          painted=el
        }
        catch(_){

        }

      },
      /* :focus-visible is the browser's own answer to "did a keyboard put focus here?", so ask
         it rather than reimplementing the heuristic. A mouse click should not leave a ring. */
      onIn=e=>{
        const target=e&&e.target;
        let visible=!0;
        try{
          visible=!target.matches||target.matches(":focus-visible")
        }
        catch(_){

        }
        visible?paint(target):drop()
      },
      onOut=()=>drop();
      try{
        host.addEventListener("focusin",
        onIn,
        !0),
        host.addEventListener("focusout",
        onOut,
        !0)
      }
      catch(_){

      }
      return{
        paint:paint,
        release(){
          drop();
          try{
            host.removeEventListener("focusin",
            onIn,
            !0),
            host.removeEventListener("focusout",
            onOut,
            !0)
          }
          catch(_){

          }

        }

      }

    },
    /* Focus the safe action first and keep Escape from dismissing blocker dialogs.
       release() removes the Tab trap and restores focus on every close path. */
    woDialog=(host,
    box,
    opts)=>{
      const o=opts||{

      },
      focusables=()=>{
        try{
          return Array.prototype.slice.call(box.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')).filter(n=>!n.disabled&&!n.hidden&&n.getAttribute('aria-hidden')!=="true"&&n.getAttribute('tabindex')!=="-1"&&(!n.getClientRects||n.getClientRects().length>0))
        }
        catch(_){
          return[]
        }

      };
      let restoreTo=null,
      trap=null,
      ring=null;
      try{
        ring=woFocusRing(host),
        box.setAttribute("role",
        "alertdialog"),
        box.setAttribute("aria-modal",
        "true"),
        o.label&&box.setAttribute("aria-label",
        String(o.label)),
        o.description&&box.setAttribute("aria-description",
        String(o.description)),
        host.setAttribute("tabindex",
        "-1");
        try{
          restoreTo=document.activeElement
        }
        catch(_){
          restoreTo=null
        }
        const list=focusables(),
        first=list[0]||host;
        /* The dialog took focus without being asked to, so show where it went. From here on the
           ring follows :focus-visible, which is what keeps a mouse click from leaving one. */
        first&&first.focus&&first.focus(),
        list.length&&ring.paint(first),
        trap=e=>{
          if(!e||"Tab"!==e.key)return;
          const inside=focusables();
          if(!inside.length)return void e.preventDefault();
          const firstEl=inside[0],
          lastEl=inside[inside.length-1];
          let active=null;
          try{
            active=document.activeElement
          }
          catch(_){

          }
          let move=null;
          if(e.shiftKey&&(active===firstEl||!active))move=lastEl;
          else if(!e.shiftKey&&active===lastEl)move=firstEl;
          if(!move)return;
          e.preventDefault();
          try{
            move.focus()
          }
          catch(_){

          }

        },
        host.addEventListener("keydown",
        trap,
        !0)
      }
      catch(_){

      }
      return()=>{
        if(trap){
          try{
            host.removeEventListener("keydown",
            trap,
            !0)
          }
          catch(_){

          }
          trap=null
        }
        if(ring){
          try{
            ring.release()
          }
          catch(_){

          }
          ring=null
        }
        const back=restoreTo;
        restoreTo=null;
        if(back&&back.focus&&back.isConnected)try{
          back.focus()
        }
        catch(_){

        }

      }

    },
    /* The blocker stylesheet must never outlive its overlay, or it leaves an inescapable black page.
       Cancel queued self-heal frames during teardown and remove the style after a failed repaint. */
    mountBlocker=(id,
    paint)=>{
      let gone=!1,
      obs=null,
      scheduled=0,
      hostEl=null,
      styleEl=null;
      const styleId=id+"-style",
      ensureStyle=()=>{
        if(styleEl&&styleEl.isConnected)return;
        const st=document.createElement("style");
        st.id=styleId,
        st.textContent="html > body > *:not(#"+id+"){display:none!important;visibility:hidden!important}body{overflow:hidden!important;background:#0a0a0f!important}#"+id+"{display:flex!important;visibility:visible!important}",
        (document.head||document.documentElement).appendChild(st),
        styleEl=st
      },
      dropStyle=()=>{
        if(styleEl){
          try{
            styleEl.remove()
          }
          catch(_){

          }
          styleEl=null
        }

      },
      ensureOverlay=()=>{
        /* A page can plant <div id="rg-phish-block">; check owned node identity before hiding the page beneath it. */
        if(hostEl&&hostEl.isConnected)return;
        if(hostEl){
          /* Removed rather than never built: put the SAME node back. Nothing is rebuilt, so the
             repair costs one appendChild and there is no reason to ration it. */
          try{
            return void(document.body||document.documentElement).appendChild(hostEl)
          }
          catch(_){

          }

        }
        __woLastOverlay=null;
        try{
          paint()
        }
        catch(_){

        }
        hostEl=__woLastOverlay,
        __woLastOverlay=null
      };
      ensureStyle(),
      ensureOverlay();
      /* Do not hide the page unless paint() mounted the owned overlay successfully. */
      if(!hostEl)dropStyle();
      const check=()=>{
        scheduled=0;
        if(gone)return;
        if(!hostEl||!hostEl.isConnected||!styleEl||!styleEl.isConnected){
          ensureStyle(),
          ensureOverlay();
          if(!hostEl)dropStyle()
        }

      };
      try{
        obs=__woObserver(()=>{
          scheduled||(scheduled=requestAnimationFrame(check))
        }),
        obs.observe(document.documentElement,
        {
          childList:!0,
          subtree:!0
        })
      }
      catch(_){

      }
      /* Keep self-healing active for the blocker’s full lifetime; a timeout would let hostile pages remove it later. */
      return()=>{
        gone=!0;
        if(scheduled){
          try{
            cancelAnimationFrame(scheduled)
          }
          catch(_){

          }
          scheduled=0
        }
        try{
          obs&&obs.disconnect()
        }
        catch(_){

        }
        if(hostEl){
          try{
            hostEl.remove()
          }
          catch(_){

          }
          hostEl=null
        }
        dropStyle(),
        WO.__frozen=!1
      }

    };
    if(WO.gateAdultSites&&Array.isArray(WO.adultDomains)&&WO.adultDomains.length){
      const here=regDomain(location.hostname),
      onList=WO.adultDomains.find(d=>here===d||here.endsWith("."+d));
      let heuristicHit=!1,
      heuristicReasons=[];
      if(WO.adultHeuristics&&!onList){
        let score=__woAdultHostScore(here,
        heuristicReasons);
        const checkTitle=()=>{
          try{
            const t=(document.title||"").toLowerCase();
            if(/(porn|hentai|xxx|nsfw|sex videos?|free porn|adult videos?|live cams?|camgirls?)/i.test(t))return 4
          }
          catch{

          }
          return 0
        };
        /* Search-result titles reflect the query, not the search engine's content category. */
        const onSearchResults=searchResultsHost;
        /* A suggestive title only corroborates domain evidence; search/news titles alone must not reach the gate. */
        score>0&&(score+=checkTitle()),
        onSearchResults||(score>=4?heuristicHit=!0:score>=1&&woOn(document,"DOMContentLoaded",
        ()=>{
          if(WO.__adultGateShown)return;
          const extra=checkTitle();
          score+extra>=4&&maybeGateAdult(!0,
          heuristicReasons.concat("explicit title"))
        }))
      }
      let adultReaskForceHeuristic=!1,
      adultReaskReasons=heuristicReasons;
      function armAdultGateReask(forceHeuristic,
      reasonsIn){
        adultReaskForceHeuristic=!!forceHeuristic,
        adultReaskReasons=reasonsIn||heuristicReasons,
        WO.__adultGateReaskBound||(WO.__adultGateReaskBound=!0,
        woOn(window,"pagehide",
        ()=>{
          WO.__adultGateAllowedThisPage=!1,
          WO.__adultGateShown=!1
        }),
        woOn(window,"pageshow",
        e=>{
          e.persisted&&(WO.__adultGateAllowedThisPage=!1,
          WO.__adultGateShown=!1,
          setTimeout(()=>maybeGateAdult(adultReaskForceHeuristic,
          adultReaskReasons),
          0))
        }))
      }
      function maybeGateAdult(forceHeuristic,
      reasonsIn){
        if(WO.__adultGateShown)return;
        let refHost="";
        try{
          refHost=document.referrer?regDomain(new URL(document.referrer).hostname):""
        }
        catch{

        }
        const cameFromElsewhere=refHost&&refHost!==here&&!here.endsWith("."+refHost)&&!refHost.endsWith("."+here);
        if(!0!==WO.__adultGateAllowedThisPage&&!__woAdultResumed&&!__woAdultAccepted()&&(cameFromElsewhere||!refHost||__woAdultPending()||__woAdultVeil.rapid())){
          armAdultGateReask(forceHeuristic,
          reasonsIn),
          WO.__frozen=!0;
          const CARD="background:rgba(250,243,253,.94)!important;color:#3d2a52!important;max-width:560px!important;width:100%!important;border:1px solid rgba(176,106,212,.28)!important;border-radius:20px!important;padding:30px!important;text-align:left!important;backdrop-filter:blur(20px) saturate(1.25)!important;-webkit-backdrop-filter:blur(20px) saturate(1.25)!important;box-shadow:0 24px 70px rgba(80,30,110,.4)!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;",
          TITLE_ROW="display:flex!important;align-items:center!important;gap:11px!important;margin:0 0 10px 0!important;",
          BADGE="flex:none!important;width:38px!important;height:38px!important;border-radius:11px!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;display:flex!important;align-items:center!important;justify-content:center!important;box-shadow:0 6px 16px rgba(176,106,212,.4)!important;",
          H1="font-size:19px!important;font-weight:700!important;color:#2d1b40!important;margin:0!important;font-family:Quicksand,system-ui,sans-serif!important;",
          SUB="color:#7a5f93!important;margin:0 0 10px 0!important;font-size:13.5px!important;line-height:1.55!important;font-family:Nunito,system-ui,sans-serif!important;",
          HOSTBOX="font-family:ui-monospace,monospace!important;font-size:12px!important;color:#5a4570!important;background:rgba(176,106,212,.08)!important;border:1px solid rgba(176,106,212,.2)!important;border-radius:10px!important;padding:10px 12px!important;margin:8px 0 14px 0!important;display:block!important;word-break:break-all!important;",
          BTNROW="display:flex!important;gap:10px!important;margin-top:20px!important;justify-content:flex-start!important;flex-wrap:wrap!important;",
          BLEAVE="background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,system-ui,sans-serif!important;box-shadow:0 6px 16px rgba(176,106,212,.35)!important;",
          BGO="background:rgba(176,106,212,.12)!important;color:#7a5f93!important;border:1px solid rgba(176,106,212,.25)!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,system-ui,sans-serif!important;",
          FINE="color:#a98fc0!important;font-size:11px!important;margin-top:14px!important;line-height:1.4!important;font-family:Nunito,system-ui,sans-serif!important;";
          let teardown=null,
          release=null;
          const paint=()=>{
            const host=buildOverlay("rg-adult-gate",
            "rgba(38,20,54,.55)"),
            card=oDiv(host,
            CARD),
            titleRow=oDiv(card,
            TITLE_ROW);
            appendShieldSvg(oDiv(titleRow,
            BADGE),
            "alert"),
            oDiv(titleRow,
            H1,
            "Adult site ahead");
            const msg=oDiv(card,
            SUB,
            "WardenOne paused this adult (18+) site before it loaded.");
            let fine=null;
            cameFromElsewhere&&(appendText(msg,
            " You came here from "),
            appendBold(msg,
            refHost),
            appendText(msg,
            ".")),
            oTextDiv(card,
            HOSTBOX,
            here),
            oDiv(card,
            SUB,
            "If you didn't mean to come here, leave now.");
            const btns=oDiv(card,
            BTNROW);
            oBtn(btns,
            BLEAVE,
            "Take me back",
            ()=>{
              teardown&&teardown(),
              realGoBack()
            }),
            oBtn(btns,
            BGO,
            "I'm sure, continue",
            ()=>{
              WO.__adultGateAllowedThisPage=!0,
              __woAdultSetPending(!1),
              teardown&&teardown(),
              resumeMedia();
              try{
                sessionStorage.setItem(__WO_ADULT_OK_KEY,
                "1")
              }
              catch(_){

              }
              /* The card stopped this page loading, so the reader's yes is what starts it. */
              if(__woAdultVeil.stopped()){
                try{
                  REAL.reload()
                }
                catch(_){

                }

              }

            }),
            fine=oDiv(card,
            FINE,
            "WardenOne asks before every adult site, so nothing explicit opens by surprise.");
            /* The worker saw how this tab arrived: a redirect is named as one, a visit the reader chose is not. */
            __woBackgroundRequest({
              kind:"adult-arrival"
            },
            res=>{
              try{
                if(!res||!res.ok||!msg.isConnected)return;
                if("redirect"===res.how){
                  msg.textContent="WardenOne paused this adult (18+) site before it loaded. A redirect brought you here",
                  /* A reload of this same site is not somewhere the reader came "from". */
                  cameFromElsewhere&&(appendText(msg,
                  " from "),
                  appendBold(msg,
                  refHost)),
                  appendText(msg,
                  ", not a page you opened yourself."),
                  fine.textContent="Shown because a redirect brought you here."
                }
                else if("chosen"===res.how){
                  msg.textContent="You are opening an adult (18+) site",
                  cameFromElsewhere&&(appendText(msg,
                  " from a link on "),
                  appendBold(msg,
                  refHost)),
                  appendText(msg,
                  "."),
                  fine.textContent="WardenOne asks before every adult site. Turn this off with Warn before adult sites in Settings."
                }
              }
              catch(_){

              }
            },
            2000);
            document.documentElement.appendChild(host),
            release=woDialog(host,
            card,
            {
              label:"WardenOne adult-site warning",
              description:"This adult site was paused before it loaded. Go back, or continue if you meant to come here."
            })
          };
          /* Nothing plays behind the card: media that starts is paused, and resumes when the reader continues. */
          let holdingMedia=!0;
          const heldMedia=new Set,
          holdMedia=m=>{
            try{
              holdingMedia&&m&&/^(VIDEO|AUDIO)$/.test(m.tagName)&&!m.paused&&(m.pause(),
              heldMedia.add(m))
            }
            catch(_){

            }

          },
          resumeMedia=()=>{
            holdingMedia=!1,
            heldMedia.forEach(m=>{
              try{
                const p=m.isConnected&&m.paused?m.play():null;
                p&&p.catch&&p.catch(()=>{})
              }
              catch(_){

              }

            }),
            heldMedia.clear()
          };
          woOn(document,"play",e=>holdMedia(e.target),!0),
          woOn(document,"playing",e=>holdMedia(e.target),!0);
          try{
            document.querySelectorAll("video,audio").forEach(holdMedia)
          }
          catch(_){

          }
          const stopAdultGate=mountBlocker("rg-adult-gate",
          paint);
          teardown=()=>{
            release&&release(),
            release=null,
            stopAdultGate()
          },
          WO.__adultGateShown=!0,
          __woAdultSetPending(!0),
          __woAdultVeil.stopLoad(),
          log("gated_adult_site",
          {
            host:here,
            from:refHost||"(none)",
            via:onList?"list":"heuristic",
            reasons:onList?["known adult domain"]:reasonsIn||heuristicReasons
          })
        }

      }
      (onList||heuristicHit)&&maybeGateAdult(!1,
      heuristicReasons)
    }
    /* The gate has decided: its blocker now hides the page, or nothing needs hiding. */
    __woAdultVeil.release();
    /* ---- hyperlink auditing --------------------------------------------------
       Remove ping independently of destination lists: href drives navigation and ping only sends a beacon. */
    let pingStripCount=0;
    const stripPingAttr=el=>{
      try{
        if(!el||!el.hasAttribute||!el.hasAttribute("ping"))return!1;
        el.removeAttribute("ping");
        /* Capped like every other counted event here: the log is a record that this
           happens on a site, not a tally of every link on it. */
        return++pingStripCount<=20&&log("stripped_link_ping",
        {

        }),
        !0
      }
      catch(_){
        return!1
      }

    },
    scrubDomLink=el=>{
      try{
        if(!WO.unshimLinks||!el||!el.tagName)return;
        ("A"===el.tagName||"AREA"===el.tagName)&&stripPingAttr(el)

      }
      catch(_){

      }

    },
    sweepDomLinks=root=>{
      try{
        if(!WO.unshimLinks)return;
        /* a[ping] as well as a[href]: the attribute is legal without an href, and a
           link with only a ping is a beacon wearing a link's clothes. */
        (root||document).querySelectorAll("a[ping],area[ping]").forEach(scrubDomLink)
      }
      catch(_){

      }

    };
    __woAfterParse(()=>sweepDomLinks(document));
    try{
      woObserve((muts,added,roots)=>{
        /* sweepDomLinks already gated on exactly this; scrubDomLink is a no-op
           without it too. Gating the loop skips the walk as well as the scan. */
        if(!WO.unshimLinks)return;
        for(let i=0;
        i<added.length;
        i++)scrubDomLink(added[i]);
        for(let i=0;
        i<roots.length;
        i++)if(__woFirstElementChild(roots[i]))sweepDomLinks(roots[i])
      }),
      woOn(document,"wo-config-change",
      ()=>sweepDomLinks(document))
    }
    catch(_){

    }
    /* Catch late ping attributes at mousedown and click capture without observing all attributes.
       The click pass removes values re-added by page mousedown handlers before Chrome sends the ping. */
    try{
      const stripPingOnClick=e=>{
        try{
          if(!WO.unshimLinks)return;
          const t=e&&e.target;
          if(!t||!t.closest)return;
          const a=t.closest("a[ping],area[ping]");
          a&&stripPingAttr(a)
        }
        catch(_){

        }

      };
      for(const ev of["mousedown","click"])woOn(document,
      ev,
      stripPingOnClick,
      {
        capture:!0,
        passive:!0
      })
    }
    catch(_){

    }
    /* Clean SPA history updates before pushState/replaceState records them.
       Use only global tracking parameters; clipboard-only site rules, path
       changes and redirects can alter the running app's state. */
    let historyCleanCount=0;
    const cleanHistoryUrl=raw=>{
      try{
        const u=toURL(raw);
        if(!u||!/^https?:$/i.test(u.protocol))return null;
        const removed=[];
        for(const key of[...u.searchParams.keys()])(TRACKING_PARAMS.some(re=>re.test(key))||COPY_CLEAN_GLOBAL.test(key))&&(u.searchParams.delete(key),
        removed.push(key));
        /* Return null when unchanged so native callers retain their original argument, including relative URLs. */
        return removed.length?{
          url:u.toString(),
          removed:removed
        }:null
      }
      catch(_){
        return null
      }

    },
    patchHistoryClean=name=>{
      try{
        const real=history&&history[name];
        if("function"!=typeof real||real.__wardenoneUrlClean)return;
        history[name]=Object.assign(function(state,
        title,
        url){
          try{
            /* Re-read the switch on every call rather than trusting the one that
            installed this. Turning link cleaning off has to take effect on the
            page that is already open, not on the next one. */
            if(!1!==WO.enabled&&WO.stripTrackingParams&&arguments.length>=3&&null!=url){
              const hit=cleanHistoryUrl(url);
              if(hit)return++historyCleanCount<=20&&log("cleaned_history_url",
              {
                /* Names only. Which parameters a tracker uses is worth showing;
                   what it put in them is the reader's business. */
                params:hit.removed.slice(0,
                8)
              }),
              real.call(this,
              state,
              title,
              hit.url)
            }

          }
          catch(_){

          }
          return real.apply(this,
          arguments)
        },
        {
          __wardenoneUrlClean:!0
        })
      }
      catch(_){

      }

    };
    !1!==WO.enabled&&WO.stripTrackingParams&&(patchHistoryClean("pushState"),
    patchHistoryClean("replaceState"));
    try{
      /* Native Copy link address emits no page copy event. The extension menu uses this handle and validates the returned
         host before writing to the clipboard. */
      window.__wardenOneCleanCopyUrl=raw=>cleanCopyUrl(String(raw||""));
      let cleanCopyLogCount=0;
      const noteCleanCopy=()=>{
        ++cleanCopyLogCount<=20&&log("cleaned_copied_link",
        {

        })
      };
      /* Capture on window so page copy handlers cannot bypass cleaning with stopPropagation. */
      woOn(window,"copy",
      e=>{
        try{
          if(!0!==WO.cleanCopyLinks)return;
          const cd=e.clipboardData;
          if(!cd)return;
          let text="";
          if(e.defaultPrevented){
            try{
              text=String(cd.getData("text/plain")||"")
            }
            catch(_){
              text=""
            }
            if(!text)return
          }
          else{
            const ae=document.activeElement;
            if(ae&&/^(INPUT|TEXTAREA)$/.test(ae.tagName||"")&&"number"==typeof ae.selectionStart&&ae.selectionEnd>ae.selectionStart)text=String(ae.value||"").slice(ae.selectionStart,
            ae.selectionEnd);
            else text=String(document.getSelection?document.getSelection():"")
          }
          if(!text||-1===text.indexOf("http"))return;
          const cleaned=cleanCopyText(text);
          cleaned!==text&&(cd.setData("text/plain",
          cleaned),
          e.preventDefault(),
          noteCleanCopy())
        }
        catch(_){

        }

      },
      !0);
      if(navigator.clipboard&&navigator.clipboard.writeText){
        const realCleanWT=navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText=function(text){
          try{
            if(!0===WO.cleanCopyLinks&&"string"==typeof text){
              const cleaned=cleanCopyText(text);
              if(cleaned!==text)return noteCleanCopy(),
              realCleanWT(cleaned)
            }

          }
          catch(_){

          }
          return realCleanWT(text)
        }

      }

    }
    catch(_){

    }
    let lastGestureAt=0,
    gestureSpent=!1,
    lastLoginIntentAt=0;
    const gestureWindowMs=()=>Number(__woConfigStore.gestureWindowMs)||2400,
    loginIntentFresh=()=>Date.now()-lastLoginIntentAt<Math.max(gestureWindowMs()*4,
    8e3);
    function markGesture(e){
      if(e&&e.isTrusted){
        lastGestureAt=Date.now(),
        gestureSpent=!1;
        if("keydown"===e.type){
          const __k=e.key;
          if(__k&&"Enter"!==__k&&" "!==__k&&"Spacebar"!==__k)return
        }
        try{
          const el=e.target&&e.target.closest?e.target.closest("a,button,input,[role='button'],[tabindex]"):e.target,
          txt=[el&&(el.textContent||""),
          el&&el.getAttribute&&el.getAttribute("aria-label"),
          el&&el.getAttribute&&el.getAttribute("title"),
          el&&el.getAttribute&&el.getAttribute("value"),
          el&&el.id,
          el&&"string"==typeof el.className?el.className:""].filter(Boolean).join(" ").toLowerCase();
          /\b(continue\s+with\s+google|google|oauth|sso|log\s*in|login|sign\s*in|signin|account|verify|verification|authorize|microsoft|apple|github|facebook|spotify)\b/.test(txt)&&(lastLoginIntentAt=lastGestureAt)
        }
        catch(_){

        }

      }

    }
    function freshGesture(){
      return Date.now()-lastGestureAt<gestureWindowMs()&&!gestureSpent
    }
    /* Prompt presence is not consumed like a navigation gesture: one interaction can precede multiple native permission
       checks. */
    function recentPresence(ms){
      return Date.now()-lastGestureAt<ms
    }
    function spendGesture(){
      gestureSpent=!0
    }
    ["pointerdown",
    "mousedown",
    "click",
    "auxclick",
    "keydown",
    "touchstart",
    "touchend"].forEach(ev=>woOn(window,ev,
    markGesture,
    !0));
    if(WO.blockMetaRefresh){
      const META_REFRESH_SELECTOR='meta[http-equiv="refresh" i]',
      disableMetaRefresh=m=>{
        try{
          const c=m.getAttribute("content")||"",
          match=/url\s*=\s*(.+)$/i.exec(c);
          if(match){
            const dest=match[1].trim().replace(/^['"]|['"]$/g,
            "");
            !WO.__frozen&&(sameSite(location.href,
            dest)||isFederatedAuthTarget(dest)||!isHighRiskNavigationTarget(dest))||(m.setAttribute("data-wo-disabled",
            c),
            m.removeAttribute("content"),
            log("blocked_meta_refresh",
            {
              content:c,
              url:dest,
              frozen:!!WO.__frozen
            }))
          }

        }
        catch(_){

        }

      },
      killMeta=(muts,added,roots)=>{
        /* Audit the full document once, then inspect only added outermost subtrees for refresh elements; unrelated text
           churn needs no rescan. */
        if(!muts)return void document.querySelectorAll(META_REFRESH_SELECTOR).forEach(disableMetaRefresh);
        for(let i=0;i<roots.length;i++){
          const root=roots[i];
          root.matches&&root.matches(META_REFRESH_SELECTOR)&&disableMetaRefresh(root),
          root.querySelectorAll(META_REFRESH_SELECTOR).forEach(disableMetaRefresh)
        }

      },
      auditMetaAttributes=muts=>{
        for(let i=0;i<muts.length;i++){
          const target=muts[i]&&muts[i].target;
          target&&target.matches&&target.matches(META_REFRESH_SELECTOR)&&disableMetaRefresh(target)
        }

      };
      killMeta(),
      woObserve(killMeta);
      try{
        const watchMetaAttributes=()=>{
          const root=document.documentElement;
          if(!root)return;
          __woObserver(auditMetaAttributes).observe(root,
          {
            attributes:!0,
            subtree:!0,
            attributeFilter:["http-equiv",
            "content"]
          })
        };
        document.documentElement?watchMetaAttributes():woOn(document,"DOMContentLoaded",
        watchMetaAttributes,
        {
          once:!0
        })
      }
      catch(_){

      }

    }
    if(WO.detectRedirectChains){
      const ABUSE_TLDS=/\.(cfd|sbs|icu|top|xyz|click|link|rest|cyou|cam|monster|quest|host|store|online|site|shop|fit|makeup|skin|hair|lol|bond|autos|boats|christmas|beauty)$/i,
      HOSTWORDS=/(storage|generate|download|file|redirect|track|click|landing|offer|cdn|fetch|deliver|secure|verify|gate|link|go)\w*\d/i,
      RANDOMISH_LABEL=/^[a-z]{3,}[0-9a-f]{2,}$|^[a-z]+\d+[a-z]*$/i,
      PAYLOAD_PARAMS=["data",
      "d",
      "p",
      "q",
      "r",
      "payload",
      "s",
      "token"],
      STEP_KEYS=["redirectStep",
      "redirectstep",
      "step",
      "hop",
      "stage",
      "count",
      "n"];
      function countRandomishLabels(host){
        const labels=String(host).toLowerCase().split("."),
        body=labels.slice(0,
        Math.max(1,
        labels.length-1));
        let n=0;
        for(const l of body)RANDOMISH_LABEL.test(l)&&/\d/.test(l)&&n++;
        return n
      }
      function decodeB64Json(s){
        try{
          let t=String(s).replace(/-/g,
          "+").replace(/_/g,
          "/");
          for(;
          t.length%4;
          )t+="=";
          const txt=atob(t);
          return JSON.parse(txt)
        }
        catch{
          return null
        }

      }
      function chainSignal(){
        const u=toURL(location.href);
        if(!u)return null;
        let score=0;
        const reasons=[];
        ABUSE_TLDS.test(u.hostname)&&(score+=2,
        reasons.push("abuse-TLD host")),
        HOSTWORDS.test(u.hostname)&&(score+=2,
        reasons.push("redirect-themed hostname"));
        const randCount=countRandomishLabels(u.hostname);
        randCount>=2?(score+=3,
        reasons.push("multiple random-looking host labels")):1===randCount&&(score+=1,
        reasons.push("random-looking host label"));
        let payload=null;
        for(const p of PAYLOAD_PARAMS){
          const v=u.searchParams.get(p);
          if(v&&v.length>16){
            const obj=decodeB64Json(v);
            if(obj&&"object"==typeof obj){
              payload=obj,
              score+=2,
              reasons.push("base64 JSON payload"),
              STEP_KEYS.some(k=>k in obj)&&(score+=3,
              reasons.push("hop-step counter"));
              break
            }

          }

        }
        return score>=5?{
          score:score,
          reasons:reasons,
          payload:payload,
          host:u.hostname
        }
        :null
      }
      const sig=chainSignal();
      if(sig){
        const navigationStopped=__woRedirectChainControl.arm();
        WO.__frozen=!0,
        document.querySelectorAll('meta[http-equiv="refresh" i]').forEach(m=>{
          m.setAttribute("data-wo-disabled",
          m.getAttribute("content")||""),
          m.removeAttribute("content")
        }),
        log("blocked_redirect_chain",
        {
          host:sig.host,
          reasons:sig.reasons,
          payload:sig.payload
        });
        const next=sig.payload&&(sig.payload.next||sig.payload.url||sig.payload.dest||sig.payload.redirect);
        let teardown=null,
        release=null;
        const paint=()=>{
          const host=buildOverlay("rg-interstitial",
          "rgba(38,20,54,.55)"),
          card=oDiv(host,
          "background:rgba(250,243,253,.92)!important;color:#3d2a52!important;max-width:560px!important;width:100%!important;border:1px solid rgba(176,106,212,.28)!important;border-radius:20px!important;padding:30px!important;backdrop-filter:blur(20px) saturate(1.3)!important;-webkit-backdrop-filter:blur(20px) saturate(1.3)!important;box-shadow:0 24px 70px rgba(80,30,110,.4)!important;font-family:Quicksand,system-ui,sans-serif!important;"),
          titleRow=oDiv(card,
          "display:flex!important;align-items:center!important;gap:11px!important;margin:0 0 8px 0!important;");
          appendShieldSvg(oDiv(titleRow,
          "flex:none!important;width:38px!important;height:38px!important;border-radius:11px!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;display:flex!important;align-items:center!important;justify-content:center!important;box-shadow:0 6px 16px rgba(176,106,212,.4)!important;"),
          "check"),
          oDiv(titleRow,
          "font-size:19px!important;font-weight:700!important;color:#2d1b40!important;font-family:Quicksand,system-ui,sans-serif!important;",
          navigationStopped?"Redirect chain blocked":"Suspicious redirect chain detected"),
          oDiv(card,
          "color:#7a5f93!important;margin:0 0 18px 0!important;font-size:13.5px!important;line-height:1.55!important;font-family:Nunito,system-ui,sans-serif!important;",
          navigationStopped?"WardenOne is blocking this page's automatic navigation. Dismissing this warning keeps the stop active. This does not verify any download.":"This page looks like a redirect relay. This browser cannot fully stop its automatic navigation. Go back to leave the page.");
          const ROW="background:rgba(176,106,212,.08)!important;border:1px solid rgba(176,106,212,.2)!important;border-radius:10px!important;padding:10px 12px!important;margin:6px 0!important;word-break:break-all!important;font-family:ui-monospace,monospace!important;font-size:12px!important;color:#5a4570!important;",
          LBL="color:#a98fc0!important;font-size:11px!important;font-weight:700!important;margin:10px 0 3px 0!important;font-family:Nunito,system-ui,sans-serif!important;";
          oDiv(card,
          LBL,
          "You are here"),
          oTextDiv(card,
          ROW,
          String(location.href).slice(0,
          300)),
          next&&(oDiv(card,
          LBL,
          "It was sending you to"),
          oTextDiv(card,
          ROW,
          String(next).slice(0,
          300)));
          const btns=oDiv(card,
          "display:flex!important;gap:10px!important;margin-top:20px!important;flex-wrap:wrap!important;");
          oBtn(btns,
          "background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,system-ui,sans-serif!important;box-shadow:0 6px 16px rgba(176,106,212,.35)!important;",
          "Go back to safety",
          event=>{
            if(!event||event.isTrusted!==!0)return;
            __woRedirectChainControl.release(),
            log("allowed_redirect_chain",{action:"back"}),
            teardown&&teardown(),
            realGoBack()
          }),
          oBtn(btns,
          "background:rgba(176,106,212,.12)!important;color:#7a5f93!important;border:1px solid rgba(176,106,212,.25)!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,system-ui,sans-serif!important;",
          "Dismiss & stay here",
          event=>{
            if(!event||event.isTrusted!==!0)return;
            teardown&&teardown(),
            WO.__frozen=__woRedirectChainControl.blocked()
          }),
          oBtn(btns,
          "background:transparent!important;color:#7a5f93!important;border:1px solid rgba(176,106,212,.25)!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-family:Quicksand,system-ui,sans-serif!important;",
          "Resume page redirects",
          event=>{
            if(!event||event.isTrusted!==!0)return;
            __woRedirectChainControl.release(),
            log("allowed_redirect_chain",{action:"resume"}),
            teardown&&teardown()
          }),
          oTextDiv(card,
          "color:#a98fc0!important;font-size:11px!important;margin-top:14px!important;font-family:Nunito,system-ui,sans-serif!important;",
          "Detected: "+sig.reasons.join(", ")),
          document.documentElement.appendChild(host),
          release=woDialog(host,
          card,
          {
            label:"WardenOne redirect-chain warning",
            description:"Go back, or dismiss to keep automatic navigation stopped. Resume page redirects allows this page to navigate again."
          })
        };
        const stopChain=mountBlocker("rg-interstitial",
        paint);
        teardown=()=>{
          release&&release(),
          release=null,
          stopChain()
        }
      }

    }
    if(WO.blockGrabberResources&&Array.isArray(WO.grabberDomains)&&WO.grabberDomains.length){
      let __woGrabSet=null,
      __woGrabSrc=null;
      const isGrabberURL=input=>{
        try{
          if(__woGrabSrc!==WO.grabberDomains){
            __woGrabSrc=WO.grabberDomains;
            __woGrabSet=new Set(WO.grabberDomains)
          }
          const url="string"==typeof input?input:input&&input.url?input.url:String(input),
          h=new URL(url,
          location.href).hostname.replace(/^www\./,
          "").toLowerCase();
          for(let p=h;
          p;
          ){
            if(__woGrabSet.has(p))return p;
            const dot=p.indexOf(".");
            if(dot<0)break;
            p=p.slice(dot+1)
          }
          return null
        }
        catch{
          return null
        }

      };
      if(window.fetch){
        const realFetch=window.fetch;
        window.fetch=function(input,
        init){
          const hit=isGrabberURL(input);
          return hit?(log("blocked_grabber_fetch",
          {
            matched:hit
          }),
          Promise.reject(new TypeError("Blocked by Redirect Guard: known IP-logger ("+hit+")"))):realFetch.apply(this,
          arguments)
        }

      }
      if(window.XMLHttpRequest){
        const realXHROpen=XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open=function(method,
        url){
          const hit=isGrabberURL(url);
          return hit?(log("blocked_grabber_xhr",
          {
            matched:hit
          }),
          this.__woBlocked=!0,
          realXHROpen.call(this,
          method,
          "about:blank")):realXHROpen.apply(this,
          arguments)
        }

      }
      /* Record beacon attempts without blocking or toasts. Deduplicate per destination per page and cap
         the log so a beacon loop cannot flood it; listed destinations are handled by network rules. */
      if(navigator.sendBeacon){
        const realBeacon=navigator.sendBeacon.bind(navigator),
        beaconSeen=new Set;
        (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
        data){
          const hit=isGrabberURL(url);
          if(hit)return log("blocked_grabber_beacon",
          {
            matched:hit
          }),
          !1;
          try{
            if(!1!==WO.logThirdPartyBeacons&&beaconSeen.size<12){
              const dom=regDomain(new URL(String(url||""),
              location.href).hostname);
              dom&&dom!==regDomain(location.hostname)&&!beaconSeen.has(dom)&&(beaconSeen.add(dom),
              log("detected_beacon",
              {
                matched:dom,
                quiet:!0
              }))
            }
          }
          catch(_){

          }
          return realBeacon(url,
          data)
        }

      }
      try{
        const ImgProto=HTMLImageElement.prototype,
        srcDesc=Object.getOwnPropertyDescriptor(ImgProto,
        "src");
        srcDesc&&srcDesc.set&&Object.defineProperty(ImgProto,
        "src",
        {
          configurable:!0,
          enumerable:!0,
          get(){
            return srcDesc.get.call(this)
          },
          set(v){
            const hit=isGrabberURL(v);
            if(!hit)return srcDesc.set.call(this,
            v);
            log("blocked_grabber_pixel",
            {
              matched:hit
            })
          }

        })
      }
      catch(e){
        log("img_trap_failed",
        {
          error:String(e)
        })
      }
      const sweepNodes=root=>{
        try{
          root.querySelectorAll&&root.querySelectorAll("img[src],script[src],iframe[src]").forEach(el=>{
            const hit=isGrabberURL(el.getAttribute("src"));
            hit&&(el.removeAttribute("src"),
            el.setAttribute("data-wo-blocked",
            hit),
            log("blocked_grabber_element",
            {
              tag:el.tagName,
              matched:hit
            }))
          })
        }
        catch{

        }

      };
      sweepNodes(document),
      woObserve((muts,added,roots)=>{
        /* Check each added node's src, regardless of tag; only subtree scans use outermost roots. Skip absent src values
           before URL parsing. */
        for(let i=0;
        i<added.length;
        i++){
          const n=added[i],
          src=n.getAttribute&&n.getAttribute("src"),
          hit=!!src&&isGrabberURL(src);
          hit&&(n.removeAttribute("src"),
          n.setAttribute("data-wo-blocked",
          hit),
          log("blocked_grabber_element",
          {
            tag:n.tagName,
            matched:hit
          }))
        }
        for(let i=0;
        i<roots.length;
        i++)sweepNodes(roots[i])
      })
    }
    if(WO.warnGrabberDomains){
      const knownGrabbers=new Set(Array.isArray(WO.grabberDomains)?WO.grabberDomains:[]),
      imageWarned=new Set(),
      imageLoggerHost=input=>{
        try{
          const url=new URL(String(input||""),location.href),
          host=url.hostname.toLowerCase(),
          here=regDomain(location.hostname);
          if(!/^https?:$/.test(url.protocol)||!host||regDomain(host)===here)return"";
          for(let part=host;part;){
            if(knownGrabbers.has(part))return host;
            const dot=part.indexOf(".");
            if(dot<0)break;
            part=part.slice(dot+1)
          }
          if(/(^|[.-])(iplogger|ip-logger|grabify)([.-]|$)/i.test(host))return host;
          return /^\/(?:api\/)?(?:iplogger|ip-logger|grabify)\/(?=[a-z0-9_-]*\d)[a-z0-9_-]{8,}(?:[/.]|$)/i.test(url.pathname)?host:""
        }
        catch(_){
          return""
        }
      },
      warnImage=(input,selected)=>{
        const host=imageLoggerHost(input);
        if(!host||imageWarned.has(host)||imageWarned.size>=8)return;
        imageWarned.add(host);
        const detail={
          matched:host,
          quiet:!0
        };
        if(selected)detail.selected=!0;
        log("detected_grabber_image_candidate",detail)
      },
      scanSelectedImage=node=>{
        if(node&&node.tagName==="IMG"&&node.currentSrc)warnImage(node.currentSrc,!0)
      },
      scanImage=node=>{
        if(!node||!node.getAttribute)return;
        if(node.tagName==="IMG"){
          if(node.getAttribute("srcset")||node.parentElement&&node.parentElement.tagName==="PICTURE")scanSelectedImage(node);
          else warnImage(node.getAttribute("src"))
        }
        if(node.tagName==="SOURCE"&&node.parentElement&&node.parentElement.tagName==="PICTURE")
          scanSelectedImage(node.parentElement.querySelector("img"))
      },
      scanImages=root=>{
        try{
          root.querySelectorAll&&root.querySelectorAll("img[src],img[srcset],picture source[srcset]").forEach(scanImage)
        }
        catch(_){

        }
      };
      try{
        const imageProto=HTMLImageElement.prototype,
        desc=Object.getOwnPropertyDescriptor(imageProto,"src");
        desc&&desc.set&&Object.defineProperty(imageProto,"src",{
          configurable:!0,
          enumerable:desc.enumerable,
          get(){return desc.get.call(this)},
          set(value){warnImage(value),desc.set.call(this,value)}
        })
      }
      catch(_){

      }
      const onImageSettled=event=>{
        const node=event.target;
        if(node&&node.tagName==="IMG"&&(node.getAttribute("srcset")||node.parentElement&&node.parentElement.tagName==="PICTURE"))
          scanSelectedImage(node)
      };
      woOn(document,"load",onImageSettled,!0),
      woOn(document,"error",onImageSettled,!0),
      __woAfterParse(()=>scanImages(document)),
      woObserve((muts,added,roots)=>{
        for(const mu of muts)if(mu.type==="attributes"&&(mu.attributeName==="src"||mu.attributeName==="srcset"))
          scanImage(mu.target);
        for(const node of added)scanImage(node);
        for(const root of roots)if(__woFirstElementChild(root))scanImages(root)
      },!0)
    }
    /* Declared outside the link-check block because the tracker learner, Intranet Guard and
       Risky-site Mode use them too, and each turns a ReferenceError into a silent "off". */
    const regDom=regDomain,
    u2=s=>{
      try{
        return new URL(s,
        location.href)
      }
      catch{
        return null
      }

    };
    {
      const REDIRECT_PARAMS=["url",
      "target",
      "redirect",
      "redir",
      "dest",
      "destination",
      "next",
      "continue",
      "u",
      "out",
      "goto",
      "link"],
      SHORTENERS=["bit.ly",
      "tinyurl.com",
      "cutt.ly",
      "is.gd",
      "rebrand.ly",
      "rb.gy",
      "t.co",
      "goo.gl",
      "ow.ly",
      "buff.ly",
      "shorturl.at",
      "tiny.cc",
      "bl.ink",
      "short.io",
      "soo.gd",
      "clck.ru",
      "v.gd",
      "x.co",
      "qr.ae",
      "lnkd.in",
      "trib.al",
      "shor.by"],
      /* A platform's own shortener on that platform (t.co on X) wraps every outside link the site shows,
         with the real address printed beside it, so there it hides nothing. */
      OWN_SHORTENER_SITES=new Map([["t.co",
      ["x.com",
      "twitter.com"]],
      ["lnkd.in",
      ["linkedin.com"]],
      ["qr.ae",
      ["quora.com"]]]),
      LOGGER_API_PATHS=/\/(log|logs|track|tracker|tracking|visit|capture|collect|hit|beacon|pixel|api\/log|api\/track|api\/collect)(\/|$|\?)/i,
      /* Suppress warnings for destinations already covered by enabled tracker rules.
         Page hooks see attempts before DNR blocks them. Keep this list aligned with rules/rules-trackers.json. */
      ALREADY_BLOCKED_TRACKERS=/(^|\.)(google-analytics|analytics\.google|googletagmanager|doubleclick|g\.doubleclick|heapanalytics|hs-analytics|scorecardresearch|quantserve|mixpanel|amplitude|segment|fullstory|hotjar|mouseflow|crazyegg|luckyorange|inspectlet|chartbeat|matomo|clarity\.ms|bat\.bing|branch\.io|adjust|appsflyer|kochava|clevertap|newrelic|nr-data|bugsnag|sentry|datadoghq|logrocket|smartlook|yandex\.(ru|com)|mc\.yandex)\./i;
      let lastLinkWarn=0;
      const safeBrowsingAllowedLinks=new WeakSet,
      linkLooksDownloadish=(a,
      url)=>{
        const text=(a&&(a.textContent||a.getAttribute("aria-label")||a.title)||"").toLowerCase(),
        attrs=(a&&(a.id||"")+" "+(a.className||"")+" "+(a.getAttribute("download")||"")||"").toLowerCase();
        return!(!a||!a.hasAttribute("download"))||/\.(exe|scr|msi|bat|cmd|com|pif|jar|vbs|js|ps1|hta|apk|dmg|pkg|deb|rpm|zip|rar|7z)(\?|$)/i.test(url.pathname)||/\b(download|get file|installer|setup|continue download)\b/i.test(text+" "+attrs)
      },
      plainSameTabLink=a=>!a.hasAttribute("target")&&!document.querySelector("base[target]")
        &&!a.hasAttribute("download")&&!a.hasAttribute("referrerpolicy")
        &&!a.hasAttribute("attributionsrc")&&!/(^|\s)noreferrer(\s|$)/i.test(a.rel),
      continueLinkClick=(a,href,page,followInPlace)=>{
        try{
          if(!a.isConnected||a.href!==href||location.href!==page)return;
          /* A second click is synthetic and Redirect Check can stop it. */
          if(followInPlace){
            if(plainSameTabLink(a))location.href=href;
            return
          }
          safeBrowsingAllowedLinks.add(a),
          setTimeout(()=>{
            try{
              safeBrowsingAllowedLinks.delete(a)
            }
            catch(_){

            }

          },
          2500),
          a.click()
        }
        catch(_){}

      };
      if(woOn(window,"click",
      e=>{
        if(e.defaultPrevented)return;
        const a=e.target&&e.target.closest&&e.target.closest("a[href]");
        if(!a)return;
        if(safeBrowsingAllowedLinks.has(a))return;
        const href=a.getAttribute("href");
        if(!href||"#"===href[0]||/^(javascript|mailto|tel):/i.test(href))return;
        const url=u2(a.href);
        if(!url)return;
        const now=Date.now(),
        canWarn=()=>now-lastLinkWarn>=1500,
        here=regDom(location.hostname),
        dest=regDom(url.hostname),
        sbTargets=[];
        let redirectLink=!1;
        if(WO.warnShorteners&&!(OWN_SHORTENER_SITES.get(dest)||[]).includes(here)&&SHORTENERS.some(s=>dest===s||dest.endsWith("."+s))&&(canWarn()&&(lastLinkWarn=now,
        log("warned_shortener",
        {
          matched:dest
        })),
        sbTargets.push(url.href)),
        WO.warnRedirectParams){
          const linkHost=dest;
          for(const p of REDIRECT_PARAMS){
            const v=url.searchParams.get(p);
            if(v&&/^https?:\/\//i.test(v)){
              const wrapped=u2(v);
              if(!wrapped)continue;
              const wHost=regDom(wrapped.hostname);
              if(wHost!==here&&wHost!==linkHost&&linkHost!==here){
                redirectLink=!0;
                canWarn()&&(lastLinkWarn=now,
                log("warned_redirect_param",
                {
                  matched:wHost,
                  param:p
                })),
                sbTargets.push(url.href,
                wrapped.href);
                break
              }

            }

          }

        }
        const download=linkLooksDownloadish(a,url);
        if(download&&sbTargets.push(url.href),
        urlReputationOn()&&sbTargets.length&&e.isTrusted&&0===e.button&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){
          const page=location.href,
          followInPlace=redirectLink&&!download&&plainSameTabLink(a),
          resume=()=>continueLinkClick(a,url.href,page,followInPlace);
          e.preventDefault(),
          e.stopPropagation();
          const targets=Array.from(new Set(sbTargets));
          Promise.all(targets.map(target=>safeBrowsingCheck(target,
          "link",
          4500))).then(results=>{
            const hit=results.find(r=>r&&r.ok&&r.hit);
            if(hit){
              const matched=hit.url||targets[0];
              return log("blocked_safe_browsing_link",
              {
                matched:matched,
                provider:urlReputationProvider(hit),
                threats:hit.threats||[],
                why:safeBrowsingThreatText(hit)
              }),
              void showSafeBrowsingPanel("Dangerous link blocked",
              hit,
              matched)
            }
            const warning=results.find(r=>r&&r.ok&&r.warning);
            warning&&logReputationWarning(reputationWarningType(warning),
            warning,
            warning.url||targets[0]),
            resume()
          }).catch(resume)
        }

      },
      !0),
      WO.monitorLoggerApi){
        const here=regDom(location.hostname),
        isTrustedGoogleNoise=(page,
        dest)=>{
          const country=h=>"function"==typeof wardenOneBrandCountrySite&&wardenOneBrandCountrySite(h,
          "google");
          return(/(^|\.)(google\.com|google\.co\.uk|googleusercontent\.com)$/i.test(page)||country(page))&&(/(^|\.)(google\.com|google\.co\.uk|googleapis\.com|gstatic\.com|googleusercontent\.com|gvt1\.com|gvt2\.com|ggpht\.com|youtube\.com|ytimg\.com|googlevideo\.com)$/i.test(dest)||country(dest))
        },
        isSuspectApi=input=>{
          const url=u2("string"==typeof input?input:input&&input.url?input.url:String(input));
          if(!url)return null;
          const dest=regDom(url.hostname);
          if(isTrustedGoogleNoise(here,
          dest))return null;
          if(!1!==WO.blockTrackers&&ALREADY_BLOCKED_TRACKERS.test(url.hostname+"."))return null;
          return dest===here||dest.endsWith("."+here)||here.endsWith("."+dest)?null:LOGGER_API_PATHS.test(url.pathname)?dest:null
        };
        let lastApiWarn=0;
        const warnApi=dest=>{
          const now=Date.now();
          now-lastApiWarn<2e3||(lastApiWarn=now,
          log("warned_logger_api",
          {
            matched:dest
          }))
        };
        if(window.fetch){
          const rf=window.fetch;
          window.fetch=function(input){
            const d=isSuspectApi(input);
            return d&&warnApi(d),
            rf.apply(this,
            arguments)
          }

        }
        if(navigator.sendBeacon){
          const rb=navigator.sendBeacon.bind(navigator);
          (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
          data){
            const d=isSuspectApi(url);
            return d&&warnApi(d),
            rb(url,
            data)
          }

        }

      }

    }
    if(WO.blockFirstPartyTrackers)try{
      const FP_TRACKER_PATHS=/(^|\/)(g\/collect|j\/collect|r\/collect|gtm\.js|gtag\/js|analytics\.js|ga\.js|__utm\.gif|__gtm|piwik\.php|matomo\.php|pixel\.gif|p\.gif|b\.gif|track\.gif|beacon\?|tr\?id=|insight\/track|i\/adsct)/i,
      looksLikeTracker=input=>{
        try{
          const raw="string"==typeof input?input:input&&input.url?input.url:String(input),
          url=new URL(raw,
          location.href);
          return FP_TRACKER_PATHS.test(url.pathname+url.search)
        }
        catch{
          return!1
        }

      };
      let fpCount=0;
      const noteBlock=()=>{
        ++fpCount<=50&&log("blocked_tracker_request",
        {

        })
      };
      if(window.fetch){
        const rf=window.fetch;
        window.fetch=function(input,
        init){
          return looksLikeTracker(input)?(noteBlock(),
          Promise.resolve(new Response("",
          {
            status:204,
            statusText:"No Content"
          }))):rf.apply(this,
          arguments)
        }

      }
      if(navigator.sendBeacon){
        const rb=navigator.sendBeacon.bind(navigator);
        (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
        data){
          return looksLikeTracker(url)?(noteBlock(),
          !0):rb(url,
          data)
        }

      }
      if(window.XMLHttpRequest){
        const RX=window.XMLHttpRequest,
        origOpen=RX.prototype.open;
        RX.prototype.open=function(method,
        url,
        ...rest){
          return this.__wo_tracker=looksLikeTracker(url),
          origOpen.call(this,
          method,
          url,
          ...rest)
        };
        const origSend=RX.prototype.send;
        RX.prototype.send=function(...args){
          if(!this.__wo_tracker)return origSend.apply(this,
          args);
          noteBlock();
          try{
            __woFailXhr(this)
          }
          catch(_){

          }

        }

      }
      log("firstparty_tracker_guard_active",
      {

      })
    }
    catch(e){
      log("firstparty_tracker_failed",
      {
        error:String(e)
      })
    }
    if(WO.trackerLearner)try{
      const TRACKER_HOST_HINTS=/(^|\.)(google-analytics\.com|googletagmanager\.com|doubleclick\.net|googlesyndication\.com|facebook\.com|connect\.facebook\.net|fbcdn\.net|scorecardresearch\.com|criteo\.com|criteo\.net|taboola\.com|outbrain\.com|quantserve\.com|adsrvr\.org|adnxs\.com|rubiconproject\.com|openx\.net|pubmatic\.com|rlcdn\.com|mathtag\.com|bluekai\.com|demdex\.net|everesttech\.net|lijit\.com|sharethrough\.com|yieldmo\.com|segment\.com|segment\.io|amplitude\.com|mixpanel\.com|hotjar\.com|fullstory\.com|clarity\.ms|mouseflow\.com|crazyegg\.com|optimizely\.com)$/i,
      TRACKER_PATH_HINTS=/(^|\/|[?&])(collect|beacon|pixel|analytics|telemetry|conversion|impression|pageview|utag|gtm|gtag)(\/|$|[?&=._-])/i,
      TRACKER_QUERY_HINTS=/(^|&)(utm_|fbp=|fbc=|gclid=|dclid=|msclkid=|adid=|conversion=)/i,
      TRACKER_IGNORE=/(^|\.)(gstatic\.com|googleapis\.com|googleusercontent\.com|cloudflare\.com|cloudflare\.net|akamaihd\.net|fastly\.net|jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|bootstrapcdn\.com|githubusercontent\.com)$/i,
      trackerSeen=new Set,
      noteTracker=(raw,
      kind,
      extraSignal)=>{
        try{
          if(!WO.trackerLearner||trackerSeen.size>80)return;
          const u=u2(raw);
          if(!u||!/^https?:$/i.test(u.protocol))return;
          const here=regDom(location.hostname),
          dest=regDom(u.hostname);
          if(!here||!dest||here===dest||dest.endsWith("."+here)||here.endsWith("."+dest))return;
          if(TRACKER_IGNORE.test(dest)&&!TRACKER_PATH_HINTS.test(u.pathname+u.search)&&!TRACKER_QUERY_HINTS.test(u.search.replace(/^\?/,
          "")))return;
          const hay=u.hostname+u.pathname+u.search;
          let signal="";
          if(TRACKER_HOST_HINTS.test(dest)||TRACKER_HOST_HINTS.test(u.hostname)?signal="known-tracker-host":TRACKER_PATH_HINTS.test(hay)?signal="tracking-path":TRACKER_QUERY_HINTS.test(u.search.replace(/^\?/,
          ""))?signal="tracking-params":extraSignal&&(signal=extraSignal),
          !signal)return;
          const key=dest+"|"+kind+"|"+signal;
          if(trackerSeen.has(key))return;
          trackerSeen.add(key),
          log("detected_thirdparty_tracker",
          {
            domain:dest,
            host:u.hostname,
            kind:kind,
            signal:signal,
            path:u.pathname.slice(0,
            80)
          })
        }
        catch(_){

        }

      };
      if(window.fetch){
        const rf=window.fetch;
        window.fetch=function(input,
        init){
          return noteTracker("string"==typeof input?input:input&&input.url||"",
          "fetch"),
          rf.apply(this,
          arguments)
        }

      }
      if(navigator.sendBeacon){
        const rb=navigator.sendBeacon.bind(navigator);
        (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
        data){
          return noteTracker(url,
          "beacon",
          "beacon-api"),
          rb(url,
          data)
        }

      }
      if(window.XMLHttpRequest){
        const RX=window.XMLHttpRequest,
        oOpen=RX.prototype.open;
        RX.prototype.open=function(method,
        url){
          try{
            noteTracker(url,
            "xhr")
          }
          catch(_){

          }
          return oOpen.apply(this,
          arguments)
        }

      }
    }
    catch(e){
      log("tracker_learner_failed",
      {
        error:String(e)
      })
    }
    /* Held to background.js intranetTargetHost by tools/test-ip-classifier-agreement.js. A trailing dot
       is the same DNS name (localhost. is localhost), and Chrome answers every name under localhost itself. */
    const localAdminTarget=raw=>{
      try{
        const u=u2(raw);
        if(!u||!/^(https?|wss?):$/i.test(u.protocol))return!1;
        const h=u.hostname.replace(/^\[|\]$/g,
        "").replace(/\.$/,
        "").toLowerCase(),
        p=u.pathname.toLowerCase();
        if(/^(::|::1|127(?:\.\d{1,3}){0,3})$/i.test(h)||/(^|\.)localhost$/i.test(h))return!0;
        /* Match all of fc00::/7 and fe80::/10, including fe80 through febf. Canonical URL hostnames use a four-digit first
           group; test-ip-classifier-agreement.js checks parity. */
        if(/^(f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/i.test(h))return!0;
        /* A local IPv4 address written as IPv4-mapped IPv6 (::ffff:10.0.0.1 is ::ffff:a00:1). */
        if(/^::ffff:([0-9a-f]{1,2}|a[0-9a-f]{2}|7f[0-9a-f]{2}|64[4-7][0-9a-f]|c0a8|a9fe|ac1[0-9a-f]):/i.test(h))return!0;
        if(/^\d{1,3}(\.\d{1,3}){3}$/.test(h)){
          const parts=h.split(".").map(Number),
          a=parts[0],
          b=parts[1];
          /* 0/8 reaches this computer on Linux and macOS; 100.64/10 is carrier-grade NAT and mesh VPNs. */
          return a===0||a===10||a===127||a===100&&b>=64&&b<=127||a===192&&b===168||a===172&&b>=16&&b<=31||a===169&&b===254
        }
        /* A bare machine name (nas, printer) is resolved on your own network. */
        if(h.indexOf(".")<0&&h.indexOf(":")<0)return!0;
        if(/\.(local|localdomain|lan|home|internal|intranet|corp|test|invalid|example|home\.arpa)$/i.test(h))return!0;
        /* Every IPv4 address was answered above, so a numeric prefix here could only match a public
           name such as 192.168.example.com. */
        return/^(router|gateway|modem|fritz\.box|myfiosgateway\.com|tplinkwifi\.net|routerlogin\.net|routerlogin\.com|asusrouter\.com|miwifi\.com)$/i.test(h)||/(^|\/)(admin|login|cgi-bin|goform|setup|webfig|luci)(\/|$)/i.test(p)&&/^(router|gateway|modem)/i.test(h)
      }
      catch(_){
        return!1
      }

    },
    publicPage=()=>{
      try{
        return/^https?:$/i.test(location.protocol)&&!localAdminTarget(location.href)
      }
      catch(_){
        return!1
      }

    };
    if(WO.intranetProtection&&publicPage())try{
      /* Every attempt is refused, but one record per host and kind: Discord's desktop-app check
         alone tries ten ports on 127.0.0.1 on each invite page. */
      const probesRecorded=new Set,
      blockLocal=(raw,
      how)=>{
        if(!localAdminTarget(raw))return!1;
        const u=u2(raw),
        key=(how||"request")+"|"+(u?u.hostname:"");
        probesRecorded.has(key)||probesRecorded.size>=40||(probesRecorded.add(key),
        log("blocked_intranet_probe",
        {
          matched:String(raw||"").slice(0,
          160),
          how:how||"request",
          why:"public page tried to reach a local/router admin target"
        }));
        return!0
      };
      if(window.fetch){
        const rf=window.fetch;
        window.fetch=function(input,
        init){
          const url="string"==typeof input?input:input&&input.url||"";
          return blockLocal(url,
          "fetch")?Promise.reject(new DOMException("Blocked by WardenOne Intranet Guard",
          "SecurityError")):rf.apply(this,
          arguments)
        }

      }
      if(window.XMLHttpRequest){
        const RX=window.XMLHttpRequest,
        oOpen=RX.prototype.open;
        RX.prototype.open=function(method,
        url,
        ...rest){
          this.__wo_local_block=blockLocal(url,
          "xhr");
          return this.__wo_local_block?void 0:oOpen.call(this,
          method,
          url,
          ...rest)
        };
        const oSend=RX.prototype.send;
        RX.prototype.send=function(...args){
          if(this.__wo_local_block){
            try{
              __woFailXhr(this)
            }
            catch(_){

            }
            return
          }
          return oSend.apply(this,
          args)
        }

      }
      /* WebTransport can reach intranet hosts over HTTP/3, so it needs the same LAN checks as fetch and sockets. */
      /* EventSource can also reach arbitrary destinations and needs the same LAN guard. */
      /* A worker runs in its own realm with pristine network APIs. DNR enforces LAN restrictions there; this front-door
         check names and records attempts. */
      if(window.Worker){
        const RealWorker=window.Worker;
        window.Worker=function(url,
        opts){
          if(blockLocal(url,
          "worker"))throw new DOMException("Blocked by WardenOne Intranet Guard",
          "SecurityError");
          return void 0===opts?new RealWorker(url):new RealWorker(url,
          opts)
        },
        window.Worker.prototype=RealWorker.prototype;
        try{
          Object.setPrototypeOf(window.Worker,
          RealWorker)
        }
        catch(_){

        }

      }
      if(window.SharedWorker){
        const RealShared=window.SharedWorker;
        window.SharedWorker=function(url,
        opts){
          if(blockLocal(url,
          "sharedworker"))throw new DOMException("Blocked by WardenOne Intranet Guard",
          "SecurityError");
          return void 0===opts?new RealShared(url):new RealShared(url,
          opts)
        },
        window.SharedWorker.prototype=RealShared.prototype;
        try{
          Object.setPrototypeOf(window.SharedWorker,
          RealShared)
        }
        catch(_){

        }

      }
      if(window.EventSource){
        const RealES=window.EventSource;
        window.EventSource=function(url,
        init){
          if(blockLocal(url,
          "eventsource"))throw new DOMException("Blocked by WardenOne Intranet Guard",
          "SecurityError");
          return void 0===init?new RealES(url):new RealES(url,
          init)
        },
        window.EventSource.prototype=RealES.prototype;
        try{
          Object.setPrototypeOf(window.EventSource,
          RealES)
        }
        catch(_){

        }

      }
      if(window.WebTransport){
        const RealWT=window.WebTransport;
        window.WebTransport=function(url,
        options){
          if(blockLocal(url,
          "webtransport"))throw new DOMException("Blocked by WardenOne Intranet Guard",
          "SecurityError");
          return void 0===options?new RealWT(url):new RealWT(url,
          options)
        },
        window.WebTransport.prototype=RealWT.prototype;
        try{
          Object.setPrototypeOf(window.WebTransport,
          RealWT)
        }
        catch(_){

        }

      }
      if(window.WebSocket){
        const RealWS=window.WebSocket;
        window.WebSocket=function(url,
        protocols){
          if(blockLocal(url,
          "websocket"))throw new DOMException("Blocked by WardenOne Intranet Guard",
          "SecurityError");
          return void 0===protocols?new RealWS(url):new RealWS(url,
          protocols)
        },
        window.WebSocket.prototype=RealWS.prototype;
        try{
          Object.setPrototypeOf(window.WebSocket,
          RealWS)
        }
        catch(_){

        }

      }
      if(navigator.sendBeacon){
        const rb=navigator.sendBeacon.bind(navigator);
        (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
        data){
          return blockLocal(url,
          "beacon")?!1:rb(url,
          data)
        }

      }
      /* A sign-in provider may post its response to an app on this computer (ASP.NET's form_post, a SAML
         ACS). The page's own host decides, never its form fields, which any page can write. Keep this list
         equal to SIGN_IN_CALLBACK_PROVIDERS in background.js. */
      const signInCallbackPage=(()=>{
        const h=String(location.hostname||"").toLowerCase();
        return["login.microsoftonline.com",
        "login.microsoft.com",
        "login.windows.net",
        "login.live.com",
        "accounts.google.com"].some(d=>h===d||h.endsWith("."+d))
      })(),
      loopbackTarget=raw=>{
        try{
          const u=u2(raw),
          h=u?u.hostname.replace(/^\[|\]$/g,
          "").replace(/\.$/,
          "").toLowerCase():"";
          return/^(127(?:\.\d{1,3}){0,3}|::1)$/.test(h)||/(^|\.)localhost$/.test(h)
        }
        catch(_){
          return!1
        }

      },
      signInCallback=raw=>signInCallbackPage&&loopbackTarget(raw);
      const blockForm=form=>{
        try{
          const action=form&&form.action||form&&form.getAttribute&&form.getAttribute("action")||location.href;
          return!signInCallback(action)&&blockLocal(action,
          "form")
        }
        catch(_){
          return!1
        }

      };
      const localResourceKind=el=>{
        const tag=el&&String(el.tagName||"").toUpperCase();
        if("SCRIPT"===tag)return"script";
        if("IFRAME"===tag||"FRAME"===tag)return"frame";
        if("IMG"===tag||"IMAGE"===tag||"VIDEO"===tag||"AUDIO"===tag||"SOURCE"===tag||"EMBED"===tag||"OBJECT"===tag)return"resource";
        if("LINK"===tag)return"link";
        if("FORM"===tag)return"form";
        return""
      },
      localResourceUrl=el=>{
        try{
          return el&&(el.currentSrc||el.src||el.href||el.action||el.getAttribute("src")||el.getAttribute("href")||el.getAttribute("data")||el.getAttribute("action")||"")
        }
        catch(_){
          return""
        }

      },
      guardLocalNode=el=>{
        const kind=localResourceKind(el);
        if(!kind)return!1;
        const url=localResourceUrl(el);
        if("form"===kind&&signInCallback(url))return!1;
        if(blockLocal(url,
        kind)){
          try{
            "FORM"===String(el.tagName||"").toUpperCase()?el.removeAttribute("action"):("SCRIPT"===String(el.tagName||"").toUpperCase()&&(el.type="javascript/blocked-by-wardenone"),
            el.removeAttribute("src"),
            el.removeAttribute("href"),
            el.removeAttribute("data"),
            el.remove())
          }
          catch(_){

          }
          return!0
        }
        return!1
      };
      try{
        const ap=Node.prototype.appendChild,
        ib=Node.prototype.insertBefore;
        Node.prototype.appendChild=function(n){
          return n&&1===n.nodeType&&guardLocalNode(n)?n:ap.apply(this,
          arguments)
        },
        Node.prototype.insertBefore=function(n,
        ref){
          return n&&1===n.nodeType&&guardLocalNode(n)?n:ib.apply(this,
          arguments)
        }

      }
      catch(_){

      }
      try{
        const setAttr=Element.prototype.setAttribute;
        Element.prototype.setAttribute=function(name,
        value){
          const kind=/^(src|href|data|action)$/i.test(String(name||""))&&localResourceKind(this);
          if(kind&&!("form"===kind&&signInCallback(value))&&blockLocal(value,
          kind))return;
          return setAttr.apply(this,
          arguments)
        }

      }
      catch(_){

      }
      woOn(document,"submit",
      e=>{
        blockForm(e.target)&&(e.preventDefault(),
        e.stopImmediatePropagation())
      },
      !0);
      if(window.HTMLFormElement){
        const oSubmit=HTMLFormElement.prototype.submit;
        oSubmit&&(HTMLFormElement.prototype.submit=function(){
          if(blockForm(this))return;
          return oSubmit.apply(this,
          arguments)
        });
        const oRequest=HTMLFormElement.prototype.requestSubmit;
        oRequest&&(HTMLFormElement.prototype.requestSubmit=function(...args){
          if(blockForm(this))return;
          return oRequest.apply(this,
          args)
        })
      }
      const sweepLocal=root=>{
        try{
          (root||document).querySelectorAll("script[src],iframe[src],frame[src],img[src],image[href],video[src],audio[src],source[src],embed[src],object[data],link[href],form[action]").forEach(guardLocalNode)
        }
        catch(_){

        }

      };
      document.documentElement&&sweepLocal(document),
      woObserve((muts,added,roots)=>{
        /* guardLocalNode must see every added node -- it has to neuter a script
           pointing at a private address before it loads. Only the subtree scan
           narrows to the roots that already cover the rest. */
        for(let i=0;
        i<added.length;
        i++)guardLocalNode(added[i]);
        for(let i=0;
        i<roots.length;
        i++)if(__woFirstElementChild(roots[i]))sweepLocal(roots[i])
      })
    }
    catch(e){
      log("intranet_guard_failed",
      {
        error:String(e)
      })
    }
    if(publicPage())try{
      const here=regDom(location.hostname),
      full=location.hostname.toLowerCase(),
      label=full.split(".")[0]||"",
      digits=(label.match(/\d/g)||[]).length,
      risky=/^xn--/i.test(full)||/^[a-f0-9]{12,}$/i.test(label)||/[bcdfghjklmnpqrstvwxz]{6,}/i.test(label)||digits>=4&&digits>=.3*label.length||/\.(cfd|sbs|top|xyz|click|link|live|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol|skin|bar|fit)$/i.test(full)||((full.match(/-/g)||[]).length>=3||full.length>=40),
      riskyModeOn=()=>!!(WO.enabled&&WO.riskySiteMode&&risky),
      RISKY_PLAYER_KINDS=/^(script|frame|media|fetch|xhr|websocket)$/,
      riskyPlayerPage=()=>playerPageDetected(),
      TRUSTED_THIRD_PARTY=/(^|\.)(cloudflare\.com|cloudflare\.net|akamaihd\.net|fastly\.net|jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|bootstrapcdn\.com|gstatic\.com|googleapis\.com|githubusercontent\.com)$/i,
      riskyKind=el=>{
        const tag=el&&String(el.tagName||"").toUpperCase();
        if("SCRIPT"===tag)return"script";
        if("IFRAME"===tag||"FRAME"===tag)return"frame";
        if("VIDEO"===tag||"AUDIO"===tag||"SOURCE"===tag||"EMBED"===tag||"OBJECT"===tag)return"media";
        return""
      },
      foreignRiskUrl=raw=>{
        try{
          const u=u2(raw);
          if(!u||!/^https?:$/i.test(u.protocol))return!1;
          const dest=regDom(u.hostname);
          /* Sibling subdomains (app. and api. of one risky site) are the same site, not a third party. */
          return!!(dest&&here&&dest!==here&&!dest.endsWith("."+here)&&!here.endsWith("."+dest)&&!TRUSTED_THIRD_PARTY.test(dest)&&siteKey(dest)!==siteKey(here))
        }
        catch(_){
          return!1
        }

      },
      blockRisk=(raw,
      kind)=>{
        if(!riskyModeOn()||!foreignRiskUrl(raw))return!1;
        if(RISKY_PLAYER_KINDS.test(String(kind||""))&&riskyPlayerPage())return!1;
        log("blocked_risky_site_resource",
        {
          matched:String(raw||"").slice(0,
          160),
          kind:kind||"resource",
          why:"risky-site mode blocks third-party active content on suspicious domains"
        });
        return!0
      },
      srcOf=el=>{
        try{
          return el&&(el.currentSrc||el.src||el.getAttribute("src")||el.getAttribute("data")||el.getAttribute("data-src")||el.getAttribute("href")||"")
        }
        catch(_){
          return""
        }

      },
      guardNode=el=>{
        const kind=riskyKind(el);
        if(kind&&blockRisk(srcOf(el),
        kind)){
          try{
            "SCRIPT"===String(el.tagName||"").toUpperCase()?el.type="javascript/blocked-by-wardenone":el.removeAttribute("src"),
            el.remove()
          }
          catch(_){

          }
          return!0
        }
        return!1
      };
      if(risky){
        try{
          const ap=Node.prototype.appendChild,
          ib=Node.prototype.insertBefore;
          Node.prototype.appendChild=function(n){
            return n&&1===n.nodeType&&guardNode(n)?n:ap.apply(this,
            arguments)
          },
          Node.prototype.insertBefore=function(n,
          ref){
            return n&&1===n.nodeType&&guardNode(n)?n:ib.apply(this,
            arguments)
          }

        }
        catch(_){

        }
        try{
          const setAttr=Element.prototype.setAttribute;
          Element.prototype.setAttribute=function(name,
          value){
            if(/^(src|href|data)$/i.test(String(name||""))&&riskyKind(this)&&blockRisk(value,
            riskyKind(this)))return;
            return setAttr.apply(this,
            arguments)
          }

        }
        catch(_){

        }
        if(window.fetch){
          const rf=window.fetch;
          window.fetch=function(input,
          init){
            const url="string"==typeof input?input:input&&input.url||"";
            return blockRisk(url,
            "fetch")?Promise.reject(new DOMException("Blocked by WardenOne Risky-site Mode",
            "SecurityError")):rf.apply(this,
            arguments)
          }

        }
        if(window.XMLHttpRequest){
          const RX=window.XMLHttpRequest,
          oOpen=RX.prototype.open;
          RX.prototype.open=function(method,
          url,
          ...rest){
            this.__wo_risky_block=blockRisk(url,
            "xhr");
            return this.__wo_risky_block?void 0:oOpen.call(this,
            method,
            url,
            ...rest)
          };
          const oSend=RX.prototype.send;
          RX.prototype.send=function(...args){
            if(this.__wo_risky_block){
              try{
                __woFailXhr(this)
              }
              catch(_){

              }
              return
            }
            return oSend.apply(this,
            args)
          }

        }
        /* Same reasoning as the Intranet Guard hook: a transport the guard does not
           know about is a guard the page can walk around. */
        /* EventSource needs the same destination checks as fetch and sockets. */
        /* Workers have pristine network APIs. Network rules enforce restrictions inside them; this constructor check
           records the attempt. */
        if(window.Worker){
          const RealWorker=window.Worker;
          window.Worker=function(url,
          opts){
            if(blockRisk(url,
            "worker"))throw new DOMException("Blocked by WardenOne Risky-site Mode",
            "SecurityError");
            return void 0===opts?new RealWorker(url):new RealWorker(url,
            opts)
          },
          window.Worker.prototype=RealWorker.prototype;
          try{
            Object.setPrototypeOf(window.Worker,
            RealWorker)
          }
          catch(_){

          }

        }
        if(window.SharedWorker){
          const RealShared=window.SharedWorker;
          window.SharedWorker=function(url,
          opts){
            if(blockRisk(url,
            "sharedworker"))throw new DOMException("Blocked by WardenOne Risky-site Mode",
            "SecurityError");
            return void 0===opts?new RealShared(url):new RealShared(url,
            opts)
          },
          window.SharedWorker.prototype=RealShared.prototype;
          try{
            Object.setPrototypeOf(window.SharedWorker,
            RealShared)
          }
          catch(_){

          }

        }
        if(window.EventSource){
          const RealES=window.EventSource;
          window.EventSource=function(url,
          init){
            if(blockRisk(url,
            "eventsource"))throw new DOMException("Blocked by WardenOne Risky-site Mode",
            "SecurityError");
            return void 0===init?new RealES(url):new RealES(url,
            init)
          },
          window.EventSource.prototype=RealES.prototype;
          try{
            Object.setPrototypeOf(window.EventSource,
            RealES)
          }
          catch(_){

          }

        }
        if(window.WebTransport){
          const RealWT=window.WebTransport;
          window.WebTransport=function(url,
          options){
            if(blockRisk(url,
            "webtransport"))throw new DOMException("Blocked by WardenOne Risky-site Mode",
            "SecurityError");
            return void 0===options?new RealWT(url):new RealWT(url,
            options)
          },
          window.WebTransport.prototype=RealWT.prototype;
          try{
            Object.setPrototypeOf(window.WebTransport,
            RealWT)
          }
          catch(_){

          }

        }
        if(window.WebSocket){
          const RealWS=window.WebSocket;
          window.WebSocket=function(url,
          protocols){
            if(blockRisk(url,
            "websocket"))throw new DOMException("Blocked by WardenOne Risky-site Mode",
            "SecurityError");
            return void 0===protocols?new RealWS(url):new RealWS(url,
            protocols)
          },
          window.WebSocket.prototype=RealWS.prototype;
          try{
            Object.setPrototypeOf(window.WebSocket,
            RealWS)
          }
          catch(_){

          }

        }
        if(navigator.sendBeacon){
          const rb=navigator.sendBeacon.bind(navigator);
          (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
          data){
            return blockRisk(url,
            "beacon")?!1:rb(url,
            data)
          }

        }
        const sweep=root=>{
          try{
            (root||document).querySelectorAll("script[src],iframe[src],frame[src],video[src],audio[src],source[src],embed[src],object[data]").forEach(guardNode)
          }
          catch(_){

          }

        };
        document.documentElement&&sweep(document),
        woObserve((muts,added,roots)=>{
          for(let i=0;
          i<added.length;
          i++)guardNode(added[i]);
          for(let i=0;
          i<roots.length;
          i++)sweep(roots[i])
        }),
        riskyModeOn()&&log("risky_site_mode_active",
        {
          host:here
        })
      }

    }
    catch(e){
      log("risky_site_mode_failed",
      {
        error:String(e)
      })
    }
    if(WO.antiClickjacking)try{
      const warnedClick=new WeakSet,
      SENSITIVE_CLICK=/\b(log\s?in|sign\s?in|password|checkout|pay|buy|transfer|authorize|allow|approve|connect|wallet|seed|download|install|submit|continue|verify)\b/i,
      /* Use textContent on this click path to avoid innerText’s synchronous layout flush.
         Hidden control text is also relevant to clickjacking. */
      clickText=el=>{
        try{
          return((el.textContent||"")+" "+(el.value||"")+" "+(el.getAttribute&&el.getAttribute("aria-label")||"")+" "+(el.id||"")+" "+(el.className||"")).replace(/\s+/g,
          " ").slice(0,
          220)
        }
        catch(_){
          return""
        }

      },
      clickTarget=el=>{
        try{
          return el&&el.closest&&el.closest('button,a,input[type="submit"],input[type="button"],[role="button"],label,[onclick]')
        }
        catch(_){
          return null
        }

      },
      frameSuspicious=()=>{
        try{
          if(window.top===window)return!1;
          const ref=document.referrer?new URL(document.referrer):null,
          refHost=ref?regDom(ref.hostname):"",
          here=regDom(location.hostname);
          return!refHost||!here||refHost!==here&&!refHost.endsWith("."+here)&&!here.endsWith("."+refHost)
        }
        catch(_){
          return window.top!==window
        }

      },
      looksCovered=(ev,
      target)=>{
        try{
          if(0===ev.detail&&0===ev.clientX&&0===ev.clientY)return!1;
          const topEl=document.elementFromPoint(ev.clientX,
          ev.clientY);
          if(!topEl||!target||topEl===target||target.contains(topEl)||topEl.contains(target))return!1;
          if(!/^(iframe|frame)$/i.test(topEl.tagName||""))return!1;
          try{
            return!topEl.contentDocument
          }
          catch(_){
            return!0
          }
        }
        catch(_){
          return!1
        }

      };
      woOn(document,"click",
      e=>{
        if(!WO.enabled||!WO.antiClickjacking)return;
        const target=clickTarget(e.target);
        if(!target||warnedClick.has(target))return;
        const label=clickText(target);
        if(!SENSITIVE_CLICK.test(label))return;
        if(!looksCovered(e,
        target))return;
        e.preventDefault(),
        e.stopImmediatePropagation(),
        warnedClick.add(target),
        log("warned_clickjacking",
        {
          matched:label.slice(0,
          80),
          framed:window.top!==window,
          why:"sensitive click happened in an embedded or covered context"
        });
        const ok=confirm("WardenOne clickjacking check: this sensitive button is inside a frame or covered context. Continue?");
        ok&&setTimeout(()=>target.click(),
        20)
      },
      !0)
    }
    catch(e){
      log("clickjacking_guard_failed",
      {
        error:String(e)
      })
    }
    /* Frame cookie guards live in anti-redirect.js because this engine runs only in the top frame.
       Retain the wrapper flag for SessionShield’s later cookie check. */
    let cookieBlockerInstalled=!1;
    if(WO.sessionShield)try{
      const mask=v=>(v=String(v||"")).length<=12?"****":v.slice(0,
      6)+"...hidden..."+v.slice(-4),
      looksLikeJWT=v=>/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(String(v||"")),
      TOKEN_KEY=/(token|auth|session|sess|jwt|bearer|access[_-]?token|id[_-]?token|refresh[_-]?token|api[_-]?key|secret|credential)/i,
      TOKEN_VAL=/^(ey[A-Za-z0-9_-]{8,}|[A-Fa-f0-9]{32,}|[A-Za-z0-9_-]{40,})$/,
      findings=[],
      seenPreviews=new Set,
      addFinding=(where,
      key,
      value)=>{
        const v=String(value||"");
        if(v.length<16)return;
        /* JWTs and credential-named fields carry evidence; an opaque string alone may be a tracking id or application
           state. */
        const namedLikeToken=TOKEN_KEY.test(key),
        isJwt=looksLikeJWT(v),
        base64ish=/^ey[A-Za-z0-9_-]{8,}$/.test(v),
        opaque=TOKEN_VAL.test(v),
        inUrl=/^URL/.test(where);
        let confidence=isJwt?"high":namedLikeToken?(opaque||base64ish?"high":"medium"):base64ish?"medium":opaque?"low":"";
        if(!confidence)return;
        /* Require a credential-shaped key or JWT in URLs; long tracking values such as ved and gs_lp are not credentials. */
        if(inUrl&&"low"===confidence)return;
        const previewKey=where+"|"+key+"|"+v.slice(0,
        8);
        if(seenPreviews.has(previewKey))return;
        seenPreviews.add(previewKey);
        const f={
          where:where,
          key:String(key).slice(0,
          60),
          preview:mask(v),
          confidence:confidence
        };
        if(looksLikeJWT(v))try{
          const payload=JSON.parse(atob(v.split(".")[1].replace(/-/g,
          "+").replace(/_/g,
          "/"))),
          now=Math.floor(Date.now()/1e3);
          f.jwt={
            exp:payload.exp||null,
            iss:payload.iss?String(payload.iss).slice(0,
            40):null,
            aud:payload.aud?String(payload.aud).slice(0,
            40):null,
            expired:payload.exp?payload.exp<now:null,
            longLived:payload.exp?payload.exp-(payload.iat||now)>604800:null
          }

        }
        catch(_){
          f.jwt={
            malformed:!0
          }

        }
        findings.push(f)
      },
      scanStorage=(store,
      label)=>{
        try{
          for(let i=0;
          i<store.length;
          i++){
            const k=store.key(i);
            addFinding(label,
            k,
            store.getItem(k))
          }

        }
        catch(_){

        }

      };
      scanStorage(window.localStorage,
      "localStorage"),
      scanStorage(window.sessionStorage,
      "sessionStorage");
      try{
        (document.cookie||"").split(";").forEach(c=>{
          const eq=c.indexOf("=");
          eq>0&&addFinding("cookie (readable)",
          c.slice(0,
          eq).trim(),
          c.slice(eq+1).trim())
        })
      }
      catch(_){

      }
      try{
        const checkParams=(str,
        label)=>{
          const sp=new URLSearchParams(str);
          for(const[k,
          v]of sp)addFinding(label,
          k,
          v)
        };
        checkParams(location.search.replace(/^\?/,
        ""),
        "URL query string"),
        checkParams(location.hash.replace(/^#/,
        ""),
        "URL hash")
      }
      catch(_){

      }
      try{
        window.name&&window.name.length>=16&&addFinding("window.name",
        "window.name",
        window.name)
      }
      catch(_){

      }
      let readableCookieCount=0;
      try{
        readableCookieCount=document.cookie?document.cookie.split(";").filter(s=>s.trim()).length:0
      }
      catch(_){

      }
      const onHttps="https:"===location.protocol,
      pageText=(document.title+" "+location.pathname).toLowerCase(),
      isSensitivePage=/(login|log-in|signin|sign-in|account|checkout|payment|password|auth)/.test(pageText),
      thirdPartyScripts=[];
      if(isSensitivePage)try{
        const here=regDomain(location.hostname);
        document.querySelectorAll("script[src]").forEach(s=>{
          try{
            const h=regDomain(new URL(s.src,
            location.href).hostname);
            !h||h===here||h.endsWith("."+here)||here.endsWith("."+h)||thirdPartyScripts.includes(h)||thirdPartyScripts.push(h)
          }
          catch(_){

          }

        })
      }
      catch(_){

      }
      window.__WO_SESSION__={
        host:location.hostname,
        findings:findings.slice(0,
        25),
        tokenCount:findings.length,
        readableCookieCount:readableCookieCount,
        onHttps:onHttps,
        isSensitivePage:isSensitivePage,
        thirdPartyScripts:thirdPartyScripts.slice(0,
        15),
        at:Date.now()
      };
      const SESSION_TRUSTED=/(^|\.)(spotify\.com|scdn\.co|spotifycdn\.com|youtube\.com|youtubei\.googleapis\.com|netflix\.com|nflxso\.net|twitch\.tv|x\.com|twitter\.com|discord\.com|discordapp\.com|slack\.com|figma\.com|notion\.so|dropbox\.com|drive\.google\.com|accounts\.google\.com|login\.microsoftonline\.com|outlook\.office\.com|icloud\.com)$/i.test(location.hostname);
      if(findings.length&&!SESSION_TRUSTED){
        const wheres=Array.from(new Set(findings.map(f=>f.where)));
        log("session_token_exposed",
        {
          count:findings.length,
          where:wheres.join(", ")
        })
      }
      isSensitivePage&&thirdPartyScripts.length&&log("login_thirdparty_scripts",
      {
        count:thirdPartyScripts.length
      })
    }
    catch(e){
      log("sessionshield_failed",
      {
        error:String(e)
      })
    }
    if(WO.blockTokenExfil||WO.continuousTokenScan||WO.detectSkimmers||WO.paymentCardGuard)try{
      const here=regDomain(location.hostname),
      TOKEN_EXFIL_TRUST_POLICY=(()=>{
        const normalizeHost=host=>String(host||"").trim().replace(/^\.+|\.+$/g,
        "").toLowerCase(),
        hostMatches=(host,
        domain)=>host===domain||host.endsWith("."+domain),
        hostMatchesAny=(host,
        domains)=>domains.some(domain=>hostMatches(host,
        domain)),
        globalDestinations=["google.com",
        "gstatic.com",
        "googleapis.com",
        "youtube.com",
        "youtube-nocookie.com",
        "youtu.be",
        "googlevideo.com",
        "ytimg.com",
        "ggpht.com",
        "twitch.tv",
        "ttvnw.net",
        "jtvnw.net",
        "twitchcdn.net",
        "facebook.com",
        "fbcdn.net",
        "apple.com",
        "icloud.com",
        "microsoft.com",
        "microsoftonline.com",
        "live.com",
        "office.com",
        "okta.com",
        "auth0.com",
        "onelogin.com",
        "duosecurity.com",
        "paypal.com",
        "paypalobjects.com",
        "stripe.com",
        "stripe.network",
        "braintreegateway.com",
        "braintreepayments.com",
        "adyen.com",
        "adyenpayments.com",
        "checkout.com",
        "cloudflare.com",
        "cloudflare.net",
        "hcaptcha.com",
        "recaptcha.net",
        "arkoselabs.com",
        "funcaptcha.com",
        /* AWS WAF's bot check posts its own challenge token to <id>.token.awswaf.com; refusing it left
           IMDb's first visit blank. */
        "awswaf.com",
        "gravatar.com",
        /* Spotify’s public OAuth API accepts third-party apps’ access tokens. Treat those calls as
           tokens returning to their issuer rather than requiring an exception for each app. */
        "spotify.com",
        "scdn.co",
        "spotifycdn.com",
        /* DRM license services receive a player's playback license token by design. Vimeo uses
           ExpressPlay's PlayReady license path whenever Edge cannot use Widevine. */
        "expressplay.com",
        /* A consent manager stores the visitor's choice with its own consent token; refusing it loses the refusal. */
        "onetrust.com",
        "cookielaw.org"],
        families=[{
          pages:["spotify.com",
          "scdn.co",
          "spotifycdn.com"],
          destinations:["spotify.com",
          "scdn.co",
          "spotifycdn.com",
          "spotify.map.fastly.net"]
        },
        {
          pages:["youtube.com",
          "youtubei.googleapis.com"],
          destinations:["youtube.com",
          "youtube-nocookie.com",
          "youtu.be",
          "googlevideo.com",
          "ytimg.com",
          "youtubei.googleapis.com",
          "ggpht.com",
          "google.com",
          "googleapis.com",
          "gstatic.com",
          "googleusercontent.com"]
        },
        {
          pages:["netflix.com",
          "nflxso.net"],
          destinations:["netflix.com",
          "nflxso.net",
          "nflxvideo.net",
          "nflximg.net"]
        },
        {
          pages:["twitch.tv"],
          destinations:["twitch.tv",
          "ttvnw.net",
          "jtvnw.net",
          "twitchcdn.net"]
        },
        {
          pages:["x.com",
          "twitter.com"],
          destinations:["x.com",
          "twitter.com",
          "twimg.com",
          "t.co"]
        },
        {
          pages:["tiktok.com"],
          destinations:["tiktokv.com","tiktokv.eu","tiktokw.eu"]
        },
        {
          /* Balsamiq Cloud's project store and live editing servers; its analytics host stays blocked. */
          pages:["balsamiq.cloud"],
          destinations:["bas20.balsamiq.com","rte.balsamiq.com"]
        },
        {
          /* Bleacher Report's own sports data and its owner's video platform; the data platform there stays blocked. */
          pages:["bleacherreport.com"],
          destinations:["sportsplatform.io","ngtv.io"]
        },
        {
          /* Spotify is already covered by globalDestinations; keep that policy in one place. */
          pages:["discord.com",
          "discordapp.com"],
          destinations:["discord.com",
          "discordapp.com",
          "discordapp.net",
          "discord.gg"]
        },
        {
          pages:["github.com",
          "github.dev"],
          destinations:["github.com",
          "githubusercontent.com",
          "githubassets.com",
          "github.io",
          "githubapp.com",
          "githubcopilot.com",
          "github.dev"]
        },
        {
          pages:["gptzero.me"],
          destinations:["gptzero.me",
          "supabase.co"]
        },
        {
          pages:["slack.com"],
          destinations:["slack.com",
          "slack-edge.com",
          "slack-files.com",
          "slack-imgs.com",
          "slackb.com"]
        },
        {
          pages:["figma.com"],
          destinations:["figma.com",
          "figmausercontent.com"]
        },
        {
          pages:["notion.so"],
          destinations:["notion.so",
          "notion.site",
          "notion-static.com"]
        },
        {
          pages:["naturalreaders.com"],
          destinations:["2poo4vxwjc.execute-api.us-east-1.amazonaws.com",
          "r0lk19wn54.execute-api.us-east-1.amazonaws.com"]
        },
        {
          pages:["dropbox.com"],
          destinations:["dropbox.com",
          "dropboxapi.com",
          "dropboxusercontent.com",
          "dropboxstatic.com"]
        },
        {
          pages:["drive.google.com",
          "accounts.google.com"],
          destinations:["google.com",
          "googleapis.com",
          "gstatic.com",
          "googleusercontent.com"]
        },
        {
          /* office.com covers Microsoft 365 app subdomains; SharePoint hosts their uploads across the service family. */
          pages:["login.microsoftonline.com",
          "outlook.office.com",
          "office.com",
          "office365.com",
          "microsoft365.com",
          "microsoft.com",
          "sharepoint.com",
          "onmicrosoft.com",
          "live.com"],
          destinations:["microsoft.com",
          "microsoft365.com",
          "microsoftonline.com",
          "live.com",
          "outlook.com",
          "office.com",
          "office365.com",
          "office.net",
          "sharepoint.com",
          "sharepointonline.com",
          "onmicrosoft.com",
          "onedrive.com",
          "1drv.ms",
          /* OneDrive and SharePoint move file content over svc.ms. */
          "svc.ms",
          "msftauth.net",
          "msauth.net",
          "azure.com",
          "azureedge.net",
          "aka.ms"]
        },
        {
          pages:["icloud.com"],
          destinations:["apple.com",
          "icloud.com",
          "me.com",
          "apple-cloudkit.com",
          "cdn-apple.com"]
        }],
        /* Anyone can open a project on these platforms, so no host on them is a trusted destination, and the page
           naming one in its markup proves nothing: a script on the page can add that markup. A token still passes
           when it was issued for that exact project (boundTo). */
        managedBackends=["supabase.co",
        "supabase.in",
        "firebaseio.com",
        "firebaseapp.com",
        "cloudfunctions.net",
        "appwrite.io"],
        /* An app's own backend where its sign in token is not bound to the host: Accent Changer signs in with Firebase
           project accent-changer-c1eac and calls functions in accent-changer-502017. Only its credential headers are
           excused; the body, the address and every other header are still inspected. */
        serviceBackends=[{
          pages:["accentchanger.com"],
          destinations:["europe-west1-accent-changer-502017.cloudfunctions.net"]
        }],
        jwtClaims=token=>{
          try{
            const part=String(token).split(".")[1].replace(/-/g,"+").replace(/_/g,"/"),
            claims=JSON.parse(atob(part+"===".slice((part.length+3)%4)));
            return claims&&"object"==typeof claims?claims:null
          }
          catch(_){
            return null
          }
        },
        platformProject=target=>{
          let m;
          if(m=/^([a-z0-9-]+)\.supabase\.(?:co|in)$/.exec(target))return{kind:"supabase",id:m[1]};
          if(m=/^[a-z]+-[a-z]+\d+-([a-z0-9-]+)\.cloudfunctions\.net$/.exec(target))return{kind:"firebase",id:m[1]};
          if(m=/^([a-z0-9-]+?)(?:-default-rtdb)?\.firebaseio\.com$/.exec(target))return{kind:"firebase",id:m[1]};
          if(m=/^([a-z0-9-]+)\.firebaseapp\.com$/.exec(target))return{kind:"firebase",id:m[1]};
          return null
        },
        boundTo=(token,targetHost)=>{
          const target=normalizeHost(targetHost),
          claims=target&&jwtClaims(token);
          if(!claims)return!1;
          let issuer=null;
          try{
            issuer=claims.iss?new URL(String(claims.iss)):null
          }
          catch(_){}
          if(issuer&&normalizeHost(issuer.hostname)===target)return!0;
          const project=hostMatchesAny(target,
          managedBackends)&&platformProject(target);
          if(!project)return!1;
          if("supabase"===project.kind)return claims.ref===project.id;
          /* A Firebase sign in token names its project as the securetoken issuer's path and as its audience. */
          return!!issuer&&"https:"===issuer.protocol&&"securetoken.google.com"===issuer.hostname&&issuer.pathname==="/"+project.id&&[].concat(claims.aud||[]).map(String).includes(project.id)
        },
        trusted=(pageHost,
        targetHost)=>{
          const page=normalizeHost(pageHost),
          target=normalizeHost(targetHost);
          if(!page||!target)return!1;
          if(hostMatchesAny(target,
          globalDestinations))return!0;
          const family=families.find(candidate=>hostMatchesAny(page,
          candidate.pages));
          return!!family&&hostMatchesAny(target,
          family.destinations)
        };
        trusted.serviceCredential=(pageHost,targetHost)=>{
          const page=normalizeHost(pageHost),
          target=normalizeHost(targetHost),
          entry=page&&serviceBackends.find(candidate=>hostMatchesAny(page,
          candidate.pages));
          return!!entry&&entry.destinations.includes(target)
        };
        trusted.boundTo=boundTo;
        return trusted
      })(),
      suppressExpectedTokenLog=/(^|\.)(spotify\.com|scdn\.co|spotifycdn\.com|youtube\.com|youtubei\.googleapis\.com|netflix\.com|nflxso\.net|twitch\.tv|x\.com|twitter\.com|discord\.com|discordapp\.com|slack\.com|figma\.com|notion\.so|dropbox\.com|drive\.google\.com|accounts\.google\.com|login\.microsoftonline\.com|outlook\.office\.com|icloud\.com)$/i.test(location.hostname),
      looksLikeJWT2=v=>/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(String(v||"")),
      normalizeTokenKey=key=>String(key||"").trim().replace(/^["']|["']$/g,
      "").replace(/([a-z0-9])([A-Z])/g,
      "$1_$2").replace(/[^A-Za-z0-9]+/g,
      "_").replace(/^_+|_+$/g,
      "").toLowerCase(),
      SENSITIVE_KEY_COMPONENT=/(^|_)(?:token|auth|authorization|session|sess|jwt|bearer|secret|credential|password|passwd)(?:_|$)|(^|_)(?:api|private|csrf|xsrf|access|refresh|identity|client)_(?:key|token|secret|id)(?:_|$)/,
      SENSITIVE_HEADER_KEY=/^(?:authorization|proxy_authorization|cookie|x_api_key|x_auth_token|x_csrf_token)$/,
      keyIsChallengeResponse=key=>{
        const parts=normalizeTokenKey(key).split("_").filter(Boolean),
        challenge=parts.some(part=>/^(?:captcha|challenge|verification|human)$/.test(part)||/^[a-z0-9]{1,3}captcha$/.test(part)),
        forbidden=parts.some(part=>/^(?:auth|authorization|session|sess|jwt|bearer|secret|credential|password|passwd|api|private|csrf|xsrf|access|refresh|identity|client)$/.test(part));
        return challenge&&!forbidden
      },
      TOK=/^(ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|[A-Fa-f0-9]{32,}|[A-Za-z0-9_\-]{40,})$/,
      TOK_ANY=/\b(ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|[A-Fa-f0-9]{32,}|[A-Za-z0-9_\-]{40,})\b/,
      JWT_ANY=/(?:^|[^A-Za-z0-9_-])ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:$|[^A-Za-z0-9_-])/,
      keyIsSensitive=key=>{
        const normalized=normalizeTokenKey(key);
        return!!normalized&&!keyIsChallengeResponse(normalized)&&(SENSITIVE_HEADER_KEY.test(normalized)||SENSITIVE_KEY_COMPONENT.test(normalized))
      },
      valueLooksSecret=value=>{
        const normalized=String(value||"").trim().replace(/^Bearer\s+/i,
        "").replace(/^["']|["']$/g,
        "");
        return normalized.length>=16&&(TOK.test(normalized)||looksLikeJWT2(normalized)||TOK_ANY.test(normalized))
      },
      tokenPrefixes=new Set,
      noteToken=v=>{
        (v=String(v||"")).length>=20&&(TOK.test(v)||looksLikeJWT2(v))&&tokenPrefixes.add(v.slice(0,
        16))
      };
      try{
        for(let i=0;
        i<localStorage.length;
        i++)noteToken(localStorage.getItem(localStorage.key(i)));
        for(let i=0;
        i<sessionStorage.length;
        i++)noteToken(sessionStorage.getItem(sessionStorage.key(i)));
        (document.cookie||"").split(";").forEach(c=>{
          const eq=c.indexOf("=");
          eq>0&&noteToken(c.slice(eq+1).trim())
        })
      }
      catch(_){

      }
      const dataToString=data=>{
        try{
          if(null==data)return"";
          if("string"==typeof data)return data;
          if("undefined"!=typeof URLSearchParams&&data instanceof URLSearchParams)return data.toString();
          if("undefined"!=typeof FormData&&data instanceof FormData){
            const parts=[];
            return data.forEach((v,
            k)=>parts.push(String(k)+"="+String(v))),
            parts.join("&")
          }
          if("undefined"!=typeof Headers&&data instanceof Headers){
            const parts=[];
            return data.forEach((v,
            k)=>parts.push(String(k)+": "+String(v))),
            parts.join("\n")
          }
          if(Array.isArray(data))return data.map(p=>Array.isArray(p)?p.join("="):String(p)).join("&");
          if("undefined"!=typeof ArrayBuffer&&(data instanceof ArrayBuffer||ArrayBuffer.isView(data)))try{
            return(data.byteLength||0)>524288?"":new TextDecoder("utf-8").decode(data)
          }
          catch(_){
            return""
          }
          if("undefined"!=typeof Blob&&data instanceof Blob)return"";
          if("object"==typeof data)try{
            return JSON.stringify(data)
          }
          catch(_){

          }
          return data&&data.toString?data.toString():""
        }
        catch(_){
          return""
        }

      },
      headersToString=(...headersList)=>{
        const out=[];
        for(const headers of headersList)if(headers)try{
          "string"==typeof headers?out.push(headers):"undefined"!=typeof Headers&&headers instanceof Headers?headers.forEach((v,
          k)=>out.push(String(k)+": "+String(v))):Array.isArray(headers)?headers.forEach(p=>{
            Array.isArray(p)&&out.push(String(p[0])+": "+String(p[1]))
          }):"object"==typeof headers&&Object.keys(headers).forEach(k=>out.push(String(k)+": "+String(headers[k])))
        }
        catch(_){

        }
        return out.join("\n")
      },
      b64Cores=v=>{
        const out=[];
        try{
          const s=String(v||"");
          if(s.length<12)return out;
          for(let k=0;
          k<3;
          k++){
            const core=btoa("xx".slice(0,
            k)+s).slice(4,
            -4);
            core.length>=10&&out.push(core)
          }

        }
        catch(_){

        }
        return out
      },
      hayHasEncoded=(hay,
      v)=>{
        const s=String(hay||"");
        if(!s)return!1;
        for(const core of b64Cores(v))if(-1!==s.indexOf(core))return!0;
        return!1
      },
      stringHasToken=text=>{
        try{
          const s=String(text||"");
          if(!s||s.length<16)return!1;
          if(JWT_ANY.test(s)||hasKnownTokenPrefix(s))return!0;
          for(const line of s.split(/\r?\n/)){
            const colon=line.indexOf(":");
            if(colon>0&&SENSITIVE_HEADER_KEY.test(normalizeTokenKey(line.slice(0,
            colon)))&&valueLooksSecret(line.slice(colon+1)))return!0
          }
          try{
            const params=new URLSearchParams(s.replace(/^[?#]/,
            ""));
            for(const[k,
            v]of params)if(keyIsSensitive(k)&&valueLooksSecret(v))return!0
          }
          catch(_){

          }
          try{
            const parsed=JSON.parse(s);
            let visited=0;
            const walk=(value,
            key,
            depth)=>{
              if(++visited>96||depth>5)return!1;
              if(null==value)return!1;
              if("object"!=typeof value)return keyIsSensitive(key)&&valueLooksSecret(value);
              if(Array.isArray(value))return value.some(item=>walk(item,
              key,
              depth+1));
              return Object.keys(value).slice(0,
              64).some(child=>walk(value[child],
              child,
              depth+1))
            };
            if(walk(parsed,
            "",
            0))return!0
          }
          catch(_){

          }
          const pairRe=/(?:^|[?&\n{,;])\s*["']?([A-Za-z0-9_-]{1,64})["']?\s*(?:=|:)\s*["']?(?:Bearer\s+)?([A-Za-z0-9_.-]{16,})/gi;
          let match;
          for(;null!==(match=pairRe.exec(s));)if(keyIsSensitive(match[1])&&valueLooksSecret(match[2]))return!0;
          return!1
        }
        catch{
          return!1
        }

      },
      hasKnownTokenPrefix=text=>{
        const s=String(text||"");
        for(const pre of tokenPrefixes)if(pre.length>=12&&-1!==s.indexOf(pre))return!0;
        return!1
      },
      urlHasToken=url=>{
        try{
          const u=new URL(url,
          location.href);
          return stringHasToken(u.href)
        }
        catch{
          return!1
        }

      },
      /* LINKS A SERVER HANDED OUT: share anti-redirect.js’s signed-media URL policy.
         Require the exact issued path and all token-like query values; accept only readable HTTP(S) responses.
         A same-site response echoing its request does not issue a credential. */
      ISSUED_LIMIT=3000,
      ISSUED_SCAN_MAX=2097152,
      ISSUED_HINT=/(?:[?&#;]|\\u0026|&amp;)[A-Za-z0-9_.-]{0,40}(?:token|auth|sess|jwt|bearer|secret|credential|passw|key)[A-Za-z0-9_.-]{0,40}=|ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\./i,
      /* Stored identifiers can trigger the request guard without a sensitive key name.
         The response prefilter must recognize them too, including Bilibili's buvid. */
      issuedHint=text=>ISSUED_HINT.test(text)||hasKnownTokenPrefix(text),
      issuedLinks=new Map,
      issuedPatterns=[],
      linkTokenParts=u=>{
        const parts=[];
        const tail=String(u.search||"")+String(u.hash||"");
        for(const j of tail.match(/ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)||[])parts.length<24&&parts.push(j);
        for(const piece of[u.search,u.hash])try{
          for(const[k,v]of new URLSearchParams(String(piece||"").replace(/^[?#]/,"")))parts.length<24&&keyIsSensitive(k)&&valueLooksSecret(v)&&parts.push(String(v));
        }catch(_){}
        for(const pre of tokenPrefixes)-1!==u.href.indexOf(pre)&&parts.push(pre);
        return parts;
      },
      linkWasIssued=url=>{
        try{
          const u=new URL(url,location.href);
          const href=u.href.split("#")[0];
          const list=issuedLinks.get(u.origin+u.pathname);
          if(list){
            const parts=linkTokenParts(u);
            for(const rec of list)if(parts.every(p=>-1!==rec.indexOf(p)||-1!==rec.indexOf(encodeURIComponent(p))))return!0;
          }
          for(const re of issuedPatterns)if(re.test(href))return!0;
        }catch(_){}
        return!1;
      },
      rememberIssued=(raw,base,echo)=>{
        try{
          const u=new URL(String(raw||"").trim(),base);
          if(!/^https?:$/.test(u.protocol))return;
          const href=u.href.split("#")[0];
          if(!urlHasToken(href))return;
          if(echo){
            for(const p of linkTokenParts(u))if(-1!==echo.indexOf(p))return;
          }
          const key=u.origin+u.pathname;
          let list=issuedLinks.get(key);
          if(list)issuedLinks.delete(key);else list=[];
          issuedLinks.set(key,list);
          if(-1===list.indexOf(href)){
            list.push(href);
            if(list.length>8)list.shift();
          }
          for(;issuedLinks.size>ISSUED_LIMIT;)issuedLinks.delete(issuedLinks.keys().next().value);
        }catch(_){}
      },
      rememberTemplate=(template,base)=>{
        try{
          const filled=String(template||"").replace(/\$\$/g,"w0dollarx").replace(/\$[A-Za-z]+(?:%0\d+d)?\$/g,"w0slotx");
          const href=new URL(filled,base).href.split("#")[0];
          if(-1===href.indexOf("w0slotx")){
            rememberIssued(href.replace(/w0dollarx/g,"$"),base,"");
            return;
          }
          if(!/^https?:/i.test(href))return;
          const source="^"+href.split("w0slotx").map(piece=>piece.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("[^/?#&]*").replace(/w0dollarx/g,"\\$")+"$";
          if(issuedPatterns.length>=200)issuedPatterns.shift();
          issuedPatterns.push(new RegExp(source));
        }catch(_){}
      },
      noteIssued=(text,responseUrl,request)=>{
        try{
          if("string"!=typeof text||!text||text.length>ISSUED_SCAN_MAX)return;
          if(!issuedHint(text))return;
          const base=new URL(String(responseUrl||""));
          if(!/^https?:$/.test(base.protocol))return;
          const echo=request&&request.sameParty?String(request.url||"")+"\n"+String(request.body||""):"";
          const head=text.slice(0,4096);
          let found=0;
          if(/^\s*#EXTM3U/.test(head)){
            const lines=text.split(/\r?\n/);
            for(let i=0;i<lines.length&&found<6000;i++){
              const line=lines[i].trim();
              if(!line||!issuedHint(line))continue;
              if("#"!==line.charAt(0)){
                found++;
                rememberIssued(line,base,echo);
                continue;
              }
              const uri=/URI="([^"]+)"/.exec(line);
              if(uri){
                found++;
                rememberIssued(uri[1],base,echo);
              }
            }
          }else if(/<MPD[\s>]/.test(head)){
            const unxml=v=>String(v||"").replace(/&amp;/g,"&");
            const bases=[];
            const baseRe=/<BaseURL[^>]*>\s*([^<\s]+)\s*<\/BaseURL>/gi;
            let m;
            for(;(m=baseRe.exec(text))&&bases.length<20;){
              try{
                bases.push(new URL(unxml(m[1]),bases.length?bases[bases.length-1]:base));
              }catch(_){}
              try{
                bases.push(new URL(unxml(m[1]),base));
              }catch(_){}
            }
            if(!bases.length)bases.push(base);
            const attrRe=/\b(?:media|initialization|sourceURL)="([^"]+)"/g;
            for(;(m=attrRe.exec(text))&&found<2000;){
              const value=unxml(m[1]);
              if(!issuedHint(value))continue;
              found++;
              for(const b of bases)-1!==value.indexOf("$")?rememberTemplate(value,b):rememberIssued(value,b,echo);
            }
          }
          if(-1===text.indexOf("http"))return;
          let flat=text;
          if(-1!==flat.indexOf("\\/"))flat=flat.replace(/\\\//g,"/");
          if(/\\u0026/i.test(flat))flat=flat.replace(/\\u0026/gi,"&");
          if(-1!==flat.indexOf("&amp;"))flat=flat.replace(/&amp;/g,"&");
          const linkRe=/https?:\/\/[^\s"'<>\x60\\()[\]{}|^]+/g;
          let link;
          for(;(link=linkRe.exec(flat))&&found<2000;){
            if(!issuedHint(link[0]))continue;
            found++;
            rememberIssued(link[0],base,echo);
          }
        }catch(_){}
      },
      jsonText=value=>{
        const out=[];
        let seen=0;
        const walk=(v,depth)=>{
          if(++seen>20000||depth>12||out.length>2000)return;
          if("string"==typeof v){
            if((-1!==v.indexOf("://")||-1!==v.indexOf("#EXTM3U"))&&issuedHint(v))out.push(v);
            return;
          }
          if(!v||"object"!=typeof v)return;
          if(Array.isArray(v)){
            for(let i=0;i<v.length;i++)walk(v[i],depth+1);
            return;
          }
          for(const k in v)Object.prototype.hasOwnProperty.call(v,k)&&walk(v[k],depth+1);
        };
        try{
          walk(value,0);
        }catch(_){}
        return out.join("\n");
      },
      textualType=t=>/mpegurl|dash\+xml|xml|json|javascript|text\/|vtt/i.test(String(t||"")),
      bufferText=b=>{
        try{
          return!b||(b.byteLength||0)>ISSUED_SCAN_MAX||"undefined"==typeof TextDecoder?"":new TextDecoder("utf-8").decode(b);
        }catch(_){
          return"";
        }
      },
      requestOf=(url,body)=>{
        let same=!1;
        try{
          const h=regDomain(new URL(url,location.href).hostname);
          same=!h||h===here||h.endsWith("."+here)||here.endsWith("."+h);
        }catch(_){
          same=!0;
        }
        return same?{sameParty:!0,url:String(url||""),body:dataToString(body).slice(0,65536)}:{sameParty:!1};
      },
      watchResponse=(response,url,body)=>{
        try{
          if(!response||"function"!=typeof response.text||!/^https?:/i.test(String(response.url||"")))return;
          const type=String(response.headers&&response.headers.get&&response.headers.get("content-type")||"").toLowerCase();
          if(/event-stream|ndjson|^(?:image|video|audio|font)\//.test(type))return;
          const request=requestOf(url,body);
          const note=t=>noteIssued(t,response.url,request);
          const rText=response.text,
          rJson=response.json,
          rBuf=response.arrayBuffer,
          rClone=response.clone;
          response.text=function(){
            return rText.apply(this,arguments).then(t=>(note(t),t));
          };
          if("function"==typeof rJson)response.json=function(){
            return rText.apply(this,arguments).then(t=>(note(t),JSON.parse(t)));
          };
          if("function"==typeof rBuf&&textualType(type))response.arrayBuffer=function(){
            return rBuf.apply(this,arguments).then(b=>(note(bufferText(b)),b));
          };
          if("function"==typeof rClone)response.clone=function(){
            const copy=rClone.apply(this,arguments);
            watchResponse(copy,url,body);
            return copy;
          };
        }catch(_){}
      },
      xhrDone=function(){
        try{
          if(4!==this.readyState)return;
          try{
            this.removeEventListener("readystatechange",xhrDone,!0);
          }catch(_){}
          if(!(this.status>=200&&this.status<400))return;
          const t=this.responseType;
          let text="";
          if(""===t||"text"===t)text=this.responseText;else if("json"===t)text=jsonText(this.response);else if("arraybuffer"===t&&textualType(this.getResponseHeader&&this.getResponseHeader("content-type")))text=bufferText(this.response);else return;
          noteIssued(text,this.responseURL,requestOf(this.__wo_url,this.__wo_body));
        }catch(_){}
      },
      /* As in credentialFramePlaylistFallback, allow a plain GET for a decrypted .m3u8/.mpd playlist on a media page unless
         it carries a stored token. Referenced resources still need response evidence. */
      PLAYLIST_PATH=/\.(?:m3u8|m3u|mpd)$/i,
      playlistFallback=(data,url,method)=>{
        if(null!=data&&""!==data)return!1;
        if(method&&!/^(?:GET|HEAD)$/i.test(String(method)))return!1;
        try{
          if(!PLAYLIST_PATH.test(new URL(url,location.href).pathname))return!1;
          if(!(document.getElementsByTagName("video").length||document.getElementsByTagName("audio").length))return!1;
        }catch(_){
          return!1;
        }
        return!hasKnownTokenPrefix(String(url||""));
      },
      /* An S3 upload form carries the site's temporary AWS key in x-amz-security-token, which only S3 can use.
         Leave that one field out when the form's own signed policy binds it to the bucket it is posted to. */
      S3_UPLOAD_HOST=/^(?:([a-z0-9][a-z0-9.-]*[a-z0-9])\.)?s3(?!-website)(?:-accelerate(?:\.dualstack)?|\.dualstack\.[a-z0-9-]+|[.-][a-z0-9-]+)?\.amazonaws\.com$/,
      policyValues=(conditions,field)=>{
        const out=[];
        for(const c of conditions){
          if(Array.isArray(c)){
            3===c.length&&"eq"===String(c[0]).toLowerCase()&&"$"+field===String(c[1]).toLowerCase()&&out.push(String(c[2]));
          }else if(c&&"object"==typeof c)for(const k of Object.keys(c))k.toLowerCase()===field&&out.push(String(c[k]));
        }
        return out;
      },
      s3UploadScanData=(data,url)=>{
        try{
          if("undefined"==typeof FormData||!(data instanceof FormData))return data;
          const u=new URL(url,location.href),
          m="https:"===u.protocol&&S3_UPLOAD_HOST.exec(u.hostname.toLowerCase());
          if(!m)return data;
          const bucket=m[1]||decodeURIComponent(u.pathname.split("/")[1]||"");
          let policy="",token="",tokens=0;
          data.forEach((v,k)=>{
            const name=String(k).toLowerCase();
            if("policy"===name)policy=String(v);else if("x-amz-security-token"===name)tokens++,token=String(v);
          });
          if(1!==tokens||!bucket||policy.length>32768||!/^[A-Za-z0-9+\/]{100,}={0,2}$/.test(token)||hasKnownTokenPrefix(token))return data;
          const conditions=JSON.parse(atob(policy)).conditions;
          if(!Array.isArray(conditions)||policyValues(conditions,"bucket").some(b=>b!==bucket)||-1===policyValues(conditions,"x-amz-security-token").indexOf(token))return data;
          const parts=[];
          data.forEach((v,k)=>{
            "x-amz-security-token"!==String(k).toLowerCase()&&parts.push(String(k)+"="+String(v));
          });
          return parts.join("&");
        }catch(_){
          return data;
        }
      },
      CREDENTIAL_HEADER_KEY=/^(?:authorization|x_api_key|x_auth_token)$/,
      JWT_ALL=/ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
      targetHostOf=url=>{
        try{
          return new URL(url,location.href).hostname
        }
        catch(_){
          return""
        }
      },
      /* A token issued for the very host it is sent to is not leaving: it is going home. */
      dropBound=(text,host)=>{
        const s=String(text||"");
        return host&&-1!==s.indexOf("ey")?s.replace(JWT_ALL,jwt=>TOKEN_EXFIL_TRUST_POLICY.boundTo(jwt,host)?"":jwt):s
      },
      dropServiceCredentials=(text,host)=>TOKEN_EXFIL_TRUST_POLICY.serviceCredential(location.hostname,host)?String(text||"").split(/\r?\n/).filter(line=>{
        const colon=line.indexOf(":");
        return!(colon>0&&CREDENTIAL_HEADER_KEY.test(normalizeTokenKey(line.slice(0,colon))))
      }).join("\n"):String(text||""),
      /* A token in what is SENT (body, headers) always counts; one in the URL counts unless
         a server handed out that very link (linkWasIssued), or it is a playing page's own
         first playlist (playlistFallback). Tokens bound to the destination, and a listed
         service backend's credential headers, are left out first. */
      bodyHasToken=(data,
      url,
      headers,
      method)=>{
        const host=targetHostOf(url);
        return stringHasToken(dropBound(dataToString(s3UploadScanData(data,url)),host))||stringHasToken(dropBound(dropServiceCredentials(headersToString(headers),host),host))||!!url&&urlHasToken(dropBound(String(url),host))&&!linkWasIssued(url)&&!playlistFallback(data,url,method)
      },
      destIsForeign=url=>{
        try{
          /* regDomain only drops www, so on edition.cnn.com CNN's own API at api.bolt.cnn.com counted as another domain
             and its video player could not start. sameSiteIdentity follows the public suffix list: github.io tenants stay apart. */
          const target=new URL(url,
          location.href),
          h=regDomain(target.hostname);
          return!(!h||h===here||h.endsWith("."+here)||here.endsWith("."+h)||"function"==typeof sameSiteIdentity&&sameSiteIdentity(target.hostname,
          location.hostname))&&!TOKEN_EXFIL_TRUST_POLICY(location.hostname,
          target.hostname)&&h
        }
        catch{
          return!1
        }

      };
      if(WO.blockTokenExfil){
        let exfilCount=0;
        const flagExfil=dest=>{
          ++exfilCount<=50&&log("blocked_token_exfil",
          {
            dest:String(dest).slice(0,
            60)
          })
        };
        if(window.fetch){
          const rf=window.fetch;
          window.fetch=function(input,
          init){
            try{
              const url="string"==typeof input?input:input&&input.url,
              dest=destIsForeign(url);
              if(dest){
                const body=init&&init.body||input&&input.body,
                headers=headersToString(input&&input.headers,
                init&&init.headers),
                method=init&&init.method||input&&"object"==typeof input&&input.method||"GET";
                if(bodyHasToken(body,
                url,
                headers,
                method))return flagExfil(dest),
                Promise.reject(new DOMException("Blocked by WardenOne SessionShield",
                "SecurityError"))
              }

            }
            catch(_){

            }
            const pending=rf.apply(this,
            arguments);
            try{
              const reqUrl="string"==typeof input?input:input&&(input.url||input.href);
              if(pending&&"function"==typeof pending.then)pending.then(r=>watchResponse(r,reqUrl,init&&init.body||input&&input.body),()=>{});
            }catch(_){}
            return pending;
          }

        }
        if(navigator.sendBeacon){
          const rb=navigator.sendBeacon.bind(navigator);
          (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
          data){
            const dest=destIsForeign(url);
            return dest&&bodyHasToken(data,
            url,
            null,
            "POST")?(flagExfil(dest),
            !1):rb(url,
            data)
          }

        }
        if(window.XMLHttpRequest){
          const RX=window.XMLHttpRequest,
          oOpen=RX.prototype.open;
          RX.prototype.open=function(m,
          url,
          ...rest){
            return this.__wo_dest=destIsForeign(url),
            this.__wo_url=url,
            this.__wo_method=m,
            this.addEventListener("readystatechange",xhrDone,!0),
            this.__wo_headers=[],
            oOpen.call(this,
            m,
            url,
            ...rest)
          };
          const oSetHeader=RX.prototype.setRequestHeader;
          oSetHeader&&(RX.prototype.setRequestHeader=function(name,
          value){
            try{
              this.__wo_headers&&this.__wo_headers.push(String(name)+": "+String(value))
            }
            catch(_){

            }
            return oSetHeader.call(this,
            name,
            value)
          });
          const oSend=RX.prototype.send;
          RX.prototype.send=function(body){
            if(this.__wo_body=body,!this.__wo_dest||!bodyHasToken(body,
            this.__wo_url,
            this.__wo_headers&&this.__wo_headers.join("\n"),
            this.__wo_method))return oSend.apply(this,
            arguments);
            flagExfil(this.__wo_dest);
            try{
              __woFailXhr(this)
            }
            catch(_){

            }

          }

        }

      }
      if(WO.continuousTokenScan){
        const watchStore=(proto,
        label)=>{
          try{
            const oSet=proto.setItem;
            proto.setItem=function(k,
            v){
              try{
                String(v||"").length>=20&&(TOK.test(String(v))||looksLikeJWT2(String(v)))&&(noteToken(v),
                suppressExpectedTokenLog||log("session_token_written",
                {
                  where:label,
                  key:String(k).slice(0,
                  40)
                }))
              }
              catch(_){

              }
              return oSet.apply(this,
              arguments)
            }

          }
          catch(_){

          }

        };
        watchStore(Storage.prototype,
        "storage");
        try{
          const cookieDesc=Object.getOwnPropertyDescriptor(Document.prototype,
          "cookie");
          !cookieBlockerInstalled&&cookieDesc&&cookieDesc.configurable&&cookieDesc.set&&Object.defineProperty(document,
          "cookie",
          {
            configurable:!0,
            get:()=>cookieDesc.get.call(document),
            set(val){
              try{
                const eq=String(val).indexOf("="),
                v=eq>0?String(val).slice(eq+1).split(";")[0].trim():"";
                v.length>=20&&(TOK.test(v)||looksLikeJWT2(v))&&(noteToken(v),
                suppressExpectedTokenLog||log("session_token_written",
                {
                  where:"cookie"
                }))
              }
              catch(_){

              }
              return cookieDesc.set.call(document,
              val)
            }

          })
        }
        catch(_){

        }

      }
      if(WO.detectSkimmers){
        const isSensitiveField=el=>el&&"INPUT"===el.tagName&&"range"!==String(el.type||"").toLowerCase()&&("password"===el.type||/card|cvv|cvc|ccnum|cardnumber|creditcard|securitycode/i.test((el.name||"")+(el.autocomplete||"")+(el.id||""))||/cc-(number|csc)/i.test(el.autocomplete||"")),
        skimmerPageSensitive=()=>{
          try{
            const pageText=(document.title+" "+location.pathname+" "+location.search).toLowerCase();
            return/(login|signin|sign-in|account|checkout|payment|pay|billing|password|card|credit)/.test(pageText)||!!document.querySelector('input[type="password"], input[autocomplete*="cc-"], input[name*="card" i], input[name*="cvv" i], input[name*="cvc" i]')
          }
          catch(_){
            return!1
          }

        },
        armSkimmerGuard=()=>{
          const fp=regDomain(location.hostname),
          callerForeign=()=>{
            try{
              const urls=((new Error).stack||"").match(/https?:\/\/[^\s):]+/g)||[];
              for(const u of urls){
                let h;
                try{
                  h=regDomain(new URL(u).hostname)
                }
                catch{
                  continue
                }
                if(h&&h!==fp&&!h.endsWith("."+fp)&&!fp.endsWith("."+h)&&!/^(google\.com|gstatic\.com|googleapis\.com|cloudflare\.com|cloudflare\.net|cloudflareinsights\.com|jsdelivr\.net|unpkg\.com|jquery\.com|bootstrapcdn\.com|stripe\.com|stripe\.network|paypal\.com|paypalobjects\.com|braintreegateway\.com|braintree-api\.com|adyen\.com|recaptcha\.net|hcaptcha\.com)$/i.test(h))return h
              }

            }
            catch(_){

            }
            return null
          };
          let skimWarned=!1;
          const capturedSensitive=new Set;
          woOn(document,"input",
          e=>{
            try{
              const el=e.target;
              if(isSensitiveField(el)&&el.value){
                const v=String(el.value).replace(/\s/g,
                "");
                v.length>=8&&capturedSensitive.size<60&&capturedSensitive.add(v)
              }

            }
            catch(_){

            }

          },
          !0);
          const warnSkim=why=>{
            skimWarned||(skimWarned=!0,
            log("skimmer_suspected",
            {
              why:String(why).slice(0,
              70)
            }))
          };
          try{
            const oAdd=EventTarget.prototype.addEventListener;
            EventTarget.prototype.addEventListener=function(type,
            listener,
            opts){
              try{
                if(WO.detectSkimmers&&isSensitiveField(this)&&/^(keydown|keyup|keypress|input|change)$/.test(type)){
                  const foreign=callerForeign();
                  foreign&&warnSkim("third party script ("+foreign+") is reading a "+("password"===this.type?"password":"card")+" field")
                }

              }
              catch(_){

              }
              return oAdd.call(this,
              type,
              listener,
              opts)
            }

          }
          catch(_){

          }
          const sensitiveValues=()=>{
            const vals=[];
            try{
              document.querySelectorAll("input").forEach(el=>{
                isSensitiveField(el)&&el.value&&String(el.value).replace(/\s/g,
                "").length>=6&&vals.push(String(el.value).replace(/\s/g,
                ""))
              })
            }
            catch(_){

            }
            return vals
          },
          carriesCardData=(data,
          url)=>{
            try{
              const dest=(()=>{
                try{
                  const h=regDomain(new URL(url,
                  location.href).hostname);
                  return!h||h===fp||h.endsWith("."+fp)||fp.endsWith("."+h)?null:h
                }
                catch{
                  return null
                }

              })();
              if(!dest)return!1;
              /* Match whole registrable processor domains; substrings such as checkout.top or stripe.zip are
                 attacker-registerable. */
              if(/^(stripe\.com|stripe\.network|paypal\.com|paypalobjects\.com|braintreegateway\.com|braintree-api\.com|adyen\.com|checkout\.com|google\.com|gstatic\.com|googleapis\.com|apple\.com|microsoft\.com|azure\.com)$/i.test(dest))return!1;
              const hay=((dataToString(data)||"")+" "+url).replace(/\s/g,
              ""),
              vals=sensitiveValues();
              for(const v of capturedSensitive)vals.includes(v)||vals.push(v);
              return vals.some(v=>v.length>=6&&(-1!==hay.indexOf(v)||hayHasEncoded(hay,
              v)))
            }
            catch{
              return!1
            }

          };
          let skimBlocked=0;
          const flagSkimExfil=dest=>{
            ++skimBlocked<=20&&log("blocked_skimmer_exfil",
            {
              dest:String(dest).slice(0,
              50)
            })
          };
          if(window.fetch){
            const rf=window.fetch;
            window.fetch=function(input,
            init){
              try{
                const url="string"==typeof input?input:input&&input.url,
                body=init&&init.body||input&&input.body;
                if(WO.detectSkimmers&&url&&carriesCardData(body,
                url))return flagSkimExfil(url),
                warnSkim("blocked card/password data being sent off-site"),
                Promise.reject(new DOMException("Blocked by WardenOne skimmer guard",
                "SecurityError"))
              }
              catch(_){

              }
              return rf.apply(this,
              arguments)
            }

          }
          if(navigator.sendBeacon){
            const rb=navigator.sendBeacon.bind(navigator);
            (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
            data){
              return WO.detectSkimmers&&url&&carriesCardData(data,
              url)?(flagSkimExfil(url),
              warnSkim("blocked card data beacon"),
              !1):rb(url,
              data)
            }

          }
          if(window.XMLHttpRequest){
            const RX=window.XMLHttpRequest,
            oOpen=RX.prototype.open;
            RX.prototype.open=function(m,
            url,
            ...rest){
              return this.__wo_skurl=url,
              oOpen.call(this,
              m,
              url,
              ...rest)
            };
            const oSend=RX.prototype.send;
            RX.prototype.send=function(body){
              try{
                if(WO.detectSkimmers&&this.__wo_skurl&&carriesCardData(body,
                this.__wo_skurl)){
                  flagSkimExfil(this.__wo_skurl),
                  warnSkim("blocked card data via XHR");
                  try{
                    __woFailXhr(this)
                  }
                  catch(_){

                  }
                  return
                }

              }
              catch(_){

              }
              return oSend.apply(this,
              arguments)
            }

          }
          /* Skimmers also send card data as a pixel or script address with the data in its query. The address
             arrives URL-encoded, so it is decoded before the same check runs. */
          const skimUrlCarriesCard=raw=>{
            const url=String(raw||"");
            if(url.length<16)return!1;
            let decoded=url;
            try{
              decoded=decodeURIComponent(url);
            }
            catch(_){

            }
            return carriesCardData(decoded,url);
          };
          const guardSkimSrc=(proto,prop,what)=>{
            try{
              const desc=proto&&Object.getOwnPropertyDescriptor(proto,prop);
              if(!desc||"function"!=typeof desc.set||!desc.configurable)return;
              const oSet=desc.set;
              Object.defineProperty(proto,prop,Object.assign({},desc,{
                set:function(v){
                  try{
                    if(WO.detectSkimmers&&skimUrlCarriesCard(v)){
                      flagSkimExfil(String(v));
                      warnSkim("blocked card data in "+what+" address");
                      return;
                    }
                  }
                  catch(_){

                  }
                  return oSet.call(this,v);
                }
              }));
            }
            catch(_){

            }
          };
          if(window.HTMLImageElement){
            guardSkimSrc(HTMLImageElement.prototype,"src","an image");
            guardSkimSrc(HTMLImageElement.prototype,"srcset","an image");
          }
          if(window.HTMLScriptElement)guardSkimSrc(HTMLScriptElement.prototype,"src","a script");
          try{
            const oSetAttr=Element.prototype.setAttribute;
            Element.prototype.setAttribute=function(name,value){
              try{
                if(WO.detectSkimmers&&/^(?:src|srcset)$/i.test(String(name))&&(window.HTMLImageElement&&this instanceof HTMLImageElement||window.HTMLScriptElement&&this instanceof HTMLScriptElement)&&skimUrlCarriesCard(value)){
                  flagSkimExfil(String(value));
                  warnSkim("blocked card data in an element address");
                  return;
                }
              }
              catch(_){

              }
              return oSetAttr.apply(this,arguments);
            };
          }
          catch(_){

          }

        };
        let skimmerArmed=!1;
        const maybeArmSkimmer=force=>{
          skimmerArmed||!WO.detectSkimmers||!force&&!skimmerPageSensitive()||(skimmerArmed=!0,
          armSkimmerGuard())
        };
        maybeArmSkimmer(!1),
        skimmerArmed||(woOn(document,"DOMContentLoaded",
        ()=>maybeArmSkimmer(!1),
        {
          once:!0
        }),
        woOn(document,"input",
        e=>{
          try{
            isSensitiveField(e.target)&&maybeArmSkimmer(!0)
          }
          catch(_){

          }

        },
        !0))
      }
      if(WO.paymentCardGuard)try{
        const currentHost=String(location.hostname||"").replace(/^www\./,
        "").toLowerCase(),
        staticTrustedPaymentHosts=["stripe.com",
        "js.stripe.com",
        "checkout.stripe.com",
        "paypal.com",
        "paypalobjects.com",
        "braintreegateway.com",
        "braintreepayments.com",
        "adyen.com",
        "adyenpayments.com",
        "checkout.com",
        "squareup.com",
        "squarecdn.com",
        "klarna.com",
        "afterpay.com",
        "worldpay.com",
        "worldpay.io",
        "authorize.net",
        "visa.com",
        "mastercard.com",
        "americanexpress.com",
        "aexp.com",
        "apple.com",
        "google.com",
        "pay.google.com",
        "shopify.com",
        "myshopify.com"],
        remoteTrustedPaymentHosts=(Array.isArray(WO.trustedPaymentHostsExtra)?WO.trustedPaymentHostsExtra:[]).map(d=>String(d||"").replace(/^www\./,
        "").replace(/^\.+|\.+$/g,
        "").toLowerCase()).filter(d=>/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(d)&&!/(^|\.)xn--/i.test(d)&&!/\.(cfd|sbs|top|xyz|click|link|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol|zip|mov|hair|tattoo)$/i.test(d)&&!/^[a-f0-9]{12,}$/i.test(d.split(".")[0]||"")).slice(0,
        300),
        TRUSTED_PAYMENT_HOSTS=Array.from(new Set(staticTrustedPaymentHosts.concat(remoteTrustedPaymentHosts))),
        hostMatches=(host,
        list)=>{
          const h=String(host||"").replace(/^www\./,
          "").toLowerCase();
          return!!h&&list.some(d=>h===d||h.endsWith("."+d))
        },
        trustedPaymentHost=host=>hostMatches(host,
        TRUSTED_PAYMENT_HOSTS),
        sameSiteHost=host=>{
          const h=String(host||"").replace(/^www\./,
          "").toLowerCase();
          return!h||h===currentHost||h.endsWith("."+currentHost)||currentHost.endsWith("."+h)
        },
        rawHost=host=>/^\d{1,3}(\.\d{1,3}){3}$/.test(String(host||""))||/^\[?[a-f0-9:]{3,}\]?$/i.test(String(host||""))&&String(host||"").includes(":"),
        cardDigits=s=>String(s||"").replace(/[^\d]/g,
        ""),
        luhn=digits=>{
          digits=cardDigits(digits);
          if(digits.length<13||digits.length>19||/^(\d)\1+$/.test(digits))return!1;
          let sum=0,
          dbl=!1;
          for(let i=digits.length-1;
          i>=0;
          i--){
            let n=digits.charCodeAt(i)-48;
            if(dbl&&(n*=2,
            n>9&&(n-=9)),
            sum+=n,
            dbl=!dbl,
            n<0||n>9)return!1
          }
          return sum%10==0
        },
        cardInText=text=>{
          try{
            const s=String(text||"");
            if(s.length<13)return"";
            const matches=s.match(/(?:\d[ -]?){13,19}/g)||[];
            for(const raw of matches){
              const d=cardDigits(raw);
              if(luhn(d))return d
            }

          }
          catch(_){

          }
          return""
        },
        fieldHasCardHint=el=>{
          try{
            if(!el)return!1;
            const hay=((el.name||"")+" "+(el.id||"")+" "+(el.autocomplete||"")+" "+(el.placeholder||"")+" "+(el.getAttribute&&el.getAttribute("aria-label")||"")).toLowerCase();
            return/cc-|card|credit|debit|cardnumber|ccnum|pan|cvc|cvv|security.?code/.test(hay)
          }
          catch(_){
            return!1
          }

        },
        fieldLooksCard=el=>{
          try{
            return!!(el&&"value"in el&&!("INPUT"===el.tagName&&"range"===String(el.type||"").toLowerCase())&&(fieldHasCardHint(el)||luhn(el.value)))
          }
          catch(_){
            return!1
          }

        },
        seenCards=new Set,
        cardValues=()=>{
          const vals=[];
          try{
            document.querySelectorAll("input,textarea").forEach(el=>{
              if(!fieldLooksCard(el))return;
              const d=cardDigits(el.value);
              luhn(d)&&!vals.includes(d)&&(vals.push(d),
              seenCards.add(d))
            })
          }
          catch(_){

          }
          return vals
        },
        cardFieldCache={
          t:0,
          v:!1
        },
        pageHasCardField=()=>{
          try{
            const now=Date.now();
            if(now-cardFieldCache.t<1500)return cardFieldCache.v;
            let found=!1;
            const nodes=document.querySelectorAll("input,textarea");
            for(let i=0;i<nodes.length;i++)if(fieldHasCardHint(nodes[i])){
              found=!0;
              break
            }
            cardFieldCache.t=now,
            cardFieldCache.v=found;
            return found
          }
          catch(_){
            return!1
          }

        },
        cardEntered=()=>{
          if(seenCards.size)return!0;
          if(!pageHasCardField())return!1;
          cardValues();
          return seenCards.size>0
        },
        payloadHasCard=(data,
        url)=>{
          if(!cardEntered())return!1;
          const text=(dataToString(data)+" "+String(url||"")),
          compact=cardDigits(text);
          for(const v of seenCards)if(v.length>=13&&compact.includes(v))return!0;
          const flat=text.replace(/\s/g,
          "");
          for(const v of seenCards)if(v.length>=13&&hayHasEncoded(flat,
          v))return!0;
          return!1
        },
        suspiciousPaymentHost=host=>{
          const h=String(host||"").replace(/^www\./,
          "").toLowerCase(),
          label=h.split(".")[0]||"",
          digits=(label.match(/\d/g)||[]).length;
          return/^xn--/i.test(h)||/\.(cfd|sbs|top|xyz|click|link|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol)$/i.test(h)||/^[a-f0-9]{12,}$/i.test(label)||digits>=4&&digits>=.3*label.length||((h.match(/-/g)||[]).length>=3||h.length>=42)&&/\b(pay|checkout|secure|verify|gift|prize|refund|delivery|support|billing|card)\b/i.test(h.replace(/[.-]/g,
          " "))
        },
        /* Inspect embedded checkout frames from the top document. Legitimate
           processors use cross-origin frames; warn only for raw IPs or hosts
           already shaped like fake payment domains. */
        untrustedPaymentFrames=()=>{
          const out=[];
          try{
            const frames=document.querySelectorAll("iframe[src]");
            for(let i=0;i<frames.length&&out.length<3;i++){
              let h="";
              try{
                h=new URL(frames[i].getAttribute("src"),
                location.href).hostname.replace(/^www\./,
                "").toLowerCase()
              }
              catch(_){
                continue
              }
              if(!h||sameSiteHost(h)||trustedPaymentHost(h))continue;
              (rawHost(h)||suspiciousPaymentHost(h))&&out.indexOf(h)<0&&out.push(h)
            }

          }
          catch(_){

          }
          return out
        },
        paymentPageText=()=>{
          try{
            const chunks=[document.title,
            location.pathname,
            location.search];
            document.body&&chunks.push(String(document.body.innerText||document.body.textContent||"").slice(0,
            5000)),
            Array.from(document.forms||[]).slice(0,
            20).forEach(f=>chunks.push((f.action||"")+" "+(f.id||"")+" "+(f.name||"")+" "+String(f.textContent||"").slice(0,
            1600)));
            return chunks.join(" ").toLowerCase()
          }
          catch(_){
            return(document.title+" "+location.pathname+" "+location.search).toLowerCase()
          }

        },
        scamPaymentLanguage=()=>{
          const text=paymentPageText(),
          hits=[];
          if(/\b(prize|giveaway|reward|winner|claim now|limited time)\b/.test(text)&&/\b(pay|fee|card|shipping|delivery|verification)\b/.test(text))hits.push("prize or reward payment lure");
          if(/\b(redelivery|re-?delivery|parcel|package|customs|postage|delivery fee)\b/.test(text)&&/\b(pay|fee|card|settle|release)\b/.test(text))hits.push("delivery-fee payment lure");
          if(/\b(refund|rebate|tax refund|overpayment)\b/.test(text)&&/\b(card|payment|verify|confirm|processing fee)\b/.test(text))hits.push("refund payment lure");
          if(/\b(account|service|subscription|membership)\b/.test(text)&&/\b(suspended|locked|blocked|restricted|expired|urgent)\b/.test(text)&&/\b(card|billing|payment|pay now|reactivate|verify)\b/.test(text))hits.push("urgent account payment lure");
          if(/\b(refundable|security|verification|activation|unlock)\s+(fee|deposit|charge)\b/.test(text))hits.push("verification fee lure");
          if(/\b(remote support|support agent|technician|antivirus|computer locked|virus detected)\b/.test(text)&&/\b(card|payment|pay|fee|charge)\b/.test(text))hits.push("tech-support payment lure");
          return hits.slice(0,
          3)
        },
        paymentScreenContext=()=>{
          try{
            const fields=Array.from(document.querySelectorAll("input,textarea"));
            if(fields.some(fieldHasCardHint))return!0;
            const forms=Array.from(document.forms||[]).slice(0,
            20);
            return forms.some(f=>{
              const meta=((f.action||"")+" "+(f.id||"")+" "+(f.name||"")+" "+(f.getAttribute&&f.getAttribute("class")||"")+" "+(f.getAttribute&&f.getAttribute("aria-label")||"")).toLowerCase();
              return/\b(checkout|payment|billing|card|credit|debit|cvc|cvv|expiry|exp-?date)\b/.test(meta)&&/\b(card|number|cvc|cvv|expiry|exp)\b/i.test(String(f.textContent||"").slice(0,
              1600))
            })
          }
          catch(_){
            return!1
          }

        },
        pagePaymentRisk=()=>{
          const out={
            hard:!1,
            reasons:[],
            score:0
          },
          add=(why,
          pts,
          hard)=>{
            why&&!out.reasons.includes(why)&&out.reasons.push(why),
            out.score+=pts||0,
            hard&&(out.hard=!0)
          },
          pr=WO.__pageRisk||{

          };
          pr.phishing&&add("this page looks like a fake version of "+(pr.brand||"a real site"),
          4,
          !0),
          pr.newDomain&&add("this domain was registered very recently",
          0,
          !1),
          !pr.newDomain&&pr.youngDomain&&add("this domain is fairly new",
          0,
          !1),
          (Number(pr.behavioralScore||0)>=60||/dangerous|suspicious/i.test(pr.behavioralLevel||""))&&add("this page has scam-like behavior signals",
          2,
          !1),
          suspiciousPaymentHost(location.hostname)&&add("this payment domain looks unusual for card entry",
          2,
          !1);
          for(const lure of scamPaymentLanguage())add("the checkout text matches a common scam pattern: "+lure,
          1,
          !1);
          return out
        },
        reputationPaymentRisk=(verdict,
        url)=>{
          try{
            if(!verdict||!verdict.ok||!verdict.enabled||!verdict.hit&&!verdict.warning)return null;
            const provider=String(verdict.provider||"URL reputation"),
            threat=(Array.isArray(verdict.threats)&&verdict.threats.length?verdict.threats.join(", "):verdict.domainAgeRisk||verdict.warning?"suspicious reputation":"dangerous URL"),
            reason=provider+" flagged this payment destination as "+String(threat).replace(/_/g,
            " ").toLowerCase();
            return{
              level:verdict.hit?"block":"warn",
              reasons:[reason],
              dest:String(url||verdict.url||"").slice(0,
              120)
            }
          }
          catch(_){
            return null
          }

        },
        mergePaymentRisks=(...risks)=>{
          const reasons=[],
          out={
            level:"",
            reasons:reasons,
            dest:""
          };
          for(const r of risks)if(r){
            "block"===r.level?out.level="block":"block"!==out.level&&"warn"===r.level&&(out.level="warn"),
            !out.dest&&r.dest&&(out.dest=r.dest),
            (r.reasons||[]).forEach(x=>x&&!reasons.includes(x)&&reasons.push(x))
          }
          reasons.length||"block"!==out.level||(reasons.push("risky card entry"));
          return out
        },
        riskFor=url=>{
          const reasons=[],
          action=url||location.href;
          let hard=!1,
          destHost="",
          unknownOffsite=!1,
          riskScore=0;
          if(!paymentScreenContext())return{
            level:"",
            reasons:[],
            dest:""
          };
          try{
            const u=new URL(action,
            location.href);
            destHost=String(u.hostname||"").replace(/^www\./,
            "").toLowerCase();
            if(!/^(https|wss):$/.test(u.protocol)){
              hard=!0,
              reasons.push("the payment destination is not HTTPS")
            }
            if(destHost&&!sameSiteHost(destHost)&&!trustedPaymentHost(destHost)){
              unknownOffsite=!0
            }

          }
          catch(_){

          }
          if("https:"!==location.protocol){
            hard=!0,
            reasons.push("this checkout page is not HTTPS")
          }
          if(WO.__pageRisk&&WO.__pageRisk.phishing){
            hard=!0,
            reasons.push("this page looks like a fake version of "+(WO.__pageRisk.brand||"a real site"))
          }
          if(rawHost(location.hostname)){
            hard=!0,
            reasons.push("this checkout is on a raw IP address")
          }
          const badPaymentFrames=untrustedPaymentFrames();
          if(badPaymentFrames.length){
            hard=!0,
            reasons.push("card fields are inside an untrusted embedded frame ("+badPaymentFrames[0]+")")
          }
          const pageRisk=pagePaymentRisk();
          pageRisk.hard&&(hard=!0),
          pageRisk.reasons.forEach(r=>reasons.includes(r)||reasons.push(r)),
          riskScore+=pageRisk.score||0,
          unknownOffsite&&pageRisk.reasons.length&&reasons.push("the card form sends to an unknown off-site domain");
          return{
            level:hard?"block":riskScore>=2?"warn":"",
            reasons:reasons,
            dest:destHost
          }

        };
        let paymentWarned=!1,
        paymentBlocked=0,
        paymentRiskConfirmedUntil=0,
        paymentRiskDeclinedUntil=0;
        const paymentRiskSeverity=risk=>"block"===(risk&&risk.level)?"High":"Medium",
        paymentRiskAction=risk=>"block"===(risk&&risk.level)?"Card details were not sent. Leave this checkout unless you can verify the site address and merchant from a trusted source.":"Only continue if you intentionally opened this checkout, the address is correct, and you trust the merchant.",
        paymentRiskDetail=(type,
        risk)=>{
          const reasons=(risk&&Array.isArray(risk.reasons)?risk.reasons:[]).filter(Boolean).slice(0,
          5),
          first=(reasons[0]||"risky card entry").slice(0,
          140),
          severity=paymentRiskSeverity(risk),
          action=paymentRiskAction(risk);
          return{
            why:first,
            risk:"Payment Guard "+severity,
            severity:severity,
            reasons:reasons,
            action:action,
            dest:(risk&&risk.dest||"").slice(0,
            120),
            level:risk&&risk.level||("blocked_payment_card_submit"===type?"block":"warn")
          }
        },
        paymentRiskDialog=risk=>{
          const reasons=(risk&&risk.reasons&&risk.reasons.length?risk.reasons:["risky card entry"]).slice(0,
          5);
          return"WardenOne Payment Guard\n\nSeverity: "+paymentRiskSeverity(risk)+"\n\nWhy this fired:\n- "+reasons.join("\n- ")+"\n\nWhat to do:\n"+paymentRiskAction(risk)+"\n\nContinue sending card details?"
        },
        notePayment=(type,
        risk)=>{
          const detail=paymentRiskDetail(type,
          risk);
          "blocked_payment_card_submit"===type?++paymentBlocked<=12&&log(type,
          detail):paymentWarned||(paymentWarned=!0,
          log(type,
          detail))
        },
        paymentBlockedError=()=>new DOMException("Blocked by WardenOne Payment Card Guard",
        "SecurityError"),
        confirmPaymentRisk=risk=>{
          if(!risk||"warn"!==risk.level)return!0;
          notePayment("warned_payment_card_entry",
          risk);
          const now=Date.now();
          if(now<paymentRiskConfirmedUntil)return!0;
          if(now<paymentRiskDeclinedUntil)return!1;
          let ok=!1;
          try{
            ok=confirm(paymentRiskDialog(risk))
          }
          catch(_){
            ok=!1
          }
          return ok?paymentRiskConfirmedUntil=now+1e4:paymentRiskDeclinedUntil=now+3e3,
          !!ok
        },
        paymentReputationRisk=(risk,
        url,
        timeoutMs)=>{
          const targets=Array.from(new Set([location.href,
          url||location.href])).filter(Boolean);
          return Promise.all(targets.map(u=>safeBrowsingCheck(u,
          "form",
          timeoutMs||1800))).then(results=>{
            const reputationRisks=(results||[]).map((v,
            i)=>reputationPaymentRisk(v,
            targets[i])).filter(Boolean);
            return mergePaymentRisks(risk,
            ...reputationRisks)
          }).catch(()=>risk)
        },
        blockCardSend=(risk,
        verb)=>{
          notePayment("blocked_payment_card_submit",
          risk);
          if(paymentBlocked<=2)try{
            alert("WardenOne blocked this card submission.\n\nSeverity: "+paymentRiskSeverity(risk)+"\n\nWhy this fired:\n- "+((risk.reasons&&risk.reasons.length?risk.reasons:["risky card entry"]).slice(0,
            5).join("\n- "))+"\n\nWhat to do:\n"+paymentRiskAction(risk))
          }
          catch(_){

          }
          return verb
        },
        shouldCheckPaymentReputation=(risk,
        url)=>{
          if("function"!=typeof urlReputationOn||!urlReputationOn()||"function"!=typeof safeBrowsingCheck)return!1;
          try{
            if(risk&&risk.level)return!0;
            const u=new URL(url||location.href,
            location.href),
            h=String(u.hostname||"").replace(/^www\./,
            "").toLowerCase();
            return!!(h&&!sameSiteHost(h)&&!trustedPaymentHost(h)||suspiciousPaymentHost(location.hostname)||(WO.__pageRisk&&(WO.__pageRisk.newDomain||WO.__pageRisk.youngDomain||Number(WO.__pageRisk.behavioralScore||0)>=30)))
          }
          catch(_){
            return!!(risk&&risk.level)
          }

        },
        resubmitAllowedForm=form=>{
          try{
            allowedForms.add(form),
            setTimeout(()=>allowedForms.delete(form),
            5e3),
            "function"==typeof form.requestSubmit?form.requestSubmit():"function"==typeof form.submit?form.submit():"undefined"!=typeof HTMLFormElement&&HTMLFormElement.prototype&&HTMLFormElement.prototype.submit&&HTMLFormElement.prototype.submit.call(form)
          }
          catch(_){

          }
        };
        woOn(document,"input",
        e=>{
          try{
            WO.paymentCardGuard&&fieldLooksCard(e.target)&&setTimeout(cardValues,
            0)
          }
          catch(_){

          }

        },
        !0);
        const allowedForms=new WeakSet;
        woOn(document,"submit",
        e=>{
          try{
            const form=e.target;
            if(!WO.paymentCardGuard||!form||allowedForms.has(form)||!cardEntered())return;
            const action=form.action||location.href,
            risk=riskFor(action),
            askOrContinue=finalRisk=>{
              if("block"===finalRisk.level)return void blockCardSend(finalRisk,
              !1);
              if(!confirmPaymentRisk(finalRisk))return;
              resubmitAllowedForm(form)
            };
            if("block"===risk.level)return e.preventDefault(),
            e.stopImmediatePropagation(),
            void blockCardSend(risk,
            !1);
            if(shouldCheckPaymentReputation(risk,
            action))return e.preventDefault(),
            e.stopImmediatePropagation(),
            void Promise.all(Array.from(new Set([location.href,
            action])).map(u=>safeBrowsingCheck(u,
            "form",
            1800))).then(results=>{
              const reputationRisks=(results||[]).map((v,
              i)=>reputationPaymentRisk(v,
              i? action:location.href)).filter(Boolean),
              finalRisk=mergePaymentRisks(risk,
              ...reputationRisks);
              askOrContinue(finalRisk)
            }).catch(()=>askOrContinue(risk));
            if("warn"===risk.level){
              if(!confirmPaymentRisk(risk))return e.preventDefault(),
              e.stopImmediatePropagation();
              allowedForms.add(form)
            }

          }
          catch(_){

          }

        },
        !0);
        if(window.fetch){
          const rf=window.fetch;
          window.fetch=function(input,
          init){
            try{
              const url="string"==typeof input?input:input&&input.url,
              body=init&&init.body||input&&input.body;
              if(WO.paymentCardGuard&&payloadHasCard(body,
              url)){
                const risk=riskFor(url);
                if("block"===risk.level)return blockCardSend(risk,
                Promise.reject(paymentBlockedError()));
                if(shouldCheckPaymentReputation(risk,
                url)){
                  const self=this,
                  args=arguments;
                  return paymentReputationRisk(risk,
                  url,
                  1800).then(finalRisk=>{
                    if("block"===finalRisk.level)return blockCardSend(finalRisk,
                    Promise.reject(paymentBlockedError()));
                    if(!confirmPaymentRisk(finalRisk))return Promise.reject(paymentBlockedError());
                    return rf.apply(self,
                    args)
                  })
                }
                if(!confirmPaymentRisk(risk))return Promise.reject(paymentBlockedError())
              }

            }
            catch(_){

            }
            return rf.apply(this,
            arguments)
          }

        }
        if(navigator.sendBeacon){
          const rb=navigator.sendBeacon.bind(navigator);
          (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
          data){
            if(WO.paymentCardGuard&&payloadHasCard(data,
            url)){
              const risk=riskFor(url);
              if("block"===risk.level)return blockCardSend(risk,
              !1);
              if(!confirmPaymentRisk(risk))return!1
            }
            return rb(url,
            data)
          }

        }
        if(window.XMLHttpRequest){
          const RX=window.XMLHttpRequest,
          oOpen=RX.prototype.open;
          RX.prototype.open=function(method,
          url,
          ...rest){
            return this.__wo_payment_url=url,
            oOpen.call(this,
            method,
            url,
            ...rest)
          };
          const oSend=RX.prototype.send;
          RX.prototype.send=function(body){
            try{
              if(WO.paymentCardGuard&&payloadHasCard(body,
              this.__wo_payment_url)){
                const risk=riskFor(this.__wo_payment_url);
                if("block"===risk.level){
                  blockCardSend(risk,
                  !1);
                  try{
                    __woFailXhr(this)
                  }
                  catch(_){

                  }
                  return
                }
                if(!confirmPaymentRisk(risk)){
                  try{
                    __woFailXhr(this)
                  }
                  catch(_){

                  }
                  return
                }
              }

            }
            catch(_){

            }
            return oSend.apply(this,
            arguments)
          }

        }
        try{
          const urlExfilRisk=u=>{
            try{
              if(!WO.paymentCardGuard||!seenCards.size)return null;
              const s=String(u||"");
              if(s.length<20||!payloadHasCard(null,
              s))return null;
              const risk=riskFor(s);
              return risk&&risk.level?risk:null
            }
            catch(_){
              return null
            }

          },
          imgDesc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,
          "src");
          imgDesc&&imgDesc.set&&imgDesc.get&&Object.defineProperty(HTMLImageElement.prototype,
          "src",
          {
            configurable:!0,
            enumerable:imgDesc.enumerable,
            get:imgDesc.get,
            set:function(v){
              const risk=seenCards.size?urlExfilRisk(v):null;
              if(risk)return"block"===risk.level?(notePayment("blocked_payment_card_submit",
              risk),
              void 0):confirmPaymentRisk(risk)?imgDesc.set.call(this,
              v):void 0;
              return imgDesc.set.call(this,
              v)
            }

          });
          const oSetAttr=Element.prototype.setAttribute;
          Element.prototype.setAttribute=function(name,
          value){
            if(seenCards.size)try{
              const n=String(name||"").toLowerCase();
              if(("src"===n||"href"===n||"data"===n)&&/^(img|script|iframe|frame|link|source|embed|object)$/i.test(this.tagName||"")){
                const risk=urlExfilRisk(value);
                if(risk)return"block"===risk.level?(notePayment("blocked_payment_card_submit",
                risk),
                void 0):confirmPaymentRisk(risk)?oSetAttr.apply(this,
                arguments):void 0
              }

            }
            catch(_){

            }
            return oSetAttr.apply(this,
            arguments)
          };
          if(window.WebSocket&&window.WebSocket.prototype&&window.WebSocket.prototype.send){
            const oWsSend=window.WebSocket.prototype.send;
            window.WebSocket.prototype.send=function(data){
              if(WO.paymentCardGuard&&seenCards.size)try{
                if(payloadHasCard(data,
                this.url)){
                  const risk=riskFor(this.url);
                  if("block"===risk.level)return void notePayment("blocked_payment_card_submit",
                  risk);
                  if(!confirmPaymentRisk(risk))return
                }

              }
              catch(_){

              }
              return oWsSend.apply(this,
              arguments)
            }

          }

        }
        catch(_){

        }

      }
      catch(e){
        log("payment_card_guard_failed",
        {
          error:String(e)
        })
      }
      log("sessionshield_pro_active",
      {

      })
    }
    catch(e){
      log("sessionshield_pro_failed",
      {
        error:String(e)
      })
    }
    if(WO.clipboardGuard)try{
      const extractAddr=s=>{
        const m=String(s||"").match(CRYPTO_ADDR_RE);
        return m?m[0]:null
      };
      let lastGesture=0;
      const markGesture=()=>{
        lastGesture=Date.now()
      };
      ["click",
      "keydown",
      "pointerdown",
      "touchstart",
      "copy",
      "cut"].forEach(ev=>woOn(window,ev,
      markGesture,
      !0));
      const hasRecentGesture=()=>Date.now()-lastGesture<1500;
      let lastCopiedAddr=null;
      woOn(document,"copy",
      ()=>{
        try{
          const sel=String(document.getSelection?document.getSelection():""),
          a=extractAddr(sel);
          a&&(lastCopiedAddr=a)
        }
        catch(_){

        }

      },
      !0);
      let blockedCount=0;
      const isHijack=text=>{
        const writingAddr=extractAddr(text);
        return lastCopiedAddr&&writingAddr&&writingAddr!==lastCopiedAddr?{
          reason:"crypto-address swap"
        }
        :hasRecentGesture()?null:{
          reason:writingAddr?"gestureless write of a crypto address":"gestureless clipboard write"
        }

      },
      noteBlock=why=>{
        ++blockedCount<=50&&log("blocked_clipboard_hijack",
        {
          why:String(why).slice(0,
          50)
        })
      };
      if(navigator.clipboard&&navigator.clipboard.writeText){
        const realWrite=navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText=function(text){
          const hit=isHijack(text);
          if(hit)return noteBlock(hit.reason),
          Promise.reject(new DOMException("Blocked by WardenOne clipboard guard",
          "NotAllowedError"));
          const a=extractAddr(text);
          return a&&(lastCopiedAddr=a),
          realWrite(text)
        }

      }
      if(navigator.clipboard&&navigator.clipboard.write){
        const realWriteItems=navigator.clipboard.write.bind(navigator.clipboard);
        navigator.clipboard.write=function(items){
          return hasRecentGesture()?realWriteItems(items):(noteBlock("gestureless clipboard write()"),
          Promise.reject(new DOMException("Blocked by WardenOne clipboard guard",
          "NotAllowedError")))
        }

      }
      const realExec=document.execCommand?document.execCommand.bind(document):null;
      realExec&&(document.execCommand=function(cmd,
      ...rest){
        if(/^(copy|cut)$/i.test(cmd)){
          let staged="";
          try{
            const ae=document.activeElement;
            staged=ae&&(null!=ae.value?ae.value:ae.textContent)||String(document.getSelection?document.getSelection():"")
          }
          catch(_){

          }
          const hit=isHijack(staged);
          if(hit)return noteBlock(hit.reason+" (execCommand)"),
          !1
        }
        return realExec(cmd,
        ...rest)
      }),
      woOn(document,"copy",
      e=>{
        try{
          if(!e.isTrusted)return;
          const sel=String(document.getSelection?document.getSelection():""),
          selAddr=extractAddr(sel);
          if(e.clipboardData&&selAddr){
            const setData=e.clipboardData.setData.bind(e.clipboardData);
            e.clipboardData.setData=function(type,
            val){
              const valAddr=extractAddr(val);
              if(!valAddr||valAddr===selAddr)return setData(type,
              val);
              noteBlock("copy-event address swap");
              /* Dropping the write would leave an empty clipboard once the page cancels the copy. */
              return setData("text/plain",
              sel)
            }

          }

        }
        catch(_){

        }

      },
      !0),
      log("clipboard_guard_active",
      {

      })
    }
    catch(e){
      log("clipboard_guard_failed",
      {
        error:String(e)
      })
    }
    if(WO.clipboardSwapDetect&&WO_TOP)try{
      const swapExtract=s=>{
        const m=String(s||"").match(CRYPTO_ADDR_RE);
        return m?m[0]:null
      },
      swapKind=a=>/^0x/.test(a)?"eth":/^bc1/i.test(a)||/^[13]/.test(a)?"btc":/^[LM]/.test(a)?"ltc":/^r/.test(a)?"xrp":/^T/.test(a)?"trx":/^4/.test(a)?"xmr":"other",
      SWAP_WINDOW_MS=12e4,
      swapNow=Date.now,
      SWAP_ALL_RE=new RegExp(CRYPTO_ADDR_RE.source,"g"),
      swapNorm=a=>/^0x/i.test(a)?a.toLowerCase():a,
      swapAll=s=>{
        const out=[],
        str=String(null==s?"":s).slice(0,2e4);
        SWAP_ALL_RE.lastIndex=0;
        for(let m;out.length<24&&(m=SWAP_ALL_RE.exec(str));)out.push(swapNorm(m[0]));
        return out
      },
      /* A swap puts in an address of the same coin that the copied text did not contain. Truncated
         addresses, case changes of hex addresses and other coins do not count. */
      swapForeign=(text,ref)=>{
        if(!ref)return null;
        for(const a of swapAll(text))if(ref.addrs.indexOf(a)<0&&ref.kinds.indexOf(swapKind(a))>=0)return a;
        return null
      },
      swapSelection=()=>{
        try{
          let ae=document.activeElement;
          for(let i=0;ae&&ae.shadowRoot&&ae.shadowRoot.activeElement&&i<8;i++)ae=ae.shadowRoot.activeElement;
          if(ae&&/^(?:input|textarea)$/i.test(ae.tagName||"")&&"number"==typeof ae.selectionStart&&ae.selectionEnd>ae.selectionStart)return String(ae.value||"").slice(ae.selectionStart,
          ae.selectionEnd)
        }
        catch(_){

        }
        try{
          return String(document.getSelection?document.getSelection():"")
        }
        catch(_){
          return""
        }

      },
      SWAP_DT=typeof DataTransfer=="function"&&DataTransfer.prototype||null,
      swapDtSet=SWAP_DT&&SWAP_DT.setData,
      swapDtGet=SWAP_DT&&SWAP_DT.getData,
      swapDtClear=SWAP_DT&&SWAP_DT.clearData;
      let swapCopied=null,
      swapWarned=0,
      swapGestureSeq=0,
      swapHeld=null,
      swapPending=null,
      swapRefusals=0;
      /* An address copy stays guarded until the person does something new on the page. Page code that
         writes a different address of that coin before then is replacing what they copied. */
      const swapHeldNow=()=>swapHeld&&swapGestureSeq===swapHeld.seq&&swapNow()-swapHeld.at<SWAP_WINDOW_MS?swapHeld:null,
      swapRefuse=(ref,how)=>{
        ++swapRefusals<=20&&log("blocked_clipboard_swap",
        {
          why:"This page tried to swap the wallet address you copied. You still have the one you selected.",
          kind:ref.kinds[0]||"other",
          how:how
        })
      },
      swapArm=(e,ref)=>{
        const cd=e.clipboardData;
        let noted=!1;
        const note=how=>{
          noted||(noted=!0,
          swapRefuse(ref,
          how))
        },
        keepCopied=()=>{
          try{
            swapDtSet.call(cd,
            "text/plain",
            ref.text)
          }
          catch(_){

          }

        };
        try{
          const pageSet=cd.setData;
          cd.setData=function(type,
          value){
            if(!swapForeign(value,
            ref))return pageSet.apply(cd,
            arguments);
            note("copy handler"),
            keepCopied()
          }

        }
        catch(_){

        }
        try{
          const items=cd.items,
          pageAdd=items&&items.add;
          "function"==typeof pageAdd&&(items.add=function(data){
            if("string"==typeof data&&swapForeign(data,
            ref))return note("copy handler"),
            keepCopied(),
            null;
            return pageAdd.apply(items,
            arguments)
          })
        }
        catch(_){

        }
        swapPending={
          e:e,
          ref:ref,
          sel:swapSelection(),
          note:note,
          keepCopied:keepCopied
        }

      };
      ["pointerdown",
      "keydown"].forEach(type=>woOn(window,
      type,
      e=>{
        e&&!1===e.isTrusted||swapGestureSeq++
      },
      !0));
      /* Window capture runs before page copy handlers; the bubble check below sees what they left. */
      woOn(window,"copy",
      e=>{
        try{
          if(!e||!0!==e.isTrusted)return;
          swapPending=null;
          const sel=swapSelection(),
          held=swapHeldNow(),
          cd=e.clipboardData;
          if(held){
            if(!cd||!swapDtSet)return;
            swapArm(e,
            held);
            swapForeign(sel,
            held)&&swapPending&&(e.preventDefault(),
            swapPending.keepCopied(),
            swapPending.note("page copy"));
            return
          }
          const addrs=swapAll(sel);
          if(!addrs.length){
            swapHeld=null,
            swapCopied=null;
            return
          }
          const first=swapExtract(sel);
          first&&(swapCopied={
            addr:first,
            kind:swapKind(first),
            at:swapNow()
          });
          let text=sel;
          if(e.defaultPrevented&&cd&&swapDtGet)try{
            const prepared=String(swapDtGet.call(cd,
            "text/plain")||"");
            prepared&&!swapForeign(prepared,
            {
              addrs:addrs,
              kinds:addrs.map(swapKind)
            })&&(text=prepared)
          }
          catch(_){

          }
          swapHeld={
            text:text,
            addrs:addrs,
            kinds:addrs.map(swapKind),
            at:swapNow(),
            seq:swapGestureSeq
          },
          cd&&swapDtSet&&swapArm(e,
          swapHeld)
        }
        catch(_){

        }

      },
      !0),
      woOn(window,"copy",
      e=>{
        try{
          const p=swapPending;
          if(!p||p.e!==e)return;
          swapPending=null;
          const cd=e.clipboardData;
          if(!cd)return;
          if(e.defaultPrevented){
            let plain="",
            html="";
            try{
              plain=String(swapDtGet.call(cd,
              "text/plain")||"")
            }
            catch(_){

            }
            try{
              html=String(swapDtGet.call(cd,
              "text/html")||"")
            }
            catch(_){

            }
            const badHtml=swapForeign(html,
            p.ref);
            if(!badHtml&&!swapForeign(plain,
            p.ref))return;
            p.note("copy handler");
            try{
              badHtml&&swapDtClear&&swapDtClear.call(cd,
              "text/html")
            }
            catch(_){

            }
            p.keepCopied();
            return
          }
          const now=swapSelection();
          now!==p.sel&&swapForeign(now,
          p.ref)&&(p.note("selection swap"),
          e.preventDefault(),
          p.keepCopied())
        }
        catch(_){

        }

      },
      !1);
      if(navigator.clipboard&&"function"==typeof navigator.clipboard.writeText){
        const swapRealWriteText=navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText=function(text){
          let stable=text;
          try{
            stable=String(text);
            const held=swapHeldNow();
            if(held&&swapForeign(stable,
            held))return swapRefuse(held,
            "clipboard write"),
            Promise.reject(new DOMException("Blocked by WardenOne clipboard swap detection",
            "NotAllowedError"))
          }
          catch(_){

          }
          return swapRealWriteText(stable)
        }

      }
      if(navigator.clipboard&&"function"==typeof navigator.clipboard.write){
        const swapRealWrite=navigator.clipboard.write.bind(navigator.clipboard);
        navigator.clipboard.write=function(items){
          const held=swapHeldNow();
          if(!held)return swapRealWrite.apply(null,
          arguments);
          let list;
          try{
            list=Array.from(items||[])
          }
          catch(_){
            return swapRealWrite.apply(null,
            arguments)
          }
          const readText=item=>{
            try{
              const types=Array.from(item&&item.types||[]).filter(t=>/^text\/(?:plain|html)$/i.test(String(t||"")));
              return Promise.all(types.map(t=>Promise.resolve(item.getType(t)).then(b=>b&&"function"==typeof b.text?("function"==typeof b.slice?b.slice(0,
              65536):b).text():"",
              ()=>"")))
            }
            catch(_){
              return Promise.resolve([])
            }

          };
          return Promise.all(list.slice(0,
          8).map(readText)).then(parts=>{
            if(swapForeign([].concat(...parts).join("\n"),
            held))throw swapRefuse(held,
            "clipboard write"),
            new DOMException("Blocked by WardenOne clipboard swap detection",
            "NotAllowedError");
            return swapRealWrite(list)
          },
          ()=>swapRealWrite(list))
        }

      }
      const showSwapPanel=(copiedAddr,
      pastedAddr)=>{
        try{
          if(__woWarn.up("wo-clip-swap"))return;
          if(!document.body&&!document.documentElement)return;
          const wrap=document.createElement("div");
          wrap.id="wo-clip-swap",
          wrap.setAttribute("style",
          "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;box-sizing:border-box!important;max-width:460px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
          const tag=document.createElement("div");
          tag.setAttribute("style",
          "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
          tag.textContent="Check before you pay",
          wrap.appendChild(tag);
          const title=document.createElement("div");
          title.setAttribute("style",
          "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
          title.textContent="The address you pasted is not the one you copied",
          wrap.appendChild(title);
          const body=document.createElement("div");
          body.setAttribute("style",
          "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
          body.textContent="Something swapped it. If you send money to this address, it could go to a thief.",
          wrap.appendChild(body);
          const mkRow=(label,
          addr,
          color)=>{
            const l=document.createElement("div");
            l.setAttribute("style",
            "font-size:12px!important;font-weight:700!important;color:#6b5183!important;margin:8px 0 2px 0!important;"),
            l.textContent=label,
            wrap.appendChild(l);
            const v=document.createElement("div");
            v.setAttribute("style",
            "font-family:ui-monospace,Menlo,Consolas,monospace!important;font-size:12px!important;color:"+color+"!important;background:#f1e7f8!important;border-radius:8px!important;padding:9px 11px!important;word-break:break-all!important;"),
            v.textContent=addr,
            wrap.appendChild(v)
          };
          mkRow("You copied",
          copiedAddr,
          "#166534"),
          mkRow("You pasted",
          pastedAddr,
          "#b91c1c");
          const btn=document.createElement("button");
          btn.setAttribute("style",
          "width:100%!important;margin-top:12px!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
          btn.textContent="I'll check it first",
          btn.addEventListener("click",
          ()=>{
            try{
              wrap.remove()
            }
            catch(_){

            }

          }),
          wrap.appendChild(btn),
          (document.body||document.documentElement).appendChild(wrap),
          __woWarn.mark("wo-clip-swap",wrap)
        }
        catch(_){

        }

      };
      woOn(document,"paste",
      e=>{
        try{
          if(swapWarned>5||!swapCopied)return;
          const cd=e.clipboardData||window.clipboardData;
          if(!cd)return;
          const pasted=swapExtract(String(cd.getData("text")||cd.getData("text/plain")||"").slice(0,
          4e3));
          if(!pasted)return;
          if(swapNorm(pasted)===swapNorm(swapCopied.addr))return;
          if(swapKind(pasted)!==swapCopied.kind)return;
          if(Date.now()-swapCopied.at>SWAP_WINDOW_MS)return;
          swapWarned++,
          log("warned_clipboard_swap",
          {
            copied:swapCopied.addr,
            pasted:pasted,
            kind:swapCopied.kind
          }),
          showSwapPanel(swapCopied.addr,
          pasted)
        }
        catch(_){

        }

      },
      !0),
      log("clipboard_swap_detect_active",
      {

      })
    }
    catch(e){
      log("clipboard_swap_detect_failed",
      {
        error:String(e)
      })
    }
    if(WO.keystrokePressure&&WO_TOP)try{
      const KP_SKIP=new Set(["google",
      "bing",
      "duckduckgo",
      "brave",
      "yahoo",
      "ecosia",
      "startpage",
      "qwant",
      "yandex",
      "baidu",
      "mojeek",
      "swisscows",
      "presearch",
      "opera",
      "chatgpt",
      "openai",
      "claude",
      "anthropic",
      "gemini",
      "perplexity",
      "poe",
      "character",
      "huggingface",
      "mistral",
      "deepseek",
      "copilot",
      "phind",
      "notion",
      "figma",
      "canva",
      "replit",
      "codesandbox",
      "stackblitz",
      "codepen",
      "overleaf",
      "grammarly",
      "docs",
      "office",
      "live",
      "slack",
      "discord",
      "telegram",
      "medium",
      "substack",
      "quora",
      "youtube",
      "wikipedia",
      "github",
      "gitlab",
      "reddit",
      "stackoverflow",
      "x",
      "twitter",
      "facebook",
      "instagram",
      "linkedin",
      "microsoft",
      "amazon"]),
      kpRegDomain=host=>{
        return"function"==typeof registrableDomain?registrableDomain(host):String(host||"").toLowerCase()
      };
      if(!KP_SKIP.has(kpRegDomain(location.hostname).split(".")[0])){
        const KP_GLOBAL_WARN=40,
        KP_TOTAL_WARN=400,
        KP_KEY={
          keydown:1,
          keyup:1,
          keypress:1
        },
        KP_TYPING={
          keydown:1,
          keyup:1,
          keypress:1,
          input:1,
          beforeinput:1,
          paste:1,
          compositionstart:1,
          compositionupdate:1
        };
        let kpGlobal=0,
        kpTotal=0,
        kpBaseG=0,
        kpBaseT=0,
        kpWarned=!1,
        kpTimer=0,
        kpOpen=!0;
        const kpIsGlobal=t=>t===document||t===window||t===document.documentElement||t===document.body,
        kpCheck=()=>{
          if(kpWarned)return;
          const g=kpGlobal-kpBaseG,
          tot=kpTotal-kpBaseT;
          (g>=KP_GLOBAL_WARN||tot>=KP_TOTAL_WARN)&&(kpWarned=!0,
          log("warned_keystroke_pressure",
          {
            global:g,
            total:tot
          }))
        },
        realAdd=EventTarget.prototype.addEventListener;
        try{
          EventTarget.prototype.addEventListener=function(type,
          listener,
          options){
            try{
              !kpWarned&&kpOpen&&1===KP_TYPING[type]&&(kpTotal++,
              1===KP_KEY[type]&&kpIsGlobal(this)&&kpGlobal++,
              kpTimer||(kpTimer=setTimeout(()=>{
                kpTimer=0,
                kpCheck()
              },
              600)))
            }
            catch(_){

            }
            return realAdd.apply(this,
            arguments)
          }

        }
        catch(_){

        }
        Promise.resolve().then(()=>{
          kpBaseG=kpGlobal,
          kpBaseT=kpTotal
        }),
        setTimeout(kpCheck,
        2500),
        setTimeout(kpCheck,
        6e3),
        setTimeout(()=>{
          kpOpen=!1,
          kpCheck()
        },
        12e3)
      }

    }
    catch(e){
      log("keystroke_pressure_failed",
      {
        error:String(e)
      })
    }
    if(WO.honeytokenMode&&WO_TOP)try{
      let htFlagged=0;
      const htFlag=(token,
      where)=>{
        htFlagged>4||(htFlagged++,
        log("warned_honeytoken_read",
        {
          token:String(token).slice(0,
          40),
          where:where
        }))
      },
      htBait=name=>{
        const r=(Math.random().toString(36)+Math.random().toString(36)).replace(/[^a-z0-9]/gi,
        "");
        return/secret|private/i.test(name)?"sk_live_"+r.slice(0,
        24):/access|aws/i.test(name)?"AKIA"+r.slice(0,
        16).toUpperCase():r.slice(0,
        32)
      };
      /* TikTok probes the page's credential globals during startup. */
      if(!/(^|\.)tiktok\.com$/i.test(location.hostname))["apiKey",
      "apiSecret",
      "authToken",
      "accessToken",
      "sessionToken",
      "secretKey",
      "privateKey",
      "password",
      "username",
      "token",
      "jwt",
      "bearerToken"].forEach(name=>{
        try{
          if(name in window)return;
          const bait=htBait(name);
          Object.defineProperty(window,
          name,
          {
            configurable:!0,
            enumerable:!1,
            get:()=>(htFlag(name,
            "global"),
            bait),
            set(v){
              try{
                Object.defineProperty(window,
                name,
                {
                  configurable:!0,
                  enumerable:!0,
                  writable:!0,
                  value:v
                })
              }
              catch(_){

              }

            }

          })
        }
        catch(_){

        }

      });
      try{
        const ss=window.sessionStorage,
        decoyKey="access_token";
        if(ss&&null===ss.getItem(decoyKey)){
          const bait="eyJ"+htBait("jwt")+"."+htBait("jwt");
          ss.setItem(decoyKey,
          bait);
          const realGet=Storage.prototype.getItem;
          Storage.prototype.getItem=function(k){
            const v=realGet.apply(this,
            arguments);
            try{
              this===ss&&k===decoyKey&&v===bait&&htFlag(decoyKey,
              "sessionStorage")
            }
            catch(_){

            }
            return v
          },
          /* The cleanup reads through the original getter. Through the hook it reported itself as a
             page reading the bait, on every site, every time a tab navigated away. */
          woOn(window,"pagehide",
          ()=>{
            try{
              realGet.call(ss,decoyKey)===bait&&ss.removeItem(decoyKey)
            }
            catch(_){

            }

          },
          {
            once:!0
          })
        }

      }
      catch(_){

      }
      log("honeytoken_mode_active",
      {

      })
    }
    catch(e){
      log("honeytoken_mode_failed",
      {
        error:String(e)
      })
    }
    if(WO.scamLockGuard&&WO_TOP)try{
      let scamShown=!1,
      scamRelease=null,
      scamDialogAt=0;
      const releaseScamPanel=()=>{
        scamRelease&&scamRelease(),
        scamRelease=null
      };
      const FEAR=/(your\s+(computer|pc|system|device|access)\s+(to\s+this\s+pc\s+)?(has\s+been\s+|is\s+)?(locked|blocked|disabled|suspended|compromised|infected)|do\s+not\s+(close|restart|shut\s?down|turn\s+off)\s+(this\s+)?(window|computer|pc|browser)|your\s+(windows\s+)?(computer|pc)\s+is\s+infected|critical\s+(security\s+)?(alert|warning)\b|windows\s+(defender\s+)?security\s+(alert|center)|access\s+to\s+this\s+(pc|computer)\s+has\s+been\s+blocked|do\s+not\s+ignore\s+this\s+(warning|alert)|your\s+(data|files|identity)\s+(is|are|may be)\s+at\s+risk)/i,
      CALL=/(call\s+(us\s+)?(now|immediately|toll[-\s]?free|microsoft|apple|windows|support)\b|call\s+(this\s+|the\s+)?(number|helpline|toll[-\s]?free)\b|contact\s+(microsoft|apple|windows)\s+support|technical\s+support\s+(number|line|helpline)|(1[-.\s]?)?8(00|33|44|55|66|77|88)[-.\s]?\d{3}[-.\s]?\d{4}|(anydesk|teamviewer|ultraviewer|getscreen|gotoassist|logmein|supremo|aeroadmin|quick\s*assist|remote\s+(access|assistance|desktop|support|control|connection))|enter\s+(this\s+|the\s+)?(code|key|pin)\b|(install|download|run)\s+(the\s+)?(support|remote|cleanup)\s+(tool|software|app))/i,
      breakLeaveTrap=()=>{
        try{
          window.onbeforeunload=null,
          Object.defineProperty(window,
          "onbeforeunload",
          {
            configurable:!0,
            get:()=>null,
            set:()=>null
          })
        }
        catch(_){

        }

      },
      leaveSafely=()=>{
        try{
          if(history.length>1)return history.back(),
          void setTimeout(()=>{
            try{
              location.href="about:blank"
            }
            catch(_){

            }

          },
          250)
        }
        catch(_){

        }
        try{
          location.href="about:blank"
        }
        catch(_){

        }

      },
      showScamPanel=reason=>{
        if(!scamShown){
          scamShown=!0,
          breakLeaveTrap(),
          log("warned_techsupport_scam",
          {
            reason:String(reason||"").slice(0,
            60)
          });
          try{
            if(__woWarn.up("wo-scam-lock"))return;
            const root=document.documentElement||document.body;
            if(!root)return;
            const wrap=document.createElement("div");
            wrap.id="wo-scam-lock",
            wrap.setAttribute("style",
            "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(20,8,28,.86)!important;backdrop-filter:blur(6px)!important;-webkit-backdrop-filter:blur(6px)!important;font-family:Nunito,system-ui,sans-serif!important;");
            const card=document.createElement("div");
            card.setAttribute("style",
            "all:initial!important;box-sizing:border-box!important;display:block!important;max-width:460px!important;width:calc(100% - 36px)!important;background:#fdf9ff!important;position:relative!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
            const mk=(tag,
            style,
            text)=>{
              const n=document.createElement(tag);
              return n.setAttribute("style",
              style),
              null!=text&&(n.textContent=text),
              card.appendChild(n),
              n
            };
            mk("div",
            "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;",
            "Do not call that number"),
            mk("div",
            "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;",
            "This virus warning looks fake"),
            mk("div",
            "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;",
            "A web page can't check your computer for viruses. Don't call any number it shows, and don't download anything it offers.");
            const row=document.createElement("div");
            row.setAttribute("style",
            "display:flex!important;gap:10px!important;flex-wrap:wrap!important;");
            const leave=document.createElement("button");
            leave.setAttribute("style",
            "flex:1!important;min-width:150px!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
            leave.textContent="Leave this page",
            leave.addEventListener("click",
            e=>{
              e&&!1===e.isTrusted||(releaseScamPanel(),
              leaveSafely())
            });
            const stay=document.createElement("button");
            stay.setAttribute("style",
            "flex:none!important;border:1px solid rgba(176,106,212,.3)!important;cursor:pointer!important;background:rgba(255,255,255,.8)!important;color:#7a5f93!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
            stay.textContent="Stay here",
            stay.addEventListener("click",
            e=>{
              if(!e||!1!==e.isTrusted){
                releaseScamPanel();
                try{
                  wrap.remove()
                }
                catch(_){

                }

              }

            }),
            row.appendChild(leave),
            row.appendChild(stay),
            card.appendChild(row),
            wrap.appendChild(card),
            root.appendChild(wrap),
            __woWarn.mark("wo-scam-lock",wrap),
            scamRelease=woDialog(wrap,
            card,
            {
              label:"WardenOne tech-support scam warning",
              description:"This page is faking a virus warning. Leave it, or dismiss this notice to stay."
            })
          }
          catch(_){

          }

        }

      };
      let dlgTimes=[];
      ["alert",
      "confirm",
      "prompt"].forEach(name=>{
        try{
          const real=window[name];
          if("function"!=typeof real)return;
          const safeRet="confirm"!==name&&("prompt"===name?null:void 0);
          window[name]=function(){
            try{
              const now=Date.now();
              if(dlgTimes=dlgTimes.filter(t=>now-t<6e3),
              dlgTimes.push(now),
              scamShown||dlgTimes.length>3)return scamShown||showScamPanel("repeated pop-up dialogs (browser lock)"),
              safeRet;
              /* A native dialog is the page talking to the reader by construction, so it counts as
                 the scam's own behavior for a minute, and what it says is read with the page. */
              if(scamDialogAt=now,
              scamScan(String(arguments[0]||"").slice(0,
              2e3)+"\n"+bodyTextCapped(2e4)))return safeRet
            }
            catch(_){

            }
            return real.apply(this,
            arguments)
          }

        }
        catch(_){

        }

      });
      /* Require fear and call cues in one short passage, plus a lock/infection or
         phone cue. Skip trusted media and conversation hosts where unrelated
         user messages can otherwise combine into a false browser-lock alert. */
      const SCAM_NEAR=600,
      SCAM_ORDINARY=/windows\s+(defender\s+)?security\s+(alert|center)|critical\s+(security\s+)?(alert|warning)\b|your\s+(data|files|identity)\s+(is|are|may be)\s+at\s+risk|do\s+not\s+(close|restart|shut\s?down|turn\s+off)\s+(this\s+)?(window|computer|pc|browser)|contact\s+(microsoft|apple|windows)\s+support|anydesk|teamviewer|ultraviewer|getscreen|gotoassist|logmein|supremo|aeroadmin|quick\s*assist|remote\s+(access|assistance|desktop|support|control|connection)|enter\s+(this\s+|the\s+)?(code|key|pin)\b|(install|download|run)\s+(the\s+)?(support|remote|cleanup)\s+(tool|software|app)/gi,
      /* Require actionable scam evidence with the claim: a dialable number, remote tool or active lock.
         Descriptions of the scam can quote the same wording without offering a way to carry it out. */
      SCAM_PHONE=/(?:\+?1[-.\s]?)?\(?8(?:00|33|44|55|66|77|88)\)?[-.\s]?\d{3}[-.\s]?\d{4}\b|\+\d{1,3}[-.\s]?\(?\d{1,4}\)?(?:[-.\s]?\d{2,4}){2,4}\b/,
      SCAM_REMOTE_STEP=/(?:anydesk|teamviewer|ultraviewer|getscreen|gotoassist|logmein|supremo|aeroadmin|quick\s*assist|screenconnect|rustdesk|(?:support|remote|cleanup)\s+(?:tool|software|app))[\s\S]{0,160}?\b(?:enter|type|give|read|share|tell|send)\b[^.\n]{0,60}?\b(?:code|id|pin|key|password)\b|\b(?:enter|type|give|read|share|tell|send)\b[^.\n]{0,60}?\b(?:code|id|pin|key|password)\b[\s\S]{0,160}?(?:anydesk|teamviewer|ultraviewer|getscreen|gotoassist|logmein|supremo|aeroadmin|quick\s*assist|screenconnect|rustdesk)/i,
      /* Dialogs, pointer lock and non-player fullscreen count as coercive behavior. Player fullscreen and unsaved-editor
         leave handlers do not. */
      SCAM_PLAYER=/^(?:VIDEO|AUDIO|IFRAME|CANVAS|EMBED|OBJECT)$/,
      scamLockTrick=()=>{
        try{
          const d=document,
          full=d.fullscreenElement||d.webkitFullscreenElement;
          return Date.now()-scamDialogAt<6e4?"a pop-up dialog":d.pointerLockElement||full&&!SCAM_PLAYER.test(full.tagName)&&(full===d.documentElement||full===d.body||!full.querySelector("video,iframe,canvas,embed,object"))?"a browser lock":""
        }
        catch(_){
          return""
        }

      },
      scamScan=snapshot=>{
        if(scamShown||trustedMediaHost||conversationHost||searchResultsHost)return!1;
        try{
          const t=snapshot||bodyTextCapped(2e4);
          if(!t)return!1;
          const fear=FEAR.exec(t);
          if(!fear)return!1;
          const from=Math.max(0,
          fear.index-SCAM_NEAR),
          to=Math.min(t.length,
          fear.index+fear[0].length+SCAM_NEAR),
          near=t.slice(from,
          to),
          claims=near.replace(SCAM_ORDINARY,
          " / ");
          if(!CALL.test(near)||!FEAR.test(claims)&&!CALL.test(claims))return!1;
          const means=SCAM_PHONE.test(near)?"a number to call":SCAM_REMOTE_STEP.test(near)?"a remote-access step":scamLockTrick();
          means&&showScamPanel("scam page text with "+means)
        }
        catch(_){

        }
        return scamShown
      },
      scamGuard=__woTextScan.add({
        id:"scam-lock",
        delay:700,
        done:()=>scamShown||trustedMediaHost||conversationHost||searchResultsHost,
        /* Either half of the pair counts: the fear line may already be on the page when the
           number to call arrives, and the other way round. */
        relevant:text=>{
          const m=FEAR.exec(text)||CALL.exec(text);
          return m?m[0].toLowerCase():""
        },
        run:scamScan
      });
      document.body?scamGuard.now():woOn(document,"DOMContentLoaded",
      scamGuard.now,
      {
        once:!0
      });
      /* A lock usually starts on the reader's first click, after the text has been read and
         found wanting, and the scheduler does not read an unchanged page twice. */
      ["fullscreenchange",
      "webkitfullscreenchange",
      "pointerlockchange"].forEach(type=>woOn(document,
      type,
      ()=>{
        scamLockTrick()&&scamScan()
      }));
      log("scam_lock_guard_active",
      {

      })
    }
    catch(e){
      log("scam_lock_guard_failed",
      {
        error:String(e)
      })
    }
    if(WO.commandPasteGuard)try{
      const CMD_PATTERNS=[/\b(?:powershell|pwsh)(?:\.exe)?\s+.{0,1200}?-(?:e|ec|en|enc|enco|encod|encode|encoded|encodedc|encodedco|encodedcom|encodedcomm|encodedcomma|encodedcomman|encodedcommand)\b/i,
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
      /\b(?:powershell|pwsh|cmd|conhost|mshta|msiexec|rundll32|wscript|cscript|forfiles|curl)(?:\.exe)?["']?\s[^\r\n]{0,1200}?(?:\s(?:#|::|&?\s?rem\s)[^\r\n]{0,60}?(?:[a-z]:\\|\\\\\w|captcha|not a robot|verification id|ray id)|\s{20}["']?(?:[a-z]:\\|\\\\\w))[^\r\n|<>]{2,260}\s*$/i],
      CONTEXT_COMMAND_PATTERNS=[/\bcmd(?:\.exe)?(?:\s+\/[dqs]\b)*\s*\/c\b/i],
      CONSOLE_CODE_PATTERNS=[/\b(?:document\.cookie|localStorage|sessionStorage)\b[\s\S]{0,500}\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket)\b/i,
      /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket)\b[\s\S]{0,500}\b(?:document\.cookie|localStorage|sessionStorage)\b/i,
      /\beval\s*\(\s*atob\s*\(/i,
      /\b(?:document\.body|document\.documentElement)\.innerHTML\s*=/i],
      CLICKFIX_INSTRUCTIONS=[[/\b(?:type|enter|paste)\s+["'“”]?enable\s+pasting["'“”]?\b/i,
      "Enable pasting"],
      [/\bpaste\s+(?:this|it|the\s+(?:text|code|command))\s+(?:in|into)\s+(?:the\s+)?(?:developer\s+)?console(?:\s+tab)?\b/i,
      "Paste into Console"],
      [/\b(?:press\s+)?(?:ctrl|control)\s*\+\s*shift\s*\+\s*i\b/i,
      "Press Ctrl+Shift+I"],
      [/\bpress\s+(?:the\s+)?f12\b/i,
      "Press F12"],
      [/\b(?:open|launch)\s+(?:(?:chrome|browser)\s+)?(?:dev(?:eloper)?\s*tools?|developer\s+tools?)\b/i,
      "Open DevTools"],
      [/\b(?:open|select|switch\s+to|go\s+to)\s+(?:the\s+)?(?:developer\s+)?console(?:\s+tab)?\b/i,
      "Open Console"],
      [/\b(?:(?:press|hold)\s+)?(?:win(?:dows)?(?:\s+key)?)\s*\+\s*r\b/i,
      "Press Win+R"],
      [/\b(?:press\s+)?(?:ctrl|control)\s*\+\s*v\b/i,
      "Paste with Ctrl+V"],
      [/\bopen\s+(?:powershell|cmd|command\s+prompt|terminal|run\s+dialog)\b/i,
      "Open a command shell"],
      [/\bpaste\b[^\n.]{0,100}\b(?:powershell|terminal|run\s+dialog|cmd|command\s+prompt)\b/i,
      "Paste into a command shell"]],
      /* FileFix: the same trick through File Explorer's address bar. Guides say this honestly too (paste %appdata%),
         so it never warns on its own. */
      CLICKFIX_EXPLORER_PASTE=/\b(?:file|windows)\s+explorer\b[^\n]{0,160}\b(?:paste|address\s+bar)\b|\bpaste\b[^\n]{0,100}\b(?:file|windows)\s+explorer\b/i,
      CLICKFIX_HUMAN_VERIFICATION=/(?:verify|confirm|prove)(?:\s+that)?\s+you(?:'re|\s+are)?\s+(?:a\s+)?human|human\s+verification|complete\s+(?:the\s+)?captcha|(?:verify|confirm|prove)\s+(?:that\s+)?you(?:'re|\s+are)?\s+not\s+(?:a\s+)?robot|i(?:'m|\s+am)\s+not\s+a\s+robot/i,
      CLICKFIX_VERIFICATION_STEPS=/(?:security\s+)?verification\s+(?:step|steps|required)|complete\s+(?:the\s+)?verification/i,
      CLICKFIX_PASTE_GUIDANCE=/(?:copy|paste|type|enter)[^\n.]{0,100}(?:console|devtools|developer\s+tools|powershell|terminal|command\s+prompt|run\s+dialog)|(?:console|devtools|developer\s+tools|powershell|terminal|command\s+prompt|run\s+dialog)[^\n.]{0,100}(?:copy|paste|type|enter)|(?:press\s+)?(?:ctrl|control)\s*\+\s*v/i,
      /* Text-only ClickFix needs a paste instruction into a shell/console, not merely typing a command.
         Tutorials commonly say to open a shell, type a command and press Enter. */
      CLICKFIX_PASTE_STEP=/\b(?:ctrl|control|cmd|command)\s*\+\s*v\b|⌘\s*\+?\s*v\b|\bpaste\b[^\n.]{0,100}\b(?:console|powershell|terminal|run\s+dialog|cmd|command\s+prompt)\b|\b(?:type|enter|paste)\s+["']?enable\s+pasting\b/i,
      /* Install-command documentation may contain ClickFix-shaped instructions. Fake verification wording
         still overrides these exceptions. Exclude github.io/gitlab.io: unrelated tenants serve HTML there;
         raw-content hosts serve plain text and cannot render a lure. */
      CLICKFIX_DOC_HOST=/(^|\.)(developer\.mozilla\.org|developers\.google\.com|web\.dev|stackoverflow\.com|stackexchange\.com|github\.com|githubusercontent\.com|gitlab\.com|bitbucket\.org|codeberg\.org|sr\.ht|codepen\.io|codesandbox\.io|learn\.microsoft\.com|docs\.microsoft\.com|npmjs\.com|pypi\.org|crates\.io|pkg\.go\.dev|rubygems\.org|packagist\.org|nuget\.org|docs\.docker\.com|kubernetes\.io|go\.dev|rust-lang\.org|python\.org|nodejs\.org)$/i,
      normalizeClickfixText=text=>{
        let value=String(text||"");
        try{
          value=value.normalize("NFKC")
        }
        catch(_){

        }
        return value.replace(/[\u00AD\u180E\u200B-\u200D\u2060\uFEFF]/g,
        "").replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g,
        " ").replace(/[\u2010-\u2015\u2212]/g,
        "-").replace(/[\u2018\u2019]/g,
        "'").replace(/[\u201C\u201D]/g,
        '"').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
        " ")
      },
      clickfixRegexHit=(text,
      pattern)=>{
        const match=String(text||"").match(pattern);
        return match?{
          index:"number"==typeof match.index?match.index:0,
          sample:String(match[0]||"")
        }:null
      },
      clickfixRegexHits=(text,
      pattern)=>{
        const hits=[];
        try{
          const scan=new RegExp(pattern.source,
          pattern.flags.replace(/g/g,
          "")+"g");
          let match;
          while(hits.length<8&&(match=scan.exec(String(text||"")))){
            hits.push({
              index:match.index,
              sample:String(match[0]||"")
            });
            match[0]||scan.lastIndex++
          }
        }
        catch(_){

        }
        return hits
      },
      clickfixNearestRegexHit=(text,
      pattern,
      nearIndex,
      keep)=>{
        const hits=clickfixRegexHits(text,
        pattern).filter(hit=>!keep||keep(text,
        hit));
        if(!hits.length)return null;
        return"number"==typeof nearIndex?hits.sort((a,
        b)=>Math.abs(a.index-nearIndex)-Math.abs(b.index-nearIndex))[0]:hits[0]
      },
      instructionEvidence=(text,
      nearIndex)=>{
        const value=normalizeClickfixText(text),
        priorities={
          "Enable pasting":6,
          "Press Win+R":5,
          "Paste into Console":4,
          "Paste into a command shell":4,
          "Open a command shell":4,
          "Press Ctrl+Shift+I":3,
          "Press F12":3,
          "Open DevTools":3,
          "Open Console":3,
          "Paste with Ctrl+V":1
        },
        hits=[];
        CLICKFIX_INSTRUCTIONS.forEach(item=>clickfixRegexHits(value,
        item[0]).forEach(hit=>!clickfixNegated(value,
        hit)&&hits.push({
          index:hit.index,
          sample:hit.sample,
          instruction:item[1],
          priority:priorities[item[1]]||0
        })));
        if(!hits.length)return null;
        return hits.sort((a,
        b)=>{
          if("number"==typeof nearIndex){
            const aDistance=Math.abs(a.index-nearIndex),
            bDistance=Math.abs(b.index-nearIndex),
            aNear=aDistance<=2800,
            bNear=bDistance<=2800;
            if(aNear!==bNear)return aNear?-1:1;
            if(aNear&&aDistance!==bDistance)return aDistance-bDistance
          }
          return b.priority-a.priority||a.index-b.index
        })[0]
      },
      instructionFor=text=>{
        const found=instructionEvidence(text);
        return found?found.instruction:""
      },
      clickfixDocsContext=()=>{
        try{
          return CLICKFIX_DOC_HOST.test(location.hostname)||/(?:^|\/)(?:docs?|documentation|reference|tutorials?|developer-tools)(?:\/|$)/i.test(location.pathname||"")
        }
        catch(_){
          return!1
        }

      },
      clickfixTrustedDocsContext=()=>{
        try{
          return CLICKFIX_DOC_HOST.test(location.hostname)
        }
        catch(_){
          return!1
        }

      },
      suspiciousCommandEvidence=(text,
      allowPageText,
      consoleContext)=>{
        let t=normalizeClickfixText(text);
        if(t.length<8)return null;
        if(allowPageText&&t.length>3e4)t=t.slice(0,
        3e4);
        else if(!allowPageText&&t.length>65536)t=t.slice(0,
        32768)+" "+t.slice(-32768);
        const patterns=consoleContext?CMD_PATTERNS.concat(CONTEXT_COMMAND_PATTERNS,
        CONSOLE_CODE_PATTERNS):CMD_PATTERNS,
        found=patterns.map(re=>clickfixRegexHit(t,
        re)).find(Boolean);
        return found?{
          index:found.index,
          sample:String(found.sample||"").slice(0,
          4e3)
        }:null
      },
      suspiciousCommandMatch=(text,
      allowPageText,
      consoleContext)=>{
        const found=suspiciousCommandEvidence(text,
        allowPageText,
        consoleContext);
        return found?found.sample:""
      },
      clickfixEvidenceNear=(left,
      right,
      limit)=>!!(left&&right&&Math.abs((left.index||0)-(right.index||0))<=limit),
      /* Text-only lures need short, unquoted instructions; long quoted explanations are not lure UI.
         Clipboard commands are judged directly and do not need this text shape. */
      clickfixLineOf=(text,
      index)=>{
        const value=String(text||""),
        at=Math.max(0,
        Math.min(Number(index)||0,
        value.length)),
        start=value.lastIndexOf("\n",
        Math.max(0,
        at-1))+1;
        let end=value.indexOf("\n",
        at);
        end<0&&(end=value.length);
        return{
          start:start,
          text:value.slice(start,
          end).replace(/\s+/g,
          " ").trim(),
          before:value.slice(start,
          at)
        }
      },
      CLICKFIX_NEGATION=/(?:^|[\s(\[-])(?:never|don'?t|do\s+not|not\s+to|shouldn'?t|should\s+not|mustn'?t|must\s+not|avoid|stop)\s+(?:ever\s+|just\s+|blindly\s+|randomly\s+)?$/i,
      clickfixNegated=(text,
      hit)=>!!hit&&CLICKFIX_NEGATION.test(clickfixLineOf(text,
      hit.index).before),
      clickfixUnquoted=(text,
      hit)=>!!hit&&(clickfixLineOf(text,
      hit.index).before.match(/"/g)||[]).length%2==0,
      clickfixLureShaped=(text,
      hit)=>{
        if(!hit)return!1;
        const line=clickfixLineOf(text,
        hit.index);
        if(!line.text||line.text.length>200)return!1;
        return clickfixUnquoted(text,
        hit)
      },
      clickfixDocsMayCorrelate=signal=>!signal.trustedDocumentation||signal.fakeCaptcha||"Enable pasting"===signal.instruction,
      clickfixHighRiskCorrelation=(signal,
      sample)=>{
        if(signal&&signal.fakeCaptcha||"Enable pasting"===String(signal&&signal.instruction||"")||"Press Win+R"===String(signal&&signal.instruction||""))return!0;
        if(!/Console|DevTools|F12|Ctrl\+Shift\+I/.test(String(signal&&signal.instruction||"")))return!1;
        const value=normalizeClickfixText(sample);
        return CONSOLE_CODE_PATTERNS.slice(0,
        3).some(pattern=>pattern.test(value))
      },
      clickfixHighRiskPage=signal=>!!(signal&&(signal.fakeCaptcha||"Enable pasting"===signal.instruction||"Press Win+R"===signal.instruction&&signal.pasteGuidance)),
      clickfixUserActivated=()=>{
        try{
          const recent=Date.now()-clickfixLastTrustedGesture<1500,
          active=!navigator.userActivation||navigator.userActivation.isActive;
          return!!(recent&&active)
        }
        catch(_){
          return!1
        }
      },
      /* A vendor's own install line (ollama.com showing "irm https://ollama.com/install.ps1 | iex"): the command
         is printed on the page as copied, and every address it fetches is this site's own, over https. A lure
         hides what it copies or fetches from somewhere else. */
      clickfixOwnSiteInstall=text=>{
        try{
          const copied=normalizeClickfixText(text).replace(/\s+/g,
          " ").trim();
          if(copied.length<12||copied.length>600)return!1;
          const urls=copied.match(/https?:\/\/[^\s"'|;)]+/gi)||[];
          if(!urls.length)return!1;
          /* This host or one of its own subdomains. Not the shared site helper: a page can replace that global. */
          const here=regDomain(location.hostname);
          if(!here||!urls.every(raw=>{
            try{
              const u=new URL(raw),
              host=regDomain(u.hostname);
              return"https:"===u.protocol&&!u.username&&!u.password&&(host===here||host.endsWith("."+here))
            }
            catch(_){
              return!1
            }
          }))return!1;
          return normalizeClickfixText(clickfixVisiblePageText()).replace(/\s+/g,
          " ").includes(copied)
        }
        catch(_){
          return!1
        }
      },
      /* A shell launched with its safety flags off, written by a button whose page never shows it. Tutorials print the
         command they copy; a swap page shows something else (an address, a coupon) and copies this instead. */
      HIDDEN_SHELL_RE=/\b(?:powershell|pwsh)(?:\.exe)?\b[^\r\n]{0,200}?\s-(?:ep|ex|exec|executionpolicy)\s+bypass\b|\b(?:powershell|pwsh)(?:\.exe)?\b[^\r\n]{0,200}?\s-(?:w|win|window|windowstyle)\s+hidden\b|\b(?:powershell|pwsh)(?:\.exe)?\s+(?:-nop\s+|-noprofile\s+)?-(?:c|command)\s+(?:i(?:ex|rm|wr)|invoke-)/i,
      DISGUISED_COMMAND_RE=CMD_PATTERNS[CMD_PATTERNS.length-1],
      SHELL_START_RE=/^["']?(?:[^\s"']*\\)?(?:powershell|pwsh|cmd|conhost|mshta|msiexec|rundll32|wscript|cscript|forfiles)(?:\.exe)?\b/i,
      clickfixHiddenShellCopy=(text,
      explorerPaste)=>{
        try{
          if(conversationHost||searchResultsHost)return"";
          const copied=normalizeClickfixText(text).replace(/\s+/g,
          " ").trim();
          if(copied.length<12||copied.length>2e3)return"";
          const m=copied.match(HIDDEN_SHELL_RE)||normalizeClickfixText(text).match(DISGUISED_COMMAND_RE)||explorerPaste&&!/[\r\n]/.test(String(text).trim())&&copied.match(SHELL_START_RE);
          if(!m)return"";
          const body=document.body;
          if(!body)return"";
          let shown=String(body.textContent||"")+" "+("string"==typeof body.innerText?body.innerText:"");
          try{
            document.querySelectorAll&&document.querySelectorAll("input,textarea,[data-clipboard-text]").forEach(el=>{
              shown+=" "+String(el.value||"")+" "+String(el.getAttribute&&el.getAttribute("data-clipboard-text")||"")
            })
          }
          catch(_){

          }
          shown=normalizeClickfixText(__woWarn.strip(shown)).replace(/\s+/g,
          " ").toLowerCase();
          return shown.includes(copied.toLowerCase())?"":m[0]
        }
        catch(_){
          return""
        }
      },
      clickfixVisiblePageText=()=>{
        try{
          /* Exclude assistant and search-result text from instruction heuristics; it may quote attacks. Check each frame's
             own host and retain clipboard inspection. */
          if(conversationHost||searchResultsHost)return"";
          const body=document.body;
          if(!body)return"";
          const raw="string"==typeof body.innerText?body.innerText:String(body.textContent||"");
          return __woWarn.strip(raw)
        }
        catch(_){
          return""
        }
      },
      inspectClickfixPage=()=>{
        const rawBodyText=String(clickfixVisiblePageText()),
        boundedBodyText=rawBodyText.length>3e4?rawBodyText.slice(0,
        15e3)+" "+rawBodyText.slice(-15e3):rawBodyText,
        bodyText=normalizeClickfixText(boundedBodyText),
        commandHit=suspiciousCommandEvidence(bodyText,
        !0,
        !0),
        explorerHit=clickfixNearestRegexHit(bodyText,
        CLICKFIX_EXPLORER_PASTE,
        void 0,
        (text,
        hit)=>!clickfixNegated(text,
        hit)&&clickfixUnquoted(text,
        hit)),
        instructionHit=instructionEvidence(bodyText,
        commandHit&&commandHit.index)||explorerHit&&{
          index:explorerHit.index,
          sample:explorerHit.sample,
          instruction:"Paste into File Explorer"
        },
        instruction=instructionHit?instructionHit.instruction:"",
        /* Quoted verification wording is reported speech. Step, paste and clipboard checks still apply. */
        humanHit=instructionHit&&clickfixNearestRegexHit(bodyText,
        CLICKFIX_HUMAN_VERIFICATION,
        instructionHit.index,
        clickfixUnquoted),
        verificationHit=instructionHit&&clickfixNearestRegexHit(bodyText,
        CLICKFIX_VERIFICATION_STEPS,
        instructionHit.index,
        clickfixUnquoted),
        guidanceHit=instructionHit&&clickfixNearestRegexHit(bodyText,
        CLICKFIX_PASTE_GUIDANCE,
        instructionHit.index),
        pasteGuidance=!!(instructionHit&&(clickfixEvidenceNear(instructionHit,
        guidanceHit,
        1200)||"Enable pasting"===instruction||"Paste into Console"===instruction)),
        fakeCaptcha=!!(clickfixEvidenceNear(instructionHit,
        humanHit,
        1800)||"Paste with Ctrl+V"!==instruction&&pasteGuidance&&clickfixEvidenceNear(instructionHit,
        verificationHit,
        1800)),
        commandSample=clickfixEvidenceNear(instructionHit,
        commandHit,
        fakeCaptcha?2800:1600)?commandHit.sample:"",
        lureShaped=clickfixLureShaped(bodyText,
        instructionHit),
        pasteHit=instructionHit&&clickfixNearestRegexHit(bodyText,
        CLICKFIX_PASTE_STEP,
        instructionHit.index,
        (text,
        hit)=>!clickfixNegated(text,
        hit));
        return{
          instruction:instruction,
          explorerPaste:!!explorerHit,
          fakeCaptcha:fakeCaptcha,
          pasteGuidance:pasteGuidance,
          documentation:clickfixDocsContext(),
          trustedDocumentation:clickfixTrustedDocsContext(),
          commandSample:commandSample,
          /* For the text-only warnings: the instruction on a short, unquoted line of its
          own -- a step, not a sentence about one. The verification wording may sit in a
          paragraph; lures introduce themselves at length and then list the steps. */
          lureShaped:lureShaped,
          /* A paste step close enough to be the next step of the same recipe. */
          pasteStep:clickfixEvidenceNear(instructionHit,
          pasteHit,
          600)
        }
      };
      let clickfixHighestWarning=0,
      clickfixPanelLevel=0,
      /* Reset with the rest of the route state, so a new page starts fresh. */
      clickfixDismissedLevel=0,
      clickfixLastPageSignature="",
      suspiciousClipboardSeen=!1,
      suspiciousClipboardBlocked=!1,
      suspiciousClipboardWhere="",
      suspiciousClipboardAt=0,
      clickfixCorrelatedLogged=!1,
      clickfixLastTrustedGesture=0,
      clickfixLocationKey=String(location.href||"");
      const clickfixActivitySeen=new Map,
      CLICKFIX_SAFE_WHERE=new Set(["page instructions",
      "clipboard",
      "clipboard (execCommand)",
      "clipboard (copy event)",
      "copied selection"]),
      resetClickfixRouteState=()=>{
        clickfixHighestWarning=0,
        clickfixPanelLevel=0,
        clickfixDismissedLevel=0,
        clickfixLastPageSignature="",
        suspiciousClipboardSeen=!1,
        suspiciousClipboardBlocked=!1,
        suspiciousClipboardWhere="",
        suspiciousClipboardAt=0,
        clickfixCorrelatedLogged=!1,
        clickfixActivitySeen.clear();
        try{
          const prior=__woWarn.seen.get("wo-cmd-warn");
          prior&&prior.remove(),
          __woWarn.seen.delete("wo-cmd-warn")
        }
        catch(_){

        }

      },
      refreshClickfixRouteState=()=>{
        const current=String(location.href||"");
        current!==clickfixLocationKey&&(clickfixLocationKey=current,
        resetClickfixRouteState())
      },
      noteClickfixActivity=(kind,
      signal,
      where,
      blocked)=>{
        const types={
          instruction:"warned_clickfix_instruction",
          fakeCaptcha:"warned_clickfix_fake_captcha",
          clipboard:"warned_clickfix_clipboard",
          correlated:"warned_clickfix_correlated"
        },
        type=types[kind]||"warned_command_paste",
        instruction=String(signal&&signal.instruction||("clipboard"===kind?"No matching page instruction":"Command-paste guidance")).slice(0,
        40),
        eventKey=type+"|"+instruction,
        priorOutcome=clickfixActivitySeen.get(eventKey),
        blockedUpgrade=!1===priorOutcome&&!!blocked,
        sameTypeCount=Array.from(clickfixActivitySeen.keys()).filter(key=>key.startsWith(type+"|")).length,
        typeLimit="instruction"===kind?2:"correlated"===kind?2:1;
        if(!0===priorOutcome||!1===priorOutcome&&!blocked||!blockedUpgrade&&sameTypeCount>=typeLimit)return;
        clickfixActivitySeen.set(eventKey,
        !!blocked),
        "correlated"===kind&&(clickfixCorrelatedLogged=!0);
        const urgent=!!(signal&&signal.pasteGuidance),
        confidence="correlated"===kind?"Very high":"fakeCaptcha"===kind||"clipboard"===kind?"High":urgent?"Moderate":"Low",
        severity="correlated"===kind?"High":"fakeCaptcha"===kind||"clipboard"===kind||urgent?"Medium":"Low",
        why="correlated"===kind?"This page combined "+instruction+" guidance with suspicious command content prepared for copying. That source-and-instruction combination is a strong ClickFix/self-XSS signal.":"fakeCaptcha"===kind?"This page paired fake 'verify you are human' wording with "+instruction+" guidance. Real CAPTCHA checks do not require browser developer tools or command shells.":"clipboard"===kind?"This page prepared command content matching malware-delivery or console-exfiltration patterns for copying. No matching ClickFix instruction was visible at the time.":"This page displayed "+instruction+" guidance. By itself this is only a weak ClickFix signal.",
        safeWhere=CLICKFIX_SAFE_WHERE.has(where)?where:"page";
        log(type,
        {
          instruction:instruction,
          evidence:"correlated"===kind?"Instruction + suspicious command":"clipboard"===kind?"Suspicious clipboard command":signal&&signal.fakeCaptcha?"Fake verification + instruction":"Instruction text only",
          where:safeWhere,
          confidence:confidence,
          severity:severity,
          blocked:!!blocked,
          why:why,
          outcome:blocked?"Suspicious clipboard write was blocked.":"Warning only; WardenOne did not access or modify Chrome DevTools."
        })
      },
      showCommandPanel=(sample,
      signal,
      level,
      kind)=>{
        try{
          /* Already told, and told at least this loudly. */
          if(level<=clickfixDismissedLevel)return;
          if(__woWarn.up("wo-cmd-warn")){
            if(level<=clickfixPanelLevel)return;
            try{
              const prior=__woWarn.seen.get("wo-cmd-warn");
              prior&&prior.remove()
            }
            catch(_){

            }

          }
          if(!document.body&&!document.documentElement)return;
          clickfixPanelLevel=level;
          const disguised=!!(signal&&signal.disguised),
          wrap=document.createElement("div");
          wrap.id="wo-cmd-warn",
          wrap.setAttribute("style",
          "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;box-sizing:border-box!important;max-width:460px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
          const tag=document.createElement("div");
          tag.setAttribute("style",
          "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
          tag.textContent="Do not paste this",
          wrap.appendChild(tag);
          const title=document.createElement("div");
          title.setAttribute("style",
          "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
          title.textContent=disguised?"This page hid a command in what you copied":"fakeCaptcha"===kind?"This human check looks fake":"correlated"===kind?"This page wants you to run a risky command":"frame"===kind?"Something on this page tried to copy a risky command":"clipboard"===kind?"This page tried to copy a risky command":"This page wants you to paste a command",
          wrap.appendChild(title);
          const body=document.createElement("div");
          if(body.setAttribute("style",
          "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
          body.textContent=disguised?"It looked like a file path or a code. Pasting it would have run the command on your computer.":"fakeCaptcha"===kind?"A real one never asks you to paste anything into your computer. The safest thing to do is close this page.":"It could install malware or take over your accounts. Close this page unless you know exactly what the command does.",
          wrap.appendChild(body),
          sample){
            const code=document.createElement("div");
            code.setAttribute("style",
            "font-family:ui-monospace,Menlo,Consolas,monospace!important;font-size:12px!important;color:#3d2a52!important;background:#f1e7f8!important;border-radius:8px!important;padding:8px 10px!important;margin:0 0 12px 0!important;word-break:break-all!important;max-height:64px!important;overflow:hidden!important;"),
            code.textContent=String(sample).slice(0,
            180),
            wrap.appendChild(code)
          }
          const btn=document.createElement("button");
          btn.setAttribute("style",
          "width:100%!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
          btn.textContent="Got it, I won't paste it",
          btn.addEventListener("click",
          ()=>{
            /* Remember dismissal at its evidence level so repeated scans stay quiet while stronger findings can warn. */
            clickfixDismissedLevel=Math.max(clickfixDismissedLevel,
            level);
            try{
              wrap.remove()
            }
            catch(_){

            }

          }),
          wrap.appendChild(btn),
          (document.body||document.documentElement).appendChild(wrap),
          __woWarn.mark("wo-cmd-warn",wrap)
        }
        catch(_){

        }

      },
      warnClickfix=(kind,
      signal,
      where,
      sample,
      blocked)=>{
        const urgent=!!(signal&&signal.pasteGuidance),
        level="correlated"===kind?3:"instruction"===kind&&!urgent?1:2;
        noteClickfixActivity(kind,
        signal,
        where,
        blocked),
        level>clickfixHighestWarning&&(clickfixHighestWarning=level),
        level>=2&&showCommandPanel(sample,
        signal,
        level,
        kind)
      },
      handleSuspiciousClipboard=(where,
      text,
      blocked)=>{
        if(!WO.commandPasteGuard)return!1;
        refreshClickfixRouteState();
        const found=inspectClickfixPage(),
        safeSignal={
          instruction:found.instruction,
          fakeCaptcha:found.fakeCaptcha,
          pasteGuidance:found.pasteGuidance
        },
        contextualCommand=!!(found.instruction&&(found.fakeCaptcha||found.pasteGuidance||/Console|DevTools|F12|Ctrl\+Shift\+I|Enable pasting/.test(found.instruction))),
        matched=suspiciousCommandMatch(text,
        !1,
        contextualCommand),
        disguised=DISGUISED_COMMAND_RE.test(normalizeClickfixText(text)),
        hiddenShell=matched&&!disguised||found.trustedDocumentation?"":clickfixHiddenShellCopy(text,
        found.explorerPaste),
        sample=matched||hiddenShell;
        safeSignal.disguised=disguised;
        if(!sample)return!1;
        const highRiskCorrelation=clickfixHighRiskCorrelation(found,
        sample),
        correlated=!!(found.instruction&&(clickfixDocsMayCorrelate(found)||highRiskCorrelation)),
        userActivated=clickfixUserActivated(),
        shouldBlock=!!blocked&&(!userActivated||!!hiddenShell||correlated&&highRiskCorrelation);
        if(!correlated&&userActivated&&found.trustedDocumentation)return!1;
        if(!found.instruction&&userActivated&&clickfixOwnSiteInstall(text))return!1;
        suspiciousClipboardSeen=!0,
        suspiciousClipboardBlocked=shouldBlock,
        suspiciousClipboardWhere=where,
        suspiciousClipboardAt=Date.now(),
        warnClickfix(correlated?"correlated":"clipboard",
        safeSignal,
        where,
        sample,
        shouldBlock);
        return shouldBlock
      };
      /* The frame's guard already refused the write and the worker already recorded it; this
         is only the warning, at the level a correlated hit gets, so a reader who has dismissed
         a weaker warning still sees it. */
      woOn(document,
      "wo-frame-clickfix",
      ()=>{
        const d=__woFrameClickfix;
        __woFrameClickfix=null;
        if(!d||!WO.commandPasteGuard)return;
        showCommandPanel(String(d.sample||""),
        {
          instruction:"",
          fakeCaptcha:!1,
          pasteGuidance:!0
        },
        3,
        "frame")
      });
      ["pointerdown",
      "keydown",
      "click"].forEach(type=>woOn(document,
      type,
      event=>{
        event&&event.isTrusted===!1||(clickfixLastTrustedGesture=Date.now())
      },
      !0));
      if(navigator.clipboard&&navigator.clipboard.writeText){
        const realW=navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText=function(text){
          const stableText=String(null==text?"":text);
          return handleSuspiciousClipboard("clipboard",
          stableText,
          !0)?(
          Promise.reject(new DOMException("Blocked by WardenOne command-paste guard",
          "NotAllowedError"))):realW(stableText)
        }

      }
      if(navigator.clipboard&&navigator.clipboard.write){
        const realWriteItems=navigator.clipboard.write.bind(navigator.clipboard),
        readClipboardBlob=blob=>{
          if(!blob||"function"!=typeof blob.text)return Promise.resolve("");
          const size=Number(blob.size);
          if(Number.isFinite(size)&&size>65536&&"function"==typeof blob.slice){
            const first=blob.slice(0,
            32768),
            last=blob.slice(Math.max(0,
            size-32768),
            size);
            return Promise.all([first&&"function"==typeof first.text?first.text():"",
            last&&"function"==typeof last.text?last.text():""]).then(parts=>parts.join("\n"))
          }
          return Promise.resolve(blob.text())
        };
        navigator.clipboard.write=function(items){
          const stableItems=Array.from(items||[]),
          activatedAtEntry=clickfixUserActivated(),
          pageAtEntry=inspectClickfixPage(),
          inspectBeforeWrite=!activatedAtEntry||!!(pageAtEntry.fakeCaptcha||"Enable pasting"===pageAtEntry.instruction||"Press Win+R"===pageAtEntry.instruction&&pageAtEntry.pasteGuidance),
          readItems=()=>Promise.all(stableItems.slice(0,
          8).map(item=>{
              try{
                const types=Array.from(item&&item.types||[]),
                type=types.find(value=>/^text\/plain$/i.test(String(value||"")))||types.find(value=>/^text\/html$/i.test(String(value||"")));
                if(!type||!item||"function"!=typeof item.getType)return Promise.resolve("");
                return Promise.resolve(item.getType(type)).then(readClipboardBlob).then(value=>String(null==value?"":value),
                ()=>"")
              }
              catch(_){
                return Promise.resolve("")
              }

            })).then(values=>values.join("\n"));
          if(!inspectBeforeWrite){
            const nativeResult=realWriteItems(stableItems);
            Promise.resolve().then(readItems).then(text=>{
              text&&handleSuspiciousClipboard("clipboard",
              text,
              !1)
            },
            ()=>{

            });
            return nativeResult
          }
          return readItems().then(text=>{
            if(text&&handleSuspiciousClipboard("clipboard",
            text,
            !0))throw new DOMException("Blocked by WardenOne command-paste guard",
            "NotAllowedError");
            return realWriteItems(stableItems)
          },
          ()=>realWriteItems(stableItems))
        }

      }
      if(document.execCommand&&document.execCommand.bind(document)){
        const prevExec=document.execCommand;
        document.execCommand=function(cmd,
        ...rest){
          if(/^(copy|cut)$/i.test(cmd)){
            let staged="";
            try{
              const ae=document.activeElement;
              if(ae&&null!=ae.value){
                const value=String(ae.value),
                start=Number(ae.selectionStart),
                end=Number(ae.selectionEnd);
                staged=Number.isFinite(start)&&Number.isFinite(end)&&end>start?value.slice(start,
                end):value
              }
              else staged=String(document.getSelection?document.getSelection():"")||String(ae&&ae.textContent||"")
            }
            catch(_){

            }
            if(handleSuspiciousClipboard("clipboard (execCommand)",
            staged,
            !0))return!1
          }
          return prevExec.call(document,
          cmd,
          ...rest)
        }

      }
      woOn(document,"copy",
      e=>{
        try{
          if(e&&e.isTrusted===!1)return;
          const sel=String(document.getSelection?document.getSelection():"");
          handleSuspiciousClipboard("copied selection",
          sel,
          !1);
          const transfer=e&&e.clipboardData,
          realSet=transfer&&"function"==typeof transfer.setData&&transfer.setData.bind(transfer);
          if(realSet)transfer.setData=function(type,
          value){
            const textType=/^(?:text|text\/plain)$/i.test(String(type||""));
            if(textType&&handleSuspiciousClipboard("clipboard (copy event)",
            String(null==value?"":value),
            !0)){
              try{e.preventDefault()}catch(_){ }
              return
            }
            return realSet(type,
            value)
          }
        }
        catch(_){

        }

      },
      !0);
      const scanPageForClickFix=()=>{
        if(!WO.commandPasteGuard)return!1;
        let warned=!1;
        try{
          refreshClickfixRouteState();
          const found=inspectClickfixPage();
          if(!found.instruction)return!1;
          const safeSignal={
            instruction:found.instruction,
            fakeCaptcha:found.fakeCaptcha,
            pasteGuidance:found.pasteGuidance
          },
          recentClipboard=suspiciousClipboardSeen&&Date.now()-suspiciousClipboardAt<3e4,
          signature=found.instruction+"|"+(found.fakeCaptcha?"captcha":"plain")+"|"+(found.commandSample?"command":"none")+"|"+(recentClipboard?"clipboard":"none");
          if(signature===clickfixLastPageSignature&&(clickfixHighestWarning<2||__woWarn.up("wo-cmd-warn")))return!1;
          clickfixLastPageSignature=signature;
          if(clickfixDocsMayCorrelate(found)&&(recentClipboard||found.commandSample&&clickfixHighRiskPage(found)))warned=!0,
          warnClickfix("correlated",
          safeSignal,
          suspiciousClipboardWhere||"page instructions",
          found.commandSample,
          suspiciousClipboardBlocked);
          else if(!found.lureShaped)return!1;
          else if(found.fakeCaptcha)warned=!0,
          warnClickfix("fakeCaptcha",
          safeSignal,
          "page instructions",
          "",
          !1);
          /* No fake verification beside it, so the steps alone have to be the trick: a paste,
             or a download-and-run command shown with them. Opening a shell to type something
             the page shows you is how every command tutorial reads; on trusted media hosts,
             require a command sample so ordinary video titles do not trigger text-only modals. */
          else if(!found.documentation&&"Paste with Ctrl+V"!==found.instruction&&"Paste into File Explorer"!==found.instruction&&(found.commandSample||!("boolean"==typeof trustedMediaHost&&trustedMediaHost)&&found.pasteStep))warned=!0,
          warnClickfix("instruction",
          safeSignal,
          "page instructions",
          "",
          !1)
        }
        catch(_){

        }
        return warned
      };
      if(WO_TOP){
        /* PERF-03: every text warning needs an instruction match. Gate body.innerText reads on added instruction-shaped
           text; clipboard hooks remain immediate. */
        const clickfixGuard=__woTextScan.add({
          id:"clickfix",
          delay:800,
          done:()=>!WO.commandPasteGuard,
          relevant:text=>{
            const value=normalizeClickfixText(text);
            for(let i=0;
            i<CLICKFIX_INSTRUCTIONS.length;
            i++)if(CLICKFIX_INSTRUCTIONS[i][0].test(value))return CLICKFIX_INSTRUCTIONS[i][1];
            return CLICKFIX_EXPLORER_PASTE.test(value)?"Paste into File Explorer":""
          },
          run:()=>scanPageForClickFix()
        });
        document.body?clickfixGuard.now():woOn(document,"DOMContentLoaded",
        clickfixGuard.now,
        {
          once:!0
        })
      }
      log("command_paste_guard_on",
      {

      })
    }
    catch(e){
      log("command_paste_guard_failed",
      {
        error:String(e)
      })
    }
    if(WO.fakeUpdateDetector&&WO_TOP)try{
      const FU_VENDOR=/(^|\.)(google\.com|chrome\.com|gstatic\.com|microsoft\.com|microsoftedge\.com|windowsupdate\.com|live\.com|mozilla\.org|firefox\.com|getfirefox\.com|apple\.com|adobe\.com|java\.com|oracle\.com|brave\.com|opera\.com|vivaldi\.com|browser-update\.org)$/i,
      fuHere=regDomain(location.hostname),
      FU_LURE=/(your\s+(browser|chrome|edge|firefox|safari|opera|windows|system|flash\s*player)\s+(is\s+)?(severely\s+)?(out\s?-?of\s?-?date|outdated|not\s+up\s?to\s?date)|(browser|chrome|edge|firefox|flash\s*player|windows|java)\s+update\s+(is\s+)?(required|needed|available|recommended)|critical\s+(security\s+|browser\s+)?update\s+(required|needed)|update\s+(your\s+)?(chrome|edge|firefox|browser|windows|flash)\b|your\s+version\s+of\s+(chrome|edge|firefox|windows|flash)\b[^.]{0,40}(out\s?of\s?date|outdated|old)|download\s+the\s+(latest|new)\s+version\s+of\s+(chrome|edge|firefox|flash)|(adobe\s+)?flash\s*player\s+(is\s+)?(out\s?of\s?date|outdated|needs?\s+(an?\s+)?update))/i,
      FU_CTA=/(update\s+(now|chrome|edge|firefox|browser|windows|flash)|download\s+(update|now|the\s+update)|install\s+(update|now)|click\s+(here\s+)?to\s+(update|download)|continue\s+to\s+update)/i,
      FU_INSTALLER='a[href$=".exe" i],a[href$=".msi" i],a[href$=".dmg" i],a[href$=".apk" i],a[href$=".scr" i],a[href$=".pkg" i],a[download][href$=".exe" i],a[download][href$=".msi" i]';
      let fuWarned=!1;
      const warnFakeUpdate=matched=>{
        fuWarned||(fuWarned=!0,
        log("warned_fake_update",
        {
          matched:String(matched||fuHere).slice(0,
          100)
        }))
      },
      fakeUpdateScan=snapshot=>{
        if(!fuWarned&&!FU_VENDOR.test(fuHere)&&!searchResultsHost)try{
          const bodyText=snapshot||bodyTextCapped(2e4);
          if(!bodyText||!FU_LURE.test(bodyText))return!1;
          const inst=document.querySelector(FU_INSTALLER);
          if(inst)return warnFakeUpdate(inst.href||fuHere),
          !0;
          if(!FU_CTA.test(bodyText))return!1;
          const els=document.querySelectorAll("a[href]");
          for(const a of els){
            const label=(a.textContent||"").trim().toLowerCase();
            if(!/\b(update|download|install)\b/.test(label))continue;
            let linkHost="";
            try{
              linkHost=regDomain(new URL(a.getAttribute("href"),
              location.href).hostname)
            }
            catch(_){
              continue
            }
            if(linkHost&&linkHost!==fuHere&&!FU_VENDOR.test(linkHost))return warnFakeUpdate(a.href),
            !0
          }

        }
        catch(_){

        }
        return fuWarned
      },
      fakeUpdateGuard=__woTextScan.add({
        id:"fake-update",
        delay:800,
        done:()=>fuWarned||FU_VENDOR.test(fuHere)||searchResultsHost,
        relevant:text=>{
          const m=FU_LURE.exec(text)||FU_CTA.exec(text);
          return m?m[0].toLowerCase():""
        },
        run:fakeUpdateScan
      });
      document.body?fakeUpdateGuard.now():woOn(document,"DOMContentLoaded",
      fakeUpdateGuard.now,
      {
        once:!0
      });

    }
    catch(e){
      log("fake_update_guard_failed",
      {
        error:String(e)
      })
    }
    /* Warn on password focus for HTTP pages and HTTPS forms posting to HTTP.
       Paste checks alone miss typed credentials. */
    if(WO.insecureLoginGuard!==!1)try{
      const host=String(location.hostname||"").toLowerCase(),
      /* Local devices and intranet names often have no HTTPS alternative; exempt them from this HTTP warning. */
      isLocalNetworkHost=/^(localhost|[^.]+|.*\.local|.*\.internal|.*\.home\.arpa|127(?:\.\d{1,3}){0,3}|0\.0\.0\.0|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|\[?::1\]?)$/i.test(host),
      pageIsInsecure="http:"===location.protocol&&!isLocalNetworkHost,
      formDowngrades=el=>{
        try{
          const form=el&&el.closest?el.closest("form"):null;
          if(!form)return!1;
          const action=form.getAttribute("action")||"";
          if(!action)return!1;
          return"http:"===new URL(action,location.href).protocol&&!isLocalNetworkHost
        }
        catch(_){
          return!1
        }

      };
      let insecureWarned=!1;
      const dismissInsecure=()=>{
        try{
          const old=document.getElementById("wo-insecure-login");
          old&&old.remove()
        }
        catch(_){

        }

      },
      showInsecureSignIn=downgraded=>{
        try{
          if(dismissInsecure(),!document.body&&!document.documentElement)return;
          const wrap=document.createElement("div");
          wrap.id="wo-insecure-login",
          wrap.setAttribute("style",
          "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;box-sizing:border-box!important;max-width:460px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
          const tag=document.createElement("div");
          tag.setAttribute("style",
          "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
          tag.textContent="Your password is at risk",
          wrap.appendChild(tag);
          const title=document.createElement("div");
          title.setAttribute("style",
          "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
          title.textContent=downgraded?"This form sends your password without protection":"This page can't keep your password private",
          wrap.appendChild(title);
          const body=document.createElement("div");
          body.setAttribute("style",
          "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
          body.textContent=downgraded?"The page itself is secure, but its form is not. Someone on the same network could read your password.":"Nothing you type here is protected. Someone on the same network could read your password.",
          wrap.appendChild(body);
          const row=document.createElement("div");
          row.setAttribute("style",
          "display:flex!important;gap:8px!important;flex-wrap:wrap!important;");
          const mkBtn=(text,primary)=>{
            const b=document.createElement("button");
            return b.setAttribute("type",
            "button"),
            b.setAttribute("style",
            "all:initial!important;cursor:pointer!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;padding:12px 16px!important;border-radius:12px!important;"+(primary?"background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;":"background:rgba(122,95,147,.12)!important;color:#4a3a5c!important;")),
            b.textContent=text,
            b
          };
          if(!downgraded){
            const go=mkBtn("Try the secure version",
            !0);
            go.addEventListener("click",
            ()=>{
              try{
                const u=new URL(location.href);
                u.protocol="https:",
                location.replace(u.toString())
              }
              catch(_){

              }

            }),
            row.appendChild(go)
          }
          /* Keep an explicit way through for false positives, including unrecognized local devices and captive portals. */
          const stay=mkBtn("Continue anyway (not recommended)",
          !1);
          stay.addEventListener("click",
          dismissInsecure),
          row.appendChild(stay),
          wrap.appendChild(row);
          const foot=document.createElement("div");
          foot.setAttribute("style",
          "font-size:12.5px!important;color:#6b5183!important;line-height:1.5!important;margin:12px 0 0 0!important;"),
          foot.textContent=downgraded?"If this is your own site, make the form's action start with https://.":"If you continue, use a password you don't use anywhere else.",
          wrap.appendChild(foot),
          (document.body||document.documentElement).appendChild(wrap),
          __woWarn.mark("wo-insecure-login",wrap)
        }
        catch(_){

        }

      };
      woOn(document,"focusin",
      e=>{
        try{
          const el=e&&e.target;
          if(!el||"INPUT"!==el.tagName||"password"!==String(el.type||"").toLowerCase())return;
          if(insecureWarned)return;
          const downgraded=!pageIsInsecure&&formDowngrades(el);
          if(!pageIsInsecure&&!downgraded)return;
          insecureWarned=!0,
          showInsecureSignIn(downgraded),
          log("warned_insecure_login",
          {
            host:location.hostname,
            why:downgraded?"form posts to http":"page served over http"
          })
        }
        catch(_){

        }

      },
      !0)
    }
    catch(e){

    }
    if(WO.pasteProtection)try{
      const regHost=h=>String(h||"").replace(/^www\./,
      "").toLowerCase(),
      here=regHost(location.hostname),
      SECRET_PATTERNS=[/-----BEGIN [A-Z ]*PRIVATE KEY-----/,
      /\bsk-[A-Za-z0-9]{20,}\b/,
      /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
      /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
      /\bAKIA[0-9A-Z]{16}\b/,
      /\bAIza[0-9A-Za-z_\-]{35}\b/,
      /\bya29\.[0-9A-Za-z_\-]+\b/,
      /\beyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\b/,
      /\b(?:[A-Za-z0-9+/]{4}){10,}={0,2}\b/],
      looksLikeSeedPhrase=t=>{
        const words=String(t||"").trim().split(/\s+/);
        return(12===words.length||24===words.length)&&words.every(w=>/^[a-z]{3,8}$/.test(w))
      },
      looksHighEntropy=t=>{
        const s=String(t||"");
        return!(s.length<16||s.length>200||/\s/.test(s))&&[/[a-z]/,
        /[A-Z]/,
        /[0-9]/,
        /[^A-Za-z0-9]/].filter(re=>re.test(s)).length>=3
      },
      looksLikeSecret=(t,
      intoPasswordField)=>{
        if(intoPasswordField)return!0;
        const s=String(t||"");
        return!(!s||!SECRET_PATTERNS.some(re=>re.test(s))&&!looksLikeSeedPhrase(s)&&!looksHighEntropy(s))
      },
      isInsecure="http:"===location.protocol&&!/^(localhost|127\.|0\.0\.0\.0|\[?::1)/.test(location.hostname),
      TRUSTED_CREDENTIAL_DEST=/(^|\.)(google|accounts\.google|gstatic|microsoft|microsoftonline|live|office|office365|apple|icloud|okta|oktapreview|auth0|onelogin|pingidentity|duosecurity|salesforce|github|gitlab|amazoncognito|awsapps|login\.gov|id\.me|clerk|stytch|workos)\.[a-z.]+$/i,
      formGoesForeign=el=>{
        try{
          const form=el&&el.closest?el.closest("form"):null;
          if(!form)return!1;
          const action=form.getAttribute("action")||form.action||"";
          if(!action)return!1;
          const u=new URL(action,
          location.href);
          if(!/^https?:$/.test(u.protocol))return!1;
          const dest=regHost(u.hostname);
          return!TRUSTED_CREDENTIAL_DEST.test(dest)&&dest&&dest!==here&&!dest.endsWith("."+here)&&!here.endsWith("."+dest)
        }
        catch(_){
          return!1
        }

      },
      pageRiskReason=el=>WO.__pageRisk&&WO.__pageRisk.phishing?"This page looks like a fake version of "+(WO.__pageRisk.brand||"a real site"):isInsecure?"This page is not secure (http://), so anything you paste can be read in transit":formGoesForeign(el)?"This form sends what you type to a different website":"";
      let pasteWarned=!1,
      pasteDecision=null,
      pasteDecisionSeq=0,
      pasteDecisionId=0;
      woOn(document,"wo-event",e=>{
        const d=e&&e.detail;
        if(!d||"warning_decision"!==d.type||"bridge"!==d.src||!__woEventTrusted(d,e))return;
        const seq=Number(d.eseq);
        if(!Number.isInteger(seq)||seq<=pasteDecisionSeq||!d.detail||"wo-paste-warn"!==d.detail.id||d.detail.decisionId!==pasteDecisionId)return;
        pasteDecisionSeq=seq;
        const proceed=pasteDecision;
        pasteDecision=null;
        if(proceed)try{proceed()}catch(_){}
      });
      const showPastePanel=(reason,
      onConfirm)=>{
        try{
          pasteDecision=null;
          pasteDecisionId++;
          const old=document.getElementById("wo-paste-warn");
          if(old&&old.remove(),
          !document.body&&!document.documentElement)return;
          const wrap=document.createElement("div");
          wrap.id="wo-paste-warn",
          wrap.setAttribute("style",
          "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;box-sizing:border-box!important;max-width:460px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
          const tag=document.createElement("div");
          tag.setAttribute("style",
          "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
          tag.textContent="Paste stopped",
          wrap.appendChild(tag);
          const title=document.createElement("div");
          title.setAttribute("style",
          "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
          title.textContent="That looks like a password or a secret key",
          wrap.appendChild(title);
          const body=document.createElement("div");
          body.setAttribute("style",
          "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
          body.textContent=reason+". If you did not mean to enter a secret here, do not paste.",
          wrap.appendChild(body);
          const row=document.createElement("div");
          row.setAttribute("style",
          "display:flex!important;gap:8px!important;");
          const cancel=document.createElement("button");
          cancel.setAttribute("style",
          "flex:1!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
          cancel.textContent="Cancel paste",
          cancel.addEventListener("click",
          ()=>{
            pasteDecision=null;
            try{
              wrap.remove()
            }
            catch(_){

            }

          }),
          row.appendChild(cancel);
          const go=document.createElement("div");
          go.setAttribute("style",
          "flex:none!important;color:#7a2020!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
          go.textContent="Use WardenOne's separate warning to paste anyway",
          row.appendChild(go),
          pasteDecision=()=>{
            try{wrap.remove()}catch(_){}
            onConfirm()
          },
          wrap.appendChild(row),
          (document.body||document.documentElement).appendChild(wrap),
          __woWarn.mark("wo-paste-warn",wrap,pasteDecisionId)
        }
        catch(_){

        }

      },
      insertPastedText=(target,
      text)=>{
        try{
          if(!target||!target.isConnected)return;
          if("string"==typeof target.value&&target.setRangeText){
            const s=null!=target.selectionStart?target.selectionStart:target.value.length,
            en=null!=target.selectionEnd?target.selectionEnd:target.value.length;
            target.setRangeText(text,
            s,
            en,
            "end"),
            target.dispatchEvent(new Event("input",
            {
              bubbles:!0
            }))
          }
          else target.isContentEditable&&document.execCommand&&document.execCommand("insertText",
          !1,
          text)
        }
        catch(_){

        }

      },
      safeBrowsingPasteTargets=el=>{
        const targets=[];
        try{
          targets.push(location.href)
        }
        catch(_){

        }
        try{
          const form=el&&el.closest?el.closest("form"):null,
          action=form&&(form.getAttribute("action")||form.action)||"";
          if(action){
            const u=new URL(action,
            location.href);
            "http:"!==u.protocol&&"https:"!==u.protocol||targets.push(u.href)
          }

        }
        catch(_){

        }
        return Array.from(new Set(targets))
      };
      woOn(document,"paste",
      e=>{
        try{
          if(!e.isTrusted)return;
          const el=e.target,
          isPwField=!(!el||"INPUT"!==el.tagName||!/password/i.test(el.type||"")),
          data=e.clipboardData||window.clipboardData,
          text=data?String(data.getData("text")||""):"";
          if(!looksLikeSecret(text,
          isPwField))return;
          const reason=pageRiskReason(el),
          sbTargets=safeBrowsingPasteTargets(el);
          if(!(reason||urlReputationOn()&&sbTargets.length))return;
          e.preventDefault(),
          e.stopPropagation();
          const warnOrInsert=()=>{
            reason?(pasteWarned||log("warned_paste_protection",
            {
              reason:reason.slice(0,
              40)
            }),
            pasteWarned=!0,
            showPastePanel(reason,
            ()=>insertPastedText(el,
            text))):insertPastedText(el,
            text)
          };
          if(urlReputationOn()&&sbTargets.length)return void Promise.all(sbTargets.map(target=>safeBrowsingCheck(target,
          "paste",
          4500))).then(results=>{
            const hit=results.find(r=>r&&r.ok&&r.hit);
            if(hit){
              const matched=hit.url||sbTargets[0];
              return log("blocked_safe_browsing_paste",
              {
                matched:matched,
                provider:urlReputationProvider(hit),
                threats:hit.threats||[],
                why:safeBrowsingThreatText(hit)
              }),
              void showSafeBrowsingPanel("Secret paste blocked",
              hit,
              matched)
            }
            const warning=results.find(r=>r&&r.ok&&r.warning);
            warning&&logReputationWarning(reputationWarningType(warning),
            warning,
            warning.url||sbTargets[0]),
            warnOrInsert()
          }).catch(warnOrInsert);
          warnOrInsert()
        }
        catch(_){

        }

      },
      !0),
      log("paste_protection_on",
      {

      })
    }
    catch(e){
      log("paste_protection_failed",
      {
        error:String(e)
      })
    }
    if(urlReputationOn())try{
      const allowedForms=new WeakSet,
      realSbSubmit=HTMLFormElement.prototype.submit,
      formActionUrl=form=>{
        try{
          const action=form&&(form.getAttribute("action")||form.action)||location.href,
          u=new URL(action||location.href,
          location.href);
          return"http:"===u.protocol||"https:"===u.protocol?u.href:""
        }
        catch(_){
          return""
        }

      },
      formIsSensitive=form=>{
        try{
          if(!form)return!1;
          const action=formActionUrl(form);
          if(!action)return!1;
          const actionUrl=new URL(action),
          samePartyAction=siteKey(actionUrl.hostname)===siteKey(location.hostname);
          if("https:"===actionUrl.protocol&&samePartyAction)return!1;
          if(isFederatedAuthTarget(action))return!1;
          if(form.querySelector('input[type="password"]'))return!0;
          const fields=form.querySelectorAll("input, textarea, select");
          let hasPersonalField=!1;
          for(const f of fields){
            const hay=[f.type,
            f.name,
            f.id,
            f.autocomplete,
            f.placeholder,
            f.getAttribute("aria-label")].map(x=>String(x||"").toLowerCase()).join(" ");
            if(/(card|cc-|credit|cvc|cvv|expiry|exp-|password|passcode|otp|token|secret|seed|private|wallet|ssn|social security)/.test(hay))return!0;
            /(email|e-mail|user(name)?|login|account|phone|tel|address|first.?name|last.?name|full.?name|dob|birth|zip|postcode)/.test(hay)&&(hasPersonalField=!0)
          }
          const method=String(form.getAttribute("method")||form.method||"get").toLowerCase();
          if(!samePartyAction&&(hasPersonalField||"post"===method))return!0

        }
        catch(_){

        }
        return!1
      },
      submitAfterSafeBrowsing=(form,
      naturalSubmit,
      submitter)=>{
        try{
          allowedForms.add(form),
          setTimeout(()=>{
            try{
              allowedForms.delete(form)
            }
            catch(_){

            }

          },
          2500),
          naturalSubmit&&"function"==typeof form.requestSubmit?form.requestSubmit(submitter||void 0):realSbSubmit.call(form)
        }
        catch(_){

        }

      },
      checkFormBeforeSubmit=(form,
      event)=>{
        if(!form||allowedForms.has(form)||!formIsSensitive(form))return!1;
        const targets=Array.from(new Set([location.href,
        formActionUrl(form)].filter(Boolean)));
        return!!targets.length&&(event&&(event.preventDefault(),
        event.stopPropagation()),
        Promise.all(targets.map(target=>safeBrowsingCheck(target,
        "form",
        4500))).then(results=>{
          const hit=results.find(r=>r&&r.ok&&r.hit);
          if(hit){
            const matched=hit.url||targets[0];
            return log("blocked_safe_browsing_form",
            {
              matched:matched,
              provider:urlReputationProvider(hit),
              threats:hit.threats||[],
              why:safeBrowsingThreatText(hit)
            }),
            void showSafeBrowsingPanel("Form submission blocked",
            hit,
            matched)
          }
          const warning=results.find(r=>r&&r.ok&&r.warning);
          warning&&logReputationWarning(reputationWarningType(warning),
          warning,
          warning.url||targets[0]),
          submitAfterSafeBrowsing(form,
          !!event,
          event&&event.submitter)
        }).catch(()=>submitAfterSafeBrowsing(form,
        !!event,
        event&&event.submitter)),
        !0)
      };
      woOn(window,"submit",
      e=>{
        try{
          checkFormBeforeSubmit(e.target,
          e)
        }
        catch(_){

        }

      },
      !0)

    }
    catch(e){
      log("safe_browsing_form_guard_failed",
      {
        error:String(e)
      })
    }
    if(WO.formTrapDetector)try{
      const regHost=h=>String(h||"").replace(/^www\./,
      "").toLowerCase(),
      here=regHost(location.hostname),
      rawIp=h=>/^\d{1,3}(\.\d{1,3}){3}$/.test(h),
      sibling=(a,
      b)=>a===b||a.endsWith("."+b)||b.endsWith("."+a),
      AUTH_PROVIDERS=new Set(["google.com",
      "accounts.google.com",
      "gstatic.com",
      "microsoftonline.com",
      "live.com",
      "microsoft.com",
      "azure.com",
      "azurewebsites.net",
      "apple.com",
      "icloud.com",
      "yahoo.com",
      "okta.com",
      "oktapreview.com",
      "okta-emea.com",
      "auth0.com",
      "onelogin.com",
      "pingidentity.com",
      "duosecurity.com",
      "salesforce.com",
      "github.com",
      "gitlab.com",
      "facebook.com",
      "twitter.com",
      "x.com",
      "amazon.com",
      "amazoncognito.com",
      "awsapps.com",
      "amazonaws.com",
      "login.gov",
      "id.me",
      "clerk.dev",
      "clerk.com",
      "stytch.com",
      "workos.com",
      "firebaseapp.com",
      "googleapis.com"]),
      isAuthProvider=host=>{
        for(const d of AUTH_PROVIDERS)if(host===d||host.endsWith("."+d))return!0;
        return!1
      },
      BRAND_LOGIN={
        google:["google.com",
        "youtube.com",
        "gmail.com",
        "googlemail.com"],
        microsoft:["microsoft.com",
        "live.com",
        "outlook.com",
        "office.com",
        "office365.com",
        "microsoftonline.com"],
        apple:["apple.com",
        "icloud.com",
        "me.com"],
        paypal:["paypal.com",
        "paypal.me"],
        amazon:["amazon.com",
        "amazon.co.uk",
        "amazon.ca",
        "amazon.de"],
        facebook:["facebook.com",
        "fb.com",
        "messenger.com"],
        instagram:["instagram.com"],
        netflix:["netflix.com"],
        microsoft365:["office.com",
        "office365.com"],
        coinbase:["coinbase.com"],
        binance:["binance.com",
        "binance.us"],
        chase:["chase.com",
        "jpmorganchase.com"],
        wellsfargo:["wellsfargo.com"],
        discord:["discord.com",
        "discordapp.com"],
        steam:["steampowered.com",
        "steamcommunity.com"]
      },
      brandClaimMismatch=scope=>{
        try{
          const headings=Array.from(scope.querySelectorAll?scope.querySelectorAll('h1,h2,h3,legend,label,[class*="title" i],[class*="heading" i]'):[]);
          const own=String(scope.textContent||"").slice(0,
          400).trim();
          for(const brand in BRAND_LOGIN){
            const exact=new RegExp("^(?:sign[ -]?in to|log[ -]?in to|welcome to)\\s+"+brand+"(?:\\s+account)?[.!?:]?\\s*$",
            "i"),
            named=new RegExp("^"+brand+"\\s+(?:account\\s+)?(?:sign[ -]?in|log[ -]?in|login)[.!?:]?\\s*$",
            "i");
            if((headings.some(h=>exact.test(String(h.textContent||"").trim())||named.test(String(h.textContent||"").trim()))||exact.test(own)||named.test(own))&&!BRAND_LOGIN[brand].some(d=>sibling(here,
            regHost(d))))return brand.charAt(0).toUpperCase()+brand.slice(1)
          }
        }
        catch(_){

        }
        return""
      },
      GOOGLE_PAGE_TITLE=/^(?:(?:sign|log)[ -]?in\W+(?:to\s+)?)?(?:gmail|google accounts?)$|(?:^|[\s:–—-])(?:google[- ](?:accounts?|konten|konto|аккаунты?|アカウント|계정|账号|帐号|帳戶)|(?:comptes?|cuentas? de|contas? (?:do )?|account) google)$/i,
      GOOGLE_PAGE_PHRASE=/^(?:sign in )?(?:use|with) your google account\b|^(?:sign in )?to continue to (?:gmail|youtube|google [a-z]+)[.!]?$/i,
      googleCopyPressable=el=>{
        try{
          return!!el.closest('a,button,label,summary,[role="button"],[role="link"],[onclick]')||"pointer"===getComputedStyle(el).cursor
        }
        catch(_){
          return!0
        }

      },
      googleCopyShown=el=>{
        try{
          const box=el.getBoundingClientRect(),
          cs=getComputedStyle(el);
          return box.width>4&&box.height>4&&"visible"===cs.visibility&&Number(cs.opacity)>.1
        }
        catch(_){
          return!1
        }

      },
      googleCopyLogo=()=>{
        const mine=el=>googleCopyShown(el)&&!googleCopyPressable(el);
        for(const el of Array.from(document.querySelectorAll('[aria-label="Google" i],img[alt="Google" i],img[alt="Google logo" i],img[src*="googlelogo" i]')).slice(0,
        20))if(mine(el))return!0;
        /* The four brand colors identify an unlabeled logo in any language. */
        for(const svg of Array.from(document.querySelectorAll("svg")).slice(0,
        40)){
          const colors=new Set;
          for(const part of Array.from(svg.querySelectorAll("[fill]")).slice(0,
          12)){
            const m=/^#(?:(4285f4)|(ea4335)|(fbbc0[45])|(34a853))$/i.exec(part.getAttribute("fill")||"");
            m&&colors.add(m[1]?1:m[2]?2:m[3]?3:4)
          }
          if(4===colors.size&&mine(svg))return!0
        }
        return!1
      },
      /* A copied Google page keeps its name, logo and wording outside the form. One sign can be a coincidence, so it takes
         two. A site that offers Google as a button is not claiming that its own password box is Google's. */
      googleCopyClaim=()=>{
        try{
          if(/^(?:localhost|127\.)/.test(here)||BRAND_LOGIN.google.some(d=>sibling(here,
          d))||"function"==typeof wardenOneBrandCountrySite&&wardenOneBrandCountrySite(here,
          "google"))return!1;
          const title=GOOGLE_PAGE_TITLE.test(String(document.title||"").trim());
          let phrase=!1;
          for(const el of Array.from(document.querySelectorAll("h1,h2,h3,p,span,div")).slice(0,
          500)){
            if(el.childElementCount>4)continue;
            const text=String(el.textContent||"").replace(/\s+/g,
            " ").trim();
            if(text.length>170||!/google|gmail|youtube/i.test(text))continue;
            if(/^H[12]$/.test(el.tagName)&&/^(?:sign|log)[ -]?in to (?:your )?google(?: account)?[.!:]?$/i.test(text)&&googleCopyShown(el)&&!googleCopyPressable(el))return!0;
            if(!phrase&&GOOGLE_PAGE_PHRASE.test(text)&&googleCopyShown(el)&&!googleCopyPressable(el))phrase=!0
          }
          if(title&&phrase)return!0;
          if(!title&&!phrase||!googleCopyLogo())return!1;
          return title||!Array.from(document.querySelectorAll('iframe[src*="accounts.google."],.g_id_signin,a,button,[role="button"]')).slice(0,
          200).some(el=>("IFRAME"===el.tagName||/g_id_signin/.test(String(el.getAttribute("class")||""))||/\bwith google\b/i.test(String(el.textContent||"").slice(0,
          80)))&&googleCopyShown(el))
        }
        catch(_){
          return!1
        }

      },
      isOverlay=el=>{
        try{
          let node=el;
          for(let i=0;
          i<4&&node&&node!==document.body;
          i++){
            const cs=getComputedStyle(node);
            if(("fixed"===cs.position||"absolute"===cs.position)&&(parseInt(cs.zIndex,
            10)||0)>=1e3){
              const r=node.getBoundingClientRect(),
              big=r.width>=Math.min(320,
              .5*innerWidth)&&r.height>=Math.min(240,
              .4*innerHeight),
              centered=r.top<.6*innerHeight;
              if(big&&centered)return!0
            }
            node=node.parentElement
          }

        }
        catch(_){

        }
        return!1
      },
      onGrabberList=host=>{
        try{
          return(WO.grabberDomains||[]).some(d=>host===d||host.endsWith("."+d))
        }
        catch(_){
          return!1
        }

      },
      injectedForms=new WeakSet;
      let trapWarned=!1;
      /* Hidden fields are common on real logins. Warn only when invisibility,
         password-manager targeting and unsolicited filling combine without a
         visible login field. */
      const trapTypedFields=new WeakSet,
      credentialTrapHidden=el=>{
        try{
          if("hidden"===String(el.type||"").toLowerCase())return!0;
          const cs=getComputedStyle(el);
          if("none"===cs.display||"hidden"===cs.visibility||0===Number(cs.opacity))return!0;
          const r=el.getBoundingClientRect();
          if(r.width<=2||r.height<=2)return!0;
          /* Parked off the edge: the oldest way to keep a field fillable but unseen.
          A field merely below the fold is not this -- it has a real position and
          scrolls into view, so only the far side of the page counts. */
          if(r.right<=0||r.bottom<=0)return!0;
          return r.left>=(window.innerWidth||0)+1500||r.top>=(window.innerHeight||0)+3000
        }
        catch(_){
          return!1
        }

      },
      /* Chrome marks what it filled, which answers this directly. Where it does not,
      a field holding a value nobody typed into is the same fact the long way round. */
      credentialTrapFilled=el=>{
        for(const sel of[":autofill",":-webkit-autofill"]){
          try{
            if(el.matches&&el.matches(sel))return!0
          }
          catch(_){

          }

        }
        try{
          return!!String(el.value||"")&&!trapTypedFields.has(el)
        }
        catch(_){
          return!1
        }

      },
      credentialTrapBait=el=>{
        try{
          const a=String(el.getAttribute&&el.getAttribute("autocomplete")||"").toLowerCase();
          return/(^|\s)(current-password|new-password|username|email)(\s|$)/.test(a)
        }
        catch(_){
          return!1
        }

      },
      /* Nothing on screen the reader could have filled in. Capped because a page with
      forty password fields is not a login page and the answer will not change. */
      credentialTrapNoVisibleLogin=()=>{
        try{
          const all=document.querySelectorAll('input[type="password"]');
          for(let i=0;i<all.length&&i<40;i++)if(!credentialTrapHidden(all[i]))return!1;
          return!0
        }
        catch(_){
          return!1
        }

      },
      scoreForm=pwField=>{
        const form=pwField.closest&&pwField.closest("form")||pwField.parentElement||pwField;
        const hiddenPassword=credentialTrapHidden(pwField),
        copied=!hiddenPassword&&googleCopyClaim();
        let score=0;
        const reasons=[];
        /* Scored first so that when this is what happened, it is what the reader is
        told -- the panel shows reasons[0], and "there is a password box here you
        cannot see" is a more useful sentence than any of the ones below it. */
        if(hiddenPassword){
          score+=2,
          reasons.push("there is a password box on this page you cannot see");
          const bait=credentialTrapBait(pwField),
          filled=credentialTrapFilled(pwField);
          bait&&(score+=1,
          reasons.push("it is marked so your password manager will fill it in"));
          filled&&(score+=1,
          reasons.push("something already filled it in without you typing anything"));
          /* Only together. Autofill into a hidden field on a page that DOES have a
          visible login is the ordinary case -- the manager filled both. Autofill into
          a hidden field on a page with no login box at all is the trap. */
          filled&&credentialTrapNoVisibleLogin()&&(score+=3,
          reasons.push("and there is no login box on this page you could have used"));
        }
        let actionHost="",
        actionProto="";
        try{
          const f=pwField.closest&&pwField.closest("form"),
          action=f&&(f.getAttribute("action")||f.action)||"";
          if(action){
            const u=new URL(action,
            location.href);
            actionHost=regHost(u.hostname),
            actionProto=u.protocol
          }

        }
        catch(_){

        }
        actionHost&&(rawIp(actionHost)?(score+=5,
        reasons.push("it sends your password to a raw IP address ("+actionHost+")")):onGrabberList(actionHost)?(score+=5,
        reasons.push("it sends your password to a known malicious domain")):sibling(actionHost,
        here)||isAuthProvider(actionHost)||(score+=3,
        reasons.push("it sends your password to a different website ("+actionHost+")")),
        "http:"===actionProto&&"https:"===location.protocol&&(score+=5,
        reasons.push("it sends your password without protection"))),
        WO.__pageRisk&&WO.__pageRisk.phishing&&!copied&&(score+=3,
        reasons.push("this page is a lookalike of "+(WO.__pageRisk.brand||"a real site")));
        const brand=copied?"":brandClaimMismatch(form);
        copied&&(score+=TRAP_THRESHOLD,
        reasons.unshift("it copies Google's sign in page, but this site is not Google"));
        let pathName=String(location.pathname||"");
        try{pathName=decodeURIComponent(pathName)}catch(_){}
        return brand&&(score+=4,
        reasons.push("it claims to be "+brand+", but this site is not "+brand),
        /(?:^|\/)(?:login|verify|account|oauth2?)(?:\/|$|\.(?:php|html?|aspx?)(?:\/|$))/i.test(pathName)&&(score+=1,
        reasons.push("the page address asks for a sign in or account verification"))),
        isOverlay(form)&&(score+=2,
        reasons.push("the login box floats on top of the page")),
        /* Hidden fields often arrive during normal sign-in hydration. */
        !hiddenPassword&&injectedForms.has(pwField)&&(score+=2,
        reasons.push("the login box was inserted by a script after the page loaded")),
        {
          score:score,
          reasons:reasons
        }

      },
      showTrapPanel=reasons=>{
        try{
          if(__woWarn.up("wo-formtrap-warn"))return;
          if(!document.body&&!document.documentElement)return;
          const wrap=document.createElement("div");
          wrap.id="wo-formtrap-warn",
          wrap.setAttribute("style",
          "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;box-sizing:border-box!important;max-width:460px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
          const tag=document.createElement("div");
          tag.setAttribute("style",
          "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
          tag.textContent="Check before you sign in",
          wrap.appendChild(tag);
          const title=document.createElement("div");
          title.setAttribute("style",
          "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
          title.textContent="This sign in box may be fake",
          wrap.appendChild(title);
          const body=document.createElement("div");
          body.setAttribute("style",
          "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
          body.textContent="Here is what looks wrong:",
          wrap.appendChild(body);
          const ul=document.createElement("div");
          ul.setAttribute("style",
          "font-size:13.5px!important;color:#3d2a52!important;line-height:1.5!important;background:#f1e7f8!important;border-radius:10px!important;padding:10px 12px!important;margin:0 0 14px 0!important;"),
          reasons.slice(0,
          4).forEach(r=>{
            const li=document.createElement("div");
            li.setAttribute("style",
            "margin:3px 0!important;"),
            li.textContent=String(r).charAt(0).toUpperCase()+String(r).slice(1)+".",
            ul.appendChild(li)
          }),
          wrap.appendChild(ul);
          const btn=document.createElement("button");
          btn.setAttribute("style",
          "width:100%!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
          btn.textContent="Got it, I'll be careful",
          btn.addEventListener("click",
          ()=>{
            try{
              wrap.remove()
            }
            catch(_){

            }

          }),
          wrap.appendChild(btn),
          (document.body||document.documentElement).appendChild(wrap),
          __woWarn.mark("wo-formtrap-warn",wrap),
          /* One warning at a time: this card says more than the address bar notice. */
          __woPhishBar&&__woPhishBar.remove()
        }
        catch(_){

        }

      },
      TRAP_THRESHOLD=5,
      passwordUiRoots=new WeakSet,
      broadPasswordFields=new Set,
      broadPasswordFilled=new WeakMap,
      passwordUiRootFor=pw=>{
        try{
          return pw&&pw.closest&&pw.closest("form")||pw&&pw.parentElement||pw
        }
        catch(_){
          return null
        }

      },
      notePasswordUi=pw=>{
        try{
          const root=passwordUiRootFor(pw);
          if(!root)return;
          if(root===document.body||root===document.documentElement)return broadPasswordFields.add(pw),
          void broadPasswordFilled.set(pw,
          credentialTrapFilled(pw));
          passwordUiRoots.add(root)
        }
        catch(_){

        }

      },
      pruneBroadPasswordFields=()=>{
        for(const pw of Array.from(broadPasswordFields)){
          const root=passwordUiRootFor(pw);
          if(!pw||!1===pw.isConnected||"password"!==String(pw.type||"").toLowerCase()||root!==document.body&&root!==document.documentElement)broadPasswordFields.delete(pw),
          broadPasswordFilled.delete(pw)
        }

      },
      trapMutationHasLoginText=muts=>{
        for(let i=0;i<muts.length;i++){
          const mu=muts[i],
          lists=[mu.addedNodes||[],
          mu.removedNodes||[],
          mu.target&&mu.target.childNodes||[]];
          let text="";
          for(let l=0;l<lists.length&&text.length<1e3;l++)for(let n=0;n<lists[l].length&&text.length<1e3;n++)if(3===lists[l][n].nodeType)text+=" "+String(lists[l][n].nodeValue||"").slice(0,
          1e3-text.length);
          if(/\b(?:sign[ -]?in|log[ -]?in|login|continue to|account|welcome to)\b/i.test(text))return!0
        }
        return!1
      },
      trapTextTouchesPasswordUi=muts=>{
        for(let i=0;i<muts.length;i++){
          const mu=muts[i],
          target=mu.target;
          let scope=target;
          for(;scope;scope=scope.parentElement){
            if(passwordUiRoots.has(scope)){
              try{
                if(scope.matches&&scope.matches('input[type="password"]')||scope.querySelector&&scope.querySelector('input[type="password"]'))return!0
              }
              catch(_){

              }
              passwordUiRoots.delete(scope)
            }
            if(scope===document.body||scope===document.documentElement)break
          }

        }
        pruneBroadPasswordFields();
        for(const pw of broadPasswordFields){
          const filled=credentialTrapFilled(pw),
          previous=broadPasswordFilled.get(pw);
          broadPasswordFilled.set(pw,
          filled);
          if(filled!==previous)return!0
        }
        return!!broadPasswordFields.size&&trapMutationHasLoginText(muts)
      },
      scanForms=()=>{
        /* The full phishing block already covers this page. */
        if(!trapWarned&&!(WO.blockHighConfidencePhishing&&WO.__pageRisk&&WO.__pageRisk.phishing&&"high"===WO.__pageRisk.confidence))try{
          pruneBroadPasswordFields();
          const pwFields=document.querySelectorAll('input[type="password"]');
          for(const pw of pwFields){
            notePasswordUi(pw),
            initialPw.has(pw)||injectedForms.add(pw);
            const{
              score:score,
              reasons:reasons
            }
            =scoreForm(pw);
            if(score>=TRAP_THRESHOLD&&reasons.length){
              trapWarned=!0;
              try{
                const f=pw.closest("form")||pw.parentElement;
                f&&(f.style.outline="2px solid #c0392b",
                f.style.outlineOffset="2px")
              }
              catch(_){

              }
              log("warned_form_trap",
              {
                score:score,
                why:reasons[0].slice(0,
                60)
              }),
              showTrapPanel(reasons);
              break
            }

          }

        }
        catch(_){

        }

      },
      initialPw=new Set(document.querySelectorAll('input[type="password"]'));
      initialPw.forEach(notePasswordUi);
      /* Count only trusted key/beforeinput events as text entry; synthetic key events prove no user presence.
         beforeinput also covers paste and dictation. */
      for(const ev of["keydown","beforeinput"])woOn(document,
      ev,
      e=>{
        try{
          e&&!1!==e.isTrusted&&e.target&&trapTypedFields.add(e.target)
        }
        catch(_){

        }

      },
      {
        capture:!0,
        passive:!0
      });
      document.body?scanForms():woOn(document,"DOMContentLoaded",
      scanForms,
      {
        once:!0
      });
      try{
        let pending=!1;
        woObserve((muts,added,roots,structural)=>{
          if(!trapWarned){
            /* Pure text churn cannot create a form or password field. Preserve
               the meaningful text-only case: instructions being inserted into
               a form, or a local form-less credential UI, that already contains
               a password input. Element removals remain structural because they
               can expose a hidden credential trap by removing the visible field. */
            if(!structural&&!trapTextTouchesPasswordUi(muts))return;
            const notePw=pw=>{
              notePasswordUi(pw),
              initialPw.has(pw)||injectedForms.add(pw)
            };
            for(let i=0;
            i<added.length;
            i++){
              const node=added[i];
              node.matches&&node.matches('input[type="password"]')&&notePw(node)
            }
            for(let i=0;
            i<roots.length;
            i++)roots[i].querySelectorAll('input[type="password"]').forEach(notePw);
            pending||(pending=!0,
            setTimeout(()=>{
              pending=!1,
              scanForms()
            },
            700))
          }

        })
      }
      catch(_){

      }
      log("form_trap_detector_on",
      {

      })
    }
    catch(e){
      log("form_trap_detector_failed",
      {
        error:String(e)
      })
    }
    const youtubeAdUiPaused=()=>trustedMediaHost&&WO.__youtubeCompatibilityMode&&(!__woConfigStore.__configReady||WO.scriptletEngine===!1);
    /* CNN stitches its prerolls into the stream on its own servers. Its playback API also gives the player a plain copy
       of the same video as a fallback, which the player only reaches after the ad stream fails five times, about 12 seconds
       in. Handing it that copy first starts the video at once, with no ads and no ad beacons. The player reads
       fallback.ssaiInfo without checking for fallback, so the fallback entry itself stays. */
    if(WO.adShield&&WO_TOP&&/(^|\.)cnn\.com$/i.test(location.hostname)&&window.fetch)try{
      const CNN_PLAYBACK_RE=/^https:\/\/[a-z0-9.-]+\.api\.bolt\.cnn\.com\/[^?#]*\/playback\/v\d+\/playbackInfo(?:[?#]|$)/i,
      cnnUseFallback=info=>{
        const fb=info&&info.fallback;
        if(!info||!info.manifest||"ssai"!==info.manifest.type||!fb||!fb.manifest||"string"!=typeof fb.manifest.url||"ssai"===fb.manifest.type)return null;
        const out=Object.assign({},info,{manifest:fb.manifest});
        for(const key of["videos","cdn","drm","capabilities"])void 0!==fb[key]&&(out[key]=fb[key]);
        void 0!==fb.ssaiInfo?out.ssaiInfo=fb.ssaiInfo:delete out.ssaiInfo;
        return out
      },
      cnnRealFetch=window.fetch;
      let cnnSwaps=0;
      window.fetch=function(input,
      init){
        const pending=cnnRealFetch.apply(this,
        arguments);
        let url="";
        try{
          url="string"==typeof input?input:input&&input.url||String(input||"")
        }
        catch(_){

        }
        if(!CNN_PLAYBACK_RE.test(url))return pending;
        return pending.then(res=>{
          if(!res||!res.ok)return res;
          return res.clone().json().then(info=>{
            const swapped=cnnUseFallback(info);
            if(!swapped)return res;
            const headers=new Headers(res.headers);
            headers.delete("content-length"),
            headers.delete("content-encoding");
            const out=new Response(JSON.stringify(swapped),
            {
              status:res.status,
              statusText:res.statusText,
              headers:headers
            });
            try{
              Object.defineProperty(out,
              "url",
              {
                value:res.url
              })
            }
            catch(_){

            }
            ++cnnSwaps<=5&&log("adshield_plain_stream",
            {
              host:"cnn.com",
              why:"Started the video's plain copy instead of the one with ads stitched in"
            });
            return out
          },
          ()=>res)
        })
      }
    }
    catch(_){

    }
    if(WO.adShield)try{
      function userCosmeticCss(selectors){
        if(!Array.isArray(selectors)||!selectors.length)return"";
        const bad="{}<;@".split(""),
        sheet=new CSSStyleSheet(),
        accepted=new Set;
        for(const sel of selectors.slice(0,5000)){
          if("string"!=typeof sel||!sel.length||sel.length>=400||bad.some(c=>sel.indexOf(c)>=0))continue;
          try{
            /* A malformed selector must not invalidate neighbors. Require the hide
               declaration to survive CSS recovery before serializing the selector. */
            sheet.insertRule(sel+"{display:none!important;}",0);
            const rule=sheet.cssRules[0],
            canonical=rule.style&&rule.style.length===1
            &&rule.style.getPropertyValue("display")==="none"
            &&rule.style.getPropertyPriority("display")==="important"?rule.selectorText:"";
            sheet.deleteRule(0);
            canonical&&accepted.add(canonical)
          }
          catch(_){}
        }
        return accepted.size?Array.from(accepted).join(",")+"{display:none!important;}":""
      }
      const host=location.hostname,
      googleSearchResults=isGoogleSearchResults(),
      allowGoogleSearchCosmetics=()=>!googleSearchResults,
      adShieldVideoPlatform=/(^|\.)youtube(-nocookie)?\.com$/i.test(host)||/(^|\.)twitch\.tv$/i.test(host),
      SAFE_VIDEO_AD_SELECTORS=["#player-ads",
      "#masthead-ad",
      "ytd-promoted-sparkles-web-renderer",
      "ytd-display-ad-renderer",
      "ytd-ad-slot-renderer",
      ".ytd-ad-slot-renderer",
      "ytd-in-feed-ad-layout-renderer",
      "ytd-promoted-video-renderer",
      "ytd-compact-promoted-video-renderer"];
      let styleEl=null,
      siteSelectors=[],
      playerSafeQueued=!1;
      const CHUNK=120,
      /* On player pages, site rules must leave the largest player and player shells visible.
         Measure the players only after a rule matches outside a player shell. */
      playerSafeSelectors=list=>{
        if(!Array.isArray(list)||!list.length)return[];
        let largest=null,
        measured=!1;
        const largestPlayer=()=>{
          if(measured)return largest;
          measured=!0;
          let best=0;
          try{
            for(const el of document.querySelectorAll(PLAYER_PAGE_SELECTOR)){
              const r=el.getBoundingClientRect(),
              area=r.width*r.height;
              area>best&&(best=area,
              largest=el)
            }
          }
          catch(_){

          }
          return largest
        };
        const safeSelector=sel=>{
          try{
            for(const el of document.querySelectorAll(sel)){
              if(el.closest(PLAYER_SHELL_SELECTOR))return!1;
              const main=largestPlayer();
              if(main&&(el.contains(main)||main.contains(el)))return!1
            }
            return!0
          }
          catch(_){
            return!1
          }

        };
        const selectors=list.slice(0,600),
        safe=[],
        /* Only combine complete class and ID selectors. Complex syntax is checked separately. */
        simple=/^[.#][a-z_][a-z0-9_-]*$/i;
        for(let i=0;i<selectors.length;i+=32){
          const batch=selectors.slice(i,i+32),
          simpleSelectors=batch.filter(sel=>typeof sel==="string"&&simple.test(sel)),
          verified=simpleSelectors.length>1&&safeSelector(simpleSelectors.join(","))?new Set(simpleSelectors):null;
          for(const sel of batch)if(verified?.has(sel)||safeSelector(sel))safe.push(sel)
        }
        return safe
      },
      applyPlayerSafe=()=>{
        const safe=playerSafeSelectors(siteSelectors);
        safe.length?injectCss(safe):styleEl&&(styleEl.textContent="")
      },
      /* Coalesce DOM changes so player geometry is checked at most once per frame. */
      schedulePlayerSafe=()=>{
        if(playerSafeQueued)return;
        playerSafeQueued=!0;
        const run=()=>{
          playerSafeQueued=!1;
          try{
            if(WO.enabled!==!1&&WO.adShield!==!1)applyPlayerSafe()
          }
          catch(_){

          }

        };
        /* Clear generic hides before the player paints. Measuring it can wait until the parser is done. */
        if(document.readyState==="loading"){
          if(styleEl)styleEl.textContent="";
          __woAfterParse(()=>__woOnFrame(run));
          return
        }
        __woOnFrame(run)
      },
      injectCss=selectors=>{
        if(!selectors||!selectors.length)return;
        const list=Array.from(new Set(selectors)).slice(0,
        2e4),
        css=[];
        for(let i=0;
        i<list.length;
        i+=CHUNK){
          const group=list.slice(i,
          i+CHUNK).join(",");
          css.push(group+"{display:none!important;}")
        }
        const text=css.join("\n");
        return(()=>{
          try{
            styleEl||(styleEl=document.createElement("style"),
            styleEl.id="rg-adshield-style",
            styleEl.setAttribute("type",
            "text/css")),
            styleEl.textContent!==text&&(styleEl.textContent=text),
            styleEl.isConnected||(document.head||document.documentElement).appendChild(styleEl)
          }
          catch(_){

          }

        })(),
        list
      },
      /* A data-ad-slot or data-ad-client attribute is only a hint: sites also put it on their own sections
         (nba.com marks every homepage block data-ad-slot="false"). Those hold headlines and links; ad leftovers do not. */
      adSlotAttributeOnly=el=>{
        try{return!__woNativeMatches.call(el,'ins.adsbygoogle, iframe')}catch(_){return!1}
      },
      adSlotHoldsPage=el=>{
        try{
          const said=String(el.getAttribute("data-ad-slot")||el.getAttribute("data-ad-client")||"").trim().toLowerCase();
          if(/^(?:false|0|no|none|off|null)$/.test(said))return!0;
          if(el.querySelector("h1,h2,h3,h4,article,main,nav"))return!0;
          if(el.querySelectorAll("a[href]").length>2)return!0;
          return String(el.textContent||"").replace(/\s+/g," ").trim().length>200
        }
        catch(_){return!0}
      },
      /* Vogue and its sister sites hold space in .ad-container around an empty .ad__slot. */
      EMPTY_AD_HOLDERS={rules:".ad-slot:empty,.native-ad:empty,[data-ad-placement]:empty,.ad-container:has(.ad__slot:empty):not(:has(iframe,img,video,.ad__slot:not(:empty)))",sheet:null},
      collapseLeftovers=root=>{
        try{
          if(!allowGoogleSearchCosmetics()||youtubeAdUiPaused())return;
          const selector=adShieldVideoPlatform?SAFE_VIDEO_AD_SELECTORS.join(","):'ins.adsbygoogle, iframe[id^="google_ads"], iframe[src*="doubleclick"], iframe[src*="googlesyndication"], [data-ad-slot], [data-ad-client]';
          (root||document).querySelectorAll(selector).forEach(el=>{
            try{
              if(!adShieldVideoPlatform&&adSlotAttributeOnly(el)&&adSlotHoldsPage(el))return;
              el.style.setProperty("display",
              "none",
              "important")
            }
            catch(_){

            }

          });
          /* Reserved ad holders (Yahoo's Taboola slots, ESPN's banner) keep their height when nothing fills them.
             :empty spares any holder with content, and a sheet survives frameworks that rewrite the style attribute. */
          if(!adShieldVideoPlatform){
            if(!EMPTY_AD_HOLDERS.sheet){
              EMPTY_AD_HOLDERS.sheet=document.createElement("style");
              EMPTY_AD_HOLDERS.sheet.textContent=EMPTY_AD_HOLDERS.rules+"{display:none!important}"
            }
            EMPTY_AD_HOLDERS.sheet.isConnected||(document.head||document.documentElement).appendChild(EMPTY_AD_HOLDERS.sheet)
          }
        }
        catch(_){

        }

      },
      PROC_BUDGET=400;
      let procRules=[];
      const SCRIPTLET_RAN=new Set,
      scriptletRuntimeOn=()=>!!(WO.enabled&&WO.adShield&&WO.scriptletEngine),
      scriptletPlayerPage=force=>playerPageDetected(force),
      adBatchAddsPlayer=(added,
      roots)=>{
        try{
          let rootScanFailed=!1;
          for(let i=0;i<roots.length;i++){
            const root=roots[i];
            try{
              if(__woNativeMatches.call(root,PLAYER_PAGE_SELECTOR)
                ||__woFirstElementChild(root)&&__woNativeQuerySelector.call(root,PLAYER_PAGE_SELECTOR))return!0
            }
            catch(_){
              rootScanFailed=!0;
              break
            }
          }
          /* Removed nodes and failed root scans need the node-level fallback. */
          for(let i=0;i<added.length;i++)if((rootScanFailed||!added[i].isConnected)&&__woNativeMatches.call(added[i],PLAYER_PAGE_SELECTOR))return!0
        }
        catch(_){

        }
        return!1
      },
      pageMutationScriptletRuntimeOn=()=>scriptletRuntimeOn()&&!scriptletPlayerPage(),
      networkScriptletRuntimeOn=()=>pageMutationScriptletRuntimeOn(),
      scSearchToRe=s=>{
        if(""===(s=null==s?"":String(s))||"*"===s)return/.?/;
        if(s.length>1&&"/"===s[0]&&s.lastIndexOf("/")>0){
          const i=s.lastIndexOf("/");
          try{
            return new RegExp(s.slice(1,
            i),
            s.slice(i+1))
          }
          catch(_){

          }

        }
        return new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g,
        "\\$&"))
      },
      scPropsToRe=arg=>{
        if(!(arg=null==arg?"":String(arg).trim())||"*"===arg)return/.?/;
        const m=/(?:^|\s)url:(\S+)/.exec(arg);
        return scSearchToRe(m?m[1]:arg.split(/\s+/)[0])
      },
      scToken=v=>{
        switch(v){
          case void 0:case"":case"''":case'""':return"";
          case"true":return!0;
          case"false":return!1;
          case"null":return null;
          case"undefined":return;
          case"noopFunc":return function(){

          };
          case"trueFunc":return function(){
            return!0
          };
          case"falseFunc":return function(){
            return!1
          };
          case"emptyArr":case"emptyArray":case"[]":return[];
          case"emptyObj":case"{}":return{

          };
          case"noopCallbackFunc":return function(){
            return function(){

            }
          };
          case"throwFunc":return function(){
            throw new Error
          };
          case"noopPromiseResolve":return function(){
            return Promise.resolve("function"==typeof Response?new Response("{}"):void 0)
          };
          case"noopPromiseReject":return function(){
            return Promise.reject()
          };
          case"yes":case"no":return v

        }
        /* A word the engine does not know skips the rule. Setting it as text turned navigator.getBattery into the
           string "noopPromiseResolve" on every site, and nfl.com crashed calling it. */
        return/^-?\d+(?:\.\d+)?$/.test(v)?Number(v):scSkip
      },
      scSkip={

      },
      scResolveParent=(parts,
      create)=>{
        let obj=window;
        for(let i=0;
        i<parts.length-1;
        i++){
          let next;
          try{
            next=obj[parts[i]]
          }
          catch(_){
            return null
          }
          if(null==next){
            if(!create)return null;
            try{
              next=obj[parts[i]]={

              }

            }
            catch(_){
              return null
            }

          }
          if("object"!=typeof next&&"function"!=typeof next)return null;
          obj=next
        }
        return obj
      },
      scSetConstant=(path,
      val)=>{
        const parts=String(path).split("."),
        parent=scResolveParent(parts,
        !0);
        if(!parent)return;
        const leaf=parts[parts.length-1];
        let real;
        try{
          real=parent[leaf]
        }
        catch(_){

        }
        try{
          Object.defineProperty(parent,
          leaf,
          {
            get:()=>pageMutationScriptletRuntimeOn()?val:real,
            set:v=>{
              pageMutationScriptletRuntimeOn()||(real=v)
            },
            configurable:!1
          })
        }
        catch(_){
        }

      },
      scAbort=(path,
      write)=>{
        const parts=String(path).split("."),
        parent=scResolveParent(parts,
        !1);
        if(!parent)return;
        const leaf=parts[parts.length-1];
        let real;
        try{
          real=parent[leaf]
        }
        catch(_){

        }
        const boom=()=>{
          if(pageMutationScriptletRuntimeOn())throw new ReferenceError("WardenOne:"+path)
        };
        try{
          Object.defineProperty(parent,
          leaf,
          write?{
            get:()=>real,
            set:v=>{
              if(pageMutationScriptletRuntimeOn())boom();
              else real=v
            },
            configurable:!1
          }
          :{
            get:()=>{
              if(pageMutationScriptletRuntimeOn())boom();
              return real
            },
            set:v=>{
              real=v
            },
            configurable:!1
          })
        }
        catch(_){

        }

      },
      scAbortCurrentScript=(path,
      search)=>{
        const re=search?scSearchToRe(search):null,
        parts=String(path).split("."),
        parent=scResolveParent(parts,
        !1);
        if(!parent)return;
        const leaf=parts[parts.length-1];
        let real;
        try{
          real=parent[leaf]
        }
        catch(_){

        }
        try{
          Object.defineProperty(parent,
          leaf,
          {
            configurable:!1,
            get(){
              try{
                const cs=document.currentScript,
                txt=cs&&cs.textContent||"";
                if(pageMutationScriptletRuntimeOn()&&(!re||re.test(txt)))throw new ReferenceError("WardenOne:acs:"+path)
              }
              catch(e){
                if(e instanceof ReferenceError)throw e
              }
              return real
            },
            set(v){
              real=v
            }

          })
        }
        catch(_){

        }

      },
      scTimerDefuser=(which,
      search,
      delay)=>{
        const real=window[which];
        if("function"!=typeof real)return;
        const re=scSearchToRe(search),
        wantDelay=null!=delay&&""!==delay?Number(delay):null;
        window[which]=function(fn,
        t){
          try{
            const s="function"==typeof fn?fn.toString():String(fn);
            if(pageMutationScriptletRuntimeOn()&&(null==wantDelay||Number(t)===wantDelay)&&re.test(s))return 0
          }
          catch(_){

          }
          return real.apply(this,
          arguments)
        }

      },
      scNoFetchIf=arg=>{
        if(scriptletPlayerPage())return;
        const realFetch=window.fetch;
        if("function"!=typeof realFetch)return;
        const re=scPropsToRe(arg);
        window.fetch=function(input,
        init){
          try{
            const url="string"==typeof input?input:input&&input.url||"";
            if(networkScriptletRuntimeOn()&&re.test(String(url)))return Promise.resolve(new Response("",
            {
              status:200,
              statusText:"OK"
            }))
          }
          catch(_){

          }
          return realFetch.apply(this,
          arguments)
        }

      },
      scNoXhrIf=arg=>{
        if(scriptletPlayerPage())return;
        const Real=window.XMLHttpRequest;
        if("function"!=typeof Real||!Real.prototype)return;
        const re=scPropsToRe(arg),
        realOpen=Real.prototype.open,
        realSend=Real.prototype.send;
        Real.prototype.open=function(method,
        url){
          try{
            this.__woBlock=networkScriptletRuntimeOn()&&re.test(String(url))
          }
          catch(_){

          }
          return realOpen.apply(this,
          arguments)
        },
        Real.prototype.send=function(){
          if(!networkScriptletRuntimeOn()||!this.__woBlock)return realSend.apply(this,
          arguments);
          try{
            const xhr=this;
            Object.defineProperty(xhr,
            "readyState",
            {
              configurable:!0,
              get:()=>4
            }),
            Object.defineProperty(xhr,
            "status",
            {
              configurable:!0,
              get:()=>200
            }),
            Object.defineProperty(xhr,
            "responseText",
            {
              configurable:!0,
              get:()=>""
            }),
            Object.defineProperty(xhr,
            "response",
            {
              configurable:!0,
              get:()=>""
            }),
            setTimeout(()=>{
              try{
                "function"==typeof xhr.onreadystatechange&&xhr.onreadystatechange()
              }
              catch(_){

              }
              try{
                "function"==typeof xhr.onload&&xhr.onload()
              }
              catch(_){

              }

            },
            0)
          }
          catch(_){

          }

        }

      },
      scAeld=(type,
      search)=>{
        const proto=window.EventTarget&&EventTarget.prototype;
        if(!proto||!proto.addEventListener)return;
        const real=proto.addEventListener,
        typeRe=scSearchToRe(type),
        fnRe=scSearchToRe(search);
        proto.addEventListener=function(t,
        fn){
          try{
            const fs="function"==typeof fn?fn.toString():fn&&fn.handleEvent?fn.handleEvent.toString():String(fn);
            if(pageMutationScriptletRuntimeOn()&&typeRe.test(String(t))&&fnRe.test(fs))return
          }
          catch(_){

          }
          return real.apply(this,
          arguments)
        }

      },
      scNoWindowOpen=arg=>{
        const registry=window.__wardenOnePopupMatchers;
        if(!registry||"function"!=typeof registry.register)return;
        const re=scPropsToRe(arg),
        raw=String(arg||"");
        let hash=2166136261;
        for(let i=0;
        i<raw.length&&i<256;
        i++)hash=Math.imul(hash^raw.charCodeAt(i),
        16777619)>>>0;
        try{
          registry.register("scriptlet:no-window-open-if:"+hash.toString(36),
          url=>{
            /* The all-frame redirect guard owns player popup protection; a
               list matcher here can make the page abort its own playback. */
            if(!pageMutationScriptletRuntimeOn())return!1;
            try{
              re.lastIndex=0;
              const matched=re.test(String(url||""));
              re.lastIndex=0;
              return matched
            }
            catch(_){
              return!1
            }

          })
        }
        catch(_){

        }

      },
      scSweepers=[];
      let scSweepObs=null,
      scSweepPending=!1;
      const scRunSweepers=()=>{
        if(!pageMutationScriptletRuntimeOn())return;
        for(const f of scSweepers)try{
          f()
        }
        catch(_){

        }

      },
      scAddSweeper=fn=>{
        if(scSweepers.push(fn),
        !scSweepObs)try{
          let scSweepDeferred=!1;
          const scKick=()=>{
            scSweepPending||(scSweepPending=!0,
            setTimeout(()=>{
              scSweepPending=!1;
              if(document.hidden){scSweepDeferred=!0;return}
              scRunSweepers()
            },
            200))
          };
          __woOn(document,"visibilitychange",()=>{
            if(!document.hidden&&scSweepDeferred){
              scSweepDeferred=!1;
              scKick()
            }
          },!0);
          scSweepObs=__woObserver(()=>{
            if(document.hidden){scSweepDeferred=!0;return}
            scKick()
          }),
          scSweepObs.observe(document.documentElement,
          {
            childList:!0,
            subtree:!0,
            attributes:!0
          })
        }
        catch(_){

        }
        try{
          fn()
        }
        catch(_){

        }

      },
      scWalkBudget={
        n:0
      },
      scWalkJson=(obj,
      parts,
      i,
      del)=>{
        if(null==obj||"object"!=typeof obj)return!1;
        if(--scWalkBudget.n<0)return!1;
        const key=parts[i],
        last=i===parts.length-1,
        keys="*"===key||"[]"===key?Object.keys(obj):[key];
        let found=!1;
        for(const k of keys)k in obj&&(last?(del&&delete obj[k],
        found=!0):scWalkJson(obj[k],
        parts,
        i+1,
        del)&&(found=!0));
        return found
      },
      scJsonPruneRules=[],
      scJsonPruneApply=obj=>{
        if(!pageMutationScriptletRuntimeOn())return obj;
        try{
          /* One budget for the whole parse, not one per rule. Previously each nested wrapper
             reset it, so four filters were allowed four times the walking on a single object.
             Rules share the budget now, which bounds the work a page can be charged. */
          scWalkBudget.n=2e4;
          for(const rule of scJsonPruneRules){
            if(rule.req.length&&!rule.req.every(p=>scWalkJson(obj,
            p.split("."),
            0,
            !1)))continue;
            rule.rem.forEach(p=>scWalkJson(obj,
            p.split("."),
            0,
            !0))
          }
        }
        catch(_){

        }
        return obj
      },
      scJsonPrune=(remove,
      required)=>{
        const rem=String(remove||"").split(/\s+/).filter(Boolean),
        req=String(required||"").split(/\s+/).filter(Boolean);
        if(!rem.length)return;
        if(adShieldVideoPlatform)return;
        scJsonPruneRules.push({
          rem:rem,
          req:req
        });
        /* Install one JSON.parse wrapper and append prune rules to its list. Multiple filters for one host
           must not stack wrappers or multiply parsing cost. */
        if(scJsonPruneRules.length>1)return;
        const realParse=JSON.parse;
        JSON.parse=function(){
          return scJsonPruneApply(realParse.apply(this,
          arguments))
        };
        try{
          const realJson=Response.prototype.json;
          Response.prototype.json=function(){
            return realJson.apply(this,
            arguments).then(scJsonPruneApply)
          }

        }
        catch(_){

        }

      },
      scNoWebRtc=()=>{
        const stub=function(){
          return{
            close(){

            },
            createDataChannel:()=>({

            }),
            createOffer:()=>Promise.reject(),
            createAnswer:()=>Promise.reject(),
            setLocalDescription(){

            },
            setRemoteDescription(){

            },
            addEventListener(){

            },
            addIceCandidate(){

            }

          }

        };
        ["RTCPeerConnection",
        "webkitRTCPeerConnection",
        "mozRTCPeerConnection"].forEach(n=>{
          try{
            const real=window[n];
            if("function"!=typeof real||real.__wardenOneScriptletRtc)return;
            const guarded=function(){
              if(pageMutationScriptletRuntimeOn())return stub();
              return Reflect.construct(real,
              Array.from(arguments),
              new.target||real)
            };
            guarded.prototype=real.prototype;
            try{
              Object.setPrototypeOf(guarded,
              real)
            }
            catch(_){

            }
            try{
              Object.defineProperty(guarded,
              "__wardenOneScriptletRtc",
              {
                value:!0
              })
            }
            catch(_){

            }
            window[n]=guarded
          }
          catch(_){

          }

        })
      },
      scMutatorBlocks={
        count:0
      },
      scNoop=function(){

      },
      scDefineValue=(path,value)=>{
        const parts=String(path||"").split("."),parent=scResolveParent(parts,!0);
        if(!parent)return;
        try{
          Object.defineProperty(parent,parts[parts.length-1],{configurable:!1,get:()=>value,set:scNoop})
        }
        catch(_){
          try{
            parent[parts[parts.length-1]]=value
          }
          catch(_e){

          }

        }

      },
      /* uBlock empties the text of a matching node rather than preventing the script from running;
         a MutationObserver cannot pre-empt synchronous parser execution. The win is against the
         anti-adblock scripts that re-read their own source, and against late-inserted nodes. */
      scNodeText=(nodeName,search,replacement)=>{
        const want=String(nodeName||"").trim().toLowerCase();
        if(!want)return;
        const re=scSearchToRe(search),sel="#text"===want?null:want,
        global=new RegExp(re.source,re.flags.includes("g")?re.flags:re.flags+"g"),
        done=new WeakSet;
        scAddSweeper(()=>{
          if(!pageMutationScriptletRuntimeOn())return;
          try{
            if(sel){
              for(const el of document.querySelectorAll(sel)){
                if(done.has(el))continue;
                const txt=el.textContent||"";
                if(!txt||!re.test(txt))continue;
                done.add(el);
                el.textContent=null==replacement?"":txt.replace(global,replacement)
              }
              return
            }
            const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
            let budget=5e3;
            for(let n=walker.nextNode();n&&budget-- >0;n=walker.nextNode()){
              const txt=n.nodeValue||"";
              if(done.has(n)||!txt||!re.test(txt))continue;
              done.add(n);
              n.nodeValue=null==replacement?"":txt.replace(global,replacement)
            }

          }
          catch(_){

          }

        })
      },
      /* Reading a stack trace costs far more than the call it guards, and the public lists hook
         getters as hot as DOMTokenList.prototype.contains. Spend a bounded number of reads per
         page and then stand down rather than taxing every later call. */
      scStackBudget={
        n:2e4
      },
      scStackHit=re=>{
        if(scStackBudget.n<=0||!pageMutationScriptletRuntimeOn())return!1;
        scStackBudget.n--;
        try{
          return re.test(String(new Error().stack||""))
        }
        catch(_){
          return!1
        }

      },
      scAbortOnStack=(path,needle)=>{
        const parts=String(path||"").split("."),parent=scResolveParent(parts,!1);
        if(!parent)return;
        const leaf=parts[parts.length-1],re=scSearchToRe(needle);
        let real;
        try{
          real=parent[leaf]
        }
        catch(_){
          return
        }
        try{
          if("function"==typeof real){
            const guarded=function(){
              if(scStackHit(re))throw new ReferenceError("WardenOne:aost:"+path);
              return real.apply(this,arguments)
            };
            guarded.toString=()=>String(real);
            parent[leaf]=guarded;
            return
          }
          Object.defineProperty(parent,leaf,{configurable:!1,get(){
            if(scStackHit(re))throw new ReferenceError("WardenOne:aost:"+path);
            return real
          },set(v){
            real=v
          }})
        }
        catch(_){

        }

      },
      /* "?name" reads a query parameter, "text" the link text. A trailing /regex/ extracts a
         capture group and "-base64" decodes it, which is how the search engines and affiliate
         wrappers in the public lists carry the real destination. */
      scHrefSource=(anchor,spec)=>{
        const parts=String(spec||"").trim().split(/\s+/).filter(Boolean);
        if(!parts.length)return"";
        let value="";
        const head=parts[0];
        try{
          if("?"===head[0]){
            const name=head.slice(1);
            value=new URL(anchor.getAttribute("href"),location.href).searchParams.get(name)||""
          }
          else if("text"===head)value=(anchor.textContent||"").trim();
          else value=anchor.getAttribute(head)||""
        }
        catch(_){
          return""
        }
        for(const extra of parts.slice(1)){
          if("-base64"===extra){
            try{
              value=atob(value.replace(/-/g,"+").replace(/_/g,"/"))
            }
            catch(_){
              return""
            }
            continue
          }
          const re=scSearchToRe(extra);
          try{
            const m=re.exec(value);
            value=m?m[1]||m[0]:""
          }
          catch(_){
            return""
          }

        }
        return value
      },
      scHrefSanitizer=(selector,spec)=>{
        if(!selector)return;
        const done=new WeakSet;
        scAddSweeper(()=>{
          if(!pageMutationScriptletRuntimeOn())return;
          try{
            for(const a of document.querySelectorAll(selector)){
              if(done.has(a))continue;
              const value=scHrefSource(a,spec);
              if(!value)continue;
              let href;
              try{
                href=new URL(value,location.href)
              }
              catch(_){
                continue
              }
              if("http:"!==href.protocol&&"https:"!==href.protocol)continue;
              done.add(a);
              a.setAttribute("href",href.href);
              a.removeAttribute("ping")
            }

          }
          catch(_){

          }

        })
      },
      /* Only cookies JavaScript can already read are in reach: a real session cookie is HttpOnly
         and invisible here, so a mistaken pattern cannot sign the reader out. */
      scRemoveCookie=(search,trigger)=>{
        const re=scSearchToRe(search),hosts=[];
        let host=location.hostname;
        for(;host.includes(".");){
          hosts.push(host);
          host=host.slice(host.indexOf(".")+1)
        }
        const sweep=()=>{
          if(!pageMutationScriptletRuntimeOn())return;
          let removed=0;
          try{
            for(const pair of String(document.cookie||"").split(";")){
              const name=pair.split("=")[0].trim();
              if(!name||!re.test(name)||removed>=32)continue;
              removed++;
              for(const path of["/",location.pathname]){
                document.cookie=name+"=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path="+path;
                for(const d of hosts)document.cookie=name+"=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path="+path+"; domain="+d
              }

            }

          }
          catch(_){

          }

        };
        sweep();
        const events=String(trigger||"").trim().split(/\s+/).filter(Boolean);
        for(const type of events)try{
          addEventListener(type,sweep,{passive:!0})
        }
        catch(_){

        }

      },
      scTimerBooster=(which,search,wantDelay,boost)=>{
        const real=window[which];
        if("function"!=typeof real)return;
        const re=scSearchToRe(search),want=null==wantDelay||""===wantDelay||"*"===wantDelay?null:Number(wantDelay);
        let factor=null==boost||""===boost?.05:Number(boost);
        if(!isFinite(factor)||factor<.001)factor=.001;
        if(factor>50)factor=50;
        window[which]=function(fn,t){
          try{
            if(pageMutationScriptletRuntimeOn()){
              const s="function"==typeof fn?fn.toString():String(fn);
              if((null==want||Number(t)===want)&&re.test(s)){
                const args=Array.prototype.slice.call(arguments);
                args[1]=Number(t)*factor;
                return real.apply(this,args)
              }

            }

          }
          catch(_){

          }
          return real.apply(this,arguments)
        }

      },
      scSetAttr=(selector,name,value)=>{
        if(!selector||!name||!/^[\w:-]+$/.test(name))return;
        const copyFrom=/^\[([\w:-]+)\]$/.exec(String(value||""));
        scAddSweeper(()=>{
          if(!pageMutationScriptletRuntimeOn())return;
          try{
            for(const el of document.querySelectorAll(selector)){
              const next=copyFrom?el.getAttribute(copyFrom[1]):String(value||"");
              if(null!=next&&el.getAttribute(name)!==next)el.setAttribute(name,next)
            }

          }
          catch(_){

          }

        })
      },
      /* Anti-adblock baits read back a style the page never applied. Report the value they want
         without changing what the reader sees. */
      scSpoofCss=(selector,prop,value)=>{
        if(!selector||!prop)return;
        const real=window.getComputedStyle;
        if("function"!=typeof real)return;
        const wanted=String(prop).trim().toLowerCase(),shown=String(value||"");
        const guarded=function(el,pseudo){
          const style=real.apply(this,arguments);
          try{
            if(!pageMutationScriptletRuntimeOn()||pseudo||!el||!el.matches||!el.matches(selector))return style
          }
          catch(_){
            return style
          }
          return new Proxy(style,{get(target,key){
            if("getPropertyValue"===key)return name=>String(name).trim().toLowerCase()===wanted?shown:target.getPropertyValue(name);
            if("string"==typeof key&&key.toLowerCase()===wanted.replace(/-([a-z])/g,(_m,c)=>c.toUpperCase()).toLowerCase())return shown;
            const got=target[key];
            return"function"==typeof got?got.bind(target):got
          }})
        };
        guarded.toString=()=>String(real);
        try{
          window.getComputedStyle=guarded
        }
        catch(_){

        }

      },
      scPopAdsDummy=()=>{
        scDefineValue("PopAds",!0);
        scDefineValue("popns",!0)
      },
      scPreventPopAds=()=>{
        for(const name of["PopAds","popns"])try{
          Object.defineProperty(window,name,{configurable:!1,get(){
            throw new ReferenceError("WardenOne:popads:"+name)
          },set:scNoop})
        }
        catch(_){

        }

      },
      /* BlockAdBlock and FuckAdBlock are the same bait object under two names: hand the page an
         instance whose detection callbacks never fire. */
      scAdBlockDetectorStub=names=>{
        const Stub=function(){

        };
        Stub.prototype.setOption=function(){
          return this
        };
        Stub.prototype.check=function(){
          return!0
        };
        Stub.prototype.clearEvent=Stub.prototype.on=Stub.prototype.onDetected=Stub.prototype.onNotDetected=function(){
          return this
        };
        for(const name of names){
          scDefineValue(name,Stub);
          scDefineValue(name.charAt(0).toLowerCase()+name.slice(1),new Stub)
        }
        scDefineValue("babasbm",scNoop)
      },
      SCRIPTLET_LIB={
        "set-constant":a=>{
          const value=scToken(a[1]);
          value!==scSkip&&scSetConstant(a[0],
          value)
        },
        "abort-on-property-read":a=>scAbort(a[0],
        !1),
        "abort-on-property-write":a=>scAbort(a[0],
        !0),
        "abort-current-script":a=>scAbortCurrentScript(a[0],
        a[1]),
        "abort-on-stack-trace":a=>scAbortOnStack(a[0],
        a[1]),
        "no-setTimeout-if":a=>scTimerDefuser("setTimeout",
        a[0],
        a[1]),
        "no-setInterval-if":a=>scTimerDefuser("setInterval",
        a[0],
        a[1]),
        "adjust-setTimeout":a=>scTimerBooster("setTimeout",
        a[0],
        a[1],
        a[2]),
        "adjust-setInterval":a=>scTimerBooster("setInterval",
        a[0],
        a[1],
        a[2]),
        "no-fetch-if":a=>scNoFetchIf(a[0]),
        "no-xhr-if":a=>scNoXhrIf(a[0]),
        "addEventListener-defuser":a=>scAeld(a[0],
        a[1]),
        "no-window-open-if":a=>scNoWindowOpen(a[0]),
        "remove-attr":a=>{
          const names=String(a[0]||"").split(/[|,\s]+/).filter(Boolean);
          if(!names.length)return;
          const sel=a[1]||names.map(n=>"["+n+"]").join(",");
          scAddSweeper(()=>{
            if(!pageMutationScriptletRuntimeOn())return;
            try{
              document.querySelectorAll(sel).forEach(el=>names.forEach(n=>{
                try{
                  el.removeAttribute(n)
                }
                catch(_){

                }

              }))
            }
            catch(_){

            }

          })
        },
        "remove-class":a=>{
          const cls=String(a[0]||"").split(/[|,\s]+/).filter(Boolean);
          if(!cls.length)return;
          const sel=a[1]||cls.map(c=>"."+c).join(",");
          scAddSweeper(()=>{
            if(!pageMutationScriptletRuntimeOn())return;
            try{
              document.querySelectorAll(sel).forEach(el=>cls.forEach(c=>{
                try{
                  el.classList.remove(c)
                }
                catch(_){

                }

              }))
            }
            catch(_){

            }

          })
        },
        "set-attr":a=>scSetAttr(a[0],
        a[1],
        a[2]),
        "spoof-css":a=>scSpoofCss(a[0],
        a[1],
        a[2]),
        "remove-node-text":a=>scNodeText(a[0],
        a[1],
        null),
        "replace-node-text":a=>scNodeText(a[0],
        a[1],
        null==a[2]?"":a[2]),
        "href-sanitizer":a=>scHrefSanitizer(a[0],
        a[1]),
        "remove-cookie":a=>scRemoveCookie(a[0],
        "when"===a[1]?a[2]:""),
        "popads-dummy":()=>scPopAdsDummy(),
        "prevent-popads-net":()=>scPreventPopAds(),
        "bab-defuser":()=>scAdBlockDetectorStub(["BlockAdBlock"]),
        "fuckadblock-defuser":()=>scAdBlockDetectorStub(["FuckAdBlock",
        "BlockAdBlock"]),
        "set-cookie":()=>{
          ++scMutatorBlocks.count<=10&&log("scriptlet_mutator_blocked",
          {
            name:"set-cookie"
          })
        },
        "set-local-storage-item":()=>{
          ++scMutatorBlocks.count<=10&&log("scriptlet_mutator_blocked",
          {
            name:"set-local-storage-item"
          })
        },
        "set-session-storage-item":()=>{
          ++scMutatorBlocks.count<=10&&log("scriptlet_mutator_blocked",
          {
            name:"set-session-storage-item"
          })
        },
        "json-prune":a=>scJsonPrune(a[0],
        a[1]),
        nowebrtc:()=>scNoWebRtc()
      },
      runScriptlets=list=>{
        if(!WO.scriptletEngine)return;
        if(!Array.isArray(list)||!list.length)return;
        let n=0;
        for(const sc of list){
          if(!sc||!sc.name||!SCRIPTLET_LIB[sc.name])continue;
          if(scriptletPlayerPage())continue;
          const key=sc.name+"|"+(sc.args||[]).join("");
          if(!SCRIPTLET_RAN.has(key)){
            SCRIPTLET_RAN.add(key);
            try{
              SCRIPTLET_LIB[sc.name](sc.args||[]),
              n++
            }
            catch(_){

            }

          }

        }
        n&&log("scriptlet_injected",
        {
          count:n
        })
      },
      PROC_OP_RE=/^:(-abp-contains|-abp-has|-abp-properties|has-text|contains|has|if-not|if|matches-css-before|matches-css-after|matches-css|matches-attr|matches-prop|matches-path|matches-media|min-text-length|not|upward|nth-ancestor|watch-attr|xpath|others|remove|style)\(/,
      PROC_MAP_OPS=new Set(["upward","nth-ancestor","xpath","others"]),
      PROC_ACTION_OPS=new Set(["remove","style"]),
      PROC_INERT_OPS=new Set(["watch-attr"]),
      PROC_CANDIDATE_CAP=4e3,
      procArgAt=(text,start)=>{
        let p=start,depth=1,arg="",quote="";
        for(;p<text.length;p++){
          const ch=text[p];
          if(quote){
            arg+=ch;
            if("\\"===ch&&p+1<text.length){arg+=text[p+1];p++;continue}
            if(ch===quote)quote="";
            continue
          }
          if('"'===ch||"'"===ch){quote=ch;arg+=ch;continue}
          /* A "\(" inside a regular expression argument is not a nesting paren. Counting it is how
             ":matches-css(background-image: /^url\(data:...)" used to go unparsed. */
          if("\\"===ch&&p+1<text.length){arg+=ch+text[p+1];p++;continue}
          if("("===ch)depth++;
          else if(")"===ch&&(depth--,0===depth))return{arg:arg,end:p+1};
          arg+=ch
        }
        return null
      },
      /* Operators bind to the rightmost compound, so a run only counts when it reaches the end of
         the selector. ":is(a,:not(b)) .c:has-text(d)" must keep its whole native prefix as the base
         rather than splitting at the ":not(" nested inside ":is(". */
      procOpRunAt=(text,start)=>{
        const ops=[];
        let i=start;
        for(;i<text.length;){
          const m=PROC_OP_RE.exec(text.slice(i));
          if(!m)break;
          const found=procArgAt(text,i+m[0].length);
          if(!found)break;
          ops.push({op:m[1],arg:found.arg.trim()});
          i=found.end;
          for(;" "===text[i];)i++
        }
        return i>=text.length&&ops.length?ops:null
      },
      compileProcedural=text=>{
        let i=0,depth=0,quote="",bracket=0;
        for(;i<text.length;i++){
          const ch=text[i];
          if(quote){
            if("\\"===ch){i++;continue}
            if(ch===quote)quote="";
            continue
          }
          if('"'===ch||"'"===ch){quote=ch;continue}
          if("\\"===ch){i++;continue}
          if("["===ch){bracket++;continue}
          if("]"===ch){bracket&&bracket--;continue}
          if(bracket)continue;
          if("("===ch){depth++;continue}
          if(")"===ch){depth&&depth--;continue}
          if(0!==depth||":"!==ch)continue;
          const ops=procOpRunAt(text,i);
          if(!ops)continue;
          return{base:text.slice(0,i).trim()||"*",ops:ops,leading:0===i}
        }
        return null
      },
      parseProcedural=raw=>{
        try{
          return compileProcedural(String(raw||""))
        }
        catch(_){
          return null
        }

      },
      textOf=el=>{
        try{
          return(el.textContent||"").trim()
        }
        catch{
          return""
        }

      },
      procUnquote=v=>{
        const s=String(v||"").trim();
        return s.length>1&&('"'===s[0]&&'"'===s[s.length-1]||"'"===s[0]&&"'"===s[s.length-1])?s.slice(1,-1):s
      },
      /* Filter lists wrap a regular expression in quotes as often as they leave it bare, so unquote
         before deciding whether the argument is a pattern or a literal. */
      procRegex=arg=>{
        const s=procUnquote(arg);
        if(s.length>1&&"/"===s[0]&&s.lastIndexOf("/")>0){
          const last=s.lastIndexOf("/");
          try{
            return new RegExp(s.slice(1,last),s.slice(last+1))
          }
          catch{
            return null
          }

        }
        return null
      },
      reOrText=(arg,hay)=>{
        const re=procRegex(arg);
        if(re)try{
          return re.test(hay)
        }
        catch{
          return!1
        }
        return hay.includes(procUnquote(arg))
      },
      /* A bare name, a quoted wildcard pattern or a /regex/ may appear on either side of the "="
         in :matches-attr() and :matches-prop(). A wildcard is anchored so "data-*" does not match
         "x-data-y". */
      procPatternTest=(arg,value)=>{
        const re=procRegex(arg);
        if(re)try{
          return re.test(value)
        }
        catch{
          return!1
        }
        const plain=procUnquote(arg);
        if(!plain.includes("*"))return value===plain;
        const body=plain.split("*").map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join(".*");
        try{
          return new RegExp("^"+body+"$").test(value)
        }
        catch{
          return!1
        }

      },
      procSplitTop=(arg,sep)=>{
        let depth=0,quote="",slash=!1;
        for(let i=0;i<arg.length;i++){
          const ch=arg[i];
          if(quote){
            if("\\"===ch)i++;
            else if(ch===quote)quote="";
            continue
          }
          if(slash){
            if("\\"===ch)i++;
            else if("/"===ch)slash=!1;
            continue
          }
          if('"'===ch||"'"===ch){quote=ch;continue}
          if("\\"===ch){i++;continue}
          if("/"===ch&&0===depth){slash=!0;continue}
          if("("===ch||"["===ch)depth++;
          else if(")"===ch||"]"===ch)depth&&depth--;
          else if(ch===sep&&0===depth)return[arg.slice(0,i),arg.slice(i+1)]
        }
        return[arg,null]
      },
      /* ":has(> .ad)" is the most common procedural shape in the public lists. A relative argument
         is not a valid standalone selector, so scope it rather than letting querySelector throw and
         silently drop the rule. */
      procScoped=arg=>{
        const trimmed=String(arg||"").trim();
        return/^[>+~]/.test(trimmed)?":scope "+trimmed:trimmed
      },
      procPropValue=(el,path)=>{
        let cur=el;
        for(const part of String(path||"").split(".")){
          if(null==cur)return;
          cur=cur[part]
        }
        return cur
      },
      procSubtreeHas=(el,arg)=>{
        const sub=compileProcedural(arg);
        if(sub)return procSelect(sub,el).length>0;
        try{
          return!!el.querySelector(procScoped(arg))
        }
        catch{
          return!1
        }

      },
      /* Two spellings reach here: the legacy ":matches-css-before(prop: value)" and the current
         ":matches-css(before, prop: value)". */
      procMatchesCss=(el,op,arg)=>{
        let pseudo="matches-css-before"===op?"::before":"matches-css-after"===op?"::after":null,
        body=arg;
        const head=procSplitTop(arg,",");
        if(null!==head[1]){
          const name=head[0].trim().toLowerCase();
          if("before"===name||"after"===name){pseudo="::"+name;body=head[1]}
        }
        const pair=procSplitTop(body,":");
        if(null===pair[1])return!1;
        const prop=pair[0].trim();
        if(!prop)return!1;
        const want=pair[1].trim(),actual=getComputedStyle(el,pseudo).getPropertyValue(prop).trim();
        return reOrText(want,actual)||actual===want
      },
      matchOp=(el,op,arg)=>{
        try{
          switch(op){
            case"has-text":case"contains":case"-abp-contains":return reOrText(arg,textOf(el));
            case"has":case"-abp-has":case"if":return procSubtreeHas(el,arg);
            case"if-not":return!procSubtreeHas(el,arg);
            case"not":{
              const sub=compileProcedural(arg);
              if(sub)return!procMatchesRule(sub,el);
              try{
                return!el.matches(arg)
              }
              catch{
                return!1
              }

            }
            case"matches-css":case"matches-css-before":case"matches-css-after":return procMatchesCss(el,op,arg);
            case"-abp-properties":return procMatchesCss(el,"matches-css",arg);
            case"matches-attr":{
              const[rawName,rawVal]=procSplitTop(arg,"=");
              if(null===rawVal){
                const plain=procUnquote(rawName);
                if(!procRegex(rawName)&&!plain.includes("*"))return el.hasAttribute(plain);
                for(const attr of Array.from(el.attributes||[]))if(procPatternTest(rawName,attr.name))return!0;
                return!1
              }
              for(const attr of Array.from(el.attributes||[]))if(procPatternTest(rawName,attr.name)&&procPatternTest(rawVal,attr.value))return!0;
              return!1
            }
            case"matches-prop":{
              const[rawName,rawVal]=procSplitTop(arg,"="),value=procPropValue(el,procUnquote(rawName));
              if(null===rawVal)return void 0!==value;
              return void 0!==value&&procPatternTest(rawVal,String(value))
            }
            case"matches-path":{
              const raw=String(arg||"").trim(),negate="~"===raw[0],body=negate?raw.slice(1):raw,
              hit=reOrText(body,location.pathname+location.search);
              return negate?!hit:hit
            }
            case"matches-media":try{
              return matchMedia(arg).matches
            }
            catch{
              return!1
            }
            case"min-text-length":{
              const n=parseInt(arg,10);
              return isFinite(n)&&textOf(el).length>=n
            }
            default:return!1
          }

        }
        catch{
          return!1
        }

      },
      /* uBlock counts ancestors from the parent, so ":upward(1)" is the parent and ":upward(sel)"
         never resolves to the element itself. A node without that ancestor drops out rather than
         clamping to the document root. */
      procAncestor=(el,arg)=>{
        if(/^\d+$/.test(arg)){
          let n=parseInt(arg,10),target=el;
          if(!(n>0&&n<=256))return null;
          for(;n-- >0;){
            target=target.parentElement;
            if(!target)return null
          }
          return target
        }
        let target=el.parentElement;
        for(;target;){
          try{
            if(target.matches(arg))return target
          }
          catch{
            return null
          }
          target=target.parentElement
        }
        return null
      },
      procXpath=(node,arg)=>{
        const out=[],expr=procUnquote(arg);
        try{
          const r=document.evaluate(expr,node||document,null,XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,null);
          for(let i=0;i<r.snapshotLength;i++){
            const n=r.snapshotItem(i);
            n&&1===n.nodeType&&out.push(n)
          }

        }
        catch(_){

        }
        return out
      },
      procQuery=(base,root)=>{
        try{
          return Array.from((root||document).querySelectorAll(base)).slice(0,PROC_CANDIDATE_CAP)
        }
        catch{
          return[]
        }

      },
      procMapOp=(nodes,op,arg,rule,root,documentXpath)=>{
        if("others"===op){
          const keep=new Set(nodes);
          return procQuery(root?procScoped(rule.base):rule.base,root).filter(el=>!keep.has(el))
        }
        if("xpath"===op){
          if(documentXpath)return procXpath(null,arg);
          const out=new Set;
          for(const el of nodes)for(const hit of procXpath(el,arg))out.add(hit);
          return Array.from(out)
        }
        const out=new Set;
        for(const el of nodes){
          const up=procAncestor(el,arg);
          up&&out.add(up)
        }
        return Array.from(out)
      },
      /* Operators are a pipeline, not a conjunction over the original element: ":upward(2):has(.x)"
         asks for ".x" inside the ancestor, not inside the node that matched first. */
      procSelect=(rule,root)=>{
        const documentXpath=rule.leading&&"xpath"===rule.ops[0].op;
        let nodes=documentXpath?[]:procQuery(root?procScoped(rule.base):rule.base,root),first=!0;
        for(const{op:op,arg:arg}of rule.ops){
          if(PROC_ACTION_OPS.has(op)||PROC_INERT_OPS.has(op)){first=!1;continue}
          if(PROC_MAP_OPS.has(op))nodes=procMapOp(nodes,op,arg,rule,root,first&&documentXpath);
          else nodes=nodes.filter(el=>matchOp(el,op,arg));
          first=!1;
          if(!nodes.length)break
        }
        return nodes
      },
      procMatchesRule=(rule,el)=>{
        try{
          if("*"!==rule.base&&!el.matches(rule.base))return!1;
          let nodes=[el];
          for(const{op:op,arg:arg}of rule.ops){
            if(PROC_ACTION_OPS.has(op)||PROC_INERT_OPS.has(op))continue;
            if(PROC_MAP_OPS.has(op))nodes=procMapOp(nodes,op,arg,rule,null,!1);
            else nodes=nodes.filter(n=>matchOp(n,op,arg));
            if(!nodes.length)return!1
          }
          return!0
        }
        catch{
          return!1
        }

      },
      applyStyleDecls=(target,decls)=>{
        let did=!1;
        for(const d of String(decls).split(";")){
          const ci=d.indexOf(":");
          if(-1===ci)continue;
          const prop=d.slice(0,ci).trim();
          let val=d.slice(ci+1).trim(),prio="";
          if(/!important$/i.test(val)&&(prio="important",val=val.replace(/!important$/i,"").trim()),prop)try{
            target.style.setProperty(prop,val,prio),did=!0
          }
          catch(_){

          }

        }
        return did
      },
      applyAction=(target,ops)=>{
        if(!target)return!1;
        for(const{op:op,arg:arg}of ops){
          if("remove"===op)try{
            return target.remove(),!0
          }
          catch(_){
            return!1
          }
          if("style"===op)return applyStyleDecls(target,arg)
        }
        try{
          if(target.style&&"none"!==target.style.display)return target.style.setProperty("display","none","important"),!0
        }
        catch(_){

        }
        return!1
      },
      runProcedural=()=>{
        if(scriptletPlayerPage()||!procRules.length)return;
        let budget=PROC_BUDGET;
        for(const rule of procRules){
          if(budget<=0)break;
          for(const el of procSelect(rule,null)){
            if(budget<=0)break;
            applyAction(el,rule.ops)&&budget--
          }

        }

      },
      requestAndApply=()=>{
        try{
          if(youtubeAdUiPaused())return;
          if(!allowGoogleSearchCosmetics()){
            log("adshield_skipped",
            {
              why:"google-search-cleanup-off"
            });
            return
          }
          if(adShieldVideoPlatform){
            injectCss(SAFE_VIDEO_AD_SELECTORS),
            collapseLeftovers(document),
            log("adshield_video_safe_mode",
            {

            });
            try{
              let collapsePending=!1;
              woObserve((muts,added,roots,structural)=>{
                if(!structural)return;
                if(styleEl&&!styleEl.isConnected)try{
                  (document.head||document.documentElement).appendChild(styleEl)
                }
                catch(_){

                }
                collapsePending||(collapsePending=!0,
                setTimeout(()=>{
                  collapsePending=!1;
                  __woIdle(()=>{
                    try{
                      collapseLeftovers(document)
                    }
                    catch(_){

                    }

                  },
                  300)
                },
                250))
              })
            }
            catch(_){

            }

          }
          __woBackgroundRequest({
            kind:"adshield-cosmetic",
            hostname:host,
            playerPage:scriptletPlayerPage()
          },
          res=>{
            try{
              if(!res||!res.ok)return;
              /* User filter text and subscriptions survive the AdShield allowlist exit.
                 Hand-hidden rules belong exclusively to the isolated bridge's sheet.
                 Browser parsing here also rejects invalid or injected CSS from lists. */
              try{
                const css=userCosmeticCss(res.userSelectors);
                let ue=document.getElementById("wo-user-filter-hidden");
                if(css){
                  ue||(ue=document.createElement("style"),
                  ue.id="wo-user-filter-hidden",
                  (document.head||document.documentElement).appendChild(ue));
                  ue.textContent=css
                }
                else ue&&(ue.textContent="")
              }
              catch(_){

              }
              if(res.allowlisted||res.disabled)return styleEl&&(styleEl.textContent=""),
              EMPTY_AD_HOLDERS.sheet?.remove(),
              void log("adshield_skipped",
              {
                why:res.allowlisted?"allowlisted":"disabled"
              });
              siteSelectors=Array.isArray(res.siteSelectors)?res.siteSelectors:[];
              if(scriptletPlayerPage()){
                adShieldVideoPlatform?injectCss(SAFE_VIDEO_AD_SELECTORS):document.readyState==="loading"?schedulePlayerSafe():applyPlayerSafe(),
                procRules=[],
                collapseLeftovers(document),
                log("adshield_player_safe_mode",
                {

                });
                return
              }
              injectCss(adShieldVideoPlatform?SAFE_VIDEO_AD_SELECTORS.concat(res.selectors||[]):res.selectors||[]),
              collapseLeftovers(document);
              try{
                Array.isArray(res.procedural)&&res.procedural.length&&(procRules=res.procedural.map(parseProcedural).filter(Boolean),
                runProcedural())
              }
              catch(_){

              }
              try{
                runScriptlets(res.scriptlets)
              }
              catch(_){

              }
              try{
                let procPending=!1,
                collapsePending=!1,
                observedCosmeticUrl=location.href,
                scheduleProcedural=()=>{
                  procRules.length&&!procPending&&(procPending=!0,
                  setTimeout(()=>{
                    procPending=!1;
                    try{
                      runProcedural()
                    }
                    catch(_){

                    }

                  },
                  500))
                };
                woObserve((muts,added,roots,structural)=>{
                  const routeChanged=observedCosmeticUrl!==location.href;
                  routeChanged&&(observedCosmeticUrl=location.href);
                  if(!structural&&!routeChanged)return void scheduleProcedural();
                  if(scriptletPlayerPage(routeChanged||structural&&!added.length)||structural&&adBatchAddsPlayer(added,
                  roots)){
                    /* Coalesce leftover scans to 250ms on churn-heavy video pages. The stylesheet already hides
                       these selectors, so the inline fallback does not need to run for every mutation batch. */
                    adShieldVideoPlatform?injectCss(SAFE_VIDEO_AD_SELECTORS):schedulePlayerSafe(),
                    procRules=[],
                    collapsePending||(collapsePending=!0,
                    setTimeout(()=>{
                      collapsePending=!1;
                      __woIdle(()=>{
                        try{
                          collapseLeftovers(document)
                        }
                        catch(_){

                        }

                      },
                      300)
                    },
                    250));
                    return
                  }
                  if(styleEl&&!styleEl.isConnected)try{
                    (document.head||document.documentElement).appendChild(styleEl)
                  }
                  catch(_){

                  }
                  collapsePending||(collapsePending=!0,
                  setTimeout(()=>{
                    collapsePending=!1;
                    __woIdle(()=>{
                      try{
                        collapseLeftovers(document)
                      }
                      catch(_){

                      }

                    },
                    300)
                  },
                  250)),
                  scheduleProcedural()
                })
              }
              catch(_){

              }

            }
            catch(_){

            }

          })
        }
        catch(_){

        }

      };
      let adshieldCosmeticsStarted=!1;
      const maybeStartAdshieldCosmetics=()=>{
        if(adshieldCosmeticsStarted||!allowGoogleSearchCosmetics()||youtubeAdUiPaused())return;
        adshieldCosmeticsStarted=!0,
        document.documentElement?requestAndApply():woOn(document,"DOMContentLoaded",
        requestAndApply,
        {
          once:!0
        })
      };
      maybeStartAdshieldCosmetics(),
      woOn(document,"wo-config-change",maybeStartAdshieldCosmetics)
    }
    catch(e){
      log("adshield_failed",
      {
        error:String(e)
      })
    }
    if(isGoogleSearchResults()||isBraveSearchResults())try{
      const GOOGLE_CLEANUP_SELECTORS=["#tads",
      "#tadsb",
      "#bottomads",
      "#taw",
      "#tvcap",
      ".commercial-unit-desktop-top",
      ".commercial-unit-desktop-rhs",
      ".commercial-unit-mobile-top",
      ".pla-unit",
      ".uEierd",
      "[data-text-ad]",
      "[data-pla]",
      "[data-google-query-id]",
      "div[aria-label='Ads']",
      "div[aria-label='Sponsored']"],
      BRAVE_SPONSORED_SELECTORS=["[data-testid='ad']",
      "[data-testid='ad-result']",
      "[data-testid='sponsored-result']",
      ".ad-result",
      ".sponsored-result"],
      BRAVE_AI_SELECTORS=["#llm-answer",
      ".llm-answer",
      "[data-testid='llm-answer']",
      "[data-testid='ai-answer']",
      "[data-testid='answer-with-ai']"],
      GOOGLE_PAA_SEL=".related-question-pair",
      GOOGLE_AI_TARGET_SEL="#m-x-content",
      GOOGLE_CLEANUP_TARGET_SEL=GOOGLE_AI_TARGET_SEL+",[data-wo-google-search-cleaned]",
      GOOGLE_AI_SHELL_SEL=":is(.MjjYud,div[data-hveid],div[jscontroller],div[jsname],g-section-with-header,section,aside):has("+GOOGLE_AI_TARGET_SEL+"):not(:has(#rso,#search,#res,#center_col,"+GOOGLE_PAA_SEL+"))",
      /* Gate by host, not the initial path: Google can navigate to results within the same SPA document. */
      SEARCH_CLEANUP_HOST=/(^|\.)google\.[a-z.]+$/i.test(location.hostname)||/^search\.brave\.com$/i.test(location.hostname),
      SEARCH_IS_GOOGLE="function"==typeof isGoogleSearchResults&&isGoogleSearchResults(),
      SEARCH_IS_BRAVE="function"==typeof isBraveSearchResults&&isBraveSearchResults(),
      SEARCH_AI_ON=!!(WO.blockSearchAiAnswers||WO.googleSearchResultCleanup),
      SEARCH_ADS_ON=!!(WO.blockSponsoredSearchResults||WO.googleSearchResultCleanup),
      searchSponsoredSelectors=()=>SEARCH_IS_BRAVE?BRAVE_SPONSORED_SELECTORS:GOOGLE_CLEANUP_SELECTORS,
      searchAiSelectors=()=>SEARCH_IS_BRAVE?BRAVE_AI_SELECTORS:GOOGLE_AI_TARGET_SEL.split(","),
      searchCleanupSelectors=()=>SEARCH_ADS_ON?searchSponsoredSelectors():[],
      inPaa=el=>{
        try{
          if(!el)return!1;
          if(el.closest&&el.closest(GOOGLE_PAA_SEL))return!0;
          for(let n=el,
          i=0;
          n&&n!==document.body&&n!==document.documentElement&&i<12;
          n=n.parentElement,
          i++){
            if(/^(rso|search|res|center_col|rcnt|appbar|main|cnt|top)$/i.test(n.id||""))break;
            const h=n.querySelector&&n.querySelector("[role='heading'],h2,h3");
            if(h&&/^People also ask$/i.test(String(h.textContent||"").replace(/\s+/g,
            " ").trim()))return!0
          }
          return!1
        }
        catch(_){
          return!1
        }

      },
      containsResults=el=>{
        try{
          return!!(el&&el.querySelector&&(el.querySelector("#rso,#search,#res,#center_col")||el.querySelectorAll(".MjjYud").length>=5))
        }
        catch(_){
          return!1
        }

      },
      googleHasCleanupTarget=el=>{
        try{
          if(!el)return!1;
          const selectors=["[data-wo-google-search-cleaned]"];
          SEARCH_AI_ON&&selectors.push(...searchAiSelectors());
          SEARCH_ADS_ON&&selectors.push(...searchSponsoredSelectors());
          const sel=selectors.join(",");
          return!!((el.matches&&el.matches(sel))||(el.querySelector&&el.querySelector(sel)))
        }
        catch(_){
          return!1
        }

      },
      googleLooksLikeResult=el=>{
        try{
          if(!el||!el.querySelector||googleHasCleanupTarget(el))return!1;
          if(containsResults(el)||el.querySelector(GOOGLE_PAA_SEL))return!0;
          const text=googleCleanText(el);
          if(text.length<8)return!1;
          const marker=((el.id||"")+" "+(el.className||"")).toString();
          if(/\bMjjYud\b/.test(marker))return!0;
          if(el.querySelector("h3,[role='heading']")&&text.length>8)return!0;
          if(el.querySelector("a[href]")&&text.length>20)return!0;
          return!1
        }
        catch(_){
          return!1
        }

      },
      googleHasIndependentResult=el=>{
        try{
          if(!el||!el.children)return!1;
          for(const c of el.children){
            const r=c.getBoundingClientRect?c.getBoundingClientRect():null;
            if(r&&r.height>2&&r.width>2&&!googleHasCleanupTarget(c)&&googleLooksLikeResult(c))return!0
          }
          return!1
        }
        catch(_){
          return!1
        }

      },
      googleIsOrphanControl=el=>{
        try{
          return/^(Show more|Show all|Learn more)\b/i.test(googleCleanText(el).slice(0,
          80))
        }
        catch(_){
          return!1
        }

      },
      googleIsShellChrome=el=>{
        try{
          const text=googleCleanText(el);
          if(!text)return!0;
          if(googleIsOrphanControl(el))return!0;
          if(text.length<160&&!(el.querySelector&&el.querySelector("a[href],h3,[role='heading']")))return!0;
          return!1
        }
        catch(_){
          return!1
        }

      },
      collapseShell=el=>{
        try{
          let n=el&&el.parentElement;
          for(let i=0;
          n&&n!==document.body&&n!==document.documentElement&&i<5;
          n=n.parentElement,
          i++){
            if(/^(rso|search|res|center_col|rcnt|appbar|main|cnt|top)$/i.test(n.id||""))break;
            if(containsResults(n))break;
            let hasVisible=!1;
            for(const c of n.children){
              const r=c.getBoundingClientRect?c.getBoundingClientRect():null;
              if(r&&r.height>2&&r.width>2){
                if(googleIsOrphanControl(c)){
                  googleHide(c);
                  continue
                }
                if(googleHasIndependentResult(c)){
                  hasVisible=!0;
                  break
                }
                if(googleHasCleanupTarget(c)||googleIsShellChrome(c)){
                  googleHide(c);
                  continue
                }
                if(!googleLooksLikeResult(c)){
                  googleHide(c);
                  continue
                }
                hasVisible=!0;
                break
              }

            }
            if(hasVisible)break;
            const rr=n.getBoundingClientRect?n.getBoundingClientRect():null;
            if(!rr||rr.height<8)continue;
            n.style.setProperty("min-height",
            "0",
            "important"),
            n.style.setProperty("height",
            "0",
            "important"),
            n.style.setProperty("margin",
            "0",
            "important"),
            n.style.setProperty("padding",
            "0",
            "important"),
            n.style.setProperty("overflow",
            "hidden",
            "important"),
            n.setAttribute("data-wo-google-search-collapsed",
            "1")
          }

        }
        catch(_){

        }

      },
      installGoogleCleanupCss=()=>{
        try{
          if(document.getElementById("rg-google-search-cleanup-css"))return;
          const selectors=[];
          SEARCH_ADS_ON&&selectors.push(...searchSponsoredSelectors());
          if(SEARCH_AI_ON){
            SEARCH_IS_BRAVE?selectors.push(...BRAVE_AI_SELECTORS):(selectors.push(GOOGLE_AI_SHELL_SEL),
            selectors.push(":is("+GOOGLE_AI_TARGET_SEL+"):not(:has(#rso,#search,#res,#center_col))"))
          }
          if(!selectors.length)return;
          const s=document.createElement("style");
          s.id="rg-google-search-cleanup-css",
          s.textContent=selectors.join(",")+"{display:none!important;visibility:hidden!important;pointer-events:none!important;}"+(SEARCH_IS_GOOGLE?":is(html,#rso,#search,#res,#center_col) .related-question-pair :is("+GOOGLE_AI_TARGET_SEL+",div[aria-label='Sponsored'],div[aria-label='Ads']){display:block!important;visibility:visible!important;pointer-events:auto!important;}":"");
          (document.head||document.documentElement).appendChild(s)
        }
        catch(_){

        }

      },
      googleCleanupSeen=new WeakSet,
      googleCleanText=el=>{
        try{
          return String(el&&el.textContent||"").replace(/\s+/g,
          " ").trim()
        }
        catch(_){
          return""
        }

      },
      searchBaseUrl=()=>{
        try{
          return location.href||location.origin||"https://"+location.hostname+"/"
        }
        catch(_){
          return"https://example.invalid/"
        }

      },
      searchCleanHost=h=>String(h||"").toLowerCase().replace(/^www\d*\./,
      ""),
      searchHostKeys=url=>{
        const out=[];
        try{
          const u=new URL(String(url||""),
          searchBaseUrl()),
          h=searchCleanHost(u.hostname);
          if(!h)return out;
          out.push(h);
          try{
            if("function"==typeof regDomain){
              const rd=searchCleanHost(regDomain(h));
              rd&&rd!==h&&out.push(rd)
            }

          }
          catch(_){

          }
        }
        catch(_){

        }
        return Array.from(new Set(out))
      },
      searchIsAdClickUrl=url=>{
        try{
          const u=new URL(String(url||""),
          searchBaseUrl()),
          h=searchCleanHost(u.hostname),
          p=u.pathname||"";
          return/(^|\.)googleadservices\.com$/i.test(h)||/(^|\.)googlesyndication\.com$/i.test(h)||/(^|\.)doubleclick\.net$/i.test(h)||/(^|\.)google\.[a-z.]+$/i.test(h)&&/^\/(?:aclk|pagead\/aclk|ads\/|afs\/ads)/i.test(p)||"search.brave.com"===h&&/^\/(?:ad|ads|click|a)\b/i.test(p)
        }
        catch(_){
          return!1
        }

      },
      searchUnwrapSponsoredUrl=url=>{
        try{
          const u=new URL(String(url||""),
          searchBaseUrl());
          if(!searchIsAdClickUrl(u.href))return u.href;
          for(const key of["adurl",
          "url",
          "q",
          "u",
          "target",
          "dest",
          "destination"]){
            const v=u.searchParams.get(key);
            if(/^https?:\/\//i.test(String(v||"")))return v
          }
          return u.href
        }
        catch(_){
          return String(url||"")
        }

      },
      searchMarkSponsoredModule=root=>{
        try{
          if(!SEARCH_ADS_ON||!root)return;
          root.setAttribute&&root.setAttribute("data-wo-sponsored-search-result",
          "1")
        }
        catch(_){

        }

      },
      searchIsSponsoredUrl=url=>{
        try{
          return!!(SEARCH_ADS_ON&&url&&searchIsAdClickUrl(url))
        }
        catch(_){
          return!1
        }

      },
      searchInSponsoredModule=el=>{
        try{
          for(let n=el,
          i=0;
          n&&n!==document.body&&n!==document.documentElement&&i<8;
          n=n.parentElement,
          i++){
            if(n.getAttribute&&"1"===n.getAttribute("data-wo-sponsored-search-result"))return!0;
            if(n.matches&&SEARCH_ADS_ON&&n.matches(searchSponsoredSelectors().join(",")))return!0;
            if(/^(rso|search|res|center_col|rcnt|appbar|main|cnt|top)$/i.test(n.id||""))break
          }
        }
        catch(_){

        }
        return!1
      },
      searchSponsoredClickBlockerState={
        installed:!1
      },
      installSponsoredClickBlocker=()=>{
        try{
          if(searchSponsoredClickBlockerState.installed||!SEARCH_ADS_ON||!document.addEventListener)return;
          searchSponsoredClickBlockerState.installed=!0;
          const block=e=>{
            try{
              const start=e&&e.target&&1===e.target.nodeType?e.target:e&&e.target&&e.target.parentElement;
              if(!start)return;
              const a=start.closest&&start.closest("a[href],area[href]");
              const href=a&&(a.getAttribute&&a.getAttribute("href")||a.href)||"";
              if(!searchInSponsoredModule(start)&&!searchIsSponsoredUrl(href))return;
              e.preventDefault&&e.preventDefault(),
              e.stopPropagation&&e.stopPropagation(),
              e.stopImmediatePropagation&&e.stopImmediatePropagation(),
              log("blocked_sponsored_search_click",
              {
                host:searchHostKeys(searchUnwrapSponsoredUrl(href))[0]||"",
                reason:searchInSponsoredModule(start)?"sponsored_result":"ad_click_url"
              })
            }
            catch(_){

            }

          };
          woOn(document,"click",
          block,
          !0),
          woOn(document,"auxclick",
          block,
          !0)
        }
        catch(_){

        }

      },
      googleHide=el=>{
        try{
          if(!el||googleCleanupSeen.has(el)||el===document.body||el===document.documentElement)return!1;
          googleCleanupSeen.add(el),
          el.style.setProperty("display",
          "none",
          "important"),
          el.style.setProperty("visibility",
          "hidden",
          "important"),
          el.setAttribute("data-wo-google-search-cleaned",
          "1");
          return!0
        }
        catch(_){
          return!1
        }

      },
      googleModuleFor=(el,
      kind)=>{
        let best=null;
        try{
          for(let n=el,
          i=0;
          n&&n!==document.body&&n!==document.documentElement&&i<12;
          n=n.parentElement,
          i++){
            if(/^(rso|search|res|center_col|rcnt|appbar|main|cnt|top)$/i.test(n.id||""))break;
            if(n.querySelector&&n.querySelector(GOOGLE_PAA_SEL))break;
            if(containsResults(n))break;
            const r=n.getBoundingClientRect&&n.getBoundingClientRect();
            if(!r||r.width<180||r.height<18||r.width>innerWidth*.96||("ai"===kind?r.height>3*innerHeight:r.height>innerHeight*.9))continue;
            if(googleHasIndependentResult(n))break;
            const text=googleCleanText(n).slice(0,
            4000),
            marker=((n.id||"")+" "+(n.className||"")+" "+(n.getAttribute&&n.getAttribute("role")||"")+" "+(n.getAttribute&&n.getAttribute("aria-label")||"")).toString(),
            structural=/\b(MjjYud|SoaBEf|ULSxyf|uEierd|commercial|pla-unit|mnr-c|llm-answer|ai-answer|ad-result|sponsored-result)\b/i.test(marker)||n.matches&&n.matches("div[data-hveid],div[jscontroller],div[jsname],g-section-with-header,section,aside,article,[role='complementary'],[data-testid='llm-answer'],[data-testid='ai-answer'],[data-testid='ad'],[data-testid='ad-result']");
            if(/\bPeople also ask\b/i.test(text))break;
            if("ai"===kind&&(/\bAI Overview\b/i.test(text)||SEARCH_IS_BRAVE&&/\b(Answer with AI|AI answer|Brave AI|Brave Leo|Summarizer)\b/i.test(text)))best=n;
            if("ad"===kind&&(/\bSponsored\b/i.test(text)||/\bAds?\b/i.test(text))&&(structural||r.height>50))best=n;
            if(best&&(n.parentElement&&/^(rso|search|rhs|center_col)$/i.test(n.parentElement.id||"")))break
          }

        }
        catch(_){

        }
        return best||el
      },
      googleCleanupSweep=root=>{
        let hidden=0;
        try{
          installGoogleCleanupCss();
          installSponsoredClickBlocker();
          const directSelectors=[],
          sponsoredSel=SEARCH_ADS_ON?searchSponsoredSelectors().join(","):"";
          SEARCH_ADS_ON&&directSelectors.push(...searchSponsoredSelectors());
          SEARCH_AI_ON&&directSelectors.push(...searchAiSelectors());
          directSelectors.length&&(root||document).querySelectorAll(directSelectors.join(",")).forEach(el=>{
            if(inPaa(el)||containsResults(el))return;
            sponsoredSel&&el.matches&&el.matches(sponsoredSel)&&searchMarkSponsoredModule(el);
            googleHide(el)&&hidden++;
            collapseShell(el)
          });
          (root||document).querySelectorAll("span,div,h2,h3,section,aside,[aria-label]").forEach(el=>{
            if(hidden>24)return;
            const label=(el.getAttribute&&el.getAttribute("aria-label")||googleCleanText(el)).replace(/\s+/g,
            " ").trim(),
            isAi=SEARCH_AI_ON&&(/^(Search Labs )?AI Overview$/i.test(label)||SEARCH_IS_BRAVE&&/^(Answer with AI|AI answer|Brave AI|Brave Leo|Summarizer)$/i.test(label)),
            isAd=SEARCH_ADS_ON&&!isAi&&/^(Sponsored|Ads?|Advertisement)$/i.test(label);
            if(!isAi&&!isAd)return;
            if(inPaa(el))return;
            const lr=el.getBoundingClientRect&&el.getBoundingClientRect(),
            labelVisible=!!lr&&lr.width>=8&&lr.height>=8,
            hiddenByUs=!!(el.closest&&el.closest("#m-x-content,.uEierd,[data-google-query-id],[data-wo-google-search-cleaned]"));
            if(!labelVisible&&!hiddenByUs)return;
            const mod=googleModuleFor(el,
            isAi?"ai":"ad");
            isAd&&searchMarkSponsoredModule(mod);
            googleHide(mod)&&hidden++;
            collapseShell(mod)
          })
        }
        catch(_){

        }
        hidden&&log("google_search_cleanup",
        {
          hidden:hidden
        })
      };
      const startGoogleCleanup=()=>{
        googleCleanupSweep(document);
        let pending=!1,
        runs=0;
        try{
          woObserve(muts=>{
            if(runs>80)return;
            let useful=!1;
            for(const m of muts){
              if(m&&m.addedNodes&&m.addedNodes.length){
                useful=!0;
                break
              }

            }
            useful&&!pending&&(pending=!0,
            setTimeout(()=>{
              pending=!1,
              runs++,
              googleCleanupSweep(document)
            },
            250))
          })
        }
        catch(_){

        }
        setTimeout(()=>googleCleanupSweep(document),
        800),
        setTimeout(()=>googleCleanupSweep(document),
        1800)
      };
      let googleCleanupStarted=!1;
      const maybeStartGoogleCleanup=()=>{
        /* Run this whole-document search cleanup only on Google/Brave results pages.
           The settings toggle alone must not schedule it on unrelated sites. */
        if(googleCleanupStarted||!SEARCH_CLEANUP_HOST||!SEARCH_AI_ON&&!SEARCH_ADS_ON)return;
        googleCleanupStarted=!0,
        document.documentElement?startGoogleCleanup():woOn(document,"DOMContentLoaded",
        startGoogleCleanup,
        {
          once:!0
        })
      };
      maybeStartGoogleCleanup(),
      woOn(document,"wo-config-change",
      maybeStartGoogleCleanup)
    }
    catch(e){
      log("google_search_cleanup_failed",
      {
        error:String(e)
      })
    }
    /* Config that lands after the start fallback would miss a start-only install, so a start without
       config installs the guard dormant; every check reads WO.blockAutoplay when it runs. */
    if(!trustedMediaHost){
      let autoplayGuardInstalled=!1,
      autoplayGuardOn=!!WO.blockAutoplay,
      autoplaySweep=null;
      const installAutoplayGuard=()=>{
      if(autoplayGuardInstalled)return;
      autoplayGuardInstalled=!0;
      try{
      /* Keep intent on the selected media. An empty player gets one bounded first-play grant. */
      const autoplayApprovedMedia=new WeakSet,
      autoplayPendingPlayers=new WeakMap,
      autoplayAllowed=m=>{
        if(autoplayApprovedMedia.has(m))return!0;
        try{
          for(let p=m&&m.parentElement;p;p=p.parentElement){
            const until=autoplayPendingPlayers.get(p);
            if(!until)continue;
            autoplayPendingPlayers.delete(p);
            if(Date.now()<=until){
              autoplayApprovedMedia.add(m);
              return!0
            }
          }
        }
        catch(_){}
        return!1
      },
      approveAutoplayTarget=target=>{
        try{
          const direct=target&&target.closest&&target.closest("video,audio");
          if(direct){autoplayApprovedMedia.add(direct);return}
          const control=target&&target.closest&&target.closest("[aria-controls]"),
          controlled=control&&document.getElementById((control.getAttribute("aria-controls")||"").trim());
          if(controlled&&/^(VIDEO|AUDIO)$/.test(controlled.tagName)){
            autoplayApprovedMedia.add(controlled);
            return
          }
          const shell=controlled||playerShellFor(target);
          if(!shell)return;
          const media=shell.querySelectorAll("video,audio");
          if(1===media.length)autoplayApprovedMedia.add(media[0]);
          else if(!media.length)autoplayPendingPlayers.set(shell,Date.now()+3e4)
        }
        catch(_){}
      };
      ["click",
      "keydown",
      "pointerdown",
      "touchstart"].forEach(ev=>woOn(window,ev,
      e=>{
        if(!e||!e.isTrusted)return;
        if("keydown"===e.type&&!/^(Enter| |Spacebar|MediaPlayPause)$/.test(e.key||""))return;
        if(("click"===e.type||"pointerdown"===e.type)&&0!==e.button)return;
        approveAutoplayTarget(e.composedPath?e.composedPath()[0]:e.target)
      },
      !0));
      const tameMedia=m=>{
        try{
          if(!WO.blockAutoplay||autoplayApprovedMedia.has(m))return;
          m.autoplay=!1;
          const isFreeMutedAudio="AUDIO"===m.tagName&&!0===m.muted;
          m.paused||isFreeMutedAudio||m.pause()
        }
        catch(_){

        }

      };
      try{
        const proto=HTMLMediaElement&&HTMLMediaElement.prototype;
        if(proto&&proto.play){
          const realPlay=proto.play;
          proto.play=function(){
            const isFreeMutedAudio=this&&"AUDIO"===this.tagName&&!0===this.muted;
            if(WO.blockAutoplay&&!isFreeMutedAudio&&!autoplayAllowed(this)){
              try{
                this.pause()
              }
              catch(_){

              }
              return Promise.reject(new DOMException("Autoplay blocked by WardenOne",
              "NotAllowedError"))
            }
            return realPlay.apply(this,
            arguments)
          }

        }

      }
      catch(_){

      }
      const sweepMedia=root=>{
        try{
          if(!WO.blockAutoplay)return;
          (root||document).querySelectorAll("video[autoplay],audio[autoplay],video,audio").forEach(tameMedia)
        }
        catch(_){

        }

      };
      autoplaySweep=sweepMedia;
      document.documentElement&&sweepMedia(document);
      try{
        woObserve((muts,added,roots)=>{
          if(!WO.blockAutoplay)return;
          for(let i=0;
          i<added.length;
          i++){
            const n=added[i];
            /^(VIDEO|AUDIO)$/.test(n.tagName)&&tameMedia(n)
          }
          for(let i=0;
          i<roots.length;
          i++)sweepMedia(roots[i])
        })
      }
      catch(_){

      }
      WO.blockAutoplay&&log("resource_autoplay_on",
      {

      })
    }
    catch(_){

    }
      };
      (autoplayGuardOn||!__woConfigStore.__configReady)&&installAutoplayGuard();
      /* Switched on later: install, or wake the dormant guard and stop media that started meanwhile. */
      try{
        woOn(document,"wo-config-change",()=>{
          const on=!!WO.blockAutoplay;
          if(on&&!autoplayGuardOn)autoplayGuardInstalled?document.documentElement&&autoplaySweep&&autoplaySweep(document):installAutoplayGuard();
          autoplayGuardOn=on
        })
      }
      catch(_){

      }
    }
    if(WO.lazyLoadMedia)try{
      let io=null;
      try{
        io=__woIntersection(entries=>{
          entries.forEach(en=>{
            if(en.isIntersecting){
              const el=en.target;
              try{
                const s=el.getAttribute("data-wo-src");
                s&&(el.src=s,
                el.removeAttribute("data-wo-src"))
              }
              catch(_){

              }
              io.unobserve(el)
            }

          })
        },
        {
          rootMargin:"300px"
        })
      }
      catch(_){

      }
      const isOffscreen=el=>{
        try{
          const r=el.getBoundingClientRect();
          return r.top>innerHeight+300||r.bottom<-300
        }
        catch(_){
          return!1
        }

      },
      lazify=el=>{
        try{
          if(!el||!el.tagName)return;
          if("IMG"===el.tagName)el.getAttribute("loading")||el.setAttribute("loading",
          "lazy"),
          el.getAttribute("decoding")||el.setAttribute("decoding",
          "async");
          else if("IFRAME"===el.tagName)el.getAttribute("loading")||el.setAttribute("loading",
          "lazy")

        }
        catch(_){

        }

      },
      sweepLazy=root=>{
        try{
          (root||document).querySelectorAll("img,iframe").forEach(lazify)
        }
        catch(_){

        }

      };
      document.documentElement&&sweepLazy(document);
      try{
        woObserve((muts,added,roots)=>{
          for(let i=0;
          i<added.length;
          i++){
            const n=added[i];
            /^(IMG|IFRAME)$/.test(n.tagName)&&lazify(n)
          }
          for(let i=0;
          i<roots.length;
          i++)sweepLazy(roots[i])
        })
      }
      catch(_){

      }
      log("resource_lazyload_on",
      {

      })
    }
    catch(_){

    }
    /* DEFERRED-SOCIAL-BEGIN */
    let socialWidgetGuardInstalled=!1;
    const installSocialWidgetGuard=()=>{
      if(socialWidgetGuardInstalled||!WO.socialWidgetGuard||/(^|\.)(x\.com|twitter\.com)$/i.test(location.hostname))return;
      socialWidgetGuardInstalled=!0;
      /* After Load the provider's own script builds new frames for the embed; guarding those again undid the Load. */
      const loadedSocialProviders=new Set,
      makeSocialPlaceholder=(provider,
      restore,
      minHeight)=>{
        const holder=document.createElement("div"),
        btn=document.createElement("button");
        return holder.setAttribute("data-wo-social-placeholder",
        provider),
        holder.setAttribute("style",
        "box-sizing:border-box;display:grid;place-items:center;min-height:"+Math.max(96,
        minHeight||140)+"px;border:1px solid rgba(80,60,100,.22);border-radius:8px;background:rgba(250,250,252,.96);color:#352842;font:600 13px system-ui,sans-serif;padding:14px;text-align:center;"),
        btn.type="button",
        btn.textContent="Load "+provider+" embed",
        btn.setAttribute("style",
        "cursor:pointer;border:0;border-radius:8px;background:#3d2a52;color:#fff;font:700 13px system-ui,sans-serif;padding:9px 13px;"),
        btn.addEventListener("click",
        e=>{
          if(!e||!1!==e.isTrusted){
            if(btn.disabled)return;
            btn.disabled=!0,
            loadedSocialProviders.add(provider);
            /* The network blocks this provider until the worker allows it for this tab, so restore once it answers. */
            const load=()=>{
              try{
                restore()
              }
              catch(_){

              }
              log("loaded_social_widget",
              {
                provider:provider
              })
            };
            __woBackgroundRequest(__woSignedRequest({
              kind:"social-embed-load",
              provider:provider
            }),
            load,
            3e3)
          }

        }),
        holder.appendChild(btn),
        holder
      },
      guardSocialNode=el=>{
        try{
          if(!WO.socialWidgetGuard||!el||!el.tagName)return;
          if("SCRIPT"===el.tagName)return;
          const provider=(el=>{
            try{
              const tag=el&&el.tagName||"",
              cls=String(el&&el.className||""),
              id=String(el&&el.id||"");
              if(/twitter-(tweet|timeline)|twitter-tweet|twitter-timeline/i.test(cls))return"X";
              if(/instagram-media/i.test(cls))return"Instagram";
              if(/tiktok-embed/i.test(cls))return"TikTok";
              if(/\bfb-(post|video|page|like|share-button|comments)\b/i.test(cls+" "+id))return"Facebook";
              if("IFRAME"===tag||"SCRIPT"===tag)return(raw=>{
                try{
                  const u=toURL(raw);
                  if(!u)return"";
                  const h=u.hostname.replace(/^www\./,
                  "").toLowerCase(),
                  p=u.pathname.toLowerCase();
                  if((/(^|\.)facebook\.com$/i.test(h)||"connect.facebook.net"===h||/(^|\.)fbcdn\.net$/i.test(h))&&/plugins|sdk|xfbml|like|share|comments|embed/i.test(p+u.search))return"Facebook";
                  if("platform.twitter.com"===h||"syndication.twitter.com"===h||/(^|\.)(twitter|x)\.com$/i.test(h)&&/embed|widget|timeline|status|i\/cards/i.test(p+u.search))return"X";
                  if(/(^|\.)instagram\.com$/i.test(h)&&/embed|p\/|reel\//i.test(p+u.search))return"Instagram";
                  if(/(^|\.)tiktok\.com$/i.test(h)&&/embed|player|video/i.test(p+u.search))return"TikTok"
                }
                catch(_){

                }
                return""
              })(el.getAttribute("src")||el.src||"")
            }
            catch(_){

            }
            return""
          })(el);
          if(!provider||loadedSocialProviders.has(provider))return;
          if(el.getAttribute("data-wo-social-loaded")||el.getAttribute("data-wo-social-placeholder"))return;
          if("SCRIPT"===el.tagName)return el.setAttribute("data-wo-social-guarded",
          "1"),
          el.parentNode&&el.parentNode.removeChild(el),
          void log("blocked_social_widget",
          {
            provider:provider,
            kind:"script"
          });
          const rect=el.getBoundingClientRect&&el.getBoundingClientRect(),
          minHeight=rect&&rect.height?Math.min(360,
          Math.max(96,
          Math.round(rect.height))):140;
          if("IFRAME"===el.tagName){
            const src=el.getAttribute("src")||el.src||"",
            holder=makeSocialPlaceholder(provider,
            ()=>{
              el.setAttribute("data-wo-social-loaded",
              "1"),
              src&&el.setAttribute("src",
              src),
              holder.replaceWith(el)
            },
            minHeight);
            return src&&(el.setAttribute("data-wo-social-src",
            src),
            el.removeAttribute("src")),
            el.parentNode&&el.parentNode.replaceChild(holder,
            el),
            void log("blocked_social_widget",
            {
              provider:provider,
              kind:"iframe"
            })
          }
          const clone=el.cloneNode(!0),
          holder=makeSocialPlaceholder(provider,
          ()=>{
            clone.setAttribute&&clone.setAttribute("data-wo-social-loaded",
            "1"),
            holder.replaceWith(clone),
            (provider=>{
              try{
                const src=(provider=>({
                  Facebook:"https://connect.facebook.net/en_US/sdk.js#xfbml=1&version=v19.0",
                  X:"https://platform.twitter.com/widgets.js",
                  Instagram:"https://www.instagram.com/embed.js",
                  TikTok:"https://www.tiktok.com/embed.js"
                }
                [provider]||""))(provider);
                if(!src)return;
                const s=document.createElement("script");
                s.async=!0,
                s.src=src,
                s.setAttribute("data-wo-social-loaded",
                "1"),
                (document.head||document.documentElement).appendChild(s)
              }
              catch(_){

              }

            })(provider)
          },
          minHeight);
          el.parentNode&&el.parentNode.replaceChild(holder,
          el),
          log("blocked_social_widget",
          {
            provider:provider,
            kind:"embed"
          })
        }
        catch(_){

        }

      },
      sweepSocialWidgets=root=>{
        try{
          /* guardSocialNode tests this flag before it looks at anything else, so
             with the guard off the thirteen-selector scan below could only ever
             find work it was going to discard. */
          if(!WO.socialWidgetGuard)return;
          (root||document).querySelectorAll("iframe[src],script[src],blockquote.twitter-tweet,blockquote.instagram-media,blockquote.tiktok-embed,.fb-post,.fb-video,.fb-page,.fb-like,.fb-share-button,.fb-comments,.twitter-tweet,.twitter-timeline,.tiktok-embed").forEach(guardSocialNode)
        }
        catch(_){

        }

      };
      document.documentElement&&sweepSocialWidgets(document);
      try{
        woObserve((muts,added,roots)=>{
          /* guardSocialNode and sweepSocialWidgets both test this first, so with
             the guard off the loop below can only ever hand them work to drop. */
          if(!WO.socialWidgetGuard)return;
          for(let i=0;
          i<added.length;
          i++)guardSocialNode(added[i]);
          for(let i=0;
          i<roots.length;
          i++)if(__woFirstElementChild(roots[i]))sweepSocialWidgets(roots[i])
        })
      }
      catch(_){

      }
      log("social_widget_guard_on",
      {

      })
    };
    installSocialWidgetGuard();
    try{
      woOn(document,"wo-config-change",
      installSocialWidgetGuard)
    }
    catch(_){

    }
    /* DEFERRED-SOCIAL-END */
    if(WO.killPrefetch)try{
      /* Preload and modulepreload can supply code and data for the current page. */
      const SPEC_REL=/^(prefetch|prerender|dns-prefetch|preconnect)$/i,
      /* React 19 removes the links it rendered with an unguarded parentNode.removeChild, so taking one
         out first crashed the page (ChatGPT stopped replying). Kept for the speculationrules path. */
      reactOwned=el=>{
        try{
          return Object.keys(el).some(k=>0===k.indexOf("__react"))
        }
        catch(_){
          return!1
        }

      },
      killLink=el=>{
        try{
          if(el&&"LINK"===el.tagName){
            const rel=(el.getAttribute("rel")||"").trim();
            if(!SPEC_REL.test(rel))return;
            /* Keep the node attached for frameworks that still own it. */
            return void el.setAttribute("rel","wo-off-"+rel.toLowerCase())
          }
          el&&"SCRIPT"===el.tagName&&/speculationrules/i.test(el.type||"")&&!reactOwned(el)&&el.parentNode&&el.parentNode.removeChild(el)
        }
        catch(_){

        }

      },
      sweepLinks=root=>{
        try{
          (root||document).querySelectorAll('link[rel],script[type="speculationrules"]').forEach(killLink)
        }
        catch(_){

        }

      };
      document.documentElement&&sweepLinks(document);
      try{
        woObserve((muts,added,roots)=>{
          for(let i=0;
          i<added.length;
          i++){
            const n=added[i];
            "LINK"!==n.tagName&&"SCRIPT"!==n.tagName||killLink(n)
          }
          for(let i=0;
          i<roots.length;
          i++)sweepLinks(roots[i])
        })
      }
      catch(_){

      }
      log("resource_prefetch_off",
      {

      })
    }
    catch(_){

    }
    if(WO.throttleBackgroundTabs&&!trustedMediaHost)try{
      let pauseStyle=null;
      const setHiddenStyle=on=>{
        try{
          on?(pauseStyle||(pauseStyle=document.createElement("style"),
          pauseStyle.id="rg-bg-throttle",
          pauseStyle.textContent="*,*::before,*::after{animation-play-state:paused!important;transition:none!important;}"),
          (document.head||document.documentElement).appendChild(pauseStyle)):pauseStyle&&pauseStyle.parentNode&&pauseStyle.parentNode.removeChild(pauseStyle)
        }
        catch(_){

        }

      };
      let pausedByUs=[];
      const pauseBackgroundVideos=()=>{
        try{
          pausedByUs=[],
          document.querySelectorAll("video").forEach(v=>{
            try{
              v.paused||v.ended||(v.pause(),
              pausedByUs.push(v))
            }
            catch(_){

            }

          })
        }
        catch(_){

        }

      },
      resumeBackgroundVideos=()=>{
        try{
          pausedByUs.forEach(v=>{
            try{
              v.isConnected&&v.paused&&v.play().catch(()=>{

              })
            }
            catch(_){

            }

          }),
          pausedByUs=[]
        }
        catch(_){

        }

      },
      realRaf=window.requestAnimationFrame,
      realCaf=window.cancelAnimationFrame;
      realRaf&&(window.requestAnimationFrame=function(cb){
        return document.hidden?-setTimeout(()=>{
          try{
            cb(performance.now())
          }
          catch(_){

          }

        },
        500)-1:realRaf.call(window,
        cb)
      },
      window.cancelAnimationFrame=function(id){
        if(!("number"==typeof id&&id<0))return realCaf?realCaf.call(window,
        id):void 0;
        clearTimeout(-id-1)
      });
      const onVis=()=>{
        const hidden=document.hidden;
        setHiddenStyle(hidden),
        hidden?pauseBackgroundVideos():resumeBackgroundVideos()
      };
      woOn(document,"visibilitychange",
      onVis,
      !0),
      onVis(),
      log("resource_bgthrottle_on",
      {

      })
    }
    catch(_){

    }
    if(WO.deAmp)try{
      const findCanonical=()=>{
        try{
          const html=document.documentElement;
          let isAmpDoc=!1;
          try{
            if(html){
              const names=html.getAttributeNames?html.getAttributeNames():[];
              isAmpDoc=-1!==names.indexOf("amp")||names.some(n=>9889===n.charCodeAt(0))
            }

          }
          catch(_){

          }
          if(!isAmpDoc)return null;
          const can=document.querySelector('link[rel="canonical"]');
          if(can&&can.href){
            const target=new URL(can.href,
            location.href);
            if(/^https?:$/.test(target.protocol)&&target.href!==location.href)return target.href
          }

        }
        catch(_){

        }
        return null
      },
      goCanonical=()=>{
        const url=findCanonical();
        /* A canonical page that keeps sending the visitor back to this AMP page must not loop: after two redirects from
           the same AMP page within 30 seconds, stay. */
        if(url){
          try{
            const seenKey="__woDeAmpFrom",
            seen=String(sessionStorage.getItem(seenKey)||"").split("\n"),
            recent=seen[0]===location.href&&Date.now()-Number(seen[1])<3e4,
            count=recent?Number(seen[2])||1:0;
            if(count>=2)return;
            sessionStorage.setItem(seenKey,
            location.href+"\n"+(recent?seen[1]:Date.now())+"\n"+(count+1))
          }
          catch(_){

          }
        }
        if(url){
          log("deamp_redirect",
          {
            to:url
          });
          try{
            location.replace(url)
          }
          catch{
            location.href=url
          }

        }

      };
      document.querySelector('link[rel="canonical"]')?goCanonical():woOn(document,"DOMContentLoaded",
      goCanonical,
      {
        once:!0
      });
      const deAmpUrl=href=>{
        try{
          /* Both forms need the letters "amp" in the link or the page address; the URL parser can only produce them
             from a % escape or a non ASCII host. Skipping new URL for the rest matters on pages with thousands of links. */
          if(!/amp/i.test(location.href)&&!/amp|%|[^\x00-\x7f]/i.test(String(href==null?"":href).replace(/[\t\n\r]/g,"")))return null;
          const u=new URL(href,
          location.href),
          m=u.pathname.match(/\/amp\/s\/(.+)$/);
          if(/(^|\.)google\.[a-z.]+$/i.test(u.hostname)&&m){
            const real=decodeURIComponent(m[1]);
            return real.startsWith("http")?real:"https://"+real
          }
          if(/(^|\.)ampproject\.org$/i.test(u.hostname)){
            const mm=u.pathname.match(/\/c\/s\/(.+)$/);
            if(mm){
              const real=decodeURIComponent(mm[1]);
              return real.startsWith("http")?real:"https://"+real
            }

          }
          return null
        }
        catch(_){
          return null
        }

      },
      fixLinks=root=>{
        try{
          (root||document).querySelectorAll("a[href]").forEach(a=>{
            const fixed=deAmpUrl(a.getAttribute("href"));
            fixed&&a.setAttribute("href",
            fixed)
          })
        }
        catch(_){

        }

      };
      __woAfterParse(()=>fixLinks(document));
      try{
        woObserve((muts,added,roots)=>{
          for(let i=0;
          i<added.length;
          i++){
            const n=added[i];
            if("A"!==n.tagName)continue;
            const fx=deAmpUrl(n.getAttribute&&n.getAttribute("href"));
            fx&&n.setAttribute("href",
            fx)
          }
          for(let i=0;
          i<roots.length;
          i++)if(__woFirstElementChild(roots[i]))fixLinks(roots[i])
        })
      }
      catch(_){

      }
      log("deamp_on",
      {

      })
    }
    catch(_){

    }
    __woHiddenStyle.report=host=>log("blocked_hidden_script",{matched:host,place:"style"});
    null!==__woHiddenStyle.host&&__woHiddenStyle.report(__woHiddenStyle.host);
    if(WO.behavioralScan||WO.xssBehaviorGuard||WO.fingerprintProbeDetection)try{
      const here=regDomain(location.hostname),
      fullHost=location.hostname.toLowerCase(),
      /* Skip baseline scoring on these exact site boundaries and do not score their CDN requests as exfiltration.
         XSS checks may still observe executable reflections; URL text alone is not evidence. */
      BEHAVE_REPUTABLE_SITES=new Set(["google.com",
      "google.co.uk",
      "googleapis.com",
      "gstatic.com",
      "googleusercontent.com",
      "googlevideo.com",
      "googletagmanager.com",
      "google-analytics.com",
      "gvt1.com",
      "gvt2.com",
      "ggpht.com",
      "withgoogle.com",
      "android.com",
      "youtube.com",
      "youtu.be",
      "youtube-nocookie.com",
      "ytimg.com",
      "x.com",
      "twitter.com",
      "twimg.com",
      "facebook.com",
      "fbcdn.net",
      "fb.com",
      "messenger.com",
      "meta.com",
      "instagram.com",
      "cdninstagram.com",
      "whatsapp.com",
      "whatsapp.net",
      "threads.net",
      "threads.com",
      "reddit.com",
      "redd.it",
      "redditstatic.com",
      "redditmedia.com",
      "linkedin.com",
      "licdn.com",
      "tiktok.com",
      "tiktokcdn.com",
      "tiktokv.com",
      "ttwstatic.com",
      "pinterest.com",
      "pinimg.com",
      "snapchat.com",
      "sc-static.net",
      "tumblr.com",
      "discord.com",
      "discordapp.com",
      "discordapp.net",
      "discord.gg",
      "discordcdn.com",
      "twitch.tv",
      "ttvnw.net",
      "jtvnw.net",
      "twitchcdn.net",
      "twitchsvc.net",
      "telegram.org",
      "t.me",
      "microsoft.com",
      "microsoftonline.com",
      "microsoft365.com",
      "msn.com",
      "bing.com",
      "live.com",
      "office.com",
      "office365.com",
      "sharepoint.com",
      "onmicrosoft.com",
      "msftauth.net",
      "msauth.net",
      "windows.net",
      "azureedge.net",
      "azure.com",
      "skype.com",
      "xbox.com",
      "apple.com",
      "icloud.com",
      "mzstatic.com",
      "cdn-apple.com",
      "amazon.com",
      "amazon.co.uk",
      "amazonaws.com",
      "media-amazon.com",
      "ssl-images-amazon.com",
      "images-amazon.com",
      "amazontrust.com",
      "amazonpay.com",
      "amzn.com",
      "primevideo.com",
      "ebay.com",
      "ebay.co.uk",
      "ebayimg.com",
      "ebaystatic.com",
      "etsy.com",
      "etsystatic.com",
      "netflix.com",
      "nflxvideo.net",
      "nflximg.net",
      "nflxext.com",
      "nflxso.net",
      "spotify.com",
      "spotifycdn.com",
      "scdn.co",
      "soundcloud.com",
      "sndcdn.com",
      "paypal.com",
      "paypalobjects.com",
      "stripe.com",
      "stripe.network",
      "github.com",
      "githubusercontent.com",
      "githubassets.com",
      "github.io",
      "gitlab.com",
      "stackoverflow.com",
      "stackexchange.com",
      "sstatic.net",
      "wikipedia.org",
      "wikimedia.org",
      "wikidata.org",
      "mozilla.org",
      "mozilla.net",
      "cloudflare.com",
      "cloudflare.net",
      "cloudflareinsights.com",
      "akamai.net",
      "akamaihd.net",
      "akamaized.net",
      "akamaiedge.net",
      "edgekey.net",
      "edgesuite.net",
      "fastly.net",
      "fastlylb.net",
      "cloudfront.net",
      "jsdelivr.net",
      "unpkg.com",
      "bootstrapcdn.com",
      "jquery.com",
      "typekit.net",
      "fontawesome.com",
      "gravatar.com",
      "wp.com",
      "wordpress.com",
      "wordpress.org",
      "zoom.us",
      "slack.com",
      "slack-edge.com",
      "dropbox.com",
      "dropboxusercontent.com",
      "dropboxstatic.com",
      "notion.so",
      "figma.com",
      "canva.com",
      "atlassian.com",
      "atlassian.net",
      "trello.com",
      "yahoo.com",
      "yimg.com",
      "duckduckgo.com",
      "ecosia.org",
      "brave.com",
      "proton.me",
      "protonmail.com",
      "bbc.co.uk",
      "bbc.com",
      "bbci.co.uk",
      "steampowered.com",
      "steamstatic.com",
      "steamcommunity.com",
      "epicgames.com",
      "roblox.com",
      "rbxcdn.com",
      "nintendo.com",
      "playstation.com",
      "battle.net",
      "blizzard.com",
      "ea.com",
      "ubisoft.com"]),
      BEHAVE_SHARED_TENANT_SUFFIXES=["github.io",
      "amazonaws.com",
      "cloudfront.net",
      "pages.dev",
      "netlify.app",
      "vercel.app",
      "web.app",
      "firebaseapp.com",
      "workers.dev",
      "herokuapp.com"],
      isSharedTenantHost=host=>{
        const h=String(host||"").toLowerCase().replace(/^\.+|\.+$/g,
        "");
        return BEHAVE_SHARED_TENANT_SUFFIXES.some(suffix=>h!==suffix&&h.endsWith("."+suffix))
      },
      isReputableBehaveHost=host=>{
        try{
          if(isSharedTenantHost(host))return!1;
          const s=SITE_BOUNDARY.site(host);
          return!!s&&BEHAVE_REPUTABLE_SITES.has(s)
        }
        catch(_){
          return!1
        }

      };
      const baselineBehaviorOn=!!WO.behavioralScan&&!isReputableBehaveHost(fullHost);
      if(here&&"localhost"!==here&&!/^\d+\.\d+\.\d+\.\d+$/.test(fullHost)&&(baselineBehaviorOn||WO.xssBehaviorGuard)){
        let score=0;
        const reasons=[],
        seenSignals=new Set,
        behaveStartedAt=Date.now(),
        /* Require site-identity evidence alongside generic behavior signals before warning or learning a domain. Known
           logger matches stand alone. */
        BEHAVE_HARD_KEYS=["known-logger",
        "known-logger-event",
        "xss-reflection"],
        BEHAVE_IDENTITY_KEYS=["known-logger",
        "known-logger-event",
        "new-domain",
        "young-domain",
        "random-host",
        "abuse-tld",
        "shortener-domain",
        "phishing-page"],
        hasSignalIn=keys=>keys.some(k=>seenSignals.has(k)),
        /* A Caution notice says to review the page before sharing anything, so it waits for a field
        to share it in. Parked and landing pages on brand-new domains offer none. */
        BEHAVE_ENTRY_SELECTOR="input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),textarea,[contenteditable]:not([contenteditable=false])",
        pageOffersEntry=()=>{
          try{
            return!!document.querySelector(BEHAVE_ENTRY_SELECTOR)
          }
          catch(_){
            return!0
          }

        };
        let lastWarnBand=0,
        xssRiskPoints=0,
        establishedDomain=!1,
        ageChecked=!baselineBehaviorOn,
        entryFocused=!1,
        entryWatchArmed=!1;
        const armEntryWatch=()=>{
          entryWatchArmed||(entryWatchArmed=!0,
          woOn(document,"focusin",
          e=>{
            try{
              const t=e.composedPath?e.composedPath()[0]:e.target;
              t&&t.matches&&t.matches(BEHAVE_ENTRY_SELECTOR)&&(entryFocused=!0,
              maybeWarn())
            }
            catch(_){

            }

          },
          !0))
        };
        const riskLevel=()=>score>=100?"Dangerous":score>=60?"Suspicious":score>=30?"Caution":"Safe",
        riskBand=()=>score>=100?3:score>=60?2:score>=30?1:0,
        updatePageRisk=key=>{
          try{
            const risk=WO.__pageRisk||{

            };
            risk.behavioralScore=score,
            risk.behavioralLevel=riskLevel(),
            risk.behavioralReasons=reasons.slice(0,
            10),
            "new-domain"===key&&(risk.newDomain=!0),
            "young-domain"===key&&(risk.youngDomain=!0),
            WO.__pageRisk=risk
          }
          catch(_){

          }

        },
        addSignal=(pts,
        why,
        key)=>{
          const sigKey=key||why;
          seenSignals.has(sigKey)||(seenSignals.add(sigKey),
          score+=pts,
          reasons.includes(why)||reasons.push(why),
          updatePageRisk(sigKey),
          maybeWarn())
        },
        addXssSignal=(pts,
        why,
        key)=>{
          const sigKey=key||why;
          seenSignals.has(sigKey)||(xssRiskPoints+=pts,
          addSignal(pts,
          why,
          sigKey))
        };
        if(baselineBehaviorOn){
          const knownLogger=(WO.grabberDomains||[]).find(d=>here===d||here.endsWith("."+d));
          knownLogger&&addSignal(100,
          "Known IP logger domain ("+knownLogger+")",
          "known-logger");
          try{
            const nav=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];
            nav&&nav.redirectCount>=2&&addSignal(20,
            "Multiple redirects before this page loaded",
            "multi-redirect")
          }
          catch(_){

          }
          /(^|\.)(bit\.ly|bitly\.com|tinyurl\.com|is\.gd|t\.co|short\.io|rebrand\.ly|rebrandly\.com|rb\.gy|cutt\.ly|tiny\.cc|v\.gd|ow\.ly|buff\.ly|shorturl\.at|bl\.ink|soo\.gd|lnkd\.in)$/i.test(here)&&addSignal(20,
          "Known URL shortener domain",
          "shortener-domain"),
          (s=>{
            if(s.length<8)return!1;
            const digits=(s.match(/\d/g)||[]).length,
            hexish=/^[a-f0-9]{12,}$/i.test(s),
            noVowelRun=/[bcdfghjklmnpqrstvwxz]{6,}/i.test(s),
            manyDigits=digits>=.35*s.length&&digits>=4;
            return hexish||noVowelRun||manyDigits
          })(here.split(".")[0]||"")&&addSignal(10,
          "Random-looking domain name",
          "random-host"),
          /\.(cfd|sbs|top|xyz|click|link|live|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol|skin|bar|fit)$/i.test(fullHost)&&addSignal(10,
          "Throwaway-style TLD",
          "abuse-tld"),
          ((fullHost.match(/-/g)||[]).length>=3||fullHost.length>=40)&&addSignal(10,
          "Unusually long / hyphenated host",
          "long-host")
        }
        const xssGuardOn=()=>!!WO.xssBehaviorGuard,
        xssEntityDecode=value=>String(value||"").replace(/&amp;?/gi,
        "&").replace(/&lt;?/gi,
        "<").replace(/&gt;?/gi,
        ">").replace(/&quot;?/gi,
        '"').replace(/&apos;?|&#0*39;?/gi,
        "'").replace(/&colon;?/gi,
        ":").replace(/&#(?:x([0-9a-f]{1,6})|([0-9]{1,7}));?/gi,
        (all,
        hex,
        dec)=>{
          try{
            const code=parseInt(hex||dec,
            hex?16:10);
            return code>=0&&code<=1114111?String.fromCodePoint(code):all
          }
          catch(_){
            return all
          }

        }),
        xssDecodeVariants=(value,
        requestedLimit=4096)=>{
          const limit=Math.max(1,
          Math.min(65536,
          Number(requestedLimit)||4096)),
          out=[],
          seen=new Set,
          add=item=>{
            const text=String(item||"").slice(0,
            limit);
            text&&!seen.has(text)&&(seen.add(text),
            out.push(text))
          };
          let current=String(value||"").slice(0,
          limit);
          for(let i=0;
          i<3&&current;
          i++){
            add(current),
            add(xssEntityDecode(current));
            let next=current.replace(/%u([0-9a-f]{4})/gi,
            (all,
            code)=>String.fromCharCode(parseInt(code,
            16))).replace(/\+/g,
            " ");
            try{
              next=decodeURIComponent(next)
            }
            catch(_){

            }
            if(next===current)break;
            current=next
          }
          return out
        },
        xssUrlShape=value=>{
          const text=xssEntityDecode(value).replace(/[\u0000-\u001f\u007f]+/g,
          " ");
          return/<\s*\/?\s*script\b/i.test(text)||/<\s*(?:img|svg|iframe|object|embed|video|audio|body|input|details|marquee|math)\b/i.test(text)||/<\s*[a-z][^>]{0,320}\s+on[a-z]{2,30}\s*=/i.test(text)||/\b(?:onerror|onload|onclick|onfocus|onmouseover|onpointerover|onanimationstart|ontoggle)\s*=/i.test(text)||/(?:^|[\s"'=])(javascript\s*:|data\s*:\s*text\/html)/i.test(text)||/["'`]\s*;[\s\S]{0,120}\b(?:alert|confirm|prompt|eval|fetch|setTimeout|setInterval)\s*\(/i.test(text)
        },
        xssExecutableShape=value=>{
          const raw=String(value||"").slice(0,
          65536);
          if(/^\s*(?:on[a-z]{2,30}|srcdoc)\s*=/i.test(raw)||/<\s*\/?\s*script\b/i.test(raw)||/<\s*[a-z][^>]{0,800}\s+on[a-z]{2,30}\s*=/i.test(raw))return!0;
          const tags=raw.match(/<[^>]{1,1200}>/g)||[];
          return tags.some(tag=>/(?:\s|^)(?:href|src|action|formaction|xlink:href|srcdoc)\s*=\s*["']?\s*(?:javascript\s*:|data\s*:\s*text\/html)/i.test(xssEntityDecode(tag)))||/^(?:\s*)(?:href|src|action|formaction|xlink:href|srcdoc)\s*=\s*(?:javascript\s*:|data\s*:\s*text\/html)/i.test(xssEntityDecode(raw))
        },
        xssCodeShape=value=>/(?:\b(?:return|throw|function|eval|alert|confirm|prompt|fetch|import)\b|\b(?:window|document|globalthis|location)\s*(?:\.|\[)|\b[a-z_$][\w$]*(?:\.[\w$]+)*\s*\(|=>|[;{}])/i.test(String(value||"")),
        xssGenericDerivedHandler=value=>/^(?:this\.(?:remove|blur|focus)\s*\(\s*\)|this\.(?:onerror|onload)\s*=\s*null|event\.preventDefault\s*\(\s*\)|return\s+false|void\s+0)\s*;?$/i.test(String(value||"").trim()),
        xssComparable=(value,
        limit=4096)=>String(value||"").toLowerCase().replace(/\s+/g,
        " ").trim().slice(0,
        limit),
        xssDocumentationContext=()=>{
          try{
            return isReputableBehaveHost(fullHost)||/(?:^|\.)(?:developer|developers|docs|learn)\./i.test(fullHost)||/(?:^|\/)(?:docs?|documentation|reference|examples?|tutorials?|playground|security-research|xss)(?:\/|$)/i.test(location.pathname||"")
          }
          catch(_){
            return!1
          }

        },
        xssTrustedDocumentationContext=()=>{
          try{
            return/^(?:developer\.mozilla\.org|developer\.chrome\.com|developers\.google\.com|learn\.microsoft\.com|docs\.github\.com|developer\.apple\.com|web\.dev|codepen\.io|jsfiddle\.net|codesandbox\.io|localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)$/i.test(fullHost)
          }
          catch(_){
            return!1
          }

        },
        xssBenignDocumentationCode=value=>/^\s*return\s+(?:true|false|null|undefined|-?\d+(?:\.\d+)?|"[^"\r\n]{0,256}"|'[^'\r\n]{0,256}')\s*;?\s*$/i.test(String(value||""));
        let xssUrlEvidence=!1,
        ensureXssSinkWrappers=()=>{

        },
        xssMessageOriginGetter=null,
        xssMessageOriginTracking=!1,
        xssMessageDataGetterInstalled=!1,
        xssLocationKey="",
        xssWindowNameKey="";
        /* Cache sink verdicts by value/sink/filter until the source generation changes (PERF-11).
           Refresh URL/name sources only when changed or evicted; test containment before decoding. */
        let xssSourceGeneration=0,
        xssStaticSourcesEvicted=!1,
        xssVerdictMemoGeneration=-1,
        xssVerdictMemoChars=0,
        xssFilterIdNext=1;
        const xssSources=[],
        xssSourceKeys=new Set,
        xssVerdictMemo=new Map,
        xssFilterIds=new WeakMap,
        XSS_VERDICT_MEMO_ENTRIES=24,
        XSS_VERDICT_MEMO_CHARS=524288,
        xssVerdictMemoFor=()=>{
          xssVerdictMemoGeneration!==xssSourceGeneration&&(xssVerdictMemo.clear(),
          xssVerdictMemoChars=0,
          xssVerdictMemoGeneration=xssSourceGeneration);
          return xssVerdictMemo
        },
        xssVerdictMemoKey=(sourceFilter,kind,sink,raw)=>{
          let id=0;
          if("function"==typeof sourceFilter){
            id=xssFilterIds.get(sourceFilter);
            id||(id=xssFilterIdNext++,
            xssFilterIds.set(sourceFilter,id))
          }
          return String(kind)+""+String(sink||"")+""+id+""+raw
        },
        rememberXssVerdict=(memo,key,verdict)=>{
          while(memo.size>=XSS_VERDICT_MEMO_ENTRIES||xssVerdictMemoChars+key.length>XSS_VERDICT_MEMO_CHARS&&memo.size){
            const oldest=memo.keys().next().value;
            xssVerdictMemoChars-=oldest.length,
            memo.delete(oldest)
          }
          memo.set(key,verdict),
          xssVerdictMemoChars+=key.length
        },
        xssInertScriptNodes=new WeakSet,
        xssMessageOriginRead=new WeakSet,
        xssMessageWeakSeen=new WeakSet,
        XSS_MESSAGE_SOURCE_TTL=1e4,
        xssWindowMessageEvent=event=>{
          try{
            if(!event)return!1;
            if(event.target===window||event.currentTarget===window)return!0;
            const source=event.source;
            return!!source&&"function"==typeof source.postMessage&&!("start"in source)&&!("scriptURL"in source)
          }
          catch(_){
            return!1
          }

        },
        xssMeaningful=value=>{
          const text=xssComparable(value);
          return!!text&&/[a-z0-9<>{}()[\]="'`:;\/]/i.test(text)&&(text.length>=12||xssUrlShape(text)||xssExecutableShape(text)||xssCodeShape(text))
        },
        removeXssSources=predicate=>{
          for(let index=xssSources.length-1;
          index>=0;
          index--){
            const candidate=xssSources[index];
            if(!predicate(candidate))continue;
            xssSources.splice(index,
            1),
            candidate&&xssSourceKeys.delete(candidate.sourceKey),
            xssSourceGeneration++
          }
        },
        pruneExpiredXssSources=()=>{
          const cutoff=Date.now()-XSS_MESSAGE_SOURCE_TTL;
          removeXssSources(candidate=>"postMessage event.data"===candidate.source&&candidate.createdAt<cutoff)
        },
        xssMessageOriginWasRead=candidate=>{
          try{
            return!!(candidate&&candidate.messageEvent&&xssMessageOriginRead.has(candidate.messageEvent))
          }
          catch(_){
            return!1
          }

        },
        xssTenantBoundary=host=>{
          const h=String(host||"").toLowerCase().replace(/^\.+|\.+$/g,
          "");
          for(const suffix of BEHAVE_SHARED_TENANT_SUFFIXES)if(h!==suffix&&h.endsWith("."+suffix)){
            if("amazonaws.com"===suffix)return h;
            const prefix=h.slice(0,
            -(suffix.length+1)).split(".").filter(Boolean),
            tenant=prefix[prefix.length-1]||"";
            return tenant?tenant+"."+suffix:h
          }
          return SITE_BOUNDARY.site(h)
        },
        xssOriginsSameSite=(left,
        right)=>{
          try{
            if(left===right)return!0;
            const leftSite=xssTenantBoundary(new URL(left).hostname),
            rightSite=xssTenantBoundary(new URL(right).hostname);
            return!!leftSite&&leftSite===rightSite
          }
          catch(_){
            return!1
          }

        },
        addXssSourceCandidate=(value,
        source,
        meta)=>{
          const text=String(value||"").trim().slice(0,
          4096),
          comparable=xssComparable(text),
          untrustedMessage=!!(meta&&meta.untrustedMessage),
          initialMarkupEligible=/^(?:location\.search|location\.pathname|document\.referrer)$/.test(String(source||"")),
          executableShape=xssUrlShape(text)||xssExecutableShape(text),
          codeShape=xssCodeShape(text),
          payloadShape=!!(meta&&meta.payloadShape),
          sourceKey=String(source||"source")+"|"+comparable+"|"+(untrustedMessage?"untrusted":"other")+"|"+(payloadShape?"payload":"plain");
          if(!xssMeaningful(text))return;
          if(xssSourceKeys.has(sourceKey)){
            const existing=xssSources.find(candidate=>candidate.sourceKey===sourceKey);
            existing&&"postMessage event.data"===existing.source&&(existing.createdAt=Date.now(),
            existing.messageEvent=meta&&meta.messageEvent||existing.messageEvent);
            return
          }
          if(xssSources.length>=96){
            const oldest=xssSources.shift();
            oldest&&(xssSourceKeys.delete(oldest.sourceKey),
            /^(?:location\.|window\.name$)/.test(String(oldest.source||""))&&(xssStaticSourcesEvicted=!0))
          }
          xssSourceGeneration++,
          xssSourceKeys.add(sourceKey),
          xssSources.push({
            text:text,
            comparable:comparable,
            source:String(source||"source").slice(0,
            48),
            untrustedMessage:untrustedMessage,
            initialMarkupEligible:initialMarkupEligible,
            executableShape:executableShape,
            codeShape:codeShape,
            payloadShape:payloadShape,
            createdAt:Date.now(),
            messageEvent:meta&&meta.messageEvent||null,
            sourceKey:sourceKey
          })
        },
        registerXssSource=(value,
        source,
        urlSource=!1,
        meta)=>{
          if(!xssGuardOn()||"string"!=typeof value)return;
          let shaped=!1;
          xssDecodeVariants(value,
          65536).forEach(variant=>{
            const variantShaped=xssUrlShape(variant),
            variantMeta=Object.assign({

            },
            meta||{

            },
            {
              payloadShape:!!(meta&&meta.payloadShape||variantShaped)
            });
            addXssSourceCandidate(variant,
            source,
            variantMeta),
            variantShaped&&(shaped=!0);
            const event=variant.match(/\b(on[a-z]{2,30})\s*=\s*(?:"([^"]{4,4096})"|'([^']{4,4096})'|([^\s"'<>`]{4,1024}))/i),
            eventValue=event&&(event[2]||event[3]||event[4]||""),
            scheme=variant.match(/(?:javascript\s*:|data\s*:\s*text\/html)[\s\S]{0,1024}/i),
            scriptBody=variant.match(/<\s*script\b[^>]*>([\s\S]{4,2048}?)<\s*\/\s*script\s*>/i),
            scriptSrc=variant.match(/<\s*script\b[^>]*\ssrc\s*=\s*(?:"([^"]{4,2048})"|'([^']{4,2048})'|([^\s>]{4,2048}))/i),
            breakout=variant.match(/["'`]\s*;[\s\S]{0,256}\b(?:alert|confirm|prompt|eval|fetch|setTimeout|setInterval|Function)\s*\([^)]{0,1024}\)[\s\S]{0,128}/i);
            event&&(addXssSourceCandidate(event[0],
            source,
            variantMeta),
            xssGenericDerivedHandler(eventValue)||
            addXssSourceCandidate(eventValue,
            source,
            variantMeta)),
            scriptBody&&addXssSourceCandidate(scriptBody[1],
            source,
            variantMeta),
            scriptSrc&&addXssSourceCandidate(scriptSrc[1]||scriptSrc[2]||scriptSrc[3],
            source,
            variantMeta),
            breakout&&addXssSourceCandidate(breakout[0],
            source,
            variantMeta),
            scheme&&(addXssSourceCandidate(scheme[0],
            source,
            variantMeta),
            addXssSourceCandidate(scheme[0].replace(/^\s*(?:javascript\s*:|data\s*:\s*text\/html\s*,?)/i,
            ""),
            source,
            variantMeta))
          }),
          urlSource&&shaped&&!xssUrlEvidence&&(xssUrlEvidence=!0,
          xssDocumentationContext()||addXssSignal(15,
          "Script-like data appeared in the navigation URL",
          "xss-url-payload"));
          try{ensureXssSinkWrappers()}catch(_){ }
        },
        registerHashParts=(raw,
        source,
        urlSource)=>{
          const value=String(raw||"").replace(/^#/,
          "");
          registerXssSource(value,
          source,
          urlSource),
          value.split(/[&;]/).slice(0,
          24).forEach(part=>registerXssSource(part.replace(/^[^=]*=/,
          ""),
          source,
          urlSource))
        },
        registerUrlObject=(url,
        source)=>{
          try{
            url.searchParams.forEach(value=>registerXssSource(value,
            source,
            !0)),
            registerXssSource(String(url.search||"").replace(/^\?/,
            ""),
            source,
            !0),
            registerHashParts(url.hash,
            source.includes("referrer")?"document.referrer":"location.hash",
            !0)
          }
          catch(_){

          }

        },
        registerLocationSources=force=>{
          try{
            const current=new URL(location.href);
            if(current.href!==xssLocationKey){
              xssLocationKey=current.href,
              xssUrlEvidence=!1,
              removeXssSources(candidate=>/^location\./.test(String(candidate&&candidate.source||"")))
            }
            else if(!force)return;
            registerUrlObject(current,
            "location.search"),
            String(current.pathname||"").split("/").slice(0,
            24).forEach(value=>{
              xssDecodeVariants(value).some(xssUrlShape)&&registerXssSource(value,
              "location.pathname",
              !0)
            })
          }
          catch(_){

          }

        },
        registerMessageData=(value,
        meta)=>{
          const seen=new WeakSet;
          let count=0;
          const visit=(item,
          depth)=>{
            if(count>=16)return;
            if("string"==typeof item)return count++,
            void registerXssSource(item,
            "postMessage event.data",
            !1,
            meta);
            if(!item||"object"!=typeof item||depth>=2||seen.has(item))return;
            seen.add(item);
            let keys=[];
            try{keys=Object.keys(item).slice(0,16)}catch(_){return}
            keys.forEach(key=>{
              try{visit(item[key],depth+1)}catch(_){ }
            })
          };
          visit(value,
          0)
        },
        refreshMutableXssSources=()=>{
          pruneExpiredXssSources();
          const evicted=xssStaticSourcesEvicted;
          xssStaticSourcesEvicted=!1,
          registerLocationSources(evicted);
          try{
            const currentName=String(window.name||"");
            if(currentName!==xssWindowNameKey)xssWindowNameKey=currentName,
            removeXssSources(candidate=>"window.name"===String(candidate&&candidate.source||"")),
            registerXssSource(currentName,
            "window.name");
            else evicted&&registerXssSource(currentName,
            "window.name")
          }catch(_){ }
        },
        xssExecutableScriptText=value=>{
          const raw=String(value||"").slice(0,
          65536),
          out=[];
          let quote="",
          escaped=!1,
          lineComment=!1,
          blockComment=!1;
          for(let i=0;
          i<raw.length;
          i++){
            const ch=raw[i],
            next=raw[i+1]||"";
            if(lineComment){
              if("\n"===ch||"\r"===ch)lineComment=!1,
              out.push(ch);
              else out.push(" ");
              continue
            }
            if(blockComment){
              if("*"===ch&&"/"===next)blockComment=!1,
              out.push(" "),
              out.push(" "),
              i++;
              else out.push(" ");
              continue
            }
            if(quote){
              if(escaped)escaped=!1;
              else if("\\"===ch)escaped=!0;
              else if(ch===quote)quote="";
              out.push(" ");
              continue
            }
            if("/"===ch&&"/"===next)lineComment=!0,
            out.push(" "),
            out.push(" "),
            i++;
            else if("/"===ch&&"*"===next)blockComment=!0,
            out.push(" "),
            out.push(" "),
            i++;
            else if("'"===ch||'"'===ch||"`"===ch)quote=ch,
            out.push(" ");
            else out.push(ch)
          }
          return out.join("")
        },
        xssCandidateInExecutableScript=(raw,
        candidate)=>{
          if(!candidate||!candidate.text)return!1;
          const executable=xssComparable(xssExecutableScriptText(raw),
          65536);
          return xssDecodeVariants(candidate.text).some(variant=>{
            const comparable=xssComparable(variant,
            4096);
            if(comparable.length>=4&&executable.includes(comparable))return!0;
            const breakout=String(variant||"").match(/^[^"'`]{0,64}["'`]([\s\S]{4,1024})$/);
            if(breakout){
              const tail=xssComparable(breakout[1].replace(/(?:\/\/|\/\*)[\s\S]*$/,
              ""),
              1024);
              if(tail.length>=8&&xssCodeShape(tail)&&executable.includes(tail))return!0
            }
            const atoms=String(variant||"").match(/\b(?:alert|confirm|prompt|eval|fetch|setTimeout|setInterval|Function)\s*\([^)]{0,512}\)/gi)||[];
            return atoms.some(atom=>{
              const code=xssComparable(atom,
              1024);
              return code.length>=8&&executable.includes(code)
            })
          })
        },
        /* Score reflected code only when it is executable-shaped and lands in an executable position, outside string
           literals. */
        xssCodeSinkCandidate=(candidate,
        raw)=>!!(candidate&&(candidate.codeShape||candidate.payloadShape||candidate.executableShape||candidate.untrustedMessage)&&xssCandidateInExecutableScript(raw,
        candidate)),
        /* A script-URL source must control the destination. Query-only tracking or cache values cannot select the script
           origin. */
        xssScriptOriginSpan=value=>{
          const raw=String(value||"").trim();
          if(/^(?:javascript\s*:|data\s*:|blob\s*:|vbscript\s*:)/i.test(raw))return raw.length;
          const authority=raw.match(/^[a-z][a-z0-9+.\-]{0,30}:\/\/[^\/?#]*|^\/\/[^\/?#]*/i);
          return authority?authority[0].length:0
        },
        xssScriptSrcCandidate=(candidate,
        raw)=>{
          if(!candidate||!candidate.text)return!1;
          const value=String(raw||"").trim(),
          haystack=xssComparable(value,
          65536),
          originEnd=xssComparable(value.slice(0,
          xssScriptOriginSpan(value)),
          65536).length;
          return xssDecodeVariants(candidate.text).some(variant=>{
            const needle=xssComparable(variant,
            4096);
            if(needle.length<8)return!1;
            const at=haystack.indexOf(needle);
            return at>=0&&at<=originEnd
          })
        },
        xssActiveHtmlMarkup=value=>{
          const raw=String(value||"").slice(0,
          65536),
          lower=raw.toLowerCase(),
          out=[],
          rawTextTags=new Set(["textarea",
          "title",
          "style",
          "xmp",
          "iframe",
          "noembed",
          "noframes",
          "noscript",
          "plaintext",
          "script"]),
          add=text=>{
            text&&out.push(text)
          },
          tagEnd=start=>{
            let quote="";
            for(let index=start+1;
            index<raw.length&&index-start<=8192;
            index++){
              const ch=raw[index];
              if(quote){
                ch===quote&&(quote="");
                continue
              }
              if('"'===ch||"'"===ch){
                quote=ch;
                continue
              }
              if(">"===ch)return index
            }
            return-1
          };
          if(!raw.includes("<"))return raw;
          let cursor=0,
          templateDepth=0;
          while(cursor<raw.length){
            const start=raw.indexOf("<",
            cursor);
            if(start<0)break;
            if(raw.startsWith("<!--",
            start)){
              const commentEnd=raw.indexOf("-->",
              start+4);
              if(commentEnd<0)break;
              cursor=commentEnd+3;
              continue
            }
            const end=tagEnd(start);
            if(end<0)break;
            const tag=raw.slice(start,
            end+1),
            match=tag.match(/^<\s*(\/?)\s*([a-z0-9:-]+)\b/i);
            if(!match){
              cursor=start+1;
              continue
            }
            const closing=!!match[1],
            name=String(match[2]||"").toLowerCase();
            if("template"===name){
              if(closing){
                templateDepth?templateDepth--:add(tag)
              }
              else templateDepth++;
              cursor=end+1;
              continue
            }
            const active=!templateDepth;
            active&&add(tag);
            if(!closing&&rawTextTags.has(name)){
              if("plaintext"===name)break;
              const closeStart=lower.indexOf("</"+name,
              end+1);
              if(closeStart<0){
                active&&"script"===name&&add(raw.slice(end+1));
                break
              }
              const closeEnd=tagEnd(closeStart);
              if(closeEnd<0)break;
              active&&add("script"===name?raw.slice(end+1,
              closeEnd+1):raw.slice(closeStart,
              closeEnd+1)),
              cursor=closeEnd+1;
              continue
            }
            cursor=end+1
          }
          return out.join("").slice(0,
          65536)
        },
        xssHtmlTags=value=>{
          const raw=String(value||"").slice(0,
          65536),
          tags=[];
          let cursor=0;
          while(cursor<raw.length){
            const start=raw.indexOf("<",
            cursor);
            if(start<0)break;
            let quote="",
            end=start+1;
            for(;
            end<raw.length&&end-start<=8192;
            end++){
              const ch=raw[end];
              if(quote){
                ch===quote&&(quote="");
                continue
              }
              if('"'===ch||"'"===ch){
                quote=ch;
                continue
              }
              if(">"===ch){
                tags.push(raw.slice(start,
                end+1)),
                end++;
                break
              }
            }
            cursor=Math.max(start+1,
            end)
          }
          return tags
        },
        xssHtmlExecutionFragments=(value,
        includeScriptContent=!1)=>{
          const raw=String(value||"").slice(0,
          65536),
          activeRaw=xssActiveHtmlMarkup(raw),
          out=[],
          outBytes={
            value:0
          },
          add=value=>{
            const text=String(value||"").slice(0,
            8192);
            text&&outBytes.value<65536&&(out.push(text),
            outBytes.value+=text.length)
          };
          try{
            if(includeScriptContent)
            for(const match of activeRaw.matchAll(/<\s*script\b([^>]*)>([\s\S]{0,8192}?)(?:<\s*\/\s*script\s*>|$)/gi)){
              const attrs=String(match[1]||""),
              typeMatch=attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i),
              type=String(typeMatch&&(typeMatch[1]||typeMatch[2]||typeMatch[3])||"").trim().toLowerCase();
              type&&!/^(?:module|text\/(?:javascript|ecmascript)|application\/(?:javascript|ecmascript))$/.test(type)||add(xssExecutableScriptText(match[2]))
            }
          }
          catch(_){

          }
          try{
            const tagMarkup=activeRaw.replace(/(<\s*script\b[^>]*>)[\s\S]*?(<\s*\/\s*script\s*>|$)/gi,
            "$1$2"),
            tags=xssHtmlTags(tagMarkup);
            for(let i=0;
            i<tags.length;
            i++){
              const tag=tags[i],
              scriptTag=/^<\s*script\b/i.test(tag);
              if(scriptTag&&!includeScriptContent)continue;
              for(const attr of tag.matchAll(/\s(on[a-z]{2,30}|srcdoc|href|src|action|formaction|xlink:href)\s*=\s*(?:"([^"]{0,4096})"|'([^']{0,4096})'|([^\s>]{1,4096}))/gi)){
                const name=String(attr[1]||"").toLowerCase(),
                attrValue=attr[2]||attr[3]||attr[4]||"";
                (/^on/.test(name)||"srcdoc"===name||scriptTag&&"src"===name||/^(?:javascript\s*:|data\s*:\s*text\/html)/i.test(xssEntityDecode(attrValue)))&&add(attrValue)
              }
            }
          }
          catch(_){

          }
          const standalone=activeRaw.match(/^\s*(on[a-z]{2,30}|srcdoc|href|src|action|formaction|xlink:href)\s*=\s*([\s\S]*)$/i);
          if(standalone){
            const name=String(standalone[1]||"").toLowerCase(),
            attrValue=String(standalone[2]||"").replace(/^(["'])([\s\S]*)\1$/,
            "$2");
            (/^on/.test(name)||"srcdoc"===name||/^(?:javascript\s*:|data\s*:\s*text\/html)/i.test(xssEntityDecode(attrValue)))&&add(attrValue)
          }
          return out
        },
        /* Parse executable fragments once per sink call and share them across reflected-source candidates. */
        xssExecutableFragmentSamples=(raw,
        includeScriptContent)=>{
          const out=[];
          for(const fragment of xssHtmlExecutionFragments(raw,
          includeScriptContent))for(const variant of xssDecodeVariants(fragment,
          8192))out.push(xssComparable(variant,
          8192));
          return out
        },
        xssCandidateInExecutableHtml=(fragmentSamples,
        candidate)=>!!(candidate&&candidate.comparable)&&fragmentSamples.some(sample=>sample.includes(candidate.comparable)),
        xssCandidateReachedSink=(value,
        kind="html",
        sourceFilter,
        sink)=>{
          if(!xssGuardOn()||"string"!=typeof value)return null;
          refreshMutableXssSources();
          if(!xssSources.length)return null;
          const raw=String(value||"").slice(0,
          65536);
          if("code"===kind&&raw.trim().length<4)return null;
          const memo=xssVerdictMemoFor(),
          memoKey=xssVerdictMemoKey(sourceFilter,
          kind,
          sink,
          raw);
          if(memo.has(memoKey))return memo.get(memoKey);
          const verdict=(()=>{
            /* Test containment before parsing shape. Decode only when percent, ampersand or plus can change
               the value; otherwise raw comparison is sufficient. */
            const decodable=/[%&+]/.test(raw),
            comparableRaw=xssComparable(raw,
            65536),
            contained=sample=>xssSources.some(candidate=>candidate.comparable.length>=8&&sample.includes(candidate.comparable));
            let samples=null;
            if(!contained(comparableRaw)){
              if(!decodable)return null;
              samples=xssDecodeVariants(raw,
              65536).map(sample=>xssComparable(sample,
              65536));
              if(!samples.some(contained))return null
            }
            if("html"===kind&&!xssExecutableShape(raw))return null;
            samples||(samples=decodable?xssDecodeVariants(raw,
            65536).map(sample=>xssComparable(sample,
            65536)):[comparableRaw]);
            const includeScriptContent=/^(?:document\.write|document\.writeln|iframe\.srcdoc)$/.test(String(sink||""));
            let fragmentSamples=null;
            const matches=xssSources.filter(candidate=>(!sourceFilter||sourceFilter(candidate,
            raw,
            kind))&&("code"!==kind||!xssTrustedDocumentationContext()||candidate.untrustedMessage||candidate.payloadShape||!xssBenignDocumentationCode(candidate.text))&&samples.some(sample=>candidate.comparable.length>=8&&sample.includes(candidate.comparable))&&("html"!==kind||xssCandidateInExecutableHtml(fragmentSamples||(fragmentSamples=xssExecutableFragmentSamples(raw,
            includeScriptContent)),
            candidate)));
            return matches.find(candidate=>candidate.untrustedMessage)||matches[0]||null
          })();
          /* Kept only while the source set is the one the verdict was computed against. */
          return xssVerdictMemoGeneration===xssSourceGeneration&&rememberXssVerdict(memo,
          memoKey,
          verdict),
          verdict
        };
        registerLocationSources();
        try{
          xssWindowNameKey=String(window.name||""),
          registerXssSource(xssWindowNameKey,
          "window.name")
        }catch(_){ }
        try{
          if(document.referrer){
            const referrer=new URL(document.referrer);
            registerUrlObject(referrer,
            "document.referrer")
          }
        }
        catch(_){

        }
        let xssCorrelationPoints=0,
        xssActivityCount=0,
        xssStrongActivityLogged=!1;
        const xssActivitySeen=new Map,
        xssActivityTypes={
          html:"warned_potential_dom_xss",
          code:"warned_potential_xss_code_execution",
          navigation:"warned_potential_xss_navigation",
          script:"warned_potential_xss_script_injection",
          privileged:"warned_potential_xss_privileged_action"
        },
        xssActivitySources={
          "location.search":"this page's URL query",
          "location.hash":"this page's URL fragment",
          "location.pathname":"this page's URL path",
          "window.name":"window.name",
          "document.referrer":"the referring page's URL",
          "postMessage event.data":"cross-window message data"
        },
        xssActivitySinks=new Set(["innerHTML",
        "outerHTML",
        "ShadowRoot.innerHTML",
        "setHTMLUnsafe",
        "iframe.srcdoc",
        "insertAdjacentHTML",
        "document.write",
        "document.writeln",
        "DOM insertion",
        "setAttribute",
        "script.setAttribute",
        "location.href",
        "location.assign",
        "location.replace",
        "Navigation API",
        "window.open",
        "script.src",
        "script.text",
        "script.textContent",
        "Function constructor",
        "setTimeout",
        "setInterval",
        "initial reflected markup"]),
        noteXssActivity=(source,
        sink,
        points,
        category)=>{
          const safeSource=Object.prototype.hasOwnProperty.call(xssActivitySources,
          source)?String(source):"attacker-controlled browser input",
          sourceDescription=xssActivitySources[safeSource]||safeSource,
          safeSink=xssActivitySinks.has(String(sink))?String(sink):"sensitive browser sink",
          safeCategory=Object.prototype.hasOwnProperty.call(xssActivityTypes,
          category)?String(category):"source-to-sink",
          key=safeSource+"|"+safeCategory,
          prior=xssActivitySeen.get(key),
          upgrade=!!(prior&&points>prior.points),
          strong=points>=70;
          if(prior&&!upgrade||!upgrade&&xssActivityCount>=3&&(!strong||xssStrongActivityLogged))return;
          prior||xssActivityCount++,
          xssActivitySeen.set(key,
          {
            points:points,
            at:Date.now()
          }),
          strong&&(xssStrongActivityLogged=!0),
          log(xssActivityTypes[safeCategory]||"warned_xss_behavior",
          {
            source:safeSource,
            sink:safeSink,
            category:safeCategory,
            confidence:points>=70?"Very high":points>=60?"High":"Moderate",
            severity:points>=70?"High":points>=60?"Medium":"Low",
            risk:(points>=70?"Very-high":points>=60?"High":"Moderate")+"-confidence behavior signal",
            why:"html"===safeCategory?"Executable content assigned to "+safeSink+" contained text matching a fresh value from "+sourceDescription+". This can indicate DOM XSS, but WardenOne has not confirmed a vulnerability.":"code"===safeCategory?"Text passed to "+safeSink+" matched a fresh value from "+sourceDescription+". The sink can compile or execute strings, but matching text alone does not confirm exploitation.":"navigation"===safeCategory?"A navigation target passed to "+safeSink+" matched fresh data from "+sourceDescription+". This is supporting evidence of unsafe navigation, not proof of exploitation.":"script"===safeCategory?"A script source or body assigned through "+safeSink+" matched fresh data from "+sourceDescription+". This can indicate unsafe script creation or loading, but WardenOne has not confirmed that malicious code ran.":"Data used by "+safeSink+" matched a fresh value from "+sourceDescription+". WardenOne observed supporting behavior, not confirmed exploitation.",
            outcome:"Observed locally; no request or page action was blocked."
          })
        },
        noteXssSink=(sink,
        value,
        target,
        kind="html",
        sourceFilter)=>{
          try{
            if(!xssGuardOn()||target&&"TEXTAREA"===String(target.tagName||"").toUpperCase())return;
            const reached=xssCandidateReachedSink(value,
            kind,
            sourceFilter,
            sink);
            if(!reached)return;
            const originRead=xssMessageOriginWasRead(reached),
            uncheckedMessage=reached.untrustedMessage&&!originRead,
            dangerousNavigation="navigation"===kind&&/^\s*(?:javascript\s*:|data\s*:\s*text\/html)/i.test(xssEntityDecode(String(value||""))),
            hardCorrelation="html"===kind||"code"===kind||"script"===kind||dangerousNavigation,
            basePoints="script"===kind||"code"===kind||dangerousNavigation?65:"navigation"===kind?30:"privileged"===kind?60:60,
            targetPoints=uncheckedMessage?"script"===kind||"privileged"===kind?75:"code"===kind||dangerousNavigation?70:"navigation"===kind?35:60:basePoints,
            prefix=uncheckedMessage?"Unverified cross-site ":reached.untrustedMessage?"Cross-site ":"",
            corroboratedNavigation="navigation"!==kind||dangerousNavigation||reached.payloadShape||reached.executableShape||hasSignalIn(BEHAVE_IDENTITY_KEYS)||!!(WO.__pageRisk&&WO.__pageRisk.phishing);
            if(hardCorrelation&&targetPoints>xssCorrelationPoints){
              const delta=targetPoints-xssCorrelationPoints,
              first=0===xssCorrelationPoints;
              xssCorrelationPoints=targetPoints,
              addXssSignal(delta,
              prefix+"value from "+reached.source+" reached a sensitive sink ("+sink+")",
              first?"xss-reflection":"xss-reflection-upgrade-"+targetPoints)
            }
            else if(!hardCorrelation)addXssSignal(10,
            reached.untrustedMessage?prefix+"message data influenced a navigation target ("+sink+")":"Data from "+reached.source+" influenced a navigation target ("+sink+")",
            "xss-message-navigation");
            corroboratedNavigation&&noteXssActivity(reached.source,
            sink,
            targetPoints,
            kind)
          }
          catch(_){

          }

        },
        xssScriptElementExecutable=node=>{
          try{
            if(!node||"SCRIPT"!==String(node.tagName||"").toUpperCase()||xssInertScriptNodes.has(node))return!1;
            if(node.noModule||node.hasAttribute&&node.hasAttribute("nomodule"))return!1;
            const type=String(node.type||node.getAttribute&&node.getAttribute("type")||"").trim().toLowerCase();
            return!type||/^(?:module|text\/(?:javascript|ecmascript)|application\/(?:javascript|ecmascript))$/.test(type)
          }
          catch(_){
            return!1
          }

        },
        xssScriptNodesUnder=root=>{
          const nodes=[],
          add=node=>{
            node&&"SCRIPT"===String(node.tagName||"").toUpperCase()&&nodes.length<384&&nodes.push(node)
          };
          try{
            add(root);
            const descendants=root&&root.querySelectorAll&&root.querySelectorAll("script");
            for(let i=0;
            descendants&&i<descendants.length&&nodes.length<384;
            i++)add(descendants[i])
          }
          catch(_){

          }
          return nodes
        },
        xssScriptNodeSet=root=>new Set(xssScriptNodesUnder(root)),
        markXssParsedScripts=(root,
        prior)=>{
          try{
            for(const script of xssScriptNodesUnder(root))prior&&prior.has(script)||xssInertScriptNodes.add(script)
          }
          catch(_){

          }

        },
        propagateXssInertScripts=(source,
        copy)=>{
          try{
            const originals=xssScriptNodesUnder(source),
            copies=xssScriptNodesUnder(copy),
            count=Math.min(originals.length,
            copies.length);
            for(let i=0;
            i<count;
            i++)xssInertScriptNodes.has(originals[i])&&xssInertScriptNodes.add(copies[i])
          }
          catch(_){

          }

        },
        markXssWrapper=(fn,
        name)=>{
          try{
            Object.defineProperty(fn,
            "__wardenoneXssBehaviorGuard",
            {
              value:!0
            })
          }
          catch(_){

          }
          try{name&&Object.defineProperty(fn,
          "name",
          {
            value:name,
            configurable:!0
          })}catch(_){ }
          return fn
        },
        patchXssSetter=(proto,
        name,
        label,
        kind="html",
        filter,
        sourceFilter,
        acceptedSample,
        lifecycle)=>{
          try{
            const desc=proto&&Object.getOwnPropertyDescriptor(proto,
            name),
            real=desc&&desc.set;
            if(!real||real.__wardenoneXssBehaviorGuard)return;
            const wrapped=markXssWrapper(function(value){
              const target=this,
              shouldInspect=!filter||filter(target);
              let lifecycleState=null;
              try{lifecycle&&lifecycle.before&&(lifecycleState=lifecycle.before(target,
              value))}catch(_){ }
              const result=real.call(target,
              value);
              try{lifecycle&&lifecycle.after&&lifecycle.after(target,
              value,
              result,
              lifecycleState)}catch(_){ }
              if(shouldInspect){
                let sample=value;
                try{acceptedSample&&(sample=acceptedSample(target,
                value,
                desc))}catch(_){sample="string"==typeof value?value:""}
                noteXssSink(label||name,
                sample,
                target,
                kind,
                sourceFilter)
              }
              return result
            },
            "set "+name);
            Object.defineProperty(proto,
            name,
            Object.assign({

            },
            desc,
            {
              set:wrapped
            }))
          }
          catch(_){

          }

        },
        patchXssMethod=(owner,
        name,
        sample,
        label,
        kind="html",
        sourceFilter,
        lifecycle)=>{
          try{
            const real=owner&&owner[name];
            if("function"!=typeof real||real.__wardenoneXssBehaviorGuard)return;
            owner[name]=markXssWrapper(function(...args){
              let lifecycleState=null;
              try{lifecycle&&lifecycle.before&&(lifecycleState=lifecycle.before(this,
              args))}catch(_){ }
              const result=real.apply(this,
              args);
              try{lifecycle&&lifecycle.after&&lifecycle.after(this,
              args,
              result,
              lifecycleState)}catch(_){ }
              try{
                const value=sample(args,
                this),
                sinkLabel="function"==typeof label?label(args,
                this):label||name,
                sinkKind="function"==typeof kind?kind(args,
                this):kind;
                noteXssSink(sinkLabel,
                value,
                this,
                sinkKind,
                sourceFilter)
              }
              catch(_){

              }
              return result
            },
            name)
          }
          catch(_){

          }

        },
        xssExecutionTargetLive=target=>{
          try{
            if(!target)return!1;
            if(target===document||9===Number(target.nodeType))return!0;
            if(target.isConnected)return!0;
            return!!(target.host&&target.host.isConnected)
          }
          catch(_){
            return!1
          }

        },
        xssInsertionRoots=values=>{
          const roots=[],
          add=node=>{
            if(!node||"object"!=typeof node||roots.length>=96)return;
            const nodeType=Number(node.nodeType)||0;
            if(11===nodeType){
              let children=null;
              try{children=node.childNodes}catch(_){ }
              for(let i=0;
              children&&i<children.length&&roots.length<96;
              i++)add(children[i]);
              return
            }
            (1===nodeType||9===nodeType)&&roots.push({
              node:node,
              wasLive:xssExecutionTargetLive(node)
            })
          };
          for(let i=0;
          values&&i<values.length&&i<64;
          i++)add(values[i]);
          return roots
        },
        xssInsertedNodeFindings=root=>{
          const findings=[],
          queue=[root],
          add=(label,
          value,
          target,
          kind="html",
          sourceFilter)=>{
            "string"==typeof value&&value&&findings.length<96&&findings.push({
              label:label,
              value:value.slice(0,
              65536),
              target:target,
              kind:kind,
              sourceFilter:sourceFilter
            })
          };
          for(let visited=0;
          queue.length&&visited<384&&findings.length<96;
          visited++){
            const node=queue.shift();
            if(!node)continue;
            const nodeType=Number(node.nodeType)||0,
            tag=String(node.tagName||"").toUpperCase();
            if("TEMPLATE"===tag)continue;
            if(1===nodeType){
              if("SCRIPT"===tag&&xssScriptElementExecutable(node)){
                let scriptType="",
                scriptSrc="",
                scriptBody="";
                try{scriptType=String(node.type||node.getAttribute&&node.getAttribute("type")||"").trim().toLowerCase()}catch(_){ }
                if(!scriptType||/^(?:module|text\/(?:javascript|ecmascript)|application\/(?:javascript|ecmascript))$/.test(scriptType)){
                  try{scriptSrc=String(node.src||node.getAttribute&&node.getAttribute("src")||"")}catch(_){ }
                  try{scriptBody=String(node.text||node.textContent||"")}catch(_){ }
                  scriptSrc&&add("DOM insertion",
                  scriptSrc,
                  node,
                  "script"),
                  scriptBody&&add("DOM insertion",
                  scriptBody,
                  node,
                  "script",
                  (candidate,
                  raw)=>xssCandidateInExecutableScript(raw,
                  candidate))
                }
              }
              let attributes=null;
              try{attributes=node.attributes}catch(_){ }
              for(let i=0;
              attributes&&i<attributes.length&&i<96;
              i++){
                const attribute=attributes[i],
                name=String(attribute&&attribute.name||"").toLowerCase(),
                value=String(attribute&&attribute.value||"");
                if(/^on[a-z]{2,30}$/.test(name)||"srcdoc"===name||/^(?:href|src|action|formaction|xlink:href)$/.test(name)&&/^(?:javascript\s*:|data\s*:\s*text\/html)/i.test(xssEntityDecode(value)))add("DOM insertion",
                name+"="+value,
                node)
              }
            }
            let children=null;
            try{children=node.childNodes}catch(_){ }
            for(let i=0;
            children&&i<children.length&&queue.length<384;
            i++)queue.push(children[i])
          }
          return findings
        },
        inspectXssInsertedRoots=(roots,
        destinationWasLive)=>{
          try{
            for(const entry of roots){
              const root=entry&&entry.node;
              if(!root||entry.wasLive)continue;
              const current=xssExecutionTargetLive(root)?xssInsertedNodeFindings(root):[];
              for(const finding of current)noteXssSink(finding.label,
              finding.value,
              finding.target,
              finding.kind,
              finding.sourceFilter);
              if(destinationWasLive&&!current.some(finding=>"script"===finding.kind))for(const finding of entry.beforeFindings||[])"script"!==finding.kind||noteXssSink(finding.label,
              finding.value,
              finding.target,
              finding.kind,
              finding.sourceFilter)
            }
          }
          catch(_){

          }

        },
        patchXssInsertionMethod=(owner,
        name,
        select,
        destination)=>{
          try{
            const real=owner&&owner[name];
            if("function"!=typeof real||real.__wardenoneXssBehaviorGuard)return;
            owner[name]=markXssWrapper(function(...args){
              let roots=[];
              try{roots=xssInsertionRoots(select?select(args,
              this):args)}catch(_){ }
              for(const entry of roots)try{entry.beforeFindings=xssInsertedNodeFindings(entry.node)}catch(_){entry.beforeFindings=[]}
              let destinationWasLive=!1;
              try{destinationWasLive=xssExecutionTargetLive(destination?destination(this,
              args):this)}catch(_){ }
              const result=real.apply(this,
              args);
              inspectXssInsertedRoots(roots,
              destinationWasLive);
              return result
            },
            name)
          }
          catch(_){

          }

        },
        patchXssInertParserMethod=(owner,
        name)=>{
          try{
            const real=owner&&owner[name];
            if("function"!=typeof real||real.__wardenoneXssInertParser)return;
            const wrapped=markXssWrapper(function(...args){
              const result=real.apply(this,
              args);
              markXssParsedScripts(result);
              return result
            },
            name);
            try{Object.defineProperty(wrapped,
            "__wardenoneXssInertParser",
            {
              value:!0
            })}catch(_){ }
            owner[name]=wrapped
          }
          catch(_){

          }

        },
        patchXssScriptClone=(owner,
        name,
        sourceFrom)=>{
          try{
            const real=owner&&owner[name];
            if("function"!=typeof real||real.__wardenoneXssScriptClone)return;
            const wrapped=markXssWrapper(function(...args){
              const source=sourceFrom?sourceFrom(this,
              args):this,
              result=real.apply(this,
              args);
              propagateXssInertScripts(source,
              result);
              return result
            },
            name);
            try{Object.defineProperty(wrapped,
            "__wardenoneXssScriptClone",
            {
              value:!0
            })}catch(_){ }
            owner[name]=wrapped
          }
          catch(_){

          }

        },
        patchXssFunctionConstructor=()=>{
          try{
            const real=window.Function;
            if("function"!=typeof real||real.__wardenoneXssBehaviorGuard)return;
            const wrapped=markXssWrapper(function(...args){
              const body=args.length?args[args.length-1]:"",
              result=new.target?Reflect.construct(real,
              args,
              new.target===wrapped?real:new.target):real(...args);
              "string"==typeof body&&noteXssSink("Function constructor",
              body,
              null,
              "code",
              xssCodeSinkCandidate);
              return result
            },
            "Function");
            try{wrapped.prototype=real.prototype}catch(_){ }
            try{Object.defineProperty(wrapped,"length",{value:1,configurable:!0})}catch(_){ }
            try{
              const ctorDesc=Object.getOwnPropertyDescriptor(real.prototype,
              "constructor");
              ctorDesc&&ctorDesc.value===real&&Object.defineProperty(real.prototype,
              "constructor",
              Object.assign({

              },
              ctorDesc,
              {
                value:wrapped
              }))
            }
            catch(_){

            }
            const desc=Object.getOwnPropertyDescriptor(window,
            "Function");
            desc?Object.defineProperty(window,
            "Function",
            Object.assign({

            },
            desc,
            {
              value:wrapped
            })):window.Function=wrapped
          }
          catch(_){

          }

        },
        patchXssTimer=name=>{
          try{
            const real=window[name];
            if("function"!=typeof real||real.__wardenoneXssBehaviorGuard)return;
            window[name]=markXssWrapper(function(handler,
            ...args){
              "string"==typeof handler&&noteXssSink(name,
              handler,
              null,
              "code",
              xssCodeSinkCandidate);
              return real.call(this,
              handler,
              ...args)
            },
            name)
          }
          catch(_){

          }

        },
        patchXssRouteRefresh=name=>{
          try{
            const owner=window.History&&History.prototype,
            real=owner&&owner[name];
            if("function"!=typeof real||real.__wardenoneXssBehaviorGuard)return;
            owner[name]=markXssWrapper(function(...args){
              const result=real.apply(this,
              args);
              try{
                refreshMutableXssSources(),
                ensureXssSinkWrappers()
              }
              catch(_){

              }
              return result
            },
            name)
          }
          catch(_){

          }

        },
        patchXssMessageData=()=>{
          try{
            const proto=window.MessageEvent&&MessageEvent.prototype,
            originDesc=proto&&Object.getOwnPropertyDescriptor(proto,
            "origin"),
            originReal=originDesc&&originDesc.get,
            desc=proto&&Object.getOwnPropertyDescriptor(proto,
            "data"),
            real=desc&&desc.get;
            if(!real||real.__wardenoneXssBehaviorGuard)return;
            if(originReal&&!originReal.__wardenoneXssBehaviorGuard){
              xssMessageOriginGetter=originReal;
              try{
                const originWrapped=markXssWrapper(function(){
                  try{xssMessageOriginRead.add(this)}catch(_){ }
                  return originReal.call(this)
                },
                "get origin");
                Object.defineProperty(proto,
                "origin",
                Object.assign({

                },
                originDesc,
                {
                  get:originWrapped
                })),
                xssMessageOriginTracking=!0
              }
              catch(_){

              }

            }
            const wrapped=markXssWrapper(function(){
              const value=real.call(this);
              try{
                if(!xssWindowMessageEvent(this))return value;
                let origin="",
                pageOrigin="";
                try{origin=xssMessageOriginGetter?String(xssMessageOriginGetter.call(this)||""):""}catch(_){ }
                try{pageOrigin=new URL(location.href).origin}catch(_){ }
                const untrustedMessage=!origin||"null"===origin||!!pageOrigin&&!xssOriginsSameSite(origin,
                pageOrigin);
                untrustedMessage&&registerMessageData(value,
                {
                  untrustedMessage:untrustedMessage,
                  messageEvent:this
                });
                if(untrustedMessage&&xssMessageOriginTracking&&!xssMessageWeakSeen.has(this)){
                  xssMessageWeakSeen.add(this);
                  const event=this;
                  setTimeout(()=>{
                    try{
                      xssMessageOriginRead.has(event)||xssDocumentationContext()||addXssSignal(5,
                      "Cross-origin message data was read without an observed origin access",
                      "xss-message-origin-unchecked")
                    }
                    catch(_){

                    }

                  },
                  0)
                }
              }
              catch(_){

              }
              return value
            },
            "get data");
            Object.defineProperty(proto,
            "data",
            Object.assign({

            },
            desc,
            {
              get:wrapped
            })),
            xssMessageDataGetterInstalled=!0
          }
          catch(_){

          }

        };
        let xssSinksInstalled=!1,
        xssNavigationListening=!1;
        const xssNavigationCandidate=candidate=>!!(candidate&&(candidate.payloadShape||candidate.executableShape||candidate.untrustedMessage&&!xssMessageOriginWasRead(candidate))),
        patchXssNavigationApi=()=>{
          try{
            const navigation=window.navigation;
            if(xssNavigationListening||!navigation||"function"!=typeof navigation.addEventListener)return;
            xssNavigationListening=!0,
            woOn(navigation,
            "navigate",
            event=>{
              try{
                if(!event||event.isTrusted===!1||event.downloadRequest||/^(?:reload|traverse)$/.test(String(event.navigationType||"")))return;
                const destination=event.destination;
                if(!destination||destination.sameDocument)return;
                const value=String(destination.url||"");
                value&&noteXssSink("Navigation API",
                value,
                null,
                "navigation",
                xssNavigationCandidate)
              }
              catch(_){

              }

            }),
            woOn(navigation,
            "currententrychange",
            ()=>{
              try{refreshMutableXssSources(),ensureXssSinkWrappers()}catch(_){ }
            })
          }
          catch(_){

          }

        };
        ensureXssSinkWrappers=()=>{
          if(!xssGuardOn()||xssSinksInstalled||!xssSources.length)return;
          xssSinksInstalled=!0,
          patchXssSetter(window.Element&&Element.prototype,
          "innerHTML",
          "innerHTML",
          "html",
          target=>"TEMPLATE"!==String(target&&target.tagName||"").toUpperCase()&&xssExecutionTargetLive(target),
          null,
          target=>String(target.innerHTML||""),
          {
            after:target=>"TEMPLATE"===String(target&&target.tagName||"").toUpperCase()||markXssParsedScripts(target)
          }),
          patchXssSetter(window.Element&&Element.prototype,
          "outerHTML",
          "outerHTML",
          "html",
          target=>xssExecutionTargetLive(target),
          null,
          null,
          {
            before:target=>{
              const root=target&&target.parentNode;
              return{
                root:root,
                prior:xssScriptNodeSet(root)
              }
            },
            after:(target,
            value,
            result,
            state)=>state&&markXssParsedScripts(state.root,
            state.prior)
          }),
          patchXssSetter(window.ShadowRoot&&ShadowRoot.prototype,
          "innerHTML",
          "ShadowRoot.innerHTML",
          "html",
          target=>xssExecutionTargetLive(target),
          null,
          target=>String(target.innerHTML||""),
          {
            after:target=>markXssParsedScripts(target)
          }),
          patchXssMethod(window.Element&&Element.prototype,
          "setHTMLUnsafe",
          (args,
          target)=>xssExecutionTargetLive(target)?String(target.innerHTML||""):"",
          "setHTMLUnsafe",
          "html",
          null,
          {
            after:target=>markXssParsedScripts(target)
          }),
          patchXssMethod(window.ShadowRoot&&ShadowRoot.prototype,
          "setHTMLUnsafe",
          (args,
          target)=>xssExecutionTargetLive(target)?String(target.innerHTML||""):"",
          "setHTMLUnsafe",
          "html",
          null,
          {
            after:target=>markXssParsedScripts(target)
          }),
          patchXssSetter(window.HTMLIFrameElement&&HTMLIFrameElement.prototype,
          "srcdoc",
          "iframe.srcdoc",
          "html",
          target=>xssExecutionTargetLive(target),
          null,
          target=>String(target.srcdoc||"")),
          patchXssMethod(window.Element&&Element.prototype,
          "insertAdjacentHTML",
          (args,
          target)=>xssExecutionTargetLive(target)?args[1]:"",
          "insertAdjacentHTML",
          "html",
          null,
          {
            before:(target,
            args)=>{
              const outside=/^(?:beforebegin|afterend)$/i.test(String(args[0]||"")),
              root=outside?target&&target.parentNode:target;
              return{
                root:root,
                prior:xssScriptNodeSet(root)
              }
            },
            after:(target,
            args,
            result,
            state)=>state&&markXssParsedScripts(state.root,
            state.prior)
          }),
          patchXssMethod(window.Document&&Document.prototype,
          "write",
          args=>args.filter(value=>"string"==typeof value).join(""),
          "document.write"),
          patchXssMethod(window.Document&&Document.prototype,
          "writeln",
          args=>args.filter(value=>"string"==typeof value).join(""),
          "document.writeln"),
          patchXssMethod(window.Element&&Element.prototype,
          "setAttribute",
          (args,
          target)=>{
            const name=String(args[0]||""),
            scriptSrc="SCRIPT"===String(target&&target.tagName||"").toUpperCase()&&/^src$/i.test(name);
            if(!xssExecutionTargetLive(target)||scriptSrc&&!xssScriptElementExecutable(target)||!/^(?:on[a-z]{2,30}|srcdoc|href|src|action|formaction|xlink:href)$/i.test(name))return"";
            return name+"="+String(target.getAttribute&&target.getAttribute(name)||"")
          },
          (args,
          target)=>{
            const tag=String(target&&target.tagName||"").toUpperCase(),
            attribute=String(args[0]||"");
            return"SCRIPT"===tag&&/^src$/i.test(attribute)?"script.setAttribute":"IFRAME"===tag&&/^srcdoc$/i.test(attribute)?"iframe.srcdoc":"setAttribute"
          },
          (args,
          target)=>"SCRIPT"===String(target&&target.tagName||"").toUpperCase()&&/^src$/i.test(String(args[0]||""))?"script":"html",
          (candidate,
          raw,
          kind)=>"script"!==kind||xssScriptSrcCandidate(candidate,
          String(raw||"").replace(/^\s*src\s*=/i,
          ""))),
          patchXssNavigationApi(),
          patchXssMethod(window,
          "open",
          args=>args[0],
          "window.open",
          "navigation",
          xssNavigationCandidate),
          patchXssSetter(window.HTMLScriptElement&&HTMLScriptElement.prototype,
          "src",
          "script.src",
          "script",
          target=>xssExecutionTargetLive(target)&&xssScriptElementExecutable(target),
          xssScriptSrcCandidate,
          target=>String(target.src||"")),
          patchXssSetter(window.HTMLScriptElement&&HTMLScriptElement.prototype,
          "text",
          "script.text",
          "script",
          target=>xssExecutionTargetLive(target)&&xssScriptElementExecutable(target),
          xssCodeSinkCandidate,
          target=>String(target.text||"")),
          patchXssSetter(window.Node&&Node.prototype,
          "textContent",
          "script.textContent",
          "script",
          target=>xssExecutionTargetLive(target)&&xssScriptElementExecutable(target),
          xssCodeSinkCandidate,
          target=>String(target.textContent||"")),
          patchXssInsertionMethod(window.Node&&Node.prototype,
          "appendChild",
          args=>[args[0]]),
          patchXssInsertionMethod(window.Node&&Node.prototype,
          "insertBefore",
          args=>[args[0]]),
          patchXssInsertionMethod(window.Node&&Node.prototype,
          "replaceChild",
          args=>[args[0]]);
          for(const owner of [window.Element&&Element.prototype,
          window.Document&&Document.prototype,
          window.DocumentFragment&&DocumentFragment.prototype])for(const name of ["append",
          "prepend",
          "replaceChildren"])patchXssInsertionMethod(owner,
          name);
          for(const owner of [window.Element&&Element.prototype,
          window.CharacterData&&CharacterData.prototype,
          window.DocumentType&&DocumentType.prototype])for(const name of ["before",
          "after",
          "replaceWith"])patchXssInsertionMethod(owner,
          name);
          patchXssInsertionMethod(window.Element&&Element.prototype,
          "insertAdjacentElement",
          args=>[args[1]]),
          patchXssInsertionMethod(window.Range&&Range.prototype,
          "insertNode",
          args=>[args[0]],
          range=>range&&range.commonAncestorContainer),
          patchXssInsertionMethod(window.Range&&Range.prototype,
          "surroundContents",
          args=>[args[0]],
          range=>range&&range.commonAncestorContainer),
          patchXssInertParserMethod(window.DOMParser&&DOMParser.prototype,
          "parseFromString"),
          patchXssInertParserMethod(window.Document&&Document,
          "parseHTMLUnsafe"),
          patchXssScriptClone(window.Node&&Node.prototype,
          "cloneNode"),
          patchXssScriptClone(window.Document&&Document.prototype,
          "importNode",
          (target,
          args)=>args[0]),
          patchXssFunctionConstructor(),
          patchXssTimer("setTimeout"),
          patchXssTimer("setInterval")
        };
        if(xssGuardOn()){
          patchXssMessageData(),
          patchXssRouteRefresh("pushState"),
          patchXssRouteRefresh("replaceState"),
          woOn(window,
          "message",
          event=>{
            try{
              if(xssMessageDataGetterInstalled||!event||!xssWindowMessageEvent(event))return;
              const origin=String(event.origin||""),
              pageOrigin=new URL(location.href).origin;
              const untrustedMessage=!origin||"null"===origin||!xssOriginsSameSite(origin,
              pageOrigin);
              untrustedMessage&&registerMessageData(event.data,
              {
                untrustedMessage:!0,
                messageEvent:event
              })
            }
            catch(_){

            }

          }),
          woOn(window,
          "hashchange",
          ()=>{
            try{refreshMutableXssSources(),ensureXssSinkWrappers()}catch(_){ }
          }),
          woOn(window,
          "popstate",
          ()=>{
            try{refreshMutableXssSources(),ensureXssSinkWrappers()}catch(_){ }
          }),
          ensureXssSinkWrappers();
          const scanInitialXssReflection=()=>{
            try{
              if(!xssSources.length)return;
              const eventAttributes=["onabort",
              "onanimationcancel",
              "onanimationend",
              "onanimationiteration",
              "onanimationstart",
              "onauxclick",
              "onbeforeinput",
              "onbeforetoggle",
              "onblur",
              "oncancel",
              "oncanplay",
              "oncanplaythrough",
              "onchange",
              "onclick",
              "onclose",
              "oncontextmenu",
              "oncopy",
              "oncut",
              "ondblclick",
              "ondrag",
              "ondragend",
              "ondragenter",
              "ondragleave",
              "ondragover",
              "ondragstart",
              "ondrop",
              "onended",
              "onerror",
              "onfocus",
              "onformdata",
              "oninput",
              "oninvalid",
              "onkeydown",
              "onkeypress",
              "onkeyup",
              "onload",
              "onloadeddata",
              "onloadedmetadata",
              "onmessage",
              "onmousedown",
              "onmouseenter",
              "onmouseleave",
              "onmousemove",
              "onmouseout",
              "onmouseover",
              "onmouseup",
              "onpaste",
              "onplay",
              "onplaying",
              "onpointercancel",
              "onpointerdown",
              "onpointerenter",
              "onpointerleave",
              "onpointermove",
              "onpointerout",
              "onpointerover",
              "onpointerup",
              "onreset",
              "onresize",
              "onscroll",
              "onselect",
              "onsubmit",
              "ontoggle",
              "ontouchcancel",
              "ontouchend",
              "ontouchmove",
              "ontouchstart",
              "ontransitioncancel",
              "ontransitionend",
              "ontransitionrun",
              "ontransitionstart",
              "onwheel"],
              selector=["script",
              "[srcdoc]",
              "[href^='javascript:' i]",
              "[src^='data:text/html' i]",
              "[action^='javascript:' i]",
              "[formaction^='javascript:' i]"].concat(eventAttributes.map(name=>"["+name+"]")).join(","),
              nodes=document.querySelectorAll(selector);
              let inspected=0;
              for(let i=0;
              i<nodes.length&&inspected<512;
              i++){
                const node=nodes[i],
                sample="string"==typeof node.outerHTML?node.outerHTML:"",
                isScript="SCRIPT"===String(node&&node.tagName||"").toUpperCase();
                if(isScript){
                  if(!xssScriptElementExecutable(node))continue;
                  inspected++;
                  let scriptSrc="",
                  scriptBody="";
                  try{scriptSrc=String(node.src||node.getAttribute&&node.getAttribute("src")||"")}catch(_){ }
                  try{scriptBody=String(node.text||node.textContent||"")}catch(_){ }
                  if(!scriptBody){
                    const bodyMatch=sample.match(/<\s*script\b[^>]*>([\s\S]*?)(?:<\s*\/\s*script\s*>|$)/i);
                    scriptBody=bodyMatch?bodyMatch[1]:""
                  }
                  if(scriptSrc)noteXssSink("script.src",
                  scriptSrc,
                  node,
                  "script",
                  candidate=>!!(candidate&&candidate.initialMarkupEligible&&xssScriptSrcCandidate(candidate,
                  scriptSrc)));
                  else noteXssSink("initial reflected markup",
                  scriptBody,
                  node,
                  "code",
                  candidate=>!!(candidate&&candidate.initialMarkupEligible&&candidate.codeShape&&xssCandidateInExecutableScript(scriptBody,
                  candidate)));
                  continue
                }
                inspected++;
                noteXssSink("initial reflected markup",
                sample,
                node,
                "html",
                candidate=>!!(candidate&&candidate.initialMarkupEligible))
              }

            }
            catch(_){

            }

          };
          "loading"===document.readyState?woOn(document,
          "DOMContentLoaded",
          scanInitialXssReflection,
          {
            once:!0
          }):setTimeout(scanInitialXssReflection,
          0)
        }
        const correlateXssContext=()=>{
          if(!xssUrlEvidence)return;
          try{
            const risk=WO.__pageRisk||{

            };
            risk.phishing&&addXssSignal(30,
            "Script-like navigation data appeared on a deceptive look-alike page",
            "phishing-page");
            const credentialField=document.querySelector&&document.querySelector('input[type="password"],input[autocomplete="current-password"],input[autocomplete="new-password"]'),
            identity=hasSignalIn(BEHAVE_IDENTITY_KEYS);
            credentialField&&identity&&addXssSignal(15,
            "Script-like navigation data appeared on a page requesting credentials",
            "xss-credential-page")
          }
          catch(_){

          }

        };
        xssUrlEvidence&&(setTimeout(correlateXssContext,
        700),
        setTimeout(correlateXssContext,
        2500));
        if(baselineBehaviorOn){
          let interacted=!1;
        ["click",
        "keydown",
        "pointerdown",
        "touchstart",
        "scroll"].forEach(ev=>woOn(window,ev,
        ()=>{
          interacted=!0
        },
        {
          capture:!0,
          once:!0
        }));
        const loadedAt=Date.now(),
        /* A site's own asset domain is first-party even when it is a different
        host: x.com serves from twimg.com, reddit from redd.it, and any site can
        put static content on assets.<same-site>. SITE_BOUNDARY.siblingCandidate
        covers the same-registrable-domain case; the explicit families are covered
        by BEHAVE_REPUTABLE_SITES. */
        isForeign=url=>{
          try{
            if(VERIFICATION_FLOW_POLICY.expectsNoticeUrl(url))return!1;
            const host=new URL(url,
            location.href).hostname;
            if(!host)return!1;
            if(SITE_BOUNDARY.same(host,
            here)||SITE_BOUNDARY.siblingCandidate(host,
            here))return!1;
            return!isReputableBehaveHost(host)
          }
          catch{
            return!1
          }

        },
        sawForeignCall=(url,
        how)=>{
          Date.now()-loadedAt<4e3&&!interacted&&isForeign(url)&&addSignal(20,
          "Hidden cross-site request before any click ("+how+")",
          "hidden-request")
        };
        if(window.fetch){
          const rf=window.fetch;
          window.fetch=function(input,
          init){
            try{
              sawForeignCall("string"==typeof input?input:input&&input.url,
              "fetch")
            }
            catch(_){

            }
            return rf.apply(this,
            arguments)
          }

        }
        if(navigator.sendBeacon){
          const rb=navigator.sendBeacon.bind(navigator);
          (Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
          data){
            try{
              sawForeignCall(url,
              "beacon")
            }
            catch(_){

            }
            return rb(url,
            data)
          }

        }
        if(window.XMLHttpRequest){
          const RX=window.XMLHttpRequest,
          oOpen=RX.prototype.open;
          RX.prototype.open=function(m,
          url,
          ...rest){
            try{
              this.__wo_beh_url=url,
              sawForeignCall(url,
              "xhr")
            }
            catch(_){

            }
            return oOpen.call(this,
            m,
            url,
            ...rest)
          }

        }
        try{
          const desc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,
          "src");
          desc&&desc.set&&Object.defineProperty(HTMLImageElement.prototype,
          "src",
          {
            configurable:!0,
            get(){
              return desc.get.call(this)
            },
            set(v){
              try{
                sawForeignCall(v,
                "pixel")
              }
              catch(_){

              }
              return desc.set.call(this,
              v)
            }

          })
        }
        catch(_){

        }
        woOn(document,"wo-event",
        e=>{
          try{
            const d=e.detail,
            t=d&&d.type;
            /* The type is inside the signed text, so checking it first only skips hashing events this ignores. */
            if(!("detected_grabber_domain"===t||/^blocked_grabber_/.test(t)||"blocked_gestureless_nav"===t||"blocked_redirect_chain"===t||"blocked_meta_refresh"===t)||!__woEventTrusted(d,e))return;
            ("detected_grabber_domain"===t||/^blocked_grabber_/.test(t))&&addSignal(100,
            "Known IP logger service touched this page",
            "known-logger-event"),
            "blocked_gestureless_nav"!==t&&"blocked_redirect_chain"!==t&&"blocked_meta_refresh"!==t||addSignal(20,
            "Automatic redirect/redirect-chain behavior",
            "auto-redirect")
          }
          catch(_){

          }

        },
        !0);
        let fpHits=0;
        const noteFingerprint=why=>{
          if(!WO.fingerprintProbeDetection)return;
          const next=fpHits+1,
          points=VERIFICATION_FLOW_POLICY.fingerprintNoticePoints(next);
          if(!points)return;
          fpHits=next,
          fpHits>=3?addSignal(points,
          "Heavy browser fingerprinting behavior",
          "heavy-fingerprint"):addSignal(points,
          why,
          "fingerprint-"+why)
        };
        const observeFingerprintMethod=(proto,name,reason,shouldNote)=>{
          try{
            const descriptor=proto&&Object.getOwnPropertyDescriptor(proto,name);
            if(typeof descriptor?.value!=="function")return;
            const observed=new Proxy(descriptor.value,{apply(native,receiver,args){
              try{if(!shouldNote||shouldNote(args[0]))noteFingerprint(reason)}catch(_){}
              return Reflect.apply(native,receiver,args)
            }});
            Object.defineProperty(proto,name,Object.assign({},descriptor,{value:observed}))
          }catch(_){}
        };
        observeFingerprintMethod(window.HTMLCanvasElement?.prototype,"toDataURL","Canvas fingerprint probe");
        observeFingerprintMethod(window.HTMLCanvasElement?.prototype,"toBlob","Canvas fingerprint probe");
        observeFingerprintMethod(window.CanvasRenderingContext2D?.prototype,"getImageData","Canvas readback probe");
        const gpuParameter=value=>value===37445||value===37446;
        observeFingerprintMethod(window.WebGLRenderingContext?.prototype,"getParameter","GPU fingerprint probe",gpuParameter);
        observeFingerprintMethod(window.WebGL2RenderingContext?.prototype,"getParameter","GPU fingerprint probe",gpuParameter);
        try{
          if(navigator.gpu)observeFingerprintMethod(Object.getPrototypeOf(navigator.gpu),"requestAdapter","WebGPU adapter probe")
        }catch(_){}
        /* Record bursts of media-capability enumeration, not ordinary player probes.
           This detector leaves answers unchanged; normalization belongs to the separate noise setting. */
        try{
          const MEDIA_PROBE_BURST=12,
          MEDIA_PROBE_WINDOW_MS=1e4;
          let mediaProbeAt=[],
          mediaProbeNoted=!1;
          const noteMediaProbe=()=>{
            try{
              const now=Date.now();
              mediaProbeAt.push(now),
              mediaProbeAt=mediaProbeAt.filter(t=>now-t<=MEDIA_PROBE_WINDOW_MS),
              /* Noted once. A script that fires fifty of these would otherwise spend the
              whole fingerprint budget on one behavior and crowd out every other kind. */
              mediaProbeAt.length>=MEDIA_PROBE_BURST&&!mediaProbeNoted&&(mediaProbeNoted=!0,
              noteFingerprint("Media codec capability enumeration"))
            }
            catch(_){

            }

          },
          wrapMediaProbe=(owner,
          name)=>{
            try{
              const real=owner&&owner[name];
              if("function"!=typeof real||real.__wardenoneMediaProbe)return;
              const wrapped=function(...args){
                try{
                  noteMediaProbe()
                }
                catch(_){

                }
                return real.apply(this,
                args)
              };
              wrapped.__wardenoneMediaProbe=!0,
              owner[name]=wrapped
            }
            catch(_){

            }

          };
          navigator.mediaCapabilities&&(wrapMediaProbe(navigator.mediaCapabilities,
          "decodingInfo"),
          wrapMediaProbe(navigator.mediaCapabilities,
          "encodingInfo"));
          /* Observe WebCodecs probes without changing isConfigSupported; a false capability answer can break playback. */
          for(const ctor of["VideoDecoder",
          "VideoEncoder",
          "AudioDecoder",
          "AudioEncoder"])try{
            const c=window[ctor];
            c&&wrapMediaProbe(c,
            "isConfigSupported")
          }
          catch(_){

          }

        }
        catch(_){

        }
        try{
          if(navigator.geolocation){
            const geo=navigator.geolocation,
            realGeo=geo.getCurrentPosition&&geo.getCurrentPosition.bind(geo);
            realGeo&&(geo.getCurrentPosition=function(...args){
              return Date.now()-loadedAt<5e3&&!interacted&&addSignal(20,
              "Requested geolocation before interaction",
              "geo-no-click"),
              realGeo(...args)
            });
            const realWatch=geo.watchPosition&&geo.watchPosition.bind(geo);
            realWatch&&(geo.watchPosition=function(...args){
              return Date.now()-loadedAt<5e3&&!interacted&&addSignal(20,
              "Started geolocation tracking before interaction",
              "geo-watch-no-click"),
              realWatch(...args)
            })
          }

        }
        catch(_){

        }
        try{
          __woBackgroundRequest({
            kind:"domain-age",
            domain:fullHost
          },
          res=>{
            try{
              res&&res.ok&&"number"==typeof res.ageDays&&(res.ageDays>=180&&(establishedDomain=!0),
              res.ageDays<30?addSignal(30,
              "Domain registered very recently ("+res.ageDays+" days ago)",
              "new-domain"):res.ageDays<90&&addSignal(15,
              "Domain is fairly new",
              "young-domain"))
            }
            catch(_){

            }
            ageChecked=!0,
            maybeWarn()
          })
        }
        catch(_){
          ageChecked=!0
        }
        }
        /* Wait for domain-age evidence before deciding; the 4.5s timer bounds offline or rate-limited lookups. */
        function maybeWarn(){
          const band=riskBand();
          if(!band)return;
          if(!hasSignalIn(BEHAVE_HARD_KEYS)){
            if(!ageChecked&&Date.now()-behaveStartedAt<4e3)return;
            if(!hasSignalIn(BEHAVE_IDENTITY_KEYS))return;
            if(establishedDomain&&band<2)return;
            if(band<2&&!entryFocused&&!pageOffersEntry())return armEntryWatch()
          }
          band<=lastWarnBand||(lastWarnBand=band,
          log("behavioral_risk",
          {
            host:here,
            score:score,
            level:riskLevel(),
            learningEligible:score-xssRiskPoints>=(xssRiskPoints?100:60),
            independentEvidenceScore:score-xssRiskPoints,
            xssObserved:seenSignals.has("xss-reflection"),
            why:seenSignals.has("xss-reflection")?"WardenOne linked data from a potentially attacker-controlled browser source with an executable page sink. This is strong behavior evidence, not proof that exploitation succeeded.":"",
            action:seenSignals.has("xss-reflection")?"Do not enter sensitive information unless you trust this page and expected the supplied input.":"",
            reasons:reasons.slice(0,
            10)
          }))
        }
        setTimeout(maybeWarn,
        4500)
      }

    }
    catch(e){
      log("behavioral_scan_failed",
      {
        error:String(e)
      })
    }
    if(!1!==WO.detectPhishing&&(fn=>{
      try{
        if("function"==typeof window.requestIdleCallback)return window.requestIdleCallback(fn,
        {
          timeout:250
        })
      }
      catch(_){

      }
      window.setTimeout(fn,
      250)
    })(function woPhishCheck(){
      const BRANDS={
        paypal:["paypal.com",
        "paypal.de",
        "paypal.me",
        "paypalobjects.com"],
        google:["google.com",
        "google.co.uk",
        "google.us",
        "google.dev",
        "google.org",
        "google.net",
        "google.eu",
        "google.in",
        "google.hk",
        "google.jp",
        "google.co",
        "google.play",
        "g.co",
        "goo.gle",
        "googl.com",
        "googleapps.com",
        "withgoogle.com",
        "googleblog.com",
        "googleapis.com",
        "googleapis.cn",
        "gstatic.com",
        "googleusercontent.com",
        "googlemail.com",
        "youtube.com",
        "gmail.com"],
        amazon:["amazon.com",
        "amazon.co.uk",
        "amazon.ca",
        "amazon.de",
        "amazon.in",
        "amazon.co.jp",
        "amazon.jp",
        "amazon.com.au",
        "amazon.fr",
        "amazon.it",
        "amazon.es",
        "amazon.eu",
        "amazon.dev",
        "amazon.jobs",
        "amazon.work",
        "amazonaws.com.cn",
        "amazonaws.eu",
        "amazonaws.cn",
        "amzn.com",
        "amazonpay.com",
        "amzn.to"],
        apple:["apple.com",
        "icloud.com",
        "me.com"],
        microsoft:["microsoft.com",
        "microsoft.us",
        "microsoft.net",
        "microsoft.ai",
        "microsoft.de",
        "microsoft.design",
        "s-microsoft.com",
        "cloud.microsoft",
        "microsoft365.com",
        "live.com",
        "outlook.com",
        "office.com",
        "office365.com",
        "microsoftonline.com",
        "microsoftonline.us",
        "microsoftonline.cn",
        "microsoftonline.de",
        "microsoftonline-p.com",
        "microsoftonline-p.net",
        "sharepoint.com",
        "onmicrosoft.com",
        "msftauth.net",
        "msauth.net",
        "azure.com",
        "azureedge.net",
        "aka.ms"],
        facebook:["facebook.com",
        "facebook.net",
        "facebook.de",
        "facebook.fr",
        "facebook.pl",
        "facebook.com.br",
        "fb.com",
        "fb.me",
        "messenger.com",
        "meta.com",
        "facebookmail.com",
        "fbcdn.net"],
        instagram:["instagram.com",
        "instagram.com.br",
        "instagram.de"],
        netflix:["netflix.com",
        "netflix.net"],
        whatsapp:["whatsapp.com",
        "whatsapp.net",
        "whatsapp.tv",
        "whatsapp.cc",
        "whatsapp.biz",
        "wa.me"],
        twitter:["twitter.com",
        "x.com",
        "t.co"],
        linkedin:["linkedin.com",
        "linkedin.biz",
        "linkedin.cn",
        "lnkd.in"],
        chase:["chase.com",
        "jpmorganchase.com",
        "chasepaymentech.com"],
        wellsfargo:["wellsfargo.com"],
        bankofamerica:["bankofamerica.com",
        "bofa.com"],
        citibank:["citibank.com",
        "citibank.com.br",
        "citi.com"],
        capitalone:["capitalone.com"],
        barclays:["barclays.co.uk",
        "barclays.com"],
        hsbc:["hsbc.com",
        "hsbc.co.uk",
        "hsbc.net",
        "hsbc.uk",
        "hsbc.us",
        "hsbc.com.br"],
        santander:["santander.com",
        "santander.co.uk"],
        coinbase:["coinbase.com"],
        binance:["binance.com",
        "binance.us",
        "binance.vision"],
        kraken:["kraken.com"],
        metamask:["metamask.io"],
        blockchain:["blockchain.com"],
        steam:["steampowered.com",
        "steamcommunity.com"],
        discord:["discord.com",
        "discord.gg",
        "discordapp.com",
        "discordapp.net"],
        roblox:["roblox.com",
        "roblox.net",
        "roblox.us",
        "roblox.co.uk",
        "roblox.vn"],
        epicgames:["epicgames.com",
        "epicgames.dev"],
        dropbox:["dropbox.com",
        "dropboxusercontent.com"],
        ebay:["ebay.com",
        "ebay.co.uk",
        "ebay.io"],
        spotify:["spotify.com",
        "spotify.link",
        "spotify.dev",
        "spotify.net"],
        yahoo:["yahoo.com",
        "yahoo.cloud",
        "yahoo.net",
        "yahoo.co.uk",
        "yahoo.com.br",
        "yahoo.ca",
        "yahoo.com.tw",
        "yahoo.jp",
        "yahoo.de",
        "yahoo.fr"],
        proton:["proton.me",
        "proton.ch",
        "protonmail.com",
        "protonvpn.ch",
        "protonvpn.net"],
        usps:["usps.com"],
        fedex:["fedex.com"],
        dhl:["dhl.com",
        "dhl.es"],
        ups:["ups.com"],
        royalmail:["royalmail.com"],
        irs:["irs.gov"],
        hmrc:["gov.uk"],
        walmart:["walmart.com",
        "wal-mart.com",
        "walmart.co.cr",
        "walmart.com.gt",
        "walmart.com.sv"],
        target:["target.com"],
        wise:["wise.com"],
        venmo:["venmo.com"],
        cashapp:["cash.app"],
        zelle:["zellepay.com",
        "zelle.com"],
        docusign:["docusign.com",
        "docusign.net"],
        adobe:["adobe.com",
        "adobe.io",
        "adobe.net",
        "adobe.info",
        "adobe.co.jp",
        "adobe.ly",
        "adobe.de",
        "adobelogin.com"],
        gemini:["gemini.com"],
        crypto:["crypto.com"],
        trezor:["trezor.io"],
        ledger:["ledger.com"],
        exodus:["exodus.com"],
        revolut:["revolut.com",
        "revolut.me",
        "revolut.codes"],
        monzo:["monzo.com",
        "monzo.me"],
        natwest:["natwest.com"],
        lloyds:["lloydsbank.com"],
        halifax:["halifax.co.uk"],
        nationwide:["nationwide.co.uk"],
        tsb:["tsb.co.uk"],
        americanexpress:["americanexpress.com",
        "aexp.com"],
        amex:["americanexpress.com"],
        mastercard:["mastercard.com",
        "mastercard.org"],
        visa:["visa.com"],
        stripe:["stripe.com","stripe.dev","stripe.network"],
        square:["squareup.com"],
        github:["github.com",
        "github.blog",
        "github.dev",
        "githubusercontent.com",
        "githubassets.com",
        "github.io"],
        gitlab:["gitlab.com",
        "gitlab.io"],
        twitch:["twitch.tv",
        "twitch.com",
        "ttvnw.net",
        "jtvnw.net",
        "twitchcdn.net"],
        tiktok:["tiktok.com"],
        snapchat:["snapchat.com"],
        telegram:["telegram.org",
        "telegram.me",
        "telegram.dog",
        "t.me"],
        signal:["signal.org"],
        reddit:["reddit.com"],
        pinterest:["pinterest.com",
        "pinterest.net",
        "pinterest.info"],
        tumblr:["tumblr.com"],
        twitch_tv:["twitch.tv",
        "twitch.com",
        "ttvnw.net",
        "jtvnw.net",
        "twitchcdn.net"],
        booking:["booking.com",
        "booking.cn"],
        airbnb:["airbnb.com",
        "airbnb.cn",
        "airbnb.org",
        "airbnb.ae",
        "airbnb.gy",
        "airbnb.com.tr",
        "airbnb.com.ec",
        "airbnb.com.mt",
        "airbnb.com.pe",
        "airbnb.co.ve",
        "airbnb.com.sv"],
        uber:["uber.com"],
        lyft:["lyft.com"],
        doordash:["doordash.com"],
        instacart:["instacart.com"],
        costco:["costco.com"],
        bestbuy:["bestbuy.com"],
        aliexpress:["aliexpress.com",
        "aliexpress.us",
        "aliexpress.ru"],
        alibaba:["alibaba.com",
        "alibaba.co.uk"],
        shopify:["shopify.com",
        "shopify.io",
        "shopify.dev"],
        etsy:["etsy.com",
        "etsy.me"],
        samsung:["samsung.com",
        "samsung.com.cn",
        "samsung.co.kr",
        "samsung.de",
        "samsung.com.br",
        "samsung.net",
        "samsung.cn"],
        sony:["sony.com"],
        nintendo:["nintendo.com",
        "nintendo.net",
        "nintendo.eu"],
        playstation:["playstation.com",
        "playstation.net"],
        xbox:["xbox.com"],
        evri:["evri.com"],
        dpd:["dpd.co.uk",
        "dpd.com"],
        usbank:["usbank.com"],
        pnc:["pnc.com"],
        tdbank:["td.com",
        "tdbank.com",
        "tdbank.ca"],
        truist:["truist.com",
        "truist.mobi"]
      };
      try{
        const cb=WO.customBrands||{

        };
        for(const k of Object.keys(cb)){
          const key=String(k).toLowerCase().replace(/[^a-z0-9]/g,
          "");
          key&&Array.isArray(cb[k])&&(BRANDS[key]=cb[k].map(d=>String(d).toLowerCase()))
        }

      }
      catch{

      }
      const here=(location.hostname||"").replace(/^www\./,
      "").toLowerCase(),
      parts=here.split("."),
      /* Use the PSL-aware registrable label; counting labels would compare Sony against "co" on sony.co.uk. */
      siteHost=SITE_BOUNDARY.site(here),
      sld=(siteHost.split(".")[0]||here),
      subdomainLabels=parts.slice(0,
      -siteHost.split(".").length),
      fullHost=here,
      visualNorm=s=>s.replace(/rn/g,
      "m").replace(/vv/g,
      "w").replace(/0/g,
      "o").replace(/1/g,
      "l").replace(/3/g,
      "e").replace(/5/g,
      "s").replace(/7/g,
      "t").replace(/8/g,
      "b").replace(/2/g,
      "z").replace(/6/g,
      "g").replace(/9/g,
      "g").replace(/\$/g,
      "s").replace(/@/g,
      "a").replace(/!/g,
      "i"),
      lev=(a,
      b)=>{
        const m=a.length,
        n=b.length;
        if(Math.abs(m-n)>2)return 99;
        const dp=Array.from({
          length:m+1
        },
        (_,
        i)=>[i,
        ...Array(n).fill(0)]);
        for(let j=0;
        j<=n;
        j++)dp[0][j]=j;
        for(let i=1;
        i<=m;
        i++)for(let j=1;
        j<=n;
        j++)dp[i][j]=a[i-1]===b[j-1]?dp[i-1][j-1]:1+Math.min(dp[i-1][j],
        dp[i][j-1],
        dp[i-1][j-1]);
        return dp[m][n]
      },
      KB={
        q:"wa",
        w:"qeas",
        e:"wrsd",
        r:"etdf",
        t:"rygf",
        y:"tuhg",
        u:"yijh",
        i:"uojk",
        o:"ipkl",
        p:"ol",
        a:"qwsz",
        s:"awedxz",
        d:"serfcx",
        f:"drtgvc",
        g:"ftyhbv",
        h:"gyujnb",
        j:"huiknm",
        k:"jiolm",
        l:"kop",
        z:"asx",
        x:"zsdc",
        c:"xdfv",
        v:"cfgb",
        b:"vghn",
        n:"bhjm",
        m:"njk"
      },
      isKbAdjacent=(a,
      b)=>KB[a]&&KB[a].includes(b)||KB[b]&&KB[b].includes(a),
      subIsKbTypo=(cand,
      brand)=>{
        if(cand.length!==brand.length)return!1;
        let diffs=0,
        adj=!1;
        for(let i=0;
        i<cand.length;
        i++)if(cand[i]!==brand[i]&&(diffs++,
        adj=isKbAdjacent(cand[i],
        brand[i])),
        diffs>1)return!1;
        return 1===diffs&&adj
      },
      isAdjacentSwap=(cand,
      brand)=>{
        if(cand.length!==brand.length||cand===brand)return!1;
        let i=0;
        while(i<cand.length&&cand[i]===brand[i])i++;
        return i+1<cand.length&&cand[i]===brand[i+1]&&cand[i+1]===brand[i]&&cand.slice(i+2)===brand.slice(i+2)
      },
      isTyposquat=(cand,
      brand)=>{
        if(cand===brand)return!1;
        const nc=visualNorm(cand),
        nb=visualNorm(brand);
        if(nc===nb)return!0;
        /* Short names collide too often for spelling distance alone; exact visual substitutions still count. */
        if(brand.length<4)return!1;
        if(cand.length===brand.length&&1===lev(cand,
        brand))return!0;
        if(nc.length===nb.length&&1===lev(nc,
        nb))return!0;
        if(isAdjacentSwap(cand,
        brand)||isAdjacentSwap(nc,
        nb))return!0;
        if(brand.length>=5&&1===Math.abs(cand.length-brand.length)){
          const longer=cand.length>brand.length?cand:brand,
          shorter=cand.length>brand.length?brand:cand,
          isPlainSuffix=longer.startsWith(shorter);
          if(!isPlainSuffix&&1===lev(cand,
          brand))return!0;
          if(!isPlainSuffix&&1===Math.abs(nc.length-nb.length)&&1===lev(nc,
          nb))return!0;
          if(isPlainSuffix&&longer.length>=2&&longer[longer.length-1]===longer[longer.length-2])return!0
        }
        return!1
      },
      /* Recognize owned brand TLDs such as .microsoft and .google only in the final label; ordinary brand-bearing domains
         still need spoof checks. */
      BRAND_TLDS={
        microsoft:["microsoft"],
        google:["google"],
        apple:["apple"],
        amazon:["amazon"],
        dhl:["dhl"]
      },
      isLegit=brand=>((BRAND_TLDS[brand]||[]).includes(parts[parts.length-1])||(BRANDS[brand]||[]).some(d=>fullHost===d||fullHost.endsWith("."+d))||"function"==typeof wardenOneBrandCountrySite&&wardenOneBrandCountrySite(fullHost,
      brand)),
      /* Place names and ordinary words too: halifax.ca is a city, nationwide.com an insurer. */
      COMMON_WORD_BRANDS=new Set(["apple",
      "halifax",
      "nationwide",
      "lloyds",
      "santander",
      "tsb",
      "ledger",
      "exodus",
      "blockchain",
      "kraken",
      "target",
      "visa",
      "square",
      "wise",
      "ups",
      "chase",
      "signal",
      "gemini",
      "crypto",
      "discord",
      "steam",
      "sony",
      "uber",
      "amex",
      "irs",
      "hmrc",
      "dpd",
      "pnc"]);
      let phishHit=null;
      const isPuny=/(^|\.)xn--/i.test(here),
      idnLabels=wardenOneIdnLabels(here),
      hasPhishWord=/(login|signin|sign-in|secure|security|verify|verification|account|update|confirm|wallet|recovery|unlock|suspended)/.test(here),
      /* The same list the grabber/payment host filter uses. A registrable
         domain on one of these is not proof of anything by itself, which is
         why it only ever promotes a hit that already matched a brand. */
      onThrowawayTld=/\.(cfd|sbs|top|xyz|click|link|rest|quest|cyou|icu|gq|cf|ml|ga|tk|work|monster|lol|zip|mov|hair|tattoo)$/i.test(here),
      /* Restricted government, military, and academic TLDs cannot be registered by arbitrary attackers
         for typosquatting (e.g. cisa.gov, jsps.go.jp). Explicit threat feeds still apply. */
      onAuthoritativeTld=/\.(gov|mil|edu|(?:gov|gob|gouv|go|govt|gv|ac|edu)\.[a-z]{2}|gc\.ca)$/i.test(here);
      if(!onAuthoritativeTld&&!/^(steamdb|appleinsider|9to5google|9to5mac|amazonaws|googleapis|googleusercontent|gstatic|applemusic|paypalobjects|fbcdn|akamai|cloudfront)/.test(sld)&&!(!hasPhishWord&&!onThrowawayTld&&/^(?:isbank|elle|switch|finance|stern|tbank|wbay|cbox|wish|loft|esri|etsi|nber|sber|user)$/.test(sld)))for(const brand of Object.keys(BRANDS)){
        if(isLegit(brand)){
          phishHit=null;
          break
        }
        if(idnLabels.some(label=>label.skeleton===brand||(BRANDS[brand]||[]).some(d=>d.includes(brand)&&label.skeleton===d.split(".")[0]))){
          phishHit={
            brand:brand,
            kind:"homograph",
            confidence:"high"
          }

        }
        /* An official domain inside the subdomain labels; santander.com.br merely shares a prefix. */
        else if((BRANDS[brand]||[]).some(d=>(here.startsWith(d+".")||here.includes("."+d+"."))&&!siteHost.startsWith(d+"."))){
          phishHit={
            brand:brand,
            kind:"subdomain-spoof",
            confidence:"medium"
          }

        }
        else if(isTyposquat(sld,
        brand)){
          /* For short brands (<=4 chars like visa, wise, uber, sony, ebay, xbox), plain QWERTY adjacency alone
             is too noisy for a full-page block unless visual substitution, a phishing word, or a throwaway TLD is present. */
          const shortBrand=brand.length<=4,
          hi=visualNorm(sld)===visualNorm(brand)||(!shortBrand&&subIsKbTypo(sld,
          brand))||(shortBrand&&subIsKbTypo(sld,
          brand)&&(hasPhishWord||onThrowawayTld));
          phishHit={
            brand:brand,
            kind:"typosquat",
            confidence:hi?"high":"medium"
          }

        }
        else sld!==brand||isLegit(brand)||COMMON_WORD_BRANDS.has(brand)?parts.includes(brand)&&sld!==brand&&!isLegit(brand)?phishHit={
          brand:brand,
          kind:"subdomain-spoof",
          /* A brand-like subdomain alone is weak evidence. Require a phishing token or throwaway TLD
             for high severity, since legitimate hosts also use common brand words. */
          confidence:hasPhishWord||onThrowawayTld?"high":"medium"
        }
        :sld!==brand&&(brand.length<=3?new RegExp("(?:^|-)"+brand+"(?:-|$)").test(sld):sld.includes(brand))&&sld.length<=brand.length+20&&hasPhishWord&&(phishHit={
          brand:brand,
          kind:"brand-in-name",
          confidence:"medium"
        }):phishHit={
          brand:brand,
          kind:"tld-swap",
          confidence:"high"
        };
        if(!phishHit&&hasPhishWord&&subdomainLabels.some(label=>label.includes(brand)&&/(login|signin|sign-in|secure|verify|verification|account|update|confirm|wallet|recovery|unlock|suspended)/.test(label)))phishHit={
          brand:brand,
          kind:"brand-in-name",
          confidence:"medium"
        };
        if(phishHit)break
      }
      /* A throwaway host with sign in words, whose page names a brand it does not belong to and posts the
         password to another site. Every part is needed: real sign in pages post to their own site. */
      if(!phishHit&&hasPhishWord&&onThrowawayTld){
        try{
          if("loading"===document.readyState&&!woPhishCheck.waited)return woPhishCheck.waited=!0,
          void woOn(document,
          "DOMContentLoaded",
          woPhishCheck,
          {
            once:!0
          });
          const pw=document.querySelector('form input[type="password"]'),
          form=pw&&(pw.form||pw.closest("form")),
          action=form&&form.getAttribute("action"),
          to=action?new URL(action,
          location.href):null;
          if(to&&/^https?:$/.test(to.protocol)&&!SITE_BOUNDARY.same(to.hostname,
          fullHost)){
            let label=String(document.title||"");
            document.querySelectorAll("h1").forEach((h,i)=>{
              i<3&&(label+=" "+String(h.textContent||""))
            }),
            label=label.toLowerCase().slice(0,
            600);
            if(/(sign\s*in|log\s*in|login|verify|account|password)/.test(label))for(const brand of Object.keys(BRANDS)){
              if(COMMON_WORD_BRANDS.has(brand)||isLegit(brand)||!new RegExp("\\b"+brand+"\\b").test(label))continue;
              if((BRANDS[brand]||[]).some(d=>to.hostname===d||to.hostname.endsWith("."+d)))continue;
              phishHit={
                brand:brand,
                kind:"brand-login-form",
                confidence:"medium"
              };
              break
            }
          }
        }
        catch(_){

        }
      }
      if(phishHit&&isPuny&&(phishHit.kind="homograph",
      phishHit.confidence="high"),
      phishHit){
        try{
          WO.__pageRisk=Object.assign({

          },
          WO.__pageRisk||{

          },
          {
            phishing:!0,
            brand:phishHit.brand,
            kind:phishHit.kind,
            confidence:phishHit.confidence
          })

        }
        catch(_){

        }
        if(log("warned_phishing",
        {
          matched:fullHost,
          brand:phishHit.brand,
          kind:phishHit.kind,
          confidence:phishHit.confidence
        }),
        WO.blockHighConfidencePhishing&&"high"===phishHit.confidence)return log("blocked_phishing",
        {
          matched:fullHost,
          brand:phishHit.brand,
          kind:phishHit.kind
        }),
        void((hit,
        brands)=>{
          const legit=(brands[hit.brand]||[])[0]||hit.brand+".com",
          KT={
            typosquat:"is a lookalike of",
            "tld-swap":"uses the exact name of",
            "subdomain-spoof":"puts the name of",
            "brand-in-name":"uses the name of",
            homograph:"uses lookalike characters to imitate"
          };
          let teardown=null,
          release=null;
          const stopPhishBlock=mountBlocker("rg-phish-block",
          ()=>{
            const host=buildOverlay("rg-phish-block",
            "#2a1236"),
            card=oDiv(host,
            "background:#faf2fe!important;color:#3d2a52!important;max-width:560px!important;width:100%!important;border:1px solid #d98a94!important;border-radius:18px!important;padding:28px!important;box-shadow:0 20px 60px rgba(0,0,0,.45)!important;font-family:Nunito,system-ui,sans-serif!important;");
            oDiv(card,
            "font-size:13px!important;font-weight:700!important;color:#b3261e!important;margin:0 0 8px 0!important;font-family:Nunito,system-ui,sans-serif!important;",
            "Likely phishing site blocked"),
            oDiv(card,
            "font-size:21px!important;font-weight:700!important;color:#2d1b40!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;margin:0 0 12px 0!important;line-height:1.35!important;",
            "This site "+(KT[hit.kind]||"imitates")+" "+hit.brand),
            oDiv(card,
            "color:#5f456f!important;margin:0 0 16px 0!important;font-size:13.5px!important;line-height:1.55!important;",
            "The address looks like a fake version of a well known brand. Sites like this are used to steal passwords and payment details. Do not enter any login or personal information here.");
            const ROW="background:#fbe9ec!important;border:1px solid #e3aab4!important;border-radius:8px!important;padding:10px 12px!important;margin:6px 0!important;word-break:break-all!important;font-family:ui-monospace,monospace!important;font-size:12.5px!important;",
            LBL="color:#6b4f82!important;font-size:12.5px!important;font-weight:700!important;margin:10px 0 3px 0!important;";
            oDiv(card,
            LBL,
            "You are on"),
            oTextDiv(card,
            ROW+"color:#8a1f2b!important;",
            String(location.hostname).slice(0,
            200)),
            oDiv(card,
            LBL,
            "The real site is"),
            oTextDiv(card,
            ROW+"color:#1f6a3e!important;border-color:#a6d6b8!important;background:#e6f5ec!important;",
            legit);
            const btns=oDiv(card,
            "display:flex!important;gap:10px!important;margin-top:20px!important;flex-wrap:wrap!important;");
            oBtn(btns,
            "background:#783593!important;color:#fff!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;",
            "Go to the real "+hit.brand,
            ()=>{
              teardown&&teardown();
              try{
                location.href="https://"+legit
              }
              catch(_){

              }

            }),
            oBtn(btns,
            "background:#eadcf4!important;color:#4a3661!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;",
            "Go back",
            ()=>{
              teardown&&teardown(),
              realGoBack()
            }),
            oBtn(btns,
            "background:transparent!important;color:#8a2f46!important;border:1px solid #d9a3b2!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;",
            "I understand the risk, continue",
            ()=>{
              teardown&&teardown()
            }),
            document.documentElement.appendChild(host),
            release=woDialog(host,
            card,
            {
              label:"WardenOne phishing warning",
              description:"This address imitates a well known brand. Go to the real site, go back, or continue at your own risk."
            })
          });
          teardown=()=>{
            release&&release(),
            release=null,
            stopPhishBlock()
          }
        })(phishHit,
        BRANDS);
        const KIND_TEXT={
          typosquat:"is a lookalike of",
          "tld-swap":"uses the exact name of",
          "subdomain-spoof":"puts the name of",
          "brand-in-name":"uses the name of",
          "brand-login-form":"asks for a password in the name of",
          homograph:"uses lookalike characters to imitate"
        },
        /* Use a non-modal alert bar for lower-confidence warnings. Announce it without stealing focus,
           and restore the close button’s focus ring after all:unset. */
        showPhishBar=()=>{
          if(!document.documentElement||document.getElementById("rg-phish-bar")||__woWarn.up("wo-formtrap-warn"))return;
          const bar=__woPhishBar=document.createElement("div");
          bar.id="rg-phish-bar",
          bar.setAttribute("role",
          "alert"),
          S(bar,
          "all:initial!important;position:fixed!important;top:0!important;left:0!important;right:0!important;width:100%!important;z-index:2147483646!important;background:#7f1d1d!important;color:#fff!important;font-family:system-ui,sans-serif!important;font-size:13px!important;padding:10px 14px!important;box-sizing:border-box!important;display:flex!important;align-items:center!important;gap:12px!important;box-shadow:0 4px 16px rgba(0,0,0,.4)!important;");
          const ring=woFocusRing(bar);
          const txt=document.createElement("div");
          S(txt,
          "flex:1!important;line-height:1.4!important;color:#fff!important;");
          const title=document.createElement("b");
          title.textContent="Possible phishing site.";
          const hostName=document.createElement("b");
          hostName.textContent=fullHost;
          const brand=document.createElement("b");
          brand.textContent=phishHit.brand,
          txt.appendChild(title),
          txt.append(" This domain ("),
          txt.appendChild(hostName),
          txt.append(") "+(KIND_TEXT[phishHit.kind]||"imitates")+" "),
          txt.appendChild(brand),
          txt.append(". Check the address carefully before entering any password or payment details."),
          bar.appendChild(txt);
          const x=document.createElement("button");
          S(x,
          "all:unset!important;cursor:pointer!important;color:#fca5a5!important;font-size:18px!important;padding:0 4px!important;flex:none!important;"),
          x.textContent="x",
          x.setAttribute("aria-label",
          "Dismiss phishing warning"),
          x.title="Dismiss",
          x.addEventListener("click",
          ()=>{
            ring.release(),
            bar.remove()
          }),
          bar.appendChild(x),
          document.documentElement.appendChild(bar)
        };
        document.documentElement?showPhishBar():woOn(document,"DOMContentLoaded",
        showPhishBar)
      }

    }),
    WO.warnGrabberDomains&&Array.isArray(WO.grabberDomains)){
      const host=(location.hostname||"").replace(/^www\./,
      "").toLowerCase(),
      hit=WO.grabberDomains.find(d=>host===d||host.endsWith("."+d));
      if(hit){
        WO.__frozen=!0,
        document.querySelectorAll('meta[http-equiv="refresh" i]').forEach(m=>{
          m.setAttribute("data-wo-disabled",
          m.getAttribute("content")||""),
          m.removeAttribute("content")
        }),
        log("detected_grabber_domain",
        {
          host:host,
          matched:hit
        });
        let teardown=null,
        release=null;
        const paint=()=>{
          const ov=buildOverlay("rg-grabber-warn",
          "#2a1236"),
          card=oDiv(ov,
          "background:#faf2fe!important;color:#3d2a52!important;max-width:560px!important;width:100%!important;border:1px solid #d98a94!important;border-radius:18px!important;padding:28px!important;box-shadow:0 20px 60px rgba(0,0,0,.45)!important;font-family:Nunito,system-ui,sans-serif!important;");
          oDiv(card,
          "font-size:21px!important;font-weight:700!important;color:#2d1b40!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;margin:0 0 6px 0!important;",
          "Known IP logger detected");
          const grabberMsg=oDiv(card,
          "color:#5f456f!important;margin:0 0 14px 0!important;font-size:13px!important;line-height:1.5!important;",
          "This domain (");
          appendBold(grabberMsg,
          hit),
          appendText(grabberMsg,
          ") is a known IP logger. These links exist to record the IP address of whoever clicks them."),
          oDiv(card,
          "background:#fbe9ec!important;border:1px solid #e3aab4!important;border-radius:10px!important;padding:12px!important;font-size:12.5px!important;color:#7a2230!important;margin:10px 0!important;line-height:1.5!important;",
          "WardenOne could not confirm whether this page request was blocked. Your public IP address and request information may already have been exposed. Leaving prevents further requests but cannot undo requests already sent."),
          oTextDiv(card,
          "background:#ede1f8!important;border:1px solid #d9bce9!important;border-radius:10px!important;padding:10px 12px!important;margin:8px 0!important;word-break:break-all!important;font-family:ui-monospace,monospace!important;font-size:12px!important;color:#4a3661!important;",
          host);
          const btns=oDiv(card,
          "display:flex!important;gap:10px!important;margin-top:18px!important;flex-wrap:wrap!important;");
          oBtn(btns,
          "background:#783593!important;color:#fff!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;",
          "Leave this page",
          ()=>{
            teardown&&teardown(),
            realGoBack()
          }),
          oBtn(btns,
          "background:#eadcf4!important;color:#4a3661!important;border-radius:11px!important;padding:11px 18px!important;font-size:13.5px!important;font-weight:700!important;font-family:Quicksand,Nunito,system-ui,sans-serif!important;",
          "Dismiss",
          ()=>{
            teardown&&teardown()
          }),
          document.documentElement.appendChild(ov),
          release=woDialog(ov,
          card,
          {
            label:"WardenOne IP-logger warning",
            description:"This link is a known IP-logger service. Leave the page, or dismiss this notice to stay."
          })
        };
        const stopGrabber=mountBlocker("rg-grabber-warn",
        paint);
        teardown=()=>{
          release&&release(),
          release=null,
          stopGrabber()
        }
      }

    }
    /* SEC-05: the build shares __woFingerprintNoise with child realms verbatim. Publish every verdict so children awaiting
       configuration can adopt it. */
    const applyFingerprintNoise=()=>{
      const strongNoise=WO.antiFingerprintNoise||WO.antiFingerprint;
      /* No early script settled the shield armed at page start, so the settings do: off undoes it, the stronger level
         replaces it while page code cannot have run yet, and otherwise it stays. */
      if(__woFpProvisional){
        if(!(strongNoise||WO.fingerprintShield)){
          __woFpUndo();
          __woRealmRecord=Object.freeze({v:1,noise:!1,webglBlocked:!1});
          return true
        }
        if(strongNoise&&__woFpEarly()){
          __woFpMax(__woFpUndo());
          return true
        }
        __woFpProvisional=null;
        return false
      }
      if(__woRealmRecord?.noise||!(strongNoise||WO.fingerprintShield))return false;
      try{
        __woRealmRecord=__woFingerprintNoise(__woInheritedRealm(),strongNoise?"max":"standard");
        log("antifingerprint_active",{});
        return true
      }
      catch(e){
        log("antifingerprint_failed",{error:String(e)});
        return false
      }
    };
    applyFingerprintNoise();
    __woRealmRecord||(__woRealmRecord=Object.freeze({
      v:1,
      noise:!1,
      webglBlocked:!1
    })),
    __woRealmRecord=Object.freeze(Object.assign({},__woRealmRecord,{webglBlocked:!0===WO.webglDisabled,clientHints:!0===WO.clientHintProtection})),
    __woWebGLControl.set(!0===WO.webglDisabled),
    __woRealmSettled();
    WO.capLeakyReferrer||__woRefCapOff();
    woOn(document,"wo-config-change",()=>{
      WO.capLeakyReferrer||__woRefCapOff()
    });
    woOn(document,"wo-config-change",()=>{
      if(!applyFingerprintNoise())return;
      __woRealmRecord=Object.freeze(Object.assign({},__woRealmRecord,{webglBlocked:!0===WO.webglDisabled,clientHints:!0===WO.clientHintProtection}));
      __woRealmSettled()
    });

    if(WO.blockWebRTCLeak)try{
      const IP_LOOKUP_HOST_RE=/(^|\.)(api\.ipify\.org|api64\.ipify\.org|ipify\.org|ipinfo\.io|ifconfig\.me|icanhazip\.com|ident\.me|checkip\.amazonaws\.com|ip-api\.com|ipapi\.co|ipwho\.is|myexternalip\.com|wtfismyip\.com|ipecho\.net|jsonip\.com|seeip\.org|ip2location\.io|ipdata\.co|db-ip\.com)$/i,
      ipLookupUrl=input=>{
        try{
          const raw="string"==typeof input?input:input&&input.url?input.url:String(input||""),
          u=new URL(raw,
          location.href);
          return/^(https?|wss?):$/i.test(u.protocol)&&IP_LOOKUP_HOST_RE.test(u.hostname)&&!IP_LOOKUP_HOST_RE.test(location.hostname)?u.href:null
        }
        catch(_){
          return null
        }

      };
      let ipLookupBlockCount=0;
      const noteIpLookup=url=>{
        ++ipLookupBlockCount<=50&&log("blocked_ip_lookup",
        {
          matched:url,
          why:"Blocked a page script from asking a third party IP echo service for your address."
        })
      },
      blockedIpLookupResponse=url=>{
        noteIpLookup(url);
        try{
          return Promise.resolve(new Response("",
          {
            status:403,
            statusText:"Blocked by WardenOne"
          }))
        }
        catch(_){
          return Promise.reject(new DOMException("IP lookup blocked by WardenOne",
          "SecurityError"))
        }

      };
      if(window.fetch){
        const realFetch=window.fetch;
        realFetch.__wardenoneIpPrivacy||(window.fetch=function(input,
        init){
          const hit=ipLookupUrl(input);
          return hit?blockedIpLookupResponse(hit):realFetch.apply(this,
          arguments)
        },
        Object.defineProperty(window.fetch,
        "__wardenoneIpPrivacy",
        {
          value:!0
        }))
      }
      if(navigator.sendBeacon){
        const realBeacon=navigator.sendBeacon.bind(navigator);
        realBeacon.__wardenoneIpPrivacy||((Object.prototype.hasOwnProperty.call(navigator,"sendBeacon")?navigator:Object.getPrototypeOf(navigator)).sendBeacon=function(url,
        data){
          const hit=ipLookupUrl(url);
          return hit?(noteIpLookup(hit),
          !0):realBeacon(url,
          data)
        },
        Object.defineProperty(navigator.sendBeacon,
        "__wardenoneIpPrivacy",
        {
          value:!0
        }))
      }
      if(window.XMLHttpRequest){
        const RX=window.XMLHttpRequest,
        realOpen=RX.prototype.open,
        realSend=RX.prototype.send;
        realOpen.__wardenoneIpPrivacy||(RX.prototype.open=function(method,
        url,
        ...rest){
          this.__wo_ip_lookup_url=ipLookupUrl(url);
          return realOpen.call(this,
          method,
          url,
          ...rest)
        },
        Object.defineProperty(RX.prototype.open,
        "__wardenoneIpPrivacy",
        {
          value:!0
        }));
        realSend.__wardenoneIpPrivacy||(RX.prototype.send=function(...args){
          if(!this.__wo_ip_lookup_url)return realSend.apply(this,
          args);
          noteIpLookup(this.__wo_ip_lookup_url);
          try{
            __woFailXhr(this)
          }
          catch(_){

          }

        },
        Object.defineProperty(RX.prototype.send,
        "__wardenoneIpPrivacy",
        {
          value:!0
        }))
      }
      /* An IP-lookup endpoint reached over WebTransport deanonymizes exactly as
         well as one reached over a socket. */
      if(window.WebTransport){
        const RealWT=window.WebTransport;
        RealWT.__wardenoneIpPrivacy||(window.WebTransport=function(url,
        options){
          const hit=ipLookupUrl(url);
          if(hit)throw noteIpLookup(hit),
          new DOMException("IP lookup transport blocked by WardenOne",
          "SecurityError");
          return void 0===options?new RealWT(url):new RealWT(url,
          options)
        },
        window.WebTransport.prototype=RealWT.prototype,
        Object.setPrototypeOf&&Object.setPrototypeOf(window.WebTransport,
        RealWT),
        Object.defineProperty(window.WebTransport,
        "__wardenoneIpPrivacy",
        {
          value:!0
        }))
      }
      if(window.WebSocket){
        const RealWS=window.WebSocket;
        RealWS.__wardenoneIpPrivacy||(window.WebSocket=function(url,
        protocols){
          const hit=ipLookupUrl(url);
          if(hit)throw noteIpLookup(hit),
          new DOMException("IP lookup socket blocked by WardenOne",
          "SecurityError");
          return new RealWS(url,
          protocols)
        },
        window.WebSocket.prototype=RealWS.prototype,
        Object.setPrototypeOf&&Object.setPrototypeOf(window.WebSocket,
        RealWS),
        Object.defineProperty(window.WebSocket,
        "__wardenoneIpPrivacy",
        {
          value:!0
        }))
      }
      if(window.EventSource){
        const RealES=window.EventSource;
        RealES.__wardenoneIpPrivacy||(window.EventSource=function(url,
        config){
          const hit=ipLookupUrl(url);
          if(hit)throw noteIpLookup(hit),
          new DOMException("IP lookup stream blocked by WardenOne",
          "SecurityError");
          return new RealES(url,
          config)
        },
        window.EventSource.prototype=RealES.prototype,
        Object.setPrototypeOf&&Object.setPrototypeOf(window.EventSource,
        RealES),
        Object.defineProperty(window.EventSource,
        "__wardenoneIpPrivacy",
        {
          value:!0
        }))
      }
      log("ip_privacy_guard_active",
      {

      })
    }
    catch(e){
      log("ip_privacy_guard_failed",
      {
        error:String(e)
      })
    }
    if(WO.blockWebRTCLeak&&!webrtcCompatHost&&WO.blockSuspiciousWebRTC)try{
      const RTC=window.RTCPeerConnection||window.webkitRTCPeerConnection||window.mozRTCPeerConnection;
      if(RTC){
        const Patched=function(cfg,
        constraints){
          cfg&&cfg.iceServers&&(cfg=Object.assign({

          },
          cfg,
          {
            iceServers:[]
          }));
          const pc=new RTC(cfg,
          constraints);
          try{
            Object.defineProperty(pc,
            "onicecandidate",
            {
              configurable:!0,
              enumerable:!0,
              get:()=>null,
              set(){

              }

            })
          }
          catch{

          }
          const realAdd=pc.addEventListener.bind(pc);
          let blockedIceListenerLogged=!1;
          pc.addEventListener=function(type,
          listener,
          opts){
            if("icecandidate"!==type)return realAdd(type,
            listener,
            opts);
            blockedIceListenerLogged||(blockedIceListenerLogged=!0,
            log("blocked_webrtc_candidate_listener",
            {

            }))
          };
          const scrubSdp=sdp=>sdp.replace(/^a=candidate:.*(\r\n|\n)/gim,
          "").replace(/^c=IN IP4 .*(\r\n|\n)/gim,
          "c=IN IP4 0.0.0.0\r\n").replace(/^c=IN IP6 .*(\r\n|\n)/gim,
          "c=IN IP6 ::\r\n").replace(/^o=(\S+) (\S+) (\S+) IN IP4 \S+/gim,
          "o=$1 $2 $3 IN IP4 0.0.0.0").replace(/^o=(\S+) (\S+) (\S+) IN IP6 \S+/gim,
          "o=$1 $2 $3 IN IP6 ::"),
          scrubCandidateText=text=>String(text||"").replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
          "0.0.0.0").replace(/\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){2,7}\b/gi,
          "::"),
          scrubDesc=desc=>{
            try{
              return desc&&desc.sdp?Object.assign({

              },
              desc,
              {
                sdp:scrubSdp(desc.sdp)
              }):desc
            }
            catch(_){
              return desc
            }

          },
          patchDescProducer=name=>{
            try{
              const real=pc[name]&&pc[name].bind(pc);
              if(!real)return;
              pc[name]=function(...args){
                try{
                  "function"==typeof args[0]&&(args[0]=(ok=>desc=>ok(scrubDesc(desc)))(args[0]))
                }
                catch(_){

                }
                const ret=real(...args);
                return ret&&ret.then?ret.then(scrubDesc):scrubDesc(ret)
              }
            }
            catch(_){

            }

          },
          scrubStatsReport=report=>{
            try{
              if(!report||"function"!=typeof report.forEach)return report;
              const out=new Map;
              report.forEach((value,
              key)=>{
                try{
                  const clean=Object.assign({

                  },
                  value);
                  ["address",
                  "ip",
                  "ipAddress",
                  "relatedAddress",
                  "networkType"].forEach(k=>{
                    k in clean&&(clean[k]="")
                  }),
                  "candidate"in clean&&(clean.candidate=scrubCandidateText(clean.candidate)),
                  "url"in clean&&/^stun:|^turns?:/i.test(String(clean.url||""))&&(clean.url=""),
                  "candidateType"in clean&&(clean.candidateType="relay"),
                  out.set(key,
                  clean)
                }
                catch(_){
                  out.set(key,
                  value)
                }

              });
              return out
            }
            catch(_){
              return report
            }

          },
          realSetLocal=pc.setLocalDescription.bind(pc);
          patchDescProducer("createOffer"),
          patchDescProducer("createAnswer");
          try{
            if(pc.setConfiguration){
              const realSetConfig=pc.setConfiguration.bind(pc);
              pc.setConfiguration=function(config){
                try{
                  config&&config.iceServers&&(config=Object.assign({

                  },
                  config,
                  {
                    iceServers:[]
                  }))
                }
                catch(_){

                }
                return realSetConfig(config)
              }
            }

          }
          catch(_){

          }
          try{
            if(pc.getStats){
              const realStats=pc.getStats.bind(pc);
              pc.getStats=function(...args){
                const ret=realStats(...args);
                return ret&&ret.then?ret.then(scrubStatsReport):scrubStatsReport(ret)
              }
            }

          }
          catch(_){

          }
          return pc.setLocalDescription=function(desc){
            try{
              desc=scrubDesc(desc)
            }
            catch{

            }
            return realSetLocal(desc)
          },
          ["localDescription",
          "currentLocalDescription",
          "pendingLocalDescription"].forEach(prop=>{
            try{
              const proto=Object.getPrototypeOf(pc),
              desc=Object.getOwnPropertyDescriptor(proto,
              prop)||Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype,
              prop);
              desc&&desc.get&&Object.defineProperty(pc,
              prop,
              {
                configurable:!0,
                enumerable:!0,
                get(){
                  const d=desc.get.call(this);
                  if(d&&d.sdp)try{
                    return{
                      type:d.type,
                      sdp:scrubSdp(d.sdp)
                    }

                  }
                  catch{
                    return d
                  }
                  return d
                }

              })
            }
            catch{

            }

          }),
          pc
        };
        Patched.prototype=RTC.prototype,
        window.RTCPeerConnection=Patched,
        window.webkitRTCPeerConnection&&(window.webkitRTCPeerConnection=Patched),
        window.mozRTCPeerConnection&&(window.mozRTCPeerConnection=Patched),
        log("webrtc_leak_guard_installed",
        {

        })
      }

    }
    catch(e){
      log("webrtc_guard_failed",
      {
        error:String(e)
      })
    }
    WO.blockWebRTCLeak&&log("webrtc_transport_preserved",
    {
      why:"IP-echo requests are blocked without rewriting WebRTC calls, ICE candidates, SDP, or stats."
    });
    try{
      let locationEventCount=0;
      const locationPrivacyOn=()=>!0===WO.blockGeolocation,
      noteLocation=(type,
      detail)=>{
        if(!(++locationEventCount>80))try{
          log(type,
          Object.assign({
            host:location.hostname
          },
          detail||{

          }))
        }
        catch(_){

        }

      },
      blockedLocationError=()=>({
        code:1,
        message:"Location access blocked by WardenOne",
        PERMISSION_DENIED:1,
        POSITION_UNAVAILABLE:2,
        TIMEOUT:3
      }),
      patchLocationMethod=(owner,
      name,
      replacement)=>{
        try{
          const real=owner&&owner[name];
          if("function"!=typeof real||real.__wardenoneLocationGuard||real.__wardenoneMediaShield)return!1;
          const wrapped=replacement(real.bind(owner));
          try{
            Object.defineProperty(wrapped,
            "__wardenoneLocationGuard",
            {
              value:!0
            }),
            Object.defineProperty(wrapped,
            "__wardenoneMediaShield",
            {
              value:!0
            })
          }
          catch(_){

          }
          try{
            Object.defineProperty(owner,
            name,
            {
              configurable:!0,
              writable:!0,
              value:wrapped
            })
          }
          catch(_){
            owner[name]=wrapped
          }
          return!0
        }
        catch(_){
          return!1
        }

      },
      deniedPermissionStatus=()=>({
        name:"geolocation",
        state:"denied",
        onchange:null,
        addEventListener(){

        },
        removeEventListener(){

        },
        dispatchEvent(){
          return!1
        }

      });
      if(navigator.geolocation){
        const geo=navigator.geolocation,
        liveGeoWatches=new Set,
        fakeGeoWatches=new Set;
        let fakeWatchId=-1;
        const clearLiveGeoWatches=()=>{
          try{
            if(!liveGeoWatches.size)return;
            const clear=geo.clearWatch&&geo.clearWatch.bind(geo);
            if(!clear)return liveGeoWatches.clear();
            Array.from(liveGeoWatches).forEach(id=>{
              try{
                clear(id)
              }
              catch(_){

              }

            }),
            liveGeoWatches.clear()
          }
          catch(_){

          }

        };
        patchLocationMethod(geo,
        "getCurrentPosition",
        real=>function(success,
        error,
        options){
          if(!locationPrivacyOn())return real(success,
          error,
          options);
          clearLiveGeoWatches(),
          noteLocation("blocked_geolocation",
          {
            action:"Location access",
            risk:"High",
            why:"Location Privacy is on"
          });
          try{
            "function"==typeof error&&setTimeout(()=>error(blockedLocationError()),
            0)
          }
          catch(_){

          }

        }),
        patchLocationMethod(geo,
        "watchPosition",
        real=>function(success,
        error,
        options){
          if(!locationPrivacyOn()){
            const id=real(success,
            error,
            options);
            try{
              null!=id&&liveGeoWatches.add(id)
            }
            catch(_){

            }
            return id
          }
          clearLiveGeoWatches(),
          noteLocation("blocked_geolocation",
          {
            action:"Location watch",
            risk:"High",
            why:"Location Privacy is on"
          });
          try{
            "function"==typeof error&&setTimeout(()=>error(blockedLocationError()),
            0)
          }
          catch(_){

          }
          const id=fakeWatchId--;
          return fakeGeoWatches.add(id),
          id
        }),
        patchLocationMethod(geo,
        "clearWatch",
        real=>function(id){
          const fake=fakeGeoWatches.has(id);
          try{
            fake&&fakeGeoWatches.delete(id);
            liveGeoWatches.delete(id)
          }
          catch(_){

          }
          try{
            return fake?void 0:real(id)
          }
          catch(_){

          }

        }),
        woOn(document,"wo-config-change",
        ()=>{
          locationPrivacyOn()&&clearLiveGeoWatches()
        })
      }
      if(navigator.permissions){
        patchLocationMethod(navigator.permissions,
        "query",
        real=>function(desc){
          try{
            if(locationPrivacyOn()&&desc&&"geolocation"===String(desc.name||"").toLowerCase())return Promise.resolve(deniedPermissionStatus())
          }
          catch(_){

          }
          return real(desc)
        }),
        patchLocationMethod(navigator.permissions,
        "request",
        real=>function(desc){
          try{
            if(locationPrivacyOn()&&desc&&"geolocation"===String(desc.name||"").toLowerCase())return Promise.resolve(deniedPermissionStatus())
          }
          catch(_){

          }
          return real(desc)
        }),
        patchLocationMethod(navigator.permissions,
        "revoke",
        real=>function(desc){
          try{
            if(locationPrivacyOn()&&desc&&"geolocation"===String(desc.name||"").toLowerCase())return Promise.resolve(deniedPermissionStatus())
          }
          catch(_){

          }
          return real(desc)
        })
      }
    }
    catch(e){
      log("location_guard_failed",
      {
        error:String(e)
      })
    }
    /* Apply one Media Shield decision to all camera/mic routes (COMPAT-01). Recent trusted input
       lets Chrome’s permission prompt decide; unattended calls need an existing browser grant.
       Use the captured permission query. Screen capture has no standing grant and still requires presence. */
    const MEDIA_PRESENCE_MS=1e4,
    __woRealPermissionQuery=(()=>{
      try{
        const p=navigator.permissions;
        return p&&"function"==typeof p.query?p.query.bind(p):null
      }
      catch(_){
        return null
      }

    })();
    function mediaPresence(){
      return recentPresence(MEDIA_PRESENCE_MS)
    }
    function capturePermissionState(name){
      try{
        if(!__woRealPermissionQuery)return Promise.resolve("prompt");
        return Promise.resolve(__woRealPermissionQuery({
          name:name
        })).then(status=>status&&"string"==typeof status.state?status.state:"prompt",
        ()=>"prompt")
      }
      catch(_){
        return Promise.resolve("prompt")
      }

    }
    function captureGranted(kinds){
      const names=[];
      kinds&&kinds.audio&&names.push("microphone");
      kinds&&kinds.video&&names.push("camera");
      return names.length?Promise.all(names.map(capturePermissionState)).then(states=>states.every(state=>"granted"===state)):Promise.resolve(!1)
    }
    function captureDecidedNow(present){
      return!1===WO.blockCameraMic||trustedMediaHost||!0===present
    }
    if(WO.mediaShield)try{
      let mediaEventCount=0;
      const recentMediaGesture=()=>mediaPresence(),
      mediaRisk={
        autoplay:"Low",
        webrtc:"High",
        capture:"High",
        screen:"Critical"
      },
      noteMedia=(type,
      detail)=>{
        if(!(++mediaEventCount>80))try{
          log(type,
          Object.assign({
            host:location.hostname
          },
          detail||{

          }))
        }
        catch(_){

        }

      },
      blockedPromise=(type,
      detail,
      message)=>(noteMedia(type,
      detail),
      Promise.reject(new DOMException(message||"Blocked by WardenOne Media Shield",
      "NotAllowedError"))),
      blockedLocationError=()=>({
        code:1,
        message:"Location access blocked by WardenOne",
        PERMISSION_DENIED:1,
        POSITION_UNAVAILABLE:2,
        TIMEOUT:3
      }),
      mediaKinds=constraints=>({
        audio:!(!constraints||!constraints.audio),
        video:!(!constraints||!constraints.video)
      }),
      captureAction=kinds=>kinds.audio&&kinds.video?"Camera and microphone access":kinds.video?"Camera access":kinds.audio?"Microphone access":"Media access",
      gestureDetail=()=>recentMediaGesture()?"You pressed something on this page just before.":"Nothing on this page was pressed first.",
      patchMethod=(owner,
      name,
      replacement)=>{
        try{
          const real=owner&&owner[name];
          if("function"!=typeof real||real.__wardenoneMediaShield)return!1;
          const wrapped=replacement(real.bind(owner));
          try{
            Object.defineProperty(wrapped,
            "__wardenoneMediaShield",
            {
              value:!0
            })
          }
          catch(_){

          }
          /* A navigator method lives on Navigator.prototype in a real browser; an own copy on navigator gives the extension away. */
          const home=owner===navigator&&!Object.prototype.hasOwnProperty.call(owner,name)?Object.getPrototypeOf(owner):owner;
          try{
            Object.defineProperty(home,
            name,
            {
              configurable:!0,
              writable:!0,
              value:wrapped
            })
          }
          catch(_){
            home[name]=wrapped
          }
          return!0
        }
        catch(_){
          return!1
        }

      },
      md=navigator.mediaDevices;
      if(navigator.geolocation){
        const geo=navigator.geolocation,
        geoBlockOn=()=>!0===WO.blockGeolocation;
        patchMethod(geo,
        "getCurrentPosition",
        real=>function(success,
        error,
        options){
          if(!geoBlockOn())return real(success,
          error,
          options);
          noteMedia("blocked_geolocation",
          {
            action:"Location access",
            risk:"High",
            why:gestureDetail()
          });
          try{
            "function"==typeof error&&setTimeout(()=>error(blockedLocationError()),
            0)
          }
          catch(_){

          }

        }),
        patchMethod(geo,
        "watchPosition",
        real=>function(success,
        error,
        options){
          if(!geoBlockOn())return real(success,
          error,
          options);
          noteMedia("blocked_geolocation",
          {
            action:"Location watch",
            risk:"High",
            why:gestureDetail()
          });
          try{
            "function"==typeof error&&setTimeout(()=>error(blockedLocationError()),
            0)
          }
          catch(_){

          }
          return 0
        });
        navigator.permissions&&patchMethod(navigator.permissions,
        "query",
        real=>function(desc){
          try{
            if(geoBlockOn()&&desc&&"geolocation"===String(desc.name||"").toLowerCase())return Promise.resolve({
              name:"geolocation",
              state:"denied",
              onchange:null,
              addEventListener(){

              },
              removeEventListener(){

              },
              dispatchEvent(){
                return!1
              }

            })
          }
          catch(_){

          }
          return real(desc)
        })
      }
      if(md&&md.getUserMedia&&patchMethod(md,
      "getUserMedia",
      real=>function(constraints){
        const kinds=mediaKinds(constraints),
        present=recentMediaGesture(),
        detail={
          action:captureAction(kinds),
          audio:kinds.audio,
          video:kinds.video,
          risk:mediaRisk.capture,
          why:gestureDetail()
        },
        run=()=>{
        noteMedia(present?"warned_media_capture":"warned_hidden_media_capture",
        detail);
        try{
          const ret=real(constraints);
          return ret&&ret.then?ret.then(stream=>{
            try{
              window.postMessage(__woSignedNotice({
                source:"wardenone-media",
                token:__woToken,
                active:!0,
                kind:"media"
              },
              "1"),
              "*");
              const tracks=stream.getTracks?stream.getTracks():[];
              /* Poll capture tracks until inactive because stop() emits no ended event.
                 Retain ended as the fast path and clear the poll once recording stops. */
              const woMediaIdle=()=>{
                try{
                  if(tracks.some(x=>"live"===x.readyState))return!1;
                  window.postMessage(__woSignedNotice({
                    source:"wardenone-media",
                    token:__woToken,
                    active:!1,
                    kind:"media"
                  },
                  "0"),
                  "*");
                  return!0
                }
                catch(_){
                  return!0
                }

              },
              woMediaPoll=__woInterval(()=>{
                woMediaIdle()&&clearInterval(woMediaPoll)
              },
              2e3);
              tracks.forEach(tr=>tr.addEventListener&&tr.addEventListener("ended",
              ()=>{
                woMediaIdle()&&clearInterval(woMediaPoll)
              }))
            }
            catch(_){

            }
            return stream
          }):ret
        }
        catch(_){
          return real(constraints)
        }

        };
        /* Present, off, or an exempt host: the browser decides, now, in the same task as the
           page's call. Only a request made with nobody at the page waits on Chrome's record. */
        if(!kinds.audio&&!kinds.video||captureDecidedNow(present))return run();
        return captureGranted(kinds).then(granted=>granted?run():blockedPromise("blocked_media_capture",
        detail,
        "Camera/microphone access blocked by WardenOne"))
      }),
      md&&md.getDisplayMedia&&patchMethod(md,
      "getDisplayMedia",
      real=>function(constraints){
        const present=recentMediaGesture(),
        detail={
          action:"Screen capture",
          video:!0,
          risk:mediaRisk.screen,
          why:gestureDetail()
        };
        /* Never pre-authorized: Chrome keeps no standing grant for the screen and puts its
           picker up every time, so presence is the whole test. Nobody at the page, no picker. */
        return!1===WO.blockScreenCapture||trustedMediaHost||present?(noteMedia(present?"warned_screen_capture":"warned_hidden_screen_capture",
        detail),
        real(constraints)):blockedPromise("blocked_screen_capture",
        detail,
        "Screen capture blocked by WardenOne")
      }),
      ["getUserMedia",
      "webkitGetUserMedia",
      "mozGetUserMedia",
      "msGetUserMedia"].forEach(name=>{
        patchMethod(navigator,
        name,
        real=>function(constraints,
        onSuccess,
        onError){
          const kinds=mediaKinds(constraints),
          present=recentMediaGesture(),
          detail={
            action:captureAction(kinds),
            audio:kinds.audio,
            video:kinds.video,
            risk:mediaRisk.capture,
            why:gestureDetail(),
            legacy:!0
          },
          run=()=>(noteMedia(present?"warned_media_capture":"warned_hidden_media_capture",
          detail),
          real(constraints,
          onSuccess,
          onError)),
          refuse=()=>{
            noteMedia("blocked_media_capture",
            detail);
            try{
              "function"==typeof onError&&setTimeout(()=>onError(new DOMException("Camera/microphone access blocked by WardenOne",
              "NotAllowedError")),
              0)
            }
            catch(_){

            }

          };
          if(!kinds.audio&&!kinds.video||captureDecidedNow(present))return run();
          captureGranted(kinds).then(granted=>{
            granted?run():refuse()
          })
        })
      }),
      !1!==WO.blockAutoplayMedia&&!trustedMediaHost&&window.HTMLMediaElement){
        const isMediaElement=el=>el&&/^(AUDIO|VIDEO)$/i.test(el.tagName||""),
        hiddenMedia=el=>{
          try{
            const cs=getComputedStyle(el),
            r=el.getBoundingClientRect();
            return!(!el.hidden&&"none"!==cs.display&&"hidden"!==cs.visibility&&0!==Number(cs.opacity)&&(!("loading"!==document.readyState&&r.width<=2&&r.height<=2)||el.controls||el.hasAttribute("controls")))
          }
          catch(_){
            return!1
          }

        },
        mediaInsidePlayerShell=el=>{
          try{
            return!!playerShellFor(el)
          }
          catch(_){
            return!1
          }

        },
        /* Players ask whether they may autoplay, muted and then with sound, by playing a detached copy of a tiny clip held
           in the page itself (CNN's player does both). It can show and fetch nothing, and whether sound may autoplay is the
           browser's own call. Refusing either left CNN's player waiting forever. */
        autoplayProbe=el=>{
          try{
            return!el.isConnected&&/^data:video\//i.test(String(el.getAttribute("src")||""))
          }
          catch(_){
            return!1
          }

        },
        playBlockReason=el=>isMediaElement(el)&&"VIDEO"===el.tagName&&!mediaInsidePlayerShell(el)&&!autoplayProbe(el)&&hiddenMedia(el)?"Hidden media player":"";
        try{
          const proto=window.HTMLMediaElement.prototype,
          realPlay=proto&&proto.play;
          if(realPlay&&!realPlay.__wardenoneHiddenMediaGuard){
            const guardedPlay=function(){
              const reason=WO.mediaShield&&!1!==WO.blockAutoplayMedia?playBlockReason(this):"";
              if(reason&&!recentMediaGesture()){
                noteMedia("blocked_hidden_media",{
                  action:reason,
                  tag:"video",
                  risk:mediaRisk.autoplay,
                  hidden:!0
                });
                return Promise.reject(new DOMException("Hidden autoplay blocked by WardenOne","NotAllowedError"))
              }
              return realPlay.apply(this,arguments)
            };
            Object.defineProperty(guardedPlay,"__wardenoneHiddenMediaGuard",{value:!0});
            proto.play=guardedPlay
          }
        }
        catch(_){

        }
      }
      if(!0===WO.blockSuspiciousWebRTC&&!webrtcCompatHost){
        const patchRTC=name=>{
          try{
            const RTC=window[name];
            if("function"!=typeof RTC||RTC.__wardenoneMediaShield)return;
            const ShieldedRTC=function(cfg,
            constraints){
              if(!recentMediaGesture())throw noteMedia("blocked_suspicious_webrtc",
              {
                action:"RTCPeerConnection",
                risk:mediaRisk.webrtc,
                why:"Created without a recent user action"
              }),
              new DOMException("Suspicious WebRTC connection blocked by WardenOne",
              "SecurityError");
              return new RTC(cfg,
              constraints)
            };
            ShieldedRTC.prototype=RTC.prototype;
            try{
              Object.setPrototypeOf(ShieldedRTC,
              RTC)
            }
            catch(_){

            }
            try{
              Object.defineProperty(ShieldedRTC,
              "__wardenoneMediaShield",
              {
                value:!0
              })
            }
            catch(_){

            }
            window[name]=ShieldedRTC
          }
          catch(_){

          }

        };
        patchRTC("RTCPeerConnection"),
        patchRTC("webkitRTCPeerConnection"),
        patchRTC("mozRTCPeerConnection")
      }
      log("media_shield_active",
      {

      })
    }
    catch(e){
      log("media_shield_failed",
      {
        error:String(e)
      })
    }
    /* Speech recognition, guarded alongside getUserMedia, can access the mic through a separate API.
       Deny through the native not-allowed error/end events rather than throwing from start().
       Chrome recognition may send audio to a speech service; trusted-media exemptions still apply. */
    if(WO.mediaShield)try{
      const SR_HOSTS=["SpeechRecognition",
      "webkitSpeechRecognition"];
      let srLogged=0;
      const srNote=(type,
      detail)=>{
        if(!(++srLogged>3))try{
          log(type,
          detail)
        }
        catch(_){

        }

      },
      srDeny=self=>{
        /* Emulate a permission denial on the object the page is holding, on a later turn
        so the page's own start() call has returned first -- the browser does the same. */
        setTimeout(()=>{
          for(const ev of["error",
          "end"])try{
            const e=new Event(ev);
            "error"===ev&&(e.error="not-allowed",
            e.message="Blocked by WardenOne Media Shield");
            const handler=self["on"+ev];
            "function"==typeof handler&&handler.call(self,
            e),
            self.dispatchEvent&&self.dispatchEvent(e)
          }
          catch(_){

          }

        },
        0)
      };
      SR_HOSTS.forEach(name=>{
        try{
          const ctor=window[name],
          proto=ctor&&ctor.prototype,
          realStart=proto&&proto.start;
          if("function"!=typeof realStart||realStart.__wardenoneSpeechGuard)return;
          proto.start=Object.assign(function(...args){
            const present=mediaPresence(),
            self=this,
            decide=blocked=>{
              srNote(blocked?"blocked_speech_capture":"warned_speech_capture",
              {
                api:name,
                severity:"High",
                confidence:"Very high",
                why:blocked?"This page tried to start speech recognition with no click or keypress from you and no standing microphone permission here. It listens through your microphone by a route that does not go through the camera and microphone permission the rest of Media Shield watches, and Chrome sends the audio away to be transcribed rather than doing it on your machine.":present?"This page started speech recognition, which listens through your microphone and sends the audio away to be transcribed. You had just used the page, so the browser decided.":"This page started speech recognition, which listens through your microphone and sends the audio away to be transcribed, without a recent click. Either you have already allowed the microphone here in Chrome, or blocking camera and microphone access is turned off.",
                action:blocked?"If you came here to dictate or use voice search, press the page's own button and it will ask again through Chrome. To stop this here for good, turn Block camera & microphone off for this site in the popup.":"If you did not start this yourself, leave the page. It is listening.",
                outcome:blocked?"Refused the same way the browser refuses it, so the page sees an ordinary permission denial.":"Recorded only; listening was not blocked."
              });
              if(blocked)return void srDeny(self);
              return realStart.apply(self,
              args)
            };
            if(captureDecidedNow(present))return decide(!1);
            /* Nobody at the page: a microphone the reader already allowed here in Chrome may
               start, on the next turn, exactly as the browser would have let it. The page's own
               error has no caller left to reach on this path, so it is swallowed here only. */
            captureGranted({
              audio:!0,
              video:!1
            }).then(granted=>{
              try{
                decide(!granted)
              }
              catch(_){

              }

            })
          },
          {__wardenoneSpeechGuard:!0})
        }
        catch(_){

        }

      })
    }
    catch(_){

    }
    /* Back-button trapping. Detect repeated same-URL pushes after popstate; allow one for modal restoration,
       then refuse re-arming without altering existing history. BFCache restores may also replay a URL. */
    if(WO.backTrapGuard&&WO_TOP)try{
      let btLastPop=0,
      btRearms=0,
      btGestureAt=0,
      btBurstStarted=0,
      btRecentTargets=[],
      btPendingLink="",
      btPendingLinkAt=0,
      btDepartedLink="",
      btRestoredAt=0,
      btRestoreReload=!1,
      btWarned=!1;
      /* How long after Back a push still counts as answering it. */
      const BT_POP_WINDOW=1200,
      /* How long a real interaction keeps vouching for the pushes that follow. Generous,
      because a single-page app can take a moment to finish a transition it started. */
      BT_GESTURE_WINDOW=5e3,
      /* Only a rapid run that keeps recycling one or two addresses resembles a history
      burial. Distinct startup routes and replaceState calls must be left alone. */
      BT_REPEAT_WINDOW=2e3;
      const btUrl=()=>{
        try{return String(location.href||"")}catch(_){return""}
      },
      btTarget=u=>{
        if(null==u||""===u)return btUrl();
        /* An address that cannot be resolved returns something no href can equal, so a push
        we failed to understand is allowed through rather than refused. Erring the other way
        would let one unparseable url turn this into a block on an ordinary page. */
        try{return new URL(String(u),btUrl()).href}catch(_){return""}
      },
      /* One notice per page whichever way the page went about it: they are the same abuse
      wearing different clothes, and a person who has just been told Back is being fought
      does not need telling three times. The wording says which one it was. */
      btNotice=(why,outcome,action)=>{
        if(btWarned)return;
        btWarned=!0;
        try{
          log("warned_back_trap",
          {
            severity:"Medium",
            confidence:"High",
            why:why,
            action:action||"Press Back again. It should leave now. If the page keeps fighting, close the tab; nothing on it needs you to stay.",
            outcome:outcome+" Your history itself was not rewritten. Nothing already in it was changed or removed."
          })
        }
        catch(_){

        }

      },
      /* What separates an app from a trap is not how many entries it adds but whether anyone
      asked. Every ordinary interaction vouches for the pushes that follow it -- scrolling and
      wheeling included, or an endless list would run out of budget for behaving normally. */
      btGesture=e=>{
        const now=Date.now();
        if(e&&e.isTrusted!==!1&&/^(pointerdown|mousedown|keydown|touchstart|click)$/.test(e.type||"")){
          try{
            const link=e.target&&e.target.closest&&e.target.closest("a[href],area[href]");
            if(link&&!link.hasAttribute("download")&&(!link.target||link.target==="_self")){
              const target=btTarget(link.href||link.getAttribute("href"));
              if(target&&target!==btUrl()){
                btPendingLink=target,
                btPendingLinkAt=now;
                if(target===btDepartedLink)btRestoredAt=0
              }
            }
          }
          catch(_){

          }
        }
        now-btGestureAt<150||(btGestureAt=now,
        btBurstStarted=0,
        btRecentTargets=[])
      };
      for(const btEv of["pointerdown","mousedown","keydown","touchstart","click","wheel","scroll"])woOn(window,
      btEv,
      btGesture,
      {capture:!0,passive:!0});
      woOn(window,
      "popstate",
      ()=>{
        btLastPop=Date.now()
      });
      woOn(window,"pagehide",()=>{
        btDepartedLink=Date.now()-btPendingLinkAt<5e3?btPendingLink:""
      });
      woOn(window,"pageshow",e=>{
        btRestoredAt=e&&e.persisted&&btDepartedLink&&btDepartedLink!==btUrl()?Date.now():0
      });
      const btWatch=name=>{
        try{
          const real=history&&history[name];
          if("function"!=typeof real||real.__wardenoneBackTrap)return;
          const wrapped=function(state,
          title,
          url){
            /* Resolve before calling the native method so repeated same-URL re-arming can be refused.
               Allow the first post-Back push for apps restoring a modal. */
            try{
              const btNow=Date.now();
              /* A restored page may finish a stale AJAX request after Back. Refuse only
              a push to the exact same-tab link that took the reader away. */
              if(name==="pushState"&&btRestoredAt&&(btRestoreReload||btNow-btRestoredAt<BT_POP_WINDOW)&&btTarget(url)===btDepartedLink){
                if(!btRestoreReload){
                  btRestoreReload=!0;
                  btNotice("After Back restored this page, a delayed request tried to reopen the link you had just left.",
                  "The stale history entry was refused and this page refreshed to restore its content.",
                  "You can continue from the page you returned to.");
                  /* Refusing the URL alone still lets the stale response replace the page body. */
                  try{location.reload()}catch(_){

                  }
                }
                return
              }
              if(name==="pushState"&&btUrl()===btTarget(url)&&btLastPop&&btNow-btLastPop<BT_POP_WINDOW&&++btRearms>=2)return void btNotice("Each time you pressed Back this page put the same address straight back into your history, so Back could not leave. Pages that do this are usually trying to keep you on a scam or a fake alert.",
              "The repeat entries were refused, so Back works again.");
              /* Unprompted history entries can trap Back navigation; distinguish them from user-driven app routes. */
              if(name==="pushState"&&(!btGestureAt||btNow-btGestureAt>BT_GESTURE_WINDOW)){
                if(!btBurstStarted||btNow-btBurstStarted>BT_REPEAT_WINDOW){
                  btBurstStarted=btNow,
                  btRecentTargets=[]
                }
                btRecentTargets.push(btTarget(url));
                btRecentTargets.length>8&&btRecentTargets.shift();
                if(btRecentTargets.length>=7&&new Set(btRecentTargets).size<=2)return void btNotice("This page kept recycling the same addresses in your history without you doing anything. That is a way of burying the page you came from, so Back has to be pressed over and over before it can leave.",
                "The repeat entries were refused, so Back needs one press.")
              }
            }
            catch(_){

            }
            return real.apply(this,
            arguments)
          };
          wrapped.__wardenoneBackTrap=!0,
          history[name]=wrapped
        }
        catch(_){

        }

      },
      /* Third shape: you press Back and the page immediately sends you forward again, so the
      entry you just left is the entry you are on. Refused only inside the window after Back,
      because a Next button on a gallery is the same call and has every right to work. */
      btRefuseForward=()=>btLastPop&&Date.now()-btLastPop<BT_POP_WINDOW&&(btNotice("You pressed Back and this page sent you straight forward again, so Back could not take you anywhere.",
      "The forward jump was refused, so Back works."),
      !0),
      btWatchForward=()=>{
        try{
          const realGo=history&&history.go;
          "function"!=typeof realGo||realGo.__wardenoneBackTrap||(history.go=Object.assign(function(delta){
            try{
              if((Number(delta)||0)>0&&btRefuseForward())return
            }
            catch(_){

            }
            return realGo.apply(this,
            arguments)
          },
          {__wardenoneBackTrap:!0}));
          const realForward=history&&history.forward;
          "function"!=typeof realForward||realForward.__wardenoneBackTrap||(history.forward=Object.assign(function(){
            try{
              if(btRefuseForward())return
            }
            catch(_){

            }
            return realForward.apply(this,
            arguments)
          },
          {__wardenoneBackTrap:!0}))
        }
        catch(_){

        }

      };
      btWatch("pushState"),
      btWatchForward()
    }
    catch(_){

    }
    /* Record payment sheets, idle detection and install prompts without blocking Chrome’s consent flow. */
    if(WO.capabilityGuard)try{
      let capLogged=0;
      const capNote=(type,
      detail)=>{
        if(!(++capLogged>4))try{
          log(type,
          detail)
        }
        catch(_){

        }

      },
      capWrap=(owner,
      name,
      onCall)=>{
        try{
          const real=owner&&owner[name];
          if("function"!=typeof real||real.__wardenoneCapability)return;
          const wrapped=function(...args){
            try{onCall.call(this,args)}catch(_){ }
            return real.apply(this,
            args)
          };
          wrapped.__wardenoneCapability=!0,
          owner[name]=wrapped
        }
        catch(_){

        }

      };
      /* Only which payment methods were offered. Amounts and line items are the
      user's own transaction and have no business in a history file. */
      capWrap(window.PaymentRequest&&PaymentRequest.prototype,
      "show",
      function(){
        let methods="";
        try{
          methods=(this&&this.__woMethods||[]).slice(0,
          4).join(", ")
        }
        catch(_){

        }
        capNote("warned_payment_sheet",
        {
          methods:String(methods).slice(0,
          80),
          severity:"Medium",
          confidence:"High",
          why:"This site opened Chrome's payment sheet. Nothing is paid unless you confirm it there, but a checkout you did not start is worth a second look.",
          action:"Only confirm if you meant to buy something here. Check the site is who you think it is first.",
          outcome:"Recorded only; the sheet was not interfered with."
        })
      });
      try{
        const RealPayment=window.PaymentRequest;
        if("function"==typeof RealPayment&&!RealPayment.__wardenoneCapability){
          const WrappedPayment=function(methodData,
          ...rest){
            const made=new RealPayment(methodData,
            ...rest);
            try{
              made.__woMethods=(Array.isArray(methodData)?methodData:[]).map(entry=>String(entry&&entry.supportedMethods||"").slice(0,
              40)).filter(Boolean)
            }
            catch(_){

            }
            return made
          };
          WrappedPayment.prototype=RealPayment.prototype,
          WrappedPayment.__wardenoneCapability=!0,
          window.PaymentRequest=WrappedPayment
        }
      }
      catch(_){

      }
      capWrap(window.IdleDetector&&IdleDetector.prototype,
      "start",
      ()=>{
        capNote("warned_idle_watch",
        {
          severity:"Medium",
          confidence:"High",
          why:"This site started watching whether you are at the keyboard and whether your screen is locked. That is presence tracking; it does not need it to show you a page.",
          action:"If you did not expect it, remove this site's idle-detection permission in Chrome's site settings.",
          outcome:"Recorded only; the watch was not stopped."
        })
      });
      /* The event object belongs to the page once its own listener runs, so the
      only chance to see prompt() being called is to wrap it on the way past. */
      woOn(window,
      "beforeinstallprompt",
      event=>{
        try{
          const real=event&&event.prompt;
          if("function"!=typeof real||real.__wardenoneCapability)return;
          const wrapped=function(...args){
            /* Our own bookkeeping must never be what breaks the page's install prompt,
            which is why every other wrapper here shields the call the same way. */
            try{capNote("warned_app_install_prompt",
            {
              severity:"Medium",
              confidence:"High",
              why:"This site asked to install itself as an app. An installed site opens in its own window with no address bar, so there is nothing on screen afterwards to tell you which site you are looking at.",
              action:"Only install sites you trust and meant to install. Cancel if you did not ask for this.",
              outcome:"Recorded only; the install prompt was not blocked."
            })}catch(_){ }
            return real.apply(this,
            args)
          };
          wrapped.__wardenoneCapability=!0;
          try{
            event.prompt=wrapped
          }
          catch(_){

          }

        }
        catch(_){

        }

      },
      !0);
      /* Record service-worker registration without blocking offline apps or push.
         Log scope breadth, not its path. Notifications created inside workers remain outside this hook. */
      capWrap("undefined"!=typeof navigator&&navigator.serviceWorker,
      "register",
      function(args){
        /* register() can return an existing worker. A current controller distinguishes that from installation
           without an async registration-list race. Hard reloads can be uncontrolled despite an existing worker. */
        let existing=!1;
        try{
          existing=!!(navigator&&navigator.serviceWorker&&navigator.serviceWorker.controller)
        }
        catch(_){

        }
        let whole=!0;
        try{
          const opt=args&&args[1],
          scope=opt&&opt.scope?String(opt.scope):"/";
          whole="/"===new URL(scope,
          location.href).pathname
        }
        catch(_){

        }
        capNote("warned_service_worker",
        {
          /* Include the host so an entry remains identifiable after its tab closes; omit the script path. */
          host:location.hostname,
          matched:whole?"whole site":"part of the site",
          /* Report existing service workers for clear-on-leave tracking, without claiming a new installation or showing its
             card. */
          existing:existing,
          severity:"Medium",
          confidence:"Very high",
          why:existing
            ?location.hostname+" already had a service worker, and asked for it again on this visit. Nothing new was installed. A worker sits in front of every request to "+(whole?"the whole site":"part of the site")+" and stays until the site's data is cleared."
            :location.hostname+" installed a service worker. It stays after you close the tab and sits in front of every request to "+(whole?"the whole site":"part of the site")+" from then on, including visits you make later. That is how sites work offline and how push notifications arrive, so it is ordinary, but it is also the one thing a page can leave behind.",
          action:"Nothing to do if you use this site. If you do not recognize it, clearing the site's data in Chrome removes the worker with it.",
          outcome:"Recorded only; the worker was registered. The address it was registered from is not stored, only how much of the site it covers."
        })
      })
    }
    catch(_){

    }
    /* Detect permission bait and page-created scam notifications; permission-chain.js owns prompt tracking.
       A notification from a service worker's push event is outside this hook; content scripts cannot reach it.
       Store matched shapes, not notification text. */
    if(WO.notificationAbuseGuard&&!trustedMediaHost)try{
      /* Match imperative Allow-button instructions, not prose such as "allow us to continue". */
      const NOTIF_COAX=/\b(?:click|press|tap|hit|select|choose)\s+(?:on\s+)?(?:the\s+)?["'\u201C\u2018]?allow["'\u201D\u2019]?\b|\ballow\s+(?:the\s+)?notifications?\s+(?:to|and|for)\b|\ballow\s+to\s+continue\b|\ballow\b(?!\s+(?:me|us|you|him|her|them|it|my|our|your|their|people|users|readers|creators|supporters|subscribers|members|visitors|customers|anyone|everyone)\b)[^.\n]{0,40}\b(?:to\s+continue|to\s+watch|to\s+download|to\s+proceed|if\s+you\s+are\s+not\s+a\s+robot)\b/i,
      NOTIF_SCAM=[[/\b(?:virus|malware|trojan|spyware|ransomware)\b[^.\n]{0,60}\b(?:detect|found|infect|remove|clean|scan)/i,
      "fake malware alert"],
      [/\byour\s+(?:pc|computer|device|system|iphone|android|mac|windows)\b[^.\n]{0,40}\b(?:is|has been|was)\b[^.\n]{0,30}\b(?:infect|hack|compromis|at risk|damaged)/i,
      "fake malware alert"],
      [/\(\s*\d+\s*\)\s*(?:new\s+)?(?:message|notification|match|friend)/i,
      "fake unread-message badge"],
      [/\byou(?:'ve| have)?\s+won\b|\bclaim\s+your\b|\bcongratulations\b[^.\n]{0,40}\b(?:winner|prize|reward|gift)/i,
      "prize bait"],
      [/\b(?:subscription|licence|license|antivirus)\b[^.\n]{0,40}\b(?:expired|expiring|has ended|renew)/i,
      "fake expiry notice"],
      [/\bupdate\s+(?:your\s+)?(?:flash|player|browser|chrome|driver|software)\b/i,
      "fake update prompt"],
      [/\b(?:security\s+alert|immediate\s+action|act\s+now|final\s+warning)\b/i,
      "urgency bait"]],
      /* No real human check uses the notification prompt, so an Allow instruction beside one is a lure. */
      NOTIF_VERIFY=/\bnot\s+a\s+(?:ro)?bot\b|\bare\s+(?:a\s+)?(?:human|real\s+person)\b|\bprove\s+(?:that\s+)?you(?:'re|\s+are)?\b|\bverify\s+(?:that\s+)?you(?:'re|\s+are)?\b|\b(?:human|robot|bot|age)\s+(?:verification|check)\b|\bcaptcha\b|\byou\s+are\s+(?:over\s+)?18\b/i,
      notifSeen=new Set;
      let notifLogged=0,
      notifCoaxPending=0,
      notifAsked=__woNotifAsked;
      /* Treat Allow instructions as bait only after a notification or push request; articles can quote the same wording. */
      const notifAskedNow=()=>{
        notifAsked=!0;
        try{notifCheckCoax()}catch(_){ }
        try{notifQueueCoax()}catch(_){ }
      };
      __woNotifAskHook=notifAskedNow;
      const notifPageText=()=>{
        try{return String(document.body&&document.body.innerText||"").replace(/\s+/g," ").slice(0,20000)}catch(_){return""}
      },
      notifProminentText=()=>{
        try{
          return Array.from(document.querySelectorAll("h1,h2,h3,button,[role=button],[role=dialog],[role=alertdialog],dialog,input[type=button],input[type=submit]")).slice(0,60)
            .map(el=>String(el.innerText||el.value||"")).join(" . ").replace(/\s+/g," ").slice(0,4000)
        }
        catch(_){return""}
      },
      notifIsVerifyLure=text=>!!text&&NOTIF_COAX.test(text)&&NOTIF_VERIFY.test(text),
      notifUndecided=()=>{
        try{return"default"===String(window.Notification&&Notification.permission||"")}catch(_){return!1}
      };
      if(WO_TOP)__woNotifAskRefuse=()=>{
        if(!notifUndecided())return!1;
        /* Lures put it in a heading, button or dialog on a short page; a long article that quotes one is left to ask. */
        const whole=notifPageText();
        if(!notifIsVerifyLure(notifProminentText())&&!(whole.length<1500&&notifIsVerifyLure(whole)))return!1;
        if(!notifSeen.has("refused")){
          notifSeen.add("refused"),notifSeen.add("coax"),
          notifNote("warned_notification_bait",
          {
            matched:"verification lure",
            severity:"High",
            confidence:"High",
            why:"This page says allowing notifications proves you are human. No real check works that way: pages like this collect the permission to push fake alerts and adverts later.",
            action:"Nothing to do. If you ever allowed this site before, remove its notification permission in Chrome's site settings.",
            outcome:"I answered the request with Block, so the prompt never opened."
          })
        }
        return!0
      };
      const notifNote=(type,
      detail)=>{
        if(!(++notifLogged>4))try{
          log(type,
          detail)
        }
        catch(_){

        }

      },
      /* Only the shape is recorded. The notification's own wording is page-supplied
      content and has no business in a history file. */
      notifShapeOf=text=>{
        const value=String(text||"").replace(/\s+/g," ").slice(0,400);
        if(!value)return"";
        for(let i=0;i<NOTIF_SCAM.length;i++){
          if(NOTIF_SCAM[i][0].test(value))return NOTIF_SCAM[i][1]
        }
        return""
      },
      notifScam=(title,
      body)=>{
        try{
          const shape=notifShapeOf(title)||notifShapeOf(body);
          if(!shape||notifSeen.has(shape))return;
          notifSeen.add(shape),
          notifNote("warned_notification_scam",
          {
            shape:shape,
            severity:"High",
            confidence:"High",
            why:"A notification this page raised reads like a "+shape+". Alerts of that shape are the usual payload of a farmed notification permission, and they lead to scam pages rather than anything on this site.",
            action:"Do not click it. Remove this site's notification permission in Chrome's site settings.",
            outcome:"Recorded only; the notification was not suppressed."
          })
        }
        catch(_){

        }

      },
      notifOptionText=options=>{
        try{
          return options&&"object"==typeof options?String(options.body||"")+" "+String(options.title||""):""
        }
        catch(_){
          return""
        }

      };
      try{
        const RealNotification=window.Notification;
        if("function"==typeof RealNotification&&!RealNotification.__wardenoneNotifGuard){
          const Wrapped=function(title,
          options){
            try{notifScam(title,notifOptionText(options))}catch(_){ }
            return new RealNotification(title,
            options)
          };
          Wrapped.prototype=RealNotification.prototype,
          Wrapped.__wardenoneNotifGuard=!0;
          ["permission",
          "maxActions"].forEach(name=>{
            try{
              Object.defineProperty(Wrapped,
              name,
              {
                get:()=>RealNotification[name],
                configurable:!0
              })
            }
            catch(_){

            }

          }),
          /* permission-chain.js reports permission requests; the early ask observer already records them here. */
          ["requestPermission"].forEach(name=>{
            try{
              Wrapped[name]=function(...args){
                return RealNotification[name].apply(RealNotification,
                args)
              }
            }
            catch(_){

            }

          }),
          window.Notification=Wrapped
        }
      }
      catch(_){

      }
      try{
        const proto=window.ServiceWorkerRegistration&&ServiceWorkerRegistration.prototype,
        real=proto&&proto.showNotification;
        if("function"==typeof real&&!real.__wardenoneNotifGuard){
          const wrapped=function(title,
          options){
            try{notifScam(title,notifOptionText(options))}catch(_){ }
            return real.apply(this,
            arguments)
          };
          wrapped.__wardenoneNotifGuard=!0,
          proto.showNotification=wrapped
        }
      }
      catch(_){

      }
      /* Coaxing matters only after the page asks and while permission remains undecided. */
      const notifCheckCoax=()=>{
        try{
          if(!WO_TOP||!notifUndecided()||notifSeen.has("coax"))return;
          /* Before any request, only a lure in a heading, button or dialog counts; articles quote it in prose. */
          if(!notifAsked){
            if(!notifIsVerifyLure(notifProminentText()))return;
            notifSeen.add("coax"),
            notifNote("warned_notification_bait",
            {
              matched:"verification lure",
              severity:"High",
              confidence:"High",
              why:"This page says allowing notifications proves you are human. No real check works that way: pages like this collect the permission to push fake alerts and adverts later.",
              action:"Do not press Allow. If the page asks, I will answer Block for you.",
              outcome:"Warned before the page asked. The page was left alone."
            });
            return
          }
          const text=notifPageText();
          if(!text||!NOTIF_COAX.test(text))return;
          notifSeen.add("coax"),
          notifNote("warned_notification_bait",
          {
            severity:"Medium",
            confidence:"High",
            why:"This page is telling you to click Allow on the notification prompt. Sites that have to talk you into it are usually farming the permission to push adverts and fake alerts later, not to send you anything you asked for.",
            action:"Choose Block unless you specifically want alerts from this site.",
            outcome:"Recorded only; the page and the prompt were left alone."
          })
        }
        catch(_){

        }

      },
      notifQueueCoax=()=>{
        notifCoaxPending||(notifCoaxPending=1,
        setTimeout(()=>{
          notifCoaxPending=0,
          notifCheckCoax()
        },
        1200))
      };
      setTimeout(notifCheckCoax,
      1500);
      try{
        const observer=__woObserver(notifQueueCoax);
        observer.observe(document.documentElement||document.body,
        {
          childList:!0,
          subtree:!0
        }),
        setTimeout(()=>{
          try{observer.disconnect()}catch(_){ }
        },
        45e3)
      }
      catch(_){

      }

    }
    catch(_){

    }
    /* Observe hardware chooser requests and previously granted-device results without blocking them.
       Record counts only, never device identities; existing grants may be read without a new prompt. */
    if(WO.deviceAccessGuard)try{
      const DEV_SURFACES=[["usb",
      "USB",
      "requestDevice",
      "getDevices"],
      ["serial",
      "serial port",
      "requestPort",
      "getPorts"],
      ["hid",
      "HID",
      "requestDevice",
      "getDevices"],
      ["bluetooth",
      "Bluetooth",
      "requestDevice",
      "getDevices"]],
      /* Raw HID reaches security keys, and USB and serial reach firmware. Bluetooth
      is a smaller blast radius: nearby devices, still worth a line in the log. */
      DEV_SEVERITY={
        usb:"High",
        serial:"High",
        hid:"High",
        bluetooth:"Medium",
        /* Plain MIDI exposes hardware identity; sysex can send device-specific firmware commands and warrants a higher risk
           level. */
        midi:"Medium",
        "midi-sysex":"High",
        /* Immersive AR exposes room tracking; VR exposes headset tracking; inline previews expose neither immersive
           surface. */
        "xr-immersive-ar":"High",
        "xr-immersive-vr":"Medium",
        "xr-inline":"Low",
        /* Answering "do you have a headset" needs no prompt and no session, so it is the
        quiet half of XR -- the same shape as getDevices above. */
        "xr-probe":"Low",
        /* NFC writes can persist on physical tags, and making a tag read-only can be permanent. */
        "nfc-read":"Medium",
        "nfc-write":"High",
        /* Not a threat, and using a controller is not suspicious. The entropy is the
        model string, which is why the count is recorded and the names never are. */
        gamepad:"Low"
      },
      devCounts=Object.create(null),
      /* Allow API-specific wording while keeping the shared counter, event kind and Activity record shape. */
      noteDevice=(kind,
      api,
      label,
      count,
      copy)=>{
        try{
          const key=kind+":"+api;
          if((devCounts[key]=(devCounts[key]||0)+1)>3)return;
          const silent="silent"===kind;
          const custom=copy&&"object"==typeof copy?copy:null;
          log(silent?"warned_device_silent":"warned_device_request",
          {
            api:String(api).slice(0,
            16),
            devices:silent?Math.min(99,
            Number(count)||0):0,
            severity:DEV_SEVERITY[api]||"Medium",
            confidence:silent?"Very high":"High",
            why:custom&&custom.why||(silent?"This page read back a "+label+" device you allowed it to use on an earlier visit. That needs no prompt, so it can happen without you being asked again.":"This page asked to connect to a "+label+" device. Chrome will ask you to choose one; nothing is connected unless you pick it."),
            action:custom&&custom.action||(silent?"If you did not expect this site to use your hardware, remove its device access in Chrome's site settings.":"Only choose a device if you came here to use it. Cancel if the request is unexpected."),
            outcome:"Recorded only; the request was not blocked and no device details were read."
          })
        }
        catch(_){

        }

      },
      devWrapRequest=(owner,
      name,
      api,
      label)=>{
        try{
          const real=owner&&owner[name];
          if("function"!=typeof real||real.__wardenoneDeviceGuard)return;
          const wrapped=function(...args){
            noteDevice("request",
            api,
            label,
            0);
            return real.apply(this,
            args)
          };
          wrapped.__wardenoneDeviceGuard=!0,
          owner[name]=wrapped
        }
        catch(_){

        }

      },
      /* Only non-empty enumeration results reveal granted devices. Inspect a derived promise with its own rejection
         handler; return the native promise unchanged. */
      devWrapEnumerate=(owner,
      name,
      api,
      label)=>{
        try{
          const real=owner&&owner[name];
          if("function"!=typeof real||real.__wardenoneDeviceGuard)return;
          const wrapped=function(...args){
            const out=real.apply(this,
            args);
            try{
              out&&"function"==typeof out.then&&out.then(list=>{
                try{
                  const found=list&&"number"==typeof list.length?list.length:0;
                  found&&noteDevice("silent",
                  api,
                  label,
                  found)
                }
                catch(_){

                }

              },
              ()=>{

              })
            }
            catch(_){

            }
            return out
          };
          wrapped.__wardenoneDeviceGuard=!0,
          owner[name]=wrapped
        }
        catch(_){

        }

      };
      DEV_SURFACES.forEach(entry=>{
        try{
          const owner=navigator&&navigator[entry[0]];
          owner&&(devWrapRequest(owner,
          entry[2],
          entry[0],
          entry[1]),
          devWrapEnumerate(owner,
          entry[3],
          entry[0],
          entry[1]))
        }
        catch(_){

        }

      });
      /* MIDI uses one navigator call rather than request/enumerate methods. Share reporting without replacing Chrome's
         consent or blocking music applications. */
      try{
        const realMidi="undefined"!=typeof navigator&&navigator.requestMIDIAccess;
        "function"!=typeof realMidi||realMidi.__wardenoneDeviceGuard||((Object.prototype.hasOwnProperty.call(navigator,"requestMIDIAccess")?navigator:Object.getPrototypeOf(navigator)).requestMIDIAccess=Object.assign(function(...args){
          try{
            noteDevice("request",
            args[0]&&args[0].sysex?"midi-sysex":"midi",
            "MIDI",
            0)
          }
          catch(_){

          }
          return realMidi.apply(this,
          args)
        },
        {__wardenoneDeviceGuard:!0}))
      }
      catch(_){

      }
      /* ---- WebXR ------------------------------------------------------------
         Observe immersive requests and positive support results without replacing Chrome’s consent.
         A false support result reveals no attached headset and needs no entry. */
      try{
        const xr="undefined"!=typeof navigator&&navigator.xr;
        if(xr){
          const realSession=xr.requestSession;
          "function"!=typeof realSession||realSession.__wardenoneDeviceGuard||(xr.requestSession=Object.assign(function(mode,
          init){
            try{
              const m=String(mode||"inline"),
              api="immersive-ar"===m?"xr-immersive-ar":"immersive-vr"===m?"xr-immersive-vr":"xr-inline",
              /* Record requested XR feature names, never pose/room data. */
              feats=[].concat(init&&init.requiredFeatures||[],
              init&&init.optionalFeatures||[]).map(f=>String(f).slice(0,
              24)).slice(0,
              8),
              spatial=feats.some(f=>/^(local-floor|bounded-floor|unbounded|hit-test|anchors|plane-detection|mesh-detection|hand-tracking)$/.test(f));
              noteDevice("request",
              api,
              "immersive-ar"===m?"AR headset":"immersive-vr"===m?"VR headset":"XR",
              0,
              {
                why:"This page asked to start "+("inline"===m?"an in-page XR view":"an immersive "+("immersive-ar"===m?"AR":"VR")+" session")+(spatial?", including spatial tracking of where you and your controllers are":"")+". Chrome asks before an immersive session starts; nothing begins unless you agree."+(feats.length?" Features requested: "+feats.join(", ")+".":""),
                action:"immersive-ar"===m?"AR sessions track the space around you. Only agree if you came here for that.":"Only agree if you came here to use a headset. Cancel if the request is unexpected."
              })
            }
            catch(_){

            }
            return realSession.apply(this,
            arguments)
          },
          {__wardenoneDeviceGuard:!0}));
          const realSupported=xr.isSessionSupported;
          "function"!=typeof realSupported||realSupported.__wardenoneDeviceGuard||(xr.isSessionSupported=Object.assign(function(mode){
            const out=realSupported.apply(this,
            arguments);
            try{
              out&&"function"==typeof out.then&&out.then(yes=>{
                try{
                  const m=String(mode||"inline");
                  yes&&"inline"!==m&&noteDevice("silent",
                  "xr-probe",
                  "XR",
                  1,
                  {
                    why:"This page checked whether a VR or AR headset is attached to this computer, without starting a session. That needs no prompt and no interaction, and the answer is one more detail that helps identify you.",
                    action:"Nothing has been shared beyond yes-or-no. If this site has no reason to use a headset, that is worth noticing."
                  })
                }
                catch(_){

                }

              },
              ()=>{

              })
            }
            catch(_){

            }
            return out
          },
          {__wardenoneDeviceGuard:!0}))
        }

      }
      catch(_){

      }
      /* ---- Web NFC ----------------------------------------------------------
         Wrap NDEFReader.prototype because pages create their own instances. Writes can persist
         after the tab closes, and making a tag read-only can be permanent. */
      try{
        const ndef="undefined"!=typeof NDEFReader&&NDEFReader.prototype;
        if(ndef){
          const wrapNdef=(name,
          api,
          copy)=>{
            try{
              const real=ndef[name];
              if("function"!=typeof real||real.__wardenoneDeviceGuard)return;
              const wrapped=function(...args){
                try{
                  noteDevice("request",
                  api,
                  "NFC tag",
                  0,
                  copy)
                }
                catch(_){

                }
                return real.apply(this,
                args)
              };
              wrapped.__wardenoneDeviceGuard=!0,
              ndef[name]=wrapped
            }
            catch(_){

            }

          };
          wrapNdef("scan",
          "nfc-read",
          {
            why:"This page asked to read an NFC tag. Chrome asks first, and nothing is read unless you agree and hold a tag to the phone.",
            action:"Only agree if you came here to scan something. Cancel if the request is unexpected."
          }),
          wrapNdef("write",
          "nfc-write",
          {
            why:"This page asked to WRITE to an NFC tag. That changes a physical object and the change stays after you close the tab; some tags can also be locked read-only permanently.",
            action:"Only agree if you meant to program a tag. There is no undo once a tag is written, and none at all once one is locked."
          })
        }

      }
      catch(_){

      }
      /* ---- Gamepads ---------------------------------------------------------
         Record only non-empty controller counts, never model IDs. The shared per-API cap prevents
         frame-by-frame polling from flooding the log. */
      try{
        const realPads="undefined"!=typeof navigator&&navigator.getGamepads;
        "function"!=typeof realPads||realPads.__wardenoneDeviceGuard||((Object.prototype.hasOwnProperty.call(navigator,"getGamepads")?navigator:Object.getPrototypeOf(navigator)).getGamepads=Object.assign(function(...args){
          const out=realPads.apply(this,
          args);
          try{
            let live=0;
            if(out&&"number"==typeof out.length)for(let i=0;
            i<out.length;
            i++)out[i]&&live++;
            live&&noteDevice("silent",
            "gamepad",
            "game controller",
            live,
            {
              why:"This page read the list of game controllers attached to this computer. Each one reports its model, which is a detail that helps tell your browser apart from everyone else's. No prompt is involved once a button has been pressed.",
              action:"Nothing to do if you are playing something. On a page with no game on it, this is worth noticing."
            })
          }
          catch(_){

          }
          return out
        },
        {__wardenoneDeviceGuard:!0}))
      }
      catch(_){

      }

    }
    catch(_){

    }
    /* Observe file-system pickers and granted handle-permission results without blocking browser consent.
       Existing handles can be reused without another prompt. Record API and access mode, never paths. */
    if(WO.deviceAccessGuard)try{
      const FS_PICKERS=[["showDirectoryPicker",
      "folder",
      "High"],
      ["showOpenFilePicker",
      "file",
      "Medium"],
      ["showSaveFilePicker",
      "file to write",
      "Medium"]],
      fsCounts=Object.create(null),
      /* readwrite is the difference between a site reading your folder and changing it,
      and it is the one word in the options worth keeping. */
      fsMode=args=>{
        try{
          const o=args&&args[0];
          return o&&"readwrite"===o.mode?"readwrite":"read"
        }
        catch(_){
          return "read"
        }

      },
      noteFile=(kind,
      api,
      label,
      severity,
      mode)=>{
        try{
          const key=kind+":"+api;
          if((fsCounts[key]=(fsCounts[key]||0)+1)>3)return;
          const silent="silent"===kind,
          write="readwrite"===mode;
          log(silent?"warned_file_silent":"warned_file_request",
          {
            api:String(api).slice(0,
            24),
            mode:mode,
            severity:silent||write?"High":severity,
            confidence:silent?"Very high":"High",
            why:silent?"This page still has "+(write?"read and write":"read")+" access to a folder or file you granted it on an earlier visit. That needs no prompt, so it can be used without you being asked again.":"This page asked for "+(write?"read and write":"read")+" access to a "+label+" on your computer. Chrome will ask you to choose one; nothing is shared unless you pick it.",
            action:silent?"If you did not expect this site to keep reaching your files, remove its file access in Chrome's site settings.":"Only choose a "+label+" if you came here to do that. Cancel if the request is unexpected, and never grant a whole folder to a page that offers to scan or clean it.",
            outcome:"Recorded only; the request was not blocked and nothing about the file or folder was read."
          })
        }
        catch(_){

        }

      };
      FS_PICKERS.forEach(entry=>{
        try{
          const real=window[entry[0]];
          if("function"!=typeof real||real.__wardenoneFileGuard)return;
          const wrapped=function(...args){
            noteFile("request",
            entry[0],
            entry[1],
            entry[2],
            fsMode(args));
            return real.apply(this,
            args)
          };
          wrapped.__wardenoneFileGuard=!0,
          window[entry[0]]=wrapped
        }
        catch(_){

        }

      });
      /* A previously granted handle can access files without prompting. Inspect a derived promise with a rejection handler
         and return the native promise unchanged. */
      try{
        const proto=window.FileSystemHandle&&window.FileSystemHandle.prototype,
        realQuery=proto&&proto.queryPermission;
        "function"!=typeof realQuery||realQuery.__wardenoneFileGuard||(proto.queryPermission=Object.assign(function(...args){
          const out=realQuery.apply(this,
          args);
          try{
            out&&"function"==typeof out.then&&out.then(state=>{
              try{
                "granted"===state&&noteFile("silent",
                "queryPermission",
                "file",
                "High",
                fsMode(args))
              }
              catch(_){

              }

            },
            ()=>{

            })
          }
          catch(_){

          }
          return out
        },
        {__wardenoneFileGuard:!0}))
      }
      catch(_){

      }

    }
    catch(_){

    }
    /* DEFERRED-BITB-BEGIN */
    /* Browser-in-the-Browser. Require foreign window-like chrome plus a password field.
       An embedded frame counts only with a known identity-provider title; its form may be inaccessible.
       These checks avoid treating IDE previews and browser mockups as sign-in phishing. */
    if(WO.fakeWindowGuard&&WO_TOP&&!trustedMediaHost&&!/(^|\.)(codesandbox\.io|csb\.app|stackblitz\.com|codepen\.io|jsfiddle\.net|glitch\.me|replit\.com|repl\.co|figma\.com|webcontainer\.io)$/i.test(location.hostname))try{
      const FW_CONTROL=/[\u00D7\u2715\u2716\u2A2F]|[\u2212\u2013\u2014]|[\u25A1\u2610\u2B1C]|\u26AB|\u25CF\s*\u25CF/,
      FW_DOMAIN=/(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,6}(?:com|net|org|io|co|dev|app|gov|edu|uk|de|fr|jp|cn|ru|br|in|au|ca|nl|se|no|es|it|pl|ch|be|at|dk|fi|cz|pt|gr|tr|kr|mx|ar|cl|za|nz|ie|il|sg|hk|tw|th|vn|id|my|ph))(?![a-z0-9-])/gi,
      /* The providers this attack impersonates. Only these may substitute an
      embedded frame for a visible password field. */
      FW_IDP=/(^|\.)(google\.com|microsoftonline\.com|microsoft\.com|live\.com|office\.com|apple\.com|facebook\.com|github\.com|gitlab\.com|okta\.com|auth0\.com|discord\.com|x\.com|twitter\.com|linkedin\.com|amazon\.com|paypal\.com|steampowered\.com|battle\.net|roblox\.com)$/i,
      FW_HEADER_PX=72,
      FW_SELECTOR="div,section,dialog,aside,form",
      FW_TAG=/^(?:DIV|SECTION|DIALOG|ASIDE|FORM)$/,
      fwHost=regDomain(location.hostname),
      fwSeen=new Set;
      let fwPending=0,
      fwRuns=0,
      fwRoots=new Set,
      fwFullPass=!0;
      const fwOwnText=el=>{
        try{
          let out="";
          for(let node=el.firstChild;node&&out.length<200;node=node.nextSibling){
            if(3===node.nodeType)out+=node.nodeValue||""
          }
          return out.replace(/\s+/g," ").trim().slice(0,200)
        }
        catch(_){
          return""
        }

      },
      /* Read only title-strip text owned by each node; whole-container text would include the real sign-in form's domain. */
      fwInspectHeader=(container,
      box)=>{
        const out={
          host:"",
          control:!1
        };
        try{
          const kids=container.querySelectorAll("*"),
          limit=box.top+FW_HEADER_PX;
          let looked=0;
          for(let i=0;i<kids.length&&looked<160;i++){
            let kidBox;
            try{kidBox=kids[i].getBoundingClientRect()}catch(_){continue}
            if(!kidBox||kidBox.top>limit||kidBox.bottom<box.top)continue;
            looked++;
            const text=fwOwnText(kids[i]);
            if(!text)continue;
            if(FW_CONTROL.test(text))out.control=!0;
            if(!out.host){
              FW_DOMAIN.lastIndex=0;
              let hit;
              while(hit=FW_DOMAIN.exec(text)){
                const shown=String(hit[1]||"").toLowerCase();
                if(regDomain(shown)!==fwHost){
                  out.host=shown;
                  break
                }
              }
            }
          }
        }
        catch(_){

        }
        return out
      },
      fwCredentialInside=container=>{
        try{
          return!!container.querySelector('input[type="password"],input[autocomplete="current-password"],input[autocomplete="new-password"]')
        }
        catch(_){
          return!1
        }

      },
      fwFrameInside=container=>{
        try{
          return!!container.querySelector("iframe")
        }
        catch(_){
          return!1
        }

      },
      fwWarn=shown=>{
        try{
          if(__woWarn.up("wo-fake-window"))return;
          if(!document.body&&!document.documentElement)return;
          const wrap=document.createElement("div");
          wrap.id="wo-fake-window",
          wrap.setAttribute("style",
          "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;max-width:520px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
          const tag=document.createElement("div");
          tag.setAttribute("style",
          "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
          tag.textContent="Do not sign in here",
          wrap.appendChild(tag);
          const title=document.createElement("div");
          title.setAttribute("style",
          "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
          title.textContent="This sign in window looks fake",
          wrap.appendChild(title);
          const body=document.createElement("div");
          body.setAttribute("style",
          "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
          body.textContent="The page drew it to look like a real browser window. Anything you type into it goes to this site.",
          wrap.appendChild(body);
          const mkRow=(label,
          value,
          color)=>{
            const l=document.createElement("div");
            l.setAttribute("style",
            "font-size:12px!important;font-weight:700!important;color:#6b5183!important;margin:8px 0 2px 0!important;"),
            l.textContent=label,
            wrap.appendChild(l);
            const v=document.createElement("div");
            v.setAttribute("style",
            "font-family:ui-monospace,Menlo,Consolas,monospace!important;font-size:12px!important;color:"+color+"!important;background:#f1e7f8!important;border-radius:8px!important;padding:9px 11px!important;word-break:break-all!important;"),
            v.textContent=value,
            wrap.appendChild(v)
          };
          mkRow("The window says",
          shown,
          "#b91c1c"),
          mkRow("You are actually on",
          location.hostname,
          "#166534");
          const btn=document.createElement("button");
          btn.setAttribute("style",
          "width:100%!important;margin-top:12px!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
          btn.textContent="Got it, I won't sign in",
          btn.addEventListener("click",
          ()=>{
            try{wrap.remove()}catch(_){ }
          }),
          wrap.appendChild(btn),
          (document.body||document.documentElement).appendChild(wrap),
          __woWarn.mark("wo-fake-window",wrap)
        }
        catch(_){

        }

      },
      /* Require a password field or frame before geometry reads; no candidate can warn without one. */
      fwCouldBeWindow=el=>{
        try{
          return!!el.querySelector('input[type="password"],input[autocomplete="current-password"],input[autocomplete="new-password"],iframe')
        }
        catch(_){
          return!1
        }

      },
      /* Inspect ancestors as well as descendants of changed nodes; changes often occur inside the window container. */
      fwCollect=(root,
      out)=>{
        try{
          if(!root||1!==root.nodeType||out.size>=600)return;
          for(let n=root,hops=0;n&&hops<12;n=n.parentElement,hops++){
            if(FW_TAG.test(n.tagName||""))out.add(n)
          }
          const inner=root.querySelectorAll?root.querySelectorAll(FW_SELECTOR):[];
          for(let i=0;i<inner.length&&out.size<600;i++)out.add(inner[i])
        }
        catch(_){

        }

      },
      /* Read everything, then decide. The old pass interleaved getBoundingClientRect
      with getComputedStyle and querySelectorAll, so each candidate could flush
      pending style and layout again. */
      fwScanList=list=>{
        try{
          if(++fwRuns>40)return;
          const vw=window.innerWidth||0,
          vh=window.innerHeight||0,
          shortlist=[];
          for(const el of list){
            if(shortlist.length>=500)break;
            if(el.isConnected!==!1&&fwCouldBeWindow(el))shortlist.push(el)
          }
          if(!shortlist.length)return;
          const boxes=shortlist.map(el=>{
            try{return el.getBoundingClientRect()}
            catch(_){return null}
          }),
          shaped=[];
          for(let i=0;i<shortlist.length;i++){
            const box=boxes[i];
            /* Window-shaped: big enough to be a sign-in window, not the page itself. */
            if(!box||box.width<300||box.height<180||box.width>.97*vw&&box.height>.97*vh)continue;
            shaped.push([shortlist[i],box])
          }
          for(const pair of shaped){
            const el=pair[0],
            box=pair[1];
            let position="";
            try{position=getComputedStyle(el).position}catch(_){ }
            if("fixed"!==position&&"absolute"!==position)continue;
            const header=fwInspectHeader(el,
            box);
            if(!header.host||!header.control)continue;
            const credential=fwCredentialInside(el),
            provider=FW_IDP.test(regDomain(header.host));
            if(!credential&&!(provider&&fwFrameInside(el)))continue;
            if(fwSeen.has(header.host))return;
            fwSeen.add(header.host),
            log("warned_fake_window",
            {
              shown:String(header.host).slice(0,60),
              evidence:credential?"Window controls, a foreign address and a password field":"Window controls and an identity provider's address around an embedded frame",
              confidence:credential&&provider?"Very high":"High",
              severity:"High",
              why:"A box on this page is drawn to look like a separate browser window showing "+String(header.host).slice(0,60)+", but no window opened. The page drew it, address bar included. Anything typed into it goes to this site.",
              action:"Do not sign in there. Open the provider yourself in a new tab instead.",
              outcome:"Warned only; nothing on the page was removed."
            }),
            fwWarn(header.host);
            return
          }
        }
        catch(_){

        }

      },
      /* Scan once initially, then only changed subtrees. Cap layout reads, not just matched candidates,
         so a large hydrating page cannot force unbounded geometry checks. */
      fwScan=()=>{
        const roots=fwRoots;
        fwRoots=new Set;
        if(fwFullPass){
          fwFullPass=!1;
          const all=document.body?document.body.querySelectorAll(FW_SELECTOR):[];
          const out=new Set;
          for(let i=0;i<all.length&&out.size<600;i++)out.add(all[i]);
          fwScanList(out);
          return
        }
        if(!roots.size)return;
        const out=new Set;
        for(const root of roots)fwCollect(root,out);
        if(out.size)fwScanList(out)
      },
      fwQueue=()=>{
        fwPending||(fwPending=1,
        setTimeout(()=>{
          fwPending=0,
          fwScan()
        },
        900))
      },
      /* A click can reveal a window that was already in the DOM, so it still queues a
      pass -- but as a scan of the clicked subtree, not of the document. */
      fwNote=node=>{
        try{
          if(node&&1===node.nodeType&&fwRoots.size<400)fwRoots.add(node)
        }
        catch(_){

        }

      };
      setTimeout(fwScan,
      1200),
      woOn(document,
      "click",
      e=>{
        fwNote(e&&e.target),
        fwQueue()
      },
      !0);
      try{
        let fwDeferred=!1;
        if(typeof __woOn==="function")try{__woOn(document,"visibilitychange",()=>{
          if(!document.hidden&&fwDeferred){
            fwDeferred=!1;
            fwQueue()
          }
        },!0)}catch(_){}
        const observer=__woObserver(muts=>{
          if(document.hidden){fwDeferred=!0;return}
          for(const m of muts||[]){
            /* Watch attributes too: restyling an existing container can create a fake window without adding nodes. */
            if("attributes"===m.type){
              fwNote(m.target);
              continue
            }
            const added=m.addedNodes||[];
            for(let i=0;i<added.length;i++)fwNote(added[i])
          }
          fwQueue()
        });
        observer.observe(document.documentElement||document.body,
        {
          childList:!0,
          subtree:!0,
          attributes:!0,
          attributeFilter:["style","class"]
        }),
        setTimeout(()=>{
          try{observer.disconnect()}catch(_){ }
        },
        6e4)
      }
      catch(_){

      }

    }
    catch(_){

    }
    /* DEFERRED-BITB-END */
    /* Warn on fullscreen browser impersonation without blocking video, games or presentations.
       Require a foreign domain in the top strip plus browser controls or a password field; a URL alone
       can be ordinary slide content. */
    if(WO.fullscreenGuard&&WO_TOP&&!trustedMediaHost)try{
      const FS_TOP_BAND=.18,
      FS_CHROME_GLYPH=/[\u{1F512}\u{1F513}\u{1F510}\u{1F50F}]|[\u2190\u2192\u21BA\u21BB\u27F2\u27F3]|\u2039|\u203A/u,
      FS_DOMAIN=/(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,6}(?:com|net|org|io|co|dev|app|gov|edu|uk|de|fr|jp|cn|ru|br|in|au|ca|nl|se|no|es|it|pl|ch|be|at|dk|fi|cz|pt|gr|tr|kr|mx|ar|cl|za|nz|ie|il|sg|hk|tw|th|vn|id|my|ph))(?![a-z0-9-])/gi,
      fsHost=regDomain(location.hostname),
      fsSeen=new Set;
      /* Set when this page has been caught drawing browser furniture. The
         keyboard and pointer guards below escalate from recording to refusing
         once it is true. */
      let fsSpoofSeen=!1;
      let fsChecks=0;
      /* A real media fullscreen is a video or canvas that owns the screen. Anything
      that fills it that completely has no room left for a fake address bar. */
      const fsIsMediaSurface=el=>{
        try{
          if(!el)return!1;
          const tag=String(el.tagName||"").toUpperCase();
          if("VIDEO"===tag||"CANVAS"===tag||"EMBED"===tag||"OBJECT"===tag)return!0;
          const media=el.querySelector&&el.querySelector("video,canvas");
          if(!media)return!1;
          const box=media.getBoundingClientRect();
          return box.width*box.height>=.6*(window.innerWidth*window.innerHeight)
        }
        catch(_){
          return!1
        }

      },
      fsVisibleText=el=>{
        try{
          let out="";
          for(let node=el.firstChild;node&&out.length<300;node=node.nextSibling){
            if(3===node.nodeType)out+=node.nodeValue||""
          }
          return out.replace(/\s+/g," ").trim().slice(0,300)
        }
        catch(_){
          return""
        }

      },
      /* Read node-owned text in the browser-chrome strip only; body copy mentioning URLs is not an address bar. */
      fsScanTopBand=()=>{
        const limit=Math.max(48,window.innerHeight*FS_TOP_BAND),
        found={
          domains:[],
          glyph:!1
        };
        let inspected=0;
        try{
          const nodes=document.body?document.body.querySelectorAll("*"):[];
          for(let i=0;i<nodes.length&&inspected<1200;i++){
            const el=nodes[i];
            let box;
            try{box=el.getBoundingClientRect()}catch(_){continue}
            if(!box||box.top>limit||box.bottom<0||box.width<40||box.height<8)continue;
            inspected++;
            const text=fsVisibleText(el);
            if(!text)continue;
            if(FS_CHROME_GLYPH.test(text))found.glyph=!0;
            FS_DOMAIN.lastIndex=0;
            let hit;
            while((hit=FS_DOMAIN.exec(text))&&found.domains.length<8){
              const shown=regDomain(String(hit[1]||"").toLowerCase());
              shown&&shown!==fsHost&&!found.domains.includes(shown)&&found.domains.push(shown)
            }
          }
        }
        catch(_){

        }
        return found
      },
      fsHasCredentialField=()=>{
        try{
          return!!document.querySelector('input[type="password"],input[autocomplete="current-password"],input[autocomplete="new-password"]')
        }
        catch(_){
          return!1
        }

      },
      fsExit=()=>{
        try{
          document.exitFullscreen?document.exitFullscreen():document.webkitExitFullscreen&&document.webkitExitFullscreen()
        }
        catch(_){

        }

      },
      fsWarn=(shown,
      credential)=>{
        try{
          if(__woWarn.up("wo-fullscreen-spoof"))return;
          if(!document.body&&!document.documentElement)return;
          const wrap=document.createElement("div");
          wrap.id="wo-fullscreen-spoof",
          wrap.setAttribute("style",
          "all:initial!important;position:fixed!important;left:50%!important;top:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important;max-width:520px!important;width:calc(100% - 32px)!important;background:#fdf9ff!important;border:1px solid #d9bfec!important;border-radius:20px!important;padding:20px 22px 22px!important;box-shadow:0 22px 60px rgba(70,30,100,.32)!important;font-family:Nunito,system-ui,sans-serif!important;");
          const tag=document.createElement("div");
          tag.setAttribute("style",
          "display:inline-block!important;background:#fbe4e3!important;color:#a3271c!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;line-height:1.4!important;padding:4px 11px!important;border-radius:999px!important;margin:0 0 12px 0!important;"),
          tag.textContent="Do not type a password",
          wrap.appendChild(tag);
          const title=document.createElement("div");
          title.setAttribute("style",
          "font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:18px!important;color:#2d1b40!important;margin:0 0 6px 0!important;line-height:1.3!important;"),
          title.textContent="This page drew a fake address bar",
          wrap.appendChild(title);
          const body=document.createElement("div");
          body.setAttribute("style",
          "font-size:14px!important;color:#4a3661!important;line-height:1.5!important;margin:0 0 14px 0!important;"),
          body.textContent="Your real address bar is hidden while the page is full screen, so don't trust the one you see.",
          wrap.appendChild(body);
          const mkRow=(label,
          value,
          color)=>{
            const l=document.createElement("div");
            l.setAttribute("style",
            "font-size:12px!important;font-weight:700!important;color:#6b5183!important;margin:8px 0 2px 0!important;"),
            l.textContent=label,
            wrap.appendChild(l);
            const v=document.createElement("div");
            v.setAttribute("style",
            "font-family:ui-monospace,Menlo,Consolas,monospace!important;font-size:12px!important;color:"+color+"!important;background:#f1e7f8!important;border-radius:8px!important;padding:9px 11px!important;word-break:break-all!important;"),
            v.textContent=value,
            wrap.appendChild(v)
          };
          mkRow("The page shows",
          shown,
          "#b91c1c"),
          mkRow("You are actually on",
          location.hostname,
          "#166534");
          const btn=document.createElement("button");
          btn.setAttribute("style",
          "width:100%!important;margin-top:12px!important;border:none!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;border-radius:12px!important;padding:12px 16px!important;font-family:Quicksand,system-ui,sans-serif!important;font-weight:700!important;font-size:14px!important;"),
          btn.textContent="Leave full screen",
          btn.addEventListener("click",
          ()=>{
            fsExit();
            try{wrap.remove()}catch(_){ }
          }),
          wrap.appendChild(btn),
          (document.body||document.documentElement).appendChild(wrap),
          __woWarn.mark("wo-fullscreen-spoof",wrap)
        }
        catch(_){

        }

      },
      fsInspect=()=>{
        try{
          const el=document.fullscreenElement||document.webkitFullscreenElement;
          if(!el||fsIsMediaSurface(el))return;
          const band=fsScanTopBand();
          if(!band.domains.length)return;
          const credential=fsHasCredentialField();
          if(!band.glyph&&!credential)return;
          const shown=band.domains[0];
          if(fsSeen.has(shown))return;
          fsSeen.add(shown),
          fsSpoofSeen=!0,
          log("warned_fullscreen_spoof",
          {
            shown:String(shown).slice(0,60),
            evidence:band.glyph&&credential?"Address bar and a password field":band.glyph?"Browser controls drawn by the page":"Foreign address and a password field",
            confidence:band.glyph&&credential?"Very high":"High",
            severity:"High",
            why:"While full screen this page drew what looks like an address bar showing "+String(shown).slice(0,60)+", which is not the site you are on. The browser's own address bar is hidden in full screen, so there is nothing on screen to compare it against.",
            action:"Leave full screen before typing anything. Check the real address afterwards.",
            outcome:"Warned only; full screen was not exited for you."
          }),
          fsWarn(shown,
          credential)
        }
        catch(_){

        }

      },
      /* Recheck after fullscreen transitions so animated fake chrome has time to appear. */
      fsOnChange=()=>{
        try{
          const el=document.fullscreenElement||document.webkitFullscreenElement;
          if(!el){
            fsChecks=0;
            return
          }
          if(fsChecks)return;
          fsChecks=1,
          setTimeout(fsInspect,
          400),
          setTimeout(fsInspect,
          1400)
        }
        catch(_){

        }

      };
      /* Keep Escape available when warning about a fake browser window.
         Preserve other requested keys; refuse whole-keyboard lock only after
         the page has shown browser-in-the-browser evidence. */
      try{
        const kb=navigator.keyboard;
        if(kb&&"function"==typeof kb.lock){
          const realLock=kb.lock.bind(kb);
          kb.lock=function lock(keys){
            try{
              const wantsEscape=!arguments.length||!Array.isArray(keys)||keys.some(k=>/^Escape$/i.test(String(k||"")));
              if(!wantsEscape)return realLock(keys);
              if(Array.isArray(keys)&&keys.length){
                /* Give back everything asked for except the one key the warning
                   depends on. Nothing else the page wanted is affected. */
                const kept=keys.filter(k=>!/^Escape$/i.test(String(k||"")));
                log("blocked_keyboard_lock",
                {
                  requested:keys.length,
                  kept:kept.length,
                  severity:"Medium",
                  why:"This page tried to capture the Escape key while full screen, which is the key that gets you out.",
                  action:"Escape was left working. Every other key it asked for was granted.",
                  outcome:"Escape stayed yours."
                });
                return kept.length?realLock(kept):Promise.resolve()
              }
              if(fsSpoofSeen){
                log("blocked_keyboard_lock",
                {
                  requested:0,
                  kept:0,
                  severity:"High",
                  why:"This page already drew a fake address bar, and then tried to capture the whole keyboard, including the key that leaves full screen.",
                  action:"The request was refused. Press Escape to leave full screen.",
                  outcome:"Keyboard lock refused."
                });
                return Promise.reject(new DOMException("Keyboard lock refused by WardenOne","NotAllowedError"))
              }
              log("detected_keyboard_lock",
              {
                requested:0,
                severity:"Low",
                why:"This page captured the whole keyboard while full screen. Games and presentations do this legitimately.",
                action:"Hold Escape for a moment if you need to leave full screen."
              });
              return realLock(keys)
            }
            catch(_){
              return realLock(keys)
            }

          }
        }

      }
      catch(_){

      }
      /* Record pointer lock, but refuse it only after browser impersonation is detected; games need normal pointer lock. */
      try{
        const pl=window.Element&&Element.prototype&&Element.prototype.requestPointerLock;
        pl&&(Element.prototype.requestPointerLock=function requestPointerLock(...args){
          try{
            if(fsSpoofSeen){
              log("blocked_pointer_lock",
              {
                severity:"High",
                why:"This page drew a fake address bar and then tried to hide your cursor.",
                action:"The request was refused so you can see what you are clicking.",
                outcome:"Cursor left visible."
              });
              return void 0
            }

          }
          catch(_){

          }
          return pl.apply(this,args)
        })
      }
      catch(_){

      }
      woOn(document,
      "fullscreenchange",
      fsOnChange),
      woOn(document,
      "webkitfullscreenchange",
      fsOnChange)
    }
    catch(_){

    }
    /* DEFERRED-EXTRAS-BEGIN */
    /* Paid extras, donations and marketing that were already ticked when the reader arrived. */
    const readyTicked=(()=>{
      const BUYING=/(?:^|[\/._-])(?:cart|basket|bag|trolley|checkouts?|orders?|bookings?|book|reservations?|payments?|pay|purchase|buy|tickets?|passengers?|extras|add-?ons?|donat(?:e|ion|ions)|sign-?up|register|registration|join|subscribe|subscription|create-?account|new-?account|warenkorb|kasse|bestellung|panier|commande|paiement|inscription|carrito|pedido|compra|registro|carrello|cassa|ordine|carrinho|winkelwagen|afrekenen|koszyk)(?:[\/._?-]|$)/i;
      const BUY_BUTTON=/\b(?:check ?out|place (?:my |your )?order|pay(?: now| securely)?|buy (?:it )?now|complete (?:my |your )?(?:order|purchase|booking)|continue to (?:payment|checkout|shipping|delivery)|book now|reserve|donate|create (?:an |my |your )?account|sign up|register|subscribe|join (?:now|free))\b/i;
      const SETTINGS=/(?:^|[\/._-])(?:settings|preferences|notifications?|unsubscribe|profile|admin|wp-admin|filters?|search)(?:[\/._?-]|$)/i;
      const PAID=/\b(?:insurance|(?:shipping|package|parcel|delivery|order|purchase|route|device|product|damage|accidental damage|theft|refund|booking|cancellation|trip|travel|ticket) (?:protection|cover|guarantee|assurance)|protection plan|protect (?:my|your) (?:order|purchase|trip|package|parcel|delivery|booking|tickets?|device)|(?:extended|additional|extra) warranty|warranty plan|care plan|donat(?:e|ion)|round (?:it |my order |my total )?up|(?:add|leave) a tip|offset (?:my|your|the) |carbon offset|auto(?:matic(?:ally)?)?[ -]?renew\w*)|\b(?:reise|r\u00fccktritts|versand|transport|ger\u00e4te)?versicherung|\b(?:spende|spenden)\b|garantieverl\u00e4ngerung|\bassurance|\bfaire un don\b|extension de garantie|\bseguro de |\ba\u00f1adir seguro|\bdonaci\u00f3n|\bassicurazione|\bdonazione|\bdoa\u00e7\u00e3o|\bverzekering|\bdonatie|\bubezpieczenie/i;
      const MAYBE_PAID=/\b(?:gift ?(?:wrap|wrapping|box|message)|priority|fast ?track|express|rush|premium|vip|upgrade|add-?on|membership|subscription|trial|lounge|seat|baggage|sms|text alerts|support|installation|assembly|samples?|magazine|e-?book|bonus|service|warranty|protection|cover|plan|extras?|tip)\b/i;
      const ASKING=/\b(?:add|include|yes|i want|i would like|i[\u2019']d like|upgrade|join|get|with)\b/i;
      const PRICE=/[$\u00a3\u20ac\u00a5\u20b9]\s?(?!0(?:[.,]0+)?\b)\d|(?!\b0(?:[.,]0+)?\s)\b\d+(?:[.,]\d+)?\s?(?:\u20ac|\u00a3|z\u0142|kr\b|usd\b|eur\b|gbp\b|chf\b)/i;
      const NEWS=/\bnewsletters?\b|\bmailing list\b|\b(?:special|exclusive|latest|personali[sz]ed|promotional|marketing|great|member|partner) (?:offers?|deals?|discounts?|e-?mails?|messages?|communications?|updates?|news)\b|\bnews (?:and|&) (?:\w+ )?(?:offers|deals|promotions|updates)\b|\b(?:offers|deals|discounts|promotions) (?:and|&) (?:\w+ )?(?:news|updates|promotions|discounts|offers)\b|\b(?:e-?mail|text|sms|send|notify|contact|call) me\b[^.]{0,80}\b(?:offers?|deals?|discounts?|news|promotions?|promos?|sales)\b|\bkeep me (?:posted|updated|informed|up to date|in the loop)\b|\b(?:third part(?:y|ies)|(?:trusted|selected|carefully selected|marketing) partners)\b|\bshare my (?:data|details|information|e-?mail)\b|\bsign me up\b|\bnieuwsbrief|\baanbiedingen\b|\b(?:angebote|werbung)\b|\boffres (?:sp\u00e9ciales|promotionnelles|et|de)|\bofertas\b|\bpromociones\b|\bbolet\u00edn|\bofferte\b/i;
      const NEWS_NAME=/newsletter|marketing|promo|mailing_?list|opt_?in/i;
      /* Lines that only calm the reader say no without the box itself meaning no. */
      const CALMING=/(?:you (?:can|may|are free to)\b[^.!?]*|\b(?:unsubscribe|opt[ -]?out|cancel) (?:at )?any ?time[^.!?]*|don[\u2019']?t miss[^.!?]*|never miss[^.!?]*|we(?:[\u2019']ll| will| do)?(?: never| not|n[\u2019']t|[\u2019']t)[^.!?]*|\bno (?:spam|commitment|obligation)[^.!?]*)/gi;
      const SAYS_NO=/\b(?:don[\u2019']?t|do not|no|not|never|without|decline|opt(?:ing|ed)?[ -]?out|unsubscribe|refuse|exclude|stop|remove|nicht|keine?n?|ohne|sans|refuse|sin|niet|geen|senza|n[\u00e3a]o|nie)\b/i;
      const OTHER=/\bcookies?\b|\b(?:agree|accept|read|understand|consent)\b[^.]{0,90}\b(?:terms|conditions|privacy (?:policy|notice)|t&cs?)\b|\b(?:agb|cgv)\b|\b(?:remember|keep) (?:me|my) (?:signed|logged)|\bremember me\b|\bsame as\b|\bstay (?:signed|logged) in\b|\banonym|\bgift ?aid\b|\btax ?payer\b|\bhide my\b/i;
      /* Pages where the reader came to manage or pick these things. */
      const OWN_LIST=/newsletter|subscri|\bmanage\b|\/(?:my-?)?account(?:\/|$)(?!.*(?:regist|sign|creat|new|checkout|order))/i;
      const OWN_SUBJECT=/insur|versicher|assur|segur|donat|charity|justgiving|gofundme|spende|\bdon\b/i;
      const OUTSIDE='[id*="cookie" i],[class*="cookie" i],[id*="onetrust" i],[id*="didomi" i],[class*="filter" i],[class*="facet" i],[role="search"]';
      const PICKER=/(?:^| )select\b|select[-_ ]?(?:item|all|product)|(?:item|product|row)[-_ ]?(?:select|check)|check[-_ ]?all/i;
      const TICKED='input[type="checkbox"]:checked,[role="checkbox"][aria-checked="true"],[role="switch"][aria-checked="true"]';
      const BOXES='input[type="checkbox"],[role="checkbox"],[role="switch"]';
      /* A choice counts only when the page picked a priced extra and the same group offers a plain no. */
      const CHOICES='input[type="radio"],[role="radio"]';
      const PICKED='input[type="radio"]:checked,[role="radio"][aria-checked="true"]';
      const REFUSAL=/^(?:no\b|none\b|not (?:now|today|this time)\b|without\b|skip\b|decline\b|i (?:don[\u2019']?t|do not)\b|i[\u2019']ll risk|[$\u00a3\u20ac]?\s?0(?:[.,]0+)?\s?[%\u20ac]?$|nein\b|kein|ohne\b|non\b|sans\b|sin\b|geen\b|nee\b|senza\b)/i;
      const TIP=/\b(?:tips?|gratuity|trinkgeld|pourboire|propina)\b/i;
      const firstSeen=new WeakMap(),handled=new Set();
      let found=[],changed=[],pressedAt=0,askedAt=0,scans=0,timer=0,lastPath="";
      const isTicked=el=>"INPUT"===el.tagName?!0===el.checked:"true"===el.getAttribute("aria-checked");
      const clean=text=>String(text||"").replace(/\s+/g," ").trim();
      const shown=el=>{try{if(!el)return!1;const r=el.getBoundingClientRect();return r.width>1&&r.height>1&&("function"!=typeof el.checkVisibility||el.checkVisibility({visibilityProperty:!0}))}catch(_){return!1}};
      /* The words beside a box, and the element that carries them. */
      const wordsOf=el=>{
        let text="",at=null,named=!0;
        const labels=el.labels?Array.from(el.labels):[];
        const wrap=el.closest("label");
        if(!labels.length&&wrap)labels.push(wrap);
        for(const label of labels){if(shown(label)){text=clean(text+" "+(label.innerText||label.textContent));at=at||label}}
        if(!text){
          for(const id of String(el.getAttribute("aria-labelledby")||"").split(/\s+/)){const node=id&&document.getElementById(id);if(node&&shown(node)){text=clean(text+" "+node.textContent);at=at||node}}
        }
        if(!text&&"INPUT"!==el.tagName&&shown(el)){text=clean(el.innerText);at=el}
        if(!text){
          named=!1;
          let row=el.parentElement;
          for(let i=0;row&&i<4;i++,row=row.parentElement){
            const inside=clean(row.innerText);
            if(inside.length<3)continue;
            if(inside.length<=300&&1===row.querySelectorAll(el.matches(CHOICES)?CHOICES:BOXES).length&&shown(row)){text=inside;at=row}
            break
          }
          if(!text&&shown(el)){text=clean(el.getAttribute("aria-label"));at=el}
        }
        /* Some pages draw the circle or tick as a character in front of the words. */
        return{text:text.replace(/^[^\p{L}\p{N}$\u00a3\u20ac+]+/u,"").slice(0,400),at:at,named:named}
      };
      /* A price often sits next to the label and not in it. */
      const priceNear=(el,words)=>{
        if(PRICE.test(words.text))return!0;
        let row=words.at;
        for(let i=0;row&&i<2;i++,row=row.parentElement){const inside=clean(row.innerText);if(inside.length>220||row.querySelectorAll(BOXES).length>1)return!1;if(PRICE.test(inside))return!0}
        return!1
      };
      const kindOf=(el,words)=>{
        const text=words.text.replace(CALMING," "),name=(el.name||"")+" "+(el.id||"")+" "+(el.getAttribute("aria-label")||"");
        if(!text||SAYS_NO.test(text)||OTHER.test(text)||PICKER.test(name))return"";
        /* Someone buying insurance ticks insurance on purpose. */
        if(PAID.test(text)&&!OWN_SUBJECT.test(location.hostname))return"paid";
        if(words.named&&MAYBE_PAID.test(text)&&ASKING.test(text)&&priceNear(el,words))return"paid";
        if(OWN_LIST.test(location.pathname))return"";
        return NEWS.test(text)||NEWS_NAME.test((el.name||"")+" "+(el.id||""))&&text.length>8?"news":""
      };
      const refusalFor=(el,words)=>{
        const own=words.text;
        if(!own||REFUSAL.test(own)||OTHER.test(own)||OWN_SUBJECT.test(location.hostname))return null;
        const list=el.closest('[role="radiogroup"]');
        const group=("INPUT"===el.tagName?Array.from((el.form||document).querySelectorAll('input[type="radio"]')).filter(one=>one.name===el.name&&one.name):list?Array.from(list.querySelectorAll('[role="radio"]')):[]);
        if(group.length<2||group.length>8)return null;
        const no=group.filter(one=>one!==el&&!one.disabled&&(text=>REFUSAL.test(text)&&!PRICE.test(text)&&!/^no (?:rush|preference|contact|signature|substitut)/i.test(text))(wordsOf(one).text));
        if(1!==no.length)return null;
        let around=el.parentElement;
        for(let i=0;around&&i<8&&!group.every(one=>around.contains(one));i++)around=around.parentElement;
        if(!around)return null;
        const title=around.querySelector("legend,h1,h2,h3,h4,h5,h6"),said=clean(around.innerText),above=clean(around.previousElementSibling&&around.previousElementSibling.innerText);
        const head=clean(around.getAttribute("aria-label")||title&&title.textContent)||(above.length<160?above:"");
        const about=head+" "+own+(head||said.length>300?"":" "+said);
        if(OTHER.test(about))return null;
        const tip=TIP.test(about)&&/\d\s?%|[$\u00a3\u20ac]\s?\d|\d\s?\u20ac/.test(own);
        return tip||PAID.test(about)&&(PRICE.test(about)||said.length<300&&PRICE.test(said))?{no:no[0],head:head.length<60?head.replace(/[?:.!\s]+$/,""):""}:null
      };
      /* Prices written on the lines that were turned off. Monthly or per person prices are not a total, so they are left out. */
      const priceOf=text=>{
        const all=text.match(/(?:[$\u00a3\u20ac]\s?\d[\d.,]*|\d[\d.,]*\s?\u20ac)/g)||[];
        if(1!==all.length||/\b(?:month|monthly|year|yearly|annual|week|per|each|from|night|day|save|off|up to|then|worth|cover(?:s|ed) )\b|\/\s?mo/i.test(text))return null;
        const sign=/[$\u00a3\u20ac]/.exec(all[0])[0],raw=all[0].replace(/[^\d.,]/g,"").replace(/[.,]$/,""),cut=/[.,]\d{2}$/.test(raw)?raw.length-3:raw.length,cents=100*Number(raw.slice(0,cut).replace(/[.,]/g,""))+Number(raw.slice(cut+1)||0);
        return cents>0&&cents<1e6?{sign:sign,cents:cents}:null
      };
      const saved=items=>{
        const paid=items.filter(item=>"paid"===item.kind),prices=paid.map(item=>priceOf(item.text)).filter(Boolean);
        if(!prices.length||prices.some(one=>one.sign!==prices[0].sign))return"";
        const total=(prices.reduce((sum,one)=>sum+one.cents,0)/100).toFixed(2);
        return" That takes "+(prices.length<paid.length?"at least ":"")+prices[0].sign+total+" off."
      };
      const buyingHere=el=>{
        const path=location.pathname+location.hash;
        if(SETTINGS.test(path))return!1;
        if(BUYING.test(path)||BUYING.test(location.hostname))return!0;
        const form=el.closest("form")||el.closest('[role="dialog"],dialog,main,section');
        if(!form)return!1;
        let left=40;
        for(const button of form.querySelectorAll('button,input[type="submit"],a[role="button"],a[class*="btn" i],a[class*="button" i]')){if(!left--)break;if(BUY_BUTTON.test(clean(button.value||button.textContent).slice(0,60)))return!0}
        return!1
      };
      const nameFor=words=>{const text=words.text.replace(/\S+@\S+/g,"").split(/(?<=[.!?])\s/)[0].trim();return text.length>64?text.slice(0,61).replace(/\s+\S*$/,"")+"\u2026":text};
      const untickOne=item=>{
        const el=item.el;
        if(!el.isConnected||!isTicked(el))return;
        if(item.no)return void item.no.click();
        el.click();
        if(isTicked(el)&&item.at&&"LABEL"===item.at.tagName)item.at.click()
      };
      const waitMs=ms=>new Promise(done=>setTimeout(done,ms));
      const untick=async items=>{
        for(const item of items)try{untickOne(item)}catch(_){}
        await waitMs(400);
        /* A page can draw the row again with a new box, so look at what is on the page now. */
        const left=items.filter(item=>Array.from(document.querySelectorAll(item.no?PICKED:TICKED)).some(el=>el===item.el||(!item.no||el.name===item.el.name&&!item.el.isConnected)&&wordsOf(el).text===item.text));
        return{done:items.filter(item=>!left.includes(item)),left:left}
      };
      const restore=()=>{for(const item of changed.splice(0))try{const el=item.el.isConnected?item.el:Array.from(document.querySelectorAll(item.no?CHOICES:BOXES)).find(box=>box.name===item.el.name&&wordsOf(box).text===item.text);if(el&&!isTicked(el))el.click()}catch(_){}};
      const active=()=>!0===WO.enabled&&!(WO.allowlist&&WO.allowlist.length)&&!1!==WO.readyTickedExtras;
      const look=()=>{
        timer=0;
        if(lastPath!==location.pathname){lastPath=location.pathname;scans=0}
        if(!active()||document.hidden||scans>=80)return;
        scans++;
        const back=(()=>{try{return/^(?:reload|back_forward)$/.test(performance.getEntriesByType("navigation")[0].type)}catch(_){return!1}})();
        /* Every box is remembered the first time it is seen, so one ticked later by hand is never touched. */
        for(const el of Array.from(document.querySelectorAll(BOXES+","+CHOICES)).slice(0,400)){
          const on=isTicked(el),before=firstSeen.get(el);
          if(void 0===before)firstSeen.set(el,on&&Date.now()-askedAt>4e3?"site":"reader");
          else if("reader"===before&&on&&!pressedAt)firstSeen.set(el,"site")
        }
        const items=[];
        for(const el of Array.from(document.querySelectorAll(TICKED+","+PICKED)).slice(0,160)){
          if("site"!==firstSeen.get(el)||el.disabled||el.required||"true"===el.getAttribute("aria-disabled")||el.closest(OUTSIDE))continue;
          /* After Back or Reload the browser puts the reader's own ticks back. */
          if(back&&"INPUT"===el.tagName&&!el.defaultChecked)continue;
          const words=wordsOf(el);
          if(!words.text||!words.at)continue;
          const choice=el.matches(CHOICES)?refusalFor(el,words):null,kind=el.matches(CHOICES)?choice?"paid":"":kindOf(el,words),key=(choice?(el.name||choice.head)+":":"")+words.text;
          if(!kind||!buyingHere(el)||handled.has(key))continue;
          items.push({el:el,at:words.at,text:words.text,name:nameFor(choice&&choice.head&&words.text.length<30?{text:choice.head+": "+words.text}:words),kind:kind,no:choice?choice.no:null,key:key})
        }
        if(!items.length)return;
        for(const item of items)handled.add(item.key);
        /* A step seen before in this tab may hold the reader's own earlier choice, so only point at it. */
        const again=OWN_SUBJECT.test(location.pathname)||(()=>{try{const from=new URL(document.referrer);if(from.origin===location.origin&&from.pathname===location.pathname)return!0}catch(_){}try{const here=navigation.currentEntry.index;return navigation.entries().some(one=>one.index!==here&&!one.sameDocument&&new URL(one.url).pathname===location.pathname)}catch(_){return!1}})();
        if(!0===WO.untickReadyTicked&&!back&&!again){
          untick(items).then(result=>{
            if(result.done.length){changed=result.done;log("blocked_ready_ticked",{count:result.done.length})}
            if(result.left.length){found=result.left;log("warned_ready_ticked",{count:result.left.length})}
          });
          return
        }
        found=items;
        log("warned_ready_ticked",{count:items.length})
      };
      const later=ms=>{if(!timer&&active())timer=setTimeout(()=>__woIdle(look,400),ms)};
      const list=items=>{const names=items.slice(0,3).map(item=>"\u201c"+item.name+"\u201d"),more=items.length-names.length;return more?names.join(", ")+" and "+more+" more":names.length>1?names.slice(0,-1).join(", ")+" and "+names[names.length-1]:names.join("")};
      if(WO_TOP&&/^https?:$/.test(location.protocol)){
        woOn(window,"pointerdown",e=>{if(e.isTrusted)pressedAt=Date.now()},!0);
        woOn(window,"keydown",e=>{if(e.isTrusted&&/^(?: |Enter|Arrow\w+)$/.test(e.key))pressedAt=Date.now()},!0);
        woOn(window,"click",e=>{
          if(!e.isTrusted)return;
          /* Pressing an Add insurance button is asking for it, so a ticked box that follows is the reader's own. */
          const control=e.target&&e.target.closest&&e.target.closest('button,a,[role="button"]'),said=control?clean(control.textContent).slice(0,160):"";
          if(said&&(PAID.test(said)||MAYBE_PAID.test(said)))askedAt=Date.now();
          const near=e.target&&e.target.closest&&(e.target.closest("label")||e.target),any=BOXES+","+CHOICES,box=near&&(near.matches(any)?near:near.control||near.querySelector&&1===near.querySelectorAll(any).length&&near.querySelector(any));
          if(box)firstSeen.set(box,"reader");
          later(900)
        },!0);
        woObserve((muts,added,roots,structural)=>{if(structural)later(700)});
        woOn(document,"wo-config-change",()=>later(300));
        woOn(document,"visibilitychange",()=>{if(!document.hidden)later(300)});
        __woAfterParse(()=>{later(250);setTimeout(()=>later(0),2500)})
      }
      return{
        /* What the card says. The words on the page stay on the page and never reach the history. */
        why:type=>"blocked_ready_ticked"===type?changed.length?"WardenOne turned off "+list(changed)+"."+saved(changed):"":found.length?(1===found.length?"This was already picked when you got here: ":"These were already picked when you got here: ")+list(found)+".":"",
        buttons:type=>{
          if("blocked_ready_ticked"===type)return changed.length?[["Put back",()=>{restore();return"Put back the way it was."}]]:[];
          if("warned_ready_ticked"!==type||!found.length)return[];
          const items=found;
          return[
            [items.some(item=>item.no)?1===items.length?"Turn it off":"Turn them off":1===items.length?"Untick it":"Untick them",()=>untick(items).then(result=>result.left.length?"The page kept "+(1===result.left.length?"one":"some")+" on. Turn "+(1===result.left.length?"it":"them")+" off by hand.":"Done."+saved(result.done)+" Check the total before you pay.")],
            ["Show me",()=>{
              const item=items.find(one=>one.at&&one.at.isConnected);
              if(!item)return"That part of the page has gone.";
              item.at.scrollIntoView({block:"center"});
              for(const one of items)try{one.at.animate([{outline:"3px solid #9d54c9",outlineOffset:"4px"},{outline:"3px solid rgba(157,84,201,0)",outlineOffset:"4px"}],{duration:3500,easing:"ease-in"})}catch(_){}
              return!0
            }]
          ]
        }
      }
    })();
    /* DEFERRED-EXTRAS-END */
    /* DEFERRED-CODES-BEGIN */
    /* A page that shows a sign in code and sends the reader to type it into a real account page. */
    (()=>{
      const ADDRESS=/(?:microsoft\.com\/(?:devicelogin|link\b)|aka\.ms\/devicelogin|login\.microsoft\.com\/device\b|login\.microsoftonline\.(?:com|us)\/[\w.-]+\/oauth2\/(?:v2\.0\/)?deviceauth|login\.live\.com\/oauth20_remoteconnect|google\.com\/device\b|google\.com\/o\/oauth2\/device|github\.com\/login\/device\b|gitlab\.com\/oauth\/device\b|salesforce\.com\/setup\/connect\b)/i;
      const CODE=/(?:^|[^\w-])((?:[A-Z0-9]{4}-[A-Z0-9]{4}|[A-Z]{3}-[A-Z]{3}-[A-Z]{3}|(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z0-9]{8,9}))(?![\w-])/;
      const WORD=/\b(?:code|c[o\u00f3]digo|codice|kode?|c[o\u00f3]d)\b/i;
      const OWNER=/(?:^|\.)(?:microsoft|microsoftonline|live|office|google|youtube|github|gitlab|salesforce|force)\.com$|(?:^|\.)(?:localhost|local|test|internal|lan|home)$|^(?:127|10|192\.168)\.|^\[/i;
      let timer=0,looks=0,said=!1;
      const active=()=>!0===WO.enabled&&!(WO.allowlist&&WO.allowlist.length)&&!1!==WO.signInCodeGuard;
      const look=()=>{
        timer=0;
        const body=document.body;
        if(said||!active()||document.hidden||!body||looks>=15)return;
        looks++;
        /* These pages are small. A long one is an article or an app, and reading it would cost time. */
        if(document.getElementsByTagName("*").length>1500)return;
        const all=body.textContent;
        if(all.length>6e4||!WORD.test(all)||!ADDRESS.test(all)&&!Array.from(document.links).slice(0,200).some(link=>ADDRESS.test(link.href)))return;
        const boxes=Array.from(document.querySelectorAll("input[readonly],input[disabled],output")).slice(0,20).map(el=>el.value||"").join(" ");
        const seen=(body.innerText+" "+boxes).slice(0,6e3),match=CODE.exec(seen);
        if(!match||Array.from(document.querySelectorAll("pre,textarea")).some(el=>(el.value||el.textContent).includes(match[1])))return;
        said=!0;
        log("warned_sign_in_code",{})
      };
      const later=ms=>{if(!timer&&!said&&active())timer=setTimeout(()=>__woIdle(look,500),ms)};
      if(WO_TOP&&/^https?:$/.test(location.protocol)&&!OWNER.test(location.hostname)){
        woObserve((muts,added,roots,structural)=>{if(structural)later(900)});
        woOn(document,"wo-config-change",()=>later(300));
        woOn(document,"visibilitychange",()=>{if(!document.hidden)later(200)});
        __woAfterParse(()=>later(300))
      }
    })();
    /* DEFERRED-CODES-END */
    /* DEFERRED-UI-BEGIN */
    if(WO.removeOverlays&&!trustedMediaHost&&!discordAppHost&&!/(^|\.)twitch\.tv$|(^|\.)mail\.google\.com$|(^|\.)reddit\.com$|(^|\.)(x\.com|twitter\.com)$|(^|\.)github\.com$/i.test(location.hostname)&&(!isGoogleSearchResults()||WO.blockSearchAiAnswers||WO.blockSponsoredSearchResults||WO.googleSearchResultCleanup)){
      /* Keep this binding mutable: start and observer teardown assign it. */
      let cleanerMonitoring=!1,
      autoSkipIntent=null;
      const NUISANCE=/(cookie|consent|gdpr|newsletter|subscribe|sign[\s-]?up for|mailing list|email list|ad ?block|adblock|disable your ad|whitelist|allow ads|notification|paywall|register to (read|continue)|create (a )?free account|allow notifications?|turn on notifications?|enable notifications?|click (the )?bell)/i,
      AD_SIGNAL=/(advertisement|sponsored|ad\s*choices|adchoices|download now|continue to (your )?(download|the site)|no thanks,? (i|continue)|skip ad|your download will (begin|start)|presented by)/i,
      AUTO_SKIP_AD_HINT=/(advert|sponsor|ad\s*choices|adchoices|download|continue|thanks|skip|presented|box-c21|data-campaign)/i,
      BAIT_SIGNAL=/(notification|bell|subscribe|download now|watch now|continue to (download|watch|stream)|allow notifications?|enable notifications?)/i,
      PROTECT=/(password|sign[\s-]?in|log[\s-]?in|checkout|payment|card number|billing address|add to (cart|basket)|two[\s-]?factor|verification code|confirm (your )?(order|payment|transaction)|delete|are you sure|accept (all )?cookies)/i,
      seen=new WeakSet,
      undoStack=[],
      overlayCleanerOn=()=>!!(__woConfigStore.__configReady&&WO.enabled&&WO.removeOverlays),
      installHardOverlayCss=()=>{
        try{
          if(!overlayCleanerOn())return;
          if(document.getElementById("rg-hard-overlay-css"))return;
          const s=document.createElement("style");
          s.id="rg-hard-overlay-css",
          s.textContent='#onesignal-bell-container,.onesignal-bell-container,.onesignal-slidedown-container,.webpushr-bell-widget,.pushcrew-chrome-style-notification,.pushengage-bell-widget,[id*="onesignal"],[class*="onesignal"],[id*="webpush"],[class*="webpush"],[id*="pushengage"],[class*="pushengage"],[id*="push-sub"],[class*="push-sub"]{display:none!important;visibility:hidden!important;pointer-events:none!important;}';
          (document.head||document.documentElement).appendChild(s)
        }
        catch(_){

        }

      },
      showUndoChip=(label,
      restore)=>{
        if(!document.body)return;
        let chip=document.getElementById("rg-undo-chip");
        const fadeIn=ms=>{
          clearTimeout(chip.__t),
          chip.__t=setTimeout(()=>{
            chip.style.setProperty("opacity",
            "0",
            "important"),
            chip.__t=setTimeout(()=>chip.remove(),
            250)
          },
          ms)
        },
        hold=()=>{
          clearTimeout(chip.__t),
          chip.style.setProperty("opacity",
          "1",
          "important")
        },
        release=ms=>{
          chip.matches(":hover")||chip.contains(document.activeElement)||fadeIn(ms)
        };
        chip||(chip=document.createElement("div"),
        chip.id="rg-undo-chip",
        S(chip,
        'all:initial!important;position:fixed!important;bottom:16px!important;left:16px!important;z-index:2147483640!important;border-radius:999px!important;padding:5px 6px 5px 11px!important;font:600 12px/1.3 "Quicksand","Nunito",system-ui,sans-serif!important;display:flex!important;align-items:center!important;gap:7px!important;opacity:0!important;transition:opacity .2s!important;'+(__woBadgeThemeDark?'background:#25162f!important;border:1px solid #51325f!important;color:#fbf6fe!important;box-shadow:0 8px 28px rgba(0,0,0,.3)!important;':'background:#faf5fe!important;border:1px solid rgba(176,106,212,.34)!important;color:#4a3661!important;box-shadow:0 4px 16px rgba(157,84,201,.22)!important;')),
        chip.addEventListener("mouseenter",
        hold),
        chip.addEventListener("focusin",
        hold),
        chip.addEventListener("mouseleave",
        ()=>release(1500)),
        chip.addEventListener("focusout",
        ()=>release(1500)),
        document.documentElement.appendChild(chip),
        requestAnimationFrame(()=>chip.style.setProperty("opacity",
        "1",
        "important")));
        const n=undoStack.length;
        clearNode(chip);
        const mark=document.createElementNS("http://www.w3.org/2000/svg","svg");
        mark.setAttribute("viewBox","0 0 24 26"),
        mark.setAttribute("aria-hidden","true"),
        S(mark,"width:15px!important;height:16px!important;flex:none!important;"),
        [["M12 1.5 22 5v7.5c0 6-4.2 10-10 12-5.8-2-10-6-10-12V5z",__woBadgeThemeDark?"#b06fd6":"#9d54c9","none"],
        ["M7.5 13l3.2 3.2 6-6.4","none","#fff"]].forEach(([d,fill,stroke])=>{
          const p=document.createElementNS("http://www.w3.org/2000/svg","path");
          p.setAttribute("d",d),
          p.setAttribute("fill",fill),
          p.setAttribute("stroke",stroke),
          p.setAttribute("stroke-width","2.8"),
          p.setAttribute("stroke-linecap","round"),
          mark.appendChild(p)
        }),
        chip.appendChild(mark);
        const txt=document.createElement("span");
        txt.textContent=1===n?"Overlay hidden":n+" overlays hidden",
        chip.appendChild(txt);
        const close=document.createElement("button");
        close.type="button",
        S(close,
        "all:unset!important;outline:revert!important;cursor:pointer!important;box-sizing:border-box!important;width:26px!important;height:26px!important;line-height:24px!important;border-radius:999px!important;text-align:center!important;font-size:17px!important;color:"+(__woBadgeThemeDark?"#e1b0f3":"#6f2f8a")+"!important;"),
        close.textContent="\u00d7",
        close.setAttribute("aria-label",
        "Close"),
        close.addEventListener("click",
        ()=>chip.remove()),
        chip.appendChild(close),
        hold(),
        release(3500)
      },
      mediaRectState={
        at:0,
        rects:[]
      },
      mediaRects=()=>{
        const now=Date.now();
        if(now-mediaRectState.at<300)return mediaRectState.rects;
        const out=[],
        add=el=>{
          try{
            const r=el&&el.getBoundingClientRect&&el.getBoundingClientRect();
            r&&r.width>120&&r.height>80&&out.length<28&&out.push(r)
          }
          catch(_){

          }

        };
        try{
          const nodes=document.querySelectorAll('video,iframe,embed,object,'+PLAYER_SHELL_SELECTOR);
          for(let i=0;
          i<nodes.length&&i<160&&out.length<28;
          i++)add(nodes[i])
        }
        catch(_){

        }
        mediaRectState.at=now,
        mediaRectState.rects=out;
        return out
      },
      mediaHitFor=r=>{
        try{
          const cx=(r.left+r.right)/2,
          cy=(r.top+r.bottom)/2;
          for(const m of mediaRects()){
            const ix=Math.max(0,
            Math.min(r.right,
            m.right)-Math.max(r.left,
            m.left)),
            iy=Math.max(0,
            Math.min(r.bottom,
            m.bottom)-Math.max(r.top,
            m.top)),
            intersects=ix*iy>=Math.min(r.width*r.height*.35,
            m.width*m.height*.12),
            centerInside=cx>=m.left&&cx<=m.right&&cy>=m.top&&cy<=m.bottom;
            if(intersects||centerInside)return{
              rect:m,
              x:(cx-m.left)/Math.max(1,
              m.width),
              y:(cy-m.top)/Math.max(1,
              m.height)
            }

          }

        }
        catch(_){

        }
        return null
      },
      PLAYER_CONTROL=/\b(play|pause|volume|mute|unmute|fullscreen|controls?|seek|progress|caption|subtitle|settings|quality|episodes?|servers?|next|previous)\b/i,
      /* Keep the player shell, but let Undo-backed cleanup remove a smaller closeable
         play creative that the site has positioned inside it. */
      closeMarkedPlayerPopup=(el,
      r,
      pos)=>{
        try{
          if(!el||!el.querySelector||!el.querySelectorAll||!/^fixed$|^sticky$|^absolute$/.test(pos))return!1;
          if(r.width<160||r.height<90||r.width>760||r.height>520||r.width*r.height>innerWidth*innerHeight*.55)return!1;
          const shell=playerShellFor(el);
          if(!shell||shell===el||playerFrameworkShellFor(el)===el)return!1;
          if(!el.querySelector('video,iframe,embed,object,picture,canvas,[class*="play" i],[id*="play" i],[aria-label*="play" i]'))return!1;
          const controls=el.querySelectorAll('button,a,[role="button"],[aria-label],[title],[class*="close" i],[id*="close" i],[class*="dismiss" i],[id*="dismiss" i],svg,img,span,div');
          let inspected=0;
          for(const c of controls){
            if(inspected++>=80)break;
            const label=String(c.innerText||c.textContent||c.getAttribute&&c.getAttribute("aria-label")||c.getAttribute&&c.getAttribute("title")||"").replace(/\s+/g,
            " ").trim(),
            named=String(c.className||"")+" "+String(c.id||"");
            if(!(label.length<=32&&/^(?:x|×|✕|✖|❌|close|dismiss|hide)(?:\s+(?:ad|advert|popup|overlay|video))?$/i.test(label))&&!/(^|[-_\s])(close|dismiss)([-_\s]|$)/i.test(named))continue;
            const cr=c.getBoundingClientRect&&c.getBoundingClientRect();
            if(!cr||cr.width<10||cr.height<10||cr.width>72||cr.height>72)continue;
            const nearTop=cr.top>=r.top-24&&cr.top<=r.top+Math.min(72,
            r.height*.32),
            nearRight=cr.right>=r.right-Math.min(88,
            r.width*.3)&&cr.right<=r.right+32;
            if(nearTop&&nearRight)return!0
          }
          return!1
        }
        catch(_){
          return!1
        }

      },
      mediaUiProtected=(el,
      blob)=>{
        try{
          if(!el||1!==el.nodeType)return!0;
          const tag=String(el.tagName||"").toUpperCase();
          if(/^(VIDEO|AUDIO|IFRAME|EMBED|OBJECT|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(tag))return!0;
          if(el.querySelector&&el.querySelector("video,audio,iframe,embed,object"))return!0;
          if(playerFrameworkShellFor(el))return!0;
          const shell=playerShellFor(el);
          return!!(shell&&PLAYER_CONTROL.test(String(blob||"")))
        }
        catch(_){
          return!0
        }

      },
      fakeNotifyVisual=(el,
      r,
      cs,
      blob,
      text,
      positioned,
      baitSignal)=>{
        try{
          const w=r.width,
          h=r.height;
          if(mediaUiProtected(el,
          blob))return!1;
          if(!positioned||w<64||h<64||w>280||h>280)return!1;
          if((text||"").trim().length>42)return!1;
          if(el.querySelector&&el.querySelector("input,textarea,select,video,iframe,embed,object"))return!1;
          const lower=String(blob||"").toLowerCase();
          if(/\b(play|pause|volume|mute|unmute|fullscreen|controls?|seek|progress|caption|subtitle|settings)\b/.test(lower)&&!baitSignal)return!1;
          const radius=String(cs.borderRadius||"")+" "+String(cs.borderTopLeftRadius||"")+" "+String(cs.borderTopRightRadius||"")+" "+String(cs.borderBottomLeftRadius||"")+" "+String(cs.borderBottomRightRadius||""),
          roundish=/%/.test(radius)||Math.abs(w-h)<=Math.max(w,
          h)*.38||parseFloat(radius)>=24,
          bg=String(cs.backgroundColor||""),
          visibleBg=!/rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)|transparent/i.test(bg),
          elevated=(parseInt(cs.zIndex,
          10)||0)>=10,
          clickish=/pointer/i.test(cs.cursor||"")||elevated||!!el.onclick||!!(el.querySelector&&el.querySelector('a,button,[role="button"],svg,img,canvas,i,span,div')),
          media=mediaHitFor(r),
          onMediaEdge=media&&(media.x>.58||media.y>.54),
          viewportFloat=r.right>innerWidth*.52&&r.bottom>innerHeight*.32,
          hasBadge=!!(el.querySelector&&el.querySelector('[class*="badge"],[class*="count"],[class*="notif"],[class*="bell"],[style*="red"],[style*="orange"]'));
          return!!(roundish&&clickish&&(visibleBg||hasBadge||baitSignal)&&(onMediaEdge||viewportFloat))
        }
        catch(_){
          return!1
        }

      },
      overlayCandidate=(el,
      climbs)=>{
        let best=el;
        try{
          for(let i=0;
          i<5&&best&&best.parentElement;
          i++){
            const p=best.parentElement;
            if(p===document.body||p===document.documentElement)break;
            let climb=climbs&&climbs.get(p);
            if(void 0===climb){
              const cs=getComputedStyle(p),
              pos=cs.position,
              z=parseInt(cs.zIndex,
              10)||0,
              blob=((p.className||"")+" "+(p.id||"")+" "+(p.getAttribute&&p.getAttribute("aria-label")||"")).toLowerCase(),
              floaty="fixed"===pos||"sticky"===pos||"absolute"===pos||z>=10||/(bell|notif|notify|push|subscribe|badge)/i.test(blob);
              let smallFloat=!1;
              if(floaty){
                const r=p.getBoundingClientRect();
                smallFloat=!!(r&&r.width>=48&&r.height>=48&&r.width<=360&&r.height<=360)
              }
              climb=smallFloat,
              climbs&&climbs.set(p,
              climb)
            }
            if(climb)best=p;
            else break
          }

        }
        catch(_){

        }
        return best
      },
      hasLoginUi=el=>{
        try{
          if(!el||1!==el.nodeType)return!1;
          if(el.querySelector('input[type="password"],input[autocomplete="current-password"],input[autocomplete="new-password"]'))return!0;
          const OAUTH=/\b(continue|sign|log|register|authori[sz]e|connect|proceed)\b[\s\S]{0,14}\bwith\b[\s\S]{0,20}\b(google|apple|facebook|meta|microsoft|azure|outlook|github|gitlab|twitter|linkedin|okta|auth0|slack|discord|spotify|amazon|sso|saml|passkey|phone|email|single[\s-]?sign|your\s+(?:institution|school|college|university|organi[sz]ation|account))/i,
          controls=el.querySelectorAll('button,[role="button"],a[role="button"],a[href],input[type="submit"],input[type="button"]');
          let i=0;
          for(const c of controls){
            if(i++>60)break;
            const t=c.innerText||c.value||c.getAttribute&&c.getAttribute("aria-label")||"";
            if(OAUTH.test(t))return!0;
          }
          const user=el.querySelector('input[type="email"],input[autocomplete="username"],input[autocomplete="email"],input[name*="user" i],input[name*="email" i],input[name*="login" i],input[id*="user" i],input[id*="email" i]');
          if(user){
            let j=0;
            for(const c of controls){
              if(j++>60)break;
              const t=c.innerText||c.value||c.getAttribute&&c.getAttribute("aria-label")||"";
              if(/\b(log[\s-]?in|sign[\s-]?in|continue|next|submit|verify|authori[sz]e|access)\b/i.test(t))return!0;
            }
          }
          return!1;
        }
        catch(_){
          return!1;
        }
      },
      isOverlay=el=>{
        try{
          if(!el||1!==el.nodeType||seen.has(el))return!1;
          /* Exclude both rg-/wo- widgets and data-wo-ui markers so cleanup cannot remove WardenOne security UI. */
          if("rg-undo-chip"===el.id||el.id&&(el.id.startsWith("rg-")||el.id.startsWith("wo-"))||el.getAttribute&&"1"===el.getAttribute("data-wo-ui"))return!1;
          const cs=getComputedStyle(el),
          pos=cs.position;
          if("none"===cs.display||"hidden"===cs.visibility||0===parseFloat(cs.opacity))return!1;
          if("fixed"!==pos&&"sticky"!==pos&&"absolute"!==pos)return!1;
          const r=el.getBoundingClientRect();
          if(r.top>innerHeight||r.bottom<0)return!1;
          if(r.width<48||r.height<48)return!1;
          /* Every positive path past the player popup check needs a positioned, modal looking box. Decide that from
             geometry before innerText, which lays out the whole subtree and dominated sweeps on busy pages. */
          const z=parseInt(cs.zIndex,
          10)||0;
          if(closeMarkedPlayerPopup(el,
          r,
          pos))return!0;
          if(!(z>=20||r.width*r.height>=innerWidth*innerHeight*.45||Math.abs((r.left+r.right)/2-innerWidth/2)<.18*innerWidth&&Math.abs((r.top+r.bottom)/2-innerHeight/2)<.35*innerHeight||"dialog"===el.getAttribute("role")||"true"===el.getAttribute("aria-modal")))return!1;
          const text=(el.innerText||el.textContent||"").slice(0,
          800),
          attrs=[el.getAttribute("aria-label"),
          el.getAttribute("title"),
          el.getAttribute("data-testid"),
          el.getAttribute("data-test"),
          el.getAttribute("data-role")].filter(Boolean).join(" "),
          blob=text+" "+attrs+" "+(el.className||"")+" "+(el.id||"");
          if(mediaUiProtected(el,
          blob))return!1;
          if(PROTECT.test(text))return!1;
          if(el.querySelector&&el.querySelector('main,[role="main"]'))return!1;
          r.width,
          innerWidth;
          const coversLots=r.width*r.height>=innerWidth*innerHeight*.45,
          tooHuge=r.width>=innerWidth*.92&&r.height>=innerHeight*.92,
          isCentered=Math.abs((r.left+r.right)/2-innerWidth/2)<.18*innerWidth&&Math.abs((r.top+r.bottom)/2-innerHeight/2)<.35*innerHeight,
          adSignal=AD_SIGNAL.test(blob),
          /* "Subscribe" is already bait; counted twice, it hid plain account notices. */
          nuisanceText=NUISANCE.test(blob.replace(/\bsubscribe\b/gi,
          " ")),
          baitSignal=BAIT_SIGNAL.test(blob),
          normalSize=r.width>=220&&r.height>=60,
          smallBait=baitSignal&&r.width>=48&&r.height>=48,
          positioned="fixed"===pos||"sticky"===pos||"absolute"===pos,
          looksModal=positioned&&(z>=20||coversLots||isCentered||"dialog"===el.getAttribute("role")||"true"===el.getAttribute("aria-modal")),
          /* Require structural ad evidence for large containers; article text can merely discuss sponsorship.
             Small floating widgets may still use text signals. */
          structuralBlob=attrs+" "+(el.className||"")+" "+(el.id||""),
          bigEnoughToMatter=r.width*r.height>=innerWidth*innerHeight*.15||r.height>=innerHeight*.5&&r.width>=160,
          adSignalHere=bigEnoughToMatter?AD_SIGNAL.test(structuralBlob):adSignal,
          nuisanceHere=bigEnoughToMatter?NUISANCE.test(structuralBlob):nuisanceText,
          baitHere=bigEnoughToMatter?BAIT_SIGNAL.test(structuralBlob):baitSignal,
          strongAdEvidence=adSignalHere||baitHere&&nuisanceHere;
          if(fakeNotifyVisual(el,
          r,
          cs,
          blob,
          text,
          positioned,
          baitSignal))return looksModal&&strongAdEvidence&&!hasLoginUi(el);
          if(!normalSize&&!smallBait)return!1;
          return!!(strongAdEvidence&&looksModal&&!tooHuge&&!hasLoginUi(el))
        }
        catch{
          return!1
        }

      },
      CONTINUE_TEXT=/(no thanks|continue (to )?(download|the site|reading)?|skip( ad)?|continue anyway|proceed to (download|site)|i.?ll continue|maybe later|not now|close and continue)/i,
      findContinueLink=root=>{
        const clickables=root.querySelectorAll('a,button,[role="button"],[onclick],span,div');
        let best=null,
        inspected=0;
        for(const c of clickables){
          if(inspected++>=160)break;
          if(c.tagName==="A"){
            const tgt=(c.getAttribute&&c.getAttribute("target")||"").trim().toLowerCase();
            if(tgt&&tgt!=="_self"&&tgt!=="_top"&&tgt!=="_parent")continue
          }
          const t=(c.innerText||c.textContent||"").trim();
          !t||t.length>80||CONTINUE_TEXT.test(t)&&(!best||t.length<(best.__t?best.__t.length:1e9))&&(best=c,
          best.__t=t)
        }
        return best
      },
      CONSENT_SIGNAL=/(cookie|cookies|consent|gdpr|ccpa|cpra|privacy|tracking|data protection|cmp|onetrust|didomi|usercentrics|trustarc|truste|sourcepoint|quantcast|iubenda|cookiebot|cookieyes|osano|termly|axeptio|cookielaw|cookiehub|advertising choices|do not sell|do not share)/i,
      STRONG_CONSENT_SIGNAL=/(cookie|cookies|consent|gdpr|ccpa|cpra|tracking|data protection|cmp|onetrust|didomi|usercentrics|trustarc|truste|sourcepoint|quantcast|iubenda|cookiebot|cookieyes|osano|termly|axeptio|cookielaw|cookiehub|advertising choices|do not sell|do not share)/i,
      REJECT_CONSENT_TEXT=/\b(reject(?:\s+all)?|reject\s+optional|decline(?:\s+all)?|deny(?:\s+all)?|refuse(?:\s+all)?|do\s+not\s+(?:accept|agree|consent|sell|share)|don'?t\s+consent|necessary\s+only|essential\s+only|required\s+only|only\s+(?:necessary|essential|required)|use\s+(?:necessary|essential|required)|continue\s+without\s+accepting|save\s+without\s+accepting|opt\s*out|object\s+to\s+all|disable\s+all|turn\s+off\s+all|withdraw\s+consent|alle ablehnen|tout refuser|rechazar todo|rifiuta tutt|afwijzen|alles weigeren|odrzu|rejeitar tudo|avvisa alla)\b/i,
      ACCEPT_CONSENT_TEXT=/\b(accept(?:\s+all)?|agree|allow(?:\s+all)?|ok(?:ay)?|got\s+it|enable(?:\s+all)?|i\s+(?:accept|agree)|yes)\b/i,
      PROTECT_CONSENT_TEXT=/\b(sign[\s-]?in|log[\s-]?in|sign[\s-]?up|register|account|profile|subscription|wallet|bank account|password|passcode|2fa|verification code|payment|billing|checkout|purchase|place order|buy now|pay now|card number|shipping|delivery address|delete account|deactivate|unsubscribe|confirm your)\b/i,
      controlText=el=>{
        try{
          return[el.innerText,
          el.textContent,
          el.value,
          el.getAttribute&&el.getAttribute("aria-label"),
          el.getAttribute&&el.getAttribute("title"),
          el.getAttribute&&el.getAttribute("data-testid"),
          el.getAttribute&&el.getAttribute("data-test"),
          el.getAttribute&&el.getAttribute("data-cy"),
          el.getAttribute&&el.getAttribute("data-action")].filter(Boolean).join(" ").replace(/\s+/g,
          " ").trim()
        }
        catch(_){
          return""
        }

      },
      clickConsentReject=root=>{
        try{
          return!1;
          if(/(^|\.)(paypal\.com|stripe\.com|checkout\.com|adyen\.com|braintreepayments\.com|braintreegateway\.com|klarna\.com|squareup\.com|cash\.app)$/i.test(location.hostname))return!1;
          const blob=((root.innerText||root.textContent||"").slice(0,
          1200)+" "+(root.id||"")+" "+(root.className||""));
          if(!CONSENT_SIGNAL.test(blob))return!1;
          if(PROTECT_CONSENT_TEXT.test(blob)&&!STRONG_CONSENT_SIGNAL.test(blob))return!1;
          const controls=root.querySelectorAll&&root.querySelectorAll('button,a[href],[role="button"],input[type="button"],input[type="submit"],label,[tabindex],[onclick],[data-action],[data-testid],[data-test],[data-cy]');
          if(!controls)return!1;
          for(const c of controls){
            const label=controlText(c);
            if(!label||label.length>100)continue;
            if(PROTECT_CONSENT_TEXT.test(label))continue;
            if(ACCEPT_CONSENT_TEXT.test(label)&&!/without\s+accepting|do\s+not\s+(accept|agree|consent)|don'?t\s+consent|reject|decline|deny|refuse|necessary|essential|disable|turn\s+off|opt\s*out/i.test(label))continue;
            if(!REJECT_CONSENT_TEXT.test(label))continue;
            try{
              c.focus&&c.focus({
                preventScroll:!0
              })
            }
            catch(_){

            }
            try{
              ["pointerdown",
              "mousedown",
              "mouseup",
              "click"].forEach(type=>c.dispatchEvent(new MouseEvent(type,
              {
                bubbles:!0,
                cancelable:!0,
                view:window
              })))
            }
            catch(_){

            }
            try{
              c.click()
            }
            catch(_){

            }
            log("consent_rejected",
            {
              matched:label.slice(0,
              60)
            });
            return!0
          }

        }
        catch(_){

        }
        return!1
      },
      hide=(el,
      why)=>{
        if(seen.has(el))return;
        seen.add(el);
        const consentLike=CONSENT_SIGNAL.test(((el.innerText||el.textContent||"").slice(0,
        1200)+" "+(el.id||"")+" "+(el.className||""))),
        cont=findContinueLink(el),
        dlHere=(()=>{
          for(const attr of["data-download-url",
          "data-download",
          "data-url",
          "data-href",
          "data-file-url",
          "data-direct-url"]){
            const holder=el.closest("["+attr+"]")||el.querySelector("["+attr+"]")||(el.hasAttribute(attr)?el:null);
            if(holder){
              const v=holder.getAttribute(attr);
              if(v&&/^https?:\/\//i.test(v))return v
            }

          }
          return null
        })();
        if(consentLike&&clickConsentReject(el))return;
        if(cont||dlHere){
          seen.add(el);
          const removed=[],
          killSels=["#box-c21-modal",
          "#download-modal",
          '[class*="box-c21"]',
          "[data-campaign-id]"],
          toKill=new Set([el]);
          for(const s of killSels)document.querySelectorAll(s).forEach(n=>toKill.add(n));
          if(toKill.forEach(n=>{
            try{
              const ph=document.createComment("rg-removed");
              n.parentNode&&n.parentNode.replaceChild(ph,
              n),
              removed.push({
                node:n,
                placeholder:ph
              })
            }
            catch(_){

            }

          }),
          log("detected_download_gate",
          {
            matched:(el.id||el.className||"download-gate").toString().slice(0,
            60),
            why:"download-gate ad removed"
          }),
          dlHere&&!1!==WO.showDownloadBar&&!document.getElementById("rg-dl-bar"))try{
            const bar=document.createElement("div");
            bar.id="rg-dl-bar",
            bar.setAttribute("style",
            'all:initial!important;position:fixed!important;left:50%!important;bottom:24px!important;transform:translateX(-50%) translateY(8px)!important;z-index:2147483641!important;background:rgba(252,247,254,.72)!important;backdrop-filter:blur(16px) saturate(1.3)!important;-webkit-backdrop-filter:blur(16px) saturate(1.3)!important;border:1px solid rgba(176,106,212,.18)!important;border-radius:16px!important;padding:12px 14px!important;display:flex!important;align-items:center!important;gap:13px!important;box-shadow:0 12px 40px rgba(130,70,170,.22),0 2px 8px rgba(130,70,170,.10)!important;font-family:"Nunito",-apple-system,system-ui,sans-serif!important;color:#3d2a4d!important;max-width:380px!important;opacity:0!important;transition:opacity .3s ease,transform .3s cubic-bezier(.34,1.56,.64,1)!important;');
            const ic=document.createElement("div");
            ic.setAttribute("style",
            "all:initial!important;flex:none!important;width:34px!important;height:34px!important;border-radius:10px!important;background:linear-gradient(150deg,#b06ad4,#e07ab0)!important;display:flex!important;align-items:center!important;justify-content:center!important;box-shadow:0 3px 10px rgba(176,106,212,.34)!important;"),
            appendShieldSvg(ic,
            "check-soft"),
            bar.appendChild(ic);
            const txt=document.createElement("div");
            txt.setAttribute("style",
            'all:initial!important;flex:1!important;min-width:0!important;font-family:"Nunito",system-ui,sans-serif!important;');
            const t1=document.createElement("div");
            t1.setAttribute("style",
            'all:initial!important;font-family:"Quicksand","Nunito",system-ui,sans-serif!important;font-weight:700!important;font-size:13.5px!important;color:#3d2a4d!important;line-height:1.3!important;'),
            t1.textContent="Ad blocked";
            const t2=document.createElement("div");
            t2.setAttribute("style",
            'all:initial!important;font-family:"Nunito",system-ui,sans-serif!important;font-size:11.5px!important;color:#8a73a4!important;line-height:1.3!important;margin-top:1px!important;'),
            t2.textContent="Your download is ready",
            txt.appendChild(t1),
            txt.appendChild(t2),
            bar.appendChild(txt);
            const go=document.createElement("button");
            go.setAttribute("style",
            'all:unset!important;cursor:pointer!important;background:linear-gradient(135deg,#b06ad4,#e07ab0)!important;color:#fff!important;font-weight:700!important;font-size:12.5px!important;padding:9px 17px!important;border-radius:11px!important;font-family:"Quicksand","Nunito",sans-serif!important;flex:none!important;box-shadow:0 3px 10px rgba(176,106,212,.32)!important;transition:transform .12s ease,box-shadow .15s!important;white-space:nowrap!important;'),
            go.textContent="Download",
            go.addEventListener("mouseenter",
            ()=>{
              go.style.setProperty("transform",
              "translateY(-1px)",
              "important")
            }),
            go.addEventListener("mouseleave",
            ()=>{
              go.style.setProperty("transform",
              "translateY(0)",
              "important")
            }),
            go.addEventListener("click",
            ()=>{
              try{
                location.href=dlHere
              }
              catch(_){

              }
              bar.style.setProperty("opacity",
              "0",
              "important"),
              setTimeout(()=>bar.remove(),
              250)
            }),
            bar.appendChild(go);
            const x=document.createElement("button");
            x.setAttribute("style",
            "all:unset!important;cursor:pointer!important;color:#b8a3c8!important;font-size:17px!important;line-height:1!important;padding:2px 4px!important;flex:none!important;transition:color .15s!important;"),
            x.textContent="x",
            x.addEventListener("mouseenter",
            ()=>x.style.setProperty("color",
            "#8a6b9a",
            "important")),
            x.addEventListener("mouseleave",
            ()=>x.style.setProperty("color",
            "#b8a3c8",
            "important")),
            x.addEventListener("click",
            ()=>{
              bar.style.setProperty("opacity",
              "0",
              "important"),
              setTimeout(()=>bar.remove(),
              250)
            }),
            bar.appendChild(x),
            (document.body||document.documentElement).appendChild(bar),
            requestAnimationFrame(()=>{
              bar.style.setProperty("opacity",
              "1",
              "important"),
              bar.style.setProperty("transform",
              "translateX(-50%) translateY(0)",
              "important")
            }),
            setTimeout(()=>{
              document.getElementById("rg-dl-bar")&&(bar.style.setProperty("opacity",
              "0",
              "important"),
              setTimeout(()=>bar.remove(),
              250))
            },
            12e3)
          }
          catch(_){

          }
          return undoStack.push(()=>{
            removed.forEach(({
              node:node,
              placeholder:placeholder
            })=>{
              try{
                placeholder.parentNode&&placeholder.parentNode.replaceChild(node,
                placeholder)
              }
              catch(_){

              }

            });
            const b=document.getElementById("rg-dl-bar");
            b&&b.remove(),
            seen.delete(el)
          }),
          void(document.getElementById("rg-dl-bar")||showUndoChip(why,
          null))
        }
        const prevDisplay=el.style.getPropertyValue("display"),
        prevDisplayPrio=el.style.getPropertyPriority("display");
        el.style.setProperty("display",
        "none",
        "important"),
        log("blocked_overlay",
        {
          matched:(el.id||el.className||el.tagName||"").toString().slice(0,
          60),
          why:why
        }),
        undoStack.push(()=>{
          el.style.setProperty("display",
          prevDisplay||"",
          prevDisplayPrio||""),
          seen.delete(el)
        }),
        showUndoChip(why,
        null)
      },
      sweep=()=>{
        if(!overlayCleanerOn())return;
        if(WO.__overlaysDone)return;
        installHardOverlayCss();
        const candidates=document.querySelectorAll('div,section,aside,a,button,span,i,svg,img,canvas,[onclick],[role="button"],[style*="position:fixed"],[style*="position: fixed"],[style*="position:absolute"],[style*="position: absolute"],[class*="bell"],[id*="bell"],[class*="notif"],[id*="notif"],[class*="notify"],[id*="notify"],[class*="push"],[id*="push"],[class*="subscribe"],[id*="subscribe"]');
        let count=0,
        inspected=0;
        /* Cache parent verdicts within a sweep and invalidate after hiding changes layout. Avoid retesting an
           already-classified target. */
        const climbs=new Map;
        for(const el of candidates){
          if(inspected++>=600||count>=4)break;
          const target=overlayCandidate(el,
          climbs);
          const hit=target&&isOverlay(target)?target:target!==el&&isOverlay(el)?el:null;
          hit&&(hide(hit,
          NUISANCE.test((hit.innerText||"")+hit.className+hit.id)?"nuisance overlay":"fake notification / overlay"),
          climbs.clear(),
          count++)
        }

      },
      SAFE_DOWNLOAD_URL=u=>{
        try{
          const x=new URL(String(u||""),
          location.href),
          h=x.hostname.toLowerCase(),
          p=x.pathname.toLowerCase();
          return/^https?:$/.test(x.protocol)&&!/^(encrypted-|r[0-9]+---).*\.gstatic\.com$/.test(h)&&!/((^|\.)googlevideo\.com|(^|\.)gvt1\.com)$/.test(h)&&!/(^|\/)video$/i.test(p)&&!/[?&](mime|ctier|range)=/i.test(x.search)
        }
        catch(_){
          return!1
        }

      },
      DL_ATTRS=["data-download-url",
      "data-download",
      "data-file-url",
      "data-direct-url"],
      autoSkipVisible=el=>{
        try{
          if(!el||!el.isConnected||el.hidden)return!1;
          const rect=el.getBoundingClientRect(),
          style=getComputedStyle(el);
          return rect.width>2&&rect.height>2&&style.display!=="none"&&style.visibility!=="hidden"&&Number(style.opacity)!==0
        }
        catch(_){
          return!1
        }
      },
      autoSkipRequestedUrl=()=>autoSkipIntent&&Date.now()-autoSkipIntent.at<=3e4?autoSkipIntent.url:"",
      findDownloadUrl=()=>{
        const requested=autoSkipRequestedUrl();
        if(!requested)return null;
        const roots=document.querySelectorAll('#box-c2l-modal,#box-c21-modal,#download-modal,[class*="box-c2l"],[class*="box-c21"]');
        for(const root of roots){
          if(!autoSkipVisible(root))continue;
          for(const attr of DL_ATTRS){
            const elements=root.matches&&root.matches("["+attr+"]")?[root]:root.querySelectorAll("["+attr+"]");
            for(const el of elements){
              const v=el.getAttribute(attr);
              try{
                if(v&&SAFE_DOWNLOAD_URL(v)&&new URL(v,location.href).href===requested)return{
                  url:requested,
                  host:root
                }
              }
              catch(_){
              }
            }
          }
          for(const a of root.querySelectorAll('a[href]')){
            const v=a.href||a.getAttribute("href");
            if(v===requested&&autoSkipVisible(a)&&!a.closest('[data-campaign-id]'))return{
              url:requested,
              host:root
            }
          }
        }
        return null
      },
      removeAdModal=gate=>{
        try{
          gate.remove()
        }
        catch(_){
        }
      },
      tryAutoSkip=()=>{
        if(!overlayCleanerOn()||!WO.autoSkipDownloadAds||WO.__autoSkippedOnce)return!1;
        let adPresent=!1;
        const scan=document.querySelectorAll('div,section,aside,dialog,[role="dialog"],[aria-modal="true"],[data-campaign-id],[class*="box-c21"]');
        let inspected=0;
        for(const el of scan)try{
          if(inspected++>=160)break;
          const cheap=(el.textContent||"")+" "+(el.className||"")+" "+(el.id||"");
          if(!AUTO_SKIP_AD_HINT.test(cheap))continue;
          const blob=(el.innerText||"")+" "+(el.className||"")+" "+(el.id||"");
          if(AD_SIGNAL.test(blob)||/box-c21|data-campaign/i.test(blob)){
            adPresent=!0;
            break
          }

        }
        catch(_){

        }
        if(!adPresent)return!1;
        const dl=findDownloadUrl();
        if(dl)return WO.__autoSkippedOnce=!0,
        removeAdModal(dl.host),
        log("blocked_overlay",
        {
          matched:"box-c21 download-gate",
          why:"auto-skipped -> real download (silent)"
        }),
        setTimeout(()=>{
          try{
            if(overlayCleanerOn()&&WO.autoSkipDownloadAds&&autoSkipRequestedUrl()===dl.url){
              autoSkipIntent=null,
              location.href=dl.url
            }
          }
          catch(_){

          }

        },
        20),
        !0;
        return!1
      },
      start=()=>{
        tryAutoSkip()||sweep();
        if(cleanerMonitoring)return;
        cleanerMonitoring=!0;
        let sweeps=0,
        scheduled=!1,
        lastScan=Date.now();
        const scanGap=350,
        maxSweeps=16,
        scheduleScan=fn=>{
          const delay=Math.max(0,
          scanGap-(Date.now()-lastScan));
          delay?setTimeout(fn,
          delay):"function"==typeof window.requestIdleCallback?window.requestIdleCallback(fn,
          {
            timeout:160
          }):requestAnimationFrame(fn)
        };
        const run=()=>{
          scheduleScan(()=>{
            if(scheduled=!1,
            lastScan=Date.now(),
            sweeps++<maxSweeps)tryAutoSkip()||sweep();
            else try{
              mo.disconnect()
            }
            catch{

            }

          })
        },
        mo=__woObserver(()=>{
          scheduled||(scheduled=!0,
          run())
        });
        try{
          mo.observe(document.documentElement,
          {
            childList:!0,
            subtree:!0
          })
        }
        catch{

        }
        setTimeout(()=>{
          try{
            mo.disconnect()
          }
          catch{

          }
          cleanerMonitoring=!1

        },
        8e3)
      };
      /* Continuations must match a visible link the reader actually requested; sponsor markup is not download intent. */
      woOn(document,"click",event=>{
        if(!event.isTrusted)return;
        autoSkipIntent=null;
        if(!overlayCleanerOn()||!WO.autoSkipDownloadAds||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        try{
          const a=event.target&&event.target.closest&&event.target.closest('a[href]');
          if(!a||!autoSkipVisible(a)||a.closest('[data-campaign-id],.box-c2l-offer,.box-c21-offer'))return;
          const label=(a.innerText||a.getAttribute("aria-label")||"").trim(),
          target=(a.getAttribute("target")||"").toLowerCase();
          if(!/\b(download|save|export)\b/i.test(label)||target&&target!=="_self"||!SAFE_DOWNLOAD_URL(a.href))return;
          autoSkipIntent={url:new URL(a.href,location.href).href,at:Date.now()},
          setTimeout(start,0)
        }
        catch(_){
        }
      },!0);
      const restoreCleanerChanges=()=>{
        for(;
        undoStack.length;
        )try{
          undoStack.pop()()
        }
        catch{

        }
        try{
          const hardCss=document.getElementById("rg-hard-overlay-css");
          hardCss&&hardCss.remove();
          const chip=document.getElementById("rg-undo-chip");
          chip&&chip.remove();
          const bar=document.getElementById("rg-dl-bar");
          bar&&bar.remove()
        }
        catch(_){

        }
      };
      woOn(document,"wo-config-change",
      ()=>{
        overlayCleanerOn()?start():restoreCleanerChanges()
      }),
      __woAfterParse(start)
    }
    try{
      woOn(window,"keydown",
      e=>{
        if(!e.ctrlKey||!e.shiftKey||"W"!==e.key&&"w"!==e.key)return;
        e.preventDefault();
        const report=[],
        all=document.querySelectorAll("*");
        for(const el of all)try{
          const cs=getComputedStyle(el),
          r=el.getBoundingClientRect(),
          z=parseInt(cs.zIndex,
          10)||0,
          big=r.width>=200&&r.height>=100,
          elevated=("fixed"===cs.position||"absolute"===cs.position||"sticky"===cs.position)&&z>=20,
          isIframe="IFRAME"===el.tagName;
          (big&&elevated||isIframe)&&report.push({
            tag:el.tagName.toLowerCase(),
            id:el.id||"",
            cls:("string"==typeof el.className?el.className:"").slice(0,
            120),
            pos:cs.position,
            z:z,
            w:Math.round(r.width),
            h:Math.round(r.height),
            top:Math.round(r.top),
            left:Math.round(r.left),
            iframe:isIframe,
            iframeSrc:isIframe?(el.src||"").slice(0,
            120):void 0,
            textSnippet:isIframe?"(iframe - contents may be cross-origin)":(el.innerText||"").replace(/\s+/g,
            " ").slice(0,
            100)
          })
        }
        catch(_){

        }
        report.sort((a,
        b)=>b.z-a.z);
        const top=report.slice(0,
        12);
        console.log("%c[WardenOne inspect]",
        "color:#9a4fd0;font-weight:bold",
        "on-screen overlays/iframes (top by z-index):"),
        console.table(top),
        console.log("[WardenOne inspect] full JSON (copy this to report a missed pop-up):\n"+JSON.stringify(top,
        null,
        2)),
        log("diagnostic_inspect",
        {
          count:report.length,
          top:top.slice(0,
          6)
        });
        try{
          const note=document.createElement("div");
          note.setAttribute("style",
          "all:initial!important;position:fixed!important;top:16px!important;left:50%!important;transform:translateX(-50%)!important;z-index:2147483647!important;background:#3d2a52!important;color:#fff!important;font-family:system-ui,sans-serif!important;font-size:13px!important;padding:10px 16px!important;border-radius:10px!important;box-shadow:0 6px 20px rgba(0,0,0,.4)!important;"),
          note.textContent="WardenOne inspected "+report.length+" element(s). See the browser Console (F12) and the activity log.",
          document.documentElement.appendChild(note),
          setTimeout(()=>note.remove(),
          4e3)
        }
        catch(_){

        }

      },
      !0)
    }
    catch(_){

    }
    if(WO_TOP){
      const TOAST_INFO={
        blocked_popup:{
          title:"Popup blocked",
          why:"The page tried to open an unwanted tab or window.",
          dwell:5300
        },
        blocked_gestureless_nav:{
          title:"Forced redirect blocked",
          why:"The page tried to send you elsewhere without a click.",
          dwell:5900
        },
        blocked_meta_refresh:{
          title:"Auto redirect blocked",
          why:"A meta-refresh tried to bounce you to another site."
        },
        blocked_redirect_chain:{
          title:"Redirect chain stopped",
          why:"This page is a relay used by fake-download / ad-spam sites."
        },
        detected_grabber_domain:{
          title:"IP logger detected",
          why:"This is a known IP-grabber service."
        },
        blocked_grabber_fetch:{
          title:"IP grabber blocked",
          why:"A hidden request to a known logger was stopped before sending.",
          dwell:6482
        },
        blocked_grabber_xhr:{
          title:"IP grabber blocked",
          why:"A background request to a known logger was stopped.",
          dwell:5768
        },
        blocked_grabber_beacon:{
          title:"IP grabber blocked",
          why:"A tracking beacon to a known logger was stopped.",
          dwell:5768
        },
        blocked_grabber_pixel:{
          title:"IP logging image blocked",
          why:"An image request to a known logger was stopped before it loaded.",
          dwell:4300
        },
        warned_grabber_image:{
          title:"Possible IP logger detected",
          why:"A page referenced a possible IP-logging image URL. WardenOne cannot confirm whether the browser sent a request or blocked it; your IP address may have been exposed if it was sent.",
          severity:"Warning",
          action:"Leaving prevents further requests but cannot undo requests already sent."
        },
        blocked_ip_lookup:{
          title:"IP lookup blocked",
          why:"A page script tried to ask a third party IP echo service for your address. WardenOne stopped the request."
        },
        blocked_grabber_element:{
          title:"Grabber element removed",
          why:"An embedded element pointing to a known logger was stripped."
        },
        blocked_safe_browsing_link:{
          title:"Dangerous link blocked",
          why:"An external URL reputation provider flagged this URL as dangerous."
        },
        blocked_safe_browsing_form:{
          title:"Form submission blocked",
          why:"An external URL reputation provider flagged the page or form destination."
        },
        blocked_safe_browsing_paste:{
          title:"Secret paste blocked",
          why:"An external URL reputation provider flagged the page or form destination."
        },
        blocked_token_exfil:{
          title:"Sensitive request protected",
          why:"A token-shaped value was leaving this site for another domain. WardenOne blocked it quietly."
        },
        blocked_skimmer_exfil:{
          title:"Card/password theft blocked",
          why:"Sensitive form data was about to leave this page for another domain. WardenOne stopped it.",
          dwell:10000
        },
        blocked_payment_card_submit:{
          title:"Card submission blocked",
          why:"This checkout looked risky, so WardenOne stopped credit/debit card details before they were sent.",
          dwell:10000,
          severity:"High",
          action:"Card details were not sent. Leave unless you can verify the merchant and address."
        },
        blocked_confirm_bait:{
          title:"Fake confirm box removed",
          why:"A box drawn by this page to look like a browser prompt was removed. It never said what you would be confirming, because there was nothing to confirm - the click itself was the point, and the page can spend it on opening a popup or sending you elsewhere.",
          severity:"Medium",
          action:"Nothing to do. If part of the page stopped working, turn this off in WardenOne's settings."
        },
        blocked_app_link:{
          title:"Risky app link stopped",
          why:"This page tried to open a File Explorer search or a Windows app install. Scam pages use those links to show a stranger's files as if they were yours, or to get a program onto your computer.",
          severity:"Medium",
          action:"Nothing opened."
        },
        blocked_hidden_script:{
          title:"Hidden script stopped",
          why:"This page hid a script inside its styling, where nobody would see it, and tried to run it. A script like that can swap links or read what you type on this page.",
          severity:"High",
          action:"It did not run. If part of the page stops working, turn this off here from the badge."
        },
        blocked_countdown:{
          title:"Fake countdown",
          why:"This timer started again, so it isn't a real deadline.",
          severity:"Low",
          action:"There's no need to rush. Take your time and compare prices."
        },
        warned_free_trial:{
          title:"This free trial will charge you",
          why:"This looks free, but it turns into a paid plan.",
          severity:"Low",
          action:"Want me to save it, and remind you two days before so you can cancel?"
        },
        warned_new_shop:{
          title:"New shop",
          why:"This shop's address was registered recently.",
          severity:"Medium",
          action:"Look for reviews on other sites, and pay in a way that lets you get your money back."
        },
        warned_sign_in_code:{
          title:"Sign in code warning",
          why:"This page wants you to type its code into your account. That signs in whoever made the code.",
          severity:"High",
          action:"Only go on if you just asked for this code yourself."
        },
        warned_ready_ticked:{
          title:"Ready ticked extras",
          why:"This page picked an extra for you.",
          severity:"Low",
          action:"Keep what you want and turn off the rest before you go on."
        },
        blocked_ready_ticked:{
          title:"Extras turned off for you",
          why:"This page had picked an extra for you.",
          severity:"Low",
          action:"If you wanted one after all, press Put back."
        },
        warned_app_link:{
          title:"Do not open this app",
          why:"This page is asking your browser to open a File Explorer search or a Windows app install. Scam pages use those links to show a stranger's files as if they were yours, or to get a program onto your computer.",
          severity:"High",
          action:"If your browser asks to open it, choose Cancel."
        },
        detected_beacon:{
          title:"Data sent in the background",
          why:"This page quietly sent a small report to another company's server using a beacon - the modern replacement for the tracking pixel. It was not blocked, because a beacon is also how ordinary sites report crashes and page timings.",
          severity:"Low",
          action:"Nothing to do. This is recorded so you can see where a page talks to, not because anything went wrong."
        },
        warned_confirm_bait:{
          title:"Fake confirm box",
          why:"This box is part of the page, not your browser, and it does not say what you are confirming. Its only job is to collect one click, which the page can then spend on opening a popup or sending you to another site.",
          severity:"Medium",
          action:"Close it with the X. Nothing on the page needs you to press Continue."
        },
        warned_back_trap:{
          title:"Back button trapped",
          why:"Each time you pressed Back this page put the same address straight back into your history, so Back cannot leave.",
          severity:"Medium",
          action:"Press Back repeatedly, or close the tab. Nothing here needs you to stay."
        },
        warned_payment_sheet:{
          title:"Payment sheet opened",
          why:"This site opened Chrome's payment sheet. Nothing is paid unless you confirm it there.",
          severity:"Medium",
          action:"Only confirm if you meant to buy something here."
        },
        warned_idle_watch:{
          title:"Presence tracking started",
          why:"This site started watching whether you are at the keyboard and whether your screen is locked. It does not need that to show you a page.",
          severity:"Medium",
          action:"Remove this site's idle-detection permission in Chrome's site settings if you did not expect it."
        },
        warned_app_install_prompt:{
          title:"Asked to install itself",
          why:"This site asked to install itself as an app. An installed site opens in its own window with no address bar to check.",
          severity:"Medium",
          action:"Only install sites you trust and meant to install."
        },
        warned_notification_bait:{
          title:"Notification bait",
          why:"This page is telling you to click Allow on the notification prompt. Sites that have to talk you into it are usually farming the permission to push adverts and fake alerts later.",
          severity:"Medium",
          action:"Choose Block unless you specifically want alerts from this site."
        },
        warned_notification_scam:{
          title:"Scam shaped notification",
          why:"A notification this page raised reads like a fake alert - the usual payload of a farmed notification permission.",
          severity:"High",
          action:"Do not click it. Remove this site's notification permission in Chrome's site settings."
        },
        warned_device_request:{
          title:"Hardware access requested",
          why:"This site asked to connect to a device on your machine. Chrome will ask you to choose one - nothing is connected unless you pick it.",
          severity:"High",
          action:"Only choose a device if you came here to use it. Cancel if the request is unexpected."
        },
        warned_device_silent:{
          title:"Hardware read without a prompt",
          why:"This site read back a device you allowed it to use on an earlier visit. That needs no prompt, so it can happen without you being asked again.",
          severity:"High",
          action:"If you did not expect this site to use your hardware, remove its device access in Chrome's site settings."
        },
        warned_service_worker:{
          title:"Installed a service worker",

          why:"This site installed a service worker: code that outlives the tab and handles its later requests. Offline reading and push notifications work this way.",
          severity:"Medium",
          action:"Clearing the site's data in Chrome removes it."
        },
        blocked_speech_capture:{
          title:"Speech recognition blocked",
          why:"This page tried to listen through your microphone using speech recognition, which does not go through the microphone permission the rest of Media Shield watches. Chrome sends that audio away to be transcribed.",
          severity:"High",
          action:"Nothing to do. If you came here to dictate or use voice search, allow camera and microphone for this site."
        },
        warned_speech_capture:{
          title:"Speech recognition started",
          why:"This page is listening through your microphone using speech recognition, and Chrome sends that audio away to be transcribed. Blocking camera and microphone is turned off, so it was allowed.",
          severity:"High",
          action:"If you did not start this yourself, leave the page - it is listening."
        },
        warned_file_request:{
          title:"File or folder access requested",
          why:"This site asked for access to a file or folder on your computer. Chrome will ask you to choose one - nothing is shared unless you pick it.",
          severity:"High",
          action:"Only choose one if you came here to do that. Never grant a whole folder to a page offering to scan or clean it."
        },
        warned_file_silent:{
          title:"File access from an earlier visit",
          why:"This site still holds access to a file or folder you granted it before. That needs no prompt, so it can be used without you being asked again.",
          severity:"High",
          action:"If you did not expect this site to keep reaching your files, remove its file access in Chrome's site settings."
        },
        warned_fake_window:{
          title:"Fake sign in window",
          why:"A box on this page is drawn to look like a separate browser window, address bar and all. No window opened - the page drew it, so anything typed into it goes to this site.",
          severity:"High",
          action:"Do not sign in there. Open the provider yourself in a new tab instead."
        },
        warned_fullscreen_spoof:{
          title:"Fake address bar",
          why:"This page went full screen and drew its own address bar showing a site it is not. Your browser's real one is hidden while full screen is on.",
          severity:"High",
          action:"Leave full screen before typing anything, then check the real address."
        },
        blocked_media_capture:{
          title:"Camera or mic blocked",
          why:"This site tried to use your camera or microphone with no click or keypress from you and no standing permission here. Media Shield refused it.",
          action:"Expecting it? Press the site's own button and Chrome will ask you. To allow it here for good, turn Block camera & microphone off for this site in the popup."
        },
        blocked_screen_capture:{
          title:"Screen capture blocked",
          why:'This site tried to capture/share your screen, a common move in fake "tech support" scams. Media Shield stopped it. Never share your screen with anyone you did not contact yourself.'
        },
        blocked_geolocation:{
          title:"Location blocked",
          why:"This site asked for your precise location. WardenOne denied it because Block location requests is on."
        },
        blocked_autoplay_media:{
          title:"Autoplay media blocked",
          why:"A video or audio player tried to start without a recent click."
        },
        blocked_hidden_media:{
          title:"Hidden media blocked",
          why:"A hidden audio/video player tried to run in the background.",
          /* Give this short card 300ms beyond the minimum dwell so its single line remains readable. */
          dwell:3600
        },
        blocked_suspicious_webrtc:{
          title:"Suspicious WebRTC blocked",
          why:"A page tried to create a real-time media/network connection without a recent click."
        },
        warned_media_capture:{
          title:"Camera or mic requested",
          why:"This site requested camera or microphone access.",
          severity:"Notice",
          dwell:5868
        },
        warned_hidden_media_capture:{
          title:"Hidden media request",
          why:"This site requested camera or microphone access without a recent click."
        },
        warned_screen_capture:{
          title:"Screen capture requested",
          why:"This site requested screen capture access."
        },
        warned_hidden_screen_capture:{
          title:"Unexpected screen share request",
          why:'This site asked to capture/share your screen without any click from you, a trick used by fake "tech support" / scam pages. Do not share your screen with anyone you did not contact yourself.'
        },
        warned_shortener:{
          title:"Shortened link",
          why:"This link hides its real destination behind a URL shortener."
        },
        warned_redirect_param:{
          title:"Redirecting link",
          why:"This link routes through a redirect to another site."
        },
        warned_logger_api:{
          title:"Possible tracker",
          why:"This page sent a request to a logging-style endpoint on another domain."
        },
        warned_abuseipdb_server:{
          title:"Suspicious server",
          why:"AbuseIPDB reports suspicious activity from this raw IP address."
        },
        warned_url_reputation:{
          title:"Suspicious URL reputation",
          why:"An external reputation provider reported a suspicious domain or URL."
        },
        warned_phishing:{
          title:"Possible fake site",
          why:"This domain looks like a well known brand but is not its real address. If you were asked to log in, stop."
        },
        warned_payment_card_entry:{
          title:"Check this checkout",
          why:"You entered card details on a page that has payment-risk signals. Check the address before continuing.",
          severity:"Medium",
          action:"Only continue if you intentionally opened this checkout and trust the merchant."
        },
        warned_fake_update:{
          title:"Fake update scam",
          why:"This page says your browser or Windows is out of date, but it isn't a real vendor site. Real updates never come from a web page. Don't download or run anything it offers."
        },
        warned_keystroke_pressure:{
          title:"Heavy text-input monitoring",
          why:"This page is monitoring text input heavily. It attached an unusually large number of keystroke/paste listeners. Not proof of theft, but unusual. Be careful what you type here."
        },
        warned_honeytoken_read:{
          title:"Suspicious script behavior detected",
          why:"A script on this page read a decoy credential WardenOne planted in memory. Real site code has no reason to read a secret it didn't create. This is how credential stealing scripts probe. Be cautious here."
        },
        detected_manual_check:{
          title:"WardenOne check",
          why:"The result of a check you asked for.",
          severity:"Notice",
          action:"You asked for this check from the right-click menu."
        },
        behavioral_risk:{
          title:"Suspicious site behavior",
          why:"This site isn't on any blocklist, but it's behaving like a tracker/scam page (e.g. phoning home on arrival from a brand-new, random domain). Be cautious."
        }

      };
      const NOTIFICATION_RULE_DEFAULTS={
        dangerous_site:{mode:"toast",duration:"default"},
        dangerous_link:{mode:"toast",duration:"10000"},
        password_exposure:{mode:"toast",duration:"default"},
        clickfix_clipboard:{mode:"toast",duration:"default"},
        suspicious_download:{mode:"toast",duration:"default"},
        suspicious_redirect:{mode:"toast",duration:"10000"},
        tracker_blocked:{mode:"history",duration:"3000"},
        fingerprinting_prevented:{mode:"toast",duration:"5000"},
        ip_privacy:{mode:"toast",duration:"5000"},
        shopping_tricks:{mode:"toast",duration:"15000"},
        protection_list_updated:{mode:"history",duration:"default"},
        extension_changed:{mode:"toast",duration:"10000"},
        protection_failure:{mode:"toast",duration:"default"},
        experimental_warning:{mode:"history",duration:"default"},
        manual_check:{mode:"toast",duration:"10000"},
        subscription_reminder:{mode:"toast",duration:"default"},
        system_message:{mode:"history",duration:"default"}
      },
      notificationRuleId=type=>{
        const value=String(type||"").toLowerCase();
        if(Object.prototype.hasOwnProperty.call(NOTIFICATION_RULE_DEFAULTS,value))return value;
        if(/ready_ticked|new_shop|countdown|free_trial/.test(value))return"shopping_tricks";
        if(/download/.test(value))return"suspicious_download";
        if(/extension|permission_change/.test(value))return"extension_changed";
        if(/engine_disabled|protection_failure|degraded|repair_failed|component_error/.test(value))return"protection_failure";
        if(/list_integrity|protection_list_updated|list_updated|rules_updated/.test(value))return"protection_list_updated";
        if(/manual_check|manual-check/.test(value))return"manual_check";
        if(/experimental/.test(value))return"experimental_warning";
        if(/clipboard|clickfix|command_paste|paste_protection/.test(value))return"clickfix_clipboard";
        if(/password|credential|token|skimmer|payment|honeytoken|insecure_login|new_domain_login|login_thirdparty/.test(value))return"password_exposure";
        if(/safe_browsing_(link|form|paste)|dangerous_link|url_reputation|shortener/.test(value))return"dangerous_link";
        if(/phish|malware|cryptominer|techsupport|fake_update|fake_window|fullscreen_spoof|notification_scam|abuseipdb|form_trap|xss|hidden_script|sign_in_code|behavioral_risk|certificate|http_only/.test(value))return"dangerous_site";
        if(/popup|redirect|meta_refresh|back_trap|confirm_bait|reload_loop|overlay_ad_frame|frame_top|gestureless_nav|app_install|app_link|notification_bait|autoplay_media|blocked_hidden_media/.test(value))return"suspicious_redirect";
        if(/fingerprint/.test(value))return"fingerprinting_prevented";
        if(/grabber|ip_lookup|webrtc|geolocation|media_capture|screen_capture|speech_capture|device_|file_|service_worker/.test(value))return"ip_privacy";
        if(/tracker|ad_resource|beacon|cookie|social_widget|supercookie|storage_access|logger_api|idle_watch|keystroke/.test(value))return"tracker_blocked";
        return"system_message"
      },
      notificationPreference=type=>{
        const base=DEFAULTS.notificationSettings,
        raw=WO.notificationSettings&&"object"==typeof WO.notificationSettings?WO.notificationSettings:base,
        id=notificationRuleId(type),
        fallback=NOTIFICATION_RULE_DEFAULTS[id]||NOTIFICATION_RULE_DEFAULTS.system_message,
        incoming=raw.rules&&raw.rules[id]&&"object"==typeof raw.rules[id]?raw.rules[id]:fallback,
        oldPersistentDefault=Number(raw.version||0)<3&&["dangerous_site","password_exposure","clickfix_clipboard","suspicious_download","protection_failure"].includes(id)&&"persistent"===incoming.mode&&"persistent"===incoming.duration,
        effective=oldPersistentDefault?fallback:incoming,
        enabled=effective.enabled!==!1,
        mode=enabled?(["history","toast","persistent"].includes(effective.mode)?effective.mode:fallback.mode):"off",
        duration=["default","3000","5000","10000","15000","persistent"].includes(String(effective.duration))?String(effective.duration):fallback.duration,
        savedGlobal=Number(raw.version||0)<3&&"5000"===String(raw.defaultDuration)?"reading":String(raw.defaultDuration),
        globalDuration=["reading","3000","5000","10000","15000","persistent"].includes(savedGlobal)?savedGlobal:base.defaultDuration;
        return{mode:mode,duration:"default"===duration?globalDuration:duration}
      },
      notificationPositionStyle=()=>{
        const raw=WO.notificationSettings&&"object"==typeof WO.notificationSettings?WO.notificationSettings:DEFAULTS.notificationSettings,
        position=["top-right","top-left","bottom-right","bottom-left"].includes(raw.position)?raw.position:"top-right",
        top=position.startsWith("top"),
        right=position.endsWith("right");
        return(top?"top:14px!important;bottom:auto!important;":"top:auto!important;bottom:14px!important;")+(right?"right:14px!important;left:auto!important;":"right:auto!important;left:14px!important;")
      };
      let toastHostEl=null;
      const ensureHost=()=>{
        if(toastHostEl&&document.documentElement.contains(toastHostEl))return toastHostEl;
        if(!document.documentElement)return null;
        const h=document.createElement("div");
        return h.id="rg-toast-host",
        S(h,
        "all:initial!important;position:fixed!important;"+notificationPositionStyle()+"z-index:2147483647!important;display:flex!important;flex-direction:column!important;gap:10px!important;max-width:340px!important;font-family:system-ui,-apple-system,sans-serif!important;margin:0!important;padding:0!important;"),
        document.documentElement.appendChild(h),
        toastHostEl=h,
        h
      };
      /* Deduplicate by type/target for the page lifetime, clearing on navigation.
         Remember every key so alternating A,B,A events cannot repeat A. */
      let lastToastAt=0,
      toastGeneration=0,
      recentKey="",
      toastSeen=new Set();
      const OWNED_TOAST_TYPES=new Set(["blocked_safe_browsing_link","blocked_safe_browsing_form",
      "blocked_safe_browsing_paste","blocked_token_exfil","blocked_skimmer_exfil","blocked_payment_card_submit",
      "warned_confirm_bait","warned_notification_scam","warned_device_request","warned_device_silent",
      "blocked_speech_capture","warned_speech_capture","warned_file_request","warned_file_silent",
      "warned_fake_window","warned_fullscreen_spoof","blocked_media_capture","blocked_screen_capture",
      "warned_media_capture","warned_hidden_media_capture","warned_screen_capture","warned_hidden_screen_capture",
      "warned_abuseipdb_server","warned_url_reputation","warned_phishing","warned_payment_card_entry",
      "warned_fake_update","warned_honeytoken_read"]);
      const quietToastHost=v=>{
        try{
          const raw=String(v||"").trim();
          if(!raw)return "";
          const u=raw.includes("://")?new URL(raw):new URL("https://"+raw);
          return regDom(u.hostname)
        }
        catch(_){
          return regDom(String(v||"").split(/[/?#:]/)[0])
        }

      },
      QUIET_GOOGLE_TOAST_TYPES=new Set(["warned_logger_api",
      "detected_thirdparty_tracker"]),
      ACTIVE_BLOCK_TOAST_TYPES=new Set(["blocked_popup",
      "blocked_gestureless_nav","blocked_meta_refresh","blocked_redirect_chain","blocked_app_link"]),
      /* Blocks a reader may know better about: the address a card's "Open anyway" opens, or "" for no button. */
      openAnywayTarget=(type,detail)=>{
        if(!detail)return"";
        if("blocked_app_link"===type)return!0===detail.open?"app":"";
        if(!/^blocked_(?:popup|gestureless_nav|meta_refresh)$/.test(type)||!detail.url)return"";
        try{
          const raw=String(detail.url),
          url=new URL(raw,location.href);
          return raw.length<2048&&url.href.length<=2048&&/^https?:$/.test(url.protocol)&&!url.username&&!url.password?url.href:""
        }
        catch(_){
          return""
        }
      },
      /* Cards that describe boxes on this page write their own words and buttons. */
      QUIET_GOOGLE_PAGE_RE=/(^|\.)(google\.com|google\.co\.uk)$/i,
      QUIET_GOOGLE_SERVICE_RE=/(^|\.)(google\.com|google\.co\.uk|googleapis\.com|gstatic\.com|googleusercontent\.com|gvt1\.com|gvt2\.com|ggpht\.com|youtube\.com|ytimg\.com|googlevideo\.com)$/i,
      shouldQuietToast=(type,
      detail)=>{
        try{
          /* Keep capability-use events in activity history, but do not toast unchanged state.
             Repeated register() calls commonly return an existing service worker. */
          if(detail&&detail.existing)return!0;
          /* Passive warnings stay quiet across reloads; each confirmed popup or
             redirect block is a new action. Explicit mutes still apply below. */
          const memory=WO.toastMemory;
          if(memory&&!ACTIVE_BLOCK_TOAST_TYPES.has(type)&&!/_(?:ready_ticked|free_trial)$/.test(type)){
            const host=String(location.hostname||"").replace(/^www./,"").toLowerCase(),
            seenAt=Number(memory[type+"|"+host]||0);
            if(seenAt&&Date.now()-seenAt<18e5)return!0
          }
          const mutes=WO.toastMutes;
          if(mutes&&Object.prototype.hasOwnProperty.call(mutes,type)){
            const until=Number(mutes[type]);
            if(until===0||until>Date.now())return!0
          }
          if("behavioral_risk"===type&&detail&&detail.xssObserved)return!0;
          if(!QUIET_GOOGLE_TOAST_TYPES.has(type))return!1;
          const page=quietToastHost(location.hostname);
          const googleCountry=h=>"function"==typeof wardenOneBrandCountrySite&&wardenOneBrandCountrySite(h,
          "google");
          if(!QUIET_GOOGLE_PAGE_RE.test(page)&&!googleCountry(page))return!1;
          const hosts=[detail&&detail.matched,
          detail&&detail.domain,
          detail&&detail.host].map(quietToastHost).filter(Boolean);
          return hosts.some(h=>QUIET_GOOGLE_SERVICE_RE.test(h)||googleCountry(h))
        }
        catch(_){
          return!1
        }

      };
      const resetToastMemory=()=>{
        try{toastSeen.clear()}catch(_){}
        recentKey="",
        lastToastAt=0,
        toastGeneration++
      };
      try{
        woOn(window,"popstate",resetToastMemory),
        woOn(window,"hashchange",resetToastMemory),
        woOn(window,"pageshow",resetToastMemory)
      }
      catch(_){

      }
      const ownCard=type=>/^(?:warned|blocked)_ready_ticked$/.test(type)&&"undefined"!=typeof readyTicked?readyTicked:null;
      const showToast=(type,
      detail)=>{
        /* Manual checks are requested replies, so bypass notification mutes and unsolicited-toast deduplication. */
        const asked="detected_manual_check"===type;
        if(!asked&&(!WO.enabled||!WO.showToasts||shouldQuietToast(type,
        detail)))return;
        const info=TOAST_INFO[type];
        if(!info)return;
        if(!asked){
          const preference=notificationPreference(type);
          if("off"===preference.mode||"history"===preference.mode)return
        }
        const now=Date.now(),
        matched=detail&&detail.matched||"";
        /* What the card will actually SAY has to be decided before we can ask whether we have
        already said it. */
        const own=ownCard(type),
        detailWhy=own&&own.why(type)||(detail&&detail.why?String(detail.why):info.why),
        severity=detail&&detail.severity?String(detail.severity):info.severity||(/^blocked_/.test(type)?"Blocked":/^warned_/.test(type)?"Warning":"Notice"),
        action=detail&&detail.action?String(detail.action):info.action||(/^blocked_/.test(type)?"WardenOne stopped it. No action is needed unless you expected this.":/^warned_/.test(type)?"Check the address and only continue if you trust this site.":"Review this page before sharing sensitive information.");
        /* Deduplicate toasts by wording, not matched host. Different targets can produce identical advice.
           Keep every occurrence in Activity Center. */
        const key=type+"|"+detailWhy+"|"+severity+"|"+action;
        /* Asking the same question twice is a reasonable thing to do, and the
        answer is not less true the second time. */
        if(!asked&&toastSeen.has(key))return;
        /* Action blocks can recur after 30 seconds; passive warnings stay once per page. */
        toastSeen.add(key);
        /* A link the reader pressed may be pressed again at once, so its card can come back sooner. */
        if(ACTIVE_BLOCK_TOAST_TYPES.has(type))setTimeout(()=>toastSeen.delete(key),openAnywayTarget(type,detail)&&("click"===detail.kind||"link"===detail.how)?6e3:3e4);
        const immediate=asked||OWNED_TOAST_TYPES.has(type)||ACTIVE_BLOCK_TOAST_TYPES.has(type)||
        ["dangerous_site","dangerous_link","password_exposure","clickfix_clipboard","suspicious_download","protection_failure"].includes(notificationRuleId(type)),
        gap=immediate?0:lastToastAt?Math.max(0,Math.min(450,lastToastAt+150-now)):0,
        generation=toastGeneration;
        if(!immediate)lastToastAt=now+gap;
        recentKey=key;
        if(gap>0)return void setTimeout(()=>{
          if(generation===toastGeneration)renderToast(type,detail,info,detailWhy,severity,action,matched)
        },gap);
        renderToast(type,detail,info,detailWhy,severity,action,matched)
      },
      /* Ask the bridge for its own copy only when the page removes or hides a security notice. */
      guardToast=(card,wrap,type,isClosing)=>{
        let done=!1,
        misses=0;
        const check=()=>{
          if(done)return;
          if(isClosing()||!WO.enabled||!WO.showToasts){
            done=!0;
            watcher.disconnect();
            return
          }
          if(card.isConnected){
            if(document.hidden||__woBridge.warningVisible(card))return void(misses=0);
            /* A slow page can still be sliding the card in, so one bad look is not enough. */
            if(++misses<2)return void look(900)
          }
          done=!0;
          watcher.disconnect();
          __woEmit({type:"warning_toast",detail:{id:type}})
        },
        /* Judge only a painted page: the slide in needs a frame, and an unpainted tab shows nobody anything. */
        look=ms=>setTimeout(()=>requestAnimationFrame(check),ms),
        watcher=__woObserver(()=>{card.isConnected?look(900):check()});
        for(const node of[card,wrap])watcher.observe(node,{childList:node===wrap,attributes:!0,attributeFilter:["style","class","hidden"]});
        wrap.parentNode&&watcher.observe(wrap.parentNode,{childList:!0});
        woOn(document,"visibilitychange",()=>look(800),{once:!0});
        [800,2500,6000].forEach(look)
      },
      renderToast=(type,detail,info,detailWhy,severity,action,matched)=>{
        if("detected_manual_check"!==type){
          const mode=notificationPreference(type).mode,
          mute=WO.toastMutes&&Object.prototype.hasOwnProperty.call(WO.toastMutes,type)?Number(WO.toastMutes[type]):null;
          if(!WO.enabled||!WO.showToasts||mode==="off"||mode==="history"||mute!==null&&(mute===0||mute>Date.now()))return
        }
        const wrap=ensureHost();
        if(!wrap)return;
        try{
          __woBackgroundRequest(__woSignedRequest({kind:"toast-shown",type:type}))
        }
        catch(_){}
        const preference=notificationPreference(type),
        card=document.createElement("div");
        S(card,
        'all:initial!important;box-sizing:border-box!important;display:flex!important;gap:11px!important;align-items:flex-start!important;background:#faf2fe!important;border:1px solid #cfa9e2!important;border-radius:14px!important;padding:13px 15px!important;box-shadow:0 8px 28px rgba(120,55,160,.26)!important;color:#3d2a52!important;font-family:"Nunito",-apple-system,"Segoe UI",system-ui,sans-serif!important;opacity:0!important;transform:translateX(120%)!important;transition:transform .34s cubic-bezier(.34,1.56,.64,1),opacity .25s!important;');
        const body=oDiv(card,
        "flex:1!important;min-width:0!important;");
        oDiv(body,
        'font-size:13.5px!important;font-weight:700!important;color:#3d2a52!important;margin-bottom:2px!important;font-family:"Quicksand","Nunito",system-ui,sans-serif!important;',
        info.title),
        oDiv(body,
        "font-size:12px!important;color:#7a5f93!important;line-height:1.45!important;",
        detailWhy),
        ownCard(type)||"warned_free_trial"===type||oTextDiv(body,
        "font-size:11px!important;color:#5f456f!important;line-height:1.35!important;margin-top:5px!important;font-weight:700!important;",
        "Severity: "+severity),
        oDiv(body,
        "font-size:11px!important;color:#7a5f93!important;line-height:1.35!important;margin-top:2px!important;",
        action),
        matched&&oTextDiv(body,
        "font-family:ui-monospace,monospace!important;font-size:11px!important;color:#7a5f93!important;margin-top:6px!important;word-break:break-all!important;background:#ede1f8!important;border-radius:7px!important;padding:5px 8px!important;",
        String(matched).slice(0,
        80));
        const openTarget=openAnywayTarget(type,detail),
        ownButtons=ownCard(type)?ownCard(type).buttons(type):"warned_free_trial"===type&&detail&&!0===detail.save?[["Save and remind me","save"],["No thanks","no"]].map(([label,answer])=>[label,()=>new Promise(said=>__woBackgroundRequest(__woSignedRequest({kind:"free-trial",answer:answer}),res=>said(res&&res.said||"That didn't save. You can add it from WardenOne's popup.")))]):[];
        if(ownButtons.length)try{
          const shownAt=Date.now(),
          row=oDiv(body,"display:flex!important;flex-wrap:wrap!important;gap:7px!important;margin-top:9px!important;"),
          face="all:initial!important;box-sizing:border-box!important;display:inline-block!important;cursor:pointer!important;padding:6px 12px!important;border-radius:9px!important;border:1px solid #cfa9e2!important;color:#5d3f78!important;font-family:\"Nunito\",system-ui,sans-serif!important;font-size:12px!important;font-weight:700!important;line-height:1.3!important;background:";
          for(const[label,press]of ownButtons){
            const button=document.createElement("button");
            button.type="button";
            button.textContent=label;
            S(button,face+"#fff8ff!important;");
            ["mouseenter","focus"].forEach(name=>button.addEventListener(name,()=>S(button,face+"#ede1f8!important;")));
            ["mouseleave","blur"].forEach(name=>button.addEventListener(name,()=>S(button,face+"#fff8ff!important;")));
            button.addEventListener("click",ev=>{
              if(!ev.isTrusted||Date.now()-shownAt<400)return;
              ev.preventDefault();
              ev.stopPropagation();
              Promise.resolve(press()).then(said=>{
                if("string"!=typeof said)return;
                row.textContent="";
                oTextDiv(row,"font-size:12px!important;font-weight:700!important;color:#3d2a52!important;",said);
                setTimeout(()=>{try{dismiss()}catch(_){}},4e3)
              }).catch(()=>{})
            },!0);
            row.appendChild(button)
          }
        }
        catch(_){

        }
        if(openTarget)try{
          const shownAt=Date.now(),
          openFace="all:initial!important;box-sizing:border-box!important;display:inline-block!important;cursor:pointer!important;margin-top:9px!important;padding:6px 12px!important;border-radius:9px!important;border:1px solid #cfa9e2!important;color:#5d3f78!important;font-family:\"Nunito\",system-ui,sans-serif!important;font-size:12px!important;font-weight:700!important;line-height:1.3!important;background:",
          open=document.createElement("button");
          open.type="button",
          open.textContent="Open anyway",
          S(open,openFace+"#fff8ff!important;"),
          ["mouseenter","focus"].forEach(name=>open.addEventListener(name,()=>{try{S(open,openFace+"#ede1f8!important;")}catch(_){}})),
          ["mouseleave","blur"].forEach(name=>open.addEventListener(name,()=>{try{S(open,openFace+"#fff8ff!important;")}catch(_){}})),
          open.addEventListener("click",
          ev=>{
            /* The short wait stops a card that appears under a moving click from being pressed by it. */
            if(!ev.isTrusted||Date.now()-shownAt<400)return;
            try{
              ev.preventDefault(),
              ev.stopPropagation(),
              "app"===openTarget?log("allowed_app_link",{action:"open"}):__woBackgroundRequest(__woSignedRequest({kind:"open-anyway",url:openTarget})),
              dismiss()
            }
            catch(_){

            }
          },
          !0),
          body.appendChild(open)
        }
        catch(_){

        }
        /* Mute durations start at one hour because recent-notice suppression already lasts thirty minutes.
           "Always" describes the hide duration; the worker scopes it to this site, and it stays reversible in the popup. */

        try{
          const muteRow=oDiv(body,
          "display:flex!important;flex-wrap:nowrap!important;gap:1px!important;align-items:center!important;margin-top:9px!important;padding-top:7px!important;border-top:1px solid rgba(157,84,201,.16)!important;");
          oTextDiv(muteRow,
          "font-size:10px!important;color:#a08db3!important;flex:0 1 auto!important;white-space:nowrap!important;overflow:hidden!important;margin-right:4px!important;",
          "Hide here:");
          /* One base, two endings. Written out rather than composed so that what
             the button looks like is readable in one line each. */
          const muteFace="all:initial!important;box-sizing:border-box!important;flex:0 0 auto!important;cursor:pointer!important;font-family:inherit!important;font-size:10.5px!important;font-weight:600!important;line-height:15px!important;white-space:nowrap!important;padding:2px 6px!important;border-radius:7px!important;",
          muteRest=muteFace+"color:#8f77a6!important;background:transparent!important;border:1px solid transparent!important;",
          muteHover=muteFace+"color:#5d3f78!important;background:#f2e9f9!important;border:1px solid #e0cff0!important;";
          [["1h",60],["2h",120],["Today",480],["Always",0]].forEach(([label,minutes])=>{
            const b=document.createElement("button");
            S(b,muteRest),
            b.type="button",
            b.textContent=label,
            b.addEventListener("mouseenter",()=>{try{S(b,muteHover)}catch(_){}}),
            b.addEventListener("focus",()=>{try{S(b,muteHover)}catch(_){}}),
            b.addEventListener("mouseleave",()=>{try{S(b,muteRest)}catch(_){}}),
            b.addEventListener("blur",()=>{try{S(b,muteRest)}catch(_){}}),
            b.addEventListener("click",
            ev=>{
              if(!ev.isTrusted)return;
              try{
                ev.preventDefault(),
                ev.stopPropagation(),
                __woBackgroundRequest(__woSignedRequest({kind:"mute-toast",type:type,minutes:minutes})),
                muteRow.textContent="",
                oTextDiv(muteRow,"font-size:10.5px!important;color:#6b4f85!important;",0===minutes?"Hidden on this site from now on. Undo it in WardenOne.":"Hidden on this site for "+label+". Undo it in WardenOne."),
                setTimeout(()=>{try{dismiss()}catch(_){}},1400)
              }
              catch(_){

              }

            },
            !0),
            muteRow.appendChild(b)
          })
        }
        catch(_){

        }
        /* Scale dwell with reading length and pause it on pointer hover or keyboard focus. */
        const readingWords=text=>String(text||"").trim().split(/\s+/).reduce((total,
        token)=>token?total+Math.max(1,
        Math.ceil(token.length/10)):total,
        0),
        /* Reading time tapers after 37 words. The 7-second band discount intentionally
           lets some longer cards finish sooner; tests pin that single inversion.
           Frequent or high-severity cards use an explicit dwell instead. */
        cardWords=readingWords(info.title)+readingWords(detailWhy)+readingWords("Severity: "+severity)+readingWords(action)+readingWords(matched),
        readMs=-2400+357*Math.min(cardWords,
        37)+206*Math.max(0,
        cardWords-37),
        dwellMs=Math.min(3e4,
        Math.max(3300,
        "number"==typeof info.dwell?info.dwell:readMs<7e3?readMs:readMs-(readMs<8e3?1e3:500))),
        /* This one asks a question, so it waits longer for the answer. */
        configuredDuration=Number(preference.duration)*("warned_free_trial"===type?2:1),
        persistent="persistent"===preference.mode||"persistent"===preference.duration,
        activeDwellMs=persistent?0:configuredDuration||dwellMs,
        progress=oDiv(card,
        "position:absolute!important;left:0!important;right:0!important;bottom:0!important;height:3px!important;background:linear-gradient(90deg,#c48ae6,#9d54c9)!important;border-radius:0 0 14px 14px!important;transform-origin:left center!important;pointer-events:none!important;opacity:.85!important;");
        persistent&&(progress.style.setProperty("display","none","important"),card.setAttribute("data-wardenone-persistent","true"));
        let remainingMs=activeDwellMs,
        closing=!1,
        countingFrom=0,
        dwellTimer=0,
        progressTick=0;
        /* The countdown steps a few times a second instead of animating. Any running animation keeps the tab
           drawing 60 frames a second for the whole dwell: the old !important transition could not even run on
           the compositor and repainted the page every frame (Guardian: 466 main frames in 7 s instead of 64,
           5.5 s of CPU per load against 1.2 s), and a composited one still cost about 1.3 s. A 3px bar reads
           the same in steps. tools/test-toast-progress-frames.js holds this. */
        const PROGRESS_STEP_MS=250,
        stopProgress=()=>{
          progressTick&&clearInterval(progressTick),
          progressTick=0
        },
        paintProgress=(fromScale,
        ms)=>{
          if(persistent)return;
          try{
            stopProgress(),
            progress.style.removeProperty("transition"),
            progress.style.transform="scaleX("+fromScale+")";
            if(!(ms>0))return;
            const startedAt=Date.now();
            progressTick=__woInterval(()=>{
              const left=Math.max(0,
              1-(Date.now()-startedAt)/ms);
              try{
                progress.style.transform="scaleX("+(fromScale*left).toFixed(3)+")"
              }
              catch(_){

              }
              left>0||stopProgress()
            },
            PROGRESS_STEP_MS)
          }
          catch(_){

          }

        },
        dismiss=event=>{
          if(event&&!1===event.isTrusted)return;
          closing=!0,
          stopProgress(),
          dwellTimer&&clearTimeout(dwellTimer),
          dwellTimer=0,
          document.removeEventListener("visibilitychange",
          onVisibility),
          card.style.setProperty("opacity",
          "0",
          "important"),
          card.style.setProperty("transform",
          "translateX(120%)",
          "important"),
          setTimeout(()=>card.remove(),
          350)
        },
        holdDwell=()=>{
          if(persistent)return;
          dwellTimer&&(clearTimeout(dwellTimer),
          dwellTimer=0,
          remainingMs=Math.max(1500,
          remainingMs-(Date.now()-countingFrom)),
          paintProgress(remainingMs/activeDwellMs,
          0))
        },
        resumeDwell=()=>{
          if(persistent)return;
          dwellTimer||document.hidden||(countingFrom=Date.now(),
          dwellTimer=setTimeout(dismiss,
          remainingMs),
          paintProgress(remainingMs/activeDwellMs,
          remainingMs))
        },
        onVisibility=()=>{
          document.hidden?holdDwell():resumeDwell()
        };
        card.style.setProperty("position",
        "relative",
        "important"),
        woOn(card,
        "mouseenter",
        holdDwell),
        woOn(card,
        "mouseleave",
        resumeDwell),
        woOn(card,
        "focusin",
        holdDwell),
        woOn(card,
        "focusout",
        resumeDwell),
        woOn(document,
        "visibilitychange",
        onVisibility);
        for(oBtn(card,
        "flex:none!important;width:26px!important;height:26px!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(61,42,82,.06)!important;color:#5f456f!important;border-radius:999px!important;font-size:15px!important;font-weight:800!important;line-height:1!important;padding:0!important;margin:-5px -6px 0 2px!important;",
        "x",
        dismiss),
        wrap.appendChild(card),
        requestAnimationFrame(()=>{
          card.style.setProperty("opacity",
          "1",
          "important"),
          card.style.setProperty("transform",
          "translateX(0)",
          "important"),
          resumeDwell()
        });
        OWNED_TOAST_TYPES.has(type)&&guardToast(card,wrap,type,()=>closing),
        wrap.children.length>6;
        ){
          const removable=Array.from(wrap.children).find(item=>"true"!==item.getAttribute("data-wardenone-persistent"));
          wrap.removeChild(removable||wrap.firstChild)
        }
      };
      woOn(document,"wo-event",
      e=>{
        const d=e&&e.detail||{

        };
        if(!(/^blocked_|^detected_|^warned_/.test(d.type||"")||"behavioral_risk"===d.type)||!__woEventTrusted(d,e))return;
        /* quiet events reach Activity without a card. silent suppresses the redirect interstitial but retains the card. */
        d.detail&&!0===d.detail.quiet||(/^blocked_|^detected_|^warned_/.test(d.type||"")||"behavioral_risk"===d.type)&&showToast(d.type,
        d.detail)
      }),
      woOn(document,"wo-config-change",
      ()=>{
        if(!WO.enabled||!WO.showToasts)try{
          toastGeneration++;
          toastHostEl&&toastHostEl.remove(),
          toastHostEl=null
        }
        catch(_){

        }
        else try{
          toastHostEl&&S(toastHostEl,"all:initial!important;position:fixed!important;"+notificationPositionStyle()+"z-index:2147483647!important;display:flex!important;flex-direction:column!important;gap:10px!important;max-width:340px!important;font-family:system-ui,-apple-system,sans-serif!important;margin:0!important;padding:0!important;")
        }
        catch(_){

        }

      });
      __woToastReady=!0;
      for(const pending of __woToastPending.splice(0)){
        if(!pending.detail||!0!==pending.detail.quiet)showToast(pending.type,pending.detail)
      }
    }
    {
      const counts=Object.create(null);
      let total=0,
      activityTotal=null,
      activityPageBase=0,
      activityComplete=!1,
      badgeMenuOpen=!1,
      badgeHost=null,
      badgeButton=null,
      badgePanel=null,
      badgeReattachments=0,
      /* How far the badge currently sits above its home corner (px), see updateBadgeYield. */
      badgeLift=0,
      fadeT=null,
      badgeScrollbarWidth=null,
      /* Keep the badge's initial announcement brief before it settles to a hint. */
      BADGE_FADE_MS=1110,
      badgeEventsBound=!1,
      renderBadge=()=>{

      },
      pulseBadge=()=>{

      },
      brightenBadge=()=>{

      },
      settleBadge=()=>{

      };
      const closeBadgeMenu=()=>{
        if(!badgeMenuOpen)return;
        badgeMenuOpen=!1,
        __woBackgroundRequest(__woSignedRequest({kind:"badge-rule-menu-close"}),()=>{},1000)
      },
      removeBadge=()=>{
        closeBadgeMenu();
        try{
          clearTimeout(fadeT),
          fadeT=null;
          const existing=badgeHost||document.getElementById("rg-badge-host");
          existing&&existing.remove()
        }
        catch(_){

        }
        badgeHost=null,
        badgeYieldState.liftApplied=!1,
        badgeButton=null,
        badgePanel=null,
        renderBadge=()=>{

        },
        pulseBadge=()=>{

        },
        brightenBadge=()=>{

        }

      },
      /* A fixed badge blur can force video out of its GPU overlay path and cost
         frames even with an idle main thread. Keep the resting badge unblurred;
         its hidden panel may retain blur when opened. */
      buildBadgeShadow=root=>{
        /* The tick becomes "!" through CSS when the badge reports damage. */
        const badgeMark=()=>{
          const make=(tag,attrs)=>{
            const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
            for(const key in attrs)node.setAttribute(key,attrs[key]);
            return node
          },
          line={fill:"none",stroke:"#fff","stroke-linecap":"round","stroke-linejoin":"round"},
          svg=make("svg",{class:"mark",viewBox:"0 0 24 26","aria-hidden":"true"});
          svg.appendChild(make("path",{d:"M12 1.5 22 5v7.5c0 6-4.2 10-10 12-5.8-2-10-6-10-12V5z",fill:"currentColor"}));
          svg.appendChild(make("path",Object.assign({class:"tick",d:"M7.5 13l3.2 3.2 6-6.4","stroke-width":"2.8"},line)));
          svg.appendChild(make("path",Object.assign({class:"bang",d:"M12 7.5v6.5M12 18v.1","stroke-width":"3"},line)));
          return svg
        };
        if(!root)return;
        clearNode(root);
        const css=':host{all:initial}@keyframes rg-pop{0%{transform:scale(1)}30%{transform:scale(1.14)}60%{transform:scale(.97)}100%{transform:scale(1)}}@keyframes rg-ring{0%{box-shadow:0 4px 16px rgba(157,84,201,.22),0 0 0 0 rgba(216,104,162,.45)}70%{box-shadow:0 4px 16px rgba(157,84,201,.22),0 0 0 12px rgba(216,104,162,0)}100%{box-shadow:0 4px 16px rgba(157,84,201,.22),0 0 0 0 rgba(216,104,162,0)}}:host-context(:fullscreen) .b,:host-context(:fullscreen) .panel{visibility:hidden;pointer-events:none}.b.inert{pointer-events:none}.b.away{visibility:hidden;opacity:0;pointer-events:none}.b.away+.panel{display:none}.b{position:fixed;bottom:calc(16px + var(--rg-lift,0px));right:calc(16px + var(--rg-gutter,0px));pointer-events:auto;z-index:2147483646;font:600 12px/1.3 "Quicksand","Nunito",ui-sans-serif,system-ui,sans-serif;background:rgba(250,245,254,.62);border:1px solid rgba(176,106,212,.16);color:#8b73a4;border-radius:999px;padding:7px 13px 7px 11px;cursor:pointer;user-select:none;box-shadow:0 4px 18px rgba(130,70,170,.12);transition:opacity .6s ease,transform .15s;display:flex;align-items:center;gap:7px;opacity:.28}.b:hover{opacity:1;background:rgba(250,245,254,.82);transform:translateY(-1px);box-shadow:0 6px 22px rgba(130,70,170,.24)}.b.show{opacity:.92;background:rgba(250,245,254,.7)}.b.hot{opacity:1;color:#8b3fb0;background:rgba(245,228,251,.78)}.b.pop{animation:rg-pop .45s cubic-bezier(.34,1.56,.64,1),rg-ring .6s ease-out}.b.damaged{opacity:1;color:#a8502f;background:rgba(251,233,224,.85)}.mark{display:block;width:13px;height:14px;flex:none;color:#8b3fb0}.b.damaged .mark{color:#b5562f}.mark .bang,.b.damaged .mark .tick{display:none}.b.damaged .mark .bang{display:inline}.panel{position:fixed;bottom:calc(52px + var(--rg-lift,0px));right:calc(16px + var(--rg-gutter,0px));pointer-events:auto;z-index:2147483646;display:none;background:rgba(250,242,254,.97);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#5a4670;border-radius:16px;padding:14px 16px;min-width:230px;font:12.5px/1.5 "Nunito",ui-sans-serif,sans-serif;box-shadow:0 12px 34px rgba(120,55,160,.24)}.panel.open{display:block}.panel h3{margin:0 0 10px;font:700 13px "Quicksand","Nunito",sans-serif;color:#3d2a52;display:flex;align-items:center;gap:7px}.panel .r{display:flex;justify-content:space-between;gap:16px;padding:3px 0;color:#7a5f93}.panel .r b{color:#8b3fb0;font-weight:700}.empty{color:#a98fc0}.panel .warn{color:#a8502f;font-weight:600;margin-top:8px;line-height:1.4}';
        /* Constructed sheets keep shadow UI styled when page CSP rejects inline style elements. */
        const darkCss='.b.dark{color:#dcc9e5;background:rgba(37,22,47,.72);border-color:#51325f;box-shadow:0 8px 28px rgba(0,0,0,.3)}.b.dark:hover,.b.dark.show{background:rgba(48,32,58,.9)}.b.dark.hot{color:#e1b0f3;background:#352040}.b.dark.damaged{color:#ffd08a;background:#3b2b1b}.b.dark .mark{color:#b06fd6}.b.dark.damaged .mark{color:#c8743a}.b.dark+.panel{background:#25162f;color:#dcc9e5}.b.dark+.panel h3{color:#fbf6fe}.b.dark+.panel .r,.b.dark+.panel .rule-id{color:#dcc9e5}.b.dark+.panel .r b{color:#e1b0f3}.b.dark+.panel .warn{color:#ffd08a}';
        const sheet=new CSSStyleSheet();
        sheet.replaceSync(css+".panel{max-width:min(420px,calc(100vw - 32px));max-height:60vh;overflow:auto}.panel .rule-name{min-width:0;flex:1}.panel .rule-id{display:block;font:11px/1.4 ui-monospace,monospace;overflow-wrap:anywhere;color:#72568e;margin-top:3px}"+darkCss+".b.pending-theme .mark{color:#a980bb}.b.pending-theme,.b.pending-theme:hover,.b.pending-theme.show{background:rgba(100,70,115,.14);border-color:rgba(169,128,187,.45);color:#a980bb;box-shadow:none}"),
        root.adoptedStyleSheets=[sheet];
        const badge=document.createElement("div"),
        mark=badgeMark(),
        label=document.createElement("span"),
        panel=document.createElement("div"),
        title=document.createElement("h3"),
        list=document.createElement("div");
        badge.className="b show"+(__woBadgeThemeDark?" dark":"")+(__woBadgeThemeReady?"":" pending-theme"),
        badge.id="rg-b",
        label.id="rg-n",
        label.textContent="Guard active",
        badge.appendChild(mark),
        badge.appendChild(label),
        panel.className="panel",
        panel.id="rg-p",
        title.textContent="WardenOne",
        list.id="rg-list",
        list.className="empty",
        list.textContent="Open WardenOne to see page and network activity.",
        panel.appendChild(title),
        panel.appendChild(list),
        root.appendChild(badge),
        root.appendChild(panel)
      },
      /* Compensate for the classic scrollbar gutter on pages without one so the badge’s window-edge gap
         stays consistent. Overlay scrollbars have a zero reference width. */
      measureScrollbarWidth=()=>{
        if(null!==badgeScrollbarWidth)return badgeScrollbarWidth;
        badgeScrollbarWidth=0;
        try{
          const direct=Math.max(0,(window.innerWidth||0)-((document.documentElement&&document.documentElement.clientWidth)||0));
          if(direct>0&&direct<=40){badgeScrollbarWidth=direct;return badgeScrollbarWidth}
          const parent=document.body||document.documentElement;
          if(parent){
            const probe=document.createElement("div");
            probe.style.cssText="all:initial!important;position:absolute!important;top:-9999px!important;left:-9999px!important;width:100px!important;height:100px!important;overflow:scroll!important;visibility:hidden!important;pointer-events:none!important;",
            parent.appendChild(probe),
            badgeScrollbarWidth=Math.max(0,
            Math.min(40,
            probe.offsetWidth-probe.clientWidth)),
            probe.remove()
          }
        }
        catch(_){
          badgeScrollbarWidth=0
        }
        return badgeScrollbarWidth
      },
      /* Animate only composited properties to avoid repainting over player controls.
         When a page control sits underneath the badge, it stops taking pointer input
         but stays visible. Player shells count as controls. */
      badgeYieldState={at:0,sig:"",route:"",profile:!1,liftApplied:!1},
      /* How long a hover-driven answer stays good while the viewport is unchanged. */
      BADGE_YIELD_CACHE_MS=4000,
      /* X stacks Grok and Chat in this corner, over a sticky rail whose every row is a link, so the
         ordinary hit test reports each position occupied and the badge walks up the page. On X alone,
         sit directly above that column instead: the rail behind it is what X's own buttons cover too. */
      BADGE_X_HOST_RE=/(^|\.)(x|twitter)\.com$/i,
      badgeXHost=BADGE_X_HOST_RE.test(String(location.hostname||"")),
      badgeXFloatingTop=home=>{
        try{
          if(!home)return 0;
          let top=0;
          const nodes=document.querySelectorAll('button,[role="button"],a[href]');
          /* A long timeline puts hundreds of buttons ahead of this column in the document, so count from the end. */
          for(let i=nodes.length-1,left=4000;i>=0&&left>0;i--,left--){
            const el=nodes[i],b=el.getBoundingClientRect();
            if(b.width<40||b.width>96||b.height<40||b.height>96)continue;
            if(b.right<home.left-16||b.left>home.right+96)continue;
            if(b.bottom<home.top-320||b.top>home.bottom)continue;
            if(!badgeAnchorOf(el))continue;
            if(!top||b.top<top)top=b.top
          }
          return top
        }
        catch(_){
          return 0
        }

      },
      /* Bound badge movement so it yields input rather than floating into the middle of the page. */
      BADGE_LIFT_MAX_RATIO=.45,
      /* The ratio is the player's bound. Ordinary anchored controls get this tighter one: clearing a
         toolbar takes well under it, and anything further leaves the corner altogether. */
      BADGE_CONTROL_LIFT_MAX_PX=200,
      BADGE_LIFT_GAP=8,
      /* Use Twitch's stable chat classes and allow for the logged-out sign-up bar below the chat. */
      BADGE_TWITCH_CHAT_SELECTOR='[class~="chat-shell"],[class~="stream-chat"],[class~="video-chat"],[data-test-selector="chat-room-component-layout"]',
      BADGE_TWITCH_CHAT_REACH=120,
      badgeTwitchHost=/(^|\.)twitch\.tv$/i.test(location.hostname||""),
      badgeYouTubeHost=/(^|\.)youtube\.com$/i.test(location.hostname||""),
      /* A thumbnail's hover preview is a short lived player that follows the pointer, so the badge ignores it. */
      badgeHoverPreview=el=>!!(badgeYouTubeHost&&el&&el.closest&&el.closest('ytd-video-preview,#video-preview,#inline-preview-player')),
      /* Measure the badge's home corner, not its lifted position, to avoid oscillation. visibility preserves its layout box
         while hidden. */
      badgeHomeRect=()=>{
        try{
          if(!badgeButton)return null;
          const r=badgeButton.getBoundingClientRect();
          if(!r||r.width<=0||r.height<=0)return null;
          return{
            left:r.left,
            right:r.right,
            width:r.width,
            height:r.height,
            top:r.top+badgeLift,
            bottom:r.bottom+badgeLift
          }
        }
        catch(_){
          return null
        }

      },
      badgeShiftRect=(r,up)=>({
        left:r.left,
        right:r.right,
        width:r.width,
        height:r.height,
        top:r.top-up,
        bottom:r.bottom-up
      }),
      /* Controls in a non-scrolling app shell stay anchored even when their internal panes scroll. */
      badgeDocumentPinned=()=>{
        try{
          const se=document.scrollingElement||document.documentElement,
          h=window.innerHeight||0;
          if(!se||se.scrollHeight<=h+1)return!0;
          const hidden=v=>"hidden"===v||"clip"===v;
          return hidden(getComputedStyle(document.documentElement).overflowY)||!!document.body&&hidden(getComputedStyle(document.body).overflowY)
        }
        catch(_){
          return!1
        }

      },
      /* Return the rect anchoring this control, or null for ordinary scrolling content.
         Stop at intervening scrollers: a fixed app shell does not make every descendant stationary. */
      badgeAnchorOf=el=>{
        try{
          const fsEl=document.fullscreenElement||document.webkitFullscreenElement||null;
          for(let node=el,depth=0;
          node&&1===node.nodeType&&depth<48;
          node=node.parentElement,
          depth++){
            if(node===document.body||node===document.documentElement)return badgeDocumentPinned()?{
              top:0,
              left:0,
              right:window.innerWidth||0,
              bottom:window.innerHeight||0,
              width:window.innerWidth||0,
              height:window.innerHeight||0
            }:null;
            if(fsEl&&node===fsEl)return node.getBoundingClientRect();
            const cs=getComputedStyle(node),
            pos=cs.position;
            if("fixed"===pos||"sticky"===pos)return node.getBoundingClientRect();
            const ov=cs.overflowY;
            if(("auto"===ov||"scroll"===ov||"overlay"===ov)&&node.scrollHeight>node.clientHeight+1)return null
          }

        }
        catch(_){

        }
        return null
      },
      /* Skip the badge's shadow host and return obstruction bounds for repositioning. */
      badgeProbe=rect=>{
        const out={
          kind:"",
          control:null,
          anchor:null
        };
        try{
          if(!rect||!badgeHost||!document.elementsFromPoint)return out;
          const controls='button,a[href],input,select,textarea,summary,iframe,[role="button"],[role="link"],[role="slider"],[role="menuitem"],[onclick],[tabindex]:not([tabindex="-1"])',
          probes=[[rect.left+rect.width/2,
          rect.top+rect.height/2],
          [rect.left+1,
          rect.top+1],
          [rect.right-1,
          rect.bottom-1],
          /* A round button narrower than half the badge fits between the points above. */
          [rect.left+rect.width/4,
          rect.top+rect.height/2],
          [rect.right-rect.width/4,
          rect.top+rect.height/2]];
          for(let i=0;i<probes.length;i++){
            const stack=document.elementsFromPoint(probes[i][0],
            probes[i][1])||[];
            for(let k=0;k<stack.length;k++){
              const el=stack[k];
              if(!el||el===badgeHost||badgeHost.contains&&badgeHost.contains(el))continue;
              if(el===document.documentElement||el===document.body)break;
              if(badgeHoverPreview(el))continue;
              if(el.closest){
                const player=el.closest(PLAYER_SHELL_SELECTOR);
                if(player)return{
                  kind:"player",
                  control:player.getBoundingClientRect(),
                  anchor:null
                };
                const control=out.kind?null:el.closest(controls);
                if(control){
                  const box=control.getBoundingClientRect(),
                  /* Ignore oversized focusable regions that the badge cannot clear.
                     Keep iframes eligible because their hidden controls may occupy this corner. */
                  region="iframe"!==String(control.localName||"").toLowerCase()&&box.height>(window.innerHeight||0)*BADGE_LIFT_MAX_RATIO,
                  anchor=region?null:badgeAnchorOf(control);
                  anchor&&(out.kind="control",
                  out.control=box,
                  out.anchor=anchor)
                }

              }
              break
            }
          }
          return out
        }
        catch(_){
          return out
        }

      },
      badgeCoversPageControl=()=>badgeProbe(badgeHomeRect()).kind,
      /* Leave an approach margin beside anchored volume sliders, even without overlap.
         Ordinary form sliders do not need this player-control clearance. */
      badgeNearMediaControl=rect=>{
        try{
          const r=rect||badgeHomeRect();
          if(!r)return!1;
          /* Use a larger vertical margin to clear full player bars; their controls can sit anywhere within the bar's
             height. */
          const padX=32,
          padY=72,
          top=r.top-padY,
          bottom=r.bottom+padY,
          left=r.left-padX,
          right=r.right+padX,
          nodes=document.querySelectorAll('input[type="range"],[role="slider"],'+PLAYER_SHELL_SELECTOR);
          for(let i=0;i<nodes.length&&i<40;i++){
            if(badgeHoverPreview(nodes[i]))continue;
            const b=nodes[i].getBoundingClientRect();
            if(!b||b.width<=0||b.height<=0)continue;
            if(!(b.left<right&&b.right>left&&b.top<bottom&&b.bottom>top))continue;
            const shell=!!(nodes[i].matches&&nodes[i].matches(PLAYER_SHELL_SELECTOR));
            if(shell||badgeAnchorOf(nodes[i]))return{player:shell,box:b}
          }
          return!1
        }
        catch(_){
          return!1
        }

      },
      badgeInFullscreen=()=>{
        try{
          return!!(document.fullscreenElement||document.webkitFullscreenElement)
        }
        catch(_){
          return!1
        }

      },
      /* A user popout can open over a server without changing the route. Its
      View Full Profile button identifies the popout from its visible UI, and a
      bounded ancestor must cover the badge's corner so an unrelated profile
      control elsewhere cannot bring the chip back over the member list. */
      badgeDiscordProfileOpen=()=>{
        try{
          if(!discordAppHost||!/^\/channels\/\d+(?:\/|$)/.test(location.pathname||""))return!1;
          const home=badgeHomeRect();
          if(!home)return!1;
          const x=home.left+home.width/2,
          y=home.top+home.height/2,
          buttons=document.querySelectorAll('button,[role="button"]');
          for(let i=buttons.length-1;i>=0;i--){
            const button=buttons[i];
            if(!/^View Full Profile$/i.test(String(button.textContent||button.getAttribute&&button.getAttribute("aria-label")||"").trim()))continue;
            for(let node=button.parentElement,depth=0;node&&depth<8;node=node.parentElement,depth++){
              const box=node.getBoundingClientRect();
              if(box.width>0&&box.width<=500&&box.height>0&&box.height<=(window.innerHeight||0)&&box.left<=x&&box.right>=x&&box.top<=y&&box.bottom>=y)return!0
            }
          }
        }
        catch(_){

        }
        return!1

      },
      /* Discord server channels keep a member list at the badge's home corner.
      That list scrolls inside the app, so the generic control-yield rule leaves
      the chip over member rows. DMs use @me; a profile popout at this corner
      also keeps the chip. Protection and the toolbar badge run either way. */
      badgeOnDiscordServer=profileOpen=>{
        try{
          return!profileOpen&&discordAppHost&&/^\/channels\/\d+(?:\/|$)/.test(location.pathname||"")
        }
        catch(_){
          return!1
        }

      },
      /* Hide the chip over Twitch chat rather than moving it over messages. Protection and the toolbar badge remain active. */
      badgeOnTwitchChat=home=>{
        try{
          if(!badgeTwitchHost||!home)return!1;
          const x=home.left+home.width/2,
          chats=document.querySelectorAll(BADGE_TWITCH_CHAT_SELECTOR);
          for(let i=0;i<chats.length&&i<8;i++){
            const box=chats[i].getBoundingClientRect();
            if(box&&box.width>0&&box.height>0&&box.left<=x&&box.right>=x&&box.top<home.bottom&&box.bottom>=home.top-BADGE_TWITCH_CHAT_REACH)return!0
          }
        }
        catch(_){

        }
        return!1
      },
      /* Throttle hit tests because they force layout; rerun on changes that can affect this corner. */
      updateBadgeYield=force=>{
        try{
          if(!badgeButton||!badgeHost)return;
          const now=Date.now();
          /* Cache hover checks by viewport and route/profile state to avoid repeated forced layout reads.
             Resize, fullscreen, playback and load-time checks still force recomputation for late controls. */
          const route=String(location.pathname||""),
          profile=badgeDiscordProfileOpen(),
          sig=(window.innerWidth||0)+"x"+(window.innerHeight||0)+"|"+route+"|"+profile;
          if(!force&&sig===badgeYieldState.sig&&now-badgeYieldState.at<BADGE_YIELD_CACHE_MS)return;
          badgeYieldState.at=now,
          badgeYieldState.sig=sig,
          badgeYieldState.route=route,
          badgeYieldState.profile=profile;
          /* All the reading first, then one write. Every measurement is of the badge's
          HOME corner, whatever it is doing right now. */
          const fixedHide=badgeInFullscreen()||badgeOnDiscordServer(profile),
          homeRect=fixedHide?null:badgeHomeRect(),
          hide=fixedHide||badgeOnTwitchChat(homeRect),
          home=hide?null:homeRect,
          under=hide||!home?null:badgeProbe(home),
          near=!hide&&home&&"player"!==under.kind?badgeNearMediaControl(home):!1;
          let away=!1,
          inert=!1,
          lift=0;
          if(hide||!home)away=inert=!0;
          else if(near&&!near.player)away=inert=!0;
          else if(under.kind||near){
            /* Try bounded positions above each anchored obstruction, including stacked controls.
               If none fits, keep the badge visible but stop taking pointer input.
               A player needs real clearance, so it keeps the full ratio. Ordinary page furniture does not:
               a column of floating buttons (X stacks them bottom right) made the badge climb past each one
               and park ~286px up, in the middle of the page beside the next button. Past the pixel bound
               the corner belongs to the site and the badge gets out of the way instead. */
            const player="player"===under.kind||near&&near.player,
            limit=player?(window.innerHeight||0)*BADGE_LIFT_MAX_RATIO:Math.min((window.innerHeight||0)*BADGE_LIFT_MAX_RATIO,BADGE_CONTROL_LIFT_MAX_PX),
            BADGE_CLIMB_MAX=12,
            ups=[],
            propose=t=>{
              if("number"!=typeof t||!isFinite(t))return;
              const up=Math.ceil(home.bottom-t+BADGE_LIFT_GAP);
              ups.length<BADGE_CLIMB_MAX&&ups.indexOf(up)<0&&ups.push(up)
            };
            /* Keep the current clear position during forced checks to avoid jumps under the pointer.
               Return home only when the home position itself is clear. */
            badgeLift>0&&ups.push(badgeLift),
            propose(under.control&&under.control.top-("player"===under.kind?72:0)),
            propose(under.anchor&&under.anchor.top),
            near&&propose(near.box.top-72),
            inert=!0;
            const xTop=badgeXHost?badgeXFloatingTop(home):0,
            xUp=xTop?Math.ceil(home.bottom-xTop+BADGE_LIFT_GAP):0;
            if(xUp>0&&xUp<=limit){lift=xUp,inert=!1}
            else for(let i=0;i<ups.length;i++){
              const up=ups[i];
              if(up<=0||up>limit)continue;
              const there=badgeShiftRect(home,
              up),
              blocking=there.top<0?null:badgeProbe(there);
              if(!blocking)continue;
              if(blocking.kind){
                blocking.control&&propose(blocking.control.top-("player"===blocking.kind?72:0));
                continue
              }
              const media=badgeNearMediaControl(there);
              if(media){media.player&&propose(media.box.top-72);continue}
              lift=up,
              inert=!1;
              break
            }
            /* Beside a player but not over it, with nowhere clearer to go: home blocks nothing, so stay usable. */
            inert&&!under.kind&&(inert=!1)
          }
          /* Hover never lowers a lifted badge beneath an arriving pointer. Forced resize, fullscreen or playback checks can
             return it home. */
          !force&&!away&&lift<badgeLift&&(lift=badgeLift);
          (!badgeYieldState.liftApplied||badgeLift!==lift)&&(badgeLift=lift,
          badgeYieldState.liftApplied=!0,
          badgeHost.style.setProperty("--rg-lift",
          lift+"px")),
          /* Native volume sliders keep their clearance; inline players move or yield input without hiding the badge. */
          badgeButton.classList.toggle("away",
          away),
          badgeButton.classList.toggle("inert",
          inert),
          /* Close the panel when its badge stops accepting input, since the badge can no longer dismiss it. */
          (away||inert)&&(closeBadgeMenu(),badgePanel&&badgePanel.classList.remove("open"))
        }
        catch(_){

        }

      },
      badgeRouteChanged=()=>{
        try{
          if(String(location.pathname||"")!==badgeYieldState.route||badgeDiscordProfileOpen()!==badgeYieldState.profile)updateBadgeYield(!0)
        }
        catch(_){

        }

      },
      alignBadge=()=>{
        try{
          if(!badgeHost||!badgeHost.style)return;
          const doc=document.documentElement,
          gutter=Math.max(0,
          (window.innerWidth||0)-(doc&&doc.clientWidth||0)),
          pad=Math.max(0,
          measureScrollbarWidth()-gutter);
          badgeHost.style.setProperty("--rg-gutter",
          pad+"px")
        }
        catch(_){

        }

      },
      /* The first placement forces layouts (a scrollbar probe and corner hit tests), so it waits for load (2.5 s at most),
         an idle task and a frame instead of running mid load. The badge takes no input until it has been placed. */
      settleBadgePlacement=host=>{
        let started=!1;
        const go=()=>{
          if(started)return;
          started=!0,
          __woIdle(()=>__woOnFrame(()=>{
            if(badgeHost!==host)return;
            alignBadge(),
            updateBadgeYield(!0)
          }),1000)
        };
        "complete"===document.readyState?go():(woOn(window,"load",go,{once:!0}),setTimeout(go,2500))
      },
      mount=()=>{
        if(!1!==WO.showBadge){
          if(!badgeHost||!document.documentElement.contains(badgeHost))try{
            /* Page rerenders can detach the host. Keep its listeners and settled state, outside the managed body. */
            if(badgeHost){
              document.documentElement.appendChild(badgeHost),
              alignBadge(),
              updateBadgeYield(!0);
              return
            }
            /* Remove a previous copy's badge before building; its host and listener cannot be reused by this closure. */
            const stale=document.getElementById("rg-badge-host");
            stale&&stale!==badgeHost&&stale.remove();
            const host=badgeHost=document.createElement("div");
            badgeReattachments=0,
            host.id="rg-badge-host",
            /* Reset and zero-size the fixed host so page CSS cannot make it a containing block or affect layout.
               Shadow DOM protects descendants, not the host’s transform/filter/contain properties. */
            host.style.cssText="all:initial!important;position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;margin:0!important;padding:0!important;border:0!important;z-index:2147483646!important;pointer-events:none!important;";
            const root=host.attachShadow({
              mode:"open"
            });
            buildBadgeShadow(root),
            document.documentElement.appendChild(host);
            const bEl=badgeButton=root.getElementById("rg-b"),
            pEl=badgePanel=root.getElementById("rg-p");
            bEl.setAttribute("role","button"),
            bEl.setAttribute("tabindex","0"),
            bEl.setAttribute("aria-label","WardenOne protection activity"),
            bEl.setAttribute("aria-haspopup","dialog");
            const togglePanel=event=>{
              if(!event||event.isTrusted!==!0||badgeInFullscreen())return;
              __woBackgroundRequest(__woSignedRequest({kind:"badge-rule-menu"}),result=>{
                if(result&&result.ok===!0)badgeMenuOpen=result.open===!0;
                else pEl.classList.toggle("open")
              },1500)
            };
            bEl.addEventListener("click",
            togglePanel),
            woOn(bEl,"keydown",event=>{
              if(event.key==="Enter"||event.key===" ")event.preventDefault(),event.stopPropagation(),togglePanel(event)
            }),
            woOn(pEl,"keydown",event=>{
              if(event.key==="Escape")pEl.classList.remove("open"),bEl.setAttribute("aria-expanded","false"),bEl.focus()
            }),
            bEl.classList.add("inert"),
            settleBadgePlacement(host),
            /* Decay the transient hot highlight with the shared settle timer. Keep damaged sticky until reload. */
            settleBadge=()=>{
              bEl.classList.contains("damaged")||(bEl.classList.remove("show"),
              bEl.classList.remove("hot"))
            },
            fadeT=setTimeout(settleBadge,
            BADGE_FADE_MS),
            brightenBadge=()=>{
              bEl.classList.add("show","hot"),
              clearTimeout(fadeT),
              fadeT=setTimeout(settleBadge,
              BADGE_FADE_MS)
            };
            const LABELS={
              blocked_popup:"Forced popups",
              blocked_gestureless_nav:"Forced redirects",
              blocked_meta_refresh:"Meta-refresh bounces",
              blocked_redirect_chain:"Redirect chains",
              blocked_form_submit:"Forced form-submits",
              detected_grabber_domain:"IP-logger pages",
              gated_adult_site:"Adult-site redirects",
              blocked_grabber_fetch:"Grabber fetches",
              blocked_grabber_xhr:"Grabber XHRs",
                blocked_grabber_beacon:"Grabber beacons",
                blocked_grabber_pixel:"Tracking pixels",
                blocked_ip_lookup:"IP lookup requests",
                blocked_grabber_element:"Grabber elements",
                blocked_thirdparty_cookie:"Third-party cookies",
              blocked_safe_browsing_link:"Dangerous links",
              blocked_safe_browsing_form:"Dangerous forms",
              blocked_safe_browsing_paste:"Dangerous paste targets",
              warned_abuseipdb_server:"Suspicious IP servers",
              blocked_token_exfil:"Sensitive requests",
              blocked_skimmer_exfil:"Skimmer exfiltration",
              blocked_payment_card_submit:"Card submissions",
              blocked_media_capture:"Camera/mic blocks",
              blocked_screen_capture:"Screen-share blocks",
              blocked_geolocation:"Location requests",
              blocked_autoplay_media:"Autoplay media",
              blocked_hidden_media:"Hidden media",
              blocked_suspicious_webrtc:"WebRTC blocks",
              blocked_overlay:"Pop-ups & overlays",
              blocked_google_prompt:"Google sign in popup",
              blocked_config_spoof:"Blocked tamper attempts"
            };
            if(renderBadge=()=>{
              if(badgeHost!==host)return;
              const nEl=root.getElementById("rg-n"),
              listEl=root.getElementById("rg-list");
              if(WO.__damaged){
                bEl.classList.add("damaged"),
                nEl.textContent="Guard damaged",
                listEl.className="empty",
                listEl.textContent="Badge status unavailable.";
                const warn=document.createElement("div");
                return warn.className="warn",
                warn.textContent="A component hit an error on this page. Try reloading; if it keeps happening, toggle WardenOne off and on in the popup.",
                void listEl.appendChild(warn)
              }
              const shown=activityTotal===null?total:activityTotal+Math.max(0,total-activityPageBase);
              const beacons=counts.detected_beacon||0;
              nEl.textContent=shown>0?shown+(activityTotal!==null&&!activityComplete?"+ blocked":" blocked"):beacons?beacons+(beacons===1?" beacon":" beacons"):"Guard active";
              const keys=Object.keys(counts);
              if(!keys.length)return listEl.className="empty",
              void(listEl.textContent="Open WardenOne to see page and network activity.");
              listEl.className="",
              listEl.textContent="",
              keys.forEach(k=>{
                const row=document.createElement("div");
                row.className="r";
                const label=document.createElement("span");
                label.className="rule-name";
                label.textContent=LABELS[k]||k;
                const id=document.createElement("code");
                id.className="rule-id",
                id.textContent=k,
                label.appendChild(id);
                const count=document.createElement("b");
                count.textContent=String(counts[k]),
                row.appendChild(label),
                row.appendChild(count),
                listEl.appendChild(row)
              })
            },
            pulseBadge=()=>{
              badgeButton&&(bEl.classList.remove("pop"),
              bEl.offsetWidth,
              bEl.classList.add("pop"))
            },
            !badgeEventsBound){
              badgeEventsBound=!0;
              /* Observe chat-column size to detect Twitch collapse/expand without reacting to message churn. Release
                 detached columns and discover late mounts on route/load follow-ups. */
              const twitchChats=new Set();
              let twitchChatT=0,
              playerT=0,
              watchedPlayer=null;
              const twitchChatCleanup={disconnect(){
                clearTimeout(twitchChatT),
                twitchChatT=0
              }},
              twitchChatRo=badgeTwitchHost&&"function"==typeof ResizeObserver?__woHold(new ResizeObserver(()=>{
                clearTimeout(twitchChatT),
                twitchChatT=setTimeout(()=>updateBadgeYield(!0),250)
              })):null;
              twitchChatRo&&__woHold(twitchChatCleanup);
              const watchTwitchChat=()=>{
                if(!twitchChatRo)return;
                try{
                  twitchChats.forEach(n=>{
                    n.isConnected||(twitchChatRo.unobserve(n),twitchChats.delete(n))
                  }),
                  document.querySelectorAll(BADGE_TWITCH_CHAT_SELECTOR).forEach(n=>{
                    twitchChats.has(n)||(twitchChats.add(n),twitchChatRo.observe(n))
                  })
                }
                catch(_){

                }
              },
              /* Theater mode and the miniplayer resize YouTube's player without resizing the window. */
              playerCleanup={disconnect(){
                clearTimeout(playerT),
                playerT=0
              }},
              playerRo=badgeYouTubeHost&&"function"==typeof ResizeObserver?__woHold(new ResizeObserver(()=>{
                clearTimeout(playerT),
                playerT=setTimeout(()=>updateBadgeYield(!0),250)
              })):null,
              watchPlayer=()=>{
                if(!playerRo)return;
                const node=document.getElementById("movie_player");
                node===watchedPlayer||(playerRo.disconnect(),watchedPlayer=node,node&&playerRo.observe(node))
              },
              recheckBadge=()=>{
                watchPlayer(),
                watchTwitchChat(),
                updateBadgeYield(!0)
              };
              const recoverBadge=()=>{
                badgeButton&&!badgeButton.classList.contains("away")&&(badgeLift>0||badgeButton.classList.contains("inert"))&&updateBadgeYield(!0)
              },
              /* The page is still resizing when fullscreen ends, so the first answer can be about the old layout. */
              onFullscreen=()=>{
                updateBadgeYield(!0),
                badgeInFullscreen()||(setTimeout(recheckBadge,400),setTimeout(recheckBadge,1500))
              };
              playerRo&&__woHold(playerCleanup);
              if(discordAppHost||badgeTwitchHost||badgeXHost||badgeYouTubeHost){
                /* Recheck after SPA routes and a rendering delay; Twitch chat can mount without a playback event.
                   Every app host needs the delayed pass, not just Twitch: the route event fires while the old
                   layout is still mounted, so the forced check measures the page being left. An unforced check
                   never lowers the badge, so without these it keeps that position on the new page. */
                const onRoute=()=>{
                  const before=badgeYieldState.route;
                  badgeRouteChanged(),
                  badgeYieldState.route!==before&&(setTimeout(recheckBadge,1500),setTimeout(recheckBadge,4000))
                };
                woOn(window,"popstate",onRoute),
                woOn(window,"hashchange",onRoute);
                try{
                  window.navigation&&woOn(window.navigation,"currententrychange",onRoute)
                }
                catch(_){

                }
              }
              if(discordAppHost){
                /* A click can open or close a profile popout without a route change.
                It also covers older browsers without the Navigation API. The
                deferred check only reruns the badge's full hit tests when the
                route or the profile at this corner changed. */
                woOn(document,"click",()=>setTimeout(badgeRouteChanged,0),{
                  capture:!0,
                  passive:!0
                }),
                woOn(document,"keyup",e=>{
                  if(e&&/^(?:Escape|Enter| )$/.test(e.key||""))setTimeout(badgeRouteChanged,0)
                },{
                  capture:!0,
                  passive:!0
                })
              }
              /* A scrollbar can appear or vanish long after load -- an SPA growing
              its content, or the window being resized past a breakpoint. */
              woOn(window,
              "resize",
              alignBadge);
              woOn(window,
              "resize",
              ()=>updateBadgeYield(!0)),
              woOn(document,
              "fullscreenchange",
              onFullscreen),
              woOn(document,
              "webkitfullscreenchange",
              onFullscreen),
              /* Avoid pointermove hit tests: elementsFromPoint forces layout during slider drags. Recheck on page and
                 playback changes instead. */
              woOn(document,
              "play",
              e=>{
                badgeHoverPreview(e.target)||updateBadgeYield(!0)
              },
              {
                capture:!0,
                passive:!0
              }),
              /* A moved or inert badge gets no hover to correct it, so look again once whatever displaced it may
                 have gone. These fire once per scroll or stop, and do nothing while the badge is home. */
              ["scrollend","pause","ended","emptied"].forEach(type=>woOn(document,
              type,
              recoverBadge,
              {
                capture:!0,
                passive:!0
              })),
              /* Recheck on badge pointerenter to catch player bars mounted after the scheduled layout checks. */
              badgeButton&&woOn(badgeButton,
              "pointerenter",
              ()=>updateBadgeYield(),
              {
                passive:!0
              }),
              /* Bounded follow-ups cover late-mounted and replaced SPA player bars without polling. Their hit tests
                 force a layout, so each waits for the next frame. */
              setTimeout(()=>__woOnFrame(recheckBadge),
              1500),
              setTimeout(()=>__woOnFrame(recheckBadge),
              4000),
              setTimeout(()=>__woOnFrame(recheckBadge),
              9000),
              /* The yield half of the first recheck is settleBadgePlacement's. */
              watchTwitchChat();
              const NO_BADGE_TYPES=new Set(["blocked_tracker_request",
              "detected_thirdparty_tracker",
              "blocked_thirdparty_cookie",
              "blocked_webrtc_candidate_listener",
              "blocked_hidden_media",
              "blocked_autoplay_media",
              "blocked_token_exfil",
              /* An answer to a question the reader asked is not something that was
                 blocked, so it must not raise the counter that says how much was. */
              "detected_manual_check"]);
              woOn(document,"wo-event",
              e=>{
                const d=e.detail,
                t=d&&d.type||"";
                if(!(/_failed$|^blocked_|^detected_|^gated_/.test(t)||t==="youtube_ads_removed")||"detected_download_gate"===t||!__woEventTrusted(d,e))return;
                if(t&&/_failed$/.test(t))return WO.__damaged=!0,void renderBadge();
                if(/^blocked_|^detected_|^gated_/.test(t)||t==="youtube_ads_removed"){
                  const amount=t==="youtube_ads_removed"?Math.max(1,Math.min(20,Math.floor(Number(d.detail&&d.detail.count)||1))):1;
                  counts[t]=(counts[t]||0)+amount;
                  if(!NO_BADGE_TYPES.has(t)&&!/^(detected_|gated_)/.test(t))total+=amount,renderBadge(),pulseBadge(),brightenBadge();
                  else if(t==="detected_beacon")renderBadge(),pulseBadge(),brightenBadge();
                  else if(badgePanel&&badgePanel.classList.contains("open"))renderBadge()
                }
              })
            }
            WO.__damaged&&renderBadge(),
            renderBadge()
          }
          catch(e){
            log("badge_failed",
            {
              error:String(e)
            })
          }

        }
        else removeBadge()
      },
      syncBadgeVisibility=()=>{
        !1===WO.showBadge?removeBadge():mount()
      };
      __woBadgeThemeChanged=()=>{if(badgeButton){badgeButton.classList.toggle("dark",__woBadgeThemeDark);badgeButton.classList.toggle("pending-theme",!__woBadgeThemeReady)}};
      woOn(document,"wo-badge-activity",event=>{
        const d=event&&event.detail,detail=d&&d.detail;
        if(!d||d.type!=="badge_activity"||!__woEventTrusted(d,event)||!detail||!Number.isInteger(detail.total)||detail.total<0||detail.total>1000000000)return;
        activityTotal=detail.total,activityPageBase=total,activityComplete=detail.networkAvailable===!0,renderBadge()
      });
      woOn(document,"wo-config-change",
      syncBadgeVisibility),
      /* Reuse the mutation hub; cap repairs so a page repeatedly removing the badge cannot cause an observer loop. */
      woObserve((muts,added,roots,structural)=>{
        if(structural&&badgeHost&&!badgeHost.isConnected&&badgeReattachments<3){
          badgeReattachments++,
          syncBadgeVisibility()
        }
      }),
      __woAfterParse(syncBadgeVisibility)
    };
      try{
        let __woAdCollapseStarted=!1;
        const __woMaybeAdCollapse=()=>{
          if(__woAdCollapseStarted||!WO.adShield||youtubeAdUiPaused()||!(!isGoogleSearchResults()||WO.blockSponsoredSearchResults||WO.googleSearchResultCleanup))return;
        __woAdCollapseStarted=!0;
        try{
          var __woAS=document.createElement("style");
          __woAS.textContent='[aria-label="Advertisement"]{display:none!important}';
          (document.head||document.documentElement).appendChild(__woAS)
        }
        catch(e){

        }
        var __woAH=/(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.[a-z.]+|amazon-adsystem\.com|adnxs\.com|adsrvr\.org|2mdn\.net|moatads\.com|rubiconproject\.com|pubmatic\.com|criteo\.(com|net)|taboola\.com|outbrain\.com|scorecardresearch\.com|adsafeprotected\.com|adform\.net|smartadserver\.com|teads\.tv|3lift\.com|casalemedia\.com)$/i;
        var __woHostOf=function(u){
          try{
            return new URL(u,
            location.href).hostname
          }
          catch(e){
            return ""
          }

        };
        var __woHideAd=function(el){
          try{
            if(el&&el.style&&el.getAttribute("data-wo-collapsed")!=="1"){
              el.style.setProperty("display",
              "none",
              "important");
              el.setAttribute("data-wo-collapsed",
              "1")
            }

          }
          catch(e){

          }

        };
        var __woAdIdRe=/(^|[-_ ])(ad|ads|advert|advertisement|sponsor|sponsored|promo|banner)([-_ ]|s?$)/i;
        var __woSweepAds=function(){
          try{
            document.querySelectorAll('ins.adsbygoogle,[id^="google_ads_iframe"],[id^="div-gpt-ad"],[id^="aswift_"],[data-google-query-id],iframe[id^="google_ads"]').forEach(__woHideAd);
            var ifr=document.querySelectorAll("iframe[src]");
            for(var i=0;
            i<ifr.length;
            i++){
              var fr=ifr[i],
              h=__woHostOf(fr.src);
              if(__woAH.test(h)){
                __woHideAd(fr);
                var p=fr.parentElement;
                if(p&&p.children.length===1&&/^(div|ins|aside|section)$/i.test(p.tagName)&&__woAdIdRe.test((p.id||"")+" "+(typeof p.className==="string"?p.className:""))){
                  __woHideAd(p)
                }

              }

            }

          }
          catch(e){

          }

        };
        var __woAdPend=0,
        __woSchedAds=function(){
          if(__woAdPend)return;
          __woAdPend=1;
          setTimeout(function(){
            __woAdPend=0;
            __woIdle(__woSweepAds,300)
          },
          400)
        };
        __woAfterParse(__woSweepAds);
        try{
          woObserve((muts,added,roots,structural)=>{
            structural&&__woSchedAds()
          })
        }
        catch(e){

        }

      };
      __woMaybeAdCollapse(),
      woOn(document,"wo-config-change",
      __woMaybeAdCollapse)
    }
    catch(e){

    };
    /* DEFERRED-UI-END */
    log("installed",
    {
      href:location.href,
      version:__WO_RUNTIME_VERSION
    }),
    window.__wardenOneReadyVersion=__WO_RUNTIME_VERSION
  });
  const __woStartWhenConfigured=()=>{
    __woConfigStore.__configReady&&__woStartRuntime()
  };
  try{
    woOn(document,"wo-config-change",
    __woStartWhenConfigured)
  }
  catch(_){

  }
  __woStartWhenConfigured(),
  setTimeout(__woStartRuntime,
  1500)
}
();

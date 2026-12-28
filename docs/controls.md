# Controls and Settings reference

This reference maps the controls in WardenOne to their descriptions in the README.

## Switch and control inventory

### Protection switches (107)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `blockForcedPopups` | Block forced popups | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `strictPopupShield` | Block suspicious popups on click | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `blockGesturelessNav` | Block redirects you did not ask for | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `detectRedirectChains` | Detect redirect chains | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `blockMetaRefresh` | Block countdown redirects | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `blockGrabberResources` | Block IP grabber beacons | [WebRTC & IP-logger Protection](../README.md#webrtc--ip-logger-protection) |
| `warnGrabberDomains` | Warn on IP logger pages | [WebRTC & IP-logger Protection](../README.md#webrtc--ip-logger-protection) |
| `blockWebRTCLeak` | Block IP address lookups | [WebRTC & IP-logger Protection](../README.md#webrtc--ip-logger-protection) |
| `certificateGuard` | Block bad certificates | [HTTPS & Certificate Protection](../README.md#https--certificate-protection) |
| `blockTrackers` | Block trackers & ad analytics | [Tracker protection](../README.md#tracker-protection) |
| `adShield` | AdShield: General sites | [AdShield](../README.md#adshield) |
| `scriptletEngine` | AdShield: YouTube | [YouTube AdShield](../README.md#youtube-adshield) |
| `twitchAdBlock` | AdShield: Twitch | [Twitch AdShield](../README.md#twitch-adshield) |
| `sendPrivacySignals` | Do Not Track & privacy signals | [Tracker protection](../README.md#tracker-protection) |
| `clientHintProtection` | Reduce third party Client Hints | [Header Shield](../README.md#header-shield) |
| `capLeakyReferrer` | Hide full page addresses from other sites | [Header Shield](../README.md#header-shield) |
| `capReferrer` | Strict cross site referrer protection | [Header Shield](../README.md#header-shield) |
| `trackerCacheProtection` | Stop trackers using your cache | [Header Shield](../README.md#header-shield) |
| `fingerprintProbeDetection` | Fingerprint probe detection | [Anti-fingerprinting](../README.md#anti-fingerprinting) |
| `blockFingerprintScripts` | Limit fingerprinting JavaScript | [Script Shield](../README.md#script-shield) |
| `blockFraudVendorScripts` | Block fraud and bot check scripts | [Anti-fingerprinting](../README.md#anti-fingerprinting) |
| `blockThirdPartyCookies` | Block third party cookies | [Cookie and storage controls](../README.md#cookie-and-storage-controls) |
| `blockFirstPartyTrackers` | Block first party trackers | [First-party Tracker Protection](../README.md#first-party-tracker-protection) |
| `blockCnameTrackers` | Block CNAME cloaked trackers | [CNAME Tracker Protection](../README.md#cname-tracker-protection) |
| `sessionShield` | Watch for exposed sign ins | [SessionShield](../README.md#sessionshield) |
| `blockTokenExfil` | Protect session tokens | [Session Token Guard](../README.md#session-token-guard) |
| `continuousTokenScan` | Continuous token watch | [Session Token Guard](../README.md#session-token-guard) |
| `detectSkimmers` | Block checkout skimmers | [Form Skimmer & Magecart Guard](../README.md#form-skimmer--magecart-guard) |
| `paymentCardGuard` | Protect card details at checkout | [Payment Card Guard](../README.md#payment-card-guard) |
| `forceHttps` | Force HTTPS | [HTTPS & Certificate Protection](../README.md#https--certificate-protection) |
| `insecureLoginGuard` | Warn before an insecure sign in | [Insecure Sign-in Guard](../README.md#insecure-sign-in-guard) |
| `loginAgeCheck` | Offer a domain age check at sign in | [Phishing & Look-Alike Protection](../README.md#phishing--look-alike-protection) |
| `fakeDownloadSites` | Stop fake download sites | [Fake download sites](../README.md#fake-download-sites) |
| `fakeDocuments` | Stop fake documents | [Fake documents](../README.md#fake-documents) |
| `remoteControlApps` | Ask before remote control apps | [Remote control apps](../README.md#remote-control-apps) |
| `forcedDownloadProtection` | Stop forced downloads | [Forced Download Protection](../README.md#forced-download-protection) |
| `downloadReputation` | Download Shield | [Download Shield](../README.md#download-shield) |
| `downloadDomainAge` | Check download domain age | [Download Shield](../README.md#download-shield) |
| `downloadSafeBrowsing` | Google Safe Browsing URL checks | [Download Shield](../README.md#download-shield) |
| `downloadVirusTotal` | VirusTotal reputation | [Download Shield](../README.md#download-shield) |
| `downloadVirusTotalHash` | VirusTotal URL content hash lookup | [Download Shield](../README.md#download-shield) |
| `urlHaus` | URLhaus | [Download Shield](../README.md#download-shield) |
| `abuseIpDb` | AbuseIPDB | [Download Shield](../README.md#download-shield) |
| `openPhish` | OpenPhish | [Download Shield](../README.md#download-shield) |
| `phishTank` | PhishTank | [Download Shield](../README.md#download-shield) |
| `whoisXml` | WhoisXML API | [Download Shield](../README.md#download-shield) |
| `whoisXmlReputation` | WhoisXML Domain Reputation | [Download Shield](../README.md#download-shield) |
| `whoisXmlThreatIntel` | WhoisXML Threat Intelligence | [Download Shield](../README.md#download-shield) |
| `clipboardGuard` | Clipboard hijack protection | [Clipboard Hijack Protection](../README.md#clipboard-hijack-protection) |
| `clipboardSwapDetect` | Clipboard swap detection | [Clipboard Swap Detection](../README.md#clipboard-swap-detection) |
| `scamLockGuard` | Warn about fake tech support | [Fake Update & Tech-support Scam Protection](../README.md#fake-update--tech-support-scam-protection) |
| `commandPasteGuard` | Warn about copy and paste scams | [ClickFix & Command Paste Guard](../README.md#clickfix--command-paste-guard) |
| `pasteProtection` | Paste protection | [Paste Protection](../README.md#paste-protection) |
| `formTrapDetector` | Form trap detector | [Autofill Trap Guard](../README.md#autofill-trap-guard) |
| `fakeUpdateDetector` | Warn about fake updates | [Fake Update & Tech-support Scam Protection](../README.md#fake-update--tech-support-scam-protection) |
| `permissionChainGuard` | Warn when a site asks for too much | [Warn when a site asks for too much](../README.md#warn-when-a-site-asks-for-too-much) |
| `oauthGuard` | Warn about risky app permissions | [Warn about risky app permissions](../README.md#warn-about-risky-app-permissions) |
| `signInCodeGuard` | Warn about sign in code scams | [Sign in code scams](../README.md#sign-in-code-scams) |
| `scriptDriftGuard` | Warn when a site's scripts change | [Script Shield](../README.md#script-shield) |
| `riskySiteMode` | Be stricter on suspicious sites | [Phishing & Look-Alike Protection](../README.md#phishing--look-alike-protection) |
| `antiClickjacking` | Anti-clickjacking checks | [Anti-clickjacking](../README.md#anti-clickjacking) |
| `intranetProtection` | Router protection | [Intranet Guard](../README.md#intranet-guard) |
| `intranetNetworkRules` | Block access to your home network | [Intranet Guard](../README.md#intranet-guard) |
| `dnsRebindGuard` | DNS rebinding detection | [DNS Rebinding Protection](../README.md#dns-rebinding-protection) |
| `storageAccessGuard` | Watch cross site cookie requests | [Cookie and storage controls](../README.md#cookie-and-storage-controls) |
| `blockAllStorageAccess` | Refuse every cross site cookie request | [Cookie and storage controls](../README.md#cookie-and-storage-controls) |
| `mediaShield` | Media Shield | [Media Shield](../README.md#media-shield) |
| `fullscreenGuard` | Warn about fake address bars | [Full-screen Address Guard](../README.md#full-screen-address-guard) |
| `fakeWindowGuard` | Warn about fake sign in windows | [Browser-in-the-Browser Protection](../README.md#browser-in-the-browser-protection) |
| `notificationAbuseGuard` | Notification bait | [Notification Scam Protection](../README.md#notification-scam-protection) |
| `blockCameraMic` | Block camera & microphone | [Media Shield](../README.md#media-shield) |
| `blockScreenCapture` | Block screen capture | [Media Shield](../README.md#media-shield) |
| `blockGeolocation` | Block location requests | [Location Guard](../README.md#location-guard) |
| `blockAutoplayMedia` | Block hidden media abuse | [Media Shield](../README.md#media-shield) |
| `gateAdultSites` | Warn before adult sites | [Adult-site Arrival Screen](../README.md#adult-site-arrival-screen) |
| `adultHeuristics` | Catch unlisted adult sites | [Adult-site Arrival Screen](../README.md#adult-site-arrival-screen) |
| `warnRedirectParams` | Warn on redirecting links | [Link hygiene](../README.md#link-hygiene) |
| `warnShorteners` | Warn on shortened links | [Link hygiene](../README.md#link-hygiene) |
| `warnSearchResults` | Warn about dangerous search results | [Search-result protection](../README.md#search-result-protection) |
| `monitorLoggerApi` | Monitor for tracker requests | [Tracker protection](../README.md#tracker-protection) |
| `detectPhishing` | Detect fake / phishing sites | [Phishing & Look-Alike Protection](../README.md#phishing--look-alike-protection) |
| `blockHighConfidencePhishing` | Block obvious fake sites | [Phishing & Look-Alike Protection](../README.md#phishing--look-alike-protection) |
| `behavioralScan` | Behavioral risk detection | [Phishing & Look-Alike Protection](../README.md#phishing--look-alike-protection) |
| `xssBehaviorGuard` | Warn about injected code | [Warn about injected code](../README.md#warn-about-injected-code) |
| `removeOverlays` | Block in page popups & overlays | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `hideGooglePrompt` | Hide Google's sign in popup | [Google's sign in popup](../README.md#googles-sign-in-popup) |
| `autoSkipDownloadAds` | Auto skip download ads | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `blockMalwareSites` | Block known malicious sites | [Threat Blocklist](../README.md#threat-blocklist) |
| `blockCryptominers` | Block cryptominers | [Cryptojacking protection](../README.md#cryptojacking-protection) |
| `autoUpdateLists` | Auto update blocklist | [Threat Blocklist](../README.md#threat-blocklist) |
| `trackerLearner` | Learn new trackers | [First-party Tracker Protection](../README.md#first-party-tracker-protection) |
| `unshimLinks` | Skip tracking redirects | [Link hygiene](../README.md#link-hygiene) |
| `stripTrackingParams` | Remove tracking parameters from page addresses | [Link hygiene](../README.md#link-hygiene) |
| `cleanCopyLinks` | Clean links copied inside pages | [Link hygiene](../README.md#link-hygiene) |
| `socialWidgetGuard` | Click to load social embeds | [Tracker protection](../README.md#tracker-protection) |
| `blockSupercookies` | Clear tracker supercookies | [Cookie and storage controls](../README.md#cookie-and-storage-controls) |
| `watchExtensionPermissions` | Watch installed extension changes | [Extension Change Monitoring](../README.md#extension-change-monitoring) |
| `startupCheck` | Startup security check | [Startup Security Check](../README.md#startup-security-check) |
| `blockPopupTricks` | Block popup and redirect tricks | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `riskyAppLinks` | Stop risky app links | [Risky app links](../README.md#risky-app-links) |
| `fingerprintShield` | Fingerprint shield | [Anti-fingerprinting](../README.md#anti-fingerprinting) |
| `antiFingerprintNoise` | Stronger fingerprint protection | [Anti-fingerprinting](../README.md#anti-fingerprinting) |
| `autoRejectConsent` | Auto reject cookie banners | [Consent protection](../README.md#consent-protection) |
| `removeConsentWalls` | Lift full screen cookie walls | [Consent protection](../README.md#consent-protection) |
| `readyTickedExtras` | Point out ready ticked extras | [Ready ticked extras](../README.md#ready-ticked-extras) |
| `untickReadyTicked` | Untick those extras for me | [Ready ticked extras](../README.md#ready-ticked-extras) |
| `newShopWarning` | Warn about brand new shops | [Brand new shops](../README.md#brand-new-shops) |
| `freeTrialWarning` | Warn before a free trial charges you | [Free trials](../README.md#free-trials) |
| `fakeCountdowns` | Fade fake countdown timers | [Fake countdown timers](../README.md#fake-countdown-timers) |
| `mailTrackingShield` | Stop email tracking pixels | [Mail Shield](../README.md#mail-shield) |
| `clearCookiesOnLeave` | Clear a site's cookies after accepting | [Consent protection](../README.md#consent-protection) |
| `clearServiceWorkersOnLeave` | Remove a site's service worker when you leave | [Service-worker Cleanup](../README.md#service-worker-cleanup) |
| `resetPermissionsOnLeave` | Reset site permissions when you leave | [Site permission reset](../README.md#site-permission-reset) |
| `blockAllCookies` | No persistent cookies | [Cookie and storage controls](../README.md#cookie-and-storage-controls) |
| `deAmp` | De-AMP pages | [Link hygiene](../README.md#link-hygiene) |
| `breachCheck` | Breach & site history checks | [Breach & Password Checks](../README.md#breach--password-checks) |
| `keystrokePressure` | Warn about possible keyloggers | [Keystroke Pressure Detection](../README.md#keystroke-pressure-detection) |
| `honeytokenMode` | Catch scripts hunting for secrets | [Fake secrets trap](../README.md#fake-secrets-trap) |
| `cryptominerCpuWatch` | Deep cryptominer detection | [Cryptojacking protection](../README.md#cryptojacking-protection) |
| `safeSearch` | SafeSearch and YouTube Restricted Mode | [SafeSearch & Restricted Mode](../README.md#safesearch--restricted-mode) |
| `backTrapGuard` | Stop back button traps | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |

### Watch-only protections (3)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `logThirdPartyBeacons` | Background reports | [Watch-only Protections](../README.md#watch-only-protections) |
| `deviceAccessGuard` | Hardware and file access | [Watch-only Protections](../README.md#watch-only-protections) |
| `capabilityGuard` | Browser capabilities | [Watch-only Protections](../README.md#watch-only-protections) |

### Presentation controls (3)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `showBadge` | Show on page badge | [First run](../README.md#first-run) |
| `showToasts` | Show block notifications | [Notification Center](../README.md#notification-center) |
| `silentMode` | Silent mode | [Notification Center](../README.md#notification-center) |

### Tools (3)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `elementZapper` | Element Zapper | [Element Zapper](../README.md#element-zapper) |
| `twitchRewind` | Twitch local rewind (DVR) | [Twitch Local Rewind](../README.md#twitch-local-rewind) |
| `twitchVodRewind` | Watch from earlier (stream rewind) | [Twitch Local Rewind](../README.md#twitch-local-rewind) |

### Comfort controls (17)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `blockAutoplay` | Block autoplay video & audio | [Resource Saver](../README.md#resource-saver) |
| `killPrefetch` | Stop pages loading links early | [Resource Saver](../README.md#resource-saver) |
| `lazyLoadMedia` | Lazy load offscreen images | [Resource Saver](../README.md#resource-saver) |
| `twitchSteadyPlayback` | Steadier Twitch playback | [Twitch AdShield](../README.md#twitch-adshield) |
| `disableYouTubeAmbientMode` | Disable YouTube Ambient Mode | [Resource Saver](../README.md#resource-saver) |
| `stopAnimatedVideoPreviews` | Stop animated video previews | [Resource Saver](../README.md#resource-saver) |
| `pauseAnimatedImages` | Pause animated GIF images | [Resource Saver](../README.md#resource-saver) |
| `blockSearchAiAnswers` | Hide search AI answers | [Search cleanup](../README.md#search-cleanup) |
| `blockSponsoredSearchResults` | Hide sponsored search results | [Search cleanup](../README.md#search-cleanup) |
| `googleWebResultsOnly` | Google: plain web results only | [Search cleanup](../README.md#search-cleanup) |
| `flagSearchJunk` | Mark answer scraper results | [Search cleanup](../README.md#search-cleanup) |
| `memoryShield` | Sleep inactive tabs | [Memory Shield](../README.md#memory-shield) |
| `memoryNeverAudio` | Never sleep tabs playing audio | [Memory Shield](../README.md#memory-shield) |
| `memoryNeverForms` | Never sleep tabs with unsaved forms | [Memory Shield](../README.md#memory-shield) |
| `memoryNeverPayment` | Never sleep login / payment pages | [Memory Shield](../README.md#memory-shield) |
| `memoryNeverPinned` | Never sleep pinned tabs | [Memory Shield](../README.md#memory-shield) |
| `throttleBackgroundTabs` | Throttle background tabs | [Resource Saver](../README.md#resource-saver) |

### Compatibility control (1)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `loginCompatibility` | Login compatibility | [Consent protection](../README.md#consent-protection) |
| `antiAdblockShield` | Remove ad blocker warnings | [Remove ad blocker warnings](../README.md#remove-ad-blocker-warnings) |

### Second-level controls (2)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `blockSuspiciousWebRTC` | Harden WebRTC (may break calls) | [WebRTC & IP-logger Protection](../README.md#webrtc--ip-logger-protection) |
| `trackerLearnerAuto` | Learning mode | [First-party Tracker Protection](../README.md#first-party-tracker-protection) |

### Other popup controls (8)

| Source key | Reader-facing control | README coverage |
| --- | --- | --- | --- |
| `js-global` | Block scripts everywhere | [Script Shield](../README.md#script-shield) |
| `js-site` | Block scripts on this site | [Script Shield](../README.md#script-shield) |
| `js-smart` | Smart Script Shield | [Script Shield](../README.md#script-shield) |
| `tl-guard` | Tab Limit | [Memory Shield](../README.md#memory-shield) |
| `tl-close` | Close instead of sleeping (aggressive) | [Memory Shield](../README.md#memory-shield) |
| `tl-warn` | Notify me when a tab is closed | [Memory Shield](../README.md#memory-shield) |
| `forget-enable` | Never let sites remember me | [Forget Me & Logins](../README.md#forget-me--logins) |
| `forget-history` | Also clear the site's browser history | [Forget Me & Logins](../README.md#forget-me--logins) |

## Settings mode and value controls

These are the 22 `choice`, `pick`, `flag`, `slider` and `num` controls declared in the Settings navigation in `settings.js`. The three `notice*` flags are Settings-only switches. Other rows are modes or values rather than extra protections.

| Source key | Reader-facing control | README coverage |
| --- | --- | --- |
| `memoryMode` | Memory Shield sleep profile | [Memory Shield](../README.md#memory-shield) |
| `tabLimitMax` | Maximum tabs | [Memory Shield](../README.md#memory-shield) |
| `tabLimitMinIdleMinutes` | Minimum inactive time | [Memory Shield](../README.md#memory-shield) |
| `webglSaverMode` | Disable WebGL mode | [Resource Saver](../README.md#resource-saver) |
| `theme` | Light, Dark or System theme | [WardenOne Themes](../README.md#wardenone-themes) |
| `contrast` | Default, Colorblind-safe or High contrast | [WardenOne Themes](../README.md#wardenone-themes) |
| `textScale` | Default, Large or Extra large text size | [WardenOne Themes](../README.md#wardenone-themes) |
| `spacing` | Standard or Relaxed reading spacing | [WardenOne Themes](../README.md#wardenone-themes) |
| `listSchedule` | Background filter list update schedule | [Threat Blocklist](../README.md#threat-blocklist) |
| `density` | Compact or Comfortable Settings layout | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `popupLayout` | Full scroll or Compact popup layout | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `siteCard` | One-line or counts site card | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `noticeDuration` | Notice time on screen | [Notification Center](../README.md#notification-center) |
| `noticePosition` | Notice position | [Notification Center](../README.md#notification-center) |
| `noticeGroup` | Group repeated notices | [Notification Center](../README.md#notification-center) |
| `noticeBadge` | Toolbar unread count | [Notification Center](../README.md#notification-center) |
| `noticeRetention` | Notice history retention | [Notification Center](../README.md#notification-center) |
| `historyMode` | Activity and notification history storage | [Activity Center](../README.md#activity-center) |
| `noticeSound` | Play sounds | [Notification Center](../README.md#notification-center) |
| `noticeSoundMode` | Which notices make sound | [Notification Center](../README.md#notification-center) |
| `noticeVolume` | Sound volume | [Notification Center](../README.md#notification-center) |
| `eyeshield` | EyeShield mode | [EyeShield](../README.md#eyeshield) |
| `eyeShieldBrightness` | Brightness | [EyeShield](../README.md#eyeshield) |
| `eyeShieldContrast` | Contrast | [EyeShield](../README.md#eyeshield) |
| `eyeShieldSaturation` | Saturation | [EyeShield](../README.md#eyeshield) |
| `eyeShieldWarmth` | Warmth | [EyeShield](../README.md#eyeshield) |
| `eyeShieldGrayscale` | Grayscale | [EyeShield](../README.md#eyeshield) |

## Other user-facing features and surfaces

| Feature or surface | Implementation evidence | README coverage |
| --- | --- | --- |
| Master switch and first-run presets | `popup.html`, `onboarding.html` | [First run](../README.md#first-run) |
| Site Dashboard and per-site pauses | `popup.js`, `site-dashboard-shared.js` | [Per-site control](../README.md#per-site-control) |
| Popup search and section arrangement | `popup-settings-search.js`, `popup.js` | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| Full Settings page, search, favorites and recent changes | `settings.html`, `settings.js` | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| Allowed and blocked sites | `allowlist.html`, `allowlist.js` | [Per-site control](../README.md#per-site-control) |
| Activity Center | `history.html` | [Activity Center](../README.md#activity-center) |
| Notification Center, muting and sounds | `notifications.html`, `notification-manager.js` | [Notification Center](../README.md#notification-center) |
| Protection Health and diagnostics | `popup-health.js`, `popup-diagnostics.js` | [Protection Health](../README.md#protection-health) |
| Privacy Self-Test | `privacy-test.html`, `privacy-probe.js` | [Privacy Self-Test](../README.md#privacy-self-test) |
| Verify and Repair | `background.js`, `popup.js` | [Verify and Repair](../README.md#verify-and-repair) |
| Network Logger | `logger.html`, `logger.js` | [Network Logger](../README.md#network-logger) |
| Site Firewall | `firewall.html`, `firewall.js` | [Site Firewall](../README.md#site-firewall) |
| My Rules and Custom Lists | `popup.html`, `settings.js` | [My Rules](../README.md#my-rules), [Custom Lists](../README.md#custom-lists) |
| Spotify AdShield | `spotify-adblock.js`, `rules/rules-spotify-media.json` | [Spotify AdShield](../README.md#spotify-adshield) |
| Download Review and File Shield | `download-review.html`, `file-shield.html` | [Download Shield](../README.md#download-shield) |
| Extension Security Center and pre-install check | `extensions.html`, `extensions.js` | [Extension Security Center](../README.md#extension-security-center) |
| Browser Update Guardian and build update notice | `background.js`, `build-update.js` | [Update Guardian](../README.md#update-guardian), [Quick install](../README.md#quick-install) |
| Site Permission Scanner | `popup.html`, `background.js` | [Site Permission Scanner](../README.md#site-permission-scanner) |
| Optional provider keys and checks | `api-keys.html`, `settings.js` | [Download Shield](../README.md#download-shield), [Privacy, permissions & transparency](../README.md#privacy-permissions--transparency) |
| Manual VirusTotal URL scanner | `popup.html`, `popup.js` | [Download Shield](../README.md#download-shield) |
| Privacy Cleaner and WardenOne data erasure | `popup.html`, `settings.js` | [Privacy Cleaner](../README.md#privacy-cleaner) |
| Settings backup and import | `popup.js`, `settings.js` | [Settings Backup](../README.md#settings-backup) |
| Saved hidden-element manager | `hidden-elements.html`, `hidden-elements.js` | [Element Zapper](../README.md#element-zapper), [Settings and popup layout](../README.md#settings-and-popup-layout) |
| Memory profiles and never-sleep sites | `background-memory.js`, `popup.js` | [Memory Shield](../README.md#memory-shield) |
| WebGL Saver mode and host lists | `resource-saver.js`, `settings.js` | [Resource Saver](../README.md#resource-saver) |
| EyeShield and per-site profiles | `eyeshield.js`, `eyeshield-sites.js` | [EyeShield](../README.md#eyeshield) |
| Themes and notification display preferences | `theme.js`, `settings.js` | [WardenOne Themes](../README.md#wardenone-themes), [Notification Center](../README.md#notification-center) |
| Command Palette and keyboard shortcuts | `popup.js`, `manifest.json` | [Command Palette](../README.md#command-palette), [Keyboard Shortcuts](../README.md#keyboard-shortcuts) |
| Right-click tools | `background.js`, `manifest.json` | [Right-click tools](../README.md#right-click-tools) |
| Official download and manual update route | `build-update.js`, `.github/workflows/gate.yml` | [Quick install](../README.md#quick-install) |
| About page build ID and project information | `settings.js`, `build-profile.js` | [Quick install](../README.md#quick-install), [Official source & authenticity](../README.md#official-source--authenticity) |
| Permissions and network guide | `permissions.html`, `network.html` | [Privacy, permissions & transparency](../README.md#privacy-permissions--transparency), [Network and device defense](../README.md#network-and-device-defense) |
| Warning and blocking pages | `safe-browsing-block.html`, `ip-logger-warning.html`, `redirect-warning.html`, `cert-error.html` | [Threat Blocklist](../README.md#threat-blocklist), [WebRTC & IP-logger Protection](../README.md#webrtc--ip-logger-protection), [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection), [HTTPS & Certificate Protection](../README.md#https--certificate-protection) |

## Settings pages

These are the page IDs in `settings.js`, including the two overview subviews that do not appear in the normal sidebar.

| Page ID | Reader-facing page | README coverage |
| --- | --- | --- |
| `overview` | Overview | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `recent` | Recently changed | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `favorites` | Favorites | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `changed` | Changed from Recommended | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `compat` | May affect compatibility | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `security` | Security | [Security](../README.md#security) |
| `privacy` | Privacy | [Privacy & anti-tracking](../README.md#privacy--anti-tracking) |
| `ads` | Ads & clutter | [Content blocking](../README.md#content-blocking) |
| `popups` | Pop-ups & redirects | [Redirect, Pop-up & Back-trap Protection](../README.md#redirect-pop-up--back-trap-protection) |
| `downloads` | Downloads | [Download Shield](../README.md#download-shield) |
| `signin` | Sign-in & sessions | [SessionShield](../README.md#sessionshield) |
| `network` | Network & IP | [Network and device defense](../README.md#network-and-device-defense) |
| `media` | Camera, mic & media | [Media Shield](../README.md#media-shield) |
| `speed` | Speed & memory | [Memory Shield](../README.md#memory-shield), [Resource Saver](../README.md#resource-saver) |
| `sites` | Sites & exceptions | [Per-site control](../README.md#per-site-control) |
| `look` | Look & reading | [WardenOne Themes](../README.md#wardenone-themes), [EyeShield](../README.md#eyeshield) |
| `accessibility` | Fonts & accessibility | [WardenOne Themes](../README.md#wardenone-themes) |
| `arrange` | Arrange sections | [Settings and popup layout](../README.md#settings-and-popup-layout) |
| `cleanup` | Clean-up & backup | [Privacy Cleaner](../README.md#privacy-cleaner), [Settings Backup](../README.md#settings-backup) |
| `access` | Permissions & keys | [Privacy, permissions & transparency](../README.md#privacy-permissions--transparency) |
| `shortcuts` | Keyboard shortcuts | [Keyboard Shortcuts](../README.md#keyboard-shortcuts) |
| `learned-trackers` | Learned trackers | [First-party Tracker Protection](../README.md#first-party-tracker-protection) |
| `lists` | Blocklists & filters | [Threat Blocklist](../README.md#threat-blocklist), [Custom Lists](../README.md#custom-lists) |
| `help` | Help & feedback | [Feedback & security reporting](../README.md#feedback--security-reporting) |
| `about` | About WardenOne | [Quick install](../README.md#quick-install), [License & credits](../README.md#license--credits) |

## References

Control names follow `settings-data.js` and the Settings page registry.

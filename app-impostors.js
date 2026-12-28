/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* Sites that pose as the home of a well known app and hand out an installer. The page is read only when a
   matching download starts. Needs background-downloads.js. */

/* Files an app is handed out as. Scripts named after an app, such as docker.js, are not. */
const APP_PROGRAM_EXT = /\.(exe|msi|msix|appx|scr|com|bat|cmd|ps1|vbs|hta|lnk|jar|apk|dmg|pkg|deb|rpm|appimage)$/i;
const appFileKind = (name) => (APP_PROGRAM_EXT.test(name) ? 'program' : ARCHIVE_EXT.test(name) || CONTAINER_EXT.test(name) ? 'package' : '');

/* name | what its files and pages are called | its real sites, the first being the one people are sent to | GitHub owners */
const WARDENONE_APPS = `
VLC | vlc videolan | videolan.org | videolan
7-Zip | 7zip 7z | 7-zip.org 7-zip.de | ip7z
WinRAR | winrar | win-rar.com rarlab.com winrar.com winrar.de winrar.es winrar.it winrar.fr winrar-france.fr winrar.pl winrar.cz winrar.se
OBS Studio | obs obsstudio obsproject | obsproject.com obsproject.github.io | obsproject
Notepad++ | notepadplusplus npp notepadpp | notepad-plus-plus.org | notepad-plus-plus
KeePass | keepass | keepass.info
KeePassXC | keepassxc | keepassxc.org | keepassxreboot
Audacity | audacity audacityteam | audacityteam.org | audacity
GIMP | gimp | gimp.org
Blender | blender | blender.org
Inkscape | inkscape | inkscape.org
Krita | krita | krita.org
Rufus | rufus | rufus.ie akeo.ie | pbatard
PuTTY | putty | putty.software chiark.greenend.org.uk putty.org
WinSCP | winscp | winscp.net
FileZilla | filezilla filezillaproject | filezilla-project.org
AnyDesk | anydesk | anydesk.com
TeamViewer | teamviewer | teamviewer.com teamviewer.cn
RustDesk | rustdesk | rustdesk.com | rustdesk
CPU-Z | cpuz cpuid | cpuid.com
MSI Afterburner | msiafterburner afterburner | msi.com guru3d.com
Slack | slack | slack.com slack-edge.com
Zoom | zoom zoomworkplace | zoom.us zoom.com zoom.com.cn zoomgov.com
Discord | discord | discord.com discordapp.com dl.discordapp.net
Telegram | telegram | telegram.org | telegramdesktop
WhatsApp | whatsapp | whatsapp.com whatsapp.net
Signal | signal | signal.org
Spotify | spotify | spotify.com scdn.co spotifycdn.com
Steam | steam | store.steampowered.com steampowered.com steamstatic.com
Epic Games | epicgames epicgameslauncher epic | epicgames.com epicgames-download1.akamaized.net
Roblox | roblox robloxplayer robloxstudio | roblox.com rbxcdn.com
Minecraft | minecraft | minecraft.net mojang.com microsoft.com
Google Chrome | chrome googlechrome | google.com chrome.com gvt1.com
Firefox | firefox mozillafirefox | firefox.com mozilla.org mozilla.net firefox.com.cn
Thunderbird | thunderbird | thunderbird.net mozilla.org mozilla.net
Brave | brave bravebrowser | brave.com | brave
Opera | opera operagx | opera.com
Tor Browser | tor torbrowser | torproject.org | torproject
LibreOffice | libreoffice | libreoffice.org documentfoundation.org
Adobe Acrobat Reader | acrobat acrobatreader adobereader adobeacrobat adobeacrobatreader | adobe.com
VirtualBox | virtualbox oraclevirtualbox | virtualbox.org oracle.com
Python | python | python.org
Git | git gitforwindows | git-scm.com gitforwindows.org | git-for-windows
Visual Studio Code | vscode visualstudiocode | code.visualstudio.com visualstudio.com microsoft.com
Docker | docker dockerdesktop | docker.com
Wireshark | wireshark | wireshark.org
Advanced IP Scanner | advancedipscanner | advanced-ip-scanner.com radmin.com
Malwarebytes | malwarebytes | malwarebytes.com
CCleaner | ccleaner | ccleaner.com piriform.com
WizTree | wiztree | diskanalyzer.com wiztreefree.com
Bitwarden | bitwarden | bitwarden.com | bitwarden
1Password | 1password | 1password.com agilebits.com
Trezor Suite | trezor trezorsuite | trezor.io | trezor
Ledger Live | ledger ledgerlive | ledger.com
Exodus | exodus exoduswallet | exodus.com exodus.io
Electrum | electrum electrumwallet | electrum.org | spesmilo
ShareX | sharex | getsharex.com | sharex
Greenshot | greenshot | getgreenshot.org greenshot.org | greenshot
IrfanView | irfanview iview | irfanview.com irfanview.net irfanview.info
Paint.NET | paintnet | getpaint.net paint.net dotpdn.com | paintdotnet
HandBrake | handbrake | handbrake.fr | handbrake
qBittorrent | qbittorrent | qbittorrent.org | qbittorrent
WireGuard | wireguard | wireguard.com
OpenVPN | openvpn openvpnconnect | openvpn.net openvpn.com
NordVPN | nordvpn | nordvpn.com nordcdn.com
Proton VPN | protonvpn | protonvpn.com proton.me | protonvpn
Webex | webex | webex.com
TradingView | tradingview | tradingview.com
CapCut | capcut | capcut.com
ChatGPT | chatgpt | chatgpt.com openai.com oaistatic.com
Claude | claude claudecode | claude.com claude.ai anthropic.com | anthropics
Cursor | cursor cursorai | cursor.com cursor.sh
`.trim().split('\n').map((line) => {
  const [name, keys, sites, owners] = line.split('|').map((part) => part.trim());
  return { name, keys: keys.split(' '), sites: sites.split(' '), owners: owners ? owners.split(' ') : [] };
});
const APP_BY_KEY = new Map(WARDENONE_APPS.flatMap((app) => app.keys.map((key) => [key, app])));

/* Sites that list many apps under their own name. */
const APP_PORTALS = new Set(`softonic.com uptodown.com filehippo.com majorgeeks.com softpedia.com cnet.com download.com filehorse.com
  techspot.com malavida.com lo4d.com chip.de heise.de computerbase.de giga.de clubic.com 01net.com sourceforge.net fosshub.com
  ninite.com portableapps.com apkmirror.com apkpure.com apkcombo.com aptoide.com f-droid.org microsoft.com apple.com google.com
  github.com gitlab.com chocolatey.org snapcraft.io flathub.org archive.org wikipedia.org`.trim().split(/\s+/));

/* Words that come with an app's name without changing which app is meant. */
const APP_FILLER = `download downloads downloader install installer setup get free latest new newest official officially original
  site website web home homepage page the for from your my app apps application program software tool client desktop launcher
  windows window win mac macos osx linux android pc computer laptop x64 x86 x32 win32 win64 amd64 arm64 aarch64 bit 64bit 32bit
  full offline online portable stable release final version ver update updated updater pro plus premium media player browser
  messenger video studio editor launcher archiver org com net io co en us uk exe msi zip and safe secure fast easy now today
  best open source view viewer remote suite live`.trim().split(/\s+/);
const APP_FILLER_SET = new Set(APP_FILLER);
const APP_FILLER_EDGES = APP_FILLER.filter((word) => word.length >= 3).sort((a, b) => b.length - a.length);

/* "VLC media player for Windows 3.0.20" and "getvlc-setup" both come down to "vlc". */
function appKeyFrom(text) {
  const words = String(text || '').toLowerCase().replace(/notepad ?\+\+/g, 'notepadplusplus').replace(/paint\.net/g, 'paintnet')
    .replace(/7-zip|\b7z\d*(?![a-z])/g, '7zip').replace(/cpu-z/g, 'cpuz').split(/[^a-z0-9]+/).filter(Boolean);
  const whole = words.join('');
  if (APP_BY_KEY.has(whole)) return whole;
  const kept = words.filter((word) => !APP_FILLER_SET.has(word) && !/^v?\d+[a-z]?\d*$/.test(word));
  let key = kept.join('');
  for (let turn = 0; turn < 6 && key && !APP_BY_KEY.has(key); turn++) {
    const bare = key.replace(/\d{2,}$/, '');
    const edge = APP_FILLER_EDGES.find((word) => key.length > word.length && (key.endsWith(word) || key.startsWith(word)));
    if (bare && bare !== key) key = bare;
    else if (edge) key = key.endsWith(edge) ? key.slice(0, -edge.length) : key.slice(edge.length);
    else break;
  }
  return APP_BY_KEY.has(key) ? key : '';
}
function appFromFile(name) {
  const bare = String(name || '').split(/[\\/]/).pop().replace(/\s*\(\d+\)(?=\.[a-z0-9]+$)/i, '').replace(/(\.[a-z][a-z0-9]{1,7}){1,2}$/i, '');
  return APP_BY_KEY.get(appKeyFrom(bare)) || null;
}

function appSiteIsReal(app, host, url) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (app.sites.some((site) => h === site || h.endsWith('.' + site))) return true;
  if (/(^|\.)github\.com$/.test(h)) {
    try { return app.owners.includes(new URL(url).pathname.split('/')[1].toLowerCase()); } catch (_) { return false; }
  }
  return app.owners.some((owner) => h === owner + '.github.io');
}

function oneEditApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/* 'named' when the address is the app's name and little else, 'close' when it only contains or misspells it. */
function hostPosesAs(app, host) {
  const h = String(host || '').toLowerCase();
  const domain = (typeof registrableDomainBg === 'function' ? registrableDomainBg : regDomainBg)(h);
  if (!domain || APP_PORTALS.has(domain)) return '';
  /* On shared hosting the tenant picks the first label; the rest belongs to the host. */
  const suffix = Array.from(SHARED_HOSTING_SUFFIXES).find((end) => h.endsWith('.' + end));
  const label = suffix ? h.slice(0, -suffix.length - 1).split('.').pop() : domain.split('.')[0];
  if (!label || /^xn--/.test(label)) return '';
  if (app.keys.includes(appKeyFrom(label))) return 'named';
  const plain = label.replace(/-/g, '');
  const read = plain.replace(/0/g, 'o').replace(/1/g, 'l').replace(/vv/g, 'w').replace(/rn/g, 'm');
  if (app.keys.some((key) => key.length >= 6 && (plain.includes(key) || read.includes(key) || (key.length >= 7 && oneEditApart(plain, key))))) return 'close';
  return '';
}

/* A home page that calls itself the app. A page that names itself something else, or lists several apps, is a download site. */
function pagePosesAs(app, page) {
  if (!page || !page.title) return false;
  let path = '';
  try { path = new URL(page.url).pathname; } catch (_) { return false; }
  if (!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?(?:(?:index|home|downloads?|get)(?:\.[a-z]+)?\/?)?$/i.test(path)) return false;
  const named = (text) => app.keys.includes(appKeyFrom(text));
  if (page.site && !named(page.site)) return false;
  const parts = String(page.title).split(/\s[|–—•·:-]\s|\s*[|–—•·]\s*|:\s/).filter((part) => part.trim());
  if (!parts.some(named) && !named(page.heading)) return false;
  const others = new Set((page.links || []).map((text) => APP_BY_KEY.get(appKeyFrom(text))).filter((other) => other && other !== app));
  return others.size < 3;
}

/* Runs in the page that started the download. */
function readDownloadPage() {
  const text = (el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const meta = document.querySelector('meta[property="og:site_name"]');
  return { url: location.href, title: String(document.title || '').slice(0, 200), heading: text(document.querySelector('h1')),
    site: String((meta && meta.content) || '').slice(0, 80),
    links: Array.from(document.querySelectorAll('a[href], h2, h3')).slice(0, 300).map(text).filter((t) => t && t.length <= 60) };
}

const urlHost = (raw) => {
  try { return new URL(String(raw || '').replace(/^blob:/i, '')).hostname.toLowerCase(); } catch (_) { return ''; }
};

/* Everything known about one download, to a verdict: null, or the app it poses as and where that app really lives. */
function judgeAppImpostor(item, page) {
  const name = downloadNameFromItemish(item.filename || item.finalUrl || item.url);
  const kind = appFileKind(name);
  if (!kind) return null;
  const fileUrl = item.finalUrl || item.url || '';
  const pageUrl = (page && page.url) || item.referrer || '';
  const places = [[pageUrl, urlHost(pageUrl)], [fileUrl, urlHost(fileUrl)]].filter(([, host]) => host);
  if (!places.length || places.some(([, host]) => isLocalOrPrivateHost(host))) return null;
  const byName = appFromFile(name);
  const generic = !byName && !appKeyFrom(name) && !name.replace(/\.[a-z0-9]+$/i, '').split(/[^a-z0-9]+/i)
    .some((word) => word && !APP_FILLER_SET.has(word.toLowerCase()) && !/^v?\d+$/i.test(word));
  for (const app of byName ? [byName] : generic ? WARDENONE_APPS : []) {
    if (places.some(([url, host]) => appSiteIsReal(app, host, url))) continue;
    const poses = places.map(([, host]) => hostPosesAs(app, host));
    const claims = pagePosesAs(app, page) && !APP_PORTALS.has((typeof registrableDomainBg === 'function' ? registrableDomainBg : regDomainBg)(places[0][1]));
    const named = poses.includes('named');
    const fake = byName ? named || claims || (kind === 'program' && poses.includes('close')) : named && claims;
    if (fake) return { app: app.name, real: app.sites[0], host: (places[poses.findIndex(Boolean)] || places[0])[1] };
  }
  return null;
}

const APP_IMPOSTORS = new Map();
const APP_IMPOSTOR_CHECKS = new Map();
function fakeFileSwitchOn(cfg, key, hosts) {
  if (cfg.enabled === false || cfg[key] === false) return false;
  return !hosts.some((host) => hostMatchesAllowlist(host, activeAllowlist(cfg))
    || Object.entries(cfg.siteOverrides || {}).some(([pattern, off]) => hostMatchesSite(host, pattern)
      && off && (off.enabled === false || off[key] === false)));
}

async function downloadPageFor(item) {
  const owner = FORCED_DOWNLOAD_REQUESTS.get(item.url) || FORCED_DOWNLOAD_REQUESTS.get(item.finalUrl);
  let tabId = owner && !owner.ambiguous ? owner.tabId : null;
  if (tabId === null) {
    const from = urlHost(item.referrer || (/^blob:/i.test(item.url || '') ? item.url : ''));
    const tabs = from ? (await tabsQuery({})).filter((tab) => urlHost(tab.url) === from) : [];
    const tab = tabs.find((candidate) => candidate.active) || tabs[0];
    if (!tab) return null;
    tabId = tab.id;
  }
  const read = chrome.scripting.executeScript({ target: { tabId }, func: readDownloadPage, injectImmediately: true })
    .then((found) => (found && found[0] && found[0].result) || null, () => null);
  const page = await Promise.race([read, new Promise((resolve) => setTimeout(() => resolve(null), 700))]);
  /* A link that opened its own tab leaves the page that offered the file as the referrer. */
  return page && item.referrer && urlHost(page.url) !== urlHost(item.referrer) ? null : page;
}

function checkAppImpostor(item) {
  const key = String(item && item.id);
  if (!item || item.id == null || item.byExtensionId || APP_IMPOSTORS.has(key) || downloadAgainPassed(item)) return Promise.resolve();
  const name = downloadNameFromItemish(item.filename || item.finalUrl || item.url);
  if (!appFileKind(name)) return Promise.resolve();
  /* One look per name. A server can name the file after the download has started. */
  const earlier = APP_IMPOSTOR_CHECKS.get(key);
  if (earlier && earlier.fileName === name) return earlier;
  const work = (async () => {
    const stored = await downloadStateGet(['wardenone_config', DOWNLOAD_TRUSTED_KEY]);
    const cfg = (stored && stored.wardenone_config) || {};
    const hosts = [item.finalUrl || item.url, item.referrer].map(urlHost).filter(Boolean);
    if (!fakeFileSwitchOn(cfg, 'fakeDownloadSites', hosts)) return;
    const trusted = (stored && stored[DOWNLOAD_TRUSTED_KEY]) || [];
    if (hosts.some((host) => trustedDownloadMatch(host, trusted))) return;
    const page = await downloadPageFor(item);
    const pageHost = urlHost(page && page.url);
    if (pageHost && (!fakeFileSwitchOn(cfg, 'fakeDownloadSites', [pageHost]) || trustedDownloadMatch(pageHost, trusted))) return;
    const found = judgeAppImpostor(item, page);
    if (!found) return;
    APP_IMPOSTORS.set(key, found);
    while (APP_IMPOSTORS.size > 64) APP_IMPOSTORS.delete(APP_IMPOSTORS.keys().next().value);
    if (item.state !== 'complete' && item.state !== 'interrupted' && !EARLY_PAUSED.has(key)) await earlyPauseDownload(item.id);
  })().catch(() => {});
  work.fileName = name;
  APP_IMPOSTOR_CHECKS.set(key, work);
  while (APP_IMPOSTOR_CHECKS.size > 64) APP_IMPOSTOR_CHECKS.delete(APP_IMPOSTOR_CHECKS.keys().next().value);
  return work;
}

/* What the scan and its rescans go by. A switch turned off meanwhile wins. */
async function appImpostorFor(item, cfg, pending) {
  if (!pending) await checkAppImpostor(item);
  const found = APP_IMPOSTORS.get(String(item.id)) || (pending && pending.appImpostor) || null;
  return found && fakeFileSwitchOn(cfg, 'fakeDownloadSites', [found.host]) ? found : null;
}

function holdAsFake(rep, why, status) {
  rep.reviewEvidence = Object.assign({}, rep.reviewEvidence, { fakeFile: true });
  if (!rep.reasons.includes(why)) rep.reasons.unshift(why);
  rep.trustAllowed = false;
  if (rep.action !== 'block') rep.action = 'review';
  if (!rep.blocklisted && !rep.critical && !/^[EF]$/.test(rep.grade)) Object.assign(rep, { grade: 'D', status, color: DOWNLOAD_GRADE_META.D.color });
  return rep;
}

function applyAppImpostorEvidence(rep, found) {
  if (!found || !rep) return rep;
  rep.appImpostor = found;
  return holdAsFake(rep, 'This says it’s ' + found.app + ', but ' + found.app + ' comes from ' + found.real + ', not ' + found.host, 'Not from the real site');
}

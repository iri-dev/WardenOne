/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* Asks one question before an app that lets someone else control the computer. The apps are real, so the grade stays
   as it is. Needs app-impostors.js. */

/* name | what its files are called, read without spaces or signs | sites where every program is that app */
const REMOTE_CONTROL_APPS = `
AnyDesk | anydesk | anydesk.com
TeamViewer | teamviewer(?!meeting)
RustDesk | rustdesk
UltraViewer | ultraviewer | ultraviewer.net
ScreenConnect | screenconnect connectwisecontrol | screenconnect.com hostedrmm.com
LogMeIn | logmein supportlogmein logmeinrescue logmeinresolve gotoresolve gotoassist g2ax | logmeinrescue.com logmein123.com
Splashtop | splashtop
Zoho Assist | zohoassist zaconnect zaaccess | assist.zoho.com
Supremo | supremo(?:remote|setup|\\d|$) | supremocontrol.com
AeroAdmin | aeroadmin | aeroadmin.com
Ammyy Admin | ammyy aav\\d | ammyy.com
HopToDesk | hoptodesk | hoptodesk.com
Getscreen | getscreen(?:me|\\d|$) | getscreen.me
AweSun | awesun aweray | aweray.com
DWService | dwagent | dwservice.net
RemotePC | remotepc | remotepc.com
Iperius Remote | iperiusremote
Remote Utilities | remoteutilities rutserv ruthost
SimpleHelp | simplehelp
FixMe.IT | fixmeit | fixme.it
ISL Light | isllight | islonline.com islonline.net
BeyondTrust | bomgar | bomgarcloud.com beyondtrustcloud.com
Atera | ateraagent | atera.com
Radmin | radmin(?!vpn)
ToDesk | todesk | todesk.com
DeskIn | deskin(?:setup|\\d|$) | deskin.io
Chrome Remote Desktop | chromeremotedesktop
VNC | (?:real|tight|ultra|tiger)vnc(?!viewer) vncserver
`.trim().split('\n').map((line) => {
  const [name, files, sites] = line.split(' | ').map((part) => part.trim());
  return { name, file: new RegExp('^(?:' + files.split(' ').join('|') + ')'), sites: sites ? sites.split(' ') : [] };
});

function remoteAppIn(name, url) {
  const kind = appFileKind(name);
  if (!kind) return '';
  const bare = String(name).split(/[\\/]/).pop().toLowerCase().replace(/(\.[a-z][a-z0-9]{1,7}){1,2}$/, '');
  /* A project's source code is not the app. */
  if (kind === 'package' && /(?:^|[-_.])(?:src|source|main|master)(?:$|[-_.])/.test(bare)) return '';
  /* ScreenConnect lets the sender name the file, as in statement.clientsetup.exe. */
  const plain = /[a-z0-9]\.clientsetup$/.test(bare) ? 'screenconnect' : bare.replace(/[^a-z0-9]/g, '');
  const host = urlHost(url);
  const app = REMOTE_CONTROL_APPS.find((one) => one.file.test(plain))
    || (kind === 'program' && REMOTE_CONTROL_APPS.find((one) => one.sites.some((site) => host === site || host.endsWith('.' + site))));
  return app ? app.name : '';
}

const remoteAppMuteKey = (app) => 'remote_app|' + app;

async function remoteAppFor(item, given, pending) {
  if (!item || item.id == null || item.byExtensionId || downloadAgainPassed(item)) return null;
  const app = remoteAppIn(downloadNameFromItemish(item.filename || item.finalUrl || item.url), item.finalUrl || item.url || '');
  if (!app) return null;
  const stored = await downloadStateGet(['wardenone_config', DOWNLOAD_TRUSTED_KEY]);
  const cfg = given || (stored && stored.wardenone_config) || {};
  const hosts = [item.finalUrl || item.url, item.referrer].map(urlHost).filter(Boolean);
  if (!fakeFileSwitchOn(cfg, 'remoteControlApps', hosts)) return null;
  if (pending && pending.remoteApp) return pending.remoteApp;
  if (Object.prototype.hasOwnProperty.call(cfg.toastMutes || {}, remoteAppMuteKey(app))) return null;
  const trusted = (stored && stored[DOWNLOAD_TRUSTED_KEY]) || [];
  return hosts.some((host) => isLocalOrPrivateHost(host) || trustedDownloadMatch(host, trusted)) ? null : { app };
}

/* Held at the start so the question comes before the file is ready to open. */
async function checkRemoteApp(item) {
  try {
    const found = await remoteAppFor(item);
    if (found && item.state !== 'complete' && item.state !== 'interrupted' && !EARLY_PAUSED.has(String(item.id))) await earlyPauseDownload(item.id);
  } catch (_) {}
}

function applyRemoteAppEvidence(rep, found) {
  rep.remoteApp = found;
  rep.reviewEvidence = Object.assign({}, rep.reviewEvidence, { remoteApp: true });
  if (rep.action !== 'block') rep.action = 'review';
  const why = found.app + ' lets another person see and control this computer';
  if (!rep.reasons.includes(why)) rep.reasons.unshift(why);
  return rep;
}

function stopAskingAboutRemoteApp(app) {
  if (!REMOTE_CONTROL_APPS.some((one) => one.name === app)) return Promise.resolve();
  return updateStoredConfig((cfg) => { cfg.toastMutes = Object.assign({}, cfg.toastMutes, { [remoteAppMuteKey(app)]: 0 }); });
}

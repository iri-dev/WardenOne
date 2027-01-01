/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
const fs = require('fs');
const { spawnSync } = require('child_process');
const { runSuites, defaultJobs, resolveOptionalFirefoxTest } = require('./gate-runner.js');

const ROOT = process.cwd();
const failures = [];
const warnings = [];

/* What the browser loads lives in extension/ and is named here without that folder. */
function at(file) {
  return /^(?:src|tools|docs|site|\.github)\/|^\.|^(?:README|CHANGELOG|PRIVACY|SECURITY|SUPPORT)\.md$/.test(file) ? file : 'extension/' + file;
}

function exists(file) {
  return fs.existsSync(at(file)) && fs.statSync(at(file)).isFile();
}

function read(file) {
  return fs.readFileSync(at(file), 'utf8');
}

function fail(message) {
  failures.push(message);
}

function warn(message) {
  warnings.push(message);
}

const requiredNodeMajor = Number(read('.node-version').trim());
if (!Number.isInteger(requiredNodeMajor) || Number(process.versions.node.split('.')[0]) !== requiredNodeMajor) {
  fail('Use Node ' + (Number.isInteger(requiredNodeMajor) ? requiredNodeMajor : 'from .node-version')
    + ' for this gate; running ' + process.version);
}

function checkJson(file) {
  try {
    JSON.parse(read(file));
    console.log('[ok] json ' + file);
  } catch (e) {
    fail('Invalid JSON in ' + file + ': ' + e.message);
  }
}

function checkSyntax(file) {
  if (!exists(file)) {
    fail('Missing JS file: ' + file);
    return;
  }
  const res = spawnSync(process.execPath, ['--check', at(file)], { cwd: ROOT, encoding: 'utf8' });
  if (res.status !== 0) {
    fail('Syntax check failed for ' + file + ': ' + (res.stderr || res.stdout || '').trim());
    return;
  }
  console.log('[ok] syntax ' + file);
}

/* Suites queue here and run several at a time once the in-process checks are done (tools/gate-runner.js).
   Suites that compare a measured time with a limit run alone afterwards, because other suites' load slows them. */
const ALONE_SUITES = new Set([
  'tools/test-xss-sink-cost.js',
  'tools/test-list-domain-rules.js',
]);
/* The slowest suites start first, so the run does not wait on one of them at the end. */
const FIRST_SUITES = new Set([
  'tools/test-store-candidate.js',
  'tools/test-filter-regressions.js',
  'tools/test-ip-program-guard.js',
  'tools/test-store-profile.js',
  'tools/test-tracker-learner-auto.js',
  'tools/build-cname-data.js',
  'tools/test-twitch-breaks.js',
]);
const queuedSuites = [];
function checkCommand(label, args) {
  queuedSuites.push({ label, args, alone: ALONE_SUITES.has(args[0]), first: FIRST_SUITES.has(args[0]) });
}

function extractImportScripts(file) {
  const source = read(file);
  const out = [];
  const re = /importScripts\s*\(([^)]*)\)/g;
  let match;
  while ((match = re.exec(source))) {
    const args = match[1];
    const q = /['"]([^'"]+)['"]/g;
    let item;
    while ((item = q.exec(args))) out.push(item[1]);
  }
  return out;
}

function checkImports(file) {
  const imports = extractImportScripts(file);
  for (const imported of imports) {
    if (!exists(imported)) fail(file + ' imports missing file: ' + imported);
    else console.log('[ok] import ' + file + ' -> ' + imported);
  }
}

function arrayJsonLength(file) {
  const parsed = JSON.parse(read(file));
  if (!Array.isArray(parsed)) throw new Error(file + ' is not a JSON array');
  return parsed.length;
}

function numberConstant(file, name) {
  const source = read(file);
  const match = source.match(new RegExp('const\\s+' + name + '\\s*=\\s*(\\d+)\\s*;'));
  if (!match) throw new Error('Missing constant ' + name + ' in ' + file);
  return Number(match[1]);
}

function checkRuleCount(constName, jsonFile) {
  try {
    const actual = arrayJsonLength(jsonFile);
    const declared = numberConstant('background.js', constName);
    if (actual !== declared) {
      fail(constName + ' is ' + declared + ' but ' + jsonFile + ' contains ' + actual + ' rules');
      return;
    }
    console.log('[ok] rule count ' + constName + ' = ' + actual);
  } catch (e) {
    fail(e.message);
  }
}

function lineCount(file) {
  return read(file).split(/\r?\n/).length;
}

function checkContentMinProvenance() {
  if (!exists('content.min.js')) {
    fail('Missing content.min.js');
    return;
  }
  const source = read('content.min.js');
  const lines = lineCount('content.min.js');
  const hasMap = /sourceMappingURL=/.test(source);
  const hasObviousSource = exists('src/content.js') || exists('content.js') || fs.existsSync('src');
  console.log('[info] content.min.js lines=' + lines + ' bytes=' + fs.statSync(at('content.min.js')).size);
  if (lines <= 2 && !hasMap && !hasObviousSource) {
    warn('content.min.js is still a minified runtime artifact with no source map or src/ source tree. Keep changes minimal until original source/build is restored.');
  }
}

function checkContentBuild() {
  if (!exists('src/content.js')) {
    fail('Missing src/content.js source for content.min.js');
    return;
  }
  const res = spawnSync(process.execPath, ['tools/build-content.js', '--check'], { cwd: ROOT, encoding: 'utf8' });
  if (res.status !== 0) {
    fail('content source build check failed: ' + (res.stderr || res.stdout || '').trim());
    return;
  }
  console.log('[ok] content source rebuilds content.min.js exactly');
}

[
  'background.js',
  'background-privacy-cleaner.js',
  'background-cname.js',
  'cname-utils.js',
  'background-startup.js',
  'background-extension-watch.js',
  'background-extension-reputation.js',
  'background-memory.js',
  'background-downloads.js',
  'bridge.js',
  'frame-image-logger.js',
  'popup.js',
  'popup-privacy-cleaner.js',
  'popup-health.js',
  'list-coverage.js',
  'popup-scroll-memory.js',
  'popup-first-paint.js',
  'popup-diagnostics.js',
  'popup-tiles.js',
  'popup-settings-search.js',
  'site-dashboard-shared.js',
  'site-recovery.js',
  'feed-exceptions.js',
  'app-impostors.js',
  'fake-documents.js',
  'remote-control-apps.js',
  'sign-in-codes.js',
  'new-shops.js',
  'countdown-timers.js',
  'free-trials.js',
  'subscription-reader.js',
  'subscription-reminders.js',
  'popup-subscriptions.js',
  'permission-reset.js',
  'upgrade-config.js',
  'notifications.js',
  'notification-schema.js',
  'notification-manager.js',
  'offscreen.js',
  'history-store.js',
  'extensions.js',
  'theme.js',
  'onboarding.js',
  'download-review.js',
  'eyeshield.js',
  'eyeshield-profiles.js',
  'eyeshield-bootstrap.js',
  'eyeshield-sites.js',
  'eyeshield-preload-dark.js',
  'eyeshield-preload-ultra.js',
  'eyeshield-preload-light.js',
  'twitch-adblock.js',
  'twitch-rewind.js',
  'twitch-vod-rewind.js',
  'cryptominer-detect.js',
  'search-junk.js',
  'search-loggers.js',
  'command-palette.js',
  'privacy-probe.js',
  'privacy-test.js',
  'mail-shield.js',
  'firewall.js',
  'content.min.js',
  'src/content.js',
  'tools/build-content.js',
  'tools/harden-static-dnr.js',
  'tools/build-grabber-rulepacks.js',
  'tools/check-security-posture.js',
  'tools/check-feeds.js',
  'tools/test-feed-check-coverage.js',
  'tools/test-memory-shield.js',
  'tools/test-download-guard.js',
  'tools/test-forced-downloads.js',
  'tools/test-download-auto-skip-intent.js',
  'tools/test-download-interruption-policy.js',
  'tools/test-download-early-pause.js',
  'tools/test-download-guard-hold.js',
  'tools/test-download-review-cleanup.js',
  'tools/test-download-trust-decision.js',
  'tools/test-download-hash-redirects.js',
  'tools/test-malware-hash-reload.js',
  'tools/test-download-threat-feeds.js',
  'tools/test-blocking-site-scope.js',
  'tools/test-infrastructure-threat-precedence.js',
  'tools/test-blocklist-shutdown-retry.js',
  'tools/test-trust-boundaries.js',
  'tools/harden-adshield-exceptions.js',
  'tools/test-reputation-bypass.js',
  'tools/test-download-review-format.js',
  'tools/test-extension-change-watch.js',
  'tools/test-extension-reputation.js',
  'tools/test-dynamic-registrations.js',
  'tools/test-consent-reject.js',
  'tools/test-consent-wall.js',
  'tools/test-update-guardian.js',
  'tools/test-list-source-breakdown.js',
  'tools/test-protection-count.js',
  'tools/test-engine-watchdog.js',
  'tools/test-file-access-guard.js',
  'tools/test-speech-guard.js',
  'tools/test-media-shield-presence.js',
  'tools/test-video-platform-compat.js',
  'tools/test-tracker-frame-guard.js',
  'tools/test-transport-shield.js',
  'tools/test-dns-rebind-guard.js',
  'tools/test-ip-classifier-agreement.js',
  'tools/test-webgpu-shield.js',
  'tools/test-webgl-saver.js',
  'tools/test-storage-access-guard.js',
  'tools/test-worker-realm-guard.js',
  'tools/test-keyboard-lock-guard.js',
  'tools/test-fingerprint-surfaces.js',
  'tools/test-fingerprint-media.js',
  'tools/test-fingerprint-adversarial.js',
  'tools/lib/fingerprint-adversarial-harness.js',
  'tools/browser-fingerprint-resistance.js',
  'tools/test-ghostery-performance.js',
  'tools/prepare-ghostery-performance.js',
  'tools/browser-ghostery-performance.js',
  'tools/browser-ghostery-performance-lifecycle.js',
  'tools/lib/ghostery-performance.js',
  'tools/lib/ghostery-performance-fixtures.js',
  'tools/lib/outbound-hosts.js',
  'tools/lib/outbound-inventory.js',
  'tools/build-outbound-inventory.js',
  'tools/browser-outbound-privacy.js',
  'tools/browser-uninstall-privacy.js',
  'tools/browser-site-recovery.js',
  'tools/test-outbound-inventory.js',
  'tools/test-site-recovery.js',
  'tools/test-feed-exceptions.js',
  'tools/test-app-impostors.js',
  'tools/test-fake-documents.js',
  'tools/test-remote-control-apps.js',
  'tools/test-app-links.js',
  'tools/test-ready-ticked.js',
  'tools/test-sign-in-codes.js',
  'tools/test-new-shops.js',
  'tools/test-countdown-timers.js',
  'tools/test-free-trials.js',
  'tools/test-google-prompt.js',
  'tools/test-subscriptions.js',
  'tools/test-hidden-style-script.js',
  'tools/test-covered-links.js',
  'tools/test-fake-file-lander.js',
  'tools/test-settings-during-save.js',
  'tools/test-permission-reset.js',
  'tools/test-privacy-erase-write.js',
  'tools/test-script-mode-order.js',
  'tools/test-payment-frame-origin.js',
  'tools/test-overlay-evidence.js',
  'tools/test-auto-skip-prefilter.js',
  'tools/test-background-scope.js',
  'tools/test-toast-mutes.js',
  'tools/test-toast-progress-frames.js',
  'tools/test-session-band-reads.js',
  'tools/test-tracker-cookie-rule.js',
  'tools/test-known-limits.js',
  'tools/test-extension-verdicts.js',
  'tools/browser-extension-security.js',
  'tools/test-privacy-disclosure.js',
  'tools/test-pwned-password-check.js',
  'tools/test-header-shield.js',
  'tools/test-xss-behavior-guard.js',
  'tools/test-xss-sink-cost.js',
  'tools/bench-xss-sinks.js',
  'tools/test-xss-event-boundary.js',
  'tools/test-clickfix-guard.js',
  'tools/test-scam-lock.js',
  'tools/test-feature-page-warnings.js',
  'tools/test-engine-config-ownership.js',
  'tools/test-engine-config-source.js',
  'tools/test-permission-chain-trust.js',
  'tools/test-optional-history-permission.js',
  'tools/test-warning-dialogs.js',
  'tools/test-redirect-chain-stop.js',
  'tools/test-download-site-page.js',
  'tools/test-download-site-return.js',
  'tools/test-protection-event-settings.js',
  'tools/test-badge-controls.js',
  'tools/test-badge-beacon-rules.js',
  'tools/test-badge-activity.js',
  'tools/test-badge-rule-actions.js',
  'tools/test-badge-menu-authority.js',
  'tools/test-badge-in-app-navigation.js',
  'tools/test-phishing-false-positives.js',
  'tools/test-phishing-differential.js',
  'tools/test-phishing-path-intent.js',
  'tools/test-tenant-brand-phishing.js',
  'tools/test-tweetfeed-fresh.js',
  'tools/test-element-picker.js',
  'tools/test-zapper-undo-all.js',
  'tools/test-zapper-real-input.js',
  'tools/test-engine-mutation-cost.js',
  'tools/test-ad-leftover-collapse.js',
  'tools/test-page-load-layout.js',
  'tools/test-overlay-classifier-cost.js',
  'tools/test-deamp-prefilter.js',
  'tools/test-engine-start-deferral.js',
  'tools/test-tracker-observer-filter.js',
  'tools/test-youtube-compat.js',
  'tools/test-learned-grabber-scope.js',
  'tools/test-manual-check-toast.js',
  'tools/test-manual-check-journal.js',
  'tools/test-link-check.js',
  'tools/test-store-candidate.js',
  'tools/test-store-rights.js',
  'tools/test-blocked-site-list.js',
  'tools/test-user-filters.js',
  'tools/test-network-logger.js',
  'tools/test-file-shield.js',
  'tools/test-mail-shield.js',
  'tools/test-firewall.js',
  'tools/test-firewall-semantics.js',
  'tools/test-extension-check.js',
  'tools/test-badge-yield.js',
  'tools/test-badge-lifecycle.js',
  'tools/test-media-scan-timing.js',
  'tools/test-autoplay-guard.js',
  'tools/test-hot-path-layout.js',
  'tools/test-user-blocklist.js',
  'tools/test-autofill-trap.js',
  'tools/test-search-result-warnings.js',
  'tools/test-link-ping-strip.js',
  'tools/test-history-url-clean.js',
  'tools/test-link-clean-navigation.js',
  'tools/test-bounce-purge.js',
  'tools/test-media-capability-fp.js',
  'tools/test-keyboard-shortcuts.js',
  'tools/test-privacy-test.js',
  'tools/test-command-palette.js',
  'tools/test-copy-clean-link.js',
  'tools/test-eyeshield-visited.js',
  'tools/test-eyeshield-readability.js',
  'tools/test-eyeshield-spotify.js',
  'tools/browser-eyeshield-spotify.js',
  'tools/test-eyeshield-yt-player.js',
  'tools/test-eyeshield-native-site-themes.js',
  'tools/test-eyeshield-preload-hint.js',
  'tools/test-eyeshield-profiles.js',
  'tools/test-protection-health.js',
  'tools/test-diagnostics-export.js',
  'tools/test-list-publisher-dates.js',
  'tools/test-health-extension-drop.js',
  'tools/test-twitch-adblock.js',
  'tools/test-spotify-adblock.js',
  'tools/lib/twitch-sim.js',
  'tools/test-twitch-breaks.js',
  'tools/test-twitch-second-line.js',
  'tools/test-twitch-rewind.js',
  'tools/test-twitch-rewind-dispose.js',
  'tools/test-twitch-vod-rewind.js',
  'tools/test-onboarding-bundles.js',
  'tools/serve-rewind-harness.js',
  'tools/test-runtime-idempotence.js',
  'tools/test-runtime-config-lifecycle.js',
  'tools/test-network-compatibility.js',
  'tools/test-smart-script-recovery.js',
  'tools/test-smart-script-own-zones.js',
  'tools/test-resource-saver-injection.js',
  'tools/test-script-popup-shield.js',
  'tools/test-frame-popup-backstop.js',
  'tools/test-page-notice-carry.js',
  'tools/test-site-compatibility.js',
  'tools/test-streaming-compatibility.js',
  'tools/test-honeytoken.js',
  'tools/test-prefetch-guard.js',
  'tools/test-token-exfil-trust.js',
  'tools/test-token-exfil-issued-links.js',
  'tools/test-sessionshield-requests.js',
  'tools/test-oauth-guard.js',
  'tools/test-cryptominer-guard.js',
  'tools/test-miner-realms.js',
  'tools/test-cert-guard-toctou.js',
  'tools/test-state-serialization.js',
  'tools/test-cold-start-state.js',
  'tools/test-p0-lifecycle-reconcile.js',
  'tools/test-download-ownership.js',
  'tools/test-bounded-fetch.js',
  'tools/test-instrumentation-hygiene.js',
  'tools/test-source-inventory.js',
  'tools/test-blocker-teardown.js',
  'tools/build-source-inventory.js',
  'tools/build-psl.js',
  'tools/build-idn-confusables.js',
  'tools/build-store-package.js',
  'tools/index-tree.js',
  'tools/test-safe-search.js',
  'tools/test-search-junk.js',
  'tools/test-insecure-login.js',
  'tools/test-session-score.js',
  'tools/test-settings-io.js',
  'tools/test-popup-config-merge.js',
  'tools/test-popup-scroll-memory.js',
  'tools/test-reputation-fetch.js',
  'tools/test-keyed-provider-consent.js',
  'tools/test-request-self-identification.js',
  'tools/test-shared-dom-watcher.js',
  'tools/test-popup-contrast.js',
  'tools/test-phishing-confidence.js',
  'tools/test-phishing-login-form.js',
  'tools/test-popup-search.js',
  'tools/test-theme.js',
  'tools/test-popup-labels.js',
  'tools/test-message-rate-limits.js',
  'tools/test-repair-honesty.js',
  'tools/test-engine-teardown.js',
  'tools/test-bridge-host-lists.js',
  'tools/test-login-age-offer.js',
  'tools/test-login-age-choice-worker.js',
  'tools/test-main-config-minimization.js',
  'tools/test-verification-compatibility.js',
  'tools/test-bridge-bounds.js',
  'tools/test-message-hardening.js',
  'tools/test-message-boundaries.js',
  'tools/test-history-modes.js',
  'tools/test-storage-inventory.js',
  'tools/test-private-network.js',
  'tools/test-remote-input-boundaries.js',
  'tools/test-feed-domain-validation.js',
  'tools/test-threatview-feed.js',
  'tools/test-list-refusal-isolation.js',
  'tools/test-secret-hygiene.js',
  'tools/test-history-privacy.js',
  'tools/test-privacy-data-erase.js',
  'tools/test-static-dnr-compatibility.js',
  'tools/test-grabber-switch-matrix.js',
  'tools/test-dnr-budget.js',
  'tools/test-dnr-atomic-replace.js',
  'tools/test-listener-census.js',
  'tools/test-silent-mode-roundtrip.js',
  'tools/test-health-tab-evidence.js',
  'tools/test-rule-cap-honesty.js',
  'tools/test-cold-wake-writes.js',
  'tools/test-dynamic-rule-reads.js',
  'tools/test-redirect-chain-mirror.js',
  'tools/test-feed-load-safety.js',
  'tools/test-nav-signal-forgery.js',
  'tools/test-redirect-interstitial-forgery.js',
  'tools/test-main-world-key-isolation.js',
  'tools/test-content-config-memo.js',
  'tools/test-logger-redaction.js',
  'tools/test-message-reachability.js',
  'tools/test-list-fetch-broker.js',
  'tools/test-cosmetic-parser-chunks.js',
  'tools/test-procedural-selectors.js',
  'tools/test-scriptlet-library.js',
  'tools/test-redirect-resources.js',
  'surrogates/analytics.js',
  'surrogates/adsbygoogle.js',
  'surrogates/facebook.js',
  'surrogates/publisher-tag.js',
  'surrogates/tag-manager.js',
  'surrogates/segment.js',
  'surrogates/adobe-launch.js',
  'surrogates/matomo.js',
  'surrogates/apstag.js',
  'surrogates/optimizely.js',
  'surrogates/urchin.js',
  'surrogates/onetrust.js',
  'tools/test-filter-catalog.js',
  'tools/test-filter-parsing-benchmark.js',
  'tools/test-filter-compilation.js',
  'tools/test-privacy-baseline.js',
  'tools/test-cname-protection.js',
  'tools/test-cname-catalog.js',
  'tools/test-badger-trained.js',
  'tools/test-list-domain-rules.js',
  'tools/test-history-retention.js',
  'tools/test-listener-registration.js',
  'tools/test-logger-batch-reset.js',
  'tools/test-x-compatibility.js',
  'tools/test-behavioral-false-positives.js',
  'tools/test-parked-lander-rules.js',
  'tools/test-filter-lists-dnr.js',
  'tools/test-filter-regressions.js',
  // Suites that existed but were never referenced here. They cover engine test-shim isolation,
  // guard lifecycle and re-injection, JSON-prune stacking, page ownership of closed-shadow UI,
  // worker/state recovery, quota pruning, engine start-up and cosmetic-feed provenance -- all
  // regression areas created by earlier fixes in this audit, and all previously unenforced.
  'tools/test-cosmetic-provenance.js',
  'tools/test-compat-host-scope.js',
  'tools/test-blocker-durability.js',
  'tools/test-warning-ownership.js',
  'tools/test-tracker-learner-trust.js',
  'tools/test-tracker-learner-auto.js',
  'tools/test-tracker-runtime-learning.js',
  'tools/test-first-party-ga.js',
  'tools/test-tracking-redirects.js',
  'tools/test-tracking-redirect-control.js',
  'tools/browser-tracking-redirects.js',
  'tools/browser-threatview-feed.js',
  'tracking-redirects.js',
  'tracking-redirect-page.js',
  'tools/browser-first-party-ga.js',
  'tools/test-tracker-evidence.js',
  'tools/test-tracker-evidence-corpus.js',
  'tools/test-tracker-sketch.js',
  'tools/build-tracker-network-data.js',
  'tools/bench-tracker-evidence.js',
  'tools/bench-tracker-sketch.js',
  'tools/browser-tracker-learning.js',
  'tools/browser-tracker-auto-learning.js',
  'tools/lib/tracker-learner-harness.js',
  'tracker-learner-utils.js',
  'tracker-network-data.js',
  'tracker-attribution.js',
  'identifier-detector.js',
  'background-identifiers.js',
  'consent-state.js',
  'tools/test-consent-early.js',
  'tools/test-consent-stress.js',
  'tools/browser-consent-stress.js',
  'privacy-signals.js',
  'cookie-access.js',
  'tools/test-frame-scope-disclosure.js',
  'tools/test-frame-credential-guard.js',
  'tools/test-site-identity.js',
  'tools/test-icann-boundaries.js',
  'tools/test-allowlist-public-suffixes.js',
  'tools/test-shared-host-exemptions.js',
  'tools/test-engine-coverage.js',
  'tools/test-tenant-isolation.js',
  'tools/test-tracker-learner-minimization.js',
  'tools/test-store-profile.js',
  'tools/test-location-site-exceptions.js',
  'tools/test-on-leave-durability.js',
  'tools/test-search-junk-seed.js',
  'tools/test-text-scan-scheduler.js',
  'tools/test-fingerprint-realm.js',
  'tools/test-fingerprint-early.js',
  'tools/test-client-hints-metadata.js',
  'tools/test-confirm-bait-linked-overlay.js',
  'tools/test-config-handshake-recovery.js',
  'tools/test-incognito-isolation.js',
  'tools/test-download-false-positives.js',
  'tools/test-cookie-cleaner.js',
  'tools/test-permission-sweep.js',
  'tools/test-default-agreement.js',
  'tools/test-device-access-guard.js',
  'tools/test-capability-guards.js',
  'tools/test-notification-guard.js',
  'tools/test-notification-center.js',
  'tools/test-system-notification-privacy.js',
  'tools/test-offscreen-lifecycle.js',
  'tools/test-fake-window-guard.js',
  'tools/test-fullscreen-guard.js',
  'tools/test-site-controls.js',
  'tools/test-site-dashboard-counts.js',
  'tools/test-site-dashboard-presentation.js',
  'tools/test-site-card-fold.js',
  'tools/test-arrange-drag.js',
  'tools/test-section-order.js',
  'tools/test-onboarding-site-card.js',
  'tools/test-popup-layout.js',
  'tools/test-onboarding-pin-guidance.js',
  'tools/test-onboarding-coverage.js',
  'tools/test-onboarding-motion.js',
  'tools/test-settings-change-log.js',
  'tools/test-settings-page.js',
  'tools/test-settings-rail-fold.js',
  'tools/test-security-scan-coverage.js',
  'tools/test-config-write-lock.js',
  'tools/test-browser-test-finish.js',
  'tools/test-browser-profile-cleanup.js',
  'tools/test-domain-index.js',
  'tools/bench-domain-index-memory.js',
  'tools/test-workflow-pinning.js',
  'tools/test-education-compat.js',
  'tools/config-write-harness.js',
  'tools/browser-config-race.js',
  'tools/browser-audit-highs.js',
  'tools/browser-audit-mediums.js',
  'tools/browser-element-zapper.js',
  'tools/browser-media-security.js',
  'tools/browser-badge-csp.js',
  'tools/browser-resource-saver.js',
  'tools/test-animated-image-saver.js',
  'tools/browser-engine-smoke.js',
  'tools/browser-download-hash-redirects.js',
  'tools/browser-forced-downloads.js',
  'tools/browser-reputation-bypass.js',
  'tools/browser-message-boundaries.js',
  'tools/browser-link-check.js',
  'tools/browser-adversarial-dnr.js',
  'tools/browser-history-modes.js',
  'tools/audit-message-boundaries.js',
  'tools/audit-storage.js',
  'tools/browser-runtime-smoke.js',
  'tools/browser-image-logger-loads.js',
  'tools/browser-grabber-switches.js',
  'tools/build-settings-data.js',
  'tools/test-toast-dedupe.js',
  'tools/test-download-links.js',
  'tools/release-changes.js',
  'tools/test-release-changes.js',
  'tools/test-health-honesty.js',
  'tools/test-eyeshield-fetch-scope.js',
  // Compares what the extension loads against what `git archive` ships. The staged store ZIP was
  // missing cosmetic-rules.json while every other check was green, because nothing compared them.
  'tools/test-package-completeness.js',
  'tools/test-engine-ambient.js',
  'tools/test-engine-startup.js',
  'tools/test-engine-block-scope.js',
  'tools/test-guard-lifecycle.js',
  'tools/test-json-prune-stacking.js',
  'tools/test-owned-ui.js',
  'tools/test-overlay-notice.js',
  'tools/test-context-checks.js',
  'tools/test-context-menu-actions.js',
  'tools/test-selected-text.js',
  'tools/test-notification-latency.js',
  'tools/browser-context-menu.js',
  'tools/test-stale-state.js',
  'tools/test-storage-prune-ladder.js',
  'tools/test-reconcile-one-list.js',
  'tools/test-reconcile-dnr-batch.js',
  'tools/test-detectability-budget.js',
  'tools/test-perf-profile.js',
  'tools/test-cold-wake-profile.js',
  'tools/test-cosmetic-cache-lifecycle.js',
  'tools/browser-cold-wake.js',
  'tools/perf-profile.js',
  // Shipped root scripts. Several of these were only ever parsed incidentally, by whichever
  // behavioral test happened to read them -- and a test that regex-reads a file has not parsed it.
  // A syntax error in any of them shipped without the gate noticing.
  'anti-redirect.js',
  'anti-adblock-shield.js',
  'fingerprint-early-on.js',
  'fingerprint-early-standard.js',
  'fingerprint-early-off.js',
  'engine-early-off.js',
  'hidden-style-early-off.js',
  'fingerprint-realm.js',
  'cert-error.js',
  'consent-ready.js',
  'consent-reject.js',
  'consent-wall.js',
  'domain-utils.js',
  'domain-utils-isolated.js',
  'engine-compat.js',
  'idn-utils.js',
  'psl-private.js',
  'build-profile.js',
  'build-update.js',
  'element-picker.js',
  'background-link-check.js',
  'link-check.js',
  'history.js',
  'allowlist.js',
  'hidden-elements.js',
  'logger.js',
  'file-shield.js',
  'network.js',
  'network-policy.js',
  'oauth-guard.js',
  'permission-chain.js',
  'redirect-warning.js',
  'download-site-blocked.js',
  'badge-controls.js',
  'protection-event-settings.js',
  'ip-logger-warning.js',
  'safe-browsing-block.js',
  'yt-adblock.js',
  'yt-adblock-pause.js',
  'resource-saver.js',
  'animated-image-saver.js',
  'spotify-adblock.js',
  'settings.js',
  'settings-data.js',
  'config-lock.js',
  'upgrade-config.js',
].forEach(checkSyntax);

[
  'manifest.json',
  'rules/rules.json',
  'rules/rules-grabber-resources.json',
  'rules/rules-grabber-navigation.json',
  'rules/rules-grabber-malware-navigation.json',
  'rules/rules-grabber-compat.json',
  'rules/rules-trackers.json',
  'rules/rules-easyprivacy.json',
  'rules/rules-easyprivacy-general.json',
  'rules/rules-cname.json',
  'rules/rules-badger.json',
  'first-party-sites.json',
  'rules/rules-adshield.json',
  'rules/rules-ubo-filters.json',
  'rules/rules-privacy-filters.json',
  'rules/rules-badware-filters.json',
  'curated-host-scopes.json',
  'rules/rules-spotify-media.json',
  'malware-hashes.json',
  'grabber-extra.json',
  'cryptominer-domains.json',
  'search-junk-domains.json',
  'supplemental-manifest.json',
  'extension-reputation.json',
].forEach(checkJson);

checkImports('background.js');
checkRuleCount('STATIC_RULE_COUNT', 'rules/rules.json');
checkRuleCount('ADSHIELD_STATIC_RULE_COUNT', 'rules/rules-adshield.json');
checkContentMinProvenance();
checkContentBuild();
checkCommand('front page document copies', ['tools/test-front-page-copies.js']);
checkCommand('security posture checks', ['tools/check-security-posture.js']);
checkCommand('README document links', ['tools/check-readme-doc-links.js']);
checkCommand('README link staging tests', ['tools/test-readme-doc-links.js']);
checkCommand('README control audit', ['tools/test-readme-control-audit.js']);
checkCommand('repository hygiene', ['tools/check-repository-hygiene.js']);
checkCommand('repository hygiene tests', ['tools/test-repository-hygiene.js']);
checkCommand('source bundle tests', ['tools/test-source-bundle.js']);
checkCommand('package performance budget', ['tools/check-performance-budget.js']);
checkCommand('performance budget tests', ['tools/test-performance-budget.js']);
checkCommand('memory shield tests', ['tools/test-memory-shield.js']);
checkCommand('static DNR hardening check', ['tools/harden-static-dnr.js', '--check']);
checkCommand('grabber rulepack split', ['tools/build-grabber-rulepacks.js', '--check']);
/* The local-only toast harness embeds engine code. Check freshness only when its page and builder are present; fresh clones
   and CI omit both. */
if (exists('tools/build-toast-harness.js') && exists('tools/toast-harness.html')) {
  checkCommand('toast harness matches the shipped toast block', ['tools/build-toast-harness.js', '--check']);
} else {
  console.log('[skip] toast harness is not present in this checkout');
}
checkCommand('static DNR compatibility tests', ['tools/test-static-dnr-compatibility.js']);
checkCommand('grabber switch matrix', ['tools/test-grabber-switch-matrix.js']);
checkCommand('image-logger protection tests', ['tools/test-image-logger-protection.js']);
checkCommand('DNR quota budgets', ['tools/test-dnr-budget.js']);
checkCommand('DNR atomic rule replacement tests', ['tools/test-dnr-atomic-replace.js']);
checkCommand('tabs.onUpdated listener census', ['tools/test-listener-census.js']);
checkCommand('Silent mode round-trip tests', ['tools/test-silent-mode-roundtrip.js']);
checkCommand('protection health tab-evidence tests', ['tools/test-health-tab-evidence.js']);
checkCommand('rule cap honesty tests', ['tools/test-rule-cap-honesty.js']);
checkCommand('cold-wake write tests', ['tools/test-cold-wake-writes.js']);
checkCommand('dynamic-rule read tests', ['tools/test-dynamic-rule-reads.js']);
checkCommand('redirect-chain mirror tests', ['tools/test-redirect-chain-mirror.js']);
checkCommand('feed load safety tests', ['tools/test-feed-load-safety.js']);
checkCommand('feed domain validation tests', ['tools/test-feed-domain-validation.js']);
checkCommand('feed shared-platform and oisd tests', ['tools/test-feed-shared-platforms.js']);
checkCommand('De-AMP default and loop guard tests', ['tools/test-deamp-default.js']);
checkCommand('social embed guard tests', ['tools/test-social-embed-guard.js']);
checkCommand('Google sign in handoff tests', ['tools/test-google-signin-handoff.js']);
checkCommand('fingerprint shield tests', ['tools/test-fingerprint-shield.js']);
checkCommand('referrer cap tests', ['tools/test-referrer-cap.js']);
checkCommand('OneTrust local answer tests', ['tools/test-onetrust-answer.js']);
checkCommand('OneTrust popup preferences tests', ['tools/test-onetrust-popup-preferences.js']);
checkCommand('measured CNAME tracker tests', ['tools/test-measured-cname-trackers.js']);
checkCommand('content build comment stripping tests', ['tools/test-build-content-comments.js']);
checkCommand('engine early off tests', ['tools/test-engine-early-off.js']);
checkCommand('compatibility exception registry tests', ['tools/test-compat-exceptions.js']);
checkCommand('ThreatView feed integration tests', ['tools/test-threatview-feed.js']);
checkCommand('feed reachability coverage', ['tools/test-feed-check-coverage.js']);
checkCommand('navigation signal forgery tests', ['tools/test-nav-signal-forgery.js']);
checkCommand('redirect interstitial forgery tests', ['tools/test-redirect-interstitial-forgery.js']);
checkCommand('MAIN-world key isolation and signed signal tests', ['tools/test-main-world-key-isolation.js']);
checkCommand('content config memo tests', ['tools/test-content-config-memo.js']);
checkCommand('logger redaction tests', ['tools/test-logger-redaction.js']);
checkCommand('message reachability tests', ['tools/test-message-reachability.js']);
checkCommand('list fetch broker tests', ['tools/test-list-fetch-broker.js']);
checkCommand('history retention tests', ['tools/test-history-retention.js']);
checkCommand('listener registration tests', ['tools/test-listener-registration.js']);
checkCommand('logger batch reset tests', ['tools/test-logger-batch-reset.js']);
checkCommand('bridge payload bound tests', ['tools/test-bridge-bounds.js']);
checkCommand('bridge host list tests', ['tools/test-bridge-host-lists.js']);
checkCommand('login age offer tests', ['tools/test-login-age-offer.js']);
checkCommand('login age choice worker tests', ['tools/test-login-age-choice-worker.js']);
checkCommand('MAIN config minimization tests', ['tools/test-main-config-minimization.js']);
checkCommand('hostile message hardening tests', ['tools/test-message-hardening.js']);
checkCommand('message trust boundary tests', ['tools/test-message-boundaries.js']);
checkCommand('history storage mode tests', ['tools/test-history-modes.js']);
checkCommand('storage inventory tests', ['tools/test-storage-inventory.js']);
checkCommand('private network boundary tests', ['tools/test-private-network.js']);
checkCommand('remote input boundary tests', ['tools/test-remote-input-boundaries.js']);
checkCommand('message rate limit tests', ['tools/test-message-rate-limits.js']);
checkCommand('secret hygiene tests', ['tools/test-secret-hygiene.js']);
checkCommand('history privacy tests', ['tools/test-history-privacy.js']);
checkCommand('Header Shield tests', ['tools/test-header-shield.js']);
checkCommand('Fraud-vendor script tests', ['tools/test-fraud-vendor-scripts.js']);
checkCommand('Fake Window scan-cost tests', ['tools/test-fake-window-scan-cost.js']);
checkCommand('Eye Shield site-split tests', ['tools/test-eyeshield-site-split.js']);
checkCommand('Eye Shield preload-hint tests', ['tools/test-eyeshield-preload-hint.js']);
checkCommand('Eye Shield site-profile tests', ['tools/test-eyeshield-profiles.js']);
checkCommand('Engine allowlist honesty tests', ['tools/test-engine-allowlist-honesty.js']);
checkCommand('Logger reconnect tests', ['tools/test-logger-reconnect.js']);
checkCommand('Script Drift storage tests', ['tools/test-script-drift-storage.js']);
checkCommand('Script Drift page load tests', ['tools/test-script-drift-page-loads.js']);
checkCommand('Permission justification tests', ['tools/test-permission-justification.js']);
checkCommand('Optional history permission tests', ['tools/test-optional-history-permission.js']);
checkCommand('XSS Behavior Guard tests', ['tools/test-xss-behavior-guard.js']);
checkCommand('XSS sink cost tests', ['tools/test-xss-sink-cost.js']);
checkCommand('XSS event-boundary tests', ['tools/test-xss-event-boundary.js']);
checkCommand('ClickFix guard tests', ['tools/test-clickfix-guard.js']);
checkCommand('Scam Lock tests', ['tools/test-scam-lock.js']);
checkCommand('feature page warning tests', ['tools/test-feature-page-warnings.js']);
checkCommand('runtime config lifecycle tests', ['tools/test-runtime-config-lifecycle.js']);
checkCommand('network compatibility tests', ['tools/test-network-compatibility.js']);
checkCommand('Smart Script Shield recovery tests', ['tools/test-smart-script-recovery.js']);
checkCommand('Smart Script Shield own CDN folder tests', ['tools/test-smart-script-own-zones.js']);
checkCommand('site compatibility tests', ['tools/test-site-compatibility.js']);
checkCommand('streaming compatibility tests', ['tools/test-streaming-compatibility.js']);
checkCommand('token destination trust tests', ['tools/test-token-exfil-trust.js']);
checkCommand('token guard issued-link tests', ['tools/test-token-exfil-issued-links.js']);
checkCommand('SessionShield request interception tests', ['tools/test-sessionshield-requests.js']);
checkCommand('OAuth guard tests', ['tools/test-oauth-guard.js']);
checkCommand('cryptominer guard tests', ['tools/test-cryptominer-guard.js']);
checkCommand('miner MAIN/ISOLATED realm tests', ['tools/test-miner-realms.js']);
checkCommand('certificate guard navigation tests', ['tools/test-cert-guard-toctou.js']);
checkCommand('state serialization tests', ['tools/test-state-serialization.js']);
checkCommand('cold-start state tests', ['tools/test-cold-start-state.js']);
checkCommand('P0 lifecycle reconcile tests', ['tools/test-p0-lifecycle-reconcile.js']);
{
  const firefoxTest = resolveOptionalFirefoxTest({
    hasTest: exists('tools/test-build-firefox.js'),
    hasBuilder: exists('tools/build-firefox.js'),
  });
  if (firefoxTest.action === 'run') {
    if (firefoxTest.required) console.log('[ok] Firefox release validation requested; builder and tests present');
    checkSyntax('tools/test-build-firefox.js');
    checkCommand('Firefox build tests', ['tools/test-build-firefox.js']);
  } else if (firefoxTest.action === 'fail') {
    fail(firefoxTest.reason);
  } else {
    console.log(firefoxTest.message);
  }
}
checkCommand('download ownership tests', ['tools/test-download-ownership.js']);
checkCommand('bounded fetch tests', ['tools/test-bounded-fetch.js']);
checkCommand('instrumentation hygiene tests', ['tools/test-instrumentation-hygiene.js']);
checkCommand('source inventory is current', ['tools/build-source-inventory.js', '--check']);
checkCommand('source inventory tests', ['tools/test-source-inventory.js']);
checkCommand('blocker teardown tests', ['tools/test-blocker-teardown.js']);
checkCommand('SafeSearch enforcement tests', ['tools/test-safe-search.js']);
checkCommand('search-junk marker tests', ['tools/test-search-junk.js']);
checkCommand('search-loggers.js is current against rules/rules.json', ['tools/build-search-loggers.js', '--check']);
checkCommand('session security scoring tests', ['tools/test-session-score.js']);
checkCommand('insecure sign-in guard tests', ['tools/test-insecure-login.js']);
checkCommand('settings export/import tests', ['tools/test-settings-io.js']);
checkCommand('popup config merge tests', ['tools/test-popup-config-merge.js']);
checkCommand('popup scroll memory tests', ['tools/test-popup-scroll-memory.js']);
checkCommand('reputation fetch tests', ['tools/test-reputation-fetch.js']);
checkCommand('keyed provider consent tests', ['tools/test-keyed-provider-consent.js']);
checkCommand('request self-identification tests', ['tools/test-request-self-identification.js']);
checkCommand('shared DOM watcher tests', ['tools/test-shared-dom-watcher.js']);
checkCommand('popup contrast tests', ['tools/test-popup-contrast.js']);
checkCommand('popup settings-search tests', ['tools/test-popup-search.js']);
checkCommand('shared extension theme tests', ['tools/test-theme.js']);
checkCommand('popup label tests', ['tools/test-popup-labels.js']);
checkCommand('verification compatibility tests', ['tools/test-verification-compatibility.js']);
checkCommand('download guard tests', ['tools/test-download-guard.js']);
checkCommand('forced download protection tests', ['tools/test-forced-downloads.js']);
checkCommand('download auto-skip intent tests', ['tools/test-download-auto-skip-intent.js']);
checkCommand('download interruption policy tests', ['tools/test-download-interruption-policy.js']);
checkCommand('download early-pause tests', ['tools/test-download-early-pause.js']);
checkCommand('download guard hold tests', ['tools/test-download-guard-hold.js']);
checkCommand('download flagged-page tests', ['tools/test-download-flagged-pages.js']);
checkCommand('bare IP program guard tests', ['tools/test-ip-program-guard.js']);
checkCommand('feed IP address tests', ['tools/test-tweetfeed-ip-feed.js']);
checkCommand('download bare IP hidden program tests', ['tools/test-download-bare-ip-hidden.js']);
checkCommand('consent scan cost tests', ['tools/test-consent-scan-cost.js']);
checkCommand('clipboard swap tests', ['tools/test-clipboard-swap.js']);
checkCommand('phishing address tests', ['tools/test-phishing-url-feed.js']);
checkCommand('feed provenance tests', ['tools/test-feed-provenance.js']);
checkCommand('CNN stream tests', ['tools/test-cnn-stream.js']);
checkCommand('release signing tests', ['tools/test-release-signing.js']);
checkCommand('CRX packing tests', ['tools/test-build-crx.js']);
checkCommand('gate runner tests', ['tools/test-gate-runner.js']);
checkCommand('download review cleanup tests', ['tools/test-download-review-cleanup.js']);
checkCommand('download trust decision tests', ['tools/test-download-trust-decision.js']);
checkCommand('download hash redirect tests', ['tools/test-download-hash-redirects.js']);
checkCommand('malware hash reload tests', ['tools/test-malware-hash-reload.js']);
checkCommand('download threat feed tests', ['tools/test-download-threat-feeds.js']);
checkCommand('blocking site scope tests', ['tools/test-blocking-site-scope.js']);
checkCommand('infrastructure threat precedence tests', ['tools/test-infrastructure-threat-precedence.js']);
checkCommand('blocklist shutdown retry tests', ['tools/test-blocklist-shutdown-retry.js']);
checkCommand('trust boundary contracts', ['tools/test-trust-boundaries.js']);
checkCommand('packaged ad exception authority', ['tools/harden-adshield-exceptions.js', '--check']);
checkCommand('reputation navigation grant tests', ['tools/test-reputation-bypass.js']);
checkCommand('download review formatting tests', ['tools/test-download-review-format.js']);
checkCommand('extension change watcher tests', ['tools/test-extension-change-watch.js']);
checkCommand('extension reputation tests', ['tools/test-extension-reputation.js']);
checkCommand('dynamic registration tests', ['tools/test-dynamic-registrations.js']);
checkCommand('repair honesty tests', ['tools/test-repair-honesty.js']);
checkCommand('engine teardown tests', ['tools/test-engine-teardown.js']);
checkCommand('consent reject tests', ['tools/test-consent-reject.js']);
checkCommand('consent wall tests', ['tools/test-consent-wall.js']);
checkCommand('Update Guardian tests', ['tools/test-update-guardian.js']);
checkCommand('blocklist source breakdown tests', ['tools/test-list-source-breakdown.js']);
checkCommand('WardenOne build update tests', ['tools/test-build-update.js']);
checkCommand('saved-profile config migration tests', ['tools/test-upgrade-config.js']);
checkCommand('protection count tests', ['tools/test-protection-count.js']);
checkCommand('engine watchdog tests', ['tools/test-engine-watchdog.js']);
checkCommand('file access guard tests', ['tools/test-file-access-guard.js']);
checkCommand('speech guard tests', ['tools/test-speech-guard.js']);
checkCommand('Media Shield presence tests', ['tools/test-media-shield-presence.js']);
checkCommand('Video platform compatibility tests', ['tools/test-video-platform-compat.js']);
checkCommand('tracker frame guard tests', ['tools/test-tracker-frame-guard.js']);
checkCommand('transport shield tests', ['tools/test-transport-shield.js']);
checkCommand('DNS rebind guard tests', ['tools/test-dns-rebind-guard.js']);
checkCommand('DNS filtering result tests', ['tools/test-dns-filtering.js']);
checkCommand('IP classifier agreement tests', ['tools/test-ip-classifier-agreement.js']);
checkCommand('WebGPU shield tests', ['tools/test-webgpu-shield.js']);
checkCommand('WebGL Resource Saver tests', ['tools/test-webgl-saver.js']);
checkCommand('storage access guard tests', ['tools/test-storage-access-guard.js']);
checkCommand('worker realm guard tests', ['tools/test-worker-realm-guard.js']);
checkCommand('keyboard lock guard tests', ['tools/test-keyboard-lock-guard.js']);
checkCommand('fingerprint surface tests', ['tools/test-fingerprint-surfaces.js']);
checkCommand('fingerprint media selection', ['tools/test-fingerprint-media.js']);
checkCommand('Script Shield mode ordering', ['tools/test-script-mode-order.js']);
checkCommand('payment frame origin tests', ['tools/test-payment-frame-origin.js']);
checkCommand('overlay evidence tests', ['tools/test-overlay-evidence.js']);
checkCommand('auto-skip prefilter tests', ['tools/test-auto-skip-prefilter.js']);
checkCommand('background scope tests', ['tools/test-background-scope.js']);
checkCommand('toast mute tests', ['tools/test-toast-mutes.js']);
checkCommand('toast progress frame tests', ['tools/test-toast-progress-frames.js']);
checkCommand('session band read tests', ['tools/test-session-band-reads.js']);
checkCommand('tracker cookie rule tests', ['tools/test-tracker-cookie-rule.js']);
checkCommand('known limit tripwires', ['tools/test-known-limits.js']);
checkCommand('extension verdict tests', ['tools/test-extension-verdicts.js']);
// Previously orphaned suites. All eight passed when run by hand, which was precisely the danger:
// the source was fine, so nothing drew attention to the fact that nothing was checking it.
checkCommand('engine ambient tests', ['tools/test-engine-ambient.js']);
checkCommand('engine start-up tests', ['tools/test-engine-startup.js']);
checkCommand('engine block scope tests', ['tools/test-engine-block-scope.js']);
checkCommand('guard lifecycle tests', ['tools/test-guard-lifecycle.js']);
checkCommand('JSON-prune stacking tests', ['tools/test-json-prune-stacking.js']);
checkCommand('owned-UI tests', ['tools/test-owned-ui.js']);
checkCommand('overlay notice tests', ['tools/test-overlay-notice.js']);
checkCommand('stale-state tests', ['tools/test-stale-state.js']);
checkCommand('storage prune ladder tests', ['tools/test-storage-prune-ladder.js']);
checkCommand('cosmetic provenance tests', ['tools/test-cosmetic-provenance.js']);
checkCommand('cosmetic source chunk tests', ['tools/test-cosmetic-parser-chunks.js']);
checkCommand('procedural selector tests', ['tools/test-procedural-selectors.js']);
checkCommand('scriptlet library tests', ['tools/test-scriptlet-library.js']);
checkCommand('redirect resources match their generator', ['tools/build-redirect-resources.js', '--check']);
checkCommand('$redirect and $csp tests', ['tools/test-redirect-resources.js']);
checkCommand('filter list catalog tests', ['tools/test-filter-catalog.js']);
checkCommand('filter parsing benchmark tests', ['tools/test-filter-parsing-benchmark.js']);
checkCommand('filter compilation tests', ['tools/test-filter-compilation.js']);
checkCommand('privacy baseline tests', ['tools/test-privacy-baseline.js']);
checkCommand('review archive boundary tests', ['tools/test-review-archive.js']);
checkCommand('protection ownership contracts', ['tools/test-protection-contracts.js']);
checkCommand('release review tests', ['tools/test-release-review.js']);
checkCommand('CNAME compilation work bounds', ['tools/test-cname-compilation-cost.js']);
checkCommand('Ghostery baseline provenance', ['tools/test-ghostery-baseline.js']);
checkCommand('tracker attribution data parity', ['tools/build-tracker-catalog.js', '--check']);
checkCommand('tracker attribution boundaries', ['tools/test-tracker-attribution.js']);
checkCommand('adaptive identifier evidence', ['tools/test-identifier-detector.js']);
checkCommand('consent outcome verification', ['tools/test-consent-outcomes.js']);
checkCommand('consent early answer tests', ['tools/test-consent-early.js']);
checkCommand('consent stress regressions', ['tools/test-consent-stress.js']);
checkCommand('GPC surface parity', ['tools/test-privacy-signals.js']);
checkCommand('frame cookie access', ['tools/test-cookie-access.js']);
if (process.env.WARDENONE_RELEASE_REPORT) {
  checkCommand('native release acceptance', ['tools/summarize-release-rematch.js', process.env.WARDENONE_RELEASE_REPORT]);
}
checkCommand('CNAME protection tests', ['tools/test-cname-protection.js']);
checkCommand('tracker cookie isolation tests', ['tools/test-tracker-cookie-isolation.js']);
checkCommand('CNAME mapping source parity', ['tools/build-cname-data.js', '--check']);
checkCommand('CNAME catalog tests', ['tools/test-cname-catalog.js']);
checkCommand('Privacy Badger trained list source parity', ['tools/build-badger-dnr.js', '--check']);
checkCommand('EasyPrivacy general collector rules match their pinned source', ['tools/build-easyprivacy-general-dnr.js', '--check']);
checkCommand('EasyPrivacy general collector rule tests', ['tools/test-easyprivacy-general.js']);
checkCommand('uBlock and EasyPrivacy filter rules match their pinned source', ['tools/build-filter-lists-dnr.js', '--check']);
checkCommand('uBlock and EasyPrivacy filter rule tests', ['tools/test-filter-lists-dnr.js']);
checkCommand('filter weaknesses from the uBlock Origin Lite 1v1 stay fixed', ['tools/test-filter-regressions.js']);
checkCommand('trained tracker coverage tests', ['tools/test-badger-trained.js']);
checkCommand('downloaded list rules', ['tools/test-list-domain-rules.js']);
checkCommand('site-compatibility host scope tests', ['tools/test-compat-host-scope.js']);
checkCommand('blocker durability tests', ['tools/test-blocker-durability.js']);
checkCommand('warning ownership tests', ['tools/test-warning-ownership.js']);
checkCommand('tracker learner trust tests', ['tools/test-tracker-learner-trust.js']);
checkCommand('automatic tracker learning tests', ['tools/test-tracker-learner-auto.js']);
checkCommand('trusted runtime tracker learning tests', ['tools/test-tracker-runtime-learning.js']);
checkCommand('first-party Google Analytics rules', ['tools/test-first-party-ga.js']);
checkCommand('tracking redirect resolution', ['tools/test-tracking-redirects.js']);
checkCommand('tracking redirect authority', ['tools/test-tracking-redirect-control.js']);
checkCommand('tracker network data parity', ['tools/build-tracker-network-data.js', '--check']);
checkCommand('tracker evidence tests', ['tools/test-tracker-evidence.js']);
checkCommand('fingerprint consistency tests', ['tools/test-fingerprint-consistency.js']);
checkCommand('fingerprint adversarial tests', ['tools/test-fingerprint-adversarial.js']);
checkCommand('matched Ghostery performance tests', ['tools/test-ghostery-performance.js']);
checkCommand('outbound inventory parity', ['tools/build-outbound-inventory.js', '--check']);
checkCommand('outbound privacy inventory tests', ['tools/test-outbound-inventory.js']);
checkCommand('privacy erase write-boundary tests', ['tools/test-privacy-erase-write.js']);
checkCommand('client rectangle cache tests', ['tools/test-client-rect-cache.js']);
checkCommand('live-site readiness tests', ['tools/test-real-site-readiness.js']);
checkCommand('tracker sketch tests', ['tools/test-tracker-sketch.js']);
checkCommand('tracker evidence corpus tests', ['tools/test-tracker-evidence-corpus.js']);
checkCommand('frame scope disclosure tests', ['tools/test-frame-scope-disclosure.js']);
checkCommand('frame credential guard tests', ['tools/test-frame-credential-guard.js']);
checkCommand('shared-host site identity tests', ['tools/test-site-identity.js']);
checkCommand('ICANN site boundaries', ['tools/test-icann-boundaries.js']);
checkCommand('public-suffix allowlist boundaries', ['tools/test-allowlist-public-suffixes.js']);
checkCommand('shared-host exemption boundaries', ['tools/test-shared-host-exemptions.js']);
checkCommand('hosted page engine coverage', ['tools/test-engine-coverage.js']);
checkCommand('psl-private.js is well-formed and current', ['tools/build-psl.js', '--check']);
checkCommand('UTS #39 IDN confusable data is well-formed and current', ['tools/build-idn-confusables.js', '--check']);
checkCommand('tenant isolation tests', ['tools/test-tenant-isolation.js']);
checkCommand('tracker learner minimization tests', ['tools/test-tracker-learner-minimization.js']);
checkCommand('the Store package profile, guards and record agree', ['tools/build-store-package.js', '--check']);
checkCommand('Store profile tests', ['tools/test-store-profile.js']);
checkCommand('location site exception tests', ['tools/test-location-site-exceptions.js']);
checkCommand('on-leave durability tests', ['tools/test-on-leave-durability.js']);
checkCommand('search-junk seed tests', ['tools/test-search-junk-seed.js']);
checkCommand('text-scan scheduler tests', ['tools/test-text-scan-scheduler.js']);
checkCommand('incognito isolation tests', ['tools/test-incognito-isolation.js']);
checkCommand('download false-positive tests', ['tools/test-download-false-positives.js']);
checkCommand('cookie cleaner tests', ['tools/test-cookie-cleaner.js']);
checkCommand('privacy cleaner wiring tests', ['tools/test-privacy-cleaner-wiring.js']);
checkCommand('privacy data inspection and erase tests', ['tools/test-privacy-data-erase.js']);
checkCommand('warning page secret tests', ['tools/test-warning-page-secrets.js']);
checkCommand('reconcile honesty tests', ['tools/test-reconcile-honesty.js']);
checkCommand('reconciler one-list tests', ['tools/test-reconcile-one-list.js']);
checkCommand('reconciler DNR batching tests', ['tools/test-reconcile-dnr-batch.js']);
checkCommand('detectability budget', ['tools/test-detectability-budget.js']);
// The release performance profile harness (PERF-12). Its browser-driving half needs Edge and minutes;
// the gate checks its statistics, pages, report and fail-closed rules, and that a profile of the
// candidate exists in docs/perf and was produced with the extension actually loaded.
checkCommand('performance profile harness', ['tools/test-perf-profile.js']);
checkCommand('cold-wake profile harness', ['tools/test-cold-wake-profile.js']);
checkCommand('cosmetic cache lifecycle', ['tools/test-cosmetic-cache-lifecycle.js']);
checkCommand('frame ClickFix tests', ['tools/test-frame-clickfix.js']);
checkCommand('fingerprint realm tests', ['tools/test-fingerprint-realm.js']);
checkCommand('early fingerprint registration', ['tools/test-fingerprint-early.js']);
checkCommand('Client Hints metadata tests', ['tools/test-client-hints-metadata.js']);
checkCommand('confirm-bait linked overlay tests', ['tools/test-confirm-bait-linked-overlay.js']);
checkCommand('config handshake recovery tests', ['tools/test-config-handshake-recovery.js']);
checkCommand('Store asset tests', ['tools/test-store-assets.js']);
checkCommand('frame-aware init tests', ['tools/test-frame-aware-init.js']);
checkCommand('user-rule honesty tests', ['tools/test-user-rules-honesty.js']);
checkCommand('URL minimization tests', ['tools/test-url-minimization.js']);
checkCommand('MAIN-world authority tests', ['tools/test-main-world-authority.js']);
checkCommand('tracker learner consent tests', ['tools/test-tracker-learner-consent.js']);
checkCommand('settings round-trip tests', ['tools/test-settings-roundtrip.js']);
checkCommand('master switch tests', ['tools/test-master-switch.js']);
checkCommand('site override scope tests', ['tools/test-site-override-scope.js']);
checkCommand('toolbar icon tests', ['tools/test-toolbar-icon.js']);
checkCommand('popup page status tests', ['tools/test-popup-page-status.js']);
checkCommand('guided site recovery tests', ['tools/test-site-recovery.js']);
checkCommand('feed exception tests', ['tools/test-feed-exceptions.js']);
checkCommand('fake download site tests', ['tools/test-app-impostors.js']);
checkCommand('fake document tests', ['tools/test-fake-documents.js']);
checkCommand('remote control app tests', ['tools/test-remote-control-apps.js']);
checkCommand('app link tests', ['tools/test-app-links.js']);
checkCommand('ready ticked tests', ['tools/test-ready-ticked.js']);
checkCommand('sign in code tests', ['tools/test-sign-in-codes.js']);
checkCommand('new shop tests', ['tools/test-new-shops.js']);
checkCommand('countdown timer tests', ['tools/test-countdown-timers.js']);
checkCommand('free trial tests', ['tools/test-free-trials.js']);
checkCommand('Google sign in popup tests', ['tools/test-google-prompt.js']);
checkCommand('subscription reminder tests', ['tools/test-subscriptions.js']);
checkCommand('hidden style script tests', ['tools/test-hidden-style-script.js']);
checkCommand('covered link tests', ['tools/test-covered-links.js']);
checkCommand('fake file page tests', ['tools/test-fake-file-lander.js']);
checkCommand('settings during a rule save tests', ['tools/test-settings-during-save.js']);
checkCommand('permission sweep tests', ['tools/test-permission-sweep.js']);
checkCommand('device access guard tests', ['tools/test-device-access-guard.js']);
checkCommand('notification guard tests', ['tools/test-notification-guard.js']);
checkCommand('Notification Center tests', ['tools/test-notification-center.js']);
checkCommand('system notification privacy tests', ['tools/test-system-notification-privacy.js']);
checkCommand('offscreen document lifecycle tests', ['tools/test-offscreen-lifecycle.js']);
checkCommand('capability guard tests', ['tools/test-capability-guards.js']);
checkCommand('fake-window guard tests', ['tools/test-fake-window-guard.js']);
checkCommand('full-screen guard tests', ['tools/test-fullscreen-guard.js']);
checkCommand('site control tests', ['tools/test-site-controls.js']);
checkCommand('site dashboard count tests', ['tools/test-site-dashboard-counts.js']);
checkCommand('site dashboard presentation tests', ['tools/test-site-dashboard-presentation.js']);
checkCommand('site card fold tests', ['tools/test-site-card-fold.js']);
checkCommand('arrange drag tests', ['tools/test-arrange-drag.js']);
checkCommand('section order persistence tests', ['tools/test-section-order.js']);
checkCommand('onboarding site card tests', ['tools/test-onboarding-site-card.js']);
checkCommand('popup layout tests', ['tools/test-popup-layout.js']);
checkCommand('onboarding pin guidance tests', ['tools/test-onboarding-pin-guidance.js']);
checkCommand('onboarding feature coverage tests', ['tools/test-onboarding-coverage.js']);
checkCommand('onboarding motion cost tests', ['tools/test-onboarding-motion.js']);
checkCommand('settings change log tests', ['tools/test-settings-change-log.js']);
checkCommand('settings-data.js is current with the popup and the worker', ['tools/build-settings-data.js', '--check']);
checkCommand('Settings page tests', ['tools/test-settings-page.js']);
checkCommand('Settings side-card fold tests', ['tools/test-settings-rail-fold.js']);
checkCommand('security scan coverage tests', ['tools/test-security-scan-coverage.js']);
checkCommand('config write lock tests', ['tools/test-config-write-lock.js']);
checkCommand('browser test finish guard tests', ['tools/test-browser-test-finish.js']);
checkCommand('browser profile cleanup tests', ['tools/test-browser-profile-cleanup.js']);
checkCommand('workflow action pinning tests', ['tools/test-workflow-pinning.js']);
checkCommand('education site compatibility tests', ['tools/test-education-compat.js']);
checkCommand('toast dedupe tests', ['tools/test-toast-dedupe.js']);
checkCommand('download link tests', ['tools/test-download-links.js']);
checkCommand('release change notes tests', ['tools/test-release-changes.js']);
checkCommand('health honesty tests', ['tools/test-health-honesty.js']);
checkCommand('EyeShield fetch scope tests', ['tools/test-eyeshield-fetch-scope.js']);
checkCommand('engine config ownership tests', ['tools/test-engine-config-ownership.js']);
checkCommand('engine config source tests', ['tools/test-engine-config-source.js']);
checkCommand('content storage boundary tests', ['tools/test-content-storage-boundary.js']);
checkCommand('package completeness tests', ['tools/test-package-completeness.js']);
checkCommand('privacy disclosure contract', ['tools/test-privacy-disclosure.js']);
checkCommand('permission-chain trust tests', ['tools/test-permission-chain-trust.js']);
checkCommand('warning dialog tests', ['tools/test-warning-dialogs.js']);
checkCommand('redirect chain stop tests', ['tools/test-redirect-chain-stop.js']);
checkCommand('download site page tests', ['tools/test-download-site-page.js']);
checkCommand('download site return tests', ['tools/test-download-site-return.js']);
checkCommand('protection event ownership tests', ['tools/test-protection-event-settings.js']);
checkCommand('badge protection controls tests', ['tools/test-badge-controls.js']);
checkCommand('saved badge beacon rules tests', ['tools/test-badge-beacon-rules.js']);
checkCommand('badge activity tests', ['tools/test-badge-activity.js']);
checkCommand('badge rule action tests', ['tools/test-badge-rule-actions.js']);
checkCommand('badge menu authority tests', ['tools/test-badge-menu-authority.js']);
checkCommand('badge actions after in-app navigation tests', ['tools/test-badge-in-app-navigation.js']);
checkCommand('warning accessibility tests', ['tools/test-warning-accessibility.js']);
checkCommand('phishing false-positive tests', ['tools/test-phishing-false-positives.js']);
checkCommand('phishing differential tests', ['tools/test-phishing-differential.js']);
checkCommand('phishing path-intent tests', ['tools/test-phishing-path-intent.js']);
checkCommand('tenant brand phishing tests', ['tools/test-tenant-brand-phishing.js']);
checkCommand('TweetFeed fresh refresh tests', ['tools/test-tweetfeed-fresh.js']);
checkCommand('behavioral false-positive tests', ['tools/test-behavioral-false-positives.js']);
checkCommand('google cleanup tests', ['tools/test-google-cleanup.js']);
checkCommand('payment card guard tests', ['tools/test-payment-card-guard.js']);
checkCommand('clean copy tests', ['tools/test-clean-copy.js']);
checkCommand('IP privacy tests', ['tools/test-ip-privacy.js']);
checkCommand('honeytoken tests', ['tools/test-honeytoken.js']);
checkCommand('prefetch guard tests', ['tools/test-prefetch-guard.js']);
checkCommand('location guard tests', ['tools/test-location-guard.js']);
checkCommand('supplemental list tests', ['tools/test-supplemental-lists.js']);
checkCommand('shared domain index tests', ['tools/test-domain-index.js']);
checkCommand('list integrity enforcement tests', ['tools/test-list-integrity-enforcement.js']);
checkCommand('one refused feed does not hold the others back', ['tools/test-list-refusal-isolation.js']);
checkCommand('list publisher date tests', ['tools/test-list-publisher-dates.js']);
checkCommand('adult gate tests', ['tools/test-adult-gate.js']);
checkCommand('EyeShield readability tests', ['tools/test-eyeshield-readability.js']);
checkCommand('EyeShield Spotify control contrast', ['tools/test-eyeshield-spotify.js']);
checkCommand('EyeShield YouTube player tests', ['tools/test-eyeshield-yt-player.js']);
checkCommand('EyeShield native site theme tests', ['tools/test-eyeshield-native-site-themes.js']);
checkCommand('EyeShield visited-link tests', ['tools/test-eyeshield-visited.js']);
checkCommand('phishing confidence tests', ['tools/test-phishing-confidence.js']);
checkCommand('phishing sign in form tests', ['tools/test-phishing-login-form.js']);
checkCommand('default agreement tests', ['tools/test-default-agreement.js']);
checkCommand('pwned password check tests', ['tools/test-pwned-password-check.js']);
checkCommand('element picker tests', ['tools/test-element-picker.js']);
checkCommand('Zapper Undo all after in-app navigation tests', ['tools/test-zapper-undo-all.js']);
checkCommand('Zapper acts only on real input tests', ['tools/test-zapper-real-input.js']);
checkCommand('engine mutation cost tests', ['tools/test-engine-mutation-cost.js']);
checkCommand('ad leftover collapse tests', ['tools/test-ad-leftover-collapse.js']);
checkCommand('page load layout tests', ['tools/test-page-load-layout.js']);
checkCommand('overlay cleaner reads text only for boxes it can hide', ['tools/test-overlay-classifier-cost.js']);
checkCommand('de AMP link check skips only links that cannot be AMP', ['tools/test-deamp-prefilter.js']);
checkCommand('engine start sweeps wait for the page to parse', ['tools/test-engine-start-deferral.js']);
checkCommand('tracker learner hears the same requests without a long URL filter', ['tools/test-tracker-observer-filter.js']);
checkCommand('YouTube compatibility-pause tests', ['tools/test-youtube-compat.js']);
checkCommand('learned grabber scope tests', ['tools/test-learned-grabber-scope.js']);
checkCommand('manual check toast tests', ['tools/test-manual-check-toast.js']);
checkCommand('manual check journal tests', ['tools/test-manual-check-journal.js']);
checkCommand('contextual link check tests', ['tools/test-link-check.js']);
checkCommand('Store candidate attestation tests', ['tools/test-store-candidate.js']);
checkCommand('Store release gate tests', ['tools/test-store-release-gate.js']);
checkCommand('Store rights gate tests', ['tools/test-store-rights.js']);
checkCommand('blocked site list tests', ['tools/test-blocked-site-list.js']);
checkCommand('user filter rules and custom lists', ['tools/test-user-filters.js']);
checkCommand('network logger', ['tools/test-network-logger.js']);
checkCommand('file shield', ['tools/test-file-shield.js']);
checkCommand('mail shield', ['tools/test-mail-shield.js']);
checkCommand('site firewall', ['tools/test-firewall.js']);
checkCommand('firewall decision semantics', ['tools/test-firewall-semantics.js']);
checkCommand('check an extension', ['tools/test-extension-check.js']);
checkCommand('badge yields to page controls', ['tools/test-badge-yield.js']);
checkCommand('badge survives page updates', ['tools/test-badge-lifecycle.js']);
checkCommand('media scan timing', ['tools/test-media-scan-timing.js']);
checkCommand('autoplay guard tests', ['tools/test-autoplay-guard.js']);
checkCommand('hot path layout', ['tools/test-hot-path-layout.js']);
checkCommand('user blocklist', ['tools/test-user-blocklist.js']);
checkCommand('autofill trap', ['tools/test-autofill-trap.js']);
checkCommand('search-result warnings', ['tools/test-search-result-warnings.js']);
checkCommand('link ping strip', ['tools/test-link-ping-strip.js']);
checkCommand('history url clean', ['tools/test-history-url-clean.js']);
checkCommand('link cleaning on navigation', ['tools/test-link-clean-navigation.js']);
checkCommand('bounce purge', ['tools/test-bounce-purge.js']);
checkCommand('media capability fingerprinting', ['tools/test-media-capability-fp.js']);
checkCommand('keyboard shortcuts', ['tools/test-keyboard-shortcuts.js']);
checkCommand('privacy self-test', ['tools/test-privacy-test.js']);
checkCommand('command palette', ['tools/test-command-palette.js']);
checkCommand('copy clean link tests', ['tools/test-copy-clean-link.js']);
checkCommand('right-click context checks', ['tools/test-context-checks.js']);
checkCommand('right-click action and clipboard boundaries', ['tools/test-context-menu-actions.js']);
checkCommand('selected text security checks', ['tools/test-selected-text.js']);
checkCommand('notification latency and lookup progress', ['tools/test-notification-latency.js']);
checkCommand('protection health tests', ['tools/test-protection-health.js']);
checkCommand('diagnostics export tests', ['tools/test-diagnostics-export.js']);
checkCommand('build identity tests', ['tools/test-build-identity.js']);
checkCommand('health card extension-note tests', ['tools/test-health-extension-drop.js']);
checkCommand('Twitch adblock tests', ['tools/test-twitch-adblock.js']);
checkCommand('Spotify adblock tests', ['tools/test-spotify-adblock.js']);
checkCommand('Spotify media redirect tests', ['tools/test-spotify-media-dnr.js']);
checkCommand('parked-lander rule tests', ['tools/test-parked-lander-rules.js']);
checkCommand('Spotify silent media asset', ['tools/build-spotify-media.js', '--check']);
for (const part of ['1/3', '2/3', '3/3']) checkCommand('Twitch ad break tests ' + part, ['tools/test-twitch-breaks.js', '--part', part]);
checkCommand('Twitch second connection tests', ['tools/test-twitch-second-line.js']);
checkCommand('Twitch rewind tests', ['tools/test-twitch-rewind.js']);
checkCommand('Twitch rewind dispose tests', ['tools/test-twitch-rewind-dispose.js']);
checkCommand('Twitch VOD rewind tests', ['tools/test-twitch-vod-rewind.js']);
checkCommand('onboarding bundle tests', ['tools/test-onboarding-bundles.js']);
checkCommand('runtime idempotence tests', ['tools/test-runtime-idempotence.js']);
checkCommand('anti redirect tests', ['tools/test-anti-redirect.js']);
checkCommand('frame-driven redirect tests', ['tools/test-frame-redirect-guard.js']);
checkCommand('frame popup backstop tests', ['tools/test-frame-popup-backstop.js']);
checkCommand('page notice carry-over tests', ['tools/test-page-notice-carry.js']);
checkCommand('targeted ad resource notice tests', ['tools/test-targeted-ad-notices.js']);
checkCommand('beacon logging tests', ['tools/test-beacon-logging.js']);
checkCommand('clear-on-leave tests', ['tools/test-clear-on-leave.js']);
checkCommand('permission reset tests', ['tools/test-permission-reset.js']);
checkCommand('script/ad popup shield tests', ['tools/test-script-popup-shield.js']);
checkCommand('X compatibility tests', ['tools/test-x-compatibility.js']);
checkCommand('YouTube adblock tests', ['tools/test-yt-adblock.js']);
checkCommand('Resource Saver media tests', ['tools/test-resource-saver.js']);
checkCommand('Resource Saver injection tests', ['tools/test-resource-saver-injection.js']);
checkCommand('Animated image saver tests', ['tools/test-animated-image-saver.js']);
checkCommand('YouTube prune tests', ['tools/test-yt-prune.js']);

// Coverage meta-checks (M15): discover scripts/suites from the filesystem and require each
// to be covered or explicitly excluded. A second manual inventory would drift too.
const gateSource = read('tools/check-maintainability.js') || '';

// Count suites only when checkCommand executes them; appearing in the syntax inventory is insufficient.
{
  const onDisk = fs.readdirSync('tools')
    .filter((f) => /^test-.*\.js$/.test(f))
    .map((f) => 'tools/' + f);
  const executed = new Set([...gateSource.matchAll(/checkCommand\([^\n]*?\[\s*'(tools\/test-[^']+\.js)'/g)].map((m) => m[1]));
  const orphans = onDisk.filter((f) => !executed.has(f));
  if (orphans.length) {
    fail('test suites the gate never runs: ' + orphans.join(', '));
  } else {
    console.log('[ok] every tools/test-*.js is run by the gate (' + onDisk.length + ' suites)');
  }
}

// Syntax-check every tools/*.js through Node's CommonJS wrapper, including builders and newly added tools.
{
  const vm = require('vm');
  const files = fs.readdirSync('tools').filter((f) => /\.js$/.test(f)).map((f) => 'tools/' + f);
  const broken = [];
  for (const file of files) {
    const source = read(file);
    if (source === null || source === undefined) {
      broken.push(file + ': unreadable');
      continue;
    }
    try {
      new vm.Script('(function (exports, require, module, __filename, __dirname) {' +
        String(source).replace(/^#![^\n]*/, '') + '\n})', { filename: file });
    } catch (error) {
      broken.push(file + ': ' + String((error && error.message) || error));
    }
  }
  if (broken.length) {
    fail('tools that do not parse: ' + broken.join('; '));
  } else {
    console.log('[ok] every tools/*.js parses (' + files.length + ' files)');
  }
}

// Shipped root JavaScript that is never syntax-checked. content.min.js is generated and gets its
// own provenance and build checks; everything else must be parsed here.
{
  const GENERATED = new Set(['content.min.js', 'content-deferred.min.js']);
  const shipped = fs.readdirSync('extension')
    .filter((f) => /\.js$/.test(f) && !GENERATED.has(f));
  const unchecked = shipped.filter((f) => !gateSource.includes("'" + f + "'"));
  if (unchecked.length) {
    fail('shipped scripts with no syntax check: ' + unchecked.join(', '));
  } else {
    console.log('[ok] every shipped root script is syntax-checked (' + shipped.length + ' files)');
  }
}

// Every content script the manifest actually loads must be one of the files above. A script can be
// shipped, listed in the manifest, and still never parsed here if it lives outside the repo root.
{
  let manifest = null;
  try { manifest = JSON.parse(read('manifest.json') || '{}'); } catch (_) {}
  const declared = new Set();
  for (const entry of (manifest && manifest.content_scripts) || []) {
    for (const file of entry.js || []) declared.add(file);
  }
  const missing = [...declared].filter((f) => f !== 'content.min.js' && f !== 'content-deferred.min.js' && !gateSource.includes("'" + f + "'"));
  if (missing.length) {
    fail('manifest content scripts with no syntax check: ' + missing.join(', '));
  } else {
    console.log('[ok] every manifest content script is syntax-checked (' + declared.size + ' declared)');
  }
}

// Source encoding hygiene (L24): detect UTF-8 misread as Windows-1252 by constructing the byte mapping.
// Do not paste corrupt examples into this file; the check scans its own source.
{
  // CP1252 high range 0x80-0xBF. 0x81/0x8D/0x8F/0x90/0x9D are unmapped and cannot appear.
  const CP1252_HIGH = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ'
    + '‘’“”•–—˜™š›œžŸ'
    + ' ¡¢£¤¥¦§¨©ª«¬­®¯'
    + '°±²³´µ¶·¸¹º»¼½¾¿';
  const MOJIBAKE = new RegExp('[\\u00C0-\\u00DF][' + CP1252_HIGH.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&') + ']');

  const files = [...new Set([...fs.readdirSync('extension'), ...fs.readdirSync('.')])]
    .filter((f) => /\.(js|json|html|css|md)$/.test(f) && exists(f))
    .concat(fs.readdirSync('tools').filter((f) => /\.js$/.test(f)).map((f) => 'tools/' + f))
    .concat(exists('src/content.js') ? ['src/content.js'] : []);

  const offenders = [];
  for (const file of files) {
    const buf = fs.readFileSync(at(file));
    if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) { offenders.push(file + ' (UTF-8 BOM)'); continue; }
    const hit = MOJIBAKE.exec(buf.toString('utf8'));
    if (hit) offenders.push(file + ' (mojibake ' + JSON.stringify(hit[0]) + ')');
  }
  if (offenders.length) fail('source encoding: ' + offenders.join(', '));
  else console.log('[ok] no shipped text file carries a BOM or mojibake (' + files.length + ' files)');
}

console.log('[info] background.js lines=' + lineCount('background.js'));
console.log('[info] background-startup.js lines=' + lineCount('background-startup.js'));
console.log('[info] background-memory.js lines=' + lineCount('background-memory.js'));
console.log('[info] background-downloads.js lines=' + lineCount('background-downloads.js'));

{
  const missing = [...ALONE_SUITES, ...FIRST_SUITES].filter((file) => !queuedSuites.some((suite) => suite.args[0] === file));
  if (missing.length) fail('suites scheduled alone or first that the gate no longer runs: ' + missing.join(', '));
}

const gateJobs = defaultJobs();
console.log('[info] running ' + queuedSuites.length + ' suites, ' + gateJobs + ' at a time, then '
  + queuedSuites.filter((suite) => suite.alone).length + ' timing suites on their own');
runSuites(queuedSuites, { cwd: ROOT, jobs: gateJobs }).then((results) => {
  queuedSuites.forEach((suite, i) => {
    const res = results[i];
    if (res.code !== 0) fail(suite.label + ' failed: ' + (res.stderr || res.stdout || '').trim());
    else console.log('[ok] ' + suite.label);
  });

  warnings.forEach((message) => console.warn('[warn] ' + message));

  /* exitCode rather than exit(), so piped output is never cut short. */
  if (failures.length) {
    failures.forEach((message) => console.error('[fail] ' + message));
    process.exitCode = 1;
    return;
  }

  console.log('[ok] maintainability checks passed');
}).catch((error) => {
  console.error('[fail] the suite runner stopped: ' + String((error && error.stack) || error));
  process.exitCode = 1;
});

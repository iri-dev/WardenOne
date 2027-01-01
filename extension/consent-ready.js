/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne */
/* Registered by the worker only where Auto Reject Consent is on, so its presence lets consent-reject.js
   answer without waiting for the settings. Where it is missing, that script waits for them. */
(function () {
  'use strict';
  window.__wardenOneConsentReady = 1;
  if (typeof window.__wardenOneConsentArm === 'function') window.__wardenOneConsentArm();
})();

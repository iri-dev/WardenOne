/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* Tells a buyer when the shop's address was registered recently. Off until someone turns it on, because the age comes
   from an outside registry. The page asks only at a basket, a checkout or an Add to basket press. */

const NEW_SHOP_DAYS = 180;
const NEW_SHOP_LOG_MS = 12 * 60 * 60 * 1000;
const NEW_SHOP_LOGGED = new Map();
/* Shops everyone knows need no lookup. */
const KNOWN_SHOPS = /(?:^|\.)(?:amazon|ebay|etsy|walmart|target|bestbuy|costco|ikea|argos|tesco|asda|sainsburys|johnlewis|currys|boots|asos|zalando|shein|temu|aliexpress|apple|microsoft|google|samsung|nike|adidas|hm|zara|uniqlo|next|macys|homedepot|lowes|wayfair|newegg|steampowered|booking|airbnb|expedia|ticketmaster|otto|bol|allegro|mercadolibre|flipkart|rakuten)\.(?:com|net|org|de|fr|es|it|nl|pl|se|ca|in|(?:co|com|org)\.[a-z]{2})$/;

/* A known registration date stays true, so an old shop is never looked up twice. */
async function rememberedShopAge(reg) {
  const stored = await localGet(DOMAIN_AGE_CACHE_KEY);
  const hit = stored && stored[DOMAIN_AGE_CACHE_KEY] && stored[DOMAIN_AGE_CACHE_KEY][reg];
  const created = hit && hit.result && Date.parse(hit.result.created);
  return Number.isFinite(created) ? Math.max(0, Math.floor((Date.now() - created) / 86400000)) : null;
}

async function handleNewShop(sender) {
  const host = urlHost(sender.url || sender.tab.url);
  const stored = await localGet('wardenone_config');
  const cfg = Object.assign({}, DEFAULT_CONFIG, (stored && stored.wardenone_config) || {});
  /* The age cache is written to disk, so a private window is never looked up. */
  if (cfg.newShopWarning !== true || sender.tab.incognito || !host || !fakeFileSwitchOn(cfg, 'newShopWarning', [host])) return { ok: false };
  const reg = registrableDomainBg(host);
  if (!reg || KNOWN_SHOPS.test(reg)) return { ok: true, isNew: false };
  let ageDays = await rememberedShopAge(reg);
  if (ageDays === null) {
    const age = await lookupDomainAge(host, cfg);
    if (!age || !age.ok || !Number.isFinite(age.ageDays)) return { ok: false };
    ageDays = age.ageDays;
  }
  if (ageDays >= NEW_SHOP_DAYS) return { ok: true, isNew: false };
  const now = Date.now();
  if (now - (NEW_SHOP_LOGGED.get(reg) || 0) > NEW_SHOP_LOG_MS) {
    NEW_SHOP_LOGGED.set(reg, now);
    if (NEW_SHOP_LOGGED.size > 200) NEW_SHOP_LOGGED.delete(NEW_SHOP_LOGGED.keys().next().value);
    queueHistory({ type: 'warned_new_shop', detail: { domain: reg, ageDays }, url: 'https://' + host, at: now });
  }
  return { ok: true, isNew: true, domain: reg, ageDays };
}

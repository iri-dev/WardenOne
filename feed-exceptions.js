/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* Real sites that two crowd kept feeds list by mistake. Reviewed 26 December 2026; evidence in
   docs/security-feed-exceptions.md. Nothing here allows a site: other feeds can still block it. */
const WARDENONE_FEED_EXCEPTIONS = (() => {
  const names = (text) => new Set(text.trim().split(/\s+/));
  /* Whole companies: the name and everything under it. */
  const COMPANIES = names(`
    google.com youtube.com gmail.com doubleclick.net bing.com microsoft.com live.com office.com office365.us outlook.com
    msn.com linkedin.com apple.com icloud.com yahoo.com amazon.com amazon.co.uk ebay.com walmart.com rakuten.co.jp
    facebook.com instagram.com whatsapp.com twitter.com x.com t.co reddit.com discord.com discord.gg telegram.org t.me
    tiktok.com pinterest.com snapchat.com twitch.tv soundcloud.com spotify.com netflix.com wikipedia.org mozilla.org
    cloudflare.com paypal.com stripe.com adobe.com dropbox.com zoom.us slack.com github.com gitlab.com openai.com chatgpt.com
    duckduckgo.com brave.com baidu.com qq.com 163.com yandex.ru yandex.com mail.ru vk.com naver.com oraclecloud.com
    cisco.com mimecast.com proofpoint.com urldefense.com urldefense.us rs6.net govdelivery.com awstrack.me cleverreach.com
    kochava.com locaweb.com.br pcloud.com forticloud.com helpshift.com ey.com roche.com mattel.com berkeley.edu usp.br hln.be
    chosun.com magazineluiza.com.br bbc.co.uk bbc.com cnn.com nytimes.com theguardian.com
    metamask.io metamask.com coinbase.com binance.com kraken.com opensea.io uniswap.org ledger.com trezor.io phantom.app
    phantom.com trustwallet.com etherscan.io coingecko.com coinmarketcap.com coinpaprika.com walletconnect.com solana.com
    ethereum.org bitcoin.org bitshares.org multichain.org velodrome.finance reclaimprotocol.org`);
  const EXACT = {
    /* Shared hosting, free address and short link services, whose tenants stay blockable, and hacked or misreported sites. */
    'https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json': names(`
      share.google r2.dev tw1.ru beget.tech great-site.net totalh.net kinsta.cloud dynssl.com dumb1.com zyns.com xxuz.com
      cloudflare-ipfs.com cf-ipfs.com is.gd wp.me tiny.cc qrco.de tr.ee lnks.gd magic.ly bitly.ws lc.cx snip.ly spoo.me
      lihi2.me jii.li zpr.io test.com dr.com apkpure.net apkcombo.com inews.co.uk digiday.com robbreport.com printify.com
      boundhub.com dirtyship.com manysex.com videomanysex.com pinkoi.com ipb.ac.id lejanbrand.com greenworkstools.com
      bobmarley.com justingredients.com musical-artifacts.com mindtheg.com ighome.com planful.com mindsetworks.com userlist.com
      future-processing.com pinkun.com lesoirdalgerie.com leighjournal.co.uk meetbeagle.com builderallwppro.com moodle.academy
      cutterandsquidge.com thetwentyminutevc.com polarpro.com oro-express.es collaborativesolutions.com wondrhealth.com
      iaincurup.ac.id aauekpoma.edu.ng acuitytrading.com bayamjewelry.com cahema.pe figi.nl mohanfoundation.org
      spracheundwissen.com black-up.kr imarket.by`),
    /* Real programs and an old help site that FMHY advises against, which is not the same as malware. */
    'https://raw.githubusercontent.com/fmhy/FMHYFilterlist/main/filterlist-basic-domains.txt': names(`
      utorrent.com bittorrent.com bitcomet.com frostwire.com bitlord.com limewire.com iobit.com totalav.com help.totalav.com
      pcprotect.com ccm.net downloads.digitaltrends.com`),
  };
  return {
    has(url, listed) {
      const exact = EXACT[url];
      if (!exact) return false;
      const host = String(listed || '').toLowerCase().replace(/^www\./, '');
      if (exact.has(host)) return true;
      for (let h = host; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) if (COMPANIES.has(h)) return true;
      return false;
    },
  };
})();
if (typeof module !== 'undefined') module.exports = WARDENONE_FEED_EXCEPTIONS;

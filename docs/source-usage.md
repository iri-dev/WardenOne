# Protection source usage

WardenOne downloads the feeds you have switched on straight into your own browser and works
through them there. The extension never bundles or mirrors those raw feeds.

The [source inventory](source-inventory.json) records each feed's exact address, the terms that
apply to it, any written permission, its attribution and where it came from at build time. I
keep its input in [source-licensing.json](source-licensing.json), and the
[packaged notices](../THIRD_PARTY_NOTICES.html) carry the upstream credits and the license texts
they require.

WardenOne relies on published licenses and the written permissions I have on record. Their
conditions still apply: attribution, share alike terms, and OpenPhish's request that its feed is
downloaded directly from GitHub. None of these permissions grant access to anyone's API, and none
of them allow mirroring a raw feed.

## Phishing Army

PhishStats and urlscan gave written permission for the free extension to use their contributions
through the Phishing Army feed for local blocking. The [README](../README.md) includes the
linked credit PhishStats asked for. The inventory records when to contact each provider again.

## An open question about flinteger

flinteger includes Phishing Army in its own combined feed. The urlscan reply covers the use of
the Phishing Army feed described in my request. The inventory keeps PA-1 open for the separate
flinteger feed, so the store rights check still blocks submission.

## Rebuilding the inventory

```powershell
& "C:\Program Files\nodejs\node.exe" tools/build-source-inventory.js
& "C:\Program Files\nodejs\node.exe" tools/build-source-inventory.js --check
& "C:\Program Files\nodejs\node.exe" tools/check-store-rights.js
```

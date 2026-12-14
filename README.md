# 海藻精通 · Seaweed Extract Guide · Panduan Ekstrak Rumpai Laut

An offline guide for farmers on seaweed extract: which growth stage to use it in (durian first, plus oil palm, other fruit trees, vegetables and paddy), when to pause or skip it, how much to put in each tank (过山泵, knapsack or drone), what not to mix it with, how to read the label of a seaweed blend (seaweed with added amino acids or trace elements), and where seaweed comes from and how extracts are made. 中文 (default) / English / Malay. Every claim links to its source.

Live: https://stanleywoosweeleong.github.io/SeaweedGuide/

## Files
- `index.html` – the whole app (text, drawings, logic)
- `sw.js` – offline cache that updates itself
- `manifest.webmanifest` (own id `/SeaweedGuide/`), `icons/seaweed-guide-*`, `screenshots/`, `og.png` – install icons, install screenshots and WhatsApp preview picture
- `sw.js` – offline copy; looks only in its own cache (`seaweedguide-shell`) and its own folder, so it never touches the other apps on this address
- `2026-1214_seaweed-guide.html` – dated copy of this version
- `tests/calc.test.js` – calculator checks, not part of the app; run `node tests/calc.test.js` before pushing a change to the calculator

## After every change
Just push. There is no version number to bump. GitHub Pages takes a minute or two to publish; installed copies open instantly from the saved version and show a "new version is ready" bar with a Refresh button once the new `index.html` has been downloaded.

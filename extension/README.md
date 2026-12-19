# Verity browser extension

Shows how a product holds up after a year or two while you're on a shop's page, instead of launch-week stars.

- **On supported shops** (Amazon, Flipkart, Croma, Reliance Digital, Myntra, IKEA, Wakefit, Best Buy and others, listed in `manifest.json`): if the page is one product's page and Verity tracks that product, a small pill appears in the bottom-right corner, e.g. "90% would buy again after 2 years". Tap it for the card: still use it, major problems, would buy again, and how many owners answered. When there's no match, nothing appears.
- **Toolbar button, on any site**: checks the page you're on only when you click it, and has a search box.
- **Brand-new models** show "Too new to trust" rather than guessed numbers.

Works in Chrome, Edge, Brave and other Chromium browsers, and Firefox 121+ (Manifest V3).

## Install for testing

1. Start the app: `node server.js` (it listens on http://localhost:4173, which the extension uses by default).
2. **Chrome / Edge / Brave:** open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked**, and choose this `extension` folder.
3. **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and choose `extension/manifest.json`.
4. Open a product page on a supported shop, or click the toolbar button anywhere.

With the sample data, try searching the popup for "Sitwell Ergo Chair" or "Kettlewise Air Fryer". The sample data includes 10 real products (MacBook, Sony WH-1000XM4 and others), so their real shop pages can match too. Their numbers are made up, so the pill and card mark them **Simulated** beside the numbers.

## Pointing it at the live app

Open the extension's **Settings** (from the popup, or the browser's extension menu) and enter the live address, e.g. `https://verity.example`. The browser asks you to allow that one address. `http://` is only accepted for localhost. The same page has the switch for showing the card by itself on shops; when it's off, the extension only checks when you click it.

Before publishing to the Chrome Web Store or Firefox Add-ons, change the default address in `background.js`, `popup.js` and `options.js`, and the `host_permissions` in `manifest.json`, to the live address.

## Privacy

- Only the **product name** as the page shows it is sent, to the app address you set. Never the page address, your browsing, cookies or your account.
- Shop pages never talk to the app directly; the extension's background worker does the lookup and keeps results for 10 minutes.
- The app doesn't store lookups, and gives them no cookie. It allows 120 lookups a minute per network.
- On sites outside the shop list, the extension does nothing until you click its button.

## Files

- `manifest.json`: permissions and supported shops.
- `extract.js`: finds the product name on the page (structured product data first, then known shop layouts, then page info).
- `content.js`: shows the pill and card on shop pages, inside a closed shadow root so the shop's styles can't break it and it can't break the shop.
- `card.js`: builds the card; everything from the server is escaped.
- `background.js`: does the lookups.
- `popup.*`, `options.*`: toolbar popup and settings.
- `make-icons.js`: redraws `icons/` (`node extension/make-icons.js`).

The matching itself is in `lib/match.js` on the server. It needs the brand and the model words to match (so "Tidewave Lite" doesn't show "Tidewave Pro" numbers), and shows nothing when two products tie.

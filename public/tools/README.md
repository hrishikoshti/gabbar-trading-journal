# Chill Space feeds

The frontend reads `public/data/chill.json`. It refreshes the display when the tab becomes visible and checks the file every ten minutes. The timestamp is the oldest successful source refresh. If the updater stops, the app labels the saved edition after one hour. Current topics use the Indian calendar day. Market and company headlines expire after seven days.

From the project directory, use Node 22 or newer and curl.

- Run `node public/tools/refresh-chill.mjs` for one update.
- Run `node public/tools/refresh-chill.mjs --watch` to refresh immediately and every 30 minutes while the process is open. Stop it with Ctrl+C.

The helper is independent of the journal server. It does not autostart with the app or after a reboot. When deploying static assets elsewhere, copy the refreshed JSON to the same location on the web host.

Spotify provides playlist metadata. JustWatch supplies Indian streaming charts. Trends24 and Google Trends supply current topics and article links. Mint and The Economic Times supply financial headlines. The updater keeps the last successful result for a source if a request fails.

The browser matches open tickers and common company names locally. A symbol can have no matching headline. Its TradingView link opens the company news page. A custom ticker may need a company alias in `public/js/widgets.js`.


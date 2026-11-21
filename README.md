# ECLIPSE · Command Center

Private control center for the ECLIPSE Messenger bot.

## Run

```bash
npm install
npm run dev
```

Configure:

```env
VITE_ECLIPSE_API_URL=https://your-eclipse-bot.onrender.com
VITE_TEST_BOT_SECURITY_API_URL=https://your-test-bot.onrender.com
```

The dashboard key is kept in browser session storage for the active session.

## Render

Build:

```bash
npm install && npm run build
```

Start:

```bash
npm start
```

## ECLIPSE Anti-Fork Security

The Security section connects directly to the original Test Bot 2.0 license authority. It does not route license operations through the main Hev Abi bot.

Set `VITE_TEST_BOT_SECURITY_API_URL` to the original Test Bot service URL, or enter that URL in the Security panel. The panel also requires the Test Bot's private `ECLIPSE_DASHBOARD_API_KEY`, entered at runtime and held in browser session storage.

The Test Bot owner service must be configured with `ECLIPSE_LICENSE_SERVER_MODE=true`, an Ed25519 `ECLIPSE_LICENSE_PRIVATE_KEY`, and a persistent `ECLIPSE_SECURITY_DATA_DIR`. Client installations receive only the matching public key. Never put the signing private key in this dashboard or its Vite environment variables.

## Meetroom links

- Open `/gmeet` to convert an existing Google Meet URL or meeting code into a branded Meetroom link.
- Shared links use the `/xxx-xxxx-xxx` route and open a Meetroom join page before continuing to Google Meet.
- The Meetroom page does not create meetings; create the meeting in Google Meet first.
- The Node server serves per-link Open Graph metadata for Meetroom routes and proxies `/api/*` to `ECLIPSE_BACKEND_ORIGIN` (default: the existing Mess Bot API).
- Existing dashboard/photo-capture routes are preserved: `/` and `/capture` remain photo capture, and `/dashboard` remains the ECLIPSE dashboard.

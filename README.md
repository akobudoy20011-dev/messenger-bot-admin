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


## Support Bot workspace

The Support Bot page talks to the isolated `mess-bot-support` service, not the main bot API. Set `VITE_SUPPORT_API_URL` to that service's HTTPS base URL. The page asks for `SUPPORT_ADMIN_API_KEY` at runtime and keeps it only in the current browser session; do not put the admin key in a `VITE_*` environment variable or commit it.

The configuration page supports Hev's numeric user ID, allowed group thread IDs, editable hype lines, reaction emojis, cooldown, and an hourly message cap. This is configuration only: the support service's live Messenger adapter is not yet implemented, and saving settings does not start a worker or send messages.

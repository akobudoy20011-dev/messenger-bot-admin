# ECLIPSE · Command Center

Private control center for the ECLIPSE Messenger bot.

## Run

```bash
npm install
npm run dev
```

Configure the dashboard service with one API URL per independent bot service:

```env
VITE_BOT_A_API=https://mess-bot-l9zm.onrender.com
VITE_BOT_B_API=https://your-bot-b-api.onrender.com
```

Replace the Bot B placeholder with the URL of the second **mess-bot API service**, not the dashboard frontend URL. Each Render bot service must run the compatible `mess-bot` backend and use its own dashboard API key and Messenger session. For strong data isolation, give each bot service its own `DATABASE_URL` as well as unique `ECLIPSE_DASHBOARD_API_KEY` and `ECLIPSE_SESSION_ENCRYPTION_KEY` values. Sharing one database can still share legacy dashboard data/settings unless the backend queries are explicitly account-scoped. The dashboard key is kept in browser session storage separately for each bot.

## Render

Build:

```bash
npm install && npm run build
```

Start:

```bash
npm start
```

# Zicon Web

Web app for **Zicon**, a live crypto charting terminal.

> This page describes the technical architecture of Zicon for public readers. It does not cover deployment, credentials or internal configuration.

## The three repositories

| Repo | Role |
|---|---|
| [ZICON-API](https://github.com/varmaManish/ZICON-API) | REST API: accounts, saved layouts and drawings, price history, plan limits, administration |
| [ZICON-SERVICE](https://github.com/varmaManish/ZICON-SERVICE) | Market data: the ingestor and the live WebSocket gateway |
| [ZICON-WEB](https://github.com/varmaManish/ZICON-WEB) | Web app: landing page, charting terminal, account pages, admin |

## System overview

```
 Binance (REST + WebSocket)
          |
          v
 +----------------------+   closed candles    +----------------+
 |  ZICON-SERVICE       | ------------------> |  PostgreSQL    |
 |  ingestor            |                     +----------------+
 |                      |   live bar, quotes  +----------------+
 |                      | ------------------> |  Redis         |
 +----------------------+                     +----------------+
          |                                          |
          | price ticks (pub/sub)                    | tickets, limits
          v                                          |
 +----------------------+   WebSocket         +------+---------+
 |  ZICON-SERVICE       | ------------------> |                |
 |  live gateway        | <------------------ |   ZICON-WEB    |
 +----------------------+   subscribe         |   (browser)    |
                                              |                |
 +----------------------+   HTTPS + JWT       |                |
 |  ZICON-API           | <------------------ |                |
 |  REST + background   | ------------------> |                |
 |  jobs                |   history, account  +----------------+
 +----------------------+   layouts, drawings
```

## Design decisions

- **Live prices bypass the API.** Ticks go from the ingestor through Redis to the gateway and straight to the browser. The API serves history and account data, so a busy API cannot slow the live chart.
- **Open candles live in Redis, closed candles in Postgres.** A candle is written to the database about a second after it closes, with an upsert so repeats are harmless. If the ingestor stops, it backfills the gap from the exchange on restart.
- **One ingestor leads at a time.** A leader lock in Redis lets a standby take over without duplicating writes.
- **A rolling 24-hour window.** The database stays small. A scheduled job clears older candles in batches.
- **Single-use WebSocket tickets.** The browser asks the API for a short-lived ticket and presents it to the gateway once. The gateway never calls the API or the database.
- **Plan limits are enforced on the server.** Timeframes, drawings, indicators and live streams are limited by plan in the API and the gateway, not only in the interface.
- **Per-account data isolation.** Each account's private data (watchlists, layouts, drawings) is kept separate from every other account's.
- **Charting only.** Zicon does not place orders or connect to a broker. Market data comes from Binance and may be delayed. Nothing here is financial advice.

## This repository: the web app

**Stack:** Angular, RxJS, TypeScript, lightweight-charts.

- **Landing page:** prerendered to static HTML at build time so search engines and link previews can read it. The rest of the app is a client-side single-page app.
- **Terminal:** candlestick chart with timeframes, drawing tools (horizontal line, trend line, Fibonacci), indicators (SMA, EMA, RSI), a watchlist with live prices and full-screen mode. Your layout and drawings are saved to your account.
- **Data:** history and account data over HTTPS from the API; live updates over WebSocket from the gateway, with automatic reconnect.
- **Account and admin pages:** sign in, registration, password reset, and an admin area for health, symbols, messages and plans.
- **Look:** light and dark themes, responsive down to phone width.

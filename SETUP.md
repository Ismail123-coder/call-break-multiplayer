# Call Break Royal — Setup & Configuration Guide

This project extends the 4-player multiplayer Call Break game with server-side 60-second auto-play, MongoDB-backed player profiles, Gmail SMTP OTP verification, 15-day sessions, global & country leaderboards, virtual diamond rewards, and cosmetic card back customization.

## 1. Install Dependencies

```bash
npm install
```

## 2. Configure `backend/.env`

Copy `backend/.env.example` to `backend/.env` (`backend/.env` is gitignored — never commit real credentials):

```bash
cp backend/.env.example backend/.env
```

Fill in the blank values locally:

| Variable | Description |
| --- | --- |
| `PORT` | Backend server port (default `3002`). Vite dev proxy targets `3002`. |
| `FRONTEND_URL` | Optional comma-separated allowed CORS origins (leave blank when served from the same origin or Vite proxy). |
| `MONGO_URL` | Your MongoDB connection string (MongoDB Atlas URI or local replica set URI for multi-document transactions). |
| `SESSION_SECRET` | Random secret string (32+ bytes hex). Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `EMAIL_USER` | Sender Gmail address (default `ismail93101@gmail.com`). |
| `EMAIL_PASS` | **Gmail App Password** (16 characters, created in Google Account → Security → 2-Step Verification → App passwords). Do not use your regular Gmail password. |
| `OTP_SECRET` | Random secret string used for HMAC-SHA256 keyed OTP hashing. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `SESSION_EXPIRY_DAYS` | Exact session lifetime after login (`15` days, non-rolling). |
| `OTP_EXPIRY_MINUTES` | OTP validity window (`5` minutes). |
| `OTP_MAX_ATTEMPTS` | Max wrong attempts before an OTP is invalidated (`5`). |
| `OTP_RESEND_SECONDS` | Minimum wait between OTP sends per user & purpose (`60`). |
| `AUTO_PLAY_TIMEOUT_SECONDS` | Server-side inactivity timeout before auto-play turns on (`60`). |
| `DIAMONDS_PER_WIN` | Virtual diamonds awarded per verified match win (default `50`). |
| `LEADERBOARD_MIN_MATCHES` | Minimum completed matches required to appear in Win Rate rankings (default `3`). |

> **Security Note:** Never place credentials in `frontend/`, commit `.env` files, or log secrets/OTP codes. In production (`NODE_ENV=production`), session cookies automatically enable `Secure`.

## Project Structure

```text
├── frontend/          # React + Vite client (index.html, vite.config.js, src/, dist/)
├── backend/           # Express + WebSocket + MongoDB server (.env, models, routes, services)
├── shared/            # Pure Call Break rules, bot AI, constants, country metadata
└── tests/             # Unit & integration test suites
```

## 3. Run Locally

### Development (Backend + Vite Frontend)
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API & WebSocket: `http://localhost:3002`

### Production Build & Start
```bash
npm run build
npm start
```

## 4. Run Tests

```bash
npm test
```

Tests cover:
- Core Call Break rules, scoring, redeal checks, and 5-round simulation (`tests/game.test.js`)
- Express + WebSocket multiplayer room join & privacy (`tests/ws.test.js`)
- 60-second inactivity boundary, auto-play persistence across rounds & reconnects, tap-to-resume input/race safety, and timer cleanup (`tests/autoplay.test.js`)
- End-to-end auth, bcrypt hashing, OTP failures/cooldown/expiry/replay, password reset session revocation, exact 15-day non-rolling session expiry, leaderboard updates/filtering/tie-breaking, idempotent diamond rewards, and atomic card design purchases (`tests/integration.test.js`)

## 5. Key Gameplay & Policy Details

- **Auto-play:** Starts only when a human player must place a bid or play a card (never during opponent turns or trick resolution animations). After 60 seconds without a move, auto-play plays legally using only the player's own hand and public match data. It shows *"Auto-play is on. Tap anywhere to take control."* and persists across rounds and reconnects until the player taps/clicks (which consumes that first input without selecting a card or placing a bid).
- **Sessions:** `express-session` + `connect-mongo` with `HttpOnly`, `SameSite`, `Secure` (in production), `rolling: false`, and an immutable server-checked expiry deadline exactly 15 days after login.
- **Virtual Diamonds:** Diamonds have no cash value and cannot be withdrawn. Card designs are strictly cosmetic and never reveal hidden opponent cards.
- **Tie-Breaking:** Leaderboards sort consistently using secondary metrics (`wins`, `winRate`, `highestScore`, `completedMatches`, then `username`, `playerId`). Match results are validated on the server and applied once per `matchId`.

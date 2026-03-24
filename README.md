# PayTwoWin Bot 🎮

> Competitive Fortnite scrims platform bot for Discord  
> Built with **discord.js v14** + **JSONBin.io**

---

## Features

- 🎮 **Session system** — Create and manage Fortnite custom lobbies with numbered slot-based registration
- 💎 **Subscription tiers** — Free / Pro (€4.99) / Elite (€9.99) with perks and early access
- 👤 **Player profiles** — Stats, Epic username, country, earnings, win rate
- ⏰ **Tiered registration windows** — Elite 20min early, Pro 10min early, Free at open
- 💶 **Prize eligibility** — Only Pro & Elite can earn cash prizes
- 🏆 **Leaderboard** — Ranked by wins, cash, or sessions
- 🔔 **Automated reminders** — DMs 60min and 30min before session
- 🛡️ **Admin tools** — Warn, ban, announce, stats

---

## Setup

### 1. Clone & Install

```bash
git clone https://github.com/yourrepo/paytwowin-bot
cd paytwowin-bot
npm install
```

### 2. Configure .env

Copy `.env.example` to `.env` and fill in all values:

```bash
cp .env.example .env
```

**Discord values:**
- `DISCORD_TOKEN` — Bot token from [Discord Developer Portal](https://discord.com/developers/applications)
- `CLIENT_ID` — Your app's Application ID
- `GUILD_ID` — Your Discord server ID (right-click server → Copy ID)

**Role IDs** — Right-click each role in Discord → Copy ID:
- `ADMIN_ROLE_ID`, `MOD_ROLE_ID`, `PRO_ROLE_ID`, `ELITE_ROLE_ID`

**Channel IDs** — Right-click each channel → Copy ID:
- `SESSIONS_CHANNEL_ID` — Where session embeds are posted
- `REGISTRATIONS_CHANNEL_ID` — Where "✅ Player registered" logs go
- `RESULTS_CHANNEL_ID` — Where results are posted
- `PAYOUT_LOG_CHANNEL_ID` — Internal payout log
- `MOD_LOG_CHANNEL_ID` — Warn/ban logs
- `ANNOUNCEMENTS_CHANNEL_ID` — For `/admin announce`
- `BOT_LOG_CHANNEL_ID` — Bot startup log
- `PRO_LOUNGE_CHANNEL_ID` — Pro members channel
- `ELITE_LOUNGE_CHANNEL_ID` — Elite members channel

### 3. Set up JSONBin

1. Go to [jsonbin.io](https://jsonbin.io) and create a free account
2. Create **6 bins**, each initialized with an empty array `[]`:
   - Players, Sessions, Registrations, Results, Payouts, SubLog
3. Copy each Bin ID into `.env`
4. Copy your **Master API Key** into `JSONBIN_API_KEY`

### 4. Deploy Commands

```bash
npm run deploy
```

This registers all slash commands to your Discord server.

### 5. Start the Bot

```bash
npm start
```

---

## Command Reference

### 👤 Profile
| Command | Description |
|---|---|
| `/profile view` | View your own profile |
| `/profile view user:@mention` | View another player's profile |
| `/profile set-epic epic:[name]` | Link your Epic Games username |
| `/profile set-country country:[name]` | Set your country |
| `/profile stats` | View detailed stats |

### 💳 Subscriptions (Admin only)
| Command | Description |
|---|---|
| `/sub grant user:@mention tier:[pro\|elite] days:[n]` | Grant a subscription |
| `/sub revoke user:@mention` | Revoke and reset to Free |
| `/sub check user:@mention` | Check a player's sub status |
| `/sub list` | All active Pro + Elite subscribers |
| `/sub expiring` | Subscribers expiring within 7 days |

### 🎮 Sessions
| Command | Description |
|---|---|
| `/session create ...` | [Admin] Create a new session |
| `/session list` | List upcoming sessions |
| `/session info id:[P2W-XXX]` | View session details |
| `/session cancel id:[P2W-XXX]` | [Admin] Cancel a session |
| `/session confirm-payment id slot` | [Admin] Confirm player payment |
| `/session set-results id first second third` | [Admin] Record results + pay prizes |
| `/session send-lobby id code password` | [Admin] DM lobby to confirmed players |

### 🏅 Leaderboard
| Command | Description |
|---|---|
| `/leaderboard view` | View top 10 (wins by default) |
| `/leaderboard view type:[wins\|cash\|sessions]` | Specific leaderboard |
| `/leaderboard reset` | [Admin] Reset all stats (with confirmation) |

### 🛡️ Admin
| Command | Description |
|---|---|
| `/admin warn user reason` | Warn a player |
| `/admin strikes user` | View a player's warnings |
| `/admin ban user reason` | Ban from sessions |
| `/admin unban user` | Remove ban |
| `/admin announce message` | Post announcement |
| `/admin stats` | Bot-wide platform stats |

---

## Registration Flow

1. Admin creates session with `/session create`
2. Session embed appears in `#sessions` channel
3. At **T-20 min**: 💎 Elite members can click Register
4. At **T-10 min**: ⭐ Pro members can also click Register
5. At **T-0 min**: 🆓 Everyone can click Register
6. Player clicks **Register** → receives slot number + payment instructions via ephemeral reply
7. Player pays via PayPal with reference `P2W-XXX-SLOT-Y`
8. Admin runs `/session confirm-payment` to confirm slot
9. Slot is auto-released after **30 minutes** if not confirmed
10. Admin sends lobby code via `/session send-lobby`
11. Admin records results via `/session set-results` → prizes distributed automatically

---

## Subscription Tiers

| Feature | 🆓 Free | ⭐ Pro (€4.99/mo) | 💎 Elite (€9.99/mo) |
|---|---|---|---|
| Early access | ❌ | 10 min early | 20 min early |
| Priority slots | ❌ | Slots 1–25 | Slots 1–10 |
| Cash prizes | ❌ | 50% of share | 100% of share |
| Daily sessions | 1/day | Unlimited | Unlimited |
| Monthly free credits | 0 | 1 | 2 |
| Pro Lounge | ❌ | ✅ | ✅ |
| Elite Lounge | ❌ | ❌ | ✅ |

---

## Tech Stack

- **Node.js** 18+
- **discord.js** v14
- **JSONBin.io** (REST database)
- **node-cron** (scheduled tasks)
- **luxon** (CET timezone handling)
- **axios** (HTTP requests)

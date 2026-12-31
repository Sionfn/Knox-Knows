# Knox Knows Discord bot

One slash command, `/ask`, for the Knox Knows Discord server.

- `/ask question:<text> photo:<image>` (either or both) sends the question, and the photo if there is one (JPG, PNG, GIF or WebP, under 3 MB), to Knox (the same AI the website uses, in **Learn mode**). Knox guides the student with hints and questions instead of handing over answers, and won't help with a test or exam that's happening right now.
- Works only in **#study-help** (and threads inside it). Anywhere else, the student gets a private message pointing them there.
- **Reply button:** every answer has a 💬 Reply to Knox button. The student types their answer in a pop-up and Knox continues the same lesson, remembering what it asked. Replies are free (they don't use a daily question). In a photo lesson, each reply shows Knox the photo again, so it can keep working through a whole worksheet. Only the student who asked can reply, and a lesson allows 10 replies within 2 hours. **🏁 End lesson** closes it early and removes the buttons.
- **`/link`:** connects a student's Discord to their Knox Knows account (they sign in on the website through a one-time link). Knox Plus subscribers then get unlimited questions here and the **Knox Plus** role automatically; when their subscription ends, the bot takes the role back. It only removes roles it gave, so roles given by hand stay.
- **`/help`:** explains how to use Knox in the server. From January 1 it also names what the January update added to the website (the Board Game part goes away after February 7).
- **The study bar, like the website (January 2027; credits before):** a member who ran `/link` uses their own study bar (the website charges it, sized like on the website; a photo a bit more); lesson replies and **🎓 Teach me this** are free. The bar refills completely 5 hours after they start. Knox Plus has 5 times the bar, Mega Knox has no bar. Every answer shows how much of the bar is left. Members who haven't linked get **1 free question a day** (like a signed-out visitor on the website), then the bot points them to `/link`.
- **Same Knox as the website:** Ask Knox and Learn come from the website's own API, including web search for facts that need checking (sources show as links).
- **Keeps #study-help for schoolwork:** sexual, hateful and harassing questions get a private reply instead of a public answer, and someone saying they want to hurt themselves gets a kind private reply with 988 (`src/safety.js`).
- **Cost guard:** `DAILY_GLOBAL_CAP` limits how many questions the whole server can ask per day, Plus members and lesson replies included. Once it's reached, `/ask` politely says to try again tomorrow.
- If Knox fails or times out, the student gets a polite message and nothing is used. An empty study bar is told only to that member.
- Slash commands only. The bot doesn't read normal messages, so it doesn't need the Message Content intent.

## Files

| File | What it does |
| --- | --- |
| `src/index.js` | Starts the bot and routes `/ask` |
| `src/ask.js` | `/ask` and the Reply button: channel check, limits, posting answers |
| `src/plus.js` | `/link` links, Knox Plus checks and the Knox Plus role |
| `src/lessons.js` | Remembers each lesson so replies continue it |
| `src/store.js` | Saves state to small JSON files |
| `src/knox.js` | Calls the Knox API |
| `src/limits.js` | Daily counts per user and the global cap, saved to a small JSON file |
| `src/split.js` | Splits long answers under Discord's 2000-character limit |
| `src/register-commands.js` | Registers `/ask` by hand (optional; the bot does this itself on startup) |
| `test/` | Tests (`npm test`) |

## Run it on your computer

Needs Node.js 22.9 or newer.

```bash
cd discord-bot
npm install
cp .env.example .env     # then fill in .env (never commit it; it's git-ignored)
npm run dev
```

You should see `Knox bot online as …` and `/ask registered …`. The bot registers `/ask` with Discord every time it starts.

### What goes in `.env`

| Setting | Where to get it |
| --- | --- |
| `DISCORD_TOKEN`, `DISCORD_APP_ID` | Discord Developer Portal → your Knox Knows application |
| `DISCORD_GUILD_ID` | Right-click your server → Copy Server ID (turn on Developer Mode in Discord settings → Advanced) |
| `STUDY_HELP_CHANNEL_ID` | Already set to #study-help |
| `KNOX_PLUS_ROLE_ID` | Server Settings → Roles → right-click Knox Plus → Copy Role ID |
| `KNOX_MEGA_ROLE_ID` | Server Settings → Roles → right-click Mega Knox → Copy Role ID (optional; Mega members get both roles — keep Mega above Plus so their name shows gold) |
| `KNOX_API_URL`, `KNOX_BOT_KEY` | See "Connecting to Knox" below |
| `DAILY_FREE_QUESTIONS` | Free questions a day for members who haven't linked. Default 1 (the old `DAILY_QUESTIONS_PER_USER` is no longer used) |
| `DAILY_GLOBAL_CAP` | Default 200. Your worst-case daily AI bill is this × your cost per question |
| `DATA_FILE` | Where daily counts are saved. On Railway, point it at the volume (below) |

### Let the bot give the Knox Plus role

Server Settings → Roles: drag the bot's own role (**Knox Knows**) **above** Knox Plus, and make sure it has **Manage Roles**. Discord only lets a bot hand out roles below its own.

### Add the bot to your server

Developer Portal → your application → OAuth2 → URL Generator: tick **bot** and **applications.commands**, then under Bot Permissions tick **Send Messages** and **Manage Roles**. Open the generated link and pick the Knox Knows server.

## Connecting to Knox

The bot sends each question to the website's `/api/ask`:

```
POST https://knoxknowsapp.com/api/ask
X-Knox-Bot-Key: <KNOX_BOT_KEY>
{ "question": "...", "learnMode": true, "history": [ ...the lesson so far... ], "discordUserId": "..." }
→ { "answer": "..." }
```

The website accepts this once `KNOX_BOT_KEY` is set in Vercel (Settings → Environment Variables, then redeploy). Use the **same** value in Vercel and wherever the bot runs. It must be at least 32 characters; anything shorter, or no key at all, keeps bot access switched off.

A linked member's bot questions use their own study bar, plan and study streak, exactly like the website; other members' questions don't touch any account. All of them show up in the admin panel's question totals. As a backstop if the key ever leaks, the website allows at most 100 bot questions an hour (change with `KNOX_BOT_HOURLY_LIMIT` in Vercel).

To make a good key, run this and copy the output:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Host it 24/7 on Railway

1. Push this repo to GitHub (already done if you're reading this there).
2. On [railway.com](https://railway.com): **New Project → Deploy from GitHub repo** → pick Knox-Knows.
3. In the service's **Settings**, set **Root Directory** to `discord-bot`. Railway runs `npm install` and `npm start` on its own.
4. In **Variables**, add everything from `.env.example` with your real values. Put the token here, not in a file.
5. Right-click the service → **Attach Volume**, mount it at `/data`, and set `DATA_FILE=/data/usage.json` so daily counts survive redeploys.
6. Deploy. The logs should show `Knox bot online` and `/ask registered`. That's it: nothing to run on your computer.

The bot doesn't need a public URL or a port; it connects out to Discord.

**Cost:** Railway's Hobby plan is $5/month and includes $5 of usage. A bot this size uses well under that, so expect **about $5/month**. Check railway.com/pricing for current prices.

## Tests

```bash
npm test
```

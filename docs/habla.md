# Habla — Spanish conversation coach

A web app inside Mission Control at `/habla`. You practise short spoken conversations with a coach.

- Every coach reply is shown as text and read aloud.
- You answer by typing or speaking.
- Mistakes are saved and come back for review.

## What it uses, and what it costs

| Part | Service | Cost | Where your data goes |
|---|---|---|---|
| Coach (conversation, corrections, level estimate, summaries) | Anthropic API, model `claude-opus-5-5` by default | About $0.50–$1.00 per 12-minute session at $4 / $20 per million input / output tokens, so roughly $15–30 a month if you practise daily. Set `COACH_MODEL=claude-haiku-5-5` for about 5% of that, with weaker teaching. | Sent from the app server on your Mac to Anthropic each turn. |
| Coach voice | Browser speech synthesis | Free | Voices marked "on this Mac" run locally. "Online" voices (Chrome's Google voices) send the text to Google. |
| Your voice → text | Browser speech recognition | Free | Chrome sends your audio to Google. Safari uses Apple's speech service. Raw audio is never saved. |
| Storage | Browser `localStorage` | Free | Stays on this Mac, in the browser profile you use. Nothing is synced. |

The only account you need is an Anthropic API account (console.anthropic.com) with billing and an API key.

## Install and run

```bash
cd ~/mission-control
npm install
cp env.example .env.local      # then paste your key after ANTHROPIC_API_KEY=
npm run dev
```

Open http://localhost:3000/habla in **Chrome or Safari**. Firefox has no speech recognition, but typing works there.

- `.env.local` is git-ignored. The key is only read by `src/app/api/habla/coach/route.ts` on the server and never reaches the browser.
- The first time you press the microphone, the browser asks for permission.
- To check the interface without spending money, run the mock coach. It uses canned replies, so it's only for testing the interface:

```bash
HABLA_MOCK=1 npm run dev
```

### Install as an app (optional)

In Chrome, open `/habla` and choose **⋮ → Cast, save and share → Install page as app**. It then opens in its own window and gets a Dock icon.

Right-click the Dock icon for **Start lesson**. A web app can't add a macOS menu-bar item, so this Dock shortcut is the closest equivalent. Everything also works from the normal browser tab.

### Reminders

In Settings, turn on **Daily reminder**. The browser asks for notification permission at that point, not before. Notifications only appear while Habla is open in a tab or its app window.

For a reminder that always fires, use **Download calendar reminder (.ics)** and add it to Calendar.

## How it works (files)

- `src/app/habla/` — pages: Lesson, History, Progress, Settings, Privacy
- `src/lib/habla/lesson.ts` — session phases (review, conversation, phrases, wrap-up), coach requests, applying corrections and reviews
- `src/lib/habla/srs.ts` — review schedule:
  - New mistakes come back after 1 day, then 3, then 7.
  - An item is marked learned after 3 correct independent uses in separate sessions.
  - Repeating a correction right after it's given is logged but doesn't count.
  - At most 3 reviews per session, so missed days don't pile up.
- `src/lib/habla/speech.ts` — text-to-speech queue (one stream at a time, pause/resume/stop) and speech recognition (confidence check, error messages)
- `src/lib/habla/prompt.ts` — coach instructions and the structured reply format
- `src/app/api/habla/coach/route.ts` — the only server code. It calls Claude with structured output and server-side refusal fallback (`fallbacks: "default"`).

## Known limits

- **Pronunciation:** the coach never sees audio, so it doesn't assess pronunciation.
- **Interrupting by voice:** pressing the mic button or Space always stops the coach. To interrupt just by talking, turn on **Hands-free** in Settings and wear headphones. Without headphones the mic can hear the coach and cut it off.
- **One browser only:** data lives in one browser profile. Clearing site data for localhost deletes it.

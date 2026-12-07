# Mental Math

A daily mental-math challenge plus unlimited drills, built as an installable, offline-capable PWA tuned for iPhone Safari.

- **Daily Challenge:** 10 problems that get harder as you go. Everyone gets the same set for a given date, because the problems are seeded from `YYYY-MM-DD`. You get one attempt, a timer, a review screen with a mental shortcut for every problem, a spoiler-free emoji share, and a downloadable PNG result card.
- **Practice:** pick Percentages, Division & Fractions, Multiplication & Squares, Addition & Subtraction, or a Mixed Gauntlet. Sessions are 10, 20 or 50 questions, or a 60-second sprint, at Warmup, Standard or Mental Athlete difficulty.
- **No backend required.** Streaks, stats, settings and sprint bests live in `localStorage`. Private, invite-only accounts and friends are an optional add-on (see below).

## Run locally

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # sanity-checks thousands of generated problems + daily determinism
npm run build      # production build in dist/
npm run preview    # serve the production build (service worker active)
```

To try it on your iPhone during development, run `npm run dev -- --host` and open the "Network" URL in Safari. Your phone has to be on the same Wi-Fi.

## Deploy (free) and share the link

### Option A: Vercel (easiest)
1. Push this folder to a GitHub repo.
2. Go to <https://vercel.com/new>, import the repo, and click **Deploy**. Vercel detects Vite on its own: the build command is `npm run build` and the output folder is `dist`.
3. Share the `https://your-project.vercel.app` URL.

### Option B: Netlify
1. Push to GitHub, then go to <https://app.netlify.com/start> and pick the repo.
2. Build command `npm run build`, publish directory `dist`, then **Deploy**.
   - No Git? Run `npm run build` and drag the `dist` folder onto <https://app.netlify.com/drop>.

### Option C: GitHub Pages
1. Push to a GitHub repo on the `main` branch.
2. In the repo, open **Settings → Pages → Source** and choose **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) builds with `BASE_PATH=/<repo-name>/` and publishes to `https://<you>.github.io/<repo-name>/`.

## Accounts & friends (private, invite-only, Supabase)

Without setup, the app runs in guest mode. With a Supabase project connected, friends are **private and invite-only**:

- **Owner:** the first person to sign in and tap **Set up as owner** becomes the app's only owner. This can happen once, ever. Do it yourself right after deploying.
- **Invites:** only the owner can create invite links (Friends → Invite someone). Each `?invite=` link works **once**. Invitees can't create links, so a used link can't be passed on. Unused links can be revoked.
- **Joining:** opening an invite link, signing in and picking a username creates the account and makes the newcomer friends with the owner. Without an invite, a sign-in can't create an account and sees nothing.
- **Between members:** members can friend each other by @username, and the other person has to accept.
- **Sign-in:** by email link, no password. If the email template includes `{{ .Token }}`, a 6-digit code works too.
- **Today among friends:** a leaderboard on the results and Friends screens. It appears only after you've finished the puzzle. Friends see your username and scores, never your email.

All of this is enforced in the database (row-level security plus `security definer` functions in [`supabase/schema.sql`](supabase/schema.sql)), not just in the app.

Setup:
1. Create a project at <https://supabase.com/dashboard> (the free tier is fine).
2. Open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. It's safe to re-run.
3. Under **Authentication → URL Configuration**, set **Site URL** to your deployed URL and add `https://your-site/**` (plus `http://localhost:5173/**` for local work) to **Redirect URLs**.
4. Under **Project Settings → API Keys**, copy the **Project URL** and the **publishable** key into `.env.production` (production builds) and `.env.local` (dev). See `.env.example`. The publishable key is meant to be public. Never use the secret key here.
5. Optional: set up custom SMTP under **Authentication → Emails**. Supabase's built-in sender only allows a few emails per hour and its template can't be edited. With your own SMTP you can add `<p>Your code is <strong>{{ .Token }}</strong></p>` to the Magic Link template. That matters on iPhone: the sign-in link opens Safari, and a home-screen app keeps its own storage, so the code lets people sign in inside the installed app.

## Install on iPhone
Open the link in **Safari**, tap **Share → Add to Home Screen**. It launches full-screen and works offline after the first visit.

## Notes
- **Daily puzzle numbering** starts at #1 on 2026-01-01 (`LAUNCH` in `src/lib/daily.ts`).
- **Keep generators stable after launch.** The daily set comes from the seeded RNG together with the generator code. If you change `src/lib/problems.ts`, players on different app versions could see different problems that day. Ship generator changes at once, and the service worker auto-updates clients.
- **Tile colors:** green means correct and under par (6s / 10s / 15s by difficulty), yellow means correct but slower, grey means missed.
- **Icons** are generated by `npm run icons` (no dependencies). Edit `scripts/make-icons.mjs` to restyle them.

## Project layout
```
src/
  lib/rng.ts         seeded PRNG (cyrb53 hash → mulberry32)
  lib/problems.ts    problem generators + mental-trick explanations
  lib/daily.ts       date → deterministic 10-problem set, puzzle numbers
  lib/storage.ts     localStorage: stats, streaks, settings, daily progress
  lib/share.ts       share text, Web Share API / clipboard, canvas PNG card
  lib/audio.ts       Web Audio tap / chime / buzz
  components/        Game, Keypad, Results, small UI pieces
  App.tsx            screens: home, practice setup, results, stats, settings
```

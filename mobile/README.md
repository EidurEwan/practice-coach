# Interval — React Native / Expo

The mobile build of Practice Coach, from `design_handoff_interval`. iOS and Android,
offline-first, with Supabase as a backup and merge target rather than a gate.

```bash
npm install
npm start          # then i / a / w
npm test           # 260 tests — engine, analytics, sync, nav, persistence, reminders
npm run typecheck
```

Nothing here needs an account or a network connection. `npm start` on a clean
install lands on a short example day, then onboarding, then a walk around the pages, and writes nothing until you act.

## What is where

```
src/engine/     the scheduler — pure TypeScript, no React, no I/O
  dates.ts        calendar-day arithmetic (YYYY-MM-DD, DST-safe)
  genres.ts       genre detection, curves, methods, the format ladder
  schedule.ts     ratings, ease, penalties, plateaus, projection
  bands.ts        proficiency bands read off the current interval
  recall.ts       chart geometry — the sawtooth and the onboarding curves
  plan.ts         the day: ranking, capacity, backlog, interleaving, agenda
  arrange.ts      where reviews really land: before exams, around days off, after time away
  daysOff.ts      adding, joining and removing days off
  analytics.ts    days studied, estimated recall, the two futures
  proficiency.ts  proficiency per topic and subject, and what keeps slipping
  grade.ts        what an exam might give, out of 10
  sky.ts          where each star of the memory sky is, and its weeks ahead
src/store/      local-first persistence (SQLite on device, JSON elsewhere)
src/sync/       sync rules, engine and transport; Supabase client and auth
src/theme/      the handoff's tokens, and light/dark/system
src/ui/         primitives, icons, charts, and the app shell
src/screens/    Today, Session, Plan, Subjects, Progress, Sky, Add, Settings, Tour, Onboarding, Account
                (Upcoming is from the earlier design; nothing opens it)
supabase/       migrations (schema, RLS, sync_push, account deletion) and verify/
```

The engine has no React in it, which is what lets the rating buttons state
their consequence honestly: `previewRatings` and the commit path call the same
`applyRating`, so the number on the button is the number the schedule keeps.
`comesBackIn` then adds what `arrange` does to that date.

## Local first

The phone is the source of truth. The whole document is in memory and saved behind
every edit. `src/store/`, from the inside out:

- **`actions.ts`** — everything that can be done, each a plain function from one
  document to the next. No saving, no React.
- **`change.ts`** — what is saved is the difference between the two, never a list written
  by hand. So nothing on screen can be left out of a save, and one action is one change.
- **`keeper.ts`** — holds the document and saves it, one write at a time. A write that
  fails is kept and tried again, and the screen says so meanwhile.
- **`phoneDisk.ts`** — `expo-sqlite`. Every row is one JSON text under its collection and
  id, as on the server, so a new field needs no new column. A change is one transaction.
- **`browserDisk.ts`** — one JSON text in AsyncStorage: the web, and a phone whose
  database will not open. That work moves into the database the next time it does.
  A write goes on top of what is saved now, so two browser tabs keep each other's work.
- **`store.tsx`** — ties the keeper to React and works out the plan for the screens.

Everything earlier builds saved is read and carried over. The old copy is removed only
once the new one is written (browser), or left in the file until "Erase" (phone).

Every row carries `updated_at`, because the sync rule shown in the UI is
*merges by timestamp, latest wins*, applied per row rather than per document.
Two devices that were both offline keep everything either of them did.

## The screens

**Today** shows the day as one drop: the big one to start, the rest hanging from
it. When it has run out the page says so and lists when each thing returns.

**Session** goes through the day one drop at a time, swollen to fill the top of
the screen. Rating it brings the next one. The drops are drawn by
`src/ui/metaball.ts` (the maths) and `src/ui/drops.tsx`; Today and Session hand
them to each other, so one screen grows out of the other. Every other movement
uses `src/ui/motion.ts`, with the outlines in the `*Shape.ts` files beside it. Page changes are in
`src/nav/Pages.tsx`, the + that flies to Add in `src/ui/plusFlight.tsx`, and
what opens inside a page in `src/ui/swap.tsx`. A third miss in a row asks which part goes wrong. On the
web, `1`–`4` rate in the order of the beads and `Esc` leaves.

**Plan** lists the next two weeks by day, free days left out, only dates that
are already set (`comingDays` in `src/engine/session.ts`). When more is due than
the day holds, one button moves what can wait. Exams are on it, and days off can
be set from it. When an exam is further off, a row of long drops shows how full each
week up to the last one will be (`src/engine/weeks.ts`). That is an estimate: it
takes every answer to be OK, and brings topics round before their exam as
`arrange` does.

**Icons** stand in for words where they can. All of them are in `src/ui/iconPaths.ts`, as paths
on a 24 by 24 square. A subject's icon follows from its name, in English or Icelandic
(`src/ui/subjectIcon.ts`), and can be changed under Edit (`skill.icon`, null while it follows the name).
A control that is only an icon always has an `accessibilityLabel`.

**Subjects** shows each subject as a circle, bigger the more topics it has. It
opens to its topics by how well they hold: Shaky, Getting there or Strong, the
five bands read as three (`strengthOf`). It can be edited, paused, archived or deleted.

**Progress** opens from Subjects: proficiency per subject, topics that keep
slipping, and the days studied. It is only for looking.

**Add** saves each topic or homework as it is entered. Something added by
mistake can be removed until it has been rated (`withoutEntry`).

**Setup** is two steps: subjects, then what has been covered. Those topics count
as studied earlier, so the first few come up the same day (`coveredEarlier`).

## Rules behind the screens

The list parser (`src/engine/intake.ts`) strips `1.`, `2)`, `1.1`, `a)`, `(iv)`
and bullets but leaves a bare leading number, since "3 sets of reps" is a title.
A new fact in a memorization subject needs a hook before it is scheduled, except
in setup. A subject whose exam date has passed stops scheduling until "Keep
practising". Topics marked easy to mix up are held on different days while
either is shaky, then practised together.

## How sync works

Sync was rebuilt from scratch; the first version lost work in ordinary use
(deletions came back, edits made during a sync were overwritten, and a new
phone received at most 1000 rows). What replaced it:

- **The server is a feed.** Every record is a row in `sync_rows` — a JSON
  document keyed by account, kind and id, with a tombstone flag and a feed
  position, `seq`. A device reads everything after the last position it saw,
  a page at a time, so a sync costs what changed rather than everything.
- **Writes go through one function.** `sync_push` applies *latest timestamp
  wins* on the server, holding a per-account lock so feed positions are
  handed out in commit order. It sends back its own copy of anything it
  refuses, and tells the device whether it can skip reading back its own
  writes.
- **Deletions are recorded, and final.** A deleted row becomes a tombstone,
  and an edit to it from a device that had not heard yet is refused, so
  deleting a skill cannot come back one topic at a time.
- **The device knows what it last agreed with the server.** Sync keeps, per
  account, each row's timestamp as of the last sync (the *base*), stored
  beside the data itself (`readMeta`/`writeMeta`). Device against base tells
  an edit made here from one made elsewhere, and a row in the base but gone
  from the device is a deletion to upload. If the data is erased or lost,
  the base goes with it, and the next sync downloads instead of deleting.
- **Merges land on the live document.** Each download is applied to what is
  on screen at that moment, never to a copy taken before the request, so a
  rating made mid-sync survives.
- **Timestamps never go backwards.** Local stamps stay ahead of every
  timestamp the device has seen (`nowIso`/`observeTime`), so a phone whose
  clock runs slow does not lose its own later edit.
- **Orphans are swept.** A topic added offline to a skill deleted elsewhere
  is removed after the download, and its tombstone goes up — the old
  `on delete cascade`, done where the data lives.

| File | Holds |
|---|---|
| `src/sync/protocol.ts` | the rules — pure, no I/O |
| `src/sync/engine.ts` | one sync (`syncOnce`), and when to run it (`SyncRunner`: one at a time, coalesced, backoff on failure) |
| `src/sync/remote.ts` | the two calls to Supabase |
| `src/sync/auth.tsx` | sessions, and starting a runner per signed-in account |

The tests drive two simulated phones against an in-memory server
(`src/sync/__tests__/fakeServer.ts`) that follows the same rules as
`sync_push`. `supabase/verify/verify.sh` checks those rules against the real
SQL on a real Postgres; CI runs both.

Two choices to know about:

- **Signing in on a phone adopts the account's settings.** The first time a
  device syncs with an account, the account's settings win over the device's,
  which are usually onboarding defaults stamped a minute earlier.
- **Import replaces the synced copy as well.** Imported rows are stamped as
  new edits, so they win over what the account holds — except rows the
  account has deleted, which stay deleted.

## Turning on sync

The project this app syncs with is set in `mobile/.env` (committed — both
values ship in every build anyway). Put overrides in `.env.local`, and after
changing either, bundle with `--clear`: Metro caches the inlined values.

Sync is off until a project is configured, and the app says so rather than
failing:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=...
```

The schema lives in `supabase/migrations/`. Every table is scoped by `user_id`
behind row level security, and each one carries the `GRANT`s that RLS assumes —
policies alone are not enough, and without the grants every signed-in request
fails with *permission denied*. `sync_rows` is readable by its owner and
writable only through `sync_push`. `request_account_deletion()` backs the "removes
the copy on the server within 30 days" line in Settings.

### Running the whole stack locally

```bash
npx supabase start          # Postgres, auth and Mailpit in Docker
npx supabase status         # copy API URL and ANON_KEY into .env.local
npx expo start --clear      # env vars are inlined at bundle time
```

Sign-up emails land in Mailpit at <http://127.0.0.1:54324> — that is where the
six-digit code comes from while developing.

### Confirmation emails

`supabase/config.toml` sets `enable_confirmations = true` and an OTP that
expires in ten minutes, matching what the Verify screen promises. The template
in `supabase/templates/confirmation.html` leads with `{{ .Token }}` so the
email carries a **code**, not only a link: the person is already holding the
phone that is signing up, and a link would bounce them into a browser.

A hosted project does not read `config.toml`. There you have to, in the
dashboard: turn on "Confirm email", set the OTP expiry, paste that template
into Authentication → Email Templates, and configure SMTP.

### Turning accounts on for a hosted project

Two things have to be true, they fail in different places, and they have
different fixes. `scripts/check-supabase.mjs` tells them apart:

```bash
node scripts/check-supabase.mjs https://<ref>.supabase.co <anon-key>
```

1. **The schema has to exist.** `supabase link` then `supabase db push`, or
   paste each file in `supabase/migrations/` into the SQL editor, oldest
   first. The second carries any rows the first schema held across before
   dropping its tables. Everything 404s with `PGRST205` until this is done. A table that answers **401** is correct — it exists and
   is closed to the anon role, which is what row level security is for.
2. **The project has to be able to send mail.** Authentication → Emails → SMTP
   Settings, with any provider (Resend, Brevo, Postmark, SendGrid, or a Gmail
   app password). Without it, `POST /auth/v1/signup` returns
   `500 unexpected_failure "Error sending confirmation email"` — for *every*
   address, including the project owner's, so it is not the built-in sender's
   own-organisation restriction. Nothing in the app can work around it: the
   account is created and the confirmation never leaves the server.

The anon key belongs in the client — it ships in the app and RLS is what
protects the data. The `service_role` key does not, and nothing here needs it.

Environment variables are inlined at bundle time, so after configuring the
project, rebuild (`npx expo export --platform web`) for the web build to pick
the change up.

### Apple and Google

Apple works on a device build once `usesAppleSignIn` is provisioned. Google
needs client ids in `app.json` under `extra` (`googleWebClientId`,
`googleIosClientId`, `googleAndroidClientId`); until then the button reports
what is missing instead of pretending to sign in.

## Decisions the handoff left open

Where the README and the HTML prototype disagreed, the README won, since it is
the written spec. Both places are noted here so they can be reversed in one
edit:

| Point | Chosen | The other source |
|---|---|---|
| Conceptual curve | Compressed, `1 → 2 → 5 → 10 → 22` (prototype `GENRES`, and it is what the UI copy claims) | The README's genre table says `1 → 3 → 5 → 7 …` |
| Learning band colour | Amber — the prototype's four-step ramp, confirmed since (`src/engine/bands.ts`) | The README's band table says red |
| Daily capacity options | 4 / 6 / 8 / 12, default 8 — per the README, and confirmed since | The prototype offers 8 / 12 / 16 / 20 |
| Skill hues | The README's token list | The prototype's light hues differ slightly |

Other calls made while building:

- **Delete offers Archive first.** Deleting a subject says how many topics and
  ratings go with it. Archived subjects can be restored from the Subjects page.
- **The header is hidden on onboarding and the account flow.** The prototype
  leaves it up, which puts a second logo above the gate's centred one.
- **Two extra columns.** `topics.format_rung` (which rung of the practice-format
  ladder a plateau has pushed it to) and `skills.hue_index` (so a colour cannot
  move when a skill is archived). Both travel in the synced record.
- **Streak is signed.** `+n` counts consecutive OKs toward a plateau, `−n`
  counts hard/failed toward a weak point, and the opposite rating clears it —
  one column instead of two.
- **Pre-deadline needs a date**, so Settings gained an exam-date row using the
  platform date picker. The pre-deadline window is a segmented control beside
  it rather than a static row.

## On a phone's home screen

`public/` is copied to the root of the web build: the page itself (`index.html`), the
icons, and `manifest.json`. The icons are `assets/icon.png` made smaller. An iPhone reads
the icon when the app is added and keeps it, so a new one shows only after adding it again.

Opened from the home screen, iOS decides from `viewport-fit=cover` whether the page runs up
behind the clock. There is no status bar style on purpose, and iOS keeps what the page said
when the icon was added. Where it paints a strip instead, `src/ui/topColour.ts` keeps that
the colour of whatever is at the top of the page.

Upright, the page uses the whole screen (`viewport-fit=cover`), and the pages keep clear of
the notch and the home indicator with `useSafeAreaInsets`. Sideways it does not: the notch
would stand over the menu. `public/index.html` switches between the two.

## What running it on a device changed

The browser preview cannot reach any of these — it has no hardware back button
and it uses the browser's store rather than SQLite. All three were found by building
to an Android emulator and driving the app.

- **The system back button quit the app.** The router never handled
  `hardwareBackPress`, so Android's back gesture dropped you to the launcher
  from any screen. It now pops the stack, and only falls through to the system
  from a root tab (`src/nav/router.tsx`).
- **Concurrent SQLite transactions silently dropped writes.** One log fans out
  into three writes that the caller does not await; each opened its own
  `withTransactionAsync` on the same connection, and the overlap failed with
  *cannot rollback - no transaction is active* — losing the log entry. Writes
  are now one at a time, and all of an action is one
  `withExclusiveTransactionAsync` (`src/store/phoneDisk.ts`).
- **The header logo rendered blank and pushed the layout.** Android sized the
  row to the full image and clipped it to nothing. The mark is now drawn, not an
  image (`src/ui/logo.tsx`).
- **The verification code appeared to do nothing.** The number pad covers the
  Verify button, so typing all six digits left a full-looking form and no
  visible way to submit it. Six digits is the whole form, so the sixth one now
  submits and dismisses the keyboard (`src/screens/Account.tsx`); the button
  stays for anyone who reaches it another way.

Driving the emulator by pixel is unreliable — the register gate has two targets
ten pixels apart, and the keyboard shifts the sheet. Tap by accessibility text
instead:

```bash
adb shell uiautomator dump /sdcard/ui.xml   # then match text -> bounds -> tap
```

## One button a day

Today shows how many things there are and a Start button. The person never picks
from a list; the cards are still there behind "See what's in it", and on past and
future days.

- **The session** (`src/screens/Session.tsx`) shows one thing, takes a rating, and
  moves on. The order is `buildPlan`'s, decided in `src/engine/session.ts`.
- **A day ends.** Topics already rated use up the day's capacity, so the backlog
  no longer refills the set as it is cleared. "Do one more" is there for anyone
  who asks.
- **Saved dates and shown dates.** `topic.due_on` is saved as the ratings gave it.
  `arrange` (`src/engine/arrange.ts`) works out a copy for the screens, fresh each time, so
  moving an exam or taking a day off back undoes itself. `useStore().doc` is that copy.
  Saving, undo, sync and export use the saved one (`store.current()`). Three things move a date:
  - *Exam:* a topic that would land after the exam, and was not practised in the 14 days
    before it, comes once more in the last 7 study days, or up to 14 days before when those
    are full. What counts most goes first. What does not fit keeps its date.
  - *Days off* (`settings.days_off`): a review goes to the emptiest day within 7 days before
    or after. Nothing is due on a day off, and no reminder is sent.
  - *Time away:* after 3 missed days, the day back holds 3 topics and the rest is spread over
    the study days after it. The day back is read from the history, not saved.
- **Homework** has a deadline and no memory curve. One piece a day, from three days
  before it is due, ahead of the topics. It lives on the skill's record
  (`skill.homework`) because `sync_push` refuses collections it does not know.
  The cost: two devices editing homework in the same skill while offline keep only
  the later edit.
- **Reset the day** (Settings, For testing) makes everything done today still to do. It shows in
  development and in a web build opened on this computer (`src/ui/dev.ts`), never in a release.
- **Repair.** A topic failed twice running gets three steps back through the notes
  instead of another cold attempt.
- **Proficiency** is the longest gap a topic has earned, on a log scale, so it counts
  only what has been practised. It never goes down: a topic that no longer holds that
  long is marked as slipping (`src/engine/proficiency.ts`). Nothing is stored.
- **Claude and memory estimate** is one option, off by default (Settings, stored as
  `claude_questions`). It shows the estimate on Progress and in a topic, the forgetting
  test in a subject, and the Claude button in practice. The button copies or shares a
  prompt naming the topic, its skill, level and focus, and any topic mixed in. The app makes no request and
  holds no key.
- **The estimate** (`src/engine/analytics.ts`) puts recall at 90% when a topic is due and lets it
  fall along a power curve. A topic remembered after a longer wait than planned holds longer,
  read from its reviews. The schedule itself does not use this.
- **Grade prediction** (`src/engine/grade.ts`, same option) is for each subject with an exam
  ahead: the estimated recall on the day, times how the last three ratings went, times
  the topic's share of the exam. It is a range, for keeping on and for stopping today, and stays
  hidden until half of the exam has been practised. `topic.exam_weight` (0, 1 or 2, set in
  the topic's sheet) is the share. The points for something forgotten, for each rating,
  and the eight problems on an exam are guesses, not measured.
- **Memory sky** (`src/engine/sky.ts`, same option) opens from Progress. A star's place comes
  from its subject, order and id, never from memory, so it stays put.

## Short day, mistakes, exam mode and Claude

- **Short day** has no button since the icons came in (the engine and store still have it:
  `settings.short_on`, `setShortDay`). It keeps the first two topics and any
  homework due by tomorrow. It is a date in the settings, so it ends by itself.
- **Mistakes** (`src/engine/mistakes.ts`). A topic rated Failed or
  Hard asks what went wrong. The
  answer comes back as an exercise, one a day, until it has stayed away twice. In
  the two weeks before an exam it is two a day, the most repeated first.
- **Exam mode** (`src/engine/exams.ts`). A past exam says what counts most. A subject
  that has one gets practice exams ten and four days before the real one. How each
  topic went is saved as a rating, and that plans the days after.
- **Claude** (`src/engine/claude.ts`) has every message and reads every answer. For
  now they are copied and pasted (`src/ui/handoff.tsx`); a built-in version would
  replace that file only. Nothing here needs it: all of the above works without.

Mistakes are saved on their topic and exams on their subject, because the server
refuses collections it does not know and rows over 16 KB. Hence the limits on how
many of each are kept.

## Opening

The logo is part of `public/index.html`, so it is there before the app has loaded.
`src/ui/splash.tsx` draws the same one over it, runs its three drops into one, and leaves that
one to the first screen, whose scene grows the day out of it (`handOver` in `src/ui/drops.tsx`). On a
finished day it runs out over the list. Changed the logo? `SPLASH=write npx jest splash` puts
the new drawing in the page. With reduced motion the logo is simply replaced.

The logo stays while things load: the fonts, what is stored on the device, and, when signed
in, the first sync, so the day does not change just after it has opened. It waits for that
sync at most `SPLASH_MOST`, and not at all when signed out or offline.

## Reminders and feedback

A schedule that rebuilds itself every morning is no use if nothing says so, so
there is an optional daily reminder (Settings → Daily reminder). Two rules it
keeps, both tested in `src/notify/__tests__`:

- **It never nags about nothing.** Days with nothing due are skipped, rather
  than buzzing to say there is no work.
- **It never claims a number it cannot keep.** The count comes from the same
  `buildPlan` the screen uses, and the whole week is rescheduled whenever the
  schedule changes — clear the last thing due and tomorrow's reminder already
  knows.

The decisions live in `src/notify/reminders.ts`, which is pure and testable
without a notification service; `src/notify/schedule.ts` is the only part that
touches the OS, and it loads `expo-notifications` lazily so a build made before
that module existed degrades to no reminders rather than to a white screen.

**On the web** nothing can speak up while the app is closed, so a time to study goes in
the phone's calendar instead: a daily event with an alert, from the last page of setup or
Settings → Study time. The events are files in `public/calendar`, one for each half hour, written from
`src/notify/calendar.ts` by `STUDY_EVENTS=write npx jest calendar`. They are part of the
export, so `calendar/` has to be copied to the root with the rest of it. The event does not
know the schedule: it comes on days off and on days with nothing due.

Ratings, logs, undo and failures also answer in the hand (`src/ui/feedback.ts`).
Clearing the last thing due gets a different feel from the rating before it.

## Not built

- Apple and Google sign-in are wired but unverified — they need a real Supabase
  project and native credentials to exercise.
- Import takes pasted JSON rather than a file picker; export goes through the
  system share sheet.
- No component tests. The engine and sync are covered; the screens were
  verified by walking the flows in a browser at 402×874 and on an Android
  emulator (API 35), including a cold restart to prove SQLite persistence.
- iOS is unrun — it needs macOS. The bundle builds, but nothing on that
  platform has been driven.

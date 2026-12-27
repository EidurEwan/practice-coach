---
name: Practice Coach
description: A calm, quietly premium practice scheduler in the register of Things, Bear, and Craft.
colors:
  accent: "#3b62d9"
  accent-hover: "#2f51bd"
  accent-wash: "#eaeeff"
  on-solid: "#ffffff"
  bg: "#edecea"
  surface: "#fbfbf9"
  surface-sunken: "#e4e3df"
  text: "#1c1c1e"
  text-secondary: "#55555f"
  text-tertiary: "#66666f"
  hairline: "#dbdad5"
  overdue: "#b23a32"
  overdue-wash: "#fdecea"
  attention: "#8a5c07"
  attention-wash: "#fdf2dd"
  steady: "#3f6d60"
  steady-wash: "#e6f2ee"
typography:
  display:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.021em"
  title:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 600
    lineHeight: 1.28
    letterSpacing: "-0.017em"
  headline:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.011em"
  body:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "-0.003em"
  callout:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "normal"
  footnote:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
  caption:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "normal"
  input:
    fontFamily: "Poppins, \"Segoe UI\", -apple-system, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
rounded:
  sm: "8px"
  md: "12px"
  lg: "18px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "20px"
  xl: "32px"
  xxl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "12px 20px"
    typography: "{typography.callout}"
  button-secondary:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "12px 20px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "20px"
---

# Design System: Practice Coach

## The app in `mobile/` (current)

This section describes the app. Where it disagrees with the rest of this file, it wins: the
sections below describe the earlier look, which the website on `main` still uses.

**The idea: the day is one drop that runs out.** The app picks. The big drop is what to do
now, the smaller ones hanging from it are what is left, and when it has run out the day is
finished. There is nothing to choose: the hanging drops have no names and cannot be pressed.

- **Merging means belonging.** Drops are fused when they come back on the same day, sit in
  the same group or are the same answer row, and apart when they do not. Never fuse things
  for decoration. Size also says something: more topics, a longer wait, a topic that holds.
- **One shape language.** Drops, the bottom bar and the add field all come from
  `mobile/src/ui/metaball.ts`, as plain outlines with no blur filters. A drop stretches when
  its words need more room; the words never shrink to fit it, except for one very long word.
- **Motion is one drop becoming the next.** Today and practice draw the same drops, so
  Start swells one, a rating floats it off, and undo brings it back. The same goes for
  everything else: what is added falls from the button into its list, what is removed is
  drawn into its neighbour, a subject's circle grows into its page, and the mark on a tab,
  switch or choice stretches across to the new one. The bar's +
  leaves the bar as a drop to become the + in Add's field, and comes back.
- **The day ends by dividing.** After the last answer the drop shrinks to the first thing
  that was done and goes on from one to the next, leaving each its own drop. The names
  appear behind it (`mobile/src/ui/pourShape.ts`). It takes two to three seconds, and
  everything can be pressed meanwhile.
- **A finished day has one Undo, for all of it.** It stands at the right of the heading and
  asks once ("Undo all 5?"). During practice, Undo takes back only the last answer.
- **The drops on Today can be played with.** Pull one and it gives, those hanging from it
  follow, and let go it swings back. A tap only nudges it. It does nothing else, so there is
  still nothing to choose, and Start works throughout (`mobile/src/ui/sway.ts`). The tail
  grows into the room the page has.
- **A finished day is one stream of drops, not a list.** One for each thing done, joined to
  the next and winding down the page, soonest back first, so it never looks like Subjects,
  whose circles stand apart. Each is in its
  subject's colour, with when it is back. The longer it stays away the bigger it is, so a
  topic that is known well is seen to grow. The day's last drop divides into them. They
  can be pulled about and pulled apart, which does nothing (`mobile/src/ui/pond.tsx`, `pondShape.ts`, `pourShape.ts`).
- **Motion answers a tap or shows a change.** Nothing moves because a screen was opened,
  with one exception: when the app is opened, the day's drops pour out of the big one, once.
  Nothing moves by itself, and no tap waits for a movement. Small ones take `motion.blob`,
  the day's drops and a subject's page `motion.swell`. With reduced motion things are
  simply there. The shared parts are `useBlobs` and `useTween` in `mobile/src/ui/motion.ts`.
- **Pages take over, they do not perform.** `motion.page`, never a blank frame: the tabs drift
  the way the bar's highlight goes, Settings and what lies behind it come in from the right
  and leave the same way, Add only fades so its field holds still for the +. Where a drop
  runs from one page into the next, the pages swap at once. The rules are in
  `mobile/src/nav/pageMoves.ts`. What opens inside a page makes room with `Unfold`.
- **Time away costs nothing.** A day off is as calm as a finished day. After missed days Today
  says "Welcome back" and holds three things. It never says how many days were missed or how
  much is waiting. A moved date is explained in one line in the topic's sheet, nowhere else.
- **Progress is a place to look, not a thing to do.** It is one tap behind Subjects, never
  on Today. Proficiency is a long drop filling up in the subject's colour and never goes
  down; slipping is said in a word. What is only estimated is called that, and is off
  until asked for.
- **The memory sky is the one page that is always night.** One star per topic, in its
  subject's colour: brighter when better remembered, bigger when it lasts longer, a ring when
  not practised. A line joins a subject, dots join two that are easy to mix up. Stars change
  only when the weeks or the switch are moved, and never twinkle.
- **One thing leads on every page.** The levels are in `type` in `mobile/src/theme/tokens.ts`,
  each plainly apart from the next: the page (34, bold), a part of it (20), a row (16, medium),
  what is said about a row (14 to 15, muted). On Today the topic in the drop is the biggest
  thing and the count is only a `section`. On Plan today is larger than the days after it.
  Where a part is about one number, that number is its `figure` (30), one for each part.
- **Weight is for what is pressed often.** Ink and semibold for the next step, muted for
  rare actions and for values. A label over a field is quieter than what is typed in it.
- **A world behind the pages.** The ground is a pale blue, or near-black, with the subjects'
  own colours in it as drops too big to fit, very pale. They flow on when another page is
  opened and are still otherwise (`mobile/src/ui/backdrop.tsx`).
- **Plan and Progress lie on panels,** one for each day or part, white (or raised in dark)
  over the world behind. On a phone nothing else does: other lists lie straight on the page.
- **On a big screen panels are one liquid grid.** Progress, a subject's levels and
  Settings go two or three across, every row filled, and necks hold the panels together
  (`mobile/src/ui/bento.tsx`). Plan does not: days are read in order, so they stay in one column. Today stays one drop however wide it is.
- **The weeks on Plan are long drops** standing side by side, taller the fuller the week, in
  ink because a week belongs to no one subject. An exam sits on top in its subject's colour,
  and days off as a pale one (`mobile/src/ui/weekDrops.tsx`).
- **Nothing else.** Drops are flat colour: no shine, glints or shadows. No borders or
  dividers, but for the drops on Today and the subject circles: those have a 4.5px
  outline in a light tint of their own colour, and what touches shares one line around the
  whole. Only a sheet over the page has rules between its rows and casts a shadow.
- **Colours meet slowly.** When two drops touch, one colour fades into the other over
  `motion.blob`, and out again when they part (`useFades`).
- **Colour means subject, and nothing else.** Six fixed colours (`HUES` in
  `mobile/src/theme/tokens.ts`), the same in light and dark, dark enough for white text.
  This deliberately replaces the old rule that a hue never sits behind text. A joint
  between two subjects runs from one colour into the other, the only gradient there is.
  Where they touch it goes on into the hanging drop, so it is never a line between two colours.
- **Actions are ink.** Buttons and links are near-black (near-white in dark). There is no
  accent colour, so a coloured thing is never a button by virtue of its colour.
- **Ratings are four joined beads** that grow from Failed to Easy, each saying when the
  topic comes back. They are not coloured by outcome, because no answer is a wrong one.
- **Poppins** at a few sizes, in sentence case. Headlines say what is true: "Three things
  left", "You're done for today".
- **One bar at the bottom:** Today, Plan and Subjects, its end swelling into Add.
- **Words:** say "subject" and "topic". Count things, never minutes. No streaks, points or
  guilt. Reasons appear only behind "Why this?", in words and never as a formula.
- **Targets** are at least 44px, and text is at least 4.4:1 on every ground.

## Overview

**Creative North Star: "The Well-Made Tool"**

The register of Things, Bear, and Craft: calm, precise, quietly premium. Something you are
glad to open when you are tired. The interface never performs; it gets out of the way and
leaves one obvious next action.

This is a deliberate, full replacement of an earlier "library date-due slip" concept,
which tested as too austere, too dense, and too flat in hierarchy. The paper metaphor is
gone. What replaces it is soft, generous, and modern: a soft off-white ground, warmer near-white cards
floating on it with very soft shadows, one accent used sparingly, and typography doing
almost all of the hierarchical work.

The single hardest rule here is restraint about words. This product has a lot it *could*
explain, and the previous version explained all of it at once. Now the screen states what
to do; the reasoning is one tap away and never competes with the action.

**Key Characteristics:**
- Soft off-white ground and cards — never pure white — with very soft shadows
- One accent, spent only on the primary action and the active state
- Large clear type steps; hierarchy comes from size and weight, never from boxes
- Generous padding and breathing room; density is low by choice
- Status colour appears as a small dot or short label, never as a filled panel
- Every explanation is progressive: headline first, reasoning on request
- Motion is for orientation only: screens arrive, quantities draw themselves, controls
  answer instantly — and nothing moves twice for the same reason

## Colors

A neutral, slightly cool near-white system with one confident accent and three quiet
status hues that appear only in small doses.

### Primary
- **Accent Blue** (`#3b62d9`): the primary action, the active nav item, the committed
  review date, focus rings. Nothing else. Its scarcity is what makes the next action
  obvious on every screen.

### Tertiary — skill hues
Six categorical identities, markers only: violet (`#7b3fd4`), teal (`#0d8f8f`), orange
(`#d1622a`), rose (`#c0397a`), olive (`#5c8a1f`), steel (`#2f6f9e`). Lightened in dark
mode. They give the agenda, filters and skill lists scannable identity at a glance.

### Secondary
- **Overdue Red** (`#b23a32`): overdue and failed only.
- **Attention Amber** (`#8a5c07`): weak points, capacity warnings — the middle severity.
- **Steady Green** (`#3f6d60`): on track, and the plateau flag. Calm, never celebratory.

### Neutral
- **Ink** (`#1c1c1e`): primary text.
- **Secondary Ink** (`#55555f`): supporting lines and descriptions.
- **Tertiary Ink** (`#66666f`): metadata, timestamps, placeholders.
- **Ground** (`#edecea`) / **Surface** (`#fbfbf9`): page behind, cards in front. Neither is
  pure white — a full screen of `#fff` is what makes a light UI tiring to read.
- **Ambient wash**: the ground is not a flat slab. Three radial pools — cool at the top
  left, warm at the top right, cool again below the fold — are fixed to the viewport behind
  every pixel of content. Their centres are off-screen, so the effect reads as "warmer over
  here", never as a shape, and it is fixed rather than scrolled so a long page keeps one
  quiet colour.

  The wash moves the ground *away from the ink in both themes*: it darkens the light ground
  and lightens the dark one, and either way that costs contrast rather than adding it. The
  alphas are a measured ceiling, not a taste call — 0.16/0.12 in light, 0.12/0.07 in dark.
  And because the wash is fixed while content scrolls through it, any element can end up
  over any part of it: the number that matters is the worst point in the viewport, never
  the point a thing happens to sit at right now.
- **Sunken** (`#e4e3df`): inset fills — inputs, segmented controls, quiet buttons.
- **Hairline** (`#dbdad5`): list separators only. Never a card border.

### Named Rules
**The Single Accent Rule.** One accent, one job: the thing to do next. If two things in
the *content* are accent-coloured, one of them is wrong. Two things are exempt, because
neither can be mistaken for an action: the categorical skill hues below, which never mark
an action, and the two fixed pieces of chrome — the brand mark and the active navigation
item — which are in the same place on every screen and so read as furniture rather than as
a choice.

**The Consequence Colour Rule.** The four rating buttons state what will happen if you
press them, and each states it in the colour of that outcome: green for a longer interval,
amber for a shortened one, red for a reset, neutral for unchanged. This is the one place
status colour appears four times at once, and it is allowed because the four are being
compared — that is the entire purpose of the row. Making them all accent blue, as an
earlier version did, put four accents on one screen and told the reader nothing.

**The Skill Hue Rule.** Each skill carries one of six categorical hues, assigned by its
position in the skill list so the first six are always distinct. A hue may only appear as
a marker (a dot), a meter fill, or a 4px band along the *top* edge of a card — never the
left or right edge, which is the coloured-border card everyone ships. It is never text
colour, never a solid fill behind text, and never indicates status — which is why it cannot fail contrast or be confused
with overdue, attention, or steady.

**The Ground Ink Rule.** Only primary and secondary ink may sit directly on the ground,
and the accent only at display sizes. Tertiary ink clears 4.5:1 on a card but not on the
washed ground — at any wash strength worth having, it lands around 4.0:1. Tertiary is for
metadata *inside* a surface, where the card's own fill makes the wash irrelevant. Anything
small and accent-coloured that must sit on the ground carries an accent-wash chip instead,
as the onboarding step label does.

**The Button Edge Rule.** A secondary button is a sunken fill, which reads as inset on a
card but is within a few percent of the ground behind it — on the page background the
button simply disappeared. Every filled button therefore carries a 1px inset edge. Bare
buttons and the segments inside a segmented control are the exceptions: both are meant to
recede until pointed at or selected.

**The Small Dose Rule.** Status colour appears as a dot, a short label, or coloured text —
never as a filled background panel. A screen with three coloured blocks has lost its
hierarchy.

## Typography

**Font:** Poppins (with Segoe UI, -apple-system, system-ui behind it). One family
throughout, across eight sizes. No serif, no monospace as costume.

**Numerals:** tabular figures for dates, intervals, counts, and durations, so columns of
numbers line up and changing values do not shift the layout.

**Character:** The type is the design. A single humanist UI family, tightly tracked at
display sizes and comfortably loose in body copy, carrying the entire hierarchy so the
layout can stay free of rules and boxes.

### Hierarchy

Nine steps. Every `font-size` resolves to one of these tokens.

- **Hero** (700, 3rem, −0.03em): the count of things due on Today, and nothing else.
- **Display** (700, 1.75rem, −0.021em): the one page title per screen.
- **Title** (600, 1.3125rem): section headings, onboarding headings.
- **Headline** (600, 1.0625rem): the name of a practice item, card titles.
- **Body** (400, 0.9375rem, 1.6): prose. Measure capped at 66ch.
- **Callout** (500, 0.875rem): buttons, method instructions, denser interactive text.
- **Footnote** (400, 0.8125rem): supporting lines, hints, metadata.
- **Caption** (600, 0.75rem): labels, badges, nav items, column headers.
- **Input** (400, 1rem): every text field. Exactly 16px, because anything smaller
  makes iOS zoom the page when the field takes focus.

### Named Rules
**The Short Copy Rule.** A hint is one short line. Anything longer belongs behind a
disclosure or does not belong. Where a number can carry the meaning, use the number: the
day's size is a 3rem numeral, not a sentence.

**The Two-Step Rule.** Adjacent levels in the hierarchy differ by size *and* weight, never
by colour alone. If two things look similar, one of them moves a full step.

## Layout

Phone-first, single column. Content is capped at 34rem on phones, 40rem on tablet, and
sits in the right-hand column of a two-column grid on desktop.

**On phone, chrome earns its height or goes.** The masthead shows the brand and the theme
control and nothing else — it used to also stamp the date, which the date control directly
below it repeated, and on an 844px screen that pair cost a tenth of the window. Inset also
compounds fast: gutter plus card padding plus panel padding reached 120px on a 390px
screen, which is what forced the rating hints to wrap three lines deep, so a panel nested
inside a card pulls back toward the card's own edges. The primary action is full-width.

Three navigation tiers: a fixed bottom tab bar below 720px; a horizontal row under the
masthead from 720px; and a **fixed left side panel from 960px**, 15rem wide, with the
brand and theme control above the nav items and a full-height hairline dividing it from
the content.

Spacing runs 4 / 8 / 12 / 20 / 32 / 48. Cards carry 20px of internal padding, sections are
separated by 32px, and headings always have more space above than below. Density is
deliberately low: whitespace is the main tool for showing what belongs together.

## Elevation & Depth

Soft shadows, never borders, define cards. A card sits *on* the ground rather than being
cut into it. In dark mode, shadows are nearly invisible and separation comes from a
lighter surface instead.

### Shadow Vocabulary
- **Card rest** (`0 1px 2px rgb(0 0 0 / 0.04), 0 4px 12px rgb(0 0 0 / 0.05)`): every card.
- **Card lift** (`0 2px 6px rgb(0 0 0 / 0.05), 0 10px 24px rgb(0 0 0 / 0.08)`): what a card
  rises to under the pointer. Only cards you can actually act on ever lift.
- **Card raised** (`0 2px 4px rgb(0 0 0 / 0.05), 0 12px 28px rgb(0 0 0 / 0.09)`): the
  active recall panel and the fixed bottom bar, which float above their surroundings.
- **Accent glow** (`0 4px 14px rgb(59 98 217 / 0.28)`): a coloured shadow cast by the
  primary button and the brand mark, and by nothing else.

### Named Rules
**The No Border Rule.** Cards get a shadow, never a 1px border, and never both. Hairlines
exist only to separate rows inside a single card.

**The Honest Lift Rule.** Depth is a promise that something happens when you press. A card
that lifts under the pointer must be clickable in its own right — pressing anywhere on a
practice card starts it, which is why it may lift; an agenda day is only a container, so
it holds still. A practice card that is already open is a workspace, not a target, and
stops lifting.

## Motion

Motion answers two questions and no others: **where did this come from**, and **did my
action land**. Nothing moves to be charming. What makes the app feel alive is that almost
everything responds to touch instantly, not that anything performs.

### Durations
Three, one per job. Anything that does not fit one of them is the wrong length.
- **130ms** — a control answering a pointer: hover, press, focus, fill swap.
- **260ms** — one element arriving or opening: the recall panel, a disclosure, a notice.
- **440ms** — a whole screen arriving, and anything drawing a quantity.

### Easing
- **`cubic-bezier(0.32, 0.72, 0, 1)`** for state: a firm, unshowy settle.
- **`cubic-bezier(0.22, 1, 0.36, 1)`** for arrival: an ease-out-quint. Lively with no
  overshoot — a bounce curve was tried and reads as dated.

### Vocabulary
- **Rise** — 10px up, fading in. How a block of a screen arrives.
- **Sweep** — `scaleX` from its own origin. Anything that draws a *quantity*: the capacity
  bar, the per-skill meters, the coloured band naming a card's skill, the onboarding
  progress segment.
- **Pop** — scale from 0.7. Reserved for the day's count, which is the one number on the
  screen that matters.
- **Disclose** — 6px down, fading in. Content that opened in place.
- **Settle** — rise plus a slight scale. The one authored moment: a rating landing.
- **Ring** — a single expanding ring, once, when the day is finished.

### Named Rules
**The Arrival Rule.** A screen animates when the user *arrives* at it, never when it
merely re-renders. This app re-renders on every rating, and replaying the page after each
tap would make the most-repeated action in the product the most tiring one. "Arrival"
means the route changed, the onboarding step advanced, the day being viewed changed, or
the agenda's horizon or skill filter changed — anything that replaces what is on screen.

**The Stagger Cap Rule.** A screen arrives one block at a time, 26ms apart, and the offset
stops accumulating after seven. Past roughly a fifth of a second the page stops feeling
responsive and starts feeling slow.

**The Unit Rule.** The things that stagger are the blocks a screen is *made of* — a
practice card, a day in the agenda, a step's heading — never individual words, rows, or
list items. A list of practice cards arrives card by card; the cards' contents do not.

**The Reduced Motion Rule.** `prefers-reduced-motion: reduce` collapses every duration
*and every delay* to nothing. Resetting duration alone is a bug: a staggered element with
`animation-fill-mode: both` would sit invisible for its delay and then snap in.

## Shapes

Softly rounded and consistent: 18px on cards, 12px on buttons, inputs, and inset fills,
8px on small chips and badges, and full pills only on status dots and counts. Nothing in
the system is square.

## Components

### Buttons
- **Primary:** accent fill, white text, 12px radius, 12/20px padding, 44px minimum height.
  The only element in the system that casts a coloured shadow — that, and not a second
  accent somewhere, is what makes it read as the one thing to do next.
- **Secondary:** sunken fill, ink text, same geometry. The default for anything not primary.
- **Plain:** text only in secondary ink, for dismiss and cancel.
- **States:** hover darkens the fill by one step and, on the primary only, lifts it 1px;
  focus draws a 2px accent ring at 2px offset; active presses to 0.96 scale. Focus is
  never removed.

### Brand mark
Three joined drops, each bigger than the last, as the time grows before a topic is back:
plum, green and blue. It has no outline at any size, unlike the drops on the pages. It is drawn by the same code as the
drops on Today (`mobile/src/ui/logo.tsx`), and the images in `mobile/assets` are the same
drawing. The name beside it is Unbounded Bold, the only thing that is. On a phone it is the first line of
Today, with a short date and Settings at the other end. Chrome, not an
action — see the Single Accent Rule.

### Cards
20px padding, 14px radius, white surface, card-rest shadow, no border. Cards group
genuinely separable things — a practice item, a form, a result. Never used to fence off a
paragraph.

### Agenda (signature)
The Upcoming schedule. One card per day (or week / month / quarter as the horizon
widens), headed by the date and a review count, and divided inside by skill. Below three
months there are too many reviews to name, so each skill shows a count and a spread of
days instead of a list. The card answers three questions in reading order: when, which
skill, and what.

Never shows a duration. Effort estimates are the user's to make, so the app reports what
it knows — how many things are due, and which — and nothing it would have to invent.

### Practice item (signature)
A card per due item. Title in headline weight, a small coloured status dot before it when
it is not on track, a one-line method summary in secondary ink, and a single primary
button. Everything else — the full method detail, the interleaving partner, the reasoning
behind a flag — lives behind a quiet "Why this?" disclosure and is closed by default.

### Disclosure (signature)
The mechanism that keeps this product's explanatory weight off the screen. A small plain
control labelled in the product's own words ("Why this?", "Show detail") that expands in
place. The interface is expected to look under-explained until asked.

### Inputs
Sunken fill, no border at rest, 12px radius, 44px minimum height, 16px font size so iOS
does not zoom. Focus swaps the fill to surface and adds the accent ring.

**Choosing several of a short list uses toggle chips, never a multi-select.** A native
`<select multiple>` on a phone is a small scrolling box that gives no sign more than one
option can be picked and needs a precise tap per row. The chips are real checkboxes sharing
one name, so the form and the accessibility tree are unchanged.

### Navigation
Bottom tabs on phone, top row on tablet, left panel on desktop. The active item is accent
text on an accent-wash pill; inactive is tertiary ink.

On phone the bar is a **floating pill**, inset from all three edges and frosted, so content
passes under it instead of stopping at a strip welded to the window. Each tab is an icon
over a label, and the active pill is a *single element that slides* between tabs rather
than four that switch on and off — the tabs are equal-width, so it steps by exactly its own
width and never needs measuring.

Counts are badges on the icon, not items in the column. In flow they made the two tabs that
carry a count taller than the two that do not, which put the four labels at three different
heights. Overdue outranks selected: the tab you are standing on is the one most likely to
be overdue, and that is exactly when the red must survive.

**Icons** come from the product's own vocabulary, not a generic set: the point you are at
(a ring around a filled centre), adding to the record (a plus), dates ahead (a calendar),
and one meter per track (three bars of decreasing length).

## Do's and Don'ts

### Do:
- **Do** lead every screen with one display-size title and exactly one primary action.
- **Do** put reasoning behind a disclosure, closed by default.
- **Do** separate rows inside a card with hairlines, and separate cards with space.
- **Do** use tabular figures for every date, interval, count and duration.
- **Do** keep touch targets at 44px and the primary action inside the thumb arc.
- **Do** count load in items. Never print an estimated duration for practice.
- **Do** group any list that spans more than one skill by skill.
- **Do** animate a screen on arrival, and let it hold still while it updates.
- **Do** give every quantity — bar, meter, band, progress segment — a sweep from its origin.

### Don't:
- **Don't** put a border and a shadow on the same element, or a border on a card at all.
- **Don't** fill a panel with a status colour; a dot or coloured label is the whole dose.
- **Don't** show two accent-coloured elements on one screen.
- **Don't** use a skill hue as text colour, as a fill behind text, or to mean status.
- **Don't** print more than two lines of explanation before the primary action.
- **Don't** reintroduce serif or monospace faces; one family carries the whole system.
- **Don't** replay a screen's entrance on a re-render — rating an item must not move the page.
- **Don't** lift, glow, or otherwise imply depth on something that cannot be acted on.
- **Don't** stagger rows, words, or list items; only the blocks a screen is made of.

## The first run

A new install plays through one example day before it asks anything: the big drop with
Start, the question "How did it go?", and when the topic is back. It is drawn with the
parts of the real day (`Tour.tsx`), so the real one is known already. The waits come from
the real schedule. Nothing in it is saved, it can be skipped, and Settings has it under
"Example day".

Setup then asks for the subjects, and for each one in turn what has been covered. There
is no subject to pick on the way. A line over the button says what the list turns into:
"4 for today, 1 for the days after".

Then a walk around the app, on the real pages with what was just typed in: Today, Plan,
Subjects, Progress, Settings, Add (`nav/guide.ts`). The words are in a drop of the bar's
own ink that grows out of the bar at the place they are about, and glides along it. On a
wide window it stands in the side menu, over none of the page. Nothing is blocked: a tap
on a tab takes the walk along, and starting to study ends it. "Tour of the app" in
Settings plays it again.

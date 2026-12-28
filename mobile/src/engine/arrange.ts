import { addDays, Day, dayOf, daysBetween, parseDay } from './dates';
import { activeTopics, byUrgency, targetOf } from './plan';
import { applyRating } from './schedule';
import { DaysOff, Doc, Rating, Review, Skill, Topic } from './types';

/**
 * Where reviews really land. The saved `due_on` is what the ratings earned, and
 * is never changed here. `arrange` works out a copy for the screens in which
 * reviews keep clear of days off, come round once more before an exam, and are
 * spread out after time away. Take a day off back or move an exam, and the
 * dates follow by themselves.
 */

/** How many topics the first day back holds. */
export const BACK_TOPICS = 3;
/** Missed this many days with something waiting, and the next one is a day back. */
export const AWAY_DAYS = 3;

/** The study days before an exam that are used first, and how many calendar days it may grow to. */
const STRETCH = 7;
const EXAM_REACH = 14;
/** A review set for a day off moves at most this far from it. */
const NEAR = 7;
/** What waited is spread over this many study days, or more when they are full. */
const SPREAD = 7;
/** A day back is remembered this long, so the rest does not arrive all at once the day after. */
const LOOK_BACK = 14;

export type Situation =
  | { kind: 'normal' }
  /** A day off. `until` is the first day after it that is not one. */
  | { kind: 'off'; until: Day }
  /** The first day after `away` missed days. It stays one until the day is over. */
  | { kind: 'back'; away: number };

export function isOff(doc: Doc, day: Day): boolean {
  return doc.settings.days_off.some((o) => o.from <= day && day <= o.to);
}

/** The days off in order, with those that touch or overlap made into one. */
export function breaksOf(doc: Doc): DaysOff[] {
  const out: DaysOff[] = [];
  for (const o of doc.settings.days_off.filter((x) => x.from <= x.to).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))) {
    const last = out[out.length - 1];
    if (last && o.from <= addDays(last.to, 1)) {
      if (o.to > last.to) last.to = o.to;
    } else out.push({ from: o.from, to: o.to });
  }
  return out;
}

const breakAt = (breaks: DaysOff[], day: Day) => breaks.find((b) => b.from <= day && day <= b.to);

/** `day` itself, or the first day after it that is not off. */
export function nextOn(doc: Doc, day: Day): Day {
  const b = breakAt(breaksOf(doc), day);
  return b ? addDays(b.to, 1) : day;
}

/** `day` itself, or the last day before it that is not off. */
export function lastOn(doc: Doc, day: Day): Day {
  const b = breakAt(breaksOf(doc), day);
  return b ? addDays(b.from, -1) : day;
}

/** The date the ratings gave, whether or not `arrange` has been over the topic. */
export function setFor(topic: Topic): Day {
  return topic.arranged?.from ?? topic.due_on;
}

export type ExamRun = {
  exam: Day;
  /** The last day before the exam that is not off. */
  last: Day;
  /** Practised on this day or later, and it is fresh enough. */
  first: Day;
  /** The last study days, the latest first, and the ones before them. */
  near: Day[];
  far: Day[];
};

/** The days leading up to an exam. Days off just before it push the run further back. */
function runUp(breaks: DaysOff[], exam: Day): ExamRun {
  const reach = addDays(exam, -EXAM_REACH);
  const days: Day[] = [];
  let d = addDays(exam, -1);
  while (d >= reach || days.length < STRETCH) {
    const b = breakAt(breaks, d);
    if (!b) days.push(d);
    d = addDays(b ? b.from : d, -1);
  }
  const near = days.slice(0, STRETCH);
  const earliest = near[STRETCH - 1];
  return { exam, last: days[0], first: earliest < reach ? earliest : reach, near, far: days.slice(STRETCH) };
}

/** The run-up to a subject's exam, or null when there is none ahead. */
export function examRun(doc: Doc, skill: Skill, day: Day): ExamRun | null {
  const exam = targetOf(doc, skill);
  return exam && exam > day ? runUp(breaksOf(doc), exam) : null;
}

type Rated = { review: Review; day: Day };
type Event = { at: string; pushed: boolean; day: () => Day };

type History = {
  /** Every active day of the last weeks, and the latest one before them. */
  active: Day[];
  /** The last weeks' reviews, by topic. */
  recent: Map<string, Rated[]>;
  /** Everything that ever set a date, for the topics in `recent`. */
  events: () => Map<string, Event[]>;
};

function historyOf(doc: Doc, today: Day): History {
  // Timestamps are UTC and days are local, so the cut leaves room. Only what is
  // near is turned into days: that is the slow part of a long history.
  const cut = addDays(today, -LOOK_BACK - 3);
  const active = new Set<Day>();
  const recent = new Map<string, Rated[]>();
  let older = '';
  for (const review of doc.reviews) {
    if (review.rated_at < cut) {
      if (review.rated_at > older) older = review.rated_at;
      continue;
    }
    const day = dayOf(review.rated_at);
    active.add(day);
    const list = recent.get(review.topic_id);
    if (list) list.push({ review, day });
    else recent.set(review.topic_id, [{ review, day }]);
  }
  for (const e of doc.log_entries) {
    if (e.created_at >= cut) active.add(dayOf(e.created_at));
    else if (e.created_at > older) older = e.created_at;
  }
  if (older) active.add(dayOf(older));
  for (const s of doc.skills) for (const h of s.homework) if (h.done_on) active.add(h.done_on);

  let events: Map<string, Event[]> | null = null;
  return {
    active: [...active].sort(),
    recent,
    events: () => {
      if (events) return events;
      events = new Map([...recent.keys()].map((id) => [id, []]));
      for (const r of doc.reviews) events.get(r.topic_id)?.push({ at: r.rated_at, pushed: r.rating === 'pushed', day: () => dayOf(r.rated_at) });
      for (const e of doc.log_entries) if (e.topic_id) events.get(e.topic_id)?.push({ at: e.created_at, pushed: false, day: () => e.studied_on });
      return events;
    },
  };
}

type Before = { due: Day; interval: number; last: Day };

/**
 * A topic as it was when `day` began, or null if it has not been rated since.
 * The old date is not saved, but it follows from what came before: the last
 * time it was practised, and the gap it had when it was next rated.
 */
function before(h: History, topic: Topic, day: Day): Before | null {
  let first: Review | null = null;
  for (const r of h.recent.get(topic.id) ?? []) if (r.day >= day && (!first || r.review.rated_at < first.rated_at)) first = r.review;
  if (!first) return null;

  let set: Event | null = null;
  let practised: Event | null = null;
  for (const e of h.events().get(topic.id)!) {
    if (e.at >= first.rated_at) continue;
    if (!set || e.at > set.at) set = e;
    if (!e.pushed && (!practised || e.at > practised.at)) practised = e;
  }
  const interval = first.prev_interval;
  let due: Day;
  if (set) due = addDays(set.day(), set.pushed ? 1 : interval);
  else {
    // Nothing on record. It was rated, so it was most likely due.
    due = addDays(dayOf(topic.created_at), interval);
    if (!(due < day)) due = day;
  }
  return { due, interval, last: practised ? practised.day() : addDays(due, -interval) };
}

/** Days strictly between the two that were not days off. */
function missedBetween(breaks: DaysOff[], a: Day, b: Day): number {
  let n = daysBetween(a, b) - 1;
  for (const o of breaks) {
    const from = o.from > a ? o.from : addDays(a, 1);
    const to = o.to < b ? o.to : addDays(b, -1);
    if (from <= to) n -= daysBetween(from, to) + 1;
  }
  return n;
}

type Back = { day: Day; away: number };

/**
 * The latest day back, up to `next`: the first study day from today on. What
 * has been done today is left out, so the answer holds until the day is over.
 */
function backOf(doc: Doc, h: History, breaks: DaysOff[], today: Day, next: Day): Back | null {
  const past = h.active.filter((d) => d < today);
  const oldest = addDays(today, -LOOK_BACK);
  let topics: Topic[] | null = null;

  for (let i = past.length; i >= 0; i--) {
    const day = i === past.length ? next : past[i];
    if (day < oldest) return null;
    let prev: Day | undefined = past[i - 1];
    if (!prev) {
      const first = doc.topics.reduce((m, t) => (!m || t.created_at < m ? t.created_at : m), '');
      if (!first) return null;
      prev = dayOf(first);
    }
    if (!(prev < day)) continue;
    const away = missedBetween(breaks, prev, day);
    if (away < AWAY_DAYS) continue;
    topics ??= activeTopics(doc, today);
    const since = day < today ? day : today;
    // Something added on the day itself was not waiting for anyone.
    if (topics.some((t) => (before(h, t, since)?.due ?? setFor(t)) < day && dayOf(t.created_at) < since)) return { day, away };
  }
  return null;
}

/** Works on the saved document and on an arranged one alike. */
export function situationOn(doc: Doc, day: Day): Situation {
  if (isOff(doc, day)) return { kind: 'off', until: nextOn(doc, day) };
  const back = backOf(doc, historyOf(doc, day), breaksOf(doc), day, day);
  return back?.day === day ? { kind: 'back', away: back.away } : { kind: 'normal' };
}

type Why = NonNullable<Topic['arranged']>['why'];
type Placed = Map<string, { day: Day; why: Why }>;
type Item = { topic: Topic; run: ExamRun | null; ownExam: boolean; due: Day; interval: number; last: () => Day; done: boolean };

type Scene = {
  doc: Doc;
  /** The first study day from today on. */
  now: Day;
  breaks: DaysOff[];
  back: Day | null;
};

type Limits = {
  /** The first day anything may be moved to. */
  min: Day;
  /** Rated today already. */
  done: number;
  /** What `now` holds before any topic is looked at. */
  load: number;
  /** Already decided to be on `now`. */
  held?: Map<string, Why>;
};

/**
 * One placer with one count of what each day holds. Dates that stand go in
 * first. Then whatever has to happen before an exam, because it has the fewest
 * days to choose from, and last what can go anywhere.
 */
function place({ doc, now, breaks, back }: Scene, items: Item[], { min, done, load: already, held }: Limits): Placed {
  const out: Placed = new Map();
  const load = new Map<Day, number>([[now, already]]);
  const capacity = Math.max(1, doc.settings.daily_capacity);
  const roomOn = (d: Day) => (d === now && back === now ? Math.min(capacity, BACK_TOPICS) : capacity);
  const add = (d: Day) => load.set(d, (load.get(d) ?? 0) + 1);
  const put = (i: Item, day: Day, why: Why) => {
    out.set(i.topic.id, { day, why });
    add(day);
  };
  const stay = (i: Item) => add(i.due < now ? now : i.due);
  /** The emptiest of `days` with room, the first of them on a tie. `full` allows one without. */
  const best = (days: Day[], ok: (d: Day) => boolean, full = false): Day | null => {
    let pick: Day | null = null;
    let least = Infinity;
    for (const d of days) {
      const n = load.get(d) ?? 0;
      if (n >= least || (!full && n >= roomOn(d)) || !ok(d)) continue;
      pick = d;
      least = n;
    }
    return pick;
  };

  const waiting: Item[] = [];
  const exam: Item[] = [];
  const off: Item[] = [];
  for (const i of items) {
    const why = held?.get(i.topic.id);
    if (why) put(i, now, why);
    else if (back && i.due <= back) waiting.push(i);
    else if (i.run && i.topic.exam_weight > 0 && i.due > i.run.last && i.run.last >= min && i.last() < i.run.first) exam.push(i);
    else if (breakAt(breaks, i.due)) off.push(i);
    else stay(i);
  }

  /** The day it must not go past: the last before its exam, when it was set for before then. */
  const limitOf = (i: Item): Day | null =>
    i.run && (i.topic.exam_weight > 0 || i.ownExam) && i.due <= i.run.last && i.run.last >= min ? i.run.last : null;

  // Back after time away.
  let rest: Item[] = [];
  const later: Day[] = [];
  const laterAt = (n: number): Day => {
    while (later.length <= n) {
      const d = addDays(later[later.length - 1] ?? back!, 1);
      const b = breakAt(breaks, d);
      later.push(b ? addDays(b.to, 1) : d);
    }
    return later[n];
  };
  if (waiting.length) {
    const byId = new Map(waiting.map((i) => [i.topic.id, i]));
    rest = byUrgency(doc, waiting.map((i) => ({ ...i.topic, due_on: i.due, interval_days: i.interval, arranged: undefined })), now).map((t) => byId.get(t.id)!);
    if (back === now && min === now) {
      let room = roomOn(now) - done;
      rest = rest.filter((i) => {
        if (!i.done && room-- <= 0) return true;
        put(i, now, 'back');
        return false;
      });
    }
  }
  const spread = (i: Item) => {
    const limit = limitOf(i);
    const ok = (d: Day) => d >= min && (!limit || d <= limit);
    laterAt(SPREAD - 1);
    let day = best(later.slice(0, SPREAD), ok);
    for (let n = SPREAD; !day && n < 400; n++) {
      const d = laterAt(n);
      if (limit && d > limit) break;
      if (ok(d) && (load.get(d) ?? 0) < roomOn(d)) day = d;
    }
    // No room left before the exam: better a full day than one after it.
    put(i, day ?? best(later, ok, true) ?? now, 'back');
  };

  // Set for a day off.
  const orders = new Map<Day, { days: Day[]; after: Day[] }>();
  const around = (due: Day) => {
    let o = orders.get(due);
    if (!o) {
      const b = breakAt(breaks, due)!;
      const free = (d: Day) => d >= min && !breakAt(breaks, d);
      const span = (from: Day, by: number) => Array.from({ length: NEAR }, (_, n) => addDays(from, by * (n + 1))).filter(free);
      const after = span(b.to, 1);
      const far = new Map([...span(b.from, -1), ...after].map((d) => [d, Math.abs(daysBetween(due, d))]));
      o = { days: [...far.keys()].sort((x, y) => far.get(x)! - far.get(y)! || (x < y ? -1 : 1)), after };
      orders.set(due, o);
    }
    return o;
  };
  const clear = (i: Item) => {
    const { days, after } = around(i.due);
    const limit = limitOf(i);
    const last = i.last();
    const ok = (d: Day) => d > last && (!limit || d <= limit);
    const day = best(days, ok) ?? best(after, ok, true);
    if (day) put(i, day, 'off');
    else stay(i);
  };
  off.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));

  for (const i of rest) if (limitOf(i)) spread(i);
  for (const i of off) if (limitOf(i)) clear(i);

  // Once more before an exam. The nearest exam first: the others have longer.
  exam.sort((a, b) =>
    a.run!.exam !== b.run!.exam
      ? a.run!.exam < b.run!.exam ? -1 : 1
      : b.topic.exam_weight - a.topic.exam_weight || a.interval - b.interval,
  );
  const loose: Item[] = [];
  for (const i of exam) {
    const last = i.last();
    const ok = (d: Day) => d >= min && d > last;
    const day = best(i.run!.near, ok) ?? best(i.run!.far, ok);
    if (day) put(i, day, 'exam');
    else if (breakAt(breaks, i.due)) loose.push(i);
    else stay(i);
  }

  for (const i of off) if (!limitOf(i)) clear(i);
  for (const i of loose) clear(i);
  for (const i of rest) if (!limitOf(i)) spread(i);
  return out;
}

/**
 * The document with every topic's `due_on` where the review really lands. Safe
 * to run on its own result.
 *
 * What today holds is decided from how things stood when it began, so a rating
 * never brings another topic into it. The days after are worked out from how
 * things stand now.
 */
export function arrange(doc: Doc, day: Day): Doc {
  const breaks = breaksOf(doc);
  const now = nextOn(doc, day);
  const h = historyOf(doc, day);
  const back = backOf(doc, h, breaks, day, now)?.day ?? null;
  const topics = activeTopics(doc, day);

  const runs = new Map<Day, ExamRun>();
  const skills = new Map(
    doc.skills.map((skill) => {
      const exam = targetOf(doc, skill);
      let run: ExamRun | null = null;
      if (exam && exam > day) {
        run = runs.get(exam) ?? runUp(breaks, exam);
        runs.set(exam, run);
      }
      return [skill.id, { run, ownExam: !!skill.target_date }];
    }),
  );

  let placed: Placed = new Map();
  if (back || breaks.length || runs.size) {
    const itemOf = (topic: Topic, was: Before | null = null): Item => {
      const due = was?.due ?? setFor(topic);
      return {
        topic,
        ...skills.get(topic.skill_id)!,
        due,
        interval: was?.interval ?? topic.interval_days,
        last: () => was?.last ?? (topic.last_reviewed_at ? dayOf(topic.last_reviewed_at) : addDays(due, -topic.interval_days)),
        done: !!was,
      };
    };
    const scene: Scene = { doc, now, breaks, back };

    // Rated today and gone from it. One that is due again today is still to do.
    const done = new Set<string>();
    if (now === day) {
      const again = new Set(topics.filter((t) => setFor(t) <= day).map((t) => t.id));
      for (const [id, list] of h.recent) if (!again.has(id) && list.some((r) => r.day === day)) done.add(id);
    }

    if (!done.size) placed = place(scene, topics.map((t) => itemOf(t)), { min: now, done: 0, load: 0 });
    else {
      const live = new Set(topics.map((t) => t.id));
      const gone = [...done].filter((id) => !live.has(id)).length;
      const start = place(scene, topics.map((t) => itemOf(t, done.has(t.id) ? before(h, t, day) : null)), { min: now, done: done.size, load: gone });
      const held = new Map<string, Why>();
      for (const [id, p] of start) if (p.day === now && !done.has(id)) held.set(id, p.why);
      placed = place(scene, topics.map((t) => itemOf(t)), { min: addDays(day, 1), done: done.size, load: done.size, held });
    }

    // Nothing is due on a day off, not even what was late before it.
    if (now !== day) for (const t of topics) if (!placed.has(t.id) && setFor(t) < now) placed.set(t.id, { day: now, why: 'off' });
  }

  let changed = false;
  const next = doc.topics.map((t) => {
    const from = setFor(t);
    const p = placed.get(t.id);
    if (!p || p.day === from) {
      if (!t.arranged) return t;
      changed = true;
      const { arranged: _, ...plain } = t;
      return { ...plain, due_on: from };
    }
    if (t.arranged && t.due_on === p.day && t.arranged.why === p.why) return t;
    changed = true;
    return { ...t, due_on: p.day, arranged: { from, why: p.why } };
  });
  return changed ? { ...doc, topics: next } : doc;
}

/** Days from `day` until the topic really comes back, if it is given `rating` now. What the answers promise. */
export function comesBackIn(doc: Doc, day: Day, topicId: string, rating: Rating, usual: number): number {
  const topic = doc.topics.find((t) => t.id === topicId);
  const skill = topic && doc.skills.find((s) => s.id === topic.skill_id);
  if (!topic || !skill) return usual;

  // The same steps as the store's `rate`. The moment only has to be on this day
  // and after everything else done on it, as the real one will be.
  const { plateau: _p, weakened: _w, ...outcome } = applyRating(topic, skill.genre, rating, day, skill.calibration);
  const noon = parseDay(day);
  const starts = new Date(new Date(noon).setHours(0, 0, 0, 0)).toISOString();
  const ends = new Date(new Date(noon).setHours(24, 0, 0, 0)).toISOString();
  let at = '';
  for (const r of doc.reviews) if (r.rated_at >= starts && r.rated_at < ends && r.rated_at > at) at = r.rated_at;
  at ||= noon.toISOString();

  const { arranged: _a, ...plain } = topic;
  const after: Topic = { ...plain, ...outcome, last_reviewed_at: rating === 'pushed' ? topic.last_reviewed_at : at };
  const review: Review = {
    id: 'if', topic_id: topicId, rating, felt_shaky: false, rated_at: at,
    prev_interval: topic.interval_days, next_interval: outcome.interval_days, updated_at: at,
  };
  const then = arrange({ ...doc, topics: doc.topics.map((t) => (t.id === topicId ? after : t)), reviews: [...doc.reviews, review] }, day);
  return daysBetween(day, then.topics.find((t) => t.id === topicId)!.due_on);
}

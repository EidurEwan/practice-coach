import { isLight, LIGHT_TOPICS } from './exams';
import { BACK_TOPICS, isOff, setFor, situationOn } from './arrange';
import { addDays, daysBetween, Day, dayOf, formatShort, lateWords, weekStart } from './dates';
import {
  curveFor,
  FORMAT_LADDER,
  Genre,
  genreBadge,
  isPerItem,
  methodFor,
  TOP_OF_LADDER,
} from './genres';
import { Doc, Skill, Topic } from './types';

export type Flag = 'overdue' | 'weak' | 'deadline' | 'plateau' | 'collide';

/** The order the day is built in. The focus set is simply the front of it. */
const RANK: Flag[] = ['overdue', 'weak', 'deadline', 'plateau', 'collide'];

export const FLAG_LABEL: Record<Flag, string> = {
  overdue: 'Overdue',
  weak: 'Priority weak point',
  deadline: 'Pre-deadline',
  plateau: 'Plateau',
  collide: 'Discrimination drill',
};

export type PlanItem = {
  topic: Topic;
  skill: Skill;
  flags: Flag[];
  /** The single badge shown on the card — the highest-ranked flag it carries. */
  flag: Flag | null;
  daysLate: number;
  lateLabel: string;
  method: string;
  /** Reasoning work is never scheduled alone. */
  partner: Topic | null;
  /** Set when a confusable pair pushed this out of today's set. */
  heldApartFrom: Topic | null;
  /** A confusable partner, both now stable, deliberately practised alongside. */
  collideWith: Topic | null;
  reasons: string[];
};

export type Plan = {
  day: Day;
  /** What the day has room for: the limit in Settings, fewer on the first day back, and none on a day off. */
  capacity: number;
  /** A short day, or one with a practice exam. What is left over waits for the next. */
  light: boolean;
  /** Topics already dealt with on this day. They use up its capacity. */
  done: number;
  /** Everything due today or earlier, ranked. */
  due: PlanItem[];
  /** The front of that list, up to what is left of the capacity. */
  focus: PlanItem[];
  /** The rest — ranked, never a to-do list. */
  backlog: PlanItem[];
  /** How far over capacity the day is, before any redistribution. */
  over: number;
  /** Movable overflow: not overdue, not a weak point. */
  movable: PlanItem[];
};

/** A skill's season is over once its target date has passed. */
export function seasonEnded(skill: Skill, day: Day): boolean {
  return !!skill.target_date && skill.target_date < day;
}

/**
 * Skills that schedule: not archived, not paused by hand, and — when a day is
 * given — not past their target date. A finished season stops scheduling but
 * deletes nothing; extending or clearing the date brings it all back.
 */
export function schedulingSkills(doc: Doc, day?: Day): Skill[] {
  return doc.skills.filter((s) => !s.archived_at && !s.paused_at && !(day && seasonEnded(s, day)));
}

export function skillById(doc: Doc, id: string): Skill | undefined {
  return doc.skills.find((s) => s.id === id);
}

export function activeTopics(doc: Doc, day?: Day): Topic[] {
  const live = new Set(schedulingSkills(doc, day).map((s) => s.id));
  return doc.topics.filter((t) => !t.archived_at && t.state !== 'paused' && live.has(t.skill_id));
}

/** Seasons that have ended and not been dealt with, for Today to say so. */
export function endedSeasons(doc: Doc, day: Day): { skill: Skill; topics: number; ratings: number }[] {
  return doc.skills
    .filter((s) => !s.archived_at && !s.paused_at && seasonEnded(s, day))
    .map((skill) => {
      const ids = new Set(doc.topics.filter((t) => t.skill_id === skill.id && !t.archived_at).map((t) => t.id));
      return { skill, topics: ids.size, ratings: doc.reviews.filter((r) => ids.has(r.topic_id) && r.rating !== 'pushed').length };
    });
}

/** A topic is shaky while its interval is inside the Learning band. */
export function isShaky(t: Topic): boolean {
  return t.interval_days < 10;
}

/** The date a skill is working towards: its own, or the exam date in Settings. */
export function targetOf(doc: Doc, skill: Skill): Day | null {
  return skill.target_date ?? doc.settings.exam_date;
}

export type Exam = { day: Day; skill: Skill };

/** Every exam from `day` on, the first one first. The date in Settings only counts for a subject with something in it. */
export function examsAhead(doc: Doc, day: Day): Exam[] {
  const filled = new Set(activeTopics(doc, day).map((t) => t.skill_id));
  return schedulingSkills(doc, day)
    .flatMap((skill) => {
      const exam = targetOf(doc, skill);
      return exam && exam >= day && (skill.target_date || filled.has(skill.id)) ? [{ day: exam, skill }] : [];
    })
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

function inDeadlineWindow(doc: Doc, skill: Skill, day: Day): boolean {
  const target = targetOf(doc, skill);
  if (!target) return false;
  const left = daysBetween(day, target);
  return left >= 0 && left <= doc.settings.pre_deadline_days;
}

function flagsFor(t: Topic, day: Day, deadline: boolean): Flag[] {
  const out: Flag[] = [];
  if (daysBetween(t.due_on, day) > 0) out.push('overdue');
  if (t.penalty < 1) out.push('weak');
  if (deadline) out.push('deadline');
  if (t.format_rung > 0) out.push('plateau');
  return out;
}

function rankOf(flags: Flag[]): number {
  for (let i = 0; i < RANK.length; i++) if (flags.includes(RANK[i])) return i;
  return RANK.length;
}

function primaryFlag(flags: Flag[]): Flag | null {
  for (const f of RANK) if (flags.includes(f)) return f;
  return null;
}

type Flagged = { topic: Topic; flags: Flag[]; daysLate: number };

/** This close to its exam, a subject goes before the others. */
const EXAM_FIRST = 7;

/** Days to the exam when it is that close and the topic is on it, or null. */
function examNear(doc: Doc, skill: Skill, topic: Topic, day: Day): number | null {
  const target = targetOf(doc, skill);
  const left = target && topic.exam_weight > 0 ? daysBetween(day, target) : -1;
  return left >= 0 && left <= EXAM_FIRST ? left : null;
}

/**
 * Most urgent first. An exam within the week comes before everything else, the
 * nearest one first. After that, two days late is a lot for a topic that comes
 * back daily and little for one that comes back monthly, so lateness is measured
 * against the topic's own gap.
 *
 * Among those with the same rank whose exam is close, the
 * one that counts for more goes first. They trade the places they already have:
 * comparing them one way with each other and another way with the rest could go
 * round in a circle.
 */
function sortUrgent<T extends Flagged>(doc: Doc, day: Day, items: T[]): T[] {
  const skills = new Map(doc.skills.map((s) => [s.id, s]));
  const exam = new Map(items.map((i) => [i.topic.id, examNear(doc, skills.get(i.topic.skill_id)!, i.topic, day) ?? Infinity]));
  const late = (i: T) => i.daysLate / Math.max(1, i.topic.interval_days);
  const out = [...items].sort((a, b) => {
    const [n, m] = [exam.get(a.topic.id)!, exam.get(b.topic.id)!];
    if (n !== m) return n - m;
    const r = rankOf(a.flags) - rankOf(b.flags);
    if (r !== 0) return r;
    if (late(a) !== late(b)) return late(b) - late(a);
    const [x, y] = [setFor(a.topic), setFor(b.topic)];
    return x < y ? -1 : x > y ? 1 : 0;
  });
  const close = new Set(doc.skills.filter((s) => inDeadlineWindow(doc, s, day)).map((s) => s.id));
  if (!close.size) return out;
  const places = new Map<string, number[]>();
  out.forEach((i, at) => {
    if (!close.has(i.topic.skill_id)) return;
    const rank = `${exam.get(i.topic.id)} ${rankOf(i.flags)}`;
    places.set(rank, (places.get(rank) ?? []).concat(at));
  });
  for (const at of places.values()) {
    const sorted = at.map((n) => out[n]).sort((a, b) => b.topic.exam_weight - a.topic.exam_weight);
    at.forEach((n, i) => (out[n] = sorted[i]));
  }
  return out;
}

/** Pairs of things you mix up, both directions. */
function mixupsOf(doc: Doc): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const p of doc.pairs) {
    out.set(p.topic_a, (out.get(p.topic_a) ?? []).concat(p.topic_b));
    out.set(p.topic_b, (out.get(p.topic_b) ?? []).concat(p.topic_a));
  }
  return out;
}

/**
 * Once both of a confusable pair are stable, they stop being held apart and
 * are practised together on purpose: discrimination is the point.
 */
function colliderOf(topic: Topic, mixups: Map<string, string[]>, live: Map<string, Topic>): Topic | null {
  if (isShaky(topic)) return null;
  return (mixups.get(topic.id) ?? []).map((id) => live.get(id)).find((o): o is Topic => !!o && !isShaky(o)) ?? null;
}

/** The topics in the order the day would take them. */
export function byUrgency(doc: Doc, topics: Topic[], day: Day): Topic[] {
  const mixups = mixupsOf(doc);
  const live = new Map(mixups.size ? activeTopics(doc, day).map((t) => [t.id, t]) : []);
  const close = new Set(doc.skills.filter((s) => inDeadlineWindow(doc, s, day)).map((s) => s.id));
  const items = topics.map((topic) => {
    const flags = flagsFor(topic, day, close.has(topic.skill_id) && topic.exam_weight > 0);
    if (colliderOf(topic, mixups, live)) flags.push('collide');
    return { topic, flags, daysLate: Math.max(0, daysBetween(topic.due_on, day)) };
  });
  return sortUrgent(doc, day, items).map((i) => i.topic);
}

/** The line under the title: what this session actually is. */
export function methodLine(
  skill: Skill,
  topic: Topic,
  flags: Flag[],
  partner: Topic | null,
  collideWith: Topic | null = null,
): string {
  if (flags.includes('deadline')) return FORMAT_LADDER[TOP_OF_LADDER].line;
  if (collideWith) return `Mixed with ${collideWith.title} — tell the two apart, one problem at a time.`;
  if (topic.format_rung > 0) return FORMAT_LADDER[topic.format_rung].line;
  if (skill.genre === 'reasoning' && partner) return `Do a few problems, with one or two on ${partner.title} mixed in.`;
  return methodFor(skill.genre, skill.physical_kind);
}

/** The same in a few words, for a glance. `methodLine` has the rest. */
export function methodShort(item: Pick<PlanItem, 'skill' | 'topic' | 'flags' | 'collideWith'>): string {
  const { skill, topic, flags, collideWith } = item;
  if (flags.includes('deadline')) return 'Timed, as in the exam';
  if (collideWith) return `Mix with ${collideWith.title}`;
  if (topic.format_rung > 0) return ['', 'With prompts, no answers', 'From memory, then check', 'No prompts at all', 'Timed, as in the exam'][topic.format_rung];
  switch (skill.genre) {
    case 'reasoning':
      return 'Solve a few, no notes';
    case 'conceptual':
      return 'Explain it from memory';
    case 'memorization':
      return 'Recall it, then check';
    case 'language':
      return 'Recall it, write a sentence';
    case 'physical':
      return skill.physical_kind === 'open' ? 'Practise, changing it up' : 'Practise it in blocks';
  }
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function reasonsFor(
  doc: Doc,
  skill: Skill,
  topic: Topic,
  flags: Flag[],
  partner: Topic | null,
  partnerWhy: string,
  daysLate: number,
  day: Day,
): string[] {
  const out: string[] = [];
  const target = targetOf(doc, skill);
  const moved = topic.due_on > day ? null : topic.arranged?.why;

  if (topic.due_on > day) out.push('You asked for more, and this one comes up next.');
  if (moved === 'exam' && target) out.push(`The exam is on ${formatShort(target)}, so it comes round once more before then.`);
  if (moved === 'off') out.push('It was set for a day off, so it comes now.');
  if (moved === 'back') out.push('You were away, so it waited until today.');

  const first = examNear(doc, skill, topic, day) !== null;
  if (first && moved !== 'exam') out.push(`The exam is on ${formatShort(target!)}, so this subject goes first.`);
  if (flags.includes('overdue')) {
    out.push(`It was due ${daysLate === 1 ? 'yesterday' : `${daysLate} days ago`}${first ? '.' : ', so it comes before what is due today.'}`);
  }
  if (flags.includes('weak')) {
    out.push('It has been hard three times running, so it comes back sooner than the rest.');
    if (topic.sub_skill) out.push(`You said the hard part is: ${topic.sub_skill}. Start there.`);
  }
  if (flags.includes('plateau')) {
    out.push(`It has gone OK three times running, so the practice gets harder: ${FORMAT_LADDER[topic.format_rung].name.toLowerCase()}.`);
  }
  if (flags.includes('deadline')) {
    out.push(
      moved === 'exam' || first
        ? 'Practise with a clock and without notes, as in the exam.'
        : `The exam is on ${formatShort(target!)}, so practise with a clock and without notes.`,
    );
  }
  if (flags.includes('collide')) {
    out.push('You marked these two as easy to mix up. Both are steady now, so you practise telling them apart.');
  }
  if (!out.length) {
    out.push(
      topic.repetition < 2 && !topic.last_reviewed_at
        ? 'It is new, so it comes back soon after you first studied it.'
        : `It was set to come back after ${topic.interval_days} ${topic.interval_days === 1 ? 'day' : 'days'}, just before you would start to forget it.`,
    );
  }
  if (skill.genre === 'reasoning' && partner) {
    out.push(`${partner.title} is mixed in because ${partnerWhy}.`);
  }
  if (isPerItem(skill.genre)) {
    out.push('If this is a whole deck of cards, it counts as one thing, not one per card.');
  }
  if (skill.genre === 'physical') {
    out.push(
      skill.physical_kind === 'open' || topic.repetition >= 2
        ? 'Change something each time you do it. That is what makes it hold.'
        : 'It is new, so repeat it the same way for now. Variation comes later.',
    );
  }
  if (skill.calibration !== 1) {
    out.push(`You ${skill.calibration > 1 ? 'hold on to this subject longer' : 'forget this subject faster'} than most, so its gaps are ${skill.calibration > 1 ? 'longer' : 'shorter'}.`);
  }
  return out;
}

/**
 * Picks the second topic a reasoning session is interleaved with: another due
 * topic in the same skill first, then any other topic in the skill as a light
 * booster whose own schedule is untouched, then a cross-skill partner.
 */
function pickPartner(
  doc: Doc,
  skill: Skill,
  topic: Topic,
  dueIds: Set<string>,
  day: Day,
  mixups: string[],
): { partner: Topic | null; why: string } {
  // Two things that blur together are held apart while either is shaky, so one
  // of them must not turn up as the other's warm-up either.
  const usable = activeTopics(doc, day).filter(
    (t) => t.id !== topic.id && !(mixups.includes(t.id) && (isShaky(t) || isShaky(topic))),
  );
  const siblings = usable.filter((t) => t.skill_id === skill.id);
  const dueSibling = siblings.find((t) => dueIds.has(t.id));
  if (dueSibling) return { partner: dueSibling, why: 'it is due too, and switching between them makes you choose the method yourself' };
  const booster = siblings.sort((a, b) => daysBetween(b.due_on, a.due_on))[0];
  if (booster) return { partner: booster, why: 'switching between topics makes you choose the method yourself' };
  const cross = usable.find((t) => t.skill_id !== skill.id);
  if (cross) return { partner: cross, why: 'this subject has only one topic, so this one comes from another subject' };
  return { partner: null, why: '' };
}

/**
 * `extra` raises the day's limit, for someone who has finished and asks for
 * more. Without it a finished day stays finished: the backlog used to refill
 * the set as fast as it was cleared, so a busy day had no end.
 *
 * On a day off nothing is due, and on the first day back most of it waits. Ask
 * for more there and you get what comes up next.
 */
export function buildPlan(doc: Doc, day: Day, extra = 0): Plan {
  const situation = situationOn(doc, day);
  const off = situation.kind === 'off';
  const limit = doc.settings.daily_capacity;
  const light = !off && isLight(doc, day);
  const capacity = off ? 0 : Math.min(limit, situation.kind === 'back' ? BACK_TOPICS : limit, light ? LIGHT_TOPICS : limit);
  const ratedIds = new Set(doc.reviews.filter((r) => dayOf(r.rated_at) === day).map((r) => r.topic_id));
  const topics = activeTopics(doc, day);
  const dueTopics = off ? [] : topics.filter((t) => daysBetween(t.due_on, day) >= 0);
  // One rated and due again the same day (an undo, a backdated log) is work
  // still to do, so it does not count as done.
  const done = [...ratedIds].filter((id) => !dueTopics.some((t) => t.id === id)).length;
  const room = Math.max(0, capacity + extra - done);
  const dueIds = new Set(dueTopics.map((t) => t.id));
  const byId = new Map(doc.topics.map((t) => [t.id, t]));

  const partnerOf = mixupsOf(doc);
  const live = new Map(topics.map((t) => [t.id, t]));

  const itemFor = (topic: Topic): PlanItem => {
    const skill = skillById(doc, topic.skill_id)!;
    const flags = flagsFor(topic, day, topic.exam_weight > 0 && inDeadlineWindow(doc, skill, day));
    const collideWith = colliderOf(topic, partnerOf, live);
    if (collideWith) flags.push('collide');
    const daysLate = Math.max(0, daysBetween(topic.due_on, day));
    const { partner, why } =
      skill.genre === 'reasoning' && !collideWith ? pickPartner(doc, skill, topic, dueIds, day, partnerOf.get(topic.id) ?? []) : { partner: null, why: '' };
    return {
      topic,
      skill,
      flags,
      flag: primaryFlag(flags),
      daysLate,
      lateLabel: lateWords(daysLate),
      method: methodLine(skill, topic, flags, partner, collideWith),
      partner,
      heldApartFrom: null,
      collideWith,
      reasons: reasonsFor(doc, skill, topic, flags, partner, why, daysLate, day),
    };
  };

  const items = sortUrgent(doc, day, dueTopics.map(itemFor));

  // Confusable pairs are held apart while either is shaky: whichever ranks
  // lower waits, and is told why.

  const focus: PlanItem[] = [];
  const deferred: PlanItem[] = [];
  const rest: PlanItem[] = [];
  // Starts with what was already practised today: two things that blur together
  // are kept off the same day, not merely off the same list.
  const placed = new Set<string>(ratedIds);

  const clashOf = (topic: Topic) =>
    (partnerOf.get(topic.id) ?? [])
      .filter((id) => placed.has(id))
      .map((id) => byId.get(id))
      .find((other) => !!other && (isShaky(other) || isShaky(topic)));

  for (const item of items) {
    const clash = clashOf(item.topic);

    if (clash) {
      const held: PlanItem = {
        ...item,
        heldApartFrom: clash,
        reasons: [
          `Held apart from ${clash.title} while either is shaky, so you do not mix them up.`,
          ...item.reasons,
        ],
      };
      deferred.push(held);
      continue;
    }
    if (focus.length < room) {
      focus.push(item);
      placed.add(item.topic.id);
    } else {
      rest.push(item);
    }
  }

  // More was asked for than is due. A day off takes whatever is next. Any other
  // day takes what was moved out of it, once its own share is done.
  if (extra > 0 && focus.length < room && (situation.kind !== 'normal' || done >= capacity)) {
    const next = topics
      .filter((t) => !ratedIds.has(t.id) && !dueIds.has(t.id) && (off || (!!t.arranged && t.arranged.from <= day)))
      .sort((a, b) => (a.due_on !== b.due_on ? (a.due_on < b.due_on ? -1 : 1) : setFor(a) < setFor(b) ? -1 : setFor(a) > setFor(b) ? 1 : 0));
    for (const topic of next) {
      if (focus.length >= room) break;
      if (clashOf(topic)) continue;
      focus.push(itemFor(topic));
      placed.add(topic.id);
    }
  }

  const backlog = rest.concat(deferred);
  const movable = backlog.filter((i) => !i.flags.includes('overdue') && !i.flags.includes('weak') && !i.heldApartFrom);

  return {
    day,
    capacity,
    light,
    done,
    due: items,
    focus,
    backlog,
    over: Math.max(0, items.length - room),
    movable,
  };
}

/**
 * The day as plain text, to paste into notes or send to someone: the focus
 * set in order, with its method, then what is waiting behind it.
 */
export function dayAsText(plan: Plan): string {
  const lines = [`Interval — ${formatShort(plan.day)}`, ''];
  if (!plan.focus.length) {
    lines.push('Nothing due. The day is clear.');
    return lines.join('\n');
  }
  plan.focus.forEach((item, i) => {
    const flag = item.flag ? ` [${FLAG_LABEL[item.flag]}]` : '';
    lines.push(`${i + 1}. ${item.topic.title} — ${item.skill.name}${flag}`);
    lines.push(`   ${item.method}`);
  });
  if (plan.backlog.length) {
    lines.push('', `Also due, behind these: ${plan.backlog.length}`);
  }
  return lines.join('\n');
}

/**
 * Moves the movable overflow onto the next day with room. Overdue work and
 * priority weak points never move — the offer is to reshape the week, not to
 * pretend the arrears are not there. Days off are stepped over.
 */
export function redistribute(doc: Doc, day: Day): { id: string; due_on: Day }[] {
  const plan = buildPlan(doc, day);
  if (!plan.movable.length) return [];

  const capacity = doc.settings.daily_capacity;
  const load = new Map<Day, number>();
  for (const t of activeTopics(doc, day)) {
    if (daysBetween(t.due_on, day) >= 0) continue;
    load.set(t.due_on, (load.get(t.due_on) ?? 0) + 1);
  }

  const moves: { id: string; due_on: Day }[] = [];
  for (const item of plan.movable) {
    let target = addDays(day, 1);
    for (let i = 0; i < 365; i++) {
      if ((load.get(target) ?? 0) < capacity && !isOff(doc, target)) break;
      target = addDays(target, 1);
    }
    load.set(target, (load.get(target) ?? 0) + 1);
    moves.push({ id: item.topic.id, due_on: target });
  }
  return moves;
}

export type Horizon = '2w' | '3m' | '1y' | '5y';

export const HORIZONS: { key: Horizon; label: string; days: number }[] = [
  { key: '2w', label: '2 weeks', days: 14 },
  { key: '3m', label: '3 months', days: 92 },
  { key: '1y', label: '1 year', days: 365 },
  { key: '5y', label: '5 years', days: 1826 },
];

/** One review on one day — the committed next one, or one projected after it. */
export type Occurrence = {
  key: string;
  topic: Topic;
  skill: Skill;
  day: Day;
  /** 0 is the committed review; 1, 2, … are projected on unbroken OKs. */
  index: number;
  committed: boolean;
  overdue: boolean;
  daysLate: number;
};

type Projector = (topic: Topic, genre: Genre, count: number, calibration?: number) => { day: Day; index: number }[];

/**
 * Every review between `day` and `until`, in date order.
 *
 * Overdue work counts as today — that is when it will actually be done — and
 * everything projected after it follows from today too. Projecting from the
 * missed date instead put the follow-up reviews in the past, where they were
 * dropped, so anyone behind saw a lighter future than they really had.
 */
export function occurrences(
  doc: Doc,
  day: Day,
  until: Day,
  opts: { skill?: string | null; projected?: boolean },
  project: Projector,
): Occurrence[] {
  const out: Occurrence[] = [];
  for (const topic of activeTopics(doc, day)) {
    const skill = skillById(doc, topic.skill_id)!;
    if (opts.skill && skill.id !== opts.skill) continue;

    const daysLate = Math.max(0, daysBetween(topic.due_on, day));
    const anchored = daysLate > 0 ? { ...topic, due_on: day } : topic;
    const count = opts.projected === false ? 1 : 40;

    for (const { day: on, index } of project(anchored, skill.genre, count, skill.calibration)) {
      if (on > until) break;
      out.push({
        key: `${topic.id}-${index}`,
        topic,
        skill,
        day: on,
        index,
        committed: index === 0,
        overdue: index === 0 && daysLate > 0,
        daysLate: index === 0 ? daysLate : 0,
      });
    }
  }
  return out.sort((a, b) =>
    a.day !== b.day
      ? a.day < b.day ? -1 : 1
      : a.overdue !== b.overdue
        ? a.overdue ? -1 : 1
        : a.skill.name.localeCompare(b.skill.name) || a.topic.title.localeCompare(b.topic.title),
  );
}

/** How a window of the agenda is bucketed: days, then weeks, months, years. */
export function bucketOf(day: Day, horizon: Horizon): Day {
  if (horizon === '2w') return day;
  if (horizon === '3m') return weekStart(day);
  if (horizon === '1y') return `${day.slice(0, 7)}-01`;
  return `${day.slice(0, 4)}-01-01`;
}

export type SkillTally = { skill: Skill; total: number; committed: number };

export type AgendaGroup = {
  /** The first day of the bucket. */
  key: string;
  items: Occurrence[];
  committed: number;
  /** Per skill, in the skills' own order — what a long horizon shows instead of a list. */
  bySkill: SkillTally[];
  /** Days in this bucket that are over the daily capacity on committed work alone. */
  overCapacity: number;
};

export function buildAgenda(
  doc: Doc,
  day: Day,
  horizon: Horizon,
  skillFilter: string | null,
  project: Projector,
  projected = true,
): AgendaGroup[] {
  const until = addDays(day, HORIZONS.find((h) => h.key === horizon)!.days);
  const groups = new Map<string, AgendaGroup>();
  const perDay = new Map<Day, number>();

  for (const o of occurrences(doc, day, until, { skill: skillFilter, projected }, project)) {
    const key = bucketOf(o.day, horizon);
    let g = groups.get(key);
    if (!g) {
      g = { key, items: [], committed: 0, bySkill: [], overCapacity: 0 };
      groups.set(key, g);
    }
    g.items.push(o);
    if (o.committed) {
      g.committed += 1;
      perDay.set(o.day, (perDay.get(o.day) ?? 0) + 1);
    }
    let tally = g.bySkill.find((x) => x.skill.id === o.skill.id);
    if (!tally) {
      tally = { skill: o.skill, total: 0, committed: 0 };
      g.bySkill.push(tally);
    }
    tally.total += 1;
    if (o.committed) tally.committed += 1;
  }

  const capacity = doc.settings.daily_capacity;
  for (const [d, n] of perDay) {
    if (n > capacity) groups.get(bucketOf(d, horizon))!.overCapacity += 1;
  }
  // A fixed order, the skills' own, so a skill sits in the same row of every
  // month and can be followed down the page.
  for (const g of groups.values()) g.bySkill.sort((a, b) => a.skill.hue_index - b.skill.hue_index);
  return [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

export type DayLoad = { day: Day; committed: number; projected: number };

/** Reviews per day for the next `days` days — the strip at the top of Upcoming. */
export function dailyLoad(doc: Doc, day: Day, days: number, skillFilter: string | null, project: Projector): DayLoad[] {
  const out: DayLoad[] = Array.from({ length: days }, (_, i) => ({ day: addDays(day, i), committed: 0, projected: 0 }));
  const index = new Map(out.map((d, i) => [d.day, i]));
  for (const o of occurrences(doc, day, addDays(day, days - 1), { skill: skillFilter }, project)) {
    const at = index.get(o.day);
    if (at === undefined) continue;
    if (o.committed) out[at].committed += 1;
    else out[at].projected += 1;
  }
  return out;
}

export function badgeFor(skill: Skill): string {
  return genreBadge(skill.genre, skill.physical_kind);
}

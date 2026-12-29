import { Day } from './dates';
import { Genre, PhysicalKind } from './genres';

export type Rating = 'failed' | 'hard' | 'ok' | 'easy' | 'pushed';
export type TopicState = 'new' | 'learning' | 'stable' | 'paused';
export type ThemeChoice = 'system' | 'light' | 'dark';

/** A piece of work with a deadline. It is done or not done; it has no memory curve. */
export type Homework = {
  id: string;
  title: string;
  due_on: Day;
  done_on: Day | null;
  /** Set by "not today": it stays out of the day until then. */
  not_before: Day | null;
};

/** Something that went wrong, in a few words. It comes back as an exercise until it has stayed away twice. */
export type Mistake = {
  id: string;
  text: string;
  made_on: Day;
  /** How often it has been made. */
  times: number;
  /** How often in a row it stayed away when practised. */
  clean: number;
  due_on: Day;
  /** The last day it was practised. */
  done_on: Day | null;
  fixed_on: Day | null;
  /** How it stood before `day` changed it, so that day can be taken back. */
  before: { day: Day; times: number; clean: number; due_on: Day; done_on: Day | null; fixed_on: Day | null } | null;
};

export type Skill = {
  id: string;
  name: string;
  genre: Genre;
  physical_kind: PhysicalKind | null;
  /** Position in the skill-hue cycle. Fixed at creation so a colour never moves. */
  hue_index: number;
  /** The icon picked by hand. Null while it follows from the name (`src/ui/subjectIcon.ts`). */
  icon: string | null;
  /** Free text: "HL", "A-Level", "Grade 6". Shown, never computed with. */
  level: string | null;
  /**
   * When this subject's season ends — the exam. Inside the pre-deadline
   * window practice turns exam-format; once it has passed, the subject stops
   * scheduling until it is extended or cleared.
   */
  target_date: Day | null;
  /**
   * The forgetting-rate diagnostic's result: every interval for this skill is
   * multiplied by it. 1 until a diagnostic is taken; clamped 0.6–1.5.
   */
  calibration: number;
  /** Set while the subject is paused by hand. Nothing is scheduled meanwhile. */
  paused_at: string | null;
  /**
   * Kept on the skill rather than in a collection of its own: the server
   * refuses collections it does not know, and this way homework syncs with
   * the skill and goes when the skill goes.
   */
  homework: Homework[];
  /** Exams from earlier years. What came up on each is on the topics (`asked`). */
  past_exams: { id: string; name: string }[];
  /** The days a practice exam was done. */
  practice_exams: Day[];
  /** Set by "not today": the practice exam waits until then. */
  exam_not_before: Day | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Topic = {
  id: string;
  skill_id: string;
  title: string;
  sub_skill: string | null;
  /** For a card: the prompt, and what it should bring back. Optional on every genre. */
  cue: string | null;
  answer: string | null;
  /**
   * How a fact was made memorable at first exposure — a mnemonic, an image, a
   * chunking. Memorization refuses to schedule a fact without one.
   */
  encoding: string | null;
  /** How much of the exam it is, against the others: 0 not on it, 1 as usual, 2 a lot. */
  exam_weight: number;
  /** Kept here and not in a list of their own, for the same reason as homework. */
  mistakes: Mistake[];
  /** Points it was worth on past exams, by the exam's id. */
  asked: Record<string, number>;
  state: TopicState;
  interval_days: number;
  /** Only per-item genres move this; curve genres leave it at its default. */
  ease: number;
  /** Rung on the genre's curve. */
  repetition: number;
  /**
   * Consecutive ratings in one direction: +n for OKs (three is a plateau),
   * −n for hard/failed (three is a priority weak point). Easy clears it.
   */
  streak: number;
  /** Permanent interval multiplier from weak points. 1 → 0.7 → 0.49 → 0.4 floor. */
  penalty: number;
  /** Index into FORMAT_LADDER. Escalates one rung per plateau. */
  format_rung: number;
  due_on: Day;
  /**
   * Never saved. Set on the screens' copy by `arrange` when `due_on` there is not
   * the date the ratings gave: that date, and why it moved.
   */
  arranged?: { from: Day; why: 'exam' | 'off' | 'back' };
  last_reviewed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Review = {
  id: string;
  topic_id: string;
  rating: Rating;
  felt_shaky: boolean;
  rated_at: string;
  prev_interval: number;
  next_interval: number;
  updated_at: string;
};

export type LogEntry = {
  id: string;
  skill_id: string;
  topic_id: string | null;
  sub_skill: string | null;
  studied_on: Day;
  flags: string[];
  created_at: string;
  updated_at: string;
};

/** Two things you mix up, held apart while either is shaky. */
export type Pair = {
  id: string;
  topic_a: string;
  topic_b: string;
  created_at: string;
  updated_at: string;
};

/** Days without study, the first and the last included. */
export type DaysOff = { from: Day; to: Day };

export type Settings = {
  daily_capacity: number;
  theme: ThemeChoice;
  pre_deadline_days: number;
  exam_date: Day | null;
  onboarded: boolean;
  /** Claude's questions during a session, and the memory estimate. One option, off until asked for. */
  claude_questions: boolean;
  days_off: DaysOff[];
  /** The day that was asked to be short. Over by itself, since it is only that date. */
  short_on: Day | null;
  updated_at: string;
};

export type Doc = {
  skills: Skill[];
  topics: Topic[];
  reviews: Review[];
  log_entries: LogEntry[];
  pairs: Pair[];
  settings: Settings;
};

export const DEFAULT_SETTINGS: Settings = {
  daily_capacity: 8,
  theme: 'system',
  pre_deadline_days: 21,
  exam_date: null,
  onboarded: false,
  claude_questions: false,
  days_off: [],
  short_on: null,
  updated_at: '1970-01-01T00:00:00.000Z',
};

export function emptyDoc(): Doc {
  return { skills: [], topics: [], reviews: [], log_entries: [], pairs: [], settings: { ...DEFAULT_SETTINGS } };
}

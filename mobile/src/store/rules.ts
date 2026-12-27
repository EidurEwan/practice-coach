import { Doc, LogEntry, Skill, Topic } from '../engine/types';

/**
 * Small decisions the store makes, kept outside React so they can be tested
 * on their own.
 */

/**
 * The colour slot for a new skill: one past the highest in use, archived
 * skills included. Counting the skills instead reused a colour as soon as one
 * had been deleted, so two subjects shared a hue.
 */
export function nextHue(skills: Skill[]): number {
  return skills.reduce((m, s) => Math.max(m, s.hue_index + 1), 0);
}

/** A blank sub-skill on a re-log means "not this time", not "forget the one I named". */
export function keptSubSkill(typed: string | null | undefined, existing: string | null): string | null {
  return typed?.trim() || existing;
}

/**
 * A topic with its last rating taken back. The schedule returns to what it was
 * before; anything typed or archived since is not part of the rating and stays.
 */
export function undone(before: Topic, now: Topic | undefined): Topic {
  if (!now) return before;
  const { title, sub_skill, cue, answer, encoding, exam_weight, asked, archived_at } = now;
  // A mistake noted with the rating goes with it.
  return { ...before, mistakes: before.mistakes ?? [], title, sub_skill, cue, answer, encoding, exam_weight, asked, archived_at };
}

/** The later of two moments, so filling in an older day never rewinds a newer one. */
export function laterStamp(a: string | null, b: string): string {
  return a && Date.parse(a) > Date.parse(b) ? a : b;
}

/** Whether an entry can be taken back whole: it brought its topic in, and nothing has happened to the topic since. */
export function canTakeBack(doc: Doc, entry: LogEntry): boolean {
  return (
    !!entry.topic_id &&
    !doc.reviews.some((r) => r.topic_id === entry.topic_id) &&
    !doc.log_entries.some((e) => e.id !== entry.id && e.topic_id === entry.topic_id)
  );
}

/** The document without a topic that was just added by mistake. Null when there is more to lose than the slip. */
export function withoutEntry(doc: Doc, entryId: string): Doc | null {
  const entry = doc.log_entries.find((e) => e.id === entryId);
  if (!entry || !canTakeBack(doc, entry)) return null;
  const gone = entry.topic_id;
  return {
    ...doc,
    topics: doc.topics.filter((t) => t.id !== gone),
    log_entries: doc.log_entries.filter((e) => e.id !== entryId),
    pairs: doc.pairs.filter((p) => p.topic_a !== gone && p.topic_b !== gone),
  };
}

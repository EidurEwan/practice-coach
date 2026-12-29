import { Day, parseDay, toDay } from '../engine/dates';
import { DaysOff, DEFAULT_SETTINGS, Doc, emptyDoc, Mistake, Settings } from '../engine/types';
import { COLLECTIONS, Meta } from './change';

/**
 * The shape of a saved document, and how to read every shape ever written.
 *
 * Version 1 was the bare document, written straight to storage with no
 * envelope — so there was nothing to tell a saved schedule from any other
 * blob, and no way to change the shape later without guessing what you had.
 * Version 2 wraps it. Version 3 also carries the small facts saved beside the
 * document (`Meta`), so that both are written in one go.
 *
 * This lives apart from the store because export files are the same format.
 * One parser means a file exported by an old build imports into a new one,
 * and a document saved by an old build loads without ceremony.
 */

export const CURRENT_VERSION = 3;

export type Envelope = {
  format: 'interval';
  version: number;
  /** When it was written. Diagnostic only — merging uses per-row timestamps. */
  savedAt: string;
  doc: Doc;
  /** Not in an export: it belongs to this device. */
  meta?: Meta;
};

export type ParseResult = {
  doc: Doc;
  meta: Meta;
  /** The version it was read from; below CURRENT_VERSION means it was migrated. */
  from: number;
  migrated: boolean;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Fills in anything absent and drops anything of the wrong shape.
 *
 * A document that has lost a collection — which is exactly what the old
 * concurrent-write bug produced — must not take a screen down when it is read
 * back. Rows without an id cannot be addressed by any code here, so they are
 * dropped; everything else is kept exactly as written. Nothing is repaired
 * beyond that, because silently deleting a person's work to tidy a file is
 * worse than showing it oddly.
 */
export function normaliseDoc(value: unknown): Doc {
  const base = emptyDoc();
  if (!isObject(value)) return base;

  for (const name of COLLECTIONS) {
    const rows = value[name];
    if (!Array.isArray(rows)) continue;
    (base as Record<string, unknown>)[name] = rows
      .filter((r) => isObject(r) && typeof r.id === 'string' && r.id.length > 0)
      .map((r) => withDefaults(name, r));
  }

  if (isObject(value.settings)) {
    base.settings = readSettings(value.settings);
  }

  return base;
}

/** Settings from anywhere: this device's database, a file, or another device. */
export function readSettings(value: unknown): Settings {
  const saved = isObject(value) ? value : {};
  return { ...DEFAULT_SETTINGS, ...(saved as Partial<Settings>), days_off: readDaysOff(saved.days_off), short_on: isDay(saved.short_on) ? saved.short_on : null };
}

/** A day the calendar has. "2026-02-31" would otherwise be read as a day in March. */
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && toDay(parseDay(v)) === v;

/** The breaks that can be read. The schedule counts through them, so a broken one must not get that far. */
export function readDaysOff(value: unknown): DaysOff[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((o) => (isObject(o) && isDay(o.from) && isDay(o.to) && o.from <= o.to ? [{ from: o.from, to: o.to }] : []));
}

/** The mistakes that can be read. Each decides what a day holds, so its dates have to be dates. */
function readMistakes(value: unknown): Mistake[] {
  if (!Array.isArray(value)) return [];
  const count = (v: unknown, least: number) => (typeof v === 'number' && v >= least ? v : least);
  const facts = (m: Record<string, unknown>, due: Day) => ({
    times: count(m.times, 1),
    clean: count(m.clean, 0),
    due_on: isDay(m.due_on) ? m.due_on : due,
    done_on: isDay(m.done_on) ? m.done_on : null,
    fixed_on: isDay(m.fixed_on) ? m.fixed_on : null,
  });
  return value.flatMap((m) =>
    isObject(m) && typeof m.id === 'string' && typeof m.text === 'string' && isDay(m.made_on)
      ? [{ id: m.id, text: m.text, made_on: m.made_on, ...facts(m, m.made_on), before: isObject(m.before) && isDay(m.before.day) ? { day: m.before.day, ...facts(m.before, m.made_on) } : null }]
      : [],
  );
}

/**
 * Fields added after a row was first written, filled with what they mean when
 * absent. A row from an older build — saved here, imported, or synced from a
 * device that has not updated — reads exactly as it did, and nothing else in
 * the row is touched.
 */
export function withDefaults<T>(collection: string, row: T): T {
  const r = row as Record<string, unknown>;
  if (collection === 'skills') {
    return {
      level: null,
      target_date: null,
      paused_at: null,
      ...r,
      icon: typeof r.icon === 'string' ? r.icon : null,
      homework: Array.isArray(r.homework) ? r.homework : [],
      past_exams: Array.isArray(r.past_exams) ? r.past_exams.filter((e) => isObject(e) && typeof e.id === 'string' && typeof e.name === 'string') : [],
      practice_exams: Array.isArray(r.practice_exams) ? r.practice_exams.filter(isDay) : [],
      exam_not_before: isDay(r.exam_not_before) ? r.exam_not_before : null,
      calibration: typeof r.calibration === 'number' && r.calibration > 0 ? r.calibration : 1,
    } as T;
  }
  if (collection === 'topics') {
    return {
      cue: null,
      answer: null,
      encoding: null,
      ...r,
      mistakes: readMistakes(r.mistakes),
      asked: isObject(r.asked) ? Object.fromEntries(Object.entries(r.asked).filter(([, n]) => typeof n === 'number' && n > 0)) : {},
      exam_weight: typeof r.exam_weight === 'number' && r.exam_weight >= 0 ? r.exam_weight : 1,
    } as T;
  }
  return row;
}

/** Is this the version 2 envelope, rather than a bare version 1 document? */
function isEnvelope(value: unknown): value is Envelope {
  return isObject(value) && value.format === 'interval' && typeof value.version === 'number';
}

/**
 * Reads any saved or exported document, whatever version wrote it.
 *
 * Throws only when the text is not JSON at all. A recognisable document that
 * is merely incomplete comes back normalised, because refusing to open a
 * schedule is a worse failure than opening one with a collection missing.
 */
export function parseDocument(raw: string): ParseResult {
  const value: unknown = JSON.parse(raw);

  if (isEnvelope(value)) {
    return { doc: normaliseDoc(value.doc), meta: readMeta(value.meta), from: value.version, migrated: value.version !== CURRENT_VERSION };
  }

  // Version 1: the document itself, unwrapped.
  return { doc: normaliseDoc(value), meta: {}, from: 1, migrated: true };
}

const readMeta = (value: unknown): Meta =>
  isObject(value) ? Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string')) : {};

/**
 * A file someone wants to replace everything with. Stricter than what is read from
 * this device: anything that is JSON but holds no list of ours would come out as an
 * empty document, and wipe what is here.
 */
export function readExport(raw: string): Doc {
  const value: unknown = JSON.parse(raw);
  const inside = isEnvelope(value) ? value.doc : value;
  if (!isObject(inside) || !COLLECTIONS.some((name) => Array.isArray(inside[name]))) throw new Error('This is not an Interval export.');
  return normaliseDoc(inside);
}

/** What gets written — always the current version. */
export function serialiseDocument(doc: Doc, meta?: Meta, now: Date = new Date()): string {
  const envelope: Envelope = {
    format: 'interval',
    version: CURRENT_VERSION,
    savedAt: now.toISOString(),
    doc,
    ...(meta && { meta }),
  };
  return JSON.stringify(envelope);
}

/** The same envelope, laid out for a human reading an export. */
export function serialiseForExport(doc: Doc, now: Date = new Date()): string {
  return JSON.stringify(JSON.parse(serialiseDocument(doc, undefined, now)), null, 2);
}

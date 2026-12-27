import { Doc, emptyDoc, LogEntry, Pair, Review, Settings, Skill, Topic } from '../engine/types';

/**
 * What is saved is never described by hand. An action makes a new document, and
 * the change is the difference between the two. So nothing can be on screen that
 * was left out of the save, and one action is one change, saved whole or not at all.
 */

export type Collections = {
  skills: Skill[];
  topics: Topic[];
  reviews: Review[];
  log_entries: LogEntry[];
  pairs: Pair[];
};
export type CollectionName = keyof Collections;

/** Parents before children. */
export const COLLECTIONS: CollectionName[] = ['skills', 'topics', 'reviews', 'log_entries', 'pairs'];

export type Row = { id: string; updated_at: string };

/**
 * Small facts kept beside the document: sync's record of what the server holds, and how the day began.
 * They are saved with it on purpose. If the document is lost they go too, and sync
 * downloads again instead of taking every missing row for a deletion.
 */
export type Meta = Record<string, string>;

export type Saved = { doc: Doc; meta: Meta };

export type Change = {
  /** Everything saved before this goes first. */
  wipe: boolean;
  /** By id. Null is a row that is gone. */
  rows: Record<CollectionName, Map<string, Row | null>>;
  settings: Settings | null;
  meta: Map<string, string | null>;
};

export const rowsOf = (doc: Doc, name: CollectionName) => doc[name] as unknown as Row[];

export const noChange = (): Change => ({
  wipe: false,
  rows: { skills: new Map(), topics: new Map(), reviews: new Map(), log_entries: new Map(), pairs: new Map() },
  settings: null,
  meta: new Map(),
});

export const isEmpty = (c: Change) => !c.wipe && !c.settings && !c.meta.size && COLLECTIONS.every((name) => !c.rows[name].size);

/** What turns `before` into `after`. Rows are never edited in place, so one that is the same object is unchanged. */
export function difference(before: Doc, after: Doc): Change {
  const change = noChange();
  for (const name of COLLECTIONS) {
    if (before[name] === after[name]) continue;
    const old = new Map(rowsOf(before, name).map((r) => [r.id, r]));
    for (const row of rowsOf(after, name)) {
      if (old.get(row.id) !== row) change.rows[name].set(row.id, row);
      old.delete(row.id);
    }
    for (const id of old.keys()) change.rows[name].set(id, null);
  }
  if (before.settings !== after.settings) change.settings = after.settings;
  return change;
}

/** Two changes as one, `b` after `a`. */
export function together(a: Change, b: Change): Change {
  if (b.wipe) return b;
  const both = noChange();
  both.wipe = a.wipe;
  for (const name of COLLECTIONS) both.rows[name] = new Map([...a.rows[name], ...b.rows[name]]);
  both.settings = b.settings ?? a.settings;
  both.meta = new Map([...a.meta, ...b.meta]);
  return both;
}

/** Rows keep their place, and new ones go last. */
export function apply(saved: Saved, change: Change): Saved {
  const doc: Doc = { ...(change.wipe ? emptyDoc() : saved.doc) };
  for (const name of COLLECTIONS) {
    const changed = change.rows[name];
    if (!changed.size) continue;
    const rows = new Map(rowsOf(doc, name).map((r) => [r.id, r]));
    for (const [id, row] of changed) {
      if (row) rows.set(id, row);
      else rows.delete(id);
    }
    (doc as Record<CollectionName, unknown>)[name] = [...rows.values()];
  }
  if (change.settings) doc.settings = change.settings;

  const meta: Meta = change.wipe ? {} : { ...saved.meta };
  for (const [key, value] of change.meta) {
    if (value === null) delete meta[key];
    else meta[key] = value;
  }
  return { doc, meta };
}

/** What `other` has that `doc` does not, or has a later version of. */
export function newerIn(other: Doc, doc: Doc): Change {
  const change = noChange();
  const at = (r: { updated_at: string }) => Date.parse(r.updated_at) || 0;
  for (const name of COLLECTIONS) {
    const mine = new Map(rowsOf(doc, name).map((r) => [r.id, r]));
    for (const row of rowsOf(other, name)) {
      const have = mine.get(row.id);
      if (!have || at(row) > at(have)) change.rows[name].set(row.id, row);
    }
  }
  if (at(other.settings) > at(doc.settings)) change.settings = other.settings;
  return change;
}

/** Where the document is kept. */
export interface Disk {
  load(): Promise<Saved>;
  /** All of it or none of it. Never called while another write is running. */
  write(change: Change): Promise<void>;
  /** Hears when something else, like another browser tab, has written here. Returns how to stop. */
  watch?(changed: () => void): () => void;
}

import * as SQLite from 'expo-sqlite';
import { apply, Change, CollectionName, COLLECTIONS, difference, Disk, Meta, noChange, Row, rowsOf, Saved } from './change';
import { normaliseDoc } from './format';
import { emptyDoc } from '../engine/types';

const DB_NAME = 'interval.db';
/** Kept in the file itself (`user_version`). Before 3 every collection had a table with a column for each field. */
const VERSION = 3;

/**
 * Every row is one text under its collection and id, as it is on the server. The
 * app reads all of it at the start and never searches here, so columns were only
 * something to forget: a field without one made every save of its table fail.
 */
const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS records (
  collection TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (collection, id)
);
CREATE TABLE IF NOT EXISTS facts (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`;

const SETTINGS = 'settings';
const META = 'meta:';
/** Sync's keys in meta, see `metaStore`. */
const SYNC = 'sync:';

type Db = Pick<SQLite.SQLiteDatabase, 'runAsync'>;

async function put(db: Db, change: Change) {
  if (change.wipe) {
    await db.runAsync('DELETE FROM records');
    await db.runAsync('DELETE FROM facts');
    // What version 3 left of the old tables goes with everything else.
    for (const table of [...COLLECTIONS, 'app_settings']) await db.runAsync(`DROP TABLE IF EXISTS ${table}`);
  }
  for (const name of COLLECTIONS) {
    for (const [id, row] of change.rows[name]) {
      if (row) await db.runAsync('INSERT INTO records (collection, id, data) VALUES (?, ?, ?) ON CONFLICT (collection, id) DO UPDATE SET data = excluded.data', [name, id, JSON.stringify(row)]);
      else await db.runAsync('DELETE FROM records WHERE collection = ? AND id = ?', [name, id]);
    }
  }
  const facts: [string, string | null][] = [...change.meta].map(([key, value]) => [META + key, value]);
  if (change.settings) facts.push([SETTINGS, JSON.stringify(change.settings)]);
  for (const [key, value] of facts) {
    if (value === null) await db.runAsync('DELETE FROM facts WHERE key = ?', [key]);
    else await db.runAsync('INSERT INTO facts (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);
  }
}

/** Fields an old table may have been made before, with what they were given then. */
const OLD_TOPIC = { state: 'new', interval_days: 1, ease: 2.5, repetition: 0, streak: 0, penalty: 1, format_rung: 0 };

/** What versions 1 and 2 kept, or null on a new phone. */
async function readOld(db: SQLite.SQLiteDatabase): Promise<Saved | null> {
  const tables = new Set((await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")).map((t) => t.name));
  if (!COLLECTIONS.some((name) => tables.has(name))) return null;

  const out: Record<string, unknown> = {};
  for (const name of COLLECTIONS) {
    if (!tables.has(name)) continue;
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${name} ORDER BY rowid`);
    out[name] = rows.map((r) => {
      if (name === 'topics') return { ...OLD_TOPIC, ...r };
      if (name === 'reviews') return { ...r, felt_shaky: !!r.felt_shaky };
      if (name === 'skills') return { ...r, homework: list(r.homework) };
      if (name === 'log_entries') return { ...r, flags: list(r.flags) };
      return r;
    });
  }
  const meta: Meta = {};
  if (tables.has('app_settings')) {
    for (const { key, value } of await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM app_settings')) {
      if (key === SETTINGS) out.settings = parsed(value);
      else if (key.startsWith(META)) meta[key.slice(META.length)] = value;
    }
  }
  return { doc: normaliseDoc(out), meta };
}

function parsed(text: unknown): unknown {
  try {
    return JSON.parse(String(text));
  } catch {
    return undefined;
  }
}
const list = (text: unknown) => {
  const value = parsed(text);
  return Array.isArray(value) ? value : [];
};

/** The phone's database. */
export async function phoneDisk(): Promise<Disk> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync(SCHEMA);

  const { user_version } = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')) ?? { user_version: 0 };
  if (user_version < VERSION) {
    const old = await readOld(db);
    // Together with the version, so a stop halfway starts over from the old tables.
    // Those are left as they are, as a second copy.
    await db.withExclusiveTransactionAsync(async (tx) => {
      if (old) {
        const change = difference(emptyDoc(), old.doc);
        change.meta = new Map(Object.entries(old.meta));
        await put(tx, change);
      }
      await tx.execAsync(`PRAGMA user_version = ${VERSION}`);
    });
  }

  return {
    async load() {
      const change = noChange();
      let broken = 0;
      // In the order they were added, which is the order they are shown in.
      for (const { collection, id, data } of await db.getAllAsync<{ collection: string; id: string; data: string }>('SELECT collection, id, data FROM records ORDER BY rowid')) {
        const row = parsed(data) as Row | undefined;
        if (!(COLLECTIONS as string[]).includes(collection)) continue;
        if (row && typeof row === 'object') change.rows[collection as CollectionName].set(id, row);
        else broken++;
      }
      let settings: unknown;
      for (const { key, value } of await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM facts')) {
        if (key === SETTINGS) settings = parsed(value);
        else if (key.startsWith(META)) change.meta.set(key.slice(META.length), value);
      }
      if (broken) {
        console.warn(`interval.db has ${broken} row(s) that cannot be read`);
        // Sync would take them for deleted here. Without its record it downloads them again.
        for (const key of [...change.meta.keys()]) if (key.startsWith(SYNC)) change.meta.delete(key);
      }
      const { doc, meta } = apply({ doc: emptyDoc(), meta: {} }, change);
      return { doc: normaliseDoc({ ...Object.fromEntries(COLLECTIONS.map((name) => [name, rowsOf(doc, name)])), settings }), meta };
    },

    // One transaction for all of it: a stop halfway leaves what was there before.
    write: (change) => db.withExclusiveTransactionAsync((tx) => put(tx, change)),
  };
}

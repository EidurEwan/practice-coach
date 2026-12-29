import { doc, skill, topic } from '../../engine/__tests__/factory';
import { DEFAULT_SETTINGS, Doc, emptyDoc } from '../../engine/types';
import { difference, noChange } from '../change';
import { phoneDisk } from '../phoneDisk';
import { newPhone, raw, stopAfter } from './realSqlite';

jest.mock('expo-sqlite', () => jest.requireActual('./realSqlite'));

const AT = '2026-10-01T09:00:00.000Z';
const full: Doc = doc({
  // Ids out of order: the order they were added in is the one that counts.
  skills: [skill({ id: 'z', name: "Bob's maths", homework: [{ id: 'h', title: 'Sheet 6', due_on: '2026-10-03', done_on: null, not_before: null }] }), skill({ id: 'a' })],
  topics: [topic({ id: 't', skill_id: 'z', interval_days: 4.5, exam_weight: 2 })],
  reviews: [{ id: 'r', topic_id: 't', rating: 'ok', felt_shaky: true, rated_at: AT, prev_interval: 2, next_interval: 5, updated_at: AT }],
  log_entries: [{ id: 'l', skill_id: 'z', topic_id: 't', sub_skill: null, studied_on: '2026-10-01', flags: ['felt shaky'], created_at: AT, updated_at: AT }],
  pairs: [{ id: 'p', topic_a: 't', topic_b: 't', created_at: AT, updated_at: AT }],
  settings: { ...DEFAULT_SETTINGS, daily_capacity: 12, onboarded: true, updated_at: AT },
});

beforeEach(newPhone);

describe('the phone database', () => {
  it('starts empty', async () => {
    expect(await (await phoneDisk()).load()).toEqual({ doc: emptyDoc(), meta: {} });
  });

  it('gives back all of it after the app is closed, in the order it was added', async () => {
    await (await phoneDisk()).write({ ...difference(emptyDoc(), full), meta: new Map([['sync:a', 'base']]) });
    expect(await (await phoneDisk()).load()).toEqual({ doc: full, meta: { 'sync:a': 'base' } });
  });

  it('changes and removes single rows, and an edit does not move one', async () => {
    const disk = await phoneDisk();
    await disk.write(difference(emptyDoc(), full));
    const next = { ...full, skills: [{ ...full.skills[0], name: 'Maths' }, full.skills[1]], reviews: [], settings: { ...full.settings, daily_capacity: 4 } };
    await disk.write(difference(full, next));
    expect((await disk.load()).doc).toEqual(next);
  });

  it('keeps a field this build has never heard of', async () => {
    const disk = await phoneDisk();
    const later = { ...full, topics: [{ ...full.topics[0], from_the_future: 7 }] } as unknown as Doc;
    await disk.write(difference(emptyDoc(), later));
    expect((await disk.load()).doc.topics[0]).toMatchObject({ from_the_future: 7 });
  });

  it('is as it was before when it stops anywhere in a write', async () => {
    const disk = await phoneDisk();
    await disk.write(difference(emptyDoc(), full));
    const next = { ...full, skills: [{ ...full.skills[0], name: 'New' }], topics: [topic({ id: 'other', skill_id: 'z' })], settings: { ...full.settings, daily_capacity: 4 } };
    const steps = 5; // skill, skill gone, topic, topic gone, settings
    for (let n = 0; n < steps; n++) {
      stopAfter(n);
      await expect(disk.write(difference(full, next))).rejects.toThrow('stopped');
      expect((await disk.load()).doc).toEqual(full);
    }
    stopAfter(steps);
    await disk.write(difference(full, next));
    stopAfter(Infinity);
    expect((await disk.load()).doc).toEqual(next);
  });

  it('opens with one row broken, and has sync fetch it again instead of deleting it', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const disk = await phoneDisk();
    await disk.write({ ...difference(emptyDoc(), full), meta: new Map([['sync:a', 'base'], ['started', 'x']]) });
    raw().exec("UPDATE records SET data = '{ half' WHERE id = 'a'");
    const saved = await disk.load();
    expect(saved.doc.skills.map((s) => s.id)).toEqual(['z']);
    expect(saved.meta).toEqual({ started: 'x' });
  });
});

describe('a database from an earlier build', () => {
  /** Fields that came after those tables were gone. */
  const NEWER = ['icon', 'past_exams', 'practice_exams', 'exam_not_before', 'mistakes', 'asked'];
  const old = (topicColumns: string[]) => {
    const db = raw();
    db.exec(`
      CREATE TABLE skills (id TEXT PRIMARY KEY, name TEXT, genre TEXT, physical_kind TEXT, hue_index INTEGER, level TEXT, target_date TEXT, calibration REAL, paused_at TEXT, homework TEXT, archived_at TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE topics (${topicColumns.map((c) => (c === 'id' ? 'id TEXT PRIMARY KEY' : c)).join(', ')});
      CREATE TABLE reviews (id TEXT PRIMARY KEY, topic_id TEXT, rating TEXT, felt_shaky INTEGER, rated_at TEXT, prev_interval REAL, next_interval REAL, updated_at TEXT);
      CREATE TABLE log_entries (id TEXT PRIMARY KEY, skill_id TEXT, topic_id TEXT, sub_skill TEXT, studied_on TEXT, flags TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE pairs (id TEXT PRIMARY KEY, topic_a TEXT, topic_b TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT);`);
    for (const table of ['skills', 'topics', 'reviews', 'log_entries', 'pairs'] as const) {
      for (const row of full[table] as unknown as Record<string, unknown>[]) {
        const keys = Object.keys(row).filter((k) => !NEWER.includes(k) && (table !== 'topics' || topicColumns.includes(k)));
        const values = keys.map((k) => (Array.isArray(row[k]) ? JSON.stringify(row[k]) : typeof row[k] === 'boolean' ? Number(row[k]) : row[k])) as (string | number | null)[];
        db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...values);
      }
    }
    db.prepare('INSERT INTO app_settings VALUES (?, ?)').run('settings', JSON.stringify(full.settings));
    db.prepare('INSERT INTO app_settings VALUES (?, ?)').run('meta:sync:a', 'base');
  };
  const columns = Object.keys(full.topics[0]).filter((c) => !NEWER.includes(c));

  it('comes over whole, once', async () => {
    old(columns);
    const disk = await phoneDisk();
    expect(await disk.load()).toEqual({ doc: full, meta: { 'sync:a': 'base' } });
    const next = { ...full, topics: [] };
    await disk.write(difference(full, next));
    expect((await (await phoneDisk()).load()).doc).toEqual(next);
  });

  it('comes over with columns it never had', async () => {
    old(columns.filter((c) => !['format_rung', 'penalty', 'exam_weight', 'cue'].includes(c)));
    expect((await (await phoneDisk()).load()).doc.topics[0]).toMatchObject({ id: 't', format_rung: 0, penalty: 1, exam_weight: 1, cue: null });
  });

  it('starts over when it stops halfway', async () => {
    old(columns);
    stopAfter(3);
    await expect(phoneDisk()).rejects.toThrow('stopped');
    stopAfter(Infinity);
    expect((await (await phoneDisk()).load()).doc).toEqual(full);
  });

  it('is erased with everything else', async () => {
    old(columns);
    await (await phoneDisk()).write({ ...noChange(), wipe: true });
    expect(await (await phoneDisk()).load()).toEqual({ doc: emptyDoc(), meta: {} });
    expect(raw().prepare("SELECT name FROM sqlite_master WHERE name = 'topics'").all()).toEqual([]);
  });
});

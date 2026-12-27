import { CURRENT_VERSION, normaliseDoc, parseDocument, readExport, serialiseDocument, serialiseForExport } from '../format';
import { doc, skill, topic } from '../../engine/__tests__/factory';

describe('reading what earlier builds wrote', () => {
  it('opens a version 1 file — the bare document, no envelope', () => {
    const s = skill({ name: 'Chemistry' });
    const t = topic({ skill_id: s.id, title: 'Le Chatelier' });
    const v1 = JSON.stringify(doc({ skills: [s], topics: [t] }));

    const { doc: read, from, migrated } = parseDocument(v1);

    expect(from).toBe(1);
    expect(migrated).toBe(true);
    expect(read.skills).toHaveLength(1);
    expect(read.topics[0].title).toBe('Le Chatelier');
  });

  it('loses nothing crossing versions', () => {
    const s = skill();
    const before = doc({
      skills: [s],
      topics: [topic({ skill_id: s.id }), topic({ skill_id: s.id })],
    });
    before.settings.daily_capacity = 12;
    before.settings.onboarded = true;

    const migrated = parseDocument(JSON.stringify(before)).doc;
    const reread = parseDocument(serialiseDocument(migrated)).doc;

    expect(reread.skills).toEqual(before.skills);
    expect(reread.topics).toEqual(before.topics);
    expect(reread.settings.daily_capacity).toBe(12);
    expect(reread.settings.onboarded).toBe(true);
  });

  it('opens what it writes, and reports it as current', () => {
    const written = serialiseDocument(doc({ skills: [skill()] }));
    const { from, migrated } = parseDocument(written);
    expect(from).toBe(CURRENT_VERSION);
    expect(migrated).toBe(false);
  });

  it('imports an export from either version', () => {
    const s = skill({ name: 'Biology' });
    const old = JSON.stringify(doc({ skills: [s] }), null, 2);
    const current = serialiseForExport(doc({ skills: [s] }));

    expect(parseDocument(old).doc.skills[0].name).toBe('Biology');
    expect(parseDocument(current).doc.skills[0].name).toBe('Biology');
  });

  it('takes nothing but an export to replace everything with', () => {
    const file = serialiseForExport(doc({ skills: [skill({ name: 'Biology' })] }));
    expect(readExport(file).skills[0].name).toBe('Biology');
    expect(readExport(serialiseForExport(doc({}))).skills).toEqual([]);
    for (const other of ['{}', '[]', '42', 'null', '{"name":"interval","version":"1.0.0"}', '{"format":"interval","version":3}', '{ half']) {
      expect(() => readExport(other)).toThrow();
    }
  });

  it('keeps what belongs to this device out of an export', () => {
    expect(parseDocument(serialiseDocument(doc({}), { 'sync:a': 'base' })).meta).toEqual({ 'sync:a': 'base' });
    expect(serialiseForExport(doc({}))).not.toContain('meta');
  });

  it('refuses only text that is not JSON', () => {
    expect(() => parseDocument('not json at all')).toThrow();
  });
});

describe('normalising a document', () => {
  it('fills in a collection that went missing', () => {
    // Precisely what the old concurrent-write bug left behind.
    const damaged = { skills: [skill()], settings: { daily_capacity: 6 } };
    const out = normaliseDoc(damaged);

    expect(out.topics).toEqual([]);
    expect(out.log_entries).toEqual([]);
    expect(out.pairs).toEqual([]);
    expect(out.settings.daily_capacity).toBe(6);
    // Settings absent from the file still get their defaults.
    expect(out.settings.theme).toBe('system');
  });

  it('keeps rows it cannot address out of the document', () => {
    const out = normaliseDoc({ skills: [skill(), { name: 'no id here' }, null] });
    expect(out.skills).toHaveLength(1);
  });

  it('survives nonsense where a document should be', () => {
    for (const junk of [null, undefined, 42, 'text', []]) {
      expect(normaliseDoc(junk).skills).toEqual([]);
    }
  });

  it('does not quietly delete a log entry whose topic is gone', () => {
    // Repairing by deletion would destroy the evidence of a past bug, and the
    // person's record of having studied.
    const s = skill();
    const orphan = {
      id: 'log-1', skill_id: s.id, topic_id: 'topic-that-vanished',
      sub_skill: null, studied_on: '2026-08-27', flags: [],
      created_at: '2026-08-27T09:00:00.000Z', updated_at: '2026-08-27T09:00:00.000Z',
    };
    expect(normaliseDoc({ skills: [s], log_entries: [orphan] }).log_entries).toHaveLength(1);
  });

  it('drops days off it cannot read, and touches no other setting', () => {
    const good = { from: '2026-12-30', to: '2027-01-02' };
    const read = (days_off: unknown) => normaliseDoc({ settings: { daily_capacity: 6, exam_date: '2027-05-21', days_off } }).settings;

    for (const junk of [undefined, null, 'soon', { from: good.from, to: good.to }]) expect(read(junk).days_off).toEqual([]);
    const bad = [null, 'x', {}, { from: good.from }, { from: 1, to: 2 }, { from: '', to: '' }, { from: '2027-02-31', to: '2027-03-04' }, { from: good.to, to: good.from }];
    expect(read([...bad, good]).days_off).toEqual([good]);
    expect(read([...bad, good])).toMatchObject({ daily_capacity: 6, exam_date: '2027-05-21', theme: 'system' });
  });

  it('keeps days off through a save', () => {
    const before = doc({});
    before.settings.days_off = [{ from: '2026-12-30', to: '2026-12-30' }];
    expect(parseDocument(serialiseDocument(before)).doc.settings).toEqual(before.settings);
  });
});

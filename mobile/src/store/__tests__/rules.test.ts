import { doc, skill, topic } from '../../engine/__tests__/factory';
import { keptSubSkill, laterStamp, nextHue, undone, withoutEntry } from '../rules';

describe('a new skill colour', () => {
  test('follows the highest in use, so deleting one does not hand its colour on', () => {
    // Three skills were made (0, 1, 2) and the middle one deleted.
    expect(nextHue([skill({ hue_index: 0 }), skill({ hue_index: 2 })])).toBe(3);
  });

  test('counts archived skills too, since they keep their colour', () => {
    expect(nextHue([skill({ hue_index: 4, archived_at: '2026-10-01T00:00:00.000Z' })])).toBe(5);
  });

  test('starts at the first colour', () => {
    expect(nextHue([])).toBe(0);
  });
});

describe('re-logging a topic', () => {
  test('keeps its sub-skill when none is typed', () => {
    expect(keptSubSkill('', 'Choosing u and dv')).toBe('Choosing u and dv');
    expect(keptSubSkill('   ', 'Choosing u and dv')).toBe('Choosing u and dv');
    expect(keptSubSkill(undefined, 'Choosing u and dv')).toBe('Choosing u and dv');
  });

  test('takes a new one when one is typed', () => {
    expect(keptSubSkill(' Limits ', 'Choosing u and dv')).toBe('Limits');
  });
});

describe('taking a rating back', () => {
  test('restores the schedule and keeps what was typed since', () => {
    const before = topic({ interval_days: 5, due_on: '2026-08-09', sub_skill: null });
    const now = { ...before, interval_days: 1, due_on: '2026-08-10', sub_skill: 'Row swaps' };
    expect(undone(before, now)).toMatchObject({ interval_days: 5, due_on: '2026-08-09', sub_skill: 'Row swaps' });
  });

  test('an older day filled in later never rewinds a newer review', () => {
    expect(laterStamp('2026-08-09T10:00:00.000Z', '2026-08-02T12:00:00.000Z')).toBe('2026-08-09T10:00:00.000Z');
    expect(laterStamp(null, '2026-08-02T12:00:00.000Z')).toBe('2026-08-02T12:00:00.000Z');
  });
});

describe('taking back a topic just added', () => {
  const at = '2026-08-09T09:00:00.000Z';
  const entry = (id: string, topic_id: string) => ({ id, skill_id: 's', topic_id, sub_skill: null, studied_on: '2026-08-09', flags: [], created_at: at, updated_at: at });
  const pair = { id: 'p', topic_a: 'new', topic_b: 'old', created_at: at, updated_at: at };
  const base = doc({ topics: [topic({ id: 'new' }), topic({ id: 'old' })], log_entries: [entry('e1', 'old'), entry('e2', 'new')], pairs: [pair] });

  test('removes the topic, its entry and its pairs, and nothing else', () => {
    const next = withoutEntry(base, 'e2')!;
    expect(next.topics.map((x) => x.id)).toEqual(['old']);
    expect(next.log_entries.map((x) => x.id)).toEqual(['e1']);
    expect(next.pairs).toEqual([]);
  });

  test('refuses once the topic has been rated, or was there before', () => {
    const rated = { ...base, reviews: [{ id: 'r', topic_id: 'new', rating: 'ok' as const, felt_shaky: false, rated_at: at, prev_interval: 1, next_interval: 2, updated_at: at }] };
    expect(withoutEntry(rated, 'e2')).toBeNull();
    expect(withoutEntry({ ...base, log_entries: [...base.log_entries, entry('e3', 'old')] }, 'e3')).toBeNull();
  });
});

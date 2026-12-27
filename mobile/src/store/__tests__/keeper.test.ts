import { doc, skill, topic } from '../../engine/__tests__/factory';
import { dayOf } from '../../engine/dates';
import { Doc, emptyDoc } from '../../engine/types';
import { apply, Change, Disk, Saved } from '../change';
import { serialiseForExport } from '../format';
import { createKeeper } from '../keeper';
import { Unreadable } from '../openDisk';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {} }));

const NOW = '2026-10-07T10:00:00.000Z';
const DAY = dayOf(NOW);
const maths = skill({ id: 'm', name: 'Maths' });
const t1 = topic({ id: 't1', skill_id: 'm', title: 'Vectors', due_on: DAY, interval_days: 5, repetition: 2, state: 'learning' });
const t2 = topic({ id: 't2', skill_id: 'm', title: 'Matrices', due_on: DAY });

/** A disk that can be opened again, be slow, and fail. */
class TestDisk implements Disk {
  saved: Saved;
  writes: Change[] = [];
  broken = false;
  gate: Promise<void> | null = null;
  tell: () => void = () => undefined;
  constructor(d: Doc = emptyDoc()) {
    this.saved = { doc: d, meta: {} };
  }
  load = async () => JSON.parse(JSON.stringify(this.saved)) as Saved;
  write = async (c: Change) => {
    await this.gate;
    if (this.broken) throw new Error('disk full');
    this.writes.push(c);
    this.saved = JSON.parse(JSON.stringify(apply(this.saved, c))) as Saved;
  };
  watch = (changed: () => void) => {
    this.tell = changed;
    return () => undefined;
  };
}

const settle = () => jest.advanceTimersByTimeAsync(0);
async function open(disk: TestDisk) {
  const keeper = createKeeper(async () => ({ disk, saved: await disk.load() }));
  keeper.start();
  await settle();
  return keeper;
}
const full = () => new TestDisk(doc({ skills: [maths], topics: [t1, t2] }));

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse(NOW) });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('saving', () => {
  it('puts one action on the disk as one write, and the same as what is on screen', async () => {
    const disk = full();
    const k = await open(disk);
    k.actions.rate('t1', 'ok');
    await k.flush();
    expect(disk.writes).toHaveLength(1);
    expect(disk.saved.doc).toEqual(k.state().doc);
    expect(disk.saved.doc.reviews).toHaveLength(1);
  });

  it('is the same on screen and on the disk after every kind of edit', async () => {
    const disk = full();
    const k = await open(disk);
    const a = k.actions;
    const s = a.createSkill({ name: ' Physics ', genre: 'problem', physical_kind: null } as never);
    const waves = a.logStudy({ skillId: s.id, title: 'Waves', feltShaky: true, studiedOn: DAY, confusableWith: ['t1'] });
    a.logMany('m', ['Vectors', 'Eigenvalues', ' eigenvalues '], DAY);
    a.updateTopic('t2', { title: ' ', cue: ' x ', exam_weight: 2 });
    a.updateSkill('m', { name: '', level: ' HL ' });
    a.addHomework('m', 'Sheet 6', DAY);
    a.setHomeworkDone('m', k.state().doc.skills[0].homework[0].id, true);
    a.rate('t2', 'failed');
    a.undo();
    a.rate(waves.id, 'easy');
    a.archiveTopic('t1');
    a.updateSettings({ daily_capacity: 4 });
    await k.flush();
    expect(disk.saved.doc).toEqual(k.state().doc);
    const d = k.state().doc;
    expect(d.topics.map((t) => t.title)).toEqual(['Vectors', 'Matrices', 'Waves', 'Eigenvalues']);
    expect(d.topics[1]).toMatchObject({ cue: 'x', exam_weight: 2 });
    expect(d.skills[0]).toMatchObject({ name: 'Maths', level: 'HL' });
    a.deleteSkill('m');
    await k.flush();
    expect(disk.saved.doc).toEqual(k.state().doc);
    expect([k.state().doc.skills.length, k.state().doc.topics.length, k.state().doc.pairs.length]).toEqual([1, 1, 0]);
  });

  it('keeps an edit whose save failed, says so, and tries again until it is in', async () => {
    const disk = full();
    const k = await open(disk);
    disk.broken = true;
    k.actions.rate('t1', 'ok');
    await settle();
    expect(k.state().saveError).toBe('disk full');
    k.actions.rate('t2', 'hard');
    await settle();
    expect(disk.saved.doc.reviews).toHaveLength(0);
    disk.broken = false;
    await jest.advanceTimersByTimeAsync(10_000);
    expect(k.state().saveError).toBeNull();
    expect(disk.saved.doc).toEqual(k.state().doc);
    expect(disk.saved.doc.reviews).toHaveLength(2);
  });

  it('writes one at a time, and takes along what was done meanwhile', async () => {
    const disk = full();
    const k = await open(disk);
    let go: () => void = () => undefined;
    disk.gate = new Promise((r) => (go = r));
    k.actions.rate('t1', 'ok');
    await settle();
    k.actions.rate('t2', 'ok');
    k.actions.updateSettings({ daily_capacity: 4 });
    go();
    await k.flush();
    expect(disk.writes).toHaveLength(2);
    expect(disk.saved.doc).toEqual(k.state().doc);
  });

  it('comes up empty but can save when nothing could be read, and tells sync to stay off', async () => {
    const disk = new TestDisk();
    const k = createKeeper(async () => {
      throw new Unreadable(disk, new Error('bad file'));
    });
    k.start();
    await settle();
    expect(k.state()).toMatchObject({ ready: true, loadFailed: true, loadError: 'bad file' });
    k.actions.updateSettings({ daily_capacity: 4 });
    await k.flush();
    expect(disk.saved.doc.settings.daily_capacity).toBe(4);
  });
});

describe('taking back', () => {
  const plain = (d: Doc) => ({ ...d, topics: d.topics.map((t) => ({ ...t, updated_at: '' })), skills: d.skills.map((s) => ({ ...s, updated_at: '' })) });

  it('undoes a rating, and keeps words and weight changed since', async () => {
    const k = await open(full());
    k.actions.rate('t1', 'failed');
    k.actions.updateTopic('t1', { title: 'Vector spaces', exam_weight: 2 });
    k.actions.undo();
    const { updated_at: _a, ...now } = k.state().doc.topics[0];
    const { updated_at: _b, ...was } = t1;
    expect(now).toEqual({ ...was, title: 'Vector spaces', exam_weight: 2 });
    expect(k.state().doc.reviews).toEqual([]);
  });

  it('undoes the whole day exactly, also after the app was closed', async () => {
    const weak = topic({ id: 't1', skill_id: 'm', due_on: '2026-10-05', interval_days: 5, repetition: 3, streak: -2, penalty: 0.7, state: 'stable' });
    const disk = new TestDisk(doc({ skills: [maths], topics: [weak, t2] }));
    const first = await open(disk);
    first.actions.rate('t1', 'failed');
    first.actions.rate('t1', 'ok');
    await first.flush();

    const k = await open(disk);
    k.actions.resetDay();
    await k.flush();
    expect(plain(k.state().doc)).toEqual(plain(doc({ skills: [maths], topics: [weak, t2] })));
    expect(disk.saved.meta).toEqual({});
  });

  it('does not take back a topic to before it was studied again', async () => {
    const disk = full();
    const k = await open(disk);
    k.actions.rate('t1', 'ok');
    k.actions.logStudy({ skillId: 'm', topicId: 't1', title: '', feltShaky: false, studiedOn: DAY });
    expect(k.state().undoable).toBeNull();
    await k.flush();
    expect(disk.saved.meta).toEqual({});
  });

  it('forgets how yesterday began', async () => {
    const disk = full();
    const k = await open(disk);
    k.actions.rate('t1', 'ok');
    jest.setSystemTime(Date.parse(NOW) + 24 * 3600_000);
    k.tick();
    expect(k.state()).toMatchObject({ undoable: null });
    k.actions.resetDay();
    expect(k.state().doc.reviews).toHaveLength(1);
  });
});

describe('files and erasing', () => {
  it('replaces everything with an export, stamped as new', async () => {
    const disk = full();
    const k = await open(disk);
    const old = skill({ id: 'b', name: 'Biology', updated_at: '2020-01-01T00:00:00.000Z' });
    await k.actions.importJson(serialiseForExport(doc({ skills: [old] })));
    expect(disk.saved.doc.skills.map((s) => s.name)).toEqual(['Biology']);
    expect(disk.saved.doc.topics).toEqual([]);
    expect(Date.parse(disk.saved.doc.skills[0].updated_at)).toBeGreaterThanOrEqual(Date.parse(NOW));
  });

  it('changes nothing for a file that is something else', async () => {
    const disk = full();
    const k = await open(disk);
    for (const text of ['{}', '[1]', '{"dependencies":{}}', 'hello']) await expect(k.actions.importJson(text)).rejects.toThrow();
    expect(k.state().doc.topics).toHaveLength(2);
    expect(disk.writes).toEqual([]);
  });

  it('erases also when a write before it fails, and the old rows do not come back', async () => {
    const disk = full();
    const k = await open(disk);
    await k.actions.writeMeta('sync:a', 'base');
    disk.broken = true;
    k.actions.rate('t1', 'ok');
    await settle();
    const generation = k.actions.generation();
    const erased = k.actions.eraseEverything().catch(() => undefined);
    await settle();
    await erased;
    disk.broken = false;
    await jest.advanceTimersByTimeAsync(30_000);
    expect(disk.saved).toEqual({ doc: emptyDoc(), meta: {} });
    expect(k.actions.generation()).toBe(generation + 1);
    expect(await k.actions.readMeta('sync:a')).toBeNull();
  });
});

describe('sync', () => {
  it('is not an edit, and gets the document with what was done meanwhile', async () => {
    const disk = full();
    const k = await open(disk);
    k.actions.rate('t1', 'ok');
    const { revision } = k.state();
    await k.actions.applyRemote((live) => ({ ...live, skills: [...live.skills, skill({ id: 'r' })] }));
    expect(k.state().revision).toBe(revision);
    expect(disk.saved.doc.skills).toHaveLength(2);
    expect(disk.saved.doc.reviews).toHaveLength(1);
  });

  it('hears when what it brought could not be saved', async () => {
    const disk = full();
    const k = await open(disk);
    disk.broken = true;
    const saved = k.actions.applyRemote((live) => ({ ...live, topics: [] }));
    await expect(saved).rejects.toThrow('disk full');
    // And its record never gets there before the rows it describes.
    await expect(k.actions.writeMeta('sync:a', 'base')).rejects.toThrow();
    disk.broken = false;
    await k.flush();
    expect(disk.saved).toMatchObject({ meta: { 'sync:a': 'base' }, doc: { topics: [] } });
  });

  it('is not asked for by an edit that changed nothing', async () => {
    const k = await open(full());
    k.actions.archiveTopic('no such topic');
    expect(k.state().revision).toBe(0);
  });
});

describe('another tab', () => {
  it('shows what the other one did, on top of nothing lost here', async () => {
    const disk = full();
    const k = await open(disk);
    disk.saved = { ...disk.saved, doc: { ...disk.saved.doc, skills: [maths, skill({ id: 'other' })] } };
    k.actions.rate('t1', 'ok');
    disk.tell();
    await settle();
    await k.flush();
    expect(k.state().doc.skills).toHaveLength(2);
    expect(k.state().doc.reviews).toHaveLength(1);
    expect(disk.saved.doc).toEqual(k.state().doc);
  });

  it('is empty too when the other one erased everything, and sync knows', async () => {
    const disk = full();
    const k = await open(disk);
    disk.saved = { doc: emptyDoc(), meta: {} };
    disk.tell();
    await settle();
    expect(k.state().doc).toEqual(emptyDoc());
    expect(k.actions.generation()).toBe(1);
  });
});

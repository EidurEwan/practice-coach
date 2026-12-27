import { doc, skill, topic } from '../../engine/__tests__/factory';
import { emptyDoc } from '../../engine/types';
import { browserDisk } from '../browserDisk';
import { difference, noChange } from '../change';
import { clear, held_ as held, isFull, storage } from './memoryStorage';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: jest.requireActual('./memoryStorage').storage }));

const all = (d = doc({})) => difference(emptyDoc(), d);
const maths = skill({ id: 'm', name: 'Maths' });
const v1 = (d: object) => JSON.stringify({ reviews: [], log_entries: [], pairs: [], topics: [], settings: {}, ...d });
const v2 = (d: object) => JSON.stringify({ format: 'interval', version: 2, savedAt: '', doc: JSON.parse(v1(d)) });

beforeEach(() => {
  clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('one text for everything', () => {
  it('reads back what was written, facts included', async () => {
    const d = doc({ skills: [maths], topics: [topic({ id: 't', skill_id: 'm' })] });
    await browserDisk().write({ ...all(d), meta: new Map([['sync:a', 'base']]) });
    const saved = await browserDisk().load();
    expect(saved.doc).toEqual(d);
    expect(saved.meta).toEqual({ 'sync:a': 'base' });
  });

  it('leaves what was there when a write fails', async () => {
    const disk = browserDisk();
    await disk.write(all(doc({ skills: [maths] })));
    isFull(true);
    await expect(disk.write({ ...noChange(), rows: { ...noChange().rows, skills: new Map([['m', null]]) } })).rejects.toThrow('full');
    isFull(false);
    expect((await disk.load()).doc.skills).toEqual([maths]);
  });

  it('keeps what two tabs did', async () => {
    const [a, b] = [browserDisk(), browserDisk()];
    await a.write(all(doc({ skills: [maths] })));
    await b.load();
    await a.write(all(doc({ skills: [skill({ id: 'from-a' })] })));
    await b.write(all(doc({ skills: [skill({ id: 'from-b' })] })));
    expect((await a.load()).doc.skills.map((s) => s.id)).toEqual(['m', 'from-a', 'from-b']);
  });

  it('erases every copy, and stays empty', async () => {
    await storage.setItem('interval:v2', v2({ skills: [maths] }));
    await storage.setItem('interval:meta', '{"sync:a":"base"}');
    await browserDisk().write({ ...noChange(), wipe: true });
    expect(held()).toEqual({});
    expect((await browserDisk().load()).doc).toEqual(emptyDoc());
  });
});

describe('what earlier builds saved', () => {
  it.each([
    ['interval:v1', v1],
    ['interval:v2', v2],
  ])('opens %s, and only drops it once the new copy is there', async (key, write) => {
    await storage.setItem(key, write({ skills: [maths] }));
    await storage.setItem('interval:meta', '{"sync:a":"base"}');
    const disk = browserDisk();
    const { doc: read, meta } = await disk.load();
    expect(read.skills[0].name).toBe('Maths');
    expect(meta).toEqual({ 'sync:a': 'base' });
    expect(Object.keys(held()).sort()).toEqual(['interval:meta', key]);

    isFull(true);
    await expect(disk.write(all(doc({ skills: [skill({ id: 'new' })] })))).rejects.toThrow();
    expect(held()[key]).toBeDefined();
    isFull(false);
    await disk.write(all(doc({ skills: [skill({ id: 'new' })] })));
    expect(Object.keys(held())).toEqual(['interval:v3']);
    const after = await browserDisk().load();
    expect(after.doc.skills.map((s) => s.id)).toEqual(['m', 'new']);
    expect(after.meta).toEqual({ 'sync:a': 'base' });
  });

  it('sets text it cannot read aside, and can save again after', async () => {
    await storage.setItem('interval:v3', '{ this is not json');
    const disk = browserDisk();
    await expect(disk.load()).rejects.toThrow(/could not be read/i);
    await disk.write(all(doc({ skills: [maths] })));
    expect((await browserDisk().load()).doc.skills).toHaveLength(1);
    const aside = Object.keys(held()).find((k) => k.startsWith('interval:unreadable'))!;
    expect(held()[aside]).toBe('{ this is not json');
  });
});

import { Platform } from 'react-native';
import { doc, skill } from '../../engine/__tests__/factory';
import { emptyDoc } from '../../engine/types';
import { browserDisk } from '../browserDisk';
import { difference } from '../change';
import { openDisk } from '../openDisk';
import { phoneDisk } from '../phoneDisk';
import { clear, held_ as held } from './memoryStorage';
import * as sqlite from './realSqlite';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: jest.requireActual('./memoryStorage').storage }));
jest.mock('expo-sqlite', () => {
  const real = jest.requireActual('./realSqlite');
  return { openDatabaseAsync: jest.fn(real.openDatabaseAsync) };
});
const open = jest.requireMock('expo-sqlite').openDatabaseAsync as jest.Mock;

beforeEach(() => {
  clear();
  sqlite.newPhone();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('works on a day the database will not open, and brings that work home the next', async () => {
  expect(Platform.OS).not.toBe('web');
  await (await phoneDisk()).write(difference(emptyDoc(), doc({ skills: [skill({ id: 'a', name: 'old', updated_at: '2026-01-01T00:00:00.000Z' }), skill({ id: 'b' })] })));

  open.mockRejectedValueOnce(new Error('locked'));
  const bad = await openDisk(phoneDisk);
  expect(bad.simpler).toBe(true);
  await bad.disk.write(difference(emptyDoc(), doc({ skills: [skill({ id: 'a', name: 'new', updated_at: '2026-02-01T00:00:00.000Z' }), skill({ id: 'c' })] })));

  const good = await openDisk(phoneDisk);
  expect(good.simpler).toBeUndefined();
  expect(good.saved.doc.skills.map((s) => [s.id, s.name === 'new'])).toEqual([['a', true], ['b', false], ['c', false]]);
  expect((await good.disk.load()).doc).toEqual(good.saved.doc);
  expect(held()).toEqual({});
  expect((await browserDisk().load()).doc).toEqual(emptyDoc());
});

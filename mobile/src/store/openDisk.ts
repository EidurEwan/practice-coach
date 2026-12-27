import { Platform } from 'react-native';
import { browserDisk } from './browserDisk';
import { apply, COLLECTIONS, Disk, newerIn, noChange, Saved } from './change';

export type Opened = { disk: Disk; saved: Saved; /** The phone's database would not open, so the simpler store is used. */ simpler?: boolean };

/** Thrown when there is somewhere to write but what is there cannot be read. */
export class Unreadable extends Error {
  constructor(
    readonly disk: Disk,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

/** The check has to stand right around the import: that is how it is left out of the web build, which has no SQLite. */
const onPhone = async (): Promise<Disk> => {
  if (Platform.OS !== 'web') {
    const { phoneDisk } = await import('./phoneDisk');
    return phoneDisk();
  }
  throw new Error('There is no phone database on the web.');
};

/** There is always somewhere to write. Without it the app would take work it then loses. */
export async function openDisk(phoneDisk = onPhone): Promise<Opened> {
  // On the web expo-sqlite needs a wasm build and cross-origin isolation, which a preview should not.
  let disk = browserDisk();
  if (Platform.OS !== 'web') {
    const plain = disk;
    try {
      disk = await phoneDisk();
    } catch (e) {
      console.warn('SQLite unavailable, using the simpler store', e);
      return { disk: plain, saved: await loadFrom(plain), simpler: true };
    }
    return { disk, saved: await rescued(disk, await loadFrom(disk), plain) };
  }
  return { disk, saved: await loadFrom(disk) };
}

async function loadFrom(disk: Disk): Promise<Saved> {
  try {
    return await disk.load();
  } catch (e) {
    throw new Unreadable(disk, e);
  }
}

/** Work done on a day the database would not open is in the simpler store, and comes home now. */
async function rescued(disk: Disk, saved: Saved, plain: Disk): Promise<Saved> {
  try {
    const { doc } = await plain.load();
    if (COLLECTIONS.every((name) => !doc[name].length)) return saved;
    const change = newerIn(doc, saved.doc);
    await disk.write(change);
    await plain.write({ ...noChange(), wipe: true });
    return apply(saved, change);
  } catch (e) {
    // It is still there, and is tried again next time.
    console.warn('could not bring back what the simpler store holds', e);
    return saved;
  }
}

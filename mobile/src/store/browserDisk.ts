import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { apply, Change, Disk, isEmpty, Meta, Saved } from './change';
import { normaliseDoc, parseDocument, serialiseDocument } from './format';

const KEY = 'interval:v3';
/** Where earlier builds kept it. Read when there is nothing newer, and removed once the new copy is written. */
const OLDER = ['interval:v2', 'interval:v1'];
const OLDER_META = 'interval:meta';
/** Text that cannot be read is kept here, not thrown away. */
const ASIDE = 'interval:unreadable';

/**
 * Everything as one text under one key: the browser's store, and the phone's
 * when its database will not open. One key means a write is whole or not there.
 *
 * Another tab may have written since. So a write goes on top of what is saved
 * now, not of what this tab last knew, and both tabs keep what they did.
 */
export function browserDisk(): Disk {
  let known: { text: string; saved: Saved } | null = null;

  const readFrom = async (key: string): Promise<{ text: string; saved: Saved } | null> => {
    const text = await AsyncStorage.getItem(key);
    if (text === null) return null;
    if (known?.text === text) return known;
    try {
      const { doc, meta } = parseDocument(text);
      return { text, saved: { doc, meta } };
    } catch (e) {
      // Set aside first. Only then may anything be saved in its place.
      await AsyncStorage.setItem(`${ASIDE}:${Date.now()}`, text);
      await AsyncStorage.removeItem(key);
      throw new Error(`The saved schedule could not be read, so it has been set aside rather than overwritten (${e instanceof Error ? e.message : String(e)}).`);
    }
  };

  const olderMeta = async (): Promise<Meta> => {
    try {
      const value: unknown = JSON.parse((await AsyncStorage.getItem(OLDER_META)) ?? '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? (value as Meta) : {};
    } catch {
      // Only bookkeeping: starting it over costs a download.
      return {};
    }
  };

  const load = async (): Promise<Saved> => {
    known = await readFrom(KEY);
    if (known) return known.saved;
    for (const key of OLDER) {
      const old = await readFrom(key);
      if (old) return { doc: old.saved.doc, meta: await olderMeta() };
    }
    return { doc: normaliseDoc(null), meta: {} };
  };

  return {
    load,

    async write(change: Change) {
      const older = [...OLDER, OLDER_META];
      if (change.wipe && isEmpty({ ...change, wipe: false })) {
        await AsyncStorage.multiRemove([KEY, ...older]);
        known = null;
        return;
      }
      const saved = apply(change.wipe ? { doc: normaliseDoc(null), meta: {} } : await load(), change);
      const text = serialiseDocument(saved.doc, saved.meta);
      const first = !known;
      await AsyncStorage.setItem(KEY, text);
      known = { text, saved };
      // Only now are the old copies not needed.
      if (first || change.wipe) await AsyncStorage.multiRemove(older);
    },

    watch(changed) {
      if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.addEventListener) return () => undefined;
      const hear = (e: StorageEvent) => {
        // A null key is the whole storage being cleared.
        if (e.key === KEY || e.key === null) changed();
      };
      window.addEventListener('storage', hear);
      return () => window.removeEventListener('storage', hear);
    },
  };
}


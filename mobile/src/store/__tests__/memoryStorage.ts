/** AsyncStorage in memory. A write takes a moment, so what could slip in between does. */
let held: Record<string, string> = {};
let full = false;

export const storage = {
  getItem: async (k: string) => held[k] ?? null,
  setItem: async (k: string, v: string) => {
    await new Promise((r) => setTimeout(r, 0));
    if (full) throw new Error('storage is full');
    held[k] = v;
  },
  removeItem: async (k: string) => void delete held[k],
  multiRemove: async (keys: string[]) => {
    for (const k of keys) delete held[k];
  },
};
export const held_ = () => held;
export const isFull = (v: boolean) => void (full = v);
export const clear = () => {
  held = {};
  full = false;
};

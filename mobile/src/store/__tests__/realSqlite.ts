/** expo-sqlite's calls on a real SQLite, the one inside Node. `disk` is a file by name, so it can be opened again. */
type Bind = (string | number | null)[];
type Raw = { exec(sql: string): void; prepare(sql: string): { run(...v: Bind): unknown; all(...v: Bind): object[]; get(...v: Bind): object | undefined } };

let file: Raw | null = null;
let failAfter = Infinity;

export const raw = (): Raw => {
  if (!file) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => Raw };
    file = new DatabaseSync(':memory:');
  }
  return file;
};
export const newPhone = () => {
  file = null;
  failAfter = Infinity;
};
/** The phone stops after this many more writes. */
export const stopAfter = (n: number) => void (failAfter = n);

export async function openDatabaseAsync() {
  const db = raw();
  const calls = {
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, v: Bind = []) => {
      if (failAfter-- <= 0) throw new Error('stopped');
      return db.prepare(sql).run(...v);
    },
    getAllAsync: async (sql: string, v: Bind = []) => db.prepare(sql).all(...v).map((r) => ({ ...r })),
    getFirstAsync: async (sql: string, v: Bind = []) => db.prepare(sql).get(...v) ?? null,
    withExclusiveTransactionAsync: async (task: (tx: unknown) => Promise<void>) => {
      db.exec('BEGIN EXCLUSIVE');
      try {
        await task(calls);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return calls;
}

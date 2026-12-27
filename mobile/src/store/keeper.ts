import { Day, today } from '../engine/dates';
import { unfinished } from '../engine/resetDay';
import { Doc, emptyDoc, Rating, Settings, Skill, Topic } from '../engine/types';
import * as act from './actions';
import { apply, Change, COLLECTIONS, difference, Disk, isEmpty, Meta, noChange, rowsOf, Saved, together } from './change';
import { readExport, serialiseForExport } from './format';
import { openDisk, Opened, Unreadable } from './openDisk';
import { withoutEntry } from './rules';
import { nowIso, observeTime } from './uid';

export type UndoEntry = { topic: Topic; reviewId: string; title: string; rating: Rating; nextInterval: number };

/** What a rating did, for the screen to respond to. */
export type RateResult = { weakened: boolean; plateau: boolean; interval: number } | null;

export type State = {
  ready: boolean;
  /** Set when what is saved could not be read, or only in a simpler way. The app runs. */
  loadError: string | null;
  /**
   * Nothing could be read, so what is on screen is empty. Sync stays off: that is
   * not a statement that everything was deleted, and must not be uploaded as one.
   */
  loadFailed: boolean;
  /** Why the last save failed, while there is still something unsaved. */
  saveError: string | null;
  /** As it is saved. The screens get a copy with the dates moved to where reviews really land (`arrange`). */
  doc: Doc;
  day: Day;
  /** The last rating of the day, for as long as it can be taken back. */
  undoable: UndoEntry | null;
  /** Goes up with every edit made here, and never with one from sync, or that would set off the next sync. */
  revision: number;
};

/** After the 1st, 2nd, 3rd… failure in a row. An edit tries again at once. */
const RETRY_MS = [2_000, 10_000, 30_000];

/** Topics as they were before their first rating of the day, so a whole day can be taken back exactly. */
const STARTED = 'started';

const SIMPLER = 'Interval could not open its usual database, so it is using a simpler one. Your work is still saved on this device.';

/**
 * Holds the document and saves it, with no React in it. Every edit is on screen at
 * once and goes to the disk behind it, one write at a time. Edits made during a
 * write go together in the next. One that fails is kept, and tried again until it is in.
 */
export function createKeeper(open: () => Promise<Opened> = () => openDisk()) {
  let state: State = { ready: false, loadError: null, loadFailed: false, saveError: null, doc: emptyDoc(), day: today(), undoable: null, revision: 0 };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    for (const hear of [...listeners]) hear();
  };

  let disk: Disk | null = null;
  let meta: Meta = {};
  let erasures = 0;

  /* ------------------------------------------------------------- saving */

  let waiting = noChange();
  let writing: Change | null = null;
  let running: Promise<void> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let writes = 0;

  /** Resolves once everything done so far is on the disk, and rejects if it could not be put there. */
  function flush(): Promise<void> {
    if (running) return running;
    if (isEmpty(waiting)) return Promise.resolve();
    running = write();
    return running;
  }

  async function write() {
    if (retry) clearTimeout(retry);
    retry = null;
    // Whatever else happens in this same moment goes along.
    await Promise.resolve();
    try {
      while (!isEmpty(waiting)) {
        if (!disk) throw new Error('There is nowhere on this device to save.');
        writing = waiting;
        waiting = noChange();
        await disk.write(writing);
        writes++;
        writing = null;
        failures = 0;
        if (state.saveError) set({ saveError: null });
      }
    } catch (e) {
      if (writing) waiting = together(writing, waiting);
      writing = null;
      console.warn('could not save', e);
      retry = setTimeout(save, RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]);
      failures++;
      set({ saveError: e instanceof Error ? e.message : String(e) });
      throw e;
    } finally {
      // In the same breath as the last look at what is waiting, so nothing slips in between.
      running = null;
    }
  }

  /** For edits: the screen says so when it fails (`saveError`). */
  function save() {
    flush().catch(() => undefined);
  }

  /** The one way the document changes. */
  function commit(doc: Doc, patch: Partial<State> = {}, facts: Record<string, string | null> = {}) {
    const change = difference(state.doc, doc);
    change.meta = new Map(Object.entries(facts));
    if (isEmpty(change)) {
      if (Object.keys(patch).length) set(patch);
      return;
    }
    waiting = together(waiting, change);
    ({ meta } = apply({ doc: state.doc, meta }, { ...noChange(), meta: change.meta }));
    set({ doc, ...patch });
  }

  function edit(doc: Doc, patch: Partial<State> = {}, facts?: Record<string, string | null>) {
    if (doc === state.doc && !facts) return;
    // An edit that changed nothing is no reason to sync.
    const real = !isEmpty(difference(state.doc, doc));
    commit(doc, real ? { revision: state.revision + 1, ...patch } : patch, facts);
    save();
  }

  /* ------------------------------------------------------------ the day */

  let started = new Map<string, Topic>();
  const startedNow = () => ({ [STARTED]: started.size ? JSON.stringify({ day: state.day, topics: [...started.values()] }) : null });
  function readStarted() {
    started = new Map();
    try {
      const value = JSON.parse(meta[STARTED] ?? 'null') as { day?: Day; topics?: Topic[] } | null;
      if (value?.day === state.day && Array.isArray(value.topics)) started = new Map(value.topics.map((t) => [t.id, t]));
    } catch {
      // Without it the day is worked out from the ratings.
    }
  }

  /** The plan is made anew every morning, also when the app was left open. */
  function tick() {
    const day = today();
    if (day === state.day) return;
    started = new Map();
    set({ day, undoable: null });
  }

  /* ------------------------------------------------- opening and closing */

  function take(saved: Saved) {
    meta = saved.meta;
    // A clock that was set back must not stamp new edits as older than these.
    let latest = 0;
    for (const name of COLLECTIONS) for (const r of rowsOf(saved.doc, name)) latest = Math.max(latest, Date.parse(r.updated_at) || 0);
    observeTime(latest);
    readStarted();
  }

  /** Another tab has saved. What this one has not saved yet goes on top of it. */
  async function catchUp() {
    if (!disk) return;
    try {
      let saved: Saved;
      let before: number;
      // Read again if this tab wrote meanwhile, or what it wrote would go from the screen.
      do {
        await running?.catch(() => undefined);
        before = writes;
        saved = await disk.load();
      } while (before !== writes);
      const theirs = apply(saved, writing ? together(writing, waiting) : waiting);
      const emptied = COLLECTIONS.every((name) => !theirs.doc[name].length) && COLLECTIONS.some((name) => state.doc[name].length);
      if (emptied) erasures++;
      take(theirs);
      set({ doc: theirs.doc, undoable: null });
    } catch (e) {
      console.warn('could not read what another tab saved', e);
    }
  }

  /** Reads what is saved. Returns how to stop. */
  function start(): () => void {
    let alive = true;
    let unwatch: () => void = () => undefined;
    void (async () => {
      let patch: Partial<State>;
      try {
        const opened = await open();
        if (!alive) return;
        disk = opened.disk;
        take(opened.saved);
        patch = { doc: opened.saved.doc, loadError: opened.simpler ? SIMPLER : null };
      } catch (e) {
        // The app must not stay on a blank screen. It comes up empty, says so, and still has somewhere to write.
        if (!alive) return;
        console.warn('could not read the local store', e);
        disk = e instanceof Unreadable ? e.disk : null;
        patch = { loadError: e instanceof Error ? e.message : String(e), loadFailed: true };
      }
      unwatch = disk?.watch?.(() => void catchUp()) ?? unwatch;
      set({ ...patch, ready: true });
    })();
    return () => {
      alive = false;
      unwatch();
      if (retry) clearTimeout(retry);
      retry = null;
    };
  }

  /* ------------------------------------------------------------- actions */

  const doc = () => state.doc;

  const actions = {
    createSkill(input: act.NewSkill): Skill {
      const made = act.addSkill(doc(), input, nowIso());
      edit(made.doc);
      return made.skill;
    },
    updateSkill: (id: string, change: act.SkillEdit) => edit(act.editSkill(doc(), id, change, nowIso())),
    pauseSkill: (id: string) => edit(act.patchSkill(doc(), id, { paused_at: nowIso() }, nowIso())),
    resumeSkill: (id: string) => edit(act.patchSkill(doc(), id, { paused_at: null }, nowIso())),
    archiveSkill: (id: string) => edit(act.patchSkill(doc(), id, { archived_at: nowIso() }, nowIso())),
    restoreSkill: (id: string) => edit(act.patchSkill(doc(), id, { archived_at: null }, nowIso())),
    /** What a delete would take with it, for the confirmation to state. */
    skillFootprint: (id: string) => act.footprint(doc(), id),
    /** For good, with everything under it. Archiving is the one that can be undone. */
    deleteSkill(id: string): Promise<void> {
      edit(act.dropSkill(doc(), id), { undoable: null });
      return flush();
    },

    logStudy(input: act.LogInput): Topic {
      const done = act.study(doc(), input, state.day, nowIso());
      // Its day now comes from this, and taking the rating back would lose it.
      const facts = started.delete(done.topic.id) ? startedNow() : undefined;
      edit(done.doc, state.undoable?.topic.id === done.topic.id ? { undoable: null } : {}, facts);
      return done.topic;
    },
    /** A pasted syllabus: one new topic for each title, those already there skipped. Returns how many were added. */
    logMany(skillId: string, titles: string[], studiedOn: Day): number {
      const done = act.studyMany(doc(), skillId, titles, studiedOn, nowIso());
      edit(done.doc);
      return done.added;
    },
    /** Takes back something just added: the topic goes too, unless it was already there or has been rated. */
    removeEntry(entryId: string) {
      const next = withoutEntry(doc(), entryId);
      if (next) edit(next, { undoable: null });
    },
    updateTopic: (id: string, change: act.TopicEdit) => edit(act.editTopic(doc(), id, change, nowIso())),
    archiveTopic: (id: string) => edit(act.patchTopic(doc(), id, { archived_at: nowIso() }, nowIso())),
    restoreTopic: (id: string) => edit(act.patchTopic(doc(), id, { archived_at: null }, nowIso())),

    /** `on` is today unless given. An earlier day is noted on that day. */
    rate(topicId: string, rating: Rating, on: Day = state.day): RateResult {
      const done = act.rate(doc(), topicId, rating, on, state.day, nowIso());
      if (!done) return null;
      const { before, review, weakened, plateau } = done;
      let facts: Record<string, string | null> | undefined;
      if (!started.has(topicId)) {
        started.set(topicId, before);
        facts = startedNow();
      }
      const nextInterval = rating === 'pushed' ? 1 : review.next_interval;
      edit(done.doc, { undoable: { topic: before, reviewId: review.id, title: before.title, rating, nextInterval } }, facts);
      return { weakened, plateau, interval: review.next_interval };
    },
    undo() {
      const last = state.undoable;
      if (last) edit(act.takeBack(doc(), last.topic, last.reviewId, nowIso()), { undoable: null });
    },
    /** Evens out the coming days when today holds too much. Returns how many topics moved. */
    redistributeToday(): number {
      const done = act.spread(doc(), state.day, nowIso());
      edit(done.doc);
      return done.moved;
    },
    /** Everything done today is still to do. */
    resetDay() {
      const next = unfinished(doc(), state.day, nowIso(), started);
      started = new Map();
      edit(next, { undoable: null }, startedNow());
    },

    addHomework: (skillId: string, title: string, dueOn: Day) => edit(act.addHomework(doc(), skillId, title, dueOn, state.day, nowIso())),
    setHomeworkDone: (skillId: string, id: string, done: boolean) => edit(act.finishHomework(doc(), skillId, id, done, state.day, nowIso())),
    /** Back tomorrow. The deadline does not move. */
    putOffHomework: (skillId: string, id: string) => edit(act.delayHomework(doc(), skillId, id, state.day, nowIso())),
    removeHomework: (skillId: string, id: string) => edit(act.dropHomework(doc(), skillId, id, state.day, nowIso())),

    noteMistakes: (topicId: string, texts: string[]) => edit(act.noteMistakes(doc(), topicId, texts, state.day, nowIso())),
    /** `again` when it happened once more, false when it stayed away. */
    practiseMistake: (topicId: string, id: string, again: boolean) => edit(act.practiseMistake(doc(), topicId, id, again, state.day, nowIso())),
    /** As it was before today. */
    undoMistake: (topicId: string, id: string) => edit(act.restoreMistake(doc(), topicId, id, state.day, nowIso())),
    removeMistake: (topicId: string, id: string) => edit(act.dropMistake(doc(), topicId, id, nowIso())),

    addPastExam: (skillId: string, name: string, points: Map<string, number>) => edit(act.addPastExam(doc(), skillId, name, points, nowIso())),
    removePastExam: (skillId: string, id: string) => edit(act.dropPastExam(doc(), skillId, id, nowIso())),
    /** Not today. It is back tomorrow, as long as there is time before the exam. */
    putOffPractice: (skillId: string) => edit(act.delayPractice(doc(), skillId, state.day, nowIso())),
    finishPractice(skillId: string, results: act.ExamResult[]) {
      const done = act.finishPractice(doc(), skillId, results, state.day, nowIso());
      for (const t of done.before) if (!started.has(t.id)) started.set(t.id, t);
      edit(done.doc, { undoable: null }, startedNow());
    },
    /** Only what matters most, for today. It can be made a whole day again. */
    setShortDay: (short: boolean) => edit(act.editSettings(doc(), { short_on: short ? state.day : null }, nowIso())),

    updateSettings: (patch: Partial<Settings>) => edit(act.editSettings(doc(), patch, nowIso())),

    exportJson: () => serialiseForExport(doc()),
    /** Replaces everything. Throws, and changes nothing, when it is not an export. */
    async importJson(text: string): Promise<void> {
      const next = act.restamp(readExport(text), nowIso());
      started = new Map();
      edit(next, { undoable: null }, startedNow());
      await flush();
    },
    eraseEverything(): Promise<void> {
      // First: a sync that is running has to see this before it looks at the empty document.
      erasures++;
      started = new Map();
      meta = {};
      waiting = { ...noChange(), wipe: true };
      set({ doc: emptyDoc(), undoable: null, revision: state.revision + 1 });
      return flush();
    },

    /* ---------------------------------------------------------- for sync */

    /** The document as it is this moment, not as it was last drawn. */
    current: doc,
    /**
     * What sync brought. `change` gets the document as it is when called, so nothing
     * done meanwhile is lost. Not an edit. Resolves once it is saved, and rejects if it could not be.
     */
    async applyRemote(change: (live: Doc) => Doc | null): Promise<void> {
      if (!disk) throw new Error('There is nowhere on this device to save what sync downloaded.');
      const next = change(doc());
      if (!next) return;
      commit(next);
      await flush();
    },
    readMeta: async (key: string): Promise<string | null> => meta[key] ?? null,
    /** Goes in after, or together with, every row saved before it. */
    writeMeta(key: string, value: string): Promise<void> {
      commit(doc(), {}, { [key]: value });
      return flush();
    },
    /** Goes up when everything here is erased, so a sync that is running knows to stop. */
    generation: () => erasures,
  };

  return {
    state: () => state,
    subscribe(hear: () => void) {
      listeners.add(hear);
      return () => void listeners.delete(hear);
    },
    start,
    tick,
    flush,
    actions,
  };
}

export type Keeper = ReturnType<typeof createKeeper>;

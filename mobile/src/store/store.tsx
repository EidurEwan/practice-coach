import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { arrange, Situation, situationOn } from '../engine/arrange';
import { buildPlan, Plan } from '../engine/plan';
import { createKeeper, Keeper, State } from './keeper';

export type { LogInput, SkillEdit, TopicEdit } from './actions';
export type { RateResult, UndoEntry } from './keeper';

/** What the screens get. `doc` has its dates where reviews really land (`arrange`); `current()` has the saved ones. */
export type Store = State & Keeper['actions'] & { plan: Plan; /** Whether today is a day off, or the first one back. */ situation: Situation };

const StoreContext = createContext<Store | null>(null);

/** Ties the keeper to React, and works out the day from what it holds. */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [keeper] = useState(createKeeper);
  const state = useSyncExternalStore(keeper.subscribe, keeper.state, keeper.state);

  useEffect(() => keeper.start(), [keeper]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && keeper.tick());
    const timer = setInterval(keeper.tick, 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [keeper]);

  const { doc, day } = state;
  const today = useMemo(() => {
    const shown = arrange(doc, day);
    return { doc: shown, plan: buildPlan(shown, day), situation: situationOn(shown, day) };
  }, [doc, day]);

  const value = useMemo<Store>(() => ({ ...state, ...keeper.actions, ...today }), [keeper, state, today]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
}

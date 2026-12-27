import React, { useLayoutEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle as SvgCircle, Path } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { motion } from '../theme/tokens';
import { Bead, beadRow, gulp, HOLDER, Lean, leanBeads, Room, stepDots } from './beadShape';
import { Bridge } from './bridge';
import { Circle } from './metaball';
import { useBlobs, useTween, wobble } from './motion';

const NO_ROOM: Room = { side: 0, top: 0, bottom: 0 };

/** Circles joined in a row, in one colour. What stands on them is laid over the top. */
export function Beads({ beads, width, height, color, reach, room = NO_ROOM }: { beads: Circle[]; width: number; height: number; color: string; reach?: number; room?: Room }) {
  const w = width + 2 * room.side;
  const h = height + room.top + room.bottom;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -room.side, top: -room.top }}>
      <Svg width={w} height={h} viewBox={`${-room.side} ${-room.top} ${w} ${h}`}>
        {beads.slice(1).map((b, i) => (
          <Bridge key={i} id="" a={beads[i]} b={b} from={color} to={color} reach={reach} />
        ))}
        {beads.map((b, i) => (
          <SvgCircle key={i} cx={b.x} cy={b.y} r={b.r} fill={color} />
        ))}
      </Svg>
    </View>
  );
}

/* ------------------------------------------------------------- handing over */

/** What is on screen right now, for the one that replaces it in the same breath. Empty once it has gone. */
type Slot<T> = { now: T | null };

/**
 * For drawings that are remounted when they change. `from` is what the last one
 * showed, if this one took its place. Draw that until `here`, then move.
 */
function useHandOver<T>(slot: Slot<T>): { from: T | null; here: boolean } {
  // Read while rendering: the one being replaced has not been taken down yet.
  const [from] = useState(() => slot.now);
  const [here, setHere] = useState(from === null);
  useLayoutEffect(() => {
    setHere(true);
    return () => {
      slot.now = null;
    };
  }, [slot]);
  return { from, here };
}

/* -------------------------------------------------------------- the answers */

/** `beads` are measured from the middle of the row, so they hold in a row of another width. */
const answers: Slot<{ count: number; beads: Bead[]; lean: Lean; taken?: string }> = { now: null };

/** The answer just given, by its place in the row. The beads that come next show it going in. */
export function takeIn(index: number) {
  if (answers.now) answers.now.taken = answers.now.count === 4 ? 'abcd'[index] : 'ad'[index];
}

/** Whether a row of `count` is about to replace one with more or fewer beads. */
export const reshapes = (count: number) => !!answers.now && answers.now.count !== count;

const linear = (p: number) => p;

/** The string of beads behind the answers. `held` is the place of the one being pressed. */
export function AnswerBeads({ count, k, held }: { count: 2 | 4; k: number; held: number | null }) {
  const t = useTheme();
  const color = t.c.acc;
  const { from, here } = useHandOver(answers);
  const { beads, width, height, room } = beadRow(count, k);
  const mid = width / 2;
  const old = from?.beads.map((b) => ({ ...b, x: b.x + mid, color })) ?? [];

  const shown = useBlobs(here ? beads.map((b) => ({ ...b, color })) : old, String(here), {
    enter: (b) => place(old.find((o) => o.key === HOLDER[b.key])),
    leave: (b) => place(beads.find((o) => o.key === HOLDER[b.key])),
  });

  const press = (key: string) => (here ? (held !== null && beads[held]?.key === key ? 1 : 0) : (from?.lean[key] ?? 0));
  const lean: Lean = { a: useLean(press('a')), b: useLean(press('b')), c: useLean(press('c')), d: useLean(press('d')) };

  // An answer whose bead has gone goes into the one that holds it now.
  const taken = from?.taken && (beads.some((b) => b.key === from.taken) ? from.taken : HOLDER[from.taken]);
  const pulse = gulp(useTween(taken && here ? 1 : 0, motion.blob, linear));

  useLayoutEffect(() => {
    answers.now = { count, beads: shown.map((b) => ({ key: b.key, x: b.x - mid, y: b.y, r: b.r })), lean };
  });

  return <Beads beads={leanBeads(shown, taken ? { ...lean, [taken]: lean[taken] + pulse } : lean)} width={width} height={height} room={room} color={color} />;
}

const place = (c?: Circle): Partial<Circle> => (c ? { x: c.x, y: c.y, r: c.r } : {});

/** Quick to answer a finger, slower to settle. */
const useLean = (to: number) => useTween(to, to ? motion.press : motion.blob, to ? undefined : wobble);

/* ------------------------------------------------------------ setup's steps */

const steps: Slot<number> = { now: null };

/** Two dots for two steps. Reaching the second fills its ring and fuses it with the first. */
export function StepDots({ step }: { step: number }) {
  const t = useTheme();
  const { from, here } = useHandOver(steps);
  const p = useTween(here || from === null ? step - 1 : from);
  useLayoutEffect(() => {
    steps.now = p;
  });
  const { first, second, neck } = stepDots(p);
  return (
    <View pointerEvents="none" style={{ width: 42, height: 18 }}>
      <Svg width={42} height={18}>
        {p < 1 ? <SvgCircle cx={second.x} cy={second.y} r={6} fill="none" stroke={t.c.edge} strokeWidth={2} /> : null}
        {neck ? <Path d={neck} fill={t.c.acc} /> : null}
        <SvgCircle cx={first.x} cy={first.y} r={first.r} fill={t.c.acc} />
        {p > 0 ? <SvgCircle cx={second.x} cy={second.y} r={second.r} fill={t.c.acc} /> : null}
      </Svg>
    </View>
  );
}

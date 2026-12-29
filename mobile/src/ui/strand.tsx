import React, { useLayoutEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle as SvgCircle } from 'react-native-svg';
import { motion, ON_HUE } from '../theme/tokens';
import { IconMark, IconName } from './icon';
import { Bridge, useDrawId } from './bridge';
import { Blob, useBlobs, useTween } from './motion';
import { END, grip, restBlobs, strandRules } from './strandShape';

export type StrandRow = {
  key: string;
  color: string;
  /** Stands on its drop, which has to be big enough. */
  icon?: IconName;
  /** Fused with the row under it: they belong together. */
  joined?: boolean;
  children: React.ReactNode;
};

type Props = {
  rows: StrandRow[];
  r?: number;
  minHeight?: number;
  gap?: number;
  /** A new first row falls in from above, instead of budding off the one under it. */
  fromAbove?: boolean;
  /** Mounted because of something that just happened, so its first rows arrive too. Read once. */
  arriving?: boolean;
};

/**
 * A list down one side of which run its drops. Rows that belong together are
 * one drop. A new row's drop buds off its neighbour and a removed one is drawn
 * back in, and the words keep step with them. Heights are measured, so a title
 * that wraps keeps its dot.
 */
export function Strand({ rows, r = 10, minHeight = 46, gap = 14, fromAbove = false, arriving = false }: Props) {
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [late] = useState(arriving);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => setOpen(true), []);

  const waiting = late && !open;
  const rest = restBlobs(waiting ? [] : rows, heights, r, minHeight);
  const drawn = useRef<Blob[]>([]);
  const on = waiting ? 'waiting' : rows.map((row) => `${row.key} ${row.joined ? 1 : 0}`).join('\n');
  const shown = useBlobs(rest, on, strandRules(() => drawn.current, rest, r, fromAbove));
  // After the effect in useBlobs, so a new drop buds from where its neighbour was last seen.
  useLayoutEffect(() => {
    drawn.current = shown;
  }, [shown]);

  const yOf = (list: Blob[], key: string) => list.find((b) => b.key === key)?.y;
  const shift = (key: string) => (yOf(shown, key) ?? 0) - (yOf(rest, key) ?? 0);
  return (
    // What is under the list closes up, or makes room, together with it.
    <View style={{ marginBottom: shift(END) }}>
      <Drops shown={shown} r={r} icons={Object.fromEntries(rows.map((row) => [row.key, row.icon]))} />
      {rows.map((row) => (
        <Line
          key={row.key}
          fresh={open || late}
          shift={shown.some((b) => b.key === row.key) ? shift(row.key) : 0}
          minHeight={minHeight}
          indent={2 * r + gap}
          onHeight={(h) => setHeights((prev) => (prev[row.key] === h ? prev : { ...prev, [row.key]: h }))}
        >
          {row.children}
        </Line>
      ))}
    </View>
  );
}

function Drops({ shown, r, icons }: { shown: Blob[]; r: number; icons: Record<string, IconName | undefined> }) {
  const id = useDrawId();
  const dots = shown.filter((b) => b.key !== END);
  // One on its way in starts above the list, and one on its way out can be below it.
  const top = Math.min(0, ...dots.map((d) => d.y - d.r));
  const bottom = Math.max(...shown.map((b) => b.y + b.r));
  const placed = dots.map((d) => ({ ...d, x: r, y: d.y - top, hold: d.x }));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={2 * r} height={bottom - top}>
        {placed.slice(1).map((b, i) => {
          const a = placed[i];
          const ends = { from: a.color, to: b.color };
          return (
            <React.Fragment key={a.key}>
              {/* Two that are not fused still cling while they are close. At rest rows are too far apart for it. */}
              {a.hold < 1 ? <Bridge id={`${id}n${i}`} a={a} b={b} {...ends} /> : null}
              {a.hold > 0 ? <Bridge id={`${id}${i}`} a={grip(a, a.hold)} b={grip(b, a.hold)} {...ends} reach={Math.abs(b.y - a.y) + 16} /> : null}
            </React.Fragment>
          );
        })}
        {/* Smallest first: one leaving its neighbour comes out from under it. */}
        {placed
          .slice()
          .sort((a, b) => a.r - b.r)
          .map((d) => (
            <SvgCircle key={d.key} cx={d.x} cy={d.y} r={d.r} fill={d.color} />
          ))}
        {placed.map((d) => {
          const icon = icons[d.key];
          return icon ? <IconMark key={d.key} name={icon} color={ON_HUE} size={Math.max(0, d.r) * 1.25} x={d.x} y={d.y} /> : null;
        })}
      </Svg>
    </View>
  );
}

const lastHalf = (t: number) => Math.max(0, 2 * t - 1);

/** The words of a row. New ones show once their drop is nearly in place. */
function Line({ fresh, shift, minHeight, indent, onHeight, children }: { fresh: boolean; shift: number; minHeight: number; indent: number; onHeight: (h: number) => void; children: React.ReactNode }) {
  const [here, setHere] = useState(!fresh);
  useLayoutEffect(() => setHere(true), []);
  const opacity = useTween(here ? 1 : 0, motion.blob, lastHalf);
  const row = useRef<View>(null);
  // Before it is first seen, so its dot does not jump into place a frame later.
  useLayoutEffect(() => {
    const h = row.current?.getBoundingClientRect?.().height;
    if (h) onHeight(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View
      ref={row}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      style={{ minHeight, paddingLeft: indent, justifyContent: 'center', opacity, transform: shift ? [{ translateY: shift }] : undefined }}
    >
      {children}
    </View>
  );
}

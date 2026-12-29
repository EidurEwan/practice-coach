import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { Circle, dropPath } from './metaball';
import { easeInOut } from './motion';

/**
 * One drop, two homes: the round end of the bottom bar and the + of Add's
 * field. Opening Add carries it from the one to the other and leaving carries
 * it back. The bar and the field say where they are, what lies between is drawn
 * here, and while it is under way neither of them draws its own.
 */

const FLIGHT = 460;
const STRETCH = 22;

type Point = { x: number; y: number };
/** Everything here is measured from the window. `corner` is the bar's at rest, `end` its round end as it is drawn now. */
export type BarPlace = { corner: Point; end: Circle };
/** `waits` when the field's button is greyed out. */
export type FieldPlace = Circle & { waits: boolean };
/** `y` is the middle of its lower half, `plus` the size of its +, `near` how close it is to the field, up to 1. */
export type FlyingDrop = Circle & { stretch: number; plus: number; near: number };

/* ---------------------------------------------------------------- the shape */

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function travel(from: Circle, to: Circle, p: number): Circle {
  const e = easeInOut(p);
  const m = (a: number, b: number) => a + (b - a) * e;
  return { x: m(from.x, to.x), y: m(from.y, to.y), r: m(from.r, to.r) };
}

/** Long only in the open: round while the bar still holds it (see barNeck), and round again when it lands. */
export function flyingDrop(c: Circle, end: Circle, field: Circle): FlyingDrop {
  const left = apart(c, field);
  const stretch = STRETCH * smooth((apart(c, end) - 100) / 80) * smooth(left / 100);
  return { x: c.x, y: c.y + stretch / 2, r: c.r - stretch / 8, stretch, plus: 24 + 4 * clamp((c.r - 25) / 9), near: 1 - clamp(left / 120) };
}

/** One #rrggbb on its way to another. */
export function tint(from: string, to: string, k: number): string {
  const part = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(part(from, i) + (part(to, i) - part(from, i)) * k).toString(16).padStart(2, '0')).join('')}`;
}

/* --------------------------------------------------------------- the flight */

type Shown = { drop: FlyingDrop; corner: Point; waits: boolean };

let bar: (() => BarPlace | null) | null = null;
/** More than one while a page fades over another. The newest counts. */
const fields = new Map<object, () => FieldPlace | null>();
/** Where the last field was, for a page that is gone by the time its drop leaves. */
let kept: FieldPlace | null = null;

/** `now` is the drop before it is stretched. */
let run: { home: boolean; from: Circle; now: Circle; at: number; bar: BarPlace; field: FieldPlace } | null = null;
let shown: Shown | null = null;
let frame = 0;
const listeners = new Set<() => void>();

const field = () => [...fields.values()].pop()?.() ?? null;

function show(next: Shown | null) {
  shown = next;
  listeners.forEach((l) => l());
}

/** Over, wherever it was: the bar and the field draw their own again. */
export function land() {
  cancelAnimationFrame(frame);
  run = null;
  if (shown) show(null);
}

function step() {
  if (!run) return;
  const at = bar?.();
  if (at) run.bar = at;
  // Followed as it goes, so scrolling or turning the phone cannot make it miss.
  if (!run.home) run.field = field() ?? run.field;
  const p = (Date.now() - run.at) / FLIGHT;
  if (p >= 1 || (run.home ? !at : !fields.size)) return land();
  run.now = travel(run.from, run.home ? run.bar.end : run.field, p);
  show({ drop: flyingDrop(run.now, run.bar.end, run.field), corner: run.bar.corner, waits: run.field.waits });
  frame = requestAnimationFrame(step);
}

const onScreen = (c: Circle) => {
  const { width, height } = Dimensions.get('window');
  return c.x > 0 && c.x < width && c.y - c.r >= 0 && c.y + c.r <= height;
};

/** Sends the drop off from wherever it is now. Without a place at either end it simply stays part of the bar. */
export function fly(to: 'field' | 'bar') {
  const home = to === 'bar';
  const place = field() ?? (home ? kept : null);
  // An earlier visit's place says nothing about this one.
  kept = null;
  const at = bar?.();
  // Already in the air it still has to come home, even from a field that has scrolled away.
  if (!at || !place || !(onScreen(place) || (home && run))) return land();
  cancelAnimationFrame(frame);
  const from = run?.now ?? (home ? place : at.end);
  run = { home, from, now: from, at: Date.now(), bar: at, field: place };
  step();
}

export function placeBar(place: (() => BarPlace | null) | null) {
  bar = place;
}

export function placeField(id: object, place: () => FieldPlace | null) {
  // Another field under a drop on its way: it turns towards that one from where it is.
  if (!fields.has(id) && run && !run.home) run = { ...run, from: run.now, at: Date.now() };
  fields.set(id, place);
}

export function dropField(id: object) {
  kept = fields.get(id)?.() ?? kept;
  fields.delete(id);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const read = () => shown;
const flying = () => shown !== null;

export const useFlight = () => useSyncExternalStore(subscribe, read, read);
/** Whether it is under way, for what only has to know that. */
export const useFlying = () => useSyncExternalStore(subscribe, flying, flying);

/* -------------------------------------------------------------- the picture */

/** Half the drawing's width: room for the drop at its largest. */
const ROOM = 44;

/** The drop that travels between the bar's Add end and the + in the Add field. Drawn over every page. */
export function PlusFlight() {
  const t = useTheme();
  const box = useRef<View>(null);
  const [origin, setOrigin] = useState<Point>({ x: 0, y: 0 });
  const flight = useFlight();
  const measure = () => {
    const b = box.current?.getBoundingClientRect?.();
    if (b) setOrigin((o) => (o.x === b.x && o.y === b.y ? o : { x: b.x, y: b.y }));
  };
  useLayoutEffect(measure, []);

  return (
    <View ref={box} onLayout={measure} pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
      {flight ? <Drop {...flight.drop} x={flight.drop.x - origin.x} y={flight.drop.y - origin.y} fill={tint(t.c.bar, flight.waits ? t.c.edge : t.c.acc, flight.drop.near)} /> : null}
    </View>
  );
}

function Drop({ x, y, r, stretch, plus, near, fill }: FlyingDrop & { fill: string }) {
  const t = useTheme();
  // The drawing moves in whole pixels and the drop makes up the rest inside it, or the two would tremble.
  const left = Math.floor(x) - ROOM;
  const top = Math.floor(y) - ROOM - STRETCH;
  const c = { x: x - left, y: y - top, r };
  const arm = (7 * plus) / 24;
  const mid = c.y - stretch / 2;
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, transform: [{ translateX: left }, { translateY: top }] }}>
      <Svg width={2 * ROOM} height={2 * ROOM + STRETCH}>
        <Path d={dropPath(c, stretch)} fill={fill} />
        <Path
          d={`M${c.x.toFixed(2)} ${(mid - arm).toFixed(2)}v${(2 * arm).toFixed(2)}M${(c.x - arm).toFixed(2)} ${mid.toFixed(2)}h${(2 * arm).toFixed(2)}`}
          stroke={tint(t.c.barFg, t.c.accFg, near)}
          strokeWidth={plus / 12}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

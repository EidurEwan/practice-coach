import React, { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle as SvgCircle } from 'react-native-svg';
import { addDays, Day, daysBetween, formatLong, parseDay, toDay } from '../engine/dates';
import { DaysOff } from '../engine/types';
import { useTheme } from '../theme/theme';
import { radius } from '../theme/tokens';
import { Bridge } from './bridge';
import { splitCircle } from './controlShape';
import { Back, Forward } from './icons';
import { Circle } from './metaball';
import { useBlobs } from './motion';
import { Press, Row, Txt, useTravel } from './primitives';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

type Props = { value: Day | null; onChange: (d: Day) => void; min?: Day; max?: Day; marked?: DaysOff[] };

/**
 * A month grid, the same on every platform. The system date picker is native
 * on iOS and Android and absent from the web build, and a target date is too
 * central to the schedule to be settable on only some of them.
 *
 * With `marked` it picks days off: those are drawn as soft pills, and `value`
 * is the first day of the one being picked.
 */
export function DayPicker({ value, onChange, min, max, marked }: Props) {
  const t = useTheme();
  const start = parseDay(value ?? min ?? toDay(new Date()));
  const [cursor, setCursor] = useState({ y: start.getFullYear(), m: start.getMonth() });

  const first = toDay(new Date(cursor.y, cursor.m, 1, 12));
  const lead = (parseDay(first).getDay() + 6) % 7;
  const length = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells: (Day | null)[] = [...Array(lead).fill(null), ...Array.from({ length }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);

  const step = (n: number) => setCursor(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));

  return (
    <View>
      <Row style={{ justifyContent: 'space-between' }}>
        <Press onPress={() => step(-1)} accessibilityLabel="Previous month" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Back color={t.c.mut} />
        </Press>
        <Txt v="rowTitle">{`${MONTHS[cursor.m]} ${cursor.y}`}</Txt>
        <Press onPress={() => step(1)} accessibilityLabel="Next month" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Forward color={t.c.mut} />
        </Press>
      </Row>
      <View style={{ flexDirection: 'row', marginTop: 6 }}>
        {HEAD.map((h, i) => (
          <Txt key={i} v="badge" c={t.c.fnt} style={{ flex: 1, textAlign: 'center' }}>
            {h}
          </Txt>
        ))}
      </View>
      {/* A new month starts afresh: turning the page is not choosing a day. */}
      <Weeks key={first} cells={cells} value={value} onChange={onChange} min={min} max={max} marked={marked} />
    </View>
  );
}

const DAY_H = 44;
const ROW_GAP = 4;
const MARK = 40;

/** The days, and the mark on the chosen one, which travels when another is chosen. */
function Weeks({ cells, value, onChange, min, max, marked }: Props & { cells: (Day | null)[] }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const chosen = value ? cells.indexOf(value) : -1;
  const { front, back, moving } = useTravel(chosen < 0 ? null : { x: chosen % 7, y: Math.floor(chosen / 7), r: 1 }, value ?? '');
  const middle = (col: number, row: number) => ({ x: ((col + 0.5) * width) / 7, y: ROW_GAP + row * (DAY_H + ROW_GAP) + DAY_H / 2 });
  const drawn = (c: Circle): Circle => ({ ...middle(c.x, c.y), r: (c.r * MARK) / 2 });
  const ends = moving && width && front && back ? splitCircle(drawn(front), drawn(back)) : null;
  // A number changes colour once the mark is behind most of it.
  const under = (i: number) => {
    const m = middle(i % 7, Math.floor(i / 7));
    return !!ends?.some((c) => c.r - Math.hypot(c.x - m.x, c.y - m.y) > 7);
  };

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {marked ? <OffPills cells={cells} marked={marked} first={value} /> : null}
      {ends ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={width} height={(cells.length / 7) * (DAY_H + ROW_GAP)}>
            <Bridge id="" a={ends[0]} b={ends[1]} from={t.c.acc} to={t.c.acc} />
            {ends.map((c, i) => (
              <SvgCircle key={i} cx={c.x} cy={c.y} r={c.r} fill={t.c.acc} />
            ))}
          </Svg>
        </View>
      ) : null}
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row', marginTop: ROW_GAP }}>
          {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={{ flex: 1, height: DAY_H }} />;
            const on = d === value;
            return (
              <DayCell
                key={d}
                day={d}
                on={on}
                filled={on && !ends}
                lit={ends ? under(w * 7 + i) : on}
                disabled={(!!min && d < min) || (!!max && d > max)}
                label={marked ? `${formatLong(d)}${on ? ', first day chosen' : ''}${marked.some((o) => o.from <= d && d <= o.to) ? ', day off' : ''}` : d}
                onChange={onChange}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

type Piece = { left: number; width: number; startCorner: number; endCorner: number };

/**
 * The part of a pill from `from` to `to` that lies in one week. Places are
 * counted in days from the start of the week, and `lo` to `hi` are the ones in
 * this month. Where the pill goes on elsewhere, it is cut off straight.
 */
export function pillPiece(from: number, to: number, lo: number, hi: number, cell: number, height: number): Piece | null {
  if (to <= lo - 1 || from >= hi + 1) return null;
  const start = (from + 0.5) * cell - height / 2;
  const end = (to + 0.5) * cell + height / 2;
  const left = from < lo ? Math.max(start, lo * cell) : start;
  const right = to > hi ? Math.min(end, (hi + 1) * cell) : end;
  if (right <= left) return null;
  return {
    left,
    width: right - left,
    startCorner: Math.max(0, height / 2 - (left - start)),
    endCorner: Math.max(0, height / 2 - (end - right)),
  };
}

type Named = DaysOff & { key: string };

/** A break that grew is still the same one, so it keeps its name. */
function nameOff(prev: Named[], next: DaysOff[]): Named[] {
  const used = new Set<string>();
  return next.map((o) => {
    let key = prev.find((p) => p.from <= o.to && o.from <= p.to && !used.has(p.key))?.key ?? o.from;
    while (used.has(key)) key += '+';
    used.add(key);
    return { ...o, key };
  });
}

/** Days off, one pill for each break. A new one runs out from the first day tapped to the last. */
function OffPills({ cells, marked, first }: { cells: (Day | null)[]; marked: DaysOff[]; first: Day | null }) {
  const t = useTheme();
  const box = useRef<View>(null);
  const [width, setWidth] = useState(0);
  // Measured before it is first seen, or a new month would show without its pills for a frame.
  useLayoutEffect(() => setWidth(box.current?.getBoundingClientRect?.().width ?? 0), []);

  const lead = cells.findIndex(Boolean);
  const place = (d: Day) => lead + daysBetween(cells[lead]!, d);
  const last = cells.reduce((n, d, i) => (d ? i : n), 0);

  const on = marked.map((o) => `${o.from} ${o.to}`).join();
  const before = useRef<Named[]>([]);
  // `on` stands for `marked`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const named = useMemo(() => nameOff(before.current, marked), [on]);
  const tapped = useRef<Day | null>(null);
  // `x` and `y` are the first and last day, counted along the month, and `r` how full the pill is.
  const pills = useBlobs(
    named.map((o) => ({ key: o.key, color: '', x: place(o.from), y: place(o.to), r: 1 })),
    on,
    {
      enter: (b) => {
        if (!tapped.current) return {};
        const at = Math.min(b.y, Math.max(b.x, place(tapped.current)));
        return { x: at, y: at, r: 1 };
      },
      // One that was joined to another waits to be covered by it.
      leave: (b) => (marked.some((o) => place(o.from) <= b.x && b.y <= place(o.to)) ? { r: 1 } : {}),
    },
  );
  // After the pills have read them: by then the tap that ends a break has cleared `first`.
  useLayoutEffect(() => {
    before.current = named;
    if (first) tapped.current = first;
  });

  return (
    <View ref={box} pointerEvents="none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={StyleSheet.absoluteFill}>
      {width
        ? pills.flatMap((p) =>
            Array.from({ length: cells.length / 7 }, (_, w) => {
              const h = MARK * p.r;
              const piece = pillPiece(p.x - w * 7, p.y - w * 7, Math.max(0, lead - w * 7), Math.min(6, last - w * 7), width / 7, h);
              if (!piece) return null;
              return (
                <View
                  key={`${p.key} ${w}`}
                  style={{
                    position: 'absolute',
                    left: piece.left,
                    width: piece.width,
                    top: ROW_GAP + w * (DAY_H + ROW_GAP) + (DAY_H - h) / 2,
                    height: h,
                    borderTopLeftRadius: piece.startCorner,
                    borderBottomLeftRadius: piece.startCorner,
                    borderTopRightRadius: piece.endCorner,
                    borderBottomRightRadius: piece.endCorner,
                    backgroundColor: t.c.sunk,
                  }}
                />
              );
            }),
          )
        : null}
    </View>
  );
}

/** `on` is the chosen day; `filled` and `lit` are how it looks, which follow the mark. */
const DayCell = memo(function DayCell({ day, on, filled, lit, disabled, label, onChange }: { day: Day; on: boolean; filled: boolean; lit: boolean; disabled: boolean; label: string; onChange: (d: Day) => void }) {
  const t = useTheme();
  return (
    <Pressable
      disabled={disabled}
      onPress={() => onChange(day)}
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled }}
      accessibilityLabel={label}
      style={{ flex: 1, height: DAY_H, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={{
          width: MARK,
          height: MARK,
          borderRadius: radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: filled ? t.c.acc : 'transparent',
        }}
      >
        <Txt c={lit ? t.c.accFg : disabled ? t.c.edge : t.c.tx} style={{ fontSize: 15, fontWeight: lit ? '600' : '400' }}>
          {parseDay(day).getDate()}
        </Txt>
      </View>
    </Pressable>
  );
});

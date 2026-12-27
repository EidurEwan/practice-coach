import React, { useLayoutEffect, useState } from 'react';
import { View } from 'react-native';
import { addOff, comingOff, offLabel, removeOff } from '../engine/daysOff';
import { Day } from '../engine/dates';
import { DaysOff } from '../engine/types';
import { useTheme } from '../theme/theme';
import { TOUCH } from '../theme/tokens';
import { RemoveButton } from './adding';
import { DayPicker } from './DayPicker';
import { Row, TextButton, Txt } from './primitives';
import { Unfold } from './swap';

/** The breaks to come, and a month to pick another in: one tap for its first day, one for its last. */
export function DaysOffPicker({ value, day, onChange }: { value: DaysOff[]; day: Day; onChange: (list: DaysOff[]) => void }) {
  const t = useTheme();
  const [first, setFirst] = useState<Day | null>(null);
  const coming = comingOff(value, day);

  // A row stays in the list after its break is gone, so it can fold away. Its first day names it.
  const [rows, setRows] = useState(() => coming.map((o) => ({ from: o.from, fresh: false })));
  const added = coming.filter((o) => !rows.some((r) => r.from === o.from));
  if (added.length) setRows([...rows, ...added.map((o) => ({ from: o.from, fresh: true }))].sort((a, b) => (a.from < b.from ? -1 : 1)));

  const pick = (d: Day) => {
    if (!first) return setFirst(d);
    onChange(addOff(value, { from: first, to: d }, day));
    setFirst(null);
  };

  return (
    <View>
      {rows.map((r) => {
        const off = coming.find((o) => o.from === r.from);
        return (
          <OffRow key={r.from} fresh={r.fresh}>
            {off ? (
              <Row gap={12} style={{ minHeight: TOUCH }}>
                <Txt v="rowTitle" style={{ flex: 1 }}>
                  {offLabel(off)}
                </Txt>
                <RemoveButton label={`Remove ${offLabel(off)}`} onPress={() => onChange(removeOff(value, off, day))} />
              </Row>
            ) : null}
          </OffRow>
        );
      })}
      {/* Always room for two lines, so the days stay put under the finger. */}
      <Txt v="small" c={t.c.mut} accessibilityLiveRegion="polite" style={{ minHeight: 40, marginTop: 4 }}>
        {first ? 'Tap the last day, or the same day again for just one.' : 'Tap the first day.'}
      </Txt>
      <DayPicker value={first} min={day} marked={value} onChange={pick} />
      <Unfold>{first ? <TextButton label="Start over" onPress={() => setFirst(null)} /> : null}</Unfold>
    </View>
  );
}

/** A new row makes its own room. Those there from the start are simply there. */
function OffRow({ fresh, children }: { fresh: boolean; children: React.ReactNode }) {
  const [here, setHere] = useState(!fresh);
  useLayoutEffect(() => setHere(true), []);
  return <Unfold>{here ? children : null}</Unfold>;
}

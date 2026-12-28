import React from 'react';
import { shiftTime } from '../notify/calendar';
import { timeLabel } from '../notify/reminders';
import { useTheme } from '../theme/theme';
import { TOUCH } from '../theme/tokens';
import { Back, Forward } from './icons';
import { Press, Row, Txt } from './primitives';

/** A time of day, half an hour at a time. */
export function StudyTime({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const t = useTheme();
  const side = { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <Row style={{ justifyContent: 'space-between', borderRadius: 26, borderWidth: 1, borderColor: t.c.edge, minHeight: 52, paddingHorizontal: 6 }}>
      <Press onPress={() => onChange(shiftTime(value, -1))} accessibilityLabel="Half an hour earlier" style={side}>
        <Back size={22} color={t.c.tx} />
      </Press>
      <Txt v="heading" accessibilityLiveRegion="polite">
        {timeLabel(value)}
      </Txt>
      <Press onPress={() => onChange(shiftTime(value, 1))} accessibilityLabel="Half an hour later" style={side}>
        <Forward size={22} color={t.c.tx} />
      </Press>
    </Row>
  );
}

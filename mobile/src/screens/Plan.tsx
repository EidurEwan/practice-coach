import React, { useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { addDays, daysBetween, formatLong, formatShort } from '../engine/dates';
import { comingDays, PlanDay } from '../engine/session';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { Panel } from '../ui/bento';
import { Strand } from '../ui/drops';
import { PrimaryButton, Row, TextButton, Txt } from '../ui/primitives';
import { Screen, TitleBar } from '../ui/shell';

/** Rows a day shows before it counts the rest, so one heavy day cannot bury the week. */
const ROWS = 8;

/** One list of the coming days. Nothing to filter and nothing to decide. */
export function PlanScreen() {
  const t = useTheme();
  const nav = useNav();
  const { doc, day, plan } = useStore();
  const { days, later } = useMemo(() => comingDays(doc, plan), [doc, plan]);
  // A day that turns up while the page is open got there by "Move", so its drops arrive.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(true), []);
  // A break is a row too, but it is not something planned.
  const planned = later > 0 || days.some((d) => d.lines.length);
  const hasSubject = doc.skills.some((s) => !s.archived_at);

  return (
    <Screen>
      <TitleBar title="Plan" subtitle={days.length ? 'The next two weeks.' : undefined} />
      {days.length ? (
        // One day under the other at any width: a plan is read in the order it happens.
        <View style={{ gap: 12, marginTop: 22 }}>
          {days.map((d) => (
            <Panel key={d.day}>
              <DayRow d={d} today={day} arriving={open} />
            </Panel>
          ))}
        </View>
      ) : null}
      {days.length && planned ? null : (
        <>
          <Txt c={t.c.mut} style={{ marginTop: days.length ? 26 : 6 }}>
            {later ? 'Nothing in the next two weeks.' : 'Nothing planned yet. Add what you have covered, and each topic gets a day here.'}
          </Txt>
          {later ? null : (
            <PrimaryButton label={hasSubject ? 'Add topics' : 'Add a subject'} onPress={() => nav.go(hasSubject ? { name: 'add' } : { name: 'subjects' })} style={{ marginTop: 20 }} />
          )}
        </>
      )}
      {later ? (
        <Txt v="secondary" c={t.c.mut} style={{ marginTop: 16 }}>
          {`${later} more ${later === 1 ? 'topic comes' : 'topics come'} back after that.`}
        </Txt>
      ) : null}
    </Screen>
  );
}

function DayRow({ d, today, arriving }: { d: PlanDay; today: string; arriving: boolean }) {
  const t = useTheme();
  const away = daysBetween(today, d.day);
  // Today is what counts. The days after it are there to be glanced at.
  const now = away === 0;
  // On a narrow phone there is no room beside the topics, so the day stands over them.
  const over = useWindowDimensions().width < 350;
  const [weekday] = formatLong(d.day).split(' ');
  const date = formatShort(d.day).split(' ').slice(1).join(' ');
  const shown = d.lines.length > ROWS ? d.lines.slice(0, ROWS - 1) : d.lines;
  const more = d.lines.length - shown.length;
  const normal = useStore().situation.kind === 'normal';
  return (
    <View style={over ? { gap: 12 } : { flexDirection: 'row' }}>
      <View style={over ? null : { width: 104, paddingTop: now ? 3 : 5 }}>
        <Txt v={now || over ? 'section' : 'rowTitle'}>{now ? 'Today' : away === 1 ? 'Tomorrow' : weekday}</Txt>
        <Txt v="small" c={t.c.mut}>
          {date}
        </Txt>
      </View>
      <View style={over ? null : { flex: 1, minWidth: 0 }}>
        {d.off ? (
          <Txt c={t.c.mut} style={{ marginLeft: 36, paddingVertical: 5 }}>
            {d.off === d.day ? 'Day off' : `Days off, back ${formatShort(addDays(d.off, 1))}`}
          </Txt>
        ) : null}
        {/* A day is one drop, however many things are in it. */}
        {shown.length ? (
          <Strand
            r={11}
            minHeight={34}
            arriving={arriving}
            rows={shown.map((l) => ({
              key: l.key,
              color: t.hue(l.skill.hue_index),
              joined: true,
              children: (
                <Txt v={now ? 'rowTitle' : 'body'} accessibilityLabel={`${l.title}, ${l.skill.name}`} style={{ paddingVertical: 5 }}>
                  {l.title}
                </Txt>
              ),
            }))}
          />
        ) : null}
        {more ? (
          <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4, marginLeft: 36 }}>
            {`and ${more} more`}
          </Txt>
        ) : null}
        {now && normal ? <OverLimit /> : null}
      </View>
    </View>
  );
}

/** More due than the day holds: one tap moves what can wait, or says that nothing needs doing. */
function OverLimit() {
  const t = useTheme();
  const { plan, redistributeToday } = useStore();
  const waiting = plan.backlog.length;
  const n = plan.movable.length;
  if (!waiting) return null;
  return n ? (
    <Row style={{ marginLeft: 36, justifyContent: 'space-between' }}>
      <Txt v="secondary" c={t.c.mut} style={{ flex: 1 }}>
        {`${waiting} over your ${plan.capacity} a day`}
      </Txt>
      <TextButton label={n === 1 ? 'Move one' : `Move ${n}`} color={t.c.tx} onPress={redistributeToday} />
    </Row>
  ) : (
    <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4, marginLeft: 36 }}>
      {`${waiting} ${waiting === 1 ? 'waits' : 'wait'} for the next free day. Nothing to do.`}
    </Txt>
  );
}

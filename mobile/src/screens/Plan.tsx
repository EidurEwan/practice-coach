import React, { useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { addDays, daysBetween, formatLong, formatShort, formatWithYear, weekStart } from '../engine/dates';
import { offLabel } from '../engine/daysOff';
import { comingDays, PLAN_DAYS, PlanDay, PlanLine } from '../engine/session';
import { busiest, WeeksAhead, weeksAhead } from '../engine/weeks';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';
import { Panel } from '../ui/bento';
import { DaysOffPicker } from '../ui/DaysOff';
import { Strand } from '../ui/drops';
import { Icon, IconName } from '../ui/icon';
import { LineItem, PillButton, PrimaryButton, Row, TextButton, Txt } from '../ui/primitives';
import { Screen, Sheet, TitleBar, useWide } from '../ui/shell';
import { iconOf } from '../ui/subjectIcon';
import { WeekDrops } from '../ui/weekDrops';

/** Rows a day shows before it counts the rest, so one heavy day cannot bury the week. */
const ROWS = 8;

/** One list of the coming days. Nothing to filter and nothing to decide. */
export function PlanScreen() {
  const t = useTheme();
  const tight = useWindowDimensions().width < NARROW;
  const nav = useNav();
  const { doc, day, plan, updateSettings } = useStore();
  const { days, later } = useMemo(() => comingDays(doc, plan), [doc, plan]);
  const ahead = useMemo(() => weeksAhead(doc, day), [doc, day]);
  // Until then the exams are all in the days above.
  const beyond = !!ahead && daysBetween(day, ahead.exams[ahead.exams.length - 1].day) >= PLAN_DAYS;
  const [picking, setPicking] = useState(false);
  // A day that turns up while the page is open got there by "Move", so its drops arrive.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(true), []);
  // A break is a row too, but it is not something planned.
  const planned = later > 0 || days.some((d) => d.lines.length);
  const hasSubject = doc.skills.some((s) => !s.archived_at);

  return (
    <Screen>
      <TitleBar title="Plan" right={hasSubject ? <PillButton icon="moon" label="Days off" onPress={() => setPicking(true)} /> : null} />
      {days.length ? (
        // One day under the other at any width: a plan is read in the order it happens.
        <View style={{ gap: 8, marginTop: 14 }}>
          {days.map((d) => (
            <Panel key={d.day} style={{ paddingLeft: tight ? 8 : 12, paddingRight: tight ? 12 : 18, paddingVertical: 10 }}>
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
      {ahead && beyond ? <Weeks ahead={ahead} today={day} /> : null}

      <Sheet open={picking} onClose={() => setPicking(false)}>
        <Txt v="sheetTitle">Days off</Txt>
        <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4, marginBottom: 8 }}>
          Nothing is planned on them. What was moves to the days around.
        </Txt>
        <DaysOffPicker value={doc.settings.days_off} day={day} onChange={(days_off) => updateSettings({ days_off })} />
        <PrimaryButton label="Done" onPress={() => setPicking(false)} style={{ marginTop: 16 }} />
      </Sheet>
    </Screen>
  );
}

/** What lies past the two weeks: how full each week is, and the exams and days off it leads to. */
function Weeks({ ahead, today }: { ahead: WeeksAhead; today: string }) {
  const t = useTheme();
  const { weeks, exams, breaks } = ahead;
  const window = useWindowDimensions().width - (useWide() ? space.side : 0);
  const width = Math.min(window, space.column) - 2 * space.gutter;
  const top = busiest(weeks);
  const about = top ? `about ${top.count} ${top.count === 1 ? 'topic' : 'topics'}` : '';
  const busy = !top ? '' : top.from === weekStart(today) ? `This week is the busiest, with ${about}.` : `The busiest is the week of ${formatShort(top.from).split(' ').slice(1).join(' ')}, with ${about}.`;
  const listed = addDays(today, PLAN_DAYS);
  const rows = [
    ...exams.filter((e) => e.day >= listed).map((e) => ({ key: `${e.skill.id} exam`, on: e.day, icon: iconOf(e.skill), color: t.hue(e.skill.hue_index), title: `${e.skill.name} exam`, note: daysBetween(today, e.day) < 300 ? formatShort(e.day) : formatWithYear(e.day) })),
    ...breaks.filter((b) => b.from >= listed).map((b) => ({ key: b.from, on: b.from, icon: 'moon' as const, color: t.c.edge, title: b.from === b.to ? 'Day off' : 'Days off', note: offLabel(b) })),
  ].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  return (
    <>
      <Txt v="section" style={{ marginTop: 32, marginBottom: 12 }}>
        Up to your last exam
      </Txt>
      <Panel width={width}>
        <WeekDrops weeks={weeks} label={`The next ${weeks.length} weeks. ${busy}`} />
        {busy ? (
          <Txt v="secondary" c={t.c.mut} style={{ marginTop: 6, marginBottom: 8 }}>
            {`${busy} This is an estimate.`}
          </Txt>
        ) : null}
        {rows.map((r) => (
          <LineItem key={r.key} icon={r.icon} color={r.color} title={r.title} note={r.note} />
        ))}
      </Panel>
    </>
  );
}

/** What a line is, when it is not a topic that comes back. Its full title says it in words. */
const KIND: Record<NonNullable<PlanLine['kind']>, IconName> = { homework: 'homework', due: 'flag', mistake: 'mistake', exam: 'cap' };
/** How big a subject's drop is, and where the words beside it start. */
const DROP = 16;
/** Under this width a long word and its icon need the space around them. */
const NARROW = 360;
const TEXT_AT = 2 * DROP + 12;

function DayRow({ d, today, arriving }: { d: PlanDay; today: string; arriving: boolean }) {
  const t = useTheme();
  // Today is what counts. The days after it are there to be glanced at.
  const now = d.day === today;
  const [weekday, date] = formatShort(d.day).split(' ');
  const shown = d.lines.length > ROWS ? d.lines.slice(0, ROWS - 1) : d.lines;
  const more = d.lines.length - shown.length;
  const tight = useWindowDimensions().width < NARROW;
  const normal = useStore().situation.kind === 'normal';
  return (
    <View style={{ flexDirection: 'row', gap: tight ? 6 : 14 }}>
      <View
        accessible
        accessibilityLabel={now ? `Today, ${formatLong(d.day)}` : formatLong(d.day)}
        style={{ width: 44, height: now ? 52 : 40, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: now ? t.c.acc : 'transparent' }}
      >
        <Txt v="section" c={now ? t.c.accFg : t.c.tx} maxFontSizeMultiplier={1.15} style={{ lineHeight: 22 }}>
          {date}
        </Txt>
        <Txt v="tab" c={now ? t.c.accFg : t.c.mut} maxFontSizeMultiplier={1.15} style={{ lineHeight: 15 }}>
          {weekday}
        </Txt>
      </View>
      <View style={{ flex: 1, minWidth: 0, minHeight: now ? 52 : 40, justifyContent: 'center' }}>
        {d.off ? (
          <Row gap={12} style={{ minHeight: 40 }}>
            <View style={{ width: 2 * DROP, alignItems: 'center' }}>
              <Icon name="moon" size={24} color={t.c.mut} />
            </View>
            <Txt c={t.c.mut} style={{ flex: 1 }}>
              {d.off === d.day ? 'Day off' : `Days off, back ${formatShort(addDays(d.off, 1))}`}
            </Txt>
          </Row>
        ) : null}
        {/* A day is one drop, however many things are in it. */}
        {shown.length ? (
          <Strand
            r={DROP}
            gap={TEXT_AT - 2 * DROP}
            minHeight={40}
            arriving={arriving}
            rows={shown.map((l) => ({
              key: l.key,
              color: t.hue(l.skill.hue_index),
              icon: iconOf(l.skill),
              joined: true,
              children: (
                <Row gap={10}>
                  <Txt v={now || l.exam ? 'rowTitle' : 'body'} accessibilityLabel={l.exam ? l.title : `${l.title}, ${l.skill.name}`} style={{ flex: 1, paddingVertical: 5 }}>
                    {l.short ?? l.title}
                  </Txt>
                  {l.kind ? <Icon name={KIND[l.kind]} size={22} color={t.c.mut} /> : null}
                </Row>
              ),
            }))}
          />
        ) : null}
        {more ? (
          <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4, marginLeft: TEXT_AT }}>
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
  // What a light day leaves is listed under the next one.
  const waiting = plan.light ? 0 : plan.backlog.length;
  const n = plan.movable.length;
  if (!waiting) return null;
  return n ? (
    <Row style={{ marginLeft: TEXT_AT, justifyContent: 'space-between' }}>
      <Txt v="secondary" c={t.c.mut} style={{ flex: 1 }}>
        {`${waiting} over your ${plan.capacity} a day`}
      </Txt>
      <TextButton label={n === 1 ? 'Move one' : `Move ${n}`} color={t.c.tx} onPress={redistributeToday} />
    </Row>
  ) : (
    <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4, marginLeft: TEXT_AT }}>
      {`${waiting} ${waiting === 1 ? 'waits' : 'wait'} for the next free day. Nothing to do.`}
    </Txt>
  );
}

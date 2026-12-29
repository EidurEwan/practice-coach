import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { formatShort, formatWithYear } from '../engine/dates';
import { comingOff } from '../engine/daysOff';
import { ThemeChoice } from '../engine/types';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useAuth } from '../sync/auth';
import { DEFAULT_REMINDERS, ReminderPrefs, timeLabel } from '../notify/reminders';
import { ACCOUNTS_ENABLED } from '../sync/availability';
import { ask, tell } from '../ui/dialog';
import { DEFAULT_STUDY_TIME, HAS_CALENDAR, openEvent } from '../notify/calendar';
import { applyReminders, ensurePermission, loadPrefs, savePrefs } from '../notify/schedule';
import { useTheme } from '../theme/theme';
import { DEVICE, ON_DEVICE } from '../ui/copy';
import { DayPicker } from '../ui/DayPicker';
import { DaysOffPicker } from '../ui/DaysOff';
import { DEV_TOOLS } from '../ui/dev';
import { Icon, IconName } from '../ui/icon';
import { Chevron } from '../ui/icons';
import { Field, IconButton, Press, PrimaryButton, Row, Segmented, TextButton, Toggle, Txt } from '../ui/primitives';
import { Screen, Sheet } from '../ui/shell';
import { Bento, useGridPage } from '../ui/bento';
import { StudyTime } from '../ui/StudyTime';
import { Unfold } from '../ui/swap';

/** What belongs together, on one surface. `title` is only for whoever cannot see that. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View accessibilityLabel={title} style={{ marginVertical: -8 }}>
      {children}
    </View>
  );
}

/** Which row is open. One at a time. */
const Opened = createContext<{ open: string | null; toggle: (title: string) => void }>({ open: null, toggle: () => undefined });

/**
 * One setting: its icon, its name, and how it is set. A tap on the row opens it,
 * and there it says what it is for and has what changes it.
 */
function Setting({ icon, title, about, value, quiet, control, children }: {
  icon: IconName;
  title: string;
  about: string;
  /** How it is set now, beside the arrow that opens it. */
  value?: string;
  /** Nothing to set, only something to open. */
  quiet?: boolean;
  /** Set right on the row. */
  control?: React.ReactNode;
  /** What changes it, once it is open. */
  children?: React.ReactNode;
}) {
  const t = useTheme();
  const { open, toggle } = useContext(Opened);
  const on = open === title;
  return (
    <View>
      <Row gap={12} style={{ minHeight: 58 }}>
        <Press
          scale={1}
          hitSlop={0}
          onPress={() => toggle(title)}
          accessibilityLabel={value === undefined ? `About ${title}` : quiet ? title : `${title}: ${value || 'Not set'}`}
          accessibilityState={{ expanded: on }}
          style={{ flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 14 }}
        >
          <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.bg }}>
            <Icon name={icon} size={22} color={t.c.tx} />
          </View>
          <Txt v="rowTitle" style={{ flex: 1 }}>
            {title}
          </Txt>
          {value === undefined ? null : (
            <>
              <Txt v="secondary" c={t.c.mut}>
                {value}
              </Txt>
              <Chevron open={on} color={t.c.mut} />
            </>
          )}
        </Press>
        {control}
      </Row>
      <Unfold style={{ paddingBottom: 14 }}>
        {on ? (
          <>
            <Txt v="secondary" c={t.c.mut} style={{ marginBottom: children ? 12 : 0 }}>
              {about}
            </Txt>
            {children}
          </>
        ) : null}
      </Unfold>
    </View>
  );
}

/** On the web a daily event in the calendar does what a reminder does on a phone. */
function StudyTimeSetting({ saved, onAdded }: { saved: ReminderPrefs; onAdded: (p: ReminderPrefs) => void }) {
  const t = useTheme();
  const [time, setTime] = useState(saved.enabled ? saved.time : DEFAULT_STUDY_TIME);
  const add = () => {
    openEvent(time);
    const next = { enabled: true, time };
    void savePrefs(next);
    onAdded(next);
  };
  return (
    <Setting icon="clock" title="Study time" about="A daily event in your calendar, also on days off." value={saved.enabled ? timeLabel(saved.time) : ''}>
      <StudyTime value={time} onChange={setTime} />
      <PrimaryButton label="Add to calendar" onPress={add} style={{ marginTop: 12 }} />
      {saved.enabled ? (
        <Txt v="small" c={t.c.mut} style={{ marginTop: 8 }}>
          To change the time, delete the old event in your calendar and add the new one.
        </Txt>
      ) : null}
    </Setting>
  );
}

export function SettingsScreen() {
  const t = useTheme();
  const grid = useGridPage();
  const nav = useNav();
  const store = useStore();
  const auth = useAuth();
  const { settings } = store.doc;
  const off = comingOff(settings.days_off, store.day);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const opened = useMemo(() => ({ open, toggle: (title: string) => setOpen((o) => (o === title ? null : title)) }), [open]);
  const [reminders, setReminders] = useState(DEFAULT_REMINDERS);
  const [loaded, setLoaded] = useState(false);
  const [reminderNote, setReminderNote] = useState<string | null>(null);

  useEffect(() => {
    loadPrefs().then((prefs) => {
      setReminders(prefs);
      setLoaded(true);
    });
  }, []);

  /**
   * Rescheduling here as well as on the store's own changes is deliberate:
   * turning them on should take effect now, not at the next rating.
   */
  const applyPrefs = async (next: ReminderPrefs) => {
    setReminders(next);
    await savePrefs(next);
    const count = await applyReminders(store.doc, next, store.day);
    setReminderNote(
      !next.enabled
        ? null
        : count === 0
          ? 'Nothing is due in the next week, so nothing is scheduled yet.'
          : count === 1
            ? 'One reminder scheduled for the week ahead.'
            : `${count} reminders scheduled for the week ahead.`,
    );
  };

  const toggleReminders = async (enabled: boolean) => {
    if (!enabled) return applyPrefs({ ...reminders, enabled: false });

    // Ask only at the moment it has a reason, rather than on first launch.
    const granted = await ensurePermission();
    if (!granted) {
      setReminders({ ...reminders, enabled: false });
      setReminderNote('Notifications are turned off for Interval in your system settings.');
      return;
    }
    await applyPrefs({ ...reminders, enabled: true });
  };

  const setReminderTime = (time: string) => void applyPrefs({ ...reminders, time });

  const syncedAt = auth.sync.at ? relativeMinutes(auth.sync.at) : null;

  const exportAll = async () => {
    const json = store.exportJson();
    try {
      await Share.share({ message: json, title: 'Interval export' });
    } catch {
      // The user dismissed the share sheet; nothing was exported and that is fine.
    }
  };

  const confirm = async (title: string, body: string, label: string, action: () => void) => {
    if (await ask(title, body, label)) action();
  };

  const account = !auth.signedIn
    ? `Not signed in. Saved ${ON_DEVICE}.`
    : auth.sync.error
      ? `${auth.sync.error} Everything is safe ${ON_DEVICE}.`
      : auth.sync.status === 'syncing'
        ? 'Saving a copy to your account.'
        : `${auth.email ?? 'Signed in'}. Saved ${syncedAt ?? 'just now'}.`;

  return (
    <Screen style={grid}>
      <Row gap={2}>
        <IconButton name="back" size={26} label="Back" edge="left" color={t.c.tx} onPress={nav.back} />
        <Txt v="screenTitle" accessibilityRole="header">
          Settings
        </Txt>
      </Row>
      <Opened.Provider value={opened}>
      <Bento per={2} gap={12} style={{ marginTop: 16 }}>
        <Group title="Studying">
          <Setting icon="stack" title="Topics a day" about="Homework is extra." value={String(settings.daily_capacity)}>
            <Segmented
              value={String(settings.daily_capacity)}
              onChange={(v) => store.updateSettings({ daily_capacity: Number(v) })}
              options={[4, 6, 8, 12].map((n) => ({ key: String(n), label: String(n) }))}
            />
          </Setting>

          <Setting icon="cap" title="Exam date" about="For subjects without their own." value={settings.exam_date ? formatWithYear(settings.exam_date) : ''}>
            <DayPicker
              value={settings.exam_date}
              min={store.day}
              onChange={(exam_date) => {
                store.updateSettings({ exam_date });
                setOpen(null);
              }}
            />
            {settings.exam_date ? (
              <TextButton
                label="Clear the date"
                onPress={() => {
                  store.updateSettings({ exam_date: null });
                  setOpen(null);
                }}
              />
            ) : null}
            <Txt v="label" style={{ marginTop: 10, marginBottom: 8 }}>
              Exam-like practice starts
            </Txt>
            <Segmented
              value={String(settings.pre_deadline_days)}
              onChange={(v) => store.updateSettings({ pre_deadline_days: Number(v) })}
              options={[7, 14, 21, 30].map((n) => ({ key: String(n), label: String(n) }))}
            />
            <Txt v="small" c={t.c.mut} style={{ marginTop: 6 }}>
              Days before the exam
            </Txt>
          </Setting>

          <Setting
            icon="moon"
            title="Days off"
            about="Reviews are planned around them."
            value={!off.length ? '' : off.length > 1 ? `${off.length} planned` : off[0].from > store.day ? formatShort(off[0].from) : 'Now'}
          >
            <DaysOffPicker value={settings.days_off} day={store.day} onChange={(days_off) => store.updateSettings({ days_off })} />
          </Setting>

          <Setting
            icon="ask"
            title="Claude"
            about="Claude asks you questions and checks photos of your work, and you see how much you probably remember."
            control={<Toggle label="Claude and memory estimate" value={settings.claude_questions} onChange={(claude_questions) => store.updateSettings({ claude_questions })} />}
          />
        </Group>

        <Group title="The app">
          {HAS_CALENDAR ? (
            <StudyTimeSetting key={String(loaded)} saved={reminders} onAdded={setReminders} />
          ) : (
            <Setting
              // Reading the saved setting is not a change, so the row starts afresh instead of moving.
              key={String(loaded)}
              icon="bell"
              title="Daily reminder"
              about={reminders.enabled ? `At ${timeLabel(reminders.time)}, only when there is something to do.` : 'Only when there is something to do.'}
              control={
                <Toggle
                  label="Daily reminder"
                  value={reminders.enabled}
                  onChange={(on) => {
                    // The time is picked here, and a refusal is explained here too.
                    setOpen('Daily reminder');
                    void toggleReminders(on);
                  }}
                />
              }
            >
              {reminders.enabled ? (
                <Segmented
                  value={reminders.time}
                  onChange={(time) => setReminderTime(time)}
                  options={[
                    { key: '07:00', label: '7 am' },
                    { key: '08:00', label: '8 am' },
                    { key: '16:00', label: '4 pm' },
                    { key: '19:30', label: '7:30' },
                  ]}
                />
              ) : null}
              {/* Known a moment after the switch, once the week has been counted. */}
              <Unfold style={{ paddingTop: 8 }}>
                {reminderNote ? (
                  <Txt v="small" c={t.c.mut}>
                    {reminderNote}
                  </Txt>
                ) : null}
              </Unfold>
            </Setting>
          )}

          <Setting
            icon="sun"
            title="Look"
            about={`Follow your ${DEVICE}, always light, or always dark.`}
            control={
              <View style={{ width: 148 }}>
                <Segmented
                  value={settings.theme}
                  onChange={(v) => store.updateSettings({ theme: v as ThemeChoice })}
                  options={[
                    { key: 'system', label: 'Automatic', icon: 'phone' },
                    { key: 'light', label: 'Light', icon: 'sun' },
                    { key: 'dark', label: 'Dark', icon: 'moon' },
                  ]}
                />
              </View>
            }
          />

          <Setting icon="compass" title="Tour" about="What each page is for." control={<IconButton name="play" label="Start the tour" edge="right" color={t.c.tx} onPress={() => nav.look(0)} />} />

          <Setting
            icon="bulb"
            title="Example day"
            about="How your answers decide when a topic is back."
            control={<IconButton name="play" label="Show the example day" edge="right" color={t.c.tx} onPress={() => nav.go({ name: 'tour', step: 1 })} />}
          />
        </Group>

        <Group title={ACCOUNTS_ENABLED ? 'Account and data' : 'Data'}>
          {ACCOUNTS_ENABLED ? (
            <Setting
              icon="cloud"
              title="Account"
              about={account}
              control={
                !auth.signedIn ? (
                  <TextButton label="Sign in" color={t.c.tx} onPress={() => nav.go({ name: 'account', from: 'settings', step: 'welcome' })} />
                ) : auth.sync.error ? (
                  <TextButton label="Try again" color={t.c.tx} onPress={() => void auth.syncNow()} />
                ) : (
                  <Icon name={auth.sync.status === 'syncing' ? 'review' : 'ok'} label={auth.sync.status === 'syncing' ? 'Saving' : 'Saved'} color={t.c.tx} />
                )
              }
            >
              {auth.signedIn ? (
                <Row gap={24} style={{ flexWrap: 'wrap', marginVertical: -8 }}>
                  <TextButton label="Sign out" color={t.c.tx} onPress={() => void auth.signOut()} />
                  <TextButton
                    label="Delete account"
                    onPress={() =>
                      confirm('Delete account', `Removes the copy on the server within 30 days. What is ${ON_DEVICE} stays until you erase it.`, 'Delete', () => {
                        auth.deleteAccount().catch((e) => tell('Could not delete the account', String(e.message ?? e)));
                      })
                    }
                  />
                </Row>
              ) : null}
            </Setting>
          ) : null}

          <Setting
            icon="book"
            title="Your data"
            about="Save a copy, or bring one back."
            control={
              <Row gap={0} style={{ marginRight: -10 }}>
                <IconButton name="save" label="Export" color={t.c.tx} onPress={exportAll} />
                <IconButton name="load" label="Import" color={t.c.tx} onPress={() => setImportOpen(true)} />
              </Row>
            }
          />

          <Setting icon="trash" title="Erase everything" about={`Every subject, topic and rating ${ON_DEVICE}. This cannot be undone.`} value="" quiet>
            <PrimaryButton
              label="Erase everything"
              tone="danger"
              onPress={() => confirm('Erase everything', `Every subject, topic and rating ${ON_DEVICE}. This cannot be undone.`, 'Erase', () => void store.eraseEverything())}
            />
          </Setting>
        </Group>

        {DEV_TOOLS ? (
          <Group title="For testing">
            <Setting
              icon="review"
              title="Reset the day"
              about="Makes everything you did today still to do."
              control={
                <IconButton
                  name="play"
                  label="Reset the day"
                  edge="right"
                  color={t.c.tx}
                  onPress={() => {
                    store.resetDay();
                    nav.go({ name: 'today' });
                  }}
                />
              }
            />
            <Setting
              icon="phone"
              title="First run"
              about="The example, setup and tour, as for someone new. Keeps what you have."
              control={
                <IconButton
                  name="play"
                  label="Show the first run"
                  edge="right"
                  color={t.c.tx}
                  onPress={() => {
                    store.updateSettings({ onboarded: false });
                    nav.go({ name: 'tour', step: 1 });
                  }}
                />
              }
            />
          </Group>
        ) : null}
      </Bento>
      </Opened.Provider>

      <Sheet open={importOpen} onClose={() => setImportOpen(false)}>
        <Txt v="sheetTitle">Import</Txt>
        <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4 }}>
          {`Paste an export here. It replaces what is ${ON_DEVICE}, so export that first if you want to keep it.`}
        </Txt>
        <View style={{ marginTop: 16 }}>
          <Field value={importText} onChangeText={setImportText} placeholder='{"skills":[…]}' autoCapitalize="none" />
        </View>
        <PrimaryButton
          label="Replace everything"
          disabled={!importText.trim()}
          style={{ marginTop: 16 }}
          onPress={async () => {
            try {
              await store.importJson(importText);
              setImportText('');
              setImportOpen(false);
            } catch {
              tell('That is not a valid export', 'The file should be the JSON that Export gives you.');
            }
          }}
        />
        <TextButton label="Cancel" style={{ marginTop: 6 }} onPress={() => setImportOpen(false)} />
      </Sheet>
    </Screen>
  );
}

function relativeMinutes(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins === 1) return '1 min ago';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
}

import React, { useEffect, useState } from 'react';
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
import { TOUCH } from '../theme/tokens';
import { DayPicker } from '../ui/DayPicker';
import { DaysOffPicker } from '../ui/DaysOff';
import { DEV_TOOLS } from '../ui/dev';
import { Chevron } from '../ui/icons';
import { Field, Press, PrimaryButton, Row, Segmented, TextButton, Toggle, Txt } from '../ui/primitives';
import { Screen, Sheet, TitleBar } from '../ui/shell';
import { Bento, useGrid, useGridPage } from '../ui/bento';
import { StudyTime } from '../ui/StudyTime';
import { Unfold } from '../ui/swap';

type Open = 'capacity' | 'exam' | 'off' | 'time' | 'theme' | null;

/** One setting: its name, what it does, and either a switch or its value to press. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const grid = useGrid().columns > 1;
  return (
    <View>
      <Txt v="section" accessibilityRole="header" style={{ marginTop: grid ? 0 : 32, marginBottom: 2 }}>
        {title}
      </Txt>
      {children}
    </View>
  );
}

function Setting({ title, about, value, act, onPress, control, children }: {
  title: string;
  about: string;
  value?: string;
  /** The value is something to do, not how it is set. */
  act?: boolean;
  onPress?: () => void;
  control?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={{ paddingVertical: 10 }}>
      <Row gap={16} style={{ minHeight: 52 }}>
        <View style={{ flex: 1 }}>
          <Txt v="rowTitle">{title}</Txt>
          <Txt v="small" c={t.c.mut}>
            {about}
          </Txt>
        </View>
        {control ?? (value ? (
          act ? (
            <TextButton label={value} color={t.c.tx} onPress={onPress} style={{ minWidth: TOUCH, alignItems: 'flex-end' }} />
          ) : (
            <Press onPress={onPress} accessibilityLabel={`${title}: ${value}`} accessibilityState={{ expanded: !!children }} style={{ minWidth: TOUCH, maxWidth: '60%', minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
              <Txt v="secondary" c={t.c.mut} style={{ flexShrink: 1, textAlign: 'right' }}>
                {value}
              </Txt>
              <Chevron open={!!children} color={t.c.mut} />
            </Press>
          )
        ) : null)}
      </Row>
      <Unfold style={{ paddingTop: 10, paddingBottom: 6 }}>{children}</Unfold>
    </View>
  );
}

/** On the web a daily event in the calendar does what a reminder does on a phone. */
function StudyTimeSetting({ saved, open, onToggle, onAdded }: { saved: ReminderPrefs; open: boolean; onToggle: () => void; onAdded: (p: ReminderPrefs) => void }) {
  const t = useTheme();
  const [time, setTime] = useState(saved.enabled ? saved.time : DEFAULT_STUDY_TIME);
  const add = () => {
    openEvent(time);
    const next = { enabled: true, time };
    void savePrefs(next);
    onAdded(next);
  };
  return (
    <Setting title="Study time" about="A daily event in your calendar, also on days off" value={saved.enabled ? timeLabel(saved.time) : 'Not set'} onPress={onToggle}>
      {open ? (
        <>
          <StudyTime value={time} onChange={setTime} />
          <PrimaryButton label="Add to calendar" onPress={add} style={{ marginTop: 12 }} />
          {saved.enabled ? (
            <Txt v="small" c={t.c.mut} style={{ marginTop: 8 }}>
              To change the time, delete the old event in your calendar and add the new one.
            </Txt>
          ) : null}
        </>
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
  const [open, setOpen] = useState<Open>(null);
  const toggle = (k: Open) => () => setOpen((o) => (o === k ? null : k));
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
    ? `Not signed in. Saved ${ON_DEVICE}`
    : auth.sync.error
      ? `${auth.sync.error} Everything is safe ${ON_DEVICE}.`
      : auth.sync.status === 'syncing'
        ? 'Saving a copy to your account'
        : `${auth.email ?? 'Signed in'}. Saved ${syncedAt ?? 'just now'}`;

  return (
    <Screen style={grid}>
      <TitleBar title="Settings" onBack={nav.back} />
      <Bento bare per={2} style={grid ? { marginTop: 22 } : null}>
        <Group title="Studying">
        <Setting title="Topics a day" about="Homework is extra" value={String(settings.daily_capacity)} onPress={toggle('capacity')}>
          {open === 'capacity' ? (
            <Segmented
              value={String(settings.daily_capacity)}
              onChange={(v) => store.updateSettings({ daily_capacity: Number(v) })}
              options={[4, 6, 8, 12].map((n) => ({ key: String(n), label: String(n) }))}
            />
          ) : null}
        </Setting>

        <Setting title="Exam date" about="For subjects without their own" value={settings.exam_date ? formatWithYear(settings.exam_date) : 'Not set'} onPress={toggle('exam')}>
          {open === 'exam' ? (
            <>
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
            </>
          ) : null}
        </Setting>

        <Setting
          title="Days off"
          about="Reviews are planned around them"
          // On a narrow phone the value takes two lines, and a date is never split over them.
          value={!off.length ? 'None' : off.length > 1 ? `${off.length} planned` : off[0].from > store.day ? formatShort(off[0].from) : 'Now'}
          onPress={toggle('off')}
        >
          {open === 'off' ? <DaysOffPicker value={settings.days_off} day={store.day} onChange={(days_off) => store.updateSettings({ days_off })} /> : null}
        </Setting>

        <Setting
          title="Claude and memory estimate"
          about="Claude asks you questions and checks photos of your work, and you see how much you probably remember"
          control={<Toggle label="Claude and memory estimate" value={settings.claude_questions} onChange={(claude_questions) => store.updateSettings({ claude_questions })} />}
        />

        </Group>

        <Group title="The app">
        {HAS_CALENDAR ? (
          <StudyTimeSetting key={String(loaded)} saved={reminders} open={open === 'time'} onToggle={toggle('time')} onAdded={setReminders} />
        ) : (
        <Setting
          // Reading the saved setting is not a change, so the row starts afresh instead of moving.
          key={String(loaded)}
          title="Daily reminder"
          about={reminders.enabled ? `At ${timeLabel(reminders.time)}, only when there is something to do` : (reminderNote ?? 'Only when there is something to do')}
          control={<Toggle label="Daily reminder" value={reminders.enabled} onChange={toggleReminders} />}
        >
          {reminders.enabled ? (
            <>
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
              {/* Known a moment after the switch, once the week has been counted. */}
              <Unfold style={{ paddingTop: 8 }}>
                {reminderNote ? (
                  <Txt v="small" c={t.c.mut}>
                    {reminderNote}
                  </Txt>
                ) : null}
              </Unfold>
            </>
          ) : null}
        </Setting>
        )}

        <Setting
          title="Appearance"
          about={settings.theme === 'system' ? `Follows your ${DEVICE}` : 'Set by you'}
          value={{ system: 'Automatic', light: 'Light', dark: 'Dark' }[settings.theme]}
          onPress={toggle('theme')}
        >
          {open === 'theme' ? (
            <Segmented
              value={settings.theme}
              onChange={(v) => store.updateSettings({ theme: v as ThemeChoice })}
              options={[
                { key: 'system', label: 'Automatic' },
                { key: 'light', label: 'Light' },
                { key: 'dark', label: 'Dark' },
              ]}
            />
          ) : null}
        </Setting>

        <Setting act title="Tour of the app" about="What each page is for" value="Show me" onPress={() => nav.look(0)} />

        <Setting act title="Example day" about="How your answers decide when a topic is back" value="Show me" onPress={() => nav.go({ name: 'tour', step: 1 })} />

        </Group>

        <Group title={ACCOUNTS_ENABLED ? 'Account and data' : 'Data'}>
        {ACCOUNTS_ENABLED ? (
          <Setting
            act
            title="Account"
            about={account}
            value={!auth.signedIn ? 'Sign in' : auth.sync.error ? 'Try again' : 'Sign out'}
            onPress={() => {
              if (!auth.signedIn) nav.go({ name: 'account', from: 'settings', step: 'welcome' });
              else if (auth.sync.error) void auth.syncNow();
              else void auth.signOut();
            }}
          />
        ) : null}

        <Setting
          title="Your data"
          about="Keep a copy, or bring one back"
          control={
            <Row gap={18}>
              <TextButton label="Export" color={t.c.tx} onPress={exportAll} />
              <TextButton label="Import" color={t.c.tx} onPress={() => setImportOpen(true)} />
            </Row>
          }
        />

        </Group>

        {DEV_TOOLS ? (
          <Group title="For testing">
            <Setting
              act
              title="Today"
              about="Makes everything you did today still to do"
              value="Reset the day"
              onPress={() => {
                store.resetDay();
                nav.go({ name: 'today' });
              }}
            />
            <Setting
              act
              title="First run"
              about="The example, setup and tour, as for someone new. Keeps what you have"
              value="Show it"
              onPress={() => {
                store.updateSettings({ onboarded: false });
                nav.go({ name: 'tour', step: 1 });
              }}
            />
          </Group>
        ) : null}
      </Bento>

      <Row gap={24} style={{ marginTop: 14, flexWrap: 'wrap' }}>
        {ACCOUNTS_ENABLED && auth.signedIn ? (
          <>
            {auth.sync.error ? <TextButton label="Sign out" onPress={() => void auth.signOut()} /> : null}
            <TextButton
              label="Delete account"
              onPress={() =>
                confirm('Delete account', `Removes the copy on the server within 30 days. What is ${ON_DEVICE} stays until you erase it.`, 'Delete', () => {
                  auth.deleteAccount().catch((e) => tell('Could not delete the account', String(e.message ?? e)));
                })
              }
            />
          </>
        ) : null}
        <TextButton
          label="Erase everything"
          onPress={() =>
            confirm('Erase everything', `Every subject, topic and rating ${ON_DEVICE}. This cannot be undone.`, 'Erase', () => void store.eraseEverything())
          }
        />
      </Row>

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

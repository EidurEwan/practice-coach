import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pages } from './nav/Pages';
import { NavProvider, Route, showsTabs, useNav } from './nav/router';
import { stepsFor } from './engine/session';
import { AccountScreen } from './screens/Account';
import { AddScreen } from './screens/Add';
import { OnboardingScreen } from './screens/Onboarding';
import { ProgressScreen } from './screens/Progress';
import { SessionScreen } from './screens/Session';
import { SettingsScreen } from './screens/Settings';
import { SkyScreen } from './screens/Sky';
import { SubjectScreen, SubjectsScreen } from './screens/Subjects';
import { TodayScreen } from './screens/Today';
import { TourScreen } from './screens/Tour';
import { PlanScreen } from './screens/Plan';
import { StoreProvider, useStore } from './store/store';
import { AuthProvider, useAuth } from './sync/auth';
import { ThemeProvider, useTheme } from './theme/theme';
import { Boundary } from './ui/Boundary';
import { useReminders } from './notify/useReminders';
import { Txt } from './ui/primitives';
import { PlusFlight } from './ui/plusFlight';
import { Backdrop } from './ui/backdrop';
import { BarGuide } from './ui/guide';
import { SideNav, TabBar, useWide } from './ui/shell';
import { Settle } from './ui/drops';
import { useTween } from './ui/motion';
import { Splash } from './ui/splash';
import { motion } from './theme/tokens';
import { useGround } from './ui/topColour';

/**
 * The logo stays up until the fonts and the stored schedule are both in hand:
 * on the web the one in the page, on a phone the system's. Then `Splash` takes
 * over from it, waits a moment for what other devices have changed, and turns
 * it into the first screen.
 */
SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ fade: true, duration: 220 });

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    'Unbounded-Bold': require('../assets/fonts/Unbounded-Bold.ttf'),
    'Poppins-Regular': require('../assets/fonts/Poppins-Regular.ttf'),
    'Poppins-Medium': require('../assets/fonts/Poppins-Medium.ttf'),
    'Poppins-SemiBold': require('../assets/fonts/Poppins-SemiBold.ttf'),
    'Poppins-Bold': require('../assets/fonts/Poppins-Bold.ttf'),
  });

  return (
    <SafeAreaProvider>
      <Boundary>
        <StoreProvider>
          {/* A font that will not load costs its look, never the app. */}
          <Themed ready={fontsLoaded || !!fontError} />
        </StoreProvider>
      </Boundary>
    </SafeAreaProvider>
  );
}

/** Theme choice is a stored setting, so it has to hang below the store. */
function Themed({ ready }: { ready: boolean }) {
  const store = useStore();
  return (
    <ThemeProvider choice={store.doc.settings.theme} onChoice={(theme) => store.updateSettings({ theme })}>
      <AuthProvider>
        <Shell ready={ready && store.ready} />
      </AuthProvider>
    </ThemeProvider>
  );
}

function Shell({ ready }: { ready: boolean }) {
  const t = useTheme();
  const store = useStore();
  useGround(t.c.bg);

  // On the frame our own splash is ready to paint, so the system's fades into it.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) {
    // Painted in the resolved theme so a chosen theme never flashes.
    return <View style={{ flex: 1, backgroundColor: t.c.bg }} />;
  }

  const initial: Route = store.doc.settings.onboarded ? { name: 'today' } : { name: 'tour', step: 1 };

  return (
    <NavProvider initial={initial}>
      {/*
        A second boundary, inside the store, so a screen that throws can still
        hand back everything logged so far. The outer one catches what happens
        above this and has nothing to offer but an apology.
      */}
      <Boundary snapshot={store.exportJson}>
        <Routes />
      </Boundary>
    </NavProvider>
  );
}

/** The app opens once. Anything that draws it all afresh later goes straight in. */
let opened = false;

/** Only where it is certain. A sync that is tried anyway takes its time to give up. */
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** The world behind the pages, which comes up behind the logo. */
function Behind({ still }: { still: boolean }) {
  const [on, setOn] = useState(still);
  useEffect(() => setOn(true), []);
  const shown = useTween(on ? 1 : 0, 600);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: shown }]}>
      <Backdrop />
    </View>
  );
}

function Routes() {
  const t = useTheme();
  const nav = useNav();
  const store = useStore();
  const { caughtUp } = useAuth();

  // What is scheduled has to follow what is due, or it starts telling lies.
  useReminders();
  const { route } = nav;
  const wide = useWide();
  const insets = useSafeAreaInsets();
  /** The logo, then the first screen growing out of it, then the app as it always is. */
  const [stage, setStage] = useState<'logo' | 'opening' | 'open'>(opened ? 'open' : 'logo');
  useEffect(() => {
    if (stage !== 'opening') return;
    opened = true;
    // The bar comes up with the words, once the drop is nearly there.
    const id = setTimeout(() => setStage('open'), motion.swell * 0.55);
    return () => clearTimeout(id);
  }, [stage]);
  const inSession = route.name === 'session';
  const chrome = route.name !== 'onboarding' && route.name !== 'tour' && route.name !== 'account' && !inSession;

  // A subject's colour runs up behind the status bar on these two.
  const onColour = inSession || (route.name === 'tour' && route.step === 2) || (route.name === 'subject' && !wide);

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: t.c.bg }}>
      <Behind still={stage !== 'logo'} />
      <StatusBar style={t.dark || onColour || route.name === 'sky' ? 'light' : 'dark'} />
      {stage === 'logo' ? (
        <Splash ready={caughtUp || offline()} pour={route.name === 'today' && !stepsFor(store.doc, store.plan).length} onDone={() => setStage(t.reduceMotion ? 'open' : 'opening')} />
      ) : (
        <>
          {chrome && wide ? (
            <Settle still={stage !== 'opening'} style={{ flexDirection: 'row' }}>
              <SideNav />
            </Settle>
          ) : null}

          <View style={{ flex: 1 }}>
          {/*
            Work that is on screen but not on disk is the one thing the app must
            never keep quiet about — it looks saved, and it is gone on the next
            launch. This says so while the copy is still recoverable.
          */}
          {store.saveError ? (
            <View style={{ marginHorizontal: 20, marginTop: insets.top + 12, padding: 14, borderRadius: 16, backgroundColor: t.c.redT }}>
              <Txt v="secondary" c={t.c.red}>
                The last change could not be saved to this device, so it may not survive a restart. Export from Settings to
                keep a copy.
              </Txt>
            </View>
          ) : null}

          {/* Losing the schedule is the one failure worth interrupting for. */}
          {store.loadError ? (
            <View style={{ marginHorizontal: 20, marginTop: insets.top + 12, padding: 14, borderRadius: 16, backgroundColor: t.c.redT }}>
              <Txt v="secondary" c={t.c.red}>
                {store.loadFailed
                  ? 'Could not read what is stored on this device, so Interval has started empty. Nothing has been overwritten. Sign in to restore from a backup, or reinstall to start again.'
                  : store.loadError}
              </Txt>
            </View>
          ) : null}

          <Pages route={route} pageKey={nav.key} render={page} />

          {wide ? null : <TabBar shown={stage === 'open' && (showsTabs(route) || nav.guide !== null)} />}
          {wide ? null : <BarGuide />}
          </View>

          <PlusFlight />
        </>
      )}
    </View>
  );
}

function page(route: Route) {
  switch (route.name) {
    case 'today':
      return <TodayScreen />;
    case 'session':
      return <SessionScreen more={route.more} />;
    case 'plan':
      return <PlanScreen />;
    case 'subjects':
      return <SubjectsScreen />;
    case 'subject':
      return <SubjectScreen id={route.id} />;
    case 'progress':
      return <ProgressScreen />;
    case 'sky':
      return <SkyScreen />;
    case 'add':
      return <AddScreen subject={route.subject} />;
    case 'settings':
      return <SettingsScreen />;
    case 'tour':
      return <TourScreen step={route.step} rating={route.rating} />;
    case 'onboarding':
      return <OnboardingScreen step={route.step} />;
    case 'account':
      return <AccountScreen step={route.step} from={route.from} email={route.email} />;
  }
}

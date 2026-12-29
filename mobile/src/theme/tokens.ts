import { Platform, TextStyle, ViewStyle } from 'react-native';

/**
 * The design tokens. `acc` is ink, not a colour: colour belongs to subjects,
 * so it always means which subject and never what to press.
 */

export type Palette = {
  bg: string;
  surf: string;
  sunk: string;
  /** The chosen half of a segmented control. */
  raised: string;
  line: string;
  /** The outline of a field. Has to be seen, where a hairline need not. */
  edge: string;
  tx: string;
  mut: string;
  fnt: string;
  acc: string;
  accT: string;
  accFg: string;
  /** The bottom bar and the tour's bubble on it. Dark in both, as something that large in white would glare in the dark. */
  bar: string;
  barFg: string;
  /** The places on the bar that are not open, and the drop under the one that is. */
  barOff: string;
  barOn: string;
  red: string;
  redT: string;
  amb: string;
  ambT: string;
  grn: string;
  grnT: string;
};

export const LIGHT: Palette = {
  bg: '#eceffb',
  surf: '#ffffff',
  sunk: '#dfe5f3',
  raised: '#ffffff',
  line: '#d8dfee',
  edge: '#6b7888',
  tx: '#16202e',
  mut: '#47525f',
  fnt: '#485463',
  acc: '#16202e',
  accT: '#d8dfee',
  accFg: '#ffffff',
  bar: '#16202e',
  barFg: '#ffffff',
  barOff: '#b4bfca',
  barOn: '#2e3b4c',
  red: '#a8322a',
  redT: '#f9e3e0',
  amb: '#7d5205',
  ambT: '#f8ebcf',
  grn: '#2f6353',
  grnT: '#d9ebe4',
};

export const DARK: Palette = {
  bg: '#0f151d',
  surf: '#1b2430',
  sunk: '#26313f',
  raised: '#465669',
  line: '#2c3846',
  edge: '#6c7b8b',
  tx: '#f2f5f8',
  mut: '#a9b4c0',
  fnt: '#a1adb9',
  acc: '#f2f5f8',
  accT: '#2a3645',
  accFg: '#16202e',
  bar: '#2a3747',
  barFg: '#f2f5f8',
  barOff: '#b4bfca',
  barOn: '#4a5b70',
  red: '#f0938b',
  redT: '#3a2321',
  amb: '#e0ac3c',
  ambT: '#392e14',
  grn: '#6fbfa8',
  grnT: '#183029',
};

/**
 * One colour per subject, cycling, the same in light and dark. They are filled
 * behind white text, so every one of them has to clear 4.5:1 against white.
 */
export const HUES = ['#2f5bd0', '#0f7061', '#873a76', '#a34a14', '#6a54c8', '#5a6b10'];
/** Text and controls on a subject colour. */
export const ON_HUE = '#ffffff';
/** The one button on a subject card: ink on white, in both themes. */
export const ON_HUE_INK = '#16202e';

export const radius = {
  card: 28,
  sheet: 32,
  button: 28,
  input: 28,
  chip: 22,
  badge: 6,
  pill: 999,
} as const;

/** 4 / 6 / 8 / 10 / 12 / 14 / 16 / 18 / 20 / 22 / 26. Screen gutter 24. */
export const space = {
  gutter: 24,
  scrollBottom: 32,
  /** A line of text stays readable however wide the window is. */
  column: 640,
  /** Panels beside each other may use more of it. */
  grid: 1160,
  /** From this width the tabs move into a panel on the left. */
  wide: 960,
  side: 240,
} as const;

export const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
/** Minimum touch target, everywhere. */
export const TOUCH = 44;

export function sheetShadow(): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: { shadowColor: '#000', shadowOffset: { width: 0, height: -8 }, shadowOpacity: 0.22, shadowRadius: 16 },
    android: { elevation: 24 },
    default: { boxShadow: '0 -8px 32px rgb(0 0 0 / 0.22)' } as ViewStyle,
  })!;
}


/** The wordmark face. Only ever "Interval" — everything else is Poppins. */
export const WORDMARK = 'Unbounded-Bold';

/**
 * The UI face. A phone picks a weight by file, not by number, so every weight
 * is its own family and `fontWeight` never reaches the text: left on, the
 * browser would thicken an already bold file a second time.
 */
const FACES = { '400': 'Poppins-Regular', '500': 'Poppins-Medium', '600': 'Poppins-SemiBold', '700': 'Poppins-Bold' } as const;

/** Poppins has no Greek or Cyrillic. Phones fall back on their own; the web has to be told. */
const FALLBACK = Platform.OS === 'web' ? ', "Segoe UI", -apple-system, system-ui, sans-serif' : '';

export function uiFont(weight: TextStyle['fontWeight'] = '400'): string {
  return (FACES[String(weight) as keyof typeof FACES] ?? FACES['400']) + FALLBACK;
}

const tnum: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * Levels, each one plainly bigger or quieter than the next: the page, a part of
 * it, a row, what is said about a row. A page has one `screenTitle`, and a part
 * at most one `figure`.
 */
export const type = {
  screenTitle: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.9 } as TextStyle,
  /** The topic, while it fills the screen. */
  topicTitle: { fontSize: 36, lineHeight: 41, fontWeight: '600', letterSpacing: -0.9 } as TextStyle,
  sheetTitle: { fontSize: 24, lineHeight: 30, fontWeight: '600', letterSpacing: -0.36 } as TextStyle,
  cardTitle: { fontSize: 21, lineHeight: 27, fontWeight: '600', letterSpacing: -0.21 } as TextStyle,
  /** Over a part of a page. */
  section: { fontSize: 20, lineHeight: 27, fontWeight: '600', letterSpacing: -0.25 } as TextStyle,
  /** The number a part of a page is about. */
  figure: { fontSize: 30, lineHeight: 38, fontWeight: '600', letterSpacing: -0.6, ...tnum } as TextStyle,
  /** On a button. */
  heading: { fontSize: 17, lineHeight: 25, fontWeight: '600' } as TextStyle,
  rowTitle: { fontSize: 16, lineHeight: 24, fontWeight: '500' } as TextStyle,
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400', ...tnum } as TextStyle,
  secondary: { fontSize: 15, lineHeight: 22, fontWeight: '400', ...tnum } as TextStyle,
  small: { fontSize: 14, lineHeight: 20, fontWeight: '400', ...tnum } as TextStyle,
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' } as TextStyle,
  badge: { fontSize: 12, lineHeight: 17, fontWeight: '600' } as TextStyle,
  tab: { fontSize: 12, lineHeight: 17, fontWeight: '500' } as TextStyle,
  wordmark: { fontFamily: WORDMARK, fontSize: 17, letterSpacing: -0.15 } as TextStyle,
};

/**
 * Whether an animation can be handed to the native driver.
 *
 * There is no native animated module on the web, so asking for one there warns
 * once per animation and then falls back to JS anyway. The fallback is what we
 * want; the warning is noise that buries real ones in the console.
 */
export const NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * The opacity of what is there but not to be seen yet. An iPhone's own app ignores
 * taps on anything under 0.01. A browser does not, so there it is really nothing:
 * even at 0.02 white words show on a dark page.
 */
export const HIDDEN = Platform.OS === 'web' ? 0 : 0.011;

/** Motion, in ms. `Respect prefers-reduced-motion` is handled by the caller. */
export const motion = {
  rise: 440,
  disclose: 240,
  sheetIn: 300,
  sheetOut: 240,
  chevron: 200,
  pill: 260,
  press: 130,
  /** One drop swelling, floating off, or taking the last one's place. */
  swell: 640,
  /** A small drop moving, joining or letting go: a list, the bar, a switch. */
  blob: 420,
  /** One page taking over from another. */
  page: 300,
} as const;

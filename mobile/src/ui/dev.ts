import { Platform } from 'react-native';

/** Tools for trying the app out: in development, and in a web build opened from this computer. Never in a released app. */
export const DEV_TOOLS =
  __DEV__ || (Platform.OS === 'web' && typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname));

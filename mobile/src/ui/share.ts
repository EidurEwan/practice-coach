import { Platform, Share } from 'react-native';

/** Copies on the web, opens the share sheet on a phone. True only when it was copied. */
export async function shareText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      await globalThis.navigator.clipboard.writeText(text);
      return true;
    }
    await Share.share({ message: text });
  } catch {
    // A refused clipboard or a dismissed share sheet is not an error worth showing.
  }
  return false;
}

import { mixHex } from '../controlShape';
import { DARK, HUES, LIGHT, ON_HUE } from '../../theme/tokens';

const lum = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('words stay readable', () => {
  it.each(HUES)('on the pale %s behind the pages, and on a sheet', (hue) => {
    for (const [c, share] of [[LIGHT, 0.16], [DARK, 0.24]] as const) {
      for (const text of [c.tx, c.mut, c.fnt]) {
        expect(contrast(text, mixHex(c.bg, hue, share))).toBeGreaterThan(4.5);
        expect(contrast(text, c.surf)).toBeGreaterThan(4.5);
      }
    }
  });

  it.each(HUES)('on %s itself', (hue) => {
    expect(contrast(ON_HUE, hue)).toBeGreaterThan(4.5);
  });
});

import { glidePath, letsGo, pulled, surfacePath } from '../barShape';

jest.mock('../../theme/theme', () => ({ useTheme: () => ({ reduceMotion: false }) }));

describe('the highlight', () => {
  const at = (right: number) => glidePath({ left: 22, right, cy: 42, r: 25, rest: 78 });

  it('is a plain capsule at rest and draws in when stretched', () => {
    expect(new Set(at(100).match(/ (17|67)\.00/g))).toEqual(new Set([' 17.00', ' 67.00']));
    expect(at(100)).not.toMatch(/ 42\.00C/);
    const top = Number(at(178).match(/ (\d+\.\d+)C/)![1]);
    expect(top).toBeGreaterThan(17);
  });

  it('draws at any stretch', () => {
    for (let right = 72; right < 300; right += 4) expect(at(right)).not.toMatch(/NaN|Infinity/);
  });
});

it('lays the sheet flat when nothing pushes it', () => {
  const flat = surfacePath({ width: 390, corner: 32, base: 15, rise: 0 });
  expect(flat.match(/ \d+\.\d+/g)!.every((y) => y.trim() === '15.00' || Number(y) > 15)).toBe(true);
});

describe('a sheet that is dragged', () => {
  it('follows down and not up', () => {
    expect(pulled(80)).toBe(80);
    expect(pulled(-80)).toBe(0);
  });

  it('closes when pulled far or thrown, and otherwise goes back', () => {
    expect(letsGo(40, 0, 288)).toBe(false);
    expect(letsGo(110, 0, 288)).toBe(true);
    expect(letsGo(150, 0, 700)).toBe(true);
    expect(letsGo(30, 0.9, 288)).toBe(true);
    // On its way back up when it was let go.
    expect(letsGo(200, -0.6, 288)).toBe(false);
  });
});

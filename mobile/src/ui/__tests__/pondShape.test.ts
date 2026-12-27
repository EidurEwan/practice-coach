import { baseRadius, packPond, PondItem, shove, wordsIn } from '../pondShape';
import { settled, still } from '../sway';

const names = ['Problem sheet 6', 'Diagonalisation', 'Eigenvalues', 'Past tense endings', 'Conservation of momentum', 'Gram-Schmidt orthogonalisation', 'Ohm', 'Orthogonal projections and least squares'];
const items = (n: number): PondItem[] => Array.from({ length: n }, (_, i) => ({ title: names[i % names.length], days: i ? [2, 10, 10, 21, 90][i % 5] : null, notes: i ? 1 : 2 }));

describe('the drops of a finished day', () => {
  it.each([272, 327, 342, 592])('never overlap and stay on the page, %i wide', (width) => {
    for (const n of [1, 2, 3, 5, 8, 14]) {
      const { drops, height } = packPond(items(n), width, 420);
      expect(drops).toHaveLength(n);
      drops.forEach((a, i) => {
        expect(a.x - a.r).toBeGreaterThanOrEqual(-1e-6);
        expect(a.x + a.r).toBeLessThanOrEqual(width + 1e-6);
        expect(a.y - a.r).toBeGreaterThanOrEqual(-1e-6);
        expect(a.y + a.r).toBeLessThanOrEqual(height + 1e-6);
        drops.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r + 10 - 1e-6));
      });
    }
  });

  it.each([272, 327, 592])('are one stream, each beside or under the one before it, %i wide', (width) => {
    for (const n of [2, 3, 5, 8, 14]) {
      const { drops } = packPond(items(n), width, 420);
      drops.slice(1).forEach((b, i) => {
        const a = drops[i];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(a.r + b.r + 10, 3);
        expect(b.y).toBeGreaterThan(a.y);
      });
    }
  });

  it('fit a usual day on a usual phone', () => {
    expect(packPond(items(5), 327, 400).height).toBeLessThanOrEqual(400);
  });

  it('are bigger the longer they stay away', () => {
    const sizes = [0, 1, 3, 10, 30, 90].map(baseRadius);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(baseRadius(400)).toBe(baseRadius(63));
  });

  it('hold their words', () => {
    packPond(items(8), 327, 300).drops.forEach((d, i) => expect(wordsIn(items(8)[i].title, d.r, items(8)[i].notes)).not.toBeNull());
    expect(wordsIn('Orthogonalisation', 30, 1)).toBeNull();
  });

  it('make way for one that is pushed into them, and go back', () => {
    // Two side by side, and one well out of the way.
    const drops = [{ x: 60, y: 60, r: 50 }, { x: 170, y: 60, r: 50 }, { x: 60, y: 400, r: 50 }];
    let s = drops.map(still);
    for (let i = 0; i < 60; i++) s = shove(drops, s, { index: 0, x: 60, y: 0 }, 1 / 60);
    expect(s[0].x).toBeCloseTo(60, 0);
    expect(s[1].x).toBeGreaterThan(30);
    expect(Math.abs(s[2].x) + Math.abs(s[2].y)).toBeLessThan(1);
    for (let i = 0; i < 240; i++) s = shove(drops, s, null, 1 / 60);
    expect(settled(s)).toBe(true);
  });
});

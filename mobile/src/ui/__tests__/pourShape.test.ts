import { Drop } from '../metaball';
import { CLEAR, CLING, pourAt, pourMs, Spot } from '../pourShape';

const start: Drop = { key: 'a', x: 0, y: 60, r: 400, stretch: 0, color: '#2f5bd0' };
const COLORS = ['#2f5bd0', '#0f7061', '#873a76'];
const spots = (n: number): Spot[] => Array.from({ length: n }, (_, i) => ({ x: i % 2 ? 80 : -80, y: 260 + 75 * i, r: 60 + 8 * (i % 3), color: COLORS[i % 3] }));

describe('the last drop of a finished day', () => {
  it('starts as the drop that was there', () => {
    expect(pourAt(start, spots(3), 0)).toEqual({ drops: [{ ...start, key: 'pour' }], landed: 0 });
  });

  it.each([1, 2, 5, 14])('ends exactly on the %i drops of the finished day', (n) => {
    const { drops, landed } = pourAt(start, spots(n), pourMs(n));
    expect(landed).toBe(n);
    expect(drops).toHaveLength(n);
    drops.reverse().forEach((d, i) => {
      const s = spots(n)[i];
      expect([d.x, d.y, d.r]).toEqual([s.x, s.y, s.r].map((v) => expect.closeTo(v, 5)));
      expect(d.color).toBe(s.color);
    });
  });

  it.each([1, 2, 5, 14])('never jumps, and reaches them one after the other (%i drops)', (n) => {
    let before = pourAt(start, spots(n), 0);
    for (let ms = 8; ms <= pourMs(n); ms += 8) {
      const now = pourAt(start, spots(n), ms);
      const [a, b] = [before.drops[0], now.drops[0]];
      expect(now.landed).toBeGreaterThanOrEqual(before.landed);
      expect(now.landed - before.landed).toBeLessThanOrEqual(1);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(26);
      expect(Math.abs(b.r - a.r)).toBeLessThan(12);
      // What it leaves behind comes out from under it.
      if (now.drops.length > before.drops.length) {
        const left = now.drops[1];
        expect(Math.hypot(left.x - b.x, left.y - b.y) + left.r).toBeLessThanOrEqual(b.r + 14);
      }
      before = now;
    }
  });

  it('does not keep anyone waiting', () => {
    expect(pourMs(1)).toBeLessThan(1500);
    expect(pourMs(30)).toBeLessThan(3000);
  });

  it('is out of the way before the words above it come', () => {
    const [ball] = pourAt(start, spots(3), CLEAR).drops;
    expect(ball.r).toBeLessThan(100);
  });

  it('leaves one stream behind, each holding on to the next', () => {
    const { drops } = pourAt(start, spots(3), pourMs(3));
    drops.slice(1).forEach((d) => expect(d.cling).toBe(CLING));
    // They rest 10 apart.
    expect(CLING).toBeGreaterThan(10);
  });
});

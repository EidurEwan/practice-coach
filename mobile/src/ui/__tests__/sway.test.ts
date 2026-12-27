import { hanging } from '../metaball';
import { dropAt, give, Grab, settled, still, swing, tucked } from '../sway';

const drops = hanging(['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, color: '#000' })), { top: 110, height: 320, r: 158, scale: 1.3 });
const rest = () => drops.map(still);
const run = (from: ReturnType<typeof rest>, grab: Grab | null, ms: number, each?: (s: typeof from) => void) => {
  let s = from;
  for (let t = 0; t < ms; t += 16) {
    s = swing(s, grab, 0.016);
    each?.(s);
  }
  return s;
};

describe('a string of drops', () => {
  it('stays put when nothing pulls it', () => {
    expect(settled(run(rest(), null, 500))).toBe(true);
  });

  it('comes along with the one that is pulled, less the further away', () => {
    const s = run(rest(), { index: 1, x: 60, y: 0 }, 1500);
    expect(s[1].x).toBeCloseTo(60, 0);
    expect(s[2].x).toBeGreaterThan(s[3].x);
    expect(s[3].x).toBeGreaterThan(s[4].x);
    expect(s[0].x).toBeGreaterThan(0);
    expect(s[0].x).toBeLessThan(s[4].x);
  });

  it('swings past its place once let go, and is still again within two seconds and a half', () => {
    let least = 0;
    const s = run(run(rest(), { index: 1, x: 60, y: 0 }, 800), null, 2500, (o) => (least = Math.min(least, o[1].x)));
    expect(least).toBeLessThan(-3);
    expect(settled(s)).toBe(true);
  });

  it('pours out of the big drop to its place', () => {
    const start = tucked(drops);
    const [big] = drops;
    // Hidden behind it to begin with.
    drops.slice(1).forEach((d, i) => {
      const o = start[i + 1];
      expect(Math.hypot(d.x + o.x - big.x, d.y + o.y - big.y) + d.r).toBeLessThanOrEqual(big.r + 6);
    });
    let lowest = 0;
    const s = run(start, null, 2800, (o) => (lowest = Math.max(lowest, o[4].y)));
    expect(settled(s)).toBe(true);
    expect(lowest).toBeLessThan(40);
  });

  it('copes with a page that was asleep', () => {
    expect(swing(tucked(drops), null, 60).every((o) => Math.abs(o.y) < 400)).toBe(true);
  });

  it('gives less and less, and only so far', () => {
    expect(give(0, 0, 40)).toEqual({ x: 0, y: 0 });
    expect(give(10, 0, 40).x).toBeGreaterThan(5);
    expect(give(4000, 0, 40).x).toBeLessThan(40);
  });

  it('finds the drop under a finger', () => {
    expect(dropAt(drops, 0, 200)).toBe(0);
    expect(dropAt(drops, drops[2].x, drops[2].y)).toBe(2);
    expect(dropAt(drops, 180, drops[4].y)).toBe(-1);
  });
});

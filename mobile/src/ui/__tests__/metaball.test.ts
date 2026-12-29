import { blendEnds, Circle, domeRadius, Drop, dropPath, fitWord, hanging, joint, jointPath, mix, neckLine, outlines, packSubjects, pair, pillPath, placeBetween, placeUnder, swollen } from '../metaball';

const items = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => ({ key, color: '#000' }));

describe('joints', () => {
  const a: Circle = { x: 0, y: 0, r: 10 };

  it('joins circles that are near and lets go of ones that are not', () => {
    expect(joint(a, { x: 24, y: 0, r: 10 })).not.toBeNull();
    expect(joint(a, { x: 40, y: 0, r: 10 })).toBeNull();
    expect(joint(a, { x: 40, y: 0, r: 10 }, 60)).not.toBeNull();
  });

  it('draws nothing for a circle inside another, or for none at all', () => {
    expect(joint({ x: 0, y: 0, r: 50 }, { x: 5, y: 0, r: 10 })).toBeNull();
    expect(joint(a, { x: 12, y: 0, r: 0 })).toBeNull();
  });

  it('never lets its two sides cross, or breaks into NaN, at any distance or size', () => {
    for (const r of [4, 10, 31, 160, 330]) {
      for (let d = 1; d < 700; d += 3) {
        const j = joint({ x: 0, y: 0, r: 40 }, { x: d, y: 0, r });
        if (!j) continue;
        expect(jointPath(j)).not.toMatch(/NaN|Infinity/);
        for (const p of [j.p1, j.p3, j.h1, j.h3]) expect(p[1]).toBeGreaterThanOrEqual(-0.01);
        for (const p of [j.p2, j.p4, j.h2, j.h4]) expect(p[1]).toBeLessThanOrEqual(0.01);
      }
    }
  });

  it('draws the bar and the field as one closed outline', () => {
    const d = pillPath({ left: 16, right: 240, cy: 42, r: 30, bx: 336, br: 34 });
    expect(d).not.toMatch(/NaN/);
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d.endsWith('Z')).toBe(true);
  });
});

describe('the day', () => {
  it('stretches the big drop when its words need more room, and hangs four from it', () => {
    const d = hanging(items, { top: 100, height: 380, r: 160, scale: 1 });
    expect(d).toHaveLength(5);
    expect(d[0]).toMatchObject({ y: 320, r: 160, stretch: 60 });
    d.slice(1).forEach((x, i) => expect(joint(d[i], x)).not.toBeNull());
  });

  it('keeps the tail joined when it is drawn small', () => {
    const d = hanging(items, { top: 100, height: 260, r: 130, scale: 0.5 });
    d.slice(1).forEach((x, i) => expect(joint(d[i], x)).not.toBeNull());
  });

  it('fills the top of the screen to its corners in practice', () => {
    for (const width of [320, 390, 430]) {
      const [big] = swollen(items, { width, bottom: 480 });
      expect(big.y + big.r).toBeCloseTo(480);
      expect(big.r).toBeGreaterThan(width / 2);
      expect(big.y - big.stretch).toBeLessThanOrEqual(0);
    }
  });

  it('sends a finished drop off the top and lets the next one take its place', () => {
    const before = swollen(items.slice(0, 3), { width: 390, bottom: 480 });
    const after = swollen(items.slice(1, 3), { width: 390, bottom: 480 });
    const [gone, next] = pair(before, after);
    expect(gone.to.key).toBe('a');
    expect(gone.to.y + gone.to.r).toBeLessThan(0);
    expect(next.from.r).toBe(27);
    expect(next.to.r).toBeGreaterThan(300);
  });

  it('brings an undone drop back from above', () => {
    const one = swollen(items.slice(1, 3), { width: 390, bottom: 480 });
    const two = swollen(items.slice(0, 3), { width: 390, bottom: 480 });
    const [back] = pair(one, two);
    expect(back.to.key).toBe('a');
    expect(back.from.y + back.from.r).toBeLessThan(0);
  });

  it('ends exactly where it should', () => {
    const [a, b] = hanging(items, { top: 0, height: 320, r: 160, scale: 1 }) as [Drop, Drop];
    expect(mix(a, { ...b, key: 'a' }, 1)).toEqual({ ...b, key: 'a' });
  });
});

describe('words in a drop', () => {
  it('shrinks for a long word and not for a long title', () => {
    expect(fitWord('Row reduction', 27, 246)).toBe(27);
    expect(fitWord('A title with quite a lot of short words', 27, 246)).toBe(27);
    expect(fitWord('Eigendecomposition', 27, 200)).toBeLessThan(19);
  });

  it.each([
    // How wide each really is in Poppins semibold, against its size.
    ['Programming', 7.123],
    ['Communications', 8.892],
    ['Thermodynamics', 9.04],
    ['momentum', 6.109],
    ['Eigendecomposition', 10.453],
  ])('never breaks %s', (word, width) => {
    for (const room of [126, 150, 200]) expect(fitWord(word, 25, room) * width).toBeLessThanOrEqual(room);
  });
});

describe('subjects', () => {
  const set = [12, 7, 5, 2, 0, 40, 1, 3].map((topics, i) => ({ topics, name: i % 3 ? 'Spanish' : 'Computer architecture' }));

  it.each([280, 342, 600])('fits any number of them in %ipx without touching', (width) => {
    for (let n = 1; n <= set.length; n++) {
      const { circles, height } = packSubjects(set.slice(0, n), width);
      circles.forEach((c, i) => {
        expect(c.x - c.r).toBeGreaterThanOrEqual(-0.01);
        expect(c.x + c.r).toBeLessThanOrEqual(width + 0.01);
        expect(c.y + c.r).toBeLessThanOrEqual(height + 0.01);
        // Their outlines take 9 between them, and there is page to see besides.
        circles.slice(i + 1).forEach((o) => expect(Math.hypot(c.x - o.x, c.y - o.y)).toBeGreaterThan(c.r + o.r + 17));
      });
    }
  });

  it('is empty for none', () => {
    expect(packSubjects([], 342)).toEqual({ circles: [], height: 0 });
  });

  it('outlines a drop until it swells to fill the page', () => {
    const today = { x: 0, y: 270, r: 157 };
    const tail = { x: -30, y: 480, r: 43 };
    expect(outlines([today, tail], 4.5, 375)).toEqual([4.5, 4.5]);
    const r = domeRadius(375);
    const [big, under] = outlines([{ x: 0, y: 200 - r, r }, { x: 0, y: 210, r: 22 }], 4.5, 375);
    expect(big).toBe(0);
    expect(under).toBe(0);
    // One that has floated off takes nothing from the ones it left.
    expect(outlines([{ x: 0, y: -1.6 * r, r }, today], 4.5, 375)[1]).toBe(4.5);
    // It thins evenly, with no step on the way.
    let last = 4.5;
    for (let q = 157; q <= r; q++) {
      const [now] = outlines([{ x: 0, y: 0, r: q }], 4.5, 375);
      expect(last - now).toBeLessThan(0.1);
      last = now;
    }
  });

  it('outlines a joint thinner as it lets go', () => {
    const a = { x: 0, y: 0, r: 60 };
    const at = (x: number) => neckLine(joint(a, { x, y: 0, r: 60 }, undefined, 6)!, 3);
    expect(at(115)).toBe(3);
    expect(at(125.999)).toBeLessThan(0.3);
  });

  it('finds room for one more without touching the others', () => {
    for (const width of [272, 327, 592]) {
      for (let n = 1; n <= 6; n++) {
        const { circles } = packSubjects([9, 4, 3, 0, 20, 1].slice(0, n).map((topics, i) => ({ name: `Subject ${i}`, topics })), width);
        for (const one of [placeUnder(circles, 46, width, n % 2 === 1), placeBetween(circles, 46, width)]) {
          expect(one.x - one.r).toBeGreaterThanOrEqual(-0.01);
          expect(one.x + one.r).toBeLessThanOrEqual(width + 0.01);
          for (const c of circles) expect(Math.hypot(c.x - one.x, c.y - one.y)).toBeGreaterThan(c.r + one.r + 17);
        }
      }
    }
  });
});

it('rests the last small circle in a hollow, as far from one side as the other', () => {
  const [a, b] = [{ x: 100, y: 100, r: 80 }, { x: 290, y: 120, r: 70 }];
  const one = placeBetween([a, b], 40, 400);
  const gap = (c: Circle) => Math.hypot(c.x - one.x, c.y - one.y) - c.r - one.r;
  expect(gap(a)).toBeCloseTo(gap(b));
  expect(one.y).toBeGreaterThan(120);
  // With only one other it is level with it.
  expect(placeBetween([a], 40, 400).y).toBe(a.y);
});

describe('a joint with a stretched drop', () => {
  const a = { x: 0, y: 0, r: 120 };
  const b = { x: 0, y: 190, r: 100 };

  it('is the plain joint when nothing is stretched', () => {
    expect(joint(a, { ...b, stretch: 0 })).toEqual(joint(a, b));
  });

  it('meets the straight sides, running along them', () => {
    const plain = joint(a, b)!;
    const j = joint(a, { ...b, stretch: 80 })!;
    expect(plain.p3[1]).toBeLessThan(b.y);
    for (const [p, h] of [[j.p3, j.h3], [j.p4, j.h4]]) {
      expect(Math.abs(p[0])).toBeCloseTo(100);
      expect(h[0]).toBeCloseTo(p[0]);
    }
    expect(j.p3[0]).toBeCloseTo(-j.p4[0]);
  });
});

it('draws a big drop without a half circle in one arc, which rounding would make jump', () => {
  const d = dropPath({ x: 157.43, y: -240.37, r: 434.26 }, 12);
  const ends = [...d.matchAll(/A\S+ \S+ 0 0 1 (\S+?) ([-\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  expect(ends).toHaveLength(4);
  expect(ends[2]).toEqual([157.43, 193.89]);
});

describe('where two colours meet', () => {
  const a = { x: 0, y: 0, r: 100 };
  const at = (gap: number, r = 20) => ({ x: 0, y: 100 + gap + r, r });
  const length = (b: Circle) => {
    const e = blendEnds(a, b);
    return e.y2 - e.y1;
  };

  it('starts at the edge of the first drop and fills a wide gap', () => {
    expect(blendEnds(a, at(40))).toEqual({ x1: 0, y1: 100, x2: 0, y2: 140 });
  });

  it('stops short of where the next one holds on', () => {
    const one = { x: 0, y: 0, r: 80 };
    const b = { x: 0, y: 170, r: 80 };
    const deep = (next?: Circle) => blendEnds(one, b, next).y2;
    // In a line nothing changes; round a corner it ends before the middle.
    expect(deep({ x: 0, y: 340, r: 80 })).toBeCloseTo(deep());
    expect(deep({ x: 170, y: 170, r: 80 })).toBeLessThan(b.y);
    expect(deep({ x: 170, y: 170, r: 80 })).toBeGreaterThan(b.y - b.r);
  });

  it('is not cut short in practice by the third drop, which waits behind the first', () => {
    const items = ['a', 'b', 'c'].map((key) => ({ key, color: '#000' }));
    const [first, second, third] = swollen(items, { width: 390, bottom: 550 });
    expect(joint(second, third)).toBeNull();
    const free = blendEnds(first, second, third, 0);
    expect(free).toEqual(blendEnds(first, second));
    expect(free.y2 - free.y1).toBeGreaterThan(20);
  });

  it('is never a line, and leaves the far side its own colour', () => {
    for (let gap = 0; gap >= -30; gap--) {
      const shows = gap + 40;
      expect(length(at(gap))).toBeGreaterThan(Math.min(shows * 0.7, 20));
      expect(length(at(gap))).toBeLessThan(shows);
    }
  });

  it('changes evenly while they move', () => {
    for (let gap = -30; gap < 60; gap++) expect(Math.abs(length(at(gap + 1)) - length(at(gap)))).toBeLessThanOrEqual(1.001);
  });
});

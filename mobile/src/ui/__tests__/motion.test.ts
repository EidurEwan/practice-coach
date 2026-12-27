import { Blob, easeInOut, mixBlob, pairBlobs, wobble } from '../motion';

jest.mock('../../theme/theme', () => ({ useTheme: () => ({ reduceMotion: false }) }));

const b = (key: string, y: number): Blob => ({ key, color: '#000', x: 0, y, r: 10 });

describe('blobs that move', () => {
  it('starts and ends exactly in place', () => {
    for (const e of [easeInOut, wobble]) {
      expect(e(0)).toBeCloseTo(0);
      expect(e(1)).toBeCloseTo(1);
    }
    const [p] = pairBlobs([b('a', 0)], [b('a', 50)]);
    expect(mixBlob(p, 0).y).toBe(0);
    expect(mixBlob(p, 1).y).toBe(50);
  });

  it('grows a new one from nothing, or from wherever it is told to', () => {
    expect(pairBlobs([], [b('a', 5)])[0].from).toMatchObject({ y: 5, r: 0 });
    expect(pairBlobs([], [b('a', 5)], { enter: () => ({ y: -40, r: 25 }) })[0].from).toMatchObject({ y: -40, r: 25 });
  });

  it('keeps one that leaves between its old neighbours', () => {
    const list = [b('a', 0), b('b', 20), b('c', 40)];
    const pairs = pairBlobs(list, [list[0], list[2]]);
    expect(pairs.map((p) => [p.to.key, p.leaving])).toEqual([['a', false], ['b', true], ['c', false]]);
    expect(pairs[1].to.r).toBe(0);
    expect(pairBlobs(list, []).map((p) => p.to.key)).toEqual(['a', 'b', 'c']);
  });

  it('never draws a negative size when it overshoots', () => {
    const [p] = pairBlobs([b('a', 0)], []);
    expect(mixBlob(p, 1.1).r).toBe(0);
  });
});

import { iconOpens } from '../drops';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DARK, LIGHT } from '../../theme/tokens';
import { MARK } from '../logo';
import { bounce } from '../motion';
import { dropPath } from '../metaball';
import { SPLASH_AT, SPLASH_SCALE, splashDrops, WORD, WORD_AT } from '../splashShape';

const PAGE = join(__dirname, '../../../public/index.html');
const logo = readFileSync(join(__dirname, '../../../assets/logo.svg'), 'utf8');

/** The drawing the page comes with, from the logo's own file. */
const inPage = () => {
  const inside = logo.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '').replace(/<linearGradient id="l\do".*?<\/linearGradient>/g, '');
  return `<div id="splash" aria-hidden="true"><svg width="1" height="1"><g transform="translate(${SPLASH_AT.x} ${SPLASH_AT.y}) scale(${SPLASH_SCALE})">${inside}</g><path transform="translate(0 ${WORD_AT})" fill="currentColor" d="${WORD}"/></svg></div>`;
};

test('the page has the logo in it, the same as the app draws', () => {
  const found = /<!-- splash -->([\s\S]*)<!-- \/splash -->/;
  if (process.env.SPLASH === 'write') writeFileSync(PAGE, readFileSync(PAGE, 'utf8').replace(found, () => `<!-- splash -->${inPage()}<!-- /splash -->`));
  const page = readFileSync(PAGE, 'utf8');
  expect(found.exec(page)![1]).toBe(inPage());
  for (const d of MARK) expect(page).toContain(dropPath(d, 0));
  for (const c of [LIGHT.bg, LIGHT.tx, DARK.bg, DARK.tx]) expect(page).toContain(c);
});

test('three drops run into one, which stays in the window', () => {
  expect(splashDrops(390, 844, 0).map((d) => d.r)).toEqual(MARK.map((d) => d.r * SPLASH_SCALE));
  const [a, ...rest] = splashDrops(390, 844, 0.999);
  for (const b of rest) expect(Math.hypot(a.x - b.x, a.y - b.y) + b.r).toBeLessThan(a.r);
  const one = splashDrops(390, 844, 1);
  expect(one).toHaveLength(1);
  expect(one[0].x).toBe(195);
});

test('the bounce starts and ends in its place, and goes past it once by a little', () => {
  expect([bounce(-1), bounce(0), bounce(1), bounce(2)]).toEqual([0, 0, 1, 1]);
  expect(bounce(0.999)).toBeCloseTo(1, 3);
  const all = Array.from({ length: 101 }, (_, i) => bounce(i / 100));
  expect(Math.max(...all)).toBeGreaterThan(1.08);
  expect(Math.max(...all)).toBeLessThan(1.18);
});

test('no icon grows with the first drop, and the others come once their drops have settled', () => {
  for (let ms = 0; ms <= 1600; ms += 50) expect(iconOpens(0, ms)).toBe(0);
  expect(iconOpens(1, 400)).toBe(0);
  expect(iconOpens(1, 1250)).toBe(1);
  expect(iconOpens(2, 900)).toBeLessThan(iconOpens(1, 900));
});

import { follow, GUIDE } from '../guide';

describe('the walk around the app', () => {
  it('stays on its stop while that page is open, the last one on Today included', () => {
    GUIDE.forEach((s, i) => expect(follow(i, { name: s.page })).toBe(i));
  });
  it('goes along to a page that is on the way', () => {
    expect(GUIDE[follow(0, { name: 'subjects' })!].title).toBe('Subjects');
    expect(follow(4, { name: 'today' })).toBe(0);
  });
  it('is over once something else is opened, and never starts by itself', () => {
    expect(follow(0, { name: 'session' })).toBeNull();
    expect(follow(5, { name: 'add' })).toBeNull();
    expect(follow(null, { name: 'today' })).toBeNull();
  });
});

import { ICONS } from '../iconPaths';
import { iconFor, iconOf, SUBJECT_ICONS } from '../subjectIcon';

describe('the icon of a subject', () => {
  test.each([
    ['Linear algebra', 'matrix'],
    ['Línuleg algebra', 'matrix'],
    ['Abstract algebra', 'squared'],
    ['Calculus 2', 'integral'],
    ['Stærðfræðigreining I', 'integral'],
    ['Data analysis', 'curve'],
    ['Líkindi og tölfræði', 'curve'],
    ['Strjál stærðfræði', 'graph'],
    ['Stærðfræði', 'maths'],
    ['Maths AA HL', 'maths'],
    ['Physics', 'atom'],
    ['Eðlisfræði', 'atom'],
    ['Lífefnafræði', 'flask'],
    ['Biology', 'leaf'],
    ['Molecular biology', 'dna'],
    ['Forritun', 'code'],
    ['Computer science', 'code'],
    ['Computer architecture', 'chip'],
    ['Gagnasafnsfræði', 'database'],
    ['Physical education', 'dumbbell'],
    ['Spanish', 'speech'],
    ['Íslenska', 'speech'],
    ['Saga', 'columns'],
    ['Something nobody has heard of', 'book'],
    ['', 'book'],
  ])('%s', (name, icon) => expect(iconFor(name)).toBe(icon));

  test('a word inside another is not found', () => {
    expect(iconFor('Cartography')).toBe('globe');
    expect(iconFor('Lawns')).toBe('book');
    expect(iconFor('Single variable')).toBe('book');
  });

  test('one that was picked wins, unless this build does not have it', () => {
    expect(iconOf({ name: 'Physics', icon: 'gear' })).toBe('gear');
    expect(iconOf({ name: 'Physics', icon: null })).toBe('atom');
    expect(iconOf({ name: 'Physics', icon: 'from-a-newer-build' })).toBe('atom');
  });

  test('all of them are drawn, and none is there twice', () => {
    expect(new Set(SUBJECT_ICONS.map((x) => x.icon)).size).toBe(SUBJECT_ICONS.length);
    expect(new Set(SUBJECT_ICONS.map(({ icon }) => JSON.stringify(ICONS[icon]))).size).toBe(SUBJECT_ICONS.length);
  });
});

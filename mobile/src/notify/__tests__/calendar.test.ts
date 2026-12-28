import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DEFAULT_STUDY_TIME, eventFile, eventText, shiftTime, STUDY_TIMES } from '../calendar';

const PUBLIC = join(__dirname, '../../../public');

describe('the study time', () => {
  it('goes by half hours and round at both ends', () => {
    expect([STUDY_TIMES[0], STUDY_TIMES[35]]).toEqual(['06:00', '23:30']);
    expect(STUDY_TIMES).toContain(DEFAULT_STUDY_TIME);
    expect(shiftTime('17:00', 1)).toBe('17:30');
    expect(shiftTime('17:00', -1)).toBe('16:30');
    expect(shiftTime('23:30', 1)).toBe('06:00');
    expect(shiftTime('06:00', -1)).toBe('23:30');
  });

  it('is a daily event with an alert when it starts', () => {
    const text = eventText('19:30');
    for (const line of ['DTSTART:20261228T193000', 'RRULE:FREQ=DAILY', 'TRIGGER:PT0M', 'UID:study-1930@interval']) expect(text.split('\r\n')).toContain(line);
    // The format wants this line end, and lines of 75 at most.
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(Math.max(...text.split('\r\n').map((l) => l.length))).toBeLessThanOrEqual(75);
  });

  it('has a file on the site for every time, and no others', () => {
    if (process.env.STUDY_EVENTS === 'write') {
      if (!existsSync(join(PUBLIC, 'calendar'))) mkdirSync(join(PUBLIC, 'calendar'));
      for (const time of STUDY_TIMES) writeFileSync(join(PUBLIC, eventFile(time)), eventText(time));
    }
    for (const time of STUDY_TIMES) expect(readFileSync(join(PUBLIC, eventFile(time)), 'utf8')).toBe(eventText(time));
    expect(readdirSync(join(PUBLIC, 'calendar'))).toHaveLength(STUDY_TIMES.length);
  });
});

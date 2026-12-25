import { expect, test } from 'vitest';
import { mmss, phaseAt } from '../lib/focusClock';

const room = { focus: 25, rest: 5, started_at: '2026-01-01T00:00:00Z' };
const after = (minutes: number) => phaseAt(room, Date.parse(room.started_at) + minutes * 60000);

test('the room clock moves between focus and break, and repeats', () => {
  expect(after(0)).toMatchObject({ focusing: true, left: 1500 });
  expect(after(24)).toMatchObject({ focusing: true, left: 60 });
  expect(after(25)).toMatchObject({ focusing: false, left: 300 });
  expect(after(30)).toMatchObject({ focusing: true, left: 1500 });
  expect(after(-5)).toMatchObject({ focusing: false }); // a device clock that is slow
});

test('time left reads as minutes and seconds', () => {
  expect([mmss(1500), mmss(65), mmss(0)]).toEqual(['25:00', '01:05', '00:00']);
});

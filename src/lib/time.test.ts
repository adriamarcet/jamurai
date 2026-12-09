import { formatClock } from './time';

it('formats clock times', () => {
  expect(formatClock(0)).toBe('0:00');
  expect(formatClock(5.9)).toBe('0:05');
  expect(formatClock(185)).toBe('3:05');
  expect(formatClock(3723)).toBe('1:02:03');
});

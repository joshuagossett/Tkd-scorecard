import { describe, expect, it } from 'vitest';
import { clockSeconds, formatClock } from '../clock';

describe('formatClock', () => {
  it('shows minutes and seconds', () => {
    expect(formatClock(120000)).toBe('2:00');
    expect(formatClock(65000)).toBe('1:05');
    expect(formatClock(9000)).toBe('0:09');
    expect(formatClock(0)).toBe('0:00');
  });
  it('rounds up so the full time stays on screen until a whole second has passed', () => {
    expect(formatClock(119900)).toBe('2:00');
    expect(formatClock(59100)).toBe('1:00');
    expect(formatClock(100)).toBe('0:01');
  });
  it('never goes below zero', () => {
    expect(formatClock(-500)).toBe('0:00');
  });
});

describe('clockSeconds', () => {
  it('turns typed minutes and seconds into seconds', () => {
    expect(clockSeconds('1', '30')).toBe(90);
    expect(clockSeconds('2', '00')).toBe(120);
    expect(clockSeconds('0', '45')).toBe(45);
  });
  it('treats blanks and junk as zero and keeps seconds under 60', () => {
    expect(clockSeconds('', '')).toBe(0);
    expect(clockSeconds('abc', '9')).toBe(9);
    expect(clockSeconds('1', '75')).toBe(119);
    expect(clockSeconds('-3', '10')).toBe(10);
  });
});

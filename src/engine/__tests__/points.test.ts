import { describe, expect, it } from 'vitest';
import { pointsFor, pointsTable } from '../points';

describe('class points (2026-27 rules)', () => {
  it('uses the published 1st/2nd/3rd for each class', () => {
    expect(pointsTable('AAA', 10)).toEqual([20, 15, 10]);
    expect(pointsTable('AA', 10)).toEqual([15, 10, 8]);
    expect(pointsTable('A+', 10)).toEqual([12, 8, 4]);
    expect(pointsTable('A', 10)).toEqual([8, 5, 2]);
    expect(pointsTable('B', 10)).toEqual([5, 3, 1]);
    expect(pointsTable('C', 10)).toEqual([3, 2, 1]);
  });

  it('gives full points to A+, A, B, AA and AAA regardless of ring size', () => {
    for (const cls of ['AAA', 'AA', 'A+', 'A', 'B'] as const) {
      expect(pointsTable(cls, 2)).toEqual(pointsTable(cls, 20));
    }
    expect(pointsFor('A+', 1, 3)).toBe(12);
  });

  it('reduces Class C points for rings under 5 and gives none under 3', () => {
    expect(pointsTable('C', 5)).toEqual([3, 2, 1]);
    expect(pointsTable('C', 4)).toEqual([2, 1, 0]);
    expect(pointsTable('C', 3)).toEqual([1, 0, 0]);
    expect(pointsTable('C', 2)).toEqual([0, 0, 0]);
    expect(pointsTable('C', 1)).toEqual([0, 0, 0]);
  });

  it('only places 1-3 earn points', () => {
    expect(pointsFor('A+', 4, 20)).toBe(0);
    expect(pointsFor('A+', null, 20)).toBe(0);
    expect(pointsFor('A+', 3, 20)).toBe(4);
  });

  it('supports a hand-entered override and recreational divisions', () => {
    expect(pointsFor('C', 1, 2, { override: [3, 2, 1] })).toBe(3);
    expect(pointsFor('A+', 1, 10, { earnsPoints: false })).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { shareOf } from '../src/pages/game/thread-bars.js';

describe('the bar of a thread', () => {
  it('starts empty, never goes back, and is full at the end', () => {
    const matches = 50;
    // One thread takes a match in three, and two others the rest.
    const shares = Array.from({ length: matches + 1 }, (_item, done) =>
      shareOf(Math.floor(done / 3), matches - done, 3),
    );
    expect(shares[0]).toBe(0);
    expect(shares.at(-1)).toBe(1);
    expect(shares).toEqual(shares.toSorted((a, b) => a - b));
  });
});

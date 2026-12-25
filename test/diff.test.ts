import { describe, expect, it } from 'vitest';
import { describeChange } from '../src/main/agent/diff.js';

const show = (before: string | null, after: string | null) =>
  describeChange('a.ts', before, after).lines.map(({ kind, text, number }) =>
    `${{ same: ' ', added: '+', removed: '-', gap: '~' }[kind]}${number ?? ''} ${text}`.trimEnd(),
  );

describe('the lines of a change', () => {
  it('shows what changed, with a few lines around it', () => {
    const before = Array.from({ length: 20 }, (_, index) => `line ${index + 1}`);
    const after = before.with(9, 'other').toSpliced(12, 0, 'more');
    expect(
      show(before.join('\n'), after.join('\n')).filter((line) => !line.startsWith('~')),
    ).toEqual([
      ' 7 line 7',
      ' 8 line 8',
      ' 9 line 9',
      '-10 line 10',
      '+10 other',
      ' 11 line 11',
      ' 12 line 12',
      '+13 more',
      ' 14 line 13',
      ' 15 line 14',
      ' 16 line 15',
    ]);
  });

  it('counts a new file and a deleted one', () => {
    expect(describeChange('a.ts', null, 'a\nb\n')).toMatchObject({
      kind: 'added',
      added: 2,
      removed: 0,
    });
    expect(describeChange('a.ts', 'a\nb\n', null)).toMatchObject({
      kind: 'deleted',
      added: 0,
      removed: 2,
    });
  });
});

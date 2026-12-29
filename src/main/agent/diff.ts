import type { DiffLine, FileChange } from '../../shared/work.js';

/** How many unchanged lines show around a change. */
const AROUND = 3;
/** Above this, the lines in the middle count as replaced. Comparing them would take too long. */
const MOST_CELLS = 4_000_000;

const linesOf = (text: string) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'));

/** Describes a change of a text file. `null` stands for no file. */
export function describeChange(
  path: string,
  before: string | null,
  after: string | null,
): Omit<FileChange, 'summary'> {
  const all = compareLines(linesOf(before ?? ''), linesOf(after ?? ''));
  const count = (kind: DiffLine['kind']) => all.filter((line) => line.kind === kind).length;
  return {
    path,
    kind: before === null ? 'added' : after === null ? 'deleted' : 'changed',
    added: count('added'),
    removed: count('removed'),
    lines: onlyAround(all),
  };
}

function compareLines(before: readonly string[], after: readonly string[]): DiffLine[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }
  const same = (from: number, to: number): DiffLine[] =>
    after.slice(from, to).map((text, index) => ({ kind: 'same', text, number: from + index + 1 }));
  return [
    ...same(0, start),
    ...compareMiddle(
      before.slice(start, before.length - end),
      after.slice(start, after.length - end),
      start,
    ),
    ...same(after.length - end, after.length),
  ];
}

/** The longest common lines stay, and all others were removed or added. */
function compareMiddle(a: readonly string[], b: readonly string[], offset: number): DiffLine[] {
  const removed = (index: number): DiffLine => ({
    kind: 'removed',
    text: a[index] ?? '',
    number: offset + index + 1,
  });
  const added = (index: number): DiffLine => ({
    kind: 'added',
    text: b[index] ?? '',
    number: offset + index + 1,
  });
  if (a.length * b.length > MOST_CELLS) {
    return [...a.map((_, index) => removed(index)), ...b.map((_, index) => added(index))];
  }
  const width = b.length + 1;
  /** How many lines are common from line `i` of `a` and line `j` of `b` on. */
  const common = new Uint32Array((a.length + 1) * width);
  const at = (i: number, j: number) => common[i * width + j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] =
        a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: 'same', text: b[j] ?? '', number: offset + j + 1 });
      i++;
      j++;
    } else if (i < a.length && (j === b.length || at(i + 1, j) >= at(i, j + 1))) {
      lines.push(removed(i++));
    } else {
      lines.push(added(j++));
    }
  }
  return lines;
}

/** Leaves out the unchanged lines that are far from every change. */
function onlyAround(lines: readonly DiffLine[]): DiffLine[] {
  const near = new Set<number>();
  lines.forEach(({ kind }, index) => {
    if (kind === 'same') return;
    for (let other = index - AROUND; other <= index + AROUND; other++) near.add(other);
  });
  const shown: DiffLine[] = [];
  lines.forEach((line, index) => {
    if (near.has(index)) shown.push(line);
    else if (index === 0 || near.has(index - 1))
      shown.push({ kind: 'gap', text: '', number: null });
  });
  return shown;
}

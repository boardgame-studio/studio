import type { MetricInfo, SimulationReport, ViewSource } from '@boardgame-studio/runtime-batch';
import { viewOfSimulation } from '@boardgame-studio/runtime-batch';

/** One number of two results. */
export interface ComparedRow {
  readonly name: string;
  /** A share is from 0 to 1. */
  readonly kind: 'share' | 'number';
  /** `null` where there is nothing to measure. */
  readonly values: readonly [number | null, number | null];
  /** Whether the second is really higher or lower, or whether chance could explain it. */
  readonly verdict: 'higher' | 'lower' | 'unclear';
}

export interface ComparedGroup {
  readonly title: string;
  readonly rows: readonly ComparedRow[];
}

/** The parts of a result that can be compared. */
export type Comparable = Pick<ViewSource, 'summary' | 'metrics' | 'seats'> & {
  /** The bots, when they played every seat equally and differ; else a rate says nothing of them. */
  readonly bots: readonly string[];
};

/** A page has many numbers, so a difference counts when chance gives it once in 100 times. */
const Z = 2.576;
/** Fewer matches than this say nothing. */
const FEWEST = 20;
const TIE = 1e-9;

export function comparableOf(report: SimulationReport): Comparable {
  const { summary, metrics, seats, bots, mixed, rotated } = viewOfSimulation(report);
  return { summary, metrics, seats, bots: mixed && rotated ? bots : [] };
}

/**
 * Compares two results of a game, such as of two builds. A metric is left out when its version
 * differs, because then it means something else.
 */
export function compare(first: Comparable, second: Comparable): ComparedGroup[] {
  const a = first.summary;
  const b = second.summary;
  const wins: ComparedRow[] = [];
  if (first.seats.length === second.seats.length) {
    first.seats.forEach((name, seat) => {
      const row = winsRow(name, a.seats[seat], b.seats[seat]);
      if (row !== null) wins.push(row);
    });
  }
  first.bots.forEach((name, bot) => {
    const other = second.bots.indexOf(name);
    const row = other < 0 ? null : winsRow(name, a.bots[bot], b.bots[other]);
    if (row !== null) wins.push(row);
  });

  const endings = (
    [
      ['Without a winner', 'withoutWinner'],
      ['Stopped by the limit of commands', 'unfinished'],
      ['Failed', 'failed'],
    ] as const
  ).flatMap(([name, key]) =>
    a.endings[key] + b.endings[key] === 0
      ? []
      : [shareRow(name, [a.endings[key], a.matches], [b.endings[key], b.matches])],
  );

  const platform: ComparedRow[] = [];
  const game: ComparedRow[] = [];
  for (const metric of first.metrics) {
    const same = second.metrics.find(
      ({ id, version }) => id === metric.id && version === metric.version,
    );
    if (same === undefined) continue;
    (metric.source === 'game' ? game : platform).push(...metricRows(metric, first, second));
  }
  return [
    { title: 'How often each wins', rows: wins },
    { title: 'How matches end', rows: endings },
    { title: 'Averages', rows: platform },
    { title: 'What the game tracks', rows: game },
  ].filter(({ rows }) => rows.length > 0);
}

type Wins = Comparable['summary']['seats'][number];

function winsRow(name: string, a: Wins | undefined, b: Wins | undefined): ComparedRow | null {
  if (a === undefined || b === undefined || a.played + b.played === 0) return null;
  return shareRow(name, [a.wins, a.played], [b.wins, b.played]);
}

function metricRows(metric: MetricInfo, first: Comparable, second: Comparable): ComparedRow[] {
  const one = first.summary.distributions.find((item) => item.metric === metric.id)?.all ?? null;
  const two = second.summary.distributions.find((item) => item.metric === metric.id)?.all ?? null;
  if (one !== null || two !== null) {
    return [
      {
        name: metric.name,
        kind: 'number',
        values: [one?.mean ?? null, two?.mean ?? null],
        verdict:
          one === null || two === null
            ? 'unclear'
            : verdictOfMeans(
                { ...one, count: Math.min(one.count, first.summary.matches) },
                { ...two, count: Math.min(two.count, second.summary.matches) },
              ),
      },
    ];
  }
  // Yes and no, and words: the share of each.
  const before = first.summary.words.find((item) => item.metric === metric.id)?.rows ?? [];
  const after = second.summary.words.find((item) => item.metric === metric.id)?.rows ?? [];
  // One of the two says all of a yes or no.
  const words = [...new Set([...before, ...after].map(({ word }) => word))].filter(
    (word) => metric.kind !== 'flag' || /^(yes|true)$/i.test(word),
  );
  const total = (rows: typeof before) => rows.reduce((sum, { count }) => sum + count, 0);
  const count = (rows: typeof before, word: string) =>
    rows.find((row) => row.word === word)?.count ?? 0;
  return words.map((word) =>
    shareRow(
      metric.kind === 'flag' ? metric.name : `${metric.name}: ${word}`,
      [count(before, word), total(before), first.summary.matches],
      [count(after, word), total(after), second.summary.matches],
    ),
  );
}

/** How many of how many. The players of one match are not independent, so `matches` can be lower. */
type Share = readonly [count: number, total: number, matches?: number];

function shareRow(name: string, a: Share, b: Share): ComparedRow {
  const rate = ([count, total]: Share) => (total === 0 ? null : count / total);
  const values: [number | null, number | null] = [rate(a), rate(b)];
  const [one, two] = values;
  if (one === null || two === null) return { name, kind: 'share', values, verdict: 'unclear' };
  // One more of each keeps the range honest near 0% and 100% (Agresti and Caffo).
  const smooth = (value: number, [, total, matches = total]: Share) => {
    const count = Math.min(total, matches);
    const p = (value * count + 1) / (count + 2);
    return { p, spread: (p * (1 - p)) / (count + 2), count };
  };
  const [x, y] = [smooth(one, a), smooth(two, b)];
  const spread = Math.sqrt(x.spread + y.spread);
  const verdict = verdictOf(y.p - x.p, spread, Math.min(x.count, y.count));
  return { name, kind: 'share', values, verdict };
}

interface Mean {
  readonly mean: number;
  readonly deviation: number;
  readonly count: number;
}

function verdictOfMeans(a: Mean, b: Mean): ComparedRow['verdict'] {
  const spread = Math.sqrt(a.deviation ** 2 / a.count + b.deviation ** 2 / b.count);
  return verdictOf(b.mean - a.mean, spread, Math.min(a.count, b.count));
}

function verdictOf(difference: number, spread: number, count: number): ComparedRow['verdict'] {
  if (count < FEWEST || Math.abs(difference) <= Math.max(TIE, Z * spread)) return 'unclear';
  return difference > 0 ? 'higher' : 'lower';
}

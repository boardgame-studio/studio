export function plural(count: number, noun: string, many = `${noun}s`): string {
  return `${number(count)} ${count === 1 ? noun : many}`;
}

export const number = (value: number) => value.toLocaleString('en', { maximumFractionDigits: 2 });

/** An ISO date in the words of the designer's computer. */
export const time = (at: string) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** A time in at most two units, such as "640 ms", "4.2 s" or "3 min 10 s". */
export function duration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 59_950) return `${(ms / 1000).toFixed(1)} s`;
  const seconds = Math.round(ms / 1000);
  const [big, small, units] =
    seconds < 3600
      ? [Math.floor(seconds / 60), seconds % 60, ['min', 's']]
      : [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), ['h', 'min']];
  return small === 0 ? `${big} ${units[0]}` : `${big} ${units[0]} ${small} ${units[1]}`;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Why something cannot start now. */
export const BUSY = 'Something runs here. Wait for it, or cancel it.';

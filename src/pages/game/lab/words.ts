import type { SimulationInfo } from '@boardgame-studio/studio-protocol';

/** `easy against hard`, or `4 × easy`. */
export function botsText(names: readonly string[]): string {
  const [first = ''] = names;
  return names.every((name) => name === first)
    ? `${names.length} × ${first}`
    : names.join(' against ');
}

/** The name that the designer gave to a result, or its bots. */
export const nameOf = ({ title, bots }: Pick<SimulationInfo, 'title' | 'bots'>) =>
  title ?? botsText(bots);

export const keyOf = ({ version, name }: Pick<SimulationInfo, 'version' | 'name'>) =>
  `${version}/${name}`;

/** The versions of some results, the newest first. */
export const versionsOf = (results: readonly Pick<SimulationInfo, 'version'>[]) =>
  [...new Set(results.map(({ version }) => version))].sort((a, b) =>
    b.localeCompare(a, 'en', { numeric: true }),
  );

import type { SimulationInfo } from '@boardgame-studio/studio-protocol';

/** `easy against hard`, or `4 × easy`. */
export function botsText(names: readonly string[]): string {
  const [first = ''] = names;
  return names.every((name) => name === first)
    ? `${names.length} × ${first}`
    : names.join(' against ');
}

export const keyOf = ({ version, name }: Pick<SimulationInfo, 'version' | 'name'>) =>
  `${version}/${name}`;

import { useBuildChoice, useGameApi } from '@boardgame-studio/studio-pages';
import { useEffect, useMemo, useState } from 'react';
import { writeReference, type ReferenceKind } from '../../../shared/references.js';
import { plural, time } from '../../ui/words.js';
import { read, work } from '../bridge.js';
import { botsText, keyOf } from '../lab/words.js';
import type { Suggestion } from './suggest.js';

const offer = (kind: ReferenceKind, target: string, title: string, detail: string): Suggestion => ({
  kind,
  text: writeReference({ kind, target, at: null }),
  title,
  detail,
});

/** Everything that a message can refer to. It is read again each time that the menu opens. */
export function useThings(isOpen: boolean): readonly Suggestion[] {
  const api = useGameApi();
  const { builds } = useBuildChoice();
  const [things, setThings] = useState<readonly Suggestion[]>([]);
  useEffect(() => {
    if (!isOpen) return;
    let isWanted = true;
    const matchesOf = async (kind: 'playtest' | 'save') =>
      (await (kind === 'save' ? api.saves : api.playtests).list()).map((match) =>
        offer(
          kind,
          keyOf(match),
          kind === 'save' ? match.name : time(match.savedAt),
          `Version ${match.version}, ${match.seats.map(({ name }) => name).join(', ')}, ${plural(match.moves, 'move')}`,
        ),
      );
    const lists = [
      read(work.listFiles()).then((files) =>
        files.map(({ path }) => offer('file', path, path.split('/').at(-1) ?? path, path)),
      ),
      api.simulations
        .list()
        .then((results) =>
          results.map((info) =>
            offer(
              'sim',
              keyOf(info),
              botsText(info.bots),
              `Version ${info.version}, ${plural(info.matches, 'match', 'matches')}, ${time(info.savedAt)}`,
            ),
          ),
        ),
      matchesOf('playtest'),
      matchesOf('save'),
    ];
    // One list that cannot be read does not hide the others.
    void Promise.allSettled(lists).then((all) => {
      if (!isWanted) return;
      setThings(all.flatMap((list) => (list.status === 'fulfilled' ? list.value : [])));
    });
    return () => {
      isWanted = false;
    };
  }, [isOpen, api]);
  return useMemo(
    () => [
      ...things,
      ...builds.map(({ version, builtAt }) =>
        offer('build', version, version, `Built ${time(builtAt)}`),
      ),
    ],
    [things, builds],
  );
}

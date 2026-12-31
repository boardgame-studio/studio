import {
  fitAnalytics,
  parseReport,
  type AnalyticsSettings,
  type SimulationReport,
} from '@boardgame-studio/runtime-batch';
import { useGameApi } from '@boardgame-studio/studio-pages';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { messageOf } from '../../ui/words.js';
import { task, useTask } from '../tasks.js';
import { Store, useStore } from '../../ui/store.js';
import { keyOf } from './words.js';

/** The results in the folder of the game, the newest first. They come again after each task. */
export function useResults() {
  const api = useGameApi();
  const [results, setResults] = useState<readonly SimulationInfo[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const status = useTask('simulate', 'upload-result')?.status;
  const names = useStore(namings);
  const load = useCallback(
    () =>
      api.simulations.list().then(setResults, (error: unknown) => {
        setProblem(messageOf(error));
      }),
    [api],
  );
  useEffect(() => {
    if (status !== 'running') void load();
  }, [load, status, names]);
  return { results, problem, load };
}

/** Grows each time that a new result got its name. */
const namings = new Store(0);
/** The last task whose result got its name, by its `id`. */
let named = 0;

/** Gives a new result the name that the designer chose before it started, on whatever page they are. */
export function useNaming(): void {
  const api = useGameApi();
  const last = useStore(task);
  useEffect(() => {
    if (last?.request.kind !== 'simulate' || last.status === 'running' || last.id === named) return;
    const { result, id } = last;
    const { title } = last.request;
    if (title === null || result === null) return;
    named = id;
    api.simulations.rename(result, title).then(
      () => {
        namings.set(namings.get() + 1);
      },
      (error: unknown) => {
        toast.error(`The result has no name: ${messageOf(error)}`);
      },
    );
  }, [api, last]);
}

export interface Result {
  readonly report: SimulationReport;
  readonly analytics: AnalyticsSettings | undefined;
  /** What `analytics.json` names and this build does not measure: the file can be newer. */
  readonly missing: readonly string[];
  /** What is wrong with `analytics.json`. */
  readonly problem: string | null;
}

/** Reads a result. A text says why it cannot be read, and `null` that it still loads. */
export function useResult(info: Pick<SimulationInfo, 'version' | 'name'> | null) {
  const api = useGameApi();
  const [result, setResult] = useState<{ key: string; value: Result | string } | null>(null);
  const key = info && keyOf(info);
  useEffect(() => {
    if (!info || key === null) return;
    let isActive = true;
    void api.simulations
      .read(info)
      .then(({ report: json, analytics: settings }): Result => {
        const report = parseReport(json);
        if (settings === null) return { report, analytics: undefined, missing: [], problem: null };
        try {
          const { settings: analytics, missing } = fitAnalytics(settings, report.metrics);
          return { report, analytics, missing, problem: null };
        } catch (error) {
          return { report, analytics: undefined, missing: [], problem: messageOf(error) };
        }
      })
      .catch(messageOf)
      .then((value) => {
        if (isActive) setResult({ key, value });
      });
    return () => {
      isActive = false;
    };
    // The list comes again after each task, and the result stays the same.
  }, [api, key]);
  return result?.key === key ? result.value : null;
}

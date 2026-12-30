import { z } from '@boardgame-studio/sdk';
import {
  getPlatformAddress,
  readManifest,
  type SettingsStore,
} from '@boardgame-studio/studio-project';
import type { PlatformReports } from '../../shared/work.js';
import { askPlatform, type SignIn } from './sign-in.js';

const chosenSchema = z.object({
  build: z.int().positive().nullable(),
  who: z.enum(['people', 'bots']).nullable(),
});

/** What the page needs to draw anything. The platform makes the rest, for its own page too. */
const answerSchema = z.looseObject({
  count: z.number(),
  selected: z.looseObject({ matches: z.number() }),
  builds: z.array(z.looseObject({ build: z.number() })),
  reports: z.array(z.looseObject({ matchId: z.string() })),
  charts: z.looseObject({ matches: z.number(), sections: z.array(z.unknown()) }),
  metrics: z.array(z.looseObject({ id: z.string() })),
  names: z.record(z.string(), z.string()),
});

/** Asks the platform how the matches of a game went. Gives `null` when nobody is signed in. */
export async function readReports(
  folder: string,
  settings: SettingsStore,
  signIn: SignIn,
  value: unknown,
): Promise<PlatformReports | null> {
  const { build, who } = chosenSchema.parse(value);
  const token = await signIn.token();
  const { id } = readManifest(folder);
  if (token === null || id === undefined) return null;
  const query = new URLSearchParams({
    ...(build !== null && { build: String(build) }),
    ...(who !== null && { who }),
  }).toString();
  const answer = await askPlatform(
    getPlatformAddress(settings),
    `uploads/games/${encodeURIComponent(id)}/reports${query === '' ? '' : `?${query}`}`,
    token,
    answerSchema,
  );
  return answer as unknown as PlatformReports;
}

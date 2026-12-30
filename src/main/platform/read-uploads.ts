import { statSync } from 'node:fs';
import path from 'node:path';
import { BUNDLE_MANIFEST, z } from '@boardgame-studio/sdk';
import {
  getPlatformAddress,
  getVersionFolder,
  listBuilds,
  MANIFEST,
  readInside,
  type SettingsStore,
} from '@boardgame-studio/studio-project';
import type { Uploads } from '../../shared/work.js';
import { listOutputs } from '../agent/outputs.js';
import { askPlatform, type SignIn } from './sign-in.js';

const MOST_BYTES = 100_000_000;

const page = z.string().startsWith('/');
const answerSchema = z.object({
  page: page.nullable(),
  builds: z.array(
    z.object({ version: z.string(), contentHash: z.string(), isRelease: z.boolean() }),
  ),
  results: z.array(z.object({ startedAt: z.number(), page })),
});
const gameSchema = z.object({ id: z.string() });
const buildSchema = z.object({ contentHash: z.string() });
const reportSchema = z.object({
  createdAt: z.string(),
  game: z.object({ contentHash: z.string().nullable() }),
});
type ReportStart = z.infer<typeof reportSchema>;

/**
 * Finds out which builds and results of a game are on the platform. Gives `null` when nobody is
 * signed in. A build is the same when its files are, and a result when it started at the same time.
 */
export function createReadUploads(
  folder: string,
  settings: SettingsStore,
  signIn: SignIn,
): () => Promise<Uploads | null> {
  /** A result does not change, and is large. By its path and time. */
  const reports = new Map<string, ReportStart | null>();
  const read = async <T>(file: string, schema: z.ZodType<T>): Promise<T | null> => {
    try {
      const bytes = await readInside(folder, path.relative(folder, file), MOST_BYTES);
      return schema.safeParse(JSON.parse(bytes?.toString() ?? 'null')).data ?? null;
    } catch {
      // A damaged file is not on the platform either.
      return null;
    }
  };

  return async () => {
    await signIn.refresh();
    const token = await signIn.token();
    const game = await read(path.join(folder, MANIFEST), gameSchema);
    if (token === null || game === null) return null;
    const platform = getPlatformAddress(settings);
    const there = await askPlatform(
      platform,
      `uploads/games/${encodeURIComponent(game.id)}`,
      token,
      answerSchema,
    );

    const builds: Record<string, Uploads['builds'][string]> = {};
    for (const { version } of listBuilds(folder)) {
      const file = path.join(getVersionFolder(folder, version), 'build', BUNDLE_MANIFEST);
      const build = await read(file, buildSchema);
      const same = there.builds.find(({ contentHash }) => contentHash === build?.contentHash);
      if (same) builds[version] = same.isRelease ? 'released' : 'uploaded';
      else if (there.builds.some((other) => other.version === version)) builds[version] = 'other';
    }

    const results: Record<string, Uploads['results'][string]> = {};
    for (const { version, name } of listOutputs(folder, 'simulations')) {
      const file = path.join(getVersionFolder(folder, version), 'simulations', `${name}.json`);
      const key = `${file} ${statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0}`;
      const report = reports.get(key) ?? (await read(file, reportSchema));
      reports.set(key, report);
      if (report === null) continue;
      const startedAt = Date.parse(report.createdAt);
      const same = there.results.find((result) => result.startedAt === startedAt);
      results[`${version}/${name}`] = {
        page: same ? `${platform}${same.page}` : null,
        needsBuild: !there.builds.some(
          ({ contentHash }) => contentHash === report.game.contentHash,
        ),
      };
    }
    return {
      page: there.page === null ? null : `${platform}${there.page}`,
      isReleased: there.builds.some(({ isRelease }) => isRelease),
      builds,
      results,
    };
  };
}

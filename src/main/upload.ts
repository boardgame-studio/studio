import path from 'node:path';
import {
  getPlatformAddress,
  getVersionFolder,
  isUploadKey,
  packBuild,
  Problem,
  readInside,
  sendBuild,
  sendReport,
  type SettingsStore,
} from '@boardgame-studio/studio-project';
import type { TaskRequest } from '../shared/work.js';
import type { Keys } from './keys.js';

export type UploadRequest = Extract<TaskRequest, { kind: `upload-${string}` }>;

export interface Uploaded {
  /** Its page on the platform. */
  readonly page: string;
  /** For the designer. */
  readonly text: string;
}

export type Upload = (request: UploadRequest, signal: AbortSignal) => Promise<Uploaded>;

/** A report has a few megabytes. This only keeps a wrong file from filling the memory. */
const MOST_REPORT_BYTES = 100_000_000;

/**
 * Sends builds and results of a game to the platform. The app does this itself: no code of the game
 * runs, and none gets the key. What a game wrote is only read, and only in its own folder.
 */
export function createUpload(folder: string, settings: SettingsStore, keys: Keys): Upload {
  return async (request, signal) => {
    const key = await keys.read('platform');
    if (key === null) {
      throw new Problem(
        'There is no upload key. Make one on the platform, and paste it in Settings.',
      );
    }
    if (!isUploadKey(key)) throw new Problem('The upload key is not valid. Paste it in Settings.');
    const platform = { url: getPlatformAddress(settings), key };
    const place = getVersionFolder(folder, request.version);

    if (request.kind === 'upload-build') {
      const packed = await packBuild(folder, path.join(place, 'build'), folder);
      const { page, build, created } = await sendBuild(platform, packed, signal);
      const text = created
        ? `Uploaded ${packed.manifest.name} ${build.version}. Your code stays on this computer. Only you see the build until you release it there.`
        : `The platform has this build already, as ${build.version}.`;
      return { page, text };
    }
    const file = path.join(place, 'simulations', `${request.name}.json`);
    const bytes = await readInside(folder, path.relative(folder, file), MOST_REPORT_BYTES);
    if (bytes === null) throw new Problem('This result is no longer there.');
    const { page, created } = await sendReport(platform, readReport(bytes), signal);
    return { page, text: created ? 'Uploaded.' : 'The platform has this result already.' };
  };
}

function readReport(bytes: Buffer): unknown {
  try {
    return JSON.parse(bytes.toString());
  } catch {
    throw new Problem('This result is damaged, so it was not sent.');
  }
}

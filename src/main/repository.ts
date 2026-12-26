import { existsSync } from 'node:fs';
import path from 'node:path';

/** Files with secrets. The agent and the programs of a game never see them. */
export const SECRET =
  /(?:^|\/)(?:\.env[^/]*|\.npmrc|\.netrc|id_[^/]+|[^/]+\.(?:pem|key|p12|pfx))$/i;
/** What the build and the tests of a game read above its folder, in a repository with several games. */
export const SHARED =
  /^(?:package\.json|pnpm-workspace\.yaml|tsconfig[\w.-]*\.json|vite(?:st)?\.config\.[mc]?[jt]s)$/;

/** The root of the repository with the packages of the game, or the folder of the game itself. */
export function findRoot(folder: string): string {
  for (let at = folder; ; at = path.dirname(at)) {
    if (existsSync(path.join(at, 'pnpm-workspace.yaml'))) return at;
    if (path.dirname(at) === at || existsSync(path.join(at, '.git'))) return folder;
  }
}

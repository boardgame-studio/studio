import type { ProfileBridge } from '../../shared/bridge.js';
import type { Reply } from '../../shared/work.js';

/** What every page can ask, whether it is the list or a game. */
export const { studio: profile } = window as unknown as { readonly studio: ProfileBridge };

/** Another program changed a file since the Studio read it. */
export class Conflict extends Error {}

/** Reads an answer of the main process. Throws its problem. */
export async function read<T>(reply: Promise<Reply<T>>): Promise<T> {
  const answer = await reply;
  if (answer.ok) return answer.value;
  throw answer.isConflict ? new Conflict(answer.problem) : new Error(answer.problem);
}

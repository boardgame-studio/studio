import type { GameBridge } from '../../shared/bridge.js';
import type { Reply, WorkBridge } from '../../shared/work.js';

export const { studio } = window as unknown as { readonly studio: GameBridge };
export const work: WorkBridge = studio.work;

/** Another program changed a file since the Studio read it. */
export class Conflict extends Error {}

/** Reads an answer of the main process. Throws its problem. */
export async function read<T>(reply: Promise<Reply<T>>): Promise<T> {
  const answer = await reply;
  if (answer.ok) return answer.value;
  throw answer.isConflict ? new Conflict(answer.problem) : new Error(answer.problem);
}

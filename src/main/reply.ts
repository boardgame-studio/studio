import { Problem } from '@boardgame-studio/studio-project';
import type { WebContents } from 'electron';
import type { Reply } from '../shared/work.js';

/** A file is not what the page thinks it is, because another program changed it. */
export class Conflict extends Problem {}

/**
 * Answers a question of the page around a game. An error would lose its words on the way, so the
 * answer has them. The page of the game itself gets nothing.
 */
export function answer(
  contents: WebContents,
  channel: string,
  action: (...values: unknown[]) => unknown,
): void {
  contents.ipc.handle(channel, async (event, ...values: unknown[]): Promise<Reply<unknown>> => {
    if (event.senderFrame !== contents.mainFrame) return { ok: false, problem: 'Not allowed.' };
    try {
      return { ok: true, value: await action(...values) };
    } catch (error) {
      if (!(error instanceof Problem)) console.error(error);
      return {
        ok: false,
        problem: error instanceof Error ? error.message : String(error),
        ...(error instanceof Conflict && { isConflict: true }),
      };
    }
  });
}

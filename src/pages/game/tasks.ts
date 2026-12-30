import type { Task, TaskRequest } from '../../shared/work.js';
import { messageOf } from '../ui/words.js';
import { read, work } from './bridge.js';
import { code } from './code/code-store.js';
import { Store, useStore } from '../ui/store.js';

/** What runs for the game, or ran last. It goes on while another page shows. */
export const task = new Store<Task | null>(null);
work.onTask(task.set);
void read(work.readTask()).then((last) => {
  if (task.get() === null) task.set(last);
});

/** The last task when it is of one of these kinds. */
export function useTask(...kinds: readonly TaskRequest['kind'][]): Task | null {
  const last = useStore(task);
  return last && kinds.includes(last.request.kind) ? last : null;
}

export const useIsRunning = () => useStore(task)?.status === 'running';

/** Saves the code, and starts a task. Gives what is wrong, or `null` when it runs. */
export async function startTask(request: TaskRequest): Promise<string | null> {
  if (!(await code.get().save())) return 'Your code could not be saved, so nothing was started.';
  try {
    await read(work.startTask(request));
    return null;
  } catch (error) {
    return messageOf(error);
  }
}

export const cancelTask = () => void work.cancelTask();

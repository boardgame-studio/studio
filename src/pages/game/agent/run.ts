import { toast } from 'sonner';
import type { Reply } from '../../../shared/work.js';
import { messageOf } from '../../ui/words.js';
import { read } from '../bridge.js';

/** Does something, and says why when it does not work. */
export const run = (reply: Promise<Reply<null>>) => {
  read(reply).catch((error: unknown) => {
    toast.error(messageOf(error));
  });
};

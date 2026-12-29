import { toast } from 'sonner';
import type { AccountInfo } from '../../../shared/work.js';
import { messageOf } from '../../ui/words.js';
import { read, studio } from '../bridge.js';
import { Store } from '../store.js';

/** Who is signed in to the platform. `null` until it is known. */
export const account = new Store<AccountInfo | null>(null);
/** The designer is in the browser to sign in. */
export const isSigningIn = new Store(false);

export function loadAccount(): void {
  read(studio.readAccount()).then(account.set, (error: unknown) => {
    toast.error(messageOf(error));
  });
}

export async function signIn(): Promise<void> {
  if (isSigningIn.get()) return;
  isSigningIn.set(true);
  try {
    account.set(await read(studio.signIn()));
    toast.success('You are signed in.');
  } catch (error) {
    toast.error(messageOf(error));
  } finally {
    isSigningIn.set(false);
  }
}

export const cancelSignIn = () => void studio.cancelSignIn();

export async function signOut(): Promise<void> {
  try {
    account.set(await read(studio.signOut()));
    toast.success('You are signed out.');
  } catch (error) {
    toast.error(messageOf(error));
  }
}

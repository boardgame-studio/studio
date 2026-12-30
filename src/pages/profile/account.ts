import { toast } from 'sonner';
import { hasAi, type AccountInfo } from '../../shared/account.js';
import { messageOf } from '../ui/words.js';
import { profile, read } from './bridge.js';
import { Store, useStore } from '../ui/store.js';

/** Who is signed in to the platform. `null` until it is known. */
export const account = new Store<AccountInfo | null>(null);
profile.onAccount(account.set);
/** The designer is in the browser to sign in. */
export const isSigningIn = new Store(false);

export function loadAccount(): void {
  read(profile.readAccount()).then(account.set, (error: unknown) => {
    toast.error(messageOf(error));
  });
}

/** Asks the platform for the plan. Without internet, the last one holds. */
export const refreshAccount = () =>
  void read(profile.refreshAccount()).then(account.set, () => undefined);

/** Whether the pages show the AI of the Studio. They do not until it is known. */
export function useHasAi(): boolean {
  const known = useStore(account);
  return known !== null && hasAi(known);
}

export async function signIn(): Promise<void> {
  if (isSigningIn.get()) return;
  isSigningIn.set(true);
  try {
    account.set(await read(profile.signIn()));
    toast.success('You are signed in.');
  } catch (error) {
    toast.error(messageOf(error));
  } finally {
    isSigningIn.set(false);
  }
}

export const cancelSignIn = () => void profile.cancelSignIn();

export async function signOut(): Promise<void> {
  try {
    account.set(await read(profile.signOut()));
    toast.success('You are signed out.');
  } catch (error) {
    toast.error(messageOf(error));
  }
}

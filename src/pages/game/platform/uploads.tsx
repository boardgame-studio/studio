import { Badge } from '@boardgame-studio/studio-pages/ui/badge';
import { CloudCheck, CloudOff, Rocket } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Uploads } from '../../../shared/work.js';
import { messageOf } from '../../ui/words.js';
import { read, work } from '../bridge.js';
import { Store, useStore } from '../../ui/store.js';
import { useIsRunning } from '../tasks.js';
import { account, loadAccount } from '../../profile/account.js';
import { SignInButton } from '../../profile/sign-in-button.js';

/** Whether the game has a release on the platform, as it was known last. `null` until it is known. */
export const isReleased = new Store<boolean | null>(null);

export interface UploadsView {
  /** `null` until it is known, and when nobody is signed in. */
  readonly uploads: Uploads | null;
  /** Why it cannot be read, such as without internet. */
  readonly problem: string | null;
}

/** What of the game is on the platform. It is read again after each task, and when the designer is back. */
export function useUploads(): UploadsView {
  const [view, setView] = useState<UploadsView>({ uploads: null, problem: null });
  const isSignedIn = useStore(account)?.isSignedIn;
  const isRunning = useIsRunning();
  useEffect(loadAccount, []);
  useEffect(() => {
    if (isSignedIn !== true || isRunning) return;
    let isActive = true;
    const set = (next: UploadsView) => {
      if (isActive) setView(next);
    };
    const load = () => {
      read(work.readUploads())
        .then(
          (uploads) => {
            set({ uploads, problem: null });
            isReleased.set(uploads?.isReleased ?? false);
          },
          (error: unknown) => {
            set({ uploads: null, problem: messageOf(error) });
          },
        )
        // The sign-in can have ended, or the designer has a username now.
        .finally(loadAccount);
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      isActive = false;
      window.removeEventListener('focus', load);
    };
  }, [isSignedIn, isRunning]);
  return isSignedIn === true ? view : { uploads: null, problem: null };
}

/** Offers to sign in, or says why the status is not there. Otherwise it shows nothing. */
export function UploadsNote({ view: { problem }, what }: { view: UploadsView; what: string }) {
  const known = useStore(account);
  if (known?.isSignedIn === false) {
    return (
      <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-quiet">
        Sign in to upload, and to see which {what} are on the platform.
        <SignInButton />
      </p>
    );
  }
  if (known?.username === null) {
    return (
      <p className="text-quiet">
        Pick a username on the platform first. It names your games there.
      </p>
    );
  }
  if (known?.plan?.publish === false) {
    return (
      <p className="text-quiet">
        Your plan is {known.plan.name}. Uploading needs the plan Hobby or Designer.
      </p>
    );
  }
  return problem === null ? null : (
    <p role="status" className="text-quiet">
      What is on the platform is not known now: {problem}
    </p>
  );
}

export function BuildBadge({ state }: { state: Uploads['builds'][string] | undefined }) {
  if (state === undefined) return null;
  if (state === 'other') {
    return (
      <Badge title="Your build has other files. Build again with a new version to upload it.">
        <CloudOff aria-hidden />
        Another build has this version there
      </Badge>
    );
  }
  return state === 'released' ? (
    <Badge tone="share">
      <Rocket aria-hidden />
      Released
    </Badge>
  ) : (
    <Badge tone="share">
      <CloudCheck aria-hidden />
      Uploaded
    </Badge>
  );
}

export function ResultBadge({ result }: { result: Uploads['results'][string] | undefined }) {
  return result?.page == null ? null : (
    <Badge tone="share">
      <CloudCheck aria-hidden />
      Uploaded
    </Badge>
  );
}

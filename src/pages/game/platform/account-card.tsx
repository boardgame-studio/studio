import { useEffect } from 'react';
import { CircleCheck } from 'lucide-react';
import { useStore } from '../store.js';
import { account, loadAccount, signOut } from './account.js';
import { SignInButton } from './sign-in-button.js';

/** The account of the designer on the platform. */
export function AccountCard() {
  const known = useStore(account);
  useEffect(loadAccount, []);
  if (known === null) return null;
  const { platform, isSignedIn, username } = known;
  const place = platform.replace(/^https?:\/\//, '');
  return (
    <section className="card account">
      <h3>Your account</h3>
      <p>
        With your account on {place}, the Studio uploads builds and results, and shows which ones
        are there. It cannot release or delete anything. You do not need an upload key then.
      </p>
      {isSignedIn ? (
        <>
          <p className="key-sign">
            <CircleCheck aria-hidden size={28} />
            {username === null ? 'Signed in' : `Signed in as ${username}`}
          </p>
          <div className="actions">
            <button type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </>
      ) : (
        <SignInButton />
      )}
    </section>
  );
}

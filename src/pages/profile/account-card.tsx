import { useEffect } from 'react';
import { CircleCheck } from 'lucide-react';
import { useStore } from '../ui/store.js';
import { account, loadAccount, refreshAccount, signOut } from './account.js';
import { SignInButton } from './sign-in-button.js';

/** The account of the designer on the platform. */
export function AccountCard() {
  const known = useStore(account);
  useEffect(() => {
    loadAccount();
    refreshAccount();
    // The designer can be back from the platform, with another plan.
    window.addEventListener('focus', refreshAccount);
    return () => {
      window.removeEventListener('focus', refreshAccount);
    };
  }, []);
  if (known === null) return null;
  const { platform, isSignedIn, username, plan } = known;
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
          {plan !== null && (
            <p>
              Your plan is {plan.name}.
              {!plan.publish && ' Uploading needs the plan Hobby or Designer.'}
            </p>
          )}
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

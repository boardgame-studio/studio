import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { LogIn } from 'lucide-react';
import { useStore } from '../ui/store.js';
import { cancelSignIn, isSigningIn, signIn } from './account.js';

/** Signs in, in the browser of the designer. Until they are back, it says so. */
export function SignInButton() {
  return useStore(isSigningIn) ? (
    <span className="flex flex-wrap items-center gap-3">
      <span role="status">Go on in your browser…</span>
      <Button size="small" onClick={cancelSignIn}>
        Cancel
      </Button>
    </span>
  ) : (
    <Button size="small" tone="share" onClick={() => void signIn()}>
      <LogIn aria-hidden />
      Sign in
    </Button>
  );
}

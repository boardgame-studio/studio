import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Menu, MenuItem } from '@boardgame-studio/studio-pages/ui/menu';
import { ExternalLink, LogOut, Settings } from 'lucide-react';
import { useEffect } from 'react';
import { keysOf, withKeys } from '../ui/shortcuts-dialog.js';
import { useStore } from '../ui/store.js';
import { account, loadAccount, refreshAccount, signOut } from './account.js';
import { profile } from './bridge.js';
import { openSettings } from './settings-dialog.js';
import { SignInButton } from './sign-in-button.js';

/** At the end of the top bar of every page, as on the website: the settings, and who is signed in. */
export function ProfileBar() {
  const known = useStore(account);
  useEffect(() => {
    loadAccount();
    refreshAccount();
  }, []);
  return (
    <div className="site flex items-center gap-2">
      <Button
        size="icon"
        look="ghost"
        aria-label="Settings"
        aria-keyshortcuts={keysOf('studio-settings').keys}
        title={withKeys('Settings', 'studio-settings')}
        onClick={openSettings}
      >
        <Settings aria-hidden />
      </Button>
      {known !== null &&
        (known.isSignedIn ? (
          <Menu
            trigger={
              <button
                type="button"
                aria-label={`Your account${known.username === null ? '' : `, ${known.username}`}`}
                title={known.username ?? 'Signed in'}
                className="grid size-9 place-items-center overflow-hidden rounded-full bg-share font-bold text-on-fill uppercase hover:brightness-110"
              >
                {known.picture === null ? (
                  (known.username?.charAt(0) ?? '?')
                ) : (
                  <img src={known.picture} alt="" className="size-full object-cover" />
                )}
              </button>
            }
          >
            {known.username !== null && (
              <p className="border-b border-line px-3 py-2 text-sm font-semibold">
                {known.username}
              </p>
            )}
            <MenuItem onSelect={() => void profile.openWebsite(known.platform)}>
              <ExternalLink aria-hidden />
              Open the website
            </MenuItem>
            <MenuItem onSelect={openSettings}>
              <Settings aria-hidden />
              Settings
            </MenuItem>
            <MenuItem onSelect={() => void signOut()}>
              <LogOut aria-hidden />
              Sign out
            </MenuItem>
          </Menu>
        ) : (
          <SignInButton />
        ))}
    </div>
  );
}

import { useEffect } from 'react';
import { read, studio } from '../bridge.js';
import { Store, useStore } from '../store.js';
import type { Balance as Left } from '../../../shared/account.js';

const balance = new Store<Left | null>(null);

/** Without internet, the last answer stays. */
const refreshBalance = () => void read(studio.readBalance()).then(balance.set, () => undefined);

/** Rounded down, so that the last cent is really there. */
const dollars = (value: number) => `$${(Math.floor(value * 100) / 100).toFixed(2)}`;
const day = (at: number) =>
  new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** What is left of the AI of the plan. It asks again when `isIdle` changes. */
export function Balance({ isIdle = true }: { isIdle?: boolean }) {
  const known = useStore(balance);
  useEffect(() => {
    refreshBalance();
    window.addEventListener('focus', refreshBalance);
    return () => {
      window.removeEventListener('focus', refreshBalance);
    };
  }, [isIdle]);
  if (known === null) return null;
  const { monthlyDollars, leftDollars, canStart, renewsAt } = known;
  const share = Math.min(1, leftDollars / monthlyDollars);
  return (
    <div className="grid gap-1.5 text-sm text-quiet">
      <div
        role="progressbar"
        aria-label="AI of your plan"
        aria-valuenow={Math.floor(share * 100)}
        aria-valuetext={`${dollars(leftDollars)} left`}
        className="h-1.5 overflow-hidden rounded-full bg-line"
      >
        <div className="h-full rounded-full bg-ai-ink" style={{ width: `${share * 100}%` }} />
      </div>
      <p>
        <strong className="text-ink">{dollars(leftDollars)}</strong> of {dollars(monthlyDollars)}{' '}
        left for AI this month. It renews on {day(renewsAt)}.
        {!canStart &&
          ' The agent begins nothing new until then. You can use your own key in the settings.'}
      </p>
    </div>
  );
}

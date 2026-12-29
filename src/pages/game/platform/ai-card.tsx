import { SwitchField } from '@boardgame-studio/studio-pages/ui/field';
import { toast } from 'sonner';
import { messageOf } from '../../ui/words.js';
import { read, studio } from '../bridge.js';
import { useStore } from '../store.js';
import { account } from './account.js';

/** Which AI the plan has, and the switch that turns it off. */
export function AiCard() {
  const known = useStore(account);
  if (known === null) return null;
  const { isSignedIn, plan, wantsAi } = known;
  return (
    <section className="card ai" aria-labelledby="ai-title">
      <h3 id="ai-title">AI</h3>
      {plan?.ai.own === true ? (
        <SwitchField
          label="Use AI"
          hint="The AI Design Agent, with your own key for Anthropic. When it is off, the Studio shows no AI, and sends nothing to Anthropic."
          checked={wantsAi}
          onChange={(next) => {
            read(studio.setAi(next)).then(account.set, (error: unknown) => {
              toast.error(messageOf(error));
            });
          }}
        />
      ) : (
        <p>
          The AI Design Agent comes with the plans Hobby and Designer.{' '}
          {!isSignedIn && 'Sign in above if you have one of them. '}
          Everything else in the Studio works without it.
        </p>
      )}
    </section>
  );
}

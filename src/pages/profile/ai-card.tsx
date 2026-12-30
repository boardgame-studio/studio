import { SelectField, SwitchField } from '@boardgame-studio/studio-pages/ui/field';
import { toast } from 'sonner';
import { messageOf } from '../ui/words.js';
import { profile, read } from './bridge.js';
import { useStore } from '../ui/store.js';
import { account } from './account.js';
import { Balance } from './balance.js';
import { chooseAi } from './choose-ai.js';

/** Which AI the plan has, and the switch that turns it off. */
export function AiCard() {
  const known = useStore(account);
  if (known === null) return null;
  const { isSignedIn, plan, wantsAi, aiSource } = known;
  // Who chose the AI of the plan also has to see it when the plan has none any more.
  const canChoose = wantsAi && (plan?.ai.included === true || aiSource === 'plan');
  return (
    <section className="card ai" aria-labelledby="ai-title">
      <h3 id="ai-title">AI</h3>
      {plan?.ai.own === true ? (
        <>
          <SwitchField
            label="Use AI"
            hint="AIDA, the AI Design Assistant. When it is off, the Studio shows no AI, and sends nothing to Anthropic."
            checked={wantsAi}
            onChange={(next) => {
              read(profile.setAi(next)).then(account.set, (error: unknown) => {
                toast.error(messageOf(error));
              });
            }}
          />
          {canChoose && (
            <SelectField
              label="Which AI"
              placeholder="Choose one"
              value={aiSource ?? ''}
              options={[
                { value: 'plan', label: 'The AI of your plan' },
                { value: 'own', label: 'Your own key for Anthropic' },
              ]}
              hint={
                aiSource === 'own'
                  ? 'Anthropic bills the work of AIDA to you.'
                  : 'The texts of your game go through our server to Anthropic. We store what they cost, and no texts.'
              }
              onValueChange={(source) => {
                chooseAi(source === 'plan' ? 'plan' : 'own');
              }}
            />
          )}
          {wantsAi && plan.ai.included && aiSource === 'plan' && <Balance />}
        </>
      ) : (
        <p>
          AIDA, the AI Design Assistant, comes with the plans Hobby and Designer.{' '}
          {!isSignedIn && 'Sign in above if you have one of them. '}
          Everything else in the Studio works without it.
        </p>
      )}
    </section>
  );
}

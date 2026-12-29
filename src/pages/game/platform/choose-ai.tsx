import { toast } from 'sonner';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import type { AiSource } from '../../../shared/account.js';
import { messageOf } from '../../ui/words.js';
import { read, studio } from '../bridge.js';
import { account } from './account.js';

export function chooseAi(source: AiSource): void {
  read(studio.chooseAi(source)).then(account.set, (error: unknown) => {
    toast.error(messageOf(error));
  });
}

/** Before the first use: who gets the texts of the game, and who pays. */
export function ChooseAi() {
  return (
    <Card role="group" aria-label="Which AI" className="grid gap-3">
      <h3 className="text-lg">Your plan has AI</h3>
      <p className="text-[15px] text-quiet">
        You need no key. What the agent reads of your game goes through our server to Anthropic. We
        store what it costs, and none of your texts. It never reads files such as <code>.env</code>.
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Button
          tone="ai"
          onClick={() => {
            chooseAi('plan');
          }}
        >
          Use the AI of my plan
        </Button>
        <Button
          onClick={() => {
            chooseAi('own');
          }}
        >
          Use my own key
        </Button>
      </div>
    </Card>
  );
}

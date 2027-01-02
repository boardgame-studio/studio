import { Button } from '@boardgame-studio/design-system/button';
import { Dialog } from '@boardgame-studio/design-system/dialog';
import { TextField } from '@boardgame-studio/design-system/field';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { ListBridge, PlaceAnswer } from '../../shared/bridge.js';
import { DOCS_START } from '../../shared/docs.js';
import { LONGEST_NAME, toFolderName } from '../../shared/new-game.js';
import { useHasAi } from '../profile/account.js';
import { keysOf } from '../ui/shortcuts-dialog.js';
import type { GamesState } from './use-games.js';

const NEW_GAME = 'new-game';
/** Presses the button, for the shortcut. */
export const askNewGame = () => {
  document.getElementById(NEW_GAME)?.click();
};

/** The button and the dialog for a new game. */
export function NewGame({ studio, create }: { studio: ListBridge; create: GamesState['create'] }) {
  const [isOpen, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [place, setPlace] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [wantsGuide, setGuided] = useState(false);
  const canAsk = useHasAi();
  const isGuided = wantsGuide && canAsk;

  const showPlace = async (reading: Promise<PlaceAnswer>) => {
    const answer = await reading;
    if (answer.ok) setPlace(answer.place);
    setProblem(answer.ok ? null : answer.problem);
  };
  const change = (next: boolean) => {
    if (isBusy) return;
    setOpen(next);
    setProblem(null);
    if (next) {
      setName('');
      void showPlace(studio.readPlace());
    }
  };
  const submit = async () => {
    setBusy(true);
    const found = await create(name, isGuided);
    setBusy(false);
    setProblem(found);
    if (found === null) setOpen(false);
  };
  const separator = place?.includes('\\') ? '\\' : '/';
  return (
    <Dialog
      open={isOpen}
      onOpenChange={change}
      title="New game"
      trigger={
        <Button
          look="main"
          tone="make"
          id={NEW_GAME}
          aria-keyshortcuts={keysOf('new-project').keys}
        >
          <Plus aria-hidden />
          New game…
        </Button>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="Name"
          value={name}
          maxLength={LONGEST_NAME}
          required
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        {canAsk && (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm text-quiet">How do you want to start?</legend>
            <Start
              title="From an example"
              text="Pig, a small dice game with rules, a page and tests, for you to change."
              isChosen={!isGuided}
              onChoose={() => {
                setGuided(false);
              }}
            />
            <Start
              title="With AIDA, the AI Design Assistant"
              text="It asks about your idea and makes a first version that you can play. It uses your own key for Anthropic, which bills its work to you."
              isChosen={isGuided}
              onChoose={() => {
                setGuided(true);
              }}
            />
          </fieldset>
        )}
        <p className="text-sm text-quiet">
          The Studio gets the packages of the game from registry.npmjs.org, and opens it.{' '}
          <button
            type="button"
            className="underline underline-offset-4 hover:text-ink"
            onClick={() => void studio.openWebsite(DOCS_START)}
          >
            Read how to make a game
          </button>
        </p>
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-[13px] wrap-anywhere text-quiet">
            {place === null ? '' : place + separator + toFolderName(name)}
          </p>
          <Button
            size="small"
            aria-label="Choose another place"
            onClick={() => void showPlace(studio.choosePlace())}
          >
            Change…
          </Button>
        </div>
        {problem !== null && (
          <p role="alert" className="text-bad-ink">
            {problem}
          </p>
        )}
        <div className="flex justify-end gap-2.5">
          <Button
            onClick={() => {
              change(false);
            }}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            look="main"
            tone="make"
            disabled={isBusy}
            blocked={name.trim() === '' ? 'Give the game a name first' : null}
          >
            {isBusy ? 'Making it…' : 'Create and open'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Start({
  title,
  text,
  isChosen,
  onChoose,
}: {
  title: string;
  text: string;
  isChosen: boolean;
  onChoose: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3.5 py-2.5 has-checked:border-ink">
      <input
        type="radio"
        name="start"
        className="mt-1 size-4 shrink-0 accent-ink"
        checked={isChosen}
        onChange={onChoose}
      />
      <span>
        {title}
        <span className="block text-sm text-quiet">{text}</span>
      </span>
    </label>
  );
}

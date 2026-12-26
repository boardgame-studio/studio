import { Dialog } from 'radix-ui';
import { useState } from 'react';
import type { ListBridge, PlaceAnswer } from '../../shared/bridge.js';
import { LONGEST_NAME, toFolderName } from '../../shared/new-game.js';
import type { GamesState } from './use-games.js';

/** The button and the dialog for a new game. */
export function NewGame({ studio, create }: { studio: ListBridge; create: GamesState['create'] }) {
  const [isOpen, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [place, setPlace] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);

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
    const found = await create(name);
    setBusy(false);
    setProblem(found);
    if (found === null) setOpen(false);
  };
  const separator = place?.includes('\\') ? '\\' : '/';
  return (
    <Dialog.Root open={isOpen} onOpenChange={change}>
      <Dialog.Trigger asChild>
        <button type="button" className="primary">
          New game…
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="card dialog">
          <Dialog.Title>New game</Dialog.Title>
          <Dialog.Description>
            It starts as Pig, a small dice game with rules, a page and tests, for you to change. The
            Studio then gets its packages from registry.npmjs.org and opens it.
          </Dialog.Description>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label>
              Name
              <input
                value={name}
                maxLength={LONGEST_NAME}
                required
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
            </label>
            <div className="place">
              <p className="hint">{place === null ? '' : place + separator + toFolderName(name)}</p>
              <button
                type="button"
                aria-label="Choose another place"
                onClick={() => void showPlace(studio.choosePlace())}
              >
                Change…
              </button>
            </div>
            {problem !== null && (
              <p role="alert" className="problem">
                {problem}
              </p>
            )}
            <div className="actions">
              <Dialog.Close asChild>
                <button type="button">Cancel</button>
              </Dialog.Close>
              <button type="submit" className="primary" disabled={isBusy || name.trim() === ''}>
                {isBusy ? 'Making it…' : 'Create and open'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

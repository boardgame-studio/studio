import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { TextField } from '@boardgame-studio/studio-pages/ui/field';
import { Plus } from 'lucide-react';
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
    <Dialog
      open={isOpen}
      onOpenChange={change}
      title="New game"
      trigger={
        <Button look="main" tone="make">
          <Plus aria-hidden />
          New game…
        </Button>
      }
    >
      <p className="text-quiet">
        It starts as Pig, a small dice game with rules, a page and tests, for you to change. The
        Studio then gets its packages from registry.npmjs.org and opens it.
      </p>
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
          <Button type="submit" look="main" tone="make" disabled={isBusy || name.trim() === ''}>
            {isBusy ? 'Making it…' : 'Create and open'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

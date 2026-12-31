import { useGameApi } from '@boardgame-studio/studio-pages';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { TextField } from '@boardgame-studio/studio-pages/ui/field';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { LONGEST_TITLE } from '../../../shared/work.js';
import { messageOf } from '../../ui/words.js';
import { botsText, nameOf } from './words.js';

/** Gives a result another name, from the list. */
export function RenameButton({ info, onRenamed }: { info: SimulationInfo; onRenamed: () => void }) {
  const api = useGameApi();
  const [isOpen, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        setOpen(next);
        setTitle(info.title ?? '');
        setProblem(null);
      }}
      title="Rename this result"
      trigger={
        <Button
          size="small"
          look="ghost"
          className="px-2"
          aria-label={`Rename ${nameOf(info)}`}
          title="Rename"
        >
          <Pencil aria-hidden />
        </Button>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          api.simulations.rename(info, title.trim()).then(
            () => {
              setOpen(false);
              onRenamed();
            },
            (error: unknown) => {
              setProblem(messageOf(error));
            },
          );
        }}
      >
        <TextField
          label="Name"
          value={title}
          maxLength={LONGEST_TITLE}
          placeholder={botsText(info.bots)}
          hint="Without a name, it has the names of its bots."
          problem={problem ?? undefined}
          onChange={({ target }) => {
            setTitle(target.value);
          }}
        />
        <Button type="submit" look="main" className="justify-self-start">
          Save the name
        </Button>
      </form>
    </Dialog>
  );
}

import { useState } from 'react';
import type { GameFile } from './game-file.js';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { TextField } from '@boardgame-studio/studio-pages/ui/field';

/** Asks for the path of a new file. */
export function NewFile({
  folder,
  files,
  onClose,
  onAdd,
}: {
  /** Where the file goes, or `null` while nobody asks for one. */
  folder: string | null;
  files: readonly GameFile[];
  onClose: () => void;
  onAdd: (path: string) => void;
}) {
  const [path, setPath] = useState(folder ?? '');
  const clean = path.trim().replace(/^\/+/, '');
  const taken = files.some((file) => file.path === clean);
  const isName = clean !== '' && !clean.endsWith('/');
  return (
    <Dialog
      title="New file"
      open={folder !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isName || taken) return;
          onClose();
          onAdd(clean);
        }}
      >
        <TextField
          label="Path and name"
          placeholder="core/src/rules/moves.ts"
          value={path}
          onChange={(event) => {
            setPath(event.target.value);
          }}
          problem={taken ? 'There is a file with this name already.' : undefined}
          hint="Folders that do not exist yet are made."
        />
        <Button
          type="submit"
          look="main"
          tone="make"
          disabled={!isName || taken}
          className="justify-self-end"
        >
          Add the file
        </Button>
      </form>
    </Dialog>
  );
}

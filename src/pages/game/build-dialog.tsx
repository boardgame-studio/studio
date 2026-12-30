import { Hammer } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Change } from '../../shared/work.js';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { Loading, Skeleton } from '@boardgame-studio/studio-pages/ui/state';
import { read, work } from './bridge.js';
import { code } from './code/code-store.js';
import { useStore } from '../ui/store.js';
import { startTask } from './tasks.js';

const CHANGES: { change: Change; name: string; meaning: string }[] = [
  { change: 'patch', name: 'Patch', meaning: 'A repair' },
  { change: 'minor', name: 'Minor', meaning: 'Something new' },
  { change: 'major', name: 'Major', meaning: 'The game plays differently' },
  { change: 'keep', name: 'Keep', meaning: 'The same version' },
];

/** The version after `version`, as `bgs build` counts. */
function versionAfter(version: string | null, change: Change): string {
  const [major = 0, minor = 0, patch = 0] = (version ?? '0.0.0').split('.').map(Number);
  return {
    keep: [major, minor, patch],
    patch: [major, minor, patch + 1],
    minor: [major, minor + 1, 0],
    major: [major + 1, 0, 0],
  }[change].join('.');
}

/** The version in `game.json`: `null` for none, and `undefined` when it cannot be read. */
async function readVersion(): Promise<string | null | undefined> {
  // With the changes of the editor, which are saved before the build.
  if (!(await code.get().save())) return undefined;
  try {
    const { text } = await read(work.readFile('game.json'));
    const { version } = JSON.parse(text) as { version?: unknown };
    return typeof version === 'string' ? version : null;
  } catch {
    return undefined;
  }
}

/** Asks what the build changes for people, with the version that each answer gives. */
export function BuildDialog({
  open,
  versions,
  onClose,
}: {
  open: boolean;
  /** Those that have a build. */
  versions: readonly string[];
  onClose: () => void;
}) {
  const { unsaved } = useStore(code);
  return (
    <Dialog
      title="Build the game"
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {unsaved > 0 ? (
        <SaveFirst onClose={onClose} />
      ) : (
        <Choice versions={versions} onClose={onClose} />
      )}
    </Dialog>
  );
}

/** A build is made of the files, so what is only in the editor would be missing. */
function SaveFirst({ onClose }: { onClose: () => void }) {
  return (
    <>
      <p className="text-quiet">
        The editor has changes that are not saved. A build has only what is saved.
      </p>
      <div className="flex justify-end gap-2.5">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          look="main"
          tone="make"
          onClick={() => {
            void code
              .get()
              .save()
              .then((isSaved) => {
                // The editor says why.
                if (!isSaved) onClose();
              });
          }}
        >
          Save and go on
        </Button>
      </div>
    </>
  );
}

function Choice({ versions, onClose }: { versions: readonly string[]; onClose: () => void }) {
  const [answer, setAnswer] = useState<{ readonly found: string | null | undefined } | null>(null);
  const [chosen, setChange] = useState<Change | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void readVersion().then((found) => {
      setAnswer({ found });
    });
  }, []);
  if (answer === null)
    return (
      <Loading label="Reading the version…" className="grid gap-2">
        <Skeleton className="mb-2.5 h-6 w-3/4" />
        {CHANGES.map(({ change }) => (
          <Skeleton key={change} className="h-15.5" />
        ))}
        <Skeleton className="mt-9 h-11 w-1/2 justify-self-end" />
      </Loading>
    );
  const version = answer.found;
  if (version === undefined) {
    return (
      <p className="text-quiet">
        <code className="text-ink">game.json</code> cannot be read, so the version is not known.
        Repair that file first.
      </p>
    );
  }
  const isTaken = (wanted: string) => versions.includes(wanted);
  const change = chosen ?? (version === null || isTaken(version) ? 'patch' : 'keep');
  const next = versionAfter(version, change);
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setProblem(null);
        void startTask({ kind: 'build', change }).then((wrong) => {
          setBusy(false);
          if (wrong === null) onClose();
          else setProblem(wrong);
        });
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-2.5 text-quiet">
          {version === null
            ? 'The game has no version yet. What does this build change?'
            : `The version is ${version}. What does this build change?`}
        </legend>
        {CHANGES.filter((item) => item.change !== 'keep' || version !== null).map((item) => (
          <label
            key={item.change}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-line bg-raised px-3.5 py-2 has-checked:border-ink has-focus-visible:outline-2"
          >
            <input
              type="radio"
              name="change"
              className="size-4 accent-ink"
              checked={change === item.change}
              onChange={() => {
                setChange(item.change);
              }}
            />
            <span className="grid grow">
              <strong>{item.name}</strong>
              <span className="text-sm text-quiet">{item.meaning}</span>
            </span>
            <span className="font-mono text-[15px]">{versionAfter(version, item.change)}</span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-quiet">
        {isTaken(next)
          ? `There is a build ${next} already. This one takes its place.`
          : 'The build stays on this computer until you upload it.'}
      </p>
      {problem !== null && (
        <p role="alert" className="text-bad-ink">
          {problem}
        </p>
      )}
      <div className="flex justify-end gap-2.5">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" look="main" tone="make" disabled={busy}>
          <Hammer aria-hidden />
          {busy ? 'One moment…' : `Build ${next}`}
        </Button>
      </div>
    </form>
  );
}

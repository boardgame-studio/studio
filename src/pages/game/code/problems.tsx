import { Check, ChevronDown, ChevronUp, CircleX, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { plural } from '../../ui/words.js';
import { monaco, packagesNotChecked } from './monaco.js';

/** The checks take the files one by one, and see problems that are none until they have them all. */
const SETTLED_AFTER_MS = 1000;

/** What TypeScript finds wrong in all of the game's files, with a way to each place. */
export function Problems({
  files,
  onOpen,
}: {
  files: number;
  onOpen: (path: string, line: number, column: number) => void;
}) {
  const [problems, setProblems] = useState<monaco.editor.IMarker[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const read = () => {
      setProblems(
        monaco.editor
          .getModelMarkers({})
          .filter(
            ({ resource, severity }) =>
              resource.scheme === 'file' && severity === monaco.MarkerSeverity.Error,
          ),
      );
    };
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(read, SETTLED_AFTER_MS);
    };
    if (files > 0) wait();
    const listener = monaco.editor.onDidChangeMarkers(wait);
    return () => {
      clearTimeout(timer);
      listener.dispose();
    };
  }, [files]);
  const none = problems === null || problems.length === 0;
  const notChecked = packagesNotChecked();
  const Toggle = open ? ChevronDown : ChevronUp;
  return (
    <section aria-label="Problems" className="border-t border-line bg-surface">
      <button
        className="flex min-h-11 w-full items-center gap-3 px-4 text-[15px] disabled:cursor-default"
        aria-expanded={!none && open}
        disabled={none}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span className="font-semibold">Problems</span>
        {problems === null ? (
          <span className="flex items-center gap-1.5 text-quiet">
            <LoaderCircle aria-hidden className="size-4.5 animate-spin" />
            Checking…
          </span>
        ) : none ? (
          <span className="flex shrink-0 items-center gap-1.5 text-ink">
            <Check aria-hidden className="size-4.5" />
            None in {plural(files, 'file')}
          </span>
        ) : (
          <>
            <span className="flex items-center gap-1.5 text-bad-ink">
              <CircleX aria-hidden className="size-4.5" />
              {problems.length}
            </span>
            <Toggle aria-hidden className="order-last size-5 text-quiet" />
          </>
        )}
        {notChecked.length > 0 && (
          <span className="ml-auto truncate text-sm text-quiet">
            Not checked here: {notChecked.join(', ')}
          </span>
        )}
      </button>
      {open && !none && (
        <ul className="max-h-52 overflow-auto border-t border-line p-1.5 text-sm">
          {problems.slice(0, 200).map((marker) => {
            const path = marker.resource.path.slice(1);
            return (
              <li key={`${path}:${marker.startLineNumber}:${marker.startColumn}:${marker.message}`}>
                <button
                  className="grid w-full gap-0.5 rounded-md px-2.5 py-1.5 text-left hover:bg-raised"
                  onClick={() => {
                    onOpen(path, marker.startLineNumber, marker.startColumn);
                  }}
                >
                  <span className="break-words">{marker.message}</span>
                  <span className="font-mono text-[13px] text-quiet">
                    {path}:{marker.startLineNumber}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

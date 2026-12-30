import { Check, Pencil } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { GuideText } from '@boardgame-studio/studio-pages';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { messageOf } from '../../ui/words.js';
import { read, work } from '../bridge.js';
import { run } from './run.js';

/** Why the designer cannot decide now. */
const LATER = 'Wait for AIDA, and save your changes in Code first';

/** The page with the rules, for the designer to read, change and approve. */
export function DesignCard({ design, canDecide }: { design: string; canDecide: boolean }) {
  /** The text while the designer changes it, or `null`. */
  const [draft, setDraft] = useState<string | null>(null);
  const save = async (text: string) => {
    try {
      await read(work.writeDesign(text));
      setDraft(null);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };
  return (
    <Card role="region" aria-label="The design" className="grid gap-4">
      {draft === null ? (
        <div className="markdown design">
          <GuideText text={design} />
        </div>
      ) : (
        <label className="grid gap-1.5 text-sm text-quiet">
          The design, as Markdown
          <textarea
            rows={24}
            value={draft}
            className="w-full resize-y rounded-lg border border-quiet/60 bg-surface px-3.5 py-2.5 font-mono text-sm text-ink"
            onChange={({ target }) => {
              setDraft(target.value);
            }}
          />
        </label>
      )}
      <div className="flex flex-wrap justify-end gap-2.5">
        {draft === null ? (
          <>
            <Button
              blocked={canDecide ? null : LATER}
              onClick={() => {
                setDraft(design);
              }}
            >
              <Pencil aria-hidden />
              Change it
            </Button>
            <Button
              look="main"
              tone="make"
              blocked={canDecide ? null : LATER}
              onClick={() => {
                run(work.acceptChanges());
              }}
            >
              <Check aria-hidden />
              Approve the design
            </Button>
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                setDraft(null);
              }}
            >
              Cancel
            </Button>
            <Button
              look="main"
              tone="make"
              blocked={canDecide ? (draft.trim() === '' ? 'The design is empty' : null) : LATER}
              onClick={() => void save(draft)}
            >
              Save
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

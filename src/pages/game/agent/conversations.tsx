import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Confirm, Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { State } from '@boardgame-studio/studio-pages/ui/state';
import { MessagesSquare, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { ConversationInfo } from '../../../shared/work.js';
import { messageOf, time } from '../../ui/words.js';
import { read, work } from '../bridge.js';

/** The earlier conversations about the game, to read them again or to go on with one. */
export function Conversations({ current, isIdle }: { current: string | null; isIdle: boolean }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Dialog
      title="Conversations"
      open={isOpen}
      onOpenChange={setOpen}
      trigger={
        <Button size="small" blocked={isIdle ? null : 'Wait for AIDA, or stop it first'}>
          <MessagesSquare aria-hidden />
          Conversations
        </Button>
      }
    >
      <List
        current={current}
        onDone={() => {
          setOpen(false);
        }}
      />
    </Dialog>
  );
}

function List({ current, onDone }: { current: string | null; onDone: () => void }) {
  const [listed, setListed] = useState<readonly ConversationInfo[] | null>(null);
  const load = () => {
    read(work.listConversations()).then(setListed, fail);
  };
  useEffect(load, []);
  return (
    <>
      <p className="text-quiet">
        They are kept on this computer, outside of the folder of the game. AIDA goes on where you
        were.
      </p>
      {listed?.length === 0 && <State icon={MessagesSquare} title="No conversation yet" />}
      <ul className="grid gap-1.5">
        {listed?.map(({ id, title, savedAt }) => (
          <li key={id} className="flex items-center gap-1">
            <button
              type="button"
              aria-current={id === current ? 'true' : undefined}
              className="grid min-w-0 grow gap-0.5 rounded-lg border border-line px-3.5 py-2.5 text-left hover:bg-raised aria-[current]:border-ai/45 aria-[current]:bg-ai/12"
              onClick={() => {
                read(work.openConversation(id)).then(onDone, fail);
              }}
            >
              <span className="truncate font-semibold">{title}</span>
              <span className="text-sm text-quiet">
                {time(new Date(savedAt).toISOString())}
                {id === current && ', open now'}
              </span>
            </button>
            <Confirm
              trigger={
                <Button
                  size="small"
                  look="ghost"
                  aria-label={`Delete ${title}`}
                  title="Delete it"
                  blocked={id === current ? 'It is open. Start a new conversation first' : null}
                >
                  <Trash2 aria-hidden />
                </Button>
              }
              title="Delete this conversation?"
              text={
                <>
                  <p className="font-semibold wrap-anywhere">{title}</p>
                  <p>
                    Changes in it that you have not accepted go with it. This cannot be undone. Your
                    game stays as it is.
                  </p>
                </>
              }
              action="Delete it"
              cancel="Keep it"
              onConfirm={() => {
                read(work.removeConversation(id)).then(load, fail);
              }}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

const fail = (error: unknown) => {
  toast.error(messageOf(error));
};

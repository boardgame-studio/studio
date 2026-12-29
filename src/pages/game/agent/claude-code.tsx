import { Copy, SquareTerminal } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { SwitchField } from '@boardgame-studio/studio-pages/ui/field';
import { LONGEST_REQUEST, type AgentState, type ClaudeCodeInfo } from '../../../shared/work.js';
import { messageOf } from '../../ui/words.js';
import { read, studio, work } from '../bridge.js';
import { code } from '../code/code-store.js';
import { useStore } from '../store.js';
import { draft } from './ask.js';
import { STEPS } from './guide-card.js';
import { run } from './run.js';

const HELP = 'https://code.claude.com/docs/en/quickstart';
const SKILLS = `claude plugin marketplace add boardgame-studio/skills
claude plugin install boardgame-studio@boardgame-studio`;

/** Goes on with the game in the designer's own Claude Code, outside of the Studio. */
export function ClaudeCode({ state }: { state: AgentState }) {
  const [isOpen, setOpen] = useState(false);
  const { unsaved } = useStore(code);
  const { status, changes } = state;
  const reason =
    status !== 'idle'
      ? 'Wait for the agent, or stop it first'
      : changes.length > 0
        ? 'Accept or discard the changes first'
        : unsaved > 0
          ? 'Save your changes in Code first'
          : undefined;
  return (
    <Dialog
      title="Continue in Claude Code"
      open={isOpen}
      onOpenChange={setOpen}
      trigger={
        <Button size="small" disabled={reason !== undefined} title={reason}>
          <SquareTerminal aria-hidden />
          Continue in Claude Code
        </Button>
      }
    >
      <Request
        state={state}
        onDone={() => {
          setOpen(false);
        }}
      />
    </Dialog>
  );
}

/** What stands in the request at first: the step of the guided start, and what is already written. */
function suggestRequest({ guide }: AgentState): string {
  const written = draft.get().text.trim();
  if (!guide) return written;
  const step = `Continue my game. The next step is: ${STEPS[guide.step].title}.`;
  return written === '' ? step : `${step}\n\n${written}`;
}

function Request({ state, onDone }: { state: AgentState; onDone: () => void }) {
  const id = useId();
  const [request, setRequest] = useState(() => suggestRequest(state));
  const [info, setInfo] = useState<ClaudeCodeInfo | null>(null);
  /** The own choice of the designer, or `null` before they made one. */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const look = () => {
      read(work.readClaudeCode()).then(setInfo, (error: unknown) => {
        setProblem(messageOf(error));
      });
    };
    look();
    // The designer can come back after they set it up.
    window.addEventListener('focus', look);
    return () => {
      window.removeEventListener('focus', look);
    };
  }, []);
  const isMissing = info?.isInstalled === false;
  const withCopy = chosen ?? info?.isInGit !== true;

  const open = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const copy = await read(work.openClaudeCode(request, withCopy));
      onDone();
      toast.success('Claude Code opens in a terminal. Read the request there, and press Enter.', {
        ...(copy !== null && {
          description: `Your game is copied as “${copy.split(/[\\/]/).at(-1) ?? copy}”.`,
          action: {
            label: 'Show the copy',
            onClick: () => {
              run(work.showGameCopy());
            },
          },
        }),
      });
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void open();
      }}
    >
      <p className="text-quiet">
        Claude Code is a program of Anthropic, and works with your own Claude plan. It opens in a
        terminal, in the folder of this game. The Studio sends nothing: you send the request there.
      </p>
      <div className="grid gap-1.5">
        <label htmlFor={id}>What should Claude do?</label>
        <textarea
          id={id}
          rows={4}
          maxLength={LONGEST_REQUEST}
          className="w-full resize-y rounded-lg border border-line bg-raised px-3.5 py-2.5"
          placeholder="What should be different?"
          value={request}
          onChange={({ target }) => {
            setRequest(target.value);
          }}
        />
      </div>
      <SwitchField
        label="Copy the game first"
        hint={
          info?.isInGit === true
            ? 'Claude Code changes the real files of your game. With git, you can also go back to your last commit.'
            : 'Claude Code changes the real files of your game, and the Studio cannot undo that.'
        }
        checked={withCopy}
        onChange={setChosen}
      />
      <details open={isMissing}>
        <summary className="cursor-pointer">The first time</summary>
        <ol className="grid list-decimal gap-2.5 pt-2.5 pl-5 text-[15px] text-quiet">
          <li>
            <button
              type="button"
              className="underline underline-offset-3"
              onClick={() => void studio.openWebsite(HELP)}
            >
              Install Claude Code
            </button>
            , start it in a terminal with <code>claude</code>, sign in, and send a first message,
            such as <code>/help</code>.
          </li>
          <li>
            Add the skills for Boardgame Studio in a terminal:
            <pre className="my-2 rounded-lg border border-line bg-raised px-3.5 py-2.5 text-[13px] whitespace-pre-wrap text-ink">
              {SKILLS}
            </pre>
            <Button
              size="small"
              onClick={() => {
                navigator.clipboard.writeText(SKILLS).then(
                  () => toast.success('Copied.'),
                  () => toast.error('Copy the lines by hand.'),
                );
              }}
            >
              <Copy aria-hidden />
              Copy both lines
            </Button>
          </li>
        </ol>
      </details>
      {isMissing && (
        <p role="status" className="text-quiet">
          The Studio does not find Claude Code on this computer yet.
        </p>
      )}
      {problem !== null && (
        <p role="alert" className="text-bad-ink">
          {problem}
        </p>
      )}
      <div className="flex justify-end gap-2.5">
        <Button onClick={onDone}>Cancel</Button>
        <Button
          type="submit"
          look="main"
          tone="ai"
          disabled={busy || info?.isInstalled !== true || request.trim() === ''}
        >
          <SquareTerminal aria-hidden />
          {busy ? 'One moment…' : 'Open Claude Code'}
        </Button>
      </div>
    </form>
  );
}

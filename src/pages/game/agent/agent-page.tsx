import {
  Check,
  CircleX,
  FileText,
  LoaderCircle,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { AgentItem, AgentState, Reply } from '../../../shared/work.js';
import { Badge } from '@boardgame-studio/studio-pages/ui/badge';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { Confirm } from '@boardgame-studio/studio-pages/ui/dialog';
import { Loading, Skeleton } from '@boardgame-studio/studio-pages/ui/state';
import { messageOf, plural } from '../../ui/words.js';
import { read, work } from '../bridge.js';
import { code } from '../code/code-store.js';
import { PageHead } from '../page-head.js';
import { useStore } from '../store.js';
import { agent, refreshAgent } from './agent-store.js';
import { Changes } from './changes.js';

const IDEAS = [
  'The game takes too long. What could make it shorter?',
  'Is the first player at an advantage? Check it with a simulation.',
  'Explain the rules of my game as the code has them.',
];

/** Does something, and says why when it does not work. */
const run = (reply: Promise<Reply<null>>) => {
  read(reply).catch((error: unknown) => {
    toast.error(messageOf(error));
  });
};

/** The designer says what bothers them, and an agent tries a change on a copy of the game. */
export function AgentPage({ onSettings }: { onSettings: () => void }) {
  const state = useStore(agent);
  const { unsaved } = useStore(code);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(refreshAgent, []);
  const count = state?.items.length ?? 0;
  const asks = state?.question !== null;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [count, asks]);
  if (!state)
    return (
      <Loading label="Loading the conversation…" className="grid max-w-230 gap-5 px-9 py-8">
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-34" />
      </Loading>
    );

  const { status, items, writing, changes, checks, question, model } = state;
  const isIdle = status === 'idle';
  const send = async () => {
    // The copy is made of the files, so the agent would not see what is only in the editor.
    if (!(await code.get().save())) {
      toast.error('Your code could not be saved, so the agent would work on older files.');
      return;
    }
    try {
      await read(work.sendToAgent(text));
      setText('');
    } catch (error) {
      toast.error(messageOf(error));
    }
  };
  return (
    <div className="grid max-w-230 gap-5 px-9 py-8 max-md:px-5 max-md:py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHead title="AI Design Agent">
          Say what bothers you about your game. The agent tries a change on a copy, and you decide
          what stays.
        </PageHead>
        {items.length > 0 && (
          <Confirm
            trigger={
              <Button size="small">
                <RotateCcw aria-hidden />
                New conversation
              </Button>
            }
            title="Start a new conversation?"
            text="This one goes, with changes that you did not accept, and accepted ones cannot be undone here anymore. What you accepted stays in your game."
            action="Start a new one"
            onConfirm={() => {
              run(work.resetAgent());
            }}
          />
        )}
      </div>
      {items.length === 0 && (
        <Card className="grid gap-4">
          <ul className="grid gap-3 text-[15px]">
            <Point icon={FileText} title="Works on a copy">
              Your game does not change until you accept, and you can undo that.
            </Point>
            <Point icon={Check} title="Shows its work">
              Every change comes with its reason and the exact lines. The build, the tests and
              simulations run when you allow it.
            </Point>
            <Point icon={Sparkles} title="Uses your own key">
              What the agent reads of your game goes to Anthropic, and Anthropic bills its work to
              you. It never reads files such as <code>.env</code>. The model is <code>{model}</code>
              .{' '}
              <button type="button" className="underline underline-offset-3" onClick={onSettings}>
                Key and model
              </button>
            </Point>
          </ul>
          <div className="flex flex-wrap gap-2">
            {IDEAS.map((idea) => (
              <Button
                key={idea}
                size="small"
                className="h-auto py-1.5 text-left font-normal whitespace-normal"
                onClick={() => {
                  setText(idea);
                }}
              >
                {idea}
              </Button>
            ))}
          </div>
        </Card>
      )}
      <ol aria-label="Conversation" className="grid gap-3">
        {items.map((item, index) => (
          <Item key={index} item={item} canUndo={isIdle && changes.length === 0} />
        ))}
        {writing !== '' && <Words text={writing} />}
        {status === 'working' && (
          <li role="status" className="flex items-center gap-2 text-[15px] text-quiet">
            <LoaderCircle aria-hidden className="size-4.5 animate-spin" />
            Working…
          </li>
        )}
      </ol>
      {changes.length > 0 && (
        <Changes changes={changes}>
          <Checks checks={checks} />
          {isIdle && (
            <div className="ml-auto flex flex-wrap gap-2">
              <Confirm
                trigger={<Button size="small">Discard</Button>}
                title="Discard the changes?"
                text="The copy becomes the same as your game again. This cannot be undone."
                action="Discard them"
                onConfirm={() => {
                  run(work.discardChanges());
                }}
              />
              <Button
                size="small"
                tone="make"
                disabled={unsaved > 0}
                title={unsaved > 0 ? 'Save your changes in Code first' : undefined}
                onClick={() => {
                  run(work.acceptChanges());
                }}
              >
                <Check aria-hidden />
                Accept
              </Button>
            </div>
          )}
        </Changes>
      )}
      {question && <Question question={question} />}
      <form
        className="grid gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (isIdle) void send();
        }}
      >
        <label className="grid gap-1.5 text-sm text-quiet">
          Your message
          <textarea
            rows={3}
            value={text}
            placeholder="What should be different?"
            className="w-full resize-y rounded-lg border border-quiet/60 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-quiet"
            onChange={({ target }) => {
              setText(target.value);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (isIdle && text.trim() !== '') void send();
            }}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          {isIdle ? (
            <Button type="submit" look="main" tone="ai" disabled={text.trim() === ''}>
              <Send aria-hidden />
              Send
            </Button>
          ) : (
            <Button
              onClick={() => {
                run(work.stopAgent());
              }}
            >
              <Square aria-hidden />
              Stop
            </Button>
          )}
          {unsaved > 0 && (
            <span className="text-sm text-quiet">
              {plural(unsaved, 'file')} with changes in Code {unsaved === 1 ? 'is' : 'are'} saved
              first.
            </span>
          )}
        </div>
      </form>
      <div ref={end} />
    </div>
  );
}

function Point({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <Icon aria-hidden className="mt-0.5 size-5 text-ai-ink" />
      <div>
        <strong>{title}</strong>
        <p className="text-quiet">{children}</p>
      </div>
    </li>
  );
}

/** Text of a model. It is shown as it is, so nothing in it can become a link or a picture. */
function Words({ text }: { text: string }) {
  return (
    <li className="whitespace-pre-wrap wrap-anywhere">
      <span className="sr-only">Agent: </span>
      {text}
    </li>
  );
}

function Item({ item, canUndo }: { item: AgentItem; canUndo: boolean }) {
  switch (item.kind) {
    case 'you':
      return (
        <li className="justify-self-end rounded-xl bg-raised px-4 py-2.5 whitespace-pre-wrap wrap-anywhere">
          <span className="sr-only">You: </span>
          {item.text}
        </li>
      );
    case 'agent':
      return <Words text={item.text} />;
    case 'step':
      return (
        <li className="flex items-center gap-2 text-sm text-quiet wrap-anywhere">
          {item.failed ? (
            <CircleX aria-label="Did not work" className="size-4 text-bad-ink" />
          ) : (
            <Check aria-hidden className="size-4 text-quiet" />
          )}
          {item.text}
        </li>
      );
    case 'note':
      return (
        <li
          role={item.failed ? 'alert' : undefined}
          className={cn('text-[15px]', item.failed ? 'text-bad-ink' : 'text-quiet')}
        >
          {item.text}
        </li>
      );
    case 'accepted':
      return (
        <li className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-4 py-2.5 text-[15px]">
          {item.isUndone ? (
            <span className="text-quiet">You undid the change of {item.files.join(', ')}.</span>
          ) : (
            <>
              <span className="flex items-center gap-2">
                <Check aria-hidden className="size-4.5 text-quiet" />
                In your game now: {item.files.join(', ')}
              </span>
              <Button
                size="small"
                className="ml-auto"
                disabled={!canUndo}
                onClick={() => {
                  run(work.undoChanges(item.id));
                }}
              >
                <Undo2 aria-hidden />
                Undo
              </Button>
            </>
          )}
        </li>
      );
  }
}

function Checks({ checks }: Pick<AgentState, 'checks'>) {
  if (checks === 'passed')
    return (
      <Badge>
        <Check aria-hidden />
        Build and tests passed
      </Badge>
    );
  if (checks === 'failed')
    return (
      <Badge isBad>
        <CircleX aria-hidden />
        Build or tests failed
      </Badge>
    );
  return <Badge>Not checked</Badge>;
}

/** The agent wants to run code that it wrote, which nothing locks in. */
function Question({ question: { title, text } }: { question: { title: string; text: string } }) {
  const [always, setAlways] = useState(false);
  return (
    <Card role="alertdialog" aria-label={title} className="grid gap-3 border-edge">
      <h3 className="text-lg">{title}</h3>
      <p className="text-quiet">{text}</p>
      <label className="flex items-center gap-2.5 text-[15px]">
        <input
          type="checkbox"
          className="size-4 accent-ink"
          checked={always}
          onChange={({ target }) => {
            setAlways(target.checked);
          }}
        />
        Do not ask again in this conversation
      </label>
      <div className="flex gap-2.5">
        <Button
          onClick={() => {
            run(work.answerAgent(false, false));
          }}
        >
          No
        </Button>
        <Button
          tone="ai"
          onClick={() => {
            run(work.answerAgent(true, always));
          }}
        >
          Run it
        </Button>
      </div>
    </Card>
  );
}

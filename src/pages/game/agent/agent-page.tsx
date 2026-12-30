import {
  Check,
  CircleX,
  FileText,
  Lightbulb,
  LoaderCircle,
  MessageSquarePlus,
  SquareTerminal,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { AIDA, AidaIcon } from '@boardgame-studio/studio-pages/ui/aida';
import { useEffect, useRef, useState } from 'react';
import { GuideText } from '@boardgame-studio/studio-pages';
import type { Reference } from '../../../shared/references.js';
import type { AgentItem, AgentState } from '../../../shared/work.js';
import { Badge } from '@boardgame-studio/studio-pages/ui/badge';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { Confirm } from '@boardgame-studio/studio-pages/ui/dialog';
import { Loading, Skeleton } from '@boardgame-studio/studio-pages/ui/state';
import { plural } from '../../ui/words.js';
import { work } from '../bridge.js';
import { code } from '../code/code-store.js';
import { PageHead } from '../page-head.js';
import { account, loadAccount, refreshAccount } from '../../profile/account.js';
import { Balance } from '../../profile/balance.js';
import { ChooseAi } from '../../profile/choose-ai.js';
import { useStore } from '../../ui/store.js';
import { agent, refreshAgent } from './agent-store.js';
import { draft } from './ask.js';
import { Changes } from './changes.js';
import { ClaudeCode } from './claude-code.js';
import { Conversations } from './conversations.js';
import { Composer } from './composer.js';
import { DesignCard } from './design-card.js';
import { GuideCard, NextStep } from './guide-card.js';
import { Message } from './message.js';
import { Questions } from './questions.js';
import { run } from './run.js';

const DESIGN = 'docs/DESIGN.md';

const IDEAS = [
  'The game takes too long. What could make it shorter?',
  'Is the first player at an advantage? Check it with a simulation.',
  'Explain the rules of my game as the code has them.',
];

/** The designer says what bothers them, and an agent tries a change on a copy of the game. */
export function AgentPage({
  onSettings,
  onPlay,
  onOpen,
}: {
  onSettings: () => void;
  onPlay: () => void;
  /** Opens what a message refers to, on its own page. */
  onOpen: (reference: Reference) => void;
}) {
  const state = useStore(agent);
  const { unsaved } = useStore(code);
  const aiSource = useStore(account)?.aiSource;
  useEffect(() => {
    refreshAgent();
    loadAccount();
    refreshAccount();
    // The designer can come back from Claude Code, which moves the guide too.
    window.addEventListener('focus', refreshAgent);
    return () => {
      window.removeEventListener('focus', refreshAgent);
    };
  }, []);
  const { place, follow } = useFollow(state);
  if (!state)
    return (
      <Loading label="Loading the conversation…" className="grid max-w-230 gap-5 px-9 py-8">
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-34" />
      </Loading>
    );

  const { status, items, writing, changes, checks, question, questions, guide, model } = state;
  const isIdle = status === 'idle';
  const isIdea = guide?.step === 'design' && !guide.isStarted;
  /** The page with the design stands on its own, and not among the changes. */
  const design = guide?.step === 'design' && guide.isStarted ? guide.design : null;
  const listed = design === null ? changes : changes.filter(({ path }) => path !== DESIGN);
  return (
    <div
      ref={place}
      className="flex min-h-full max-w-230 flex-col gap-5 px-9 pt-8 max-md:px-5 max-md:pt-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHead
          title={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <AidaIcon aria-hidden className="size-8 text-ai-ink" />
              {AIDA.name}
              <span className="text-base font-medium text-ai-ink">{AIDA.title}</span>
            </span>
          }
        >
          Say what bothers you about your game. AIDA tries a change on a copy, and you decide what
          stays.
        </PageHead>
        <div className="flex flex-wrap gap-2">
          <Conversations current={state.conversation} isIdle={status === 'idle'} />
          <ClaudeCode state={state} />
          {items.length > 0 && (
            <Button
              size="small"
              tone="ai"
              title="This one stays in the list, also with its open changes"
              blocked={status === 'idle' ? null : 'Wait for AIDA, or stop it first'}
              onClick={() => {
                run(work.resetAgent());
              }}
            >
              <MessageSquarePlus aria-hidden />
              New conversation
            </Button>
          )}
        </div>
      </div>
      {aiSource === null && <ChooseAi />}
      <GuideCard state={state} />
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
            <Point
              icon={AidaIcon}
              title={aiSource === 'own' ? 'Uses your own key' : 'Comes with your plan'}
            >
              {aiSource === 'own'
                ? 'What AIDA reads of your game goes to Anthropic, and Anthropic bills its work to you.'
                : 'What AIDA reads of your game goes through our server to Anthropic.'}{' '}
              It never reads files such as <code>.env</code>. The model is <code>{model}</code>.{' '}
              <button type="button" className="underline underline-offset-3" onClick={onSettings}>
                {aiSource === 'own' ? 'Key and model' : 'AI and model'}
              </button>
            </Point>
            <Point icon={SquareTerminal} title="Or your own agent">
              With <strong>Continue in your own agent</strong>, you go on in Claude Code, Codex,
              Cursor or another one, and need no key here.
            </Point>
          </ul>
          {!guide && (
            <div className="flex flex-wrap gap-2">
              {IDEAS.map((idea) => (
                <Button
                  key={idea}
                  size="small"
                  className="h-auto py-1.5 text-left font-normal whitespace-normal"
                  onClick={() => {
                    draft.set({ ...draft.get(), text: idea });
                  }}
                >
                  {idea}
                </Button>
              ))}
            </div>
          )}
        </Card>
      )}
      <ol aria-label="Conversation" className="grid gap-3">
        {items.map((item, index) => (
          <Item key={index} item={item} canUndo={isIdle && changes.length === 0} onOpen={onOpen} />
        ))}
        {writing !== '' && <Words text={writing} />}
        {status === 'working' && (
          <li role="status" className="flex items-center gap-2 text-[15px] text-quiet">
            <LoaderCircle aria-hidden className="size-4.5 animate-spin" />
            Working…
          </li>
        )}
      </ol>
      {design !== null && <DesignCard design={design} canDecide={isIdle && unsaved === 0} />}
      {listed.length > 0 && (
        <Changes changes={listed}>
          {design === null && <Checks checks={checks} />}
          {isIdle && design === null && (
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
                blocked={unsaved > 0 ? 'Save your changes in Code first' : null}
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
      {questions && <Questions questions={questions} />}
      <NextStep state={state} onPlay={onPlay} />
      {/* The form of the questions has buttons of its own. */}
      {!questions && aiSource !== null && (
        <div className="sticky bottom-0 z-2 mt-auto bg-page pt-2 pb-5">
          <Composer
            isIdle={isIdle}
            label={isIdea ? 'Your idea' : 'Your message'}
            placeholder={
              isIdea
                ? 'A trading game for 3 to 5 people, about half an hour, where nobody knows…'
                : 'What should be different? Type @ to refer to a file, a simulation or a playtest.'
            }
            onSent={follow}
          >
            {isIdea && isIdle && (
              <Button
                size="small"
                look="ghost"
                onClick={() => {
                  run(work.sendToAgent('I have no idea yet. Suggest some.', []));
                }}
              >
                <Lightbulb aria-hidden />I have no idea yet
              </Button>
            )}
          </Composer>
          {aiSource === 'plan' && (
            <div className="pt-3">
              <Balance isIdle={isIdle} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** How far from the end the designer can be, in pixels, for the page to follow the conversation. */
const NEAR = 120;

/** Keeps the end of the conversation in view, unless the designer reads something further up. */
function useFollow(state: AgentState | null) {
  const place = useRef<HTMLDivElement>(null);
  const isFollowing = useRef(true);
  const isLoaded = state !== null;
  useEffect(() => {
    const page = place.current?.closest('.page');
    if (!page) return;
    const onScroll = () => {
      isFollowing.current = page.scrollHeight - page.scrollTop - page.clientHeight < NEAR;
    };
    page.addEventListener('scroll', onScroll);
    return () => {
      page.removeEventListener('scroll', onScroll);
    };
  }, [isLoaded]);
  const { items, writing, changes, question, questions } = state ?? {};
  useEffect(() => {
    // The form of the questions shows its start by itself.
    if (!isFollowing.current || !items?.length || questions) return;
    const page = place.current?.closest('.page');
    page?.scrollTo({ top: page.scrollHeight });
  }, [items, writing, changes, question, questions]);
  return {
    place,
    follow: () => {
      isFollowing.current = true;
    },
  };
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

/** Text of a model, with its formatting. A picture in it does not load, and a link asks no page. */
function Words({ text }: { text: string }) {
  return (
    <li className="markdown wrap-anywhere">
      <span className="sr-only">AIDA: </span>
      <GuideText text={text} />
    </li>
  );
}

function Item({
  item,
  canUndo,
  onOpen,
}: {
  item: AgentItem;
  canUndo: boolean;
  onOpen: (reference: Reference) => void;
}) {
  switch (item.kind) {
    case 'you':
      return (
        <li className="justify-self-end rounded-xl bg-raised px-4 py-2.5 whitespace-pre-wrap wrap-anywhere">
          <span className="sr-only">You: </span>
          <Message text={item.text} onOpen={onOpen} />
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
            <span className="text-quiet">You undid the change of {namesOf(item.files)}.</span>
          ) : (
            <>
              <AcceptedFiles files={item.files} />
              <Button
                size="small"
                className="ml-auto"
                blocked={canUndo ? null : 'Accept or discard the open changes first'}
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

type Files = Extract<AgentItem, { kind: 'accepted' }>['files'];

const namesOf = (files: Files) =>
  files.length <= 3 ? files.map(({ path }) => path).join(', ') : plural(files.length, 'file');

function AcceptedFiles({ files }: { files: Files }) {
  return (
    <details className="min-w-0 grow">
      <summary className="cursor-pointer wrap-anywhere">In your game now: {namesOf(files)}</summary>
      <ul className="grid gap-1.5 pt-2 pl-4 text-sm text-quiet">
        {files.map(({ path, summary }) => (
          <li key={path} className="wrap-anywhere">
            <span className="font-mono text-ink">{path}</span>
            {summary !== null && <span className="block">{summary}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Checks({ checks }: Pick<AgentState, 'checks'>) {
  if (checks === 'passed')
    return (
      <Badge tone="play">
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

/** The agent wants to run code that it wrote, or to add a package. */
function Question({
  question: { kind, title, text },
}: {
  question: NonNullable<AgentState['question']>;
}) {
  const [always, setAlways] = useState(false);
  return (
    <Card role="alertdialog" aria-label={title} className="grid gap-3 border-edge">
      <h3 className="text-lg">{title}</h3>
      <p className="whitespace-pre-wrap text-quiet">{text}</p>
      {kind === 'run' && (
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
      )}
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
          {kind === 'run' ? 'Run it' : 'Add it'}
        </Button>
      </div>
    </Card>
  );
}

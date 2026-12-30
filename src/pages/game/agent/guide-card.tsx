import { Check, Download, Play } from 'lucide-react';
import { AidaIcon } from '@boardgame-studio/studio-pages/ui/aida';
import { toast } from 'sonner';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { Confirm } from '@boardgame-studio/studio-pages/ui/dialog';
import { GUIDE_STEPS, type AgentState, type GuideStep } from '../../../shared/work.js';
import { messageOf } from '../../ui/words.js';
import { read, studio, work } from '../bridge.js';
import { run } from './run.js';

export const STEPS: Readonly<Record<GuideStep, { readonly title: string; readonly text: string }>> =
  {
    design: {
      title: 'The design',
      text: 'Describe your idea below. AIDA asks a few questions, and then writes one page with the rules for you to change and approve.',
    },
    rules: {
      title: 'The rules and a bot',
      text: 'AIDA turns your design into rules that work, with tests, and a bot that plays against you.',
    },
    table: {
      title: 'A table to play on',
      text: 'AIDA makes a simple table out of text and shapes, so that you can play your game.',
    },
    play: {
      title: 'Play it',
      text: 'Your first version is ready. Play it, and come back to AIDA with what bothers you.',
    },
  };

/** The steps of a guided start, and where the designer is. */
export function GuideCard({ state: { guide, status, changes } }: { state: AgentState }) {
  if (!guide) return null;
  const current = GUIDE_STEPS.indexOf(guide.step);
  const isIdle = status === 'idle';
  return (
    <Card role="region" aria-label="First version" className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <ol className="flex grow flex-wrap gap-2">
          {GUIDE_STEPS.map((id, at) => (
            <li key={id} aria-current={at === current ? 'step' : undefined}>
              <button
                type="button"
                disabled={!isIdle || changes.length > 0 || at === current}
                title={at === current ? undefined : 'Go to this step'}
                className={cn(
                  'flex items-center gap-2 rounded-full border px-3 py-1 text-sm',
                  at === current
                    ? 'border-ink text-ink disabled:opacity-100'
                    : 'border-line text-quiet',
                )}
                onClick={() => {
                  run(work.setGuideStep(id));
                }}
              >
                {at < current ? (
                  <Check aria-label="Done" className="size-4" />
                ) : (
                  <span aria-hidden>{at + 1}</span>
                )}
                {STEPS[id].title}
              </button>
            </li>
          ))}
        </ol>
        <Confirm
          trigger={
            <Button
              size="small"
              look="ghost"
              blocked={isIdle ? null : 'Wait for AIDA, or stop it first'}
            >
              Leave the guide
            </Button>
          }
          title="Leave the guide?"
          text="The steps go away. Your game, the design and this conversation stay, and you can go on in your own way."
          action="Leave it"
          onConfirm={() => {
            run(work.setGuideStep(null));
          }}
        />
      </div>
      <p className="text-quiet">{STEPS[guide.step].text}</p>
    </Card>
  );
}

/** What comes next in a guided start. It stands at the end of the conversation. */
export function NextStep({ state, onPlay }: { state: AgentState; onPlay: () => void }) {
  const { guide, status, changes, needsPackages } = state;
  if (!guide || status !== 'idle' || changes.length > 0) return null;
  const { step, isStarted } = guide;
  if (step === 'design' || (isStarted && !needsPackages)) return null;
  const [button, note] = needsPackages
    ? [
        <Button
          key="install"
          look="main"
          tone="make"
          onClick={() => {
            run(studio.installPackages());
          }}
        >
          <Download aria-hidden />
          Install the packages
        </Button>,
        'The game closes for a moment. The guide goes on after that, in a new conversation.',
      ]
    : step === 'play'
      ? [
          <Button
            key="play"
            look="main"
            tone="play"
            onClick={() => {
              read(work.setGuideStep(null)).then(onPlay, (error: unknown) => {
                toast.error(messageOf(error));
              });
            }}
          >
            <Play aria-hidden />
            Play your game
          </Button>,
          'Your first version is ready.',
        ]
      : [
          <Button
            key="begin"
            look="main"
            tone="ai"
            onClick={() => {
              run(work.startGuideStep());
            }}
          >
            <AidaIcon aria-hidden />
            Begin with this step
          </Button>,
          `Next: ${STEPS[step].title}`,
        ];
  return (
    <Card
      role="region"
      aria-label="Next step"
      className="flex flex-wrap items-center justify-between gap-4"
    >
      <p>{note}</p>
      {button}
    </Card>
  );
}

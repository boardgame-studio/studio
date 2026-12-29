import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { number } from '../../ui/words.js';
import type { DesignQuestion } from '../../../shared/work.js';
import { work } from '../bridge.js';
import { StopButton } from './composer.js';
import { run } from './run.js';

const LEAVE_IT = 'You decide.';

interface Answer {
  /** The labels of choices, or a number. Empty for what the agent should decide. */
  readonly picked: readonly string[];
  readonly words: string;
}

/** The answer in one text: what was picked, and what the designer wrote about it. */
function writeAnswer({ picked, words }: Answer): string {
  const parts = [picked.join(', '), words.trim()].filter((part) => part !== '');
  return parts.length === 0 ? LEAVE_IT : parts.join('. ');
}

/** What the agent wants to know, as one form. A question without an answer is left to the agent. */
export function Questions({ questions }: { questions: readonly DesignQuestion[] }) {
  const [answers, setAnswers] = useState<readonly Answer[]>(() =>
    questions.map(() => ({ picked: [], words: '' })),
  );
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <div ref={form} className="scroll-mt-5">
      <Card aria-label="Questions of the agent" role="region" className="border-edge">
        <form
          className="grid gap-7"
          onSubmit={(event) => {
            event.preventDefault();
            run(work.answerQuestions(answers.map(writeAnswer)));
          }}
        >
          <p className="text-quiet">Skip what you want to leave to the agent.</p>
          {questions.map((question, at) => (
            <Question
              key={at}
              question={question}
              answer={answers[at] ?? { picked: [], words: '' }}
              onAnswer={(answer) => {
                setAnswers(answers.map((before, index) => (index === at ? answer : before)));
              }}
            />
          ))}
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <StopButton />
            <Button type="submit" look="main" tone="ai">
              {questions.length === 1 ? 'Send the answer' : 'Send all answers'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function Question({
  question,
  answer: { picked, words },
  onAnswer,
}: {
  question: DesignQuestion;
  answer: Answer;
  onAnswer: (answer: Answer) => void;
}) {
  const pick = (next: readonly string[]) => {
    onAnswer({ picked: next, words });
  };
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-lg font-semibold">{question.question}</legend>
      {(question.kind === 'one' || question.kind === 'several') && (
        <Choices question={question} picked={picked} onPick={pick} />
      )}
      {question.kind === 'number' && <Slider question={question} picked={picked} onPick={pick} />}
      <textarea
        rows={question.kind === 'text' ? 3 : 1}
        aria-label={`In your own words: ${question.question}`}
        placeholder={
          question.kind === 'text' ? 'Your answer' : 'Add something, or answer in your own words'
        }
        value={words}
        className="field-sizing-content max-h-60 w-full resize-none rounded-lg border border-quiet/60 bg-surface px-3.5 py-2 text-[15px] text-ink placeholder:text-quiet"
        onChange={({ target }) => {
          onAnswer({ picked, words: target.value });
        }}
      />
    </fieldset>
  );
}

function Choices({
  question: { kind, choices },
  picked,
  onPick,
}: {
  question: Extract<DesignQuestion, { kind: 'one' | 'several' }>;
  picked: readonly string[];
  onPick: (picked: readonly string[]) => void;
}) {
  const id = useId();
  const options = [
    ...choices.map((choice) => ({ ...choice, value: choice.label })),
    { value: null, label: 'You decide', detail: '' },
  ];
  return options.map(({ value, label, detail }) => {
    const isPicked = value === null ? picked.length === 0 : picked.includes(value);
    return (
      <label
        key={value}
        className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3.5 py-2 text-[15px] has-checked:border-ink"
      >
        <input
          type={kind === 'one' || value === null ? 'radio' : 'checkbox'}
          name={kind === 'one' ? id : `${id}-${label}`}
          className="mt-1 size-4 shrink-0 accent-ink"
          checked={isPicked}
          onChange={() => {
            if (value === null) onPick([]);
            else if (kind === 'one') onPick([value]);
            else if (isPicked) onPick(picked.filter((other) => other !== value));
            // In the order of the choices.
            else
              onPick(
                choices
                  .map((choice) => choice.label)
                  .filter((other) => other === value || picked.includes(other)),
              );
          }}
        />
        <span>
          {label}
          {detail !== '' && <span className="block text-sm text-quiet">{detail}</span>}
        </span>
      </label>
    );
  });
}

function Slider({
  question: { question, min, max, step, unit },
  picked: [picked],
  onPick,
}: {
  question: Extract<DesignQuestion, { kind: 'number' }>;
  picked: readonly string[];
  onPick: (picked: readonly string[]) => void;
}) {
  /** Where it stands before the designer moves it, which is no answer yet. */
  const [value, setValue] = useState(() => min + Math.round((max - min) / 2 / step) * step);
  const textOf = (count: number) => `${number(count)} ${unit}`.trim();
  const pick = (next: number) => {
    setValue(next);
    onPick([textOf(next)]);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
      <input
        type="range"
        {...{ min, max, step, value }}
        aria-label={question}
        aria-valuetext={picked ?? 'You decide'}
        className="h-8 min-w-40 grow accent-ink"
        onChange={({ target }) => {
          pick(target.valueAsNumber);
        }}
        // A click on the place where it stands is an answer too.
        onPointerUp={({ currentTarget }) => {
          pick(currentTarget.valueAsNumber);
        }}
      />
      <output className={cn('min-w-28', picked === undefined ? 'text-quiet' : 'font-semibold')}>
        {picked ?? 'You decide'}
      </output>
      <Button
        size="small"
        look="ghost"
        className={cn(picked === undefined && 'invisible')}
        onClick={() => {
          onPick([]);
        }}
      >
        You decide
      </Button>
      <span className="basis-full text-sm text-quiet">
        From {number(min)} to {textOf(max)}
      </span>
    </div>
  );
}

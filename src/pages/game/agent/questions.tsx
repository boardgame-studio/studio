import { useId, useState, type ReactNode } from 'react';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import type { DesignQuestion } from '../../../shared/work.js';
import { work } from '../bridge.js';
import { run } from './run.js';

const LEAVE_IT = 'You decide.';
const OWN = 'own';

/** What the agent wants to know. Each question has choices, room for own words, and a way to skip it. */
export function Questions({ questions }: { questions: readonly DesignQuestion[] }) {
  const id = useId();
  const [chosen, setChosen] = useState<readonly (string | null)[]>(() => questions.map(() => null));
  const [own, setOwn] = useState<readonly string[]>(() => questions.map(() => ''));
  const change = <T,>(list: readonly T[], at: number, value: T) =>
    list.map((before, index) => (index === at ? value : before));
  const answers = questions.map((_, at) =>
    chosen[at] === OWN ? (own[at] ?? '').trim() : (chosen[at] ?? ''),
  );
  return (
    <Card aria-label="Questions of the agent" role="region" className="border-edge">
      <form
        className="grid gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          run(work.answerQuestions(answers));
        }}
      >
        {questions.map(({ question, choices }, at) => {
          const option = (value: string, content: ReactNode) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3.5 py-2.5 text-[15px] has-checked:border-ink"
            >
              <input
                type="radio"
                name={`${id}-${at}`}
                className="mt-1 size-4 shrink-0 accent-ink"
                checked={chosen[at] === value}
                onChange={() => {
                  setChosen(change(chosen, at, value));
                }}
              />
              {content}
            </label>
          );
          return (
            <fieldset key={at} className="grid gap-2">
              <legend className="mb-2 text-lg font-semibold">{question}</legend>
              {choices.map(({ label, detail }) =>
                option(
                  label,
                  <span>
                    {label}
                    {detail !== '' && <span className="block text-sm text-quiet">{detail}</span>}
                  </span>,
                ),
              )}
              {option(LEAVE_IT, <span>You decide</span>)}
              {option(
                OWN,
                <span className="grid grow gap-1.5">
                  Something else
                  {chosen[at] === OWN && (
                    <input
                      type="text"
                      autoFocus
                      aria-label={`Your answer: ${question}`}
                      value={own[at]}
                      className="w-full rounded-lg border border-quiet/60 bg-surface px-3 py-2 text-ink"
                      onChange={({ target }) => {
                        setOwn(change(own, at, target.value));
                      }}
                    />
                  )}
                </span>,
              )}
            </fieldset>
          );
        })}
        <div className="flex justify-end">
          <Button type="submit" look="main" tone="ai" disabled={answers.includes('')}>
            Answer
          </Button>
        </div>
      </form>
    </Card>
  );
}

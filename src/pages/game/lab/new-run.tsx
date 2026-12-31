import { useGameInfo } from '@boardgame-studio/studio-pages';
import { FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card, CardTitle } from '@boardgame-studio/studio-pages/ui/card';
import { SelectField, SwitchField, TextField } from '@boardgame-studio/studio-pages/ui/field';
import { Loading, Skeleton } from '@boardgame-studio/studio-pages/ui/state';
import { LONGEST_TITLE, MOST_MATCHES, MOST_THREADS } from '../../../shared/work.js';
import { BUSY, number } from '../../ui/words.js';
import { startTask, useIsRunning } from '../tasks.js';

/** The bot that every game has. */
const RANDOM = { id: 'Random', name: 'Random' };
/** The threads that this computer can run at the same time. */
const CORES = Math.min(navigator.hardwareConcurrency, MOST_THREADS);
/** Leaves two cores free, so that the computer stays quick for other work. */
const USUAL_THREADS = Math.max(1, CORES - 2);

/** Chooses who plays how often, and starts the matches. */
export function NewRun() {
  const game = useGameInfo();
  const isRunning = useIsRunning();
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [players, setPlayers] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [matches, setMatches] = useState('1000');
  const [seed, setSeed] = useState('');
  const [rotate, setRotate] = useState(true);
  const [threads, setThreads] = useState(USUAL_THREADS);
  const [problem, setProblem] = useState<string | null>(null);
  if (!game) {
    return (
      <Card>
        <Loading label="Loading the game…" className="grid gap-4">
          <Skeleton className="h-14 w-3/4" />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
            {Array.from({ length: 6 }, (_, field) => (
              <Skeleton key={field} className="h-17.5" />
            ))}
          </div>
          <Skeleton className="h-11 w-52" />
        </Loading>
      </Card>
    );
  }
  const bots = game.bots.some(({ id }) => id === RANDOM.id) ? game.bots : [...game.bots, RANDOM];
  const { min, max } = game.players;
  const count = players ?? min;
  const seats = Array.from(
    { length: count },
    (_, seat) => chosen[seat] ?? bots[0]?.id ?? RANDOM.id,
  );
  const amount = Number(matches);
  const isAmount = Number.isInteger(amount) && amount >= 1 && amount <= MOST_MATCHES;
  return (
    <Card>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isAmount || isRunning) return;
          setProblem(null);
          void startTask({
            kind: 'simulate',
            title: title.trim() === '' ? null : title.trim(),
            matches: amount,
            bots: seats,
            seed: seed.trim() === '' ? null : seed.trim(),
            rotate,
            threads,
          }).then((wrong) => {
            setProblem(wrong);
            // The next one is about something else.
            if (wrong === null) setTitle('');
          });
        }}
      >
        <div className="grid gap-0.5">
          <CardTitle>New simulation</CardTitle>
          <p className="text-quiet">
            It plays your files as they are now, and builds them first. You can go on working
            meanwhile.
          </p>
        </div>
        <TextField
          label="Name"
          className="max-w-120"
          value={title}
          maxLength={LONGEST_TITLE}
          placeholder={seats.map((id) => bots.find((bot) => bot.id === id)?.name ?? id).join(', ')}
          hint="What you want to find out, such as “Cheaper ships”. You can change it later."
          onChange={({ target }) => {
            setTitle(target.value);
          }}
        />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
          {max > min && (
            <SelectField
              label="Players"
              value={String(count)}
              onValueChange={(value) => {
                setPlayers(Number(value));
              }}
              options={Array.from({ length: max - min + 1 }, (_, index) => ({
                value: String(min + index),
                label: String(min + index),
              }))}
            />
          )}
          {seats.map((bot, seat) => (
            <SelectField
              key={seat}
              label={`Bot ${seat + 1}`}
              value={bot}
              onValueChange={(value) => {
                setChosen(seats.map((other, index) => (index === seat ? value : other)));
              }}
              options={bots.map(({ id, name }) => ({ value: id, label: name }))}
            />
          ))}
          <TextField
            label="Matches"
            inputMode="numeric"
            value={matches}
            problem={isAmount ? undefined : `A whole number from 1 to ${number(MOST_MATCHES)}`}
            onChange={({ target }) => {
              setMatches(target.value);
            }}
          />
          <TextField
            label="Seed"
            value={seed}
            placeholder="A new one"
            hint="The same seed gives the same matches."
            onChange={({ target }) => {
              setSeed(target.value);
            }}
          />
          <SelectField
            label="Threads"
            value={String(threads)}
            onValueChange={(value) => {
              setThreads(Number(value));
            }}
            hint="How many matches run at the same time. The result is the same."
            options={Array.from({ length: CORES }, (_, index) => ({
              value: String(index + 1),
              label: String(index + 1),
            }))}
          />
        </div>
        <SwitchField
          label="The bots change seats after each match"
          checked={rotate}
          onChange={setRotate}
          hint="Otherwise a good seat looks like a good bot."
        />
        {problem !== null && (
          <p role="alert" className="text-bad-ink">
            {problem}
          </p>
        )}
        <Button
          type="submit"
          look="main"
          tone="test"
          className="justify-self-start"
          blocked={isRunning ? BUSY : isAmount ? null : 'Choose how many matches first'}
        >
          <FlaskConical aria-hidden />
          Start the simulation
        </Button>
      </form>
    </Card>
  );
}

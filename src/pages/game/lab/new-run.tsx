import { useGameInfo } from '@boardgame-studio/studio-pages';
import { FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../ui/button.js';
import { Card, CardTitle } from '../../ui/card.js';
import { SelectField, SwitchField, TextField } from '../../ui/field.js';
import { Loading } from '../../ui/state.js';
import { startTask, useIsRunning } from '../tasks.js';

/** The bot that every game has. */
const RANDOM = { id: 'Random', name: 'Random' };
const MOST = 1_000_000;

/** Chooses who plays how often, and starts the matches. */
export function NewRun() {
  const game = useGameInfo();
  const isRunning = useIsRunning();
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [players, setPlayers] = useState<number | null>(null);
  const [matches, setMatches] = useState('1000');
  const [seed, setSeed] = useState('');
  const [rotate, setRotate] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  if (!game) {
    return (
      <Card>
        <Loading label="Loading the game…" />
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
  const isAmount = Number.isInteger(amount) && amount >= 1 && amount <= MOST;
  return (
    <Card className="border-lab/45">
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isAmount || isRunning) return;
          setProblem(null);
          void startTask({
            kind: 'simulate',
            matches: amount,
            bots: seats,
            seed: seed.trim() === '' ? null : seed.trim(),
            rotate,
          }).then(setProblem);
        }}
      >
        <div className="grid gap-0.5">
          <CardTitle>New simulation</CardTitle>
          <p className="text-quiet">
            It plays your files as they are now, and builds them first. You can go on working
            meanwhile.
          </p>
        </div>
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
            problem={isAmount ? undefined : 'A whole number from 1 to 1,000,000'}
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
        </div>
        <SwitchField
          label="The bots change seats after each match"
          checked={rotate}
          onChange={setRotate}
          hint="Otherwise a good seat looks like a good bot."
        />
        {problem !== null && (
          <p role="alert" className="text-bad">
            {problem}
          </p>
        )}
        <Button
          type="submit"
          look="play"
          className="justify-self-start"
          disabled={!isAmount || isRunning}
        >
          <FlaskConical aria-hidden />
          Start the simulation
        </Button>
      </form>
    </Card>
  );
}

import { AidaIcon } from '@boardgame-studio/studio-pages/ui/aida';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import type { ReactNode } from 'react';
import { writeReference } from '../../../shared/references.js';
import { useHasAi } from '../../profile/account.js';
import { sendQuestion } from '../agent/ask.js';
import { keyOf } from './words.js';

const nameOfResult = (info: SimulationInfo) =>
  writeReference({ kind: 'sim', target: keyOf(info), at: null });

export const askResult = (info: SimulationInfo): string =>
  `Analyse the simulation ${nameOfResult(info)}. What does it say about my game: is it fair for each seat and place, is its length right, and is something too strong or never used? Say which numbers are only chance. Then name the one change that you would try first. Do not change anything yet.`;

/** `other` stands in the second column, as on the page. */
export const askComparison = (info: SimulationInfo, other: SimulationInfo): string =>
  `Compare the simulations ${nameOfResult(info)} and ${nameOfResult(other)}. What is different in the second one, what is only chance, and what probably caused it? Say which of the two is better for the players, and what you would try next. Do not change anything yet.`;

/** Lets AIDA read the numbers and say what they mean. Without AI, there is nothing. */
export function AnalyseButton({
  name,
  question,
  children,
}: {
  /** What it analyses, for a screen reader. */
  name: string;
  question: string;
  children: ReactNode;
}) {
  if (!useHasAi()) return null;
  return (
    <Button
      tone="ai"
      look="main"
      aria-label={`Analyse ${name} with AIDA`}
      title="AIDA reads the numbers, and says what they mean for your game"
      onClick={() => void sendQuestion(question)}
    >
      <AidaIcon aria-hidden />
      {children}
    </Button>
  );
}

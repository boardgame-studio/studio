import { AidaIcon } from '@boardgame-studio/studio-pages/ui/aida';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import type { AgentFile } from '../../../shared/work.js';
import { writeReference, type Reference } from '../../../shared/references.js';
import { useHasAi } from '../../profile/account.js';
import { Store } from '../../ui/store.js';

/** The message that the designer writes. It stays while another page shows. */
export const draft = new Store<{ readonly text: string; readonly files: readonly AgentFile[] }>({
  text: '',
  files: [],
});

/** Grows each time that the designer asks about something on another page, which opens the agent. */
export const asked = new Store(0);

/** Opens the agent, with something of the game in the message. `note` follows it. */
export function askAbout(reference: Reference, note = ''): void {
  const { text, files } = draft.get();
  const before = text.trim() === '' ? '' : `${text.trimEnd()} `;
  draft.set({ text: `${before}${writeReference(reference)}${note} `, files });
  asked.set(asked.get() + 1);
}

/** Beside something that a message can refer to. Without AI, there is nothing. */
export function AskButton({
  reference,
  name,
  hasText = false,
}: {
  reference: Reference;
  /** What it is called, for a screen reader. */
  name: string;
  /** Where there is room for more than an icon. */
  hasText?: boolean;
}) {
  if (!useHasAi()) return null;
  return (
    <Button
      size={hasText ? 'normal' : 'small'}
      tone="ai"
      look={hasText ? 'plain' : 'ghost'}
      {...(!hasText && { className: 'px-2' })}
      aria-label={`Ask AIDA about ${name}`}
      title="Open AIDA with this in the message"
      onClick={() => {
        askAbout(reference);
      }}
    >
      <AidaIcon aria-hidden />
      {hasText && 'Ask AIDA'}
    </Button>
  );
}

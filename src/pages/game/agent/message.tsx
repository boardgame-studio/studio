import { FileText, FlaskConical, Gamepad2, Package, Save, type LucideIcon } from 'lucide-react';
import {
  splitReferences,
  splitTarget,
  writeReference,
  type Reference,
  type ReferenceKind,
} from '../../../shared/references.js';

export const REFERENCE_ICONS: Readonly<Record<ReferenceKind, LucideIcon>> = {
  file: FileText,
  sim: FlaskConical,
  playtest: Gamepad2,
  save: Save,
  build: Package,
};

function nameOf({ kind, target, at }: Reference): string {
  const end = (word: string) => (at === null ? '' : `, ${word} ${at}`);
  if (kind === 'file') return `${/[^/]+\/?$/.exec(target)?.[0] ?? target}${end('line')}`;
  if (kind === 'build') return `Build ${target}`;
  const { version, name } = splitTarget(target);
  const noun = { sim: 'Simulation', playtest: 'Playtest', save: 'Saved match' }[kind];
  return `${noun} ${name} (${version})${end(kind === 'sim' ? 'match' : 'move')}`;
}

/** What the designer wrote. A click on something that it refers to opens it. */
export function Message({
  text,
  onOpen,
}: {
  text: string;
  onOpen: (reference: Reference) => void;
}) {
  return splitReferences(text).map((part, at) => {
    if (typeof part === 'string') return part;
    const Icon = REFERENCE_ICONS[part.kind];
    return (
      <button
        key={at}
        type="button"
        title={writeReference(part)}
        className="mx-0.5 inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-page px-1.5 text-left text-[15px] hover:border-edge"
        onClick={() => {
          onOpen(part);
        }}
      >
        <Icon aria-hidden className="size-3.5 shrink-0 text-ai-ink" />
        {nameOf(part)}
      </button>
    );
  });
}

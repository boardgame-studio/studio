import { AtSign, FileText, Paperclip, Send, Square, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { MOST_FILES } from '../../../shared/work.js';
import { messageOf, plural } from '../../ui/words.js';
import { read, work } from '../bridge.js';
import { code } from '../code/code-store.js';
import { useStore } from '../../ui/store.js';
import { draft } from './ask.js';
import { REFERENCE_ICONS } from './message.js';
import { run } from './run.js';
import { findWord, suggest, type Suggestion } from './suggest.js';
import { useThings } from './things.js';

/** Where the designer writes to the agent, adds files, and refers to things of the game with `@`. */
export function Composer({
  isIdle,
  label,
  placeholder,
  onSent,
  children,
}: {
  isIdle: boolean;
  label: string;
  placeholder: string;
  onSent: () => void;
  children?: ReactNode;
}) {
  const id = useId();
  const { text, files } = useStore(draft);
  const { unsaved } = useStore(code);
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [cursor, setCursor] = useState(0);
  /** Where the cursor goes after a suggestion is in the text. */
  const next = useRef<number | null>(null);
  /** The start of a word whose menu the designer closed. */
  const [closed, setClosed] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const [hasFocus, setFocus] = useState(false);

  const found = hasFocus ? findWord(text, cursor) : null;
  const word = found && found.start !== closed ? found : null;
  const things = useThings(word !== null);
  const list = word ? suggest(word.word, things) : [];
  const chosen = Math.min(at, list.length - 1);
  const isOpen = list.length > 0;

  useEffect(() => {
    // The designer comes here from a button beside something, to write about it.
    if (draft.get().text === '') return;
    box.current?.focus();
    box.current?.setSelectionRange(draft.get().text.length, draft.get().text.length);
  }, []);
  useLayoutEffect(() => {
    if (next.current === null) return;
    box.current?.focus();
    box.current?.setSelectionRange(next.current, next.current);
    next.current = null;
  }, [text]);

  const canSend = isIdle && (text.trim() !== '' || files.length > 0);
  const setText = (value: string) => {
    draft.set({ ...draft.get(), text: value });
  };
  /** Puts something in the place of the text between two positions. */
  const insert = (from: number, to: number, value: string) => {
    next.current = from + value.length;
    setCursor(next.current);
    setAt(0);
    setClosed(null);
    setText(text.slice(0, from) + value + text.slice(to));
  };
  const take = (item: Suggestion) => {
    if (word) insert(word.start, cursor, item.text.endsWith(':') ? item.text : `${item.text} `);
  };
  const send = async () => {
    // The copy is made of the files, so AIDA would not see what is only in the editor.
    if (!(await code.get().save())) {
      toast.error('Your code could not be saved, so AIDA would work on older files.');
      return;
    }
    try {
      await read(work.sendToAgent(text, files));
      draft.set({ text: '', files: [] });
      onSent();
    } catch (error) {
      toast.error(messageOf(error));
    }
  };
  const add = async (picked: readonly File[]) => {
    try {
      const added = await Promise.all(
        picked.map(async (file) => ({
          name: file.name,
          data: new Uint8Array(await file.arrayBuffer()),
        })),
      );
      draft.set({ ...draft.get(), files: [...draft.get().files, ...added] });
    } catch (error) {
      toast.error(messageOf(error));
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const item = list[chosen];
    if (item) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step !== undefined) setAt((chosen + step + list.length) % list.length);
      else if (event.key === 'Enter' || event.key === 'Tab') take(item);
      else if (event.key === 'Escape') setClosed(word?.start ?? null);
      else return;
      event.preventDefault();
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    if (canSend) void send();
  };
  return (
    <form
      className="relative grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) void send();
      }}
    >
      {isOpen && <Suggestions id={id} list={list} chosen={chosen} onTake={take} />}
      <div className="grid gap-1 rounded-xl border border-quiet/60 bg-surface p-2 focus-within:border-ink">
        {files.length > 0 && (
          <ul aria-label="Files" className="flex flex-wrap gap-2 p-1">
            {files.map(({ name }, index) => (
              <li
                key={index}
                className="flex items-center gap-2 rounded-lg border border-line py-0.5 pr-0.5 pl-2.5 text-sm wrap-anywhere"
              >
                <FileText aria-hidden className="size-4 shrink-0 text-quiet" />
                {name}
                <Button
                  size="small"
                  look="ghost"
                  className="px-1.5"
                  aria-label={`Remove ${name}`}
                  onClick={() => {
                    draft.set({ text, files: files.filter((_, other) => other !== index) });
                  }}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={box}
          rows={2}
          value={text}
          aria-label={label}
          placeholder={placeholder}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? id : undefined}
          aria-activedescendant={isOpen ? `${id}-${chosen}` : undefined}
          className="field-sizing-content max-h-[35vh] min-h-14 w-full resize-none px-2 py-1 text-base text-ink outline-none placeholder:text-quiet"
          onChange={({ target }) => {
            setText(target.value);
            setCursor(target.selectionStart);
            setAt(0);
          }}
          onSelect={({ currentTarget }) => {
            setCursor(currentTarget.selectionStart);
          }}
          onFocus={() => {
            setFocus(true);
          }}
          onBlur={() => {
            setFocus(false);
          }}
          onKeyDown={onKeyDown}
        />
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            aria-label="Files for AIDA"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            onChange={({ target }) => {
              void add([...(target.files ?? [])]);
              // The same file can be chosen again.
              target.value = '';
            }}
          />
          <Button
            size="small"
            look="ghost"
            disabled={files.length >= MOST_FILES}
            onClick={() => {
              picker.current?.click();
            }}
          >
            <Paperclip aria-hidden />
            Add a PDF or text…
          </Button>
          <Button
            size="small"
            look="ghost"
            title="Refer to a file, a simulation, a playtest, a saved match or a build"
            onClick={() => {
              const before = text.slice(0, cursor);
              insert(cursor, cursor, before === '' || /\s$/.test(before) ? '@' : ' @');
            }}
          >
            <AtSign aria-hidden />
            Refer to…
          </Button>
          {children}
          {unsaved > 0 && (
            <span className="text-sm text-quiet">
              {plural(unsaved, 'file')} with changes in Code {unsaved === 1 ? 'is' : 'are'} saved
              first.
            </span>
          )}
          <span className="ml-auto">
            {isIdle ? (
              <Button
                type="submit"
                size="small"
                look="main"
                tone="ai"
                blocked={canSend ? null : 'Write a message first'}
              >
                <Send aria-hidden />
                Send
              </Button>
            ) : (
              <StopButton />
            )}
          </span>
        </div>
      </div>
    </form>
  );
}

export function StopButton() {
  return (
    <Button
      size="small"
      onClick={() => {
        run(work.stopAgent());
      }}
    >
      <Square aria-hidden />
      Stop
    </Button>
  );
}

function Suggestions({
  id,
  list,
  chosen,
  onTake,
}: {
  id: string;
  list: readonly Suggestion[];
  chosen: number;
  onTake: (item: Suggestion) => void;
}) {
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    row.current?.scrollIntoView({ block: 'nearest' });
  }, [chosen]);
  return (
    <ul
      id={id}
      role="listbox"
      aria-label="Things of the game"
      className="absolute inset-x-0 bottom-full z-10 mb-2 max-h-72 overflow-auto rounded-xl border border-edge bg-raised p-1.5 shadow-lg"
    >
      {list.map((item, index) => {
        const Icon = REFERENCE_ICONS[item.kind];
        return (
          <li
            key={item.text}
            ref={index === chosen ? row : undefined}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === chosen}
            className={cn(
              'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[15px] hover:bg-surface',
              index === chosen && 'bg-surface',
            )}
            // The text keeps the focus.
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              onTake(item);
            }}
          >
            <Icon aria-hidden className="size-4 shrink-0 text-ai-ink" />
            <span className="shrink-0">{item.title}</span>
            <span className="min-w-0 truncate text-sm text-quiet">{item.detail}</span>
          </li>
        );
      })}
    </ul>
  );
}

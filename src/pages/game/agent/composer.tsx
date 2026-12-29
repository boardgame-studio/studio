import { FileText, Paperclip, Send, Square, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { MOST_FILES, type AgentFile } from '../../../shared/work.js';
import { messageOf, plural } from '../../ui/words.js';
import { read, work } from '../bridge.js';
import { code } from '../code/code-store.js';
import { useStore } from '../store.js';
import { run } from './run.js';

/** Where the designer writes to the agent, and adds files. */
export function Composer({
  text,
  onText,
  isIdle,
  label,
  placeholder,
  children,
}: {
  text: string;
  onText: (text: string) => void;
  isIdle: boolean;
  label: string;
  placeholder: string;
  children?: ReactNode;
}) {
  const { unsaved } = useStore(code);
  const [files, setFiles] = useState<readonly AgentFile[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const canSend = isIdle && (text.trim() !== '' || files.length > 0);
  const send = async () => {
    // The copy is made of the files, so the agent would not see what is only in the editor.
    if (!(await code.get().save())) {
      toast.error('Your code could not be saved, so the agent would work on older files.');
      return;
    }
    try {
      await read(work.sendToAgent(text, files));
      onText('');
      setFiles([]);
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
      setFiles((before) => [...before, ...added]);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };
  return (
    <form
      className="grid gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) void send();
      }}
    >
      <label className="grid gap-1.5 text-sm text-quiet">
        {label}
        <textarea
          rows={3}
          value={text}
          placeholder={placeholder}
          className="w-full resize-y rounded-lg border border-quiet/60 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-quiet"
          onChange={({ target }) => {
            onText(target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (canSend) void send();
          }}
        />
      </label>
      {files.length > 0 && (
        <ul aria-label="Files" className="flex flex-wrap gap-2">
          {files.map(({ name }, at) => (
            <li
              key={at}
              className="flex items-center gap-2 rounded-lg border border-line py-1 pr-1 pl-3 text-sm wrap-anywhere"
            >
              <FileText aria-hidden className="size-4 shrink-0 text-quiet" />
              {name}
              <Button
                size="small"
                look="ghost"
                aria-label={`Remove ${name}`}
                onClick={() => {
                  setFiles(files.filter((_, index) => index !== at));
                }}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {isIdle ? (
          <Button type="submit" look="main" tone="ai" disabled={!canSend}>
            <Send aria-hidden />
            Send
          </Button>
        ) : (
          <Button
            onClick={() => {
              run(work.stopAgent());
            }}
          >
            <Square aria-hidden />
            Stop
          </Button>
        )}
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="Files for the agent"
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          onChange={({ target }) => {
            void add([...(target.files ?? [])]);
            // The same file can be chosen again.
            target.value = '';
          }}
        />
        <Button
          disabled={files.length >= MOST_FILES}
          onClick={() => {
            picker.current?.click();
          }}
        >
          <Paperclip aria-hidden />
          Add a PDF or text…
        </Button>
        {children}
        {unsaved > 0 && (
          <span className="text-sm text-quiet">
            {plural(unsaved, 'file')} with changes in Code {unsaved === 1 ? 'is' : 'are'} saved
            first.
          </span>
        )}
      </div>
    </form>
  );
}

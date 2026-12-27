import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Download, FileInput } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Check } from '../controls';
import { useConversations } from '../conversation-services';
import { readingParts, type SavedClip } from './saved';
import { useCapture } from './services';
import { passageFile, readPassage } from './reading';

export function PassageInput({ open }: { open: (item: SavedClip) => void }) {
  const { selectPassage } = useCapture();
  const file = useRef<HTMLInputElement>(null);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);

  async function preview(chosen: File) {
    wait(true);
    fail('');
    try {
      const item = await readPassage(chosen);
      if (file.current) open(item);
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not read the file.');
    } finally {
      wait(false);
    }
  }

  return (
    <>
      <input
        ref={file}
        hidden
        type="file"
        accept=".json"
        onChange={(e) => {
          const chosen = selectPassage(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
          if (chosen) void preview(chosen);
        }}
      />
      <Button
        size="sm"
        variant="outline"
        className="ui-control-sm clip-import"
        title="Open passage file"
        disabled={busy}
        onClick={() => {
          const sample = selectPassage();
          if (sample) void preview(sample);
          else file.current?.click();
        }}
      >
        <FileInput aria-hidden />{' '}
        <span>
          Open <span className="clip-file-kind">passage </span>file
        </span>
      </Button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function Transfer({ item }: { item: SavedClip }) {
  const { download } = useConversations();
  const [include, allow] = useState(false);
  const [error, fail] = useState(false);
  const output = passageFile(item);
  return (
    <NativeDisclosure
      label="Read on another device"
      onToggle={(e) => {
        if (!e.currentTarget.open) allow(false);
      }}
    >
      <div className="stack">
        <p>Anyone with this file can read it. Annotations, tags and surrounding text stay here.</p>
        <label className="field">
          Passage file preview
          <Textarea readOnly rows={6} value={output} />
        </label>
        <Check checked={include} set={allow}>
          Include the full address, citation, passage and reading position
        </Check>
        <Button
          className="ui-control-sm"
          size="sm"
          variant="outline"
          disabled={!include}
          onClick={() => {
            try {
              fail(false);
              download('passage.json', new Blob([output], { type: 'application/json' }));
            } catch {
              fail(true);
            }
          }}
        >
          <Download aria-hidden /> Save passage file
        </Button>
        {error && <p role="alert">Could not download. Try again.</p>}
        <small>
          Move the file privately. In Connect, open the file under Saved → Read later. Copies are independent. Delete
          the file separately.
        </small>
      </div>
    </NativeDisclosure>
  );
}

export function ClipSource({ item }: { item: SavedClip }) {
  return (
    <div className="clip-source">
      <h1 dir="auto">{item.title.trim() || 'Untitled clip'}</h1>
      <small>{[item.site.trim(), item.author, item.published].filter(Boolean).join(' · ')}</small>
      <a href={item.url} dir="ltr" target="_blank" rel="noreferrer noopener">
        {item.url} <ArrowUpRight aria-label="Open source" />
      </a>
    </div>
  );
}

export function Reader({
  item,
  busy,
  error,
  back,
  backLabel,
  edit,
  move,
}: {
  item: SavedClip;
  busy: boolean;
  error: string;
  back: () => void;
  backLabel: string;
  edit: () => void;
  move: (reading: SavedClip['reading']) => void;
}) {
  const text = item.quote?.exact ?? item.markdown;
  const parts = useMemo(() => readingParts(text), [text]);
  const reading = item.reading!;
  const { part } = reading;
  const copy = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    copy.current?.focus({ preventScroll: true });
  }, [part]);

  return (
    <div className="stack clip-reader">
      <header className="clip-status">
        <div className="row justify-between">
          <Button className="ui-control-sm" size="sm" variant="ghost" disabled={busy} onClick={back}>
            <ArrowLeft aria-hidden /> {backLabel}
          </Button>
          <Button className="ui-control-sm" size="sm" variant="outline" disabled={busy} onClick={edit}>
            Clip details
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
      </header>
      <ClipSource item={item} />
      <article className="clip-copy" ref={copy} tabIndex={-1} dir="auto">
        <small dir="ltr">
          {parts.length > 1 && (
            <>
              <span role="status">
                Part {part + 1} of {parts.length}
              </span>{' '}
              ·{' '}
            </>
          )}
          Saved {item.quote ? 'passage' : 'text'} · {new Date(item.captured).toLocaleString()}
        </small>
        {parts[part]}
      </article>
      {parts.length > 1 && (
        <div>
          <div className="row justify-between">
            <Button
              className="ui-control-sm"
              size="sm"
              variant="outline"
              disabled={busy || !part}
              onClick={() => move({ ...reading, part: part - 1 })}
            >
              <ChevronLeft aria-hidden /> Previous
            </Button>
            <Button
              className="ui-control-sm"
              size="sm"
              disabled={busy || part + 1 === parts.length}
              onClick={() => move({ ...reading, part: part + 1 })}
            >
              Next <ChevronRight aria-hidden />
            </Button>
          </div>
          <small className="mt-2">Read later remembers this part in this profile.</small>
        </div>
      )}
      {item.quote && <Transfer item={item} key={part} />}
      <div className="clip-remove">
        <Button className="ui-control-sm" size="sm" variant="outline" disabled={busy} onClick={() => move(undefined)}>
          Remove from Read later
        </Button>
        <small>Clears your place. Keeps the clip and annotation in All clips.</small>
      </div>
    </div>
  );
}

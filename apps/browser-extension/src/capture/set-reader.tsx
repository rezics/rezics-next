import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ClipSource } from './reader';
import { readingParts, savedText } from './highlights';
import { useReadingSize } from './reading-size';
import { researchSet, type ResearchSet, type SavedClip } from './saved';
import { useCapture } from './services';

type Page = { clip: SavedClip; parts: string[] } | 'missing' | 'failed';

export function SetReader({
  set,
  initial,
  saved,
  back,
}: {
  set: ResearchSet;
  initial: { index: number; part: number };
  saved: (next: ResearchSet) => void;
  back: (index: number) => void;
}) {
  const { readSelection, writeSet } = useCapture();
  const size = useReadingSize();
  const [index, select] = useState(initial.index);
  const [part, turn] = useState(initial.part);
  const [page, show] = useState<Page>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [attempt, retry] = useState(0);
  const heading = useRef<HTMLDivElement>(null);
  const visited = useRef(new Map<string, number>());
  const id = set.ids[index]!;
  const here = set.place?.id === id && set.place.part === part;
  const last = index === set.ids.length - 1;

  useEffect(() => {
    let active = true;
    void readSelection(set, id).then(
      (clips) => {
        if (!active) return;
        const clip = clips.get(id);
        show(clip ? { clip, parts: readingParts(savedText(clip)) } : 'missing');
      },
      (error) => {
        if (!active) return;
        show('failed');
        fail(error instanceof Error ? error.message : 'Could not open this clip.');
      },
    );
    return () => {
      active = false;
    };
  }, [id, set, readSelection, attempt]);

  useLayoutEffect(() => {
    if (!page) return;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [index, part, !!page]);

  function visit(next: number) {
    if (busy) return;
    visited.current.set(id, part);
    fail('');
    show(undefined);
    select(next);
    turn(visited.current.get(set.ids[next]!) ?? 0);
  }

  async function bookmark(clear: boolean) {
    wait(true);
    fail('');
    try {
      const next = researchSet(set.name, set.ids);
      if (!clear) next.place = { id, part };
      await writeSet({ previous: set, save: next });
      saved(next);
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not save the set place. Try again.');
    } finally {
      wait(false);
    }
  }

  const current = page && typeof page !== 'string' ? page : undefined;
  const available = current && current.parts[part] !== undefined;
  return (
    <section
      className="stack mx-auto w-full max-w-[68ch]"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy && !size.options) back(index);
      }}
    >
      <header className="clip-status">
        <div className="row justify-between">
          <Button size="sm" variant="ghost" className="ui-control-sm" disabled={busy} onClick={() => back(index)}>
            <ArrowLeft aria-hidden /> Set
          </Button>
          {(available || here) && (
            <Button
              size="sm"
              variant="outline"
              className="ui-control-sm"
              focusableWhenDisabled
              disabled={busy}
              onClick={() => void bookmark(here)}
            >
              <Bookmark aria-hidden /> {here ? 'Clear place' : 'Save place'}
            </Button>
          )}
          {size.toggle}
        </div>
        {size.options}
      </header>
      <div ref={heading} tabIndex={-1} className="stack">
        <div>
          <strong dir="auto">{set.name}</strong>
          <small role="status">
            Clip {index + 1} of {set.ids.length}
            {available && ' · Part ' + (part + 1) + ' of ' + current.parts.length}
            {here && ' · Saved place'}
          </small>
        </div>
        {current && <ClipSource item={current.clip} />}
      </div>
      {error && <p role="alert">{error}</p>}
      {!page && <p role="status">Opening saved copy…</p>}
      {page === 'missing' && (
        <p role="alert">Clip {index + 1} is missing from this device. Its position in the set is unchanged.</p>
      )}
      {(page === 'failed' || page === 'missing') && (
        <div className="row">
          <Button
            size="sm"
            className="ui-control-sm"
            variant="outline"
            onClick={() => {
              fail('');
              show(undefined);
              retry(attempt + 1);
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {current && (
        <article>
          <small>Saved {new Date(current.clip.captured).toLocaleString()}</small>
          {!available ? (
            <p role="alert">This part is no longer available.</p>
          ) : current.parts[part] ? (
            <div className="clip-words" dir="auto" style={{ fontSize: size.size }}>
              {current.parts[part]}
            </div>
          ) : (
            <p>Citation only. No text was saved.</p>
          )}
          {current.parts.length > 1 && (
            <div className="row justify-between mt-4">
              <Button
                size="sm"
                className="ui-control-sm"
                variant="outline"
                disabled={busy || !part}
                onClick={() => turn(part - 1)}
              >
                Previous part
              </Button>
              <Button
                size="sm"
                className="ui-control-sm"
                variant="outline"
                disabled={busy || part + 1 >= current.parts.length}
                onClick={() => turn(part + 1)}
              >
                Next part
              </Button>
            </div>
          )}
        </article>
      )}
      {page && page !== 'failed' && (
        <div className="row justify-between border-t pt-3">
          <Button
            size="sm"
            className="ui-control-sm"
            variant="ghost"
            disabled={busy || !index}
            onClick={() => visit(index - 1)}
          >
            <ChevronLeft aria-hidden /> Previous clip
          </Button>
          <Button
            size="sm"
            className="ui-control-sm"
            disabled={busy}
            onClick={() => (last ? back(index) : visit(index + 1))}
          >
            {last ? 'Back to set' : 'Next clip'} <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
      <small>Save place keeps this clip and part in this set only. Read later stays unchanged.</small>
    </section>
  );
}

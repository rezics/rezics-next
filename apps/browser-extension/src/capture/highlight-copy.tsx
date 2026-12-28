import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Check } from '../controls';
import { ExportPreview } from './export';
import { excerpt, location, savedText, highlightMarkdown, type Highlight } from './highlights';
import type { SavedClip } from './saved';
import { useCapture, type CaptureServices } from './services';

function sameMark(mark: Highlight, other?: Highlight) {
  return other && mark.start === other.start && mark.end === other.end && mark.note === other.note;
}

// The same address and words can belong to several captures. Only a newer
// revision of this exact saved text can be adopted after a conflict.
async function readCopy(
  item: SavedClip,
  read: CaptureServices['readSelection'],
): Promise<SavedClip | 'missing' | 'replaced' | 'failed'> {
  try {
    const copy = (await read([item.id])).get(item.id);
    if (!copy) return 'missing';
    if (
      copy.id !== item.id ||
      copy.captured !== item.captured ||
      copy.mode !== item.mode ||
      copy.url !== item.url ||
      savedText(copy) !== savedText(item) ||
      !Number.isSafeInteger(copy.revision) ||
      copy.revision < item.revision
    )
      return 'replaced';
    if (
      copy.revision === item.revision &&
      (copy.title !== item.title ||
        copy.author !== item.author ||
        copy.site !== item.site ||
        copy.published !== item.published ||
        copy.subjectId !== item.subjectId ||
        copy.note !== item.note ||
        copy.highlights?.length !== item.highlights?.length ||
        item.highlights?.some((mark, index) => !sameMark(mark, copy.highlights?.[index])))
    )
      return 'replaced';
    return copy;
  } catch {
    return 'failed';
  }
}

const problems = {
  missing: 'This saved copy was deleted. Choose another copy from the list.',
  replaced: 'This saved copy no longer matches the original. Reopen it from the list.',
  failed: 'Could not check this copy on the device. Check storage access and try again.',
  changed: 'This saved copy changed. Review the current highlights before copying again.',
};

export function HighlightCopy({
  item,
  parts,
  webOrigin,
  back,
  leave,
  backLabel,
  refresh,
}: {
  item: SavedClip;
  parts: string[];
  webOrigin: string;
  back: () => void;
  leave: () => void;
  backLabel: string;
  refresh: (copy: SavedClip) => void;
}) {
  const { readSelection } = useCapture();
  const [state, setState] = useState<'checking' | 'ready' | 'updated' | keyof typeof problems>('checking');
  const [dropped, setDropped] = useState<string[]>([]);
  const [loading, load] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const [url, includeURL] = useState(false);
  const [chosen, choose] = useState(new Map<number, boolean>());
  const text = savedText(item);
  const marks = item.highlights ?? [];

  useEffect(() => {
    if (state !== 'checking') return;
    let active = true;
    void readCopy(item, readSelection).then((copy) => {
      if (active) setState(typeof copy === 'string' ? copy : copy.revision === item.revision ? 'ready' : 'changed');
    });
    return () => {
      active = false;
    };
  }, [item, readSelection, state]);

  useLayoutEffect(() => {
    if (state === 'checking' || state === 'ready' || heading.current?.closest('[hidden]')) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [state]);

  async function verify() {
    const copy = await readCopy(item, readSelection);
    if (!heading.current) return false;
    if (typeof copy !== 'string' && copy.revision === item.revision) return true;
    includeURL(false);
    setState(typeof copy === 'string' ? copy : 'changed');
    return false;
  }

  async function resume() {
    load(true);
    const copy = await readCopy(item, readSelection);
    if (!heading.current) return;
    load(false);
    if (typeof copy === 'string') return setState(copy);
    const kept = new Map<number, boolean>();
    const removed: string[] = [];
    for (const mark of marks) {
      if (!chosen.has(mark.start)) continue;
      if (copy.highlights?.some((next) => sameMark(mark, next))) kept.set(mark.start, false);
      else removed.push(location(parts, mark.start).label);
    }
    setDropped(removed);
    choose(kept);
    refresh(copy);
    setState('updated');
  }

  const problem = state === 'checking' || state === 'ready' || state === 'updated' ? undefined : problems[state];
  const exit = problem ? leave : back;
  if (problem || state === 'checking' || !marks.length)
    return (
      <section
        className="stack items-start"
        onKeyDown={(event) => {
          if (event.key === 'Escape') exit();
        }}
      >
        <Button autoFocus size="sm" variant="ghost" className="ui-control-sm" onClick={exit}>
          <ArrowLeft aria-hidden /> {problem ? backLabel : 'Back to reading'}
        </Button>
        <h1 ref={heading} tabIndex={-1}>
          Copy highlights
        </h1>
        <strong dir="auto">{item.title}</strong>
        {problem ? (
          <p role="alert">{problem}</p>
        ) : (
          <p role="status">{state === 'checking' ? 'Checking saved copy…' : 'This copy has no highlights left.'}</p>
        )}
        {(state === 'changed' || state === 'failed') && (
          <Button
            size="sm"
            className="ui-control-sm"
            focusableWhenDisabled
            disabled={loading}
            onClick={() => void resume()}
          >
            {loading ? 'Checking…' : state === 'failed' ? 'Retry' : 'Review current highlights'}
          </Button>
        )}
      </section>
    );
  const lines = marks
    .filter(({ start }) => chosen.has(start))
    .map((mark) =>
      highlightMarkdown(
        location(parts, mark.start).label,
        excerpt(text, mark),
        chosen.get(mark.start) ? mark.note : '',
      ),
    );
  const source = {
    clip: { ...item, markdown: lines.join('\n\n') },
    include: { url, body: true, note: false },
  };
  return (
    <section
      className="stack clip-review"
      onKeyDown={(event) => {
        if (event.key === 'Escape') back();
      }}
    >
      <header className="clip-status row justify-between">
        <Button autoFocus size="sm" variant="ghost" className="ui-control-sm" onClick={back}>
          <ArrowLeft aria-hidden /> Back to reading
        </Button>
        {!!lines.length && (
          <Button
            variant="outline"
            size="sm"
            className="ui-control-sm clip-jump"
            onClick={() => {
              output.current?.querySelector('textarea')?.focus({ preventScroll: true });
              output.current?.scrollIntoView({ block: 'start' });
            }}
          >
            Preview <ArrowDown aria-hidden />
          </Button>
        )}
      </header>
      <div>
        <h1 ref={heading} tabIndex={-1}>
          Copy highlights
        </h1>
        {state === 'updated' && (
          <div className="notice my-2" role="status">
            {dropped.length === 1 && <p>{dropped[0]} changed or was removed.</p>}
            {dropped.length > 1 && <p>{dropped.length} selections changed or were removed.</p>}
            <p>Only unchanged highlights stay selected. Choose the URL and private notes again.</p>
          </div>
        )}
        <strong dir="auto">{item.title}</strong>
        <p>Choose the words and private notes to include with the citation. Check for links in the text.</p>
      </div>
      <div className="clip-composition">
        <div>
          <Check checked={url} set={includeURL}>
            Include the full source URL
          </Check>
          <small dir="ltr">{item.url}</small>
          {marks.map((mark) => (
            <div className="clip-copy-option" key={mark.start}>
              <small>{location(parts, mark.start).label}</small>
              <Check
                checked={chosen.has(mark.start)}
                set={(value) => {
                  const next = new Map(chosen);
                  if (value) next.set(mark.start, false);
                  else next.delete(mark.start);
                  choose(next);
                }}
              >
                <span dir="auto">
                  {excerpt(text, mark)}
                  <span className="sr-only"> · {location(parts, mark.start).label}</span>
                </span>
              </Check>
              {mark.note && (
                <div className="ms-6">
                  {chosen.has(mark.start) && (
                    <Check
                      checked={!!chosen.get(mark.start)}
                      set={(value) => choose(new Map(chosen).set(mark.start, value))}
                    >
                      Include private note<span className="sr-only"> · {location(parts, mark.start).label}</span>
                    </Check>
                  )}
                  <small dir="auto">
                    {!chosen.has(mark.start) && 'Private note · '}
                    {mark.note}
                  </small>
                </div>
              )}
            </div>
          ))}
        </div>
        <div ref={output} className="clip-preview">
          {lines.length ? (
            <ExportPreview sources={[source]} webOrigin={webOrigin} verify={verify} />
          ) : (
            <p>Choose a highlight to preview the Markdown.</p>
          )}
        </div>
      </div>
    </section>
  );
}

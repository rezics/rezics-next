import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { X } from 'lucide-react';
import { PassageNavigation } from './passage-navigation.tsx';
import type { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react';
import type { Heading, OutlineIndex } from './outline-index.ts';
import { fullPreview } from './markdown-buffer.ts';

export type OutlineControls = { follow: (line: number) => void; focus: () => void };

const pageSize = 40;
const levels = [
  { value: '6', label: 'All levels' },
  { value: '1', label: 'H1 only' },
  ...[2, 3, 4, 5].map((level) => ({ value: String(level), label: 'H1–H' + level })),
];

function preceding(headings: Heading[], line: number) {
  let low = 0;
  let high = headings.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (headings[middle]!.line <= line) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export function ManuscriptOutline({
  ref,
  view,
  open,
  onClose,
  onJump,
}: {
  ref: Ref<OutlineControls>;
  view: EditorView;
  open: boolean;
  onClose: () => void;
  onJump: (heading: Heading, levels: string) => void;
}) {
  const doc = view.state.doc;
  const help = useId();
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [result, setResult] = useState<{ doc: Text; index: OutlineIndex | null }>();
  const [query, setQuery] = useState('');
  const [depth, setDepth] = useState(6);
  const [line, setLine] = useState(1);
  const [chosen, setChosen] = useState<number>();
  const pendingFocus = useRef(false);
  const indexing = useRef(false);
  const updating = result?.doc !== doc;
  const index = result?.index;

  useImperativeHandle(
    ref,
    () => ({
      focus: () => search.current?.select(),
      follow: (next) => {
        if (open) {
          setLine(next);
          setChosen(undefined);
        }
      },
    }),
    [open],
  );

  useLayoutEffect(() => {
    if (!open) return;
    setLine(view.state.doc.lineAt(view.state.selection.main.head).number);
    setChosen(undefined);
    search.current?.select();
  }, [open, view]);

  useEffect(() => {
    if (!updating) return;
    if (!open) {
      indexing.current = false;
      setResult(undefined);
      return;
    }
    let worker: Worker | undefined;
    function failed() {
      setResult({ doc, index: null });
    }
    const delay = setTimeout(
      () => {
        try {
          worker = new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = (event: MessageEvent<OutlineIndex>) => setResult({ doc, index: event.data });
          worker.onerror = failed;
          worker.postMessage({ source: doc.toString(), fullPreview: fullPreview(doc) });
        } catch {
          failed();
        }
      },
      indexing.current ? 250 : 0,
    );
    indexing.current = true;
    return () => {
      clearTimeout(delay);
      worker?.terminate();
    };
  }, [open, doc, updating, result]);

  const matches = useMemo(() => {
    if (!index || !open) return [];
    const needle = query.trim().toLowerCase();
    if (!needle && depth === 6) return index.headings;
    return index.headings.filter((item) => item.level <= depth && item.title.toLowerCase().includes(needle));
  }, [index, open, query, depth]);

  const current = index?.headings[preceding(index.headings, line)];
  const active = Math.min(matches.length - 1, chosen ?? Math.max(0, preceding(matches, line)));
  const start = Math.floor(Math.max(active, 0) / pageSize) * pageSize;
  const end = Math.min(matches.length, start + pageSize);

  useLayoutEffect(() => {
    const item = list.current?.querySelector('button[tabindex="0"]');
    if (!(item instanceof HTMLButtonElement)) return;
    if (pendingFocus.current) item.focus({ preventScroll: true });
    pendingFocus.current = false;
    item.scrollIntoView({ block: 'nearest' });
  }, [active, matches]);

  if (!open) return null;

  function move(next: number) {
    if (updating || !matches.length) return;
    const position = Math.max(0, Math.min(next, matches.length - 1));
    if (position === active) list.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
    else {
      pendingFocus.current = true;
      setChosen(position);
    }
  }

  function jump(heading: Heading) {
    if (!index || updating || view.state.doc !== doc || view.composing || view.state.readOnly) return;
    onJump(heading, index.previewLevels);
  }

  function navigate(event: KeyboardEvent) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || !event.currentTarget.contains(event.target as Node))
      return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.target === search.current) {
      if (event.key === 'Enter' && matches[active]) jump(matches[active]!);
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') move(active);
      else return;
    } else if (list.current?.contains(event.target as Node)) {
      if (event.key === 'ArrowDown') move(active + 1);
      else if (event.key === 'ArrowUp') move(active - 1);
      else if (event.key === 'Home') move(0);
      else if (event.key === 'End') move(matches.length - 1);
      else if (event.key === 'PageDown') move(active + pageSize);
      else if (event.key === 'PageUp') move(active - pageSize);
      else return;
    } else return;
    event.preventDefault();
  }

  return (
    <nav
      className="flex min-h-0 flex-col gap-2 border-e border-sidebar-border bg-sidebar p-3 text-sidebar-foreground"
      aria-label="Manuscript outline"
      onKeyDown={navigate}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Outline</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ui-touch-target"
          aria-label="Close outline"
          title="Close (Esc)"
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <span className="sr-only" id={help}>
          Use the arrow keys to browse headings, Enter to jump and Escape to close.
        </span>
        <Input
          className="flex-1"
          ref={search}
          type="search"
          aria-label="Find a heading"
          aria-describedby={help}
          placeholder="Find a heading"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(0);
          }}
        />
        <ChoiceField
          aria-label="Show heading levels"
          className="w-auto shrink-0"
          value={String(depth)}
          items={levels}
          onValueChange={(value) => {
            setDepth(Number(value));
            setChosen(0);
          }}
        />
      </div>
      {matches.length ? (
        <>
          <ol
            ref={list}
            className="min-h-0 flex-1 overflow-auto overscroll-contain"
            start={start + 1}
            aria-busy={updating}
          >
            {matches.slice(start, end).map((item, position) => (
              <li key={item.line}>
                <Button
                  variant="ghost"
                  className="ui-control grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-2 rounded-lg px-2 py-2 text-start font-normal ring-inset aria-[current=location]:bg-sidebar-accent aria-[current=location]:font-semibold data-[level=1]:font-semibold"
                  disabled={updating}
                  aria-current={!updating && item === current ? 'location' : undefined}
                  data-level={item.level}
                  tabIndex={start + position === active ? 0 : -1}
                  style={{ paddingInlineStart: 8 + (item.level - 1) * 8 }}
                  onClick={() => jump(item)}
                >
                  <span className="text-xs text-muted-foreground">H{item.level}</span>
                  <bdi>
                    {item.title.length > 240 ? item.title.slice(0, 240) + '…' : item.title || 'Untitled heading'}
                  </bdi>
                  <span className="text-xs text-muted-foreground tabular-nums">Line {item.line}</span>
                </Button>
              </li>
            ))}
          </ol>
          <div className="border-t border-sidebar-border pt-1">
            {matches.length > pageSize ? (
              <PassageNavigation
                previous="Previous headings"
                next="Next headings"
                onPrevious={!updating && start > 0 ? () => move(start - pageSize) : undefined}
                onNext={!updating && end < matches.length ? () => move(end) : undefined}
              >
                {updating ? 'Updating…' : `${start + 1}–${end} of ${matches.length}`}
              </PassageNavigation>
            ) : (
              <p role="status" className="pt-1 text-xs text-muted-foreground">
                {updating ? 'Updating…' : `${matches.length} heading${matches.length === 1 ? '' : 's'}`}
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="py-2 text-muted-foreground" role="status">
          {updating || index === undefined ? (
            'Updating outline…'
          ) : index === null ? (
            <>
              Couldn’t read headings.{' '}
              <Button variant="link" className="ui-control-sm px-0" type="button" onClick={() => setResult(undefined)}>
                Retry
              </Button>
            </>
          ) : index.headings.length ? (
            <>
              No matching headings.{' '}
              <Button
                variant="link"
                className="ui-control-sm px-0"
                type="button"
                onClick={() => {
                  setDepth(6);
                  setQuery('');
                  setChosen(undefined);
                  search.current?.focus();
                }}
              >
                Show all headings
              </Button>
            </>
          ) : (
            <>
              No headings yet. In Source, start a line with <code># Chapter</code> or <code>## Scene</code>.
            </>
          )}
        </p>
      )}
    </nav>
  );
}

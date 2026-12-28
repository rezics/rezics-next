import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { MoveRequest } from './scene-move.ts';
import { ArrowUpDown, X } from 'lucide-react';
import { PassageNavigation } from './passage-navigation.tsx';
import { useManuscriptList } from './manuscript-list.ts';
import type { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import type { Heading, OutlineIndex } from '@rezics/document/markdown-outline';
import { fullPreview } from './markdown-buffer.ts';

export function outlineLine(view: EditorView) {
  const { doc, selection } = view.state;
  const { anchor, head } = selection.main;
  return doc.lineAt(anchor < head ? head - 1 : head).number;
}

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
  onMove,
  busy,
}: {
  ref: Ref<OutlineControls>;
  view: EditorView;
  open: boolean;
  onClose: () => void;
  busy: boolean;
  onMove: (request: MoveRequest) => void;
  onJump: (heading: Heading, levels: string) => void;
}) {
  const doc = view.state.doc;
  const help = useId();
  const [result, setResult] = useState<{ doc: Text; index: OutlineIndex | null }>();
  const [query, setQuery] = useState('');
  const [depth, setDepth] = useState(6);
  const [line, setLine] = useState(1);
  const [chosen, setChosen] = useState<number>();
  const indexing = useRef(false);
  const updating = result?.doc !== doc;
  const index = result?.index;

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

  const { search, list, move, navigate } = useManuscriptList({
    active,
    total: updating ? 0 : matches.length,
    pageSize,
    results: matches,
    choose: setChosen,
    onClose,
    onEnter: () => jump(matches[active]!),
  });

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
    setLine(outlineLine(view));
    setChosen(undefined);
    search.current?.select();
  }, [open, view]);

  if (!open) return null;

  function jump(heading: Heading) {
    if (!index || updating || view.state.doc !== doc || view.composing || view.state.readOnly) return;
    onJump(heading, index.previewLevels);
  }

  return (
    <nav
      className="@container flex min-h-0 flex-col gap-2 border-e border-sidebar-border bg-sidebar p-3 text-sidebar-foreground"
      aria-label="Manuscript outline"
      onKeyDown={navigate}
    >
      <div className="grid grid-cols-[1fr_auto] items-center gap-2 @md:grid-cols-[auto_1fr_auto]">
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
        <div className="col-span-full flex items-center gap-2 @md:col-span-1 @md:col-start-2 @md:row-start-1">
          <span className="sr-only" id={help}>
            Use the arrow keys to browse headings, Enter to jump, Alt+Up or Alt+Down to preview moving a section and
            Escape to close.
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
              <li key={item.line} className="flex items-center">
                <Button
                  variant="ghost"
                  className="ui-control grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-2 rounded-lg px-2 py-2 text-start font-normal ring-inset aria-[current=location]:bg-sidebar-accent aria-[current=location]:font-semibold data-[level=1]:font-semibold"
                  disabled={updating}
                  aria-current={!updating && item === current ? 'location' : undefined}
                  data-level={item.level}
                  tabIndex={start + position === active ? 0 : -1}
                  style={{ paddingInlineStart: 8 + (item.level - 1) * 8 }}
                  aria-keyshortcuts={item.nested ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}
                  onKeyDown={(event) => {
                    if (item.nested || !event.altKey || event.nativeEvent.isComposing) return;
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    event.preventDefault();
                    if (!busy && !event.repeat && !updating && view.state.doc === doc && !view.composing)
                      onMove({ line: item.line, direction: event.key === 'ArrowUp' ? 'up' : 'down' });
                  }}
                  onClick={() => jump(item)}
                >
                  <span className="text-xs text-muted-foreground">H{item.level}</span>
                  <bdi>
                    {item.title.length > 240 ? item.title.slice(0, 240) + '…' : item.title || 'Untitled heading'}
                  </bdi>
                  <span className="text-xs text-muted-foreground tabular-nums">Line {item.line}</span>
                </Button>
                {!item.nested && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ui-touch-target text-muted-foreground ring-inset"
                    aria-label={'Move section at line ' + item.line}
                    title="Move section… (Alt+↑ / Alt+↓)"
                    aria-haspopup="dialog"
                    tabIndex={start + position === active ? 0 : -1}
                    disabled={busy || updating}
                    onClick={() => {
                      if (view.state.doc !== doc || view.composing) return;
                      setChosen(start + position);
                      onMove({ line: item.line });
                    }}
                  >
                    <ArrowUpDown aria-hidden />
                  </Button>
                )}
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

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { RecoverSelection } from './recover-selection';
import type { KeptHighlights, SelectionEntry } from './kept-highlights';
import type { PickedHighlight } from './reading-note';
import { useCapture } from './services';

export function SaveSelection({ picks, close }: { picks: PickedHighlight[]; close: (name?: string) => void }) {
  const { saveSelection } = useCapture();
  const [name, rename] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const input = useRef<HTMLInputElement>(null);

  async function save() {
    wait(true);
    fail('');
    try {
      await saveSelection(name, picks);
      close(name.trim());
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not save this selection.');
      wait(false);
      requestAnimationFrame(() => input.current?.focus());
    }
  }

  return (
    <form
      className="stack max-w-lg"
      onKeyDown={(e) => {
        if (!busy && e.key === 'Escape') close();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && name.trim()) void save();
      }}
    >
      <h1>Save selection</h1>
      <p>
        Save {picks.length} {picks.length === 1 ? 'highlight' : 'highlights'} in this order under a new name. Anyone
        using this browser profile can reopen them in Highlights.
      </p>
      <label className="field">
        Selection name
        <Input
          ref={input}
          autoFocus
          autoComplete="off"
          required
          maxLength={80}
          disabled={busy}
          value={name}
          onChange={(e) => rename(e.currentTarget.value)}
        />
      </label>
      <p>
        Only the name and references are saved. Sharing choices reset on reopen. You can review changed copies and skip
        missing highlights later.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <Button className="ui-control-sm" size="sm" type="submit" disabled={busy || !name.trim()}>
          <Bookmark aria-hidden /> Save on device
        </Button>
        <Button
          className="ui-control-sm"
          size="sm"
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => close()}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

type Action = { row: KeptHighlights; forget: boolean };

export function SavedSelections({
  count,
  open,
  back,
}: {
  count: number;
  open: (name: string, picks: PickedHighlight[]) => void;
  back: () => void;
}) {
  const { listSelections, reopenSelection, forgetSelection } = useCapture();
  const [history, setHistory] = useState<string[]>([]);
  const [result, show] = useState<Awaited<ReturnType<typeof listSelections>>>();
  const [recovery, recover] = useState<{ row: KeptHighlights; entries: SelectionEntry[] }>();
  const [confirm, ask] = useState<Action>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [notice, tell] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);

  function page(next: string[]) {
    fail('');
    show(undefined);
    ask(undefined);
    setHistory(next);
  }

  useEffect(() => {
    let active = true;
    heading.current?.focus();
    window.scrollTo(0, 0);
    void listSelections(history.at(-1)).then(
      (data) => {
        if (active) show(data);
      },
      () => {
        if (active) fail('Could not load selections. Refresh to try again.');
      },
    );
    return () => {
      active = false;
    };
  }, [history, listSelections]);

  function cancel() {
    ask(undefined);
    trigger.current?.focus();
  }

  async function perform({ row, forget }: Action, replace = false) {
    wait(true);
    ask(undefined);
    fail('');
    tell('');
    try {
      if (forget) {
        await forgetSelection(row);
        tell('Forgot “' + row.name + '”. Your highlights are unchanged.');
        page([]);
      } else {
        const entries = await reopenSelection(row);
        if (!heading.current) return;
        if (entries.some((e) => e.status !== 'intact')) recover({ row, entries });
        else if (count && !replace) ask({ row, forget });
        else
          open(
            row.name,
            entries.map((e) => e.pick!),
          );
      }
    } catch (e) {
      fail('“' + row.name + '” · ' + (e instanceof Error ? e.message : 'Could not check the selection. Try again.'));
      requestAnimationFrame(() => problem.current?.focus());
    } finally {
      wait(false);
    }
  }

  function choose(button: HTMLButtonElement, row: KeptHighlights, forget: boolean) {
    trigger.current = button;
    fail('');
    tell('');
    if (forget) ask({ row, forget });
    else void perform({ row, forget });
  }

  const list = (
    <section hidden={!!recovery} className="stack clip-review">
      <div className="row justify-between clip-status">
        <Button className="ui-control-sm" variant="ghost" size="sm" disabled={busy} onClick={back}>
          <ArrowLeft aria-hidden /> Highlights
        </Button>
        <Button
          className="ui-touch-target"
          variant="ghost"
          size="icon-sm"
          aria-label="Refresh saved selections"
          disabled={busy}
          onClick={() => {
            tell('');
            page([...history]);
          }}
        >
          <RefreshCw />
        </Button>
      </div>
      <h1 tabIndex={-1} ref={heading}>
        Saved selections
      </h1>
      <p>Reopen a reading note in its saved order. Choose citations, URLs and private notes again each time.</p>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p ref={problem} className="scroll-mt-20" tabIndex={-1} role="alert">
          {error}
        </p>
      )}
      {!result && !error && <p role="status">Loading selections…</p>}
      {result && !result.items.length && (
        <p>
          {history.length
            ? 'No more selections.'
            : 'Check highlights and choose Reading note → Save selection to keep them here.'}
        </p>
      )}
      <div>
        {result?.items.map((row) => (
          <div key={row.revision}>
            <div className="listing">
              <Button
                variant="ghost"
                className="entry"
                disabled={busy}
                aria-label={'Reopen ' + row.name}
                onClick={(e) => choose(e.currentTarget, row, false)}
              >
                <span className="min-w-0" dir="auto">
                  {row.name}
                  <small>
                    {Array.isArray(row.refs)
                      ? row.refs.length + (row.refs.length === 1 ? ' highlight' : ' highlights')
                      : 'Unavailable'}
                  </small>
                </span>
                <span className="shrink-0">Reopen</span>
              </Button>
              <Button
                className="ui-touch-target"
                variant="ghost"
                size="icon-sm"
                title="Forget selection"
                aria-label={'Forget ' + row.name}
                disabled={busy}
                onClick={(e) => choose(e.currentTarget, row, true)}
              >
                <Trash2 />
              </Button>
            </div>
            {confirm?.row === row && (
              <div
                className="notice"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') cancel();
                }}
              >
                <p>
                  {confirm.forget
                    ? 'Forget “' + row.name + '”? The original highlights will stay on this device.'
                    : 'Replace your current ' +
                      count +
                      (count === 1 ? ' highlight' : ' highlights') +
                      ' with “' +
                      row.name +
                      '”? Unsaved changes will be lost.'}
                </p>
                <div className="row">
                  <Button className="ui-control-sm" size="sm" variant="outline" autoFocus onClick={cancel}>
                    Cancel
                  </Button>
                  <Button
                    className="ui-control-sm"
                    size="sm"
                    variant={confirm.forget ? 'destructive' : 'default'}
                    onClick={() => void perform(confirm, true)}
                  >
                    {confirm.forget ? 'Forget selection' : 'Replace selection'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {(!!history.length || result?.more) && (
        <div className="row justify-between">
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={busy || !history.length}
            onClick={() => page(history.slice(0, -1))}
          >
            Previous
          </Button>
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={busy || !result?.more}
            onClick={() => page([...history, result!.items.at(-1)!.key])}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );

  return (
    <>
      {recovery && (
        <RecoverSelection
          row={recovery.row}
          initial={recovery.entries}
          count={count}
          open={(picks) => open('', picks)}
          cancel={(message) => {
            recover(undefined);
            if (message) fail(message);
            requestAnimationFrame(() => (message ? problem.current : trigger.current)?.focus());
          }}
        />
      )}
      {list}
    </>
  );
}

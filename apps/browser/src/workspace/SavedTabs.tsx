import { useEffect, useMemo, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { FormActions } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { ItemLabel, OpenNotice } from './LayoutLabels';
import { errorText } from './library';
import { layoutLimit } from './pairing';
import {
  checkSavedTabs,
  openSavedTabs,
  readSavedTabs,
  remainingSavedTabs,
  savedTabsPage,
  type SavedTab,
  type SavedTabsIndex,
  type TabReceipt,
} from './savedTabSearch';
import type { Workspace } from './store';

function SavedPosition({ entry, excerpt, status }: { entry: SavedTab; excerpt?: string; status?: string }) {
  return (
    <span className="grid min-w-0 gap-0.5 leading-snug">
      <small>
        <bdi>{entry.layout.name}</bdi> · {entry.slot}
      </small>
      {entry.item ? <ItemLabel item={entry.item} excerpt={excerpt} /> : <span>Item unavailable</span>}
      {status && <span className="text-xs font-medium">{status}</span>}
    </span>
  );
}

export function SavedTabs({ space, close }: { space: Workspace; close: () => void }) {
  const [source] = useState(space);
  const [trigger] = useState(() => document.activeElement);
  const [open, setOpen] = useState(true);
  const [index, setIndex] = useState<SavedTabsIndex>();
  const [query, search] = useState('');
  const [start, move] = useState(0);
  const [picked, select] = useState<SavedTab[]>([]);
  const [review, setReview] = useState(false);
  const [receipt, setReceipt] = useState<TabReceipt>();
  const [labels, setLabels] = useState<string[]>([]);
  const [error, report] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const results = useMemo(() => index && savedTabsPage(index, query, start), [index, query, start]);
  const selected = index?.entries.filter((entry) => picked.includes(entry)) ?? [];

  useEffect(() => {
    let active = true;
    readSavedTabs(source).then(
      (next) => {
        if (active) setIndex(next);
      },
      (problem) => {
        if (active) report(errorText(problem));
      },
    );
    return () => {
      active = false;
    };
  }, [source]);

  useEffect(() => {
    if (review || receipt) summary.current?.focus();
    else input.current?.focus();
  }, [index, review, receipt]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    report('');
    try {
      await action();
    } catch (problem) {
      report(errorText(problem));
    } finally {
      setBusy(false);
    }
  }

  function toggle(entry: SavedTab, checked: boolean) {
    select(checked ? [...picked, entry] : picked.filter((row) => row !== entry));
  }

  return (
    <ResponsiveDialog
      title={receipt ? 'Background tabs' : review ? 'Review saved tabs' : 'Find saved tabs'}
      description={null}
      closeLabel="Close"
      open={open}
      onOpenChange={(value) => {
        if (!busy) setOpen(value);
      }}
      onOpenChangeComplete={(value) => {
        if (!value) close();
      }}
      finalFocus={() => (trigger instanceof HTMLElement && trigger.isConnected ? trigger : false)}
    >
      <div className="workspace-form gap-3" aria-busy={busy}>
        {error && <p role="alert">{error}</p>}
        {!index || !results ? (
          !error && <p role="status">Checking open tabs…</p>
        ) : receipt ? (
          <>
            <p ref={summary} tabIndex={-1} className="outline-none" role="status">
              Created {receipt.created.length} of {selected.length} background tabs. Check each tab for load errors.
            </p>
            {receipt.error && <p role="alert">{receipt.error}</p>}
            <ol className="min-w-0 divide-y" aria-label="Tab results">
              {selected.map((entry, i) => (
                <li key={i} className="py-2">
                  <SavedPosition
                    entry={entry}
                    status={i < receipt.created.length ? (labels[i] ?? 'Created') : 'Not opened'}
                  />
                </li>
              ))}
            </ol>
            <FormActions>
              {!!receipt.created.length && (
                <Button
                  variant="ghost"
                  className="ui-control"
                  disabled={busy}
                  onClick={() => run(async () => setLabels(await checkSavedTabs(index, receipt)))}
                >
                  Check tabs
                </Button>
              )}
              {!!receipt.remaining.length && (
                <Button
                  variant="outline"
                  className="ui-control"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const latest = await readSavedTabs(source);
                      const remaining = remainingSavedTabs(latest, receipt);
                      setIndex(latest);
                      select(remaining);
                      setReceipt(undefined);
                      setReview(!!remaining.length);
                      move(0);
                      if (remaining.length < receipt.remaining.length)
                        report('Some tabs changed or are now open. Check the remaining choices.');
                    })
                  }
                >
                  Review remaining
                </Button>
              )}
              <Button className="ui-control" disabled={busy} onClick={() => setOpen(false)}>
                Done
              </Button>
            </FormActions>
          </>
        ) : review ? (
          <>
            <p ref={summary} tabIndex={-1} className="outline-none">
              Open separate tabs in the background, in this order. Your current tab stays active.
            </p>
            <ol className="min-w-0 divide-y" aria-label="Opening order">
              {selected.map((entry, i) => (
                <li key={i} className="py-2">
                  <SavedPosition entry={entry} />
                </li>
              ))}
            </ol>
            <OpenNotice items={selected.flatMap((entry) => entry.item ?? [])} />
            <FormActions>
              <Button variant="ghost" className="ui-control" disabled={busy} onClick={() => setReview(false)}>
                Change selection
              </Button>
              <Button
                className="ui-control"
                disabled={busy || !selected.length}
                onClick={() =>
                  run(async () => {
                    const result = await openSavedTabs(index, selected);
                    setReceipt(result);
                    setLabels([]);
                    if (result.created.length) setLabels(await checkSavedTabs(index, result));
                  })
                }
              >
                Open {selected.length} {selected.length === 1 ? 'tab' : 'tabs'}
              </Button>
            </FormActions>
          </>
        ) : (
          <>
            <Input
              type="search"
              ref={input}
              autoComplete="off"
              aria-label="Search saved tabs"
              placeholder="Layout, title, address or note"
              value={query}
              onChange={(event) => {
                search(event.target.value);
                move(0);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || !['ArrowDown', 'Enter'].includes(event.key)) return;
                event.preventDefault();
                choices.current
                  ?.querySelector<HTMLElement>('[role="checkbox"]:not([aria-disabled="true"]):not([data-disabled])')
                  ?.focus();
              }}
            />
            <div className="actions justify-between">
              <small role="status">
                {results.total ? start + 1 + '–' + (start + results.page.length) + ' of ' + results.total : '0 matches'}{' '}
                · <bdi>{source.name}</bdi>
              </small>
              {results.total > layoutLimit && (
                <div className="actions">
                  <Button
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    disabled={!start}
                    onClick={() => move(start - layoutLimit)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    disabled={results.next == null}
                    onClick={() => move(results.next!)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </div>
            {!index.entries.length ? (
              <p>Save a layout on Home first.</p>
            ) : !results.total ? (
              <p>No saved tabs match. Try a shorter name or part of an address.</p>
            ) : (
              <div className="source-links min-w-0 divide-y px-1" key={start + query} ref={choices}>
                {results.page.map(({ entry, excerpt }, i) => {
                  const same = picked.find((row) => row.address === entry.address);
                  const checked = same === entry;
                  const disabled =
                    !entry.item || !!entry.open.length || (!checked && (!!same || picked.length === layoutLimit));
                  const status = entry.open.length
                    ? 'Already open · Tab ' +
                      entry.open[0] +
                      (entry.open.length > 1 ? ' and ' + (entry.open.length - 1) + ' more' : '')
                    : same && !checked
                      ? 'Selected in ' + same.layout.name + ' · ' + same.slot
                      : entry.copies > 1
                        ? 'Same destination in ' + entry.copies + ' positions'
                        : '';
                  return (
                    <Label key={i} className="grid min-w-0 leading-snug has-aria-disabled:cursor-default">
                      <Checkbox
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={(value) => toggle(entry, value)}
                      />
                      <SavedPosition entry={entry} excerpt={excerpt} status={status} />
                    </Label>
                  );
                })}
              </div>
            )}
            {picked.length === layoutLimit && (
              <p role="status">Clear one of the {layoutLimit} choices to add another.</p>
            )}
            <FormActions>
              <Button className="ui-control" variant="ghost" disabled={!picked.length} onClick={() => select([])}>
                Clear selection
              </Button>
              <Button className="ui-control" disabled={!picked.length} onClick={() => setReview(true)}>
                Review ({picked.length})
              </Button>
            </FormActions>
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}

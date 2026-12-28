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
  type TabStatus,
} from './savedTabSearch';
import type { Workspace } from './store';

const availableChoice = '[role="checkbox"]:not([aria-disabled="true"]):not([data-disabled])';

function tabLabel(status?: TabStatus) {
  if (!status) return 'Created';
  if (status.state === 'missing') return 'Check the tab strip';
  const state = { changed: 'Address changed', loading: 'Loading', created: 'Created' }[status.state];
  return 'Tab ' + status.position + ' · ' + state;
}

function SavedPosition({ entry, excerpt, status }: { entry: SavedTab; excerpt?: string; status?: string }) {
  return (
    <span className="grid min-w-0 gap-0.5 leading-snug">
      <small>
        <bdi>{entry.layout.name}</bdi> · Saved tab {entry.slot}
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
  const [picked, select] = useState(() => new Map<SavedTab, string | undefined>());
  const [review, setReview] = useState(false);
  const [receipt, setReceipt] = useState<TabReceipt>();
  const [labels, setLabels] = useState<TabStatus[]>([]);
  const [error, report] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const results = useMemo(() => index && savedTabsPage(index, query, start), [index, query, start]);
  const selected = useMemo(() => index?.entries.filter((entry) => picked.has(entry)) ?? [], [index, picked]);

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

  function toggle(entry: SavedTab, checked: boolean, excerpt?: string) {
    const updated = new Map(picked);
    if (checked) updated.set(entry, excerpt);
    else updated.delete(entry);
    select(updated);
    report('');
    if (!updated.size) setReview(false);
  }

  async function recover(result: TabReceipt) {
    const latest = await readSavedTabs(source);
    const remaining = remainingSavedTabs(latest, result);
    setIndex(latest);
    const excerpts = new Map(selected.map((entry) => [entry.address, picked.get(entry)]));
    select(new Map(remaining.map((entry) => [entry, excerpts.get(entry.address)])));
    setReceipt(undefined);
    setReview(!!remaining.length);
    move(0);
    if (remaining.length < result.remaining.length) report('Some tabs changed or are now open. Check your choices.');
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
      <div
        className="workspace-form gap-3 wrap-anywhere [@media(max-height:600px)]:[&_:is(ol,.source-links)]:max-h-[27dvh]"
        aria-busy={busy}
        onFocus={(event) => {
          // A checkbox can be visible while the distinguishing end of its address is below the fold.
          event.target.closest('label')?.scrollIntoView({ block: 'nearest' });
        }}
        onKeyDown={(event) => {
          if (review || receipt || event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && picked.size) {
            event.preventDefault();
            setReview(true);
          }
        }}
      >
        {error && <p role="alert">{error}</p>}
        {!index || !results ? (
          !error && <p role="status">Checking open tabs…</p>
        ) : receipt ? (
          <>
            <p ref={summary} tabIndex={-1} className="outline-none" role="status">
              {receipt.created.length ? (
                <>
                  Created {receipt.created.length}
                  {receipt.remaining.length > 0 && ' of ' + selected.length} background{' '}
                  {selected.length === 1 ? 'tab' : 'tabs'}. Check each tab for load errors.
                </>
              ) : (
                'No tabs created.'
              )}
            </p>
            {receipt.error && <p role="alert">{receipt.error}</p>}
            <ol className="min-w-0 divide-y" aria-label="Tab results" aria-live="polite">
              {selected.map((entry, i) => (
                <li key={i} className="py-2">
                  <SavedPosition
                    entry={entry}
                    excerpt={picked.get(entry)}
                    status={i < receipt.created.length ? tabLabel(labels[i]) : 'Not opened'}
                  />
                </li>
              ))}
            </ol>
            <FormActions className="justify-end">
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
                  onClick={() => run(() => recover(receipt))}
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
                  <Label className="grid min-h-11 min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-3">
                    <Checkbox checked disabled={busy} onCheckedChange={() => toggle(entry, false)} />
                    <SavedPosition entry={entry} excerpt={picked.get(entry)} />
                  </Label>
                </li>
              ))}
            </ol>
            <OpenNotice items={selected.flatMap((entry) => entry.item ?? [])} />
            <FormActions className="justify-end">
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
              spellCheck={false}
              autoCapitalize="none"
              aria-label="Search saved tabs"
              placeholder="Layout, title, address or note"
              value={query}
              onChange={(event) => {
                search(event.target.value);
                move(0);
              }}
              onKeyDown={(event) => {
                if (
                  event.nativeEvent.isComposing ||
                  event.ctrlKey ||
                  event.metaKey ||
                  !['ArrowDown', 'Enter'].includes(event.key)
                )
                  return;
                event.preventDefault();
                choices.current?.querySelector<HTMLElement>(availableChoice)?.focus();
              }}
            />
            <div className="actions justify-between">
              <small role="status" className="min-w-0">
                {results.total ? start + 1 + '–' + (start + results.page.length) + ' of ' + results.total : '0 matches'}{' '}
                ·{' '}
                {picked.size === layoutLimit ? (
                  'Clear one of ' + layoutLimit + ' choices to add more.'
                ) : (
                  <bdi>{source.name}</bdi>
                )}
              </small>
              {results.total > layoutLimit && (
                <div className="actions">
                  <Button
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    focusableWhenDisabled
                    disabled={!start}
                    onClick={() => move(start - layoutLimit)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    focusableWhenDisabled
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
              <div
                className="source-links min-w-0 divide-y px-1"
                key={start + query}
                ref={choices}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  const options = [...event.currentTarget.querySelectorAll<HTMLElement>(availableChoice)];
                  const at = options.indexOf(document.activeElement as HTMLElement);
                  if (at === -1) return;
                  event.preventDefault();
                  if (event.key === 'ArrowUp' && !at) input.current?.focus();
                  else options[at + (event.key === 'ArrowUp' ? -1 : 1)]?.focus();
                }}
              >
                {results.page.map(({ entry, excerpt }, i) => {
                  const same = selected.find((row) => row.address === entry.address);
                  const checked = same === entry;
                  const disabled =
                    !entry.item || !!entry.open.length || (!checked && (!!same || picked.size === layoutLimit));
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
                        onCheckedChange={(value) => toggle(entry, value, excerpt)}
                      />
                      <SavedPosition entry={entry} excerpt={excerpt} status={status} />
                    </Label>
                  );
                })}
              </div>
            )}
            <FormActions className="justify-end">
              <Button
                className="ui-control"
                variant="ghost"
                disabled={!picked.size}
                onClick={() => {
                  select(new Map());
                  input.current?.focus();
                }}
              >
                Clear selection
              </Button>
              <Button
                className="ui-control"
                disabled={!picked.size}
                onClick={() => setReview(true)}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                title="Review selection (Ctrl or Command + Enter)"
              >
                Review ({picked.size})
              </Button>
            </FormActions>
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}

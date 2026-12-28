import { useEffect, useRef, useState } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Check } from '../controls';
import { SelectionChanged, type KeptHighlights, type SelectionEntry } from './kept-highlights';
import type { PickedHighlight } from './reading-note';
import { useCapture } from './services';

function intactKeys(entries: SelectionEntry[]) {
  return new Set(entries.flatMap((entry) => (entry.status === 'intact' ? [entry.pick.key] : [])));
}

function sameEntry(a: SelectionEntry, b: SelectionEntry) {
  return (
    a.status === b.status &&
    a.pick?.key === b.pick?.key &&
    a.pick?.exact === b.pick?.exact &&
    (!a.pick || !b.pick || a.note === b.note)
  );
}

export function RecoverSelection({
  row,
  initial,
  count,
  open,
  cancel,
}: {
  row: KeptHighlights;
  initial: SelectionEntry[];
  count: number;
  open: (picks: PickedHighlight[]) => void;
  cancel: (message?: string) => void;
}) {
  const { reopenSelection } = useCapture();
  const [entries, show] = useState(initial);
  const [keys, choose] = useState(() => intactKeys(initial));
  const [all, showAll] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);
  const changed = entries.filter((e) => e.status === 'changed').length;
  const missing = entries.filter((e) => !e.pick).length;
  const issues = changed + missing;
  const empty = missing === entries.length;
  const sources = [...new Set(row.refs.map((ref) => ref.id))];

  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    if (!error) return;
    problem.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [error]);

  async function recover() {
    wait(true);
    fail('');
    try {
      const latest = await reopenSelection(row);
      if (!heading.current) return;
      const updated = latest.flatMap((entry, i) => (sameEntry(entry, entries[i]!) ? [] : [i + 1]));
      if (updated.length) {
        // Carry choices only for the same occurrences on unchanged copies.
        show(latest);
        choose(
          new Set(
            latest.flatMap((e, i) => (e.pick && keys.has(e.pick.key) && sameEntry(e, entries[i]!) ? [e.pick.key] : [])),
          ),
        );
        showAll(false);
        fail(
          updated.length === entries.length
            ? 'All copies changed during review. Check the highlights again.'
            : 'Another edit affected ' +
                (updated.length === 1 ? 'position ' : 'positions ') +
                updated.join(', ') +
                '. Check again.',
        );
        return;
      }
      const picks = latest.flatMap((e) => (e.pick && keys.has(e.pick.key) ? [e.pick] : []));
      if (!picks.length || picks.length !== keys.size) throw Error('Check the selection again.');
      open(picks);
    } catch (e) {
      if (!heading.current) return;
      if (e instanceof SelectionChanged) return cancel(e.message);
      fail(e instanceof Error ? e.message : 'Could not check the saved copies. Try again.');
    } finally {
      wait(false);
    }
  }

  return (
    <section
      className="stack clip-review"
      onKeyDown={(event) => {
        if (!busy && event.key === 'Escape') cancel();
      }}
    >
      <div className="row justify-between clip-status">
        <Button className="ui-control-sm" size="sm" variant="ghost" disabled={busy} onClick={() => cancel()}>
          Cancel
        </Button>
        {!empty && (
          <Button className="ui-control-sm" size="sm" disabled={busy || !keys.size} onClick={() => void recover()}>
            {count ? 'Replace with ' : 'Recover '}
            {keys.size}
            {count ? '' : keys.size === 1 ? ' highlight' : ' highlights'}
          </Button>
        )}
      </div>
      <div>
        <h1 tabIndex={-1} ref={heading}>
          Recover highlights
        </h1>
        <p dir="auto">{row.name}</p>
      </div>
      {error && (
        <p ref={problem} tabIndex={-1} className="scroll-mt-24" role="alert">
          {error}
        </p>
      )}
      <div>
        <strong>
          {entries.length - issues} unchanged · {changed} to review · {missing} unavailable
        </strong>
        {empty ? (
          <p>No highlights remain at their saved positions. Cancel to return to Saved selections.</p>
        ) : (
          <p>
            {changed > 0 && 'Check the highlights you want from edited copies. '}
            Only checked highlights open in Reading note. Sharing choices reset. Save under a new name to keep this
            selection.
          </p>
        )}
      </div>
      {!empty && !!count && (
        <p className="notice">
          This will replace your {count} current {count === 1 ? 'pick' : 'picks'}. Saved selections stay unchanged.
        </p>
      )}
      {issues !== entries.length && (
        <div className="row">
          <Button
            className="ui-control-sm"
            size="sm"
            variant="ghost"
            aria-pressed={!all}
            onClick={() => showAll(false)}
          >
            Changes ({issues})
          </Button>
          <Button className="ui-control-sm" size="sm" variant="ghost" aria-pressed={all} onClick={() => showAll(true)}>
            All ({entries.length})
          </Button>
        </div>
      )}
      <ol className="clip-order">
        {entries.map((entry, i) => {
          if (!all && entry.status === 'intact') return null;
          const { pick } = entry;
          return (
            <li key={pick?.key ?? i} value={i + 1}>
              <div className="row">
                <strong>#{i + 1}</strong>
                <span>Source {sources.indexOf(row.refs[i]!.id) + 1}</span>
                <span>
                  {entry.status === 'missing'
                    ? 'Copy missing'
                    : entry.status === 'removed'
                      ? 'Highlight removed'
                      : entry.status === 'changed'
                        ? 'Edited copy'
                        : 'Unchanged'}
                </span>
              </div>
              {pick ? (
                <>
                  <strong dir="auto">{pick.title}</strong>
                  <small>
                    {pick.host} · {pick.label}
                  </small>
                  <blockquote className="clip-passage whitespace-pre-wrap" dir="auto">
                    {pick.exact}
                  </blockquote>
                  {entry.status === 'changed' && entry.note && (
                    <NativeDisclosure
                      className="[&>summary]:scroll-mt-24"
                      label={
                        <>
                          Current private note<span className="sr-only"> for highlight {i + 1}</span>
                        </>
                      }
                    >
                      <p dir="auto" className="whitespace-pre-wrap">
                        {entry.note}
                      </p>
                    </NativeDisclosure>
                  )}
                  <Check
                    checked={keys.has(pick.key)}
                    disabled={busy}
                    set={(on) => {
                      const next = new Set(keys);
                      if (on) next.add(pick.key);
                      else next.delete(pick.key);
                      choose(next);
                    }}
                  >
                    Keep highlight {i + 1}
                  </Check>
                </>
              ) : (
                entry.status === 'removed' && (
                  <small dir="auto">
                    {entry.title} · {entry.label}
                  </small>
                )
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

import { useState } from 'react';
import { CheckIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { readCopyDetailCurrent } from '../copies-actions';
import { copiesAddress, sameCopiesAddress } from '../copies-query';
import type { CopiesOrigin } from '../copies-page';
import type { CopyItem } from '../copies-read';
import { InventoryLoan, useInventoryLoans } from '../copy-inventory-loans';
import { LibraryTitle } from '../title';

export type Mark = 'here' | 'away' | 'skip';

function Changed({ origin, id, peers }: { origin: CopiesOrigin; id: string; peers: string[] }) {
  const [location, setLocation] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function check() {
    if (!origin.viewer || !origin.isCurrent('copy.get') || busy) return;
    setBusy(true);
    setLocation(undefined);
    // The walk can include other Subjects than the one selected on the originating Copies page.
    const address = copiesAddress({}, getLocale());
    const current = await readCopyDetailCurrent({ data: { id } }).catch(() => null);
    if (!origin.isCurrent('copy.get')) return;
    const copy =
      current?.sessionSubject === origin.viewer &&
      current.id === id &&
      sameCopiesAddress(current.requested, address) &&
      current.result.ok &&
      current.result.copy.id === id
        ? current.result.copy
        : null;
    setLocation(copy ? (copy.location ?? m.library_walk_unassigned()) : m.library_subject_unavailable());
    setBusy(false);
  }
  return (
    <li className="flex flex-wrap items-center gap-x-3 text-sm">
      <ResourceIdentifier value={id} peers={peers} label={m.library_loans_copy_id()} />
      {origin.isCurrent('copy.get') && (
        <Button className="ui-control-sm px-0" variant="link" disabled={busy} onClick={check}>
          {m.library_walk_locate()}
        </Button>
      )}
      {location !== undefined && (
        <bdi className="whitespace-pre-wrap" role="status">
          {location === '' ? '“”' : location}
        </bdi>
      )}
    </li>
  );
}

type Props = {
  origin: CopiesOrigin;
  copies: CopyItem[];
  marks: Map<string, Mark>;
  changed: string[];
  restarted: boolean;
  next: string | null;
  review: boolean;
  toggle(id: string, mark: Mark): void;
  reviewPage(): void;
  advance(): void;
  reset(): void;
};
export function Checklist({
  origin,
  copies,
  marks,
  changed,
  restarted,
  next,
  review,
  toggle,
  reviewPage,
  advance,
  reset,
}: Props) {
  const loans = useInventoryLoans(origin, copies);
  const labels = {
    here: m.library_walk_here(),
    away: m.library_walk_away(),
    skip: m.library_walk_skip(),
    pending: m.library_walk_pending(),
    loan: m.library_loans_lent(),
    unknown: m.library_walk_unknown(),
    conflict: m.library_walk_conflict(),
  };
  const counts = { here: 0, away: 0, skip: 0, pending: 0, loan: 0, unknown: 0, conflict: 0 };
  const ids = copies.map((copy) => copy.id);
  const rows = copies.map((copy) => {
    const mark = marks.get(copy.id);
    const loan = loans.forCopy(copy.id);
    const state =
      loan === undefined
        ? 'unknown'
        : loan
          ? mark === 'here' || loan.direction === 'borrowed'
            ? 'conflict'
            : 'loan'
          : (mark ?? 'pending');
    counts[state]++;
    return { copy, mark, loan, state };
  });
  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      {!!copies.length && (
        <Button className="ui-control" onClick={reviewPage}>
          {review ? m.library_walk_resume() : m.library_walk_review()}
        </Button>
      )}
      {(review || !copies.length) && (
        <>
          {next && (
            <Button className="ui-control" variant="outline" onClick={advance}>
              {m.library_next_page()}
            </Button>
          )}
          <Button className="ui-control" variant="link" onClick={reset}>
            {m.library_walk_end()}
          </Button>
        </>
      )}
    </div>
  );
  return (
    <>
      {restarted && <p role="alert">{m.library_copies_address_cursor_restarted()}</p>}
      {!!changed.length && (
        <div className="border-s-2 ps-3">
          <p className="text-sm" role="status">
            {m.library_walk_changed()}
          </p>
          <ul>
            {changed.map((id) => (
              <Changed key={id} origin={origin} id={id} peers={changed} />
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-2">
        {copies.length ? (
          <div role="status" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums">
            <strong>
              {m.library_walk_page()} · {copies.length}
            </strong>
            {(Object.keys(counts) as (keyof typeof counts)[]).map(
              (key) =>
                counts[key] > 0 && (
                  <span key={key}>
                    {labels[key]} <b>{counts[key]}</b>
                  </span>
                ),
            )}
          </div>
        ) : (
          <p>{m.library_copy_page_empty()}</p>
        )}
        {next && <p className="text-sm text-muted-foreground">{m.library_walk_more()}</p>}
        {review && <p className="text-sm">{m.library_walk_discard()}</p>}
        {loans.notice}
        {controls}
      </div>
      <ul className="divide-y border-y">
        {rows.map(({ copy, mark, loan, state }) => (
          <li key={copy.id} className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center sm:gap-5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-3">
                <h3 className="font-semibold">
                  {copy.subject?.label ? (
                    <LibraryTitle label={copy.subject.label} locale={getLocale()} />
                  ) : (
                    m.library_subject_unavailable()
                  )}
                </h3>
                <ResourceIdentifier value={copy.id} peers={ids} label={m.library_loans_copy_id()} />
              </div>
              {copy.note && <p className="whitespace-pre-wrap text-sm">{copy.note}</p>}
              <InventoryLoan loan={loan} />
            </div>
            <div className="space-y-1 text-sm sm:text-end">
              {review && state === 'loan' && mark && <p className="font-medium">{labels[mark]}</p>}
              {((review && state !== 'loan') || state === 'unknown' || state === 'conflict') && (
                <p className="font-medium">
                  {labels[state]}
                  {review && mark && mark !== state && <> · {labels[mark]}</>}
                </p>
              )}
              {!review && (
                <div
                  role="group"
                  aria-label={m.library_loans_copy_id() + ' ' + copy.id}
                  className="flex flex-wrap gap-2 sm:justify-end"
                >
                  {(['here', 'away', 'skip'] as const).map((action) => (
                    <Button
                      key={action}
                      className="ui-control"
                      variant={action === mark ? 'default' : 'outline'}
                      aria-pressed={action === mark}
                      onClick={() => toggle(copy.id, action)}
                    >
                      {action === mark && <CheckIcon aria-hidden="true" />}
                      {labels[action]}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {copies.length > 3 && controls}
    </>
  );
}

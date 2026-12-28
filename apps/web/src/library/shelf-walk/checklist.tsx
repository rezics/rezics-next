import { memo, useId, useMemo, useState } from 'react';
import { CheckIcon } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { readCopyDetailCurrent } from '../copies-actions';
import { copiesAddress, sameCopiesAddress } from '../copies-query';
import type { CopiesOrigin } from '../copies-page';
import type { CopyLoanSummary } from '../loans-actions';
import type { CopyItem } from '../copies-read';
import { InventoryLoan, useInventoryLoans } from '../copy-inventory-loans';
import { LibraryTitle } from '../title';

import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { SaveObservations } from './files';
import { comparisonText } from './comparison-text';
import { compareCopy, type Suggestions } from './observation-file';
import { MOVE_LIMIT, type Picked } from './move';
import { outcome, WALK_PAGES, withEntries, type Mark, type Outcome, type Position, type Sheet } from './walk';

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

function outcomeLabels() {
  return {
    here: m.library_walk_here(),
    away: m.library_walk_away(),
    skip: m.library_walk_skip(),
    pending: m.library_walk_pending(),
    loan: m.library_loans_lent(),
    unknown: m.library_walk_unknown(),
    conflict: m.library_walk_conflict(),
  };
}

export function Tally({ sheet }: { sheet: Sheet }) {
  const labels = outcomeLabels();
  const counts = { here: 0, away: 0, skip: 0, pending: 0, loan: 0, unknown: 0, conflict: 0 };
  let total = 0;
  for (const page of sheet.pages.slice(0, sheet.through + 1)) {
    for (const entry of page.entries.values()) {
      counts[entry.outcome]++;
      total++;
    }
  }
  return (
    <div role="status" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums">
      <strong>
        {m.library_walk_count()} · {total}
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
  );
}

type Props = {
  location: string;
  suggestions: Suggestions | undefined;
  compare(current: Sheet): void;
  forget(): void;
  origin: CopiesOrigin;
  picks: Picked[];
  pick: ((copy: Picked) => void) | null;
  clear(): void;
  prepare(current: Sheet): void;
  sheet: Sheet;
  review: boolean;
  toggle(id: string, mark: Mark): void;
  move(current: Sheet, position: Position, review: boolean): void;
  reset(): void;
};

export function Checklist({
  location,
  suggestions,
  compare,
  forget,
  origin,
  sheet,
  review,
  toggle,
  move,
  reset,
  picks,
  pick,
  clear,
  prepare,
}: Props) {
  const { copies, next, changed, restarted, pages, index, cursor } = sheet;
  const loans = useInventoryLoans(origin, copies);
  const ids = useMemo(() => copies.map((copy) => copy.id), [copies]);
  const matches = useMemo(
    () =>
      copies.map((copy) =>
        suggestions && suggestions.location === location && copy.location === location && copy.subject
          ? compareCopy(suggestions, copy.id, copy.revision, copy.subject.id)
          : undefined,
      ),
    [copies, suggestions, location],
  );
  const entries = new Map(pages[index]!.entries);
  const rows = copies.map((copy, index) => {
    const entry = entries.get(copy.id)!;
    const loan = loans.forCopy(copy.id);
    const state = outcome(entry.mark, loan);
    entries.set(copy.id, { ...entry, outcome: state });
    const match = matches[index];
    const suggestion = !review && !entry.mark && loan === null ? match?.mark : undefined;
    return { copy, loan, suggestion, revised: !!match?.changed && !entry.mark, mark: entry.mark, state };
  });
  const current = withEntries(sheet, entries);
  const canMove = review || !copies.length;
  const limit = index + 1 === WALK_PAGES;
  const repeated = !!next && pages.slice(0, index + 1).some((page) => page.cursor === next);
  const changes = (
    <ul>
      {changed.map((id) => (
        <Changed key={id} origin={origin} id={id} peers={changed} />
      ))}
    </ul>
  );
  const controls = (footer = false) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {!!copies.length && (
        <Button className="ui-control" onClick={() => move(current, { index, cursor }, !review)}>
          {review ? m.library_walk_resume() : m.library_walk_review()}
        </Button>
      )}
      {canMove && (
        <>
          {pick && !!picks.length && (
            <>
              <Button className="ui-control" variant="outline" onClick={() => prepare(current)}>
                {m.library_move_title()} · {picks.length}/{MOVE_LIMIT}
              </Button>
              <Button className="ui-control px-0" variant="link" onClick={clear}>
                {m.library_move_clear()}
              </Button>
            </>
          )}
          <VisitedPageNavigation
            footer={footer}
            section={m.library_walk_check()}
            current={index === 0 ? undefined : cursor}
            trail={{
              page: index + 1,
              prior: pages.slice(0, index).map((part, i) => (i === 0 ? undefined : part.cursor)),
            }}
            offered={limit || repeated ? null : next}
            onSelect={(target, movement) => {
              const to =
                movement === 'next'
                  ? index + 1
                  : target === undefined
                    ? 0
                    : pages.findIndex((part) => part.cursor === target);
              if (to >= 0)
                move(current, { index: to, cursor: movement === 'next' ? target : pages[to]!.cursor }, false);
            }}
          />
          {limit && next && !repeated && (
            <Button
              className="ui-control"
              variant="outline"
              onClick={() => move(current, { index: index + 1, cursor: next }, false)}
            >
              {m.library_walk_new_count()}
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
          {changed.length > 3 ? (
            <NativeDisclosure label={m.library_loans_copy_id() + ' · ' + changed.length}>{changes}</NativeDisclosure>
          ) : (
            changes
          )}
        </div>
      )}
      <div className="space-y-2">
        <Tally sheet={current} />
        <p className="text-sm text-muted-foreground">
          {m.library_window_number({ page: index + 1 })} ·{' '}
          {copies.length ? m.library_walk_page() + ' ' + copies.length : m.library_copy_page_empty()}{' '}
          {next && (
            <>
              {copies.length > 0 && '· '}
              {m.library_walk_more()}
            </>
          )}
        </p>
        {next && sheet.through < pages.length - 1 && (
          <p role="status" className="text-sm">
            {m.library_walk_recheck()}
          </p>
        )}
        {repeated && <p role="alert">{m.library_walk_stalled()}</p>}
        {limit && next && !repeated && <p className="text-sm">{m.library_walk_limit({ pages: WALK_PAGES })}</p>}
        {review && <p className="text-sm">{m.library_walk_discard()}</p>}
        {(review || !copies.length) && <SaveObservations origin={origin} sheet={current} location={location} />}
        {suggestions && (
          <div className="flex flex-wrap items-center gap-x-4 text-sm">
            <span>{m.library_walk_file_active()}</span>
            {canMove && suggestions.items.size > 0 && (
              <Button variant="outline" className="ui-control" onClick={() => compare(current)}>
                {comparisonText().compare}
              </Button>
            )}
            <Button variant="link" className="ui-control px-0" onClick={forget}>
              {m.library_walk_file_stop()}
            </Button>
          </div>
        )}
        {loans.notice}
        {controls()}
      </div>
      <ul className="divide-y border-y">
        {rows.map((row) => (
          <ChecklistRow
            key={row.copy.id}
            {...row}
            ids={ids}
            toggle={toggle}
            review={review}
            pick={pick}
            selected={picks.some((c) => c.id === row.copy.id)}
            full={picks.length >= MOVE_LIMIT}
          />
        ))}
      </ul>
      {copies.length > 3 && controls(true)}
    </>
  );
}

// Marking one copy in a full window need not render the other 99 sets of controls.
const ChecklistRow = memo(function ChecklistRow({
  copy,
  suggestion,
  revised,
  mark,
  loan,
  state,
  ids,
  review,
  toggle,
  pick,
  selected,
  full,
}: {
  copy: CopyItem;
  suggestion: Mark | undefined;
  revised: boolean;
  mark: Mark | undefined;
  loan: CopyLoanSummary | null | undefined;
  state: Outcome;
  ids: string[];
  review: boolean;
  toggle: Props['toggle'];
  pick: Props['pick'];
  selected: boolean;
  full: boolean;
}) {
  const labels = outcomeLabels();
  const description = useId();
  return (
    <li className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center sm:gap-5">
      <div id={description} className="min-w-0 space-y-1">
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
        {revised && <p className="text-sm font-medium">{comparisonText().changed}</p>}
        {suggestion && (
          <p className="text-sm font-medium">
            {m.library_walk_file_prior()} · {labels[suggestion]}
          </p>
        )}
      </div>
      <div className="space-y-1 text-sm sm:text-end">
        {review && state === 'loan' && mark && <p className="font-medium">{labels[mark]}</p>}
        {((review && state !== 'loan') || state === 'unknown' || state === 'conflict') && (
          <p className="font-medium">
            {labels[state]}
            {review && mark && mark !== state && <> · {labels[mark]}</>}
          </p>
        )}
        {review && pick && (selected || (state === 'here' && copy.subject)) && (
          <Button
            className="ui-control"
            aria-describedby={description}
            aria-pressed={selected}
            variant={selected ? 'default' : 'outline'}
            disabled={full && !selected}
            onClick={() => pick(copy)}
          >
            {selected && <CheckIcon aria-hidden="true" />}
            {m.library_move_pick()}
          </Button>
        )}
        {!review && (
          <div
            role="group"
            aria-describedby={description}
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
  );
});

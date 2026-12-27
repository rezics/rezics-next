import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { m } from '../../../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../../../search/catalogue-page-navigation';
import type { Ticket } from './diary-file';
import type { Decision, Decisions } from './progress-file';

const pageSize = 8;
export type Group = 'all' | 'remaining' | 'draft' | 'inspect' | 'done' | 'skipped' | 'blocked';
export type View = { page: number; filter: string; group: Group };
export const initialView: View = { page: 1, filter: '', group: 'all' };

function groupOf(row: Ticket, decision?: Decision): Exclude<Group, 'all'> {
  if (decision?.kind === 'inspect' || decision?.kind === 'changed') return 'inspect';
  if (decision?.kind === 'verified' || decision?.kind === 'observed') return 'done';
  if (!row.entry || row.duplicate || row.conflict) return 'blocked';
  if (decision?.kind === 'skip') return 'skipped';
  return decision ? 'draft' : 'remaining';
}

export function queueWindow(rows: Ticket[], decisions: Decisions, view: View) {
  const counts = { all: 0, remaining: 0, draft: 0, inspect: 0, done: 0, skipped: 0, blocked: 0 };
  const search = view.filter.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (search && ![row.name, row.year, row.watched, '#' + row.number].join(' ').toLowerCase().includes(search))
      return false;
    const group = groupOf(row, decisions.get(row.number));
    counts[group]++;
    counts.all++;
    return view.group === 'all' || view.group === group;
  });
  const pages = Math.ceil(filtered.length / pageSize);
  const page = Math.max(1, Math.min(view.page, pages));
  const start = (page - 1) * pageSize;
  return { counts, filtered, page, pages, pageRows: filtered.slice(start, start + pageSize) };
}

export function nextReview(list: Ticket[], decisions: Decisions, current: Ticket, preferDraft: boolean) {
  // Never advance to a previous write, a blocked row or a deliberate skip.
  for (const group of preferDraft ? ['draft', 'remaining'] : ['remaining']) {
    const eligible = (row: Ticket) => row !== current && groupOf(row, decisions.get(row.number)) === group;
    const index = list.findIndex((row) => row.number > current.number && eligible(row));
    const next = index < 0 ? list.findIndex(eligible) : index;
    if (next >= 0) return { ticket: list[next]!, page: Math.floor(next / pageSize) + 1 };
  }
}

export function Source({ row, detail = false }: { row: Ticket; detail?: boolean }) {
  return (
    <div className="min-w-0 text-start">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-muted-foreground">#{row.number}</span>
        <bdi className="font-semibold">{row.name}</bdi>
        {row.year}
      </div>
      <div className="text-muted-foreground">
        {detail && <>{m.library_diary_film_date()} · </>}
        <bdi>{row.watched || m.library_diary_reported_not_reported()}</bdi>
        {row.rewatch && <> · {m.library_diary_transfer_rewatch()}</>}
        {!row.entry ? (
          <> · {m.library_diary_transfer_no_link()}</>
        ) : row.conflict ? (
          <> · {m.library_film_queue_conflict()}</>
        ) : row.duplicate ? (
          <> · {m.library_diary_transfer_duplicate({ row: row.duplicate })}</>
        ) : row.similar ? (
          <> · {m.library_diary_transfer_similar({ row: row.similar })}</>
        ) : null}
      </div>
    </div>
  );
}

function action(decision?: Decision) {
  switch (decision?.kind) {
    case 'skip':
      return m.library_goodreads_skipped();
    case 'verified':
      return m.library_diary_transfer_verified();
    case 'observed':
      return m.library_film_queue_matches();
    case 'changed':
    case 'inspect':
      return m.library_film_queue_check();
    case 'draft':
    case 'suggestion':
      return m.library_diary_transfer_review();
    default:
      return m.library_diary_transfer_match();
  }
}

export function Queue({
  queue,
  view,
  move,
  decisions,
  changed,
  choose,
  busy,
}: {
  queue: ReturnType<typeof queueWindow>;
  view: View;
  move: (view: View) => void;
  decisions: Decisions;
  changed: Set<number> | undefined;
  choose: (ticket: Ticket) => void;
  busy: boolean;
}) {
  const { counts, page, pages, pageRows } = queue;
  const labels = {
    all: m.library_state_all(),
    remaining: m.library_film_queue_remaining(),
    draft: m.library_film_queue_drafts(),
    inspect: m.library_film_queue_inspect(),
    done: m.library_film_queue_done(),
    skipped: m.library_scan_skipped(),
    blocked: m.library_film_queue_blocked(),
  };
  const items = (Object.keys(labels) as Group[]).map((value) => ({
    value,
    label: labels[value] + ' · ' + counts[value],
  }));
  return (
    <>
      <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_auto]">
        <Input
          type="search"
          maxLength={512}
          className="ui-control"
          placeholder={m.library_diary_transfer_filter()}
          aria-label={m.library_diary_transfer_filter()}
          value={view.filter}
          disabled={busy}
          onChange={(event) => move({ ...view, filter: event.target.value, page: 1 })}
        />
        <ChoiceField<Group>
          aria-label={m.library_goodreads_decisions()}
          value={view.group}
          items={items}
          disabled={busy}
          className="ui-control"
          onValueChange={(group) => move({ ...view, group, page: 1 })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status" className="flex flex-wrap gap-x-4 tabular-nums">
          {(['remaining', 'draft', 'inspect', 'done'] as const).map((group) => (
            <span key={group}>
              <span className="text-muted-foreground">{labels[group]}</span> {counts[group]}
            </span>
          ))}
        </div>
        <CataloguePageNavigation
          className="mx-0 w-auto"
          page={page}
          pages={pages}
          onPageChange={(next) => move({ ...view, page: next })}
          disabled={busy}
          labels={{
            navigation: m.library_goodreads_decisions(),
            previous: m.library_import_previous_page(),
            next: m.library_next_page(),
            page: (number) => m.library_import_numbered_page({ number }),
          }}
        />
      </div>
      {!pageRows.length && <p>{m.library_diary_transfer_empty()}</p>}
      <ol className="divide-y border-t">
        {pageRows.map((row) => {
          const decision = decisions.get(row.number);
          return (
            <li
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
              key={row.number}
              data-ticket={row.number}
            >
              <div className="min-w-0 flex-1 basis-48">
                <Source row={row} />
                {changed?.has(row.number) && <p className="font-medium">{m.library_film_queue_changed()}</p>}
                {decision?.kind === 'draft' && (
                  <p>
                    <bdi>{decision.selection.movie.title}</bdi> ·{' '}
                    <bdi>{decision.selection.version?.title || m.library_diary_film_none()}</bdi> ·{' '}
                    {decision.selection.date || m.library_diary_reported_not_reported()}
                  </p>
                )}
              </div>
              {groupOf(row, decision) !== 'blocked' && (
                <Button className="ui-control" variant="outline" disabled={busy} onClick={() => choose(row)}>
                  {action(decision)}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

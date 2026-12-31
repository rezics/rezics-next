import { identityPeers } from '@rezics/ui/identifier-text';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useMemo, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { CataloguePageNavigation } from '../../../search/catalogue-page-navigation';
import type { Presentation } from './reading';
import { evidenceLimit, type Evidence, type Reading } from './research';

type Peers = Presentation['peers'];

export function Entries({ reading, peers }: { reading: Reading; peers: Peers }) {
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-2 border-b pb-3 text-sm sm:grid-cols-2">
      {(['A', 'B'] as const).map((side) => {
        const { title, revision, subjectId } = reading[side];
        return (
          <div key={side} className="flex min-w-0 items-baseline gap-2">
            <span className="font-semibold">{side}</span>
            <div className="min-w-0">
              <bdi className="font-medium">{title}</bdi>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {m.changes_revision({ revision })}
                <ResourceIdentifier
                  label={m.draft_preview_subject_id()}
                  value={subjectId}
                  peers={peers.get(subjectId)}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Value({ row }: { row: Evidence }) {
  const { side, fact } = row;
  return (
    <span className="flex min-w-0 items-baseline gap-x-2">
      <span className="font-semibold">{side}</span>
      <span className="min-w-0">
        <bdi lang={fact.label.lang} className="text-muted-foreground">
          {fact.label.text}
        </bdi>
        {' · '}
        <bdi lang={fact.value.lang} className="font-medium">
          {fact.value.text}
        </bdi>
        {fact.value.language && <bdi> · {fact.value.language}</bdi>}
        {!!fact.notes.length && (
          <span className="block text-muted-foreground">
            {fact.notes.map((note, index) => (
              <bdi key={index}>
                {index ? ' · ' : ''}
                {note}
              </bdi>
            ))}
          </span>
        )}
      </span>
    </span>
  );
}

function Distinction({ row, peers }: { row: Evidence; peers: Peers }) {
  const id = row.fact.value.target;
  return id && peers.has(id) ? (
    <ResourceIdentifier label={m.draft_preview_subject_id()} value={id} peers={peers.get(id)} />
  ) : null;
}

export function Sources({ rows, peers }: { rows: Evidence[]; peers: Peers }) {
  return (
    <ul className="text-sm">
      {rows.map((row) => (
        <li className="flex min-w-0 flex-wrap items-center gap-x-2" key={row.fact.statement}>
          <a
            className="ui-touch-target inline-flex min-w-0 items-center text-destination underline-offset-4 hover:underline focus-visible:underline"
            href={row.href}
            target="_blank"
            rel="noreferrer"
          >
            <Value row={row} />
            <span className="sr-only"> · {m.catalogue_context_new_tab()}</span>
          </a>
          <Distinction row={row} peers={peers} />
          <span className="text-xs text-muted-foreground">
            {m.changes_revision({ revision: row.fact.assertion!.revision })}
          </span>
          <ResourceIdentifier label={m.catalogue_statement_id()} value={row.fact.statement} />
        </li>
      ))}
    </ul>
  );
}

const pageSize = 8;
export type EvidenceFilter = { query: string; page: number };

export function ChooseEvidence({
  rows,
  peers,
  filter: { query, page },
  filterBy,
  selected,
  choose,
  next,
}: {
  rows: Evidence[];
  peers: Peers;
  filter: EvidenceFilter;
  filterBy: (filter: EvidenceFilter) => void;
  selected: number[];
  choose: (indices: number[]) => void;
  next: () => void;
}) {
  const first = useRef<HTMLUListElement>(null);
  // The same value and target can occur more than once on one side, even across pages.
  const repeated = useMemo(
    () =>
      identityPeers(
        rows,
        ({ fact }) => fact.statement,
        ({ side, fact }) => [
          side,
          fact.label.text,
          fact.value.text,
          fact.value.target,
          fact.value.language,
          ...fact.notes,
        ],
      ),
    [rows],
  );
  const indices = useMemo(() => {
    const terms = query.toLowerCase().trim().split(/\s+/u);
    return rows.flatMap(({ fact }, index) => {
      if (!terms[0]) return [index];
      const text = [fact.label.text, fact.property, fact.value.text, fact.value.target, ...fact.notes, fact.statement]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => text.includes(term)) ? [index] : [];
    });
  }, [query, rows]);
  const offset = (page - 1) * pageSize;
  return (
    <>
      <p className="text-sm text-muted-foreground">{m.ai_handoff_comparison_disclosure()}</p>
      {rows.length > pageSize && (
        <Input
          type="search"
          value={query}
          onChange={(event) => filterBy({ query: event.currentTarget.value, page: 1 })}
          autoComplete="off"
          maxLength={160}
          placeholder={m.ai_handoff_comparison_filter()}
          aria-label={m.ai_handoff_comparison_filter()}
        />
      )}
      {!indices.length && <p role="status">{m.ai_handoff_comparison_no_matches()}</p>}
      <ul ref={first} className="divide-y text-sm">
        {indices.slice(offset, offset + pageSize).map((index) => {
          const row = rows[index]!;
          const checked = selected.includes(index);
          const disabled = !row.fact.assertion || (!checked && selected.length >= evidenceLimit);
          return (
            <li key={index} className="flex min-w-0 flex-wrap items-center gap-x-2">
              <label className="ui-touch-target flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-2.5 has-disabled:cursor-default">
                <Checkbox
                  checked={checked}
                  disabled={disabled}
                  className="mt-0.5"
                  onCheckedChange={(on) =>
                    choose(on ? [...selected, index].sort((a, b) => a - b) : selected.filter((item) => item !== index))
                  }
                />
                <span className="min-w-0">
                  <Value row={row} />
                  {!row.fact.assertion && (
                    <span className="text-muted-foreground">{m.ai_handoff_comparison_missing()}</span>
                  )}
                </span>
              </label>
              <Distinction row={row} peers={peers} />
              {repeated.has(row.fact.statement) && (
                <ResourceIdentifier
                  label={m.catalogue_statement_id()}
                  value={row.fact.statement}
                  peers={repeated.get(row.fact.statement)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(indices.length / pageSize)}
        onPageChange={(target) => {
          filterBy({ query, page: target });
          first.current?.scrollIntoView({ block: 'nearest' });
        }}
        labels={{
          navigation: m.ai_handoff_comparison_choose(),
          previous: m.av_previous_page(),
          next: m.av_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-background py-3">
        <span className="text-sm tabular-nums" role="status">
          {m.ai_handoff_comparison_count({ count: selected.length, limit: evidenceLimit })}
        </span>
        <Button type="button" className="ui-control" disabled={!selected.length} onClick={next}>
          {m.ai_handoff_comparison_continue()}
        </Button>
      </div>
    </>
  );
}

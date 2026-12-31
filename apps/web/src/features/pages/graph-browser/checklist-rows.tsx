import { identityPeers, shortenIdentifier } from '@rezics/ui/identifier-text';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useMemo, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../../search/catalogue-page-navigation';
import { edgeLimit, type Choice, type EdgeFact, type Proposal } from './evidence';

export type Check = Proposal['issues'][number] & { keep: boolean };
type Peers = ReadonlyMap<string, readonly string[]>;

export function distinctions(rows: Choice[]) {
  const nodes = new Map<string, string>();
  for (const row of rows) {
    nodes.set(row.from, row.fromLabel);
    nodes.set(row.to, row.toLabel);
  }
  return identityPeers(
    [...nodes],
    ([id]) => id,
    ([, label]) => [label],
  );
}

function Direction({ row, peers }: { row: Choice; peers: Peers }) {
  const name = (id: string, label: string) => (
    <bdi>
      {label}
      {peers.has(id) && (
        <span className="text-xs text-muted-foreground"> · {shortenIdentifier(id, peers.get(id))}</span>
      )}
    </bdi>
  );
  return (
    <span className="block min-w-0 text-sm">
      {name(row.from, row.fromLabel)}
      <span className="text-muted-foreground">
        {' '}
        → <bdi>{row.relation}</bdi> →{' '}
      </span>
      {name(row.to, row.toLabel)}
    </span>
  );
}

const pageSize = 4;

export function ChooseStatements({
  rows,
  peers,
  selected,
  select,
  review,
}: {
  rows: Choice[];
  peers: Peers;
  selected: Choice[];
  select: (choices: Choice[]) => void;
  review: () => void;
}) {
  const [query, search] = useState('');
  const [page, go] = useState(1);
  const list = useRef<HTMLUListElement>(null);
  const filtered = useMemo(() => {
    if (!query.trim()) return rows;
    const terms = query.trim().toLowerCase().split(/\s+/u);
    return rows.filter((row) => {
      const text = [row.from, row.to, row.statement, row.number, row.fromLabel, row.relation, row.property, row.toLabel]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => text.includes(term));
    });
  }, [rows, query]);
  const offset = (page - 1) * pageSize;
  return (
    <>
      {rows.length > pageSize && (
        <Input
          type="search"
          value={query}
          maxLength={160}
          autoComplete="off"
          aria-label={m.ai_handoff_graph_filter()}
          placeholder={m.ai_handoff_graph_filter()}
          onChange={(event) => {
            search(event.currentTarget.value);
            go(1);
          }}
        />
      )}
      {!filtered.length && <p role="status">{m.ai_handoff_graph_no_matches()}</p>}
      <ul className="min-w-0 divide-y" ref={list}>
        {filtered.slice(offset, offset + pageSize).map((row) => {
          const checked = selected.some((item) => item.statement === row.statement);
          return (
            <li key={row.statement}>
              <label className="ui-touch-target flex min-w-0 cursor-pointer items-start gap-3 py-2.5 has-disabled:cursor-default">
                <Checkbox
                  className="mt-1"
                  checked={checked}
                  disabled={!checked && selected.length === edgeLimit}
                  onCheckedChange={(on) =>
                    select(
                      on
                        ? [...selected, row].sort((a, b) => a.number - b.number)
                        : selected.filter((item) => item.statement !== row.statement),
                    )
                  }
                />
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-muted-foreground">
                    {m.graph_explore_statement_number({ number: String(row.number) })} ·{' '}
                    <bdi>{shortenIdentifier(row.statement)}</bdi>
                  </span>
                  <Direction row={row} peers={peers} />
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(filtered.length / pageSize)}
        onPageChange={(next) => {
          go(next);
          list.current?.scrollIntoView({ block: 'start' });
        }}
        labels={{
          navigation: m.ai_handoff_graph_choose(),
          previous: m.av_previous_page(),
          next: m.av_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
      <p className="text-sm text-muted-foreground">{m.ai_handoff_graph_privacy()}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <span role="status" className="text-sm tabular-nums">
          {m.ai_handoff_graph_selected({ count: selected.length, limit: edgeLimit })}
        </span>
        <Button type="button" className="ui-control" disabled={!selected.length} onClick={review}>
          {m.ai_handoff_graph_show()}
        </Button>
      </div>
    </>
  );
}

function Source({
  row,
  fact,
  peers,
  inspect,
}: {
  row: Choice;
  fact: EdgeFact;
  peers: Peers;
  inspect?: (() => void) | undefined;
}) {
  return (
    <li className="min-w-0 space-y-0.5">
      <div className="flex flex-wrap items-center gap-x-2">
        {inspect ? (
          <Button
            type="button"
            variant="link"
            className="ui-touch-target h-auto px-0 text-destination"
            onClick={inspect}
          >
            {m.ai_handoff_graph_inspect({ number: row.number })}
          </Button>
        ) : (
          <span className="font-medium">{m.graph_explore_statement_number({ number: String(row.number) })}</span>
        )}
        <span className="text-xs text-muted-foreground">
          <bdi>{shortenIdentifier(fact.statementId)}</bdi> · {m.changes_revision({ revision: fact.revision })}
        </span>
      </div>
      <Direction row={row} peers={peers} />
      {!inspect && (
        <span className="block text-xs text-muted-foreground">
          {fact.rank === 'normal' ? m.candidate_rank_normal() : m.candidate_rank_preferred()} ·{' '}
          {m.ai_handoff_graph_counts({ qualifiers: fact.qualifiers, citations: fact.citations })}
        </span>
      )}
    </li>
  );
}

type Evidence = { selected: Choice[]; facts: EdgeFact[]; peers: Peers };

export function SelectedStatements({ selected, facts, peers }: Evidence) {
  return (
    <ol className="min-w-0 space-y-3">
      {facts.map((fact, i) => (
        <Source key={fact.statementId} row={selected[i]!} fact={fact} peers={peers} />
      ))}
    </ol>
  );
}

export function Checks({
  selected,
  facts,
  peers,
  checks,
  change,
  inspect,
  kept,
}: Evidence & {
  checks: Check[];
  change: (checks: Check[]) => void;
  inspect: (index: number) => void;
  kept: boolean;
}) {
  const labels = {
    direction: m.ai_handoff_graph_direction(),
    omission: m.ai_handoff_graph_omission(),
    conflict: m.ai_handoff_graph_conflict(),
    unknown: m.ai_handoff_graph_unknown(),
  };
  const edit = (index: number, patch: Partial<Pick<Check, 'text' | 'keep'>>) =>
    change(checks.map((check, i) => (i === index ? { ...check, ...patch } : check)));
  if (!checks.length) return <p role="status">{m.ai_handoff_graph_empty()}</p>;
  return (
    <ol className="min-w-0 divide-y">
      {checks.map(({ category, sources, text, keep }, i) => {
        if (kept && !keep) return null;
        const number = i + 1;
        return (
          <li key={i} className="min-w-0 space-y-1 pb-4 not-first:pt-3">
            {kept ? (
              <>
                <h3 className="font-medium">{labels[category]}</h3>
                <p dir="auto" className="text-base">
                  {text.trim()}
                </p>
              </>
            ) : (
              <>
                <label className="ui-touch-target flex w-fit cursor-pointer items-center gap-2 font-semibold">
                  <Checkbox checked={keep} onCheckedChange={(on) => edit(i, { keep: on })} />
                  {m.ai_handoff_graph_include({ number })} · {labels[category]}
                </label>
                <Textarea
                  dir="auto"
                  value={text}
                  maxLength={480}
                  autoComplete="off"
                  className="min-h-16"
                  aria-label={m.ai_handoff_graph_wording({ number })}
                  onChange={(event) => edit(i, { text: event.currentTarget.value })}
                />
              </>
            )}
            <ul className="space-y-1">
              {sources.map((n) => (
                <Source
                  key={n}
                  row={selected[n - 1]!}
                  peers={peers}
                  fact={facts[n - 1]!}
                  inspect={() => inspect(n - 1)}
                />
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { correctionIssues } from './contract';
import type { PriorityDraft } from './priorities';

const size = 4;

export function PriorityRows<T>({
  rows,
  render,
  disabled,
}: {
  rows: readonly T[];
  render: (row: T, index: number) => ReactNode;
  disabled: boolean;
}) {
  const [page, setPage] = useState(1);
  const list = useRef<HTMLOListElement>(null);
  const start = (page - 1) * size;
  return (
    <>
      <ol
        ref={list}
        tabIndex={-1}
        className="@container/priorities min-w-0 divide-y border-y focus-visible:outline-ring"
      >
        {rows.slice(start, start + size).map((row, i) => (
          <li key={start + i} className="min-w-0 space-y-2 py-2">
            {render(row, start + i)}
          </li>
        ))}
      </ol>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(rows.length / size)}
        disabled={disabled}
        onPageChange={(next) => {
          setPage(next);
          requestAnimationFrame(() => list.current?.focus());
        }}
        labels={{
          navigation: m.library_selection_heading(),
          previous: m.library_import_previous_page(),
          next: m.library_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
    </>
  );
}

export function PriorityFields({
  draft,
  work,
  change,
  disabled,
}: {
  draft: PriorityDraft;
  work: ReactNode;
  change: (draft: PriorityDraft) => void;
  disabled: boolean;
}) {
  const id = useId();
  const issues = correctionIssues(draft);
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="grid min-w-0 items-center gap-x-2 gap-y-1 @min-[19rem]/priorities:grid-cols-[minmax(0,1fr)_10.5rem]"
    >
      <div id={id} className="flex min-w-0 items-baseline gap-2">
        <span className="text-xs text-muted-foreground">{draft.number}</span>
        {work}
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_4rem] items-center gap-x-2">
        <label className="ui-control flex items-center gap-2">
          <Checkbox
            checked={draft.priority === 'set'}
            disabled={disabled}
            onCheckedChange={(yes) => change({ ...draft, priority: yes ? 'set' : 'preserve' })}
          />
          {m.ai_handoff_library_set_priority()}
        </label>
        <Input
          className="w-full"
          aria-label={m.library_rich_entry_priority()}
          aria-invalid={issues.priority}
          autoComplete="off"
          inputMode="numeric"
          value={draft.priorityValue}
          disabled={disabled || draft.priority !== 'set'}
          onChange={(event) => change({ ...draft, priorityValue: event.currentTarget.value })}
        />
        {issues.priority && (
          <p role="alert" className="col-span-full text-destructive">
            {m.ai_handoff_library_priority_error()}
          </p>
        )}
      </div>
      {draft.noteValue || draft.note === 'set' ? (
        <div className="col-span-full grid min-w-0 gap-1">
          <label className="ui-control flex items-center gap-2">
            <Checkbox
              checked={draft.note === 'set'}
              disabled={disabled}
              onCheckedChange={(yes) => change({ ...draft, note: yes ? 'set' : 'preserve' })}
            />
            {m.ai_handoff_library_replace_note()}
          </label>
          {draft.note === 'set' ? (
            <Textarea
              aria-label={m.library_rich_entry_note()}
              aria-invalid={issues.note}
              autoComplete="off"
              spellCheck={false}
              className="max-h-32"
              disabled={disabled}
              value={draft.noteValue}
              onChange={(event) => change({ ...draft, noteValue: event.currentTarget.value })}
            />
          ) : (
            <bdi className="text-muted-foreground">{draft.noteValue}</bdi>
          )}
          {issues.note && (
            <p role="alert" className="text-destructive">
              {m.library_selected_correction_note_error()}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

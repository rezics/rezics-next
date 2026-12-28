import { useLayoutEffect, useRef, useState } from 'react';
import { CheckIcon, CircleAlertIcon, RotateCcwIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import type { CopiesOrigin } from '../copies-page';
import { validCopiesLocation } from '../copies-query';
import { CopyDraftNavigation, type CopyDraftNavigationHandle } from '../copy-draft-navigation';
import { LibraryTitle } from '../title';
import type { Sheet } from './walk';
import { stillSeen, inspect, loanCheck, MOVE_LIMIT, send, type Command, type Picked, type Row } from './move';

export function MoveReview({
  origin,
  source,
  picks,
  close,
  sheet,
}: {
  sheet: Sheet;
  origin: CopiesOrigin;
  source: string;
  picks: Picked[];
  close: (attempted: boolean) => void;
}) {
  const [target, setTarget] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const locked = useRef(false);
  const commands = useRef(new Map<string, Command>());
  const live = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const recheck = useRef<HTMLButtonElement>(null);
  const navigation = useRef<CopyDraftNavigationHandle>(null);
  const invalid = !target.trim() || target === source || !validCopiesLocation(target);
  const current = () =>
    live.current && origin.isCurrent('copy.list') && origin.isCurrent('copy.get') && origin.isCurrent('copy.update');
  const focus = () => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  };
  useLayoutEffect(() => {
    live.current = true;
    focus();
    return () => {
      live.current = false;
    };
  }, []);
  const ready = rows.filter((r) => r.result === 'ready' || r.result === 'retry');
  const unresolved = rows.some((r) => commands.current.has(r.copy.id));
  const completed = rows.filter((r) => r.result === 'moved' || r.result === 'found').length;
  const ids = picks.map((c) => c.id);
  async function run(write: boolean) {
    if (
      !current() ||
      invalid ||
      locked.current ||
      !ids.length ||
      ids.length > MOVE_LIMIT ||
      new Set(ids).size !== ids.length
    )
      return;
    locked.current = true;
    setBusy(true);
    focus();
    try {
      if (!write) {
        const open = await loanCheck(origin, ids);
        const checked: Row[] = [];
        for (const copy of picks) {
          if (!current()) return;
          const previous = rows.find((r) => r.copy.id === copy.id);
          if (previous?.result === 'moved' || previous?.result === 'found') {
            checked.push(previous);
            continue;
          }
          if (!stillSeen(sheet, copy)) {
            checked.push({ copy, result: 'stale' });
            continue;
          }
          const row = await inspect(origin, copy, source, target, open, commands.current.has(copy.id));
          if (row.result === 'found' || row.result === 'stale') commands.current.delete(copy.id);
          checked.push(row);
        }
        if (current()) setRows(checked);
      } else {
        const next = rows.slice();
        for (const row of ready) {
          if (!current()) return;
          const { id, revision } = row.copy;
          const headers = origin.headers('copy.update');
          if (!headers) return;
          const command = commands.current.get(id) ?? {
            headers: new Headers(headers),
            data: { id, revision, location: target, idempotencyKey: crypto.randomUUID() },
          };
          commands.current.set(id, command);
          setAttempted(true);
          const result = await send(command);
          if (!current()) return;
          if (result !== 'unknown') commands.current.delete(id);
          next[rows.indexOf(row)] = { copy: row.copy, result };
          setRows([...next]);
        }
      }
    } finally {
      locked.current = false;
      if (live.current) setBusy(false);
    }
  }
  const labels = {
    ready: m.library_move_ready(),
    loan: m.library_move_loan(),
    stale: m.library_move_stale(),
    unknown: m.library_move_unknown(),
    failed: m.library_move_failed(),
    withheld: m.library_move_withheld(),
    unavailable: m.library_move_unavailable(),
    found: m.library_move_found(),
    moved: m.library_move_moved(),
    retry: m.library_copy_editor_retry_save(),
  };
  return (
    <section className="space-y-3">
      <CopyDraftNavigation
        ref={navigation}
        authorized={current()}
        routeProtection
        protection={busy ? 'reviewing' : unresolved ? 'move' : null}
        resume={recheck}
        onDiscard={() => close(attempted)}
      />
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
        {m.library_move_title()} · {ids.length}
      </h2>
      <p className="text-sm">{m.library_move_scope()}</p>
      <label className="block max-w-md space-y-1 text-sm font-medium">
        {m.library_move_destination()}
        <Input
          value={target}
          autoComplete="off"
          readOnly={busy || !!rows.length}
          onChange={(e) => setTarget(e.target.value)}
        />
      </label>
      {target && invalid && (
        <p role="alert">
          {!validCopiesLocation(target) ? m.library_copy_field_input_location_limit() : m.library_move_different()}
        </p>
      )}
      <p role="status" className="text-sm font-medium">
        {busy
          ? m.candidate_loading()
          : attempted
            ? m.library_move_total({ count: completed, total: ids.length })
            : null}
      </p>
      <ul className="divide-y border-y">
        {picks.map((copy, i) => {
          const row = rows[i];
          const Icon =
            !row || row.result === 'ready'
              ? null
              : row.result === 'moved' || row.result === 'found'
                ? CheckIcon
                : row.result === 'retry'
                  ? RotateCcwIcon
                  : CircleAlertIcon;
          return (
            <li key={copy.id} className="grid gap-2 py-3 text-sm sm:grid-cols-2 sm:items-center">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-3">
                  {row?.result !== 'withheld' && copy.subject?.label && (
                    <strong>
                      <LibraryTitle label={copy.subject.label} locale={getLocale()} />
                    </strong>
                  )}
                  <ResourceIdentifier value={copy.id} peers={ids} label={m.library_loans_copy_id()} />
                </div>
                {row?.result !== 'withheld' && copy.note && <p className="whitespace-pre-wrap">{copy.note}</p>}
                <p className="text-muted-foreground">
                  {m.library_copy_compare_revision()} {copy.revision}
                </p>
              </div>
              <div className="min-w-0 space-y-1">
                <p className="whitespace-pre-wrap">
                  <bdi>{source}</bdi> → <bdi className="font-semibold">{target || '…'}</bdi>
                </p>
                {row && (
                  <p className="flex items-start gap-1.5 font-medium">
                    {Icon && <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
                    {labels[row.result]}
                  </p>
                )}
                {row?.current !== undefined && (
                  <p>
                    {m.library_copy_location()} · <bdi>{row.current ?? m.library_walk_unassigned()}</bdi>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {!!ready.length && (
          <Button className="ui-control" disabled={busy} onClick={() => void run(true)}>
            {m.library_move_confirm({ count: ready.length })}
          </Button>
        )}
        {completed < ids.length && (
          <Button
            ref={recheck}
            variant={rows.length ? 'outline' : 'default'}
            className="ui-control"
            disabled={invalid || busy}
            onClick={() => void run(false)}
          >
            {rows.length ? m.library_move_recheck() : m.library_move_review()}
          </Button>
        )}
        <Button
          variant="outline"
          className="ui-control"
          disabled={busy}
          onClick={() => navigation.current?.requestClose()}
        >
          {attempted ? m.library_move_return() : m.library_copy_cancel()}
        </Button>
      </div>
    </section>
  );
}

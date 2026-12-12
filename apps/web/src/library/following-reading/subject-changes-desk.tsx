import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { ChevronDown, ExternalLink, History } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { loadSubjectChanges } from '../../features/catalogue/subject-changes-actions';
import { m } from '../../paraglide/messages.js';
import { followedEntryLinks } from './destinations';
import type { FollowingRow } from './presentation';
import { recentSubjectHistory, subjectLimit, type SubjectHistory } from './subject-history';

type DeskProps = {
  rows: FollowingRow[];
  locale: string;
  reader: string;
  credential: () => string | null;
};
const control = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere sm:min-h-9';

function eventLabel(kind: string) {
  switch (kind) {
    case 'propose':
      return m.changes_proposal();
    case 'accept':
      return m.changes_acceptance();
    case 'reject':
      return m.changes_rejection();
    case 'adopt':
      return m.changes_adoption();
    default:
      return m.changes_recorded();
  }
}

function failureText(reason: Extract<SubjectHistory, { state: 'failed' }>['reason']) {
  switch (reason) {
    case 'denied':
      return m.changes_denied();
    case 'missing':
      return m.changes_missing();
    case 'preparing':
      return m.changes_preparing();
    default:
      return m.changes_unavailable();
  }
}

/** The parent replaces this visit with its native window, account and operation admission. */
export function SubjectChangesDesk(props: DeskProps) {
  const [open, setOpen] = useState(false);
  const rows = props.rows.filter(({ follow, destination, title }) =>
    title.text.trim() && followedEntryLinks(follow, destination),
  );
  if (!rows.length) return null;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 border-b pb-3">
      <h2>
        <CollapsibleTrigger className={buttonVariants({ variant: 'outline', className: control })}>
          <History aria-hidden="true" />
          {m.gapedit_title()}
          <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : ''} />
        </CollapsibleTrigger>
      </h2>
      {open && (
        <CollapsibleContent>
          <SelectedHistory {...props} rows={rows} />
        </CollapsibleContent>
      )}
    </Collapsible>
  );
}

function SelectedHistory({ rows, locale, reader, credential }: DeskProps) {
  const prefix = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [results, setResults] = useState<ReadonlyMap<string, SubjectHistory>>(new Map());
  const [pendingOnly, setPendingOnly] = useState(false);
  const filter = useRef<HTMLSpanElement>(null);
  const requests = useRef(new Map<string, AbortController>()).current;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const request of requests.values()) request.abort();
      requests.clear();
    };
  }, [requests]);
  const chosen = rows.filter(({ follow }) => selected.includes(follow.targetId));
  const busy = [...results.values()].some((item) => item.state === 'reading');
  const visible = [...results.values()].flatMap((item) => (item.state === 'ready' ? item.revisions : []));
  const remaining = visible.filter((revision) => !revision.reviewed).length;

  function select(id: string) {
    if (!mounted.current || !credential() || busy) return;
    if (selected.includes(id)) {
      setSelected(selected.filter((value) => value !== id));
      setResults((previous) => {
        const next = new Map(previous);
        next.delete(id);
        return next;
      });
    } else if (selected.length < subjectLimit) setSelected([...selected, id]);
  }

  async function read(id: string) {
    const csrf = credential();
    if (!mounted.current || !csrf || !selected.includes(id) || requests.has(id)) return;
    const request = new AbortController();
    requests.set(id, request);
    const current = () => mounted.current && requests.get(id) === request && credential() === csrf;
    setResults((values) => new Map(values).set(id, { state: 'reading' }));
    try {
      const result = await loadSubjectChanges({
        data: { id, locale, expectedReader: reader, cursor: undefined, session: undefined },
        headers: { 'X-CSRF-Token': csrf },
        signal: request.signal,
      });
      if (!current()) return;
      const next = recentSubjectHistory(result, id, locale, results.get(id));
      setResults((values) => new Map(values).set(id, next));
    } catch {
      if (current()) setResults((values) => new Map(values).set(id, { state: 'failed', reason: 'unavailable' }));
    } finally {
      if (requests.get(id) === request) requests.delete(id);
    }
  }

  function toggle(id: string, revision: number) {
    if (!mounted.current || !credential() || requests.has(id)) return;
    setResults((values) => {
      const result = values.get(id);
      if (result?.state !== 'ready') return values;
      const revisions = result.revisions.map((row) =>
        row.revision === revision ? { ...row, reviewed: !row.reviewed } : row,
      );
      return new Map(values).set(id, { state: 'ready', revisions });
    });
    // The newly reviewed row leaves the pending list.
    if (pendingOnly) filter.current?.focus();
  }

  function guardLink(event: MouseEvent<HTMLAnchorElement>) {
    if (!mounted.current || !credential()) event.preventDefault();
  }

  return (
    <div className="min-w-0 space-y-3 pt-3 text-sm">
      <fieldset className="min-w-0">
        <legend className="max-w-prose pb-2 text-muted-foreground">{m.gapedit_scope()}</legend>
        <div className="grid min-w-0 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ title, follow }, index) => {
            const id = follow.targetId;
            const checked = selected.includes(id);
            const input = prefix + '-subject-' + index;
            return (
              <div key={id} className="flex min-w-0 items-center gap-3">
                <Checkbox
                  id={input}
                  disabled={busy || (!checked && selected.length >= subjectLimit)}
                  checked={checked}
                  onCheckedChange={() => select(id)}
                />
                <label htmlFor={input} className="flex min-h-11 min-w-0 flex-1 items-center py-1 sm:min-h-9">
                  <bdi lang={title.lang}>{title.text}</bdi>
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <Button
          type="button"
          className={control}
          disabled={chosen.length === 0}
          aria-disabled={busy}
          onClick={() => {
            if (busy) return;
            for (const { follow } of chosen) void read(follow.targetId);
          }}
        >
          {m.gapedit_load({ count: String(chosen.length) })}
        </Button>
        {visible.length > 0 && (
          <div className="flex items-center gap-3">
            <Checkbox
              id={prefix + '-filter'}
              ref={filter}
              checked={pendingOnly}
              onCheckedChange={(value) => setPendingOnly(value)}
            />
            <label htmlFor={prefix + '-filter'} className="flex min-h-11 items-center sm:min-h-9">
              {m.gapedit_filter()}
            </label>
          </div>
        )}
        <p role="status" className="text-muted-foreground">
          {busy
            ? m.changes_loading()
            : visible.length
              ? m.gapedit_summary({ count: String(remaining), total: String(visible.length) })
              : null}
        </p>
      </div>
      {chosen.map(({ follow, title }) => {
        const id = follow.targetId;
        const result = results.get(id);
        if (!result) return null;
        const revisions =
          result.state === 'ready' ? result.revisions.filter((row) => !pendingOnly || !row.reviewed) : [];
        if (result.state === 'ready' && result.revisions.length && !revisions.length) return null;
        return (
          <section key={id} className="min-w-0 space-y-1 border-t pt-3">
            <h3 tabIndex={-1} className="font-semibold">
              <bdi lang={title.lang}>{title.text}</bdi>
            </h3>
            {result.state === 'reading' ? (
              <p className="text-muted-foreground">{m.changes_loading()}</p>
            ) : result.state === 'failed' ? (
              <div className="flex flex-wrap items-center gap-3">
                <p role="status">{failureText(result.reason)}</p>
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  onClick={(event) => {
                    if (event.detail === 0) event.currentTarget.closest('section')?.querySelector('h3')?.focus();
                    void read(id);
                  }}
                >
                  {m.changes_retry()}
                  <span className="sr-only"> {title.text}</span>
                </Button>
              </div>
            ) : !revisions.length ? (
              <p role="status">{m.gapedit_empty()}</p>
            ) : (
              <ul className="divide-y divide-border">
                {revisions.map(({ revision, kind, href, reviewed }) => {
                  const input = prefix + '-' + id + '-' + revision;
                  const label = m.changes_revision({ revision: String(revision) });
                  return (
                    <li key={revision} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
                      <a
                        className="inline-flex min-h-11 min-w-0 items-center gap-2 text-primary underline underline-offset-4"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={guardLink}
                        onAuxClick={guardLink}
                      >
                        <span className="sr-only">{title.text} </span>
                        {label} · {eventLabel(kind)}
                        <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                        <span className="sr-only"> {m.revision_history_new_tab()}</span>
                      </a>
                      <div className="flex items-center gap-3">
                        <Checkbox id={input} checked={reviewed} onCheckedChange={() => toggle(id, revision)} />
                        <label htmlFor={input} className="flex min-h-11 items-center">
                          {m.gapedit_reviewed()}
                          <span className="sr-only"> {title.text} · {label}</span>
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { footprintTargetHref } from './target-href';
import { cachedBrowserSession } from '../session/browser-state';
import { roleLabel } from './filters';
import type { Row } from './launcher-file';
import { providerLabels, subjectRoles, type FootprintAddress } from './model';
import { readFootprints, type FootprintLoad } from './server';
import type { ImportProps } from './launcher-import';

type Ready = Extract<FootprintLoad, { kind: 'ready' }>;
type Owner = Pick<ImportProps, 'viewer' | 'csrfToken'>;

export function sameReader(client: QueryClient, owner: Owner) {
  const session = cachedBrowserSession(client);
  return session.state === 'signed-in' && session.subject === owner.viewer && session.csrfToken === owner.csrfToken;
}

// A failed router invalidation would replace the file review with the route's error screen.
// Retain a refresh only for the loader result that requested it.
export function useImportRefresh(base: Ready, address: FootprintAddress, retire: () => Promise<void>) {
  const client = useQueryClient();
  const [refresh, set] = useState<{ base: Ready; data: Ready; failed: boolean }>();
  const request = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => request.current?.abort(), [base]);
  const data = refresh?.base === base ? refresh.data : base;
  async function reload() {
    if (!base.csrfToken || !sameReader(client, { viewer: base.viewer, csrfToken: base.csrfToken })) return;
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    const result = await readFootprints({ data: address, signal: next.signal }).catch(() => null);
    if (next.signal.aborted || !sameReader(client, { viewer: base.viewer, csrfToken: base.csrfToken })) return;
    if (!result || result.kind === 'unavailable') set({ base, data, failed: true });
    else if (result.kind !== 'ready' || result.viewer !== base.viewer || result.csrfToken !== base.csrfToken)
      await retire();
    else set({ base, data: result, failed: false });
  }
  return { data, reload, failed: refresh?.base === base && refresh.failed };
}

export function RunTimeline({
  viewer,
  csrfToken,
  title,
  rows,
  targetId,
  disabled,
}: Owner & { title: string; rows: Row[]; targetId: string; disabled: boolean }) {
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        className="ui-control"
        disabled={disabled}
        onClick={() => show(true)}
      >
        {m.footprint_timeline()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={show}
        title={m.footprint_timeline()}
        description={title}
        closeLabel={m.library_destination_close()}
        finalFocus={() => trigger.current ?? false}
      >
        {open && (
          <Records
            rows={rows}
            key={JSON.stringify([viewer, targetId])}
            viewer={viewer}
            csrfToken={csrfToken}
            targetId={targetId}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function Records({ viewer, csrfToken, targetId, rows }: Owner & { targetId: string; rows: Row[] }) {
  const client = useQueryClient();
  const [pages, load] = useState(() => firstCursorPage());
  const [read, set] = useState<Ready | null>();
  const page = read && read.page;
  const overlaps = useMemo(() => {
    const matches = new Map<string, number>();
    if (!page) return matches;
    for (const entry of page.entries) {
      if (!entry.startedAt || !entry.endedAt) continue;
      const start = new Date(entry.startedAt).toISOString();
      const end = new Date(entry.endedAt).toISOString();
      // Strict intersection only. Matching times cannot establish a shared origin.
      const match = rows.find(({ run }) => run.startedAt < end && start < run.endedAt);
      if (match) matches.set(entry.id, match.line);
    }
    return matches;
  }, [page, rows]);
  const peers = useMemo(() => page?.entries.map((entry) => entry.id) ?? [], [page]);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const request = new AbortController();
    const owner = { viewer, csrfToken };
    if (!sameReader(client, owner)) {
      set(null);
      return;
    }
    const cursor = pages.at(-1)?.cursor;
    void readFootprints({
      data: { runTimeline: true, targetId, ...(cursor ? { cursor } : {}) },
      signal: request.signal,
    })
      .catch(() => null)
      .then((result) => {
        if (request.signal.aborted) return;
        set(
          sameReader(client, owner) &&
            result?.kind === 'ready' &&
            result.viewer === viewer &&
            result.csrfToken === csrfToken &&
            result.page.entries.every((entry) => entry.targetId === targetId)
            ? result
            : null,
        );
      });
    return () => request.abort();
  }, [client, viewer, csrfToken, targetId, pages]);
  function turn(target: CursorPage[]) {
    if (!sameReader(client, { viewer, csrfToken })) return;
    set(undefined);
    load(target);
    panel.current?.focus();
    panel.current?.scrollIntoView({ block: 'nearest' });
  }
  return (
    <div tabIndex={-1} ref={panel} className="min-w-0 space-y-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <ResourceIdentifier value={targetId} label={m.footprint_target()} />
        <a
          href={footprintTargetHref(getLocale(), targetId, 'history')}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target inline-flex items-center text-destination hover:underline"
        >
          {m.footprint_run_open()}
        </a>
      </div>
      {page === undefined ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !page ? (
        <>
          <p role="alert">{m.footprint_unavailable()}</p>
          <Button type="button" className="ui-control" onClick={() => turn([...pages])}>
            {m.footprint_run_refresh()}
          </Button>
        </>
      ) : (
        <>
          {!read?.providers ? (
            <p role="status">{m.footprint_totals_unavailable()}</p>
          ) : (
            read.providers.observations.length > 0 && (
              <section className="space-y-1 border-b pb-3">
                <h3 className="font-medium">{m.footprint_provider_totals()}</h3>
                <p className="text-muted-foreground">{m.footprint_volume_separate()}</p>
                {read.providers.observations.map((item) => (
                  <p key={item.id}>
                    {providerLabels[item.provider]} · {item.sourceAccount} · {item.externalTitle} ·{' '}
                    {item.window === 'lifetime' ? m.footprint_lifetime() : m.footprint_recent()} ·{' '}
                    {m.footprint_duration({
                      hours: String(Math.floor(item.durationSeconds / 3600)),
                      minutes: String(Math.floor((item.durationSeconds % 3600) / 60)),
                      seconds: String(item.durationSeconds % 60),
                    })}
                  </p>
                ))}
                {read.providers.next && (
                  <a
                    className="text-destination underline"
                    href={footprintTargetHref(getLocale(), targetId, 'history')}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {m.footprint_run_open()}
                  </a>
                )}
              </section>
            )
          )}
          <p role="status" className="text-muted-foreground">
            {page.entries.length ? m.footprint_review_window({ count: page.entries.length }) : m.footprint_no_matches()}
          </p>
          <ul className="divide-y">
            {page.entries.map((entry) => {
              const seconds = entry.durationSeconds;
              const stamp = (value: string) => value.replace('T', ' ').replace(/(\.000)?Z$/, '');
              return (
                <li key={entry.id} className="space-y-1 py-3">
                  <div className="flex flex-wrap justify-between gap-x-3 font-medium tabular-nums">
                    <span>
                      {entry.startedAt && entry.endedAt
                        ? stamp(entry.startedAt) + ' – ' + stamp(entry.endedAt) + ' UTC'
                        : (entry.day ?? m.footprint_undated())}
                    </span>
                    <span>
                      {seconds === undefined
                        ? m.footprint_unknown_duration()
                        : m.footprint_duration({
                            hours: String(Math.floor(seconds / 3600)),
                            minutes: String(Math.floor((seconds % 3600) / 60)),
                            seconds: String(seconds % 60),
                          })}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                    <span>
                      {entry.measurement === 'process_elapsed' ? m.footprint_process() : m.footprint_reported()}
                    </span>
                    <ResourceIdentifier value={entry.id} peers={peers} />
                  </div>
                  {overlaps.has(entry.id) && (
                    <p className="font-medium">{m.footprint_volume_overlap({ line: overlaps.get(entry.id)! })}</p>
                  )}
                  {!entry.startedAt && (
                    <p className="text-muted-foreground">
                      {m.footprint_recorded_at({ time: stamp(entry.recordedAt) + ' UTC' })}
                    </p>
                  )}
                  {subjectRoles.slice(1).map((role) => {
                    const id = entry[role];
                    return (
                      id && (
                        <p key={role}>
                          {roleLabel(role)} · {page.titles[id] || m.footprint_unknown_subject()}
                        </p>
                      )
                    );
                  })}
                </li>
              );
            })}
          </ul>
          <VisitedPageNavigation {...cursorPageNavigation(pages, page.next, turn)} section={m.footprint_timeline()} />
        </>
      )}
    </div>
  );
}

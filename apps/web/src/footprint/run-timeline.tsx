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
import { subjectRoles, type FootprintAddress } from './model';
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
  targetId,
  disabled,
}: Owner & { title: string; targetId: string; disabled: boolean }) {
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
        {open && <Records viewer={viewer} csrfToken={csrfToken} targetId={targetId} />}
      </ResponsiveDialog>
    </>
  );
}

function Records({ viewer, csrfToken, targetId }: Owner & { targetId: string }) {
  const client = useQueryClient();
  const [query, load] = useState<{ cursor?: string }>({});
  const [page, set] = useState<Ready['page'] | null>();
  const peers = useMemo(() => page?.entries.map((entry) => entry.id) ?? [], [page]);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const request = new AbortController();
    const owner = { viewer, csrfToken };
    if (!sameReader(client, owner)) {
      set(null);
      return;
    }
    void readFootprints({ data: { runTimeline: true, targetId, ...query }, signal: request.signal })
      .catch(() => null)
      .then((result) => {
        if (request.signal.aborted) return;
        set(
          sameReader(client, owner) &&
            result?.kind === 'ready' &&
            result.viewer === viewer &&
            result.csrfToken === csrfToken &&
            result.page.entries.every((entry) => entry.targetId === targetId)
            ? result.page
            : null,
        );
      });
    return () => request.abort();
  }, [client, viewer, csrfToken, targetId, query]);
  function turn(cursor?: string) {
    set(undefined);
    load(cursor ? { cursor } : {});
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
          <Button type="button" className="ui-control" onClick={() => turn(query.cursor)}>
            {m.footprint_run_refresh()}
          </Button>
        </>
      ) : (
        <>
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
          <div className="flex flex-wrap gap-2">
            {query.cursor && (
              <Button type="button" variant="outline" className="ui-control" onClick={() => turn()}>
                {m.footprint_first()}
              </Button>
            )}
            {page.next && (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={() => turn(page.next ?? undefined)}
              >
                {m.footprint_next()}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

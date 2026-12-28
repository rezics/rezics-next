import { isSidebarSettings, type SidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Undo2 } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useReaderCurrentOrigin } from '../session/reader';
import { SidebarContext } from '../shell/sidebar-controls';
import type { Issue } from './next-issue';
import { operations, useUpdateRead } from './update-read';

type Subscription = NonNullable<SidebarSettings['authorUpdates']>[number];
type Marker = string | undefined;
type Receipt = {
  accountId: string;
  current: Marker;
  earlier: Marker[];
  session: object;
};
type Request = {
  source: Subscription;
  target: Marker;
  undo: boolean;
  opener: HTMLButtonElement;
};

// Keep only the last few acknowledged IDs per subscription while this reader stays mounted.
export function usePlaceChanges(refresh: () => void) {
  const { settings, feedSession, save, busy } = useContext(SidebarContext);
  const [history, setHistory] = useState<Receipt[]>([]);
  const [request, review] = useState<Request>();
  const notices = useRef(new Map<string, HTMLDivElement>());
  const active = history.filter(
    (item) =>
      item.session === feedSession &&
      settings.authorUpdates?.some((row) => row.accountId === item.accountId && row.threadId === item.current),
  );
  useLayoutEffect(() => {
    if (active.length !== history.length) setHistory(active);
  }, [active, history]);

  function change(source: Subscription, target: Marker, opener: HTMLButtonElement) {
    review({ source, target, opener, undo: false });
  }

  function notice({ accountId }: Subscription) {
    const receipt = active.find((row) => row.accountId === accountId);
    return (
      <div
        tabIndex={-1}
        className="min-w-0 scroll-m-20"
        ref={(node) => {
          if (node) notices.current.set(accountId, node);
          else notices.current.delete(accountId);
        }}
      >
        {receipt && (
          <div className="flex flex-wrap items-center justify-between gap-x-2 border-s-2 ps-3 text-sm">
            <span role="status">{receipt.current ? m.feeds_placement_saved() : m.feeds_placement_cleared()}</span>
            {!!receipt.earlier.length && save && (
              <Button
                variant="ghost"
                className="ui-control"
                disabled={busy}
                onClick={(e) =>
                  review({
                    source: { accountId, ...(receipt.current ? { threadId: receipt.current } : {}) },
                    target: receipt.earlier.at(-1),
                    undo: true,
                    opener: e.currentTarget,
                  })
                }
              >
                <Undo2 aria-hidden />
                {m.feeds_placement_undo()}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }

  const accountId = request?.source.accountId;
  const dialog = request && feedSession && (
    <PlaceReview
      request={request}
      close={() => review(undefined)}
      refresh={refresh}
      fallback={() => notices.current.get(request.source.accountId)}
      finish={(recoverable) => {
        const earlier =
          history.find(
            (item) =>
              item.accountId === accountId && item.session === feedSession && item.current === request.source.threadId,
          )?.earlier ?? [];
        const prior = request.undo
          ? earlier.slice(0, -1)
          : recoverable
            ? [...earlier, request.source.threadId].slice(-4)
            : [];
        setHistory([
          ...history.filter((row) => row.accountId !== accountId),
          {
            accountId: request.source.accountId,
            current: request.target,
            earlier: prior,
            session: feedSession,
          },
        ]);
        review(undefined);
      }}
    />
  );
  return { change, notice, dialog };
}

export type PlaceControls = Pick<ReturnType<typeof usePlaceChanges>, 'change' | 'notice'>;

function PlaceReview({
  request,
  close,
  finish,
  fallback,
  refresh,
}: {
  request: Request;
  close: () => void;
  finish: (recoverable: boolean) => void;
  fallback: () => HTMLElement | undefined;
  refresh: () => void;
}) {
  const { source, target, undo, opener } = request;
  const { accountId, threadId } = source;
  const { save, busy, settings, retry } = useContext(SidebarContext);
  const origin = useReaderCurrentOrigin('place-change', operations);
  const [pending, setPending] = useState(false);
  const [failed, fail] = useState(false);
  const [changed, setChanged] = useState(false);
  const locked = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const local = settings.authorUpdates?.find((row) => row.accountId === accountId);
  const review = useUpdateRead(['place', accountId, threadId, target], true, async (options) => {
    const { loadAuthorUpdates, updateAuthors } = await import('./actions');
    const { readSidebarSettings } = await import('../shell/sidebar-settings');
    const [snapshot, writers] = await Promise.all([
      readSidebarSettings({ signal: options.signal }),
      updateAuthors({ ...options, data: { ...options.data, lookup: { ids: [accountId] } } }),
    ]);
    const subscription = snapshot.settings?.authorUpdates?.find((row) => row.accountId === accountId);
    const writer = writers.find((row) => row.id === accountId);
    if (
      !writer ||
      !snapshot.editable ||
      snapshot.subject !== options.data.subject ||
      !subscription ||
      subscription.threadId !== threadId
    )
      return null;

    // A readable permalink does not establish access to the writer's list.
    const data = { ...options.data, accountId };
    const latest = await loadAuthorUpdates({
      ...options,
      data: { ...data, selection: { order: 'newest', cursor: null } },
    });
    if (!latest || latest === 'expired') return null;
    async function exact(id: Marker) {
      if (!id) return;
      const result = await loadAuthorUpdates({ ...options, data: { ...data, selection: { threadId: id } } });
      if (result && result !== 'expired') return result.items.find((row) => row.threadId === id);
    }
    const [before, after] = await Promise.all([exact(threadId), exact(target)]);
    if ((target && !after) || (undo && threadId && !before)) return null;
    return { handle: writer.handle, before, after };
  });

  const stale = !save || !local || local.threadId !== threadId || changed || review.data === null;
  const comparison = !stale && !failed && !review.isError ? review.data : undefined;
  const title = undo
    ? m.feeds_placement_restore()
    : !target
      ? m.feeds_author_updates_clear()
      : threadId
        ? m.feeds_placement_move()
        : m.feeds_author_updates_place();

  async function confirm() {
    if (!comparison || !save || !local || busy || locked.current || review.isFetching || !origin.current(0)) return;
    locked.current = true;
    setPending(true);
    try {
      const checked = await review.refetch();
      if (!origin.current(0)) return;
      if (checked.isError) return;
      if (!checked.data || JSON.stringify(checked.data) !== JSON.stringify(comparison)) {
        setChanged(true);
        return;
      }
      const updated = {
        ...settings,
        authorUpdates: settings.authorUpdates!.map((row) =>
          row.accountId !== accountId ? row : target ? { accountId, threadId: target } : { accountId },
        ),
      };
      if (!isSidebarSettings(updated) || !(await save(updated, 'inline'))) {
        if (origin.current(0)) fail(true);
        return;
      }
      if (origin.current(0)) finish(!threadId || !!comparison.before);
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !locked.current) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        initialFocus={cancel}
        finalFocus={() => (opener.isConnected ? opener : (fallback() ?? false))}
        className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 p-5 sm:max-w-lg"
      >
        <div className="grid gap-1 wrap-anywhere">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{m.feeds_placement_effect()}</DialogDescription>
        </div>
        <div className="min-h-0 overflow-y-auto wrap-anywhere">
          {failed || stale ? (
            <p role="alert">{failed ? m.feeds_placement_unconfirmed() : m.feeds_placement_stale()}</p>
          ) : review.isError || review.isPaused ? (
            <p role="alert">{m.feeds_unavailable()}</p>
          ) : comparison ? (
            <>
              <p className="font-semibold">
                <bdi>@{comparison.handle}</bdi>
              </p>
              <dl className="mt-2 divide-y border-y">
                <Opening
                  label={m.book_reader_checkpoint_place()}
                  issue={comparison.before}
                  other={comparison.after}
                  missing={!!threadId && !comparison.before}
                />
                <Opening label={m.feeds_placement_new()} issue={comparison.after} other={comparison.before} />
              </dl>
            </>
          ) : (
            <p role="status">{m.candidate_loading()}</p>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" className="ui-control" ref={cancel} disabled={pending} onClick={close}>
            {m.action_cancel()}
          </Button>
          {failed || stale ? (
            <Button
              className="ui-control"
              disabled={pending}
              onClick={() => {
                close();
                retry();
                refresh();
              }}
            >
              {m.library_progress_index_refresh()}
            </Button>
          ) : review.isError || review.isPaused ? (
            <Button className="ui-control" onClick={() => void review.refetch()}>
              {m.library_follow_retry()}
            </Button>
          ) : (
            <Button
              className="ui-control"
              disabled={!comparison || review.isFetching || busy || pending}
              onClick={confirm}
            >
              {pending ? m.candidate_loading() : title}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Opening({
  label,
  issue,
  other,
  missing,
}: {
  label: string;
  issue: Issue | undefined;
  other: Issue | undefined;
  missing?: boolean;
}) {
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  const tied =
    issue &&
    other &&
    issue.title === other.title &&
    date.format(new Date(issue.at)) === date.format(new Date(other.at));
  return (
    <div className="grid gap-1 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="grid min-w-0 gap-1">
        {issue ? (
          <>
            <strong className="text-base">
              <bdi>{issue.title}</bdi>
            </strong>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <time dateTime={issue.at}>{date.format(new Date(issue.at))}</time>
              {tied && (
                <ResourceIdentifier label={label} value={issue.threadId} peers={[issue.threadId, other.threadId]} />
              )}
            </div>
            {issue.detail && <bdi>{issue.detail}</bdi>}
          </>
        ) : missing ? (
          m.feeds_placement_missing()
        ) : (
          m.feeds_placement_none()
        )}
      </dd>
    </div>
  );
}

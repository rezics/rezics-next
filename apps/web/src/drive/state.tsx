import { DriveError, type DriveCall } from '@rezics/client/drive';
import type { DriveAction, DriveCategory, DriveOperation, DriveRequest, DriveResponse } from '@rezics/operations/drive';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { readSparseWindows } from '../search/read-sparse-windows';
import { advanceTrail, seenCursor, startTrail, type PageTrail } from '../search/visited-pages';

type Drive = {
  call: DriveCall;
  can: (permission: DriveAction) => boolean;
  generation: number;
  refresh: (message?: string) => void;
};

export const DriveContext = createContext<Drive | null>(null);

export function useDrive() {
  const value = useContext(DriveContext);
  if (!value) throw new Error('Drive session required');
  return value;
}

const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];
export function bytes(count: number) {
  const magnitude = Math.min(units.length - 1, Math.floor(Math.log2(Math.max(1, count)) / 10));
  const amount = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 }).format(count / 1024 ** magnitude);
  return amount + ' ' + units[magnitude];
}

export function date(value: string, time = false) {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', ...(time ? { timeStyle: 'short' } : {}) }).format(
    new Date(value),
  );
}

export function category(value: DriveCategory) {
  return {
    post: m.favorites_filter_posts,
    book: m.feeds_books,
    knowledge: m.drive_knowledge,
    blog: m.blog_admin_blog,
    avatar: m.settings_profile_avatar,
    realm: m.library_following_kind_realm,
    zone: m.drive_zone,
    wiki: m.drive_wiki,
    music: m.studio_music_title,
    video: m.discover_videos,
    gallery_pending: m.drive_gallery_pending,
    save: m.game_bridge_title,
    drive: m.drive_title,
    game: m.discover_games,
    model: m.drive_models,
    package: m.drive_packages,
  }[value]();
}

export function Reference({ value, label, full = false }: { value: string; label?: string; full?: boolean }) {
  return (
    <ShortIdentifier
      value={value}
      full={full}
      label={label}
      labels={{
        copy: m.following_reading_copy(),
        copied: m.resource_id_copied(),
        failed: m.following_reading_copy_failed(),
      }}
    />
  );
}

export function failure(error: unknown, command = false) {
  const status = error instanceof DriveError ? error.status : 0;
  if (status === 404 || status === 410) return m.drive_offline();
  if (status === 401 || status === 403) return m.drive_unavailable();
  if (status === 409 || status === 412) return m.drive_conflict();
  if (status === 400 || status === 422) return m.drive_invalid();
  if ([413, 429, 507].includes(status)) return m.drive_limit();
  if (command && (!status || status >= 500)) return m.drive_uncertain();
  return m.drive_failed();
}

type Result<T> = { value?: T; issue?: string; retry: () => void; current?: boolean };

// A changed reader remounts the whole workspace. A changed selector must drop the previous page immediately.
export function useRead<K extends DriveOperation>(op: K, input: DriveRequest[K] | null): Result<DriveResponse[K]> {
  const { call, generation } = useDrive();
  const [attempt, retry] = useState(0);
  const key = JSON.stringify([op, input]);
  const [result, set] = useState<{ key: string; value?: DriveResponse[K]; issue?: string; generation: number }>();
  useEffect(() => {
    let live = true;
    if (input === null) return;
    set((previous) => (previous?.key === key && previous.value ? previous : undefined));
    void call(op, input).then(
      (value) => {
        if (live) set({ key, value, generation });
      },
      (error) => {
        if (live) set({ key, issue: failure(error), generation });
      },
    );
    return () => {
      live = false;
    };
  }, [call, key, generation, attempt]);
  return {
    ...(result?.key === key ? result : {}),
    current: result?.generation === generation && result.key === key,
    retry: () => retry((n) => n + 1),
  };
}

export function Waiting({ result }: { result: Result<unknown> }) {
  return result.issue ? (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p role="alert">{result.issue}</p>
      <Button type="button" variant="outline" onClick={result.retry}>
        {m.changes_retry()}
      </Button>
    </div>
  ) : (
    <p role="status" className="text-muted-foreground text-sm">
      {m.candidate_loading()}
    </p>
  );
}

type Paged = 'list' | 'links' | 'uploads' | 'versions' | 'resources';

type Position = { cursor: string | undefined; trail: PageTrail };
type Destination = { at: Position; from?: Position };
type PageProps<K extends Paged> = {
  operation: K;
  input: DriveRequest[K];
  title: string;
  empty?: string;
  renderEmpty?: boolean;
  matches?: (page: DriveResponse[K]) => boolean;
  children: (page: DriveResponse[K]) => ReactNode;
};
const first = (): Position => ({ cursor: undefined, trail: startTrail(undefined) });

export function Pages<K extends Paged>(props: PageProps<K>) {
  return <Window key={JSON.stringify([props.operation, props.input])} {...props} />;
}

function Window<K extends Paged>({ operation, input, title, empty, renderEmpty, matches, children }: PageProps<K>) {
  const { call, generation } = useDrive();
  const [target, select] = useState<Destination>(() => ({ at: first() }));
  const [response, show] = useState<{ target: Destination; at: Position; value?: DriveResponse[K]; issue?: string }>();
  const result = response?.target === target ? response : undefined;
  const shown = result?.at ?? target.at;
  const start = useRef<HTMLDivElement>(null);
  const focus = useRef(false);
  function open(next: Destination) {
    focus.current = true;
    select(next);
  }
  function hasRows(page: DriveResponse[K]) {
    return matches ? matches(page) : !!page.items.length;
  }
  useEffect(() => {
    const work = new AbortController();
    let at = shown;
    const prior = shown.trail.prior;
    void readSparseWindows({
      signal: work.signal,
      cursor: shown.cursor ?? null,
      prior,
      read: (cursor) => {
        at = { cursor: cursor ?? undefined, trail: shown.trail };
        return call(operation, { ...input, ...(cursor ? { cursor } : {}) });
      },
      next: (page) => (hasRows(page) ? null : page.next),
    })
      .then(({ value, history }) => {
        if (work.signal.aborted) return;
        if (value.next !== null && (!value.next || seenCursor(history, value.next) || prior.includes(value.next)))
          throw new Error('Invalid Drive continuation');
        show({ target, at, value });
      })
      .catch((error) => {
        if (!work.signal.aborted) show({ target, at, issue: failure(error) });
      });
    return () => work.abort();
    // The keyed Window owns its selector. Refresh rechecks the latest visible position.
  }, [call, generation, target]);
  useLayoutEffect(() => {
    if (!result || !focus.current) return;
    focus.current = false;
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, [result]);
  const back = target.from;
  return (
    <div className="min-w-0 scroll-mt-20 focus:outline-none" tabIndex={-1} ref={start}>
      {!result?.value ? (
        <>
          <Waiting result={{ ...result, retry: () => open({ ...target, at: shown }) }} />
          {result?.issue && shown.cursor && (
            <Button variant="outline" onClick={() => open({ at: first() })}>
              {m.library_collections_first_page()}
            </Button>
          )}
          {result?.issue && back && (
            <Button variant="ghost" onClick={() => open({ at: back })}>
              {m.atlas_reader_back()}
            </Button>
          )}
        </>
      ) : (
        <>
          {hasRows(result.value) || (renderEmpty && !result.value.next) ? (
            children(result.value)
          ) : (
            <p role="status" className="py-8 text-sm text-muted-foreground">
              {result.value.next ? m.search_recovery_sparse() : (empty ?? m.drive_none())}
            </p>
          )}
          <VisitedPageNavigation
            current={shown.cursor}
            offered={result.value.next}
            section={title}
            trail={shown.trail}
            onSelect={(cursor, move) =>
              open({ at: { cursor, trail: advanceTrail(shown.trail, shown.cursor, cursor, move) }, from: shown })
            }
            footer
          />
        </>
      )}
    </div>
  );
}

// Preserve a write's identity across uncertain responses, while a changed payload starts a fresh intent.
export function useCommand() {
  const { call, refresh, generation } = useDrive();
  const [issue, setIssue] = useState<{ message: string; conflict: boolean; observedAt?: number }>();
  const checking = issue?.observedAt === generation;
  useVisibleRead(issue, checking ? 0 : null, () => refresh());
  function report(message: string | undefined) {
    setIssue(message ? { message, conflict: false } : undefined);
  }
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const alive = useRef(false);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function run<K extends DriveOperation>(
    operation: K,
    input: DriveRequest[K],
    done?: (value: DriveResponse[K]) => void,
  ) {
    if (active.current || !alive.current) return;
    active.current = true;
    report(undefined);
    setBusy(true);
    const payload = JSON.stringify([operation, input]);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };
    try {
      const value = await call(operation, input, attempt.current.key);
      attempt.current = null;
      refresh(alive.current ? m.drive_updated() : '');
      if (alive.current) done?.(value);
    } catch (error) {
      if (error instanceof DriveError && error.status > 0 && error.status < 500) attempt.current = null;
      if (alive.current) {
        const status = error instanceof DriveError ? error.status : 0;
        const conflict = status === 409 || status === 412;
        setIssue({
          message: failure(error, true),
          conflict,
          ...(conflict || !status || status >= 500 ? { observedAt: generation } : {}),
        });
      }
    } finally {
      active.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return {
    run,
    busy,
    report,
    checking,
    conflict: issue?.conflict ?? false,
    feedback: issue ? (
      <p className="text-destructive text-sm" role="alert">
        {issue.message}
      </p>
    ) : null,
  };
}

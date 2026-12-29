import {
  isLibraryScope,
  libraryLink,
  parseLibraryLink,
  type LibraryRef,
  type LibraryResourceKind,
  type LibraryScope,
  type LibraryTargetKind,
} from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import type { Access, Reply, Request } from './operations';

export type Address = { scope: LibraryScope; ref?: LibraryRef };
export type Navigate = (address: Address) => void;

export function addressOf(search: string): Address | null {
  const params = new URLSearchParams(search);
  if (!params.size) return { scope: 'personal' };
  const scope = params.get('scope');
  if (!isLibraryScope(scope)) return null;
  if (params.size === 1) return { scope };
  const ref = parseLibraryLink(`https://rezics.com/en/library/resources?${params}`);
  return ref ? { scope, ref } : null;
}

export function resourceHref({ scope, ref }: Address) {
  const search = ref
    ? new URL(libraryLink(ref)).search
    : scope === 'personal'
      ? ''
      : '?' + new URLSearchParams({ scope });
  return `/${getLocale()}/library/resources${search}`;
}

export function follow(event: MouseEvent<HTMLAnchorElement>, navigate: () => void) {
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  navigate();
}

export const kindNames = {
  project: m.library_team_project,
  repository: m.library_resource_repository,
  game: m.library_bangumi_medium_game,
  software: m.footprint_software,
  asset: m.economy_shop_asset,
  book: m.library_bangumi_medium_book,
  other: m.library_other,
  folder: m.library_resource_folder,
  file: m.library_episode_file_source,
  tool: m.library_resource_tool,
  minecraft: m.library_resource_minecraft,
  world: m.library_resource_world,
  link: m.library_resource_link,
  roblox: () => 'Roblox',
} satisfies Record<LibraryResourceKind | LibraryTargetKind, () => string>;

export const muted = 'text-sm text-muted-foreground';
export const link =
  'inline-flex min-h-11 min-w-0 items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline';
export const field = 'grid min-w-0 gap-1.5 text-sm font-medium';

// Replace a private window wholesale. No retained response may populate a new account, address or cursor.
export function useRead<Read extends Exclude<Request, { op: 'save' }>>(access: Access, request: Read | null) {
  const [attempt, refresh] = useState(0);
  const key = JSON.stringify([request, attempt]);
  const visit = useMemo(() => ({ request, access }), [key, access]);
  const [state, accept] = useState<{ visit: typeof visit; reply: Reply }>();
  useEffect(() => {
    const { request, access } = visit;
    if (!request || !access.current()) return;
    const controller = new AbortController();
    const receive = (reply: Reply) => {
      if (!controller.signal.aborted && access.current()) accept({ visit, reply });
    };
    void access.send(request, controller.signal).then(receive, () => receive({ op: 'failed', status: 503 }));
    return () => controller.abort();
  }, [visit]);
  const reply = state?.visit === visit ? state.reply : undefined;
  return {
    status: reply?.op === 'failed' ? reply.status : undefined,
    result: (reply && reply.op === request?.op ? reply : undefined) as Extract<Reply, { op: Read['op'] }> | undefined,
    retry: () => refresh((n) => n + 1),
  };
}

export type Position = { cursor?: string; trail: PageTrail };
export const first = (): Position => ({ trail: startTrail(undefined) });

export function Pages({
  position,
  move,
  next,
  label,
}: {
  position: Position;
  move: (position: Position) => void;
  next: string | null;
  label: string;
}) {
  return (
    <VisitedPageNavigation
      current={position.cursor}
      offered={next}
      section={label}
      trail={position.trail}
      onSelect={(target, movement) =>
        move({
          ...(target ? { cursor: target } : {}),
          trail: advanceTrail(position.trail, position.cursor, target, movement),
        })
      }
    />
  );
}

export function Notice({
  status,
  retry,
  restart,
  children,
}: {
  status: number | undefined;
  retry: () => void;
  restart?: () => void;
  children?: ReactNode;
}) {
  if (status === undefined)
    return (
      <p role="status" className={muted}>
        {m.candidate_loading()}
      </p>
    );
  const stale = !!restart && (status === 409 || status === 400);
  return (
    <div role="alert" className="grid min-w-0 justify-items-start gap-2 text-sm">
      {children ?? (stale ? m.library_resource_stale() : m.library_resource_unavailable())}
      <Button className="ui-control" type="button" variant="outline" onClick={stale ? restart : retry}>
        {stale ? m.library_collections_first_page() : m.library_progress_retry()}
      </Button>
    </div>
  );
}

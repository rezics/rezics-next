import type { AtlasCard, AtlasList, AtlasQuery } from '@rezics/document/atlas';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { useEffect, useState } from 'react';
import { useAdmittedWindow } from '../search/use-admitted-page-trail';
import { firstPage } from './gallery-model';
import { m } from '../paraglide/messages.js';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { atlasHref } from './address';
import type { Remote } from './api';

export const previewDialog =
  'max-h-[calc(100dvh-2rem)] max-w-[calc(100%-1rem)] gap-3 overflow-auto overscroll-contain p-3 sm:max-w-5xl sm:p-6';
export const previewTitle = 'min-h-9 pe-10 pt-1 wrap-anywhere sm:min-h-6 sm:pt-0';
export const control = 'ui-control';
export const link = 'text-sm underline underline-offset-4 wrap-anywhere';

type Status = Remote<unknown>['status'];

/** Gallery and embed visits already key the reader. Their eligible rows differ. */
export function useGalleryWindow(
  query: AtlasQuery,
  remote: Remote<AtlasList> | null,
  empty: boolean,
  replace: (next: AtlasQuery) => void,
  visit?: string,
) {
  // A picker under its configuration step keeps addresses only. Reauthorize on return.
  const next = remote?.data?.next ?? null;
  const status = remote?.status ?? 'loading';
  const admission = useAdmittedWindow(
    JSON.stringify([visit, firstPage(query)]),
    query.cursor,
    next,
    status === 'ready' ? 'ready' : status === 'unavailable' || status === 'idle' ? 'reset' : 'pending',
    visit ? 'atlas-gallery' : undefined,
    empty ? (cursor) => replace({ ...query, cursor }) : undefined,
  );
  const invalid =
    next !== null && (!next || next === query.cursor || admission.trail.prior.includes(next) || admission.cycle);
  return {
    trail: admission.trail,
    offered: invalid ? null : next,
    status: admission.pending ? ('loading' as const) : invalid && empty ? ('error' as const) : status,
  };
}

// Callers key the entire window by visitor and disclosure scope. A denial clears the previous page too.
export function usePageWindow<T>(status: Status, data: T | null) {
  const [previous, remember] = useState<T | null>(null);
  useEffect(() => {
    if (status !== 'loading') remember(status === 'ready' ? data : null);
  }, [status, data]);
  useLoadingFeedback(status === 'loading' && previous !== null);
  const page = status === 'ready' ? data : status === 'loading' ? previous : null;
  return { page, clear: () => remember(null) };
}

export function AtlasPending() {
  return (
    <div role="status" className="grid gap-3 py-4">
      <span className="sr-only">{m.candidate_loading()}</span>
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
  );
}

export function AtlasFailure({ unavailable, retry }: { unavailable: boolean; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 py-3">
      {unavailable ? m.atlas_gallery_unavailable() : m.dependency_unavailable_message()}
      <Button variant="outline" type="button" className={control} onClick={retry}>
        {m.board_directory_retry()}
      </Button>
    </div>
  );
}

export function AtlasSubject({ id, href }: { id: string; href?: string }) {
  const batch = usePreviews([id]);
  const record = batch.get(id);
  if (batch.error(id))
    return (
      <Button type="button" size="sm" variant="outline" className="ui-control-sm" onClick={batch.retry}>
        {m.board_directory_retry()}
      </Button>
    );
  if (!record)
    return (
      <span className="text-sm text-muted-foreground">
        {record === undefined ? m.candidate_loading() : m.footprint_unknown_subject()}
      </span>
    );
  return href ? (
    <a className={link} href={href}>
      {record.title}
    </a>
  ) : (
    <span className="min-w-0 text-sm wrap-anywhere">{record.title}</span>
  );
}

export const versionLabel = (version: number) => m.creator_editions_version({ version });

export function AtlasStatus({ atlas }: { atlas: AtlasCard }) {
  const current = atlas.published;
  const release =
    current !== null
      ? [
          m.creator_editions_published(),
          versionLabel(current),
          atlas.realmId ? m.realm_resource_label() : m.library_visibility_public(),
        ].join(' · ')
      : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {current !== atlas.revision || atlas.retired ? (
        <span className="font-medium text-foreground">{versionLabel(atlas.revision)}</span>
      ) : null}
      {atlas.retired ? (
        <span>{m.tpl_gallery_retired()}</span>
      ) : current === null ? (
        <span>{atlas.realmId ? m.atlas_world_managers() : m.studio_workspace_private_draft()}</span>
      ) : current === atlas.revision ? (
        <span>{release}</span>
      ) : (
        <a href={atlasHref({ id: atlas.id, revision: current })} className={link}>
          {release}
        </a>
      )}
    </div>
  );
}

import type { SubjectMap } from '@rezics/document';
import {
  atlasTarget,
  type AtlasDetail,
  type AtlasWindow,
  explorationPost,
  type ExplorationRun,
} from '@rezics/document/atlas';
import { Button } from '@rezics/ui/shadcn/button';
import { LibraryNavigation } from '../library/workspace/library-nav';
import { useCurrentLibraryNavigation } from '../library/workspace/pins-current';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { markerHref } from '../threads/subject-boards/map-reading';
import { atlasHref, atlasListHref } from './address';
import { useAtlasSession } from './reader-session';
import { useAtlasDetail } from './api';
import { useGalleryReturn } from './gallery-navigation';
import { RunRow, pageSize, usePage } from './exploration-row';
import { action, links } from './progress-fields';
import { useProgressSession, type ProgressSession } from './progress-session';
import { ProgressStatus, storageLabel, SyncControls } from './progress-sync';
import { atlasIndex, firstVisit, disclosed, inWindow } from './reader-model';
import { useAtlasSource } from './sources';

function LibraryLinks() {
  const locale = getLocale();
  const { data } = useCurrentLibraryNavigation(locale, 8, 'exploration');
  return (
    <LibraryNavigation
      current="exploration"
      pins={data.pins}
      collections={data.collections}
      collectionsState={data.collectionsState ?? 'loaded'}
    />
  );
}

// Only link keys disclosed by this revision. Never turn arbitrary private journal text into a URL.
function atlasDestinations(detail: AtlasDetail) {
  const { id, revision, definition } = detail;
  const visit = firstVisit(definition);
  const context = { revealed: new Set<AtlasWindow>() };
  const markers = new Map<string, { sheet: string; marker: string }>();
  for (const sheet of atlasIndex(definition, visit, context).visible) {
    for (const item of sheet.bindings) {
      const key = atlasTarget(sheet.key, item.marker, item);
      if (!markers.has(key) && inWindow(item, visit) && disclosed(item, context)) {
        markers.set(key, { sheet: sheet.key, marker: item.marker });
      }
    }
  }
  return (run: ExplorationRun) => {
    for (const mark of run.targets) {
      const match = markers.get(mark.target);
      if (match) return atlasHref({ id, revision, ...match });
    }
    return atlasHref({ id, revision });
  };
}

function Scope({ atlasId, runs, session }: { atlasId: string; runs: ExplorationRun[]; session: ProgressSession }) {
  const source = explorationPost(atlasId);
  const atlas = useAtlasDetail(source ? null : { id: atlasId });
  const post = useAtlasSource(source);
  const current = source ? post : atlas;
  const map = post.status === 'ready' ? post.data?.map : null;
  const detail = atlas.status === 'ready' ? atlas.data : null;
  return (
    <ExplorationGroup atlasId={atlasId} runs={runs} session={session} current={current} map={map} detail={detail} />
  );
}

export function ExplorationGroup({
  atlasId,
  runs,
  session,
  current,
  map,
  detail,
}: {
  atlasId: string;
  runs: ExplorationRun[];
  session: ProgressSession;
  current: Pick<ReturnType<typeof useAtlasDetail>, 'status' | 'retry'>;
  map: SubjectMap | null | undefined;
  detail: AtlasDetail | null;
}) {
  const source = explorationPost(atlasId);
  const title = map?.title ?? detail?.title;
  const loading = current.status === 'loading' || current.status === 'idle';
  const resume = detail && detail.id === atlasId ? atlasDestinations(detail) : null;
  function address(run: ExplorationRun) {
    if (resume) return resume(run);
    if (!source || !map) return null;
    const keys = new Set(run.targets.map((mark) => mark.target));
    const index = map.markers.findIndex((marker) => keys.has(marker.key));
    return index < 0 ? exactRevisionHref(source, getLocale()) : markerHref(source, index + 1, getLocale());
  }
  return (
    <section className="min-w-0 border-t py-5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold wrap-anywhere">
          {title ? (
            <a
              className="hover:underline"
              href={
                detail
                  ? atlasHref({ id: detail.id, revision: detail.revision })
                  : source
                    ? exactRevisionHref(source, getLocale())
                    : undefined
              }
            >
              <bdi>{title}</bdi>
            </a>
          ) : loading ? (
            m.candidate_loading()
          ) : (
            m.atlas_progress_unavailable()
          )}
        </h2>
        {current.status === 'error' ? (
          <Button type="button" className={action} variant="outline" size="sm" onClick={current.retry}>
            {m.library_progress_retry()}
          </Button>
        ) : null}
      </div>
      <ul className="divide-y">
        {runs.map((run) => (
          <RunRow
            key={run.id}
            run={run}
            session={session}
            href={address(run)}
            location={resume || (source && map) ? { detail, map } : undefined}
          />
        ))}
      </ul>
    </section>
  );
}

function Directory({ session }: { session: ProgressSession }) {
  const { runs } = session.book.local;
  const groups = Map.groupBy(runs, (run) => run.atlasId);
  const { start, controls } = usePage(groups.size);
  return (
    <>
      <div className="min-w-0 space-y-2">
        <p className="text-sm font-medium">{storageLabel(session)}</p>
        <SyncControls session={session} library />
        <ProgressStatus {...session} />
      </div>
      {!runs.length ? <p role="status">{m.atlas_progress_empty()}</p> : null}
      <div>
        {Array.from(groups)
          .slice(start, start + pageSize)
          .map(([atlasId, group]) => (
            <Scope key={atlasId} atlasId={atlasId} runs={group} session={session} />
          ))}
      </div>
      {controls}
    </>
  );
}

export function ExplorationGalleryLink() {
  const origin = useGalleryReturn('exploration');
  return (
    <a className={links} href={origin?.href ?? atlasListHref()} onClick={origin?.back}>
      {origin?.scope === 'mine'
        ? m.atlas_gallery_mine()
        : origin?.scope === 'realm'
          ? m.atlas_gallery_realm()
          : m.atlas_gallery_title()}
    </a>
  );
}

export function ExplorationLibrary() {
  const viewer = useAtlasSession();
  const session = useProgressSession(!!viewer.reader);
  return (
    <article className="container mx-auto min-w-0 max-w-4xl space-y-5 px-4 py-8 wrap-anywhere">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <PageHeading>{m.atlas_entry_exploration()}</PageHeading>
        {session?.store.account ? <LibraryLinks /> : null}
        <ExplorationGalleryLink />
      </header>
      {session ? (
        <Directory key={session.identity} session={session} />
      ) : (
        <p role="status">{viewer.ready ? m.atlas_progress_guest_help() : m.candidate_loading()}</p>
      )}
    </article>
  );
}

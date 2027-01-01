import type { SubjectMap } from '@rezics/document';
import { explorationPost, type AtlasDetail } from '@rezics/document/atlas';
import { Button } from '@rezics/ui/shadcn/button';
import { useMemo, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { markerHref } from '../threads/subject-boards/map-reading';
import { atlasHref } from './address';
import { markLocations, visibleLocation } from './exploration-locations';
import { action, links, type RunProps } from './progress-fields';
import { selectRun } from './progress-model';
import { useAtlasSource } from './sources';

export type LocationSource = { detail: AtlasDetail | null; map: SubjectMap | null | undefined };

export function ExplorationPlace({
  detail,
  map,
  session,
  run,
  target,
}: LocationSource & RunProps & { target: string }) {
  const [page, setPage] = useState(1);
  const choices = useMemo(() => (detail ? markLocations(detail.definition, target) : []), [detail, target]);
  const current = Math.min(page, choices.length);
  const choice = choices[current - 1];
  // Only read the selected occurrence. A shared target can span many drawings.
  const drawing = useAtlasSource(choice?.sheet.source ?? null);
  const post = explorationPost(run.atlasId);
  const source = post ? map : drawing.data?.map;
  const place = source && visibleLocation(source, choice?.marker ?? target);
  const href = !place
    ? null
    : post
      ? markerHref(post, place.index + 1, getLocale())
      : choice && detail
        ? atlasHref({
            id: detail.id,
            revision: detail.revision,
            sheet: choice.sheet.key,
            marker: place.marker.key,
            at: choice.at,
            ...(choice.branch ? { branch: choice.branch } : {}),
          })
        : null;
  return (
    <div className="space-y-1 border-s-2 ps-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center gap-x-3" aria-live="polite">
        {choice && detail && (
          <span>
            <bdi>{choice.sheet.title}</bdi> · <bdi>{detail.definition.calendar}</bdi> {choice.at}
            {choice.branch && (
              <>
                {' '}
                · <bdi>{choice.branch}</bdi>
              </>
            )}
          </span>
        )}
        {choice && (drawing.status === 'idle' || drawing.status === 'loading') ? (
          m.candidate_loading()
        ) : choice && drawing.status === 'error' ? (
          <Button type="button" variant="outline" size="sm" className={action} onClick={drawing.retry}>
            {m.library_progress_retry()}
          </Button>
        ) : href && place ? (
          <a
            href={href}
            className={links + ' underline'}
            onClick={(event) => {
              if (!session.store.edit(session.book, selectRun(session.book, run))) event.preventDefault();
            }}
          >
            {m.geography_view_map()}
            {place.marker.label && (
              <>
                {' '}
                · <bdi>{place.marker.label}</bdi>
              </>
            )}
          </a>
        ) : (
          <span className="text-muted-foreground">
            {choice && !source ? m.atlas_reader_unavailable() : m.atlas_reader_missing_marker()}
          </span>
        )}
      </div>
      {choices.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">{m.atlas_reader_sheets()}</span>
          <CataloguePageNavigation
            className="mx-0 w-auto py-0"
            page={current}
            pages={choices.length}
            labels={{
              navigation: m.atlas_reader_sheets(),
              previous: m.library_my_logs_previous(),
              next: m.library_my_logs_next(),
            }}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}

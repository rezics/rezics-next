import { Link } from '@tanstack/react-router';
import { SubjectOverviewReader } from '../../features/pages/subject-overview';
import { subjectFrame } from '../../features/pages/subject-frame-model';
import { subjectPageType } from '../../features/pages/subject-page-summary';
import { saveLinkFacts } from '../../library/save-link-target';
import { SubjectLibrarySlot, subjectSlotName } from '../../library/subject-slot-view';
import { shareCardPath } from '../../media/share-card';
import { catalogueCoverReport } from '../../moderation/cover-evidence';
import { m } from '../../paraglide/messages.js';
import type { Route } from './$id_.$slug';

/** The ordinary route's browser consumer, with its loader result kept at the existing BFF boundary. */
export function SubjectOverview({
  data,
  search,
}: {
  data: ReturnType<typeof Route.useLoaderData>;
  search: ReturnType<typeof Route.useSearch>;
}) {
  const { page } = data;
  const { undoKey } = search;
  return (
    <SubjectOverviewReader
      data={data}
      search={search}
      reportCover={catalogueCoverReport}
      posterPath={(share) => shareCardPath(share, 'poster')}
      renderFootprintUsage={(id) =>
        (subjectPageType(page) === 'schema:SoftwareApplication' || subjectPageType(page) === 'schema:ProductModel') && (
          <Link
            to="/my/footprints"
            search={subjectPageType(page) === 'schema:SoftwareApplication' ? { softwareId: id } : { deviceId: id }}
            className="inline-flex items-center rounded-md border px-3 py-2 text-sm"
          >
            {m.footprint_usage()}
          </Link>
        )
      }
      renderLibrarySlot={(subject, { edition, locale, library }) => (
        <SubjectLibrarySlot
          allowLike={subject.allowLike}
          editionFacts={edition ? saveLinkFacts(edition, locale) : undefined}
          {...(subject.type === 'schema:Book' || subject.type === 'schema:BookSeries'
            ? { presentation: 'book' as const }
            : { presentation: 'detail' as const })}
          subject={{
            id: subject.id,
            type: subject.type,
            ...subjectSlotName(subjectFrame(page, subject.locale), subject.locale),
          }}
          locale={subject.locale}
          documentLabels={data.documentLabels}
          data={
            library ?? {
              session: 'signed-out',
              csrfToken: null,
              entryAvailable: false,
              entry: null,
              publicCollections: null,
              publicCollectionsNext: null,
              collectionsLoaded: false,
              collections: null,
              labels: null,
            }
          }
          {...(library && undoKey ? { data: { ...library, labelUndoKey: undoKey } } : {})}
        />
      )}
    />
  );
}

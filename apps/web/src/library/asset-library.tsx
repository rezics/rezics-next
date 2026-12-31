import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, useSyncExternalStore } from 'react';
import { useOperationAdmission, Exposure } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { discoverySearchHref } from '../search/search-params';
import { browserObservation } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { PageHeading } from '../shell/page-heading';
import { AssetOffers } from '../economy/library-offers';
import { assetShelfHref, assetShelfTypes, isAssetShelf, type AssetShelfType } from './asset-shelf';
import { readAssetShelf } from './asset-shelf-read';
import { rowRatio, SubjectIdentity } from './subject-row';
import { TeamAssetEntry } from './team-asset-entry';
import { WishList } from './wish-list';

const names = {
  'rezics:CreativeAsset': m.rw_catalogue_asset,
  'rezics:AssetVersion': m.rw_catalogue_asset_version,
  'rezics:Package': m.rw_catalogue_package,
  'rezics:PackageRelease': m.rw_catalogue_package_release,
};
const control = buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' });
const simpleLink = 'text-sm text-primary underline-offset-4 hover:underline';

export function AssetLibrary({ locale, type }: { locale: string; type?: string | undefined }) {
  const session = useSession();
  const owner = browserObservation(useQueryClient());
  const snapshot = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const ready =
    snapshot.state === 'signed-in' && snapshot.observation.subject === session.subject && session.state === 'signed-in';
  const list = useOperationAdmission('collection.list', undefined, true);
  const members = useOperationAdmission('collection_member.list', undefined, true);
  return (
    <div data-slot="asset-library" className="mx-auto w-full max-w-6xl min-w-0 space-y-6">
      <header className="flex flex-wrap items-center gap-3 border-b pb-4">
        <PageHeading>{m.library_asset_library()}</PageHeading>
        <a className={control} href={'/' + locale + '/library'}>
          {m.library_heading()}
        </a>
        <Exposure operation="copy.list">
          <a className={control} href={'/' + locale + '/library/copies?kind=digital&status=owned'}>
            {m.library_asset_digital()}
          </a>
        </Exposure>
        <Exposure operation="collection.list">
          <a className={control} href={'/' + locale + '/library/collections'}>
            {m.library_nav_all_collections()}
          </a>
        </Exposure>
        {ready && <WishList locale={locale} viewer={snapshot.observation.subject} />}
      </header>
      {ready && session.csrfToken ? (
        <>
          <TeamAssetEntry key={snapshot.observation.id} locale={locale} viewer={snapshot.observation.subject} />
          <AssetOffers locale={locale} subjects={null} />
          <nav className="flex flex-wrap items-center gap-2" aria-label={m.library_shelf_filters()}>
            {[undefined, ...assetShelfTypes].map((item) => (
              <a
                key={item ?? 'all'}
                className={buttonVariants({
                  variant: type === item ? 'default' : 'outline',
                  size: 'sm',
                  className: 'ui-control-sm',
                })}
                aria-current={type === item ? 'page' : undefined}
                href={assetShelfHref(locale, item)}
              >
                {item ? names[item]() : m.rw_catalogue_assets()}
              </a>
            ))}
            <a
              className={simpleLink}
              href={
                isAssetShelf(type)
                  ? discoverySearchHref(locale, { query: '', type, sort: undefined, cursor: undefined, facets: {} })
                  : '/' + locale + '/assets'
              }
            >
              {m.library_browse()}
            </a>
          </nav>
          {type !== undefined && !isAssetShelf(type) ? (
            <p role="alert">{m.library_asset_unavailable_type()}</p>
          ) : list === 'available' && members === 'available' ? (
            <PersonalAssets
              key={JSON.stringify([snapshot.observation.id, locale, type])}
              viewer={snapshot.observation.subject}
              locale={locale}
              csrf={session.csrfToken}
              type={isAssetShelf(type) ? type : undefined}
            />
          ) : (
            <p role="status">
              {[list, members].includes('denied')
                ? m.library_collections_denied()
                : [list, members].includes('unavailable')
                  ? m.library_collections_unavailable()
                  : m.library_collections_preparing()}
            </p>
          )}
        </>
      ) : (
        <p role="status">
          {session.state === 'signed-out' ? m.library_collections_denied() : m.library_collections_preparing()}
        </p>
      )}
    </div>
  );
}

function PersonalAssets({
  viewer,
  csrf,
  locale,
  type,
}: {
  viewer: string;
  csrf: string;
  locale: string;
  type: AssetShelfType | undefined;
}) {
  const visit = useId();
  const [position, setPosition] = useState<{ collectionId: string; pages: CursorPage[] }>();
  const cursor = position?.pages.at(-1)?.cursor;
  const after = position && cursor ? { collectionId: position.collectionId, cursor } : undefined;
  const query = useQuery({
    queryKey: ['personal-assets', viewer, locale, type, visit, after],
    queryFn: ({ signal }) =>
      readAssetShelf({
        data: { expectedReader: viewer, expectedCredential: csrf, ...(type ? { type } : {}), ...after },
        headers: { 'X-CSRF-Token': csrf },
        signal,
      }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  });
  const data = query.isSuccess && query.fetchStatus === 'idle' ? query.data : null;
  if (data?.state !== 'ready')
    return (
      <div className="space-y-2">
        <p role="status">
          {data?.state === 'denied'
            ? m.library_collections_denied()
            : query.isFetching || data?.state === 'preparing'
              ? m.library_collections_preparing()
              : m.library_collections_unavailable()}
        </p>
        {!query.isFetching && (
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            {m.library_collections_retry()}
          </Button>
        )}
        {after && (
          <Button variant="ghost" size="sm" onClick={() => setPosition(undefined)}>
            {m.library_entries_first_page()}
          </Button>
        )}
      </div>
    );
  const ratio = rowRatio(data.subjects);
  const next = data.next;
  return (
    <section aria-label={m.rw_catalogue_assets()} className="space-y-4">
      {data.reset && <p role="status">{m.library_collections_cursor_reset()}</p>}
      {!data.subjects.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          {next || (after && !data.reset) ? m.library_asset_page_empty() : m.library_asset_empty()}
        </p>
      ) : (
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {data.subjects.map((subject) => (
            <li key={subject.id} className="min-w-0 border-b py-3">
              <SubjectIdentity subject={subject} ratio={ratio}>
                <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
                  {isAssetShelf(subject.type) && <span>{names[subject.type]()}</span>}
                  <Exposure operation="copy.list">
                    <a
                      className={simpleLink}
                      href={'/' + locale + '/library/copies?subjectId=' + encodeURIComponent(subject.id)}
                    >
                      {m.library_subject_your_copies()}
                    </a>
                  </Exposure>
                </span>
              </SubjectIdentity>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <VisitedPageNavigation
          section={m.rw_catalogue_assets()}
          locale={locale}
          {...cursorPageNavigation(
            data.reset || position?.collectionId !== data.collectionId ? firstCursorPage() : position.pages,
            next,
            (pages) => {
              setPosition(pages.at(-1)?.cursor ? { collectionId: data.collectionId, pages } : undefined);
            },
          )}
        />
        <Button size="sm" variant="ghost" onClick={() => void query.refetch()}>
          {m.economy_refresh()}
        </Button>
      </div>
    </section>
  );
}

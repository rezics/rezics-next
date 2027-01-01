import { MetaLine } from '@rezics/ui/meta-line';
import { ChevronRight } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { createContext, useCallback, useContext, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { SectionHeading } from '../../library/section-heading';
import { addAssetCues, assetLinkLabel } from './catalogue-list-context/assets';
import { editionCues } from './catalogue-list-context/editions';
import { CoverList } from './cover-list';
import { OverviewContext, type Item, type OverviewValue } from './overview-context';
import { pageText } from './shared';
import { typeListHref } from './type-list-model';
import { TypeListActionContext, TypeListContext, ZoneGeoClusterContext } from './type-list-context';
import { useTypeListProgress } from './type-list-progress';
import { PageReadState } from './page-read-state';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { nativeTypeListPage, type NativeTypeListPage } from './type-list-page-admission';
import { admittedCatalogueWorkId } from '../feed/home-work-library/catalogue';
import { CatalogueLibrarySignedIn, WorkLibraryAction } from '../feed/home-work-library/action';
import { PublicResultWindow } from '../../search/public-result-window';
import {
  TypeListMap,
  useTypeListMapAdmission,
  type TypeListMapReader,
  type TypeListMapRow,
  type ZoneTypeListClusterScope,
} from '../geography/type-list-map';
import { relationTargetHref } from './edition-work';

/** Preserve the native fallback only when it matches a title on this row. */
function typeListLabel(hit: NativeTypeListPage['subjects'][number], locale: string) {
  const summary = hit.summary?.label;
  const fallback =
    summary && typeof summary !== 'string' && hit.labels[summary.language] === summary.value
      ? summary.language
      : undefined;
  return pageText(hit.labels, locale, fallback);
}

function bookChoiceDetails(items: Item[], page: NativeTypeListPage, value: OverviewValue, mixed: boolean) {
  const choices = new Map<string, ReactNode>();
  const options = { locale: value.locale as never };
  // The same name on a Work and an Edition is resolved by their kinds. Compare like destinations only.
  for (const type of ['schema:Book', 'bf:Instance']) {
    const linked = items.filter((item, index) => item.type === type && page.subjects[index]!.catalogue.context.target);
    if (!linked.length) continue;
    const cues = editionCues(
      linked.map(({ id, label, summary }) => {
        const description = summary?.description;
        return {
          id,
          title: label.text || value.unlabelled,
          description: description?.language === (label.lang ?? value.locale) ? description.value : undefined,
        };
      }),
    );
    const kind =
      type === 'schema:Book' ? m.discovery_work_context_kind_work({}, options) : m.content_edition_heading({}, options);
    for (const [id, { cue, short }] of cues) {
      if (!mixed && !cue && !short) continue;
      choices.set(
        id,
        <span className="block font-normal text-muted-foreground">
          <span className="sr-only"> · </span>
          <MetaLine
            items={[
              mixed && <span lang={value.locale}>{kind}</span>,
              cue && <bdi>{cue}</bdi>,
              short && <bdi dir="ltr">{short}</bdi>,
            ]}
          />
        </span>,
      );
    }
  }
  return choices;
}

const controlClass = buttonVariants({ variant: 'link', size: 'sm', className: 'ui-control-sm text-start' });

/** Render the native window and its supplied public comparison context without hydrating its targets. */
export function TypeList({
  focusRef,
  directory: inDirectory = false,
  labelledByTab = false,
  ...props
}: Record<string, unknown> & { focusRef?: Ref<HTMLElement> | undefined }) {
  const value = useContext(OverviewContext);
  const { target, full, cursor, listHref, memberHref, wrapPreview, editionRows } = useContext(TypeListContext);
  const zoneGeoCluster = useContext(ZoneGeoClusterContext);
  const action = useContext(TypeListActionContext);
  const homeSignedIn = useContext(CatalogueLibrarySignedIn);
  const id = String(props.id);
  const isFull = full === id;
  const headingId = `${id}-title`;
  const slotHref = listHref ?? value?.listHref;
  const {
    section,
    page,
    progress,
    cursor: accepted,
  } = useTypeListProgress(
    value,
    props,
    slotHref || memberHref || value?.memberHref ? undefined : target,
    isFull ? cursor : undefined,
  );
  if (!value) return null;
  if (section && !section.ok && section.status === 204) return null;
  const title = pageText(props.title, value.locale);
  const options = { locale: value.locale as never };
  const fallbackRegionName = isFull && !title.text ? m.configured_list_recovery_pending({}, options) : undefined;
  const items: Item[] = (page?.subjects ?? []).map((hit) => {
    const label = typeListLabel(hit, value.locale);
    const workId =
      hit.catalogue.context.target && !memberHref && !value.memberHref && (homeSignedIn !== undefined || value.viewer)
        ? admittedCatalogueWorkId({ id: hit.id, summary: hit.summary })
        : undefined;
    const title = label.text || value.unlabelled;
    const href = relationTargetHref({ id: hit.id, label: title }, value.locale, value.context);
    return {
      id: hit.id,
      label,
      notes: [],
      gated: false,
      type: hit.type,
      ...(hit.summary !== null ? { summary: hit.summary } : {}),
      ...(workId
        ? {
            supportSlot: (
              <WorkLibraryAction
                subjectType={hit.type}
                signedIn={homeSignedIn ?? value.viewer?.state === 'account'}
                title={title}
                href={href}
                locale={value.locale}
              />
            ),
          }
        : {}),
    };
  });
  if (page && (memberHref || value.memberHref))
    addAssetCues(
      items.filter((_, index) => page.subjects[index]!.catalogue.context.target),
      value,
    );
  const choices =
    editionRows && page
      ? bookChoiceDetails(items, page, value, Array.isArray(props.types) && props.types.includes('schema:Book'))
      : undefined;
  const href =
    slotHref?.(id, isFull ? cursor : undefined) ??
    (target ? typeListHref(value.locale, target, id, isFull ? cursor : undefined) : undefined);
  const next = page?.next
    ? (slotHref?.(id, page.next) ?? (target ? typeListHref(value.locale, target, id, page.next) : undefined))
    : undefined;
  const seeAll = !isFull && page && href && href !== value.currentHref;
  const listAction = page && action?.(id);
  const repeatedHeading = labelledByTab && !isFull && !seeAll && !listAction;
  // The directory can present bare titles directly. Preserve every richer window and continuation.
  const directory =
    inDirectory === true &&
    !isFull &&
    !page?.next &&
    props.geo === undefined &&
    !!page?.subjects.length &&
    page.subjects.every(
      ({ summary, catalogue }) =>
        !summary?.cover && catalogue.context.state !== 'ready' && !Object.keys(catalogue.facts ?? {}).length,
    ) &&
    !items.some((item) => item.supportSlot);
  return (
    <section
      ref={focusRef}
      tabIndex={isFull ? -1 : undefined}
      data-slot="type-list"
      aria-labelledby={fallbackRegionName ? undefined : headingId}
      aria-label={fallbackRegionName}
      className={
        directory
          ? 'grid min-w-0 items-start gap-x-6 border-t border-border py-3 @2xl/directory:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] @2xl/directory:py-5'
          : inDirectory === true
            ? 'min-w-0 space-y-4 py-4'
            : 'min-w-0 space-y-4'
      }
    >
      <div className={repeatedHeading ? 'sr-only' : 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2'}>
        <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
          <ListHeading full={isFull} id={headingId} lang={title.lang}>
            {seeAll ? (
              <a
                data-slot="see-all"
                href={href}
                className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="min-w-0">{title.text || m.home_see_all({}, options)}</span>
                <ChevronRight className="size-5 shrink-0 rtl:rotate-180" aria-hidden="true" />
              </a>
            ) : (
              title.text
            )}
          </ListHeading>
        </div>
        {listAction}
        {isFull && page && (
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {m.search_input_field_order({}, options)} ·{' '}
            {props.sort === 'name'
              ? m.release_search_sort_name({}, options)
              : props.sort === 'distance'
                ? m.search_sort_distance({}, options)
                : m.bd_canvas_collections({}, options)}
          </p>
        )}
      </div>
      {progress ? (
        progress
      ) : !page ? (
        <PageReadState
          key={JSON.stringify(section)}
          failure={section && !section.ok ? section : {}}
          locale={value.locale}
          {...(!isFull && !inDirectory && target && 'route' in target && target.route === '/' && title.text
            ? { label: m.home_catalogue_retry({ name: title.text }, options) }
            : {})}
          {...(target && !slotHref ? { href: typeListHref(value.locale, target, id, accepted) } : href ? { href } : {})}
        />
      ) : directory ? (
        <ul className="grid min-w-0 gap-x-6 @xl/directory:grid-cols-2 @4xl/directory:grid-cols-3">
          {items.map(({ id, label }, index) => {
            const title = label.text || value.unlabelled;
            return (
              <li key={id} className="min-w-0 py-0.5">
                {page.subjects[index]?.catalogue.context.target ? (
                  <value.link
                    lang={label.lang}
                    href={relationTargetHref({ id, label: title }, value.locale, value.context)}
                    className="flex min-h-11 items-center rounded-sm py-2 text-base font-medium wrap-anywhere text-destination hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {title}
                  </value.link>
                ) : (
                  <span lang={label.lang} className="flex min-h-11 items-center py-2 wrap-anywhere">
                    {title}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <TypeListWindow
          page={page}
          items={items}
          value={value}
          label={title.text}
          headingLevel={isFull ? 2 : 3}
          preview={!isFull && !wrapPreview && props.paged !== true}
          fixedDensity={!!wrapPreview}
          compactRows={!!editionRows}
          nextHref={next}
          nextLabel={m.library_next_page({}, options)}
          mapSourceKey={
            props.geo === undefined
              ? undefined
              : JSON.stringify([id, target, accepted, section?.ok && section.read, zoneGeoCluster])
          }
          clusterScope={props.geo !== undefined && zoneGeoCluster ? { ...zoneGeoCluster, node: id } : undefined}
          {...(memberHref || value.memberHref
            ? {
                itemVisit: (item) => {
                  const linkLabel = assetLinkLabel(item, value);
                  return {
                    href: (memberHref ?? value.memberHref)!({ id: item.id, label: item.label.text }),
                    titleDetail: choices?.get(item.id),
                    ...(linkLabel ? { linkLabel } : {}),
                  };
                },
              }
            : {})}
        />
      )}
    </section>
  );
}

function ListHeading({ full, ...props }: import('react').ComponentProps<typeof SectionHeading> & { full: boolean }) {
  return full ? <PageHeading {...props} /> : <SectionHeading {...props} />;
}

export type ZoneDestinations = {
  zoneId: string;
  locale: string;
  route: string;
  list?: string;
  cursor?: string;
};

export const ZoneDestinationsContext = createContext<ZoneDestinations | null>(null);

function zoneRouteHref(locale: string, zoneId: string, route = '', cursor?: string, list?: string): string {
  const suffix = route ? `/${route.split('/').map(encodeURIComponent).join('/')}` : '';
  const path = `/${encodeURIComponent(locale)}/zones/${encodeURIComponent(zoneId)}${suffix}`;
  const params = new URLSearchParams();
  if (list) params.set('list', list);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

function zoneSubjectHref(locale: string, zoneId: string, subjectId: string, view?: string): string {
  const base = `/${encodeURIComponent(locale)}/zones/${encodeURIComponent(zoneId)}/subjects/${encodeURIComponent(subjectId)}`;
  return view && view !== 'overview' ? `${base}/${encodeURIComponent(view)}` : base;
}

/** Configured TypeLists stay on the Zone route and open exact Zone subject destinations. */
export function ZoneTypeList(props: Record<string, unknown>) {
  const value = useContext(OverviewContext);
  const destinations = useContext(ZoneDestinationsContext);
  const homeSignedIn = useContext(CatalogueLibrarySignedIn);
  const id = String(props.id);
  const section = value?.sections.get(id);
  const retryWaiting = useRetryWait(section && !section.ok ? section.retryAt : undefined);
  if (!value || !destinations) return null;
  if (section && !section.ok && section.status === 204) return null;
  const title = pageText(props.title, value.locale);
  const options = { locale: value.locale as never };
  const page = section?.ok ? nativeTypeListPage(section.read, section.body, props) : undefined;
  const full = destinations.list === id;
  const items: Item[] = (page?.subjects ?? []).map((hit) => {
    const label = typeListLabel(hit, value.locale);
    const workId =
      homeSignedIn !== undefined ? admittedCatalogueWorkId({ id: hit.id, summary: hit.summary }) : undefined;
    const href = zoneSubjectHref(destinations.locale, destinations.zoneId, hit.id);
    return {
      id: hit.id,
      label,
      notes: [],
      gated: false,
      type: hit.type,
      href,
      ...(hit.summary !== null ? { summary: hit.summary } : {}),
      ...(workId
        ? {
            supportSlot: (
              <WorkLibraryAction
                subjectType={hit.type}
                signedIn={homeSignedIn === true}
                title={label.text || value.unlabelled}
                href={href}
                locale={value.locale}
              />
            ),
          }
        : {}),
    };
  });
  const listHref = zoneRouteHref(destinations.locale, destinations.zoneId, destinations.route, undefined, id);
  const next =
    page?.next !== null && page?.next !== undefined
      ? zoneRouteHref(destinations.locale, destinations.zoneId, destinations.route, page.next, id)
      : undefined;
  return (
    <section data-slot="type-list" data-zone-type-list className="min-w-0 space-y-4" aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
          <ListHeading full={full} id={`${id}-title`} lang={title.lang}>
            {title.text}
          </ListHeading>
        </div>
        {!full && next && listHref !== value.currentHref && (
          <a data-slot="see-all" href={listHref} className={controlClass}>
            {m.home_see_all({}, options)}
          </a>
        )}
      </div>
      {!page ? (
        <p role="alert" className="[overflow-wrap:anywhere]">
          {m.subject_section_failed({}, options)}{' '}
          {retryWaiting ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              disabled
              className={`${controlClass} disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {m.subject_section_retry({}, options)}
            </Button>
          ) : (
            <a href={listHref} className={controlClass}>
              {m.subject_section_retry({}, options)}
            </a>
          )}
        </p>
      ) : (
        <TypeListWindow
          page={page}
          items={items}
          value={value}
          label={title.text}
          headingLevel={full ? 2 : 3}
          preview={!full && props.paged !== true}
          nextHref={next}
          mapSourceKey={
            props.geo === undefined ? undefined : JSON.stringify([id, destinations, section?.ok && section.read])
          }
        />
      )}
    </section>
  );
}

type TypeListResultProps = Pick<
  ComponentProps<typeof CoverList>,
  'items' | 'label' | 'preview' | 'fixedDensity' | 'itemVisit' | 'compactRows'
> & {
  value: OverviewValue;
  page: NativeTypeListPage;
  headingLevel: 2 | 3;
  nextHref: string | undefined;
  nextLabel?: string;
};

type GeographicWindowProps = TypeListResultProps & { clusterScope?: ZoneTypeListClusterScope | undefined };

function TypeListWindow({
  mapSourceKey,
  clusterScope,
  ...props
}: GeographicWindowProps & { mapSourceKey: string | undefined }) {
  return mapSourceKey === undefined ? (
    <TypeListResults {...props} />
  ) : (
    <GeographicTypeListWindow {...props} mapSourceKey={mapSourceKey} clusterScope={clusterScope} />
  );
}

function GeographicTypeListWindow({ mapSourceKey, ...props }: GeographicWindowProps & { mapSourceKey: string }) {
  const { value } = props;
  const reader = useTypeListMapAdmission(value.cacheReader);
  const options = { locale: value.locale as never };
  if (reader.state !== 'ready') {
    const message =
      reader.state === 'unknown'
        ? m.access_loading({}, options)
        : reader.state === 'unavailable'
          ? m.geography_access_unavailable({}, options)
          : m.geography_access_denied({}, options);
    return <p role="status">{message}</p>;
  }
  return (
    <CurrentGeographicTypeList
      key={JSON.stringify([reader.subject, reader.revision, mapSourceKey, value.releaseDigest, value.currentHref])}
      {...props}
      reader={reader}
    />
  );
}

function CurrentGeographicTypeList({
  reader,
  clusterScope,
  ...props
}: GeographicWindowProps & { reader: TypeListMapReader }) {
  const { page, value } = props;
  const [denied, setDenied] = useState(false);
  const onDenied = useCallback(() => setDenied(true), []);
  if (denied || !reader.isCurrent())
    return <p role="status">{m.geography_access_denied({}, { locale: value.locale as never })}</p>;

  const rows: TypeListMapRow[] = page.subjects.flatMap(({ id, type, geo }, index) => {
    const item = props.items[index];
    if (!geo || !item || item.id !== id) return [];
    const label = item.label.text || value.unlabelled;
    const href =
      props.itemVisit?.(item)?.href ?? item.href ?? relationTargetHref({ id, label }, value.locale, value.context);
    return [{ subjectId: id, versionId: geo.versionId, type, label, href }];
  });
  return (
    <TypeListResults
      {...props}
      map={
        rows.length > 0 &&
        rows.length === page.subjects.length && (
          <TypeListMap
            key={JSON.stringify(rows)}
            locale={value.locale}
            rows={rows}
            reader={reader}
            onDenied={onDenied}
            clusterScope={clusterScope}
          />
        )
      }
    />
  );
}

function TypeListResults({
  page,
  nextHref,
  nextLabel,
  map,
  ...presentation
}: TypeListResultProps & { map?: ReactNode }) {
  const options = { locale: presentation.value.locale as never };
  return (
    <PublicResultWindow
      locale={presentation.value.locale}
      headingLevel={presentation.headingLevel}
      state={
        presentation.items.length
          ? {
              kind: 'results',
              rows: (
                <>
                  {map}
                  <CoverList
                    {...presentation}
                    memberCatalogue={Object.fromEntries(page.subjects.map((hit) => [hit.id, hit.catalogue]))}
                  />
                </>
              ),
            }
          : { kind: nextHref ? 'sparse' : 'empty' }
      }
      navigation={
        nextHref && (
          <a data-slot="next-page" href={nextHref} className={controlClass}>
            {nextLabel ?? m.library_more({}, options)}
          </a>
        )
      }
    />
  );
}

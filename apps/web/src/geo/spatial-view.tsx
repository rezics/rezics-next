import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ContentItem } from '@rezics/ui/content-item';
import { FileClockIcon, MessagesSquareIcon } from 'lucide-react';
import { GeoChoice, GeographyLink } from './controls';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { exactRevisionRoute } from '../threads/exact-revision-href';
import {
  spatialIdPattern,
  type SpatialAnnotation,
  type SpatialAnnotationSearch,
  type SpatialAnnotationsLoad,
} from './spatial-model';

type Filter = 'frame' | 'post' | 'discussion';
const filters = ['frame', 'post', 'discussion'] as const;

function filterLabel(filter: Filter) {
  if (filter === 'frame') return m.geo_annotations_frame();
  return filter === 'discussion' ? m.geo_annotations_discussion() : m.geo_annotations_post();
}

function SpatialAnnotationFilter({
  search,
  onSearch,
}: {
  search: SpatialAnnotationSearch;
  onSearch: (search: SpatialAnnotationSearch) => void;
}) {
  const inputId = useId();
  const [filter, setFilter] = useState<Filter>(search.sourceKind ?? 'frame');
  const [value, setValue] = useState(search.frameId ?? search.postId ?? '');
  return (
    <form
      className="grid min-w-0 items-end gap-3 @2xl:grid-cols-[minmax(10rem,0.7fr)_minmax(0,1.2fr)_auto]"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(filter === 'frame' ? { frameId: value } : { sourceKind: filter, postId: value });
      }}
    >
      <GeoChoice
        label={m.geo_annotations_filter()}
        options={filters}
        value={filter}
        describe={filterLabel}
        onChange={(next) => {
          if (next !== filter) {
            setFilter(next);
            setValue('');
          }
        }}
      />
      <div className="min-w-0 space-y-1.5">
        <label className="block text-sm font-medium" htmlFor={inputId}>
          {m.geo_annotations_identifier({ kind: filterLabel(filter === 'frame' ? 'frame' : 'post') })}
        </label>
        <Input
          id={inputId}
          aria-describedby={filter === 'discussion' ? inputId + '-help' : undefined}
          className="h-10 font-mono text-sm"
          autoComplete="off"
          spellCheck={false}
          required
          pattern={spatialIdPattern}
          maxLength={36}
          value={value}
          onChange={({ currentTarget }) => setValue(currentTarget.value.trim().toLowerCase())}
        />
      </div>
      <Button type="submit" size="lg">
        {m.search_submit()}
      </Button>
      {filter === 'discussion' && (
        <p className="col-span-full text-sm text-muted-foreground" id={inputId + '-help'}>
          {m.rw_geography_opening()}
        </p>
      )}
    </form>
  );
}

function scopeLabel(scope: SpatialAnnotation['frame']['scope']) {
  if (scope === 'realm') return m.own_media_container_realm();
  return scope === 'private' ? m.library_visibility_private() : m.library_visibility_public();
}

function SpatialAnnotationRow({ item }: { item: SpatialAnnotation }) {
  const { source, frame, anchor } = item;
  return (
    <ContentItem
      title={source.label ?? filterLabel(source.kind)}
      context={
        <span>
          {scopeLabel(frame.scope)} ·{' '}
          {frame.definition.kind === 'earth' ? m.geo_annotations_earth() : m.geo_annotations_cartesian()}
        </span>
      }
      preview={<p className="max-w-prose whitespace-pre-wrap wrap-anywhere">{anchor.description}</p>}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            {...exactRevisionRoute(source)}
            preload={false}
            className={buttonVariants({
              variant: 'outline',
              size: 'sm',
              className: 'min-h-10 h-auto max-w-full whitespace-normal',
            })}
          >
            <FileClockIcon aria-hidden="true" />
            {m.geo_annotations_open_revision()}
          </Link>
          <Link
            to="/threads/$id"
            params={{ id: source.threadId }}
            search={{ post: source.postId }}
            hash={`post-${source.postId}`}
            preload={false}
            className={buttonVariants({
              variant: 'ghost',
              size: 'sm',
              className: 'min-h-10 h-auto max-w-full whitespace-normal',
            })}
          >
            <MessagesSquareIcon aria-hidden="true" />
            {m.geo_annotations_open_discussion()}
          </Link>
        </div>
      }
    />
  );
}

export function SpatialAnnotationsView({
  load,
  search,
  onSearch,
  retry,
}: {
  load: SpatialAnnotationsLoad;
  search: SpatialAnnotationSearch;
  onSearch: (search: SpatialAnnotationSearch) => void;
  retry: () => void;
}) {
  const { cursor: continuation, ...filter } = search;
  const page = load.kind === 'ready' ? load.page : null;
  const canRestart = continuation && (page !== null || load.kind === 'unavailable');
  const pageLink = buttonVariants({ variant: 'outline' });
  const status =
    load.kind === 'loading'
      ? m.access_loading()
      : load.kind === 'denied'
        ? m.geo_annotations_denied()
        : load.kind === 'unavailable'
          ? m.geo_annotations_unavailable()
          : page === null
            ? undefined
            : page.items.length === 0
              ? m.geo_annotations_empty()
              : undefined;
  return (
    <section className="@container mx-auto w-full min-w-0 max-w-5xl space-y-5 pb-8 wrap-anywhere">
      <header className="space-y-2">
        <GeographyLink />
        <PageHeading>{m.geo_annotations_title()}</PageHeading>
        {load.kind === 'ready' && page === null && (
          <p className="text-sm text-muted-foreground">{m.geo_annotations_start()}</p>
        )}
      </header>
      {load.kind === 'ready' && (
        <SpatialAnnotationFilter
          key={JSON.stringify([search.frameId, search.sourceKind, search.postId])}
          search={search}
          onSearch={onSearch}
        />
      )}
      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {(load.kind === 'denied' || load.kind === 'unavailable') && (
        <Button type="button" variant="outline" onClick={retry}>
          {m.exact_revision_retry()}
        </Button>
      )}
      {page && page.items.length > 0 && (
        <ul role="list" className="divide-y border-y px-1">
          {page.items.map((item) => (
            <SpatialAnnotationRow key={item.binding.versionId} item={item} />
          ))}
        </ul>
      )}
      {(canRestart || page?.next) && (
        <nav aria-label={m.geo_annotations_title()} className="flex flex-wrap justify-between gap-2">
          {canRestart && (
            <Link to="/geo/annotations" search={filter} preload={false} className={pageLink}>
              {m.creator_offers_restart()}
            </Link>
          )}
          {page?.next && (
            <Link to="/geo/annotations" search={{ ...filter, cursor: page.next }} preload={false} className={pageLink}>
              {m.creator_editions_next()}
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}

import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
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
  const filterId = useId();
  const inputId = useId();
  const [filter, setFilter] = useState<Filter>(search.sourceKind ?? 'frame');
  const [value, setValue] = useState(search.frameId ?? search.postId ?? '');
  return (
    <form
      className="grid items-end gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(filter === 'frame' ? { frameId: value } : { sourceKind: filter, postId: value });
      }}
    >
      <div className="space-y-1.5">
        <label className="block text-sm font-medium" htmlFor={filterId}>
          {m.geo_annotations_filter()}
        </label>
        <NativeSelect
          id={filterId}
          value={filter}
          onChange={({ currentTarget }) => {
            const next = filters.find((kind) => kind === currentTarget.value);
            if (!next) return;
            setFilter(next);
            setValue('');
          }}
        >
          {filters.map((kind) => (
            <NativeSelectOption key={kind} value={kind}>
              {filterLabel(kind)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="min-w-0 space-y-1.5">
        <label className="block text-sm font-medium" htmlFor={inputId}>
          {m.geo_annotations_identifier({ kind: filterLabel(filter === 'frame' ? 'frame' : 'post') })}
        </label>
        <Input
          id={inputId}
          autoComplete="off"
          spellCheck={false}
          required
          pattern={spatialIdPattern}
          maxLength={36}
          value={value}
          onChange={({ currentTarget }) => setValue(currentTarget.value.trim().toLowerCase())}
        />
      </div>
      <Button type="submit">{m.search_submit()}</Button>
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
    <li className="min-w-0 space-y-2 py-4">
      <h2 className="text-base font-semibold wrap-anywhere">{source.label ?? filterLabel(source.kind)}</h2>
      <p className="text-sm text-muted-foreground wrap-anywhere">
        {scopeLabel(frame.scope)} ·{' '}
        {frame.definition.kind === 'earth' ? m.geo_annotations_earth() : m.geo_annotations_cartesian()}
      </p>
      <p className="text-sm wrap-anywhere">{anchor.description}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link
          {...exactRevisionRoute(source)}
          preload={false}
          className="font-medium text-primary underline underline-offset-4"
        >
          {m.geo_annotations_open_revision()}
        </Link>
        <Link
          to="/threads/$id"
          params={{ id: source.threadId }}
          search={{ post: source.postId }}
          hash={`post-${source.postId}`}
          preload={false}
          className="font-medium text-primary underline underline-offset-4"
        >
          {m.geo_annotations_open_discussion()}
        </Link>
      </div>
    </li>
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
            ? m.geo_annotations_start()
            : page.items.length === 0
              ? m.geo_annotations_empty()
              : undefined;
  return (
    <section className="mx-auto w-full min-w-0 max-w-4xl space-y-5 pb-8">
      <PageHeading>{m.geo_annotations_title()}</PageHeading>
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
        <ul role="list" className="divide-y divide-border">
          {page.items.map((item) => (
            <SpatialAnnotationRow key={item.binding.versionId} item={item} />
          ))}
        </ul>
      )}
      {(canRestart || page?.next) && (
        <nav aria-label={m.geo_annotations_title()} className="flex flex-wrap gap-2">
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

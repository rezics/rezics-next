import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ContentItem } from '@rezics/ui/content-item';
import { GeoChoice, GeographyLink } from './controls';
import { Link } from '@tanstack/react-router';
import { ResourceIdentifier } from '../resource-identifier';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { exactRevisionRoute } from '../threads/exact-revision-href';
import {
  annotationTarget,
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
  named,
  onSearch,
}: {
  search: SpatialAnnotationSearch;
  named: boolean;
  onSearch: (search: SpatialAnnotationSearch) => void;
}) {
  const inputId = useId();
  const [filter, setFilter] = useState<Filter>(search.sourceKind ?? 'frame');
  const [value, setValue] = useState('');
  const [editing, edit] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const current = search.frameId ?? search.postId;
  if (current && !editing) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm text-muted-foreground">{filterLabel(filter)}</span>
        {!named && <ResourceIdentifier value={current} label={filterLabel(filter)} />}
        <Button type="button" variant="outline" className="ui-control" onClick={() => edit(true)}>
          {m.geo_annotations_change()}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="grid min-w-0 items-end gap-3 @2xl:grid-cols-[minmax(10rem,0.7fr)_minmax(0,1.2fr)_auto]"
      onSubmit={(event) => {
        event.preventDefault();
        const id = annotationTarget(value, filter, location.origin);
        if (!id) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        edit(false);
        setValue('');
        onSearch(filter === 'frame' ? { frameId: id } : { sourceKind: filter, postId: id });
      }}
    >
      <GeoChoice
        label={m.geo_annotations_filter()}
        options={filters}
        value={filter}
        describe={filterLabel}
        onChange={(next) => {
          if (next !== filter) {
            setInvalid(false);
            setFilter(next);
            setValue('');
          }
        }}
      />
      <div className="min-w-0 space-y-1.5">
        <label className="block text-sm font-medium" htmlFor={inputId}>
          {m.geo_annotations_link({ kind: filterLabel(filter === 'frame' ? 'frame' : 'post') })}
        </label>
        <Input
          id={inputId}
          aria-describedby={filter === 'discussion' ? inputId + '-help' : undefined}
          className="text-sm"
          autoComplete="off"
          spellCheck={false}
          required
          aria-invalid={invalid}
          maxLength={8192}
          autoFocus={editing}
          value={value}
          onChange={({ currentTarget }) => {
            setInvalid(false);
            setValue(currentTarget.value);
          }}
        />
      </div>
      <div className="flex gap-2">
        <Button className="ui-control-lg" type="submit" size="lg">
          {m.search_submit()}
        </Button>
        {current && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setFilter(search.sourceKind ?? 'frame');
              setValue('');
              setInvalid(false);
              edit(false);
            }}
          >
            {m.action_cancel()}
          </Button>
        )}
      </div>
      {invalid && (
        <p role="alert" className="col-span-full text-sm text-destructive">
          {m.geo_annotations_bad_link()}
        </p>
      )}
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
      title={source.label?.trim() || filterLabel(source.kind)}
      context={
        <span>
          {scopeLabel(frame.scope)} ·{' '}
          {frame.definition.kind === 'earth' ? m.geo_annotations_earth() : m.geo_annotations_cartesian()}
        </span>
      }
      preview={
        anchor.description.trim() ? (
          <p className="max-w-prose whitespace-pre-wrap wrap-anywhere">{anchor.description}</p>
        ) : null
      }
      actions={
        <div className="flex flex-wrap gap-x-4 text-sm font-medium underline-offset-4">
          <Link {...exactRevisionRoute(source)} preload={false} className="content-center min-h-10 underline">
            {m.geo_annotations_open_revision()}
          </Link>
          <Link
            to="/threads/$id"
            params={{ id: source.threadId }}
            search={{ post: source.postId }}
            hash={`post-${source.postId}`}
            preload={false}
            className="content-center min-h-10 underline"
          >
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
  const pageLink = buttonVariants({ variant: 'outline', className: 'ui-control' });
  const status =
    load.kind === 'loading'
      ? m.access_loading()
      : load.kind === 'denied'
        ? m.geo_annotations_denied()
        : load.kind === 'unavailable'
          ? m.geo_annotations_unavailable()
          : page?.items.length === 0
            ? m.geo_annotations_empty()
            : undefined;
  return (
    <section className="@container mx-auto w-full min-w-0 max-w-5xl space-y-5 pb-8 wrap-anywhere">
      <header className="space-y-2">
        <GeographyLink />
        <PageHeading>{m.geo_annotations_title()}</PageHeading>
      </header>
      {load.kind === 'ready' && (
        <SpatialAnnotationFilter
          key={JSON.stringify([search.frameId, search.sourceKind, search.postId])}
          search={search}
          named={
            !!page?.items.some(
              (row) =>
                row.source.postId === search.postId &&
                row.source.kind === search.sourceKind &&
                row.source.label?.trim(),
            )
          }
          onSearch={onSearch}
        />
      )}
      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {(load.kind === 'denied' || load.kind === 'unavailable') && (
        <Button className="ui-control" type="button" variant="outline" onClick={retry}>
          {load.kind === 'denied' ? m.geography_check_access() : m.geography_retry()}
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
              {m.av_first_page()}
            </Link>
          )}
          {page?.next && (
            <Link to="/geo/annotations" search={{ ...filter, cursor: page.next }} preload={false} className={pageLink}>
              {m.geography_next()}
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}

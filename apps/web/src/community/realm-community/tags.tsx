import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useLocation } from '@tanstack/react-router';
import { Tag } from 'lucide-react';
import { createContext, useContext, useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { boardRequestHref } from '../../threads/board-navigation';
import { threadLocation } from '../../threads/thread-href';
import type { RealmHome } from '../space';
import { realmViewHref, realmVisit } from './views';

export type RealmCommunityTag = Readonly<{
  id: string;
  name: string;
  href?: string;
  topicCount?: number;
}>;

type TagDirectoryState = { kind: 'unavailable' } | { kind: 'ready'; tags: readonly RealmCommunityTag[] };

type RealmTaggedDiscussion = Readonly<{ id: string; title: string | null; boardId: string }>;

export type RealmTagDirectoryObservation = Readonly<{
  realmId: string;
  tags: readonly Readonly<{
    id: string;
    name: string;
    discussions: readonly RealmTaggedDiscussion[];
  }>[];
}>;

export const RealmTagDirectoryObservationContext = createContext<RealmTagDirectoryObservation | null>(null);

export function RealmCommunityTagsDirectory({
  state,
  locale = getLocale(),
  selectedId,
}: {
  state: TagDirectoryState;
  locale?: Locale;
  selectedId?: string | undefined;
}) {
  const headingId = useId();
  const [sort, setSort] = useState<'name' | 'count'>('count');
  const options = { locale };
  const tags = state.kind === 'ready' ? state.tags : [];
  const countSortable = tags.length > 1 && tags.every((tag) => tag.topicCount !== undefined);
  const currentSort = countSortable ? sort : 'name';
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const numberFormat = new Intl.NumberFormat(locale);
  const sorted = [...tags].sort((first, second) => {
    if (currentSort === 'count' && first.topicCount !== undefined && second.topicCount !== undefined) {
      const byCount = second.topicCount - first.topicCount;
      if (byCount !== 0) return byCount;
    }
    return collator.compare(first.name, second.name);
  });
  return (
    <section aria-labelledby={headingId} className="min-w-0" data-slot="realm-tags-directory">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border pb-3">
        <h2 id={headingId} className="font-heading text-xl font-semibold">
          {m.subject_tags({}, options)}
        </h2>
        {countSortable ? (
          <ToggleGroup
            aria-label={m.search_sort_label({}, options)}
            size="sm"
            value={[currentSort]}
            onValueChange={([next]) => {
              if (next === 'name' || next === 'count') setSort(next);
            }}
          >
            <ToggleGroupItem value="count">{m.realm_tags_sort_count({}, options)}</ToggleGroupItem>
            <ToggleGroupItem value="name">{m.release_search_sort_name({}, options)}</ToggleGroupItem>
          </ToggleGroup>
        ) : null}
      </div>
      {sorted.length ? (
        <ul role="list" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,12rem),1fr))] gap-x-6 gap-y-1 py-3">
          {sorted.map((tag) => {
            const count = tag.topicCount === undefined ? undefined : numberFormat.format(tag.topicCount);
            return (
              <li key={tag.id} className="flex min-w-0 items-center gap-2 py-1">
                <Tag aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                {tag.href ? (
                  <a
                    href={tag.href}
                    aria-current={selectedId === tag.id ? 'true' : undefined}
                    className="flex min-h-8 min-w-0 items-center rounded-sm text-sm font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 aria-[current=true]:underline"
                  >
                    {tag.name}
                  </a>
                ) : (
                  <span className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{tag.name}</span>
                )}
                {count !== undefined ? (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    <span aria-hidden="true">{count}</span>
                    <span className="sr-only">{m.realm_tags_topic_count({ count }, options)}</span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p role="status" className="py-5 text-sm text-muted-foreground">
          {state.kind === 'unavailable' ? m.realm_tags_unavailable({}, options) : m.realm_tags_empty({}, options)}
        </p>
      )}
    </section>
  );
}

function ObservedRealmTags({ observation }: { observation: RealmTagDirectoryObservation }) {
  const headingId = useId();
  const { publicHref, search } = useLocation();
  const { path } = realmVisit(publicHref);
  const tagsHref = realmViewHref(path, 'tags');
  const locale = getLocale();
  const selected = observation.tags.find((tag) => tag.id === (search as Record<string, unknown>).tag);
  const tags = observation.tags.map(({ id, name, discussions }) => ({
    id,
    name,
    href: `${tagsHref}&${new URLSearchParams({ tag: id })}`,
    topicCount: discussions.length,
  }));
  return (
    <>
      <RealmCommunityTagsDirectory state={{ kind: 'ready', tags }} locale={locale} selectedId={selected?.id} />
      {selected ? (
        <section aria-labelledby={headingId} className="min-w-0">
          <h2 id={headingId} className="border-b border-border pb-3 text-lg font-semibold">
            {selected.name}
          </h2>
          {selected.discussions.length ? (
            <ul role="list" className="divide-y divide-border">
              {selected.discussions.map((discussion) => {
                const board = boardRequestHref(locale, discussion.boardId, { returnTo: path });
                const href = threadLocation(locale, discussion, undefined, undefined, undefined, board);
                return (
                  <li key={discussion.id} className="py-2">
                    <a
                      href={href}
                      className="inline-flex min-h-8 items-center rounded-sm text-sm font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                    >
                      {discussion.title ?? m.threads_untitled()}
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p role="status" className="py-5 text-sm text-muted-foreground">
              {m.subject_threads_empty()}
            </p>
          )}
        </section>
      ) : null}
    </>
  );
}

export function RealmCommunityTags({ realm }: { realm: RealmHome }) {
  // Home has no scoped tag observation. Publication summaries carry type and label, but no tag associations.
  const observation = useContext(RealmTagDirectoryObservationContext);
  return observation?.realmId === realm.id ? (
    <ObservedRealmTags key={realm.id} observation={observation} />
  ) : (
    <RealmCommunityTagsDirectory key={realm.id} state={{ kind: 'unavailable' }} />
  );
}

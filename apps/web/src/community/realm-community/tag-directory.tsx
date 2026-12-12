import type { RealmThreadTagPage } from '@rezics/client';
import { ListRow } from '@rezics/ui/list-row';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowRight, ChevronsLeft, Hash } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { useTagFilter } from './tag-filter';
import { selectTag, tagsHref, type RealmTagAddress } from './tag-address';

export const tagPaging = cn(
  buttonVariants({ variant: 'outline' }),
  'h-auto min-h-11 max-w-full scroll-my-28 py-2 whitespace-normal',
);

export function TagDirectory({
  page,
  path,
  address,
  locale,
}: {
  page: RealmThreadTagPage;
  path: string;
  address: RealmTagAddress;
  locale: string;
}) {
  const heading = useId();
  const numbers = new Intl.NumberFormat(locale);
  const { matches, control } = useTagFilter(page.tags, (tag) => tag.name, m.realm_tags_filter_names(), locale);
  const { tagCursor, ...requested } = address;
  const selection = page.selection ? requested : {};
  return (
    <section aria-labelledby={heading} className="@container/tags min-w-0 space-y-4" data-slot="realm-tags-directory">
      <div className="space-y-1">
        <h2
          id={heading}
          tabIndex={-1}
          data-history-return-heading
          data-discovery-heading="tags"
          className="scroll-my-28 rounded-sm font-heading text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.subject_tags()}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{m.rw_discover_tags()}</p>
      </div>
      {control}
      {matches.length ? (
        <ul
          role="list"
          className="grid min-w-0 grid-cols-1 gap-x-10 @min-[24rem]/tags:gap-y-1 @min-[48rem]/tags:grid-cols-2"
        >
          {matches.map(({ id, name, minimumTopicCount }) => {
            const selected = page.selection?.id === id;
            const label = `${heading}-${id}`;
            return (
              <ListRow key={id} className="min-w-0">
                <a
                  href={tagsHref(path, selected ? address : selectTag(address, id))}
                  data-discovery-heading={`tag-${id}`}
                  aria-current={selected ? 'true' : undefined}
                  data-history-return-key={`tag-${id}`}
                  data-discovery-focus="results"
                  aria-labelledby={label}
                  aria-describedby={minimumTopicCount ? `${label}-count` : undefined}
                  className="flex h-full min-h-11 min-w-0 scroll-my-28 @min-[24rem]/tags:min-h-14 items-center gap-3 rounded-lg px-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground"
                >
                  <Hash aria-hidden="true" className={cn('size-5 shrink-0', !selected && 'text-muted-foreground')} />
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <bdi
                      id={label}
                      className={cn(
                        'min-w-0 text-base leading-snug font-medium wrap-anywhere',
                        selected && 'font-semibold underline underline-offset-4',
                      )}
                    >
                      {name}
                    </bdi>
                    {minimumTopicCount !== undefined ? (
                      <span id={`${label}-count`} className="text-sm text-muted-foreground tabular-nums">
                        {minimumTopicCount === 1
                          ? m.rw_discover_one_topic()
                          : m.realm_tags_minimum_topic_count({ count: numbers.format(minimumTopicCount) })}
                      </span>
                    ) : null}
                  </span>
                </a>
              </ListRow>
            );
          })}
        </ul>
      ) : !page.tags.length ? (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          {m.rw_discovery_qa_empty()}
        </p>
      ) : null}
      {tagCursor || page.nextTagCursor ? (
        <nav
          aria-label={m.subject_tags()}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 @min-[24rem]/tags:pt-4"
        >
          {tagCursor ? (
            <a
              className={tagPaging}
              data-history-return-key="tags-start"
              data-discovery-focus="tags"
              href={tagsHref(path, selection)}
            >
              <ChevronsLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
              {m.rw_discovery_qa_first()}
            </a>
          ) : null}
          {page.nextTagCursor ? (
            <a
              className={cn(tagPaging, 'ms-auto')}
              data-history-return-key="tags-next"
              data-discovery-focus="tags"
              href={tagsHref(path, { ...selection, tagCursor: page.nextTagCursor })}
            >
              {m.rw_discovery_qa_next()}
              <ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" />
            </a>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

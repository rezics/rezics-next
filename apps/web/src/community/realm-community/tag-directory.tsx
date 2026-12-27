import type { RealmThreadTagPage } from '@rezics/client';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowRight, ChevronsLeft, Hash, Search } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { type DirectoryFilter, useTagLookup } from './tag-concept-lookup';
import { selectTag, tagsHref, type RealmTagAddress } from './tag-address';

export const tagPaging = cn(buttonVariants({ variant: 'outline' }), 'ui-control scroll-my-28');

type DirectoryProps = {
  page: RealmThreadTagPage;
  path: string;
  address: RealmTagAddress;
  locale: string;
  previous?: string | undefined;
  current: () => boolean;
  filter?: DirectoryFilter;
};

export function TagDirectory(props: DirectoryProps) {
  const windowKey = JSON.stringify([props.page.realmId, props.locale, tagsHref(props.path, props.address)]);
  return <DirectoryWindow key={windowKey} {...props} />;
}

function DirectoryWindow({ page, path, address, locale, previous, current, filter }: DirectoryProps) {
  const heading = useId();
  const scope = useId();
  const switchHint = useId();
  const numbers = new Intl.NumberFormat(locale);
  const { matches, control, text, enabled, pending, status, choices, find } = useTagLookup(
    page,
    locale,
    current,
    filter,
  );
  const { tagCursor, ...requested } = address;
  const selection = page.selection ? requested : {};
  return (
    <section aria-labelledby={heading} className="@container/tags min-w-0 space-y-3" data-slot="realm-tags-directory">
      <div className="space-y-1">
        <h2
          id={heading}
          tabIndex={-1}
          data-history-return-heading
          data-discovery-heading="tags"
          className="scroll-my-28 rounded-sm font-heading text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {page.selection ? m.realm_tags_switch() : m.subject_tags()}
        </h2>
        {page.selection ? (
          <p id={switchHint} className="max-w-prose text-sm leading-5 wrap-anywhere text-muted-foreground">
            {m.realm_tags_switch_hint({ name: page.selection.name })}
          </p>
        ) : !text ? (
          <p className="max-w-prose text-sm leading-5 text-muted-foreground">{m.rw_discover_tags()}</p>
        ) : null}
      </div>
      {control}
      {matches.length ? (
        <ul
          role="list"
          aria-label={m.subject_tags()}
          className="grid min-w-0 grid-cols-1 gap-x-10 @min-[24rem]/tags:gap-y-1 @min-[48rem]/tags:grid-cols-2"
        >
          {matches.map(({ id, name, minimumTopicCount }) => {
            const selected = page.selection?.id === id;
            const label = `${heading}-${id}`;
            const descriptions = [minimumTopicCount && `${label}-count`, page.selection && !selected && switchHint]
              .filter(Boolean)
              .join(' ');
            return (
              <ListRow
                key={id}
                className={cn(
                  'flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-2 py-2 @min-[24rem]/tags:min-h-14',
                  selected && 'bg-accent text-accent-foreground',
                )}
              >
                <ListRowLink
                  href={tagsHref(path, selected ? address : selectTag(address, id))}
                  data-discovery-heading={`tag-${id}`}
                  aria-current={selected ? 'true' : undefined}
                  data-history-return-key={`tag-${id}`}
                  data-discovery-focus="results"
                  aria-labelledby={label}
                  aria-describedby={descriptions || undefined}
                  className="scroll-my-28"
                />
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
              </ListRow>
            );
          })}
        </ul>
      ) : !page.tags.length && !text ? (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          {m.rw_discovery_qa_empty()}
        </p>
      ) : null}
      {text ? (
        <div className="min-w-0 space-y-2">
          {enabled ? (
            <Button
              variant="outline"
              type="button"
              disabled={pending}
              focusableWhenDisabled={pending}
              aria-describedby={scope}
              onClick={() => void find()}
              className="ui-control h-auto max-w-full scroll-my-28 py-2 whitespace-normal"
            >
              <Search aria-hidden="true" className="size-4" />
              {m.rwtagfind_more()}
            </Button>
          ) : null}
          {enabled ? (
            <p id={scope} className="max-w-prose text-sm leading-5 text-muted-foreground">
              {m.rwtagfind_scope()}
            </p>
          ) : null}
          <p role="status" aria-atomic="true" className="text-sm font-medium wrap-anywhere empty:sr-only">
            {status}
          </p>
          {choices.length ? (
            <ul
              role="list"
              aria-label={m.rwtagfind_suggestions()}
              className="grid min-w-0 grid-cols-1 gap-x-10 border-b border-border pb-3 @min-[48rem]/tags:grid-cols-2"
            >
              {choices.map(({ id, name, language }) => {
                const selected = page.selection?.id === id;
                return (
                  <ListRow key={id} className="min-w-0">
                    <a
                      href={tagsHref(path, selected ? address : selectTag(address, id))}
                      data-history-return-key={`tag-${id}`}
                      data-discovery-focus="results"
                      aria-current={selected ? 'true' : undefined}
                      aria-describedby={scope}
                      className="flex min-h-11 min-w-0 scroll-my-28 items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=true]:underline"
                    >
                      <bdi lang={language ?? undefined} className="min-w-0 wrap-anywhere">
                        {name}
                      </bdi>
                      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                    </a>
                  </ListRow>
                );
              })}
            </ul>
          ) : null}
        </div>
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
          {tagCursor && previous ? (
            <a
              className={tagPaging}
              data-history-return-key="tags-previous"
              data-discovery-focus="tags"
              href={tagsHref(path, { ...selection, tagCursor: previous })}
            >
              <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
              {m.rwtagprev_tags()}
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

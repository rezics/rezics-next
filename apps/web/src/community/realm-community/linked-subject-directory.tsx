import type { LinkedDiscussionPage } from './linked-subject-address';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowRight, ChevronsLeft, Link2, Search } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { type DirectoryFilter, useSubjectLookup } from './linked-subject-lookup';
import { BrowseFieldsLink } from './field-directory';
import { classificationHref, managedHref } from './managed-address';
import { selectSubject, type LinkedSubjectAddress } from './linked-subject-address';

export const directoryPaging = cn(buttonVariants({ variant: 'outline' }), 'ui-control scroll-my-28');

type DirectoryProps = {
  page: LinkedDiscussionPage;
  path: string;
  typeLabels: Record<string, string>;
  address: LinkedSubjectAddress;
  locale: string;
  previous?: string | undefined;
  current: () => boolean;
  filter?: DirectoryFilter;
};

export function ManagedDirectoryLink({ path, subjectId }: { path: string; subjectId: string | undefined }) {
  return (
    <a
      data-history-return-key={subjectId ? 'combined' : 'managed'}
      data-discovery-focus="results"
      href={managedHref(path, subjectId ? { subjectId } : {})}
      className={cn(
        'inline-flex ui-control items-center gap-2 text-sm text-foreground underline-offset-4',
        subjectId ? 'underline' : 'font-medium hover:underline',
      )}
    >
      {subjectId ? m.rcm_combine() : m.rcm_managed()}
      {!subjectId && <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />}
    </a>
  );
}

export function LinkedSubjectDirectory(props: DirectoryProps) {
  const windowKey = JSON.stringify([props.page.realmId, props.locale, classificationHref(props.path, props.address)]);
  return <DirectoryWindow key={windowKey} {...props} />;
}

function DirectoryWindow({ page, typeLabels, path, address, locale, previous, current, filter }: DirectoryProps) {
  const heading = useId();
  const scope = useId();
  const switchHint = useId();
  const numbers = new Intl.NumberFormat(locale);
  const { matches, control, text, enabled, pending, status, choices, find } = useSubjectLookup(
    page,
    address.subjectType,
    locale,
    current,
    filter,
  );
  const { directoryCursor, ...selection } = address;
  const distinguish = (id: string, name: string) => {
    const peers = [...page.subjects, ...choices, ...(page.selection ? [page.selection] : [])]
      .filter((item) => item.name === name)
      .map((item) => item.id);
    return peers.some((peer) => peer !== id) ? ` · ${shortenIdentifier(id, peers)}` : '';
  };
  const selectedType = page.subjects[0]?.type ?? page.selection?.type;
  const typeLabel = (type: string) => typeLabels[type] ?? type;
  return (
    <section
      aria-label={page.selection ? m.realm_linked_switch() : m.realm_linked_subjects()}
      className="@container/subjects min-w-0 space-y-3"
      data-slot="realm-linked-directory"
    >
      <div className="space-y-1">
        {address.subjectType ? (
          <a
            href={classificationHref(path)}
            data-discovery-focus="classification"
            data-history-return-key="types"
            className="inline-flex ui-control items-center gap-2 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
            {m.library_subject_chooser_all_types()}
          </a>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
          <h2
            id={heading}
            tabIndex={-1}
            data-history-return-heading
            data-discovery-heading="classification"
            className="scroll-my-28 rounded-sm font-heading text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            {page.selection ? m.realm_linked_switch() : m.realm_linked_subjects()}
            {!page.selection && selectedType ? (
              <span className="ms-2 text-base font-normal wrap-anywhere text-muted-foreground">
                {' '}
                <bdi>{typeLabel(selectedType)}</bdi>
              </span>
            ) : null}
          </h2>
          {!page.selection && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-4">
              <ManagedDirectoryLink path={path} subjectId={address.subjectId} />
              {!address.subjectId && <BrowseFieldsLink path={path} />}
            </div>
          )}
        </div>
        {page.selection ? (
          <p id={switchHint} className="max-w-prose text-sm leading-5 wrap-anywhere text-muted-foreground">
            {m.realm_linked_switch_hint({ name: page.selection.name })}
          </p>
        ) : !text ? (
          <p className="max-w-prose text-sm leading-5 text-muted-foreground">{m.realm_linked_origin()}</p>
        ) : null}
      </div>
      {control}
      {page.types.length ? (
        <ul
          role="list"
          aria-label={m.library_subject_chooser_all_types()}
          className="grid min-w-0 grid-cols-1 gap-x-10 @min-[48rem]/subjects:grid-cols-2"
        >
          {page.types.map((type) => (
            <ListRow key={type} className="min-w-0">
              <a
                href={classificationHref(path, { subjectType: type })}
                data-history-return-key={`type-${type}`}
                data-discovery-focus="classification"
                className="flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 py-2 text-base font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                <bdi className="min-w-0 wrap-anywhere">
                  {typeLabel(type)}
                  {page.types.some((other) => other !== type && typeLabel(other) === typeLabel(type))
                    ? ` (${type})`
                    : null}
                </bdi>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </a>
            </ListRow>
          ))}
        </ul>
      ) : matches.length ? (
        <ul
          role="list"
          aria-label={m.realm_linked_subjects()}
          className="grid min-w-0 grid-cols-1 gap-x-10 @min-[24rem]/subjects:gap-y-1 @min-[48rem]/subjects:grid-cols-2"
        >
          {matches.map(({ id, name, minimumTopicCount }) => {
            const selected = page.selection?.id === id;
            const label = `${heading}-${id}`;
            const descriptions = [`${label}-count`, page.selection && !selected && switchHint]
              .filter(Boolean)
              .join(' ');
            return (
              <ListRow
                key={id}
                className={cn(
                  'flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-2 py-2 @min-[24rem]/subjects:min-h-14',
                  selected && 'bg-accent text-accent-foreground',
                )}
              >
                <ListRowLink
                  href={classificationHref(path, selected ? address : selectSubject(address, id))}
                  data-discovery-heading={`subject-${id}`}
                  aria-current={selected ? 'true' : undefined}
                  data-history-return-key={`subject-${id}`}
                  data-discovery-focus="results"
                  aria-labelledby={label}
                  aria-describedby={descriptions || undefined}
                  className="scroll-my-28"
                />
                <Link2 aria-hidden="true" className={cn('size-5 shrink-0', !selected && 'text-muted-foreground')} />
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <bdi
                    id={label}
                    className={cn(
                      'min-w-0 text-base leading-snug font-medium wrap-anywhere',
                      selected && 'font-semibold underline underline-offset-4',
                    )}
                  >
                    {name}
                    {distinguish(id, name)}
                  </bdi>

                  <span id={`${label}-count`} className="text-sm text-muted-foreground tabular-nums">
                    {minimumTopicCount === 1
                      ? m.rw_discover_one_topic()
                      : m.realm_linked_minimum_topic_count({ count: numbers.format(minimumTopicCount) })}
                  </span>
                </span>
              </ListRow>
            );
          })}
        </ul>
      ) : !page.subjects.length && !text ? (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          {page.nextDirectoryCursor ? m.character_person_page_empty() : m.realm_linked_directory_empty()}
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
              {m.realm_linked_lookup_more()}
            </Button>
          ) : null}
          {enabled ? (
            <p id={scope} className="max-w-prose text-sm leading-5 text-muted-foreground">
              {m.realm_linked_lookup_scope()}
            </p>
          ) : null}
          <p role="status" aria-atomic="true" className="text-sm font-medium wrap-anywhere empty:sr-only">
            {status}
          </p>
          {choices.length ? (
            <ul
              role="list"
              aria-label={m.realm_linked_lookup_suggestions()}
              className="grid min-w-0 grid-cols-1 gap-x-10 border-b border-border pb-3 @min-[48rem]/subjects:grid-cols-2"
            >
              {choices.map(({ id, name, language }) => {
                const selected = page.selection?.id === id;
                return (
                  <ListRow key={id} className="min-w-0">
                    <a
                      href={classificationHref(path, selected ? address : selectSubject(address, id))}
                      data-history-return-key={`subject-${id}`}
                      data-discovery-focus="results"
                      aria-current={selected ? 'true' : undefined}
                      aria-describedby={scope}
                      className="flex min-h-11 min-w-0 scroll-my-28 items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=true]:underline"
                    >
                      <bdi lang={language ?? undefined} className="min-w-0 wrap-anywhere">
                        {name}
                        {distinguish(id, name)}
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
      {directoryCursor || page.nextDirectoryCursor ? (
        <nav
          aria-label={m.realm_linked_subjects()}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 @min-[24rem]/subjects:pt-4"
        >
          {directoryCursor ? (
            <a
              className={directoryPaging}
              data-history-return-key="directory-start"
              data-discovery-focus="classification"
              href={classificationHref(path, selection)}
            >
              <ChevronsLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
              {m.realm_linked_directory_first()}
            </a>
          ) : null}
          {directoryCursor && previous ? (
            <a
              className={directoryPaging}
              data-history-return-key="directory-previous"
              data-discovery-focus="classification"
              href={classificationHref(path, { ...selection, directoryCursor: previous })}
            >
              <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
              {m.realm_linked_previous()}
            </a>
          ) : null}
          {page.nextDirectoryCursor ? (
            <a
              className={cn(directoryPaging, 'ms-auto')}
              data-history-return-key="directory-next"
              data-discovery-focus="classification"
              href={classificationHref(path, { ...selection, directoryCursor: page.nextDirectoryCursor })}
            >
              {m.realm_linked_directory_next()}
              <ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" />
            </a>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

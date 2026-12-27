import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowRight, ListTree } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { optionPath } from './classification-filter';
import { fullLabel, type fieldDirectory } from './classification-labels';
import { CopyRealmLink } from './discovery-reference';
import { classificationHref } from './linked-subject-address';
import { useSubjectFilter } from './linked-subject-filter';
import type { DirectoryFilter } from './linked-subject-lookup';
import { fieldsHref, managedHref } from './managed-address';

type Directory = NonNullable<ReturnType<typeof fieldDirectory>>;
const action =
  'inline-flex ui-control max-w-full items-center gap-2 rounded-sm text-sm font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';
const row =
  'flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-2 py-2 font-medium wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring';

export function BrowseFieldsLink({ path }: { path: string }) {
  return (
    <a href={fieldsHref(path)} data-history-return-key="fields" data-discovery-focus="fields" className={action}>
      <ListTree aria-hidden className="size-4 shrink-0" />
      {m.rcfd_browse()}
    </a>
  );
}

export function FieldDirectory({
  directory: { fields, selected },
  path,
  locale,
  filter,
  current,
}: {
  directory: Directory;
  path: string;
  locale: string;
  filter: DirectoryFilter;
  current: () => boolean;
}) {
  const heading = useId();
  const field = selected?.field;
  const href = fieldsHref(path, field?.id);
  const { matches, control, query } = useSubjectFilter(
    selected?.choices ?? [],
    (option) => [...option.path, option.description].join(' '),
    locale,
    {
      active: !!selected && selected.choices.length > 1,
      label: m.rcfd_find(),
      query: filter.query,
      change: filter.change,
      current,
    },
  );
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <a
          href={field ? fieldsHref(path) : classificationHref(path)}
          data-discovery-focus={field ? 'field-' + field.id : 'classification'}
          data-history-return-key={field ? 'all-fields' : 'linked'}
          className={action}
        >
          <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          {field ? m.rcfd_all() : m.realm_linked_subjects()}
        </a>
        <a href={managedHref(path)} className={action} data-discovery-focus="results" data-history-return-key="managed">
          {m.rcm_managed()}
          <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
        </a>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <h2
          id={heading}
          data-history-return-heading
          data-discovery-heading="fields"
          tabIndex={-1}
          className="min-w-0 flex-1 scroll-my-28 rounded-sm font-heading text-2xl font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
        >
          {field ? <bdi>{field.name}</bdi> : m.rcfd_all()}
        </h2>
        <CopyRealmLink key={href} href={href} current={current} label={m.rcfd_copy()} compact />
      </div>
      {field?.source === 'approval' ? (
        <p className="max-w-prose text-sm text-muted-foreground">{m.rcfd_approval()}</p>
      ) : null}
      {control}
      {field && selected ? (
        <>
          {matches.length ? (
            <ul role="list" className="min-w-0">
              {matches.map((option) => {
                const description = option.description ? heading + option.id : undefined;
                return (
                  <ListRow key={option.id} className="flex min-w-0 flex-wrap items-center gap-x-4 py-1">
                    <ListRowLink
                      href={managedHref(path, { filters: option.id })}
                      className="scroll-my-28"
                      aria-label={fullLabel(option)}
                      aria-describedby={description}
                      data-discovery-focus="results"
                      data-history-return-key={'exact-' + option.id}
                    />
                    <div className={cn(row, 'basis-52')}>
                      {optionPath(option, description)}
                      <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                    </div>
                    {selected.parents.has(option.id) ? (
                      <ListRowControl className="min-w-0">
                        <a
                          href={managedHref(path, { filters: option.id, descendants: 'yes' })}
                          className={cn(action, 'px-2 text-muted-foreground')}
                          aria-label={fullLabel(option) + ' · ' + m.rcm_descendants()}
                          data-discovery-focus="results"
                          data-history-return-key={'branch-' + option.id}
                        >
                          <ListTree aria-hidden className="size-4 shrink-0" />
                          {m.rcm_descendants()}
                        </a>
                      </ListRowControl>
                    ) : null}
                  </ListRow>
                );
              })}
            </ul>
          ) : null}
          {selected.empty && !query.trim() ? (
            <a
              href={managedHref(path, { emptyFieldId: field.id })}
              data-discovery-focus="results"
              data-history-return-key="empty"
              className={cn(action, 'px-2 text-muted-foreground')}
            >
              {m.rcm_empty_field({ name: field.name })}
            </a>
          ) : null}
        </>
      ) : fields.length ? (
        <ul role="list" className="grid min-w-0 gap-x-10 @3xl/discovery:grid-cols-2">
          {fields.map(({ field: item }) => (
            <ListRow key={item.id} className={row}>
              <ListRowLink
                href={fieldsHref(path, item.id)}
                className="scroll-my-28"
                aria-labelledby={heading + item.id}
                aria-describedby={item.source === 'approval' ? heading + item.id + '-approval' : undefined}
                data-discovery-heading={'field-' + item.id}
                data-discovery-focus="fields"
                data-history-return-key={'field-' + item.id}
              />
              <div className="min-w-0">
                <bdi id={heading + item.id}>{item.name}</bdi>
                {item.source === 'approval' ? (
                  <p id={heading + item.id + '-approval'} className="mt-0.5 text-sm font-normal text-muted-foreground">
                    {m.rcfd_approval()}
                  </p>
                ) : null}
              </div>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </ListRow>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.rcfd_empty()}
        </p>
      )}
    </section>
  );
}

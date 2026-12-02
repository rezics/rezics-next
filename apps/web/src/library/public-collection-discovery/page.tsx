import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useId } from 'react';
import { EmptyState } from '@rezics/ui/empty-state';
import { CatalogueFilterForm, CatalogueFilterTextField } from '../../search/catalogue-filter-form';
import { PublicResultWindow } from '../../search/public-result-window';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import {
  continuePublicCollectionDirectory,
  parsePublicCollectionDirectoryAddress,
  publicCollectionDirectoryHref,
  selectPublicCollectionDirectory,
  type PublicCollectionDirectorySelection,
} from '../../search/contracts/collection-directory';
import type { MouseEvent, Ref, ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { PublicCollectionDiscoveryState } from './read';
import type { Coordinate, Movement } from './window-navigation';
import { PublicCollectionDiscoveryWorkspace } from './discovery-workspace';

function messageOptions(locale: string) {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

const identityPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

export function PublicCollectionDiscoveryPage<Row extends { id: string }>({
  state,
  renderCollection,
  locale,
  selection = {},
  cursor,
  continuation = cursor !== undefined,
  retrying = false,
  onRetry,
  onSelect,
  headingRef,
  navigation,
}: {
  state: PublicCollectionDiscoveryState<Row>;
  renderCollection: (collection: Row, locale: string) => ReactNode;
  locale: string;
  selection?: PublicCollectionDirectorySelection;
  cursor?: string;
  continuation?: boolean;
  retrying?: boolean;
  onRetry: () => void;
  onSelect: (selection: PublicCollectionDirectorySelection) => void;
  headingRef?: Ref<HTMLHeadingElement>;
  navigation?: {
    previous?: Coordinate;
    hasPrevious: boolean;
    pending: boolean;
    href: (coordinate: Coordinate) => string;
    move: (event: MouseEvent<HTMLAnchorElement>, movement: Movement, coordinate: Coordinate) => void;
  };
}) {
  const orderSelectId = useId();
  const options = messageOptions(locale);
  const controlClass = 'h-auto min-h-7 max-w-full whitespace-normal';
  const hrefFor = (coordinate: Coordinate) =>
    navigation?.href(coordinate) ??
    publicCollectionDirectoryHref(locale, continuePublicCollectionDirectory(selection, coordinate ?? undefined));
  const applySelection = (form: FormData) => {
    const parsed = parsePublicCollectionDirectoryAddress({
      presentationKind: form.get('presentationKind'),
      curator: form.get('curator'),
      subject: form.get('subject'),
      order: form.get('order'),
    });
    if (parsed.state === 'ready') onSelect(selectPublicCollectionDirectory(parsed.address));
  };
  const control = (label: string, movement: Movement, coordinate: Coordinate, slot: string) => (
    <a
      data-slot={slot}
      href={hrefFor(coordinate)}
      aria-disabled={navigation?.pending || retrying || undefined}
      onClick={navigation ? (event) => navigation.move(event, movement, coordinate) : undefined}
      className={buttonVariants({ variant: 'outline', className: controlClass })}
    >
      {label}
    </a>
  );
  const orderOptions = [
    { value: 'recent', label: m.collection_discovery_order_recent({}, options) },
    { value: 'popular', label: m.collection_discovery_order_popular({}, options) },
  ];
  const filtersApplied =
    selection.presentationKind !== undefined || selection.curator !== undefined || selection.subject !== undefined;
  const refinement = (
    <CatalogueFilterForm
      action={publicCollectionDirectoryHref(locale)}
      committedKey={JSON.stringify(selection)}
      className="grid min-w-0 gap-4"
      onCommit={applySelection}
      submitLabel={m.collection_discovery_apply({}, options)}
      submitClassName="w-full"
    >
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <CatalogueFilterTextField
          name="presentationKind"
          label={m.collection_discovery_kind_label({}, options)}
          value={selection.presentationKind ?? ''}
          maxLength={256}
          placeholder={m.collection_discovery_kind_placeholder({}, options)}
          className="gap-1"
        />
        <Field className="grid min-w-0 gap-1 text-sm font-medium">
          <FieldLabel id={`${orderSelectId}-label`} htmlFor={orderSelectId} className="font-medium">
            {m.collection_discovery_order_label({}, options)}
          </FieldLabel>
          <Select<string, false> items={orderOptions} name="order" defaultValue={selection.order ?? 'recent'}>
            <SelectTrigger id={orderSelectId} aria-labelledby={`${orderSelectId}-label`} className="min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {orderOptions.map(({ value, label, ...itemProps }) => (
                  <SelectItem key={value ?? ''} value={value} {...itemProps}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <details data-slot="public-collection-discovery-identity-filters" className="min-w-0 rounded-lg border p-3">
        <LibraryDisclosureSummary className="h-auto rounded-md py-2">
          <span className="min-w-0">
            <span className="block font-medium">
              {m.collection_discovery_curator_label({}, options)} · {m.collection_discovery_subject_label({}, options)}
            </span>
            <span className="mt-1 grid gap-1 text-xs leading-relaxed text-muted-foreground">
              <span>
                {m.collection_discovery_curator_label({}, options)}: <code>{selection.curator ?? '—'}</code>
              </span>
              <span>
                {m.collection_discovery_subject_label({}, options)}: <code>{selection.subject ?? '—'}</code>
              </span>
            </span>
          </span>
        </LibraryDisclosureSummary>
        <div className="mt-3 grid min-w-0 gap-3">
          <CatalogueFilterTextField
            name="curator"
            label={m.collection_discovery_curator_label({}, options)}
            value={selection.curator ?? ''}
            maxLength={36}
            pattern={identityPattern}
            placeholder={m.collection_discovery_identity_placeholder({}, options)}
            className="gap-1"
          />
          <CatalogueFilterTextField
            name="subject"
            label={m.collection_discovery_subject_label({}, options)}
            value={selection.subject ?? ''}
            maxLength={36}
            pattern={identityPattern}
            placeholder={m.collection_discovery_identity_placeholder({}, options)}
            className="gap-1"
          />
        </div>
      </details>
    </CatalogueFilterForm>
  );
  const canRetry =
    state.status === 'preparing' ||
    state.status === 'not-ready' ||
    state.status === 'unavailable' ||
    state.status === 'closed';
  const results =
    state.status === 'ready' ? (
      <PublicResultWindow
        locale={locale}
        headingLevel={2}
        state={
          state.collections.length > 0
            ? {
                kind: 'results',
                rows: (
                  <ul
                    role="list"
                    data-slot="public-collection-discovery-results"
                    className="grid min-w-0 items-start gap-4 xl:grid-cols-2"
                  >
                    {state.collections.map((collection) => (
                      <li key={collection.id} className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-6">
                        {renderCollection(collection, locale)}
                      </li>
                    ))}
                  </ul>
                ),
              }
            : cursor || state.next
              ? { kind: 'sparse', title: m.collection_discovery_page_empty({}, options) }
              : {
                  kind: 'empty',
                  title: filtersApplied
                    ? m.collection_discovery_filtered_empty({}, options)
                    : m.collection_discovery_empty({}, options),
                }
        }
        navigation={
          <nav aria-label={m.collection_discovery_heading({}, options)} className="flex flex-wrap gap-2">
            {navigation?.hasPrevious
              ? control(m.collection_discovery_previous({}, options), 'previous', navigation.previous!, 'previous')
              : null}
            {cursor !== undefined ? control(m.collection_discovery_first({}, options), 'first', null, 'first') : null}
            {state.next ? control(m.collection_discovery_more({}, options), 'next', state.next, 'continuation') : null}
          </nav>
        }
      />
    ) : (
      <div data-state={state.status}>
        <EmptyState
          className="border"
          density="compact"
          role={state.status === 'denied' ? 'alert' : 'status'}
          busy={retrying || state.status === 'loading'}
          tone={state.status === 'denied' ? 'attention' : 'default'}
          title={
            state.status === 'loading'
              ? m.collection_discovery_loading({}, options)
              : state.status === 'preparing' || state.status === 'not-ready'
                ? m.collection_discovery_preparing({}, options)
                : state.status === 'restart'
                  ? m.collection_discovery_restart_required({}, options)
                  : state.status === 'invalid-selection'
                    ? m.collection_discovery_invalid_selection({}, options)
                    : state.status === 'denied'
                      ? continuation
                        ? m.collection_discovery_continuation_refused({}, options)
                        : m.collection_discovery_denied({}, options)
                      : m.collection_discovery_unavailable({}, options)
          }
          actions={
            canRetry || continuation ? (
              <>
                {canRetry ? (
                  <Button data-slot="retry" type="button" variant="outline" disabled={retrying} onClick={onRetry}>
                    {m.collection_discovery_retry({}, options)}
                  </Button>
                ) : null}
                {continuation ? control(m.collection_discovery_restart({}, options), 'first', null, 'restart') : null}
              </>
            ) : undefined
          }
        />
      </div>
    );

  return (
    <PublicCollectionDiscoveryWorkspace
      locale={locale}
      selection={selection}
      {...(headingRef === undefined ? {} : { headingRef })}
      results={results}
      refinement={refinement}
    />
  );
}

import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { EmptyState } from '@rezics/ui/empty-state';
import { CatalogueFilterForm, CatalogueFilterTextField } from '../../search/catalogue-filter-form';
import { useSearchRetryFocus } from '../../search/search-retry-focus';
import { PublicResultWindow } from '../../search/public-result-window';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { collectionPresentationChoices } from '../../shell/collection-presentation';
import {
  continuePublicCollectionDirectory,
  parsePublicCollectionDirectoryAddress,
  publicCollectionDirectoryHref,
  selectPublicCollectionDirectory,
  type PublicCollectionDirectorySelection,
} from '../../search/contracts/collection-directory';
import type { MouseEvent, Ref, ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { PublicCollectionDiscoveryState } from './read';
import type { Coordinate, Movement } from './window-navigation';
import { PublicCollectionDiscoveryWorkspace } from './discovery-workspace';

function messageOptions(locale: string) {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

const identityPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

function PresentationFilter({ locale, current }: { locale: string; current: string }) {
  const options = messageOptions(locale);
  const choices = collectionPresentationChoices(locale);
  const custom = !!current && !choices.some(({ value }) => value === current);
  const [byId, setById] = useState(custom);
  return (
    <>
      <label className="grid min-w-0 gap-1 text-sm font-medium">
        {m.collection_discovery_kind_label({}, options)}
        <NativeSelect
          name={byId ? undefined : 'presentationKind'}
          defaultValue={custom ? 'other' : current}
          onChange={(event) => setById(event.currentTarget.value === 'other')}
          className="w-full font-normal [&>select]:ui-touch-target"
        >
          <NativeSelectOption value="">{m.library_types_all({}, options)}</NativeSelectOption>
          {choices.map(({ value, label }) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value="other">{m.catalogue_creation_type_id({}, options)}</NativeSelectOption>
        </NativeSelect>
      </label>
      {byId && (
        <CatalogueFilterTextField
          name="presentationKind"
          label={m.catalogue_creation_type_id({}, options)}
          value={custom ? current : ''}
          maxLength={256}
        />
      )}
    </>
  );
}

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
  const router = useRouter({ warn: false });
  const recovery = useSearchRetryFocus(
    {
      locale,
      session: null,
      scope: publicCollectionDirectoryHref(locale, continuePublicCollectionDirectory(selection, cursor)),
    },
    !retrying,
  );
  // The same Subject or curator can occur in several Collections on this page.
  const linkKey = (link: HTMLAnchorElement) =>
    JSON.stringify([
      link.closest<HTMLElement>('[data-directory-entry]')?.dataset.directoryEntry,
      link.getAttribute('href'),
    ]);
  useLayoutEffect(() => {
    const list = recovery.regionRef.current;
    if (!router || !list || state.status === 'loading') return;
    restoreHistoryReturnFocus(router, 'public-collections', list, undefined, (key) =>
      Array.from(list.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) => linkKey(link) === key),
    );
  }, [router, state, recovery.regionRef]);
  const open = (event: MouseEvent<HTMLElement>) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (
      !link ||
      !router ||
      !rememberHistoryReturnFocus(router, 'public-collections', event, undefined, { link, key: linkKey(link) })
    )
      return;
    event.preventDefault();
    void router.navigate({ href: link.getAttribute('href')! });
  };
  const filterPanel = useRef<HTMLDetailsElement>(null);
  const options = messageOptions(locale);
  const controlClass = 'ui-control';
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
    if (parsed.state !== 'ready') return;
    if (filterPanel.current) {
      filterPanel.current.open = false;
      filterPanel.current.querySelector('summary')?.focus();
    }
    onSelect(selectPublicCollectionDirectory(parsed.address));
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
  const filtersApplied =
    selection.presentationKind !== undefined || selection.curator !== undefined || selection.subject !== undefined;
  const refinement = (
    <CatalogueFilterForm
      action={publicCollectionDirectoryHref(locale)}
      committedKey={JSON.stringify([selection.presentationKind, selection.curator, selection.subject])}
      className="grid min-w-0 items-start gap-3 sm:grid-cols-2"
      onCommit={applySelection}
      submitLabel={m.collection_discovery_apply({}, options)}
      hiddenFields={[['order', selection.order ?? 'recent']]}
      submitClassName="w-full sm:col-span-full sm:w-fit"
    >
      <PresentationFilter locale={locale} current={selection.presentationKind ?? ''} />
      <details data-slot="public-collection-discovery-identity-filters" className="min-w-0 sm:col-span-full">
        <LibraryDisclosureSummary className="h-auto rounded-md py-2 text-sm font-medium">
          {m.collection_discovery_curator_label({}, options)} · {m.collection_discovery_subject_label({}, options)}
        </LibraryDisclosureSummary>
        <div className="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">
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
                    onClickCapture={open}
                    data-slot="public-collection-discovery-results"
                    className="min-w-0 divide-y divide-border"
                  >
                    {state.collections.map((collection) => (
                      <li key={collection.id} data-directory-entry={collection.id} className="min-w-0">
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
            {cursor !== undefined && navigation?.previous !== null
              ? control(m.collection_discovery_first({}, options), 'first', null, 'first')
              : null}
            {state.next ? control(m.collection_discovery_next({}, options), 'next', state.next, 'continuation') : null}
          </nav>
        }
      />
    ) : (
      <div data-state={state.status}>
        <EmptyState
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
            state.status === 'invalid-selection' ? (
              <Button type="button" variant="outline" onClick={() => onSelect({})}>
                {m.collection_filter_clear({}, options)}
              </Button>
            ) : canRetry || continuation ? (
              <>
                {canRetry ? (
                  <Button
                    ref={recovery.retryRef}
                    className="ui-control"
                    data-slot="retry"
                    type="button"
                    variant="outline"
                    disabled={retrying}
                    onClick={(event) => {
                      recovery.captureRetryFocus(event.currentTarget);
                      onRetry();
                    }}
                  >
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
      filterPanel={filterPanel}
      resultRegion={recovery.regionRef}
      onSelect={onSelect}
      refinement={refinement}
    />
  );
}

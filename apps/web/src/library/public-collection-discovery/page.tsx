import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useHydrated, useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { EmptyState } from '@rezics/ui/empty-state';
import { PreviewScope } from '../../threads/subject-boards/preview-scope';
import { CuratorFilter, CatalogueField, usePublicAccountName } from '../library-identity-fields';
import { CatalogueFilterForm, CatalogueFilterTextField } from '../../search/catalogue-filter-form';
import { useSearchRetryFocus } from '../../search/search-retry-focus';
import { PublicResultWindow } from '../../search/public-result-window';
import { GetChoiceField } from '../../search/get-choice-field';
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

function PresentationFilter({ locale, current }: { locale: string; current: string }) {
  const options = messageOptions(locale);
  const choices = collectionPresentationChoices(locale);
  const custom = !!current && !choices.some(({ value }) => value === current);
  const kindId = useId();
  const hydrated = useHydrated();
  const [byId, setById] = useState(custom);
  return (
    <>
      <div className="grid min-w-0 gap-1 text-sm font-medium">
        <label htmlFor={kindId}>{m.collection_discovery_kind_label({}, options)}</label>
        <GetChoiceField
          id={kindId}
          name={byId ? undefined : 'presentationKind'}
          disabled={custom && !hydrated}
          defaultValue={custom ? 'other' : current}
          onValueChange={(value) => setById(value === 'other')}
          className="font-normal ui-touch-target"
          items={[
            { value: '', label: m.library_types_all({}, options) },
            ...choices,
            // Only the client can switch to a text field. The GET must never submit this local action.
            ...(custom || hydrated ? [{ value: 'other', label: m.catalogue_creation_type_id({}, options) }] : []),
          ]}
        />
      </div>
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
  start,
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
  start?: ReactNode;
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
  const curator = usePublicAccountName(selection.curator);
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
      <details
        open={selection.curator || selection.subject ? true : undefined}
        data-slot="public-collection-discovery-identity-filters"
        className="min-w-0 sm:col-span-full"
      >
        <NativeDisclosureSummary className="ui-control content-center h-auto rounded-md py-2 text-sm font-medium">
          {m.collection_discovery_curator_label({}, options)} · {m.collection_discovery_subject_label({}, options)}
        </NativeDisclosureSummary>
        <div className="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">
          <CuratorFilter label={m.collection_discovery_curator_label({}, options)} current={selection.curator}>
            {curator}
          </CuratorFilter>
          <CatalogueField
            name="subject"
            label={m.collection_discovery_subject_label({}, options)}
            current={selection.subject}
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
    <PreviewScope identity={selection.subject}>
      <PublicCollectionDiscoveryWorkspace
        curator={curator}
        locale={locale}
        selection={selection}
        {...(headingRef === undefined ? {} : { headingRef })}
        start={start}
        results={results}
        filterPanel={filterPanel}
        resultRegion={recovery.regionRef}
        onSelect={onSelect}
        refinement={refinement}
      />
    </PreviewScope>
  );
}

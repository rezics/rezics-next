import { collectionItemCount } from '../../shell/collection-item-count';
import { buttonVariants, Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { visibilityLabel } from '../collection-visibility-field';
import { Check, Info, Library } from 'lucide-react';
import type { SubjectReference } from '../subject-ref';
import { ReceivedCollectionDetails } from '../subject-collection-choice-reading/details';
import {
  collectionReadFailure,
  emptyCollectionPage,
  firstCollectionVisit,
  isCuratedWriteDestination,
  nextCollectionVisit,
  previousCollectionVisit,
  replaceCollectionPage,
  type BoundCollectionPage,
  type CapturedChooserTarget,
  type PublicCollectionRow,
  type ChooserCollectionRow,
  type SubjectCollectionVisit,
} from './model';

const rowClass =
  'ui-control h-auto min-w-0 flex-1 justify-start gap-3 rounded-md px-1 py-2 text-start whitespace-normal aria-pressed:bg-accent';

function audience(visibility: ChooserCollectionRow['visibility']) {
  return visibility ? visibilityLabel(visibility) : m.library_destination_visibility_unknown();
}

export type ChooserCollectionsRead = {
  collections: ChooserCollectionRow[] | null;
  next: string | null;
  state: 'loaded' | 'expired' | 'closed' | 'unavailable';
};

type InspectedDestination = {
  row: ChooserCollectionRow;
  page: BoundCollectionPage<ChooserCollectionRow>;
  episode: number;
  trigger: HTMLButtonElement;
};

type ChooserFocusIntent = {
  episode: number;
  mount: object;
  control: HTMLElement;
  startingFocus: HTMLElement;
  receiptId?: string | undefined;
};

type ReceivedFocusRegion = 'inspection' | 'rows' | 'other';

function receivedFocusRegion(element: Element | null): ReceivedFocusRegion {
  if (!element) return 'other';
  if (element.closest('[data-collection-inspection]')) return 'inspection';
  if (element.closest('[data-collection-rows]')) return 'rows';
  return 'other';
}

function isVisibleAndExposed(element: HTMLElement | null): element is HTMLElement {
  if (!element?.isConnected || element.matches(':disabled')) return false;
  const view = element.ownerDocument.defaultView;
  if (!view || element.getClientRects().length === 0) return false;
  for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
    if (
      ancestor.hidden ||
      ancestor.hasAttribute('inert') ||
      ancestor.getAttribute('aria-hidden')?.toLowerCase() === 'true'
    )
      return false;
    const style = view.getComputedStyle(ancestor);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  }
  return true;
}

type ChooserProps = {
  subject: SubjectReference;
  locale: string;
  action: string;
  receipt?: CapturedChooserTarget | null;
  publicRows?: PublicCollectionRow[] | null;
  notice?: string | null;
  destinationChanged?: boolean;
  csrfToken: string | null;
  admitted: boolean;
  hydrated: boolean;
  loaded: boolean;
  collections: ChooserCollectionRow[] | null;
  next: string | null;
  problem: 'closed' | 'unavailable' | 'expired' | null;
  pending: boolean;
  retry?: (() => void) | undefined;
  addedId: string | null;
  current: () => boolean;
  readPage: (cursor?: string) => Promise<ChooserCollectionsRead>;
  onSelect: (target: CapturedChooserTarget | null) => void;
  onConfirm: (collectionId: string) => void;
};

// A refreshed collection list gets a new visit. Keep an accepted receipt and its focus across that refresh.
export function CollectionChooserPanel({
  visit,
  readerHref,
  ...props
}: ChooserProps & { visit?: number; readerHref: string }) {
  const receiptStatus = useRef<HTMLParagraphElement>(null);
  const { addedId, receipt, locale } = props;
  return (
    <>
      <ChooserVisit key={visit} {...props} receiptStatus={receiptStatus} />
      {addedId ? (
        <nav className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap" aria-label={m.library_subject_heading()}>
          <p
            ref={receiptStatus}
            tabIndex={-1}
            role="status"
            className="w-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {m.library_subject_collection_added()}
            {receipt?.id === addedId && receipt.visibility && <> · {audience(receipt.visibility)}</>}
          </p>
          <a
            className={buttonVariants({
              variant: 'link',
              className: 'ui-control h-auto whitespace-normal wrap-anywhere',
            })}
            href={`/${encodeURIComponent(locale)}/collections/${encodeURIComponent(addedId)}`}
          >
            {m.library_subject_collection_open({
              title: receipt?.id === addedId ? receipt.title : addedId,
            })}
          </a>
          <a className={buttonVariants({ variant: 'link' })} href={readerHref}>
            {m.library_subject_return_reader()}
          </a>
        </nav>
      ) : null}
    </>
  );
}

function ChooserVisit({
  subject,
  locale,
  action,
  receiptStatus,
  receipt,
  publicRows,
  notice,
  destinationChanged = false,
  csrfToken,
  admitted,
  hydrated,
  loaded,
  collections,
  next,
  problem,
  pending,
  retry,
  addedId,
  current,
  readPage,
  onSelect,
  onConfirm,
}: ChooserProps & { receiptStatus: RefObject<HTMLParagraphElement | null> }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const live = useRef(true);
  const version = useRef(0);
  const mountEpisode = useRef({});
  const focusIntent = useRef<ChooserFocusIntent | null>(null);
  const receivedFocus = useRef<{ region: ReceivedFocusRegion; element: Element | null }>({
    region: 'other',
    element: null,
  });
  const windowBlurred = useRef(false);
  const activationDetail = useRef(0);
  const callbacks = useRef({ current, readPage, onSelect, hydrated, csrfToken, admitted });
  callbacks.current = { current, readPage, onSelect, hydrated, csrfToken, admitted };
  const [page, setPage] = useState<BoundCollectionPage<ChooserCollectionRow>>(() =>
    loaded ? replaceCollectionPage(undefined, collections ?? [], next, firstCollectionVisit()) : emptyCollectionPage(),
  );
  const [issue, setIssue] = useState<'expired' | 'closed' | 'unavailable' | null>(problem);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<CapturedChooserTarget | null>(addedId ? null : (receipt ?? null));
  const selectionTrigger = useRef<HTMLButtonElement | null>(null);
  const [inspection, setInspection] = useState<InspectedDestination | null>(null);
  const inspectionRef = useRef(inspection);
  const pageRef = useRef(page);
  pageRef.current = page;
  const busyRef = useRef(false);
  const issueRef = useRef(issue);
  issueRef.current = issue;
  const received = useRef({ collections, next, loaded, problem });

  // Confirmation removes its own button. Continue from this receipt before a list refresh retires the page.
  useEffect(() => {
    const intent = focusIntent.current;
    if (!intent?.receiptId) return;
    if (addedId === intent.receiptId) finishFocusIntent(intent, receiptStatus.current);
    else if (!pending || addedId) focusIntent.current = null;
  }, [addedId, pending, receiptStatus]);

  // External refresh replaces the received page, independently of the captured add target.
  // An in-flight explicit read already retires its page and installs its own response below.
  useLayoutEffect(() => {
    const previous = received.current;
    received.current = { collections, next, loaded, problem };
    if (
      previous.collections === collections &&
      previous.next === next &&
      previous.loaded === loaded &&
      previous.problem === problem
    )
      return;
    if (busyRef.current) return;
    version.current++;
    const document = heading.current?.ownerDocument;
    const activeElement = document?.activeElement;
    const activeRegion = activeElement instanceof Element ? receivedFocusRegion(activeElement) : 'other';
    const lastFocus = receivedFocus.current;
    const focusWasInChoices =
      !windowBlurred.current &&
      (activeRegion !== 'other' ||
        ((activeElement === document?.body || activeElement === document?.documentElement) &&
          lastFocus.region !== 'other' &&
          !!lastFocus.element &&
          !lastFocus.element.isConnected));
    focusIntent.current = null;
    retireInspection();
    setIssue(problem);
    setPage((previousPage) =>
      loaded ? replaceCollectionPage(previousPage, collections ?? [], next, previousPage.visit) : emptyCollectionPage(),
    );
    if (focusWasInChoices && callbacks.current.current()) focusVisibleHeading();
  }, [collections, next, loaded, problem]);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      version.current++;
      focusIntent.current = null;
      inspectionRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const document = heading.current?.ownerDocument;
    const window = document?.defaultView;
    if (!document || !window) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const targetIsDocumentFocus = target === document.body || target === document.documentElement;
      if (target && !targetIsDocumentFocus) {
        receivedFocus.current = { region: receivedFocusRegion(target), element: target };
      } else if (!(
        receivedFocus.current.region !== 'other' &&
        receivedFocus.current.element &&
        !receivedFocus.current.element.isConnected
      )) {
        receivedFocus.current = { region: 'other', element: target };
      }

      const intent = focusIntent.current;
      if (!intent || intent.episode !== version.current || intent.mount !== mountEpisode.current) return;
      const focusMovedToRetiredDocument =
        targetIsDocumentFocus && !isVisibleAndExposed(intent.startingFocus) && !isVisibleAndExposed(intent.control);
      if (target !== intent.startingFocus && target !== intent.control && !focusMovedToRetiredDocument)
        focusIntent.current = null;
    };
    const onPointerDown = (event: PointerEvent) => {
      const intent = focusIntent.current;
      const target = event.target instanceof Node ? event.target : null;
      if (!intent || !target) return;
      if (intent.control.contains(target) || intent.startingFocus.contains(target)) return;
      focusIntent.current = null;
    };
    const cancelReceiptFocus = () => {
      if (focusIntent.current?.receiptId) focusIntent.current = null;
    };
    const onWindowBlur = () => {
      windowBlurred.current = true;
      focusIntent.current = null;
      receivedFocus.current = { region: 'other', element: null };
    };
    const onWindowFocus = () => {
      windowBlurred.current = false;
      receivedFocus.current = { region: 'other', element: null };
    };
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', cancelReceiptFocus, true);
    document.addEventListener('wheel', cancelReceiptFocus, { capture: true, passive: true });
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
    return () => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', cancelReceiptFocus, true);
      document.removeEventListener('wheel', cancelReceiptFocus, true);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
    };
  }, []);

  const retained = (episode: number) => live.current && episode === version.current && callbacks.current.current();

  function retireInspection() {
    inspectionRef.current = null;
    setInspection(null);
  }

  function focusVisibleHeading() {
    const target = heading.current;
    if (isVisibleAndExposed(target)) target.focus();
  }

  function beginFocusIntent(episode: number, control: HTMLElement, receiptId?: string) {
    const document = control.ownerDocument;
    const activeElement = document.activeElement;
    const startingFocus = activeElement instanceof HTMLElement ? activeElement : control;
    const intent = { episode, mount: mountEpisode.current, control, startingFocus, receiptId };
    focusIntent.current = intent;
    return intent;
  }

  function finishFocusIntent(intent: ChooserFocusIntent, target: HTMLElement | null = heading.current) {
    if (focusIntent.current !== intent) return;
    focusIntent.current = null;
    const document = intent.control.ownerDocument;
    const activeElement = document.activeElement;
    const activeIsDocumentFocus = activeElement === document.body || activeElement === document.documentElement;
    const sourceLostFocus =
      activeIsDocumentFocus && !isVisibleAndExposed(intent.startingFocus) && !isVisibleAndExposed(intent.control);
    if (
      live.current &&
      intent.mount === mountEpisode.current &&
      intent.episode === version.current &&
      callbacks.current.current() &&
      (activeElement === intent.startingFocus || activeElement === intent.control || sourceLostFocus) &&
      isVisibleAndExposed(target)
    )
      target.focus();
  }

  function rowCurrent(source: BoundCollectionPage<ChooserCollectionRow>, row: ChooserCollectionRow, episode: number) {
    return (
      retained(episode) &&
      !busyRef.current &&
      !issueRef.current &&
      pageRef.current === source &&
      source.rows.includes(row)
    );
  }

  function inspect(row: ChooserCollectionRow, trigger: HTMLButtonElement) {
    if (!callbacks.current.hydrated || !rowCurrent(page, row, version.current)) return;
    const receivedRow = { row, page, episode: version.current, trigger };
    inspectionRef.current = receivedRow;
    setInspection(receivedRow);
  }

  function closeInspection(receivedRow: InspectedDestination) {
    if (inspectionRef.current !== receivedRow) return;
    const restoreTrigger =
      rowCurrent(receivedRow.page, receivedRow.row, receivedRow.episode) && isVisibleAndExposed(receivedRow.trigger);
    retireInspection();
    if (restoreTrigger) receivedRow.trigger.focus();
    else focusVisibleHeading();
  }

  async function load(visit: SubjectCollectionVisit, control: HTMLElement, keyboard: boolean) {
    const episode = ++version.current;
    const intent = keyboard ? beginFocusIntent(episode, control) : null;
    if (!intent) focusIntent.current = null;
    busyRef.current = true;
    retireInspection();
    setBusy(true);
    setIssue(null);
    setPage((currentPage) => replaceCollectionPage(currentPage, [], null, visit));
    // Move a deliberate keyboard read once, before a pointer choice or newer selection can land.
    if (intent && live.current && callbacks.current.current()) {
      focusVisibleHeading();
      if (focusIntent.current === intent && heading.current?.ownerDocument.activeElement === heading.current)
        focusIntent.current = null;
    }
    try {
      const response = await callbacks.current.readPage(visit.cursor);
      if (!retained(episode)) return;
      if (response.state !== 'loaded' || response.collections === null) {
        setIssue(response.state === 'loaded' ? 'unavailable' : response.state);
        return;
      }
      setPage((currentPage) => replaceCollectionPage(currentPage, response.collections ?? [], response.next, visit));
    } catch (error) {
      if (retained(episode)) setIssue(collectionReadFailure(error));
    } finally {
      if (retained(episode)) {
        if (intent) finishFocusIntent(intent);
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  // Mounting the hydrated menu is the request. Defer past effect replay and never retry a failed page implicitly.
  useEffect(() => {
    if (!hydrated || loaded || problem || page.generation || busyRef.current) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || busyRef.current || !heading.current || !callbacks.current.current()) return;
      void load(firstCollectionVisit(), heading.current, false);
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, loaded, problem, page.generation]);

  function choose(row: ChooserCollectionRow, source: BoundCollectionPage<ChooserCollectionRow>, episode: number) {
    const admission = callbacks.current;
    if (
      !rowCurrent(source, row, episode) ||
      !isCuratedWriteDestination(row) ||
      !row.visibility ||
      !admission.hydrated ||
      !admission.csrfToken ||
      retry ||
      pending ||
      !admission.admitted
    )
      return;
    // A newer selection retires a pending heading redirect from an older read.
    focusIntent.current = null;
    const target = { id: row.id, title: row.title, visibility: row.visibility };
    setSelected(target);
    callbacks.current.onSelect(target);
  }

  const destinations = issue ? [] : page.rows.filter(isCuratedWriteDestination);
  const occurrences = new Map(publicRows?.map((row) => [row.id, row.multiplicity]));
  const canChoose = hydrated && !!csrfToken && admitted && !pending && !retry;
  const inspected = inspection && rowCurrent(inspection.page, inspection.row, inspection.episode) ? inspection : null;
  return (
    <div
      className="mt-2 w-full min-w-0 border-t pt-3"
      onClickCapture={(event) => {
        activationDetail.current = event.detail;
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter') activationDetail.current = 0;
      }}
    >
      <h3 ref={heading} tabIndex={-1} className="mb-1 text-sm font-medium text-muted-foreground">
        {m.library_subject_chooser_heading()}
      </h3>
      {busy ? <p role="status">{m.library_subject_chooser_preparing()}</p> : null}
      {!hydrated && !loaded && page.generation === 0 && !busy ? (
        <form
          method="get"
          action={action}
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void load(
              firstCollectionVisit(),
              event.currentTarget.querySelector<HTMLButtonElement>('button[type="submit"]') ?? event.currentTarget,
              activationDetail.current === 0,
            );
          }}
        >
          <input type="hidden" name="slot" value="collections" />
          <Button className="ui-control" variant="outline" type="submit">
            {m.library_subject_load_collections()}
          </Button>
        </form>
      ) : null}
      {loaded || page.generation > 0 || busy || issue ? (
        <>
          {issue ? (
            <div role="alert" className="space-y-2 text-sm text-muted-foreground">
              <p>
                {issue === 'expired'
                  ? m.library_subject_continuation_expired()
                  : issue === 'closed'
                    ? m.library_subject_closed()
                    : m.library_subject_unavailable()}
              </p>
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={busy || !hydrated}
                onClick={(event) => void load(firstCollectionVisit(), event.currentTarget, event.detail === 0)}
              >
                {m.library_subject_continuation_restart()}
              </Button>
            </div>
          ) : null}
          {!issue && !busy && destinations.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {page.next
                ? m.library_subject_chooser_empty_page()
                : page.visit.page > 1
                  ? m.library_subject_continuation_exhausted()
                  : m.library_subject_no_curated_collections()}
            </p>
          ) : null}
          {!issue && destinations.length ? (
            <ul data-collection-rows>
              {destinations.map((collection) => (
                <li key={collection.id} className="flex min-w-0 items-center gap-1 py-1 sm:py-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    className={rowClass}
                    type="button"
                    aria-pressed={!addedId && selected?.id === collection.id}
                    disabled={!canChoose || !collection.visibility}
                    // Effect replay can advance the episode without replacing the received page.
                    onClick={(event) => {
                      // A previous inspection can show a different destination and audience above this review.
                      if (inspectionRef.current) retireInspection();
                      selectionTrigger.current = event.currentTarget;
                      choose(collection, page, version.current);
                    }}
                  >
                    {addedId === collection.id ? (
                      <Check aria-hidden className="size-5 text-primary" />
                    ) : (
                      <Library aria-hidden className="size-5 text-muted-foreground" />
                    )}
                    <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
                      <span data-collection-title className="text-base">
                        {collection.title}
                      </span>
                      <span className="text-sm font-normal text-muted-foreground">
                        {audience(collection.visibility)} ·{' '}
                        {collection.memberCount === undefined
                          ? m.discovery_count_unavailable()
                          : collectionItemCount(collection.memberCount, locale)}
                        {collection.visibility === 'public' &&
                          addedId !== collection.id &&
                          occurrences.has(collection.id) && (
                            <> · {m.library_subject_multiplicity({ count: occurrences.get(collection.id)! })}</>
                          )}
                      </span>
                    </span>
                  </Button>
                  <Button
                    className="size-11 text-muted-foreground"
                    size="sm"
                    type="button"
                    variant="ghost"
                    data-collection-inspect
                    aria-label={m.library_destination_inspect_named({ title: collection.title })}
                    aria-expanded={inspected?.row === collection}
                    disabled={!hydrated}
                    onClick={(event) => inspect(collection, event.currentTarget)}
                  >
                    <Info aria-hidden className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {inspected ? (
            <ReceivedCollectionDetails
              row={inspected.row}
              canChoose={canChoose && !!inspected.row.visibility}
              onClose={() => closeInspection(inspected)}
              onChoose={() => {
                if (inspectionRef.current !== inspected) return;
                const keyboardChoice = activationDetail.current === 0;
                selectionTrigger.current = inspected.trigger;
                choose(inspected.row, inspected.page, inspected.episode);
                if (!keyboardChoice) {
                  if (inspectionRef.current !== inspected) return;
                  retireInspection();
                  return;
                }
                closeInspection(inspected);
              }}
            />
          ) : null}
          {!issue && (page.next || page.visit.page > 1) ? (
            <div className="mt-3 flex min-w-0 flex-wrap gap-2">
              {previousCollectionVisit(page.visit) ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={busy || !hydrated}
                  onClick={(event) => {
                    const previous = previousCollectionVisit(page.visit);
                    if (previous) void load(previous, event.currentTarget, event.detail === 0);
                  }}
                >
                  {m.library_subject_continuation_previous()}
                </Button>
              ) : null}
              {page.visit.page > 1 ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={busy || !hydrated}
                  onClick={(event) => void load(firstCollectionVisit(), event.currentTarget, event.detail === 0)}
                >
                  {m.library_subject_continuation_restart()}
                </Button>
              ) : null}
              {page.next && !issue ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={busy || !hydrated}
                  onClick={(event) =>
                    void load(nextCollectionVisit(page.visit, page.next), event.currentTarget, event.detail === 0)
                  }
                >
                  {m.library_subject_continuation_next()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {selected && !addedId ? (
        <div
          data-add-collection-review
          className="sticky bottom-0 mt-3 flex min-w-0 flex-wrap items-center gap-2 border-t bg-background py-2"
        >
          <p role="status" className="w-full min-w-0 text-sm wrap-anywhere">
            <span className="block max-h-20 overflow-y-auto font-medium">
              {subject.label} → {selected.title}
            </span>
            {!destinationChanged && (
              <>
                <span className="font-medium">{audience(selected.visibility)}</span>
                <span className="text-muted-foreground"> · {m.library_subject_add_occurrence()}</span>
                {selected.visibility === 'public' && (
                  <span className="block">{m.library_visibility_public_note()}</span>
                )}
                {selected.visibility === 'unlisted' && (
                  <span className="block">{m.library_visibility_unlisted_note()}</span>
                )}
              </>
            )}
          </p>
          {notice && (
            <p role="alert" className="w-full text-sm">
              {notice}
            </p>
          )}
          {!retry && (
            <Button
              type="button"
              variant="ghost"
              className="ui-control ms-auto min-h-11"
              disabled={pending}
              onClick={() => {
                setSelected(null);
                onSelect(null);
                if (isVisibleAndExposed(selectionTrigger.current)) selectionTrigger.current.focus();
                else focusVisibleHeading();
              }}
            >
              {m.action_cancel()}
            </Button>
          )}
          <Button
            className="ui-control min-h-11"
            type="button"
            disabled={!hydrated || !csrfToken || !admitted || pending || !selected.visibility || destinationChanged}
            aria-busy={pending || undefined}
            onClick={(event) => {
              if (!callbacks.current.current() || !live.current || pending || addedId) return;
              const button = event.currentTarget;
              if (event.detail === 0 && button.ownerDocument.activeElement === button)
                beginFocusIntent(version.current, button, selected.id);
              if (retry) retry();
              else onConfirm(selected.id);
            }}
          >
            {pending
              ? m.library_collection_save_pending()
              : retry
                ? m.library_selection_retry()
                : m.library_subject_add_confirm()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

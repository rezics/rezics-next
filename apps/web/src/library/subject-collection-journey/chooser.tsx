import { capabilityLabels } from '../collections/collection-capabilities';
import { useConfirmedPlacements } from './confirmed';
import { collectionItemCount } from '../../shell/collection-item-count';
import { buttonVariants, Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { collectionFindHref } from '../../subject/collection-return';
import { compareCollectionTitles } from '../collections/collection-comparison';
import { mineCollectionsTitleLimit } from '../collections/directory/mine-collections-address';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
  type ReactNode,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { visibilityLabel } from '../collections/editor/collection-visibility-field';
import { CollectionAddReview, collectionAddLabel } from '../collections/editor/collection-add-review';
import { Check, ChevronRight, Circle, CircleCheck, Info, Search, X } from 'lucide-react';
import type { SubjectReference } from '../subject-ref';
import { ReceivedCollectionDetails } from '../subject-collection-choice-reading/details';
import {
  collectionReadFailure,
  chooserDestinations,
  emptyCollectionPage,
  isCuratedWriteDestination,
  replaceCollectionPage,
  type BoundCollectionPage,
  type CapturedChooserTarget,
  type PublicCollectionRow,
  type ChooserCollectionRow,
} from './model';
import {
  firstCollectionVisit,
  nextCollectionVisit,
  previousCollectionVisit,
  type SubjectCollectionVisit,
} from './visit';

const rowClass =
  'ui-control h-auto min-w-0 flex-1 justify-start gap-2 rounded-md px-2 py-2 text-start whitespace-normal aria-pressed:bg-accent aria-pressed:inset-ring aria-pressed:inset-ring-primary';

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
  createAction?: ReactNode;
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
  readPage: (cursor?: string, title?: string) => Promise<ChooserCollectionsRead>;
  onSelect: (target: CapturedChooserTarget | null) => void;
  onConfirm: (collectionId: string) => void;
};

export function CollectionReceipt({
  addedId,
  receipt,
  locale,
  subjectId,
  readerHref,
  receiptStatus,
}: {
  addedId: string;
  receipt: CapturedChooserTarget | null | undefined;
  locale: string;
  subjectId: string;
  readerHref?: string;
  receiptStatus: RefObject<HTMLParagraphElement | null>;
}) {
  return (
    <nav
      className="mt-2 flex flex-col gap-1 border-t pt-3 sm:flex-row sm:flex-wrap"
      aria-label={m.library_subject_heading()}
    >
      <p
        ref={receiptStatus}
        tabIndex={-1}
        role="status"
        className="flex w-full flex-wrap justify-between gap-1 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span className="inline-flex items-center gap-1 font-medium">
          <Check aria-hidden className="size-4" />
          {m.library_subject_collection_added()}
        </span>
        {receipt?.id === addedId && receipt.visibility && (
          <span className="text-muted-foreground">{audience(receipt.visibility)}</span>
        )}
      </p>
      <a
        className={buttonVariants({
          variant: 'link',
          className: 'ui-control h-auto whitespace-normal wrap-anywhere',
        })}
        href={collectionFindHref(
          locale,
          addedId,
          subjectId,
          receipt?.id === addedId ? receipt.addedMemberId : undefined,
        )}
      >
        {m.library_subject_collection_open({
          title: receipt?.id === addedId ? (receipt.distinction ?? receipt.title) : addedId,
        })}
      </a>
      {readerHref && (
        <a className={buttonVariants({ variant: 'link' })} href={readerHref}>
          {m.library_subject_return_reader()}
        </a>
      )}
    </nav>
  );
}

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
      {addedId ? (
        <CollectionReceipt
          addedId={addedId}
          receipt={receipt}
          locale={locale}
          subjectId={props.subject.id}
          readerHref={readerHref}
          receiptStatus={receiptStatus}
        />
      ) : null}
      <ChooserVisit key={visit} {...props} receiptStatus={receiptStatus} />
    </>
  );
}

function ChooserVisit({
  subject,
  locale,
  action,
  createAction,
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
  const [expanded, setExpanded] = useState(false);
  const firstExtra = useRef<HTMLLIElement>(null);
  const expandFocus = useRef(false);
  useLayoutEffect(() => {
    if (!expandFocus.current) return;
    expandFocus.current = false;
    if (expanded && callbacks.current.current())
      firstExtra.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus();
  }, [expanded]);
  const [prefix, setPrefix] = useState('');
  const [draft, setDraft] = useState('');
  const review = useRef<HTMLParagraphElement>(null);
  const reviewId = useId();
  const focusReview = useRef(!!receipt?.created);
  const [selected, setSelected] = useState<CapturedChooserTarget | null>(addedId ? null : (receipt ?? null));
  const selectionTrigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!selected || addedId) return;
    if (focusReview.current) review.current?.focus({ preventScroll: true });
    focusReview.current = false;
    review.current?.parentElement?.scrollIntoView?.({ block: 'nearest' });
  }, [selected, addedId]);
  const [inspection, setInspection] = useState<InspectedDestination | null>(null);
  const inspectionRef = useRef(inspection);
  const inspectionReturn = useRef<'trigger' | 'heading' | null>(null);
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
    retireInspection(focusWasInChoices ? 'heading' : null);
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

  function retireInspection(target: 'trigger' | 'heading' | null = null) {
    if (inspectionRef.current) inspectionReturn.current = target;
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
    inspectionReturn.current = null;
    inspectionRef.current = receivedRow;
    setInspection(receivedRow);
  }

  function closeInspection(receivedRow: InspectedDestination) {
    if (inspectionRef.current !== receivedRow) return;
    retireInspection('trigger');
  }

  async function load(visit: SubjectCollectionVisit, control: HTMLElement, keyboard: boolean, title = prefix) {
    if (busyRef.current || !live.current || !callbacks.current.current()) return;
    if (visit.page > 1) setExpanded(true);
    setPrefix(title);
    setDraft(title);
    const episode = ++version.current;
    const intent = keyboard ? beginFocusIntent(episode, control) : null;
    if (!intent) focusIntent.current = null;
    busyRef.current = true;
    retireInspection(keyboard ? 'heading' : null);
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
      const response = await callbacks.current.readPage(visit.cursor, title || undefined);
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

  // A conflict retires the audience shown on the old row. Rediscover the destination
  // through the private title search, even if the change moved it to another page.
  // Never select a result by title or retry the command with a new audience.
  const rechecked = useRef<CapturedChooserTarget | null>(null);
  useLayoutEffect(() => {
    if (!destinationChanged || !selected) {
      rechecked.current = null;
      return;
    }
    if (pending || busy || rechecked.current === selected || !heading.current || !callbacks.current.current()) return;
    rechecked.current = selected;
    void load(firstCollectionVisit(), heading.current, false, selected.title);
  }, [destinationChanged, selected, pending, busy]);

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
    const distinction =
      comparisons.get(row.id)?.label ?? (row.presentationLabel ? `${row.title} · ${row.presentationLabel}` : undefined);
    const target = {
      id: row.id,
      title: row.title,
      visibility: row.visibility,
      ...(distinction ? { distinction } : {}),
      ...(destinations.some((item) => item.row === row && item.included) ? { included: true } : {}),
    };
    focusReview.current = activationDetail.current === 0;
    setSelected(target);
    callbacks.current.onSelect(target);
  }

  // The next selection replaces the receipt. Keep its exact placement for this
  // visit even when a fresh count puts it beyond the three preview members.
  const [placed, setPlaced] = useState<{ id: string; memberId: string | undefined } | null>(null);
  const memberId = receipt?.id === addedId ? receipt?.addedMemberId : undefined;
  if (addedId && (placed?.id !== addedId || placed.memberId !== memberId)) {
    setPlaced({ id: addedId, memberId });
  }
  const confirmed = useConfirmedPlacements(page.rows, addedId);
  const includedId =
    addedId ?? (placed && page.rows.some((row) => row.id === placed.id && row.memberCount !== 0) ? placed.id : null);
  const destinations = issue ? [] : chooserDestinations(page.rows, subject, publicRows, includedId, confirmed);
  function placementHref(id: string) {
    return collectionFindHref(
      locale,
      id,
      subject.id,
      placed?.id === id && id === includedId ? placed.memberId : undefined,
    );
  }
  const comparisons = compareCollectionTitles(destinations.map((item) => item.row));
  const refreshed =
    destinationChanged && !pending && !busy ? destinations.find(({ row }) => row.id === selected?.id)?.row : undefined;
  const pressedId = !addedId && !destinationChanged ? selected?.id : undefined;
  const searchable = hydrated && (prefix || page.next || page.visit.page > 1 || destinations.length > 4);
  const collapsed = hydrated && !prefix && !expanded && destinations.length > 5;
  const visible = collapsed ? destinations.slice(0, 4) : destinations;
  const canChoose = hydrated && !!csrfToken && admitted && !pending && !retry;
  const inspected = inspection && rowCurrent(inspection.page, inspection.row, inspection.episode) ? inspection : null;
  return (
    <div
      className="mt-2 w-full min-w-0 border-t pt-1"
      onClickCapture={(event) => {
        activationDetail.current = event.detail;
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter') activationDetail.current = 0;
      }}
    >
      {selected && !addedId ? (
        <div
          data-add-collection-review
          className="flex min-w-0 flex-wrap items-center gap-2 border-b bg-background pt-2 pb-3"
        >
          <p
            id={reviewId}
            ref={review}
            tabIndex={-1}
            role="status"
            className="grid w-full min-w-0 gap-1 text-sm wrap-anywhere"
          >
            {selected.created && <span className="block">{m.library_subject_chooser_created()}</span>}
            <bdi className="block max-h-20 overflow-y-auto font-medium">{subject.label}</bdi>
            <CollectionAddReview
              title={
                <bdi>
                  {refreshed
                    ? (comparisons.get(refreshed.id)?.label ?? refreshed.title)
                    : (selected.distinction ?? selected.title)}
                </bdi>
              }
              changed={destinationChanged}
              visibility={destinationChanged ? refreshed?.visibility : selected.visibility}
            />
            {!destinationChanged && (
              <span className="text-muted-foreground">
                {retry ? m.library_subject_add_unconfirmed() : m.library_subject_add_occurrence()}
              </span>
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
            className="ui-control h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
            type="button"
            aria-describedby={reviewId}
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
                ? m.library_subject_retry_add()
                : destinationChanged || !selected.visibility
                  ? m.library_subject_add_confirm()
                  : selected.included
                    ? m.library_subject_chooser_repeat()
                    : collectionAddLabel(selected.visibility)}
          </Button>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
        <h3 ref={heading} tabIndex={-1} className="mb-1 text-sm font-medium text-muted-foreground">
          {m.library_subject_chooser_heading()}
        </h3>
        {createAction}
      </div>
      {searchable && (
        <form
          role="search"
          aria-label={m.library_subject_chooser_heading()}
          className="flex min-w-0 items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            void load(firstCollectionVisit(), event.currentTarget, activationDetail.current === 0, draft.trim());
          }}
        >
          <Input
            type="search"
            autoComplete="off"
            value={draft}
            maxLength={mineCollectionsTitleLimit}
            placeholder={m.library_collections_prefix()}
            aria-label={m.library_collections_search()}
            onChange={(event) => setDraft(event.currentTarget.value)}
            disabled={busy || pending || !!retry}
          />
          {prefix && (
            <Button
              type="button"
              variant="ghost"
              className="size-11"
              aria-label={m.header_search_clear()}
              disabled={busy || pending || !!retry}
              onClick={(event) => void load(firstCollectionVisit(), event.currentTarget, event.detail === 0, '')}
            >
              <X aria-hidden />
            </Button>
          )}
          <Button
            type="submit"
            variant="ghost"
            className="size-11"
            aria-label={m.search_submit()}
            disabled={busy || pending || !!retry}
          >
            <Search aria-hidden />
          </Button>
        </form>
      )}
      {prefix && !issue && !busy && (destinations.length > 0 || page.next || page.visit.page > 1) && (
        <p className="text-sm text-muted-foreground" role="status">
          {m.library_collections_matches({ title: prefix, count: destinations.length })}
        </p>
      )}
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
                  : prefix
                    ? m.library_collections_no_prefix({ title: prefix })
                    : m.library_subject_no_curated_collections()}
            </p>
          ) : null}
          {!issue && destinations.length ? (
            <ul data-collection-rows>
              {visible.map(({ row: collection, included, count }, index) => (
                <li key={collection.id} ref={index === 4 ? firstExtra : undefined}>
                  <div className="flex min-w-0 items-center gap-1 py-1 sm:py-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      className={rowClass}
                      type="button"
                      aria-pressed={pressedId === collection.id}
                      disabled={!canChoose || !collection.visibility}
                      // Effect replay can advance the episode without replacing the received page.
                      onClick={(event) => {
                        if (inspectionRef.current) retireInspection();
                        selectionTrigger.current = event.currentTarget;
                        choose(collection, page, version.current);
                      }}
                    >
                      {pressedId === collection.id ? (
                        <CircleCheck aria-hidden className="size-4 shrink-0 text-primary" />
                      ) : (
                        <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
                        <span data-collection-title className="text-base">
                          {collection.title}
                        </span>
                        {comparisons.has(collection.id) && (
                          <span className="text-sm font-normal">{comparisons.get(collection.id)?.note}</span>
                        )}
                        <span className="text-sm font-normal text-muted-foreground">
                          {[
                            audience(collection.visibility),
                            collection.capabilities?.length ? capabilityLabels(collection.capabilities) : null,
                            collection.presentationLabel ??
                              (collection.presentationKind === null ? m.library_collection_mixed_label() : null),
                            confirmed.has(collection.id)
                              ? null
                              : collection.memberCount === undefined
                                ? m.discovery_count_unavailable()
                                : collectionItemCount(collection.memberCount, locale),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </Button>
                    {included && (
                      <a
                        className="ui-control inline-flex max-w-[35%] shrink-0 items-center text-sm font-medium text-primary hover:underline"
                        href={placementHref(collection.id)}
                      >
                        {count ? m.library_subject_multiplicity({ count }) : m.library_subject_chooser_included()}
                        <span className="sr-only">
                          {' · '}
                          {m.library_subject_collection_open({
                            title: comparisons.get(collection.id)?.label ?? collection.title,
                          })}
                        </span>
                        <ChevronRight aria-hidden className="size-4 shrink-0" />
                      </a>
                    )}
                    <Button
                      className="size-11 text-muted-foreground"
                      size="sm"
                      type="button"
                      variant="ghost"
                      data-collection-inspect
                      aria-label={m.library_destination_inspect_named({
                        title: comparisons.get(collection.id)?.label ?? collection.title,
                      })}
                      aria-haspopup="dialog"
                      disabled={!hydrated}
                      onClick={(event) => inspect(collection, event.currentTarget)}
                    >
                      <Info aria-hidden className="size-4" />
                    </Button>
                  </div>
                  {inspected && inspected.row === collection ? (
                    <ReceivedCollectionDetails
                      row={inspected.row}
                      countStale={confirmed.has(collection.id)}
                      href={placementHref(inspected.row.id)}
                      canChoose={canChoose && !!inspected.row.visibility}
                      finalFocus={() => {
                        if (!live.current || !callbacks.current.current() || windowBlurred.current) return false;
                        if (inspectionReturn.current === 'heading') return heading.current ?? false;
                        return inspectionReturn.current === 'trigger' &&
                          rowCurrent(inspected.page, inspected.row, inspected.episode)
                          ? inspected.trigger
                          : false;
                      }}
                      onClose={() => closeInspection(inspected)}
                      onChoose={() => {
                        if (inspectionRef.current !== inspected) return;
                        selectionTrigger.current = inspected.trigger;
                        choose(inspected.row, inspected.page, inspected.episode);
                        if (inspectionRef.current === inspected) retireInspection();
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {!issue && (collapsed || page.next || page.visit.page > 1) ? (
            <div className="mt-3 flex min-w-0 flex-wrap gap-2">
              {collapsed && (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  onClick={(event) => {
                    expandFocus.current = event.detail === 0;
                    setExpanded(true);
                  }}
                >
                  {m.library_subject_chooser_more({ count: destinations.length - visible.length })}
                </Button>
              )}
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
              {page.next && !collapsed ? (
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
    </div>
  );
}

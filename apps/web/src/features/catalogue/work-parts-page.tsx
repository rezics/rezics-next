import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { IdentifierDetail } from '../../resource-identifier';
import { ScreenPartCreation } from './screen-part-actions';
import { ResourceDetails } from '../../resource-details';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { RelationDraftNavigation } from './relation-draft-navigation';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { useMemo, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useRelationWindows, type RelationCoordinate } from './relation-windows';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { mapPicker } from '../../search/picker-suggestions';
import { scopedChoices, type ScopedTargetSearch } from './credit-fields';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { CandidateValue } from '../pages/scalar-value';
import { ViewHeading } from '../pages/view-heading';
import { coverSrc } from '../../media/cover-src';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import type { RelationTransport, RelationDraft, RelationSlot } from '../../subject/relation-candidates';
import { m } from '../../paraglide/messages.js';
import { RelationEditor } from './relation-editor';
import { useConsentFocus } from './statement-consent-focus';
import { partCorrection, type WorkPartsRead, type PartStream, type PartRow } from './work-parts';
import { episodeMembershipProperty, locateCreatedChild, screenSeriesId } from './screen-episode-membership.ts';
import {
  admitOrderingDrafts,
  advanceOrderingReview,
  canIncludeOrderingDraft,
  concealOrderingCommands,
  currentPosition,
  discardUnsentOrdering,
  includedOrderingChanges,
  markOrderingPresence,
  orderingFingerprint,
  orderingKey,
  pageOrderingDrafts,
  recordOrderingResult,
  sealOrdering,
  sendOrdering,
  stageOrderingSelection,
  type OrderingDraft,
  type OrderingReview,
} from './work-parts-ordering';
import { WorkPartsOrderingBoard, WorkPartsOrderingSelect } from './work-parts-ordering-view';

export type WorkPartsTransport = {
  read: (stream?: string, cursor?: string, session?: string) => Promise<WorkPartsRead>;
  relation: (holder: string) => RelationTransport;
};
type Correction = {
  key: string;
  id: string;
  statement: RelationDraft;
  slot?: RelationSlot;
  positionEditable: boolean;
  session?: string | undefined;
};
type OpeningFocus = { instance: number; active: () => boolean; cancel: () => void };

type OpenDraft = Correction & { instance: number } & (
    | { confirmClose: true; returnFocus: HTMLElement }
    | { confirmClose: false; sourceStream: string }
  );

const actionClassName = 'ui-control';
const linkClassName = 'block w-fit max-w-full font-sans font-semibold underline';

/** Each opened assertion owns the existing editor's independent draft, request key and exact-slot review. */
export const WorkPartsPage = catalogueEditor(WorkPartsPageLive);

function WorkPartsPageLive({
  id,
  locale,
  transport,
  search,
  initial,
  child,
  initialStream,
}: {
  id: string;
  locale: string;
  transport: WorkPartsTransport;
  search: ScopedTargetSearch;
  initial?: WorkPartsRead | undefined;
  child?: string | undefined;
  initialStream?: string | undefined;
}) {
  const streamId = useId();
  const addHeading = useRef<HTMLHeadingElement>(null);
  const orderingBoard = useRef<HTMLDivElement>(null);
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const locatedChild = screenSeriesId(child);
  const membership = 'inverse:' + episodeMembershipProperty;
  const target = locatedChild && !initialStream ? locatedChild : undefined;
  const query = useRelationWindows<WorkPartsRead>({
    queryKey: ['work-parts', id, locale, initialStream, target, lifetime.generation],
    read: transport.read,
    current: lifetime.active,
    stream: target ? membership : initialStream,
    locate: target ? (value) => value.ok && !!locateCreatedChild(value.rows, target) : undefined,
    initial,
  });
  const [page, setPage] = useState<Extract<WorkPartsRead, { ok: true }>>();
  const [failure, setFailure] = useState<
    Extract<WorkPartsRead, { ok: false }> & {
      address: RelationCoordinate;
      requested: string | undefined;
    }
  >();
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<OpenDraft[]>([]);
  const nextDraftInstance = useRef(0);
  const focusAfterOpen = useRef<OpeningFocus | undefined>(undefined);
  useLayoutEffect(() => () => focusAfterOpen.current?.cancel(), []);
  const focusAfterClose = useRef<OpenDraft | undefined>(undefined);
  const readFocus = useConsentFocus();
  const readSequence = useRef(0);
  const sliceStatus = useRef<HTMLParagraphElement>(null);
  const readFailure = useRef<HTMLParagraphElement>(null);
  const [part, setPart] = useState<EntityPickerSubject[]>([]);
  const [ordering, setOrdering] = useState<OrderingDraft[]>([]);
  const [orderingReview, setOrderingReview] = useState<OrderingReview>({ status: 'closed' });
  const [reviewing, setReviewing] = useState<OrderingDraft>();
  const running = useRef(false);
  const session = useRef<string | undefined>(undefined);
  const cursor = useRef<string | undefined>(undefined);
  const currentCursor = page ? cursor.current : query.address.cursor;
  const trail = useRef<PageTrail>(startTrail(undefined));
  const position: PageTrail = page ? trail.current : { page: query.previous.length + 1, prior: query.previous };
  const read = page ?? (query.data?.ok ? query.data : undefined);
  const error = failure ?? (!page && query.data && !query.data.ok ? query.data : undefined);
  const concealed = !!error || (!page && query.isError);
  const stream = read?.stream;
  useLoadingFeedback(busy);
  const sliceRevision = useRef(0);
  // Slice controls retire separately from independently opened corrections.
  const slice = useCatalogueLifetime(JSON.stringify([stream?.key, currentCursor, sliceRevision.current]), lifetime);
  // Page changes can remount the source button. Only the same admitted assertion can replace it.
  function correctionId(streamKey: string, key: string) {
    return `${streamId}-correct-${streamKey}-${key}`;
  }
  function returnToSource(draft: OpenDraft) {
    if (!lifetime.active() || concealed) return;
    const status = sliceStatus.current;
    const target = draft.confirmClose
      ? draft.returnFocus
      : status?.ownerDocument.getElementById(correctionId(draft.sourceStream, draft.key));
    if (target?.isConnected && !target.closest('[hidden], [inert]')) target.focus();
    else status?.focus();
  }
  useLayoutEffect(() => {
    const closing = focusAfterClose.current;
    focusAfterClose.current = undefined;
    if (closing) returnToSource(closing);
  }, [drafts]);
  const title = pickText(read?.public.subject.labels ?? {}, locale);
  async function load(
    key = stream?.key,
    next?: string,
    event?: Pick<MouseEvent<HTMLButtonElement>, 'currentTarget' | 'detail'>,
    retry?: RelationCoordinate,
  ) {
    if (!slice.active()) return;
    // A new read action cancels orientation even when the transport is already busy.
    readFocus.cancel();
    if (running.current) return;
    if (key !== stream?.key || next !== currentCursor) {
      slice.retire();
      sliceRevision.current++;
    }
    const sequence = ++readSequence.current;
    const revision = sliceRevision.current;
    const opener = event?.currentTarget;
    let complete = false;
    let outcome: 'slice' | 'failure' = 'slice';
    readFocus.begin(
      event,
      // The requesting slice can retire at start; the resulting slice owns completion.
      () => lifetime.active() && readSequence.current === sequence && sliceRevision.current === revision,
      () => {
        const survives =
          opener?.isConnected && !opener.disabled && !opener.closest('[hidden], [inert], [aria-hidden="true"]');
        if (survives) return opener;
        const boundary = outcome === 'slice' ? sliceStatus.current : readFailure.current;
        return boundary?.closest('[hidden]') ? null : boundary;
      },
      () => complete,
    );
    running.current = true;
    setBusy(true);
    const start = retry ?? {
      stream: key,
      cursor: next,
      session: session.current ?? (query.data?.ok ? query.data.session : undefined),
    };
    try {
      const { value, address } = await query.load(start, {
        exact: !!currentCursor && next === currentCursor && key === stream?.key,
        prior: key === stream?.key && next ? [...position.prior, currentCursor] : [],
      });
      if (!lifetime.active()) return;
      if (!value.ok) {
        outcome = 'failure';
        setFailure({ ...value, address, requested: next });
        setOrdering((previous) => concealOrderingCommands(previous));
        return;
      }
      setPage(value);
      session.current = value.session ?? address.session;
      trail.current =
        retry && !read
          ? position
          : next && key === stream?.key
            ? advanceTrail(position, currentCursor, next, position.prior.includes(next) ? 'previous' : 'next')
            : startTrail(next);
      cursor.current = address.cursor;
      setFailure(undefined);
      setPart([]);
      setOrdering((previous) =>
        markOrderingPresence(admitOrderingDrafts(previous, value.stream, value.rows, address.cursor), value.rows),
      );
    } catch {
      if (!lifetime.active()) return;
      outcome = 'failure';
      setFailure({ ok: false, reason: 'unavailable', address: start, requested: next });
      setOrdering((previous) => concealOrderingCommands(previous));
    } finally {
      if (!lifetime.active()) return;
      complete = true;
      running.current = false;
      setBusy(false);
    }
  }
  function orientOpening(instance: number, opener: HTMLElement, keyboard: boolean) {
    focusAfterOpen.current?.cancel();
    focusAfterOpen.current = undefined;
    const document = opener.ownerDocument;
    if (!keyboard || document.activeElement !== opener) return;
    let moved = false;
    const cancel = () => {
      moved = true;
      document.removeEventListener('focusin', cancel);
    };
    document.addEventListener('focusin', cancel);
    focusAfterOpen.current = {
      instance,
      active: () =>
        !moved && slice.active() && lifetime.active() && opener.isConnected && document.activeElement === opener,
      cancel,
    };
  }
  function focusOpening(instance: number, heading: HTMLHeadingElement) {
    const intent = focusAfterOpen.current;
    if (!intent || intent.instance !== instance) return;
    focusAfterOpen.current = undefined;
    const admitted = intent.active();
    intent.cancel();
    if (admitted && heading.isConnected && !heading.closest('[hidden]')) heading.focus();
  }
  function open(row: PartRow, selected: PartStream, returnFocus: HTMLElement, keyboard: boolean) {
    if (!slice.active()) return;
    const correction = partCorrection(row, selected);
    if (!correction) return;
    const key = orderingKey(row);
    const instance = drafts.find((draft) => draft.key === key)?.instance ?? ++nextDraftInstance.current;
    orientOpening(instance, returnFocus, keyboard);
    setDrafts((previous) =>
      previous.some((draft) => draft.key === key)
        ? [...previous]
        : [
            ...previous,
            { ...correction, key, session: read?.session, instance, sourceStream: selected.key, confirmClose: false },
          ],
    );
  }
  const allowedChildren = useMemo(
    () =>
      (read?.episodeCreate || read?.seasonCreate) &&
      stream?.direction === 'inverse' &&
      stream.property === 'schema:isPartOf'
        ? [...(read.seasonCreate ? ['schema:TVSeason'] : []), ...(read.episodeCreate ? ['schema:Episode'] : [])]
        : undefined,
    [stream, read?.episodeCreate, read?.seasonCreate],
  );
  const searchParts = useMemo<ScopedTargetSearch>(
    () =>
      !allowedChildren
        ? search
        : mapPicker(scopedChoices(search, allowedChildren), (matches) =>
            matches.filter((item) => allowedChildren.includes(item.types[0] ?? '')),
          ),
    [allowedChildren, search],
  );
  function add(returnFocus: HTMLElement, keyboard: boolean) {
    if (!slice.active()) return;
    if (!stream || !part[0] || (allowedChildren && !allowedChildren.includes(part[0].types[0] ?? ''))) return;
    const holder = stream.direction === 'forward' ? id : part[0].id;
    const target = stream.direction === 'forward' ? part[0].id : id;
    const key = `${holder}:${stream.property}:${target}`;
    const instance = drafts.find((draft) => draft.key === key)?.instance ?? ++nextDraftInstance.current;
    orientOpening(instance, returnFocus, keyboard);
    setDrafts((previous) =>
      previous.some((draft) => draft.key === key)
        ? [...previous]
        : [
            ...previous,
            {
              key,
              id: holder,
              positionEditable: stream.positionEditable,
              session: read?.session,
              statement: {
                property: { id: stream.property, data_type: 'wikibase-item' },
                value: { type: 'value', content: target },
                qualifiers: [],
                references: [],
              },
              instance,
              returnFocus,
              confirmClose: true,
            },
          ],
    );
  }
  function closeDraft(instance: number) {
    setDrafts((previous) => {
      const closing = previous.find((draft) => draft.instance === instance);
      if (!closing) return previous;
      focusAfterClose.current = closing;
      return previous.filter((draft) => draft.instance !== instance);
    });
  }
  const admittedOrdering = admitOrderingDrafts(ordering, stream, read?.rows ?? [], currentCursor);
  const fingerprint = orderingFingerprint(admittedOrdering);
  const nextOrderingReview = advanceOrderingReview(orderingReview, fingerprint);
  if (
    nextOrderingReview.status !== orderingReview.status ||
    (nextOrderingReview.status !== 'closed' &&
      orderingReview.status !== 'closed' &&
      nextOrderingReview.fingerprint !== orderingReview.fingerprint)
  )
    setOrderingReview(nextOrderingReview);
  const pageOrdering = stream ? pageOrderingDrafts(admittedOrdering, stream.key, currentCursor) : [];
  const selectedOrdering = new Set(pageOrdering.filter((draft) => draft.included).map((draft) => draft.key));
  function toggleOrdering(row: PartRow, checked: boolean) {
    if (!slice.active() || !stream) return;
    const next = new Set(selectedOrdering);
    if (checked) next.add(orderingKey(row));
    else next.delete(orderingKey(row));
    setOrdering(stageOrderingSelection(ordering, read?.rows ?? [], stream, next, currentCursor));
  }
  function changeOrdering(draft: OrderingDraft) {
    if (!lifetime.active()) return;
    setOrdering((previous) => previous.map((item) => (item.key === draft.key ? draft : item)));
  }
  function jumpOrdering(key: string) {
    if (!lifetime.active()) return;
    setOrderingReview(advanceOrderingReview(orderingReview, fingerprint, true));
    const heading = document.querySelector<HTMLElement>(`[data-ordering-holder="${CSS.escape(key)}"]`);
    heading?.focus();
    heading?.scrollIntoView?.({ block: 'center' });
  }
  async function submitOrdering() {
    if (!lifetime.active() || running.current) return;
    const changed = includedOrderingChanges(admittedOrdering);
    if (!changed.length) return;
    if (changed.some((draft) => !draft.command) && orderingReview.status !== 'current') return;
    running.current = true;
    const sealed = sealOrdering(admittedOrdering);
    setOrdering(sealed);
    setBusy(true);
    try {
      await sendOrdering(
        sealed,
        (input) => {
          if (!lifetime.active()) throw new Error('Retired catalogue editor');
          return transport.relation(input.id).propose(input);
        },
        (key, result) =>
          lifetime.active() &&
          setOrdering((previous) =>
            previous.map((draft) => (draft.key === key ? recordOrderingResult(draft, result) : draft)),
          ),
      );
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }
  function draftSource(draft: OpenDraft) {
    if (draft.confirmClose || concealed) return null;
    const row =
      stream?.key === draft.sourceStream ? read?.rows.find((item) => orderingKey(item) === draft.key) : undefined;
    if (!row || !stream) return <p className="text-sm text-muted-foreground">{m.work_parts_order_absent({}, o)}</p>;
    const source = partCorrection(row, stream);
    if (!source)
      return (
        <p className="text-sm text-muted-foreground">
          {row.statement ? m.work_parts_order_disabled_holder({}, o) : m.work_parts_assertion_unavailable({}, o)}
        </p>
      );
    const position = currentPosition(source.statement);
    const missing = !source.statement.qualifiers.some((part) => part.property.id === 'schema:position');
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 flex-auto basis-56 wrap-anywhere">
          <p className="font-medium" lang={row.summary?.label?.language}>
            {row.summary
              ? row.summary.label?.value || m.subject_value_unlabelled({}, o)
              : m.work_parts_unresolved({}, o)}
          </p>
          {position ? (
            <p className="text-sm text-muted-foreground">
              {m.work_parts_order_current({}, o)}: <bdi>{position}</bdi>
            </p>
          ) : missing && stream.positionEditable ? (
            <p className="text-sm text-muted-foreground">{m.work_parts_order_missing({}, o)}</p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          className={`${actionClassName} md:pointer-fine:min-h-8`}
          aria-controls={correctionId(draft.sourceStream, draft.key)}
          disabled={busy}
          onClick={(event) => {
            if (slice.active() && event.currentTarget.isConnected) returnToSource(draft);
          }}
        >
          {m.rwworkpart_return({}, o)}
        </Button>
      </div>
    );
  }
  const createdChild = child ? locateCreatedChild(read?.rows ?? [], child) : undefined;
  const createdRow = useRef<HTMLLIElement>(null);
  const arrived = useRef(false);
  useLayoutEffect(() => {
    if (arrived.current || page || !createdChild || !createdRow.current || !lifetime.active()) return;
    arrived.current = true;
    const row = createdRow.current;
    const view = row.ownerDocument.defaultView;
    if (!view || view.scrollY > 0) return;
    const box = row.getBoundingClientRect();
    if (box.top > view.innerHeight - 120) row.scrollIntoView?.({ block: 'start' });
  }, [createdChild, page, lifetime]);
  const failed =
    error?.reason === 'denied'
      ? m.candidate_denied({}, o)
      : error?.reason === 'stale'
        ? m.relation_stale({}, o)
        : error?.reason === 'invalid'
          ? m.candidate_invalid({}, o)
          : m.candidate_unavailable({}, o);
  return (
    <article
      className="mx-auto w-full min-w-0 max-w-4xl space-y-6 [overflow-wrap:anywhere]"
      aria-busy={busy || query.isPending}
    >
      <header className="space-y-2">
        {read && !concealed ? (
          <>
            <div className="flex min-w-0 items-start justify-between gap-2">
              <h1 className="min-w-0 font-serif text-2xl font-semibold leading-tight sm:text-3xl">
                <ContentItemTitleLink
                  stretch={false}
                  className="ui-touch-target inline-flex items-center hover:underline"
                  lang={title.lang ?? undefined}
                  href={subjectViewHref({ id, label: title.text }, locale, 'contents')}
                >
                  {title.text || m.subject_value_unlabelled({}, o)}
                </ContentItemTitleLink>
              </h1>
              <CorrectionIdentityDetails subject={read.public.subject} locale={locale} />
            </div>
            <p className="font-semibold">{m.work_parts_title({}, o)}</p>
          </>
        ) : (
          <ViewHeading label={m.work_parts_title({}, o)} />
        )}
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.work_parts_intro({}, o)}</p>
      </header>
      {query.isPending && <p role="status">{m.candidate_loading({}, o)}</p>}
      {concealed && (
        <p ref={readFailure} role="alert" tabIndex={-1}>
          {failed}
        </p>
      )}
      {concealed && ordering.some((draft) => draft.command) && (
        <p role="status">{m.work_parts_order_retained({}, o)}</p>
      )}
      <div hidden={concealed} className="min-w-0 space-y-5">
        <RelationDraftNavigation drafts={drafts} prefix={streamId} locale={locale} />
        {read && (
          <>
            <ScreenPartCreation id={id} locale={locale} episode={read.episodeCreate} season={read.seasonCreate} />
            {locatedChild && (
              <p role="status">
                {createdChild ? m.work_parts_created_child_on_page({}, o) : m.work_parts_created_child_located({}, o)}
                {!createdChild && (
                  <>
                    {' '}
                    <a className={linkClassName} href={subjectHref({ id: locatedChild, label: '' }, locale).href}>
                      {m.catalogue_create_open({}, o)}
                    </a>
                  </>
                )}
              </p>
            )}
            {!read.streams.length && (
              <p ref={sliceStatus} role="status" tabIndex={-1}>
                {m.work_parts_no_stream({}, o)}
              </p>
            )}
            {stream && (
              <>
                <div className="grid min-w-0 items-end gap-3 border-y py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <Field className="min-w-0 gap-1">
                    <FieldLabel htmlFor={streamId}>{m.work_parts_relation({}, o)}</FieldLabel>
                    <Select
                      value={stream.key === '' ? null : stream.key}
                      items={read.streams.map((item) => ({
                        value: item.key,
                        label: item.label.text || m.subject_value_unlabelled({}, o),
                      }))}
                      disabled={busy}
                      onValueChange={(nextSelectValue) => void load(nextSelectValue ?? '')}
                    >
                      <SelectTrigger
                        id={streamId}
                        className="w-full min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:whitespace-normal"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {read.streams.map((item) => (
                            <SelectItem
                              className="min-w-0 whitespace-normal wrap-anywhere [&>span]:min-w-0 [&>span]:shrink [&>span]:whitespace-normal"
                              key={item.key}
                              value={item.key}
                              lang={item.label.lang ?? undefined}
                            >
                              {item.label.text || m.subject_value_unlabelled({}, o)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <div className="flex min-w-0 flex-wrap gap-2 sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      className={actionClassName}
                      onClick={() => addHeading.current?.focus()}
                    >
                      {m.work_parts_add({}, o)}
                    </Button>
                    {stream.positionEditable && pageOrdering.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        className={actionClassName}
                        onClick={() => orderingBoard.current?.focus()}
                      >
                        {m.work_parts_order_title({}, o)}
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground" ref={sliceStatus} role="status" tabIndex={-1}>
                  {m.work_parts_slice({}, o)}{' '}
                  {read.count &&
                    m.work_parts_count(
                      {
                        count: read.count.value,
                        accuracy: read.count.exact ? m.work_parts_exact({}, o) : m.work_parts_at_least({}, o),
                      },
                      o,
                    )}
                </p>
                {!read.caughtUp && <p role="status">{m.work_parts_pending({}, o)}</p>}
                {!stream.positionEditable && (
                  <p className="text-sm text-muted-foreground">{m.work_parts_order_readonly({}, o)}</p>
                )}
                {!read.rows.length && <p>{m.work_parts_empty({}, o)}</p>}
                <ul className="divide-y divide-border">
                  {read.rows.map((row, index) => {
                    const correction = partCorrection(row, stream);
                    const key = orderingKey(row);
                    const opened = drafts.find(
                      (draft) => !draft.confirmClose && draft.sourceStream === stream.key && draft.key === key,
                    );
                    const highlighted =
                      !!createdChild &&
                      createdChild.holder === row.holder &&
                      createdChild.statementId === row.statementId;
                    return (
                      <li
                        key={key}
                        ref={highlighted ? createdRow : undefined}
                        data-slot="list-row"
                        data-created-child={highlighted ? '' : undefined}
                        aria-current={highlighted ? 'true' : undefined}
                        aria-labelledby={`${streamId}-part-${index}`}
                        className={highlighted ? 'scroll-mt-24 rounded-xl ring-2 ring-ring' : undefined}
                      >
                        <ContentItemFrame as="div" className="min-w-0 space-y-3 py-3 sm:py-4">
                          <ContentItemHeading
                            id={`${streamId}-part-${index}`}
                            lang={row.summary?.label?.language}
                            className="font-sans text-[17px] leading-snug font-semibold whitespace-normal [overflow-wrap:anywhere] sm:text-lg md:text-xl"
                          >
                            {row.summary ? (
                              <ContentItemTitleLink
                                className="ui-touch-target inline-flex max-w-full items-center hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                href={
                                  subjectHref({ id: row.summary.id, label: row.summary.label?.value ?? '' }, locale)
                                    .href
                                }
                                lang={row.summary.label?.language}
                                aria-labelledby={`${streamId}-part-${index}`}
                              >
                                {row.summary.label?.value || m.subject_value_unlabelled({}, o)}
                              </ContentItemTitleLink>
                            ) : (
                              m.work_parts_unresolved({}, o)
                            )}
                          </ContentItemHeading>
                          <div
                            data-content-item-slot="preview"
                            className="min-w-0 space-y-3 text-sm leading-relaxed [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_summary]:min-h-11 [&_a]:relative [&_a]:z-10 [&_a]:whitespace-normal [&_a]:[overflow-wrap:anywhere] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring [&_button]:relative [&_button]:z-10 [&_summary]:relative [&_summary]:z-10"
                          >
                            {row.statement ? (
                              <div className="grid min-w-0 grid-cols-2 items-start gap-3 text-sm [&>*]:min-w-0">
                                <div>
                                  <p
                                    lang={read.labels[row.statement.property.id]?.lang ?? undefined}
                                    className="text-muted-foreground"
                                  >
                                    {read.labels[row.statement.property.id]?.text || m.subject_value_unlabelled({}, o)}
                                  </p>
                                  <CandidateValue snak={row.statement} related={row.related} locale={locale} />
                                </div>
                                {correction &&
                                  stream.positionEditable &&
                                  !row.statement.qualifiers.some((part) => part.property.id === 'schema:position') && (
                                    <p className="text-muted-foreground">{m.work_parts_order_missing({}, o)}</p>
                                  )}
                                {row.statement.qualifiers.map((snak, index) => (
                                  <div key={index}>
                                    <p
                                      lang={read.labels[snak.property.id]?.lang ?? undefined}
                                      className="text-muted-foreground"
                                    >
                                      {read.labels[snak.property.id]?.text || m.subject_value_unlabelled({}, o)}
                                    </p>
                                    <CandidateValue snak={snak} related={row.related} locale={locale} />
                                  </div>
                                ))}
                                <section
                                  className="col-span-2 space-y-1 border-s-2 border-border ps-3"
                                  aria-label={m.sources_citations({}, o)}
                                >
                                  <h3 className="font-medium">{m.sources_citations({}, o)}</h3>
                                  {row.statement.references.length ? (
                                    row.statement.references.map((reference, index) => (
                                      <div key={index} className="space-y-2">
                                        {reference.parts.length ? (
                                          reference.parts.map((snak, at) => (
                                            <div key={at} className="flex flex-wrap items-baseline gap-x-2">
                                              <p
                                                lang={read.labels[snak.property.id]?.lang ?? undefined}
                                                className="text-muted-foreground"
                                              >
                                                {read.labels[snak.property.id]?.text ||
                                                  m.subject_value_unlabelled({}, o)}
                                              </p>
                                              <CandidateValue snak={snak} related={row.related} locale={locale} />
                                            </div>
                                          ))
                                        ) : (
                                          <p>{m.value_reference_unavailable({}, o)}</p>
                                        )}
                                      </div>
                                    ))
                                  ) : (
                                    <p>{m.sources_no_citations({}, o)}</p>
                                  )}
                                </section>
                                {correction && (
                                  <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-span-1">
                                    <Button
                                      id={correctionId(stream.key, key)}
                                      aria-describedby={`${streamId}-part-${index}`}
                                      aria-controls={opened ? `${streamId}-draft-${opened.instance}` : undefined}
                                      className={`${actionClassName} scroll-mt-24`}
                                      variant="outline"
                                      onClick={(event) => open(row, stream, event.currentTarget, event.detail === 0)}
                                    >
                                      {m.work_parts_correct({}, o)}
                                    </Button>
                                    {opened && (
                                      <span className="text-sm text-muted-foreground">
                                        {m.rw_relations_draft({ number: String(opened.instance) }, o)}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {stream.positionEditable && correction && (
                                  <WorkPartsOrderingSelect
                                    selected={selectedOrdering.has(orderingKey(row))}
                                    busy={busy}
                                    disabled={
                                      !selectedOrdering.has(orderingKey(row)) &&
                                      !canIncludeOrderingDraft(pageOrdering, orderingKey(row))
                                    }
                                    locale={locale}
                                    controlId={`${streamId}-order-${row.holder}-${row.statementId}`}
                                    onToggle={(checked) => toggleOrdering(row, checked)}
                                  />
                                )}
                              </div>
                            ) : (
                              <p>{m.work_parts_assertion_unavailable({}, o)}</p>
                            )}
                            <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
                              <dl className="mt-3 space-y-2 [&_dd]:break-all [&_dd]:font-mono [&_dd]:text-xs">
                                <IdentifierDetail
                                  label={m.work_parts_holder({}, o)}
                                  value={row.holder}
                                  locale={locale}
                                />
                                <IdentifierDetail
                                  label={m.work_parts_relation({}, o)}
                                  value={stream.property}
                                  locale={locale}
                                />
                                <IdentifierDetail
                                  label={m.catalogue_statement_id({}, o)}
                                  value={row.statementId}
                                  locale={locale}
                                />
                              </dl>
                              {row.statement && (
                                <pre className="mt-3 whitespace-pre-wrap break-all text-xs">
                                  {JSON.stringify(row.statement, null, 2)}
                                </pre>
                              )}
                            </ResourceDetails>
                          </div>
                        </ContentItemFrame>
                      </li>
                    );
                  })}
                </ul>
                {stream.positionEditable &&
                  (pageOrdering.length > 0 || admittedOrdering.some((draft) => draft.command || draft.result)) && (
                    <div
                      ref={orderingBoard}
                      tabIndex={-1}
                      role="region"
                      aria-label={m.work_parts_order_title({}, o)}
                      className="scroll-mt-24 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <WorkPartsOrderingBoard
                        stream={stream}
                        rows={read.rows}
                        cursor={currentCursor}
                        labels={read.labels}
                        locale={locale}
                        drafts={admittedOrdering}
                        review={orderingReview}
                        busy={busy}
                        onChange={changeOrdering}
                        onReview={() => setOrderingReview({ status: 'current', fingerprint })}
                        onSubmit={() => void submitOrdering()}
                        onJump={jumpOrdering}
                        onDiscard={() =>
                          setOrdering(
                            stream
                              ? discardUnsentOrdering(ordering, stream.key, currentCursor)
                              : discardUnsentOrdering(ordering),
                          )
                        }
                        onOpenCandidate={(draft) => setReviewing(draft)}
                      />
                    </div>
                  )}
                <VisitedPageNavigation
                  section={m.work_parts_title({}, o)}
                  locale={locale}
                  current={currentCursor}
                  trail={position}
                  offered={read.next}
                  busy={busy}
                  onSelect={(cursor, _action, trigger, keyboard) =>
                    void load(stream.key, cursor, { currentTarget: trigger, detail: keyboard ? 0 : 1 })
                  }
                />
                <section className="space-y-3 border-t border-border pt-4">
                  <h2
                    ref={addHeading}
                    tabIndex={-1}
                    className="scroll-mt-24 font-sans text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {m.work_parts_add({}, o)}
                  </h2>
                  <EntityPicker
                    label={m.work_parts_pick({}, o)}
                    placeholder={m.work_parts_pick({}, o)}
                    search={searchParts}
                    src={coverSrc}
                    value={part}
                    onValueChange={(items) => slice.active() && setPart(items)}
                  />
                  <Button
                    className={actionClassName}
                    variant="outline"
                    disabled={!part.length}
                    onClick={(event) => add(event.currentTarget, event.detail === 0)}
                  >
                    {m.work_parts_draft({}, o)}
                  </Button>
                </section>
              </>
            )}
            <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
              <dl className="mt-3 space-y-2 [&_dd]:break-all [&_dd]:font-mono [&_dd]:text-xs">
                <IdentifierDetail label={m.creator_editions_subject({}, o)} value={id} locale={locale} />
                <div>
                  <dt>{m.catalogue_create_type({}, o)}</dt>
                  <dd>{read.public.subject.type}</dd>
                </div>
                {read.streams.map((item) => (
                  <div key={item.key}>
                    <dt lang={item.label.lang ?? undefined}>{item.label.text || m.subject_value_unlabelled({}, o)}</dt>
                    <dd>{item.key}</dd>
                  </div>
                ))}
              </dl>
            </ResourceDetails>
          </>
        )}
        {drafts.map((draft) => (
          <section
            key={draft.instance}
            id={`${streamId}-draft-${draft.instance}`}
            tabIndex={-1}
            aria-label={m.rw_relations_draft({ number: String(draft.instance) }, o)}
            className="scroll-mt-24 space-y-3 border-t border-border pt-6 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <p className="text-sm font-semibold">{m.rw_relations_draft({ number: String(draft.instance) }, o)}</p>
            {draftSource(draft)}
            <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
              <dl className="mt-3">
                <IdentifierDetail label={m.work_parts_holder({}, o)} value={draft.id} locale={locale} />
              </dl>
            </ResourceDetails>
            <RelationEditor
              id={draft.id}
              locale={locale}
              transport={transport.relation(draft.id)}
              search={search}
              composition={draft}
              requireCloseConfirmation={draft.confirmClose}
              onOpeningFocus={(heading) => focusOpening(draft.instance, heading)}
              onClose={() => closeDraft(draft.instance)}
              onSelected={() => load(stream?.key, currentCursor)}
            />
          </section>
        ))}
        {reviewing && (
          <section className="space-y-3 border-t border-border pt-6">
            <RelationEditor
              id={reviewing.holder}
              locale={locale}
              transport={transport.relation(reviewing.holder)}
              search={search}
              composition={{
                statement: reviewing.statement,
                ...(reviewing.slot ? { slot: reviewing.slot } : {}),
                positionEditable: stream?.positionEditable ?? false,
                session: read?.session,
              }}
              onClose={() => setReviewing(undefined)}
              onSelected={() => load(stream?.key, currentCursor)}
            />
          </section>
        )}
      </div>
      {(read || concealed) && (
        <Button
          className={actionClassName}
          variant="outline"
          disabled={busy}
          onClick={(event) => {
            const address = failure?.address ?? query.address;
            if (error?.reason === 'unavailable')
              void load(address.stream, failure ? failure.requested : undefined, event, address);
            else if (error) void load(address.stream, undefined, event);
            else void load(stream?.key, currentCursor, event);
          }}
        >
          {error?.reason === 'unavailable' && (failure?.address.cursor ?? query.address.cursor) !== currentCursor
            ? m.subject_section_retry({}, o)
            : m.candidate_reload({}, o)}
        </Button>
      )}
    </article>
  );
}

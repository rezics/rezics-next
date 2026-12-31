import { useNativeReleaseReturn } from '../native-release-visit';
import { CorrectionSubject } from '../correction-subject';
import { CorrectionContext } from '../correction-context';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { CatalogueCurrentReading, catalogueEditor, useEditorLifetime } from '../editor-lifetime';
import { cn } from '@rezics/ui/utils';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import { useMemo, useId, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pickText } from '@rezics/composition';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { ResourceIdentifier } from '../../../resource-identifier';
import { CandidateValue } from '../../pages/scalar-value';
import { ViewHeading } from '../../pages/view-heading';
import { OverviewSection } from '../../pages/overview-section';
import { SourceRecordList } from '../source-record-list';
import { RelatedCatalogueStreamPicker } from '../related-catalogue-stream-picker';
import { releaseEntryHref, releaseVisitFromHash, releaseReturnHref, type ReleaseVisit } from './navigation';
import { subjectVisitReturn, withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { SpoilerBlur } from '../../pages/values';
import { spoilerLevel } from '../../pages/shared';
import { subjectHref } from '../../../subject/subject-href';
import { candidateContext, type CandidateTransport } from '../../../subject/candidates';
import {
  relationDraft,
  validRelationSlot,
  type RelationTransport,
  type RelationSlot,
} from '../../../subject/relation-candidates';
import { m } from '../../../paraglide/messages.js';
import { canSaveCounts } from '../book-counts';
import { isBookCount } from '../../../subject/book-count-properties';
import type { EditorRead } from '../statement-editor';
import { EditorFailure } from '../statement-editor-view';
import { RelationEditor } from '../relation-editor';
import { SubjectFacts } from '../subject-facts-view';
import type { FactsTransport } from '../subject-facts';
import { useConsentFocus } from '../statement-consent-focus';
import { catalogueEntries } from '../catalogue-entry';
import { CatalogueNavigationDecision } from '../catalogue-navigation-decision';
import { useCatalogueEditorNavigation } from '../publication-editor-navigation';
import { ReadingDate } from '../../pages/reading-date';
import {
  fileProfileReleased,
  isReleaseType,
  relatedTarget,
  scalarFields,
  selectedStatements,
  type ReleaseStream,
} from './model';
import { factRows, type ReleaseFact, type ReleaseFidelityRead, type ReleaseRow } from './read';
import { gameDestinationFields } from '../game-reader/external';
import { gameReleaseType } from '../work-release-cards';
import { GameExternalLinks } from '../game-reader/reading/external';
import { ReleaseDestination, ReleasePartValue as PartValue, ReleaseValueLink } from './reading/value';
import { ReleaseStatementEvidence } from './reading/detail';
import { ReleaseSelectedDetail } from './reading/detail';
import {
  admittedPage,
  admittedRow,
  occurrenceFor,
  pageIntent,
  releaseRowCompanion,
  returnReceipt,
  returnReceiptCurrent,
  selectionIntent,
  type ReleaseOccurrence,
  type ReleaseReadIntent,
  type ReleaseReadingState,
  type ReleaseReturnReceipt,
} from './reading/state';

export type ReleaseFidelityTransport = {
  read: (
    stream?: string,
    cursor?: string,
    detail?: string,
    session?: string,
    returning?: ReleaseVisit,
  ) => Promise<ReleaseFidelityRead>;
  facts: FactsTransport;
  relation: (holder: string, context?: string) => RelationTransport;
  review: (property: string, session?: string) => CandidateTransport;
};

const actionClass = 'ui-control justify-start text-start';
const actionSm = 'ui-control-sm justify-start text-start';
const linkClass = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start text-start', 'underline');
const summaryClass = 'cursor-pointer font-medium [overflow-wrap:anywhere]';

function relationSlot(row: ReleaseRow, stream: ReleaseStream, context: string): RelationSlot | undefined {
  if (!row.statement) return;
  const statement = relationDraft(row.statement);
  const key = stream.property;
  const target = relatedTarget(row.statement);
  const external = statement.qualifiers.find((part) => part.property.id === 'schema:sameAs');
  const slot: RelationSlot = {
    property: stream.property,
    context,
    ...(target
      ? { target }
      : statement.value.type === 'somevalue' &&
          external?.value.type === 'value' &&
          typeof external.value.content === 'string'
        ? { sameAs: external.value.content }
        : {}),
  };
  return slot.property === key && validRelationSlot(slot) ? slot : undefined;
}

export const ReleaseFidelityPage = catalogueEditor(ReleaseFidelityLive);

function ReleaseFidelityLive({
  id,
  context,
  locale,
  transport,
  search,
  initialReview,
  returnTo,
  acquisition,
}: {
  id: string;
  context: string;
  locale: string;
  transport: ReleaseFidelityTransport;
  search: EntityPickerSearch;
  acquisition?: ReactNode;
  returnTo?: string | undefined;
  initialReview?: { property: string; candidate: string } | undefined;
}) {
  const headingId = useId();
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const router = useRouter({ warn: false });
  const returnToMembership = useNativeReleaseReturn();
  const [returning] = useState(() => {
    // A routed return can carry the locator in its own history. Independent visits use the document.
    const hash = router?.history.location.hash || (typeof window === 'undefined' ? '' : window.location.hash);
    const visit = releaseVisitFromHash(hash);
    return visit?.id === id && visit.context === context ? visit : undefined;
  });
  const [returnNotice, setReturnNotice] = useState(false);
  const restoredFocus = useRef<ReleaseVisit | undefined>(undefined);
  const outgoing = useRef<ReleaseVisit | undefined>(undefined);
  const queryClient = useQueryClient();
  const queryKey = ['release-fidelity', id, context, locale, lifetime.generation];
  const query = useQuery({
    queryKey,
    queryFn: () =>
      transport.read(returning?.stream, returning?.cursor, returning?.occurrence?.target, undefined, returning),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [reader, setReader] = useState<ReleaseReadingState>({
    kind: 'loading-page',
    intent: { kind: 'page' },
    revision: 0,
  });
  const [draft, setDraft] = useState<{
    holder: string;
    slot: RelationSlot;
    statement: ReturnType<typeof relationDraft>;
    session?: string;
    receipt?: ReleaseReturnReceipt;
  }>();
  const sliceRevision = useRef(0);
  const readSequence = useRef(0);
  const [history, setHistory] = useState<import('./reading/state').ReleasePageAddress[]>([]);
  const movingBack = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const readFailure = useRef<HTMLParagraphElement>(null);
  const sliceStatus = useRef<HTMLParagraphElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const readerRef = useRef(reader);
  readerRef.current = reader;
  const openingCorrection = useRef<ReleaseReturnReceipt | undefined>(undefined);
  const returnFocus = useRef<ReleaseReturnReceipt | undefined>(undefined);
  const clearFocus = useRef(false);
  const closedOccurrence = useRef<string | undefined>(undefined);
  const rowsRef = useRef<HTMLUListElement>(null);
  const readFocus = useConsentFocus();
  const sliceKey = (() => {
    if (reader.kind === 'loading-page')
      return JSON.stringify(['page', reader.intent.stream, reader.intent.cursor, reader.revision]);
    if (reader.kind === 'loading-recovery') return JSON.stringify(['intent', reader.intent, reader.revision]);
    if (reader.kind === 'failed') return JSON.stringify(['failed', reader.intent, reader.revision]);
    return JSON.stringify([
      'admitted',
      reader.admitted.address.stream,
      reader.admitted.address.cursor,
      reader.admitted.address.digest,
      reader.admitted.address.revision,
      'selection' in reader ? reader.selection.key : undefined,
    ]);
  })();
  const slice = useCatalogueLifetime(sliceKey, lifetime);
  const priorPage = reader.kind === 'loading-page' ? reader.admitted : undefined;
  const admitted = 'admitted' in reader ? reader.admitted : undefined;
  const read = reader.kind === 'loading-recovery' || reader.kind === 'failed' ? undefined : admitted?.read;
  const selection = 'selection' in reader ? reader.selection : undefined;
  const selectedDetail = reader.kind === 'selected' ? reader.detail : undefined;
  const selectionState =
    reader.kind === 'loading-selection'
      ? 'loading'
      : reader.kind === 'selected'
        ? 'available'
        : reader.kind === 'selection-unavailable'
          ? 'unavailable'
          : reader.kind === 'selection-concealed'
            ? 'concealed'
            : reader.kind === 'selection-unreadable'
              ? 'unreadable'
              : reader.kind === 'selection-stale'
                ? 'stale'
                : undefined;
  const detailRow = admitted && selection ? admittedRow(admitted, selection) : undefined;
  const readFailureState = reader.kind === 'failed' ? reader.failure : undefined;
  const streamFailure =
    !!read?.stream && ['withheld', 'unsupported', 'unavailable', 'denied'].includes(read.streamState);
  const busy = query.isFetching || reader.kind.startsWith('loading');
  const readable =
    !!read && !readFailureState && !streamFailure && !query.isFetching && lifetime.active() && slice.active();
  const blocker = useCatalogueEditorNavigation(() => !!draft);
  async function startRead(
    intent: ReleaseReadIntent,
    event?: MouseEvent<HTMLButtonElement>,
    keepPage?: NonNullable<typeof admitted>,
    visit?: ReleaseVisit,
  ) {
    if (!lifetime.active() || !slice.active() || draft) return;
    readFocus.cancel();
    queryClient.setQueryData(queryKey, { ok: false, reason: 'stale' });
    const revision = ++sliceRevision.current;
    const sequence = ++readSequence.current;
    slice.retire();
    const current = readerRef.current;
    const prior = keepPage ?? ('admitted' in current ? current.admitted : undefined);
    const retained = prior && !visit ? { ...prior, address: { ...prior.address, revision } } : undefined;
    const request: ReleaseReadIntent =
      intent.kind === 'selection'
        ? {
            kind: 'selection',
            page: {
              ...intent.page,
              revision,
              ...(retained?.address.session ? { session: retained.address.session } : {}),
            },
            selection: intent.selection,
          }
        : intent;
    if (request.kind === 'selection' && retained) {
      setReader({ kind: 'loading-selection', admitted: retained, selection: request.selection, revision });
    } else if (request.kind === 'page') {
      setReader({ kind: 'loading-page', intent: request, revision, ...(retained ? { admitted: retained } : {}) });
    } else {
      setReader({ kind: 'loading-recovery', intent: request, revision });
    }
    const opener = event?.currentTarget;
    let complete = false;
    let outcome: 'slice' | 'failure' = 'slice';
    if (event)
      readFocus.begin(
        event,
        () => lifetime.active() && readSequence.current === sequence && sliceRevision.current === revision,
        () => {
          const survives =
            opener?.isConnected && !opener.disabled && !opener.closest('[hidden], [inert], [aria-hidden="true"]');
          if (survives) return opener;
          const boundary =
            outcome === 'slice'
              ? request.kind === 'selection'
                ? (detailHeading.current ?? sliceStatus.current)
                : sliceStatus.current
              : readFailure.current;
          return boundary?.closest('[hidden]') ? null : boundary;
        },
        () => complete,
      );
    const stream = request.kind === 'page' ? request.stream : request.page.stream;
    const cursor = request.kind === 'page' ? request.cursor : request.page.cursor;
    const session = request.kind === 'page' ? request.session : request.page.session;
    const detail = request.kind === 'selection' ? request.selection.target : undefined;
    try {
      const value = await transport.read(
        stream,
        cursor,
        visit?.occurrence?.target ?? detail,
        visit ? undefined : session,
        visit,
      );
      if (!lifetime.active() || readSequence.current !== sequence || sliceRevision.current !== revision) return;
      if (value.ok && (value.public.subject.id !== id || value.public.subject.context !== context)) {
        outcome = 'failure';
        setReader({ kind: 'failed', intent: request, failure: { ok: false, reason: 'stale' }, revision });
        return;
      }
      if (!value.ok) {
        outcome = 'failure';
        setReader({ kind: 'failed', intent: request, failure: value, revision });
        return;
      }
      const fresh = admittedPage(
        value,
        value.returned === 'changed'
          ? { kind: 'page', ...(value.stream ? { stream: value.stream.key } : {}) }
          : request,
        revision,
      );
      if (visit) {
        setHistory([]);
        restoredFocus.current = visit;
        setReturnNotice(value.returned !== 'restored');
        setReader(restoredReading(fresh, value, visit));
        return;
      }
      if (request.kind === 'page') {
        const same =
          prior &&
          prior.read.digest === value.digest &&
          prior.read.public.subject.revision === value.public.subject.revision &&
          prior.address.stream === fresh.address.stream;
        if (!same || !request.cursor) setHistory([]);
        else if (!movingBack.current && prior.address.cursor !== request.cursor)
          setHistory((items) => {
            const { session: _session, ...address } = prior.address;
            return [...items, address].slice(-8);
          });
        movingBack.current = false;
        setReader({ kind: 'page', admitted: fresh });
        return;
      }
      if (!admittedRow(fresh, request.selection)) {
        setReader({ kind: 'selection-stale', admitted: fresh, selection: request.selection });
      } else if (admittedRow(fresh, request.selection)?.readability !== 'readable') {
        setReader({ kind: 'selection-concealed', admitted: fresh, selection: request.selection });
      } else if (!value.detail) {
        setReader({ kind: 'selection-unavailable', admitted: fresh, selection: request.selection });
      } else if (
        value.detail.subject.id !== request.selection.target ||
        value.detail.subject.context !== value.public.subject.context ||
        !isReleaseType(value.release, value.detail.subject.type)
      ) {
        setReader({ kind: 'selection-stale', admitted: fresh, selection: request.selection });
      } else if (!Object.values(value.detail.subject.labels).some((label) => label.trim())) {
        setReader({ kind: 'selection-concealed', admitted: fresh, selection: request.selection });
      } else {
        setReader({ kind: 'selected', admitted: fresh, selection: request.selection, detail: value.detail });
      }
    } catch {
      if (!lifetime.active() || readSequence.current !== sequence || sliceRevision.current !== revision) return;
      if (request.kind === 'selection' && retained) {
        setReader({
          kind: 'selection-unavailable',
          admitted: retained,
          selection: request.selection,
        });
        return;
      }
      outcome = 'failure';
      setReader({ kind: 'failed', intent: request, failure: { ok: false, reason: 'unavailable' }, revision });
    } finally {
      if (lifetime.active() && readSequence.current === sequence && sliceRevision.current === revision) complete = true;
    }
  }
  function retryCurrent(event?: MouseEvent<HTMLButtonElement>) {
    const current = readerRef.current;
    if (current.kind === 'failed' || current.kind === 'loading-recovery') {
      void startRead(current.intent, event);
      return;
    }
    if (current.kind === 'loading-page') {
      void startRead(current.intent, event, current.admitted);
      return;
    }
    if (current.kind === 'loading-selection') {
      void startRead(selectionIntent(current.admitted.address, current.selection), event, current.admitted);
      return;
    }
    if ('admitted' in current && 'selection' in current) {
      void startRead(selectionIntent(current.admitted.address, current.selection), event, current.admitted);
      return;
    }
    if ('admitted' in current) void startRead(pageIntent(current.admitted.address), event, current.admitted);
  }
  function restart(event?: MouseEvent<HTMLButtonElement>) {
    outgoing.current = undefined;
    setReturnNotice(false);
    setHistory([]);
    if (typeof window !== 'undefined')
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    const current = readerRef.current;
    const intent = current.kind === 'failed' || current.kind === 'loading-recovery' ? current.intent : undefined;
    const address = 'admitted' in current ? current.admitted.address : undefined;
    const page = current.kind === 'loading-page' ? current.intent : undefined;
    const selected = intent?.kind === 'selection' ? intent.page : undefined;
    const stream =
      address?.stream ?? page?.stream ?? selected?.stream ?? (intent?.kind === 'page' ? intent.stream : undefined);
    const session =
      address?.session ?? page?.session ?? selected?.session ?? (intent?.kind === 'page' ? intent.session : undefined);
    void startRead({ kind: 'page', ...(stream ? { stream } : {}), ...(session ? { session } : {}) }, event);
  }
  function clearSelection() {
    const current = readerRef.current;
    if (!('admitted' in current) || draft) return;
    readFocus.cancel();
    const revision = ++sliceRevision.current;
    readSequence.current++;
    slice.retire();
    setReader({ kind: 'page', admitted: { ...current.admitted, address: { ...current.admitted.address, revision } } });
    closedOccurrence.current = selection?.key;
    clearFocus.current = true;
  }
  function inspect(row: ReleaseRow, event: MouseEvent<HTMLButtonElement>) {
    if (!read?.stream || releaseRowCompanion(read.release, row, read.stream)?.kind !== 'release') return;
    const occurrence = occurrenceFor(row, read.stream);
    if (!occurrence || !admitted) return;
    void startRead(selectionIntent(admitted.address, occurrence), event, admitted);
  }
  function correctSelected(occurrence: ReleaseOccurrence, event: MouseEvent<HTMLButtonElement>) {
    if (!admitted || !read?.stream || draft || !slice.active()) return;
    const receipt = returnReceipt(admitted, occurrence);
    if (!returnReceiptCurrent(readerRef.current, receipt)) return;
    const row = admittedRow(admitted, occurrence);
    if (row?.readability !== 'readable') return;
    const slot = row && relationSlot(row, read.stream, read.public.subject.context);
    if (!row?.statement || !slot) return;
    openingCorrection.current =
      event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget
        ? receipt
        : undefined;
    setDraft({
      holder: row.holder,
      slot,
      statement: relationDraft(row.statement),
      ...(read.session ? { session: read.session } : {}),
      receipt,
    });
  }
  function focusCorrection(heading: HTMLHeadingElement) {
    const receipt = openingCorrection.current;
    openingCorrection.current = undefined;
    if (receipt && lifetime.active() && returnReceiptCurrent(readerRef.current, receipt)) heading.focus();
  }
  function closeCorrection() {
    openingCorrection.current = undefined;
    const receipt = draft?.receipt;
    if (receipt && lifetime.active() && returnReceiptCurrent(readerRef.current, receipt)) returnFocus.current = receipt;
    setDraft(undefined);
  }
  useLayoutEffect(() => {
    if (query.data) {
      const current = readerRef.current;
      if (current.kind !== 'loading-page' || current.revision !== 0) return;
      if (query.data.ok && (query.data.public.subject.id !== id || query.data.public.subject.context !== context)) {
        setReader({ kind: 'failed', intent: current.intent, failure: { ok: false, reason: 'stale' }, revision: 0 });
      } else if (query.data.ok) {
        const intent: ReleaseReadIntent =
          returning && query.data.returned === 'restored'
            ? {
                kind: 'page',
                ...(returning.stream ? { stream: returning.stream } : {}),
                ...(returning.cursor ? { cursor: returning.cursor } : {}),
              }
            : current.intent;
        const page = admittedPage(query.data, intent, 0);
        if (returning) {
          restoredFocus.current = returning;
          setReturnNotice(query.data.returned !== 'restored');
          setReader(restoredReading(page, query.data, returning));
        } else setReader({ kind: 'page', admitted: page });
      } else setReader({ kind: 'failed', intent: current.intent, failure: query.data, revision: 0 });
    } else if (query.isError) {
      const current = readerRef.current;
      if (current.kind === 'loading-page' && current.revision === 0)
        setReader({
          kind: 'failed',
          intent: current.intent,
          failure: { ok: false, reason: 'unavailable' },
          revision: 0,
        });
    }
  }, [query.data, query.isError]);
  function occurrenceElement(key: string) {
    const list = rowsRef.current;
    if (!list) return;
    return [...list.querySelectorAll<HTMLElement>('[data-release-occurrence]')].find(
      (node) => node.dataset.releaseOccurrence === key,
    );
  }
  useLayoutEffect(() => {
    if (clearFocus.current) {
      clearFocus.current = false;
      const key = closedOccurrence.current;
      closedOccurrence.current = undefined;
      if (lifetime.active() && !draft) {
        const row = key ? occurrenceElement(key) : undefined;
        (row?.querySelector<HTMLButtonElement>('[data-release-inspect]') ?? listHeading.current)?.focus();
      }
    }
    const receipt = returnFocus.current;
    if (receipt) {
      returnFocus.current = undefined;
      if (lifetime.active() && returnReceiptCurrent(readerRef.current, receipt)) detailHeading.current?.focus();
    }
  }, [reader, draft, lifetime]);
  useEffect(() => {
    const resume = () => {
      const visit = outgoing.current ?? releaseVisitFromHash(window.location.hash);
      if (!visit || visit.id !== id || visit.context !== context || !lifetime.active()) return;
      outgoing.current = undefined;
      void startRead(
        {
          kind: 'page',
          ...(visit.stream ? { stream: visit.stream } : {}),
          ...(visit.cursor ? { cursor: visit.cursor } : {}),
        },
        undefined,
        undefined,
        visit,
      );
    };
    const visible = () => {
      if (document.visibilityState === 'visible' && outgoing.current) resume();
    };
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) resume();
    };
    window.addEventListener('pageshow', shown);
    window.addEventListener('popstate', resume);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('pageshow', shown);
      window.removeEventListener('popstate', resume);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  });
  useLayoutEffect(() => {
    const visit = restoredFocus.current;
    if (!visit || !readable) return;
    restoredFocus.current = undefined;
    const row = visit.occurrence && admitted && admittedRow(admitted, visit.occurrence);
    if (visit.occurrence && row?.readability === 'readable' && !returnNotice) {
      const current = occurrenceElement(visit.occurrence.key);
      const evidence = current?.querySelector<HTMLDetailsElement>('details[data-slot="release-occurrence-evidence"]');
      if (evidence && visit.focus === 'inspection') evidence.open = true;
      const selected =
        current?.querySelector<HTMLButtonElement>('[data-release-inspect]') ??
        evidence?.querySelector('summary') ??
        current?.querySelector<HTMLAnchorElement>('[data-slot="list-row-link"]');
      if (selected) {
        selected.focus();
        return;
      }
    }
    if (visit.focus === 'work' && !returnNotice) workHeading.current?.focus();
    else if (visit.focus === 'sources' && !returnNotice) sourcesHeading.current?.focus();
    else listHeading.current?.focus();
  }, [reader, readable, returnNotice]);
  const workHeading = useRef<HTMLHeadingElement>(null);
  const sourcesHeading = useRef<HTMLHeadingElement>(null);
  function visitDescriptor(focus: ReleaseVisit['focus'], occurrence = selection): ReleaseVisit | undefined {
    if (!read || !admitted || !readable) return;
    const row = occurrence && admittedRow(admitted, occurrence);
    return {
      id,
      context,
      digest: read.digest,
      revision: read.public.subject.revision,
      ...(admitted.address.stream ? { stream: admitted.address.stream } : {}),
      ...(admitted.address.cursor ? { cursor: admitted.address.cursor } : {}),
      focus,
      ...(occurrence && row?.statement && row.readability === 'readable'
        ? { occurrence: { ...occurrence, revision: row.statement.rezics.revision } }
        : {}),
    };
  }
  function destination(
    base: string,
    kind: 'subject' | 'release' | 'file' | 'sources' | 'changes',
    focus: ReleaseVisit['focus'],
    occurrence = selection,
  ) {
    // Only the native release companion accepts a Context override. Other owners expose Global or Realm selection.
    if (context !== candidateContext && kind !== 'release') return;
    const visit = visitDescriptor(focus, occurrence);
    const back = visit && releaseReturnHref(pickText(read?.public.subject.labels ?? {}, locale).text, locale, visit);
    if (!back) return;
    const url = new URL(base, 'https://rezics.invalid');
    if (kind === 'release') url.searchParams.set('context', context);
    return withSubjectVisitReturn(`${url.pathname}${url.search}`, back, locale);
  }
  function rememberDeparture(href: string) {
    const back = new URL(href, 'https://rezics.invalid').searchParams.get('via');
    const visit = back && releaseVisitFromHash(new URL(back, 'https://rezics.invalid').hash);
    if (!visit || !lifetime.active()) return;
    outgoing.current = visit;
    const fragment = new URL(back!, 'https://rezics.invalid').hash;
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}${fragment}`,
    );
  }
  const title = pickText(read?.public.subject.labels ?? {}, locale);
  const dateStatement = read?.date.statementId
    ? read.public.subject.statements['schema:datePublished']?.find(
        (statement) => statement.id === read.date.statementId,
      )
    : undefined;
  const href = subjectHref({ id, label: title.text }, locale).href;
  const changesHref = read ? destination(`${href}/changes`, 'changes', 'related') : undefined;
  const returnToRelease = visitDescriptor('related');
  const originHref = returnTo ? subjectVisitReturn(returnTo, locale) : undefined;
  const originVisit =
    originHref && context === candidateContext
      ? releaseVisitFromHash(new URL(originHref, 'https://rezics.invalid').hash)
      : undefined;
  const missingDate =
    context === candidateContext ? m.release_fidelity_date_absent({}, o) : m.release_fidelity_date_context({}, o);
  const [factsAttempt, setFactsAttempt] = useState(0);
  const [factsRequested, requestFacts] = useState(!!initialReview);
  const source = read?.public.subject;
  const [countReading, setCountReading] = useState<{ source: typeof source; read: EditorRead }>();
  const latest = countReading && countReading.source === source ? countReading.read : undefined;
  // Keep the edition summary in step with the editor. Never carry a newer selection to another visit.
  const displayedFacts: Record<string, ReleaseFact[]> | undefined =
    latest && read
      ? {
          ...read.facts,
          facts: [
            ...(read.facts.facts ?? []).filter((fact) => !isBookCount(fact.property)),
            ...(latest.ok
              ? factRows(
                  latest.public,
                  latest.release,
                  latest.release.types[latest.public.subject.type]?.properties.filter(isBookCount) ?? [],
                  locale,
                )
              : []),
          ],
        }
      : read?.facts;
  const canReadFacts =
    !!source && source.id === id && !read?.public.account && context === candidateContext && source.context === context;
  // A historical release descriptor does not establish current field permissions.
  // Open the ordinary editor read on demand and bind it to this exact public revision.
  const facts = useMemo<FactsTransport>(
    () => ({
      read: async () => {
        if (!source || !canReadFacts || !lifetime.active()) return { ok: false, reason: 'denied' };
        const result = await transport.facts.read();
        if (!lifetime.active()) return { ok: false, reason: 'denied' };
        if (!result.ok) return result;
        const subject = result.public.subject;
        if (
          result.public.account ||
          subject.id !== id ||
          subject.context !== context ||
          subject.type !== source.type ||
          (!latest && (subject.revision !== source.revision || subject.release !== source.release)) ||
          subject.revision < (latest?.ok ? latest.public.subject.revision : source.revision)
        )
          return { ok: false, reason: 'stale' };
        if (latest) setCountReading({ source, read: result });
        return result;
      },
      ...(transport.facts.saveCounts && { saveCounts: transport.facts.saveCounts }),
      observeCounts: (next) => {
        if (canReadFacts && lifetime.active()) setCountReading({ source, read: next });
      },
      propose: (command) =>
        canReadFacts && lifetime.active() && command.id === id
          ? transport.facts.propose(command)
          : Promise.resolve({ ok: false, reason: 'denied' } as const),
    }),
    [transport.facts, lifetime, canReadFacts, id, context, source, latest],
  );
  const correction = useQuery({
    queryKey: [
      'release-correction',
      lifetime.generation,
      id,
      context,
      source?.type,
      source?.revision,
      source?.release,
      factsAttempt,
    ],
    enabled: readable && !busy && canReadFacts && factsRequested,
    queryFn: facts.read,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const changedBeforeEdit = correction.data?.ok === false && correction.data.reason === 'stale';
  const subjectDestination = read ? destination(href, 'subject', 'related') : undefined;
  const workHref =
    read?.work.id && read.work.readability === 'readable'
      ? destination(
          subjectHref({ id: read.work.id, label: read.work.label?.text ?? '' }, locale).href,
          'subject',
          'work',
        )
      : undefined;
  const selectedSlot =
    detailRow && read?.stream ? relationSlot(detailRow, read.stream, read.public.subject.context) : undefined;
  const selectedPanel = selection && selectionState && admitted && (
    <ReleaseStatementGate statement={detailRow?.statement} locale={locale}>
      <ReleaseSelectedDetail
        page={admitted}
        occurrence={selection}
        row={detailRow}
        locale={locale}
        state={selectionState}
        detail={selectedDetail}
        onRetry={(event) => retryCurrent(event)}
        onClose={clearSelection}
        onCorrect={(event) => correctSelected(selection, event)}
        canCorrect={!busy && detailRow?.readability === 'readable' && !!detailRow.statement && !!selectedSlot}
        disabled={!!draft}
        headingRef={detailHeading}
      />
    </ReleaseStatementGate>
  );
  return (
    <ReleaseDestination.Provider value={(base) => destination(base, 'subject', 'related')}>
      <section
        className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-4 px-4 py-5 [overflow-wrap:anywhere] sm:px-6"
        data-slot="release-fidelity"
        aria-busy={busy}
        onClickCapture={(event) => {
          const anchor = (event.target as Element).closest?.('a');
          const target = anchor?.getAttribute('href');
          if (target && anchor?.hasAttribute('href')) rememberDeparture(target);
        }}
      >
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 text-sm">
          <div className="min-w-0" data-slot="release-context">
            <CorrectionContext context={context} locale={locale} />
          </div>
          {originHref && (
            <a className={linkClass} href={originHref} onClick={returnToMembership}>
              {originVisit?.id === id && originVisit.context !== context
                ? m.release_fidelity_global_return({}, o)
                : m.release_fidelity_origin({}, o)}
            </a>
          )}
        </div>
        {returnNotice && (
          <p role="status" className="text-sm">
            {m.release_fidelity_visit_changed({}, o)}
          </p>
        )}
        {!readable && (
          <div className="flex min-w-0 flex-col items-start gap-4">
            <ViewHeading label={m.release_fidelity_title({}, o)} headingClassName="font-sans" headingRef={heading} />
            {reader.kind === 'failed' ? (
              reader.failure.reason === 'unavailable' ? (
                <div ref={readFailure} tabIndex={-1} role="status">
                  <EditorFailure reason="unavailable" locale={locale} />
                </div>
              ) : (
                <p ref={readFailure} tabIndex={-1} role="status">
                  {reader.failure.reason === 'denied'
                    ? m.release_fidelity_concealed({}, o)
                    : reader.failure.reason === 'invalid'
                      ? m.release_fidelity_not_release({}, o)
                      : reader.intent.kind === 'selection'
                        ? m.release_fidelity_selection_stale({}, o)
                        : m.release_fidelity_related_unavailable({}, o)}
                </p>
              )
            ) : streamFailure ? (
              <p ref={readFailure} tabIndex={-1} role="status">
                {read?.streamState === 'denied'
                  ? m.release_fidelity_related_denied({}, o)
                  : read?.streamState === 'withheld'
                    ? m.release_fidelity_related_withheld({}, o)
                    : read?.streamState === 'unsupported'
                      ? m.release_fidelity_related_unsupported({}, o)
                      : m.release_fidelity_related_unavailable({}, o)}
              </p>
            ) : (
              <p ref={readFailure} tabIndex={-1} role="status">
                {m.candidate_loading({}, o)}
              </p>
            )}
            {(priorPage || (streamFailure && admitted)) && (
              <RelatedCatalogueStreamPicker
                id={`${headingId}-recovery-stream`}
                label={m.release_fidelity_related({}, o)}
                streams={priorPage?.read.streams ?? read?.streams ?? []}
                selected={
                  reader.kind === 'loading-page'
                    ? reader.intent.stream
                    : (read?.stream?.key ?? priorPage?.read.stream?.key)
                }
                disabled={!!draft}
                onSelect={(stream) => {
                  const source = priorPage ?? admitted;
                  void startRead(
                    {
                      kind: 'page',
                      stream,
                      ...(source?.address.session ? { session: source.address.session } : {}),
                    },
                    undefined,
                    source,
                  );
                }}
              />
            )}
            {subjectDestination && !originHref && (
              <a href={subjectDestination} className={linkClass}>
                {m.release_fidelity_origin({}, o)}
              </a>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={busy || !!draft}
                onClick={(event) => retryCurrent(event)}
              >
                {m.release_fidelity_reload({}, o)}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={busy || !!draft}
                onClick={(event) => restart(event)}
              >
                {m.release_fidelity_restart({}, o)}
              </Button>
            </div>
          </div>
        )}
        {read && (
          <CatalogueCurrentReading
            visible={readable}
            ready={readable}
            revision={`${lifetime.generation}:${read.digest}`}
          >
            <div hidden={!readable} className="flex min-w-0 flex-col gap-6">
              <header className="min-w-0 space-y-2">
                {subjectDestination ? (
                  <CorrectionSubject
                    heading="h1"
                    headingRef={heading}
                    identity={{
                      id: read.public.subject.id,
                      typeId: read.public.subject.type,
                      summary: read.public.summary,
                      label: title.text || m.subject_value_unlabelled({}, o),
                      lang: title.lang ?? undefined,
                      href: subjectDestination,
                      type:
                        pickText(read.release.types[read.public.subject.type]?.labels ?? {}, locale).text ||
                        m.release_fidelity_title({}, o),
                      typeLang:
                        pickText(read.release.types[read.public.subject.type]?.labels ?? {}, locale).lang ?? undefined,
                    }}
                  />
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {pickText(read.release.types[read.public.subject.type]?.labels ?? {}, locale).text ||
                        m.release_fidelity_title({}, o)}
                    </p>
                    <h1
                      ref={heading}
                      tabIndex={-1}
                      lang={title.lang ?? undefined}
                      className="min-w-0 text-xl font-semibold leading-tight wrap-anywhere sm:text-2xl"
                    >
                      {title.text || m.subject_value_unlabelled({}, o)}
                    </h1>
                  </>
                )}
              </header>
              {readable && acquisition}
              {readable &&
              !busy &&
              !read.public.account &&
              read.public.subject.type === gameReleaseType &&
              read.public.subject.id === id &&
              read.public.subject.context === context ? (
                <GameExternalLinks
                  subject={read.public.subject}
                  fields={gameDestinationFields(read.release, read.public.subject.type)}
                  locale={locale}
                  current={() => lifetime.active() && slice.active()}
                />
              ) : null}
              <div className="grid min-w-0 gap-4 border-y border-border py-4 sm:grid-cols-2 sm:gap-x-8">
                <ReleaseStatementGate
                  statement={selectedStatements(read.public.subject.statements['schema:exampleOfWork'])[0]}
                  locale={locale}
                >
                  <section className="min-w-0 space-y-1" data-slot="release-work">
                    <h2 ref={workHeading} tabIndex={-1} className="text-sm font-medium text-muted-foreground">
                      {m.release_fidelity_work({}, o)}
                    </h2>
                    {read.work.readability === 'absent' && <p>{m.release_fidelity_work_absent({}, o)}</p>}
                    {read.work.readability === 'unreadable' && <p>{m.release_fidelity_work_unreadable({}, o)}</p>}
                    {read.work.readability === 'concealed' && <p>{m.release_fidelity_work_concealed({}, o)}</p>}
                    {workHref && (
                      <a href={workHref} className={linkClass} lang={read.work.label?.lang ?? undefined}>
                        {read.work.label?.text || m.subject_value_unlabelled({}, o)}
                      </a>
                    )}
                    {read.work.readability === 'readable' && !workHref && (
                      <p lang={read.work.label?.lang ?? undefined}>
                        {read.work.label?.text || m.subject_value_unlabelled({}, o)}
                      </p>
                    )}
                    {read.work.historical && (
                      <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
                    )}
                    {read.work.completeness && (
                      <p data-slot="release-completeness" lang={read.work.completeness.label?.lang ?? undefined}>
                        {read.work.completeness.label?.text || m.release_fidelity_related_unreadable({}, o)}
                      </p>
                    )}
                    {read.work.readability === 'readable' && context === candidateContext && !workHref && (
                      <p role="status">{m.release_fidelity_visit_unsupported({}, o)}</p>
                    )}
                    {read.work.readability === 'readable' &&
                      selectedStatements(read.public.subject.statements['schema:exampleOfWork']).map((statement) => (
                        <ReleaseStatementGate key={statement.id} statement={statement} locale={locale}>
                          <details className="text-sm">
                            <NativeDisclosureSummary className={summaryClass}>
                              {m.sources_citations({}, o)}
                            </NativeDisclosureSummary>
                            <ReleaseStatementEvidence
                              statement={statement}
                              read={{ release: read.release, public: { related: read.public.related } }}
                              locale={locale}
                            />
                          </details>
                        </ReleaseStatementGate>
                      ))}
                  </section>
                </ReleaseStatementGate>
                <section className="min-w-0 space-y-1" data-slot="release-date">
                  <ContentItemHeading level={2} className="text-sm font-medium text-muted-foreground">
                    {m.release_fidelity_date({}, o)}
                  </ContentItemHeading>
                  <p>
                    {read.date.kind === 'tba' ? (
                      m.release_fidelity_date_tba({}, o)
                    ) : read.date.kind === 'absent' ? (
                      missingDate
                    ) : dateStatement ? (
                      <ReadingDate value={dateStatement.value} locale={locale} />
                    ) : read.date.kind === 'none' ? (
                      m.release_fidelity_date_none({}, o)
                    ) : read.date.kind === 'invalid' ? (
                      m.release_fidelity_date_invalid({}, o)
                    ) : read.date.kind === 'unsupported' ? (
                      m.release_fidelity_date_unsupported({}, o)
                    ) : (
                      (read.date.text ?? missingDate)
                    )}
                  </p>
                  {read.date.historical && (
                    <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
                  )}
                  {dateStatement && (
                    <details className="space-y-2 text-sm">
                      <NativeDisclosureSummary className={summaryClass}>
                        {m.release_fidelity_date_evidence({}, o)}
                      </NativeDisclosureSummary>
                      <PartValue part={dateStatement} read={read} locale={locale} />
                      {dateStatement.qualifiers.map((part, index) => (
                        <div key={index}>
                          <PartValue part={part} read={read} locale={locale} />
                        </div>
                      ))}
                      {dateStatement.references.map((reference, index) => (
                        <div key={index} className="space-y-1 text-sm">
                          {reference.parts.map((part, at) => (
                            <PartValue key={at} part={part} read={read} locale={locale} />
                          ))}
                        </div>
                      ))}
                    </details>
                  )}
                  {!read.statusProperty && <p>{m.release_fidelity_status_unavailable({}, o)}</p>}
                </section>
              </div>
              {(['identifiers', 'classification', 'facts', 'credits'] as const).map((group) =>
                displayedFacts?.[group]?.length ? (
                  <section key={group} className="space-y-3" data-slot={`release-${group}`}>
                    <ContentItemHeading level={2} className="text-lg font-semibold">
                      {group === 'classification'
                        ? m.release_fidelity_classification({}, o)
                        : group === 'credits'
                          ? m.release_fidelity_credits({}, o)
                          : group === 'identifiers'
                            ? m.release_fidelity_identifiers({}, o)
                            : m.release_fidelity_facts({}, o)}
                    </ContentItemHeading>
                    {displayedFacts[group]!.map((fact) => (
                      <ContentItemFrame
                        key={fact.property}
                        as="div"
                        className="grid min-w-0 gap-x-5 gap-y-1 border-t border-border py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
                      >
                        <p lang={fact.label.lang ?? undefined} className="text-sm text-muted-foreground">
                          {fact.label.text}
                        </p>
                        {fact.statements.map((statement) => (
                          <div key={statement.id} className="min-w-0 space-y-2 sm:col-start-2">
                            <PartValue
                              part={statement}
                              read={isBookCount(fact.property) && latest?.ok ? latest : read}
                              locale={locale}
                            />
                            {statement.qualifiers.map((part, index) => (
                              <div key={index} className="text-sm">
                                <PartValue
                                  part={part}
                                  read={isBookCount(fact.property) && latest?.ok ? latest : read}
                                  locale={locale}
                                />
                              </div>
                            ))}
                            {historicalNote(
                              statement.rezics.release !==
                                (isBookCount(fact.property) && latest?.ok
                                  ? latest.public.subject.release
                                  : read.digest),
                              o,
                            )}
                          </div>
                        ))}
                      </ContentItemFrame>
                    ))}
                  </section>
                ) : null,
              )}
              {canReadFacts ? (
                <details
                  className="space-y-3"
                  open={initialReview ? true : undefined}
                  onToggle={(event) => {
                    if (event.currentTarget.open) requestFacts(true);
                  }}
                >
                  <NativeDisclosureSummary className={summaryClass}>
                    {m.release_fidelity_current_edit({}, o)}
                  </NativeDisclosureSummary>
                  {!(correction.data?.ok && canSaveCounts(correction.data)) && (
                    <p>{m.release_fidelity_correction_review({}, o)}</p>
                  )}
                  {factsRequested && correction.isPending && <p role="status">{m.candidate_loading({}, o)}</p>}
                  {factsRequested && changedBeforeEdit && (
                    <div className="space-y-3">
                      <p role="status">{m.release_fidelity_fact_stale({}, o)}</p>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy || !!draft}
                        onClick={(event) => {
                          setFactsAttempt((attempt) => attempt + 1);
                          retryCurrent(event);
                        }}
                      >
                        {m.release_fidelity_reload({}, o)}
                      </Button>
                    </div>
                  )}
                  {factsRequested && !changedBeforeEdit && !correction.isPending && (
                    <SubjectFacts
                      initial={latest ?? correction.data ?? { ok: false, reason: 'unavailable' }}
                      locale={locale}
                      transport={facts}
                      review={transport.review}
                      initialReview={initialReview}
                      embedded
                      profile={{
                        properties: (current) => scalarFields(current.release, current.public.subject.type),
                        title: m.release_fidelity_current_edit({}, o),
                        intro: m.release_fidelity_correction_review({}, o),
                        empty: m.release_fidelity_empty({}, o),
                        path: 'release',
                      }}
                    />
                  )}
                </details>
              ) : (
                context !== candidateContext && (
                  <div
                    className="min-w-0 space-y-1 border-y border-border py-3 text-sm"
                    data-slot="release-global-facts"
                  >
                    <a
                      href={releaseEntryHref({
                        id,
                        label: title.text,
                        locale,
                        context: candidateContext,
                        via: returnToRelease ? releaseReturnHref(title.text, locale, returnToRelease) : originHref,
                      })}
                      className="ui-touch-target group inline-flex max-w-full flex-col items-start gap-1 rounded-sm py-1 text-start wrap-anywhere"
                    >
                      <span className="flex max-w-full items-center gap-2 font-medium text-destination underline decoration-destination/50 underline-offset-4 group-hover:decoration-current">
                        <span className="min-w-0 text-balance">{m.release_fidelity_global_facts({}, o)}</span>
                        <ArrowRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
                      </span>
                      <bdi lang={title.lang ?? undefined} className="max-w-full font-semibold">
                        {title.text || id}
                      </bdi>
                    </a>
                    <p className="text-muted-foreground">
                      {m.release_fidelity_global_review({ action: m.release_fidelity_current_edit({}, o) }, o)}
                    </p>
                  </div>
                )
              )}
              <section className="min-w-0 space-y-3 [&_[data-slot=select-value]]:min-w-0" data-slot="release-related">
                <h2 ref={listHeading} tabIndex={-1} className="text-xl font-semibold">
                  {m.release_fidelity_related({}, o)}
                </h2>
                {read.streamState === 'unsupported' && <p>{m.release_fidelity_related_unsupported({}, o)}</p>}
                {read.streamState === 'unavailable' && <p>{m.release_fidelity_related_unavailable({}, o)}</p>}
                {read.streamState === 'withheld' && <p>{m.release_fidelity_related_withheld({}, o)}</p>}
                {read.streamState === 'denied' && <p>{m.release_fidelity_related_denied({}, o)}</p>}
                {read.streams.length > 0 && (
                  <RelatedCatalogueStreamPicker
                    id={`${headingId}-stream`}
                    label={m.work_parts_relation({}, o)}
                    streams={read.streams}
                    selected={
                      reader.kind === 'loading-page' ? (reader.intent.stream ?? read.stream?.key) : read.stream?.key
                    }
                    disabled={!!draft}
                    onSelect={(stream) => {
                      void startRead(
                        {
                          kind: 'page',
                          stream,
                          ...(admitted?.address.session ? { session: admitted.address.session } : {}),
                        },
                        undefined,
                        admitted,
                      );
                    }}
                  />
                )}
                <p ref={sliceStatus} tabIndex={-1} className="sr-only">
                  {m.release_fidelity_related({}, o)}
                </p>
                {reader.kind === 'loading-page' && <p role="status">{m.candidate_loading({}, o)}</p>}
                {read.streamState === 'empty' && <p>{m.release_fidelity_related_empty({}, o)}</p>}
                <ul ref={rowsRef} className="min-w-0">
                  {read.rows.map((row, index) => {
                    const labelId = `${headingId}-row-${index}`;
                    const target = read.stream ? releaseRowCompanion(read.release, row, read.stream) : undefined;
                    const occurrence = read.stream ? occurrenceFor(row, read.stream) : undefined;
                    const isSelected = !!occurrence && occurrence.key === selection?.key;
                    const summaryLabel = row.summary?.label?.value || m.subject_value_unlabelled({}, o);
                    const companion =
                      target && row.summary?.label?.value
                        ? destination(
                            `${subjectHref({ id: target.id, label: summaryLabel }, locale).href}/${target.kind}`,
                            target.kind,
                            'inspection',
                            occurrence,
                          )
                        : undefined;
                    return (
                      <li
                        key={`${row.holder}:${row.statementId}`}
                        aria-current={
                          isSelected &&
                          !row.statement?.qualifiers.some((part) => part.property.id === 'rezics:spoilerLevel')
                            ? 'location'
                            : undefined
                        }
                        data-selected-occurrence={
                          isSelected && (!row.statement || spoilerLevel(row.statement) === 0)
                            ? occurrence?.key
                            : undefined
                        }
                      >
                        <ReleaseAssociationGate
                          key={`${row.holder}:${row.statementId}:${sliceRevision.current}`}
                          row={row}
                          locale={locale}
                        >
                          <ContentItemFrame
                            as="div"
                            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 py-3"
                            data-release-occurrence={row.readability === 'readable' ? occurrence?.key : undefined}
                          >
                            <div className="min-w-0 flex-[1_1_12rem] space-y-1 wrap-anywhere">
                              <p className="sr-only">
                                {read.stream?.label.text || read.stream?.property} ·{' '}
                                {read.stream?.direction === 'inverse' ? '←' : '→'}
                              </p>
                              {row.summary && companion && (
                                <ListRowLink
                                  href={companion}
                                  aria-describedby={labelId}
                                  lang={row.summary.label?.language}
                                >
                                  {summaryLabel}
                                </ListRowLink>
                              )}
                              <p
                                id={`${labelId}-title`}
                                className="flex items-center gap-1 font-semibold"
                                lang={row.readability === 'readable' ? row.summary?.label?.language : undefined}
                              >
                                {row.readability === 'concealed'
                                  ? m.release_fidelity_related_concealed({}, o)
                                  : row.readability === 'unreadable'
                                    ? m.release_fidelity_related_unreadable({}, o)
                                    : summaryLabel}
                                {companion && (
                                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                                )}
                              </p>
                              <div id={labelId} className="text-sm text-muted-foreground empty:hidden">
                                {target?.kind === 'release' && (
                                  <ReleaseRowContext row={row} rows={read.rows} locale={locale} />
                                )}
                              </div>
                              {row.statement &&
                              row.readability === 'readable' &&
                              !(read.stream?.direction === 'forward' && companion && context !== candidateContext) ? (
                                <ListRowControl className="w-fit max-w-full text-sm text-muted-foreground">
                                  <CandidateValue
                                    snak={row.statement}
                                    related={row.related}
                                    locale={locale}
                                    link={
                                      read.stream?.direction === 'forward' && companion
                                        ? ReleaseSubjectLink
                                        : ReleaseValueLink
                                    }
                                  />
                                </ListRowControl>
                              ) : null}
                              {row.statement && target?.kind === 'file' && (
                                <ListRowControl>
                                  <details className="min-w-0 space-y-3" data-slot="release-occurrence-evidence">
                                    <NativeDisclosureSummary className={summaryClass}>
                                      {m.release_fidelity_select_detail({}, o)}
                                    </NativeDisclosureSummary>
                                    <ReleaseStatementEvidence
                                      statement={row.statement}
                                      read={{ release: read.release, public: { related: row.related } }}
                                      locale={locale}
                                    />
                                  </details>
                                </ListRowControl>
                              )}
                              {row.readability === 'readable' && !companion && (
                                <p>{m.release_fidelity_visit_unsupported({}, o)}</p>
                              )}
                              {row.readability === 'readable' &&
                                target?.kind !== 'release' &&
                                row.provenance.map((code, index) => (
                                  <p key={`${index}:${code}`} className="break-words text-sm text-muted-foreground">
                                    {m.release_fidelity_related_unknown({ code }, o)}
                                  </p>
                                ))}
                              {row.readability === 'readable' && target?.kind !== 'release' && row.historical && (
                                <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
                              )}
                            </div>
                            {occurrence && target?.kind === 'release' && (
                              <ListRowControl className="min-w-0 w-full">
                                <Button
                                  data-release-inspect=""
                                  aria-describedby={`${labelId}-title ${labelId}`}
                                  aria-expanded={isSelected}
                                  type="button"
                                  variant="outline"
                                  className={actionClass + ' w-full justify-start'}
                                  disabled={!!draft}
                                  aria-current={isSelected ? 'true' : undefined}
                                  onClick={(event) => (isSelected ? clearSelection() : inspect(row, event))}
                                >
                                  {isSelected
                                    ? m.release_fidelity_selected({}, o)
                                    : m.release_fidelity_select_detail({}, o)}
                                </Button>
                              </ListRowControl>
                            )}
                          </ContentItemFrame>
                        </ReleaseAssociationGate>
                        {row === detailRow && selectedPanel}
                      </li>
                    );
                  })}
                </ul>
                {history.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClass}
                    disabled={!!draft || busy}
                    onClick={(event) => {
                      const previous = history.at(-1)!;
                      movingBack.current = true;
                      setHistory((items) => items.slice(0, -1));
                      void startRead(
                        {
                          kind: 'page',
                          ...(previous.stream ? { stream: previous.stream } : {}),
                          ...(previous.cursor ? { cursor: previous.cursor } : {}),
                          ...(admitted?.address.session ? { session: admitted.address.session } : {}),
                        },
                        event,
                        admitted,
                      );
                    }}
                  >
                    {m.prq_previous({}, o)}
                  </Button>
                )}
                {read.next && (
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClass}
                    disabled={!!draft || reader.kind === 'loading-page'}
                    onClick={(event) =>
                      void startRead(
                        {
                          kind: 'page',
                          ...(read.stream?.key ? { stream: read.stream.key } : {}),
                          ...(read.next ? { cursor: read.next } : {}),
                          ...(admitted?.address.session ? { session: admitted.address.session } : {}),
                        },
                        event,
                        admitted,
                      )
                    }
                  >
                    {m.release_fidelity_next({}, o)}
                  </Button>
                )}
                {!detailRow && selectedPanel}
              </section>
              {!fileProfileReleased(read.release) && (
                <p data-slot="release-files-unavailable">{m.release_fidelity_files_unavailable({}, o)}</p>
              )}
              {draft && (
                <RelationEditor
                  id={draft.holder}
                  locale={locale}
                  search={search}
                  transport={transport.relation(draft.holder, draft.slot.context ?? read.public.subject.context)}
                  composition={{
                    statement: draft.statement,
                    slot: draft.slot,
                    positionEditable: false,
                    ...(draft.session ? { session: draft.session } : {}),
                  }}
                  onOpeningFocus={focusCorrection}
                  onClose={closeCorrection}
                />
              )}
              <OverviewSection
                data-slot="release-sources"
                headingId={`${headingId}-sources-title`}
                title={m.release_fidelity_sources({}, o)}
                headingProps={{ ref: sourcesHeading, tabIndex: -1 }}
                href={destination(`${href}/sources`, 'sources', 'sources')}
                headingClassName="text-lg"
                className="space-y-2"
              >
                <SourceRecordList sources={read.sources} empty={m.sources_no_citations({}, o)} rel="nofollow" />
              </OverviewSection>
              <CatalogueNavigationDecision
                open={blocker.status === 'blocked'}
                locale={locale}
                title={m.release_fidelity_title({}, o)}
                onStay={() => blocker.reset?.()}
                onLeave={() => blocker.proceed?.()}
                fallbackFocus={() => heading.current}
              />
              <nav className="flex flex-wrap gap-2" data-slot="release-return">
                {workHref && (
                  <a href={workHref} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), actionSm)}>
                    {m.release_fidelity_return({}, o)}
                  </a>
                )}
                {changesHref && (
                  <a href={changesHref} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), actionSm)}>
                    {catalogueEntries.changes({ id, title: title.text, locale }).label}
                  </a>
                )}

                <Button
                  type="button"
                  variant="outline"
                  className={actionClass}
                  disabled={!!draft}
                  onClick={(event) => retryCurrent(event)}
                >
                  {m.release_fidelity_reload({}, o)}
                </Button>
                {admitted?.address.cursor && (
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClass}
                    disabled={!!draft}
                    onClick={(event) => restart(event)}
                  >
                    {m.release_fidelity_restart({}, o)}
                  </Button>
                )}
              </nav>
            </div>
          </CatalogueCurrentReading>
        )}
      </section>
    </ReleaseDestination.Provider>
  );
}

function restoredReading(
  page: Parameters<typeof admittedRow>[0],
  read: Extract<ReleaseFidelityRead, { ok: true }>,
  visit: ReleaseVisit,
): ReleaseReadingState {
  const selection = visit.occurrence;
  const row = selection && admittedRow(page, selection);
  if (
    !selection ||
    read.returned !== 'restored' ||
    !row ||
    !read.stream ||
    releaseRowCompanion(read.release, row, read.stream)?.kind !== 'release'
  )
    return { kind: 'page', admitted: page };
  if (!read.detail || read.detail.subject.context !== visit.context || read.detail.subject.id !== selection.target)
    return { kind: 'selection-unavailable', admitted: page, selection };
  if (!isReleaseType(read.release, read.detail.subject.type))
    return { kind: 'selection-stale', admitted: page, selection };
  if (!Object.values(read.detail.subject.labels).some((label) => label.trim()))
    return { kind: 'selection-concealed', admitted: page, selection };
  return { kind: 'selected', admitted: page, selection, detail: read.detail };
}

function ReleaseAssociationGate({
  row,
  locale,
  children,
}: {
  row: ReleaseRow;
  locale: string;
  children: import('react').ReactNode;
}) {
  return (
    <ReleaseStatementGate statement={row.statement} locale={locale}>
      {children}
    </ReleaseStatementGate>
  );
}

function ReleaseStatementGate({
  statement,
  locale,
  children,
}: {
  statement: ReleaseRow['statement'];
  locale: string;
  children: import('react').ReactNode;
}) {
  return statement && spoilerLevel(statement) > 0 ? (
    <SpoilerBlur
      key={statement.id}
      label={m.subject_spoiler_show({}, { locale: locale as never })}
      hideLabel={m.subject_spoiler_hide({}, { locale: locale as never })}
      defer
    >
      {children}
    </SpoilerBlur>
  ) : (
    children
  );
}

function historicalNote(historical: boolean, o: { locale: never }) {
  return historical ? <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p> : null;
}

function ReleaseSubjectLink(props: Parameters<typeof ReleaseValueLink>[0]) {
  return <ReleaseValueLink {...props}>{m.candidate_view_public()}</ReleaseValueLink>;
}

// Never use hidden titles, including unrevealed spoilers, as a clue about another row.
function ReleaseRowContext({ row, rows, locale }: { row: ReleaseRow; rows: ReleaseRow[]; locale: string }) {
  const o = { locale: locale as never };
  const visible = (entry: ReleaseRow) =>
    entry.readability === 'readable' && entry.summary && (!entry.statement || spoilerLevel(entry.statement) === 0);
  if (!visible(row)) return null;
  const matches = rows.filter((entry) => visible(entry) && entry.summary?.label?.value === row.summary?.label?.value);
  const releases = matches.map((entry) => entry.summary!.id);
  const duplicates = matches.filter((entry) => entry.summary?.id === row.summary!.id);
  const peers = duplicates.filter(
    (entry) =>
      entry.historical === row.historical &&
      !!entry.statement === !!row.statement &&
      entry.provenance[0] === row.provenance[0],
  );
  return (
    <>
      {matches.length > duplicates.length && (
        <ListRowControl>
          {m.release_fidelity_title({}, o)}{' '}
          <ResourceIdentifier value={row.summary!.id} peers={releases} locale={locale} />
        </ListRowControl>
      )}
      {duplicates.length > 1 && (
        <p>
          {m.release_fidelity_same_release({}, o)}
          {row.statement && (
            <> · {row.historical ? m.release_fidelity_earlier_rules({}, o) : m.release_fidelity_current_rules({}, o)}</>
          )}
        </p>
      )}
      {row.provenance[0] && (
        <p className="wrap-anywhere">
          {m.subject_source({}, o)} · <bdi>{row.provenance[0]}</bdi>
        </p>
      )}
      {peers.length > 1 && (
        <ListRowControl>
          {m.relation_property({}, o)}{' '}
          <ResourceIdentifier value={row.statementId} peers={peers.map((entry) => entry.statementId)} locale={locale} />
        </ListRowControl>
      )}
    </>
  );
}

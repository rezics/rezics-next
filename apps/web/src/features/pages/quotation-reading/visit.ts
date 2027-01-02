import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { acceptCandidateReading, candidateContext, useCandidateReading } from '../candidate-reading-application';
import { usePageVisitHost } from '../visit-host-port';
import { subjectHref } from '../../../subject/load-subject';
import type { QuotationRead } from '../../catalogue/quotation';
import type { QuotationTransport } from '../quotation-view';
import type { PageMove } from '../../../search/visited-pages';

type Intent = Parameters<QuotationTransport['read']>[0];
type Success = Extract<QuotationRead, { ok: true }>;
type Failure = Extract<QuotationRead, { ok: false }>;
// Only intent crosses the transport boundary. The ordinal survives clipping the previous descriptor.
type Page = { intent: Intent; number: number };
type SavedPage = Page & { selection?: Selection | undefined };
type Selection = {
  quote: string;
  observation?: string | undefined;
  statementId?: string | undefined;
  property?: string | undefined;
  context?: string | undefined;
  release?: string | undefined;
  revision?: number | undefined;
};
type Visit = {
  page: Page;
  previous?: SavedPage | undefined;
  phase: 'loading' | 'ready' | 'failed';
  result?: QuotationRead | undefined;
  observation: number;
};

/** One volatile receipt, containing descriptors only, never quotation bodies or a history of pages.
 * Its reader observation belongs to the existing candidate session, with no additional subscription.
 * A full reload intentionally loses this receipt.
 */
let receipt:
  | {
      token: string;
      id: string;
      locale: string;
      context: string;
      reader: string;
      readerGeneration: number;
      page: SavedPage;
      previous?: SavedPage | undefined;
      origin?: string | undefined;
      place?: string | undefined;
      current: () => boolean;
    }
  | undefined;

function selectedText(read: Success, statementId: string | undefined, locale: string) {
  const row = read.selected;
  if (!row) return undefined;
  return statementId
    ? row.statements.find((text) => text.statementId === statementId)
    : (row.statements.find((text) => text.language === locale) ?? row.statements[0]);
}

function selectionOf(read: Success, statementId: string | undefined, locale: string): Selection | undefined {
  const row = read.selected;
  if (!row) return;
  const text = selectedText(read, statementId, locale);
  if (statementId && !text) return { quote: row.id, observation: row.observation, statementId };
  return {
    quote: row.id,
    observation: row.observation,
    ...(text?.statementId ? { statementId: text.statementId } : {}),
    ...(text?.property ? { property: text.property } : {}),
    ...(text?.assertion
      ? {
          context: text.assertion.context,
          release: text.assertion.release,
          revision: text.assertion.revision,
        }
      : {}),
  };
}

function selectionMatches(read: Success, expected: Selection) {
  const row = read.selected;
  if (!row || row.id !== expected.quote || row.observation !== expected.observation) return false;
  if (!expected.statementId) return true;
  const text = row.statements.find(
    (candidate) =>
      candidate.statementId === expected.statementId &&
      (expected.property === undefined || candidate.property === expected.property),
  );
  return (
    !!text &&
    (!expected.context || text.assertion?.context === expected.context) &&
    (!expected.release || text.assertion?.release === expected.release) &&
    (expected.revision === undefined || text.assertion?.revision === expected.revision)
  );
}

function readingMatchesContext(read: Success, context: string) {
  return (
    read.public.subject.context === context &&
    read.rows.every(
      (row) =>
        row.contexts.every((entry) => !entry.assertion || entry.assertion.context === context) &&
        row.statements.every((statement) => !statement.assertion || statement.assertion.context === context),
    )
  );
}

function safePath(value?: string) {
  return value &&
    value.length <= 2048 &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !/[\\\u0000-\u001f\u007f]/u.test(value) &&
    new TextEncoder().encode(value).byteLength <= 2048
    ? value
    : undefined;
}

// Only the current, disclosed links in this quotation can receive focus. The receipt holds
// neither an element nor its label, and the same target can occur in several assertions.
function linkPlace(link: HTMLAnchorElement) {
  const owner = link.closest<HTMLElement>('[data-quotation-owner]')?.dataset.quotationOwner;
  const place = link.dataset.quotationPlace;
  if (!owner || !place) return;
  const reference = link.closest<HTMLElement>('[data-source-reference-hash]')?.dataset.sourceReferenceHash;
  return JSON.stringify([owner, reference, place]);
}

function returnLink(heading: HTMLHeadingElement, place: string) {
  const links = heading.parentElement?.querySelectorAll<HTMLAnchorElement>('a[data-quotation-place]');
  if (!links) return;
  let match: HTMLAnchorElement | undefined;
  for (const link of links) {
    if (linkPlace(link) !== place) continue;
    if (match) return;
    match = link;
  }
  return match;
}

function returnContext(value: string | null | undefined) {
  const match = value && /~([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(value);
  return match?.[1];
}

export function useQuotationVisit(props: {
  id: string;
  locale: string;
  context?: string | undefined;
  quote?: string | undefined;
  returnTo?: string | undefined;
  transport: QuotationTransport;
  initial?: QuotationRead | undefined;
}) {
  const { id, locale, quote, initial } = props;
  const host = usePageVisitHost();
  const router = useRouter({ warn: false });
  const localToken = useId();
  const selectedRef = useRef<HTMLHeadingElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const transport = useRef(props.transport);
  transport.current = props.transport;
  const sequence = useRef(0);
  const mounted = useRef(false);
  const focus = useRef<{ owner: number; element: Element | null; place: string | undefined } | undefined>(undefined);
  const url = typeof window === 'undefined' ? undefined : new URL(window.location.href);
  const returnToken = url?.searchParams.get('quotationReturn');
  const [restoration] = useState(() => {
    const saved = receipt;
    receipt = undefined;
    if (!returnToken) return undefined;
    return saved?.token === returnToken &&
      saved.id === id &&
      saved.locale === locale &&
      saved.page.intent.quote === quote &&
      (!props.context || saved.context === props.context) &&
      saved.current()
      ? saved
      : null;
  });
  const context =
    restoration && restoration !== null
      ? restoration.context
      : (props.context ?? returnContext(returnToken) ?? candidateContext);
  const lostReceipt = returnToken !== null && restoration === null;
  const initialResult =
    initial?.ok && !readingMatchesContext(initial, context) ? ({ ok: false, reason: 'stale' } as const) : initial;
  // Context is a public native address. The bounded marker can recover that address after a lost receipt;
  // it carries no admission, session, cursor, or authorized reading authority.
  const token = `${localToken}~${context}`;
  const readingAddress = { candidate: 'quotation-visit', locale, address: [id, context] } as const;
  const work = useCandidateReading(readingAddress);
  const address = `${id}:${locale}:${context}`;
  const safeOrigin = safePath(props.returnTo) ?? restoration?.origin;
  const [text, setText] = useState<string | undefined>(restoration?.page.selection?.statementId);
  const restorePending = useRef(!!restoration);
  const selectedIntent = useRef<Selection | undefined>(restoration?.page.selection);
  const chosenText = useRef(text);
  chosenText.current = text;
  const [visit, setVisit] = useState<Visit>(() => ({
    page: restoration?.page ?? {
      number: 1,
      intent: {
        ...(!lostReceipt ? { quote: quote ?? (initial?.ok ? initial.selected?.id : undefined) } : {}),
        session: initialResult?.ok ? initialResult.session : undefined,
        context,
      },
    },
    previous: restoration?.previous,
    phase:
      restoration === null ? 'failed' : initialResult === undefined ? 'loading' : initialResult.ok ? 'ready' : 'failed',
    result: restoration === null ? { ok: false, reason: 'stale' } : initialResult,
    observation: 0,
  }));
  const current = useRef(visit);
  const source = useRef(address);
  const expectedQuote = useRef(quote);
  const publish = (next: Visit) => {
    current.current = next;
    setVisit(next);
  };

  function history(intent: Intent) {
    expectedQuote.current = intent.quote;
    if (!router || typeof window === 'undefined') return;
    const destination = new URL(window.location.href);
    if (intent.quote) destination.searchParams.set('quote', intent.quote);
    else destination.searchParams.delete('quote');
    if (props.context || context !== candidateContext) destination.searchParams.set('context', context);
    else destination.searchParams.delete('context');
    destination.searchParams.delete('quotationReturn');
    // Router history retains ordinary Back/Forward intent. Native page descriptors stay private.
    router.history.push(`${destination.pathname}${destination.search}`);
  }

  async function request(
    page: Page,
    previous?: SavedPage,
    focusSelected = false,
    push = false,
    expectedSelection?: Selection | null,
  ) {
    if (!work.active() || !mounted.current) return;
    receipt = undefined;
    const { intent, number } = page;
    const owner = ++sequence.current;
    const expected =
      expectedSelection === undefined
        ? restorePending.current
          ? restoration?.page.selection
          : undefined
        : expectedSelection;
    if (!expected) {
      restorePending.current = false;
      selectedIntent.current = undefined;
    }
    const requestIntent = { ...intent, context };
    focus.current =
      focusSelected || restorePending.current
        ? { owner, element: document.activeElement, place: restorePending.current ? restoration?.place : undefined }
        : undefined;
    publish({ page: { intent: requestIntent, number }, previous, phase: 'loading', observation: owner });
    let result: QuotationRead;
    try {
      result = await transport.current.read(requestIntent);
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    const accepted = acceptCandidateReading(work, readingAddress, result);
    if (!mounted.current || accepted.kind !== 'accepted' || owner !== sequence.current || source.current !== address)
      return;
    result = accepted.value;
    if (result.ok && !readingMatchesContext(result, context)) result = { ok: false, reason: 'stale' };
    if (result.ok && !expected) setText(undefined);
    if (expected && result.ok) {
      restorePending.current = false;
      selectedIntent.current = undefined;
      if (!selectionMatches(result, expected)) result = { ok: false, reason: 'stale' };
      else setText(expected.statementId);
    } else if (expected && result.ok === false && result.reason !== 'unavailable') {
      restorePending.current = false;
      selectedIntent.current = undefined;
    } else if (expected && !result.ok) {
      selectedIntent.current = expected;
    }
    publish({
      page: {
        number,
        intent: {
          ...requestIntent,
          ...(result.ok ? { session: result.session, quote: result.selected?.id ?? intent.quote } : {}),
        },
      },
      previous,
      phase: result.ok ? 'ready' : 'failed',
      result,
      observation: owner,
    });
    if (push && result.ok) history({ ...requestIntent, quote: result.selected?.id });
  }

  useEffect(() => {
    mounted.current = true;
    source.current = address;
    const focusElsewhere = (event: FocusEvent) => {
      if (focus.current && event.target !== focus.current.element && event.target !== selectedRef.current)
        focus.current = undefined;
    };
    document.addEventListener('focusin', focusElsewhere);
    // Supplied native data remains initial data: never refetch it on mount.
    if ((initial === undefined || restoration) && restoration !== null)
      void request(
        restoration?.page ?? { number: 1, intent: { quote, context } },
        restoration?.previous,
        !!restoration,
      );
    return () => {
      mounted.current = false;
      sequence.current += 1;
      focus.current = undefined;
      document.removeEventListener('focusin', focusElsewhere);
    };
  }, [work]);

  useEffect(() => {
    if (quote === expectedQuote.current) return;
    expectedQuote.current = quote;
    // A URL is only selection intent. Without an admitted descriptor it starts at page one.
    const retained = current.current;
    const onCurrentPage = quote && retained.result?.ok && retained.result.rows.some((row) => row.id === quote);
    if (onCurrentPage) {
      void request({ ...retained.page, intent: { ...retained.page.intent, quote } }, retained.previous, true);
    } else if (quote && retained.previous?.intent.quote === quote) {
      void request(retained.previous, undefined, true, false, retained.previous.selection ?? null);
    } else {
      void request({ number: 1, intent: { quote } }, undefined, true);
    }
  }, [quote]);

  useLayoutEffect(() => {
    const ticket = focus.current;
    if (visit.phase === 'loading' || !ticket || ticket.owner !== visit.observation) return;
    focus.current = undefined; // Consumed even if focus moved; blur cannot re-arm this ticket.
    if (
      work.active() &&
      mounted.current &&
      visit.result?.ok &&
      visit.result.admitted &&
      (document.activeElement === ticket.element ||
        (!ticket.element?.isConnected && document.activeElement === document.body))
    ) {
      const heading = selectedRef.current;
      if (!heading) return resultsRef.current?.focus();
      const link = ticket.place ? returnLink(heading, ticket.place) : undefined;
      (link ?? heading).focus();
    }
  }, [visit, work]);

  const read: Success | undefined = visit.phase === 'ready' && visit.result?.ok ? visit.result : undefined;
  if (read?.selected) selectedIntent.current = selectionOf(read, text, locale);
  const error: Failure | undefined =
    visit.phase === 'failed' && visit.result && !visit.result.ok ? visit.result : undefined;
  const facts = subjectHref({ id, label: read?.public.subject.labels[locale] ?? '' }, locale).href;
  const returnUrl = new URL(`${facts}/quotations`, 'https://local.invalid');
  if (read?.selected) returnUrl.searchParams.set('quote', read.selected.id);
  if (safeOrigin) returnUrl.searchParams.set('returnTo', safeOrigin);
  returnUrl.searchParams.set('quotationReturn', token);
  const returnHref = `${returnUrl.pathname}${returnUrl.search}`;

  function depart(event: MouseEvent<HTMLElement>) {
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    const href = link?.getAttribute('href');
    if (
      current.current !== visit ||
      !read?.selected ||
      !link ||
      !href?.startsWith('/') ||
      href.startsWith('//') ||
      /[\\\u0000-\u001f\u007f]/u.test(href) ||
      (link.target && link.target !== '_self') ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !work.active()
    )
      return;
    // Following a source in the comparison resumes that exact admitted version.
    const version = link.closest<HTMLElement>('[data-quotation-version]')?.dataset.quotationVersion;
    const selected =
      version && read.selected.statements.some((statement) => statement.statementId === version)
        ? version
        : chosenText.current;
    const observed = host.captureBrowserObservation();
    const readerGeneration = observed.generation;
    const reader = work.reader;
    receipt = {
      token,
      id,
      locale,
      context,
      reader,
      readerGeneration,
      page: { ...visit.page, selection: selectionOf(read, selected, locale) },
      previous: current.current.previous,
      origin: safeOrigin,
      place: read.selected.observation && link === document.activeElement ? linkPlace(link) : undefined,
      current: () => reader === observed.reader && readerGeneration === observed.generation && observed.current(),
    };
    // Departure retires every pending focus ticket without changing the admitted page.
    focus.current = undefined;
    if (router) {
      event.preventDefault();
      void router.navigate({ href });
    }
  }

  return {
    read,
    context,
    text,
    chooseText: (id?: string) => setText(id),
    error,
    selectedRef,
    resultsRef,
    safeOrigin,
    returnHref,
    depart,
    loading: visit.phase === 'loading',
    observation: visit.observation,
    select: (selected: string) =>
      current.current === visit && read?.rows.some((row) => row.id === selected)
        ? request(
            { ...visit.page, intent: { ...visit.page.intent, quote: selected, session: read.session } },
            visit.previous,
            true,
            true,
          )
        : Promise.resolve(),
    paging: {
      current: visit.page.intent.cursor,
      offered: read?.next,
      trail: { page: visit.page.number, prior: visit.previous ? [visit.previous.intent.cursor] : [] },
      onSelect(target: string | undefined, move: PageMove) {
        if (!read?.admitted || current.current !== visit) return;
        if (move === 'next') {
          if (!target || target !== read.next) return;
          void request(
            { number: visit.page.number + 1, intent: { cursor: target, session: read.session } },
            { ...visit.page, selection: selectedIntent.current },
            true,
            true,
          );
        } else if (visit.previous && target === visit.previous.intent.cursor) {
          void request(visit.previous, undefined, true, true, visit.previous.selection ?? null);
        } else if (move === 'first') {
          void request({ number: 1, intent: {} }, undefined, true, true, null);
        }
      },
    },
    restart: () => request({ number: 1, intent: {} }, undefined, false, true, null),
    refresh: () => request(visit.page, visit.previous, false, false, selectedIntent.current),
    retry: () =>
      error?.reason === 'unavailable'
        ? request(visit.page, visit.previous, false, false, selectedIntent.current)
        : Promise.resolve(),
  };
}

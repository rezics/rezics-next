import { IdentifierDetail } from '../../../resource-identifier';
import { ResourceDetails } from '../../../resource-details';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { RelationDraftNavigation } from '../relation-draft-navigation';
import { catalogueEditor, useEditorLifetime } from '../editor-lifetime';
import { cn } from '@rezics/ui/utils';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useRelationWindows, type RelationCoordinate } from '../relation-windows';
import { useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { pickText } from '@rezics/composition';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { ViewHeading } from '../../pages/view-heading';
import { spoilerLevel } from '../../pages/shared';
import { m } from '../../../paraglide/messages.js';
import { catalogueEntries } from '../catalogue-entry';
import type { RelationTransport, RelationDraft, RelationSlot } from '../../../subject/relation-candidates';
import { RelationEditor } from '../relation-editor';
import { useConsentFocus } from '../statement-consent-focus';
import { associationNames, CharacterRelationshipsGroups } from './groups';
import { associationCorrection } from './correction';
import {
  advanceCharacterRelationshipsCursor,
  associationReadingKey,
  createCharacterRelationshipsVisit,
  type CharacterRelationshipsOrigin,
  type CharacterRelationshipsVisit,
} from './navigation';
import {
  isCurrentCharacterRelationshipsRead,
  type CharacterAssociationRow,
  type CharacterAssociationStream,
  type CharacterRelationshipsRead,
} from './reading';

const actionClass = 'ui-control justify-start text-start';

export type CharacterRelationshipsTransport = {
  read: (stream?: string, cursor?: string, session?: string) => Promise<CharacterRelationshipsRead>;
  relation: (holder: string) => RelationTransport;
};

type ReadAction = 'next' | 'previous' | 'restart' | 'stream' | 'retry';
type FailedRead = Extract<CharacterRelationshipsRead, { ok: false }> & {
  address: RelationCoordinate;
  next: string | undefined;
  action: ReadAction;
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
type OpenDraft = Correction & {
  instance: number;
  returnFocus: HTMLElement;
  confirmClose: boolean;
};

export const CharacterRelationshipsView = catalogueEditor(CharacterRelationshipsLive);

function CharacterRelationshipsLive({
  id,
  locale,
  transport,
  search,
  initial,
  work,
  stream: initialStream,
  cursor: initialCursor,
  origin,
  visit,
  saveVisit,
  signedIn = true,
}: {
  id: string;
  locale: string;
  transport: CharacterRelationshipsTransport;
  search: EntityPickerSearch;
  initial?: CharacterRelationshipsRead | undefined;
  work?: string | undefined;
  stream?: string | undefined;
  cursor?: string | undefined;
  origin?: CharacterRelationshipsOrigin | undefined;
  visit?: CharacterRelationshipsVisit | undefined;
  saveVisit?: (visit: CharacterRelationshipsVisit) => void;
  signedIn?: boolean;
}) {
  const streamId = useId();
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const query = useRelationWindows<CharacterRelationshipsRead>({
    queryKey: ['character-relationships', id, locale, lifetime.generation],
    read: transport.read,
    current: lifetime.active,
    stream: initialStream,
    cursor: initialCursor,
    exact: !!visit || !!work,
    initial,
  });
  const [page, setPage] = useState<Extract<CharacterRelationshipsRead, { ok: true }>>();
  const [failure, setFailure] = useState<FailedRead>();
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<OpenDraft[]>([]);
  const [selectedWork, setSelectedWork] = useState(visit ? (visit.work ?? undefined) : work);
  const [returnChanged, setReturnChanged] = useState(false);
  const nextDraftInstance = useRef(0);
  const focusAfterOpen = useRef<OpeningFocus | undefined>(undefined);
  useLayoutEffect(() => () => focusAfterOpen.current?.cancel(), []);
  const focusAfterClose = useRef<HTMLElement | undefined>(undefined);
  const readFocus = useConsentFocus();
  const router = useRouter({ warn: false });
  const readSequence = useRef(0);
  const sliceStatus = useRef<HTMLParagraphElement>(null);
  const readFailure = useRef<HTMLParagraphElement>(null);
  const running = useRef(false);
  const session = useRef<string | undefined>(undefined);
  const cursorAddresses = useRef<(string | null)[]>(visit ? [...visit.cursors] : [initialCursor ?? null]);
  const cursorIndex = useRef(visit?.index ?? 0);
  const rank = useRef<number | null>(cursorAddresses.current[0] === null ? cursorIndex.current + 1 : null);
  const cursor = useRef<string | undefined>(cursorAddresses.current[cursorIndex.current] ?? undefined);
  const currentCursor = page || visit ? cursor.current : query.address.cursor;
  useLayoutEffect(() => {
    if (!visit && !page && query.data?.ok) cursorAddresses.current[0] = currentCursor ?? null;
  }, [visit, page, query.data, currentCursor]);
  const pageRoot = useRef<HTMLElement>(null);
  const focusAttempted = useRef(false);
  const read = page ?? (query.data?.ok ? query.data : undefined);
  const error = failure ?? (!page && query.data && !query.data.ok ? query.data : undefined);
  const concealed = !!error || (!page && query.isError);
  const stream = read?.stream;

  useLayoutEffect(() => {
    const target = focusAfterClose.current;
    if (!target) return;
    focusAfterClose.current = undefined;
    if (target.isConnected) target.focus();
  }, [drafts]);
  useLayoutEffect(() => {
    // A failed endpoint is not evidence that a saved work or statement disappeared.
    if (
      !visit ||
      focusAttempted.current ||
      concealed ||
      busy ||
      query.isFetching ||
      !read ||
      read.independentlyUnreadable
    )
      return;
    focusAttempted.current = true;
    const workMissing = !!visit.work && !read.rows.some((row) => row.holder === visit.work);
    const focus = visit?.focus;
    if (!focus) {
      if (workMissing) setReturnChanged(true);
      return;
    }
    const rowIndex = read.rows.findIndex((row) => row.holder === focus.holder && row.statementId === focus.statement);
    if (rowIndex < 0) {
      setReturnChanged(true);
      return;
    }
    if (workMissing) setReturnChanged(true);
    const row = pageRoot.current?.querySelector<HTMLElement>(`[data-relationship-row="${rowIndex}"]`);
    if (
      row?.isConnected &&
      (document.activeElement === document.body || document.activeElement === document.documentElement)
    )
      row.focus();
  }, [read, concealed, busy, query.isFetching, visit]);
  useLoadingFeedback(busy);
  const sliceRevision = useRef(0);
  const slice = useCatalogueLifetime(
    associationReadingKey(
      { id, stream: stream?.key, cursor: currentCursor, work: selectedWork },
      sliceRevision.current,
    ),
    lifetime,
  );
  const currentRead = isCurrentCharacterRelationshipsRead(
    read,
    { isSuccess: !!page || query.isSuccess, isFetching: busy || query.isFetching },
    {
      id,
      stream: stream?.key,
      cursor: currentCursor,
    },
  );
  useLayoutEffect(() => {
    if (!selectedWork || !read || read.independentlyUnreadable) return;
    if (read.rows.some((row) => row.holder === selectedWork)) return;
    setSelectedWork(undefined);
  }, [read, selectedWork]);
  function rememberVisit(
    key: string | undefined,
    workValue: string | undefined,
    focus?: { holder: string; statement: string },
  ) {
    const visitOrigin = origin ?? {
      id,
      locale,
      ...(query.data?.ok ? { context: query.data.public.subject.context } : {}),
    };
    const address = createCharacterRelationshipsVisit(visitOrigin, {
      stream: key,
      work: workValue,
      cursors: cursorAddresses.current,
      index: cursorIndex.current,
      ...(focus ? { focus } : {}),
    });
    if (address) saveVisit?.(address);
  }
  async function load(
    key: string | undefined,
    next?: string,
    event?: Pick<MouseEvent<HTMLButtonElement>, 'currentTarget' | 'detail'>,
    action: ReadAction = 'retry',
    retry?: RelationCoordinate,
  ) {
    if (!slice.active()) return;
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
        exact: action === 'retry' && (!!visit || !!selectedWork),
        prior:
          action === 'stream' || action === 'restart' ? [] : cursorAddresses.current.slice(0, cursorIndex.current + 1),
      });
      if (!lifetime.active()) return;
      if (!value.ok) {
        outcome = 'failure';
        setFailure({ ...value, address, next, action });
        return;
      }
      if (action !== 'retry') {
        focusAttempted.current = true;
        setReturnChanged(false);
      }
      setPage(value);
      session.current = value.session ?? address.session;
      cursor.current = address.cursor;
      setFailure(undefined);
      if (action === 'stream' || action === 'restart') {
        cursorAddresses.current = [null];
        cursorIndex.current = 0;
        rank.current = 1;
      } else if (action === 'previous') {
        const index = cursorAddresses.current.indexOf(next ?? null);
        if (index >= 0) {
          if (rank.current !== null) rank.current -= cursorIndex.current - index;
          cursorIndex.current = index;
        }
      } else if (action === 'next' && next) {
        const advanced = advanceCharacterRelationshipsCursor(cursorAddresses.current, cursorIndex.current, next);
        cursorAddresses.current = advanced.cursors;
        cursorIndex.current = advanced.index;
        if (rank.current !== null) rank.current++;
      }
      cursorAddresses.current[cursorIndex.current] = address.cursor ?? null;
      const workValue =
        (action === 'stream' && value.stream?.key !== stream?.key) ||
        (!value.independentlyUnreadable && !value.rows.some((row) => row.holder === selectedWork))
          ? undefined
          : selectedWork;
      if (workValue !== selectedWork) setSelectedWork(workValue);
      if (!value.independentlyUnreadable || focusAttempted.current || !visit)
        rememberVisit(value.stream?.key, workValue);
    } catch {
      if (!lifetime.active()) return;
      outcome = 'failure';
      setFailure({ ok: false, reason: 'unavailable', address: start, next, action });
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
  function open(
    row: CharacterAssociationRow,
    selected: CharacterAssociationStream,
    returnFocus: HTMLElement,
    keyboard: boolean,
  ) {
    if (!slice.active() || !signedIn) return;
    const correction = associationCorrection(row, selected);
    if (!correction) return;
    const key = `${row.holder}:${row.statementId}`;
    const instance = drafts.find((draft) => draft.key === key)?.instance ?? ++nextDraftInstance.current;
    orientOpening(instance, returnFocus, keyboard);
    setDrafts((previous) =>
      previous.some((draft) => draft.key === key)
        ? [...previous]
        : [...previous, { ...correction, key, session: read?.session, instance, returnFocus, confirmClose: false }],
    );
  }
  function closeDraft(instance: number) {
    setDrafts((previous) => {
      const closing = previous.find((draft) => draft.instance === instance);
      if (!closing) return previous;
      focusAfterClose.current = closing.returnFocus;
      return previous.filter((draft) => draft.instance !== instance);
    });
  }
  function selectWork(next: string | undefined) {
    if (!slice.active()) return;
    setSelectedWork(next);
  }
  function visitTarget(row: CharacterAssociationRow, event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !slice.active())
      return;
    rememberVisit(stream?.key, selectedWork, { holder: row.holder, statement: row.statementId });
    if (router) {
      event.preventDefault();
      const target = new URL(event.currentTarget.href);
      void router.navigate({ to: `${target.pathname}${target.search}${target.hash}` as never });
    }
  }
  const issue = error ?? read?.independentlyUnreadable;
  const expired = issue?.reason === 'invalid' || issue?.reason === 'stale';
  const failed =
    error?.reason === 'denied'
      ? m.candidate_denied({}, o)
      : expired
        ? m.character_relationships_slice({}, o)
        : m.configured_list_recovery_unavailable({}, o);
  const reload = (
    <Button
      className={actionClass}
      variant="outline"
      disabled={busy}
      onClick={(event) => {
        const retry =
          failure?.action === 'retry' ? failure.address : !page && !query.data?.ok ? query.address : undefined;
        void load(retry?.stream ?? stream?.key ?? initialStream, retry?.cursor ?? currentCursor, event, 'retry', retry);
      }}
    >
      {m.candidate_reload({}, o)}
    </Button>
  );
  // Rows and open drafts share names from this reading only.
  const names = read && (!concealed || drafts.length > 0) ? associationNames(read, locale) : undefined;
  function holderLabel(draft: OpenDraft) {
    if (!read || !names) return;
    if (read.public.subject.id === draft.id)
      return names.displayName(draft.id, pickText(read.public.subject.labels, locale).text);
    // Do not retain a name after leaving a page or re-expose a concealed row.
    const row = read.rows.find((item) => `${item.holder}:${item.statementId}` === draft.key);
    if (!row?.statement || spoilerLevel(row.statement) || row.summary?.id !== draft.id) return;
    const work = names.displayName(draft.id, row.summary.label?.value);
    const season = names.seasons.get(row);
    return season ? `${work} · ${names.displayName(season.id, season.text)}` : work;
  }
  const changes = catalogueEntries.changes({
    id,
    title: pickText(read?.public.subject.labels ?? {}, locale).text,
    locale,
  });
  return (
    <article
      ref={pageRoot}
      className="mx-auto w-full min-w-0 max-w-4xl space-y-6 [overflow-wrap:anywhere]"
      aria-busy={busy || query.isPending}
    >
      <ViewHeading label={m.character_relationships_title({}, o)} />

      {query.isPending && <p role="status">{m.candidate_loading({}, o)}</p>}
      {concealed && (
        <>
          <p ref={readFailure} role="alert" tabIndex={-1}>
            {failed}
          </p>
          <div className="flex flex-wrap gap-2">
            {failure && failure.action !== 'retry' && failure.reason === 'unavailable' && (
              <Button
                className={actionClass}
                variant="outline"
                disabled={busy}
                onClick={(event) =>
                  void load(failure.address.stream, failure.next, event, failure.action, failure.address)
                }
              >
                {m.subject_section_retry({}, o)}
              </Button>
            )}
            {expired && (
              <Button
                className={actionClass}
                variant="outline"
                disabled={busy}
                onClick={(event) => void load(stream?.key, undefined, event, 'restart')}
              >
                {m.character_relationships_restart({}, o)}
              </Button>
            )}
            {!expired && reload}
          </div>
        </>
      )}
      <div hidden={concealed} className="min-w-0 space-y-5">
        <RelationDraftNavigation drafts={drafts} prefix={streamId} locale={locale} />
        {read && !concealed && names && (
          <>
            <CharacterRelationshipsGroups
              id={id}
              locale={locale}
              read={read}
              names={names}
              streamId={streamId}
              selectedWork={selectedWork}
              busy={busy}
              sliceStatus={sliceStatus}
              onSelectStream={(key) => void load(key, undefined, undefined, 'stream')}
              onSelectWork={selectWork}
              {...(signedIn && currentRead ? { onCorrect: open } : {})}
              onTargetVisit={visitTarget}
              current={currentCursor}
              trail={{
                page: rank.current,
                prior: cursorAddresses.current.slice(0, cursorIndex.current).map((entry) => entry ?? undefined),
              }}
              returnChanged={returnChanged}
              onMove={(target, action, trigger, fromKeyboard) =>
                void load(
                  stream?.key,
                  target,
                  { currentTarget: trigger, detail: fromKeyboard ? 0 : 1 },
                  action === 'first' ? 'restart' : action,
                )
              }
              {...(returnChanged || expired
                ? {
                    onRestart: (event: MouseEvent<HTMLButtonElement>) =>
                      void load(stream?.key, undefined, event, 'restart'),
                  }
                : {})}
            />
            <div className="flex flex-wrap gap-2">
              {reload}
              <a className={cn(buttonVariants({ variant: 'outline' }), actionClass)} href={changes.href}>
                {m.character_relationships_changes({}, o)}
              </a>
            </div>
          </>
        )}
        {drafts.map((draft) => {
          const holder = holderLabel(draft);
          return (
            <section
              key={draft.instance}
              id={`${streamId}-draft-${draft.instance}`}
              tabIndex={-1}
              aria-label={m.rw_relations_draft({ number: String(draft.instance) }, o)}
              className="scroll-mt-24 space-y-3 border-t border-border pt-6 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <p className="text-sm font-semibold">{m.rw_relations_draft({ number: String(draft.instance) }, o)}</p>
              {holder ? (
                <p className="text-sm">
                  {m.character_relationships_holder({}, o)} · {holder}
                </p>
              ) : (
                <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
                  <dl className="mt-3">
                    <IdentifierDetail
                      label={m.character_relationships_holder({}, o)}
                      value={draft.id}
                      locale={locale}
                    />
                  </dl>
                </ResourceDetails>
              )}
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
          );
        })}
      </div>
    </article>
  );
}

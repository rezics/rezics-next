import { navigationActivation, type KnowledgeActivation } from './navigation-activation';
import { readHistoryWindow } from './history-turn';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import type { OperationAdmission } from '../kernel/exposure';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { m } from '../paraglide/messages.js';
import { readerSessionSource } from '../reader/lifetime';
import type { KnowledgeBacklinksRead, KnowledgeBacklinksRequest } from './backlinks-read';
import type { KnowledgeHistoryBinding, KnowledgeHistoryRow } from './history';
import {
  firstKnowledgeHistoryPage,
  knowledgeHistoryPages,
  retainKnowledgeHistoryNavigation,
  type KnowledgeHistoryNavigation,
} from './history-navigation';
import { notebookChoices } from './notebook-identity';
import type { KnowledgeNavigationPage, KnowledgeNavigationResult, KnowledgeNotebookRow } from './navigation-read';
import type { KnowledgePrivateAddress } from './private-knowledge';
import type { KnowledgePrivateOperations } from './private-page';
import { ReferenceReviewPanel } from './reference-review-panel';
import { ReferenceRepairVisit } from './reference-repair';
import type { Locale } from '../paraglide/runtime.js';
import { referenceCopy } from './reference-copy';
import { referenceRoles, type KnowledgeReference } from './reference-model';
import {
  rememberReferenceRepair,
  type BacklinkSelection,
  type ReferenceRepairSelection,
} from './reference-repair-selection';
import { KnowledgeDetails, KnowledgeIdentity, knowledgeActionLink, knowledgeControl } from './workspace';

export type KnowledgeHistoryBacklinks = Readonly<{
  admission: OperationAdmission;
  ownedAdmission: OperationAdmission;
  repairAdmission?: OperationAdmission;
  metadataAdmission?: OperationAdmission;
  returnToDocument: () => void;
  source: Pick<KnowledgePrivateOperations, 'read' | 'inspectReference' | 'revise' | 'readNotebook'>;
  read(
    address: KnowledgePrivateAddress,
    request: KnowledgeBacklinksRequest,
    expected: KnowledgeHistoryBinding,
    signal: AbortSignal,
  ): Promise<KnowledgeBacklinksRead>;
  readNotebooks(
    cursor: string | null,
    expected: KnowledgeHistoryBinding,
    signal: AbortSignal,
  ): Promise<KnowledgeNavigationResult>;
}>;

type Selection = Pick<KnowledgeNotebookRow, 'notebookId' | 'title'> & { detail?: string };
type Ready = Extract<KnowledgeBacklinksRead, { state: 'ready' }>;
type Relationship = 'all' | 'references' | 'copies' | KnowledgeReference['role'];
type Filter = { relationship: Relationship; query: string };
type Occurrence = Ready['page']['items'][number]['references'][number];
type ReadView =
  | { state: 'idle' | 'loading' }
  | Exclude<KnowledgeBacklinksRead, { state: 'ready' | 'unavailable' }>
  | (Ready & Filter & { navigation: KnowledgeHistoryNavigation })
  | { state: 'unavailable'; navigation: KnowledgeHistoryNavigation; filter?: Filter | undefined };
type NotebookRead =
  | Exclude<KnowledgeNavigationResult, { state: 'ready' }>
  | { state: 'ready'; page: Extract<KnowledgeNavigationPage, { kind: 'owned' }> };
type NotebookView = ({ state: 'loading' } | NotebookRead) & { navigation: KnowledgeHistoryNavigation };

function sourceChoices(items: Ready['page']['items'], locale: string) {
  const options = { locale: locale as never };
  const copy = referenceCopy(locale);
  const choices: { value: Relationship; label: string }[] = [{ value: 'all', label: m.rwkbsource_all({}, options) }];
  const roles = new Set(items.flatMap((item) => item.references.map((reference) => reference.role)));
  if (roles.size && items.some((item) => !item.references.length))
    choices.push({ value: 'references', label: copy.title });
  if (items.some((item) => item.copiedFromTarget) && items.some((item) => !item.copiedFromTarget))
    choices.push({ value: 'copies', label: m.rwkbsource_copies({}, options) });
  if (roles.size > 1) {
    for (const role of referenceRoles) {
      if (roles.has(role)) choices.push({ value: role, label: copy.roles[role] });
    }
  }
  return choices;
}

function ReferenceRepairLink({
  selection,
  expected,
  locale,
  current,
}: {
  selection: ReferenceRepairSelection;
  expected: { viewer: string; csrfToken: string };
  locale: string;
  current: () => boolean;
}) {
  const client = useQueryClient();
  const [token] = useState(() => crypto.randomUUID());
  return (
    <Link
      to="/knowledge/notebooks/$notebookId/documents/$documentId"
      params={selection.address}
      search={{ referenceRepair: token }}
      preload={false}
      className={`${knowledgeActionLink} scroll-mt-24`}
      onClick={(event) => {
        if (!current()) {
          event.preventDefault();
          return;
        }
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const remembered = rememberReferenceRepair(client, {
          token,
          selection,
          expected,
          sessionRevision: readerSessionSource(client).snapshot(),
          locale,
        });
        if (!remembered) event.preventDefault();
      }}
    >
      {m.knowledge_reference_repair_action({}, { locale: locale as never })}
    </Link>
  );
}

export function KnowledgeBacklinksPanel({
  address,
  target,
  workingRevisionId,
  binding,
  operations,
  locale,
  isCurrent,
  onRetire,
  region,
  titleId,
}: {
  address: KnowledgePrivateAddress;
  target: Pick<KnowledgeHistoryRow, 'revisionId' | 'sha256' | 'title'> | null;
  workingRevisionId?: string | undefined;
  binding: KnowledgeHistoryBinding;
  operations: KnowledgeHistoryBacklinks;
  locale: string;
  isCurrent: () => boolean;
  onRetire: (state: 'retired' | 'signed-out') => void;
  region: string;
  titleId?: string;
}) {
  const heading = useId();
  const pickerHeading = useId();
  const relationshipId = useId();
  const controls = useRef(new Map<Occurrence, HTMLButtonElement>());
  const filter = useRef<HTMLInputElement>(null);
  const chooser = useRef<HTMLButtonElement>(null);
  const jump = useRef<HTMLButtonElement>(null);
  const [inspection, setInspection] = useState<ComponentProps<typeof ReferenceRepairVisit> | null>(null);
  const options = { locale: locale as never };
  const [view, setView] = useState<ReadView>({ state: 'idle' });
  const [notebooks, setNotebooks] = useState<NotebookView | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [focus] = useState(createAuthoringNavigationFocus);
  const results = useRef<HTMLDivElement>(null);
  const notebookHeading = useRef<HTMLHeadingElement>(null);
  const chooseNotebook = useRef<HTMLButtonElement>(null);
  const arrive = useRef<'results' | 'notebooks' | null>(null);
  const active = useRef(false);
  const running = useRef(false);
  const sequence = useRef(0);
  const pageRead = useRef<AbortController | null>(null);
  const currentOwner = useRef(isCurrent);
  currentOwner.current = isCurrent;

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      sequence.current++;
      pageRead.current?.abort();
      running.current = false;
      focus.cancel();
      arrive.current = null;
    };
  }, [focus]);
  useLayoutEffect(() => {
    const target = arrive.current;
    if (target === null) return;
    arrive.current = null;
    focus.arrive(target === 'results' ? results.current : notebookHeading.current);
  });

  const sourceNotebookId = selection?.notebookId ?? address.notebookId;
  const expected = { viewer: binding.viewer, csrfToken: binding.csrfToken };
  const current = () => active.current && currentOwner.current();
  function begin(event?: KnowledgeActivation) {
    if (!current() || running.current) return null;
    const ticket = ++sequence.current;
    const controller = new AbortController();
    pageRead.current = controller;
    running.current = true;
    if (event) {
      const { trigger, keyboard } = navigationActivation(event);
      focus.request(trigger, keyboard, () => current() && sequence.current === ticket);
    } else focus.cancel();
    return { ticket, signal: controller.signal, current: () => current() && sequence.current === ticket };
  }
  function complete(ticket: number, state: KnowledgeBacklinksRead['state'] | NotebookRead['state']) {
    if (ticket !== sequence.current || !current()) return false;
    running.current = false;
    pageRead.current = null;
    if (state === 'retired' || state === 'signed-out') {
      setView({ state: 'idle' });
      setNotebooks(null);
      setSelection(null);
      focus.cancel();
      onRetire(state);
      return false;
    }
    return true;
  }
  async function read(navigation: KnowledgeHistoryNavigation, event?: KnowledgeActivation, keep?: Filter) {
    const started = begin(event);
    if (!started) return;
    const { ticket } = started;
    if (event && 'trigger' in event) focus.arrive(results.current);
    const request: KnowledgeBacklinksRequest = {
      ...(target ? { revisionId: target.revisionId, sha256: target.sha256 } : { scope: 'live' as const }),
      sourceNotebookId,
      cursor: navigation.cursor,
    };
    setView({ state: 'loading' });
    const turn = await readHistoryWindow<KnowledgeBacklinksRead>({
      ...started,
      request: navigation,
      read: async (cursor, signal) => {
        const result = await operations.read(address, { ...request, cursor }, expected, signal);
        if (result.state === 'ready' && !!result.page.liveHead !== (target === null)) return { state: 'unavailable' };
        return result;
      },
      describe: (result) =>
        result.state === 'ready'
          ? { empty: !result.page.items.length, next: result.page.next }
          : result.state === 'stale'
            ? 'stale'
            : 'stop',
      unavailable: { state: 'unavailable' },
    });
    if (!turn || !complete(ticket, turn.value.state)) return;
    navigation = turn.request;
    const result = turn.value;
    if (result.state === 'denied') setSelection(null);
    arrive.current = 'results';
    if (result.state === 'ready') {
      const page = turn.cycle ? { ...result.page, next: null } : result.page;
      setView({
        ...result,
        page,
        navigation: retainKnowledgeHistoryNavigation(navigation, page.next),
        query: keep?.query ?? '',
        relationship:
          keep && sourceChoices(result.page.items, locale).some((choice) => choice.value === keep.relationship)
            ? keep.relationship
            : 'all',
      });
    } else if (result.state === 'unavailable') {
      setView({ state: 'unavailable', navigation, filter: keep });
    } else {
      setView(result);
    }
  }
  async function readNotebooks(navigation: KnowledgeHistoryNavigation, event: KnowledgeActivation) {
    const started = begin(event);
    if (!started) return;
    const { ticket } = started;
    if ('trigger' in event) focus.arrive(notebookHeading.current);
    setNotebooks({ state: 'loading', navigation });
    const turn = await readHistoryWindow<KnowledgeNavigationResult>({
      ...started,
      request: navigation,
      read: (cursor, signal) => operations.readNotebooks(cursor, expected, signal),
      describe: (result) =>
        result.state === 'ready' && result.page.kind === 'owned'
          ? { empty: !result.page.notebooks.length, next: result.page.next }
          : result.state === 'changed'
            ? 'stale'
            : 'stop',
      unavailable: { state: 'unavailable' },
    });
    if (!turn || !complete(ticket, turn.value.state)) return;
    navigation = turn.request;
    const result = turn.value;
    if (result.state === 'denied') {
      setView({ state: 'idle' });
      setSelection(null);
    }
    arrive.current = 'notebooks';
    if (result.state !== 'ready') return setNotebooks({ ...result, navigation });
    if (result.page.kind !== 'owned') return setNotebooks({ state: 'unavailable', navigation });
    const page = turn.cycle ? { ...result.page, next: null } : result.page;
    setNotebooks({ state: 'ready', page, navigation: retainKnowledgeHistoryNavigation(navigation, page.next) });
  }
  function dismissNotebooks() {
    if (!current()) return;
    sequence.current++;
    pageRead.current?.abort();
    running.current = false;
    focus.cancel();
    arrive.current = null;
    setNotebooks(null);
  }
  function selectNotebook(row: Selection | null) {
    if (!current()) return;
    dismissNotebooks();
    setView({ state: 'idle' });
    setSelection(row?.notebookId === address.notebookId ? null : row);
  }

  const common = { type: 'button' as const, variant: 'outline' as const };
  const roleCopy = referenceCopy(locale);
  const { page, navigation, relationship, query } =
    view.state === 'ready' ? view : { page: null, navigation: null, relationship: 'all' as const, query: '' };
  const next = page?.next ?? null;
  const choices = page ? sourceChoices(page.items, locale) : [];
  const hasFilter = choices.length > 1;
  const role = referenceRoles.find((role) => role === relationship);
  const needle = query.trim().toLocaleLowerCase(locale);
  const showTitleFilter = (page?.items.length ?? 0) > 1 || !!query;
  const duplicates = identityPeers(
    page?.items ?? [],
    (item) => item.documentId,
    (item) => [item.title],
  );
  const rows =
    page?.items.map((item) => {
      const references = role ? item.references.filter((ref) => ref.role === role) : item.references;
      const visible =
        (!needle ||
          item.title.toLocaleLowerCase(locale).includes(needle) ||
          item.documentId.includes(needle) ||
          (needle.includes('…') &&
            shortenIdentifier(item.documentId, duplicates.get(item.documentId)).includes(needle))) &&
        (relationship === 'all' || (relationship === 'copies' ? item.copiedFromTarget : references.length > 0));
      return { item, references, visible };
    }) ?? [];
  // Keep the source and occurrence together. Reference IDs are only unique within their source.
  const matches = rows.filter((row) => row.visible);
  const occurrences = matches.flatMap(({ item, references }) => references.map((reference) => ({ item, reference })));
  const first = rows.length > 1 || occurrences.length > 1 ? occurrences[0]?.reference : undefined;
  function inspect(position: number) {
    const entry = occurrences[position];
    if (!entry || !current() || running.current || !navigation) return;
    const { item, reference } = entry;
    const opener = controls.current.get(reference);
    if (!opener?.isConnected) return;
    const source = {
      address: { notebookId: sourceNotebookId, documentId: item.documentId },
      sourceRevisionId: item.revisionId,
      sourceSha256: item.sha256,
      ...reference,
    };
    const exact: ReferenceRepairSelection | null = target && {
      ...source,
      target: {
        kind: 'revision',
        documentId: address.documentId,
        revisionId: target.revisionId,
        sha256: target.sha256,
      },
    };
    const selection: BacklinkSelection | null =
      exact ??
      (page?.liveHead
        ? { ...source, target: { kind: 'document', documentId: address.documentId, observed: page.liveHead } }
        : null);
    if (!selection) return;
    focus.cancel();
    const canRevise = operations.repairAdmission === 'available';
    // Freeze the clicked occurrence. A parent render must not restart the visit or lose an exact retry.
    setInspection({
      selection,
      locale: locale as Locale,
      visit: {
        expected,
        current,
        read: (address) => operations.source.read(address, expected),
        inspect: async (target, notebookId) =>
          operations.source.inspectReference
            ? operations.source.inspectReference({ target, notebookId, locale }, expected)
            : { state: 'unavailable' },
        revise: ({ viewer, csrfToken, credential, ...command }) =>
          operations.source.revise({ ...command, binding: { viewer, csrfToken, credential } }),
      },
      backlink: {
        opener,
        position,
        total: occurrences.length,
        move: inspect,
        returnToDocument: operations.returnToDocument,
        occurrenceDetail:
          item.references.length > 1
            ? shortenIdentifier(
                reference.referenceId,
                item.references.map((ref) => ref.referenceId),
              )
            : null,
        sourceDetail: duplicates.has(item.documentId)
          ? shortenIdentifier(item.documentId, duplicates.get(item.documentId))
          : null,
        canInspect: !!operations.source.inspectReference,
        targetTitle: target?.title,
        onRetire,
        notebookId: address.notebookId,
        // Never move the save basis of the editor underneath this visit.
        canRepair: !!exact && canRevise && selection.address.documentId !== address.documentId,
        separate: exact && canRevise && (
          <ReferenceRepairLink selection={exact} expected={expected} locale={locale} current={current} />
        ),
        close(refresh) {
          if (!current()) return;
          setInspection(null);
          if (refresh) {
            results.current?.focus();
            void read(navigation, undefined, { relationship, query });
          }
        },
      },
    });
  }
  function moveTo(control: HTMLElement | null) {
    if (!current() || running.current || !control?.isConnected) return;
    focus.cancel();
    control.focus();
  }
  function returnToSources() {
    moveTo(filter.current ?? chooser.current ?? jump.current);
  }
  const back = (
    <Button className={knowledgeControl} {...common} variant="ghost" onClick={returnToSources}>
      {m.rwkbsource_return({}, options)}
    </Button>
  );
  return (
    <section
      id={region}
      aria-labelledby={heading}
      aria-describedby={titleId}
      className="min-w-0 space-y-4 border-t border-border pt-4"
    >
      <h4 id={heading} className={titleId ? 'sr-only' : 'font-semibold'}>
        {target ? m.knowledge_backlinks_heading({}, options) : m.knowledge_backlinks_live({}, options)}
      </h4>
      {!target && <p className="text-sm text-muted-foreground">{m.knowledge_backlinks_live_hint({}, options)}</p>}
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-medium">{m.knowledge_backlinks_scope({}, options)}</span>
        <bdi>{selection?.title ?? m.knowledge_backlinks_current_notebook({}, options)}</bdi>
        {selection?.detail && <bdi className="text-muted-foreground">{selection.detail}</bdi>}
      </p>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button
          {...common}
          aria-disabled={view.state === 'loading' || notebooks !== null}
          className={`${knowledgeControl} aria-disabled:opacity-60`}
          onClick={(event) => {
            if (notebooks === null) void read(firstKnowledgeHistoryPage(), event);
          }}
        >
          {view.state === 'stale'
            ? m.knowledge_backlinks_restart({}, options)
            : target
              ? m.knowledge_backlinks_search({}, options)
              : m.knowledge_backlinks_live_find({}, options)}
        </Button>
        {operations.ownedAdmission === 'available' && (
          <Button
            {...common}
            ref={chooseNotebook}
            aria-haspopup="dialog"
            aria-expanded={notebooks !== null}
            aria-controls={notebooks === null ? undefined : pickerHeading}
            aria-disabled={view.state === 'loading' || notebooks !== null}
            className={`${knowledgeControl} aria-disabled:opacity-60`}
            onClick={(event) => {
              if (notebooks === null) void readNotebooks(firstKnowledgeHistoryPage(), event);
            }}
          >
            {m.knowledge_backlinks_other_notebook({}, options)}
          </Button>
        )}
      </div>
      <Dialog
        open={notebooks !== null}
        onOpenChange={(next) => {
          if (!next) dismissNotebooks();
        }}
      >
        <DialogContent finalFocus={chooseNotebook} initialFocus={notebookHeading} className="gap-3 sm:max-w-xl">
          <DialogTitle ref={notebookHeading} tabIndex={-1}>
            {m.knowledge_backlinks_other_notebook({}, options)}
          </DialogTitle>
          {notebooks !== null && (
            <div id={pickerHeading} aria-busy={notebooks.state === 'loading'} className="min-w-0 space-y-3">
              {notebooks.state === 'loading' && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
              {notebooks.state === 'ready' && (
                <>
                  <ul className="divide-y divide-border">
                    {notebookChoices(notebooks.page.notebooks, locale).map(({ row, detail }) => {
                      return (
                        <li key={row.notebookId}>
                          <Button
                            className="ui-control-sm h-auto max-w-full flex-col items-start whitespace-normal text-start leading-snug"
                            size="sm"
                            {...common}
                            variant="ghost"
                            onClick={() => selectNotebook({ notebookId: row.notebookId, title: row.title, detail })}
                          >
                            <bdi>{row.title}</bdi>
                            {detail && <bdi className="text-xs font-normal text-muted-foreground">{detail}</bdi>}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                  {!notebooks.page.notebooks.length && (
                    <p role="status">
                      {notebooks.page.next
                        ? m.knowledge_navigation_sparse({}, options)
                        : m.knowledge_navigation_empty({}, options)}
                    </p>
                  )}
                </>
              )}
              {notebooks.state === 'denied' && <p role="alert">{m.knowledge_private_denied({}, options)}</p>}
              {notebooks.state === 'changed' && <p role="alert">{m.knowledge_backlinks_changed({}, options)}</p>}
              {notebooks.state === 'unavailable' && (
                <p role="alert">{m.knowledge_navigation_unavailable({}, options)}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {notebooks.state === 'ready' && (
                  <VisitedPageNavigation
                    locale={locale}
                    section={m.knowledge_backlinks_other_notebook({}, options)}
                    {...knowledgeHistoryPages(notebooks.navigation, notebooks.page.next, readNotebooks)}
                  />
                )}
                {notebooks.state === 'unavailable' && (
                  <Button
                    className={knowledgeControl}
                    {...common}
                    onClick={(event) => void readNotebooks(notebooks.navigation, event)}
                  >
                    {m.knowledge_navigation_retry({}, options)}
                  </Button>
                )}
                {notebooks.state === 'changed' && (
                  <Button
                    className={knowledgeControl}
                    {...common}
                    onClick={(event) => void readNotebooks(firstKnowledgeHistoryPage(), event)}
                  >
                    {m.knowledge_backlinks_restart({}, options)}
                  </Button>
                )}
                {selection !== null && (
                  <Button className={knowledgeControl} {...common} onClick={() => selectNotebook(null)}>
                    {m.knowledge_backlinks_current_notebook({}, options)}
                  </Button>
                )}
                <Button className={knowledgeControl} {...common} onClick={dismissNotebooks}>
                  {m.editor_cancel({}, options)}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {view.state !== 'idle' && (
        <div
          ref={results}
          tabIndex={-1}
          className="min-w-0 space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
          aria-busy={view.state === 'loading'}
        >
          {view.state === 'loading' && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
          {page && navigation && (
            <>
              {page.liveHead && workingRevisionId && page.liveHead.revisionId !== workingRevisionId && (
                <p role="status">{m.knowledge_backlinks_live_updated({}, options)}</p>
              )}
              {page.items.length ? (
                <>
                  <p className="text-sm text-muted-foreground">{m.knowledge_backlinks_source_current({}, options)}</p>
                  {(showTitleFilter || hasFilter || first) && (
                    <div className="flex min-w-0 flex-wrap items-end gap-2">
                      {showTitleFilter && (
                        <Field className="min-w-0 sm:w-auto sm:min-w-52 sm:flex-1">
                          <FieldLabel htmlFor={`${relationshipId}-query`}>
                            {m.knowledge_backlinks_titles({}, options)}
                          </FieldLabel>
                          <Input
                            id={`${relationshipId}-query`}
                            ref={filter}
                            type="search"
                            autoComplete="off"
                            spellCheck={false}
                            maxLength={512}
                            value={query}
                            onChange={(event) => {
                              const value = event.currentTarget.value;
                              if (!current() || running.current) return;
                              focus.cancel();
                              setView((previous) =>
                                previous.state === 'ready' && previous.page === page
                                  ? { ...previous, query: value }
                                  : previous,
                              );
                            }}
                          />
                        </Field>
                      )}
                      {hasFilter && (
                        <Field className="min-w-0 sm:w-auto sm:min-w-52">
                          <FieldLabel htmlFor={relationshipId}>{m.rwkbsource_filter({}, options)}</FieldLabel>
                          <Select
                            value={relationship}
                            items={choices}
                            onValueChange={(value) => {
                              const choice = choices.find((choice) => choice.value === value);
                              if (!choice || !current() || running.current) return;
                              focus.cancel();
                              setView((previous) =>
                                previous.state === 'ready' && previous.page === page
                                  ? { ...previous, relationship: choice.value }
                                  : previous,
                              );
                            }}
                          >
                            <SelectTrigger
                              id={relationshipId}
                              ref={chooser}
                              className="w-full min-w-0 scroll-mt-24 whitespace-normal text-start [overflow-wrap:anywhere] *:data-[slot=select-value]:line-clamp-none"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent align="start">
                              {choices.map(({ value, label }) => (
                                <SelectItem key={value} value={value} className="whitespace-normal">
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                      )}
                      {first && (
                        <Button
                          {...common}
                          ref={jump}
                          className={`${knowledgeControl} scroll-mt-24`}
                          onClick={() => moveTo(controls.current.get(first) ?? null)}
                        >
                          {m.rwkbsource_first({}, options)}
                        </Button>
                      )}
                    </div>
                  )}
                  {showTitleFilter && (
                    <p role="status" className="text-sm text-muted-foreground">
                      {m.knowledge_backlinks_count({ sources: matches.length, links: occurrences.length }, options)}
                    </p>
                  )}
                  <ul
                    className="min-w-0 divide-y divide-border [overflow-wrap:anywhere]"
                    onKeyDown={(event) => {
                      if (
                        (showTitleFilter || hasFilter || first) &&
                        event.key === 'Escape' &&
                        !event.defaultPrevented &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        event.stopPropagation();
                        returnToSources();
                      }
                    }}
                  >
                    {matches.map(({ item, references }, index) => {
                      const id = `${relationshipId}-source-${index}`;
                      const repeated = duplicates.get(item.documentId);
                      const occurrenceIds = item.references.map((reference) => reference.referenceId);

                      return (
                        <li key={item.documentId} className="min-w-0 space-y-1 py-2">
                          <div id={id} className="flex flex-wrap items-baseline gap-x-2">
                            <Link
                              to="/knowledge/notebooks/$notebookId/documents/$documentId"
                              params={{ notebookId: sourceNotebookId, documentId: item.documentId }}
                              preload={false}
                              aria-describedby={repeated ? `${id}-document` : undefined}
                              className={`${knowledgeActionLink} font-medium`}
                            >
                              <bdi>{item.title}</bdi>
                            </Link>
                            {repeated && (
                              <bdi id={`${id}-document`} dir="ltr" className="font-mono text-xs text-muted-foreground">
                                {shortenIdentifier(item.documentId, repeated)}
                              </bdi>
                            )}
                          </div>
                          {item.copiedFromTarget && (
                            <p className="text-sm text-muted-foreground">{m.knowledge_backlinks_copy({}, options)}</p>
                          )}
                          {item.references.length > 0 && (
                            <ul className="min-w-0 space-y-1 text-sm">
                              {references.map((reference, position) => {
                                const occurrence = `${id}-reference-${position}`;
                                const isFirst = reference === first;
                                return (
                                  <li key={reference.referenceId}>
                                    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                                      <span id={occurrence} className="min-w-0">
                                        {roleCopy.roles[reference.role]}
                                        {item.references.length > 1 && (
                                          <>
                                            {' '}
                                            <bdi dir="ltr" className="font-mono">
                                              {shortenIdentifier(reference.referenceId, occurrenceIds)}
                                            </bdi>
                                          </>
                                        )}
                                      </span>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        className={`${knowledgeControl} scroll-mt-24`}
                                        aria-haspopup="dialog"
                                        ref={(button) => {
                                          if (button) controls.current.set(reference, button);
                                          else controls.current.delete(reference);
                                        }}
                                        aria-describedby={`${id} ${occurrence}`}
                                        onClick={() =>
                                          inspect(occurrences.findIndex((entry) => entry.reference === reference))
                                        }
                                      >
                                        {m.knowledge_backlinks_context({}, options)}
                                      </Button>
                                      {isFirst && back}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          {target &&
                            workingRevisionId &&
                            target.revisionId !== workingRevisionId &&
                            item.documentId !== address.documentId &&
                            item.references.length > 0 &&
                            operations.source.inspectReference && (
                              <ReferenceReviewPanel
                                key={JSON.stringify([
                                  workingRevisionId,
                                  operations.metadataAdmission,
                                  operations.repairAdmission,
                                ])}
                                address={address}
                                workingRevisionId={workingRevisionId}
                                operations={operations}
                                binding={expected}
                                locale={locale}
                                isCurrent={current}
                                onRetire={onRetire}
                                row={{
                                  description: id,
                                  request: {
                                    source: {
                                      notebookId: sourceNotebookId,
                                      documentId: item.documentId,
                                      revisionId: item.revisionId,
                                      sha256: item.sha256,
                                    },
                                    target: { ...address, revisionId: workingRevisionId },
                                    previous: { revisionId: target.revisionId, sha256: target.sha256 },
                                  },
                                  refresh() {
                                    if (!current()) return;
                                    results.current?.focus();
                                    void read(navigation, undefined, { relationship, query });
                                  },
                                }}
                              />
                            )}
                          <KnowledgeDetails label={m.knowledge_backlinks_source_revision({}, options)}>
                            <dl className="min-w-0 space-y-2 text-sm">
                              <KnowledgeIdentity
                                label={roleCopy.documentId}
                                value={item.documentId}
                                locale={locale}
                                peers={repeated}
                              />
                              <KnowledgeIdentity
                                label={m.knowledge_private_revision({}, options)}
                                value={item.revisionId}
                                locale={locale}
                              />
                              <KnowledgeIdentity
                                label={m.knowledge_history_digest({}, options)}
                                value={item.sha256}
                                locale={locale}
                              />
                              {references.some((reference) => reference.sourceBlockId !== undefined) && (
                                <div>
                                  <dt>{roleCopy.sourceBlock}</dt>
                                  {references.map(
                                    (reference) =>
                                      reference.sourceBlockId !== undefined && (
                                        <dd key={reference.referenceId}>
                                          {roleCopy.roles[reference.role]}{' '}
                                          {item.references.length > 1 && (
                                            <bdi dir="ltr" className="me-2 font-mono">
                                              {shortenIdentifier(reference.referenceId, occurrenceIds)}
                                            </bdi>
                                          )}
                                          <ResourceIdentifier
                                            locale={locale}
                                            label={roleCopy.sourceBlock}
                                            value={reference.sourceBlockId}
                                          />
                                        </dd>
                                      ),
                                  )}
                                </div>
                              )}
                            </dl>
                          </KnowledgeDetails>
                        </li>
                      );
                    })}
                  </ul>
                  {matches.length > 0 && (showTitleFilter || hasFilter) && !first && back}
                </>
              ) : (
                <p role="status">
                  {next !== null
                    ? m.knowledge_backlinks_sparse({}, options)
                    : !target
                      ? navigation.trail.page === 1
                        ? m.knowledge_backlinks_live_empty({}, options)
                        : m.knowledge_backlinks_live_end({}, options)
                      : navigation.trail.page === 1
                        ? m.knowledge_backlinks_empty({}, options)
                        : m.knowledge_backlinks_end({}, options)}
                </p>
              )}
              <VisitedPageNavigation
                locale={locale}
                section={target ? m.knowledge_backlinks_heading({}, options) : m.knowledge_backlinks_live({}, options)}
                {...knowledgeHistoryPages(navigation, next, read)}
              />
            </>
          )}
          {view.state === 'denied' && <p role="alert">{m.knowledge_private_denied({}, options)}</p>}
          {view.state === 'not-found' && <p role="alert">{m.knowledge_private_not_found({}, options)}</p>}
          {view.state === 'stale' && <p role="alert">{m.knowledge_backlinks_changed({}, options)}</p>}
          {view.state === 'unavailable' && (
            <>
              <p role="alert">{m.knowledge_backlinks_unavailable({}, options)}</p>
              <Button
                className={knowledgeControl}
                {...common}
                onClick={(event) => void read(view.navigation, event, view.filter)}
              >
                {m.knowledge_navigation_retry({}, options)}
              </Button>
            </>
          )}
          <Button
            {...common}
            variant="link"
            className={`${knowledgeControl} px-0`}
            onClick={operations.returnToDocument}
          >
            {m.knowledge_workspace_return_editor({}, options)}
          </Button>
        </div>
      )}
      {inspection && <ReferenceRepairVisit {...inspection} />}
    </section>
  );
}

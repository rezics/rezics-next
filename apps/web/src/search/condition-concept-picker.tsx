import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { FilterDocument, FilterStatement } from '@rezics/filter';
import { CheckIcon } from 'lucide-react';
import type { BookTagDraft } from './book-tag-draft';
import type { BookTag } from './book-criteria-model';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Field, FieldLabel, FieldSet } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { conditionConceptReferenceForRequest, conditionConceptSelection } from './condition-concept-model';
import {
  readConditionConceptReference,
  searchConditionConcepts,
  type ConditionConceptChoice,
  type ConditionConceptLookup,
  type ConditionConceptReference,
  type ConditionConceptSuggestions,
} from './condition-concept';

type ConceptFilterDocument = { statement: Extract<FilterStatement, { in: readonly string[] }> };
type SearchView =
  | Readonly<{ owner: string; phase: 'loading'; retryable: boolean }>
  | Readonly<{ owner: string; phase: 'settled'; result: ConditionConceptSuggestions }>;
type ReferenceView =
  | Readonly<{ owner: string; phase: 'loading'; retryable: boolean }>
  | Readonly<{ owner: string; phase: 'settled'; result: ConditionConceptReference }>;
type FocusIntent =
  | Readonly<{ kind: 'open'; visit: number }>
  | Readonly<{ kind: 'close'; visit: number }>
  | Readonly<{ kind: 'search'; owner: string; from: HTMLElement }>
  | Readonly<{ kind: 'reference'; owner: string; from: HTMLElement }>;

function ownsFocusOrLostTrigger(from: HTMLElement): boolean {
  const active = document.activeElement;
  return active === from || (!from.isConnected && (active === document.body || active === document.documentElement));
}

type Props = {
  value: FilterDocument;
  lookup: ConditionConceptLookup;
  locale: string;
  disabled: boolean;
  preventImplicitSubmit?: ((event: KeyboardEvent<HTMLElement>) => void) | undefined;
  onChange(value: FilterDocument): void;
  tagDraft?: BookTagDraft & {
    matching(tag: Omit<BookTag, 'excluded'>): BookTag | undefined;
    add(tag: BookTag & { label: string; schemeLabel?: string | undefined }): void;
  };
};

function matchMode(tag?: { includeChildren?: boolean | undefined }): '' | 'descendants' | 'exact' {
  if (!tag) return '';
  return tag.includeChildren ? 'descendants' : 'exact';
}

function referenceMessage(
  reference: ConditionConceptReference | undefined,
  options: { locale: (typeof locales)[number] },
) {
  if (!reference || reference.status === 'ready') return undefined;
  if (reference.status === 'preparing') return m.condition_concept_preparing({}, options);
  if (reference.status === 'restart') return m.condition_concept_restart({}, options);
  if (reference.status === 'unsupported') return m.condition_concept_unsupported({}, options);
  if (reference.status === 'refused') return m.condition_concept_refused({}, options);
  return m.condition_concept_unavailable({}, options);
}

function searchMessage(result: ConditionConceptSuggestions | undefined, options: { locale: (typeof locales)[number] }) {
  if (!result || result.status === 'ready') return undefined;
  if (result.status === 'preparing') return m.condition_concept_search_preparing({}, options);
  if (result.status === 'restart') return m.condition_concept_restart({}, options);
  if (result.status === 'unsupported') return m.condition_concept_unsupported({}, options);
  if (result.status === 'refused') return m.condition_concept_refused({}, options);
  return m.condition_concept_search_unavailable({}, options);
}

export function ConditionConceptPicker({ value, ...props }: Props) {
  if (!('statement' in value) || !('in' in value.statement)) return null;
  return <ConceptPicker value={{ statement: value.statement }} {...props} />;
}

function ConceptPicker({
  value,
  lookup,
  locale,
  disabled,
  preventImplicitSubmit,
  onChange,
  tagDraft,
}: Omit<Props, 'value'> & { value: ConceptFilterDocument }) {
  const statement = value.statement;
  const existingId = statement.concept ? statement.in[0] : undefined;
  const options = useMemo(() => ({ locale: locales.find((item) => item === locale) ?? 'en' }), [locale]);
  const id = useId();
  const searchInputId = `${id}-concept-search`;
  const schemeSelectId = `${id}-concept-scheme`;
  const modeSelectId = `${id}-concept-match`;
  const searchStatusId = `${id}-concept-search-status`;
  const referenceStatusId = `${id}-concept-reference-status`;
  const resultsId = `${id}-concept-results`;
  const pending = tagDraft?.pending;
  const bookPicker = !!tagDraft;
  const [open, setOpen] = useState(!!pending);
  const [query, setQuery] = useState('');
  const [queryEpoch, setQueryEpoch] = useState(0);
  const queryEpochRef = useRef(0);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const searchAttemptRef = useRef(0);
  const [referenceAttempt, setReferenceAttempt] = useState(0);
  const referenceAttemptRef = useRef(0);
  const [visitEpoch, setVisitEpoch] = useState(0);
  const visitEpochRef = useRef(0);
  const hasOpened = useRef(false);
  const searchRun = useRef(0);
  const referenceRun = useRef(0);
  const focusIntent = useRef<FocusIntent | undefined>(undefined);
  const searchInput = useRef<HTMLInputElement>(null);
  const schemeSelect = useRef<HTMLButtonElement>(null);
  const searchStatusElement = useRef<HTMLParagraphElement>(null);
  const referenceStatusElement = useRef<HTMLParagraphElement>(null);
  const resultsElement = useRef<HTMLUListElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [searchView, setSearchView] = useState<SearchView>();
  const searchViewRef = useRef<SearchView | undefined>(undefined);
  searchViewRef.current = searchView;
  const [referenceView, setReferenceView] = useState<ReferenceView>();
  const referenceViewRef = useRef<ReferenceView | undefined>(undefined);
  referenceViewRef.current = referenceView;
  const lookupIdentity = JSON.stringify([
    lookup.lifetimeKey ?? lookup.key,
    lookup.key,
    lookup.enabled,
    lookup.filter,
    lookup.releaseDigest,
    locale,
  ]);
  const selectionOwner = JSON.stringify([
    lookupIdentity,
    statement.property,
    existingId ?? null,
    statement.concept?.scheme ?? null,
    statement.concept?.includeChildren ?? null,
  ]);
  const [choiceState, setChoiceState] = useState<{ owner: string; value: ConditionConceptChoice }>();
  const choice = pending?.choice ?? (choiceState?.owner === selectionOwner ? choiceState.value : undefined);
  const [schemeState, setSchemeState] = useState<{ owner: string; value: string }>(() => ({
    owner: selectionOwner,
    value: statement.concept?.scheme ?? '',
  }));
  const [modeState, setModeState] = useState<{ owner: string; value: '' | 'exact' | 'descendants' }>(() => ({
    owner: selectionOwner,
    value: matchMode(statement.concept),
  }));
  const scheme =
    pending?.scheme ?? (schemeState.owner === selectionOwner ? schemeState.value : (statement.concept?.scheme ?? ''));
  const mode = pending
    ? matchMode(pending)
    : modeState.owner === selectionOwner
      ? modeState.value
      : matchMode(statement.concept);
  const currentSearchOwner = useRef('');
  const currentReferenceOwner = useRef('');
  const targetId = choice?.id ?? existingId;
  const makeSearchOwner = (text: string, epoch: number, attempt: number) =>
    JSON.stringify([lookupIdentity, text, epoch, attempt]);
  const makeReferenceOwner = (target: string | undefined, isOpen: boolean, visit: number, attempt: number) =>
    JSON.stringify([lookupIdentity, target ?? null, isOpen, visit, attempt]);
  const nextSearchOwner = makeSearchOwner(query, queryEpoch, searchAttempt);
  const nextReferenceOwner = makeReferenceOwner(targetId, open, visitEpoch, referenceAttempt);
  currentSearchOwner.current = nextSearchOwner;
  currentReferenceOwner.current = nextReferenceOwner;
  const currentSearchView = searchView?.owner === nextSearchOwner ? searchView : undefined;
  const searchResult = currentSearchView?.phase === 'settled' ? currentSearchView.result : undefined;
  const choices = searchResult?.status === 'ready' ? searchResult.choices : [];
  const peers = identityPeers(
    choices,
    (choice) => choice.id,
    (choice) => [choice.label],
  );
  const searchLoading = currentSearchView?.phase === 'loading';
  const currentReferenceView = referenceView?.owner === nextReferenceOwner ? referenceView : undefined;
  const reference =
    currentReferenceView?.phase === 'settled'
      ? conditionConceptReferenceForRequest(nextReferenceOwner, targetId ?? '', {
          owner: currentReferenceView.owner,
          value: currentReferenceView.result,
        })
      : undefined;
  const referenceLoading = currentReferenceView?.phase === 'loading';
  const readyReference = reference?.status === 'ready' ? reference : undefined;
  const selectedScheme =
    tagDraft && !scheme && readyReference?.schemes.length === 1
      ? readyReference.schemes[0]
      : readyReference?.schemes.find((entry) => entry.id === scheme);
  const previousTag =
    pending &&
    selectedScheme &&
    tagDraft?.matching({
      id: pending.choice.id,
      scheme: selectedScheme.id,
      includeChildren: pending.includeChildren,
    });
  const currentMeaning = statement.concept;
  const currentReference = !choice || choice.id === existingId ? readyReference : undefined;
  const schemePeers = identityPeers(
    readyReference?.schemes ?? [],
    (entry) => entry.id,
    (entry) => [entry.label],
  );
  const schemeName = (id: string, label?: string) => {
    const code = shortenIdentifier(id, schemePeers.get(id));
    return !label || label === id ? code : schemePeers.has(id) ? label + ' · ' + code : label;
  };
  const currentConceptLabel = currentReference?.label;
  const currentSchemeLabel = currentReference?.schemes.find((entry) => entry.id === currentMeaning?.scheme)?.label;
  const choiceAllowed = !!choice || !!existingId;
  const canApply =
    !disabled &&
    lookup.enabled &&
    choiceAllowed &&
    !!readyReference &&
    !!selectedScheme &&
    (mode === 'exact' || mode === 'descendants');
  const blockedMessage =
    lookup.blocked === 'scope'
      ? m.condition_concept_scope_unavailable({}, options)
      : lookup.blocked === 'private'
        ? m.condition_concept_private_unavailable({}, options)
        : lookup.blocked === 'metadata'
          ? m.condition_concept_metadata_unavailable({}, options)
          : undefined;
  const message = referenceLoading ? m.condition_concept_reading({}, options) : referenceMessage(reference, options);
  const searchStatusMessage = searchLoading
    ? m.condition_concept_searching({}, options)
    : searchMessage(searchResult, options);
  const showSearchRetry =
    searchResult?.status === 'preparing' ||
    searchResult?.status === 'unavailable' ||
    (searchLoading && currentSearchView?.phase === 'loading' && currentSearchView.retryable);
  const showReferenceRetry =
    reference?.status === 'preparing' ||
    reference?.status === 'unavailable' ||
    (referenceLoading && currentReferenceView?.phase === 'loading' && currentReferenceView.retryable);
  const searchRetryPending = searchLoading && currentSearchView?.phase === 'loading' && currentSearchView.retryable;
  const referenceRetryPending =
    referenceLoading && currentReferenceView?.phase === 'loading' && currentReferenceView.retryable;

  const moveVisit = () => {
    const next = visitEpochRef.current + 1;
    visitEpochRef.current = next;
    setVisitEpoch(next);
    return next;
  };
  const close = () => {
    if (tagDraft) setQuery('');
    tagDraft?.setPending(undefined);
    const visit = moveVisit();
    searchRun.current += 1;
    referenceRun.current += 1;
    if (searchViewRef.current?.phase === 'loading') {
      searchViewRef.current = undefined;
      setSearchView(undefined);
    }
    focusIntent.current = { kind: 'close', visit };
    setChoiceState(undefined);
    setSchemeState({ owner: selectionOwner, value: currentMeaning?.scheme ?? '' });
    setModeState({ owner: selectionOwner, value: matchMode(currentMeaning) });
    setOpen(false);
  };
  const toggle = () => {
    if (open) {
      close();
      return;
    }
    const visit = moveVisit();
    searchRun.current += 1;
    referenceRun.current += 1;
    hasOpened.current = true;
    focusIntent.current = { kind: 'open', visit };
    setChoiceState(undefined);
    setSchemeState({ owner: selectionOwner, value: currentMeaning?.scheme ?? '' });
    setModeState({ owner: selectionOwner, value: matchMode(currentMeaning) });
    setOpen(true);
  };
  const pick = (next: ConditionConceptChoice, from: HTMLElement) => {
    const sameIdentity = (choice?.id ?? existingId) === next.id;
    const attempt = referenceAttemptRef.current + 1;
    referenceAttemptRef.current = attempt;
    setReferenceAttempt(attempt);
    referenceRun.current += 1;
    if (tagDraft) {
      setQuery('');
      const code = shortenIdentifier(next.id, peers.get(next.id));
      const name =
        !next.label || next.label === next.id ? code : peers.has(next.id) ? next.label + ' · ' + code : next.label;
      tagDraft.setPending({ choice: next, name, scheme: '', includeChildren: false });
    } else {
      setChoiceState({ owner: selectionOwner, value: next });
      if (!sameIdentity) {
        setSchemeState({ owner: selectionOwner, value: '' });
        setModeState({ owner: selectionOwner, value: '' });
      }
    }
    const owner = makeReferenceOwner(next.id, open, visitEpoch, attempt);
    const loading: ReferenceView = { owner, phase: 'loading', retryable: false };
    referenceViewRef.current = loading;
    setReferenceView(loading);
    focusIntent.current = { kind: 'reference', owner, from };
  };
  const retrySearch = (from: HTMLElement) => {
    if (searchRetryPending || (searchResult?.status !== 'preparing' && searchResult?.status !== 'unavailable')) return;
    const attempt = searchAttemptRef.current + 1;
    searchAttemptRef.current = attempt;
    searchRun.current += 1;
    const owner = makeSearchOwner(query, queryEpoch, attempt);
    const loading: SearchView = { owner, phase: 'loading', retryable: true };
    searchViewRef.current = loading;
    setSearchView(loading);
    setSearchAttempt(attempt);
    focusIntent.current = { kind: 'search', owner, from };
  };
  const retryReference = (from: HTMLElement) => {
    if (
      referenceRetryPending ||
      (reference?.status !== 'preparing' && reference?.status !== 'unavailable') ||
      !targetId
    )
      return;
    const attempt = referenceAttemptRef.current + 1;
    referenceAttemptRef.current = attempt;
    referenceRun.current += 1;
    const owner = makeReferenceOwner(targetId, open, visitEpoch, attempt);
    const loading: ReferenceView = { owner, phase: 'loading', retryable: true };
    referenceViewRef.current = loading;
    setReferenceView(loading);
    setReferenceAttempt(attempt);
    focusIntent.current = { kind: 'reference', owner, from };
  };

  const requestLookup = useMemo<ConditionConceptLookup>(
    () => ({
      enabled: lookup.enabled,
      ...(lookup.filter ? { filter: lookup.filter } : {}),
      ...(lookup.releaseDigest ? { releaseDigest: lookup.releaseDigest } : {}),
      key: lookup.key,
      ...(lookup.lifetimeKey ? { lifetimeKey: lookup.lifetimeKey } : {}),
      ...(lookup.blocked ? { blocked: lookup.blocked } : {}),
    }),
    [lookup.enabled, lookup.filter, lookup.releaseDigest, lookup.key, lookup.lifetimeKey, lookup.blocked],
  );

  useEffect(() => {
    if (!open || !lookup.enabled || !lookup.filter || query.trim().length < 2) return;
    if (searchViewRef.current?.owner === nextSearchOwner && searchViewRef.current.phase === 'settled') return;
    const controller = new AbortController();
    let active = true;
    const run = ++searchRun.current;
    const retryable =
      searchViewRef.current?.owner === nextSearchOwner &&
      searchViewRef.current.phase === 'loading' &&
      searchViewRef.current.retryable;
    const loading: SearchView = { owner: nextSearchOwner, phase: 'loading', retryable };
    searchViewRef.current = loading;
    setSearchView(loading);
    void searchConditionConcepts(query, locale, controller.signal, requestLookup).then((result) => {
      if (
        active &&
        !controller.signal.aborted &&
        run === searchRun.current &&
        currentSearchOwner.current === nextSearchOwner
      ) {
        const settled: SearchView = { owner: nextSearchOwner, phase: 'settled', result };
        searchViewRef.current = settled;
        setSearchView(settled);
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [open, lookup.enabled, lookup.filter, query, locale, requestLookup, nextSearchOwner]);

  const shouldReadReference =
    lookup.enabled && !!targetId && !!lookup.releaseDigest && (open || (!hasOpened.current && !!existingId));
  useEffect(() => {
    if (!shouldReadReference || !targetId) return;
    if (referenceViewRef.current?.owner === nextReferenceOwner && referenceViewRef.current.phase === 'settled') return;
    const controller = new AbortController();
    let active = true;
    const run = ++referenceRun.current;
    const retryable =
      referenceViewRef.current?.owner === nextReferenceOwner &&
      referenceViewRef.current.phase === 'loading' &&
      referenceViewRef.current.retryable;
    const loading: ReferenceView = { owner: nextReferenceOwner, phase: 'loading', retryable };
    referenceViewRef.current = loading;
    setReferenceView(loading);
    void readConditionConceptReference(targetId, locale, requestLookup, controller.signal).then((result) => {
      if (
        active &&
        !controller.signal.aborted &&
        run === referenceRun.current &&
        currentReferenceOwner.current === nextReferenceOwner
      ) {
        const settled: ReferenceView = { owner: nextReferenceOwner, phase: 'settled', result };
        referenceViewRef.current = settled;
        setReferenceView(settled);
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [shouldReadReference, nextReferenceOwner, targetId, locale, requestLookup]);

  useEffect(() => {
    const intent = focusIntent.current;
    if (!intent) return;
    if (intent.kind === 'open') {
      if (intent.visit !== visitEpoch || !open) {
        focusIntent.current = undefined;
        return;
      }
      searchInput.current?.focus();
      // Leave room for the first suggestion above the sticky filter actions.
      if (bookPicker) searchInput.current?.scrollIntoView({ block: 'center' });
      focusIntent.current = undefined;
      return;
    }
    if (intent.kind === 'close') {
      if (intent.visit !== visitEpoch || open) {
        focusIntent.current = undefined;
        return;
      }
      editButton.current?.focus();
      focusIntent.current = undefined;
      return;
    }
    if (intent.kind === 'search') {
      if (intent.owner !== nextSearchOwner) {
        focusIntent.current = undefined;
        return;
      }
      if (currentSearchView?.phase !== 'settled') return;
      if (!ownsFocusOrLostTrigger(intent.from)) {
        focusIntent.current = undefined;
        return;
      }
      if (currentSearchView.result.status === 'ready' && currentSearchView.result.choices.length)
        resultsElement.current?.focus();
      else searchStatusElement.current?.focus();
      focusIntent.current = undefined;
      return;
    }
    if (intent.owner !== nextReferenceOwner) {
      focusIntent.current = undefined;
      return;
    }
    if (currentReferenceView?.phase !== 'settled') return;
    if (!ownsFocusOrLostTrigger(intent.from)) {
      focusIntent.current = undefined;
      return;
    }
    if (currentReferenceView.result.status === 'ready' && currentReferenceView.result.schemes.length) {
      const control = schemeSelect.current;
      // Base UI enables its trigger in a separate commit. Keep the original
      // request and focus owner through that commit, including removed Retry.
      if (control?.disabled) {
        const frame = requestAnimationFrame(() => {
          if (focusIntent.current !== intent) return;
          focusIntent.current = undefined;
          if (
            control === schemeSelect.current &&
            control.isConnected &&
            !control.disabled &&
            ownsFocusOrLostTrigger(intent.from)
          )
            control.focus();
        });
        return () => cancelAnimationFrame(frame);
      }
      control?.focus();
    } else referenceStatusElement.current?.focus();
    focusIntent.current = undefined;
  }, [open, visitEpoch, nextSearchOwner, nextReferenceOwner, currentSearchView, currentReferenceView, bookPicker]);

  const addTag = (excluded: boolean) => {
    if (!tagDraft || !choice || !canApply || !selectedScheme) return;
    tagDraft.add({
      id: choice.id,
      label: readyReference?.label ?? choice.label,
      scheme: selectedScheme.id,
      schemeLabel: selectedScheme.label,
      includeChildren: mode === 'descendants',
      excluded,
    });
    close();
  };
  return (
    <FieldSet
      className={
        tagDraft
          ? 'min-w-0 gap-2 rounded-md focus:outline-2 focus:outline-offset-2 focus:outline-ring'
          : 'min-w-0 gap-2 rounded-md border border-border/60 p-3'
      }
      data-condition-concept
      ref={pending ? tagDraft?.group : undefined}
      tabIndex={pending ? -1 : undefined}
      aria-labelledby={pending ? resultsId : undefined}
      aria-describedby={pending && message ? referenceStatusId : undefined}
    >
      {pending && (
        <p id={resultsId} className="font-medium wrap-anywhere">
          {m.search_book_tag_question({ tag: pending.name }, options)}
        </p>
      )}
      {currentMeaning && existingId && (
        <p className="text-sm" data-condition-concept-current>
          {m.condition_concept_current(
            {
              concept: currentConceptLabel || shortenIdentifier(existingId),
              scheme: schemeName(currentMeaning.scheme, currentSchemeLabel),
              match: currentMeaning.includeChildren
                ? m.condition_concept_descendants({}, options)
                : m.condition_concept_exact({}, options),
            },
            options,
          )}
        </p>
      )}
      {blockedMessage && (
        <p className="text-sm text-muted-foreground" role="status">
          {blockedMessage}
        </p>
      )}
      {message && (
        <p
          id={referenceStatusId}
          ref={referenceStatusElement}
          className="text-sm text-muted-foreground"
          role="status"
          tabIndex={-1}
          aria-busy={referenceLoading || undefined}
        >
          {message}
        </p>
      )}
      {showReferenceRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-disabled={referenceRetryPending || undefined}
          onClick={(event) => retryReference(event.currentTarget)}
        >
          {m.condition_concept_retry_reference({}, options)}
        </Button>
      )}
      {!pending && (
        <Button
          ref={editButton}
          type="button"
          variant={currentMeaning || tagDraft ? 'outline' : 'ghost'}
          className={tagDraft ? 'ui-touch-target w-fit' : undefined}
          aria-expanded={open}
          size="sm"
          disabled={disabled || !lookup.enabled}
          onClick={toggle}
        >
          {tagDraft
            ? open
              ? m.condition_concept_cancel({}, options)
              : m.search_book_add_tag({}, options)
            : currentMeaning
              ? m.condition_concept_edit({}, options)
              : m.condition_concept_add({}, options)}
        </Button>
      )}
      {currentMeaning && !open && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => {
            const { concept: _concept, ...remaining } = statement;
            onChange({ statement: remaining });
          }}
        >
          {m.condition_concept_use_literals({}, options)}
        </Button>
      )}
      {open && (
        <div className="grid min-w-0 gap-3">
          {!pending && (
            <Field>
              <FieldLabel htmlFor={searchInputId}>
                {tagDraft ? m.search_book_find_tag({}, options) : m.condition_concept_search({}, options)}
              </FieldLabel>
              <Input
                ref={searchInput}
                id={searchInputId}
                value={query}
                onChange={(event) => {
                  const epoch = queryEpochRef.current + 1;
                  queryEpochRef.current = epoch;
                  setQueryEpoch(epoch);
                  searchRun.current += 1;
                  if (searchViewRef.current?.phase === 'loading') {
                    searchViewRef.current = undefined;
                    setSearchView(undefined);
                  }
                  focusIntent.current = undefined;
                  setQuery(event.currentTarget.value);
                }}
                onKeyDown={preventImplicitSubmit}
                disabled={disabled}
                autoComplete="off"
              />
            </Field>
          )}
          {searchStatusMessage && (
            <p
              id={searchStatusId}
              ref={searchStatusElement}
              className="text-sm text-muted-foreground"
              role="status"
              tabIndex={-1}
              aria-busy={searchLoading || undefined}
            >
              {searchStatusMessage}
            </p>
          )}
          {showSearchRetry && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              aria-disabled={searchRetryPending || undefined}
              onClick={(event) => retrySearch(event.currentTarget)}
            >
              {m.condition_concept_retry_search({}, options)}
            </Button>
          )}
          {choices.length > 0 ? (
            <ul
              id={resultsId}
              ref={resultsElement}
              className="grid gap-1"
              tabIndex={-1}
              aria-label={m.condition_concept_results({}, options)}
            >
              {choices.map((entry) => (
                <li key={entry.id}>
                  <Button
                    type="button"
                    variant={choice?.id === entry.id ? 'secondary' : 'ghost'}
                    size="sm"
                    className="ui-touch-target h-auto max-w-full scroll-mb-28 whitespace-normal wrap-anywhere"
                    aria-pressed={choice?.id === entry.id}
                    onClick={(event) => pick(entry, event.currentTarget)}
                    disabled={disabled}
                  >
                    {entry.label && entry.label !== entry.id && <bdi>{entry.label}</bdi>}
                    {(!entry.label || entry.label === entry.id || peers.has(entry.id)) && (
                      <span className="text-muted-foreground">{shortenIdentifier(entry.id, peers.get(entry.id))}</span>
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          ) : searchResult?.status === 'ready' ? (
            <p className="text-sm text-muted-foreground" role="status" tabIndex={-1} ref={searchStatusElement}>
              {m.condition_concept_no_results({}, options)}
            </p>
          ) : null}
          {(choice || existingId) && (
            <>
              <Field>
                <FieldLabel htmlFor={schemeSelectId}>{m.condition_concept_scheme({}, options)}</FieldLabel>
                <Select
                  value={selectedScheme?.id ?? (scheme || null)}
                  onValueChange={(nextSelectValue) => {
                    const value = nextSelectValue ?? '';
                    if (pending) tagDraft?.setPending({ ...pending, scheme: value });
                    else setSchemeState({ owner: selectionOwner, value });
                  }}
                  disabled={disabled || !readyReference}
                >
                  <SelectTrigger ref={schemeSelect} id={schemeSelectId} className="w-full min-w-0">
                    <SelectValue>
                      {selectedScheme || scheme
                        ? schemeName(selectedScheme?.id ?? scheme, selectedScheme?.label)
                        : m.condition_concept_choose_scheme({}, options)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={null}>{m.condition_concept_choose_scheme({}, options)}</SelectItem>
                      {scheme && !readyReference?.schemes.some((entry) => entry.id === scheme) && (
                        <SelectItem value={scheme}>{schemeName(scheme)}</SelectItem>
                      )}
                      {readyReference?.schemes.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>
                          {schemeName(entry.id, entry.label)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              {tagDraft && pending ? (
                <>
                  <label className="ui-touch-target flex items-center gap-2 text-sm">
                    <NativeCheckbox
                      checked={mode === 'descendants'}
                      disabled={disabled || !readyReference}
                      onChange={(event) =>
                        tagDraft.setPending({ ...pending, includeChildren: event.currentTarget.checked })
                      }
                    />
                    {m.search_book_descendants({}, options)}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-touch-target"
                      disabled={!canApply}
                      aria-pressed={previousTag ? !previousTag.excluded : undefined}
                      onClick={() => addTag(false)}
                    >
                      {previousTag && !previousTag.excluded && <CheckIcon aria-hidden="true" />}
                      {m.search_book_require({}, options)}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-touch-target"
                      disabled={!canApply}
                      aria-pressed={previousTag?.excluded}
                      onClick={() => addTag(true)}
                    >
                      {previousTag?.excluded && <CheckIcon aria-hidden="true" />}
                      {m.search_book_exclude({}, options)}
                    </Button>
                    <Button type="button" variant="ghost" className="ui-touch-target" onClick={close}>
                      {m.search_book_cancel_tag({}, options)}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <Field>
                    <FieldLabel htmlFor={modeSelectId}>{m.condition_concept_match({}, options)}</FieldLabel>
                    <Select
                      value={mode === '' ? null : mode}
                      onValueChange={(nextSelectValue) =>
                        setModeState({
                          owner: selectionOwner,
                          value: (nextSelectValue ?? '') as '' | 'exact' | 'descendants',
                        })
                      }
                      disabled={disabled}
                    >
                      <SelectTrigger id={modeSelectId} className="w-full min-w-0">
                        <SelectValue>
                          {mode === 'exact'
                            ? m.condition_concept_exact({}, options)
                            : mode === 'descendants'
                              ? m.condition_concept_descendants({}, options)
                              : m.condition_concept_choose_match({}, options)}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={null}>{m.condition_concept_choose_match({}, options)}</SelectItem>
                          <SelectItem value="exact">{m.condition_concept_exact({}, options)}</SelectItem>
                          <SelectItem value="descendants">{m.condition_concept_descendants({}, options)}</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!canApply}
                      onClick={() => {
                        const next = conditionConceptSelection(
                          value,
                          choice?.id ?? existingId!,
                          scheme,
                          mode === 'descendants',
                        );
                        if (next) {
                          onChange(next);
                          close();
                        }
                      }}
                    >
                      {m.condition_concept_apply({}, options)}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={close}>
                      {m.condition_concept_cancel({}, options)}
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </FieldSet>
  );
}

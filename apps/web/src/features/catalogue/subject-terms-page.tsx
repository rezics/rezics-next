import { CatalogueLanguageInput, TermReplacement } from './catalogue-name-fields';
import { CorrectionEntry } from './correction-entry';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { SubjectTermsNavigationGuard } from './subject-terms-navigation';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { SubjectEditHeading } from './subject-edit-layout';
import { ResourceIdentifier } from '../../resource-identifier';
import { fileDescriptionLanguage } from './file-description-language';
import { termsLanguageFragment, type FileDescriptionEntry } from './subject-terms-link';
import { FormActions, FormFields } from '@rezics/ui/form-layout';
import { languageName } from '../../subject/language';
import { termsFieldGuidance } from './subject-terms-guidance';
import { MAX_SUBJECT_SOURCE_UNITS } from '@rezics/definitions/validate';
import {
  hasTermsPatch,
  languageDraft,
  termFields,
  termsPatch,
  type LanguageDraft,
  type TermEdit,
  type TermField,
  type TermsCommand,
  type TermsDraft,
  type TermsFailure,
  type TermsPageAuthority,
  type TermsPatch,
  type TermsRead,
  type TermsResult,
  type TermsSnapshot,
  type TermsTransport,
  termsCorrectionAllowed,
  unavailableTermsAuthority,
} from './subject-terms';
import {
  applyTermResolutions,
  partitionTermChanges,
  resolutionKey,
  reviewFingerprint,
  type ResolutionKind,
} from './subject-terms-resolution';
import { TermsConflictResolution } from './subject-terms-resolution-view';
import { TermsDraftReview, type DraftDestination } from './subject-terms-draft-review';

// Translated actions may wrap; official control height stays in the variant.
const actionClassName = 'ui-control text-center';

let nextTermsTransportKey = 0;
const termsTransportKeys = new WeakMap<TermsTransport, number>();

function termsTransportKey(transport: TermsTransport): number {
  const existing = termsTransportKeys.get(transport);
  if (existing !== undefined) return existing;
  const key = ++nextTermsTransportKey;
  termsTransportKeys.set(transport, key);
  return key;
}
// Leave room for the shared frame's focus/hover surface within the phone column.
const frameClassName = 'm-1 flex min-w-0 flex-col gap-4 p-3 sm:p-4';
const selectClassName = 'w-full min-w-0 max-w-full';
const linkClassName = buttonVariants({
  variant: 'link',
  className: 'ui-control justify-start',
});

export const SubjectTermsPage = catalogueEditor(SubjectTermsPageLive);

// Textarea offsets use UTF-16 code units. Count each separating newline, including empty lines.
function focusTermControl(control: HTMLElement | null, aliasIndex?: number) {
  control?.focus();
  if (aliasIndex !== undefined && control instanceof HTMLTextAreaElement) {
    const lines = control.value.split('\n');
    const value = lines[aliasIndex];
    if (value === undefined) return;
    const start = lines.slice(0, aliasIndex).reduce((offset, line) => offset + line.length + 1, 0);
    control.setSelectionRange(start, start + value.length);
  }
}

type LocalTermsDecision = {
  language: string;
  remove: boolean;
  generation: number;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  transport: TermsTransport;
  snapshot: TermsSnapshot;
  draft: LanguageDraft | undefined;
  opener: HTMLButtonElement;
};

type TermsReadVisit = {
  id: string;
  sequence: number;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  transport: TermsTransport;
  generation: number;
};

type InitialTermsRetryFocus = {
  action: object;
  visit: TermsReadVisit;
  opener: HTMLButtonElement;
  cancelled: boolean;
};

function needsLocalTermsConfirmation(snapshot: TermsSnapshot, language: string, draft?: LanguageDraft) {
  if (!draft) return false;
  const original = languageDraft(snapshot.subject, language);
  return termFields.some((field) => {
    const edit = draft[field];
    if (edit.mode === 'remove') return true;
    if (edit.mode !== 'set' || edit.value === original[field].value) return false;
    return edit.value !== '' || Object.hasOwn(snapshot.subject[field], language);
  });
}

function SubjectTermsPageLive({
  id,
  locale,
  session,
  transport,
  typeLabels,
  signInSearch,
  returnLanguage,
  fileDescription,
}: {
  id: string;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  transport: TermsTransport;
  typeLabels?: Record<string, string>;
  signInSearch?: string | undefined;
  returnLanguage?: string | undefined;
  fileDescription?: FileDescriptionEntry | undefined;
}) {
  const formId = useId();
  const domId = (part: string) => `${formId}-${part}`;
  const lifetime = useEditorLifetime();
  const options = { locale: locale as never };
  const retryAction = useRef<object | null>(null);
  const retryFocus = useRef<InitialTermsRetryFocus | null>(null);
  const retryBoundary = useRef<HTMLElement | null>(null);
  const currentOrigin = useRef<object | null>(null);
  const [initialRetry, setInitialRetry] = useState<'pending' | 'settled'>();
  const [settledRetry, setSettledRetry] = useState<InitialTermsRetryFocus | null>(null);
  const currentVisit = useRef<TermsReadVisit | null>(null);
  const previousVisit = currentVisit.current;
  if (
    !previousVisit ||
    previousVisit.id !== id ||
    previousVisit.locale !== locale ||
    previousVisit.session !== session ||
    previousVisit.transport !== transport ||
    previousVisit.generation !== lifetime.generation
  ) {
    if (retryFocus.current) retryFocus.current.cancelled = true;
    retryAction.current = null;
    currentVisit.current = {
      id,
      sequence: (previousVisit?.sequence ?? 0) + 1,
      locale,
      session,
      transport,
      generation: lifetime.generation,
    };
  }
  const visit = currentVisit.current!;
  const transportKey = termsTransportKey(transport);
  const query = useQuery({
    queryKey: [...['catalogue-terms', id, locale], lifetime.generation],
    queryFn: () => transport.read(id),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [language, setLanguage] = useState(locale);
  const [newLanguage, setNewLanguage] = useState('');
  const [languageError, setLanguageError] = useState(false);
  const [addedLanguages, setAddedLanguages] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<TermsDraft>({});
  const [failure, setFailure] = useState<TermsFailure>();
  const [comparison, setComparison] = useState<TermsRead>();
  const [resolution, setResolution] = useState<{ original: TermsSnapshot; intent: TermsPatch }>();
  const [choices, setChoices] = useState<Record<string, ResolutionKind>>({});
  const [replacements, setReplacements] = useState<Record<string, TermEdit>>({});
  const [reviewed, setReviewed] = useState<string | null>(null);
  const [savedState, setSavedState] = useState<{
    transportKey: number;
    result: Extract<TermsResult, { ok: true }>;
  }>();
  const saved = savedState?.transportKey === transportKey ? savedState.result : undefined;
  const [authorityOverride, setAuthorityOverride] = useState<{
    visit: TermsReadVisit;
    transportKey: number;
    snapshot: TermsSnapshot;
    authority: TermsPageAuthority;
  }>();
  const [authorityChecking, setAuthorityChecking] = useState(false);
  const [unknownPending, setUnknownPending] = useState(false);
  const unknownPendingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localDecision, setLocalDecision] = useState<LocalTermsDecision | null>(null);
  const running = useRef(false);
  const readScope = useMemo(() => ({}), [id, locale, session, transport, lifetime]);
  const currentReadScope = useRef(readScope);
  currentReadScope.current = readScope;
  const readIntent = useRef<{
    scope: object;
    opener: HTMLButtonElement;
    completed: boolean;
    cancel: () => void;
  } | null>(null);
  useLayoutEffect(() => () => readIntent.current?.cancel(), [readScope]);
  // Reuse the catalogue read-recovery rule: keep a usable opener, otherwise orient
  // only the completed explicit keyboard read whose visit and focus intent survived.
  useLayoutEffect(() => {
    const intent = readIntent.current;
    if (!intent) return;
    if (intent.scope !== readScope || !lifetime.active()) return intent.cancel();
    if (busy || !intent.completed) return;
    const document = intent.opener.ownerDocument;
    const active = document.activeElement;
    intent.cancel();
    if (active === intent.opener && intent.opener.isConnected && !intent.opener.disabled) return;
    if (active !== intent.opener && active !== document.body && active !== document.documentElement) return;
    const target =
      intent.opener.isConnected && !intent.opener.disabled
        ? intent.opener
        : document.getElementById(domId('read-result'));
    target?.focus();
  }, [busy, saved, comparison, readScope, lifetime]);
  const pending = useRef<TermsCommand | null>(null);
  const localDecisionRef = useRef<LocalTermsDecision | null>(null);
  const decisionFocus = useRef<{ decision: LocalTermsDecision; target: HTMLElement; language?: string } | null>(null);
  const focusAfterScaffoldRemoval = useRef(false);
  const cancelDecision = useRef<HTMLButtonElement>(null);
  const languageRef = useRef(language);
  languageRef.current = language;
  const [correction, setCorrection] = useState<{
    failure: TermsFailure;
    drafts: TermsDraft;
    tag: string;
    control: string;
    aliasIndex: number | undefined;
  }>();
  const base =
    saved?.reader.state === 'ready'
      ? saved.reader.snapshot
      : query.data?.state === 'ready'
        ? query.data.snapshot
        : undefined;
  const restored = useRef(false);
  const fileEntry = base?.subject.type === 'schema:MediaObject' && !base.profileHref ? fileDescription : undefined;
  const tagLabel = (tag: string) => (fileEntry ? fileDescriptionLanguage(tag, locale) : tag);
  const tagName = (tag: string) => (fileEntry ? undefined : languageName(tag, locale));
  const existingUnspecified = fileEntry && base && Object.hasOwn(base.subject.descriptions, 'und');
  if (base && !restored.current) {
    restored.current = true;
    if (fileEntry) {
      // A filename in this language does not establish the language of the description.
      setLanguage(returnLanguage && Object.hasOwn(base.subject.descriptions, returnLanguage) ? returnLanguage : '');
    } else if (returnLanguage && termFields.some((field) => Object.hasOwn(base.subject[field], returnLanguage))) {
      setLanguage(returnLanguage);
    }
  }
  // A rejected resolution is still an edit against the comparison, never the original draft.
  const stale =
    failure?.reason === 'stale' ||
    failure?.reason === 'conflict' ||
    (!!resolution && comparison?.state === 'ready' && failure?.reason === 'invalid');
  const authoritySnapshot = stale && comparison?.state === 'ready' ? comparison.snapshot : base;
  const authorityQuery = useQuery({
    queryKey: [
      'catalogue-terms-authority',
      transportKey,
      id,
      locale,
      session,
      lifetime.generation,
      visit.sequence,
      authoritySnapshot?.subject.id,
      authoritySnapshot?.etag,
    ],
    queryFn: async () => ({
      transportKey,
      id: authoritySnapshot!.subject.id,
      etag: authoritySnapshot!.etag,
      authority: transport.readAuthority ? await transport.readAuthority() : unavailableTermsAuthority,
    }),
    enabled: typeof window !== 'undefined' && !!authoritySnapshot && !saved && !authoritySnapshot.profileHref,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  function authorityFor(snapshot: TermsSnapshot): TermsPageAuthority {
    if (
      authorityOverride?.visit === visit &&
      authorityOverride.transportKey === transportKey &&
      authorityOverride.snapshot === snapshot
    )
      return authorityOverride.authority;
    const observed = authorityQuery.data;
    if (
      observed?.transportKey === transportKey &&
      observed.id === snapshot.subject.id &&
      observed.etag === snapshot.etag
    )
      return observed.authority;
    return unavailableTermsAuthority;
  }
  const origin = useMemo(
    () => ({}),
    [query.data, query.error, query.dataUpdatedAt, query.errorUpdatedAt, initialRetry, visit],
  );
  currentOrigin.current = !base && !query.isPending && !query.isFetching && !retryAction.current ? origin : null;
  useEffect(() => {
    const cancelOnPointer = () => {
      if (retryFocus.current) retryFocus.current.cancelled = true;
    };
    const cancelOnFocus = (event: FocusEvent) => {
      const intent = retryFocus.current;
      if (intent && event.target !== intent.opener && event.target !== document.body) intent.cancelled = true;
    };
    document.addEventListener('pointerdown', cancelOnPointer, true);
    document.addEventListener('focusin', cancelOnFocus, true);
    return () => {
      document.removeEventListener('pointerdown', cancelOnPointer, true);
      document.removeEventListener('focusin', cancelOnFocus, true);
    };
  }, []);
  useLayoutEffect(() => {
    retryAction.current = null;
    if (retryFocus.current) retryFocus.current.cancelled = true;
    retryFocus.current = null;
    setSettledRetry(null);
    setInitialRetry(undefined);
    return () => {
      retryAction.current = null;
      if (retryFocus.current) retryFocus.current.cancelled = true;
      retryFocus.current = null;
    };
  }, [visit]);
  useEffect(() => {
    setResolution(undefined);
    setComparison(undefined);
    setChoices({});
    setReplacements({});
    setReviewed(null);
  }, [visit]);
  const comparisonRevision = comparison?.state === 'ready' ? comparison.snapshot.subject.revision : 0;
  const originalRevision = resolution?.original.subject.revision ?? 0;
  useEffect(() => {
    setChoices({});
    setReviewed(null);
  }, [comparisonRevision, originalRevision]);
  async function retryInitial(event: MouseEvent<HTMLButtonElement>) {
    if (
      !lifetime.active() ||
      currentOrigin.current !== origin ||
      retryAction.current ||
      query.isFetching ||
      currentVisit.current !== visit
    )
      return;
    const action = {};
    retryAction.current = action;
    currentOrigin.current = null;
    const intent = event.detail === 0 ? { action, visit, opener: event.currentTarget, cancelled: false } : null;
    retryFocus.current = intent;
    setSettledRetry(null);
    setInitialRetry('pending');
    try {
      await query.refetch({ cancelRefetch: false });
    } finally {
      if (retryAction.current !== action) return;
      retryAction.current = null;
      if (!lifetime.active() || currentVisit.current !== visit) return;
      setInitialRetry('settled');
      if (intent && retryFocus.current === intent) setSettledRetry(intent);
    }
  }
  async function retryAuthority() {
    const snapshot = authoritySnapshot;
    if (
      !snapshot ||
      authorityChecking ||
      authorityQuery.isFetching ||
      running.current ||
      !lifetime.active() ||
      currentVisit.current !== visit ||
      currentReadScope.current !== readScope
    )
      return;
    setAuthorityChecking(true);
    try {
      const next = transport.readAuthority ? await transport.readAuthority() : unavailableTermsAuthority;
      if (
        !lifetime.active() ||
        currentVisit.current !== visit ||
        currentReadScope.current !== readScope ||
        (stale && (comparison?.state !== 'ready' || comparison.snapshot !== snapshot)) ||
        (!stale && base !== snapshot)
      )
        return;
      setAuthorityOverride({ visit, transportKey, snapshot, authority: next });
    } catch {
      if (
        lifetime.active() &&
        currentVisit.current === visit &&
        currentReadScope.current === readScope &&
        (stale ? comparison?.state === 'ready' && comparison.snapshot === snapshot : base === snapshot)
      )
        setAuthorityOverride({ visit, transportKey, snapshot, authority: unavailableTermsAuthority });
    } finally {
      if (lifetime.active() && currentVisit.current === visit && currentReadScope.current === readScope)
        setAuthorityChecking(false);
    }
  }
  // Deliberate keyboard recovery returns to the current editor or truthful failure boundary.
  useLayoutEffect(() => {
    if (!settledRetry || query.isPending || query.isFetching) return;
    setSettledRetry(null);
    setInitialRetry(undefined);
    if (retryFocus.current === settledRetry) retryFocus.current = null;
    if (settledRetry.cancelled || !lifetime.active() || currentVisit.current !== settledRetry.visit) return;
    const active = document.activeElement;
    if (settledRetry.opener.isConnected && active === settledRetry.opener) return;
    if (active !== document.body && active !== settledRetry.opener) return;
    (base ? document.getElementById(domId('title')) : retryBoundary.current)?.focus();
  }, [base, lifetime, query.isFetching, query.isPending, settledRetry, visit]);
  const current = useRef({
    language,
    locale,
    session,
    transport,
    snapshot: base,
    drafts,
    addedLanguages,
    generation: lifetime.generation,
    active: lifetime.active,
    available: false,
  });
  current.current = {
    language,
    locale,
    session,
    transport,
    snapshot: base,
    drafts,
    addedLanguages,
    generation: lifetime.generation,
    active: lifetime.active,
    available:
      !busy && !saved && session === 'signed-in' && !stale && !(failure?.reason === 'unavailable' && pending.current),
  };
  const uncertain =
    (unknownPending && pending.current !== null) || (failure?.reason === 'unavailable' && pending.current !== null);
  const authority = authoritySnapshot ? authorityFor(authoritySnapshot) : unavailableTermsAuthority;
  const correctionAllowed = !!authoritySnapshot && termsCorrectionAllowed(authority, authoritySnapshot);
  const isCurrentDecision = (decision: LocalTermsDecision) => {
    const latest = current.current;
    return (
      localDecisionRef.current === decision &&
      latest.active() &&
      latest.available &&
      languageRef.current === decision.language &&
      latest.language === decision.language &&
      latest.locale === decision.locale &&
      latest.session === decision.session &&
      latest.transport === decision.transport &&
      latest.snapshot === decision.snapshot &&
      latest.generation === decision.generation &&
      latest.drafts[decision.language] === decision.draft &&
      (!decision.remove || latest.addedLanguages.includes(decision.language))
    );
  };
  const activeDecision = localDecision && isCurrentDecision(localDecision) ? localDecision : null;
  const locked = busy || uncertain || stale || !!saved || session !== 'signed-in' || !!activeDecision;
  const resolving = stale && comparison?.state === 'ready' && !!resolution;
  const resolved = useMemo(() => {
    if (!resolving || comparison?.state !== 'ready' || !resolution) return;
    const changes = partitionTermChanges(resolution.original.subject, comparison.snapshot.subject, resolution.intent);
    const applied = applyTermResolutions(changes, comparison.snapshot.subject, choices, replacements);
    return {
      changes,
      ...applied,
      fingerprint: reviewFingerprint(
        comparison.snapshot.etag,
        comparison.snapshot.subject.revision,
        applied.patch,
        choices,
        replacements,
      ),
    };
  }, [resolving, comparison, resolution, choices, replacements]);
  const reviewCurrent = !!resolved && reviewed === resolved.fingerprint && resolved.unresolved.length === 0;
  const draftReview = useMemo(
    () => (base && !saved ? termsPatch(base.subject, drafts) : undefined),
    [base, saved, drafts],
  );
  const changeCount = resolved?.changeCount ?? draftReview?.changeCount ?? 0;
  const tooManyChanges = changeCount > MAX_SUBJECT_SOURCE_UNITS;
  const changeTotals = { count: String(changeCount), limit: String(MAX_SUBJECT_SOURCE_UNITS) };

  function chooseLanguage(next: string) {
    // Retire immediately, including two retained callbacks dispatched before React renders.
    if (next !== languageRef.current) currentLanguageAdmission.current = null;
    languageRef.current = next;
    setLanguage(next);
  }

  // Rendered actions belong to this reading and draft, even when their DOM nodes survive.
  const languageAdmission = useMemo(
    () => ({}),
    [visit, base, drafts, addedLanguages, language, newLanguage, busy, locked],
  );
  const currentLanguageAdmission = useRef<object | null>(languageAdmission);
  currentLanguageAdmission.current = languageAdmission;

  function isCurrentLanguageWorkspace() {
    return (
      lifetime.active() &&
      currentVisit.current === visit &&
      currentLanguageAdmission.current === languageAdmission &&
      languageRef.current === language &&
      !!base &&
      !running.current
    );
  }

  function canEditWorkspace() {
    return isCurrentLanguageWorkspace() && !locked && !localDecisionRef.current;
  }

  function navigateLanguage(next: string) {
    // Shared Select changes stay quiet and keep the existing uncertain-delivery admission.
    if (!isCurrentLanguageWorkspace() || busy || localDecisionRef.current) return;
    chooseLanguage(next);
  }
  const languageFocus = useRef<{
    visit: TermsReadVisit;
    snapshot: TermsSnapshot;
    drafts: TermsDraft;
    tag: string;
    invalid: boolean;
    destination: DraftDestination | 'add';
    pointer: boolean;
    opener: HTMLButtonElement;
    cancel: () => void;
  } | null>(null);
  const [, scheduleLanguageFocus] = useState(0);
  useLayoutEffect(() => () => languageFocus.current?.cancel(), []);
  useLayoutEffect(() => {
    const intent = languageFocus.current;
    if (!intent) return;
    intent.cancel();
    if (
      !lifetime.active() ||
      currentVisit.current !== intent.visit ||
      base !== intent.snapshot ||
      drafts !== intent.drafts ||
      language !== intent.tag ||
      busy ||
      (intent.destination === 'add' && locked) ||
      !intent.opener.isConnected ||
      intent.opener.ownerDocument.activeElement !== intent.opener
    )
      return;
    const draft = drafts[language];
    const destination = intent.destination === 'add' ? undefined : intent.destination;
    const field = destination?.field ?? termFields.find((field) => draft && draft[field].mode !== 'keep') ?? 'labels';
    const target = intent.invalid
      ? languageError
        ? 'new-language'
        : undefined
      : locked
        ? 'draft'
        : drafts[language]?.[field].mode === 'set'
          ? field
          : `${field}-mode`;
    if (!target) return;
    const control = intent.opener.ownerDocument.getElementById(domId(target));
    // Keep a pointer language switch quiet. Selecting a particular alias explicitly enters the textarea.
    if (intent.pointer && destination?.aliasIndex === undefined) control?.scrollIntoView({ block: 'center' });
    else focusTermControl(control, destination?.aliasIndex);
  });

  function reachLanguage(event: MouseEvent<HTMLButtonElement>, tag: string, destination: DraftDestination | 'add') {
    const add = destination === 'add';
    if (!isCurrentLanguageWorkspace() || !base || busy || localDecisionRef.current || (add && locked)) return;
    languageFocus.current?.cancel();
    const invalid = add && !/^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(tag);
    const opener = event.currentTarget;
    const document = opener.ownerDocument;
    const pointer = event.detail !== 0;
    if (pointer && !add && opener.isConnected) opener.focus({ preventScroll: true });
    if ((!pointer || !add) && document.activeElement === opener && opener.isConnected) {
      const cancel = () => {
        opener.removeEventListener('focusout', cancel);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', tabbed, true);
        document.defaultView?.removeEventListener('blur', cancel);
        if (languageFocus.current?.cancel === cancel) languageFocus.current = null;
      };
      const tabbed = (event: KeyboardEvent) => {
        if (event.key === 'Tab') cancel();
      };
      languageFocus.current = {
        visit,
        snapshot: base,
        drafts,
        tag: invalid ? language : tag,
        invalid,
        destination,
        pointer,
        opener,
        cancel,
      };
      opener.addEventListener('focusout', cancel);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('keydown', tabbed, true);
      document.defaultView?.addEventListener('blur', cancel);
      scheduleLanguageFocus((sequence) => sequence + 1);
    }
    if (add) {
      setLanguageError(invalid);
      if (invalid) return;
      if (!languages.includes(tag)) setAddedLanguages((previous) => [...previous, tag]);
      setNewLanguage('');
    }
    chooseLanguage(tag);
  }

  function clearLocalDraft(
    target: string,
    remove: boolean,
    expected: LanguageDraft | undefined,
    focusScaffold = false,
  ) {
    if (
      !lifetime.active() ||
      !base ||
      busy ||
      uncertain ||
      stale ||
      saved ||
      session !== 'signed-in' ||
      running.current
    )
      return;
    if (drafts[target] !== expected) return;
    // Stored terms can only be removed through an explicit field change and submission.
    if (remove && termFields.some((field) => Object.hasOwn(base.subject[field], target))) return;
    if (expected) currentLanguageAdmission.current = null;
    setDrafts((previous) => {
      if (previous[target] !== expected) return previous;
      const next = { ...previous };
      delete next[target];
      return next;
    });
    setFailure(undefined);
    if (remove) {
      setAddedLanguages((previous) => previous.filter((tag) => tag !== target));
      chooseLanguage(locale);
      if (focusScaffold) focusAfterScaffoldRemoval.current = true;
    }
  }

  function restoreDecisionFocus() {
    const intent = decisionFocus.current;
    decisionFocus.current = null;
    if (!intent) return false;
    const latest = current.current;
    return latest.active() &&
      latest.generation === intent.decision.generation &&
      latest.locale === intent.decision.locale &&
      latest.session === intent.decision.session &&
      latest.transport === intent.decision.transport &&
      latest.snapshot === intent.decision.snapshot &&
      (intent.language === undefined || latest.language === intent.language) &&
      intent.target.isConnected
      ? intent.target
      : false;
  }

  function closeLocalDecision() {
    const decision = localDecisionRef.current;
    if (!decision) return;
    if (decision && isCurrentDecision(decision)) {
      decisionFocus.current = { decision, target: decision.opener, language: decision.language };
    } else {
      decisionFocus.current = null;
    }
    localDecisionRef.current = null;
    setLocalDecision(null);
  }

  function requestLocalAction(remove: boolean, opener: HTMLButtonElement) {
    if (!lifetime.active() || !base || locked || running.current) return;
    if (remove && termFields.some((field) => Object.hasOwn(base.subject[field], language))) return;
    const draft = drafts[language];
    if (!needsLocalTermsConfirmation(base, language, draft)) {
      clearLocalDraft(language, remove, draft, remove);
      return;
    }
    const decision: LocalTermsDecision = {
      language,
      remove,
      generation: lifetime.generation,
      locale,
      session,
      transport,
      snapshot: base,
      draft,
      opener,
    };
    decisionFocus.current = null;
    localDecisionRef.current = decision;
    setLocalDecision(decision);
  }

  function confirmLocalAction(decision: LocalTermsDecision) {
    if (!isCurrentDecision(decision)) return;
    const target = decision.remove
      ? document.getElementById(domId('language'))
      : document.getElementById(domId('language'));
    if (target instanceof HTMLElement) decisionFocus.current = { decision, target };
    localDecisionRef.current = null;
    clearLocalDraft(decision.language, decision.remove, decision.draft);
    setLocalDecision(null);
  }

  useEffect(() => {
    if (localDecision && !isCurrentDecision(localDecision)) {
      if (localDecisionRef.current === localDecision) localDecisionRef.current = null;
      decisionFocus.current = null;
      setLocalDecision(null);
    }
  }, [localDecision, language, locale, session, transport, base, drafts, addedLanguages, lifetime.generation]);

  useLayoutEffect(() => {
    if (focusAfterScaffoldRemoval.current) {
      focusAfterScaffoldRemoval.current = false;
      document.getElementById(domId('language'))?.focus();
    }
  }, [language, addedLanguages]);
  // Old rendered correction actions must never address a replacement draft or reading.
  const currentCorrection = useRef({ failure, drafts, locked });
  currentCorrection.current = { failure, drafts, locked };
  useLayoutEffect(() => {
    if (!correction) return;
    setCorrection(undefined);
    if (
      !lifetime.active() ||
      (locked && !resolving) ||
      correction.failure !== failure ||
      correction.drafts !== drafts ||
      (correction.tag !== language && !resolving)
    )
      return;
    focusTermControl(document.getElementById(domId(correction.control)), correction.aliasIndex);
  }, [correction, failure, drafts, language, locked, lifetime]);
  const fieldLabel = (field: TermField) =>
    field === 'labels'
      ? m.catalogue_create_label({}, options)
      : field === 'descriptions'
        ? m.catalogue_create_description({}, options)
        : m.catalogue_create_aliases({}, options);
  const failureText = (reason: TermsFailure['reason']) =>
    reason === 'stale'
      ? m.catalogue_terms_stale({}, options)
      : reason === 'conflict'
        ? m.catalogue_terms_conflict({}, options)
        : reason === 'denied'
          ? m.catalogue_terms_denied({}, options)
          : reason === 'concealed'
            ? m.catalogue_create_concealed({}, options)
            : reason === 'signed-out'
              ? m.catalogue_terms_sign_in({}, options)
              : reason === 'invalid'
                ? m.catalogue_create_invalid({}, options)
                : m.catalogue_terms_uncertain({}, options);

  function update(field: TermField, edit: Partial<LanguageDraft[TermField]>) {
    if (!canEditWorkspace() || !base) return;
    setDrafts((previous) => {
      if (!canEditWorkspace()) return previous;
      const current = previous[language] ?? languageDraft(base.subject, language);
      return { ...previous, [language]: { ...current, [field]: { ...current[field], ...edit } } };
    });
    setFailure(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>, confirmed?: TermsSnapshot) {
    if (!lifetime.active()) return;
    event.preventDefault();
    if (activeDecision || (tooManyChanges && !pending.current)) return;
    if (!base || !draftReview || running.current || session !== 'signed-in' || (stale && !confirmed)) return;
    const snapshot = confirmed ?? base;
    if (!termsCorrectionAllowed(authorityFor(snapshot), snapshot)) return;
    running.current = true;
    setSubmitting(true);
    setBusy(true);
    try {
      // A page observation is not a grant. Recheck the mounted operation before sealing a new command or replay.
      let freshAuthority: TermsPageAuthority;
      try {
        freshAuthority = transport.readAuthority ? await transport.readAuthority() : unavailableTermsAuthority;
      } catch {
        freshAuthority = unavailableTermsAuthority;
      }
      if (
        !lifetime.active() ||
        currentVisit.current !== visit ||
        currentReadScope.current !== readScope ||
        (stale && (comparison?.state !== 'ready' || comparison.snapshot !== snapshot)) ||
        (!stale && base !== snapshot)
      )
        return;
      setAuthorityOverride({ visit, transportKey, snapshot, authority: freshAuthority });
      if (!termsCorrectionAllowed(freshAuthority, snapshot)) return;

      if (stale && confirmed && !pending.current) {
        if (!resolved || resolved.unresolved.length || reviewed !== resolved.fingerprint) return;
        if (resolved.errors.length || !hasTermsPatch(resolved.patch)) {
          setFailure({ ok: false, reason: 'invalid', errors: resolved.errors });
          return;
        }
        pending.current = {
          id: snapshot.subject.id,
          etag: snapshot.etag,
          key: crypto.randomUUID(),
          patch: resolved.patch,
          ...(snapshot.session ? { session: snapshot.session } : {}),
        };
        unknownPendingRef.current = false;
        setUnknownPending(false);
      } else if (!pending.current) {
        if (draftReview.errors.length || !hasTermsPatch(draftReview.patch)) {
          setFailure({ ok: false, reason: 'invalid', errors: draftReview.errors });
          return;
        }
        pending.current = {
          id: snapshot.subject.id,
          etag: snapshot.etag,
          key: crypto.randomUUID(),
          patch: draftReview.patch,
          ...(snapshot.session ? { session: snapshot.session } : {}),
        };
        unknownPendingRef.current = false;
        setUnknownPending(false);
      }
      const command = pending.current;
      if (!command) return;
      const wasUnknown = unknownPendingRef.current;
      if (!stale) setComparison(undefined);
      setFailure(undefined);
      const result = await transport.submit(command);
      if (!lifetime.active() || currentVisit.current !== visit || currentReadScope.current !== readScope) return;
      if (result.ok) {
        setSavedState({ transportKey, result });
        pending.current = null;
        unknownPendingRef.current = false;
        setUnknownPending(false);
        setResolution(undefined);
        setChoices({});
        setReviewed(null);
      } else {
        const uncertainResult = result.reason === 'unavailable' || wasUnknown;
        setFailure(uncertainResult ? { ok: false, reason: 'unavailable' } : result);
        if (result.reason === 'stale' || result.reason === 'conflict') {
          pending.current = null;
          unknownPendingRef.current = false;
          setUnknownPending(false);
          setComparison(undefined);
          setResolution({ original: snapshot, intent: command.patch });
          setChoices({});
          setReviewed(null);
        } else if (uncertainResult) {
          unknownPendingRef.current = true;
          setUnknownPending(true);
        } else {
          pending.current = null;
          unknownPendingRef.current = false;
          setUnknownPending(false);
        }
        if (result.reason === 'denied' || result.reason === 'signed-out' || result.reason === 'concealed') {
          try {
            const refreshed = transport.readAuthority ? await transport.readAuthority() : unavailableTermsAuthority;
            if (lifetime.active() && currentVisit.current === visit && currentReadScope.current === readScope)
              setAuthorityOverride({ visit, transportKey, snapshot, authority: refreshed });
          } catch {
            if (lifetime.active() && currentVisit.current === visit && currentReadScope.current === readScope)
              setAuthorityOverride({ visit, transportKey, snapshot, authority: unavailableTermsAuthority });
          }
        }
      }
    } catch {
      if (!lifetime.active() || currentVisit.current !== visit || currentReadScope.current !== readScope) return;
      setFailure({ ok: false, reason: 'unavailable' });
      unknownPendingRef.current = true;
      setUnknownPending(true);
    } finally {
      running.current = false;
      if (lifetime.active()) {
        setSubmitting(false);
        setBusy(false);
      }
    }
  }

  async function reread(event: MouseEvent<HTMLButtonElement>) {
    if (!lifetime.active()) return;
    if (!base || running.current) return;
    readIntent.current?.cancel();
    const opener = event.currentTarget;
    const document = opener.ownerDocument;
    if (event.detail === 0 && document.activeElement === opener && opener.isConnected) {
      const cancel = () => {
        document.removeEventListener('focusin', moved, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', tabbed, true);
        document.defaultView?.removeEventListener('blur', cancel);
        if (readIntent.current?.cancel === cancel) readIntent.current = null;
      };
      const moved = (event: FocusEvent) => {
        if (event.target !== opener) cancel();
      };
      const tabbed = (event: KeyboardEvent) => {
        if (event.key === 'Tab') cancel();
      };
      readIntent.current = { scope: readScope, opener, completed: false, cancel };
      document.addEventListener('focusin', moved, true);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('keydown', tabbed, true);
      document.defaultView?.addEventListener('blur', cancel);
    }
    running.current = true;
    setBusy(true);
    try {
      const result = saved ? await transport.read(saved.id, saved.session) : await transport.read(id, base.session);
      if (!lifetime.active() || currentReadScope.current !== readScope) return;
      if (saved) setSavedState({ transportKey, result: { ...saved, reader: result } });
      else setComparison(result);
    } catch {
      if (!lifetime.active() || currentReadScope.current !== readScope) return;
      if (saved) setSavedState({ transportKey, result: { ...saved, reader: { state: 'unavailable' } } });
      else setComparison({ state: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      if (readIntent.current?.scope === readScope) readIntent.current.completed = true;
      running.current = false;
      setBusy(false);
    }
  }

  function values(snapshot: TermsSnapshot, languages: string[]) {
    const labels = {
      labels: m.changes_name({}, options),
      descriptions: m.changes_description({}, options),
      aliases: m.changes_aliases({}, options),
    };
    return (
      <dl className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]">
        {languages.map((tag) => (
          <div key={tag} className="flex min-w-0 flex-col gap-1">
            <dt className="font-medium">
              {tagName(tag) && <>{tagName(tag)} </>}
              <bdi className="text-sm text-muted-foreground">{tagLabel(tag)}</bdi>
            </dt>
            {termFields.map((field) => (
              <dd key={field} className="text-sm">
                <span className="text-muted-foreground">{labels[field]}: </span>
                <span
                  lang={Object.hasOwn(snapshot.subject[field], tag) ? tag : locale}
                  dir="auto"
                  className="whitespace-pre-wrap"
                >
                  {Object.hasOwn(snapshot.subject[field], tag)
                    ? termValue(snapshot, field, tag)
                    : m.gaplabels_term_unseen({}, options)}
                </span>
              </dd>
            ))}
          </div>
        ))}
      </dl>
    );
  }

  const languages = [
    ...new Set([
      locale,
      ...(language ? [language] : []),
      ...addedLanguages,
      ...Object.keys(drafts),
      ...termFields.flatMap((field) => Object.keys(base?.subject[field] ?? {})),
    ]),
  ];
  const row = base ? (drafts[language] ?? languageDraft(base.subject, language)) : undefined;
  const choosingLanguage = !!fileEntry && !language;
  const fields: readonly TermField[] = choosingLanguage
    ? []
    : fileEntry
      ? ['descriptions', 'labels', 'aliases']
      : termFields;
  const edits = Object.entries(drafts).flatMap(([tag, draft]) =>
    termFields.flatMap((field) => (draft[field].mode === 'keep' ? [] : [{ tag, field, edit: draft[field] }])),
  );
  const original = base ? languageDraft(base.subject, language) : undefined;
  const canDiscard =
    row &&
    original &&
    termFields.some((field) => row[field].mode !== 'keep' || row[field].value !== original[field].value);
  const dirty = !!draftReview?.changeCount;
  const storedLanguage = !!base && termFields.some((field) => Object.hasOwn(base.subject[field], language));
  const canRemoveLanguage = !storedLanguage && addedLanguages.includes(language);
  const actions = [
    { value: 'keep', label: m.catalogue_terms_keep({}, options) },
    { value: 'set', label: m.catalogue_terms_replace({}, options) },
    { value: 'remove', label: m.catalogue_terms_remove({}, options) },
  ] as const;
  const guestReturnTo =
    base &&
    !saved &&
    !base.profileHref &&
    (session === 'signed-out' || (session === 'signed-in' && authority.viewer === 'signed-out'))
      ? `${base.href}/terms${signInSearch ? `?${signInSearch}` : ''}${fileEntry || language !== locale ? termsLanguageFragment(language) : ''}`
      : undefined;
  const identity = base && !saved ? pickText(base.subject.labels, locale) : undefined;
  const typeLabel = base ? typeLabels?.[base.subject.type] : undefined;
  const errors = failure?.errors ?? [];
  function correctionTarget(pointer: string) {
    // Only exact known field/language pointers can name a control. Array indices must exist.
    const match = /^\/(labels|descriptions|aliases)\/([a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*)(?:\/(0|[1-9][0-9]*))?$/.exec(
      pointer,
    );
    if (!match) return;
    const [, fieldName, tag, index] = match;
    const field = termFields.find((candidate) => candidate === fieldName);
    if (!tag || !field) return;
    const aliasIndex = index === undefined ? undefined : Number(index);
    if (resolving && !resolved?.changes.some((row) => row.overlap && row.language === tag && row.field === field))
      return;
    const key = resolutionKey(tag, field);
    const replacement = resolving && choices[key] === 'replacement';
    const edit = replacement ? replacements[key] : drafts[tag]?.[field];
    if (
      !edit ||
      (aliasIndex !== undefined &&
        (field !== 'aliases' || edit.mode !== 'set' || aliasIndex >= edit.value.split('\n').length))
    )
      return;
    const control = resolving
      ? replacement
        ? `resolve-${key}`
        : `resolve-${key}-choice`
      : edit.mode === 'set'
        ? field
        : `${field}-mode`;
    return { tag, field, aliasIndex, edit, control };
  }
  const fieldErrors = errors.filter(
    (error) => (error.pointer === '/labels' && error.code === 'required') || correctionTarget(error.pointer),
  );
  const guidance = (field: TermField) =>
    row ? termsFieldGuidance(fieldErrors, field, language, row[field], locale) : [];
  const corrections = new Map<string, NonNullable<ReturnType<typeof correctionTarget>> & { messages: string[] }>();
  if (failure?.reason === 'invalid') {
    for (const error of errors) {
      const target = correctionTarget(error.pointer);
      if (!target) continue;
      const { tag, field, edit } = target;
      const messages = termsFieldGuidance([error], field, tag, edit, locale);
      const pointer = error.pointer;
      const previous = corrections.get(pointer);
      if (previous) previous.messages = [...new Set([...previous.messages, ...messages])];
      else if (corrections.size < 12)
        corrections.set(pointer, {
          ...target,
          messages,
        });
    }
  }

  return (
    <article className="mx-auto flex min-w-0 w-full max-w-4xl flex-col gap-6 p-4 text-foreground sm:p-6 [overflow-wrap:anywhere]">
      <SubjectTermsNavigationGuard
        active={lifetime.active() && session === 'signed-in'}
        dirty={dirty}
        pending={!!base && !saved && (submitting || uncertain)}
        locale={locale}
      />
      <AlertDialog
        open={!!activeDecision}
        onOpenChange={(open) => {
          if (!open) closeLocalDecision();
        }}
      >
        <AlertDialogContent initialFocus={cancelDecision} finalFocus={restoreDecisionFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.candidate_confirm_title(
                {
                  action: activeDecision?.remove
                    ? m.catalogue_create_remove_language({}, options)
                    : m.catalogue_terms_discard_language(
                        { language: tagLabel(activeDecision?.language ?? language) },
                        options,
                      ),
                },
                options,
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>{m.catalogue_terms_discard_help({}, options)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="ui-control" ref={cancelDecision}>
              {m.candidate_cancel({}, options)}
            </AlertDialogCancel>
            <AlertDialogAction
              className="ui-control"
              variant="destructive"
              onClick={() => activeDecision && confirmLocalAction(activeDecision)}
            >
              {activeDecision?.remove
                ? m.catalogue_create_remove_language({}, options)
                : m.catalogue_terms_discard_language(
                    { language: tagLabel(activeDecision?.language ?? language) },
                    options,
                  )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <SubjectEditHeading
        headingId={domId('title')}
        title={m.catalogue_terms_title({}, options)}
        identity={
          base && identity
            ? {
                id: base.subject.id,
                typeId: base.subject.type,
                summary: base.summary,
                href: base.href,
                label: identity.text || m.subject_value_unlabelled({}, options),
                lang: identity.lang ?? undefined,
                type: typeLabel,
              }
            : undefined
        }
      >
        {base && fileEntry && (!saved || saved.reader.state === 'ready') && (
          <div data-slot="file-description-entry" className="flex flex-wrap items-center gap-x-3 text-sm">
            {fileEntry === 'same-name' && (
              <ResourceIdentifier
                value={base.subject.id}
                label={m.draft_preview_subject_id({}, options)}
                locale={locale}
              />
            )}
            <p>{m.software_file_description_scope({}, options)}</p>
          </div>
        )}
        {base && !saved && !fileEntry && (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {m.catalogue_terms_intro({}, options)}
          </p>
        )}
      </SubjectEditHeading>
      {(query.isPending || initialRetry === 'pending') && (
        <p role="status" tabIndex={-1}>
          {m.candidate_loading({}, options)}
        </p>
      )}
      {!base && !query.isPending && (
        <section ref={retryBoundary} role="alert" tabIndex={-1} className="flex min-w-0 flex-col gap-3">
          <p>
            {query.data?.state === 'concealed'
              ? m.catalogue_create_concealed({}, options)
              : query.data?.state === 'denied'
                ? m.catalogue_result_read_denied({}, options)
                : m.catalogue_result_read_unavailable({}, options)}
          </p>
          <Button
            className={actionClassName}
            variant="outline"
            aria-disabled={query.isFetching || retryAction.current !== null}
            onClick={retryInitial}
          >
            {m.catalogue_retry_loading_result({}, options)}
          </Button>
        </section>
      )}
      {base && row && (
        <>
          {session !== 'signed-in' && !base.profileHref && !guestReturnTo && (
            <p role="status">
              {session === 'unavailable'
                ? m.catalogue_create_unavailable({}, options)
                : m.catalogue_create_loading({}, options)}
            </p>
          )}
          {!saved && base.profileHref && !correctionAllowed && (
            <p role="status">
              {m.catalogue_terms_read_only({}, options)}{' '}
              <a className={linkClassName} href={base.profileHref}>
                {m.catalogue_terms_profile({}, options)}
              </a>
            </p>
          )}
          {!saved &&
            !base.profileHref &&
            session === 'signed-in' &&
            (authority.viewer === 'unavailable' || authority.actions.state === 'unavailable') && (
              <section role="status" className="flex min-w-0 flex-wrap items-center gap-2">
                <p>{m.catalogue_terms_action_unavailable({}, options)}</p>
                <Button
                  className={actionClassName}
                  type="button"
                  variant="outline"
                  disabled={authorityChecking || authorityQuery.isFetching || busy}
                  onClick={() => void retryAuthority()}
                >
                  {authorityChecking || authorityQuery.isFetching
                    ? m.catalogue_create_loading({}, options)
                    : m.catalogue_terms_retry_access({}, options)}
                </Button>
              </section>
            )}
          {!saved &&
            !base.profileHref &&
            session === 'signed-in' &&
            authority.viewer === 'signed-in' &&
            authority.actions.state === 'ready' &&
            !correctionAllowed && (
              <p role="status">
                {m.catalogue_terms_read_only({}, options)}
                {base.profileHref && (
                  <>
                    {' '}
                    <a className={linkClassName} href={base.profileHref}>
                      {m.catalogue_terms_profile({}, options)}
                    </a>
                  </>
                )}
              </p>
            )}
          {saved ? (
            <ContentItemFrame
              as="div"
              id={domId('read-result')}
              role="status"
              tabIndex={-1}
              aria-labelledby={domId('saved')}
              className={`${frameClassName} rounded-sm focus:outline-2 focus:outline-offset-4 focus:outline-ring`}
            >
              <ContentItemHeading id={domId('saved')} className="font-semibold">
                {m.catalogue_terms_saved({}, options)}
              </ContentItemHeading>
              {saved.reader.state === 'ready' ? (
                <>
                  {values(saved.reader.snapshot, termLanguages(saved.reader.snapshot))}
                  {fileEntry && <p>{m.software_file_description_return({}, options)}</p>}
                  <a className={buttonVariants({ className: actionClassName })} href={saved.reader.snapshot.href}>
                    {m.catalogue_create_open({}, options)}
                  </a>
                </>
              ) : (
                <>
                  <p>
                    {saved.reader.state === 'concealed'
                      ? m.catalogue_create_concealed({}, options)
                      : saved.reader.state === 'denied'
                        ? m.catalogue_result_read_denied({}, options)
                        : m.catalogue_terms_reader_unavailable({}, options)}
                  </p>
                  <Button className={actionClassName} disabled={busy} onClick={(event) => void reread(event)}>
                    {m.catalogue_retry_loading_result({}, options)}
                  </Button>
                </>
              )}
            </ContentItemFrame>
          ) : (
            <form
              className="flex min-w-0 flex-col gap-6"
              aria-labelledby={domId('title')}
              noValidate
              aria-busy={busy || !!activeDecision}
              onSubmit={(event) => void submit(event, comparison?.state === 'ready' ? comparison.snapshot : undefined)}
            >
              <FormFields className="border-b border-border pb-5 sm:grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:gap-8">
                <Field data-disabled={busy || undefined}>
                  <FieldLabel htmlFor={domId('language')}>{m.catalogue_create_language({}, options)}</FieldLabel>
                  <Select
                    value={language === '' ? null : language}
                    disabled={busy || !!activeDecision}
                    onValueChange={(nextSelectValue) => navigateLanguage(nextSelectValue ?? '')}
                  >
                    <SelectTrigger
                      className={selectClassName}
                      id={domId('language')}
                      aria-describedby={existingUnspecified ? domId('file-language-help') : undefined}
                    >
                      <SelectValue
                        placeholder={fileEntry ? m.software_file_description_choose({}, options) : undefined}
                      >
                        {fileEntry && language ? tagLabel(language) : undefined}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {languages.map((tag) => (
                          <SelectItem key={tag} data-value={tag} value={tag}>
                            {tagName(tag) ? `${tagName(tag)} · ${tag}` : tagLabel(tag)}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {existingUnspecified && (
                    <FieldDescription id={domId('file-language-help')}>
                      {m.software_file_description_und({ language: tagLabel('und') }, options)}
                    </FieldDescription>
                  )}
                </Field>
                {guestReturnTo ? (
                  <div className="self-end">
                    <CorrectionEntry
                      returnTo={guestReturnTo}
                      label={m.catalogue_terms_title({}, options)}
                      className={actionClassName}
                    />
                  </div>
                ) : (
                  <div className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <Field
                      className="min-w-0 flex-1"
                      data-invalid={languageError || undefined}
                      data-disabled={locked || undefined}
                    >
                      <FieldLabel htmlFor={domId('new-language')}>
                        {m.catalogue_terms_new_language({}, options)}
                      </FieldLabel>
                      <CatalogueLanguageInput
                        locale={locale}
                        optional
                        id={domId('new-language')}
                        value={newLanguage}
                        disabled={locked}
                        aria-invalid={languageError}
                        aria-describedby={languageError ? domId('new-language-error') : domId('language-help')}
                        onChange={(tag) => {
                          if (!canEditWorkspace()) return;
                          setNewLanguage(tag);
                          setLanguageError(false);
                        }}
                      />
                    </Field>
                    <Button
                      className={actionClassName}
                      type="button"
                      variant="outline"
                      disabled={locked}
                      onClick={(event) => reachLanguage(event, newLanguage, 'add')}
                    >
                      {m.catalogue_create_add_language({}, options)}
                    </Button>
                    {languageError && (
                      <FieldError className="col-span-full" id={domId('new-language-error')}>
                        {m.catalogue_terms_validation_language({}, options)}
                      </FieldError>
                    )}
                    <FieldDescription className="col-span-full" id={domId('language-help')}>
                      {m.catalogue_create_language_help({}, options)}
                    </FieldDescription>
                  </div>
                )}
              </FormFields>
              {!choosingLanguage && !storedLanguage && <p role="status">{m.catalogue_terms_empty({}, options)}</p>}
              <div className={choosingLanguage ? 'hidden' : 'flex flex-wrap items-center justify-between gap-2'}>
                <ContentItemHeading
                  id={domId('draft')}
                  tabIndex={-1}
                  className="scroll-mt-24 text-xl font-semibold focus:outline-2 focus:outline-offset-2 focus:outline-ring"
                >
                  {guestReturnTo ? m.candidate_current({}, options) : m.creator_editions_draft({}, options)} ·{' '}
                  {tagName(language) ?? tagLabel(language)}
                  {tagName(language) && (
                    <span className="ms-2 text-sm font-normal text-muted-foreground">{language}</span>
                  )}
                </ContentItemHeading>
                {edits.length > 0 && (
                  <Button
                    className={actionClassName}
                    variant="outline"
                    type="button"
                    aria-controls={domId('unsaved')}
                    onClick={(event) => event.currentTarget.ownerDocument.getElementById(domId('unsaved'))?.focus()}
                  >
                    {m.rwaliasentry_review({}, options)}
                  </Button>
                )}
              </div>
              <FieldGroup>
                {fields.map((field) => {
                  const messages = guidance(field);
                  const invalid = messages.length > 0;
                  const errorId = invalid ? domId(`${field}-error`) : undefined;
                  return (
                    <FieldSet key={field} disabled={locked} className="min-w-0 gap-0">
                      <FieldLegend className="font-semibold">{fieldLabel(field)}</FieldLegend>
                      <FormFields className="pt-2 sm:gap-8">
                        <dl className="min-w-0 text-sm">
                          <dt className="text-muted-foreground">{m.catalogue_terms_original({}, options)}</dt>
                          <dd className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                            <span dir="auto" lang={Object.hasOwn(base.subject[field], language) ? language : locale}>
                              {Object.hasOwn(base.subject[field], language)
                                ? termValue(base, field, language)
                                : m.gaplabels_term_unseen({}, options)}
                            </span>
                          </dd>
                        </dl>
                        {!guestReturnTo && (
                          <FieldGroup>
                            <Field data-invalid={invalid || undefined} data-disabled={locked || undefined}>
                              <FieldLabel htmlFor={domId(`${field}-mode`)}>
                                {m.catalogue_terms_action({}, options)}
                              </FieldLabel>
                              <Select
                                disabled={locked}
                                items={actions}
                                value={row[field].mode}
                                onValueChange={(mode) => {
                                  if (mode === 'keep' || mode === 'set' || mode === 'remove') update(field, { mode });
                                }}
                              >
                                <SelectTrigger
                                  className={`${selectClassName} scroll-mt-32`}
                                  id={domId(`${field}-mode`)}
                                  aria-invalid={invalid}
                                  aria-describedby={errorId}
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {actions.map(({ value, label }) => (
                                      <SelectItem key={value} data-value={value} value={value}>
                                        {label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </Field>
                            {row[field].mode === 'set' && (
                              <Field data-invalid={invalid || undefined} data-disabled={locked || undefined}>
                                <FieldLabel htmlFor={domId(field)} className="sr-only">
                                  {fieldLabel(field)}
                                </FieldLabel>
                                <TermReplacement
                                  id={domId(field)}
                                  field={field}
                                  language={language}
                                  locale={locale}
                                  value={row[field].value}
                                  invalid={invalid}
                                  errorId={errorId}
                                  onChange={(value) => update(field, { value })}
                                />
                              </Field>
                            )}
                            {invalid && <FieldError id={errorId} errors={messages.map((message) => ({ message }))} />}
                          </FieldGroup>
                        )}
                      </FormFields>
                    </FieldSet>
                  );
                })}
              </FieldGroup>
              {!choosingLanguage && !guestReturnTo && (
                <>
                  <div className="flex min-w-0 flex-col gap-2 border-t border-border pt-3">
                    <div className="flex flex-wrap gap-3">
                      <Button
                        className={actionClassName}
                        type="button"
                        variant="ghost"
                        disabled={locked || !canDiscard}
                        aria-describedby={domId('discard-help')}
                        onClick={(event) => requestLocalAction(false, event.currentTarget)}
                      >
                        {m.catalogue_terms_discard_language({ language: tagLabel(language) }, options)}
                      </Button>
                      {canRemoveLanguage && (
                        <Button
                          className={actionClassName}
                          type="button"
                          variant="ghost"
                          disabled={locked}
                          aria-describedby={domId('discard-help')}
                          onClick={(event) => requestLocalAction(true, event.currentTarget)}
                        >
                          {m.catalogue_create_remove_language({}, options)}
                        </Button>
                      )}
                    </div>
                    <p id={domId('discard-help')} className="text-sm text-muted-foreground">
                      {m.catalogue_terms_discard_help({}, options)}
                    </p>
                  </div>
                  <TermsDraftReview
                    tagLabel={tagLabel}
                    id={domId('unsaved')}
                    edits={edits}
                    language={language}
                    locale={locale}
                    busy={busy}
                    locked={locked}
                    fieldLabel={fieldLabel}
                    onReach={reachLanguage}
                  />
                </>
              )}
              {failure && (
                <ContentItemFrame as="div" role="alert" className={frameClassName}>
                  <p>{failureText(failure.reason)}</p>
                  {corrections.size > 0 && (
                    <ul className="flex flex-col gap-2">
                      {[...corrections].map(([key, target]) => (
                        <li key={key}>
                          <Button
                            className={actionClassName}
                            type="button"
                            variant="outline"
                            disabled={busy || (locked && !resolving)}
                            onClick={() => {
                              const current = currentCorrection.current;
                              if (
                                !isCurrentLanguageWorkspace() ||
                                (current.locked && !resolving) ||
                                current.failure !== failure ||
                                current.drafts !== drafts
                              )
                                return;
                              if (!resolving) chooseLanguage(target.tag);
                              setCorrection({
                                failure,
                                drafts,
                                tag: target.tag,
                                control: target.control,
                                aliasIndex: target.aliasIndex,
                              });
                            }}
                          >
                            {tagLabel(target.tag)}:{' '}
                            {target.aliasIndex === undefined
                              ? fieldLabel(target.field)
                              : m.rwaliasentry_line({ line: String(target.aliasIndex + 1) }, options)}
                            {' — '}
                            {target.messages.join(' ')}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {failure.detail && <p className="text-sm text-muted-foreground">{failure.detail}</p>}
                  {failure.reason === 'denied' && base.profileHref && (
                    <a href={base.profileHref} className={linkClassName}>
                      {m.catalogue_terms_profile({}, options)}
                    </a>
                  )}
                  {stale && (
                    <Button
                      className={actionClassName}
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={(event) => void reread(event)}
                    >
                      {m.catalogue_terms_compare({}, options)}
                    </Button>
                  )}
                </ContentItemFrame>
              )}
              {comparison && (
                <ContentItemFrame
                  as="div"
                  id={domId('read-result')}
                  tabIndex={-1}
                  aria-labelledby={domId('comparison')}
                  className={`${frameClassName} rounded-sm focus:outline-2 focus:outline-offset-4 focus:outline-ring`}
                  aria-live="polite"
                >
                  <ContentItemHeading id={domId('comparison')} className="font-semibold">
                    {m.catalogue_terms_latest({}, options)}
                  </ContentItemHeading>
                  {comparison.state === 'ready' ? (
                    <>
                      {resolving && (
                        <Button
                          className={`${actionClassName} self-start`}
                          type="button"
                          variant="outline"
                          disabled={busy}
                          aria-controls={domId('resolve')}
                          onClick={(event) =>
                            event.currentTarget.ownerDocument.getElementById(domId('resolve'))?.focus()
                          }
                        >
                          {m.rwtermsresolve_decisions({}, options)}
                        </Button>
                      )}
                      {values(comparison.snapshot, [
                        ...new Set([
                          ...languages,
                          ...termFields.flatMap((field) => Object.keys(comparison.snapshot.subject[field])),
                        ]),
                      ])}
                      <p>{m.catalogue_terms_confirm_help({}, options)}</p>
                    </>
                  ) : (
                    <p>
                      {comparison.state === 'concealed'
                        ? m.catalogue_create_concealed({}, options)
                        : comparison.state === 'denied'
                          ? m.catalogue_result_read_denied({}, options)
                          : m.catalogue_result_read_unavailable({}, options)}
                    </p>
                  )}
                </ContentItemFrame>
              )}
              {resolving && resolved && comparison?.state === 'ready' && (
                <TermsConflictResolution
                  tagLabel={tagLabel}
                  changes={resolved.changes}
                  choices={choices}
                  replacements={replacements}
                  unresolved={resolved.unresolved}
                  omittedLanguages={resolved.omittedLanguages}
                  removals={resolved.removals}
                  patch={resolved.patch}
                  revision={comparison.snapshot.subject.revision}
                  etag={comparison.snapshot.etag}
                  reviewed={reviewCurrent}
                  locale={locale}
                  fieldLabel={fieldLabel}
                  controlId={domId}
                  disabled={busy}
                  onChoose={(language, field, kind) => {
                    const key = resolutionKey(language, field);
                    setChoices((previous) => {
                      if (!kind) {
                        const next = { ...previous };
                        delete next[key];
                        return next;
                      }
                      return { ...previous, [key]: kind };
                    });
                    setReviewed(null);
                  }}
                  onReplacement={(language, field, value) => {
                    setReplacements((previous) => ({
                      ...previous,
                      [resolutionKey(language, field)]: { mode: 'set', value },
                    }));
                    setReviewed(null);
                  }}
                  onReview={() => {
                    if (!resolved || resolved.unresolved.length) return;
                    setReviewed(resolved.fingerprint);
                  }}
                />
              )}
              {!choosingLanguage &&
                !guestReturnTo &&
                changeCount > 0 &&
                (tooManyChanges ? (
                  <FieldError>{m.catalogue_terms_validation_changes(changeTotals, options)}</FieldError>
                ) : (
                  <p className="text-muted-foreground text-sm" aria-live="polite">
                    {m.catalogue_terms_change_count(changeTotals, options)}
                  </p>
                ))}
              {!choosingLanguage && !guestReturnTo && (
                <FormActions>
                  <Button
                    className={actionClassName}
                    type="submit"
                    disabled={
                      busy ||
                      !!activeDecision ||
                      (tooManyChanges && !uncertain) ||
                      session !== 'signed-in' ||
                      !correctionAllowed ||
                      (stale &&
                        (comparison?.state !== 'ready' || !reviewCurrent || !hasTermsPatch(resolved?.patch ?? {})))
                    }
                  >
                    {busy
                      ? m.correction_saving({}, options)
                      : uncertain
                        ? m.catalogue_create_retry({}, options)
                        : comparison?.state === 'ready'
                          ? m.catalogue_terms_confirm({}, options)
                          : m.catalogue_terms_save({}, options)}
                  </Button>
                </FormActions>
              )}
            </form>
          )}
        </>
      )}
    </article>
  );
}

function termValue(snapshot: TermsSnapshot, field: TermField, language: string): string {
  const value = snapshot.subject[field][language];
  return Array.isArray(value) ? value.join('\n') : (value ?? '');
}

function termLanguages(snapshot: TermsSnapshot): string[] {
  return [...new Set(termFields.flatMap((field) => Object.keys(snapshot.subject[field])))];
}

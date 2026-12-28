import { identityPeers } from '@rezics/ui/short-identifier';
import { CopyPlatform, copyPlatformPeers } from './copy-platform';
import { ResourceIdentifier } from '../resource-identifier';
import { ResultEmptyState } from '../search/result-empty-state';
import type { CoverRatio } from '@rezics/ui/cover';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { PersonalToolReturn } from './personal-tool-return';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { MetaLine } from '@rezics/ui/meta-line';
import { ContentItem } from '@rezics/ui/content-item';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import {
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useId,
  useState,
  useRef,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { m } from '../paraglide/messages.js';
import { isPlatformClosedError } from '../session/reading-policy';
import { getLocale } from '../paraglide/runtime.js';
import { Exposure, type GatedOperation } from '../kernel/exposure';
import { rowRatio, SubjectCover } from './subject-row';
import { displayLibraryTitle } from './title';
import { PageHeading } from '../shell/page-heading';
import { csrfHeaders } from '../session/browser-state';
import { createCopy, deleteCopy, updateCopy, readCopySubject, readCopyDetail } from './copies-actions';
import { copyStatusChange, type CopiesPageData, type CopyItem } from './copies-read';
import type { LibrarySubject } from './subject-summary';
import { CopyLabel, pastedCopyLabel } from './copy-reading-context/copy-label';
import { CopyReadingContextView } from './copy-reading-context/view';
import { copyInventoryReturnHref } from './copy-reading-context/navigation';
import { subjectHref } from '../subject/subject-href';
import { withSubjectVisitReturn } from '../features/pages/subject-visit-navigation';
import { Alert } from '@rezics/ui/shadcn/alert';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { ContentActionTrigger } from '@rezics/ui/content-actions';
import { cn } from '@rezics/ui/utils';
import { ListChecksIcon, ScanBarcodeIcon, PlusIcon, SlidersHorizontalIcon } from 'lucide-react';

import type { CopyProfile, CopySubjectResult } from './copies-profiles';
import { adoptCopyConflictDraft, CopyConflictReview, type ConflictReview } from './copy-conflict-review';
import type { CopiesWindowsControls } from './copies-windows/use-copies-windows';
import { CopyEditionPicker, CopyPlatformPicker } from './copy-edition-picker';
import { CopyDraftNavigation, type CopyDraftNavigationHandle } from './copy-draft-navigation';
import { CopiesFallback } from './copies-fallback';
import { UndoNotice } from './copies-undo';
import type { CopyRemoved } from './copies-read';
import { undoCopy } from './copies-actions';
import {
  copyDraftOf,
  CopyChoiceField,
  CopyOptionalFields,
  CopyValidationSummary,
  invalidCopyFields,
  type CopyDraft as Draft,
} from './copy-fields';
import {
  copyConditionChanges,
  copyConditionDisplayText,
  copyConditionWritten,
  kindAdmitsCondition,
} from './copy-condition';
import { copyPurchaseLabel } from './copy-purchase';
import { openInventoryCopy } from './copy-inventory-return';
import { restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { useInventoryLoans, InventoryLoan } from './copy-inventory-loans';
import type { CopyLoanSummary } from './loans-actions';
import { CopyLoanPanel } from './copy-loan-panel';
import { CopyTextReader, dateText } from './copy-inventory-review/text-reader';
import { CopyInventoryReview } from './copy-inventory-review/view';
import { useCopyInventoryReview } from './copy-inventory-review/selection';
import { CopyInventorySelect } from './copy-inventory-review/select';
import { CopyInventoryHistory, hasUnresolvedHistory } from './copy-inventory-review/history';
import { CopyInventoryFilters } from './copy-inventory-filters';
import { copiesLocationSearch, copiesSubjectId, matchesInventory } from './copies-query';
export { CopiesFallback } from './copies-fallback';
const ShelfWalk = lazy(() => import('./shelf-walk/page'));
const ShelfScan = lazy(() => import('./shelf-scan/page'));
const controlWrap = 'ui-control';
const locale = () => getLocale();
const blank = (value: string): string | null => (value === '' ? null : value);

function connectedReturn(element: HTMLElement | null): HTMLElement | false {
  if (!element?.isConnected || element.closest('[hidden]')) return false;
  for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  }
  return element;
}

/** Optional for pure stories; the actual route always supplies the originating private lifetime. */
export type CopiesOrigin = {
  viewer?: string | undefined;
  isCurrent: (operation?: GatedOperation) => boolean;
  headers: (operation?: GatedOperation) => HeadersInit | null;
  readDetail: (id: string) => ReturnType<typeof readCopyDetail>;
  readSubject: (id: string) => ReturnType<typeof readCopySubject>;
};

export function CopyForm({
  copy: initialCopy,
  profile,
  inline = false,
  showLoans = true,
  openLoan,
  initialKind,
  editionContext,
  detailState = 'ready',
  inventoryDenied = false,
  inspectionRetired = false,
  onRetryDetail,
  subjectId,
  selectedSubject,
  addKey,
  onClose,
  onCreated,
  onSaved,
  onReviewed,
  onRemoved,
  onKey,
  originating,
  finalFocus = () => false,
}: {
  finalFocus?: (() => HTMLElement | false) | undefined;
  originating?: CopiesOrigin | undefined;
  copy?: CopyItem;
  profile?: CopyProfile | undefined;
  inline?: boolean;
  showLoans?: boolean;
  openLoan?: boolean | undefined;
  initialKind?: string;
  editionContext?: ReactNode;
  detailState?: 'loading' | 'ready' | 'unavailable' | 'forbidden' | 'closed';
  inventoryDenied?: boolean;
  inspectionRetired?: boolean;
  onRetryDetail?: (() => void) | undefined;
  subjectId: string | null;
  selectedSubject?: LibrarySubject | null;
  addKey: string;
  onClose: () => void;
  onCreated: (copy: CopyItem, matchesRequestedSubject: boolean) => void;
  onSaved: (copy: CopyItem) => void;
  onReviewed?: ((copy: CopyItem) => void) | undefined;
  onRemoved: (id: string, result: CopyRemoved, deadline: number) => void;
  onKey: (key: string) => void;
}) {
  const [copy, setCopy] = useState(initialCopy);
  // Inventory can finish while editing. An exact review takes precedence once it arrives.
  const [reviewedLoan, setLoanPresent] = useState<boolean>();
  const loanPresent = reviewedLoan ?? openLoan;
  const [loanLocked, setLoanLocked] = useState(false);
  // Keep the scope clear after returning to the draft, even if a refresh has replaced the loan receipt.
  const [visitedLoan, setVisitedLoan] = useState(false);
  const [shellOpen, setShellOpen] = useState(true);
  const [conflicted, setConflicted] = useState(false);
  const [review, setReview] = useState<ConflictReview>({ state: 'idle' });
  const reviewing = useRef(false);
  const lookup = useRef(0);
  const [edition, setEdition] = useState<EntityPickerSubject | null>(null);
  const [editionProfile, setEditionProfile] = useState<CopySubjectResult | { state: 'idle' | 'loading' }>({
    state: 'idle',
  });
  const fixedSubject = selectedSubject && selectedSubject.id === subjectId ? selectedSubject : null;
  const formSubject = copy ? copy.subject : fixedSubject;
  const formTitle = formSubject && displayLibraryTitle(formSubject.label, locale());
  const binding = useRef<Extract<CopySubjectResult, { state: 'ready' }> | null>(null);
  const choices = subjectId
    ? profile
    : editionProfile.state === 'ready' && editionProfile.subject.id === edition?.id
      ? editionProfile.profile
      : undefined;
  const [kind, setKind] = useState(copy?.kind ?? initialKind ?? profile?.kinds[0]?.id ?? '');
  const selected = choices?.kinds.find((choice) => choice.id === kind);
  const readable = detailState !== 'forbidden' && detailState !== 'closed' && !inventoryDenied && !inspectionRetired;
  const editable = readable && (copy ? detailState === 'ready' : Boolean(selected?.statuses.length));
  const statusChoices = copy?.statusEditing?.state === 'supported' ? (copy.statusEditing.statuses ?? []) : [];
  const statusEditable = Boolean(copy && editable && statusChoices.some((status) => status.id !== copy.status));
  const [draft, setDraft] = useState(() => ({
    ...copyDraftOf(copy),
    status: copy?.status ?? selected?.statuses[0]?.id ?? '',
  }));
  const [platform, setPlatform] = useState({ id: copy?.platformId, title: copy?.platformLabel });
  const platformLabel = draft.platformId === platform.id ? platform.title : copy?.platformLabel;
  const disposing = !!loanPresent && !!copy && !!draft.disposedOn && draft.disposedOn !== copy.disposedOn;
  const originalDraft = useRef({ draft, kind, editionId: edition?.id ?? null });
  const blockedGrades =
    review.state === 'ready' &&
    review.copy.conditionEditing?.state !== 'supported' &&
    (draft.mediaCondition !== originalDraft.current.draft.mediaCondition ||
      draft.packagingCondition !== originalDraft.current.draft.packagingCondition);
  const meaningfulChanges =
    (Object.keys(originalDraft.current.draft) as (keyof Draft)[]).some(
      (key) => draft[key] !== originalDraft.current.draft[key],
    ) ||
    (!copy && (kind !== originalDraft.current.kind || (edition?.id ?? null) !== originalDraft.current.editionId));
  const [more, setMore] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const fieldsId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const validationTarget = useRef<string | null>(null);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const invalidFields = showFieldErrors ? invalidCopyFields(draft) : [];
  useLayoutEffect(() => {
    if (!validationAttempt) return;
    const requested = validationTarget.current ? document.getElementById(validationTarget.current) : null;
    const control =
      requested && formRef.current?.contains(requested)
        ? requested
        : formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    control?.focus();
  }, [validationAttempt]);
  const confirmationId = useId();
  const deleteControl = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const departure = useRef<CopyDraftNavigationHandle>(null);
  const wasConfirming = useRef(false);
  useLayoutEffect(() => {
    if (confirming) cancelDelete.current?.focus();
    else if (wasConfirming.current && deleteControl.current?.isConnected) deleteControl.current.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  const deleteStarted = useRef<number | null>(null);
  const active = useRef(true);
  const busy = useRef(false);
  const flight = useRef<{ current: () => boolean } | null>(null);
  // Uncertain retries reuse the exact captured payload, CAS and key even if fields or the page refresh.
  const intent = useRef<
    | ({
        data: Record<string, unknown>;
        headers: HeadersInit;
      } & (
        | { operation: 'create' | 'update'; send: typeof createCopy }
        | { operation: 'delete'; send: typeof deleteCopy }
      ))
    | null
  >(null);
  const current = (operation: GatedOperation = copy ? 'copy.get' : 'copy.create') =>
    active.current && (!originating || originating.isCurrent(operation));
  const headers = (operation: GatedOperation) => (originating ? originating.headers(operation) : csrfHeaders());
  if (flight.current && !flight.current.current()) {
    flight.current = null;
    busy.current = false;
    setPending(false);
  }
  const title = copy ? m.library_copy_edit() : m.library_copy_add();
  const cancelLabel = visitedLoan ? m.library_copy_loan_cancel_edit() : m.library_copy_cancel();
  const loanScope = visitedLoan ? m.library_copy_loan_scope() : undefined;
  const loanScopeId = `${fieldsId}-loan-scope`;
  const change = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    current() && setDraft((draft) => ({ ...draft, [key]: value }));

  function chooseKind(choice: CopyProfile['kinds'][number] | undefined) {
    setKind(choice?.id ?? '');
    setDraft((previous) => ({
      ...previous,
      status: choice?.statuses[0]?.id ?? '',
      mediaCondition: '',
      packagingCondition: '',
    }));
  }

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      lookup.current += 1;
    };
  }, []);
  function close() {
    if (!current()) return;
    active.current = false;
    lookup.current += 1;
    if (inline) onClose();
    else setShellOpen(false);
  }
  function requestClose() {
    if (!current()) return;
    if (confirming && !busy.current) {
      setConfirming(false);
      return;
    }
    if (departure.current) departure.current.requestClose();
    else close();
  }

  async function chooseEdition(subject: EntityPickerSubject | null) {
    if (!current('copy.create') || busy.current || intent.current) return;
    const request = ++lookup.current;
    binding.current = null;
    setEdition(subject);
    setEditionProfile({ state: subject ? 'loading' : 'idle' });
    chooseKind(undefined);
    setFailure(null);
    if (!subject) return;
    try {
      const result = await (originating ? originating.readSubject(subject.id) : readCopySubject({ data: subject.id }));
      if (!current('copy.create') || request !== lookup.current) return;
      // A point read for a different subject cannot certify this selected edition.
      if (result.state === 'ready' && result.subject.id !== subject.id) {
        setEditionProfile({ state: 'unavailable' });
        return;
      }
      setEditionProfile(result);
      if (result.state === 'ready') {
        binding.current = result;
        chooseKind(result.profile.kinds.find((kind) => kind.statuses.length));
      }
    } catch {
      if (current('copy.create') && request === lookup.current) setEditionProfile({ state: 'unavailable' });
    }
  }

  async function reviewCurrent() {
    if (!copy || !conflicted || !current('copy.get') || busy.current || reviewing.current || intent.current) return;
    const request = ++lookup.current;
    reviewing.current = true;
    setReview({ state: 'loading' });
    try {
      const result = await (originating ? originating.readDetail(copy.id) : readCopyDetail({ data: { id: copy.id } }));
      if (!current('copy.get') || request !== lookup.current) return;
      setReview(
        result.ok
          ? result.copy.id === copy.id
            ? { state: 'ready', copy: result.copy }
            : { state: 'unavailable' }
          : { state: result.reason },
      );
    } catch {
      if (current('copy.get') && request === lookup.current) setReview({ state: 'unavailable' });
    } finally {
      if (current('copy.get') && request === lookup.current) reviewing.current = false;
    }
  }

  function acceptCurrent() {
    if (
      !current('copy.get') ||
      !conflicted ||
      review.state !== 'ready' ||
      blockedGrades ||
      busy.current ||
      intent.current
    )
      return;
    const accepted = review.copy;
    const request = lookup.current;
    const accept = () => {
      if (!current('copy.get') || request !== lookup.current || busy.current || intent.current) return;
      const adopted = adoptCopyConflictDraft(originalDraft.current, { draft, kind }, accepted);
      const next = { ...adopted.copy, idempotencyKey: crypto.randomUUID() };
      setCopy(next);
      setDraft(adopted.draft);
      setKind(adopted.kind);
      originalDraft.current = { draft: copyDraftOf(accepted), kind: accepted.kind ?? '', editionId: null };
      deleteStarted.current = null;
      setConfirming(false);
      setConflicted(false);
      setFailure(null);
      setReview({ state: 'idle' });
      setShowFieldErrors(false);
      onReviewed?.(next);
    };
    accept();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const operation = copy ? 'copy.update' : 'copy.create';
    if (
      !current(operation) ||
      busy.current ||
      conflicted ||
      confirming ||
      loanLocked ||
      (disposing && !intent.current) ||
      (!editable && !intent.current) ||
      intent.current?.operation === 'delete'
    )
      return;
    if (!intent.current) {
      if (invalidCopyFields(draft).length) {
        validationTarget.current = null;
        setMore(true);
        setShowFieldErrors(true);
        setValidationAttempt((attempt) => attempt + 1);
        return;
      }
    }
    const editionBinding = binding.current;
    const credentialHeaders = headers(operation);
    if (!credentialHeaders) return;
    if (!intent.current) {
      if (!copy && !subjectId && (!edition || editionBinding?.subject.id !== edition.id)) return;
      if (!copy && !selected?.statuses.some((status) => status.id === draft.status)) return;
      const fields = {
        ...(draft.platformId === (copy?.platformId ?? '') ? {} : { platformId: blank(draft.platformId) }),
        ...(draft.externalItemId === (copy?.externalItemId ?? '') && draft.platformId === (copy?.platformId ?? '')
          ? {}
          : { externalItemId: blank(draft.externalItemId.trim()) }),
        ...(draft.platformAccount === (copy?.platformAccount ?? '') && draft.platformId === (copy?.platformId ?? '')
          ? {}
          : { platformAccount: blank(draft.platformAccount.trim()) }),
        location: blank(draft.location),
        source: blank(draft.source),
        ...(copy && draft.purchase === (copy.purchase ?? '') ? {} : { purchase: blank(draft.purchase) }),
        acquiredOn: blank(draft.acquiredOn),
        disposedOn: blank(draft.disposedOn),
        note: blank(draft.note),
        ...copyConditionChanges(
          draft,
          originalDraft.current.draft,
          copy ? copy.conditionEditing?.state === 'supported' : kindAdmitsCondition(selected?.condition),
        ),
      };
      const status = copy ? copyStatusChange(copy, draft.status) : undefined;
      if (copy && !status) {
        setFailure(m.library_copy_failure());
        return;
      }
      intent.current = copy
        ? {
            operation: 'update',
            headers: new Headers(credentialHeaders),
            send: updateCopy,
            data: { id: copy.id, revision: copy.revision, idempotencyKey: copy.idempotencyKey, ...status, ...fields },
          }
        : {
            operation: 'create',
            headers: new Headers(credentialHeaders),
            send: createCopy,
            data: {
              subjectId: subjectId ?? editionBinding!.subject.id,
              idempotencyKey: addKey,
              kind,
              status: draft.status,
              ...fields,
            },
          };
    }
    const captured = intent.current;
    if (!current(operation)) return;
    const lease = { current: () => current(operation) };
    flight.current = lease;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      const result = await captured.send({ data: captured.data, headers: captured.headers });
      if (!current(operation)) return;
      if (!result.ok) {
        if (result.reason !== 'unavailable') intent.current = null;
        if (copy && result.reason === 'conflict') setConflicted(true);
        setFailure(
          result.reason === 'conflict'
            ? m.library_copy_conflict()
            : result.reason === 'unsupported'
              ? m.library_copy_unsupported()
              : result.reason === 'closed'
                ? m.library_copy_lookup_closed()
                : result.reason === 'forbidden'
                  ? m.library_copy_lookup_forbidden()
                  : m.library_copy_failure(),
        );
        return;
      }
      const written = (field: 'mediaCondition' | 'packagingCondition') =>
        Object.hasOwn(captured.data, field)
          ? copyConditionWritten(copy?.[field], captured.data[field] as Parameters<typeof copyConditionWritten>[1])
          : copy?.[field];
      if (copy) {
        if (result.copy.id !== copy.id) {
          setFailure(m.library_copy_failure());
          return;
        }
        if (!current(operation)) return;
        onSaved({
          ...copy,
          status: result.copy.status,
          ...(result.copy.status === copy.status
            ? {}
            : {
                statusLabel: undefined,
                statusLabelLanguage: undefined,
                meaning: 'unavailable' as const,
                statusEditing: { state: 'unavailable' as const },
              }),
          revision: result.copy.revision,
          platformId: result.copy.platformId ?? null,
          platformLabel: result.copy.platformId === draft.platformId ? platformLabel : undefined,
          externalItemId: result.copy.externalItemId ?? null,
          platformAccount: result.copy.platformAccount ?? null,
          location: result.copy.location,
          source: result.copy.source,
          purchase: result.copy.purchase ?? null,
          acquiredOn: result.copy.acquiredOn,
          disposedOn: result.copy.disposedOn,
          note: result.copy.note,
          mediaCondition: written('mediaCondition'),
          packagingCondition: written('packagingCondition'),
          idempotencyKey: crypto.randomUUID(),
        });
      } else {
        if (!current(operation)) return;
        const matchesRequestedSubject = result.matchesRequestedSubject === true;
        const pickedSubject =
          editionBinding &&
          edition &&
          editionBinding.subject.id === captured.data.subjectId &&
          edition.id === captured.data.subjectId
            ? {
                ...editionBinding.subject,
                cover: edition.cover ?? editionBinding.subject.cover,
                typeLabel: edition.typeLabel,
              }
            : null;
        const submittedSubject = fixedSubject?.id === captured.data.subjectId ? fixedSubject : pickedSubject;
        onCreated(
          {
            ...result.copy,
            platformLabel: result.copy.platformId === draft.platformId ? platformLabel : undefined,
            kind: result.copy.kind ?? null,
            mediaCondition: written('mediaCondition'),
            packagingCondition: written('packagingCondition'),
            subject: matchesRequestedSubject ? submittedSubject : null,
            meaning: 'unavailable',
            statusEditing: { state: 'unavailable' },
            idempotencyKey: crypto.randomUUID(),
          },
          matchesRequestedSubject,
        );
        if (!current(operation)) return;
        onKey(crypto.randomUUID());
      }
      if (!current(operation)) return;
      intent.current = null;
      close();
    } catch {
      if (current(operation)) setFailure(m.library_copy_failure());
    } finally {
      if (current(operation) && flight.current === lease) {
        flight.current = null;
        busy.current = false;
        setPending(false);
      }
    }
  }

  async function remove() {
    if (
      !current('copy.delete') ||
      !copy ||
      loanLocked ||
      (loanPresent && !intent.current) ||
      (!editable && intent.current?.operation !== 'delete') ||
      conflicted ||
      busy.current ||
      (intent.current && intent.current.operation !== 'delete')
    )
      return;
    const credentialHeaders = headers('copy.delete');
    if (!current('copy.delete') || !credentialHeaders) return;
    intent.current ??= {
      operation: 'delete',
      headers: new Headers(credentialHeaders),
      send: deleteCopy,
      data: { id: copy.id, revision: copy.revision, idempotencyKey: copy.idempotencyKey },
    };
    const lease = { current: () => current('copy.delete') };
    flight.current = lease;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      deleteStarted.current ??= Date.now();
      const captured = intent.current;
      if (captured.operation !== 'delete') return;
      const result = await captured.send({ data: captured.data, headers: captured.headers });
      if (!current('copy.delete')) return;
      if (!result.ok) {
        if (result.reason !== 'unavailable') intent.current = null;
        if (result.reason === 'conflict') setConflicted(true);
        setFailure(result.reason === 'conflict' ? m.library_copy_conflict() : m.library_copy_failure());
        setConfirming(false);
        return;
      }
      onRemoved(copy.id, result, deleteStarted.current + 30_000);
      if (!current('copy.delete')) return;
      intent.current = null;
      close();
    } catch {
      if (current('copy.delete')) {
        setFailure(m.library_copy_failure());
        setConfirming(false);
      }
    } finally {
      if (current('copy.delete') && flight.current === lease) {
        flight.current = null;
        busy.current = false;
        setPending(false);
      }
    }
  }

  const savedIdentity = copy && (
    <div className="min-w-0 space-y-1 text-sm">
      {copy.location ? (
        <p className="whitespace-pre-wrap font-medium">
          <bdi>{copy.location}</bdi>
        </p>
      ) : null}
      {copy.note ? (
        <p className="line-clamp-2 whitespace-pre-wrap text-muted-foreground">
          <bdi>{copy.note}</bdi>
        </p>
      ) : null}
      <CopyLabel copyId={copy.id} externalItemId={copy.externalItemId} />
    </div>
  );

  const content: ReactNode = !readable ? (
    <div className="space-y-4">
      <p role={inventoryDenied || inspectionRetired || detailState === 'closed' ? 'status' : 'alert'}>
        {inventoryDenied
          ? m.library_copy_inventory_forbidden()
          : inspectionRetired
            ? m.library_copy_inspection_retired()
            : detailState === 'closed'
              ? m.platform_closed_message()
              : m.library_copy_detail_forbidden()}
      </p>
      {failure ? <p role="alert">{failure}</p> : null}
      {intent.current && !pending && !conflicted ? (
        <Button
          type="button"
          variant="outline"
          className={controlWrap}
          onClick={() => {
            if (intent.current?.operation === 'delete') void remove();
            else if (intent.current) void submit({ preventDefault() {} } as FormEvent<HTMLFormElement>);
          }}
        >
          {m.subject_view_retry()}
        </Button>
      ) : null}
      {detailState === 'closed' && onRetryDetail ? (
        <Button type="button" variant="outline" className={controlWrap} onClick={onRetryDetail}>
          {m.subject_view_retry()}
        </Button>
      ) : null}
      <Button type="button" variant="outline" className={controlWrap} onClick={requestClose}>
        {cancelLabel}
      </Button>
    </div>
  ) : (
    <>
      <form
        ref={formRef}
        inert={loanLocked}
        method="post"
        action={`/${locale()}/library/copies`}
        aria-label={title}
        data-idempotency-key={copy?.idempotencyKey ?? addKey}
        onSubmit={submit}
        className="min-w-0 max-w-full space-y-4 [overflow-wrap:anywhere]"
        aria-busy={pending}
        onKeyDown={(event) => {
          if (confirming && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (pending) requestClose();
            else if (current()) setConfirming(false);
          }
        }}
      >
        {formSubject && formTitle ? (
          <section aria-label={m.library_copy_edition()} className="flex min-w-0 items-start gap-3">
            <div className="w-16 shrink-0">
              <SubjectCover subject={formSubject} ratio={rowRatio([formSubject])} size="fill" />
            </div>
            <div className="min-w-0 space-y-1">
              <p
                lang={formTitle.lang}
                className="whitespace-pre-wrap text-lg font-semibold tracking-tight [overflow-wrap:anywhere]"
              >
                {formTitle.text}
              </p>
              {formSubject.typeLabel ? <p className="text-sm text-muted-foreground">{formSubject.typeLabel}</p> : null}
            </div>
          </section>
        ) : null}
        {editionContext}
        {savedIdentity}
        {loanPresent ? (
          <p role="status" className="text-sm font-medium">
            {m.library_copy_loan_block()}
          </p>
        ) : null}
        <CopyValidationSummary
          fields={invalidFields}
          prefix={fieldsId}
          onFocusField={(field) => {
            if (!current()) return;
            validationTarget.current = `${fieldsId}-${field}`;
            setMore(true);
            setValidationAttempt((attempt) => attempt + 1);
          }}
        />
        <input type="hidden" name="intent" value={copy ? 'update' : 'create'} />
        <input type="hidden" name="idempotencyKey" value={copy?.idempotencyKey ?? addKey} />
        <input
          type="hidden"
          name="subjectId"
          value={subjectId ?? (editionProfile.state === 'ready' ? (edition?.id ?? '') : '')}
        />
        {!copy && !subjectId ? (
          <CopyEditionPicker
            value={edition}
            disabled={pending || !!intent.current}
            onChange={(subject) => void chooseEdition(subject)}
          />
        ) : null}
        {!copy && !subjectId && editionProfile.state !== 'idle' && editionProfile.state !== 'ready' ? (
          <div className="space-y-2">
            <p role="status">
              {editionProfile.state === 'loading'
                ? m.library_copy_profile_loading()
                : editionProfile.state === 'unsupported'
                  ? m.library_copy_unsupported()
                  : editionProfile.state === 'forbidden'
                    ? m.library_copy_profile_forbidden()
                    : editionProfile.state === 'closed'
                      ? m.library_copy_lookup_closed()
                      : m.library_copy_profile_unavailable()}
            </p>
            {edition && editionProfile.state === 'unavailable' ? (
              <Button
                type="button"
                variant="outline"
                className={controlWrap}
                disabled={pending}
                onClick={() => void chooseEdition(edition)}
              >
                {m.subject_view_retry()}
              </Button>
            ) : null}
          </div>
        ) : null}
        {!copy && selected ? (
          choices!.kinds.length > 1 ? (
            <CopyChoiceField
              name="kind"
              label={m.library_copy_kind()}
              value={kind}
              choices={choices!.kinds}
              onChange={(value) => {
                if (!current() || intent.current) return;
                if (value !== kind) chooseKind(choices!.kinds.find((item) => item.id === value));
              }}
            />
          ) : (
            <input type="hidden" name="kind" value={kind} />
          )
        ) : null}
        {copy ? (
          <div className="space-y-3">
            <dl className="grid min-w-0 grid-cols-2 gap-2">
              <div>
                <dt className="text-sm text-muted-foreground">{m.library_copy_kind()}</dt>
                <dd>
                  <span lang={copy.kindLabelLanguage}>{copy.kindLabel ?? copy.kind ?? m.library_other()}</span>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{m.library_copy_status()}</dt>
                <dd>
                  <span lang={copy.statusLabelLanguage}>{copy.statusLabel ?? copy.status}</span>
                </dd>
              </div>
            </dl>
            {copy.meaning !== 'known' ? (
              <p className="text-sm text-muted-foreground">
                {copy.meaning === 'unknown' ? m.library_copy_meaning_unknown() : m.library_history_unavailable()}
              </p>
            ) : null}
            {detailState === 'loading' ? <p role="status">{m.library_copy_detail_loading()}</p> : null}
            {detailState === 'unavailable' ? (
              <div className="space-y-2">
                <p role="status">{m.library_copy_detail_unavailable()}</p>
                {onRetryDetail && !conflicted ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={controlWrap}
                    disabled={pending || !!intent.current}
                    onClick={() => current('copy.get') && !intent.current && onRetryDetail()}
                  >
                    {m.subject_view_retry()}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {statusEditable ? (
              <CopyChoiceField
                name="status"
                label={m.library_copy_new_status()}
                value={draft.status}
                choices={[
                  {
                    id: copy.status,
                    label: copy.statusLabel ?? copy.status,
                    ...(copy.statusLabelLanguage ? { labelLanguage: copy.statusLabelLanguage } : {}),
                  },
                  ...statusChoices.filter((status) => status.id !== copy.status),
                ]}
                onChange={(value) => change('status', value)}
              />
            ) : detailState === 'ready' && copy.statusEditing?.state !== 'supported' ? (
              <p className="text-sm text-muted-foreground">
                {copy.statusEditing?.state === 'unsupported'
                  ? m.library_copy_status_unsupported()
                  : m.library_copy_status_unavailable()}
              </p>
            ) : null}
          </div>
        ) : selected ? (
          editionContext && selected.statuses.length === 1 ? (
            <input type="hidden" name="status" value={draft.status} />
          ) : (
            <CopyChoiceField
              name="status"
              label={m.library_copy_status()}
              value={draft.status}
              choices={selected.statuses}
              onChange={(value) => change('status', value)}
            />
          )
        ) : null}
        {editable ? (
          <CopyOptionalFields
            platform={
              <fieldset className="grid min-w-0 gap-3" disabled={pending || !!intent.current || conflicted}>
                <CopyPlatformPicker
                  id={draft.platformId}
                  label={platformLabel}
                  disabled={pending || !!intent.current || conflicted}
                  onChange={(id, title) => {
                    if (!current() || intent.current) return;
                    setPlatform({ id, title });
                    setDraft((old) => ({ ...old, platformId: id, externalItemId: '', platformAccount: '' }));
                  }}
                />
                {draft.platformId ? (
                  <>
                    <input type="hidden" name="platformId" value={draft.platformId} />
                    {(['externalItemId', 'platformAccount'] as const).map((field) => (
                      <Field key={field}>
                        <FieldLabel htmlFor={fieldsId + '-' + field}>
                          {field === 'externalItemId' ? m.library_copy_item_id() : m.library_copy_platform_account()}
                        </FieldLabel>
                        <Input
                          id={fieldsId + '-' + field}
                          name={field}
                          value={draft[field]}
                          autoComplete="off"
                          maxLength={200}
                          onChange={(event) => change(field, event.currentTarget.value)}
                        />
                      </Field>
                    ))}
                    <p className="text-sm text-muted-foreground">{m.library_copy_platform_private()}</p>
                  </>
                ) : null}
              </fieldset>
            }
            showPlatform={!!copy?.platformId}
            disabled={pending || !!intent.current || conflicted}
            draft={draft}
            prefix={fieldsId}
            expanded={more}
            showErrors={showFieldErrors}
            onExpandedChange={(expanded) => current() && setMore(expanded)}
            onChange={change}
            condition={
              copy
                ? copy.conditionEditing || copy.mediaCondition || copy.packagingCondition
                  ? {
                      editing: copy.conditionEditing,
                      media: copy.mediaCondition,
                      packaging: copy.packagingCondition,
                      disabled: pending || !!intent.current,
                    }
                  : undefined
                : kindAdmitsCondition(selected?.condition)
                  ? {
                      editing: { state: 'supported', currentness: 'current', choices: [] },
                      media: { state: 'not_recorded' },
                      packaging: { state: 'not_recorded' },
                      disabled: pending || !!intent.current,
                    }
                  : undefined
            }
          />
        ) : null}
        {failure && !intent.current ? <p role="alert">{failure}</p> : null}
        {conflicted ? (
          <CopyConflictReview
            review={review}
            blockedGrades={blockedGrades}
            disabled={!current('copy.get') || pending || confirming || !!intent.current}
            onReview={() => void reviewCurrent()}
            onAccept={acceptCurrent}
          />
        ) : null}
        {confirming ? (
          <div
            role="alertdialog"
            aria-modal="false"
            aria-labelledby={confirmationId}
            className="min-w-0 space-y-3 rounded-lg border border-border p-4"
          >
            <p id={confirmationId} className="font-semibold">
              {m.library_copy_delete_question()}
            </p>
            {formTitle ? (
              <p lang={formTitle.lang} className="text-sm font-medium">
                {formTitle.text}
              </p>
            ) : null}
            {savedIdentity}
            <p className="text-sm">{m.library_copy_delete_scope()}</p>
            {pending ? <p role="status">{m.library_copy_editor_pending()}</p> : null}
            {loanPresent === undefined && originating ? (
              <p className="text-sm">{m.library_loans_unavailable()}</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                ref={cancelDelete}
                type="button"
                variant="outline"
                className={controlWrap}
                disabled={pending}
                onClick={() => current() && setConfirming(false)}
              >
                {m.library_copy_cancel()}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className={controlWrap}
                disabled={pending || loanLocked || (!!loanPresent && !intent.current)}
                onClick={() => void remove()}
              >
                {m.library_copy_delete_confirm()}
              </Button>
            </div>
          </div>
        ) : null}
        <div
          hidden={confirming}
          className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-border bg-background pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          {pending ? (
            <Alert role="status">{m.library_copy_editor_pending()}</Alert>
          ) : intent.current ? (
            <Alert role="status">{m.library_copy_editor_uncertain()}</Alert>
          ) : null}
          {editable ? (
            <Button
              type="submit"
              className={controlWrap}
              disabled={
                pending ||
                conflicted ||
                confirming ||
                loanLocked ||
                (disposing && !intent.current) ||
                intent.current?.operation === 'delete' ||
                !headers(copy ? 'copy.update' : 'copy.create')
              }
            >
              {!pending && intent.current && intent.current.operation !== 'delete'
                ? m.library_copy_editor_retry_save()
                : copy
                  ? m.library_copy_save()
                  : m.library_copy_add_submit()}
            </Button>
          ) : null}
          {copy ? (
            <Button
              type="button"
              ref={deleteControl}
              variant="ghost"
              className={controlWrap}
              disabled={
                pending ||
                conflicted ||
                !editable ||
                loanLocked ||
                (!!loanPresent && !intent.current) ||
                (intent.current !== null && intent.current.operation !== 'delete') ||
                !headers('copy.delete')
              }
              onClick={() =>
                current() && (!intent.current || intent.current.operation === 'delete') && setConfirming(true)
              }
            >
              {!pending && intent.current?.operation === 'delete'
                ? m.library_copy_editor_retry_delete()
                : m.library_copy_delete()}
            </Button>
          ) : null}
          {inline && (
            <Button type="button" variant="outline" className={controlWrap} onClick={requestClose}>
              {cancelLabel}
            </Button>
          )}
        </div>
      </form>
      {showLoans && copy && originating && detailState === 'ready' ? (
        <CopyLoanPanel
          copy={copy}
          viewer={originating.viewer}
          originating={originating}
          disabled={pending || !!intent.current || conflicted || confirming}
          editor={{ onReview: () => setVisitedLoan(true), scopeId: loanScopeId, inline }}
          onLoanChange={setLoanPresent}
          onCommandLock={setLoanLocked}
        />
      ) : null}
    </>
  );

  const navigation = (
    <CopyDraftNavigation
      ref={departure}
      authorized={current()}
      loanScope={loanScope}
      protection={
        pending ? 'request' : intent.current ? 'uncertain' : loanLocked ? 'loan' : meaningfulChanges ? 'draft' : null
      }
      routeProtection={Boolean(originating)}
      onDiscard={close}
    />
  );
  if (inline)
    return (
      <>
        {navigation}
        {content}
      </>
    );
  return (
    <Exposure operation={copy ? 'copy.get' : 'copy.create'}>
      {navigation}
      <ResponsiveDialog
        open={shellOpen}
        onOpenChange={(open) => !open && requestClose()}
        onOpenChangeComplete={(open) => {
          if (!open) onClose();
        }}
        title={title}
        description={
          loanScope ? (
            <span id={loanScopeId}>{loanScope}</span>
          ) : copy ? (
            m.library_copy_editor_edit_description()
          ) : subjectId ? null : (
            m.library_copy_editor_create_description()
          )
        }
        closeLabel={cancelLabel}
        finalFocus={finalFocus}
        className="sm:max-w-xl"
      >
        {content}
      </ResponsiveDialog>
    </Exposure>
  );
}

export function CopyRow({
  as = 'li',
  copy,
  canOpen,
  onEdit,
  ratio,
  returnTo,
  showReadingContext = true,
  comparison,
  detailActions,
  loan,
  saved,
  onOpenCopy,
  peers,
  platformPeers,
  contextNotice,
}: {
  peers?: readonly string[] | undefined;
  platformPeers?: readonly string[] | undefined;
  contextNotice?: boolean;
  loan?: CopyLoanSummary | null | undefined;
  saved?: boolean;
  onOpenCopy?: (event: MouseEvent<HTMLAnchorElement>) => void;
  as?: 'li' | 'div';
  detailActions?: ReactNode;
  copy: CopyItem;
  canOpen?: () => boolean;
  onEdit?: (launcher: HTMLButtonElement | null) => void;
  ratio: CoverRatio;
  returnTo?: string | undefined;
  showReadingContext?: boolean;
  comparison?: {
    controlId: string;
    selected: boolean;
    disabled: boolean;
    position: number;
    controls: string;
    onSelect: (trigger: HTMLButtonElement) => void;
  };
}) {
  const launcher = useRef<HTMLButtonElement>(null);
  const identity = useId();
  const pageLocale = locale();
  const localizedTitle = copy.subject ? displayLibraryTitle(copy.subject.label, pageLocale) : null;
  const subjectLink = copy.subject
    ? subjectHref({ id: copy.subject.id, label: localizedTitle!.text }, pageLocale)
    : null;
  const href = subjectLink ? withSubjectVisitReturn(subjectLink.href, returnTo ?? '', pageLocale) : null;
  const title = localizedTitle?.text ?? m.library_subject_unavailable();
  const kind =
    copy.subject?.typeLabel ??
    copy.subject?.types?.[0]
      ?.split(/[:/#]/)
      .at(-1)
      ?.replace(/^./u, (letter) => letter.toLocaleUpperCase(locale())) ??
    '';
  const compact = !detailActions;
  const guardOpen = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!canOpen?.()) event.preventDefault();
  };
  const rowMenu = (details: MenuEntry[]) => (
    <Menu
      title={m.library_copy_more_actions()}
      trigger={
        <ContentActionTrigger
          size="icon"
          aria-label={m.library_copy_more_actions()}
          ref={launcher}
          data-copy-edit-id={onEdit ? copy.id : undefined}
        />
      }
      entries={[
        ...(onEdit
          ? [{ type: 'item' as const, label: m.library_copy_edit(), onSelect: () => onEdit(launcher.current) }]
          : []),
        ...details,
      ]}
    />
  );
  return (
    <ContentItem
      as={as}
      title={title}
      {...(localizedTitle?.lang === undefined ? {} : { titleLang: localizedTitle.lang })}
      {...(href ? { href } : {})}
      headingLevel={2}
      className="py-3 sm:py-4"
      data-copy-row={copy.id}
      visual={
        <div className="w-16 shrink-0 sm:w-20">
          <SubjectCover subject={copy.subject} ratio={ratio} size="fill" />
        </div>
      }
      metadata={
        <div id={identity} className="grid w-full min-w-0 gap-1 [overflow-wrap:anywhere]">
          <InventoryLoan loan={loan} />
          {saved ? (
            <p role="status" className="text-sm font-medium text-foreground">
              {m.library_copy_exact_saved()}
            </p>
          ) : null}
          {copy.platformId ? (
            <div className="space-y-1 text-sm [overflow-wrap:anywhere]">
              <p>
                {!copy.platformLabel?.trim() && m.library_copy_platform() + ' '}
                <CopyPlatform platformId={copy.platformId} platformLabel={copy.platformLabel} peers={platformPeers} />
              </p>
            </div>
          ) : null}

          {copy.location ? (
            <CopyTextReader
              layout={compact ? 'location' : 'full'}
              label={m.library_copy_location()}
              value={copy.location}
              expandLabel={m.library_copy_note_reader_expand_location()}
              collapseLabel={m.library_copy_note_reader_collapse_location()}
            />
          ) : null}
          {copy.note ? (
            <CopyTextReader
              layout={compact ? 'location' : 'full'}
              label={m.library_copy_note()}
              value={copy.note}
              expandLabel={m.library_copy_note_reader_expand_note()}
              collapseLabel={m.library_copy_note_reader_collapse_note()}
            />
          ) : null}
          <p className="text-sm text-muted-foreground">
            <MetaLine
              items={[
                kind,
                peers ? <ResourceIdentifier value={copy.id} peers={peers} label={m.library_loans_copy_id()} /> : null,
                copy.kindLabel ? <span lang={copy.kindLabelLanguage}>{copy.kindLabel}</span> : null,
                copy.statusLabel ? <span lang={copy.statusLabelLanguage}>{copy.statusLabel}</span> : null,
              ]}
            />
          </p>
          {detailActions}
          <div className="flex flex-wrap items-start gap-x-4 gap-y-1 empty:hidden">
            {copy.source ? (
              <CopyTextReader
                layout={compact ? 'source' : 'full'}
                label={m.library_copy_source()}
                value={copy.source}
                expandLabel={m.library_copy_note_reader_expand_source()}
                collapseLabel={m.library_copy_note_reader_collapse_source()}
              />
            ) : null}

            {copy.purchase ? <p className="text-sm text-muted-foreground">{copyPurchaseLabel(copy.purchase)}</p> : null}
            {copy.acquiredOn || copy.disposedOn ? (
              <div className="flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
                {copy.acquiredOn ? (
                  <p className="text-sm text-muted-foreground">
                    <span>{m.library_copy_acquired()}: </span>
                    <span className="whitespace-nowrap">{dateText(copy.acquiredOn)}</span>
                  </p>
                ) : null}
                {copy.disposedOn ? (
                  <p className="text-sm text-muted-foreground">
                    <span>{m.library_copy_disposed()}: </span>
                    <span className="whitespace-nowrap">{dateText(copy.disposedOn)}</span>
                  </p>
                ) : null}
              </div>
            ) : null}
            {copy.mediaCondition && copy.mediaCondition.state !== 'not_recorded' ? (
              <p className="text-sm text-muted-foreground">
                {m.library_copy_condition_media()}: {copyConditionDisplayText(copy.mediaCondition)}
              </p>
            ) : null}
            {copy.packagingCondition && copy.packagingCondition.state !== 'not_recorded' ? (
              <p className="text-sm text-muted-foreground">
                {m.library_copy_condition_packaging()}: {copyConditionDisplayText(copy.packagingCondition)}
              </p>
            ) : null}
          </div>
          {detailActions && <CopyLabel copyId={copy.id} externalItemId={copy.externalItemId} />}
          {detailActions ? <CopyInventoryHistory copy={copy} /> : null}
        </div>
      }
      preview={
        showReadingContext && !contextNotice ? (
          <CopyReadingContextView context={copy.readingContext} returnTo={returnTo} locale={pageLocale} />
        ) : null
      }
      trailing={
        detailActions ? null : (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 @min-[40rem]/content-item:justify-end">
            {canOpen?.() ? (
              <Link
                to="/library/copies/$id"
                params={{ id: copy.id }}
                preload={false}
                className={cn(buttonVariants({ variant: 'outline' }), controlWrap)}
                aria-describedby={identity}
                data-history-return-key={copy.id}
                onClick={(event) => {
                  guardOpen(event);
                  if (!event.defaultPrevented) onOpenCopy?.(event);
                }}
                onAuxClick={guardOpen}
                onContextMenu={guardOpen}
              >
                {m.library_copy_open_exact()}
              </Link>
            ) : null}
            {comparison ? <CopyInventorySelect {...comparison} title={title} /> : null}
            {hasUnresolvedHistory(copy) ? (
              <CopyInventoryHistory copy={copy} triggerRef={launcher} renderMenu={rowMenu} />
            ) : onEdit ? (
              rowMenu([])
            ) : null}
          </div>
        )
      }
    />
  );
}

export function CopiesPage({
  page,
  failure,
  originating,
  windows,
  onRetryInventory,
}: {
  page: CopiesPageData;
  failure?: string | undefined;
  originating?: CopiesOrigin | undefined;
  windows?: CopiesWindowsControls | undefined;
  onRetryInventory?: (() => void) | undefined;
}) {
  const [loaded, setLoaded] = useState({ page, generation: 0 });
  // Reset the whole page lifetime before rendering replacement loader data, including editors and Undo.
  if (!originating && loaded.page !== page) setLoaded({ page, generation: loaded.generation + 1 });
  return (
    <LoadedCopiesPage
      key={loaded.generation}
      page={page}
      failure={failure}
      originating={originating}
      windows={windows}
      onRetryInventory={onRetryInventory}
    />
  );
}

function CopyIdIntake({ current }: { current: () => boolean }) {
  const navigate = useNavigate();
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current()) return;
    const control = input.current;
    const id = copiesSubjectId(control?.value.trim());
    if (!id) {
      setInvalid(true);
      control?.focus();
      return;
    }
    void navigate({ to: '/library/copies/$id', params: { id: id.toLowerCase() } });
  }

  return (
    <form className="flex flex-wrap items-end gap-2 border-t pt-3" onSubmit={submit}>
      <div className="min-w-0 grow basis-64 space-y-1 sm:max-w-sm">
        <label htmlFor={fieldId} className="text-sm font-medium">
          {m.library_loans_copy_id()}
        </label>
        <Input
          ref={input}
          id={fieldId}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : `${fieldId}-help`}
          onPaste={(event) => {
            const id = pastedCopyLabel(event.clipboardData.getData('text/plain'));
            if (!id) return;
            event.preventDefault();
            event.currentTarget.value = id;
            setInvalid(false);
          }}
          onChange={() => setInvalid(false)}
        />
      </div>
      <Button type="submit" variant="outline" className={controlWrap}>
        {m.library_copy_open_exact()}
      </Button>
      {!invalid && (
        <p id={`${fieldId}-help`} className="basis-full text-sm text-muted-foreground">
          {m.library_copy_label_paste()}
        </p>
      )}
      {invalid ? (
        <p id={errorId} role="alert" className="basis-full text-sm text-destructive">
          {m.library_copy_exact_invalid()}
        </p>
      ) : null}
    </form>
  );
}

function LoadedCopiesPage({
  page,
  failure,
  originating,
  windows,
  onRetryInventory,
}: {
  page: CopiesPageData;
  failure?: string | undefined;
  originating?: CopiesOrigin | undefined;
  windows?: CopiesWindowsControls | undefined;
  onRetryInventory?: (() => void) | undefined;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [copies, setCopies] = useState(page.copies);
  const [scanning, setScanning] = useState(false);
  const [walking, setWalking] = useState(false);
  const walker = useRef<HTMLButtonElement>(null);
  const scanner = useRef<HTMLButtonElement>(null);
  const router = useRouter({ warn: false });
  const loans = useInventoryLoans(page.inventoryState ? undefined : originating, copies);
  const [savedId, setSavedId] = useState<string>();
  useLayoutEffect(() => {
    if (
      !router ||
      !originating?.viewer ||
      !originating.isCurrent('copy.list') ||
      !root.current?.ownerDocument.defaultView?.requestAnimationFrame
    )
      return;
    // The router can paint its cached page before the current loader replaces the row's revision.
    const frame = requestAnimationFrame(() => {
      if (!root.current || !originating.isCurrent('copy.list')) return;
      const region = root.current;
      restoreHistoryReturnFocus(router, 'library-copies', region, originating.viewer, (id) =>
        [...region.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key]')].find(
          (link) => link.dataset.historyReturnKey === id,
        ),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [router, originating, copies]);
  const locationSearch = copiesLocationSearch(page);
  const returnTo = copyInventoryReturnHref(
    {
      subjectId: page.subjectId,
      kind: page.kind ?? null,
      status: page.status ?? null,
      ...locationSearch,
      cursor: page.requestedCursor ?? null,
    },
    locale(),
  );
  const [changed, setChanged] = useState(false);
  const [savedOutsideEdition, setSavedOutsideEdition] = useState(false);
  const previousPage = useRef(page);
  const [addKey, setAddKey] = useState(page.addKey);
  const [removed, setRemoved] = useState<{
    position: number;
    copy: CopyItem;
    result: CopyRemoved;
    deadline: number;
  } | null>(null);
  const [editing, setEditing] = useState<CopyItem | null | undefined>(undefined);
  const [detailState, setDetailState] = useState<'loading' | 'ready' | 'unavailable' | 'forbidden' | 'closed'>('ready');
  const inspection = useRef(0);
  const detailRead = useRef(0);
  const retiredInspection = useRef<number | null>(null);
  const editorLauncher = useRef<HTMLElement | null>(null);
  const undoControl = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<{ control: HTMLButtonElement; copyId: string } | null>(null);
  const active = useRef(true);
  const latestRemoval = useRef(removed);
  const restoreIntent = useRef<{
    removal: typeof removed;
    data: { id: string; deletionId: string; revision: number; idempotencyKey: string };
    headers: Headers;
    send: typeof undoCopy;
  } | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      inspection.current += 1;
      detailRead.current += 1;
    };
  }, []);
  const currentPage = (operation?: GatedOperation) =>
    active.current && (!originating || originating.isCurrent(operation));
  const headingReturn = () =>
    connectedReturn(root.current?.querySelector<HTMLElement>('#copies-inventory-heading') ?? null);
  // The restored row mounts as Undo leaves; only return focus if Undo still owns it.
  useLayoutEffect(() => {
    const intent = restoreFocus.current;
    if (!intent || removed) return;
    restoreFocus.current = null;
    if (!currentPage('copy.list')) return;
    const focused = document.activeElement;
    if (focused !== intent.control && focused !== document.body) return;
    const launcher = [...(root.current?.querySelectorAll<HTMLButtonElement>('[data-copy-edit-id]') ?? [])].find(
      (control) => control.dataset.copyEditId === intent.copyId,
    );
    const target = connectedReturn(launcher ?? null) || headingReturn();
    if (target) {
      target.focus();
      target.closest('[data-copy-row]')?.scrollIntoView?.({ block: 'center' });
    }
  });
  const comparisonId = useId();
  const comparison = useCopyInventoryReview({
    copies,
    scope: JSON.stringify([
      locale(),
      page.subjectId,
      page.kind ?? null,
      page.status ?? null,
      page.platformId ?? null,
      page.location ?? null,
      page.locationState ?? null,
      page.requestedCursor ?? null,
      page.inventoryState ?? null,
    ]),
    current: () => currentPage('copy.list'),
  });
  if (originating && previousPage.current !== page) {
    previousPage.current = page;
    setWalking(false);
    setCopies(page.copies);
    setSavedId(undefined);
    setChanged(false);
    setSavedOutsideEdition(false);
    if (page.inventoryState === 'forbidden') {
      detailRead.current += 1;
      if (editing !== undefined) retiredInspection.current = editorKey;
    }
  }
  const admitted = originating?.isCurrent;
  const currentEditor = useCallback(
    (operation: GatedOperation = editing ? 'copy.get' : 'copy.create') =>
      active.current && (!admitted || admitted(operation)) && editorKey === inspection.current,
    [editing, editorKey, admitted],
  );
  const editorReturn = () => {
    if (!currentPage() || inspection.current !== editorKey) return false;
    const id = editing?.id ?? savedId;
    const updated =
      id &&
      Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[data-copy-edit-id]') ?? []).find(
        (control) => control.dataset.copyEditId === id,
      );
    return (
      (!editing && connectedReturn(updated || null)) ||
      connectedReturn(editorLauncher.current) ||
      connectedReturn(updated || null) ||
      (removed?.copy.id === editing?.id ? connectedReturn(undoControl.current) : false) ||
      headingReturn()
    );
  };
  const closeEditor = () => {
    if (!currentEditor()) return;
    const target = editorReturn();
    const closed = ++inspection.current;
    detailRead.current += 1;
    setEditing(undefined);
    // Closing the last dialog can release its focus trap after the completion callback.
    queueMicrotask(() => {
      if (!target || inspection.current !== closed || !currentPage('copy.list') || !connectedReturn(target)) return;
      if (document.activeElement === document.body) target.focus();
      if (document.activeElement === target) target.closest('[data-copy-row]')?.scrollIntoView?.({ block: 'center' });
    });
    if (editing && savedId !== editing.id && !removed) loans.refresh();
  };
  async function inspect(copy: CopyItem, launcher = editorLauncher.current) {
    if (!currentPage('copy.get')) return;
    const request = ++detailRead.current;
    const current = ++inspection.current;
    setSavedId(undefined);
    editorLauncher.current = launcher;
    setEditorKey(current);
    setEditing({
      ...copy,
      kindLabel: undefined,
      statusLabel: undefined,
      kindLabelLanguage: undefined,
      statusLabelLanguage: undefined,
      meaning: 'unavailable',
      statusEditing: { state: 'unavailable' },
    });
    setDetailState('loading');
    const failed = (reason: 'forbidden' | 'closed' | 'unavailable') => {
      setDetailState(reason);
      if (reason === 'unavailable' || previousPage.current !== page) return;
      comparison.reset();
      // Denial is not deletion evidence. Keep the list facts but drop the point presentation.
      setCopies((rows) =>
        rows.map((row) =>
          row.id !== copy.id
            ? row
            : {
                ...row,
                kindLabel: undefined,
                statusLabel: undefined,
                kindLabelLanguage: undefined,
                statusLabelLanguage: undefined,
                meaning: undefined,
                statusEditing: undefined,
                mediaCondition: undefined,
                packagingCondition: undefined,
                conditionEditing: undefined,
              },
        ),
      );
    };
    try {
      const result = await (originating ? originating.readDetail(copy.id) : readCopyDetail({ data: { id: copy.id } }));
      if (!currentPage('copy.get') || current !== inspection.current || request !== detailRead.current) return;
      if (!result.ok) return failed(result.reason);
      const detail = result.copy;
      if (detail.id !== copy.id || detail.revision < copy.revision) return failed('unavailable');
      setEditing(detail);
      setDetailState('ready');
      if (previousPage.current !== page || !currentPage('copy.list')) return;
      // A later observation retires the selection. Never put its grades next to older facts.
      if (detail.revision > copy.revision) return replaceCopyInInventory(detail);
      setCopies((rows) =>
        rows.map((row) =>
          row.id === detail.id &&
          row.revision === detail.revision &&
          row.kind === detail.kind &&
          row.status === detail.status
            ? {
                ...row,
                meaning: detail.meaning,
                kindLabel: detail.kindLabel,
                kindLabelLanguage: detail.kindLabelLanguage,
                statusLabel: detail.statusLabel,
                statusLabelLanguage: detail.statusLabelLanguage,
                mediaCondition: detail.mediaCondition,
                packagingCondition: detail.packagingCondition,
              }
            : row,
        ),
      );
    } catch (error) {
      if (currentPage('copy.get') && current === inspection.current && request === detailRead.current)
        failed(isPlatformClosedError(error) ? 'closed' : 'unavailable');
    }
  }
  function replaceCopyInInventory(next: CopyItem) {
    if (matchesInventory(next, page)) {
      setCopies((current) => current.map((item) => (item.id === next.id ? next : item)));
    } else {
      setChanged(true);
      setCopies((current) => current.filter((item) => item.id !== next.id));
    }
  }
  const canScan = originating?.viewer && currentPage('copy.list') && page.inventoryState !== 'forbidden';
  if (walking && canScan && originating) {
    return (
      <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
        <ShelfWalk
          origin={originating}
          locations={[
            ...new Set([page.location, ...copies.map((copy) => copy.location)].filter((v): v is string => !!v?.trim())),
          ]}
          onDone={(checked) => {
            setWalking(false);
            if (checked) onRetryInventory?.();
            requestAnimationFrame(() => walker.current?.focus());
          }}
        />
      </Suspense>
    );
  }
  if (scanning && canScan && originating) {
    return (
      <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
        <ShelfScan
          origin={originating}
          Editor={CopyForm}
          onDone={(changed) => {
            setScanning(false);
            if (changed) onRetryInventory?.();
            requestAnimationFrame(() => scanner.current?.focus());
          }}
        />
      </Suspense>
    );
  }
  const selectedSubject = page.selectedSubject?.id === page.subjectId ? (page.selectedSubject ?? null) : null;
  const filteredLabel =
    selectedSubject?.label ?? page.copies.find((copy) => copy.subject?.id === page.subjectId)?.subject?.label;
  const filteredName = filteredLabel ? displayLibraryTitle(filteredLabel, locale()) : undefined;
  const filteredTitle = filteredName?.text === page.subjectId ? undefined : filteredName?.text;
  const predicateFilters: ReactNode[] = [];
  if (page.platformId)
    predicateFilters.push(
      <>
        {m.library_copy_platform()} · <CopyPlatform platformId={page.platformId} platformLabel={page.platformLabel} />
      </>,
    );
  if (page.kind) {
    const kind = page.filterOptions?.kinds.choices.find((item) => item.id === page.kind);
    predicateFilters.push(m.library_copy_kind() + ': ' + (kind?.label || page.kind));
  }
  if (page.status) {
    const status = page.filterOptions?.statuses.choices.find((item) => item.id === page.status);
    predicateFilters.push(m.library_copy_status() + ': ' + (status?.label || page.status));
  }
  if (page.location !== undefined || page.locationState) {
    predicateFilters.push(
      m.library_copy_location() + ': ' + (page.locationState ? m.catalogue_terms_absent() : page.location || '“”'),
    );
  }
  const firstPageSearch = {
    ...(page.subjectId ? { subjectId: page.subjectId } : {}),
    ...(page.kind ? { kind: page.kind } : {}),
    ...(page.status ? { status: page.status } : {}),
    ...locationSearch,
  };
  const firstPageEmpty = !page.requestedCursor && !page.next && !page.copies.length && !changed;
  const scopeEmpty =
    !!page.subjectId && !page.inventoryState && firstPageEmpty && !copies.length && !predicateFilters.length;
  const recoverable = Boolean(page.requestedCursor) || (!copies.length && !firstPageEmpty);
  const firstAvailable = windows?.current !== undefined ? windows.current !== null : recoverable;
  const previousAvailable = windows?.previous !== undefined;
  const commonUnavailable =
    copies.length > 1 && copies.every((copy) => (copy.readingContext?.state ?? 'unavailable') === 'unavailable');
  const platforms = copyPlatformPeers(copies);
  const peers = identityPeers(
    copies,
    (copy) => copy.id,
    (copy) => {
      const loan = loans.forCopy(copy.id);
      return [
        copy.subject && displayLibraryTitle(copy.subject.label, locale()).text,
        copy.subject?.typeLabel,
        copy.kindLabel,
        copy.statusLabel,
        copy.platformId,
        copy.location,
        copy.note,
        copy.source,
        copy.purchase,
        copy.acquiredOn,
        copy.disposedOn,
        loan?.direction,
        loan?.dueOn,
      ];
    },
  );
  return (
    <div
      ref={root}
      className="@container/copies min-w-0 max-w-5xl space-y-2 sm:space-y-4 text-foreground [overflow-wrap:anywhere]"
    >
      <PersonalToolReturn />
      <header className="flex flex-wrap items-center justify-between gap-4 pb-2">
        <div className={cn('flex min-w-0 flex-1 items-center gap-4', page.subjectId && 'basis-60')}>
          {selectedSubject && filteredTitle && (
            <div className="w-20 shrink-0 sm:w-24">
              <SubjectCover subject={selectedSubject} ratio={rowRatio([selectedSubject])} size="fill" priority />
            </div>
          )}
          <div className="min-w-0 space-y-1">
            {page.subjectId && filteredTitle && (
              <p className="text-sm text-muted-foreground">
                {m.library_copy_heading()}
                {selectedSubject?.typeLabel && <> · {selectedSubject.typeLabel}</>}
              </p>
            )}
            <PageHeading id="copies-inventory-heading" tabIndex={-1}>
              {page.subjectId && filteredTitle ? (
                <a
                  lang={filteredName?.lang}
                  className="hover:underline underline-offset-4"
                  href={subjectHref({ id: page.subjectId, label: filteredTitle }, locale()).href}
                >
                  {filteredTitle}
                </a>
              ) : (
                m.library_copy_heading()
              )}
            </PageHeading>
            {page.subjectId && !filteredTitle && page.inventoryState !== 'forbidden' ? (
              <p className="text-sm text-muted-foreground">
                {m.library_copy_edition()} · {m.library_subject_unavailable()}{' '}
                <ResourceIdentifier value={page.subjectId} label={m.library_copy_edition()} />
              </p>
            ) : null}
            {scopeEmpty && <p className="text-muted-foreground">{m.library_copy_filtered_empty()}</p>}
          </div>
        </div>
        {currentPage('copy.create') &&
        page.inventoryState !== 'forbidden' &&
        (!page.subjectId || page.profile?.kinds.length) ? (
          <Button
            type="button"
            className={controlWrap}
            onClick={(event) => {
              if (!currentPage('copy.create')) return;
              setSavedOutsideEdition(false);
              setSavedId(undefined);
              editorLauncher.current = event.currentTarget;
              setEditorKey(++inspection.current);
              setDetailState('ready');
              setEditing(null);
            }}
          >
            <PlusIcon aria-hidden="true" />
            {m.library_copy_add()}
          </Button>
        ) : null}
      </header>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        {page.subjectId && (
          <Exposure operation="copy.list">
            <Link
              to="/library/copies"
              className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'ui-control-sm px-0')}
              activeOptions={{ exact: true }}
              onClick={(event) => {
                if (!currentPage()) event.preventDefault();
              }}
              search={{
                ...(page.kind ? { kind: page.kind } : {}),
                ...(page.status ? { status: page.status } : {}),
                ...locationSearch,
              }}
            >
              {m.library_copy_all()}
            </Link>
          </Exposure>
        )}
        <Exposure operation="copy.list">
          <Link
            to="/library/loans"
            className={cn(buttonVariants({ variant: 'link' }), 'px-0 ui-control-sm')}
            onClick={(event) => {
              if (!currentPage('copy.list')) event.preventDefault();
            }}
          >
            {m.library_copy_loans()}
          </Link>
        </Exposure>
        {canScan ? (
          <Button
            ref={scanner}
            variant="link"
            className="ui-control-sm px-0"
            size="sm"
            onClick={() => {
              if (currentPage('copy.list')) setScanning(true);
            }}
          >
            <ScanBarcodeIcon aria-hidden="true" />
            {m.library_scan_check()}
          </Button>
        ) : null}
        {canScan ? (
          <Button
            ref={walker}
            variant="link"
            className="ui-control-sm px-0"
            size="sm"
            onClick={() => {
              if (currentPage('copy.list')) setWalking(true);
            }}
          >
            <ListChecksIcon aria-hidden="true" />
            {m.library_walk_check()}
          </Button>
        ) : null}
        {originating && currentPage('copy.get') ? (
          <Exposure operation="copy.get">
            <Dialog>
              <DialogTrigger render={<Button type="button" className={controlWrap} variant="outline" />}>
                {m.library_copy_find_id()}
              </DialogTrigger>
              <DialogContent className="max-h-[85dvh] min-w-0 overflow-y-auto wrap-anywhere">
                <DialogTitle className="pe-8">{m.library_copy_find_id()}</DialogTitle>
                <CopyIdIntake current={() => currentPage('copy.get')} />
              </DialogContent>
            </Dialog>
          </Exposure>
        ) : null}
      </div>
      {page.cursorRestarted ? <p role="status">{m.library_copies_address_cursor_restarted()}</p> : null}
      {savedOutsideEdition || (savedId && !copies.some((copy) => copy.id === savedId)) ? (
        <p role="status">{m.library_copy_exact_saved()}</p>
      ) : null}
      {failure ? (
        <p role="alert">{failure === 'unsupported' ? m.library_copy_unsupported() : m.library_copy_failure()}</p>
      ) : null}
      {filteredTitle && !page.inventoryState && !page.profile?.kinds.length && failure !== 'unsupported' ? (
        <p role="status" className="text-muted-foreground">
          {m.library_copy_unsupported()}
        </p>
      ) : null}
      <noscript>
        {page.inventoryState === 'forbidden' ? null : <CopiesFallback page={page} csrfToken={page.csrfToken} />}
      </noscript>
      {page.inventoryState !== 'forbidden' ? (
        <Exposure operation="copy.list">
          <NativeDisclosure
            open={
              !!page.inventoryState ||
              page.filterOptions?.kinds.state === 'unavailable' ||
              page.filterOptions?.statuses.state === 'unavailable'
            }
            label={
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
                {m.library_shelf_filters()}
              </span>
            }
          >
            <CopyInventoryFilters
              subjectId={page.subjectId}
              subjectTitle={filteredTitle ? <bdi lang={filteredName?.lang}>{filteredTitle}</bdi> : null}
              kind={page.kind ?? null}
              status={page.status ?? null}
              shelf={locationSearch}
              platformLabel={page.platformLabel}
              filterOptions={page.filterOptions}
              current={() => currentPage('copy.list')}
            />
          </NativeDisclosure>
        </Exposure>
      ) : null}
      {predicateFilters.length ? (
        <p role="status" className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
          <span>
            {m.library_copy_filters_active()}: <MetaLine items={predicateFilters} />
          </span>
          <Exposure operation="copy.list">
            <Link
              to="/library/copies"
              className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'ui-control-sm px-0')}
              activeOptions={{ exact: true }}
              onClick={(event) => {
                if (!currentPage('copy.list')) event.preventDefault();
              }}
              search={page.subjectId ? { subjectId: page.subjectId } : {}}
            >
              {m.library_copy_filter_reset()}
            </Link>
          </Exposure>
        </p>
      ) : null}
      {page.inventoryState !== 'forbidden' && (copies.length || comparison.open || comparison.retired.length) ? (
        <CopyInventoryReview
          id={comparisonId}
          selection={comparison}
          copies={copies}
          profile={page.profile}
          loanFor={loans.forCopy}
          returnTo={returnTo}
          editorOpen={editing !== undefined}
          onEdit={(copy, trigger) => {
            if (editing === undefined && currentPage('copy.get')) void inspect(copy, trigger);
          }}
          onReturnToEditor={() => {
            if (!currentPage() || editing === undefined) return;
            const form = document.querySelector<HTMLFormElement>(
              `form[data-idempotency-key="${editing?.idempotencyKey ?? addKey}"]`,
            );
            form?.querySelector<HTMLElement>('input, textarea, select, button')?.focus();
          }}
        />
      ) : null}
      {page.inventoryState !== 'forbidden' && copies.length ? (
        <>
          {loans.notice}
          <ul className="m-0 min-w-0 list-none divide-y divide-border border-y border-border p-0">
            {copies.map((copy, position) => (
              <CopyRow
                key={`${copy.id}:${copy.revision}`}
                copy={copy}
                saved={savedId === copy.id}
                peers={peers.get(copy.id)}
                platformPeers={copy.platformId ? platforms.get(copy.platformId) : undefined}
                contextNotice={commonUnavailable}
                loan={loans.forCopy(copy.id)}
                onOpenCopy={(event) => {
                  if (router && originating?.viewer) openInventoryCopy(router, originating.viewer, event);
                }}
                canOpen={() => currentPage('copy.get')}
                ratio={rowRatio([copy.subject])}
                returnTo={returnTo}
                comparison={{
                  controlId: `${comparisonId}-select-${copy.id}`,
                  selected: comparison.selected(copy),
                  disabled: !comparison.canSelect(copy),
                  position: position + 1,
                  controls: comparisonId,
                  onSelect: (trigger) => comparison.toggle(copy, trigger),
                }}
                {...(currentPage('copy.get')
                  ? { onEdit: (launcher: HTMLButtonElement | null) => void inspect(copy, launcher) }
                  : {})}
              />
            ))}
          </ul>
          {copies.some(hasUnresolvedHistory) ? (
            <p className="text-sm text-muted-foreground">{m.library_copy_history_notice()}</p>
          ) : null}
          {commonUnavailable ? (
            <p className="text-sm text-muted-foreground">{m.library_copy_reading_context_unavailable()}</p>
          ) : null}
        </>
      ) : page.inventoryState ? (
        <div className="space-y-2">
          <p role="status" className="text-muted-foreground">
            {page.inventoryState === 'forbidden'
              ? m.library_copy_inventory_forbidden()
              : m.library_copy_inventory_unavailable()}
          </p>
          {onRetryInventory ? (
            <Button type="button" variant="outline" className={controlWrap} onClick={onRetryInventory}>
              {windows?.pending ? m.library_window_retry() : m.subject_view_retry()}
            </Button>
          ) : null}
        </div>
      ) : scopeEmpty ? null : (
        <ResultEmptyState
          locale={getLocale()}
          headingLevel={2}
          title={
            firstPageEmpty
              ? predicateFilters.length
                ? m.library_copy_matching_empty()
                : page.subjectId
                  ? m.library_copy_filtered_empty()
                  : m.library_copy_empty()
              : m.library_copy_page_empty()
          }
        />
      )}
      {windows?.pending && onRetryInventory && !page.inventoryState ? (
        <Button type="button" variant="outline" className={controlWrap} onClick={onRetryInventory}>
          {m.library_window_retry()}
        </Button>
      ) : null}
      {!windows?.pending && !page.inventoryState && (page.next || firstAvailable || previousAvailable) ? (
        <Exposure operation="copy.list">
          <nav aria-label={m.library_copy_heading()} className="flex flex-wrap items-center gap-3">
            {previousAvailable ? (
              <Link
                to="/library/copies"
                className={cn(buttonVariants({ variant: 'outline' }), controlWrap)}
                activeOptions={{ exact: true }}
                search={{
                  ...firstPageSearch,
                  ...(windows?.previous === null || windows?.previous === undefined
                    ? {}
                    : { cursor: windows.previous }),
                }}
                onClick={(event) => {
                  if (!currentPage('copy.list')) {
                    event.preventDefault();
                    return;
                  }
                  if (windows && !windows.move('previous', windows.previous!, event.detail === 0))
                    event.preventDefault();
                }}
              >
                {m.library_label_previous_page()}
              </Link>
            ) : null}
            {firstAvailable ? (
              <Link
                to="/library/copies"
                className={cn(buttonVariants({ variant: 'outline' }), controlWrap)}
                activeOptions={{ exact: true }}
                search={firstPageSearch}
                onClick={(event) => {
                  if (!currentPage('copy.list')) {
                    event.preventDefault();
                    return;
                  }
                  if (windows && !windows.move('first', null, event.detail === 0)) event.preventDefault();
                }}
              >
                {m.library_collections_first_page()}
              </Link>
            ) : null}
            {page.next ? (
              <Link
                to="/library/copies"
                className={cn(buttonVariants({ variant: 'outline' }), controlWrap)}
                activeOptions={{ exact: true }}
                onClick={(event) => {
                  if (!currentPage('copy.list')) {
                    event.preventDefault();
                    return;
                  }
                  if (windows && !windows.move('more', page.next, event.detail === 0)) event.preventDefault();
                }}
                search={{ ...firstPageSearch, cursor: page.next }}
              >
                {m.library_copy_more()}
              </Link>
            ) : null}
          </nav>
        </Exposure>
      ) : null}
      {removed ? (
        <UndoNotice
          key={`${removed.copy.id}:${removed.deadline}`}
          message={m.library_removed()}
          deadline={removed.deadline}
          available={Boolean(removed.result.undo)}
          operation="copy.update"
          failure={m.library_copy_failure()}
          controlRef={undoControl}
          restore={async (idempotencyKey) => {
            const focusedUndo = document.activeElement === undoControl.current ? undoControl.current : null;
            if (
              !currentPage('copy.update') ||
              latestRemoval.current !== removed ||
              !removed.result.undo ||
              Date.now() >= removed.deadline
            )
              return false;
            const headers = originating ? originating.headers('copy.update') : csrfHeaders();
            if (!currentPage('copy.update') || !headers) return false;
            try {
              if (restoreIntent.current?.removal !== removed)
                restoreIntent.current = {
                  removal: removed,
                  data: { id: removed.copy.id, ...removed.result.undo, idempotencyKey },
                  headers: new Headers(headers),
                  send: undoCopy,
                };
              const captured = restoreIntent.current;
              const result = await captured.send({ data: captured.data, headers: captured.headers });
              if (!result.ok && result.reason !== 'unavailable' && restoreIntent.current === captured)
                restoreIntent.current = null;
              if (!currentPage('copy.update') || !result.ok || result.copy.id !== removed.copy.id) return false;
              if (page.inventoryState !== 'forbidden' && matchesInventory(result.copy, page)) {
                setChanged(true);
                const restored = { ...removed.copy, ...result.copy, idempotencyKey: crypto.randomUUID() };
                setCopies((current) => {
                  const list = current.filter((item) => item.id !== restored.id);
                  list.splice(Math.max(0, removed.position), 0, restored);
                  return list;
                });
              }
              // A newer same-page deletion keeps its own Undo when this restore finishes later.
              if (currentPage('copy.update') && latestRemoval.current === removed) {
                if (focusedUndo) restoreFocus.current = { control: focusedUndo, copyId: removed.copy.id };
                latestRemoval.current = null;
                setRemoved(null);
              }
              return true;
            } catch {
              if (!currentPage('copy.update')) return false;
              return false;
            }
          }}
        />
      ) : null}
      {editing !== undefined ? (
        <CopyForm
          key={`${editorKey}:${detailState}`}
          originating={{
            viewer: originating?.viewer,
            isCurrent: currentEditor,
            headers: (operation) =>
              currentEditor(operation) ? (originating ? originating.headers(operation) : csrfHeaders()) : null,
            readDetail: (id) => (originating ? originating.readDetail(id) : readCopyDetail({ data: { id } })),
            readSubject: (id) => (originating ? originating.readSubject(id) : readCopySubject({ data: id })),
          }}
          finalFocus={editorReturn}
          openLoan={editing && loans.forCopy(editing.id) ? true : undefined}
          detailState={detailState}
          inventoryDenied={page.inventoryState === 'forbidden'}
          inspectionRetired={retiredInspection.current === editorKey}
          onRetryDetail={editing ? () => void inspect(editing) : undefined}
          {...(editing ? { copy: editing } : {})}
          profile={editing ? undefined : page.profile}
          subjectId={page.subjectId}
          selectedSubject={selectedSubject}
          addKey={addKey}
          onClose={closeEditor}
          onKey={(key) => {
            if (currentEditor()) setAddKey(key);
          }}
          onCreated={(copy, matchesRequestedSubject) => {
            if (!currentEditor()) return;
            if (page.subjectId && !matchesRequestedSubject) {
              setSavedOutsideEdition(true);
              return;
            }
            setSavedId(copy.id);
            if (page.inventoryState !== 'forbidden' && matchesInventory(copy, page)) {
              setChanged(true);
              setCopies((current) => [
                ...current,
                {
                  ...copy,
                  subject: copy.subject ?? current.find((item) => item.subject?.id === page.subjectId)?.subject ?? null,
                  idempotencyKey: crypto.randomUUID(),
                },
              ]);
            }
          }}
          onSaved={(next) => {
            if (currentEditor('copy.update') && page.inventoryState !== 'forbidden') {
              setSavedId(next.id);
              replaceCopyInInventory(next);
            }
          }}
          onReviewed={(next) => {
            if (currentEditor('copy.get')) replaceCopyInInventory(next);
          }}
          onRemoved={(id, result, deadline) => {
            if (!currentEditor('copy.delete')) return;
            if (page.inventoryState !== 'forbidden') setChanged(true);
            const copy = copies.find((item) => item.id === id) ?? (editing?.id === id ? editing : undefined);
            if (copy) {
              latestRemoval.current = { position: copies.indexOf(copy), copy, result, deadline };
              setRemoved(latestRemoval.current);
            }
            setCopies((current) => current.filter((item) => item.id !== id));
          }}
        />
      ) : null}
    </div>
  );
}

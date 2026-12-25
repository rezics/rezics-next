import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ResourceDetails } from '../../resource-details';
import { FormFields } from '@rezics/ui/form-layout';
import { ArrowRight, LoaderCircle, Plus } from 'lucide-react';
import { CreateSubjectChoices } from './create-subject-choices';
import { CreateSubjectActions } from './create-subject-layout';
import { useSpecialistLanguageAddFocus } from './specialist-language-add-focus';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { CreateSubjectLifetime, CreateSubjectProfileDraft, hasInitialDraft } from './create-subject-lifetime';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { readWithin } from '../../kernel/read-deadline';
import { PageHeading } from '../../shell/page-heading';
import { DefinitionGuideLink } from './definition-guide-view';
import { DefinitionMeaning } from './definition-meaning';
import type { ReactNode } from 'react';
import type { InitialSubject } from './create-subject';
import type { Violation } from '@rezics/definitions/validate';
import { TypeDirectoryPicker } from './type-directory-picker';
import {
  identityIntentKey,
  isAllowedCreateAuthority,
  observedCreateAuthority,
  type CreateAuthority,
  type IdentityIntakeInput,
  type readIdentityIntake,
} from './identity-intake';
import { CreateAuthorityStatus, IdentityIntakePanel } from './identity-intake-view';
import { createSubjectControls, createSubjectGuidance } from './create-subject-guidance';
import type { EditCreateTerm } from './create-terms-review';
import {
  GenericCreateFactsWorkspace,
  GenericCreateReview,
  genericCreateFactPointers,
} from './generic-create-facts-view';
import {
  initialTerms,
  type CreateAcknowledgement,
  type CreateFailure,
  type CreateResult,
  type CreateSubjectCommand,
  type CreateTransport,
  type CreateType,
  type DeferredCreateResult,
  type TermDraft,
} from './create-subject';
import {
  type GenericCreateFact,
  type GenericCreateDescriptor,
  genericCreateDescriptor,
  genericCreateSpecializedPath,
  prepareGenericCreate,
  refreshGenericCreateFacts,
} from './generic-create-facts';

type Session = 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
type Created = Extract<CreateResult, { ok: true }>;
export type CreateFormTransport = Omit<CreateTransport, 'submit'> & {
  submit: (command: CreateSubjectCommand) => Promise<CreateResult | DeferredCreateResult>;
};
// A dropped response stream can leave the decoded reader promise pending.
const createdReaderFrameTimeout = 10_000;
type CreationTarget = { id: string; label?: string; labelId?: string };
type CreateItemReview = {
  item: InitialSubject;
  fingerprint: string;
  stale: boolean;
  descriptor?: GenericCreateDescriptor;
  factTargets?: Record<string, string>;
  facts?: GenericCreateFact[];
};

function isConnectedVisible(element: HTMLElement | null): element is HTMLElement {
  if (!element || !element.isConnected || element.closest('[hidden]')) return false;
  const view = element.ownerDocument.defaultView;
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    if (current.hidden) return false;
    const style = view?.getComputedStyle(current);
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'))
      return false;
    if (style && Number(style.opacity) === 0) return false;
  }
  return element.getClientRects().length > 0;
}

/** Read the producer's current label after commit; no property meaning is inferred from an endpoint or ID. */
function CreationCorrection({
  id,
  label,
  labelId,
  pointer,
  locale,
}: {
  id: string | undefined;
  label: string | undefined;
  labelId: string | undefined;
  pointer: string;
  locale: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [current, setCurrent] = useState({ label: '', language: undefined as string | undefined, available: false });
  useLayoutEffect(() => {
    const form = ref.current?.closest('form');
    const target = id ? ref.current?.ownerDocument.getElementById(id) : undefined;
    const mapped = !!target && !!form?.contains(target);
    const available = mapped && !target.closest('[hidden]');
    const labelledBy = mapped ? (labelId ?? target.getAttribute('aria-labelledby'))?.split(/\s+/) : undefined;
    const heading = mapped ? target.querySelector<HTMLElement>(':scope > legend, :scope > h2, :scope > h3') : undefined;
    const labels = mapped && 'labels' in target ? (target as HTMLInputElement).labels : undefined;
    const source = labelledBy
      ?.map((key) => target!.ownerDocument.getElementById(key))
      .filter((node) => node && form?.contains(node));
    const named =
      label?.trim() ||
      source
        ?.map((node) => node!.textContent)
        .join(' ')
        .trim() ||
      (mapped ? target.getAttribute('aria-label')?.trim() : '') ||
      (labels
        ? Array.from(labels, (node) => node.textContent)
            .join(' ')
            .trim()
        : '') ||
      heading?.textContent?.trim() ||
      '';
    const property = pointer.startsWith('/statements/')
      ? pointer.split('/')[2]?.replaceAll('~1', '/').replaceAll('~0', '~')
      : undefined;
    const text = named === id || named === pointer || named === property ? '' : named;
    const language = label
      ? undefined
      : ((source?.[0] ?? labels?.[0] ?? heading ?? target)?.closest('[lang]')?.getAttribute('lang') ?? undefined);
    if (text !== current.label || language !== current.language || available !== current.available)
      setCurrent({ label: text, language, available });
  });
  return (
    <span ref={ref}>
      {current.available ? (
        <a
          className="inline-flex max-w-full items-center whitespace-normal underline [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          href={`#${encodeURIComponent(id ?? '')}`}
          lang={current.label ? current.language : locale}
          onClick={(event) => {
            const target = id ? event.currentTarget.ownerDocument.getElementById(id) : null;
            if (!target || !event.currentTarget.closest('form')?.contains(target)) return;
            // Profile mappings can point to a named field group rather than its inner input.
            for (let parent = target.parentElement; parent; parent = parent.parentElement)
              if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
            const focus = target.matches('input, select, textarea, button')
              ? target
              : target.querySelector<HTMLElement>(
                  'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
                );
            if (focus) {
              event.preventDefault();
              focus.focus({ preventScroll: true });
              focus.scrollIntoView({ block: 'center' });
            } else {
              target.setAttribute('tabindex', '-1');
              target.focus();
            }
          }}
        >
          {current.label || m.catalogue_creation_field_unknown({}, { locale: locale as never })}
        </a>
      ) : (
        <span lang={current.label ? current.language : locale}>
          {current.label || m.catalogue_creation_field_unknown({}, { locale: locale as never })}
        </span>
      )}
    </span>
  );
}

/** The same small initial-terms form is used by the route and its request-backed stories. */
export const CreateSubjectForm = catalogueEditor(CreateSubjectFormLive);

function CreateSubjectFormLive({
  locale,
  session,
  transport,
  onNavigate,
  profile,
  readyReceipt,
  onAcknowledged,
  onCreated,
  navigation,
  typeAdmission,
  identityIntake,
  restoredAcknowledgementId,
  recoveryOnly = false,
}: {
  readyReceipt?: { id: string; content: (href: string) => ReactNode };
  profile?: {
    title: string;
    scope: string;
    hideHeading?: boolean;
    // A family can retain private draft metadata while retiring its current reference reading.
    metadata?: { ready: boolean; pending: boolean; failure: ReactNode; types: CreateType[] };
    refreshMetadata?: () => void;
    readOnlyType?: boolean;
    control?: (pointer: string, type: string) => string | CreationTarget | undefined;
    errorLabel?: (id: string) => string | undefined;
    type?: string;
    intro?: string;
    href?: string;
    /** A feature may keep each exact Type's private term draft separately. */
    retainTypeDrafts?: boolean;
    /** A short, explicit choice between released kinds before entering a title. */
    titleChoices?: {
      question: string;
      choice: (type: string) => { label: string; hint: string; href: string };
      more: ReactNode;
      lookup: (type: string, title: string) => ReactNode;
    };
    afterCreation?: (id: string, item: InitialSubject) => ReactNode;
    initialLanguage?: string;
    onTypeDraftChange?: (type: string, hasTerms: boolean) => void;
    onDiscardType?: (type: string) => void;
    canEditType?: (type: string) => boolean;
    canCreateType?: (type: string) => boolean;
    reviewRevision?: string;
    labelLanguage?: (type: string) => string | undefined;
    descriptionLanguage?: (type: string) => string | undefined;
    identitySearch?: boolean;
    releaseDigest?: string;
    /** A supplied parent can be checked before naming a new related subject. */
    beforeTerms?:
      | {
          dirty: boolean;
          render: (disabled: boolean, invalidate: () => void) => ReactNode;
        }
      | undefined;
    fields: (
      type: string,
      disabled: boolean,
      canEdit: () => boolean,
      invalidate?: () => void,
      discardTypeDraft?: () => void,
    ) => ReactNode;
    prepare: (item: InitialSubject) => { item: InitialSubject; errors: Violation[] };
    /** Opt-in whole-item review before sealing. Default callers skip this and submit immediately. */
    review?: (state: { item: InitialSubject; stale: boolean; editTerm: EditCreateTerm }) => ReactNode;
  };
  locale: string;
  session: Session;
  transport: CreateFormTransport;
  onNavigate: ((href: string) => void) | null;
  onAcknowledged?: (id: string) => void;
  onCreated?: (result: Created) => void;
  /** A containing workspace composes creation state into its shared departure decision. */
  navigation?: (state: Parameters<typeof CreateSubjectLifetime>[0]) => ReactNode;
  typeAdmission?: {
    offered?: readonly CreateType[];
    unavailable?: readonly string[];
    admitType?: (type: CreateType) => boolean;
  };
  identityIntake?: { viewerKey: string; viewerState: Session; read?: typeof readIdentityIntake };
  /** Restore only a known native acknowledgement; its reader state is always retried separately. */
  restoredAcknowledgementId?: string;
  /** Render the shared exact-ID recovery panel without loading creation definitions or controls. */
  recoveryOnly?: boolean;
}) {
  const lifetime = useEditorLifetime();
  const options = { locale: locale as never };
  const client = useQueryClient();
  const focusAddedLanguage = useSpecialistLanguageAddFocus();
  const directoryMode = !profile && !!transport.typeDirectory;
  const directDirectory = directoryMode && !typeAdmission;
  const usesDefinitions = !recoveryOnly && !directoryMode && !!transport.definitions;
  const queryKey = ['catalogue-create', 'definitions', locale, String(lifetime.generation)];
  if (profile) queryKey.push(profile.scope);
  async function loadDefinitions(refresh = false) {
    if (!transport.definitions) throw new Error('Creation definitions unavailable');
    const result = await transport.definitions(refresh);
    // A failed reload must not replace the last usable choices or unmount the draft's controls.
    if (!result.ok) throw new Error('Creation definitions unavailable');
    return result;
  }
  // Definitions and the route's session read start independently.
  const definitions = useQuery({ queryKey, queryFn: () => loadDefinitions(), enabled: usesDefinitions, retry: false });
  const eligibilityKey = ['catalogue-create', 'eligibility', locale, String(lifetime.generation), session];
  const eligibilityQuery = useQuery({
    queryKey: eligibilityKey,
    queryFn: async () => {
      if (session === 'signed-out') return { state: 'guest' } satisfies CreateAuthority;
      if (!transport.eligibility) return { state: 'unknown', reason: 'unavailable' } satisfies CreateAuthority;
      return observedCreateAuthority(await transport.eligibility());
    },
    enabled: !recoveryOnly && !!transport.eligibility && session !== 'unknown',
    retry: false,
    staleTime: 0,
  });
  const observedAuthority: CreateAuthority | null = !transport.eligibility
    ? null
    : session === 'signed-out'
      ? { state: 'guest' }
      : session === 'unknown'
        ? null
        : eligibilityQuery.data
          ? observedCreateAuthority(eligibilityQuery.data)
          : eligibilityQuery.isError
            ? { state: 'unknown', reason: 'unavailable' }
            : null;
  async function refreshCreateEligibility(): Promise<CreateAuthority> {
    if (!transport.eligibility) return { state: 'unknown', reason: 'unavailable' };
    if (session === 'signed-out') return { state: 'guest' };
    try {
      return observedCreateAuthority(
        await client.fetchQuery({
          queryKey: eligibilityKey,
          queryFn: () => transport.eligibility!(),
          staleTime: 0,
          retry: false,
        }),
      );
    } catch {
      const next: CreateAuthority = { state: 'unknown', reason: 'unavailable' };
      client.setQueryData(eligibilityKey, next);
      return next;
    }
  }
  async function reloadDefinitions() {
    if (!usesDefinitions) return;
    await client
      .fetchQuery({ queryKey, queryFn: () => loadDefinitions(true), retry: false, staleTime: 0 })
      .catch(() => undefined);
  }
  const boundConcept = !!typeAdmission && profile?.scope === 'concept-create';
  const soleConcept =
    boundConcept && profile.metadata?.ready && profile.metadata.types.length === 1
      ? profile.metadata.types[0]?.id
      : undefined;
  const [type, setType] = useState(profile?.type ?? soleConcept ?? '');
  const [directoryType, setDirectoryType] = useState<CreateType | null>(null);
  const [directoryPending, setDirectoryPending] = useState(false);
  const [directoryDescriptorState, setDirectoryDescriptorState] = useState<
    'idle' | 'reading' | 'current' | 'missing' | 'unavailable' | 'unadmitted'
  >('idle');
  const [directoryCheckError, setDirectoryCheckError] = useState<'missing' | 'unavailable' | 'unadmitted' | null>(null);
  const [directoryRefreshToken, setDirectoryRefreshToken] = useState(0);
  const [rows, setRows] = useState<TermDraft[]>([
    { language: profile?.initialLanguage ?? (identityIntake ? '' : locale), label: '', description: '', aliases: '' },
  ]);
  const [identityRevision, setIdentityRevision] = useState(0);
  const [identityConfirmation, setIdentityConfirmation] = useState<{ key: string; unverified: boolean } | null>(null);
  const rowsRef = useRef(rows);
  const form = useRef<HTMLFormElement>(null);
  rowsRef.current = rows;
  const typeRows = useRef(new Map<string, TermDraft[]>());
  const [genericFactsByType, setGenericFactsByType] = useState<Record<string, GenericCreateFact[]>>({});
  const [failure, setFailure] = useState<CreateFailure>();
  // Capture profile addresses at rejection, before row deletion or Type changes can shift native indices.
  const targets = useRef(new Map<string, CreationTarget>());
  const genericFactTargets = useRef<Record<string, string>>({});
  function reject(result: CreateFailure) {
    targets.current = new Map();
    const genericTargets = genericCreateFactPointers(result.errors ?? [], genericFactTargets.current);
    for (const error of result.errors ?? []) {
      const target = profile?.control?.(error.pointer, type) ?? genericTargets[error.pointer];
      if (target) targets.current.set(error.pointer, typeof target === 'string' ? { id: target } : target);
    }
    setFailure(result);
  }
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<CreateAcknowledgement | Created | undefined>(() =>
    restoredAcknowledgementId
      ? { ok: true, id: restoredAcknowledgementId, reader: { state: 'unavailable' } }
      : undefined,
  );
  const createdReader = created && 'reader' in created ? created.reader : undefined;
  const [itemReview, setItemReview] = useState<CreateItemReview>();
  const confirmed = useRef(!!restoredAcknowledgementId);
  function invalidateReview() {
    setItemReview((current) => (current && !current.stale ? { ...current, stale: true } : current));
  }
  const [profileDirty, setProfileDirty] = useState(false);
  const article = useRef<HTMLElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const reviewStart = useRef<HTMLDivElement>(null);
  const outcomeIntent = useRef<{ owner: object; opener: HTMLElement } | null>(null);
  const keyboardActivation = useRef<{ owner: object; opener: HTMLElement } | null>(null);
  function retireOutcomeIntent() {
    outcomeIntent.current = null;
  }
  function beginOutcomeIntent(opener: HTMLElement) {
    const intent = { owner: lifetime, opener };
    outcomeIntent.current = intent;
    return intent;
  }
  function navigateTo(href: string) {
    retireOutcomeIntent();
    keyboardActivation.current = null;
    onNavigate?.(href);
  }
  function showCreatedReader(result: Created) {
    setCreated(result);
    onCreated?.(result);
    if (onNavigate && result.reader.state === 'ready') navigateTo(result.reader.href);
  }
  useLayoutEffect(() => {
    outcomeIntent.current = null;
    keyboardActivation.current = null;
    const document = article.current?.ownerDocument;
    if (!document) return;
    const clear = () => {
      outcomeIntent.current = null;
      keyboardActivation.current = null;
    };
    const focusMoved = (event: FocusEvent) => {
      const target = event.target;
      if (target === document.body || target === document.documentElement) return;
      const intent = outcomeIntent.current;
      if (intent && target !== intent.opener) outcomeIntent.current = null;
    };
    const keyMoved = (event: KeyboardEvent) => {
      keyboardActivation.current = null;
      if (event.key === 'Tab') outcomeIntent.current = null;
    };
    const window = document.defaultView;
    document.addEventListener('focusin', focusMoved, true);
    document.addEventListener('pointerdown', clear, true);
    document.addEventListener('pointermove', clear, true);
    document.addEventListener('keydown', keyMoved, true);
    window?.addEventListener('blur', clear);
    return () => {
      outcomeIntent.current = null;
      keyboardActivation.current = null;
      document.removeEventListener('focusin', focusMoved, true);
      document.removeEventListener('pointerdown', clear, true);
      document.removeEventListener('pointermove', clear, true);
      document.removeEventListener('keydown', keyMoved, true);
      window?.removeEventListener('blur', clear);
    };
  }, [identityIntake?.viewerKey, lifetime, locale, profile?.scope, restoredAcknowledgementId]);
  useLayoutEffect(() => {
    const intent = outcomeIntent.current;
    if (!intent || busy) return;
    const freshReview = !created && !failure && itemReview && !itemReview.stale && reviewStart.current;
    if (!created && !failure && !freshReview) return;
    outcomeIntent.current = null;
    keyboardActivation.current = null;
    if (intent.owner !== lifetime || !lifetime.active()) return;
    const target = freshReview || outcome.current;
    if (!isConnectedVisible(target)) return;
    const document = target.ownerDocument;
    const active = document.activeElement;
    const openerAvailable = isConnectedVisible(intent.opener) && !intent.opener.matches(':disabled');
    const openerStillFocused = active === intent.opener && openerAvailable;
    const focusIsVacant = !active || active === document.body || active === document.documentElement;
    if (freshReview && (openerStillFocused || focusIsVacant)) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    } else if (!openerStillFocused && (focusIsVacant || !openerAvailable)) target.focus();
  }, [busy, created, failure, itemReview, lifetime]);
  const running = useRef(false);
  const unresolvedDelivery = useRef(false);
  const request = useRef<CreateSubjectCommand | null>(null);
  const types = (profile?.metadata?.types ?? (definitions.data?.ok ? definitions.data.types : [])).filter(
    (entry) => !profile?.type || entry.id === profile.type,
  );
  const selectedType = directoryMode ? directoryType : types.find((entry) => entry.id === type);
  const genericDescriptor = directoryMode ? genericCreateDescriptor(directoryType) : undefined;
  const genericFacts = directoryMode && directoryType ? (genericFactsByType[directoryType.id] ?? []) : [];
  const specializedCreatePath =
    directoryMode && directoryType ? genericCreateSpecializedPath(directoryType) : undefined;
  const selectedTypeName = selectedType?.label.trim();
  const showWorkHint =
    directoryMode &&
    (directoryType?.id === 'schema:CreativeWork' ||
      directoryType?.id === 'bf:Instance' ||
      directoryType?.id === 'schema:Book');
  const hasTypeName = !!selectedTypeName && selectedTypeName !== type;
  const uncertain = (failure?.reason === 'unavailable' && request.current !== null) || unresolvedDelivery.current;
  const locked = busy || uncertain || failure?.reason === 'conflict';
  const disabled = locked || session !== 'signed-in';
  const eligibilityBlocksNewCreate =
    !!transport.eligibility && !request.current && !isAllowedCreateAuthority(observedAuthority);
  const errors = failure?.errors ?? [];
  const readOnlyType = (!!profile?.type && profile.readOnlyType) || (!!soleConcept && type === soleConcept);
  const hasDraft = !!type || rows.some((row) => !!(row.label || row.description || row.aliases));
  const identityReleaseDigest = directoryType?.releaseDigest ?? profile?.releaseDigest;
  const identityTypeId = directoryType?.id ?? type;
  const directIdentityIntake =
    !!identityIntake &&
    !!identityReleaseDigest &&
    !!identityTypeId &&
    ((directoryMode && !specializedCreatePath) || !!profile?.identitySearch);
  const identityInput: IdentityIntakeInput | null =
    directIdentityIntake && identityTypeId && identityReleaseDigest
      ? {
          q: rows[0]?.label ?? '',
          language: rows[0]?.language ?? '',
          typeId: identityTypeId,
          releaseDigest: identityReleaseDigest,
          locale,
        }
      : null;
  const identityKey = identityIntentKey(identityInput, identityRevision, identityIntake?.viewerKey ?? '');
  const identityConfirmed = !directIdentityIntake || (!!identityKey && identityConfirmation?.key === identityKey);
  const draftDisabled = directIdentityIntake ? locked : disabled;
  const choiceId = useId();
  const titleChoices = profile?.titleChoices;
  const showDraft = directoryMode
    ? !!directoryType && !specializedCreatePath
    : (!boundConcept && !titleChoices) || !!type;
  const reviewsItem = directoryMode || !!profile?.review;
  const needsReview = reviewsItem && (!itemReview || itemReview.stale);
  // An implicit Enter from a field can request review, never a write or replay.
  const explicitConfirmation = uncertain || (reviewsItem && !needsReview);
  // Retrying an uncertain command needs its original identity, even while definitions are unavailable.
  const definitionsFailed =
    !directoryMode && ((usesDefinitions && definitions.isError) || profile?.metadata?.ready === false);
  const hasCurrentType = directoryMode
    ? directoryType?.id === type
    : profile?.canCreateType
      ? profile.canCreateType(type)
      : types.some((entry) => entry.id === type);
  const definitionsBlocked =
    !request.current &&
    (!!profile?.metadata?.pending ||
      (directoryMode
        ? directoryPending ||
          (!!type && !hasCurrentType) ||
          (!!directoryType && (directoryDescriptorState !== 'current' || !genericDescriptor)) ||
          !!specializedCreatePath
        : definitionsFailed ||
          definitions.isFetching ||
          types.length === 0 ||
          (!!type && !!profile?.canCreateType && !hasCurrentType)));
  // Profile callbacks share this form's workspace and command lock, including before busy renders.
  const typeEditable = !profile?.metadata?.pending && (!profile?.canEditType || profile.canEditType(type));
  const profileEditable =
    !draftDisabled && !definitionsBlocked && !profile?.metadata?.pending && typeEditable && !!selectedType && !created;
  const currentEdit = useRef<object | null>(null);
  const edit = useMemo(() => {
    const token = {};
    return {
      token,
      active: () =>
        currentEdit.current === token &&
        lifetime.active() &&
        profileEditable &&
        !running.current &&
        !request.current &&
        !confirmed.current,
    };
  }, [type, session, profileEditable, lifetime]);
  currentEdit.current = edit.token;
  useLayoutEffect(() => {
    currentEdit.current = edit.token;
    return () => {
      currentEdit.current = null;
    };
  }, [edit]);
  const termControl = createSubjectControls(rows);
  const editTerm: EditCreateTerm = (language, field) => {
    if (draftDisabled || !typeEditable) return undefined;
    const matchingRows = rows.flatMap((row, index) => (row.language.trim() === language ? [index] : []));
    if (matchingRows.length !== 1) return undefined;
    return () => {
      if (!lifetime.active()) return;
      const input = form.current?.querySelector<HTMLElement>(`#create-${field}-${matchingRows[0]}:enabled`);
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: 'center' });
    };
  };
  function updateGenericFacts(updateFacts: (facts: GenericCreateFact[]) => GenericCreateFact[]) {
    const typeId = directoryType?.id;
    if (!typeId) return;
    setGenericFactsByType((current) => {
      const facts = updateFacts(current[typeId] ?? []);
      const next = { ...current };
      if (facts.length) next[typeId] = facts;
      else delete next[typeId];
      return next;
    });
    setFailure(undefined);
    invalidateReview();
  }
  const control = (pointer: string) => targets.current.get(pointer)?.id || termControl(pointer);
  const corrections = new Map<
    string,
    { id: string | undefined; target: CreationTarget | undefined; errors: Violation[] }
  >();
  for (const error of errors) {
    const id = control(error.pointer);
    const key = id ? `control:${id}` : `pointer:${error.pointer}`;
    const group = corrections.get(key) ?? {
      id,
      target: targets.current.get(error.pointer),
      errors: [] as Violation[],
    };
    group.errors.push(error);
    corrections.set(key, group);
  }
  const invalid = (id: string) => corrections.has(`control:${id}`);
  function guidance(id: string, field: keyof TermDraft | 'type', index?: number) {
    return [
      ...new Set(
        (corrections.get(`control:${id}`)?.errors ?? []).map((error) =>
          targets.current.has(error.pointer)
            ? m.catalogue_create_invalid_field({}, options)
            : createSubjectGuidance(error, field, { type, rows, index: index ?? 0, title: !!titleChoices }, locale),
        ),
      ),
    ].join(' ');
  }

  function hasTermInput(next: readonly TermDraft[]) {
    return next.some((row) => !!(row.language || row.label || row.description || row.aliases));
  }

  function writeRows(next: TermDraft[], ownerType = type) {
    rowsRef.current = next;
    setRows(next);
    if (profile?.retainTypeDrafts) profile.onTypeDraftChange?.(ownerType, hasTermInput(next));
  }

  function retireIdentityConfirmation() {
    if (!identityIntake) return;
    setIdentityRevision((revision) => revision + 1);
    setIdentityConfirmation(null);
  }

  function changeType(nextType: string) {
    if (nextType === type) return;
    retireIdentityConfirmation();
    currentEdit.current = null;
    if (profile?.retainTypeDrafts) {
      const current = structuredClone(rowsRef.current);
      if (type) typeRows.current.set(type, current);
      if (type) profile.onTypeDraftChange?.(type, hasTermInput(current));
      const stored = typeRows.current.get(nextType);
      if (stored) writeRows(structuredClone(stored), nextType);
      else if (!type && hasTermInput(current)) {
        typeRows.current.set(nextType, current);
        writeRows(current, nextType);
      } else {
        writeRows([{ language: profile.initialLanguage ?? '', label: '', description: '', aliases: '' }], nextType);
      }
    }
    setType(nextType);
    setFailure(undefined);
    invalidateReview();
  }

  function discardTypeDraft() {
    if (!profile?.retainTypeDrafts) return;
    const discardedType = type;
    typeRows.current.delete(type);
    writeRows([{ language: profile.initialLanguage ?? '', label: '', description: '', aliases: '' }], '');
    setType('');
    profile.onDiscardType?.(discardedType);
    setFailure(undefined);
    invalidateReview();
  }

  function update(index: number, field: keyof TermDraft, value: string) {
    if (index === 0 && (field === 'label' || field === 'language')) retireIdentityConfirmation();
    writeRows(rowsRef.current.map((row, at) => (at === index ? { ...row, [field]: value } : row)));
    setFailure(undefined);
    invalidateReview();
  }

  async function submit(event: FormEvent<HTMLFormElement> | ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!lifetime.active() || (event.type === 'submit' && explicitConfirmation)) return;
    const activation = keyboardActivation.current;
    keyboardActivation.current = null;
    if (
      running.current ||
      !showDraft ||
      session !== 'signed-in' ||
      confirmed.current ||
      failure?.reason === 'conflict' ||
      definitionsBlocked ||
      (directIdentityIntake && (!identityKey || identityConfirmation?.key !== identityKey))
    )
      return;
    retireOutcomeIntent();
    const submitter =
      event.type === 'click' ? event.currentTarget : (event.nativeEvent as SubmitEvent | undefined)?.submitter;
    const intent =
      activation?.owner === lifetime
        ? beginOutcomeIntent(activation.opener)
        : (needsReview || explicitConfirmation) && submitter instanceof HTMLElement
          ? beginOutcomeIntent(submitter)
          : null;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setDirectoryCheckError(null);
    let postStarted = false;
    let outcomeCommitted = false;
    try {
      if (!request.current) {
        const draft = initialTerms(type, rows);
        let currentDescriptor: GenericCreateDescriptor | undefined;
        if (directoryMode) {
          const selected = directoryType;
          if (!selected || !transport.typeDirectory) {
            outcomeCommitted = true;
            reject({ ok: false, reason: 'invalid', errors: [{ pointer: '/type', code: 'required' }] });
            return;
          }
          let result;
          try {
            result = await transport.typeDirectory.descriptor(selected.id);
          } catch {
            setDirectoryCheckError('unavailable');
            return;
          }
          if (!lifetime.active()) return;
          if (!result.ok) {
            setDirectoryCheckError(result.reason);
            return;
          }
          if (result.type.id !== selected.id) {
            setDirectoryCheckError('unavailable');
            return;
          }
          if (typeAdmission?.admitType && !typeAdmission.admitType(result.type)) {
            setDirectoryCheckError('unadmitted');
            return;
          }
          currentDescriptor = genericCreateDescriptor(result.type);
          if (!currentDescriptor) {
            setDirectoryCheckError('unavailable');
            return;
          }
          if (genericCreateSpecializedPath(currentDescriptor)) {
            setDirectoryType(result.type);
            setDirectoryDescriptorState('current');
            return;
          }
          const changed = selected.releaseDigest !== currentDescriptor.releaseDigest;
          setDirectoryType(result.type);
          setDirectoryDescriptorState('current');
          if (changed) {
            setGenericFactsByType((current) => {
              const facts = refreshGenericCreateFacts(current[selected.id] ?? [], currentDescriptor!);
              return facts.length ? { ...current, [selected.id]: facts } : current;
            });
            invalidateReview();
            return;
          }
          const prepared = prepareGenericCreate(type, rows, genericFacts, currentDescriptor);
          draft.item = prepared.item;
          draft.errors = prepared.errors;
          genericFactTargets.current = prepared.factTargets;
        } else if (profile) {
          const prepared = profile.prepare(draft.item);
          draft.item = prepared.item;
          draft.errors.push(...prepared.errors);
        }
        if (!hasCurrentType) draft.errors.push({ pointer: '/type', code: 'unsupported' });
        if (draft.errors.length) {
          outcomeCommitted = true;
          reject({ ok: false, reason: 'invalid', errors: draft.errors });
          return;
        }
        if (directoryMode || profile?.review) {
          const fingerprint = JSON.stringify(
            directoryMode ? [currentDescriptor?.releaseDigest, draft.item] : [draft.item, profile?.reviewRevision],
          );
          if (!itemReview || itemReview.stale || itemReview.fingerprint !== fingerprint) {
            outcomeCommitted = true;
            setItemReview({
              item: structuredClone(draft.item),
              fingerprint,
              stale: false,
              ...(currentDescriptor
                ? {
                    descriptor: currentDescriptor,
                    factTargets: { ...genericFactTargets.current },
                    facts: structuredClone(genericFacts),
                  }
                : {}),
            });
            return;
          }
        }
        if (transport.eligibility) {
          const current = await refreshCreateEligibility();
          if (!lifetime.active()) return;
          if (!isAllowedCreateAuthority(current)) return;
        }
        request.current = { item: structuredClone(draft.item), key: crypto.randomUUID() };
      }
      if (!request.current) return;
      postStarted = true;
      const result = await transport.submit(request.current);
      if (!lifetime.active()) return;
      if (result.ok) {
        outcomeCommitted = true;
        confirmed.current = true;
        const { reader, ...acknowledgement } = result;
        setCreated(acknowledgement);
        onAcknowledged?.(acknowledgement.id);
        if ('then' in reader) {
          setBusy(false);
          const current = await readWithin(() => reader, undefined, createdReaderFrameTimeout).catch(() => ({
            state: 'unavailable' as const,
          }));
          if (lifetime.active()) showCreatedReader({ ...acknowledgement, reader: current });
        } else showCreatedReader({ ...acknowledgement, reader });
      } else {
        outcomeCommitted = true;
        reject(result);
        if (result.reason === 'unavailable') unresolvedDelivery.current = true;
        // Uncertain delivery and key conflicts retain the exact frozen command. Never silently create a second identity.
        if (!unresolvedDelivery.current && result.reason !== 'unavailable' && result.reason !== 'conflict') {
          request.current = null;
          invalidateReview();
        }
        if (result.refreshDefinitions) {
          if (directoryMode && directoryType) {
            setDirectoryPending(true);
            setDirectoryRefreshToken((token) => token + 1);
          } else if (profile?.refreshMetadata) await profile.refreshMetadata();
          else await reloadDefinitions();
        }
      }
    } catch {
      if (!lifetime.active()) return;
      if (postStarted && !confirmed.current) {
        outcomeCommitted = true;
        unresolvedDelivery.current = true;
        setFailure({ ok: false, reason: 'unavailable' });
      } else if (!postStarted) setDirectoryCheckError('unavailable');
    } finally {
      if (!outcomeCommitted && intent && outcomeIntent.current === intent) outcomeIntent.current = null;
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }

  async function openCreated(keyboard: boolean, opener: HTMLElement) {
    if (!lifetime.active()) return;
    if (!created || running.current) return;
    retireOutcomeIntent();
    const intent = keyboard ? beginOutcomeIntent(opener) : null;
    running.current = true;
    setBusy(true);
    let outcomeCommitted = false;
    try {
      const reader = await transport.read(created.id);
      if (!lifetime.active()) return;
      outcomeCommitted = true;
      showCreatedReader({ ...created, reader });
    } catch {
      if (!lifetime.active()) return;
      outcomeCommitted = true;
      setCreated({ ...created, reader: { state: 'unavailable' } });
    } finally {
      if (!outcomeCommitted && intent && outcomeIntent.current === intent) outcomeIntent.current = null;
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }

  const departure = {
    locale,
    dirty:
      profileDirty ||
      !!profile?.beforeTerms?.dirty ||
      Object.values(genericFactsByType).some((facts) => facts.length > 0) ||
      hasInitialDraft(type, profile?.type ?? soleConcept ?? '', rows),
    pending: !created && request.current !== null,
    confirmed: !!created,
    isActive: () => lifetime.active() && !confirmed.current,
  };
  const typeGuide = (
    <DefinitionGuideLink
      locale={locale}
      address={{
        type,
        returnTo: typeAdmission
          ? undefined
          : profile
            ? profile.href
            : specializedCreatePath
              ? `/${locale}${specializedCreatePath}`
              : `/${locale}/catalogue/new`,
      }}
    />
  );
  const typeMeaning = type ? (
    <DefinitionMeaning
      text={selectedType?.description}
      language={profile?.descriptionLanguage?.(type) ?? selectedType?.descriptionLanguage}
      locale={locale}
    />
  ) : null;
  const typeDetails = type ? (
    <ResourceDetails label={m.catalogue_creation_technical_details({}, options)} locale={locale}>
      {(boundConcept || titleChoices) && typeMeaning}
      <dl className="flex min-w-0 flex-col gap-1 py-2">
        <dt>{m.catalogue_creation_type_id({}, options)}</dt>
        <dd>
          <code className="select-all break-all">{type}</code>
        </dd>
      </dl>
      {titleChoices && typeGuide}
    </ResourceDetails>
  ) : null;
  const showAuthorityByAction = !!itemReview && !needsReview && !uncertain && !!titleChoices;
  const authorityStatus =
    transport.eligibility && !directIdentityIntake && !created ? (
      <div className={titleChoices && observedAuthority?.state === 'allowed' ? 'sr-only' : undefined}>
        <CreateAuthorityStatus
          locale={locale}
          authority={observedAuthority}
          href={profile?.href ?? `/${locale}/catalogue/new`}
          {...(eligibilityQuery.isPending || eligibilityQuery.isFetching ? { pending: true } : {})}
          onRetry={() => {
            void refreshCreateEligibility();
          }}
        />
      </div>
    ) : null;
  const receipt =
    created && createdReader?.state === 'ready' && readyReceipt?.id === created.id
      ? readyReceipt.content(createdReader.href)
      : null;
  return (
    <article
      ref={article}
      className="mx-auto min-w-0 w-full max-w-3xl space-y-5 text-foreground [overflow-wrap:anywhere] sm:space-y-6"
    >
      {navigation ? navigation(departure) : <CreateSubjectLifetime {...departure} />}
      {!profile?.hideHeading && !recoveryOnly && !receipt && (
        <header className="space-y-2">
          <PageHeading>{profile?.title ?? m.catalogue_create_title({}, options)}</PageHeading>
          {!created && (!directDirectory || !directoryType) && (
            <p className="max-w-prose text-pretty text-muted-foreground">
              {profile?.intro ??
                (directDirectory ? m.rw_catalogue_intro({}, options) : m.catalogue_create_intro({}, options))}
            </p>
          )}
        </header>
      )}
      {!showAuthorityByAction && authorityStatus}
      {created ? (
        <section
          ref={outcome}
          tabIndex={-1}
          role="status"
          className={
            receipt
              ? 'space-y-4 focus-visible:outline-2 focus-visible:outline-ring'
              : 'space-y-4 rounded-xl bg-muted/30 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-6'
          }
        >
          {receipt ?? (
            <>
              <p className="font-medium">{m.catalogue_create_created({}, options)}</p>
              {titleChoices && request.current && (
                <p className="text-lg font-semibold">
                  <bdi lang={rows[0]?.language.trim()}>{rows[0]?.label.trim()}</bdi>{' '}
                  <span className="ms-2 text-sm font-normal text-muted-foreground">
                    {titleChoices.choice(request.current.item.type).label}
                  </span>
                </p>
              )}
              <p className="min-w-0 text-sm text-muted-foreground">
                {m.people_profile_created_id({}, options)} <code className="select-all break-all">{created.id}</code>
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {!createdReader ? (
                  <Button className="ui-control" type="button" disabled aria-busy="true">
                    <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
                    {m.catalogue_create_open({}, options)}
                  </Button>
                ) : createdReader.state === 'ready' ? (
                  <a href={createdReader.href} className={buttonVariants({ className: 'ui-control' })}>
                    {m.catalogue_create_open({}, options)}
                  </a>
                ) : (
                  <>
                    <p>
                      {createdReader.state === 'concealed'
                        ? m.catalogue_create_concealed({}, options)
                        : createdReader.state === 'stale'
                          ? m.catalogue_create_reader_stale({}, options)
                          : createdReader.state === 'denied'
                            ? m.catalogue_create_reader_denied({}, options)
                            : m.catalogue_create_reader_unavailable({}, options)}
                    </p>
                    <Button
                      className="ui-control"
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={(event) =>
                        void openCreated(event.detail === 0 && event.nativeEvent.isTrusted, event.currentTarget)
                      }
                    >
                      {m.catalogue_retry_loading_result({}, options)}
                    </Button>
                  </>
                )}
                {request.current && profile?.afterCreation?.(created.id, request.current.item)}
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          {(session === 'unknown' || (usesDefinitions && definitions.isPending)) && (
            <p role="status">{m.catalogue_create_loading({}, options)}</p>
          )}
          {session === 'signed-out' && !transport.eligibility && (
            <p role="status">
              {m.catalogue_create_signed_out({}, options)}{' '}
              <a
                className="underline"
                href={`/auth/sign-in?return_to=${encodeURIComponent(profile?.href ?? `/${locale}/catalogue/new`)}`}
              >
                {m.account_sign_in({}, options)}
              </a>
            </p>
          )}
          {(session === 'unavailable' || definitionsFailed) && (
            <div role="alert" className="space-y-3">
              {profile?.metadata && !profile.metadata.ready ? (
                profile.metadata.failure
              ) : (
                <p>{m.catalogue_create_unavailable({}, options)}</p>
              )}
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={(usesDefinitions && definitions.isFetching) || profile?.metadata?.pending}
                onClick={() => {
                  if (usesDefinitions) void reloadDefinitions();
                  profile?.refreshMetadata?.();
                  void client.invalidateQueries({ queryKey: ['session'] });
                }}
              >
                {definitionsFailed ? m.correction_reload({}, options) : m.erasure_retry_session({}, options)}
              </Button>
            </div>
          )}
          {usesDefinitions && definitions.data?.ok && types.length === 0 && (
            <p role="status">{m.catalogue_create_empty({}, options)}</p>
          )}
          {(directoryMode ||
            (usesDefinitions && definitions.data?.ok && (types.length > 0 || hasDraft)) ||
            (!!profile?.metadata?.ready && (types.length > 0 || hasDraft))) && (
            <form
              ref={form}
              className="min-w-0 space-y-6 sm:space-y-8"
              noValidate
              onKeyDownCapture={(event: ReactKeyboardEvent<HTMLFormElement>) => {
                const target = event.target;
                if (!(target instanceof HTMLElement) || target.closest('form') !== event.currentTarget) return;
                const keyActivatesSubmit = event.key === 'Enter' || event.key === ' ';
                const submitter = target.closest('button[type="submit"], input[type="submit"], input[type="image"]');
                if (submitter && keyActivatesSubmit) {
                  keyboardActivation.current = { owner: lifetime, opener: submitter as HTMLElement };
                  return;
                }
                if (event.key !== 'Enter' || !(target instanceof HTMLInputElement)) return;
                if (['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image', 'hidden'].includes(target.type))
                  return;
                if (
                  directIdentityIntake &&
                  (target.id === 'create-label-0' || target.id === 'create-language-0') &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  keyboardActivation.current = null;
                  const matches = event.currentTarget.querySelector<HTMLButtonElement>(
                    '#create-label-0-matches button',
                  );
                  if (matches && !matches.disabled) {
                    matches.focus();
                    matches.click();
                  } else if (!rows[0]?.label.trim() || !rows[0]?.language.trim()) {
                    document.getElementById(rows[0]?.label.trim() ? 'create-language-0' : 'create-label-0')?.focus();
                  }
                  return;
                }
                keyboardActivation.current = { owner: lifetime, opener: target };
              }}
              onClickCapture={(event: ReactMouseEvent<HTMLFormElement>) => {
                const target = event.target;
                if (!(target instanceof Element)) return;
                const submitter = target.closest('button[type="submit"], input[type="submit"], input[type="image"]');
                if (!submitter || !event.currentTarget.contains(submitter)) return;
                if (event.nativeEvent.detail > 0) {
                  keyboardActivation.current = null;
                  retireOutcomeIntent();
                } else if (!keyboardActivation.current && event.nativeEvent.isTrusted) {
                  keyboardActivation.current = { owner: lifetime, opener: submitter as HTMLElement };
                }
              }}
              onSubmit={(event) => void submit(event)}
              aria-busy={busy}
            >
              <Field
                hidden={!!profile?.type && profile.hideHeading && !readOnlyType}
                data-invalid={invalid('create-type') || undefined}
              >
                {titleChoices ? (
                  <>
                    <div className="flex min-h-11 items-center justify-between gap-2">
                      <p id={choiceId} className="font-medium">
                        {titleChoices.question}
                      </p>
                      {typeDetails}
                    </div>
                    {session === 'signed-out' ? (
                      <div id="create-type" className="grid gap-2 sm:grid-cols-2">
                        {types.map((entry) => {
                          const choice = titleChoices.choice(entry.id);
                          return (
                            <a
                              key={entry.id}
                              className="min-w-0 rounded-xl border p-3 hover:bg-muted/40"
                              href={choice.href}
                            >
                              <span className="font-semibold underline underline-offset-4">{choice.label}</span>
                              <span className="block text-sm text-muted-foreground">{choice.hint}</span>
                            </a>
                          );
                        })}
                      </div>
                    ) : (
                      <RadioGroup
                        id="create-type"
                        aria-labelledby={choiceId}
                        aria-invalid={invalid('create-type')}
                        aria-describedby={invalid('create-type') ? 'create-type-error' : undefined}
                        value={type}
                        onValueChange={(next) => {
                          if (typeof next === 'string') changeType(next);
                        }}
                        disabled={draftDisabled || !!profile?.metadata?.pending}
                        className="gap-2 sm:grid-cols-2"
                      >
                        {types.map((entry) => {
                          const choice = titleChoices.choice(entry.id);
                          const other = entry.id === type ? undefined : typeRows.current.get(entry.id)?.[0];
                          return (
                            <label
                              key={entry.id}
                              className="flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-muted/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                            >
                              <RadioGroupItem
                                value={entry.id}
                                className="mt-0.5"
                                aria-label={choice.label}
                                aria-describedby={`${choiceId}-${entry.id}`}
                              />
                              <span>
                                <span className="block font-semibold">{choice.label}</span>
                                {other?.label.trim() && (
                                  <bdi className="block text-sm" lang={other.language}>
                                    {other.label}
                                  </bdi>
                                )}
                                <span id={`${choiceId}-${entry.id}`} className="block text-sm text-muted-foreground">
                                  {choice.hint}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </RadioGroup>
                    )}
                    {!type && titleChoices.more}
                  </>
                ) : readOnlyType ? (
                  <div
                    id="create-type"
                    tabIndex={-1}
                    aria-labelledby="create-type-label"
                    aria-invalid={invalid('create-type')}
                    aria-describedby={`create-type-help${invalid('create-type') ? ' create-type-error' : ''}`}
                  >
                    <p id="create-type-label" className="text-sm font-medium">
                      {m.catalogue_create_type({}, options)}
                    </p>
                    <p lang={hasTypeName ? (profile?.labelLanguage?.(type) ?? selectedType?.labelLanguage) : locale}>
                      {hasTypeName ? selectedTypeName : m.catalogue_creation_type_unlabelled({}, options)}
                    </p>
                  </div>
                ) : directoryMode ? (
                  <div
                    id="create-type"
                    tabIndex={-1}
                    aria-labelledby="create-type-label"
                    aria-invalid={invalid('create-type')}
                    aria-describedby={`${showWorkHint ? 'create-grain ' : ''}create-type-help${invalid('create-type') ? ' create-type-error' : ''}`}
                  >
                    <p
                      id="create-type-label"
                      className={directoryType ? 'text-sm font-medium text-muted-foreground' : 'sr-only'}
                    >
                      {m.catalogue_create_type({}, options)}
                    </p>
                    <TypeDirectoryPicker
                      locale={locale}
                      transport={transport.typeDirectory!}
                      selected={directoryType}
                      disabled={directDirectory && session === 'signed-out' ? locked : draftDisabled}
                      invalid={invalid('create-type')}
                      describedBy={`${showWorkHint ? 'create-grain ' : ''}create-type-help${invalid('create-type') ? ' create-type-error' : ''}`}
                      refreshToken={directoryRefreshToken}
                      onSelectionChange={(nextType) => {
                        const previous = directoryType;
                        if (previous?.id !== nextType?.id || previous?.releaseDigest !== nextType?.releaseDigest)
                          retireIdentityConfirmation();
                        setDirectoryType(nextType);
                        setType(nextType?.id ?? '');
                        if (nextType) {
                          // The picker has checked this exact descriptor. The previous render may still have another ID.
                          setDirectoryDescriptorState('current');
                          if (previous?.id !== nextType.id) setFailure(undefined);
                          setDirectoryCheckError(null);
                          if (
                            previous?.id === nextType.id &&
                            previous.releaseDigest !== nextType.releaseDigest &&
                            genericCreateDescriptor(nextType)
                          ) {
                            setGenericFactsByType((current) => {
                              const facts = refreshGenericCreateFacts(
                                current[nextType.id] ?? [],
                                genericCreateDescriptor(nextType)!,
                              );
                              return facts.length ? { ...current, [nextType.id]: facts } : current;
                            });
                          }
                        } else {
                          setDirectoryDescriptorState('idle');
                          setDirectoryCheckError(null);
                        }
                        invalidateReview();
                      }}
                      onPendingChange={setDirectoryPending}
                      onDescriptorState={(typeId, state) => {
                        if (state === 'current') {
                          if (typeId !== directoryType?.id) return;
                          setDirectoryDescriptorState(state);
                          setDirectoryCheckError(null);
                          return;
                        }
                        if (typeId !== directoryType?.id) return;
                        if (directoryDescriptorState !== state) retireIdentityConfirmation();
                        setDirectoryDescriptorState(state);
                        setDirectoryCheckError(state === 'reading' ? null : state);
                      }}
                      {...(typeAdmission?.offered ? { offered: typeAdmission.offered } : {})}
                      {...(typeAdmission?.unavailable ? { unavailable: typeAdmission.unavailable } : {})}
                      {...(typeAdmission?.admitType ? { admitType: typeAdmission.admitType } : {})}
                    >
                      {directDirectory
                        ? (choose, disabled) => (
                            <CreateSubjectChoices locale={locale} choose={choose} disabled={disabled} />
                          )
                        : undefined}
                    </TypeDirectoryPicker>
                    {showWorkHint && (
                      <FieldDescription id="create-grain" className="mt-3">
                        {m.catalogue_create_grain({}, options)}
                      </FieldDescription>
                    )}
                  </div>
                ) : (
                  <>
                    <FieldLabel htmlFor="create-type">{m.catalogue_create_type({}, options)}</FieldLabel>
                    <Select
                      value={type === '' ? null : type}
                      disabled={draftDisabled || !!profile?.metadata?.pending}
                      onValueChange={(nextSelectValue) => changeType(nextSelectValue ?? '')}
                    >
                      <SelectTrigger
                        className="w-full min-w-0 whitespace-normal wrap-anywhere data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none"
                        id="create-type"
                        aria-invalid={invalid('create-type')}
                        aria-describedby={`create-type-help${invalid('create-type') ? ' create-type-error' : ''}`}
                      >
                        <SelectValue
                          lang={hasTypeName ? (profile?.labelLanguage?.(type) ?? selectedType?.labelLanguage) : locale}
                        >
                          {hasTypeName
                            ? selectedTypeName
                            : selectedType
                              ? m.catalogue_creation_type_unlabelled({}, options)
                              : m.catalogue_create_choose_type({}, options)}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={null}>{m.catalogue_create_choose_type({}, options)}</SelectItem>
                          {type && !types.some((entry) => entry.id === type) && (
                            <SelectItem value={type} disabled>
                              {m.catalogue_create_choose_type({}, options)}
                            </SelectItem>
                          )}
                          {types.map((entry) => (
                            <SelectItem
                              key={entry.id}
                              value={entry.id}
                              lang={
                                entry.label.trim() && entry.label !== entry.id
                                  ? profile?.labelLanguage?.(entry.id)
                                  : locale
                              }
                            >
                              {entry.label.trim() && entry.label !== entry.id
                                ? entry.label
                                : m.catalogue_creation_type_unlabelled({}, options)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </>
                )}
                {!titleChoices && (
                  <>
                    <FieldDescription id="create-type-help" className={boundConcept ? 'sr-only' : 'empty:hidden'}>
                      {typeMeaning}
                    </FieldDescription>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                      {typeDetails}
                      {typeGuide}
                    </div>
                  </>
                )}
                {invalid('create-type') && (
                  <FieldError id="create-type-error">{guidance('create-type', 'type')}</FieldError>
                )}
              </Field>
              {profile?.beforeTerms?.render(disabled || !edit.active(), invalidateReview)}
              {showDraft && (
                <div className="min-w-0 space-y-5 border-t pt-5 sm:pt-6">
                  {rows.map((row, index) => (
                    <fieldset key={index} disabled={draftDisabled || !typeEditable} className="min-w-0 space-y-4">
                      <legend
                        className={
                          titleChoices && rows.length === 1
                            ? 'sr-only'
                            : 'mb-4 max-w-full text-lg font-semibold tracking-tight'
                        }
                      >
                        {m.catalogue_create_terms({}, options)}
                        {row.language.trim() && (
                          <bdi className="ms-2 rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
                            {row.language}
                          </bdi>
                        )}
                      </legend>
                      <FormFields className="sm:gap-x-6">
                        {(['label', 'language', 'description', 'aliases'] as const).map((field) => {
                          const id = `create-${field}-${index}`;
                          const describedBy =
                            [
                              field !== 'description' ? `${id}-help` : undefined,
                              invalid(id) ? `${id}-error` : undefined,
                            ]
                              .filter(Boolean)
                              .join(' ') || undefined;
                          const label =
                            field === 'language'
                              ? m.catalogue_create_language({}, options)
                              : field === 'label'
                                ? titleChoices
                                  ? m.work_names_label({}, options)
                                  : m.catalogue_create_label({}, options)
                                : field === 'description'
                                  ? m.catalogue_create_description({}, options)
                                  : m.catalogue_create_aliases({}, options);
                          return (
                            <Field key={field} className="min-w-0" data-invalid={invalid(id) || undefined}>
                              <FieldLabel htmlFor={id}>{label}</FieldLabel>
                              {field === 'aliases' ? (
                                <Textarea
                                  id={id}
                                  className="min-h-10 text-base sm:text-sm"
                                  value={row[field]}
                                  rows={3}
                                  aria-invalid={invalid(id)}
                                  aria-describedby={describedBy}
                                  onChange={(event) => update(index, field, event.target.value)}
                                />
                              ) : (
                                <Input
                                  id={id}
                                  className="text-base sm:text-sm"
                                  value={row[field]}
                                  maxLength={field === 'language' ? 64 : 250}
                                  required={field === 'language' || field === 'label'}
                                  aria-invalid={invalid(id)}
                                  aria-describedby={describedBy}
                                  onChange={(event) => update(index, field, event.target.value)}
                                />
                              )}
                              {field === 'label' &&
                                (titleChoices ? (
                                  <FieldDescription id={`${id}-help`} className="empty:hidden">
                                    {titleChoices.lookup(type, row.label.trim())}
                                  </FieldDescription>
                                ) : (
                                  <FieldDescription id={`${id}-help`}>
                                    {(index !== 0 || !directIdentityIntake) && (
                                      <>{m.catalogue_create_duplicate_help({}, options)} </>
                                    )}
                                    <a
                                      className="inline-flex items-center text-primary underline underline-offset-4"
                                      href={`/${locale}/search${row.label.trim() ? `?q=${encodeURIComponent(row.label.trim())}` : ''}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      {m.catalogue_create_search({}, options)}
                                      <span className="sr-only"> · {m.guide_new_tab({}, options)}</span>
                                    </a>
                                  </FieldDescription>
                                ))}
                              {field === 'language' && (
                                <FieldDescription id={`${id}-help`}>
                                  {m.catalogue_create_language_help({}, options)}
                                </FieldDescription>
                              )}
                              {field === 'aliases' && (
                                <FieldDescription id={`${id}-help`}>
                                  {m.catalogue_create_aliases_help({}, options)}
                                </FieldDescription>
                              )}
                              {invalid(id) && <FieldError id={`${id}-error`}>{guidance(id, field, index)}</FieldError>}
                            </Field>
                          );
                        })}
                      </FormFields>
                      {rows.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="ui-control"
                          onClick={() => {
                            writeRows(rowsRef.current.filter((_, at) => at !== index));
                            setFailure(undefined);
                            invalidateReview();
                          }}
                        >
                          {m.catalogue_create_remove_language({}, options)}
                        </Button>
                      )}
                    </fieldset>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={draftDisabled}
                    className="ui-control"
                    onClick={(event) => {
                      const index = rowsRef.current.length;
                      writeRows([...rowsRef.current, { language: '', label: '', description: '', aliases: '' }]);
                      invalidateReview();
                      focusAddedLanguage(
                        event,
                        `create-language-${index}`,
                        () => lifetime.active() && !!rowsRef.current[index],
                      );
                    }}
                  >
                    <Plus aria-hidden />
                    {m.catalogue_create_add_language({}, options)}
                  </Button>
                </div>
              )}
              {directIdentityIntake && identityIntake ? (
                <IdentityIntakePanel
                  locale={locale}
                  intent={identityInput}
                  {...(identityIntake.read ? { read: identityIntake.read } : {})}
                  version={identityRevision}
                  viewerKey={identityIntake.viewerKey}
                  viewerState={identityIntake.viewerState}
                  hasType={directoryMode ? !!directoryType : !!type}
                  {...(selectedType?.label ? { typeLabel: selectedType.label } : {})}
                  typeCurrent={
                    directoryMode
                      ? directoryDescriptorState === 'current' && !!directoryType?.releaseDigest
                      : !!profile?.metadata?.ready && !!profile.releaseDigest
                  }
                  disabled={locked}
                  confirmed={identityConfirmed}
                  confirmedUnverified={identityConfirmation?.unverified === true && identityConfirmed}
                  onContinue={(key, unverified) => setIdentityConfirmation({ key, unverified })}
                  onClear={() => {
                    setIdentityConfirmation(null);
                    invalidateReview();
                  }}
                  onRefreshType={() => {
                    retireIdentityConfirmation();
                    if (directoryMode) setDirectoryRefreshToken((token) => token + 1);
                    else profile?.refreshMetadata?.();
                  }}
                  inputId="create-label-0"
                  authority={observedAuthority}
                  onAuthority={(next) => client.setQueryData(eligibilityKey, next)}
                  onRefreshAuthority={() => {
                    void refreshCreateEligibility();
                  }}
                  {...(eligibilityQuery.isPending || eligibilityQuery.isFetching ? { authorityPending: true } : {})}
                  createHref={profile?.href ?? `/${locale}/catalogue/new`}
                />
              ) : null}
              {profile && (
                <CreateSubjectProfileDraft type={type} onDirty={setProfileDirty}>
                  {profile.fields(type, disabled, edit.active, invalidateReview, discardTypeDraft)}
                </CreateSubjectProfileDraft>
              )}
              {directoryMode && selectedType && (
                <GenericCreateFactsWorkspace
                  key={selectedType.id}
                  type={selectedType.id}
                  descriptor={genericDescriptor}
                  facts={genericFacts}
                  onChange={updateGenericFacts}
                  disabled={draftDisabled}
                  canEdit={edit.active}
                  locale={locale}
                  errors={errors}
                  factTargets={genericFactTargets.current}
                  onInvalidate={() => {
                    setFailure(undefined);
                    invalidateReview();
                  }}
                  descriptorIssue={directoryCheckError}
                  specializedPath={specializedCreatePath}
                />
              )}
              {showDraft && itemReview && itemReview.item.type === type && (
                <div
                  ref={reviewStart}
                  tabIndex={-1}
                  className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  {directoryMode && itemReview.descriptor && (
                    <GenericCreateReview
                      item={itemReview.item}
                      descriptor={itemReview.descriptor}
                      facts={itemReview.facts ?? genericFacts}
                      editableTargets={
                        new Set(
                          draftDisabled
                            ? []
                            : ['create-type', ...genericFacts.map((fact) => `generic-fact-${fact.holder}`)],
                        )
                      }
                      factTargets={itemReview.factTargets ?? {}}
                      locale={locale}
                      stale={itemReview.stale}
                      editTerm={editTerm}
                      onJump={(id) => {
                        const target = document.getElementById(id);
                        if (!target) return;
                        for (let parent = target.parentElement; parent; parent = parent.parentElement)
                          if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
                        const focus = target.matches('input, select, textarea, button, [role="combobox"]')
                          ? target
                          : target.querySelector<HTMLElement>(
                              'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [role="combobox"]',
                            );
                        focus?.focus();
                      }}
                    />
                  )}
                  {!directoryMode && profile?.review?.({ ...itemReview, editTerm })}
                </div>
              )}
              {failure && (
                <div
                  ref={outcome}
                  tabIndex={-1}
                  role="alert"
                  className="space-y-3 rounded-xl border border-destructive/40 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <p>
                    {failure.reason === 'denied'
                      ? m.catalogue_create_denied({}, options)
                      : failure.reason === 'signed-out'
                        ? m.catalogue_create_signed_out({}, options)
                        : failure.reason === 'conflict'
                          ? m.catalogue_create_conflict({}, options)
                          : failure.reason === 'invalid'
                            ? m.catalogue_create_invalid({}, options)
                            : m.catalogue_create_uncertain({}, options)}
                  </p>
                  {failure.reason === 'signed-out' && (
                    <a
                      className="underline"
                      href={`/auth/sign-in?return_to=${encodeURIComponent(profile?.href ?? `/${locale}/catalogue/new`)}`}
                    >
                      {m.account_sign_in({}, options)}
                    </a>
                  )}
                  {errors.length > 0 && (
                    <ul className="flex min-w-0 list-inside list-disc flex-col gap-2">
                      {[...corrections].map(([key, { id, target, errors: fieldErrors }]) => (
                        <li key={key}>
                          <CreationCorrection
                            id={id}
                            label={target?.label ?? (id ? profile?.errorLabel?.(id) : undefined)}
                            labelId={target?.labelId}
                            pointer={fieldErrors[0]!.pointer}
                            locale={locale}
                          />
                          <ResourceDetails label={m.catalogue_creation_technical_details({}, options)} locale={locale}>
                            {fieldErrors.map((error, index) => (
                              <dl key={index} className="flex min-w-0 flex-col gap-1 py-2">
                                <dt>{m.catalogue_creation_pointer({}, options)}</dt>
                                <dd>
                                  <code className="select-all break-all">
                                    {error.pointer === '' ? '""' : error.pointer}
                                  </code>
                                </dd>
                                <dt>{m.catalogue_creation_error_code({}, options)}</dt>
                                <dd>
                                  <code className="select-all break-all">{error.code}</code>
                                </dd>
                              </dl>
                            ))}
                          </ResourceDetails>
                        </li>
                      ))}
                    </ul>
                  )}
                  {failure.refreshDefinitions && <p>{m.catalogue_create_refresh({}, options)}</p>}
                  {failure.reason === 'conflict' && !unresolvedDelivery.current && (
                    <Button
                      className="ui-control"
                      type="button"
                      variant="outline"
                      onClick={() => {
                        request.current = null;
                        if (reviewsItem) invalidateReview();
                        setFailure(undefined);
                      }}
                    >
                      {m.catalogue_create_review_new({}, options)}
                    </Button>
                  )}
                </div>
              )}
              {showAuthorityByAction && authorityStatus}
              {showDraft && (
                <CreateSubjectActions
                  name={!titleChoices && itemReview && !itemReview.stale ? undefined : rows[0]?.label}
                  detail={
                    directIdentityIntake && !identityConfirmed ? (
                      <a
                        href="#create-label-0-matches"
                        className="inline-flex min-h-11 items-center text-primary underline"
                      >
                        {m.identity_intake_heading({}, options)}
                      </a>
                    ) : needsReview && !uncertain ? (
                      m.rw_catalogue_review_hint({}, options)
                    ) : titleChoices ? (
                      titleChoices.choice(type).label
                    ) : hasTypeName ? (
                      <span lang={profile?.labelLanguage?.(type) ?? selectedType?.labelLanguage}>
                        {selectedTypeName}
                      </span>
                    ) : null
                  }
                >
                  <Button
                    className="ui-control-lg"
                    id="create-subject-submit"
                    size="lg"
                    type={explicitConfirmation ? 'button' : 'submit'}
                    onClick={explicitConfirmation ? (event) => void submit(event) : undefined}
                    disabled={
                      busy ||
                      session !== 'signed-in' ||
                      failure?.reason === 'conflict' ||
                      definitionsBlocked ||
                      (directIdentityIntake && !identityConfirmed) ||
                      eligibilityBlocksNewCreate
                    }
                  >
                    {busy
                      ? directoryMode && needsReview
                        ? m.catalogue_create_type_reading({}, options)
                        : m.catalogue_create_saving({}, options)
                      : uncertain
                        ? m.catalogue_create_retry({}, options)
                        : needsReview
                          ? m.rw_catalogue_review({}, options)
                          : m.catalogue_create_submit({}, options)}
                    {!busy && !uncertain && needsReview && <ArrowRight aria-hidden className="rtl:rotate-180" />}
                  </Button>
                </CreateSubjectActions>
              )}
            </form>
          )}
        </>
      )}
    </article>
  );
}

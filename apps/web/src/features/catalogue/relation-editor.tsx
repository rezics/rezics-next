import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { seenCursor, type CursorHistory } from '../../search/visited-pages';
import { PressingPlan } from './pressing-plan/view';
import { trackField, type TrackLookup } from './pressing-plan/model';
import { AddArtist, targetChoices, TargetDistinction, type ScopedTargetSearch } from './credit-fields';
import { roleFirst } from './role-options';
import { currentPosition, replacePosition } from './work-parts-ordering';
import { workLinkProperty } from './work-lists';
import { creditLabel, workRoles } from './work-roles';
import { chapterAppearance, chapterKind, chapterTag, currentKind, replaceKind } from './chapter-changes';
import { ChapterKindField, ChapterSpoilerField } from './chapter-kind-field';
import { partAction } from './catalogue-part-editor';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { CandidateSourceIdentity, candidateProviderName } from '../../subject/candidate-source-identity';
import { ResourceDetails } from '../../resource-details';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { DisclosureSection, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { StatementReferenceGroups } from './statement-reference-groups';
import { catalogueEditor, useEditorLifetime, useCurrentReadingVisible } from './editor-lifetime';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type MouseEvent } from 'react';
import { useId } from 'react';
import type { SubjectRead } from '@rezics/client';
import { relationTargetPeers } from './relation-target-peers';
import { pickText } from '@rezics/composition';
import { catalogueDestinationUrl, catalogueWebUrl } from '@rezics/definitions/contract';
import { StatementConsentLink } from './statement-consent-view';
import { useConsentFocus } from './statement-consent-focus';
import { RelationEditorNavigation } from './relation-editor-navigation';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel, FieldTitle } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { EntityPicker, entityPickerDistinction, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { CandidateValue } from '../pages/scalar-value';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { EventFields, eventFields, invalidStory } from './event-fields';
import { DefinitionGuideLink } from './definition-guide-view';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { candidateContext, type Candidate, type CandidateFailure } from '../../subject/candidates';
import {
  createCreditTargetHandoff,
  creditIdentityTypes,
  discardCreditTargetHandoff,
  type CreditTargetHandoff,
  type CreatedCreditIdentity,
} from './credit-target-handoff';
import {
  createRelatedWorkHandoff,
  discardRelatedWorkHandoff,
  isRelatedWorkGroup,
  relatedWorkTargetAdmitted,
  type CreatedRelatedWork,
  type RelatedWorkHandoff,
} from './related-work-handoff';
import { catalogueEntries } from './catalogue-entry';
import {
  relationDraft,
  relationDraftWithinBounds,
  relationSlotMatches,
  validRelationSlot,
  type RelationDraft,
  type RelationRead,
  type RelationSlot,
  type RelationConfirmation,
  type RelationResult,
  type RelationProposal,
  type RelationTransport,
  type RelationQualifier,
  type RelationField,
} from '../../subject/relation-candidates';

// Presentation only: each action keeps its own target and focus, with no stretched row action.
const relationSurface = [
  'min-w-0 space-y-6 [overflow-wrap:anywhere]',
  '[&_[data-slot=select-trigger]]:w-full',
  '[&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:whitespace-normal',
  '[&_summary]:cursor-pointer',
  '[&_a]:inline-flex [&_a]:max-w-full [&_a]:items-center',
  '[&_label]:whitespace-normal [&_label]:[overflow-wrap:anywhere]',
  '[&_:is(a,button,input,summary):focus-visible]:outline-2',
  '[&_:is(a,button,input,summary):focus-visible]:outline-offset-2',
  '[&_:is(a,button,input,summary):focus-visible]:outline-ring',
].join(' ');

type Snak = RelationDraft['qualifiers'][number];
const sourceSpoiler = (relation: string, qualifier: RelationQualifier) =>
  (relation === 'schema:citation' ||
    relation === 'rezics:furtherReading' ||
    relation === chapterTag ||
    relation === chapterAppearance ||
    workLinkProperty(relation)) &&
  qualifier.id === 'rezics:spoilerLevel' &&
  qualifier.datatype === 'quantity';
type CompositionCloseDecision = { active: () => boolean; close: () => void };
type DraftTrigger = Pick<HTMLElement, 'ownerDocument' | 'isConnected' | 'focus'>;
export { QualifierInput };
type DraftDecisionBase = {
  draftRevision: number;
  readGeneration: number;
  read: RelationRead | undefined;
  field: object | undefined;
  draft: RelationDraft;
  editorActive: () => boolean;
  trigger: DraftTrigger;
};
type DraftDecisionSpec =
  | { kind: 'remove-qualifier'; qualifierId: number; qualifier: Snak }
  | { kind: 'change-target'; next: EntityPickerSubject | undefined }
  | { kind: 'replace-property'; propertyName: string; replacement: RelationDraft }
  | { kind: 'edit-existing'; statement: Candidate['statement']; replacement: RelationDraft };
type DraftDecision = DraftDecisionBase & DraftDecisionSpec;
type DraftFocusTarget =
  | { kind: 'trigger' }
  | { kind: 'target' }
  | { kind: 'property' }
  | { kind: 'qualifier'; identity: number }
  | { kind: 'add-qualifier' };
type DraftFocusIntent = {
  trigger: DraftTrigger;
  active: Element | null;
  target: DraftFocusTarget;
};
const blankDraft = (property: string): RelationDraft => ({
  property: { id: property, data_type: 'wikibase-item' },
  value: { type: 'somevalue' },
  qualifiers: [],
  references: [],
});

/** One contribution and exact-slot comparison; all mutations belong to explicit confirmation events. */
export const RelationEditor = catalogueEditor(RelationEditorLive);

function RelationEditorLive({
  id,
  locale,
  transport,
  search,
  initial,
  onSelected,
  onClose,
  onOpeningFocus,
  requireCloseConfirmation = false,
  composition,
  embedded = false,
  navigation,
  creditTargetHandoff,
  relatedWorkHandoff,
  handoffReader,
  handoffReaderLive,
  onCreditTargetHandoffConsumed,
  onRelatedWorkHandoffConsumed,
  propertyIds,
  excludedProperties,
  autoOpen = false,
  openCreator,
  initialProperty,
  initialLocator,
  initialSlot,
  initialStatement,
  initialTarget,
  resolveTarget,
  trackLookup,
}: {
  trackLookup?: TrackLookup;
  id: string;
  locale: string;
  transport: RelationTransport;
  search: ScopedTargetSearch;
  initial?: RelationRead;
  onSelected?: () => void | Promise<void>;
  onClose?: () => void;
  /** An explicit containing-page opening may orient to this admitted editor. */
  onOpeningFocus?: (heading: HTMLHeadingElement) => void;
  requireCloseConfirmation?: boolean;
  embedded?: boolean;
  /** A containing profile can compose the existing dirty/pending state into one decision. */
  navigation?: (state: Parameters<typeof RelationEditorNavigation>[0]) => ReactNode;
  creditTargetHandoff?: CreditTargetHandoff;
  relatedWorkHandoff?: RelatedWorkHandoff;
  handoffReader?: string;
  handoffReaderLive?: () => boolean;
  onCreditTargetHandoffConsumed?: (token: string) => void;
  onRelatedWorkHandoffConsumed?: (token: string) => void;
  /** Restricts this embedded editor to a profile-owned relation workspace. */
  propertyIds?: readonly string[] | undefined;
  excludedProperties?: readonly string[] | undefined;
  autoOpen?: boolean;
  openCreator?: (href: string) => void;
  /** Preselects one admitted field after the current subject read arrives. */
  initialProperty?: string | undefined;
  initialLocator?: string | undefined;
  initialSlot?: RelationSlot | undefined;
  initialStatement?: string | undefined;
  /** Selects an already created target once the admitted field is current; proposing stays explicit. */
  initialTarget?: { id: string; title: string; types: readonly string[] } | undefined;
  resolveTarget?: (
    id: string,
  ) => Promise<{ ok: true; type: string } | { ok: false; reason: CandidateFailure['reason'] }>;
  /** A composition correction keeps every non-order qualifier and native slot key intact. */
  composition?: {
    /** A receipt opens the existing exact-slot comparison without starting another proposal. */
    reviewCandidate?: string;
    statement: RelationDraft;
    slot?: RelationSlot;
    positionEditable: boolean;
    /** Original-credit corrections may edit non-slot qualifiers while keeping holder/property/slot fixed. */
    qualifiersEditable?: boolean;
    session?: string | undefined;
  };
}) {
  const mount = useEditorLifetime();
  const visible = useCurrentReadingVisible();
  const openingHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (visible && mount.active() && openingHeading.current) onOpeningFocus?.(openingHeading.current);
  }, [onOpeningFocus, visible, mount]);
  const draftRevision = useRef(0);
  const options = { locale: locale as never };
  const formId = useId();
  const [read, setRead] = useState(initial);
  const [planning, setPlanning] = useState(false);
  const planTrigger = useRef<HTMLButtonElement>(null);
  const returningFromPlan = useRef(false);
  useLayoutEffect(() => {
    if (!planning && returningFromPlan.current) {
      returningFromPlan.current = false;
      planTrigger.current?.focus();
    }
  }, [planning]);
  const [draft, setDraft] = useState<RelationDraft>(() =>
    initialLocator &&
    initialProperty &&
    ['rezics:recipeStep', 'rezics:relatedRecipe', 'schema:citation'].includes(initialProperty) &&
    !composition
      ? {
          ...blankDraft(initialProperty),
          qualifiers: [
            {
              property: { id: 'rezics:chapterLocator', data_type: 'string' },
              value: { type: 'value', content: initialLocator },
            },
          ],
        }
      : structuredClone(composition?.statement ?? blankDraft(initialProperty ?? '')),
  );
  const initialProposal = useRef(JSON.stringify([composition?.statement ?? blankDraft(initialProperty ?? ''), '']));
  const [slot, setSlot] = useState<RelationSlot | undefined>(composition?.slot ?? initialSlot);
  const slotTarget = slot?.target ?? slot?.sameAs;
  const [candidate, setCandidate] = useState<Candidate>();
  const [rank, setRank] = useState<'normal' | 'preferred'>('normal');
  const [citation, setCitation] = useState('');
  const citationInput = useRef<HTMLInputElement>(null);
  // Preserve inherited evidence. Only URL groups attached in this draft can be revised or removed.
  const attached = useRef(new WeakSet<Snak>());
  function restoreDraft(restored: RelationDraft) {
    // Creation handoffs contain a new, targetless draft, never an existing credit.
    for (const { parts } of restored.references) {
      const part = parts[0];
      if (parts.length === 1 && part?.property.id === 'schema:url' && part.value.type === 'value')
        attached.current.add(part);
    }
    edit(restored);
  }
  const [qualifierChoice, setQualifierChoice] = useState<{
    field: RelationField;
    definition: RelationQualifier;
  }>();
  const [qualifierHandoff, setQualifierHandoff] = useState(false);
  const qualifierAdmission = useRef<object | null>(null);
  const admission = {};
  qualifierAdmission.current = admission;
  const qualifierFocus = useRef<{
    snak: Snak;
    field: RelationField;
    origin: HTMLButtonElement;
    active: () => boolean;
    target?: HTMLDivElement;
    dispose: () => void;
  } | null>(null);
  const cancelQualifierFocus = () => {
    qualifierFocus.current?.dispose();
    qualifierFocus.current = null;
  };
  const [busy, setBusy] = useState(false);
  useLoadingFeedback(visible && busy);
  const [failure, setFailure] = useState<(CandidateFailure & { refreshed?: true }) | undefined>(
    initial && !initial.ok ? initial : undefined,
  );
  const [confirmation, setConfirmation] = useState<'propose' | 'accept' | 'reject' | 'adopt'>();
  const [closeConfirmation, setCloseConfirmation] = useState<CompositionCloseDecision>();
  const closeDecision = useRef<CompositionCloseDecision | undefined>(undefined);
  const [draftDecision, setDraftDecision] = useState<DraftDecision>();
  const closeButton = useRef<HTMLButtonElement>(null);
  const restoreCloseFocus = useRef(false);
  const draftDecisionRef = useRef<DraftDecision | undefined>(undefined);
  const draftDecisionPanel = useRef<HTMLDivElement>(null);
  const draftFocusIntent = useRef<DraftFocusIntent | undefined>(undefined);
  const qualifierIdentities = useRef(new WeakMap<object, number>());
  const nextQualifierIdentity = useRef(0);
  const qualifierRemoveButtons = useRef(new Map<number, HTMLButtonElement>());
  const draftBoundary = useRef<HTMLFieldSetElement>(null);
  const candidatePageBoundary = useRef<HTMLElement>(null);
  const candidatePageEmpty = useRef<HTMLParagraphElement>(null);
  const candidateReadFailure = useRef<HTMLDivElement>(null);
  const openingControl = useRef<HTMLButtonElement>(null);
  const openingBoundary = useRef<HTMLParagraphElement>(null);
  const openingIntent = useRef<
    | {
        opener: HTMLButtonElement;
        active: () => boolean;
        generation: number;
      }
    | undefined
  >(undefined);
  const candidateReadFocus = useRef<
    | {
        opener: HTMLButtonElement;
        active: () => boolean;
        generation: number;
        outcome: 'boundary' | 'failure' | undefined;
      }
    | undefined
  >(undefined);
  const [result, setResult] = useState<Extract<RelationResult, { ok: true }>>();
  const [targetChecking, setTargetChecking] = useState(false);
  const [targetFailure, setTargetFailure] = useState<CandidateFailure['reason']>();
  const targetCheck = useRef(0);
  const [proposed, setProposed] = useState(false);
  const [proposedId, setProposedId] = useState<string>(composition?.reviewCandidate);
  const [ownConsent, setOwnConsent] = useState(false);
  const consentFocus = useConsentFocus({ includePointer: true });
  const consentOpener = useRef<HTMLButtonElement>(null);
  const consentReview = useRef<HTMLParagraphElement>(null);
  const consentReceipt = useRef<HTMLParagraphElement>(null);
  const decisionReceipt = useRef<HTMLParagraphElement>(null);
  const creditOffer = useRef<HTMLButtonElement>(null);
  const creditSearch = useRef<HTMLDivElement>(null);
  const roleSearch = useRef<HTMLDivElement>(null);
  const [createdCreditIdentity, setCreatedCreditIdentity] = useState<CreatedCreditIdentity>();
  const [createdRelatedWork, setCreatedRelatedWork] = useState<CreatedRelatedWork>();
  const [relatedWorkBlocked, setRelatedWorkBlocked] = useState(false);
  const [relationshipAttempted, setRelationshipAttempted] = useState(false);
  const restoredHandoff = useRef<string | undefined>(undefined);
  const chooseRelatedWork = useRef<HTMLButtonElement>(null);
  const nativeSession = useRef<string | undefined>(undefined);
  if (!nativeSession.current && composition?.session) nativeSession.current = composition.session;
  const request = useRef<RelationProposal | RelationConfirmation | undefined>(undefined);
  const proposalReplay = useRef(false);
  const pageCursor = useRef<string | undefined>(undefined);
  // Keep the attempted address before I/O, independently of the last successful page.
  const reading = useRef<
    { slot: RelationSlot | undefined; cursor: string | undefined; session: string | undefined } | undefined
  >(undefined);
  const readGeneration = useRef(0);
  const windowRead = useRef<AbortController | null>(null);
  const history = useRef<CursorHistory | undefined>(undefined);
  useEffect(
    () => () =>
      queueMicrotask(() => {
        if (!mount.active()) windowRead.current?.abort();
      }),
    [mount],
  );
  const running = useRef(false);
  const proposedCandidate = useRef<string | undefined>(composition?.reviewCandidate);
  const picked = useRef<Record<string, EntityPickerSubject>>({});
  const seededTarget = useRef(false);
  const wasVisible = useRef(visible);
  const resumeRead = useRef(false);
  if (wasVisible.current !== visible) {
    wasVisible.current = visible;
    if (!visible) {
      draftDecisionRef.current = undefined;
      setDraftDecision(undefined);
      draftFocusIntent.current = undefined;
      resumeRead.current = !!(read?.ok || reading.current);
      if (request.current && 'statement' in request.current) proposalReplay.current = true;
      readGeneration.current++;
      running.current = false;
      candidateReadFocus.current = undefined;
      openingIntent.current = undefined;
      setBusy(false);
      setRead(undefined);
      setCandidate(undefined);
      setResult(undefined);
      picked.current = {};
      seededTarget.current = false;
      setFailure(request.current ? { ok: false, reason: 'unavailable' } : undefined);
    }
  }
  useEffect(() => {
    if (!visible || !resumeRead.current) return;
    resumeRead.current = false;
    const destination = reading.current;
    void readPage(destination?.slot ?? slot, destination?.cursor, destination?.session);
  }, [visible]);
  const lifetime = useCatalogueLifetime(
    JSON.stringify([
      draftRevision.current,
      draft.property.id,
      draft.value,
      draft.qualifiers,
      candidate?.id,
      candidate?.head,
    ]),
    mount,
  );
  const remember = (items: EntityPickerSubject[]) => {
    if (!lifetime.active()) return;
    for (const item of items) picked.current[item.id] = item;
  };
  const current = read?.ok ? read : undefined;
  const fields = current?.fields.filter(
    (item) =>
      (propertyIds === undefined || propertyIds.includes(item.id)) && !(excludedProperties ?? []).includes(item.id),
  );
  const field = fields?.find((item) => item.id === draft.property.id);
  const creditSource = initialStatement && field?.group === 'credit' && initialSlot?.property === field.id
    ? initialSlot
    : undefined;
  const existing = current && field ? current.public.subject.statements[field.id] ?? [] : [];
  const editableStatements = creditSource && field
    ? existing.filter((item) =>
        item.id === initialStatement && item.rank !== 'deprecated' && relationSlotMatches(item, creditSource, field),
      )
    : existing;
  const artist = field?.group === 'credit' && field.id === 'schema:contributor';
  const partHeading = !composition && field && partAction(field.id, locale);
  const chapterFact =
    propertyIds?.length === 1 &&
    current?.public.subject.type === 'schema:Chapter' &&
    (field?.id === chapterTag
      ? m.chapter_edit_tag({}, options)
      : field?.id === chapterAppearance
        ? m.chapter_edit_character({}, options)
        : undefined);
  const directKind =
    field?.id === 'rezics:chapter' &&
    field.qualifiers.some((q) => q.id === chapterKind && q.datatype === 'wikibase-item');
  const directSpoiler =
    !!chapterFact && field?.qualifiers.some((q) => q.id === 'rezics:spoilerLevel' && q.datatype === 'quantity');
  const spoilerPart = draft.qualifiers.find((item) => item.property.id === 'rezics:spoilerLevel');
  const spoilerValue = spoilerPart?.value.type === 'value' ? spoilerPart.value.content : undefined;
  const focusedPart = partHeading && propertyIds?.length === 1;
  const addingChapter = !!focusedPart && field?.id === 'rezics:chapter';
  const positionField =
    partHeading && field?.qualifiers.find((q) => q.id === 'schema:position' && q.datatype === 'string');
  const positions = draft.qualifiers.filter((q) => q.property.id === 'schema:position');
  const directPosition =
    positionField &&
    positions.length <= 1 &&
    (!positions.length || (positions[0]?.value.type === 'value' && typeof positions[0].value.content === 'string'));
  const targetLabel =
    chapterFact && field
      ? field.id === chapterTag
        ? m.subject_tags({}, options)
        : m.subject_characters({}, options)
      : partHeading && field
        ? field.label
        : artist
          ? m.relation_credit_artist({}, options)
          : m.relation_target({}, options);
  const clockFields = eventFields(
    draft.property.id,
    field?.qualifiers.map(({ id }) => id),
  );
  const invalidClock = clockFields.length > 0 && invalidStory(draft.qualifiers);
  const role =
    field &&
    (((artist || field.id === 'wdt:P710') && field.slotKey === 'wdt:P3831') ||
      (chapterFact && field.id === chapterAppearance)) &&
    !composition
      ? field.qualifiers.find((item) => item.id === 'wdt:P3831' && item.datatype === 'wikibase-item')
      : undefined;
  const rolePart = role && draft.qualifiers.find((item) => item.property.id === role.id);
  const opened = useRef(false);
  const transferringDraft = useRef(false);
  useEffect(() => {
    if (!autoOpen || !visible || opened.current || initial || !mount.active()) return;
    opened.current = true;
    void load();
  }, [autoOpen, visible, initial, mount]);
  useEffect(() => {
    if (createdCreditIdentity && document.activeElement === document.body) creditOffer.current?.focus();
  }, [createdCreditIdentity]);

  useEffect(() => {
    const handoff = creditTargetHandoff;
    const identity = handoff?.identity;
    if (!handoff || (!identity && handoff.phase !== 'cancelled') || restoredHandoff.current === handoff.token) return;
    if (!visible || !current?.descriptor || !mount.active()) return;
    const admittedField = fields?.find((item) => item.id === handoff.propertyId);
    const sameTargets =
      !!admittedField &&
      JSON.stringify([...admittedField.targets].sort()) === JSON.stringify([...handoff.targets].sort());
    const valid =
      handoff.workId === id &&
      handoff.reader === handoffReader &&
      handoffReaderLive?.() === true &&
      handoff.context === candidateContext &&
      current.public.subject.context === candidateContext &&
      handoff.releaseDigest === current.descriptor.releaseDigest &&
      current.public.subject.id === id &&
      admittedField?.group === 'credit' &&
      sameTargets &&
      handoff.draft.property.id === admittedField.id &&
      handoff.draft.qualifiers.every((snak) =>
        admittedField.qualifiers.some(
          (definition) => definition.id === snak.property.id && definition.datatype === snak.property.data_type,
        ),
      ) &&
      (!identity ||
        (handoff.admittedTypes.includes(identity.type) &&
          admittedField.targets.includes(identity.type) &&
          identity.id === handoff.createdId));
    restoredHandoff.current = handoff.token;
    if (!valid || !editable() || draftRevision.current !== 0 || citation) {
      setFailure({ ok: false, reason: 'stale' });
      discardCreditTargetHandoff(handoff.token);
      onCreditTargetHandoffConsumed?.(handoff.token);
      return;
    }
    if (handoff.roleLabel && admittedField?.slotKey && current.authority?.disclosure !== 'unreadable') {
      const key = handoff.draft.qualifiers.find((q) => q.property.id === admittedField.slotKey)?.value;
      if (key?.type === 'value' && typeof key.content === 'string')
        remember([{ id: key.content, title: handoff.roleLabel, types: [], typeLabel: '', cover: null }]);
    }
    restoreDraft(structuredClone(handoff.draft));
    setCitation(handoff.citation);
    setCreatedCreditIdentity(identity);
    if (!identity) {
      onCreditTargetHandoffConsumed?.(handoff.token);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) creditSearch.current?.querySelector('input')?.focus();
      });
    }
  }, [
    creditTargetHandoff,
    current,
    edit,
    editable,
    handoffReader,
    handoffReaderLive,
    id,
    mount,
    onCreditTargetHandoffConsumed,
    visible,
  ]);
  useEffect(() => {
    const handoff = relatedWorkHandoff;
    if (!handoff || restoredHandoff.current === handoff.token) return;
    if (!visible || !current?.descriptor || !mount.active()) return;
    const sealed = !!request.current || proposed || relationshipAttempted;
    if (sealed) {
      restoredHandoff.current = handoff.token;
      discardRelatedWorkHandoff(handoff.token);
      onRelatedWorkHandoffConsumed?.(handoff.token);
      return;
    }
    if (!editable()) return;
    restoredHandoff.current = handoff.token;
    const admittedField = fields?.find((item) => item.id === handoff.propertyId);
    const sameTargets =
      !!admittedField &&
      JSON.stringify([...admittedField.targets].sort()) === JSON.stringify([...handoff.targets].sort());
    const identity = handoff.identity;
    const admitted =
      handoff.workId === id &&
      handoff.reader === handoffReader &&
      handoffReaderLive?.() === true &&
      handoff.context === candidateContext &&
      handoff.releaseDigest === current.descriptor.releaseDigest &&
      current.public.subject.id === id &&
      !!admittedField &&
      isRelatedWorkGroup(admittedField.group, admittedField.id) &&
      admittedField.group === handoff.group &&
      sameTargets &&
      handoff.draft.property.id === admittedField.id &&
      handoff.draft.qualifiers.every((snak) =>
        admittedField.qualifiers.some(
          (definition) => definition.id === snak.property.id && definition.datatype === snak.property.data_type,
        ),
      );
    const choosable =
      admitted &&
      !!identity &&
      identity.id === handoff.createdId &&
      relatedWorkTargetAdmitted(identity.type, identity.bases, admittedField.targets);
    const restored = structuredClone(handoff.draft);
    handoff.qualifierIdentities.forEach((identityId, index) => {
      const snak = restored.qualifiers[index];
      if (!snak) return;
      qualifierIdentities.current.set(snak, identityId);
      nextQualifierIdentity.current = Math.max(nextQualifierIdentity.current, identityId + 1);
    });
    restoreDraft(restored);
    setCitation(handoff.citation);
    setRank(handoff.rank);
    if (choosable && identity) setCreatedRelatedWork(identity);
    else {
      if (identity || !admitted) setRelatedWorkBlocked(true);
      else if (document.activeElement === document.body) creditSearch.current?.querySelector('input')?.focus();
      discardRelatedWorkHandoff(handoff.token);
      onRelatedWorkHandoffConsumed?.(handoff.token);
    }
  }, [
    relatedWorkHandoff,
    current,
    edit,
    editable,
    handoffReader,
    handoffReaderLive,
    id,
    mount,
    onRelatedWorkHandoffConsumed,
    proposed,
    relationshipAttempted,
    visible,
  ]);
  useLayoutEffect(() => {
    if (createdRelatedWork && draft.value.type === 'somevalue') chooseRelatedWork.current?.focus();
  }, [createdRelatedWork, draft.value.type]);
  const listingQualifiers =
    draft.property.id === 'rezics:distributedOn'
      ? new Set(draft.qualifiers.map((part) => part.property.id))
      : undefined;
  const invalidListing =
    !!listingQualifiers &&
    (listingQualifiers.size !== draft.qualifiers.length ||
      draft.qualifiers.some(
        (part) =>
          part.property.id === 'rezics:purchaseUrl' &&
          (part.value.type !== 'value' || !catalogueDestinationUrl(part.value.content)),
      ));
  const qualifierAvailable = (definition: RelationQualifier) =>
    !clockFields.includes(definition.id) &&
    (!partHeading ||
      ![
        field?.slotKey,
        'rezics:musicUse',
        'rezics:workUse',
        'rezics:galleryVideoPurpose',
        'rezics:versionConstraint',
      ].includes(definition.id) ||
      !draft.qualifiers.some((q) => q.property.id === definition.id)) &&
    (['string', 'external-id', 'url', 'wikibase-item'].includes(definition.datatype) ||
      (!!partHeading && definition.id === 'rezics:galleryCaption' && definition.datatype === 'monolingualtext') ||
      (sourceSpoiler(draft.property.id, definition) &&
        !draft.qualifiers.some((part) => part.property.id === definition.id))) &&
    !(directSpoiler && definition.id === 'rezics:spoilerLevel') &&
    !(directKind && definition.id === chapterKind) &&
    !(directPosition && definition.id === 'schema:position') &&
    !(partHeading && definition.id === 'schema:sameAs') &&
    definition.id !== role?.id &&
    draft.qualifiers.length < 16 &&
    !listingQualifiers?.has(definition.id) &&
    (!composition ||
      (composition.qualifiersEditable && definition.id !== field?.slotKey) ||
      (composition.positionEditable &&
        definition.id === 'schema:position' &&
        !draft.qualifiers.some((part) => part.property.id === 'schema:position')));
  const qualifierDefinition =
    qualifierChoice && qualifierChoice.field === field
      ? field?.qualifiers.find(
          (item) =>
            item.id === qualifierChoice.definition.id &&
            item.datatype === qualifierChoice.definition.datatype &&
            qualifierAvailable(item),
        )
      : undefined;
  useLayoutEffect(() => {
    if (qualifierChoice && (!qualifierDefinition || !visible)) setQualifierChoice(undefined);
  }, [qualifierChoice, qualifierDefinition, visible]);
  useLayoutEffect(() => {
    const intent = qualifierFocus.current;
    cancelQualifierFocus();
    if (qualifierHandoff) setQualifierHandoff(false);
    if (
      !intent ||
      !visible ||
      !intent.active() ||
      !lifetime.active() ||
      intent.field !== field ||
      !draft.qualifiers.includes(intent.snak) ||
      !intent.origin.isConnected ||
      intent.origin.ownerDocument.activeElement !== intent.origin ||
      !intent.target?.isConnected
    )
      return;
    const control = intent.target.querySelector<HTMLElement>(
      'input:not(:disabled):not([readonly]):not([type="hidden"]), select:not(:disabled), button:not(:disabled)',
    );
    (control ?? intent.target).focus();
  });
  useLayoutEffect(() => cancelQualifierFocus, []);
  const admittedRead = useRef(read);
  admittedRead.current = read;
  const admittedField = useRef(field);
  admittedField.current = field;
  const admittedDraft = useRef(draft);
  admittedDraft.current = draft;
  const visibleNow = useRef(visible);
  visibleNow.current = visible;
  // The competition refresh is newer than the receipt preview and includes the complete public credit slot.
  const publicRead = current?.public;
  const hasOperation = (operation: 'propose' | 'accept' | 'reject' | 'adopt') =>
    current?.viewer === 'signed-in' &&
    current.authority?.actions.state === 'available' &&
    current.authority.actions.context === current.public.subject.context &&
    current.authority.actions.operations.includes(
      operation === 'propose'
        ? 'subject.propose'
        : operation === 'adopt'
          ? 'subject.adopt'
          : `subject.${operation}_candidate`,
    );
  const allows = (operation: 'propose' | 'accept' | 'reject' | 'adopt') =>
    current?.authority?.disclosure === 'available' && hasOperation(operation);
  const concealed = failure?.reason === 'denied' && !current;
  const consentField = field?.disclosure === 'sourceOrConsent';
  const reviewingConsent = consentField && confirmation === 'propose';
  const partSource =
    partHeading &&
    current?.descriptor?.properties['schema:citation']?.targets?.some(
      (base) => base === current.descriptor?.typeId || current.descriptor?.definition.bases.includes(base),
    ) &&
    current.descriptor.properties['rezics:chapterLocator']?.datatype === 'string'
      ? field?.id === 'rezics:chapter'
        ? m.subject_contents({}, options)
        : field?.id === 'schema:track'
          ? m.music_release_occurrences({}, options)
          : field?.id === 'schema:recordingOf'
            ? m.subject_credits({}, options)
            : field?.label
      : undefined;
  const ownSource = partSource
    ? draft.references.find(
        ({ parts }) =>
          parts.length === 2 &&
          parts[0]?.property.id === 'schema:citation' &&
          parts[0].value.type === 'value' &&
          parts[0].value.content === id &&
          parts[1]?.property.id === 'rezics:chapterLocator' &&
          parts[1].value.type === 'value' &&
          typeof parts[1].value.content === 'string',
      )
    : undefined;
  const needsSource = !draft.references.length && !(consentField && ownConsent);
  const missingLocator =
    addingChapter && ownSource?.parts[1]?.value.type === 'value' && !String(ownSource.parts[1].value.content).trim();
  const validCitation = !!catalogueWebUrl(citation);
  const citationLimit = draft.references.length >= 16;
  const invalidSource = draft.references.some(({ parts }) =>
    parts.some((part) => attached.current.has(part) && (part.value.type !== 'value' || !catalogueWebUrl(part.value.content))),
  );
  const pendingCitation = !!citation.trim();
  function citationValue(part: Snak) {
    if (!attached.current.has(part) || part.value.type !== 'value' || typeof part.value.content !== 'string')
      return <CandidateValue snak={part} related={current!.public.related} locale={locale} />;
    const index = draft.references.findIndex(({ parts }) => parts[0] === part);
    const invalid = !catalogueWebUrl(part.value.content);
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          className="min-w-0 flex-1 basis-52"
          type="url"
          dir="ltr"
          aria-label={m.relation_citation({}, options) + ' ' + (index + 1)}
          aria-invalid={invalid}
          value={part.value.content}
          onChange={(event) => {
            if (!editable()) return;
            const updated: Snak = { ...part, value: { type: 'value', content: event.target.value } };
            attached.current.add(updated);
            edit({ ...draft, references: draft.references.map((group, i) => i === index ? { parts: [updated] } : group) });
          }}
        />
        <Button
          type="button"
          variant="ghost"
          className="ui-control"
          aria-label={m.correction_remove_reference({}, options) + ' ' + (index + 1)}
          onClick={() => {
            if (!editable()) return;
            edit({ ...draft, references: draft.references.filter((_, i) => i !== index) });
            const input = citationInput.current;
            const disclosure = input?.closest('details');
            if (disclosure) disclosure.open = true;
            input?.focus();
          }}
        >
          {m.relation_remove({}, options)}
        </Button>
        {invalid && <p className="basis-full text-destructive" role="alert">{m.relation_fix_url({}, options)}</p>}
      </div>
    );
  }
  const uncertain = failure?.reason === 'unavailable' && !!request.current;
  const nativeFrozen =
    busy || targetChecking || !!confirmation || uncertain || (failure?.reason === 'stale' && !failure.refreshed);
  const nativeFrozenNow = useRef(nativeFrozen);
  nativeFrozenNow.current = nativeFrozen;
  const frozen = nativeFrozen || !!draftDecision;
  const name = (property: string) =>
    creditLabel(property, locale) ||
    pickText(current?.names[property] ?? {}, locale).text ||
    m.subject_value_unlabelled({}, options);
  const pinnedNames = (release: string | undefined) =>
    current && current.descriptor && release === current.descriptor.releaseDigest ? current.names : {};
  const pinnedName = (property: string, release: string | undefined) =>
    pickText(pinnedNames(release)[property] ?? {}, locale).text || property;
  const target = (value: unknown): EntityPickerSubject[] =>
    typeof value === 'string'
      ? [
          (current?.authority?.disclosure !== 'unreadable' ? picked.current[value] : undefined) ?? {
            id: value,
            title:
              (current?.authority?.disclosure !== 'unreadable' &&
                pickText(current?.public.related[value]?.labels ?? {}, locale).text) ||
              m.subject_value_unlabelled({}, options),
            types: [],
            typeLabel: '',
            cover: null,
          },
        ]
      : [];
  const chosen = draft.value.type === 'value' ? target(draft.value.content)[0] : undefined;
  // Keep the old target bound while typing. Otherwise a cleared search loses the identity
  // that owns the qualifiers and citations before the contributor chooses another result.
  const boundTarget =
    !composition &&
    chosen &&
    (draft.references.length ||
      draft.qualifiers.length ||
      citation ||
      ownConsent ||
      current?.public.subject.statements[draft.property.id]?.some(
        (item) => item.value.type === 'value' && item.value.content === chosen.id,
      ))
      ? chosen
      : undefined;
  const identity = createdCreditIdentity ?? (chosen && { id: chosen.id, label: chosen.title });
  const peers =
    identity && current && current.authority?.disclosure !== 'unreadable'
      ? relationTargetPeers(current.public.related, identity.id, identity.label, locale)
      : [];
  const targetReference = chosen &&
    (field?.group === 'credit' || !!partHeading || peers.length > 0) &&
    !entityPickerDistinction(chosen)?.preview &&
    (!chosen.title || chosen.title === m.subject_value_unlabelled({}, options) || peers.length > 0) && (
      <ResourceIdentifier value={chosen.id} peers={peers} locale={locale} />
    );
  // A newly created participant may be absent from the source's published connections.
  // Use its draft label only after the exact participants have passed disclosure.
  const comparison =
    current && slot && current.authority?.disclosure === 'available'
      ? participantComparison(current.public, slot, picked.current, locale)
      : current?.public;
  function slotParticipant(target: string) {
    const label = pickText(comparison?.related[target]?.labels ?? {}, locale).text;
    if (!label || !comparison) return m.subject_value_unlabelled({}, options);
    const namesakes = relationTargetPeers(comparison.related, target, label, locale);
    return namesakes.length ? (
      <>
        {label} <ResourceIdentifier value={target} peers={namesakes} locale={locale} />
      </>
    ) : (
      label
    );
  }
  const publishedSlot =
    slot && field
      ? publicRead?.subject.statements[slot.property]?.filter((item) => field.singleParent || relationSlotMatches(item, slot, field))
      : undefined;
  // The subject preview can stop before a late placement. The private slot read carries its current selected ranks.
  const currentSlot =
    field?.group !== 'credit' && composition?.reviewCandidate && current?.authority?.disclosure === 'available' && current.page
      ? current.page.candidates
          .filter((item) => item.rank === 'normal' || item.rank === 'preferred')
          .map((item) => item.statement)
      : publishedSlot;
  const selectedByReader =
    !!candidate && !!currentSlot?.some((statement) => statement.id === candidate.id && statement.rank !== 'deprecated');
  const creditUnconfirmed =
    field?.group === 'credit' &&
    (current?.creditUnconfirmed ||
      (result?.kind === 'pending' && !selectedByReader) ||
      (!!candidate &&
        (candidate.rank === 'normal' || candidate.rank === 'preferred') &&
        !currentSlot?.some((item) => item.id === candidate.id && item.rank === candidate.rank)));
  const selected = !creditUnconfirmed && selectedByReader && result?.kind !== 'pending';
  const dirty = !proposed && JSON.stringify([draft, citation]) !== initialProposal.current;

  function retireCompositionClose() {
    closeDecision.current = undefined;
    restoreCloseFocus.current = false;
    setCloseConfirmation(undefined);
  }
  // The existing draft/reading lifetime also retires questions when their holder is replaced.
  if (closeConfirmation && !closeConfirmation.active()) retireCompositionClose();
  function compositionCloseLocked() {
    return (
      !lifetime.active() ||
      !visible ||
      !!request.current ||
      !!draftDecisionRef.current ||
      proposed ||
      !!result ||
      (failure?.reason === 'stale' && !failure.refreshed)
    );
  }
  function requestCompositionClose() {
    if (!composition || !onClose || compositionCloseLocked()) return;
    if (dirty || requireCloseConfirmation) {
      if (closeDecision.current) return;
      const generation = readGeneration.current;
      const decision = {
        active: () => lifetime.active() && readGeneration.current === generation,
        close: onClose,
      };
      closeDecision.current = decision;
      setCloseConfirmation(decision);
    } else onClose();
  }
  function currentCompositionClose(decision: CompositionCloseDecision) {
    return closeDecision.current === decision && decision.active();
  }
  function confirmCompositionClose(decision: CompositionCloseDecision) {
    if (!currentCompositionClose(decision) || !composition || !onClose || compositionCloseLocked()) return;
    retireCompositionClose();
    decision.close();
  }
  function cancelCompositionClose(decision: CompositionCloseDecision) {
    if (!currentCompositionClose(decision)) return;
    retireCompositionClose();
    restoreCloseFocus.current = true;
  }
  useLayoutEffect(() => {
    if (restoreCloseFocus.current) {
      restoreCloseFocus.current = false;
      closeButton.current?.focus();
      candidateReadFocus.current = undefined;
      return;
    }
    const intent = candidateReadFocus.current;
    if (!intent) return;
    if (!visible || !intent.active() || readGeneration.current !== intent.generation) {
      candidateReadFocus.current = undefined;
      return;
    }
    if (busy || !intent.outcome) return;
    candidateReadFocus.current = undefined;
    const active = document.activeElement;
    // A still-focused native action remains a meaningful place to continue reading.
    if (active === intent.opener && intent.opener.isConnected && !intent.opener.disabled) return;
    if (active !== intent.opener && active !== document.body && active !== document.documentElement) return;
    if (intent.outcome === 'failure') candidateReadFailure.current?.focus();
    else if (read?.ok && read.page && !read.page.candidates.length) candidatePageEmpty.current?.focus();
    else (candidatePageBoundary.current ?? openingBoundary.current ?? openingControl.current)?.focus();
  }, [busy, closeConfirmation, read, failure, visible]);
  const closeLocked = compositionCloseLocked();

  // Removal of the action during I/O is expected; deliberate interaction permanently
  // cancels this read's handoff, even when the reader later returns to the action.
  useEffect(() => {
    const cancel = (event: Event) => {
      const intent = candidateReadFocus.current;
      if (intent && (event.type !== 'focusin' || event.target !== intent.opener))
        candidateReadFocus.current = undefined;
    };
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      candidateReadFocus.current = undefined;
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [mount]);

  // The initial opener disappears while reading. Only its admitted keyboard intent
  // may orient to the result; candidate-page and composition opening keep their owners.
  useEffect(() => {
    const cancel = (event: Event) => {
      const intent = openingIntent.current;
      if (!intent) return;
      if (event.type !== 'focusin' || event.target !== intent.opener) openingIntent.current = undefined;
    };
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    return () => {
      openingIntent.current = undefined;
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
    };
  }, [mount]);
  useLayoutEffect(() => {
    const intent = openingIntent.current;
    if (!intent) return;
    if (!visible || !intent.active() || readGeneration.current !== intent.generation) {
      openingIntent.current = undefined;
      return;
    }
    if (busy) return;
    openingIntent.current = undefined;
    const active = document.activeElement;
    if (active !== intent.opener && active !== document.body && active !== document.documentElement) return;
    (failure ? candidateReadFailure.current : (openingBoundary.current ?? openingControl.current))?.focus();
  }, [busy, read, failure, visible, mount]);

  function open(event: MouseEvent<HTMLButtonElement>) {
    if (!lifetime.active() || running.current || targetChecking || uncertain) return;
    openingIntent.current =
      !composition && event.detail === 0 && event.currentTarget === document.activeElement
        ? { opener: event.currentTarget, active: lifetime.active, generation: readGeneration.current + 1 }
        : undefined;
    void load();
  }

  function editable() {
    return (
      lifetime.active() &&
      mount.active() &&
      visible &&
      !running.current &&
      !request.current &&
      !nativeFrozen &&
      !draftDecisionRef.current
    );
  }
  function addQualifier(event: MouseEvent<HTMLButtonElement>) {
    cancelQualifierFocus();
    if (
      qualifierAdmission.current !== admission ||
      !visible ||
      !editable() ||
      !field ||
      !qualifierDefinition ||
      !qualifierAvailable(qualifierDefinition)
    )
      return;
    const snak: Snak = {
      property: { id: qualifierDefinition.id, data_type: qualifierDefinition.datatype },
      value: sourceSpoiler(field.id, qualifierDefinition)
        ? { type: 'value', content: { amount: '+2', unit: '1' } }
        : qualifierDefinition.datatype === 'monolingualtext'
          ? { type: 'value', content: { language: locale, text: '' } }
          : { type: 'value', content: '' },
    };
    edit({ ...draft, qualifiers: [...draft.qualifiers, snak] });
    setQualifierChoice(undefined);
    const origin = event.currentTarget;
    if (event.detail !== 0 || origin.ownerDocument.activeElement !== origin) return;
    setQualifierHandoff(true);
    origin.addEventListener('focusout', cancelQualifierFocus);
    qualifierFocus.current = {
      snak,
      field,
      origin,
      active: mount.active,
      dispose: () => origin.removeEventListener('focusout', cancelQualifierFocus),
    };
  }
  function qualifierIdentity(snak: Snak) {
    let identity = qualifierIdentities.current.get(snak);
    if (identity === undefined) {
      identity = nextQualifierIdentity.current++;
      qualifierIdentities.current.set(snak, identity);
    }
    return identity;
  }

  function populatedValue(value: Snak['value']) {
    return value.type === 'value' ? String(value.content) !== '' : value.type !== 'somevalue';
  }

  function hasLocalDraftWork() {
    return (
      populatedValue(draft.value) ||
      draft.qualifiers.some((snak) => populatedValue(snak.value)) ||
      draft.references.some((reference) => reference.parts.some((snak) => populatedValue(snak.value))) ||
      citation !== '' ||
      ownConsent ||
      !!candidate ||
      rank !== 'normal'
    );
  }

  function decisionIsCurrent(decision: DraftDecision) {
    return (
      draftDecisionRef.current === decision &&
      decision.editorActive() &&
      mount.active() &&
      visibleNow.current &&
      !nativeFrozenNow.current &&
      !running.current &&
      !request.current &&
      decision.draftRevision === draftRevision.current &&
      decision.readGeneration === readGeneration.current &&
      decision.read === admittedRead.current &&
      decision.field === admittedField.current &&
      decision.draft === admittedDraft.current
    );
  }

  function requestDraftDecision(spec: DraftDecisionSpec, trigger: DraftTrigger) {
    if (!editable()) return;
    const decision: DraftDecision = {
      ...spec,
      draftRevision: draftRevision.current,
      readGeneration: readGeneration.current,
      read,
      field,
      draft,
      editorActive: () => lifetime.active(),
      trigger,
    };
    draftDecisionRef.current = decision;
    setDraftDecision(decision);
  }

  function finishDraftDecision(decision: DraftDecision, target: DraftFocusTarget, restore = true) {
    if (draftDecisionRef.current !== decision) return;
    const document = decision.trigger.ownerDocument;
    const active = document.activeElement;
    const insideDecision = !!draftDecisionPanel.current?.contains(active);
    if (restore && (active === (decision.trigger as unknown as Element) || insideDecision))
      draftFocusIntent.current = { trigger: decision.trigger, active, target };
    else draftFocusIntent.current = undefined;
    draftDecisionRef.current = undefined;
    setDraftDecision(undefined);
  }

  function cancelDraftDecision(decision: DraftDecision) {
    if (draftDecisionRef.current === decision)
      finishDraftDecision(decision, { kind: decision.kind === 'change-target' ? 'target' : 'trigger' });
  }

  function draftSlot(next = draft): RelationSlot | undefined {
    if (!field || !next.property.id) return;
    if (next.value.type === 'value' && typeof next.value.content === 'string') {
      const key = field.slotKey && next.qualifiers.find((snak) => snak.property.id === field.slotKey);
      const address = {
        property: next.property.id,
        target: next.value.content,
        ...(current?.public.subject.context ? { context: current.public.subject.context } : {}),
        ...(key && key.value.type === 'value' ? { key: String(key.value.content) } : {}),
      };
      return validRelationSlot(address) ? address : undefined;
    }
    if (partHeading) return;
    const external = next.qualifiers.find((snak) => snak.property.id === 'schema:sameAs');
    if (
      next.value.type === 'somevalue' &&
      external?.value.type === 'value' &&
      typeof external.value.content === 'string'
    )
      return {
        property: next.property.id,
        sameAs: external.value.content,
        ...(current?.public.subject.context ? { context: current.public.subject.context } : {}),
      };
  }
  function edit(next: RelationDraft) {
    if (!editable()) return;
    applyEdit(next);
  }
  useEffect(() => {
    if (
      seededTarget.current ||
      !initialTarget ||
      !visible ||
      !mount.active() ||
      !field ||
      !editable() ||
      (initialProperty && field.id !== initialProperty) ||
      (draft.value.type !== 'somevalue' && !(draft.value.type === 'value' && draft.value.content === ''))
    )
      return;
    seededTarget.current = true;
    picked.current[initialTarget.id] = {
      id: initialTarget.id,
      title: initialTarget.title,
      types: [...initialTarget.types],
      typeLabel: initialTarget.types[0] ?? '',
      year: null,
      cover: null,
    };
    edit({ ...draft, value: { type: 'value', content: initialTarget.id } });
  });
  function createMissingCreditTarget() {
    if (
      !editable() ||
      !visible ||
      draft.value.type !== 'somevalue' ||
      field?.group !== 'credit' ||
      !current?.descriptor ||
      current.public.subject.context !== candidateContext ||
      !handoffReader ||
      !handoffReaderLive?.()
    )
      return;
    const admittedTypes = creditIdentityTypes.filter((type) => field.targets.includes(type));
    if (!admittedTypes.length) return;
    const slotRole = draft.qualifiers.find((item) => item.property.id === field.slotKey)?.value;
    const roleLabel =
      slotRole?.type === 'value' && typeof slotRole.content === 'string'
        ? picked.current[slotRole.content]?.title
        : undefined;
    const handoff = createCreditTargetHandoff({
      ...(roleLabel ? { roleLabel } : {}),
      workId: id,
      reader: handoffReader,
      context: candidateContext,
      releaseDigest: current.descriptor.releaseDigest,
      propertyId: field.id,
      targets: [...field.targets],
      admittedTypes,
      draft: structuredClone(draft),
      citation,
    });
    if (!handoff) {
      setTargetFailure('unavailable');
      return;
    }
    const query = new URLSearchParams({ work: id, creditHandoff: handoff.token });
    const href = `/${locale}/catalogue/people?${query.toString()}`;
    visitCreator(href);
  }
  function visitCreator(href: string) {
    if (openCreator) openCreator(href);
    else {
      // The draft has already been preserved in this tab. Other editors keep their own departure guards.
      transferringDraft.current = true;
      window.location.assign(href);
    }
  }
  function finishCreditOffer() {
    if (!creditTargetHandoff) return;
    discardCreditTargetHandoff(creditTargetHandoff.token);
    setCreatedCreditIdentity(undefined);
    onCreditTargetHandoffConsumed?.(creditTargetHandoff.token);
    creditSearch.current?.querySelector('input')?.focus();
  }
  function chooseCreatedCreditIdentity() {
    const identity = createdCreditIdentity;
    const handoff = creditTargetHandoff;
    if (
      !identity ||
      !handoff ||
      !editable() ||
      !visible ||
      !handoffReaderLive?.() ||
      handoff.reader !== handoffReader ||
      handoff.workId !== id ||
      handoff.propertyId !== field?.id ||
      handoff.createdId !== identity.id ||
      !handoff.admittedTypes.includes(identity.type) ||
      !field?.targets.includes(identity.type) ||
      draft.value.type !== 'somevalue'
    )
      return;
    picked.current[identity.id] = {
      id: identity.id,
      title: identity.label,
      types: [identity.type],
      typeLabel: identity.type,
      year: null,
      cover: null,
    };
    edit({ ...draft, value: { type: 'value', content: identity.id } });
    finishCreditOffer();
  }
  function createMissingRelatedWork() {
    if (
      !editable() ||
      !visible ||
      draft.value.type !== 'somevalue' ||
      !field ||
      !isRelatedWorkGroup(field.group, field.id) ||
      !current?.descriptor ||
      current.public.subject.context !== candidateContext ||
      !handoffReader ||
      !handoffReaderLive?.() ||
      relationshipAttempted ||
      proposed
    )
      return;
    const handoff = createRelatedWorkHandoff({
      workId: id,
      sourceLabel: pickText(current.public.subject.labels, locale).text,
      reader: handoffReader,
      context: candidateContext,
      releaseDigest: current.descriptor.releaseDigest,
      propertyId: field.id,
      propertyLabel: field.label,
      group: field.group,
      targets: [...field.targets],
      ...(slot ? { slot } : {}),
      draft: structuredClone(draft),
      citation,
      rank,
      qualifierIdentities: draft.qualifiers.map((snak) => qualifierIdentity(snak)),
    });
    if (!handoff) {
      setTargetFailure('unavailable');
      return;
    }
    visitCreator(catalogueEntries.relatedWorkCreate({ locale, token: handoff.token }).href);
  }
  function chooseCreatedRelatedWork() {
    const identity = createdRelatedWork;
    const handoff = relatedWorkHandoff;
    if (
      !identity ||
      !editable() ||
      !visible ||
      !handoffReaderLive?.() ||
      !field ||
      !isRelatedWorkGroup(field.group, field.id) ||
      !relatedWorkTargetAdmitted(identity.type, identity.bases, field.targets) ||
      draft.value.type !== 'somevalue' ||
      (handoff &&
        (handoff.reader !== handoffReader ||
          handoff.workId !== id ||
          handoff.propertyId !== field.id ||
          handoff.createdId !== identity.id))
    )
      return;
    picked.current[identity.id] = {
      id: identity.id,
      title: identity.label,
      types: [identity.type, ...identity.bases],
      typeLabel: identity.type,
      year: null,
      cover: null,
    };
    edit({ ...draft, value: { type: 'value', content: identity.id } });
    setCreatedRelatedWork(undefined);
    creditSearch.current?.querySelector('input')?.focus();
    if (handoff) {
      discardRelatedWorkHandoff(handoff.token);
      onRelatedWorkHandoffConsumed?.(handoff.token);
    }
  }
  function applyEdit(next: RelationDraft) {
    transferringDraft.current = false;
    targetCheck.current++;
    setTargetChecking(false);
    setTargetFailure(undefined);
    if (draftDecisionRef.current) {
      draftDecisionRef.current = undefined;
      setDraftDecision(undefined);
      draftFocusIntent.current = undefined;
    }
    retireCompositionClose();
    lifetime.retire();
    draftRevision.current++;
    running.current = false;
    setBusy(false);
    nativeSession.current = undefined;
    setDraft(next);
    setOwnConsent(false);
    // Context operations remain an observation; preparation always re-reads the new exact participants.
    setRead((previous) => (previous?.ok ? { ...previous, page: null } : previous));
    setSlot(undefined);
    setCandidate(undefined);
    setResult(undefined);
    setProposed(false);
    setProposedId(undefined);
    proposedCandidate.current = undefined;
    setFailure(undefined);
    request.current = undefined;
    proposalReplay.current = false;
    pageCursor.current = undefined;
    reading.current = undefined;
    candidateReadFocus.current = undefined;
    readGeneration.current++;
  }

  function commitQualifierRemoval(identity: number) {
    const index = draft.qualifiers.findIndex((snak) => qualifierIdentity(snak) === identity);
    if (index < 0) return;
    const remaining = draft.qualifiers.filter((_, at) => at !== index);
    const adjacent = draft.qualifiers[index + 1] ?? draft.qualifiers[index - 1];
    const focusTarget: DraftFocusTarget = adjacent
      ? { kind: 'qualifier', identity: qualifierIdentity(adjacent) }
      : { kind: 'add-qualifier' };
    const decision = draftDecisionRef.current;
    if (decision?.kind === 'remove-qualifier' && decision.qualifierId === identity)
      finishDraftDecision(decision, focusTarget);
    applyEdit({ ...draft, qualifiers: remaining });
  }

  function confirmDraftDecision(decision: DraftDecision) {
    if (draftDecisionRef.current !== decision) return;
    if (!decisionIsCurrent(decision)) {
      finishDraftDecision(decision, { kind: 'property' });
      return;
    }
    if (decision.kind === 'remove-qualifier') {
      commitQualifierRemoval(decision.qualifierId);
      return;
    }
    if (decision.kind === 'change-target') {
      const next = decision.next;
      finishDraftDecision(decision, { kind: 'target' });
      if (next) remember([next]);
      const fresh = blankDraft(decision.draft.property.id);
      if (next) fresh.value = { type: 'value', content: next.id };
      applyEdit(fresh);
      setQualifierChoice(undefined);
      setRank('normal');
      setCitation('');
      return;
    }
    finishDraftDecision(decision, { kind: 'property' });
    applyEdit(decision.replacement);
    setCitation('');
  }

  useLayoutEffect(() => {
    if (draftDecision?.kind === 'change-target' && decisionIsCurrent(draftDecision))
      draftDecisionPanel.current?.querySelector<HTMLElement>('[role="group"]')?.focus();
  }, [draftDecision]);
  useLayoutEffect(() => {
    if (draftDecision && !decisionIsCurrent(draftDecision)) finishDraftDecision(draftDecision, { kind: 'property' });
    if (draftDecision || !draftFocusIntent.current) return;
    const intent = draftFocusIntent.current;
    draftFocusIntent.current = undefined;
    if (!visible || !mount.active()) return;
    const document = intent.trigger.ownerDocument;
    const active = document.activeElement;
    if (active !== intent.active && active !== document.body) return;
    let target: DraftTrigger | null = null;
    if (intent.target.kind === 'trigger') target = intent.trigger.isConnected ? intent.trigger : null;
    else if (intent.target.kind === 'target') {
      const input = creditSearch.current?.querySelector('input');
      input?.scrollIntoView?.({ block: 'center' });
      target = input ?? null;
    } else if (intent.target.kind === 'qualifier')
      target = qualifierRemoveButtons.current.get(intent.target.identity) ?? null;
    else if (intent.target.kind === 'add-qualifier')
      target = roleSearch.current?.querySelector('input') ?? document.getElementById(`${formId}-add-qualifier`);
    else target = document.getElementById(`${formId}-property`);
    (target ?? document.getElementById(`${formId}-property`) ?? creditSearch.current?.querySelector('input'))?.focus();
  }, [draftDecision, draft, read, field, visible, nativeFrozen, mount, formId]);

  function failed(next: CandidateFailure) {
    setFailure(next);
    if (next.reason !== 'denied') return;
    setConfirmation(undefined);
    request.current = undefined;
    proposalReplay.current = false;
    setRead(undefined);
    setCandidate(undefined);
    setResult(undefined);
    setProposedId(undefined);
    picked.current = {};
    proposedCandidate.current = undefined;
  }
  async function readPage(
    address?: RelationSlot,
    cursor?: string,
    session?: string,
    proposedId?: string,
    event?: MouseEvent<HTMLButtonElement>,
    afterCommand = false,
  ) {
    retireCompositionClose();
    windowRead.current?.abort();
    const controller = new AbortController();
    windowRead.current = controller;
    const generation = ++readGeneration.current;
    const intent =
      event?.detail === 0 && event.currentTarget === document.activeElement
        ? {
            opener: event.currentTarget,
            active: mount.active,
            generation,
            outcome: undefined as 'boundary' | 'failure' | undefined,
          }
        : undefined;
    candidateReadFocus.current = intent;
    const orient = (outcome: 'boundary' | 'failure') => {
      if (intent && candidateReadFocus.current === intent) intent.outcome = outcome;
    };
    const destination = { slot: address && { ...address }, cursor, session };
    reading.current = destination;
    // A previous page is never fresh authority after another read starts or fails.
    setRead((previous) =>
      previous?.ok
        ? { ...previous, page: null, authority: { actions: { state: 'unavailable' }, disclosure: 'unavailable' } }
        : undefined,
    );
    setCandidate(undefined);
    setResult(undefined);
    pageCursor.current = undefined;
    const active = () => mount.active() && readGeneration.current === generation;
    try {
      if (afterCommand) await nextVisibleRead(controller.signal);
      const turn = await readSparseWindows<RelationRead>({
        cursor: cursor ?? null,
        current: active,
        history: cursor && !afterCommand ? history.current : undefined,
        signal: controller.signal,
        read: async (address) => {
          destination.cursor = address ?? undefined;
          destination.session = session;
          const value = await transport.read(destination.slot, destination.cursor, destination.session);
          if (active() && value.ok) session = value.session ?? session;
          return value;
        },
        next: (value) =>
          value.ok &&
          value.authority?.disclosure === 'available' &&
          value.page &&
          (!value.page.candidates.length ||
            (proposedId && !value.page.candidates.some((item) => item.id === proposedId)))
            ? value.page.next
            : null,
      });
      if (!active()) return;
      history.current = turn.history;
      const next =
        turn.value.ok && turn.value.page?.next && seenCursor(turn.history, turn.value.page.next)
          ? { ...turn.value, page: { ...turn.value.page, next: null } }
          : turn.value;
      if (!next.ok) {
        orient('failure');
        failed(next);
        return;
      }
      orient('boundary');
      nativeSession.current = session ?? nativeSession.current;
      destination.session = nativeSession.current;
      setRead(next);
      pageCursor.current = destination.cursor;
      setSlot(destination.slot);
      if (proposedId)
        setCandidate(next.page?.candidates.find((item) => item.id === proposedId && item.retracted === null));
      return next;
    } catch {
      if (active()) {
        orient('failure');
        failed({ ok: false, reason: 'unavailable' });
      }
    }
  }
  async function load(
    address = slot,
    cursor?: string,
    session = nativeSession.current,
    event?: MouseEvent<HTMLButtonElement>,
  ) {
    if (!lifetime.active() || running.current || targetChecking || uncertain) return;
    running.current = true;
    setBusy(true);
    setSlot(address);
    setFailure(undefined);
    setConfirmation(undefined);
    request.current = undefined;
    try {
      await readPage(address, cursor, session, proposedCandidate.current, event);
    } finally {
      if (mount.active()) {
        setBusy(false);
        running.current = false;
      }
    }
  }
  function reload(event?: MouseEvent<HTMLButtonElement>) {
    const destination = reading.current;
    void load(destination?.slot ?? slot, destination?.cursor, destination?.session ?? nativeSession.current, event);
  }
  function viewRelations(event: MouseEvent<HTMLButtonElement>) {
    if (addingChapter) {
      consentFocus.begin(
        event,
        lifetime.active,
        () => candidateReadFailure.current ?? candidatePageBoundary.current,
        () => !nativeFrozenNow.current || !!candidateReadFailure.current,
      );
    }
    if (slot) reload();
    else void load(draftSlot());
  }
  async function prepareProposal(event: MouseEvent<HTMLButtonElement>) {
    if (pendingCitation || invalidSource || missingLocator || needsSource) return;
    const address = draftSlot();
    if (invalidClock || invalidListing || !relationDraftWithinBounds(draft)) {
      setTargetFailure('invalid');
      return;
    }
    if (!editable() || !field || !address) return;
    consentFocus.begin(
      event,
      lifetime.active,
      () => consentReview.current ?? candidateReadFailure.current,
      () => !nativeFrozenNow.current || !!consentReview.current || !!candidateReadFailure.current,
    );
    const generation = ++targetCheck.current;
    const revision = draftRevision.current;
    const admittedRelease = current?.descriptor?.releaseDigest;
    const readRevision = ++readGeneration.current;
    setTargetChecking(true);
    setTargetFailure(undefined);
    setFailure(undefined);
    const active = () =>
      mount.active() &&
      visible &&
      targetCheck.current === generation &&
      draftRevision.current === revision &&
      readGeneration.current === readRevision;
    try {
      // Re-read the exact slot and native actions together before explicit review. Public
      // readability, definition admission and command authority are independent observations.
      const next = await transport.read(address, undefined, nativeSession.current);
      if (!active()) return;
      if (!next.ok) {
        setRead((previous) =>
          previous?.ok
            ? { ...previous, authority: { actions: { state: 'unavailable' }, disclosure: 'unavailable' } }
            : previous,
        );
        failed(next);
        return;
      }
      setRead(next);
      setSlot(address);
      setCandidate(undefined);
      setResult(undefined);
      pageCursor.current = undefined;
      nativeSession.current = next.session ?? nativeSession.current;
      const admitted = next.fields.find((item) => item.id === address.property);
      if (
        !admitted ||
        next.descriptor?.releaseDigest !== admittedRelease ||
        !relationSlotMatches(draft, address, admitted)
      ) {
        failed({ ok: false, reason: 'stale' });
        return;
      }
      if (
        next.authority?.disclosure !== 'available' ||
        next.authority.actions.state !== 'available' ||
        next.authority.actions.context !== next.public.subject.context ||
        !next.authority.actions.operations.includes('subject.propose')
      )
        return;
      if (resolveTarget && address.target) {
        const resolved = await resolveTarget(address.target);
        if (!active()) return;
        if (!resolved.ok) {
          setTargetFailure(resolved.reason);
          return;
        }
        if (!admitted.targets.includes(resolved.type)) {
          setTargetFailure('invalid');
          return;
        }
      }
      setConfirmation('propose');
    } catch {
      if (active()) {
        setRead((previous) =>
          previous?.ok
            ? { ...previous, authority: { actions: { state: 'unavailable' }, disclosure: 'unavailable' } }
            : previous,
        );
        setTargetFailure('unavailable');
      }
    } finally {
      if (mount.active() && targetCheck.current === generation) setTargetChecking(false);
    }
  }
  async function confirm(event: MouseEvent<HTMLButtonElement>) {
    if (!lifetime.active()) return;
    if (running.current || targetChecking || !confirmation || !field) return;
    const address = confirmation === 'propose' ? draftSlot() : slot;
    if (!address || (!request.current && !candidate && confirmation !== 'propose')) return;
    if (!request.current && !allows(confirmation)) return;
    if (confirmation === 'propose') {
      const revision = draftRevision.current;
      consentFocus.begin(
        event,
        () => mount.active() && draftRevision.current === revision,
        () => consentReceipt.current ?? candidateReadFailure.current ?? candidatePageBoundary.current,
        () => !running.current,
      );
    }
    if (confirmation !== 'propose') {
      consentFocus.begin(
        event,
        mount.active,
        () => candidateReadFailure.current ?? decisionReceipt.current ?? candidatePageBoundary.current,
        () => !running.current,
      );
    }
    const reused = !!request.current;
    request.current ??=
      confirmation === 'propose'
        ? { id, slot: address, statement: structuredClone(draft), key: crypto.randomUUID() }
        : {
            id,
            slot: address,
            candidate: candidate!.id,
            operation: confirmation,
            ...(field?.group === 'credit' ? { credit: true as const } : {}),
            head: confirmation !== 'adopt' ? candidate!.head : (current?.page?.adoption?.head ?? null),
            rank,
            ...(pageCursor.current ? { cursor: pageCursor.current } : {}),
            ...(nativeSession.current ? { session: nativeSession.current } : {}),
            key: crypto.randomUUID(),
          };
    if (!reused) proposalReplay.current = false;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const pending = request.current;
      async function refused(next: CandidateFailure) {
        if (next.reason !== 'stale' && next.reason !== 'invalid') {
          failed(next);
          return;
        }
        // A definitive refusal releases the frozen command. The same draft can be reviewed again.
        request.current = undefined;
        proposalReplay.current = false;
        setConfirmation(undefined);
        const proposal = 'statement' in pending;
        const fresh = await readPage(
          address,
          proposal ? undefined : pending.cursor,
          nativeSession.current,
          proposal ? undefined : pending.candidate,
          undefined,
          true,
        );
        if (fresh && mount.active()) setFailure({ ...next, refreshed: true });
      }
      if ('statement' in pending) {
        setRelationshipAttempted(true);
        const next = await transport.propose(proposalReplay.current ? { ...pending, retry: true } : pending);
        if (!lifetime.active()) return;
        if (!next.ok) {
          if (next.retry) proposalReplay.current = true;
          await refused(next);
          return;
        }
        setProposed(true);
        setProposedId(next.candidate);
        proposedCandidate.current = next.candidate;
        nativeSession.current = next.session ?? nativeSession.current;
        setSlot(address);
        setConfirmation(undefined);
        request.current = undefined;
        proposalReplay.current = false;
        await readPage(address, undefined, nativeSession.current, next.candidate, undefined, true);
      } else {
        const next = await transport.confirm(pending);
        if (!lifetime.active()) return;
        if (!next.ok) {
          await refused(next);
          return;
        }
        if ('session' in next) nativeSession.current = next.session ?? nativeSession.current;
        setConfirmation(undefined);
        request.current = undefined;
        // Acknowledgement is an effect, not a current decision or selection read.
        const observed = await readPage(
          address,
          pageCursor.current,
          nativeSession.current,
          pending.candidate,
          undefined,
          true,
        );
        if (!mount.active() || !visibleNow.current) return;
        const selectedNow =
          pending.operation === 'adopt' &&
          observed &&
          !observed.creditUnconfirmed &&
          observed.public.subject.statements[address.property]?.some(
            (item) => item.id === pending.candidate && item.rank === (pending.rank ?? 'normal'),
          );
        if (observed && pending.operation === 'adopt')
          setResult({ ok: true, kind: selectedNow ? 'selected' : 'pending', public: observed.public });
        else setResult(next);
        if (next.kind === 'selected' || selectedNow) await onSelected?.();
        if (!lifetime.active()) return;
      }
    } catch {
      if (!lifetime.active()) return;
      if (request.current && 'statement' in request.current) proposalReplay.current = true;
      failed({ ok: false, reason: 'unavailable' });
    } finally {
      if (!mount.active()) return;
      setBusy(false);
      running.current = false;
    }
  }
  const failureText =
    failure &&
    {
      denied: m.candidate_denied({}, options),
      stale: m.relation_stale({}, options),
      invalid: m.candidate_invalid({}, options),
      unavailable:
        !request.current && (result || proposed)
          ? m.candidate_current_unavailable({}, options)
          : m.candidate_unavailable({}, options),
    }[failure.reason];
  const targetFailureText =
    targetFailure &&
    {
      denied: m.candidate_denied({}, options),
      stale: m.relation_stale({}, options),
      invalid: m.candidate_invalid({}, options),
      unavailable: m.candidate_unavailable({}, options),
    }[targetFailure];
  const action =
    confirmation === 'propose'
      ? addingChapter
        ? m.correction_submit({}, options)
        : m.relation_propose({}, options)
      : confirmation === 'accept'
        ? m.candidate_accept({}, options)
        : confirmation === 'reject'
          ? m.relation_reject({}, options)
          : m.candidate_adopt({}, options);
  const draftDecisionAction =
    draftDecision?.kind === 'change-target'
      ? draftDecision.next
        ? m.relation_target_fresh({}, options)
        : m.subject_choice_clear({}, options)
      : draftDecision?.kind === 'remove-qualifier'
        ? m.relation_remove({}, options)
        : draftDecision?.kind === 'edit-existing'
          ? m.relation_edit_existing({}, options)
          : m.work_parts_draft_discard({}, options);
  const navigationState = {
    dirty,
    pending: !!request.current,
    isCurrent: () => lifetime.active() && !transferringDraft.current,
  };
  const departure = navigation?.(navigationState);
  const actionsUnavailable =
    current &&
    (!current.authority ||
      current.authority.actions.state === 'unavailable' ||
      current.authority.disclosure === 'unavailable');
  const canCreateRelatedWork =
    !createdRelatedWork &&
    !relationshipAttempted &&
    !proposed &&
    draft.value.type === 'somevalue' &&
    !!field &&
    isRelatedWorkGroup(field.group, field.id) &&
    !!current?.descriptor &&
    (!addingChapter || current.public.subject.context === candidateContext) &&
    !!handoffReader &&
    !!handoffReaderLive?.();
  const draftAddress = draftSlot();
  function chapterStep() {
    if (!addingChapter || proposed || frozen || !allows('propose')) return;
    if (!draftAddress)
      return canCreateRelatedWork ? m.chapter_find_or_create({}, options) : m.chapter_choose({}, options);
    if (invalidSource) return;
    if (pendingCitation) {
      if (citationLimit) return;
      return validCitation
        ? m.chapter_attach_url({ action: m.relation_add_citation({}, options) }, options)
        : m.chapter_complete_url({}, options);
    }
    if (missingLocator) return m.chapter_complete_locator({}, options);
    if (needsSource) return partSource ? m.chapter_cite({}, options) : m.chapter_cite_url({}, options);
    return m.chapter_preview_hint({ action: m.correction_submit({}, options) }, options);
  }
  const step = chapterStep();
  const secondaryAction = addingChapter
    ? 'ui-control h-auto max-w-full px-0 whitespace-normal underline'
    : 'ui-control';
  const comparisonHeading = addingChapter ? m.chapter_relations({}, options) : m.relation_review_slot({}, options);
  // A confirmed proposal can be outside the first results page. Keep its own exact address,
  // never a different selected candidate or an unverified target from the draft.
  const consentEntry =
    proposedId &&
    consentField &&
    !draft.references.length &&
    slot?.target &&
    current?.authority?.disclosure === 'available' &&
    current.page &&
    !busy &&
    !failure &&
    (!candidate || (candidate.id === proposedId && candidate.retracted === null))
      ? proposedId
      : undefined;
  const release = current?.public.subject;
  const releaseKind = release?.type === 'bf:Instance'
    ? m.content_edition_heading({}, options)
    : release?.type === 'wd:Q20631656'
      ? m.rw_catalogue_game_release({}, options)
      : release?.type === 'rezics:SoftwareRelease'
        ? m.rw_catalogue_software_release({}, options)
        : undefined;
  const releaseDetail = releaseKind && release ? pickText(release.descriptions, locale) : undefined;
  const releaseIdentity = releaseKind && release && current && (
    <div className="min-w-0 space-y-1 text-sm wrap-anywhere" data-slot="relation-release">
      <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
        <span>{releaseKind}</span>
        {releaseDetail?.text && <bdi lang={releaseDetail.lang ?? undefined}>{releaseDetail.text}</bdi>}
        <ResourceIdentifier value={release.id} locale={locale} />
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-1">
        {['schema:gamePlatform', 'rezics:distributedOn', 'schema:softwareVersion', 'schema:datePublished'].map((property) => {
          const facts = release.statements[property]?.filter((item) =>
            item.rank !== 'deprecated' && item.value.type === 'value' &&
            !item.qualifiers.some((part) => part.property.id === 'rezics:spoilerLevel'),
          );
          return facts?.length ? (
            <div key={property} className="flex min-w-0 flex-wrap gap-x-2">
              <dt className="text-muted-foreground">{name(property)}</dt>
              {facts.map((item) => (
                <dd key={item.id} className="min-w-0 font-medium">
                  <CandidateValue snak={item} related={current.public.related} locale={locale} />
                </dd>
              ))}
            </div>
          ) : null;
        })}
      </dl>
    </div>
  );
  const holder = current && field && (
    <>
      <bdi>{pickText(current.public.subject.labels, locale).text || m.subject_value_unlabelled({}, options)}</bdi>
      {' · '}
      <bdi>{field.label}</bdi>
    </>
  );
  const planAvailable =
    !embedded &&
    focusedPart &&
    field?.id === 'schema:track' &&
    current &&
    trackField(current, id) &&
    !initialSlot &&
    !slot &&
    !dirty &&
    !proposed &&
    !frozen &&
    !failure &&
    !relatedWorkHandoff &&
    !creditTargetHandoff;
  if (planning && current && visible)
    return (
      <PressingPlan
        read={current}
        locale={locale}
        search={search}
        transport={transport}
        lookup={trackLookup}
        back={() => {
          returningFromPlan.current = true;
          setPlanning(false);
        }}
      />
    );
  const decisionFailure = failureText && (
    <div
      ref={candidateReadFailure}
      role="alert"
      tabIndex={-1}
      className="scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ContentItemFrame as="div" className="min-w-0 rounded-xl bg-muted/30 p-4">
        {result && !request.current && !candidate && failure?.reason === 'unavailable' && (
          <p>
            {result.kind === 'accepted'
              ? m.candidate_accepted({}, options)
              : result.kind === 'rejected'
                ? m.relation_rejected({}, options)
                : result.kind === 'selected'
                  ? m.candidate_selection_confirmed({}, options)
                  : m.candidate_pending({}, options)}
          </p>
        )}
        <p>{failureText}</p>
      </ContentItemFrame>
    </div>
  );
  const content = visible ? (
    <section aria-label={m.relation_title({}, options)} className={relationSurface} aria-busy={busy}>
      {composition ? (
        <header className="space-y-2">
          <h2
            ref={openingHeading}
            tabIndex={onOpeningFocus ? -1 : undefined}
            data-content-item-slot="title"
            className="scroll-mt-24 font-sans text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {composition.reviewCandidate ? m.candidate_entry({}, options) : m.relation_title({}, options)}
          </h2>
          {onClose && (
            <Button
              className="ui-control"
              ref={closeButton}
              variant="outline"
              disabled={closeLocked}
              onClick={requestCompositionClose}
            >
              {composition.reviewCandidate ? m.contribute_back({}, options) : m.work_parts_draft_close({}, options)}
            </Button>
          )}
        </header>
      ) : (
        !embedded && (
          <h1 className="text-3xl font-semibold tracking-tight">
            {focusedPart ? partHeading : chapterFact || m.relation_title({}, options)}
          </h1>
        )
      )}
      {planAvailable && (
        <Button
          ref={planTrigger}
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => setPlanning(true)}
        >
          {m.music_plan_title({}, options)}
        </Button>
      )}
      {closeConfirmation && composition && onClose && (
        <ContentItemFrame
          as="div"
          role="group"
          aria-labelledby={`${formId}-close-title`}
          className="min-w-0 space-y-3 rounded-xl bg-card p-4 sm:p-5"
        >
          <ContentItemHeading id={`${formId}-close-title`} level={2} className="font-semibold">
            {m.candidate_confirm_title({ action: m.work_parts_draft_discard({}, options) }, options)}
          </ContentItemHeading>
          <p>{m.work_parts_draft_discard_confirmation({}, options)}</p>
          {closeLocked && <p role="status">{m.work_parts_draft_discard_locked({}, options)}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              disabled={closeLocked}
              onClick={() => confirmCompositionClose(closeConfirmation)}
            >
              {m.work_parts_draft_discard({}, options)}
            </Button>
            <Button className="ui-control" variant="outline" onClick={() => cancelCompositionClose(closeConfirmation)}>
              {m.candidate_cancel({}, options)}
            </Button>
          </div>
        </ContentItemFrame>
      )}
      {draftDecision && !concealed && (
        <div ref={draftDecisionPanel}>
          <ContentItemFrame
            as="div"
            role="group"
            aria-labelledby={`${formId}-draft-decision-title`}
            tabIndex={draftDecision.kind === 'change-target' ? -1 : undefined}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                cancelDraftDecision(draftDecision);
              }
            }}
            className="min-w-0 space-y-3 rounded-xl bg-card p-4 sm:p-5"
          >
            <ContentItemHeading id={`${formId}-draft-decision-title`} level={2} className="font-semibold">
              {m.candidate_confirm_title({ action: draftDecisionAction }, options)}
            </ContentItemHeading>
            {draftDecision.kind === 'change-target' ? (
              <>
                <div>
                  {holder}
                  {releaseIdentity}
                </div>
                <dl className="space-y-1">
                  {chosen && (
                    <TargetRow
                      label={m.facts_result_selected({}, options)}
                      target={chosen}
                      other={draftDecision.next}
                      peers={peers}
                      locale={locale}
                    />
                  )}
                  {draftDecision.next && (
                    <TargetRow
                      label={m.candidate_proposed({}, options)}
                      target={draftDecision.next}
                      other={chosen}
                      locale={locale}
                    />
                  )}
                </dl>
                <p>
                  {field?.group === 'credit'
                    ? m.relation_target_credit_notice({}, options)
                    : m.relation_target_notice({}, options)}
                </p>
              </>
            ) : draftDecision.kind === 'remove-qualifier' ? (
              <>
                <p>{name(draftDecision.qualifier.property.id)}</p>
                {current && (
                  <CandidateValue snak={draftDecision.qualifier} related={current.public.related} locale={locale} />
                )}
              </>
            ) : (
              <>
                <p>{m.work_parts_draft_discard_confirmation({}, options)}</p>
                {draftDecision.kind === 'replace-property' ? (
                  <p>{draftDecision.propertyName}</p>
                ) : (
                  current && (
                    <Statement
                      statement={draftDecision.statement}
                      publicRead={current.public}
                      names={current.names}
                      locale={locale}
                    />
                  )
                )}
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                className="ui-control"
                disabled={nativeFrozen || !decisionIsCurrent(draftDecision)}
                onClick={() => confirmDraftDecision(draftDecision)}
              >
                {draftDecisionAction}
              </Button>
              <Button
                className="ui-control"
                variant="outline"
                disabled={nativeFrozen}
                onClick={() => cancelDraftDecision(draftDecision)}
              >
                {m.candidate_cancel({}, options)}
              </Button>
            </div>
          </ContentItemFrame>
        </div>
      )}
      {consentEntry && slot && current && (
        <div className="space-y-2">
          <p
            ref={consentReceipt}
            role="status"
            tabIndex={-1}
            className="scroll-mt-24 font-medium focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.statement_consent_proposed({}, options)}
          </p>
          <StatementConsentLink
            address={{ id, candidate: consentEntry, property: slot.property, slot }}
            label={pickText(current.public.subject.labels, locale).text}
            locale={locale}
          />
        </div>
      )}
      {busy && <p role="status">{m.candidate_loading({}, options)}</p>}
      {(!candidate || !failure?.refreshed) && decisionFailure}
      {!current && !reading.current && !busy && (
        <Button className="ui-control" onClick={open}>
          {m.relation_open({}, options)}
        </Button>
      )}
      {current &&
      current.authority?.actions.state === 'available' &&
      current.authority.actions.context !== current.public.subject.context ? (
        <p
          ref={openingBoundary}
          tabIndex={-1}
          className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {m.relation_context({}, options)}
        </p>
      ) : (
        current &&
        !concealed && (
          <>
            {actionsUnavailable ? (
              !busy &&
              !targetChecking &&
              !failure && (
                <div className="flex flex-wrap items-center gap-2">
                  <p role="status">{m.relation_actions_unavailable({}, options)}</p>
                  <Button className="ui-control" variant="outline" onClick={reload}>
                    {m.candidate_reload({}, options)}
                  </Button>
                </div>
              )
            ) : current.authority?.disclosure === 'unreadable' ? (
              <p role="status">{m.relation_participants_unreadable({}, options)}</p>
            ) : !hasOperation('propose') ? (
              <p role="status">{m.relation_actions_read_only({}, options)}</p>
            ) : null}
            {!fields?.length ? (
              <p
                ref={openingBoundary}
                tabIndex={-1}
                className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {m.relation_no_fields({}, options)}
              </p>
            ) : (
              <>
                <ContentItemFrame
                  as="div"
                  hidden={!!composition?.reviewCandidate || confirmation === 'propose'}
                  className="min-w-0 border-t pt-5"
                >
                  <fieldset
                    ref={draftBoundary}
                    tabIndex={-1}
                    disabled={frozen}
                    className="min-w-0 scroll-mt-24 space-y-5 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <legend className="mb-4 px-1">
                      <ContentItemHeading level={2} className="text-lg font-semibold">
                        {addingChapter && embedded
                          ? partHeading
                          : artist
                            ? m.facts_private({}, options)
                            : m.relation_draft({}, options)}
                      </ContentItemHeading>
                    </legend>
                    {chapterFact ? (
                      <p className="text-sm text-muted-foreground">{m.chapter_edit_shared({}, options)}</p>
                    ) : addingChapter ? null : focusedPart ? (
                      <p className="text-sm text-muted-foreground">
                        {field?.id === 'schema:track'
                          ? m.catalogue_part_track_hint({}, options)
                          : m.catalogue_part_find({}, options)}
                      </p>
                    ) : opened.current && artist ? (
                      <p className="text-sm text-muted-foreground">{m.relation_credit_role_hint({}, options)}</p>
                    ) : (
                      <Field>
                        <FieldLabel htmlFor={`${formId}-property`}>{m.relation_property({}, options)}</FieldLabel>
                        <DefinitionGuideLink
                          locale={locale}
                          field={!!field}
                          address={{
                            type: current.public.subject.type,
                            property: field?.id,
                            ...(candidate?.release ? { release: candidate.release } : {}),
                            returnTo: `${subjectHref({ id, label: pickText(current.public.subject.labels, locale).text }, locale).href}/relation-edit`,
                          }}
                        />
                        <Select
                          disabled={!!composition}
                          value={draft.property.id === '' ? null : draft.property.id}
                          onValueChange={(nextSelectValue) => {
                            if (!editable()) return;
                            const property = nextSelectValue ?? '';
                            const replacement = blankDraft(property);
                            if (hasLocalDraftWork())
                              requestDraftDecision(
                                {
                                  kind: 'replace-property',
                                  propertyName: fields?.find((item) => item.id === property)?.label ?? property,
                                  replacement,
                                },
                                openingControl.current!,
                              );
                            else {
                              edit(replacement);
                              setCitation('');
                            }
                          }}
                        >
                          <SelectTrigger ref={openingControl} id={`${formId}-property`}>
                            <SelectValue>{field?.label ?? m.candidate_choose_field({}, options)}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value={null}>{m.candidate_choose_field({}, options)}</SelectItem>
                              {(fields ?? []).map((item) => (
                                <SelectItem key={item.id} value={item.id}>
                                  {item.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                    {field && (
                      <>
                        {!composition && (
                          <>
                            {field.group === 'credit' && !proposed && (
                              <div className="space-y-1">
                                {current.creditUnconfirmed ? (
                                  <p role="status">{m.relation_credit_unconfirmed({}, options)}</p>
                                ) : creditSource && !editableStatements.length ? (
                                  <p role="status">{m.relation_credit_changed({}, options)}</p>
                                ) : null}
                                {!creditSource && (
                                  <a
                                    className="ui-control inline-flex items-center text-primary underline underline-offset-4"
                                    href={subjectViewHref(
                                      { id, label: pickText(current.public.subject.labels, locale).text },
                                      locale, 'credits',
                                    )}
                                  >
                                    {m.subject_credits({}, options)}
                                  </a>
                                )}
                              </div>
                            )}
                            {!!editableStatements.length && (
                              <DisclosureSection
                                label={m.relation_existing({}, options)}
                                hint={editableStatements.length}
                                open={!!creditSource || (!chapterFact && !focusedPart && (!artist || !opened.current))}
                              >
                                <div className="space-y-2">
                                  {editableStatements.map((statement) => (
                                    <ContentItemFrame
                                      key={statement.id}
                                      as="div"
                                      className="grid min-w-0 items-start gap-3 border-b py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:[&>h3]:col-span-2"
                                    >
                                      <ContentItemHeading level={3} className="text-base font-semibold">
                                        {artist ? targetLabel : name(statement.property.id)}
                                      </ContentItemHeading>
                                      <Statement
                                        id={formId + '-existing-' + statement.id}
                                        statement={statement}
                                        publicRead={current.public}
                                        names={current.names}
                                        locale={locale}
                                      />
                                      <Button
                                        aria-describedby={formId + '-existing-' + statement.id}
                                        className="ui-control"
                                        variant="outline"
                                        onClick={(event) => {
                                          if (!editable()) return;
                                          const replacement = relationDraft(statement);
                                          if (hasLocalDraftWork())
                                            requestDraftDecision(
                                              { kind: 'edit-existing', statement, replacement },
                                              event.currentTarget,
                                            );
                                          else {
                                            edit(replacement);
                                            setCitation('');
                                          }
                                        }}
                                      >
                                        {m.relation_edit_existing({}, options)}
                                      </Button>
                                    </ContentItemFrame>
                                  ))}
                                </div>
                              </DisclosureSection>
                            )}
                          </>
                        )}
                        <Field ref={creditSearch} className={addingChapter ? 'gap-2 [&>button]:w-fit' : 'gap-2'}>
                          {releaseIdentity}
                          <FieldTitle>{targetLabel}</FieldTitle>
                          <EntityPicker
                            key={draftDecision?.kind === 'change-target' ? 'changing' : 'editing'}
                            preserveSelectionOnSearch={!!boundTarget}
                            label={targetLabel}
                            inlineResults={addingChapter}
                            placeholder={
                              addingChapter
                                ? m.book_chapter_search_open({}, options)
                                : m.classification_search({}, options)
                            }
                            search={targetChoices(search, field.targets)}
                            src={coverSrc}
                            disabled={frozen}
                            {...(composition ? { disabled: true } : {})}
                            value={draft.value.type === 'value' ? target(draft.value.content) : []}
                            onValueChange={(items) => {
                              if (!editable() || composition) return;
                              if (boundTarget && boundTarget.id !== items[0]?.id) {
                                if (creditSearch.current)
                                  requestDraftDecision({ kind: 'change-target', next: items[0] }, creditSearch.current);
                                return;
                              }
                              if (items.length && createdCreditIdentity) finishCreditOffer();
                              remember(items);
                              edit({
                                ...draft,
                                value: items[0] ? { type: 'value', content: items[0].id } : { type: 'somevalue' },
                              });
                            }}
                          />
                          {boundTarget ? (
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
                              <span className="text-muted-foreground">{m.facts_result_selected({}, options)}</span>
                              <bdi>{boundTarget.title}</bdi>
                              {targetReference}
                              <Button
                                type="button"
                                variant="link"
                                className="ui-control px-0"
                                onClick={(event) =>
                                  requestDraftDecision({ kind: 'change-target', next: undefined }, event.currentTarget)
                                }
                              >
                                {m.subject_choice_clear({}, options)}
                              </Button>
                            </div>
                          ) : (
                            targetReference
                          )}
                          {targetChecking && <p role="status">{m.candidate_loading({}, options)}</p>}
                          {targetFailureText && <p role="alert">{targetFailureText}</p>}
                          {createdCreditIdentity && draft.value.type === 'somevalue' && (
                            <div className="space-y-2 border-s-2 ps-3">
                              {peers.length > 0 && (
                                <p className="text-sm text-muted-foreground">
                                  {m.catalogue_create_search({}, options)}
                                </p>
                              )}
                              {peers.map((id) => (
                                <div
                                  key={id}
                                  className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
                                >
                                  <a
                                    href={subjectHref({ id, label: createdCreditIdentity.label }, locale).href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline"
                                  >
                                    {createdCreditIdentity.label}
                                  </a>{' '}
                                  <ResourceIdentifier
                                    value={id}
                                    peers={[...peers, createdCreditIdentity.id]}
                                    locale={locale}
                                  />
                                </div>
                              ))}
                              <div className="flex flex-wrap items-center gap-x-2">
                                <p className="w-full text-sm text-muted-foreground">
                                  {m.catalogue_create_created({}, options)}
                                </p>
                                <strong>{createdCreditIdentity.label}</strong>
                                <span className="text-sm text-muted-foreground">
                                  {createdCreditIdentity.type === 'schema:Person'
                                    ? m.work_franchise_kind_person({}, options)
                                    : m.work_franchise_kind_organization({}, options)}
                                </span>
                                {peers.length > 0 && (
                                  <ResourceIdentifier value={createdCreditIdentity.id} peers={peers} locale={locale} />
                                )}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  ref={creditOffer}
                                  className="ui-control"
                                  type="button"
                                  aria-label={
                                    m.classification_create_choose({}, options) + ' · ' + createdCreditIdentity.label
                                  }
                                  disabled={!editable() || !handoffReaderLive?.()}
                                  onClick={chooseCreatedCreditIdentity}
                                >
                                  {m.classification_create_choose({}, options)}
                                </Button>
                                <Button
                                  className="ui-control"
                                  type="button"
                                  variant="outline"
                                  onClick={finishCreditOffer}
                                >
                                  {m.classification_create_cancel_return({}, options)}
                                </Button>
                              </div>
                            </div>
                          )}
                          {createdRelatedWork && draft.value.type === 'somevalue' && (
                            <div className="flex min-w-0 flex-wrap items-center gap-2 border-s-2 ps-3">
                              <a
                                className="min-w-0 font-medium underline underline-offset-4 wrap-anywhere"
                                href={subjectHref(createdRelatedWork, locale).href}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <bdi>{createdRelatedWork.label}</bdi>
                              </a>
                              <ResourceDetails label={m.catalogue_technical_details({}, options)} locale={locale}>
                                <dl className="grid min-w-0 gap-3 py-3 text-sm">
                                  <IdentifierDetail
                                    label={m.specialist_identity_subject_id({}, options)}
                                    value={createdRelatedWork.id}
                                    locale={locale}
                                  />
                                  <IdentifierDetail
                                    label={m.specialist_identity_type({}, options)}
                                    value={createdRelatedWork.type}
                                    locale={locale}
                                  />
                                </dl>
                              </ResourceDetails>
                              <Button
                                className="ui-control"
                                ref={chooseRelatedWork}
                                type="button"
                                variant="outline"
                                disabled={!editable() || !handoffReaderLive?.()}
                                onClick={chooseCreatedRelatedWork}
                              >
                                {m.relation_use_created_work({}, options)}
                              </Button>
                            </div>
                          )}
                          {relatedWorkBlocked && <p role="alert">{m.relation_related_work_blocked({}, options)}</p>}
                          {!createdCreditIdentity &&
                            draft.value.type === 'somevalue' &&
                            field?.group === 'credit' &&
                            !!current?.descriptor &&
                            !!handoffReader &&
                            !!handoffReaderLive?.() &&
                            creditIdentityTypes.some((type) => field.targets.includes(type)) && (
                              <Button
                                className="ui-control h-auto w-fit max-w-full whitespace-normal"
                                type="button"
                                variant="outline"
                                disabled={!editable()}
                                onClick={createMissingCreditTarget}
                              >
                                {m.relation_create_credit_target({}, options)}
                              </Button>
                            )}
                          {canCreateRelatedWork && (
                            <Button
                              className={secondaryAction}
                              type="button"
                              variant={addingChapter ? 'link' : 'outline'}
                              disabled={!editable()}
                              onClick={createMissingRelatedWork}
                            >
                              {partHeading
                                ? m.catalogue_part_create({}, options)
                                : m.relation_create_related_work({}, options)}
                            </Button>
                          )}
                        </Field>
                        {directSpoiler && (
                          <ChapterSpoilerField
                            locale={locale}
                            value={
                              spoilerValue &&
                              typeof spoilerValue === 'object' &&
                              'amount' in spoilerValue &&
                              typeof spoilerValue.amount === 'string'
                                ? spoilerValue.amount
                                : undefined
                            }
                            disabled={frozen || (!spoilerPart && draft.qualifiers.length >= 16)}
                            onChange={(amount) => {
                              if (!editable()) return;
                              edit({
                                ...draft,
                                qualifiers: [
                                  ...draft.qualifiers.filter((q) => q !== spoilerPart),
                                  {
                                    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
                                    value: { type: 'value', content: { amount, unit: '1' } },
                                  },
                                ],
                              });
                            }}
                          />
                        )}
                        {directKind && !composition?.reviewCandidate && (
                          <ChapterKindField
                            locale={locale}
                            value={currentKind(draft)}
                            disabled={
                              frozen ||
                              (!!composition && !composition.qualifiersEditable) ||
                              (!currentKind(draft) && draft.qualifiers.length >= 16)
                            }
                            onChange={(kind, label) => {
                              if (!editable() || (composition && !composition.qualifiersEditable)) return;
                              if (kind)
                                remember([
                                  { id: kind, title: label, types: ['skos:Concept'], typeLabel: '', cover: null },
                                ]);
                              edit(replaceKind(draft, kind));
                            }}
                          />
                        )}
                        {directPosition && (
                          <Field>
                            <FieldLabel htmlFor={`${formId}-position`}>
                              {m.catalogue_part_position({}, options)}
                            </FieldLabel>
                            <Input
                              id={`${formId}-position`}
                              value={currentPosition(draft)}
                              disabled={frozen || (!positions.length && draft.qualifiers.length >= 16)}
                              onChange={(event) => {
                                if (!editable()) return;
                                const content = event.currentTarget.value;
                                edit(
                                  content
                                    ? replacePosition(draft, content)
                                    : {
                                        ...draft,
                                        qualifiers: draft.qualifiers.filter((q) => q !== positions[0]),
                                      },
                                );
                              }}
                            />
                          </Field>
                        )}
                        {artist && !handoffReader && !composition && draft.value.type === 'somevalue' && (
                          <AddArtist
                            href={
                              subjectHref({ id, label: pickText(current.public.subject.labels, locale).text }, locale)
                                .href
                            }
                            locale={locale}
                          />
                        )}
                        {role && !rolePart && draft.qualifiers.length < 16 && (
                          <Field ref={roleSearch} className="gap-2">
                            <FieldTitle>
                              {chapterFact ? m.character_person_role({}, options) : name(role.id)}
                            </FieldTitle>
                            <EntityPicker
                              label={name(role.id)}
                              placeholder={m.classification_search({}, options)}
                              search={targetChoices(search, role.targets)}
                              src={coverSrc}
                              disabled={frozen}
                              value={[]}
                              onValueChange={(items) => {
                                if (!editable() || !items[0]) return;
                                remember(items);
                                edit({
                                  ...draft,
                                  qualifiers: [
                                    {
                                      property: { id: role.id, data_type: role.datatype },
                                      value: { type: 'value', content: items[0].id },
                                    },
                                    ...draft.qualifiers,
                                  ],
                                });
                              }}
                            />
                          </Field>
                        )}
                        {draft.value.type === 'somevalue' &&
                          !artist &&
                          !createdRelatedWork &&
                          draft.qualifiers.some((item) => item.property.id === 'schema:sameAs') && (
                            <p className="text-sm">{m.relation_unresolved({}, options)}</p>
                          )}
                        <div className="space-y-3">
                          {clockFields.length > 0 && (
                            <EventFields<Snak>
                              property={field.id}
                              parts={draft.qualifiers}
                              locale={locale}
                              disabled={frozen || (!!composition && !composition.qualifiersEditable)}
                              label={name}
                              make={(part) => part}
                              change={(qualifiers) => edit({ ...draft, qualifiers })}
                            />
                          )}
                          {roleFirst(draft.qualifiers).map((snak) => {
                            if (clockFields.includes(snak.property.id)) return null;
                            if (directSpoiler && snak === spoilerPart) return null;
                            if (directKind && snak.property.id === chapterKind) return null;
                            if (directPosition && snak === positions[0]) return null;
                            const identity = qualifierIdentity(snak);
                            return (
                              <div
                                key={identity}
                                ref={(node) => {
                                  if (node && qualifierFocus.current?.snak === snak)
                                    qualifierFocus.current.target = node;
                                }}
                                role="group"
                                aria-label={name(snak.property.id)}
                                tabIndex={-1}
                                className="flex min-w-0 items-end gap-2 focus-visible:outline-2 focus-visible:outline-ring"
                              >
                                <div className="min-w-0 flex-1">
                                  <fieldset
                                    disabled={
                                      !!composition &&
                                      !(composition.qualifiersEditable && snak.property.id !== field.slotKey) &&
                                      (!composition.positionEditable ||
                                        snak.property.id !== 'schema:position' ||
                                        !field.qualifiers.some((item) => item.id === 'schema:position'))
                                    }
                                  >
                                    <QualifierInput
                                      definition={field.qualifiers.find((item) => item.id === snak.property.id)}
                                      relation={field.id}
                                      locale={locale}
                                      snak={snak}
                                      index={identity}
                                      label={name(snak.property.id)}
                                      purchaseUrlHint={
                                        listingQualifiers && snak.property.id === 'rezics:purchaseUrl'
                                          ? m.relation_purchase_url_hint({}, options)
                                          : undefined
                                      }
                                      scope={formId}
                                      search={search}
                                      target={target}
                                      remember={remember}
                                      disabled={frozen}
                                      onChange={(value) => {
                                        const qualifiers = draft.qualifiers.map((item) => {
                                          if (item !== snak) return item;
                                          const changed = { ...item, value };
                                          qualifierIdentities.current.set(changed, identity);
                                          return changed;
                                        });
                                        edit({ ...draft, qualifiers });
                                      }}
                                    />
                                  </fieldset>
                                </div>
                                <Button
                                  className="ui-control"
                                  variant="outline"
                                  disabled={
                                    !!composition &&
                                    (!composition.qualifiersEditable || snak.property.id === field.slotKey)
                                  }
                                  ref={(node) => {
                                    if (node) qualifierRemoveButtons.current.set(identity, node);
                                    else qualifierRemoveButtons.current.delete(identity);
                                  }}
                                  aria-label={`${m.relation_remove({}, options)}: ${name(snak.property.id)}`}
                                  onClick={(event) => {
                                    if (
                                      !editable() ||
                                      (composition &&
                                        (!composition.qualifiersEditable || snak.property.id === field.slotKey))
                                    )
                                      return;
                                    if (populatedValue(snak.value))
                                      requestDraftDecision(
                                        { kind: 'remove-qualifier', qualifierId: identity, qualifier: snak },
                                        event.currentTarget,
                                      );
                                    else commitQualifierRemoval(identity);
                                  }}
                                >
                                  {m.relation_remove({}, options)}
                                </Button>
                              </div>
                            );
                          })}
                          <details
                            hidden={
                              chapterFact || clockFields.length || field.id === 'wdt:P710'
                                ? !field.qualifiers.some(qualifierAvailable)
                                : !field.qualifiers.length
                            }
                            open={!artist && !partHeading && !chapterFact}
                          >
                            <NativeDisclosureSummary
                              className={artist || partHeading || chapterFact ? 'ui-control text-sm' : 'hidden'}
                            >
                              {partHeading || chapterFact
                                ? m.relation_add_qualifier({}, options)
                                : m.relation_credit_details({}, options)}
                            </NativeDisclosureSummary>
                            {field.slotKey === 'wdt:P642' && (
                              <p className="text-sm text-muted-foreground">
                                {m.work_parts_placement({}, options)}{' '}
                                <a
                                  href={`/${locale}/catalogue/concept`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-destination underline"
                                >
                                  {m.concept_create_title({}, options)} · {m.catalogue_context_new_tab({}, options)}
                                </a>
                              </p>
                            )}
                            <Field>
                              <FieldLabel htmlFor={`${formId}-add-qualifier`}>
                                {m.relation_qualifier({}, options)}
                              </FieldLabel>
                              <Select
                                disabled={!field.qualifiers.some(qualifierAvailable)}
                                value={qualifierDefinition?.id ?? null}
                                onValueChange={(nextSelectValue) => {
                                  if (qualifierAdmission.current !== admission || !visible || !editable()) return;
                                  const definition = field.qualifiers.find(
                                    (item) => item.id === (nextSelectValue ?? '') && qualifierAvailable(item),
                                  );
                                  setQualifierChoice(definition ? { field, definition } : undefined);
                                }}
                              >
                                <SelectTrigger id={`${formId}-add-qualifier`}>
                                  <SelectValue>
                                    {qualifierDefinition?.label ?? m.relation_add_qualifier({}, options)}
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    <SelectItem value={null}>{m.relation_add_qualifier({}, options)}</SelectItem>
                                    {field.qualifiers.filter(qualifierAvailable).map((item) => (
                                      <SelectItem key={item.id} value={item.id}>
                                        {item.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                              <Button
                                className="ui-control"
                                type="button"
                                variant="outline"
                                disabled={!qualifierDefinition && !qualifierHandoff}
                                onClick={addQualifier}
                              >
                                {m.relation_add_qualifier({}, options)}
                              </Button>
                            </Field>
                          </details>
                        </div>
                        {partSource && (
                          <Field orientation="horizontal">
                            <Checkbox
                              nativeButton
                              render={<button type="button" />}
                              id={`${formId}-source`}
                              checked={!!ownSource}
                              disabled={frozen || (!ownSource && draft.references.length >= 16)}
                              onCheckedChange={(checked) => {
                                if (!editable()) return;
                                if (checked && !ownSource && draft.references.length < 16) {
                                  edit({
                                    ...draft,
                                    references: [
                                      ...draft.references,
                                      {
                                        parts: [
                                          {
                                            property: { id: 'schema:citation', data_type: 'wikibase-item' },
                                            value: { type: 'value', content: id },
                                          },
                                          {
                                            property: { id: 'rezics:chapterLocator', data_type: 'string' },
                                            value: { type: 'value', content: partSource },
                                          },
                                        ],
                                      },
                                    ],
                                  });
                                } else if (!checked && ownSource) {
                                  edit({ ...draft, references: draft.references.filter((ref) => ref !== ownSource) });
                                }
                              }}
                            />
                            <FieldLabel className="min-h-11" htmlFor={`${formId}-source`}>
                              {field.id === 'rezics:chapter'
                                ? m.catalogue_part_cite_contents({}, options)
                                : field.id === 'schema:track'
                                  ? m.catalogue_part_cite_tracks({}, options)
                                  : field.id === 'schema:recordingOf'
                                    ? m.catalogue_part_cite_credits({}, options)
                                    : m.work_parts_cite({}, options)}
                            </FieldLabel>
                          </Field>
                        )}
                        {ownSource &&
                          ownSource.parts[1]?.value.type === 'value' &&
                          typeof ownSource.parts[1].value.content === 'string' && (
                            <Field>
                              <FieldLabel htmlFor={formId + '-locator'}>{m.work_parts_locator({}, options)}</FieldLabel>
                              <Input
                                id={formId + '-locator'}
                                value={ownSource.parts[1].value.content}
                                onChange={(event) => {
                                  const content = event.target.value;
                                  edit({
                                    ...draft,
                                    references: draft.references.map((reference) =>
                                      reference === ownSource
                                        ? {
                                            ...reference,
                                            parts: reference.parts.map((snak, index) =>
                                              index === 1 ? { ...snak, value: { type: 'value', content } } : snak,
                                            ),
                                          }
                                        : reference,
                                    ),
                                  });
                                }}
                              />
                            </Field>
                          )}
                        {draft.references.some((ref) => ref !== ownSource) && (
                          <div className="space-y-2">
                            <p className="text-sm font-medium">{m.candidate_source({}, options)}</p>
                            <StatementReferenceGroups
                              references={draft.references.filter((ref) => ref !== ownSource)}
                              locale={locale}
                              label={(id) => pickText(current.names[id] ?? {}, locale)}
                              value={citationValue}
                            />
                          </div>
                        )}
                        <details open={!partSource || !!citation} className="space-y-2">
                          <NativeDisclosureSummary className={partSource ? 'ui-control text-sm' : 'hidden'}>
                            {m.relation_citation({}, options)}
                          </NativeDisclosureSummary>
                          <Field>
                            <FieldLabel htmlFor={`${formId}-citation`}>{m.relation_citation({}, options)}</FieldLabel>
                            <Input
                              ref={citationInput}
                              id={`${formId}-citation`}
                              type="url"
                              value={citation}
                              onChange={(event) => editable() && setCitation(event.target.value)}
                            />
                          </Field>
                          {citationLimit ? (
                            <p role="status" className="text-sm">{m.relation_citation_limit({}, options)}</p>
                          ) : pendingCitation && !addingChapter ? (
                            <p role="status" className="text-sm">
                              {consentField
                                ? m.statement_consent_citation_pending({}, options)
                                : validCitation
                                  ? m.chapter_attach_url({ action: m.relation_add_citation({}, options) }, options)
                                  : m.chapter_complete_url({}, options)}
                            </p>
                          ) : null}
                          {consentField && !pendingCitation && !!draft.references.length && (
                            <p className="text-sm">{m.statement_consent_sourced({}, options)}</p>
                          )}
                          {consentField && !pendingCitation && !draft.references.length && (
                            <div className="space-y-2">
                              <p className="text-sm text-muted-foreground">
                                {m.statement_consent_unsourced({}, options)}
                              </p>
                              <Field orientation="horizontal">
                                <Checkbox
                                  nativeButton
                                  render={<button type="button" />}
                                  className="size-11 after:inset-0 [&_svg]:size-5"
                                  id={`${formId}-own-consent`}
                                  checked={ownConsent}
                                  onCheckedChange={(checked) => editable() && setOwnConsent(checked === true)}
                                />
                                <FieldLabel htmlFor={`${formId}-own-consent`}>
                                  {m.statement_consent_own({}, options)}
                                </FieldLabel>
                              </Field>
                            </div>
                          )}
                          <Button
                            className="ui-control"
                            variant="outline"
                            disabled={!validCitation || citationLimit}
                            onClick={(event) => {
                              if (!editable()) return;
                              if (addingChapter && event.detail === 0)
                                consentFocus.begin(event, mount.active, () => consentOpener.current);
                              const part: Snak = {
                                property: { id: 'schema:url', data_type: 'url' },
                                value: { type: 'value', content: citation },
                              };
                              attached.current.add(part);
                              edit({ ...draft, references: [...draft.references, { parts: [part] }] });
                              setCitation('');
                            }}
                          >
                            {m.relation_add_citation({}, options)}
                          </Button>
                        </details>
                        <div className="flex flex-wrap gap-2">
                          {step && (
                            <p id={`${formId}-chapter-step`} role="status" className="w-full text-sm">
                              {step}
                            </p>
                          )}
                          {(!addingChapter || draftAddress) && (
                            <Button
                              className={secondaryAction}
                              variant={addingChapter ? 'link' : 'outline'}
                              disabled={!draftAddress}
                              onClick={viewRelations}
                            >
                              {addingChapter
                                ? m.chapter_view_relations({}, options)
                                : m.relation_review_slot({}, options)}
                            </Button>
                          )}
                          <Button
                            className="ui-control"
                            ref={consentOpener}
                            aria-describedby={step ? `${formId}-chapter-step` : undefined}
                            disabled={
                              !draftAddress ||
                              pendingCitation ||
                              invalidSource ||
                              missingLocator ||
                              (consentField && frozen) ||
                              invalidClock ||
                              invalidListing ||
                              needsSource ||
                              proposed ||
                              !hasOperation('propose')
                            }
                            onClick={(event) => void prepareProposal(event)}
                          >
                            {addingChapter ? m.chapter_preview({}, options) : m.relation_propose({}, options)}
                          </Button>
                        </div>
                      </>
                    )}
                    {composition && !field && <p role="status">{m.work_parts_not_admitted({}, options)}</p>}
                  </fieldset>
                </ContentItemFrame>
                {confirmation !== 'propose' && slot && field && current.page && (
                  <section
                    ref={candidatePageBoundary}
                    tabIndex={-1}
                    onFocus={(event) => {
                      if (addingChapter && event.target === event.currentTarget)
                        event.currentTarget.scrollIntoView?.({ block: 'start' });
                    }}
                    className="scroll-mt-24 space-y-4 border-t pt-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    aria-label={comparisonHeading}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
                      <ContentItemHeading level={2} className="text-lg font-semibold">
                        {comparisonHeading}
                      </ContentItemHeading>
                      {!composition?.reviewCandidate && (
                        <Button
                          type="button"
                          variant="link"
                          className="ui-control px-0"
                          onClick={() => draftBoundary.current?.focus()}
                        >
                          {m.rw_relations_back_draft({}, options)}
                        </Button>
                      )}
                    </div>
                    {publicRead?.subject.resolution[slot.property] === 'unresolved' && (
                      <p>{m.relation_unresolved_selection({}, options)}</p>
                    )}
                    {!addingChapter && !field.singleParent && (
                      <p className="text-sm text-muted-foreground">{m.relation_slot_hint({}, options)}</p>
                    )}
                    <p className="min-w-0 font-medium">
                      {artist ? targetLabel : field.label}
                      {!field.singleParent && <> · {slot.target ? slotParticipant(slot.target) : slot.sameAs}</>}
                      {slot.key && <> · {slotParticipant(slot.key)}</>}
                    </p>
                    <ResourceDetails label={m.catalogue_technical_details({}, options)} locale={locale}>
                      <dl className="space-y-3">
                        <IdentifierDetail label={m.work_parts_holder({}, options)} value={id} locale={locale} />
                        <IdentifierDetail
                          label={m.relation_property({}, options)}
                          value={slot.property}
                          locale={locale}
                        />
                        {slotTarget && (
                          <IdentifierDetail label={m.relation_target({}, options)} value={slotTarget} locale={locale} />
                        )}
                        {slot.key && (
                          <IdentifierDetail
                            label={field.slotKey ? name(field.slotKey) : m.relation_qualifier({}, options)}
                            value={slot.key}
                            locale={locale}
                          />
                        )}
                      </dl>
                    </ResourceDetails>
                    {!current.page.candidates.length && (
                      <p
                        ref={candidatePageEmpty}
                        role="status"
                        tabIndex={-1}
                        className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {m.candidate_empty({}, options)}
                      </p>
                    )}
                    <ul className="space-y-3">
                      {current.page.candidates.map((item) => (
                        <li key={item.id}>
                          <ContentItemFrame as="div" className="min-w-0 space-y-3 border-t py-4">
                            <ContentItemHeading level={3} className="text-base font-semibold">
                              {pinnedName(item.statement.property.id, item.release)}
                            </ContentItemHeading>
                            <Statement
                              statement={item.statement}
                              publicRead={comparison ?? current.public}
                              names={pinnedNames(item.release)}
                              locale={locale}
                            />
                            <p>
                              {item.decision === 'accepted'
                                ? m.relation_accepted({}, options)
                                : item.decision === 'rejected'
                                  ? m.relation_rejected({}, options)
                                  : m.relation_unreviewed({}, options)}
                              {item.rank && item.rank !== 'deprecated'
                                ? ` · ${item.rank === 'preferred' ? m.relation_preferred({}, options) : m.relation_normal({}, options)}`
                                : ''}
                            </p>
                            <details className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                              <NativeDisclosureSummary>
                                {item.source && 'source' in item.source
                                  ? m.candidate_provenance({}, options)
                                  : m.candidate_editorial({}, options)}
                              </NativeDisclosureSummary>
                              <p>
                                {m.work_parts_candidate({}, options)}{' '}
                                <ResourceIdentifier
                                  full
                                  value={item.id}
                                  label={m.work_parts_candidate({}, options)}
                                  locale={locale}
                                />
                              </p>
                              {item.source && 'source' in item.source && (
                                <>
                                  <p>{candidateProviderName(item.source.source)}</p>
                                  <CandidateSourceIdentity source={item.source} locale={locale} />
                                </>
                              )}
                            </details>
                            <Button
                              className="ui-control"
                              variant="outline"
                              disabled={frozen || item.retracted !== null || item.rank === 'deprecated'}
                              onClick={() => {
                                if (!editable()) return;
                                if (candidate?.id !== item.id || candidate?.head !== item.head) {
                                  lifetime.retire();
                                  draftRevision.current++;
                                }
                                setCandidate(item);
                                setResult(undefined);
                                setFailure(undefined);
                                request.current = undefined;
                              }}
                            >
                              {item.retracted !== null
                                ? m.candidate_retracted({}, options)
                                : item.rank === 'deprecated'
                                  ? m.relation_deprecated({}, options)
                                  : m.candidate_review({}, options)}
                            </Button>
                          </ContentItemFrame>
                        </li>
                      ))}
                    </ul>
                    {current.page.next && (
                      <Button
                        className="ui-control"
                        variant="outline"
                        disabled={frozen}
                        onClick={(event) => load(slot, current.page!.next!, nativeSession.current, event)}
                      >
                        {m.candidate_more({}, options)}
                      </Button>
                    )}
                    {candidate &&
                      !consentEntry &&
                      field.disclosure === 'sourceOrConsent' &&
                      !candidate.statement.references.length &&
                      candidate.retracted === null && (
                        <StatementConsentLink
                          address={{ id, property: field.id, candidate: candidate.id, ...(slot ? { slot } : {}) }}
                          label={pickText(current.public.subject.labels, locale).text}
                          locale={locale}
                        />
                      )}
                    {candidate && (
                      <div className="space-y-4">
                        {releaseIdentity && !confirmation && (
                          <div className="space-y-1">
                            <p className="font-medium">{holder}</p>
                            {releaseIdentity}
                          </div>
                        )}
                        <div className="grid gap-4 sm:grid-cols-2">
                          <section className="min-w-0">
                            <ContentItemFrame as="div" className="min-w-0 space-y-3 rounded-xl bg-muted p-4">
                              <ContentItemHeading level={3} className="font-semibold">
                                {m.candidate_current({}, options)}
                              </ContentItemHeading>
                              {creditUnconfirmed ? (
                                <p role="status">{m.relation_credit_unconfirmed({}, options)}</p>
                              ) : publicRead && currentSlot?.length ? (
                                currentSlot.map((item) => (
                                  <Statement
                                    key={item.id}
                                    statement={item}
                                    publicRead={publicRead}
                                    names={pinnedNames(item.rezics?.release)}
                                    locale={locale}
                                  />
                                ))
                              ) : (
                                <p>{m.candidate_no_current({}, options)}</p>
                              )}
                            </ContentItemFrame>
                          </section>
                          <section className="min-w-0">
                            <ContentItemFrame as="div" className="min-w-0 space-y-3 rounded-xl bg-card p-4">
                              <ContentItemHeading level={3} className="font-semibold">
                                {m.candidate_proposed({}, options)}
                              </ContentItemHeading>
                              <Statement
                                statement={candidate.statement}
                                publicRead={comparison ?? current.public}
                                names={pinnedNames(candidate.release)}
                                locale={locale}
                              />
                            </ContentItemFrame>
                          </section>
                        </div>
                        {failure?.refreshed && decisionFailure}
                        <p
                          role="status"
                          ref={decisionReceipt}
                          tabIndex={-1}
                          className="scroll-mt-24 focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          {selected
                            ? m.candidate_selected({}, options)
                            : result?.kind === 'pending'
                              ? m.candidate_pending({}, options)
                              : candidate.decision === 'accepted'
                                ? m.candidate_accepted({}, options)
                                : candidate.decision === 'rejected'
                                  ? m.relation_rejected({}, options)
                                  : m.relation_unreviewed({}, options)}
                        </p>
                        {!selected &&
                          !creditUnconfirmed &&
                          result?.kind !== 'pending' &&
                          !confirmation &&
                          (allows('accept') || allows('reject') || allows('adopt')) && (
                            <>
                              {candidate.decision === 'accepted' && allows('adopt') && (
                                <Field>
                                  <FieldLabel htmlFor={`${formId}-rank`}>{m.relation_rank({}, options)}</FieldLabel>
                                  <Select
                                    value={rank}
                                    disabled={frozen}
                                    onValueChange={(next) => {
                                      if (editable() && (next === 'normal' || next === 'preferred')) setRank(next);
                                    }}
                                  >
                                    <SelectTrigger id={`${formId}-rank`}>
                                      <SelectValue>
                                        {rank === 'preferred'
                                          ? m.relation_preferred({}, options)
                                          : m.relation_normal({}, options)}
                                      </SelectValue>
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectGroup>
                                        <SelectItem value="normal">{m.relation_normal({}, options)}</SelectItem>
                                        <SelectItem value="preferred">{m.relation_preferred({}, options)}</SelectItem>
                                      </SelectGroup>
                                    </SelectContent>
                                  </Select>
                                </Field>
                              )}
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  className="ui-control"
                                  disabled={
                                    frozen ||
                                    candidate.retracted !== null ||
                                    !allows(candidate.decision === 'accepted' ? 'adopt' : 'accept')
                                  }
                                  onClick={() =>
                                    editable() &&
                                    allows(candidate.decision === 'accepted' ? 'adopt' : 'accept') &&
                                    setConfirmation(candidate.decision === 'accepted' ? 'adopt' : 'accept')
                                  }
                                >
                                  {candidate.decision === 'accepted'
                                    ? m.candidate_adopt({}, options)
                                    : m.candidate_accept({}, options)}
                                </Button>
                                {candidate.decision !== 'rejected' && (
                                  <Button
                                    className="ui-control"
                                    variant="outline"
                                    disabled={frozen || !allows('reject')}
                                    onClick={() => editable() && allows('reject') && setConfirmation('reject')}
                                  >
                                    {m.relation_reject({}, options)}
                                  </Button>
                                )}
                              </div>
                            </>
                          )}
                        {selected && publicRead && (
                          <a
                            className="text-primary underline"
                            href={
                              subjectHref({ id, label: pickText(publicRead.subject.labels, locale).text }, locale).href
                            }
                          >
                            {m.candidate_view_public({}, options)}
                          </a>
                        )}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )
      )}
      {proposed && !consentEntry && !concealed && !selected && !result && (
        <p
          role="status"
          tabIndex={-1}
          ref={consentReceipt}
          className="scroll-mt-24 font-medium focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.relation_proposed({}, options)}
        </p>
      )}
      {proposedId && !consentEntry && !current?.page?.candidates.some((item) => item.id === proposedId) && (
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span>{m.work_parts_candidate({}, options)}</span>
          <ResourceIdentifier label={m.work_parts_candidate({}, options)} value={proposedId} locale={locale} />
        </div>
      )}
      {confirmation && !concealed && (
        <ContentItemFrame
          as="div"
          role="group"
          aria-label={m.candidate_confirm_title({ action }, options)}
          className="min-w-0 space-y-3 rounded-xl bg-card p-4 sm:p-5"
        >
          <ContentItemHeading level={2} className="font-semibold">
            {m.candidate_confirm_title({ action }, options)}
          </ContentItemHeading>
          {(confirmation === 'propose' || releaseIdentity) && current && field && (
            <p
              ref={consentReview}
              tabIndex={-1}
              className="scroll-mt-24 text-lg font-medium focus-visible:outline-2 focus-visible:outline-ring"
            >
              {holder}
            </p>
          )}
          {releaseIdentity}
          {!reviewingConsent && (
            <p>
              {confirmation === 'adopt'
                ? m.relation_confirm_adopt({}, options)
                : confirmation === 'accept'
                  ? m.candidate_confirm_accept({}, options)
                  : confirmation === 'reject'
                    ? m.relation_confirm_reject({}, options)
                    : addingChapter
                      ? m.chapter_confirm({}, options)
                      : m.relation_confirm_propose({}, options)}
            </p>
          )}
          {confirmation === 'propose' && creditUnconfirmed && (
            <p role="status">{m.relation_credit_unconfirmed({}, options)}</p>
          )}
          {confirmation === 'propose' && !creditUnconfirmed && !reviewingConsent && publicRead && !!currentSlot?.length && (
            <div className="space-y-3">
              <h3 className="font-medium">{m.candidate_current({}, options)}</h3>
              {currentSlot.map((item) => (
                <Statement
                  key={item.id}
                  statement={item}
                  publicRead={publicRead}
                  names={pinnedNames(item.rezics?.release)}
                  locale={locale}
                />
              ))}
              <h3 className="font-medium">{m.candidate_proposed({}, options)}</h3>
            </div>
          )}
          {confirmation === 'propose' && current && (
            <Statement
              statement={draft}
              publicRead={comparison ?? current.public}
              names={current.names}
              locale={locale}
              picked={current.authority?.disclosure === 'available' ? picked.current : undefined}
            />
          )}
          {reviewingConsent && (
            <p>
              {draft.references.length
                ? m.statement_consent_sourced({}, options)
                : m.statement_consent_proposal_review({}, options)}
            </p>
          )}
          {confirmation !== 'propose' && candidate && current && (
            <Statement
              statement={candidate.statement}
              publicRead={comparison ?? current.public}
              names={pinnedNames(candidate.release)}
              locale={locale}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              disabled={busy || targetChecking || (!!failure && !failure.refreshed && failure.reason !== 'unavailable')}
              onClick={confirm}
            >
              {action}
            </Button>
            <Button
              className="ui-control"
              variant="outline"
              disabled={busy || !!request.current}
              onClick={(event) => {
                if (!lifetime.active() || running.current || request.current) return;
                if (confirmation === 'propose') consentFocus.begin(event, lifetime.active, () => consentOpener.current);
                setConfirmation(undefined);
              }}
            >
              {m.candidate_cancel({}, options)}
            </Button>
          </div>
        </ContentItemFrame>
      )}
      {(current || reading.current) && !confirmation && !uncertain && (!actionsUnavailable || failure) && (
        <div className="flex flex-wrap gap-2">
          <Button className="ui-control" variant="outline" disabled={busy || targetChecking} onClick={reload}>
            {failure && !failure.refreshed && reading.current
              ? m.statement_consent_retry_page({}, options)
              : m.candidate_reload({}, options)}
          </Button>
          {reading.current?.slot && reading.current.cursor && (
            <Button
              className="ui-control"
              variant="outline"
              disabled={busy || targetChecking}
              onClick={(event) => load(slot, undefined, nativeSession.current, event)}
            >
              {m.statement_consent_restart({}, options)}
            </Button>
          )}
        </div>
      )}
    </section>
  ) : null;
  return (
    <>
      {navigation ? departure : visible && <RelationEditorNavigation {...navigationState} />}
      {content}
    </>
  );
}

function QualifierInput({
  definition,
  relation,
  locale,
  snak,
  index,
  label,
  purchaseUrlHint,
  scope,
  search,
  target,
  remember,
  disabled,
  onChange,
}: {
  definition: RelationQualifier | undefined;
  relation?: string;
  locale?: string;
  snak: Snak;
  index: number;
  label: string;
  purchaseUrlHint?: string | undefined;
  scope?: string | undefined;
  search: ScopedTargetSearch;
  target: (value: unknown) => EntityPickerSubject[];
  remember: (items: EntityPickerSubject[]) => void;
  disabled: boolean;
  onChange: (value: Snak['value']) => void;
}) {
  const inputId = useId();
  const controlId = `${scope ?? inputId}-qualifier-${index}`;
  const value = snak.value.type === 'value' ? snak.value.content : undefined;
  if (relation && locale && definition && sourceSpoiler(relation, definition)) {
    const options = { locale: locale as never };
    const amount = value && typeof value === 'object' && 'amount' in value ? value.amount : null;
    const levels = new Map([
      ['+0', m.release_search_spoilers_0({}, options)],
      ['+1', m.release_search_spoilers_1({}, options)],
      ['+2', m.release_search_spoilers_2({}, options)],
    ]);
    return (
      <Field>
        <FieldLabel htmlFor={controlId}>{label}</FieldLabel>
        <Select
          disabled={disabled}
          value={typeof amount === 'string' ? amount : null}
          onValueChange={(level) => {
            if (level && levels.has(level)) onChange({ type: 'value', content: { amount: level, unit: '1' } });
          }}
        >
          <SelectTrigger id={controlId}>
            <SelectValue>{typeof amount === 'string' ? levels.get(amount) : null}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {Array.from(levels, ([level, name]) => (
                <SelectItem key={level} value={level}>
                  {name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    );
  }
  const choices = definition && locale ? workRoles(definition.id, locale) : undefined;
  if (choices)
    return (
      <Field>
        <FieldLabel htmlFor={controlId}>{label}</FieldLabel>
        <Select
          items={choices}
          disabled={disabled}
          value={typeof value === 'string' && value ? value : null}
          onValueChange={(next) => {
            if (next && choices.some((c) => c.value === next)) onChange({ type: 'value', content: next });
          }}
        >
          <SelectTrigger id={controlId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {choices.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    );
  if (
    definition?.datatype === 'monolingualtext' &&
    typeof value === 'object' &&
    value &&
    'language' in value &&
    'text' in value &&
    typeof value.text === 'string'
  ) {
    return (
      <Field>
        <FieldLabel htmlFor={controlId}>
          {label} · {String(value.language)}
        </FieldLabel>
        <Input
          id={controlId}
          disabled={disabled}
          value={value.text}
          onChange={(event) =>
            onChange({ type: 'value', content: { language: String(value.language), text: event.target.value } })
          }
        />
      </Field>
    );
  }
  if (definition?.datatype === 'wikibase-item')
    return (
      <Field className="gap-2">
        <FieldTitle>{label}</FieldTitle>
        <EntityPicker
          label={label}
          search={definition.targets.length ? targetChoices(search, definition.targets) : search}
          src={coverSrc}
          disabled={disabled}
          value={value ? target(value) : []}
          onValueChange={(items) => {
            remember(items);
            onChange({ type: 'value', content: items[0]?.id ?? '' });
          }}
        />
      </Field>
    );
  return (
    <Field>
      <FieldLabel htmlFor={controlId}>{label}</FieldLabel>
      <Input
        id={controlId}
        type={purchaseUrlHint ? 'url' : undefined}
        placeholder={purchaseUrlHint ? 'https://…' : undefined}
        aria-invalid={purchaseUrlHint && !catalogueDestinationUrl(value) ? true : undefined}
        aria-describedby={purchaseUrlHint ? `${controlId}-hint` : undefined}
        disabled={disabled}
        value={typeof value === 'string' ? value : ''}
        readOnly={typeof value !== 'string'}
        onChange={(event) => onChange({ type: 'value', content: event.target.value })}
      />
      {purchaseUrlHint && <FieldDescription id={`${controlId}-hint`}>{purchaseUrlHint}</FieldDescription>}
    </Field>
  );
}

function TargetRow({
  label,
  target,
  other,
  peers = [],
  locale,
}: {
  label: string;
  peers?: string[];
  target: EntityPickerSubject;
  other: EntityPickerSubject | undefined;
  locale: string;
}) {
  const namesakes = other && target.title === other.title ? [...peers, other.id] : peers;
  return (
    <div className="flex flex-wrap items-baseline gap-x-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <bdi>{target.title}</bdi>
        {namesakes.length > 0 && <ResourceIdentifier value={target.id} peers={namesakes} locale={locale} />}
      </dd>
    </div>
  );
}

function participantComparison(
  read: SubjectRead,
  slot: RelationSlot,
  picked: Record<string, EntityPickerSubject>,
  locale: string,
) {
  const related = { ...read.related };
  for (const id of [slot.target, slot.key]) {
    if (!id || related[id] || !picked[id]?.title) continue;
    related[id] = { labels: { [locale]: picked[id].title } };
  }
  return { ...read, related };
}

function Statement({
  id,
  picked,
  statement,
  publicRead,
  names,
  locale,
}: {
  id?: string;
  picked?: Record<string, EntityPickerSubject> | undefined;
  statement: RelationDraft;
  publicRead: SubjectRead;
  names: Record<string, Record<string, string>>;
  locale: string;
}) {
  function value(snak: Snak) {
    const content = <CandidateValue snak={snak} related={publicRead.related} locale={locale} />;
    if (
      snak.property.data_type !== 'wikibase-item' ||
      snak.value.type !== 'value' ||
      typeof snak.value.content !== 'string'
    )
      return content;
    const subject = snak.value.content;
    const label = pickText(publicRead.related[subject]?.labels ?? {}, locale).text;
    const target = picked?.[subject];
    const selected = target?.id === subject && target.title === label ? target : undefined;
    const peers = relationTargetPeers(publicRead.related, subject, label, locale);
    const distinction = entityPickerDistinction(selected);
    if (!distinction && !peers.length) return content;
    return (
      <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
        {content}
        <TargetDistinction target={selected} locale={locale} />
        {!distinction?.preview && peers.length > 0 && (
          <ResourceIdentifier value={subject} peers={peers} locale={locale} />
        )}
      </span>
    );
  }
  return (
    <div id={id} data-relation-statement className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      {value(statement)}
      {roleFirst(statement.qualifiers).map((snak, index) => (
        <div key={index}>
          <span className="text-muted-foreground">
            {creditLabel(snak.property.id, locale) ||
              pickText(names[snak.property.id] ?? {}, locale).text ||
              snak.property.id}
            :{' '}
          </span>
          {value(snak)}
        </div>
      ))}
      <StatementReferenceGroups
        references={statement.references}
        locale={locale}
        label={(id) => pickText(names[id] ?? {}, locale)}
        value={(part) => (
          <CandidateValue
            snak={part}
            related={
              part.property.id === 'schema:citation' &&
              part.value.type === 'value' &&
              part.value.content === publicRead.subject.id
                ? { [publicRead.subject.id]: { labels: publicRead.subject.labels } }
                : publicRead.related
            }
            locale={locale}
          />
        )}
      />
    </div>
  );
}

import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Check, LockKeyhole, Plus, Tag, Pencil, Trash2 } from 'lucide-react';
import { mapPicker } from '../../search/picker-suggestions';
import { distinguishTargets, scopedChoices, type ScopedTargetSearch } from './credit-fields';
import { ResourceIdentifier } from '../../resource-identifier';
import { DefinitionGuideLink } from './definition-guide-view';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { Release } from '@rezics/definitions';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { pageText } from '../pages/reading-values';
import { useClassificationBrowser } from '../pages/subject-classification-browser';
import type { ClassificationWindow, ClassificationWindowReader } from '../pages/subject-classification-window';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { CandidateReview } from '../../subject/candidate-review';
import { candidateSlotForStatement } from '../../subject/relation-candidates';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import {
  advanceChangedSetReview,
  changedSetFingerprint,
  factChanged,
  factHolder,
  factLocked,
  sealFacts,
  sendFacts,
  type ChangedSetReview,
  type FactDraft,
  type FactsCurrent,
  type FactsTransport,
} from './subject-facts';
import { correctionProposalAvailability, type EditorRead, type StatementInput } from './statement-editor';
import {
  claimClassificationReturn,
  classificationCreateHref,
  classificationCreatedTypeAdmitted,
  classificationMissingConceptAdmitted,
  classificationMissingConceptTargets,
  classificationStatementInput,
  classificationTargetUnchosen,
  createClassificationCreateHandoff,
  currentEditorReturnPath,
  discardClassificationCreateHandoff,
  restoreClassificationDrafts,
  snapshotClassificationDrafts,
  type CreatedClassificationIdentity,
} from './classification-create-return';
import { candidateContext, type CandidateTransport } from '../../subject/candidates';
import { EditorFailure, StatementFields } from './statement-editor-view';
import {
  catalogueEditor,
  useCurrentReadingActive,
  useCurrentReadingVisible,
  useEditorLifetime,
} from './editor-lifetime';
import { factStatementFeedback, StatementViolationFeedback } from './fact-violation-feedback';
import {
  applyReuse,
  captureReuse,
  cloneReferenceGroup,
  type ReuseCapture,
  type ReuseRefusal,
  type ReuseSource,
} from './reference-reuse';
import {
  bindClassificationReview,
  selectedClassificationTarget,
  withClassificationWindow,
  classificationAdmitted,
  classificationChanges,
  classificationConfirmable,
  classificationNeedsDeparture,
  focusableClassificationHolder,
  hasAuthoredClassificationContent,
  retainOrphanedClassificationDiagnostic,
  type RemovedHolderDiagnostic,
} from './character-classification-review';
import {
  classificationFieldLabels,
  ClassificationReviewWorkspace,
  ClassificationSelectedValues,
} from './character-classification-review-view';

/** Native definition grouping owns admission; callers only choose which emitted fields to present. */
export function classificationFields(
  release: Release,
  type: string,
  properties: readonly string[] = release.types[type]?.properties ?? [],
): string[] {
  return [...new Set(properties)].filter(
    (property) =>
      release.properties[property]?.datatype === 'wikibase-item' &&
      release.properties[property]?.relation?.group === 'classification' &&
      !!release.types[type]?.properties.includes(property),
  );
}

const actionClassName = 'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export type CharacterClassificationProps = {
  onPick?: (item: EntityPickerSubject) => void;
  onHold?: (property: string, holding: boolean) => void;
  property: string;
  read: FactsCurrent;
  locale: string;
  search: ScopedTargetSearch;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  draft?: FactDraft | undefined;
  onDraft?: (draft: FactDraft | undefined) => void;
  readWindow?: ClassificationWindowReader | undefined;
  onWindow?: (property: string, page: ClassificationWindow) => void;
  parentBusy?: boolean;
  reviewChangedSet?: () => void;
  distinguishProperty?: boolean;
  requireProfileAdvice?: boolean;
  onReuse?: (index: number) => void;
  focusReference?: { index: number; nonce: number } | undefined;
  onReadCurrent?: () => void;
  handoffToken?: string;
  openCreate?: (href: string) => void;
  handoffReader?: string;
  handoffReaderLive?: () => boolean;
  missingCreate?: {
    identity?: CreatedClassificationIdentity;
    blocked?: 'sealed' | 'edited' | 'unadmitted' | 'invalid';
    onCreate?: () => void;
    onChoose?: () => void;
    onCancel?: () => void;
  };
};

/** A property leaving the release removes admission, while its private work keeps its keyed holder. */
export function CharacterClassifications({
  properties,
  changedSetReview = false,
  ...props
}: Omit<CharacterClassificationProps, 'property' | 'onHold' | 'draft' | 'onDraft' | 'missingCreate'> & {
  properties: string[];
  changedSetReview?: boolean;
}) {
  if (changedSetReview) return <CharacterClassificationSet properties={properties} {...props} />;
  return <IndependentClassifications properties={properties} {...props} />;
}

function IndependentClassifications({
  properties,
  ...props
}: Omit<CharacterClassificationProps, 'property' | 'onHold' | 'draft' | 'onDraft'> & { properties: string[] }) {
  const [held, setHeld] = useState<string[]>([]);
  const onHold = useCallback((property: string, holding: boolean) => {
    setHeld((previous) =>
      previous.includes(property) === holding
        ? previous
        : holding
          ? [...previous, property]
          : previous.filter((item) => item !== property),
    );
  }, []);
  return [...new Set([...properties, ...held])].map((property) => (
    <CharacterClassification key={property} {...props} property={property} onHold={onHold} />
  ));
}

const CharacterClassificationSet = catalogueEditor(CharacterClassificationSetLive);

function CharacterClassificationSetLive({
  properties,
  read,
  requireProfileAdvice,
  locale,
  search,
  transport,
  readWindow,
  review,
  handoffToken,
  openCreate,
  handoffReader = '',
  handoffReaderLive = () => false,
}: Omit<CharacterClassificationProps, 'property' | 'onHold' | 'draft' | 'onDraft' | 'missingCreate'> & {
  properties: string[];
}) {
  const [drafts, setDrafts] = useState<FactDraft[]>([]);
  const [operation, setOperation] = useState<'read' | 'submit' | null>(null);
  const busy = operation !== null;
  const [changedReview, setChangedReview] = useState<ChangedSetReview>({ status: 'closed' });
  const [reuse, setReuse] = useState<{
    source: ReuseSource;
    selected: string[];
    capture: ReuseCapture;
    applied: { holder: string; property: string; index: number }[];
    refused: { holder: string; property: string; reason: ReuseRefusal }[];
    trigger: HTMLButtonElement | null;
  } | null>(null);
  const [focusCopy, setFocusCopy] = useState<{ holder: string; index: number; nonce: number } | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<'review' | 'reuse' | null>(null);
  const [orphans, setOrphans] = useState<RemovedHolderDiagnostic[]>([]);
  const [overlay, setOverlay] = useState<EditorRead | null>(null);
  const running = useRef(false);
  const lifetime = useEditorLifetime();
  const reviewLive = useRef(review);
  reviewLive.current = review;
  const draftsLive = useRef(drafts);
  draftsLive.current = drafts;
  const [choices, setChoices] = useState<Record<string, { id: string; label: string; type: string }>>({});
  const [offered, setOffered] = useState<CreatedClassificationIdentity>();
  const [offeredHolder, setOfferedHolder] = useState<string>();
  const [offeredProperty, setOfferedProperty] = useState<string>();
  const claimed = useRef(false);
  const cancelledHolder = useRef<string | undefined>(undefined);
  const returning = useRef(false);
  const subjectId = read.public.subject.id;
  const subjectRef = useRef(subjectId);
  if (subjectRef.current !== subjectId) {
    subjectRef.current = subjectId;
    pendingFocus.current = null;
    setDrafts([]);
    setChangedReview({ status: 'closed' });
    setReuse(null);
    setOrphans([]);
    setOverlay(null);
    setOperation(null);
    running.current = false;
    setChoices({});
    setOffered(undefined);
    setOfferedHolder(undefined);
    setOfferedProperty(undefined);
    claimed.current = false;
  }
  useEffect(() => {
    if (!handoffToken || claimed.current) return;
    claimed.current = true;
    if (!handoffReaderLive() || !lifetime.active()) {
      discardClassificationCreateHandoff(handoffToken);
      return;
    }
    const claimedHandoff = claimClassificationReturn(handoffToken, subjectId, handoffReader);
    if (!claimedHandoff) return;
    setDrafts(restoreClassificationDrafts(claimedHandoff.drafts));
    setChangedReview(
      claimedHandoff.reviewFingerprint
        ? { status: 'stale', fingerprint: claimedHandoff.reviewFingerprint }
        : { status: 'closed' },
    );
    if (claimedHandoff.phase === 'returned' && claimedHandoff.identity) {
      setOffered(claimedHandoff.identity);
      setOfferedHolder(claimedHandoff.holder);
      setOfferedProperty(claimedHandoff.propertyId);
    } else cancelledHolder.current = claimedHandoff.holder;
    return () => {
      if (!returning.current) discardClassificationCreateHandoff(handoffToken);
    };
  }, [handoffToken, handoffReader, handoffReaderLive, lifetime, subjectId]);
  useLayoutEffect(() => {
    if (!cancelledHolder.current) return;
    const region = surface.current;
    const holder = cancelledHolder.current;
    cancelledHolder.current = undefined;
    if (!region || !lifetime.active() || region.ownerDocument.activeElement !== region.ownerDocument.body) return;
    const heading = [...region.querySelectorAll<HTMLElement>('[data-fact-holder]')].find(
      (node) => node.dataset.factHolder === holder,
    );
    heading
      ?.closest('[data-classification-property]')
      ?.querySelector<HTMLInputElement>('input[role="combobox"]:not(:disabled)')
      ?.focus();
  }, [drafts, lifetime]);
  const current: FactsCurrent = overlay && overlay.ok ? overlay : read;
  const [pages, setPages] = useState<Record<string, ClassificationWindow>>({});
  const rememberWindow = useCallback((property: string, page: ClassificationWindow) => {
    setPages((previous) => (previous[property] === page ? previous : { ...previous, [property]: page }));
  }, []);
  const observed = useRef(current.public.subject);
  if (observed.current !== current.public.subject) {
    observed.current = current.public.subject;
    setPages({});
  }
  const readFailed = overlay != null && !overlay.ok;
  const proposal = requireProfileAdvice ? correctionProposalAvailability(current.actions) : 'allowed';
  const changes = classificationChanges(drafts);
  const blocked = proposal !== 'allowed' && changes.some((draft) => !draft.command);
  const admitted = new Set(properties.filter((property) => classificationAdmitted(current, property)));
  const fingerprint = changes.length ? changedSetFingerprint(changes) : '';
  const nextReview = advanceChangedSetReview(changedReview, fingerprint);
  if (
    nextReview.status !== changedReview.status ||
    (nextReview.status !== 'closed' &&
      changedReview.status !== 'closed' &&
      nextReview.fingerprint !== changedReview.fingerprint)
  )
    setChangedReview(nextReview);
  const held = drafts
    .filter((draft) => !!draft.command || classificationNeedsDeparture(draft))
    .map((draft) => draft.property);
  const fields = [...new Set([...properties, ...held])];
  const visible = useCurrentReadingVisible();
  useLayoutEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (!visible || !target || !lifetime.active()) return;
    const region = surface.current?.querySelector<HTMLElement>(
      target === 'review' ? '[data-classification-review]' : '[data-classification-reuse]',
    );
    region?.focus();
    region?.scrollIntoView?.({ block: 'start' });
  }, [changedReview, reuse, visible, lifetime]);
  const wasVisible = useRef(visible);
  if (wasVisible.current !== visible) {
    wasVisible.current = visible;
    if (!visible) setPages({});
    running.current = false;
    setOperation(null);
    if (!visible && requireProfileAdvice) setOverlay(null);
    if (!visible)
      setDrafts((previous) =>
        previous.map((draft) =>
          draft.command && !draft.result ? { ...draft, result: { ok: false, reason: 'uncertain' } } : draft,
        ),
      );
  }
  function assign(property: string, next: FactDraft | undefined) {
    if (!lifetime.active()) return;
    const original = drafts.find((draft) => draft.property === property);
    if (!next && pages[property])
      setPages((previous) => {
        const updated = { ...previous };
        delete updated[property];
        return updated;
      });
    if (
      choices[property] &&
      (next?.statement.value.type !== 'value' || next.statement.value.content !== choices[property].id)
    ) {
      setChoices((previous) => {
        const updated = { ...previous };
        delete updated[property];
        return updated;
      });
    }
    if (original && next === undefined) setOrphans((items) => retainOrphanedClassificationDiagnostic(original, items));
    setDrafts((previous) =>
      next
        ? [...previous.filter((draft) => draft.property !== property), next]
        : previous.filter((draft) => draft.property !== property),
    );
  }
  function openHolder(holder: string, index?: number) {
    if (!lifetime.active() || !draftsLive.current.some((draft) => factHolder(draft) === holder)) return;
    const heading = [...(surface.current?.querySelectorAll<HTMLElement>('[data-fact-holder]') ?? [])].find(
      (node) => node.dataset.factHolder === holder,
    );
    if (!heading?.isConnected || heading.closest('[hidden], [inert]')) return;
    if (index != null) setFocusCopy((previous) => ({ holder, index, nonce: (previous?.nonce ?? 0) + 1 }));
    heading.focus();
    heading.scrollIntoView?.({ block: 'center' });
  }
  function jumpTo(holder: string) {
    if (!lifetime.active()) return;
    const focusable = focusableClassificationHolder(holder, drafts, orphans);
    setChangedReview(advanceChangedSetReview(changedReview, fingerprint, true));
    if (focusable) openHolder(focusable);
  }
  function openReview() {
    if (!lifetime.active() || !changes.length || running.current) return;
    pendingFocus.current = 'review';
    setChangedReview({ status: 'current', fingerprint });
  }
  async function confirm() {
    if (!lifetime.active() || running.current || blocked) return;
    if (
      !classificationConfirmable({
        drafts,
        reviewCurrent: changedReview.status === 'current',
        admitted,
        readFailed,
      })
    )
      return;
    running.current = true;
    const sealed = sealFacts(current.public.subject.id, current.release, changes);
    const byHolder = new Map(sealed.map((draft) => [factHolder(draft), draft]));
    setDrafts(drafts.map((draft) => byHolder.get(factHolder(draft)) ?? draft));
    setOperation('submit');
    try {
      await sendFacts(
        sealed,
        (command) => {
          if (!lifetime.active()) throw new Error('Retired catalogue editor');
          return transport.propose(command);
        },
        (property, result) =>
          lifetime.active() &&
          setDrafts((previous) =>
            previous.map((draft) => (draft.property === property ? { ...draft, result } : draft)),
          ),
      );
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setOperation(null);
    }
  }
  async function readCurrent() {
    if (!lifetime.active() || running.current) return;
    running.current = true;
    setOperation('read');
    try {
      const next = await transport.read();
      if (!lifetime.active()) return;
      setOverlay(next);
    } catch {
      if (!lifetime.active()) return;
      setOverlay({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setOperation(null);
    }
  }
  const readCurrentLive = useRef(readCurrent);
  readCurrentLive.current = readCurrent;
  const openHolderLive = useRef(openHolder);
  openHolderLive.current = openHolder;
  const boundReview = useMemo(
    () =>
      bindClassificationReview(
        (property, session) => reviewLive.current(property, session),
        () => readCurrentLive.current(),
        () => lifetime.active(),
        (property) => {
          const draft = draftsLive.current.find((item) => item.property === property);
          openHolderLive.current(draft ? factHolder(draft) : property);
        },
      ),
    [lifetime],
  );
  const success = drafts.filter((draft) => draft.result?.ok).length;
  function beginMissingCreate(property: string, draft: FactDraft) {
    if (!lifetime.active() || !handoffReaderLive() || factLocked(draft) || draft.command) return;
    if (!classificationMissingConceptAdmitted(current.release, property)) return;
    if (!classificationTargetUnchosen(draft.statement)) return;
    const snapshots = snapshotClassificationDrafts(draftsLive.current);
    if (!snapshots) return;
    const created = createClassificationCreateHandoff({
      sourceId: current.public.subject.id,
      sourceLabel: pageText(current.public.subject.labels, locale).text || current.public.subject.id,
      sourceType: current.public.subject.type,
      returnPath: currentEditorReturnPath(),
      reader: handoffReader,
      context: candidateContext,
      releaseDigest: `${current.release.catalogue.id}:${current.release.catalogue.version}`,
      propertyId: property,
      propertyLabel: pageText(current.release.properties[property]?.labels ?? {}, locale).text || property,
      holder: factHolder(draft),
      originalStatementId: draft.source,
      targets: classificationMissingConceptTargets(current.release, property),
      drafts: snapshots,
      reviewFingerprint: fingerprint,
    });
    if (!created) return;
    returning.current = true;
    const href = classificationCreateHref(locale, created.token);
    if (openCreate) openCreate(href);
    else window.location.assign(href);
  }
  function chooseCreated(property: string, draft: FactDraft) {
    if (!lifetime.active() || !offered || offeredHolder !== factHolder(draft) || offeredProperty !== property) return;
    if (factLocked(draft) || draft.command || !classificationTargetUnchosen(draft.statement)) return;
    if (
      !classificationCreatedTypeAdmitted(current.release, property, offered.type, offered.bases) ||
      current.public.subject.id !== subjectId
    )
      return;

    assign(property, {
      ...draft,
      statement: { ...draft.statement, value: { type: 'value', content: offered.id } },
    });
    setChoices((previous) => ({ ...previous, [property]: offered }));
    setOffered(undefined);
    setOfferedHolder(undefined);
    setOfferedProperty(undefined);
    if (handoffToken) discardClassificationCreateHandoff(handoffToken);
  }
  function cancelOffered(property: string, draft: FactDraft) {
    if (!lifetime.active() || offeredHolder !== factHolder(draft) || offeredProperty !== property) return;
    setOffered(undefined);
    setOfferedHolder(undefined);
    setOfferedProperty(undefined);
    if (handoffToken) discardClassificationCreateHandoff(handoffToken);
  }
  if (!visible) return null;
  const labels = classificationFieldLabels(current, fields, locale);
  // A draft may refer to a new or searched subject outside this reading.
  // Only its presentation uses the chosen label. Admission and commands use current.
  const additions = drafts.flatMap((draft) => {
    const choice = choices[draft.property];
    const value = draft.statement.value;
    return choice && value.type === 'value' && value.content === choice.id && !current.public.related[choice.id]
      ? [choice]
      : [];
  });
  const display = additions.length
    ? {
        ...current,
        public: {
          ...current.public,
          related: {
            ...current.public.related,
            ...Object.fromEntries(
              additions.map((choice) => [choice.id, { type: choice.type, labels: { [locale]: choice.label } }]),
            ),
          },
        },
      }
    : current;
  const reviewRead = drafts.reduce((read, draft) => {
    const page = pages[draft.property];
    return page?.statements.some((statement) => statement.id === draft.source)
      ? withClassificationWindow(read, draft.property, page)
      : read;
  }, display);
  return (
    <div ref={surface} className="min-w-0 space-y-4">
      {fields.map((property) => {
        const draft = drafts.find((item) => item.property === property);
        return (
          <CharacterClassification
            key={property}
            property={property}
            read={display}
            readWindow={readWindow}
            onWindow={rememberWindow}
            locale={locale}
            search={search}
            transport={transport}
            review={boundReview}
            draft={draft}
            onDraft={(next) => assign(property, next)}
            onPick={(item) =>
              setChoices((previous) => ({
                ...previous,
                [property]: { id: item.id, label: item.title, type: item.types[0]! },
              }))
            }
            parentBusy={busy}
            reviewChangedSet={openReview}
            distinguishProperty={labels.has(property)}
            onReuse={(index) => {
              if (!lifetime.active() || !draft) return;
              const group = draft.statement.references[index];
              if (!group) return;
              const source = {
                holder: factHolder(draft),
                property: draft.property,
                groupIndex: index,
                snapshot: cloneReferenceGroup(group),
              };
              pendingFocus.current = 'reuse';
              const opener = surface.current?.ownerDocument.activeElement;
              setReuse({
                source,
                selected: [],
                capture: captureReuse(source, drafts),
                applied: [],
                refused: [],
                trigger: opener instanceof HTMLButtonElement && surface.current?.contains(opener) ? opener : null,
              });
            }}
            focusReference={
              focusCopy && draft && factHolder(draft) === focusCopy.holder
                ? { index: focusCopy.index, nonce: focusCopy.nonce }
                : undefined
            }
            onReadCurrent={() => void readCurrent()}
            {...(handoffReader
              ? (() => {
                  if (!draft) return {};
                  const holder = factHolder(draft);
                  const offeredHere = offered && offeredHolder === holder && offeredProperty === property;
                  const sealed = factLocked(draft) || !!draft.command;
                  const edited = offeredHere && !classificationTargetUnchosen(draft.statement);
                  const unadmitted =
                    offeredHere &&
                    !classificationCreatedTypeAdmitted(current.release, property, offered.type, offered.bases);
                  return {
                    missingCreate: {
                      ...(offeredHere ? { identity: offered } : {}),
                      ...(sealed
                        ? { blocked: 'sealed' as const }
                        : edited
                          ? { blocked: 'edited' as const }
                          : unadmitted
                            ? { blocked: 'unadmitted' as const }
                            : {}),
                      ...(!sealed &&
                      classificationTargetUnchosen(draft.statement) &&
                      classificationMissingConceptAdmitted(current.release, property)
                        ? { onCreate: () => beginMissingCreate(property, draft) }
                        : {}),
                      ...(offeredHere && !sealed && !edited && !unadmitted
                        ? { onChoose: () => chooseCreated(property, draft) }
                        : {}),
                      ...(offeredHere ? { onCancel: () => cancelOffered(property, draft) } : {}),
                    },
                  };
                })()
              : {})}
          />
        );
      })}
      <ClassificationReviewWorkspace
        drafts={drafts}
        labels={labels}
        proposalBlocked={blocked ? proposal : undefined}
        read={reviewRead}
        locale={locale}
        changedReview={changedReview}
        busy={busy}
        reading={operation === 'read'}
        success={success}
        readFailed={readFailed}
        reuse={reuse}
        orphans={orphans}
        onReview={openReview}
        onConfirm={() => void confirm()}
        onJump={jumpTo}
        onReadCurrent={() => void readCurrent()}
        onReuseSelected={(selected) =>
          lifetime.active() && reuse && setReuse({ ...reuse, selected, applied: [], refused: [] })
        }
        onReuseRefresh={() => {
          if (!lifetime.active() || !reuse) return;
          const origin = drafts.find((draft) => factHolder(draft) === reuse.source.holder);
          const group = origin?.statement.references[reuse.source.groupIndex];
          if (!origin || !group) return;
          const source = { ...reuse.source, snapshot: cloneReferenceGroup(group) };
          setReuse({ ...reuse, source, capture: captureReuse(source, drafts), applied: [], refused: [] });
        }}
        onReuseApply={() => {
          if (!lifetime.active() || !reuse) return;
          const chosen = reuse.selected.filter((holder) => {
            const target = drafts.find((draft) => factHolder(draft) === holder);
            return !!target && admitted.has(target.property) && !factLocked(target);
          });
          const result = applyReuse(drafts, reuse.source, chosen, current.release);
          setDrafts(result.drafts);
          setReuse({ ...reuse, applied: result.applied, refused: result.refused });
          setChangedReview({
            status: 'stale',
            fingerprint: changedSetFingerprint(classificationChanges(result.drafts)),
          });
          const first = result.applied[0];
          if (first) openHolder(first.holder, first.index);
        }}
        onReuseCancel={() => {
          if (!lifetime.active()) return;
          const trigger = reuse?.trigger;
          setReuse(null);
          if (trigger?.isConnected && surface.current?.contains(trigger)) trigger.focus();
        }}
        onReuseOpen={(holder, index) => lifetime.active() && openHolder(holder, index)}
      />
    </div>
  );
}

/** Classification uses field-wide native review, with the same sealed per-field command and reference controls. */
export const CharacterClassification = catalogueEditor(CharacterClassificationLive);

function CharacterClassificationLive({
  property,
  read: supplied,
  locale,
  readWindow,
  onWindow,
  search,
  transport,
  review,
  onHold,
  onPick,
  draft: controlledDraft,
  onDraft,
  parentBusy = false,
  reviewChangedSet,
  distinguishProperty = false,
  onReuse,
  focusReference,
  onReadCurrent,
  missingCreate,
}: CharacterClassificationProps) {
  const active = useCurrentReadingActive();
  const visible = useCurrentReadingVisible();
  const selectedValueId = useId();
  const feedbackId = useId();
  const o = { locale: locale as never };
  const definition = supplied.release.properties[property];
  const admitted =
    !!definition &&
    definition.datatype === 'wikibase-item' &&
    definition.relation?.group === 'classification' &&
    !!supplied.release.types[supplied.public.subject.type]?.properties.includes(property);
  const observation = useMemo(() => ({}), [supplied.release, admitted]);
  const lifetime = useEditorLifetime();
  const windowSource = useMemo(() => ({}), [observation, visible, lifetime.generation]);
  // The editor's source read is public. Never upgrade it to a private selection using the proposal credential.
  const browser = useClassificationBrowser({
    subject: supplied.public.subject,
    locale,
    source: windowSource,
    read: readWindow,
  });
  const canBrowse = admitted && !!definition.multivalued && !!supplied.public.subject.relationCounts;
  const read = browser.result ? withClassificationWindow(supplied, property, browser.result) : supplied;
  const latestObservation = useRef(observation);
  latestObservation.current = observation;
  const rememberedLabel = useRef<ReturnType<typeof pageText> | undefined>(undefined);
  if (admitted) rememberedLabel.current = pageText(definition.labels, locale);
  const selected = browser.notice ? [] : (read.public.subject.statements[property] ?? []);
  const latestRead = useRef(read);
  latestRead.current = read;
  const [source, setSource] = useState(selected.length === 1 ? selected[0]!.id : '');
  const selectedIndex = selected.findIndex((statement) => statement.id === source);
  const sourceChoice = selectedIndex >= 0 ? source : '';
  const sources = selected.map((statement) => selectedClassificationTarget(statement, read.public.related, locale));
  useLayoutEffect(() => {
    if (source && !selected.some((statement) => statement.id === source)) setSource('');
  }, [selected, source]);
  const [localDraft, setLocalDraft] = useState<FactDraft>();
  const draft = onDraft ? controlledDraft : localDraft;
  const currentDraft = useRef(draft);
  currentDraft.current = draft;
  const setDraft = (next: Parameters<typeof setLocalDraft>[0]) => {
    const value = typeof next === 'function' ? next(currentDraft.current) : next;
    currentDraft.current = value;
    if (onDraft) onDraft(value);
    else setLocalDraft(value);
  };
  const [picked, setPicked] = useState<EntityPickerSubject[]>([]);
  const [localBusy, setLocalBusy] = useState(false);
  const busy = parentBusy || localBusy;
  const [reviewTrigger, setReviewTrigger] = useState<HTMLButtonElement>();
  const [confirmation, setConfirmation] = useState<{ draft: FactDraft; active: () => boolean }>();
  const running = useRef(false);
  const retired = useRef(false);
  const usable = () => !retired.current && active() && latestObservation.current === observation;
  const wasVisible = useRef(visible);
  const previousObservation = useRef(observation);
  if (wasVisible.current !== visible || previousObservation.current !== observation) {
    wasVisible.current = visible;
    previousObservation.current = observation;
    running.current = false;
    setLocalBusy(false);
    setConfirmation(undefined);
    if (!onDraft)
      setDraft((previous) =>
        previous?.command && !previous.result ? { ...previous, result: { ok: false, reason: 'uncertain' } } : previous,
      );
  }
  const chooser = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLFieldSetElement>(null);
  const offer = useRef<HTMLDivElement>(null);
  const returnToPicker = useRef(false);
  useLayoutEffect(() => {
    if (!returnToPicker.current || missingCreate?.identity) return;
    returnToPicker.current = false;
    editor.current?.querySelector<HTMLInputElement>('input[role="combobox"]:not(:disabled)')?.focus();
  }, [missingCreate?.identity]);
  useLayoutEffect(() => {
    const node = offer.current;
    if (!missingCreate?.identity || !node || node.closest('[hidden], [inert]')) return;
    const doc = node.ownerDocument;
    if (doc.activeElement !== doc.body && doc.activeElement !== doc.documentElement) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView?.({ block: 'center' });
  }, [missingCreate?.identity]);
  const openingFocus = useRef<
    | {
        draft: FactDraft;
        opener: HTMLButtonElement;
        active: () => boolean;
        cancel: () => void;
      }
    | undefined
  >(undefined);
  const focusScope = useMemo(() => ({}), [property, locale, read.public.subject.id]);
  const latestFocusScope = useRef(focusScope);
  latestFocusScope.current = focusScope;
  useLayoutEffect(() => () => openingFocus.current?.cancel(), []);
  useLayoutEffect(() => {
    const intent = openingFocus.current;
    if (!intent) return;
    const document = intent.opener.ownerDocument;
    const focused = document.activeElement;
    const admittedFocus =
      intent.active() &&
      draft === intent.draft &&
      currentDraft.current === intent.draft &&
      (focused === intent.opener || (!intent.opener.isConnected && (!focused || focused === document.body)));
    intent.cancel();
    const target = editor.current?.querySelector<HTMLInputElement>('input[role="combobox"]:not(:disabled)');
    if (admittedFocus && target?.isConnected && !target.closest('[hidden]')) target.focus();
  });
  const discardTrigger = useRef<HTMLButtonElement>(null);
  const cancelConfirmation = useRef<HTMLButtonElement>(null);
  const restoreDiscardFocus = useRef(false);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (draft || !returnFocus.current) return;
    returnFocus.current = false;
    const control = chooser.current?.querySelector<HTMLElement>(
      '[data-slot=select-trigger], [data-edit-classification]',
    );
    control?.focus();
  }, [draft]);
  const unresolved = (value: FactDraft | undefined) =>
    !!value?.command &&
    (!value.result ||
      (!value.result.ok && (value.result.reason === 'uncertain' || value.result.reason === 'unavailable')));
  const needsDeparture = (value: FactDraft | undefined) =>
    !!value &&
    !value.result?.ok &&
    ((factChanged(value) && (value.baseline !== null || hasAuthoredClassificationContent(value.statement))) ||
      unresolved(value));
  const holding = !!draft && (!!draft.command || needsDeparture(draft));
  useEffect(() => onHold?.(property, holding), [onHold, property, holding]);
  useAuthoringDeparture(
    () => !retired.current && needsDeparture(draft),
    () => !retired.current && unresolved(draft),
    `${read.public.subject.id}:${property}`,
    undefined,
    () => {
      retired.current = true;
      running.current = false;
      setLocalBusy(false);
      setDraft(undefined);
      setPicked([]);
      setConfirmation(undefined);
      setReviewTrigger(undefined);
      setSource(selected.length === 1 ? selected[0]!.id : '');
    },
  );
  const latestState = useRef({ draft, confirmation, busy, active: usable });
  latestState.current = { draft, confirmation, busy, active: usable };
  const sameHolder = (left?: FactDraft, right?: FactDraft) =>
    !!left && !!right && factHolder(left) === factHolder(right);
  const confirming =
    !!draft &&
    !!confirmation &&
    sameHolder(confirmation.draft, draft) &&
    confirmation.active() &&
    active() &&
    !busy &&
    !running.current &&
    !factLocked(draft) &&
    (admitted || !draft.command);
  const discardTitle = m.candidate_confirm_title({ action: m.curation_view_discard({}, o) }, o);
  useLayoutEffect(() => {
    if (confirming) cancelConfirmation.current?.focus();
    else if (restoreDiscardFocus.current) {
      restoreDiscardFocus.current = false;
      discardTrigger.current?.focus();
    }
  }, [confirming]);
  const result = draft?.result;
  const feedback = admitted && draft ? factStatementFeedback(draft, read.release, locale, feedbackId) : undefined;
  const reviewTransport = useMemo(
    () => (reviewTrigger && result?.ok ? review(property, result.session) : null),
    [review, property, result, reviewTrigger],
  );
  const label = admitted
    ? pageText(definition.labels, locale)
    : (rememberedLabel.current ?? { text: property, lang: undefined });
  const current = selected.find((statement) => statement.id === draft?.source);
  const locator = useRef<{ subject: string; source: string; cursor: string | null } | undefined>(undefined);
  useLayoutEffect(() => {
    if (!current || !browser.result || !browser.page || !lifetime.active()) return;
    locator.current = { subject: supplied.public.subject.id, source: current.id, cursor: browser.page.cursor };
    onWindow?.(property, browser.result);
  }, [property, current, browser.page, browser.result, lifetime, onWindow, supplied.public.subject.id]);
  const origin = locator.current;
  const returnToSource =
    origin && origin.subject === supplied.public.subject.id && origin.source === draft?.source && !current;
  useVisibleRead(
    windowSource,
    visible && admitted && returnToSource && !browser.page && !busy && !result?.ok ? 0 : null,
    () => {
      if (origin && usable() && lifetime.active() && currentDraft.current?.source === origin.source)
        browser.first(property, origin.cursor);
    },
  );
  const moveSource = (action: () => void) => {
    if (!usable() || busy || draft) return;
    setSource('');
    action();
  };
  const stage = (id: string | null, event: MouseEvent<HTMLButtonElement>) => {
    openingFocus.current?.cancel();
    if (!usable() || !admitted) return;
    if (draft && !sameHolder(currentDraft.current, draft)) return;
    if (running.current || (draft && factLocked(draft))) return;
    const currentRead = latestRead.current;
    const currentDefinition = currentRead.release.properties[property];
    if (
      !currentRead.release.types[currentRead.public.subject.type]?.properties.includes(property) ||
      currentDefinition?.datatype !== 'wikibase-item' ||
      currentDefinition.relation?.group !== 'classification'
    )
      return;
    const currentSelected = currentRead.public.subject.statements[property] ?? [];
    const selectedSource = currentSelected.find((statement) => statement.id === id);
    if (id && !selectedSource) return;
    const baseline = selectedSource ? classificationStatementInput(selectedSource) : null;
    setConfirmation(undefined);
    setPicked([]);
    setReviewTrigger(undefined);
    const next: FactDraft = {
      holder: crypto.randomUUID(),
      property,
      source: id,
      baseline,
      included: true,
      statement: baseline
        ? structuredClone(baseline)
        : {
            property: { id: property },
            value: { type: 'value', content: '' },
            qualifiers: [],
            references: [],
            rank: 'normal',
          },
    };
    const opener = event.currentTarget;
    const document = opener.ownerDocument;
    if (event.detail === 0 && document.activeElement === opener && opener.isConnected) {
      const cancel = () => {
        document.removeEventListener('focusin', moved, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', tabbed, true);
        if (openingFocus.current?.cancel === cancel) openingFocus.current = undefined;
      };
      const moved = (event: FocusEvent) => {
        if (event.target !== opener) cancel();
      };
      const tabbed = (event: KeyboardEvent) => {
        if (event.key === 'Tab') cancel();
      };
      openingFocus.current = {
        draft: next,
        opener,
        active: () => usable() && latestFocusScope.current === focusScope,
        cancel,
      };
      document.addEventListener('focusin', moved, true);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('keydown', tabbed, true);
    }
    setDraft(next);
  };
  const closeDraft = (original: FactDraft, pending?: { draft: FactDraft; active: () => boolean }) => {
    const latest = latestState.current;
    if (
      !latest.active() ||
      !sameHolder(latest.draft, original) ||
      !sameHolder(currentDraft.current, original) ||
      latest.busy ||
      running.current ||
      factLocked(original) ||
      (!admitted && !!original.command) ||
      (pending &&
        (!sameHolder(latest.confirmation?.draft, pending.draft) ||
          !sameHolder(pending.draft, original) ||
          !pending.active() ||
          !latest.active()))
    )
      return;
    returnFocus.current = true;
    setConfirmation(undefined);
    setDraft(undefined);
    setPicked([]);
    setReviewTrigger(undefined);
    setSource(selected.length === 1 ? selected[0]!.id : '');
  };
  const discard = () => {
    if (!usable() || !draft || running.current || busy || factLocked(draft) || (!admitted && draft.command)) return;
    if (!sameHolder(currentDraft.current, draft)) return;
    if (factChanged(draft) && (draft.baseline !== null || hasAuthoredClassificationContent(draft.statement))) {
      setConfirmation({ draft, active: usable });
      return;
    }
    closeDraft(draft);
  };
  const cancelDiscard = () => {
    const latest = latestState.current;
    if (
      !latest.active() ||
      !latest.confirmation ||
      !sameHolder(latest.confirmation.draft, latest.draft) ||
      !latest.confirmation.active()
    )
      return;
    restoreDiscardFocus.current = true;
    setConfirmation(undefined);
  };
  const confirmDiscard = (pending: { draft: FactDraft; active: () => boolean }) => closeDraft(pending.draft, pending);
  const change = (statement: StatementInput) => {
    if (!usable() || !admitted) return false;
    if (!draft || !sameHolder(currentDraft.current, draft) || running.current || factLocked(draft)) return false;
    setDraft({ ...draft, statement, command: undefined, result: undefined, submission: undefined });
    return true;
  };
  async function submit() {
    if (!usable()) return;
    if (!draft || running.current || (!admitted && !draft.command)) return;
    if (!sameHolder(currentDraft.current, draft)) return;
    if (!draft.command && (reviewChangedSet || classificationTargetUnchosen(draft.statement))) return;
    const sealed = draft.command ? draft : sealFacts(read.public.subject.id, read.release, [draft])[0];
    if (!sealed) return;
    setDraft(sealed);
    running.current = true;
    setLocalBusy(true);
    try {
      await sendFacts([sealed], transport.propose, (_property, result) => {
        if (usable() && currentDraft.current === sealed) setDraft({ ...sealed, result });
      });
    } finally {
      if (!usable()) return;
      setLocalBusy(false);
      running.current = false;
    }
  }
  const value = draft?.statement.value;
  const target = value?.type === 'value' && typeof value.content === 'string' ? value.content : '';
  if (!visible || (!admitted && !holding)) return null;
  const identity = missingCreate?.identity;
  const peers = [...Object.keys(read.public.related), target, identity?.id ?? ''].filter(Boolean);
  const sameName =
    identity &&
    selected.some((statement) => {
      const entry = selectedClassificationTarget(statement, read.public.related, locale);
      return entry.state === 'available' && entry.label === identity.label && entry.id !== identity.id;
    });
  function sourceLabel(index: number) {
    const item = sources[index];
    if (!item) return m.correction_choose({}, o);
    const position = m.facts_selected_value({ number: index + 1 }, o);
    if (item.state === 'hidden') return position;
    const duplicate = sources.some((peer, i) => i !== index && peer.label === item.label);
    return (
      <>
        {item.label && <bdi lang={item.lang}>{item.label}</bdi>}
        {(!item.label || duplicate) && (
          <>
            {item.label && ' · '}
            <bdi dir="ltr">{shortenIdentifier(item.id, peers)}</bdi>
          </>
        )}
        {' · '}
        {position}
      </>
    );
  }
  const needsTarget = !!draft && !draft.command && classificationTargetUnchosen(draft.statement);
  return (
    <section
      className="min-w-0 scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      data-classification-property={property}
      tabIndex={-1}
      aria-labelledby={`${feedbackId}-property`}
    >
      <ContentItemFrame as="div" className="min-w-0 space-y-3 border-t py-4 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <ContentItemHeading
            level={3}
            id={`${feedbackId}-property`}
            data-fact-holder={draft ? factHolder(draft) : undefined}
            tabIndex={draft ? -1 : undefined}
            className="min-w-0 scroll-mt-24 focus-visible:outline-2 focus-visible:outline-ring text-lg font-semibold leading-snug first-letter:uppercase"
            lang={label.lang}
            dir="auto"
          >
            {label.text || property}
            {distinguishProperty && label.text && label.text !== property ? (
              <code
                dir="ltr"
                className="ms-2 inline-block max-w-full break-all text-xs font-normal text-muted-foreground"
              >
                {property}
              </code>
            ) : null}
          </ContentItemHeading>
          {draft && !draft.command && !result?.ok && (
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <LockKeyhole className="size-3.5" aria-hidden />
              {m.facts_private({}, o)}
            </div>
          )}
        </div>
        {!draft && admitted ? (
          <div ref={chooser} className="flex flex-wrap items-center justify-between gap-3">
            {canBrowse && (
              <Button
                className={actionClassName}
                variant="outline"
                disabled={busy}
                onClick={() => moveSource(() => (browser.page ? browser.close() : browser.first(property)))}
              >
                {browser.page ? m.subject_connections_return({}, o) : m.classification_browse_selected({}, o)}
              </Button>
            )}
            {browser.notice}
            {!!selected.length && (
              <>
                <ClassificationSelectedValues property={property} read={read} locale={locale} />
                {(selected.length > 1 || !sourceChoice || browser.page) && (
                  <Field className="min-w-0 flex-1 basis-full sm:basis-56">
                    <FieldLabel htmlFor={selectedValueId} className="max-w-full flex-wrap whitespace-normal">
                      {m.facts_choose_value({}, o)}
                    </FieldLabel>
                    <Select
                      value={sourceChoice === '' ? null : sourceChoice}
                      onValueChange={(nextSelectValue) => {
                        if (usable()) setSource(nextSelectValue ?? '');
                      }}
                    >
                      <SelectTrigger
                        id={selectedValueId}
                        className="w-full min-w-0 max-w-full [&:focus-visible]:outline-2 [&:focus-visible]:outline-offset-2 [&:focus-visible]:outline-ring"
                        aria-label={m.facts_choose_value({}, o)}
                      >
                        <SelectValue>{sourceLabel(selectedIndex)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                          {selected.map((statement, index) => (
                            <SelectItem key={statement.id} value={statement.id}>
                              {sourceLabel(index)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </>
            )}
            {!selected.length && !browser.notice && (!canBrowse || browser.result) && (
              <ClassificationSelectedValues property={property} read={read} locale={locale} />
            )}
            {browser.navigation(moveSource, busy, m.facts_choose_value({}, o))}
            {!browser.notice && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  className={actionClassName}
                  variant="outline"
                  data-edit-classification
                  disabled={!!selected.length && !sourceChoice}
                  onClick={(event) => stage(sourceChoice || null, event)}
                >
                  <Pencil aria-hidden />
                  {m.facts_edit_field({}, o)}
                </Button>
                {definition?.multivalued && !!selected.length && (
                  <Button className={actionClassName} variant="outline" onClick={(event) => stage(null, event)}>
                    <Plus aria-hidden />
                    {m.facts_add_value({}, o)}
                  </Button>
                )}
              </div>
            )}
          </div>
        ) : draft ? (
          <>
            {!admitted && (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-sm">
                {JSON.stringify(draft.statement, null, 2)}
              </pre>
            )}
            {admitted && !result?.ok && (
              <fieldset ref={editor} disabled={busy || factLocked(draft)} className="min-w-0 space-y-4">
                {browser.notice}
                {returnToSource && browser.result && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (origin && usable()) browser.first(property, origin.cursor);
                    }}
                  >
                    {m.classification_read_current({}, o)}
                  </Button>
                )}
                {!!selected.length && !identity && (
                  <NativeDisclosure
                    className="text-sm"
                    label={current ? sourceLabel(selected.indexOf(current)) : m.facts_review_current({}, o)}
                  >
                    <ClassificationSelectedValues property={property} read={read} locale={locale} />
                  </NativeDisclosure>
                )}
                <div
                  id={`${feedbackId}-fields`}
                  role="group"
                  aria-label={m.correction_title({}, o)}
                  tabIndex={-1}
                  className="space-y-4"
                >
                  <StatementFields
                    heading="h4"
                    classification
                    pendingChoice={!!missingCreate?.onChoose}
                    draft={draft.statement}
                    current={{ ...read, source: current ?? null }}
                    locale={locale}
                    change={change}
                    feedback={feedback}
                    stablePartAddresses
                    reuse={onReuse && !factLocked(draft) ? { disabled: busy, onReuse } : undefined}
                    focusReference={focusReference}
                    valueControl={
                      <>
                        {identity && missingCreate && (
                          <div
                            role="group"
                            aria-label={identity.label}
                            aria-describedby={`${feedbackId}-property`}
                            ref={offer}
                            tabIndex={-1}
                            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 min-w-0 scroll-mt-24 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            {sameName && (
                              <div className="w-full border-b pb-3">
                                <p className="text-sm text-muted-foreground">{m.facts_review_current({}, o)}</p>
                                <ClassificationSelectedValues
                                  property={property}
                                  read={read}
                                  locale={locale}
                                  peers={peers}
                                />
                              </div>
                            )}
                            <div className="flex min-w-0 items-start gap-3">
                              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">
                                <Tag aria-hidden className="size-6" />
                              </span>
                              <div className="min-w-0">
                                <p role="status" className="text-sm font-medium text-indigo-700 dark:text-indigo-300">
                                  {m.classification_created({}, o)}
                                </p>
                                <p className="text-3xl font-semibold tracking-tight">
                                  <bdi>{identity.label}</bdi>
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                                  {identity.type !== 'skos:Concept' && (
                                    <span>
                                      {pageText(read.release.types[identity.type]?.labels, locale).text ||
                                        identity.type}
                                    </span>
                                  )}
                                  <ResourceIdentifier value={identity.id} peers={peers} locale={locale} />
                                </div>
                              </div>
                            </div>
                            {missingCreate?.blocked === 'sealed' && (
                              <p role="status" className="text-sm wrap-anywhere">
                                {m.classification_create_blocked_sealed({}, o)}
                              </p>
                            )}
                            {missingCreate?.blocked === 'edited' && (
                              <p role="status" className="text-sm wrap-anywhere">
                                {m.classification_create_blocked_edited({}, o)}
                              </p>
                            )}
                            {missingCreate?.blocked === 'unadmitted' && (
                              <p role="status" className="text-sm wrap-anywhere">
                                {m.classification_create_blocked_unadmitted({}, o)}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-2 grow sm:grow-0 [&>button]:grow">
                              {missingCreate?.onChoose && (
                                <Button
                                  className={actionClassName}
                                  type="button"
                                  onClick={() => {
                                    returnToPicker.current = true;
                                    missingCreate.onChoose?.();
                                  }}
                                >
                                  <Check aria-hidden />
                                  {m.classification_create_choose({}, o)}
                                </Button>
                              )}
                              {missingCreate?.onCancel && (
                                <Button
                                  className={actionClassName}
                                  type="button"
                                  variant="outline"
                                  onClick={() => {
                                    returnToPicker.current = true;
                                    missingCreate.onCancel?.();
                                  }}
                                >
                                  {m.classification_create_cancel_return({}, o)}
                                </Button>
                              )}
                            </div>
                          </div>
                        )}
                        {(!identity || !!missingCreate?.blocked) && (
                          <>
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <EntityPicker
                                className="min-w-0 grow basis-64"
                                placeholder={m.classification_search({}, o)}
                                label={label.text}
                                disabled={busy || factLocked(draft)}
                                src={coverSrc}
                                value={
                                  picked[0]?.id === target
                                    ? picked
                                    : target
                                      ? [
                                          {
                                            id: target,
                                            title:
                                              pageText(read.public.related[target]?.labels, locale).text ||
                                              m.subject_value_unlabelled({}, o),
                                            types: [],
                                            typeLabel: '',
                                            cover: null,
                                          },
                                        ]
                                      : []
                                }
                                search={mapPicker(scopedChoices(search, definition?.targets), (items) => {
                                  const matches = items.filter((entry) =>
                                    entry.types.some((type) =>
                                      definition?.targets?.some(
                                        (base) => type === base || read.release.types[type]?.bases.includes(base),
                                      ),
                                    ),
                                  );
                                  return distinguishTargets(matches);
                                })}
                                onValueChange={(items) => {
                                  if (
                                    change({
                                      ...draft.statement,
                                      value: { type: 'value', content: items[0]?.id ?? '' },
                                    })
                                  ) {
                                    setPicked(items);
                                    if (items[0]) onPick?.(items[0]);
                                  }
                                }}
                              />
                              <div className="flex flex-wrap items-center justify-between gap-x-4 grow sm:grow-0">
                                {missingCreate?.onCreate && !missingCreate.identity && (
                                  <Button
                                    className={actionClassName}
                                    type="button"
                                    variant="outline"
                                    onClick={() => missingCreate.onCreate?.()}
                                  >
                                    <Plus aria-hidden />
                                    {m.classification_create_missing({}, o)}
                                  </Button>
                                )}
                                {target &&
                                  picked[0]?.id !== target &&
                                  Object.hasOwn(read.public.related, target) &&
                                  !pageText(read.public.related[target]?.labels, locale).text && (
                                    <ResourceIdentifier value={target} peers={peers} locale={locale} />
                                  )}
                                <DefinitionGuideLink
                                  locale={locale}
                                  field
                                  address={{
                                    type: read.public.subject.type,
                                    property,
                                    release: current?.rezics.release,
                                  }}
                                />
                              </div>
                            </div>
                          </>
                        )}
                      </>
                    }
                  />
                </div>
              </fieldset>
            )}
            {result && !result.ok && <EditorFailure reason={result.reason} locale={locale} />}
            <StatementViolationFeedback feedback={feedback} locale={locale} />
            {result && !result.ok && factLocked(draft) && (
              <p className="text-sm text-muted-foreground">{m.facts_uncertain({}, o)}</p>
            )}
            {result?.ok ? (
              <>
                <p role="status">{m.correction_proposed({}, o)}</p>
                <Button
                  className={actionClassName}
                  aria-expanded={!!reviewTrigger}
                  onClick={(event) => {
                    if (!usable()) return;
                    event.currentTarget.focus({ preventScroll: true });
                    setReviewTrigger(event.currentTarget);
                  }}
                >
                  {m.correction_review({}, o)}
                </Button>
                {onReadCurrent && (
                  <Button className={actionClassName} variant="outline" onClick={() => usable() && onReadCurrent()}>
                    {m.classification_read_current({}, o)}
                  </Button>
                )}
                {reviewTrigger && reviewTransport && (
                  <div className="min-w-0 [&_button]:[overflow-wrap:anywhere] [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-ring [&_[data-slot=select-trigger]]:w-full [&_label]:flex-wrap [&_label]:whitespace-normal">
                    <CandidateReview
                      id={read.public.subject.id}
                      locale={locale}
                      initialProperty={property}
                      exactCandidate={result.candidate}
                      reviewTrigger={reviewTrigger}
                      onClose={() => {
                        setReviewTrigger(undefined);
                        reviewTrigger.focus();
                      }}
                      slot={candidateSlotForStatement(draft.statement, read.release)}
                      transport={reviewTransport}
                    />
                  </div>
                )}
              </>
            ) : (
              <div hidden={!!missingCreate?.onChoose && !confirming} className="flex flex-wrap gap-3">
                {needsTarget && admitted && !confirming && (
                  <p className="basis-full text-sm text-muted-foreground">{m.classification_missing_value({}, o)}</p>
                )}
                {reviewChangedSet && !draft.command ? (
                  !confirming &&
                  !needsTarget &&
                  classificationChanges([draft]).length > 0 && (
                    <Button
                      type="button"
                      className={actionClassName}
                      disabled={busy}
                      aria-describedby={`${feedbackId}-property`}
                      onClick={reviewChangedSet}
                    >
                      {m.facts_review_title({}, o)}
                    </Button>
                  )
                ) : (
                  <Button
                    className={actionClassName}
                    disabled={busy || needsTarget || !factChanged(draft) || (!admitted && !draft.command)}
                    onClick={() => void submit()}
                  >
                    {draft.command ? m.correction_retry({}, o) : m.correction_submit({}, o)}
                  </Button>
                )}
                {confirming && confirmation ? (
                  <div
                    role="group"
                    aria-label={discardTitle}
                    className="space-y-2"
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        cancelDiscard();
                      }
                    }}
                  >
                    <p>{discardTitle}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        ref={cancelConfirmation}
                        className={actionClassName}
                        type="button"
                        variant="outline"
                        onClick={cancelDiscard}
                      >
                        {m.candidate_cancel({}, o)}
                      </Button>
                      <Button
                        className={actionClassName}
                        type="button"
                        variant="destructive"
                        disabled={busy || running.current || factLocked(draft) || (!admitted && !!draft.command)}
                        onClick={() => confirmDiscard(confirmation)}
                      >
                        {m.curation_view_discard({}, o)}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    ref={discardTrigger}
                    className={actionClassName}
                    variant="ghost"
                    disabled={busy || factLocked(draft) || (!admitted && !!draft.command)}
                    onClick={discard}
                  >
                    <Trash2 aria-hidden />
                    {m.curation_view_discard({}, o)}
                  </Button>
                )}
              </div>
            )}
          </>
        ) : null}
      </ContentItemFrame>
    </section>
  );
}

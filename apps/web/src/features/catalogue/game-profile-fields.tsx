import { mapPicker } from '../../search/picker-suggestions';
import { useDraftTargetReading } from './draft-target-reading';
import { distinguishTargets } from './credit-fields';
import { ResourceIdentifier } from '../../resource-identifier';
import { FactReviewIdentity } from './subject-facts-review';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { catalogueEditor, useEditorLifetime, useCurrentReadingVisible } from './editor-lifetime';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { isGameReleaseWorkLink } from '@rezics/definitions/contract';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import type { CandidateSlot, CandidateTransport } from '../../subject/candidates';
import { candidateSlotForStatement } from '../../subject/relation-candidates';
import { CandidateReview } from '../../subject/candidate-review';
import { controlId, type StatementFeedback } from './statement-validation-presentation';
import { gameFields, gameGroups, gameTarget, type GameRead } from './game-profile';
import { InitialStatement, InitialFieldName } from './initial-statement';
import { InitialFieldChoice } from './initial-field-choice';
import { StatementFields, EditorFailure, statementHolderKey, type StatementFieldsRead } from './statement-editor-view';
import { ReferenceReusePanel } from './reference-reuse-view';
import {
  applyGameCreateReuse,
  captureGameCreateReuse,
  gameCreateDrafts,
  gameCreateHolder,
  type GameCreateReuseState,
} from './game-create-review-model';
import { statementInput, type SnakInput, type StatementInput } from './statement-editor';
import {
  advanceChangedSetReview,
  changedSetFingerprint,
  factHolder,
  factLocked,
  factWritable,
  includedChanges,
  sealFacts,
  sendFacts,
  type ChangedSetReview,
  type FactDraft,
  type FactResult,
  type FactsCurrent,
  type FactsTransport,
} from './subject-facts';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';
import { GameFactsDeparture } from './game-classification-departure';
import { GameClassificationAssertion } from './game-classification-view';
import {
  applyGameReuse,
  bindGameClassificationReview,
  GameClassificationReuse,
  GameClassificationReviewControls,
  openGameReuse,
  refreshGameReuse,
  type GameCopiedGroup,
  type GameOrphanDiagnostic,
  type GameReuseSession,
} from './game-classification-review';
import { factStatementFeedback, StatementViolationFeedback } from './fact-violation-feedback';

const gameActionClass =
  'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(max-width:639px)_and_(pointer:coarse)]:h-auto';
const gamePropertySelectClass =
  'w-fit min-w-0 max-w-full [&>select]:max-w-full [@media(max-width:639px)_and_(pointer:coarse)]:w-full';
// Raise native controls individually above the shared surface, without a panel-wide hit target.
const gameFieldFrameClass =
  'min-w-0 max-w-full space-y-4 py-4 [overflow-wrap:anywhere] [&_a]:relative [&_a]:z-10 [&_button]:relative [&_button]:z-10 [&_label]:relative [&_label]:z-10 [&_input]:relative [&_input]:z-10 [&_select]:relative [&_select]:z-10 [&_textarea]:relative [&_textarea]:z-10 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring [&_input:focus-visible]:outline-2 [&_input:focus-visible]:outline-offset-2 [&_input:focus-visible]:outline-ring [&_select:focus-visible]:outline-2 [&_select:focus-visible]:outline-offset-2 [&_select:focus-visible]:outline-ring';

type Ready = Extract<GameRead, { ok: true }>;
export function gameGroupLabel(group: string, locale: string) {
  const o = { locale: locale as never };
  return group === 'credits'
    ? m.game_profile_credits({}, o)
    : group === 'classification'
      ? m.game_profile_classification({}, o)
      : group === 'relations'
        ? m.game_profile_relations({}, o)
        : m.game_profile_facts({}, o);
}
function GameItemControl({
  onPick,
  part,
  context,
  locale,
  search,
  change,
  editAllowed,
  targetAdmitted,
}: {
  onPick?: ((choice: EntityPickerSubject) => void) | undefined;
  part: SnakInput;
  context: StatementFieldsRead;
  locale: string;
  search: EntityPickerSearch;
  change: (value: SnakInput['value']) => void;
  editAllowed?: (() => boolean) | undefined;
  targetAdmitted?: ((property: string, type: string) => boolean) | undefined;
}) {
  const [picked, setPicked] = useState<EntityPickerSubject[]>([]);
  const property = part.property.id;
  const definition = context.release.properties[property]!;
  const label = pickText(definition.labels, locale);
  const value = part.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : '';
  const related = value ? context.public.related[value] : undefined;
  const relatedName = related ? pickText(related.labels ?? {}, locale) : undefined;
  const target = value ? picked.find((item) => item.id === value) : undefined;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1">
        <EntityPicker
          label={label.text}
          src={coverSrc}
          value={
            value
              ? [
                  {
                    ...target,
                    id: value,
                    title:
                      relatedName?.text || target?.title || m.subject_value_unlabelled({}, { locale: locale as never }),
                    types: target?.types ?? [],
                    typeLabel: target?.typeLabel ?? '',
                    cover: target?.cover ?? null,
                  },
                ]
              : []
          }
          search={mapPicker(search, (items) =>
            distinguishTargets(
              items.filter((item) =>
                item.types.some((type) =>
                  targetAdmitted
                    ? targetAdmitted(property, type)
                    : gameTarget(context.release, property, type, context.public.subject.type),
                ),
              ),
            ),
          )}
          onValueChange={(items) => {
            if (editAllowed && !editAllowed()) return;
            setPicked(items);
            if (items[0]) onPick?.(items[0]);
            change({ type: 'value', content: items[0]?.id ?? '' });
          }}
        />
      </div>
      {value && related?.type && related.labels && relatedName?.text ? (
        <CorrectionIdentityDetails
          subject={{ id: value, type: related.type, labels: related.labels, aliases: {}, descriptions: {} }}
          locale={locale}
        />
      ) : (
        value &&
        !target?.title &&
        !relatedName?.text &&
        (related || target ? (
          <ResourceIdentifier
            value={value}
            label={m.game_classification_target({}, { locale: locale as never })}
            locale={locale}
          />
        ) : (
          <span className="text-sm text-muted-foreground">
            {m.candidate_value_unavailable({}, { locale: locale as never })}
          </span>
        ))
      )}
    </div>
  );
}
export function GameStatementFields({
  onPick,
  guideReturn,
  excludedTargets,
  parentHeading = false,
  statement,
  context,
  locale,
  search,
  change: onChange,
  editAllowed,
  id,
  feedback,
  valueControl,
  reuse,
  focusReference,
  stablePartAddresses,
  targetAdmitted,
  localDraft,
}: {
  onPick?: ((choice: EntityPickerSubject) => void) | undefined;
  parentHeading?: boolean;
  id?: string;
  guideReturn?: string | undefined;
  excludedTargets?: ReadonlySet<string> | undefined;
  feedback?: StatementFeedback | undefined;
  /** A profile-specific picker can own the main value while this editor keeps qualifiers and evidence. */
  valueControl?: ReactNode | undefined;
  statement: StatementInput;
  context: StatementFieldsRead;
  locale: string;
  search: EntityPickerSearch;
  change: (next: StatementInput) => void;
  editAllowed?: (() => boolean) | undefined;
  reuse?: { disabled?: boolean; onReuse: (index: number, keyboard: boolean) => void } | undefined;
  focusReference?: { index: number; nonce: number } | undefined;
  stablePartAddresses?: boolean | undefined;
  targetAdmitted?: ((property: string, type: string) => boolean) | undefined;
  localDraft?: boolean | undefined;
}) {
  const change = (next: StatementInput) => {
    if (!editAllowed || editAllowed()) onChange(next);
  };
  const feedbackId = feedback?.id ?? id;
  const control = (part: SnakInput, update: (value: SnakInput['value']) => void) => {
    if (context.release.properties[part.property.id]?.datatype !== 'wikibase-item') return;
    const qualifier = statement.qualifiers?.indexOf(part) ?? -1;
    const reference = statement.references.findIndex((item) => item.parts.includes(part));
    const nestedKey = part !== statement ? statementHolderKey(part) : undefined;
    const address =
      part === statement
        ? 'fact'
        : stablePartAddresses && nestedKey !== undefined
          ? `part-${nestedKey}`
          : qualifier >= 0
            ? `qualifier-${qualifier}`
            : `reference-${reference}-part-${statement.references[reference]?.parts.indexOf(part)}`;
    return (
      <div id={feedbackId ? controlId(feedbackId, address, 'value') : undefined}>
        <GameItemControl
          onPick={onPick}
          part={part}
          context={context}
          locale={locale}
          search={
            part === statement && excludedTargets?.size
              ? mapPicker(search, (items) => items.filter((item) => !excludedTargets.has(item.id)))
              : search
          }
          change={update}
          editAllowed={editAllowed}
          targetAdmitted={targetAdmitted}
        />
      </div>
    );
  };
  return (
    <StatementFields
      heading={parentHeading ? 'parent' : 'h2'}
      guideReturn={guideReturn}
      draft={statement}
      feedback={feedback ?? (id ? { id, errors: [] } : undefined)}
      current={context}
      locale={locale}
      change={change}
      {...(localDraft !== undefined ? { localDraft } : {})}
      valueControl={valueControl ?? control(statement, (value) => change({ ...statement, value }))}
      partControl={control}
      {...(stablePartAddresses ? { stablePartAddresses: true } : {})}
      reuse={reuse}
      focusReference={focusReference}
    />
  );
}
/** Confirm only whole unsent facts; keep their editors mounted so item summaries survive Cancel. */
export function GameInitialFactRemove({
  row,
  disabled,
  locale,
  onRemove,
}: {
  row: { key: string; statement: StatementInput };
  disabled: boolean;
  locale: string;
  onRemove: () => void;
}) {
  const o = { locale: locale as never };
  const holder = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [confirmingKey, setConfirmingKey] = useState<string>();
  const confirming = confirmingKey === row.key;
  const current = useRef({ disabled, key: row.key, onRemove });
  current.current = { disabled, key: row.key, onRemove };
  const editable = () =>
    !current.current.disabled && current.current.key === row.key && !holder.current?.closest('fieldset:disabled');
  useLayoutEffect(() => {
    if (!editable()) return;
    if (confirming) cancel.current?.focus();
    else if (restoreFocus.current) {
      trigger.current?.focus();
      restoreFocus.current = false;
    }
  }, [confirming, disabled]);
  const cancelRemoval = () => {
    restoreFocus.current = true;
    setConfirmingKey(undefined);
  };
  const remove = () => {
    const section = holder.current?.closest('section');
    if (!editable() || !section?.isConnected) return;
    const controls = [
      ...((section.closest('form') ?? section.closest('fieldset'))?.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, [tabindex="0"], [contenteditable="true"]',
      ) ?? []),
    ];
    const first = controls.findIndex((control) => section.contains(control));
    const last = controls.findLastIndex((control) => section.contains(control));
    [...controls.slice(last + 1), ...controls.slice(0, first).reverse()]
      .find(
        (control) =>
          !control.matches(':disabled, [aria-disabled="true"], [type="hidden"]') &&
          !control.closest('[hidden], [inert]'),
      )
      ?.focus();
    current.current.onRemove();
  };
  const hasContent = (value: unknown): boolean => {
    if (typeof value === 'string') return !!value.trim();
    if (value == null) return false;
    if (typeof value === 'object') return Object.values(value).some(hasContent);
    return true;
  };
  const populatedPart = (part: SnakInput) => part.value.type !== 'value' || hasContent(part.value.content);
  const populated =
    populatedPart(row.statement) ||
    row.statement.qualifiers?.some(populatedPart) ||
    row.statement.references.some((reference) => reference.parts.some(populatedPart));
  return (
    <div ref={holder}>
      {confirming ? (
        <div
          role="group"
          aria-label={m.candidate_confirm_title({ action: m.recipe_remove_field({}, o) }, o)}
          className="space-y-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelRemoval();
            }
          }}
        >
          <p>{m.candidate_confirm_title({ action: m.recipe_remove_field({}, o) }, o)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              ref={cancel}
              className={gameActionClass}
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={cancelRemoval}
            >
              {m.candidate_cancel({}, o)}
            </Button>
            <Button
              className={gameActionClass}
              type="button"
              variant="destructive"
              disabled={disabled}
              onClick={remove}
            >
              {m.recipe_remove_field({}, o)}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          ref={trigger}
          className={gameActionClass}
          type="button"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            if (editable()) populated ? setConfirmingKey(row.key) : remove();
          }}
        >
          {m.recipe_remove_field({}, o)}
        </Button>
      )}
    </div>
  );
}

export function GameInitialFacts({
  onPick,
  guideReturn,
  type,
  release,
  locale,
  search,
  statements,
  disabled,
  change,
  editAllowed,
  omitProperties = [],
  reuse: reuseControl,
  focusReference,
  stablePartAddresses,
  enableReuse = false,
  related = {},
}: {
  type: string;
  release: Release;
  locale: string;
  search: EntityPickerSearch;
  onPick?: ((choice: EntityPickerSubject) => void) | undefined;
  statements: { key: string; statement: StatementInput }[];
  guideReturn?: string | undefined;
  disabled: boolean;
  change: (rows: { key: string; statement: StatementInput }[]) => void;
  editAllowed?: (() => boolean) | undefined;
  omitProperties?: readonly string[] | undefined;
  reuse?: { onReuse: (key: string, index: number) => void } | undefined;
  focusReference?: { key: string; index: number; nonce: number } | undefined;
  stablePartAddresses?: boolean | undefined;
  enableReuse?: boolean | undefined;
  related?: StatementFieldsRead['public']['related'];
}) {
  const o = { locale: locale as never };
  const groups = gameGroups(release, type);
  const admitted = gameFields(release, type);
  const linkedWorks = new Set<string>();
  for (const { statement } of statements) {
    if (
      isGameReleaseWorkLink(type, statement.property.id) &&
      statement.value.type === 'value' &&
      typeof statement.value.content === 'string'
    )
      linkedWorks.add(statement.value.content);
  }
  const context: StatementFieldsRead = { release, source: null, public: { subject: { type }, related } };
  const holder = useRef<HTMLFieldSetElement>(null);
  const observation = useMemo(() => ({}), [type, release, disabled, editAllowed]);
  const current = useRef({ observation, statements, change });
  current.current = { observation, statements, change };
  const [copyReuse, setCopyReuse] = useState<GameCreateReuseState | null>(null);
  const [focusCopy, setFocusCopy] = useState<{ holder: string; index: number; nonce: number }>();
  const editable = (row?: (typeof statements)[number]) =>
    current.current.observation === observation &&
    !disabled &&
    (!editAllowed || editAllowed()) &&
    !!holder.current?.isConnected &&
    !holder.current.closest('fieldset:disabled') &&
    (!row || current.current.statements.includes(row));
  const additionAdmission = useRef({ type, release, editable });
  additionAdmission.current = { type, release, editable };
  const publish = (next: typeof statements) => {
    current.current.statements = next;
    current.current.change(next);
    setCopyReuse((open) =>
      open && next.some((row) => gameCreateHolder(row.key) === open.source.holder) ? open : null,
    );
  };
  const factsRead = {
    ok: true as const,
    release,
    source: null,
    public: { subject: { type }, related },
  } as FactsCurrent;
  return (
    <fieldset ref={holder} disabled={disabled} className="min-w-0 max-w-full space-y-5">
      <legend className="font-sans text-lg font-semibold">{m.game_profile_initial({}, o)}</legend>
      <p className="text-sm text-muted-foreground">{m.game_profile_optional({}, o)}</p>
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <InitialFieldChoice
          groups={Object.entries(groups)
            .map(([group, properties]) => ({
              label: gameGroupLabel(group, locale),
              properties: properties.filter((property) => !omitProperties.includes(property)),
            }))
            .filter((group) => group.properties.length > 0)}
          release={release}
          occupied={statements
            .map((row) => row.statement.property.id)
            .filter((property) => !isGameReleaseWorkLink(type, property))}
          locale={locale}
          disabled={disabled}
          atLimit={statements.length >= 32}
          fieldClassName="min-w-0 max-w-full flex-[1_1_10rem]"
          labelClassName="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere]"
          selectClassName={gamePropertySelectClass}
          buttonClassName={gameActionClass}
          add={(property) => {
            if (!editable() || current.current.statements.length >= 32) return false;
            const key = crypto.randomUUID();
            publish([
              ...current.current.statements,
              {
                key,
                statement: {
                  property: { id: property },
                  value: { type: 'value', content: '' },
                  qualifiers: [],
                  references: [],
                  rank: 'normal',
                },
              },
            ]);
            return {
              targetId: `game-initial-${key}-fact`,
              current: () =>
                additionAdmission.current.type === type &&
                additionAdmission.current.release === release &&
                additionAdmission.current.editable() &&
                current.current.statements.some((row) => row.key === key),
            };
          }}
        />
      </div>
      {statements.map((row) => {
        const label = pickText(release.properties[row.statement.property.id]?.labels ?? {}, locale);
        const supported = admitted.includes(row.statement.property.id);
        const holderId = gameCreateHolder(row.key);
        return (
          <section key={row.key} className="min-w-0 max-w-full">
            <ContentItemFrame as="div" data-slot="game-initial-fact" className={gameFieldFrameClass}>
              <ContentItemHeading
                level={3}
                className="min-w-0 max-w-full whitespace-normal break-words font-sans text-lg font-semibold"
                lang={label.lang ?? undefined}
              >
                <InitialFieldName property={row.statement.property.id} read={context} locale={locale} />
              </ContentItemHeading>
              <InitialStatement
                id={`${holderId}-fact`}
                admitted={supported}
                statement={row.statement}
                read={context}
                locale={locale}
              >
                <GameStatementFields
                  localDraft
                  onPick={onPick}
                  guideReturn={guideReturn}
                  excludedTargets={isGameReleaseWorkLink(type, row.statement.property.id) ? linkedWorks : undefined}
                  parentHeading
                  id={holderId}
                  statement={row.statement}
                  context={context}
                  locale={locale}
                  search={search}
                  editAllowed={() => editable(row)}
                  change={(statement) => {
                    if (!editable(row)) return;
                    publish(current.current.statements.map((item) => (item === row ? { ...item, statement } : item)));
                  }}
                  reuse={
                    enableReuse && editable(row) && statements.length > 1
                      ? {
                          disabled,
                          onReuse: (index) => {
                            if (!editable(row)) return;
                            const next = captureGameCreateReuse(current.current.statements, row.key, index);
                            if (next) setCopyReuse(next);
                          },
                        }
                      : reuseControl && statements.length > 1
                        ? { disabled, onReuse: (index) => reuseControl.onReuse(row.key, index) }
                        : undefined
                  }
                  focusReference={
                    enableReuse && focusCopy && focusCopy.holder === holderId
                      ? focusCopy
                      : focusReference && focusReference.key === row.key
                        ? { index: focusReference.index, nonce: focusReference.nonce }
                        : undefined
                  }
                  {...(enableReuse || stablePartAddresses ? { stablePartAddresses: true } : {})}
                />
              </InitialStatement>
              <GameInitialFactRemove
                row={row}
                disabled={disabled || editAllowed?.() === false}
                locale={locale}
                onRemove={() => {
                  if (editable(row)) publish(current.current.statements.filter((item) => item !== row));
                }}
              />
            </ContentItemFrame>
          </section>
        );
      })}
      {enableReuse && copyReuse && (
        <ReferenceReusePanel
          source={copyReuse.source}
          drafts={gameCreateDrafts(statements)}
          selected={copyReuse.selected}
          read={factsRead}
          locale={locale}
          capture={copyReuse.capture}
          applied={copyReuse.applied}
          refused={copyReuse.refused}
          onSelected={(selected) => setCopyReuse({ ...copyReuse, selected, applied: [], refused: [] })}
          onApply={() => {
            if (!editable() || !copyReuse) return;
            const result = applyGameCreateReuse(current.current.statements, copyReuse, release);
            publish(result.rows);
            setCopyReuse(result.reuse);
            const first = result.reuse.applied[0];
            if (first) setFocusCopy({ holder: first.holder, index: first.index, nonce: Date.now() });
          }}
          onCancel={() => setCopyReuse(null)}
          onRefresh={() => {
            if (!copyReuse) return;
            const origin = current.current.statements.find(
              (row) => gameCreateHolder(row.key) === copyReuse.source.holder,
            );
            const group = origin?.statement.references[copyReuse.source.groupIndex];
            if (!origin || !group) return;
            const next = captureGameCreateReuse(current.current.statements, origin.key, copyReuse.source.groupIndex);
            if (next) setCopyReuse({ ...next, selected: copyReuse.selected });
          }}
          onOpen={(target, index) => setFocusCopy({ holder: target, index, nonce: Date.now() })}
        />
      )}
    </fieldset>
  );
}
/** Local confirmation belongs to one exact unsent row and its admitted current reading. */
function GameClassificationDiscard({
  draft,
  disabled,
  locale,
  allowed,
  discard,
}: {
  draft: FactDraft;
  disabled: boolean;
  locale: string;
  allowed: (row: FactDraft) => boolean;
  discard: (row: FactDraft) => void;
}) {
  const lifetime = useEditorLifetime();
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const [confirmation, setConfirmation] = useState<{ row: FactDraft; active: () => boolean }>();
  const current = useRef({ draft, allowed, discard });
  current.current = { draft, allowed, discard };
  const confirming = confirmation?.row === draft && confirmation.active() && !disabled;
  const o = { locale: locale as never };
  const title = m.candidate_confirm_title({ action: m.authored_discard({}, o) }, o);
  useLayoutEffect(() => {
    if (confirming) cancel.current?.focus();
    else if (restoreFocus.current && !disabled) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [confirming, disabled]);
  const cancelDiscard = () => {
    restoreFocus.current = true;
    setConfirmation(undefined);
  };
  const discardDraft = () => {
    if (
      !lifetime.active() ||
      !holder.current?.isConnected ||
      current.current.draft !== draft ||
      !current.current.allowed(draft)
    )
      return;
    current.current.discard(draft);
  };
  // Property/rank and empty scaffolding alone are not assertion content.
  const hasContent = (value: unknown): boolean => {
    if (typeof value === 'string') return !!value.trim();
    if (value == null) return false;
    if (typeof value === 'object') return Object.values(value).some(hasContent);
    return true;
  };
  const populatedPart = (part: SnakInput) => part.value.type !== 'value' || hasContent(part.value.content);
  const populated =
    populatedPart(draft.statement) ||
    draft.statement.qualifiers?.some(populatedPart) ||
    draft.statement.references.some((reference) => reference.parts.some(populatedPart));
  return (
    <div ref={holder}>
      {confirming ? (
        <div
          role="group"
          aria-label={title}
          className="space-y-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelDiscard();
            }
          }}
        >
          <p>{title}</p>
          <div className="flex flex-wrap gap-2">
            <Button ref={cancel} className={gameActionClass} type="button" variant="outline" onClick={cancelDiscard}>
              {m.candidate_cancel({}, o)}
            </Button>
            <Button
              className={gameActionClass}
              type="button"
              variant="destructive"
              onClick={() => {
                if (confirmation.row === draft && confirmation.active()) discardDraft();
              }}
            >
              {m.authored_discard({}, o)}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          ref={trigger}
          className={gameActionClass}
          type="button"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            if (!lifetime.active() || !current.current.allowed(draft)) return;
            if (populated) setConfirmation({ row: draft, active: lifetime.active });
            else discardDraft();
          }}
        >
          {m.authored_discard({}, o)}
        </Button>
      )}
    </div>
  );
}

/** Common per-field sealing/retry and review, with item controls for native classification slots. */
export const GameClassifications = catalogueEditor(function GameClassificationsBoundary(
  props: Parameters<typeof GameClassificationsLive>[0],
) {
  return (
    <AuthoringDepartureBoundary>
      <GameClassificationsLive {...props} />
    </AuthoringDepartureBoundary>
  );
});

function GameClassificationsLive({
  read,
  locale,
  search,
  transport,
  review,
  reread,
}: {
  read: Ready & { public: NonNullable<Ready['public']> };
  locale: string;
  search: EntityPickerSearch;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  reread?: (() => Promise<void>) | undefined;
}) {
  const feedbackId = useId();
  const lifetime = useEditorLifetime();
  const visible = useCurrentReadingVisible();
  const context = { ...read, source: null } as FactsCurrent;
  const targets = useDraftTargetReading(read, locale);
  const fields = gameGroups(read.release, read.public.subject.type).classification;
  const [drafts, setDrafts] = useState<FactDraft[]>([]);
  const [draftReleases, setDraftReleases] = useState<Record<string, Release>>({});
  const [busy, setBusy] = useState(false);
  const [changedReview, setChangedReview] = useState<ChangedSetReview>({ status: 'closed' });
  const [reuse, setReuse] = useState<GameReuseSession | null>(null);
  const [focusCopy, setFocusCopy] = useState<{ holder: string; index: number; nonce: number } | null>(null);
  const [copies, setCopies] = useState<GameCopiedGroup[]>([]);
  const [orphans, setOrphans] = useState<GameOrphanDiagnostic[]>([]);
  const running = useRef(false);
  const holder = useRef<HTMLElement>(null);
  const focusAfterDiscard = useRef<FactDraft | null>(null);
  const focusAfterOpen = useRef<{
    keyboard: boolean;
    draft: FactDraft;
    active: () => boolean;
    cancel: () => void;
  } | null>(null);
  useLayoutEffect(() => () => focusAfterOpen.current?.cancel(), []);
  const current = useRef({ drafts, busy, lifetime, fields, read, changedReview });
  current.current = { drafts, busy, lifetime, fields, read, changedReview };
  const canEdit = (draft: FactDraft, rows = current.current.drafts) => {
    const active = current.current;
    return (
      active.lifetime === lifetime &&
      active.lifetime.active() &&
      active.read === read &&
      active.fields.includes(draft.property) &&
      rows.some((row) => row === draft) &&
      !running.current &&
      !active.busy &&
      !draft.command &&
      !factLocked(draft)
    );
  };
  const canDiscard = (row: FactDraft) =>
    current.current.lifetime.active() &&
    !running.current &&
    !current.current.busy &&
    current.current.drafts.includes(row) &&
    !row.command &&
    !factLocked(row);
  const propertySection = (property: string) =>
    [...(holder.current?.querySelectorAll<HTMLElement>('[data-classification-property]') ?? [])].find(
      (node) => node.dataset.classificationProperty === property,
    );
  const openHolder = (id: string, index?: number) => {
    if (index != null) setFocusCopy({ holder: id, index, nonce: Date.now() });
    const target =
      holder.current?.querySelector<HTMLElement>(`[data-fact-holder="${CSS.escape(id)}"]`) ??
      propertySection(drafts.find((row) => factHolder(row) === id)?.property ?? id)?.querySelector('fieldset');
    target?.focus();
    target?.scrollIntoView?.({ block: 'center' });
  };
  useLayoutEffect(() => {
    const intent = focusAfterOpen.current;
    if (!intent) return;
    focusAfterOpen.current = null;
    const admitted = intent.active() && canEdit(intent.draft);
    intent.cancel();
    const section = propertySection(intent.draft.property);
    const target = section?.querySelector('fieldset');
    if (admitted && target?.isConnected && !target.closest('[hidden], [inert]')) {
      if (intent.keyboard) target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start' });
    }
  });
  useLayoutEffect(() => {
    const row = focusAfterDiscard.current;
    if (!row || !lifetime.active()) return;
    focusAfterDiscard.current = null;
    const section = propertySection(row.property);
    const controls = [...(section?.querySelectorAll<HTMLButtonElement>('button[data-classification-source]') ?? [])];
    (controls.find((button) => button.dataset.classificationSource === (row.source ?? '')) ?? controls[0])?.focus();
  }, [drafts, lifetime]);
  const [address, setAddress] = useState<{ property: string; candidate: string; slot?: CandidateSlot | undefined }>();
  const [comparison, setComparison] = useState<CandidateTransport>();
  const o = { locale: locale as never };
  const withdrawnDrafts = drafts.filter((row) => !fields.includes(row.property));
  // Surface actual platforms first without reordering the selected releases or draft holders.
  const priority = (property: string) =>
    read.public.subject.statements[property]?.length ? (property === 'schema:gamePlatform' ? 0 : 1) : 2;
  const properties = [...fields]
    .sort((a, b) => priority(a) - priority(b))
    .concat(withdrawnDrafts.map((row) => row.property));
  const admittedDrafts = drafts.filter((row) => fields.includes(row.property));
  const fingerprint = changedSetFingerprint(admittedDrafts);
  const nextReview = advanceChangedSetReview(changedReview, fingerprint);
  if (
    nextReview.status !== changedReview.status ||
    (nextReview.status !== 'closed' &&
      changedReview.status !== 'closed' &&
      nextReview.fingerprint !== changedReview.fingerprint)
  )
    setChangedReview(nextReview);
  const boundReview = useMemo(
    () =>
      bindGameClassificationReview(
        review,
        reread,
        () => lifetime.active() && current.current.read === read,
        (property) => {
          const section = propertySection(property);
          (section?.querySelector<HTMLElement>('[data-fact-holder]') ?? section)?.focus();
        },
      ),
    [review, reread, lifetime, read],
  );
  const wasVisible = useRef(visible);
  if (wasVisible.current !== visible) {
    wasVisible.current = visible;
    running.current = false;
    setBusy(false);
    if (!visible) {
      setAddress(undefined);
      setComparison(undefined);
      setReuse(null);
      setDrafts((rows) =>
        rows.map((row) => (row.command && !row.result ? { ...row, result: { ok: false, reason: 'uncertain' } } : row)),
      );
    }
  }
  async function submit() {
    const active = current.current;
    if (!active.lifetime.active() || active.read !== read || running.current) return;
    const pending = active.drafts.filter((row) => active.fields.includes(row.property));
    const changed = includedChanges(pending);
    if (!changed.length) return;
    if (changed.some((row) => !row.command) && active.changedReview.status !== 'current') return;
    running.current = true;
    setBusy(true);
    const sealed = sealFacts(read.public.subject.id, read.release, pending);
    const sealedByHolder = new Map(sealed.map((row) => [factHolder(row), row]));
    setDrafts(active.drafts.map((row) => sealedByHolder.get(factHolder(row)) ?? row));
    const invalid = sealed.find((row) => row.result && !row.result.ok && row.result.reason === 'invalid');
    if (invalid) openHolder(factHolder(invalid));
    try {
      await sendFacts(
        sealed,
        transport.propose,
        (property, result) =>
          lifetime.active() &&
          current.current.read === read &&
          setDrafts((rows) =>
            rows.map((row) => {
              const sealedRow = sealedByHolder.get(factHolder(row));
              return sealedRow && row.property === property && row.submission === sealedRow.submission
                ? { ...row, result }
                : row;
            }),
          ),
      );
    } finally {
      if (!lifetime.active() || current.current.read !== read) return;
      running.current = false;
      setBusy(false);
    }
  }
  const content =
    visible && (fields.length > 0 || withdrawnDrafts.length > 0) ? (
      <section ref={holder} className="min-w-0 max-w-full space-y-5" aria-busy={busy}>
        <h2 className="sr-only">{m.game_profile_classification({}, o)}</h2>
        {properties.map((property) => {
          const admitted = fields.includes(property);
          const draft = drafts.find((row) => row.property === property);
          const editorRelease = admitted ? read.release : draftReleases[property];
          const definition = editorRelease?.properties[property];
          const label = definition ? pickText(definition.labels, locale) : { text: property, lang: undefined };
          const selected = admitted ? (read.public.subject.statements[property] ?? []) : [];
          const editorContext = editorRelease ? { ...context, release: editorRelease } : context;
          const feedback =
            admitted && draft && editorRelease
              ? factStatementFeedback(draft, editorRelease, locale, `${feedbackId}-${property}`)
              : undefined;
          const stage = (source: (typeof selected)[number] | null, opener: HTMLElement, keyboard: boolean) => {
            const canStage = (rows = current.current.drafts) =>
              current.current.lifetime === lifetime &&
              current.current.lifetime.active() &&
              current.current.read === read &&
              current.current.fields.includes(property) &&
              !running.current &&
              !current.current.busy &&
              !rows.some((row) => row.property === property) &&
              (source === null
                ? !selected.length || read.release.properties[property]!.multivalued
                : selected.includes(source));
            if (!canStage()) return;
            const baseline = source ? statementInput(source) : null;
            const draft: FactDraft = {
              holder: crypto.randomUUID(),
              property,
              source: source?.id ?? null,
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
            focusAfterOpen.current?.cancel();
            focusAfterOpen.current = null;
            const document = opener.ownerDocument;
            if (!keyboard || document.activeElement === opener) {
              let moved = false;
              const cancel = () => {
                moved = true;
                document.removeEventListener('focusin', cancel);
              };
              document.addEventListener('focusin', cancel);
              focusAfterOpen.current = {
                keyboard,
                draft,
                active: () =>
                  !moved &&
                  lifetime.active() &&
                  current.current.lifetime === lifetime &&
                  current.current.read === read &&
                  (!keyboard ||
                    document.activeElement === opener ||
                    (!opener.isConnected && document.activeElement === document.body)),
                cancel,
              };
            }
            setDraftReleases((rows) => ({ ...rows, [property]: read.release }));
            setDrafts((rows) => (canStage(rows) ? [...rows, draft] : rows));
          };
          return (
            <section key={property} data-classification-property={property} className="min-w-0 max-w-full">
              <ContentItemFrame as="div" data-slot="game-classification" className={gameFieldFrameClass}>
                <ContentItemHeading
                  level={3}
                  className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] font-sans font-semibold"
                  lang={label.lang ?? undefined}
                >
                  {label.text}
                </ContentItemHeading>
                {!selected.length && <p>{m.facts_no_value({}, o)}</p>}
                {selected.map((statement) => (
                  <div key={statement.id} className="min-w-0 max-w-full border-b border-border pb-2 wrap-anywhere">
                    <GameClassificationAssertion
                      compact
                      statement={statement}
                      rank={statement.rank}
                      read={editorContext}
                      locale={locale}
                      missing={m.facts_no_value({}, o)}
                      action={
                        !draft && (
                          <Button
                            className={gameActionClass + ' max-w-36 h-auto whitespace-normal wrap-anywhere'}
                            type="button"
                            variant="outline"
                            disabled={busy}
                            data-classification-source={statement.id}
                            onClick={(event) => stage(statement, event.currentTarget, event.detail === 0)}
                          >
                            {m.facts_edit_field({}, o)}
                          </Button>
                        )
                      }
                    />
                  </div>
                ))}
                {!draft && (!selected.length || read.release.properties[property]!.multivalued) && (
                  <Button
                    className={gameActionClass}
                    type="button"
                    variant="outline"
                    disabled={busy}
                    data-classification-source=""
                    onClick={(event) => stage(null, event.currentTarget, event.detail === 0)}
                  >
                    {m.facts_add_value({}, o)}
                  </Button>
                )}
                {draft && (
                  <>
                    <fieldset
                      tabIndex={-1}
                      data-fact-holder={factHolder(draft)}
                      aria-label={`${label.text}: ${m.facts_private({}, o)}`}
                      className="min-w-0 scroll-mt-24 space-y-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring"
                      disabled={busy || !admitted || factLocked(draft) || !!draft.command}
                    >
                      <FactReviewIdentity read={context} locale={locale} />
                      <div
                        id={feedback ? `${feedback.id}-fields` : undefined}
                        role={feedback ? 'group' : undefined}
                        aria-label={feedback ? m.correction_title({}, o) : undefined}
                        tabIndex={feedback ? -1 : undefined}
                      >
                        <GameStatementFields
                          onPick={targets.pick}
                          statement={draft.statement}
                          context={editorContext}
                          locale={locale}
                          search={search}
                          feedback={feedback}
                          stablePartAddresses
                          editAllowed={() => canEdit(draft)}
                          reuse={
                            factWritable(draft) && admitted
                              ? {
                                  disabled: busy || factLocked(draft) || !!draft.command,
                                  onReuse: (index) => {
                                    if (!lifetime.active() || !canEdit(draft)) return;
                                    const next = openGameReuse(draft, index, current.current.drafts);
                                    if (next) setReuse(next);
                                  },
                                }
                              : undefined
                          }
                          focusReference={focusCopy && factHolder(draft) === focusCopy.holder ? focusCopy : undefined}
                          change={(statement) =>
                            canEdit(draft) &&
                            setDrafts((rows) =>
                              canEdit(draft, rows)
                                ? rows.map((row) =>
                                    row === draft
                                      ? {
                                          ...row,
                                          statement,
                                          result: undefined,
                                          command: undefined,
                                          submission: undefined,
                                        }
                                      : row,
                                  )
                                : rows,
                            )
                          }
                        />
                      </div>
                    </fieldset>
                    <GameClassificationDiscard
                      draft={draft}
                      disabled={busy || !!draft.command || factLocked(draft) || !lifetime.active()}
                      locale={locale}
                      allowed={canDiscard}
                      discard={(row) => {
                        if (!canDiscard(row)) return;
                        focusAfterDiscard.current = row;
                        if (row.result && !row.result.ok)
                          setOrphans((items) => [
                            ...items,
                            { holder: factHolder(row), property: row.property, result: row.result as FactResult },
                          ]);
                        setCopies((items) => items.filter((item) => item.holder !== factHolder(row)));
                        setDrafts((rows) => rows.filter((item) => item !== row));
                        setDraftReleases((rows) => {
                          const next = { ...rows };
                          delete next[row.property];
                          return next;
                        });
                      }}
                    />
                    {!admitted && <p role="status">{m.game_profile_support({}, o)}</p>}
                    {admitted && draft.result && !draft.result.ok && (
                      <EditorFailure reason={draft.result.reason} locale={locale} />
                    )}
                    <StatementViolationFeedback feedback={feedback} locale={locale} />
                    {draft.result?.ok && (
                      <div role="status">
                        <p>{m.correction_proposed({}, o)}</p>
                        <Button
                          className={gameActionClass}
                          type="button"
                          onClick={() => {
                            if (lifetime.active() && draft.result?.ok) {
                              setAddress({
                                property,
                                candidate: draft.result.candidate,
                                slot: candidateSlotForStatement(draft.statement, read.release),
                              });
                              setComparison(boundReview(property, draft.result.session));
                            }
                          }}
                        >
                          {m.correction_review({}, o)}
                        </Button>
                      </div>
                    )}
                    {admitted && draft.command && draft.result && !draft.result.ok && !factLocked(draft) && (
                      <Button
                        className={gameActionClass}
                        type="button"
                        variant="outline"
                        onClick={() =>
                          lifetime.active() &&
                          setDrafts((rows) =>
                            rows.map((row) =>
                              row.property === property
                                ? { ...row, command: undefined, result: undefined, submission: undefined }
                                : row,
                            ),
                          )
                        }
                      >
                        {m.catalogue_create_review_new({}, o)}
                      </Button>
                    )}
                  </>
                )}
              </ContentItemFrame>
            </section>
          );
        })}
        {!!drafts.length && <p className="text-sm text-muted-foreground">{m.facts_separate_results({}, o)}</p>}
        <GameClassificationReviewControls
          proposedReading={targets.reading}
          drafts={drafts}
          admitted={fields}
          read={context}
          locale={locale}
          busy={busy}
          review={changedReview}
          copies={copies}
          orphans={orphans}
          onReview={() => lifetime.active() && setChangedReview({ status: 'current', fingerprint })}
          onSubmit={() => void submit()}
          onJump={(id) => {
            if (!lifetime.active()) return;
            setChangedReview(advanceChangedSetReview(changedReview, fingerprint, true));
            openHolder(id);
          }}
        />
        {reuse && (
          <GameClassificationReuse
            reuse={reuse}
            drafts={drafts}
            admitted={fields}
            read={context}
            locale={locale}
            onSelected={(selected) => lifetime.active() && setReuse({ ...reuse, selected, applied: [], refused: [] })}
            onRefresh={() => {
              if (!lifetime.active()) return;
              const next = refreshGameReuse(reuse, drafts);
              if (next) setReuse(next);
            }}
            onApply={() => {
              if (!lifetime.active() || busy || running.current) return;
              const result = applyGameReuse(drafts, reuse, read.release, fields);
              setDrafts(result.drafts);
              setReuse(result.reuse);
              setCopies((items) => [
                ...items.filter(
                  (item) => !result.copies.some((copy) => copy.holder === item.holder && copy.index === item.index),
                ),
                ...result.copies,
              ]);
              setChangedReview({
                status: 'stale',
                fingerprint: changedSetFingerprint(result.drafts.filter((row) => fields.includes(row.property))),
              });
              const first = result.reuse.applied[0];
              if (first) openHolder(first.holder, first.index);
            }}
            onCancel={() => {
              const trigger = reuse.trigger;
              setReuse(null);
              if (lifetime.active() && trigger?.isConnected) trigger.focus();
            }}
            onOpen={(id, index) => lifetime.active() && openHolder(id, index)}
          />
        )}
        {address && comparison && (
          <CandidateReview
            key={address.candidate}
            id={read.public.subject.id}
            locale={locale}
            initialProperty={address.property}
            exactCandidate={address.candidate}
            slot={address.slot}
            transport={comparison}
          />
        )}
      </section>
    ) : null;
  return (
    <>
      <GameFactsDeparture drafts={drafts} />
      {content}
    </>
  );
}

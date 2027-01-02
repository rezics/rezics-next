import { videoFormChoice, videoFormProperty } from './video-create';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceDetails } from '../../resource-details';
import { assetCodeLabel, assetCodeOptions, assetFormatLabel } from './asset-codes';
import { workRoles } from './work-roles';
import { AssetIntake } from './asset-intake-view';
import { assetMeasurementUnit } from './asset-measurement';
import { assetPriority } from './asset-specifications';
import { ExternalLink } from 'lucide-react';
import { watchDestinations, type WatchDestinations } from './watch-evidence';
import { StatementReferenceGroups } from './statement-reference-groups';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { EntityPicker } from '@rezics/ui/entity-picker';
import type { PropertyDefinition, Release } from '@rezics/definitions';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { coverSrc } from '../../media/cover-src';
import { quantityPresentation, quantityUnitLabel } from '../../subject/quantity-presentation';
import { m } from '../../paraglide/messages.js';
import { DraftTargetLabel } from './draft-target-reading';
import { targetChoices } from './credit-fields';
import { useCatalogueTargetSearch } from './relation-editor-search';
import { pageText } from '../pages/reading-values';
import { presentStatementViolations } from './statement-validation-presentation';
import {
  PartValue,
  StatementFields,
  WatchLinkGuide,
  StatementViolationLinks,
  statementHolderKey,
  type StatementFieldsRead,
} from './statement-editor-view';
import {
  applyReuse,
  captureReuse,
  cloneReferenceGroup,
  reuseTargetLimit,
  type ReuseRefusal,
  type ReuseSource,
} from './reference-reuse';
import { ReferenceReusePanel } from './reference-reuse-view';
import { factHolder, type FactDraft } from './subject-facts';
import type { StatementInput, SnakInput } from './statement-editor';
import {
  canAddGenericFact,
  genericCreateDescriptor,
  genericCreateFact,
  genericCreateFactDefinitions,
  genericCreatePropertySupported,
  genericCreateRead,
  genericCreateSpecializedPath,
  genericCreateStatementEntered,
  genericCreateTargetIds,
  type GenericCreateDescriptor,
  type GenericCreateFact,
} from './generic-create-facts';
import type { InitialSubject } from './create-subject';
import { CreateReviewEdit, CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import type { Violation } from '@rezics/definitions/validate';

const wrap = 'ui-control';

function asFactDraft(
  fact: GenericCreateFact,
  descriptor: GenericCreateDescriptor | undefined,
  descriptorIssue: string | null,
): FactDraft {
  const definition = descriptor?.propertyDefinitions[fact.property];
  return {
    holder: fact.holder,
    property: fact.property,
    source: null,
    baseline: null,
    statement: fact.statement,
    included: true,
    locked:
      !!descriptorIssue ||
      !descriptor?.definition.properties.includes(fact.property) ||
      !genericCreatePropertySupported(definition),
  };
}

function valueTarget(value: unknown, targets: EntityPickerSubject[]) {
  return typeof value === 'string' ? targets.find((target) => target.id === value) : undefined;
}

function ItemTargetControl({
  part,
  definition,
  targets,
  locale,
  disabled,
  onChange,
  onTargetChange,
}: {
  part: SnakInput;
  definition: PropertyDefinition;
  targets: EntityPickerSubject[];
  locale: string;
  disabled: boolean;
  onChange: (value: SnakInput['value']) => void;
  onTargetChange: (previousId: string | undefined, selected: EntityPickerSubject | undefined, part: SnakInput) => void;
}) {
  const o = { locale: locale as never };
  const label = m.relation_target({}, o);
  const search = useCatalogueTargetSearch(locale);
  const selected = part.value.type === 'value' ? valueTarget(part.value.content, targets) : undefined;
  const setValue = (value: SnakInput['value'], item?: EntityPickerSubject) => {
    const previousId =
      part.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : undefined;
    onTargetChange(previousId, item, part);
    onChange(value);
  };
  return (
    <div className="min-w-0 space-y-3">
      {(part.property.id !== 'rezics:storyWork' || part.value.type !== 'value') && (
        <Field className="min-w-0">
          <FieldLabel>{m.correction_value_state({}, o)}</FieldLabel>
          <Select
            value={part.value.type}
            disabled={disabled}
            onValueChange={(nextSelectValue) => {
              const state = nextSelectValue ?? '';
              if (state === 'somevalue' || state === 'novalue') setValue({ type: state });
              else setValue({ type: 'value', content: selected?.id ?? '' }, selected);
            }}
          >
            <SelectTrigger aria-label={m.correction_value_state({}, o)}>
              <SelectValue>
                {part.value.type === 'value'
                  ? m.correction_known({}, o)
                  : part.value.type === 'somevalue'
                    ? m.subject_value_unknown({}, o)
                    : m.subject_value_none({}, o)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="value">{m.correction_known({}, o)}</SelectItem>
                <SelectItem value="somevalue">{m.subject_value_unknown({}, o)}</SelectItem>
                <SelectItem value="novalue">{m.subject_value_none({}, o)}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )}
      {part.value.type === 'value' && (
        <Field className="min-w-0">
          <FieldLabel>{label}</FieldLabel>
          <EntityPicker
            label={label}
            src={coverSrc}
            disabled={disabled}
            value={selected ? [selected] : []}
            search={targetChoices(search, definition.targets ?? [])}
            onValueChange={(items) => {
              const item = items[0];
              if (item && item.types.some((type) => definition.targets?.includes(type)))
                setValue({ type: 'value', content: item.id }, item);
              else if (!item) setValue({ type: 'value', content: '' });
            }}
          />
        </Field>
      )}
    </div>
  );
}

function RemoveFact({
  fact,
  disabled,
  locale,
  onRemove,
}: {
  fact: GenericCreateFact;
  disabled: boolean;
  locale: string;
  onRemove: () => void;
}) {
  const options = { locale: locale as never };
  const holder = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  useLayoutEffect(() => {
    if (confirming) cancel.current?.focus();
  }, [confirming]);
  const remove = () => {
    const row = holder.current?.closest('fieldset');
    if (!row) return;
    const controls = [
      ...(row.parentElement?.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, [tabindex="0"], [role="combobox"]',
      ) ?? []),
    ];
    const first = controls.findIndex((control) => row.contains(control));
    const last = controls.findLastIndex((control) => row.contains(control));
    [...controls.slice(last + 1), ...controls.slice(0, first).reverse()]
      .find(
        (control) =>
          !control.matches(':disabled, [aria-disabled="true"], [type="hidden"]') &&
          !control.closest('[hidden], [inert]'),
      )
      ?.focus();
    onRemove();
  };
  return (
    <div ref={holder} className="flex flex-wrap gap-2">
      {confirming ? (
        <div
          role="group"
          aria-label={m.candidate_confirm_title({ action: m.people_profile_remove_fact({}, options) }, options)}
          className="space-y-2"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            setConfirming(false);
          }}
        >
          <p>{m.candidate_confirm_title({ action: m.people_profile_remove_fact({}, options) }, options)}</p>
          <div className="flex flex-wrap gap-2">
            <Button ref={cancel} type="button" variant="outline" className={wrap} onClick={() => setConfirming(false)}>
              {m.candidate_cancel({}, options)}
            </Button>
            <Button type="button" variant="destructive" className={wrap} onClick={remove}>
              {m.people_profile_remove_fact({}, options)}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className={wrap}
          disabled={disabled}
          onClick={() => (genericCreateStatementEntered(fact.statement) ? setConfirming(true) : remove())}
        >
          {m.people_profile_remove_fact({}, options)}
        </Button>
      )}
    </div>
  );
}

function statementValue(
  part: SnakInput,
  read: StatementFieldsRead,
  locale: string,
  targets: EntityPickerSubject[],
  watches: WatchDestinations,
) {
  const definition = read.release.properties[part.property.id];
  if (definition?.datatype === 'string' && part.value.type === 'value' && typeof part.value.content === 'string') {
    const code = part.value.content;
    const role = workRoles(part.property.id, locale)?.find((option) => option.value === code);
    if (role) return role.label;
    if (part.property.id === 'schema:encodingFormat') return assetFormatLabel(code);
    if ('pattern' in definition.value && assetCodeOptions(part.property.id, definition.value.pattern).includes(code))
      return assetCodeLabel(code, locale);
  }
  if (definition?.datatype === 'wikibase-item' && part.value.type === 'value') {
    const item = valueTarget(part.value.content, targets);
    if (item) return <DraftTargetLabel chosen={item} locale={locale} />;
  }
  if (
    definition?.datatype === 'quantity' &&
    part.value.type === 'value' &&
    part.value.content &&
    typeof part.value.content === 'object' &&
    'unit' in part.value.content &&
    typeof part.value.content.unit === 'string'
  ) {
    if (assetMeasurementUnit(part.property.id, definition) === part.value.content.unit) {
      const quantity = quantityPresentation(part.value.content, read.public.related, locale);
      if (quantity) return [quantity.numbers.replace(/^\+/, ''), quantity.unitLabel].filter(Boolean).join(' ');
    }
    return (
      <span className="break-all">
        <PartValue part={part} read={read} locale={locale} /> <code>{part.value.content.unit}</code>
      </span>
    );
  }
  return <PartValue part={part} read={read} locale={locale} watches={watches} />;
}

function StatementReview({
  watches,
  statement,
  read,
  locale,
  targets,
  edit,
}: {
  edit: ReactNode;
  watches: WatchDestinations;
  statement: StatementInput;
  read: StatementFieldsRead;
  locale: string;
  targets: EntityPickerSubject[];
}) {
  const o = { locale: locale as never };
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex min-w-0 items-start justify-between gap-2 wrap-anywhere">
        <div className="min-w-0 pt-2">{statementValue(statement, read, locale, targets, watches)}</div>
        {edit}
      </div>
      <p className="text-sm">
        {m.candidate_rank({}, o)}: {m.candidate_rank_normal({}, o)}
      </p>
      {!!statement.qualifiers?.length && (
        <dl className="min-w-0 space-y-2 text-sm">
          {statement.qualifiers.map((part, index) => (
            <div key={index} className="min-w-0">
              <dt className="text-muted-foreground">
                {pageText(read.release.properties[part.property.id]?.labels, locale).text || part.property.id}
              </dt>
              <dd>{statementValue(part, read, locale, targets, watches)}</dd>
            </div>
          ))}
        </dl>
      )}
      <StatementReferenceGroups
        references={statement.references}
        locale={locale}
        label={(id) => pageText(read.release.properties[id]?.labels, locale)}
        value={(part) => statementValue(part, read, locale, targets, watches)}
      />
    </div>
  );
}

export function GenericCreateReview({
  item,
  descriptor,
  facts,
  factTargets,
  locale,
  stale,
  editableTargets,
  editTerm,
  onJump,
}: {
  item: InitialSubject;
  descriptor: GenericCreateDescriptor;
  facts: GenericCreateFact[];
  factTargets: Record<string, string>;
  locale: string;
  stale: boolean;
  editableTargets: ReadonlySet<string>;
  editTerm: EditCreateTerm;
  onJump: (id: string) => void;
}) {
  const options = { locale: locale as never };
  const properties = descriptor.propertyDefinitions;
  const includedHolders = new Set(
    Object.entries(factTargets).flatMap(([pointer, holder]) => {
      const match = /^\/statements\/((?:[^~]|~[01])+)\/(0|[1-9]\d*)$/.exec(pointer);
      if (!match) return [];
      const property = match[1]!.replaceAll('~1', '/').replaceAll('~0', '~');
      return item.statements?.[property]?.[Number(match[2])] ? [holder] : [];
    }),
  );
  const omitted = facts.filter(
    (fact) =>
      genericCreateStatementEntered(fact.statement) &&
      !includedHolders.has(`generic-fact-${fact.holder}`) &&
      !genericCreatePropertySupported(descriptor.propertyDefinitions[fact.property]),
  );
  const read: StatementFieldsRead = {
    release: genericCreateRead(descriptor),
    source: null,
    public: { related: {}, subject: { type: item.type } },
  };
  const watches = watchDestinations(item.statements?.['rezics:watchUrl']);
  const reviewTargets = (holder: string) => facts.find((fact) => fact.holder === holder)?.targets ?? [];
  return (
    <section
      data-generic-create-review
      className="@container min-w-0 space-y-4 border-t border-border pt-4"
      aria-label={m.catalogue_create_review_title({}, options)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.catalogue_create_review_title({}, options)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.people_profile_review_intro({}, options)}</p>
      {stale && <p role="status">{m.catalogue_create_review_stale({}, options)}</p>}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 pe-1 wrap-anywhere @lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] @lg:gap-x-4 @lg:ps-3">
        <div className="min-w-0 @lg:contents">
          <h3 className="text-sm font-semibold">{m.catalogue_create_type({}, options)}</h3>
          <p className="flex flex-wrap items-baseline gap-x-2">
            {descriptor.label && <bdi lang={descriptor.labelLanguage ?? undefined}>{descriptor.label}</bdi>}
            {!item.statements?.[videoFormProperty]?.length && videoFormChoice(descriptor, []) && (
              <span>· {m.work_role_video({}, options)}</span>
            )}
            <code dir="ltr" className={descriptor.label ? 'text-xs text-muted-foreground' : 'text-sm'}>
              {item.type}
            </code>
          </p>
        </div>
        <CreateReviewEdit
          label={`${m.people_profile_review_open({}, options)} · ${m.catalogue_create_type({}, options)}`}
          edit={editableTargets.has('create-type') ? () => onJump('create-type') : undefined}
        />
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.catalogue_create_terms({}, options)}
        locale={locale}
        editTerm={editTerm}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">{m.people_profile_initial({}, options)}</h3>
        {Object.entries(item.statements ?? {}).map(([property, statements]) => {
          const label = pageText(properties[property]?.labels, locale);
          return (
            <ContentItemFrame key={property} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
                {label.text || property}
              </ContentItemHeading>
              {statements.map((statement, index) => {
                const prefix = `/statements/${property.replaceAll('~', '~0').replaceAll('/', '~1')}/${index}`;
                const targetId = factTargets[prefix];
                const holder = targetId?.slice('generic-fact-'.length) ?? '';
                return (
                  <div key={targetId || index} className="min-w-0 space-y-2">
                    <StatementReview
                      watches={watches}
                      statement={statement}
                      read={read}
                      locale={locale}
                      targets={reviewTargets(holder)}
                      edit={
                        <CreateReviewEdit
                          label={`${m.people_profile_review_open({}, options)} · ${label.text || property}${statements.length > 1 ? ` · ${index + 1}` : ''}`}
                          edit={targetId && editableTargets.has(targetId) ? () => onJump(targetId) : undefined}
                        />
                      }
                    />
                  </div>
                );
              })}
            </ContentItemFrame>
          );
        })}
        {!Object.keys(item.statements ?? {}).length && <p>{m.catalogue_create_review_terms_only({}, options)}</p>}
      </div>
      {!!omitted.length && (
        <div role="status" className="min-w-0 space-y-2 text-sm text-muted-foreground">
          {omitted.map((fact) => (
            <p key={fact.holder} className="break-words">
              {pageText(properties[fact.property]?.labels, locale).text || fact.property}: {fact.property}.{' '}
              {m.catalogue_create_fact_unsupported({}, options)}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

export function GenericCreateFactsWorkspace({
  type,
  descriptor: typeDescriptor,
  facts,
  onChange,
  disabled,
  canEdit,
  locale,
  errors,
  factTargets,
  onInvalidate,
  descriptorIssue,
  specializedPath,
  videoFormSelected = false,
}: {
  type: string;
  descriptor: ReturnType<typeof genericCreateDescriptor> | undefined;
  facts: GenericCreateFact[];
  onChange: (update: (facts: GenericCreateFact[]) => GenericCreateFact[]) => void;
  disabled: boolean;
  canEdit: () => boolean;
  locale: string;
  errors: Violation[];
  factTargets: Record<string, string>;
  onInvalidate: () => void;
  descriptorIssue: 'missing' | 'unavailable' | 'unadmitted' | null;
  specializedPath?: string | undefined;
  videoFormSelected?: boolean;
}) {
  const options = { locale: locale as never };
  const descriptor = genericCreateDescriptor(typeDescriptor);
  const read: StatementFieldsRead | undefined = descriptor
    ? { release: genericCreateRead(descriptor), source: null, public: { related: {}, subject: { type } } }
    : undefined;
  const [choice, setChoice] = useState('');
  const [reuse, setReuse] = useState<
    | {
        source: ReuseSource;
        selected: string[];
        capture: ReturnType<typeof captureReuse>;
        applied: { holder: string; property: string; index: number }[];
        refused: { holder: string; property: string; reason: ReuseRefusal }[];
      }
    | undefined
  >();
  const [focusCopy, setFocusCopy] = useState<{ holder: string; index: number; nonce: number }>();
  const factsForReuse = () => facts.map((fact) => asFactDraft(fact, descriptor, descriptorIssue));
  const update = (holder: string, statement: StatementInput, targets?: EntityPickerSubject[]) => {
    if (!canEdit()) return;
    const currentDescriptor = descriptor;
    onChange((current) =>
      current.map((fact) =>
        fact.holder === holder
          ? {
              ...fact,
              statement,
              definitions: currentDescriptor
                ? genericCreateFactDefinitions(statement, currentDescriptor, fact.definitions)
                : fact.definitions,
              ...(targets ? { targets } : {}),
            }
          : fact,
      ),
    );
    onInvalidate();
  };
  const updateTarget = (
    holder: string,
    previousId: string | undefined,
    selected: EntityPickerSubject | undefined,
    part: SnakInput,
  ) => {
    if (!canEdit()) return;
    onChange((current) =>
      current.map((fact) => {
        if (fact.holder !== holder) return fact;
        const remaining = genericCreateTargetIds(fact.statement, part);
        const targets = fact.targets.filter((target) => target.id !== previousId || remaining.has(previousId ?? ''));
        if (selected && !targets.some((target) => target.id === selected.id)) targets.push(selected);
        return { ...fact, targets };
      }),
    );
  };
  const beginReuse = (fact: GenericCreateFact, index: number) => {
    if (!canEdit()) return;
    const group = fact.statement.references[index];
    if (!group) return;
    const source: ReuseSource = {
      holder: fact.holder,
      property: fact.property,
      groupIndex: index,
      snapshot: cloneReferenceGroup(group),
    };
    setReuse({ source, selected: [], capture: captureReuse(source, factsForReuse()), applied: [], refused: [] });
  };
  const applyReferenceReuse = () => {
    if (!reuse || !descriptor || !canEdit()) return;
    const current = factsForReuse();
    const result = applyReuse(current, reuse.source, reuse.selected.slice(0, reuseTargetLimit), read!.release);
    const next = facts.map((fact) => {
      const draft = result.drafts.find((item) => factHolder(item) === fact.holder);
      return draft
        ? {
            ...fact,
            statement: draft.statement,
            definitions: genericCreateFactDefinitions(draft.statement, descriptor, fact.definitions),
          }
        : fact;
    });
    onChange(() => next);
    onInvalidate();
    setReuse({
      ...reuse,
      selected: [],
      capture: captureReuse(reuse.source, result.drafts),
      applied: result.applied,
      refused: result.refused,
    });
  };
  const focusFact = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    for (let parent = target.parentElement; parent; parent = parent.parentElement)
      if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
    (target.matches('input,select,textarea,button,[role="combobox"]')
      ? target
      : target.querySelector<HTMLElement>(
          'input:not([disabled]),select:not([disabled]),textarea,button:not([disabled])',
        )
    )?.focus();
  };
  const rowErrors = (fact: GenericCreateFact) => {
    const targetId = `generic-fact-${fact.holder}`;
    const prefix = Object.entries(factTargets).find(([, id]) => id === targetId)?.[0];
    if (!prefix) return [];
    return errors
      .filter((error) => error.pointer === prefix || error.pointer.startsWith(`${prefix}/`))
      .map((error) => ({ ...error, pointer: error.pointer.replace(prefix, '/statement') }));
  };
  const remove = (holder: string) => {
    if (disabled) return;
    onChange((current) => current.filter((fact) => fact.holder !== holder));
    if (reuse?.source.holder === holder) setReuse(undefined);
    onInvalidate();
  };
  const usable = descriptor ? new Set(descriptor.definition.properties) : new Set<string>();
  const assetFields = usable.has('rezics:assetKind') || usable.has('rezics:packageKind');
  const kind = facts.find((fact) => fact.property === 'rezics:assetKind')?.statement.value;
  const video = type === 'rezics:VideoWork';
  const watch =
    video && usable.has('rezics:watchUrl') && descriptor?.propertyDefinitions['rezics:watchUrl']?.datatype === 'url';
  const focusWatch = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = focusWatch.current;
    focusWatch.current = null;
    if (id) document.getElementById(id)?.querySelector<HTMLInputElement>('input[type="url"]:enabled')?.focus();
  }, [facts]);
  function addFact(property: string) {
    if (
      !descriptor ||
      disabled ||
      descriptorIssue ||
      !canEdit() ||
      !canAddGenericFact(facts, descriptor.propertyDefinitions[property])
    )
      return;
    const fact = genericCreateFact(descriptor, property);
    if (!fact) return;
    if (property === 'rezics:watchUrl') focusWatch.current = 'generic-fact-' + fact.holder;
    onChange((current) => [...current, fact]);
    onInvalidate();
  }
  const event = usable.has('rezics:storyWork');
  const priority = event
    ? [
        'wdt:P585',
        'schema:startDate',
        'schema:endDate',
        'rezics:storyWork',
        'rezics:eventKind',
        'wdt:P921',
        'wdt:P710',
        'schema:location',
        'rezics:eventWork',
      ]
    : video
      ? [
          'rezics:assetKind',
          'rezics:packageKind',
          'rezics:elementKind',
          'rezics:versionOfAsset',
          'rezics:releaseOfPackage',
          'rezics:versionLabel',
          'rezics:elementOf',
          'rezics:elementCharacter',
          'rezics:partOfElement',
          'schema:author',
          'schema:keywords',
          'rezics:licenseName',
          'schema:license',
          'schema:encodingFormat',
          'schema:contentUrl',
          'rezics:hasFile',
          'schema:acquireLicensePage',
          ...assetPriority(kind?.type === 'value' ? kind.content : undefined),
          'rezics:galleryVideo',
          'rezics:galleryArtwork',
        ]
      : undefined;
  const properties =
    descriptor && priority
      ? [...new Set([...priority, ...descriptor.definition.facets, ...usable])].filter(
          (id) =>
            !(watch && id === 'rezics:watchUrl') &&
            !(videoFormSelected && id === videoFormProperty) &&
            usable.has(id) &&
            genericCreatePropertySupported(descriptor.propertyDefinitions[id]),
        )
      : [...usable];
  const selectedProperty = properties.includes(choice) ? descriptor?.propertyDefinitions[choice] : undefined;

  return (
    <section
      className="min-w-0 space-y-4 border-t pt-5"
      aria-labelledby={specializedPath ? undefined : 'generic-create-facts-title'}
    >
      {!specializedPath && (
        <div className="space-y-1">
          <ContentItemHeading id="generic-create-facts-title" level={2} className="text-lg font-semibold">
            {m.people_profile_initial({}, options)}
          </ContentItemHeading>
          <p className="text-sm text-muted-foreground">
            {event
              ? m.catalogue_event_create_hint({}, options)
              : video
                ? m.rw_catalogue_video_help({}, options)
                : m.people_profile_initial_help({}, options)}
          </p>
        </div>
      )}
      {descriptorIssue && (
        <p role="alert">
          {descriptorIssue === 'missing'
            ? m.catalogue_create_type_retired({}, options)
            : descriptorIssue === 'unadmitted'
              ? m.related_work_type_unadmitted({}, options)
              : m.catalogue_create_type_read_failed({}, options)}
        </p>
      )}
      {specializedPath ? (
        <div role="status" className="min-w-0 space-y-3">
          <p>{m.catalogue_create_specialized_notice({}, options)}</p>
          <a
            className={buttonVariants({ size: 'lg', className: 'ui-control-lg' })}
            href={`/${locale}${specializedPath}`}
            title={m.guide_new_tab({}, options)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {m.catalogue_create_specialized_open({}, options)}
            <ExternalLink aria-hidden />
          </a>
        </div>
      ) : descriptor && read ? (
        <>
          {type === 'rezics:AssetVersion' ? (
            <>
              <p className="text-sm text-muted-foreground">{m.asset_intake_terms({}, options)}</p>
              {!descriptorIssue && !disabled && canEdit() && (
                <AssetIntake
                  key={descriptor.releaseDigest}
                  descriptor={descriptor}
                  facts={facts}
                  locale={locale}
                  canEdit={canEdit}
                  onChange={onChange}
                />
              )}
            </>
          ) : (
            assetFields && <p className="text-sm text-muted-foreground">{m.rw_catalogue_asset_help({}, options)}</p>
          )}
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            {watch && (
              <Button
                type="button"
                variant="outline"
                className={wrap}
                disabled={
                  disabled ||
                  !!descriptorIssue ||
                  !canEdit() ||
                  !canAddGenericFact(facts, descriptor.propertyDefinitions['rezics:watchUrl'])
                }
                onClick={() => addFact('rezics:watchUrl')}
              >
                {m.rw_catalogue_watch_add({}, options)}
              </Button>
            )}
            <Field className={video ? 'min-w-0 flex-1 basis-48' : 'min-w-0 flex-1 basis-full sm:basis-64'}>
              <FieldLabel htmlFor="generic-create-property">{m.correction_add({}, options)}</FieldLabel>
              <Select
                value={choice === '' ? null : choice}
                disabled={disabled || !!descriptorIssue || !canEdit()}
                onValueChange={(nextSelectValue) => setChoice(nextSelectValue ?? '')}
              >
                <SelectTrigger id="generic-create-property" className="max-w-full">
                  <SelectValue>
                    {pageText(selectedProperty?.labels, locale).text || choice || m.correction_choose({}, options)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.correction_choose({}, options)}</SelectItem>
                    {properties.map((property) => {
                      const definition = descriptor.propertyDefinitions[property];
                      const label = pageText(definition?.labels, locale).text || property;
                      const canAdd = canAddGenericFact(facts, definition);
                      return (
                        <SelectItem key={property} value={property} disabled={!canAdd}>
                          {label}
                        </SelectItem>
                      );
                    })}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Button
              type="button"
              variant="outline"
              className={wrap}
              hidden={video && !choice}
              disabled={
                disabled || !!descriptorIssue || !canEdit() || !choice || !canAddGenericFact(facts, selectedProperty)
              }
              onClick={() => {
                if (!selectedProperty) return;
                addFact(choice);
                setChoice('');
              }}
            >
              {m.people_profile_add_fact(
                { field: pageText(selectedProperty?.labels, locale).text || choice || m.correction_value({}, options) },
                options,
              )}
            </Button>
          </div>
          {watch && facts.some((fact) => fact.property === 'rezics:watchUrl') && (
            <WatchLinkGuide type={type} locale={locale} />
          )}
          {facts.map((fact) => {
            const admitted = usable.has(fact.property) && !!descriptor.propertyDefinitions[fact.property];
            const definition = admitted ? descriptor.propertyDefinitions[fact.property] : fact.definition;
            const supported = admitted && genericCreatePropertySupported(definition);
            const targetId = `generic-fact-${fact.holder}`;
            const localErrors = rowErrors(fact);
            const feedback =
              supported && localErrors.length
                ? {
                    id: targetId,
                    errors: presentStatementViolations(
                      localErrors,
                      fact.statement,
                      read.release,
                      locale,
                      targetId,
                      statementHolderKey,
                    ),
                  }
                : undefined;
            const displayRead: StatementFieldsRead = {
              ...read,
              release: {
                ...read.release,
                properties: {
                  ...read.release.properties,
                  ...Object.fromEntries(
                    Object.entries(fact.definitions).filter(([id]) => !Object.hasOwn(read.release.properties, id)),
                  ),
                },
              },
            };
            const prefix = Object.entries(factTargets).find(([, id]) => id === targetId)?.[0];
            const targetFeedback = localErrors.length ? localErrors.map((error) => error.pointer) : [];
            const videoEvidence = videoFormSelected && fact.property === videoFormProperty;
            const field = (
              <fieldset
                id={targetId}
                key={fact.holder}
                disabled={disabled}
                className="min-w-0 space-y-3 border-t border-border pt-4"
                aria-invalid={!!targetFeedback.length || undefined}
              >
                <legend
                  className="max-w-full px-1 text-sm font-semibold [overflow-wrap:anywhere]"
                  lang={pageText(definition?.labels, locale).lang ?? undefined}
                >
                  {pageText(definition?.labels, locale).text || fact.property}
                </legend>
                {!admitted ? (
                  <div role="alert" className="space-y-2">
                    <p>{m.catalogue_create_fact_withdrawn({}, options)}</p>
                    <p className="break-all text-sm">
                      <code>{fact.property}</code>
                    </p>
                    <div className="min-w-0 space-y-2">
                      <p>{m.correction_preserved({}, options)}</p>
                      <PartValue part={fact.statement} read={displayRead} locale={locale} />
                    </div>
                  </div>
                ) : !supported ? (
                  <div role="status" className="space-y-2">
                    <p>{m.catalogue_create_fact_unsupported({}, options)}</p>
                    <PartValue part={fact.statement} read={displayRead} locale={locale} />
                  </div>
                ) : (
                  <fieldset disabled={disabled || !!descriptorIssue || !canEdit()} className="contents">
                    <StatementFields
                      draft={fact.statement}
                      referencesOnly={videoEvidence}
                      current={read}
                      locale={locale}
                      heading="parent"
                      localDraft
                      stablePartAddresses
                      feedback={feedback}
                      unitLabel={(id) => quantityUnitLabel(id, read.public.related, locale) ?? id}
                      change={(statement) => update(fact.holder, statement)}
                      valueControl={
                        definition?.datatype === 'wikibase-item' && definition.targets?.length ? (
                          <ItemTargetControl
                            part={fact.statement}
                            definition={definition}
                            targets={fact.targets}
                            locale={locale}
                            disabled={disabled || !!descriptorIssue || !canEdit()}
                            onChange={(value) => update(fact.holder, { ...fact.statement, value })}
                            onTargetChange={(previousId, selected, part) =>
                              updateTarget(fact.holder, previousId, selected, part)
                            }
                          />
                        ) : undefined
                      }
                      partControl={(part, change) => {
                        const partDefinition = descriptor.propertyDefinitions[part.property.id];
                        if (partDefinition?.datatype !== 'wikibase-item' || !partDefinition.targets?.length)
                          return undefined;
                        return (
                          <ItemTargetControl
                            part={part}
                            definition={partDefinition}
                            targets={fact.targets}
                            locale={locale}
                            disabled={disabled || !!descriptorIssue || !canEdit()}
                            onChange={change}
                            onTargetChange={(previousId, selected, targetPart) =>
                              updateTarget(fact.holder, previousId, selected, targetPart)
                            }
                          />
                        );
                      }}
                      reuse={
                        facts.length > 1
                          ? { disabled: disabled || !canEdit(), onReuse: (index) => beginReuse(fact, index) }
                          : undefined
                      }
                      focusReference={
                        focusCopy?.holder === fact.holder
                          ? { index: focusCopy.index, nonce: focusCopy.nonce }
                          : undefined
                      }
                    />
                  </fieldset>
                )}
                {feedback && fact.property === 'rezics:watchUrl' && (
                  <StatementViolationLinks feedback={feedback} locale={locale} active={canEdit} />
                )}
                {prefix && localErrors.length > 0 && (
                  <ResourceDetails label={m.catalogue_creation_technical_details({}, options)} locale={locale}>
                    <ul className="list-disc break-all ps-5">
                      {localErrors.map((error, index) => (
                        <li key={index}>
                          <code>{error.pointer}</code> · {error.code}
                        </li>
                      ))}
                    </ul>
                  </ResourceDetails>
                )}
                <RemoveFact fact={fact} disabled={disabled} locale={locale} onRemove={() => remove(fact.holder)} />
              </fieldset>
            );
            if (!videoEvidence) return field;
            return (
              <NativeDisclosure
                key={fact.holder}
                open={!!feedback || focusCopy?.holder === fact.holder || undefined}
                label={
                  <>
                    {m.correction_references({}, options)} · {pageText(definition?.labels, locale).text}
                  </>
                }
              >
                {field}
              </NativeDisclosure>
            );
          })}
          {reuse && (
            <ReferenceReusePanel
              source={reuse.source}
              drafts={factsForReuse()}
              selected={reuse.selected}
              read={{ release: read.release, public: { related: read.public.related } }}
              locale={locale}
              capture={reuse.capture}
              applied={reuse.applied}
              refused={reuse.refused}
              onSelected={(selected) => setReuse((current) => (current ? { ...current, selected } : current))}
              onApply={applyReferenceReuse}
              onCancel={() => setReuse(undefined)}
              onRefresh={() =>
                setReuse((current) =>
                  current ? { ...current, capture: captureReuse(current.source, factsForReuse()) } : current,
                )
              }
              onOpen={(holder, index) =>
                setFocusCopy((current) => ({ holder, index, nonce: (current?.nonce ?? 0) + 1 }))
              }
            />
          )}
        </>
      ) : (
        <p role="alert">{m.catalogue_create_type_read_failed({}, options)}</p>
      )}
    </section>
  );
}

export function genericCreateFactPointers(
  errors: Violation[],
  factTargets: Record<string, string>,
): Record<string, string> {
  const targets: Record<string, string> = Object.create(null);
  for (const error of errors) {
    const match = Object.entries(factTargets).find(
      ([prefix]) => error.pointer === prefix || error.pointer.startsWith(`${prefix}/`),
    );
    if (match) targets[error.pointer] = match[1];
  }
  return targets;
}

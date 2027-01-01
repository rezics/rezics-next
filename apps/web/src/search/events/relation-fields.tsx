import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { FILTER_LIMITS, type EventRelation, type EventRelationFilter } from '@rezics/filter';
import { ChoiceField } from '@rezics/ui/choice-field';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { referenceId } from '../../subject/pasted-reference';
import { resolveConditionEntityLabels } from '../condition-entity';
import type { ConditionMetadata } from '../contracts/condition-metadata';
import { searchSessionOwner } from '../search-session-owner';
import { readEventTerms } from './relation-context';
import {
  disclosedProperties,
  eventProperties,
  releasedTargets,
  sameRelation,
  type EventProperty,
  type PropertyTargets,
} from './relation-model';
import { EventSubjectPicker } from './relation-subject';

export { EventSubjectPicker };

export type EventRelationFieldsProps = {
  locale: string;
  limit: number;
  value: readonly EventRelationFilter[];
  onChange(next: EventRelationFilter[]): void;
  disabled?: boolean | undefined;
  metadata?: ConditionMetadata | undefined;
  choices?: readonly EventRelation[] | undefined;
  /** Current catalogue rows can already name saved operands. They never extend a restricted choices list. */
  known?: readonly EventRelation[] | undefined;
  contextId?: string | undefined;
};

const concept = ['skos:Concept'];
const scheme = ['skos:ConceptScheme'];
const none: readonly EventProperty[] = [];

/** A supplied page, including an empty page, forbids every external label and suggestion read. */
export function EventRelationFields(props: EventRelationFieldsProps) {
  const { choices, value, metadata, locale, contextId } = props;
  if (choices !== undefined) {
    const properties = disclosedProperties(choices);
    if (!value.length && !properties.size) return null;
    return <Relations {...props} properties={[...properties.values()]} disclosed={properties} />;
  }
  if (!metadata) return value.length ? <Relations {...props} properties={none} /> : null;
  return (
    <CatalogueRelations key={JSON.stringify([contextId, locale, metadata.digest])} {...props} metadata={metadata} />
  );
}

function CatalogueRelations(props: EventRelationFieldsProps & { metadata: ConditionMetadata }) {
  const owner = searchSessionOwner(useSession());
  const { metadata, contextId, locale } = props;
  const [attempt, setAttempt] = useState(0);
  const [local, setLocal] = useState<{ owner: string; terms: EventProperty[] | null }>();
  useEffect(() => {
    if (!owner || !contextId || contextId === PAGE_GLOBAL_CONTEXT || !referenceId.test(contextId)) return;
    const controller = new AbortController();
    const receive = (terms: EventProperty[] | null) => {
      if (!controller.signal.aborted) setLocal({ owner, terms });
    };
    void readEventTerms({ data: { contextId, locale, owner }, signal: controller.signal }).then(receive, () =>
      receive(null),
    );
    return () => controller.abort();
  }, [contextId, locale, owner, attempt]);
  const terms = owner && local?.owner === owner ? local.terms : undefined;
  const properties = useMemo(() => eventProperties(metadata, locale, terms ?? none), [metadata, locale, terms]);
  return (
    <>
      {terms === null && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.zone_event_relation_context_notice()}
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ui-control-sm"
            onClick={() => {
              setLocal(undefined);
              setAttempt(attempt + 1);
            }}
          >
            {m.subject_section_retry()}
          </Button>
        </p>
      )}
      {!!(properties.length || props.value.length) && <Relations key={owner} {...props} properties={properties} />}
    </>
  );
}

type Fields = EventRelationFieldsProps & {
  properties: readonly (EventProperty | PropertyTargets)[];
  disclosed?: ReadonlyMap<string, PropertyTargets>;
};

function namedItems(items: readonly { id: string; label: string }[]) {
  const ids = items.map(({ id }) => id);
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { label } of items) {
    if (seen.has(label)) repeated.add(label);
    seen.add(label);
  }
  return items.map(({ id, label }) => ({
    value: id,
    label: repeated.has(label) ? label + ' · ' + shortenIdentifier(id, ids) : label,
  }));
}

function operandIds(predicate: EventRelationFilter) {
  return [
    ...predicate.in,
    ...(predicate.role ? [predicate.role] : []),
    ...(predicate.concept ? [predicate.concept.scheme] : []),
  ];
}

function Relations({
  properties,
  disclosed,
  known: rows,
  metadata,
  locale,
  value,
  limit,
  onChange,
  disabled = false,
}: Fields) {
  const [property, setProperty] = useState('');
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const labels = namedItems(properties);
  const current = properties.find(({ id }) => id === property) ?? properties[0];
  const known = new Map<string, string>(disclosed ? undefined : names);
  if (disclosed) {
    for (const { targets } of disclosed.values()) {
      for (const [id, { name, roles }] of targets) {
        known.set(id, name);
        for (const [role, label] of roles) known.set(role, label);
      }
    }
  } else
    for (const row of rows ?? []) {
      known.set(row.subjectId, row.name);
      if (row.role) known.set(row.role.subjectId, row.role.name);
    }
  const ids = value.flatMap(operandIds);
  // Reloaded catalogue filters carry identifiers only. Ask for exact, currently released labels.
  // A supplied list of choices, including the empty list, remains the entire vocabulary for this visit.
  const pending =
    disclosed || !metadata ? [] : value.filter(({ property }) => properties.some(({ id }) => property === id));
  const requested = pending
    .flatMap(operandIds)
    .filter((id) => !known.has(id))
    .slice(0, FILTER_LIMITS.in);
  const requestKey = JSON.stringify(requested);
  useEffect(() => {
    if (disclosed || !metadata || !requested.length) return;
    const bases = new Set([...concept, ...scheme]);
    for (const { property } of pending) {
      const targets = properties.find(({ id }) => property === id)?.targets;
      if (Array.isArray(targets)) for (const target of targets) bases.add(target);
    }
    const targets = releasedTargets(metadata, [...bases]);
    if (!targets.length || targets.length > FILTER_LIMITS.in) return;
    const controller = new AbortController();
    const context = { locale, available: true, ...(metadata.digest && { release: metadata.digest }) };
    void resolveConditionEntityLabels(requested, targets, context, controller.signal).then(
      ({ labels }) => {
        if (!controller.signal.aborted && Object.keys(labels).length)
          setNames(
            (previous) =>
              new Map([...previous, ...Object.entries(labels).map(([id, { label }]) => [id, label] as const)]),
          );
      },
      () => {
        // A withheld or unavailable label leaves the original identifier visible and removable.
      },
    );
    return () => controller.abort();
  }, [disclosed, locale, metadata, properties, requestKey]);
  const text = (id: string) => known.get(id) ?? shortenIdentifier(id, ids);
  function add(filter: EventRelationFilter, selected: EntityPickerSubject[]) {
    if (disabled || value.length >= limit || value.some((item) => sameRelation(item, filter))) return;
    if (!disclosed) setNames(new Map([...names, ...selected.map(({ id, title }) => [id, title] as const)]));
    onChange([...value, filter]);
  }
  return (
    <div className="min-w-0 space-y-2">
      {!!value.length && (
        <ul className="flex min-w-0 flex-wrap gap-2" aria-label={m.zone_event_relation_label()}>
          {value.map((entry, index) => {
            const property = labels.find((item) => item.value === entry.property)?.label ?? entry.property;
            const label = [
              property,
              new Intl.ListFormat(locale, { type: 'disjunction' }).format(entry.in.map(text)),
              ...(entry.role ? [m.zone_event_relation_role() + ' · ' + text(entry.role)] : []),
              ...(entry.concept ? [m.condition_concept_scheme() + ' · ' + text(entry.concept.scheme)] : []),
              ...(entry.concept?.includeChildren ? [m.condition_concept_descendants()] : []),
            ].join(' · ');
            return (
              <li key={JSON.stringify([entry, index])} className="min-w-0">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={disabled}
                  className="ui-control-sm h-auto max-w-full py-1 text-start whitespace-normal"
                  aria-label={m.search_empty_remove_facet({ value: label })}
                  onClick={() => onChange(value.filter((_, i) => i !== index))}
                >
                  <span className="min-w-0 wrap-anywhere">{label}</span>
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {current && value.length < limit && (
        <NativeDisclosure label={m.zone_event_relation_label()}>
          <div className="grid min-w-0 gap-3 py-3">
            <ChoiceField
              label={m.zone_event_relation_picker()}
              wrap
              disabled={disabled}
              items={labels}
              value={current.id}
              onValueChange={setProperty}
            />
            <Operands
              key={JSON.stringify([current.id, value.length])}
              property={current.id}
              disclosed={disclosed?.get(current.id)}
              targets={Array.isArray(current.targets) ? current.targets : []}
              metadata={metadata}
              locale={locale}
              value={value}
              disabled={disabled}
              add={add}
            />
          </div>
        </NativeDisclosure>
      )}
    </div>
  );
}

type OperandsProps = Pick<EventRelationFieldsProps, 'locale' | 'value' | 'metadata'> & {
  property: string;
  disclosed: PropertyTargets | undefined;
  targets: readonly string[];
  disabled: boolean;
  add(filter: EventRelationFilter, selected: EntityPickerSubject[]): void;
};

function Operands({ property, disclosed, targets, metadata, locale, value, disabled, add }: OperandsProps) {
  const [target, setTarget] = useState<EntityPickerSubject>();
  const [role, setRole] = useState<EntityPickerSubject>();
  const [schemeChoice, setScheme] = useState<EntityPickerSubject>();
  const [includeChildren, setChildren] = useState(false);
  const [localTarget, chooseTarget] = useState('');
  const [localRole, chooseRole] = useState('');
  const id = useId();
  const options = disclosed ? namedItems([...disclosed.targets].map(([id, { name }]) => ({ id, label: name }))) : [];
  const selected = disclosed ? (disclosed.targets.has(localTarget) ? localTarget : options[0]?.value) : target?.id;
  const roles = selected && disclosed?.targets.get(selected)?.roles;
  const qualified = disclosed ? (roles && roles.has(localRole) ? localRole : undefined) : role?.id;
  const filter = selected
    ? {
        property,
        in: [selected],
        ...(qualified ? { role: qualified } : {}),
        ...(schemeChoice ? { concept: { scheme: schemeChoice.id, includeChildren } } : {}),
      }
    : undefined;
  const picker = { locale, disabled };
  return (
    <>
      {disclosed ? (
        <>
          <ChoiceField
            label={m.zone_event_relation_target()}
            wrap
            items={options}
            value={selected ?? ''}
            disabled={disabled}
            onValueChange={(item) => {
              chooseTarget(item);
              chooseRole('');
            }}
          />
          {roles && roles.size > 0 && (
            <ChoiceField
              label={m.zone_event_relation_role()}
              wrap
              items={[
                { value: '', label: m.zone_event_relation_any_role() },
                ...namedItems([...roles].map(([id, label]) => ({ id, label }))),
              ]}
              value={qualified ?? ''}
              disabled={disabled}
              onValueChange={chooseRole}
            />
          )}
        </>
      ) : (
        metadata && (
          <>
            <EventSubjectPicker
              {...picker}
              label={m.zone_event_relation_target()}
              metadata={metadata}
              targets={targets}
              value={target?.id}
              onChange={(item) => {
                setTarget(item);
                setRole(undefined);
                setScheme(undefined);
                setChildren(false);
              }}
            />
            {target && property === 'wdt:P710' && (
              <EventSubjectPicker
                {...picker}
                label={m.zone_event_relation_role()}
                metadata={metadata}
                targets={concept}
                value={role?.id}
                onChange={setRole}
              />
            )}
            {target && (property === 'wdt:P921' || property === 'rezics:eventKind') && (
              <>
                <EventSubjectPicker
                  {...picker}
                  metadata={metadata}
                  label={m.condition_concept_scheme()}
                  targets={scheme}
                  value={schemeChoice?.id}
                  onChange={setScheme}
                />
                {schemeChoice && (
                  <Field orientation="horizontal">
                    <Checkbox
                      id={id}
                      disabled={disabled}
                      checked={includeChildren}
                      onCheckedChange={(next) => setChildren(next === true)}
                    />
                    <FieldLabel htmlFor={id}>{m.condition_concept_descendants()}</FieldLabel>
                  </Field>
                )}
              </>
            )}
          </>
        )
      )}
      <Button
        type="button"
        variant="outline"
        className="ui-control justify-self-start"
        disabled={disabled || !filter || value.some((item) => sameRelation(item, filter))}
        onClick={() =>
          filter &&
          add(
            filter,
            [target, role, schemeChoice].filter((entry) => entry !== undefined),
          )
        }
      >
        {m.zone_event_relation_add()}
      </Button>
    </>
  );
}

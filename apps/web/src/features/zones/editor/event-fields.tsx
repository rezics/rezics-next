import type { Config, CustomField } from '@puckeditor/core';
import type { CompositionDocument, CompositionNode, EventTimelineProps } from '@rezics/composition';
import { EVENT_LIMITS, type EventScope } from '@rezics/filter';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { ConditionMetadata } from '../../../search/contracts/condition-metadata';
import { EventRelationFields, EventSubjectPicker } from '../../../search/events/relation-fields';
import { referenceId } from '../../../subject/pasted-reference';
import type { ZoneConfigureInput } from '../../../zones/appearance';

const works = ['schema:CreativeWork'];
const sources = () => [
  { value: 'scope' as const, label: m.zone_editor_scopes() },
  { value: 'collection' as const, label: m.zone_event_collection() },
];
type Fields = { locale: string; metadata: ConditionMetadata | undefined; disabled: boolean };

function CountField({
  label,
  value,
  disabled,
  maximum,
  change,
}: {
  label: string;
  value: number;
  disabled: boolean;
  maximum: number;
  change(value: number): void;
}) {
  const id = useId();
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        disabled={disabled}
        type="number"
        inputMode="numeric"
        value={value || ''}
        min={1}
        max={maximum}
        step={1}
        aria-invalid={!Number.isInteger(value) || value < 1 || value > maximum}
        onChange={(event) => change(Number(event.target.value))}
      />
    </Field>
  );
}

function TimelineScope({
  value,
  disabled,
  metadata,
  locale,
  onChange,
}: Fields & {
  value: EventScope;
  onChange(scope: EventScope): void;
}) {
  const context = useId();
  const previous = useRef<Extract<EventScope, { axis: 'story' }> | null>(null);
  const { contextId, relations } = value;
  const [contextOpen, setContextOpen] = useState(!!contextId);
  return (
    <div className="@container/timeline-fields grid min-w-0 gap-3">
      <ChoiceField<EventScope['axis']>
        label={m.zone_event_axis()}
        disabled={disabled}
        value={value.axis}
        items={[
          { value: 'calendar', label: m.zone_event_calendar() },
          { value: 'story', label: m.zone_event_story() },
        ]}
        onValueChange={(axis) => {
          if (value.axis === axis) return;
          const shared = { ...(contextId && { contextId }), ...(relations && { relations }) };
          if (value.axis === 'story') previous.current = value;
          const story = previous.current;
          onChange(
            axis === 'story'
              ? {
                  axis,
                  ...shared,
                  work: story?.work ?? '',
                  unit: story?.unit ?? 'episode',
                  maxThrough: story?.maxThrough ?? 1,
                }
              : { axis, ...shared },
          );
        }}
      />
      {value.axis === 'story' && (
        <>
          {metadata ? (
            <EventSubjectPicker
              metadata={metadata}
              targets={works}
              value={value.work}
              locale={locale}
              disabled={disabled}
              label={m.zone_event_work()}
              onChange={(item) => onChange({ ...value, work: item?.id ?? '' })}
            />
          ) : (
            <p role="status">{m.zone_editor_option_unavailable()}</p>
          )}
          {metadata && !value.work && <FieldDescription>{m.event_work_required()}</FieldDescription>}
          <div className="grid min-w-0 gap-3 @sm/timeline-fields:grid-cols-2">
            <ChoiceField<'episode' | 'chapter' | 'part'>
              label={m.zone_event_unit()}
              value={value.unit ?? 'episode'}
              disabled={disabled}
              items={[
                { value: 'episode', label: m.catalogue_file_episode() },
                { value: 'chapter', label: m.book_reader_chapter() },
                { value: 'part', label: m.book_reader_part() },
              ]}
              onValueChange={(unit) => onChange({ ...value, unit })}
            />
            <CountField
              label={m.zone_event_max_through()}
              value={value.maxThrough}
              disabled={disabled}
              maximum={EVENT_LIMITS.progress}
              change={(maxThrough) => onChange({ ...value, maxThrough })}
            />
          </div>
          <FieldDescription>{m.zone_event_first()}</FieldDescription>
        </>
      )}
      <NativeDisclosure
        label={m.zone_event_context()}
        open={contextOpen}
        onToggle={(event) => setContextOpen(event.currentTarget.open)}
      >
        <Field className="min-w-0 py-2">
          <Input
            id={context}
            disabled={disabled}
            value={contextId ?? ''}
            aria-label={m.zone_event_context()}
            maxLength={36}
            spellCheck={false}
            autoCapitalize="none"
            aria-invalid={!!contextId && !referenceId.test(contextId)}
            aria-describedby={context + '-hint'}
            onChange={(event) => {
              const next = { ...value };
              const id = event.target.value.trim().toLowerCase();
              if (id) next.contextId = id;
              else delete next.contextId;
              onChange(next);
            }}
          />
          <FieldDescription id={context + '-hint'}>{m.zone_event_context_hint()}</FieldDescription>
        </Field>
      </NativeDisclosure>
      <EventRelationFields
        locale={locale}
        contextId={contextId}
        metadata={metadata}
        limit={EVENT_LIMITS.scopeRelations}
        disabled={disabled}
        value={relations ?? []}
        onChange={(selected) => {
          const next = { ...value };
          if (selected.length) next.relations = selected;
          else delete next.relations;
          onChange(next);
        }}
      />
    </div>
  );
}

/** A plain page keeps its ordinary title and text. Adding a timeline never edits the site's sources. */
export function PageTimeline({
  document,
  timeline,
  draft,
  onChange,
  ...fields
}: Fields & {
  document: CompositionDocument;
  timeline: CompositionNode | undefined;
  draft: ZoneConfigureInput;
  onChange(next: CompositionDocument): void;
}) {
  const focus = useRef<HTMLDivElement>(null);
  const id = useId();
  const { disabled } = fields;
  const props = timeline?.props as EventTimelineProps | undefined;
  function change(next?: EventTimelineProps) {
    if (disabled) return;
    const content = document.content.filter((node) => node !== timeline);
    if (next) {
      const index = content.at(-1)?.type === 'Section' ? content.length - 1 : content.length;
      content.splice(index, 0, { type: 'EventTimeline', props: next });
    }
    onChange({ ...document, content });
    if (!timeline || !next)
      requestAnimationFrame(() => focus.current?.querySelector<HTMLElement>('[role="combobox"],button')?.focus());
  }
  const collection = props?.source === 'collection';
  const issue = collection
    ? draft.mounts.length !== 1 && m.zone_event_mount()
    : !draft.configuration.scope.length && m.zone_event_scope();
  return (
    <div ref={focus} className="@container min-w-0">
      {props ? (
        <fieldset
          id="zone-timeline"
          tabIndex={-1}
          className="grid min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] gap-3 border-y py-4"
        >
          <legend className="pe-3 font-semibold">{m.zone_event_title()}</legend>
          <div className="grid min-w-0 items-start gap-3 @sm:grid-cols-2">
            <div className="grid min-w-0 gap-1.5">
              <ChoiceField<EventTimelineProps['source']>
                id={id}
                label={m.zone_event_source()}
                value={props.source}
                items={sources()}
                disabled={disabled}
                aria-invalid={!!issue}
                aria-describedby={issue ? id + '-error' : undefined}
                onValueChange={(source) => change({ ...props, source })}
              />
              {issue && (
                <FieldDescription id={id + '-error'}>
                  <a
                    className="ui-touch-target font-medium text-foreground underline underline-offset-4"
                    href={collection ? '#zone-mounts' : '#zone-scopes'}
                  >
                    {issue}
                  </a>
                </FieldDescription>
              )}
            </div>
            <CountField
              label={m.zone_event_limit()}
              value={props.limit}
              maximum={EVENT_LIMITS.page}
              disabled={disabled}
              change={(limit) => change({ ...props, limit })}
            />
          </div>
          <TimelineScope {...fields} value={props.scope} onChange={(scope) => change({ ...props, scope })} />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm justify-self-start"
            disabled={disabled}
            onClick={() => change()}
          >
            {m.zone_event_remove()}
          </Button>
        </fieldset>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={disabled}
          onClick={() =>
            change({
              id: crypto.randomUUID(),
              source: !draft.configuration.scope.length && draft.mounts.length === 1 ? 'collection' : 'scope',
              scope: { axis: 'calendar' },
              limit: EVENT_LIMITS.defaultPage,
            })
          }
        >
          {m.zone_event_add()}
        </Button>
      )}
    </div>
  );
}

/** Nested timelines use the same policy controls as the ordinary Zone page form. */
export function configureTimeline(config: Config, locale: string, metadata: ConditionMetadata | undefined) {
  const component = config.components.EventTimeline!;
  const scope: CustomField<EventScope> = {
    type: 'custom',
    label: m.zone_event_title(),
    render: ({ value, onChange, readOnly }) => (
      <TimelineScope locale={locale} metadata={metadata} disabled={!!readOnly} value={value} onChange={onChange} />
    ),
  };
  component.label = m.zone_event_title();
  component.fields = {
    source: { type: 'select', label: m.zone_event_source(), options: sources() },
    scope,
    limit: { type: 'number', label: m.zone_event_limit(), min: 1, max: EVENT_LIMITS.page, step: 1 },
    title: { ...component.fields!.title!, label: m.zone_editor_page_title() },
  };
  component.render = ({ source, scope: value, limit }) => (
    <div className="grid gap-1 rounded-md border border-dashed p-3 text-sm">
      <strong>{m.zone_event_title()}</strong>
      <span>
        {source === 'collection' ? m.zone_event_collection() : m.zone_editor_scopes()} ·{' '}
        {value.axis === 'story' ? m.zone_event_story() : m.zone_event_calendar()}
      </span>
      <span>
        {m.zone_event_limit()} · {limit}
      </span>
    </div>
  );
}

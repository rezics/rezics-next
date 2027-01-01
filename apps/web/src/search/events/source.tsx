import { useEffect, useId, useState } from 'react';
import { EVENT_LIMITS, type EventScope } from '@rezics/filter';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import {
  CollectionPicker,
  nativeCollections,
  type CollectionChoice,
} from '../../library/collections/collection-picker';
import { m } from '../../paraglide/messages.js';
import { referenceId } from '../../subject/pasted-reference';
import { useSession } from '../../session/query';
import type { ConditionMetadata } from '../contracts/condition-metadata';
import { type EventAddress, type EventSourceSelection } from './address';
import { EventSubjectPicker } from './relation-fields';

const works = ['schema:CreativeWork'];
type Story = Extract<EventScope, { axis: 'story' }>;

/** Committing the source is explicit. A change of work starts at the first completed unit. */
export function TimelineSource({
  visit,
  metadata,
  locale,
  onChange,
}: {
  visit: EventAddress;
  metadata?: ConditionMetadata | undefined;
  locale: string;
  onChange(source: EventSourceSelection): void;
}) {
  const id = useId();
  const session = useSession();
  const viewer = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const { scope, collectionId } = visit;
  const [axis, setAxis] = useState(scope.axis);
  const [work, setWork] = useState(scope.axis === 'story' ? scope.work : '');
  const [unit, setUnit] = useState<NonNullable<Story['unit']>>(
    scope.axis === 'story' ? (scope.unit ?? 'episode') : 'episode',
  );
  const [context, setContext] = useState(scope.contextId ?? '');
  const [editing, setEditing] = useState(false);
  const [collection, setCollection] = useState<CollectionChoice | null>(
    collectionId
      ? {
          id: collectionId,
          title: shortenIdentifier(collectionId, [collectionId]),
          detail: null,
          viewer,
        }
      : null,
  );
  // A shared URL only carries an identifier. Resolve its title under the same viewer,
  // without letting a late lookup undo a draft change or a cleared selection.
  const [resolved, setResolved] = useState<CollectionChoice>();
  useEffect(() => {
    if (!collectionId) return;
    const controller = new AbortController();
    void nativeCollections.find(viewer, collectionId, controller.signal).then(
      (item) => {
        if (!controller.signal.aborted && item?.id === collectionId) setResolved({ ...item, viewer });
      },
      () => {},
    );
    return () => controller.abort();
  }, [collectionId, locale, viewer]);
  const current = resolved && resolved.viewer === viewer && resolved.id === collectionId ? resolved : undefined;
  const invalid = !!context && !referenceId.test(context);
  const description = [
    scope.axis === 'story' ? m.zone_event_story() : m.zone_event_calendar(),
    scope.contextId && m.zone_event_context(),
    collectionId && (current?.title || m.library_collection_identity()),
  ]
    .filter(Boolean)
    .join(' · ');

  function submit() {
    if (editing || invalid || (axis === 'story' && !work)) return;
    const common = context ? { contextId: context } : {};
    const next: EventScope =
      axis === 'story' ? { ...common, axis, work, unit, maxThrough: EVENT_LIMITS.progress } : { ...common, axis };
    onChange({ scope: next, ...(collection && { collectionId: collection.id }) });
  }

  return (
    <NativeDisclosure
      label={
        <span className="min-w-0">
          {m.event_source()}
          <span className="mt-1 block text-xs font-normal text-muted-foreground">{description}</span>
        </span>
      }
    >
      <div className="space-y-4 py-2">
        <ChoiceField<EventScope['axis']>
          label={m.zone_event_axis()}
          items={[
            { value: 'calendar', label: m.zone_event_calendar() },
            { value: 'story', label: m.zone_event_story() },
          ]}
          value={axis}
          onValueChange={setAxis}
        />
        {axis === 'story' && (
          <>
            {metadata ? (
              <EventSubjectPicker
                label={m.zone_event_work()}
                locale={locale}
                metadata={metadata}
                targets={works}
                value={work || undefined}
                disabled={false}
                onChange={(item) => setWork(item?.id ?? '')}
              />
            ) : (
              <p role="alert">{m.search_refinement_metadata_unavailable()}</p>
            )}
            {!work && <p className="text-xs text-muted-foreground">{m.event_work_required()}</p>}
            <ChoiceField<NonNullable<Story['unit']>>
              label={m.zone_event_unit()}
              items={[
                { value: 'episode', label: m.catalogue_file_episode() },
                { value: 'chapter', label: m.book_reader_chapter() },
                { value: 'part', label: m.book_reader_part() },
              ]}
              value={unit}
              onValueChange={setUnit}
            />
          </>
        )}
        <CollectionPicker
          label={m.library_collection_identity()}
          viewer={viewer}
          value={current && collection?.id === current.id ? current : collection}
          onValueChange={setCollection}
          onEditingChange={setEditing}
        />
        <div className="space-y-1">
          <label htmlFor={id} className="text-sm font-medium">
            {m.zone_event_context()}
          </label>
          <Input
            id={id}
            value={context}
            spellCheck={false}
            autoCapitalize="none"
            maxLength={36}
            aria-invalid={invalid}
            aria-describedby={id + '-hint'}
            onChange={(e) => setContext(e.target.value.trim().toLowerCase())}
          />
          <p id={id + '-hint'} className="text-xs leading-relaxed text-muted-foreground">
            {invalid ? m.event_invalid() : m.zone_event_context_hint()}
          </p>
        </div>
        <Button
          type="button"
          className="h-auto min-h-9 max-w-full whitespace-normal"
          variant="secondary"
          onClick={submit}
          disabled={editing || invalid || (axis === 'story' && !work)}
        >
          {m.event_source_apply()}
        </Button>
      </div>
    </NativeDisclosure>
  );
}

import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { entityPickerPeers, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useClassificationVisit } from '../community/realm-community/classification-visit';
import { isSubjectType, linkedSubjectAddress } from '../community/realm-community/linked-subject-address';
import { readDiscussionSubjects } from '../community/realm-community/linked-subject-transport';
import { managedAddress, type ManagedFilters } from '../community/realm-community/managed-address';
import { readManagedClassifications } from '../community/realm-community/managed-transport';
import {
  readPublicDiscussionClassifications,
  readPublicDiscussionSubjects,
} from '../community/realm-community/public-discussion-transport';
import { m } from '../paraglide/messages.js';
import { publicationReturnForPlace } from './publication-return';
import { discussionSubjectLimit, isPublicationScopeId } from './publication-scope';
import { useThreadCreationVisit } from './thread-creation-lifetime';

type Filter =
  | { source: 'managed'; query: Omit<ManagedFilters, 'cursor'> & { subjectId: string } }
  | { source: 'linked'; query: { subjectId: string; subjectType: string } };

/** A private position belongs only to the return. An option ID never stands in for an opening link. */
export function openingSubjectFilter(
  returnTo: string | undefined,
  realmId: string,
  locale: string,
): Filter | undefined {
  const href = publicationReturnForPlace(returnTo, realmId, locale);
  if (!href) return;
  const { searchParams } = new URL(href, 'https://rezics.invalid');
  if (searchParams.get('view') !== 'classification') return;
  const subjectId = searchParams.get('subject');
  if (!isPublicationScopeId(subjectId)) return;
  const managed = managedAddress(searchParams);
  if (managed) {
    const { cursor, ...query } = managed;
    return { source: 'managed', query: { ...query, subjectId } };
  }
  const { subjectType, expired } = linkedSubjectAddress(searchParams);
  if (!expired && subjectType) return { source: 'linked', query: { subjectType, subjectId } };
}

type Reader = { subject: string | null; locale: string; signal: AbortSignal };
type Original = { id: string; name: string; type: string };
type Result =
  | { kind: 'ready'; original: Original; typeLabel: string }
  | { kind: 'continue'; cursor: string }
  | { kind: 'denied'; refreshExposure?: true }
  | { kind: 'stale' | 'unavailable' | 'absent' };

type Props = {
  realmId: string;
  publicRealm: boolean;
  accountId: string;
  filter: Filter;
  inputId: string;
  typeLabels: Record<string, string>;
  choices: readonly string[];
  value: readonly EntityPickerSubject[];
  onChange: (next: EntityPickerSubject[]) => void;
  checking: boolean;
  onChecking: (checking: boolean) => void;
};

// Both directories check the viewer and public originals. A managed intersection can legitimately be empty.
// A linked window can only identify its selected Subject after witnessing a readable opening.
async function readOriginal(
  { realmId, accountId, filter, typeLabels }: Props,
  { subject, locale, signal }: Reader,
  publicly: boolean,
  threadCursor?: string,
): Promise<Result> {
  if (!subject || subject !== accountId) return { kind: 'denied' };
  const { subjectId } = filter.query;
  let original: Original | null | undefined;
  let labels = typeLabels;
  if (filter.source === 'managed') {
    const data = { realmId, subject, locale, ...filter.query };
    const result = publicly
      ? await readPublicDiscussionClassifications({ data, signal })
      : await readManagedClassifications({ data, signal });
    if (result.kind !== 'ready') return result;
    if (result.page.realmId === realmId) original = result.page.subjects.find((row) => row.id === subjectId);
    labels = { ...typeLabels, ...result.page.typeLabels };
  } else {
    const data = { realmId, subject, locale, ...filter.query, ...(threadCursor && { threadCursor }) };
    const result = publicly
      ? await readPublicDiscussionSubjects({ data, signal })
      : await readDiscussionSubjects({ data, signal });
    if (result.kind !== 'ready') return result;
    const { page } = result;
    if (page.realmId === realmId && !page.discussions.length && page.nextThreadCursor)
      return { kind: 'continue', cursor: page.nextThreadCursor };
    if (page.realmId === realmId && page.selection?.type === filter.query.subjectType && page.discussions.length)
      original = page.selection;
    labels = result.typeLabels;
  }
  if (!original) return { kind: 'absent' };
  if (original.id !== subjectId || !original.name.trim() || !isSubjectType(original.type))
    return { kind: 'unavailable' };
  return { kind: 'ready', original, typeLabel: labels[original.type] ?? original.type };
}

export function FilteredDiscussionSubject(props: Props) {
  const { realmId, filter, inputId, choices, value, onChange, checking, onChecking } = props;
  const id = useId();
  const editor = useThreadCreationVisit();
  const [position, setPosition] = useState<{ owner: string; cursor: string; visited: string[] }>();
  const visit = useClassificationVisit(realmId, {
    publicRealm: props.publicRealm,
    operation: filter.source === 'managed' ? 'realm.discussion_classifications' : 'realm.discussion_subjects',
    target: JSON.stringify(['opening', filter]),
    position,
    isCurrent: editor.isEditable,
    read: (reader, cursor) => readOriginal(props, reader, false, cursor),
    readPublic: (reader, cursor) => readOriginal(props, reader, true, cursor),
  });
  const { loaded, result, publicRead, reader } = visit;
  const pending = useRef<symbol | null>(null);
  const advancing = useRef<HTMLButtonElement | null>(null);
  // A new selection, draft, author or editor must never accept a previous click's late response.
  useLayoutEffect(
    () => () => {
      if (pending.current) onChecking(false);
      pending.current = null;
    },
    [choices, value, publicRead, reader, onChecking, visit.enabled, loaded.isPaused],
  );

  const current =
    loaded.isSuccess && visit.enabled && visit.resultCurrent() && result?.kind === 'ready' ? result : null;
  const canContinue = visit.enabled && loaded.isSuccess && result?.kind === 'continue' && visit.resultCurrent();
  const visited = position?.owner === visit.positionOwner ? position.visited : [];
  const repeated = canContinue && visited.includes(result.cursor);
  const follow = canContinue && !checking && !repeated && visited.length < 8;
  useVisibleRead(result, follow ? 150 : null, () => {
    if (result?.kind !== 'continue' || !visit.resultCurrent()) return;
    setPosition({ owner: visit.positionOwner, cursor: result.cursor, visited: [...visited, result.cursor] });
  });
  useLayoutEffect(() => {
    const source = advancing.current;
    if (!source || !visit.settled || follow) return;
    advancing.current = null;
    if (!visit.enabled || source.isConnected || source.ownerDocument.activeElement !== source.ownerDocument.body)
      return;
    source.ownerDocument.getElementById(current ? id : inputId)?.focus({ preventScroll: true });
  }, [visit.enabled, visit.settled, follow, current, id, inputId]);
  if (follow) return null;
  if (!checking && canContinue && !repeated)
    return (
      <Button
        type="button"
        variant="link"
        className="ui-control mb-3 h-auto max-w-full px-0 text-start whitespace-normal"
        onClick={(event) => {
          if (result?.kind !== 'continue' || !visit.resultCurrent()) return;
          const target = event.currentTarget;
          advancing.current = target.ownerDocument.activeElement === target ? target : null;
          setPosition({ owner: visit.positionOwner, cursor: result.cursor, visited: [result.cursor] });
        }}
      >
        {m.rfc_link_continue()}
      </Button>
    );
  if (!current && !checking)
    return visit.settled ? (
      <div className="mb-3 flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
        <span role="status" className="text-muted-foreground">
          {m.rfc_link_unavailable()}
        </span>
        {visit.enabled && (result?.kind === 'stale' || repeated) && position?.owner === visit.positionOwner && (
          <Button
            type="button"
            variant="link"
            className="ui-control px-0"
            onClick={() => {
              if (visit.current()) setPosition(undefined);
            }}
          >
            {m.realm_shelf_restart()}
          </Button>
        )}
        {visit.enabled && (loaded.isError || result?.kind === 'unavailable') && (
          <Button
            type="button"
            variant="link"
            className="ui-control px-0"
            onClick={() => {
              if (visit.current()) void loaded.refetch();
            }}
          >
            {m.thread_write_retry()}
          </Button>
        )}
        <Button
          variant="link"
          type="button"
          className="ui-control px-0"
          aria-controls={inputId}
          onClick={(event) => {
            if (!editor.isEditable()) return;
            const input = event.currentTarget.ownerDocument.getElementById(inputId);
            input?.focus({ preventScroll: true });
            input?.scrollIntoView?.({ block: 'center' });
          }}
        >
          {m.search_label()}
        </Button>
      </div>
    ) : null;

  const selected = value.some((item) => item.id === filter.query.subjectId);
  const full = !selected && value.length >= discussionSubjectLimit;
  const item = current && {
    id: current.original.id,
    title: current.original.name,
    types: [current.original.type],
    typeLabel: current.typeLabel,
    cover: null,
  };
  const peers = item && entityPickerPeers([...value, item]).get(item.id);

  async function change(checked: boolean) {
    if (!item || pending.current || checked === selected || full || !editor.isEditable() || !visit.resultCurrent())
      return;
    if (!checked) {
      onChange(value.filter((row) => row.id !== item.id));
      return;
    }
    const request = Symbol();
    pending.current = request;
    onChecking(true);
    try {
      const fresh = await loaded.refetch({ throwOnError: true }).catch(() => null);
      if (
        pending.current !== request ||
        !editor.isEditable() ||
        !visit.current() ||
        !fresh?.isSuccess ||
        fresh.fetchStatus !== 'idle'
      )
        return;
      const next = fresh.data;
      if (
        next.kind === 'ready' &&
        next.original.id === item.id &&
        next.original.type === item.types[0] &&
        next.original.name === item.title
      )
        onChange([...value, item]);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        onChecking(false);
      }
    }
  }

  return (
    <Field orientation="horizontal" className="mb-3 min-h-11 min-w-0 gap-2 text-sm">
      <Checkbox
        id={id}
        checked={selected}
        aria-busy={checking}
        disabled={full || checking}
        onCheckedChange={(checked) => void change(checked)}
      />
      <FieldLabel
        htmlFor={id}
        className="min-h-11 min-w-0 flex-1 flex-wrap gap-x-1.5 gap-y-0 whitespace-normal wrap-anywhere"
      >
        {m.rfc_link_subject()}
        {item ? (
          <>
            <bdi>{item.title}</bdi>
            <span className="text-muted-foreground">
              · <bdi>{item.typeLabel}</bdi>
            </span>
            {peers ? <bdi>{shortenIdentifier(item.id, peers)}</bdi> : null}
          </>
        ) : null}
        {checking ? <span role="status">{m.access_loading()}</span> : null}
        {full ? (
          <span role="status">{m.thread_discussion_subject_limit({ limit: discussionSubjectLimit })}</span>
        ) : null}
      </FieldLabel>
    </Field>
  );
}

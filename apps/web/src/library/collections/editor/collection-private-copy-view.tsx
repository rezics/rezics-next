import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { memberLabel, memberTarget } from '../collection-resource';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { collectionItemCount } from '../../../shell/collection-item-count';
import { useCollectionOwnerCurrent } from '../collection-owner-current';
import {
  COLLECTION_PRIVATE_COPY_LIMIT,
  captureCollectionCopyCommand,
  captureCollectionCopySelection,
  collectionCopyId,
  collectionCopyPreviewMatches,
  type CollectionCopyCommand,
  type CollectionCopyFailure,
  type CollectionCopyPreview,
  type CollectionCopyResult,
  type CollectionCopySelection,
} from './collection-private-copy';
import { collectionPrivateCopyLabels } from './collection-private-copy-labels';
import { createCollectionPrivateCopy, previewCollectionPrivateCopy } from './collection-private-copy-server';
import { collectionTextIssue } from './collection-text-input';
import { CollectionTextInputHelp, collectionTextInputAttributes } from './collection-text-input-field';
import type { CollectionMember } from '../../reads';

type Props = {
  address: string;
  windowKey: string;
  sourceId: string;
  revision: number;
  members: readonly CollectionMember[];
  sourceReady: boolean;
  isSourceCurrent: () => boolean;
  onRefresh?: () => void;
};

export function CollectionPrivateCopy(props: Props) {
  const owner = useCollectionOwnerCurrent(props.address);
  if (!owner.subject) return null;
  return <PrivateCopyVisit key={owner.lifetime} {...props} owner={owner} />;
}

type SourceWindow = object;
type Review = {
  window: SourceWindow;
  selection: CollectionCopySelection;
  preview: CollectionCopyPreview;
  credential: string;
  csrfToken: string;
};
type CommandEpisode =
  | { state: 'sending' | 'uncertain'; command: CollectionCopyCommand }
  | { state: 'created'; id: string; title: string; count: number };

function copyDestination({ data }: CollectionCopyCommand) {
  return { title: data.title, count: data.memberIds.length };
}

function PrivateCopyVisit({
  owner,
  windowKey,
  sourceId,
  revision,
  members,
  sourceReady,
  isSourceCurrent,
  onRefresh,
}: Props & { owner: ReturnType<typeof useCollectionOwnerCurrent> }) {
  const locale = getLocale();
  const labels = collectionPrivateCopyLabels(locale);
  const titleId = useId();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const choices = useRef<HTMLFieldSetElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement | null>(null);
  const sourceWindow = useMemo(() => ({ windowKey, members, sourceReady }), [windowKey, members, sourceReady]);
  const latest = useRef({ owner, sourceWindow, isSourceCurrent });
  latest.current = { owner, sourceWindow, isSourceCurrent };
  const active = useRef(false);
  const busy = useRef(false);
  const retainedCommand = useRef<CollectionCopyCommand | 'completed' | null>(null);
  const [selection, setSelection] = useState<{ window: SourceWindow; ids: ReadonlySet<string> }>();
  const [review, setReview] = useState<Review>();
  const [episode, setEpisode] = useState<CommandEpisode>();
  const [previewing, setPreviewing] = useState(false);
  const [issue, setIssue] = useState<CollectionCopyFailure['state']>();
  const [title, setTitle] = useState('');
  const [submitted, setSubmitted] = useState(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const sourceCurrent = (captured: SourceWindow) =>
    active.current &&
    latest.current.sourceWindow === captured &&
    latest.current.sourceWindow.sourceReady &&
    latest.current.isSourceCurrent();
  const canWrite = () => active.current && latest.current.owner.operationCurrent('collection.create', true);
  const sourceVisible = sourceReady && isSourceCurrent();
  const rows = useMemo(
    () =>
      sourceReady
        ? members.flatMap((member, index) => {
            if (!member.resource && !member.subjectId) return [];
            const target = memberTarget(member);
            const title = memberLabel(member, locale);
            return target && title && collectionCopyId.test(member.id)
              ? [{ id: member.id, target, position: index + 1, title }]
              : [];
          })
        : [],
    [members, sourceReady, locale],
  );
  const selected = selection?.window === sourceWindow ? selection.ids : undefined;
  const currentReview =
    sourceVisible && review?.window === sourceWindow && review.csrfToken === owner.csrfToken ? review : undefined;
  useLayoutEffect(() => {
    const trigger = reviewTrigger.current;
    if (!trigger) return;
    reviewTrigger.current = null;
    const document = trigger.ownerDocument;
    if (document.activeElement === trigger || (!trigger.isConnected && document.activeElement === document.body)) {
      if (currentReview) heading.current?.focus();
      else choices.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
    }
  }, [currentReview]);
  useLayoutEffect(() => {
    const target = heading.current;
    if (episode && target && target.ownerDocument.activeElement === target.ownerDocument.body) target.focus();
  }, [episode]);

  async function preview(trigger: HTMLButtonElement) {
    const viewer = owner.subject;
    const csrfToken = owner.credential();
    if (
      !viewer ||
      !csrfToken ||
      busy.current ||
      retainedCommand.current ||
      !selected ||
      !canWrite() ||
      !sourceCurrent(sourceWindow)
    )
      return;
    const exact = captureCollectionCopySelection(sourceId, revision, rows, selected);
    if (!exact) {
      setIssue('changed');
      return;
    }

    busy.current = true;
    setPreviewing(true);
    setIssue(undefined);
    reviewTrigger.current = trigger;
    const readCurrent = () =>
      sourceCurrent(sourceWindow) &&
      latest.current.owner.subject === viewer &&
      latest.current.owner.credential() === csrfToken;
    try {
      const result = await previewCollectionPrivateCopy({
        data: {
          viewer,
          sourceCollectionId: sourceId,
          sourceRevision: revision,
          memberIds: exact.members.map(({ id }) => id),
        },
        headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!readCurrent()) return;
      if (result.state !== 'ready') setIssue(result.state);
      else if (!collectionCopyPreviewMatches(exact, result.preview)) setIssue('changed');
      else {
        setTitle('');
        setSubmitted(false);
        setReview({
          window: sourceWindow,
          selection: exact,
          preview: result.preview,
          credential: result.credential,
          csrfToken,
        });
      }
    } catch {
      if (readCurrent()) setIssue('unavailable');
    } finally {
      busy.current = false;
      if (active.current && owner.isOwnerCurrent()) setPreviewing(false);
    }
  }

  async function dispatch(command: CollectionCopyCommand, retry: boolean) {
    if (
      busy.current ||
      (retry ? retainedCommand.current !== command : retainedCommand.current !== null) ||
      !canWrite() ||
      latest.current.owner.subject !== command.data.viewer ||
      latest.current.owner.credential() !== command.headers['X-CSRF-Token']
    )
      return;
    retainedCommand.current = command;
    busy.current = true;
    setEpisode({ state: 'sending', command });
    let result: CollectionCopyResult;
    try {
      result = await createCollectionPrivateCopy({
        ...command,
        data: { ...command.data, memberIds: [...command.data.memberIds] },
      });
    } catch {
      result = { state: 'unavailable' };
    } finally {
      busy.current = false;
    }
    if (!active.current || !owner.isOwnerCurrent()) return;
    if (result.state === 'created') {
      retainedCommand.current = 'completed';
      setReview(undefined);
      setSelection(undefined);
      setEpisode({ ...result, ...copyDestination(command) });
    } else if (retry || result.state === 'unavailable') {
      setEpisode({ state: 'uncertain', command });
    } else {
      retainedCommand.current = null;
      setEpisode(undefined);
      setIssue(result.state);
      if (result.state === 'changed' || result.state === 'forbidden') setReview(undefined);
    }
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const viewer = owner.subject;
    if (!viewer || !currentReview || !sourceCurrent(currentReview.window) || episode || !canWrite()) return;
    setSubmitted(true);
    if (!title.trim() || collectionTextIssue('title', title)) return;
    const command = captureCollectionCopyCommand(
      currentReview.selection,
      currentReview.preview.previewSha256,
      title,
      viewer,
      currentReview.csrfToken,
      currentReview.credential,
    );
    void dispatch(command, false);
  }

  const allowed = owner.operationCurrent('collection.create', true);
  if (!owner.isCurrent() || (!episode && (!allowed || !sourceVisible || rows.length === 0))) return null;
  const count = selected?.size ?? 0;
  const destination = episode && (episode.state === 'created' ? episode : copyDestination(episode.command));
  const titleField = { field: 'title' as const, id: titleId, value: title, submitted };
  return (
    <NativeDisclosure label={labels.action} className="mb-4" data-collection-private-copy>
      <div className="space-y-4">
        {destination ? (
          <h4 ref={heading} tabIndex={-1} className="grid min-w-0 gap-1">
            <bdi className="font-semibold whitespace-pre-wrap wrap-anywhere">{destination.title}</bdi>
            <span className="text-muted-foreground">
              {labels.destination} · {collectionItemCount(destination.count)}
            </span>
          </h4>
        ) : null}
        {episode?.state === 'created' ? (
          <p role="status">
            <a
              href={`/${encodeURIComponent(locale)}/collections/${encodeURIComponent(episode.id)}`}
              className="text-primary underline"
            >
              {labels.created}
            </a>
          </p>
        ) : episode?.state === 'uncertain' ? (
          <>
            <p role="alert">{m.library_collection_create_unknown()}</p>
            <Button
              className="ui-control"
              type="button"
              disabled={!allowed || owner.csrfToken !== episode.command.headers['X-CSRF-Token']}
              onClick={() => void dispatch(episode.command, true)}
            >
              {m.library_collection_create_retry()}
            </Button>
          </>
        ) : episode?.state === 'sending' ? (
          <p role="status">{m.library_filtered_add_working()}</p>
        ) : !allowed || !sourceVisible ? null : (
          <>
            {issue === 'changed' ? (
              <p role="alert">
                {labels.changed}{' '}
                {onRefresh ? (
                  <Button
                    type="button"
                    variant="link"
                    className="ui-control px-0"
                    onClick={() => {
                      setIssue(undefined);
                      onRefresh();
                    }}
                  >
                    {m.library_collection_reload()}
                  </Button>
                ) : null}
              </p>
            ) : issue ? (
              <p role="alert">{m.error_message()}</p>
            ) : null}
            {currentReview ? (
              <form onSubmit={confirm} aria-labelledby={headingId} className="min-w-0 space-y-4">
                <h4 id={headingId} ref={heading} tabIndex={-1} className="font-medium">
                  {labels.preview}
                </h4>
                <p>{labels.previewHelp}</p>
                <ol className="list-decimal space-y-2 ps-5 sm:space-y-1">
                  {currentReview.preview.members.map(({ id }) => {
                    // Preview matching binds every occurrence to this exact source window.
                    const row = rows.find((row) => row.id === id)!;
                    return (
                      <li key={id} className="wrap-anywhere">
                        <bdi lang={row.title.lang ?? undefined} className="font-medium">
                          {row.title.text || m.subject_value_unlabelled()}
                        </bdi>{' '}
                        <span className="block text-muted-foreground sm:ms-2 sm:inline-block">
                          {labels.sourceItem(row.position)}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <Field>
                  <FieldLabel htmlFor={titleId}>{m.library_collection_title()}</FieldLabel>
                  <Input
                    id={titleId}
                    value={title}
                    onChange={(event) => setTitle(event.currentTarget.value)}
                    {...collectionTextInputAttributes(titleField)}
                  />
                  <CollectionTextInputHelp {...titleField} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button className="ui-control" type="submit" disabled={!title.trim()}>
                    {labels.confirm}
                  </Button>
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    onClick={(event) => {
                      reviewTrigger.current = event.currentTarget;
                      setIssue(undefined);
                      setReview(undefined);
                    }}
                  >
                    {m.editor_cancel()}
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <fieldset ref={choices} className="min-w-0" disabled={previewing}>
                  <legend>{labels.selectionHelp}</legend>
                  <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                    {rows.map((row) => (
                      <label key={row.id} className="flex min-w-0 items-start gap-2 py-1">
                        <input
                          type="checkbox"
                          checked={selected?.has(row.id) ?? false}
                          disabled={count >= COLLECTION_PRIVATE_COPY_LIMIT && !selected?.has(row.id)}
                          onChange={(event) => {
                            if (!canWrite() || !sourceCurrent(sourceWindow)) return;
                            const ids = new Set(selected);
                            if (event.currentTarget.checked && ids.size < COLLECTION_PRIVATE_COPY_LIMIT)
                              ids.add(row.id);
                            else ids.delete(row.id);
                            setSelection({ window: sourceWindow, ids });
                            setIssue(undefined);
                          }}
                        />
                        <span lang={row.title.lang ?? undefined} className="min-w-0 [overflow-wrap:anywhere]">
                          {m.library_member_occurrence({
                            title: row.title.text || m.subject_value_unlabelled(),
                            position: row.position,
                          })}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p role="status">
                  {previewing ? m.library_filtered_add_working() : m.library_collection_selection_count({ count })}
                </p>
                <Button
                  className="ui-control"
                  type="button"
                  disabled={count === 0 || previewing}
                  onClick={(event) => void preview(event.currentTarget)}
                >
                  {labels.preview}
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </NativeDisclosure>
  );
}

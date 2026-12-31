import { firstCursorPage, type CursorPage } from '../../../search/visited-pages';
import { sameResource } from '@rezics/operations/resource';
import { CopyReadingChoices, CopyReadingContext, CopyReadingNote, type ReadingDraft } from './collection-copy-reading';
import { guideWindow, type GuideReview } from './collection-guide-review';
import { useGuideShelf } from '../reader/collection-public-reading/use-reading-shelf';
import { GuideQuestion, guideQuestions, sameGuidePair } from './collection-guide-question';
import { GuideChoices } from './collection-guide-choices';
import { guideLabels } from './collection-guide-labels';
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
import {
  createCollectionPrivateCopy,
  previewCollectionPrivateCopy,
  readGuideReview,
} from './collection-private-copy-server';
import { collectionTextIssue } from './collection-text-input';
import { CollectionTextInputHelp, collectionTextInputAttributes } from './collection-text-input-field';
import type { CollectionMember } from '../../reads';

type Props = {
  address: string;
  windowKey: string;
  sourceId: string;
  planId?: string;
  revision: number;
  members: readonly CollectionMember[];
  sourceReady: boolean;
  isSourceCurrent: () => boolean;
  onRefresh?: () => Promise<boolean>;
  onGuideTitle?: (title: string | null) => void;
  onDraftChange?: (state: 'idle' | 'draft' | 'pending') => void;
};

export function CollectionPrivateCopy(props: Props) {
  const owner = useCollectionOwnerCurrent(props.address);
  if (!owner.subject) return null;
  return <PrivateCopyVisit key={owner.lifetime + props.sourceId} {...props} owner={owner} />;
}

type SourceWindow = object;
type Review = {
  window: SourceWindow;
  selection: CollectionCopySelection;
  preview: CollectionCopyPreview;
  questionShelf?: string | null;
  questions?: ReadonlyMap<string, string>;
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
  planId,
  revision: listRevision,
  members: listMembers,
  sourceReady,
  isSourceCurrent,
  onRefresh: refreshList,
  onGuideTitle,
  onDraftChange,
}: Props & { owner: ReturnType<typeof useCollectionOwnerCurrent> }) {
  const shelf = useGuideShelf(!!planId);
  const locale = getLocale();
  const labels = collectionPrivateCopyLabels(locale);
  const titleId = useId();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const choices = useRef<HTMLFieldSetElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement | null>(null);
  const guideText = guideLabels(locale);
  const [guide, setGuide] = useState<GuideReview>();
  const [guidePages, setGuidePages] = useState(() => firstCursorPage());
  const [guideFailed, setGuideFailed] = useState(false);
  const revision = planId ? (guide?.currentRevision ?? 0) : listRevision;
  const members = useMemo(
    () =>
      guide
        ? [...guide.readings.flatMap((item) => (item.current ? [item.current] : [])), ...guide.others]
        : planId
          ? []
          : listMembers,
    [guide, planId, listMembers],
  );
  const sourceWindow = useMemo(
    () => ({ windowKey, revision, members, sourceReady, listRevision }),
    [windowKey, revision, members, sourceReady, listRevision],
  );
  const latest = useRef({ owner, sourceWindow, isSourceCurrent });
  latest.current = { owner, sourceWindow, isSourceCurrent };
  const active = useRef(false);
  const busy = useRef(false);
  const retainedCommand = useRef<CollectionCopyCommand | 'completed' | null>(null);
  const [drafts, setDrafts] = useState<ReadonlyMap<string, ReadingDraft>>(new Map());
  const [refreshing, setRefreshing] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const refreshFocus = useRef(false);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const [review, setReview] = useState<Review>();
  const latestReview = useRef(review);
  latestReview.current = review;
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

  const dirty = episode?.state !== 'created' && (!!title || [...drafts.values()].some((draft) => draft.note));
  const state = !dirty ? 'idle' : episode ? 'pending' : 'draft';
  useLayoutEffect(() => {
    onDraftChange?.(state);
    return () => onDraftChange?.('idle');
  }, [state, onDraftChange]);

  useLayoutEffect(() => {
    if (!sourceReady && !refreshing && !dirty && drafts.size) setDrafts(new Map());
  }, [sourceReady, refreshing, dirty, drafts.size]);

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
              ? [
                  {
                    id: member.id,
                    target,
                    ...(member.destination ? { destination: member.destination } : {}),
                    position: index + 1,
                    title,
                    sourceNote: member.note ?? null,
                  },
                ]
              : [];
          })
        : [],
    [members, sourceReady, locale],
  );
  const missing = [...drafts.values()].filter(
    (draft) => !rows.some((row) => draft.id === row.id && sameResource(draft.target, row.target)),
  );
  function changeDraft(id: string, value?: ReadingDraft) {
    setDrafts((previous) => {
      const next = new Map(previous);
      if (value) next.set(id, value);
      else next.delete(id);
      return next;
    });
  }
  useLayoutEffect(() => {
    if (refreshing || !sourceVisible || !disclosure.current) return;
    if (refreshFocus.current) {
      refreshFocus.current = false;
      disclosure.current.open = true;
      (reloadButton.current ?? choices.current)?.focus();
    } else if (issue === 'changed' && document.activeElement === document.body) {
      reloadButton.current?.focus();
    }
  }, [issue, refreshing, sourceVisible]);
  // A failed comparison supersedes the attribution from the older plan read.
  useLayoutEffect(() => {
    if (issue === 'changed') onGuideTitle?.(null);
    else if (guide) onGuideTitle?.(guide.sourceTitle);
  }, [guide, issue, onGuideTitle]);
  const observedPlan = useRef(listRevision);
  useLayoutEffect(() => {
    if (!planId || observedPlan.current === listRevision) return;
    observedPlan.current = listRevision;
    if (guide && !episode) {
      setGuide(undefined);
      setReview(undefined);
      setIssue('changed');
    }
  }, [listRevision, planId, guide, episode]);

  const onRefresh = planId ? loadGuide : refreshList;
  async function loadGuide(pages: CursorPage[] = firstCursorPage(), checkId?: string) {
    const cursor = pages.at(-1)?.cursor;
    const viewer = owner.subject;
    const csrfToken = owner.credential();
    if (!planId || !viewer || !csrfToken || !canWrite() || !sourceCurrent(sourceWindow)) return false;
    const result = await readGuideReview({
      data: { viewer, planId, sourceCollectionId: sourceId, ...(cursor ? { cursor } : {}) },
      headers: { 'X-CSRF-Token': csrfToken },
    }).catch(() => null);
    if (!sourceCurrent(sourceWindow) || !owner.isCurrent() || owner.credential() !== csrfToken) return false;
    if (checkId && (retainedCommand.current || latestReview.current !== review || !canWrite())) return false;
    if (result?.state !== 'ready' || (checkId && (!guide || !sameGuidePair(guide, result.page, checkId)))) {
      setGuide(undefined);
      setGuideFailed(true);
      setReview(undefined);
      setIssue('changed');
      return false;
    }
    if (checkId) return true;
    setGuideFailed(false);
    setGuidePages(pages);
    setGuide(guideWindow(result.page, guideFailed || issue === 'changed' ? undefined : guide, drafts));
    return true;
  }
  async function browseGuide(pages: CursorPage[] = firstCursorPage()) {
    if (busy.current || retainedCommand.current || !planId) return;
    busy.current = true;
    setRefreshing(true);
    try {
      if (await loadGuide(pages)) setIssue(undefined);
    } finally {
      busy.current = false;
      if (active.current) setRefreshing(false);
    }
  }
  async function reload() {
    if (!onRefresh || busy.current || !canWrite()) return;
    busy.current = true;
    setRefreshing(true);
    refreshFocus.current = true;
    try {
      const refreshed = await onRefresh();
      if (refreshed && active.current && owner.isOwnerCurrent()) {
        setRechecking(true);
        setIssue(undefined);
      }
    } finally {
      busy.current = false;
      if (active.current) setRefreshing(false);
    }
  }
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
      !drafts.size ||
      missing.length ||
      !canWrite() ||
      !sourceCurrent(sourceWindow)
    )
      return;
    const exact = captureCollectionCopySelection(sourceId, revision, rows, new Set(drafts.keys()));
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
      if (result.state !== 'ready') {
        if (planId && result.state === 'forbidden') {
          setGuide(undefined);
          setGuideFailed(true);
          setIssue('changed');
        } else setIssue(result.state);
      } else {
        // Matches and extra pages arrive separately. Only the checked native preview knows their joint order.
        const ordered = planId
          ? captureCollectionCopySelection(
              sourceId,
              revision,
              result.preview.members.flatMap((member) => exact.members.filter((row) => row.id === member.id)),
              new Set(drafts.keys()),
            )
          : exact;
        if (!ordered || !collectionCopyPreviewMatches(ordered, result.preview)) {
          setIssue('changed');
          return;
        }
        setSubmitted(false);
        setReview({
          window: sourceWindow,
          selection: ordered,
          ...(guide && (!shelf || shelf === viewer)
            ? { questionShelf: shelf, questions: guideQuestions(guide, ordered, shelf) }
            : {}),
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
      const { memberIds, notes, ...data } = command.data;
      result = await createCollectionPrivateCopy({
        headers: command.headers,
        data: { ...data, memberIds: [...memberIds], ...(notes ? { notes: [...notes] } : {}) },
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
      setDrafts(new Map());
      setEpisode({ ...result, ...copyDestination(command) });
    } else if (retry || result.state === 'unavailable') {
      setEpisode({ state: 'uncertain', command });
    } else {
      retainedCommand.current = null;
      setEpisode(undefined);
      if (planId && result.state === 'forbidden') {
        setGuide(undefined);
        setGuideFailed(true);
        setIssue('changed');
      } else setIssue(result.state);
      if (result.state === 'changed' || result.state === 'forbidden') setReview(undefined);
    }
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const viewer = owner.subject;
    if (!viewer || !currentReview || !sourceCurrent(currentReview.window) || episode || !canWrite()) return;
    setSubmitted(true);
    if (
      !title.trim() ||
      collectionTextIssue('title', title) ||
      [...drafts.values()].some((draft) => collectionTextIssue('note', draft.note))
    ) {
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const command = captureCollectionCopyCommand(
      currentReview.selection,
      currentReview.preview.previewSha256,
      title,
      viewer,
      currentReview.csrfToken,
      currentReview.credential,
      crypto.randomUUID(),
      drafts,
    );
    void dispatch(command, false);
  }

  const allowed = owner.operationCurrent('collection.create', true);
  if (!owner.isCurrent() || (!episode && (!allowed || !sourceVisible || (!planId && !rows.length && !drafts.size))))
    return null;
  const destination = episode && (episode.state === 'created' ? episode : copyDestination(episode.command));
  const titleField = { field: 'title' as const, id: titleId, value: title, submitted };
  return (
    <NativeDisclosure
      ref={disclosure}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
        if (event.currentTarget.open && planId && !guide && !issue) void browseGuide();
        if (!event.currentTarget.open && planId && !drafts.size && !title && !episode) setGuide(undefined);
      }}
      label={planId ? guideText.review : labels.action}
      className="mb-4"
      data-collection-private-copy
    >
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
              className="ui-touch-target inline-flex items-center text-primary underline"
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
                {guideFailed ? guideText.unavailable : labels.changed}{' '}
                {onRefresh ? (
                  <Button
                    type="button"
                    variant="link"
                    className="ui-control px-0"
                    ref={reloadButton}
                    disabled={refreshing}
                    onClick={() => void reload()}
                  >
                    {m.library_collection_reload()}
                  </Button>
                ) : null}
              </p>
            ) : issue ? (
              <p role="alert">{m.error_message()}</p>
            ) : null}
            {issue === 'changed' && onRefresh ? (
              <div className="space-y-3">
                {title && <h4 className="font-semibold whitespace-pre-wrap">{title}</h4>}
                {[...drafts.values()].map(
                  (draft) =>
                    draft.note && (
                      <div key={draft.id}>
                        <p className="text-muted-foreground">
                          {labels.note} ·{' '}
                          {planId ? guideText.draft + ' ' + draft.position : labels.sourceItem(draft.position)}
                        </p>
                        <p className="whitespace-pre-wrap">{draft.note}</p>
                      </div>
                    ),
                )}
              </div>
            ) : currentReview ? (
              <form method="post" onSubmit={confirm} aria-labelledby={headingId} className="min-w-0 space-y-4">
                <h4 id={headingId} ref={heading} tabIndex={-1} className="font-medium">
                  {labels.preview}
                </h4>
                <p>{labels.previewHelp}</p>
                <ol className="list-decimal divide-y ps-5">
                  {currentReview.preview.members.map(({ id }, index) => {
                    // Preview matching binds every occurrence to this exact source window.
                    const row = rows.find((row) => row.id === id)!;
                    const draft = drafts.get(id)!;
                    const original = guide?.readings.find((item) => item.current?.id === id);
                    const question =
                      currentReview.questionShelf === shelf ? currentReview.questions?.get(id) : undefined;
                    const editNote = (note: string) => changeDraft(id, { ...draft, note });
                    const occurrence = planId ? guideText.draft + ' ' + (index + 1) : undefined;
                    return (
                      <li key={id} className="py-3 wrap-anywhere">
                        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 md:gap-6">
                          <div className="min-w-0 space-y-1">
                            <bdi lang={row.title.lang ?? undefined} className="font-medium">
                              {row.title.text || m.subject_value_unlabelled()}
                            </bdi>{' '}
                            {!planId && (
                              <span className="block text-muted-foreground sm:ms-2 sm:inline-block">
                                {labels.sourceItem(row.position)}
                              </span>
                            )}
                            {planId && (
                              <span className="block text-muted-foreground">
                                {original ? guideText.original + ' ' + original.position : guideText.other}
                              </span>
                            )}
                            <CopyReadingContext
                              occurrence={occurrence}
                              row={row}
                              draft={planId ? { ...draft, position: row.position } : draft}
                            />
                          </div>
                          <div className="min-w-0">
                            <CopyReadingNote
                              draft={draft}
                              occurrence={occurrence}
                              position={row.position}
                              submitted={submitted}
                              change={editNote}
                            />
                            {expanded && guide && occurrence && question && (
                              <GuideQuestion
                                occurrence={occurrence}
                                account={!!shelf}
                                question={question}
                                note={draft.note}
                                change={editNote}
                                checkPair={() => loadGuide(undefined, id)}
                                currentQuestion={() => guideQuestions(guide, currentReview.selection, shelf).get(id)}
                              />
                            )}
                          </div>
                        </div>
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
                {rechecking && <p role="status">{labels.recheck}</p>}
                {planId ? (
                  guide ? (
                    <GuideChoices
                      page={guide}
                      rows={rows}
                      choices={choices}
                      drafts={drafts}
                      missing={missing}
                      change={(id, value) => {
                        if (canWrite() && sourceCurrent(sourceWindow)) changeDraft(id, value);
                      }}
                      pending={previewing || refreshing}
                      preview={(trigger) => void preview(trigger)}
                      pages={guidePages}
                      browse={(pages) => void browseGuide(pages)}
                    />
                  ) : refreshing ? (
                    <p role="status">{m.library_filtered_add_working()}</p>
                  ) : (
                    <Button type="button" className="ui-control" onClick={() => void browseGuide()}>
                      {m.library_collection_reload()}
                    </Button>
                  )
                ) : (
                  <CopyReadingChoices
                    choices={choices}
                    drafts={drafts}
                    rows={rows}
                    missing={missing}
                    change={changeDraft}
                    canChange={() => canWrite() && sourceCurrent(sourceWindow)}
                    expanded={expanded}
                    previewing={previewing}
                    preview={(trigger) => void preview(trigger)}
                    refreshing={refreshing}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </NativeDisclosure>
  );
}

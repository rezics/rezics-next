import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { DraftChanges } from './chapter-edits-view';
import { chapterEditsCopy } from './chapter-edits-copy';
import type { Side } from './chapter-edits';
import { compareDraftEdits } from './controller';
import type { StudioSelection } from './contract';
import { VersionPages, versionTrigger, type VersionActivation } from './version-pages';
import { ChoiceField } from '@rezics/ui/choice-field';
import { IdentifierDetail } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import { documentParagraphs, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { PostReadingBody } from '../threads/post-reading-body';
import { previewStudioExtension } from './draft-preview';
import { DocumentBody } from '../document-body';
import { fullDateTime } from '../threads/byline-time';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { bookDocumentCopy } from './book-document-copy';
import { sameExact, type BookDocument, type StudioPresentation, type StudioRevision } from './contract';
import type { StudioController, StudioState, WorkingDocument } from './controller';
import { revisionConflictCopy } from './revision-conflict-copy';
import { RevisionHunks } from './revision-hunks';
import { RevisionSummary } from './revision-summary';

const control = 'ui-control text-start';

function textBlocks(document: DocumentSnapshot) {
  const blocks = new Map<string, DocumentNode>();
  const collect = (node: DocumentNode) => {
    const id = node.attrs?.id;
    if (typeof id === 'string' && (node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock')) {
      blocks.set(id, node);
    } else {
      node.content?.forEach(collect);
    }
  };
  collect(document.doc);
  return blocks;
}

function changedPassages(original: DocumentSnapshot, working: DocumentSnapshot, saved: DocumentSnapshot) {
  const originalBlocks = new Map(documentParagraphs(original).map(({ id, text }) => [id, text]));
  const savedText = new Map(documentParagraphs(saved).map(({ id, text }) => [id, text]));
  const savedBlocks = textBlocks(saved);
  const workingBlocks = textBlocks(working);
  return documentParagraphs(working).flatMap(({ id, text }, index) => {
    const block = workingBlocks.get(id);
    if (!block || originalBlocks.get(id) === text || savedText.get(id) === text) return [];
    return [{ id, number: index + 1, text, working: block, saved: savedBlocks.get(id) }];
  });
}

function containsSpoiler(node: DocumentNode): boolean {
  return Boolean(node.marks?.some((mark) => mark.type === 'spoiler') || node.content?.some(containsSpoiler));
}

function ConflictPassage({ body, block, label }: { body: DocumentSnapshot; block: DocumentNode; label: string }) {
  const document = useMemo(
    () => ({ ...body, doc: { type: 'doc', content: [block] } }) satisfies DocumentSnapshot,
    [body, block],
  );
  return (
    <section aria-label={label} className="min-w-0">
      <h4>{label}</h4>
      <DocumentBody document={document} className="mx-0! min-w-0 max-w-full [overflow-wrap:anywhere]" />
    </section>
  );
}

/** This private comparison never replaces the editor until the author chooses the next draft. */
export function StudioRevisionConflict({
  controller,
  selected,
  onCancel,
  onResolve,
  heading,
}: {
  controller: StudioController;
  selected: WorkingDocument;
  onCancel: () => void;
  onResolve: () => void;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const locale = getLocale();
  const options = { locale };
  const copy = revisionConflictCopy[locale];
  const [resolving, resolve] = useState(false);
  const [discard, confirmDiscard] = useState<WorkingDocument>();
  const [expired, expire] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [head, setHead] = useState<StudioSelection | 'unavailable' | null>(null);
  const latest = head === null || head === 'unavailable' ? head : head.revision;
  const [showPreview, setShowPreview] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedBlock, selectBlock] = useState<string>();
  const [clipboard, setClipboard] = useState<{
    blockId: string;
    body: DocumentSnapshot;
    status: 'copied' | 'failed';
  }>();
  const id = useId();
  useLayoutEffect(() => {
    const read = new AbortController();
    request.current = read;
    const { signal } = read;
    async function load() {
      try {
        await nextVisibleRead(signal);
        if (signal.aborted || !controller.current()) return;
        const result = await controller.readConflictHead(signal, attempt > 0);
        if (signal.aborted || !controller.current()) return;
        if (result.ok && controller.acceptMatchingDraft(result.value)) return;
        setHead(result.ok ? result.value : 'unavailable');
      } catch {
        if (!signal.aborted && controller.current()) setHead('unavailable');
      }
    }
    void load();
    return () => read.abort();
  }, [controller, attempt]);
  const plan = useMemo(
    () => (head && head !== 'unavailable' ? compareDraftEdits(selected, head) : null),
    [head, selected],
  );
  async function apply(choices: ReadonlyMap<number, Side> | 'discard') {
    const signal = request.current?.signal;
    if (!signal || signal.aborted || !head || head === 'unavailable' || resolving || !controller.current()) return;
    onResolve();
    resolve(true);
    const changed = await controller.resolveConflict(selected, head, choices, signal);
    if (signal.aborted || !controller.current()) return;
    resolve(false);
    if (changed && controller.snapshot().selected === selected) {
      if (changed !== 'unavailable' && controller.acceptMatchingDraft(changed)) return;
      expire(changed !== 'unavailable');
      confirmDiscard(undefined);
      setShowPreview(false);
      setHead(changed);
    }
  }
  const { snapshotPending, invalid, body, source } = selected;
  const original = source.revision.body;
  const passages = useMemo(
    () =>
      latest && latest !== 'unavailable' && !snapshotPending && !invalid
        ? changedPassages(original, body, latest.body)
        : [],
    [latest, snapshotPending, invalid, body, original],
  );
  const passage = passages.find((item) => item.id === selectedBlock) ?? passages[0];

  async function copyPassage(blockId: string, text: string) {
    const current = request.current;
    const active = () => {
      const live = controller.snapshot().selected;
      return !current?.signal.aborted && controller.current() && live === selected;
    };
    if (!current || !active()) return;
    let status: 'copied' | 'failed' = 'failed';
    try {
      await navigator.clipboard.writeText(text);
      status = 'copied';
    } catch {
      // The passage remains selectable for manual copying.
    }
    if (active()) setClipboard({ blockId, body, status });
  }

  return (
    <section
      aria-labelledby={id}
      className="studio-stack min-w-0 rounded-lg border p-4 scroll-mt-24"
      data-private-writing
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.key !== 'Escape') return;
        event.stopPropagation();
        onCancel();
      }}
    >
      <div className="studio-section-heading flex-wrap gap-3">
        <h3 id={id} ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold">
          {copy.review}
        </h3>
        {latest && latest !== 'unavailable' && <ExactVersionDetails exact={latest.exact} />}
        {!plan && (
          <Button type="button" variant="outline" className={control} onClick={onCancel}>
            {m.editor_cancel({}, options)}
          </Button>
        )}
      </div>
      <p role="status" className="studio-help">
        {copy.retained}
      </p>
      {expired && <p role="alert">{chapterEditsCopy(locale).expired}</p>}
      {latest === null ? <p role="status">{m.studio_workspace_opening({}, options)}</p> : null}
      {latest === 'unavailable' ? (
        <div className="studio-stack">
          <p role="status">{m.studio_workspace_failure_unavailable({}, options)}</p>
          <Button
            type="button"
            variant="outline"
            className={control}
            onClick={() => {
              setHead(null);
              setAttempt(attempt + 1);
            }}
          >
            {m.studio_workspace_retry({}, options)}
          </Button>
        </div>
      ) : null}
      {latest && latest !== 'unavailable' ? (
        <>
          {plan && (
            <>
              {plan.changes.some((change) => !change.keep) && <p className="studio-help">{copy.decision}</p>}
              <DraftChanges
                changes={plan.changes}
                base={source.revision}
                locale={locale}
                disabled={resolving}
                cancel={onCancel}
                apply={(choices) => void apply(choices)}
                action={copy.save}
              />
            </>
          )}
          {!plan && (
            <>
              <p className="font-medium">
                {m.studio_revision_current({}, options)} · <bdi>{latest.title}</bdi>
              </p>
              <NativeDisclosure
                label={m.studio_workspace_preview({}, options)}
                onToggle={(event) => setShowPreview(event.currentTarget.open)}
              >
                {showPreview && (
                  <DocumentBody document={latest.body} className="mx-0! min-w-0 max-w-full [overflow-wrap:anywhere]" />
                )}
              </NativeDisclosure>
            </>
          )}
          {resolving && <p role="status">{m.studio_workspace_reading_version({}, options)}</p>}
          {(!!passage || !plan) && (
            <NativeDisclosure label={chapterEditsCopy(locale).copy} open={!plan}>
              {snapshotPending || invalid ? (
                <p role="status">
                  {invalid
                    ? m.studio_workspace_snapshot_error({}, options)
                    : m.studio_workspace_snapshot_pending({}, options)}
                </p>
              ) : passage ? (
                <>
                  {passages.length > 1 ? (
                    <ChoiceField
                      label={copy.changedBlocks}
                      value={passage.id}
                      onValueChange={selectBlock}
                      items={passages.map(({ id, number }) => ({ value: id, label: number.toLocaleString(locale) }))}
                    />
                  ) : null}
                  <div className="grid min-w-0 gap-4 md:grid-cols-2">
                    {passage.saved ? (
                      <ConflictPassage
                        body={latest.body}
                        block={passage.saved}
                        label={m.studio_revision_current({}, options)}
                      />
                    ) : (
                      <section aria-label={m.studio_revision_current({}, options)} className="min-w-0">
                        <h4>{m.studio_revision_current({}, options)}</h4>
                        <p>{copy.blockAbsent}</p>
                      </section>
                    )}
                    <ConflictPassage body={body} block={passage.working} label={copy.unsent} />
                  </div>
                  <div className="studio-action-row">
                    <Button
                      type="button"
                      variant="outline"
                      className={control}
                      disabled={!passage.text || containsSpoiler(passage.working)}
                      onClick={() => void copyPassage(passage.id, passage.text)}
                    >
                      {copy.copyUnsent}
                    </Button>
                    {clipboard?.blockId === passage.id && clipboard.body === body ? (
                      <p role="status">{clipboard.status === 'copied' ? copy.copied : copy.copyFailed}</p>
                    ) : null}
                  </div>
                </>
              ) : (
                <p role="status">{copy.noTextChanges}</p>
              )}
            </NativeDisclosure>
          )}
          {discard === selected ? (
            <div className="studio-action-row">
              <p>{m.studio_workspace_discard_prompt({}, options)}</p>
              <Button
                type="button"
                variant="destructive"
                className={control}
                disabled={resolving}
                onClick={() => void apply('discard')}
              >
                {m.studio_workspace_discard({}, options)}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={control}
                disabled={resolving}
                onClick={() => confirmDiscard(undefined)}
              >
                {m.studio_workspace_keep_changes({}, options)}
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className={control + ' w-fit'}
              disabled={resolving || selected.snapshotPending || selected.uploading}
              onClick={() => confirmDiscard(selected)}
            >
              {m.studio_workspace_discard_review({}, options)}
            </Button>
          )}
        </>
      ) : null}
    </section>
  );
}

export function ExactVersionDetails({ exact }: { exact: BookDocument }) {
  const options = { locale: getLocale() };
  return (
    <ResourceDetails label={m.studio_revision_exact({}, options)} locale={options.locale} className="studio-technical">
      <ExactVersionFacts exact={exact} />
    </ResourceDetails>
  );
}

export function ExactVersionFacts({ exact }: { exact: BookDocument }) {
  const options = { locale: getLocale() };
  return (
    <dl>
      {'documentId' in exact ? (
        <>
          <IdentifierDetail label={bookDocumentCopy[options.locale].book} value={exact.catalogueId} />
          <IdentifierDetail label={bookDocumentCopy[options.locale].document} value={exact.documentId} />
        </>
      ) : (
        <>
          <IdentifierDetail label={m.studio_revision_post({}, options)} value={exact.postId} />
        </>
      )}
      <IdentifierDetail label={m.studio_revision_id({}, options)} value={exact.revisionId} />
      <div>
        <dt>{m.studio_revision_digest({}, options)}</dt>
        <dd className="select-all break-all">{exact.sha256}</dd>
      </div>
    </dl>
  );
}

export function RevisionBody({
  revision,
  presentation,
  isCurrent,
  tableContextLabel,
}: {
  revision: StudioRevision;
  presentation: StudioPresentation;
  isCurrent: () => boolean;
  tableContextLabel: string;
}) {
  const locale = getLocale();
  const options = { locale };
  const title = revision.title.trim() || m.own_drafts_no_title({}, options);
  const exactKey = `${revision.exact.postId}:${revision.exact.revisionId}:${revision.exact.sha256}`;
  return (
    <section className="studio-revision-body min-w-0" aria-label={m.studio_revision_saved_name({ title }, options)}>
      <h3 className="[overflow-wrap:anywhere]">{title}</h3>
      <p className="studio-help">
        <time dateTime={revision.savedAt} title={revision.savedAt}>
          {m.studio_revision_saved({ savedAt: fullDateTime(revision.savedAt, locale) }, options)}
        </time>
      </p>
      <ExactVersionDetails exact={revision.exact} />
      <PostReadingBody
        linkedVideos
        renderExtension={previewStudioExtension}
        {...presentation.reader?.(revision.exact)}
        document={revision.body}
        tableContextLabel={tableContextLabel}
        readerIdentity={revision}
        isReaderCurrent={isCurrent}
        visitKey={exactKey}
        wideVisitKey={`studio-version:${exactKey}`}
        locale={locale}
      />
    </section>
  );
}

type VersionProps = {
  controller: StudioController;
  state: StudioState;
  presentation: StudioPresentation;
  /** Closing the workspace history retires readers and focus, while keeping its bounded page and copy review. */
  active?: boolean;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  workingHelp?: string;
};

/** Replacement retires local disclosures and focus as well as the controller's version coordinates. */
export function StudioVersions(props: VersionProps) {
  const locale = getLocale();
  const postId = props.state.selected?.source.revision.exact.postId;
  const admitted = props.controller.port.isCurrent();
  const [visit, setVisit] = useState(() => ({ controller: props.controller, locale, postId, generation: 0 }));
  useLayoutEffect(() => {
    props.controller.retainVersionLocale(locale);
    if (!admitted) props.controller.retireVersions();
  }, [props.controller, locale, admitted]);
  useLayoutEffect(() => () => props.controller.retireVersions(), [props.controller]);
  if (visit.controller !== props.controller || visit.locale !== locale || visit.postId !== postId) {
    setVisit({ controller: props.controller, locale, postId, generation: visit.generation + 1 });
    return null;
  }
  if (!admitted || props.state.versionLocale !== locale) return null;
  return <VersionVisit key={visit.generation} {...props} />;
}

function useVersionMovement(controller: StudioController, root: RefObject<HTMLElement | null>, active: boolean) {
  const [focus] = useState(createAuthoringNavigationFocus);
  const sequence = useRef(0);
  const [pending, setPending] = useState<{
    sequence: number;
    target: RefObject<HTMLElement | null>;
  } | null>(null);
  const locale = getLocale();
  useLayoutEffect(
    () => () => {
      sequence.current++;
      focus.cancel();
    },
    [controller, locale, active, focus],
  );
  useLayoutEffect(() => {
    if (pending?.sequence === sequence.current) focus.arrive(pending.target.current);
  }, [focus, pending]);

  return (
    event: VersionActivation,
    action: () => Promise<boolean>,
    target: RefObject<HTMLElement | null>,
    retry?: RefObject<HTMLElement | null>,
  ) => {
    const request = ++sequence.current;
    const { trigger, keyboard } = versionTrigger(event);
    const orient = focus.request(
      trigger,
      keyboard,
      () => active && controller.current() && getLocale() === locale && Boolean(root.current?.isConnected),
    );
    void action().then((succeeded) => {
      if (!orient || request !== sequence.current) return;
      const destination = succeeded ? target : retry;
      if (destination) setPending({ sequence: request, target: destination });
      else focus.cancel();
    });
  };
}

function VersionVisit({ controller, state, presentation, active = true, headingRef, workingHelp }: VersionProps) {
  const root = useRef<HTMLElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const retryPage = useRef<HTMLButtonElement>(null);
  const comparisonHeading = useRef<HTMLHeadingElement>(null);
  const activity = useRef(active);
  activity.current = active;
  const move = useVersionMovement(controller, root, active);
  const locale = getLocale();
  const options = { locale };
  const selected = state.selected;
  const historical = state.historical;
  const readingCurrent = useCallback(
    () => activity.current && controller.current() && getLocale() === locale && Boolean(root.current?.isConnected),
    [controller, locale],
  );
  const historicalCurrent = useCallback(
    () => readingCurrent() && controller.snapshot().historical === historical,
    [readingCurrent, controller, historical],
  );
  const currentRevision = selected?.source.revision;
  const savedCurrent = useCallback(
    () => readingCurrent() && controller.snapshot().selected?.source.revision === currentRevision,
    [readingCurrent, controller, currentRevision],
  );
  if (!selected) return null;
  const blocked = Boolean(state.operation) || controller.hasUnresolvedCommand();
  const copyBlocked = blocked || selected.snapshotPending || selected.uploading;
  const copyReview = state.versionCopyReview;
  const copyReviewed = controller.isVersionCopyReviewCurrent(copyReview);
  const failed = state.versionNavigation.staged && !state.operation;
  const compareTime = historical ? fullDateTime(historical.savedAt, locale) : '';
  return (
    <section
      ref={root}
      className="studio-stack studio-history-recovery min-w-0"
      aria-label={m.studio_revision_region({}, options)}
    >
      <h2
        ref={(heading) => {
          pageHeading.current = heading;
          if (headingRef) headingRef.current = heading;
        }}
        tabIndex={-1}
      >
        {m.studio_revision_heading({}, options)}
      </h2>
      <p className="studio-help">{workingHelp ?? m.studio_revision_intro({}, options)}</p>
      {selected.dirty ? (
        <p role="status" className="studio-help">
          {m.studio_revision_unsaved({}, options)}
        </p>
      ) : null}
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)] lg:items-start">
        <div className="studio-stack min-w-0">
          <h3>{m.studio_revision_region({}, options)}</h3>
          {failed ? (
            <div role="status" className="studio-stack">
              <p>{m.studio_revision_navigation_failed({}, options)}</p>
              <Button
                type="button"
                variant="outline"
                className={control}
                disabled={blocked}
                ref={retryPage}
                onClick={(event) => move(event, () => controller.navigateVersions('retry'), pageHeading, retryPage)}
              >
                {m.studio_revision_retry({}, options)}
              </Button>
            </div>
          ) : null}
          {state.versions ? (
            <>
              <ol className="studio-version-list" aria-label={m.studio_revision_heading({}, options)}>
                {state.versions.items.map((version) => {
                  const isSelected = Boolean(
                    state.inspectedVersion && sameExact(state.inspectedVersion, version.exact),
                  );
                  const isCurrentSaved = sameExact(selected.source.revision.exact, version.exact);
                  return (
                    <li key={`${version.exact.revisionId}:${version.exact.sha256}`} className="min-w-0">
                      {isCurrentSaved ? <p className="studio-help">{m.studio_revision_current({}, options)}</p> : null}
                      {isSelected ? <p className="studio-help">{m.studio_revision_selected({}, options)}</p> : null}
                      <Button
                        type="button"
                        variant={isSelected ? 'secondary' : 'outline'}
                        className={control}
                        disabled={blocked}
                        aria-pressed={isSelected}
                        onClick={(event) =>
                          move(event, () => controller.inspectVersion(version.exact), comparisonHeading)
                        }
                      >
                        <time dateTime={version.savedAt} title={version.savedAt}>
                          {m.studio_revision_compare({ savedAt: fullDateTime(version.savedAt, locale) }, options)}
                        </time>
                      </Button>
                      <ExactVersionDetails exact={version.exact} />
                    </li>
                  );
                })}
              </ol>
              {!state.versions.items.length ? (
                <p>
                  {state.versions.nextCursor !== null
                    ? m.thread_history_page_empty({}, options)
                    : m.thread_history_empty({}, options)}
                </p>
              ) : null}
              <VersionPages
                navigation={state.versionNavigation}
                next={state.versions.nextCursor}
                section={m.studio_revision_region({}, options)}
                busy={blocked}
                onMove={(movement, activation) =>
                  move(activation, () => controller.navigateVersions(movement), pageHeading, retryPage)
                }
              />
            </>
          ) : !failed ? (
            <Button
              type="button"
              variant="outline"
              className={control}
              disabled={blocked}
              onClick={(event) => move(event, () => controller.navigateVersions('first'), pageHeading, retryPage)}
            >
              {m.studio_revision_load({}, options)}
            </Button>
          ) : null}
        </div>
        {active ? (
          <div className={`grid min-w-0 gap-5 ${state.inspectedVersion ? 'studio-comparison xl:grid-cols-2' : ''}`}>
            {state.inspectedVersion ? (
              <div className="studio-stack min-w-0">
                <h3 ref={comparisonHeading} tabIndex={-1}>
                  {m.studio_revision_selected({}, options)}
                </h3>
                {historical ? (
                  <>
                    <RevisionSummary selected={historical} current={selected.source.revision} />
                    <RevisionBody
                      key={`${historical.exact.revisionId}:${historical.exact.sha256}`}
                      revision={historical}
                      tableContextLabel={m.studio_revision_selected({}, options)}
                      presentation={presentation}
                      isCurrent={historicalCurrent}
                    />
                    {selected.source.permissions.edit ? (
                      copyReview ? (
                        <div
                          role="group"
                          aria-label={m.studio_revision_copy_review({}, options)}
                          className="studio-stack rounded-lg bg-muted/40 p-4"
                        >
                          {!copyReviewed ? <p role="status">{m.studio_revision_review_changed({}, options)}</p> : null}
                          <p>
                            {selected.dirty
                              ? m.studio_revision_replace_dirty(
                                  { title: historical.title, savedAt: compareTime },
                                  options,
                                )
                              : m.studio_revision_replace_clean(
                                  { title: historical.title, savedAt: compareTime },
                                  options,
                                )}
                          </p>
                          <div className="studio-action-row">
                            {copyReviewed ? (
                              <Button
                                type="button"
                                className={control}
                                disabled={copyBlocked}
                                onClick={() => controller.restoreVersion(copyReview)}
                              >
                                {m.studio_revision_copy({}, options)}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                className={control}
                                disabled={copyBlocked}
                                onClick={() => controller.reviewVersionCopy()}
                              >
                                {m.studio_revision_use({}, options)}
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              className={control}
                              onClick={controller.cancelVersionCopy}
                            >
                              {m.action_cancel({}, options)}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className={control}
                          disabled={copyBlocked}
                          onClick={() => controller.reviewVersionCopy()}
                        >
                          {m.studio_revision_use({}, options)}
                        </Button>
                      )
                    ) : null}
                  </>
                ) : (
                  <p role="status">
                    {state.operation === 'revision'
                      ? m.studio_workspace_reading_version({}, options)
                      : m.studio_workspace_failure_unavailable({}, options)}
                  </p>
                )}
              </div>
            ) : null}
            <div className="studio-stack min-w-0">
              <h3>{m.studio_revision_current({}, options)}</h3>
              <RevisionBody
                key={`${selected.source.revision.exact.revisionId}:${selected.source.revision.exact.sha256}`}
                revision={selected.source.revision}
                tableContextLabel={m.studio_revision_current({}, options)}
                presentation={presentation}
                isCurrent={savedCurrent}
              />
            </div>
          </div>
        ) : null}
      </div>
      {active &&
      historical &&
      selected.source.permissions.edit &&
      selected.source.visibility === 'draft' &&
      selected.source.native &&
      controller.port.reapplyDraftBlock ? (
        <RevisionHunks
          key={JSON.stringify([selected.source.revision.exact, historical.exact])}
          source={historical}
          target={selected.source.revision}
          blocked={copyBlocked || selected.dirty || selected.conflicted || selected.invalid}
          onApply={(blockId) => {
            if (!readingCurrent()) return;
            void controller.reapplyVersionBlock({
              base: selected.source.revision.exact,
              source: historical.exact,
              blockId,
            });
          }}
        />
      ) : null}
    </section>
  );
}

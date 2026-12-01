import { documentParagraphs, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { PostReadingBody } from '../threads/post-reading-body';
import { DocumentBody } from '../document-body';
import { fullDateTime } from '../threads/byline-time';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { sameExact, type ExactDocument, type StudioPresentation, type StudioRevision } from './contract';
import type { StudioController, StudioState, WorkingDocument } from './controller';
import { revisionConflictCopy } from './revision-conflict-copy';
import { RevisionHunks } from './revision-hunks';
import { RevisionSummary } from './revision-summary';

const control = 'h-auto min-h-7 max-w-full whitespace-normal text-start [overflow-wrap:anywhere]';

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

/** The comparison is a private, read-only visit. The writing canvas still owns the editor and working document. */
export function StudioRevisionConflict({
  controller,
  selected,
  onCancel,
}: {
  controller: StudioController;
  selected: WorkingDocument;
  onCancel: () => void;
}) {
  const locale = getLocale();
  const options = { locale };
  const copy = revisionConflictCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [latest, setLatest] = useState<StudioRevision | 'unavailable' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selectedBlock, selectBlock] = useState<string>();
  const [clipboard, setClipboard] = useState<{
    blockId: string;
    body: DocumentSnapshot;
    status: 'copied' | 'failed';
  }>();
  const id = useId();
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  useLayoutEffect(() => {
    const read = new AbortController();
    request.current = read;
    void controller.readConflictRevision(read.signal).then((result) => {
      if (!read.signal.aborted && controller.current()) setLatest(result.ok ? result.value : 'unavailable');
    });
    return () => read.abort();
  }, [controller, attempt]);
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
      className="studio-stack min-w-0 rounded-lg border border-border bg-card p-4"
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.key !== 'Escape') return;
        event.stopPropagation();
        onCancel();
      }}
    >
      <div className="studio-section-heading flex-wrap gap-3">
        <h3 id={id} ref={heading} tabIndex={-1}>
          {copy.review}
        </h3>
        <Button type="button" variant="outline" className={control} onClick={onCancel}>
          {m.editor_cancel({}, options)}
        </Button>
      </div>
      {latest === null ? <p role="status">{m.studio_workspace_opening({}, options)}</p> : null}
      {latest === 'unavailable' ? (
        <div className="studio-stack">
          <p role="status">{m.studio_workspace_failure_unavailable({}, options)}</p>
          <Button
            type="button"
            variant="outline"
            className={control}
            onClick={() => {
              setLatest(null);
              setAttempt(attempt + 1);
            }}
          >
            {m.studio_workspace_retry({}, options)}
          </Button>
        </div>
      ) : null}
      {latest && latest !== 'unavailable' ? (
        <>
          <ExactVersionDetails exact={latest.exact} />
          {snapshotPending || invalid ? (
            <p role="status">
              {invalid
                ? m.studio_workspace_snapshot_error({}, options)
                : m.studio_workspace_snapshot_pending({}, options)}
            </p>
          ) : passage ? (
            <>
              {passages.length > 1 ? (
                <label>
                  {copy.changedBlocks}{' '}
                  <select value={passage.id} onChange={(event) => selectBlock(event.currentTarget.value)}>
                    {passages.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.number.toLocaleString(locale)}
                      </option>
                    ))}
                  </select>
                </label>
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
        </>
      ) : null}
    </section>
  );
}

export function ExactVersionDetails({ exact }: { exact: ExactDocument }) {
  const options = { locale: getLocale() };
  return (
    <details className="studio-technical min-w-0">
      <summary className={control}>{m.studio_revision_exact({}, options)}</summary>
      <dl>
        <dt>{m.studio_revision_post({}, options)}</dt>
        <dd>{exact.postId}</dd>
        <dt>{m.studio_revision_id({}, options)}</dt>
        <dd>{exact.revisionId}</dd>
        <dt>{m.studio_revision_digest({}, options)}</dt>
        <dd>{exact.sha256}</dd>
      </dl>
    </details>
  );
}

export function RevisionBody({
  revision,
  presentation,
  isCurrent,
}: {
  revision: StudioRevision;
  presentation: StudioPresentation;
  isCurrent: () => boolean;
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
        {...presentation.reader?.(revision.exact)}
        document={revision.body}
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
  /** The workspace owns its Write/History mode and supplies its localized return action. */
  returnToEditing?: { label: string; onClick: () => void };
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

type FocusTicket = { cancel: () => void; live: () => boolean };

/** Only the explicit keyboard command may orient; a focus move, hidden tab or replacement cancels it. */
function useVersionMovement(controller: StudioController, root: RefObject<HTMLElement | null>, active: boolean) {
  const ticket = useRef<FocusTicket | null>(null);
  const [pending, setPending] = useState<{ ticket: FocusTicket; target: RefObject<HTMLHeadingElement | null> } | null>(
    null,
  );
  const locale = getLocale();
  useLayoutEffect(
    () => () => {
      ticket.current?.cancel();
      ticket.current = null;
    },
    [controller, locale, active],
  );
  useLayoutEffect(() => {
    if (!pending) return;
    if (
      pending.ticket === ticket.current &&
      pending.ticket.live() &&
      pending.target.current?.isConnected &&
      !root.current?.closest('[hidden], [inert], [aria-hidden="true"]')
    ) {
      pending.target.current.focus();
    }
    pending.ticket.cancel();
    if (ticket.current === pending.ticket) ticket.current = null;
  }, [pending, root]);
  return (
    event: MouseEvent<HTMLButtonElement>,
    action: () => Promise<boolean>,
    target: RefObject<HTMLHeadingElement | null>,
  ) => {
    ticket.current?.cancel();
    ticket.current = null;
    const origin = event.currentTarget;
    const document = origin.ownerDocument;
    let next: FocusTicket | null = null;
    if (event.detail === 0 && document.activeElement === origin) {
      let moved = false;
      const onFocus = (event: FocusEvent) => {
        if (event.target !== origin) moved = true;
      };
      document.addEventListener('focusin', onFocus, true);
      next = {
        cancel: () => {
          moved = true;
          document.removeEventListener('focusin', onFocus, true);
        },
        live: () => !moved && controller.current() && getLocale() === locale && Boolean(root.current?.isConnected),
      };
      ticket.current = next;
    }
    const requested = next;
    void action().then((succeeded) => {
      if (succeeded && requested && ticket.current === requested && requested.live()) {
        setPending({ ticket: requested, target });
      } else {
        requested?.cancel();
        if (ticket.current === requested) ticket.current = null;
      }
    });
  };
}

function VersionVisit({
  controller,
  state,
  presentation,
  active = true,
  headingRef,
  workingHelp,
  returnToEditing,
}: VersionProps) {
  const root = useRef<HTMLElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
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
    <section ref={root} className="studio-stack min-w-0" aria-label={m.studio_revision_region({}, options)}>
      <div className="studio-section-heading flex-wrap gap-3">
        <h2
          ref={(heading) => {
            pageHeading.current = heading;
            if (headingRef) headingRef.current = heading;
          }}
          tabIndex={-1}
        >
          {m.studio_revision_heading({}, options)}
        </h2>
        {returnToEditing ? (
          <Button type="button" variant="outline" className={control} onClick={returnToEditing.onClick}>
            {returnToEditing.label}
          </Button>
        ) : null}
      </div>
      <p className="studio-help">{workingHelp ?? m.studio_revision_intro({}, options)}</p>
      {selected.dirty ? (
        <p role="status" className="studio-help rounded-lg border border-border p-3">
          {m.studio_revision_unsaved({}, options)}
        </p>
      ) : null}
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)] lg:items-start">
        <div className="studio-stack min-w-0 rounded-lg border border-border bg-card p-4">
          <h3>{m.studio_revision_region({}, options)}</h3>
          {failed ? (
            <div role="status" className="studio-stack">
              <p>{m.studio_revision_navigation_failed({}, options)}</p>
              <Button
                type="button"
                variant="outline"
                className={control}
                disabled={blocked}
                onClick={(event) => move(event, () => controller.navigateVersions('retry'), pageHeading)}
              >
                {m.studio_revision_retry({}, options)}
              </Button>
            </div>
          ) : null}
          {state.versions ? (
            <>
              <ol className="studio-version-list">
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
              <nav className="studio-action-row" aria-label={m.studio_revision_region({}, options)}>
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  disabled={blocked}
                  onClick={(event) => move(event, () => controller.loadVersions(), pageHeading)}
                >
                  {m.studio_revision_first({}, options)}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  disabled={blocked || !state.versionNavigation.predecessors.length}
                  onClick={(event) => move(event, () => controller.navigateVersions('previous'), pageHeading)}
                >
                  {m.studio_revision_previous({}, options)}
                </Button>
                {state.versions.nextCursor !== null ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={control}
                    disabled={blocked}
                    onClick={(event) => move(event, () => controller.loadVersions(true), pageHeading)}
                  >
                    {m.studio_revision_next({}, options)}
                  </Button>
                ) : null}
              </nav>
            </>
          ) : !failed ? (
            <Button
              type="button"
              variant="outline"
              className={control}
              disabled={blocked}
              onClick={(event) => move(event, () => controller.loadVersions(), pageHeading)}
            >
              {m.studio_revision_load({}, options)}
            </Button>
          ) : null}
        </div>
        {active ? (
          <div className={`grid min-w-0 gap-5 ${state.inspectedVersion ? 'studio-comparison xl:grid-cols-2' : ''}`}>
            {state.inspectedVersion ? (
              <div className="studio-stack min-w-0 rounded-lg border border-border bg-card p-4">
                <h3 ref={comparisonHeading} tabIndex={-1}>
                  {m.studio_revision_selected({}, options)}
                </h3>
                {historical ? (
                  <>
                    <RevisionSummary selected={historical} current={selected.source.revision} />
                    <RevisionBody
                      key={`${historical.exact.revisionId}:${historical.exact.sha256}`}
                      revision={historical}
                      presentation={presentation}
                      isCurrent={historicalCurrent}
                    />
                    {selected.source.permissions.edit ? (
                      copyReview ? (
                        <div
                          role="group"
                          aria-label={m.studio_revision_copy_review({}, options)}
                          className="studio-stack rounded-lg border border-border p-4"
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
            <div className="studio-stack min-w-0 rounded-lg border border-border bg-card p-4">
              <h3>{m.studio_revision_current({}, options)}</h3>
              <RevisionBody
                key={`${selected.source.revision.exact.revisionId}:${selected.source.revision.exact.sha256}`}
                revision={selected.source.revision}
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

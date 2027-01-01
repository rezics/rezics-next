import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { ClockPlus } from 'lucide-react';
import { CommentTimeLink } from './comment-time-link';
import { ActionBar } from '@rezics/ui/toolbar';
import { realmAuthorHref } from '../search/realm-author';
import { UnavailableProductLink, useLocalProductPath } from '../shell/path-link';
import { ResourceIdentifier } from '../resource-identifier';
import { replyParentExcerpt } from './reply-parent-excerpt';
import { DraftDetails } from './own-drafts/details';
import { replacePreviewUploads } from '@rezics/document';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { sessionCsrfToken, sessionQueryKey, type BrowserSession } from '../reader/lifetime/index';
import { QueryClientContext } from '@tanstack/react-query';
import {
  documentText,
  fromPlainText,
  hasDocumentContent,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { editorLabels } from '../editor/labels';
import { DocumentBody } from '../document-body';
import type { EditorEditPositionRestorer, ReplyEditorMode, UploadState, UploadAttachment } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Spinner } from '@rezics/ui/shadcn/spinner';
import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { lookupPostMention } from './mentions';
import { m } from '../paraglide/messages.js';
import { useTransientActivity } from '../presence';
import { getLocale } from '../paraglide/runtime.js';
import type { CurrentPost, EditFailure, RevisedPost, WriteFailure } from './actions';
import { checkDraftMediaStates, type DraftMediaState } from './media-state';
import { imageSources, UploadRefusal } from './upload';
import { replyImageLimit } from './upload-vocabulary';
import { ReplyImageUploadRecovery, ReplyUploadRecoveryRefusal, type ReplyUploadTarget } from './media-upload-recovery';
import { ComposerAttachmentEpisode } from './thread-upload-episode/attachments';
import { ComposerAttachmentRow, ReviewAttachment } from './thread-upload-episode/attachment-row';
import { ExistingReviewNotice } from './write-prompts';
import { replyQuoteBlocks, type ReplyQuoteReceiver } from './reply-quote-blocks';
import { usePublishingChoice } from './publishing-choice';
import type { InteractiveAttachment } from '@rezics/operations/interactive-post';
import { useInteractiveAuthor } from '../interactive/author/author';
import type { AuthorEdit } from '../interactive/author/model';
import { ReplyIntent, type ReplyCommand } from './reply-context-intent';
import { threadTitleCodeUnitLimit } from './authoring-limits';
import type { OpeningClassification, PublicationScope, SubjectPublicationScope } from './publication-scope';
import { gameReviewType, PlayReview } from './play-review';
import { ReviewSources } from './review-sources';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from './authoring-departure';
import { EditConflictRecovery } from './edit-conflict-recovery';
import { SlowModeEligibility } from './slow-mode';
import type { SlowModeVisitOwner } from './slow-mode/contract';
import type { ReviewWriting } from './contract/review-writing';
import { writingScope, type WritingScope, type WritingSource } from './local-writing-draft';
import { LocalWritingDraftControls, WritingToolsDialog, useLocalWritingDraft } from './local-writing-draft-controls';
import { PortableWritingControls, PortableWritingToolbar, usePortableWriting } from './portable-writing-controls';
import {
  WritingInspectionControls,
  WritingInspectionToolbar,
  useWritingInspection,
} from './writing-inspection-controls';
export { ExistingReviewNotice, SignInPrompt } from './write-prompts';

const PreferredRichTextEditor = lazy(() =>
  import('./subject-boards/post-editor').then(({ PostEditor }) => ({
    default: PostEditor,
  })),
);

function RichTextEditor({
  fallback = null,
  ...props
}: ComponentProps<typeof PreferredRichTextEditor> & { fallback?: ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <PreferredRichTextEditor {...props} />
    </Suspense>
  );
}

type WriteResult<T> = { ok: true; value: T } | WriteFailure;

type WritingAction = 'create' | 'create-draft' | 'reply' | 'save' | 'publish';
type WritingRequest<Result, Value> = {
  send: () => Promise<Result>;
  recheckClassification?: (() => Promise<boolean>) | undefined;
  finish: (value: Value) => void;
  workingRevision: number;
  credential: string | null;
  locale: string;
  action: WritingAction;
  target: string;
  destination?: string | undefined;
  revisionId?: string;
  publisher?: string;
  acknowledged?: boolean;
  settleWriting?: (outcome: 'success' | 'refused' | 'unknown') => void;
};

// Deliberate form actions only; the rich editor owns its formatting and image controls.
const authoringActionClassName = 'ui-control shrink leading-snug';

function writingActionLabel(action: WritingAction): string {
  switch (action) {
    case 'create-draft':
      return m.thread_new_private_save();
    case 'create':
      return m.thread_recovery_create();
    case 'reply':
      return m.thread_recovery_reply();
    case 'save':
      return m.thread_recovery_save();
    case 'publish':
      return m.thread_recovery_publish();
  }
}

/** Both authoring consumers read the original intent; this surface cannot prepare a replacement command. */
function WritingRequestRecovery({
  command,
  request,
  outcomeRef,
  changed,
  submitting,
  acknowledged,
  onRetry,
  retryAllowed = true,
  onComplete,
  onKeepEditing,
}: {
  command: ReplyCommand<unknown, InteractiveAttachment | null>;
  request: Pick<
    WritingRequest<unknown, unknown>,
    'action' | 'target' | 'destination' | 'revisionId' | 'publisher' | 'recheckClassification'
  >;
  outcomeRef?: RefObject<HTMLElement | null>;
  changed: boolean;
  submitting: boolean;
  acknowledged: boolean;
  onRetry: () => void;
  retryAllowed?: boolean;
  onComplete: () => void;
  onKeepEditing: () => void;
}) {
  const heading = useId();
  const reader = useId();
  const localAuthorSearch = useLocalProductPath('/search/realm-author');
  const retryButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    // Return a retrying author's focus deliberately, without interrupting someone writing in the editor.
    if (acknowledged && document.activeElement === retryButton.current) keepButton.current?.focus();
  }, [acknowledged]);
  return (
    <section
      ref={outcomeRef}
      tabIndex={-1}
      aria-labelledby={heading}
      className="mt-5 min-w-0 space-y-3 rounded-xl bg-muted/30 p-4 [overflow-wrap:anywhere]"
    >
      <h3 id={heading} className="font-semibold">
        {m.thread_recovery_heading()}
      </h3>
      <p className="font-medium">{writingActionLabel(request.action)}</p>
      {command.publishingAs && (
        <p className="text-sm">
          {m.publishing_as()}{' '}
          <bdi className="font-medium">
            {request.publisher || (
              <ResourceIdentifier value={command.publishingAs.accountId} label={m.lifecycle_account_id()} />
            )}
          </bdi>
        </p>
      )}
      <p role="status" aria-live="polite">
        {acknowledged ? m.thread_recovery_acknowledged() : m.thread_recovery_unknown()}
      </p>
      {!acknowledged && request.action === 'create' && request.recheckClassification && request.target ? (
        command.publishingAs || localAuthorSearch ? (
          <p className="text-sm">
            {m.rfc_verify()}{' '}
            <a
              className="font-medium underline underline-offset-4"
              href={
                command.publishingAs
                  ? `/${getLocale()}/realms/${encodeURIComponent(request.target)}`
                  : realmAuthorHref(getLocale(), { realm: request.target, scope: 'self' })
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              {command.publishingAs ? m.my_realms_open() : m.my_realms_contributions()}
            </a>
          </p>
        ) : (
          <UnavailableProductLink>{m.my_realms_contributions()}</UnavailableProductLink>
        )
      ) : null}
      {changed || acknowledged ? <p>{m.thread_write_uncertain_changed()}</p> : null}
      <p className="text-sm text-muted-foreground">
        {request.destination ? (
          <bdi>{request.destination}</bdi>
        ) : (
          <ResourceIdentifier label={m.thread_inspection_context()} value={request.target} />
        )}
      </p>
      <details className="min-w-0">
        <NativeDisclosureSummary
          className={`${authoringActionClassName} cursor-pointer content-center rounded-md`}
          aria-controls={reader}
        >
          {m.thread_recovery_submitted()}
        </NativeDisclosureSummary>
        <section id={reader} aria-label={m.thread_recovery_submitted()} className="min-w-0 space-y-3 pt-3">
          {request.action === 'create' || request.action === 'create-draft' ? (
            <div>
              <h4 className="text-sm text-muted-foreground">{m.thread_title_label()}</h4>
              <p className="font-semibold whitespace-pre-wrap">{command.title}</p>
            </div>
          ) : null}
          {request.destination && request.target && (
            <p className="text-sm text-muted-foreground">
              {m.thread_inspection_context()}{' '}
              <ResourceIdentifier label={m.thread_inspection_context()} value={request.target} />
            </p>
          )}
          {request.revisionId && (
            <p className="text-sm text-muted-foreground">
              {m.exact_revision_id()} <ResourceIdentifier label={m.exact_revision_id()} value={request.revisionId} />
            </p>
          )}
          <div className="max-h-[60dvh] min-w-0 overflow-auto rounded-lg bg-background p-3">
            <DocumentBody
              document={command.body}
              locale={getLocale()}
              className="mx-0! w-full [overflow-wrap:anywhere]"
              labels={{
                imageUnavailable: m.thread_inspection_image_unavailable(),
              }}
            />
          </div>
          <p className="text-sm text-muted-foreground">{m.thread_recovery_document_notice()}</p>
        </section>
      </details>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button
          ref={retryButton}
          type="button"
          className={authoringActionClassName}
          disabled={submitting || acknowledged || !retryAllowed}
          onClick={onRetry}
        >
          {submitting ? <Spinner aria-hidden="true" role="presentation" /> : null}
          {request.action === 'create-draft' ? m.own_drafts_retry_save() : m.thread_recovery_retry_original()}
        </Button>
        <Button
          ref={keepButton}
          type="button"
          variant="outline"
          className={authoringActionClassName}
          onClick={onKeepEditing}
        >
          {m.thread_recovery_working()}
        </Button>
        {acknowledged ? (
          <Button type="button" variant="outline" className={authoringActionClassName} onClick={onComplete}>
            {m.thread_recovery_complete()}
          </Button>
        ) : null}
      </div>
      {acknowledged ? <p className="text-sm text-muted-foreground">{m.thread_recovery_return_notice()}</p> : null}
    </section>
  );
}

/** Cache notifications fence away/back changes even when React batches their renders. */
function useComposerLifetime() {
  const client = useContext(QueryClientContext);
  const latestClient = useRef(client);
  latestClient.current = client;
  type Retirement = 'locale' | 'private' | 'rotation';
  const [, renderRetired] = useState<Retirement>();
  const [lifetime] = useState(() => {
    const identity = () => {
      const session = client?.getQueryData<BrowserSession>(sessionQueryKey);
      return JSON.stringify([session?.state ?? 'unknown', session?.subject ?? null, session?.csrfToken ?? null]);
    };
    const owner = identity();
    const session = client?.getQueryData<BrowserSession>(sessionQueryKey);
    const viewer = session?.state === 'signed-in' && session.csrfToken ? session.subject : null;
    const locale = getLocale();
    const state: {
      controller: AbortController;
      retired: boolean;
      reason?: Retirement;
      retire: (reason?: Retirement) => void;
      current: (signal?: AbortSignal) => boolean;
    } = {
      controller: new AbortController(),
      retired: false,
      retire(reason = 'private') {
        state.reason = reason;
        state.retired = true;
        // Locale retirement can be detected during render. Revoke immediately and notify inspection subscribers after render.
        if (reason === 'locale') queueMicrotask(() => state.controller.abort());
        else state.controller.abort();
      },
      current(signal = state.controller.signal) {
        if (latestClient.current !== client) state.retire();
        else if (identity() !== owner || state.reason === 'rotation') {
          const live = client?.getQueryData<BrowserSession>(sessionQueryKey);
          if (
            !viewer ||
            live?.state !== 'signed-in' ||
            live.subject !== viewer ||
            !live.csrfToken ||
            locale !== getLocale() ||
            state.reason === 'locale'
          )
            state.retire();
          else if (!state.retired) state.retire('rotation');
        } else if (!state.retired && locale !== getLocale()) state.retire('locale');
        return !state.retired && !signal.aborted && signal === state.controller.signal;
      },
    };
    return state;
  });
  useLayoutEffect(() => {
    // Strict Effects may reconnect the mounted editor; old operation signals remain aborted.
    if (!lifetime.retired && lifetime.controller.signal.aborted) lifetime.controller = new AbortController();
    const observe = () => {
      if (!lifetime.current()) renderRetired(lifetime.reason);
    };
    const unsubscribe = client?.getQueryCache().subscribe(({ query }) => {
      // Other readers may register their queries during render while an outgoing editor retires.
      if (query.queryKey.length === 1 && query.queryKey[0] === sessionQueryKey[0]) observe();
    });
    const signingOut = (event: SubmitEvent) => {
      const form = event.target;
      if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.method.toLowerCase() !== 'post') return;
      const action = new URL(form.action, window.location.href);
      if (action.origin === window.location.origin && action.pathname === '/auth/sign-out') {
        lifetime.retire();
        renderRetired('private');
      }
    };
    document.addEventListener('submit', signingOut);
    observe();
    return () => {
      unsubscribe?.();
      document.removeEventListener('submit', signingOut);
      lifetime.controller.abort();
    };
  }, [client, lifetime]);
  useLayoutEffect(() => {
    if (!lifetime.current()) renderRetired(lifetime.reason);
  });
  return lifetime;
}

type ComposerLifetime = ReturnType<typeof useComposerLifetime>;

type PendingComposerFocus = {
  request: number;
  caller: string;
  parentId: string | null | undefined;
  owner: AbortSignal;
  cleanup: () => void;
};

function useComposerUpload(
  target: ReplyUploadTarget | undefined,
  owned: RefObject<Set<string>>,
  lifetime: ComposerLifetime,
) {
  const client = useContext(QueryClientContext);
  const current = useRef(() => ({ target, session: null }) as import('./media-upload-recovery').ReplyUploadContext);
  current.current = () => {
    const session = client?.getQueryData<BrowserSession>(sessionQueryKey);
    return {
      target,
      session:
        lifetime.current() && session?.state === 'signed-in' && session.subject && session.csrfToken
          ? { subject: session.subject, csrfToken: session.csrfToken }
          : null,
    };
  };
  const [recovery] = useState(() => new ReplyImageUploadRecovery(() => current.current()));
  const [attachments] = useState(
    () =>
      new ComposerAttachmentEpisode(
        recovery,
        () => current.current(),
        () => lifetime.current(),
      ),
  );
  useSyncExternalStore(attachments.subscribe, attachments.snapshot, attachments.snapshot);
  const copies = useRef(new Map<string, { controller: AbortController; target: string; file?: File }>());
  const removeCopy = (source: string) => {
    copies.current.get(source)?.controller.abort();
    copies.current.delete(source);
  };
  useLayoutEffect(() => {
    recovery.invalidate();
    for (const entry of copies.current.values()) if (entry.target !== JSON.stringify(target)) entry.controller.abort();
  });
  useLayoutEffect(() => {
    const owner = lifetime.controller.signal;
    const retire = () => {
      for (const source of copies.current.keys()) removeCopy(source);
      attachments.clear();
    };
    owner.addEventListener('abort', retire, { once: true });
    return () => {
      owner.removeEventListener('abort', retire);
      retire();
    };
  }, [recovery, attachments, lifetime]);
  const upload = async (file: File, signal: AbortSignal, occurrence?: UploadAttachment) => {
    const owner = lifetime.controller.signal;
    if (!lifetime.current(owner)) throw new DOMException('Editor retired', 'AbortError');
    const boundedSignal = AbortSignal.any([signal, owner]);
    const uploaded = occurrence
      ? await attachments.upload(occurrence, boundedSignal)
      : await recovery.upload(file, boundedSignal);
    if (!lifetime.current(owner)) throw new DOMException('Editor retired', 'AbortError');
    owned.current.add(uploaded.src);
    return uploaded;
  };
  const copy = async (source: string, id: string) => {
    const owner = lifetime.controller.signal;
    if (!lifetime.current(owner) || !current.current().session) throw new UploadRefusal('unavailable');
    let entry = copies.current.get(source);
    if (!entry) {
      if (copies.current.size >= replyImageLimit) throw new UploadRefusal('unavailable');
      entry = { controller: new AbortController(), target: JSON.stringify(target) };
      copies.current.set(source, entry);
    }
    const signal = AbortSignal.any([owner, entry.controller.signal]);
    if (!entry.file) entry.file = await readExistingSiteImage(id, signal);
    signal.throwIfAborted();
    if (!lifetime.current(owner) || entry.target !== JSON.stringify(current.current().target))
      throw new ReplyUploadRecoveryRefusal('target-changed');
    const uploaded = await upload(entry.file, signal);
    copies.current.delete(source);
    return uploaded;
  };
  const pending = attachments.pending();
  return {
    upload,
    retire: () => attachments.clear(),
    review: pending.length ? <ReviewAttachment pending={pending} /> : null,
    renderUpload: (
      attachment: UploadAttachment,
      actions: import('@rezics/editor').UploadAttachmentActions,
      location: ReactNode,
    ) => (
      <ComposerAttachmentRow
        attachment={attachment}
        pending={pending}
        location={location}
        observation={attachments.observation(attachment)}
        actions={actions}
        current={() => lifetime.current()}
      />
    ),
    copy,
    removeCopy,
    copySources: () => copies.current.keys(),
  };
}

function processingImage(item: DraftMediaState) {
  return item.state === 'reserved' || item.state === 'uploaded';
}

/** A claim refusal can authorize status reads. Only the author may resume a copy or submit the draft. */
function useDraftMediaCheck(
  body: RefObject<DocumentSnapshot>,
  target: ReplyUploadTarget | undefined,
  failure: EditFailure | null,
  owned: RefObject<Set<string>>,
  copies: Iterable<string>,
  update: (media: DraftMediaState[]) => void,
  lifetime: ComposerLifetime,
  admitted: () => boolean,
) {
  const client = useContext(QueryClientContext);
  const session = client?.getQueryData<BrowserSession>(sessionQueryKey);
  const active = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const [checks, setChecks] = useState(0);
  const media = failure?.reason === 'media-unavailable' ? failure.media : undefined;
  const copyIds = new Set(media ? mediaIdsFromSources([...copies]) : []);
  const ids = media ? mediaIdsFromSources(imageSources(body.current)) : [];
  const allowed =
    !!media &&
    !!target &&
    admitted() &&
    session?.state === 'signed-in' &&
    !!session.csrfToken &&
    ids.length > 0 &&
    ids.length <= replyImageLimit;
  const scope = allowed ? JSON.stringify([target, ids]) : null;
  const latest = useRef({ scope, media, admitted });
  latest.current = { scope, media, admitted };
  const processing = media?.filter((item) => processingImage(item) && ids.includes(item.id) && !copyIds.has(item.id));
  const following = allowed && !!processing?.length && (checking || checks < 8);
  useLayoutEffect(() => {
    if (media?.some((entry) => !ids.includes(entry.id))) update(media.filter((entry) => ids.includes(entry.id)));
  }, [media, scope]);
  useLayoutEffect(() => {
    setChecking(false);
    if (!scope) setChecks(0);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [scope]);

  async function read(selected: string[], automatic: boolean) {
    if (!scope || active.current || !media || !selected.length || !lifetime.current() || !admitted()) return;
    const unchanged = () => scope === JSON.stringify([target, mediaIdsFromSources(imageSources(body.current))]);
    if (!unchanged()) return;
    const controller = new AbortController();
    const owner = lifetime.controller.signal;
    active.current = controller;
    setChecks(automatic ? checks + 1 : 0);
    setChecking(true);
    let result: DraftMediaState[];
    try {
      result = await checkDraftMediaStates({ data: selected, signal: AbortSignal.any([controller.signal, owner]) });
    } catch {
      result = [];
    }
    if (controller.signal.aborted || !lifetime.current(owner)) return;
    active.current = null;
    setChecking(false);
    if (
      !unchanged() ||
      !latest.current.admitted() ||
      scope !== latest.current.scope ||
      latest.current.media !== media ||
      client?.getQueryData<BrowserSession>(sessionQueryKey) !== session
    )
      return;
    const observed = new Map(result.map((entry) => [entry.id, entry]));
    const merged = media.map((entry): DraftMediaState =>
      selected.includes(entry.id) ? (observed.get(entry.id) ?? { id: entry.id, state: 'unavailable' }) : entry,
    );
    update(mediaAfterRefusal(merged, body.current, owned.current));
  }

  useVisibleRead(media, following && !checking ? Math.min(1_500 * 2 ** checks, 8_000) : null, () => {
    if (processing)
      void read(
        processing.map((entry) => entry.id),
        true,
      );
  });
  return {
    check: (id: string) => {
      if (ids.includes(id) && !copyIds.has(id)) void read([id], false);
    },
    checking,
    following,
    copyIds,
    allowed,
  };
}

function currentMediaFailure<Failure extends EditFailure>(failure: Failure | null, media: DraftMediaState[]) {
  if (failure?.reason !== 'media-unavailable') return failure;
  return media.every((entry) => entry.state === 'available') ? null : { ...failure, media };
}

export function draftFetch(body: DocumentSnapshot): typeof fetch {
  return Object.assign(
    (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      if (typeof init?.body !== 'string') return globalThis.fetch(input, init);
      try {
        const payload = JSON.parse(init.body);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return globalThis.fetch(input, init);
        return globalThis.fetch(input, { ...init, body: JSON.stringify({ ...payload, body }) });
      } catch {
        return globalThis.fetch(input, init);
      }
    },
    { preconnect: globalThis.fetch.preconnect },
  ) as typeof fetch;
}

export function refusalText(failure: WriteFailure): string {
  switch (failure.reason) {
    case 'thread-locked':
      return m.gaplock_refused();
    case 'closed':
      return m.thread_write_closed();
    case 'forbidden':
      return m.thread_write_forbidden();
    case 'conflict':
      return m.thread_edit_conflict();
    case 'invalid':
      return m.thread_write_invalid();
    case 'media-unavailable':
      return m.thread_media_unavailable();
    case 'rate-limited':
      return failure.retryAfter === undefined
        ? m.thread_write_wait()
        : m.thread_write_rate_limited({ seconds: failure.retryAfter });
    default:
      return m.thread_write_unavailable();
  }
}

function imageAlt(snapshot: DocumentSnapshot, id: string): string {
  let alt = '';
  const visit = (node: DocumentNode) => {
    if (
      node.type === 'image' &&
      (node.attrs?.src === id || (typeof node.attrs?.src === 'string' && siteMediaId(node.attrs.src) === id)) &&
      typeof node.attrs.alt === 'string'
    )
      alt = node.attrs.alt;
    for (const child of node.content ?? []) visit(child);
  };
  visit(snapshot.doc);
  return alt;
}

function withoutImage(snapshot: DocumentSnapshot, id: string): DocumentSnapshot {
  const visit = (node: DocumentNode): DocumentNode | null => {
    if (
      node.type === 'image' &&
      (node.attrs?.src === id || (typeof node.attrs?.src === 'string' && siteMediaId(node.attrs.src) === id))
    )
      return null;
    return {
      ...replacePreviewUploads(node, (media) => (media === id ? null : media)),
      ...(node.content
        ? { content: node.content.map(visit).filter((child): child is DocumentNode => child !== null) }
        : {}),
    };
  };
  return { ...snapshot, doc: visit(snapshot.doc)! };
}

function siteMediaId(src: string): string | undefined {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(src)) return src;
  const localPath = /^\/media\/([0-9a-f-]{36})(?:\/[^/]+)?\/?$/i.exec(src);
  if (localPath) return localPath[1];
  try {
    const url = new URL(src);
    if (typeof window === 'undefined') return undefined;
    if (url.origin !== window.location.origin) return undefined;
    return /^\/media\/([0-9a-f-]{36})(?:\/[^/]+)?\/?$/i.exec(url.pathname)?.[1];
  } catch {
    return undefined;
  }
}

function mediaIdsFromSources(sources: string[]): string[] {
  return [...new Set(sources.map((source) => siteMediaId(source) ?? source))];
}

async function readExistingSiteImage(id: string, signal: AbortSignal): Promise<File> {
  signal.throwIfAborted();
  const response = await fetch(`/media/${encodeURIComponent(id)}/original`, { signal, credentials: 'same-origin' });
  signal.throwIfAborted();
  if (!response.ok) throw new UploadRefusal('unavailable');
  const blob = await response.blob();
  signal.throwIfAborted();
  const type = blob.type.split(';')[0] || 'image/png';
  return new File([blob], 'pasted-image', { type });
}

function replaceImageSource(snapshot: DocumentSnapshot, from: string, to: string): DocumentSnapshot {
  const visit = (node: DocumentNode): DocumentNode => ({
    ...replacePreviewUploads(node, (media) => (media === from ? to : media)),
    ...(node.type === 'image' && node.attrs?.src === from ? { attrs: { ...node.attrs, src: to } } : {}),
    ...(node.content ? { content: node.content.map(visit) } : {}),
  });
  return { ...snapshot, doc: visit(snapshot.doc) };
}

export function mediaAfterRefusal(media: DraftMediaState[], snapshot: DocumentSnapshot, owned: Set<string>) {
  const sources = imageSources(snapshot);
  const byId = new Map(media.map((item) => [item.id, item]));
  return mediaIdsFromSources(sources).map((id): DraftMediaState => {
    const item = byId.get(id) ?? { id, state: 'unavailable' };
    if (item.state !== 'available' || owned.has(item.id)) return item;
    owned.delete(item.id);
    for (const source of sources) if (source === item.id || siteMediaId(source) === item.id) owned.delete(source);
    return { ...item, state: 'used' as const };
  });
}

export function draftHasMediaIssues(failure: EditFailure | null, snapshot: DocumentSnapshot): boolean {
  if (failure?.reason !== 'media-unavailable') return false;
  const states = new Map(failure.media?.map((item) => [item.id, item.state]));
  return mediaIdsFromSources(imageSources(snapshot)).some((id) => states.get(id) !== 'available');
}

export function mediaIssueList(
  media: DraftMediaState[] | undefined,
  snapshot: DocumentSnapshot,
  check: (id: string) => void,
  uploadAgain: (id: string) => void,
  remove: (id: string) => void,
  status?: ReturnType<typeof useDraftMediaCheck>,
) {
  if (!media?.length) return null;
  const issues = media.filter(
    (item) =>
      item.state === 'reserved' ||
      item.state === 'uploaded' ||
      item.state === 'rejected' ||
      item.state === 'erased' ||
      item.state === 'missing' ||
      item.state === 'used' ||
      item.state === 'unavailable',
  );
  if (issues.length === 0) return null;
  return (
    <ul role="list" className="min-w-0 divide-y divide-border wrap-anywhere" aria-label={m.thread_media_status()}>
      {issues.map((item) => {
        const processing = processingImage(item);
        const alt = imageAlt(snapshot, item.id);
        const used = item.state === 'used';
        const unknown = item.state === 'unavailable';
        const copyFailed = unknown && status?.copyIds.has(item.id);
        const message = processing
          ? m.thread_media_processing()
          : copyFailed
            ? m.editor_upload_unavailable()
            : used
              ? m.thread_media_used()
              : unknown
                ? m.thread_media_state_unavailable()
                : item.state === 'rejected'
                  ? m.thread_media_rejected()
                  : item.state === 'erased'
                    ? m.thread_media_erased()
                    : m.thread_media_missing();
        return (
          <li
            key={item.id}
            className="flex min-w-0 max-w-full flex-wrap items-center gap-2 py-3 [overflow-wrap:anywhere]"
          >
            <span className="min-w-0 max-w-full font-medium [overflow-wrap:anywhere]">{alt || m.editor_image()}</span>
            <span className="min-w-0 max-w-full">{message}</span>
            {((processing && !status?.following) || (unknown && !copyFailed)) && status?.allowed !== false ? (
              <Button
                type="button"
                variant="outline"
                className={authoringActionClassName}
                disabled={status?.checking}
                onClick={() => check(item.id)}
              >
                {m.thread_media_check_again()}
              </Button>
            ) : used || copyFailed ? (
              <Button
                type="button"
                variant="outline"
                className={authoringActionClassName}
                onClick={() => uploadAgain(item.id)}
              >
                {copyFailed ? m.editor_retry_upload() : m.thread_media_upload_again()}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className={authoringActionClassName}
              onClick={() => remove(item.id)}
            >
              {m.thread_media_remove()}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

type PostComposerProps<T, Context> = {
  initialKey: string;
  initialBody?: DocumentSnapshot;
  titleRequired?: boolean;
  bodyLabel?: string;
  submitLabel?: string;
  allowEmptyBody?: boolean;
  renderBodyPreview?: (body: DocumentSnapshot) => ReactNode;
  renderTitleSuggestions?: ((title: string, focusTitle: () => void) => ReactNode) | undefined;
  localDraft?: boolean;
  canSubmit?: boolean;
  suspendedReply?: boolean;
  accountPreferencesActive?: boolean;
  /** Current advice gates new drafts without retiring an immutable uncertain command. */
  canStart?: boolean;
  containerId?: string;
  boardId?: string;
  openingScope?: PublicationScope & { subjectId?: string };
  openingImages?: boolean;
  interactive?:
    | {
        subjectIds?: readonly string[];
        restoreSubjects?: (ids: string[]) => void;
        onActiveChange?: (active: boolean) => void;
      }
    | undefined;
  publishingSupported?: boolean;
  publishingRestricted?: boolean;
  opening?: {
    review?: boolean;
    reviewType?: string | undefined;
    reviewSubject?: string | undefined;
    reviewReturn?: string | undefined;
    reviewWriting?: RefObject<ReviewWriting | null> | undefined;
    reviewReminder?: ReactNode;
    reviewScope?: SubjectPublicationScope | undefined;
    options: ReactNode;
    subjectSuggestion?: ReactNode;
    classificationChanged?: boolean;
    recheckClassification?: () => Promise<boolean>;
    privateDraft?: { submissionContext: Context; omitsClassification: boolean } | undefined;
    publicationReady?: boolean;
    delivery: string;
    context: string;
    recovery: WritingScope | null;
    hasPollDraft: boolean;
    retainedDraft?: boolean;
    admitted: boolean;
  };
  slowModeScopeKey?: string;
  slowModeCredentialMode?: string;
  slowModeSource?: SlowModeVisitOwner;
  slowModeSelection?: SlowModeVisitOwner;
  destination?: string | undefined;
  replyTargetId?: string | null;
  quoteReplyRef?: RefObject<ReplyQuoteReceiver | null>;
  replyContext?: ReactNode;
  recheckClassification?: (() => Promise<boolean>) | undefined;
  replyDelivery?: { target: ReactNode; action: ReactNode } | undefined;
  docked?: boolean;
  onCollapse?: (hasDraft: boolean) => void;
  slowModeAdvice?: import('./thread-page').ThreadPageObservation['slowMode'] | undefined;
  focusRequest?: number;
  onPendingChange?: (pending: boolean) => void;
  submissionContext?: Context;
  onIntentLockChange?: (locked: boolean) => void;
  onSubmit: (input: ReplyCommand<Context>) => Promise<WriteResult<T>>;
  onSuccess: (value: T) => void;
};

export function PostComposer<T, Context = undefined>(props: PostComposerProps<T, Context>) {
  return (
    <AuthoringDepartureBoundary>
      <PostComposerContent<T, Context>
        key={JSON.stringify([props.containerId, props.boardId, props.openingScope, props.initialKey])}
        {...props}
      />
    </AuthoringDepartureBoundary>
  );
}

function PostComposerContent<T, Context = undefined>({
  initialKey,
  destination,
  initialBody,
  titleRequired = false,
  bodyLabel: customBodyLabel,
  submitLabel,
  allowEmptyBody = false,
  renderBodyPreview,
  renderTitleSuggestions,
  localDraft = true,
  canSubmit = true,
  suspendedReply = false,
  accountPreferencesActive = true,
  canStart = true,
  containerId,
  boardId,
  openingScope,
  openingImages = true,
  interactive: interactiveScope,
  publishingSupported = false,
  publishingRestricted = false,
  opening,
  slowModeScopeKey,
  slowModeCredentialMode,
  slowModeSource,
  slowModeSelection,
  replyTargetId,
  quoteReplyRef,
  replyContext,
  recheckClassification,
  replyDelivery,
  docked = false,
  onCollapse,
  slowModeAdvice,
  focusRequest = 0,
  onPendingChange,
  submissionContext,
  onIntentLockChange,
  onSubmit,
  onSuccess,
}: PostComposerProps<T, Context>) {
  const timeLink = useContext(CommentTimeLink);
  const insertLink = useRef<((reviewed: DocumentSnapshot, label: string, href: string) => boolean) | null>(null);
  const formId = useId();
  const deliveryId = useId();
  const draftNoteId = useId();
  const flushOnUnmount = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => flushOnUnmount.current?.(), []);
  const lifetime = useComposerLifetime();
  const locale = getLocale();
  const labels = useMemo(() => editorLabels(), [locale]);
  const [initialForeignSources] = useState(() =>
    initialBody
      ? imageSources(initialBody)
          .filter((source) => siteMediaId(source))
          .slice(0, replyImageLimit)
      : [],
  );
  const [title, setTitle] = useState('');
  const [body, setBody] = useState(() => initialBody ?? fromPlainText('', 'blocks'));
  const initialBodyRef = useRef(body);
  // Loading the Realm policy and proposing a URL selection are not edits.
  const workingContext = JSON.stringify(submissionContext, (key, value) =>
    opening && key === 'classification' ? undefined : value,
  );
  const initialSubmissionContext = useRef(workingContext);
  const initialReplyTarget = useRef(replyTargetId ?? null);
  const bodyRef = useRef(body);
  const latestWorking = useRef({
    title,
    submissionContext,
    replyTargetId,
    privateContext: opening?.privateDraft?.submissionContext,
  });
  latestWorking.current = {
    title,
    submissionContext,
    replyTargetId,
    privateContext: opening?.privateDraft?.submissionContext,
  };
  const [snapshotPhase, setSnapshotPhase] = useState<'ready' | 'pending' | 'failed'>('ready');
  const snapshotPhaseRef = useRef(snapshotPhase);
  const publishingSnapshot = useRef(false);
  const rawEditorWork = useRef<DocumentNode | null>(null);
  const writingRevision = useRef(0);
  const [bodyCanSend, setBodyCanSend] = useState(() => hasDocumentContent(body));
  const editorHost = useRef<HTMLDivElement>(null);
  const [editorGeneration, setEditorGeneration] = useState(0);
  const titleHost = useRef<HTMLInputElement>(null);
  const flushSnapshot = useRef<(() => boolean) | null>(null);
  const [writingDialog, setWritingDialog] = useState<'clear' | 'export' | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [replyMode, setReplyMode] = useState<ReplyEditorMode>('quick');
  const focusCaller = JSON.stringify([initialKey, containerId ?? null, boardId ?? null, submissionContext]);
  const focusLatest = useRef({ focusRequest, focusCaller, replyTargetId, editorReady });
  focusLatest.current = { focusRequest, focusCaller, replyTargetId, editorReady };
  const focusDelivery = useRef<{
    request: number;
    caller: string;
    parentId: string | null | undefined;
    pending: PendingComposerFocus | null;
  }>({ request: 0, caller: focusCaller, parentId: replyTargetId, pending: null });
  const [idempotencyKey, setIdempotencyKey] = useState(initialKey);
  const lastAccountDraft = useRef(false);
  const replyIntent = useRef(new ReplyIntent<Context>(initialKey));
  const request = useRef<WritingRequest<WriteResult<T>, T> | null>(null);
  const [acknowledged, setAcknowledged] = useState<{ complete: () => void } | null>(null);
  const [failure, setFailure] = useState<WriteFailure | null>(null);
  const existingReview = opening?.review ? failure?.existingReviewId : undefined;
  const [uploadNotice, setUploadNotice] = useState<string | null>(() =>
    initialBody && imageSources(initialBody).length > replyImageLimit ? m.thread_image_limit() : null,
  );
  const [pendingUploads, setPendingUploads] = useState(initialForeignSources.length);
  const pendingRef = useRef(initialForeignSources.length);
  const editorPendingRef = useRef(0);
  const foreignPendingRef = useRef(initialForeignSources.length);
  const ownedMediaIds = useRef(new Set<string>());
  const reuploading = useRef(new Map(initialForeignSources.map((source) => [source, Symbol(source)])));
  const initialUploadsStarted = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const outcomeFocus = usePageResultFocus(initialKey);
  const outcome = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!submitting) outcomeFocus.settle(outcome.current);
  }, [submitting, failure, acknowledged]);
  const sessionClient = useContext(QueryClientContext);
  const session = sessionClient?.getQueryData<BrowserSession>(sessionQueryKey);
  const [interactiveActive, setInteractiveActive] = useState(false);
  const publishing = usePublishingChoice({
    session,
    placeId: openingScope?.placeId ?? boardId,
    threadId: containerId,
    parentId: replyTargetId,
    current: lifetime.current,
    supported: publishingSupported,
    restricted: interactiveActive || publishingRestricted || pendingUploads > 0 || imageSources(body).length > 0,
    locked: submitting || replyIntent.current.unresolved || !!acknowledged,
    invalidate: () => {
      invalidateWriting();
      setFailure((previous) => (previous?.reason === 'rate-limited' || previous?.media ? previous : null));
    },
  });
  function replaceOpeningKey(key: string) {
    replyIntent.current.reset(key);
    setIdempotencyKey(key);
  }
  const interactive = useInteractiveAuthor({
    target:
      interactiveScope && !publishing.author.publishingAs
        ? openingScope
          ? { kind: 'opening', placeId: openingScope.placeId, idempotencyKey }
          : containerId
            ? { kind: 'reply', threadId: containerId, parentId: replyTargetId ?? null }
            : undefined
        : undefined,
    title: titleRequired ? title : undefined,
    draftable: !!opening,
    body,
    mediaIds: mediaIdsFromSources(imageSources(body)),
    subjectId: openingScope?.subjectId,
    subjectIds: interactiveScope?.subjectIds,
    locked:
      submitting ||
      replyIntent.current.unresolved ||
      !!acknowledged ||
      suspendedReply ||
      (!!containerId && !accountPreferencesActive),
    pending: pendingUploads > 0 || snapshotPhase !== 'ready' || !editorReady,
    current: lifetime.current,
    signal: lifetime.controller.signal,
    invalidate: invalidateWriting,
    onActiveChange: setInteractiveActive,
    replaceOpeningKey,
    restore: (submission) => {
      if (pendingRef.current || submittingRef.current || snapshotPhaseRef.current !== 'ready') return false;
      if (submission.target.kind === 'opening') {
        replaceOpeningKey(submission.target.idempotencyKey);
        interactiveScope?.restoreSubjects?.(submission.subjectIds ?? []);
        setTitle(submission.title ?? '');
      }
      for (const id of submission.mediaIds ?? []) ownedMediaIds.current.add(id);
      updateBody(submission.body);
      setUploadNotice(null);
      setFailure(null);
      return true;
    },
  });
  const interactiveChange = interactiveScope?.onActiveChange;
  useLayoutEffect(() => {
    interactiveChange?.(interactive.active);
  }, [interactiveChange, interactive.active]);
  const attachment = interactive.presentation
    ? { presentation: interactive.presentation, ...(interactive.licence ? { licence: interactive.licence } : {}) }
    : {};
  const commandContext = JSON.stringify([containerId, boardId, session?.subject, session?.csrfToken]);
  const privateDraft = publishing.author.publishingAs ? undefined : opening?.privateDraft;
  const workingSubmission =
    request.current?.action === 'create-draft' ? privateDraft?.submissionContext : submissionContext;
  const uncertainChanged = !replyIntent.current.canPrepare(
    {
      title,
      body,
      mediaIds: mediaIdsFromSources(imageSources(body)),
      ...attachment,
      ...publishing.author,
      ...(workingSubmission === undefined ? {} : { submissionContext: workingSubmission }),
    },
    replyTargetId ?? null,
    commandContext,
  );
  const writingAdmitted = opening?.admitted ?? canSubmit;
  const replying = useTransientActivity(
    containerId &&
      replyTargetId !== undefined &&
      !opening &&
      accountPreferencesActive &&
      !suspendedReply &&
      canSubmit &&
      canStart &&
      !submitting &&
      !replyIntent.current.unresolved &&
      !acknowledged &&
      !publishing.blocked &&
      !publishing.author.publishingAs &&
      lifetime.current()
      ? { kind: 'thread.replying', threadId: containerId, ...(replyTargetId ? { parentId: replyTargetId } : {}) }
      : null,
  );
  const writingReady =
    editorReady &&
    !publishing.blocked &&
    canStart &&
    canSubmit &&
    snapshotPhase === 'ready' &&
    (bodyCanSend || allowEmptyBody) &&
    (!titleRequired || (Boolean(title.trim()) && title.length <= threadTitleCodeUnitLimit)) &&
    !draftHasMediaIssues(failure, body) &&
    !replyIntent.current.unresolved &&
    !acknowledged;
  const ready = writingReady && interactive.canPublish && opening?.publicationReady !== false;
  const privateReady = !!privateDraft && writingReady && interactive.canSave;
  const departureSignature = JSON.stringify([
    title,
    bodyRef.current,
    submissionContext,
    opening?.hasPollDraft,
    interactive.presentation,
    interactive.dirty,
    snapshotPhase,
    replyTargetId ?? null,
    pendingRef.current,
    submittingRef.current,
    replyIntent.current.unresolved,
  ]);
  const openingDestination = openingScope;
  const uploadTarget =
    containerId ??
    (openingImages && openingDestination ? { newThread: { ...openingDestination, idempotencyKey } } : undefined);
  const mediaUpload = useComposerUpload(uploadTarget, ownedMediaIds, lifetime);
  const upload = uploadTarget && !publishing.author.publishingAs ? mediaUpload.upload : undefined;
  const mediaCheck = useDraftMediaCheck(
    bodyRef,
    uploadTarget,
    failure,
    ownedMediaIds,
    mediaUpload.copySources(),
    (media) => setFailure((current) => (current === failure ? currentMediaFailure(current, media) : current)),
    lifetime,
    () => writingAdmitted && !suspendedReply && pendingUploads === 0,
  );

  const inspection = useWritingInspection({
    signal: lifetime.controller.signal,
    binding: JSON.stringify([initialKey, containerId, boardId, replyTargetId, submissionContext, writingAdmitted]),
    current: () => lifetime.current() && writingAdmitted,
    revision: () => writingRevision.current,
    snapshot: () => ({ body: bodyRef.current, phase: snapshotPhaseRef.current }),
    title: () => (titleRequired ? title : null),
    facts: () => ({
      pendingUploads: pendingRef.current,
      attachmentIssues: failure?.reason === 'media-unavailable' ? (failure.media ?? []) : [],
      refusal:
        failure && failure.reason !== 'unavailable' && failure.reason !== 'media-unavailable'
          ? refusalText(failure)
          : uploadNotice,
      unknown: replyIntent.current.unresolved,
      sending: submittingRef.current,
    }),
    editor: () => editorHost.current?.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]') ?? null,
    titleEditor: () => titleHost.current,
  });

  const writing = usePortableWriting(
    {
      current: () => lifetime.current(),
      signal: lifetime.controller.signal,
      revision: () => writingRevision.current,
      replaceable: () =>
        lifetime.current() &&
        writingAdmitted &&
        !submittingRef.current &&
        pendingRef.current === 0 &&
        snapshotPhaseRef.current !== 'pending',
      snapshot: () => ({ body: bodyRef.current, phase: snapshotPhaseRef.current, raw: rawEditorWork.current }),
      replace: (next) => {
        if (!lifetime.current() || submittingRef.current || pendingRef.current > 0) return;
        if (!replyIntent.current.unresolved && !acknowledged && !interactive.active) {
          const nextKey = crypto.randomUUID();
          replyIntent.current.reset(nextKey);
          setIdempotencyKey(nextKey);
        }
        updateBody(next);
        setFailure(null);
        setUploadNotice(null);
      },
      focus: () => {
        if (!lifetime.current()) return;
        editorHost.current?.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]')?.focus();
      },
    },
    session?.state === 'signed-in' && writingAdmitted,
  );

  function invalidateWriting() {
    writingRevision.current++;
    writing?.changed();
    inspection?.changed();
  }
  function snapshotPending() {
    if (!lifetime.current() || publishingSnapshot.current) return;
    // The editor reports actual document edits here. Restoring a draft uses updateBody directly.
    replying.touch();
    localWriting.draft?.touch();
    snapshotPhaseRef.current = 'pending';
    rawEditorWork.current = null;
    setSnapshotPhase('pending');
    invalidateWriting();
  }
  function snapshotFailed(raw: DocumentNode) {
    if (!lifetime.current()) return;
    snapshotPhaseRef.current = 'failed';
    rawEditorWork.current = raw;
    setSnapshotPhase('failed');
    invalidateWriting();
  }

  const recoverySuspended = submitting || replyIntent.current.unresolved || snapshotPhase !== 'ready';
  const restoreDisabled = pendingUploads > 0 || !!acknowledged;
  function replaceWriting(source: WritingSource & { attachmentRepair?: boolean }) {
    if (
      !lifetime.current() ||
      submittingRef.current ||
      pendingRef.current ||
      replyIntent.current.unresolved ||
      acknowledged ||
      interactive.active ||
      snapshotPhaseRef.current !== 'ready'
    )
      return;
    replaceOpeningKey(crypto.randomUUID());
    latestWorking.current.title = source.title;
    setTitle(source.title);
    updateBody(source.body);
    setFailure(null);
    setUploadNotice(source.attachmentRepair ? m.thread_draft_attachments() : null);
  }
  const localWriting = useLocalWritingDraft({
    actor: localDraft && !interactive.active && session?.state === 'signed-in' ? (session.subject ?? null) : null,
    scope: opening ? opening.recovery : writingScope({ containerId, boardId, replyTargetId, submissionContext }),
    current: () => lifetime.current(),
    signal: lifetime.controller.signal,
    admitted: writingAdmitted,
    title,
    body,
    live: () => ({ title: latestWorking.current.title, body: bodyRef.current }),
    suspended: recoverySuspended,
    restoreDisabled,
    onRestore: replaceWriting,
    flushEditor: () => {
      if (!lifetime.current() || submittingRef.current || replyIntent.current.unresolved) return false;
      if (snapshotPhaseRef.current === 'pending') return flushSnapshot.current?.() ?? false;
      return snapshotPhaseRef.current === 'ready';
    },
  });
  flushOnUnmount.current = localWriting.flush;
  const departure = useAuthoringDeparture(
    {
      prepare: localWriting.flush,
      check: () =>
        (lifetime.current() || replyIntent.current.unresolved || submittingRef.current) &&
        Boolean(
          interactive.dirty ||
          opening?.hasPollDraft ||
          snapshotPhaseRef.current !== 'ready' ||
          opening?.classificationChanged ||
          workingContext !== initialSubmissionContext.current ||
          (replyTargetId ?? null) !== initialReplyTarget.current ||
          pendingRef.current > 0 ||
          submittingRef.current ||
          replyIntent.current.unresolved ||
          uncertainChanged ||
          acknowledged ||
          (!localWriting.preserved() &&
            (latestWorking.current.title !== '' ||
              (bodyRef.current !== initialBodyRef.current &&
                (hasDocumentContent(bodyRef.current) || hasDocumentContent(initialBodyRef.current))) ||
              localWriting.draft?.snapshot().saved)),
        ),
    },
    replyIntent.current.unresolved || (lifetime.current() && submittingRef.current),
    departureSignature,
    () => {
      if (acknowledged && localWriting.draft?.snapshot().saved) localWriting.draft.discard();
      acknowledged?.complete();
    },
    () => lifetime.retire(),
  );

  useImperativeHandle(opening?.reviewWriting, (): ReviewWriting => ({
    hasWriting: Boolean(title) || bodyCanSend || snapshotPhase !== 'ready',
    copy(placeId) {
      if (
        !opening?.review ||
        !localWriting.draft ||
        !lifetime.current() ||
        !writingAdmitted ||
        submittingRef.current ||
        pendingRef.current ||
        replyIntent.current.unresolved ||
        acknowledged ||
        snapshotPhaseRef.current !== 'ready' ||
        bodyRef.current !== body ||
        (!title && !hasDocumentContent(body))
      )
        return 'blocked';
      return localWriting.draft.copyReview(placeId, localWriting.read);
    },
  }));
  useEffect(() => {
    if (!containerId) return;
    document.cookie = 'rezics_draft_key=; Path=/; Max-Age=0; SameSite=Lax';
  }, [containerId]);
  useEffect(() => {
    if (initialUploadsStarted.current) return;
    initialUploadsStarted.current = true;
    for (const source of initialForeignSources) {
      const id = siteMediaId(source);
      if (id) {
        reuploading.current.set(source, Symbol(source));
        startForeignImageUpload(source, id);
      }
    }
    return () => {
      initialUploadsStarted.current = false;
    };
  }, [initialForeignSources]);
  useEffect(() => {
    const host = editorHost.current;
    if (!host) return;
    const revealEditor = () => {
      if (host.querySelector('.ProseMirror[contenteditable="true"]')) setEditorReady(true);
    };
    revealEditor();
    const observer = new MutationObserver(revealEditor);
    observer.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['contenteditable'] });
    return () => observer.disconnect();
  }, []);
  const appendBlocks = useRef<((reviewed: DocumentSnapshot, blocks: readonly DocumentNode[]) => boolean) | null>(null);
  const revealCaret = useRef<EditorEditPositionRestorer | null>(null);
  useImperativeHandle(quoteReplyRef, (): ReplyQuoteReceiver => (quote) => {
    // This is a synchronous edit of the live draft. Neither a delayed insertion into a
    // replacement editor nor rewriting the body from an earlier snapshot is safe.
    if (
      !lifetime.current() ||
      !canStart ||
      !canSubmit ||
      replyTargetId === undefined ||
      !editorReady ||
      !editorHost.current?.isConnected ||
      !appendBlocks.current ||
      pendingRef.current ||
      submittingRef.current ||
      request.current?.acknowledged ||
      replyIntent.current.unresolved ||
      snapshotPhaseRef.current !== 'ready' ||
      bodyRef.current !== body
    )
      return false;
    let blocks: readonly DocumentNode[] | null;
    try {
      blocks = replyQuoteBlocks(quote);
    } catch {
      // The selection may exceed a document limit despite fitting the plain text bound.
      return false;
    }
    const blockId = blocks?.at(-1)?.attrs?.id;
    if (!blocks || typeof blockId !== 'string' || !appendBlocks.current(body, blocks)) return false;
    revealCaret.current?.({ blockId, offset: 0 });
    return true;
  });

  useEffect(() => {
    if (replyTargetId === undefined) return;
    const key = replyIntent.current.selectParent(replyTargetId);
    setIdempotencyKey(key);
    setFailure((current) => (current?.reason === 'media-unavailable' ? current : null));
  }, [replyTargetId]);

  function cancelPendingFocus() {
    const pending = focusDelivery.current.pending;
    if (!pending) return;
    focusDelivery.current.pending = null;
    pending.cleanup();
  }

  function deliverPendingFocus() {
    const pending = focusDelivery.current.pending;
    if (!pending) return;
    const current = focusLatest.current;
    const host = editorHost.current;
    if (
      pending.request !== current.focusRequest ||
      pending.caller !== current.focusCaller ||
      pending.parentId !== current.replyTargetId ||
      !lifetime.current(pending.owner) ||
      !host?.isConnected
    ) {
      cancelPendingFocus();
      return;
    }
    if (!current.editorReady) return;
    const editor = host.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]');
    if (!editor?.isConnected || !host.contains(editor)) {
      cancelPendingFocus();
      return;
    }
    cancelPendingFocus();
    editor.focus({ preventScroll: true });
    // Immediate typing can interrupt a smooth scroll before the caret clears the bottom navigation.
    if (!docked) editor.scrollIntoView({ block: onCollapse ? 'nearest' : 'center', behavior: 'instant' });
  }

  function requestComposerFocus(request: number) {
    const owner = lifetime.controller.signal;
    const host = editorHost.current;
    if (!host?.isConnected || !lifetime.current(owner)) return;
    let pending!: PendingComposerFocus;
    const cancel = () => {
      if (focusDelivery.current.pending === pending) cancelPendingFocus();
    };
    const onKeyDown: EventListener = (event) => {
      if ((event as KeyboardEvent).key === 'Tab') cancel();
    };
    pending = {
      request,
      caller: focusCaller,
      parentId: replyTargetId,
      owner,
      cleanup: () => {
        owner.removeEventListener('abort', cancel);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('focusin', cancel, true);
        document.removeEventListener('keydown', onKeyDown, true);
      },
    };
    focusDelivery.current.pending = pending;
    if (!focusLatest.current.editorReady) {
      owner.addEventListener('abort', cancel, { once: true });
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('focusin', cancel, true);
      document.addEventListener('keydown', onKeyDown, true);
    }
    deliverPendingFocus();
  }

  useLayoutEffect(() => {
    const state = focusDelivery.current;
    if (state.caller !== focusCaller || state.parentId !== replyTargetId) {
      cancelPendingFocus();
      state.caller = focusCaller;
      state.parentId = replyTargetId;
    }
    if (state.request !== focusRequest) {
      state.request = focusRequest;
      cancelPendingFocus();
      if (focusRequest !== 0) requestComposerFocus(focusRequest);
    }
    return () => {
      if (focusDelivery.current.pending?.request === focusRequest) cancelPendingFocus();
    };
  }, [focusRequest, focusCaller, replyTargetId]);

  useEffect(() => {
    deliverPendingFocus();
  }, [editorReady, focusRequest, focusCaller, replyTargetId]);

  function updateBody(next: DocumentSnapshot) {
    if (!lifetime.current()) return;
    publishingSnapshot.current = true;
    snapshotPhaseRef.current = 'ready';
    setSnapshotPhase('ready');
    rawEditorWork.current = null;
    invalidateWriting();
    bodyRef.current = next;
    setBody(next);
    const hasContent = hasDocumentContent(next);
    setBodyCanSend(hasContent);
    if (!hasContent) replying.stop();
    pruneCopiedImages(next);
    queueForeignImages(next);
    queueMicrotask(() => {
      publishingSnapshot.current = false;
    });
  }

  function updatePending() {
    if (!lifetime.current()) return;
    const count = editorPendingRef.current + foreignPendingRef.current;
    pendingRef.current = count;
    setPendingUploads(count);
  }

  function queueForeignImages(snapshot: DocumentSnapshot, explicitId?: string) {
    if (!lifetime.current()) return;
    const sources = imageSources(snapshot);
    if (sources.length > replyImageLimit) setUploadNotice(m.thread_image_limit());
    for (const source of sources.slice(0, replyImageLimit)) {
      const id = siteMediaId(source);
      if (explicitId && id !== explicitId) continue;
      if (id !== explicitId && failure?.media?.some((item) => item.id === id || item.id === source)) continue;
      if (!id || ownedMediaIds.current.has(source) || ownedMediaIds.current.has(id) || reuploading.current.has(source))
        continue;
      reuploading.current.set(source, Symbol(source));
      foreignPendingRef.current++;
      updatePending();
      startForeignImageUpload(source, id);
    }
  }

  function startForeignImageUpload(source: string, id: string) {
    const owner = lifetime.controller.signal;
    const attempt = reuploading.current.get(source);
    const current = () => lifetime.current(owner) && reuploading.current.get(source) === attempt;
    void (async () => {
      try {
        const uploaded = await mediaUpload.copy(source, id);
        if (!current()) return;
        const next = replaceImageSource(bodyRef.current, source, uploaded.src);
        invalidateWriting();
        bodyRef.current = next;
        setBody(next);
        setBodyCanSend(hasDocumentContent(next));
        setFailure((failure) => {
          if (failure?.reason !== 'media-unavailable') return failure;
          const media = (failure.media ?? []).filter((item) => item.id !== source && item.id !== id);
          return media.every((item) => item.state === 'available')
            ? null
            : { ...failure, media: [...media, { id: uploaded.src, state: 'available' }] };
        });
      } catch (error) {
        if (!current()) return;
        setFailure((failure) => ({
          ok: false,
          reason: 'media-unavailable',
          media: [
            ...(failure && 'media' in failure
              ? (failure.media ?? []).filter((item) => item.id !== source && item.id !== id)
              : []),
            {
              id,
              state: error instanceof UploadRefusal && error.reason === 'rejected' ? 'rejected' : 'unavailable',
            },
          ],
        }));
      } finally {
        if (current()) {
          reuploading.current.delete(source);
          foreignPendingRef.current--;
          updatePending();
        }
      }
    })();
  }

  function pruneCopiedImages(snapshot: DocumentSnapshot) {
    const sources = new Set(imageSources(snapshot));
    for (const source of new Set([...reuploading.current.keys(), ...mediaUpload.copySources()])) {
      if (sources.has(source)) continue;
      mediaUpload.removeCopy(source);
      if (reuploading.current.delete(source)) foreignPendingRef.current--;
    }
    updatePending();
  }

  function uploadAgain(id: string) {
    if (!lifetime.current()) return;
    const source = imageSources(bodyRef.current).find((item) => item === id || siteMediaId(item) === id);
    if (source) queueForeignImages(bodyRef.current, siteMediaId(source));
  }

  function removeIssueImage(id: string) {
    if (!lifetime.current()) return;
    const next = withoutImage(bodyRef.current, id);
    invalidateWriting();
    pruneCopiedImages(next);
    bodyRef.current = next;
    setBody(next);
    setBodyCanSend(hasDocumentContent(next) || imageSources(next).length > 0);
    setFailure((current) =>
      current?.reason === 'media-unavailable'
        ? currentMediaFailure(current, current.media?.filter((item) => item.id !== id) ?? [])
        : current,
    );
  }

  function handleUploadState(state: UploadState, count: number, attachments?: number) {
    if (!lifetime.current()) return;
    // Every admitted occurrence, including a failed one, must be resolved or deliberately removed.
    const next = attachments ?? (state === 'failed' ? Math.max(1, count) : count);
    if (next !== editorPendingRef.current) writingRevision.current++;
    editorPendingRef.current = next;
    updatePending();
  }

  async function submit(event?: FormEvent, action: 'send' | 'save' | 'retry' = 'send') {
    const retryOriginal = action === 'retry';
    const save = action === 'save';
    if (event && event.target !== event.currentTarget) return;
    event?.preventDefault();
    if (!lifetime.current() || !canSubmit || existingReview || submittingRef.current || request.current?.acknowledged)
      return;
    let delivery = request.current;
    if (retryOriginal) {
      // Replay never consults the working document, pending media, current parent or replacement props.
      if (!replyIntent.current.unresolved || !delivery || !replyIntent.current.original()) return;
    } else {
      if (
        (interactive.active && (bodyRef.current !== body || latestWorking.current.title !== title)) ||
        (save && privateDraft?.submissionContext !== latestWorking.current.privateContext) ||
        replyIntent.current.unresolved ||
        pendingRef.current > 0 ||
        snapshotPhaseRef.current !== 'ready' ||
        (!hasDocumentContent(bodyRef.current) && !allowEmptyBody) ||
        !(save ? privateReady : ready)
      )
        return;
      const sources = imageSources(bodyRef.current);
      if (sources.length > replyImageLimit) {
        setUploadNotice(m.thread_image_limit());
        return;
      }
      const context = save ? privateDraft?.submissionContext : submissionContext;
      if (save && !context) return;
      const draft = {
        title,
        body: bodyRef.current,
        mediaIds: mediaIdsFromSources(sources),
        ...attachment,
        ...publishing.author,
        ...(context === undefined ? {} : { submissionContext: context }),
      };
      if (!replyIntent.current.canPrepare(draft, replyTargetId ?? null, commandContext)) return;
      localWriting.flush();
      if (localWriting.draft && !localWriting.draft.beginSubmission()) return;
      // After a definite refusal the same prospective opening still owns its staged package and images.
      if (openingScope && interactive.presentation) replyIntent.current.reset(idempotencyKey);
      const command = replyIntent.current.prepare(draft, replyTargetId ?? null, commandContext);
      delivery = {
        send: () => onSubmit(command),
        recheckClassification: save ? undefined : (opening?.recheckClassification ?? recheckClassification),
        finish: onSuccess,
        settleWriting: (outcome) => localWriting.draft?.settle(outcome),
        workingRevision: writingRevision.current,
        credential: sessionCsrfToken(),
        locale,
        action: save ? 'create-draft' : titleRequired ? 'create' : 'reply',
        ...(publishing.name ? { publisher: publishing.name } : {}),
        target: command.parentId ?? containerId ?? boardId ?? openingScope?.placeId ?? '',
        destination: opening?.context ?? destination,
      };
      lastAccountDraft.current = save;
      request.current = delivery;
      setIdempotencyKey(command.idempotencyKey);
    }
    if (!delivery || delivery.credential !== sessionCsrfToken() || delivery.locale !== getLocale()) return;
    const original = delivery;
    // Acquire synchronously before callbacks or a promise can dispatch the same request again.
    submittingRef.current = true;
    replying.stop();
    replyIntent.current.settle(false);
    writing?.endPreview();
    setSubmitting(true);
    const owner = lifetime.controller.signal;
    const current = () =>
      lifetime.current(owner) && original.credential === sessionCsrfToken() && original.locale === getLocale();
    onIntentLockChange?.(true);
    if (!current()) return;
    onPendingChange?.(true);
    setFailure(null);
    try {
      let result: WriteResult<T>;
      try {
        result = await original.send();
      } catch {
        if (!current()) return;
        replyIntent.current.settle(false);
        original.settleWriting?.('unknown');
        setFailure({ ok: false, reason: 'unavailable' });
        return;
      }
      if (!current()) return;
      if (!result.ok) {
        // A refused replay can fail authorization before receipt lookup. Only success settles the original.
        if (retryOriginal && original.recheckClassification) {
          original.settleWriting?.('unknown');
          setFailure({ ok: false, reason: 'unavailable' });
          return;
        }
        replyIntent.current.settle(result.reason !== 'unavailable');
        original.settleWriting?.(result.reason === 'unavailable' ? 'unknown' : 'refused');
        if (result.reason !== 'unavailable') request.current = null;
        if (result.recheckClassification && (await original.recheckClassification?.())) return;
        if (!current()) return;
        setFailure({
          ...result,
          ...(result.reason === 'media-unavailable'
            ? { media: mediaAfterRefusal(result.media ?? [], bodyRef.current, ownedMediaIds.current) }
            : {}),
        });
        return;
      }
      const workingContext =
        original.action === 'create-draft'
          ? latestWorking.current.privateContext
          : latestWorking.current.submissionContext;
      const workingChanged = !replyIntent.current.canPrepare(
        {
          title: latestWorking.current.title,
          body: bodyRef.current,
          mediaIds: mediaIdsFromSources(imageSources(bodyRef.current)),
          ...attachment,
          ...publishing.author,
          ...(workingContext === undefined ? {} : { submissionContext: workingContext }),
        },
        latestWorking.current.replyTargetId ?? null,
        commandContext,
      );
      replyIntent.current.settle(true);
      original.settleWriting?.('success');
      const acceptedValue = result.value;
      const complete = () => {
        if (!current() || request.current !== original) return;
        // For newer writing this runs only after the existing departure owner confirms its discard.
        request.current = null;
        setAcknowledged(null);
        const empty = fromPlainText('', initialBody?.profile ?? 'blocks');
        pruneCopiedImages(empty);
        mediaUpload.retire();
        // The next editor owns its own readiness. A focus request before it mounts
        // stays pending until the observer sees its editable DOM.
        setEditorReady(false);
        setReplyMode('quick');
        publishing.clear();
        interactive.reset();
        setEditorGeneration((generation) => generation + 1);
        ownedMediaIds.current.clear();
        editorPendingRef.current = 0;
        updatePending();
        latestWorking.current.title = '';
        setTitle('');
        invalidateWriting();
        initialBodyRef.current = empty;
        bodyRef.current = empty;
        setBody(empty);
        setBodyCanSend(false);
        snapshotPhaseRef.current = 'ready';
        setSnapshotPhase('ready');
        rawEditorWork.current = null;
        setUploadNotice(null);
        setFailure(null);
        if (containerId || !boardId) {
          const nextKey = crypto.randomUUID();
          setIdempotencyKey(nextKey);
          replyIntent.current.reset(nextKey);
        }
        departure.release();
        if (original.acknowledged) onIntentLockChange?.(false);
        original.finish(acceptedValue);
        if (boardId && !containerId) lifetime.retire();
      };
      if (
        writingRevision.current !== original.workingRevision ||
        snapshotPhaseRef.current !== 'ready' ||
        pendingRef.current > 0 ||
        workingChanged
      ) {
        // The result belongs to the submitted version. Keep newer writing and its uploads in this owner.
        original.acknowledged = true;
        setAcknowledged({ complete });
        return;
      }
      complete();
    } finally {
      if (current()) {
        submittingRef.current = false;
        setSubmitting(false);
        onIntentLockChange?.(replyIntent.current.unresolved || Boolean(request.current?.acknowledged));
        if (current()) onPendingChange?.(false);
      }
    }
  }

  // The parent keeps retained commands hidden and inert. Retirement never restores dispatch authority.
  const currentLifetime = lifetime.current();
  const retainCommand =
    suspendedReply &&
    lifetime.reason === 'rotation' &&
    request.current?.action === 'reply' &&
    replyIntent.current.unresolved;
  if (!currentLifetime && !(opening?.retainedDraft && lifetime.reason === 'locale') && !retainCommand)
    return (
      <p className="min-w-0 [overflow-wrap:anywhere]" role="alert">
        {m.thread_authoring_session_changed()}
      </p>
    );

  const bodyLabel =
    customBodyLabel ??
    (opening?.review
      ? m.thread_review_body()
      : allowEmptyBody
        ? m.thread_poll_optional_commentary()
        : titleRequired
          ? m.thread_new_body_label()
          : m.thread_reply_label());
  const isReply = !opening && !titleRequired;
  const quickReply = isReply && replyMode !== 'full';
  const showInspection = !isReply || (writingAdmitted && (!quickReply || bodyCanSend || pendingUploads > 0));
  const editorSize = isReply ? 'thread-reply-editor' : 'thread-opening-editor';
  const fallbackSize = isReply ? 'thread-reply-fallback' : 'thread-opening-fallback';
  const composerTarget = replyTargetId ?? containerId ?? boardId;
  const storageChanged = localWriting.state?.issue === 'changed';
  const hasWriting = Boolean(title) || bodyCanSend;
  const exportText = hasWriting && snapshotPhase === 'ready' ? () => setWritingDialog('export') : undefined;
  const canClear =
    hasWriting &&
    !recoverySuspended &&
    !restoreDisabled &&
    !localWriting.state?.preview &&
    !localWriting.state?.issue &&
    !localWriting.state?.pending;
  const recovery =
    localWriting.draft &&
    (localWriting.state?.issue || localWriting.state?.preview || localWriting.state?.replacement) ? (
      <LocalWritingDraftControls
        key={JSON.stringify(localWriting.draft.scope)}
        draft={localWriting.draft}
        read={localWriting.read}
        exportText={exportText}
        suspended={recoverySuspended}
        restoreDisabled={restoreDisabled}
        onRestore={(payload) => {
          replaceWriting(payload);
          requestComposerFocus(focusRequest);
        }}
      />
    ) : null;
  const retryPosting = failure?.reason === 'rate-limited';
  const saving = request.current?.action === 'create-draft';
  const draftNote = privateDraft
    ? [
        interactive.active && !interactive.canSave && m.interactive_author_draft_hint(),
        privateDraft.omitsClassification && m.thread_new_private_classification(),
      ]
        .filter(Boolean)
        .join(' ')
    : '';
  const showWait = retryPosting && !!(openingScope?.placeId || boardId);
  const hasReplyDraft = interactive.dirty || bodyCanSend || pendingUploads > 0 || replyIntent.current.unresolved;
  const deliveryContext = replyDelivery && (
    <div className="flex min-w-0 items-start gap-2 px-1 pt-1 text-sm max-md:items-center [overflow-wrap:anywhere]">
      <div
        id={deliveryId}
        role="status"
        aria-atomic="true"
        className="min-w-0 flex-1 [&_[data-slot=reply-context]]:mb-0 [&_[data-slot=reply-context]]:space-y-0"
      >
        {replyDelivery.target}
        {publishing.control && !publishing.blocked && (
          <p className="text-muted-foreground">
            {m.publishing_as()}{' '}
            <bdi className="font-medium text-foreground">{publishing.name ?? m.publishing_myself()}</bdi>
          </p>
        )}
      </div>
      {replyDelivery.action}
    </div>
  );
  const send = (
    <Button
      type="submit"
      form={formId}
      aria-describedby={deliveryContext ? deliveryId : undefined}
      onClick={opening ? (event) => outcomeFocus.capture(event.currentTarget) : undefined}
      className={`${authoringActionClassName} ${isReply ? 'min-w-20 px-5' : privateDraft ? 'min-w-0 max-w-[45%]' : 'min-w-24 flex-1 sm:flex-none'}`}
      disabled={!ready || submitting || pendingUploads > 0 || storageChanged}
    >
      {submitting && !saving ? <Spinner aria-hidden="true" role="presentation" /> : null}
      {retryPosting && !lastAccountDraft.current
        ? m.thread_write_retry()
        : (opening?.delivery ?? submitLabel ?? m.thread_write_send())}
    </Button>
  );
  const replyActions = opening ? null : (
    <>
      {isReply && timeLink && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-control"
          title={m.video_comment_insert_time()}
          aria-label={m.video_comment_insert_time()}
          disabled={!editorReady || !writingAdmitted || submitting || replyIntent.current.unresolved}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (!lifetime.current() || pendingRef.current || submittingRef.current || replyIntent.current.unresolved)
              return;
            const link = timeLink.current();
            if (link) insertLink.current?.(body, link.label, link.href);
          }}
        >
          <ClockPlus aria-hidden />
        </Button>
      )}
      {inspection && showInspection ? <WritingInspectionToolbar inspection={inspection} compact={isReply} /> : null}
      {onCollapse ? (
        <Button
          type="button"
          variant="ghost"
          className={cn(authoringActionClassName, 'max-md:px-2')}
          disabled={submitting}
          onClick={() => {
            if (!hasReplyDraft) publishing.clear();
            onCollapse(hasReplyDraft);
          }}
        >
          {hasReplyDraft || replyTargetId ? m.thread_reply_minimize() : m.action_cancel()}
        </Button>
      ) : null}
      {send}
      {mediaUpload.review}
    </>
  );
  return (
    <div
      data-slot="conversation-composer"
      className={cn(
        'min-w-0 [container-type:inline-size] [overflow-wrap:anywhere]',
        onCollapse
          ? '[&_[contenteditable]]:scroll-mt-24 [&_[contenteditable]]:scroll-mb-[calc(var(--bottom-nav-height,0px)+5rem)]'
          : !opening?.review && 'border-t border-border pt-3 sm:pt-4',
        opening?.review
          ? '[&_input]:scroll-mt-24 [&_input]:scroll-mb-[calc(var(--bottom-nav-height,0px)+8rem)] [&_[contenteditable]]:scroll-mb-[calc(var(--bottom-nav-height,0px)+8rem)]'
          : opening && '[&_[contenteditable]]:scroll-mb-28',
      )}
    >
      {isReply ? <h2 className="sr-only">{m.thread_reply_placeholder()}</h2> : null}
      {replyContext}
      {isReply && publishing.control}
      {!opening?.review && recovery}
      {!publishing.author.publishingAs && opening?.subjectSuggestion}
      <div
        className={
          opening?.review
            ? 'review-writing-frame min-w-0 rounded-xl border border-input bg-background focus-within:border-ring'
            : 'contents'
        }
      >
        <form
          id={formId}
          className={cn(
            'min-w-0 wrap-anywhere',
            opening?.review ? 'mx-4 border-b border-border/70 sm:mx-5' : titleRequired && 'mb-3',
          )}
          onSubmit={submit}
        >
          {titleRequired ? (
            <div className={opening?.review ? 'min-w-0' : 'mb-3 min-w-0 space-y-2 [overflow-wrap:anywhere]'}>
              <Label
                htmlFor="thread-title"
                className={opening?.review ? 'sr-only' : 'min-w-0 whitespace-normal [overflow-wrap:anywhere]'}
              >
                {m.thread_title_label()}
              </Label>
              <Input
                ref={titleHost}
                id="thread-title"
                placeholder={opening?.review ? m.thread_review_title() : undefined}
                className={
                  opening?.review
                    ? 'h-[3.75rem] min-w-0 max-w-full rounded-none border-0 bg-transparent px-0 font-semibold shadow-none focus-visible:ring-0 sm:h-[4.25rem] dark:bg-transparent'
                    : 'h-12 min-w-0 max-w-full text-lg font-medium focus-visible:border-input focus-visible:ring-0 md:text-xl'
                }
                aria-invalid={title.length > threadTitleCodeUnitLimit}
                value={title}
                onChange={(event) => {
                  invalidateWriting();
                  localWriting.draft?.touch();
                  latestWorking.current.title = event.currentTarget.value;
                  setTitle(event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                  if (!opening || opening.review || event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  editorHost.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
                }}
                autoComplete="off"
              />
              {title.length > threadTitleCodeUnitLimit ? <p role="alert">{m.thread_inspection_title_size()}</p> : null}
            </div>
          ) : null}
          <input type="hidden" name="idempotency_key" value={idempotencyKey} />
        </form>
        <div className={cn('min-w-0 [overflow-wrap:anywhere]', !opening?.review && 'space-y-2')}>
          <p className={titleRequired && !opening?.review ? 'text-sm font-medium' : 'sr-only'}>{bodyLabel}</p>
          {snapshotPhase !== 'failed' && renderBodyPreview?.(body)}
          <div ref={editorHost} className="min-w-0">
            {/* A temporary contentEditable loses its caret and any in-progress composition on handoff. */}
            {!editorReady ? (
              <div
                role="status"
                className={cn(
                  fallbackSize,
                  'flex min-w-0 items-center justify-center gap-2 text-sm text-muted-foreground',
                  !opening?.review && 'rounded-2xl border border-border/60',
                )}
              >
                <Spinner aria-hidden="true" role="presentation" />
                {m.curation_loading_editor()}
              </div>
            ) : null}
            <RichTextEditor
              allowVideo={!publishing.author.publishingAs}
              accountPreferencesActive={accountPreferencesActive}
              key={editorGeneration}
              insertLinkRef={insertLink}
              flushSnapshotRef={flushSnapshot}
              writingTools={
                localDraft && !interactive.active && writingAdmitted && session?.state === 'signed-in'
                  ? {
                      exportText,
                      clear: canClear ? () => setWritingDialog('clear') : undefined,
                      files: opening?.review ? writing?.toggle : undefined,
                    }
                  : undefined
              }
              {...(opening?.review
                ? {
                    toolbarPlacement: 'bottom' as const,
                    placeholder: opening.reviewSubject
                      ? m.thread_review_placeholder({ subject: opening.reviewSubject })
                      : m.thread_review_body(),
                  }
                : {})}
              appendBlocksRef={appendBlocks}
              editPositionRef={revealCaret}
              value={body}
              onChange={updateBody}
              onSnapshotPending={snapshotPending}
              onSnapshotError={snapshotFailed}
              label={bodyLabel}
              preset="writing"
              toolbar="always"
              {...(isReply
                ? {
                    placeholder: customBodyLabel ?? m.thread_reply_placeholder(),
                    replyControls: {
                      docked,
                      deliveryContext,
                      mode: replyMode,
                      onModeChange: setReplyMode,
                      fullEditor: m.thread_reply_full_editor(),
                      quickReply: m.thread_reply_quick(),
                    },
                  }
                : {})}
              labels={labels}
              lookupMention={lookupPostMention}
              className={`thread-post-editor ${editorSize}${!editorReady ? ' thread-editor-pending' : ''}`}
              actions={interactive.active ? null : replyActions}
              {...(upload ? { upload, renderUpload: mediaUpload.renderUpload, onUploadState: handleUploadState } : {})}
            />
          </div>
          {interactive.control}
          {!opening && interactive.active && (
            <ActionBar label={bodyLabel} className="w-full justify-end">
              {replyActions}
            </ActionBar>
          )}
        </div>
      </div>
      {opening?.review && recovery}
      {opening?.review &&
        gameReviewType(opening.reviewType) &&
        canStart &&
        editorReady &&
        !submitting &&
        !replyIntent.current.unresolved &&
        !acknowledged &&
        snapshotPhase === 'ready' &&
        pendingUploads === 0 && (
          <PlayReview
            mode="insert"
            locale={locale}
            append={(blocks) =>
              lifetime.current() &&
              !submittingRef.current &&
              !pendingRef.current &&
              snapshotPhaseRef.current === 'ready' &&
              body === bodyRef.current &&
              !!appendBlocks.current?.(body, blocks)
            }
          />
        )}
      {opening?.review && <div className="mt-3 min-w-0">{opening.options}</div>}
      {opening && !opening.review ? (
        <div className="mt-4 min-w-0 space-y-3 [&_:focus]:scroll-mb-28">
          {(!publishing.author.publishingAs || publishingRestricted) && opening.options}
          {opening.reviewScope &&
            canStart &&
            editorReady &&
            !submitting &&
            !replyIntent.current.unresolved &&
            !acknowledged && (
              <ReviewSources
                scope={opening.reviewScope}
                disabled={snapshotPhase !== 'ready' || pendingUploads > 0}
                reveal={(position) => lifetime.current() && !!revealCaret.current?.(position)}
                body={body}
                current={() =>
                  lifetime.current() &&
                  !submittingRef.current &&
                  !pendingRef.current &&
                  snapshotPhaseRef.current === 'ready' &&
                  body === bodyRef.current
                }
                append={(blocks) => !!appendBlocks.current?.(body, blocks)}
              />
            )}
          {!submitting && !replyIntent.current.unresolved && !acknowledged
            ? renderTitleSuggestions?.(title, () => titleHost.current?.focus())
            : null}
        </div>
      ) : null}
      {showWait ? (
        <p role="alert" className="mt-4 text-sm font-medium">
          {failure.retryAfter === undefined ? m.thread_write_wait() : m.slow_mode_unsent()}
        </p>
      ) : null}
      {openingScope?.placeId || boardId ? (
        <SlowModeEligibility
          boardId={openingScope?.placeId ?? boardId!}
          refusal={failure}
          {...(slowModeScopeKey === undefined ? {} : { scopeKey: slowModeScopeKey })}
          {...(slowModeCredentialMode === undefined ? {} : { credentialMode: slowModeCredentialMode })}
          {...(slowModeSource === undefined ? {} : { source: slowModeSource })}
          {...(slowModeSelection === undefined ? {} : { selection: slowModeSelection })}
          advice={slowModeAdvice}
        />
      ) : null}
      {opening ? (
        <div
          data-slot="publication-actions"
          className={cn(
            'sticky bottom-[var(--bottom-nav-height,0px)] z-10 min-w-0 border-t border-border bg-background md:bottom-0',
            opening.review ? 'mt-2 py-1.5' : 'mt-5 py-3',
          )}
        >
          {existingReview ? (
            <div role="alert" className="min-w-0 basis-full text-sm">
              <ExistingReviewNotice
                reviewId={existingReview}
                returnTo={opening.reviewReturn}
                onClose={() => {
                  if (!lifetime.current()) return;
                  setFailure(null);
                  requestComposerFocus(focusRequest);
                }}
              />
            </div>
          ) : (
            <ActionBar
              label={bodyLabel}
              className={cn('justify-end gap-2', opening.review && 'gap-y-0')}
              primary={
                mediaUpload.review ? (
                  <div className="flex min-w-0 max-w-full items-center justify-end gap-2">
                    {mediaUpload.review}
                    {send}
                  </div>
                ) : (
                  send
                )
              }
            >
              {opening.reviewReminder}
              {publishing.control && <div className="min-w-0 basis-full">{publishing.control}</div>}
              {draftNote && (
                <p id={draftNoteId} className="min-w-0 basis-full text-xs text-muted-foreground">
                  {draftNote}
                </p>
              )}
              {inspection ? (
                <WritingInspectionToolbar inspection={inspection} compact={privateDraft ? 'narrow' : false} />
              ) : null}
              {privateDraft && (
                <Button
                  type="button"
                  variant="outline"
                  className={cn(authoringActionClassName, 'min-w-0 max-w-[56%]')}
                  aria-describedby={draftNote ? draftNoteId : undefined}
                  title={m.thread_new_private_help()}
                  disabled={!privateReady || submitting || pendingUploads > 0 || storageChanged}
                  onClick={(event) => {
                    outcomeFocus.capture(event.currentTarget);
                    void submit(undefined, 'save');
                  }}
                >
                  {submitting && saving ? <Spinner aria-hidden="true" role="presentation" /> : null}
                  {retryPosting && lastAccountDraft.current ? m.own_drafts_retry_save() : m.thread_new_private_save()}
                </Button>
              )}
            </ActionBar>
          )}
        </div>
      ) : null}
      {foreignPendingRef.current > 0 ? (
        <p
          className="mt-4 min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]"
          role="status"
          aria-label={m.editor_uploading()}
        >
          {m.editor_uploading()}
        </p>
      ) : null}
      {failure && !existingReview && !showWait && !(opening && replyIntent.current.unresolved) ? (
        <section ref={outcome} tabIndex={-1} className="mt-5 min-w-0 space-y-3 [overflow-wrap:anywhere]" role="alert">
          {failure.existingReviewId ? (
            <ExistingReviewNotice reviewId={failure.existingReviewId} />
          ) : (
            <>
              {!failure.media?.some((image) => image.state !== 'available') && (
                <p>
                  {failure.reason === 'rate-limited' && (openingScope?.placeId || boardId)
                    ? m.thread_write_wait()
                    : publishing.author.publishingAs && ['forbidden', 'not-found', 'invalid'].includes(failure.reason)
                      ? m.publishing_unavailable()
                      : lastAccountDraft.current && failure.reason === 'forbidden'
                        ? m.thread_new_private_denied()
                        : refusalText(failure)}
                </p>
              )}
              {!retryPosting &&
              !failure.recheckClassification &&
              !failure.idempotencyConflict &&
              failure.reason !== 'media-unavailable' &&
              failure.reason !== 'thread-locked' &&
              !replyIntent.current.unresolved &&
              !lastAccountDraft.current ? (
                <Button
                  type="button"
                  variant="outline"
                  className={authoringActionClassName}
                  disabled={submitting || !ready || storageChanged}
                  onClick={() => void submit()}
                >
                  {m.thread_write_retry()}
                </Button>
              ) : null}
              {mediaIssueList(
                failure.media,
                bodyRef.current,
                mediaCheck.check,
                uploadAgain,
                removeIssueImage,
                mediaCheck,
              )}
            </>
          )}
        </section>
      ) : null}
      {uploadNotice ? (
        <p className="mt-5 min-w-0 [overflow-wrap:anywhere]" role="alert">
          {uploadNotice}
        </p>
      ) : null}
      {writingDialog && writingAdmitted && (
        <WritingToolsDialog
          mode={writingDialog === 'clear' && !localWriting.draft ? 'clear-editor' : writingDialog}
          signal={lifetime.controller.signal}
          source={localWriting.read()}
          onClose={() => setWritingDialog(null)}
          onClear={() => {
            setWritingDialog(null);
            if (
              !canClear ||
              !lifetime.current() ||
              snapshotPhaseRef.current !== 'ready' ||
              submittingRef.current ||
              pendingRef.current ||
              interactive.active
            )
              return;
            if (localWriting.draft && !localWriting.draft.discard()) return;
            replaceWriting({ title: '', body: fromPlainText('', body.profile) });
            setEditorGeneration((generation) => generation + 1);
            setEditorReady(false);
            if (titleRequired) titleHost.current?.focus();
            else requestComposerFocus(focusRequest);
          }}
        />
      )}
      {request.current && replyIntent.current.original() && (replyIntent.current.unresolved || acknowledged) ? (
        <WritingRequestRecovery
          outcomeRef={outcome}
          command={replyIntent.current.original()!}
          request={request.current}
          changed={uncertainChanged || writingRevision.current !== request.current.workingRevision}
          submitting={submitting}
          acknowledged={Boolean(acknowledged)}
          onRetry={() => void submit(undefined, 'retry')}
          retryAllowed={canSubmit}
          onComplete={() => departure.requestDiscard()}
          onKeepEditing={() => {
            if (!lifetime.current()) return;
            editorHost.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
          }}
        />
      ) : null}
      {opening && !opening.recovery ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {m.rw_drafts_storage_limit()}
        </p>
      ) : null}
      {inspection ? (
        <WritingInspectionControls
          inspection={inspection}
          context={
            opening || destination ? (
              <p>
                <bdi>{opening?.context ?? destination}</bdi>
              </p>
            ) : composerTarget ? (
              <p>
                {m.thread_inspection_context()}{' '}
                <ResourceIdentifier value={composerTarget} label={m.thread_inspection_context()} />
              </p>
            ) : null
          }
        />
      ) : null}
      {writing ? (
        <div
          hidden={quickReply && snapshotPhase !== 'failed'}
          className={opening?.review ? 'contents' : 'mt-4 min-w-0 border-t border-border pt-3 [overflow-wrap:anywhere]'}
        >
          {(!opening?.review || snapshotPhase === 'failed') && <PortableWritingToolbar transfer={writing} />}
          <PortableWritingControls
            dialog={Boolean(opening?.review)}
            transfer={writing}
            signal={lifetime.controller.signal}
            disabled={submitting || pendingUploads > 0 || snapshotPhase === 'pending'}
            phase={snapshotPhase}
          />
        </div>
      ) : null}
    </div>
  );
}

export function postEditFailureText(failure: EditFailure): string {
  switch (failure.reason) {
    case 'thread-locked':
      return m.gaplock_refused();
    case 'closed':
      return m.thread_write_closed();
    case 'forbidden':
      return m.thread_edit_forbidden();
    case 'not-found':
      return m.thread_edit_not_found();
    case 'conflict':
      return m.thread_edit_conflict();
    case 'media-unavailable':
      return m.thread_media_unavailable();
    case 'invalid':
      return m.thread_edit_invalid();
    case 'rate-limited':
      return m.thread_edit_rate_limited({ seconds: failure.retryAfter ?? 1 });
    case 'stale':
      return m.thread_edit_stale();
    default:
      return m.thread_edit_unavailable();
  }
}

type InlinePostEditorProps = {
  publishedPostId?: string;
  renderBodyPreview?: (body: DocumentSnapshot) => ReactNode;
  destination?: string | undefined;
  bodyLabel?: string;
  submitLabel?: string;
  reviewScope?: SubjectPublicationScope | undefined;
  initialBody: DocumentSnapshot;
  initialTitle?: string | undefined;
  selectionKey?: string | undefined;
  openingLinks?: 'unchanged' | 'changed' | 'retired' | undefined;
  reviewOpening?: boolean;
  onSelectionLock?: (locked: boolean) => void;
  initialMediaIds?: readonly string[];
  interactiveEdit?: AuthorEdit | undefined;
  allowPublish?: boolean;
  ownDraftContext?: Readonly<{
    publication?: {
      control: ReactNode;
      ready: boolean;
      changed: boolean;
      classification: OpeningClassification | undefined;
      recheck: () => Promise<boolean>;
    };
    previewContext?: string;
    postId: string;
    threadId: string;
    subjectIds: readonly string[];
  }>;
  /** Optional original native reader admission, separate from the editor's session lifetime. */
  inspectionAdmission?: { authority: object; current: () => boolean };
  revisionId: string;
  idempotencyKey: string;
  containerId: string;
  onSubmit: (input: {
    body: DocumentSnapshot;
    title?: string;
    revisionId: string;
    idempotencyKey: string;
    mediaIds: string[];
    presentation?: InteractiveAttachment | null;
    licence?: string;
  }) => Promise<{ ok: true; post: RevisedPost } | EditFailure>;
  onPublish?: (input: {
    body: DocumentSnapshot;
    title?: string;
    revisionId: string;
    idempotencyKey: string;
    mediaIds: string[];
    presentation?: InteractiveAttachment | null;
    licence?: string;
  }) => Promise<{ ok: true; post: RevisedPost } | EditFailure>;
  onCancel: () => void;
  onRevisionReplacement?: (() => void) | undefined;
  onSuccess: (post: RevisedPost, title?: string) => void;
};

export function InlinePostEditor(props: InlinePostEditorProps) {
  return (
    <AuthoringDepartureBoundary>
      <InlinePostEditorContent key={JSON.stringify([props.containerId, props.idempotencyKey])} {...props} />
    </AuthoringDepartureBoundary>
  );
}

function InlinePostEditorContent({
  publishedPostId,
  renderBodyPreview,
  bodyLabel: customBodyLabel,
  submitLabel,
  destination,
  initialBody,
  initialTitle,
  initialMediaIds = [],
  interactiveEdit,
  reviewScope,
  reviewOpening,
  openingLinks,
  selectionKey,
  onSelectionLock,
  allowPublish = false,
  ownDraftContext,
  inspectionAdmission,
  revisionId: initialRevisionId,
  idempotencyKey,
  containerId,
  onSubmit,
  onPublish,
  onCancel,
  onRevisionReplacement,
  onSuccess,
}: InlinePostEditorProps) {
  const lifetime = useComposerLifetime();
  const editorRoot = useRef<HTMLDivElement>(null);
  const revealCaret = useRef<EditorEditPositionRestorer | null>(null);
  const bodyLabel =
    customBodyLabel ??
    (ownDraftContext
      ? m.own_drafts_body_heading()
      : reviewOpening
        ? m.thread_review_body()
        : reviewScope
          ? m.thread_new_body_label()
          : m.thread_reply_body_label());
  const appendBlocks = useRef<((reviewed: DocumentSnapshot, blocks: readonly DocumentNode[]) => boolean) | null>(null);
  const [editorGeneration, setEditorGeneration] = useState(0);
  const discardAction = useRef(onCancel);
  const locale = getLocale();
  const labels = useMemo(() => editorLabels(), [locale]);
  const [body, setBody] = useState(initialBody);
  const titleId = useId();
  const [title, setTitle] = useState(initialTitle);
  const titleRef = useRef(title);
  const initialTitleRef = useRef(initialTitle);
  const initialBodyRef = useRef(initialBody);
  const bodyRef = useRef(body);
  const writingRevision = useRef(0);
  const [inspectionRevision, setInspectionRevision] = useState(0);
  const [snapshotPhase, setSnapshotPhase] = useState<'ready' | 'pending' | 'failed'>('ready');
  const snapshotPhaseRef = useRef(snapshotPhase);
  const publishingSnapshot = useRef(false);
  const [revisionId, setRevisionId] = useState(initialRevisionId);
  const [commandAction, setCommandAction] = useState<'save' | 'publish'>('save');
  const request = useRef<WritingRequest<{ ok: true; post: RevisedPost } | EditFailure, RevisedPost> | null>(null);
  const [acknowledged, setAcknowledged] = useState<{ complete: () => void } | null>(null);
  const [failure, setFailure] = useState<EditFailure | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [pendingUploads, setPendingUploads] = useState(0);
  const pendingRef = useRef(0);
  const editorPendingRef = useRef(0);
  const foreignPendingRef = useRef(0);
  const ownedMediaIds = useRef(new Set(initialMediaIds));
  const reuploading = useRef(new Map<string, symbol>());
  const editIntent = useRef(new ReplyIntent<undefined, InteractiveAttachment | null>(idempotencyKey));
  const sessionClient = useContext(QueryClientContext);
  const session = sessionClient?.getQueryData<BrowserSession>(sessionQueryKey);
  const selectionLocked = submitting || editIntent.current.unresolved || Boolean(acknowledged);
  const interactivePostId = publishedPostId ?? ownDraftContext?.postId;
  const interactive = useInteractiveAuthor({
    target:
      interactiveEdit && interactivePostId
        ? { kind: 'edit', threadId: containerId, postId: interactivePostId, baseRevisionId: revisionId }
        : undefined,
    initial: interactiveEdit?.presentation,
    draftable: !!ownDraftContext,
    title: title ?? interactiveEdit?.title,
    licence: interactiveEdit?.licence,
    body,
    mediaIds: mediaIdsFromSources(imageSources(body)),
    subjectIds: interactiveEdit?.subjectIds,
    locked: selectionLocked || openingLinks === 'retired',
    pending: pendingUploads > 0 || snapshotPhase !== 'ready',
    current: () => lifetime.current() && (!inspectionAdmission || inspectionAdmission.current()),
    signal: lifetime.controller.signal,
    invalidate: invalidateInspection,
    restore: (submission) => {
      if (pendingRef.current || submittingRef.current || snapshotPhaseRef.current !== 'ready') return false;
      if (submission.title !== null && initialTitleRef.current !== undefined) {
        titleRef.current = submission.title;
        setTitle(submission.title);
      }
      interactiveEdit?.restoreSubjects?.(submission.subjectIds ?? []);
      for (const id of submission.mediaIds ?? []) ownedMediaIds.current.add(id);
      updateBody(submission.body);
      setUploadNotice(null);
      setFailure(null);
      return true;
    },
  });
  const attachment =
    interactive.presentation === undefined
      ? {}
      : {
          presentation: interactive.presentation,
          ...(interactive.licence ? { licence: interactive.licence } : {}),
        };
  const editing = useTransientActivity(
    publishedPostId && !ownDraftContext && !selectionLocked && lifetime.current()
      ? { kind: 'post.editing', threadId: containerId, postId: publishedPostId }
      : null,
  );
  useLayoutEffect(() => {
    onSelectionLock?.(selectionLocked);
  }, [onSelectionLock, selectionLocked]);
  const commandContext = (action: 'save' | 'publish') =>
    JSON.stringify([
      containerId,
      revisionId,
      session?.subject,
      session?.csrfToken,
      action,
      ...(selectionKey !== undefined ? [selectionKey] : []),
      ...(action === 'publish' && ownDraftContext?.publication?.classification
        ? [ownDraftContext.publication.classification]
        : []),
    ]);
  const uncertainChanged = !editIntent.current.canPrepare(
    { title: title ?? '', body, mediaIds: mediaIdsFromSources(imageSources(body)), ...attachment },
    null,
    commandContext(commandAction),
  );
  // Saving a new Realm opening revision expires its approvals, even when the link edits were undone.
  function hasOpeningChange(nextTitle: string | undefined, nextBody: DocumentSnapshot) {
    return (
      interactive.dirty ||
      openingLinks !== 'unchanged' ||
      nextTitle !== initialTitleRef.current ||
      (nextBody !== initialBodyRef.current && serializeDocument(nextBody) !== serializeDocument(initialBodyRef.current))
    );
  }
  const ready =
    snapshotPhase === 'ready' &&
    openingLinks !== 'retired' &&
    (interactive.canPublish || (!!ownDraftContext && interactive.canSave)) &&
    hasOpeningChange(title, body) &&
    (hasDocumentContent(body) || (openingLinks === 'changed' && !hasDocumentContent(initialBodyRef.current))) &&
    (title === undefined ||
      title === initialTitleRef.current ||
      (title.trim().length > 0 && title.length <= threadTitleCodeUnitLimit)) &&
    !draftHasMediaIssues(failure, body) &&
    !editIntent.current.unresolved &&
    !acknowledged;
  // A revision counter advances even on Undo. Describe the submitted content separately
  // from the conservative lifetime check that guards acknowledgement and departure.
  const changedAfterRequest = ownDraftContext
    ? uncertainChanged || snapshotPhase !== 'ready' || pendingUploads > 0
    : uncertainChanged || writingRevision.current !== request.current?.workingRevision;
  function draftStatus() {
    if (acknowledged) return m.thread_recovery_acknowledged();
    if (editIntent.current.unresolved)
      return changedAfterRequest ? m.own_drafts_editor_later() : m.own_drafts_editor_uncertain();
    return m.own_drafts_editor_unsaved();
  }
  const liveHostDirtyRef = useRef(false);
  function liveEditorHost() {
    return (
      editorRoot.current?.querySelector<HTMLElement>(
        '.ProseMirror[contenteditable="true"], [role="textbox"][contenteditable="true"]',
      ) ?? null
    );
  }
  function initialHostText() {
    return documentText(initialBodyRef.current).trim();
  }
  function hostText(host: HTMLElement) {
    return host.innerText.replace(/\u00a0/g, ' ').trim();
  }
  function noteLiveHostInput() {
    if (!lifetime.current()) return;
    liveHostDirtyRef.current = true;
  }
  function liveDraftDirty() {
    const host = liveEditorHost();
    if (host && hostText(host) !== initialHostText()) liveHostDirtyRef.current = true;
    if (
      interactive.dirty ||
      ownDraftContext?.publication?.changed ||
      selectionKey !== undefined ||
      titleRef.current !== initialTitleRef.current ||
      liveHostDirtyRef.current ||
      JSON.stringify(bodyRef.current) !== JSON.stringify(initialBodyRef.current) ||
      snapshotPhaseRef.current !== 'ready' ||
      pendingRef.current > 0 ||
      editIntent.current.unresolved
    )
      return true;
    return host !== null && hostText(host) !== initialHostText();
  }
  const departureSignature = JSON.stringify([
    title,
    bodyRef.current,
    selectionKey,
    interactive.presentation,
    interactive.dirty,
    ownDraftContext?.publication?.classification,
    revisionId,
    pendingRef.current,
    submitting,
    editIntent.current.unresolved,
    snapshotPhase,
  ]);
  const departure = useAuthoringDeparture(
    () =>
      lifetime.current() &&
      (liveDraftDirty() ||
        !editIntent.current.canPrepare(
          {
            title: titleRef.current ?? '',
            body: bodyRef.current,
            mediaIds: mediaIdsFromSources(imageSources(bodyRef.current)),
            ...attachment,
          },
          null,
          commandContext(commandAction),
        )),
    () => lifetime.current() && (submittingRef.current || editIntent.current.unresolved),
    departureSignature,
    () => discardAction.current(),
    () => lifetime.retire(),
  );
  const mediaUpload = useComposerUpload(containerId, ownedMediaIds, lifetime);
  const upload = mediaUpload.upload;
  const mediaCheck = useDraftMediaCheck(
    bodyRef,
    containerId,
    failure,
    ownedMediaIds,
    mediaUpload.copySources(),
    (media) => setFailure((current) => (current === failure ? currentMediaFailure(current, media) : current)),
    lifetime,
    () => openingLinks !== 'retired' && (inspectionAdmission?.current() ?? true) && pendingUploads === 0,
  );

  const inspection = useWritingInspection({
    signal: lifetime.controller.signal,
    binding: JSON.stringify([containerId, idempotencyKey, initialRevisionId, revisionId]),
    authority: inspectionAdmission?.authority ?? lifetime,
    current: () => lifetime.current() && (inspectionAdmission?.current() ?? true),
    revision: () => writingRevision.current,
    snapshot: () => ({ body: bodyRef.current, phase: snapshotPhaseRef.current }),
    title: () => titleRef.current ?? null,
    facts: () => ({
      pendingUploads: pendingRef.current,
      attachmentIssues: failure?.reason === 'media-unavailable' ? (failure.media ?? []) : [],
      refusal:
        failure && failure.reason !== 'unavailable' && failure.reason !== 'media-unavailable'
          ? postEditFailureText(failure)
          : uploadNotice,
      unknown: editIntent.current.unresolved,
      sending: submittingRef.current,
    }),
    editor: () =>
      editorRoot.current?.querySelector<HTMLElement>(
        '.ProseMirror[contenteditable="true"], [role="textbox"][contenteditable="true"]',
      ) ?? null,
  });

  function invalidateInspection() {
    writingRevision.current++;
    setInspectionRevision(writingRevision.current);
    inspection?.changed();
  }

  function snapshotPending() {
    if (!lifetime.current() || publishingSnapshot.current) return;
    if (inspectionAdmission?.current()) editing.touch();
    snapshotPhaseRef.current = 'pending';
    setSnapshotPhase('pending');
    invalidateInspection();
  }

  function snapshotFailed() {
    if (!lifetime.current()) return;
    snapshotPhaseRef.current = 'failed';
    setSnapshotPhase('failed');
    invalidateInspection();
  }

  function updateBody(next: DocumentSnapshot) {
    if (!lifetime.current()) return;
    publishingSnapshot.current = true;
    snapshotPhaseRef.current = 'ready';
    setSnapshotPhase('ready');
    liveHostDirtyRef.current = false;
    invalidateInspection();
    bodyRef.current = next;
    setBody(next);
    pruneCopiedImages(next);
    queueForeignImages(next);
    queueMicrotask(() => {
      publishingSnapshot.current = false;
    });
  }

  function updatePending() {
    if (!lifetime.current()) return;
    const count = editorPendingRef.current + foreignPendingRef.current;
    pendingRef.current = count;
    setPendingUploads(count);
  }

  function queueForeignImages(snapshot: DocumentSnapshot, explicitId?: string) {
    if (!lifetime.current()) return;
    const sources = imageSources(snapshot);
    if (sources.length > replyImageLimit) setUploadNotice(m.editor_image_limit());
    for (const source of sources.slice(0, replyImageLimit)) {
      const id = siteMediaId(source);
      if (explicitId && id !== explicitId) continue;
      if (
        id !== explicitId &&
        failure &&
        'media' in failure &&
        failure.media?.some((item) => item.id === id || item.id === source)
      )
        continue;
      if (!id || ownedMediaIds.current.has(source) || ownedMediaIds.current.has(id) || reuploading.current.has(source))
        continue;
      reuploading.current.set(source, Symbol(source));
      foreignPendingRef.current++;
      updatePending();
      startForeignImageUpload(source, id);
    }
  }

  function startForeignImageUpload(source: string, id: string) {
    const owner = lifetime.controller.signal;
    const attempt = reuploading.current.get(source);
    const current = () => lifetime.current(owner) && reuploading.current.get(source) === attempt;
    void (async () => {
      try {
        const uploaded = await mediaUpload.copy(source, id);
        if (!current()) return;
        const next = replaceImageSource(bodyRef.current, source, uploaded.src);
        invalidateInspection();
        bodyRef.current = next;
        setBody(next);
        setFailure((failure) => {
          if (failure?.reason !== 'media-unavailable') return failure;
          const media = (failure.media ?? []).filter((item) => item.id !== source && item.id !== id);
          return media.every((item) => item.state === 'available')
            ? null
            : { ...failure, media: [...media, { id: uploaded.src, state: 'available' }] };
        });
      } catch (error) {
        if (!current()) return;
        setFailure((failure) => ({
          ok: false,
          reason: 'media-unavailable',
          media: [
            ...(failure && 'media' in failure
              ? (failure.media ?? []).filter((item) => item.id !== source && item.id !== id)
              : []),
            {
              id,
              state: error instanceof UploadRefusal && error.reason === 'rejected' ? 'rejected' : 'unavailable',
            },
          ],
        }));
      } finally {
        if (current()) {
          reuploading.current.delete(source);
          foreignPendingRef.current--;
          updatePending();
        }
      }
    })();
  }

  function pruneCopiedImages(snapshot: DocumentSnapshot) {
    const sources = new Set(imageSources(snapshot));
    for (const source of new Set([...reuploading.current.keys(), ...mediaUpload.copySources()])) {
      if (sources.has(source)) continue;
      mediaUpload.removeCopy(source);
      if (reuploading.current.delete(source)) foreignPendingRef.current--;
    }
    updatePending();
  }

  function uploadAgain(id: string) {
    if (!lifetime.current()) return;
    const source = imageSources(bodyRef.current).find((item) => item === id || siteMediaId(item) === id);
    if (source) queueForeignImages(bodyRef.current, siteMediaId(source));
  }

  function removeIssueImage(id: string) {
    if (!lifetime.current()) return;
    const next = withoutImage(bodyRef.current, id);
    invalidateInspection();
    pruneCopiedImages(next);
    bodyRef.current = next;
    setBody(next);
    setFailure((current) =>
      current?.reason === 'media-unavailable'
        ? currentMediaFailure(current, current.media?.filter((item) => item.id !== id) ?? [])
        : current,
    );
  }

  function captureEditorInput(event: FormEvent<HTMLDivElement>) {
    if (!lifetime.current()) return;
    const target = event.target;
    if (
      !(target instanceof HTMLElement) ||
      !event.currentTarget.contains(target) ||
      target.getAttribute('contenteditable') !== 'true'
    )
      return;
    noteLiveHostInput();
    // Tiptap publishes the structured snapshot; only the pre-hydration fallback is plain text.
    if (target.classList.contains('ProseMirror')) return;
    const next = fromPlainText(target.innerText, bodyRef.current.profile);
    invalidateInspection();
    bodyRef.current = next;
    setBody(next);
  }

  async function submit(event?: FormEvent<HTMLFormElement>, retryOriginal = false) {
    event?.preventDefault();
    if (!lifetime.current() || submittingRef.current || request.current?.acknowledged || openingLinks === 'retired')
      return;
    let delivery = request.current;
    if (retryOriginal) {
      if (!editIntent.current.unresolved || !delivery || !editIntent.current.original()) return;
    } else {
      if (editIntent.current.unresolved || snapshotPhaseRef.current !== 'ready' || pendingRef.current > 0 || !ready)
        return;
      if (!hasOpeningChange(titleRef.current, bodyRef.current)) return;
      if (interactive.active && (titleRef.current !== title || bodyRef.current !== body)) return;
      const sources = imageSources(bodyRef.current);
      if (sources.length > replyImageLimit) {
        setUploadNotice(m.editor_image_limit());
        return;
      }
      const draft = {
        title: titleRef.current ?? '',
        body: bodyRef.current,
        mediaIds: mediaIdsFromSources(sources),
        ...attachment,
      };
      const submitter = (event?.nativeEvent as SubmitEvent | undefined)?.submitter;
      const action = submitter instanceof HTMLButtonElement && submitter.value === 'publish' ? 'publish' : 'save';
      if (action === 'save' && ownDraftContext && !interactive.canSave) return;
      if (
        action === 'publish' &&
        (!interactive.canPublish || !allowPublish || ownDraftContext?.publication?.ready === false)
      )
        return;
      const sender = action === 'publish' ? onPublish : onSubmit;
      if (!sender || !editIntent.current.canPrepare(draft, null, commandContext(action))) return;
      const command = editIntent.current.prepare(draft, null, commandContext(action));
      const submittedTitle = titleRef.current === initialTitleRef.current ? undefined : command.title;
      const input = {
        body: command.body,
        ...(submittedTitle === undefined ? {} : { title: submittedTitle }),
        revisionId,
        idempotencyKey: command.idempotencyKey,
        mediaIds: command.mediaIds,
        ...(command.presentation === undefined ? {} : { presentation: command.presentation }),
        ...(command.licence ? { licence: command.licence } : {}),
      };
      delivery = {
        send: () => sender(input),
        recheckClassification:
          action === 'publish' && ownDraftContext?.publication?.classification
            ? ownDraftContext.publication.recheck
            : undefined,
        finish: submittedTitle === undefined ? onSuccess : (post) => onSuccess(post, submittedTitle),
        workingRevision: writingRevision.current,
        credential: sessionCsrfToken(),
        locale,
        action,
        target: containerId,
        destination: ownDraftContext?.previewContext || destination || initialTitle || replyParentExcerpt(initialBody),
        revisionId,
      };
      request.current = delivery;
      setCommandAction(action);
    }
    if (!delivery || delivery.credential !== sessionCsrfToken() || delivery.locale !== getLocale()) return;
    const original = delivery;
    submittingRef.current = true;
    editing.stop();
    editIntent.current.settle(false);
    setSubmitting(true);
    setFailure(null);
    const owner = lifetime.controller.signal;
    const current = () =>
      lifetime.current(owner) && original.credential === sessionCsrfToken() && original.locale === getLocale();
    try {
      let result: { ok: true; post: RevisedPost } | EditFailure;
      try {
        result = await original.send();
      } catch {
        if (!current()) return;
        editIntent.current.settle(false);
        setFailure({ ok: false, reason: 'unavailable' });
        return;
      }
      if (!current()) return;
      if (!result.ok) {
        editIntent.current.settle(result.reason !== 'unavailable');
        if (result.reason !== 'unavailable') request.current = null;
        if (result.reason !== 'stale' && result.recheckClassification && (await original.recheckClassification?.()))
          return;
        if (!current()) return;
        setFailure({
          ...result,
          ...(result.reason === 'media-unavailable'
            ? { media: mediaAfterRefusal(result.media ?? [], bodyRef.current, ownedMediaIds.current) }
            : {}),
        });
        return;
      }
      editIntent.current.settle(true);
      const acceptedPost = result.post;
      const submitted = editIntent.current.original()!;
      const submittedBody = submitted.body;
      const complete = () => {
        if (!current() || request.current !== original) return;
        request.current = null;
        setAcknowledged(null);
        pruneCopiedImages(submittedBody);
        mediaUpload.retire();
        setEditorGeneration((generation) => generation + 1);
        editorPendingRef.current = 0;
        updatePending();
        initialBodyRef.current = submittedBody;
        bodyRef.current = submittedBody;
        if (initialTitleRef.current !== undefined) {
          initialTitleRef.current = submitted.title;
          titleRef.current = submitted.title;
          setTitle(submitted.title);
        }
        liveHostDirtyRef.current = false;
        setBody(submittedBody);
        snapshotPhaseRef.current = 'ready';
        setSnapshotPhase('ready');
        setFailure(null);
        setUploadNotice(null);
        editIntent.current.reset(crypto.randomUUID());
        departure.release();
        original.finish(acceptedPost);
      };
      if (
        writingRevision.current !== original.workingRevision ||
        snapshotPhaseRef.current !== 'ready' ||
        pendingRef.current > 0
      ) {
        original.acknowledged = true;
        setAcknowledged({ complete });
        return;
      }
      complete();
    } finally {
      if (current()) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  function replaceWithCurrent(current: CurrentPost) {
    if (
      !lifetime.current() ||
      submittingRef.current ||
      editIntent.current.unresolved ||
      failure?.reason !== 'stale' ||
      failure.currentPost !== current ||
      current.availability !== 'available' ||
      current.body === null
    )
      return;
    if (onRevisionReplacement) {
      onRevisionReplacement();
      return;
    }
    // The delivered revision owns its media; no discarded upload may rewrite it later.
    for (const source of new Set([...reuploading.current.keys(), ...mediaUpload.copySources()]))
      mediaUpload.removeCopy(source);
    reuploading.current.clear();
    foreignPendingRef.current = 0;
    editorPendingRef.current = 0;
    updatePending();
    initialBodyRef.current = current.body;
    if (initialTitleRef.current !== undefined) {
      // The exact Post read alone cannot supply its current discussion title.
      initialTitleRef.current = failure.currentTitle;
      titleRef.current = failure.currentTitle;
      setTitle(failure.currentTitle);
    }
    snapshotPhaseRef.current = 'ready';
    setSnapshotPhase('ready');
    invalidateInspection();
    bodyRef.current = current.body;
    setBody(current.body);
    ownedMediaIds.current = new Set(current.mediaIds);
    setRevisionId(current.revisionId);
    interactive.reset(current.presentation);
    editIntent.current.reset(crypto.randomUUID());
    setFailure(null);
    setUploadNotice(null);
  }

  function handleUploadState(state: UploadState, count: number, attachments?: number) {
    if (!lifetime.current()) return;
    // Every admitted occurrence, including a failed one, must be resolved or deliberately removed.
    const next = attachments ?? (state === 'failed' ? Math.max(1, count) : count);
    if (next !== editorPendingRef.current) writingRevision.current++;
    editorPendingRef.current = next;
    updatePending();
  }

  if (!lifetime.current())
    return (
      <p className="min-w-0 [overflow-wrap:anywhere]" role="alert">
        {m.thread_authoring_session_changed()}
      </p>
    );

  const revisionActions = (
    <ActionBar
      label={bodyLabel}
      className={
        ownDraftContext
          ? 'grid w-full grid-cols-2 items-stretch gap-2 wrap-anywhere sm:flex sm:justify-end'
          : 'w-full justify-end gap-2 wrap-anywhere'
      }
    >
      {mediaUpload.review}
      {inspection ? (
        <WritingInspectionToolbar inspection={inspection} compact={ownDraftContext ? false : 'narrow'} />
      ) : null}
      <Button
        type="submit"
        name="own-draft-action"
        value="save"
        variant={ownDraftContext && allowPublish ? 'outline' : 'default'}
        className={cn(authoringActionClassName, 'flex-1 sm:flex-none')}
        disabled={!ready || (!!ownDraftContext && !interactive.canSave) || submitting || pendingUploads > 0}
      >
        {submitting ? <Spinner aria-hidden="true" role="presentation" /> : null}
        {submitLabel ?? m.thread_edit_save()}
      </Button>
      {allowPublish ? (
        <Button
          type="submit"
          name="own-draft-action"
          value="publish"
          className={cn(authoringActionClassName, 'flex-1 sm:flex-none')}
          disabled={
            !ready ||
            !interactive.canPublish ||
            submitting ||
            pendingUploads > 0 ||
            ownDraftContext?.publication?.ready === false
          }
        >
          {m.own_drafts_publish()}
        </Button>
      ) : null}
      <Button
        type="button"
        variant={ownDraftContext ? 'ghost' : 'outline'}
        className={cn(authoringActionClassName, 'flex-1 sm:flex-none')}
        disabled={submitting}
        onClick={() => {
          discardAction.current = onCancel;
          departure.requestDiscard(onCancel);
        }}
      >
        {m.thread_edit_cancel()}
      </Button>
    </ActionBar>
  );
  return (
    <div
      ref={editorRoot}
      className="min-w-0 space-y-4 [overflow-wrap:anywhere]"
      onBeforeInputCapture={(event) => {
        if (
          event.target instanceof HTMLElement &&
          event.currentTarget.contains(event.target) &&
          event.target.closest('[contenteditable="true"]')
        )
          noteLiveHostInput();
      }}
      onInputCapture={captureEditorInput}
      onKeyDown={(event) => {
        // Nested editor tools get the first chance to dismiss themselves.
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229 ||
          submittingRef.current
        )
          return;
        const target = event.target;
        if (
          target instanceof HTMLElement &&
          (target.closest('[data-slot="editor-mention"]') ||
            // Portal events can bubble through the composer even when the dialog lives outside its DOM.
            target.closest('[role="alertdialog"][data-open], [role="dialog"][data-open]') ||
            (target.closest('[role="combobox"][aria-expanded="true"]') &&
              event.currentTarget.querySelector('[data-slot="editor-mention"]')))
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        discardAction.current = onCancel;
        departure.requestDiscard(onCancel);
      }}
    >
      {ownDraftContext ? (
        <p role="status" className="border-s-2 border-foreground ps-3 text-sm font-medium">
          {draftStatus()}
        </p>
      ) : null}
      {foreignPendingRef.current > 0 ? (
        <p
          className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]"
          role="status"
          aria-label={m.editor_uploading()}
        >
          {m.editor_uploading()}
        </p>
      ) : null}
      <form className="min-w-0 space-y-4 [overflow-wrap:anywhere]" onSubmit={submit}>
        {title === undefined ? null : (
          <div className="min-w-0 space-y-2">
            <Label htmlFor={titleId}>{m.thread_title_label()}</Label>
            <Input
              id={titleId}
              value={title}
              maxLength={threadTitleCodeUnitLimit}
              autoComplete="off"
              onChange={(event) => {
                if (!lifetime.current()) return;
                const next = event.currentTarget.value;
                if (inspectionAdmission?.current()) editing.touch();
                titleRef.current = next;
                setTitle(next);
                invalidateInspection();
              }}
            />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{bodyLabel}</p>
          {reviewScope && !selectionLocked && (
            <ReviewSources
              scope={reviewScope}
              disabled={snapshotPhase !== 'ready' || pendingUploads > 0}
              reveal={(position) =>
                lifetime.current() && (inspectionAdmission?.current() ?? true) && !!revealCaret.current?.(position)
              }
              body={body}
              current={() =>
                lifetime.current() &&
                (inspectionAdmission?.current() ?? true) &&
                !submittingRef.current &&
                !pendingRef.current &&
                snapshotPhaseRef.current === 'ready' &&
                body === bodyRef.current
              }
              append={(blocks) => !!appendBlocks.current?.(body, blocks)}
            />
          )}
        </div>
        {snapshotPhase !== 'failed' && renderBodyPreview?.(body)}
        {allowPublish && ownDraftContext?.publication?.control ? (
          <fieldset className="min-w-0" disabled={selectionLocked} inert={selectionLocked}>
            {ownDraftContext.publication.control}
          </fieldset>
        ) : null}
        <RichTextEditor
          key={JSON.stringify([revisionId, editorGeneration])}
          appendBlocksRef={appendBlocks}
          editPositionRef={revealCaret}
          fallback={<p role="status">{m.curation_loading_editor()}</p>}
          value={body}
          onChange={updateBody}
          onSnapshotPending={snapshotPending}
          onSnapshotError={snapshotFailed}
          label={bodyLabel}
          labels={labels}
          lookupMention={lookupPostMention}
          className="thread-post-editor"
          upload={upload}
          renderUpload={mediaUpload.renderUpload}
          onUploadState={handleUploadState}
          actions={interactive.visible ? null : revisionActions}
        />
        {interactive.control}
        {interactive.visible && revisionActions}
        {failure ? (
          <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]" role="alert">
            {(!('media' in failure) || !failure.media?.some((image) => image.state !== 'available')) && (
              <p>{postEditFailureText(failure)}</p>
            )}
            {mediaIssueList(
              'media' in failure ? failure.media : undefined,
              bodyRef.current,
              mediaCheck.check,
              uploadAgain,
              removeIssueImage,
              mediaCheck,
            )}
          </div>
        ) : null}
        <EditConflictRecovery
          interactiveDraft={
            interactive.active && interactive.presentation === undefined ? {} : interactive.presentation
          }
          current={failure?.reason === 'stale' && !editIntent.current.unresolved ? failure.currentPost : undefined}
          presentation={{
            body,
            revision: inspectionRevision,
            authority: inspectionAdmission?.authority ?? lifetime,
            signal: lifetime.controller.signal,
            inspectable: snapshotPhase === 'ready' && (inspectionAdmission?.current() ?? true),
            read: () =>
              lifetime.current() &&
              (inspectionAdmission?.current() ?? true) &&
              !submittingRef.current &&
              !editIntent.current.unresolved
                ? { body: bodyRef.current, revision: writingRevision.current }
                : null,
          }}
          onReplace={replaceWithCurrent}
          returningFocus={() => editorRoot.current?.querySelector<HTMLElement>('[role="textbox"]') ?? null}
        />
        {uploadNotice ? (
          <p className="min-w-0 text-sm [overflow-wrap:anywhere]" role="alert">
            {uploadNotice}
          </p>
        ) : null}
        {request.current && editIntent.current.original() && (editIntent.current.unresolved || acknowledged) ? (
          <WritingRequestRecovery
            command={editIntent.current.original()!}
            request={request.current}
            changed={changedAfterRequest}
            submitting={submitting}
            acknowledged={Boolean(acknowledged)}
            retryAllowed={openingLinks !== 'retired'}
            onRetry={() => void submit(undefined, true)}
            onComplete={() => {
              if (!lifetime.current() || !acknowledged) return;
              discardAction.current = acknowledged.complete;
              departure.requestDiscard();
            }}
            onKeepEditing={() => {
              if (lifetime.current()) liveEditorHost()?.focus();
            }}
          />
        ) : null}
      </form>
      {inspection ? (
        <WritingInspectionControls
          inspection={inspection}
          context={
            <p>
              <bdi>
                {ownDraftContext?.previewContext ||
                  destination ||
                  initialTitle ||
                  replyParentExcerpt(initialBody) ||
                  m.thread_inspection_context()}
              </bdi>
            </p>
          }
        />
      ) : null}
      {ownDraftContext ? (
        <DraftDetails
          subjectIds={ownDraftContext.subjectIds}
          postId={ownDraftContext.postId}
          threadId={ownDraftContext.threadId}
          revisionId={initialRevisionId}
          locale={locale}
        />
      ) : null}
    </div>
  );
}

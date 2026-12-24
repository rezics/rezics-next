import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import type { CommunityDisplayContext } from '../features/pages/subject-community';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { ExactRevisionCaller, readExactRevisionVisit, type ExactRevisionVisit } from './exact-revision-caller';
import { readExactRevision } from './exact-revision-read';
import { RevisionArticle } from './exact-revision-view';
import { historicalReaderSource } from './historical-reader-provenance';
import { isPublicationScopeId, type SubjectPublicationScope } from './publication-scope';
import {
  readReviewSummary,
  changeReviewSummary,
  type SummaryChange,
  type SummarySelection,
} from './review-summary-actions';
import { SubjectPostArticle } from './subject-post-article';

type Props = { context: CommunityDisplayContext; headingLevel: 2 | 3; onSettled: () => void };
type Scope = SubjectPublicationScope & { viewerId: string | null };
type Loaded = { selection: SummarySelection; visit?: ExactRevisionVisit };
type Candidate = { postId: string; threadId?: string } | { threadId: string };

// Accept ordinary copied Post links and recorded citations. The preview always resolves today's text.
function candidateLink(raw: string): Candidate | undefined {
  try {
    const url = new URL(raw.trim(), location.origin);
    if (url.origin !== location.origin || url.username || url.password) return;
    const [, locale, kind, id, part, revision, ...rest] = url.pathname.split('/');
    if (!locales.some((value) => value === locale) || !isPublicationScopeId(id) || rest.length) return;
    if (kind === 'posts' && part === 'revisions' && isPublicationScopeId(revision)) return { postId: id };
    if (kind !== 'threads' || revision !== undefined) return;
    const postId = url.searchParams.get('post');
    // The address bar names the opening Post only when there is no reply or page target.
    if (postId === null && !url.hash && !url.searchParams.has('cursor')) return { threadId: id };
    if (
      isPublicationScopeId(postId) &&
      url.searchParams.getAll('post').length === 1 &&
      (!url.hash || url.hash === '#post-' + postId)
    )
      return { postId, threadId: id };
  } catch {
    return;
  }
}

async function load(
  client: QueryClient,
  scope: Scope,
  signal: AbortSignal,
  preview?: Candidate,
): Promise<Loaded | null> {
  const data = !preview
    ? scope
    : 'postId' in preview
      ? { ...scope, previewPostId: preview.postId }
      : { ...scope, openingThreadId: preview.threadId };
  const selection = await readReviewSummary({ data, signal });
  if (!selection) return null;
  const identity = selection.article;
  if (!identity) return preview ? null : { selection };
  const locale = getLocale();
  const credentialMode = scope.viewerId ? 'session' : 'anonymous';
  const visit = await readExactRevisionVisit(client, identity, locale, credentialMode, (binding) =>
    readExactRevision({ data: { ...identity, locale, credentialMode, binding }, signal }),
  );
  // A historic revision can remain readable after a replacement, withdrawal or newer publication.
  const current = await readReviewSummary({
    data: preview ? { ...scope, previewPostId: identity.postId } : scope,
    signal,
  });
  if (
    !current ||
    current.article?.postId !== identity.postId ||
    current.article.revisionId !== identity.revisionId ||
    current.management?.selectionId !== selection.management?.selectionId
  )
    return null;
  const page = visit.page;
  if (
    page.state !== 'ready' ||
    page.revision.id !== identity.postId ||
    page.revision.revisionId !== identity.revisionId ||
    page.revision.visibility !== 'published' ||
    page.thread.differentHead ||
    page.thread.placeId !== scope.placeId ||
    !page.revision.subjectIds.includes(scope.subjectId) ||
    (preview?.threadId && page.thread.id !== preview.threadId)
  )
    return preview ? null : { selection: current };
  return { selection: current, visit };
}

export default function ReviewSummary({ context, ...props }: Props) {
  const session = useSession();
  const source = historicalReaderSource(useQueryClient());
  const generation = useSyncExternalStore(source.subscribe, source.revision, source.revision);
  if (session.state !== 'signed-in' && session.state !== 'signed-out') return null;
  const viewerId = session.state === 'signed-in' ? session.subject : null;
  if (viewerId === undefined || (session.state === 'signed-in' && !viewerId)) return null;
  const scope = { subjectId: context.subjectId, placeId: context.place.id, viewerId };
  return (
    <Selection
      key={JSON.stringify([scope, generation, getLocale()])}
      {...props}
      context={context}
      scope={scope}
      csrf={session.csrfToken}
    />
  );
}

function Selection({ scope, context, headingLevel, onSettled, csrf }: Props & { scope: Scope; csrf: string | null }) {
  const client = useQueryClient();
  const [loaded, setLoaded] = useState<Loaded | null>();
  const [preview, setPreview] = useState<Loaded>();
  const [edit, setEdit] = useState<'choose' | 'clear'>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState<SummaryChange>();
  const [fatal, setFatal] = useState<unknown>();
  const [refresh, setRefresh] = useState(0);
  const link = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const previewStart = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  const active = useRef<AbortController>(undefined);
  const settled = useEffectEvent(onSettled);
  const management = loaded?.selection.management;
  const place = context.place.kind === 'realm' ? context.place.title : m.board_directory_global();
  useEffect(() => {
    const request = new AbortController();
    active.current = request;
    void load(client, scope, request.signal).then(
      (result) => {
        if (!request.signal.aborted) setLoaded(result);
      },
      (error) => {
        if (request.signal.aborted) return;
        if (isPlatformClosedError(error)) setFatal(error);
        else setLoaded(null);
      },
    );
    return () => request.abort();
  }, [client, scope.subjectId, scope.placeId, scope.viewerId, refresh]);
  useEffect(() => {
    if (loaded === undefined) return;
    settled();
    if (restore.current) {
      restore.current = false;
      trigger.current?.focus();
    }
  }, [loaded]);
  useEffect(() => {
    if (preview) {
      previewStart.current?.focus({ preventScroll: true });
      previewStart.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    } else if (edit === 'clear') confirm.current?.focus();
    else if (edit) link.current?.focus();
  }, [edit, preview]);
  if (fatal) throw fatal;

  function close() {
    setPreview(undefined);
    setEdit(undefined);
    setMessage('');
    trigger.current?.focus();
  }

  function reload(message = '') {
    setMessage(message);
    setLoaded(undefined);
    setEdit(undefined);
    setPreview(undefined);
    setRetry(undefined);
    restore.current = true;
    setRefresh((value) => value + 1);
  }

  async function inspect() {
    const request = active.current;
    if (pending || !management || !request || request.signal.aborted) return;
    const next = candidateLink(link.current?.value ?? '');
    setMessage('');
    setPending(true);
    try {
      const result = next && (await load(client, scope, request.signal, next));
      if (request.signal.aborted) return;
      if (result && result.selection.management?.selectionId !== management.selectionId) {
        reload(m.subject_summary_changed());
      } else if (!result) {
        setMessage(m.subject_summary_invalid());
        link.current?.focus();
      } else setPreview(result);
    } catch (error) {
      if (isPlatformClosedError(error)) setFatal(error);
      else setMessage(m.subject_summary_invalid());
    } finally {
      setPending(false);
    }
  }

  async function change() {
    const request = active.current;
    if (!management || !scope.viewerId || !csrf || pending || !request || request.signal.aborted) return;
    const article = edit === 'clear' ? null : preview?.selection.article;
    if (article === undefined || (article === null && !management.canClear)) return;
    const intent = retry ?? {
      ...scope,
      viewerId: scope.viewerId,
      expectedSelectionId: management.selectionId,
      article,
      idempotencyKey: crypto.randomUUID(),
    };
    setPending(true);
    setMessage('');
    try {
      const result = await changeReviewSummary({
        data: intent,
        headers: { 'X-CSRF-Token': csrf },
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (result === 'unknown') {
        setRetry(intent);
        setMessage(m.subject_summary_uncertain());
        return;
      }
      reload(result === 'changed' ? '' : m.subject_summary_changed());
    } catch (error) {
      if (isPlatformClosedError(error)) setFatal(error);
      else {
        setRetry(intent);
        setMessage(m.subject_summary_uncertain());
      }
    } finally {
      setPending(false);
    }
  }

  function renderArticle(value: Loaded | undefined, candidate = false) {
    const identity = value?.selection.article;
    const visit = value?.visit;
    if (!identity || !visit) return null;
    return (
      <ExactRevisionCaller
        visit={visit}
        identity={identity}
        credentialMode={scope.viewerId ? 'session' : 'anonymous'}
        locale={getLocale()}
        loading={false}
        onRetry={() => reload()}
        render={(page, current) => {
          if (page.state !== 'ready') return null;
          const article = { page, identity, readingIdentity: visit, isReadingCurrent: current };
          return candidate ? (
            <RevisionArticle {...article} />
          ) : (
            <SubjectPostArticle
              placement={{ kind: 'review-summary' }}
              {...article}
              headingLevel={headingLevel}
              translate
            />
          );
        }}
      />
    );
  }

  return (
    <>
      {renderArticle(loaded)}
      {management && scope.viewerId && csrf && (
        <div className="max-w-prose text-sm" data-slot="review-summary-management">
          <Button
            type="button"
            variant="link"
            className="ui-control px-0"
            ref={trigger}
            aria-expanded={!!edit}
            disabled={pending || !!retry}
            onClick={() => {
              if (edit) close();
              else {
                setMessage('');
                setEdit('choose');
              }
            }}
          >
            {management.canClear ? m.subject_summary_manage() : m.subject_summary_choose()}
          </Button>
          {edit && (
            <div
              className="space-y-3 py-2"
              aria-busy={pending}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !pending && !retry) {
                  event.preventDefault();
                  close();
                }
              }}
            >
              {edit === 'clear' ? (
                <p>{m.subject_summary_clear_hint({ place })}</p>
              ) : (
                <>
                  <p>{m.subject_summary_hint({ place })}</p>
                  {preview ? (
                    <div
                      className="scroll-mt-20 space-y-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                      role="group"
                      aria-label={m.subject_summary_preview()}
                      ref={previewStart}
                      tabIndex={-1}
                    >
                      {renderArticle(preview, true)}
                    </div>
                  ) : (
                    <label className="block space-y-1 font-medium">
                      {m.subject_summary_link()}
                      <Input
                        type="url"
                        ref={link}
                        dir="ltr"
                        required
                        readOnly={pending}
                        autoComplete="off"
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            void inspect();
                          }
                        }}
                      />
                    </label>
                  )}
                </>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  ref={confirm}
                  type="button"
                  disabled={pending}
                  className="ui-control"
                  onClick={() => (preview || edit === 'clear' ? void change() : void inspect())}
                >
                  {retry
                    ? m.subject_section_retry()
                    : edit === 'clear'
                      ? m.subject_summary_clear()
                      : preview
                        ? m.subject_summary_follow()
                        : m.subject_summary_preview()}
                </Button>
                {management.canClear && !preview && edit === 'choose' && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    disabled={pending}
                    onClick={() => {
                      setMessage('');
                      setEdit('clear');
                    }}
                  >
                    {m.subject_summary_clear()}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control"
                  disabled={pending}
                  onClick={() => (retry ? reload() : close())}
                >
                  {retry ? m.subject_summary_reload() : m.action_cancel()}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      {message && (
        <p className="max-w-prose text-sm" role="status">
          {message}
        </p>
      )}
    </>
  );
}

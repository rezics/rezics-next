import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ExternalLinkIcon, ReplyIcon } from 'lucide-react';
import { useCallback, useId, useRef, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { PageAuthor, PageAuthors } from '../identity/read';
import { accountHref } from '../subject/subject-href';
import { bylineIdentity } from './byline';
import { BylinePortrait } from './byline-portrait';
import { exactRevisionHref } from './exact-revision-href';
import { replyParentExcerpt } from './reply-parent-excerpt';
import type { ReplyParentResult } from './reply-parent-read';
import { threadLocation } from './thread-href';
import type { ThreadPost } from './thread-page';
import { useReplyParentNavigation } from './conversation-branches';

export type ReplyParents = ReadonlyMap<
  string,
  Pick<ThreadPost, 'id' | 'availability'> & {
    authorId?: string;
    publishedByDelegate?: true;
    body?: ThreadPost['body'];
    revisionId?: string;
  }
>;

type ParentView = { open: boolean; result: { state: 'idle' | 'loading' } | ReplyParentResult };
const idle: ParentView = { open: false, result: { state: 'idle' } };

/** One reading scope, shared by rows that reference the same parent. No reads during rendering. */
export class ReplyParentReader {
  private views = new Map<string, ParentView>();
  private pending = new Map<string, Promise<void>>();
  private listeners = new Map<string, Set<() => void>>();
  private generation = 0;
  private active = true;
  private retired = false;
  private managed = false;
  constructor(
    readonly threadId: string,
    private read: (parentId: string) => Promise<ReplyParentResult>,
    private scopeCurrent: () => boolean = () => true,
  ) {}
  /** A failed scope comparison is permanent, including an observed away/back transition. */
  current = () => {
    if (!this.retired && !this.scopeCurrent()) this.dispose();
    return this.active && !this.retired;
  };
  get = (parentId: string): ParentView => (this.current() ? (this.views.get(parentId) ?? idle) : idle);
  subscribe = (parentId: string, listener: () => void) => {
    const listeners = this.listeners.get(parentId) ?? new Set<() => void>();
    this.listeners.set(parentId, listeners);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size && this.listeners.get(parentId) === listeners) {
        this.listeners.delete(parentId);
        this.views.delete(parentId);
        this.pending.delete(parentId);
      }
    };
  };
  private set(parentId: string, view: ParentView) {
    this.views.set(parentId, view);
    for (const listener of this.listeners.get(parentId) ?? []) listener();
  }
  activate() {
    if (!this.retired && !this.managed) this.active = true;
    this.current();
  }
  private disconnect() {
    this.active = false;
    this.generation++;
    this.views.clear();
    this.pending.clear();
    for (const listeners of this.listeners.values()) for (const listener of listeners) listener();
  }
  /** Effect replay may reconnect, but never lends the previous connection's work to it. */
  connect() {
    this.managed = true;
    if (!this.retired) this.active = true;
    this.current();
    return () => this.disconnect();
  }
  dispose() {
    if (this.retired) return;
    this.retired = true;
    this.disconnect();
  }
  toggle(parentId: string) {
    if (!this.current()) return;
    const view = this.get(parentId);
    if (view.open) {
      this.set(parentId, idle);
      return;
    }
    if (this.pending.has(parentId)) {
      this.set(parentId, { open: true, result: { state: 'loading' } });
      return;
    }
    // An explicit reopening must not redisclose an old point read after moderation or an edit.
    void this.load(parentId);
  }
  load(parentId: string): Promise<void> {
    if (!this.current()) return Promise.resolve();
    const pending = this.pending.get(parentId);
    if (pending) return pending;
    const generation = this.generation;
    const ownsRequest = (): boolean =>
      this.current() && generation === this.generation && this.pending.get(parentId) === request;
    const request: Promise<void> = Promise.resolve()
      .then(() => (ownsRequest() ? this.read(parentId) : undefined))
      .then(
        (result) => {
          if (!ownsRequest() || !result) return;
          // Keep the selected address exact even if a reader returns an unrelated response.
          const admitted =
            result.state === 'available' && (result.id !== parentId || result.threadId !== this.threadId)
              ? { state: 'unavailable' as const }
              : result;
          this.set(parentId, this.get(parentId).open ? { open: true, result: admitted } : idle);
        },
        () => {
          if (ownsRequest())
            this.set(parentId, this.get(parentId).open ? { open: true, result: { state: 'unavailable' } } : idle);
        },
      )
      .finally(() => {
        if (this.pending.get(parentId) === request) this.pending.delete(parentId);
      });
    this.pending.set(parentId, request);
    this.set(parentId, { open: true, result: { state: 'loading' } });
    return request;
  }
}

/** Uses the page-native identity summary, without thumbnails or profile reads. */
function ParentAuthor({
  author,
  peers,
  link = true,
}: {
  author: PageAuthor | undefined;
  peers?: PageAuthors;
  link?: boolean;
}) {
  if (author?.state === 'deleted')
    return (
      <span>{author.kind === 'organization' ? m.thread_author_deleted_organization() : m.thread_author_deleted()}</span>
    );
  const identity = bylineIdentity(author, peers);
  const name = identity?.sharedName ? identity.secondaryHandle : (identity?.name ?? m.thread_author_unknown());
  return link && identity?.handle ? (
    <a
      href={accountHref(getLocale(), identity.handle)}
      className="min-w-0 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {name}
    </a>
  ) : (
    <span>{name}</span>
  );
}

function ParentPreviewLink({ href, label, hint }: { href: string; label: string; hint: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={hint}
      aria-description={hint}
      className="inline-flex ui-control-sm max-w-full items-center gap-1 rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {label}
      <ExternalLinkIcon aria-hidden="true" className="size-4 shrink-0" />
    </a>
  );
}

function ParentRevisionLink({ postId, revisionId }: { postId: string; revisionId: string }) {
  return (
    <ParentPreviewLink
      href={exactRevisionHref({ postId, revisionId }, getLocale())}
      label={m.exact_revision_heading()}
      hint={m.revision_history_new_tab()}
    />
  );
}

/** A relationship summary uses only the current page's disclosed identities and documents. */
export function ReplyContext({
  parentId,
  parents,
  authors,
  reader,
  composerTarget = false,
  docked = false,
}: {
  parentId: string | null;
  parents: ReplyParents;
  authors?: PageAuthors;
  reader?: ReplyParentReader | undefined;
  composerTarget?: boolean;
  docked?: boolean;
}) {
  const navigation = useReplyParentNavigation();
  if (parentId === null) return null;
  const candidate = parents.get(parentId);
  const parent = candidate?.id === parentId ? candidate : undefined;
  const label =
    parent?.availability === 'erased'
      ? m.thread_reply_parent_deleted()
      : parent?.availability === 'withheld'
        ? m.thread_reply_parent_unavailable()
        : m.thread_reply_parent();
  const disclosed = parent?.availability === 'available' && parent.body && authors !== undefined;
  const excerpt = disclosed ? replyParentExcerpt(parent.body!) : '';
  if (parent && disclosed && docked) {
    const author = parent.authorId ? authors?.[parent.authorId] : undefined;
    return (
      <a
        data-slot="reply-context"
        href={`#post-${parent.id}`}
        title={excerpt || label}
        className="block min-w-0 rounded-sm text-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span className="flex min-w-0 items-start gap-1.5">
          <span aria-hidden className="shrink-0">
            <BylinePortrait size="sm" author={author} />
          </span>
          <span className="min-w-0 wrap-anywhere">
            <span className="text-muted-foreground">{m.conversation_reply()}</span>{' '}
            <bdi className="font-semibold">
              <ParentAuthor author={author} peers={authors} link={false} />
            </bdi>
          </span>
        </span>
        {parent.publishedByDelegate && (
          <span className="block text-xs text-muted-foreground">{m.publishing_byline()}</span>
        )}
        {excerpt && <bdi className="block truncate text-xs text-muted-foreground">{excerpt}</bdi>}
      </a>
    );
  }
  if (parent && disclosed && !composerTarget) {
    const author = parent.authorId ? authors?.[parent.authorId] : undefined;
    return (
      <div data-slot="reply-context" className="flex min-w-0 items-center text-xs text-muted-foreground">
        <a
          href={`#post-${parent.id}`}
          title={excerpt || label}
          className="ui-touch-target inline-flex min-h-6 min-w-0 max-w-full flex-wrap items-center gap-x-1.5 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ReplyIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="sr-only">{label}</span>
          <span className="min-w-0 max-w-full shrink-0 wrap-anywhere font-medium text-primary">
            <ParentAuthor author={author} peers={authors} link={false} />
            {parent.publishedByDelegate && <> · {m.publishing_byline()}</>}
          </span>
          {excerpt ? <bdi className="truncate">{excerpt}</bdi> : null}
        </a>
      </div>
    );
  }
  return (
    <div
      data-slot="reply-context"
      className="mb-3 min-w-0 space-y-2 text-sm text-muted-foreground [overflow-wrap:anywhere]"
    >
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <ReplyIcon aria-hidden="true" className="size-4 shrink-0 self-center" />
        {parent ? (
          <a
            href={`#post-${parent.id}`}
            className="inline-flex min-w-0 items-center rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {label}
          </a>
        ) : (
          <span>{label}</span>
        )}
        {disclosed && parent.publishedByDelegate && <span>{m.publishing_byline()}</span>}
        {disclosed ? (
          <ParentAuthor
            peers={authors}
            author={parent.authorId ? authors?.[parent.authorId] : undefined}
            link={!composerTarget}
          />
        ) : null}
      </p>
      {excerpt ? <p className="line-clamp-2 [overflow-wrap:anywhere]">{excerpt}</p> : null}
      {composerTarget && disclosed && parent?.revisionId ? (
        <ParentRevisionLink postId={parent.id} revisionId={parent.revisionId} />
      ) : null}
      {!parent && navigation ? (
        <a
          href={navigation.exactHref(parentId)}
          className={buttonVariants({
            variant: 'link',
            size: 'sm',
            className: 'ui-control-sm',
          })}
        >
          {m.thread_branch_parent_destination()}
        </a>
      ) : null}
      {!parent && reader ? <OffPageParent key={parentId} parentId={parentId} reader={reader} /> : null}
    </div>
  );
}

function OffPageParent({ parentId, reader }: { parentId: string; reader: ReplyParentReader }) {
  const regionId = `reply-parent-${useId().replaceAll(':', '')}`;
  const disclosure = useRef<HTMLButtonElement>(null);
  const subscribe = useCallback((listener: () => void) => reader.subscribe(parentId, listener), [reader, parentId]);
  const view = useSyncExternalStore(
    subscribe,
    () => reader.get(parentId),
    () => reader.get(parentId),
  );
  const { result, open } = view;
  return (
    <>
      <Button
        ref={disclosure}
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm flex w-full justify-start text-left leading-snug"
        aria-expanded={open}
        aria-description={m.thread_reply_parent()}
        aria-controls={regionId}
        onClick={() => reader.toggle(parentId)}
      >
        {open ? m.thread_reply_parent_close() : m.thread_reply_parent_view()}
      </Button>
      {open ? (
        <section
          id={regionId}
          role="group"
          aria-label={m.thread_reply_parent()}
          className="min-w-0 space-y-2 rounded-lg bg-muted/40 p-3"
        >
          {result.state === 'loading' ? <p role="status">{m.thread_reply_parent_loading()}</p> : null}
          {result.state === 'unavailable' ? (
            <>
              <p role="status">{m.thread_reply_parent_unavailable()}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ui-control-sm shrink text-left leading-snug"
                onClick={(event) => {
                  // Loading replaces Retry. Move only its own focus to the persistent disclosure.
                  const button = event.currentTarget;
                  if (button.ownerDocument.activeElement === button) disclosure.current?.focus({ preventScroll: true });
                  void reader.load(parentId);
                }}
              >
                {m.exact_revision_retry()}
              </Button>
            </>
          ) : null}
          {result.state === 'available' ? (
            <>
              <p className="font-medium">
                <ParentAuthor author={result.author} />
                {result.publishedByDelegate && <span>{m.publishing_byline()}</span>}
              </p>
              {result.excerpt ? <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{result.excerpt}</p> : null}
              <p className="text-xs">
                {m.thread_history_licence()}: {result.licence}
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <ParentPreviewLink
                  href={threadLocation(getLocale(), { id: result.threadId }, undefined, result.id)}
                  label={m.exact_revision_open_post()}
                  hint={m.guide_new_tab()}
                />
                {result.revisionId ? <ParentRevisionLink postId={result.id} revisionId={result.revisionId} /> : null}
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

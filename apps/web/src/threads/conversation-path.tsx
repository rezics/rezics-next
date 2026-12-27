import { ArrowDownIcon, GitBranchIcon, LinkIcon } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { ConversationFindPage } from './conversation-find';
import type { ConversationPageModel, ConversationRow } from './conversation-page-model';
import { ConversationTool } from './conversation-tool';
import { SaveDiscussionPosition } from './thread-reading-position';
import { replyParentExcerpt } from './reply-parent-read';

function PathLink({
  row,
  page,
  next = false,
}: {
  row: ConversationRow;
  page: ConversationFindPage | undefined;
  next?: boolean;
}) {
  const candidate = row.readable ? page?.posts.get(row.id) : undefined;
  const post = candidate && candidate.id === row.id && candidate.availability === 'available' ? candidate : undefined;
  const author = post?.authorId ? page?.authors?.[post.authorId] : undefined;
  const name =
    author && author.id === post?.authorId && author.state !== 'deleted'
      ? author.displayName || (author.handle && '@' + author.handle)
      : undefined;
  const excerpt = post ? replyParentExcerpt(post.body) : '';
  return (
    <a
      href={`#${row.anchorId}`}
      className="flex min-h-11 min-w-0 flex-col justify-center gap-0.5 rounded-sm py-1.5 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
    >
      {next ? (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <ArrowDownIcon aria-hidden="true" className="size-3 shrink-0" />
          {m.thread_branch_next()}
        </span>
      ) : null}
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className={post ? 'sr-only' : undefined}>{m.thread_branch_position({ position: row.index + 1 })}</span>
        {post ? (
          <>
            <span aria-hidden="true" className="text-xs tabular-nums text-muted-foreground">
              #{row.index + 1}
            </span>
            <bdi className="truncate font-medium text-foreground">{name || m.thread_author_unknown()}</bdi>
          </>
        ) : null}
      </span>
      {excerpt ? <bdi className="truncate text-xs text-muted-foreground">{excerpt}</bdi> : null}
    </a>
  );
}

export function ConversationPath({
  row,
  model,
  page,
  nextRoot,
  menuId,
}: {
  row: ConversationRow;
  model: ConversationPageModel;
  page: ConversationFindPage | undefined;
  menuId?: string | undefined;
  nextRoot: ConversationRow | undefined;
}) {
  // A closed path never inspects the text of its ancestors.
  const [open, setOpen] = useState(false);
  const label = row.ancestors.length ? m.conversation_reply_path() : m.conversation_scope();
  return (
    <ConversationTool
      label={`#${row.index + 1} ${label}`}
      icon={GitBranchIcon}
      menuId={menuId}
      onOpenChange={setOpen}
    >
      {open ? (
        <>
          <nav
            aria-label={`${label} · ${m.thread_branch_position({ position: row.index + 1 })}`}
            className="min-w-0 divide-y border-y"
          >
            {row.ancestors.length ? (
              <ol aria-label={m.thread_branch_path()} className="min-w-0 divide-y">
                {row.ancestors.map((index) => (
                  <li key={index} className="min-w-0">
                    <PathLink row={model.rows[index]!} page={page} />
                  </li>
                ))}
              </ol>
            ) : null}
            {nextRoot ? <PathLink row={nextRoot} page={page} next /> : null}
          </nav>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <a
              href={`#${row.anchorId}`}
              className="ui-touch-target inline-flex min-h-9 items-center gap-1 text-xs text-muted-foreground hover:underline"
            >
              <LinkIcon aria-hidden className="size-4" />
              {m.thread_branch_position({ position: row.index + 1 })}
            </a>
            {page && row.readable ? <SaveDiscussionPosition postId={row.id} /> : null}
          </div>
        </>
      ) : null}
    </ConversationTool>
  );
}

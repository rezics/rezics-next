import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { ModerationScope, moderationLink } from './presentation';
import type { ReportSelection } from './reports-read';
import { publicationSignalsHref } from './publication-signals/model';

type BoardModerationTab = 'reports' | 'appeals' | 'signals';

export function BoardModerationHeader({
  boardId,
  publicationKind,
  boardTitle,
  threadId,
  postId,
  selection,
  activeTab,
  title,
  description,
  headingId,
  admitted,
  onNavigate,
}: {
  boardId?: string | undefined;
  publicationKind?: 'review';
  boardTitle?: string | null | undefined;
  threadId?: string | undefined;
  postId?: string | undefined;
  selection?: ReportSelection | undefined;
  activeTab: BoardModerationTab;
  title: string;
  description: string;
  headingId?: string | undefined;
  admitted: boolean;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
}) {
  const publicationHref = boardId
    ? localizeHref(boardId === PAGE_GLOBAL_CONTEXT ? '/discussions' : `/realms/${encodeURIComponent(boardId)}`)
    : undefined;
  const queuePath = boardId ? localizeHref('/moderation/workbench') : '';
  const query = new URLSearchParams(selection);
  if (boardId) query.set('place', boardId);
  if (publicationKind) query.set('publicationKind', publicationKind);
  if (threadId) query.set('thread', threadId);
  if (postId) query.set('post', postId);
  const signalHref = boardId && localizeHref(publicationSignalsHref(boardId, undefined, 'pending', publicationKind));
  const tabs: BoardModerationTab[] = ['reports', 'appeals'];
  if (activeTab === 'signals' || (admitted && activeTab === 'reports' && signalHref && !threadId && !postId))
    tabs.push('signals');
  return (
    <>
      <header className="space-y-4">
        {boardId && publicationHref ? (
          <>
            <a
              className={`${moderationLink} min-h-11`}
              href={publicationHref}
              onClick={(event) => onNavigate?.(event, publicationHref)}
            >
              {m.moderation_queue_back()}
            </a>
            <ModerationScope kind="board" id={boardId} label={boardTitle} admitted={admitted} />
          </>
        ) : null}
        <div className="space-y-2">
          <PageHeading id={headingId}>{title}</PageHeading>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
      </header>
      <nav aria-label={m.moderation_tabs_label()} className="flex min-w-0 flex-wrap gap-2 border-b pb-2">
        {tabs.map((tab) => {
          const label =
            tab === 'signals'
              ? m.moderation_signals_title()
              : tab === 'appeals'
                ? m.moderation_appeals_tab()
                : m.moderation_reports_tab();
          if (activeTab === tab)
            return (
              <span
                key={tab}
                aria-current="page"
                className="inline-flex min-h-11 max-w-full items-center border-b-2 border-primary px-3 font-semibold underline underline-offset-4 wrap-anywhere"
              >
                {label}
              </span>
            );
          const params = new URLSearchParams(query);
          if (tab === 'appeals') params.set('tab', 'appeals');
          const href = tab === 'signals' && signalHref ? signalHref : `${queuePath}?${params}`;
          return (
            <a
              key={tab}
              href={href}
              className="inline-flex min-h-11 min-w-11 max-w-full items-center border-b-2 border-transparent px-3 wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              onClick={(event) => onNavigate?.(event, href)}
            >
              {label}
            </a>
          );
        })}
      </nav>
    </>
  );
}

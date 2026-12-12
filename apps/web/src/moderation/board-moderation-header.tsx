import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, CircleCheck, Flag, History, ListFilter, MessagesSquare, Radar, Users } from 'lucide-react';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { PageHeading } from '../shell/page-heading';
import { ModerationScope, moderationLink } from './presentation';
import type { ReportSelection } from './reports-read';
import { publicationSignalsHref } from './publication-signals/model';

const icons = {
  reports: Flag,
  appeals: MessagesSquare,
  resolved: CircleCheck,
  history: History,
  signals: Radar,
  accounts: Users,
  directory: ListFilter,
};

type BoardModerationTab = 'reports' | 'appeals' | 'signals';
type Navigate = (event: MouseEvent<HTMLAnchorElement>, href: string) => void;

export type ModerationDestination = {
  task: keyof typeof icons;
  label: string;
  href: string;
  current?: boolean;
  onNavigate?: Navigate | undefined;
};

export function ModerationTaskNavigation({ destinations }: { destinations: ModerationDestination[] }) {
  return (
    <ShellContextNavigation workspace label={m.moderation_tabs_label()}>
      <div className="grid min-w-0 gap-1">
        {destinations.map(({ task, label, href, current, onNavigate }) => {
          const Icon = icons[task];
          return (
            <div key={task} className={task === 'directory' ? 'mt-2 border-t border-sidebar-border pt-2' : 'min-w-0'}>
              <a
                href={href}
                aria-current={current ? 'page' : undefined}
                className={buttonVariants({
                  variant: current ? 'secondary' : 'ghost',
                  className:
                    'h-auto min-h-11 w-full min-w-0 justify-start gap-3 px-3 text-start whitespace-normal wrap-anywhere aria-[current=page]:font-semibold',
                })}
                onClick={(event) => onNavigate?.(event, href)}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {label}
              </a>
            </div>
          );
        })}
      </div>
    </ShellContextNavigation>
  );
}

export function BoardReturn({ boardId, onNavigate }: { boardId: string; onNavigate?: Navigate | undefined }) {
  const href = localizeHref(
    boardId === PAGE_GLOBAL_CONTEXT ? '/discussions' : `/realms/${encodeURIComponent(boardId)}`,
  );
  return (
    <a className={`${moderationLink} min-h-11`} href={href} onClick={(event) => onNavigate?.(event, href)}>
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      {m.moderation_queue_back()}
    </a>
  );
}

export function boardLabel(boardId: string, title?: string | null) {
  return title || (boardId === PAGE_GLOBAL_CONTEXT ? m.subject_discussion_global() : m.realm_resource_label());
}

export function BoardModerationHeader({
  boardId,
  publicationKind,
  boardTitle,
  threadId,
  postId,
  selection,
  activeTab,
  currentSignalHref,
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
  currentSignalHref?: string;
  title: string;
  description?: string | undefined;
  headingId?: string | undefined;
  admitted: boolean;
  onNavigate?: Navigate;
}) {
  const destinations: ModerationDestination[] = [];
  if (boardId && admitted) {
    const query = new URLSearchParams(selection);
    query.set('place', boardId);
    if (publicationKind) query.set('publicationKind', publicationKind);
    if (threadId) query.set('thread', threadId);
    if (postId) query.set('post', postId);
    const path = localizeHref('/moderation/workbench');
    destinations.push(
      {
        task: 'reports',
        label: m.moderation_reports_tab(),
        href: `${path}?${query}${selection?.status === 'resolved' ? '&queue=resolved' : ''}`,
        current: activeTab === 'reports',
        onNavigate,
      },
      {
        task: 'appeals',
        label: m.moderation_appeals_tab(),
        href: `${path}?${query}&tab=appeals`,
        current: activeTab === 'appeals',
        onNavigate,
      },
    );
    if (activeTab === 'signals' || (activeTab === 'reports' && !threadId && !postId))
      destinations.push({
        task: 'signals',
        label: m.moderation_signals_title(),
        href: currentSignalHref ?? localizeHref(publicationSignalsHref(boardId, undefined, 'pending', publicationKind)),
        current: activeTab === 'signals',
        onNavigate,
      });
    destinations.push({ task: 'directory', label: m.moderation_directory_return(), href: path, onNavigate });
  }
  return (
    <>
      <header className="min-w-0 space-y-3 border-b pb-4">
        {boardId ? <BoardReturn boardId={boardId} onNavigate={onNavigate} /> : null}
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <PageHeading id={headingId}>{title}</PageHeading>
            {description ? (
              <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {boardId ? (
            <div className="min-w-0 sm:max-w-sm">
              <ModerationScope
                kind="board"
                id={boardId}
                label={boardLabel(boardId, admitted ? boardTitle : null)}
              />
            </div>
          ) : null}
        </div>
      </header>
      {destinations.length ? <ModerationTaskNavigation destinations={destinations} /> : null}
    </>
  );
}

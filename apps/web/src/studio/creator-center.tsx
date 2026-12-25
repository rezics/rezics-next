import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  BookOpen,
  ChartNoAxesColumn,
  FilePenLine,
  History,
  LayoutDashboard,
  MapPinned,
  MessagesSquare,
  MessageSquareReply,
  Plus,
} from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { atlasListHref, atlasNewHref, useAtlasSession } from '../atlas/api';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { PageHeading } from '../shell/page-heading';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import type { OwnDraftPageData } from '../threads';
import { resumableDrafts } from './creator-drafts';
import { workbenchCopy } from './workbench-copy';

export type StudioSection = 'overview' | 'works' | 'drafts' | 'history';

function StudioAtlasLinks() {
  const { ready, reader, writable } = useAtlasSession();
  if (!ready || !reader) return null;
  return (
    <>
      <a className="ui-touch-target studio-skip min-h-10 gap-2 text-sm" href={atlasListHref({ scope: 'mine' })}>
        <MapPinned aria-hidden="true" className="size-4" />
        {m.atlas_entry_mine()}
      </a>
      {writable && (
        <a className="ui-touch-target studio-skip min-h-10 gap-2 text-sm" href={atlasNewHref()}>
          <Plus aria-hidden="true" className="size-4" />
          {m.atlas_gallery_new()}
        </a>
      )}
    </>
  );
}

export function CreatorCenter({ section, children }: { section: StudioSection; children: ReactNode }) {
  const labels = {
    overview: m.rw_studio_overview(),
    works: m.rw_studio_works(),
    drafts: m.nav_drafts(),
    history: m.rw_studio_history(),
  };
  const destinations = [
    ['overview', LayoutDashboard, {}],
    ['works', BookOpen, { books: '1' }],
    ['drafts', FilePenLine, { section: 'drafts' }],
    ['history', History, { section: 'history' }],
  ] as const;
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-4xl gap-6 px-4 py-6 wrap-anywhere sm:gap-8">
      <ShellContextNavigation workspace label={m.studio_title()}>
        <SidebarMenu>
          {destinations.map(([id, Icon, search]) => (
            <SidebarMenuItem key={id}>
              <Link
                to="/studio"
                search={search}
                activeOptions={{ exact: true }}
                aria-current={section === id ? 'page' : undefined}
                className={shellNavigationLinkClass}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 wrap-anywhere">{labels[id]}</span>
              </Link>
            </SidebarMenuItem>
          ))}
          <SidebarMenuItem>
            <Link to="/studio/conversations" search={{}} className={shellNavigationLinkClass}>
              <MessagesSquare aria-hidden="true" className="size-4" />
              {m.conversation_title()}
            </Link>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <Link to="/insights/studio" className={shellNavigationLinkClass}>
              <ChartNoAxesColumn aria-hidden="true" className="size-4 shrink-0" />
              {m.rw_insights_title()}
            </Link>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <Link to="/insights/conversations" className={shellNavigationLinkClass}>
              <MessageSquareReply aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{m.rwcreatorreply_title()}</span>
            </Link>
          </SidebarMenuItem>
          <SidebarMenuItem className="mt-3 border-t border-sidebar-border pt-3">
            <Link to="/" activeOptions={{ exact: true }} className={shellNavigationLinkClass}>
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
              {m.nav_home()}
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
      </ShellContextNavigation>
      <header className="studio-section-heading">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <PageHeading>{section === 'overview' ? m.studio_title() : labels[section]}</PageHeading>
          <WorkspaceSectionButton label={m.studio_title()} current={labels[section]} compact={section !== 'overview'} />
        </div>
        {section === 'overview' ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
            <StudioAtlasLinks />
            <Link className="ui-touch-target studio-skip min-h-10 gap-2 text-sm" to="/studio/conversations" search={{}}>
              <MessagesSquare aria-hidden="true" className="size-4" />
              {m.conversation_title()}
            </Link>
            <Link className="ui-touch-target studio-skip min-h-10 gap-2 text-sm" to="/insights/studio">
              <ChartNoAxesColumn aria-hidden="true" className="size-4" />
              {m.rw_insights_title()}
            </Link>
            <Link
              className="ui-touch-target studio-skip min-h-10 gap-2 text-sm"
              to="/insights/conversations"
              preload={false}
            >
              <MessageSquareReply aria-hidden="true" className="size-4" />
              {m.rwcreatorreply_title()}
            </Link>
          </div>
        ) : null}
      </header>
      {children}
    </div>
  );
}

export function CreatorDrafts({
  page,
  canCreate,
  overview,
}: {
  page: OwnDraftPageData;
  canCreate: boolean;
  overview: boolean;
}) {
  const locale = getLocale();
  const drafts = resumableDrafts(page);
  const shown = overview ? drafts.slice(0, 1) : drafts;
  return (
    <section aria-labelledby="studio-drafts-heading" className="grid min-w-0 gap-3">
      <div className="studio-section-heading">
        <h2 className="text-lg font-semibold" id="studio-drafts-heading">
          {m.own_drafts_title()}
        </h2>
        {canCreate ? (
          <Link
            to="/studio"
            search={{ section: 'create' }}
            className={buttonVariants({ size: 'lg', className: 'ui-control-lg' })}
          >
            <Plus aria-hidden="true" />
            {workbenchCopy[locale].newDraft}
          </Link>
        ) : null}
      </div>
      {page.state === 'preparing' ? <p role="status">{m.own_drafts_preparing()}</p> : null}
      {shown.length ? (
        <ol className="min-w-0 divide-y">
          {shown.map((entry) => (
            <li key={entry.id}>
              <Link
                to="/studio"
                search={{ postId: entry.id }}
                className="group flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-md bg-muted/40 px-4 py-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="grid min-w-0 flex-1 basis-48 gap-1">
                  <span className="line-clamp-2 font-medium wrap-anywhere">
                    {entry.title?.trim() || m.own_drafts_no_title()}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {m.own_drafts_saved_at()}{' '}
                    <time dateTime={entry.savedAt}>
                      {new Date(entry.savedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  </span>
                </span>
                <span className="text-sm font-medium text-primary group-hover:underline">{m.rw_studio_resume()}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : page.state === 'ready' && !page.drafts.length && page.next === null ? (
        <p className="text-sm text-muted-foreground">{m.own_drafts_empty()}</p>
      ) : null}
      {page.drafts.length > drafts.length && (!overview || !drafts.length) ? (
        <p className="text-sm text-muted-foreground">{m.studio_account_continue_drafts()}</p>
      ) : null}
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {overview && drafts.length > 1 ? (
          <Link className="ui-touch-target studio-skip min-h-10" to="/studio" search={{ section: 'drafts' }}>
            {m.studio_workspace_drafts()}
          </Link>
        ) : null}
        <Link className="ui-touch-target studio-skip min-h-10" to="/drafts">
          {m.rw_studio_all_drafts()}
        </Link>
      </div>
      {!overview ? (
        <div className="mt-3 grid gap-1 border-t pt-4">
          <h2 className="font-semibold">{m.own_drafts_browser_source()}</h2>
          <p className="text-sm text-muted-foreground">{m.rw_studio_device()}</p>
        </div>
      ) : null}
    </section>
  );
}

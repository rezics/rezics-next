import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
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
import { ActionBar } from '@rezics/ui/toolbar';
import { atlasListHref, atlasNewHref, useAtlasSession } from '../atlas/api';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import type { OwnDraftPageData } from '../threads';
import { resumableDrafts } from './creator-drafts';
import { creatorEntryCopy } from './creator-entry-copy';
import './creator-center.css';

export type StudioSection = 'overview' | 'works' | 'drafts' | 'history';

function StudioAtlasLinks() {
  const { ready, reader, writable } = useAtlasSession();
  if (!ready || !reader) return null;
  return (
    <SidebarMenuItem className="flex min-w-0 items-center">
      <ShellPathLink
        className={shellNavigationLinkClass}
        href={atlasListHref({ scope: 'mine' })}
        path="/atlases"
        search={{ scope: 'mine' }}
      >
        <MapPinned aria-hidden="true" className="size-4 shrink-0" />
        {m.atlas_entry_mine()}
      </ShellPathLink>
      {writable && (
        <ShellPathLink
          className={buttonVariants({ variant: 'ghost', size: 'icon-sm', className: 'ui-touch-target ms-auto' })}
          href={atlasNewHref()}
          path="/atlases/new"
          title={m.atlas_gallery_new()}
          aria-label={m.atlas_gallery_new()}
        >
          <Plus aria-hidden="true" />
        </ShellPathLink>
      )}
    </SidebarMenuItem>
  );
}

function sectionLabel(section: StudioSection) {
  return {
    overview: m.rw_studio_overview,
    works: m.rw_studio_works,
    drafts: m.nav_drafts,
    history: m.rw_studio_history,
  }[section]();
}

export function CreatorHeading({ section }: { section: StudioSection }) {
  const current = sectionLabel(section);
  return (
    <>
      <PageHeading>{section === 'overview' ? m.studio_title() : current}</PageHeading>
      <WorkspaceSectionButton label={m.studio_title()} current={current} compact={section !== 'overview'} />
    </>
  );
}

export function CreatorCenter({
  section,
  creatingBook = false,
  children,
}: {
  section: StudioSection;
  creatingBook?: boolean;
  children: ReactNode;
}) {
  const destinations = [
    ['overview', LayoutDashboard, {}],
    ['works', BookOpen, { books: '1' }],
    ['drafts', FilePenLine, { section: 'drafts' }],
    ['history', History, { section: 'history' }],
  ] as const;
  return (
    <div className="studio-creator mx-auto grid w-full min-w-0 max-w-4xl gap-6 px-1 py-3 wrap-anywhere sm:gap-8 sm:px-4 sm:py-6">
      <ShellContextNavigation workspace label={m.studio_title()}>
        <SidebarMenu>
          {destinations.map(([id, Icon, search]) => (
            <SidebarMenuItem key={id}>
              <Link
                preload={false}
                to="/studio"
                search={search}
                activeOptions={{ exact: true }}
                aria-current={!creatingBook && section === id ? 'page' : undefined}
                className={shellNavigationLinkClass}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 wrap-anywhere">{sectionLabel(id)}</span>
              </Link>
            </SidebarMenuItem>
          ))}
          <StudioAtlasLinks />
          <SidebarMenuItem className="mt-3 border-t border-sidebar-border pt-3">
            <Link preload={false} to="/studio/conversations" search={{}} className={shellNavigationLinkClass}>
              <MessagesSquare aria-hidden="true" className="size-4" />
              {m.conversation_title()}
            </Link>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <Link preload={false} to="/insights/studio" className={shellNavigationLinkClass}>
              <ChartNoAxesColumn aria-hidden="true" className="size-4 shrink-0" />
              {m.rw_insights_title()}
            </Link>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <Link preload={false} to="/insights/conversations" className={shellNavigationLinkClass}>
              <MessageSquareReply aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{m.rwcreatorreply_title()}</span>
            </Link>
          </SidebarMenuItem>
          <SidebarMenuItem className="mt-3 border-t border-sidebar-border pt-3">
            <Link preload={false} to="/" activeOptions={{ exact: true }} className={shellNavigationLinkClass}>
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
              {m.nav_home()}
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
      </ShellContextNavigation>
      {section === 'drafts' || section === 'history' ? (
        <header className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <CreatorHeading section={section} />
        </header>
      ) : null}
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
    <section aria-labelledby="studio-drafts-heading" className="grid min-w-0 gap-2">
      <ActionBar
        label={m.rw_studio_discussion_drafts()}
        context={
          <h2 className="text-lg font-semibold" id="studio-drafts-heading">
            {m.rw_studio_discussion_drafts()}
          </h2>
        }
      >
        {canCreate ? (
          <Link
            preload={false}
            to="/studio"
            search={{ section: 'create' }}
            className={buttonVariants({ variant: overview ? 'outline' : 'default', className: 'ui-control' })}
          >
            <Plus aria-hidden="true" />
            {creatorEntryCopy[locale].newDiscussion}
          </Link>
        ) : null}
      </ActionBar>
      {page.state === 'preparing' ? <p role="status">{m.own_drafts_preparing()}</p> : null}
      {shown.length ? (
        <ol className="min-w-0 divide-y border-t">
          {shown.map((entry) => (
            <li key={entry.id}>
              <Link
                preload={false}
                to="/studio"
                search={{ postId: entry.id }}
                className="group flex min-w-0 items-center gap-3 py-3.5 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <FilePenLine aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                <span className="grid min-w-0 flex-1 gap-1">
                  <bdi className="line-clamp-2 font-semibold wrap-anywhere group-hover:underline">
                    {entry.title?.trim() || m.own_drafts_no_title()}
                  </bdi>
                  <span className="text-sm text-muted-foreground">
                    {m.own_drafts_saved_at()}{' '}
                    <time dateTime={entry.savedAt}>
                      {new Date(entry.savedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  </span>
                </span>
                <span className="sr-only sm:not-sr-only sm:text-sm sm:font-medium">{m.rw_studio_resume()}</span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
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
      <Link preload={false} className="studio-creator-more ui-touch-target" to="/drafts">
        {m.rw_studio_all_drafts()}
        <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
      {!overview ? (
        <div className="mt-3 grid gap-1 border-t pt-4">
          <h2 className="font-semibold">{m.own_drafts_browser_source()}</h2>
          <p className="text-sm text-muted-foreground">{m.rw_studio_device()}</p>
        </div>
      ) : null}
    </section>
  );
}

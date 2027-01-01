import { datedChoices } from '../dated-choices';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesColumn,
  FileCode2,
  FilePenLine,
  Film,
  Gamepad2,
  HardDrive,
  Music2,
  History,
  LayoutDashboard,
  MapPinned,
  MessageSquareReply,
  Plus,
} from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { ActionBar } from '@rezics/ui/toolbar';
import { atlasListHref, atlasNewHref } from '../atlas/address';
import { useAtlasSession } from '../atlas/reader-session';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { productName } from '../shell/product-navigation';
import type { OwnDraftPageData } from '../threads';
import { draftDestination, DraftSaveTime, draftTitle } from '../threads/own-drafts/choices';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { browserSessionOwner } from '../session/browser-state';
import { resumableDrafts } from './creator-drafts';
import { gameSandboxTitle } from './game-sandbox-title';
import { creatorEntryCopy } from './creator-entry-copy';
import { useOperation } from '../kernel/exposure';
import { videos } from './video/title';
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
  return <PageHeading>{sectionLabel(section)}</PageHeading>;
}

export function CreatorCenter({
  section,
  creatingBook = false,
  children,
}: {
  section: StudioSection | 'video' | 'music' | 'interactive' | 'game';
  creatingBook?: boolean;
  children: ReactNode;
}) {
  const drive = useOperation({
    anyOf: ['drive.read', 'drive.download', 'drive.transfer', 'drive.upload', 'drive.review', 'drive.admin'],
  });
  const music = useOperation({ anyOf: ['music.upload', 'music.review'] });
  const interactive = useOperation({ anyOf: ['interactive_post.begin', 'interactive_post.decide'] });
  const destinations = [
    ['overview', LayoutDashboard, {}],
    ['works', BookOpen, { books: '1' }],
    ['drafts', FilePenLine, { section: 'drafts' }],
    ['history', History, { section: 'history' }],
  ] as const;
  return (
    <div className="studio-creator mx-auto grid w-full min-w-0 max-w-4xl gap-6 px-1 py-3 wrap-anywhere sm:gap-8 sm:px-4 sm:py-6">
      <ShellContextNavigation workspace label={productName('studio', getLocale())}>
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
          <SidebarMenuItem>
            <Link
              preload={false}
              to="/studio/video"
              search={{}}
              aria-current={section === 'video' ? 'page' : undefined}
              className={shellNavigationLinkClass}
            >
              <Film aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{videos[getLocale()]}</span>
            </Link>
          </SidebarMenuItem>
          {music && (
            <SidebarMenuItem>
              <Link
                preload={false}
                to="/studio/music"
                aria-current={section === 'music' ? 'page' : undefined}
                className={shellNavigationLinkClass}
              >
                <Music2 aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 wrap-anywhere">{m.studio_music_title()}</span>
              </Link>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <Link
              preload={false}
              to="/studio"
              search={{ section: 'game' }}
              aria-current={section === 'game' ? 'page' : undefined}
              className={shellNavigationLinkClass}
            >
              <Gamepad2 aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{gameSandboxTitle[getLocale()]}</span>
            </Link>
          </SidebarMenuItem>
          {interactive && (
            <SidebarMenuItem>
              <Link
                preload={false}
                to="/studio/interactive"
                search={{}}
                aria-current={section === 'interactive' ? 'page' : undefined}
                className={shellNavigationLinkClass}
              >
                <FileCode2 aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 wrap-anywhere">{m.studio_interactive_title()}</span>
              </Link>
            </SidebarMenuItem>
          )}
          {drive && (
            <SidebarMenuItem>
              <Link preload={false} to="/drive" className={shellNavigationLinkClass}>
                <HardDrive aria-hidden="true" className="size-4 shrink-0" />
                {m.drive_title()}
              </Link>
            </SidebarMenuItem>
          )}
          <StudioAtlasLinks />
          <SidebarMenuItem className="mt-3 border-t border-sidebar-border pt-3">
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
  cursor,
  preparation,
  canCreate,
  overview,
}: {
  page: OwnDraftPageData;
  cursor: string | null;
  preparation: ReactNode;
  canCreate: boolean;
  overview: boolean;
}) {
  const locale = getLocale();
  const drafts = resumableDrafts(page);
  const shown = datedChoices(overview ? drafts.slice(0, 1) : drafts, locale, (entry) => ({
    id: entry.id,
    title: draftTitle(entry, locale),
    context: draftDestination(entry, locale),
    at: entry.savedAt,
  }));
  const router = useRouter();
  const section = useRef<HTMLElement>(null);
  const owner = JSON.stringify([
    browserSessionOwner.getSnapshot().revision,
    page.viewer.accountId,
    page.viewer.authnEpoch,
    locale,
  ]);
  useLayoutEffect(() => {
    if (section.current && page.state === 'ready')
      restoreHistoryReturnFocus(router, 'own-drafts', section.current, owner);
  }, [router, owner, page]);
  return (
    <section ref={section} aria-labelledby="studio-drafts-heading" className="grid min-w-0 gap-2">
      <ActionBar
        label={m.rw_studio_discussion_drafts()}
        context={
          <h2 className="text-lg font-semibold" id="studio-drafts-heading" tabIndex={-1} data-history-return-heading>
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
      {preparation}
      {shown.length ? (
        <ol className="min-w-0 divide-y border-t">
          {shown.map((choice) => (
            <li key={choice.row.id} className="group relative flex min-w-0 items-start gap-3 py-3 hover:bg-muted/40">
              <FilePenLine aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <Link
                  preload={false}
                  to="/studio"
                  search={{ postId: choice.row.id, ...(cursor ? { draftCursor: cursor } : {}) }}
                  aria-label={`${choice.title} · ${choice.detail} · ${m.rw_studio_resume()}`}
                  data-history-return-key={choice.row.id}
                  onClick={(event) => {
                    rememberHistoryReturnFocus(router, 'own-drafts', event, owner);
                  }}
                  className="flex min-w-0 items-center gap-3 after:absolute after:inset-0 after:rounded-sm focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
                >
                  <bdi className="min-w-0 flex-1 font-semibold wrap-anywhere group-hover:underline">{choice.title}</bdi>
                  <span className="sr-only sm:not-sr-only sm:text-sm sm:font-medium">{m.rw_studio_resume()}</span>
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                </Link>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground">
                  <bdi>{choice.context}</bdi>
                  <span className="[&_button]:relative">
                    <DraftSaveTime choice={choice} locale={locale} />
                  </span>
                </div>
              </div>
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

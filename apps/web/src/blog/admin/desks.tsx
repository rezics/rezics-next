import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { cn } from '@rezics/ui/utils';
import {
  ArrowLeft,
  ArrowUpRight,
  ChartNoAxesColumn,
  ListTree,
  MessagesSquare,
  Newspaper,
  Palette,
  Plus,
  Settings2,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ManagedPage, PageCommandFor } from '@rezics/blog';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { ShellContextNavigation, useShellContextNavigationSelection } from '../../shell/contextual-navigation';
import { WorkspaceSectionButton } from '../../shell/workspace-section';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { BlogAppearance } from '../appearance';
import { getBlogLinks, type BlogPrivateProps } from '../bridge';
import { PageFieldSettings } from '../fields';
import { Articles } from './articles';
import { actions, audience, Confirm, frame, heading, link, outline, primary, roleLabel, secondary } from './controls';
import { useDeskPager, useDeskRead, useDeskWindow, useDeskWrite } from './operations';
import { Settings } from './settings';
import { denied } from '../editor/visit';
import { Analytics, Following, Moderation } from './social';
import { Team } from './team';

function Mine({ owner, trash }: { owner: BlogPrivateProps; trash: boolean }) {
  const pager = useDeskPager(m.blog_admin_mine());
  const links = getBlogLinks(owner.locale);
  const { data, notice, refresh } = useDeskWindow(
    owner.api,
    {
      op: 'mine',
      ...(trash && { deleted: 'yes' as const }),
      ...pager.query,
      limit: '20',
    },
    pager,
  );
  const write = useDeskWrite(owner);
  return (
    <div ref={pager.top} tabIndex={-1} className="space-y-3 scroll-mt-20">
      {notice}
      {write.notice}
      {data?.items.length === 0 && (
        <p>
          {data.next || pager.pages.length > 1
            ? m.blog_admin_sparse()
            : trash
              ? m.blog_admin_empty_trash()
              : m.blog_admin_empty()}
        </p>
      )}
      <ul>
        {data?.items.map((item) => (
          <ListRow key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
            {!trash && (
              <ListRowLink href={links.manage(item.id)}>
                {item.name} · {item.id}
              </ListRowLink>
            )}
            <div className="min-w-0 grow space-y-1">
              <h2 className="font-semibold">{item.name}</h2>
              <div className={secondary}>
                {roleLabel(item.role)} · {audience(item.visibility)} ·{' '}
                {item.blogEnabled ? m.blog_admin_blog() : m.blog_admin_page()}
              </div>
              <ListRowControl className="w-fit">
                <ResourceIdentifier value={item.id} peers={data.items.map((other) => other.id)} />
              </ListRowControl>
            </div>
            <ListRowControl>
              {trash ? (
                (item.role === 'admin' || item.role === 'owner') && (
                  <Confirm
                    label={m.trash_restore()}
                    title={item.name}
                    detail={m.blog_admin_restore_page() + ' · ' + audience(item.visibility)}
                    disabled={write.busy}
                    confirm={() =>
                      void write.submit(
                        { op: 'restorePage', pageId: item.id, expectedVersionId: item.versionId },
                        refresh,
                        refresh,
                      )
                    }
                  >
                    <p className="wrap-anywhere">{item.id}</p>
                  </Confirm>
                )
              ) : (
                <a className={link} href={item.blogEnabled ? links.blog(item.id) : links.page(item.id)}>
                  {m.blog_admin_visit()} <ArrowUpRight aria-hidden className="size-4" />
                </a>
              )}
            </ListRowControl>
          </ListRow>
        ))}
      </ul>
      {pager.controls(data?.next)}
    </div>
  );
}

function usePanel(fallback: string) {
  const [panel, setPanel] = useState(fallback);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash) setPanel(hash);
  }, []);
  const { requestNavigation } = useAuthoringDeparture(false, false, 'desk');
  function select(next: string, done?: () => void) {
    requestNavigation(() => {
      window.history.replaceState(window.history.state, '', '#' + next);
      setPanel(next);
      done?.();
    });
  }
  return { panel, select };
}

function Directory({ owner }: { owner: BlogPrivateProps }) {
  const links = getBlogLinks(owner.locale);
  const { panel, select } = usePanel('mine');
  const sections = { mine: m.blog_admin_mine(), following: m.library_following(), trash: m.knowledge_memo_trash() };
  const active = panel === 'following' || panel === 'trash' ? panel : 'mine';
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={heading}>{m.blog_admin_pages()}</h1>
        <div className={actions}>
          <a className={outline} href={links.create(false)}>
            {m.blog_admin_create_page()}
          </a>
          <a className={primary} href={links.create(true)}>
            <Plus aria-hidden className="size-4" />
            {m.blog_admin_create_blog()}
          </a>
        </div>
      </header>
      <nav className="flex flex-wrap gap-x-5 border-b" aria-label={m.blog_admin_pages()}>
        {Object.entries(sections).map(([id, title]) => (
          <button
            key={id}
            type="button"
            className="min-h-11 border-b-2 border-transparent text-sm font-medium text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground"
            aria-current={active === id ? 'page' : undefined}
            onClick={() => select(id)}
          >
            {title}
          </button>
        ))}
      </nav>
      {active === 'following' ? (
        <Following owner={owner} />
      ) : (
        <Mine key={active} owner={owner} trash={active === 'trash'} />
      )}
    </>
  );
}

function Back({ owner }: { owner: BlogPrivateProps }) {
  return (
    <a className={link} href={getBlogLinks(owner.locale).desk()}>
      <ArrowLeft aria-hidden className="size-4" />
      {m.blog_admin_mine()}
    </a>
  );
}

export function BlogDesk({ create, ...owner }: BlogPrivateProps & { create?: 'page' | 'blog' | undefined }) {
  return (
    <AuthoringDepartureBoundary key={owner.subject + create}>
      <div className={frame}>
        {create ? (
          <>
            <Back owner={owner} />
            <Settings owner={owner} blog={create === 'blog'} />
          </>
        ) : (
          <Directory owner={owner} />
        )}
      </div>
    </AuthoringDepartureBoundary>
  );
}

function sections({ role }: ManagedPage) {
  const manager = role === 'owner' || role === 'admin';
  const publisher = manager || role === 'editor';
  return [
    { id: 'articles', title: m.studio_workspace_articles(), Icon: Newspaper, allowed: publisher || role === 'author' },
    { id: 'comments', title: m.profile_activity_comments(), Icon: MessagesSquare, allowed: publisher },
    {
      id: 'analytics',
      title: m.blog_admin_analytics(),
      Icon: ChartNoAxesColumn,
      allowed: manager || role === 'analyst',
    },
    { id: 'fields', title: m.blog_admin_fields(), Icon: ListTree, allowed: manager },
    { id: 'appearance', title: m.shell_theme(), Icon: Palette, allowed: manager || role === 'designer' },
    { id: 'team', title: m.subject_credit_team(), Icon: Users, allowed: manager },
    { id: 'settings', title: m.settings_heading(), Icon: Settings2, allowed: manager },
  ].filter((section) => section.allowed);
}

type Management = BlogPrivateProps & { pageId: string; initialSection?: string };

function ManagementVisit({ pageId, initialSection, ...owner }: Management) {
  const desk = useDeskRead(owner.api, { op: 'manage', pageId });
  const write = useDeskWrite(owner, desk.data?.page.role);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const choose = useShellContextNavigationSelection();
  const { panel, select } = usePanel(initialSection ?? '');
  const page = desk.data?.page;
  if (!page)
    return (
      <div className={frame}>
        <Back owner={owner} />
        {desk.notice}
      </div>
    );
  const links = getBlogLinks(owner.locale);
  const available = sections(page);
  const requested = panel || (page.blogEnabled ? 'articles' : 'settings');
  const active = available.find((section) => section.id === requested) ?? available[0]!;
  const props = { owner, page };
  const href = page.blogEnabled ? links.blog(pageId) : links.page(pageId);
  async function readCurrent(signal: AbortSignal) {
    try {
      const result = await owner.api.read({ op: 'manage', pageId }, signal);
      if (!signal.aborted) desk.replace(result);
    } catch (error) {
      if (signal.aborted) return;
      if (denied(error)) desk.reject(error);
      else throw error;
    }
  }
  async function save(command: PageCommandFor<'setFields' | 'setTheme'>) {
    const applied = await write.submit(
      command,
      (_, signal, replayed) => (replayed ? desk.refresh() : readCurrent(signal)),
      readCurrent,
    );
    if (!applied) throw new Error('Page change failed');
  }
  return (
    <div className={cn(frame, active.id === 'appearance' && 'max-w-7xl')}>
      <ShellContextNavigation workspace label={page.name}>
        <ul className="grid gap-1">
          {available.map(({ id, title, Icon }) => (
            <li key={id}>
              <button
                type="button"
                className={cn(shellNavigationLinkClass, 'w-full text-start')}
                aria-current={active.id === id ? 'page' : undefined}
                disabled={write.busy}
                onClick={() => {
                  if (id === active.id) return choose(true, () => headingRef.current);
                  select(id, () => choose(true, () => headingRef.current));
                }}
              >
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                {title}
              </button>
            </li>
          ))}
        </ul>
      </ShellContextNavigation>
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Back owner={owner} />
          <WorkspaceSectionButton label={page.name} current={active.title} />
        </div>
        <h1 ref={headingRef} tabIndex={-1} className={heading}>
          {page.name}
        </h1>
        <div className={cn(actions, secondary)}>
          {roleLabel(page.role)} · {audience(page.visibility)}
          <a href={links.page(pageId)} className={link}>
            {m.blog_admin_page()} <ArrowUpRight className="size-4" aria-hidden />
          </a>
          {page.blogEnabled && (
            <a href={href} className={link}>
              {m.blog_admin_blog()} <ArrowUpRight className="size-4" aria-hidden />
            </a>
          )}
          <ResourceIdentifier value={pageId} />
        </div>
      </header>
      {write.notice}
      {active.id === 'articles' && <Articles {...props} />}
      {active.id === 'analytics' && <Analytics {...props} />}
      {active.id === 'comments' && <Moderation {...props} />}
      {active.id === 'fields' && (
        <PageFieldSettings
          policy={page.classification}
          disabled={write.busy}
          onSave={(policy) => save({ op: 'setFields', pageId, policy })}
        />
      )}
      {active.id === 'appearance' && (
        <BlogAppearance
          page={page}
          client={owner.api}
          disabled={write.busy}
          onSave={(theme) => save({ op: 'setTheme', pageId, expectedVersionId: page.versionId, theme })}
        />
      )}
      {active.id === 'team' && <Team {...props} readCurrent={readCurrent} refresh={desk.refresh} />}
      {active.id === 'settings' && <Settings {...props} readCurrent={readCurrent} refresh={desk.refresh} />}
    </div>
  );
}

export function PageDesk(props: Management) {
  return (
    <AuthoringDepartureBoundary key={props.subject + props.pageId}>
      <ManagementVisit {...props} />
    </AuthoringDepartureBoundary>
  );
}

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/app-shell';
import { ShellContextNavigation } from '../../../shell/contextual-navigation';
import { PageHeading } from '../../../shell/page-heading';
import { SideNav } from '../../../shell/side-nav';
import { useInboxAmbient } from '../../../inbox/adapters/ambient-view';
import { currentInboxViewer } from '../../../inbox/inbox-viewer';
import { unreadCountQueryFor } from '../../../inbox/inbox-query';
import type { NavigationSession } from '../../../shell/navigation';
import { sessionQuery } from '../../../session/query';
import { directoryZoneFixtureIds } from '../../../kernel/fake/directory-zone-identity';
import { siteNavigation } from '../../../shell/site-navigation';
import { classicBooks, classicSummary } from '../../../kernel/fixtures/classic-books';
import { subjectHref } from '../../../subject/subject-href';
import { BookCard } from '../../../books/book-card';
import { creatorEntryCopy } from '../../../studio/creator-entry-copy';
import { productName } from '../../../shell/product-navigation';
import { m } from '../../../paraglide/messages.js';
import { useStoryVisitor } from '../../support/visitor';
import { PatternStory, pageReady } from '../../page';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';

const meta = {
  title: 'Site Shell/Layout/App Shell',
  id: 'patterns-app-shell',
  parameters: { layout: 'fullscreen' },
  render: () => <ShellPreview />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type PreviewProps = {
  visitor?: 'Signed In' | 'Signed Out';
  count?: boolean;
  session?: NavigationSession;
  longLabels?: boolean;
  workspace?: boolean;
};
const previewPath = '/books?q=Prince&cursor=next%2Fpage';
const compactPhone = () => window.matchMedia('(max-width: 767px)').matches;
const longCreationLabel = () => `${m.ctxw_create()} · ${classicSummary(classicBooks[0]!.id, getLocale()).label.value}`;

function PreparedShellPreview({
  visitor = 'Signed In',
  count = false,
  session,
  longLabels = false,
  workspace = false,
}: PreviewProps) {
  const client = useQueryClient();
  const { now } = useInboxAmbient();
  // Each PatternStory owns this cache. Pending has no timer, global fixture or network completion.
  useState(() => {
    if (session === 'unknown') {
      void client
        .getQueryCache()
        .build(client, { queryKey: sessionQuery.queryKey, queryFn: () => new Promise<never>(() => {}) })
        .fetch();
    } else if (session) {
      client.setQueryData(sessionQuery.queryKey, {
        state: session,
        subject: session === 'signed-in' ? 'shell-preview-member' : null,
        csrfToken: session === 'signed-in' ? 'story-csrf-token' : null,
      });
    }
    if (count) {
      client.setQueryData(unreadCountQueryFor(currentInboxViewer(client), now).queryKey, {
        signedIn: true,
        state: 'ready',
        count: 23,
        capped: false,
        basis: 'current-visible-unread',
        witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
      });
    }
  });
  const member = session ? session === 'signed-in' : visitor === 'Signed In';
  return (
    <AppShell
      navigation={
        longLabels
          ? siteNavigation.map((entry) =>
              entry.id === 'semantic.create-context' ? { ...entry, label: longCreationLabel() } : entry,
            )
          : siteNavigation
      }
      communities={
        member ? (
          <SideNav
            pathname="/books"
            items={[
              {
                id: 'reading',
                kind: 'realm',
                title: longLabels ? 'Classics in Translation and Annotated Editions Reading Group' : 'Reading together',
                path: '/realms/reading',
              },
              { id: 'field-notes', kind: 'zone', title: 'Field Notes', path: '/zones/field-notes' },
              {
                id: directoryZoneFixtureIds.zones,
                kind: 'zone',
                title: 'Independent bookshops',
                path: `/zones/${directoryZoneFixtureIds.zones}`,
              },
            ]}
          />
        ) : null
      }
    >
      <PageHeading>{workspace ? productName('studio', getLocale()) : m.books_catalogue_title()}</PageHeading>
      {workspace ? <WorkspacePreview /> : <BookSelection />}
    </AppShell>
  );
}
function BookSelection() {
  const locale = getLocale();
  return (
    <ul className="mt-6 grid min-w-0 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {classicBooks.map(({ id, author }) => {
        const { label, cover } = classicSummary(id, locale);
        const title = label.value;
        return (
          <li key={id} className="min-w-0">
            <BookCard
              book={{ id, title, author: classicSummary(author.id, locale).label.value, cover: cover ?? null }}
              href={subjectHref({ id, label: title }, locale).href}
              headingLevel={2}
            />
          </li>
        );
      })}
    </ul>
  );
}

function WorkspacePreview() {
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState('An unsaved chapter title');
  return (
    <>
      <ShellContextNavigation workspace label={m.studio_workspace_navigation()}>
        <ul className="grid min-w-0 gap-1">
          {[m.book_reader_root(), m.book_reader_contents()].map((label, index) => (
            <li key={index}>
              <Button
                type="button"
                variant={selected === index ? 'secondary' : 'ghost'}
                size="sm"
                className="ui-control-sm w-full min-w-0 justify-start"
                aria-current={selected === index ? 'location' : undefined}
                nativeButton={false}
                render={<a href="#shell-workspace-canvas" />}
                onClick={(event) => {
                  event.preventDefault();
                  setSelected(index);
                }}
              >
                {label}
              </Button>
            </li>
          ))}
        </ul>
      </ShellContextNavigation>
      <div id="shell-workspace-canvas" className="mt-6 grid gap-2">
        <label htmlFor="shell-workspace-title" className="text-sm font-medium">
          {m.studio_workspace_title()}
        </label>
        <Input id="shell-workspace-title" value={draft} onChange={(event) => setDraft(event.target.value)} />
        <p className="text-sm text-muted-foreground">{m.studio_workspace_unsaved()}</p>
      </div>
    </>
  );
}
function ShellPreview(props: PreviewProps) {
  const visitor = useStoryVisitor(props.visitor ?? (props.session === 'signed-in' ? 'Signed In' : undefined));
  return (
    <PatternStory visitor={visitor} path={previewPath}>
      <PreparedShellPreview key={props.session ?? visitor} {...props} visitor={visitor} />
    </PatternStory>
  );
}

/** Future runtime acceptance checks usable width and actual measured reading clearance. */
async function shellReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const canvas = within(context.canvasElement);
  const header = canvas.getByRole('banner');
  const main = canvas.getByRole('main');
  const search = header.querySelector<HTMLElement>('[data-shell-header-search]')!;
  const root = context.canvasElement.querySelector<HTMLElement>('[data-phone-navigation-clearance]')!;
  await waitFor(() => {
    expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth + 1);
    expect(search.getBoundingClientRect().width).toBeGreaterThanOrEqual(compactPhone() ? 144 : 180);
    if (compactPhone() && !header.querySelector('[data-account-unavailable]')) {
      const opener = header.querySelector<HTMLElement>('[data-open-navigation]')!;
      expect(search.getBoundingClientRect().top).toBeLessThan(opener.getBoundingClientRect().bottom);
    }
    expect(main.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth + 1);
    expect(parseFloat(getComputedStyle(root).getPropertyValue('--shell-header-height'))).toBe(
      Math.ceil(header.getBoundingClientRect().height),
    );
    if (compactPhone()) {
      const phone = canvas.getByRole('navigation', { name: m.shell_phone_tabs() });
      expect(parseFloat(getComputedStyle(main).paddingBottom)).toBeGreaterThanOrEqual(
        phone.getBoundingClientRect().height,
      );
    }
  });
  return { canvas, header: within(header), main: within(main) };
}
function creationTrigger(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  return within(
    canvas.getByRole(
      compactPhone() ? 'navigation' : 'banner',
      compactPhone() ? { name: m.shell_phone_tabs() } : undefined,
    ),
  ).getByRole('button', { name: m.shell_create() });
}
async function openCreate(context: { canvasElement: HTMLElement }) {
  await shellReady(context);
  const trigger = creationTrigger(context.canvasElement);
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  const dialog = await within(document.body).findByRole('dialog', { name: m.shell_create() });
  return { trigger, menu: within(dialog) };
}
async function closeToTrigger(trigger: HTMLElement) {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
}

export const Navigation: Story = {
  play: async (context) => {
    await shellReady(context);
  },
};
export const SignedIn: Story = {
  globals: { visitor: 'member' },
  play: async (context) => {
    const { canvas, header } = await shellReady(context);
    const target = compactPhone() || window.matchMedia('(pointer: coarse)').matches ? 44 : 36;
    const name = compactPhone() ? m.shell_you() : m.account_menu();
    const trigger = await canvas.findByRole('button', { name });
    expect(trigger.offsetHeight).toBeGreaterThanOrEqual(target);
    expect(trigger.offsetWidth).toBeGreaterThanOrEqual(target);
    if (compactPhone()) {
      expect(header.queryByRole('button', { name: m.account_menu() })).toBeNull();
      expect(header.queryByRole('button', { name: m.shell_create() })).toBeNull();
    } else {
      expect(trigger.querySelector<HTMLElement>('[data-slot="avatar"]')?.offsetHeight).toBe(32);
    }
    expect(creationTrigger(context.canvasElement).offsetHeight).toBeGreaterThanOrEqual(target);
    await userEvent.click(trigger);
    const menu = within(await within(document.body).findByRole('dialog', { name }));
    await expect(menu.getByRole('link', { name: m.settings_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings`,
    );
    await expect(await menu.findByRole('button', { name: m.shell_theme() })).toBeVisible();
    await expect(await menu.findByRole('button', { name: new RegExp(m.shell_language()) })).toBeVisible();
    const tools = menu.getByText(m.shell_account_tools());
    tools.focus();
    await userEvent.keyboard('{Enter}');
    await expect(menu.getByRole('link', { name: m.staff_tools_title() })).toBeVisible();
    expect(menu.getByRole('button', { name: m.account_sign_out() }).offsetHeight).toBeGreaterThanOrEqual(target);
    await closeToTrigger(trigger);
  },
};
export const SignedOut: Story = {
  globals: { visitor: 'guest' },
  play: async (context) => {
    const { canvas, header } = await shellReady(context);
    const signIn = `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}${previewPath}`)}`;
    await expect(await header.findByRole('link', { name: m.account_sign_in() })).toHaveAttribute('href', signIn);
    await expect(creationTrigger(context.canvasElement)).toBeVisible();
    const name = compactPhone() ? m.shell_you() : m.account_menu();
    const trigger = canvas.getByRole('button', { name });
    await userEvent.click(trigger);
    const menu = within(await within(document.body).findByRole('dialog', { name }));
    await expect(menu.getByRole('link', { name: m.shell_sign_up() })).toHaveAttribute(
      'href',
      `${signIn}&screen=signup`,
    );
    await expect(menu.getByRole('button', { name: m.shell_theme() })).toBeVisible();
    await expect(menu.getByRole('button', { name: new RegExp(m.shell_language()) })).toBeVisible();
    await closeToTrigger(trigger);
  },
};
export const NotificationCount: Story = {
  globals: { visitor: 'member' },
  render: () => <ShellPreview session="signed-in" count />,
  play: async (context) => {
    const { canvas, header } = await shellReady(context);
    const surface = compactPhone() ? within(canvas.getByRole('navigation', { name: m.shell_phone_tabs() })) : header;
    await expect(await surface.findByLabelText(m.inbox_unread_count({ count: '23' }))).toBeVisible();
  },
};

export const FoldedCommunities: Story = {
  globals: { visitor: 'member' },
  name: 'Folding Zones and Realms',
  play: async (context) => {
    const { canvas } = await shellReady(context);
    if (compactPhone()) await userEvent.click(canvas.getByRole('button', { name: m.shell_open_navigation() }));
    const navigation = compactPhone()
      ? await within(document.body).findByRole('navigation', { name: m.shell_navigation() })
      : await canvas.findByRole('navigation', { name: m.shell_navigation() });
    const surface = within(navigation);
    const utilities = navigation.querySelector<HTMLElement>('[data-shell-utilities]')!;
    await userEvent.click(utilities.querySelector('summary')!);
    const discover = within(utilities);
    await expect(surface.getByRole('link', { name: m.discover_by_type() })).toHaveAttribute(
      'href',
      `/${getLocale()}/discover`,
    );
    await expect(surface.getByRole('link', { name: m.board_directory_discussion() })).toHaveAttribute(
      'href',
      `/${getLocale()}/discussions`,
    );
    await expect(discover.getByRole('link', { name: productName('lists', getLocale()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/collections`,
    );
    await expect(discover.getByRole('link', { name: m.wikidesk_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/catalogue`,
    );
    await userEvent.click(utilities.querySelector('summary')!);
    const zones = navigation.querySelector<HTMLElement>('[data-shell-navigation-group="zones"]')!;
    const realms = navigation.querySelector<HTMLElement>('[data-shell-navigation-group="realms"]')!;
    const zone = within(zones).getByRole('link', { name: 'Field Notes' });
    const realm = within(realms).getByRole('link', { name: 'Reading together' });
    await expect(zone).toBeVisible();
    await expect(realm).toBeVisible();
    await expect(within(zones).getByRole('link', { name: 'Independent bookshops' })).toHaveAttribute(
      'href',
      `/${getLocale()}/zones/${directoryZoneFixtureIds.zones}`,
    );
    await expect(within(realms).getByRole('link', { name: m.following_kind_realm() })).toHaveAttribute(
      'href',
      `/${getLocale()}/feeds/realms`,
    );
    await expect(surface.queryByRole('link', { name: m.nav_search() })).toBeNull();

    const toggle = within(zones).getByRole('button', { name: m.sidebar_followed_zones() });
    await userEvent.click(toggle);
    await expect(zone).not.toBeVisible();
    await expect(within(zones).queryByRole('link', { name: m.rw_zones_all() })).toBeNull();
    await expect(realm).toBeVisible();
    if (compactPhone()) {
      await userEvent.keyboard('{Escape}');
      await userEvent.click(canvas.getByRole('button', { name: m.shell_open_navigation() }));
      const reopened = await within(document.body).findByRole('navigation', {
        name: m.shell_navigation(),
      });
      await expect(within(reopened).getByRole('button', { name: m.sidebar_followed_zones() })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    } else {
      await userEvent.click(toggle);
      await expect(zone).toBeVisible();
    }
    const visible = compactPhone()
      ? within(await within(document.body).findByRole('navigation', { name: m.shell_navigation() }))
      : surface;
    await expect(visible.getByRole('link', { name: m.realm_directory_all() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/following?kind=realm`,
    );
  },
};
export const CreationActions: Story = {
  globals: { visitor: 'member' },
  render: () => <ShellPreview session="signed-in" />,
  play: async (context) => {
    const { trigger, menu } = await openCreate(context);
    await expect(await menu.findByRole('link', { name: creatorEntryCopy[getLocale()].newBook })).toHaveAttribute(
      'href',
      `/${getLocale()}/studio?books=new`,
    );
    await expect(await menu.findByRole('link', { name: m.studio_account_create() })).toHaveAttribute(
      'href',
      `/${getLocale()}/studio?section=create`,
    );
    await expect(menu.getByRole('link', { name: productName('studio', getLocale()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/studio`,
    );
    await expect(menu.getByRole('link', { name: m.shell_global_discussion() })).toBeVisible();
    await expect(await menu.findByRole('link', { name: m.library_collection_new() })).toHaveAttribute(
      'href',
      `/${getLocale()}/collections/new`,
    );
    await closeToTrigger(trigger);
  },
};
export const RestoringHeader: Story = {
  render: () => <ShellPreview visitor="Signed Out" session="unknown" />,
  play: async (context) => {
    const { header } = await shellReady(context);
    await expect(header.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    await expect(header.queryByRole('link', { name: m.account_sign_in() })).toBeNull();
  },
};
export const UnavailableHeader: Story = {
  render: () => <ShellPreview visitor="Signed Out" session="unavailable" />,
  play: async (context) => {
    const { header } = await shellReady(context);
    const status = header.getByRole('status');
    await expect(status).toHaveTextContent(m.shell_account_unavailable());
    await expect(status).toBeVisible();
    expect(status.getBoundingClientRect().width).toBeGreaterThan(40);
    expect(status.getBoundingClientRect().height).toBeGreaterThan(10);
    await expect(header.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}${previewPath}`)}`,
    );
  },
};
export const CreationMenuPreparing: Story = {
  render: () => <ShellPreview visitor="Signed Out" session="unknown" />,
  play: async (context) => {
    if (!compactPhone()) {
      const { header } = await shellReady(context);
      await expect(header.queryByRole('button', { name: m.shell_create() })).toBeNull();
      return;
    }
    const { menu } = await openCreate(context);
    await expect(menu.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    await expect(menu.queryByRole('link')).toBeNull();
  },
};
export const CreationMenuSignedOut: Story = {
  globals: { visitor: 'guest' },
  play: async (context) => {
    const { trigger, menu } = await openCreate(context);
    await expect(menu.getByRole('link', { name: creatorEntryCopy[getLocale()].newBook })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/studio?books=new`)}`,
    );
    await expect(menu.getByRole('link', { name: m.studio_account_create() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/studio?section=create`)}`,
    );
    await expect(menu.getByRole('link', { name: productName('studio', getLocale()) })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/studio`)}`,
    );
    await expect(menu.getByRole('link', { name: m.shell_global_discussion() })).toBeVisible();
    await expect(menu.queryByRole('link', { name: m.library_collection_new() })).toBeNull();
    await closeToTrigger(trigger);
  },
};
export const CreationMenuUnavailable: Story = {
  render: () => <ShellPreview visitor="Signed Out" session="unavailable" />,
  play: async (context) => {
    if (!compactPhone()) {
      const { header } = await shellReady(context);
      await expect(header.queryByRole('button', { name: m.shell_create() })).toBeNull();
      return;
    }
    const { menu } = await openCreate(context);
    await expect(menu.getByRole('status')).toHaveTextContent(m.shell_account_unavailable());
    await expect(menu.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}${previewPath}`)}`,
    );
    await expect(menu.queryByRole('link', { name: m.library_collection_new() })).toBeNull();
  },
};
export const LongLabels: Story = {
  render: () => <ShellPreview longLabels />,
  play: async (context) => {
    await shellReady(context);
  },
};
export const LongLabelsCreate: Story = {
  globals: { visitor: 'member' },
  render: () => <ShellPreview longLabels />,
  play: async (context) => {
    const { trigger, menu } = await openCreate(context);
    const link = await menu.findByRole('link', { name: longCreationLabel() });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/my/contexts/new`);
    await expect(link).toBeVisible();
    expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth + 1);
    await closeToTrigger(trigger);
  },
};
export const NavigationDrawer: Story = {
  globals: { visitor: 'member' },
  render: () => <ShellPreview longLabels />,
  play: async (context) => {
    const { canvas } = await shellReady(context);
    if (!compactPhone()) return;
    const trigger = canvas.getByRole('button', { name: m.shell_open_navigation() });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = within(await within(document.body).findByRole('dialog', { name: m.shell_navigation() }));
    await expect(menu.getByRole('link', { name: m.nav_home() })).toHaveAttribute('href', `/${getLocale()}`);
    await expect(menu.getByRole('link', { name: m.rw_zones_all() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/following?kind=zone`,
    );
    await closeToTrigger(trigger);
  },
};

export const CurrentWorkspaceNavigation: Story = {
  globals: { visitor: 'member' },
  render: () => <ShellPreview workspace />,
  play: async (context) => {
    const { canvas, main } = await shellReady(context);
    if (compactPhone()) await userEvent.click(canvas.getByRole('button', { name: m.shell_open_navigation() }));
    else {
      const expand = canvas.queryByRole('button', { name: m.shell_expand_navigation() });
      if (expand) await userEvent.click(expand);
    }
    const region = await within(document.body).findByRole('region', { name: m.studio_workspace_navigation() });
    await expect(region).toBeVisible();
    const rail = region.closest('nav')!;
    expect(
      rail.querySelector('[data-shell-primary-links],[data-shell-navigation-group],[data-shell-utilities]'),
    ).toBeNull();
    expect(within(rail).queryByRole('region', { name: m.library_following_heading() })).toBeNull();
    expect(document.querySelectorAll('[data-shell-context-navigation]')).toHaveLength(1);
    expect(main.queryByRole('region', { name: m.studio_workspace_navigation() })).toBeNull();
    await expect(within(region).getByRole('link', { name: m.book_reader_root() })).toHaveAttribute(
      'aria-current',
      'location',
    );
    if (compactPhone()) await userEvent.keyboard('{Escape}');
  },
};

export const CollapsedWorkspaceNavigation: Story = {
  globals: { visitor: 'member' },
  render: () => <ShellPreview workspace />,
  play: async (context) => {
    const { canvas, main } = await shellReady(context);
    if (compactPhone()) return;
    const expand = canvas.queryByRole('button', { name: m.shell_expand_navigation() });
    if (expand) await userEvent.click(expand);
    const editor = main.getByRole('textbox', { name: m.studio_workspace_title() });
    await userEvent.clear(editor);
    await userEvent.type(editor, 'Keep this unsaved title');
    await userEvent.click(canvas.getByRole('button', { name: m.shell_collapse_navigation() }));
    const reopen = canvas.getByRole('button', { name: m.shell_expand_navigation() });
    await expect(reopen).toHaveFocus();
    await expect(canvas.queryByRole('navigation', { name: m.shell_navigation() })).toBeNull();
    await waitFor(() => expect(document.querySelector('[data-shell-context-navigation]')).toBeNull());
    await expect(editor).toHaveValue('Keep this unsaved title');
    await waitFor(() => {
      const gap = context.canvasElement.querySelector('[data-slot="sidebar-gap"]')!;
      expect(gap.getBoundingClientRect().width).toBe(0);
    });
    await userEvent.click(reopen);
    const region = await within(document.body).findByRole('region', { name: m.studio_workspace_navigation() });
    await expect(region).toBeVisible();
    await expect(editor).toHaveValue('Keep this unsaved title');
  },
};

export const WorkspaceNavigationDrawer: Story = {
  render: () => <ShellPreview workspace />,
  play: async (context) => {
    const { canvas, main } = await shellReady(context);
    if (!compactPhone()) return;
    const editor = main.getByRole('textbox', { name: m.studio_workspace_title() });
    await userEvent.clear(editor);
    await userEvent.type(editor, 'Keep this unsaved title');
    const trigger = canvas.getByRole('button', { name: m.shell_open_navigation() });
    const open = async () => {
      trigger.focus();
      await userEvent.keyboard('{Enter}');
      const dialog = await within(document.body).findByRole('dialog', { name: m.shell_navigation() });
      await expect(dialog).toHaveAttribute('data-swipe-direction', 'left');
      const region = await within(dialog).findByRole('region', { name: m.studio_workspace_navigation() });
      expect(document.querySelectorAll('[data-shell-context-navigation]')).toHaveLength(1);
      return within(region);
    };
    await open();
    await closeToTrigger(trigger);
    await waitFor(() => expect(document.querySelector('[data-shell-context-navigation]')).toBeNull());
    const contents = await open();
    contents.getByRole('link', { name: m.book_reader_contents() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await waitFor(() => expect(document.querySelector('[data-shell-context-navigation]')).toBeNull());
    await expect(editor).toHaveValue('Keep this unsaved title');
  },
};

import { pickText } from '@rezics/composition';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLocation } from '@tanstack/react-router';
import { useLayoutEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ContextCreateView, ContextDetailView, ContextDirectoryView } from '../../../features/contexts/view';
import { ContextSubjectReturn } from '../../../features/contexts/subject-return';
import { EditorialContextWorkspace } from '../../../features/catalogue/editorial-context-view';
import type { EditorialTransport } from '../../../features/catalogue/editorial-context';
import { subjectViewHref } from '../../../subject/subject-href';
import { contextFixture, fixtureId, type Scenario } from '../../../features/contexts/fixtures';
import { directoryInput, unavailable, type Result, type Workspace } from '../../../features/contexts/model';
import { type DirectoryScope, useDirectoryWindow } from '../../../features/contexts/directory-return';
import type { DirectoryWindowNavigation } from '../../../features/contexts/directory-window-navigation';
import { longContextTitle, multilingualContexts, policies } from './context-examples';
import { contextsNavigation } from '../../../features/contexts/navigation';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { navigationPathname } from '../../../shell/navigation';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const reviewSubject = { id: '018f1234-5678-7000-8000-000000000022', label: 'Kokoro' };
const rereadSubject = { id: reviewSubject.id, label: 'Kokoro (The Heart of Things)' };
const resultsPath = '/my/contexts?query=Readers&cursor=opaque%2B%2Fpage%3D%3D';
type WorkspaceScenario =
  | Scenario
  | 'directory-sparse'
  | 'loading'
  | 'search-empty'
  | 'directory-deleted'
  | 'directory-multilingual';

function storyAddress(scenario: WorkspaceScenario): { fixture: Scenario; path?: string } {
  switch (scenario) {
    case 'directory':
    case 'directory-multilingual':
    case 'empty':
      return { fixture: 'empty', path: '/my/contexts' };
    case 'loading':
      return { fixture: 'directory', path: '/my/contexts' };
    case 'directory-sparse':
      return { fixture: 'directory-review', path: '/my/contexts?query=Readers' };
    case 'unavailable':
    case 'directory-review':
      return { fixture: 'directory-review', path: resultsPath };
    case 'stale':
      return { fixture: 'stale', path: '/my/contexts?query=Readers&cursor=expired' };
    case 'directory-deleted':
      return { fixture: 'deleted', path: '/my/contexts?deleted=true' };
    case 'search-empty':
      return { fixture: 'active', path: '/my/contexts?query=No%20matches' };
    case 'create':
    case 'create-denied':
      return { fixture: scenario, path: '/my/contexts/new' };
    default:
      return { fixture: scenario };
  }
}

function WorkspaceStory({ scenario = 'directory' }: { scenario?: WorkspaceScenario }) {
  const source = storyAddress(scenario);
  const fixture = useMemo(() => contextFixture(source.fixture), [source.fixture, scenario]);
  const path = source.path ?? `/my/contexts/${fixture.id}`;
  return (
    <PatternStory path={path} visitor="Signed In">
      <AppShell navigation={contextsNavigation}>
        <WorkspaceVisit fixture={fixture} scenario={scenario} />
      </AppShell>
    </PatternStory>
  );
}

function WorkspaceVisit({
  fixture,
  scenario,
}: {
  fixture: ReturnType<typeof contextFixture>;
  scenario: WorkspaceScenario;
}) {
  const { pathname, searchStr } = useLocation();
  const entries = useMemo(() => {
    if (scenario === 'directory-multilingual') return [...multilingualContexts().slice(0, 6), fixture];
    return scenario === 'directory' ? [...multilingualContexts(), fixture] : [];
  }, [scenario, fixture]);
  const locale = getLocale();
  const path = navigationPathname({ locale, pathname });
  const input = directoryInput(Object.fromEntries(new URLSearchParams(searchStr)));
  const directoryScope = useMemo(
    () => ({ key: entries.length ? entries : fixture, version: scenario }),
    [entries, fixture, scenario],
  );
  const navigation = useDirectoryWindow(directoryScope, locale, path === '/my/contexts' ? input : undefined);
  const context = new URLSearchParams(searchStr).get('context');
  const reviewed = entries.find((entry) => entry.id === context) ?? fixture;
  if (
    [reviewSubject, rereadSubject].some(
      (subject) =>
        `/${locale}${path}${searchStr}` ===
        subjectViewHref(subject, locale, 'context-review', `?context=${reviewed.id}`),
    )
  )
    return <ReviewWorkspace fixture={reviewed} scope={directoryScope} />;
  const selected = entries.find((entry) => path === `/my/contexts/${entry.id}`);
  if (!selected && path !== '/my/contexts' && path !== '/my/contexts/new' && path !== `/my/contexts/${fixture.id}`)
    return null;
  return (
    <WorkspacePage
      key={path + searchStr}
      fixture={selected ?? fixture}
      navigation={navigation}
      directoryScope={directoryScope}
      entries={entries}
      scenario={scenario}
      input={input}
      path={path}
    />
  );
}

function ReviewWorkspace({ fixture, scope }: { fixture: ReturnType<typeof contextFixture>; scope: DirectoryScope }) {
  const transport = useMemo<EditorialTransport>(
    () => ({
      async read({ id }) {
        const read = await fixture.api.detail(id);
        return read.kind === 'ready' ? { ok: true, ...read.value } : { ok: false, reason: 'unavailable' };
      },
      creation: async () => fixture.initialCreation(),
      submit: async () => ({ ok: false, reason: 'denied' }),
    }),
    [fixture],
  );
  return (
    <article className="mx-auto w-full max-w-4xl space-y-8">
      <h1 className="text-2xl font-semibold">{m.context_title()}</h1>
      <EditorialContextWorkspace id={fixture.id} locale={getLocale()} transport={transport}>
        {(context) => (
          <ContextSubjectReturn
            scope={scope}
            locale={getLocale()}
            context={context}
            subject={reviewSubject.id}
            live={() => fixture.initialDetail().kind === 'ready'}
          />
        )}
      </EditorialContextWorkspace>
    </article>
  );
}

function WorkspacePage({
  directoryScope,
  navigation,
  entries,
  fixture,
  scenario,
  input,
  path,
}: {
  fixture: ReturnType<typeof contextFixture>;
  scenario: WorkspaceScenario;
  directoryScope: DirectoryScope;
  navigation: DirectoryWindowNavigation | undefined;
  entries: ReturnType<typeof contextFixture>[];
  input: ReturnType<typeof directoryInput>;
  path: string;
}) {
  const locale = getLocale();
  const restoreChoice = useMemo(
    () => async (id: string, signal: AbortSignal) => {
      signal.throwIfAborted();
      if (id !== rereadSubject.id || fixture.initialDetail().kind !== 'ready') return null;
      return { id, context: fixture.id, title: rereadSubject.label, lang: 'en', type: 'core:book' };
    },
    [fixture],
  );
  const [directory, setDirectory] = useState(() => {
    const supplied = fixture.initialDirectory(input);
    if (scenario === 'unavailable' && input.cursor) return { ...supplied, page: unavailable };
    if (entries.length && supplied.page.kind === 'ready') {
      const matching = entries.flatMap((entry) => {
        const { page } = entry.initialDirectory({
          deleted: input.deleted,
          limit: input.limit,
          ...(input.query ? { query: input.query } : {}),
        });
        return page.kind === 'ready' ? page.value.contexts : [];
      });
      const start = input.cursor ? matching.findIndex((entry) => entry.id === input.cursor) : 0;
      if (start < 0) return { ...supplied, page: { kind: 'stale' as const } };
      supplied.page.value.contexts = matching.slice(start, start + input.limit);
      supplied.page.value.next = matching[start + input.limit]?.id ?? null;
    }
    return supplied;
  });
  const [admitted, setAdmitted] = useState(false);
  useLayoutEffect(() => {
    if (!navigation) return;
    const movement = navigation.request(input.cursor, true);
    if (directory.page.kind === 'ready') navigation.accept(input.cursor, movement);
    else navigation.failed();
    setAdmitted(true);
  }, [navigation, input.cursor, directory]);
  const [detail, setDetail] = useState<Result<Workspace>>(() => fixture.initialDetail());
  const [creation, setCreation] = useState(() => fixture.initialCreation());
  const readDetail = async () => setDetail(await fixture.api.detail(fixture.id));
  return path === '/my/contexts/new' ? (
    <ContextCreateView
      locale={locale}
      actions={creation}
      settings={policies}
      loadSettings={async () => policies}
      reload={async () => setCreation(await fixture.api.creation())}
      submit={fixture.api.submit}
    />
  ) : path === '/my/contexts' ? (
    <ContextDirectoryView
      locale={locale}
      directoryScope={directoryScope}
      input={input}
      {...(navigation ? { navigation } : {})}
      data={scenario === 'loading' || !admitted ? null : directory}
      reload={async () => {
        setAdmitted(false);
        setDirectory(await fixture.api.list(input));
      }}
    />
  ) : (
    <ContextDetailView
      id={fixture.id}
      directoryScope={directoryScope}
      locale={locale}
      data={detail}
      restoreChoice={restoreChoice}
      settings={policies}
      reload={readDetail}
      submit={async (command) => {
        const result = await fixture.api.submit(command);
        if (result.kind === 'confirmed') setDetail(result.current);
        return result;
      }}
      search={async () => [
        {
          id: reviewSubject.id,
          title: reviewSubject.label,
          types: ['core:book'],
          typeLabel: m.work_franchise_kind_book(),
          cover: null,
        },
      ]}
    />
  );
}
const meta = {
  id: 'context-workspace',
  title: 'Catalogue/Editorial Workspace/Editorial Workspace',
  component: WorkspaceStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Synthetic native DTO and agreed directory/lifecycle responses, scoped to each story. Review every behavior at phone390 and desktop1280 using viewport globals, all eight locale globals and both themes. No native or visual acceptance is claimed.',
      },
    },
  },
} satisfies Meta<typeof WorkspaceStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Directory: Story = { args: { scenario: 'directory' } };
export const SparseDirectory: Story = {
  args: { scenario: 'directory-sparse' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: m.ctxw_title() });
    await expect(within(list).getByRole('link')).toHaveAttribute('href', `/${getLocale()}/my/contexts/${fixtureId}`);
    await expect(canvas.queryByText(m.ctxw_empty_page())).toBeNull();
    expect(canvasElement.querySelector('nav a[rel="prev"]')).toBeNull();
  },
};
export const ReviewFromResults: Story = {
  args: { scenario: 'directory-review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: m.ctxw_title() });
    const link = within(list).getByRole('link');
    const directory = `/${getLocale()}/my/contexts`;
    await expect(link).toHaveAttribute('href', `${directory}/${fixtureId}`);
    link.focus();
    await userEvent.keyboard('{Enter}');
    const picker = await canvas.findByRole('combobox', { name: m.ctxw_choose_subject() });
    await expect(picker).toHaveValue('');
    await expect(canvas.queryByRole('link', { name: m.ctxw_review_subject() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.ctxw_delete() })).toBeDisabled();
    await userEvent.type(picker, 'Kokoro');
    await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Kokoro/ });
    await userEvent.keyboard('{ArrowDown}{Enter}');
    const review = await canvas.findByRole('link', { name: m.ctxw_review_subject() });
    await expect(review).toHaveAccessibleDescription(`Kokoro ${m.work_franchise_kind_book()}`);
    const destination = new URL(review.getAttribute('href')!, 'https://rezics.local');
    await expect(destination.pathname).toMatch(
      new RegExp(`^/${getLocale()}/subjects/018f1234-5678-7000-8000-000000000022/[^/]+/context-review$`),
    );
    await expect(destination.search).toBe(`?context=${fixtureId}`);
    review.focus();
    await userEvent.keyboard('{Enter}');
    const chooser = await canvas.findByRole('link', { name: m.rwctxsubject_return() });
    await expect(chooser).toHaveAttribute('href', `${directory}/${fixtureId}`);
    chooser.focus();
    await userEvent.keyboard('{Enter}');
    const returnedPicker = await canvas.findByRole('combobox', { name: m.ctxw_choose_subject() });
    const reopened = await canvas.findByRole('link', { name: m.ctxw_review_subject() });
    await expect(returnedPicker).toHaveFocus();
    await expect(returnedPicker).toHaveValue(rereadSubject.label);
    await expect(reopened).toHaveAccessibleDescription(`${rereadSubject.label} ${m.rwctxrestore_recent()}`);
    await expect(reopened).toHaveAttribute(
      'href',
      subjectViewHref(rereadSubject, getLocale(), 'context-review', `?context=${fixtureId}`),
    );
    reopened.focus();
    await userEvent.keyboard('{Enter}');
    const again = await canvas.findByRole('link', { name: m.rwctxsubject_return() });
    await expect(again).toHaveAttribute('href', `${directory}/${fixtureId}`);
    await userEvent.click(again);
    await canvas.findByRole('link', { name: m.ctxw_review_subject() });
    const back = canvas.getByRole('link', { name: m.wikicontextnav_return() });
    await expect(back).toHaveAttribute('href', `${directory}?query=Readers&cursor=opaque%2B%2Fpage%3D%3D`);
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await canvas.findByRole('list', { name: m.ctxw_title() });
    await expect(within(returned).getByRole('link')).toHaveFocus();
    await expect(canvas.getByRole('searchbox', { name: m.ctxw_search() })).toHaveValue('Readers');
    await expect(canvas.getByRole('link', { name: m.ctxw_active() })).toHaveAttribute('aria-current', 'page');
  },
};
export const DirectoryReturn: Story = {
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const directory = `/${getLocale()}/my/contexts`;
    await canvas.findByText(m.ctxw_empty());
    const create = within(canvas.getByRole('main')).getByRole('link', { name: m.ctxw_create() });
    await expect(create).toHaveAttribute('href', `${directory}/new`);
    create.focus();
    await userEvent.keyboard('{Enter}');
    const title = 'Night Train · Editorial notes';
    await userEvent.type(await canvas.findByRole('textbox', { name: m.ctxw_label() }), title);
    await userEvent.click(canvas.getByRole('button', { name: m.ctxw_create() }));
    const open = await canvas.findByRole('link', { name: m.ctxw_open() });
    await expect(open).toHaveAttribute('href', `${directory}/${fixtureId}`);
    await expect(canvas.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await userEvent.click(open);
    await canvas.findByRole('combobox', { name: m.ctxw_choose_subject() });
    await expect(canvas.getByRole('heading', { level: 1, name: title })).toBeVisible();
    const back = within(canvas.getByRole('main')).getByRole('link', { name: m.ctxw_title() });
    await expect(back).toHaveAttribute('href', directory);
    await userEvent.click(back);
    const list = await canvas.findByRole('list', { name: m.ctxw_title() });
    await expect(within(list).getByRole('link', { name: title })).toHaveAttribute('href', `${directory}/${fixtureId}`);
  },
};

export const MultilingualDirectory: Story = {
  args: { scenario: 'directory-multilingual' },
  play: async ({ canvasElement }) => {
    const list = await within(canvasElement).findByRole('list', { name: m.ctxw_title() });
    const heading = within(list).getByRole('heading', { name: longContextTitle, level: 2 });
    await expect(heading).toHaveAttribute('lang', 'ja');
    const primary = within(list).getByRole('link', { name: longContextTitle });
    primary.focus();
    await expect(primary).toHaveFocus();
    await userEvent.tab();
    await expect(within(list).getByRole('link', { name: '一起閱讀的讀者' })).toHaveFocus();
    await expect(within(list).getByRole('heading', { name: '一起閱讀的讀者' })).toHaveAttribute('lang', 'zh-Hant');
  },
};
export const DeletedDirectory: Story = {
  args: { scenario: 'directory-deleted' },
  play: async ({ canvasElement }) => {
    const list = await within(canvasElement).findByRole('list', { name: m.ctxw_title() });
    await expect(within(list).getByRole('heading', { level: 2 })).toBeVisible();
    await expect(within(list).getByText(m.ctxw_community())).toBeVisible();
    await expect(list.querySelector('time')).toHaveAttribute('datetime', '2026-10-31T10:00:00Z');
    await expect(within(canvasElement).getByRole('link', { name: m.ctxw_deleted() })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await userEvent.click(within(list).getByRole('link'));
    const canvas = within(canvasElement);
    const back = await canvas.findByRole('link', { name: m.wikicontextnav_return() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/my/contexts?deleted=true`);
    await expect(canvas.queryByRole('combobox', { name: m.ctxw_choose_subject() })).toBeNull();
    await userEvent.click(back);
    await canvas.findByRole('list', { name: m.ctxw_title() });
    await expect(canvas.getByRole('link', { name: m.ctxw_deleted() })).toHaveAttribute('aria-current', 'page');
  },
};
export const Empty: Story = {
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.ctxw_empty())).toBeVisible();
    await expect(canvas.queryByRole('list', { name: m.ctxw_title() })).toBeNull();
  },
};
export const SearchEmpty: Story = {
  args: { scenario: 'search-empty' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.ctxw_no_matches())).toBeVisible();
    await expect(canvas.getByRole('searchbox', { name: m.ctxw_search() })).toHaveValue('No matches');
    await expect(canvas.getByRole('link', { name: m.library_labels_address_clear() })).toHaveAttribute(
      'href',
      `/${getLocale()}/my/contexts`,
    );
    await expect(canvas.queryByRole('list', { name: m.ctxw_title() })).toBeNull();
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
export const StaleCursor: Story = { args: { scenario: 'stale' } };
export const Create: Story = { args: { scenario: 'create' } };
export const ReviewBeforeCreate: Story = {
  args: { scenario: 'create' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      await canvas.findByRole('textbox', { name: m.ctxw_label() }),
      'Night Train · Translation workshop',
    );
    const policy = pickText(policies.snapshot.contexts.editorial!.labels, getLocale()).text;
    await userEvent.click(canvas.getByRole('radio', { name: policy }));
    await userEvent.type(canvas.getByRole('searchbox', { name: m.ctxw_policy_filter() }), 'absent{Enter}');
    await expect(canvas.getByText(m.rw_curation_policy_empty())).toBeVisible();
    await expect(canvas.getByRole('radio', { name: policy })).toBeChecked();
    await expect(canvas.getByText(m.ctxw_suppress())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.ctxw_create() }));
    await expect(await canvas.findByText(m.ctxw_confirmed())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.ctxw_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/my/contexts/${fixtureId}`,
    );
  },
};
export const CreateDenied: Story = {
  args: { scenario: 'create-denied' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = within(await canvas.findByRole('main'));
    const denied = await main.findByText(m.ctxw_denied());
    const field = main.getByRole('textbox', { name: m.ctxw_label() });
    await expect(denied.getBoundingClientRect().bottom).toBeLessThanOrEqual(field.getBoundingClientRect().top);
    await userEvent.type(field, 'Workshop notes');
    await expect(canvas.getByRole('button', { name: m.ctxw_create() })).toBeDisabled();
    await expect(canvas.getByText(m.ctxw_denied())).toBeVisible();
  },
};
export const Active: Story = { args: { scenario: 'active' } };
export const Global: Story = {
  args: { scenario: 'global' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.ctxw_global_help())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.ctxw_delete() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.ctxw_restore() })).toBeNull();
  },
};
export const ReadOnly: Story = {
  args: { scenario: 'read-only' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picker = await canvas.findByRole('combobox', { name: m.ctxw_choose_subject() });
    await expect(canvas.queryByRole('link', { name: m.wikicontextnav_return() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.ctxw_delete() })).toBeDisabled();
    await expect(canvas.queryByRole('link', { name: m.ctxw_review_subject() })).toBeNull();
    await userEvent.type(picker, 'Kokoro');
    await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Kokoro/ });
    await userEvent.keyboard('{ArrowDown}{Enter}');
    const review = await canvas.findByRole('link', { name: m.ctxw_review_subject() });
    await expect(review).toHaveAttribute('href', expect.stringContaining(`/context-review?context=${fixtureId}`));
    await expect(review).toHaveAttribute(
      'href',
      expect.stringContaining('/subjects/018f1234-5678-7000-8000-000000000022/'),
    );
  },
};
export const PermissionUnavailable: Story = { args: { scenario: 'permission-unavailable' } };
export const Deleted: Story = { args: { scenario: 'deleted' } };
export const Revoked: Story = { args: { scenario: 'revoked' } };
export const Expired: Story = {
  args: { scenario: 'expired' },
  play: async ({ canvasElement }) => {
    await confirmLifecycle(canvasElement, true);
    expect(await within(canvasElement).findByText(m.ctxw_conflict())).toBeVisible();
  },
};
export const RetentionHold: Story = {
  args: { scenario: 'hold' },
  play: async ({ canvasElement }) => {
    await confirmLifecycle(canvasElement, true);
    expect(await within(canvasElement).findByText(m.ctxw_conflict())).toBeVisible();
  },
};

async function confirmLifecycle(canvasElement: HTMLElement, restore = false) {
  const label = restore ? m.ctxw_restore() : m.ctxw_delete();
  await userEvent.click(await within(canvasElement).findByRole('button', { name: label }));
  const dialog = await within(document.body).findByRole('alertdialog');
  await userEvent.click(within(dialog).getByRole('button', { name: label }));
}
export const Delete: Story = {
  args: { scenario: 'active' },
  play: async ({ canvasElement }) => {
    await confirmLifecycle(canvasElement);
    expect(await within(canvasElement).findByText(m.ctxw_deleted_help())).toBeVisible();
  },
};
export const Restore: Story = {
  args: { scenario: 'deleted' },
  play: async ({ canvasElement }) => {
    await confirmLifecycle(canvasElement, true);
    expect(await within(canvasElement).findByRole('heading', { name: m.ctxw_settings() })).toBeVisible();
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    await confirmLifecycle(canvasElement);
    expect(await within(canvasElement).findByText(m.ctxw_conflict())).toBeVisible();
  },
};
export const UnknownOutcome: Story = {
  args: { scenario: 'unknown' },
  play: async ({ canvasElement }) => {
    await confirmLifecycle(canvasElement);
    await userEvent.click(await within(canvasElement).findByRole('button', { name: m.ctxw_retry_same() }));
    expect(await within(canvasElement).findByText(m.ctxw_deleted_help())).toBeVisible();
  },
};
export const ConfirmedRereadUnavailable: Story = {
  args: { scenario: 'reread-unavailable' },
  play: async ({ canvasElement }) => {
    await confirmLifecycle(canvasElement);
    expect(await within(canvasElement).findByText(m.ctxw_confirmed())).toBeVisible();
    expect(within(canvasElement).queryByText('Readers’ selections')).toBeNull();
  },
};

// Illustrative supplied references only; these examples do not claim native or visual acceptance.
const longSettingsId = `illustrative:settings/${'long-reference-'.repeat(24)}`;
const longRelease = `illustrative-release-${'abcdef0123456789'.repeat(24)}`;
function ReaderExample({
  empty,
  pair = false,
  rtl = false,
}: {
  empty?: 'settings' | 'defaults';
  pair?: boolean;
  rtl?: boolean;
}) {
  const fixture = useMemo(() => contextFixture('read-only'), []);
  const data = useMemo(() => {
    const supplied = fixture.initialDetail();
    if (supplied.kind === 'ready' && supplied.value.context) {
      supplied.value.context.settings = empty === 'settings' ? null : { id: longSettingsId, release: longRelease };
      supplied.value.context.defaults =
        empty === 'defaults'
          ? {}
          : Object.fromEntries(
              Array.from({ length: 64 }, (_, index) => [
                `illustrative:property/${64 - index}/${'long-key-'.repeat(24)}`,
                index % 2 === 0 ? 'inherit' : 'suppress',
              ]),
            );
    }
    return supplied;
  }, [fixture, empty]);
  const locale = getLocale();
  return (
    <PatternStory path={`/my/contexts/${fixture.id}`} visitor="Signed In">
      <AppShell navigation={contextsNavigation}>
        <div dir={rtl ? 'rtl' : 'ltr'} className="space-y-10">
          <ContextDetailView
            id={fixture.id}
            locale={locale}
            data={data}
            submit={fixture.api.submit}
            reload={async () => {}}
          />
          {pair ? (
            <ContextDetailView
              id={fixture.id}
              locale={locale}
              data={data}
              submit={fixture.api.submit}
              reload={async () => {}}
            />
          ) : null}
        </div>
      </AppShell>
    </PatternStory>
  );
}
async function readTechnicalDetails({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const reference = canvasElement.querySelector<HTMLButtonElement>(
    `[data-details-label="${m.ctx_reader_settings_details()}"] button`,
  )!;
  await expect(reference).toBeVisible();
  await expect(canvas.queryByText(longSettingsId)).toBeNull();
  const details = await openResourceDetails(canvasElement, m.ctx_reader_settings_details());
  await expect(details.getByText(longSettingsId)).toBeVisible();
  await expect(details.getByText(longRelease)).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(reference).toHaveFocus());
  await userEvent.tab();
  const rule = canvas.getAllByText(m.ctx_reader_rule_reference({ number: 1 }))[0]!;
  await expect(rule).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(within(rule.closest('details')!).getByText(m.ctx_reader_property_key())).toBeVisible();
}
export const Reader: Story = {
  name: 'Inspect long property rules',
  render: () => <ReaderExample />,
};

export const ReaderKeyboard: Story = {
  ...Reader,
  name: 'Return to settings with Escape',
  tags: ['!dev'],
  play: readTechnicalDetails,
};

export const ReaderRtl: Story = {
  render: () => <ReaderExample rtl />,
  play: readTechnicalDetails,
};

export const ReaderNoSettings: Story = { render: () => <ReaderExample empty="settings" /> };
export const ReaderNoDefaults: Story = { render: () => <ReaderExample empty="defaults" /> };
export const IndependentReaders: Story = {
  render: () => <ReaderExample pair />,
  play: async (context) => {
    await readTechnicalDetails(context);
    const panels = context.canvasElement.querySelectorAll('article');
    await expect(panels).toHaveLength(2);
    await expect(panels[0]!.querySelectorAll('details[open]')).toHaveLength(1);
    await expect(panels[1]!.querySelectorAll('details[open]')).toHaveLength(0);
  },
};

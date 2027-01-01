import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  bugsSection,
  comparingEditions,
  featured,
  prepareManagedDiscussions,
  readingSection,
  verifiedModel,
} from '../../../kernel/fake/managed-classification';
import { prepareDiscussionViews } from '../../../kernel/fake/discussion-views';
import { japaneseEdition, linkedModel } from '../../../kernel/fake/realm-discovery';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  interfaceRealmDiscussionThreads,
  participationAccountId,
  prepareRealmParticipationFixture,
} from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { subjectPublicationHref } from '../../../features/pages/subject-community-navigation';
import myRealms from '../../../kernel/recorded/my-realms.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { notificationPreferenceTarget } from '../../../settings/notification-target';
import { managedHref, type ManagedFilters } from '../../../community/realm-community/managed-address';
import { threadHref } from '../../../threads/thread-href';
import { PageStory, pageReady } from '../../page';
import { readerId } from '../../account/account-access/fixtures';

const first = interfaceRealmDiscussionThreads[0]!;
const comparison = interfaceRealmDiscussionThreads[4]!;
function render(
  query: ManagedFilters | 'thread' | (() => string),
  scenario: Parameters<typeof prepareManagedDiscussions>[0] = 'current',
  accountId: string | null = realmSettingsOwnerId,
  views: Parameters<typeof prepareDiscussionViews>[1] = 'current',
  change?: Parameters<typeof prepareManagedDiscussions>[1] | 'read-only',
) {
  const path = () => {
    if (typeof query === 'function') return query();
    return query === 'thread' ? threadHref(first) : managedHref('/realms/' + interfaceRealmId, query);
  };
  const prepareFixture = () => {
    const requests = prepareStoryServerRequests();
    const release = prepareManagedDiscussions(scenario, change === 'read-only' ? undefined : change);
    const leave =
      accountId === participationAccountId
        ? prepareRealmParticipationFixture(change !== 'read-only', change === 'read-only' ? 'read-only' : 'allowed')
        : undefined;
    const clearViews = accountId && prepareDiscussionViews(accountId, views);
    return () => {
      if (clearViews) clearViews();
      leave?.();
      release();
      requests();
    };
  };
  return () => (
    <PageStory
      visitor={accountId ? 'Signed In' : 'Signed Out'}
      credentialMode={accountId ? 'session' : 'anonymous'}
      {...(accountId ? { accountId } : {})}
      path={change === 'across-sections' ? (questionTabPath() ?? path()) : path()}
      prepareFixture={prepareFixture}
      previewNewTabs={change === 'across-sections' ? questionTab : scenario === 'bugs'}
    />
  );
}
const meta = {
  title: 'Realms/Realm - Readers Across Languages/Realm classifications',
  id: 'realms-readers-across-languages-managed',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'realm.discussion_subjects',
      'realm.discussion_classifications',
      'realm.discussion_search',
      'realm.discussion_classifications_set',
      'realm.discussion_fields_set',
    ],
  },
  render: render({}),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await waitFor(
      () => {
        const ready =
          context.canvasElement.querySelector(
            '[data-discovery-heading="results"], [data-slot="thread-classification"]',
          ) ?? view.queryByRole('link', { name: m.rcm_sign_in() });
        expect(ready).toBeVisible();
      },
      { timeout: 8000 },
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Directory: Story = {};
export const RecentActivity: Story = {
  parameters: { admitted: ['realm_discussion_directory'] },
  render: render({ sort: 'active' }),
};
export const RecentActivityGuest: Story = {
  parameters: { admitted: ['realm_discussion_directory'] },
  render: render({ sort: 'active' }, 'current', null),
};
export const UnansweredQuestions: Story = {
  render: render({ questionsOnly: 'yes', replyStatus: 'unaccepted', sort: 'active' }),
};

export const ReadOnlyManager: Story = {
  parameters: {
    admitted: [
      'realm_discussion_classification',
      'realm.discussion_subjects',
      'realm.discussion_classifications',
      'realm.discussion_search',
    ],
  },
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await expect(await view.findByRole('navigation', { name: m.rcm_browse() })).toBeVisible();
    await expect(view.queryByRole('link', { name: m.rcm_configure() })).toBeNull();
  },
};
const publicDirectory = { admitted: ['realm_discussion_directory'] };
const combined = { filters: comparingEditions + ',' + featured, subjectId: linkedModel.id };
export const Guest: Story = { parameters: publicDirectory, render: render(combined, 'current', null) };
export const RefineModel: Story = {
  tags: ['interaction', '!dev'],
  parameters: publicDirectory,
  render: render({ subjectId: linkedModel.id }, 'current', null),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const directory = () => view.findByRole('navigation', { name: m.rcm_browse() });
    await expect(await view.findByRole('link', { name: first.title! })).toBeVisible();
    const status = within(await directory()).getByRole('link', { name: /Featured/ });
    await expect(status.getAttribute('href')).toContain('subject=' + linkedModel.id);
    await userEvent.click(status);
    const result = await view.findByRole('link', { name: comparison.title! });
    await expect(result).toBeVisible();
    await expect(view.queryByRole('link', { name: interfaceRealmDiscussionThreads[1]!.title! })).toBeNull();
    const section = within(await directory()).getByRole('link', { name: /Comparing editions/ });
    await expect(section).toHaveAccessibleDescription('Compare passages, translations or printings side by side.');
    const query = new URL(section.getAttribute('href')!, 'https://rezics.invalid').searchParams;
    await expect(query.get('subject')).toBe(linkedModel.id);
    await expect(query.get('filters')?.split(',')).toEqual([featured, comparingEditions]);
    await userEvent.click(section);
    await expect(await view.findByRole('link', { name: comparison.title! })).toBeVisible();
    const other = within(await directory()).getByRole('link', { name: /Book club/ });
    const move = new URL(other.getAttribute('href')!, 'https://rezics.invalid').searchParams;
    await expect(move.get('subject')).toBe(linkedModel.id);
    await expect(move.get('filters')?.split(',')).toHaveLength(2);
    await expect(move.get('filters')).toContain(featured);
    await expect(move.get('filters')).not.toContain(comparingEditions);
  },
};
export const MissingStarter: Story = { parameters: publicDirectory, render: render(combined, 'missing-starter', null) };
export const GuestClosed: Story = { parameters: { admitted: [] }, render: render(combined, 'current', null) };
export const PublicForMember: Story = {
  parameters: publicDirectory,
  render: render(combined, 'current', first.authorId),
};
export const Section: Story = { render: render({ filters: comparingEditions }) };
export const Combined: Story = {
  render: render({ filters: comparingEditions + ',' + featured, subjectId: linkedModel.id }),
};
const editionQuestions = {
  filters: bugsSection,
  subjectId: japaneseEdition.id,
  questionsOnly: 'yes',
  replyStatus: 'no-replies',
  sort: 'active',
} satisfies ManagedFilters;
export const EditionQuestions: Story = {
  render: render(editionQuestions, 'edition', participationAccountId, 'empty'),
};
export const QuestionListContinuation: Story = {
  ...EditionQuestions,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: 'Long chapters lose their final paragraph' }));
    const group = await waitFor(() => {
      const root = context.canvasElement.querySelector<HTMLElement>('[data-slot="other-questions"]');
      expect(root?.querySelector('summary')).toBeVisible();
      return root!;
    });
    await userEvent.click(group.querySelector('summary')!);
    const next = await within(group).findByRole('link', { name: visitedPageName(2) });
    await expect(next).toHaveAttribute(
      'href',
      managedHref('/' + getLocale() + '/realms/' + interfaceRealmId, {
        ...editionQuestions,
        cursor: 'more_discussions',
      }),
    );
    next.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: 'The glossary repeats the first entry' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
      'href',
      managedHref('/' + getLocale() + '/realms/by-address/' + interfaceRealmAddress, editionQuestions),
    );
  },
};
// Open the real reader in a second preview so inspecting a result keeps the editor mounted.
function questionTabPath(path = new URLSearchParams(window.location.search).get('inspect')) {
  const prefix = '/' + getLocale();
  if (
    path?.startsWith(prefix + '/threads/') ||
    path?.startsWith(prefix + '/posts/') ||
    path ===
      managedHref(prefix + '/realms/' + interfaceRealmId, { subjectId: japaneseEdition.id, questionsOnly: 'yes' })
  )
    return path;
}

function questionTab(destination: URL) {
  const path = questionTabPath(destination.pathname + destination.search + destination.hash);
  if (!path) return;
  const preview = new URL(window.location.href);
  preview.searchParams.set('inspect', path);
  return preview;
}

const publicQuestions = { admitted: [...meta.parameters.admitted, 'realm_discussion_directory'] };
export const AcrossSections: Story = {
  parameters: publicQuestions,
  render: render(editionQuestions, 'edition', participationAccountId, 'empty', 'across-sections'),
  play: pageReady,
};
// A stale list from a different Realm must not supply the search scope or initial filing.
export const OtherRealmReturn: Story = {
  parameters: publicQuestions,
  render: render(
    () =>
      subjectPublicationHref({
        locale: getLocale(),
        placeId: interfaceRealmId,
        subjectId: japaneseEdition.id,
        kind: 'question',
        returnTo: managedHref(`/${getLocale()}/realms/${myRealms.items[0]!.realmId}`, editionQuestions),
      }),
    'edition',
    participationAccountId,
    'empty',
    'across-sections',
  ),
  play: pageReady,
};
export const QuestionSearchDenied: Story = {
  parameters: publicQuestions,
  render: render(editionQuestions, 'edition', participationAccountId, 'empty', 'search-denied'),
};
const glossary = { ...editionQuestions, query: 'glossary' };
export const GuestEditionQuestions: Story = {
  parameters: publicDirectory,
  render: render(editionQuestions, 'edition', null),
};
export const ReadOnlyGlossary: Story = {
  render: render(glossary, 'edition', participationAccountId, 'empty', 'read-only'),
};
export const GlossaryAccessChanged: Story = {
  render: render(glossary, 'edition', participationAccountId, 'empty', 'denied'),
};
export const GlossarySectionRetired: Story = {
  render: render(glossary, 'edition', participationAccountId, 'empty', 'retired-section'),
};
export const IncompleteSubject: Story = {
  render: render({ subjectId: linkedModel.id }, 'incomplete', participationAccountId, 'empty'),
};
const missingMap = { ...editionQuestions, query: 'missing map 9861' };
export const MissingMap: Story = { render: render(missingMap, 'edition', participationAccountId, 'empty') };
export const GuestMissingMap: Story = { parameters: publicDirectory, render: render(missingMap, 'edition', null) };
export const ReadOnlyMissingMap: Story = {
  render: render(missingMap, 'edition', participationAccountId, 'empty', 'read-only'),
};
export const QuestionAccessChanged: Story = {
  render: render(missingMap, 'edition', participationAccountId, 'empty', 'denied'),
};
export const RestrictedSelection: Story = {
  render: render({ filters: featured, query: 'missing map 9861' }, 'current', participationAccountId, 'empty'),
};
export const SectionRetired: Story = {
  render: render(missingMap, 'edition', participationAccountId, 'empty', 'retired-section'),
};
export const SubscribeToEditionQuestions: Story = {
  ...EditionQuestions,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const { canvas, canvasElement, userEvent } = context;
    await userEvent.click(await canvas.findByRole('link', { name: visitedPageName('next') }));
    await expect(await canvas.findByRole('link', { name: 'The glossary repeats the first entry' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Why do translated footnotes disappear?' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.rcv_title() }));
    const body = within(canvasElement.ownerDocument.body);
    const panel = within(await body.findByRole('dialog', { name: m.rcv_title() }));
    const name = 'Japanese paperback questions';
    await userEvent.type(await panel.findByLabelText(m.rcv_name()), name);
    await userEvent.click(panel.getByRole('button', { name: m.rcv_save() }));
    const row = () => within(panel.getByRole('group', { name }));
    await waitFor(() => expect(row().getByRole('button', { name: m.rcv_start() })).toBeVisible());
    await userEvent.click(row().getByRole('button', { name: m.rcv_start() }));
    await waitFor(() => expect(row().getByRole('button', { name: m.rcv_stop() })).toBeVisible());
    const saved = panel.getByRole('link', { name });
    const address = new URL(saved.getAttribute('href')!, 'https://rezics.invalid');
    await expect(Object.fromEntries(address.searchParams)).toEqual({
      view: 'classification',
      source: 'managed',
      filters: bugsSection,
      subject: japaneseEdition.id,
      questionsOnly: 'yes',
      replyStatus: 'no-replies',
      sort: 'active',
    });
    await userEvent.click(saved);
    await expect(await canvas.findByRole('link', { name: 'Long chapters lose their final paragraph' })).toBeVisible();
  },
};
export const SaveFirstView: Story = { render: render(combined, 'current', realmSettingsOwnerId, 'empty') };
export const LostViewChange: Story = { render: render(combined, 'current', realmSettingsOwnerId, 'lost') };
const relatedQuestions = {
  filters: readingSection + ',' + featured,
  subjectId: linkedModel.id,
  descendants: 'yes',
  questionsOnly: 'yes',
  query: 'side by side',
} satisfies ManagedFilters;
export const RelatedQuestions: Story = { render: render(relatedQuestions) };
export const RetrySavedView: Story = {
  render: render(
    { ...relatedQuestions, filters: relatedQuestions.filters + ',' + verifiedModel, replyStatus: 'unaccepted' },
    'current',
    realmSettingsOwnerId,
    'lost',
  ),
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const { canvas, userEvent, canvasElement } = context;
    const body = within(canvasElement.ownerDocument.body);
    const open = async () => {
      await userEvent.click(await canvas.findByRole('button', { name: m.rcv_title() }));
      return within(await body.findByRole('dialog', { name: m.rcv_title() }));
    };
    const panel = await open();
    const name = 'Featured model comparisons';
    await userEvent.type(await panel.findByLabelText(m.rcv_name()), name);
    await userEvent.click(panel.getByRole('button', { name: m.rcv_save() }));
    await waitFor(() => expect(panel.getByText(m.rcv_unknown())).toBeVisible());
    await userEvent.click(panel.getByRole('button', { name: m.rcm_close() }));
    await waitFor(() => expect(body.queryByRole('dialog', { name: m.rcv_title() })).toBeNull());
    const retry = await open();
    await userEvent.click(await retry.findByRole('button', { name: m.board_watch_retry_exact() }));
    await waitFor(() => expect(retry.getByText(m.rcv_saved())).toBeVisible());
    const saved = retry.getByRole('link', { name });
    const url = new URL(saved.getAttribute('href')!, 'https://rezics.invalid');
    await expect(url.searchParams.get('subject')).toBe(linkedModel.id);
    await expect(url.searchParams.get('filters')).toBe(relatedQuestions.filters + ',' + verifiedModel);
    await expect(url.searchParams.get('replyStatus')).toBe('unaccepted');
    await expect(url.searchParams.get('query')).toBe(relatedQuestions.query);
    await expect(url.searchParams.get('questionsOnly')).toBe('yes');
    await expect(url.searchParams.get('descendants')).toBe('yes');
    await expect(url.searchParams.has('cursor')).toBe(false);
    const row = () => within(retry.getByRole('group', { name }));
    await userEvent.click(row().getByRole('button', { name: m.rcv_start() }));
    await waitFor(() => expect(retry.getByText(m.rcv_started())).toBeVisible());
    await expect(row().getByRole('button', { name: m.rcv_stop() })).toBeVisible();
    await expect(retry.getByText(m.rcv_alerts(), { exact: false })).toBeVisible();
    const settings = retry.getByRole('link', { name: m.thread_watch_preferences() });
    await expect(notificationPreferenceTarget(settings.getAttribute('href')!)).toBe('discussion_view');
  },
};
export const FullViewList: Story = { render: render(combined, 'current', realmSettingsOwnerId, 'full') };
export const FindInOpenings: Story = {
  parameters: publicDirectory,
  render: render({ ...combined, query: 'side by side' }, 'current', null),
};
export const FindInReplies: Story = { render: render({ filters: comparingEditions, query: 'fox' }) };
// Search for decoder_42% to reach the fifth report, then open its nested reply on the second reading page.
const bugsAndModel = { filters: bugsSection, subjectId: linkedModel.id };
export const BugsAndModel: Story = {
  render: render(bugsAndModel, 'bugs', participationAccountId),
};
export const NoAcceptedAnswer: Story = {
  render: render({ filters: featured, questionsOnly: 'yes', answerStatus: 'no-accepted-answer' }),
};
export const RepliesWithoutAnswerPolicy: Story = {
  render: render({ replyStatus: 'unaccepted' }, 'answers-off'),
};
export const Parent: Story = { render: render({ filters: readingSection, descendants: 'yes' }) };
export const ReopenParentWithoutChildren: Story = {
  render: render({ filters: comparingEditions, descendants: 'yes', sort: 'oldest' }),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.collection_filters() }));
    const filters = within(await within(document.body).findByRole('dialog', { name: m.collection_filters() }));
    await expect(filters.getByRole('checkbox', { name: m.rcm_descendants() })).toBeChecked();
    await userEvent.click(filters.getByRole('checkbox', { name: m.board_discussion_questions_only() }));
    const apply = filters.getByRole('link', { name: m.footprint_filter() });
    const next = new URL(apply.getAttribute('href')!, 'https://rezics.invalid').searchParams;
    await expect(next.get('filters')).toBe(comparingEditions);
    await expect(next.get('descendants')).toBe('yes');
    await expect(next.get('questionsOnly')).toBe('yes');
    await expect(next.get('sort')).toBe('oldest');
  },
};
export const Sparse: Story = { render: render({ filters: readingSection, descendants: 'yes' }, 'sparse') };
export const Empty: Story = { render: render({}, 'none') };
export const Incomplete: Story = { render: render({}, 'incomplete') };
export const Assignment: Story = { render: render('thread') };
export const Author: Story = { render: render('thread', 'current', first.authorId) };
export const DelegatedFiling: Story = { render: render('thread', 'delegate', readerId) };
export const FileAnotherReadersDiscussion: Story = {
  ...DelegatedFiling,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const edit = await view.findByRole('button', { name: m.rcm_edit() });
    await userEvent.click(edit);
    await expect(await view.findByText(m.rcm_delegate_scope())).toBeVisible();
    await expect(view.getByRole('checkbox', { name: /Featured/ })).toHaveAttribute('aria-disabled', 'true');
    await expect(view.getByRole('checkbox', { name: /Group reading/ })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(view.getByRole('button', { name: m.rcm_edit() })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await view.findByRole('checkbox', { name: /Open for suggestions/ }));
    await userEvent.click(view.getByRole('button', { name: m.rcm_save() }));
    await expect(await view.findByText(m.rcm_saved())).toBeVisible();
    await expect(await view.findByRole('link', { name: /Status.*Open for suggestions/ })).toBeVisible();
  },
};
export const DelegationRevoked: Story = {
  render: render('thread', 'losing-delegation', readerId),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.rcm_edit() }));
    await userEvent.click(await view.findByRole('checkbox', { name: /Open for suggestions/ }));
    await userEvent.click(view.getByRole('button', { name: m.rcm_save() }));
    await expect(await view.findByText(m.rcm_change_denied())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.rcm_edit() })).toBeNull();
    await expect(view.queryByRole('link', { name: /Status.*Open for suggestions/ })).toBeNull();
    await expect(view.getByRole('link', { name: /Section.*Comparing editions/ })).toBeVisible();
  },
};
export const ManagerOnly: Story = {
  render: render('thread', 'manager-only', first.authorId),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await expect(await view.findByRole('link', { name: /Status.*Featured/ })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.rcm_edit() })).toBeNull();
  },
};
export const Conflict: Story = { render: render('thread', 'conflict') };
export const ReviewConcurrentFiling: Story = {
  ...Conflict,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const save = () => view.getByRole('button', { name: m.rcm_save() });
    await userEvent.click(await view.findByRole('button', { name: m.rcm_edit() }));
    await userEvent.click(await view.findByRole('checkbox', { name: /Open for suggestions/ }));
    await userEvent.click(save());
    await expect(await view.findByText(m.rcm_changed())).toBeVisible();
    await expect(await view.findByRole('checkbox', { name: /Book club/ })).toBeChecked();
    await expect(view.getByRole('checkbox', { name: /Comparing editions/ })).not.toBeChecked();
    await expect(view.getByRole('checkbox', { name: /Open for suggestions/ })).toBeChecked();
    await userEvent.click(save());
    await expect(await view.findByText(m.rcm_saved())).toBeVisible();
    await expect(view.getByRole('link', { name: /Section.*Book club/ })).toBeVisible();
  },
};
export const LostSave: Story = { render: render('thread', 'lost') };
export const ObservedFiling: Story = {
  ...LostSave,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.rcm_edit() }));
    await userEvent.click(await view.findByRole('checkbox', { name: /Open for suggestions/ }));
    await userEvent.click(view.getByRole('button', { name: m.rcm_save() }));
    await expect(await view.findByText(m.rcm_already_current())).toBeVisible();
    await expect(view.queryByText(m.rcm_saved())).toBeNull();
    await expect(view.queryByText(m.rfm_unknown())).toBeNull();
  },
};
export const ManagerToAuthor: Story = { render: render('thread', 'manager-to-author', first.authorId) };
export const RefileAsAuthor: Story = {
  ...ManagerToAuthor,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const edit = () => view.findByRole('button', { name: m.rcm_edit() });
    const save = () => view.getByRole('button', { name: m.rcm_save() });
    await userEvent.click(await edit());
    const topic = await view.findByRole('checkbox', { name: /Translation/ });
    const model = view.getByRole('checkbox', { name: /NLLB-200/ });
    await expect(topic).toHaveAccessibleName(/Translation · .+/);
    await expect(topic).not.toHaveAccessibleName(/skos:Concept/);
    await expect(model).toHaveAccessibleName(/NLLB-200 · .+/);
    await expect(model).not.toHaveAccessibleName(/rezics:AIModel/);
    await userEvent.click(await view.findByRole('checkbox', { name: /Featured/ }));
    await userEvent.click(save());
    await expect(await view.findByText(m.rcm_change_denied())).toBeVisible();
    await userEvent.click(await edit());
    const protectedStatus = await view.findByRole('checkbox', { name: /Featured/ });
    await expect(protectedStatus).toHaveAttribute('aria-disabled', 'true');
    await expect(protectedStatus).not.toBeChecked();
    await userEvent.click(view.getByRole('checkbox', { name: /Open for suggestions/ }));
    await userEvent.click(save());
    await expect(await view.findByText(m.rcm_saved())).toBeVisible();
    await expect(await view.findByRole('link', { name: /Status.*Open for suggestions/ })).toBeVisible();
  },
};

export const SearchWithinSection: Story = {
  tags: ['interaction', '!dev'],
  render: render({ filters: comparingEditions, subjectId: linkedModel.id, cursor: 'past_hidden_rows' }, 'sparse'),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const field = await view.findByRole('searchbox', { name: m.rcm_search() });
    await userEvent.type(field, 'side  by side');
    await expect(view.getByRole('link', { name: first.title! })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText(m.board_discussion_search_sparse())).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: visitedPageName('next') }));
    const result = await view.findByRole('link', { name: comparison.title! });
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    const destination = new URL(result.getAttribute('href')!, 'https://rezics.invalid');
    const origin = new URL(destination.searchParams.get('placeReturn')!, destination);
    await expect(origin.searchParams.get('query')).toBe('side by side');
    await expect(origin.searchParams.get('filters')).toBe(comparingEditions);
    await expect(origin.searchParams.get('subject')).toBe(linkedModel.id);
    await expect(origin.searchParams.get('cursor')).toBe('past_hidden_rows');
    const row = within(result.closest('li')!);
    await expect(row.getByRole('link', { name: (name) => name.includes(m.rcm_approved_link()) })).toBeVisible();
    const refine = row.getByRole('link', { name: /Status · Featured/ });
    const selection = new URL(refine.getAttribute('href')!, destination).searchParams;
    await expect(selection.get('filters')).toBe(comparingEditions + ',' + featured);
    await expect(selection.get('query')).toBe('side by side');
    await expect(selection.get('subject')).toBe(linkedModel.id);
    await expect(selection.has('cursor')).toBe(false);
  },
};

export const SearchOpeningsWithoutReplies: Story = {
  tags: ['interaction', '!dev'],
  render: render({ replyStatus: 'no-replies', query: 'deliberate repetitions' }),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const field = () => view.getByRole('searchbox', { name: m.rcm_search() });
    await expect(await view.findByRole('link', { name: interfaceRealmDiscussionThreads[3]!.title! })).toBeVisible();
    await expect(field()).toHaveValue('deliberate repetitions');
    await expect(view.queryByText(m.thread_search_replies())).toBeNull();

    await userEvent.clear(field());
    await userEvent.type(field(), 'fox’s lines short{Enter}');
    await expect(await view.findByText(m.rcm_no_matches())).toBeVisible();
    await expect(view.queryByText(m.thread_search_replies())).toBeNull();
    const instead = { name: m.board_discussion_search_replies_choose() };
    await expect(view.queryByRole('button', instead)).toBeNull();

    const remove = m.rw_collections_remove_filter({ property: m.discussion_no_replies() });
    await userEvent.click(view.getByRole('link', { name: remove }));
    await expect(await view.findByRole('button', instead)).toBeVisible();
    await expect(view.getByText(m.thread_search_replies())).toBeVisible();
    await expect(field()).toHaveValue('fox’s lines short');
  },
};

export const SearchRepliesInSection: Story = {
  ...FindInReplies,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.board_discussion_search_replies_choose() }));
    const form = within(await view.findByRole('search', { name: m.thread_search_replies() }));
    await expect(form.getByRole('searchbox', { name: m.gapreplysearch_field() })).toHaveValue('fox');
    await userEvent.click(form.getByRole('button', { name: m.search_submit() }));
    const matches = within(await view.findByRole('list', { name: m.thread_search_replies() }));
    await expect(matches.getByText(first.title!)).toBeVisible();
    await expect(matches.getByText(/fox’s lines short/)).toBeVisible();
  },
};

export const GuestFindsLateReply: Story = {
  tags: ['interaction', '!dev'],
  parameters: publicDirectory,
  render: render(bugsAndModel, 'bugs', null),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByText(m.thread_search_replies()));
    const form = within(await view.findByRole('search', { name: m.thread_search_replies() }));
    await userEvent.type(form.getByRole('searchbox', { name: m.gapreplysearch_field() }), 'decoder_42%');
    await userEvent.click(form.getByRole('button', { name: m.search_submit() }));
    await userEvent.click(await view.findByRole('button', { name: m.threads_next_page() }));
    const matches = within(await view.findByRole('list', { name: m.thread_search_replies() }));
    await expect(matches.getByText('Why do translated footnotes disappear?')).toBeVisible();
    await expect(matches.getByText(/Choose decoder_42%/)).toBeVisible();
    const result = matches.getByRole('link', { name: (name) => name.includes(m.gapreplysearch_open()) });
    const destination = new URL(result.getAttribute('href')!, 'https://rezics.invalid');
    await expect(destination.href).not.toContain('decoder_42');
    const origin = new URL(destination.searchParams.get('placeReturn')!, destination);
    await expect(origin.searchParams.get('subject')).toBe(linkedModel.id);
    await expect(origin.searchParams.get('filters')).toBe(bugsSection);
    await userEvent.click(result);
    await waitFor(
      () => {
        const post = context.canvasElement.querySelector(destination.hash);
        expect(post).toHaveTextContent('Choose decoder_42% in the export preset.');
      },
      { timeout: 8000 },
    );
    const back = (await view.findAllByRole('link', { name: /Readers Across Languages/ })).find(
      (link) => link.getAttribute('href') === origin.pathname + origin.search,
    );
    await userEvent.click(back!);
    await expect(await view.findByRole('link', { name: 'Long chapters lose their final paragraph' })).toBeVisible();
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
  },
};

export const CombineAndReturn: Story = {
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.collection_filters() }));
    const body = within(context.canvasElement.ownerDocument.body);
    const panel = within(await body.findByRole('dialog', { name: m.collection_filters() }));
    for (const name of [/Comparing editions/, /Featured/]) {
      await userEvent.click(await panel.findByRole('checkbox', { name }));
    }
    await userEvent.click(panel.getByRole('link', { name: m.footprint_filter() }));
    await waitFor(() => expect(view.getByRole('heading', { name: m.rcm_managed() })).toHaveFocus());
    const result = await view.findByRole('link', { name: comparison.title! });
    await expect(result.getAttribute('href')).toContain('placeReturn=');
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    await userEvent.click(result);
    await expect(await view.findByRole('button', { name: m.rcm_edit() })).toBeVisible();
    const breadcrumb = (await view.findAllByRole('link', { name: /Readers Across Languages/ })).find((link) =>
      link.getAttribute('href')?.includes('source=managed'),
    );
    await expect(breadcrumb).toBeDefined();
    await userEvent.click(breadcrumb!);
    await expect(await view.findByRole('link', { name: comparison.title! })).toBeVisible();
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    const restored = view.getByRole('link', { name: comparison.title! });
    await expect(decodeURIComponent(restored.getAttribute('href')!)).toContain(
      'filters=' + comparingEditions + '%2C' + featured,
    );
  },
};

export const UnreadAfterSparsePage: Story = {
  tags: ['interaction', '!dev'],
  render: render({ filters: comparingEditions }, 'sparse'),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const body = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await view.findByRole('link', { name: visitedPageName('next') }));
    const result = await view.findByRole('link', { name: first.title! });
    const origin = new URL(result.getAttribute('href')!, 'https://rezics.invalid').searchParams.get('placeReturn')!;
    await expect(origin).toContain('cursor=past_hidden_rows');
    const row = within(result.closest('li')!);
    await userEvent.click(
      await row.findByRole('button', { name: (name) => name.includes(m.discussion_check_unread()) }),
    );
    const jump = await body.findByRole('button', { name: m.thread_unread_jump() });
    await expect(body.queryByRole('button', { name: m.thread_unread_clear() })).toBeNull();
    await userEvent.click(jump);
    await waitFor(() => {
      const reply = view.getByText('I liked the one that kept the fox’s lines short.');
      expect(reply.closest('[data-slot="post-reading-frame"]')).toHaveFocus();
    });
    const breadcrumb = (await view.findAllByRole('link', { name: /Readers Across Languages/ })).find((link) =>
      link.getAttribute('href')?.startsWith(origin),
    );
    await expect(breadcrumb).toBeDefined();
    await userEvent.click(breadcrumb!);
    const restored = await view.findByRole('link', { name: first.title! });
    await expect(restored).toHaveAttribute('href', result.getAttribute('href')!);
    await waitFor(() =>
      expect(
        within(restored.closest('li')!).getByRole('button', {
          name: (name) => name.includes(m.discussion_check_unread()),
        }),
      ).toHaveFocus(),
    );
  },
};

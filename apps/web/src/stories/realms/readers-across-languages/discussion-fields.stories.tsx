import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { fieldsHref, managedHref } from '../../../community/realm-community/managed-address';
import {
  comparingEditions,
  managedDiscussionFixture,
  prepareManagedDiscussions,
  readingSection,
} from '../../../kernel/fake/managed-classification';
import { linkedModel } from '../../../kernel/fake/realm-discovery';
import {
  interfaceRealmAddress,
  interfaceRealmDiscussionThreads,
  interfaceRealmId,
  participationAccountId,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';

const home = '/realms/' + interfaceRealmId;
const byAddress = '/realms/by-address/' + interfaceRealmAddress;
const fields = managedDiscussionFixture(interfaceRealmId).fields;
const section = fields.find((field) => field.name === 'Section')!;
const approval = fields.find((field) => field.source === 'approval')!;
const first = interfaceRealmDiscussionThreads[0]!;
const exact = 'Section › Reading notes';
const child = exact + ' › Comparing editions';
let visit: PageStoryContext | undefined;
function capture(context: PageStoryContext) {
  visit = context;
  return () => {
    if (visit === context) visit = undefined;
  };
}

function render(path: string, guest = false, scenario: 'none' | 'current' = 'current') {
  function prepareFixture() {
    const requests = prepareStoryServerRequests();
    const restore = prepareManagedDiscussions(scenario);
    return () => {
      restore();
      requests();
    };
  }
  return () => (
    <PageStory
      visitor={guest ? 'Signed Out' : 'Signed In'}
      credentialMode={guest ? 'anonymous' : 'session'}
      accountId={guest ? undefined : participationAccountId}
      path={path}
      prepareFixture={prepareFixture}
      onReady={capture}
    />
  );
}

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Discussion fields',
  id: 'realms-readers-across-languages-fields',
  parameters: { layout: 'fullscreen', admitted: ['realm.discussion_subjects', 'realm.discussion_classifications'] },
  render: render(fieldsHref(home)),
  play: async (context) => {
    await pageReady(context);
    await waitFor(
      () => {
        const heading = context.canvasElement.querySelector('[data-discovery-heading="fields"]');
        expect(heading).toBeVisible();
      },
      { timeout: 8000 },
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const publicly = { admitted: ['realm_discussion_directory'] };

export const All: Story = {};
export const Section: Story = { render: render(fieldsHref(home, section.id)) };
export const NoFields: Story = { render: render(fieldsHref(home), false, 'none') };
export const Approval: Story = {
  parameters: publicly,
  render: render(fieldsHref(byAddress, approval.id), true),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await expect(await view.findByText(m.rcfd_approval())).toBeVisible();
    await expect(view.getByRole('link', { name: approval.name + ' › ' + linkedModel.name })).toHaveAttribute(
      'href',
      managedHref('/' + getLocale() + byAddress, { filters: approval.options[0]!.id }),
    );
    await expect(view.getByRole('link', { name: m.rcm_empty_field({ name: approval.name }) })).toHaveAttribute(
      'href',
      managedHref('/' + getLocale() + byAddress, { emptyFieldId: approval.id }),
    );
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
  },
};

export const Retired: Story = {
  render: render(fieldsHref(home, section.id), false, 'none'),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await expect(await view.findByText(m.rcfd_unavailable())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_link_copy() })).toBeNull();
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    await userEvent.click(view.getByRole('link', { name: m.rcfd_all() }));
    await expect(await view.findByText(m.rcfd_empty())).toBeVisible();
  },
};

export const FindAcrossFields: Story = {
  tags: ['interaction'],
  parameters: publicly,
  render: render(fieldsHref(home), true),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const find = await view.findByRole('searchbox', { name: m.rcfd_find() });
    await userEvent.type(find, 'reading{Enter}');
    const topic = await view.findByRole('link', { name: 'Topic › Group reading' });
    const reading = view.getByRole('link', { name: exact });
    await expect(reading).toHaveAttribute(
      'href',
      managedHref('/' + getLocale() + byAddress, { filters: readingSection }),
    );
    await expect(topic.getAttribute('href')).not.toBe(reading.getAttribute('href'));
    await expect(view.queryByRole('link', { name: 'Status' })).toBeNull();
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    await userEvent.click(view.getByRole('link', { name: child }));
    await expect(await view.findByRole('link', { name: first.title! })).toBeVisible();
    visit!.router.history.back();
    await waitFor(() => expect(view.getByRole('link', { name: child })).toHaveFocus());
    await expect(view.getByRole('searchbox', { name: m.rcfd_find() })).toHaveValue('reading');
  },
};

export const BrowseAndReturn: Story = {
  tags: ['interaction'],
  render: render(byAddress + '?view=classification'),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const path = '/' + getLocale() + byAddress;
    const browse = await view.findByRole('link', { name: m.rcfd_browse() });
    await expect(browse).toHaveAttribute('href', fieldsHref(path));
    await userEvent.click(browse);
    await waitFor(() => expect(view.getByRole('heading', { name: m.rcfd_all() })).toHaveFocus());
    const link = view.getByRole('link', { name: section.name });
    await expect(link).toHaveAttribute('href', fieldsHref(path, section.id));
    link.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(view.getByRole('heading', { name: section.name })).toHaveFocus());
    await expect(view.getByRole('link', { name: exact })).toHaveAttribute(
      'href',
      managedHref(path, { filters: readingSection }),
    );
    await expect(view.getByRole('link', { name: exact + ' · ' + m.rcm_descendants() })).toHaveAttribute(
      'href',
      managedHref(path, { filters: readingSection, descendants: 'yes' }),
    );
    await expect(view.queryByRole('link', { name: first.title! })).toBeNull();
    const search = () => view.findByRole('searchbox', { name: m.rcfd_find() });
    await userEvent.type(await search(), 'printings{Enter}');
    await waitFor(() => expect(view.queryByRole('link', { name: exact })).toBeNull());
    const option = view.getByRole('link', { name: child });
    await expect(option).toHaveAccessibleDescription(/side by side/);
    await expect(option).toHaveAttribute('href', managedHref(path, { filters: comparingEditions }));
    await expect(visit?.router.state.location.publicHref).toBe(fieldsHref(path, section.id));
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const copied: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (url: string) => void copied.push(url) },
    });
    try {
      const scope = within(view.getByRole('region', { name: section.name }));
      await userEvent.click(scope.getByRole('button', { name: m.realm_link_copy() }));
      await expect(await scope.findByText(m.realm_link_copied())).toBeVisible();
      await expect(copied).toEqual([new URL(fieldsHref(path, section.id), location.origin).href]);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
    await userEvent.click(option);
    await waitFor(() => expect(view.getByRole('heading', { name: m.rcm_managed() })).toHaveFocus());
    await expect(await view.findByRole('link', { name: first.title! })).toBeVisible();
    await expect(view.getByRole('link', { name: m.rcfd_browse() })).toHaveAttribute('href', fieldsHref(path));
    visit!.router.history.back();
    await waitFor(() => expect(view.getByRole('link', { name: child })).toHaveFocus());
    await expect(await search()).toHaveValue('printings');
    await userEvent.click(view.getByRole('link', { name: m.rcfd_all() }));
    await waitFor(() => expect(view.getByRole('link', { name: section.name })).toHaveFocus());
  },
};

import { openResourceDetails } from '../../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { releasedTypeLabel, ruleType } from './rule-type';
import { parseFilter } from '@rezics/filter';
import { resetSavedQueryStory, savedRuleConflictId, savedRuleReadyId } from '../../../../kernel/fake/collection-rules';
import { storyViewerId } from '../../../../kernel/fake/identities';
import { writeSavedQueryHandoff } from '../../../../library/collections/editor/rules/save-query';
import { m } from '../../../../paraglide/messages.js';
import { PageStory, pagePaths, pageReady } from '../../../page';

const meta = {
  title: 'Library/Saved Queries/Saved Query Editor',
  id: 'pages-library-saved-query',
  beforeEach: resetSavedQueryStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Start a saved query from the filtered Library shelf or edit an existing rule from its Collection. The create and edit routes require a signed-in owner. Local responses illustrate saving, retrying the same submission and recovering a retained draft after a conflict. Browse public member results in Lists → Collections → Saved Query Results.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const filter = parseFilter({
  and: [{ owner: { presence: true } }, { type: { in: ['schema:Book'] } }],
});

function SeededRulePage() {
  writeSavedQueryHandoff({ viewerId: storyViewerId, filter, sort: 'id', source: { kind: 'owner' } });
  return <PageStory visitor="Signed In" path="/library/rules/new" />;
}

export const Review: Story = {
  render: () => <SeededRulePage />,
};

export const ReviewAndReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <SeededRulePage />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const canvas = within(main);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_rule_new() })).toBeVisible();
    const type = await ruleType(canvas, 'schema:Book');
    await expect(type).toBeEnabled();
    type.focus();
    await userEvent.keyboard('{Enter}');
    const choices = within(canvasElement.ownerDocument.body);
    const selected = await choices.findByRole('option', { name: releasedTypeLabel('schema:Book'), selected: true });
    await expect(selected).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(type).toHaveFocus());
    await expect(canvas.getByRole('textbox', { name: m.library_collection_title() })).toHaveValue('');
    await expect(canvas.getByText(m.library_rule_private())).toBeVisible();
    const title = canvas.getByRole('textbox', { name: m.library_collection_title() });
    await userEvent.type(title, 'After the last train · 夜の読書');
    const review = canvas.getByRole('link', { name: m.library_rule_review_heading() });
    await expect(review).toHaveAttribute('href', '#rule-draft-review');
    review.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(main.querySelector('#rule-draft-review')).toHaveFocus());
    await expect(canvas.getByText(m.library_rule_review_draft())).toBeVisible();
    await expect(canvas.getByText('schema:Book', { selector: '#rule-draft-review code' })).toBeVisible();
    await expect(canvasElement.ownerDocument.querySelector('[role="alertdialog"]')).toBeNull();
    await userEvent.click(canvas.getByRole('link', { name: m.library_rule_conditions() }));
    await expect(main.querySelector('#rule-conditions')).toHaveFocus();
    await ruleType(canvas, 'schema:Book');
    await expect(title).toHaveValue('After the last train · 夜の読書');
    await expect(canvas.queryByText(m.library_saved_query_reloaded())).toBeNull();
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
    const group = canvas.getByRole('group', { name: m.condition_and() });
    await userEvent.click(within(group).getAllByRole('button', { name: m.condition_remove() })[0]!);
    await expect(canvas.getByText(m.library_rule_empty_draft())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_collection_create() })).toBeDisabled();
  },
};

export const Saved: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Create confirmation (illustrative)',
  render: () => <SeededRulePage />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const canvas = within(main);
    await userEvent.type(await canvas.findByRole('textbox', { name: m.library_collection_title() }), 'Saved reading');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_create() }));
    const confirmation = await canvas.findByText(m.library_rule_saved());
    await expect(confirmation).toBeVisible();
    await expect(confirmation.closest('section')).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: m.library_collection_create() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.library_rule_members() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.library_rule_edit() })).toBeVisible();
  },
};

export const Unsupported: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`${pagePaths['library-collection']}?type=schema%3ABook&f.schema%3Akeywords=wd%3AQ123&q=private`}
    />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    await expect(await within(main).findByText(m.library_saved_query_invalid())).toBeVisible();
    await expect(within(main).queryByRole('link', { name: m.library_saved_query_create() })).toBeNull();
  },
};

export const ConflictOrUnknown: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Unavailable, retry the same save',
  render: () => <PageStory visitor="Signed In" path={`/collections/${savedRuleReadyId}/rule`} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const canvas = within(main);
    await expect(await ruleType(canvas, 'schema:Book')).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_rule_save_and_view_results() }));
    await expect(await canvas.findByText(m.library_rule_uncertain())).toBeVisible();
    await expect(await ruleType(canvas, 'schema:Book')).toBeDisabled();
    await expect(canvas.getByText(m.library_rule_review_submitted())).toBeVisible();
    const retry = canvas.getByRole('button', { name: m.library_rule_retry_save_original() });
    retry.focus();
    await expect(retry).toHaveFocus();
    await userEvent.click(retry);
    await expect(await canvas.findByText(m.library_rule_uncertain())).toBeVisible();
  },
};

export const ExistingRule: Story = {
  name: 'Saved title, accepted rule and editable conditions',
  render: () => <PageStory visitor="Signed In" path={`/collections/${savedRuleReadyId}/rule`} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(within(context.canvasElement).getByRole('main'));
    await expect(await canvas.findByRole('heading', { name: 'Private saved definition' })).toBeVisible();
    await expect(canvas.getByText(m.library_rule_review_saved())).toBeVisible();
    const details = await openResourceDetails(context.canvasElement, m.library_rule_details());
    await expect(details.getByText(m.library_rule_edit_release_help())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(await ruleType(canvas, 'schema:Book')).toBeEnabled();
    await expect(canvas.queryByRole('textbox', { name: m.library_collection_title() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.library_rule_members() })).toBeVisible();
  },
};

export const ConflictWithRetainedDraft: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Conflict, retain draft and review the current saved rule',
  render: () => <PageStory visitor="Signed In" path={`/collections/${savedRuleConflictId}/rule`} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(within(context.canvasElement).getByRole('main'));
    const type = await ruleType(canvas, 'schema:Book');
    await userEvent.click(type);
    const choices = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await choices.findByRole('option', { name: releasedTypeLabel('schema:Movie') }));
    await ruleType(canvas, 'schema:Movie');
    await userEvent.click(canvas.getByRole('button', { name: m.library_rule_save_and_view_results() }));
    await expect(await canvas.findByText(m.library_rule_conflict())).toBeVisible();
    await expect(await ruleType(canvas, 'schema:Movie')).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.library_rule_save_and_view_results() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_rule_review_current_read() }));
    await expect(await canvas.findByText(m.library_rule_reloaded())).toBeVisible();
    await expect(await ruleType(canvas, 'schema:Movie')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_rule_review_current_button() }));
    await expect(canvas.getByText(m.library_rule_review_current())).toBeVisible();
    await expect(canvas.getByText('schema:Book', { selector: 'code' })).toBeVisible();
    await expect(canvas.getByText('schema:Movie', { selector: 'code' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_rule_save_and_view_results() })).toBeEnabled();
  },
};

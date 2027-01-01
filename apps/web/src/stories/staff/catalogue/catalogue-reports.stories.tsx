import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { type ReviewScenario, prepareCatalogueReview, reports } from '../../../kernel/fake/catalogue-review';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PageStory } from '../../page';
import { queueViewports } from '../moderation/fixtures';
import { m } from '../../../paraglide/messages.js';
import { visitedPageName } from '../../support/visited-page-name';
import { localizeHref } from '../../../paraglide/runtime.js';
import { workbenchQueueHref, workbenchSearch } from '../../../moderation/workbench-queue/scope';

function review(scenario: ReviewScenario) {
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/moderation/catalogue"
      prepareFixture={() => {
        const releaseRequests = prepareStoryServerRequests();
        const release = prepareCatalogueReview(scenario);
        return () => {
          release();
          releaseRequests();
        };
      }}
    />
  );
}

const meta = {
  title: 'Staff/Catalogue/Catalogue Reports',
  id: 'pages-moderation-catalogue-reports',
  parameters: { layout: 'fullscreen', viewport: { options: queueViewports } },
  render: review('loaded'),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    const view = within(main);
    const list = within(await view.findByRole('navigation', { name: m.moderation_reports_tab() }));
    await expect(view.getByRole('link', { name: m.moderation_workbench_catalogue() })).toHaveAttribute(
      'href',
      localizeHref(workbenchQueueHref(workbenchSearch({ scope: 'catalogue' }))),
    );
    const toggle = list.queryByRole('button', { name: m.moderation_reports_tab(), expanded: false });
    if (toggle) await userEvent.click(toggle);
    const selection = list.getByRole('button', { name: new RegExp(shortenIdentifier(reports[1]!.id)), pressed: false });
    selection.focus();
    await userEvent.keyboard('{Enter}');
    const submission = within(view.getByRole('article', { name: m.moderation_queue_submission() }));
    await expect(submission.getByRole('heading', { level: 2 })).toHaveFocus();
    await expect(selection).toHaveAttribute('aria-pressed', 'true');
    await expect(submission.getByText('Repeated promotional content.')).toBeVisible();
    await expect(await submission.findByText('The bridges of the north coast')).toBeVisible();
    await expect(submission.queryByRole('textbox')).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.rw_casework_back_to_list() }));
    await expect(selection).toHaveFocus();
    await userEvent.click(
      list.getByRole('button', { name: new RegExp(shortenIdentifier(reports[0]!.id)), pressed: false }),
    );
    await expect(submission.getByText(reports[0]!.evidence!)).toBeVisible();
    await expect(submission.getByRole('button', { name: m.moderation_dismiss() })).toBeEnabled();
    await expect(await submission.findByRole('link', { name: 'Night Train — illustrated edition' })).toBeVisible();
    if (toggle) await userEvent.click(toggle);
    await userEvent.click(view.getByRole('button', { name: visitedPageName(2) }));
    if (toggle)
      await userEvent.click(await view.findByRole('button', { name: m.moderation_reports_tab(), expanded: false }));
    await userEvent.click(await view.findByRole('button', { name: visitedPageName(1) }));
    await expect(await view.findByRole('link', { name: 'Night Train — illustrated edition' })).toBeVisible();
  },
};

export const Empty: Story = { render: review('empty') };
export const Denied: Story = { render: review('denied') };

export const Retry: Story = {
  tags: ['interaction'],
  render: review('retry'),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: m.moderation_queue_retry() }));
    await expect(await canvas.findByRole('link', { name: 'Night Train — illustrated edition' })).toBeVisible();
  },
};

export const UncertainVisibility: Story = {
  tags: ['interaction'],
  render: review('lost'),
  play: async ({ canvas }) => {
    const reason = 'The street address belongs to a private home.';
    await userEvent.type(await canvas.findByRole('textbox', { name: m.moderation_reason_label() }), reason);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_reports_hide_subject() }));
    const retry = await canvas.findByRole('button', { name: m.moderation_queue_retry_action() });
    const toggle = canvas.queryByRole('button', { name: m.moderation_reports_tab(), expanded: false });
    if (toggle) await userEvent.click(toggle);
    await expect(canvas.getByRole('button', { name: visitedPageName(2) })).toHaveAttribute('aria-disabled', 'true');
    await expect(canvas.getByRole('button', { name: m.catalogue_reports_account_reports() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(shortenIdentifier(reports[1]!.id)) }));
    await expect(await canvas.findByText('The bridges of the north coast')).toBeVisible();
    const command = within(canvas.getByRole('region', { name: m.catalogue_reports_hide_subject() }));
    await expect(command.getByText(shortenIdentifier(reports[0]!.id), { exact: true })).toBeVisible();
    await expect(command.getByText(reason)).toBeVisible();
    await userEvent.click(retry);
    await expect(
      await command.findByText(
        m.catalogue_reports_visibility_confirmed({ visibility: m.catalogue_reports_visibility_hidden() }),
      ),
    ).toBeVisible();
    await expect(
      await command.findByText(`${m.moderation_queue_submission()} · ${m.moderation_actioned()}`),
    ).toBeVisible();
    const nextReason = canvas.getByRole('textbox', { name: m.moderation_reason_label() });
    await expect(nextReason).toHaveValue('');
    await expect(canvas.getByRole('button', { name: m.moderation_dismiss() })).toBeEnabled();
  },
};

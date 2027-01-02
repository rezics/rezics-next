import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  catalogueReviewer,
  catalogueWorkbenchCursor,
  catalogueWorkbenchSubject,
  earlierCatalogueReport,
  prepareCatalogueWorkbenchFixture,
  selectedCatalogueReport,
} from '../../../kernel/fake/catalogue-workbench';
import { workbenchQueueHref, workbenchSearch } from '../../../moderation/workbench-queue/scope';
import { m } from '../../../paraglide/messages.js';
import { deLocalizeUrl } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';
import { visitedPageName } from '../../support/visited-page-name';
import { queueViewports } from '../moderation/fixtures';

const origin = workbenchQueueHref(
  workbenchSearch({ scope: 'catalogue', queue: 'reports', order: 'oldest', cursor: catalogueWorkbenchCursor }),
);

function prepareFixture() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseResponses = prepareCatalogueWorkbenchFixture();
  return () => {
    releaseResponses();
    releaseRequests();
  };
}

const meta = {
  title: 'Staff/Catalogue/Book Catalogue Case',
  id: 'pages-moderation-catalogue-workbench',
  component: PageStory,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: queueViewports },
    docs: {
      description: {
        component:
          'The moderator opens one of two reports for the same book from a later queue page. Both application routes use synthetic Kernel responses.',
      },
    },
  },
  args: { accountId: catalogueReviewer, visitor: 'Signed In', credentialMode: 'session', path: origin, prepareFixture },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Queue: Story = {};

export const RestartAndReturn: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    const selected = m.moderation_workbench_open_case({ id: selectedCatalogueReport.id });
    await canvas.findByRole('link', { name: selected });
    await expect(canvas.queryByRole('button', { name: visitedPageName(1) })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('first') }));
    const next = await canvas.findByRole('button', { name: visitedPageName(2) });
    await expect(canvas.queryByRole('link', { name: selected })).toBeNull();
    next.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: selected })).toBeVisible();
    await expect(canvas.getByRole('button', { name: visitedPageName(1) })).toBeVisible();
  },
};

let visit: PageStoryContext | undefined;
function captureVisit(current: PageStoryContext) {
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

export const ExactCaseAndReturn: Story = {
  tags: ['interaction'],
  args: { onReady: captureVisit },
  play: async ({ canvas, userEvent }) => {
    const earlier = m.moderation_workbench_open_case({ id: earlierCatalogueReport.id });
    const selected = m.moderation_workbench_open_case({ id: selectedCatalogueReport.id });
    const openCase = await canvas.findByRole('link', { name: selected });
    await expect(canvas.getByRole('link', { name: earlier })).toBeVisible();
    openCase.focus();
    await expect(openCase).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    const report = await canvas.findByRole('article', { name: m.moderation_queue_submission() });
    await userEvent.click(within(report).getByText(m.moderation_workbench_case_reference(), { selector: 'summary' }));
    await expect(within(report).getByText(selectedCatalogueReport.id, { exact: true })).toBeVisible();
    await expect(within(report).getByText(selectedCatalogueReport.evidence, { exact: true })).toBeVisible();
    await expect(canvas.queryByText(earlierCatalogueReport.evidence, { exact: true })).not.toBeInTheDocument();
    await expect(await canvas.findByRole('link', { name: catalogueWorkbenchSubject })).toBeVisible();
    const router = visit?.router;
    if (!router) throw new Error('The mounted Workbench router is unavailable.');
    const location = () => deLocalizeUrl(new URL(router.state.location.publicHref, window.location.origin));
    await expect(location().pathname).toBe('/moderation/catalogue');
    await expect(location().searchParams.get('reportId')).toBe(selectedCatalogueReport.id);

    await expect(canvas.queryByRole('navigation', { name: m.moderation_reports_tab() })).toBeNull();
    const back = canvas.getByRole('link', { name: m.moderation_workbench_history_return() });
    const returnUrl = new URL(back.getAttribute('href')!, window.location.origin);
    await expect(returnUrl.searchParams.get('cursor')).toBe(catalogueWorkbenchCursor);
    await expect(returnUrl.searchParams.get('order')).toBe('oldest');
    await expect(returnUrl.searchParams.has('reportId')).toBe(false);
    router.history.back();
    await expect(await canvas.findByRole('link', { name: selected })).toBeVisible();
    await expect(canvas.getByRole('link', { name: earlier })).toBeVisible();
    await waitFor(() => {
      expect(location().pathname).toBe('/moderation/workbench');
      expect(location().searchParams.get('scope')).toBe('catalogue');
      expect(location().searchParams.get('order')).toBe('oldest');
      expect(location().searchParams.get('cursor')).toBe(catalogueWorkbenchCursor);
    });
    router.history.forward();
    const reopened = await canvas.findByRole('article', { name: m.moderation_queue_submission() });
    await expect(within(reopened).getByText(selectedCatalogueReport.evidence, { exact: true })).toBeVisible();
    await expect(location().searchParams.get('reportId')).toBe(selectedCatalogueReport.id);
    const returnLink = canvas.getByRole('link', { name: m.moderation_workbench_history_return() });
    returnLink.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: selected })).toBeVisible();
    await expect(location().searchParams.get('cursor')).toBe(catalogueWorkbenchCursor);
    await expect(location().searchParams.get('order')).toBe('oldest');
  },
};

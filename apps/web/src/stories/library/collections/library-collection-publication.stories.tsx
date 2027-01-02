import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { builtinPublicationId, publicationStoryIds } from '../../../kernel/fake/collection-publication';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Library/Collections/Collection Publication',
  id: 'pages-library-collection-publication',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Actual `/collections/$id/publish` PageStory coverage using the existing reader, session and story kernel refusals. Named SelectedEmpty, SelectedNonempty, Denied, Stale, SourceUnavailable and Retry stories enter that route. No positive publication provider. Native publication and promoted-main proof remain pending.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function publishRoute(id: string) {
  return <PageStory visitor="Signed In" path={`/collections/${id}/publish`} />;
}

async function publicationCanvas(canvasElement: HTMLElement) {
  await pageReady({ canvasElement });
  const canvas = within(within(canvasElement).getByRole('main'));
  await canvas.findByRole('heading', { name: m.library_publication_heading() });
  await waitFor(() => expect(canvas.queryByText(m.library_publication_loading())).toBeNull());
  return canvas;
}

async function readyPublication(canvasElement: HTMLElement) {
  const canvas = await publicationCanvas(canvasElement);
  await canvas.findByText('Selected reading', { selector: '[data-publication-source]' });
  return canvas;
}

async function openReview(canvasElement: HTMLElement) {
  const review = within(canvasElement).queryByRole('button', { name: m.collection_workbench_review() });
  if (review) await userEvent.click(review);
}

async function chooseAndConfirm(canvasElement: HTMLElement) {
  const canvas = await readyPublication(canvasElement);
  await userEvent.click(canvas.getAllByRole('checkbox')[0]!);
  await openReview(canvasElement);
  await userEvent.click(canvas.getByRole('checkbox', { name: m.library_publication_confirm_one({ count: '1' }) }));
  return canvas;
}

export const SelectedEmpty: Story = {
  render: () => publishRoute(publicationStoryIds.ready),
  play: async ({ canvasElement }) => {
    const canvas = await readyPublication(canvasElement);
    const page = (number: number) =>
      canvas.findByRole('link', { name: (name) => name.includes(m.library_window_number({ page: number })) });
    await userEvent.click(canvas.getAllByRole('checkbox')[0]!);
    await userEvent.click(await page(2));
    await expect(await canvas.findByText(m.library_publication_no_disclosed())).toBeVisible();
    await userEvent.click(await page(1));
    await page(2);
    await expect(canvas.getAllByRole('checkbox')[0]!).not.toBeChecked();
    await openReview(canvasElement);
    const publish = canvas.getByRole('button', { name: m.library_publication_publish() });
    const zero =
      new Intl.PluralRules(getLocale()).select(0) === 'one'
        ? m.library_publication_count_one({ count: '0' })
        : m.library_publication_count({ count: '0' });
    await expect(canvas.getByText(zero)).toBeVisible();
    const confirmation = canvas.getByRole('checkbox', { name: m.library_publication_confirm_empty() });
    const decision = within(confirmation.closest('[data-publication-confirmation]') as HTMLElement);
    await expect(decision.getByText(m.library_publication_page_only())).toBeVisible();
    await expect(decision.getByText(m.library_publication_previous())).toBeVisible();
    await expect(decision.getByText(m.library_publication_privacy())).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: m.library_publication_output() })).toBeNull();
    await expect(publish).toBeDisabled();
    await userEvent.click(canvas.getByRole('checkbox', { name: m.library_publication_confirm_empty() }));
    await expect(publish).toBeEnabled();
    await expect(canvas.queryByText(m.library_publication_no_disclosed())).toBeNull();
  },
};

export const BuiltinReview: Story = {
  render: () => publishRoute(builtinPublicationId),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(within(canvasElement).getByRole('main'));
    await expect(await canvas.findByText(m.library_dynamic_everything())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_publication_choose() })).toBeNull();
    const publish = canvas.getByRole('button', { name: m.library_query_publication_publish() });
    await expect(publish).toBeDisabled();
    await userEvent.click(canvas.getByRole('checkbox'));
    await userEvent.click(publish);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_publication_stale());
    await expect(canvas.queryByRole('button', { name: m.library_publication_retry() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_collection_reload() })).toBeNull();
    await expect(await canvas.findByRole('checkbox')).not.toBeChecked();
  },
};

export const WholeQueryReview: Story = {
  render: () => publishRoute(publicationStoryIds.ready),
  play: async ({ canvasElement }) => {
    const canvas = await readyPublication(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_query_publication_heading() }));
    await expect(canvas.getByRole('heading', { name: 'Selected reading' })).toBeVisible();
    const publish = canvas.getByRole('button', { name: m.library_query_publication_publish() });
    await expect(publish).toBeDisabled();
    await userEvent.click(canvas.getByRole('checkbox', { name: m.library_query_publication_confirm() }));
    await expect(publish).toBeEnabled();
    const visibility = within(canvas.getByRole('radiogroup', { name: m.library_query_publication_visibility() }));
    const choices = visibility.getAllByRole('radio');
    await expect(choices).toHaveLength(2);
    await expect(choices[0]).toBeChecked();
    await userEvent.click(choices[1]!);
    await expect(choices[1]).toBeChecked();
    await expect(canvas.getByRole('checkbox')).not.toBeChecked();
    await expect(publish).toBeDisabled();
    await expect(canvas.getByRole('link', { name: m.library_publication_back() })).toBeVisible();
  },
};

export const SelectedNonempty: Story = {
  render: () => publishRoute(publicationStoryIds.ready),
  play: async ({ canvasElement }) => {
    const canvas = await chooseAndConfirm(canvasElement);
    await expect(canvas.getByText(m.library_publication_count_one({ count: '1' }))).toBeVisible();
    await expect(
      canvas.getByRole('checkbox', { name: m.library_publication_confirm_one({ count: '1' }) }),
    ).toBeChecked();
    await expect(canvas.getByRole('button', { name: m.library_publication_publish() })).toBeEnabled();
    const candidates = canvasElement.querySelector('[data-publication-candidates]')!;
    const decision = canvasElement.querySelector<HTMLElement>('[data-publication-confirmation]')!;
    await expect(candidates.compareDocumentPosition(decision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const review = within(decision.querySelector<HTMLElement>('[data-publication-review]')!);
    await expect(review.getAllByRole('listitem')).toHaveLength(1);
    await expect(review.getByRole('link')).toHaveTextContent('Snow Country');
    await expect(canvas.getByText(m.collection_workbench_publication_help())).toBeVisible();
    await expect(canvas.queryByText(m.library_publication_canonical())).toBeNull();
    const details = await openResourceDetails(canvasElement, m.library_publication_details());
    await expect(details.getByText(m.library_publication_canonical())).toBeVisible();
    await expect(details.getByText(m.library_publication_description())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    const choose = within(decision).queryByRole('button', { name: m.library_publication_choose() });
    if (choose) await userEvent.click(choose);
    await userEvent.click(canvas.getAllByRole('checkbox')[1]!);
    await openReview(canvasElement);
    await expect(canvas.getByText(m.library_publication_count({ count: '2' }))).toBeVisible();
    const confirmation = canvas.getByRole('checkbox', { name: m.library_publication_confirm({ count: '2' }) });
    await expect(confirmation).not.toBeChecked();
    await expect(canvas.getByRole('button', { name: m.library_publication_publish() })).toBeDisabled();
    await userEvent.click(confirmation);
    await expect(canvas.getByRole('button', { name: m.library_publication_publish() })).toBeEnabled();
  },
};

export const Denied: Story = {
  render: () => publishRoute(publicationStoryIds.denied),
  play: async ({ canvasElement }) => {
    const canvas = await chooseAndConfirm(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_publication_publish() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_publication_denied());
    await expect(canvas.getByRole('button', { name: m.library_publication_publish() })).toBeDisabled();
  },
};

export const Stale: Story = {
  render: () => publishRoute(publicationStoryIds.stale),
  play: async ({ canvasElement }) => {
    const canvas = await chooseAndConfirm(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_publication_publish() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_publication_stale());
    await expect(canvas.getByRole('button', { name: m.library_publication_publish() })).toBeDisabled();
  },
};

export const SourceUnavailable: Story = {
  render: () => publishRoute(publicationStoryIds.unavailable),
  play: async ({ canvasElement }) => {
    const canvas = await publicationCanvas(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.library_publication_unavailable());
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await expect(canvas.queryByText(m.library_publication_count({ count: '0' }))).toBeNull();
    await expect(canvas.getByRole('button', { name: m.library_publication_publish() })).toBeDisabled();
  },
};

export const Retry: Story = {
  render: () => publishRoute(publicationStoryIds.retry),
  play: async ({ canvasElement }) => {
    const canvas = await chooseAndConfirm(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_publication_publish() }));
    await canvas.findByText(m.library_publication_unknown());
    const retry = canvas.getByRole('button', { name: m.library_publication_retry() });
    const decision = within(retry.closest('[data-publication-confirmation]') as HTMLElement);
    await expect(decision.getByRole('alert')).toHaveTextContent(m.library_publication_unknown());
    await expect(decision.getByText(m.library_publication_previous())).toBeVisible();
    await expect(decision.getByText(m.library_publication_privacy())).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: m.library_publication_output() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_publication_retry() }));
    await expect(canvas.getAllByRole('checkbox')[0]!).toBeDisabled();
    await expect(
      canvas.queryByRole('link', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }),
    ).toBeNull();
  },
};

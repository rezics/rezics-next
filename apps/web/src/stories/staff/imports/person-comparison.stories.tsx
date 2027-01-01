import { lookupFixture } from '../../support/subject-lookup';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { providerQueueFixture } from '../../../kernel/fake/provider-review-queue';
import { m } from '../../../paraglide/messages.js';
import { chooseSelectOptionByName } from '../../support/select-option';
import { personComparisonFixture } from './person-comparison-fixture';
import { ReviewJourney } from './review-journey';

const meta = {
  title: 'Staff/Imports/Person Comparison',
  id: 'imports-official-review-person-comparison',
  tags: ['interaction'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The mounted official review journey compares two original Person records with synthetic Bangumi and VNDB responses. The browser examples exercise claim source choices, independent evidence, explicit reviewer confirmation and separate publication readback.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function fixture(canConfirm: boolean) {
  return { queue: providerQueueFixture(), comparison: personComparisonFixture(canConfirm) };
}

async function compare(canvasElement: HTMLElement, comparison: ReturnType<typeof personComparisonFixture>) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('tab', { name: m.person_review_title() }));
  const region = await canvas.findByRole('region', { name: m.person_review_title() });
  expect(canvas.getByRole('tab', { name: m.provider_title() })).toHaveAttribute('aria-selected', 'false');
  const view = within(region);
  for (const [index, original] of comparison.originals.entries()) {
    const group = within(view.getByRole('group', { name: index === 0 ? /^Bangumi/ : /^VNDB/ }));
    const source = group.getByRole('combobox', { name: m.person_review_claim_source() });
    await chooseSelectOptionByName(source, index === 0 ? 'Bangumi' : 'VNDB');
    if (index === 0) {
      await userEvent.click(group.getByRole('button', { name: m.presentation_preview_exact() }));
      await userEvent.type(group.getByRole('textbox', { name: m.person_review_original() }), original.subject);
    } else {
      const restore = lookupFixture(false, [
        { id: original.subject, type: 'schema:Person', labels: { en: comparison.labels[index]! } },
      ]);
      try {
        await userEvent.type(group.getByRole('combobox', { name: m.person_review_original() }), 'Akiyama');
        await userEvent.click(
          await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Akiyama Ren/ }),
        );
      } finally {
        restore();
      }
    }
    await userEvent.type(group.getByRole('textbox', { name: m.person_review_source_key() }), original.externalId);
  }
  const submit = view.getByRole('button', { name: m.person_review_compare() });
  const originalInput = view.getAllByRole('textbox', { name: m.person_review_original() })[0] as HTMLInputElement;
  await userEvent.clear(originalInput);
  await userEvent.type(originalInput, '-'.repeat(36));
  await userEvent.click(submit);
  await expect(originalInput.validity.patternMismatch).toBe(true);
  await expect(comparison.compared).toHaveLength(0);
  await userEvent.clear(originalInput);
  await userEvent.type(originalInput, 'https://rezics.com/en/subjects/' + comparison.originals[0].subject);
  await expect(originalInput).toHaveValue(comparison.originals[0].subject);
  await userEvent.click(submit);
  for (const label of comparison.labels) await expect(await view.findByRole('link', { name: label })).toBeVisible();
  await expect(comparison.compared).toEqual([comparison.originals]);
  return view;
}

export const EvidenceAndPublication: Story = {
  name: 'Confirm Identity and Check Publication',
  loaders: [() => ({ fixture: fixture(true) })],
  render: (_args, { loaded }) => (
    <ReviewJourney fixture={loaded.fixture.queue} persons={loaded.fixture.comparison.transport} />
  ),
  play: async ({ canvasElement, loaded }) => {
    const comparison = loaded.fixture.comparison as ReturnType<typeof personComparisonFixture>;
    const view = await compare(canvasElement, comparison);
    const consent = view.getByRole('checkbox', { name: m.person_review_consent() });
    const submit = view.getByRole('button', { name: m.person_review_confirm() });
    await expect(consent).toHaveAttribute('aria-disabled', 'true');
    await expect(submit).toBeDisabled();
    const evidence = view.getByRole('textbox', { name: m.person_review_citation() });
    await expect(evidence).toHaveAccessibleDescription(m.person_review_citation_local());
    await userEvent.type(evidence, 'https://?');
    await expect(evidence).toHaveAttribute('aria-invalid', 'true');
    await expect(consent).toHaveAttribute('aria-disabled', 'true');
    await expect(view.queryByRole('link', { name: m.person_review_open_evidence() })).toBeNull();
    await userEvent.clear(evidence);
    await userEvent.type(evidence, 'https://example.org/credited-interview');
    await expect(submit).toBeDisabled();
    await expect(comparison.merged).toHaveLength(0);
    await userEvent.click(consent);
    await userEvent.click(submit);
    await expect(await view.findByText(m.person_review_admitted())).toBeVisible();
    await expect(comparison.merged).toHaveLength(1);
    await expect(await view.findByText(m.person_review_publication_pending(), {}, { timeout: 5000 })).toBeVisible();
    await expect(await view.findByText(m.person_review_published(), {}, { timeout: 8000 })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.person_review_check_publication() })).toBeNull();
    await expect(comparison.merged).toHaveLength(1);
    await expect(comparison.publicationReads).toHaveLength(2);
    await expect(view.getByRole('button', { name: m.person_review_edit() })).toBeEnabled();
    await expect(view.queryByRole('button', { name: m.person_review_confirm() })).toBeNull();
  },
};

export const ReadOnly: Story = {
  name: 'Compare When Confirmation Is Unavailable',
  loaders: [() => ({ fixture: fixture(false) })],
  render: (_args, { loaded }) => (
    <ReviewJourney fixture={loaded.fixture.queue} persons={loaded.fixture.comparison.transport} />
  ),
  play: async ({ canvasElement, loaded }) => {
    const comparison = loaded.fixture.comparison as ReturnType<typeof personComparisonFixture>;
    const view = await compare(canvasElement, comparison);
    await expect(await view.findByText(m.person_review_unavailable())).toBeVisible();
    await expect(view.getByRole('button', { name: m.person_review_confirm() })).toBeDisabled();
    await expect(comparison.merged).toHaveLength(0);
  },
};

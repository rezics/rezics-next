import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { showPurchasedEdition } from '../../../kernel/fake/purchased-reader';
import { setMappedOrderStory, setReceiptMoneyStory, similarPurchases } from '../../../kernel/fake/checkout';
import { setEntitlementStoryMode } from '../../../kernel/fake/entitlements';
import { editionFixture } from '../../content/editions/content-edition-fixtures';

/** Explicit Content responses for signed-in examples. An active Commerce record never enables delivery by itself. */
export async function preparePurchasedReader() {
  const { revision } = await editionFixture();
  const closeReader = showPurchasedEdition(revision);
  setMappedOrderStory(true);
  setReceiptMoneyStory(true);
  setEntitlementStoryMode('mapped');
  return () => {
    closeReader();
    setMappedOrderStory(false);
    setReceiptMoneyStory(false);
    setEntitlementStoryMode('active');
  };
}

/** The two fixed editions need their captured targets. The Post is already distinct by scope. */
export async function compareSimilarPurchases({ canvasElement }: { canvasElement: HTMLElement }) {
  const main = within(await within(canvasElement).findByRole('main'));
  const post = await main.findByText(m.benefit_post_heading());
  const copy = { name: (name: string) => name.startsWith(m.resource_id_copy()) };
  await expect(within(post.closest('li')!).queryByRole('button', copy)).toBeNull();
  const references = main.getAllByRole('button', copy);
  await expect(references).toHaveLength(2);
  for (const [index, edition] of ['0192…000001', '0192…000044'].entries()) {
    const button = references[index]!;
    await expect(button).toHaveAccessibleName(
      [m.resource_id_copy(), m.creator_edition_details_edition_id(), edition].join(' · '),
    );
    await expect(within(button.closest('li')!).getByRole('link').getAttribute('aria-label')).toContain(edition);
  }
}

export async function prepareSimilarPurchases() {
  const closeReader = await preparePurchasedReader();
  const closeHistory = similarPurchases();
  return () => {
    closeHistory();
    closeReader();
  };
}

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

export async function prepareSimilarPurchases() {
  const closeReader = await preparePurchasedReader();
  const closeHistory = similarPurchases();
  return () => {
    closeHistory();
    closeReader();
  };
}

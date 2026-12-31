import type { WorkContext } from '../work/registry.ts';
import { warmBookCardPublicationPage } from './book-card-publication-store.ts';
import { registerSemanticMaintenance } from './maintenance-work.ts';

export async function registerBookCardPublicationWork(
  context: WorkContext,
  ...publication: Parameters<typeof warmBookCardPublicationPage>
) {
  await registerSemanticMaintenance(context, 'book_cards', () => async () => {
    await warmBookCardPublicationPage(...publication);
    return false;
  });
}

import { userEvent, waitFor } from 'storybook/test';
import { pageReady } from '../page';

export async function exploreRatings(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const details = await waitFor(() => {
    const summary = context.canvasElement.querySelector<HTMLElement>(
      '[data-slot="subject-ratings-and-reviews"] [data-slot="work-rating-details"] > summary',
    );
    if (!summary) throw new Error('Waiting for the member rating sources');
    return summary;
  });
  await userEvent.click(details);
}

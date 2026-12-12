import { expect, userEvent, waitFor } from 'storybook/test';

/** Synthetic key events cannot invoke a browser's native summary action. */
export async function toggleSubjectDisclosure(summary: HTMLElement, expanded: boolean) {
  const details = summary.closest('details');
  if (!details || details.querySelector('summary') !== summary) throw new Error('Missing native disclosure');
  await expect(details.open).toBe(!expanded);
  summary.focus();
  await expect(summary).toHaveFocus();
  await userEvent.click(summary);
  await waitFor(() => expect(details.open).toBe(expanded));
  await expect(summary).toHaveFocus();
}

/** Reach secondary Subject links through their visible disclosure. */
export async function revealSubjectView(link: HTMLElement) {
  const more = link.closest<HTMLDetailsElement>(
    'details[data-slot="subject-other-views"], details[data-slot="subject-tools"]',
  );
  if (more && !more.open) {
    await toggleSubjectDisclosure(more.querySelector('summary')!, true);
  }
  await expect(link).toBeVisible();
  return link;
}

import { expect, userEvent } from 'storybook/test';

/** Reach secondary Subject links through the same disclosure as a keyboard reader. */
export async function revealSubjectView(link: HTMLElement) {
  const more = link.closest<HTMLDetailsElement>(
    'details[data-slot="subject-other-views"], details[data-slot="subject-tools"]',
  );
  if (more && !more.open) {
    const toggle = more.querySelector('summary')!;
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    await expect(more).toHaveAttribute('open');
  }
  await expect(link).toBeVisible();
  return link;
}

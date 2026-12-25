import { act } from 'react';
import { openPostPanel } from './post-inspection';

export async function openResourceDetails(root: Element, label: string) {
  const control = Array.from(root.querySelectorAll('[data-slot="resource-details"]')).find(
    (entry) => entry.getAttribute('data-details-label') === label,
  );
  if (!control) throw new Error(`Missing resource details for ${label}`);
  return openPostPanel(control, label);
}

export async function closeResourceDetails(panel: HTMLElement) {
  const close = panel.querySelector<HTMLButtonElement>('[data-responsive-control-id="responsive-dialog-close"]')!;
  await act(async () => close.click());
}

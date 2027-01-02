import { m } from '../../src/paraglide/messages.js';

/** Keep the exact destination distinct from the current position and nearby controls. */
export function numberedPageButton(scope: ParentNode, page: number) {
  const label = m.library_window_number({ page });
  const actions = [...scope.querySelectorAll<HTMLButtonElement>('nav[aria-label] button')].filter(
    (button) => button.title === label && button.getAttribute('aria-label')?.includes(label),
  );
  if (actions.length !== 1) throw new Error(`Expected one action for ${label}, found ${actions.length}`);
  return actions[0]!;
}

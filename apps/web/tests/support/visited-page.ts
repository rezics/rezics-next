import { visitedPageName } from '../../src/stories/support/visited-page-name';

export type PageTarget = Parameters<typeof visitedPageName>[0];
export function pageButton(scope: ParentNode, target: PageTarget, options?: Parameters<typeof visitedPageName>[1]) {
  const matches = visitedPageName(target, options);
  const buttons = [...scope.querySelectorAll<HTMLButtonElement>('nav button[aria-label]')].filter((button) =>
    matches(button.getAttribute('aria-label')!),
  );
  if (buttons.length > 1) throw new Error('Ambiguous page movement ' + target);
  return buttons[0];
}

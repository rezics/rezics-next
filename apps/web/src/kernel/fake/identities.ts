/** The account the story session signs in as. */
export const storyViewerId = 'story-viewer';

/** The current Storybook request may select a recorded account instead of the default actor. */
export function storyAccountId(): string {
  const context = (globalThis as typeof globalThis & { __rezicsStoryContext?: { accountId?: string } })
    .__rezicsStoryContext;
  return context?.accountId ?? storyViewerId;
}

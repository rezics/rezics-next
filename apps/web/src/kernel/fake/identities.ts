/** Default account when a recorded story does not select a specific member. */
export const storyViewerId = 'story-viewer';

type StoryContext = { visitor: 'Signed In' | 'Signed Out'; url: string; accountId?: string | undefined };
type StoryGlobals = typeof globalThis & { __rezicsStoryContext?: StoryContext };

export function setStoryRequestContext(context: StoryContext) {
  (globalThis as StoryGlobals).__rezicsStoryContext = context;
}

export function storyRequestContext() {
  return (globalThis as StoryGlobals).__rezicsStoryContext;
}

/** Both the session and member-specific Kernel readings bind to the selected PageStory account. */
export function storyAccountId() {
  return storyRequestContext()?.accountId ?? storyViewerId;
}

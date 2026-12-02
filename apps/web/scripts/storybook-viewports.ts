export type StoryViewport = { name: string; width: number; height: number };

export const webStoryViewports = {
  phone390: { name: 'phone390', width: 390, height: 844 },
  desktop1280: { name: 'desktop1280', width: 1280, height: 900 },
} as const satisfies Record<string, StoryViewport>;

export function storyViewportName(value: string | undefined): keyof typeof webStoryViewports {
  if (value === undefined) return 'desktop1280';
  if (value === 'phone390' || value === 'desktop1280') return value;
  throw new Error('STORYBOOK_TEST_VIEWPORT must be phone390 or desktop1280.');
}

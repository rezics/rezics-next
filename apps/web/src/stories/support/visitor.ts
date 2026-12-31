import { createContext, useContext } from 'react';

export type StoryVisitor = 'Signed In' | 'Signed Out';

export function storyVisitor(globals: { visitor?: unknown }): StoryVisitor {
  return globals.visitor === 'guest' ? 'Signed Out' : 'Signed In';
}

export const StoryVisitorContext = createContext<StoryVisitor>('Signed In');

/** A named scenario can require a particular reader. Ordinary visits follow the toolbar. */
export function useStoryVisitor(fixed?: StoryVisitor) {
  const selected = useContext(StoryVisitorContext);
  return fixed ?? selected;
}

/** Showcases can also prepare a reader-specific recording before mounting their route. */
export function useStoryMember(fixed?: boolean) {
  const visitor = useStoryVisitor();
  return fixed ?? (visitor === 'Signed In');
}

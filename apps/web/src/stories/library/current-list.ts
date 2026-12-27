import type { PageStoryContext } from '../page';

/** Trigger a new private read on the same page without replacing the viewer, URL or mounted controls. */
export function currentList(query: 'personal-library-current' | 'mine-collections-current-viewer' | 'copies-current') {
  let page: PageStoryContext | undefined;
  return {
    onReady(context: PageStoryContext) {
      page = context;
      return () => {
        if (page === context) page = undefined;
      };
    },
    async reread() {
      if (!page) throw new Error('Expected a mounted Library page');
      await page.queryClient.invalidateQueries({ queryKey: [query] });
    },
  };
}

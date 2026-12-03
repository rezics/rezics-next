(() => {
  // Resolve published size-specific links before the manager or preview selects a story.
  const previousStories = new Map([
    ['pages-account-messaging--inbox-phone', ['pages-account-messaging--inbox', 'phone390']],
    ['pages-account-messaging--group-conversation-phone', ['pages-account-messaging--group-conversation', 'phone390']],
    [
      'discover-search-book-results--overlay-book-return-desktop',
      ['discover-search-book-results--overlay-book-return', 'desktop1440'],
    ],
    [
      'discover-search-book-results--overlay-book-return-phone',
      ['discover-search-book-results--overlay-book-return', 'phone390'],
    ],
    ['pages-library-progress--owner-discovery-phone', ['pages-library-progress--owner-discovery', 'phone390']],
  ]);
  const url = new URL(window.location.href);
  const path = /^\/(story|docs)\/([^/]+)$/.exec(url.searchParams.get('path') ?? '');
  const story = previousStories.get(path ? path[2] : url.searchParams.get('id'));
  if (!story) return;

  const [id, viewport] = story;
  if (path) url.searchParams.set('path', `/${path[1]}/${id}`);
  else url.searchParams.set('id', id);

  const globals = url.searchParams.get('globals')?.split(';').filter(Boolean) ?? [];
  if (!globals.some((entry) => /^viewport(?:[.\[:])/.test(entry))) {
    globals.push(`viewport.value:${viewport}`, 'viewport.isRotated:!false');
    url.searchParams.set('globals', globals.join(';'));
  }
  window.history.replaceState(window.history.state, '', url);
})();

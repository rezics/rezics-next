(() => {
  const url = new URL(location.href);
  const path = /^\/(story|docs)\/(.+)$/.exec(url.searchParams.get('path') ?? '');
  const id = path?.[2] ?? url.searchParams.get('id');
  const match = /^(account_)?pages-account-(organization-members|roster-navigation)--(.+)$/.exec(id ?? '');
  if (!match) return;
  const aliases = new Map([
    ['first', 'owner-roster'],
    ['middle', 'owner-roster'],
    ['backwards', 'owner-roster'],
    ['pending-previous', 'inaccessible-previous'],
  ]);
  const target =
    (match[1] ?? '') + 'pages-account-organization-membership-entry--' + (aliases.get(match[3]) ?? match[3]);
  if (path) url.searchParams.set('path', '/' + path[1] + '/' + target);
  else url.searchParams.set('id', target);
  window.history.replaceState(window.history.state, '', url);
})();

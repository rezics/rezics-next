(() => {
  // These stories moved out of shared CSF files. Preserve both published manager and canvas bookmarks.
  const moved = new Map([
    ['everyday--authenticator', 'authenticator-linked-account--authenticator'],
    ['everyday--spent-recovery-code', 'items-recovery-codes--spent-recovery-code'],
    ['everyday--deleted-note', 'items-trash--deleted-note'],
    ['sync--automatic-backups', 'devices-backups--automatic-backups'],
    ['sync--lost-folder-access', 'devices-backups--lost-folder-access'],
    ['sync--manual-backup-only', 'devices-backups--manual-backup-only'],
    ['onboarding--create-local-profile', 'access-profile-setup--create-local-profile'],
    ['onboarding--first-vault', 'access-profile-setup--first-vault'],
    ['onboarding--locked-device', 'access-profile-setup--locked-device'],
  ]);
  const prefix = document.currentScript.dataset.prefix ?? '';
  const url = new URL(window.location.href);
  const path = url.searchParams.get('path');
  const id = path ? /^\/story\/(.+)$/.exec(path)?.[1] : url.searchParams.get('id');
  if (!id?.startsWith(prefix)) return;
  const target = moved.get(id.slice(prefix.length));
  if (!target) return;
  url.searchParams.set(path ? 'path' : 'id', (path ? '/story/' : '') + prefix + target);
  window.history.replaceState(window.history.state, '', url);
})();

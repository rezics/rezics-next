import type { AtlasCard, AtlasCommand, AtlasQuery } from '@rezics/document/atlas';

export function atlasHome(atlas: AtlasCard): AtlasQuery {
  if (atlas.realmId) return { scope: 'realm', realmId: atlas.realmId };
  return atlas.editable ? { scope: 'mine' } : {};
}

export function firstPage(query: AtlasQuery, search = query.q, subject = query.subjectId): AtlasQuery {
  const page: AtlasQuery = {};
  if (query.scope) page.scope = query.scope;
  if (query.scope === 'realm' && query.realmId) page.realmId = query.realmId;
  if (search?.trim()) page.q = search.trim();
  if (subject) page.subjectId = subject;
  return page;
}

export type ReleaseAction = 'publish' | 'withdraw' | 'retire' | 'restore';

export function publicCopy(atlas: AtlasCard) {
  return !atlas.retired && !atlas.realmId && atlas.visibility === 'public';
}

export function atlasActions(atlas: AtlasCard, writable: boolean) {
  const manage = writable && atlas.editable;
  const releases: ReleaseAction[] = [];
  if (manage) {
    if (atlas.retired) releases.push('restore');
    else {
      if (atlas.revision !== atlas.published) releases.push('publish');
      if (atlas.published !== null) releases.push('withdraw');
      releases.push('retire');
    }
  }
  return {
    releases,
    edit: manage && !atlas.retired,
    copy: (manage && !atlas.retired) || (writable && publicCopy(atlas)),
  };
}

export function releaseCommand(atlas: AtlasCard, action: ReleaseAction): AtlasCommand {
  const expected = { id: atlas.id, version: atlas.version };
  if (action === 'retire' || action === 'restore') return { ...expected, action };
  // Withdrawal always names the live release, even when the editor is reviewing a different draft.
  if (action === 'withdraw') {
    if (atlas.published === null) throw new Error('No Atlas release to withdraw');
    return { ...expected, action: 'publish', revision: atlas.published, visibility: 'private' };
  }
  return { ...expected, action, revision: atlas.revision, visibility: atlas.realmId ? 'realm' : 'public' };
}

import type { AccessSnapshot } from '../../../accounts/resource-access/model';

/** HTTP-shaped presentation examples, not native recordings or authorization evidence. */
export const resourceId = '0192f3a0-6c1e-7b2a-a001-000100000001';
export const managerId = '0192f3a0-6c1e-7b2a-a001-000200000001';
export const readerId = '0192f3a0-6c1e-7b2a-a001-000200000002';
export const snapshot: AccessSnapshot = {
  resource: { id: resourceId, route: 1, type: 'library.collection' },
  authority: { accountId: managerId, clientId: 'rezics-website', principalId: null },
  roles: [
    {
      id: 'library.collection.owner',
      actions: ['collection:read', 'collection:update', 'collection:delete'],
      delegable: true,
    },
  ],
  actions: ['collection:read', 'collection:update', 'collection:delete'],
  identities: [
    {
      id: managerId,
      kind: 'actor',
      handle: 'mira',
      displayName: 'Mira',
      state: 'active',
      automated: false,
      operatorId: null,
    },
    {
      id: readerId,
      kind: 'actor',
      handle: 'aki',
      displayName: 'Aki',
      state: 'active',
      automated: false,
      operatorId: null,
    },
  ],
  grants: [
    {
      kind: 'direct',
      state: 'active',
      subject: { kind: 'account', id: readerId },
      actions: ['collection:read'],
      role: null,
      valid: '["2026-10-01 00:00:00+00",)',
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: null,
      manageable: true,
    },
  ],
  next: null,
  mutationState: 'ready',
};

export const scheduledCollectionEdit: AccessSnapshot['grants'][number] = {
  ...snapshot.grants[0]!,
  actions: ['collection:update'],
  state: 'scheduled',
  startsAt: '2030-02-01T00:00:00.000Z',
  valid: '["2030-02-01 00:00:00+00",)',
};

export const permissionSnapshot: AccessSnapshot = {
  ...snapshot,
  resource: { ...snapshot.resource, type: 'semantic.context' },
  roles: [
    {
      id: 'semantic.context.owner',
      actions: ['context:accept', 'context:adopt', 'access:grant', 'context:delete', 'context:restore'],
      delegable: true,
    },
  ],
  actions: ['context:accept', 'context:adopt', 'access:grant', 'context:delete', 'context:restore'],
  grants: [
    {
      ...snapshot.grants[0]!,
      kind: 'direct',
      actions: ['context:accept'],
      role: null,
    },
  ],
};

export function collectionGrants(): AccessSnapshot {
  const page = structuredClone(snapshot);
  const reader = page.identities[1]!;
  if (reader.state !== 'active') throw new Error('Expected a reader');
  const names = [
    'North Pier Press',
    'Noor',
    'Lin',
    'Marisol',
    'Jules',
    'Ari',
    'Hana',
    'Sam',
    'Alba',
    'Kai',
    'Devi',
    'Rae',
    'Min',
    'Sasha',
    'Ken',
    'Sol',
    'Lena',
    'Jo',
    'Emil',
  ];
  const extra = names.map((displayName, index) => ({
    ...reader,
    id: `0192f3a0-6c1e-7b2a-a001-0003000000${String(index).padStart(2, '0')}`,
    kind: index === 0 ? ('organization' as const) : ('actor' as const),
    displayName,
    handle: displayName.toLowerCase().replaceAll(' ', '-'),
  }));
  page.identities.push(...extra);
  const first = page.grants[0]!;
  page.grants.push({
    ...first,
    kind: 'role',
    role: page.roles[0]!.id,
    actions: page.roles[0]!.actions,
    subject: { kind: 'organization', id: extra[0]!.id, role: 'owner' },
  });
  for (const [index, person] of extra.slice(1).entries()) {
    const scheduled = index % 4 === 0;
    const start = scheduled ? '2030-01-01' : '2026-10-01';
    const end = index % 3 === 1 ? null : '2030-06-30';
    page.grants.push({
      ...first,
      subject: { kind: 'account', id: person.id },
      actions: index % 3 === 0 ? ['collection:read', 'collection:update'] : ['collection:read'],
      state: scheduled ? 'scheduled' : 'active',
      startsAt: start + 'T00:00:00.000Z',
      endsAt: end && end + 'T00:00:00.000Z',
      valid: `["${start} 00:00:00+00",${end ? '"' + end + ' 00:00:00+00"' : ''})`,
      manageable: index % 5 !== 1,
    });
  }
  page.grants.push({
    ...first,
    subject: { kind: 'account', id: page.authority.accountId },
    actions: ['collection:delete'],
  });
  return page;
}

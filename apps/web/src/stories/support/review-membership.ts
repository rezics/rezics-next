import memberships from '../../kernel/recorded/my-realms.json';

/** Keep the recorded membership and its native entry action bound to the same story Realm. */
export function reviewMembership(realmId: string, name: string) {
  const item = memberships.items[0]!;
  return {
    ...item,
    realmId,
    name,
    current: {
      ...item.current,
      description: name,
      destination: { kind: 'realm', realmId },
      actions: { ...item.current.actions, enter: { ...item.current.actions.enter, path: `/v1/realms/${realmId}` } },
    },
  };
}

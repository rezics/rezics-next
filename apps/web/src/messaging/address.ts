export type MessagingSearch = { to?: string; invite?: string; new?: 'direct' | 'group' };

export function messagingId(value: unknown): string | undefined {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value) ? value : undefined;
}

export function messagingSearch(value: Record<string, unknown>): MessagingSearch {
  const to = messagingId(value.to);
  const invite = messagingId(value.invite);
  if (to) return { to };
  if (invite) return { invite };
  return value.new === 'direct' || value.new === 'group' ? { new: value.new } : {};
}

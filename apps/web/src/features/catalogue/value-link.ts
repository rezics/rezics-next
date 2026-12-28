import type { ValueAddress } from './value-address';

export function valueLink(overview: string, address: ValueAddress, realm?: string): string {
  const query = new URLSearchParams({ property: address.property, statement: address.statement });
  if (address.context) query.set('context', address.context);
  if (address.relationCursor) query.set('relationCursor', address.relationCursor);
  if (realm) query.set('realm', realm);
  return `${overview}/value?${query}`;
}

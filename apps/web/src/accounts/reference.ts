/** A reference carries no authority or promise of a public profile. */
export type AccountIdentity = {
  id: string;
  kind: 'actor' | 'organization';
  displayName: string | null;
  handle: string | null;
};

export function routedId(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  );
}
